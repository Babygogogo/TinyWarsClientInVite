import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { C as $Message$CommonProto$NetMessage$MsgCampaignGetCampaignInfoArray$C, type CJson as $Json$CommonProto$NetMessage$MsgCampaignGetCampaignInfoArray$C } from "./MsgCampaignGetCampaignInfoArray/C.js";
import { S as $Message$CommonProto$NetMessage$MsgCampaignGetCampaignInfoArray$S, type SJson as $Json$CommonProto$NetMessage$MsgCampaignGetCampaignInfoArray$S } from "./MsgCampaignGetCampaignInfoArray/S.js";

export interface MsgCampaignGetCampaignInfoArrayJson extends $ProtoSchemaJsonBase {
    c?: $Json$CommonProto$NetMessage$MsgCampaignGetCampaignInfoArray$C | null | undefined;
    s?: $Json$CommonProto$NetMessage$MsgCampaignGetCampaignInfoArray$S | null | undefined;
}

export class MsgCampaignGetCampaignInfoArray extends $ProtoSchemaBase {
    private _c?: $Message$CommonProto$NetMessage$MsgCampaignGetCampaignInfoArray$C | null | undefined;
    private _s?: $Message$CommonProto$NetMessage$MsgCampaignGetCampaignInfoArray$S | null | undefined;

    public static fromJson(obj: MsgCampaignGetCampaignInfoArrayJson): MsgCampaignGetCampaignInfoArray {
        return new MsgCampaignGetCampaignInfoArray().loadJson(obj);
    }
    public override loadJson(obj: MsgCampaignGetCampaignInfoArrayJson): this {
        this.setC(obj.c != null ? $Message$CommonProto$NetMessage$MsgCampaignGetCampaignInfoArray$C.fromJson(obj.c) : null);
        this.setS(obj.s != null ? $Message$CommonProto$NetMessage$MsgCampaignGetCampaignInfoArray$S.fromJson(obj.s) : null);
        return this;
    }
    public override toJson(obj?: MsgCampaignGetCampaignInfoArrayJson): MsgCampaignGetCampaignInfoArrayJson {
        obj ??= ({} as MsgCampaignGetCampaignInfoArrayJson);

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

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): MsgCampaignGetCampaignInfoArray {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new MsgCampaignGetCampaignInfoArray();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setC($Message$CommonProto$NetMessage$MsgCampaignGetCampaignInfoArray$C.decode(reader, reader.uint32()));
                    break;

                case 2:
                    msg.setS($Message$CommonProto$NetMessage$MsgCampaignGetCampaignInfoArray$S.decode(reader, reader.uint32()));
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): MsgCampaignGetCampaignInfoArray {
        return MsgCampaignGetCampaignInfoArray.decode(this.encode());
    }

    public override getSchemaName(): "MsgCampaignGetCampaignInfoArray" {
        return "MsgCampaignGetCampaignInfoArray";
    }

    public checkHasC(): boolean {
        return this._c != null;
    }
    public getC(): $Message$CommonProto$NetMessage$MsgCampaignGetCampaignInfoArray$C | null | undefined {
        return this._c;
    }
    public setC(value: $Message$CommonProto$NetMessage$MsgCampaignGetCampaignInfoArray$C | null | undefined): void {
        this._c = value;
    }
    public createIfNotExistsC(): $Message$CommonProto$NetMessage$MsgCampaignGetCampaignInfoArray$C {
        return this._c ??= new $Message$CommonProto$NetMessage$MsgCampaignGetCampaignInfoArray$C();
    }

    public checkHasS(): boolean {
        return this._s != null;
    }
    public getS(): $Message$CommonProto$NetMessage$MsgCampaignGetCampaignInfoArray$S | null | undefined {
        return this._s;
    }
    public setS(value: $Message$CommonProto$NetMessage$MsgCampaignGetCampaignInfoArray$S | null | undefined): void {
        this._s = value;
    }
    public createIfNotExistsS(): $Message$CommonProto$NetMessage$MsgCampaignGetCampaignInfoArray$S {
        return this._s ??= new $Message$CommonProto$NetMessage$MsgCampaignGetCampaignInfoArray$S();
    }
}
