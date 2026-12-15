import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";
import { RlwDifficultyPlayerTalentData as $Message$CommonProto$Map$RlwDifficultyPlayerTalentData, type RlwDifficultyPlayerTalentDataJson as $Json$CommonProto$Map$RlwDifficultyPlayerTalentData } from "./RlwDifficultyPlayerTalentData.js";

export interface RlwDifficultyRuleDataJson extends $ProtoSchemaJsonBase {
    difficultyId?: number | null | undefined;
    templateWarRuleId?: number | null | undefined;
    standardTurns?: number | null | undefined;
    standardOperationsCount?: number | null | undefined;
    scoreMultiplierPct?: number | null | undefined;
    guaranteedScore?: number | null | undefined;
    rewardRarityWeightMultipliers: number[];
    shopRarityWeightMultipliers: number[];
    playerTalentArray: $Json$CommonProto$Map$RlwDifficultyPlayerTalentData[];
    postBattleTalentDrawCount?: number | null | undefined;
    postBattleTalentChoiceCount?: number | null | undefined;
    postBattleSkipRewardGold?: number | null | undefined;
    shopTalentSlotCount?: number | null | undefined;
}

export class RlwDifficultyRuleData extends $ProtoSchemaBase {
    private _difficultyId?: number | null | undefined;
    private _templateWarRuleId?: number | null | undefined;
    private _standardTurns?: number | null | undefined;
    private _standardOperationsCount?: number | null | undefined;
    private _scoreMultiplierPct?: number | null | undefined;
    private _guaranteedScore?: number | null | undefined;
    private _rewardRarityWeightMultipliers: number[] = [];
    private _shopRarityWeightMultipliers: number[] = [];
    private _playerTalentArray: $Message$CommonProto$Map$RlwDifficultyPlayerTalentData[] = [];
    private _postBattleTalentDrawCount?: number | null | undefined;
    private _postBattleTalentChoiceCount?: number | null | undefined;
    private _postBattleSkipRewardGold?: number | null | undefined;
    private _shopTalentSlotCount?: number | null | undefined;

