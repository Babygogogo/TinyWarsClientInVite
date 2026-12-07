import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";

export interface RogueLikeTalentCfgJson extends $ProtoSchemaJsonBase {
    talentId?: number | null | undefined;
    nameTextId?: number | null | undefined;
    descTextId?: number | null | undefined;
    isEnabled?: boolean | null | undefined;
    groupId?: number | null | undefined;
    level?: number | null | undefined;
    nextLevelTalentId?: number | null | undefined;
    mutexGroupId?: number | null | undefined;
    coEnergyTypeId?: number | null | undefined;
    rarity?: number | null | undefined;
    baseWeight?: number | null | undefined;
    requirePreviousLevel?: boolean | null | undefined;
    minLevelOrder?: number | null | undefined;
    maxLevelOrder?: number | null | undefined;
    buyPrice?: number | null | undefined;
    sellPrice?: number | null | undefined;
    conMinCoZoneRadius?: number | null | undefined;
    conMaxCoZoneRadius?: number | null | undefined;
    coMaxBoardCountOffset?: number | null | undefined;
    coBoardCostPercentageOffset?: number | null | undefined;
    copOverridingBaseEnergy?: number | null | undefined;
    scopOverridingBaseEnergy?: number | null | undefined;
    coZoneRadiusOffset?: number | null | undefined;
    additionalPassiveSkillIdList: number[];
    additionalCopSkillIdList: number[];
    additionalScopSkillIdList: number[];
}

export class RogueLikeTalentCfg extends $ProtoSchemaBase {
    private _talentId?: number | null | undefined;
    private _nameTextId?: number | null | undefined;
    private _descTextId?: number | null | undefined;
    private _isEnabled?: boolean | null | undefined;
    private _groupId?: number | null | undefined;
    private _level?: number | null | undefined;
    private _nextLevelTalentId?: number | null | undefined;
    private _mutexGroupId?: number | null | undefined;
    private _coEnergyTypeId?: number | null | undefined;
    private _rarity?: number | null | undefined;
    private _baseWeight?: number | null | undefined;
    private _requirePreviousLevel?: boolean | null | undefined;
    private _minLevelOrder?: number | null | undefined;
    private _maxLevelOrder?: number | null | undefined;
    private _buyPrice?: number | null | undefined;
    private _sellPrice?: number | null | undefined;
    private _conMinCoZoneRadius?: number | null | undefined;
    private _conMaxCoZoneRadius?: number | null | undefined;
    private _coMaxBoardCountOffset?: number | null | undefined;
    private _coBoardCostPercentageOffset?: number | null | undefined;
    private _copOverridingBaseEnergy?: number | null | undefined;
    private _scopOverridingBaseEnergy?: number | null | undefined;
    private _coZoneRadiusOffset?: number | null | undefined;
    private _additionalPassiveSkillIdList: number[] = [];
    private _additionalCopSkillIdList: number[] = [];
    private _additionalScopSkillIdList: number[] = [];

