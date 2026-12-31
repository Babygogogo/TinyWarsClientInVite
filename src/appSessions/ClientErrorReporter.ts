import {
    AppSessions_AuthUserStore,
    AppSessions_LangStore,
    AppSessions_NavigationStore,
    type AppSessions_NavigationTypes,
    AppSessions_NetworkStore,
    type AuxiliaryTypes_AuxiliaryTypes,
    Helpers_AppEnv,
    Lang_Constants,
    Networks_Manager,
    UiBridges_CanvasSurfaceBridge,
    UiBridges_LegacyRuntime,
    UiBridges_PanelOverrideRegistry,
    Urls_Utils,
} from "../internal.ts";

export type ClientErrorKind =
    | "windowError"
    | "unhandledRejection"
    | "reactErrorBoundary"
    | "bootstrap"
    | "webglUnrecoverable"
    | "manual";

export type ClientErrorUiMode = "react" | "hybrid" | "legacy";

export interface ClientErrorReporterConfig {
    readonly enabled?        : boolean;
    readonly allowInDevelop? : boolean;
    readonly getServerUrl?   : () => string | null | undefined;
}

export interface ClientErrorReportExtra {
    readonly errorCode?  : number | string | null;
    readonly routeHint?  : string;
    readonly rawMessage? : string;
    readonly reactSlice? : string;
    readonly uiMode?     : ClientErrorUiMode;
}

export interface ClientErrorReportPayload {
    readonly schemaVersion  : 1;
    readonly kind           : ClientErrorKind;
    readonly name           : string;
    readonly message        : string;
    readonly stack          : string;
    readonly componentStack : string;
    readonly errorCode      : number | string | null;
    readonly signature      : string;
    readonly clientVersion  : string;
    readonly gameVersion    : string;
    readonly route          : string;
    readonly networkStatus  : string;
    readonly webglState     : string;
    readonly reactSlice     : string;
    readonly uiMode         : ClientErrorUiMode | "";
    readonly reportedUserId : number | null;
    readonly language       : string;
    readonly isApk          : boolean;
    readonly userAgent      : string;
    readonly timestampMs    : number;
}

export interface ClientErrorReporterRuntimeAdapter {
    readonly now?                : () => number;
    readonly sendBeacon?         : (url: string, body: string) => boolean;
    readonly fetchPost?          : (url: string, body: string) => Promise<unknown>;
    readonly getUserAgent?       : () => string;
    readonly getServerUrl?       : () => string | null | undefined;
    readonly sessionReportLimit? : number;
}

interface ExtractedErrorFields {
    readonly name      : string;
    readonly message   : string;
    readonly stack     : string;
    readonly errorCode : number | string | null;
}

const ENDPOINT_PATH             = "/api/client-error";
const CONTENT_TYPE_TEXT_PLAIN   = "text/plain;charset=UTF-8";
const COOLDOWN_MS               = 60_000;
const SIGNATURE_CACHE_LIMIT     = 64;
const SESSION_REPORT_LIMIT      = 30;
const MAX_PAYLOAD_UTF8_BYTES    = 7_500;
const MAX_NAME_LEN              = 80;
const MAX_MESSAGE_LEN           = 1_000;
const MAX_STACK_LEN             = 3_000;
const MAX_COMPONENT_STACK_LEN   = 2_000;
const MAX_ERROR_CODE_LEN        = 64;
const MAX_SIGNATURE_LEN         = 160;
const MAX_CLIENT_VERSION_LEN    = 64;
const MAX_GAME_VERSION_LEN      = 32;
const MAX_ROUTE_LEN             = 128;
const MAX_NETWORK_STATUS_LEN    = 32;
const MAX_WEBGL_STATE_LEN       = 32;
const MAX_REACT_SLICE_LEN       = 64;
const MAX_LANGUAGE_LEN          = 16;
const MAX_USER_AGENT_LEN        = 300;
const MIN_FALLBACK_MESSAGE      = "Error";
const DEFAULT_ERROR_MESSAGE     = "Unknown error.";

const URL_QUERY_HASH_REGEX      = /((?:https?|wss?|file):\/\/[^\s?#)\]'"]+|\/[^\s?#)\]'"]+\.(?:m?js|tsx?|css|html))[?#][^\s)\]'"]+/gi;
const LINE_COL_SUFFIX_REGEX     = /:\d+(?::\d+)?(?=$|[\s)\]])/g;
const HEX_ADDRESS_REGEX         = /\b0x[0-9a-fA-F]{4,}\b|\b[0-9a-fA-F]{8,}\b/g;
const MULTI_WHITESPACE_REGEX    = /\s+/g;

