import {
    AppSessions_DomainReadModelRegistry,
    AuxiliaryTypes_CachedDataAccessor,
    AuxiliaryTypes_ExternalStore,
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
    Utils_ServerErrorCode,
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

export type CatalogSyncStatus = "idle" | "syncing" | "ready" | "error";

export interface CatalogSyncProgressSnapshot {
    readonly status         : CatalogSyncStatus;
    readonly totalCount     : number;
    readonly completedCount : number;
    readonly currentBatch   : number;
    readonly totalBatches   : number;
    readonly retryCount     : number;
    readonly lastErrorCode  : number | null;
    readonly generation     : number;
}

const _INITIAL_CATALOG_SYNC_PROGRESS: CatalogSyncProgressSnapshot = Object.freeze({
    status         : "idle",
    totalCount     : 0,
    completedCount : 0,
    currentBatch   : 0,
    totalBatches   : 0,
    retryCount     : 0,
    lastErrorCode  : null,
    generation     : 0,
});

const _catalogSyncProgressStore = AuxiliaryTypes_ExternalStore.createExternalStore<CatalogSyncProgressSnapshot>(
    _INITIAL_CATALOG_SYNC_PROGRESS,
    {
        equals : AuxiliaryTypes_ExternalStore.shallowEqual,
    },
);

export const CatalogSyncProgressStore: Pick<AuxiliaryTypes_ExternalStore.ExternalStore<CatalogSyncProgressSnapshot>, "getSnapshot" | "subscribe"> = Object.freeze({
    getSnapshot : _catalogSyncProgressStore.getSnapshot,
    subscribe   : _catalogSyncProgressStore.subscribe,
});

let _syncGeneration     = 0;
let _syncRetryTimeoutId : ReturnType<typeof setTimeout> | null = null;
let _syncRetryResolve   : (() => void) | null = null;

function _clearPendingSyncRetryTimer(): void {
    if (_syncRetryTimeoutId != null) {
        const timeoutId = _syncRetryTimeoutId;
        _syncRetryTimeoutId = null;
        globalThis.clearTimeout(timeoutId);
    }
    const resolve = _syncRetryResolve;
    _syncRetryResolve = null;
    resolve?.();
}

function _waitForSyncRetryDelay(delayMs: number, generation: number): Promise<void> {
    _clearPendingSyncRetryTimer();
    if (generation !== _syncGeneration) {
        return Promise.resolve();
    }
    return new Promise<void>(resolve => {
        let settled = false;
        const finish = (): void => {
            if (settled) {
                return;
            }
            settled = true;
            if (_syncRetryResolve === finish) {
                _syncRetryResolve = null;
            }
            if (_syncRetryTimeoutId === timeoutId) {
                _syncRetryTimeoutId = null;
            }
            resolve();
        };
        _syncRetryResolve = finish;
        const timeoutId = globalThis.setTimeout(finish, delayMs);
        if (!settled) {
            _syncRetryTimeoutId = timeoutId;
        }
    });
}

function _abortCatalogSync(): void {
    ++_syncGeneration;
    _clearPendingSyncRetryTimer();
    const prev = _catalogSyncProgressStore.getSnapshot();
    if (prev.status === "syncing") {
        _catalogSyncProgressStore.setState({
            ...prev,
            status     : "idle",
            retryCount : 0,
        });
    }
}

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
            _abortCatalogSync();
            _replayIdSetController.abortPending();
        },
        clearMemory  : () => {
            _abortCatalogSync();
            _replayIdSetController.clearMemory();
            _catalogSyncProgressStore.reset(true);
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
    const myGeneration = ++_syncGeneration;
    _clearPendingSyncRetryTimer();

    const existingInfoDict = await LocalData_Storage.StoreMpmFullReplayInfo.getAllDataDict();
    if (myGeneration !== _syncGeneration) {
        return { ok : false, reason : "disconnected" };
    }

    const neededReplayIdSet = new Set<number>();
    const infoArray         = data.getInfoArray();
    for (const info of infoArray) {
        const replayId      = info.getReplayId() ?? 0;
        const infoVersion   = info.getInfoVersion() ?? 0;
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

    const neededReplayIdArray   = [...neededReplayIdSet];
    const totalCount            = neededReplayIdArray.length;
    const totalBatches          = Math.ceil(totalCount / CATALOG_SYNC_BATCH_SIZE);

    if (totalCount > 0) {
        _catalogSyncProgressStore.setState({
            status         : "syncing",
            totalCount     : totalCount,
            completedCount : 0,
            currentBatch   : 0,
            totalBatches   : totalBatches,
            retryCount     : 0,
            lastErrorCode  : null,
            generation     : myGeneration,
        });

        let completedCount = 0;
        for (let batchIndex = 0; batchIndex < totalBatches; ++batchIndex) {
            const chunk     = neededReplayIdArray.slice(batchIndex * CATALOG_SYNC_BATCH_SIZE, (batchIndex + 1) * CATALOG_SYNC_BATCH_SIZE);
            let retryCount  = 0;

            while (true) {
                if (myGeneration !== _syncGeneration) {
                    return { ok : false, reason : "disconnected" };
                }

                const arrRes = await ReplayWar_Model_RwProxy.reqReplayGetReplayInfoArray(chunk);
                if (myGeneration !== _syncGeneration) {
                    return { ok : false, reason : "disconnected" };
                }

                if (arrRes.ok) {
                    await updateOnMsgReplayGetReplayInfoArray(arrRes.data);
                    if (myGeneration !== _syncGeneration) {
                        return { ok : false, reason : "disconnected" };
                    }

                    completedCount += chunk.length;
                    if (batchIndex + 1 < totalBatches) {
                        _catalogSyncProgressStore.setState({
                            status         : "syncing",
                            totalCount     : totalCount,
                            completedCount : completedCount,
                            currentBatch   : batchIndex + 1,
                            totalBatches   : totalBatches,
                            retryCount     : 0,
                            lastErrorCode  : null,
                            generation     : myGeneration,
                        });
                    }
                    break;
                }

                const isRateLimited = (arrRes.reason === "serverError")
                    && (arrRes.errorCode === Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0001);
                if (isRateLimited && Networks_Manager.isConnected() && (retryCount < CATALOG_SYNC_MAX_RETRY_COUNT)) {
                    ++retryCount;
                    _catalogSyncProgressStore.setState({
                        status         : "syncing",
                        totalCount     : totalCount,
                        completedCount : completedCount,
                        currentBatch   : batchIndex + 1,
                        totalBatches   : totalBatches,
                        retryCount     : retryCount,
                        lastErrorCode  : arrRes.errorCode,
                        generation     : myGeneration,
                    });

                    const delayMs = Math.min(CATALOG_SYNC_RETRY_MAX_DELAY_MS, CATALOG_SYNC_RETRY_BASE_DELAY_MS * (2 ** (retryCount - 1)));
                    await _waitForSyncRetryDelay(delayMs, myGeneration);
                    if (myGeneration !== _syncGeneration) {
                        return { ok : false, reason : "disconnected" };
                    }
                    if (!Networks_Manager.isConnected()) {
                        _catalogSyncProgressStore.setState({
                            status         : "error",
                            totalCount     : totalCount,
                            completedCount : completedCount,
                            currentBatch   : batchIndex + 1,
                            totalBatches   : totalBatches,
                            retryCount     : retryCount,
                            lastErrorCode  : null,
                            generation     : myGeneration,
                        });
                        return { ok : false, reason : "disconnected" };
                    }
                    continue;
                }

                _catalogSyncProgressStore.setState({
                    status         : "error",
                    totalCount     : totalCount,
                    completedCount : completedCount,
                    currentBatch   : batchIndex + 1,
                    totalBatches   : totalBatches,
                    retryCount     : retryCount,
                    lastErrorCode  : arrRes.reason === "serverError" ? arrRes.errorCode : null,
                    generation     : myGeneration,
                });
                return Networks_Manager.mapRpcResult(arrRes, () => new Set<number>());
            }
        }
    }

    if (myGeneration !== _syncGeneration) {
        return { ok : false, reason : "disconnected" };
    }

    const idSet = new Set(infoArray.map(v => v.getReplayId() ?? 0));
    _replayIdSetController.setData(null, idSet);
    _catalogSyncProgressStore.setState({
        status         : "ready",
        totalCount     : totalCount,
        completedCount : totalCount,
        currentBatch   : totalBatches,
        totalBatches   : totalBatches,
        retryCount     : 0,
        lastErrorCode  : null,
        generation     : myGeneration,
    });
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

    const normalMapId = Helpers_ProtoSchema_WarSerialization_SerialWar.getNormalMapId(warData);
    if (normalMapId != null) {
        const mapRawData    = Helpers_Misc.getExisted(await NormalMap_Model_NormalMapModel.getRawData(normalMapId));
        const unitDataArray = mapRawData.getUnitDataArray();
        const field         = Helpers_Misc.getExisted(warData.getField());

        warData.setSeedRandomCurrentState(warData.getSeedRandomInitialState()?.clone());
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
        const settingsForMfw = warData.getSettingsForMfw();
        if (settingsForMfw) {
            const initialWarData            = Helpers_Misc.getExisted(settingsForMfw.getInitialWarData());
            const seedRandomInitialState    = initialWarData.getSeedRandomInitialState();
            warData.setRemainingVotesForDraw(initialWarData.getRemainingVotesForDraw());
            warData.setDrawVoteManager(initialWarData.getDrawVoteManager()?.clone());
            warData.setWeatherManager(initialWarData.getWeatherManager()?.clone());
            warData.setWarEventManager(initialWarData.getWarEventManager()?.clone());
            warData.setPlayerManager(initialWarData.getPlayerManager()?.clone());
            warData.setTurnManager(initialWarData.getTurnManager()?.clone());
            warData.setField(initialWarData.getField()?.clone());
            warData.setSeedRandomInitialState(seedRandomInitialState?.clone());
            warData.setSeedRandomCurrentState(seedRandomInitialState?.clone());
            warData.setTaskObjectiveManager(initialWarData.getTaskObjectiveManager()?.clone());
        }
    }

    const war = new ReplayWar_Model_RwWar.RwWar(true);
    war.setReplayId(replayId);
    war.init(warData, await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(warData.getSettingsForCommon()?.getConfigVersion())));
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
