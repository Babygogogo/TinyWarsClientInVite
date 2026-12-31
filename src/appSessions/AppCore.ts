import {
    AppSessions_ActiveWarStore,
    AppSessions_AuthController,
    AppSessions_AuthUserStore,
    AppSessions_BlockStore,
    AppSessions_ClientErrorReporter,
    AppSessions_CrossTabSync,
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
    AppSessions_UnloadGuard,
    AppSessions_UserSettingsController,
    AppSessions_WarHudStore,
    AppSessions_WarInputController,
    AppSessions_WarSessionController,
    AutoTourneys_Mains_Gateway,
    AutoTourneys_Mains_Provider,
    AutoTourneys_Rooms_Gateway,
    AutoTourneys_Rooms_Provider,
    type AuxiliaryTypes_AuxiliaryTypes,
    Broadcasts_Gateway,
    Campaigns_Mains_Gateway,
    Campaigns_Mains_Provider,
    Campaigns_Managements_Gateway,
    ChangeLogs_Gateway,
    Chat_Gateway,
    Chat_Provider,
    Chat_Store,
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
    LocalData_IndexedDbAccessor,
    LocalData_Storage,
    Logger,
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
    UiBridges_PanelOverrideRegistry,
    Urls_Utils,
    Users_Model,
    Users_Proxy,
    Utils_ServerErrorCode,
    VisualAssets_SpriteManifest,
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
    /**
     * 为 true 时在 bootstrap 期并行非阻塞预热 VisualAssets_SpriteManifest.ensureInitialized()。
     * 默认为 true。
     */
    prefetchSpriteManifest?       : boolean;
    /**
     * 为 true 时安装多源 beforeunload 离页守卫（AppSessions_UnloadGuard）并注册 "meEditor" 脏状态谓词。
     * 默认为 true。
     */
    enableUnloadGuard?            : boolean;
    /**
     * 启动期在进入首次 Login 场景前最多等待 GET /api/bootstrap 应用 disabledReactSlices 的毫秒数。
     * 默认为 0（不等待，保持现有 Legacy 启动路径零耗时变化）；未来 React-First 壳可传如 800。
     * 超时不阻塞启动，响应晚到后仍会执行 _applyBootstrapInfo() 触发热降级。
     */
    awaitHttpBootstrapTimeoutMs?  : number;
}

export interface HealthProbeRuntimeAdapter {
    readonly fetchImpl      : typeof globalThis.fetch;
    readonly random         : () => number;
    readonly isGameHidden   : () => boolean;
    readonly setTimeout     : (callback: () => void, delayMs: number) => ReturnType<typeof globalThis.setTimeout>;
    readonly clearTimeout   : (handle: ReturnType<typeof globalThis.setTimeout>) => void;
    readonly getServerUrl   : () => string | null | undefined;
}

export interface IdBHealthRuntimeAdapter {
    readonly reloadPage : () => void;
}

const _defaultIdbHealthRuntimeAdapter: IdBHealthRuntimeAdapter = {
    reloadPage : () => {
        if (
            (typeof window !== "undefined")
            && (window.location != null)
            && (typeof window.location.reload === "function")
        ) {
            window.location.reload();
        }
    },
};

const HEALTH_PROBE_PATH               = "/healthz";
const HEALTH_PROBE_BACKOFF_MS         = [5_000, 10_000, 15_000, 30_000] as const;
const HEALTH_PROBE_TIMEOUT_MS         = 5_000;
const BOOTSTRAP_RECONNECT_COOLDOWN_MS = 15_000;

const _defaultHealthProbeRuntimeAdapter: HealthProbeRuntimeAdapter = {
    fetchImpl : (input, init) => {
        if (typeof globalThis.fetch !== "function") {
            return Promise.reject(new Error("fetch is unavailable in current environment."));
        }
        return globalThis.fetch(input, init);
    },
    random       : () => Math.random(),
    isGameHidden : () => Helpers_Compatibility.getIsGameHidden(),
    setTimeout   : (callback, delayMs) => globalThis.setTimeout(callback, delayMs),
    clearTimeout : handle => {
        globalThis.clearTimeout(handle);
    },
    getServerUrl : () => Networks_Manager.getServerUrl(),
};

