import {
    AppSessions_DomainReadModelRegistry,
    type AppSessions_NetworkStore,
    AuxiliaryTypes_CachedDataAccessor,
    AuxiliaryTypes_ReadResource,
    GameConfigs_GameConfig,
    GameConfigs_Gateway,
    Helpers_Misc,
    Helpers_Text,
    LocalData_Storage,
    Logger,
    Networks_Manager,
    Timer_TimerModel,
    Urls_Utils,
} from "../internal.ts";
import { FullConfig } from "../proto/schema/CommonProto/Config/FullConfig.ts";

export const CLIENT_PROTOCOL_VERSION = 1;

export interface HttpBootstrapMaintenanceNotice {
    readonly messageZh             : string;
    readonly messageEn             : string;
    readonly messageEs             : string;
    readonly estimatedEndTimestamp : number | null;
}

export interface HttpBootstrapInfo {
    readonly schemaVersion       : number;
    readonly serverVersion       : string;
    readonly latestConfigVersion : string;
    readonly serverTimestamp     : number;
    readonly configHashes        : Readonly<Record<string, string>>;
    readonly minClientVersion    : string;
    readonly protocolVersion     : number | null;
    readonly disabledReactSlices : readonly string[];
    readonly maintenanceNotice   : HttpBootstrapMaintenanceNotice | null;
}

export interface ClientCompatibilityResult {
    readonly status                   : AppSessions_NetworkStore.ClientCompatibilityStatus;
    readonly reason                   : AppSessions_NetworkStore.ClientCompatibilityReason;
    readonly requiredMinClientVersion : string | null;
    readonly serverProtocolVersion    : number | null;
}

export interface FetchHttpBootstrapOptions {
    readonly timeoutMs?     : number;
    readonly forceRefresh?  : boolean;
    readonly minIntervalMs? : number;
}

export interface GameConfigsRuntimeAdapter {
    readonly getServerUrl      : () => string | null | undefined;
    readonly fetch             : (url: string, init?: RequestInit) => Promise<Response>;
    readonly readLocalConfig   : (version: string) => Promise<LocalData_Storage.CachedGameConfigData | null>;
    readonly writeLocalConfig  : (version: string, data: LocalData_Storage.CachedGameConfigData) => Promise<void>;
    readonly updateServerClock : (timestamp: number) => void;
    readonly getLatestViaWs    : () => ReturnType<typeof GameConfigs_Gateway.reqCommonLatestConfigVersion>;
    readonly now               : () => number;
}

const BOOTSTRAP_ENDPOINT_PATH    = "/api/bootstrap";
const CONFIG_ENDPOINT_PREFIX     = "/api/config/";
const CONFIG_ENDPOINT_SUFFIX     = ".bin";
const BOOTSTRAP_TIMEOUT_MS       = 5_000;
const CONFIG_FETCH_TIMEOUT_MS    = 10_000;
const HASH_QUERY_PREFIX_LENGTH   = 12;
const CLIENT_VERSION_REGEX       = /^(\d+)\.(\d+)\.(\d+)$/;
const _EMPTY_DISABLED_REACT_SLICES: readonly string[] = Object.freeze([]);

const _defaultRuntimeAdapter: GameConfigsRuntimeAdapter = {
    getServerUrl : () => Networks_Manager.getServerUrl(),
    fetch        : (url, requestInit) => {
        if (typeof globalThis.fetch !== "function") {
            return Promise.reject(new Error("fetch is unavailable in current environment."));
        }
        return globalThis.fetch(url, requestInit);
    },
    readLocalConfig   : version => LocalData_Storage.StoreGameConfig.getData(version),
    writeLocalConfig  : (version, data) => LocalData_Storage.StoreGameConfig.setData(version, data),
    updateServerClock : timestamp => Timer_TimerModel.checkAndUpdateServerTimestamp(timestamp),
    getLatestViaWs    : () => GameConfigs_Gateway.reqCommonLatestConfigVersion(),
    now               : () => Date.now(),
};

const _configHashes                = new Map<string, string>();
const _configSha256ByInstance      = new WeakMap<GameConfigs_GameConfig.GameConfig, string>();
const _activeFetchCleanups         = new Set<() => void>();
let _bootstrapInfo                 : HttpBootstrapInfo | null = null;
let _bootstrapInFlight             : Promise<HttpBootstrapInfo | null> | null = null;
let _lastBootstrapFetchCompletedAtMs : number | null = null;
let _bootstrapGeneration           = 0;
let _runtimeAdapter                : GameConfigsRuntimeAdapter = _defaultRuntimeAdapter;