let _enabled                                                = true;
let _allowInDevelop                                         = false;
let _configuredGetServerUrl: (() => string | null | undefined) | null = null;
let _runtimeAdapter: Partial<ClientErrorReporterRuntimeAdapter> | null = null;
let _sentCount                                              = 0;
let _textEncoder: TextEncoder | null | undefined            = undefined;
const _recentSignatures                                     = new Map<string, number>();

export function deriveEndpointUrl(serverUrl: string | null | undefined): string | null {
    // Lazy call avoids TDZ because Urls_Utils is exported after this module in internal.ts.
    return Urls_Utils.deriveServerHttpUrl(serverUrl, ENDPOINT_PATH);
}

export function formatRouteSummary(route: AppSessions_NavigationTypes.MainRoute): string {
    if (!route || (typeof route !== "object")) {
        return "Unknown";
    }

    switch (route.type) {
        case "Boot":
            return "Boot";
        case "Login":
            return "Login";
        case "Lobby":
            return "Lobby";
        case "LobbyMenu":
            return `LobbyMenu:${route.menu}`;
        case "MultiPlayerWar":
            return "MultiPlayerWar";
        case "SinglePlayerWar":
            return "SinglePlayerWar";
        case "ReplayWar":
            return "ReplayWar";
        case "HalfwayReplayWar":
            return "HalfwayReplayWar";
        case "MapEditorWar":
            return "MapEditorWar";
        case "MpwMyWarList":
            return "MpwMyWarList";
        case "MpwJoinRoomList":
            return `MpwJoinRoomList:${route.preferredRoomType}`;
        case "MpwMyRoomList":
            return "MpwMyRoomList";
        case "RoomInfo":
            return `RoomInfo:${route.roomType}`;
        case "CreateMapList":
            return `CreateMapList:${route.mode}`;
        case "CreateSettings":
            return `CreateSettings:${route.mode}`;
        case "PreviewMapList":
            return `PreviewMapList:${route.mode}`;
        case "WatchWar":
            return `WatchWar:${route.tab}`;
        case "RwReplayList":
            return "RwReplayList";
        case "SpmWarList":
            return "SpmWarList";
        case "CampaignCreateCampaigns":
            return "CampaignCreateCampaigns";
        case "CampaignCreateMaps":
            return "CampaignCreateMaps";
        case "RlwCampaignList":
            return "RlwCampaignList";
        case "RlwCamp":
            return "RlwCamp";
        default:
            return "Unknown";
    }
}

export function configure(config: ClientErrorReporterConfig): void {
    if (config.enabled !== undefined) {
        _enabled = config.enabled;
    }
    if (config.allowInDevelop !== undefined) {
        _allowInDevelop = config.allowInDevelop;
    }
    if (config.getServerUrl !== undefined) {
        _configuredGetServerUrl = config.getServerUrl;
    }
}

export function reportWindowError(args: { message: string; err?: unknown }): boolean {
    const extracted = _extractWindowErrorFields(args.message, args.err);
    return _report({
        kind           : "windowError",
        name           : extracted.name,
        message        : extracted.message,
        stack          : extracted.stack,
        componentStack : "",
        errorCode      : extracted.errorCode,
    });
}

export function reportUnhandledRejection(reason: unknown): boolean {
    const extracted = _extractUnhandledRejectionFields(reason);
    return _report({
        kind           : "unhandledRejection",
        name           : extracted.name,
        message        : extracted.message,
        stack          : extracted.stack,
        componentStack : "",
        errorCode      : extracted.errorCode,
    });
}

export function reportReactError(
    error: unknown,
    componentStack?: string,
    extra?: ClientErrorReportExtra,
): boolean {
    const extracted = _extractFromUnknown(error);
    return _report({
        kind           : "reactErrorBoundary",
        name           : extracted.name,
        message        : _pickMessage(extra?.rawMessage, extracted.message),
        stack          : extracted.stack,
        componentStack : typeof componentStack === "string" ? componentStack : "",
        errorCode      : extra?.errorCode !== undefined ? _normalizeErrorCode(extra.errorCode) : extracted.errorCode,
        routeHint      : extra?.routeHint,
        reactSlice     : extra?.reactSlice,
        uiMode         : extra?.uiMode,
    });
}

