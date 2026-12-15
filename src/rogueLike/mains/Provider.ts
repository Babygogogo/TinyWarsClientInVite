import {
    AuxiliaryTypes_CachedDataAccessor,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_Collection,
    Helpers_GameFlow,
    Helpers_Gzip,
    Helpers_Misc,
    Lang_TextType,
    Lang_Utils,
    LocalData_Storage,
    Notifications_Dispatcher,
    RogueLike_Constants,
    RogueLike_Mains_Gateway,
    RogueLike_Utils,
    Users_Model,
    Utils_ServerErrorCode,
    type AuxiliaryTypes_AuxiliaryTypes,
    type Egret_Egret,
    type Notifications_Mapping,
    type Notifications_Types,
} from "../../internal.ts";
import type { LbRlwCampaign } from "../../proto/schema/CommonProto/Leaderboard/LbRlwCampaign.ts";
import { MapRawData } from "../../proto/schema/CommonProto/Map/MapRawData.ts";
import type { S as RlwAbandonRunResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRlwAbandonRun/S.ts";
import type { S as RlwConfirmLevelClearResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRlwConfirmLevelClear/S.ts";
import type { S as RlwDiscardPendingLevelClearResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRlwDiscardPendingLevelClear/S.ts";
import type { S as RlwGetAllMapTimestampArrayResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRlwGetAllMapTimestampArray/S.ts";
import type { S as RlwGetCampaignInfoResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRlwGetCampaignInfo/S.ts";
import type { S as RlwGetEnabledCampaignIdArrayResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRlwGetEnabledCampaignIdArray/S.ts";
import type { S as RlwGetLeaderboardResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRlwGetLeaderboard/S.ts";
import type { S as RlwGetMapRawDataResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRlwGetMapRawData/S.ts";
import type { S as RlwGetMapRawDataArrayResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRlwGetMapRawDataArray/S.ts";
import type { S as RlwGetMapTimestampResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRlwGetMapTimestamp/S.ts";
import type { S as RlwGetUserSaveFullDataResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRlwGetUserSaveFullData/S.ts";
import type { S as RlwGetUserSaveTimestampsResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRlwGetUserSaveTimestamps/S.ts";
import type { S as RlwSaveWarResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRlwSaveWar/S.ts";
import type { S as RlwStartLevelResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRlwStartLevel/S.ts";
import type { S as RlwStartRunResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRlwStartRun/S.ts";
import type { S as RmCreateCampaignResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmCreateCampaign/S.ts";
import type { S as RmCreateLevelResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmCreateLevel/S.ts";
import type { S as RmSetCampaignDescResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmSetCampaignDesc/S.ts";
import type { S as RmSetCampaignCfgResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmSetCampaignCfg/S.ts";
import type { S as RmSetCampaignEnabledResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmSetCampaignEnabled/S.ts";
import type { S as RmSetCampaignNameResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmSetCampaignName/S.ts";
import type { S as RmSetExtraLinkResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmSetExtraLink/S.ts";
import type { S as RmSetLevelEnabledResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmSetLevelEnabled/S.ts";
import type { S as RmSetLevelStageIndexResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmSetLevelStageIndex/S.ts";
import type { S as RmSetLevelMapExtraTextResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmSetLevelMapExtraText/S.ts";
import type { S as RmSetLevelMapNameResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmSetLevelMapName/S.ts";
import type { S as RmSetLevelMapRawDataResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmSetLevelMapRawData/S.ts";
import type { S as RmSetLevelMapWarEventActionResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmSetLevelMapWarEventAction/S.ts";
import type { S as RmUpdateCampaignDesignersResponse } from "../../proto/schema/CommonProto/NetMessage/MsgRmUpdateCampaignDesigners/S.ts";
import type { RlwCampaignInfo } from "../../proto/schema/CommonProto/RogueLike/RlwCampaignInfo.ts";
import { RlwLevelStageData } from "../../proto/schema/CommonProto/RogueLike/RlwLevelStageData.ts";
import { WarSave } from "../../proto/schema/CommonProto/RogueLike/WarSave.ts";
import type { WorldSave } from "../../proto/schema/CommonProto/RogueLike/WorldSave.ts";
import { SerialWar } from "../../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

const _campaignInfoAccessor = new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, RlwCampaignInfo>({
    reqData : (rlwCampaignId: number) => RogueLike_Mains_Gateway.reqRlwGetCampaignInfo(rlwCampaignId),
});
const _enabledCampaignIdArrayAccessor = new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, number[]>({
    reqData : () => RogueLike_Mains_Gateway.reqRlwGetEnabledCampaignIdArray(),
});
const _leaderboardAccessor = new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, LbRlwCampaign>({
    reqData : (rlwCampaignId: number) => RogueLike_Mains_Gateway.reqRlwGetLeaderboard(rlwCampaignId),
});
const _levelMapTimestampDictAccessor = new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, Map<number, AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>>>({
    reqData : (rlwCampaignId: number) => RogueLike_Mains_Gateway.reqRlwGetAllMapTimestampArray(rlwCampaignId),
});
const _levelMapRawDataArrayAccessor = new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, boolean>({
    reqData : () => { /** barrier only */ },
});
const _levelMapRawDataAccessorMap = new Map<number, AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, MapRawData>>();
const _userSaveAccessor = new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, AuxiliaryTypes_AuxiliaryTypes.DecodedRlwUserSave>({
    reqData : () => RogueLike_Mains_Gateway.reqRlwGetUserSaveTimestamps(),
});
const _userSaveFullDataBarrierAccessor = new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, boolean>({
    reqData : () => { /** barrier only */ },
});

let _cachedUserSave             : AuxiliaryTypes_AuxiliaryTypes.DecodedRlwUserSave | null = null;
let _cachedUserSaveOwnerUserId  : number | null = null;
let _pendingWorldSaveTimestamp  = 0;
let _pendingWarSaveTimestamp    = 0;
let _pendingSaveWarPayload      : Uint8Array | null = null;
let _isInitialized              = false;
let _isAwaitingValidation       = false;

export function init(): void {
    if (_isInitialized) {
        return;
    }
    _isInitialized = true;

    const notifyListeners: Notifications_Types.Listener[] = [
        { type : "MsgRlwSubmitLevelClear",         callback : _onNotifyMsgRlwSubmitLevelClear },
        { type : "MsgRlwSubmitLevelClearFailed",   callback : _onNotifyMsgRlwSubmitLevelClearFailed },
        { type : "MsgRlwLevelClearValidated",      callback : _onNotifyMsgRlwLevelClearValidated },
        { type : "MsgRlwLevelClearValidatedFailed",callback : _onNotifyMsgRlwLevelClearValidatedFailed },
        { type : "MsgRlwSaveWarFailed",            callback : _onNotifyMsgRlwSaveWarFailed },
    ];
    Notifications_Dispatcher.addEventListeners(notifyListeners, RogueLike_Mains_Provider_Self);
}
const RogueLike_Mains_Provider_Self = {};

export function setIsAwaitingValidation(isAwaiting: boolean): void {
    _isAwaitingValidation = isAwaiting;
}
export function getIsAwaitingValidation(): boolean {
    return _isAwaitingValidation;
}

export async function recoverOnReconnect(): Promise<void> {
    if (!_isAwaitingValidation) {
        return;
    }
    _isAwaitingValidation = false;

    const worldSave = await getWorldSave(true);
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().CommonBlockPanel);
    if (worldSave?.getPendingLevelClear() != null) {
        openRlwFlowForWorldSave(worldSave);
    } else if ((worldSave == null) || (worldSave.getPhase() !== RogueLike_Constants.RunPhase.InWar)) {
        openRlwFlowForWorldSave(worldSave);
    } else {
        Helpers_GameFlow.gotoRlwCampPanel();
    }
}

function _onNotifyMsgRlwSubmitLevelClear(): void {
    _isAwaitingValidation = true;
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonBlockPanel, {
        title   : Lang_Utils.getText(Lang_TextType.TextType.RlwValidating),
        content : Lang_Utils.getText(Lang_TextType.TextType.A1032),
    });
}
function _onNotifyMsgRlwSubmitLevelClearFailed(e: Egret_Egret.Event<Notifications_Mapping.Mapping["MsgRlwSubmitLevelClearFailed"]>): void {
    _isAwaitingValidation = false;
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().CommonBlockPanel);
    const errorCode = (e.data?.msg.getErrorCode() ?? 0) as Utils_ServerErrorCode.ServerErrorCode;
    const isMapOutdated = errorCode === Utils_ServerErrorCode.ServerErrorCode.NmhRlw_0024;
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonAlertPanel, {
        getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0088),
        getContent : () => isMapOutdated
            ? Lang_Utils.getText(Lang_TextType.TextType.A1036)
            : Lang_Utils.getErrorText(errorCode),
        callback   : () => Helpers_GameFlow.gotoRlwCampPanel(),
    });
}
function _onNotifyMsgRlwLevelClearValidated(): void {
    _isAwaitingValidation = false;
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().CommonBlockPanel);
    Helpers_GameFlow.gotoRlwCampPanel();
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwPostBattleConfirmPanel, void 0);
}
function _onNotifyMsgRlwLevelClearValidatedFailed(e: Egret_Egret.Event<Notifications_Mapping.Mapping["MsgRlwLevelClearValidatedFailed"]>): void {
    _isAwaitingValidation = false;
    GamePanels_Manager.closePanel(GamePanels_Dict.getDict().CommonBlockPanel);
    const errorCode = (e.data?.msg.getErrorCode() ?? 0) as Utils_ServerErrorCode.ServerErrorCode;
    const isMapOutdated = (errorCode === Utils_ServerErrorCode.ServerErrorCode.RlwValidator_0022)
        || (errorCode === Utils_ServerErrorCode.ServerErrorCode.NmhRlw_0024);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonAlertPanel, {
        getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0088),
        getContent : () => isMapOutdated
            ? Lang_Utils.getText(Lang_TextType.TextType.A1036)
            : Lang_Utils.getErrorText(errorCode),
        callback   : () => Helpers_GameFlow.gotoRlwCampPanel(),
    });
}
function _onNotifyMsgRlwSaveWarFailed(e: Egret_Egret.Event<Notifications_Mapping.Mapping["MsgRlwSaveWarFailed"]>): void {
    const errorCode = (e.data?.msg.getErrorCode() ?? 0) as Utils_ServerErrorCode.ServerErrorCode;
    if (errorCode === Utils_ServerErrorCode.ServerErrorCode.GrainUser_Rlw_0047) {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonAlertPanel, {
            getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0088),
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1036),
            callback   : () => Helpers_GameFlow.gotoRlwCampPanel(),
        });
    }
}

export function checkHasValidWarSave(worldSave: WorldSave | null, warSave: WarSave | null): boolean {
    if ((worldSave == null) || (warSave == null)) {
        return false;
    }
    const activeSig = worldSave.getActiveWarSignature();
    return (activeSig != null) && (activeSig.length > 0) && (warSave.getWarSignature() === activeSig);
}

export function openRlwFlowForWorldSave(worldSave: WorldSave | null, isLeaderboardEligible?: boolean): void {
    if (worldSave == null) {
        Helpers_GameFlow.gotoRlwCampaignListPanel();
        return;
    }
    if (worldSave.getPendingLevelClear() != null) {
        Helpers_GameFlow.gotoRlwCampPanel();
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwPostBattleConfirmPanel, void 0);
        return;
    }

    switch (worldSave.getPhase()) {
        case RogueLike_Constants.RunPhase.PostBattleReward:
            Helpers_GameFlow.gotoRlwCampPanel();
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwTalentRewardPanel, void 0);
            break;
        case RogueLike_Constants.RunPhase.Completed:
            Helpers_GameFlow.gotoRlwCampaignListPanel();
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwRunSummaryPanel, {
                worldSave             : worldSave,
                isLeaderboardEligible : isLeaderboardEligible ?? null,
            });
            break;
        case RogueLike_Constants.RunPhase.LevelReady:
        case RogueLike_Constants.RunPhase.InWar:
        default:
            Helpers_GameFlow.gotoRlwCampPanel();
            break;
    }
}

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

export function getLeaderboard(rlwCampaignId: number, forceRequest = false): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<LbRlwCampaign>> {
    return _leaderboardAccessor.getData(rlwCampaignId, forceRequest);
}

export function getUserSave(forceRequest = false): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_AuxiliaryTypes.DecodedRlwUserSave>> {
    const selfUserId = Users_Model.getSelfUserId() ?? null;
    const shouldForce = forceRequest || (_cachedUserSaveOwnerUserId !== selfUserId);
    return _userSaveAccessor.getData(null, shouldForce);
}
export async function getWorldSave(forceRequest = false): Promise<WorldSave | null> {
    return (await getUserSave(forceRequest))?.worldSave ?? null;
}
export async function getWarSave(forceRequest = false): Promise<WarSave | null> {
    return (await getUserSave(forceRequest))?.warSave ?? null;
}
export function getCachedWorldSave(): WorldSave | null {
    return _cachedUserSaveOwnerUserId === (Users_Model.getSelfUserId() ?? null)
        ? (_cachedUserSave?.worldSave ?? null)
        : null;
}
export function getCachedWarSave(): WarSave | null {
    return _cachedUserSaveOwnerUserId === (Users_Model.getSelfUserId() ?? null)
        ? (_cachedUserSave?.warSave ?? null)
        : null;
}
export function decodeWarSaveData(warSave: WarSave): SerialWar {
    return SerialWar.decode(Helpers_Gzip.decompress(Helpers_Misc.getExisted(warSave.getCompressedWarData())));
}
export function resetUserSaveCache(): void {
    _cachedUserSave            = null;
    _cachedUserSaveOwnerUserId = null;
    _pendingWorldSaveTimestamp = 0;
    _pendingWarSaveTimestamp   = 0;
    _pendingSaveWarPayload     = null;
    _isAwaitingValidation      = false;
}
export function setPendingSaveWarPayload(compressedWarData: Uint8Array): void {
    _pendingSaveWarPayload = compressedWarData;
}
export function clearPendingSaveWarPayload(): void {
    _pendingSaveWarPayload = null;
}

async function persistUserSave(save: AuxiliaryTypes_AuxiliaryTypes.DecodedRlwUserSave): Promise<void> {
    const userId = Users_Model.getSelfUserId() ?? null;
    _cachedUserSave            = save;
    _cachedUserSaveOwnerUserId = userId;
    _userSaveAccessor.setData(null, save);

    if (userId != null) {
        if ((save.worldSave == null) && (save.warSave == null)) {
            await LocalData_Storage.StoreRlwUserSave.setData(userId, null);
        } else {
            await LocalData_Storage.StoreRlwUserSave.setData(userId, save);
        }
    }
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

        const stageIndex = (data.getStageIndex() ?? 0) > 0
            ? data.getStageIndex()!
            : Math.min(RogueLike_Constants.MaxStageIndex, RogueLike_Utils.getMaxStageIndex(campaignInfo) + 1);
        upsertLevelStageEntry(campaignInfo, levelId, stageIndex);

        campaignInfo.setNextLevelId(Math.max(campaignInfo.getNextLevelId(), levelId + 1));
    }
}

export async function updateOnMsgRmSetLevelStageIndex(data: RmSetLevelStageIndexResponse): Promise<void> {
    const campaignInfo = await getCampaignInfo(data.getRlwCampaignId() ?? 0);
    const levelId      = data.getLevelId() ?? 0;
    const stageIndex   = data.getStageIndex() ?? 0;
    if ((campaignInfo != null) && (levelId > 0) && (stageIndex > 0)) {
        upsertLevelStageEntry(campaignInfo, levelId, stageIndex);
    }
}

function upsertLevelStageEntry(campaignInfo: RlwCampaignInfo, levelId: number, stageIndex: number): void {
    const levelStageArray = campaignInfo.getLevelStageArray();
    for (const entry of levelStageArray) {
        if (entry.getLevelId() === levelId) {
            entry.setStageIndex(stageIndex);
            return;
        }
    }
    const entry = new RlwLevelStageData();
    entry.setLevelId(levelId);
    entry.setStageIndex(stageIndex);
    levelStageArray.push(entry);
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

export async function updateOnMsgRmSetCampaignCfg(data: RmSetCampaignCfgResponse): Promise<void> {
    const campaignInfo = await getCampaignInfo(data.getRlwCampaignId() ?? 0);
    if (campaignInfo != null) {
        campaignInfo.setRlwCampaignCfg(data.getRlwCampaignCfg()?.clone() ?? null);
    }
}

export function updateOnMsgRlwGetLeaderboard(data: RlwGetLeaderboardResponse): void {
    _leaderboardAccessor.setData(data.getRlwCampaignId() ?? 0, data.getLeaderboard() ?? null);
}
export function updateOnFailedMsgRlwGetLeaderboard(data: RlwGetLeaderboardResponse): void {
    _leaderboardAccessor.updateOnRequestFailed(data.getRlwCampaignId() ?? 0);
}

export async function updateOnMsgRlwGetUserSaveTimestamps(data: RlwGetUserSaveTimestampsResponse): Promise<void> {
    const serverWorldTs = data.getWorldSaveTimestamp() ?? 0;
    const serverWarTs   = data.getWarSaveTimestamp() ?? 0;
    const userId        = Users_Model.getSelfUserId();
    const localCached   = userId == null
        ? _cachedUserSave
        : (await LocalData_Storage.StoreRlwUserSave.getData(userId)) ?? _cachedUserSave;

    const localWorldTs  = localCached?.worldSave?.getTimestamp() ?? 0;
    const localWarTs    = localCached?.warSave?.getTimestamp() ?? 0;

    const needWorldSave = (serverWorldTs > 0) && (localWorldTs !== serverWorldTs);
    const needWarSave   = (serverWarTs > 0) && (localWarTs !== serverWarTs);

    const merged: AuxiliaryTypes_AuxiliaryTypes.DecodedRlwUserSave = {
        worldSave : serverWorldTs > 0 ? (localCached?.worldSave ?? null) : null,
        warSave   : serverWarTs > 0 ? (localCached?.warSave ?? null) : null,
    };
    _cachedUserSave            = merged;
    _pendingWorldSaveTimestamp = serverWorldTs;
    _pendingWarSaveTimestamp   = serverWarTs;

    if (needWorldSave || needWarSave) {
        RogueLike_Mains_Gateway.reqRlwGetUserSaveFullData(needWorldSave, needWarSave);
        await _userSaveFullDataBarrierAccessor.getData(null, true);
    }

    await persistUserSave(_cachedUserSave ?? { worldSave : null, warSave : null });
}
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function updateOnFailedMsgRlwGetUserSaveTimestamps(data: RlwGetUserSaveTimestampsResponse): void {
    _userSaveAccessor.updateOnRequestFailed(null);
}

export async function updateOnMsgRlwGetUserSaveFullData(data: RlwGetUserSaveFullDataResponse): Promise<void> {
    const prevWorld = _cachedUserSave?.worldSave ?? null;
    const prevWar   = _cachedUserSave?.warSave ?? null;
    const nextWorld = data.getWorldSave() ?? (_pendingWorldSaveTimestamp > 0 ? prevWorld : null);
    const nextWar   = data.getWarSave() ?? (_pendingWarSaveTimestamp > 0 ? prevWar : null);

    _cachedUserSave = {
        worldSave : nextWorld,
        warSave   : nextWar,
    };
    _userSaveFullDataBarrierAccessor.setData(null, true);
}
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function updateOnFailedMsgRlwGetUserSaveFullData(data: RlwGetUserSaveFullDataResponse): void {
    _userSaveFullDataBarrierAccessor.updateOnRequestFailed(null);
}

export async function updateOnMsgRlwStartRun(data: RlwStartRunResponse): Promise<void> {
    await persistUserSave({
        worldSave : data.getWorldSave() ?? null,
        warSave   : null,
    });
}

export async function updateOnMsgRlwAbandonRun(data?: RlwAbandonRunResponse): Promise<void> {
    const prevCampaignId = _cachedUserSave?.worldSave?.getRlwCampaignId() ?? 0;
    await persistUserSave({
        worldSave : null,
        warSave   : null,
    });
    if ((prevCampaignId > 0) && (data?.getIsLeaderboardEligible())) {
        RogueLike_Mains_Gateway.reqRlwGetLeaderboard(prevCampaignId);
    }
}

export async function updateOnMsgRlwStartLevel(data: RlwStartLevelResponse): Promise<void> {
    await persistUserSave({
        worldSave : data.getWorldSave() ?? _cachedUserSave?.worldSave ?? null,
        warSave   : data.getWarSave() ?? null,
    });
}

export async function updateOnMsgRlwSaveWar(data: RlwSaveWarResponse): Promise<void> {
    const payload = _pendingSaveWarPayload;
    _pendingSaveWarPayload = null;

    const worldSave = _cachedUserSave?.worldSave ?? null;
    if (payload != null) {
        const warSave = WarSave.fromJson({
            timestamp         : data.getWarSaveTimestamp() ?? 0,
            warSignature      : worldSave?.getActiveWarSignature() ?? "",
            compressedWarData : payload,
            extraData         : data.getExtraData()?.toJson(),
        });
        await persistUserSave({
            worldSave : worldSave,
            warSave   : warSave,
        });
    } else if (_cachedUserSave?.warSave != null) {
        _cachedUserSave.warSave.setTimestamp(data.getWarSaveTimestamp() ?? 0);
        if (data.getExtraData() != null) {
            _cachedUserSave.warSave.setExtraData(data.getExtraData());
        }
        await persistUserSave(_cachedUserSave);
    }
}

export async function updateOnMsgRlwConfirmLevelClear(data: RlwConfirmLevelClearResponse): Promise<void> {
    const worldSave = data.getWorldSave() ?? null;
    await persistUserSave({
        worldSave : worldSave,
        warSave   : null,
    });
    if ((worldSave != null) && (data.getIsLeaderboardEligible())) {
        RogueLike_Mains_Gateway.reqRlwGetLeaderboard(worldSave.getRlwCampaignId());
    }
}

export async function updateOnMsgRlwDiscardPendingLevelClear(data: RlwDiscardPendingLevelClearResponse): Promise<void> {
    await persistUserSave({
        worldSave : data.getWorldSave() ?? _cachedUserSave?.worldSave ?? null,
        warSave   : _cachedUserSave?.warSave ?? null,
    });
}

export async function updateOnMsgRlwWorldSaveUpdated(worldSave: WorldSave | null): Promise<void> {
    if (worldSave == null) {
        return;
    }
    const prevWarSave = _cachedUserSave?.warSave ?? null;
    const nextWarSave = checkHasValidWarSave(worldSave, prevWarSave) ? prevWarSave : null;
    await persistUserSave({
        worldSave : worldSave,
        warSave   : nextWarSave,
    });
}

function createLevelMapRawDataAccessor(rlwCampaignId: number) {
    return new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, MapRawData>({
        reqData : levelId => RogueLike_Mains_Gateway.reqRlwGetMapRawData(rlwCampaignId, levelId),
    });
}
function getLevelMapRawDataAccessor(rlwCampaignId: number) {
    let accessor = _levelMapRawDataAccessorMap.get(rlwCampaignId);
    if (accessor == null) {
        accessor = createLevelMapRawDataAccessor(rlwCampaignId);
        _levelMapRawDataAccessorMap.set(rlwCampaignId, accessor);
    }
    return accessor;
}