function _safeGetServerUrl(): string | null | undefined {
    try {
        return _runtimeAdapter.getServerUrl();
    } catch {
        return null;
    }
}

function _fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const requestInit: RequestInit = controller !== null
        ? {
            method      : "GET",
            credentials : "omit",
            signal      : controller.signal,
        }
        : {
            method      : "GET",
            credentials : "omit",
        };

    return new Promise<Response>((resolve, reject) => {
        let settled   = false;
        let timeoutId : ReturnType<typeof setTimeout> | null = null;

        const clearTimer = (): void => {
            if (timeoutId === null) {
                return;
            }
            if (typeof globalThis.clearTimeout === "function") {
                globalThis.clearTimeout(timeoutId);
            }
            timeoutId = null;
        };

        const cleanup = (): void => {
            _activeFetchCleanups.delete(cleanup);
            clearTimer();
            if (!settled) {
                settled = true;
                controller?.abort();
                reject(new Error(`HTTP request aborted: ${url}`));
            }
        };

        const finishResolve = (response: Response): void => {
            if (settled) {
                return;
            }
            settled = true;
            _activeFetchCleanups.delete(cleanup);
            clearTimer();
            resolve(response);
        };

        const finishReject = (error: unknown): void => {
            if (settled) {
                return;
            }
            settled = true;
            _activeFetchCleanups.delete(cleanup);
            clearTimer();
            reject(error);
        };

        _activeFetchCleanups.add(cleanup);

        if ((timeoutMs > 0) && (typeof globalThis.setTimeout === "function")) {
            timeoutId = globalThis.setTimeout(() => {
                timeoutId = null;
                if (settled) {
                    return;
                }
                controller?.abort();
                finishReject(new Error(`HTTP request timed out after ${timeoutMs}ms: ${url}`));
            }, timeoutMs);
        }

        let fetchPromise: Promise<Response>;
        try {
            fetchPromise = _runtimeAdapter.fetch(url, requestInit);
        } catch (error) {
            finishReject(error);
            return;
        }

        Promise.resolve(fetchPromise).then(finishResolve, finishReject);
    });
}

function _extractSha256FromETag(headers: Headers | null | undefined): string | null {
    if ((headers == null) || (typeof headers.get !== "function")) {
        return null;
    }
    const raw = headers.get("etag") ?? headers.get("ETag");
    if (typeof raw !== "string") {
        return null;
    }
    const match = /^\s*(?:W\/)?"([^"]+)"\s*$/i.exec(raw);
    if (!match) {
        return null;
    }
    const normalized = match[1].trim().toLowerCase();
    return normalized.length > 0 ? normalized : null;
}

function _parseMaintenanceNotice(
    raw: unknown,
): { readonly ok : true; readonly value : HttpBootstrapMaintenanceNotice | null } | { readonly ok : false } {
    if ((raw === undefined) || (raw === null)) {
        return { ok : true, value : null };
    }
    if ((typeof raw !== "object") || Array.isArray(raw)) {
        return { ok : false };
    }

    const obj = raw as Record<string, unknown>;
    const messages = {
        messageZh : "",
        messageEn : "",
        messageEs : "",
    };
    for (const key of ["messageZh", "messageEn", "messageEs"] as const) {
        const value = obj[key];
        if (value !== undefined) {
            if (typeof value !== "string") {
                return { ok : false };
            }
            messages[key] = value.trim();
        }
    }

    let estimatedEndTimestamp: number | null = null;
    if ((obj.estimatedEndTimestamp !== undefined) && (obj.estimatedEndTimestamp !== null)) {
        if (
            (typeof obj.estimatedEndTimestamp !== "number")
            || (!Number.isSafeInteger(obj.estimatedEndTimestamp))
            || (obj.estimatedEndTimestamp <= 0)
        ) {
            return { ok : false };
        }
        estimatedEndTimestamp = obj.estimatedEndTimestamp;
    }

    if ((messages.messageZh.length === 0) && (messages.messageEn.length === 0) && (messages.messageEs.length === 0)) {
        return { ok : true, value : null };
    }

    return {
        ok    : true,
        value : Object.freeze({
            messageZh             : messages.messageZh,
            messageEn             : messages.messageEn,
            messageEs             : messages.messageEs,
            estimatedEndTimestamp : estimatedEndTimestamp,
        }),
    };
}