export function reportBootstrapError(
    stage: string,
    error: unknown,
    extra?: ClientErrorReportExtra,
): boolean {
    const extracted  = _extractFromUnknown(error);
    const cleanStage = _sanitizeString(typeof stage === "string" ? stage : "", 40, false).trim();
    const baseMsg    = _pickMessage(extra?.rawMessage, extracted.message);
    const fullMsg    = cleanStage.length > 0 ? `[${cleanStage}] ${baseMsg}` : baseMsg;
    return _report({
        kind           : "bootstrap",
        name           : extracted.name,
        message        : fullMsg,
        stack          : extracted.stack,
        componentStack : "",
        errorCode      : extra?.errorCode !== undefined ? _normalizeErrorCode(extra.errorCode) : extracted.errorCode,
        routeHint      : extra?.routeHint,
        reactSlice     : extra?.reactSlice,
        uiMode         : extra?.uiMode,
    });
}

export function reportWebGlUnrecoverable(extra?: ClientErrorReportExtra): boolean {
    return _report({
        kind           : "webglUnrecoverable",
        name           : "WebGlContextUnrecoverable",
        message        : _pickMessage(extra?.rawMessage, "WebGL context became unrecoverable."),
        stack          : "",
        componentStack : "",
        errorCode      : extra?.errorCode !== undefined ? _normalizeErrorCode(extra.errorCode) : null,
        routeHint      : extra?.routeHint,
        reactSlice     : extra?.reactSlice,
        uiMode         : extra?.uiMode,
    });
}

export function reportManualError(error: unknown, extra?: ClientErrorReportExtra): boolean {
    const extracted = _extractFromUnknown(error);
    return _report({
        kind           : "manual",
        name           : extracted.name,
        message        : _pickMessage(extra?.rawMessage, extracted.message),
        stack          : extracted.stack,
        componentStack : "",
        errorCode      : extra?.errorCode !== undefined ? _normalizeErrorCode(extra.errorCode) : extracted.errorCode,
        routeHint      : extra?.routeHint,
        reactSlice     : extra?.reactSlice,
        uiMode         : extra?.uiMode,
    });
}

export function setRuntimeAdapterForTest(
    adapter: Partial<ClientErrorReporterRuntimeAdapter> | null,
): void {
    _runtimeAdapter = adapter ? { ...adapter } : null;
}

export function resetForTest(): void {
    _enabled = true;
    _allowInDevelop = false;
    _configuredGetServerUrl = null;
    _runtimeAdapter = null;
    _sentCount = 0;
    _recentSignatures.clear();
}

function _report(params: {
    readonly kind           : ClientErrorKind;
    readonly name           : string;
    readonly message        : string;
    readonly stack          : string;
    readonly componentStack : string;
    readonly errorCode      : number | string | null;
    readonly routeHint?     : string;
    readonly reactSlice?    : string;
    readonly uiMode?        : ClientErrorUiMode;
}): boolean {
    try {
        if (!_enabled) {
            return false;
        }
        if (Helpers_AppEnv.isDevelopClient() && !_allowInDevelop) {
            return false;
        }

        const sessionLimit = _resolveSessionLimit();
        if (_sentCount >= sessionLimit) {
            return false;
        }

        const endpointUrl = deriveEndpointUrl(_resolveServerUrl());
        if (endpointUrl === null) {
            return false;
        }

        const cleanName           = _sanitizeString(params.name, MAX_NAME_LEN, false);
        const rawMessage          = _sanitizeString(params.message, MAX_MESSAGE_LEN, true);
        const cleanMessage        = rawMessage.trim().length > 0 ? rawMessage : DEFAULT_ERROR_MESSAGE;
        const cleanStack          = _sanitizeString(params.stack, MAX_STACK_LEN, true);
        const cleanComponentStack = _sanitizeString(params.componentStack, MAX_COMPONENT_STACK_LEN, true);
        const cleanErrorCode      = _normalizeErrorCode(params.errorCode);
        const signature           = _computeSignature(params.kind, cleanName, cleanMessage, cleanStack);

        const now = _getNow();
        const lastReportedAt = _recentSignatures.get(signature);
        if ((lastReportedAt !== undefined) && ((now - lastReportedAt) < COOLDOWN_MS)) {
            return false;
        }

        const payload = _buildPayload({
            kind           : params.kind,
            name           : cleanName,
            message        : cleanMessage,
            stack          : cleanStack,
            componentStack : cleanComponentStack,
            errorCode      : cleanErrorCode,
            signature      : signature,
            routeHint      : params.routeHint,
            reactSlice     : params.reactSlice,
            uiMode         : params.uiMode,
            timestampMs    : now,
        });

        const body = _serializeWithinByteBudget(payload);
        if (!_dispatch(endpointUrl, body)) {
            return false;
        }

        _recordSentSignature(signature, now);
        ++_sentCount;
        return true;
    } catch {
        return false;
    }
}

