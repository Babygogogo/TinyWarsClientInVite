import {
    AppSessions_NetworkStore,
    GameVersions_Utils,
    Helpers_Misc,
    Logger,
    Networks_MessageCodes,
    Networks_WebsocketConnection,
    Notifications_Dispatcher,
    Utils_ClientErrorCode,
    Utils_ServerErrorCode,
} from "../internal.ts";
import {
    type MessageContainerJson,
    MessageContainer,
} from "../proto/schema/CommonProto/NetMessage/MessageContainer.ts";
import { MsgMpwCommonHandleBoot } from "../proto/schema/CommonProto/NetMessage/MsgMpwCommonHandleBoot.ts";

////////////////////////////////////////////////////////////////////////////////
// Constants.
////////////////////////////////////////////////////////////////////////////////
const RECONNECT_INITIAL_DELAY_MS  = 1000;
const RECONNECT_MAX_DELAY_MS      = 8000;

// 此函数严格来说不应该放在这里，但目前放在这里比较方便
export function checkAndOverrideGameVersion(): void {
    if ((typeof window !== "undefined") && (window.CLIENT_VERSION === "DEVELOP")) {
        // window.GAME_VERSION = GameVersions.Constants.GameVersionType.Test;
    }
}
function getFullUrl(): string {
    return GameVersions_Utils.getCurrentGameEssentialConfig()?.serverUrl;
    // return "ws://localhost:4000";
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

export type ResponseMapping = {
    [M in NonNullable<ReturnType<MessageContainer["getMessageData"]>> as ReturnType<M["getSchemaName"]>]:
        NonNullable<ReturnType<M["getS"]>>;
};

export type MsgListener<K extends keyof ResponseMapping = keyof ResponseMapping> = {
    [P in K]: {
        msgCode     : (typeof Networks_MessageCodes.MessageCodes)[P];
        callback    : (data: ResponseMapping[P]) => void | Promise<void>;
        thisObject? : unknown;
    };
}[K];

type InternalMsgCallback = (data: unknown) => unknown;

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

        const sData = msgData.getS();
        if (msgData instanceof MsgMpwCommonHandleBoot) {
            // Don't show the error text.
        } else {
            const errorCode = getResponseErrorCode(sData);
            if (errorCode) {
                if (errorCode === Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0001) {
                    // Logger.warn(`Request too frequent: ${errorCode}`);
                } else {
                    _feedbackHandler?.onServerError?.(errorCode);
                }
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

const dispatcher = new NetMessageDispatcher();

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


export function addListeners(listeners: MsgListener[], thisObject?: unknown): () => void {
    const entries: Array<{
        msgName    : string;
        callback   : InternalMsgCallback;
        thisObject : unknown;
    }> = [];
    for (const one of listeners) {
        const msgName            = Networks_MessageCodes.MessageCodes[one.msgCode];
        const internalCallback   = one.callback as InternalMsgCallback;
        const resolvedThisObject = one.thisObject != null ? one.thisObject : thisObject;
        dispatcher.addListener(msgName, internalCallback, resolvedThisObject);
        entries.push({
            msgName    : msgName,
            callback   : internalCallback,
            thisObject : resolvedThisObject,
        });
    }
    return () => {
        for (const entry of entries) {
            dispatcher.removeListener(entry.msgName, entry.callback, entry.thisObject);
        }
    };
}


export function removeListeners(listeners: MsgListener[], thisObject?: unknown): void {
    for (const one of listeners) {
        const resolvedThisObject = one.thisObject != null ? one.thisObject : thisObject;
        dispatcher.removeListener(Networks_MessageCodes.MessageCodes[one.msgCode], one.callback as InternalMsgCallback, resolvedThisObject);
    }
}

export function send(containerJson: MessageContainerJson): void {
    const connection = _webSocketConnection;
    if ((!connection) || (!connection.isConnected)) {
        _feedbackHandler?.onSendWhileDisconnected?.();
    } else {
        const messageName = getMessageName(containerJson);
        const encodedData = MessageContainer.fromJson(containerJson).encode();
        Logger.log("%cNetManager send: ", "background:#97FF4F;", messageName, ", length: ", encodedData.byteLength, "\n", containerJson[messageName]);
        connection.sendBytes(encodedData);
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
        const connection = new Networks_WebsocketConnection.WebsocketConnection({
            callbackOnConnectionOpened  : c => _onConnectionOpened(c),
            callbackOnConnectionClosed  : c => _onConnectionClosed(c),
            callbackOnConnectionErrored : c => _onConnectionErrored(c),
            callbackOnConnectionData    : (c, container) => _onConnectionData(c, container),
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
    const delayMs = Math.min(RECONNECT_MAX_DELAY_MS, RECONNECT_INITIAL_DELAY_MS * (2 ** _reconnectAttemptCount));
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
            status                : "connected",
            isConnected           : true,
            reconnectAttemptCount : 0,
            nextRetryDelayMs      : null,
            hasEverConnected      : true,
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
function _onConnectionData(connection: Networks_WebsocketConnection.WebsocketConnection, container: MessageContainer): void {
    if (connection !== _webSocketConnection) {
        return;
    }

    // const messageName = Helpers.getMessageName(container);
    // Logger.log("%cNetManager receive: ", "background:#FFD777", messageName, ", length: ", dataLength, "\n", container[messageName]);

    if (container.getMsgCommonServerDisconnect()) {
        setCanAutoReconnect(false);
        _clearReconnectTimer();
        AppSessions_NetworkStore.updateState({
            canAutoReconnect : false,
            nextRetryDelayMs : null,
        });
    }

    dispatcher.dispatchWithContainer(container);
}

function getMessageName(container: MessageContainerJson): keyof MessageContainerJson {
    for (const k in container) {
        return k as keyof MessageContainerJson;
    }
    throw Helpers_Misc.newError(`Invalid container.`, Utils_ClientErrorCode.ClientErrorCode.Helpers_GetMessageName_00);
}
