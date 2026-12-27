import {
    AppSessions_DomainReadModelRegistry,
    Wars_Constants,
    AuxiliaryTypes_CachedDataAccessor,
    AuxiliaryTypes_ReadResource,
    Helpers_Misc,
    Utils_ClientErrorCode,
    BootTimers_Constants,
    GameConfigs_Provider,
    GameModes_Utils,
    WarSettings_Utils_MpwWarSettings,
    WarRules_Utils_CommonData,
    NormalMap_Model_NormalMapModel,
    Users_Model,
    MultiPlayerWar_Model_MpwModel,
    Players_Constants,
    WatchWar_Model_WwProxy,
    Lobby_BadgeController,
    LocalData_Storage,
    Networks_Manager,
    type WarSettings_PageDataTypes,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../../internal.ts";
import type { MpwWatchIncomingInfo } from "../../proto/schema/CommonProto/MultiPlayerWar/MpwWatchIncomingInfo.ts";
import type { MpwWatchOutgoingInfo } from "../../proto/schema/CommonProto/MultiPlayerWar/MpwWatchOutgoingInfo.ts";
import type { S as MpwWatchContinueWarResponse } from "../../proto/schema/CommonProto/NetMessage/MsgMpwWatchContinueWar/S.ts";
import type { S as MpwWatchGetIncomingInfoResponse } from "../../proto/schema/CommonProto/NetMessage/MsgMpwWatchGetIncomingInfo/S.ts";
import type { S as MpwWatchGetOutgoingInfoResponse } from "../../proto/schema/CommonProto/NetMessage/MsgMpwWatchGetOutgoingInfo/S.ts";
import type { SerialWar } from "../../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

let _requestableWarIdArray  : number[] | null = null;
let _ongoingWarIdArray      : number[] | null = null;
let _requestedWarIdArray    : number[] | null = null;
let _watchedWarIdArray      : number[] | null = null;

function _clearLegacyWarIdArrays(): void {
    _requestableWarIdArray  = null;
    _ongoingWarIdArray      = null;
    _requestedWarIdArray    = null;
    _watchedWarIdArray      = null;
}

const _watchWarDataController = AuxiliaryTypes_ReadResource.createLayeredReadResource<number, SerialWar, number>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, SerialWar>({
        fetchData : async warId => Networks_Manager.mapRpcResult(
            await WatchWar_Model_WwProxy.reqWatchContinueWar(warId),
            data => data.getWar() ?? null,
        ),
    }),
    getVersion   : (warId: number) => MultiPlayerWar_Model_MpwModel.getWarTimestamp(warId),
    isLocalFresh : (localData, timestamp) => (localData.getModifiedTime() ?? 0) >= timestamp,
    readLocal    : (warId: number) => {
        const userId = Users_Model.getSelfUserId();
        return userId == null ? Promise.resolve(null) : LocalData_Storage.StoreMpwWatchWarData.getData(userId, warId);
    },
    writeLocal : async (warId: number, data) => {
        const userId = Users_Model.getSelfUserId();
        if (userId != null) {
            await LocalData_Storage.StoreMpwWatchWarData.setData(userId, warId, data);
        }
    },
    hydrateStaleLocal : false,
});

export const WatchWarDataResource: AuxiliaryTypes_ReadResource.ReadResource<number, SerialWar> = _watchWarDataController.resource;

AppSessions_DomainReadModelRegistry.register({
    id                    : "WatchWar_Model_WwModel.WatchWarDataResource",
    scope                 : "user",
    onNetworkDisconnected : () => _watchWarDataController.abortPending(),
    onUserLogout          : () => {
        _watchWarDataController.abortPending();
        _watchWarDataController.clearMemory();
        _clearLegacyWarIdArrays();
    },
    onResetForTest : () => {
        _watchWarDataController.abortPending();
        _watchWarDataController.clearMemory();
        _clearLegacyWarIdArrays();
    },
});

