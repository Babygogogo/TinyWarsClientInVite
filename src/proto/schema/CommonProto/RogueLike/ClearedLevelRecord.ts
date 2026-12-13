import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";

export interface ClearedLevelRecordJson extends $ProtoSchemaJsonBase {
    levelId?: number | null | undefined;
    levelRevision?: number | null | undefined;
    difficultyId?: number | null | undefined;
    score?: number | null | undefined;
    initialGold?: number | null | undefined;
}

export class ClearedLevelRecord extends $ProtoSchemaBase {
    private _levelId?: number | null | undefined;
    private _levelRevision?: number | null | undefined;
    private _difficultyId?: number | null | undefined;
    private _score?: number | null | undefined;
    private _initialGold?: number | null | undefined;

    public static fromJson(obj: ClearedLevelRecordJson): ClearedLevelRecord {
        return new ClearedLevelRecord().loadJson(obj);
    }
    public override loadJson(obj: ClearedLevelRecordJson): this {
        this.setLevelId(obj.levelId);
        this.setLevelRevision(obj.levelRevision);
        this.setDifficultyId(obj.difficultyId);
        this.setScore(obj.score);
        this.setInitialGold(obj.initialGold);
        return this;
    }
    public override toJson(obj?: ClearedLevelRecordJson): ClearedLevelRecordJson {
        obj ??= ({} as ClearedLevelRecordJson);

        {
            const value = this.getLevelId();
            (value != null) && (obj.levelId = value);
        }

        {
            const value = this.getLevelRevision();
            (value != null) && (obj.levelRevision = value);
        }

        {
            const value = this.getDifficultyId();
            (value != null) && (obj.difficultyId = value);
        }

        {
            const value = this.getScore();
            (value != null) && (obj.score = value);
        }

        {
            const value = this.getInitialGold();
            (value != null) && (obj.initialGold = value);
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
            const value = this.getLevelRevision();
            if ((value != null) && (value != 0)) {
                writer.uint32(16).int32(value);
            }
        }

        {
            const value = this.getDifficultyId();
            if ((value != null) && (value != 0)) {
                writer.uint32(24).int32(value);
            }
        }

        {
            const value = this.getScore();
            if ((value != null) && (value != 0)) {
                writer.uint32(32).int32(value);
            }
        }

        {
            const value = this.getInitialGold();
            if ((value != null) && (value != 0)) {
                writer.uint32(40).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): ClearedLevelRecord {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new ClearedLevelRecord();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setLevelId(reader.int32());
                    break;

                case 2:
                    msg.setLevelRevision(reader.int32());
                    break;

                case 3:
                    msg.setDifficultyId(reader.int32());
                    break;

                case 4:
                    msg.setScore(reader.int32());
                    break;

                case 5:
                    msg.setInitialGold(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): ClearedLevelRecord {
        return ClearedLevelRecord.decode(this.encode());
    }

    public override getSchemaName(): "ClearedLevelRecord" {
        return "ClearedLevelRecord";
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

    public checkHasLevelRevision(): boolean {
        return this._levelRevision != null;
    }
    public getLevelRevision(): number {
        return this._levelRevision ?? 0;
    }
    public setLevelRevision(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._levelRevision = null;
        } else {
            this._levelRevision = value;
        }
    }

    public checkHasDifficultyId(): boolean {
        return this._difficultyId != null;
    }
    public getDifficultyId(): number {
        return this._difficultyId ?? 0;
    }
    public setDifficultyId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._difficultyId = null;
        } else {
            this._difficultyId = value;
        }
    }

    public checkHasScore(): boolean {
        return this._score != null;
    }
    public getScore(): number {
        return this._score ?? 0;
    }
    public setScore(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._score = null;
        } else {
            this._score = value;
        }
    }

    public checkHasInitialGold(): boolean {
        return this._initialGold != null;
    }
    public getInitialGold(): number {
        return this._initialGold ?? 0;
    }
    public setInitialGold(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._initialGold = null;
        } else {
            this._initialGold = value;
        }
    }
}
