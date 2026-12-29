import {
    AppSessions_BlockStore,
    AppSessions_NavigationOverlayCoordinator,
    AppSessions_NavigationStore,
    type AppSessions_NavigationTypes,
    Lang_TextType,
    Lang_Utils,
    Logger,
    Sounds_Constants,
    Sounds_SoundPlayer,
    UiBridges_AppUiBridge,
    UiBridges_CanvasSurfaceBridge,
    UiBridges_MapPreviewBridge,
} from "../internal.ts";

export const ROOT_EXIT_WINDOW_MS = 2000;
export const SENTINEL_STATE: Readonly<{ readonly __twBackSentinel : true }> = Object.freeze({ __twBackSentinel : true });

export type SentinelState = "inactive" | "armed" | "awaitingSecondExit";

export type LegacyModalBackHandler = () => AppSessions_NavigationTypes.LegacyModalBackResult;

export type WarBackResult = "consumed" | "blocked" | "none";

export type WarBackHandler = (source: AppSessions_NavigationTypes.BackSource) => WarBackResult;

export interface NavigationBackControllerInstallOptions {
    readonly enableBrowserBackSentinel? : boolean;
}

export interface BackRequestOverrides {
    readonly closeMapPreview?          : () => void;
    readonly getNavigationSnapshot?    : () => AppSessions_NavigationTypes.NavigationSnapshot;
    readonly getCanvasSurfaceSnapshot? : () => UiBridges_CanvasSurfaceBridge.CanvasSurfaceSnapshot;
    readonly getBlockSnapshot?         : () => AppSessions_BlockStore.BlockStoreSnapshot;
}

export interface NavigationBackControllerRuntimeAdapter {
    pushSentinel             : (state: Readonly<Record<string, unknown>>) => void;
    addPopStateListener      : (listener: () => void) => () => void;
    bindWindowBackHook       : (handler: () => boolean) => () => void;
    setTimer                 : (callback: () => void, delayMs: number) => unknown;
    clearTimer               : (timerId: unknown) => void;
    showToast                : (text: string) => void;
    getRootExitWarningText   : () => string;
    playCancelSfx            : () => void;
    closeMapPreview          : () => void;
    getNavigationSnapshot    : () => AppSessions_NavigationTypes.NavigationSnapshot;
    subscribeNavigation      : (listener: (snapshot: AppSessions_NavigationTypes.NavigationSnapshot) => void) => () => void;
    getCanvasSurfaceSnapshot : () => UiBridges_CanvasSurfaceBridge.CanvasSurfaceSnapshot;
    subscribeCanvasSurface   : (listener: (snapshot: UiBridges_CanvasSurfaceBridge.CanvasSurfaceSnapshot) => void) => () => void;
    getBlockSnapshot         : () => AppSessions_BlockStore.BlockStoreSnapshot;
    subscribeBlock           : (listener: (snapshot: AppSessions_BlockStore.BlockStoreSnapshot) => void) => () => void;
}