const _AUDIO_UNLOCK_EVENTS = ["pointerdown", "keydown", "touchend"] as const;
const _AUDIO_UNLOCK_LISTENER_OPTIONS: AddEventListenerOptions = {
    capture : true,
    passive : true,
};

const _NOTIFY_EVENTS: Notifications_Types.Listener[] = [
    { type : "NetworkConnected",             callback : _onNotifyNetworkConnected },
    { type : "NetworkDisconnected",          callback : _onNotifyNetworkDisconnected },
    { type : "GameHidden",                   callback : _onGameHiddenForHealthProbe },
    { type : "GameShown",                    callback : _onGameShownForHealthProbe },
    { type : "MsgUserLogin",                 callback : _onMsgUserLogin },
    { type : "MsgUserLoginFailed",           callback : _onMsgUserLoginFailed },
    { type : "MsgUserSilentLogin",           callback : _onMsgUserSilentLogin },
    { type : "MsgUserSilentLoginFailed",     callback : _onMsgUserSilentLoginFailed },
    { type : "MsgUserLogout",                callback : _onMsgUserLogout, priority : 1 },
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
let _uninstallUnloadGuard: (() => void) | null                        = null;
let _unregisterMeEditorUnloadGuard: (() => void) | null               = null;
let _uninstallOverlayCoordinator: (() => void) | null                 = null;
let _uninstallBackController: (() => void) | null                     = null;
let _uninstallCrossTabSync: (() => void) | null                       = null;
let _unsubscribeCanvasSurface: (() => void) | null                    = null;
let _lastObservedWebGlState: UiBridges_CanvasSurfaceBridge.WebGlContextState = "ok";
let _unsubscribeIdbHealth: (() => void) | null                        = null;
let _hasNotifiedIdbNeedsRefresh                                       = false;
let _hasNotifiedIdbDegraded                                           = false;
let _hasNotifiedClientUpdate                                          = false;
let _canShowBootstrapUiPrompts                                        = false;
let _pendingClientUpdateReason: AppSessions_NetworkStore.ClientCompatibilityReason | null = null;
let _idbHealthRuntimeAdapter: IdBHealthRuntimeAdapter                 = _defaultIdbHealthRuntimeAdapter;
let _removeAudioGestureUnlockListeners: (() => void) | null           = null;
let _isUnlockingAudio                                                 = false;
let _audioGestureUnlockGeneration                                     = 0;
let _autoReloginGeneration                                            = 0;
let _bootstrapGeneration                                              = 0;
let _healthProbeRuntimeAdapter: HealthProbeRuntimeAdapter             = _defaultHealthProbeRuntimeAdapter;
let _healthProbeGeneration                                            = 0;
let _isHealthProbeActive                                              = false;
let _healthProbeAttempt                                               = 0;
let _healthProbeTimerId: ReturnType<typeof globalThis.setTimeout> | null = null;
let _healthProbeInFlight: Promise<boolean> | null                     = null;
let _healthProbeAbortController: AbortController | null               = null;
let _cancelHealthProbeInFlight: (() => void) | null                   = null;
let _healthProbeManualRequested                                       = false;

function _getNetEvents(): Networks_Manager.MsgListener[] {
    return [
        { msgCode : Networks_MessageCodes.MessageCodes.MsgCommonServerDisconnect, callback : _onMsgCommonServerDisconnect },
    ];
}

export async function bootstrap(options: AppCoreBootstrapOptions = {}): Promise<void> {
    ++_autoReloginGeneration;
    _canShowBootstrapUiPrompts = false;
    _pendingClientUpdateReason = null;
    _stopServerHealthProbe({ resetStoreStatus : false });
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
    if (options.prefetchSpriteManifest !== false) {
        try {
            void Promise.resolve(VisualAssets_SpriteManifest.ensureInitialized?.()).catch(() => {
                // Defensive swallow; SpriteManifest already logs warnings and resolves false.
            });
        } catch {
            // Defensive swallow; SpriteManifest already logs warnings and resolves false.
        }
    }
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

    const appliedBootstrapPromise: Promise<void> | null = httpBootstrapPromise != null
        ? Promise.resolve(httpBootstrapPromise).then(
            info => {
                if ((bootstrapGeneration === _bootstrapGeneration) && (info != null)) {
                    _applyBootstrapInfo(info);
                    if (info.latestConfigVersion) {
                        GameConfigs_Provider.GameConfigResource?.ensureLoaded(info.latestConfigVersion);
                    }
                }
            },
            () => {
                // Defensive swallow; fetchHttpBootstrap already logs and resolves null.
            },
        ).catch(error => {
            Logger.warn("AppCore failed to apply HTTP bootstrap info.", error);
        })
        : null;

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

    _unregisterMeEditorUnloadGuard?.();
    _unregisterMeEditorUnloadGuard = null;
    _uninstallUnloadGuard?.();
    _uninstallUnloadGuard = null;
    if (options.enableUnloadGuard !== false) {
        _uninstallUnloadGuard = AppSessions_UnloadGuard.install();
        _unregisterMeEditorUnloadGuard = AppSessions_UnloadGuard.registerGuard(
            "meEditor",
            () => {
                const snap = AppSessions_MeEditorStore.getSnapshot();
                return snap.isActive && snap.isMapModified;
            },
        );
    }

    _uninstallOverlayCoordinator?.();
    _uninstallOverlayCoordinator = AppSessions_NavigationOverlayCoordinator.install();

    const shouldEnableBackSentinel = options.enableBrowserBackSentinel ?? (options.preventBrowserBack !== true);
    _uninstallBackController?.();
    _uninstallBackController = AppSessions_NavigationBackController.install({
        enableBrowserBackSentinel : shouldEnableBackSentinel,
    });

    _uninstallCrossTabSync?.();
    _uninstallCrossTabSync = AppSessions_CrossTabSync.install();

    if (options.installAudioGestureUnlock !== false) {
        _installAudioGestureUnlock();
    } else {
        _removeAudioGestureUnlock();
    }

    const rawAwaitMs = options.awaitHttpBootstrapTimeoutMs ?? 0;
    const awaitHttpBootstrapTimeoutMs = Number.isFinite(rawAwaitMs) && (rawAwaitMs > 0)
        ? Math.floor(rawAwaitMs)
        : 0;
    if ((appliedBootstrapPromise != null) && (awaitHttpBootstrapTimeoutMs > 0)) {
        await _awaitWithTimeout(appliedBootstrapPromise, awaitHttpBootstrapTimeoutMs);
    }

    await options.onBeforeFirstLoginScene?.();
    Helpers_GameFlow.gotoLogin();
    _subscribeIdbHealth();
    _canShowBootstrapUiPrompts = true;
    if ((_pendingClientUpdateReason != null) && (!_hasNotifiedClientUpdate)) {
        const pendingReason = _pendingClientUpdateReason;
        _pendingClientUpdateReason = null;
        _hasNotifiedClientUpdate   = true;
        _showClientUpdateConfirm(pendingReason);
    }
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

export function setHealthProbeRuntimeForTest(adapter: Partial<HealthProbeRuntimeAdapter> | null): void {
    _healthProbeRuntimeAdapter = adapter == null
        ? _defaultHealthProbeRuntimeAdapter
        : { ..._defaultHealthProbeRuntimeAdapter, ...adapter };
}

export function setIdbHealthRuntimeForTest(adapter: Partial<IdBHealthRuntimeAdapter> | null): void {
    _idbHealthRuntimeAdapter = adapter == null
        ? _defaultIdbHealthRuntimeAdapter
        : { ..._defaultIdbHealthRuntimeAdapter, ...adapter };
}

export function triggerServerHealthProbeNow(): Promise<boolean> {
    if (_healthProbeInFlight != null) {
        _healthProbeManualRequested = true;
        return _healthProbeInFlight;
    }
    return _executeServerHealthProbe(true);
}

export function resetForTest(): void {
    ++_autoReloginGeneration;
    _stopServerHealthProbe({ resetStoreStatus : false });
    _healthProbeRuntimeAdapter = _defaultHealthProbeRuntimeAdapter;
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

    _unregisterMeEditorUnloadGuard?.();
    _unregisterMeEditorUnloadGuard = null;
    _uninstallUnloadGuard?.();
    _uninstallUnloadGuard = null;
    AppSessions_UnloadGuard.resetForTest?.();

    _uninstallOverlayCoordinator?.();
    _uninstallOverlayCoordinator = null;
    AppSessions_NavigationOverlayCoordinator.resetForTest();

    _uninstallBackController?.();
    _uninstallBackController = null;
    AppSessions_NavigationBackController.resetForTest();

    _uninstallCrossTabSync?.();
    _uninstallCrossTabSync = null;
    AppSessions_CrossTabSync.resetForTest();

    _unsubscribeCanvasSurface?.();
    _unsubscribeCanvasSurface = null;
    _lastObservedWebGlState = "ok";
    _unsubscribeIdbHealth?.();
    _unsubscribeIdbHealth = null;
    _hasNotifiedIdbNeedsRefresh = false;
    _hasNotifiedIdbDegraded = false;
    _hasNotifiedClientUpdate = false;
    _canShowBootstrapUiPrompts = false;
    _pendingClientUpdateReason = null;
    _idbHealthRuntimeAdapter = _defaultIdbHealthRuntimeAdapter;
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
    AppSessions_UserSettingsController.resetForTest();
    AppSessions_SessionDraftStore.resetForTest();
    AppSessions_BlockStore.resetForTest();
    UiBridges_AppUiBridge.clearPendingDialogs?.({
        preserveLoginReset : false,
        clearActive        : true,
        settleDropped      : false,
    });
    AppSessions_NavigationStore.resetForTest();
    AppSessions_ActiveWarStore.reset();
    Lobby_BadgeController.resetForTest();
    Lobby_BadgeGateway.resetForTest();
    Chat_Gateway.resetForTest();
    Common_Model_CommonModel.resetForTest?.();
    Timer_TimerModel.resetForTest?.();
    ++_bootstrapGeneration;
    GameConfigs_Provider.resetForTest?.();
    UiBridges_PanelOverrideRegistry.setDisabledSlices([]);
    AppSessions_DomainReadModelRegistry.resetAllForTest();
}

async function _awaitWithTimeout(promise: Promise<void>, timeoutMs: number): Promise<void> {
    const safePromise = promise.catch(() => {
        // Defensive swallow; bounded wait must never reject bootstrap.
    });
    let timerId: ReturnType<typeof globalThis.setTimeout> | null = null;
    const timeoutPromise = new Promise<void>(resolve => {
        timerId = globalThis.setTimeout(resolve, timeoutMs);
    });
    try {
        await Promise.race([safePromise, timeoutPromise]);
    } finally {
        if (timerId != null) {
            globalThis.clearTimeout(timerId);
        }
    }
}

function _getTextOrFallback(getText: () => string, fallback: string): string {
    try {
        const text = getText();
        return (typeof text === "string") && (text.length > 0) ? text : fallback;
    } catch {
        return fallback;
    }
}

function _showClientUpdateConfirm(reason: AppSessions_NetworkStore.ClientCompatibilityReason): void {
    UiBridges_AppUiBridge.showConfirm({
        getTitle : () => _getTextOrFallback(
            () => Lang_Utils.getText(Lang_TextType.TextType.B0025),
            "Update Available / 发现新版本",
        ),
        getContent : () => reason === "protocolVersionMismatch"
            ? _getTextOrFallback(
                () => Lang_Utils.getText(Lang_TextType.TextType.A1085),
                "Your page protocol version does not match the server. Please refresh the page. / 当前页面与服务器协议版本不一致，建议刷新页面。",
            )
            : _getTextOrFallback(
                () => Lang_Utils.getText(Lang_TextType.TextType.A1084),
                "A new client version is available. Please refresh the page to update. / 检测到新版本客户端，建议刷新页面更新。",
            ),
        getTextForConfirm : () => _getTextOrFallback(
            () => Lang_Utils.getText(Lang_TextType.TextType.B1572),
            "Refresh / 立即刷新",
        ),
        getTextForCancel : () => _getTextOrFallback(
            () => Lang_Utils.getText(Lang_TextType.TextType.B1573),
            "Later / 稍后",
        ),
        showButtonClose      : true,
        preserveOnLoginReset : true,
        callback             : () => {
            _idbHealthRuntimeAdapter.reloadPage();
        },
    });
}

function _applyBootstrapInfo(info: GameConfigs_Provider.HttpBootstrapInfo): void {
    const disabledReactSlices = Array.isArray(info.disabledReactSlices)
        ? info.disabledReactSlices
        : [];
    const maintenanceNotice = info.maintenanceNotice ?? null;
    UiBridges_PanelOverrideRegistry.setDisabledSlices(disabledReactSlices);

    const compatibility = GameConfigs_Provider.evaluateBootstrapCompatibility?.(
        info,
        Helpers_AppEnv.getClientVersion(),
    );
    if (compatibility == null) {
        AppSessions_NetworkStore.updateState({
            disabledReactSlices : disabledReactSlices,
            maintenanceNotice   : maintenanceNotice,
        });
        return;
    }

    AppSessions_NetworkStore.updateState({
        clientCompatibilityStatus : compatibility.status,
        clientCompatibilityReason : compatibility.reason,
        requiredMinClientVersion  : compatibility.requiredMinClientVersion,
        serverProtocolVersion     : compatibility.serverProtocolVersion,
        disabledReactSlices       : disabledReactSlices,
        maintenanceNotice         : maintenanceNotice,
    });

    if (compatibility.status === "updateRecommended") {
        if (!_hasNotifiedClientUpdate) {
            if (_canShowBootstrapUiPrompts) {
                _hasNotifiedClientUpdate   = true;
                _pendingClientUpdateReason = null;
                _showClientUpdateConfirm(compatibility.reason);
            } else {
                _pendingClientUpdateReason = compatibility.reason;
            }
        }
    } else {
        _pendingClientUpdateReason = null;
    }
}

function _handleIdbHealthSnapshot(snapshot: LocalData_IndexedDbAccessor.IndexedDbHealthSnapshot): void {
    if (snapshot.needsRefresh && (!_hasNotifiedIdbNeedsRefresh)) {
        _hasNotifiedIdbNeedsRefresh = true;
        UiBridges_AppUiBridge.showConfirm({
            getTitle             : () => Lang_Utils.getText(Lang_TextType.TextType.B0025),
            getContent           : () => Lang_Utils.getText(Lang_TextType.TextType.A1082),
            showButtonClose      : true,
            preserveOnLoginReset : true,
            callback             : () => {
                _idbHealthRuntimeAdapter.reloadPage();
            },
        });
    }
    if (snapshot.isDegraded && (!_hasNotifiedIdbDegraded)) {
        _hasNotifiedIdbDegraded = true;
        try {
            UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A1083));
        } catch {
            // ignore when text table is unavailable in headless stubbed tests
        }
    }
}

