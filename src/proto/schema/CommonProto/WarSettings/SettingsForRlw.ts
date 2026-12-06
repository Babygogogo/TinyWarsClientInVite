import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";

export interface SettingsForRlwJson extends $ProtoSchemaJsonBase {
    levelId?: number | null | undefined;
    levelRevision?: number | null | undefined;
    warSignature?: string | null | undefined;
    rlwCampaignId?: number | null | undefined;
    difficultyId?: number | null | undefined;
    templateWarRuleId?: number | null | undefined;
    attemptIndex?: number | null | undefined;
    totalScore?: number | null | undefined;
    standardTurns?: number | null | undefined;
    standardOperationsCount?: number | null | undefined;
    scoreMultiplierPct?: number | null | undefined;
    guaranteedScore?: number | null | undefined;
}

export class SettingsForRlw extends $ProtoSchemaBase {
    private _levelId?: number | null | undefined;
    private _levelRevision?: number | null | undefined;
    private _warSignature?: string | null | undefined;
    private _rlwCampaignId?: number | null | undefined;
    private _difficultyId?: number | null | undefined;
    private _templateWarRuleId?: number | null | undefined;
    private _attemptIndex?: number | null | undefined;
    private _totalScore?: number | null | undefined;
    private _standardTurns?: number | null | undefined;
    private _standardOperationsCount?: number | null | undefined;
    private _scoreMultiplierPct?: number | null | undefined;
    private _guaranteedScore?: number | null | undefined;

    public static fromJson(obj: SettingsForRlwJson): SettingsForRlw {
        return new SettingsForRlw().loadJson(obj);
    }
    public override loadJson(obj: SettingsForRlwJson): this {
        this.setLevelId(obj.levelId);
        this.setLevelRevision(obj.levelRevision);
        this.setWarSignature(obj.warSignature);
        this.setRlwCampaignId(obj.rlwCampaignId);
        this.setDifficultyId(obj.difficultyId);
        this.setTemplateWarRuleId(obj.templateWarRuleId);
        this.setAttemptIndex(obj.attemptIndex);
        this.setTotalScore(obj.totalScore);
        this.setStandardTurns(obj.standardTurns);
        this.setStandardOperationsCount(obj.standardOperationsCount);
        this.setScoreMultiplierPct(obj.scoreMultiplierPct);
        this.setGuaranteedScore(obj.guaranteedScore);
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
            const value = this.getRlwCampaignId();
            (value != null) && (obj.rlwCampaignId = value);
        }

        {
            const value = this.getDifficultyId();
            (value != null) && (obj.difficultyId = value);
        }

        {
            const value = this.getTemplateWarRuleId();
            (value != null) && (obj.templateWarRuleId = value);
        }

        {
            const value = this.getAttemptIndex();
            (value != null) && (obj.attemptIndex = value);
        }

        {
            const value = this.getTotalScore();
            (value != null) && (obj.totalScore = value);
        }

        {
            const value = this.getStandardTurns();
            (value != null) && (obj.standardTurns = value);
        }

        {
            const value = this.getStandardOperationsCount();
            (value != null) && (obj.standardOperationsCount = value);
        }

        {
            const value = this.getScoreMultiplierPct();
            (value != null) && (obj.scoreMultiplierPct = value);
        }

        {
            const value = this.getGuaranteedScore();
            (value != null) && (obj.guaranteedScore = value);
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
            const value = this.getRlwCampaignId();
            if ((value != null) && (value != 0)) {
                writer.uint32(32).int32(value);
            }
        }

        {
            const value = this.getDifficultyId();
            if ((value != null) && (value != 0)) {
                writer.uint32(40).int32(value);
            }
        }

        {
            const value = this.getTemplateWarRuleId();
            if ((value != null) && (value != 0)) {
                writer.uint32(48).int32(value);
            }
        }

        {
            const value = this.getAttemptIndex();
            if ((value != null) && (value != 0)) {
                writer.uint32(56).int32(value);
            }
        }

        {
            const value = this.getTotalScore();
            if (value != null) {
                writer.uint32(80).int32(value);
            }
        }

        {
            const value = this.getStandardTurns();
            if ((value != null) && (value != 0)) {
                writer.uint32(88).int32(value);
            }
        }

        {
            const value = this.getStandardOperationsCount();
            if ((value != null) && (value != 0)) {
                writer.uint32(96).int32(value);
            }
        }

        {
            const value = this.getScoreMultiplierPct();
            if ((value != null) && (value != 0)) {
                writer.uint32(104).int32(value);
            }
        }

        {
            const value = this.getGuaranteedScore();
            if ((value != null) && (value != 0)) {
                writer.uint32(112).int32(value);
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

                case 4:
                    msg.setRlwCampaignId(reader.int32());
                    break;

                case 5:
                    msg.setDifficultyId(reader.int32());
                    break;

                case 6:
                    msg.setTemplateWarRuleId(reader.int32());
                    break;

                case 7:
                    msg.setAttemptIndex(reader.int32());
                    break;

                case 10:
                    msg.setTotalScore(reader.int32());
                    break;

                case 11:
                    msg.setStandardTurns(reader.int32());
                    break;

                case 12:
                    msg.setStandardOperationsCount(reader.int32());
                    break;

                case 13:
                    msg.setScoreMultiplierPct(reader.int32());
                    break;

                case 14:
                    msg.setGuaranteedScore(reader.int32());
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

    public checkHasTemplateWarRuleId(): boolean {
        return this._templateWarRuleId != null;
    }
    public getTemplateWarRuleId(): number {
        return this._templateWarRuleId ?? 0;
    }
    public setTemplateWarRuleId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._templateWarRuleId = null;
        } else {
            this._templateWarRuleId = value;
        }
    }

    public checkHasAttemptIndex(): boolean {
        return this._attemptIndex != null;
    }
    public getAttemptIndex(): number {
        return this._attemptIndex ?? 0;
    }
    public setAttemptIndex(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._attemptIndex = null;
        } else {
            this._attemptIndex = value;
        }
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

    public checkHasStandardTurns(): boolean {
        return this._standardTurns != null;
    }
    public getStandardTurns(): number {
        return this._standardTurns ?? 0;
    }
    public setStandardTurns(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._standardTurns = null;
        } else {
            this._standardTurns = value;
        }
    }

    public checkHasStandardOperationsCount(): boolean {
        return this._standardOperationsCount != null;
    }
    public getStandardOperationsCount(): number {
        return this._standardOperationsCount ?? 0;
    }
    public setStandardOperationsCount(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._standardOperationsCount = null;
        } else {
            this._standardOperationsCount = value;
        }
    }

    public checkHasScoreMultiplierPct(): boolean {
        return this._scoreMultiplierPct != null;
    }
    public getScoreMultiplierPct(): number {
        return this._scoreMultiplierPct ?? 0;
    }
    public setScoreMultiplierPct(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._scoreMultiplierPct = null;
        } else {
            this._scoreMultiplierPct = value;
        }
    }

    public checkHasGuaranteedScore(): boolean {
        return this._guaranteedScore != null;
    }
    public getGuaranteedScore(): number {
        return this._guaranteedScore ?? 0;
    }
    public setGuaranteedScore(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._guaranteedScore = null;
        } else {
            this._guaranteedScore = value;
        }
    }
}
