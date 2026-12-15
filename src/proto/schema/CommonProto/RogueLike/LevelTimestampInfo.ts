import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";

export interface LevelTimestampInfoJson extends $ProtoSchemaJsonBase {
    levelId?: number | null | undefined;
    timestamp?: number | null | undefined;
}

export class LevelTimestampInfo extends $ProtoSchemaBase {
    private _levelId?: number | null | undefined;
    private _timestamp?: number | null | undefined;

    public static fromJson(obj: LevelTimestampInfoJson): LevelTimestampInfo {
        return new LevelTimestampInfo().loadJson(obj);
    }
    public override loadJson(obj: LevelTimestampInfoJson): this {
        this.setLevelId(obj.levelId);
        this.setTimestamp(obj.timestamp);
        return this;
    }
    public override toJson(obj?: LevelTimestampInfoJson): LevelTimestampInfoJson {
        obj ??= ({} as LevelTimestampInfoJson);

        {
            const value = this.getLevelId();
            (value != null) && (obj.levelId = value);
        }

        {
            const value = this.getTimestamp();
            (value != null) && (obj.timestamp = value);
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
            const value = this.getTimestamp();
            if ((value != null) && (value != 0)) {
                writer.uint32(16).uint32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): LevelTimestampInfo {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new LevelTimestampInfo();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setLevelId(reader.int32());
                    break;

                case 2:
                    msg.setTimestamp(reader.uint32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): LevelTimestampInfo {
        return LevelTimestampInfo.decode(this.encode());
    }

    public override getSchemaName(): "LevelTimestampInfo" {
        return "LevelTimestampInfo";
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

    public checkHasTimestamp(): boolean {
        return this._timestamp != null;
    }
    public getTimestamp(): number {
        return this._timestamp ?? 0;
    }
    public setTimestamp(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._timestamp = null;
        } else {
            this._timestamp = value;
        }
    }
}
