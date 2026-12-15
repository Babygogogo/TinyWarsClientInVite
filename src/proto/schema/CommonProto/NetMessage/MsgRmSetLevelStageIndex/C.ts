import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../$runtime.js";

export interface CJson extends $ProtoSchemaJsonBase {
    rlwCampaignId?: number | null | undefined;
    levelId?: number | null | undefined;
    stageIndex?: number | null | undefined;
}

export class C extends $ProtoSchemaBase {
    private _rlwCampaignId?: number | null | undefined;
    private _levelId?: number | null | undefined;
    private _stageIndex?: number | null | undefined;

    public static fromJson(obj: CJson): C {
        return new C().loadJson(obj);
    }
    public override loadJson(obj: CJson): this {
        this.setRlwCampaignId(obj.rlwCampaignId);
        this.setLevelId(obj.levelId);
        this.setStageIndex(obj.stageIndex);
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
            const value = this.getStageIndex();
            (value != null) && (obj.stageIndex = value);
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
            const value = this.getStageIndex();
            if (value != null) {
                writer.uint32(24).int32(value);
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
                    msg.setStageIndex(reader.int32());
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

    public checkHasStageIndex(): boolean {
        return this._stageIndex != null;
    }
    public getStageIndex(): number | null | undefined {
        return this._stageIndex;
    }
    public setStageIndex(value: number | null | undefined): void {
        this._stageIndex = value;
    }
}
