import {
    AppSessions_DomainReadModelRegistry,
    AuxiliaryTypes_CachedDataAccessor,
    AuxiliaryTypes_ChunkSync,
    AuxiliaryTypes_ReadResource,
    GameConfigs_Provider,
    Helpers_Misc,
    LocalData_Storage,
    Logger,
    MapEditor_Models_MeHelpers,
    MapEditor_Models_MeProxy,
    MapEditor_Models_MeWar,
    MapEditors_Constants,
    Maps_Constants,
    Networks_Manager,
    NormalMap_Model_NormalMapModel,
    Users_Model,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../../internal.ts";

import type { MapEditorData } from "../../proto/schema/CommonProto/Map/MapEditorData.ts";
import { MapRawData } from "../../proto/schema/CommonProto/Map/MapRawData.ts";
import type { S as MeDeleteSlotResponse } from "../../proto/schema/CommonProto/NetMessage/MsgMeDeleteSlot/S.ts";
import type { S as MeGetAllMapDataTimestampsResponse } from "../../proto/schema/CommonProto/NetMessage/MsgMeGetAllMapDataTimestamps/S.ts";
import type { S as MeGetMapDataResponse } from "../../proto/schema/CommonProto/NetMessage/MsgMeGetMapData/S.ts";
import type { S as MeGetMapDataArrayResponse } from "../../proto/schema/CommonProto/NetMessage/MsgMeGetMapDataArray/S.ts";
import type { S as MeGetMapDataTimestampResponse } from "../../proto/schema/CommonProto/NetMessage/MsgMeGetMapDataTimestamp/S.ts";
import type { GridMarkData } from "../../proto/schema/CommonProto/Structure/GridMarkData.ts";
import { WarEventFullData } from "../../proto/schema/CommonProto/WarEvent/WarEventFullData.ts";

export const SLOT_SYNC_BATCH_SIZE = 10;

const _slotSyncRunner = AuxiliaryTypes_ChunkSync.createChunkSyncRunner({
    batchSize : SLOT_SYNC_BATCH_SIZE,
});

export const SlotSyncProgressStore: AuxiliaryTypes_ChunkSync.ReadOnlyChunkSyncProgressStore = _slotSyncRunner.progressStore;

const _allDataTimestampsController = AuxiliaryTypes_ReadResource.createMemoryReadResource<null, ReadonlyMap<number, number | null>>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, ReadonlyMap<number, number | null>>({
        fetchData : async () => {
            const selfUserId = Users_Model.getSelfUserId();
            if (selfUserId == null) {
                return { ok : false, reason : "disconnected" };
            }
            const res = await MapEditor_Models_MeProxy.reqMeGetAllMapDataTimestamps();
            if (Users_Model.getSelfUserId() !== selfUserId) {
                return { ok : false, reason : "disconnected" };
            }
            return Networks_Manager.mapRpcResult(res, data => {
                const dict = new Map<number, number>();
                for (const info of data.getInfoArray()) {
                    dict.set(info.getSlotIndex() ?? 0, info.getDataTimestamp() ?? 0);
                }
                return dict;
            });
        },
    }),
    normalizeData : data => data == null ? null : new Map(data),
});
const _mapEditorDataController = AuxiliaryTypes_ReadResource.createLayeredReadResource<number, AuxiliaryTypes_AuxiliaryTypes.DecodedMapEditorData | null, number>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, AuxiliaryTypes_AuxiliaryTypes.DecodedMapEditorData | null>({
        maxBatchSize  : SLOT_SYNC_BATCH_SIZE,
        batchWindowMs : 12,
        fetchBatch    : async (slotIndexArray: readonly number[]) => {
            const selfUserId = Users_Model.getSelfUserId();
            if (selfUserId == null) {
                return { ok : false, reason : "disconnected" };
            }
            const res = await MapEditor_Models_MeProxy.reqMeGetMapDataArray(slotIndexArray);
            if (!res.ok) {
                return Networks_Manager.mapRpcResult(res, () => new Map<number, AuxiliaryTypes_AuxiliaryTypes.DecodedMapEditorData | null>());
            }
            if (Users_Model.getSelfUserId() !== selfUserId) {
                return { ok : false, reason : "disconnected" };
            }
            const map = new Map<number, AuxiliaryTypes_AuxiliaryTypes.DecodedMapEditorData | null>();
            for (const d of res.data.getDataArray()) {
                const decoded = await convertMapEditorData(d);
                if (Users_Model.getSelfUserId() !== selfUserId) {
                    return { ok : false, reason : "disconnected" };
                }
                map.set(d.getSlotIndex(), decoded);
            }
            return { ok : true, data : map };
        },
        onDataFetched : (slotIndex, data) => {
            const userId = Users_Model.getSelfUserId();
            if (userId == null) {
                return undefined;
            }
            return LocalData_Storage.StoreMeFullData.setData(userId, slotIndex, data ?? null);
        },
    }),
    getVersion   : async (slotIndex: number) => (await AllDataTimestampsResource.load(null))?.get(slotIndex) ?? null,
    isLocalFresh : (localData, timestamp) => (localData?.dataTimestamp ?? 0) === timestamp,
    readLocal    : (slotIndex: number) => {
        const userId = Users_Model.getSelfUserId();
        return userId == null ? Promise.resolve(null) : LocalData_Storage.StoreMeFullData.getData(userId, slotIndex);
    },
    writeLocal : async (slotIndex: number, data) => {
        const userId = Users_Model.getSelfUserId();
        if (userId != null) {
            await LocalData_Storage.StoreMeFullData.setData(userId, slotIndex, data);
        }
    },
    hydrateStaleLocal : false,
});

