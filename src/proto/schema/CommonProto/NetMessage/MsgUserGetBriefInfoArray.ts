import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { C as $Message$CommonProto$NetMessage$MsgUserGetBriefInfoArray$C, type CJson as $Json$CommonProto$NetMessage$MsgUserGetBriefInfoArray$C } from "./MsgUserGetBriefInfoArray/C.js";
import { S as $Message$CommonProto$NetMessage$MsgUserGetBriefInfoArray$S, type SJson as $Json$CommonProto$NetMessage$MsgUserGetBriefInfoArray$S } from "./MsgUserGetBriefInfoArray/S.js";

export interface MsgUserGetBriefInfoArrayJson extends $ProtoSchemaJsonBase {
    c?: $Json$CommonProto$NetMessage$MsgUserGetBriefInfoArray$C | null | undefined;
    s?: $Json$CommonProto$NetMessage$MsgUserGetBriefInfoArray$S | null | undefined;
}

export class MsgUserGetBriefInfoArray extends $ProtoSchemaBase {
    private _c?: $Message$CommonProto$NetMessage$MsgUserGetBriefInfoArray$C | null | undefined;
    private _s?: $Message$CommonProto$NetMessage$MsgUserGetBriefInfoArray$S | null | undefined;

    public static fromJson(obj: MsgUserGetBriefInfoArrayJson): MsgUserGetBriefInfoArray {
        return new MsgUserGetBriefInfoArray().loadJson(obj);
    }
    public override loadJson(obj: MsgUserGetBriefInfoArrayJson): this {
        this.setC(obj.c != null ? $Message$CommonProto$NetMessage$MsgUserGetBriefInfoArray$C.fromJson(obj.c) : null);
        this.setS(obj.s != null ? $Message$CommonProto$NetMessage$MsgUserGetBriefInfoArray$S.fromJson(obj.s) : null);
        return this;
    }
    public override toJson(obj?: MsgUserGetBriefInfoArrayJson): MsgUserGetBriefInfoArrayJson {
        obj ??= ({} as MsgUserGetBriefInfoArrayJson);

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

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): MsgUserGetBriefInfoArray {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new MsgUserGetBriefInfoArray();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setC($Message$CommonProto$NetMessage$MsgUserGetBriefInfoArray$C.decode(reader, reader.uint32()));
                    break;

                case 2:
                    msg.setS($Message$CommonProto$NetMessage$MsgUserGetBriefInfoArray$S.decode(reader, reader.uint32()));
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): MsgUserGetBriefInfoArray {
        return MsgUserGetBriefInfoArray.decode(this.encode());
    }

    public override getSchemaName(): "MsgUserGetBriefInfoArray" {
        return "MsgUserGetBriefInfoArray";
    }

    public checkHasC(): boolean {
        return this._c != null;
    }
    public getC(): $Message$CommonProto$NetMessage$MsgUserGetBriefInfoArray$C | null | undefined {
        return this._c;
    }
    public setC(value: $Message$CommonProto$NetMessage$MsgUserGetBriefInfoArray$C | null | undefined): void {
        this._c = value;
    }
    public createIfNotExistsC(): $Message$CommonProto$NetMessage$MsgUserGetBriefInfoArray$C {
        return this._c ??= new $Message$CommonProto$NetMessage$MsgUserGetBriefInfoArray$C();
    }

    public checkHasS(): boolean {
        return this._s != null;
    }
    public getS(): $Message$CommonProto$NetMessage$MsgUserGetBriefInfoArray$S | null | undefined {
        return this._s;
    }
    public setS(value: $Message$CommonProto$NetMessage$MsgUserGetBriefInfoArray$S | null | undefined): void {
        this._s = value;
    }
    public createIfNotExistsS(): $Message$CommonProto$NetMessage$MsgUserGetBriefInfoArray$S {
        return this._s ??= new $Message$CommonProto$NetMessage$MsgUserGetBriefInfoArray$S();
    }
}
