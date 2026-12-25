import {
    Logger,
    type AuxiliaryTypes_AuxiliaryTypes,
    type AuxiliaryTypes_CachedDataAccessor,
} from "../internal.ts";

export type ReadResourceKey = string | number | null;
export type ReadResourceListener = () => void;
export type ReadResourceSnapshot<DataType> = AuxiliaryTypes_CachedDataAccessor.CachedEntrySnapshot<DataType>;

/** 对外暴露的只读响应式读模型接口（未来 React 仅需 1 个 useReadResource(resource, key)）。 */
export interface ReadResource<KeyType, DataType> {
    readonly getSnapshot   : (key: KeyType) => ReadResourceSnapshot<DataType>;
    readonly subscribe     : (key: KeyType, listener: ReadResourceListener) => () => void;
    readonly subscribeAll  : (listener: (cacheKey: ReadResourceKey) => void) => () => void;
    /** 始终等待最新鲜数据；失败或被中止时 resolve(null)，保持旧调用方 100% 兼容。 */
    readonly load          : (key: KeyType, forceNew?: boolean) => Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>;
    /** 面向 UI 挂载的语义化预热入口；若当前无有效缓存且未在请求中则触发 load，内部吞掉异常不产生未捕获 Promise 拒绝。 */
    readonly ensureLoaded  : (key: KeyType) => void;
    readonly invalidate    : (key: KeyType, options?: AuxiliaryTypes_CachedDataAccessor.CachedInvalidateOptions) => void;
    readonly invalidateAll : (options?: AuxiliaryTypes_CachedDataAccessor.CachedInvalidateOptions) => void;
}

/** 仅留在 Model/Provider 内部私有的写控制器。 */
export interface ReadResourceController<KeyType, DataType, CacheKey extends ReadResourceKey = ReadResourceKey> {
    readonly resource              : ReadResource<KeyType, DataType>;
    readonly setData               : (
        key      : KeyType,
        data     : AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>,
        options? : { readonly persist?: boolean },
    ) => void;
    readonly setDataAndPersist?    : (key: KeyType, data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>) => Promise<void>;
    /** @deprecated Temporary bridge until Phase 5 migrates remaining Models/Providers to fetchData. */
    readonly updateOnRequestFailed : (key: KeyType, error?: unknown) => void;
    readonly abortPending          : (key?: KeyType, reason?: unknown) => void;
    readonly clearMemory           : (options?: { notify?: boolean }) => void;
    readonly hasKey                : (key: KeyType) => boolean;
    readonly getCachedAccessor     : () => AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<CacheKey, DataType>;
}

export interface MemoryReadResourceOptions<KeyType, DataType, CacheKey extends ReadResourceKey = ReadResourceKey> {
    readonly accessor      : AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<CacheKey, DataType>;
    readonly normalizeKey? : (key: KeyType) => CacheKey;
    /** 可选：写入内存快照前执行不可变归一化（如 Array/Set/Map 复制并冻结）。 */
    readonly normalizeData?: (data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>) => AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>;
}

export interface LayeredReadResourceOptions<
    KeyType,
    DataType,
    VersionType = unknown,
    CacheKey extends ReadResourceKey = ReadResourceKey,
> {
    readonly accessor                    : AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<CacheKey, DataType>;
    readonly normalizeKey?               : (key: KeyType) => CacheKey;
    readonly normalizeData?              : (data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>) => AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>;
    /** 若省略，则视为不可变（write-once）本地存储：只要 readLocal 返回非 null/undefined 即判定为新鲜命中。 */
    readonly getVersion?                 : (key: KeyType) => Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<VersionType>>;
    /** 若返回 true 表示本地数据满足最新 version；否则视为过期。当 getVersion 省略时不调用。 */
    readonly isLocalFresh?               : (localData: DataType, version: VersionType, key: KeyType) => boolean;
    /** 若返回 null/undefined 表示本地未命中（例如尚未登录无 userId 时可直接返回 null）。 */
    readonly readLocal                   : (key: KeyType) => Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>;
    /** 写入本地 IndexedDB；失败时仅 Logger.warn，不阻断内存快照更新。 */
    readonly writeLocal                  : (key: KeyType, data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>) => Promise<void>;
    /**
     * 当 IDB 命中但版本已过期时，是否先用旧数据水合快照（status:"ready", isStale:true, isFetching:true）。
     * 默认 true（适合摘要/地图/录像信息等 SWR 占位场景）；
     * 对 SerialWar / 存档 / 编辑器草稿等严禁展示旧状态的资源必须显式传 false。
     */
    readonly hydrateStaleLocal?          : boolean;
    /**
     * 当 getVersion() 返回 null/undefined 时是否直接短路返回 null（不查 IDB 与网络）。
     * 默认 true（匹配 NormalMap/Mpw/Rw/Spm/Me/Campaigns/RogueLike 既有语义）。
     */
    readonly returnNullOnMissingVersion? : boolean;
}

