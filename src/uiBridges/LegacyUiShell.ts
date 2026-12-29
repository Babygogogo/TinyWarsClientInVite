import {
    AppSessions_AppCore,
    AppSessions_ClientErrorReporter,
    AppSessions_LocalSettingsController,
    AppSessions_NavigationBackController,
    BaseWar_View_BwWarHudCoordinator,
    Common_Model_CommonModel,
    GamePanels_Dict,
    GamePanels_Manager,
    Lang_TextType,
    Lang_Utils,
    LocalData_Storage,
    Logger,
    Stages_BoardRuntime,
    Stages_DomHost,
    Stages_EgretHost,
    Ui_Utils_UiSizerHelpers,
    UiBridges_AppUiBridge,
    UiBridges_LegacyScenePanelSync,
    UiBridges_LegacyUiBridgeAdapter,
    UiBridges_PanelOverrideRegistry,
} from "../internalLegacy.ts";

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
let _uninstallDomHost: (() => void) | null = null;
let _releaseRenderLease: (() => void) | null = null;
let _unsubscribeSceneSync: (() => void) | null = null;
let _releaseLegacyModalBackHandler: (() => void) | null = null;

export function install(): void {
    if (_isInstalled) {
        return;
    }
    _isInstalled = true;

    _uninstallDomHost = Stages_DomHost.install();
    GamePanels_Manager.setYieldExemptPanelIds(LEGACY_YIELD_EXEMPT_PANEL_IDS);
    GamePanels_Manager.setModalExemptPanelIds(LEGACY_MODAL_EXEMPT_PANEL_IDS);
    UiBridges_LegacyUiBridgeAdapter.install();
    _unsubscribeSceneSync = UiBridges_LegacyScenePanelSync.install();
    _releaseLegacyModalBackHandler = AppSessions_NavigationBackController.setLegacyModalBackHandler(
        () => GamePanels_Manager.triggerTopLegacyModalBack(),
    );
    Stages_BoardRuntime.install();
    AppSessions_LocalSettingsController.setStageScaleApplier(scale => Stages_EgretHost.applyStageScale(scale));
    BaseWar_View_BwWarHudCoordinator.init();
    Ui_Utils_UiSizerHelpers.init();
    _releaseRenderLease = Stages_EgretHost.acquireRenderLease("legacy-ui-shell");
}

export function uninstallForTest(): void {
    if (!_isInstalled) {
        return;
    }
    _isInstalled = false;

    const releaseRenderLease = _releaseRenderLease;
    _releaseRenderLease = null;
    releaseRenderLease?.();

    BaseWar_View_BwWarHudCoordinator.uninstallForTest();

    AppSessions_LocalSettingsController.setStageScaleApplier(null);

    Stages_BoardRuntime.uninstallForTest();

    const releaseLegacyModalBackHandler = _releaseLegacyModalBackHandler;
    _releaseLegacyModalBackHandler = null;
    releaseLegacyModalBackHandler?.();

    const unsubscribeSceneSync = _unsubscribeSceneSync;
    _unsubscribeSceneSync = null;
    unsubscribeSceneSync?.();

    UiBridges_LegacyUiBridgeAdapter.uninstallForTest();

    GamePanels_Manager.setModalExemptPanelIds([]);
    GamePanels_Manager.setYieldExemptPanelIds([]);
    GamePanels_Manager.clearLegacyForegroundPanelReport();

    const uninstallDomHost = _uninstallDomHost;
    _uninstallDomHost = null;
    uninstallDomHost?.();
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
    install();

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
