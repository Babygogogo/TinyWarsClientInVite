import {
    AuxiliaryTypes_ExternalStore,
    Networks_Manager,
    Utils_ServerErrorCode,
} from "../internal.ts";

export type ChunkSyncStatus = "idle" | "syncing" | "ready" | "error";

export interface ChunkSyncProgressSnapshot {
    readonly status         : ChunkSyncStatus;
    readonly totalCount     : number;
    readonly completedCount : number;
    readonly currentBatch   : number;
    readonly totalBatches   : number;
    readonly retryCount     : number;
    readonly lastErrorCode  : number | null;
    readonly generation     : number;
}

export interface ReadOnlyChunkSyncProgressStore {
    readonly getSnapshot : () => ChunkSyncProgressSnapshot;
    readonly subscribe   : (listener: AuxiliaryTypes_ExternalStore.StoreListener<ChunkSyncProgressSnapshot>) => () => void;
}

export interface ReadOnlyKeyedChunkSyncProgressStore<ScopeKey extends string | number> {
    readonly getSnapshot : (scopeKey: ScopeKey) => ChunkSyncProgressSnapshot;
    readonly subscribe   : (
        scopeKey : ScopeKey,
        listener : AuxiliaryTypes_ExternalStore.StoreListener<ChunkSyncProgressSnapshot>,
    ) => () => void;
}

export interface ChunkSyncGenerationToken {
    readonly generation : number;
    readonly isCurrent  : () => boolean;
}

export interface ChunkSyncRunnerOptions {
    readonly batchSize         : number;
    readonly maxRetryCount?    : number;
    readonly retryBaseDelayMs? : number;
    readonly retryMaxDelayMs?  : number;
    readonly isConnected?      : () => boolean;
}

export interface ChunkSyncRunParams<ItemId, ResponseData> {
    readonly ids           : readonly ItemId[];
    readonly isOuterValid? : () => boolean;
    readonly fetchChunk    : (chunk: readonly ItemId[]) => Promise<Networks_Manager.RpcResult<ResponseData>>;
    readonly applyChunk    : (
        data      : ResponseData,
        isCurrent : () => boolean,
        chunk     : readonly ItemId[],
    ) => Promise<void> | void;
    readonly onComplete?   : () => void;
}

export type ChunkSyncRunResult =
    | { readonly ok : true }
    | { readonly ok : false; readonly reason : "serverError"; readonly errorCode : Utils_ServerErrorCode.ServerErrorCode; readonly aborted? : boolean }
    | { readonly ok : false; readonly reason : Exclude<Networks_Manager.RpcFailureReason, "serverError">; readonly errorCode? : undefined; readonly aborted? : boolean };

export interface ChunkSyncRunner {
    readonly progressStore   : ReadOnlyChunkSyncProgressStore;
    readonly beginGeneration : () => ChunkSyncGenerationToken;
    readonly run             : <ItemId, ResponseData>(
        params : ChunkSyncRunParams<ItemId, ResponseData>,
        token? : ChunkSyncGenerationToken,
    ) => Promise<ChunkSyncRunResult>;
    readonly abort           : () => void;
    readonly reset           : () => void;
}

export interface KeyedChunkSyncRunner<ScopeKey extends string | number> {
    readonly progressStore   : ReadOnlyKeyedChunkSyncProgressStore<ScopeKey>;
    readonly beginGeneration : (scopeKey: ScopeKey) => ChunkSyncGenerationToken;
    readonly run             : <ItemId, ResponseData>(
        scopeKey : ScopeKey,
        params   : ChunkSyncRunParams<ItemId, ResponseData>,
        token?   : ChunkSyncGenerationToken,
    ) => Promise<ChunkSyncRunResult>;
    readonly abort           : (scopeKey?: ScopeKey) => void;
    readonly reset           : (scopeKey?: ScopeKey) => void;
}

const _DEFAULT_MAX_RETRY_COUNT     = 5;
const _DEFAULT_RETRY_BASE_DELAY_MS = 1000;
const _DEFAULT_RETRY_MAX_DELAY_MS  = 8000;

