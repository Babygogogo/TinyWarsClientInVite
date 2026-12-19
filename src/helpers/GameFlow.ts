import {
    AutoTourneys_Mains_Gateway,
    AutoTourneys_Rooms_Gateway,
    type AuxiliaryTypes_AuxiliaryTypes,
    type BaseWar_Model_War,
    BaseWar_View_BwWarHudCoordinator,
    Broadcasts_Gateway,
    Campaigns_Mains_Gateway,
    Campaigns_Managements_Gateway,
    ChangeLogs_Gateway,
    Chat_Constants,
    Chat_Gateway,
    Common_Model_CommonModel,
    Common_Model_CommonProxy,
    CoopCustomRoom_Model_CcrProxy,
    type Egret_Egret,
    GameConfigs_Gateway,
    GameConfigs_Provider,
    GamePanels_Dict,
    GamePanels_Manager,
    type GamePanels_Types,
    type Geometries_Constants,
    Gm_Model_GmProxy,
    HalfwayReplayWar_Model_HrwModel,
    Helpers_Compatibility,
    Helpers_GameFlow,
    Helpers_Misc,
    Keyboard_KbManager,
    Lang_CommonText,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Leaderboard_Model_LeaderboardProxy,
    LocalData_DeprecatedStorage,
    LocalData_Storage,
    Mail_Model_MailProxy,
    MapEditor_Models_MeMfwModel,
    MapEditor_Models_MeModel,
    MapEditor_Models_MeProxy,
    MapEditor_Models_MeSimModel,
    MapEditor_Models_MeWar,
    Maps_Constants,
    MultiCustomRoom_Model_McrProxy,
    MultiFreeRoom_Model_MfrProxy,
    MultiFreeRoom_Model_MfrRoomCreator,
    MultiMatchRoom_Model_MmrProxy,
    MultiPlayerWar_Model_MpwModel,
    MultiPlayerWar_Model_MpwProxy,
    MultiRankRoom_Model_MrrProxy,
    Networks_Manager,
    Networks_MessageCodes,
    NormalMap_Model_NormalMapModel,
    NormalMap_Model_NormalMapProxy,
    Notifications_Dispatcher,
    type Notifications_Mapping,
    type Notifications_Types,
    ReplayWar_Model_RwModel,
    ReplayWar_Model_RwProxy,
    type ReplayWar_Types,
    ResManager,
    RogueLike_Constants,
    RogueLike_Mains_Gateway,
    RogueLike_Mains_Provider,
    RogueLike_Managements_Gateway,
    RogueLike_Utils,
    SinglePlayerMode_Model_SpmModel,
    SinglePlayerMode_Model_SpmProxy,
    SinglePlayerWars_ProviderForDualWars,
    SinglePlayerWars_ProviderForUnifiedWar,
    Sounds_SoundPlayer,
    Stages_EgretHost,
    Stages_StageManager,
    TestWar_Model_TwWar,
    Timer_TimerModel,
    Timer_TimerProxy,
    Ui_Utils_UiSizerHelpers,
    UiBridges_AppUiBridge,
    UiBridges_LegacyUiBridgeAdapter,
    Users_Constants,
    Users_Model,
    Users_Proxy,
    Utils_ClientErrorCode,
    Utils_ServerErrorCode,
    WarOperations_AutoWarOpManager,
    Wars_Constants,
    WarTypes_Constants,
    WatchWar_Model_WwProxy,
} from "../internal.ts";

import type { MapRawData } from "../proto/schema/CommonProto/Map/MapRawData.ts";
import { SpmWarSaveSlotExtraData } from "../proto/schema/CommonProto/SinglePlayerMode/SpmWarSaveSlotExtraData.ts";
import type { GridMarkData } from "../proto/schema/CommonProto/Structure/GridMarkData.ts";
import type { SerialWar } from "../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

const _NET_EVENTS: Networks_Manager.MsgListener[] = [
    { msgCode : Networks_MessageCodes.MessageCodes.MsgCommonServerDisconnect, callback : _onMsgCommonServerDisconnect },
];
const _NOTIFY_EVENTS: Notifications_Types.Listener[] = [
    { type : "NetworkConnected",                callback : _onNotifyNetworkConnected },
    { type : "MsgUserLogin",                    callback : _onMsgUserLogin },
    { type : "MsgUserLoginFailed",              callback : _onMsgUserLoginFailed },
    { type : "MsgUserSilentLogin",              callback : _onMsgUserSilentLogin },
    { type : "MsgUserSilentLoginFailed",        callback : _onMsgUserSilentLoginFailed },
    { type : "MsgUserLogout",                   callback : _onMsgUserLogout },
    { type : "MsgCommonLatestConfigVersion",    callback : _onMsgCommonLatestConfigVersion },
];

let _hasOnceWentToLobby = false;

export function startGame(stage: Egret_Egret.Stage): void {
    Networks_Manager.checkAndOverrideGameVersion();

    doStartGame(stage);
}