function _buildPayload(params: {
    readonly kind           : ClientErrorKind;
    readonly name           : string;
    readonly message        : string;
    readonly stack          : string;
    readonly componentStack : string;
    readonly errorCode      : number | string | null;
    readonly signature      : string;
    readonly routeHint?     : string;
    readonly reactSlice?    : string;
    readonly uiMode?        : ClientErrorUiMode;
    readonly timestampMs    : number;
}): ClientErrorReportPayload {
    return {
        schemaVersion  : 1,
        kind           : params.kind,
        name           : params.name,
        message        : params.message,
        stack          : params.stack,
        componentStack : params.componentStack,
        errorCode      : params.errorCode,
        signature      : params.signature,
        clientVersion  : _safeReadString(() => Helpers_AppEnv.getClientVersion(), MAX_CLIENT_VERSION_LEN),
        gameVersion    : _safeReadString(() => String(Helpers_AppEnv.getGameVersion() ?? ""), MAX_GAME_VERSION_LEN),
        route          : _resolveRoute(params.routeHint),
        networkStatus  : _safeReadString(() => AppSessions_NetworkStore.getSnapshot().status, MAX_NETWORK_STATUS_LEN),
        webglState     : _safeReadString(() => UiBridges_CanvasSurfaceBridge.getSnapshot().webglContextState, MAX_WEBGL_STATE_LEN),
        reactSlice     : _resolveReactSlice(params.reactSlice),
        uiMode         : _resolveUiMode(params.kind, params.uiMode),
        reportedUserId : _resolveReportedUserId(),
        language       : _resolveLanguage(),
        isApk          : _resolveIsApk(),
        userAgent      : _resolveUserAgent(),
        timestampMs    : Number.isFinite(params.timestampMs) && (params.timestampMs > 0) ? Math.floor(params.timestampMs) : 0,
    };
}

function _serializeWithinByteBudget(payload: ClientErrorReportPayload): string {
    let serialized = JSON.stringify(payload);
    if (_getUtf8ByteLength(serialized) <= MAX_PAYLOAD_UTF8_BYTES) {
        return serialized;
    }

    let current: ClientErrorReportPayload = payload;
    const shrinkTargets: ReadonlyArray<{
        readonly field     : "stack" | "componentStack" | "message" | "userAgent";
        readonly minLength : number;
    }> = [
        { field : "stack", minLength : 0 },
        { field : "componentStack", minLength : 0 },
        { field : "message", minLength : MIN_FALLBACK_MESSAGE.length },
        { field : "userAgent", minLength : 0 },
    ];

    for (const target of shrinkTargets) {
        const value = current[target.field];
        if (value.length <= target.minLength) {
            continue;
        }

        const withMin: ClientErrorReportPayload = {
            ...current,
            [target.field] : target.field === "message" ? _ensureNonBlankMessage(value.slice(0, target.minLength)) : "",
        };
        const minSerialized = JSON.stringify(withMin);
        if (_getUtf8ByteLength(minSerialized) > MAX_PAYLOAD_UTF8_BYTES) {
            current = withMin;
            serialized = minSerialized;
            continue;
        }

        let low = target.minLength;
        let high = value.length;
        let bestText = target.field === "message" ? _ensureNonBlankMessage(_truncateUtf16Safe(value, low)) : "";
        let bestSerialized = minSerialized;

        while (low <= high) {
            const mid = Math.floor((low + high) / 2);
            const candidateRaw = _truncateUtf16Safe(value, mid);
            const candidateText = target.field === "message" ? _ensureNonBlankMessage(candidateRaw) : candidateRaw;
            const candidatePayload: ClientErrorReportPayload = {
                ...current,
                [target.field] : candidateText,
            };
            const candidateSerialized = JSON.stringify(candidatePayload);
            if (_getUtf8ByteLength(candidateSerialized) <= MAX_PAYLOAD_UTF8_BYTES) {
                bestText = candidateText;
                bestSerialized = candidateSerialized;
                low = mid + 1;
            } else {
                high = mid - 1;
            }
        }

        current = {
            ...current,
            [target.field] : bestText,
        };
        serialized = bestSerialized;
        if (_getUtf8ByteLength(serialized) <= MAX_PAYLOAD_UTF8_BYTES) {
            return serialized;
        }
    }

    return serialized;
}

