import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../$runtime.js";

export interface RogueLikeTalentCfgJson extends $ProtoSchemaJsonBase {
    talentId?: number | null | undefined;
    nameTextId?: number | null | undefined;
    descTextId?: number | null | undefined;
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
            const value = this.getCoMaxBoardCountOffset();
            if ((value != null) && (value != 0)) {
                writer.uint32(88).int32(value);
            }
        }

        {
            const value = this.getCoBoardCostPercentageOffset();
            if ((value != null) && (value != 0)) {
                writer.uint32(96).int32(value);
            }
        }

        {
            const value = this.getCopOverridingBaseEnergy();
            if (value != null) {
                writer.uint32(104).int32(value);
            }
        }

        {
            const value = this.getScopOverridingBaseEnergy();
            if (value != null) {
                writer.uint32(112).int32(value);
            }
        }

        {
            const value = this.getCoZoneRadiusOffset();
            if ((value != null) && (value != 0)) {
                writer.uint32(120).int32(value);
            }
        }

        {
            const value = this.getAdditionalPassiveSkillIdList();
            const length = value.length;
            if (length) {
                writer.uint32(130).fork();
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
                writer.uint32(138).fork();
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
                writer.uint32(146).fork();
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

                case 11:
                    msg.setCoMaxBoardCountOffset(reader.int32());
                    break;

                case 12:
                    msg.setCoBoardCostPercentageOffset(reader.int32());
                    break;

                case 13:
                    msg.setCopOverridingBaseEnergy(reader.int32());
                    break;

                case 14:
                    msg.setScopOverridingBaseEnergy(reader.int32());
                    break;

                case 15:
                    msg.setCoZoneRadiusOffset(reader.int32());
                    break;

                case 16:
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

                case 17:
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

                case 18:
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
