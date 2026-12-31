import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { C as $Message$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$C, type CJson as $Json$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$C } from "./MsgLobbyGetBadgeSummary/C.js";
import { S as $Message$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$S, type SJson as $Json$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$S } from "./MsgLobbyGetBadgeSummary/S.js";

export interface MsgLobbyGetBadgeSummaryJson extends $ProtoSchemaJsonBase {
    c?: $Json$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$C | null | undefined;
    s?: $Json$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$S | null | undefined;
}

export class MsgLobbyGetBadgeSummary extends $ProtoSchemaBase {
    private _c?: $Message$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$C | null | undefined;
    private _s?: $Message$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$S | null | undefined;

    public static fromJson(obj: MsgLobbyGetBadgeSummaryJson): MsgLobbyGetBadgeSummary {
        return new MsgLobbyGetBadgeSummary().loadJson(obj);
    }
    public override loadJson(obj: MsgLobbyGetBadgeSummaryJson): this {
        this.setC(obj.c != null ? $Message$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$C.fromJson(obj.c) : null);
        this.setS(obj.s != null ? $Message$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$S.fromJson(obj.s) : null);
        return this;
    }
    public override toJson(obj?: MsgLobbyGetBadgeSummaryJson): MsgLobbyGetBadgeSummaryJson {
        obj ??= ({} as MsgLobbyGetBadgeSummaryJson);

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

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): MsgLobbyGetBadgeSummary {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new MsgLobbyGetBadgeSummary();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setC($Message$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$C.decode(reader, reader.uint32()));
                    break;

                case 2:
                    msg.setS($Message$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$S.decode(reader, reader.uint32()));
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): MsgLobbyGetBadgeSummary {
        return MsgLobbyGetBadgeSummary.decode(this.encode());
    }

    public override getSchemaName(): "MsgLobbyGetBadgeSummary" {
        return "MsgLobbyGetBadgeSummary";
    }

    public checkHasC(): boolean {
        return this._c != null;
    }
    public getC(): $Message$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$C | null | undefined {
        return this._c;
    }
    public setC(value: $Message$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$C | null | undefined): void {
        this._c = value;
    }
    public createIfNotExistsC(): $Message$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$C {
        return this._c ??= new $Message$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$C();
    }

    public checkHasS(): boolean {
        return this._s != null;
    }
    public getS(): $Message$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$S | null | undefined {
        return this._s;
    }
    public setS(value: $Message$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$S | null | undefined): void {
        this._s = value;
    }
    public createIfNotExistsS(): $Message$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$S {
        return this._s ??= new $Message$CommonProto$NetMessage$MsgLobbyGetBadgeSummary$S();
    }
}
