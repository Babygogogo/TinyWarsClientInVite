import {
    Logger,
    type AuxiliaryTypes_CachedDataAccessor,
} from "../internal.ts";

export type DomainReadModelScope = "public" | "user";
export type ReconnectPolicy = "invalidate" | "none";

export interface DomainReadModelLifecycleEntry {
    readonly id                    : string;
    readonly scope                 : DomainReadModelScope;
    readonly reconnectPolicy?      : ReconnectPolicy;
    readonly onNetworkDisconnected : () => void;
    readonly onReconnected?        : () => void;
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
        readonly resource?    : {
            readonly invalidateAll : (options?: AuxiliaryTypes_CachedDataAccessor.CachedInvalidateOptions) => void;
        };
    },
    options?   : {
        readonly reconnectPolicy? : ReconnectPolicy;
    },
): () => void {
    const reconnectPolicy: ReconnectPolicy = options?.reconnectPolicy ?? "none";
    return register({
        id                    : id,
        scope                 : scope,
        reconnectPolicy       : reconnectPolicy,
        onNetworkDisconnected : () => controller.abortPending(),
        onReconnected         : reconnectPolicy === "invalidate"
            ? () => {
                controller.resource?.invalidateAll({
                    clearData : false,
                    refetch   : false,
                });
            }
            : undefined,
        onUserLogout : scope === "user"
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

export function getReconnectPolicy(id: string): ReconnectPolicy | null {
    const entry = _entryMap.get(id);
    if (entry == null) {
        return null;
    }
    return entry.reconnectPolicy ?? "none";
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

export function handleReconnected(): void {
    _runAll("handleReconnected", (entry) => entry.onReconnected?.());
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
