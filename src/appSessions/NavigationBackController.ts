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

export const ROOT_EXIT_WINDOW_MS              = 2000;
export const SENTINEL_STATE: Readonly<{ readonly __twBackSentinel : true }> = Object.freeze({ __twBackSentinel : true });

export const LEFT_EDGE_GUARD_PX               = 24;
export const LEFT_EDGE_TRACK_PX               = 40;
export const RIGHT_SWIPE_PREVENT_DX_PX        = 8;
export const RIGHT_SWIPE_CORRELATE_DX_PX      = 24;
export const SWIPE_END_SUPPRESS_WINDOW_MS     = 350;
export const SWIPE_CANCEL_SUPPRESS_WINDOW_MS  = 800;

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

export interface SwipeGuardTouchPointLike {
    readonly identifier : number;
    readonly clientX    : number;
    readonly clientY    : number;
}

export interface SwipeGuardTouchEventLike {
    readonly touches         : ArrayLike<SwipeGuardTouchPointLike>;
    readonly changedTouches? : ArrayLike<SwipeGuardTouchPointLike>;
    readonly target          : EventTarget | null;
    readonly cancelable      : boolean;
    preventDefault           : () => void;
}

export interface SwipeGuardTouchHandlers {
    readonly onTouchStart  : (event: SwipeGuardTouchEventLike) => void;
    readonly onTouchMove   : (event: SwipeGuardTouchEventLike) => void;
    readonly onTouchEnd    : (event: SwipeGuardTouchEventLike) => void;
    readonly onTouchCancel : (event: SwipeGuardTouchEventLike) => void;
}