function _ensureNonBlankMessage(candidate: string): string {
    return candidate.trim().length > 0 ? candidate : MIN_FALLBACK_MESSAGE;
}

function _dispatch(endpointUrl: string, body: string): boolean {
    if (_runtimeAdapter?.sendBeacon !== undefined) {
        try {
            if (_runtimeAdapter.sendBeacon(endpointUrl, body) === true) {
                return true;
            }
        } catch {
            // Fall through to fetch fallback.
        }
    } else if ((typeof navigator !== "undefined") && (typeof navigator.sendBeacon === "function")) {
        try {
            const beaconBody = typeof Blob === "function"
                ? new Blob([body], { type : CONTENT_TYPE_TEXT_PLAIN })
                : body;
            if (navigator.sendBeacon(endpointUrl, beaconBody) === true) {
                return true;
            }
        } catch {
            // Fall through to fetch fallback.
        }
    }

    if (_runtimeAdapter?.fetchPost !== undefined) {
        try {
            const result = _runtimeAdapter.fetchPost(endpointUrl, body);
            void Promise.resolve(result).catch(() => {
                // Swallow async transport errors to prevent recursive unhandledrejection loops.
            });
            return true;
        } catch {
            return false;
        }
    }

    if (typeof fetch === "function") {
        try {
            const result = fetch(endpointUrl, {
                method      : "POST",
                mode        : "cors",
                credentials : "omit",
                keepalive   : true,
                headers     : {
                    "Content-Type" : CONTENT_TYPE_TEXT_PLAIN,
                },
                body : body,
            });
            void Promise.resolve(result).catch(() => {
                // Swallow async transport errors to prevent recursive unhandledrejection loops.
            });
            return true;
        } catch {
            return false;
        }
    }

    return false;
}

function _recordSentSignature(signature: string, now: number): void {
    if (_recentSignatures.has(signature)) {
        _recentSignatures.delete(signature);
    } else if (_recentSignatures.size >= SIGNATURE_CACHE_LIMIT) {
        const oldestKey = _recentSignatures.keys().next().value;
        if (oldestKey !== undefined) {
            _recentSignatures.delete(oldestKey);
        }
    }
    _recentSignatures.set(signature, now);
}

function _resolveSessionLimit(): number {
    const override = _runtimeAdapter?.sessionReportLimit;
    if ((typeof override === "number") && Number.isFinite(override) && (override >= 0)) {
        return Math.floor(override);
    }
    return SESSION_REPORT_LIMIT;
}

function _resolveServerUrl(): string | null | undefined {
    try {
        if (_runtimeAdapter?.getServerUrl !== undefined) {
            return _runtimeAdapter.getServerUrl();
        }
        if (_configuredGetServerUrl !== null) {
            return _configuredGetServerUrl();
        }
        // Lazy call avoids TDZ because Networks_Manager is exported after this module in internal.ts.
        return Networks_Manager.getServerUrl();
    } catch {
        return null;
    }
}

function _resolveRoute(routeHint?: string): string {
    if ((typeof routeHint === "string") && (routeHint.trim().length > 0)) {
        return _sanitizeString(routeHint, MAX_ROUTE_LEN, false);
    }
    return _safeReadString(
        () => formatRouteSummary(AppSessions_NavigationStore.getCurrentRoute()),
        MAX_ROUTE_LEN,
    );
}

function _normalizeUiMode(value: unknown): ClientErrorUiMode | null {
    if ((value === "react") || (value === "hybrid") || (value === "legacy")) {
        return value;
    }
    return null;
}

function _resolveReactSlice(explicitReactSlice?: string): string {
    if (typeof explicitReactSlice === "string") {
        const sanitized = _sanitizeString(explicitReactSlice.trim(), MAX_REACT_SLICE_LEN, false).trim();
        if (sanitized.length > 0) {
            return sanitized;
        }
    }

    try {
        const currentRoute = AppSessions_NavigationStore.getCurrentRoute();
        if (UiBridges_PanelOverrideRegistry?.isRouteOwnedByReact?.(currentRoute) !== true) {
            return "";
        }
        const sliceId = UiBridges_PanelOverrideRegistry?.getMatchedReactRouteSliceId?.(currentRoute);
        if (typeof sliceId !== "string") {
            return "";
        }
        return _sanitizeString(sliceId.trim(), MAX_REACT_SLICE_LEN, false).trim();
    } catch {
        return "";
    }
}