export function getWatchWarData(warId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialWar>> {
    return WatchWarDataResource.load(warId);
}
function setWatchWarData(warId: number, data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialWar>): Promise<void> {
    return Helpers_Misc.getExisted(_watchWarDataController.setDataAndPersist)(warId, data);
}

export function updateOnMsgMpwWatchContinueWar(data: MpwWatchContinueWarResponse): Promise<void> {
    return setWatchWarData(data.getWarId() ?? 0, data.getWar());
}

////////////////////////////////////////////////////////////////////////////////////////////////////
export function setRequestableWarIdArray(warIdArray: number[]): void {
    _requestableWarIdArray = warIdArray;
}
export function getRequestableWarIdArray(): number[] | null {
    return _requestableWarIdArray;
}

export function setOngoingWarIdArray(warIdArray: number[]): void {
    _ongoingWarIdArray = warIdArray;
}
export function getOngoingWarIdArray(): number[] | null {
    return _ongoingWarIdArray;
}

export function setRequestedWarIdArray(warIdArray: number[]): void {
    _requestedWarIdArray = warIdArray;
}
export function getRequestedWarIdArray(): number[] | null {
    return _requestedWarIdArray;
}

export function setWatchedWarIdArray(warIdArray: number[]): void {
    _watchedWarIdArray = warIdArray;
}
export function getWatchedWarIdArray(): number[] | null {
    return _watchedWarIdArray;
}

export async function checkIsRed(): Promise<boolean> {
    return (await Lobby_BadgeController.ensureHydrated()).hasWatchRequest;
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Functions for incoming info.
////////////////////////////////////////////////////////////////////////////////////////////////////
const _watchIncomingInfoController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, MpwWatchIncomingInfo>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, MpwWatchIncomingInfo>({
        maxBatchSize : 64,
        fetchBatch   : async (warIdArray: readonly number[]) => Networks_Manager.mapRpcResult(
            await WatchWar_Model_WwProxy.reqMpwWatchGetIncomingInfoArray(warIdArray),
            data => {
                const map = new Map<number, MpwWatchIncomingInfo>();
                for (const info of data.getInfoArray()) {
                    const warId = info.getWarId();
                    if (warId != null) {
                        map.set(warId, info);
                    }
                }
                return map;
            },
        ),
    }),
});

export const WatchIncomingInfoResource: AuxiliaryTypes_ReadResource.ReadResource<number, MpwWatchIncomingInfo> = _watchIncomingInfoController.resource;

AppSessions_DomainReadModelRegistry.registerReadResource(
    "WatchWar_Model_WwModel.WatchIncomingInfoResource",
    "user",
    _watchIncomingInfoController,
    { reconnectPolicy : "invalidate" },
);

export function getWatchIncomingInfo(warId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<MpwWatchIncomingInfo>> {
    return WatchIncomingInfoResource.load(warId);
}
function setWatchIncomingInfo(warId: number, data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<MpwWatchIncomingInfo>): void {
    _watchIncomingInfoController.setData(warId, data);
}

export function updateOnMsgMpwWatchGetIncomingInfo(data: MpwWatchGetIncomingInfoResponse): void {
    setWatchIncomingInfo(data.getWarId() ?? 0, data.getIncomingInfo());
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Functions for outgoing info.
////////////////////////////////////////////////////////////////////////////////////////////////////
const _watchOutgoingInfoController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, MpwWatchOutgoingInfo>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, MpwWatchOutgoingInfo>({
        maxBatchSize : 64,
        fetchBatch   : async (warIdArray: readonly number[]) => Networks_Manager.mapRpcResult(
            await WatchWar_Model_WwProxy.reqMpwWatchGetOutgoingInfoArray(warIdArray),
            data => {
                const map = new Map<number, MpwWatchOutgoingInfo>();
                for (const info of data.getInfoArray()) {
                    const warId = info.getWarId();
                    if (warId != null) {
                        map.set(warId, info);
                    }
                }
                return map;
            },
        ),
    }),
});

export const WatchOutgoingInfoResource: AuxiliaryTypes_ReadResource.ReadResource<number, MpwWatchOutgoingInfo> = _watchOutgoingInfoController.resource;

AppSessions_DomainReadModelRegistry.registerReadResource(
    "WatchWar_Model_WwModel.WatchOutgoingInfoResource",
    "user",
    _watchOutgoingInfoController,
    { reconnectPolicy : "invalidate" },
);

