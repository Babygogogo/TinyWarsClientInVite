import {
    Logger,
} from "../internal.ts";

export type UnloadGuardPredicate = () => boolean;

export interface BeforeUnloadEventLike {
    preventDefault : () => void;
    returnValue?   : unknown;
}

export interface UnloadGuardRuntimeAdapter {
    addBeforeUnloadListener : (listener: (event: BeforeUnloadEventLike) => void) => () => void;
}

interface UnloadGuardEntry {
    readonly id      : string;
    readonly isDirty : UnloadGuardPredicate;
}

const _defaultRuntimeAdapter: UnloadGuardRuntimeAdapter = {
    addBeforeUnloadListener : (listener: (event: BeforeUnloadEventLike) => void): () => void => {
        if (
            (typeof window === "undefined")
            || (typeof window.addEventListener !== "function")
            || (typeof window.removeEventListener !== "function")
        ) {
            return () => {
                // no-op in environments without window event listeners
            };
        }

        const handler = (event: BeforeUnloadEvent): void => {
            listener(event);
        };
        window.addEventListener("beforeunload", handler);
        return () => {
            window.removeEventListener("beforeunload", handler);
        };
    },
};

const _guards = new Map<string, UnloadGuardEntry>();

let _runtimeAdapter: UnloadGuardRuntimeAdapter = _defaultRuntimeAdapter;
let _uninstall: (() => void) | null            = null;

function _evaluateEntry(entry: UnloadGuardEntry): boolean {
    if (_guards.get(entry.id) !== entry) {
        return false;
    }
    try {
        return Boolean(entry.isDirty());
    } catch (error) {
        Logger.warn(`[UnloadGuard] predicate failed for "${entry.id}":`, error);
        return false;
    }
}

function _onBeforeUnload(event: BeforeUnloadEventLike): void {
    if (!hasDirtyGuard()) {
        return;
    }
    event.preventDefault();
    event.returnValue = "";
}

export function registerGuard(id: string, isDirty: UnloadGuardPredicate): () => void {
    if ((!id) || (id.trim().length === 0)) {
        throw new Error("[UnloadGuard] guard id must be a non-empty string.");
    }
    if (_guards.has(id)) {
        throw new Error(`[UnloadGuard] duplicate guard id: ${id}`);
    }

    const entry: UnloadGuardEntry = {
        id      : id,
        isDirty : isDirty,
    };
    _guards.set(id, entry);

    let isUnregistered = false;
    return () => {
        if (isUnregistered) {
            return;
        }
        isUnregistered = true;
        if (_guards.get(id) === entry) {
            _guards.delete(id);
        }
    };
}

export function getDirtyGuardIds(): readonly string[] {
    const dirtyIds: string[] = [];
    const snapshot = Array.from(_guards.values());
    for (const entry of snapshot) {
        if (_evaluateEntry(entry)) {
            dirtyIds.push(entry.id);
        }
    }
    return Object.freeze(dirtyIds);
}

export function hasDirtyGuard(): boolean {
    const snapshot = Array.from(_guards.values());
    for (const entry of snapshot) {
        if (_evaluateEntry(entry)) {
            return true;
        }
    }
    return false;
}

export function getRegisteredGuardCount(): number {
    return _guards.size;
}

export function install(): () => void {
    if (_uninstall != null) {
        return _uninstall;
    }

    const removeListener = _runtimeAdapter.addBeforeUnloadListener(_onBeforeUnload);
    const uninstall = (): void => {
        if (_uninstall !== uninstall) {
            return;
        }
        _uninstall = null;
        removeListener();
    };

    _uninstall = uninstall;
    return uninstall;
}

export function isInstalled(): boolean {
    return _uninstall != null;
}

export function setRuntimeAdapterForTest(adapter: Partial<UnloadGuardRuntimeAdapter> | null): void {
    _runtimeAdapter = adapter != null
        ? { ..._defaultRuntimeAdapter, ...adapter }
        : _defaultRuntimeAdapter;
}

export function resetForTest(): void {
    _uninstall?.();
    _guards.clear();
    _runtimeAdapter = _defaultRuntimeAdapter;
}