export interface NavigationBackControllerRuntimeAdapter {
    pushSentinel             : (state: Readonly<Record<string, unknown>>) => void;
    addPopStateListener      : (listener: () => void) => () => void;
    addSwipeGuardListeners   : (handlers: SwipeGuardTouchHandlers) => () => void;
    bindWindowBackHook       : (handler: () => boolean) => () => void;
    getNow                   : () => number;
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

interface ElementLike {
    readonly tagName?       : string;
    readonly parentElement? : ElementLike | null;
    readonly scrollWidth?   : number;
    readonly clientWidth?   : number;
    readonly scrollLeft?    : number;
    closest?                : (selector: string) => ElementLike | null;
}

interface ActiveTouchGesture {
    readonly identifier    : number;
    readonly startX        : number;
    readonly startY        : number;
    readonly startedInEdge : boolean;
    readonly isCanvas      : boolean;
    readonly isDragExempt  : boolean;
    readonly canScrollLeft : boolean;
    axis                   : "undecided" | "horizontalRight" | "other";
    maxRightDx             : number;
}

const _INTERACTIVE_TOUCH_SELECTOR = 'button, a, input, textarea, select, label, [role="button"], [role="tab"], [role="slider"], [role="switch"], [role="checkbox"], [role="radio"], [role="menuitem"], [role="option"], [contenteditable="true"], [data-tw-allow-horizontal-drag="true"], #TextInputContainer';
const _HORIZONTAL_DRAG_EXEMPT_SELECTOR = 'input, textarea, select, [role="slider"], [contenteditable="true"], [data-tw-allow-horizontal-drag="true"], #TextInputContainer';

const _defaultRuntimeAdapter: NavigationBackControllerRuntimeAdapter = {
    pushSentinel : (state) => {
        if (
            (typeof window !== "undefined")
            && (window.location != null)
            && (window.history != null)
            && (typeof window.history.pushState === "function")
        ) {
            try {
                window.history.pushState(state, "", window.location.href);
            } catch (error) {
                Logger.warn("NavigationBackController pushSentinel failed.", error);
            }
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
    addSwipeGuardListeners : (handlers) => {
        if ((typeof window === "undefined") || (typeof window.addEventListener !== "function")) {
            return () => {};
        }
        const onTouchStart = handlers.onTouchStart as unknown as EventListener;
        const onTouchMove = handlers.onTouchMove as unknown as EventListener;
        const onTouchEnd = handlers.onTouchEnd as unknown as EventListener;
        const onTouchCancel = handlers.onTouchCancel as unknown as EventListener;

        window.addEventListener("touchstart", onTouchStart, { capture : true, passive : false });
        window.addEventListener("touchmove", onTouchMove, { capture : true, passive : false });
        window.addEventListener("touchend", onTouchEnd, { capture : true, passive : true });
        window.addEventListener("touchcancel", onTouchCancel, { capture : true, passive : true });

        let isRemoved = false;
        return () => {
            if (isRemoved) {
                return;
            }
            isRemoved = true;
            if (typeof window.removeEventListener === "function") {
                window.removeEventListener("touchstart", onTouchStart, true);
                window.removeEventListener("touchmove", onTouchMove, true);
                window.removeEventListener("touchend", onTouchEnd, true);
                window.removeEventListener("touchcancel", onTouchCancel, true);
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
    getNow                   : () => Date.now(),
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

let _runtimeAdapter          : NavigationBackControllerRuntimeAdapter = _defaultRuntimeAdapter;
let _legacyModalBackHandler  : LegacyModalBackHandler | null = null;
let _warBackHandler          : WarBackHandler | null = null;
let _sentinelState           : SentinelState = "inactive";
let _exitWindowTimer         : unknown = null;
let _activeTouchGesture      : ActiveTouchGesture | null = null;
let _suppressPopStateUntilMs = 0;
let _uninstallSentinel       : (() => void) | null = null;
let _uninstall               : (() => void) | null = null;

function _toElementLike(target: EventTarget | null): ElementLike | null {
    if ((target == null) || (typeof target !== "object")) {
        return null;
    }
    const candidate = target as ElementLike;
    if ((typeof candidate.closest === "function") || (typeof candidate.tagName === "string")) {
        return candidate;
    }
    if (candidate.parentElement != null) {
        return candidate.parentElement;
    }
    return null;
}

function _matchesSelectorOrAncestor(el: ElementLike | null, selector: string): boolean {
    if ((el == null) || (typeof el.closest !== "function")) {
        return false;
    }
    try {
        return el.closest(selector) != null;
    } catch {
        return false;
    }
}

function _isInteractiveTouchTarget(target: EventTarget | null): boolean {
    return _matchesSelectorOrAncestor(_toElementLike(target), _INTERACTIVE_TOUCH_SELECTOR);
}

function _isHorizontalDragExemptTarget(target: EventTarget | null): boolean {
    return _matchesSelectorOrAncestor(_toElementLike(target), _HORIZONTAL_DRAG_EXEMPT_SELECTOR);
}

function _isCanvasTarget(target: EventTarget | null): boolean {
    const el = _toElementLike(target);
    if (el == null) {
        return false;
    }
    return (el.tagName?.toUpperCase() === "CANVAS") || _matchesSelectorOrAncestor(el, ".egret-player");
}

function _hasHorizontallyScrollableLeftAncestor(target: EventTarget | null): boolean {
    let cur = _toElementLike(target);
    while (cur != null) {
        const tag = cur.tagName?.toUpperCase();
        if ((tag === "BODY") || (tag === "HTML")) {
            return false;
        }
        if (
            (typeof cur.scrollWidth === "number")
            && (typeof cur.clientWidth === "number")
            && (typeof cur.scrollLeft === "number")
            && (cur.scrollWidth > (cur.clientWidth + 1))
            && (cur.scrollLeft > 0)
        ) {
            if ((typeof window !== "undefined") && (typeof window.getComputedStyle === "function")) {
                try {
                    const overflowX = window.getComputedStyle(cur as unknown as Element).overflowX;
                    if ((overflowX === "auto") || (overflowX === "scroll")) {
                        return true;
                    }
                } catch {
                    return true;
                }
            } else {
                return true;
            }
        }
        cur = cur.parentElement ?? null;
    }
    return false;
}

function _resetSwipeGuardState(): void {
    _activeTouchGesture = null;
    _suppressPopStateUntilMs = 0;
}

function _armSwipeSuppressWindow(durationMs: number): void {
    _suppressPopStateUntilMs = Math.max(_suppressPopStateUntilMs, _runtimeAdapter.getNow() + durationMs);
}

function _findActiveTouch(
    touches    : ArrayLike<SwipeGuardTouchPointLike>,
    identifier : number,
): SwipeGuardTouchPointLike | null {
    for (let i = 0; i < touches.length; ++i) {
        const touch = touches[i];
        if ((touch != null) && (touch.identifier === identifier)) {
            return touch;
        }
    }
    if (touches.length === 1) {
        return touches[0] ?? null;
    }
    return null;
}

function _onSwipeGuardTouchStart(event: SwipeGuardTouchEventLike): void {
    if ((event.touches == null) || (event.touches.length !== 1)) {
        _activeTouchGesture = null;
        return;
    }
    const touch = event.touches[0];
    if (touch == null) {
        _activeTouchGesture = null;
        return;
    }

    const startX = touch.clientX;
    const startY = touch.clientY;
    const startedInEdge = startX <= LEFT_EDGE_TRACK_PX;
    const isCanvas = _isCanvasTarget(event.target);
    const isDragExempt = _isHorizontalDragExemptTarget(event.target);
    const canScrollLeft = _hasHorizontallyScrollableLeftAncestor(event.target);

    _activeTouchGesture = {
        identifier    : touch.identifier,
        startX        : startX,
        startY        : startY,
        startedInEdge : startedInEdge,
        isCanvas      : isCanvas,
        isDragExempt  : isDragExempt,
        canScrollLeft : canScrollLeft,
        axis          : "undecided",
        maxRightDx    : 0,
    };

    if (
        (startX <= LEFT_EDGE_GUARD_PX)
        && (!isDragExempt)
        && (!canScrollLeft)
        && (!_isInteractiveTouchTarget(event.target))
        && event.cancelable
    ) {
        event.preventDefault();
    }
}

function _onSwipeGuardTouchMove(event: SwipeGuardTouchEventLike): void {
    const g = _activeTouchGesture;
    if (g == null) {
        return;
    }
    if ((event.touches == null) || (event.touches.length !== 1)) {
        _activeTouchGesture = null;
        return;
    }
    const touch = _findActiveTouch(event.touches, g.identifier);
    if (touch == null) {
        return;
    }

    const dx = touch.clientX - g.startX;
    const dy = touch.clientY - g.startY;
    if (dx > g.maxRightDx) {
        g.maxRightDx = dx;
    }

    if (g.axis === "undecided") {
        if ((Math.abs(dy) >= RIGHT_SWIPE_PREVENT_DX_PX) && (Math.abs(dy) >= Math.abs(dx))) {
            g.axis = "other";
        } else if ((dx <= -RIGHT_SWIPE_PREVENT_DX_PX) && (Math.abs(dx) > Math.abs(dy))) {
            g.axis = "other";
        } else if ((dx >= RIGHT_SWIPE_PREVENT_DX_PX) && (dx > (Math.abs(dy) * 1.2))) {
            g.axis = "horizontalRight";
        } else if (g.startedInEdge && (dx >= 4) && (dx >= Math.abs(dy))) {
            g.axis = "horizontalRight";
        }
    }

    if ((g.axis === "horizontalRight") && (!g.isDragExempt) && (!g.canScrollLeft)) {
        if (event.cancelable) {
            event.preventDefault();
        }
        if (((!g.isCanvas) && (g.maxRightDx >= RIGHT_SWIPE_CORRELATE_DX_PX)) || g.startedInEdge) {
            _armSwipeSuppressWindow(SWIPE_END_SUPPRESS_WINDOW_MS);
        }
    }
}

function _onSwipeGuardTouchEnd(event: SwipeGuardTouchEventLike): void {
    void event;
    const g = _activeTouchGesture;
    _activeTouchGesture = null;
    if (g == null) {
        return;
    }
    if ((g.axis === "horizontalRight") && (!g.isDragExempt) && (!g.canScrollLeft)) {
        if (
            ((!g.isCanvas) && (g.maxRightDx >= RIGHT_SWIPE_CORRELATE_DX_PX))
            || (g.startedInEdge && (g.maxRightDx >= RIGHT_SWIPE_PREVENT_DX_PX))
        ) {
            _armSwipeSuppressWindow(SWIPE_END_SUPPRESS_WINDOW_MS);
        }
    }
}

function _onSwipeGuardTouchCancel(event: SwipeGuardTouchEventLike): void {
    void event;
    const g = _activeTouchGesture;
    _activeTouchGesture = null;
    if (g == null) {
        return;
    }
    if (g.startedInEdge || ((g.axis === "horizontalRight") && (!g.isDragExempt) && (!g.canScrollLeft))) {
        _armSwipeSuppressWindow(SWIPE_CANCEL_SUPPRESS_WINDOW_MS);
    }
}

function _shouldSuppressSwipeBackEvent(): boolean {
    const g = _activeTouchGesture;
    if (
        (g != null)
        && (
            g.startedInEdge
            || ((g.axis === "horizontalRight") && (!g.isDragExempt) && (!g.canScrollLeft))
        )
    ) {
        return true;
    }
    return (_suppressPopStateUntilMs > 0) && (_runtimeAdapter.getNow() <= _suppressPopStateUntilMs);
}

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
    if (_shouldSuppressSwipeBackEvent()) {
        _suppressPopStateUntilMs = 0;
        _rearmSentinel();
        return;
    }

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
    if (_shouldSuppressSwipeBackEvent()) {
        _suppressPopStateUntilMs = 0;
        return true;
    }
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
    const removeSwipeGuard = adapter.addSwipeGuardListeners({
        onTouchStart : (event) => {
            if (isActive) {
                _onSwipeGuardTouchStart(event);
            }
        },
        onTouchMove : (event) => {
            if (isActive) {
                _onSwipeGuardTouchMove(event);
            }
        },
        onTouchEnd : (event) => {
            if (isActive) {
                _onSwipeGuardTouchEnd(event);
            }
        },
        onTouchCancel : (event) => {
            if (isActive) {
                _onSwipeGuardTouchCancel(event);
            }
        },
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
        removeSwipeGuard();
        removePopState();
        unsubscribeBlock();
        unsubscribeCanvasSurface();
        unsubscribeNavigation();
        _clearExitWindowTimer();
        _resetSwipeGuardState();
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
    _resetSwipeGuardState();
    _sentinelState = "inactive";
    _legacyModalBackHandler = null;
    _warBackHandler = null;
    _runtimeAdapter = _defaultRuntimeAdapter;
}