interface ListenerHub<CacheKey extends ReadResourceKey> {
    readonly subscribe    : (cacheKey: CacheKey, listener: ReadResourceListener) => () => void;
    readonly subscribeAll : (listener: (cacheKey: ReadResourceKey) => void) => () => void;
    readonly notify       : (cacheKey: CacheKey) => void;
}

interface InFlightPipeline<DataType> {
    readonly promise    : Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>;
    readonly resolve    : (value: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>) => void;
    readonly generation : number;
    readonly epoch      : number;
    forceNetwork        : boolean;
    stage               : "pre-network" | "network";
    settled             : boolean;
}

function _createListenerHub<CacheKey extends ReadResourceKey>(): ListenerHub<CacheKey> {
    const _keyListenerDict = new Map<CacheKey, Set<ReadResourceListener>>();
    const _allListeners    = new Set<(cacheKey: ReadResourceKey) => void>();

    const subscribe = (cacheKey: CacheKey, listener: ReadResourceListener): (() => void) => {
        let keyListeners = _keyListenerDict.get(cacheKey);
        if (keyListeners == null) {
            keyListeners = new Set<ReadResourceListener>();
            _keyListenerDict.set(cacheKey, keyListeners);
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
            if ((activeListeners.size === 0) && (_keyListenerDict.get(cacheKey) === activeListeners)) {
                _keyListenerDict.delete(cacheKey);
            }
        };
    };

    const subscribeAll = (listener: (cacheKey: ReadResourceKey) => void): (() => void) => {
        const activeListeners = _allListeners;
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

    const notify = (cacheKey: CacheKey): void => {
        const keyListeners = _keyListenerDict.get(cacheKey);
        if (keyListeners != null) {
            for (const listener of Array.from(keyListeners)) {
                if (keyListeners.has(listener)) {
                    listener();
                }
            }
        }

        const allListeners = _allListeners;
        for (const listener of Array.from(allListeners)) {
            if (allListeners.has(listener)) {
                listener(cacheKey);
            }
        }
    };

    return {
        subscribe    : subscribe,
        subscribeAll : subscribeAll,
        notify       : notify,
    };
}

function _isSameSemanticSnapshot<DataType>(
    a : ReadResourceSnapshot<DataType>,
    b : Omit<ReadResourceSnapshot<DataType>, "revision">,
): boolean {
    return (a.status === b.status)
        && Object.is(a.data, b.data)
        && (a.hasData === b.hasData)
        && (a.isFetching === b.isFetching)
        && (a.isStale === b.isStale)
        && Object.is(a.error, b.error)
        && Object.is(a.updatedAt, b.updatedAt);
}

function _isUntouchedIdleSnapshot<DataType>(snapshot: ReadResourceSnapshot<DataType>): boolean {
    return (snapshot.status === "idle")
        && (snapshot.data === null)
        && (!snapshot.hasData)
        && (!snapshot.isFetching)
        && (!snapshot.isStale)
        && (snapshot.error === null)
        && (snapshot.updatedAt === null);
}

export function createMemoryReadResource<
    KeyType,
    DataType,
    CacheKey extends ReadResourceKey = KeyType extends ReadResourceKey ? KeyType : ReadResourceKey,
>(
    options: MemoryReadResourceOptions<KeyType, DataType, CacheKey>,
): ReadResourceController<KeyType, DataType, CacheKey> {
    const accessor      = options.accessor;
    const toCacheKey    = options.normalizeKey ?? ((key: KeyType): CacheKey => key as unknown as CacheKey);
    const normalizeData = options.normalizeData;
    const hub           = _createListenerHub<CacheKey>();

    let _isSuppressingClearNotify = false;
    const _suppressedKeys         = new Set<CacheKey>();
    const _trackedCacheKeys       = new Set<CacheKey>();

    accessor.subscribeAll((cacheKey) => {
        if (_isSuppressingClearNotify) {
            _suppressedKeys.add(cacheKey);
            return;
        }
        const snap = accessor.getEntrySnapshot(cacheKey);
        if ((snap.status !== "idle") || snap.hasData || snap.isFetching || (snap.error !== null)) {
            _trackedCacheKeys.add(cacheKey);
        }
        hub.notify(cacheKey);
    });

    const getSnapshot = (key: KeyType): ReadResourceSnapshot<DataType> => {
        return accessor.getEntrySnapshot(toCacheKey(key));
    };

    const _loadCacheKey = (
        cacheKey : CacheKey,
        forceNew = false,
    ): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>> => {
        _trackedCacheKeys.add(cacheKey);
        try {
            return accessor.getData(cacheKey, forceNew).catch((error) => {
                Logger.warn("[ReadResource] memory load failed:", error);
                accessor.abortPending(cacheKey, error);
                return null;
            });
        } catch (error) {
            Logger.warn("[ReadResource] memory load threw synchronously:", error);
            accessor.abortPending(cacheKey, error);
            return Promise.resolve(null);
        }
    };

    const load = (
        key      : KeyType,
        forceNew = false,
    ): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>> => {
        return _loadCacheKey(toCacheKey(key), forceNew);
    };

    const ensureLoaded = (key: KeyType): void => {
        if (getSnapshot(key).isFetching) {
            return;
        }
        void load(key, false).catch(() => null);
    };

    const invalidate = (
        key        : KeyType,
        invOptions?: AuxiliaryTypes_CachedDataAccessor.CachedInvalidateOptions,
    ): void => {
        const cacheKey = toCacheKey(key);
        accessor.invalidate(cacheKey, {
            clearData : invOptions?.clearData ?? false,
            refetch   : false,
        });
        if ((invOptions?.refetch ?? false) && (!accessor.getEntrySnapshot(cacheKey).isFetching)) {
            void _loadCacheKey(cacheKey, true);
        }
    };

    const invalidateAll = (
        invOptions?: AuxiliaryTypes_CachedDataAccessor.CachedInvalidateOptions,
    ): void => {
        const refetch       = invOptions?.refetch ?? false;
        const keysToRefetch = refetch ? Array.from(_trackedCacheKeys) : [];
        accessor.invalidateAll({
            clearData : invOptions?.clearData ?? false,
            refetch   : false,
        });
        if (refetch) {
            for (const cacheKey of keysToRefetch) {
                if (!accessor.getEntrySnapshot(cacheKey).isFetching) {
                    void _loadCacheKey(cacheKey, true);
                }
            }
        }
    };

    const setData = (
        key  : KeyType,
        data : AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>,
    ): void => {
        const cacheKey = toCacheKey(key);
        _trackedCacheKeys.add(cacheKey);
        const normalized = normalizeData ? normalizeData(data) : data;
        accessor.setData(cacheKey, normalized);
    };

    const updateOnRequestFailed = (key: KeyType, error?: unknown): void => {
        accessor.updateOnRequestFailed(toCacheKey(key), error);
    };

    const abortPending = (key?: KeyType, reason?: unknown): void => {
        if (key === undefined) {
            accessor.abortPending(undefined, reason);
            return;
        }
        accessor.abortPending(toCacheKey(key), reason);
    };

    const clearMemory = (clearOptions?: { notify?: boolean }): void => {
        _isSuppressingClearNotify = true;
        _suppressedKeys.clear();
        try {
            accessor.abortPending();
            accessor.invalidateAll({ clearData : true });
            _trackedCacheKeys.clear();
        } finally {
            _isSuppressingClearNotify = false;
        }

        const keysToNotify = Array.from(_suppressedKeys);
        _suppressedKeys.clear();
        if (clearOptions?.notify !== false) {
            for (const cacheKey of keysToNotify) {
                hub.notify(cacheKey);
            }
        }
    };

    const hasKey = (key: KeyType): boolean => {
        return accessor.getHasKey(toCacheKey(key));
    };

    const resource: ReadResource<KeyType, DataType> = {
        getSnapshot   : getSnapshot,
        subscribe     : (key, listener) => hub.subscribe(toCacheKey(key), listener),
        subscribeAll  : hub.subscribeAll,
        load          : load,
        ensureLoaded  : ensureLoaded,
        invalidate    : invalidate,
        invalidateAll : invalidateAll,
    };

    return {
        resource              : resource,
        setData               : setData,
        updateOnRequestFailed : updateOnRequestFailed,
        abortPending          : abortPending,
        clearMemory           : clearMemory,
        hasKey                : hasKey,
        getCachedAccessor     : () => accessor,
    };
}

export function createLayeredReadResource<
    KeyType,
    DataType,
    VersionType = unknown,
    CacheKey extends ReadResourceKey = KeyType extends ReadResourceKey ? KeyType : ReadResourceKey,
>(
    options: LayeredReadResourceOptions<KeyType, DataType, VersionType, CacheKey>,
): ReadResourceController<KeyType, DataType, CacheKey> {
    const accessor                   = options.accessor;
    const toCacheKey                 = options.normalizeKey ?? ((key: KeyType): CacheKey => key as unknown as CacheKey);
    const normalizeData              = options.normalizeData;
    const hydrateStaleLocal          = options.hydrateStaleLocal ?? true;
    const returnNullOnMissingVersion = options.returnNullOnMissingVersion ?? true;
    const hub                        = _createListenerHub<CacheKey>();

    const _snapshotDict   = new Map<CacheKey, ReadResourceSnapshot<DataType>>();
    const _keyByCacheKey  = new Map<CacheKey, KeyType>();
    const _generationDict = new Map<CacheKey, number>();
    const _inFlightDict   = new Map<CacheKey, InFlightPipeline<DataType>>();

    let _nextGeneration                   = 0;
    let _clearEpoch                       = 0;
    let _suppressAccessorSync             = false;
    let _forceNextAccessorNotify          = false;
    let _suppressedSyncKeys: Set<CacheKey> | null = null;

    const _getRawSnapshot = (cacheKey: CacheKey): ReadResourceSnapshot<DataType> => {
        return _snapshotDict.get(cacheKey) ?? accessor.getEntrySnapshot(cacheKey);
    };

    const _publishSnapshot = (
        cacheKey    : CacheKey,
        nextFields  : Omit<ReadResourceSnapshot<DataType>, "revision">,
        forceNotify = false,
    ): boolean => {
        const prev = _getRawSnapshot(cacheKey);
        if ((!forceNotify) && _isSameSemanticSnapshot(prev, nextFields)) {
            return false;
        }
        const nextSnap = Object.freeze<ReadResourceSnapshot<DataType>>({
            status     : nextFields.status,
            data       : nextFields.data,
            hasData    : nextFields.hasData,
            isFetching : nextFields.isFetching,
            isStale    : nextFields.isStale,
            error      : nextFields.error,
            updatedAt  : nextFields.updatedAt,
            revision   : prev.revision + 1,
        });
        _snapshotDict.set(cacheKey, nextSnap);
        hub.notify(cacheKey);
        return true;
    };

    const _syncFromAccessor = (cacheKey: CacheKey): void => {
        if (_suppressAccessorSync) {
            _suppressedSyncKeys?.add(cacheKey);
            return;
        }
        const forceNotify = _forceNextAccessorNotify;
        _forceNextAccessorNotify = false;

        const accSnap = accessor.getEntrySnapshot(cacheKey);
        if (!accSnap.isFetching) {
            const pipeline = _inFlightDict.get(cacheKey);
            if ((pipeline != null) && (pipeline.stage === "network")) {
                _inFlightDict.delete(cacheKey);
            }
        }

        _publishSnapshot(
            cacheKey,
            {
                status     : accSnap.status,
                data       : accSnap.data,
                hasData    : accSnap.hasData,
                isFetching : accSnap.isFetching,
                isStale    : accSnap.isStale,
                error      : accSnap.error,
                updatedAt  : accSnap.updatedAt,
            },
            forceNotify,
        );
    };

    accessor.subscribeAll((cacheKey) => {
        _syncFromAccessor(cacheKey);
    });

    const _isPipelineCurrent = (cacheKey: CacheKey, pipeline: InFlightPipeline<DataType>): boolean => {
        return (!pipeline.settled)
            && (pipeline.epoch === _clearEpoch)
            && (_generationDict.get(cacheKey) === pipeline.generation);
    };

    const _settlePipeline = (
        cacheKey : CacheKey,
        pipeline : InFlightPipeline<DataType>,
        value    : AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>,
    ): void => {
        if (_inFlightDict.get(cacheKey) === pipeline) {
            _inFlightDict.delete(cacheKey);
        }
        if (!pipeline.settled) {
            pipeline.settled = true;
            pipeline.resolve(value);
        }
    };

    const _persistLocal = async (
        key  : KeyType,
        data : AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>,
    ): Promise<void> => {
        try {
            await options.writeLocal(key, data);
        } catch (error) {
            Logger.warn("[ReadResource] writeLocal failed:", error);
        }
    };

    const getSnapshot = (key: KeyType): ReadResourceSnapshot<DataType> => {
        return _getRawSnapshot(toCacheKey(key));
    };

    const _upgradeInFlightToForceNetwork = (
        cacheKey : CacheKey,
        pipeline : InFlightPipeline<DataType>,
    ): void => {
        pipeline.forceNetwork = true;
        const cur = _getRawSnapshot(cacheKey);
        if (!cur.isFetching) {
            _publishSnapshot(cacheKey, {
                status     : cur.hasData ? "ready" : "loading",
                data       : cur.hasData ? cur.data : null,
                hasData    : cur.hasData,
                isFetching : true,
                isStale    : cur.hasData ? cur.isStale : false,
                error      : null,
                updatedAt  : cur.updatedAt,
            });
        }
    };

    const load = (
        key      : KeyType,
        forceNew = false,
    ): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>> => {
        const cacheKey = toCacheKey(key);
        _keyByCacheKey.set(cacheKey, key);

        const existing = _inFlightDict.get(cacheKey);
        if (existing != null) {
            if (forceNew) {
                _upgradeInFlightToForceNetwork(cacheKey, existing);
            }
            return existing.promise;
        }

        const curSnap = _getRawSnapshot(cacheKey);
        const isMemoryReadyFresh = (!forceNew)
            && accessor.getHasKey(cacheKey)
            && (curSnap.status === "ready")
            && (!curSnap.isStale);
        if (isMemoryReadyFresh && (options.getVersion == null)) {
            return Promise.resolve(curSnap.data);
        }

        let resolvePipeline!: (value: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>) => void;
        const promise = new Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>((resolve) => {
            resolvePipeline = resolve;
        });

        const generation = ++_nextGeneration;
        _generationDict.set(cacheKey, generation);
        const pipeline: InFlightPipeline<DataType> = {
            promise      : promise,
            resolve      : resolvePipeline,
            generation   : generation,
            epoch        : _clearEpoch,
            forceNetwork : forceNew,
            stage        : forceNew ? "network" : "pre-network",
            settled      : false,
        };
        _inFlightDict.set(cacheKey, pipeline);

        if (forceNew) {
            void (async () => {
                try {
                    const netData = await accessor.getData(cacheKey, true);
                    _settlePipeline(cacheKey, pipeline, netData ?? null);
                } catch (error) {
                    Logger.warn("[ReadResource] forced network load failed:", error);
                    if (_isPipelineCurrent(cacheKey, pipeline)) {
                        accessor.abortPending(cacheKey, error);
                    }
                    _settlePipeline(cacheKey, pipeline, null);
                }
            })();
            return pipeline.promise;
        }

        if (!isMemoryReadyFresh) {
            _publishSnapshot(cacheKey, {
                status     : curSnap.hasData ? "ready" : "loading",
                data       : curSnap.hasData ? curSnap.data : null,
                hasData    : curSnap.hasData,
                isFetching : true,
                isStale    : curSnap.hasData ? curSnap.isStale : false,
                error      : null,
                updatedAt  : curSnap.updatedAt,
            });
        }

        if (!_isPipelineCurrent(cacheKey, pipeline)) {
            return pipeline.promise;
        }

        void (async () => {
            try {
                let version: AuxiliaryTypes_AuxiliaryTypes.Undefinable<VersionType> = null;
                if (options.getVersion != null) {
                    try {
                        version = await options.getVersion(key);
                    } catch (error) {
                        Logger.warn("[ReadResource] getVersion failed:", error);
                        version = null;
                    }

                    if (!_isPipelineCurrent(cacheKey, pipeline)) {
                        return;
                    }

                    if ((version == null) && returnNullOnMissingVersion && (!pipeline.forceNetwork)) {
                        if (_inFlightDict.get(cacheKey) === pipeline) {
                            _inFlightDict.delete(cacheKey);
                        }
                        const snap = _getRawSnapshot(cacheKey);
                        _publishSnapshot(cacheKey, {
                            status     : snap.hasData ? "ready" : "idle",
                            data       : snap.hasData ? snap.data : null,
                            hasData    : snap.hasData,
                            isFetching : false,
                            isStale    : snap.hasData ? snap.isStale : false,
                            error      : null,
                            updatedAt  : snap.updatedAt,
                        });
                        _settlePipeline(cacheKey, pipeline, null);
                        return;
                    }

                    if ((!pipeline.forceNetwork) && (version != null) && (options.isLocalFresh != null)) {
                        const memSnap = _getRawSnapshot(cacheKey);
                        if (accessor.getHasKey(cacheKey)
                            && (memSnap.status === "ready")
                            && (!memSnap.isStale)
                            && (memSnap.data != null)
                        ) {
                            let isMemFresh = false;
                            try {
                                isMemFresh = Boolean(options.isLocalFresh(memSnap.data, version, key));
                            } catch (error) {
                                Logger.warn("[ReadResource] isLocalFresh failed:", error);
                                isMemFresh = false;
                            }
                            if (isMemFresh) {
                                _settlePipeline(cacheKey, pipeline, memSnap.data);
                                return;
                            }
                        }
                    }

                    const postVerSnap = _getRawSnapshot(cacheKey);
                    if (!postVerSnap.isFetching) {
                        if (postVerSnap.hasData && (!hydrateStaleLocal)) {
                            _suppressAccessorSync = true;
                            try {
                                accessor.invalidate(cacheKey, { clearData : true, refetch : false });
                            } finally {
                                _suppressAccessorSync = false;
                            }
                            _publishSnapshot(cacheKey, {
                                status     : "loading",
                                data       : null,
                                hasData    : false,
                                isFetching : true,
                                isStale    : false,
                                error      : null,
                                updatedAt  : null,
                            });
                        } else if (postVerSnap.hasData) {
                            _suppressAccessorSync = true;
                            try {
                                accessor.invalidate(cacheKey, { clearData : false, refetch : false });
                            } finally {
                                _suppressAccessorSync = false;
                            }
                            _publishSnapshot(cacheKey, {
                                status     : "ready",
                                data       : postVerSnap.data,
                                hasData    : true,
                                isFetching : true,
                                isStale    : true,
                                error      : null,
                                updatedAt  : postVerSnap.updatedAt,
                            });
                        } else {
                            _publishSnapshot(cacheKey, {
                                status     : "loading",
                                data       : null,
                                hasData    : false,
                                isFetching : true,
                                isStale    : false,
                                error      : null,
                                updatedAt  : null,
                            });
                        }

                        if (!_isPipelineCurrent(cacheKey, pipeline)) {
                            return;
                        }
                    }
                }

                if (!pipeline.forceNetwork) {
                    let localData: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>;
                    try {
                        localData = await options.readLocal(key);
                    } catch (error) {
                        Logger.warn("[ReadResource] readLocal failed:", error);
                        localData = null;
                    }

                    if (!_isPipelineCurrent(cacheKey, pipeline)) {
                        return;
                    }

                    if ((localData != null) && (!pipeline.forceNetwork)) {
                        let isFresh = false;
                        if (options.getVersion == null) {
                            isFresh = true;
                        } else if ((version != null) && (options.isLocalFresh != null)) {
                            try {
                                isFresh = Boolean(options.isLocalFresh(localData, version, key));
                            } catch (error) {
                                Logger.warn("[ReadResource] isLocalFresh failed:", error);
                                isFresh = false;
                            }
                        }

                        const normalizedLocal = normalizeData ? normalizeData(localData) : localData;
                        if (isFresh) {
                            if (_inFlightDict.get(cacheKey) === pipeline) {
                                _inFlightDict.delete(cacheKey);
                            }
                            accessor.setData(cacheKey, normalizedLocal);
                            _settlePipeline(cacheKey, pipeline, normalizedLocal ?? null);
                            return;
                        }

                        if (hydrateStaleLocal && (!_getRawSnapshot(cacheKey).hasData)) {
                            _suppressAccessorSync = true;
                            try {
                                accessor.setData(cacheKey, normalizedLocal);
                                accessor.invalidate(cacheKey);
                            } finally {
                                _suppressAccessorSync = false;
                            }
                        }
                    }
                }

                pipeline.stage = "network";
                try {
                    const netData = await accessor.getData(cacheKey, true);
                    _settlePipeline(cacheKey, pipeline, netData ?? null);
                } catch (error) {
                    Logger.warn("[ReadResource] network load failed:", error);
                    if (_isPipelineCurrent(cacheKey, pipeline)) {
                        accessor.abortPending(cacheKey, error);
                    }
                    _settlePipeline(cacheKey, pipeline, null);
                }
            } catch (error) {
                Logger.warn("[ReadResource] layered load pipeline failed:", error);
                if (_isPipelineCurrent(cacheKey, pipeline)) {
                    if (_inFlightDict.get(cacheKey) === pipeline) {
                        _inFlightDict.delete(cacheKey);
                    }
                    const snap = _getRawSnapshot(cacheKey);
                    _publishSnapshot(cacheKey, {
                        status     : snap.hasData ? "ready" : "error",
                        data       : snap.hasData ? snap.data : null,
                        hasData    : snap.hasData,
                        isFetching : false,
                        isStale    : snap.hasData ? snap.isStale : false,
                        error      : error,
                        updatedAt  : snap.updatedAt,
                    });
                    _settlePipeline(cacheKey, pipeline, null);
                }
            }
        })();

        return pipeline.promise;
    };

    const ensureLoaded = (key: KeyType): void => {
        const cacheKey = toCacheKey(key);
        const snap = _getRawSnapshot(cacheKey);
        if (snap.isFetching || _inFlightDict.has(cacheKey)) {
            return;
        }
        if ((options.getVersion == null) && (snap.status === "ready") && (!snap.isStale) && accessor.getHasKey(cacheKey)) {
            return;
        }
        void load(key, false).catch(() => null);
    };

    const _applySetData = (
        key  : KeyType,
        data : AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>,
    ): AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType> => {
        const cacheKey = toCacheKey(key);
        _keyByCacheKey.set(cacheKey, key);

        const normalized = normalizeData ? normalizeData(data) : data;
        _generationDict.set(cacheKey, ++_nextGeneration);

        const pipeline = _inFlightDict.get(cacheKey);
        if (pipeline != null) {
            _inFlightDict.delete(cacheKey);
        }

        _forceNextAccessorNotify = true;
        try {
            accessor.setData(cacheKey, normalized);
        } finally {
            _forceNextAccessorNotify = false;
        }

        if ((pipeline != null) && (!pipeline.settled)) {
            pipeline.settled = true;
            pipeline.resolve(normalized ?? null);
        }

        return normalized;
    };

    const setData = (
        key         : KeyType,
        data        : AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>,
        setOptions? : { readonly persist?: boolean },
    ): void => {
        const normalized = _applySetData(key, data);
        if (setOptions?.persist !== false) {
            void _persistLocal(key, normalized);
        }
    };

    const setDataAndPersist = (
        key  : KeyType,
        data : AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>,
    ): Promise<void> => {
        const normalized = _applySetData(key, data);
        return _persistLocal(key, normalized);
    };

    const updateOnRequestFailed = (key: KeyType, error?: unknown): void => {
        accessor.updateOnRequestFailed(toCacheKey(key), error);
    };

    const _abortSingleKey = (cacheKey: CacheKey, reason?: unknown): void => {
        _generationDict.set(cacheKey, ++_nextGeneration);
        const pipeline = _inFlightDict.get(cacheKey);
        if (pipeline != null) {
            _inFlightDict.delete(cacheKey);
        }

        if (pipeline?.stage === "pre-network") {
            const cur = _getRawSnapshot(cacheKey);
            const hasReason = reason != null;
            _publishSnapshot(cacheKey, {
                status     : cur.hasData ? "ready" : (hasReason ? "error" : "idle"),
                data       : cur.data,
                hasData    : cur.hasData,
                isFetching : false,
                isStale    : cur.isStale,
                error      : hasReason ? reason : null,
                updatedAt  : cur.updatedAt,
            });
            accessor.abortPending(cacheKey, reason);
        } else {
            accessor.abortPending(cacheKey, reason);
            const cur = _getRawSnapshot(cacheKey);
            if (cur.isFetching) {
                const hasReason = reason != null;
                _publishSnapshot(cacheKey, {
                    status     : cur.hasData ? "ready" : (hasReason ? "error" : "idle"),
                    data       : cur.data,
                    hasData    : cur.hasData,
                    isFetching : false,
                    isStale    : cur.isStale,
                    error      : hasReason ? reason : null,
                    updatedAt  : cur.updatedAt,
                });
            }
        }

        if ((pipeline != null) && (!pipeline.settled)) {
            pipeline.settled = true;
            pipeline.resolve(null);
        }
    };

    const abortPending = (key?: KeyType, reason?: unknown): void => {
        if (key === undefined) {
            const pendingKeys = new Set<CacheKey>();
            for (const pendingKey of _inFlightDict.keys()) {
                pendingKeys.add(pendingKey);
            }
            for (const [snapKey, snap] of _snapshotDict) {
                if (snap.isFetching) {
                    pendingKeys.add(snapKey);
                }
            }
            for (const pendingKey of pendingKeys) {
                _abortSingleKey(pendingKey, reason);
            }
            accessor.abortPending(undefined, reason);
            return;
        }

        _abortSingleKey(toCacheKey(key), reason);
    };

    const clearMemory = (clearOptions?: { notify?: boolean }): void => {
        ++_clearEpoch;

        const affectedKeys = new Set<CacheKey>();
        for (const [snapKey, snap] of _snapshotDict) {
            if (!_isUntouchedIdleSnapshot(snap)) {
                affectedKeys.add(snapKey);
            }
        }

        const pendingPipelines = Array.from(_inFlightDict.entries());
        _inFlightDict.clear();
        for (const [cacheKey, pipeline] of pendingPipelines) {
            affectedKeys.add(cacheKey);
            if (!pipeline.settled) {
                pipeline.settled = true;
                pipeline.resolve(null);
            }
        }

        _suppressAccessorSync = true;
        _suppressedSyncKeys   = affectedKeys;
        try {
            accessor.abortPending();
            accessor.invalidateAll({ clearData : true });
        } finally {
            _suppressAccessorSync = false;
            _suppressedSyncKeys   = null;
        }

        _keyByCacheKey.clear();
        _generationDict.clear();

        for (const cacheKey of affectedKeys) {
            const prev = _getRawSnapshot(cacheKey);
            const idleSnap = Object.freeze<ReadResourceSnapshot<DataType>>({
                status     : "idle",
                data       : null,
                hasData    : false,
                isFetching : false,
                isStale    : false,
                error      : null,
                updatedAt  : null,
                revision   : prev.revision + 1,
            });
            _snapshotDict.set(cacheKey, idleSnap);
        }

        if (clearOptions?.notify !== false) {
            for (const cacheKey of affectedKeys) {
                hub.notify(cacheKey);
            }
        }
    };

    const _syncInvalidatedSnapshot = (
        cacheKey          : CacheKey,
        clearData         : boolean,
        touchedByAccessor : boolean,
    ): void => {
        if ((!_snapshotDict.has(cacheKey)) && (!touchedByAccessor)) {
            return;
        }
        if (!_snapshotDict.has(cacheKey)) {
            _snapshotDict.set(cacheKey, accessor.getEntrySnapshot(cacheKey));
            hub.notify(cacheKey);
            return;
        }
        const cur = _getRawSnapshot(cacheKey);
        if (clearData) {
            _publishSnapshot(cacheKey, {
                status     : cur.isFetching ? "loading" : "idle",
                data       : null,
                hasData    : false,
                isFetching : cur.isFetching,
                isStale    : false,
                error      : cur.isFetching ? cur.error : null,
                updatedAt  : null,
            });
        } else if (!cur.isStale) {
            _publishSnapshot(cacheKey, {
                status     : cur.status,
                data       : cur.data,
                hasData    : cur.hasData,
                isFetching : cur.isFetching,
                isStale    : true,
                error      : cur.error,
                updatedAt  : cur.updatedAt,
            });
        }
    };

    const invalidate = (
        key        : KeyType,
        invOptions?: AuxiliaryTypes_CachedDataAccessor.CachedInvalidateOptions,
    ): void => {
        const cacheKey  = toCacheKey(key);
        const clearData = invOptions?.clearData ?? false;
        const refetch   = invOptions?.refetch ?? false;
        if (refetch || _snapshotDict.has(cacheKey) || accessor.getHasKey(cacheKey)) {
            _keyByCacheKey.set(cacheKey, key);
        }

        const suppressedKeys = new Set<CacheKey>();
        _suppressAccessorSync = true;
        _suppressedSyncKeys   = suppressedKeys;
        try {
            accessor.invalidate(cacheKey, { clearData : clearData, refetch : false });
        } finally {
            _suppressAccessorSync = false;
            _suppressedSyncKeys   = null;
        }
        _syncInvalidatedSnapshot(cacheKey, clearData, suppressedKeys.has(cacheKey));

        if (refetch) {
            const inFlight = _inFlightDict.get(cacheKey);
            if (inFlight != null) {
                _upgradeInFlightToForceNetwork(cacheKey, inFlight);
            } else if (!_getRawSnapshot(cacheKey).isFetching) {
                void load(key, true).catch(() => null);
            }
        }
    };

    const invalidateAll = (
        invOptions?: AuxiliaryTypes_CachedDataAccessor.CachedInvalidateOptions,
    ): void => {
        const clearData = invOptions?.clearData ?? false;
        const refetch   = invOptions?.refetch ?? false;

        const keys = new Set<CacheKey>();
        for (const key of _snapshotDict.keys()) {
            keys.add(key);
        }
        for (const key of _inFlightDict.keys()) {
            keys.add(key);
        }
        for (const key of _keyByCacheKey.keys()) {
            keys.add(key);
        }

        const suppressedKeys = new Set<CacheKey>();
        _suppressAccessorSync = true;
        _suppressedSyncKeys   = suppressedKeys;
        try {
            accessor.invalidateAll({ clearData : clearData, refetch : false });
        } finally {
            _suppressAccessorSync = false;
            _suppressedSyncKeys   = null;
        }
        for (const cacheKey of suppressedKeys) {
            keys.add(cacheKey);
        }
        for (const cacheKey of keys) {
            _syncInvalidatedSnapshot(cacheKey, clearData, suppressedKeys.has(cacheKey));
        }

        if (refetch) {
            for (const cacheKey of keys) {
                const inFlight = _inFlightDict.get(cacheKey);
                if (inFlight != null) {
                    _upgradeInFlightToForceNetwork(cacheKey, inFlight);
                } else {
                    const origKey = _keyByCacheKey.get(cacheKey);
                    if ((origKey !== undefined) && (!(_snapshotDict.get(cacheKey)?.isFetching))) {
                        void load(origKey, true).catch(() => null);
                    }
                }
            }
        }
    };

    const hasKey = (key: KeyType): boolean => {
        return accessor.getHasKey(toCacheKey(key));
    };

    const resource: ReadResource<KeyType, DataType> = {
        getSnapshot   : getSnapshot,
        subscribe     : (key, listener) => hub.subscribe(toCacheKey(key), listener),
        subscribeAll  : hub.subscribeAll,
        load          : load,
        ensureLoaded  : ensureLoaded,
        invalidate    : invalidate,
        invalidateAll : invalidateAll,
    };

    return {
        resource              : resource,
        setData               : setData,
        setDataAndPersist     : setDataAndPersist,
        updateOnRequestFailed : updateOnRequestFailed,
        abortPending          : abortPending,
        clearMemory           : clearMemory,
        hasKey                : hasKey,
        getCachedAccessor     : () => accessor,
    };
}