function _parseHttpBootstrapPayload(raw: unknown): HttpBootstrapInfo | null {
    if ((raw == null) || (typeof raw !== "object") || Array.isArray(raw)) {
        return null;
    }
    const obj = raw as Record<string, unknown>;
    if (obj.schemaVersion !== 1) {
        return null;
    }
    if (typeof obj.serverVersion !== "string") {
        return null;
    }
    if ((typeof obj.latestConfigVersion !== "string") || (obj.latestConfigVersion.trim().length === 0)) {
        return null;
    }
    if (
        (typeof obj.serverTimestamp !== "number")
        || (!Number.isSafeInteger(obj.serverTimestamp))
        || (obj.serverTimestamp <= 0)
    ) {
        return null;
    }
    if ((obj.configHashes == null) || (typeof obj.configHashes !== "object") || Array.isArray(obj.configHashes)) {
        return null;
    }

    const normalizedHashes: Record<string, string> = {};
    for (const [key, value] of Object.entries(obj.configHashes as Record<string, unknown>)) {
        if ((key.length === 0) || (typeof value !== "string") || (value.trim().length === 0)) {
            return null;
        }
        normalizedHashes[key] = value.trim().toLowerCase();
    }

    let minClientVersion = "";
    if (obj.minClientVersion !== undefined) {
        if (typeof obj.minClientVersion !== "string") {
            return null;
        }
        minClientVersion = obj.minClientVersion.trim();
    }

    let protocolVersion: number | null = null;
    if (obj.protocolVersion !== undefined) {
        if (
            (typeof obj.protocolVersion !== "number")
            || (!Number.isSafeInteger(obj.protocolVersion))
            || (obj.protocolVersion <= 0)
        ) {
            return null;
        }
        protocolVersion = obj.protocolVersion;
    }

    let disabledReactSlices: readonly string[] = _EMPTY_DISABLED_REACT_SLICES;
    if (obj.disabledReactSlices !== undefined) {
        if (!Array.isArray(obj.disabledReactSlices)) {
            return null;
        }
        const uniqueSlices = new Set<string>();
        for (const item of obj.disabledReactSlices) {
            if (typeof item !== "string") {
                return null;
            }
            const trimmed = item.trim();
            if (trimmed.length > 0) {
                uniqueSlices.add(trimmed);
            }
        }
        disabledReactSlices = uniqueSlices.size === 0
            ? _EMPTY_DISABLED_REACT_SLICES
            : Object.freeze(Array.from(uniqueSlices).sort());
    }

    const parsedMaintenanceNotice = _parseMaintenanceNotice(obj.maintenanceNotice);
    if (!parsedMaintenanceNotice.ok) {
        return null;
    }

    return Object.freeze({
        schemaVersion       : 1,
        serverVersion       : obj.serverVersion,
        latestConfigVersion : obj.latestConfigVersion.trim(),
        serverTimestamp     : obj.serverTimestamp,
        configHashes        : Object.freeze(normalizedHashes),
        minClientVersion    : minClientVersion,
        protocolVersion     : protocolVersion,
        disabledReactSlices : disabledReactSlices,
        maintenanceNotice   : parsedMaintenanceNotice.value,
    });
}

function _parseClientVersionSegments(value: string): readonly [number, number, number] | null {
    const match = CLIENT_VERSION_REGEX.exec(value.trim());
    if (match === null) {
        return null;
    }
    const major = Number(match[1]);
    const minor = Number(match[2]);
    const patch = Number(match[3]);
    if ((!Number.isSafeInteger(major)) || (!Number.isSafeInteger(minor)) || (!Number.isSafeInteger(patch))) {
        return null;
    }
    return [major, minor, patch];
}

function _resetBootstrapState(): void {
    ++_bootstrapGeneration;
    _bootstrapInfo                   = null;
    _bootstrapInFlight               = null;
    _lastBootstrapFetchCompletedAtMs = null;
    _configHashes.clear();
    for (const cleanup of Array.from(_activeFetchCleanups)) {
        cleanup();
    }
    _activeFetchCleanups.clear();
}