async function doStartGame(stage: Egret_Egret.Stage): Promise<void> {
    await initLangCommonText();
    initListenerForWindowOnError();

    UiBridges_LegacyUiBridgeAdapter.install();
    BaseWar_View_BwWarHudCoordinator.init();
    Keyboard_KbManager.init();
    Helpers_Compatibility.init();
    Networks_Manager.addListeners(_NET_EVENTS);
    Notifications_Dispatcher.addEventListeners(_NOTIFY_EVENTS, Helpers_GameFlow);
    Ui_Utils_UiSizerHelpers.init();

    Stages_EgretHost.initWebPlayer();
    Stages_StageManager.init(stage);
    await Promise.all([
        LocalData_Storage.init(),
        LocalData_DeprecatedStorage.init(),
        ResManager.init(),
    ]);
    Stages_StageManager.setStageScale(LocalData_Storage.getStageScale());
    try {
        window.TW_APK_INJECT?.setScreenOrientation(LocalData_Storage.getScreenOrientation());
    } catch {
        // nothing to do
    }

    Lang_Utils.init();
    GameConfigs_Gateway.init();
    GameConfigs_Provider.init();
    Networks_Manager.setFeedbackHandler({
        onSendWhileDisconnected : () => UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0014)),
        onConnected             : () => UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0007)),
        onReconnecting          : () => UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0008)),
        onServerError           : errorCode => UiBridges_AppUiBridge.showToast(Lang_Utils.getErrorText(errorCode)),
    });
    Networks_Manager.init();
    MultiPlayerWar_Model_MpwProxy.init();
    MultiPlayerWar_Model_MpwModel.init();
    Timer_TimerProxy.init();
    Timer_TimerModel.init();
    Users_Proxy.init();
    Users_Model.init();
    NormalMap_Model_NormalMapProxy.init();
    NormalMap_Model_NormalMapModel.init();
    MultiCustomRoom_Model_McrProxy.init();
    MultiRankRoom_Model_MrrProxy.init();
    MultiMatchRoom_Model_MmrProxy.init();
    MultiFreeRoom_Model_MfrProxy.init();
    CoopCustomRoom_Model_CcrProxy.init();
    WatchWar_Model_WwProxy.init();
    ReplayWar_Model_RwProxy.init();
    ReplayWar_Model_RwModel.init();
    HalfwayReplayWar_Model_HrwModel.init();
    SinglePlayerMode_Model_SpmProxy.init();
    SinglePlayerMode_Model_SpmModel.init();
    SinglePlayerWars_ProviderForUnifiedWar.init();
    SinglePlayerWars_ProviderForDualWars.init();
    MapEditor_Models_MeProxy.init();
    MapEditor_Models_MeModel.init();
    Chat_Gateway.init();
    Common_Model_CommonProxy.init();
    Common_Model_CommonModel.init();
    Broadcasts_Gateway.init();
    ChangeLogs_Gateway.init();
    Mail_Model_MailProxy.init();
    Leaderboard_Model_LeaderboardProxy.init();
    AutoTourneys_Mains_Gateway.init();
    AutoTourneys_Rooms_Gateway.init();
    Campaigns_Mains_Gateway.init();
    Campaigns_Managements_Gateway.init();
    RogueLike_Mains_Gateway.init();
    RogueLike_Mains_Provider.init();
    RogueLike_Managements_Gateway.init();
    Gm_Model_GmProxy.init();

    _removeLoadingDom();
    gotoLogin();

    await ResManager.loadMainRes();
    if (_checkCanFirstGoToLobby()) {
        gotoLobby();
    }
}

export function gotoLogin(): void {
    MultiPlayerWar_Model_MpwModel.unloadWar();
    ReplayWar_Model_RwModel.unloadWar();
    HalfwayReplayWar_Model_HrwModel.unloadWar();
    SinglePlayerWars_ProviderForUnifiedWar.unloadWar();
    SinglePlayerWars_ProviderForDualWars.unloadWar();
    MapEditor_Models_MeModel.unloadWar();

    GamePanels_Manager.closeAllPanelsExcept([
        GamePanels_Dict.getDict().UserLoginBackgroundPanel,
        GamePanels_Dict.getDict().UserLoginPanel,
        GamePanels_Dict.getDict().BroadcastPanel,
    ]);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserLoginBackgroundPanel, void 0);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserLoginPanel, void 0);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BroadcastPanel, void 0);

    Sounds_SoundPlayer.playBgm(Users_Model.getSelfSettingsBgmCodeForLobby());
}
export function gotoLobby(): void {
    _hasOnceWentToLobby = true;

    MultiPlayerWar_Model_MpwModel.unloadWar();
    ReplayWar_Model_RwModel.unloadWar();
    HalfwayReplayWar_Model_HrwModel.unloadWar();
    SinglePlayerWars_ProviderForUnifiedWar.unloadWar();
    SinglePlayerWars_ProviderForDualWars.unloadWar();
    MapEditor_Models_MeModel.unloadWar();
    GamePanels_Manager.closeAllPanelsExcept([
        GamePanels_Dict.getDict().BroadcastPanel,
        GamePanels_Dict.getDict().LobbyBackgroundPanel,
        GamePanels_Dict.getDict().LobbyBottomPanel,
        GamePanels_Dict.getDict().LobbyTopPanel,
        GamePanels_Dict.getDict().LobbyTopRightPanel,
        GamePanels_Dict.getDict().LobbyPanel,
    ]);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BroadcastPanel, void 0);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().LobbyBackgroundPanel, void 0);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().LobbyBottomPanel, void 0);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().LobbyTopPanel, void 0);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().LobbyTopRightPanel, void 0);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().LobbyPanel, void 0);

    Sounds_SoundPlayer.playBgm(Users_Model.getSelfSettingsBgmCodeForLobby());
}

