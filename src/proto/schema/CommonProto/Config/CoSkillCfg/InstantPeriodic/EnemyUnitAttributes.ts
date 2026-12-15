import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../$runtime.js";
import { Conditions as $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes$Conditions, type ConditionsJson as $Json$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes$Conditions } from "./EnemyUnitAttributes/Conditions.js";
import { Hp as $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes$Hp, type HpJson as $Json$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes$Hp } from "./EnemyUnitAttributes/Hp.js";

export interface EnemyUnitAttributesJson extends $ProtoSchemaJsonBase {
    conditions?: $Json$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes$Conditions | null | undefined;
    hp?: $Json$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes$Hp | null | undefined;
}

export class EnemyUnitAttributes extends $ProtoSchemaBase {
    private _conditions?: $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes$Conditions | null | undefined;
    private _hp?: $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes$Hp | null | undefined;

    public static fromJson(obj: EnemyUnitAttributesJson): EnemyUnitAttributes {
        return new EnemyUnitAttributes().loadJson(obj);
    }
    public override loadJson(obj: EnemyUnitAttributesJson): this {
        this.setConditions(obj.conditions != null ? $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes$Conditions.fromJson(obj.conditions) : null);
        this.setHp(obj.hp != null ? $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes$Hp.fromJson(obj.hp) : null);
        return this;
    }
    public override toJson(obj?: EnemyUnitAttributesJson): EnemyUnitAttributesJson {
        obj ??= ({} as EnemyUnitAttributesJson);

        {
            const value = this.getConditions();
            (value != null) && (obj.conditions = value.toJson());
        }

        {
            const value = this.getHp();
            (value != null) && (obj.hp = value.toJson());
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
            const value = this.getHp();
            if (value != null) {
                value.toWriter(writer.uint32(18).fork()).ldelim();
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): EnemyUnitAttributes {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new EnemyUnitAttributes();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setConditions($Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes$Conditions.decode(reader, reader.uint32()));
                    break;

                case 2:
                    msg.setHp($Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes$Hp.decode(reader, reader.uint32()));
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): EnemyUnitAttributes {
        return EnemyUnitAttributes.decode(this.encode());
    }

    public override getSchemaName(): "EnemyUnitAttributes" {
        return "EnemyUnitAttributes";
    }

    public checkHasConditions(): boolean {
        return this._conditions != null;
    }
    public getConditions(): $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes$Conditions | null | undefined {
        return this._conditions;
    }
    public setConditions(value: $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes$Conditions | null | undefined): void {
        this._conditions = value;
    }
    public createIfNotExistsConditions(): $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes$Conditions {
        return this._conditions ??= new $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes$Conditions();
    }

    public checkHasHp(): boolean {
        return this._hp != null;
    }
    public getHp(): $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes$Hp | null | undefined {
        return this._hp;
    }
    public setHp(value: $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes$Hp | null | undefined): void {
        this._hp = value;
    }
    public createIfNotExistsHp(): $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes$Hp {
        return this._hp ??= new $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes$Hp();
    }
}
