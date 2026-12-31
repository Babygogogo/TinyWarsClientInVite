import {
    AppSessions_AppCore,
    AppSessions_ClientErrorReporter,
    AppSessions_LocalSettingsController,
    AppSessions_NavigationBackController,
    type AppSessions_NavigationTypes,
    BaseWar_View_BwWarHudCoordinator,
    Common_Model_CommonModel,
    GamePanels_Dict,
    GamePanels_Manager,
    type GamePanels_Types,
    Helpers_InputGate,
    Lang_TextType,
    Lang_Utils,
    LocalData_Storage,
    Logger,
    ResManager,
    Stages_BoardHost,
    Stages_DomHost,
    Stages_EgretHost,
    Stages_StageManager,
    UiBridges_AppUiBridge,
    type UiBridges_LegacyRuntime,
    UiBridges_LegacyScenePanelSync,
    UiBridges_LegacyUiBridgeAdapter,
    UiBridges_PanelOverrideRegistry,
    Ui_Components_UiTextInput,
} from "../internalLegacy.ts";
import allSkinsUrl from "../assets/resource/AllSkins.json?url&no-inline";

function _registerLegacySkinsUrl(): void {
    ResManager.setLegacySkinsUrl(allSkinsUrl);
}

_registerLegacySkinsUrl();

export type LegacyShellMode = UiBridges_LegacyRuntime.LegacyShellMode;
export type LegacyShellInstallOptions = UiBridges_LegacyRuntime.LegacyShellInstallOptions;

export const LEGACY_YIELD_EXEMPT_PANEL_IDS: readonly string[] = Object.freeze([
    "BroadcastPanel",
]);

export const LEGACY_MODAL_EXEMPT_PANEL_IDS: readonly string[] = Object.freeze([
    "MpwTopPanel",
    "MpwSidePanel",
    "SpwTopPanel",
    "SpwSidePanel",
    "RwTopPanel",
    "HrwTopPanel",
    "MeTopPanel",
    "ActionPlannerPanel",
    "BwTileBriefPanel",
    "BwUnitBriefPanel",
    "BwDamagePreviewPanel",
    "LobbyTopPanel",
    "LobbyBottomPanel",
    "LobbyTopRightPanel",
    "BroadcastPanel",
    "UserLoginPanel",
]);

type PromiseResult<T> =
    | { readonly ok: true; readonly value: T }
    | { readonly ok: false; readonly error: unknown };

let _isInstalled = false;
let _installedMode: UiBridges_LegacyRuntime.LegacyShellMode | null = null;
let _ownsDomHost = false;
let _uninstallDomHost: (() => void) | null = null;
let _releaseRenderLease: (() => void) | null = null;
let _unsubscribeActiveLegacyPanelCount: (() => void) | null = null;
let _unsubscribeSceneSync: (() => void) | null = null;
let _releaseLegacyModalBackHandler: (() => void) | null = null;
let _unsubscribePointerBlocked: (() => void) | null = null;
let _removeReactFocusInListener: (() => void) | null = null;
let _installedUiBridgeAdapter = false;
let _installedWarHudCoordinator = false;
let _hybridWarHudCoordinatorActive = false;
let _installedStageScaleApplier = false;
let _shouldManageScreenAdapterMode = false;
let _savedHybridScreenAdapterMode: Stages_StageManager.ScreenAdapterMode | null = null;
let _savedHybridCameraSnapshot: Stages_BoardHost.BoardCameraSnapshot | null = null;

export function getInstalledMode(): UiBridges_LegacyRuntime.LegacyShellMode | null {
    return _installedMode;
}

function _blurActiveLegacyInputSafely(): void {
    Ui_Components_UiTextInput?.blurActiveInput?.();
}

function _isNodeInsideRoot(root: HTMLElement | null, target: EventTarget): boolean {
    if (root == null) {
        return false;
    }
    if (target === root) {
        return true;
    }
    return (typeof root.contains === "function") && root.contains(target as Node);
}

function _isEventTargetInsideReactRoots(target: EventTarget | null): boolean {
    if (target == null) {
        return false;
    }
    return _isNodeInsideRoot(Stages_DomHost.getUiRoot(), target)
        || _isNodeInsideRoot(Stages_DomHost.getModalRoot(), target);
}

