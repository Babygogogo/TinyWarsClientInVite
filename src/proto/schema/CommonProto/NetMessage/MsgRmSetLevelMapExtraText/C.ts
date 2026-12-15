import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../$runtime.js";
import { MapExtraText as $Message$CommonProto$Map$MapExtraText, type MapExtraTextJson as $Json$CommonProto$Map$MapExtraText } from "../../Map/MapExtraText.js";

export interface CJson extends $ProtoSchemaJsonBase {
    rlwCampaignId?: number | null | undefined;
    levelId?: number | null | undefined;
    mapExtraText?: $Json$CommonProto$Map$MapExtraText | null | undefined;
}

export class C extends $ProtoSchemaBase {
    private _rlwCampaignId?: number | null | undefined;
    private _levelId?: number | null | undefined;
    private _mapExtraText?: $Message$CommonProto$Map$MapExtraText | null | undefined;

    public static fromJson(obj: CJson): C {
        return new C().loadJson(obj);
    }
    public override loadJson(obj: CJson): this {
        this.setRlwCampaignId(obj.rlwCampaignId);
        this.setLevelId(obj.levelId);
        this.setMapExtraText(obj.mapExtraText != null ? $Message$CommonProto$Map$MapExtraText.fromJson(obj.mapExtraText) : null);
        return this;
    }
    public override toJson(obj?: CJson): CJson {
        obj ??= ({} as CJson);

        {
            const value = this.getRlwCampaignId();
            (value != null) && (obj.rlwCampaignId = value);
        }

        {
            const value = this.getLevelId();
            (value != null) && (obj.levelId = value);
        }

        {
            const value = this.getMapExtraText();
            (value != null) && (obj.mapExtraText = value.toJson());
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getRlwCampaignId();
            if (value != null) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getLevelId();
            if (value != null) {
                writer.uint32(16).int32(value);
            }
        }

        {
            const value = this.getMapExtraText();
            if (value != null) {
                value.toWriter(writer.uint32(26).fork()).ldelim();
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): C {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new C();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setRlwCampaignId(reader.int32());
                    break;

                case 2:
                    msg.setLevelId(reader.int32());
                    break;

                case 3:
                    msg.setMapExtraText($Message$CommonProto$Map$MapExtraText.decode(reader, reader.uint32()));
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): C {
        return C.decode(this.encode());
    }

    public override getSchemaName(): "C" {
        return "C";
    }

    public checkHasRlwCampaignId(): boolean {
        return this._rlwCampaignId != null;
    }
    public getRlwCampaignId(): number | null | undefined {
        return this._rlwCampaignId;
    }
    public setRlwCampaignId(value: number | null | undefined): void {
        this._rlwCampaignId = value;
    }

    public checkHasLevelId(): boolean {
        return this._levelId != null;
    }
    public getLevelId(): number | null | undefined {
        return this._levelId;
    }
    public setLevelId(value: number | null | undefined): void {
        this._levelId = value;
    }

    public checkHasMapExtraText(): boolean {
        return this._mapExtraText != null;
    }
    public getMapExtraText(): $Message$CommonProto$Map$MapExtraText | null | undefined {
        return this._mapExtraText;
    }
    public setMapExtraText(value: $Message$CommonProto$Map$MapExtraText | null | undefined): void {
        this._mapExtraText = value;
    }
    public createIfNotExistsMapExtraText(): $Message$CommonProto$Map$MapExtraText {
        return this._mapExtraText ??= new $Message$CommonProto$Map$MapExtraText();
    }
}
