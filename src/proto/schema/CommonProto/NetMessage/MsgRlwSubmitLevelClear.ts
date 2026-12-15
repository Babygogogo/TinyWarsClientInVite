import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { C as $Message$CommonProto$NetMessage$MsgRlwSubmitLevelClear$C, type CJson as $Json$CommonProto$NetMessage$MsgRlwSubmitLevelClear$C } from "./MsgRlwSubmitLevelClear/C.js";
import { S as $Message$CommonProto$NetMessage$MsgRlwSubmitLevelClear$S, type SJson as $Json$CommonProto$NetMessage$MsgRlwSubmitLevelClear$S } from "./MsgRlwSubmitLevelClear/S.js";

export interface MsgRlwSubmitLevelClearJson extends $ProtoSchemaJsonBase {
    c?: $Json$CommonProto$NetMessage$MsgRlwSubmitLevelClear$C | null | undefined;
    s?: $Json$CommonProto$NetMessage$MsgRlwSubmitLevelClear$S | null | undefined;
}

export class MsgRlwSubmitLevelClear extends $ProtoSchemaBase {
    private _c?: $Message$CommonProto$NetMessage$MsgRlwSubmitLevelClear$C | null | undefined;
    private _s?: $Message$CommonProto$NetMessage$MsgRlwSubmitLevelClear$S | null | undefined;

    public static fromJson(obj: MsgRlwSubmitLevelClearJson): MsgRlwSubmitLevelClear {
        return new MsgRlwSubmitLevelClear().loadJson(obj);
    }
    public override loadJson(obj: MsgRlwSubmitLevelClearJson): this {
        this.setC(obj.c != null ? $Message$CommonProto$NetMessage$MsgRlwSubmitLevelClear$C.fromJson(obj.c) : null);
        this.setS(obj.s != null ? $Message$CommonProto$NetMessage$MsgRlwSubmitLevelClear$S.fromJson(obj.s) : null);
        return this;
    }
    public override toJson(obj?: MsgRlwSubmitLevelClearJson): MsgRlwSubmitLevelClearJson {
        obj ??= ({} as MsgRlwSubmitLevelClearJson);

        {
            const value = this.getC();
            (value != null) && (obj.c = value.toJson());
        }

        {
            const value = this.getS();
            (value != null) && (obj.s = value.toJson());
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getC();
            if (value != null) {
                value.toWriter(writer.uint32(10).fork()).ldelim();
            }
        }

        {
            const value = this.getS();
            if (value != null) {
                value.toWriter(writer.uint32(18).fork()).ldelim();
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): MsgRlwSubmitLevelClear {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new MsgRlwSubmitLevelClear();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setC($Message$CommonProto$NetMessage$MsgRlwSubmitLevelClear$C.decode(reader, reader.uint32()));
                    break;

                case 2:
                    msg.setS($Message$CommonProto$NetMessage$MsgRlwSubmitLevelClear$S.decode(reader, reader.uint32()));
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): MsgRlwSubmitLevelClear {
        return MsgRlwSubmitLevelClear.decode(this.encode());
    }

    public override getSchemaName(): "MsgRlwSubmitLevelClear" {
        return "MsgRlwSubmitLevelClear";
    }

    public checkHasC(): boolean {
        return this._c != null;
    }
    public getC(): $Message$CommonProto$NetMessage$MsgRlwSubmitLevelClear$C | null | undefined {
        return this._c;
    }
    public setC(value: $Message$CommonProto$NetMessage$MsgRlwSubmitLevelClear$C | null | undefined): void {
        this._c = value;
    }
    public createIfNotExistsC(): $Message$CommonProto$NetMessage$MsgRlwSubmitLevelClear$C {
        return this._c ??= new $Message$CommonProto$NetMessage$MsgRlwSubmitLevelClear$C();
    }

    public checkHasS(): boolean {
        return this._s != null;
    }
    public getS(): $Message$CommonProto$NetMessage$MsgRlwSubmitLevelClear$S | null | undefined {
        return this._s;
    }
    public setS(value: $Message$CommonProto$NetMessage$MsgRlwSubmitLevelClear$S | null | undefined): void {
        this._s = value;
    }
    public createIfNotExistsS(): $Message$CommonProto$NetMessage$MsgRlwSubmitLevelClear$S {
        return this._s ??= new $Message$CommonProto$NetMessage$MsgRlwSubmitLevelClear$S();
    }
}