export const AllDataTimestampsResource: AuxiliaryTypes_ReadResource.ReadResource<null, ReadonlyMap<number, number | null>> = _allDataTimestampsController.resource;
export const MapEditorDataResource: AuxiliaryTypes_ReadResource.ReadResource<number, AuxiliaryTypes_AuxiliaryTypes.DecodedMapEditorData | null> = _mapEditorDataController.resource;

AppSessions_DomainReadModelRegistry.registerReadResource(
    "MapEditor_Models_MeModel.AllDataTimestampsResource",
    "user",
    {
        resource     : _allDataTimestampsController.resource,
        abortPending : () => {
            _slotSyncRunner.abort();
            _allDataTimestampsController.abortPending();
        },
        clearMemory : () => {
            _slotSyncRunner.reset();
            _allDataTimestampsController.clearMemory();
        },
    },
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "MapEditor_Models_MeModel.MapEditorDataResource",
    "user",
    _mapEditorDataController,
);

let _war                        : MapEditor_Models_MeWar.MeWar | null = null;

export function init(): void {
    // nothing to do.
}

export async function getAllDataTimestamps(): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<Map<number, AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>>>> {
    const data = await AllDataTimestampsResource.load(null);
    return data == null ? null : new Map(data);
}
function setAllDataTimestamps(dict: Map<number, number | null>): void {
    _allDataTimestampsController.setData(null, dict);
}

