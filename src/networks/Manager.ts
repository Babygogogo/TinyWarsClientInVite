import {
    AppSessions_NetworkStore,
    GameVersions_Utils,
    Helpers_AppEnv,
    Helpers_Misc,
    Lang_Utils,
    Logger,
    Networks_MessageCodes,
    Networks_WebsocketConnection,
    Notifications_Dispatcher,
    Utils_ClientErrorCode,
    Utils_ServerErrorCode,
} from "../internal.ts";
import {
    MessageContainer,
} from "../proto/schema/CommonProto/NetMessage/MessageContainer.ts";

////////////////////////////////////////////////////////////////////////////////
// Constants.
////////////////////////////////////////////////////////////////////////////////
const RECONNECT_INITIAL_DELAY_MS  = 1000;
const RECONNECT_MAX_DELAY_MS      = 8000;
const RECONNECT_MIN_DELAY_MS      = 100;
const RECONNECT_JITTER_FACTOR     = 0.15;
const DEFAULT_RPC_TIMEOUT_MS      = 15_000;
const DEV_WS_URL_REGEX            = /^wss?:\/\/\S+$/i;
const DEV_WS_RELATIVE_PATH_REGEX  = /^\/(?!\/)\S*$/;

let _reconnectRandomForTest: (() => number) | null = null;

export function setReconnectRandomForTest(randomFn: (() => number) | null): void {
    _reconnectRandomForTest = randomFn;
}

function _computeReconnectDelayMs(attemptCount: number): number {
    const baseMs    = Math.min(RECONNECT_MAX_DELAY_MS, RECONNECT_INITIAL_DELAY_MS * (2 ** attemptCount));
    const rawRandom = _reconnectRandomForTest != null ? _reconnectRandomForTest() : Math.random();
    const safeRand  = Number.isFinite(rawRandom)
        ? Math.min(1, Math.max(0, rawRandom))
        : 0.5;
    const jitter    = (1 - RECONNECT_JITTER_FACTOR) + safeRand * (RECONNECT_JITTER_FACTOR * 2);
    return Math.max(RECONNECT_MIN_DELAY_MS, Math.round(baseMs * jitter));
}

export interface DevServerUrlOverrideForTest {
    readonly isViteDev?    : boolean;
    readonly url?          : string | null;
    readonly pageLocation? : {
        readonly protocol? : string;
        readonly host?     : string;
    } | null;
}

let _devServerUrlOverrideForTest: DevServerUrlOverrideForTest | null = null;

export function setDevServerUrlOverrideForTest(override: DevServerUrlOverrideForTest | null): void {
    _devServerUrlOverrideForTest = override === null ? null : { ...override };
}

function _resolveDevServerUrlOverride(): string | null {
    const env = (import.meta as { readonly env?: { readonly DEV?: unknown; readonly VITE_DEV_SERVER_URL?: unknown } }).env;
    const isViteDev = (_devServerUrlOverrideForTest !== null) && (_devServerUrlOverrideForTest.isViteDev !== undefined)
        ? _devServerUrlOverrideForTest.isViteDev
        : (env?.DEV === true);
    if ((!isViteDev) || (!Helpers_AppEnv.isDevelopClient())) {
        return null;
    }

    const rawUrl = (_devServerUrlOverrideForTest !== null) && (_devServerUrlOverrideForTest.url !== undefined)
        ? _devServerUrlOverrideForTest.url
        : env?.VITE_DEV_SERVER_URL;
    if (typeof rawUrl !== "string") {
        return null;
    }
    const trimmed = rawUrl.trim();
    if (DEV_WS_URL_REGEX.test(trimmed)) {
        return trimmed;
    }
    if (DEV_WS_RELATIVE_PATH_REGEX.test(trimmed)) {
        const loc = (_devServerUrlOverrideForTest !== null) && (_devServerUrlOverrideForTest.pageLocation !== undefined)
            ? _devServerUrlOverrideForTest.pageLocation
            : (typeof window !== "undefined" ? window.location : null);
        const host = typeof loc?.host === "string" ? loc.host.trim() : "";
        if (host.length === 0) {
            return null;
        }
        let wsProtocol: string;
        if (loc?.protocol === "https:") {
            wsProtocol = "wss:";
        } else if (loc?.protocol === "http:") {
            wsProtocol = "ws:";
        } else {
            return null;
        }
        return `${wsProtocol}//${host}${trimmed}`;
    }
    return null;
}

