import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { S as $Message$CommonProto$NetMessage$MsgRlwLevelClearValidated$S, type SJson as $Json$CommonProto$NetMessage$MsgRlwLevelClearValidated$S } from "./MsgRlwLevelClearValidated/S.js";

export interface MsgRlwLevelClearValidatedJson extends $ProtoSchemaJsonBase {
    s?: $Json$CommonProto$NetMessage$MsgRlwLevelClearValidated$S | null | undefined;
}

export class MsgRlwLevelClearValidated extends $ProtoSchemaBase {
    private _s?: $Message$CommonProto$NetMessage$MsgRlwLevelClearValidated$S | null | undefined;

    public static fromJson(obj: MsgRlwLevelClearValidatedJson): MsgRlwLevelClearValidated {
        return new MsgRlwLevelClearValidated().loadJson(obj);
    }
    public override loadJson(obj: MsgRlwLevelClearValidatedJson): this {
        this.setS(obj.s != null ? $Message$CommonProto$NetMessage$MsgRlwLevelClearValidated$S.fromJson(obj.s) : null);
        return this;
    }
    public override toJson(obj?: MsgRlwLevelClearValidatedJson): MsgRlwLevelClearValidatedJson {
        obj ??= ({} as MsgRlwLevelClearValidatedJson);

        {
            const value = this.getS();
            (value != null) && (obj.s = value.toJson());
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getS();
            if (value != null) {
                value.toWriter(writer.uint32(18).fork()).ldelim();
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): MsgRlwLevelClearValidated {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new MsgRlwLevelClearValidated();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 2:
                    msg.setS($Message$CommonProto$NetMessage$MsgRlwLevelClearValidated$S.decode(reader, reader.uint32()));
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): MsgRlwLevelClearValidated {
        return MsgRlwLevelClearValidated.decode(this.encode());
    }

    public override getSchemaName(): "MsgRlwLevelClearValidated" {
        return "MsgRlwLevelClearValidated";
    }

    public checkHasS(): boolean {
        return this._s != null;
    }
    public getS(): $Message$CommonProto$NetMessage$MsgRlwLevelClearValidated$S | null | undefined {
        return this._s;
    }
    public setS(value: $Message$CommonProto$NetMessage$MsgRlwLevelClearValidated$S | null | undefined): void {
        this._s = value;
    }
    public createIfNotExistsS(): $Message$CommonProto$NetMessage$MsgRlwLevelClearValidated$S {
        return this._s ??= new $Message$CommonProto$NetMessage$MsgRlwLevelClearValidated$S();
    }
}
