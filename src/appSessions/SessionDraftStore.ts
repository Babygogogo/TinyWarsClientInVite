import {
    AuxiliaryTypes_ExternalStore,
} from "../internal.ts";

export interface PutDraftOptions {
    readonly prefix? : string;
    readonly pinned? : boolean;
}

export type SessionDraftSnapshot = Readonly<{
    size     : number;
    revision : number;
}>;

export type SessionDraftListener = AuxiliaryTypes_ExternalStore.StoreListener<SessionDraftSnapshot>;

interface DraftRecord {
    readonly value        : unknown;
    readonly createdAtSeq : number;
    pinned                : boolean;
}

const _INITIAL_SNAPSHOT: SessionDraftSnapshot = Object.freeze({
    size     : 0,
    revision : 0,
});

const _drafts = new Map<string, DraftRecord>();
let _nextSeq = 0;

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<SessionDraftSnapshot>(_INITIAL_SNAPSHOT);

function _syncSnapshot(): void {
    _store.update((prev) => Object.freeze({
        size     : _drafts.size,
        revision : prev.revision + 1,
    }));
}

export function getSnapshot(): SessionDraftSnapshot {
    return _store.getSnapshot();
}

export function subscribe(listener: SessionDraftListener): () => void {
    return _store.subscribe(listener);
}

export function putDraft<T>(value: T, options?: PutDraftOptions): string {
    const trimmedPrefix = options?.prefix?.trim();
    const prefix = trimmedPrefix ? trimmedPrefix : "draft";
    const seq = ++_nextSeq;
    const draftId = `${prefix}-${seq}`;

    _drafts.set(draftId, {
        value        : value,
        createdAtSeq : seq,
        pinned       : options?.pinned === true,
    });
    _syncSnapshot();
    return draftId;
}

export function getDraft<T>(draftId: string | null | undefined): T | undefined {
    if ((draftId == null) || (draftId === "")) {
        return undefined;
    }
    return _drafts.get(draftId)?.value as T | undefined;
}

export function hasDraft(draftId: string | null | undefined): boolean {
    if ((draftId == null) || (draftId === "")) {
        return false;
    }
    return _drafts.has(draftId);
}

export function unpinDraft(draftId: string): void {
    const record = _drafts.get(draftId);
    if (record != null) {
        record.pinned = false;
    }
}

export function deleteDraft(draftId: string): boolean {
    if (!_drafts.delete(draftId)) {
        return false;
    }
    _syncSnapshot();
    return true;
}

export function retainOnly(activeIds: ReadonlySet<string>): number {
    let removedCount = 0;
    for (const [id, record] of _drafts) {
        if ((!activeIds.has(id)) && (!record.pinned)) {
            _drafts.delete(id);
            ++removedCount;
        }
    }
    if (removedCount > 0) {
        _syncSnapshot();
    }
    return removedCount;
}

export function getSize(): number {
    return _drafts.size;
}

export function clearAll(): void {
    if (_drafts.size === 0) {
        return;
    }
    _drafts.clear();
    _syncSnapshot();
}

export function resetForTest(): void {
    _drafts.clear();
    _nextSeq = 0;
    _store.reset(true);
}
