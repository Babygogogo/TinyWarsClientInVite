import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";

export interface RogueLikeGlobalCfgJson extends $ProtoSchemaJsonBase {
    postBattleTalentChoiceCount?: number | null | undefined;
    shopTalentSlotCount?: number | null | undefined;
    rerollBasePrice?: number | null | undefined;
    rerollPriceIncrement?: number | null | undefined;
    easyRewardRarityWeightMultipliers: number[];
    normalRewardRarityWeightMultipliers: number[];
    hardRewardRarityWeightMultipliers: number[];
    nightmareRewardRarityWeightMultipliers: number[];
    easyShopRarityWeightMultipliers: number[];
    normalShopRarityWeightMultipliers: number[];
    hardShopRarityWeightMultipliers: number[];
    nightmareShopRarityWeightMultipliers: number[];
}

export class RogueLikeGlobalCfg extends $ProtoSchemaBase {
    private _postBattleTalentChoiceCount?: number | null | undefined;
    private _shopTalentSlotCount?: number | null | undefined;
    private _rerollBasePrice?: number | null | undefined;
    private _rerollPriceIncrement?: number | null | undefined;
    private _easyRewardRarityWeightMultipliers: number[] = [];
    private _normalRewardRarityWeightMultipliers: number[] = [];
    private _hardRewardRarityWeightMultipliers: number[] = [];
    private _nightmareRewardRarityWeightMultipliers: number[] = [];
    private _easyShopRarityWeightMultipliers: number[] = [];
    private _normalShopRarityWeightMultipliers: number[] = [];
    private _hardShopRarityWeightMultipliers: number[] = [];
    private _nightmareShopRarityWeightMultipliers: number[] = [];