export function getMapEditorData(slotIndex: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_AuxiliaryTypes.DecodedMapEditorData>> {
    return MapEditorDataResource.load(slotIndex);
}
function setMapEditorData(slotIndex: number, data: AuxiliaryTypes_AuxiliaryTypes.DecodedMapEditorData | null): Promise<void> {
    return Helpers_Misc.getExisted(_mapEditorDataController.setDataAndPersist)(slotIndex, data);
}

export async function updateOnMsgMeGetAllMapDataTimestamps(data: MeGetAllMapDataTimestampsResponse): Promise<Networks_Manager.RpcResult<ReadonlyMap<number, number | null>>> {
    const selfUserId = Users_Model.getSelfUserId();
    if (selfUserId == null) {
        return { ok : false, reason : "disconnected" };
    }

    const token   = _slotSyncRunner.beginGeneration();
    const isValid = (): boolean => token.isCurrent() && (Users_Model.getSelfUserId() === selfUserId);

    const existingDataDict = await LocalData_Storage.StoreMeFullData.getAllDataDictForKey1(selfUserId);
    if (!isValid()) {
        return { ok : false, reason : "disconnected" };
    }

    const infoArray          = data.getInfoArray();
    const neededSlotIndexSet = new Set<number>();
    const resultDict         = new Map<number, number>();
    for (const info of infoArray) {
        const slotIndex     = info.getSlotIndex() ?? 0;
        const dataTimestamp = info.getDataTimestamp() ?? 0;
        resultDict.set(slotIndex, dataTimestamp);

        const existingData = existingDataDict?.get(slotIndex);
        if ((existingData == null) ||
            ((existingData.dataTimestamp ?? 0) !== dataTimestamp)
        ) {
            neededSlotIndexSet.add(slotIndex);
        } else {
            const snap = MapEditorDataResource.getSnapshot(slotIndex);
            if ((!_mapEditorDataController.hasKey(slotIndex)) || snap.isStale || snap.isFetching || ((snap.data?.dataTimestamp ?? 0) !== dataTimestamp)) {
                _mapEditorDataController.setData(slotIndex, existingData, { persist : false });
            }
        }
    }

    const orphanBatchEntries: Array<readonly [number, number, null]> = [];
    if (existingDataDict != null) {
        for (const existingSlotIndex of existingDataDict.keys()) {
            if (!resultDict.has(existingSlotIndex)) {
                _mapEditorDataController.setData(existingSlotIndex, null, { persist : false });
                orphanBatchEntries.push([selfUserId, existingSlotIndex, null]);
            }
        }
    }
    if (orphanBatchEntries.length > 0) {
        try {
            await LocalData_Storage.StoreMeFullData.setDataBatch(orphanBatchEntries);
        } catch (error) {
            Logger.warn("MeModel.updateOnMsgMeGetAllMapDataTimestamps() failed to delete orphan slots.", error);
        }
        if (!isValid()) {
            return { ok : false, reason : "disconnected" };
        }
    }

    const syncRes = await _slotSyncRunner.run(
        {
            ids          : [...neededSlotIndexSet],
            isOuterValid : () => Users_Model.getSelfUserId() === selfUserId,
            fetchChunk   : chunk => MapEditor_Models_MeProxy.reqMeGetMapDataArray(chunk),
            applyChunk   : (resData, isCurrent) => _applyMeMapDataArrayBatch(resData, selfUserId, isCurrent),
            onComplete   : () => {
                setAllDataTimestamps(resultDict);
            },
        },
        token,
    );
    if (!syncRes.ok) {
        return AuxiliaryTypes_ChunkSync.toFailureRpcResult(syncRes);
    }

    return { ok : true, data : resultDict };
}

async function _applyMeMapDataArrayBatch(
    data           : MeGetMapDataArrayResponse,
    expectedUserId : number,
    isCurrent      : () => boolean,
): Promise<void> {
    const decodedEntries: Array<readonly [number, AuxiliaryTypes_AuxiliaryTypes.DecodedMapEditorData | null]> = [];
    for (const d of data.getDataArray()) {
        if ((!isCurrent()) || (Users_Model.getSelfUserId() !== expectedUserId)) {
            return;
        }
        const decoded = await convertMapEditorData(d);
        if ((!isCurrent()) || (Users_Model.getSelfUserId() !== expectedUserId)) {
            return;
        }
        decodedEntries.push([d.getSlotIndex(), decoded]);
    }
    if ((!isCurrent()) || (Users_Model.getSelfUserId() !== expectedUserId)) {
        return;
    }

    const batchEntries: Array<readonly [number, number, AuxiliaryTypes_AuxiliaryTypes.DecodedMapEditorData | null]> = [];
    for (const [slotIndex, decoded] of decodedEntries) {
        _mapEditorDataController.setData(slotIndex, decoded, { persist : false });
        batchEntries.push([expectedUserId, slotIndex, decoded]);
    }
    if (batchEntries.length > 0) {
        try {
            await LocalData_Storage.StoreMeFullData.setDataBatch(batchEntries);
        } catch (error) {
            Logger.warn("MeModel.updateOnMsgMeGetMapDataArray() failed to persist batch.", error);
        }
    }
}

export async function updateOnMsgMeGetMapDataArray(data: MeGetMapDataArrayResponse): Promise<void> {
    const selfUserId = Users_Model.getSelfUserId();
    if (selfUserId == null) {
        return;
    }
    await _applyMeMapDataArrayBatch(data, selfUserId, () => true);
}

export async function updateOnMsgMeGetMapDataTimestamp(data: MeGetMapDataTimestampResponse): Promise<void> {
    const selfUserId = Users_Model.getSelfUserId();
    if (selfUserId == null) {
        return;
    }

    const prevDict = await AllDataTimestampsResource.load(null);
    if (Users_Model.getSelfUserId() !== selfUserId) {
        return;
    }
    if (prevDict != null) {
        const nextDict = new Map(prevDict);
        nextDict.set(data.getSlotIndex() ?? 0, data.getDataTimestamp() ?? null);
        setAllDataTimestamps(nextDict);
    }
}

export async function updateOnMsgMeGetMapData(msg: MeGetMapDataResponse): Promise<void> {
    const selfUserId = Users_Model.getSelfUserId();
    if (selfUserId == null) {
        return;
    }

    const decoded = await convertMapEditorData(msg.getData() ?? null);
    if (Users_Model.getSelfUserId() !== selfUserId) {
        return;
    }
    await setMapEditorData(msg.getSlotIndex() ?? 0, decoded);
}

export async function updateOnMsgMeDeleteSlot(data: MeDeleteSlotResponse): Promise<void> {
    const selfUserId = Users_Model.getSelfUserId();
    if (selfUserId == null) {
        return;
    }

    const slotIndex = data.getSlotIndex() ?? 0;
    const prevDict  = await AllDataTimestampsResource.load(null);
    if (Users_Model.getSelfUserId() !== selfUserId) {
        return;
    }
    if ((prevDict != null) && (prevDict.has(slotIndex))) {
        const nextDict = new Map(prevDict);
        nextDict.delete(slotIndex);
        setAllDataTimestamps(nextDict);
    }
    return setMapEditorData(slotIndex, null);
}

////////////////////////////////////////////////////////////////////////////////////////////////////
export async function getReviewingMapSlotIndex(): Promise<number | null> {
    const maxSlotsCount = getMaxSlotsCount();
    for (let slotIndex = 0; slotIndex < maxSlotsCount; ++slotIndex) {
        if ((await getMapEditorData(slotIndex))?.reviewStatus === Maps_Constants.ReviewStatus.Reviewing) {
            return slotIndex;
        }
    }

    return null;
}

export function getMaxSlotsCount(): number {
    return Users_Model.getIsSelfMapCommittee() ? MapEditors_Constants.SlotConstants.MaxSlotCountForCommittee : MapEditors_Constants.SlotConstants.MaxSlotCountForNormal;
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Functions for managing war.
////////////////////////////////////////////////////////////////////////////////////////////////////
export async function loadWar({ mapRawData, slotIndex, isReview, srcNormalMapIdForAddEvent, gridMarkData }: {
    mapRawData                  : AuxiliaryTypes_AuxiliaryTypes.Undefinable<MapRawData>;
    slotIndex                   : number;
    isReview                    : boolean;
    srcNormalMapIdForAddEvent   : number | null;
    gridMarkData                : AuxiliaryTypes_AuxiliaryTypes.Undefinable<GridMarkData>;
}): Promise<MapEditor_Models_MeWar.MeWar> {
    if (_war) {
        Logger.warn(`MeManager.loadWar() another war has been loaded already!`);
        unloadWar();
    }

    const gameConfig    = await GameConfigs_Provider.getLatestGameConfig();
    _war                = new MapEditor_Models_MeWar.MeWar(true);
    await _war.initWithMapRawData({
        mapRawData                : mapRawData ?? await MapEditor_Models_MeHelpers.createDefaultMapRawData(slotIndex, gameConfig),
        slotIndex                 : slotIndex,
        gameConfig                : gameConfig,
        srcNormalMapIdForAddEvent : srcNormalMapIdForAddEvent,
        gridMarkData              : gridMarkData,
    });
    _war.setIsMapModified(false);
    _war.setIsReviewingMap(isReview);
    _war.startRunning()
        .startRunningView();

    return _war;
}

export function unloadWar(): void {
    if (_war) {
        _war.dispose();
        _war = null;
    }
}

export function getWar(): MapEditor_Models_MeWar.MeWar | null {
    return _war;
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Helpers.
////////////////////////////////////////////////////////////////////////////////////////////////////
async function convertMapEditorData(data: MapEditorData | null): Promise<AuxiliaryTypes_AuxiliaryTypes.DecodedMapEditorData | null> {
    if (data == null) {
        return null;
    }

    const encodedMapRawData         = data.getEncodedMapRawData();
    const reviewStatus              = data.getReviewStatus();
    const srcNormalMapIdForAddEvent = data.getSrcNormalMapIdForAddEvent() ?? null;
    const slotIndex                 = data.getSlotIndex();
    if (srcNormalMapIdForAddEvent == null) {
        return {
            slotIndex                 : slotIndex,
            reviewStatus              : reviewStatus,
            reviewComment             : data.getReviewComment() ?? null,
            mapRawData                : await handleDeprecatedData(encodedMapRawData),
            srcNormalMapIdForAddEvent : srcNormalMapIdForAddEvent,
            dataTimestamp             : data.getDataTimestamp(),
            gridMarkData              : data.getGridMarkData(),
        };
    } else {
        const srcMapRawData = Helpers_Misc.getExisted(await NormalMap_Model_NormalMapModel.getRawData(srcNormalMapIdForAddEvent)).clone();
        const mapRawData    = MapRawData.decode(Helpers_Misc.getExisted(encodedMapRawData));
        mapRawData.setDesignerName(srcMapRawData.getDesignerName());
        mapRawData.setDesignerUserId(srcMapRawData.getDesignerUserId());
        mapRawData.setMapExtraText(srcMapRawData.getMapExtraText());
        mapRawData.setMapHeight(srcMapRawData.getMapHeight());
        mapRawData.setNormalMapId(srcMapRawData.getNormalMapId());
        mapRawData.setMapNameArray(srcMapRawData.getMapNameArray());
        mapRawData.setMapTagIdFlags(srcMapRawData.getMapTagIdFlags());
        mapRawData.setMapWidth(srcMapRawData.getMapWidth());
        mapRawData.setModifiedTime(srcMapRawData.getModifiedTime());
        mapRawData.setPlayersCountUnneutral(srcMapRawData.getPlayersCountUnneutral());
        mapRawData.setTileDataArray(srcMapRawData.getTileDataArray());
        mapRawData.setUnitDataArray(srcMapRawData.getUnitDataArray());
        mapRawData.setTileCustomNameArray(srcMapRawData.getTileCustomNameArray());
        mapRawData.setUnitCustomNameArray(srcMapRawData.getUnitCustomNameArray());

        {
            const newRuleArray = srcMapRawData.getTemplateWarRuleArray();
            for (const newRule of newRuleArray) {
                newRule.createIfNotExistsRuleAvailability().setCanMcw(true);

                const ruleId        = newRule.getRuleId();
                const existingRule  = mapRawData.getTemplateWarRuleArray().find(v => (v.getRuleId()) === ruleId);
                if (existingRule) {
                    newRule.setMapSimpleDialogueIdArray(existingRule.getMapSimpleDialogueIdArray());
                }
            }
            mapRawData.setTemplateWarRuleArray(newRuleArray);
        }

        const srcWarEventFullData   = srcMapRawData.getWarEventFullData() ?? new WarEventFullData();
        const newWarEventFullData   = mapRawData.getWarEventFullData();
        if (newWarEventFullData) {
            {
                const srcEventArray = srcWarEventFullData.getEventArray();
                for (const event of newWarEventFullData.getEventArray()) {
                    if (srcEventArray.every(v => v.getEventId() != event.getEventId())) {
                        srcEventArray.push(event);
                    }
                }
            }
            {
                const srcActionArray = srcWarEventFullData.getActionArray();
                for (const action of newWarEventFullData.getActionArray()) {
                    if (srcActionArray.every(v => v.getWeaCommonData()?.getActionId() != action.getWeaCommonData()?.getActionId())) {
                        srcActionArray.push(action);
                    }
                }
            }
            {
                const srcNodeArray = srcWarEventFullData.getConditionNodeArray();
                for (const node of newWarEventFullData.getConditionNodeArray()) {
                    if (srcNodeArray.every(v => v.getNodeId() != node.getNodeId())) {
                        srcNodeArray.push(node);
                    }
                }
            }
            {
                const srcConditionArray = srcWarEventFullData.getConditionArray();
                for (const condition of newWarEventFullData.getConditionArray()) {
                    if (srcConditionArray.every(v => v.getWecCommonData()?.getConditionId() != condition.getWecCommonData()?.getConditionId())) {
                        srcConditionArray.push(condition);
                    }
                }
            }
        }
        mapRawData.setWarEventFullData(srcWarEventFullData);

        return {
            slotIndex                 : slotIndex,
            reviewStatus              : reviewStatus,
            reviewComment             : data.getReviewComment() ?? null,
            mapRawData                : mapRawData,
            srcNormalMapIdForAddEvent : srcNormalMapIdForAddEvent,
            dataTimestamp             : data.getDataTimestamp(),
            gridMarkData              : data.getGridMarkData(),
        };
    }
}
async function handleDeprecatedData(encodedMapRawData: AuxiliaryTypes_AuxiliaryTypes.Undefinable<Uint8Array>): Promise<MapRawData | null> {
    const mapRawData = encodedMapRawData ? MapRawData.decode(encodedMapRawData) : null;
    if (mapRawData == null) {
        return null;
    }

    if ((!mapRawData.getMapWidth()) && (mapRawData.getCampaignMapData())) {
        await GameConfigs_Provider.getLatestGameConfig();

        mapRawData.setDesignerName(mapRawData.getDesignerName() ?? Users_Model.getSelfNickname());
        mapRawData.setDesignerUserId(mapRawData.getDesignerUserId() ?? Users_Model.getSelfUserId());
        mapRawData.setMapWidth(mapRawData.getMapWidth());
        mapRawData.setMapHeight(mapRawData.getMapHeight());
        mapRawData.setPlayersCountUnneutral(mapRawData.getPlayersCountUnneutral());
        mapRawData.setModifiedTime(mapRawData.getModifiedTime());
        mapRawData.setMapNameArray(mapRawData.getMapNameArray());
        mapRawData.setTileDataArray(
            mapRawData.getTileDataArray(),
        );
        mapRawData.setWarEventFullData(mapRawData.getWarEventFullData() ?? new WarEventFullData());
    }

    return mapRawData;
}