const _latestVersionController = AuxiliaryTypes_ReadResource.createMemoryReadResource<null, string>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<null, string>({
        fetchData : async () => {
            const res = await _runtimeAdapter.getLatestViaWs();
            if (res.ok) {
                return { ok : true, data : res.data.getVersion() };
            }
            return res.reason === "serverError"
                ? { ok : false, reason : res.reason, errorCode : res.errorCode }
                : res;
        },
    }),
});

const _gameConfigController = AuxiliaryTypes_ReadResource.createLayeredReadResource<
    string,
    GameConfigs_GameConfig.GameConfig,
    string,
    string
>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<string, GameConfigs_GameConfig.GameConfig>({
        fetchData : async (version: string) => {
            const generation   = _bootstrapGeneration;
            const expectedHash = _configHashes.get(version) ?? null;
            const query        = (expectedHash != null) && (expectedHash.length > 0)
                ? { h : expectedHash.slice(0, HASH_QUERY_PREFIX_LENGTH) }
                : undefined;
            const url          = Urls_Utils.deriveServerHttpUrl(
                _safeGetServerUrl(),
                `${CONFIG_ENDPOINT_PREFIX}${version}${CONFIG_ENDPOINT_SUFFIX}`,
                query,
            );
            if (url === null) {
                throw new Error(`Cannot derive HTTP URL for game config ${version}.`);
            }

            const response = await _fetchWithTimeout(url, CONFIG_FETCH_TIMEOUT_MS);
            if (!response.ok) {
                Logger.warn(`[GameConfigs_Provider] Failed to fetch game config ${version}: HTTP ${response.status}`);
                throw new Error(`Failed to fetch game config ${version}: HTTP ${response.status}`);
            }

            const rawBytes = new Uint8Array(await response.arrayBuffer());
            if (rawBytes.byteLength === 0) {
                Logger.warn(`[GameConfigs_Provider] Empty game config response for ${version}.`);
                throw new Error(`Empty game config response for ${version}.`);
            }

            const rawConfig = FullConfig.decode(rawBytes);
            const sha256    = _extractSha256FromETag(response.headers) ?? expectedHash ?? "";
            const config    = new GameConfigs_GameConfig.GameConfig(version, rawConfig);
            _configSha256ByInstance.set(config, sha256);

            if ((sha256.length > 0) && (generation === _bootstrapGeneration)) {
                try {
                    void Promise.resolve(
                        _runtimeAdapter.writeLocalConfig(version, {
                            sha256   : sha256,
                            rawBytes : rawBytes,
                        }),
                    ).catch(error => {
                        Logger.warn(`[GameConfigs_Provider] Failed to persist game config ${version} to IndexedDB:`, error);
                    });
                } catch (error) {
                    Logger.warn(`[GameConfigs_Provider] Failed to invoke writeLocalConfig for ${version}:`, error);
                }
            }

            return {
                ok   : true,
                data : config,
            };
        },
    }),
    hydrateStaleLocal          : false,
    returnNullOnMissingVersion : false,
    getVersion                 : async (version: string) => {
        if (_bootstrapInFlight != null) {
            await _bootstrapInFlight;
        }
        return _configHashes.get(version) ?? "";
    },
    readLocal : async (version: string) => {
        const cached = await _runtimeAdapter.readLocalConfig(version);
        if ((cached == null) || (cached.rawBytes.byteLength === 0)) {
            return null;
        }
        const rawConfig = FullConfig.decode(cached.rawBytes);
        const config    = new GameConfigs_GameConfig.GameConfig(version, rawConfig);
        _configSha256ByInstance.set(config, cached.sha256);
        return config;
    },
    isLocalFresh : (localConfig: GameConfigs_GameConfig.GameConfig, expectedHash: string) => {
        if (expectedHash.length === 0) {
            return true;
        }
        return _configSha256ByInstance.get(localConfig) === expectedHash;
    },
    writeLocal : async () => {
        // Persistence occurs directly inside accessor.fetchData after FullConfig.decode succeeds.
    },
});

export const LatestVersionResource: AuxiliaryTypes_ReadResource.ReadResource<null, string> = _latestVersionController.resource;
export const GameConfigResource: AuxiliaryTypes_ReadResource.ReadResource<string, GameConfigs_GameConfig.GameConfig> = _gameConfigController.resource;

