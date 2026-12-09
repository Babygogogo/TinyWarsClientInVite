import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../$runtime.js";
import { CommonExtraDataForWarOperation as $Message$CommonProto$Structure$CommonExtraDataForWarOperation, type CommonExtraDataForWarOperationJson as $Json$CommonProto$Structure$CommonExtraDataForWarOperation } from "../../Structure/CommonExtraDataForWarOperation.js";

export interface ExtraDataForPlayerClaimTalentDrawJson extends $ProtoSchemaJsonBase {
    commonExtraData?: $Json$CommonProto$Structure$CommonExtraDataForWarOperation | null | undefined;
    talentId?: number | null | undefined;
}

export class ExtraDataForPlayerClaimTalentDraw extends $ProtoSchemaBase {
    private _commonExtraData?: $Message$CommonProto$Structure$CommonExtraDataForWarOperation | null | undefined;
    private _talentId?: number | null | undefined;

    public static fromJson(obj: ExtraDataForPlayerClaimTalentDrawJson): ExtraDataForPlayerClaimTalentDraw {
        return new ExtraDataForPlayerClaimTalentDraw().loadJson(obj);
    }
    public override loadJson(obj: ExtraDataForPlayerClaimTalentDrawJson): this {
        this.setCommonExtraData(obj.commonExtraData != null ? $Message$CommonProto$Structure$CommonExtraDataForWarOperation.fromJson(obj.commonExtraData) : null);
        this.setTalentId(obj.talentId);
        return this;
    }
    public override toJson(obj?: ExtraDataForPlayerClaimTalentDrawJson): ExtraDataForPlayerClaimTalentDrawJson {
        obj ??= ({} as ExtraDataForPlayerClaimTalentDrawJson);

        {
            const value = this.getCommonExtraData();
            (value != null) && (obj.commonExtraData = value.toJson());
        }

        {
            const value = this.getTalentId();
            (value != null) && (obj.talentId = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getCommonExtraData();
            if (value != null) {
                value.toWriter(writer.uint32(10).fork()).ldelim();
            }
        }

        {
            const value = this.getTalentId();
            if ((value != null) && (value != 0)) {
                writer.uint32(16).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): ExtraDataForPlayerClaimTalentDraw {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new ExtraDataForPlayerClaimTalentDraw();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setCommonExtraData($Message$CommonProto$Structure$CommonExtraDataForWarOperation.decode(reader, reader.uint32()));
                    break;

                case 2:
                    msg.setTalentId(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): ExtraDataForPlayerClaimTalentDraw {
        return ExtraDataForPlayerClaimTalentDraw.decode(this.encode());
    }

    public override getSchemaName(): "ExtraDataForPlayerClaimTalentDraw" {
        return "ExtraDataForPlayerClaimTalentDraw";
    }

    public checkHasCommonExtraData(): boolean {
        return this._commonExtraData != null;
    }
    public getCommonExtraData(): $Message$CommonProto$Structure$CommonExtraDataForWarOperation | null | undefined {
        return this._commonExtraData;
    }
    public setCommonExtraData(value: $Message$CommonProto$Structure$CommonExtraDataForWarOperation | null | undefined): void {
        this._commonExtraData = value;
    }
    public createIfNotExistsCommonExtraData(): $Message$CommonProto$Structure$CommonExtraDataForWarOperation {
        return this._commonExtraData ??= new $Message$CommonProto$Structure$CommonExtraDataForWarOperation();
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
}
