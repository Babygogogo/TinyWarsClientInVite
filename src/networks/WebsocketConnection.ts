import {
    Logger,
} from "../internal.ts";
import { MessageContainer } from "../proto/schema/CommonProto/NetMessage/MessageContainer.ts";

export class WebsocketConnection {
    private readonly _callbackOnConnectionOpened     : (connection: WebsocketConnection) => void;
    private readonly _callbackOnConnectionClosed     : (connection: WebsocketConnection) => void;
    private readonly _callbackOnConnectionErrored    : (connection: WebsocketConnection) => void;
    private readonly _callbackOnConnectionData       : (connection: WebsocketConnection, container: MessageContainer) => void;

    private _socket         : WebSocket | null = null;
    private _isDestroyed    = false;
    private _hasOpened      = false;
    private _hasTerminated  = false;

    private readonly _boundOnOpen       = (): void => this._onWebSocketConnectionOpened();
    private readonly _boundOnClose      = (): void => this._onWebSocketConnectionClosed();
    private readonly _boundOnError      = (): void => this._onWebSocketConnectionError();
    private readonly _boundOnMessage    = (event: MessageEvent): void => this._onWebSocketConnectionData(event);

    public constructor({ callbackOnConnectionOpened, callbackOnConnectionClosed, callbackOnConnectionErrored, callbackOnConnectionData }: {
        callbackOnConnectionOpened  : (connection: WebsocketConnection) => void;
        callbackOnConnectionClosed  : (connection: WebsocketConnection) => void;
        callbackOnConnectionErrored : (connection: WebsocketConnection) => void;
        callbackOnConnectionData    : (connection: WebsocketConnection, container: MessageContainer) => void;
    }) {
        this._callbackOnConnectionOpened    = callbackOnConnectionOpened;
        this._callbackOnConnectionClosed    = callbackOnConnectionClosed;
        this._callbackOnConnectionErrored   = callbackOnConnectionErrored;
        this._callbackOnConnectionData      = callbackOnConnectionData;
    }

    public get isConnected(): boolean {
        return (!this._isDestroyed)
            && (!this._hasTerminated)
            && (this._socket != null)
            && (this._socket.readyState === globalThis.WebSocket.OPEN);
    }

    public get hasOpened(): boolean {
        return this._hasOpened;
    }

    public connect(url: string): void {
        if ((this._isDestroyed) || (this._hasTerminated) || (this._socket != null)) {
            return;
        }

        let socket: WebSocket;
        try {
            socket = new globalThis.WebSocket(url);
        } catch {
            this._onWebSocketConnectionError();
            return;
        }

        socket.binaryType = "arraybuffer";
        socket.addEventListener("open",     this._boundOnOpen);
        socket.addEventListener("close",    this._boundOnClose);
        socket.addEventListener("error",    this._boundOnError);
        socket.addEventListener("message",  this._boundOnMessage);
        this._socket = socket;
    }

    public sendBytes(data: Uint8Array): void {
        if ((!this.isConnected) || (this._socket == null)) {
            return;
        }

        const bufferSource: Uint8Array<ArrayBuffer> = data.buffer instanceof ArrayBuffer
            ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
            : new Uint8Array(data);
        this._socket.send(bufferSource);
    }

    public destroy(): void {
        if (this._isDestroyed) {
            return;
        }

        this._isDestroyed   = true;
        this._hasTerminated = true;
        this._detachAndCloseSocket(true);
    }

    private _detachAndCloseSocket(shouldClose: boolean): void {
        const socket = this._socket;
        if (socket == null) {
            return;
        }
        this._socket = null;

        socket.removeEventListener("open",      this._boundOnOpen);
        socket.removeEventListener("close",     this._boundOnClose);
        socket.removeEventListener("error",     this._boundOnError);
        socket.removeEventListener("message",   this._boundOnMessage);

        if (shouldClose) {
            const wsCtor = globalThis.WebSocket;
            if ((socket.readyState === wsCtor.CONNECTING) || (socket.readyState === wsCtor.OPEN)) {
                try {
                    socket.close();
                } catch {
                    // nothing to do
                }
            }
        }
    }

    private _onWebSocketConnectionOpened(): void {
        if ((this._isDestroyed) || (this._hasTerminated)) {
            return;
        }

        this._hasOpened = true;
        this._callbackOnConnectionOpened(this);
    }

    private _onWebSocketConnectionClosed(): void {
        if ((this._isDestroyed) || (this._hasTerminated)) {
            return;
        }

        this._hasTerminated = true;
        this._detachAndCloseSocket(false);
        this._callbackOnConnectionClosed(this);
    }

    private _onWebSocketConnectionError(): void {
        if ((this._isDestroyed) || (this._hasTerminated)) {
            return;
        }

        this._hasTerminated = true;
        this._detachAndCloseSocket(true);
        this._callbackOnConnectionErrored(this);
    }

    private _onWebSocketConnectionData(event: MessageEvent): void {
        if ((this._isDestroyed) || (this._hasTerminated)) {
            return;
        }

        const rawBytes = extractBinaryBytes(event.data);
        if (rawBytes == null) {
            Logger.warn("WebsocketConnection received non-binary message.");
            return;
        }

        const msgContainer = MessageContainer.decode(rawBytes);
        if (Logger.isLogEnabled()) {
            const msgData = msgContainer.getMessageData();
            Logger.log(
                "%cNetManager receive: ",
                "background:#FFD777",
                msgData?.getSchemaName(),
                ", length: ",
                rawBytes.byteLength,
                "\n",
                msgData?.toJson(),
            );
        }

        this._callbackOnConnectionData(this, msgContainer);
    }
}

function extractBinaryBytes(rawData: unknown): Uint8Array | null {
    if (rawData instanceof Uint8Array) {
        return rawData;
    }
    if (ArrayBuffer.isView(rawData)) {
        return new Uint8Array(rawData.buffer, rawData.byteOffset, rawData.byteLength);
    }
    if ((rawData instanceof ArrayBuffer) || ((typeof rawData === "object") && (rawData !== null) && (typeof (rawData as ArrayBufferLike).byteLength === "number"))) {
        return new Uint8Array(rawData as ArrayBufferLike);
    }
    return null;
}