// 此函数严格来说不应该放在这里，但目前放在这里比较方便
export function checkAndOverrideGameVersion(): void {
    if (Helpers_AppEnv.isDevelopClient()) {
        // Helpers_AppEnv.setEnvForTest({ gameVersion : GameVersions_Constants.TypeName.Test });
    }
}
function getFullUrl(): string {
    return _resolveDevServerUrlOverride() ?? GameVersions_Utils.getCurrentGameEssentialConfig()?.serverUrl;
}
export function getServerUrl(): string {
    return getFullUrl();
}

////////////////////////////////////////////////////////////////////////////////
// Type definitions.
////////////////////////////////////////////////////////////////////////////////
export type NetworkFeedbackHandler = {
    onSendWhileDisconnected? : () => void;
    onConnected?             : () => void;
    onReconnecting?          : () => void;
    onServerError?           : (errorCode: Utils_ServerErrorCode.ServerErrorCode) => void;
};

export type RpcFailureReason =
    | "serverError"
    | "notConnected"
    | "disconnected"
    | "timeout"
    | "protocolError"
    | "aborted";

export type RpcErrorCategory =
    | "aborted"
    | "networkTransient"
    | "rateLimited"
    | "authRequired"
    | "guestPrivilege"
    | "serverRejected"
    | "protocolError";

export type ClassifiedRpcFailure = Readonly<{
    category             : RpcErrorCategory;
    reason               : RpcFailureReason;
    errorCode            : Utils_ServerErrorCode.ServerErrorCode | null;
    isRetryable          : boolean;
    shouldIgnoreSilently : boolean;
    localizedMessage     : string;
}>;

export type RpcFailureInput =
    | { readonly ok?: false; readonly reason: "serverError"; readonly errorCode?: Utils_ServerErrorCode.ServerErrorCode | null }
    | { readonly ok?: false; readonly reason: Exclude<RpcFailureReason, "serverError">; readonly errorCode?: undefined };

function _safeGetLocalizedErrorText(errorCode: Utils_ServerErrorCode.ServerErrorCode): string {
    try {
        return Lang_Utils.getErrorText(errorCode);
    } catch {
        return "";
    }
}

