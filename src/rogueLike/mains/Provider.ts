import {
    AppSessions_DomainReadModelRegistry,
    AuxiliaryTypes_CachedDataAccessor,
    AuxiliaryTypes_ChunkSync,
    AuxiliaryTypes_ReadResource,
    Helpers_Collection,
    Helpers_GameFlow,
    Helpers_Gzip,
    Helpers_Misc,
    Lang_TextType,
    Lang_Utils,
    LocalData_Storage,
    Logger,
    Networks_Manager,
    Notifications_Dispatcher,
    RogueLike_Constants,
    RogueLike_Mains_Gateway,
    RogueLike_Utils,
    UiBridges_AppUiBridge,
    Users_Model,
    Utils_ServerErrorCode,
    type AuxiliaryTypes_AuxiliaryTypes,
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

export type RogueLikeLevelMapKey = Readonly<{
    rlwCampaignId : number;
    levelId       : number;
}>;

function _normalizeLevelMapKey(key: RogueLikeLevelMapKey): string {
    return `${key.rlwCampaignId}:${key.levelId}`;
}

function _parseLevelMapKey(cacheKey: string): RogueLikeLevelMapKey {
    const sepIndex = cacheKey.indexOf(":");
    return {
        rlwCampaignId : Number(cacheKey.slice(0, sepIndex)),
        levelId       : Number(cacheKey.slice(sepIndex + 1)),
    };
}

export const MAP_SYNC_BATCH_SIZE = 10;

const _mapSyncRunner = AuxiliaryTypes_ChunkSync.createKeyedChunkSyncRunner<number>({
    batchSize : MAP_SYNC_BATCH_SIZE,
});

export const MapSyncProgressStore: AuxiliaryTypes_ChunkSync.ReadOnlyKeyedChunkSyncProgressStore<number> = _mapSyncRunner.progressStore;

const _campaignInfoController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, RlwCampaignInfo>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, RlwCampaignInfo>({
        maxBatchSize : 16,
        fetchBatch   : async (rlwCampaignIdArray: readonly number[]) => Networks_Manager.mapRpcResult(
            await RogueLike_Mains_Gateway.reqRlwGetCampaignInfoArray(rlwCampaignIdArray),
            data => {
                const map = new Map<number, RlwCampaignInfo>();
                for (const info of data.getInfoArray()) {
                    const rlwCampaignId = info.getRlwCampaignId();
                    if (rlwCampaignId != null) {
                        map.set(rlwCampaignId, info);
                    }
                }
                return map;
            },
        ),
    }),
});
const _enabledCampaignIdArrayController = AuxiliaryTypes_ReadResource.createMemoryReadResource<null, readonly number[]>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, readonly number[]>({
        fetchData : async () => Networks_Manager.mapRpcResult(
            await RogueLike_Mains_Gateway.reqRlwGetEnabledCampaignIdArray(),
            data => data.getRlwCampaignIdArray(),
        ),
    }),
    normalizeData : data => data == null ? null : Object.freeze([...data].sort((v1, v2) => v1 - v2)),
});
const _leaderboardController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, LbRlwCampaign>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, LbRlwCampaign>({
        fetchData : async (rlwCampaignId: number) => Networks_Manager.mapRpcResult(
            await RogueLike_Mains_Gateway.reqRlwGetLeaderboard(rlwCampaignId),
            data => data.getLeaderboard() ?? null,
        ),
    }),
});
const _levelMapTimestampDictController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, ReadonlyMap<number, AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>>>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, ReadonlyMap<number, AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>>>({
        fetchData : async (rlwCampaignId: number) => Networks_Manager.mapRpcResult(
            await RogueLike_Mains_Gateway.reqRlwGetAllMapTimestampArray(rlwCampaignId),
            data => {
                const dict = new Map<number, number>();
                for (const info of data.getInfoArray()) {
                    dict.set(info.getLevelId() ?? 0, info.getTimestamp() ?? 0);
                }
                return dict;
            },
        ),
    }),
    normalizeData : data => data == null ? null : new Map(data),
});
const _levelMapRawDataController = AuxiliaryTypes_ReadResource.createLayeredReadResource<RogueLikeLevelMapKey, MapRawData, number, string>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<string, MapRawData>({
        maxBatchSize  : MAP_SYNC_BATCH_SIZE,
        batchWindowMs : 12,
        fetchBatch    : async (cacheKeys: readonly string[]) => {
            const idsByCampaign = new Map<number, number[]>();
            for (const cacheKey of cacheKeys) {
                const { rlwCampaignId, levelId } = _parseLevelMapKey(cacheKey);
                let list = idsByCampaign.get(rlwCampaignId);
                if (list == null) {
                    list = [];
                    idsByCampaign.set(rlwCampaignId, list);
                }
                list.push(levelId);
            }

            const result = new Map<string, MapRawData>();
            for (const [rlwCampaignId, levelIds] of idsByCampaign) {
                const res = await RogueLike_Mains_Gateway.reqRlwGetMapRawDataArray(rlwCampaignId, levelIds);
                if (!res.ok) {
                    return Networks_Manager.mapRpcResult(res, () => new Map<string, MapRawData>());
                }
                for (const rawData of res.data.getMapRawDataArray()) {
                    const levelId = rawData.getRogueLikeMapData()?.getLevelId();
                    if (levelId != null) {
                        result.set(_normalizeLevelMapKey({ rlwCampaignId : rlwCampaignId, levelId : levelId }), rawData);
                    }
                }
            }
            return { ok : true, data : result };
        },
        onDataFetched : (cacheKey, data) => {
            if (data == null) {
                return undefined;
            }
            const { rlwCampaignId, levelId } = _parseLevelMapKey(cacheKey);
            return LocalData_Storage.StoreRlwMapRawData.setData(rlwCampaignId, levelId, data);
        },
    }),
    normalizeKey      : _normalizeLevelMapKey,
    getVersion        : async (key: RogueLikeLevelMapKey) => (await LevelMapTimestampDictResource.load(key.rlwCampaignId))?.get(key.levelId) ?? null,
    isLocalFresh      : (localData, timestamp) => (localData.getModifiedTime() ?? 0) === timestamp,
    readLocal         : (key: RogueLikeLevelMapKey) => LocalData_Storage.StoreRlwMapRawData.getData(key.rlwCampaignId, key.levelId),
    writeLocal        : (key: RogueLikeLevelMapKey, data) => LocalData_Storage.StoreRlwMapRawData.setData(key.rlwCampaignId, key.levelId, data),
    hydrateStaleLocal : true,
});
const _userSaveController = AuxiliaryTypes_ReadResource.createLayeredReadResource<null, AuxiliaryTypes_AuxiliaryTypes.DecodedRlwUserSave, number>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, AuxiliaryTypes_AuxiliaryTypes.DecodedRlwUserSave>({
        fetchData : async () => {
            const userId = Users_Model.getSelfUserId() ?? null;
            if (userId == null) {
                return { ok : false, reason : "disconnected" };
            }
            const resetEpoch = _userSaveResetEpoch;
            const res = await RogueLike_Mains_Gateway.reqRlwGetUserSaveTimestamps();
            if (((Users_Model.getSelfUserId() ?? null) !== userId) || (_userSaveResetEpoch !== resetEpoch)) {
                return { ok : false, reason : "disconnected" };
            }
            return Networks_Manager.mapRpcResult(res, () => _cachedUserSave ?? { worldSave : null, warSave : null });
        },
    }),
    getVersion   : async () => Users_Model.getSelfUserId() ?? null,
    isLocalFresh : (localData, userId) => (_cachedUserSaveOwnerUserId === userId) && (_cachedUserSave === localData),
    readLocal    : () => Promise.resolve(null),
    writeLocal   : async (_key: null, data) => {
        const userId = Users_Model.getSelfUserId();
        if (userId == null) {
            return;
        }
        if ((data == null) || ((data.worldSave == null) && (data.warSave == null))) {
            await LocalData_Storage.StoreRlwUserSave.setData(userId, null);
        } else {
            await LocalData_Storage.StoreRlwUserSave.setData(userId, data);
        }
    },
    hydrateStaleLocal : false,
});

