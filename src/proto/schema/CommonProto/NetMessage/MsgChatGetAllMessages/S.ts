import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../$runtime.js";
import { ChatMessage as $Message$CommonProto$Chat$ChatMessage, type ChatMessageJson as $Json$CommonProto$Chat$ChatMessage } from "../../Chat/ChatMessage.js";

export interface SJson extends $ProtoSchemaJsonBase {
    errorCode?: number | null | undefined;
    messageList: $Json$CommonProto$Chat$ChatMessage[];
    isIncremental?: boolean | null | undefined;
    activeMessageIdList: number[];
}

export class S extends $ProtoSchemaBase {
    private _errorCode?: number | null | undefined;
    private _messageList: $Message$CommonProto$Chat$ChatMessage[] = [];
    private _isIncremental?: boolean | null | undefined;
    private _activeMessageIdList: number[] = [];

    public static fromJson(obj: SJson): S {
        return new S().loadJson(obj);
    }
    public override loadJson(obj: SJson): this {
        this.setErrorCode(obj.errorCode);
        this.setMessageList(obj.messageList?.map(v => $Message$CommonProto$Chat$ChatMessage.fromJson(v)) ?? []);
        this.setIsIncremental(obj.isIncremental);
        this.setActiveMessageIdList(obj.activeMessageIdList?.concat() ?? []);
        return this;
    }
    public override toJson(obj?: SJson): SJson {
        obj ??= ({} as SJson);

        {
            const value = this.getErrorCode();
            (value != null) && (obj.errorCode = value);
        }

        {
            obj.messageList = this.getMessageList().map(v => v.toJson());
        }

        {
            const value = this.getIsIncremental();
            (value != null) && (obj.isIncremental = value);
        }

        {
            obj.activeMessageIdList = this.getActiveMessageIdList().concat();
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getErrorCode();
            if (value != null) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getMessageList();
            const length = value.length;
            if (length) {
                for (let i = 0; i < length; ++i) {
                    value[i]!.toWriter(writer.uint32(18).fork()).ldelim();
                }
            }
        }

        {
            const value = this.getIsIncremental();
            if (value != null) {
                writer.uint32(24).bool(value);
            }
        }

        {
            const value = this.getActiveMessageIdList();
            const length = value.length;
            if (length) {
                writer.uint32(34).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): S {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new S();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setErrorCode(reader.int32());
                    break;

                case 2:
                    {
                        const arr = msg._messageList;
                        arr.push($Message$CommonProto$Chat$ChatMessage.decode(reader, reader.uint32()));
                    }
                    break;

                case 3:
                    msg.setIsIncremental(reader.bool());
                    break;

                case 4:
                    {
                        const arr = msg._activeMessageIdList;
                        if ((tag & 7) === 2) {
                            const end2 = reader.uint32() + reader.pos;
                            while (reader.pos < end2) {
                                arr.push(reader.int32());
                            }
                        } else {
                            arr.push(reader.int32());
                        }
                    }
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): S {
        return S.decode(this.encode());
    }

    public override getSchemaName(): "S" {
        return "S";
    }

    public checkHasErrorCode(): boolean {
        return this._errorCode != null;
    }
    public getErrorCode(): number | null | undefined {
        return this._errorCode;
    }
    public setErrorCode(value: number | null | undefined): void {
        this._errorCode = value;
    }

    public getMessageList(): $Message$CommonProto$Chat$ChatMessage[] {
        return this._messageList;
    }
    public setMessageList(value: $Message$CommonProto$Chat$ChatMessage[]): void {
        this._messageList = value;
    }

    public checkHasIsIncremental(): boolean {
        return this._isIncremental != null;
    }
    public getIsIncremental(): boolean | null | undefined {
        return this._isIncremental;
    }
    public setIsIncremental(value: boolean | null | undefined): void {
        this._isIncremental = value;
    }

    public getActiveMessageIdList(): number[] {
        return this._activeMessageIdList;
    }
    public setActiveMessageIdList(value: number[]): void {
        this._activeMessageIdList = value;
    }
}