export function classifyRpcFailure(failure: RpcFailureInput): ClassifiedRpcFailure {
    if (failure.reason === "aborted") {
        return Object.freeze({
            category             : "aborted",
            reason               : "aborted",
            errorCode            : null,
            isRetryable          : false,
            shouldIgnoreSilently : true,
            localizedMessage     : "",
        });
    }

    if (
        (failure.reason === "notConnected")
        || (failure.reason === "disconnected")
        || (failure.reason === "timeout")
    ) {
        return Object.freeze({
            category             : "networkTransient",
            reason               : failure.reason,
            errorCode            : null,
            isRetryable          : true,
            shouldIgnoreSilently : false,
            localizedMessage     : "",
        });
    }

    if (failure.reason === "protocolError") {
        return Object.freeze({
            category             : "protocolError",
            reason               : "protocolError",
            errorCode            : null,
            isRetryable          : false,
            shouldIgnoreSilently : false,
            localizedMessage     : "",
        });
    }

    const errorCode = failure.errorCode ?? null;
    const localizedMessage = errorCode !== null ? _safeGetLocalizedErrorText(errorCode) : "";
    switch (errorCode) {
        case Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0000:
        case Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0001:
        case Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0002:
        case Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0003:
        case Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0004:
        case Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0005:
        case Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0006:
        case Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0007:
        case Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0008:
        case Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0009:
            return Object.freeze({
                category             : "rateLimited",
                reason               : "serverError",
                errorCode            : errorCode,
                isRetryable          : true,
                shouldIgnoreSilently : false,
                localizedMessage     : localizedMessage,
            });

        case Utils_ServerErrorCode.ServerErrorCode.Common_UserNotLoggedIn_0000:
        case Utils_ServerErrorCode.ServerErrorCode.Common_UserNotLoggedIn_0001:
        case Utils_ServerErrorCode.ServerErrorCode.Common_UserNotLoggedIn_0002:
        case Utils_ServerErrorCode.ServerErrorCode.Common_UserNotLoggedIn_0003:
        case Utils_ServerErrorCode.ServerErrorCode.Common_UserNotLoggedIn_0004:
        case Utils_ServerErrorCode.ServerErrorCode.Common_UserNotLoggedIn_0005:
        case Utils_ServerErrorCode.ServerErrorCode.Common_UserNotLoggedIn_0006:
        case Utils_ServerErrorCode.ServerErrorCode.Common_UserNotLoggedIn_0007:
        case Utils_ServerErrorCode.ServerErrorCode.Common_UserNotLoggedIn_0008:
        case Utils_ServerErrorCode.ServerErrorCode.Common_UserNotLoggedIn_0009:
        case Utils_ServerErrorCode.ServerErrorCode.ExeUserLoginBySessionToken_0000:
        case Utils_ServerErrorCode.ServerErrorCode.ExeUserLoginBySessionToken_0002:
        case Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserLoginBySessionToken_0000:
        case Utils_ServerErrorCode.ServerErrorCode.ExeUserSilentLogin_0001:
        case Utils_ServerErrorCode.ServerErrorCode.ExeUserSilentLogin_0002:
        case Utils_ServerErrorCode.ServerErrorCode.ExeUserSilentLogin_0003:
        case Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserSilentLogin_0000:
        case Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserLogin_0001:
            return Object.freeze({
                category             : "authRequired",
                reason               : "serverError",
                errorCode            : errorCode,
                isRetryable          : false,
                shouldIgnoreSilently : false,
                localizedMessage     : localizedMessage,
            });

        case Utils_ServerErrorCode.ServerErrorCode.UserGuestPrivilege_0000:
        case Utils_ServerErrorCode.ServerErrorCode.UserGuestPrivilege_0001:
        case Utils_ServerErrorCode.ServerErrorCode.UserGuestPrivilege_0002:
        case Utils_ServerErrorCode.ServerErrorCode.UserGuestPrivilege_0003:
        case Utils_ServerErrorCode.ServerErrorCode.UserGuestPrivilege_0004:
        case Utils_ServerErrorCode.ServerErrorCode.UserGuestPrivilege_0005:
        case Utils_ServerErrorCode.ServerErrorCode.UserGuestPrivilege_0006:
        case Utils_ServerErrorCode.ServerErrorCode.UserGuestPrivilege_0007:
        case Utils_ServerErrorCode.ServerErrorCode.UserGuestPrivilege_0008:
        case Utils_ServerErrorCode.ServerErrorCode.UserGuestPrivilege_0009:
            return Object.freeze({
                category             : "guestPrivilege",
                reason               : "serverError",
                errorCode            : errorCode,
                isRetryable          : false,
                shouldIgnoreSilently : false,
                localizedMessage     : localizedMessage,
            });

        default:
            return Object.freeze({
                category             : "serverRejected",
                reason               : "serverError",
                errorCode            : errorCode,
                isRetryable          : false,
                shouldIgnoreSilently : false,
                localizedMessage     : localizedMessage,
            });
    }
}

export type RpcResult<T> =
    | { readonly ok: true; readonly data: T }
    | { readonly ok: false; readonly reason: "serverError"; readonly errorCode: Utils_ServerErrorCode.ServerErrorCode; readonly data?: T }
    | { readonly ok: false; readonly reason: Exclude<RpcFailureReason, "serverError">; readonly errorCode?: undefined; readonly data?: undefined };

export type RpcRequestOptions = {
    readonly timeoutMs?        : number;
    readonly silentErrorToast? : boolean;
    readonly signal?           : AbortSignal;
};

export function mergeRpcRequestOptions(
    defaults  : RpcRequestOptions,
    overrides?: RpcRequestOptions,
): RpcRequestOptions {
    if (overrides == null) {
        return defaults;
    }
    return {
        timeoutMs        : overrides.timeoutMs !== undefined ? overrides.timeoutMs : defaults.timeoutMs,
        silentErrorToast : overrides.silentErrorToast !== undefined ? overrides.silentErrorToast : defaults.silentErrorToast,
        signal           : overrides.signal !== undefined ? overrides.signal : defaults.signal,
    };
}

type NetMessageData = NonNullable<ReturnType<MessageContainer["getMessageData"]>>;
type RequestableNetMessageData = Extract<NetMessageData, { getC(): unknown }>;

export type RequestMapping = {
    [M in RequestableNetMessageData as ReturnType<M["getSchemaName"]>]:
        NonNullable<ReturnType<M["getC"]>>;
};

export type ResponseMapping = {
    [M in NetMessageData as ReturnType<M["getSchemaName"]>]:
        NonNullable<ReturnType<M["getS"]>>;
};