function _safeIsCurrentRouteOwnedByReact(): boolean {
    try {
        const currentRoute = AppSessions_NavigationStore.getCurrentRoute();
        return UiBridges_PanelOverrideRegistry?.isRouteOwnedByReact?.(currentRoute) === true;
    } catch {
        return false;
    }
}

function _safeHasAnyReactRegistrations(): boolean {
    try {
        const snapshot = UiBridges_PanelOverrideRegistry?.getSnapshot?.();
        return (snapshot != null)
            && ((snapshot.registeredRouteTypes.length > 0) || (snapshot.registeredPanelIds.length > 0));
    } catch {
        return false;
    }
}

function _safeGetLegacyRuntimeSnapshot(): UiBridges_LegacyRuntime.LegacyRuntimeSnapshot | null {
    try {
        return UiBridges_LegacyRuntime?.getSnapshot?.() ?? null;
    } catch {
        return null;
    }
}

function _resolveUiMode(kind: ClientErrorKind, explicitUiMode?: ClientErrorUiMode): ClientErrorUiMode | "" {
    const normalizedExplicit = _normalizeUiMode(explicitUiMode);
    if (normalizedExplicit !== null) {
        return normalizedExplicit;
    }

    const legacySnapshot  = _safeGetLegacyRuntimeSnapshot();
    const hasLegacyHandle = legacySnapshot?.hasHandle === true;
    const isLegacyActive  = hasLegacyHandle || (legacySnapshot?.hybridSceneStatus === "active");

    if (_safeIsCurrentRouteOwnedByReact()) {
        return isLegacyActive ? "hybrid" : "react";
    }
    if (kind === "reactErrorBoundary") {
        return isLegacyActive ? "hybrid" : "react";
    }

    const hasReactRegistrations = _safeHasAnyReactRegistrations();
    if (hasLegacyHandle) {
        return hasReactRegistrations ? "hybrid" : "legacy";
    }
    return hasReactRegistrations ? "" : "legacy";
}

function _resolveReportedUserId(): number | null {
    try {
        const auth = AppSessions_AuthUserStore.getSnapshot().auth;
        if (
            auth.isLoggedIn
            && (typeof auth.userId === "number")
            && Number.isSafeInteger(auth.userId)
            && (auth.userId > 0)
        ) {
            return auth.userId;
        }
        return null;
    } catch {
        return null;
    }
}

function _resolveLanguage(): string {
    try {
        const languageType = AppSessions_LangStore.getSnapshot().languageType;
        if (languageType === Lang_Constants.LanguageType.Chinese) {
            return "zh";
        }
        if (languageType === Lang_Constants.LanguageType.English) {
            return "en";
        }
        if (languageType === Lang_Constants.LanguageType.Spanish) {
            return "es";
        }
        return _sanitizeString(String(languageType ?? ""), MAX_LANGUAGE_LEN, false);
    } catch {
        return "";
    }
}

function _resolveIsApk(): boolean {
    try {
        return Helpers_AppEnv.getApkBridge() != null;
    } catch {
        return false;
    }
}

function _resolveUserAgent(): string {
    try {
        if (_runtimeAdapter?.getUserAgent !== undefined) {
            return _sanitizeString(_runtimeAdapter.getUserAgent(), MAX_USER_AGENT_LEN, false);
        }
        if ((typeof navigator !== "undefined") && (typeof navigator.userAgent === "string")) {
            return _sanitizeString(navigator.userAgent, MAX_USER_AGENT_LEN, false);
        }
        return "";
    } catch {
        return "";
    }
}

function _safeReadString(reader: () => string, maxLength: number): string {
    try {
        const raw = reader();
        return _sanitizeString(typeof raw === "string" ? raw : "", maxLength, false);
    } catch {
        return "";
    }
}

function _getNow(): number {
    try {
        if (_runtimeAdapter?.now !== undefined) {
            const value = _runtimeAdapter.now();
            if (Number.isFinite(value)) {
                return value;
            }
        }
    } catch {
        // Fall through to Date.now().
    }
    return Date.now();
}

