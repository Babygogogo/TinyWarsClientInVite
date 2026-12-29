import loadingIcon from "./assets/resource/assets/texture/index/loadingIcon.png";

type CoreBarrel = typeof import("./internal.ts");

const logoCon = document.getElementById("logoCon");
if (logoCon) {
    logoCon.style.backgroundImage = "url(" + loadingIcon + ")";
}

let _corePromise: Promise<CoreBarrel> | null = null;
let _loadersRegistered = false;

function _renderFallbackRetry(message: string, onRetry: () => void): void {
    const loadingText = document.getElementById("loadingTxt");
    if (!loadingText) {
        return;
    }

    const retryButton = document.createElement("button");
    retryButton.textContent = "Retry";
    retryButton.onclick = () => {
        retryButton.disabled = true;
        loadingText.replaceChildren("Retrying...");
        onRetry();
    };
    loadingText.replaceChildren(message, " ", retryButton);
}

function _loadCore(): Promise<CoreBarrel> {
    if (_corePromise != null) {
        return _corePromise;
    }
    const promise = import("./internal.ts").catch(error => {
        if (_corePromise === promise) {
            _corePromise = null;
        }
        throw error;
    });
    _corePromise = promise;
    return promise;
}

function _registerRuntimeLoaders(core: CoreBarrel): void {
    if (_loadersRegistered) {
        return;
    }
    _loadersRegistered = true;

    core.UiBridges_BoardViewFactory.registerBoardLoader(async () => {
        const { Stages_BoardRuntime } = await import("./internalBoard.ts");
        Stages_BoardRuntime.install();
    });
    core.UiBridges_LegacyRuntime.registerLegacyLoader(async () => {
        const { UiBridges_LegacyUiShell } = await import("./internalLegacy.ts");
        return UiBridges_LegacyUiShell.createLegacyRuntimeHandle();
    });
}

async function _waitForStage2Retry(core: CoreBarrel, message: string): Promise<boolean> {
    const didRender = await core.Stages_DomHost.waitForLoadingRetry(message);
    if (didRender) {
        return true;
    }
    return new Promise<boolean>(resolve => {
        if (!document.getElementById("loadingTxt")) {
            resolve(false);
            return;
        }
        _renderFallbackRetry(message, () => resolve(true));
    });
}

async function _startDefaultShell(core: CoreBarrel): Promise<void> {
    while (true) {
        try {
            const legacy = await core.UiBridges_LegacyRuntime.ensureLegacyLoaded();
            await legacy.startLegacyApp();
            return;
        } catch (error) {
            console.error("Failed to start legacy application.", error);
            if (!core.UiBridges_LegacyRuntime.isReportedLegacyChunkError(error)) {
                try {
                    core.AppSessions_ClientErrorReporter.reportBootstrapError("legacyShellStart", error);
                } catch {
                    // Ignore telemetry errors so the retry UI still renders.
                }
            }
            const shouldRetry = await _waitForStage2Retry(
                core,
                "Failed to load application. Please retry.",
            );
            if (!shouldRetry) {
                return;
            }
        }
    }
}

async function bootstrapApp(): Promise<void> {
    let core: CoreBarrel;
    try {
        core = await _loadCore();
    } catch (error) {
        console.error("Failed to load core application.", error);
        _renderFallbackRetry("Failed to load application. Please retry.", () => {
            void bootstrapApp();
        });
        return;
    }

    _registerRuntimeLoaders(core);
    await _startDefaultShell(core);
}

void bootstrapApp();
