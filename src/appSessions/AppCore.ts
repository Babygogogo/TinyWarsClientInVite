import {
    AppSessions_ActiveWarStore,
    AppSessions_AuthController,
    AppSessions_AuthUserStore,
    AppSessions_BlockStore,
    AppSessions_ClientErrorReporter,
    AppSessions_DomainReadModelRegistry,
    AppSessions_LangStore,
    AppSessions_LocalSettingsController,
    AppSessions_LocalSettingsStore,
    AppSessions_MeEditorStore,
    AppSessions_NavigationBackController,
    AppSessions_NavigationOverlayCoordinator,
    AppSessions_NavigationStore,
    type AppSessions_NavigationTypes,
    AppSessions_NetworkStore,
    AppSessions_SessionDraftStore,
    AppSessions_WarHudStore,
    AppSessions_WarInputController,
    AppSessions_WarSessionController,
    AutoTourneys_Mains_Gateway,
    AutoTourneys_Rooms_Gateway,
    AutoTourneys_Rooms_Provider,
    type AuxiliaryTypes_AuxiliaryTypes,
    Broadcasts_Gateway,
    Campaigns_Mains_Gateway,
    Campaigns_Managements_Gateway,
    ChangeLogs_Gateway,
    Chat_Gateway,
    Common_Model_CommonModel,
    Common_Model_CommonProxy,
    CoopCustomRoom_Model_CcrModel,
    CoopCustomRoom_Model_CcrProxy,
    GameConfigs_Gateway,
    GameConfigs_Provider,
    Gm_Model_GmProxy,
    HalfwayReplayWar_Model_HrwModel,
    Helpers_AppEnv,
    Helpers_Compatibility,
    Helpers_GameFlow,
    Keyboard_KbManager,
    Lang_CommonText,
    Lang_TextType,
    Lang_Utils,
    Leaderboard_Model_LeaderboardProxy,
    Lobby_BadgeController,
    Lobby_BadgeGateway,
    LocalData_DeprecatedStorage,
    LocalData_Storage,
    Mail_Model_MailProxy,
    MapEditor_Models_MeModel,
    MapEditor_Models_MeProxy,
    MultiCustomRoom_Model_McrModel,
    MultiCustomRoom_Model_McrProxy,
    MultiFreeRoom_Model_MfrModel,
    MultiFreeRoom_Model_MfrProxy,
    MultiMatchRoom_Model_MmrModel,
    MultiMatchRoom_Model_MmrProxy,
    MultiPlayerWar_Model_MpwModel,
    MultiPlayerWar_Model_MpwProxy,
    MultiRankRoom_Model_MrrModel,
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
    RogueLike_Mains_Gateway,
    RogueLike_Mains_Provider,
    RogueLike_Managements_Gateway,
    SinglePlayerMode_Model_SpmModel,
    SinglePlayerMode_Model_SpmProxy,
    SinglePlayerWars_ProviderForDualWars,
    SinglePlayerWars_ProviderForUnifiedWar,
    Sounds_SoundPlayer,
    Timer_TimerModel,
    Timer_TimerProxy,
    UiBridges_AppUiBridge,
    UiBridges_CanvasSurfaceBridge,
    Users_Model,
    Users_Proxy,
    Utils_ServerErrorCode,
    Wars_Constants,
    WatchWar_Model_WwModel,
    WatchWar_Model_WwProxy,
} from "../internal.ts";

