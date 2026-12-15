import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { C as $Message$CommonProto$NetMessage$MsgRlwShopBuyOwnedTalent$C, type CJson as $Json$CommonProto$NetMessage$MsgRlwShopBuyOwnedTalent$C } from "./MsgRlwShopBuyOwnedTalent/C.js";
import { S as $Message$CommonProto$NetMessage$MsgRlwShopBuyOwnedTalent$S, type SJson as $Json$CommonProto$NetMessage$MsgRlwShopBuyOwnedTalent$S } from "./MsgRlwShopBuyOwnedTalent/S.js";

export interface MsgRlwShopBuyOwnedTalentJson extends $ProtoSchemaJsonBase {
    c?: $Json$CommonProto$NetMessage$MsgRlwShopBuyOwnedTalent$C | null | undefined;
    s?: $Json$CommonProto$NetMessage$MsgRlwShopBuyOwnedTalent$S | null | undefined;
}

export class MsgRlwShopBuyOwnedTalent extends $ProtoSchemaBase {
    private _c?: $Message$CommonProto$NetMessage$MsgRlwShopBuyOwnedTalent$C | null | undefined;
    private _s?: $Message$CommonProto$NetMessage$MsgRlwShopBuyOwnedTalent$S | null | undefined;

    public static fromJson(obj: MsgRlwShopBuyOwnedTalentJson): MsgRlwShopBuyOwnedTalent {
        return new MsgRlwShopBuyOwnedTalent().loadJson(obj);
    }
    public override loadJson(obj: MsgRlwShopBuyOwnedTalentJson): this {
        this.setC(obj.c != null ? $Message$CommonProto$NetMessage$MsgRlwShopBuyOwnedTalent$C.fromJson(obj.c) : null);
        this.setS(obj.s != null ? $Message$CommonProto$NetMessage$MsgRlwShopBuyOwnedTalent$S.fromJson(obj.s) : null);
        return this;
    }
    public override toJson(obj?: MsgRlwShopBuyOwnedTalentJson): MsgRlwShopBuyOwnedTalentJson {
        obj ??= ({} as MsgRlwShopBuyOwnedTalentJson);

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

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): MsgRlwShopBuyOwnedTalent {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new MsgRlwShopBuyOwnedTalent();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setC($Message$CommonProto$NetMessage$MsgRlwShopBuyOwnedTalent$C.decode(reader, reader.uint32()));
                    break;

                case 2:
                    msg.setS($Message$CommonProto$NetMessage$MsgRlwShopBuyOwnedTalent$S.decode(reader, reader.uint32()));
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): MsgRlwShopBuyOwnedTalent {
        return MsgRlwShopBuyOwnedTalent.decode(this.encode());
    }

    public override getSchemaName(): "MsgRlwShopBuyOwnedTalent" {
        return "MsgRlwShopBuyOwnedTalent";
    }

    public checkHasC(): boolean {
        return this._c != null;
    }
    public getC(): $Message$CommonProto$NetMessage$MsgRlwShopBuyOwnedTalent$C | null | undefined {
        return this._c;
    }
    public setC(value: $Message$CommonProto$NetMessage$MsgRlwShopBuyOwnedTalent$C | null | undefined): void {
        this._c = value;
    }
    public createIfNotExistsC(): $Message$CommonProto$NetMessage$MsgRlwShopBuyOwnedTalent$C {
        return this._c ??= new $Message$CommonProto$NetMessage$MsgRlwShopBuyOwnedTalent$C();
    }

    public checkHasS(): boolean {
        return this._s != null;
    }
    public getS(): $Message$CommonProto$NetMessage$MsgRlwShopBuyOwnedTalent$S | null | undefined {
        return this._s;
    }
    public setS(value: $Message$CommonProto$NetMessage$MsgRlwShopBuyOwnedTalent$S | null | undefined): void {
        this._s = value;
    }
    public createIfNotExistsS(): $Message$CommonProto$NetMessage$MsgRlwShopBuyOwnedTalent$S {
        return this._s ??= new $Message$CommonProto$NetMessage$MsgRlwShopBuyOwnedTalent$S();
    }
}