function _subscribeIdbHealth(): void {
    _unsubscribeIdbHealth?.();
    _unsubscribeIdbHealth = LocalData_IndexedDbAccessor.subscribeHealth(_handleIdbHealthSnapshot);
    _handleIdbHealthSnapshot(LocalData_IndexedDbAccessor.getHealthSnapshot());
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

function _computeHealthProbeDelayMs(attempt: number): number {
    const index     = Math.min(Math.max(0, attempt), HEALTH_PROBE_BACKOFF_MS.length - 1);
    const base      = HEALTH_PROBE_BACKOFF_MS[index];
    const rawRandom = _healthProbeRuntimeAdapter.random();
    const safeRand  = Number.isFinite(rawRandom)
        ? Math.min(1, Math.max(0, rawRandom))
        : 0.5;
    const jitter    = 0.85 + safeRand * 0.3;
    return Math.max(100, Math.round(base * jitter));
}

function _clearHealthProbeTimer(): void {
    const timerId = _healthProbeTimerId;
    if (timerId != null) {
        _healthProbeTimerId = null;
        _healthProbeRuntimeAdapter.clearTimeout(timerId);
    }
}

function _stopServerHealthProbe(options: { readonly resetStoreStatus: boolean }): void {
    ++_healthProbeGeneration;
    _isHealthProbeActive        = false;
    _healthProbeAttempt         = 0;
    _healthProbeManualRequested = false;
    _clearHealthProbeTimer();

    const cancelInFlight = _cancelHealthProbeInFlight;
    _cancelHealthProbeInFlight  = null;
    _healthProbeAbortController = null;
    _healthProbeInFlight        = null;
    cancelInFlight?.();

    if (options.resetStoreStatus) {
        AppSessions_NetworkStore.updateState({
            healthProbeStatus      : "idle",
            nextHealthProbeDelayMs : null,
        });
    }
}

function _startServerHealthProbe(): void {
    if (_isHealthProbeActive) {
        return;
    }

    ++_healthProbeGeneration;
    _isHealthProbeActive        = true;
    _healthProbeAttempt         = 0;
    _healthProbeManualRequested = false;
    _clearHealthProbeTimer();

    if (_healthProbeRuntimeAdapter.isGameHidden()) {
        AppSessions_NetworkStore.updateState({
            healthProbeStatus      : "pausedHidden",
            nextHealthProbeDelayMs : null,
        });
        return;
    }

    _scheduleNextServerHealthProbe();
}

function _scheduleNextServerHealthProbe(): void {
    if (!_isHealthProbeActive) {
        return;
    }
    _clearHealthProbeTimer();

    if (_healthProbeRuntimeAdapter.isGameHidden()) {
        AppSessions_NetworkStore.updateState({
            healthProbeStatus      : "pausedHidden",
            nextHealthProbeDelayMs : null,
        });
        return;
    }

    const generation = _healthProbeGeneration;
    const delayMs    = _computeHealthProbeDelayMs(_healthProbeAttempt);
    AppSessions_NetworkStore.updateState({
        healthProbeStatus      : "probing",
        nextHealthProbeDelayMs : delayMs,
    });
    _healthProbeTimerId = _healthProbeRuntimeAdapter.setTimeout(() => {
        if (generation !== _healthProbeGeneration) {
            return;
        }
        _healthProbeTimerId = null;
        void _executeServerHealthProbe(false);
    }, delayMs);
}

async function _fetchHealthzOnce(url: string, generation: number): Promise<boolean> {
    const adapter    = _healthProbeRuntimeAdapter;
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    if (controller != null) {
        _healthProbeAbortController = controller;
    }

    let timeoutId: ReturnType<typeof globalThis.setTimeout> | null = null;
    let cancelSelf: (() => void) | null = null;

    const clearTimer = (): void => {
        if (timeoutId != null) {
            const id = timeoutId;
            timeoutId = null;
            adapter.clearTimeout(id);
        }
    };

    try {
        const requestInit: RequestInit = controller != null
            ? {
                method      : "GET",
                credentials : "omit",
                cache       : "no-store",
                signal      : controller.signal,
            }
            : {
                method      : "GET",
                credentials : "omit",
                cache       : "no-store",
            };

        const response = await new Promise<Response>((resolve, reject) => {
            let settled = false;

            const finishResolve = (value: Response): void => {
                if (settled) {
                    return;
                }
                settled = true;
                clearTimer();
                resolve(value);
            };
            const finishReject = (error: unknown): void => {
                if (settled) {
                    return;
                }
                settled = true;
                clearTimer();
                reject(error);
            };

            cancelSelf = () => {
                clearTimer();
                if (!settled) {
                    settled = true;
                    controller?.abort();
                    const abortError = new Error("Health probe cancelled.");
                    abortError.name = "AbortError";
                    reject(abortError);
                }
            };
            _cancelHealthProbeInFlight = cancelSelf;

            timeoutId = adapter.setTimeout(() => {
                timeoutId = null;
                if (settled) {
                    return;
                }
                controller?.abort();
                const timeoutError = new Error(`Health probe timed out after ${HEALTH_PROBE_TIMEOUT_MS}ms.`);
                timeoutError.name = "AbortError";
                finishReject(timeoutError);
            }, HEALTH_PROBE_TIMEOUT_MS);

            let fetchPromise: Promise<Response>;
            try {
                fetchPromise = adapter.fetchImpl(url, requestInit);
            } catch (error) {
                finishReject(error);
                return;
            }

            Promise.resolve(fetchPromise).then(finishResolve, finishReject);
        });

        if (generation !== _healthProbeGeneration) {
            return false;
        }
        if (!response.ok) {
            return false;
        }

        const body = await response.json() as unknown;
        if (generation !== _healthProbeGeneration) {
            return false;
        }
        return (body != null)
            && (typeof body === "object")
            && ((body as { status?: unknown }).status === "ok");
    } catch {
        return false;
    } finally {
        clearTimer();
        if ((controller != null) && (_healthProbeAbortController === controller)) {
            _healthProbeAbortController = null;
        }
        if ((cancelSelf != null) && (_cancelHealthProbeInFlight === cancelSelf)) {
            _cancelHealthProbeInFlight = null;
        }
    }
}

function _executeServerHealthProbe(isManual: boolean): Promise<boolean> {
    if (_healthProbeInFlight != null) {
        if (isManual) {
            _healthProbeManualRequested = true;
        }
        return _healthProbeInFlight;
    }

    _clearHealthProbeTimer();
    const generation            = _healthProbeGeneration;
    _healthProbeManualRequested = isManual;

    if (_isHealthProbeActive) {
        AppSessions_NetworkStore.updateState({
            healthProbeStatus      : "probing",
            nextHealthProbeDelayMs : null,
        });
    }

    let finished = false;
    let currentPromise: Promise<boolean> | null = null;
    const probePromise = (async (): Promise<boolean> => {
        let serverUrl: string | null | undefined;
        try {
            serverUrl = _healthProbeRuntimeAdapter.getServerUrl();
        } catch {
            serverUrl = null;
        }

        const healthUrl = Urls_Utils.deriveServerHttpUrl(serverUrl, HEALTH_PROBE_PATH);
        const isHealthy = healthUrl != null
            ? await _fetchHealthzOnce(healthUrl, generation)
            : false;

        finished = true;
        if ((currentPromise != null) && (_healthProbeInFlight === currentPromise)) {
            _healthProbeInFlight = null;
        }

        if (generation !== _healthProbeGeneration) {
            return false;
        }

        const wasManual             = _healthProbeManualRequested;
        _healthProbeManualRequested = false;

        if (isHealthy) {
            _stopServerHealthProbe({ resetStoreStatus : false });
            AppSessions_NetworkStore.updateState({
                healthProbeStatus      : "ready",
                nextHealthProbeDelayMs : null,
            });
            UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A1081));
            Networks_Manager.manualReconnect();
            return true;
        }

        if (_isHealthProbeActive) {
            if (wasManual) {
                UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A1080));
            }
            if (_healthProbeRuntimeAdapter.isGameHidden()) {
                AppSessions_NetworkStore.updateState({
                    healthProbeStatus      : "pausedHidden",
                    nextHealthProbeDelayMs : null,
                });
            } else {
                ++_healthProbeAttempt;
                _scheduleNextServerHealthProbe();
            }
        } else if (wasManual) {
            UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A1080));
        }

        return false;
    })();

    currentPromise = probePromise;
    if (!finished) {
        _healthProbeInFlight = probePromise;
    }
    return probePromise;
}