export async function gotoMultiPlayerWar(data: SerialWar): Promise<void> {
    const war = await MultiPlayerWar_Model_MpwModel.loadWar(data);
    ReplayWar_Model_RwModel.unloadWar();
    HalfwayReplayWar_Model_HrwModel.unloadWar();
    SinglePlayerWars_ProviderForUnifiedWar.unloadWar();
    SinglePlayerWars_ProviderForDualWars.unloadWar();
    MapEditor_Models_MeModel.unloadWar();

    GamePanels_Manager.closeAllPanelsExcept([
        GamePanels_Dict.getDict().BwBackgroundPanel,
        GamePanels_Dict.getDict().BroadcastPanel,
    ]);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwBackgroundPanel, void 0);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MpwTopPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MpwSidePanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwWarPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().ActionPlannerPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwTileBriefPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwUnitBriefPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BroadcastPanel, void 0);

    Sounds_SoundPlayer.playCoBgmWithWar({
        war                            : war,
        force                          : true,
        coBgmCodeArrayFromUserSettings : Users_Model.getSelfSettingsCoBgmCodeArray(war.getPlayerInTurn().getCoCategoryId()),
    });
}
export async function gotoReplayWar(warData: SerialWar, replayId: number): Promise<void> {
    const war = await ReplayWar_Model_RwModel.loadWar(warData, replayId);
    HalfwayReplayWar_Model_HrwModel.unloadWar();
    MultiPlayerWar_Model_MpwModel.unloadWar();
    SinglePlayerWars_ProviderForUnifiedWar.unloadWar();
    SinglePlayerWars_ProviderForDualWars.unloadWar();
    MapEditor_Models_MeModel.unloadWar();

    GamePanels_Manager.closeAllPanelsExcept([
        GamePanels_Dict.getDict().BwBackgroundPanel,
        GamePanels_Dict.getDict().BroadcastPanel,
    ]);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwBackgroundPanel, void 0);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RwTopPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwWarPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().ActionPlannerPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwTileBriefPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwUnitBriefPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BroadcastPanel, void 0);

    Sounds_SoundPlayer.playCoBgmWithWar({
        war                            : war,
        force                          : true,
        coBgmCodeArrayFromUserSettings : Users_Model.getSelfSettingsCoBgmCodeArray(war.getPlayerInTurn().getCoCategoryId()),
    });
}
export async function gotoHalfwayReplayWar(warData: SerialWar): Promise<void> {
    const war = await HalfwayReplayWar_Model_HrwModel.loadWar(warData);
    ReplayWar_Model_RwModel.unloadWar();
    MultiPlayerWar_Model_MpwModel.unloadWar();
    SinglePlayerWars_ProviderForUnifiedWar.unloadWar();
    SinglePlayerWars_ProviderForDualWars.unloadWar();
    MapEditor_Models_MeModel.unloadWar();

    GamePanels_Manager.closeAllPanelsExcept([
        GamePanels_Dict.getDict().BwBackgroundPanel,
        GamePanels_Dict.getDict().BroadcastPanel,
    ]);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwBackgroundPanel, void 0);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().HrwTopPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwWarPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().ActionPlannerPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwTileBriefPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwUnitBriefPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BroadcastPanel, void 0);

    Sounds_SoundPlayer.playCoBgmWithWar({
        war                            : war,
        force                          : true,
        coBgmCodeArrayFromUserSettings : Users_Model.getSelfSettingsCoBgmCodeArray(war.getPlayerInTurn().getCoCategoryId()),
    });
}
export async function gotoSinglePlayerWar({ warData, slotIndex, slotExtraData, overridingBgmCode, initialBoardViewTransformId }: {
    slotIndex                       : number | null;
    slotExtraData                   : SpmWarSaveSlotExtraData | null;
    warData                         : SerialWar;
    overridingBgmCode?              : number | null;
    initialBoardViewTransformId?    : Geometries_Constants.BoardViewTransformId | null;
}): Promise<void> {
    SinglePlayerWars_ProviderForDualWars.unloadWar();
    SinglePlayerWars_ProviderForUnifiedWar.unloadWar();
    const war = (warData.getSettingsForSrw() || warData.getSettingsForCaw() || warData.getSettingsForRlw())
        ? await SinglePlayerWars_ProviderForDualWars.loadWar({
            warData                     : warData,
            slotIndex                   : slotIndex,
            slotExtraData               : slotExtraData,
            initialBoardViewTransformId : initialBoardViewTransformId,
        })
        : await SinglePlayerWars_ProviderForUnifiedWar.loadWar({
            warData                     : warData,
            slotIndex                   : slotIndex,
            slotExtraData               : slotExtraData,
            initialBoardViewTransformId : initialBoardViewTransformId,
        });
    war.setOverridingBgmCode(overridingBgmCode ?? null);

    MultiPlayerWar_Model_MpwModel.unloadWar();
    ReplayWar_Model_RwModel.unloadWar();
    HalfwayReplayWar_Model_HrwModel.unloadWar();
    MapEditor_Models_MeModel.unloadWar();

    GamePanels_Manager.closeAllPanelsExcept([
        GamePanels_Dict.getDict().BwBackgroundPanel,
        GamePanels_Dict.getDict().BroadcastPanel,
    ]);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwBackgroundPanel, void 0);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().SpwTopPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().SpwSidePanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwWarPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().ActionPlannerPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwTileBriefPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwUnitBriefPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BroadcastPanel, void 0);

    Sounds_SoundPlayer.playCoBgmWithWar({
        war                            : war,
        force                          : true,
        coBgmCodeArrayFromUserSettings : Users_Model.getSelfSettingsCoBgmCodeArray(war.getPlayerInTurn().getCoCategoryId()),
    });

    await WarOperations_AutoWarOpManager.generateAndRunAutoOps(war);
}
export async function gotoMapEditorWar({ mapRawData, slotIndex, isReview, srcNormalMapIdForAddEvent, gridMarkData }: {
    mapRawData                  : AuxiliaryTypes_AuxiliaryTypes.Undefinable<MapRawData>;
    slotIndex                   : number;
    isReview                    : boolean;
    srcNormalMapIdForAddEvent   : number | null;
    gridMarkData                : AuxiliaryTypes_AuxiliaryTypes.Undefinable<GridMarkData>;
 }): Promise<void> {
    const war = await MapEditor_Models_MeModel.loadWar({
        mapRawData                : mapRawData,
        slotIndex                 : slotIndex,
        isReview                  : isReview,
        srcNormalMapIdForAddEvent : srcNormalMapIdForAddEvent,
        gridMarkData              : gridMarkData,
    });
    MultiPlayerWar_Model_MpwModel.unloadWar();
    SinglePlayerWars_ProviderForUnifiedWar.unloadWar();
    SinglePlayerWars_ProviderForDualWars.unloadWar();
    ReplayWar_Model_RwModel.unloadWar();
    HalfwayReplayWar_Model_HrwModel.unloadWar();

    GamePanels_Manager.closeAllPanelsExcept([
        GamePanels_Dict.getDict().BwBackgroundPanel,
        GamePanels_Dict.getDict().BroadcastPanel,
    ]);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwBackgroundPanel, void 0);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MeTopPanel, void 0);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwWarPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().ActionPlannerPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwTileBriefPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BwUnitBriefPanel, { war : war });
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BroadcastPanel, void 0);

    Sounds_SoundPlayer.playBgm(Users_Model.getSelfSettingsBgmCodeForMapEditor());
}