export type MsgListener<K extends keyof ResponseMapping = keyof ResponseMapping> = {
    [P in K]: {
        msgCode     : (typeof Networks_MessageCodes.MessageCodes)[P];
        callback    : (data: ResponseMapping[P]) => void | Promise<void>;
        thisObject? : unknown;
    };
}[K];

export class RpcError extends Error {
    public readonly reason    : RpcFailureReason;
    public readonly errorCode : Utils_ServerErrorCode.ServerErrorCode | undefined;

    public constructor(reason: RpcFailureReason, errorCode?: Utils_ServerErrorCode.ServerErrorCode) {
        super(errorCode != null ? `RPC failed: ${reason} (${errorCode})` : `RPC failed: ${reason}`);
        this.name      = "RpcError";
        this.reason    = reason;
        this.errorCode = errorCode;
    }
}

export function unwrapRpc<T>(result: RpcResult<T>): T {
    if (result.ok) {
        return result.data;
    }
    throw new RpcError(result.reason, result.errorCode);
}

export function mapRpcResult<T, U>(
    result : RpcResult<T>,
    map    : (data: T) => U,
): RpcResult<U> {
    if (result.ok) {
        return { ok : true, data : map(result.data) };
    }
    if (result.reason === "serverError") {
        return { ok : false, reason : "serverError", errorCode : result.errorCode };
    }
    return result;
}

type InternalMsgCallback = (data: unknown) => unknown;

type PendingRpcEntry = {
    readonly expectedMsgName  : string;
    readonly silentErrorToast : boolean;
    timeoutId                 : ReturnType<typeof setTimeout> | null;
    cleanupAbortListener      : (() => void) | null;
    settled                   : boolean;
    readonly resolve          : (result: RpcResult<unknown>) => void;
};

function getResponseErrorCode(sData: unknown): Utils_ServerErrorCode.ServerErrorCode | null {
    if ((typeof sData === "object") && (sData !== null) && ("getErrorCode" in sData)) {
        const getter = (sData as { getErrorCode?: unknown }).getErrorCode;
        if (typeof getter === "function") {
            const code = (getter as () => number | null | undefined).call(sData);
            return code ? (code as Utils_ServerErrorCode.ServerErrorCode) : null;
        }
    }
    return null;
}

type MsgListenerEntry = {
    callback   : InternalMsgCallback;
    thisObject : unknown;
};

class NetMessageDispatcher {
    private readonly _listenersMap = new Map<string, MsgListenerEntry[]>();

    public addListener(msgName: string, callback: InternalMsgCallback, thisObject?: unknown): void {
        const normalizedThis = thisObject ?? undefined;
        let list             = this._listenersMap.get(msgName);
        if (list == null) {
            list = [];
            this._listenersMap.set(msgName, list);
        }

        for (const entry of list) {
            if ((entry.callback === callback) && ((entry.thisObject ?? undefined) === normalizedThis)) {
                return;
            }
        }

        list.push({
            callback   : callback,
            thisObject : thisObject,
        });
    }

    public removeListener(msgName: string, callback: InternalMsgCallback, thisObject?: unknown): void {
        const list = this._listenersMap.get(msgName);
        if (list == null) {
            return;
        }

        const normalizedThis = thisObject ?? undefined;
        for (let i = 0; i < list.length; ++i) {
            const entry = list[i];
            if ((entry.callback === callback) && ((entry.thisObject ?? undefined) === normalizedThis)) {
                list.splice(i, 1);
                break;
            }
        }

        if (list.length === 0) {
            this._listenersMap.delete(msgName);
        }
    }

    public dispatchWithContainer(container: MessageContainer): void {
        const msgData = container.getMessageData();
        if (msgData == null) {
            throw Helpers_Misc.newError(`Empty messageData?!`, Utils_ClientErrorCode.ClientErrorCode.NetManager_NetMessageDispatcher_DispatchWithContainer_00);
        }

        const sData     = msgData.getS();
        const errorCode = getResponseErrorCode(sData);
        if (errorCode) {
            if (errorCode === Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0001) {
                // Logger.warn(`Request too frequent: ${errorCode}`);
            } else {
                _feedbackHandler?.onServerError?.(errorCode);
            }
        }

        const msgName = msgData.getSchemaName();
        if (sData == null) {
            Logger.warn(`NetMessageDispatcher.dispatchWithContainer() empty sData for ${msgName}.`);
            return;
        }

        const list = this._listenersMap.get(msgName);
        if ((list == null) || (list.length === 0)) {
            return;
        }

        for (const entry of list.slice()) {
            try {
                const result = entry.callback.call(entry.thisObject, sData);
                if ((result != null) && (typeof (result as PromiseLike<unknown>).then === "function")) {
                    Promise.resolve(result).catch(error => {
                        Logger.error(`[NetMessageDispatcher] Async listener error for ${msgName}:`, error);
                    });
                }
            } catch (error) {
                Logger.error(`[NetMessageDispatcher] Listener error for ${msgName}:`, error);
            }
        }
    }
}

