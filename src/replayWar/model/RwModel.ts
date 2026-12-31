import {
    AppSessions_DomainReadModelRegistry,
    AuxiliaryTypes_CachedDataAccessor,
    AuxiliaryTypes_ChunkSync,
    AuxiliaryTypes_ReadResource,
    GameConfigs_Provider,
    Helpers_Misc,
    Helpers_ProtoSchema_WarSerialization_SerialWar,
    LocalData_Storage,
    Logger,
    Networks_Manager,
    NormalMap_Model_NormalMapModel,
    ReplayWar_Model_RwProxy,
    ReplayWar_Model_RwWar,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../../internal.ts";

import type { S as ReplayGetAllInfoVersionsResponse } from "../../proto/schema/CommonProto/NetMessage/MsgReplayGetAllInfoVersions/S.ts";
import type { S as ReplayGetDataResponse } from "../../proto/schema/CommonProto/NetMessage/MsgReplayGetData/S.ts";
import type { S as ReplayGetInfoVersionResponse } from "../../proto/schema/CommonProto/NetMessage/MsgReplayGetInfoVersion/S.ts";
import type { S as ReplayGetReplayInfoResponse } from "../../proto/schema/CommonProto/NetMessage/MsgReplayGetReplayInfo/S.ts";
import type { S as ReplayGetReplayInfoArrayResponse } from "../../proto/schema/CommonProto/NetMessage/MsgReplayGetReplayInfoArray/S.ts";
import type { S as ReplayGetSelfRatingResponse } from "../../proto/schema/CommonProto/NetMessage/MsgReplayGetSelfRating/S.ts";
import type { S as ReplaySetSelfRatingResponse } from "../../proto/schema/CommonProto/NetMessage/MsgReplaySetSelfRating/S.ts";
import { ReplayInfo } from "../../proto/schema/CommonProto/Replay/ReplayInfo.ts";
import { SerialTileMap } from "../../proto/schema/CommonProto/WarSerialization/SerialTileMap.ts";
import { SerialUnitMap } from "../../proto/schema/CommonProto/WarSerialization/SerialUnitMap.ts";
import { SerialWar } from "../../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

export const CATALOG_SYNC_BATCH_SIZE          = 200;
export const CATALOG_SYNC_MAX_RETRY_COUNT     = 5;
export const CATALOG_SYNC_RETRY_BASE_DELAY_MS = 1000;
export const CATALOG_SYNC_RETRY_MAX_DELAY_MS  = 8000;

export type CatalogSyncStatus = AuxiliaryTypes_ChunkSync.ChunkSyncStatus;
export type CatalogSyncProgressSnapshot = AuxiliaryTypes_ChunkSync.ChunkSyncProgressSnapshot;

const _catalogSyncRunner = AuxiliaryTypes_ChunkSync.createChunkSyncRunner({
    batchSize        : CATALOG_SYNC_BATCH_SIZE,
    maxRetryCount    : CATALOG_SYNC_MAX_RETRY_COUNT,
    retryBaseDelayMs : CATALOG_SYNC_RETRY_BASE_DELAY_MS,
    retryMaxDelayMs  : CATALOG_SYNC_RETRY_MAX_DELAY_MS,
});

export const CatalogSyncProgressStore: AuxiliaryTypes_ChunkSync.ReadOnlyChunkSyncProgressStore = _catalogSyncRunner.progressStore;

let _war                : AuxiliaryTypes_AuxiliaryTypes.Undefinable<ReplayWar_Model_RwWar.RwWar>;

const _replaySelfRatingController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, number>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, number>({
        maxBatchSize : 64,
        fetchBatch   : async (replayIdArray: readonly number[]) => Networks_Manager.mapRpcResult(
            await ReplayWar_Model_RwProxy.reqReplayGetSelfRatingArray(replayIdArray),
            data => {
                const map = new Map<number, number>();
                for (const item of data.getInfoArray()) {
                    const replayId = item.getReplayId();
                    const rating   = item.getRating();
                    if ((replayId != null) && (rating != null)) {
                        map.set(replayId, rating);
                    }
                }
                return map;
            },
        ),
    }),
});
const _replayIdSetController = AuxiliaryTypes_ReadResource.createMemoryReadResource<null, ReadonlySet<number>>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, ReadonlySet<number>>({
        fetchData : async () => Networks_Manager.mapRpcResult(
            await ReplayWar_Model_RwProxy.reqReplayGetAllInfoVersions(),
            data => new Set(data.getInfoArray().map(v => v.getReplayId() ?? 0)),
        ),
    }),
    normalizeData : data => data == null ? null : new Set(data),
});
const _infoVersionController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, number>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, number>({
        fetchData : async (replayId: number) => Networks_Manager.mapRpcResult(
            await ReplayWar_Model_RwProxy.reqMsgReplayGetInfoVersion(replayId),
            data => data.getInfoVersion() ?? 0,
        ),
    }),
});
const _replayInfoController = AuxiliaryTypes_ReadResource.createLayeredReadResource<number, ReplayInfo, number>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, ReplayInfo>({
        maxBatchSize  : CATALOG_SYNC_BATCH_SIZE,
        batchWindowMs : 12,
        fetchBatch    : async (replayIdArray: readonly number[]) => Networks_Manager.mapRpcResult(
            await ReplayWar_Model_RwProxy.reqReplayGetReplayInfoArray(replayIdArray),
            data => {
                const map = new Map<number, ReplayInfo>();
                for (const encodedData of data.getEncodedReplayInfoArray()) {
                    const replayInfo = ReplayInfo.decode(encodedData);
                    const replayId   = replayInfo.getReplayId();
                    if (replayId != null) {
                        map.set(replayId, replayInfo);
                    }
                }
                return map;
            },
        ),
        onDataFetched : (replayId, data) => data == null
            ? undefined
            : LocalData_Storage.StoreMpmFullReplayInfo.setData(replayId, data),
    }),
    getVersion        : (replayId: number) => getInfoVersion(replayId),
    isLocalFresh      : (localData, version) => localData.getInfoVersion() === version,
    readLocal         : (replayId: number) => LocalData_Storage.StoreMpmFullReplayInfo.getData(replayId),
    writeLocal        : (replayId: number, data) => LocalData_Storage.StoreMpmFullReplayInfo.setData(replayId, data),
    hydrateStaleLocal : true,
});
const _replayDataController = AuxiliaryTypes_ReadResource.createLayeredReadResource<number, SerialWar>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, SerialWar>({
        fetchData : async (replayId: number) => Networks_Manager.mapRpcResult(
            await ReplayWar_Model_RwProxy.reqReplayGetData(replayId),
            data => {
                const encodedWar = data.getEncodedWar();
                return encodedWar ? SerialWar.decode(encodedWar) : null;
            },
        ),
    }),
    readLocal  : (replayId: number) => LocalData_Storage.StoreMpmFullReplayData.getData(replayId),
    writeLocal : (replayId: number, data) => LocalData_Storage.StoreMpmFullReplayData.setData(replayId, data),
});