export function gotoMyWarListPanel(warType: WarTypes_Constants.WarTypeId): void {
    if ((warType === WarTypes_Constants.WarTypeId.AtwFog) || (warType === WarTypes_Constants.WarTypeId.AtwStd)    ||
        (warType === WarTypes_Constants.WarTypeId.CcwFog) || (warType === WarTypes_Constants.WarTypeId.CcwStd)    ||
        (warType === WarTypes_Constants.WarTypeId.McwFog) || (warType === WarTypes_Constants.WarTypeId.McwStd)    ||
        (warType === WarTypes_Constants.WarTypeId.MfwFog) || (warType === WarTypes_Constants.WarTypeId.MfwStd)    ||
        (warType === WarTypes_Constants.WarTypeId.MmwFog) || (warType === WarTypes_Constants.WarTypeId.MmwStd)    ||
        (warType === WarTypes_Constants.WarTypeId.MrwFog) || (warType === WarTypes_Constants.WarTypeId.MrwStd)
    ) {
        _gotoMpwMyWarListPanel();
    } else if (
        (warType === WarTypes_Constants.WarTypeId.ScwFog)  || (warType === WarTypes_Constants.WarTypeId.ScwStd)   ||
        (warType === WarTypes_Constants.WarTypeId.SfwFog)  || (warType === WarTypes_Constants.WarTypeId.SfwStd)   ||
        (warType === WarTypes_Constants.WarTypeId.SrwFog)  || (warType === WarTypes_Constants.WarTypeId.SrwStd)   ||
        (warType === WarTypes_Constants.WarTypeId.CampFog) || (warType === WarTypes_Constants.WarTypeId.CampStd)
    ) {
        _gotoSpmWarListPanel();
    } else if ((warType === WarTypes_Constants.WarTypeId.RlwFog) || (warType === WarTypes_Constants.WarTypeId.RlwStd)) {
        gotoRlwCampPanel();
    } else if (warType === WarTypes_Constants.WarTypeId.Me) {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleMapEditorSlotPanel, {
            currentSlotIndex     : 0,
            needConfirmOverwrite : false,
            needNonEmptySlot     : false,
            allowPlay            : true,
            getHelpText          : null,
            callback             : async slotIndex => {
                const mapEditorData             = await MapEditor_Models_MeModel.getMapEditorData(slotIndex);
                const reviewStatus              = mapEditorData?.reviewStatus;
                const srcNormalMapIdForAddEvent = mapEditorData?.srcNormalMapIdForAddEvent ?? null;
                if (reviewStatus === Maps_Constants.ReviewStatus.Rejected) {
                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonAlertPanel, {
                        getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0305),
                        getContent : () => mapEditorData?.reviewComment || Lang_Utils.getText(Lang_TextType.TextType.None),
                        callback   : () => {
                            gotoMapEditorWar({
                                mapRawData                : Helpers_Misc.getExisted(mapEditorData?.mapRawData),
                                slotIndex                 : slotIndex,
                                isReview                  : false,
                                srcNormalMapIdForAddEvent : srcNormalMapIdForAddEvent,
                                gridMarkData              : mapEditorData?.gridMarkData,
                            });
                        },
                    });
                } else if (reviewStatus === Maps_Constants.ReviewStatus.Accepted) {
                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonAlertPanel, {
                        getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0326),
                        getContent : () => mapEditorData?.reviewComment || Lang_Utils.getText(Lang_TextType.TextType.None),
                        callback   : () => {
                            gotoMapEditorWar({
                                mapRawData                : Helpers_Misc.getExisted(mapEditorData?.mapRawData),
                                slotIndex                 : slotIndex,
                                isReview                  : false,
                                srcNormalMapIdForAddEvent : srcNormalMapIdForAddEvent,
                                gridMarkData              : mapEditorData?.gridMarkData,
                            });
                        },
                    });
                } else {
                    if (srcNormalMapIdForAddEvent == null) {
                        gotoMapEditorWar({
                            mapRawData                : mapEditorData?.mapRawData,
                            slotIndex                 : slotIndex,
                            isReview                  : false,
                            srcNormalMapIdForAddEvent : srcNormalMapIdForAddEvent,
                            gridMarkData              : mapEditorData?.gridMarkData,
                        });
                    } else {
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.R0015),
                            callback   : () => {
                                gotoMapEditorWar({
                                    mapRawData                : mapEditorData?.mapRawData,
                                    slotIndex                 : slotIndex,
                                    isReview                  : false,
                                    srcNormalMapIdForAddEvent : srcNormalMapIdForAddEvent,
                                    gridMarkData              : mapEditorData?.gridMarkData,
                                });
                            },
                        });
                    }
                }
            },
        });
    } else {
        throw Helpers_Misc.newError(`gotoMyWarListPanel() invalid warType: ${warType}.`, Utils_ClientErrorCode.ClientErrorCode.FlowManager_GotoMyWarListPanel_00);
    }
}
export function gotoRwReplayListPanel(openData?: ReplayWar_Types.ReplayListOpenData): void {
    unloadAllWarsAndOpenCommonPanels();
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RwReplayListPanel, openData ?? {
        filter               : null,
        usePreviousFilter    : true,
        usePreviousPageIndex : true,
    });
}
export function gotoWatchWarListPanel(): void {
    unloadAllWarsAndOpenCommonPanels();
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WwOngoingWarsPanel, void 0);
}