////////////////////////////////////////////////////////////////////////////////
// Local variables.
////////////////////////////////////////////////////////////////////////////////
let _webSocketConnection    : Networks_WebsocketConnection.WebsocketConnection | null = null;
let _canAutoReconnect       = true;
let _reconnectAttemptCount  = 0;
let _reconnectTimeoutId     : ReturnType<typeof setTimeout> | null = null;
let _feedbackHandler        : NetworkFeedbackHandler | null = null;
let _nextRequestId          = 1;

const _pendingRpcMap = new Map<number, PendingRpcEntry>();
const pushDispatcher = new NetMessageDispatcher();

////////////////////////////////////////////////////////////////////////////////
// Internal helpers.
////////////////////////////////////////////////////////////////////////////////
function _allocateRequestId(): number {
    const id = _nextRequestId;
    _nextRequestId = (id === 0xFFFFFFFF) ? 1 : (id + 1);
    return id;
}

function _notifyServerErrorIfNeeded(errorCode: Utils_ServerErrorCode.ServerErrorCode, silentErrorToast: boolean): void {
    if ((!silentErrorToast) && (errorCode !== Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0001)) {
        _feedbackHandler?.onServerError?.(errorCode);
    }
}

function _isSignalAborted(signal: AbortSignal | undefined): boolean {
    return signal?.aborted === true;
}

function _cleanupPendingRpcEntry(entry: PendingRpcEntry): void {
    if (entry.timeoutId != null) {
        globalThis.clearTimeout(entry.timeoutId);
        entry.timeoutId = null;
    }
    const cleanupAbortListener = entry.cleanupAbortListener;
    if (cleanupAbortListener != null) {
        entry.cleanupAbortListener = null;
        cleanupAbortListener();
    }
}

function _finalizePendingRpcEntry(requestId: number, entry: PendingRpcEntry, result: RpcResult<unknown>): void {
    if (_pendingRpcMap.get(requestId) === entry) {
        _pendingRpcMap.delete(requestId);
    }
    _cleanupPendingRpcEntry(entry);
    if (!entry.settled) {
        entry.settled = true;
        entry.resolve(result);
    }
}

function _settleAllPendingRpc(reason: "disconnected"): void {
    if (_pendingRpcMap.size === 0) {
        return;
    }

    const pendingEntries = Array.from(_pendingRpcMap.values());
    _pendingRpcMap.clear();
    for (const entry of pendingEntries) {
        _cleanupPendingRpcEntry(entry);
    }
    for (const entry of pendingEntries) {
        if (!entry.settled) {
            entry.settled = true;
            entry.resolve({
                ok     : false,
                reason : reason,
            });
        }
    }
}