export const ReplaySelfRatingResource: AuxiliaryTypes_ReadResource.ReadResource<number, number> = _replaySelfRatingController.resource;
export const ReplayIdSetResource: AuxiliaryTypes_ReadResource.ReadResource<null, ReadonlySet<number>> = _replayIdSetController.resource;
export const InfoVersionResource: AuxiliaryTypes_ReadResource.ReadResource<number, number> = _infoVersionController.resource;
export const ReplayInfoResource: AuxiliaryTypes_ReadResource.ReadResource<number, ReplayInfo> = _replayInfoController.resource;
export const ReplayDataResource: AuxiliaryTypes_ReadResource.ReadResource<number, SerialWar> = _replayDataController.resource;

AppSessions_DomainReadModelRegistry.registerReadResource(
    "ReplayWar_Model_RwModel.ReplaySelfRatingResource",
    "user",
    _replaySelfRatingController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "ReplayWar_Model_RwModel.ReplayIdSetResource",
    "public",
    {
        resource     : _replayIdSetController.resource,
        abortPending : () => {
            _catalogSyncRunner.abort();
            _replayIdSetController.abortPending();
        },
        clearMemory  : () => {
            _catalogSyncRunner.reset();
            _replayIdSetController.clearMemory();
        },
    },
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "ReplayWar_Model_RwModel.InfoVersionResource",
    "public",
    _infoVersionController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "ReplayWar_Model_RwModel.ReplayInfoResource",
    "public",
    _replayInfoController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "ReplayWar_Model_RwModel.ReplayDataResource",
    "public",
    _replayDataController,
);

export function init(): void {
    // nothing to do
}

