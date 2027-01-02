import {
    Helpers_Compatibility,
    Notifications_Dispatcher,
} from "../internal.ts";

const _GESTURE_RETRY_EVENTS = ["pointerdown", "touchend", "click", "keydown"] as const;
const _GESTURE_RETRY_OPTIONS: AddEventListenerOptions = {
    capture : true,
    passive : true,
};

let _isEnabled                                          = false;
let _isRequesting                                       = false;
let _requestGeneration                                  = 0;
let _sentinel: WakeLockSentinel | null                  = null;
let _removeGameShownListener: (() => void) | null       = null;
let _removeDomRecoveryListeners: (() => void) | null    = null;
let _removeGestureRetryListeners: (() => void) | null   = null;
let _sentinelReleaseHandler: (() => void) | null        = null;

export function enable(): void {
    _isEnabled = true;
    if (_removeGameShownListener == null) {
        _removeGameShownListener = Notifications_Dispatcher.addEventListener("GameShown", _onGameShown);
    }
    _ensureDomRecoveryListeners();
    void _requestWakeLock();
}

export function disable(): void {
    _isEnabled = false;
    _isRequesting = false;
    ++_requestGeneration;

    const removeListener = _removeGameShownListener;
    _removeGameShownListener = null;
    removeListener?.();

    _removeDomRecoveryListenersFn();
    _removeGestureRetryListenersFn();

    const sentinel = _sentinel;
    if (sentinel != null) {
        _detachSentinel(sentinel);
        _safeReleaseSentinel(sentinel);
    }
}

export function isEnabled(): boolean {
    return _isEnabled;
}

export function isActive(): boolean {
    return (_sentinel != null) && (!_sentinel.released);
}

export function resetForTest(): void {
    disable();
}

function _isWakeLockSupported(): boolean {
    if ((typeof navigator === "undefined") || (!("wakeLock" in navigator))) {
        return false;
    }
    const wakeLock = navigator.wakeLock;
    return (wakeLock != null) && (typeof wakeLock.request === "function");
}

function _isPageHidden(): boolean {
    if (Helpers_Compatibility.getIsGameHidden()) {
        return true;
    }
    if (typeof document !== "undefined") {
        return (document.visibilityState === "hidden") || (document.hidden === true);
    }
    return false;
}

function _detachSentinel(sentinel: WakeLockSentinel): void {
    const isCurrent = _sentinel === sentinel;
    const releaseHandler = isCurrent ? _sentinelReleaseHandler : null;
    if (isCurrent) {
        _sentinel = null;
        _sentinelReleaseHandler = null;
    }
    if (releaseHandler != null) {
        try {
            sentinel.removeEventListener("release", releaseHandler);
        } catch {
            // Ignore listener cleanup errors.
        }
    }
}

function _onGameShown(): void {
    void _requestWakeLock();
}

function _onDomRecovery(): void {
    if (_isEnabled && (!_isPageHidden())) {
        void _requestWakeLock();
    }
}

function _ensureDomRecoveryListeners(): void {
    if (_removeDomRecoveryListeners != null) {
        return;
    }
    const cleanups: Array<() => void> = [];
    if ((typeof document !== "undefined") && (typeof document.addEventListener === "function")) {
        const doc = document;
        doc.addEventListener("visibilitychange", _onDomRecovery);
        cleanups.push(() => {
            if (typeof doc.removeEventListener === "function") {
                doc.removeEventListener("visibilitychange", _onDomRecovery);
            }
        });
    }
    if ((typeof window !== "undefined") && (typeof window.addEventListener === "function")) {
        const win = window;
        win.addEventListener("focus", _onDomRecovery);
        cleanups.push(() => {
            if (typeof win.removeEventListener === "function") {
                win.removeEventListener("focus", _onDomRecovery);
            }
        });
    }
    if (cleanups.length > 0) {
        _removeDomRecoveryListeners = () => {
            for (const cleanup of cleanups) {
                cleanup();
            }
        };
    }
}

function _removeDomRecoveryListenersFn(): void {
    const removeListeners = _removeDomRecoveryListeners;
    _removeDomRecoveryListeners = null;
    removeListeners?.();
}

function _onGestureRetry(): void {
    if ((!_isEnabled) || isActive()) {
        _removeGestureRetryListenersFn();
        return;
    }
    void _requestWakeLock();
}

function _ensureGestureRetryListeners(): void {
    if (
        (_removeGestureRetryListeners != null)
        || (!_isEnabled)
        || (!_isWakeLockSupported())
        || isActive()
        || (typeof document === "undefined")
        || (typeof document.addEventListener !== "function")
    ) {
        return;
    }
    const doc = document;
    for (const eventName of _GESTURE_RETRY_EVENTS) {
        doc.addEventListener(eventName, _onGestureRetry, _GESTURE_RETRY_OPTIONS);
    }
    _removeGestureRetryListeners = () => {
        if (typeof doc.removeEventListener === "function") {
            for (const eventName of _GESTURE_RETRY_EVENTS) {
                doc.removeEventListener(eventName, _onGestureRetry, _GESTURE_RETRY_OPTIONS);
            }
        }
    };
}

function _removeGestureRetryListenersFn(): void {
    const removeListeners = _removeGestureRetryListeners;
    _removeGestureRetryListeners = null;
    removeListeners?.();
}

function _safeReleaseSentinel(sentinel: WakeLockSentinel): void {
    try {
        const result: unknown = sentinel.release();
        if ((result != null) && (typeof (result as PromiseLike<unknown>).then === "function")) {
            void (result as PromiseLike<unknown>).then(undefined, () => undefined);
        }
    } catch {
        // Ignore release errors.
    }
}

async function _requestWakeLock(): Promise<void> {
    if ((_sentinel != null) && _sentinel.released) {
        _detachSentinel(_sentinel);
    }
    if ((!_isEnabled) || _isRequesting || (_sentinel != null) || _isPageHidden()) {
        return;
    }

    if (!_isWakeLockSupported()) {
        return;
    }
    const wakeLock = navigator.wakeLock;

    const generation = _requestGeneration;
    _isRequesting = true;
    try {
        const sentinel = await wakeLock.request("screen");
        if ((generation !== _requestGeneration) || (!_isEnabled) || (_sentinel != null) || _isPageHidden()) {
            _safeReleaseSentinel(sentinel);
            return;
        }
        if (sentinel.released) {
            _ensureGestureRetryListeners();
            return;
        }

        const onRelease = (): void => {
            if (_sentinel === sentinel) {
                _sentinel = null;
                _sentinelReleaseHandler = null;
            }
            if (_isEnabled) {
                _ensureGestureRetryListeners();
            }
        };
        _sentinel = sentinel;
        _sentinelReleaseHandler = onRelease;
        sentinel.addEventListener("release", onRelease);
        _removeGestureRetryListenersFn();
    } catch {
        // Silently degrade on NotAllowedError, low-power mode, or policy restrictions.
        if ((generation === _requestGeneration) && _isEnabled) {
            _ensureGestureRetryListeners();
        }
    } finally {
        if (generation === _requestGeneration) {
            _isRequesting = false;
        }
    }
}
