import {
    Helpers_Misc,
    Logger,
    Networks_Manager,
    Timer_TimerModel,
    Utils_ServerErrorCode,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../internal.ts";

export type CachedEntryStatus = "idle" | "loading" | "ready" | "error";

export interface CachedEntrySnapshot<DataType> {
    readonly status     : CachedEntryStatus;
    readonly data       : AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>;
    readonly hasData    : boolean;
    readonly isFetching : boolean;
    readonly isStale    : boolean;
    readonly error      : unknown;
    readonly updatedAt  : number | null;
    readonly revision   : number;
}

export interface CachedInvalidateOptions {
    /** 默认 false：保留旧 data 并标 isStale=true（SWR）；为 true 时清空 data 并置 hasData=false。 */
    clearData? : boolean;
    /** 默认 false：为 true 时立即触发重新请求（若当前无进行中请求）。 */
    refetch?   : boolean;
}

export type CachedDataAccessorOptions<KeyType, DataType = unknown> = {
    fetchData?      : (key: KeyType) => Promise<Networks_Manager.RpcResult<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>>;
    fetchBatch?     : (keys: readonly KeyType[]) => Promise<Networks_Manager.RpcResult<ReadonlyMap<KeyType, AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>>>;
    maxBatchSize?   : number;
    batchWindowMs?  : number;
    onDataFetched?  : (key: KeyType, data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>) => void | Promise<void>;
    dataExpireTime? : number;
    maxRetryCount?  : number;
    retryDelayMs?   : number;
};

type BatchRetryRecord<KeyType> = {
    timeoutId        : ReturnType<typeof setTimeout>;
    readonly entries : Map<KeyType, number>;
};

const _IDLE_ENTRY_SNAPSHOT = Object.freeze<CachedEntrySnapshot<unknown>>({
    status     : "idle",
    data       : null,
    hasData    : false,
    isFetching : false,
    isStale    : false,
    error      : null,
    updatedAt  : null,
    revision   : 0,
});

export class CachedDataAccessor<KeyType, DataType> {
    private readonly _dataDict                   = new Map<KeyType, AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>();
    private readonly _dataTimestampDict          = new Map<KeyType, number>();
    private readonly _requestDict                = new Map<KeyType, ((data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>) => void)[]>();
    private readonly _activeFetchTokenDict       = new Map<KeyType, number>();
    private readonly _requestRetryCountDict      = new Map<KeyType, number>();
    private readonly _requestRetryTimeoutDict    = new Map<KeyType, ReturnType<typeof setTimeout>>();
    private readonly _pendingBatchKeyMap         = new Map<KeyType, number>();
    private readonly _batchRetryRecordSet        = new Set<BatchRetryRecord<KeyType>>();
    private readonly _entrySnapshotDict          = new Map<KeyType, CachedEntrySnapshot<DataType>>();
    private readonly _keyListenerDict            = new Map<KeyType, Set<() => void>>();
    private readonly _allListeners               = new Set<(key: KeyType) => void>();

    private readonly _dataExpireTime : number;
    private readonly _maxRetryCount  : number;
    private readonly _retryDelayMs   : number;
    private readonly _fetchData      : ((key: KeyType) => Promise<Networks_Manager.RpcResult<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>>) | null;
    private readonly _fetchBatch     : ((keys: readonly KeyType[]) => Promise<Networks_Manager.RpcResult<ReadonlyMap<KeyType, AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>>>) | null;
    private readonly _maxBatchSize   : number;
    private readonly _batchWindowMs  : number;
    private readonly _onDataFetched  : ((key: KeyType, data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>) => void | Promise<void>) | null;
    private _batchFlushScheduled     = false;
    private _batchFlushTimeoutId     : ReturnType<typeof setTimeout> | null = null;
    private _nextFetchToken          = 0;

    public constructor(options: CachedDataAccessorOptions<KeyType, DataType>) {
        if ((options.fetchData == null) && (options.fetchBatch == null)) {
            throw Helpers_Misc.newError("CachedDataAccessor requires fetchData or fetchBatch.");
        }
        const maxBatchSize = options.maxBatchSize ?? 64;
        if ((!Number.isInteger(maxBatchSize)) || (maxBatchSize <= 0)) {
            throw Helpers_Misc.newError(`CachedDataAccessor invalid maxBatchSize: ${maxBatchSize}`);
        }

        this._dataExpireTime = options.dataExpireTime ?? 999999;
        this._maxRetryCount  = options.maxRetryCount ?? 5;
        this._retryDelayMs   = options.retryDelayMs ?? 1000;
        this._fetchData      = options.fetchData ?? null;
        this._fetchBatch     = options.fetchBatch ?? null;
        this._maxBatchSize   = maxBatchSize;
        this._batchWindowMs  = Math.max(0, options.batchWindowMs ?? 0);
        this._onDataFetched  = options.onDataFetched ?? null;
    }

    public getEntrySnapshot(key: KeyType): CachedEntrySnapshot<DataType> {
        return this._entrySnapshotDict.get(key) ?? (_IDLE_ENTRY_SNAPSHOT as CachedEntrySnapshot<DataType>);
    }

    public subscribe(key: KeyType, listener: () => void): () => void {
        let keyListeners = this._keyListenerDict.get(key);
        if (keyListeners == null) {
            keyListeners = new Set<() => void>();
            this._keyListenerDict.set(key, keyListeners);
        }
        const activeListeners = keyListeners;
        activeListeners.add(listener);

        let isUnsubscribed = false;
        return () => {
            if (isUnsubscribed) {
                return;
            }
            isUnsubscribed = true;
            activeListeners.delete(listener);
            if ((activeListeners.size === 0) && (this._keyListenerDict.get(key) === activeListeners)) {
                this._keyListenerDict.delete(key);
            }
        };
    }

    public subscribeAll(listener: (key: KeyType) => void): () => void {
        const activeListeners = this._allListeners;
        activeListeners.add(listener);

        let isUnsubscribed = false;
        return () => {
            if (isUnsubscribed) {
                return;
            }
            isUnsubscribed = true;
            activeListeners.delete(listener);
        };
    }

    public getData(key: KeyType, forceNew = false): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>> {
        const serverTimestamp = Timer_TimerModel.getServerTimestamp();
        const dataDict        = this._dataDict;
        const requestDict     = this._requestDict;
        if (requestDict.has(key)) {
            return new Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>(resolve => {
                Helpers_Misc.getExisted(requestDict.get(key)).push(resolve);
            });
        }

        const currentSnapshot = this.getEntrySnapshot(key);
        if ((!forceNew)                                                                         &&
            (dataDict.has(key))                                                                 &&
            (currentSnapshot.status === "ready")                                                &&
            (!currentSnapshot.isStale)                                                          &&
            (serverTimestamp - (this._dataTimestampDict.get(key) ?? 0) <= this._dataExpireTime)
        ) {
            return Promise.resolve(dataDict.get(key) ?? null);
        }

        return new Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>(resolve => {
            const callbacks = [resolve];
            requestDict.set(key, callbacks);
            this.cancelRequestRetry(key);

            const hasData = dataDict.has(key);
            this._setEntrySnapshot(key, {
                status     : hasData ? "ready" : "loading",
                data       : hasData ? (dataDict.get(key) ?? null) : null,
                hasData    : hasData,
                isFetching : true,
                isStale    : hasData ? currentSnapshot.isStale : false,
                error      : null,
                updatedAt  : currentSnapshot.updatedAt,
                revision   : currentSnapshot.revision + 1,
            });
            this._notifyListeners(key);
            if (requestDict.get(key) === callbacks) {
                this._startFetch(key);
            }
        });
    }

    // getRequestedKeyArray: (): KeyType[] => {
    //     const keyArray: KeyType[] = [];
    //     for (const [key] of dataDict) {
    //         keyArray.push(key);
    //     }
    //     for (const [key] of requestDict) {
    //         keyArray.push(key);
    //     }

    //     return keyArray;
    // },

    public setData(key: KeyType, data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>): void {
        this._activeFetchTokenDict.delete(key);
        this._removePendingBatchKey(key);
        this.cancelRequestRetry(key);

        const serverTimestamp = Timer_TimerModel.getServerTimestamp();
        this._dataTimestampDict.set(key, serverTimestamp);
        this._dataDict.set(key, data);

        const normalizedData = data ?? null;
        const prevSnapshot = this.getEntrySnapshot(key);
        this._setEntrySnapshot(key, {
            status     : "ready",
            data       : normalizedData,
            hasData    : true,
            isFetching : false,
            isStale    : false,
            error      : null,
            updatedAt  : serverTimestamp,
            revision   : prevSnapshot.revision + 1,
        });

        this._resolvePendingRequests(key, normalizedData);
        this._notifyListeners(key);
    }

    public getHasKey(key: KeyType): boolean {
        return this._dataDict.has(key);
    }

    public invalidate(key: KeyType, options?: CachedInvalidateOptions): void {
        const clearData   = options?.clearData ?? false;
        const refetch     = options?.refetch ?? false;
        const hasSnapshot = this._entrySnapshotDict.has(key);
        const hasData     = this._dataDict.has(key);

        if (clearData) {
            if (hasSnapshot || hasData) {
                this._dataDict.delete(key);
                this._dataTimestampDict.delete(key);

                const prevSnapshot = this.getEntrySnapshot(key);
                const nextStatus: CachedEntryStatus = prevSnapshot.isFetching ? "loading" : "idle";
                const nextError = prevSnapshot.isFetching ? prevSnapshot.error : null;
                if (hasData
                    || prevSnapshot.hasData
                    || (prevSnapshot.data !== null)
                    || prevSnapshot.isStale
                    || (prevSnapshot.updatedAt !== null)
                    || (prevSnapshot.status !== nextStatus)
                    || (prevSnapshot.error !== nextError)
                ) {
                    this._setEntrySnapshot(key, {
                        status     : nextStatus,
                        data       : null,
                        hasData    : false,
                        isFetching : prevSnapshot.isFetching,
                        isStale    : false,
                        error      : nextError,
                        updatedAt  : null,
                        revision   : prevSnapshot.revision + 1,
                    });
                    this._notifyListeners(key);
                }
            }
        } else if (hasSnapshot || hasData) {
            const prevSnapshot = this.getEntrySnapshot(key);
            if (!prevSnapshot.isStale) {
                this._setEntrySnapshot(key, {
                    status     : prevSnapshot.status,
                    data       : prevSnapshot.data,
                    hasData    : prevSnapshot.hasData,
                    isFetching : prevSnapshot.isFetching,
                    isStale    : true,
                    error      : prevSnapshot.error,
                    updatedAt  : prevSnapshot.updatedAt,
                    revision   : prevSnapshot.revision + 1,
                });
                this._notifyListeners(key);
            }
        }

        if (refetch && !this._requestDict.has(key)) {
            void this.getData(key, true);
        }
    }

    public invalidateAll(options?: CachedInvalidateOptions): void {
        const keys = new Set<KeyType>();
        for (const key of this._entrySnapshotDict.keys()) {
            keys.add(key);
        }
        for (const key of this._dataDict.keys()) {
            keys.add(key);
        }
        for (const key of this._requestDict.keys()) {
            keys.add(key);
        }
        for (const key of keys) {
            this.invalidate(key, options);
        }
    }

    public abortPending(key?: KeyType, reason?: unknown): void {
        if (key === undefined) {
            const keys = new Set<KeyType>();
            for (const pendingKey of this._requestDict.keys()) {
                keys.add(pendingKey);
            }
            for (const retryKey of this._requestRetryTimeoutDict.keys()) {
                keys.add(retryKey);
            }
            for (const batchKey of this._pendingBatchKeyMap.keys()) {
                keys.add(batchKey);
            }
            for (const record of this._batchRetryRecordSet) {
                for (const retryKey of record.entries.keys()) {
                    keys.add(retryKey);
                }
            }
            for (const tokenKey of this._activeFetchTokenDict.keys()) {
                keys.add(tokenKey);
            }
            for (const [snapshotKey, snapshot] of this._entrySnapshotDict) {
                if (snapshot.isFetching) {
                    keys.add(snapshotKey);
                }
            }
            this._pendingBatchKeyMap.clear();
            this._clearBatchFlushTimer();
            this._clearAllBatchRetryTimers();
            for (const pendingKey of keys) {
                this._abortPendingForKey(pendingKey, reason);
            }
            return;
        }

        this._abortPendingForKey(key, reason);
    }

    private _abortPendingForKey(key: KeyType, reason?: unknown): void {
        const hasPendingRequest = this._requestDict.has(key);
        const hasPendingRetry   = this._requestRetryTimeoutDict.has(key) || this._hasBatchRetryForKey(key);
        const hasPendingBatch   = this._pendingBatchKeyMap.has(key);
        const hasActiveFetch    = this._activeFetchTokenDict.has(key);
        const prevSnapshot      = this.getEntrySnapshot(key);
        if (!hasPendingRequest && !hasPendingRetry && !hasPendingBatch && !hasActiveFetch && !prevSnapshot.isFetching) {
            return;
        }

        this._activeFetchTokenDict.delete(key);
        this._removePendingBatchKey(key);
        this.cancelRequestRetry(key);

        const hasReason = reason != null;
        const nextStatus: CachedEntryStatus = prevSnapshot.hasData
            ? "ready"
            : (hasReason ? "error" : "idle");
        const nextError = hasReason ? reason : null;
        this._setEntrySnapshot(key, {
            status     : nextStatus,
            data       : prevSnapshot.data,
            hasData    : prevSnapshot.hasData,
            isFetching : false,
            isStale    : prevSnapshot.isStale,
            error      : nextError,
            updatedAt  : prevSnapshot.updatedAt,
            revision   : prevSnapshot.revision + 1,
        });

        this._resolvePendingRequests(key, null);
        this._notifyListeners(key);
    }

    private _setEntrySnapshot(key: KeyType, snapshot: CachedEntrySnapshot<DataType>): void {
        this._entrySnapshotDict.set(key, Object.freeze(snapshot));
    }

    private _startFetch(key: KeyType): void {
        const token = ++this._nextFetchToken;
        this._activeFetchTokenDict.set(key, token);

        if (this._fetchBatch != null) {
            this._enqueueBatchKey(key, token);
            return;
        }

        const fetchData = this._fetchData!;
        let resultPromise: Promise<Networks_Manager.RpcResult<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>>;
        try {
            resultPromise = fetchData(key);
        } catch (error) {
            this._onFetchException(key, token, error);
            return;
        }

        Promise.resolve(resultPromise).then(
            res => this._onFetchResolved(key, token, res),
            error => this._onFetchException(key, token, error),
        );
    }

    private _enqueueBatchKey(key: KeyType, token: number): void {
        this._pendingBatchKeyMap.set(key, token);
        if (this._pendingBatchKeyMap.size >= this._maxBatchSize) {
            this._flushPendingBatch();
            return;
        }

        if (this._batchWindowMs <= 0) {
            if (!this._batchFlushScheduled) {
                this._batchFlushScheduled = true;
                Promise.resolve().then(() => {
                    this._batchFlushScheduled = false;
                    this._flushPendingBatch();
                });
            }
        } else if (this._batchFlushTimeoutId == null) {
            this._batchFlushTimeoutId = globalThis.setTimeout(() => {
                this._batchFlushTimeoutId = null;
                this._flushPendingBatch();
            }, this._batchWindowMs);
        }
    }

    private _flushPendingBatch(): void {
        this._clearBatchFlushTimer();
        if (this._pendingBatchKeyMap.size === 0) {
            return;
        }

        const entries: [KeyType, number][] = [];
        for (const [key, token] of this._pendingBatchKeyMap) {
            if ((this._activeFetchTokenDict.get(key) === token) && this._requestDict.has(key)) {
                entries.push([key, token]);
            }
        }
        this._pendingBatchKeyMap.clear();

        if (entries.length === 0) {
            return;
        }

        const maxBatchSize = this._maxBatchSize;
        for (let i = 0; i < entries.length; i += maxBatchSize) {
            this._dispatchBatch(entries.slice(i, i + maxBatchSize));
        }
    }

    private _dispatchBatch(entries: [KeyType, number][]): void {
        const fetchBatch = this._fetchBatch;
        if ((fetchBatch == null) || (entries.length === 0)) {
            return;
        }

        const keys = entries.map(([key]) => key);
        let resultPromise: Promise<Networks_Manager.RpcResult<ReadonlyMap<KeyType, AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>>>;
        try {
            resultPromise = fetchBatch(keys);
        } catch (error) {
            this._onBatchException(entries, error);
            return;
        }

        Promise.resolve(resultPromise).then(
            res => this._onBatchResolved(entries, res),
            error => this._onBatchException(entries, error),
        );
    }

    private _onBatchResolved(
        entries : [KeyType, number][],
        res     : Networks_Manager.RpcResult<ReadonlyMap<KeyType, AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>>,
    ): void {
        const surviving: [KeyType, number][] = [];
        for (const entry of entries) {
            if (this._activeFetchTokenDict.get(entry[0]) === entry[1]) {
                surviving.push(entry);
            }
        }
        if (surviving.length === 0) {
            return;
        }

        if (res.ok) {
            for (const [key, token] of surviving) {
                if (this._activeFetchTokenDict.get(key) !== token) {
                    continue;
                }
                const value = res.data.get(key) ?? null;
                this._activeFetchTokenDict.delete(key);
                this.setData(key, value);
                this._invokeOnDataFetched(key, value);
            }
            return;
        }

        const error = new Networks_Manager.RpcError(res.reason, res.errorCode);
        const isRateLimited = (res.reason === "serverError")
            && (res.errorCode === Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0001);
        if (isRateLimited && Networks_Manager.isConnected()) {
            const retryEntries     = new Map<KeyType, number>();
            const exhaustedEntries : [KeyType, number][] = [];
            for (const [key, token] of surviving) {
                const failCount = (this._requestRetryCountDict.get(key) ?? 0) + 1;
                if (failCount <= this._maxRetryCount) {
                    this._requestRetryCountDict.set(key, failCount);
                    retryEntries.set(key, token);
                } else {
                    exhaustedEntries.push([key, token]);
                }
            }

            for (const [key, token] of exhaustedEntries) {
                this._failActiveFetch(key, token, error);
            }

            for (const [key, token] of Array.from(retryEntries)) {
                if ((this._activeFetchTokenDict.get(key) !== token) || (!this._requestDict.has(key))) {
                    retryEntries.delete(key);
                }
            }

            if (retryEntries.size > 0) {
                for (const key of retryEntries.keys()) {
                    const prevSnapshot = this.getEntrySnapshot(key);
                    this._setEntrySnapshot(key, {
                        status     : prevSnapshot.status,
                        data       : prevSnapshot.data,
                        hasData    : prevSnapshot.hasData,
                        isFetching : prevSnapshot.isFetching,
                        isStale    : prevSnapshot.isStale,
                        error      : error,
                        updatedAt  : prevSnapshot.updatedAt,
                        revision   : prevSnapshot.revision + 1,
                    });
                }

                const batchRetryRecordSet = this._batchRetryRecordSet;
                const record: BatchRetryRecord<KeyType> = {
                    timeoutId : null as unknown as ReturnType<typeof setTimeout>,
                    entries   : retryEntries,
                };
                record.timeoutId = globalThis.setTimeout(() => {
                    batchRetryRecordSet.delete(record);
                    const nextEntries: [KeyType, number][] = [];
                    for (const [key, token] of record.entries) {
                        if ((this._activeFetchTokenDict.get(key) === token) && this._requestDict.has(key)) {
                            nextEntries.push([key, token]);
                        }
                    }
                    if (nextEntries.length === 0) {
                        return;
                    }
                    if (!Networks_Manager.isConnected()) {
                        const disconnectError = new Networks_Manager.RpcError("disconnected");
                        for (const [key, token] of nextEntries) {
                            this._failActiveFetch(key, token, disconnectError);
                        }
                        return;
                    }
                    for (const entry of nextEntries) {
                        const nextToken = ++this._nextFetchToken;
                        this._activeFetchTokenDict.set(entry[0], nextToken);
                        entry[1] = nextToken;
                    }
                    this._dispatchBatch(nextEntries);
                }, this._retryDelayMs);
                batchRetryRecordSet.add(record);

                for (const key of Array.from(retryEntries.keys())) {
                    if (record.entries.has(key)) {
                        this._notifyListeners(key);
                    }
                }
            }
            return;
        }

        for (const [key, token] of surviving) {
            this._failActiveFetch(key, token, error);
        }
    }

    private _onBatchException(entries: [KeyType, number][], error: unknown): void {
        const finalError = error ?? new Error("CachedDataAccessor fetchBatch failed");
        for (const [key, token] of entries) {
            this._failActiveFetch(key, token, finalError);
        }
    }

    private _onFetchResolved(
        key   : KeyType,
        token : number,
        res   : Networks_Manager.RpcResult<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>,
    ): void {
        if (this._activeFetchTokenDict.get(key) !== token) {
            return;
        }

        if (res.ok) {
            this._activeFetchTokenDict.delete(key);
            this.setData(key, res.data);
            this._invokeOnDataFetched(key, res.data ?? null);
            return;
        }

        const isRateLimited = (res.reason === "serverError")
            && (res.errorCode === Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0001);
        if (isRateLimited && Networks_Manager.isConnected()) {
            const failCount = (this._requestRetryCountDict.get(key) ?? 0) + 1;
            if (failCount <= this._maxRetryCount) {
                this._clearRetryTimeout(key);
                this._requestRetryCountDict.set(key, failCount);

                const prevSnapshot = this.getEntrySnapshot(key);
                this._setEntrySnapshot(key, {
                    status     : prevSnapshot.status,
                    data       : prevSnapshot.data,
                    hasData    : prevSnapshot.hasData,
                    isFetching : prevSnapshot.isFetching,
                    isStale    : prevSnapshot.isStale,
                    error      : new Networks_Manager.RpcError(res.reason, res.errorCode),
                    updatedAt  : prevSnapshot.updatedAt,
                    revision   : prevSnapshot.revision + 1,
                });

                const requestRetryTimeoutDict = this._requestRetryTimeoutDict;
                const timeoutId = globalThis.setTimeout(() => {
                    if (requestRetryTimeoutDict.get(key) === timeoutId) {
                        requestRetryTimeoutDict.delete(key);
                    }
                    if ((this._activeFetchTokenDict.get(key) !== token) || (!this._requestDict.has(key))) {
                        return;
                    }
                    if (!Networks_Manager.isConnected()) {
                        this._failActiveFetch(key, token, new Networks_Manager.RpcError("disconnected"));
                        return;
                    }
                    this._startFetch(key);
                }, this._retryDelayMs);
                requestRetryTimeoutDict.set(key, timeoutId);

                this._notifyListeners(key);
                return;
            }
        }

        this._failActiveFetch(key, token, new Networks_Manager.RpcError(res.reason, res.errorCode));
    }

    private _onFetchException(key: KeyType, token: number, error: unknown): void {
        if (this._activeFetchTokenDict.get(key) !== token) {
            return;
        }
        this._failActiveFetch(key, token, error ?? new Error("CachedDataAccessor fetchData failed"));
    }

    private _failActiveFetch(key: KeyType, token: number, error: unknown): void {
        if (this._activeFetchTokenDict.get(key) !== token) {
            return;
        }
        this._activeFetchTokenDict.delete(key);
        this._removePendingBatchKey(key);
        this.cancelRequestRetry(key);

        const prevSnapshot = this.getEntrySnapshot(key);
        this._setEntrySnapshot(key, {
            status     : "error",
            data       : prevSnapshot.data,
            hasData    : prevSnapshot.hasData,
            isFetching : false,
            isStale    : prevSnapshot.isStale,
            error      : error,
            updatedAt  : prevSnapshot.updatedAt,
            revision   : prevSnapshot.revision + 1,
        });

        this._resolvePendingRequests(key, null);
        this._notifyListeners(key);
    }

    private _resolvePendingRequests(
        key   : KeyType,
        value : AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>,
    ): void {
        const callbacks = this._requestDict.get(key);
        if (callbacks == null) {
            return;
        }
        this._requestDict.delete(key);
        for (const cb of callbacks) {
            cb(value);
        }
    }

    private _notifyListeners(key: KeyType): void {
        const keyListeners = this._keyListenerDict.get(key);
        if (keyListeners != null) {
            for (const listener of Array.from(keyListeners)) {
                if (keyListeners.has(listener)) {
                    listener();
                }
            }
        }

        const allListeners = this._allListeners;
        for (const listener of Array.from(allListeners)) {
            if (allListeners.has(listener)) {
                listener(key);
            }
        }
    }

    private _invokeOnDataFetched(
        key   : KeyType,
        value : AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>,
    ): void {
        const onDataFetched = this._onDataFetched;
        if (onDataFetched == null) {
            return;
        }
        try {
            const ret = onDataFetched(key, value);
            if (ret != null) {
                Promise.resolve(ret).catch(err => {
                    Logger.warn("[CachedDataAccessor] onDataFetched rejected:", err);
                });
            }
        } catch (err) {
            Logger.warn("[CachedDataAccessor] onDataFetched threw:", err);
        }
    }

    private _removePendingBatchKey(key: KeyType): void {
        if (this._pendingBatchKeyMap.delete(key) && (this._pendingBatchKeyMap.size === 0)) {
            this._clearBatchFlushTimer();
        }
    }

    private _clearBatchFlushTimer(): void {
        if (this._batchFlushTimeoutId != null) {
            const timeoutId = this._batchFlushTimeoutId;
            this._batchFlushTimeoutId = null;
            globalThis.clearTimeout(timeoutId);
        }
    }

    private _hasBatchRetryForKey(key: KeyType): boolean {
        for (const record of this._batchRetryRecordSet) {
            if (record.entries.has(key)) {
                return true;
            }
        }
        return false;
    }

    private _removeKeyFromBatchRetries(key: KeyType): void {
        for (const record of Array.from(this._batchRetryRecordSet)) {
            if (record.entries.delete(key) && (record.entries.size === 0)) {
                this._batchRetryRecordSet.delete(record);
                globalThis.clearTimeout(record.timeoutId);
            }
        }
    }

    private _clearAllBatchRetryTimers(): void {
        for (const record of Array.from(this._batchRetryRecordSet)) {
            this._batchRetryRecordSet.delete(record);
            globalThis.clearTimeout(record.timeoutId);
        }
    }

    private _clearRetryTimeout(key: KeyType): void {
        const requestRetryTimeoutDict = this._requestRetryTimeoutDict;
        const timeoutId = requestRetryTimeoutDict.get(key);
        if (timeoutId != null) {
            requestRetryTimeoutDict.delete(key);
            globalThis.clearTimeout(timeoutId);
        }
    }

    private cancelRequestRetry(key: KeyType): void {
        this._requestRetryCountDict.set(key, 0);
        this._clearRetryTimeout(key);
        this._removeKeyFromBatchRetries(key);
    }
}
