import {
    Helpers_Compatibility,
    Notifications_Dispatcher,
} from "../internal.ts";

let _isEnabled                                          = false;
let _isRequesting                                       = false;
let _requestGeneration                                  = 0;
let _sentinel: WakeLockSentinel | null                  = null;
let _removeGameShownListener: (() => void) | null       = null;
let _sentinelReleaseHandler: (() => void) | null        = null;

export function enable(): void {
    _isEnabled = true;
    if (_removeGameShownListener == null) {
        _removeGameShownListener = Notifications_Dispatcher.addEventListener("GameShown", _onGameShown);
    }
    void _requestWakeLock();
}

export function disable(): void {
    _isEnabled = false;
    _isRequesting = false;
    ++_requestGeneration;

    const removeListener = _removeGameShownListener;
    _removeGameShownListener = null;
    removeListener?.();

    const sentinel = _sentinel;
    const releaseHandler = _sentinelReleaseHandler;
    _sentinel = null;
    _sentinelReleaseHandler = null;
    if (sentinel != null) {
        if (releaseHandler != null) {
            try {
                sentinel.removeEventListener("release", releaseHandler);
            } catch {
                // Ignore listener cleanup errors.
            }
        }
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

function _onGameShown(): void {
    void _requestWakeLock();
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
    if ((!_isEnabled) || _isRequesting || (_sentinel != null) || Helpers_Compatibility.getIsGameHidden()) {
        return;
    }

    if ((typeof navigator === "undefined") || (!("wakeLock" in navigator))) {
        return;
    }
    const wakeLock = navigator.wakeLock;
    if ((wakeLock == null) || (typeof wakeLock.request !== "function")) {
        return;
    }

    const generation = _requestGeneration;
    _isRequesting = true;
    try {
        const sentinel = await wakeLock.request("screen");
        if ((generation !== _audioSafeGeneration()) || (!_isEnabled) || (_sentinel != null)) {
            _safeReleaseSentinel(sentinel);
            return;
        }
        if (sentinel.released) {
            return;
        }

        const onRelease = (): void => {
            if (_sentinel === sentinel) {
                _sentinel = null;
                _sentinelReleaseHandler = null;
            }
        };
        _sentinel = sentinel;
        _sentinelReleaseHandler = onRelease;
        sentinel.addEventListener("release", onRelease);
    } catch {
        // Silently degrade on NotAllowedError, low-power mode, or policy restrictions.
    } finally {
        if (generation === _requestGeneration) {
            _isRequesting = false;
        }
    }
}

function _audioSafeGeneration(): number {
    return _requestGeneration;
}