function _handleRpcResponse(requestId: number, container: MessageContainer): void {
    const entry = _pendingRpcMap.get(requestId);
    if (entry == null) {
        Logger.warn(`[NetManager] Ignoring unknown or late RPC response for requestId=${requestId}.`);
        return;
    }

    _pendingRpcMap.delete(requestId);
    _cleanupPendingRpcEntry(entry);

    const msgData = container.getMessageData();
    if (msgData == null) {
        Logger.warn(`[NetManager] Empty messageData in RPC response for requestId=${requestId}.`);
        _finalizePendingRpcEntry(requestId, entry, { ok : false, reason : "protocolError" });
        return;
    }

    const msgName = msgData.getSchemaName();
    const sData   = msgData.getS();
    if (msgName === "MsgCommonError") {
        const errorCode = getResponseErrorCode(sData);
        if (!errorCode) {
            Logger.warn(`[NetManager] MsgCommonError without errorCode for requestId=${requestId}.`);
            _finalizePendingRpcEntry(requestId, entry, { ok : false, reason : "protocolError" });
            return;
        }
        _notifyServerErrorIfNeeded(errorCode, entry.silentErrorToast);
        _finalizePendingRpcEntry(requestId, entry, {
            ok        : false,
            reason    : "serverError",
            errorCode : errorCode,
        });
        return;
    }

    if ((msgName !== entry.expectedMsgName) || (sData == null)) {
        Logger.warn(`[NetManager] Protocol mismatch for requestId=${requestId}: expected ${entry.expectedMsgName}, got ${msgName} (sData=${sData != null}).`);
        _finalizePendingRpcEntry(requestId, entry, { ok : false, reason : "protocolError" });
        return;
    }

    const errorCode = getResponseErrorCode(sData);
    if (errorCode) {
        _notifyServerErrorIfNeeded(errorCode, entry.silentErrorToast);
        _finalizePendingRpcEntry(requestId, entry, {
            ok        : false,
            reason    : "serverError",
            errorCode : errorCode,
            data      : sData,
        });
        return;
    }

    _finalizePendingRpcEntry(requestId, entry, {
        ok   : true,
        data : sData,
    });
}

////////////////////////////////////////////////////////////////////////////////
// Exports.
////////////////////////////////////////////////////////////////////////////////
export function setFeedbackHandler(handler: NetworkFeedbackHandler | null): void {
    _feedbackHandler = handler;
}

export function init(): void {
    _reconnectAttemptCount = 0;
    resetConnection();
}

export function isConnected(): boolean {
    return _webSocketConnection?.isConnected === true;
}

export function manualReconnect(): boolean {
    if (_webSocketConnection?.isConnected === true) {
        return false;
    }

    _clearReconnectTimer();
    _reconnectAttemptCount = 0;
    setCanAutoReconnect(true);
    destroyConnection();
    initConnection();
    return true;
}

export function setNextRequestIdForTest(nextId: number): void {
    if ((!Number.isInteger(nextId)) || (nextId < 1) || (nextId > 0xFFFFFFFF)) {
        throw new RangeError(`nextId must be an integer in [1, 0xFFFFFFFF], got ${nextId}`);
    }
    _nextRequestId = nextId;
}

export function request<K extends keyof RequestMapping>(
    msgName  : K,
    buildC   : RequestMapping[K] | ((c: RequestMapping[K]) => void),
    options? : RpcRequestOptions,
): Promise<RpcResult<ResponseMapping[K]>> {
    const signal = options?.signal;
    if (_isSignalAborted(signal)) {
        return Promise.resolve({
            ok     : false,
            reason : "aborted",
        });
    }

    const connection = _webSocketConnection;
    if ((!connection) || (!connection.isConnected)) {
        _feedbackHandler?.onSendWhileDisconnected?.();
        return Promise.resolve({
            ok     : false,
            reason : "notConnected",
        });
    }

    const container = new MessageContainer();
    const creator = (container as unknown as Record<string, unknown>)[`createIfNotExists${msgName}`];
    if (typeof creator !== "function") {
        Logger.error(`[NetManager] Missing container builder for ${msgName}.`);
        return Promise.resolve({
            ok     : false,
            reason : "protocolError",
        });
    }

    let msg: { createIfNotExistsC(): unknown; setC(value: unknown): void; toJson?(): unknown };
    let encodedData: Uint8Array;
    try {
        msg = (creator as () => { createIfNotExistsC(): unknown; setC(value: unknown): void; toJson?(): unknown }).call(container);
        if (typeof buildC === "function") {
            buildC(msg.createIfNotExistsC() as RequestMapping[K]);
        } else {
            msg.setC(buildC);
        }
        encodedData = container.encode();
    } catch (error) {
        Logger.error(`[NetManager] Failed to build or encode RPC request ${msgName}:`, error);
        return Promise.resolve({
            ok     : false,
            reason : "protocolError",
        });
    }

    if (_isSignalAborted(signal)) {
        return Promise.resolve({
            ok     : false,
            reason : "aborted",
        });
    }

    const requestId        = _allocateRequestId();
    const timeoutMs        = options?.timeoutMs ?? DEFAULT_RPC_TIMEOUT_MS;
    const silentErrorToast = options?.silentErrorToast === true;

    return new Promise<RpcResult<ResponseMapping[K]>>(resolve => {
        const entry: PendingRpcEntry = {
            expectedMsgName      : msgName,
            silentErrorToast     : silentErrorToast,
            timeoutId            : null,
            cleanupAbortListener : null,
            settled              : false,
            resolve              : result => resolve(result as RpcResult<ResponseMapping[K]>),
        };
        entry.timeoutId = globalThis.setTimeout(() => {
            if (_pendingRpcMap.get(requestId) !== entry) {
                return;
            }
            _finalizePendingRpcEntry(requestId, entry, {
                ok     : false,
                reason : "timeout",
            });
        }, timeoutMs);
        if ((signal != null) && (typeof signal.addEventListener === "function")) {
            const onAbort = (): void => {
                if (_pendingRpcMap.get(requestId) !== entry) {
                    return;
                }
                _finalizePendingRpcEntry(requestId, entry, {
                    ok     : false,
                    reason : "aborted",
                });
            };
            entry.cleanupAbortListener = () => {
                if (typeof signal.removeEventListener === "function") {
                    signal.removeEventListener("abort", onAbort);
                }
            };
            signal.addEventListener("abort", onAbort, { once : true });
        }
        _pendingRpcMap.set(requestId, entry);

        if (Logger.isLogEnabled()) {
            Logger.log(
                "%cNetManager send: ",
                "background:#97FF4F;",
                `reqId=${requestId}`,
                msgName,
                ", length: ",
                encodedData.byteLength,
                "\n",
                msg.toJson?.(),
            );
        }

        try {
            connection.sendFrame(requestId, encodedData);
        } catch (error) {
            Logger.warn(`[NetManager] Failed to send RPC frame for ${msgName} (requestId=${requestId}):`, error);
            _finalizePendingRpcEntry(requestId, entry, {
                ok     : false,
                reason : "disconnected",
            });
        }
    });
}