function _extractWindowErrorFields(rawMessage: string, err?: unknown): ExtractedErrorFields {
    const fallbackMessage = (typeof rawMessage === "string") && (rawMessage.trim().length > 0)
        ? rawMessage
        : DEFAULT_ERROR_MESSAGE;

    if (err === undefined || err === null) {
        return {
            name      : "Error",
            message   : fallbackMessage,
            stack     : "",
            errorCode : null,
        };
    }

    const extracted = _extractFromUnknown(err);
    return {
        name      : extracted.name,
        message   : _pickMessage(fallbackMessage, extracted.message),
        stack     : extracted.stack,
        errorCode : extracted.errorCode,
    };
}

function _extractUnhandledRejectionFields(reason: unknown): ExtractedErrorFields {
    if (reason instanceof Error) {
        return _extractFromErrorObject(reason);
    }

    if ((typeof reason === "object") && (reason !== null)) {
        const candidate = reason as Partial<AuxiliaryTypes_AuxiliaryTypes.CustomError>;
        const errorCode = _normalizeErrorCode(candidate.errorCode);
        if ((typeof candidate.message === "string") && (candidate.message.trim().length > 0)) {
            return {
                name      : typeof candidate.name === "string" ? candidate.name : "UnhandledRejection",
                message   : candidate.message,
                stack     : typeof candidate.stack === "string" ? candidate.stack : "",
                errorCode : errorCode,
            };
        }
        return {
            name      : "UnhandledRejection",
            message   : `Unhandled rejection: ${_safeStringifyObject(reason)}`,
            stack     : typeof candidate.stack === "string" ? candidate.stack : "",
            errorCode : errorCode,
        };
    }

    return {
        name      : "UnhandledRejection",
        message   : `Unhandled rejection: ${String(reason)}`,
        stack     : "",
        errorCode : null,
    };
}

function _extractFromUnknown(value: unknown): ExtractedErrorFields {
    if (value instanceof Error) {
        return _extractFromErrorObject(value);
    }

    if ((typeof value === "object") && (value !== null)) {
        const candidate = value as Partial<AuxiliaryTypes_AuxiliaryTypes.CustomError>;
        const name      = (typeof candidate.name === "string") && (candidate.name.trim().length > 0)
            ? candidate.name
            : "Error";
        const stack     = typeof candidate.stack === "string" ? candidate.stack : "";
        const errorCode = _normalizeErrorCode(candidate.errorCode);
        const message   = (typeof candidate.message === "string") && (candidate.message.trim().length > 0)
            ? candidate.message
            : _safeStringifyObject(value);
        return {
            name      : name,
            message   : message,
            stack     : stack,
            errorCode : errorCode,
        };
    }

    if (typeof value === "string") {
        return {
            name      : "Error",
            message   : value.trim().length > 0 ? value : DEFAULT_ERROR_MESSAGE,
            stack     : "",
            errorCode : null,
        };
    }

    return {
        name      : "Error",
        message   : String(value),
        stack     : "",
        errorCode : null,
    };
}

function _extractFromErrorObject(error: Error): ExtractedErrorFields {
    const customError = error as AuxiliaryTypes_AuxiliaryTypes.CustomError;
    const name        = (typeof error.name === "string") && (error.name.trim().length > 0)
        ? error.name
        : "Error";
    const message     = (typeof error.message === "string") && (error.message.trim().length > 0)
        ? error.message
        : name;
    return {
        name      : name,
        message   : message,
        stack     : typeof error.stack === "string" ? error.stack : "",
        errorCode : _normalizeErrorCode(customError.errorCode),
    };
}

function _safeStringifyObject(value: object): string {
    try {
        return JSON.stringify(value) ?? Object.prototype.toString.call(value);
    } catch {
        return Object.prototype.toString.call(value);
    }
}

function _pickMessage(preferred: string | undefined, fallback: string): string {
    if ((typeof preferred === "string") && (preferred.trim().length > 0)) {
        return preferred;
    }
    if ((typeof fallback === "string") && (fallback.trim().length > 0)) {
        return fallback;
    }
    return DEFAULT_ERROR_MESSAGE;
}

function _normalizeErrorCode(value: unknown): number | string | null {
    if (typeof value === "number") {
        if (Number.isFinite(value) && Number.isSafeInteger(value)) {
            return value;
        }
        return null;
    }

    if (typeof value === "string") {
        const sanitized = _sanitizeString(value, MAX_ERROR_CODE_LEN, false).trim();
        return sanitized.length > 0 ? sanitized : null;
    }

    return null;
}