export const CampaignInfoResource: AuxiliaryTypes_ReadResource.ReadResource<number, RlwCampaignInfo> = _campaignInfoController.resource;
export const EnabledCampaignIdArrayResource: AuxiliaryTypes_ReadResource.ReadResource<null, readonly number[]> = _enabledCampaignIdArrayController.resource;
export const LeaderboardResource: AuxiliaryTypes_ReadResource.ReadResource<number, LbRlwCampaign> = _leaderboardController.resource;
export const LevelMapTimestampDictResource: AuxiliaryTypes_ReadResource.ReadResource<number, ReadonlyMap<number, AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>>> = _levelMapTimestampDictController.resource;
export const LevelMapRawDataResource: AuxiliaryTypes_ReadResource.ReadResource<RogueLikeLevelMapKey, MapRawData> = _levelMapRawDataController.resource;
export const UserSaveResource: AuxiliaryTypes_ReadResource.ReadResource<null, AuxiliaryTypes_AuxiliaryTypes.DecodedRlwUserSave> = _userSaveController.resource;

AppSessions_DomainReadModelRegistry.registerReadResource(
    "RogueLike_Mains_Provider.CampaignInfoResource",
    "public",
    _campaignInfoController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "RogueLike_Mains_Provider.EnabledCampaignIdArrayResource",
    "public",
    _enabledCampaignIdArrayController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "RogueLike_Mains_Provider.LeaderboardResource",
    "public",
    _leaderboardController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "RogueLike_Mains_Provider.LevelMapTimestampDictResource",
    "public",
    {
        resource     : _levelMapTimestampDictController.resource,
        abortPending : () => {
            _mapSyncRunner.abort();
            _levelMapTimestampDictController.abortPending();
        },
        clearMemory : () => {
            _mapSyncRunner.reset();
            _levelMapTimestampDictController.clearMemory();
        },
    },
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "RogueLike_Mains_Provider.LevelMapRawDataResource",
    "public",
    _levelMapRawDataController,
);
AppSessions_DomainReadModelRegistry.register({
    id                    : "RogueLike_Mains_Provider.UserSaveResource",
    scope                 : "user",
    onNetworkDisconnected : () => _userSaveController.abortPending(),
    onUserLogout          : () => resetUserSaveCache(),
    onResetForTest        : () => resetUserSaveCache(),
});