export function gotoMcrRoomInfoPanel(roomId: number): void {
    unloadAllWarsAndOpenCommonPanels();
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().McrRoomInfoPanel, { roomId : roomId });
}
export function gotoCcrRoomInfoPanel(roomId: number): void {
    unloadAllWarsAndOpenCommonPanels();
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CcrRoomInfoPanel, { roomId : roomId });
}
export function gotoMfrRoomInfoPanel(roomId: number): void {
    unloadAllWarsAndOpenCommonPanels();
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MfrRoomInfoPanel, { roomId : roomId });
}

export async function gotoMfrCreateSettingsPanel(warData: SerialWar): Promise<void> {
    MultiPlayerWar_Model_MpwModel.unloadWar();
    ReplayWar_Model_RwModel.unloadWar();
    HalfwayReplayWar_Model_HrwModel.unloadWar();
    SinglePlayerWars_ProviderForUnifiedWar.unloadWar();
    SinglePlayerWars_ProviderForDualWars.unloadWar();
    MapEditor_Models_MeModel.unloadWar();

    GamePanels_Manager.closeAllPanelsExcept([
        GamePanels_Dict.getDict().BroadcastPanel,
        GamePanels_Dict.getDict().LobbyTopRightPanel,
        GamePanels_Dict.getDict().LobbyBackgroundPanel,
    ]);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BroadcastPanel, void 0);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().LobbyTopRightPanel, void 0);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().LobbyBackgroundPanel, void 0);

    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MfrCreateSettingsPanel, {
        roomCreator : new MultiFreeRoom_Model_MfrRoomCreator.MfrRoomCreator(
            await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(warData.getSettingsForCommon()?.getConfigVersion())),
            warData,
        ),
    });

    Sounds_SoundPlayer.playBgm(Users_Model.getSelfSettingsBgmCodeForLobby());
}

