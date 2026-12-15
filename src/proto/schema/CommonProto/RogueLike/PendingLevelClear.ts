import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { OwnedTalentData as $Message$CommonProto$RogueLike$OwnedTalentData, type OwnedTalentDataJson as $Json$CommonProto$RogueLike$OwnedTalentData } from "./OwnedTalentData.js";

export interface PendingLevelClearJson extends $ProtoSchemaJsonBase {
    levelId?: number | null | undefined;
    levelRevision?: number | null | undefined;
    difficultyId?: number | null | undefined;
    score?: number | null | undefined;
    warSignature?: string | null | undefined;
    turns?: number | null | undefined;
    operationsCount?: number | null | undefined;
    gainedTalentArray: $Json$CommonProto$RogueLike$OwnedTalentData[];
}

export class PendingLevelClear extends $ProtoSchemaBase {
    private _levelId?: number | null | undefined;
    private _levelRevision?: number | null | undefined;
    private _difficultyId?: number | null | undefined;
    private _score?: number | null | undefined;
    private _warSignature?: string | null | undefined;
    private _turns?: number | null | undefined;
    private _operationsCount?: number | null | undefined;
    private _gainedTalentArray: $Message$CommonProto$RogueLike$OwnedTalentData[] = [];

    public static fromJson(obj: PendingLevelClearJson): PendingLevelClear {
        return new PendingLevelClear().loadJson(obj);
    }
    public override loadJson(obj: PendingLevelClearJson): this {
        this.setLevelId(obj.levelId);
        this.setLevelRevision(obj.levelRevision);
        this.setDifficultyId(obj.difficultyId);
        this.setScore(obj.score);
        this.setWarSignature(obj.warSignature);
        this.setTurns(obj.turns);
        this.setOperationsCount(obj.operationsCount);
        this.setGainedTalentArray(obj.gainedTalentArray?.map(v => $Message$CommonProto$RogueLike$OwnedTalentData.fromJson(v)) ?? []);
        return this;
    }
    public override toJson(obj?: PendingLevelClearJson): PendingLevelClearJson {
        obj ??= ({} as PendingLevelClearJson);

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
            const value = this.getWarSignature();
            (value != null) && (obj.warSignature = value);
        }

        {
            const value = this.getTurns();
            (value != null) && (obj.turns = value);
        }

        {
            const value = this.getOperationsCount();
            (value != null) && (obj.operationsCount = value);
        }

        {
            obj.gainedTalentArray = this.getGainedTalentArray().map(v => v.toJson());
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
            const value = this.getWarSignature();
            if (value != null) {
                writer.uint32(42).string(value);
            }
        }

        {
            const value = this.getTurns();
            if ((value != null) && (value != 0)) {
                writer.uint32(48).int32(value);
            }
        }

        {
            const value = this.getOperationsCount();
            if ((value != null) && (value != 0)) {
                writer.uint32(56).int32(value);
            }
        }

        {
            const value = this.getGainedTalentArray();
            const length = value.length;
            if (length) {
                for (let i = 0; i < length; ++i) {
                    value[i]!.toWriter(writer.uint32(66).fork()).ldelim();
                }
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): PendingLevelClear {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new PendingLevelClear();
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
                    msg.setWarSignature(reader.string());
                    break;

                case 6:
                    msg.setTurns(reader.int32());
                    break;

                case 7:
                    msg.setOperationsCount(reader.int32());
                    break;

                case 8:
                    {
                        const arr = msg._gainedTalentArray;
                        arr.push($Message$CommonProto$RogueLike$OwnedTalentData.decode(reader, reader.uint32()));
                    }
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): PendingLevelClear {
        return PendingLevelClear.decode(this.encode());
    }

    public override getSchemaName(): "PendingLevelClear" {
        return "PendingLevelClear";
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

    public checkHasWarSignature(): boolean {
        return this._warSignature != null;
    }
    public getWarSignature(): string | null | undefined {
        return this._warSignature;
    }
    public setWarSignature(value: string | null | undefined): void {
        this._warSignature = value;
    }

    public checkHasTurns(): boolean {
        return this._turns != null;
    }
    public getTurns(): number {
        return this._turns ?? 0;
    }
    public setTurns(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._turns = null;
        } else {
            this._turns = value;
        }
    }

    public checkHasOperationsCount(): boolean {
        return this._operationsCount != null;
    }
    public getOperationsCount(): number {
        return this._operationsCount ?? 0;
    }
    public setOperationsCount(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._operationsCount = null;
        } else {
            this._operationsCount = value;
        }
    }

    public getGainedTalentArray(): $Message$CommonProto$RogueLike$OwnedTalentData[] {
        return this._gainedTalentArray;
    }
    public setGainedTalentArray(value: $Message$CommonProto$RogueLike$OwnedTalentData[]): void {
        this._gainedTalentArray = value;
    }
}