    public static fromJson(obj: RogueLikeTalentCfgJson): RogueLikeTalentCfg {
        return new RogueLikeTalentCfg().loadJson(obj);
    }
    public override loadJson(obj: RogueLikeTalentCfgJson): this {
        this.setTalentId(obj.talentId);
        this.setNameTextId(obj.nameTextId);
        this.setDescTextId(obj.descTextId);
        this.setIsEnabled(obj.isEnabled);
        this.setGroupId(obj.groupId);
        this.setLevel(obj.level);
        this.setNextLevelTalentId(obj.nextLevelTalentId);
        this.setMutexGroupId(obj.mutexGroupId);
        this.setCoEnergyTypeId(obj.coEnergyTypeId);
        this.setRarity(obj.rarity);
        this.setBaseWeight(obj.baseWeight);
        this.setRequirePreviousLevel(obj.requirePreviousLevel);
        this.setMinLevelOrder(obj.minLevelOrder);
        this.setMaxLevelOrder(obj.maxLevelOrder);
        this.setBuyPrice(obj.buyPrice);
        this.setSellPrice(obj.sellPrice);
        this.setConMinCoZoneRadius(obj.conMinCoZoneRadius);
        this.setConMaxCoZoneRadius(obj.conMaxCoZoneRadius);
        this.setCoMaxBoardCountOffset(obj.coMaxBoardCountOffset);
        this.setCoBoardCostPercentageOffset(obj.coBoardCostPercentageOffset);
        this.setCopOverridingBaseEnergy(obj.copOverridingBaseEnergy);
        this.setScopOverridingBaseEnergy(obj.scopOverridingBaseEnergy);
        this.setCoZoneRadiusOffset(obj.coZoneRadiusOffset);
        this.setAdditionalPassiveSkillIdList(obj.additionalPassiveSkillIdList?.concat() ?? []);
        this.setAdditionalCopSkillIdList(obj.additionalCopSkillIdList?.concat() ?? []);
        this.setAdditionalScopSkillIdList(obj.additionalScopSkillIdList?.concat() ?? []);
        return this;
    }
    public override toJson(obj?: RogueLikeTalentCfgJson): RogueLikeTalentCfgJson {
        obj ??= ({} as RogueLikeTalentCfgJson);

        {
            const value = this.getTalentId();
            (value != null) && (obj.talentId = value);
        }

        {
            const value = this.getNameTextId();
            (value != null) && (obj.nameTextId = value);
        }

        {
            const value = this.getDescTextId();
            (value != null) && (obj.descTextId = value);
        }

        {
            const value = this.getIsEnabled();
            (value != null) && (obj.isEnabled = value);
        }

        {
            const value = this.getGroupId();
            (value != null) && (obj.groupId = value);
        }

        {
            const value = this.getLevel();
            (value != null) && (obj.level = value);
        }

        {
            const value = this.getNextLevelTalentId();
            (value != null) && (obj.nextLevelTalentId = value);
        }

        {
            const value = this.getMutexGroupId();
            (value != null) && (obj.mutexGroupId = value);
        }

        {
            const value = this.getCoEnergyTypeId();
            (value != null) && (obj.coEnergyTypeId = value);
        }

        {
            const value = this.getRarity();
            (value != null) && (obj.rarity = value);
        }

        {
            const value = this.getBaseWeight();
            (value != null) && (obj.baseWeight = value);
        }

        {
            const value = this.getRequirePreviousLevel();
            (value != null) && (obj.requirePreviousLevel = value);
        }

        {
            const value = this.getMinLevelOrder();
            (value != null) && (obj.minLevelOrder = value);
        }

        {
            const value = this.getMaxLevelOrder();
            (value != null) && (obj.maxLevelOrder = value);
        }

        {
            const value = this.getBuyPrice();
            (value != null) && (obj.buyPrice = value);
        }

        {
            const value = this.getSellPrice();
            (value != null) && (obj.sellPrice = value);
        }

        {
            const value = this.getConMinCoZoneRadius();
            (value != null) && (obj.conMinCoZoneRadius = value);
        }

        {
            const value = this.getConMaxCoZoneRadius();
            (value != null) && (obj.conMaxCoZoneRadius = value);
        }

        {
            const value = this.getCoMaxBoardCountOffset();
            (value != null) && (obj.coMaxBoardCountOffset = value);
        }

        {
            const value = this.getCoBoardCostPercentageOffset();
            (value != null) && (obj.coBoardCostPercentageOffset = value);
        }

        {
            const value = this.getCopOverridingBaseEnergy();
            (value != null) && (obj.copOverridingBaseEnergy = value);
        }

        {
            const value = this.getScopOverridingBaseEnergy();
            (value != null) && (obj.scopOverridingBaseEnergy = value);
        }

        {
            const value = this.getCoZoneRadiusOffset();
            (value != null) && (obj.coZoneRadiusOffset = value);
        }

        {
            obj.additionalPassiveSkillIdList = this.getAdditionalPassiveSkillIdList().concat();
        }

        {
            obj.additionalCopSkillIdList = this.getAdditionalCopSkillIdList().concat();
        }

        {
            obj.additionalScopSkillIdList = this.getAdditionalScopSkillIdList().concat();
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getTalentId();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getNameTextId();
            if ((value != null) && (value != 0)) {
                writer.uint32(16).int32(value);
            }
        }

        {
            const value = this.getDescTextId();
            if ((value != null) && (value != 0)) {
                writer.uint32(24).int32(value);
            }
        }

        {
            const value = this.getIsEnabled();
            if ((value != null) && (value != false)) {
                writer.uint32(32).bool(value);
            }
        }

        {
            const value = this.getGroupId();
            if ((value != null) && (value != 0)) {
                writer.uint32(40).int32(value);
            }
        }

        {
            const value = this.getLevel();
            if ((value != null) && (value != 0)) {
                writer.uint32(48).int32(value);
            }
        }

        {
            const value = this.getNextLevelTalentId();
            if ((value != null) && (value != 0)) {
                writer.uint32(56).int32(value);
            }
        }

        {
            const value = this.getMutexGroupId();
            if ((value != null) && (value != 0)) {
                writer.uint32(64).int32(value);
            }
        }

        {
            const value = this.getCoEnergyTypeId();
            if ((value != null) && (value != 0)) {
                writer.uint32(72).int32(value);
            }
        }

        {
            const value = this.getRarity();
            if ((value != null) && (value != 0)) {
                writer.uint32(80).int32(value);
            }
        }

        {
            const value = this.getBaseWeight();
            if ((value != null) && (value != 0)) {
                writer.uint32(88).int32(value);
            }
        }

        {
            const value = this.getRequirePreviousLevel();
            if ((value != null) && (value != false)) {
                writer.uint32(96).bool(value);
            }
        }

        {
            const value = this.getMinLevelOrder();
            if ((value != null) && (value != 0)) {
                writer.uint32(104).int32(value);
            }
        }

        {
            const value = this.getMaxLevelOrder();
            if ((value != null) && (value != 0)) {
                writer.uint32(112).int32(value);
            }
        }

        {
            const value = this.getBuyPrice();
            if ((value != null) && (value != 0)) {
                writer.uint32(120).int32(value);
            }
        }

        {
            const value = this.getSellPrice();
            if ((value != null) && (value != 0)) {
                writer.uint32(128).int32(value);
            }
        }

        {
            const value = this.getConMinCoZoneRadius();
            if (value != null) {
                writer.uint32(136).int32(value);
            }
        }

        {
            const value = this.getConMaxCoZoneRadius();
            if (value != null) {
                writer.uint32(144).int32(value);
            }
        }

        {
            const value = this.getCoMaxBoardCountOffset();
            if ((value != null) && (value != 0)) {
                writer.uint32(240).int32(value);
            }
        }

        {
            const value = this.getCoBoardCostPercentageOffset();
            if ((value != null) && (value != 0)) {
                writer.uint32(248).int32(value);
            }
        }

        {
            const value = this.getCopOverridingBaseEnergy();
            if (value != null) {
                writer.uint32(256).int32(value);
            }
        }

        {
            const value = this.getScopOverridingBaseEnergy();
            if (value != null) {
                writer.uint32(264).int32(value);
            }
        }

        {
            const value = this.getCoZoneRadiusOffset();
            if ((value != null) && (value != 0)) {
                writer.uint32(272).int32(value);
            }
        }

        {
            const value = this.getAdditionalPassiveSkillIdList();
            const length = value.length;
            if (length) {
                writer.uint32(282).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getAdditionalCopSkillIdList();
            const length = value.length;
            if (length) {
                writer.uint32(290).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        {
            const value = this.getAdditionalScopSkillIdList();
            const length = value.length;
            if (length) {
                writer.uint32(298).fork();
                for (let i = 0; i < length; ++i) {
                    writer.int32(value[i]!);
                }
                writer.ldelim();
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): RogueLikeTalentCfg {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new RogueLikeTalentCfg();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setTalentId(reader.int32());
                    break;

                case 2:
                    msg.setNameTextId(reader.int32());
                    break;

                case 3:
                    msg.setDescTextId(reader.int32());
                    break;

                case 4:
                    msg.setIsEnabled(reader.bool());
                    break;

                case 5:
                    msg.setGroupId(reader.int32());
                    break;

                case 6:
                    msg.setLevel(reader.int32());
                    break;

                case 7:
                    msg.setNextLevelTalentId(reader.int32());
                    break;

                case 8:
                    msg.setMutexGroupId(reader.int32());
                    break;

                case 9:
                    msg.setCoEnergyTypeId(reader.int32());
                    break;

                case 10:
                    msg.setRarity(reader.int32());
                    break;

                case 11:
                    msg.setBaseWeight(reader.int32());
                    break;

                case 12:
                    msg.setRequirePreviousLevel(reader.bool());
                    break;

                case 13:
                    msg.setMinLevelOrder(reader.int32());
                    break;

                case 14:
                    msg.setMaxLevelOrder(reader.int32());
                    break;

                case 15:
                    msg.setBuyPrice(reader.int32());
                    break;

                case 16:
                    msg.setSellPrice(reader.int32());
                    break;

                case 17:
                    msg.setConMinCoZoneRadius(reader.int32());
                    break;

                case 18:
                    msg.setConMaxCoZoneRadius(reader.int32());
                    break;

                case 30:
                    msg.setCoMaxBoardCountOffset(reader.int32());
                    break;

                case 31:
                    msg.setCoBoardCostPercentageOffset(reader.int32());
                    break;

                case 32:
                    msg.setCopOverridingBaseEnergy(reader.int32());
                    break;

                case 33:
                    msg.setScopOverridingBaseEnergy(reader.int32());
                    break;

                case 34:
                    msg.setCoZoneRadiusOffset(reader.int32());
                    break;

                case 35:
                    {
                        const arr = msg._additionalPassiveSkillIdList;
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

                case 36:
                    {
                        const arr = msg._additionalCopSkillIdList;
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

                case 37:
                    {
                        const arr = msg._additionalScopSkillIdList;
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

    public override clone(): RogueLikeTalentCfg {
        return RogueLikeTalentCfg.decode(this.encode());
    }

    public override getSchemaName(): "RogueLikeTalentCfg" {
        return "RogueLikeTalentCfg";
    }

    public checkHasTalentId(): boolean {
        return this._talentId != null;
    }
    public getTalentId(): number {
        return this._talentId ?? 0;
    }
    public setTalentId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._talentId = null;
        } else {
            this._talentId = value;
        }
    }

    public checkHasNameTextId(): boolean {
        return this._nameTextId != null;
    }
    public getNameTextId(): number {
        return this._nameTextId ?? 0;
    }
    public setNameTextId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._nameTextId = null;
        } else {
            this._nameTextId = value;
        }
    }

    public checkHasDescTextId(): boolean {
        return this._descTextId != null;
    }
    public getDescTextId(): number {
        return this._descTextId ?? 0;
    }
    public setDescTextId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._descTextId = null;
        } else {
            this._descTextId = value;
        }
    }

    public checkHasIsEnabled(): boolean {
        return this._isEnabled != null;
    }
    public getIsEnabled(): boolean {
        return this._isEnabled ?? false;
    }
    public setIsEnabled(value: boolean | null | undefined): void {
        if ((value == null) || (value == false)) {
            this._isEnabled = null;
        } else {
            this._isEnabled = value;
        }
    }

    public checkHasGroupId(): boolean {
        return this._groupId != null;
    }
    public getGroupId(): number {
        return this._groupId ?? 0;
    }
    public setGroupId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._groupId = null;
        } else {
            this._groupId = value;
        }
    }

    public checkHasLevel(): boolean {
        return this._level != null;
    }
    public getLevel(): number {
        return this._level ?? 0;
    }
    public setLevel(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._level = null;
        } else {
            this._level = value;
        }
    }

