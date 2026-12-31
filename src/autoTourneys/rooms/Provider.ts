import {
    AppSessions_DomainReadModelRegistry,
    Wars_Constants,
    AuxiliaryTypes_CachedDataAccessor,
    AuxiliaryTypes_ReadResource,
    Helpers_Misc,
    Utils_ClientErrorCode,
    GameConfigs_Provider,
    WarRules_Utils_CommonData,
    NormalMap_Model_NormalMapModel,
    Users_Model,
    GameModes_Constants,
    AutoTourneys_Rooms_Gateway,
    MultiPlayerRooms_SelfSettings,
    Lobby_BadgeController,
    Networks_Manager,
    BootTimers_Constants,
    Logger,
    type WarSettings_PageDataTypes,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../../internal.ts";
import type { AtrRoomInfo } from "../../proto/schema/CommonProto/AutoTourneyRoom/AtrRoomInfo.ts";
import type { S as AtrDeleteRoomByServerResponse } from "../../proto/schema/CommonProto/NetMessage/MsgAtrDeleteRoomByServer/S.ts";
import type { S as AtrGetRoomPublicInfoResponse } from "../../proto/schema/CommonProto/NetMessage/MsgAtrGetRoomPublicInfo/S.ts";
import type { S as AtrSetBannedCoIdArrayResponse } from "../../proto/schema/CommonProto/NetMessage/MsgAtrSetBannedCoIdArray/S.ts";
import type { S as AtrSetSelfSettingsResponse } from "../../proto/schema/CommonProto/NetMessage/MsgAtrSetSelfSettings/S.ts";
import { DataForPlayerBanCo } from "../../proto/schema/CommonProto/Structure/DataForPlayerBanCo.ts";
import { DataForPlayerInRoom } from "../../proto/schema/CommonProto/Structure/DataForPlayerInRoom.ts";

const _selfSettingsDict            = new Map<number, MultiPlayerRooms_SelfSettings.SelfSettings>();
const _roomInfoController          = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, AtrRoomInfo>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, AtrRoomInfo>({
        maxBatchSize : 64,
        fetchBatch   : async (roomIdArray: readonly number[]) => Networks_Manager.mapRpcResult(
            await AutoTourneys_Rooms_Gateway.reqAtrGetRoomPublicInfoArray(roomIdArray),
            data => {
                const map = new Map<number, AtrRoomInfo>();
                for (const info of data.getInfoArray()) {
                    const roomId = info.getRoomId();
                    if (roomId != null) {
                        map.set(roomId, info);
                    }
                }
                return map;
            },
        ),
        onDataFetched : (roomId, info) => {
            if (info == null) {
                _selfSettingsDict.delete(roomId);
            } else {
                _selfSettingsDict.get(roomId)?.resetData(info);
            }
        },
    }),
});
const _joinedRoomIdArrayController = AuxiliaryTypes_ReadResource.createMemoryReadResource<null, readonly number[]>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, readonly number[]>({
        fetchData : async () => Networks_Manager.mapRpcResult(
            await AutoTourneys_Rooms_Gateway.reqAtrGetJoinedRoomIdArray(),
            data => data.getRoomIdArray(),
        ),
    }),
    normalizeData : data => data == null ? null : Object.freeze([...data]),
});

export const RoomInfoResource: AuxiliaryTypes_ReadResource.ReadResource<number, AtrRoomInfo> = _roomInfoController.resource;
export const JoinedRoomIdArrayResource: AuxiliaryTypes_ReadResource.ReadResource<null, readonly number[]> = _joinedRoomIdArrayController.resource;

function _resetUserLocalState(): void {
    _selfSettingsDict.clear();
}

AppSessions_DomainReadModelRegistry.registerReadResource(
    "AutoTourneys_Rooms_Provider.RoomInfoResource",
    "public",
    _roomInfoController,
    { reconnectPolicy : "invalidate" },
);
AppSessions_DomainReadModelRegistry.register({
    id                    : "AutoTourneys_Rooms_Provider.JoinedRoomIdArrayResource",
    scope                 : "user",
    reconnectPolicy       : "invalidate",
    onNetworkDisconnected : () => _joinedRoomIdArrayController.abortPending(),
    onReconnected         : () => _joinedRoomIdArrayController.resource.invalidateAll({
        clearData : false,
        refetch   : false,
    }),
    onUserLogout          : () => {
        _joinedRoomIdArrayController.abortPending();
        _joinedRoomIdArrayController.clearMemory();
        _resetUserLocalState();
    },
    onResetForTest : () => {
        _joinedRoomIdArrayController.abortPending();
        _joinedRoomIdArrayController.clearMemory();
        _resetUserLocalState();
    },
});

