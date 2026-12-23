export type StoreListener<T> = (snapshot: T) => void;
export type SelectorListener<S> = (selected: S, prevSelected: S) => void;
export type EqualityFn<T> = (a: T, b: T) => boolean;

export interface ExternalStoreOptions<T> {
    /** 默认 Object.is；用于 setState/update 判定是否跳过通知。 */
    equals?         : EqualityFn<T>;
    /** 默认 true；为 true 时对初始状态与每次写入后的快照执行 Object.freeze。 */
    freezeSnapshot? : boolean;
}

export interface ExternalStore<T> {
    getSnapshot : () => T;
    setState    : (nextState: T) => T;
    update      : (updater: (prevState: T) => T) => T;
    subscribe   : (listener: StoreListener<T>) => () => void;
    reset       : (clearListeners?: boolean) => T;
}

function _freezeIfNeeded<T>(value: T, shouldFreeze: boolean): T {
    if (shouldFreeze && value !== null && typeof value === "object") {
        return Object.freeze(value);
    }
    return value;
}

export function createExternalStore<T>(
    initialState : T,
    options?     : ExternalStoreOptions<T>,
): ExternalStore<T> {
    const equals = options?.equals ?? Object.is;
    const freezeSnapshot = options?.freezeSnapshot ?? true;
    const initialSnapshot = _freezeIfNeeded(initialState, freezeSnapshot);

    let currentSnapshot = initialSnapshot;
    let listeners = new Set<StoreListener<T>>();

    const notify = (snapshot: T): void => {
        const activeListeners = listeners;
        for (const listener of Array.from(activeListeners)) {
            if (listeners === activeListeners && activeListeners.has(listener)) {
                listener(snapshot);
            }
        }
    };

    const getSnapshot = (): T => currentSnapshot;

    const setState = (nextState: T): T => {
        if (equals(currentSnapshot, nextState)) {
            return currentSnapshot;
        }
        const nextSnapshot = _freezeIfNeeded(nextState, freezeSnapshot);
        currentSnapshot = nextSnapshot;
        notify(nextSnapshot);
        return nextSnapshot;
    };

    const update = (updater: (prevState: T) => T): T => setState(updater(currentSnapshot));

    const subscribe = (listener: StoreListener<T>): (() => void) => {
        const activeListeners = listeners;
        activeListeners.add(listener);

        let isUnsubscribed = false;
        return () => {
            if (isUnsubscribed) {
                return;
            }
            isUnsubscribed = true;
            activeListeners.delete(listener);
        };
    };

    const reset = (clearListeners = true): T => {
        if (clearListeners) {
            currentSnapshot = initialSnapshot;
            listeners.clear();
            listeners = new Set<StoreListener<T>>();
            return initialSnapshot;
        }

        const hasChanged = !equals(currentSnapshot, initialSnapshot);
        currentSnapshot = initialSnapshot;
        if (hasChanged) {
            notify(initialSnapshot);
        }
        return initialSnapshot;
    };

    return {
        getSnapshot : getSnapshot,
        setState    : setState,
        update      : update,
        subscribe   : subscribe,
        reset       : reset,
    };
}

export function subscribeSelector<T, S>(
    store    : Pick<ExternalStore<T>, "getSnapshot" | "subscribe">,
    selector : (snapshot: T) => S,
    listener : SelectorListener<S>,
    equals   : EqualityFn<S> = Object.is,
): () => void {
    let prevSelected = selector(store.getSnapshot());
    let isUnsubscribed = false;

    const unsubscribe = store.subscribe((snapshot) => {
        if (isUnsubscribed) {
            return;
        }
        const nextSelected = selector(snapshot);
        if (equals(prevSelected, nextSelected)) {
            return;
        }
        const previous = prevSelected;
        prevSelected = nextSelected;
        listener(nextSelected, previous);
    });

    return () => {
        if (isUnsubscribed) {
            return;
        }
        isUnsubscribed = true;
        unsubscribe();
    };
}

export function shallowEqual<T extends object>(a: T, b: T): boolean {
    if (Object.is(a, b)) {
        return true;
    }
    if (a === null || b === null || typeof a !== "object" || typeof b !== "object") {
        return false;
    }
    if (Array.isArray(a) !== Array.isArray(b)) {
        return false;
    }

    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) {
        return false;
    }

    const recordA = a as Record<string, unknown>;
    const recordB = b as Record<string, unknown>;
    for (const key of keysA) {
        if (!Object.prototype.hasOwnProperty.call(b, key) || !Object.is(recordA[key], recordB[key])) {
            return false;
        }
    }

    return true;
}
