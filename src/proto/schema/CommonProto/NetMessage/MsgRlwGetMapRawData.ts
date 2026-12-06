import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { C as $Message$CommonProto$NetMessage$MsgRlwGetMapRawData$C, type CJson as $Json$CommonProto$NetMessage$MsgRlwGetMapRawData$C } from "./MsgRlwGetMapRawData/C.js";
import { S as $Message$CommonProto$NetMessage$MsgRlwGetMapRawData$S, type SJson as $Json$CommonProto$NetMessage$MsgRlwGetMapRawData$S } from "./MsgRlwGetMapRawData/S.js";

export interface MsgRlwGetMapRawDataJson extends $ProtoSchemaJsonBase {
    c?: $Json$CommonProto$NetMessage$MsgRlwGetMapRawData$C | null | undefined;
    s?: $Json$CommonProto$NetMessage$MsgRlwGetMapRawData$S | null | undefined;
}

export class MsgRlwGetMapRawData extends $ProtoSchemaBase {
    private _c?: $Message$CommonProto$NetMessage$MsgRlwGetMapRawData$C | null | undefined;
    private _s?: $Message$CommonProto$NetMessage$MsgRlwGetMapRawData$S | null | undefined;

    public static fromJson(obj: MsgRlwGetMapRawDataJson): MsgRlwGetMapRawData {
        return new MsgRlwGetMapRawData().loadJson(obj);
    }
    public override loadJson(obj: MsgRlwGetMapRawDataJson): this {
        this.setC(obj.c != null ? $Message$CommonProto$NetMessage$MsgRlwGetMapRawData$C.fromJson(obj.c) : null);
        this.setS(obj.s != null ? $Message$CommonProto$NetMessage$MsgRlwGetMapRawData$S.fromJson(obj.s) : null);
        return this;
    }
    public override toJson(obj?: MsgRlwGetMapRawDataJson): MsgRlwGetMapRawDataJson {
        obj ??= ({} as MsgRlwGetMapRawDataJson);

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

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): MsgRlwGetMapRawData {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new MsgRlwGetMapRawData();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setC($Message$CommonProto$NetMessage$MsgRlwGetMapRawData$C.decode(reader, reader.uint32()));
                    break;

                case 2:
                    msg.setS($Message$CommonProto$NetMessage$MsgRlwGetMapRawData$S.decode(reader, reader.uint32()));
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): MsgRlwGetMapRawData {
        return MsgRlwGetMapRawData.decode(this.encode());
    }

    public override getSchemaName(): "MsgRlwGetMapRawData" {
        return "MsgRlwGetMapRawData";
    }

    public checkHasC(): boolean {
        return this._c != null;
    }
    public getC(): $Message$CommonProto$NetMessage$MsgRlwGetMapRawData$C | null | undefined {
        return this._c;
    }
    public setC(value: $Message$CommonProto$NetMessage$MsgRlwGetMapRawData$C | null | undefined): void {
        this._c = value;
    }
    public createIfNotExistsC(): $Message$CommonProto$NetMessage$MsgRlwGetMapRawData$C {
        return this._c ??= new $Message$CommonProto$NetMessage$MsgRlwGetMapRawData$C();
    }

    public checkHasS(): boolean {
        return this._s != null;
    }
    public getS(): $Message$CommonProto$NetMessage$MsgRlwGetMapRawData$S | null | undefined {
        return this._s;
    }
    public setS(value: $Message$CommonProto$NetMessage$MsgRlwGetMapRawData$S | null | undefined): void {
        this._s = value;
    }
    public createIfNotExistsS(): $Message$CommonProto$NetMessage$MsgRlwGetMapRawData$S {
        return this._s ??= new $Message$CommonProto$NetMessage$MsgRlwGetMapRawData$S();
    }
}