function setRoomInfo(roomId: number, roomInfo: AuxiliaryTypes_AuxiliaryTypes.Undefinable<AtrRoomInfo>): void {
    _roomInfoController.setData(roomId, roomInfo);
}
export function getRoomInfo(roomId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<AtrRoomInfo>> {
    return RoomInfoResource.load(roomId);
}

export function setJoinedRoomIdArray(roomIdArray: number[]): void {
    _joinedRoomIdArrayController.setData(null, roomIdArray);
}
export async function getJoinedRoomIdArray(): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>> {
    const data = await JoinedRoomIdArrayResource.load(null);
    return data == null ? null : [...data];
}

export async function getSelfSettings(roomId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<MultiPlayerRooms_SelfSettings.SelfSettings>> {
    const roomInfo = await getRoomInfo(roomId);
    if (roomInfo == null) {
        return null;
    }

    const existingData = _selfSettingsDict.get(roomId);
    if (existingData != null) {
        return existingData;
    } else {
        const newData = new MultiPlayerRooms_SelfSettings.SelfSettings(
            roomInfo,
            await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(roomInfo.getSettingsForCommon()?.getConfigVersion())),
        );
        _selfSettingsDict.set(roomId, newData);
        return newData;
    }
}

export async function updateOnMsgAtrGetRoomPublicInfo(data: AtrGetRoomPublicInfoResponse): Promise<void> {
    const roomId    = data.getRoomId() ?? 0;
    const roomInfo  = data.getRoomInfo();
    setRoomInfo(roomId, roomInfo);

    if (roomInfo != null) {
        (await getSelfSettings(roomId))?.resetData(roomInfo);
    }
}

export async function updateOnMsgAtrSetBannedCoIdArray(data: AtrSetBannedCoIdArrayResponse): Promise<void> {
    const roomId    = Helpers_Misc.getExisted(data.getRoomId());
    const roomInfo  = await getRoomInfo(roomId);
    if (!roomInfo) {
        return;
    }

    const nextRoomInfo      = roomInfo.clone();
    const settingsForAtw    = Helpers_Misc.getExisted(nextRoomInfo.getSettingsForAtw());
    const srcPlayerIndex    = data.getPlayerIndex();
    const bannedCoIdArray   = data.getBannedCoIdArray();
    const dataArray         = settingsForAtw.getDataArrayForBanCo();
    const playerData        = dataArray.find(v => v.getSrcPlayerIndex() === srcPlayerIndex);
    if (playerData) {
        playerData.setBannedCoIdArray(bannedCoIdArray);
    } else {
        dataArray.push(DataForPlayerBanCo.fromJson({
            srcPlayerIndex  : srcPlayerIndex,
            bannedCoIdArray : bannedCoIdArray,
        }));
    }
    setRoomInfo(roomId, nextRoomInfo);
}
export async function updateOnMsgAtrSetSelfSettings(data: AtrSetSelfSettingsResponse): Promise<void> {
    const roomId   = Helpers_Misc.getExisted(data.getRoomId());
    const roomInfo = await getRoomInfo(roomId);
    if (!roomInfo) {
        return;
    }

    const nextRoomInfo      = roomInfo.clone();
    const playerIndex       = data.getPlayerIndex();
    const coId              = data.getCoId();
    const unitAndTileSkinId = data.getUnitAndTileSkinId();
    const dataArray         = nextRoomInfo.getPlayerDataList();
    const playerData        = dataArray.find(v => v.getPlayerIndex() === playerIndex);
    if (playerData) {
        playerData.setCoId(coId);
        playerData.setIsReady(true);
        playerData.setUnitAndTileSkinId(unitAndTileSkinId);
    } else {
        Logger.warn(`AtrModel.updateOnMsgAtrSetSelfSettings() playerData == null.`);
        dataArray.push(DataForPlayerInRoom.fromJson({
            playerIndex       : playerIndex,
            userId            : null,
            coId              : coId,
            unitAndTileSkinId : unitAndTileSkinId,
            isReady           : true,
        }));
    }
    setRoomInfo(roomId, nextRoomInfo);
}
export function updateOnMsgAtrDeleteRoomByServer(data: AtrDeleteRoomByServerResponse): void {
    const roomId = Helpers_Misc.getExisted(data.getRoomId());
    _selfSettingsDict.delete(roomId);
    setRoomInfo(roomId, null);
}

export async function checkIsRed(): Promise<boolean> {
    return (await Lobby_BadgeController.ensureHydrated()).hasAtrActionableRoom;
}
export async function checkIsRedForRoom(roomId: number): Promise<boolean> {
    const roomInfo = await getRoomInfo(roomId);
    if (roomInfo == null) {
        return false;
    }

    const selfUserId = Users_Model.getSelfUserId();
    const playerData = roomInfo.getPlayerDataList().find(v => v.getUserId() === selfUserId);
    if (playerData == null) {
        return false;
    }

    if (roomInfo.getTimeForStartSetSelfSettings() != null) {
        return !playerData.getIsReady();
    } else {
        const arr = roomInfo.getSettingsForAtw()?.getDataArrayForBanCo();
        if ((arr == null) || (arr.every(v => v.getSrcPlayerIndex() !== playerData.getPlayerIndex()))) {
            return true;
        }
    }

    return false;
}

export async function createDataForCommonWarPlayerInfoPage(roomId: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>): Promise<WarSettings_PageDataTypes.WarPlayerInfoPageData> {
    const roomInfo = roomId == null ? null : await getRoomInfo(roomId);
    if (roomInfo == null) {
        return null;
    }

    const settingsForCommon = Helpers_Misc.getExisted(roomInfo.getSettingsForCommon());
    const warRuleCommonData = Helpers_Misc.getExisted(settingsForCommon.getInstanceWarRule()?.getWarRuleCommonData());
    const playerInfoArray   : AuxiliaryTypes_AuxiliaryTypes.PlayerInfo[] = [];
    for (const playerInfo of roomInfo.getPlayerDataList()) {
        const playerIndex = playerInfo.getPlayerIndex();
        playerInfoArray.push({
            playerIndex       : playerIndex,
            teamIndex         : WarRules_Utils_CommonData.getPlayerRule(warRuleCommonData, playerIndex).getTeamIndex(),
            isAi              : false,
            userId            : playerInfo.getUserId() ?? null,
            coId              : playerInfo.getCoId(),
            unitAndTileSkinId : playerInfo.getUnitAndTileSkinId(),
            isReady           : playerInfo.getIsReady(),
            isInTurn          : null,
            isDefeat          : null,
            restTimeToBoot    : null,
        });
    }

    return {
        gameConfig             : await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(settingsForCommon.getConfigVersion())),
        playersCountUnneutral  : WarRules_Utils_CommonData.getPlayersCountUnneutral(warRuleCommonData),
        roomOwnerPlayerIndex   : null,
        callbackOnExitRoom     : null,
        callbackOnDeletePlayer : null,
        callbackOnAddDummy     : null,
        callbackOnChangeDummy  : null,
        playerInfoArray        : playerInfoArray,
        enterTurnTime          : null,
        isReplay               : false,
    };
}