function _restoreHybridScreenAdapterMode(): void {
    const savedMode   = _savedHybridScreenAdapterMode;
    const savedCamera = _savedHybridCameraSnapshot;
    _savedHybridScreenAdapterMode = null;
    _savedHybridCameraSnapshot    = null;
    if (savedMode == null) {
        return;
    }
    Stages_EgretHost.setScreenAdapterMode(savedMode);
    Stages_BoardHost.restoreCameraSnapshot(savedCamera);
}

function _syncHybridRuntimeState(activeLegacyPanelCount: number): void {
    if (activeLegacyPanelCount > 0) {
        if (_shouldManageScreenAdapterMode && (_savedHybridScreenAdapterMode == null)) {
            const currentMode = Stages_StageManager.getScreenAdapterMode();
            if (currentMode !== "legacyScaled") {
                _savedHybridScreenAdapterMode = currentMode;
                _savedHybridCameraSnapshot    = Stages_BoardHost.captureCameraSnapshot();
                Stages_EgretHost.applyStageScale(LocalData_Storage.getStageScale());
                Stages_EgretHost.setScreenAdapterMode("legacyScaled");
            }
        }
        if (_releaseRenderLease == null) {
            _releaseRenderLease = Stages_EgretHost.acquireRenderLease("legacy-ui-hybrid");
        }
        return;
    }

    const releaseRenderLease = _releaseRenderLease;
    _releaseRenderLease = null;
    releaseRenderLease?.();
    _restoreHybridScreenAdapterMode();
}

export function install(options?: UiBridges_LegacyRuntime.LegacyShellInstallOptions): void {
    _registerLegacySkinsUrl();
    if (_isInstalled) {
        return;
    }

    const mode                                = options?.mode ?? "full";
    const isFull                              = mode === "full";
    const shouldInstallDomHost                = options?.installDomHost ?? isFull;
    const shouldInstallSceneSync              = options?.installSceneSync ?? isFull;
    const shouldInstallUiBridgeAdapter        = options?.installUiBridgeAdapter ?? true;
    const shouldInstallWarHudCoordinator      = options?.installWarHudCoordinator ?? isFull;
    const shouldInstallLegacyModalBackHandler = options?.installLegacyModalBackHandler ?? true;
    const shouldInstallStageScaleApplier      = options?.installStageScaleApplier ?? isFull;
    const shouldManageScreenAdapterMode       = options?.manageScreenAdapterMode ?? (!isFull);

    _isInstalled                   = true;
    _installedMode                 = mode;
    _shouldManageScreenAdapterMode = shouldManageScreenAdapterMode;

    if (shouldInstallDomHost && (!Stages_DomHost.isInstalled())) {
        _uninstallDomHost = Stages_DomHost.install();
        _ownsDomHost      = true;
    } else {
        _uninstallDomHost = null;
        _ownsDomHost      = false;
    }

    GamePanels_Manager.setYieldExemptPanelIds(LEGACY_YIELD_EXEMPT_PANEL_IDS);
    GamePanels_Manager.setModalExemptPanelIds(LEGACY_MODAL_EXEMPT_PANEL_IDS);

    if (shouldInstallUiBridgeAdapter) {
        UiBridges_LegacyUiBridgeAdapter.install();
        _installedUiBridgeAdapter = true;
    }
    if (shouldInstallSceneSync) {
        _unsubscribeSceneSync = UiBridges_LegacyScenePanelSync.install();
    }
    if (shouldInstallLegacyModalBackHandler) {
        _releaseLegacyModalBackHandler = AppSessions_NavigationBackController.setLegacyModalBackHandler(
            () => GamePanels_Manager.triggerTopLegacyModalBack(),
        );
    }
    if (shouldInstallStageScaleApplier) {
        AppSessions_LocalSettingsController.setStageScaleApplier(scale => Stages_EgretHost.applyStageScale(scale));
        _installedStageScaleApplier = true;
    }
    if (shouldInstallWarHudCoordinator) {
        BaseWar_View_BwWarHudCoordinator.init();
        _installedWarHudCoordinator = true;
    }

    _unsubscribePointerBlocked = Helpers_InputGate.subscribePointerBlocked(isBlocked => {
        if (_isInstalled && isBlocked) {
            _blurActiveLegacyInputSafely();
        }
    });
    if (Helpers_InputGate.isPointerBlocked()) {
        _blurActiveLegacyInputSafely();
    }
    if ((typeof document !== "undefined") && (typeof document.addEventListener === "function")) {
        const onDocumentFocusIn = (event: FocusEvent): void => {
            if (_isInstalled && _isEventTargetInsideReactRoots(event?.target ?? null)) {
                _blurActiveLegacyInputSafely();
            }
        };
        document.addEventListener("focusin", onDocumentFocusIn, true);
        let isRemoved = false;
        _removeReactFocusInListener = () => {
            if (isRemoved) {
                return;
            }
            isRemoved = true;
            if (typeof document.removeEventListener === "function") {
                document.removeEventListener("focusin", onDocumentFocusIn, true);
            }
        };
    }

    if (isFull) {
        _releaseRenderLease = Stages_EgretHost.acquireRenderLease("legacy-ui-shell");
    } else {
        _unsubscribeActiveLegacyPanelCount = GamePanels_Manager.subscribeActiveLegacyPanelCount(count => {
            if (_isInstalled && (_installedMode === "hybrid")) {
                _syncHybridRuntimeState(count);
            }
        });
        _syncHybridRuntimeState(GamePanels_Manager.getActiveLegacyPanelCount());
    }
}