AppSessions_DomainReadModelRegistry.registerReadResource(
    "GameConfigs_Provider.LatestVersionResource",
    "public",
    _latestVersionController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "GameConfigs_Provider.GameConfigResource",
    "public",
    {
        abortPending : () => _gameConfigController.abortPending(),
        clearMemory  : () => {
            _resetBootstrapState();
            _gameConfigController.clearMemory();
        },
        resource : _gameConfigController.resource,
    },
);

////////////////////////////////////////////////////////////////////////////////
// Exports.
////////////////////////////////////////////////////////////////////////////////
export function init(): void {
    // nothing to do.
}

export function compareClientVersion(current: string, required: string): -1 | 0 | 1 | null {
    const currentSegments  = _parseClientVersionSegments(current);
    const requiredSegments = _parseClientVersionSegments(required);
    if ((currentSegments === null) || (requiredSegments === null)) {
        return null;
    }
    for (let i = 0; i < 3; ++i) {
        if (currentSegments[i] < requiredSegments[i]) {
            return -1;
        }
        if (currentSegments[i] > requiredSegments[i]) {
            return 1;
        }
    }
    return 0;
}

export function evaluateBootstrapCompatibility(
    bootstrapInfo        : HttpBootstrapInfo | null,
    currentClientVersion : string,
): ClientCompatibilityResult {
    if (bootstrapInfo == null) {
        return Object.freeze({
            status                   : "ok",
            reason                   : "none",
            requiredMinClientVersion : null,
            serverProtocolVersion    : null,
        });
    }

    const requiredMinClientVersion = bootstrapInfo.minClientVersion.length > 0
        ? bootstrapInfo.minClientVersion
        : null;
    const serverProtocolVersion    = bootstrapInfo.protocolVersion;

    if ((serverProtocolVersion != null) && (serverProtocolVersion !== CLIENT_PROTOCOL_VERSION)) {
        return Object.freeze({
            status                   : "updateRecommended",
            reason                   : "protocolVersionMismatch",
            requiredMinClientVersion : requiredMinClientVersion,
            serverProtocolVersion    : serverProtocolVersion,
        });
    }

    if (
        (currentClientVersion !== "DEVELOP")
        && (requiredMinClientVersion != null)
        && (compareClientVersion(currentClientVersion, requiredMinClientVersion) === -1)
    ) {
        return Object.freeze({
            status                   : "updateRecommended",
            reason                   : "minClientVersion",
            requiredMinClientVersion : requiredMinClientVersion,
            serverProtocolVersion    : serverProtocolVersion,
        });
    }

    return Object.freeze({
        status                   : "ok",
        reason                   : "none",
        requiredMinClientVersion : requiredMinClientVersion,
        serverProtocolVersion    : serverProtocolVersion,
    });
}

