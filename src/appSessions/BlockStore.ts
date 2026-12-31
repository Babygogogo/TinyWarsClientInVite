import {
    AuxiliaryTypes_ExternalStore,
    UiBridges_CanvasSurfaceBridge,
} from "../internal.ts";

export const LEGACY_DEFAULT_BLOCK_KEY = "__legacy_default__";

export interface BlockAcquireOptions {
    readonly title                 : string;
    readonly content               : string;
    readonly key?                  : string | null;
    readonly preserveOnLoginReset? : boolean;
}

export interface BlockEntry {
    readonly token                : number;
    readonly key                  : string | null;
    readonly title                : string;
    readonly content              : string;
    readonly preserveOnLoginReset : boolean;
    readonly orderSeq             : number;
}

export type BlockStoreSnapshot = Readonly<{
    entries     : readonly BlockEntry[];
    activeEntry : BlockEntry | null;
    isBlocked   : boolean;
    revision    : number;
}>;

export type BlockStoreListener = AuxiliaryTypes_ExternalStore.StoreListener<BlockStoreSnapshot>;

const _EMPTY_ENTRIES: readonly BlockEntry[] = Object.freeze([]);
const _INITIAL_SNAPSHOT: BlockStoreSnapshot = Object.freeze({
    entries     : _EMPTY_ENTRIES,
    activeEntry : null,
    isBlocked   : false,
    revision    : 0,
});

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<BlockStoreSnapshot>(_INITIAL_SNAPSHOT);
let _nextToken = 0;
let _resetEpoch = 0;

function _normalizeKey(key: string | null | undefined): string | null {
    return (typeof key === "string") && (key.length > 0) ? key : null;
}

function _buildSnapshot(entries: readonly BlockEntry[], revision: number): BlockStoreSnapshot {
    if (entries.length === 0) {
        return Object.freeze({
            entries     : _EMPTY_ENTRIES,
            activeEntry : null,
            isBlocked   : false,
            revision    : revision,
        });
    }
    const frozenEntries = Object.freeze(entries.slice());
    return Object.freeze({
        entries     : frozenEntries,
        activeEntry : frozenEntries[frozenEntries.length - 1],
        isBlocked   : true,
        revision    : revision,
    });
}

function _releaseByToken(token: number): boolean {
    let removed = false;
    _store.update((prev) => {
        const index = prev.entries.findIndex(entry => entry.token === token);
        if (index === -1) {
            return prev;
        }
        removed = true;
        const nextEntries = prev.entries.filter(entry => entry.token !== token);
        return _buildSnapshot(nextEntries, prev.revision + 1);
    });
    return removed;
}

export function getSnapshot(): BlockStoreSnapshot {
    return _store.getSnapshot();
}

export function subscribe(listener: BlockStoreListener): () => void {
    return _store.subscribe(listener);
}

export function hasActiveBlock(): boolean {
    return _store.getSnapshot().isBlocked;
}

export function getActiveEntry(): BlockEntry | null {
    return _store.getSnapshot().activeEntry;
}

export function getResetEpoch(): number {
    return _resetEpoch;
}

export function acquireBlock(options: BlockAcquireOptions): () => void {
    const token = ++_nextToken;
    const generation = _resetEpoch;
    const normalizedKey = _normalizeKey(options.key);
    const orderSeq = UiBridges_CanvasSurfaceBridge.allocateModalOrderSeq();
    const entry: BlockEntry = Object.freeze({
        token                : token,
        key                  : normalizedKey,
        title                : options.title,
        content              : options.content,
        preserveOnLoginReset : options.preserveOnLoginReset === true,
        orderSeq             : orderSeq,
    });

    _store.update((prev) => {
        const baseEntries = normalizedKey != null
            ? prev.entries.filter(item => item.key !== normalizedKey)
            : prev.entries;
        return _buildSnapshot([...baseEntries, entry], prev.revision + 1);
    });

    let released = false;
    return () => {
        if (released || (generation !== _resetEpoch)) {
            return;
        }
        released = true;
        _releaseByToken(token);
    };
}

export function releaseBlockByKey(key: string): boolean {
    const normalizedKey = _normalizeKey(key);
    if (normalizedKey == null) {
        return false;
    }

    let removed = false;
    _store.update((prev) => {
        const nextEntries = prev.entries.filter(entry => entry.key !== normalizedKey);
        if (nextEntries.length === prev.entries.length) {
            return prev;
        }
        removed = true;
        return _buildSnapshot(nextEntries, prev.revision + 1);
    });
    return removed;
}

export async function withBlock<T>(
    options : BlockAcquireOptions,
    task    : () => Promise<T> | T,
): Promise<T> {
    const release = acquireBlock(options);
    try {
        return await task();
    } finally {
        release();
    }
}

export function clearOnLoginReset(): number {
    let removedCount = 0;
    _store.update((prev) => {
        const kept = prev.entries.filter(entry => entry.preserveOnLoginReset === true);
        removedCount = prev.entries.length - kept.length;
        if (removedCount === 0) {
            return prev;
        }
        return _buildSnapshot(kept, prev.revision + 1);
    });
    return removedCount;
}

export function resetForTest(): void {
    ++_resetEpoch;
    _nextToken = 0;
    _store.reset(true);
}
