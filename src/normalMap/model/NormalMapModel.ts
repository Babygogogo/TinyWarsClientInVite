import {
    AppSessions_DomainReadModelRegistry,
    AuxiliaryTypes_CachedDataAccessor,
    AuxiliaryTypes_ChunkSync,
    AuxiliaryTypes_ReadResource,
    Utils_ClientErrorCode,
    Helpers_Misc,
    Users_Model,
    Lang_Utils,
    NormalMap_Model_NormalMapProxy,
    Maps_Constants,
    Lobby_BadgeController,
    LocalData_Storage,
    Logger,
    Networks_Manager,
    type AuxiliaryTypes_MapFilter,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../../internal.ts";
import type { MapEditorData } from "../../proto/schema/CommonProto/Map/MapEditorData.ts";
import type { MapRawData } from "../../proto/schema/CommonProto/Map/MapRawData.ts";
import type { MapTag } from "../../proto/schema/CommonProto/Map/MapTag.ts";
import { NormalMapBriefData } from "../../proto/schema/CommonProto/Map/NormalMapBriefData.ts";
import type { S as MapGetRawDataResponse } from "../../proto/schema/CommonProto/NetMessage/MsgMapGetRawData/S.ts";
import type { S as MmAddWarRuleResponse } from "../../proto/schema/CommonProto/NetMessage/MsgMmAddWarRule/S.ts";
import type { S as MmDeleteWarRuleResponse } from "../../proto/schema/CommonProto/NetMessage/MsgMmDeleteWarRule/S.ts";
import type { S as MmSetMapNameResponse } from "../../proto/schema/CommonProto/NetMessage/MsgMmSetMapName/S.ts";
import type { S as MmSetMapTagIdFlagsResponse } from "../../proto/schema/CommonProto/NetMessage/MsgMmSetMapTagIdFlags/S.ts";
import type { S as MmSetWarRuleAvailabilityResponse } from "../../proto/schema/CommonProto/NetMessage/MsgMmSetWarRuleAvailability/S.ts";
import type { S as MmSetWarRuleFixedTileThemeResponse } from "../../proto/schema/CommonProto/NetMessage/MsgMmSetWarRuleFixedTileTheme/S.ts";
import type { S as MmSetWarRuleNameResponse } from "../../proto/schema/CommonProto/NetMessage/MsgMmSetWarRuleName/S.ts";
import type { S as NormalMapGetAllEnabledBriefDataVersionsResponse } from "../../proto/schema/CommonProto/NetMessage/MsgNormalMapGetAllEnabledBriefDataVersions/S.ts";
import type { S as NormalMapGetBriefDataResponse } from "../../proto/schema/CommonProto/NetMessage/MsgNormalMapGetBriefData/S.ts";
import type { S as NormalMapGetBriefDataArrayResponse } from "../../proto/schema/CommonProto/NetMessage/MsgNormalMapGetBriefDataArray/S.ts";
import type { S as NormalMapGetBriefDataVersionResponse } from "../../proto/schema/CommonProto/NetMessage/MsgNormalMapGetBriefDataVersion/S.ts";

export const BRIEF_DATA_SCHEMA_VERSION        = 1;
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

export function checkIsBriefDataSchemaCurrent(data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<NormalMapBriefData>): boolean {
    return (data?.getSchemaVersion() ?? 0) >= BRIEF_DATA_SCHEMA_VERSION;
}

export function checkBriefDataHasRankedRule(briefData: NormalMapBriefData, hasFog: boolean): boolean {
    return (!!briefData.getNormalMapExtraData()?.getIsEnabled())
        && (!!briefData.getRuleAvailability()?.getCanMrw())
        && briefData.getBriefWarRuleArray().some(v =>
            (!!v.getRuleAvailability()?.getCanMrw()) && (hasFog === !!v.getHasFogByDefault()),
        );
}

const _mapTagController = AuxiliaryTypes_ReadResource.createMemoryReadResource<null, MapTag>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, MapTag>({
        fetchData : async () => Networks_Manager.mapRpcResult(
            await NormalMap_Model_NormalMapProxy.reqMapGetMapTag(),
            data => data.getMapTag() ?? null,
        ),
    }),
});
const _reviewingMapsController = AuxiliaryTypes_ReadResource.createMemoryReadResource<null, readonly MapEditorData[]>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, readonly MapEditorData[]>({
        fetchData : async () => Networks_Manager.mapRpcResult(
            await NormalMap_Model_NormalMapProxy.reqMmGetReviewingMaps(),
            data => data.getMaps(),
        ),
        dataExpireTime : 60,
    }),
    normalizeData : data => data == null ? null : Object.freeze([...data]),
});
const _enabledNormalMapIdSetController = AuxiliaryTypes_ReadResource.createMemoryReadResource<null, ReadonlySet<number>>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, ReadonlySet<number>>({
        fetchData : async () => Networks_Manager.mapRpcResult(
            await NormalMap_Model_NormalMapProxy.reqNormalMapGetAllEnabledBriefDataVersions(),
            data => new Set(data.getInfoArray().map(v => v.getNormalMapId() ?? 0)),
        ),
    }),
    normalizeData : data => data == null ? null : new Set(data),
});
const _briefDataVersionController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, number>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, number>({
        fetchData : async (normalMapId: number) => Networks_Manager.mapRpcResult(
            await NormalMap_Model_NormalMapProxy.reqNormalMapGetBriefDataVersion(normalMapId),
            data => data.getDataVersion() ?? 0,
        ),
    }),
});
const _briefDataController = AuxiliaryTypes_ReadResource.createLayeredReadResource<number, NormalMapBriefData, number>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, NormalMapBriefData>({
        maxBatchSize  : CATALOG_SYNC_BATCH_SIZE,
        batchWindowMs : 12,
        fetchBatch    : async (normalMapIdArray: readonly number[]) => Networks_Manager.mapRpcResult(
            await NormalMap_Model_NormalMapProxy.reqNormalMapGetBriefDataArray(normalMapIdArray),
            data => {
                const map = new Map<number, NormalMapBriefData>();
                for (const encodedData of data.getEncodedBriefDataArray()) {
                    const briefData   = NormalMapBriefData.decode(encodedData);
                    const normalMapId = briefData.getNormalMapExtraData()?.getNormalMapId();
                    if (normalMapId != null) {
                        map.set(normalMapId, briefData);
                    }
                }
                return map;
            },
        ),
        onDataFetched : (normalMapId, data) => data == null
            ? undefined
            : LocalData_Storage.StoreNormalMapBriefData.setData(normalMapId, data),
    }),
    getVersion        : (normalMapId: number) => getBriefDataVersion(normalMapId),
    isLocalFresh      : (localData, version) => (localData.getDataVersion() === version) && checkIsBriefDataSchemaCurrent(localData),
    readLocal         : (normalMapId: number) => LocalData_Storage.StoreNormalMapBriefData.getData(normalMapId),
    writeLocal        : (normalMapId: number, data) => LocalData_Storage.StoreNormalMapBriefData.setData(normalMapId, data),
    hydrateStaleLocal : true,
});
const _rawDataController = AuxiliaryTypes_ReadResource.createLayeredReadResource<number, MapRawData, number>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, MapRawData>({
        fetchData : async (normalMapId: number) => Networks_Manager.mapRpcResult(
            await NormalMap_Model_NormalMapProxy.reqGetMapRawData(normalMapId),
            data => data.getMapRawData() ?? null,
        ),
    }),
    getVersion        : async (normalMapId: number) => (await getBriefData(normalMapId))?.getMapModifiedTime() ?? null,
    isLocalFresh      : (localData, version) => localData.getModifiedTime() === version,
    readLocal         : (normalMapId: number) => LocalData_Storage.StoreNormalMapRawData.getData(normalMapId),
    writeLocal        : (normalMapId: number, data) => LocalData_Storage.StoreNormalMapRawData.setData(normalMapId, data),
    hydrateStaleLocal : true,
});