export interface AppCoreBootstrapOptions {
    initLangText?               : () => Promise<void>;
    onLangTextError?            : (error: unknown) => void;
    onStorageReady?             : () => Promise<void> | void;
    onBeforeFirstLoginScene?    : () => Promise<void> | void;
    installGlobalErrorHandlers? : boolean;
    autoConnectNetwork?         : boolean;
    applyScreenOrientation?     : boolean;
    /**
     * 为 true 时，首次 Login -> Lobby 跳转必须等待外部调用 setUiReady(true)。
     * 默认为 false（不阻塞，适用于未来 React-First 壳）。
     */
    requireUiReadyForLobby?     : boolean;
    /**
     * 为 true 时启用浏览器返回拦截提示（preventBrowserBack）。
     * 默认为 false（适用于未来带 URL 路由的 React-First 壳）。
     */
    preventBrowserBack?         : boolean;
    /**
     * 为 true 时安装无 URL 路由的 NavigationBackController 单哨兵 popstate 状态机。
     * 默认为 true（当显式传入 preventBrowserBack: true 时自动跳过以避免双重 popstate 监听）。
     */
    enableBrowserBackSentinel?  : boolean;
    /**
     * 为 true 时启用独立 HTTP 客户端错误上报（POST /api/client-error）。
     * 默认为 true（开发态 isDevelopClient() 下需同时开启 allowErrorReportingInDevelop）。
     */
    enableClientErrorReporting?   : boolean;
    /**
     * 为 true 时允许在开发态（isDevelopClient() === true）发送客户端错误上报。
     * 默认为 false。
     */
    allowErrorReportingInDevelop? : boolean;
    /**
     * 为 true 时在 document 捕获阶段安装一次性首次手势音频解锁钩子。
     * 默认为 true。
     */
    installAudioGestureUnlock?    : boolean;
    /**
     * 为 true 时在 bootstrap 期与 LocalData_Storage.init() 并行非阻塞预热 GET /api/bootstrap 及最新配置。
     * 默认为 true。
     */
    prefetchHttpBootstrap?        : boolean;
}

const _AUDIO_UNLOCK_EVENTS = ["pointerdown", "keydown", "touchend"] as const;
const _AUDIO_UNLOCK_LISTENER_OPTIONS: AddEventListenerOptions = {
    capture : true,
    passive : true,
};

const _NOTIFY_EVENTS: Notifications_Types.Listener[] = [
    { type : "NetworkConnected",             callback : _onNotifyNetworkConnected },
    { type : "NetworkDisconnected",          callback : _onNotifyNetworkDisconnected },
    { type : "MsgUserLogin",                 callback : _onMsgUserLogin },
    { type : "MsgUserLoginFailed",           callback : _onMsgUserLoginFailed },
    { type : "MsgUserSilentLogin",           callback : _onMsgUserSilentLogin },
    { type : "MsgUserSilentLoginFailed",     callback : _onMsgUserSilentLoginFailed },
    { type : "MsgUserLogout",                callback : _onMsgUserLogout },
    { type : "MsgCommonLatestConfigVersion", callback : _onMsgCommonLatestConfigVersion },
];

let _requireUiReadyForLobby                                           = false;
let _isUiReady                                                        = false;
let _hasOnceWentToLobby                                               = false;
let _removeNetListeners: (() => void) | null                          = null;
let _removeNotifyListeners: (() => void) | null                       = null;
let _unhandledRejectionHandler: ((err: PromiseRejectionEvent) => void) | null = null;
let _didInstallWindowOnError                                          = false;
let _didSetFeedbackHandler                                            = false;
let _uninstallWarSessionController: (() => void) | null               = null;
let _uninstallWarInputController: (() => void) | null                 = null;
let _uninstallWarHudStore: (() => void) | null                        = null;
let _uninstallMeEditorStore: (() => void) | null                      = null;
let _uninstallOverlayCoordinator: (() => void) | null                 = null;
let _uninstallBackController: (() => void) | null                     = null;
let _unsubscribeCanvasSurface: (() => void) | null                    = null;
let _lastObservedWebGlState: UiBridges_CanvasSurfaceBridge.WebGlContextState = "ok";
let _removeAudioGestureUnlockListeners: (() => void) | null           = null;
let _isUnlockingAudio                                                 = false;
let _audioGestureUnlockGeneration                                     = 0;
let _autoReloginGeneration                                            = 0;
let _bootstrapGeneration                                              = 0;