export function uninstallForTest(): void {
    if (!_isInstalled) {
        _syncHybridWarHudCoordinator(false);
        return;
    }
    _isInstalled   = false;
    _installedMode = null;

    const unsubscribePointerBlocked = _unsubscribePointerBlocked;
    _unsubscribePointerBlocked = null;
    unsubscribePointerBlocked?.();

    const removeReactFocusInListener = _removeReactFocusInListener;
    _removeReactFocusInListener = null;
    removeReactFocusInListener?.();

    _blurActiveLegacyInputSafely();

    const unsubscribeActiveLegacyPanelCount = _unsubscribeActiveLegacyPanelCount;
    _unsubscribeActiveLegacyPanelCount = null;
    unsubscribeActiveLegacyPanelCount?.();

    const releaseRenderLease = _releaseRenderLease;
    _releaseRenderLease = null;
    releaseRenderLease?.();

    _restoreHybridScreenAdapterMode();
    _shouldManageScreenAdapterMode = false;

    if (_installedWarHudCoordinator) {
        _installedWarHudCoordinator = false;
        BaseWar_View_BwWarHudCoordinator.uninstallForTest();
    }
    _syncHybridWarHudCoordinator(false);

    if (_installedStageScaleApplier) {
        _installedStageScaleApplier = false;
        AppSessions_LocalSettingsController.setStageScaleApplier(null);
    }

    const releaseLegacyModalBackHandler = _releaseLegacyModalBackHandler;
    _releaseLegacyModalBackHandler = null;
    releaseLegacyModalBackHandler?.();

    const unsubscribeSceneSync = _unsubscribeSceneSync;
    _unsubscribeSceneSync = null;
    unsubscribeSceneSync?.();

    if (_installedUiBridgeAdapter) {
        _installedUiBridgeAdapter = false;
        UiBridges_LegacyUiBridgeAdapter.uninstallForTest();
    }

    GamePanels_Manager.setModalExemptPanelIds([]);
    GamePanels_Manager.setYieldExemptPanelIds([]);
    GamePanels_Manager.clearLegacyForegroundPanelReport();

    const ownsDomHost      = _ownsDomHost;
    const uninstallDomHost = _uninstallDomHost;
    _ownsDomHost      = false;
    _uninstallDomHost = null;
    if (ownsDomHost) {
        uninstallDomHost?.();
    }
}

