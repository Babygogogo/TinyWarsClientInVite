import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { C as $Message$CommonProto$NetMessage$MsgLbSpmOverallGetRankInfoArray$C, type CJson as $Json$CommonProto$NetMessage$MsgLbSpmOverallGetRankInfoArray$C } from "./MsgLbSpmOverallGetRankInfoArray/C.js";
import { S as $Message$CommonProto$NetMessage$MsgLbSpmOverallGetRankInfoArray$S, type SJson as $Json$CommonProto$NetMessage$MsgLbSpmOverallGetRankInfoArray$S } from "./MsgLbSpmOverallGetRankInfoArray/S.js";

export interface MsgLbSpmOverallGetRankInfoArrayJson extends $ProtoSchemaJsonBase {
    c?: $Json$CommonProto$NetMessage$MsgLbSpmOverallGetRankInfoArray$C | null | undefined;
    s?: $Json$CommonProto$NetMessage$MsgLbSpmOverallGetRankInfoArray$S | null | undefined;
}

export class MsgLbSpmOverallGetRankInfoArray extends $ProtoSchemaBase {
    private _c?: $Message$CommonProto$NetMessage$MsgLbSpmOverallGetRankInfoArray$C | null | undefined;
    private _s?: $Message$CommonProto$NetMessage$MsgLbSpmOverallGetRankInfoArray$S | null | undefined;

    public static fromJson(obj: MsgLbSpmOverallGetRankInfoArrayJson): MsgLbSpmOverallGetRankInfoArray {
        return new MsgLbSpmOverallGetRankInfoArray().loadJson(obj);
    }
    public override loadJson(obj: MsgLbSpmOverallGetRankInfoArrayJson): this {
        this.setC(obj.c != null ? $Message$CommonProto$NetMessage$MsgLbSpmOverallGetRankInfoArray$C.fromJson(obj.c) : null);
        this.setS(obj.s != null ? $Message$CommonProto$NetMessage$MsgLbSpmOverallGetRankInfoArray$S.fromJson(obj.s) : null);
        return this;
    }
    public override toJson(obj?: MsgLbSpmOverallGetRankInfoArrayJson): MsgLbSpmOverallGetRankInfoArrayJson {
        obj ??= ({} as MsgLbSpmOverallGetRankInfoArrayJson);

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

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): MsgLbSpmOverallGetRankInfoArray {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new MsgLbSpmOverallGetRankInfoArray();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setC($Message$CommonProto$NetMessage$MsgLbSpmOverallGetRankInfoArray$C.decode(reader, reader.uint32()));
                    break;

                case 2:
                    msg.setS($Message$CommonProto$NetMessage$MsgLbSpmOverallGetRankInfoArray$S.decode(reader, reader.uint32()));
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): MsgLbSpmOverallGetRankInfoArray {
        return MsgLbSpmOverallGetRankInfoArray.decode(this.encode());
    }

    public override getSchemaName(): "MsgLbSpmOverallGetRankInfoArray" {
        return "MsgLbSpmOverallGetRankInfoArray";
    }

    public checkHasC(): boolean {
        return this._c != null;
    }
    public getC(): $Message$CommonProto$NetMessage$MsgLbSpmOverallGetRankInfoArray$C | null | undefined {
        return this._c;
    }
    public setC(value: $Message$CommonProto$NetMessage$MsgLbSpmOverallGetRankInfoArray$C | null | undefined): void {
        this._c = value;
    }
    public createIfNotExistsC(): $Message$CommonProto$NetMessage$MsgLbSpmOverallGetRankInfoArray$C {
        return this._c ??= new $Message$CommonProto$NetMessage$MsgLbSpmOverallGetRankInfoArray$C();
    }

    public checkHasS(): boolean {
        return this._s != null;
    }
    public getS(): $Message$CommonProto$NetMessage$MsgLbSpmOverallGetRankInfoArray$S | null | undefined {
        return this._s;
    }
    public setS(value: $Message$CommonProto$NetMessage$MsgLbSpmOverallGetRankInfoArray$S | null | undefined): void {
        this._s = value;
    }
    public createIfNotExistsS(): $Message$CommonProto$NetMessage$MsgLbSpmOverallGetRankInfoArray$S {
        return this._s ??= new $Message$CommonProto$NetMessage$MsgLbSpmOverallGetRankInfoArray$S();
    }
}