function _getNetEvents(): Networks_Manager.MsgListener[] {
    return [
        { msgCode : Networks_MessageCodes.MessageCodes.MsgCommonServerDisconnect, callback : _onMsgCommonServerDisconnect },
    ];
}

export async function bootstrap(options: AppCoreBootstrapOptions = {}): Promise<void> {
    ++_autoReloginGeneration;
    _requireUiReadyForLobby = options.requireUiReadyForLobby === true;
    AppSessions_ClientErrorReporter.configure({
        enabled        : options.enableClientErrorReporting !== false,
        allowInDevelop : options.allowErrorReportingInDevelop === true,
        getServerUrl   : () => Networks_Manager.getServerUrl(),
    });
    const initLangText = options.initLangText ?? (() => Lang_CommonText.init(LocalData_Storage.getLanguageType?.()));
    try {
        await initLangText();
    } catch (error) {
        AppSessions_ClientErrorReporter.reportBootstrapError("langText", error);
        if (options.onLangTextError) {
            options.onLangTextError(error);
            return;
        }
        throw error;
    }

    if (options.installGlobalErrorHandlers !== false) {
        _initListenerForWindowOnError();
    }

    _unsubscribeCanvasSurface?.();
    _lastObservedWebGlState = UiBridges_CanvasSurfaceBridge.getSnapshot().webglContextState;
    _unsubscribeCanvasSurface = UiBridges_CanvasSurfaceBridge.subscribe((snapshot) => {
        const nextState = snapshot.webglContextState;
        const prevState = _lastObservedWebGlState;
        _lastObservedWebGlState = nextState;
        if ((prevState !== "unrecoverable") && (nextState === "unrecoverable")) {
            AppSessions_ClientErrorReporter.reportWebGlUnrecoverable();
        }
    });

    Networks_Manager.checkAndOverrideGameVersion();
    const bootstrapGeneration  = ++_bootstrapGeneration;
    const httpBootstrapPromise = (options.prefetchHttpBootstrap !== false)
        ? (GameConfigs_Provider.fetchHttpBootstrap?.() ?? null)
        : null;
    Keyboard_KbManager.init();
    Helpers_Compatibility.init({
        preventBrowserBack : options.preventBrowserBack === true,
    });
    _removeNetListeners?.();
    _removeNetListeners = Networks_Manager.addPushListeners(_getNetEvents());
    _removeNotifyListeners?.();
    _removeNotifyListeners = Notifications_Dispatcher.addEventListeners(_NOTIFY_EVENTS, null);

    await Promise.all([
        LocalData_Storage.init(),
        LocalData_DeprecatedStorage.init(),
    ]);
    LocalData_Storage.purgeLegacyPassword();
    LocalData_Storage.syncGlobalSettingsToStore();

    if (httpBootstrapPromise != null) {
        void Promise.resolve(httpBootstrapPromise).then(
            info => {
                if ((bootstrapGeneration === _bootstrapGeneration) && (info?.latestConfigVersion)) {
                    GameConfigs_Provider.GameConfigResource?.ensureLoaded(info.latestConfigVersion);
                }
            },
            () => {
                // Defensive swallow; fetchHttpBootstrap already logs and resolves null.
            },
        );
    }

    await options.onStorageReady?.();

    if (options.applyScreenOrientation !== false) {
        try {
            Helpers_AppEnv.getApkBridge()?.setScreenOrientation(LocalData_Storage.getScreenOrientation());
        } catch {
            // nothing to do
        }
    }

    Lang_Utils.init();
    GameConfigs_Gateway.init();
    GameConfigs_Provider.init();
    _didSetFeedbackHandler = true;
    Networks_Manager.setFeedbackHandler({
        onSendWhileDisconnected : () => UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0014)),
        onConnected             : () => UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0007)),
        onReconnecting          : () => UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0008)),
        onServerError           : errorCode => UiBridges_AppUiBridge.showToast(Lang_Utils.getErrorText(errorCode)),
    });
    if (options.autoConnectNetwork !== false) {
        Networks_Manager.init();
    }

    MultiPlayerWar_Model_MpwProxy.init();
    MultiPlayerWar_Model_MpwModel.init();
    Timer_TimerProxy.init();
    Timer_TimerModel.init();
    Users_Proxy.init();
    Users_Model.init();
    AppSessions_AuthController.init();
    NormalMap_Model_NormalMapProxy.init();
    NormalMap_Model_NormalMapModel.init();
    MultiCustomRoom_Model_McrProxy.init();
    MultiRankRoom_Model_MrrProxy.init();
    MultiMatchRoom_Model_MmrProxy.init();
    MultiFreeRoom_Model_MfrProxy.init();
    CoopCustomRoom_Model_CcrProxy.init();
    WatchWar_Model_WwProxy.init();
    Lobby_BadgeGateway.init();
    Lobby_BadgeController.init();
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

    _uninstallWarSessionController?.();
    _uninstallWarSessionController = AppSessions_WarSessionController.install();

    _uninstallWarInputController?.();
    _uninstallWarInputController = AppSessions_WarInputController.install();

    _uninstallWarHudStore?.();
    _uninstallWarHudStore = AppSessions_WarHudStore.install();

    _uninstallMeEditorStore?.();
    _uninstallMeEditorStore = AppSessions_MeEditorStore.install();

    _uninstallOverlayCoordinator?.();
    _uninstallOverlayCoordinator = AppSessions_NavigationOverlayCoordinator.install();

    const shouldEnableBackSentinel = options.enableBrowserBackSentinel ?? (options.preventBrowserBack !== true);
    _uninstallBackController?.();
    _uninstallBackController = AppSessions_NavigationBackController.install({
        enableBrowserBackSentinel : shouldEnableBackSentinel,
    });

    if (options.installAudioGestureUnlock !== false) {
        _installAudioGestureUnlock();
    } else {
        _removeAudioGestureUnlock();
    }

    await options.onBeforeFirstLoginScene?.();
    Helpers_GameFlow.gotoLogin();
}