export const MapTagResource: AuxiliaryTypes_ReadResource.ReadResource<null, MapTag> = _mapTagController.resource;
export const ReviewingMapsResource: AuxiliaryTypes_ReadResource.ReadResource<null, readonly MapEditorData[]> = _reviewingMapsController.resource;
export const EnabledNormalMapIdSetResource: AuxiliaryTypes_ReadResource.ReadResource<null, ReadonlySet<number>> = _enabledNormalMapIdSetController.resource;
export const BriefDataVersionResource: AuxiliaryTypes_ReadResource.ReadResource<number, number> = _briefDataVersionController.resource;
export const BriefDataResource: AuxiliaryTypes_ReadResource.ReadResource<number, NormalMapBriefData> = _briefDataController.resource;
export const RawDataResource: AuxiliaryTypes_ReadResource.ReadResource<number, MapRawData> = _rawDataController.resource;

AppSessions_DomainReadModelRegistry.registerReadResource(
    "NormalMap_Model_NormalMapModel.MapTagResource",
    "public",
    _mapTagController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "NormalMap_Model_NormalMapModel.ReviewingMapsResource",
    "user",
    _reviewingMapsController,
    { reconnectPolicy : "invalidate" },
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "NormalMap_Model_NormalMapModel.EnabledNormalMapIdSetResource",
    "public",
    {
        resource     : _enabledNormalMapIdSetController.resource,
        abortPending : () => {
            _catalogSyncRunner.abort();
            _enabledNormalMapIdSetController.abortPending();
        },
        clearMemory  : () => {
            _catalogSyncRunner.reset();
            _enabledNormalMapIdSetController.clearMemory();
        },
    },
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "NormalMap_Model_NormalMapModel.BriefDataVersionResource",
    "public",
    _briefDataVersionController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "NormalMap_Model_NormalMapModel.BriefDataResource",
    "public",
    _briefDataController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "NormalMap_Model_NormalMapModel.RawDataResource",
    "public",
    _rawDataController,
);

