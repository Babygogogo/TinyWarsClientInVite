import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../$runtime.js";
import { Conditions as $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$Conditions, type ConditionsJson as $Json$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$Conditions } from "./AfterBattle/Conditions.js";
import { SelfFund as $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$SelfFund, type SelfFundJson as $Json$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$SelfFund } from "./AfterBattle/SelfFund.js";
import { UnitCoOnboard as $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$UnitCoOnboard, type UnitCoOnboardJson as $Json$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$UnitCoOnboard } from "./AfterBattle/UnitCoOnboard.js";
import { UnitPromotion as $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$UnitPromotion, type UnitPromotionJson as $Json$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$UnitPromotion } from "./AfterBattle/UnitPromotion.js";

export interface AfterBattleJson extends $ProtoSchemaJsonBase {
    conditions?: $Json$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$Conditions | null | undefined;
    selfFund?: $Json$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$SelfFund | null | undefined;
    unitPromotion?: $Json$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$UnitPromotion | null | undefined;
    unitCoOnboard?: $Json$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$UnitCoOnboard | null | undefined;
}

export class AfterBattle extends $ProtoSchemaBase {
    private _conditions?: $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$Conditions | null | undefined;
    private _selfFund?: $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$SelfFund | null | undefined;
    private _unitPromotion?: $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$UnitPromotion | null | undefined;
    private _unitCoOnboard?: $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$UnitCoOnboard | null | undefined;

    public static fromJson(obj: AfterBattleJson): AfterBattle {
        return new AfterBattle().loadJson(obj);
    }
    public override loadJson(obj: AfterBattleJson): this {
        this.setConditions(obj.conditions != null ? $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$Conditions.fromJson(obj.conditions) : null);
        this.setSelfFund(obj.selfFund != null ? $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$SelfFund.fromJson(obj.selfFund) : null);
        this.setUnitPromotion(obj.unitPromotion != null ? $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$UnitPromotion.fromJson(obj.unitPromotion) : null);
        this.setUnitCoOnboard(obj.unitCoOnboard != null ? $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$UnitCoOnboard.fromJson(obj.unitCoOnboard) : null);
        return this;
    }
    public override toJson(obj?: AfterBattleJson): AfterBattleJson {
        obj ??= ({} as AfterBattleJson);

        {
            const value = this.getConditions();
            (value != null) && (obj.conditions = value.toJson());
        }

        {
            const value = this.getSelfFund();
            (value != null) && (obj.selfFund = value.toJson());
        }

        {
            const value = this.getUnitPromotion();
            (value != null) && (obj.unitPromotion = value.toJson());
        }

        {
            const value = this.getUnitCoOnboard();
            (value != null) && (obj.unitCoOnboard = value.toJson());
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getConditions();
            if (value != null) {
                value.toWriter(writer.uint32(10).fork()).ldelim();
            }
        }

        {
            const value = this.getSelfFund();
            if (value != null) {
                value.toWriter(writer.uint32(18).fork()).ldelim();
            }
        }

        {
            const value = this.getUnitPromotion();
            if (value != null) {
                value.toWriter(writer.uint32(26).fork()).ldelim();
            }
        }

        {
            const value = this.getUnitCoOnboard();
            if (value != null) {
                value.toWriter(writer.uint32(34).fork()).ldelim();
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): AfterBattle {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new AfterBattle();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setConditions($Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$Conditions.decode(reader, reader.uint32()));
                    break;

                case 2:
                    msg.setSelfFund($Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$SelfFund.decode(reader, reader.uint32()));
                    break;

                case 3:
                    msg.setUnitPromotion($Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$UnitPromotion.decode(reader, reader.uint32()));
                    break;

                case 4:
                    msg.setUnitCoOnboard($Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$UnitCoOnboard.decode(reader, reader.uint32()));
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): AfterBattle {
        return AfterBattle.decode(this.encode());
    }

    public override getSchemaName(): "AfterBattle" {
        return "AfterBattle";
    }

    public checkHasConditions(): boolean {
        return this._conditions != null;
    }
    public getConditions(): $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$Conditions | null | undefined {
        return this._conditions;
    }
    public setConditions(value: $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$Conditions | null | undefined): void {
        this._conditions = value;
    }
    public createIfNotExistsConditions(): $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$Conditions {
        return this._conditions ??= new $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$Conditions();
    }

    public checkHasSelfFund(): boolean {
        return this._selfFund != null;
    }
    public getSelfFund(): $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$SelfFund | null | undefined {
        return this._selfFund;
    }
    public setSelfFund(value: $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$SelfFund | null | undefined): void {
        this._selfFund = value;
    }
    public createIfNotExistsSelfFund(): $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$SelfFund {
        return this._selfFund ??= new $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$SelfFund();
    }

    public checkHasUnitPromotion(): boolean {
        return this._unitPromotion != null;
    }
    public getUnitPromotion(): $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$UnitPromotion | null | undefined {
        return this._unitPromotion;
    }
    public setUnitPromotion(value: $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$UnitPromotion | null | undefined): void {
        this._unitPromotion = value;
    }
    public createIfNotExistsUnitPromotion(): $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$UnitPromotion {
        return this._unitPromotion ??= new $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$UnitPromotion();
    }

    public checkHasUnitCoOnboard(): boolean {
        return this._unitCoOnboard != null;
    }
    public getUnitCoOnboard(): $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$UnitCoOnboard | null | undefined {
        return this._unitCoOnboard;
    }
    public setUnitCoOnboard(value: $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$UnitCoOnboard | null | undefined): void {
        this._unitCoOnboard = value;
    }
    public createIfNotExistsUnitCoOnboard(): $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$UnitCoOnboard {
        return this._unitCoOnboard ??= new $Message$CommonProto$Config$CoSkillCfg$InstantMisc$AfterBattle$UnitCoOnboard();
    }
}