export function setUiReady(isReady: boolean): void {
    _isUiReady = isReady;
    if (_isUiReady) {
        _tryFirstGoToLobby();
    }
}

export function getIsUiReady(): boolean {
    return _isUiReady;
}

export function markEnteredLobby(): void {
    _hasOnceWentToLobby = true;
}

export function resetForTest(): void {
    ++_autoReloginGeneration;
    _requireUiReadyForLobby = false;
    _isUiReady = false;
    _hasOnceWentToLobby = false;

    _removeNetListeners?.();
    _removeNetListeners = null;

    _removeNotifyListeners?.();
    _removeNotifyListeners = null;

    _uninstallWarSessionController?.();
    _uninstallWarSessionController = null;
    AppSessions_WarSessionController.resetForTest();

    _uninstallWarInputController?.();
    _uninstallWarInputController = null;
    AppSessions_WarInputController.resetForTest();

    _uninstallWarHudStore?.();
    _uninstallWarHudStore = null;
    AppSessions_WarHudStore.resetForTest();

    _uninstallMeEditorStore?.();
    _uninstallMeEditorStore = null;
    AppSessions_MeEditorStore.resetForTest();

    _uninstallOverlayCoordinator?.();
    _uninstallOverlayCoordinator = null;
    AppSessions_NavigationOverlayCoordinator.resetForTest();

    _uninstallBackController?.();
    _uninstallBackController = null;
    AppSessions_NavigationBackController.resetForTest();

    _unsubscribeCanvasSurface?.();
    _unsubscribeCanvasSurface = null;
    _lastObservedWebGlState = "ok";
    AppSessions_ClientErrorReporter.resetForTest();

    _removeAudioGestureUnlock();

    Helpers_Compatibility.disablePreventBrowserBack();

    if (typeof window !== "undefined") {
        if ((_unhandledRejectionHandler != null) && (typeof window.removeEventListener === "function")) {
            window.removeEventListener("unhandledrejection", _unhandledRejectionHandler);
        }
        if (_didInstallWindowOnError) {
            window.onerror = null;
        }
    }
    _unhandledRejectionHandler = null;
    _didInstallWindowOnError = false;

    if (_didSetFeedbackHandler) {
        Networks_Manager.setFeedbackHandler(null);
        _didSetFeedbackHandler = false;
    }

    AppSessions_NetworkStore.reset();
    AppSessions_LangStore.reset();
    Lang_Utils.resetForTest?.();
    AppSessions_AuthUserStore.reset();
    AppSessions_AuthController.resetForTest();
    AppSessions_LocalSettingsStore.reset();
    AppSessions_LocalSettingsController.resetForTest();
    AppSessions_SessionDraftStore.resetForTest();
    AppSessions_BlockStore.resetForTest();
    AppSessions_NavigationStore.resetForTest();
    AppSessions_ActiveWarStore.reset();
    Lobby_BadgeController.resetForTest();
    Lobby_BadgeGateway.resetForTest();
    Chat_Gateway.resetForTest();
    Common_Model_CommonModel.resetForTest?.();
    Timer_TimerModel.resetForTest?.();
    ++_bootstrapGeneration;
    GameConfigs_Provider.resetForTest?.();
    AppSessions_DomainReadModelRegistry.resetAllForTest();
}

