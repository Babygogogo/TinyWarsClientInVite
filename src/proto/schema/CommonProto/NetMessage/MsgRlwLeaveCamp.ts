import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { C as $Message$CommonProto$NetMessage$MsgRlwLeaveCamp$C, type CJson as $Json$CommonProto$NetMessage$MsgRlwLeaveCamp$C } from "./MsgRlwLeaveCamp/C.js";
import { S as $Message$CommonProto$NetMessage$MsgRlwLeaveCamp$S, type SJson as $Json$CommonProto$NetMessage$MsgRlwLeaveCamp$S } from "./MsgRlwLeaveCamp/S.js";

export interface MsgRlwLeaveCampJson extends $ProtoSchemaJsonBase {
    c?: $Json$CommonProto$NetMessage$MsgRlwLeaveCamp$C | null | undefined;
    s?: $Json$CommonProto$NetMessage$MsgRlwLeaveCamp$S | null | undefined;
}

export class MsgRlwLeaveCamp extends $ProtoSchemaBase {
    private _c?: $Message$CommonProto$NetMessage$MsgRlwLeaveCamp$C | null | undefined;
    private _s?: $Message$CommonProto$NetMessage$MsgRlwLeaveCamp$S | null | undefined;

    public static fromJson(obj: MsgRlwLeaveCampJson): MsgRlwLeaveCamp {
        return new MsgRlwLeaveCamp().loadJson(obj);
    }
    public override loadJson(obj: MsgRlwLeaveCampJson): this {
        this.setC(obj.c != null ? $Message$CommonProto$NetMessage$MsgRlwLeaveCamp$C.fromJson(obj.c) : null);
        this.setS(obj.s != null ? $Message$CommonProto$NetMessage$MsgRlwLeaveCamp$S.fromJson(obj.s) : null);
        return this;
    }
    public override toJson(obj?: MsgRlwLeaveCampJson): MsgRlwLeaveCampJson {
        obj ??= ({} as MsgRlwLeaveCampJson);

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

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): MsgRlwLeaveCamp {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new MsgRlwLeaveCamp();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setC($Message$CommonProto$NetMessage$MsgRlwLeaveCamp$C.decode(reader, reader.uint32()));
                    break;

                case 2:
                    msg.setS($Message$CommonProto$NetMessage$MsgRlwLeaveCamp$S.decode(reader, reader.uint32()));
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): MsgRlwLeaveCamp {
        return MsgRlwLeaveCamp.decode(this.encode());
    }

    public override getSchemaName(): "MsgRlwLeaveCamp" {
        return "MsgRlwLeaveCamp";
    }

    public checkHasC(): boolean {
        return this._c != null;
    }
    public getC(): $Message$CommonProto$NetMessage$MsgRlwLeaveCamp$C | null | undefined {
        return this._c;
    }
    public setC(value: $Message$CommonProto$NetMessage$MsgRlwLeaveCamp$C | null | undefined): void {
        this._c = value;
    }
    public createIfNotExistsC(): $Message$CommonProto$NetMessage$MsgRlwLeaveCamp$C {
        return this._c ??= new $Message$CommonProto$NetMessage$MsgRlwLeaveCamp$C();
    }

    public checkHasS(): boolean {
        return this._s != null;
    }
    public getS(): $Message$CommonProto$NetMessage$MsgRlwLeaveCamp$S | null | undefined {
        return this._s;
    }
    public setS(value: $Message$CommonProto$NetMessage$MsgRlwLeaveCamp$S | null | undefined): void {
        this._s = value;
    }
    public createIfNotExistsS(): $Message$CommonProto$NetMessage$MsgRlwLeaveCamp$S {
        return this._s ??= new $Message$CommonProto$NetMessage$MsgRlwLeaveCamp$S();
    }
}