export async function ensureLegacyEmbeddedReady(
    options?: Omit<UiBridges_LegacyRuntime.LegacyShellInstallOptions, "mode">,
): Promise<void> {
    _registerLegacySkinsUrl();
    install({
        ...options,
        mode : "hybrid",
    });
    await Stages_EgretHost.ensureLegacyUiReady();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- PanelConfig<T> is invariant in OpenData; heterogeneous lookup by dynamic panelId.
type AnyPanelConfig = GamePanels_Types.PanelConfig<any>;

function _getPanelConfigById(panelId: string): AnyPanelConfig | null {
    if (!panelId) {
        return null;
    }
    const dict = GamePanels_Dict.getDict() as unknown as Record<string, AnyPanelConfig | undefined>;
    return Object.prototype.hasOwnProperty.call(dict, panelId)
        ? (dict[panelId] ?? null)
        : null;
}

export async function openPanelById(panelId: string, openData: unknown): Promise<boolean> {
    _registerLegacySkinsUrl();
    const config = _getPanelConfigById(panelId);
    if (config == null) {
        Logger.warn(`LegacyUiShell.openPanelById() unknown panelId: ${panelId}`);
        return false;
    }
    if (!Stages_EgretHost.isBooted()) {
        await Stages_EgretHost.ensureLegacyUiReady();
    }
    await GamePanels_Manager.openPanel(config, openData);
    return true;
}

export async function closePanelById(panelId: string): Promise<boolean> {
    const config = _getPanelConfigById(panelId);
    if (config == null) {
        Logger.warn(`LegacyUiShell.closePanelById() unknown panelId: ${panelId}`);
        return false;
    }
    await GamePanels_Manager.closePanel(config);
    return true;
}

export function checkIsPanelOpenById(panelId: string): boolean {
    const config = _getPanelConfigById(panelId);
    return (config != null) && GamePanels_Manager.checkIsPanelOpen(config);
}

function _needsWarHudCoordinator(route: AppSessions_NavigationTypes.MainRoute): boolean {
    return (route.type === "MultiPlayerWar")
        || (route.type === "SinglePlayerWar")
        || (route.type === "ReplayWar")
        || (route.type === "HalfwayReplayWar");
}

function _syncHybridWarHudCoordinator(shouldBeActive: boolean): void {
    // In "full" mode, install() owns the coordinator globally for the whole app lifetime.
    if (_installedWarHudCoordinator) {
        return;
    }
    if (shouldBeActive && (!_hybridWarHudCoordinatorActive)) {
        BaseWar_View_BwWarHudCoordinator.init();
        _hybridWarHudCoordinatorActive = true;
    } else if ((!shouldBeActive) && _hybridWarHudCoordinatorActive) {
        _hybridWarHudCoordinatorActive = false;
        BaseWar_View_BwWarHudCoordinator.uninstallForTest();
    }
}

export async function syncHybridSceneRoute(
    route: AppSessions_NavigationTypes.MainRoute,
): Promise<boolean> {
    _registerLegacySkinsUrl();
    if ((_installedMode == null) || (!Stages_EgretHost.isBooted())) {
        await ensureLegacyEmbeddedReady();
    }
    const needsCoordinator = _needsWarHudCoordinator(route);
    if (!needsCoordinator) {
        _syncHybridWarHudCoordinator(false);
    }
    const didSync = UiBridges_LegacyScenePanelSync.syncRoute(route);
    _syncHybridWarHudCoordinator(needsCoordinator && didSync);
    return didSync;
}

export async function clearHybridScene(): Promise<void> {
    _blurActiveLegacyInputSafely();
    _syncHybridWarHudCoordinator(false);
    await UiBridges_LegacyScenePanelSync.clearScene();
}

export function createLegacyRuntimeHandle(): UiBridges_LegacyRuntime.LegacyRuntimeHandle {
    return Object.freeze({
        startLegacyApp            : startLegacyApp,
        install                   : install,
        uninstallForTest          : uninstallForTest,
        getInstalledMode          : getInstalledMode,
        ensureLegacyEmbeddedReady : ensureLegacyEmbeddedReady,
        openPanelById             : openPanelById,
        closePanelById            : closePanelById,
        checkIsPanelOpenById      : checkIsPanelOpenById,
        syncHybridSceneRoute      : syncHybridSceneRoute,
        clearHybridScene          : clearHybridScene,
    });
}

export async function runWithLegacyClipboardGesture(
    action: () => Promise<void> | void,
): Promise<void> {
    if (
        Common_Model_CommonModel.getIsTransparentTouchLayerTouched()
        || UiBridges_PanelOverrideRegistry.hasOverride("CommonConfirmPanel")
    ) {
        await action();
        return;
    }

    Stages_DomHost.armLegacyTransparentTouchLayer();
    const finish = async (invokeAction: boolean): Promise<void> => {
        Stages_DomHost.disarmLegacyTransparentTouchLayer();
        Common_Model_CommonModel.setIsTransparentTouchLayerTouched(true);
        if (invokeAction) {
            await action();
        }
    };

    try {
        await GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getContent        : () => Lang_Utils.getText(Lang_TextType.TextType.A0979),
            getTextForConfirm : () => Lang_Utils.getText(Lang_TextType.TextType.B0026),
            getTextForCancel  : () => Lang_Utils.getText(Lang_TextType.TextType.B0026),
            showButtonClose   : false,
            callback          : () => finish(true),
            callbackOnCancel  : () => finish(true),
            callbackOnClose   : () => {
                Stages_DomHost.disarmLegacyTransparentTouchLayer();
            },
        });
    } catch (error) {
        Stages_DomHost.disarmLegacyTransparentTouchLayer();
        throw error;
    }
}