function _checkCanFirstGoToLobby(): boolean {
    return (!_hasOnceWentToLobby)
        && (Users_Model.getIsLoggedIn())
        && ((!_requireUiReadyForLobby) || (_isUiReady));
}

function _tryFirstGoToLobby(): boolean {
    if (!_checkCanFirstGoToLobby()) {
        return false;
    }

    _hasOnceWentToLobby = true;
    Helpers_GameFlow.gotoLobby();
    return true;
}

function _onNotifyNetworkConnected(): void {
    if ((_hasOnceWentToLobby) && (!Users_Model.getIsLoggedIn())) {
        const generation = _autoReloginGeneration;
        void AppSessions_AuthController.attemptAutoRelogin().then(
            result => {
                if (
                    (generation === _autoReloginGeneration)
                    && (result === "invalidToken")
                    && (_hasOnceWentToLobby)
                    && (!Users_Model.getIsLoggedIn())
                ) {
                    _resetToLogin();
                }
            },
            () => {
                // nothing to do
            },
        );
    }
}

function _onNotifyNetworkDisconnected(): void {
    AppSessions_DomainReadModelRegistry.handleNetworkDisconnected();
}

function _onMsgCommonServerDisconnect(): void {
    // _hasOnceWentToLobby = false;
    // UserModel.clearLoginInfo();
    // gotoLogin();

    UiBridges_AppUiBridge.showAlert({
        getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B0025),
        getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0020),
    });
}

function _onMsgUserLogin(): void {
    ++_autoReloginGeneration;
    if (!_tryFirstGoToLobby()) {
        const mcwWar = MultiPlayerWar_Model_MpwModel.getWar();
        if (mcwWar) {
            MultiPlayerWar_Model_MpwProxy.reqMpwCommonSyncWar(mcwWar, Wars_Constants.SyncRequestTypeId.ReconnectionRequest);
        }
        void RogueLike_Mains_Provider.recoverOnReconnect();
        AppSessions_DomainReadModelRegistry.handleReconnected();
        _refreshActiveRouteHotResources(AppSessions_NavigationStore.getCurrentRoute());
    }
}

