import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { C as $Message$CommonProto$NetMessage$MsgRlwShopBuyUnitAltTalent$C, type CJson as $Json$CommonProto$NetMessage$MsgRlwShopBuyUnitAltTalent$C } from "./MsgRlwShopBuyUnitAltTalent/C.js";
import { S as $Message$CommonProto$NetMessage$MsgRlwShopBuyUnitAltTalent$S, type SJson as $Json$CommonProto$NetMessage$MsgRlwShopBuyUnitAltTalent$S } from "./MsgRlwShopBuyUnitAltTalent/S.js";

export interface MsgRlwShopBuyUnitAltTalentJson extends $ProtoSchemaJsonBase {
    c?: $Json$CommonProto$NetMessage$MsgRlwShopBuyUnitAltTalent$C | null | undefined;
    s?: $Json$CommonProto$NetMessage$MsgRlwShopBuyUnitAltTalent$S | null | undefined;
}

export class MsgRlwShopBuyUnitAltTalent extends $ProtoSchemaBase {
    private _c?: $Message$CommonProto$NetMessage$MsgRlwShopBuyUnitAltTalent$C | null | undefined;
    private _s?: $Message$CommonProto$NetMessage$MsgRlwShopBuyUnitAltTalent$S | null | undefined;

    public static fromJson(obj: MsgRlwShopBuyUnitAltTalentJson): MsgRlwShopBuyUnitAltTalent {
        return new MsgRlwShopBuyUnitAltTalent().loadJson(obj);
    }
    public override loadJson(obj: MsgRlwShopBuyUnitAltTalentJson): this {
        this.setC(obj.c != null ? $Message$CommonProto$NetMessage$MsgRlwShopBuyUnitAltTalent$C.fromJson(obj.c) : null);
        this.setS(obj.s != null ? $Message$CommonProto$NetMessage$MsgRlwShopBuyUnitAltTalent$S.fromJson(obj.s) : null);
        return this;
    }
    public override toJson(obj?: MsgRlwShopBuyUnitAltTalentJson): MsgRlwShopBuyUnitAltTalentJson {
        obj ??= ({} as MsgRlwShopBuyUnitAltTalentJson);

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

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): MsgRlwShopBuyUnitAltTalent {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new MsgRlwShopBuyUnitAltTalent();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setC($Message$CommonProto$NetMessage$MsgRlwShopBuyUnitAltTalent$C.decode(reader, reader.uint32()));
                    break;

                case 2:
                    msg.setS($Message$CommonProto$NetMessage$MsgRlwShopBuyUnitAltTalent$S.decode(reader, reader.uint32()));
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): MsgRlwShopBuyUnitAltTalent {
        return MsgRlwShopBuyUnitAltTalent.decode(this.encode());
    }

    public override getSchemaName(): "MsgRlwShopBuyUnitAltTalent" {
        return "MsgRlwShopBuyUnitAltTalent";
    }

    public checkHasC(): boolean {
        return this._c != null;
    }
    public getC(): $Message$CommonProto$NetMessage$MsgRlwShopBuyUnitAltTalent$C | null | undefined {
        return this._c;
    }
    public setC(value: $Message$CommonProto$NetMessage$MsgRlwShopBuyUnitAltTalent$C | null | undefined): void {
        this._c = value;
    }
    public createIfNotExistsC(): $Message$CommonProto$NetMessage$MsgRlwShopBuyUnitAltTalent$C {
        return this._c ??= new $Message$CommonProto$NetMessage$MsgRlwShopBuyUnitAltTalent$C();
    }

    public checkHasS(): boolean {
        return this._s != null;
    }
    public getS(): $Message$CommonProto$NetMessage$MsgRlwShopBuyUnitAltTalent$S | null | undefined {
        return this._s;
    }
    public setS(value: $Message$CommonProto$NetMessage$MsgRlwShopBuyUnitAltTalent$S | null | undefined): void {
        this._s = value;
    }
    public createIfNotExistsS(): $Message$CommonProto$NetMessage$MsgRlwShopBuyUnitAltTalent$S {
        return this._s ??= new $Message$CommonProto$NetMessage$MsgRlwShopBuyUnitAltTalent$S();
    }
}