export function gotoSrrCreateMapListPanel(): void {
    unloadAllWarsAndOpenCommonPanels();
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().SrrCreateMapListPanel, {
        mapFilter            : null,
        mapSorter            : null,
        usePreviousFilter    : true,
        usePreviousPageIndex : true,
    });
}

export function gotoCampaignCreateMapsPanel(campaignId: number): void {
    unloadAllWarsAndOpenCommonPanels();
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CampaignCreateMapsPanel, {
        campaignId : campaignId,
    });
}

export function gotoRlwCampaignListPanel(): void {
    unloadAllWarsAndOpenCommonPanels([GamePanels_Dict.getDict().RlwCampaignListPanel]);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwCampaignListPanel, void 0);
}

export function gotoRlwCampPanel(): void {
    unloadAllWarsAndOpenCommonPanels([GamePanels_Dict.getDict().RlwCampPanel]);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwCampPanel, void 0);
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Callbacks.
////////////////////////////////////////////////////////////////////////////////////////////////////
function _onNotifyNetworkConnected(): void {
    if ((_hasOnceWentToLobby) && (!Users_Model.getIsLoggedIn())) {
        const account = Users_Model.getSelfAccount();
        if ((account != null) && (account.length > 0)) {
            const password = Users_Model.getSelfPassword()
                ?? (LocalData_Storage.getAccount() === account ? (LocalData_Storage.getPassword() || null) : null);
            if ((password != null) && (password.length > 0)) {
                Users_Model.setSelfPassword(password);
                Users_Proxy.reqLogin(account, password, true);
                return;
            }
        } else {
            const silentToken = Users_Model.getSelfSilentLoginToken();
            if (silentToken != null) {
                Users_Proxy.reqUserSilentLogin(silentToken, true);
                return;
            }
        }

        _resetToLogin();
    }
}

function _onMsgCommonServerDisconnect(): void {
    // _hasOnceWentToLobby = false;
    // UserModel.clearLoginInfo();
    // gotoLogin();

    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonAlertPanel, {
        getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0025),
        getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0020),
    });
}

function _onMsgUserLogin(): void {
    if (_checkCanFirstGoToLobby()) {
        gotoLobby();
    } else {
        const mcwWar = MultiPlayerWar_Model_MpwModel.getWar();
        if (mcwWar) {
            MultiPlayerWar_Model_MpwProxy.reqMpwCommonSyncWar(mcwWar, Wars_Constants.SyncRequestTypeId.ReconnectionRequest);
        }
        void RogueLike_Mains_Provider.recoverOnReconnect();
    }
}
function _onMsgUserSilentLogin(): void {
    _onMsgUserLogin();
}
function _onMsgUserLoginFailed(data: Notifications_Mapping.Mapping["MsgUserLoginFailed"]): void {
    if ((_hasOnceWentToLobby) && (!Users_Model.getIsLoggedIn())) {
        const errorCode = data?.msg.getErrorCode();
        if (errorCode !== Utils_ServerErrorCode.ServerErrorCode.ExeUserLogin_DoExecute_0004) {
            _resetToLogin();
        }
    }
}
function _onMsgUserSilentLoginFailed(data: Notifications_Mapping.Mapping["MsgUserSilentLoginFailed"]): void {
    if ((_hasOnceWentToLobby) && (!Users_Model.getIsLoggedIn())) {
        const errorCode = data?.msg.getErrorCode();
        if (errorCode !== Utils_ServerErrorCode.ServerErrorCode.ExeUserSilentLogin_0000) {
            _resetToLogin();
        }
    }
}

function _onMsgUserLogout(): void {
    _resetToLogin();
}
function _resetToLogin(): void {
    _hasOnceWentToLobby = false;
    Users_Model.updateOnMsgUserLogout();
    RogueLike_Mains_Provider.resetUserSaveCache();
    gotoLogin();
}

function _onMsgCommonLatestConfigVersion(): void {
    if (_checkCanFirstGoToLobby()) {
        gotoLobby();
    }
}

////////////////////////////////////////////////////////////////////////////////////////////////////
// Other private functions.
////////////////////////////////////////////////////////////////////////////////////////////////////
function _checkCanFirstGoToLobby(): boolean {
    return (!_hasOnceWentToLobby)
        && (Users_Model.getIsLoggedIn())
        && (ResManager.checkIsLoadedMainResource());
}

