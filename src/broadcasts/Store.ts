import {
    AppSessions_DomainReadModelRegistry,
    AuxiliaryTypes_ExternalStore,
} from "../internal.ts";

export type BroadcastStoreSnapshot = Readonly<{
    allMessageIdArray : readonly number[];
    isLoaded          : boolean;
    revision          : number;
}>;

export type BroadcastStoreListener = AuxiliaryTypes_ExternalStore.StoreListener<BroadcastStoreSnapshot>;

const _EMPTY_ID_ARRAY: readonly number[] = Object.freeze([]);

const _INITIAL_SNAPSHOT: BroadcastStoreSnapshot = Object.freeze({
    allMessageIdArray : _EMPTY_ID_ARRAY,
    isLoaded          : false,
    revision          : 0,
});

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<BroadcastStoreSnapshot>(_INITIAL_SNAPSHOT);

function _areNumberArraysEqual(a: readonly number[], b: readonly number[]): boolean {
    if (a === b) {
        return true;
    }
    if (a.length !== b.length) {
        return false;
    }
    for (let i = 0; i < a.length; ++i) {
        if (!Object.is(a[i], b[i])) {
            return false;
        }
    }
    return true;
}

export function getSnapshot(): BroadcastStoreSnapshot {
    return _store.getSnapshot();
}

export function subscribe(listener: BroadcastStoreListener): () => void {
    return _store.subscribe(listener);
}

export function setAllMessageIdArray(messageIdArray: readonly number[]): BroadcastStoreSnapshot {
    return _store.update((prev) => {
        if (prev.isLoaded && _areNumberArraysEqual(prev.allMessageIdArray, messageIdArray)) {
            return prev;
        }

        const nextIds = messageIdArray.length === 0
            ? _EMPTY_ID_ARRAY
            : Object.freeze([...messageIdArray]);

        return Object.freeze({
            allMessageIdArray : nextIds,
            isLoaded          : true,
            revision          : prev.revision + 1,
        });
    });
}

export function clear(): BroadcastStoreSnapshot {
    return _store.reset(false);
}

export function reset(clearListeners = true): BroadcastStoreSnapshot {
    return _store.reset(clearListeners);
}

export function resetForTest(): BroadcastStoreSnapshot {
    return _store.reset(true);
}

AppSessions_DomainReadModelRegistry.register({
    id                    : "Broadcasts_Store",
    scope                 : "public",
    onNetworkDisconnected : () => {},
    onUserLogout          : () => {},
    onResetForTest        : () => {
        reset(true);
    },
});
