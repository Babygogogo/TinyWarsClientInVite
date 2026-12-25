import {
    Logger,
} from "../internal.ts";

export type DomainReadModelScope = "public" | "user";

export interface DomainReadModelLifecycleEntry {
    readonly id                    : string;
    readonly scope                 : DomainReadModelScope;
    readonly onNetworkDisconnected : () => void;
    readonly onUserLogout          : () => void;
    readonly onResetForTest        : () => void;
}

const _entryMap = new Map<string, DomainReadModelLifecycleEntry>();

export function register(entry: DomainReadModelLifecycleEntry): () => void {
    const id = entry.id;
    if ((!id) || (id.trim().length === 0)) {
        throw new Error("[DomainReadModelRegistry] entry id must be a non-empty string.");
    }
    if (_entryMap.has(id)) {
        throw new Error(`[DomainReadModelRegistry] duplicate entry id: ${id}`);
    }

    _entryMap.set(id, entry);

    let isUnregistered = false;
    return () => {
        if (isUnregistered) {
            return;
        }
        isUnregistered = true;
        if (_entryMap.get(id) === entry) {
            _entryMap.delete(id);
        }
    };
}

export function registerReadResource(
    id         : string,
    scope      : DomainReadModelScope,
    controller : {
        readonly abortPending : () => void;
        readonly clearMemory  : () => void;
    },
): () => void {
    return register({
        id                    : id,
        scope                 : scope,
        onNetworkDisconnected : () => controller.abortPending(),
        onUserLogout          : scope === "user"
            ? () => {
                controller.abortPending();
                controller.clearMemory();
            }
            : () => {
                controller.abortPending();
            },
        onResetForTest : () => {
            controller.abortPending();
            controller.clearMemory();
        },
    });
}

/** @deprecated Temporary bridge until Phase 5 deletes the 7 BarrierAccessors. */
export function registerBarrierAccessor(
    id       : string,
    scope    : DomainReadModelScope,
    accessor : {
        readonly abortPending  : () => void;
        readonly invalidateAll : (options?: { clearData?: boolean }) => void;
    },
): () => void {
    return register({
        id                    : id,
        scope                 : scope,
        onNetworkDisconnected : () => accessor.abortPending(),
        onUserLogout          : scope === "user"
            ? () => {
                accessor.abortPending();
                accessor.invalidateAll({ clearData : true });
            }
            : () => {
                accessor.abortPending();
            },
        onResetForTest : () => {
            accessor.abortPending();
            accessor.invalidateAll({ clearData : true });
        },
    });
}

export function getRegisteredEntries(): readonly Readonly<{ id: string; scope: DomainReadModelScope }>[] {
    const entries: Readonly<{ id: string; scope: DomainReadModelScope }>[] = [];
    for (const entry of _entryMap.values()) {
        entries.push(Object.freeze({
            id    : entry.id,
            scope : entry.scope,
        }));
    }
    return Object.freeze(entries);
}

function _runAll(
    phase  : string,
    invoke : (entry: DomainReadModelLifecycleEntry) => void,
): void {
    const snapshot = Array.from(_entryMap.values());
    for (const entry of snapshot) {
        if (_entryMap.get(entry.id) !== entry) {
            continue;
        }
        try {
            invoke(entry);
        } catch (error) {
            Logger.warn(`[DomainReadModelRegistry] ${phase} failed for "${entry.id}":`, error);
        }
    }
}

export function handleNetworkDisconnected(): void {
    _runAll("handleNetworkDisconnected", (entry) => entry.onNetworkDisconnected());
}

export function handleUserLogout(): void {
    _runAll("handleUserLogout", (entry) => entry.onUserLogout());
}

export function resetAllForTest(): void {
    _runAll("resetAllForTest", (entry) => entry.onResetForTest());
}

export function clearRegistryForTest(): void {
    _entryMap.clear();
}