export function addPushListeners(listeners: MsgListener[], thisObject?: unknown): () => void {
    const entries: Array<{
        msgName    : string;
        callback   : InternalMsgCallback;
        thisObject : unknown;
    }> = [];
    for (const one of listeners) {
        const msgName            = Networks_MessageCodes.MessageCodes[one.msgCode];
        const internalCallback   = one.callback as InternalMsgCallback;
        const resolvedThisObject = one.thisObject != null ? one.thisObject : thisObject;
        pushDispatcher.addListener(msgName, internalCallback, resolvedThisObject);
        entries.push({
            msgName    : msgName,
            callback   : internalCallback,
            thisObject : resolvedThisObject,
        });
    }
    return () => {
        for (const entry of entries) {
            pushDispatcher.removeListener(entry.msgName, entry.callback, entry.thisObject);
        }
    };
}

export function removePushListeners(listeners: MsgListener[], thisObject?: unknown): void {
    for (const one of listeners) {
        const resolvedThisObject = one.thisObject != null ? one.thisObject : thisObject;
        pushDispatcher.removeListener(Networks_MessageCodes.MessageCodes[one.msgCode], one.callback as InternalMsgCallback, resolvedThisObject);
    }
}

export function checkCanAutoReconnect(): boolean {
    return _canAutoReconnect;
}
function setCanAutoReconnect(can: boolean): void {
    _canAutoReconnect = can;
}