    public checkHasNextLevelTalentId(): boolean {
        return this._nextLevelTalentId != null;
    }
    public getNextLevelTalentId(): number {
        return this._nextLevelTalentId ?? 0;
    }
    public setNextLevelTalentId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._nextLevelTalentId = null;
        } else {
            this._nextLevelTalentId = value;
        }
    }

    public checkHasMutexGroupId(): boolean {
        return this._mutexGroupId != null;
    }
    public getMutexGroupId(): number {
        return this._mutexGroupId ?? 0;
    }
    public setMutexGroupId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._mutexGroupId = null;
        } else {
            this._mutexGroupId = value;
        }
    }

    public checkHasCoEnergyTypeId(): boolean {
        return this._coEnergyTypeId != null;
    }
    public getCoEnergyTypeId(): number {
        return this._coEnergyTypeId ?? 0;
    }
    public setCoEnergyTypeId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._coEnergyTypeId = null;
        } else {
            this._coEnergyTypeId = value;
        }
    }

    public checkHasRarity(): boolean {
        return this._rarity != null;
    }
    public getRarity(): number {
        return this._rarity ?? 0;
    }
    public setRarity(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._rarity = null;
        } else {
            this._rarity = value;
        }
    }

    public checkHasBaseWeight(): boolean {
        return this._baseWeight != null;
    }
    public getBaseWeight(): number {
        return this._baseWeight ?? 0;
    }
    public setBaseWeight(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._baseWeight = null;
        } else {
            this._baseWeight = value;
        }
    }

    public checkHasRequirePreviousLevel(): boolean {
        return this._requirePreviousLevel != null;
    }
    public getRequirePreviousLevel(): boolean {
        return this._requirePreviousLevel ?? false;
    }
    public setRequirePreviousLevel(value: boolean | null | undefined): void {
        if ((value == null) || (value == false)) {
            this._requirePreviousLevel = null;
        } else {
            this._requirePreviousLevel = value;
        }
    }

    public checkHasMinLevelOrder(): boolean {
        return this._minLevelOrder != null;
    }
    public getMinLevelOrder(): number {
        return this._minLevelOrder ?? 0;
    }
    public setMinLevelOrder(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._minLevelOrder = null;
        } else {
            this._minLevelOrder = value;
        }
    }

    public checkHasMaxLevelOrder(): boolean {
        return this._maxLevelOrder != null;
    }
    public getMaxLevelOrder(): number {
        return this._maxLevelOrder ?? 0;
    }
    public setMaxLevelOrder(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._maxLevelOrder = null;
        } else {
            this._maxLevelOrder = value;
        }
    }

    public checkHasBuyPrice(): boolean {
        return this._buyPrice != null;
    }
    public getBuyPrice(): number {
        return this._buyPrice ?? 0;
    }
    public setBuyPrice(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._buyPrice = null;
        } else {
            this._buyPrice = value;
        }
    }

    public checkHasSellPrice(): boolean {
        return this._sellPrice != null;
    }
    public getSellPrice(): number {
        return this._sellPrice ?? 0;
    }
    public setSellPrice(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._sellPrice = null;
        } else {
            this._sellPrice = value;
        }
    }

    public checkHasConMinCoZoneRadius(): boolean {
        return this._conMinCoZoneRadius != null;
    }
    public getConMinCoZoneRadius(): number | null | undefined {
        return this._conMinCoZoneRadius;
    }
    public setConMinCoZoneRadius(value: number | null | undefined): void {
        this._conMinCoZoneRadius = value;
    }

    public checkHasConMaxCoZoneRadius(): boolean {
        return this._conMaxCoZoneRadius != null;
    }
    public getConMaxCoZoneRadius(): number | null | undefined {
        return this._conMaxCoZoneRadius;
    }
    public setConMaxCoZoneRadius(value: number | null | undefined): void {
        this._conMaxCoZoneRadius = value;
    }

    public checkHasCoMaxBoardCountOffset(): boolean {
        return this._coMaxBoardCountOffset != null;
    }
    public getCoMaxBoardCountOffset(): number {
        return this._coMaxBoardCountOffset ?? 0;
    }
    public setCoMaxBoardCountOffset(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._coMaxBoardCountOffset = null;
        } else {
            this._coMaxBoardCountOffset = value;
        }
    }

    public checkHasCoBoardCostPercentageOffset(): boolean {
        return this._coBoardCostPercentageOffset != null;
    }
    public getCoBoardCostPercentageOffset(): number {
        return this._coBoardCostPercentageOffset ?? 0;
    }
    public setCoBoardCostPercentageOffset(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._coBoardCostPercentageOffset = null;
        } else {
            this._coBoardCostPercentageOffset = value;
        }
    }

    public checkHasCopOverridingBaseEnergy(): boolean {
        return this._copOverridingBaseEnergy != null;
    }
    public getCopOverridingBaseEnergy(): number | null | undefined {
        return this._copOverridingBaseEnergy;
    }
    public setCopOverridingBaseEnergy(value: number | null | undefined): void {
        this._copOverridingBaseEnergy = value;
    }

    public checkHasScopOverridingBaseEnergy(): boolean {
        return this._scopOverridingBaseEnergy != null;
    }
    public getScopOverridingBaseEnergy(): number | null | undefined {
        return this._scopOverridingBaseEnergy;
    }
    public setScopOverridingBaseEnergy(value: number | null | undefined): void {
        this._scopOverridingBaseEnergy = value;
    }

    public checkHasCoZoneRadiusOffset(): boolean {
        return this._coZoneRadiusOffset != null;
    }
    public getCoZoneRadiusOffset(): number {
        return this._coZoneRadiusOffset ?? 0;
    }
    public setCoZoneRadiusOffset(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._coZoneRadiusOffset = null;
        } else {
            this._coZoneRadiusOffset = value;
        }
    }

    public getAdditionalPassiveSkillIdList(): number[] {
        return this._additionalPassiveSkillIdList;
    }
    public setAdditionalPassiveSkillIdList(value: number[]): void {
        this._additionalPassiveSkillIdList = value;
    }

    public getAdditionalCopSkillIdList(): number[] {
        return this._additionalCopSkillIdList;
    }
    public setAdditionalCopSkillIdList(value: number[]): void {
        this._additionalCopSkillIdList = value;
    }

    public getAdditionalScopSkillIdList(): number[] {
        return this._additionalScopSkillIdList;
    }
    public setAdditionalScopSkillIdList(value: number[]): void {
        this._additionalScopSkillIdList = value;
    }
}
