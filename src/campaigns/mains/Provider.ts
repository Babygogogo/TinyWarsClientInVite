import {
    AppSessions_DomainReadModelRegistry,
    AuxiliaryTypes_CachedDataAccessor,
    AuxiliaryTypes_ReadResource,
    Helpers_Collection,
    Helpers_Misc,
    Users_Model,
    Campaigns_Mains_Gateway,
    LocalData_Storage,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../../internal.ts";
import type { CampaignInfo } from "../../proto/schema/CommonProto/Campaign/CampaignInfo.ts";
import type { SingleData as LeaderboardLbCampaignSingleData } from "../../proto/schema/CommonProto/Leaderboard/LbCampaign/SingleData.ts";
import type { SingleData as LeaderboardLbCampaignMapSingleData } from "../../proto/schema/CommonProto/Leaderboard/LbCampaignMap/SingleData.ts";
import { MapRawData } from "../../proto/schema/CommonProto/Map/MapRawData.ts";
import type { S as CampaignGetAllMapTimestampArrayResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCampaignGetAllMapTimestampArray/S.ts";
import type { S as CampaignGetCampaignInfoResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCampaignGetCampaignInfo/S.ts";
import type { S as CampaignGetCampaignLeaderboardResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCampaignGetCampaignLeaderboard/S.ts";
import type { S as CampaignGetCampaignMapLeaderboardResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCampaignGetCampaignMapLeaderboard/S.ts";
import type { S as CampaignGetEnabledCampaignIdArrayResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCampaignGetEnabledCampaignIdArray/S.ts";
import type { S as CampaignGetMapRawDataResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCampaignGetMapRawData/S.ts";
import type { S as CampaignGetMapRawDataArrayResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCampaignGetMapRawDataArray/S.ts";
import type { S as CampaignGetMapTimestampResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCampaignGetMapTimestamp/S.ts";
import type { S as CmCreateCampaignMapResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCmCreateCampaignMap/S.ts";
import type { S as CmSetCampaignDescResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCmSetCampaignDesc/S.ts";
import type { S as CmSetCampaignEnabledResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCmSetCampaignEnabled/S.ts";
import type { S as CmSetCampaignMapEnabledResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCmSetCampaignMapEnabled/S.ts";
import type { S as CmSetCampaignMapExtraTextResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCmSetCampaignMapExtraText/S.ts";
import type { S as CmSetCampaignMapNameResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCmSetCampaignMapName/S.ts";
import type { S as CmSetCampaignMapRawDataResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCmSetCampaignMapRawData/S.ts";
import type { S as CmSetCampaignMapWarEventActionResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCmSetCampaignMapWarEventAction/S.ts";
import type { S as CmSetCampaignNameResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCmSetCampaignName/S.ts";
import type { S as CmSetExtraLinkResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCmSetExtraLink/S.ts";
import type { S as CmUpdateCampaignDesignersResponse } from "../../proto/schema/CommonProto/NetMessage/MsgCmUpdateCampaignDesigners/S.ts";

export type CampaignMapKey = Readonly<{
    campaignId    : number;
    campaignMapId : number;
}>;

function _normalizeCampaignMapKey(key: CampaignMapKey): string {
    return `${key.campaignId}:${key.campaignMapId}`;
}

function _parseCampaignMapKey(cacheKey: string): CampaignMapKey {
    const sepIndex = cacheKey.indexOf(":");
    return {
        campaignId    : Number(cacheKey.slice(0, sepIndex)),
        campaignMapId : Number(cacheKey.slice(sepIndex + 1)),
    };
}

const _campaignInfoController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, CampaignInfo>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, CampaignInfo>({
        reqData : (campaignId: number) => Campaigns_Mains_Gateway.reqCampaignGetCampaignInfo(campaignId),
    }),
});
const _enabledCampaignIdArrayController = AuxiliaryTypes_ReadResource.createMemoryReadResource<null, readonly number[]>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, readonly number[]>({
        reqData : () => Campaigns_Mains_Gateway.reqCampaignGetEnabledCampaignIdArray(),
    }),
    normalizeData : data => data == null ? null : Object.freeze([...data].sort((v1, v2) => v1 - v2)),
});
const _campaignLeaderboardController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, readonly LeaderboardLbCampaignSingleData[]>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, readonly LeaderboardLbCampaignSingleData[]>({
        reqData : (campaignId: number) => Campaigns_Mains_Gateway.reqCampaignGetCampaignLeaderboard(campaignId),
    }),
    normalizeData : data => data == null ? null : Object.freeze([...data]),
});
const _campaignMapLeaderboardController = AuxiliaryTypes_ReadResource.createMemoryReadResource<CampaignMapKey, readonly LeaderboardLbCampaignMapSingleData[], string>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<string, readonly LeaderboardLbCampaignMapSingleData[]>({
        reqData : (cacheKey: string) => {
            const { campaignId, campaignMapId } = _parseCampaignMapKey(cacheKey);
            Campaigns_Mains_Gateway.reqCampaignGetCampaignMapLeaderboard(campaignId, campaignMapId);
        },
    }),
    normalizeKey  : _normalizeCampaignMapKey,
    normalizeData : data => data == null ? null : Object.freeze([...data]),
});
const _campaignMapTimestampDictController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, ReadonlyMap<number, AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>>>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, ReadonlyMap<number, AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>>>({
        reqData : (campaignId: number) => Campaigns_Mains_Gateway.reqCampaignGetAllMapTimestampArray(campaignId),
    }),
    normalizeData : data => data == null ? null : new Map(data),
});
/** 只用于保证收到过消息 */
const _campaignMapRawDataArrayAccessor = new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, boolean>({
    reqData : () => { /** nothing to do */},
});
const _campaignMapRawDataController = AuxiliaryTypes_ReadResource.createLayeredReadResource<CampaignMapKey, MapRawData, number, string>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<string, MapRawData>({
        reqData : (cacheKey: string) => {
            const { campaignId, campaignMapId } = _parseCampaignMapKey(cacheKey);
            Campaigns_Mains_Gateway.reqCampaignGetMapRawData(campaignId, campaignMapId);
        },
    }),
    normalizeKey      : _normalizeCampaignMapKey,
    getVersion        : async (key: CampaignMapKey) => (await CampaignMapTimestampDictResource.load(key.campaignId))?.get(key.campaignMapId) ?? null,
    isLocalFresh      : (localData, timestamp) => (localData.getModifiedTime() ?? 0) === timestamp,
    readLocal         : (key: CampaignMapKey) => LocalData_Storage.StoreCampaignMapRawData.getData(key.campaignId, key.campaignMapId),
    writeLocal        : (key: CampaignMapKey, data) => LocalData_Storage.StoreCampaignMapRawData.setData(key.campaignId, key.campaignMapId, data),
    hydrateStaleLocal : true,
});

export const CampaignInfoResource: AuxiliaryTypes_ReadResource.ReadResource<number, CampaignInfo> = _campaignInfoController.resource;
export const EnabledCampaignIdArrayResource: AuxiliaryTypes_ReadResource.ReadResource<null, readonly number[]> = _enabledCampaignIdArrayController.resource;
export const CampaignLeaderboardResource: AuxiliaryTypes_ReadResource.ReadResource<number, readonly LeaderboardLbCampaignSingleData[]> = _campaignLeaderboardController.resource;
export const CampaignMapLeaderboardResource: AuxiliaryTypes_ReadResource.ReadResource<CampaignMapKey, readonly LeaderboardLbCampaignMapSingleData[]> = _campaignMapLeaderboardController.resource;
export const CampaignMapTimestampDictResource: AuxiliaryTypes_ReadResource.ReadResource<number, ReadonlyMap<number, AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>>> = _campaignMapTimestampDictController.resource;
export const CampaignMapRawDataResource: AuxiliaryTypes_ReadResource.ReadResource<CampaignMapKey, MapRawData> = _campaignMapRawDataController.resource;

AppSessions_DomainReadModelRegistry.registerReadResource(
    "Campaigns_Mains_Provider.CampaignInfoResource",
    "public",
    _campaignInfoController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "Campaigns_Mains_Provider.EnabledCampaignIdArrayResource",
    "public",
    _enabledCampaignIdArrayController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "Campaigns_Mains_Provider.CampaignLeaderboardResource",
    "public",
    _campaignLeaderboardController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "Campaigns_Mains_Provider.CampaignMapLeaderboardResource",
    "public",
    _campaignMapLeaderboardController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "Campaigns_Mains_Provider.CampaignMapTimestampDictResource",
    "public",
    _campaignMapTimestampDictController,
);
AppSessions_DomainReadModelRegistry.registerBarrierAccessor(
    "Campaigns_Mains_Provider._campaignMapRawDataArrayAccessor",
    "public",
    _campaignMapRawDataArrayAccessor,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "Campaigns_Mains_Provider.CampaignMapRawDataResource",
    "public",
    _campaignMapRawDataController,
);

function setCampaignInfo(campaignId: number, campaignInfo: AuxiliaryTypes_AuxiliaryTypes.Undefinable<CampaignInfo>): void {
    _campaignInfoController.setData(campaignId, campaignInfo);
}
export function getCampaignInfo(campaignId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<CampaignInfo>> {
    return CampaignInfoResource.load(campaignId);
}

function setEnabledCampaignIdArray(campaignIdArray: readonly number[]): void {
    _enabledCampaignIdArrayController.setData(null, campaignIdArray);
}
export async function getEnabledCampaignIdArray(): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>> {
    const data = await EnabledCampaignIdArrayResource.load(null);
    return data == null ? null : [...data];
}

function setCampaignLeaderboard(campaignId: number, dataArray: AuxiliaryTypes_AuxiliaryTypes.Undefinable<readonly LeaderboardLbCampaignSingleData[]>): void {
    _campaignLeaderboardController.setData(campaignId, dataArray);
}
export async function getCampaignLeaderboard(campaignId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<LeaderboardLbCampaignSingleData[]>> {
    const data = await CampaignLeaderboardResource.load(campaignId);
    return data == null ? null : [...data];
}

export async function getCampaignMapLeaderboard(campaignId: number, campaignMapId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<LeaderboardLbCampaignMapSingleData[]>> {
    const data = await CampaignMapLeaderboardResource.load({ campaignId : campaignId, campaignMapId : campaignMapId });
    return data == null ? null : [...data];
}
function setCampaignMapLeaderboard(campaignId: number, campaignMapId: number, dataArray: readonly LeaderboardLbCampaignMapSingleData[]): void {
    _campaignMapLeaderboardController.setData({ campaignId : campaignId, campaignMapId : campaignMapId }, dataArray);
}

export async function getAllMapTimestampDict(campaignId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<Map<number, AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>>>> {
    const data = await CampaignMapTimestampDictResource.load(campaignId);
    return data == null ? null : new Map(data);
}
function setAllMapTimestampDict(campaignId: number, dict: ReadonlyMap<number, AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>>): void {
    _campaignMapTimestampDictController.setData(campaignId, dict);
}

export function getCampaignMapRawData(campaignId: number, campaignMapId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<MapRawData>> {
    return CampaignMapRawDataResource.load({ campaignId : campaignId, campaignMapId : campaignMapId });
}
function setCampaignMapRawData(campaignId: number, campaignMapId: number, mapRawData: MapRawData): Promise<void> {
    return Helpers_Misc.getExisted(_campaignMapRawDataController.setDataAndPersist)({ campaignId : campaignId, campaignMapId : campaignMapId }, mapRawData);
}

export async function checkIsSelfDesigner(campaignId: number): Promise<boolean> {
    const userId = Users_Model.getSelfUserId();
    if (userId == null) {
        return false;
    } else {
        return !!((await getCampaignInfo(campaignId))?.getDesignerUserIdArray().includes(userId));
    }
}

export async function updateOnMsgCampaignGetAllMapTimestampArray(data: CampaignGetAllMapTimestampArrayResponse): Promise<void> {
    const campaignId            = data.getCampaignId() ?? 0;
    const existingDataDict      = await LocalData_Storage.StoreCampaignMapRawData.getAllDataDictForKey1(campaignId);
    const infoArray             = data.getInfoArray();
    const neededSlotIndexSet    = new Set<number>();
    const resultDict            = new Map<number, number>();
    for (const info of infoArray) {
        const campaignMapId = info.getCampaignMapId() ?? 0;
        const timestamp     = info.getTimestamp() ?? 0;
        resultDict.set(campaignMapId, timestamp);

        if (existingDataDict != null) {
            const existingData = existingDataDict.get(campaignMapId);
            if ((existingData == null) ||
                ((existingData.getModifiedTime() ?? 0) !== timestamp)
            ) {
                neededSlotIndexSet.add(campaignMapId);
            } else {
                const key = { campaignId : campaignId, campaignMapId : campaignMapId };
                const snap = CampaignMapRawDataResource.getSnapshot(key);
                if ((!_campaignMapRawDataController.hasKey(key)) || snap.isStale || snap.isFetching || ((snap.data?.getModifiedTime() ?? 0) !== timestamp)) {
                    _campaignMapRawDataController.setData(key, existingData, { persist : false });
                }
            }
        }
    }

    _campaignMapRawDataArrayAccessor.invalidate(campaignId, { clearData : true });
    Campaigns_Mains_Gateway.reqCampaignGetMapRawDataArray(campaignId, [...neededSlotIndexSet]);
    if (!(await _campaignMapRawDataArrayAccessor.getData(campaignId))) {
        return;
    }

    setAllMapTimestampDict(campaignId, resultDict);
}
export function updateOnFailedMsgCampaignGetAllMapTimestampArray(data: CampaignGetAllMapTimestampArrayResponse): void {
    const campaignId = data.getCampaignId();
    if (campaignId != null) {
        _campaignMapTimestampDictController.updateOnRequestFailed(campaignId, data.getErrorCode() ?? undefined);
    }
}

export async function updateOnMsgCampaignGetMapRawDataArray(data: CampaignGetMapRawDataArrayResponse): Promise<void> {
    const campaignId    = data.getCampaignId() ?? 0;
    const promiseArray  : Promise<void>[] = [];
    for (const d of data.getMapRawDataArray()) {
        promiseArray.push(setCampaignMapRawData(campaignId, d.getCampaignMapData()?.getCampaignMapId() ?? 0, d));
    }
    await Promise.all(promiseArray);

    _campaignMapRawDataArrayAccessor.setData(campaignId, true);
}

export async function updateOnMsgCampaignGetMapTimestamp(data: CampaignGetMapTimestampResponse): Promise<void> {
    const campaignId = data.getCampaignId() ?? 0;
    const prevDict   = await CampaignMapTimestampDictResource.load(campaignId);
    if (prevDict != null) {
        const nextDict = new Map(prevDict);
        nextDict.set(data.getCampaignMapId() ?? 0, data.getTimestamp() ?? null);
        setAllMapTimestampDict(campaignId, nextDict);
    }
}

export async function updateOnMsgCmCreateCampaignMap(data: CmCreateCampaignMapResponse): Promise<void> {
    const campaignId   = data.getCampaignId() ?? 0;
    const campaignInfo = await getCampaignInfo(campaignId);
    if (campaignInfo) {
        const nextCampaignInfo      = campaignInfo.clone();
        const campaignMapId         = data.getCampaignMapId() ?? 0;
        const allCampaignMapIdArray = nextCampaignInfo.getAllCampaignMapIdArray();
        if (allCampaignMapIdArray.indexOf(campaignMapId) < 0) {
            allCampaignMapIdArray.push(campaignMapId);
        }

        nextCampaignInfo.setNextCampaignMapId(Math.max(nextCampaignInfo.getNextCampaignMapId(), campaignMapId + 1));
        setCampaignInfo(campaignId, nextCampaignInfo);
    }
}

export function updateOnMsgCampaignGetCampaignInfo(data: CampaignGetCampaignInfoResponse): void {
    setCampaignInfo(data.getCampaignId() ?? 0, data.getCampaignInfo() ?? null);
}
export function updateOnFailedMsgCampaignGetCampaignInfo(data: CampaignGetCampaignInfoResponse): void {
    _campaignInfoController.updateOnRequestFailed(data.getCampaignId() ?? 0, data.getErrorCode() ?? undefined);
}

export function updateOnMsgCampaignGetMapRawData(data: CampaignGetMapRawDataResponse): Promise<void> {
    return setCampaignMapRawData(data.getCampaignId() ?? 0, data.getCampaignMapId() ?? 0, data.getMapRawData() ?? new MapRawData());
}
export function updateOnFailedMsgCampaignGetMapRawData(data: CampaignGetMapRawDataResponse): void {
    _campaignMapRawDataController.updateOnRequestFailed(
        {
            campaignId    : data.getCampaignId() ?? 0,
            campaignMapId : data.getCampaignMapId() ?? 0,
        },
        data.getErrorCode() ?? undefined,
    );
}

export function updateOnMsgCampaignGetCampaignLeaderboard(data: CampaignGetCampaignLeaderboardResponse): void {
    setCampaignLeaderboard(data.getCampaignId() ?? 0, data.getDataArray());
}
export function updateOnFailedMsgCampaignGetCampaignLeaderboard(data: CampaignGetCampaignLeaderboardResponse): void {
    _campaignLeaderboardController.updateOnRequestFailed(data.getCampaignId() ?? 0, data.getErrorCode() ?? undefined);
}

export function updateOnMsgCampaignGetCampaignMapLeaderboard(data: CampaignGetCampaignMapLeaderboardResponse): void {
    setCampaignMapLeaderboard(data.getCampaignId() ?? 0, data.getCampaignMapId() ?? 0, data.getDataArray());
}
export function updateOnFailedMsgCampaignGetCampaignMapLeaderboard(data: CampaignGetCampaignMapLeaderboardResponse): void {
    _campaignMapLeaderboardController.updateOnRequestFailed(
        {
            campaignId    : data.getCampaignId() ?? 0,
            campaignMapId : data.getCampaignMapId() ?? 0,
        },
        data.getErrorCode() ?? undefined,
    );
}

export function updateOnMsgCampaignGetEnabledCampaignIdArray(data: CampaignGetEnabledCampaignIdArrayResponse): void {
    setEnabledCampaignIdArray(data.getCampaignIdArray());
}
export function updateOnFailedMsgCampaignGetEnabledCampaignIdArray(data: CampaignGetEnabledCampaignIdArrayResponse): void {
    _enabledCampaignIdArrayController.updateOnRequestFailed(null, data.getErrorCode() ?? undefined);
}

export async function updateOnMsgCmSetCampaignDesc(data: CmSetCampaignDescResponse): Promise<void> {
    const campaignId = data.getCampaignId() ?? 0;
    const info       = await getCampaignInfo(campaignId);
    if (info) {
        const nextInfo = info.clone();
        nextInfo.setDescArray(data.getDescArray().map(v => v.clone()));
        setCampaignInfo(campaignId, nextInfo);
    }
}

export async function updateOnMsgCmSetCampaignEnabled(data: CmSetCampaignEnabledResponse): Promise<void> {
    const campaignId    = data.getCampaignId() ?? 0;
    const isEnabled     = !!data.getIsEnabled();
    const campaignInfo  = await getCampaignInfo(campaignId);
    if (campaignInfo) {
        const nextCampaignInfo = campaignInfo.clone();
        nextCampaignInfo.setIsEnabled(isEnabled);
        setCampaignInfo(campaignId, nextCampaignInfo);
    }

    const prevArray = await EnabledCampaignIdArrayResource.load(null);
    if (prevArray == null) {
        if (isEnabled) {
            setEnabledCampaignIdArray([campaignId]);
        }
    } else if (isEnabled) {
        if (!prevArray.includes(campaignId)) {
            setEnabledCampaignIdArray([...prevArray, campaignId]);
        }
    } else if (prevArray.includes(campaignId)) {
        setEnabledCampaignIdArray(prevArray.filter(id => id !== campaignId));
    }
}

export async function updateOnMsgCmSetCampaignMapEnabled(data: CmSetCampaignMapEnabledResponse): Promise<void> {
    const campaignId   = data.getCampaignId() ?? 0;
    const campaignInfo = await getCampaignInfo(campaignId);
    if (campaignInfo) {
        const nextCampaignInfo          = campaignInfo.clone();
        const campaignMapId             = data.getCampaignMapId() ?? 0;
        const enabledCampaignMapIdArray = nextCampaignInfo.getEnabledCampaignMapIdArray();
        if (data.getIsEnabled()) {
            if (enabledCampaignMapIdArray.indexOf(campaignMapId) < 0) {
                enabledCampaignMapIdArray.push(campaignMapId);
            }
        } else {
            Helpers_Collection.deleteElementFromList(enabledCampaignMapIdArray, campaignMapId);
        }
        setCampaignInfo(campaignId, nextCampaignInfo);
    }
}

export async function updateOnMsgCmSetCampaignMapRawData(data: CmSetCampaignMapRawDataResponse): Promise<void> {
    const mapRawData = data.getMapRawData();
    if (mapRawData == null) {
        return;
    }

    const campaignMapData   = mapRawData.getCampaignMapData();
    const campaignId        = campaignMapData?.getCampaignId() ?? 0;
    const campaignMapId     = campaignMapData?.getCampaignMapId() ?? 0;
    const campaignInfo      = await getCampaignInfo(campaignId);
    if (campaignInfo) {
        const nextCampaignInfo = campaignInfo.clone();
        Helpers_Collection.deleteElementFromList(nextCampaignInfo.getEnabledCampaignMapIdArray(), campaignMapId);
        setCampaignInfo(campaignId, nextCampaignInfo);
    }

    await setCampaignMapRawData(campaignId, campaignMapId, mapRawData);
}

export async function updateOnMsgCmSetCampaignMapExtraText(data: CmSetCampaignMapExtraTextResponse): Promise<void> {
    const campaignId    = data.getCampaignId() ?? 0;
    const campaignMapId = data.getCampaignMapId() ?? 0;
    const mapRawData    = await getCampaignMapRawData(campaignId, campaignMapId);
    if (mapRawData) {
        const nextMapRawData = mapRawData.clone();
        nextMapRawData.setMapExtraText(data.getMapExtraText()?.clone() ?? null);
        _campaignMapRawDataController.setData({ campaignId : campaignId, campaignMapId : campaignMapId }, nextMapRawData, { persist : false });
    }
}

export async function updateOnMsgCmSetCampaignMapName(data: CmSetCampaignMapNameResponse): Promise<void> {
    const campaignId    = data.getCampaignId() ?? 0;
    const campaignMapId = data.getCampaignMapId() ?? 0;
    const mapRawData    = await getCampaignMapRawData(campaignId, campaignMapId);
    if (mapRawData) {
        const nextMapRawData = mapRawData.clone();
        nextMapRawData.setMapNameArray(data.getNameArray().map(v => v.clone()));
        _campaignMapRawDataController.setData({ campaignId : campaignId, campaignMapId : campaignMapId }, nextMapRawData, { persist : false });
    }
}

export async function updateOnMsgCmSetCampaignMapWarEventAction(data: CmSetCampaignMapWarEventActionResponse): Promise<void> {
    const action = data.getWarEventAction()?.clone();
    if (action == null) {
        return;
    }

    const campaignId    = data.getCampaignId() ?? 0;
    const campaignMapId = data.getCampaignMapId() ?? 0;
    const mapRawData    = await getCampaignMapRawData(campaignId, campaignMapId);
    if (mapRawData) {
        const nextMapRawData = mapRawData.clone();
        const actionArray    = nextMapRawData.createIfNotExistsWarEventFullData().getActionArray();
        const actionId       = action?.getWeaCommonData()?.getActionId() ?? 0;
        const index          = actionArray.findIndex(v => (v.getWeaCommonData()?.getActionId() ?? 0) == actionId);
        if (index >= 0) {
            actionArray[index] = action;
        } else {
            actionArray.push(action);
        }
        _campaignMapRawDataController.setData({ campaignId : campaignId, campaignMapId : campaignMapId }, nextMapRawData, { persist : false });
    }
}

export async function updateOnMsgCmSetCampaignName(data: CmSetCampaignNameResponse): Promise<void> {
    const campaignId = data.getCampaignId() ?? 0;
    const info       = await getCampaignInfo(campaignId);
    if (info) {
        const nextInfo = info.clone();
        nextInfo.setNameArray(data.getNameArray().map(v => v.clone()));
        setCampaignInfo(campaignId, nextInfo);
    }
}

export async function updateOnMsgCmUpdateCampaignDesigners(data: CmUpdateCampaignDesignersResponse): Promise<void> {
    const campaignId   = data.getCampaignId() ?? 0;
    const campaignInfo = await getCampaignInfo(campaignId);
    if (campaignInfo != null) {
        const nextCampaignInfo = campaignInfo.clone();
        const userIdSet        = new Set(nextCampaignInfo.getDesignerUserIdArray());
        for (const userId of data.getAddUserIdArray()) {
            userIdSet.add(userId);
        }
        for (const userId of data.getDeleteUserIdArray()) {
            userIdSet.delete(userId);
        }
        nextCampaignInfo.setDesignerUserIdArray([...userIdSet]);
        setCampaignInfo(campaignId, nextCampaignInfo);
    }
}

export async function updateOnMsgCmSetExtraLink(data: CmSetExtraLinkResponse): Promise<void> {
    const campaignId   = data.getCampaignId() ?? 0;
    const campaignInfo = await getCampaignInfo(campaignId);
    if (campaignInfo != null) {
        const nextCampaignInfo = campaignInfo.clone();
        nextCampaignInfo.setExtraLink(data.getExtraLink());
        setCampaignInfo(campaignId, nextCampaignInfo);
    }
}
