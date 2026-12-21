import {
    Helpers_Misc,
    Timer_TimerModel,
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

export interface CachedDataAccessorOptions<KeyType> {
    dataExpireTime? : number;
    maxRetryCount?  : number;
    retryDelayMs?   : number;
    reqData         : (key: KeyType) => void;
}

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
    private readonly _requestTimestampDict       = new Map<KeyType, number>();
    private readonly _requestRetryCountDict      = new Map<KeyType, number>();
    private readonly _requestRetryTimeoutDict    = new Map<KeyType, ReturnType<typeof setTimeout>>();
    private readonly _entrySnapshotDict          = new Map<KeyType, CachedEntrySnapshot<DataType>>();
    private readonly _keyListenerDict            = new Map<KeyType, Set<() => void>>();
    private readonly _allListeners               = new Set<(key: KeyType) => void>();

    private readonly _dataExpireTime : number;
    private readonly _maxRetryCount  : number;
    private readonly _retryDelayMs   : number;
    private readonly _reqData        : (key: KeyType) => void;

    public constructor({
        dataExpireTime = 999999,
        maxRetryCount  = 5,
        retryDelayMs   = 1000,
        reqData,
    }: CachedDataAccessorOptions<KeyType>) {
        this._dataExpireTime = dataExpireTime;
        this._maxRetryCount  = maxRetryCount;
        this._retryDelayMs   = retryDelayMs;
        this._reqData        = reqData;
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
        const serverTimestamp       = Timer_TimerModel.getServerTimestamp();
        const dataDict              = this._dataDict;
        const requestTimestampDict  = this._requestTimestampDict;
        const requestDict           = this._requestDict;
        if (requestDict.has(key)) {
            return new Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>(resolve => {
                Helpers_Misc.getExisted(requestDict.get(key)).push(resolve);

                if (serverTimestamp - (requestTimestampDict.get(key) ?? 0) > 10) {
                    requestTimestampDict.set(key, serverTimestamp);
                    this.cancelRequestRetry(key);
                    this._reqData(key);
                }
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
            requestTimestampDict.set(key, serverTimestamp);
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
                this._reqData(key);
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

    public updateOnRequestFailed(key: KeyType, error?: unknown): void {
        const hasPendingRequest = this._requestDict.has(key);
        const hasPendingRetry   = this._requestRetryTimeoutDict.has(key);
        const prevSnapshot      = this.getEntrySnapshot(key);
        if (!hasPendingRequest && !hasPendingRetry && !prevSnapshot.isFetching) {
            return;
        }

        const requestRetryCountDict = this._requestRetryCountDict;
        const failCount = (requestRetryCountDict.get(key) ?? 0) + 1;
        if (failCount > this._maxRetryCount) {
            this.cancelRequestRetry(key);

            const finalError = error ?? prevSnapshot.error ?? new Error("CachedDataAccessor request failed after retries");
            this._setEntrySnapshot(key, {
                status     : "error",
                data       : prevSnapshot.data,
                hasData    : prevSnapshot.hasData,
                isFetching : false,
                isStale    : prevSnapshot.isStale,
                error      : finalError,
                updatedAt  : prevSnapshot.updatedAt,
                revision   : prevSnapshot.revision + 1,
            });

            this._resolvePendingRequests(key, null);
            this._notifyListeners(key);
        } else {
            this._clearRetryTimeout(key);
            requestRetryCountDict.set(key, failCount);

            this._setEntrySnapshot(key, {
                status     : prevSnapshot.status,
                data       : prevSnapshot.data,
                hasData    : prevSnapshot.hasData,
                isFetching : prevSnapshot.isFetching,
                isStale    : prevSnapshot.isStale,
                error      : error ?? prevSnapshot.error,
                updatedAt  : prevSnapshot.updatedAt,
                revision   : prevSnapshot.revision + 1,
            });

            const requestRetryTimeoutDict = this._requestRetryTimeoutDict;
            const timeoutId = globalThis.setTimeout(() => {
                if (requestRetryTimeoutDict.get(key) === timeoutId) {
                    requestRetryTimeoutDict.delete(key);
                }
                this._reqData(key);
            }, this._retryDelayMs);
            requestRetryTimeoutDict.set(key, timeoutId);

            this._notifyListeners(key);
        }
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
            for (const [snapshotKey, snapshot] of this._entrySnapshotDict) {
                if (snapshot.isFetching) {
                    keys.add(snapshotKey);
                }
            }
            for (const pendingKey of keys) {
                this._abortPendingForKey(pendingKey, reason);
            }
            return;
        }

        this._abortPendingForKey(key, reason);
    }

    private _abortPendingForKey(key: KeyType, reason?: unknown): void {
        const hasPendingRequest = this._requestDict.has(key);
        const hasPendingRetry   = this._requestRetryTimeoutDict.has(key);
        const prevSnapshot      = this.getEntrySnapshot(key);
        if (!hasPendingRequest && !hasPendingRetry && !prevSnapshot.isFetching) {
            return;
        }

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

    private _resolvePendingRequests(
        key   : KeyType,
        value : AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>,
    ): void {
        const callbacks = this._requestDict.get(key);
        if (callbacks == null) {
            return;
        }
        this._requestDict.delete(key);
        this._requestTimestampDict.delete(key);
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
    }
}