export async function getReplayIdSet(): Promise<Set<number>> {
    return new Set(await ReplayIdSetResource.load(null) ?? []);
}
async function addReplayId(replayId: number): Promise<void> {
    const prevSet = await ReplayIdSetResource.load(null);
    if ((prevSet == null) || (prevSet.has(replayId))) {
        return;
    }
    const nextSet = new Set(prevSet);
    nextSet.add(replayId);
    _replayIdSetController.setData(null, nextSet);
}

export async function getInfoVersion(replayId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>> {
    if ((await ReplayIdSetResource.load(null)) == null) {
        return null;
    }

    return InfoVersionResource.load(replayId);
}
function setInfoVersion(replayId: number, infoVersion: number): void {
    _infoVersionController.setData(replayId, infoVersion);
}

export function getReplayInfo(replayId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<ReplayInfo>> {
    return ReplayInfoResource.load(replayId);
}
function setReplayInfo(replayId: number, replayInfo: ReplayInfo | null): Promise<void> {
    return Helpers_Misc.getExisted(_replayInfoController.setDataAndPersist)(replayId, replayInfo);
}

export function getReplayData(replayId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialWar>> {
    return ReplayDataResource.load(replayId);
}
function setReplayData(replayId: number, replayData: SerialWar | null): Promise<void> {
    return Helpers_Misc.getExisted(_replayDataController.setDataAndPersist)(replayId, replayData);
}

export async function updateOnMsgReplayGetAllInfoVersions(data: ReplayGetAllInfoVersionsResponse): Promise<Networks_Manager.RpcResult<ReadonlySet<number>>> {
    const token = _catalogSyncRunner.beginGeneration();

    const existingInfoDict = await LocalData_Storage.StoreMpmFullReplayInfo.getAllDataDict();
    if (!token.isCurrent()) {
        return { ok : false, reason : "disconnected" };
    }

    const neededReplayIdSet = new Set<number>();
    const infoArray         = data.getInfoArray();
    for (const info of infoArray) {
        const replayId    = info.getReplayId() ?? 0;
        const infoVersion = info.getInfoVersion() ?? 0;
        setInfoVersion(replayId, infoVersion);

        const existingInfo = existingInfoDict.get(replayId);
        if ((existingInfo == null) || ((existingInfo.getInfoVersion() ?? 0) !== infoVersion)) {
            neededReplayIdSet.add(replayId);
        } else {
            const snap = ReplayInfoResource.getSnapshot(replayId);
            if ((!_replayInfoController.hasKey(replayId)) || snap.isStale || snap.isFetching || (snap.data?.getInfoVersion() !== infoVersion)) {
                _replayInfoController.setData(replayId, existingInfo, { persist : false });
            }
        }
    }

    const idSet   = new Set(infoArray.map(v => v.getReplayId() ?? 0));
    const syncRes = await _catalogSyncRunner.run(
        {
            ids        : [...neededReplayIdSet],
            fetchChunk : chunk => ReplayWar_Model_RwProxy.reqReplayGetReplayInfoArray(chunk),
            applyChunk : resData => updateOnMsgReplayGetReplayInfoArray(resData),
            onComplete : () => {
                _replayIdSetController.setData(null, idSet);
            },
        },
        token,
    );
    if (!syncRes.ok) {
        return AuxiliaryTypes_ChunkSync.toFailureRpcResult(syncRes);
    }
    return { ok : true, data : idSet };
}

export async function updateOnMsgReplayGetReplayInfoArray(data: ReplayGetReplayInfoArrayResponse): Promise<void> {
    const entries: Array<readonly [number, ReplayInfo]> = [];
    for (const encodedData of data.getEncodedReplayInfoArray()) {
        const replayInfo = ReplayInfo.decode(encodedData);
        const replayId   = replayInfo.getReplayId();
        if (replayId != null) {
            _replayInfoController.setData(replayId, replayInfo, { persist : false });
            entries.push([replayId, replayInfo]);
        }
    }
    if (entries.length > 0) {
        try {
            await LocalData_Storage.StoreMpmFullReplayInfo.setDataBatch(entries);
        } catch (error) {
            Logger.warn("RwModel.updateOnMsgReplayGetReplayInfoArray() failed to persist batch.", error);
        }
    }
}

export function updateOnMsgReplayGetInfoVersion(data: ReplayGetInfoVersionResponse): Promise<void> {
    const replayId = data.getReplayId() ?? 0;
    setInfoVersion(replayId, data.getInfoVersion() ?? 0);

    return addReplayId(replayId);  // 没有必要区分这个replay是否应当被缓存，直接统一缓存
}

export function updateOnMsgReplayGetReplayInfo(data: ReplayGetReplayInfoResponse): Promise<void> {
    const encodedInfo = data.getEncodedReplayInfo();
    return setReplayInfo(data.getReplayId() ?? 0, encodedInfo == null ? null : ReplayInfo.decode(encodedInfo));
}

export function updateOnMsgReplayGetData(data: ReplayGetDataResponse): Promise<void> {
    const encodedWar = data.getEncodedWar();
    return setReplayData(data.getReplayId() ?? 0, encodedWar ? SerialWar.decode(encodedWar) : null);
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Functions for managing war.
////////////////////////////////////////////////////////////////////////////////////////////////////
export async function loadWar(warData: SerialWar, replayId: number): Promise<ReplayWar_Model_RwWar.RwWar> {
    if (_war) {
        Logger.warn(`RwModel.loadWar() another war has been loaded already!`);
        unloadWar();
    }

    const workingWarData = warData.clone();
    const normalMapId = Helpers_ProtoSchema_WarSerialization_SerialWar.getNormalMapId(workingWarData);
    if (normalMapId != null) {
        const mapRawData    = Helpers_Misc.getExisted(await NormalMap_Model_NormalMapModel.getRawData(normalMapId));
        const unitDataArray = mapRawData.getUnitDataArray();
        const field         = Helpers_Misc.getExisted(workingWarData.getField());

        workingWarData.setSeedRandomCurrentState(workingWarData.getSeedRandomInitialState()?.clone());
        field.setTileMap(SerialTileMap.fromJson({
            tiles               : mapRawData.getTileDataArray().map(v => v.toJson()),
            tileCustomNameArray : mapRawData.getTileCustomNameArray().map(v => v.toJson()),
        }));
        field.setUnitMap(SerialUnitMap.fromJson({
            units               : unitDataArray.map(v => v.toJson()),
            nextUnitId          : unitDataArray.length,
            unitCustomNameArray : mapRawData.getUnitCustomNameArray().map(v => v.toJson()),
        }));
    }
    {
        const settingsForMfw = workingWarData.getSettingsForMfw();
        if (settingsForMfw) {
            const initialWarData            = Helpers_Misc.getExisted(settingsForMfw.getInitialWarData());
            const seedRandomInitialState    = initialWarData.getSeedRandomInitialState();
            workingWarData.setRemainingVotesForDraw(initialWarData.getRemainingVotesForDraw());
            workingWarData.setDrawVoteManager(initialWarData.getDrawVoteManager()?.clone());
            workingWarData.setWeatherManager(initialWarData.getWeatherManager()?.clone());
            workingWarData.setWarEventManager(initialWarData.getWarEventManager()?.clone());
            workingWarData.setPlayerManager(initialWarData.getPlayerManager()?.clone());
            workingWarData.setTurnManager(initialWarData.getTurnManager()?.clone());
            workingWarData.setField(initialWarData.getField()?.clone());
            workingWarData.setSeedRandomInitialState(seedRandomInitialState?.clone());
            workingWarData.setSeedRandomCurrentState(seedRandomInitialState?.clone());
            workingWarData.setTaskObjectiveManager(initialWarData.getTaskObjectiveManager()?.clone());
        }
    }

    const war = new ReplayWar_Model_RwWar.RwWar(true);
    war.setReplayId(replayId);
    war.init(workingWarData, await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(workingWarData.getSettingsForCommon()?.getConfigVersion())));
    war.startRunning().startRunningView();
    _war = war;
    return _war;
}

export function unloadWar(): void {
    if (_war) {
        _war.dispose();
        _war = null;
    }
}

export function getWar(): AuxiliaryTypes_AuxiliaryTypes.Undefinable<ReplayWar_Model_RwWar.RwWar> {
    return _war;
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Functions for replay data.
////////////////////////////////////////////////////////////////////////////////////////////////////
export function getReplaySelfRating(replayId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>> {
    return ReplaySelfRatingResource.load(replayId);
}
function setReplaySelfRating(replayId: number, rating: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>): void {
    _replaySelfRatingController.setData(replayId, rating);
}

export function updateOnMsgReplayGetSelfRating(data: ReplayGetSelfRatingResponse): void {
    setReplaySelfRating(data.getReplayId() ?? 0, data.getRating() ?? null);
}

export function updateOnMsgReplaySetSelfRating(data: ReplaySetSelfRatingResponse): void {
    setReplaySelfRating(data.getReplayId() ?? 0, data.getRating() ?? 0);
}