function _refreshActiveRouteHotResources(route: AppSessions_NavigationTypes.MainRoute): void {
    switch (route.type) {
        case "MpwMyWarList":
            void MultiPlayerWar_Model_MpwModel.JoinedMpwIdArrayResource.load(null, true);
            break;
        case "MpwJoinRoomList":
            void MultiCustomRoom_Model_McrModel.JoinableRoomIdArrayResource.load(null, true);
            void CoopCustomRoom_Model_CcrModel.JoinableRoomIdArrayResource.load(null, true);
            void MultiFreeRoom_Model_MfrModel.JoinableRoomIdArrayResource.load(null, true);
            break;
        case "MpwMyRoomList":
            void MultiCustomRoom_Model_McrModel.JoinedRoomIdArrayResource.load(null, true);
            void CoopCustomRoom_Model_CcrModel.JoinedRoomIdArrayResource.load(null, true);
            void MultiFreeRoom_Model_MfrModel.JoinedRoomIdArrayResource.load(null, true);
            void MultiRankRoom_Model_MrrModel.JoinedRoomIdArrayResource.load(null, true);
            void MultiMatchRoom_Model_MmrModel.JoinedRoomIdArrayResource.load(null, true);
            void AutoTourneys_Rooms_Provider.JoinedRoomIdArrayResource.load(null, true);
            break;
        case "RoomInfo":
            switch (route.roomType) {
                case "Mcr":
                    void MultiCustomRoom_Model_McrModel.RoomPlayerInfoResource.load(route.roomId, true);
                    break;
                case "Ccr":
                    void CoopCustomRoom_Model_CcrModel.RoomPlayerInfoResource.load(route.roomId, true);
                    break;
                case "Mfr":
                    void MultiFreeRoom_Model_MfrModel.RoomPlayerInfoResource.load(route.roomId, true);
                    break;
                case "Mrr":
                    void MultiRankRoom_Model_MrrModel.RoomInfoResource.load(route.roomId, true);
                    break;
                case "Mmr":
                    void MultiMatchRoom_Model_MmrModel.RoomInfoResource.load(route.roomId, true);
                    break;
                case "Atr":
                    void AutoTourneys_Rooms_Provider.RoomInfoResource.load(route.roomId, true);
                    break;
                default:
                    break;
            }
            break;
        case "WatchWar":
            WatchWar_Model_WwModel.WatchIncomingInfoResource.invalidateAll({ clearData : false, refetch : true });
            WatchWar_Model_WwModel.WatchOutgoingInfoResource.invalidateAll({ clearData : false, refetch : true });
            void WatchWar_Model_WwProxy.reqMpwWatchGetOngoingWarIdArray();
            break;
        case "SpmWarList":
            void SinglePlayerMode_Model_SpmModel.AllSlotTimestampsResource.load(null, true);
            break;
        default:
            break;
    }
}

function _onMsgUserSilentLogin(): void {
    _onMsgUserLogin();
}