const _defaultRuntimeAdapter: NavigationBackControllerRuntimeAdapter = {
    pushSentinel : (state) => {
        if (
            (typeof window !== "undefined")
            && (window.location != null)
            && (window.history != null)
            && (typeof window.history.pushState === "function")
        ) {
            window.history.pushState(state, "", window.location.href);
        }
    },
    addPopStateListener : (listener) => {
        if ((typeof window === "undefined") || (typeof window.addEventListener !== "function")) {
            return () => {};
        }
        window.addEventListener("popstate", listener, false);
        let isRemoved = false;
        return () => {
            if (isRemoved) {
                return;
            }
            isRemoved = true;
            if (typeof window.removeEventListener === "function") {
                window.removeEventListener("popstate", listener, false);
            }
        };
    },
    bindWindowBackHook : (handler) => {
        if (typeof window === "undefined") {
            return () => {};
        }
        window.TW_HANDLE_BACK_BUTTON = handler;
        let isReleased = false;
        return () => {
            if (isReleased) {
                return;
            }
            isReleased = true;
            if ((typeof window !== "undefined") && (window.TW_HANDLE_BACK_BUTTON === handler)) {
                delete window.TW_HANDLE_BACK_BUTTON;
            }
        };
    },
    setTimer                 : (callback, delayMs) => setTimeout(callback, delayMs),
    clearTimer               : (timerId) => clearTimeout(timerId as ReturnType<typeof setTimeout>),
    showToast                : (text) => UiBridges_AppUiBridge.showToast(text),
    getRootExitWarningText   : () => Lang_Utils.getText(Lang_TextType.TextType.A0194),
    playCancelSfx            : () => Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01),
    closeMapPreview          : () => UiBridges_MapPreviewBridge.close(),
    getNavigationSnapshot    : () => AppSessions_NavigationStore.getSnapshot(),
    subscribeNavigation      : (listener) => AppSessions_NavigationStore.subscribe(listener),
    getCanvasSurfaceSnapshot : () => UiBridges_CanvasSurfaceBridge.getSnapshot(),
    subscribeCanvasSurface   : (listener) => UiBridges_CanvasSurfaceBridge.subscribe(listener),
    getBlockSnapshot         : () => AppSessions_BlockStore.getSnapshot(),
    subscribeBlock           : (listener) => AppSessions_BlockStore.subscribe(listener),
};

let _runtimeAdapter         : NavigationBackControllerRuntimeAdapter = _defaultRuntimeAdapter;
let _legacyModalBackHandler : LegacyModalBackHandler | null = null;
let _warBackHandler         : WarBackHandler | null = null;
let _sentinelState          : SentinelState = "inactive";
let _exitWindowTimer        : unknown = null;
let _uninstallSentinel      : (() => void) | null = null;
let _uninstall              : (() => void) | null = null;

function _clearExitWindowTimer(): void {
    if (_exitWindowTimer == null) {
        return;
    }
    const timerId = _exitWindowTimer;
    _exitWindowTimer = null;
    _runtimeAdapter.clearTimer(timerId);
}

function _rearmSentinel(): void {
    _clearExitWindowTimer();
    _sentinelState = "armed";
    _runtimeAdapter.pushSentinel(SENTINEL_STATE);
}

function _hasNonRootOrActiveFloatingUi(): boolean {
    const navSnapshot = _runtimeAdapter.getNavigationSnapshot();
    const surfaceSnapshot = _runtimeAdapter.getCanvasSurfaceSnapshot();
    const blockSnapshot = _runtimeAdapter.getBlockSnapshot();
    const resolution = AppSessions_NavigationOverlayCoordinator.resolveCrossStackModalState(
        navSnapshot,
        surfaceSnapshot,
        blockSnapshot,
    );
    return (!AppSessions_NavigationStore.isRootRoute(navSnapshot.currentRoute))
        || resolution.hasActiveFloatingUi;
}

function _invokeLegacyModalBackHandler(): AppSessions_NavigationTypes.BackResult {
    if (_legacyModalBackHandler == null) {
        return "blocked";
    }
    let legacyResult: AppSessions_NavigationTypes.LegacyModalBackResult;
    try {
        legacyResult = _legacyModalBackHandler();
    } catch (error) {
        Logger.warn("NavigationBackController legacyModalBackHandler threw.", error);
        return "blocked";
    }
    return legacyResult === "consumed" ? "consumed" : "blocked";
}

function _onStateChangedForSentinel(): void {
    if ((_uninstallSentinel == null) || (_sentinelState !== "awaitingSecondExit")) {
        return;
    }
    if (_hasNonRootOrActiveFloatingUi()) {
        _rearmSentinel();
    }
}

function _onBrowserPopState(): void {
    const result = requestBack("browserPopState");
    if (result === "rootWarning") {
        _clearExitWindowTimer();
        _sentinelState = "awaitingSecondExit";
        _runtimeAdapter.showToast(_runtimeAdapter.getRootExitWarningText());
        _exitWindowTimer = _runtimeAdapter.setTimer(() => {
            _exitWindowTimer = null;
            if ((_uninstallSentinel != null) && (_sentinelState === "awaitingSecondExit")) {
                _rearmSentinel();
            }
        }, ROOT_EXIT_WINDOW_MS);
        return;
    }

    if (result === "exitAllowed") {
        _clearExitWindowTimer();
        _sentinelState = "inactive";
        return;
    }

    _rearmSentinel();
}

