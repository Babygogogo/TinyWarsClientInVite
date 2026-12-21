import {
    AppSessions_AppCore,
    AppSessions_LocalSettingsController,
    BaseWar_View_BwWarHudCoordinator,
    LocalData_Storage,
    Logger,
    Stages_BoardHost,
    Stages_EgretHost,
    Stages_MapPreviewHost,
    Ui_Utils_UiSizerHelpers,
    UiBridges_AppUiBridge,
    UiBridges_LegacyScenePanelSync,
    UiBridges_LegacyUiBridgeAdapter,
} from "../internalLegacy.ts";

type PromiseResult<T> =
    | { readonly ok: true; readonly value: T }
    | { readonly ok: false; readonly error: unknown };

let _isInstalled = false;
let _releaseRenderLease: (() => void) | null = null;
let _unsubscribeSceneSync: (() => void) | null = null;
let _unsubscribeBoardHost: (() => void) | null = null;
let _unsubscribeMapPreviewHost: (() => void) | null = null;

export function install(): void {
    if (_isInstalled) {
        return;
    }
    _isInstalled = true;

    UiBridges_LegacyUiBridgeAdapter.install();
    _unsubscribeSceneSync = UiBridges_LegacyScenePanelSync.install();
    _unsubscribeBoardHost = Stages_BoardHost.install();
    _unsubscribeMapPreviewHost = Stages_MapPreviewHost.install();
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

    const unsubscribeMapPreviewHost = _unsubscribeMapPreviewHost;
    _unsubscribeMapPreviewHost = null;
    unsubscribeMapPreviewHost?.();

    AppSessions_LocalSettingsController.setStageScaleApplier(null);

    const unsubscribeBoardHost = _unsubscribeBoardHost;
    _unsubscribeBoardHost = null;
    unsubscribeBoardHost?.();

    const unsubscribeSceneSync = _unsubscribeSceneSync;
    _unsubscribeSceneSync = null;
    unsubscribeSceneSync?.();
}

export async function loadLegacyMainResourcesWithRetry(): Promise<boolean> {
    while (true) {
        try {
            await Stages_EgretHost.ensureLegacyMainResourcesReady();
            AppSessions_AppCore.setUiReady(true);
            return true;
        } catch (error) {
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
        preventBrowserBack     : true,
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
            _removeLoadingDom();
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
        console.error("Failed to load legacy UI resources.", result.error);
        const doc = typeof document !== "undefined" ? document : null;
        const loadingText = doc?.getElementById("loadingTxt") ?? null;
        if (!loadingText) {
            throw result.error;
        }

        await new Promise<void>(resolve => {
            const retryButton = doc!.createElement("button");
            retryButton.textContent = "Retry";
            retryButton.onclick = () => {
                retryButton.disabled = true;
                loadingText.replaceChildren("Retrying...");
                resolve();
            };
            loadingText.replaceChildren("Failed to load UI resources. Please retry. ", retryButton);
        });

        result = await _wrapPromiseResult(Stages_EgretHost.ensureLegacyUiReady());
    }
}

function _handleLangTextError(error: unknown): void {
    console.error("Failed to load CommonText.", error);
    const doc = typeof document !== "undefined" ? document : null;
    const loadingText = doc?.getElementById("loadingTxt") ?? null;
    if (!loadingText) {
        throw error;
    }

    const retryButton = doc!.createElement("button");
    retryButton.textContent = "Retry";
    retryButton.onclick = () => {
        if (typeof window !== "undefined") {
            window.location.reload();
        }
    };
    loadingText.replaceChildren("Failed to load language resources. Please retry. ", retryButton);
}

function _removeLoadingDom(): void {
    const doc = typeof document !== "undefined" ? document : null;
    if (doc) {
        const outLoadingLayer = doc.getElementById("outLoadingLayer");
        if (outLoadingLayer) {
            outLoadingLayer.parentNode?.removeChild(outLoadingLayer);
        }
    }
}