function _onGameHiddenForHealthProbe(): void {
    if (!_isHealthProbeActive) {
        return;
    }
    _clearHealthProbeTimer();
    AppSessions_NetworkStore.updateState({
        healthProbeStatus      : "pausedHidden",
        nextHealthProbeDelayMs : null,
    });
}

function _onGameShownForHealthProbe(): void {
    if (!_isHealthProbeActive) {
        return;
    }
    if (_healthProbeInFlight != null) {
        AppSessions_NetworkStore.updateState({
            healthProbeStatus      : "probing",
            nextHealthProbeDelayMs : null,
        });
        return;
    }
    void _executeServerHealthProbe(false);
}

function _onNotifyNetworkConnected(): void {
    _stopServerHealthProbe({ resetStoreStatus : true });

    const bootstrapGeneration  = _bootstrapGeneration;
    const bootstrapRefreshTask = GameConfigs_Provider.fetchHttpBootstrap?.({
        minIntervalMs : BOOTSTRAP_RECONNECT_COOLDOWN_MS,
    });
    if (bootstrapRefreshTask != null) {
        void Promise.resolve(bootstrapRefreshTask).then(
            info => {
                if ((bootstrapGeneration === _bootstrapGeneration) && (info != null)) {
                    _applyBootstrapInfo(info);
                    if (info.latestConfigVersion) {
                        GameConfigs_Provider.GameConfigResource?.ensureLoaded(info.latestConfigVersion);
                    }
                }
            },
            () => {
                // Defensive swallow; fetchHttpBootstrap already logs and resolves null.
            },
        );
    }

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
    AppSessions_UserSettingsController.handleNetworkDisconnected();
}

