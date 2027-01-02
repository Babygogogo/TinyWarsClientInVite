import loadingIcon from "./assets/resource/assets/texture/index/loadingIcon.png";

type CoreBarrel = typeof import("./internal.ts");

const logoCon = document.getElementById("logoCon");
if (logoCon) {
    logoCon.style.backgroundImage = "url(" + loadingIcon + ")";
}

const PRELOAD_RELOAD_STORAGE_KEY = "tw:vite-preload-reload-ts";
const PRELOAD_RELOAD_COOLDOWN_MS = 30_000;

let _corePromise: Promise<CoreBarrel> | null = null;
let _loadedCore: CoreBarrel | null = null;
let _loadersRegistered = false;
let _hasShownRuntimePreloadPrompt = false;
let _preloadListenerInstalled = false;

function _canTriggerStartupPreloadReload(nowMs: number): boolean {
    try {
        const raw = window.sessionStorage?.getItem(PRELOAD_RELOAD_STORAGE_KEY);
        if ((raw == null) || (raw.length === 0)) {
            return true;
        }
        const lastTs = Number(raw);
        if ((!Number.isFinite(lastTs)) || (lastTs <= 0)) {
            return true;
        }
        return (nowMs - lastTs) >= PRELOAD_RELOAD_COOLDOWN_MS;
    } catch {
        return false;
    }
}

function _markStartupPreloadReload(nowMs: number): boolean {
    try {
        const storage = window.sessionStorage;
        if (storage == null) {
            return false;
        }
        storage.setItem(PRELOAD_RELOAD_STORAGE_KEY, String(nowMs));
        return true;
    } catch {
        return false;
    }
}

function _handleVitePreloadError(event: Event): void {
    const isStartupPhase = (typeof document !== "undefined") && (document.getElementById("outLoadingLayer") != null);
    if (isStartupPhase) {
        const nowMs = Date.now();
        if (_canTriggerStartupPreloadReload(nowMs) && _markStartupPreloadReload(nowMs)) {
            event.preventDefault();
            window.location.reload();
        }
        return;
    }

    // Never call event.preventDefault() during runtime so failing dynamic import()
    // rejects normally and triggers BoardViewFactory / LegacyRuntime error states & telemetry.
    if (_hasShownRuntimePreloadPrompt || (_loadedCore == null)) {
        return;
    }
    _hasShownRuntimePreloadPrompt = true;
    _loadedCore.UiBridges_AppUiBridge.showConfirm({
        getTitle             : () => "Update Available / 发现新版本",
        getContent           : () => "New version assets are available. Refresh this page to continue?\n检测到新版本资源，是否刷新页面以继续？",
        showButtonClose      : true,
        preserveOnLoginReset : true,
        callback             : () => {
            window.location.reload();
        },
    });
}

function _installVitePreloadErrorHandler(): void {
    if (_preloadListenerInstalled || (typeof window === "undefined")) {
        return;
    }
    _preloadListenerInstalled = true;
    window.addEventListener("vite:preloadError", _handleVitePreloadError);
}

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
    const promise = import("./internal.ts").then(
        core => {
            _loadedCore = core;
            return core;
        },
        error => {
            if (_corePromise === promise) {
                _corePromise = null;
            }
            throw error;
        },
    );
    _corePromise = promise;
    return promise;
}

function _registerRuntimeLoaders(core: CoreBarrel): void {
    if (_loadersRegistered) {
        return;
    }
    _loadersRegistered = true;

    core.UiBridges_BoardViewFactory.registerBoardLoader(async () => {
        const boardModule = await import("./internalBoard.ts");
        await boardModule.Stages_EgretHost?.ensureBoardReady?.();
        boardModule.Stages_BoardRuntime.install();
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

async function _startReactShell(core: CoreBarrel): Promise<void> {
    while (true) {
        try {
            const { startReactApp } = await import("./react/shell/mountReactApp.tsx");
            await startReactApp();
            return;
        } catch (error) {
            console.error("Failed to start React application.", error);
            try {
                core.AppSessions_ClientErrorReporter.reportBootstrapError("reactShellStart", error);
            } catch {
                // Ignore telemetry errors so the retry UI still renders.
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

function _resolveUiEntryMode(): "legacy" | "react" {
    if ((typeof window === "undefined") || (window.location == null) || (typeof URLSearchParams !== "function")) {
        return "legacy";
    }
    const mode = new URLSearchParams(window.location.search).get("ui")?.trim().toLowerCase();
    if (mode === "react") {
        return "react";
    }
    return "legacy";
}

function _isDevGalleryRequested(): boolean {
    if ((typeof window === "undefined") || (window.location == null)) {
        return false;
    }
    const params = new URLSearchParams(window.location.search);
    return (params.get("gallery") === "1") || (params.get("ui") === "gallery");
}

async function bootstrapApp(): Promise<void> {
    if ((typeof import.meta.env !== "undefined") && import.meta.env.DEV && _isDevGalleryRequested()) {
        const { mountDevGallery } = await import("./react/dev/mountDevGallery.tsx");
        await mountDevGallery();
        return;
    }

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
    if (_resolveUiEntryMode() === "react") {
        await _startReactShell(core);
        return;
    }
    await _startDefaultShell(core);
}

_installVitePreloadErrorHandler();
void bootstrapApp();