function _removeLoadingDom(): void {
    const document = window.document;
    if (document) {
        const outLoadingLayer = document.getElementById("outLoadingLayer");
        if (outLoadingLayer) {
            document.body.removeChild(outLoadingLayer);
        }
    }
}

export function unloadAllWarsAndOpenCommonPanels(extraPanelExceptions: GamePanels_Types.PanelConfig<unknown>[] = []): void {
    MultiPlayerWar_Model_MpwModel.unloadWar();
    ReplayWar_Model_RwModel.unloadWar();
    HalfwayReplayWar_Model_HrwModel.unloadWar();
    SinglePlayerWars_ProviderForUnifiedWar.unloadWar();
    SinglePlayerWars_ProviderForDualWars.unloadWar();
    MapEditor_Models_MeModel.unloadWar();

    GamePanels_Manager.closeAllPanelsExcept([
        GamePanels_Dict.getDict().BroadcastPanel,
        GamePanels_Dict.getDict().LobbyBackgroundPanel,
        GamePanels_Dict.getDict().LobbyTopRightPanel,
        ...extraPanelExceptions,
    ]);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().BroadcastPanel, void 0);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().LobbyBackgroundPanel, void 0);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().LobbyTopRightPanel, void 0);

    Sounds_SoundPlayer.playBgm(Users_Model.getSelfSettingsBgmCodeForLobby());
}

function _gotoMpwMyWarListPanel(): void {
    unloadAllWarsAndOpenCommonPanels();
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MpwMyWarListPanel, void 0);
}
function _gotoSpmWarListPanel(): void {
    unloadAllWarsAndOpenCommonPanels();
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().SpmWarListPanel, void 0);
}

export function getOngoingWar(): AuxiliaryTypes_AuxiliaryTypes.Undefinable<BaseWar_Model_War.War> {
    return (MultiPlayerWar_Model_MpwModel.getWar())
        ?? (ReplayWar_Model_RwModel.getWar())
        ?? (HalfwayReplayWar_Model_HrwModel.getWar())
        ?? (SinglePlayerWars_ProviderForUnifiedWar.getWar())
        ?? (SinglePlayerWars_ProviderForDualWars.getOuterWar())
        ?? (MapEditor_Models_MeModel.getWar());
}

async function initLangCommonText(): Promise<void> {
    try {
        await Lang_CommonText.init();
    } catch (error) {
        console.error("Failed to load CommonText.", error);
        const loadingText = document.getElementById("loadingTxt");
        if (!loadingText) {
            throw error;
        }

        const retryButton = document.createElement("button");
        retryButton.textContent = "Retry";
        retryButton.onclick = () => window.location.reload();
        loadingText.replaceChildren("Failed to load language resources. Please retry. ", retryButton);
    }
}
function initListenerForWindowOnError(): void {
    window.onerror = (message, filename, row, col, err) => {
        if (err) {
            showErrorText(`ErrorCode: ${(err as AuxiliaryTypes_AuxiliaryTypes.CustomError).errorCode ?? `--`} \n${message} \n${err.stack ?? "No available call stack."}`);
        } else {
            showErrorText(`Unknown error.`);
        }
    };
    window.addEventListener('unhandledrejection', (err) => {
        const reason = err.reason;
        if (reason instanceof Error) {
            showErrorText(`ErrorCode: ${(reason as AuxiliaryTypes_AuxiliaryTypes.CustomError).errorCode ?? `--`} \nname: ${reason.name} \nmessage: ${reason.message} \nstack: ${reason.stack ?? "No available call stack."}`);
        } else if ((typeof reason === `object`) && (reason !== null)) {
            let errorText: string;
            try {
                errorText = JSON.stringify(reason);
            } catch {
                errorText = Object.prototype.toString.call(reason);
            }
            showErrorText(`Unhandled rejection, reason object: \n${errorText}`);
        } else {
            showErrorText(`Unhandled rejection. \ntype: ${typeof reason} \nreason: ${reason}`);
        }
    });
}
function showErrorText(text: string): void {
    console.warn(text);
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonErrorPanel, {
        content : text,
    });
    Chat_Gateway.reqChatAddMessage(
        text.substring(0, Chat_Constants.Common.MaxErrorLength),
        Chat_Constants.ToCategoryId.Private,
        Users_Constants.Common.AdminUserId,
    );
}

