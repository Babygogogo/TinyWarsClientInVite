import {
    Logger,
} from "../internal.ts";
import { MessageContainer } from "../proto/schema/CommonProto/NetMessage/MessageContainer.ts";

export const RPC_SUBPROTOCOL    = "tw-rpc-v1";
export const FRAME_HEADER_BYTES = 4;

export class WebsocketConnection {
    private readonly _callbackOnConnectionOpened     : (connection: WebsocketConnection) => void;
    private readonly _callbackOnConnectionClosed     : (connection: WebsocketConnection) => void;
    private readonly _callbackOnConnectionErrored    : (connection: WebsocketConnection) => void;
    private readonly _callbackOnConnectionData       : (connection: WebsocketConnection, requestId: number, container: MessageContainer) => void;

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
        callbackOnConnectionData    : (connection: WebsocketConnection, requestId: number, container: MessageContainer) => void;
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
            socket = new globalThis.WebSocket(url, [RPC_SUBPROTOCOL]);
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

    public sendFrame(requestId: number, payload: Uint8Array): void {
        if ((!this.isConnected) || (this._socket == null)) {
            return;
        }

        const frame = new Uint8Array(FRAME_HEADER_BYTES + payload.byteLength);
        new DataView(frame.buffer, frame.byteOffset, FRAME_HEADER_BYTES).setUint32(0, requestId, true);
        frame.set(payload, FRAME_HEADER_BYTES);
        this._socket.send(frame);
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

        if (this._socket?.protocol !== RPC_SUBPROTOCOL) {
            Logger.error(`WebsocketConnection subprotocol mismatch: expected "${RPC_SUBPROTOCOL}", got "${this._socket?.protocol ?? ""}".`);
            this._onWebSocketConnectionError();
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

        if (rawBytes.byteLength < FRAME_HEADER_BYTES) {
            Logger.warn(`WebsocketConnection received truncated frame: length=${rawBytes.byteLength}.`);
            this._hasTerminated = true;
            this._detachAndCloseSocket(true);
            this._callbackOnConnectionClosed(this);
            return;
        }

        const requestId    = new DataView(rawBytes.buffer, rawBytes.byteOffset, FRAME_HEADER_BYTES).getUint32(0, true);
        const payloadBytes = rawBytes.subarray(FRAME_HEADER_BYTES);
        let msgContainer: MessageContainer;
        try {
            msgContainer = MessageContainer.decode(payloadBytes);
        } catch (error) {
            Logger.warn("WebsocketConnection failed to decode protobuf payload:", error);
            this._hasTerminated = true;
            this._detachAndCloseSocket(true);
            this._callbackOnConnectionClosed(this);
            return;
        }

        if (Logger.isLogEnabled()) {
            const msgData = msgContainer.getMessageData();
            Logger.log(
                "%cNetManager receive: ",
                "background:#FFD777",
                `reqId=${requestId}`,
                msgData?.getSchemaName(),
                ", length: ",
                payloadBytes.byteLength,
                "\n",
                msgData?.toJson(),
            );
        }

        this._callbackOnConnectionData(this, requestId, msgContainer);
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