function _onMsgCommonServerDisconnect(): void {
    _startServerHealthProbe();
    UiBridges_AppUiBridge.showConfirm({
        getTitle             : () => Lang_Utils.getText(Lang_TextType.TextType.B0025),
        getContent           : () => Lang_Utils.getText(Lang_TextType.TextType.A1079),
        getTextForConfirm    : () => Lang_Utils.getText(Lang_TextType.TextType.B1570),
        getTextForCancel     : () => Lang_Utils.getText(Lang_TextType.TextType.B1571),
        showButtonClose      : true,
        preserveOnLoginReset : true,
        callback             : () => {
            void triggerServerHealthProbeNow();
        },
    });
}

function _syncChatOnReconnect(): void {
    const hasSyncedMessages = Chat_Store.getSnapshot?.()?.hasSyncedMessages === true;
    const isChatOpen        = UiBridges_AppUiBridge.isChatPanelOpen?.() === true;
    if ((!hasSyncedMessages) && (!isChatOpen)) {
        return;
    }
    void Chat_Gateway.reqGetAllMessages?.(undefined, { silentErrorToast : true });
    void Chat_Gateway.reqGetAllReadProgressList?.({ silentErrorToast : true });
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
        _syncChatOnReconnect();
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
        case "RwReplayList":
            void ReplayWar_Model_RwModel.ReplayIdSetResource.load(null, true);
            break;
        case "CampaignCreateCampaigns":
            void Campaigns_Mains_Provider.EnabledCampaignIdArrayResource.load(null, true);
            break;
        case "CampaignCreateMaps":
            void Campaigns_Mains_Provider.CampaignInfoResource.load(route.campaignId, true);
            void Campaigns_Mains_Provider.CampaignMapTimestampDictResource.load(route.campaignId, true);
            break;
        case "PreviewMapList":
            if (route.mode === "Atr") {
                void AutoTourneys_Mains_Provider.TourneyInfoResource.load(route.tourneyId, true);
                void AutoTourneys_Mains_Provider.FullMapInfoResource.load(route.tourneyId, true);
            }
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
        if (data?.msg.getIsAutoRelogin() === true) {
            return;
        }
        const errorCode = data?.msg.getErrorCode();
        if (
            (errorCode !== Utils_ServerErrorCode.ServerErrorCode.ExeUserSilentLogin_0000)
            && (errorCode !== Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0000)
            && (errorCode !== Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0001)
        ) {
            _resetToLogin();
        }
    }
}

function _onMsgUserLogout(data: Notifications_Mapping.Mapping["MsgUserLogout"]): void {
    Users_Model.cleanupLocalTokensForLogoutReason(data?.msg?.getReason?.());
    _resetToLogin();
}

function _resetToLogin(): void {
    ++_autoReloginGeneration;
    _hasOnceWentToLobby = false;
    Users_Model.updateOnMsgUserLogout();
    AppSessions_DomainReadModelRegistry.handleUserLogout();
    AppSessions_UserSettingsController.handleUserLogout();
    RogueLike_Mains_Provider.resetUserSaveCache();
    AppSessions_SessionDraftStore.clearAll();
    Chat_Provider.resetRefreshCooldown();
    AppSessions_AuthController.handleUserLogout();
    UiBridges_AppUiBridge.clearPendingDialogs?.({ preserveLoginReset : true });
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