export function getWatchOutgoingInfo(warId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<MpwWatchOutgoingInfo>> {
    return WatchOutgoingInfoResource.load(warId);
}
function setWatchOutgoingInfo(warId: number, data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<MpwWatchOutgoingInfo>): void {
    _watchOutgoingInfoController.setData(warId, data);
}

export function updateOnMsgMpwWatchGetOutgoingInfo(data: MpwWatchGetOutgoingInfoResponse): void {
    setWatchOutgoingInfo(data.getWarId() ?? 0, data.getOutgoingInfo());
}

////////////////////////////////////////////////////////////////////////////////////////////////////
export async function createDataForCommonWarMapInfoPage(warId: number | null): Promise<WarSettings_PageDataTypes.WarMapInfoPageData> {
    if (warId == null) {
        return null;
    }

    const warSettings = await MultiPlayerWar_Model_MpwModel.getWarSettings(warId);
    if (warSettings == null) {
        return null;
    }

    const normalMapId = WarSettings_Utils_MpwWarSettings.getNormalMapIdForMpwWarSettings(warSettings);
    if (normalMapId != null) {
        return {
            mapInfo : {
                hasFog            : !!warSettings.getSettingsForCommon()?.getInstanceWarRule()?.getWarRuleCommonData()?.getHasFogByDefault(),
                mapRawData        : Helpers_Misc.getExisted(await NormalMap_Model_NormalMapModel.getRawData(normalMapId)),
                gameConfig        : await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(warSettings.getSettingsForCommon()?.getConfigVersion())),
                overridingPlayers : null,
            },
        };
    } else {
        return {
            warInfo : {
                warData            : Helpers_Misc.getExisted(warSettings.getSettingsForMfw()?.getInitialWarData()),
                showInitialWarData : false,
                overridingPlayers  : null,
            },
        };
    }
}

export async function createDataForCommonWarPlayerInfoPage(warId: number | null): Promise<WarSettings_PageDataTypes.WarPlayerInfoPageData> {
    if (warId == null) {
        return null;
    }

    const warSettings = await MultiPlayerWar_Model_MpwModel.getWarSettings(warId);
    if (warSettings == null) {
        return null;
    }

    const warProgressInfo = await MultiPlayerWar_Model_MpwModel.getWarProgressInfo(warId);
    if (warProgressInfo == null) {
        return null;
    }

    const settingsForCommon         = Helpers_Misc.getExisted(warSettings.getSettingsForCommon(), Utils_ClientErrorCode.ClientErrorCode.WwModel_CreateDataForCommonWarPlayerInfoPage_01);
    const instanceWarRule           = Helpers_Misc.getExisted(settingsForCommon.getInstanceWarRule(), Utils_ClientErrorCode.ClientErrorCode.WwModel_CreateDataForCommonWarPlayerInfoPage_02);
    const playerProgressInfoArray   = warProgressInfo.getPlayerInfoList();
    const playerStaticInfoArray     = warSettings.getPlayerInfoArray();
    const warRuleCommonData         = Helpers_Misc.getExisted(instanceWarRule.getWarRuleCommonData());
    const playersCountUnneutral     = WarRules_Utils_CommonData.getPlayersCountUnneutral(warRuleCommonData);
    const playerInfoArray           : AuxiliaryTypes_AuxiliaryTypes.PlayerInfo[] = [];
    for (let playerIndex = Players_Constants.PlayerIndex.First; playerIndex <= playersCountUnneutral; ++playerIndex) {
        const playerStaticInfo      = Helpers_Misc.getExisted(playerStaticInfoArray.find(v => v.getPlayerIndex() === playerIndex));
        const playerProgressInfo    = Helpers_Misc.getExisted(playerProgressInfoArray.find(v => v.getPlayerIndex() === playerIndex), Utils_ClientErrorCode.ClientErrorCode.WwModel_CreateDataForCommonWarPlayerInfoPage_04);
        const userId                = playerStaticInfo.getUserId();
        playerInfoArray.push({
            playerIndex       : playerIndex,
            teamIndex         : WarRules_Utils_CommonData.getPlayerRule(warRuleCommonData, playerIndex).getTeamIndex(),
            isAi              : userId == null,
            userId            : userId ?? null,
            coId              : playerStaticInfo.getCoId() ?? null,
            unitAndTileSkinId : playerStaticInfo.getUnitAndTileSkinId() ?? null,
            isReady           : null,
            isInTurn          : warProgressInfo.getPlayerIndexInTurn() === playerIndex,
            isDefeat          : !playerProgressInfo.getIsAlive(),
            restTimeToBoot    : playerProgressInfo.getRestTimeToBoot() ?? null,
        });
    }

    return {
        gameConfig             : await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(settingsForCommon.getConfigVersion())),
        playersCountUnneutral  : playersCountUnneutral,
        roomOwnerPlayerIndex   : null,
        callbackOnExitRoom     : null,
        callbackOnDeletePlayer : null,
        callbackOnAddDummy     : null,
        callbackOnChangeDummy  : null,
        playerInfoArray        : playerInfoArray,
        enterTurnTime          : warProgressInfo.getEnterTurnTime() ?? null,
        isReplay               : false,
    };
}