export function init(): void {
    // nothing to do.
}

export async function getEnabledNormalMapIdSet(): Promise<Set<number>> {
    return new Set(await EnabledNormalMapIdSetResource.load(null) ?? []);
}
export async function getNormalMapIdArrayForRankedMatch(hasFog: boolean): Promise<number[]> {
    const normalMapIdArray  : number[] = [];
    const promiseArray      : Promise<void>[] = [];
    for (const normalMapId of await getEnabledNormalMapIdSet()) {
        promiseArray.push((async () => {
            const mapBriefData = await getBriefData(normalMapId);
            if ((mapBriefData != null) && (checkBriefDataHasRankedRule(mapBriefData, hasFog))) {
                normalMapIdArray.push(normalMapId);
            }
        })());
    }

    await Promise.all(promiseArray);
    return normalMapIdArray;
}

export async function getBriefDataVersion(normalMapId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>> {
    if ((await EnabledNormalMapIdSetResource.load(null)) == null) {
        return null;
    }

    return BriefDataVersionResource.load(normalMapId);
}
function setBriefDataVersion(normalMapId: number, dataVersion: number): void {
    _briefDataVersionController.setData(normalMapId, dataVersion);
}

export function getBriefData(normalMapId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<NormalMapBriefData>> {
    return BriefDataResource.load(normalMapId);
}
function setBriefData(normalMapId: number, data: NormalMapBriefData | null): Promise<void> {
    return Helpers_Misc.getExisted(_briefDataController.setDataAndPersist)(normalMapId, data);
}

export function getRawData(normalMapId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<MapRawData>> {
    return RawDataResource.load(normalMapId);
}
function setRawData(normalMapId: number, mapRawData: MapRawData | null): Promise<void> {
    return Helpers_Misc.getExisted(_rawDataController.setDataAndPersist)(normalMapId, mapRawData);
}

export async function updateOnMsgNormalMapGetAllEnabledBriefDataVersions(data: NormalMapGetAllEnabledBriefDataVersionsResponse): Promise<Networks_Manager.RpcResult<ReadonlySet<number>>> {
    const token = _catalogSyncRunner.beginGeneration();

    const existingDataDict = await LocalData_Storage.StoreNormalMapBriefData.getAllDataDict();
    if (!token.isCurrent()) {
        return { ok : false, reason : "disconnected" };
    }

    const neededNormalMapIdSet = new Set<number>();
    const infoArray            = data.getInfoArray();
    for (const info of infoArray) {
        const normalMapId = info.getNormalMapId() ?? 0;
        const dataVersion = info.getDataVersion() ?? 0;
        setBriefDataVersion(normalMapId, dataVersion);

        const existingData = existingDataDict.get(normalMapId);
        if ((existingData == null) || ((existingData.getDataVersion() ?? 0) !== dataVersion) || (!checkIsBriefDataSchemaCurrent(existingData))) {
            neededNormalMapIdSet.add(normalMapId);
        } else {
            const snap = BriefDataResource.getSnapshot(normalMapId);
            if ((!_briefDataController.hasKey(normalMapId)) || snap.isStale || snap.isFetching || (snap.data?.getDataVersion() !== dataVersion) || (!checkIsBriefDataSchemaCurrent(snap.data))) {
                _briefDataController.setData(normalMapId, existingData, { persist : false });
            }
        }
    }

    const idSet   = new Set(infoArray.map(v => v.getNormalMapId() ?? 0));
    const syncRes = await _catalogSyncRunner.run(
        {
            ids        : [...neededNormalMapIdSet],
            fetchChunk : chunk => NormalMap_Model_NormalMapProxy.reqNormalMapGetBriefDataArray(chunk),
            applyChunk : resData => updateOnMsgNormalMapGetBriefDataArray(resData),
            onComplete : () => {
                _enabledNormalMapIdSetController.setData(null, idSet);
            },
        },
        token,
    );
    if (!syncRes.ok) {
        return AuxiliaryTypes_ChunkSync.toFailureRpcResult(syncRes);
    }
    return { ok : true, data : idSet };
}

export async function updateOnMsgNormalMapGetBriefDataArray(data: NormalMapGetBriefDataArrayResponse): Promise<void> {
    const entries: Array<readonly [number, NormalMapBriefData]> = [];
    for (const encodedData of data.getEncodedBriefDataArray()) {
        const briefData   = NormalMapBriefData.decode(encodedData);
        const normalMapId = briefData.getNormalMapExtraData()?.getNormalMapId();
        if (normalMapId != null) {
            _briefDataController.setData(normalMapId, briefData, { persist : false });
            entries.push([normalMapId, briefData]);
        }
    }
    if (entries.length > 0) {
        try {
            await LocalData_Storage.StoreNormalMapBriefData.setDataBatch(entries);
        } catch (error) {
            Logger.warn("NormalMapModel.updateOnMsgNormalMapGetBriefDataArray() failed to persist batch.", error);
        }
    }
}

export async function updateOnMsgNormalMapGetBriefDataVersion(data: NormalMapGetBriefDataVersionResponse): Promise<void> {
    const normalMapId = data.getNormalMapId() ?? 0;
    setBriefDataVersion(normalMapId, data.getDataVersion() ?? 0);

    const prevSet = await EnabledNormalMapIdSetResource.load(null);
    if (prevSet == null) {
        return;
    }
    const isEnabled = !!data.getIsEnabled();
    if (isEnabled === prevSet.has(normalMapId)) {
        return;
    }
    const nextSet = new Set(prevSet);
    if (isEnabled) {
        nextSet.add(normalMapId);
    } else {
        nextSet.delete(normalMapId);
    }
    _enabledNormalMapIdSetController.setData(null, nextSet);
}

export function updateOnMsgNormalMapGetBriefData(data: NormalMapGetBriefDataResponse): Promise<void> {
    const normalMapId           = data.getNormalMapId() ?? 0;
    const normalMapBriefData    = data.getNormalMapBriefData() ?? null;
    // if (normalMapBriefData?.normalMapExtraData?.isEnabled) {
    //     addEnabledNormalMapId(normalMapId);
    // } else {
    //     deleteEnabledNormalMapId(normalMapId);
    // }

    return setBriefData(normalMapId, normalMapBriefData);
}

export function updateOnMsgMapGetRawData(data: MapGetRawDataResponse): Promise<void> {
    return setRawData(data.getNormalMapId() ?? 0, data.getMapRawData() ?? null);
}

export async function updateOnMsgMmSetMapName(data: MmSetMapNameResponse): Promise<void> {
    const normalMapId  = Helpers_Misc.getExisted(data.getNormalMapId(), Utils_ClientErrorCode.ClientErrorCode.WarMapModel_UpdateOnSetMapName_00);
    const mapNameArray = data.getMapNameArray();
    const mapBriefData = await getBriefData(normalMapId);
    if (mapBriefData != null) {
        const nextBrief = mapBriefData.clone();
        nextBrief.setMapNameArray(mapNameArray.map(v => v.clone()));
        await setBriefData(normalMapId, nextBrief);
    }

    const mapRawData = await getRawData(normalMapId);
    if (mapRawData != null) {
        const nextRaw = mapRawData.clone();
        nextRaw.setMapNameArray(mapNameArray.map(v => v.clone()));
        await setRawData(normalMapId, nextRaw);
    }
}
export async function updateOnMsgMmAddWarRule(data: MmAddWarRuleResponse): Promise<void> {
    const normalMapId     = Helpers_Misc.getExisted(data.getNormalMapId());
    const templateWarRule = Helpers_Misc.getExisted(data.getTemplateWarRule());
    const mapRawData      = Helpers_Misc.getExisted(await getRawData(normalMapId));
    const nextRaw         = mapRawData.clone();
    nextRaw.getTemplateWarRuleArray().push(templateWarRule.clone());
    await setRawData(normalMapId, nextRaw);
}
export async function updateOnMsgMmDeleteWarRule(data: MmDeleteWarRuleResponse): Promise<void> {
    const normalMapId = Helpers_Misc.getExisted(data.getNormalMapId());
    const ruleId      = Helpers_Misc.getExisted(data.getRuleId());
    const mapRawData  = Helpers_Misc.getExisted(await getRawData(normalMapId));
    const index       = mapRawData.getTemplateWarRuleArray().findIndex(v => v.getRuleId() === ruleId);
    if (index < 0) {
        return;
    }
    const nextRaw = mapRawData.clone();
    nextRaw.getTemplateWarRuleArray().splice(index, 1);
    await setRawData(normalMapId, nextRaw);
}
export async function updateOnMsgMmSetWarRuleName(data: MmSetWarRuleNameResponse): Promise<void> {
    const normalMapId = data.getNormalMapId() ?? 0;
    const ruleId      = data.getRuleId() ?? 0;
    const mapRawData  = await getRawData(normalMapId);
    if ((mapRawData == null) || (!mapRawData.getTemplateWarRuleArray().some(v => v.getRuleId() === ruleId))) {
        return;
    }
    const nextRaw  = mapRawData.clone();
    const nextRule = nextRaw.getTemplateWarRuleArray().find(v => v.getRuleId() === ruleId);
    if (nextRule == null) {
        return;
    }
    nextRule.setRuleNameArray(data.getRuleNameArray().map(v => v.clone()));
    await setRawData(normalMapId, nextRaw);
}
export async function updateOnMsgMmSetWarRuleFixedTileTheme(data: MmSetWarRuleFixedTileThemeResponse): Promise<void> {
    const normalMapId = data.getNormalMapId() ?? 0;
    const ruleId      = data.getRuleId() ?? 0;
    const mapRawData  = await getRawData(normalMapId);
    if ((mapRawData == null) || (!mapRawData.getTemplateWarRuleArray().some(v => v.getRuleId() === ruleId))) {
        return;
    }
    const nextRaw  = mapRawData.clone();
    const nextRule = nextRaw.getTemplateWarRuleArray().find(v => v.getRuleId() === ruleId);
    if (nextRule == null) {
        return;
    }
    nextRule.createIfNotExistsWarRuleCommonData().setFixedTileTheme(data.getTileTheme());
    await setRawData(normalMapId, nextRaw);
}
export async function updateOnMsgMmSetWarRuleAvailability(data: MmSetWarRuleAvailabilityResponse): Promise<void> {
    const normalMapId = Helpers_Misc.getExisted(data.getNormalMapId());
    const ruleId      = data.getRuleId();
    const mapRawData  = Helpers_Misc.getExisted(await getRawData(normalMapId));
    Helpers_Misc.getExisted(mapRawData.getTemplateWarRuleArray().find(v => v.getRuleId() === ruleId));
    const nextRaw  = mapRawData.clone();
    const nextRule = Helpers_Misc.getExisted(nextRaw.getTemplateWarRuleArray().find(v => v.getRuleId() === ruleId));
    nextRule.setRuleAvailability(data.getAvailability()?.clone() ?? null);
    await setRawData(normalMapId, nextRaw);
}
export async function updateOnMsgMmSetMapTagIdFlags(data: MmSetMapTagIdFlagsResponse): Promise<void> {
    const normalMapId = Helpers_Misc.getExisted(data.getNormalMapId());
    const mapRawData  = Helpers_Misc.getExisted(await getRawData(normalMapId));
    const nextRaw     = mapRawData.clone();
    nextRaw.setMapTagIdFlags(data.getMapTagIdFlags());
    await setRawData(normalMapId, nextRaw);
}

export async function getMapNameInCurrentLanguage(normalMapId: number): Promise<string | null> {
    const mapBriefData = await getBriefData(normalMapId);
    if (!mapBriefData) {
        return null;
    } else {
        return Lang_Utils.getLanguageText({ textArray : mapBriefData.getMapNameArray() });
    }
}
export async function getDesignerName(normalMapId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<string>> {
    return (await getBriefData(normalMapId))?.getDesignerName();
}
export async function getTotalPlayedTimes(normalMapId: number): Promise<number> {
    const mapBriefData  = Helpers_Misc.getExisted(await getBriefData(normalMapId));
    let totalTimes      = 0;
    for (const statisticsForRule of mapBriefData.getNormalMapExtraData()?.getMapWarStatistics()?.getStatisticsForRuleArray() ?? []) {
        for (const info of statisticsForRule.getStatisticsForTurnArray()) {
            totalTimes += info.getTotalGames();
        }
    }

    return totalTimes;
}
export async function getAverageRating(normalMapId: number): Promise<number | null> {
    const normalMapBriefData    = await getBriefData(normalMapId);
    const normalMapExtraData    = normalMapBriefData ? normalMapBriefData.getNormalMapExtraData() : null;
    const totalRaters           = normalMapExtraData ? normalMapExtraData.getTotalRaters() : null;
    return totalRaters
        ? ((normalMapExtraData?.getTotalRating() ?? 0) / totalRaters)
        : null;
}
export async function getTotalRatersCount(normalMapId: number): Promise<number | null> {
    const mapBriefData = await getBriefData(normalMapId);
    return mapBriefData ? mapBriefData.getNormalMapExtraData()?.getTotalRaters() ?? 0 : null;
}

export function setMapTag(mapTag: MapTag): void {
    _mapTagController.setData(null, mapTag);
}
export function getMapTag(): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<MapTag>> {
    return MapTagResource.load(null);
}

export async function sortMapArray<T>(dataArray: { normalMapId: number, extraData: T }[], sorter: AuxiliaryTypes_AuxiliaryTypes.MapSorter | null): Promise<{ normalMapId: number, extraData: T }[]> {
    if (dataArray.length <= 1) {
        return dataArray.concat();
    }

    const sortType      = sorter?.sortType ?? Maps_Constants.SortType.MapName;
    const isAscending   = sorter?.isAscending ?? true;
    if (sortType === Maps_Constants.SortType.MapName) {
        const tempArray: { normalMapId: number, extraData: T, name: string }[] = [];
        for (const data of dataArray) {
            tempArray.push({
                normalMapId : data.normalMapId,
                extraData   : data.extraData,
                name        : await getMapNameInCurrentLanguage(data.normalMapId) ?? ``,
            });
        }
        const result = tempArray.sort((v1, v2) => (v1.name.localeCompare(v2.name)) || (v1.normalMapId - v2.normalMapId)).map(v => ({ normalMapId : v.normalMapId, extraData : v.extraData }));
        return isAscending ? result : result.reverse();

    } else if (sortType === Maps_Constants.SortType.NormalMapId) {
        return isAscending
            ? dataArray.concat().sort((v1, v2) => v1.normalMapId - v2.normalMapId)
            : dataArray.concat().sort((v1, v2) => v2.normalMapId - v1.normalMapId);

    } else if (sortType === Maps_Constants.SortType.DesignerName) {
        const tempArray: { normalMapId: number, extraData: T, name: string }[] = [];
        for (const data of dataArray) {
            tempArray.push({
                normalMapId : data.normalMapId,
                extraData   : data.extraData,
                name        : (await getBriefData(data.normalMapId))?.getDesignerName()?.toLocaleLowerCase() ?? ``,
            });
        }
        const result = tempArray.sort((v1, v2) => (v1.name.localeCompare(v2.name)) || (v1.normalMapId - v2.normalMapId)).map(v => ({ normalMapId : v.normalMapId, extraData : v.extraData }));
        return isAscending ? result : result.reverse();

    } else if (sortType === Maps_Constants.SortType.Popularity) {
        const tempArray: { normalMapId: number, extraData: T, num: number }[] = [];
        for (const data of dataArray) {
            tempArray.push({
                normalMapId : data.normalMapId,
                extraData   : data.extraData,
                num         : (await getTotalPlayedTimes(data.normalMapId)),
            });
        }
        const result = tempArray.sort((v1, v2) => (v1.num - v2.num) || (v1.normalMapId - v2.normalMapId));
        return isAscending ? result : result.reverse();

    } else if (sortType === Maps_Constants.SortType.GlobalRating) {
        const tempArray: { normalMapId: number, extraData: T, num: number }[] = [];
        for (const data of dataArray) {
            tempArray.push({
                normalMapId : data.normalMapId,
                extraData   : data.extraData,
                num         : await getAverageRating(data.normalMapId) ?? 0,
            });
        }
        const result = tempArray.sort((v1, v2) => (v1.num - v2.num) || (v1.normalMapId - v2.normalMapId));
        return isAscending ? result : result.reverse();

    } else if (sortType === Maps_Constants.SortType.MyRating) {
        const tempArray: { normalMapId: number, extraData: T, num: number }[] = [];
        for (const data of dataArray) {
            tempArray.push({
                normalMapId : data.normalMapId,
                extraData   : data.extraData,
                num         : Users_Model.getMapRating(data.normalMapId) ?? 0,
            });
        }
        const result = tempArray.sort((v1, v2) => (v1.num - v2.num) || (v1.normalMapId - v2.normalMapId));
        return isAscending ? result : result.reverse();

    } else if (sortType === Maps_Constants.SortType.PlayersCountUnneutral) {
        const tempArray: { normalMapId: number, extraData: T, num: number }[] = [];
        for (const data of dataArray) {
            tempArray.push({
                normalMapId : data.normalMapId,
                extraData   : data.extraData,
                num         : (await getBriefData(data.normalMapId))?.getPlayersCountUnneutral() ?? 0,
            });
        }
        const result = tempArray.sort((v1, v2) => (v1.num - v2.num) || (v1.normalMapId - v2.normalMapId));
        return isAscending ? result : result.reverse();

    } else if (sortType === Maps_Constants.SortType.GridsCount) {
        const tempArray: { normalMapId: number, extraData: T, num: number }[] = [];
        for (const data of dataArray) {
            const info = await getBriefData(data.normalMapId);
            tempArray.push({
                normalMapId : data.normalMapId,
                extraData   : data.extraData,
                num         : (info?.getMapWidth() ?? 0) * (info?.getMapHeight() ?? 0),
            });
        }
        const result = tempArray.sort((v1, v2) => (v1.num - v2.num) || (v1.normalMapId - v2.normalMapId));
        return isAscending ? result : result.reverse();

    } else {
        return dataArray.concat();
    }
}

export async function checkIsMeetFilter(normalMapId: number, filter: AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_MapFilter.MapFilter>): Promise<boolean> {
    const mapBriefData = await getBriefData(normalMapId);
    if (mapBriefData == null) {
        return false;
    }
    if (filter == null) {
        return true;
    }

    {
        const filterMapDesigner = filter.mapDesigner?.trim().toLocaleLowerCase();
        if ((filterMapDesigner) && (!mapBriefData.getDesignerName()?.toLocaleLowerCase().includes(filterMapDesigner))) {
            return false;
        }
    }

    {
        const playersCountRange = filter.playersCountRange;
        if (playersCountRange) {
            const playersCount = mapBriefData.getPlayersCountUnneutral();
            if ((playersCount < playersCountRange[0]) || (playersCount > playersCountRange[1])) {
                return false;
            }
        }
    }

    {
        const minMapWidth = filter.minMapWidth;
        if ((minMapWidth != null) && ((mapBriefData.getMapWidth()) < minMapWidth)) {
            return false;
        }
    }

    {
        const maxMapWidth = filter.maxMapWidth;
        if ((maxMapWidth != null) && ((mapBriefData.getMapWidth()) > maxMapWidth)) {
            return false;
        }
    }

    {
        const minMapHeight = filter.minMapHeight;
        if ((minMapHeight != null) && ((mapBriefData.getMapHeight()) < minMapHeight)) {
            return false;
        }
    }

    {
        const maxMapHeight = filter.maxMapHeight;
        if ((maxMapHeight != null) && ((mapBriefData.getMapHeight()) > maxMapHeight)) {
            return false;
        }
    }

    {
        const filterPlayedTimes = filter.playedTimes;
        if ((filterPlayedTimes != null) && (await getTotalPlayedTimes(normalMapId) < filterPlayedTimes)) {
            return false;
        }
    }

    {
        const filterMapName = filter.mapName?.trim().toLocaleLowerCase();
        if (filterMapName) {
            const realMapName = Helpers_Misc.getExisted(await getMapNameInCurrentLanguage(normalMapId)).toLocaleLowerCase();
            if (realMapName.indexOf(filterMapName) < 0) {
                return false;
            }
        }
    }

    {
        const ratingRange = filter.globalRatingRange;
        if (ratingRange) {
            const rating = await getAverageRating(normalMapId);
            if ((rating == null) || (rating < ratingRange[0]) || (rating > ratingRange[1])) {
                return false;
            }
        }
    }

    {
        const filterMapTagIdFlags   = filter.mapTagIdFlags;
        const mapTagIdFlags         = mapBriefData.getMapTagIdFlags();
        if ((filterMapTagIdFlags)                                                                       &&
            ((mapTagIdFlags == null) || ((filterMapTagIdFlags & mapTagIdFlags) !== filterMapTagIdFlags))
        ) {
            return false;
        }
    }

    return true;
}

export async function getMmReviewingMaps(): Promise<MapEditorData[]> {
    if (!Users_Model.getIsSelfMapCommittee()) {
        return [];
    } else {
        return [...(await ReviewingMapsResource.load(null) ?? [])];
    }
}
export function updateOnMsgMmGetReviewingMaps(maps: MapEditorData[]): void {
    _reviewingMapsController.setData(null, maps);
}

export function checkIsRedForMapManagement(): Promise<boolean> {
    return checkIsRedForMmReviewingMaps();
}
export async function checkIsRedForMmReviewingMaps(): Promise<boolean> {
    return (await Lobby_BadgeController.ensureHydrated()).hasReviewingMaps;
}