function _onMsgUserLoginFailed(data: Notifications_Mapping.Mapping["MsgUserLoginFailed"]): void {
    if ((_hasOnceWentToLobby) && (!Users_Model.getIsLoggedIn())) {
        if (data?.msg.getIsAutoRelogin() === true) {
            return;
        }
        const errorCode = data?.msg.getErrorCode();
        if (
            (errorCode !== Utils_ServerErrorCode.ServerErrorCode.ExeUserLogin_DoExecute_0004)
            && (errorCode !== Utils_ServerErrorCode.ServerErrorCode.ExeUserLoginBySessionToken_0001)
            && (errorCode !== Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0000)
            && (errorCode !== Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0001)
        ) {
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
    ++_autoReloginGeneration;
    _hasOnceWentToLobby = false;
    Users_Model.updateOnMsgUserLogout();
    AppSessions_DomainReadModelRegistry.handleUserLogout();
    RogueLike_Mains_Provider.resetUserSaveCache();
    Helpers_GameFlow.gotoLogin();
}

function _removeAudioGestureUnlock(): void {
    ++_audioGestureUnlockGeneration;
    _isUnlockingAudio = false;
    const remove = _removeAudioGestureUnlockListeners;
    _removeAudioGestureUnlockListeners = null;
    remove?.();
}

function _installAudioGestureUnlock(): void {
    _removeAudioGestureUnlock();
    if ((typeof document === "undefined") || (typeof document.addEventListener !== "function")) {
        return;
    }

    const generation = _audioGestureUnlockGeneration;
    const onGesture = (): void => {
        if (_isUnlockingAudio || (generation !== _audioGestureUnlockGeneration)) {
            return;
        }
        _isUnlockingAudio = true;

        let unlockPromise: Promise<boolean>;
        try {
            unlockPromise = Sounds_SoundPlayer.unlockFromUserGesture();
        } catch {
            if (generation !== _audioGestureUnlockGeneration) {
                return;
            }
            _isUnlockingAudio = false;
            if (!Sounds_SoundPlayer.isAudioSupported()) {
                _removeAudioGestureUnlock();
            }
            return;
        }

        void unlockPromise.then(
            (unlocked) => {
                if (generation !== _audioGestureUnlockGeneration) {
                    return;
                }
                _isUnlockingAudio = false;
                if (unlocked || (!Sounds_SoundPlayer.isAudioSupported())) {
                    _removeAudioGestureUnlock();
                }
            },
            () => {
                if (generation !== _audioGestureUnlockGeneration) {
                    return;
                }
                _isUnlockingAudio = false;
                if (!Sounds_SoundPlayer.isAudioSupported()) {
                    _removeAudioGestureUnlock();
                }
            },
        );
    };

    for (const eventName of _AUDIO_UNLOCK_EVENTS) {
        document.addEventListener(eventName, onGesture, _AUDIO_UNLOCK_LISTENER_OPTIONS);
    }
    _removeAudioGestureUnlockListeners = () => {
        if (typeof document.removeEventListener === "function") {
            for (const eventName of _AUDIO_UNLOCK_EVENTS) {
                document.removeEventListener(eventName, onGesture, _AUDIO_UNLOCK_LISTENER_OPTIONS);
            }
        }
    };
}

function _onMsgCommonLatestConfigVersion(): void {
    _tryFirstGoToLobby();
}

function _initListenerForWindowOnError(): void {
    if (typeof window === "undefined") {
        return;
    }

    _didInstallWindowOnError = true;
    window.onerror = (message, filename, row, col, err) => {
        if (err) {
            _showErrorText(`ErrorCode: ${(err as AuxiliaryTypes_AuxiliaryTypes.CustomError).errorCode ?? `--`} \n${message} \n${err.stack ?? "No available call stack."}`);
        } else {
            _showErrorText(`Unknown error.`);
        }
        AppSessions_ClientErrorReporter.reportWindowError({
            message : String(message ?? "Unknown error."),
            err     : err,
        });
    };

    if (typeof window.addEventListener === "function") {
        if ((_unhandledRejectionHandler != null) && (typeof window.removeEventListener === "function")) {
            window.removeEventListener("unhandledrejection", _unhandledRejectionHandler);
        }
        _unhandledRejectionHandler = (err) => {
            const reason = err.reason;
            if (reason instanceof Error) {
                _showErrorText(`ErrorCode: ${(reason as AuxiliaryTypes_AuxiliaryTypes.CustomError).errorCode ?? `--`} \nname: ${reason.name} \nmessage: ${reason.message} \nstack: ${reason.stack ?? "No available call stack."}`);
            } else if ((typeof reason === `object`) && (reason !== null)) {
                let errorText: string;
                try {
                    errorText = JSON.stringify(reason);
                } catch {
                    errorText = Object.prototype.toString.call(reason);
                }
                _showErrorText(`Unhandled rejection, reason object: \n${errorText}`);
            } else {
                _showErrorText(`Unhandled rejection. \ntype: ${typeof reason} \nreason: ${reason}`);
            }
            AppSessions_ClientErrorReporter.reportUnhandledRejection(reason);
        };
        window.addEventListener("unhandledrejection", _unhandledRejectionHandler);
    }
}

function _showErrorText(text: string): void {
    console.warn(text);
    UiBridges_AppUiBridge.showError(text);
}