    public static fromJson(obj: RlwDifficultyRuleDataJson): RlwDifficultyRuleData {
        return new RlwDifficultyRuleData().loadJson(obj);
    }
    public override loadJson(obj: RlwDifficultyRuleDataJson): this {
        this.setDifficultyId(obj.difficultyId);
        this.setTemplateWarRuleId(obj.templateWarRuleId);
        this.setStandardTurns(obj.standardTurns);
        this.setStandardOperationsCount(obj.standardOperationsCount);
        this.setScoreMultiplierPct(obj.scoreMultiplierPct);
        this.setGuaranteedScore(obj.guaranteedScore);
        this.setRewardRarityWeightMultipliers(obj.rewardRarityWeightMultipliers?.concat() ?? []);
        this.setShopRarityWeightMultipliers(obj.shopRarityWeightMultipliers?.concat() ?? []);
        this.setPlayerTalentArray(obj.playerTalentArray?.map(v => $Message$CommonProto$Map$RlwDifficultyPlayerTalentData.fromJson(v)) ?? []);
        this.setPostBattleTalentDrawCount(obj.postBattleTalentDrawCount);
        this.setPostBattleTalentChoiceCount(obj.postBattleTalentChoiceCount);
        this.setPostBattleSkipRewardGold(obj.postBattleSkipRewardGold);
        this.setShopTalentSlotCount(obj.shopTalentSlotCount);
        return this;
    }
    public override toJson(obj?: RlwDifficultyRuleDataJson): RlwDifficultyRuleDataJson {
        obj ??= ({} as RlwDifficultyRuleDataJson);

        {
            const value = this.getDifficultyId();
            (value != null) && (obj.difficultyId = value);
        }

        {
            const value = this.getTemplateWarRuleId();
            (value != null) && (obj.templateWarRuleId = value);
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

        {
            obj.rewardRarityWeightMultipliers = this.getRewardRarityWeightMultipliers().concat();
        }

        {
            obj.shopRarityWeightMultipliers = this.getShopRarityWeightMultipliers().concat();
        }

        {
            obj.playerTalentArray = this.getPlayerTalentArray().map(v => v.toJson());
        }

        {
            const value = this.getPostBattleTalentDrawCount();
            (value != null) && (obj.postBattleTalentDrawCount = value);
        }

        {
            const value = this.getPostBattleTalentChoiceCount();
            (value != null) && (obj.postBattleTalentChoiceCount = value);
        }

        {
            const value = this.getPostBattleSkipRewardGold();
            (value != null) && (obj.postBattleSkipRewardGold = value);
        }

        {
            const value = this.getShopTalentSlotCount();
            (value != null) && (obj.shopTalentSlotCount = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getDifficultyId();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getTemplateWarRuleId();
            if ((value != null) && (value != 0)) {
                writer.uint32(16).int32(value);
            }
        }

        {
            const value = this.getStandardTurns();
            if ((value != null) && (value != 0)) {
                writer.uint32(24).int32(value);
            }
        }

        {
            const value = this.getStandardOperationsCount();
            if ((value != null) && (value != 0)) {
                writer.uint32(32).int32(value);
            }
        }

        {
            const value = this.getScoreMultiplierPct();
            if ((value != null) && (value != 0)) {
                writer.uint32(40).int32(value);
            }
        }

        {
            const value = this.getGuaranteedScore();
            if ((value != null) && (value != 0)) {
                writer.uint32(48).int32(value);
            }
        }

        {
            const value = this.getRewardRarityWeightMultipliers();
            const length = value.length;
            if (length) {
                writer.uint32(58).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getShopRarityWeightMultipliers();
            const length = value.length;
            if (length) {
                writer.uint32(66).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getPlayerTalentArray();
            const length = value.length;
            if (length) {
                for (let i = 0; i < length; ++i) {
                    value[i]!.toWriter(writer.uint32(74).fork()).ldelim();
                }
            }
        }

        {
            const value = this.getPostBattleTalentDrawCount();
            if (value != null) {
                writer.uint32(80).int32(value);
            }
        }

        {
            const value = this.getPostBattleTalentChoiceCount();
            if (value != null) {
                writer.uint32(88).int32(value);
            }
        }

        {
            const value = this.getPostBattleSkipRewardGold();
            if ((value != null) && (value != 0)) {
                writer.uint32(96).int32(value);
            }
        }

        {
            const value = this.getShopTalentSlotCount();
            if (value != null) {
                writer.uint32(104).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): RlwDifficultyRuleData {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new RlwDifficultyRuleData();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setDifficultyId(reader.int32());
                    break;

                case 2:
                    msg.setTemplateWarRuleId(reader.int32());
                    break;

                case 3:
                    msg.setStandardTurns(reader.int32());
                    break;

                case 4:
                    msg.setStandardOperationsCount(reader.int32());
                    break;

                case 5:
                    msg.setScoreMultiplierPct(reader.int32());
                    break;

                case 6:
                    msg.setGuaranteedScore(reader.int32());
                    break;

                case 7:
                    {
                        const arr = msg._rewardRarityWeightMultipliers;
                        if ((tag & 7) === 2) {
                            const end2 = reader.uint32() + reader.pos;
                            while (reader.pos < end2) {
                                arr.push(reader.int32());
                            }
                        } else {
                            arr.push(reader.int32());
                        }
                    }
                    break;

                case 8:
                    {
                        const arr = msg._shopRarityWeightMultipliers;
                        if ((tag & 7) === 2) {
                            const end2 = reader.uint32() + reader.pos;
                            while (reader.pos < end2) {
                                arr.push(reader.int32());
                            }
                        } else {
                            arr.push(reader.int32());
                        }
                    }
                    break;

                case 9:
                    {
                        const arr = msg._playerTalentArray;
                        arr.push($Message$CommonProto$Map$RlwDifficultyPlayerTalentData.decode(reader, reader.uint32()));
                    }
                    break;

                case 10:
                    msg.setPostBattleTalentDrawCount(reader.int32());
                    break;

                case 11:
                    msg.setPostBattleTalentChoiceCount(reader.int32());
                    break;

                case 12:
                    msg.setPostBattleSkipRewardGold(reader.int32());
                    break;

                case 13:
                    msg.setShopTalentSlotCount(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): RlwDifficultyRuleData {
        return RlwDifficultyRuleData.decode(this.encode());
    }

    public override getSchemaName(): "RlwDifficultyRuleData" {
        return "RlwDifficultyRuleData";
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

    public getRewardRarityWeightMultipliers(): number[] {
        return this._rewardRarityWeightMultipliers;
    }
    public setRewardRarityWeightMultipliers(value: number[]): void {
        this._rewardRarityWeightMultipliers = value;
    }

    public getShopRarityWeightMultipliers(): number[] {
        return this._shopRarityWeightMultipliers;
    }
    public setShopRarityWeightMultipliers(value: number[]): void {
        this._shopRarityWeightMultipliers = value;
    }

    public getPlayerTalentArray(): $Message$CommonProto$Map$RlwDifficultyPlayerTalentData[] {
        return this._playerTalentArray;
    }
    public setPlayerTalentArray(value: $Message$CommonProto$Map$RlwDifficultyPlayerTalentData[]): void {
        this._playerTalentArray = value;
    }

    public checkHasPostBattleTalentDrawCount(): boolean {
        return this._postBattleTalentDrawCount != null;
    }
    public getPostBattleTalentDrawCount(): number | null | undefined {
        return this._postBattleTalentDrawCount;
    }
    public setPostBattleTalentDrawCount(value: number | null | undefined): void {
        this._postBattleTalentDrawCount = value;
    }

    public checkHasPostBattleTalentChoiceCount(): boolean {
        return this._postBattleTalentChoiceCount != null;
    }
    public getPostBattleTalentChoiceCount(): number | null | undefined {
        return this._postBattleTalentChoiceCount;
    }
    public setPostBattleTalentChoiceCount(value: number | null | undefined): void {
        this._postBattleTalentChoiceCount = value;
    }

    public checkHasPostBattleSkipRewardGold(): boolean {
        return this._postBattleSkipRewardGold != null;
    }
    public getPostBattleSkipRewardGold(): number {
        return this._postBattleSkipRewardGold ?? 0;
    }
    public setPostBattleSkipRewardGold(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._postBattleSkipRewardGold = null;
        } else {
            this._postBattleSkipRewardGold = value;
        }
    }

    public checkHasShopTalentSlotCount(): boolean {
        return this._shopTalentSlotCount != null;
    }
    public getShopTalentSlotCount(): number | null | undefined {
        return this._shopTalentSlotCount;
    }
    public setShopTalentSlotCount(value: number | null | undefined): void {
        this._shopTalentSlotCount = value;
    }
}
