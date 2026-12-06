import {
    AuxiliaryTypes_CachedDataAccessor,
    Helpers_Collection,
    LocalData_Storage,
    RogueLike_Mains_Gateway,
    RogueLike_Utils,
    Users_Model,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../../internal.ts";
import { MapRawData } from "../../proto/schema/CommonProto/Map/MapRawData.ts";
import type { S as RlwGetAllMapTimestampArrayResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRlwGetAllMapTimestampArray/S.ts";
import type { S as RlwGetCampaignInfoResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRlwGetCampaignInfo/S.ts";
import type { S as RlwGetEnabledCampaignIdArrayResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRlwGetEnabledCampaignIdArray/S.ts";
import type { S as RlwGetMapRawDataResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRlwGetMapRawData/S.ts";
import type { S as RlwGetMapRawDataArrayResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRlwGetMapRawDataArray/S.ts";
import type { S as RlwGetMapTimestampResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRlwGetMapTimestamp/S.ts";
import type { S as RmCreateCampaignResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmCreateCampaign/S.ts";
import type { S as RmCreateLevelResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmCreateLevel/S.ts";
import type { S as RmSetCampaignDescResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmSetCampaignDesc/S.ts";
import type { S as RmSetCampaignEnabledResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmSetCampaignEnabled/S.ts";
import type { S as RmSetCampaignNameResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmSetCampaignName/S.ts";
import type { S as RmSetExtraLinkResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmSetExtraLink/S.ts";
import type { S as RmSetLevelEnabledResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmSetLevelEnabled/S.ts";
import type { S as RmSetLevelMapExtraTextResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmSetLevelMapExtraText/S.ts";
import type { S as RmSetLevelMapNameResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmSetLevelMapName/S.ts";
import type { S as RmSetLevelMapRawDataResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmSetLevelMapRawData/S.ts";
import type { S as RmSetLevelMapWarEventActionResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmSetLevelMapWarEventAction/S.ts";
import type { S as RmSetLevelOrderResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmSetLevelOrder/S.ts";
import type { S as RmUpdateCampaignDesignersResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmUpdateCampaignDesigners/S.ts";
import type { RlwCampaignInfo } from "../../proto/schema/CommonProto/RogueLike/RlwCampaignInfo.ts";

const _campaignInfoAccessor = new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, RlwCampaignInfo>({
    reqData : (rlwCampaignId: number) => RogueLike_Mains_Gateway.reqRlwGetCampaignInfo(rlwCampaignId),
});
const _enabledCampaignIdArrayAccessor = new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, number[]>({
    reqData : () => RogueLike_Mains_Gateway.reqRlwGetEnabledCampaignIdArray(),
});
const _levelMapTimestampDictAccessor = new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, Map<number, AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>>>({
    reqData : (rlwCampaignId: number) => RogueLike_Mains_Gateway.reqRlwGetAllMapTimestampArray(rlwCampaignId),
});
const _levelMapRawDataArrayAccessor = new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, boolean>({
    reqData : () => { /** barrier only */ },
});
const _levelMapRawDataAccessorArray = [
    createLevelMapRawDataAccessor(0),
];

function setCampaignInfo(rlwCampaignId: number, campaignInfo: AuxiliaryTypes_AuxiliaryTypes.Undefinable<RlwCampaignInfo>): void {
    _campaignInfoAccessor.setData(rlwCampaignId, campaignInfo);
}
export function getCampaignInfo(rlwCampaignId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<RlwCampaignInfo>> {
    return _campaignInfoAccessor.getData(rlwCampaignId);
}

function setEnabledCampaignIdArray(rlwCampaignIdArray: number[]): void {
    _enabledCampaignIdArrayAccessor.setData(null, rlwCampaignIdArray.concat().sort((v1, v2) => v1 - v2));
}
export function getEnabledCampaignIdArray(): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>> {
    return _enabledCampaignIdArrayAccessor.getData(null);
}

export function getAllMapTimestampDict(rlwCampaignId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<Map<number, AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>>>> {
    return _levelMapTimestampDictAccessor.getData(rlwCampaignId);
}
function setAllMapTimestampDict(rlwCampaignId: number, dict: Map<number, AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>>): void {
    _levelMapTimestampDictAccessor.setData(rlwCampaignId, dict);
}

export async function getLevelMapRawData(rlwCampaignId: number, levelId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<MapRawData>> {
    const timestamp = (await getAllMapTimestampDict(rlwCampaignId))?.get(levelId);
    if (timestamp == null) {
        return null;
    }

    const cachedData = await LocalData_Storage.StoreRlwMapRawData.getData(rlwCampaignId, levelId);
    if (cachedData != null) {
        if ((cachedData.getModifiedTime()) === timestamp) {
            return cachedData;
        }
        return getLevelMapRawDataAccessor(rlwCampaignId).getData(levelId, true);
    }

    return getLevelMapRawDataAccessor(rlwCampaignId).getData(levelId);
}
function setLevelMapRawData(rlwCampaignId: number, levelId: number, mapRawData: MapRawData): Promise<void> {
    getLevelMapRawDataAccessor(rlwCampaignId).setData(levelId, mapRawData);

    return LocalData_Storage.StoreRlwMapRawData.setData(rlwCampaignId, levelId, mapRawData);
}

export async function checkIsSelfDesigner(rlwCampaignId: number): Promise<boolean> {
    const userId = Users_Model.getSelfUserId();
    if (userId == null) {
        return false;
    }
    return !!((await getCampaignInfo(rlwCampaignId))?.getDesignerUserIdArray().includes(userId));
}

export async function updateOnMsgRlwGetAllMapTimestampArray(data: RlwGetAllMapTimestampArrayResponse): Promise<void> {
    const rlwCampaignId    = data.getRlwCampaignId() ?? 0;
    const existingDataDict = await LocalData_Storage.StoreRlwMapRawData.getAllDataDictForKey1(rlwCampaignId);
    const infoArray        = data.getInfoArray();
    const resultDict       = new Map<number, number>();
    const parsedInfos      : { levelId: number; timestamp: number }[] = [];
    for (const info of infoArray) {
        const levelId   = info.getLevelId() ?? 0;
        const timestamp = info.getTimestamp() ?? 0;
        resultDict.set(levelId, timestamp);
        parsedInfos.push({ levelId, timestamp });
    }

    const existingModifiedMap = new Map<number, number>();
    if (existingDataDict != null) {
        for (const [levelId, cachedMap] of existingDataDict.entries()) {
            existingModifiedMap.set(levelId, cachedMap.getModifiedTime() ?? 0);
        }
    }

    const neededLevelIds = RogueLike_Utils.getNeededLevelIdsForTimestampSync(parsedInfos, existingModifiedMap);
    if (neededLevelIds.length > 0) {
        RogueLike_Mains_Gateway.reqRlwGetMapRawDataArray(rlwCampaignId, neededLevelIds);
        await _levelMapRawDataArrayAccessor.getData(rlwCampaignId);
    }

    setAllMapTimestampDict(rlwCampaignId, resultDict);
}
export function updateOnFailedMsgRlwGetAllMapTimestampArray(data: RlwGetAllMapTimestampArrayResponse): void {
    const rlwCampaignId = data.getRlwCampaignId();
    if (rlwCampaignId != null) {
        _levelMapRawDataArrayAccessor.updateOnRequestFailed(rlwCampaignId);
    }
}

export async function updateOnMsgRlwGetMapRawDataArray(data: RlwGetMapRawDataArrayResponse): Promise<void> {
    const rlwCampaignId = data.getRlwCampaignId() ?? 0;
    const promiseArray  : Promise<void>[] = [];
    for (const d of data.getMapRawDataArray()) {
        promiseArray.push(setLevelMapRawData(rlwCampaignId, d.getRogueLikeMapData()?.getLevelId() ?? 0, d));
    }
    await Promise.all(promiseArray);

    _levelMapRawDataArrayAccessor.setData(rlwCampaignId, true);
}

export async function updateOnMsgRlwGetMapTimestamp(data: RlwGetMapTimestampResponse): Promise<void> {
    (await getAllMapTimestampDict(data.getRlwCampaignId() ?? 0))?.set(data.getLevelId() ?? 0, data.getTimestamp() ?? null);
}

export function updateOnMsgRmCreateCampaign(data: RmCreateCampaignResponse): void {
    const campaignInfo = data.getCampaignInfo();
    if (campaignInfo != null) {
        setCampaignInfo(data.getRlwCampaignId() ?? campaignInfo.getRlwCampaignId(), campaignInfo);
    }
}

export async function updateOnMsgRmCreateLevel(data: RmCreateLevelResponse): Promise<void> {
    const campaignInfo = await getCampaignInfo(data.getRlwCampaignId() ?? 0);
    if (campaignInfo) {
        const levelId         = data.getLevelId() ?? 0;
        const allLevelIdArray = campaignInfo.getAllLevelIdArray();
        if (allLevelIdArray.indexOf(levelId) < 0) {
            allLevelIdArray.push(levelId);
        }

        campaignInfo.setNextLevelId(Math.max(campaignInfo.getNextLevelId(), levelId + 1));
    }
}

export function updateOnMsgRlwGetCampaignInfo(data: RlwGetCampaignInfoResponse): void {
    setCampaignInfo(data.getRlwCampaignId() ?? 0, data.getCampaignInfo() ?? null);
}
export function updateOnFailedMsgRlwGetCampaignInfo(data: RlwGetCampaignInfoResponse): void {
    _campaignInfoAccessor.updateOnRequestFailed(data.getRlwCampaignId() ?? 0);
}

export function updateOnMsgRlwGetMapRawData(data: RlwGetMapRawDataResponse): Promise<void> {
    return setLevelMapRawData(data.getRlwCampaignId() ?? 0, data.getLevelId() ?? 0, data.getMapRawData() ?? new MapRawData());
}
export function updateOnFailedMsgRlwGetMapRawData(data: RlwGetMapRawDataResponse): void {
    getLevelMapRawDataAccessor(data.getRlwCampaignId() ?? 0).updateOnRequestFailed(data.getLevelId() ?? 0);
}

export function updateOnMsgRlwGetEnabledCampaignIdArray(data: RlwGetEnabledCampaignIdArrayResponse): void {
    setEnabledCampaignIdArray(data.getRlwCampaignIdArray());
}
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function updateOnFailedMsgRlwGetEnabledCampaignIdArray(data: RlwGetEnabledCampaignIdArrayResponse): void {
    _enabledCampaignIdArrayAccessor.updateOnRequestFailed(null);
}

export async function updateOnMsgRmSetCampaignDesc(data: RmSetCampaignDescResponse): Promise<void> {
    const info = await getCampaignInfo(data.getRlwCampaignId() ?? 0);
    if (info) {
        info.setDescArray(data.getDescArray().concat());
    }
}

export async function updateOnMsgRmSetCampaignEnabled(data: RmSetCampaignEnabledResponse): Promise<void> {
    const rlwCampaignId = data.getRlwCampaignId() ?? 0;
    const isEnabled     = !!data.getIsEnabled();
    const campaignInfo  = await getCampaignInfo(rlwCampaignId);
    if (campaignInfo) {
        campaignInfo.setIsEnabled(isEnabled);
    }

    const rlwCampaignIdArray = await getEnabledCampaignIdArray();
    if (rlwCampaignIdArray == null) {
        if (isEnabled) {
            setEnabledCampaignIdArray([rlwCampaignId]);
        }
    } else {
        if (isEnabled) {
            if (rlwCampaignIdArray.indexOf(rlwCampaignId) < 0) {
                rlwCampaignIdArray.push(rlwCampaignId);
                rlwCampaignIdArray.sort((v1, v2) => v1 - v2);
            }
        } else {
            Helpers_Collection.deleteElementFromList(rlwCampaignIdArray, rlwCampaignId);
        }
    }
}

export async function updateOnMsgRmSetLevelEnabled(data: RmSetLevelEnabledResponse): Promise<void> {
    const campaignInfo = await getCampaignInfo(data.getRlwCampaignId() ?? 0);
    if (campaignInfo) {
        const levelId     = data.getLevelId() ?? 0;
        const enabledSet  = new Set(campaignInfo.getEnabledLevelIdArray());
        if (data.getIsEnabled()) {
            enabledSet.add(levelId);
        } else {
            enabledSet.delete(levelId);
        }
        campaignInfo.setEnabledLevelIdArray(
            campaignInfo.getAllLevelIdArray().filter(id => enabledSet.has(id)),
        );
    }
}

export async function updateOnMsgRmSetLevelOrder(data: RmSetLevelOrderResponse): Promise<void> {
    const campaignInfo = await getCampaignInfo(data.getRlwCampaignId() ?? 0);
    if (campaignInfo) {
        const allLevelIdArray = data.getAllLevelIdArray().concat();
        const enabledSet      = new Set(campaignInfo.getEnabledLevelIdArray());
        campaignInfo.setAllLevelIdArray(allLevelIdArray);
        campaignInfo.setEnabledLevelIdArray(allLevelIdArray.filter(id => enabledSet.has(id)));
    }
}

export async function updateOnMsgRmSetLevelMapRawData(data: RmSetLevelMapRawDataResponse): Promise<void> {
    const mapRawData = data.getMapRawData();
    if (mapRawData == null) {
        return;
    }

    const rogueLikeMapData = mapRawData.getRogueLikeMapData();
    const rlwCampaignId    = rogueLikeMapData?.getRlwCampaignId() ?? 0;
    const levelId          = rogueLikeMapData?.getLevelId() ?? 0;
    const campaignInfo     = await getCampaignInfo(rlwCampaignId);
    if (campaignInfo) {
        Helpers_Collection.deleteElementFromList(campaignInfo.getEnabledLevelIdArray(), levelId);
    }

    await setLevelMapRawData(rlwCampaignId, levelId, mapRawData);
    (await getAllMapTimestampDict(rlwCampaignId))?.set(levelId, mapRawData.getModifiedTime() ?? null);
}

export async function updateOnMsgRmSetLevelMapExtraText(data: RmSetLevelMapExtraTextResponse): Promise<void> {
    const mapRawData = await getLevelMapRawData(data.getRlwCampaignId() ?? 0, data.getLevelId() ?? 0);
    if (mapRawData) {
        mapRawData.setMapExtraText(data.getMapExtraText());
    }
}

export async function updateOnMsgRmSetLevelMapName(data: RmSetLevelMapNameResponse): Promise<void> {
    const mapRawData = await getLevelMapRawData(data.getRlwCampaignId() ?? 0, data.getLevelId() ?? 0);
    if (mapRawData) {
        mapRawData.setMapNameArray(data.getMapNameArray());
    }
}

export async function updateOnMsgRmSetLevelMapWarEventAction(data: RmSetLevelMapWarEventActionResponse): Promise<void> {
    const action = data.getAction()?.clone();
    if (action == null) {
        return;
    }

    const mapRawData = await getLevelMapRawData(data.getRlwCampaignId() ?? 0, data.getLevelId() ?? 0);
    if (mapRawData) {
        const actionArray = mapRawData.createIfNotExistsWarEventFullData().getActionArray();
        const actionId    = action.getWeaCommonData()?.getActionId() ?? 0;
        const index       = actionArray.findIndex(v => (v.getWeaCommonData()?.getActionId() ?? 0) == actionId);
        if (index >= 0) {
            actionArray[index] = action;
        } else {
            actionArray.push(action);
        }
    }
}

export async function updateOnMsgRmSetCampaignName(data: RmSetCampaignNameResponse): Promise<void> {
    const info = await getCampaignInfo(data.getRlwCampaignId() ?? 0);
    if (info) {
        info.setNameArray(data.getNameArray().concat());
    }
}

export async function updateOnMsgRmUpdateCampaignDesigners(data: RmUpdateCampaignDesignersResponse): Promise<void> {
    const campaignInfo = await getCampaignInfo(data.getRlwCampaignId() ?? 0);
    if (campaignInfo != null) {
        campaignInfo.setDesignerUserIdArray(data.getDesignerUserIdArray().concat());
    }
}

export async function updateOnMsgRmSetExtraLink(data: RmSetExtraLinkResponse): Promise<void> {
    (await getCampaignInfo(data.getRlwCampaignId() ?? 0))?.setExtraLink(data.getExtraLink());
}

function createLevelMapRawDataAccessor(rlwCampaignId: number) {
    return new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, MapRawData>({
        reqData : levelId => RogueLike_Mains_Gateway.reqRlwGetMapRawData(rlwCampaignId, levelId),
    });
}
function getLevelMapRawDataAccessor(rlwCampaignId: number) {
    return _levelMapRawDataAccessorArray[rlwCampaignId] ??= createLevelMapRawDataAccessor(rlwCampaignId);
}
