import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { ExtraDataForPlayerClaimTalentDraw as $Message$CommonProto$WarOperation$WoPlayerClaimTalentDraw$ExtraDataForPlayerClaimTalentDraw, type ExtraDataForPlayerClaimTalentDrawJson as $Json$CommonProto$WarOperation$WoPlayerClaimTalentDraw$ExtraDataForPlayerClaimTalentDraw } from "./WoPlayerClaimTalentDraw/ExtraDataForPlayerClaimTalentDraw.js";

export interface WoPlayerClaimTalentDrawJson extends $ProtoSchemaJsonBase {
    talentId?: number | null | undefined;
    extraData?: $Json$CommonProto$WarOperation$WoPlayerClaimTalentDraw$ExtraDataForPlayerClaimTalentDraw | null | undefined;
}

export class WoPlayerClaimTalentDraw extends $ProtoSchemaBase {
    private _talentId?: number | null | undefined;
    private _extraData?: $Message$CommonProto$WarOperation$WoPlayerClaimTalentDraw$ExtraDataForPlayerClaimTalentDraw | null | undefined;

    public static fromJson(obj: WoPlayerClaimTalentDrawJson): WoPlayerClaimTalentDraw {
        return new WoPlayerClaimTalentDraw().loadJson(obj);
    }
    public override loadJson(obj: WoPlayerClaimTalentDrawJson): this {
        this.setTalentId(obj.talentId);
        this.setExtraData(obj.extraData != null ? $Message$CommonProto$WarOperation$WoPlayerClaimTalentDraw$ExtraDataForPlayerClaimTalentDraw.fromJson(obj.extraData) : null);
        return this;
    }
    public override toJson(obj?: WoPlayerClaimTalentDrawJson): WoPlayerClaimTalentDrawJson {
        obj ??= ({} as WoPlayerClaimTalentDrawJson);

        {
            const value = this.getTalentId();
            (value != null) && (obj.talentId = value);
        }

        {
            const value = this.getExtraData();
            (value != null) && (obj.extraData = value.toJson());
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getTalentId();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getExtraData();
            if (value != null) {
                value.toWriter(writer.uint32(18).fork()).ldelim();
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): WoPlayerClaimTalentDraw {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new WoPlayerClaimTalentDraw();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setTalentId(reader.int32());
                    break;

                case 2:
                    msg.setExtraData($Message$CommonProto$WarOperation$WoPlayerClaimTalentDraw$ExtraDataForPlayerClaimTalentDraw.decode(reader, reader.uint32()));
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): WoPlayerClaimTalentDraw {
        return WoPlayerClaimTalentDraw.decode(this.encode());
    }

    public override getSchemaName(): "WoPlayerClaimTalentDraw" {
        return "WoPlayerClaimTalentDraw";
    }

    public checkHasTalentId(): boolean {
        return this._talentId != null;
    }
    public getTalentId(): number {
        return this._talentId ?? 0;
    }
    public setTalentId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._talentId = null;
        } else {
            this._talentId = value;
        }
    }

    public checkHasExtraData(): boolean {
        return this._extraData != null;
    }
    public getExtraData(): $Message$CommonProto$WarOperation$WoPlayerClaimTalentDraw$ExtraDataForPlayerClaimTalentDraw | null | undefined {
        return this._extraData;
    }
    public setExtraData(value: $Message$CommonProto$WarOperation$WoPlayerClaimTalentDraw$ExtraDataForPlayerClaimTalentDraw | null | undefined): void {
        this._extraData = value;
    }
    public createIfNotExistsExtraData(): $Message$CommonProto$WarOperation$WoPlayerClaimTalentDraw$ExtraDataForPlayerClaimTalentDraw {
        return this._extraData ??= new $Message$CommonProto$WarOperation$WoPlayerClaimTalentDraw$ExtraDataForPlayerClaimTalentDraw();
    }
}