export async function loadLegacyMainResourcesWithRetry(): Promise<boolean> {
    while (true) {
        try {
            await Stages_EgretHost.ensureLegacyMainResourcesReady();
            AppSessions_AppCore.setUiReady(true);
            return true;
        } catch (error) {
            AppSessions_ClientErrorReporter.reportBootstrapError("legacyMainResources", error);
            Logger.warn("LegacyUiShell.loadLegacyMainResourcesWithRetry() failed.", error);
            const shouldRetry = await UiBridges_AppUiBridge.confirmAsync({
                getContent        : () => "Failed to load main resources. Retry now?",
                getTextForConfirm : () => "Retry",
            });
            if (!shouldRetry) {
                Logger.warn("LegacyUiShell.loadLegacyMainResourcesWithRetry() cancelled by user.");
                return false;
            }
        }
    }
}

export async function startLegacyApp(): Promise<void> {
    _registerLegacySkinsUrl();
    install({ mode : "full" });

    let didInitialLegacyUiFail = false;
    const legacyUiReadyPromise = _wrapPromiseResult(Stages_EgretHost.ensureLegacyUiReady(), () => {
        didInitialLegacyUiFail = true;
    });
    let didLangTextFail = false;
    let didApplyStageScale = false;

    await AppSessions_AppCore.bootstrap({
        requireUiReadyForLobby : true,
        onLangTextError        : error => {
            didLangTextFail = true;
            _handleLangTextError(error);
        },
        onStorageReady : async () => {
            if (didInitialLegacyUiFail && !Stages_EgretHost.isBooted()) {
                return;
            }
            try {
                await Stages_EgretHost.boot();
                Stages_EgretHost.applyStageScale(LocalData_Storage.getStageScale());
                didApplyStageScale = true;
            } catch (error) {
                console.error("Failed to boot EgretHost during onStorageReady.", error);
            }
        },
        onBeforeFirstLoginScene : async () => {
            await _waitForLegacyUiReadyWithRetry(legacyUiReadyPromise);
            if (!didApplyStageScale) {
                Stages_EgretHost.applyStageScale(LocalData_Storage.getStageScale());
                didApplyStageScale = true;
            }
            Stages_DomHost.dismissLoadingOverlay();
        },
    });
    if (didLangTextFail) {
        return;
    }

    await loadLegacyMainResourcesWithRetry();
}

function _wrapPromiseResult<T>(
    promise: Promise<T>,
    onError?: (error: unknown) => void,
): Promise<PromiseResult<T>> {
    return promise.then(
        value => ({ ok : true, value : value }),
        error => {
            onError?.(error);
            return { ok : false, error : error };
        },
    );
}

async function _waitForLegacyUiReadyWithRetry(initialPromise: Promise<PromiseResult<unknown>>): Promise<void> {
    let result = await initialPromise;
    while (!result.ok) {
        AppSessions_ClientErrorReporter.reportBootstrapError("legacyUiResources", result.error);
        console.error("Failed to load legacy UI resources.", result.error);
        const didRetry = await Stages_DomHost.waitForLoadingRetry("Failed to load UI resources. Please retry.");
        if (!didRetry) {
            throw result.error;
        }

        result = await _wrapPromiseResult(Stages_EgretHost.ensureLegacyUiReady());
    }
}

function _handleLangTextError(error: unknown): void {
    console.error("Failed to load CommonText.", error);
    const didRender = Stages_DomHost.showLoadingReloadRetry("Failed to load language resources. Please retry.");
    if (!didRender) {
        throw error;
    }
}