    public static fromJson(obj: RogueLikeGlobalCfgJson): RogueLikeGlobalCfg {
        return new RogueLikeGlobalCfg().loadJson(obj);
    }
    public override loadJson(obj: RogueLikeGlobalCfgJson): this {
        this.setPostBattleTalentChoiceCount(obj.postBattleTalentChoiceCount);
        this.setShopTalentSlotCount(obj.shopTalentSlotCount);
        this.setRerollBasePrice(obj.rerollBasePrice);
        this.setRerollPriceIncrement(obj.rerollPriceIncrement);
        this.setEasyRewardRarityWeightMultipliers(obj.easyRewardRarityWeightMultipliers?.concat() ?? []);
        this.setNormalRewardRarityWeightMultipliers(obj.normalRewardRarityWeightMultipliers?.concat() ?? []);
        this.setHardRewardRarityWeightMultipliers(obj.hardRewardRarityWeightMultipliers?.concat() ?? []);
        this.setNightmareRewardRarityWeightMultipliers(obj.nightmareRewardRarityWeightMultipliers?.concat() ?? []);
        this.setEasyShopRarityWeightMultipliers(obj.easyShopRarityWeightMultipliers?.concat() ?? []);
        this.setNormalShopRarityWeightMultipliers(obj.normalShopRarityWeightMultipliers?.concat() ?? []);
        this.setHardShopRarityWeightMultipliers(obj.hardShopRarityWeightMultipliers?.concat() ?? []);
        this.setNightmareShopRarityWeightMultipliers(obj.nightmareShopRarityWeightMultipliers?.concat() ?? []);
        return this;
    }
    public override toJson(obj?: RogueLikeGlobalCfgJson): RogueLikeGlobalCfgJson {
        obj ??= ({} as RogueLikeGlobalCfgJson);

        {
            const value = this.getPostBattleTalentChoiceCount();
            (value != null) && (obj.postBattleTalentChoiceCount = value);
        }

        {
            const value = this.getShopTalentSlotCount();
            (value != null) && (obj.shopTalentSlotCount = value);
        }

        {
            const value = this.getRerollBasePrice();
            (value != null) && (obj.rerollBasePrice = value);
        }

        {
            const value = this.getRerollPriceIncrement();
            (value != null) && (obj.rerollPriceIncrement = value);
        }

        {
            obj.easyRewardRarityWeightMultipliers = this.getEasyRewardRarityWeightMultipliers().concat();
        }

        {
            obj.normalRewardRarityWeightMultipliers = this.getNormalRewardRarityWeightMultipliers().concat();
        }

        {
            obj.hardRewardRarityWeightMultipliers = this.getHardRewardRarityWeightMultipliers().concat();
        }

        {
            obj.nightmareRewardRarityWeightMultipliers = this.getNightmareRewardRarityWeightMultipliers().concat();
        }

        {
            obj.easyShopRarityWeightMultipliers = this.getEasyShopRarityWeightMultipliers().concat();
        }

        {
            obj.normalShopRarityWeightMultipliers = this.getNormalShopRarityWeightMultipliers().concat();
        }

        {
            obj.hardShopRarityWeightMultipliers = this.getHardShopRarityWeightMultipliers().concat();
        }

        {
            obj.nightmareShopRarityWeightMultipliers = this.getNightmareShopRarityWeightMultipliers().concat();
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getPostBattleTalentChoiceCount();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getShopTalentSlotCount();
            if ((value != null) && (value != 0)) {
                writer.uint32(16).int32(value);
            }
        }

        {
            const value = this.getRerollBasePrice();
            if ((value != null) && (value != 0)) {
                writer.uint32(24).int32(value);
            }
        }

        {
            const value = this.getRerollPriceIncrement();
            if ((value != null) && (value != 0)) {
                writer.uint32(32).int32(value);
            }
        }

        {
            const value = this.getEasyRewardRarityWeightMultipliers();
            const length = value.length;
            if (length) {
                writer.uint32(82).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getNormalRewardRarityWeightMultipliers();
            const length = value.length;
            if (length) {
                writer.uint32(90).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getHardRewardRarityWeightMultipliers();
            const length = value.length;
            if (length) {
                writer.uint32(98).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getNightmareRewardRarityWeightMultipliers();
            const length = value.length;
            if (length) {
                writer.uint32(106).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getEasyShopRarityWeightMultipliers();
            const length = value.length;
            if (length) {
                writer.uint32(162).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getNormalShopRarityWeightMultipliers();
            const length = value.length;
            if (length) {
                writer.uint32(170).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getHardShopRarityWeightMultipliers();
            const length = value.length;
            if (length) {
                writer.uint32(178).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getNightmareShopRarityWeightMultipliers();
            const length = value.length;
            if (length) {
                writer.uint32(186).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): RogueLikeGlobalCfg {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new RogueLikeGlobalCfg();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setPostBattleTalentChoiceCount(reader.int32());
                    break;

                case 2:
                    msg.setShopTalentSlotCount(reader.int32());
                    break;

                case 3:
                    msg.setRerollBasePrice(reader.int32());
                    break;

                case 4:
                    msg.setRerollPriceIncrement(reader.int32());
                    break;

                case 10:
                    {
                        const arr = msg._easyRewardRarityWeightMultipliers;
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

                case 11:
                    {
                        const arr = msg._normalRewardRarityWeightMultipliers;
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

                case 12:
                    {
                        const arr = msg._hardRewardRarityWeightMultipliers;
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

                case 13:
                    {
                        const arr = msg._nightmareRewardRarityWeightMultipliers;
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

                case 20:
                    {
                        const arr = msg._easyShopRarityWeightMultipliers;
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

                case 21:
                    {
                        const arr = msg._normalShopRarityWeightMultipliers;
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

                case 22:
                    {
                        const arr = msg._hardShopRarityWeightMultipliers;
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

                case 23:
                    {
                        const arr = msg._nightmareShopRarityWeightMultipliers;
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

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): RogueLikeGlobalCfg {
        return RogueLikeGlobalCfg.decode(this.encode());
    }

    public override getSchemaName(): "RogueLikeGlobalCfg" {
        return "RogueLikeGlobalCfg";
    }

    public checkHasPostBattleTalentChoiceCount(): boolean {
        return this._postBattleTalentChoiceCount != null;
    }
    public getPostBattleTalentChoiceCount(): number {
        return this._postBattleTalentChoiceCount ?? 0;
    }
    public setPostBattleTalentChoiceCount(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._postBattleTalentChoiceCount = null;
        } else {
            this._postBattleTalentChoiceCount = value;
        }
    }

    public checkHasShopTalentSlotCount(): boolean {
        return this._shopTalentSlotCount != null;
    }
    public getShopTalentSlotCount(): number {
        return this._shopTalentSlotCount ?? 0;
    }
    public setShopTalentSlotCount(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._shopTalentSlotCount = null;
        } else {
            this._shopTalentSlotCount = value;
        }
    }

    public checkHasRerollBasePrice(): boolean {
        return this._rerollBasePrice != null;
    }
    public getRerollBasePrice(): number {
        return this._rerollBasePrice ?? 0;
    }
    public setRerollBasePrice(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._rerollBasePrice = null;
        } else {
            this._rerollBasePrice = value;
        }
    }

    public checkHasRerollPriceIncrement(): boolean {
        return this._rerollPriceIncrement != null;
    }
    public getRerollPriceIncrement(): number {
        return this._rerollPriceIncrement ?? 0;
    }
    public setRerollPriceIncrement(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._rerollPriceIncrement = null;
        } else {
            this._rerollPriceIncrement = value;
        }
    }

    public getEasyRewardRarityWeightMultipliers(): number[] {
        return this._easyRewardRarityWeightMultipliers;
    }
    public setEasyRewardRarityWeightMultipliers(value: number[]): void {
        this._easyRewardRarityWeightMultipliers = value;
    }

    public getNormalRewardRarityWeightMultipliers(): number[] {
        return this._normalRewardRarityWeightMultipliers;
    }
    public setNormalRewardRarityWeightMultipliers(value: number[]): void {
        this._normalRewardRarityWeightMultipliers = value;
    }

    public getHardRewardRarityWeightMultipliers(): number[] {
        return this._hardRewardRarityWeightMultipliers;
    }
    public setHardRewardRarityWeightMultipliers(value: number[]): void {
        this._hardRewardRarityWeightMultipliers = value;
    }

    public getNightmareRewardRarityWeightMultipliers(): number[] {
        return this._nightmareRewardRarityWeightMultipliers;
    }
    public setNightmareRewardRarityWeightMultipliers(value: number[]): void {
        this._nightmareRewardRarityWeightMultipliers = value;
    }

    public getEasyShopRarityWeightMultipliers(): number[] {
        return this._easyShopRarityWeightMultipliers;
    }
    public setEasyShopRarityWeightMultipliers(value: number[]): void {
        this._easyShopRarityWeightMultipliers = value;
    }

    public getNormalShopRarityWeightMultipliers(): number[] {
        return this._normalShopRarityWeightMultipliers;
    }
    public setNormalShopRarityWeightMultipliers(value: number[]): void {
        this._normalShopRarityWeightMultipliers = value;
    }

    public getHardShopRarityWeightMultipliers(): number[] {
        return this._hardShopRarityWeightMultipliers;
    }
    public setHardShopRarityWeightMultipliers(value: number[]): void {
        this._hardShopRarityWeightMultipliers = value;
    }

    public getNightmareShopRarityWeightMultipliers(): number[] {
        return this._nightmareShopRarityWeightMultipliers;
    }
    public setNightmareShopRarityWeightMultipliers(value: number[]): void {
        this._nightmareShopRarityWeightMultipliers = value;
    }
}