const _INITIAL_SNAPSHOT: ChunkSyncProgressSnapshot = Object.freeze({
    status         : "idle",
    totalCount     : 0,
    completedCount : 0,
    currentBatch   : 0,
    totalBatches   : 0,
    retryCount     : 0,
    lastErrorCode  : null,
    generation     : 0,
});

function _validateBatchSize(batchSize: number): void {
    if ((!Number.isInteger(batchSize)) || (batchSize <= 0)) {
        throw new Error(`AuxiliaryTypes_ChunkSync invalid batchSize: ${batchSize}`);
    }
}

export function toFailureRpcResult<T>(
    result: Exclude<ChunkSyncRunResult, { readonly ok : true }>,
): Networks_Manager.RpcResult<T> {
    if (result.reason === "serverError") {
        return {
            ok        : false,
            reason    : "serverError",
            errorCode : result.errorCode,
        };
    }
    return {
        ok     : false,
        reason : result.reason,
    };
}

export function createChunkSyncRunner(options: ChunkSyncRunnerOptions): ChunkSyncRunner {
    _validateBatchSize(options.batchSize);

    const batchSize        = options.batchSize;
    const maxRetryCount    = options.maxRetryCount ?? _DEFAULT_MAX_RETRY_COUNT;
    const retryBaseDelayMs = options.retryBaseDelayMs ?? _DEFAULT_RETRY_BASE_DELAY_MS;
    const retryMaxDelayMs  = options.retryMaxDelayMs ?? _DEFAULT_RETRY_MAX_DELAY_MS;
    const checkIsConnected = options.isConnected ?? (() => Networks_Manager.isConnected());

    const store = AuxiliaryTypes_ExternalStore.createExternalStore<ChunkSyncProgressSnapshot>(
        _INITIAL_SNAPSHOT,
        {
            equals : AuxiliaryTypes_ExternalStore.shallowEqual,
        },
    );

    const progressStore: ReadOnlyChunkSyncProgressStore = Object.freeze({
        getSnapshot : store.getSnapshot,
        subscribe   : store.subscribe,
    });

    let currentGeneration = 0;
    let retryTimeoutId    : ReturnType<typeof setTimeout> | null = null;
    let retryResolve      : (() => void) | null = null;

    const clearPendingRetryTimer = (): void => {
        if (retryTimeoutId != null) {
            const timeoutId = retryTimeoutId;
            retryTimeoutId  = null;
            globalThis.clearTimeout(timeoutId);
        }
        const resolve = retryResolve;
        retryResolve  = null;
        resolve?.();
    };

    const waitForRetryDelay = (delayMs: number, generation: number): Promise<void> => {
        clearPendingRetryTimer();
        if (generation !== currentGeneration) {
            return Promise.resolve();
        }
        return new Promise<void>(resolve => {
            let settled   = false;
            let timeoutId : ReturnType<typeof setTimeout> | null = null;
            const finish  = (): void => {
                if (settled) {
                    return;
                }
                settled = true;
                if (retryResolve === finish) {
                    retryResolve = null;
                }
                if ((timeoutId != null) && (retryTimeoutId === timeoutId)) {
                    retryTimeoutId = null;
                }
                resolve();
            };
            retryResolve = finish;
            timeoutId    = globalThis.setTimeout(finish, delayMs);
            if (!settled) {
                retryTimeoutId = timeoutId;
            }
        });
    };

    const beginGeneration = (): ChunkSyncGenerationToken => {
        const myGeneration = ++currentGeneration;
        clearPendingRetryTimer();
        return Object.freeze({
            generation : myGeneration,
            isCurrent  : () => myGeneration === currentGeneration,
        });
    };

    const abort = (): void => {
        ++currentGeneration;
        clearPendingRetryTimer();
        const prev = store.getSnapshot();
        if (prev.status === "syncing") {
            store.setState({
                ...prev,
                status     : "idle",
                retryCount : 0,
            });
        }
    };

    const reset = (): void => {
        ++currentGeneration;
        clearPendingRetryTimer();
        store.reset(false);
    };

    const run = async <ItemId, ResponseData>(
        params : ChunkSyncRunParams<ItemId, ResponseData>,
        token? : ChunkSyncGenerationToken,
    ): Promise<ChunkSyncRunResult> => {
        const activeToken = token ?? beginGeneration();
        const isValid     = (): boolean => activeToken.isCurrent() && (params.isOuterValid ? params.isOuterValid() : true);

        if (!isValid()) {
            return { ok : false, reason : "disconnected", aborted : true };
        }

        const totalCount   = params.ids.length;
        const totalBatches = Math.ceil(totalCount / batchSize);

        try {
            if (totalCount > 0) {
                store.setState({
                    status         : "syncing",
                    totalCount     : totalCount,
                    completedCount : 0,
                    currentBatch   : 0,
                    totalBatches   : totalBatches,
                    retryCount     : 0,
                    lastErrorCode  : null,
                    generation     : activeToken.generation,
                });

                let completedCount = 0;
                for (let batchIndex = 0; batchIndex < totalBatches; ++batchIndex) {
                    const chunk    = params.ids.slice(batchIndex * batchSize, (batchIndex + 1) * batchSize);
                    let retryCount = 0;

                    while (true) {
                        if (!isValid()) {
                            return { ok : false, reason : "disconnected", aborted : true };
                        }

                        const arrRes = await params.fetchChunk(chunk);
                        if (!isValid()) {
                            return { ok : false, reason : "disconnected", aborted : true };
                        }

                        if (arrRes.ok) {
                            await params.applyChunk(arrRes.data, isValid, chunk);
                            if (!isValid()) {
                                return { ok : false, reason : "disconnected", aborted : true };
                            }

                            completedCount += chunk.length;
                            if (batchIndex + 1 < totalBatches) {
                                store.setState({
                                    status         : "syncing",
                                    totalCount     : totalCount,
                                    completedCount : completedCount,
                                    currentBatch   : batchIndex + 1,
                                    totalBatches   : totalBatches,
                                    retryCount     : 0,
                                    lastErrorCode  : null,
                                    generation     : activeToken.generation,
                                });
                            }
                            break;
                        }

                        const isRateLimited = (arrRes.reason === "serverError")
                            && (arrRes.errorCode === Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0001);
                        if (isRateLimited && checkIsConnected() && (retryCount < maxRetryCount)) {
                            ++retryCount;
                            store.setState({
                                status         : "syncing",
                                totalCount     : totalCount,
                                completedCount : completedCount,
                                currentBatch   : batchIndex + 1,
                                totalBatches   : totalBatches,
                                retryCount     : retryCount,
                                lastErrorCode  : arrRes.errorCode,
                                generation     : activeToken.generation,
                            });

                            const delayMs = Math.min(retryMaxDelayMs, retryBaseDelayMs * (2 ** (retryCount - 1)));
                            await waitForRetryDelay(delayMs, activeToken.generation);
                            if (!isValid()) {
                                return { ok : false, reason : "disconnected", aborted : true };
                            }
                            if (!checkIsConnected()) {
                                store.setState({
                                    status         : "error",
                                    totalCount     : totalCount,
                                    completedCount : completedCount,
                                    currentBatch   : batchIndex + 1,
                                    totalBatches   : totalBatches,
                                    retryCount     : retryCount,
                                    lastErrorCode  : null,
                                    generation     : activeToken.generation,
                                });
                                return { ok : false, reason : "disconnected" };
                            }
                            continue;
                        }

                        store.setState({
                            status         : "error",
                            totalCount     : totalCount,
                            completedCount : completedCount,
                            currentBatch   : batchIndex + 1,
                            totalBatches   : totalBatches,
                            retryCount     : retryCount,
                            lastErrorCode  : arrRes.reason === "serverError" ? arrRes.errorCode : null,
                            generation     : activeToken.generation,
                        });
                        if (arrRes.reason === "serverError") {
                            return { ok : false, reason : "serverError", errorCode : arrRes.errorCode };
                        }
                        return { ok : false, reason : arrRes.reason };
                    }
                }
            }

            if (!isValid()) {
                return { ok : false, reason : "disconnected", aborted : true };
            }
            params.onComplete?.();
            if (!isValid()) {
                return { ok : false, reason : "disconnected", aborted : true };
            }

            store.setState({
                status         : "ready",
                totalCount     : totalCount,
                completedCount : totalCount,
                currentBatch   : totalBatches,
                totalBatches   : totalBatches,
                retryCount     : 0,
                lastErrorCode  : null,
                generation     : activeToken.generation,
            });
            return { ok : true };
        } catch (error) {
            if (isValid()) {
                const prev = store.getSnapshot();
                if (prev.status === "syncing") {
                    store.setState({
                        ...prev,
                        status        : "error",
                        lastErrorCode : null,
                    });
                }
            }
            throw error;
        }
    };

    return {
        progressStore   : progressStore,
        beginGeneration : beginGeneration,
        run             : run,
        abort           : abort,
        reset           : reset,
    };
}

