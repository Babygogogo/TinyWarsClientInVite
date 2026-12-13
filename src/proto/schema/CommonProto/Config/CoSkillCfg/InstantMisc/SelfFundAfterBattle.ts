import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../$runtime.js";

export interface SelfFundAfterBattleJson extends $ProtoSchemaJsonBase {
    coSkillAreaTypeId?: number | null | undefined;
    unitCategoryId?: number | null | undefined;
    conversionPctFromDamageDealt?: number | null | undefined;
}

export class SelfFundAfterBattle extends $ProtoSchemaBase {
    private _coSkillAreaTypeId?: number | null | undefined;
    private _unitCategoryId?: number | null | undefined;
    private _conversionPctFromDamageDealt?: number | null | undefined;

    public static fromJson(obj: SelfFundAfterBattleJson): SelfFundAfterBattle {
        return new SelfFundAfterBattle().loadJson(obj);
    }
    public override loadJson(obj: SelfFundAfterBattleJson): this {
        this.setCoSkillAreaTypeId(obj.coSkillAreaTypeId);
        this.setUnitCategoryId(obj.unitCategoryId);
        this.setConversionPctFromDamageDealt(obj.conversionPctFromDamageDealt);
        return this;
    }
    public override toJson(obj?: SelfFundAfterBattleJson): SelfFundAfterBattleJson {
        obj ??= ({} as SelfFundAfterBattleJson);

        {
            const value = this.getCoSkillAreaTypeId();
            (value != null) && (obj.coSkillAreaTypeId = value);
        }

        {
            const value = this.getUnitCategoryId();
            (value != null) && (obj.unitCategoryId = value);
        }

        {
            const value = this.getConversionPctFromDamageDealt();
            (value != null) && (obj.conversionPctFromDamageDealt = value);
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getCoSkillAreaTypeId();
            if ((value != null) && (value != 0)) {
                writer.uint32(8).int32(value);
            }
        }

        {
            const value = this.getUnitCategoryId();
            if ((value != null) && (value != 0)) {
                writer.uint32(16).int32(value);
            }
        }

        {
            const value = this.getConversionPctFromDamageDealt();
            if ((value != null) && (value != 0)) {
                writer.uint32(32).int32(value);
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): SelfFundAfterBattle {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new SelfFundAfterBattle();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setCoSkillAreaTypeId(reader.int32());
                    break;

                case 2:
                    msg.setUnitCategoryId(reader.int32());
                    break;

                case 4:
                    msg.setConversionPctFromDamageDealt(reader.int32());
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): SelfFundAfterBattle {
        return SelfFundAfterBattle.decode(this.encode());
    }

    public override getSchemaName(): "SelfFundAfterBattle" {
        return "SelfFundAfterBattle";
    }

    public checkHasCoSkillAreaTypeId(): boolean {
        return this._coSkillAreaTypeId != null;
    }
    public getCoSkillAreaTypeId(): number {
        return this._coSkillAreaTypeId ?? 0;
    }
    public setCoSkillAreaTypeId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._coSkillAreaTypeId = null;
        } else {
            this._coSkillAreaTypeId = value;
        }
    }

    public checkHasUnitCategoryId(): boolean {
        return this._unitCategoryId != null;
    }
    public getUnitCategoryId(): number {
        return this._unitCategoryId ?? 0;
    }
    public setUnitCategoryId(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._unitCategoryId = null;
        } else {
            this._unitCategoryId = value;
        }
    }

    public checkHasConversionPctFromDamageDealt(): boolean {
        return this._conversionPctFromDamageDealt != null;
    }
    public getConversionPctFromDamageDealt(): number {
        return this._conversionPctFromDamageDealt ?? 0;
    }
    public setConversionPctFromDamageDealt(value: number | null | undefined): void {
        if ((value == null) || (value == 0)) {
            this._conversionPctFromDamageDealt = null;
        } else {
            this._conversionPctFromDamageDealt = value;
        }
    }
}