export function setLegacyModalBackHandler(handler: LegacyModalBackHandler | null): () => void {
    _legacyModalBackHandler = handler;
    if (handler == null) {
        return () => {};
    }

    let isReleased = false;
    return () => {
        if (isReleased) {
            return;
        }
        isReleased = true;
        if (_legacyModalBackHandler === handler) {
            _legacyModalBackHandler = null;
        }
    };
}

export function setWarBackHandler(handler: WarBackHandler | null): () => void {
    _warBackHandler = handler;
    if (handler == null) {
        return () => {};
    }

    let isReleased = false;
    return () => {
        if (isReleased) {
            return;
        }
        isReleased = true;
        if (_warBackHandler === handler) {
            _warBackHandler = null;
        }
    };
}

export function requestBack(
    source     : AppSessions_NavigationTypes.BackSource,
    overrides? : BackRequestOverrides,
): AppSessions_NavigationTypes.BackResult {
    const getSurface = overrides?.getCanvasSurfaceSnapshot ?? _runtimeAdapter.getCanvasSurfaceSnapshot;
    const getNav = overrides?.getNavigationSnapshot ?? _runtimeAdapter.getNavigationSnapshot;
    const getBlock = overrides?.getBlockSnapshot ?? _runtimeAdapter.getBlockSnapshot;
    const surface = getSurface();
    const navSnapshot = getNav();
    const blockSnapshot = getBlock();
    const resolution = AppSessions_NavigationOverlayCoordinator.resolveCrossStackModalState(
        navSnapshot,
        surface,
        blockSnapshot,
    );
    const target = resolution.activeTopTarget;

    switch (target.kind) {
        case "topErrorLegacy":
            if (source === "escape") {
                return "yieldToLegacy";
            }
            return _invokeLegacyModalBackHandler();
        case "topErrorReact":
            if (!target.dismissibleByEscape) {
                return "blocked";
            }
            AppSessions_NavigationStore.closeOverlay(target.overlayId, source === "escape" ? "escape" : "back");
            return "consumed";
        case "block":
            return "blocked";
        case "legacyModal":
            if (source === "escape") {
                return "yieldToLegacy";
            }
            return _invokeLegacyModalBackHandler();
        case "mapPreview": {
            if (!resolution.canDismissMapPreview) {
                return "blocked";
            }
            const closeMapPreview = overrides?.closeMapPreview ?? _runtimeAdapter.closeMapPreview;
            closeMapPreview();
            return "consumed";
        }
        case "reactOverlay":
            if (!target.dismissibleByEscape) {
                return target.blocking ? "blocked" : "noop";
            }
            AppSessions_NavigationStore.closeOverlay(target.overlayId, source === "escape" ? "escape" : "back");
            return "consumed";
        case "none":
            break;
    }

    // Priority 4: War routes.
    if (AppSessions_NavigationStore.isWarRoute(navSnapshot.currentRoute)) {
        if (_warBackHandler != null) {
            let warResult: WarBackResult;
            try {
                warResult = _warBackHandler(source);
            } catch (error) {
                Logger.warn("NavigationBackController warBackHandler threw.", error);
                return "blocked";
            }
            if ((warResult === "consumed") || (warResult === "blocked")) {
                return warResult;
            }
        }
        if (source === "escape") {
            return "yieldToWar";
        }
        if (source === "ui") {
            return "noop";
        }
        // browserPopState / apkBack fall through to Priority 6 root exit protection.
    } else if (!AppSessions_NavigationStore.isRootRoute(navSnapshot.currentRoute)) {
        // Priority 5: Non-root routes.
        const { moved } = AppSessions_NavigationStore.popOrFallback();
        if (moved) {
            if (source !== "ui") {
                _runtimeAdapter.playCancelSfx();
            }
            return "consumed";
        }
    }

    // Priority 6: Root routes (Boot / Login / Lobby / war fallback).
    if ((source === "escape") || (source === "ui")) {
        return "noop";
    }
    if (source === "apkBack") {
        return "exitAllowed";
    }
    if (_sentinelState === "awaitingSecondExit") {
        _clearExitWindowTimer();
        _sentinelState = "inactive";
        return "exitAllowed";
    }
    return "rootWarning";
}