export function createKeyedChunkSyncRunner<ScopeKey extends string | number>(
    options: ChunkSyncRunnerOptions,
): KeyedChunkSyncRunner<ScopeKey> {
    _validateBatchSize(options.batchSize);

    type Slot = {
        readonly runner : ChunkSyncRunner;
        subscriberCount : number;
    };

    const slotMap = new Map<ScopeKey, Slot>();

    const getOrCreateSlot = (scopeKey: ScopeKey): Slot => {
        let slot = slotMap.get(scopeKey);
        if (slot == null) {
            slot = {
                runner          : createChunkSyncRunner(options),
                subscriberCount : 0,
            };
            slotMap.set(scopeKey, slot);
        }
        return slot;
    };

    const getSnapshot = (scopeKey: ScopeKey): ChunkSyncProgressSnapshot =>
        slotMap.get(scopeKey)?.runner.progressStore.getSnapshot() ?? _INITIAL_SNAPSHOT;

    const subscribe = (
        scopeKey : ScopeKey,
        listener : AuxiliaryTypes_ExternalStore.StoreListener<ChunkSyncProgressSnapshot>,
    ): (() => void) => {
        const slot = getOrCreateSlot(scopeKey);
        ++slot.subscriberCount;
        const unsubscribeInner = slot.runner.progressStore.subscribe(listener);

        let isUnsubscribed = false;
        return () => {
            if (isUnsubscribed) {
                return;
            }
            isUnsubscribed = true;
            unsubscribeInner();
            --slot.subscriberCount;
            if ((slot.subscriberCount === 0)
                && (slotMap.get(scopeKey) === slot)
                && (slot.runner.progressStore.getSnapshot() === _INITIAL_SNAPSHOT)
            ) {
                slotMap.delete(scopeKey);
            }
        };
    };

    const progressStore: ReadOnlyKeyedChunkSyncProgressStore<ScopeKey> = Object.freeze({
        getSnapshot : getSnapshot,
        subscribe   : subscribe,
    });

    const beginGeneration = (scopeKey: ScopeKey): ChunkSyncGenerationToken =>
        getOrCreateSlot(scopeKey).runner.beginGeneration();

    const run = <ItemId, ResponseData>(
        scopeKey : ScopeKey,
        params   : ChunkSyncRunParams<ItemId, ResponseData>,
        token?   : ChunkSyncGenerationToken,
    ): Promise<ChunkSyncRunResult> => getOrCreateSlot(scopeKey).runner.run(params, token);

    const abort = (scopeKey?: ScopeKey): void => {
        if (scopeKey !== undefined) {
            slotMap.get(scopeKey)?.runner.abort();
            return;
        }
        for (const slot of Array.from(slotMap.values())) {
            slot.runner.abort();
        }
    };

    const reset = (scopeKey?: ScopeKey): void => {
        if (scopeKey !== undefined) {
            const slot = slotMap.get(scopeKey);
            if (slot != null) {
                slot.runner.reset();
                if ((slot.subscriberCount === 0) && (slotMap.get(scopeKey) === slot)) {
                    slotMap.delete(scopeKey);
                }
            }
            return;
        }
        for (const [key, slot] of Array.from(slotMap.entries())) {
            slot.runner.reset();
            if ((slot.subscriberCount === 0) && (slotMap.get(key) === slot)) {
                slotMap.delete(key);
            }
        }
    };

    return {
        progressStore   : progressStore,
        beginGeneration : beginGeneration,
        run             : run,
        abort           : abort,
        reset           : reset,
    };
}
