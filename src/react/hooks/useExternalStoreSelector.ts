import { useRef, useSyncExternalStore } from "react";

export interface SubscribableStore<TSnapshot> {
    getSnapshot: () => TSnapshot;
    subscribe: (listener: (snapshot: TSnapshot) => void) => () => void;
}

interface SelectorCache<TSnapshot, TSelected> {
    initialized: boolean;
    lastSnapshot: TSnapshot | undefined;
    lastSelected: TSelected | undefined;
}

export function useExternalStoreSelector<TSnapshot, TSelected>(
    store: SubscribableStore<TSnapshot>,
    selector: (snapshot: TSnapshot) => TSelected,
    equals: (a: TSelected, b: TSelected) => boolean = Object.is,
): TSelected {
    const cacheRef = useRef<SelectorCache<TSnapshot, TSelected>>({
        initialized: false,
        lastSnapshot: undefined,
        lastSelected: undefined,
    });
    const selectorRef = useRef(selector);
    const equalsRef = useRef(equals);
    const storeRef = useRef(store);

    const storeChanged = storeRef.current !== store;
    selectorRef.current = selector;
    equalsRef.current = equals;
    storeRef.current = store;

    if (storeChanged) {
        cacheRef.current = {
            initialized: false,
            lastSnapshot: undefined,
            lastSelected: undefined,
        };
    }

    const getSelection = (): TSelected => {
        const snapshot = storeRef.current.getSnapshot();
        const cache = cacheRef.current;
        if (cache.initialized && Object.is(cache.lastSnapshot, snapshot)) {
            return cache.lastSelected as TSelected;
        }

        const nextSelected = selectorRef.current(snapshot);
        if (cache.initialized && equalsRef.current(cache.lastSelected as TSelected, nextSelected)) {
            cache.lastSnapshot = snapshot;
            return cache.lastSelected as TSelected;
        }

        cache.initialized = true;
        cache.lastSnapshot = snapshot;
        cache.lastSelected = nextSelected;
        return nextSelected;
    };

    return useSyncExternalStore(store.subscribe, getSelection, getSelection);
}