export function fetchHttpBootstrap(options?: FetchHttpBootstrapOptions): Promise<HttpBootstrapInfo | null> {
    if (_bootstrapInFlight != null) {
        return _bootstrapInFlight;
    }

    const minIntervalMs = options?.minIntervalMs ?? 0;
    if (
        (options?.forceRefresh !== true)
        && (minIntervalMs > 0)
        && (_bootstrapInfo != null)
        && (_lastBootstrapFetchCompletedAtMs != null)
    ) {
        const elapsed = _runtimeAdapter.now() - _lastBootstrapFetchCompletedAtMs;
        if ((elapsed >= 0) && (elapsed < minIntervalMs)) {
            return Promise.resolve(_bootstrapInfo);
        }
    }

    const url = Urls_Utils.deriveServerHttpUrl(_safeGetServerUrl(), BOOTSTRAP_ENDPOINT_PATH);
    if (url === null) {
        return Promise.resolve(null);
    }

    const generation = _bootstrapGeneration;
    const timeoutMs  = options?.timeoutMs ?? BOOTSTRAP_TIMEOUT_MS;

    let inFlightPromise: Promise<HttpBootstrapInfo | null> | null = null;
    inFlightPromise = (async () => {
        try {
            const response = await _fetchWithTimeout(url, timeoutMs);
            if (!response.ok) {
                Logger.warn(`[GameConfigs_Provider] HTTP bootstrap returned status ${response.status}.`);
                return null;
            }

            const rawPayload = await response.json();
            const info       = _parseHttpBootstrapPayload(rawPayload);
            if (info === null) {
                Logger.warn("[GameConfigs_Provider] HTTP bootstrap returned invalid payload schema.");
                return null;
            }

            if (generation !== _bootstrapGeneration) {
                return null;
            }

            const changedCachedVersions: string[] = [];
            for (const [version, nextSha256] of Object.entries(info.configHashes)) {
                if (!_gameConfigController.hasKey(version)) {
                    continue;
                }
                const loadedData  = _gameConfigController.resource.getSnapshot(version).data;
                const loadedHash  = loadedData != null ? (_configSha256ByInstance.get(loadedData) ?? null) : null;
                const priorHash   = _configHashes.get(version) ?? null;
                if (
                    ((loadedHash != null) && (loadedHash.length > 0) && (loadedHash !== nextSha256))
                    || ((priorHash != null) && (priorHash !== nextSha256))
                ) {
                    changedCachedVersions.push(version);
                }
            }

            _bootstrapInfo                   = info;
            _lastBootstrapFetchCompletedAtMs = _runtimeAdapter.now();
            _configHashes.clear();
            for (const [version, sha256] of Object.entries(info.configHashes)) {
                _configHashes.set(version, sha256);
            }
            setLatestConfigVersion(info.latestConfigVersion);
            for (const version of changedCachedVersions) {
                GameConfigResource.invalidate(version, { clearData : true, refetch : false });
            }
            try {
                _runtimeAdapter.updateServerClock(info.serverTimestamp);
            } catch (error) {
                Logger.warn("[GameConfigs_Provider] Failed to update server clock from HTTP bootstrap:", error);
            }
            return info;
        } catch (error) {
            Logger.warn("[GameConfigs_Provider] HTTP bootstrap failed; falling back to WebSocket:", error);
            return null;
        } finally {
            if (_bootstrapInFlight === inFlightPromise) {
                _bootstrapInFlight = null;
            }
        }
    })();

    _bootstrapInFlight = inFlightPromise;
    return inFlightPromise;
}

export function getCachedConfigHash(version: string): string | null {
    return _configHashes.get(version) ?? null;
}

export function getBootstrapInfo(): HttpBootstrapInfo | null {
    return _bootstrapInfo;
}

export function setRuntimeAdapterForTest(adapter: Partial<GameConfigsRuntimeAdapter> | null): void {
    _runtimeAdapter = adapter == null
        ? _defaultRuntimeAdapter
        : {
            ..._defaultRuntimeAdapter,
            ...adapter,
        };
}

export function resetForTest(): void {
    _resetBootstrapState();
    _runtimeAdapter = _defaultRuntimeAdapter;
    _latestVersionController.abortPending();
    _latestVersionController.clearMemory();
    _gameConfigController.abortPending();
    _gameConfigController.clearMemory();
}

export async function getLatestConfigVersion(): Promise<string> {
    return Helpers_Misc.getExisted(await LatestVersionResource.load(null));
}
export function setLatestConfigVersion(version: string): void {
    _latestVersionController.setData(null, version);
}
async function getLatestConfigNum(): Promise<number> {
    return parseInt((await getLatestConfigVersion()).substring(1));
}
export async function getPreviousConfigVersion(version: string): Promise<string | null> {
    if (version.length != 8) {
        return null;
    }

    const rawNum = parseInt(version.substring(1));
    if (isNaN(rawNum)) {
        return null;
    }

    const num = rawNum - 1;
    if ((num < 0) || (num > await getLatestConfigNum())) {
        return null;
    }

    return `${version[0]}${Helpers_Text.getNumText(num, 7)}`;
}
export async function getNextConfigVersion(version: string): Promise<string | null> {
    if (version.length != 8) {
        return null;
    }

    const rawNum = parseInt(version.substring(1));
    if (isNaN(rawNum)) {
        return null;
    }

    const num = rawNum + 1;
    if ((num < 0) || (num > await getLatestConfigNum())) {
        return null;
    }

    return `${version[0]}${Helpers_Text.getNumText(num, 7)}`;
}

export async function getGameConfig(version: string): Promise<GameConfigs_GameConfig.GameConfig> {
    return Helpers_Misc.getExisted(await GameConfigResource.load(version));
}
export async function getLatestGameConfig(): Promise<GameConfigs_GameConfig.GameConfig> {
    return await getGameConfig(await getLatestConfigVersion());
}
