import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../$runtime.js";
import { LanguageText as $Message$CommonProto$Structure$LanguageText, type LanguageTextJson as $Json$CommonProto$Structure$LanguageText } from "../../Structure/LanguageText.js";

export interface SJson extends $ProtoSchemaJsonBase {
    errorCode?: number | null | undefined;
    rlwCampaignId?: number | null | undefined;
    levelId?: number | null | undefined;
    mapNameArray: $Json$CommonProto$Structure$LanguageText[];
}

export class S extends $ProtoSchemaBase {
    private _errorCode?: number | null | undefined;
    private _rlwCampaignId?: number | null | undefined;
    private _levelId?: number | null | undefined;
    private _mapNameArray: $Message$CommonProto$Structure$LanguageText[] = [];

    public static fromJson(obj: SJson): S {
        return new S().loadJson(obj);
    }
    public override loadJson(obj: SJson): this {
        this.setErrorCode(obj.errorCode);
        this.setRlwCampaignId(obj.rlwCampaignId);
        this.setLevelId(obj.levelId);
        this.setMapNameArray(obj.mapNameArray?.map(v => $Message$CommonProto$Structure$LanguageText.fromJson(v)) ?? []);
        return this;
    }
    public override toJson(obj?: SJson): SJson {
        obj ??= ({} as SJson);

        {
            const value = this.getErrorCode();
            (value != null) && (obj.errorCode = value);
        }

        {
            const value = this.getRlwCampaignId();
            (value != null) && (obj.rlwCampaignId = value);
        }

        {
            const value = this.getLevelId();
            (value != null) && (obj.levelId = value);
        }

        {
            obj.mapNameArray = this.getMapNameArray().map(v => v.toJson());
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getErrorCode();
            if (value != null) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getRlwCampaignId();
            if (value != null) {
                writer.uint32(16).int32(value);
            }
        }

        {
            const value = this.getLevelId();
            if (value != null) {
                writer.uint32(24).int32(value);
            }
        }

        {
            const value = this.getMapNameArray();
            const length = value.length;
            if (length) {
                for (let i = 0; i < length; ++i) {
                    value[i]!.toWriter(writer.uint32(34).fork()).ldelim();
                }
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): S {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new S();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setErrorCode(reader.int32());
                    break;

                case 2:
                    msg.setRlwCampaignId(reader.int32());
                    break;

                case 3:
                    msg.setLevelId(reader.int32());
                    break;

                case 4:
                    {
                        const arr = msg._mapNameArray;
                        arr.push($Message$CommonProto$Structure$LanguageText.decode(reader, reader.uint32()));
                    }
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): S {
        return S.decode(this.encode());
    }

    public override getSchemaName(): "S" {
        return "S";
    }

    public checkHasErrorCode(): boolean {
        return this._errorCode != null;
    }
    public getErrorCode(): number | null | undefined {
        return this._errorCode;
    }
    public setErrorCode(value: number | null | undefined): void {
        this._errorCode = value;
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

    public getMapNameArray(): $Message$CommonProto$Structure$LanguageText[] {
        return this._mapNameArray;
    }
    public setMapNameArray(value: $Message$CommonProto$Structure$LanguageText[]): void {
        this._mapNameArray = value;
    }
}