export function handleDomEscape(
    event      : KeyboardEvent,
    overrides? : BackRequestOverrides,
): AppSessions_NavigationTypes.BackResult {
    if (
        event.defaultPrevented
        || event.isComposing
        || (event.key === "Process")
        || (event.key !== "Escape")
        || Boolean(event.ctrlKey)
        || Boolean(event.altKey)
        || Boolean(event.metaKey)
    ) {
        return "noop";
    }
    const result = requestBack("escape", overrides);
    if ((result === "consumed") || (result === "blocked")) {
        event.preventDefault();
        event.stopPropagation();
    }
    return result;
}

export function handleNativeBack(): boolean {
    const result = requestBack("apkBack");
    return (result === "consumed") || (result === "blocked");
}

export function installBrowserBackSentinel(): () => void {
    if (_uninstallSentinel != null) {
        return _uninstallSentinel;
    }

    const adapter = _runtimeAdapter;
    let isActive = true;
    _sentinelState = "armed";
    adapter.pushSentinel(SENTINEL_STATE);

    const removePopState = adapter.addPopStateListener(() => {
        if (isActive) {
            _onBrowserPopState();
        }
    });
    const unsubscribeNavigation = adapter.subscribeNavigation(() => {
        if (isActive) {
            _onStateChangedForSentinel();
        }
    });
    const unsubscribeCanvasSurface = adapter.subscribeCanvasSurface(() => {
        if (isActive) {
            _onStateChangedForSentinel();
        }
    });
    const unsubscribeBlock = adapter.subscribeBlock(() => {
        if (isActive) {
            _onStateChangedForSentinel();
        }
    });

    const uninstall = () => {
        if (_uninstallSentinel !== uninstall) {
            return;
        }
        isActive = false;
        _uninstallSentinel = null;
        removePopState();
        unsubscribeBlock();
        unsubscribeCanvasSurface();
        unsubscribeNavigation();
        _clearExitWindowTimer();
        _sentinelState = "inactive";
    };
    _uninstallSentinel = uninstall;
    return uninstall;
}

export function uninstallBrowserBackSentinel(): void {
    _uninstallSentinel?.();
}

export function install(options?: NavigationBackControllerInstallOptions): () => void {
    if (_uninstall != null) {
        return _uninstall;
    }

    const unbindWindowBackHook = _runtimeAdapter.bindWindowBackHook(() => handleNativeBack());
    const releaseSentinel = ((options?.enableBrowserBackSentinel !== false) && (_uninstallSentinel == null))
        ? installBrowserBackSentinel()
        : null;

    const uninstall = () => {
        if (_uninstall !== uninstall) {
            return;
        }
        _uninstall = null;
        releaseSentinel?.();
        unbindWindowBackHook();
    };
    _uninstall = uninstall;
    return uninstall;
}

export function getSentinelState(): SentinelState {
    return _sentinelState;
}

export function isBrowserBackSentinelInstalled(): boolean {
    return _uninstallSentinel != null;
}

export function isInstalled(): boolean {
    return _uninstall != null;
}

export function setRuntimeAdapterForTest(adapter: Partial<NavigationBackControllerRuntimeAdapter> | null): void {
    _runtimeAdapter = adapter
        ? { ..._defaultRuntimeAdapter, ...adapter }
        : _defaultRuntimeAdapter;
}

export function resetForTest(): void {
    _uninstall?.();
    uninstallBrowserBackSentinel();
    _clearExitWindowTimer();
    _sentinelState = "inactive";
    _legacyModalBackHandler = null;
    _warBackHandler = null;
    _runtimeAdapter = _defaultRuntimeAdapter;
}