let _cachedUserSave             : AuxiliaryTypes_AuxiliaryTypes.DecodedRlwUserSave | null = null;
let _cachedUserSaveOwnerUserId  : number | null = null;
let _userSaveResetEpoch         = 0;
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

const _RLW_VALIDATION_BLOCK_KEY = "rlw-validation";

export function acquireValidationBlock(): void {
    UiBridges_AppUiBridge.acquireBlock({
        key     : _RLW_VALIDATION_BLOCK_KEY,
        title   : Lang_Utils.getText(Lang_TextType.TextType.RlwValidating),
        content : Lang_Utils.getText(Lang_TextType.TextType.A1032),
    });
}

export function releaseValidationBlock(): void {
    UiBridges_AppUiBridge.releaseBlockByKey(_RLW_VALIDATION_BLOCK_KEY);
}

export async function recoverOnReconnect(): Promise<void> {
    if (!_isAwaitingValidation) {
        return;
    }
    _isAwaitingValidation = false;

    const worldSave = await getWorldSave(true);
    releaseValidationBlock();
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
    acquireValidationBlock();
}
function _onNotifyMsgRlwSubmitLevelClearFailed(data: Notifications_Mapping.Mapping["MsgRlwSubmitLevelClearFailed"]): void {
    _isAwaitingValidation = false;
    releaseValidationBlock();
    const errorCode = (data?.msg.getErrorCode() ?? 0) as Utils_ServerErrorCode.ServerErrorCode;
    const isMapOutdated = errorCode === Utils_ServerErrorCode.ServerErrorCode.NmhRlw_0024;
    UiBridges_AppUiBridge.showAlert({
        getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0088),
        getContent : () => isMapOutdated
            ? Lang_Utils.getText(Lang_TextType.TextType.A1036)
            : Lang_Utils.getErrorText(errorCode),
        callback : () => Helpers_GameFlow.gotoRlwCampPanel(),
    });
}
function _onNotifyMsgRlwLevelClearValidated(): void {
    _isAwaitingValidation = false;
    releaseValidationBlock();
    Helpers_GameFlow.gotoRlwCampPanel();
    UiBridges_AppUiBridge.openRlwPostBattleConfirm();
}
function _onNotifyMsgRlwLevelClearValidatedFailed(data: Notifications_Mapping.Mapping["MsgRlwLevelClearValidatedFailed"]): void {
    _isAwaitingValidation = false;
    releaseValidationBlock();
    const errorCode = (data?.msg.getErrorCode() ?? 0) as Utils_ServerErrorCode.ServerErrorCode;
    const isMapOutdated = (errorCode === Utils_ServerErrorCode.ServerErrorCode.RlwValidator_0022)
        || (errorCode === Utils_ServerErrorCode.ServerErrorCode.NmhRlw_0024);
    UiBridges_AppUiBridge.showAlert({
        getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0088),
        getContent : () => isMapOutdated
            ? Lang_Utils.getText(Lang_TextType.TextType.A1036)
            : Lang_Utils.getErrorText(errorCode),
        callback : () => Helpers_GameFlow.gotoRlwCampPanel(),
    });
}
function _onNotifyMsgRlwSaveWarFailed(data: Notifications_Mapping.Mapping["MsgRlwSaveWarFailed"]): void {
    const errorCode = (data?.msg.getErrorCode() ?? 0) as Utils_ServerErrorCode.ServerErrorCode;
    if (errorCode === Utils_ServerErrorCode.ServerErrorCode.GrainUser_Rlw_0047) {
        UiBridges_AppUiBridge.showAlert({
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
        UiBridges_AppUiBridge.openRlwPostBattleConfirm();
        return;
    }

    switch (worldSave.getPhase()) {
        case RogueLike_Constants.RunPhase.PostBattleReward:
            Helpers_GameFlow.gotoRlwCampPanel();
            UiBridges_AppUiBridge.openRlwTalentReward();
            break;
        case RogueLike_Constants.RunPhase.Completed:
            Helpers_GameFlow.gotoRlwCampaignListPanel();
            UiBridges_AppUiBridge.openRlwRunSummary({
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
    _campaignInfoController.setData(rlwCampaignId, campaignInfo);
}
export function getCampaignInfo(rlwCampaignId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<RlwCampaignInfo>> {
    return CampaignInfoResource.load(rlwCampaignId);
}

function setEnabledCampaignIdArray(rlwCampaignIdArray: readonly number[]): void {
    _enabledCampaignIdArrayController.setData(null, rlwCampaignIdArray);
}
export async function getEnabledCampaignIdArray(): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>> {
    const data = await EnabledCampaignIdArrayResource.load(null);
    return data == null ? null : [...data];
}

export function getLeaderboard(rlwCampaignId: number, forceRequest = false): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<LbRlwCampaign>> {
    return LeaderboardResource.load(rlwCampaignId, forceRequest);
}

export function getUserSave(forceRequest = false): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_AuxiliaryTypes.DecodedRlwUserSave>> {
    const selfUserId = Users_Model.getSelfUserId() ?? null;
    if (selfUserId == null) {
        return Promise.resolve(null);
    }
    const shouldForce = forceRequest || (_cachedUserSaveOwnerUserId !== selfUserId);
    return UserSaveResource.load(null, shouldForce);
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
    ++_userSaveResetEpoch;
    _cachedUserSave            = null;
    _cachedUserSaveOwnerUserId = null;
    _pendingWorldSaveTimestamp = 0;
    _pendingWarSaveTimestamp   = 0;
    _pendingSaveWarPayload     = null;
    _isAwaitingValidation      = false;
    _userSaveController.abortPending();
    _userSaveController.clearMemory();
}
export function setPendingSaveWarPayload(compressedWarData: Uint8Array): void {
    _pendingSaveWarPayload = compressedWarData;
}
export function clearPendingSaveWarPayload(): void {
    _pendingSaveWarPayload = null;
}

async function persistUserSave(save: AuxiliaryTypes_AuxiliaryTypes.DecodedRlwUserSave): Promise<void> {
    const userId = Users_Model.getSelfUserId() ?? null;
    if (userId == null) {
        return;
    }
    const normalizedSave = Object.freeze({
        worldSave : save.worldSave ?? null,
        warSave   : save.warSave ?? null,
    });
    _cachedUserSave            = normalizedSave;
    _cachedUserSaveOwnerUserId = userId;
    await Helpers_Misc.getExisted(_userSaveController.setDataAndPersist)(null, normalizedSave);
}

export async function getAllMapTimestampDict(rlwCampaignId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<Map<number, AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>>>> {
    const data = await LevelMapTimestampDictResource.load(rlwCampaignId);
    return data == null ? null : new Map(data);
}
function setAllMapTimestampDict(rlwCampaignId: number, dict: ReadonlyMap<number, AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>>): void {
    _levelMapTimestampDictController.setData(rlwCampaignId, dict);
}

export function getLevelMapRawData(rlwCampaignId: number, levelId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<MapRawData>> {
    return LevelMapRawDataResource.load({ rlwCampaignId : rlwCampaignId, levelId : levelId });
}
function setLevelMapRawData(rlwCampaignId: number, levelId: number, mapRawData: MapRawData): Promise<void> {
    return Helpers_Misc.getExisted(_levelMapRawDataController.setDataAndPersist)({ rlwCampaignId : rlwCampaignId, levelId : levelId }, mapRawData);
}

export async function checkIsSelfDesigner(rlwCampaignId: number): Promise<boolean> {
    const userId = Users_Model.getSelfUserId();
    if (userId == null) {
        return false;
    }
    return !!((await getCampaignInfo(rlwCampaignId))?.getDesignerUserIdArray().includes(userId));
}

export async function updateOnMsgRlwGetAllMapTimestampArray(data: RlwGetAllMapTimestampArrayResponse): Promise<Networks_Manager.RpcResult<ReadonlyMap<number, AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>>>> {
    const rlwCampaignId = data.getRlwCampaignId() ?? 0;
    const token         = _mapSyncRunner.beginGeneration(rlwCampaignId);

    const existingDataDict = await LocalData_Storage.StoreRlwMapRawData.getAllDataDictForKey1(rlwCampaignId);
    if (!token.isCurrent()) {
        return { ok : false, reason : "disconnected" };
    }

    const infoArray   = data.getInfoArray();
    const resultDict  = new Map<number, number>();
    const parsedInfos : { levelId: number; timestamp: number }[] = [];
    for (const info of infoArray) {
        const levelId   = info.getLevelId() ?? 0;
        const timestamp = info.getTimestamp() ?? 0;
        resultDict.set(levelId, timestamp);
        parsedInfos.push({ levelId : levelId, timestamp : timestamp });
    }

    const existingModifiedMap = new Map<number, number>();
    const orphanBatchEntries  : Array<readonly [number, number, null]> = [];
    if (existingDataDict != null) {
        for (const [levelId, cachedMap] of existingDataDict.entries()) {
            const expectedTimestamp = resultDict.get(levelId);
            if (expectedTimestamp == null) {
                _levelMapRawDataController.setData({ rlwCampaignId : rlwCampaignId, levelId : levelId }, null, { persist : false });
                orphanBatchEntries.push([rlwCampaignId, levelId, null]);
                continue;
            }
            const modifiedTime = cachedMap.getModifiedTime() ?? 0;
            existingModifiedMap.set(levelId, modifiedTime);
            if (modifiedTime === expectedTimestamp) {
                const key  = { rlwCampaignId : rlwCampaignId, levelId : levelId };
                const snap = LevelMapRawDataResource.getSnapshot(key);
                if ((!_levelMapRawDataController.hasKey(key)) || snap.isStale || snap.isFetching || ((snap.data?.getModifiedTime() ?? 0) !== expectedTimestamp)) {
                    _levelMapRawDataController.setData(key, cachedMap, { persist : false });
                }
            }
        }
    }
    if (orphanBatchEntries.length > 0) {
        try {
            await LocalData_Storage.StoreRlwMapRawData.setDataBatch(orphanBatchEntries);
        } catch (error) {
            Logger.warn("RogueLike_Mains_Provider.updateOnMsgRlwGetAllMapTimestampArray() failed to delete orphan maps.", error);
        }
        if (!token.isCurrent()) {
            return { ok : false, reason : "disconnected" };
        }
    }

    const neededLevelIds = RogueLike_Utils.getNeededLevelIdsForTimestampSync(parsedInfos, existingModifiedMap);
    const syncRes        = await _mapSyncRunner.run(
        rlwCampaignId,
        {
            ids        : neededLevelIds,
            fetchChunk : chunk => RogueLike_Mains_Gateway.reqRlwGetMapRawDataArray(rlwCampaignId, chunk),
            applyChunk : (resData, isCurrent) => _applyRlwMapRawDataArrayBatch(resData, isCurrent),
            onComplete : () => {
                setAllMapTimestampDict(rlwCampaignId, resultDict);
            },
        },
        token,
    );
    if (!syncRes.ok) {
        return AuxiliaryTypes_ChunkSync.toFailureRpcResult(syncRes);
    }

    return { ok : true, data : resultDict };
}

async function _applyRlwMapRawDataArrayBatch(
    data      : RlwGetMapRawDataArrayResponse,
    isCurrent : () => boolean,
): Promise<void> {
    if (!isCurrent()) {
        return;
    }

    const rlwCampaignId = data.getRlwCampaignId() ?? 0;
    const batchEntries  : Array<readonly [number, number, MapRawData]> = [];
    for (const d of data.getMapRawDataArray()) {
        const levelId = d.getRogueLikeMapData()?.getLevelId();
        if (levelId != null) {
            _levelMapRawDataController.setData({ rlwCampaignId : rlwCampaignId, levelId : levelId }, d, { persist : false });
            batchEntries.push([rlwCampaignId, levelId, d]);
        }
    }
    if (batchEntries.length > 0) {
        try {
            await LocalData_Storage.StoreRlwMapRawData.setDataBatch(batchEntries);
        } catch (error) {
            Logger.warn("RogueLike_Mains_Provider.updateOnMsgRlwGetMapRawDataArray() failed to persist batch.", error);
        }
    }
}

export async function updateOnMsgRlwGetMapRawDataArray(data: RlwGetMapRawDataArrayResponse): Promise<void> {
    await _applyRlwMapRawDataArrayBatch(data, () => true);
}

export async function updateOnMsgRlwGetMapTimestamp(data: RlwGetMapTimestampResponse): Promise<void> {
    const rlwCampaignId = data.getRlwCampaignId() ?? 0;
    const prevDict      = await LevelMapTimestampDictResource.load(rlwCampaignId);
    if (prevDict != null) {
        const nextDict = new Map(prevDict);
        nextDict.set(data.getLevelId() ?? 0, data.getTimestamp() ?? null);
        setAllMapTimestampDict(rlwCampaignId, nextDict);
    }
}

export function updateOnMsgRmCreateCampaign(data: RmCreateCampaignResponse): void {
    const campaignInfo = data.getCampaignInfo();
    if (campaignInfo != null) {
        setCampaignInfo(data.getRlwCampaignId() ?? campaignInfo.getRlwCampaignId(), campaignInfo);
    }
}

export async function updateOnMsgRmCreateLevel(data: RmCreateLevelResponse): Promise<void> {
    const rlwCampaignId = data.getRlwCampaignId() ?? 0;
    const campaignInfo  = await getCampaignInfo(rlwCampaignId);
    if (campaignInfo) {
        const nextCampaignInfo = campaignInfo.clone();
        const levelId          = data.getLevelId() ?? 0;
        const allLevelIdArray  = nextCampaignInfo.getAllLevelIdArray();
        if (allLevelIdArray.indexOf(levelId) < 0) {
            allLevelIdArray.push(levelId);
        }

        const stageIndex = (data.getStageIndex() ?? 0) > 0
            ? data.getStageIndex()!
            : Math.min(RogueLike_Constants.MaxStageIndex, RogueLike_Utils.getMaxStageIndex(nextCampaignInfo) + 1);
        upsertLevelStageEntry(nextCampaignInfo, levelId, stageIndex);

        nextCampaignInfo.setNextLevelId(Math.max(nextCampaignInfo.getNextLevelId(), levelId + 1));
        setCampaignInfo(rlwCampaignId, nextCampaignInfo);
    }
}

export async function updateOnMsgRmSetLevelStageIndex(data: RmSetLevelStageIndexResponse): Promise<void> {
    const rlwCampaignId = data.getRlwCampaignId() ?? 0;
    const campaignInfo  = await getCampaignInfo(rlwCampaignId);
    const levelId       = data.getLevelId() ?? 0;
    const stageIndex    = data.getStageIndex() ?? 0;
    if ((campaignInfo != null) && (levelId > 0) && (stageIndex > 0)) {
        const nextCampaignInfo = campaignInfo.clone();
        upsertLevelStageEntry(nextCampaignInfo, levelId, stageIndex);
        setCampaignInfo(rlwCampaignId, nextCampaignInfo);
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

export function updateOnMsgRlwGetMapRawData(data: RlwGetMapRawDataResponse): Promise<void> {
    return setLevelMapRawData(data.getRlwCampaignId() ?? 0, data.getLevelId() ?? 0, data.getMapRawData() ?? new MapRawData());
}

export function updateOnMsgRlwGetEnabledCampaignIdArray(data: RlwGetEnabledCampaignIdArrayResponse): void {
    setEnabledCampaignIdArray(data.getRlwCampaignIdArray());
}

export async function updateOnMsgRmSetCampaignDesc(data: RmSetCampaignDescResponse): Promise<void> {
    const rlwCampaignId = data.getRlwCampaignId() ?? 0;
    const info          = await getCampaignInfo(rlwCampaignId);
    if (info) {
        const nextInfo = info.clone();
        nextInfo.setDescArray(data.getDescArray().map(v => v.clone()));
        setCampaignInfo(rlwCampaignId, nextInfo);
    }
}

export async function updateOnMsgRmSetCampaignEnabled(data: RmSetCampaignEnabledResponse): Promise<void> {
    const rlwCampaignId = data.getRlwCampaignId() ?? 0;
    const isEnabled     = !!data.getIsEnabled();
    const campaignInfo  = await getCampaignInfo(rlwCampaignId);
    if (campaignInfo) {
        const nextCampaignInfo = campaignInfo.clone();
        nextCampaignInfo.setIsEnabled(isEnabled);
        setCampaignInfo(rlwCampaignId, nextCampaignInfo);
    }

    const prevArray = await EnabledCampaignIdArrayResource.load(null);
    if (prevArray == null) {
        if (isEnabled) {
            setEnabledCampaignIdArray([rlwCampaignId]);
        }
    } else if (isEnabled) {
        if (!prevArray.includes(rlwCampaignId)) {
            setEnabledCampaignIdArray([...prevArray, rlwCampaignId]);
        }
    } else if (prevArray.includes(rlwCampaignId)) {
        setEnabledCampaignIdArray(prevArray.filter(id => id !== rlwCampaignId));
    }
}

export async function updateOnMsgRmSetLevelEnabled(data: RmSetLevelEnabledResponse): Promise<void> {
    const rlwCampaignId = data.getRlwCampaignId() ?? 0;
    const campaignInfo  = await getCampaignInfo(rlwCampaignId);
    if (campaignInfo) {
        const nextCampaignInfo = campaignInfo.clone();
        const levelId          = data.getLevelId() ?? 0;
        const enabledSet       = new Set(nextCampaignInfo.getEnabledLevelIdArray());
        if (data.getIsEnabled()) {
            enabledSet.add(levelId);
        } else {
            enabledSet.delete(levelId);
        }
        nextCampaignInfo.setEnabledLevelIdArray(
            nextCampaignInfo.getAllLevelIdArray().filter(id => enabledSet.has(id)),
        );
        setCampaignInfo(rlwCampaignId, nextCampaignInfo);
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
        const nextCampaignInfo = campaignInfo.clone();
        Helpers_Collection.deleteElementFromList(nextCampaignInfo.getEnabledLevelIdArray(), levelId);
        setCampaignInfo(rlwCampaignId, nextCampaignInfo);
    }

    await setLevelMapRawData(rlwCampaignId, levelId, mapRawData);
    const prevDict = await LevelMapTimestampDictResource.load(rlwCampaignId);
    if (prevDict != null) {
        const nextDict = new Map(prevDict);
        nextDict.set(levelId, mapRawData.getModifiedTime() ?? null);
        setAllMapTimestampDict(rlwCampaignId, nextDict);
    }
}

export async function updateOnMsgRmSetLevelMapExtraText(data: RmSetLevelMapExtraTextResponse): Promise<void> {
    const rlwCampaignId = data.getRlwCampaignId() ?? 0;
    const levelId       = data.getLevelId() ?? 0;
    const mapRawData    = await getLevelMapRawData(rlwCampaignId, levelId);
    if (mapRawData) {
        const nextMapRawData = mapRawData.clone();
        nextMapRawData.setMapExtraText(data.getMapExtraText()?.clone() ?? null);
        _levelMapRawDataController.setData({ rlwCampaignId : rlwCampaignId, levelId : levelId }, nextMapRawData, { persist : false });
    }
}

export async function updateOnMsgRmSetLevelMapName(data: RmSetLevelMapNameResponse): Promise<void> {
    const rlwCampaignId = data.getRlwCampaignId() ?? 0;
    const levelId       = data.getLevelId() ?? 0;
    const mapRawData    = await getLevelMapRawData(rlwCampaignId, levelId);
    if (mapRawData) {
        const nextMapRawData = mapRawData.clone();
        nextMapRawData.setMapNameArray(data.getMapNameArray().map(v => v.clone()));
        _levelMapRawDataController.setData({ rlwCampaignId : rlwCampaignId, levelId : levelId }, nextMapRawData, { persist : false });
    }
}

export async function updateOnMsgRmSetLevelMapWarEventAction(data: RmSetLevelMapWarEventActionResponse): Promise<void> {
    const action = data.getAction()?.clone();
    if (action == null) {
        return;
    }

    const rlwCampaignId = data.getRlwCampaignId() ?? 0;
    const levelId       = data.getLevelId() ?? 0;
    const mapRawData    = await getLevelMapRawData(rlwCampaignId, levelId);
    if (mapRawData) {
        const nextMapRawData = mapRawData.clone();
        const actionArray    = nextMapRawData.createIfNotExistsWarEventFullData().getActionArray();
        const actionId       = action.getWeaCommonData()?.getActionId() ?? 0;
        const index          = actionArray.findIndex(v => (v.getWeaCommonData()?.getActionId() ?? 0) == actionId);
        if (index >= 0) {
            actionArray[index] = action;
        } else {
            actionArray.push(action);
        }
        _levelMapRawDataController.setData({ rlwCampaignId : rlwCampaignId, levelId : levelId }, nextMapRawData, { persist : false });
    }
}

export async function updateOnMsgRmSetCampaignName(data: RmSetCampaignNameResponse): Promise<void> {
    const rlwCampaignId = data.getRlwCampaignId() ?? 0;
    const info          = await getCampaignInfo(rlwCampaignId);
    if (info) {
        const nextInfo = info.clone();
        nextInfo.setNameArray(data.getNameArray().map(v => v.clone()));
        setCampaignInfo(rlwCampaignId, nextInfo);
    }
}

export async function updateOnMsgRmUpdateCampaignDesigners(data: RmUpdateCampaignDesignersResponse): Promise<void> {
    const rlwCampaignId = data.getRlwCampaignId() ?? 0;
    const campaignInfo  = await getCampaignInfo(rlwCampaignId);
    if (campaignInfo != null) {
        const nextCampaignInfo = campaignInfo.clone();
        nextCampaignInfo.setDesignerUserIdArray(data.getDesignerUserIdArray().concat());
        setCampaignInfo(rlwCampaignId, nextCampaignInfo);
    }
}

export async function updateOnMsgRmSetExtraLink(data: RmSetExtraLinkResponse): Promise<void> {
    const rlwCampaignId = data.getRlwCampaignId() ?? 0;
    const campaignInfo  = await getCampaignInfo(rlwCampaignId);
    if (campaignInfo != null) {
        const nextCampaignInfo = campaignInfo.clone();
        nextCampaignInfo.setExtraLink(data.getExtraLink());
        setCampaignInfo(rlwCampaignId, nextCampaignInfo);
    }
}

export async function updateOnMsgRmSetCampaignCfg(data: RmSetCampaignCfgResponse): Promise<void> {
    const rlwCampaignId = data.getRlwCampaignId() ?? 0;
    const campaignInfo  = await getCampaignInfo(rlwCampaignId);
    if (campaignInfo != null) {
        const nextCampaignInfo = campaignInfo.clone();
        nextCampaignInfo.setRlwCampaignCfg(data.getRlwCampaignCfg()?.clone() ?? null);
        setCampaignInfo(rlwCampaignId, nextCampaignInfo);
    }
}

export function updateOnMsgRlwGetLeaderboard(data: RlwGetLeaderboardResponse): void {
    _leaderboardController.setData(data.getRlwCampaignId() ?? 0, data.getLeaderboard() ?? null);
}

export async function updateOnMsgRlwGetUserSaveTimestamps(data: RlwGetUserSaveTimestampsResponse): Promise<Networks_Manager.RpcResult<AuxiliaryTypes_AuxiliaryTypes.DecodedRlwUserSave>> {
    const userId = Users_Model.getSelfUserId() ?? null;
    if (userId == null) {
        return { ok : false, reason : "disconnected" };
    }
    const resetEpoch     = _userSaveResetEpoch;
    const serverWorldTs  = data.getWorldSaveTimestamp() ?? 0;
    const serverWarTs    = data.getWarSaveTimestamp() ?? 0;
    const fallbackCached = _cachedUserSaveOwnerUserId === userId ? _cachedUserSave : null;
    const localCached    = (await LocalData_Storage.StoreRlwUserSave.getData(userId)) ?? fallbackCached;
    if (((Users_Model.getSelfUserId() ?? null) !== userId) || (_userSaveResetEpoch !== resetEpoch)) {
        return { ok : false, reason : "disconnected" };
    }

    const localWorldTs  = localCached?.worldSave?.getTimestamp() ?? 0;
    const localWarTs    = localCached?.warSave?.getTimestamp() ?? 0;

    const needWorldSave = (serverWorldTs > 0) && (localWorldTs !== serverWorldTs);
    const needWarSave   = (serverWarTs > 0) && (localWarTs !== serverWarTs);

    const prevCachedUserSave = _cachedUserSave;
    const merged: AuxiliaryTypes_AuxiliaryTypes.DecodedRlwUserSave = {
        worldSave : serverWorldTs > 0 ? (localCached?.worldSave ?? null) : null,
        warSave   : serverWarTs > 0 ? (localCached?.warSave ?? null) : null,
    };
    _cachedUserSave            = merged;
    _pendingWorldSaveTimestamp = serverWorldTs;
    _pendingWarSaveTimestamp   = serverWarTs;

    if (needWorldSave || needWarSave) {
        const fullRes = await RogueLike_Mains_Gateway.reqRlwGetUserSaveFullData(needWorldSave, needWarSave);
        if (!fullRes.ok) {
            if (((Users_Model.getSelfUserId() ?? null) === userId) && (_userSaveResetEpoch === resetEpoch)) {
                _cachedUserSave = prevCachedUserSave;
            }
            return Networks_Manager.mapRpcResult(fullRes, () => ({ worldSave : null, warSave : null }));
        }
        if (((Users_Model.getSelfUserId() ?? null) !== userId) || (_userSaveResetEpoch !== resetEpoch)) {
            return { ok : false, reason : "disconnected" };
        }
        const finalSave = Object.freeze({
            worldSave : _cachedUserSave?.worldSave ?? null,
            warSave   : _cachedUserSave?.warSave ?? null,
        });
        await persistUserSave(finalSave);
        return { ok : true, data : finalSave };
    }

    const normalizedSave = Object.freeze({
        worldSave : merged.worldSave,
        warSave   : merged.warSave,
    });
    const didClearLocal = ((serverWorldTs === 0) && (localCached?.worldSave != null))
        || ((serverWarTs === 0) && (localCached?.warSave != null));
    if (didClearLocal) {
        await persistUserSave(normalizedSave);
    } else {
        _cachedUserSave            = normalizedSave;
        _cachedUserSaveOwnerUserId = userId;
        _userSaveController.setData(null, normalizedSave, { persist : false });
    }
    return { ok : true, data : normalizedSave };
}

export async function updateOnMsgRlwGetUserSaveFullData(data: RlwGetUserSaveFullDataResponse): Promise<void> {
    if (Users_Model.getSelfUserId() == null) {
        return;
    }
    const prevWorld = _cachedUserSave?.worldSave ?? null;
    const prevWar   = _cachedUserSave?.warSave ?? null;
    const nextWorld = data.getWorldSave() ?? (_pendingWorldSaveTimestamp > 0 ? prevWorld : null);
    const nextWar   = data.getWarSave() ?? (_pendingWarSaveTimestamp > 0 ? prevWar : null);

    _cachedUserSave = {
        worldSave : nextWorld,
        warSave   : nextWar,
    };
}

export async function updateOnMsgRlwStartRun(data: RlwStartRunResponse): Promise<void> {
    await persistUserSave({
        worldSave : data.getWorldSave() ?? null,
        warSave   : null,
    });
}

export async function updateOnMsgRlwAbandonRun(data?: RlwAbandonRunResponse): Promise<void> {
    if (Users_Model.getSelfUserId() == null) {
        return;
    }
    const prevCampaignId = getCachedWorldSave()?.getRlwCampaignId() ?? 0;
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
        worldSave : data.getWorldSave() ?? getCachedWorldSave(),
        warSave   : data.getWarSave() ?? null,
    });
}

export async function updateOnMsgRlwSaveWar(data: RlwSaveWarResponse): Promise<void> {
    const payload = _pendingSaveWarPayload;
    _pendingSaveWarPayload = null;

    const worldSave     = getCachedWorldSave();
    const cachedWarSave = getCachedWarSave();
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
    } else if (cachedWarSave != null) {
        const nextWarSave = cachedWarSave.clone();
        nextWarSave.setTimestamp(data.getWarSaveTimestamp() ?? 0);
        const extraData = data.getExtraData();
        if (extraData != null) {
            nextWarSave.setExtraData(extraData.clone());
        }
        await persistUserSave({
            worldSave : worldSave,
            warSave   : nextWarSave,
        });
    }
}

export async function updateOnMsgRlwConfirmLevelClear(data: RlwConfirmLevelClearResponse): Promise<void> {
    if (Users_Model.getSelfUserId() == null) {
        return;
    }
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
        worldSave : data.getWorldSave() ?? getCachedWorldSave(),
        warSave   : getCachedWarSave(),
    });
}

export async function updateOnMsgRlwWorldSaveUpdated(worldSave: WorldSave | null): Promise<void> {
    if (worldSave == null) {
        return;
    }
    const prevWarSave = getCachedWarSave();
    const nextWarSave = checkHasValidWarSave(worldSave, prevWarSave) ? prevWarSave : null;
    await persistUserSave({
        worldSave : worldSave,
        warSave   : nextWarSave,
    });
}
