import {
    AuxiliaryTypes_ExternalStore,
    LocalData_Utils,
    Logger,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../internal.ts";

const DEFAULT_MAX_INIT_ATTEMPTS         = 3;
const DEFAULT_BLOCKED_TIMEOUT_MS        = 5_000;
export const MAX_GRANULAR_MUTATION_KEYS = 128;

export interface IndexedDbUpgradeContext {
    readonly oldVersion  : number;
    readonly newVersion  : number | null;
    readonly transaction : IDBTransaction | null;
}

export type IndexedDbUpgradeCallback = (
    database : IDBDatabase,
    context  : IndexedDbUpgradeContext,
) => void;

export interface IndexedDbMigrationStep {
    readonly toVersion : number;
    readonly migrate   : (database: IDBDatabase, context: IndexedDbUpgradeContext) => void;
}

export interface IndexedDbSchemaDefinition {
    readonly stores      : ReadonlyArray<{ readonly initStore: (database: IDBDatabase) => void }>;
    readonly migrations? : ReadonlyArray<IndexedDbMigrationStep>;
}

export type IndexedDbConnectionState =
    | "idle"
    | "connecting"
    | "open"
    | "blocked"
    | "closedByVersionChange"
    | "versionError"
    | "degraded";

export type IndexedDbHealthSnapshot = Readonly<{
    connectionState : IndexedDbConnectionState;
    isDegraded      : boolean;
    needsRefresh    : boolean;
    lastErrorName   : string | null;
    revision        : number;
}>;

export type IndexedDbHealthListener =
    AuxiliaryTypes_ExternalStore.StoreListener<IndexedDbHealthSnapshot>;

export type IndexedDbMutationEvent =
    | Readonly<{
        storeKind : "store1";
        storeName : string;
        op        : "keys";
        keys      : readonly (string | number)[];
    }>
    | Readonly<{
        storeKind : "store2";
        storeName : string;
        op        : "keyPairs";
        keyPairs  : readonly (readonly [number, number])[];
    }>
    | Readonly<{
        storeKind : "store2";
        storeName : string;
        op        : "key1";
        key1      : number;
    }>
    | Readonly<{
        storeKind : "store1" | "store2";
        storeName : string;
        op        : "all";
    }>;

export type IndexedDbMutationListener = (event: IndexedDbMutationEvent) => void;

export interface IndexedDbAccessorConfig {
    readonly getDatabaseName    : () => string;
    readonly getDatabaseVersion : () => number;
    readonly logPrefix          : string;
    readonly maxInitAttempts?   : number;
    readonly blockedTimeoutMs?  : number;
}

export interface IndexedDbStoreOptions<ValueType, EncodedValueType> {
    readonly storeName : string;
    readonly encode    : (data: ValueType) => EncodedValueType;
    readonly decode    : (data: EncodedValueType) => ValueType;
}

export interface IndexedDbStore1<KeyType extends string | number, ValueType, EncodedValueType> {
    initStore(databaseForInit: IDBDatabase): void;
    getData(key: KeyType): Promise<ValueType | null>;
    getAllDataDict(): Promise<Map<KeyType, ValueType>>;
    getAllEncodedDataDict(): Promise<Map<KeyType, EncodedValueType>>;
    getAllDataCount(): Promise<number>;
    setData(key: KeyType, value: AuxiliaryTypes_AuxiliaryTypes.Undefinable<ValueType>): Promise<void>;
    setDataBatch(entries: ReadonlyArray<readonly [KeyType, AuxiliaryTypes_AuxiliaryTypes.Undefinable<ValueType>]>): Promise<void>;
    clearMemoryCache(): void;
    invalidateMemoryCacheKey(key: KeyType): void;
    invalidateMemoryCacheKeys(keys: ReadonlyArray<KeyType>): void;
    clearStore(): Promise<void>;
}

export interface IndexedDbStore2<ValueType, EncodedValueType> {
    initStore(databaseForInit: IDBDatabase): void;
    getData(key1: number, key2: number): Promise<ValueType | null>;
    getAllDataDict(): Promise<Map<number, Map<number, ValueType>>>;
    getAllDataDictForKey1(key1: number): Promise<Map<number, ValueType>>;
    getAllEncodedDataDict(): Promise<Map<number, Map<number, EncodedValueType>>>;
    getAllDataCount(): Promise<number>;
    setData(key1: number, key2: number, value: AuxiliaryTypes_AuxiliaryTypes.Undefinable<ValueType>): Promise<void>;
    setDataBatch(entries: ReadonlyArray<readonly [number, number, AuxiliaryTypes_AuxiliaryTypes.Undefinable<ValueType>]>): Promise<void>;
    clearMemoryCache(): void;
    invalidateMemoryCacheKey(key1: number, key2: number): void;
    invalidateMemoryCacheKeys(pairs: ReadonlyArray<readonly [number, number]>): void;
    invalidateMemoryCacheForKey1(key1: number): void;
    clearStore(): Promise<void>;
    deleteForKey1(key1: number): Promise<void>;
}

export interface IndexedDbAccessorInstance {
    readonly initDatabase       : (onUpgradeNeeded: IndexedDbUpgradeCallback) => Promise<void>;
    readonly getConnectionState : () => IndexedDbConnectionState;
    readonly getHealthSnapshot  : () => IndexedDbHealthSnapshot;
    readonly subscribeHealth    : (listener: IndexedDbHealthListener) => () => void;
    readonly subscribeMutation  : (listener: IndexedDbMutationListener) => () => void;
    readonly resetForTest       : () => void;
    readonly Store1             : new <KeyType extends string | number, ValueType, EncodedValueType>(
        options: IndexedDbStoreOptions<ValueType, EncodedValueType>,
    ) => IndexedDbStore1<KeyType, ValueType, EncodedValueType>;
    readonly Store2             : new <ValueType, EncodedValueType>(
        options: IndexedDbStoreOptions<ValueType, EncodedValueType>,
    ) => IndexedDbStore2<ValueType, EncodedValueType>;
}

class NonRetryableBlockedTimeoutError extends Error {
    public constructor(timeoutMs: number) {
        super(`IndexedDB open blocked timeout after ${timeoutMs}ms.`);
        this.name = "NonRetryableBlockedTimeoutError";
    }
}

export function applySchemaUpgrade(
    database : IDBDatabase,
    context  : IndexedDbUpgradeContext,
    schema   : IndexedDbSchemaDefinition,
): void {
    const targetVersion = context.newVersion ?? database.version;
    const migrations    = schema.migrations ?? [];
    const seenVersions  = new Set<number>();

    for (const step of migrations) {
        if ((!Number.isInteger(step.toVersion)) || (step.toVersion <= 0)) {
            throw new Error(`IndexedDB migration toVersion must be a positive integer: ${step.toVersion}`);
        }
        if (seenVersions.has(step.toVersion)) {
            throw new Error(`Duplicate IndexedDB migration step for version ${step.toVersion}`);
        }
        seenVersions.add(step.toVersion);
    }

    const pendingSteps = migrations
        .filter(step => (step.toVersion > context.oldVersion) && (step.toVersion <= targetVersion))
        .sort((a, b) => a.toVersion - b.toVersion);

    for (const step of pendingSteps) {
        step.migrate(database, context);
    }

    for (const schemaStore of schema.stores) {
        schemaStore.initStore(database);
    }
}

function getIndexedDbFactory(): IDBFactory | null {
    if ((typeof window !== "undefined") && (window.indexedDB != null)) {
        return window.indexedDB;
    }
    if ((typeof globalThis !== "undefined") && (globalThis.indexedDB != null)) {
        return globalThis.indexedDB;
    }
    return null;
}

interface KeyRangeConstructor {
    readonly bound?: (lower: unknown, upper: unknown, lowerOpen?: boolean, upperOpen?: boolean) => IDBKeyRange;
}

function createKey1Range(key1: number): IDBKeyRange | undefined {
    const keyRangeCtor: KeyRangeConstructor | undefined = (typeof IDBKeyRange !== "undefined")
        ? IDBKeyRange
        : ((typeof window !== "undefined")
            ? (window as unknown as { IDBKeyRange?: KeyRangeConstructor }).IDBKeyRange
            : undefined)
            ?? (globalThis as unknown as { IDBKeyRange?: KeyRangeConstructor }).IDBKeyRange;
    if ((keyRangeCtor != null) && (typeof keyRangeCtor.bound === "function")) {
        return keyRangeCtor.bound([key1, -Infinity], [key1, Infinity]);
    }
    return undefined;
}

function isErrorWithName(err: unknown, name: string): boolean {
    return (typeof err === "object")
        && (err !== null)
        && ((err as { name?: unknown }).name === name);
}

function extractErrorName(err: unknown): string | null {
    if (typeof err === "string") {
        const trimmed = err.trim();
        return trimmed.length > 0 ? trimmed : null;
    }
    if ((typeof err === "object") && (err !== null)) {
        const name = (err as { name?: unknown }).name;
        if (typeof name === "string") {
            const trimmed = name.trim();
            return trimmed.length > 0 ? trimmed : null;
        }
    }
    return null;
}

function closeDatabaseSafely(database: IDBDatabase | null | undefined): void {
    if (database == null) {
        return;
    }
    try {
        database.close();
    } catch {
        // nothing to do
    }
}

function abortTransactionSafely(tx: IDBTransaction | null | undefined): void {
    if ((tx == null) || (typeof tx.abort !== "function")) {
        return;
    }
    try {
        tx.abort();
    } catch {
        // nothing to do
    }
}

export function createIndexedDbAccessor(config: IndexedDbAccessorConfig): IndexedDbAccessorInstance {
    const logPrefix        = config.logPrefix;
    const maxInitAttempts  = config.maxInitAttempts ?? DEFAULT_MAX_INIT_ATTEMPTS;
    const blockedTimeoutMs = config.blockedTimeoutMs ?? DEFAULT_BLOCKED_TIMEOUT_MS;

    let currentDatabase        : IDBDatabase | null = null;
    let databaseInitialization : Promise<void> | null = null;
    let connectionState        : IndexedDbConnectionState = "idle";
    let resetGeneration        = 0;
    let activeBlockedTimer     : ReturnType<typeof setTimeout> | null = null;
    const _healthStore = AuxiliaryTypes_ExternalStore.createExternalStore<IndexedDbHealthSnapshot>({
        connectionState : "idle",
        isDegraded      : false,
        needsRefresh    : false,
        lastErrorName   : null,
        revision        : 0,
    });
    const _mutationListeners = new Set<IndexedDbMutationListener>();

    function _setConnectionState(nextState: IndexedDbConnectionState, errorName?: string | null): void {
        connectionState = nextState;
        const nextIsDegraded   = nextState === "degraded";
        const nextNeedsRefresh = (nextState === "closedByVersionChange") || (nextState === "versionError");
        const normalizedError  = extractErrorName(errorName);
        _healthStore.update(prev => {
            const nextLastErrorName = ((nextState === "open") || (nextState === "idle"))
                ? null
                : (normalizedError ?? prev.lastErrorName);
            if (
                Object.is(prev.connectionState, nextState)
                && Object.is(prev.isDegraded, nextIsDegraded)
                && Object.is(prev.needsRefresh, nextNeedsRefresh)
                && Object.is(prev.lastErrorName, nextLastErrorName)
            ) {
                return prev;
            }
            return {
                connectionState : nextState,
                isDegraded      : nextIsDegraded,
                needsRefresh    : nextNeedsRefresh,
                lastErrorName   : nextLastErrorName,
                revision        : prev.revision + 1,
            };
        });
    }

    function _emitMutation(event: IndexedDbMutationEvent): void {
        for (const listener of Array.from(_mutationListeners)) {
            if (!_mutationListeners.has(listener)) {
                continue;
            }
            try {
                listener(event);
            } catch (err) {
                Logger.warn(`${logPrefix} [${event.storeName}] mutation listener threw.`, err);
            }
        }
    }

    function logWriteFailure(storeName: string, operation: string, err: unknown): void {
        if (isErrorWithName(err, "QuotaExceededError")) {
            Logger.warn(`${logPrefix} [${storeName}] ${operation} failed: storage quota exceeded.`, err);
        } else {
            Logger.warn(`${logPrefix} [${storeName}] ${operation} failed.`, err);
        }
    }

    function openObjectStore(
        storeName : string,
        mode      : IDBTransactionMode,
    ): { readonly tx: IDBTransaction, readonly objectStore: IDBObjectStore } | null {
        if (currentDatabase == null) {
            return null;
        }
        try {
            const tx          = currentDatabase.transaction(storeName, mode);
            const objectStore = tx.objectStore(storeName);
            return {
                tx          : tx,
                objectStore : objectStore,
            };
        } catch (err) {
            Logger.warn(`${logPrefix} [${storeName}] failed to open ${mode} transaction.`, err);
            return null;
        }
    }

    function evictCorruptedKeys(storeName: string, keys: ReadonlyArray<IDBValidKey>): void {
        if (keys.length === 0) {
            return;
        }
        const opened = openObjectStore(storeName, "readwrite");
        if (opened == null) {
            return;
        }
        const { tx, objectStore } = opened;
        tx.onerror = () => {
            logWriteFailure(storeName, "evictCorruptedKeys", tx.error);
        };
        tx.onabort = () => {
            logWriteFailure(storeName, "evictCorruptedKeys(abort)", tx.error);
        };
        for (const validKey of keys) {
            try {
                const deleteReq = objectStore.delete(validKey);
                deleteReq.onerror = () => {
                    logWriteFailure(storeName, "evictCorruptedKeys.delete", deleteReq.error);
                };
            } catch (evictError) {
                logWriteFailure(storeName, "evictCorruptedKeys.delete", evictError);
            }
        }
    }

    function initDatabase(onUpgradeNeeded: IndexedDbUpgradeCallback): Promise<void> {
        if (databaseInitialization != null) {
            return databaseInitialization;
        }
        if ((connectionState === "closedByVersionChange") || (connectionState === "versionError")) {
            return Promise.resolve();
        }
        if ((connectionState === "open") && (currentDatabase != null)) {
            return Promise.resolve();
        }

        const generation = resetGeneration;
        _setConnectionState("connecting");
        const initPromise = initDatabaseWithRetries(onUpgradeNeeded, generation).finally(() => {
            if (databaseInitialization === initPromise) {
                databaseInitialization = null;
            }
        });
        databaseInitialization = initPromise;
        return initPromise;
    }

    async function initDatabaseWithRetries(
        onUpgradeNeeded : IndexedDbUpgradeCallback,
        generation      : number,
    ): Promise<void> {
        const idb = getIndexedDbFactory();
        if (idb == null) {
            Logger.warn(`${logPrefix} is unavailable in current environment. Degrading to memory-only mode.`);
            if (generation === resetGeneration) {
                _setConnectionState("degraded", "Unavailable");
            }
            return;
        }

        let lastFailureErrorName: string | null = null;
        for (let attempt = 1; attempt <= maxInitAttempts; ++attempt) {
            if (generation !== resetGeneration) {
                return;
            }
            _setConnectionState("connecting");
            try {
                await initDatabaseOnce(idb, onUpgradeNeeded, generation);
                return;
            } catch (err) {
                if (generation !== resetGeneration) {
                    return;
                }
                if (err instanceof NonRetryableBlockedTimeoutError) {
                    _setConnectionState("degraded", extractErrorName(err) ?? "NonRetryableBlockedTimeoutError");
                    return;
                }
                Logger.warn(`${logPrefix} failed to init (attempt ${attempt}/${maxInitAttempts}).`, err);
                if (isErrorWithName(err, "VersionError")) {
                    _setConnectionState("versionError", "VersionError");
                    return;
                }
                lastFailureErrorName = extractErrorName(err) ?? lastFailureErrorName;
            }
        }

        if (generation === resetGeneration) {
            _setConnectionState("degraded", lastFailureErrorName);
        }
    }

    function initDatabaseOnce(
        idb             : IDBFactory,
        onUpgradeNeeded : IndexedDbUpgradeCallback,
        generation      : number,
    ): Promise<void> {
        const databaseName    = config.getDatabaseName();
        const databaseVersion = config.getDatabaseVersion();

        return new Promise<void>((resolve, reject) => {
            let settled      = false;
            let blockedTimer : ReturnType<typeof setTimeout> | null = null;

            const clearLocalBlockedTimer = (): void => {
                if (blockedTimer == null) {
                    return;
                }
                if (typeof globalThis.clearTimeout === "function") {
                    globalThis.clearTimeout(blockedTimer);
                }
                if (activeBlockedTimer === blockedTimer) {
                    activeBlockedTimer = null;
                }
                blockedTimer = null;
            };

            const settleResolve = (): void => {
                if (settled) {
                    return;
                }
                settled = true;
                clearLocalBlockedTimer();
                resolve();
            };

            const settleReject = (err: unknown): void => {
                if (settled) {
                    return;
                }
                settled = true;
                clearLocalBlockedTimer();
                reject(err);
            };

            let request: IDBOpenDBRequest;
            try {
                request = idb.open(databaseName, databaseVersion);
            } catch (openError) {
                settleReject(openError);
                return;
            }

            request.onblocked = () => {
                if (settled || (generation !== resetGeneration)) {
                    return;
                }
                _setConnectionState("blocked");
                Logger.warn(`${logPrefix} open blocked by another tab/connection. Waiting up to ${blockedTimeoutMs}ms.`);
                if ((blockedTimer == null) && (typeof globalThis.setTimeout === "function")) {
                    const timerId = globalThis.setTimeout(() => {
                        if (activeBlockedTimer === timerId) {
                            activeBlockedTimer = null;
                        }
                        if (blockedTimer === timerId) {
                            blockedTimer = null;
                        }
                        if (settled || (generation !== resetGeneration)) {
                            return;
                        }
                        Logger.warn(`${logPrefix} open timed out after ${blockedTimeoutMs}ms while blocked. Degrading to memory-only mode.`);
                        settleReject(new NonRetryableBlockedTimeoutError(blockedTimeoutMs));
                    }, blockedTimeoutMs);
                    blockedTimer       = timerId;
                    activeBlockedTimer = timerId;
                }
            };

            request.onupgradeneeded = (event?: IDBVersionChangeEvent) => {
                clearLocalBlockedTimer();
                if (settled || (generation !== resetGeneration)) {
                    abortTransactionSafely(request.transaction);
                    return;
                }
                const context: IndexedDbUpgradeContext = {
                    oldVersion  : typeof event?.oldVersion === "number" ? event.oldVersion : 0,
                    newVersion  : typeof event?.newVersion === "number" ? event.newVersion : databaseVersion,
                    transaction : request.transaction ?? null,
                };
                try {
                    onUpgradeNeeded(request.result, context);
                } catch (upgradeError) {
                    abortTransactionSafely(request.transaction);
                    settleReject(upgradeError);
                }
            };

            request.onsuccess = () => {
                clearLocalBlockedTimer();
                const database = request.result;
                if (settled || (generation !== resetGeneration)) {
                    closeDatabaseSafely(database);
                    return;
                }

                Logger.warn(`${logPrefix} init successfully.`);

                currentDatabase = database;
                _setConnectionState("open");

                database.onversionchange = () => {
                    if ((currentDatabase !== database) || (generation !== resetGeneration)) {
                        return;
                    }
                    Logger.warn(`${logPrefix} version change detected. Closing connection to unblock upgrade.`);
                    currentDatabase = null;
                    _setConnectionState("closedByVersionChange");
                    closeDatabaseSafely(database);
                };

                database.onclose = () => {
                    if ((currentDatabase !== database) || (generation !== resetGeneration)) {
                        return;
                    }

                    currentDatabase = null;
                    _setConnectionState("idle");

                    Logger.warn(`${logPrefix} connection closed unexpectedly. Reconnecting.`);
                    void initDatabase(onUpgradeNeeded);
                };

                settleResolve();
            };

            request.onerror = () => {
                settleReject(request.error);
            };
        });
    }

    function getConnectionState(): IndexedDbConnectionState {
        return connectionState;
    }

    function getHealthSnapshot(): IndexedDbHealthSnapshot {
        return _healthStore.getSnapshot();
    }

    function subscribeHealth(listener: IndexedDbHealthListener): () => void {
        return _healthStore.subscribe(listener);
    }

    function subscribeMutation(listener: IndexedDbMutationListener): () => void {
        _mutationListeners.add(listener);
        let isUnsubscribed = false;
        return () => {
            if (isUnsubscribed) {
                return;
            }
            isUnsubscribed = true;
            _mutationListeners.delete(listener);
        };
    }

    function resetForTest(): void {
        ++resetGeneration;
        if (activeBlockedTimer != null) {
            if (typeof globalThis.clearTimeout === "function") {
                globalThis.clearTimeout(activeBlockedTimer);
            }
            activeBlockedTimer = null;
        }
        const dbToClose        = currentDatabase;
        currentDatabase        = null;
        databaseInitialization = null;
        connectionState        = "idle";
        _healthStore.reset(true);
        _mutationListeners.clear();
        closeDatabaseSafely(dbToClose);
    }

    class Store1Impl<KeyType extends string | number, ValueType, EncodedValueType>
    implements IndexedDbStore1<KeyType, ValueType, EncodedValueType> {
        private readonly _storeName  : string;
        private readonly _encode     : (data: ValueType) => EncodedValueType;
        private readonly _decode     : (data: EncodedValueType) => ValueType;
        private readonly _cache      = new Map<KeyType, ValueType | null>();
        private _hasCalledGetAllData = false;

        public constructor({ storeName, encode, decode }: IndexedDbStoreOptions<ValueType, EncodedValueType>) {
            this._storeName = storeName;
            this._encode    = encode;
            this._decode    = decode;
        }

        public initStore(databaseForInit: IDBDatabase): void {
            if (!databaseForInit.objectStoreNames.contains(this._storeName)) {
                databaseForInit.createObjectStore(this._storeName, { keyPath : "key" });
            }
        }

        public getData(key: KeyType): Promise<ValueType | null> {
            return new Promise<ValueType | null>(resolve => {
                if (this._cache.has(key)) {
                    resolve(this._cache.get(key) ?? null);
                    return;
                }

                const opened = openObjectStore(this._storeName, "readonly");
                if (opened == null) {
                    resolve(null);
                    return;
                }

                const { tx, objectStore } = opened;
                let settled               = false;
                const finish              = (result: ValueType | null): void => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    resolve(result);
                };

                tx.onerror = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getData transaction error.`, tx.error);
                    finish(null);
                };
                tx.onabort = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getData transaction aborted.`, tx.error);
                    finish(null);
                };

                let request: IDBRequest;
                try {
                    request = objectStore.get(key);
                } catch (reqError) {
                    Logger.warn(`${logPrefix} [${this._storeName}] getData request failed.`, reqError);
                    finish(null);
                    return;
                }

                request.onerror = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getData failed.`, request.error);
                    finish(null);
                };
                request.onsuccess = () => {
                    if (settled) {
                        return;
                    }
                    const result = request.result as { key: KeyType, value: EncodedValueType } | undefined | null;
                    if (result == null) {
                        this._cache.set(key, null);
                        finish(null);
                        return;
                    }
                    try {
                        const data = this._decode(result.value);
                        this._cache.set(key, data);
                        finish(data);
                    } catch (decodeError) {
                        Logger.warn(`${logPrefix} [${this._storeName}] failed to decode record; evicting corrupted entry.`, decodeError);
                        this._cache.set(key, null);
                        evictCorruptedKeys(this._storeName, [key]);
                        finish(null);
                    }
                };
            });
        }

        public getAllDataDict(): Promise<Map<KeyType, ValueType>> {
            return new Promise<Map<KeyType, ValueType>>(resolve => {
                const allDataDict = new Map<KeyType, ValueType>();
                if (this._hasCalledGetAllData) {
                    for (const [key, value] of this._cache) {
                        if (value != null) {
                            allDataDict.set(key, value);
                        }
                    }
                    resolve(allDataDict);
                    return;
                }

                const opened = openObjectStore(this._storeName, "readonly");
                if (opened == null) {
                    resolve(allDataDict);
                    return;
                }

                const { tx, objectStore } = opened;
                let settled               = false;
                const finish              = (): void => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    resolve(allDataDict);
                };

                tx.onerror = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllDataDict transaction error.`, tx.error);
                    finish();
                };
                tx.onabort = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllDataDict transaction aborted.`, tx.error);
                    finish();
                };

                let request: IDBRequest;
                try {
                    request = objectStore.getAll();
                } catch (reqError) {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllDataDict request failed.`, reqError);
                    finish();
                    return;
                }

                request.onerror = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllDataDict failed.`, request.error);
                    finish();
                };
                request.onsuccess = () => {
                    if (settled) {
                        return;
                    }
                    this._hasCalledGetAllData = true;
                    const records = Array.isArray(request.result)
                        ? (request.result as { key: KeyType, value: EncodedValueType }[])
                        : [];
                    const corruptedKeys: KeyType[] = [];

                    for (const storeData of records) {
                        const key = storeData.key;
                        try {
                            const decodedValue = this._decode(storeData.value);
                            if (!this._cache.has(key)) {
                                this._cache.set(key, decodedValue);
                            }
                            allDataDict.set(key, decodedValue);
                        } catch (decodeError) {
                            Logger.warn(`${logPrefix} [${this._storeName}] failed to decode record; evicting corrupted entry.`, decodeError);
                            corruptedKeys.push(key);
                        }
                    }

                    if (corruptedKeys.length > 0) {
                        evictCorruptedKeys(this._storeName, corruptedKeys);
                    }
                    finish();
                };
            });
        }

        public getAllEncodedDataDict(): Promise<Map<KeyType, EncodedValueType>> {
            return new Promise<Map<KeyType, EncodedValueType>>(resolve => {
                const allDataDict = new Map<KeyType, EncodedValueType>();
                const opened      = openObjectStore(this._storeName, "readonly");
                if (opened == null) {
                    resolve(allDataDict);
                    return;
                }

                const { tx, objectStore } = opened;
                let settled               = false;
                const finish              = (): void => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    resolve(allDataDict);
                };

                tx.onerror = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllEncodedDataDict transaction error.`, tx.error);
                    finish();
                };
                tx.onabort = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllEncodedDataDict transaction aborted.`, tx.error);
                    finish();
                };

                let request: IDBRequest;
                try {
                    request = objectStore.getAll();
                } catch (reqError) {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllEncodedDataDict request failed.`, reqError);
                    finish();
                    return;
                }

                request.onerror = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllEncodedDataDict failed.`, request.error);
                    finish();
                };
                request.onsuccess = () => {
                    if (settled) {
                        return;
                    }
                    const records = Array.isArray(request.result)
                        ? (request.result as { key: KeyType, value: EncodedValueType }[])
                        : [];
                    for (const storeData of records) {
                        allDataDict.set(storeData.key, storeData.value);
                    }
                    finish();
                };
            });
        }

        public getAllDataCount(): Promise<number> {
            return new Promise<number>(resolve => {
                const opened = openObjectStore(this._storeName, "readonly");
                if (opened == null) {
                    resolve(0);
                    return;
                }

                const { tx, objectStore } = opened;
                let settled               = false;
                const finish              = (count: number): void => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    resolve(count);
                };

                tx.onerror = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllDataCount transaction error.`, tx.error);
                    finish(0);
                };
                tx.onabort = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllDataCount transaction aborted.`, tx.error);
                    finish(0);
                };

                let request: IDBRequest;
                try {
                    request = objectStore.count();
                } catch (reqError) {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllDataCount request failed.`, reqError);
                    finish(0);
                    return;
                }

                request.onerror = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllDataCount failed.`, request.error);
                    finish(0);
                };
                request.onsuccess = () => {
                    finish(typeof request.result === "number" ? request.result : 0);
                };
            });
        }

        public setData(key: KeyType, value: AuxiliaryTypes_AuxiliaryTypes.Undefinable<ValueType>): Promise<void> {
            let encodedValue: EncodedValueType | undefined;
            if (value != null) {
                try {
                    encodedValue = this._encode(value);
                } catch (encodeError) {
                    Logger.warn(`${logPrefix} [${this._storeName}] failed to encode record for setData.`, encodeError);
                    return Promise.resolve();
                }
            }

            return new Promise<void>(resolve => {
                const opened = openObjectStore(this._storeName, "readwrite");
                if (opened == null) {
                    resolve();
                    return;
                }

                const { tx, objectStore } = opened;
                let settled               = false;
                const finish              = (): void => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    resolve();
                };

                tx.oncomplete = () => {
                    if (settled) {
                        return;
                    }
                    this._cache.set(key, value ?? null);
                    _emitMutation(Object.freeze({
                        storeKind : "store1",
                        storeName : this._storeName,
                        op        : "keys",
                        keys      : Object.freeze([key]),
                    }));
                    finish();
                };
                tx.onerror = () => {
                    if (settled) {
                        return;
                    }
                    logWriteFailure(this._storeName, "setData(tx)", tx.error);
                    finish();
                };
                tx.onabort = () => {
                    if (settled) {
                        return;
                    }
                    logWriteFailure(this._storeName, "setData(abort)", tx.error);
                    finish();
                };

                let request: IDBRequest;
                try {
                    if (value == null) {
                        request = objectStore.delete(key);
                    } else {
                        request = objectStore.put({
                            key   : key,
                            value : encodedValue as EncodedValueType,
                        });
                    }
                } catch (writeError) {
                    logWriteFailure(this._storeName, "setData", writeError);
                    abortTransactionSafely(tx);
                    finish();
                    return;
                }

                request.onerror = () => {
                    if (settled) {
                        return;
                    }
                    logWriteFailure(this._storeName, "setData", request.error);
                    finish();
                };
            });
        }

        public setDataBatch(
            entries: ReadonlyArray<readonly [KeyType, AuxiliaryTypes_AuxiliaryTypes.Undefinable<ValueType>]>,
        ): Promise<void> {
            if ((entries.length === 0) || (currentDatabase == null)) {
                return Promise.resolve();
            }

            type BatchOp =
                | { readonly kind: "delete", readonly key: KeyType }
                | { readonly kind: "put", readonly key: KeyType, readonly value: ValueType, readonly encoded: EncodedValueType };

            const ops = new Map<KeyType, BatchOp>();
            for (const [key, value] of entries) {
                if (value == null) {
                    ops.set(key, {
                        kind : "delete",
                        key  : key,
                    });
                } else {
                    try {
                        const encoded = this._encode(value);
                        ops.set(key, {
                            kind    : "put",
                            key     : key,
                            value   : value,
                            encoded : encoded,
                        });
                    } catch (encodeError) {
                        Logger.warn(`${logPrefix} [${this._storeName}] failed to encode record in setDataBatch; skipping entry.`, encodeError);
                    }
                }
            }

            if (ops.size === 0) {
                return Promise.resolve();
            }

            return new Promise<void>(resolve => {
                const opened = openObjectStore(this._storeName, "readwrite");
                if (opened == null) {
                    resolve();
                    return;
                }

                const { tx, objectStore } = opened;
                let settled               = false;
                const finish              = (): void => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    resolve();
                };

                tx.oncomplete = () => {
                    if (settled) {
                        return;
                    }
                    for (const op of ops.values()) {
                        this._cache.set(op.key, op.kind === "delete" ? null : op.value);
                    }
                    if (ops.size > MAX_GRANULAR_MUTATION_KEYS) {
                        _emitMutation(Object.freeze({
                            storeKind : "store1",
                            storeName : this._storeName,
                            op        : "all",
                        }));
                    } else {
                        _emitMutation(Object.freeze({
                            storeKind : "store1",
                            storeName : this._storeName,
                            op        : "keys",
                            keys      : Object.freeze(Array.from(ops.keys())),
                        }));
                    }
                    finish();
                };
                tx.onerror = () => {
                    if (settled) {
                        return;
                    }
                    logWriteFailure(this._storeName, "setDataBatch(tx)", tx.error);
                    finish();
                };
                tx.onabort = () => {
                    if (settled) {
                        return;
                    }
                    logWriteFailure(this._storeName, "setDataBatch(abort)", tx.error);
                    finish();
                };

                for (const op of ops.values()) {
                    try {
                        if (op.kind === "delete") {
                            const req = objectStore.delete(op.key);
                            req.onerror = () => {
                                logWriteFailure(this._storeName, "setDataBatch.delete", req.error);
                            };
                        } else {
                            const req = objectStore.put({
                                key   : op.key,
                                value : op.encoded,
                            });
                            req.onerror = () => {
                                logWriteFailure(this._storeName, "setDataBatch.put", req.error);
                            };
                        }
                    } catch (writeError) {
                        logWriteFailure(this._storeName, "setDataBatch", writeError);
                        abortTransactionSafely(tx);
                        finish();
                        return;
                    }
                }
            });
        }

        public clearMemoryCache(): void {
            this._cache.clear();
            this._hasCalledGetAllData = false;
        }

        public invalidateMemoryCacheKey(key: KeyType): void {
            this._cache.delete(key);
            this._hasCalledGetAllData = false;
        }

        public invalidateMemoryCacheKeys(keys: ReadonlyArray<KeyType>): void {
            if (keys.length === 0) {
                return;
            }
            for (const key of keys) {
                this._cache.delete(key);
            }
            this._hasCalledGetAllData = false;
        }

        public clearStore(): Promise<void> {
            return new Promise<void>(resolve => {
                const opened = openObjectStore(this._storeName, "readwrite");
                if (opened == null) {
                    resolve();
                    return;
                }

                const { tx, objectStore } = opened;
                let settled               = false;
                const finish              = (): void => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    resolve();
                };

                tx.oncomplete = () => {
                    if (settled) {
                        return;
                    }
                    this._cache.clear();
                    this._hasCalledGetAllData = false;
                    _emitMutation(Object.freeze({
                        storeKind : "store1",
                        storeName : this._storeName,
                        op        : "all",
                    }));
                    finish();
                };
                tx.onerror = () => {
                    if (settled) {
                        return;
                    }
                    logWriteFailure(this._storeName, "clearStore(tx)", tx.error);
                    finish();
                };
                tx.onabort = () => {
                    if (settled) {
                        return;
                    }
                    logWriteFailure(this._storeName, "clearStore(abort)", tx.error);
                    finish();
                };

                try {
                    const req = objectStore.clear();
                    req.onerror = () => {
                        logWriteFailure(this._storeName, "clearStore", req.error);
                    };
                } catch (clearError) {
                    logWriteFailure(this._storeName, "clearStore", clearError);
                    abortTransactionSafely(tx);
                    finish();
                }
            });
        }
    }

    class Store2Impl<ValueType, EncodedValueType>
    implements IndexedDbStore2<ValueType, EncodedValueType> {
        private readonly _storeName  : string;
        private readonly _encode     : (data: ValueType) => EncodedValueType;
        private readonly _decode     : (data: EncodedValueType) => ValueType;
        private readonly _cache      = new Map<number, Map<number, ValueType | null>>();
        private _hasCalledGetAllData = false;

        public constructor({ storeName, encode, decode }: IndexedDbStoreOptions<ValueType, EncodedValueType>) {
            this._storeName = storeName;
            this._encode    = encode;
            this._decode    = decode;
        }

        public initStore(databaseForInit: IDBDatabase): void {
            if (!databaseForInit.objectStoreNames.contains(this._storeName)) {
                databaseForInit.createObjectStore(this._storeName, { keyPath : ["key1", "key2"] });
            }
        }

        public getData(key1: number, key2: number): Promise<ValueType | null> {
            return new Promise<ValueType | null>(resolve => {
                const cache = this._cache;
                {
                    const cachedValue = cache.get(key1)?.get(key2);
                    if (cachedValue !== undefined) {
                        resolve(cachedValue);
                        return;
                    }
                }

                const opened = openObjectStore(this._storeName, "readonly");
                if (opened == null) {
                    resolve(null);
                    return;
                }

                const { tx, objectStore } = opened;
                let settled               = false;
                const finish              = (result: ValueType | null): void => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    resolve(result);
                };

                tx.onerror = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getData transaction error.`, tx.error);
                    finish(null);
                };
                tx.onabort = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getData transaction aborted.`, tx.error);
                    finish(null);
                };

                let request: IDBRequest;
                try {
                    request = objectStore.get([key1, key2]);
                } catch (reqError) {
                    Logger.warn(`${logPrefix} [${this._storeName}] getData request failed.`, reqError);
                    finish(null);
                    return;
                }

                request.onerror = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getData failed.`, request.error);
                    finish(null);
                };
                request.onsuccess = () => {
                    if (settled) {
                        return;
                    }
                    const result = request.result as { key1: number, key2: number, value: EncodedValueType } | undefined | null;
                    if (result == null) {
                        this._setDataToDict(key1, key2, null, cache);
                        finish(null);
                        return;
                    }
                    try {
                        const data = this._decode(result.value);
                        this._setDataToDict(key1, key2, data, cache);
                        finish(data);
                    } catch (decodeError) {
                        Logger.warn(`${logPrefix} [${this._storeName}] failed to decode record; evicting corrupted entry.`, decodeError);
                        this._setDataToDict(key1, key2, null, cache);
                        evictCorruptedKeys(this._storeName, [[key1, key2]]);
                        finish(null);
                    }
                };
            });
        }

        public getAllDataDict(): Promise<Map<number, Map<number, ValueType>>> {
            return new Promise<Map<number, Map<number, ValueType>>>(resolve => {
                const allDataDict = new Map<number, Map<number, ValueType>>();
                if (this._hasCalledGetAllData) {
                    for (const [key1, dict1] of this._cache) {
                        for (const [key2, value] of dict1) {
                            if (value != null) {
                                this._setDataToDict(key1, key2, value, allDataDict);
                            }
                        }
                    }
                    resolve(allDataDict);
                    return;
                }

                const opened = openObjectStore(this._storeName, "readonly");
                if (opened == null) {
                    resolve(allDataDict);
                    return;
                }

                const { tx, objectStore } = opened;
                let settled               = false;
                const finish              = (): void => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    resolve(allDataDict);
                };

                tx.onerror = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllDataDict transaction error.`, tx.error);
                    finish();
                };
                tx.onabort = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllDataDict transaction aborted.`, tx.error);
                    finish();
                };

                let request: IDBRequest;
                try {
                    request = objectStore.getAll();
                } catch (reqError) {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllDataDict request failed.`, reqError);
                    finish();
                    return;
                }

                request.onerror = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllDataDict failed.`, request.error);
                    finish();
                };
                request.onsuccess = () => {
                    if (settled) {
                        return;
                    }
                    this._hasCalledGetAllData = true;
                    const records = Array.isArray(request.result)
                        ? (request.result as { key1: number, key2: number, value: EncodedValueType }[])
                        : [];
                    const corruptedKeys: Array<[number, number]> = [];

                    for (const storeData of records) {
                        const key1 = storeData.key1;
                        const key2 = storeData.key2;
                        try {
                            const decodedValue = this._decode(storeData.value);
                            this._setDataToDict(key1, key2, decodedValue, this._cache);
                            this._setDataToDict(key1, key2, decodedValue, allDataDict);
                        } catch (decodeError) {
                            Logger.warn(`${logPrefix} [${this._storeName}] failed to decode record; evicting corrupted entry.`, decodeError);
                            corruptedKeys.push([key1, key2]);
                        }
                    }

                    if (corruptedKeys.length > 0) {
                        evictCorruptedKeys(this._storeName, corruptedKeys);
                    }
                    finish();
                };
            });
        }

        public getAllDataDictForKey1(key1: number): Promise<Map<number, ValueType>> {
            return new Promise<Map<number, ValueType>>(resolve => {
                const allDataDict = new Map<number, ValueType>();
                if (this._hasCalledGetAllData) {
                    const dict1 = this._cache.get(key1);
                    if (dict1) {
                        for (const [key2, value] of dict1) {
                            if (value != null) {
                                allDataDict.set(key2, value);
                            }
                        }
                    }
                    resolve(allDataDict);
                    return;
                }

                const opened = openObjectStore(this._storeName, "readonly");
                if (opened == null) {
                    resolve(allDataDict);
                    return;
                }

                const { tx, objectStore } = opened;
                let settled               = false;
                const finish              = (): void => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    resolve(allDataDict);
                };

                tx.onerror = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllDataDictForKey1 transaction error.`, tx.error);
                    finish();
                };
                tx.onabort = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllDataDictForKey1 transaction aborted.`, tx.error);
                    finish();
                };

                const range = createKey1Range(key1);
                let request: IDBRequest;
                try {
                    request = (range !== undefined) ? objectStore.getAll(range) : objectStore.getAll();
                } catch (reqError) {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllDataDictForKey1 request failed.`, reqError);
                    finish();
                    return;
                }

                request.onerror = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllDataDictForKey1 failed.`, request.error);
                    finish();
                };
                request.onsuccess = () => {
                    if (settled) {
                        return;
                    }
                    const records = Array.isArray(request.result)
                        ? (request.result as { key1: number, key2: number, value: EncodedValueType }[])
                        : [];
                    const corruptedKeys: Array<[number, number]> = [];

                    for (const storeData of records) {
                        if (storeData.key1 !== key1) {
                            continue;
                        }
                        const key2 = storeData.key2;
                        try {
                            const decodedValue = this._decode(storeData.value);
                            this._setDataToDict(key1, key2, decodedValue, this._cache);
                            allDataDict.set(key2, decodedValue);
                        } catch (decodeError) {
                            Logger.warn(`${logPrefix} [${this._storeName}] failed to decode record; evicting corrupted entry.`, decodeError);
                            corruptedKeys.push([key1, key2]);
                        }
                    }

                    if (corruptedKeys.length > 0) {
                        evictCorruptedKeys(this._storeName, corruptedKeys);
                    }
                    finish();
                };
            });
        }

        public getAllEncodedDataDict(): Promise<Map<number, Map<number, EncodedValueType>>> {
            return new Promise<Map<number, Map<number, EncodedValueType>>>(resolve => {
                const allDataDict = new Map<number, Map<number, EncodedValueType>>();
                const opened      = openObjectStore(this._storeName, "readonly");
                if (opened == null) {
                    resolve(allDataDict);
                    return;
                }

                const { tx, objectStore } = opened;
                let settled               = false;
                const finish              = (): void => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    resolve(allDataDict);
                };

                tx.onerror = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllEncodedDataDict transaction error.`, tx.error);
                    finish();
                };
                tx.onabort = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllEncodedDataDict transaction aborted.`, tx.error);
                    finish();
                };

                let request: IDBRequest;
                try {
                    request = objectStore.getAll();
                } catch (reqError) {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllEncodedDataDict request failed.`, reqError);
                    finish();
                    return;
                }

                request.onerror = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllEncodedDataDict failed.`, request.error);
                    finish();
                };
                request.onsuccess = () => {
                    if (settled) {
                        return;
                    }
                    const records = Array.isArray(request.result)
                        ? (request.result as { key1: number, key2: number, value: EncodedValueType }[])
                        : [];
                    for (const storeData of records) {
                        const key1         = storeData.key1;
                        const key2         = storeData.key2;
                        const value        = storeData.value;
                        const existingDict = allDataDict.get(key1);
                        if (!existingDict) {
                            allDataDict.set(key1, new Map([[key2, value]]));
                        } else {
                            existingDict.set(key2, value);
                        }
                    }
                    finish();
                };
            });
        }

        public getAllDataCount(): Promise<number> {
            return new Promise<number>(resolve => {
                const opened = openObjectStore(this._storeName, "readonly");
                if (opened == null) {
                    resolve(0);
                    return;
                }

                const { tx, objectStore } = opened;
                let settled               = false;
                const finish              = (count: number): void => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    resolve(count);
                };

                tx.onerror = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllDataCount transaction error.`, tx.error);
                    finish(0);
                };
                tx.onabort = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllDataCount transaction aborted.`, tx.error);
                    finish(0);
                };

                let request: IDBRequest;
                try {
                    request = objectStore.count();
                } catch (reqError) {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllDataCount request failed.`, reqError);
                    finish(0);
                    return;
                }

                request.onerror = () => {
                    Logger.warn(`${logPrefix} [${this._storeName}] getAllDataCount failed.`, request.error);
                    finish(0);
                };
                request.onsuccess = () => {
                    finish(typeof request.result === "number" ? request.result : 0);
                };
            });
        }

        public setData(key1: number, key2: number, value: AuxiliaryTypes_AuxiliaryTypes.Undefinable<ValueType>): Promise<void> {
            let encodedValue: EncodedValueType | undefined;
            if (value != null) {
                try {
                    encodedValue = this._encode(value);
                } catch (encodeError) {
                    Logger.warn(`${logPrefix} [${this._storeName}] failed to encode record for setData.`, encodeError);
                    return Promise.resolve();
                }
            }

            return new Promise<void>(resolve => {
                const opened = openObjectStore(this._storeName, "readwrite");
                if (opened == null) {
                    resolve();
                    return;
                }

                const { tx, objectStore } = opened;
                let settled               = false;
                const finish              = (): void => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    resolve();
                };

                tx.oncomplete = () => {
                    if (settled) {
                        return;
                    }
                    this._setDataToDict(key1, key2, value ?? null, this._cache);
                    _emitMutation(Object.freeze({
                        storeKind : "store2",
                        storeName : this._storeName,
                        op        : "keyPairs",
                        keyPairs  : Object.freeze([Object.freeze([key1, key2] as const)]),
                    }));
                    finish();
                };
                tx.onerror = () => {
                    if (settled) {
                        return;
                    }
                    logWriteFailure(this._storeName, "setData(tx)", tx.error);
                    finish();
                };
                tx.onabort = () => {
                    if (settled) {
                        return;
                    }
                    logWriteFailure(this._storeName, "setData(abort)", tx.error);
                    finish();
                };

                let request: IDBRequest;
                try {
                    if (value == null) {
                        request = objectStore.delete([key1, key2]);
                    } else {
                        request = objectStore.put({
                            key1  : key1,
                            key2  : key2,
                            value : encodedValue as EncodedValueType,
                        });
                    }
                } catch (writeError) {
                    logWriteFailure(this._storeName, "setData", writeError);
                    abortTransactionSafely(tx);
                    finish();
                    return;
                }

                request.onerror = () => {
                    if (settled) {
                        return;
                    }
                    logWriteFailure(this._storeName, "setData", request.error);
                    finish();
                };
            });
        }

        public setDataBatch(
            entries: ReadonlyArray<readonly [number, number, AuxiliaryTypes_AuxiliaryTypes.Undefinable<ValueType>]>,
        ): Promise<void> {
            if ((entries.length === 0) || (currentDatabase == null)) {
                return Promise.resolve();
            }

            type BatchOp =
                | { readonly kind: "delete", readonly key1: number, readonly key2: number }
                | { readonly kind: "put", readonly key1: number, readonly key2: number, readonly value: ValueType, readonly encoded: EncodedValueType };

            const ops = new Map<string, BatchOp>();
            for (const [key1, key2, value] of entries) {
                const mapKey = `${key1}\0${key2}`;
                if (value == null) {
                    ops.set(mapKey, {
                        kind : "delete",
                        key1 : key1,
                        key2 : key2,
                    });
                } else {
                    try {
                        const encoded = this._encode(value);
                        ops.set(mapKey, {
                            kind    : "put",
                            key1    : key1,
                            key2    : key2,
                            value   : value,
                            encoded : encoded,
                        });
                    } catch (encodeError) {
                        Logger.warn(`${logPrefix} [${this._storeName}] failed to encode record in setDataBatch; skipping entry.`, encodeError);
                    }
                }
            }

            if (ops.size === 0) {
                return Promise.resolve();
            }

            return new Promise<void>(resolve => {
                const opened = openObjectStore(this._storeName, "readwrite");
                if (opened == null) {
                    resolve();
                    return;
                }

                const { tx, objectStore } = opened;
                let settled               = false;
                const finish              = (): void => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    resolve();
                };

                tx.oncomplete = () => {
                    if (settled) {
                        return;
                    }
                    for (const op of ops.values()) {
                        this._setDataToDict(op.key1, op.key2, op.kind === "delete" ? null : op.value, this._cache);
                    }
                    if (ops.size > MAX_GRANULAR_MUTATION_KEYS) {
                        _emitMutation(Object.freeze({
                            storeKind : "store2",
                            storeName : this._storeName,
                            op        : "all",
                        }));
                    } else {
                        _emitMutation(Object.freeze({
                            storeKind : "store2",
                            storeName : this._storeName,
                            op        : "keyPairs",
                            keyPairs  : Object.freeze(Array.from(ops.values(), op => Object.freeze([op.key1, op.key2] as const))),
                        }));
                    }
                    finish();
                };
                tx.onerror = () => {
                    if (settled) {
                        return;
                    }
                    logWriteFailure(this._storeName, "setDataBatch(tx)", tx.error);
                    finish();
                };
                tx.onabort = () => {
                    if (settled) {
                        return;
                    }
                    logWriteFailure(this._storeName, "setDataBatch(abort)", tx.error);
                    finish();
                };

                for (const op of ops.values()) {
                    try {
                        if (op.kind === "delete") {
                            const req = objectStore.delete([op.key1, op.key2]);
                            req.onerror = () => {
                                logWriteFailure(this._storeName, "setDataBatch.delete", req.error);
                            };
                        } else {
                            const req = objectStore.put({
                                key1  : op.key1,
                                key2  : op.key2,
                                value : op.encoded,
                            });
                            req.onerror = () => {
                                logWriteFailure(this._storeName, "setDataBatch.put", req.error);
                            };
                        }
                    } catch (writeError) {
                        logWriteFailure(this._storeName, "setDataBatch", writeError);
                        abortTransactionSafely(tx);
                        finish();
                        return;
                    }
                }
            });
        }

        public clearMemoryCache(): void {
            this._cache.clear();
            this._hasCalledGetAllData = false;
        }

        public invalidateMemoryCacheKey(key1: number, key2: number): void {
            const dict1 = this._cache.get(key1);
            if (dict1 != null) {
                dict1.delete(key2);
                if (dict1.size === 0) {
                    this._cache.delete(key1);
                }
            }
            this._hasCalledGetAllData = false;
        }

        public invalidateMemoryCacheKeys(pairs: ReadonlyArray<readonly [number, number]>): void {
            if (pairs.length === 0) {
                return;
            }
            for (const [key1, key2] of pairs) {
                const dict1 = this._cache.get(key1);
                if (dict1 != null) {
                    dict1.delete(key2);
                    if (dict1.size === 0) {
                        this._cache.delete(key1);
                    }
                }
            }
            this._hasCalledGetAllData = false;
        }

        public invalidateMemoryCacheForKey1(key1: number): void {
            this._cache.delete(key1);
            this._hasCalledGetAllData = false;
        }

        public clearStore(): Promise<void> {
            return new Promise<void>(resolve => {
                const opened = openObjectStore(this._storeName, "readwrite");
                if (opened == null) {
                    resolve();
                    return;
                }

                const { tx, objectStore } = opened;
                let settled               = false;
                const finish              = (): void => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    resolve();
                };

                tx.oncomplete = () => {
                    if (settled) {
                        return;
                    }
                    this._cache.clear();
                    this._hasCalledGetAllData = false;
                    _emitMutation(Object.freeze({
                        storeKind : "store2",
                        storeName : this._storeName,
                        op        : "all",
                    }));
                    finish();
                };
                tx.onerror = () => {
                    if (settled) {
                        return;
                    }
                    logWriteFailure(this._storeName, "clearStore(tx)", tx.error);
                    finish();
                };
                tx.onabort = () => {
                    if (settled) {
                        return;
                    }
                    logWriteFailure(this._storeName, "clearStore(abort)", tx.error);
                    finish();
                };

                try {
                    const req = objectStore.clear();
                    req.onerror = () => {
                        logWriteFailure(this._storeName, "clearStore", req.error);
                    };
                } catch (clearError) {
                    logWriteFailure(this._storeName, "clearStore", clearError);
                    abortTransactionSafely(tx);
                    finish();
                }
            });
        }

        public deleteForKey1(key1: number): Promise<void> {
            return new Promise<void>(resolve => {
                const opened = openObjectStore(this._storeName, "readwrite");
                if (opened == null) {
                    resolve();
                    return;
                }

                const { tx, objectStore } = opened;
                let settled               = false;
                const finish              = (): void => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    resolve();
                };

                tx.oncomplete = () => {
                    if (settled) {
                        return;
                    }
                    this._cache.delete(key1);
                    _emitMutation(Object.freeze({
                        storeKind : "store2",
                        storeName : this._storeName,
                        op        : "key1",
                        key1      : key1,
                    }));
                    finish();
                };
                tx.onerror = () => {
                    if (settled) {
                        return;
                    }
                    logWriteFailure(this._storeName, "deleteForKey1(tx)", tx.error);
                    finish();
                };
                tx.onabort = () => {
                    if (settled) {
                        return;
                    }
                    logWriteFailure(this._storeName, "deleteForKey1(abort)", tx.error);
                    finish();
                };

                const range = createKey1Range(key1);
                if (range !== undefined) {
                    try {
                        const deleteReq = objectStore.delete(range);
                        deleteReq.onerror = () => {
                            logWriteFailure(this._storeName, `deleteForKey1(${key1})`, deleteReq.error);
                        };
                    } catch (deleteError) {
                        logWriteFailure(this._storeName, `deleteForKey1(${key1})`, deleteError);
                        abortTransactionSafely(tx);
                        finish();
                    }
                    return;
                }

                const deleteMatchingKey2s = (key2List: number[]): void => {
                    for (const key2 of key2List) {
                        try {
                            const deleteReq = objectStore.delete([key1, key2]);
                            deleteReq.onerror = () => {
                                logWriteFailure(this._storeName, `deleteForKey1([${key1}, ${key2}])`, deleteReq.error);
                            };
                        } catch (deleteError) {
                            logWriteFailure(this._storeName, `deleteForKey1([${key1}, ${key2}])`, deleteError);
                            abortTransactionSafely(tx);
                            finish();
                            return;
                        }
                    }
                };

                if (typeof objectStore.getAllKeys === "function") {
                    try {
                        const keysRequest = objectStore.getAllKeys();
                        keysRequest.onerror = () => {
                            logWriteFailure(this._storeName, `deleteForKey1(${key1}).getAllKeys`, keysRequest.error);
                            abortTransactionSafely(tx);
                            finish();
                        };
                        keysRequest.onsuccess = () => {
                            if (settled) {
                                return;
                            }
                            const rawKeys = Array.isArray(keysRequest.result) ? keysRequest.result : [];
                            const key2List: number[] = [];
                            for (const rawKey of rawKeys) {
                                if (Array.isArray(rawKey) && (rawKey[0] === key1) && (typeof rawKey[1] === "number")) {
                                    key2List.push(rawKey[1]);
                                }
                            }
                            deleteMatchingKey2s(key2List);
                        };
                    } catch (keysError) {
                        logWriteFailure(this._storeName, `deleteForKey1(${key1}).getAllKeys`, keysError);
                        abortTransactionSafely(tx);
                        finish();
                    }
                    return;
                }

                try {
                    const allRequest = objectStore.getAll();
                    allRequest.onerror = () => {
                        logWriteFailure(this._storeName, `deleteForKey1(${key1}).getAll`, allRequest.error);
                        abortTransactionSafely(tx);
                        finish();
                    };
                    allRequest.onsuccess = () => {
                        if (settled) {
                            return;
                        }
                        const rawRecords = Array.isArray(allRequest.result)
                            ? (allRequest.result as { key1: number, key2: number }[])
                            : [];
                        const key2List: number[] = [];
                        for (const record of rawRecords) {
                            if (record.key1 === key1) {
                                key2List.push(record.key2);
                            }
                        }
                        deleteMatchingKey2s(key2List);
                    };
                } catch (allError) {
                    logWriteFailure(this._storeName, `deleteForKey1(${key1}).getAll`, allError);
                    abortTransactionSafely(tx);
                    finish();
                }
            });
        }

        private _setDataToDict(
            key1  : number,
            key2  : number,
            value : ValueType | null,
            dict  : Map<number, Map<number, ValueType | null>>,
        ): void {
            const existingDict = dict.get(key1);
            if (existingDict) {
                existingDict.set(key2, value);
            } else {
                dict.set(key1, new Map([[key2, value]]));
            }
        }
    }

    return {
        initDatabase       : initDatabase,
        getConnectionState : getConnectionState,
        getHealthSnapshot  : getHealthSnapshot,
        subscribeHealth    : subscribeHealth,
        subscribeMutation  : subscribeMutation,
        resetForTest       : resetForTest,
        Store1             : Store1Impl,
        Store2             : Store2Impl,
    };
}

const _defaultAccessor = createIndexedDbAccessor({
    getDatabaseName    : LocalData_Utils.getNewDatabaseName,
    getDatabaseVersion : LocalData_Utils.getNewDatabaseVersion,
    logPrefix          : "IndexedDB",
});

export const initDatabase       = _defaultAccessor.initDatabase;
export const getConnectionState = _defaultAccessor.getConnectionState;
export const getHealthSnapshot  = _defaultAccessor.getHealthSnapshot;
export const subscribeHealth    = _defaultAccessor.subscribeHealth;
export const subscribeMutation  = _defaultAccessor.subscribeMutation;
export const resetForTest       = _defaultAccessor.resetForTest;
export const Store1             = _defaultAccessor.Store1;
export const Store2             = _defaultAccessor.Store2;

export type Store1<KeyType extends string | number, ValueType, EncodedValueType> = IndexedDbStore1<KeyType, ValueType, EncodedValueType>;
export type Store2<ValueType, EncodedValueType> = IndexedDbStore2<ValueType, EncodedValueType>;
