import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";

export interface RlwLevelStageDataJson extends $ProtoSchemaJsonBase {
    levelId?: number | null | undefined;
    stageIndex?: number | null | undefined;
}

export class RlwLevelStageData extends $ProtoSchemaBase {
    private _levelId?: number | null | undefined;
    private _stageIndex?: number | null | undefined;

    public static fromJson(obj: RlwLevelStageDataJson): RlwLevelStageData {
        return new RlwLevelStageData().loadJson(obj);
    }
    public override loadJson(obj: RlwLevelStageDataJson): this {
        this.setLevelId(obj.levelId);
        this.setStageIndex(obj.stageIndex);
        return this;
    }
    public override toJson(obj?: RlwLevelStageDataJson): RlwLevelStageDataJson {
        obj ??= ({} as RlwLevelStageDataJson);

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
            const value = this.getLevelId();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getStageIndex();
            if ((value != null) && (value != 0)) {
                writer.uint32(16).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): RlwLevelStageData {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new RlwLevelStageData();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setLevelId(reader.int32());
                    break;

                case 2:
                    msg.setStageIndex(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): RlwLevelStageData {
        return RlwLevelStageData.decode(this.encode());
    }

    public override getSchemaName(): "RlwLevelStageData" {
        return "RlwLevelStageData";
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

    public checkHasStageIndex(): boolean {
        return this._stageIndex != null;
    }
    public getStageIndex(): number {
        return this._stageIndex ?? 0;
    }
    public setStageIndex(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._stageIndex = null;
        } else {
            this._stageIndex = value;
        }
    }
}