export async function createDataForCommonWarBasicSettingsPage(warId: number | null): Promise<WarSettings_PageDataTypes.WarBasicSettingsPageData> {
    if (warId == null) {
        return null;
    }

    const warSettings = await MultiPlayerWar_Model_MpwModel.getWarSettings(warId);
    if (warSettings == null) {
        return null;
    }

    const settingsForCommon = Helpers_Misc.getExisted(warSettings.getSettingsForCommon(), Utils_ClientErrorCode.ClientErrorCode.WwModel_CreateDataForCommonWarBasicSettingsPage_01);
    const instanceWarRule   = Helpers_Misc.getExisted(settingsForCommon.getInstanceWarRule(), Utils_ClientErrorCode.ClientErrorCode.WwModel_CreateDataForCommonWarBasicSettingsPage_02);
    const gameConfig        = (await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(settingsForCommon.getConfigVersion())));
    const settingsForMcw    = warSettings.getSettingsForMcw();
    const settingsForMfw    = warSettings.getSettingsForMfw();
    const settingsForCcw    = warSettings.getSettingsForCcw();
    const bootTimerParams   = settingsForMcw?.getBootTimerParams()
        ?? settingsForMfw?.getBootTimerParams()
        ?? settingsForCcw?.getBootTimerParams()
        ?? warSettings.getSettingsForMrw()?.getBootTimerParams()
        ?? warSettings.getSettingsForMmw()?.getBootTimerParams()
        ?? BootTimers_Constants.DefaultParams.concat();
    const timerType         = bootTimerParams[0] as BootTimers_Constants.TimerTypeId;
    const normalMapId       = WarSettings_Utils_MpwWarSettings.getNormalMapIdForMpwWarSettings(warSettings);
    const warEventFullData  = instanceWarRule.getWarEventFullData() ?? null;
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
                settingsType     : Wars_Constants.BasicSettingsTypeId.WarName,
                currentValue     : settingsForMcw?.getWarName() ?? settingsForMfw?.getWarName() ?? settingsForCcw?.getWarName() ?? `----`,
                instanceWarRule  : instanceWarRule,
                gameConfig       : gameConfig,
                warEventFullData : warEventFullData,
                callbackOnModify : null,
            },
            {
                settingsType     : Wars_Constants.BasicSettingsTypeId.WarComment,
                currentValue     : settingsForMcw?.getWarComment() ?? settingsForMfw?.getWarComment() ?? settingsForCcw?.getWarComment() ?? `----`,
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
        throw Helpers_Misc.newError(`Invalid timerType.`, Utils_ClientErrorCode.ClientErrorCode.WwModel_CreateDataForCommonWarBasicSettingsPage_04);
    }

    return openData;
}

export async function createDataForCommonWarAdvancedSettingsPage(warId: number | null): Promise<WarSettings_PageDataTypes.WarAdvancedSettingsPageData> {
    const warSettings = warId == null ? null : await MultiPlayerWar_Model_MpwModel.getWarSettings(warId);
    if (warSettings == null) {
        return null;
    }

    const settingsForCommon = Helpers_Misc.getExisted(warSettings.getSettingsForCommon(), Utils_ClientErrorCode.ClientErrorCode.WwModel_CreateDataForCommonWarAdvancedSettingsPage_01);
    return {
        canModify       : false,
        gcData          : await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(settingsForCommon.getConfigVersion(), Utils_ClientErrorCode.ClientErrorCode.WwModel_CreateDataForCommonWarAdvancedSettingsPage_02)),
        instanceWarRule : Helpers_Misc.getExisted(settingsForCommon.getInstanceWarRule(), Utils_ClientErrorCode.ClientErrorCode.WwModel_CreateDataForCommonWarAdvancedSettingsPage_03),
        gameModeId      : Helpers_Misc.getExisted(GameModes_Utils.getGameModeIdByMpwWarSettings(warSettings)),
    };
}