export async function createDataForCommonWarBasicSettingsPage(roomId: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>): Promise<WarSettings_PageDataTypes.WarBasicSettingsPageData> {
    const roomInfo = roomId == null ? null : await getRoomInfo(roomId);
    if (roomInfo == null) {
        return { dataArrayForListSettings : [] };
    }

    const settingsForCommon = Helpers_Misc.getExisted(roomInfo.getSettingsForCommon());
    const instanceWarRule   = Helpers_Misc.getExisted(settingsForCommon.getInstanceWarRule());
    const settingsForAtw    = Helpers_Misc.getExisted(roomInfo.getSettingsForAtw());
    const gameConfig        = (await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(settingsForCommon.getConfigVersion())));
    const normalMapId       = settingsForAtw.getNormalMapId();
    const warEventFullData  = (await NormalMap_Model_NormalMapModel.getRawData(normalMapId))?.getWarEventFullData();
    const bootTimerParams   = settingsForAtw.getBootTimerParams();
    const timerType         = bootTimerParams[0] as BootTimers_Constants.TimerTypeId;
    const openData          : WarSettings_PageDataTypes.WarBasicSettingsPageData = {
        dataArrayForListSettings : [
            {
                settingsType     : Wars_Constants.BasicSettingsTypeId.NormalMapId,
                currentValue     : normalMapId,
                instanceWarRule  : instanceWarRule,
                gameConfig       : gameConfig,
                warEventFullData : warEventFullData,
                callbackOnModify : null,
            },
            {
                settingsType     : Wars_Constants.BasicSettingsTypeId.WarRuleTitle,
                currentValue     : null,
                instanceWarRule  : instanceWarRule,
                gameConfig       : gameConfig,
                warEventFullData : warEventFullData,
                callbackOnModify : null,
            },
            {
                settingsType     : Wars_Constants.BasicSettingsTypeId.HasFog,
                currentValue     : null,
                instanceWarRule  : instanceWarRule,
                gameConfig       : gameConfig,
                warEventFullData : warEventFullData,
                callbackOnModify : null,
            },
            {
                settingsType     : Wars_Constants.BasicSettingsTypeId.Weather,
                currentValue     : null,
                instanceWarRule  : instanceWarRule,
                gameConfig       : gameConfig,
                warEventFullData : warEventFullData,
                callbackOnModify : null,
            },
            {
                settingsType     : Wars_Constants.BasicSettingsTypeId.TileTheme,
                currentValue     : null,
                instanceWarRule  : instanceWarRule,
                gameConfig       : gameConfig,
                warEventFullData : warEventFullData,
                callbackOnModify : null,
            },
            {
                settingsType     : Wars_Constants.BasicSettingsTypeId.WarEvent,
                currentValue     : null,
                instanceWarRule  : instanceWarRule,
                gameConfig       : gameConfig,
                warEventFullData : warEventFullData,
                callbackOnModify : null,
            },
            {
                settingsType     : Wars_Constants.BasicSettingsTypeId.TurnsAndWarOperationsLimit,
                currentValue     : `${settingsForCommon.getTurnsLimit()}, ${settingsForCommon.getWarOperationsLimit()}`,
                instanceWarRule  : instanceWarRule,
                gameConfig       : gameConfig,
                warEventFullData : warEventFullData,
                callbackOnModify : null,
            },
            {
                settingsType     : Wars_Constants.BasicSettingsTypeId.TimerType,
                currentValue     : timerType,
                instanceWarRule  : instanceWarRule,
                gameConfig       : gameConfig,
                warEventFullData : warEventFullData,
                callbackOnModify : null,
            },
        ],
    };
    if (timerType === BootTimers_Constants.TimerTypeId.Regular) {
        openData.dataArrayForListSettings.push({
            settingsType     : Wars_Constants.BasicSettingsTypeId.TimerRegularParam,
            currentValue     : bootTimerParams[1],
            instanceWarRule  : instanceWarRule,
            gameConfig       : gameConfig,
            warEventFullData : warEventFullData,
            callbackOnModify : null,
        });
    } else if (timerType === BootTimers_Constants.TimerTypeId.Incremental) {
        openData.dataArrayForListSettings.push(
            {
                settingsType     : Wars_Constants.BasicSettingsTypeId.TimerIncrementalParams,
                currentValue     : `${bootTimerParams[1]}, ${bootTimerParams[2]}, ${bootTimerParams[3] ?? 0}`,
                instanceWarRule  : instanceWarRule,
                gameConfig       : gameConfig,
                warEventFullData : warEventFullData,
                callbackOnModify : null,
            },
        );
    } else {
        throw Helpers_Misc.newError(`AtrModel.createDataForCommonWarBasicSettingsPage() invalid timerType: ${timerType}`, Utils_ClientErrorCode.ClientErrorCode.AtrModel_CreateDataForCommonWarBasicSettingsPage_00);
    }

    return openData;
}

export async function createDataForCommonWarAdvancedSettingsPage(roomId: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>): Promise<WarSettings_PageDataTypes.WarAdvancedSettingsPageData> {
    const roomInfo = roomId == null ? null : await getRoomInfo(roomId);
    if (roomInfo == null) {
        return null;
    }

    const settingsForCommon = Helpers_Misc.getExisted(roomInfo.getSettingsForCommon());
    const instanceWarRule   = Helpers_Misc.getExisted(settingsForCommon.getInstanceWarRule());
    return {
        canModify       : false,
        gcData          : await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(settingsForCommon.getConfigVersion())),
        instanceWarRule : instanceWarRule,
        gameModeId      : GameModes_Constants.ModeId.AutoTourney,
    };
}