function _sanitizeString(raw: string, maxLength: number, allowNewlines: boolean): string {
    if ((typeof raw !== "string") || (raw.length === 0) || (maxLength <= 0)) {
        return "";
    }

    let result = "";
    for (let i = 0; i < raw.length; ++i) {
        const code = raw.charCodeAt(i);
        if (code === 0x0D) {
            if (((i + 1) < raw.length) && (raw.charCodeAt(i + 1) === 0x0A)) {
                ++i;
            }
            result += allowNewlines ? "\n" : " ";
            continue;
        }
        if (code === 0x0A) {
            result += allowNewlines ? "\n" : " ";
            continue;
        }
        if (code === 0x09) {
            result += allowNewlines ? "\t" : " ";
            continue;
        }
        if ((code < 0x20) || (code === 0x7F)) {
            continue;
        }
        if ((code >= 0xD800) && (code <= 0xDBFF)) {
            if ((i + 1) < raw.length) {
                const nextCode = raw.charCodeAt(i + 1);
                if ((nextCode >= 0xDC00) && (nextCode <= 0xDFFF)) {
                    result += raw[i] + raw[i + 1];
                    ++i;
                }
            }
            continue;
        }
        if ((code >= 0xDC00) && (code <= 0xDFFF)) {
            continue;
        }
        result += raw[i];
    }

    return _truncateUtf16Safe(result, maxLength);
}

function _truncateUtf16Safe(value: string, maxLength: number): string {
    if (value.length <= maxLength) {
        return value;
    }

    let end = maxLength;
    if (end > 0) {
        const lastCode = value.charCodeAt(end - 1);
        if ((lastCode >= 0xD800) && (lastCode <= 0xDBFF)) {
            --end;
        }
    }
    return value.slice(0, end);
}

function _computeSignature(kind: ClientErrorKind, name: string, message: string, stack: string): string {
    const normalizedMessage = _normalizeForSignature(message);
    const firstStackLine    = _normalizeForSignature(_resolveFirstStackLine(stack));
    const canonical         = `${kind}|${name}|${normalizedMessage}|${firstStackLine}`;
    return _truncateUtf16Safe(canonical, MAX_SIGNATURE_LEN);
}

function _resolveFirstStackLine(stack: string): string {
    if (stack.trim().length === 0) {
        return "";
    }

    let firstNonEmpty: string | null = null;
    for (const rawLine of stack.split("\n")) {
        const line = rawLine.trim();
        if (line.length === 0) {
            continue;
        }
        if (firstNonEmpty === null) {
            firstNonEmpty = line;
        }
        const lowerLine = line.toLowerCase();
        if (
            line.startsWith("at ")
            || line.includes("@")
            || lowerLine.includes(".js")
            || lowerLine.includes(".ts")
        ) {
            return line;
        }
    }
    return firstNonEmpty ?? "";
}

function _normalizeForSignature(input: string): string {
    if (input.trim().length === 0) {
        return "";
    }
    const withoutQuery = input.replace(URL_QUERY_HASH_REGEX, "$1");
    const withoutLine  = withoutQuery.replace(LINE_COL_SUFFIX_REGEX, "");
    const withoutHex   = withoutLine.replace(HEX_ADDRESS_REGEX, "<hex>");
    const collapsed    = withoutHex.replace(MULTI_WHITESPACE_REGEX, " ").trim();
    return _truncateUtf16Safe(collapsed, MAX_SIGNATURE_LEN);
}

function _getUtf8ByteLength(text: string): number {
    if (_textEncoder === undefined) {
        _textEncoder = typeof TextEncoder === "function" ? new TextEncoder() : null;
    }
    if (_textEncoder !== null) {
        return _textEncoder.encode(text).length;
    }

    let bytes = 0;
    for (let i = 0; i < text.length; ++i) {
        const code = text.charCodeAt(i);
        if (code < 0x80) {
            bytes += 1;
        } else if (code < 0x800) {
            bytes += 2;
        } else if ((code >= 0xD800) && (code <= 0xDBFF)) {
            if ((i + 1) < text.length) {
                const nextCode = text.charCodeAt(i + 1);
                if ((nextCode >= 0xDC00) && (nextCode <= 0xDFFF)) {
                    bytes += 4;
                    ++i;
                    continue;
                }
            }
            bytes += 3;
        } else {
            bytes += 3;
        }
    }
    return bytes;
}