export async function checkAndCreateSimulation(mapRawData: MapRawData, gridMarkData: AuxiliaryTypes_AuxiliaryTypes.Undefinable<GridMarkData>): Promise<void> {
    const war = new MapEditor_Models_MeWar.MeWar(false);
    await war.initWithMapRawData({
        mapRawData                : mapRawData,
        slotIndex                 : 0,
        gameConfig                : await GameConfigs_Provider.getLatestGameConfig(),
        srcNormalMapIdForAddEvent : null,
        gridMarkData              : null,
    });
    war.startRunning();

    const callbackForChosenWarRule = async () => {
        war.dispose();

        const warData   = MapEditor_Models_MeSimModel.getWarData();
        const errorCode = TestWar_Model_TwWar.TwWar.getErrorCodeForInitForSfw(warData, await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(warData.getSettingsForCommon()?.getConfigVersion())));
        if (errorCode) {
            UiBridges_AppUiBridge.showToast(Lang_Utils.getErrorText(errorCode));
        } else {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0931),
                callback   : () => {
                    warData.createIfNotExistsSettingsForSfw();
                    gotoSinglePlayerWar({
                        warData       : warData,
                        slotIndex     : null,
                        slotExtraData : SpmWarSaveSlotExtraData.fromJson({
                            mpwWarId              : undefined,
                            overridingSkinIdArray : [],
                            gridMarkData          : gridMarkData?.toJson(),
                        }),
                    });
                },
            });
        }
    };

    const templateWarRuleArray = mapRawData.getTemplateWarRuleArray();
    if (templateWarRuleArray.length <= 1) {
        MapEditor_Models_MeSimModel.resetData(mapRawData, war.serializeForCreateSfwWithTemplateWarRule(templateWarRuleArray[0]));
        callbackForChosenWarRule();
    } else {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleNumberPanel, {
            currentNumber        : null,
            availableNumberArray : templateWarRuleArray.map(v => v.getRuleId()),
            showNumber           : true,
            getTitleText         : () => Lang_Utils.getText(Lang_TextType.TextType.B1242),
            getNumberMainText    : ruleId => {
                const ruleName = Lang_Utils.getLanguageText({ textArray : templateWarRuleArray.find(v => (v.getRuleId()) === ruleId)?.getRuleNameArray() }) ?? Lang_Constants.UndefinedError;
                const diffRule = mapRawData.getRogueLikeMapData()?.getDifficultyRuleArray().find(v => v.getTemplateWarRuleId() === ruleId);
                if (diffRule == null) {
                    return ruleName;
                }
                const diffId = diffRule.getDifficultyId() as RogueLike_Constants.DifficultyId;
                if (!RogueLike_Constants.AllDifficultyIdArray.includes(diffId)) {
                    return ruleName;
                }
                return `${ruleName} (${Lang_Utils.getText(RogueLike_Utils.getDifficultyNameTextType(diffId))})`;
            },
            callbackOnConfirm    : ruleId => {
                const warRule = templateWarRuleArray.find(v => (v.getRuleId()) === ruleId);
                if (warRule) {
                    MapEditor_Models_MeSimModel.resetData(mapRawData, war.serializeForCreateSfwWithTemplateWarRule(warRule));
                    callbackForChosenWarRule();
                }
            },
        });
    }
}
export async function checkAndCreateMultiFreeWar(mapRawData: MapRawData): Promise<void> {
    const war = new MapEditor_Models_MeWar.MeWar(false);
    await war.initWithMapRawData({
        mapRawData                : mapRawData,
        slotIndex                 : 0,
        gameConfig                : await GameConfigs_Provider.getLatestGameConfig(),
        srcNormalMapIdForAddEvent : null,
        gridMarkData              : null,
    });
    war.startRunning();

    const callbackForChosenWarRule = async () => {
        war.dispose();

        MapEditor_Models_MeMfwModel.reviseInstanceWarRuleForAi();
        const warData   = MapEditor_Models_MeMfwModel.getWarData();
        const errorCode = TestWar_Model_TwWar.TwWar.getErrorCodeForInitForMfw(warData, await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(warData.getSettingsForCommon()?.getConfigVersion())));
        if (errorCode) {
            UiBridges_AppUiBridge.showToast(Lang_Utils.getErrorText(errorCode));
        } else {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                getContent : () => `${Lang_Utils.getText(Lang_TextType.TextType.R0007)}\n\n\n${Lang_Utils.getText(Lang_TextType.TextType.A0201)}`,
                callback   : () => gotoMfrCreateSettingsPanel(warData),
            });
        }
    };

    const templateWarRuleArray = mapRawData.getTemplateWarRuleArray();
    if (templateWarRuleArray.length <= 1) {
        MapEditor_Models_MeMfwModel.resetData(mapRawData, war.serializeForCreateMfrWithTemplateWarRule(templateWarRuleArray[0]));
        callbackForChosenWarRule();
    } else {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleNumberPanel, {
            currentNumber        : null,
            availableNumberArray : templateWarRuleArray.map(v => v.getRuleId()),
            showNumber           : true,
            getTitleText         : () => Lang_Utils.getText(Lang_TextType.TextType.B1242),
            getNumberMainText    : ruleId => Lang_Utils.getLanguageText({ textArray : templateWarRuleArray.find(v => (v.getRuleId()) === ruleId)?.getRuleNameArray() }) ?? Lang_Constants.UndefinedError,
            callbackOnConfirm    : ruleId => {
                const warRule = templateWarRuleArray.find(v => (v.getRuleId()) === ruleId);
                if (warRule) {
                    MapEditor_Models_MeMfwModel.resetData(mapRawData, war.serializeForCreateMfrWithTemplateWarRule(warRule));
                    callbackForChosenWarRule();
                }
            },
        });
    }
}