function resetConnection(): void {
    const wasOpened = _webSocketConnection?.hasOpened === true;
    destroyConnection();
    if (wasOpened) {
        setCanAutoReconnect(true);
        AppSessions_NetworkStore.updateState({
            status                : "reconnecting",
            isConnected           : false,
            canAutoReconnect      : true,
            reconnectAttemptCount : _reconnectAttemptCount,
            nextRetryDelayMs      : null,
        });
        Notifications_Dispatcher.dispatch("NetworkDisconnected");
    }
    initConnection();
}
function initConnection(): void {
    if (_webSocketConnection == null) {
        _nextRequestId = 1;
        const connection = new Networks_WebsocketConnection.WebsocketConnection({
            callbackOnConnectionOpened  : c => _onConnectionOpened(c),
            callbackOnConnectionClosed  : c => _onConnectionClosed(c),
            callbackOnConnectionErrored : c => _onConnectionErrored(c),
            callbackOnConnectionData    : (c, requestId, container) => _onConnectionData(c, requestId, container),
        });

        setCanAutoReconnect(true);
        const isReconnecting = (_reconnectAttemptCount > 0) || AppSessions_NetworkStore.getSnapshot().hasEverConnected;
        AppSessions_NetworkStore.updateState({
            status                : isReconnecting ? "reconnecting" : "connecting",
            isConnected           : false,
            canAutoReconnect      : true,
            reconnectAttemptCount : _reconnectAttemptCount,
            nextRetryDelayMs      : null,
        });
        _webSocketConnection = connection;
        connection.connect(getFullUrl());
    }
}
function destroyConnection(): void {
    _clearReconnectTimer();

    if (_webSocketConnection) {
        _webSocketConnection.destroy();
        _webSocketConnection = null;
    }

    _settleAllPendingRpc("disconnected");
}
function _clearReconnectTimer(): void {
    if (_reconnectTimeoutId != null) {
        globalThis.clearTimeout(_reconnectTimeoutId);
        _reconnectTimeoutId = null;
    }
}
function _scheduleReconnect(): void {
    if (!checkCanAutoReconnect()) {
        return;
    }

    _clearReconnectTimer();
    const delayMs = _computeReconnectDelayMs(_reconnectAttemptCount);
    ++_reconnectAttemptCount;

    AppSessions_NetworkStore.updateState({
        status                : "reconnecting",
        isConnected           : false,
        canAutoReconnect      : true,
        reconnectAttemptCount : _reconnectAttemptCount,
        nextRetryDelayMs      : delayMs,
    });

    _reconnectTimeoutId = globalThis.setTimeout(() => {
        _reconnectTimeoutId = null;
        if (checkCanAutoReconnect()) {
            initConnection();
        }
    }, delayMs);
}

function _onConnectionOpened(connection: Networks_WebsocketConnection.WebsocketConnection): void {
    if (connection === _webSocketConnection) {
        _reconnectAttemptCount = 0;
        _clearReconnectTimer();
        AppSessions_NetworkStore.updateState({
            status                 : "connected",
            isConnected            : true,
            reconnectAttemptCount  : 0,
            nextRetryDelayMs       : null,
            hasEverConnected       : true,
            disconnectReason       : "none",
            healthProbeStatus      : "idle",
            nextHealthProbeDelayMs : null,
        });
        _feedbackHandler?.onConnected?.();

        Notifications_Dispatcher.dispatch("NetworkConnected");
    }
}
function _onConnectionClosed(connection: Networks_WebsocketConnection.WebsocketConnection): void {
    if (connection === _webSocketConnection) {
        destroyConnection();

        if (!checkCanAutoReconnect()) {
            AppSessions_NetworkStore.updateState({
                status           : "disconnected",
                isConnected      : false,
                canAutoReconnect : false,
                nextRetryDelayMs : null,
            });
            Notifications_Dispatcher.dispatch("NetworkDisconnected");
            // FloatText.show(Lang.getText(Lang.Type.A0013));
        } else {
            _scheduleReconnect();
            Notifications_Dispatcher.dispatch("NetworkDisconnected");
            _feedbackHandler?.onReconnecting?.();
        }
    }
}
function _onConnectionErrored(connection: Networks_WebsocketConnection.WebsocketConnection): void {
    if (connection === _webSocketConnection) {
        const wasOpened = connection.hasOpened;
        destroyConnection();

        if (!checkCanAutoReconnect()) {
            AppSessions_NetworkStore.updateState({
                status           : "disconnected",
                isConnected      : false,
                canAutoReconnect : false,
                nextRetryDelayMs : null,
            });
            if (wasOpened) {
                Notifications_Dispatcher.dispatch("NetworkDisconnected");
            }
        } else {
            _scheduleReconnect();
            if (wasOpened) {
                Notifications_Dispatcher.dispatch("NetworkDisconnected");
                _feedbackHandler?.onReconnecting?.();
            }
        }
    }
}
function _onConnectionData(
    connection : Networks_WebsocketConnection.WebsocketConnection,
    requestId  : number,
    container  : MessageContainer,
): void {
    if (connection !== _webSocketConnection) {
        return;
    }

    if (requestId > 0) {
        _handleRpcResponse(requestId, container);
        return;
    }

    if (container.getMsgCommonServerDisconnect()) {
        setCanAutoReconnect(false);
        _clearReconnectTimer();
        AppSessions_NetworkStore.updateState({
            canAutoReconnect : false,
            nextRetryDelayMs : null,
            disconnectReason : "serverMaintenance",
        });
    }

    pushDispatcher.dispatchWithContainer(container);
}
