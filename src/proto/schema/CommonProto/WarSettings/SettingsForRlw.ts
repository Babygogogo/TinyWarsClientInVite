import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";

export interface SettingsForRlwJson extends $ProtoSchemaJsonBase {
    levelId?: number | null | undefined;
    levelRevision?: number | null | undefined;
    warSignature?: string | null | undefined;
    totalScore?: number | null | undefined;
}

export class SettingsForRlw extends $ProtoSchemaBase {
    private _levelId?: number | null | undefined;
    private _levelRevision?: number | null | undefined;
    private _warSignature?: string | null | undefined;
    private _totalScore?: number | null | undefined;

    public static fromJson(obj: SettingsForRlwJson): SettingsForRlw {
        return new SettingsForRlw().loadJson(obj);
    }
    public override loadJson(obj: SettingsForRlwJson): this {
        this.setLevelId(obj.levelId);
        this.setLevelRevision(obj.levelRevision);
        this.setWarSignature(obj.warSignature);
        this.setTotalScore(obj.totalScore);
        return this;
    }
    public override toJson(obj?: SettingsForRlwJson): SettingsForRlwJson {
        obj ??= ({} as SettingsForRlwJson);

        {
            const value = this.getLevelId();
            (value != null) && (obj.levelId = value);
        }

        {
            const value = this.getLevelRevision();
            (value != null) && (obj.levelRevision = value);
        }

        {
            const value = this.getWarSignature();
            (value != null) && (obj.warSignature = value);
        }

        {
            const value = this.getTotalScore();
            (value != null) && (obj.totalScore = value);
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
            const value = this.getWarSignature();
            if (value != null) {
                writer.uint32(26).string(value);
            }
        }

        {
            const value = this.getTotalScore();
            if (value != null) {
                writer.uint32(80).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): SettingsForRlw {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new SettingsForRlw();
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
                    msg.setWarSignature(reader.string());
                    break;

                case 10:
                    msg.setTotalScore(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): SettingsForRlw {
        return SettingsForRlw.decode(this.encode());
    }

    public override getSchemaName(): "SettingsForRlw" {
        return "SettingsForRlw";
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

    public checkHasWarSignature(): boolean {
        return this._warSignature != null;
    }
    public getWarSignature(): string | null | undefined {
        return this._warSignature;
    }
    public setWarSignature(value: string | null | undefined): void {
        this._warSignature = value;
    }

    public checkHasTotalScore(): boolean {
        return this._totalScore != null;
    }
    public getTotalScore(): number | null | undefined {
        return this._totalScore;
    }
    public setTotalScore(value: number | null | undefined): void {
        this._totalScore = value;
    }
}
