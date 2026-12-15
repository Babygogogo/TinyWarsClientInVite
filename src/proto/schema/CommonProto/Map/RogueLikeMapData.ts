import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { RlwDifficultyRuleData as $Message$CommonProto$Map$RlwDifficultyRuleData, type RlwDifficultyRuleDataJson as $Json$CommonProto$Map$RlwDifficultyRuleData } from "./RlwDifficultyRuleData.js";

export interface RogueLikeMapDataJson extends $ProtoSchemaJsonBase {
    rlwCampaignId?: number | null | undefined;
    levelId?: number | null | undefined;
    revision?: number | null | undefined;
    difficultyRuleArray: $Json$CommonProto$Map$RlwDifficultyRuleData[];
}

export class RogueLikeMapData extends $ProtoSchemaBase {
    private _rlwCampaignId?: number | null | undefined;
    private _levelId?: number | null | undefined;
    private _revision?: number | null | undefined;
    private _difficultyRuleArray: $Message$CommonProto$Map$RlwDifficultyRuleData[] = [];

    public static fromJson(obj: RogueLikeMapDataJson): RogueLikeMapData {
        return new RogueLikeMapData().loadJson(obj);
    }
    public override loadJson(obj: RogueLikeMapDataJson): this {
        this.setRlwCampaignId(obj.rlwCampaignId);
        this.setLevelId(obj.levelId);
        this.setRevision(obj.revision);
        this.setDifficultyRuleArray(obj.difficultyRuleArray?.map(v => $Message$CommonProto$Map$RlwDifficultyRuleData.fromJson(v)) ?? []);
        return this;
    }
    public override toJson(obj?: RogueLikeMapDataJson): RogueLikeMapDataJson {
        obj ??= ({} as RogueLikeMapDataJson);

        {
            const value = this.getRlwCampaignId();
            (value != null) && (obj.rlwCampaignId = value);
        }

        {
            const value = this.getLevelId();
            (value != null) && (obj.levelId = value);
        }

        {
            const value = this.getRevision();
            (value != null) && (obj.revision = value);
        }

        {
            obj.difficultyRuleArray = this.getDifficultyRuleArray().map(v => v.toJson());
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getRlwCampaignId();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getLevelId();
            if ((value != null) && (value != 0)) {
                writer.uint32(16).int32(value);
            }
        }

        {
            const value = this.getRevision();
            if ((value != null) && (value != 0)) {
                writer.uint32(24).int32(value);
            }
        }

        {
            const value = this.getDifficultyRuleArray();
            const length = value.length;
            if (length) {
                for (let i = 0; i < length; ++i) {
                    value[i]!.toWriter(writer.uint32(34).fork()).ldelim();
                }
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): RogueLikeMapData {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new RogueLikeMapData();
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
                    msg.setRevision(reader.int32());
                    break;

                case 4:
                    {
                        const arr = msg._difficultyRuleArray;
                        arr.push($Message$CommonProto$Map$RlwDifficultyRuleData.decode(reader, reader.uint32()));
                    }
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): RogueLikeMapData {
        return RogueLikeMapData.decode(this.encode());
    }

    public override getSchemaName(): "RogueLikeMapData" {
        return "RogueLikeMapData";
    }

    public checkHasRlwCampaignId(): boolean {
        return this._rlwCampaignId != null;
    }
    public getRlwCampaignId(): number {
        return this._rlwCampaignId ?? 0;
    }
    public setRlwCampaignId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._rlwCampaignId = null;
        } else {
            this._rlwCampaignId = value;
        }
    }

    public checkHasLevelId(): boolean {
        return this._levelId != null;
    }
    public getLevelId(): number {
        return this._levelId ?? 0;
    }
    public setLevelId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._levelId = null;
        } else {
            this._levelId = value;
        }
    }

    public checkHasRevision(): boolean {
        return this._revision != null;
    }
    public getRevision(): number {
        return this._revision ?? 0;
    }
    public setRevision(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._revision = null;
        } else {
            this._revision = value;
        }
    }

    public getDifficultyRuleArray(): $Message$CommonProto$Map$RlwDifficultyRuleData[] {
        return this._difficultyRuleArray;
    }
    public setDifficultyRuleArray(value: $Message$CommonProto$Map$RlwDifficultyRuleData[]): void {
        this._difficultyRuleArray = value;
    }
}
