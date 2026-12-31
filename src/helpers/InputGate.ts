import {
    Keyboard_KbManager,
} from "../internal.ts";

export type PointerBlockedListener = (isBlocked: boolean) => void;

const _pointerBlockerTokenSet   = new Set<number>();
const _listeners                = new Set<PointerBlockedListener>();
let _nextBlockerToken           = 0;
let _resetGeneration            = 0;

function _notifyPointerBlockedListeners(isBlocked: boolean): void {
    for (const listener of Array.from(_listeners)) {
        if (_listeners.has(listener)) {
            listener(isBlocked);
        }
    }
}

export function pushPointerBlocker(): () => void {
    const wasBlocked    = _pointerBlockerTokenSet.size > 0;
    const token         = ++_nextBlockerToken;
    const generation    = _resetGeneration;
    _pointerBlockerTokenSet.add(token);

    if (!wasBlocked) {
        try {
            _notifyPointerBlockedListeners(true);
        } catch (error) {
            if (generation === _resetGeneration) {
                _pointerBlockerTokenSet.delete(token);
            }
            throw error;
        }
    }

    let isReleased = false;
    return () => {
        if (isReleased) {
            return;
        }
        isReleased = true;

        if (generation !== _resetGeneration) {
            return;
        }

        if (_pointerBlockerTokenSet.delete(token) && (_pointerBlockerTokenSet.size === 0)) {
            _notifyPointerBlockedListeners(false);
        }
    };
}

export function isPointerBlocked(): boolean {
    return _pointerBlockerTokenSet.size > 0;
}

export function getPointerBlockerCount(): number {
    return _pointerBlockerTokenSet.size;
}

export function subscribePointerBlocked(listener: PointerBlockedListener): () => void {
    const generation = _resetGeneration;
    _listeners.add(listener);

    let isUnsubscribed = false;
    return () => {
        if (isUnsubscribed) {
            return;
        }
        isUnsubscribed = true;

        if (generation !== _resetGeneration) {
            return;
        }

        _listeners.delete(listener);
    };
}

export function pushKeyboardBlocker(): () => void {
    return Keyboard_KbManager.pushBlocker();
}

export function pushModalBlocker(): () => void {
    const releaseKeyboard = pushKeyboardBlocker();
    let releasePointer: () => void;
    try {
        releasePointer = pushPointerBlocker();
    } catch (error) {
        releaseKeyboard();
        throw error;
    }

    let isReleased = false;
    return () => {
        if (isReleased) {
            return;
        }
        isReleased = true;

        try {
            releasePointer();
        } finally {
            releaseKeyboard();
        }
    };
}

export function resetForTest(): void {
    ++_resetGeneration;
    _pointerBlockerTokenSet.clear();
    _listeners.clear();
    _nextBlockerToken = 0;
}
