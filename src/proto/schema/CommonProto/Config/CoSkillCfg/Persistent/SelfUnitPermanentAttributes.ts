import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../$runtime.js";
import { Conditions as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes$Conditions, type ConditionsJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes$Conditions } from "./SelfUnitPermanentAttributes/Conditions.js";
import { Cost as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes$Cost, type CostJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes$Cost } from "./SelfUnitPermanentAttributes/Cost.js";

export interface SelfUnitPermanentAttributesJson extends $ProtoSchemaJsonBase {
    conditions?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes$Conditions | null | undefined;
    cost?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes$Cost | null | undefined;
}

export class SelfUnitPermanentAttributes extends $ProtoSchemaBase {
    private _conditions?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes$Conditions | null | undefined;
    private _cost?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes$Cost | null | undefined;

    public static fromJson(obj: SelfUnitPermanentAttributesJson): SelfUnitPermanentAttributes {
        return new SelfUnitPermanentAttributes().loadJson(obj);
    }
    public override loadJson(obj: SelfUnitPermanentAttributesJson): this {
        this.setConditions(obj.conditions != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes$Conditions.fromJson(obj.conditions) : null);
        this.setCost(obj.cost != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes$Cost.fromJson(obj.cost) : null);
        return this;
    }
    public override toJson(obj?: SelfUnitPermanentAttributesJson): SelfUnitPermanentAttributesJson {
        obj ??= ({} as SelfUnitPermanentAttributesJson);

        {
            const value = this.getConditions();
            (value != null) && (obj.conditions = value.toJson());
        }

        {
            const value = this.getCost();
            (value != null) && (obj.cost = value.toJson());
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
            const value = this.getCost();
            if (value != null) {
                value.toWriter(writer.uint32(18).fork()).ldelim();
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): SelfUnitPermanentAttributes {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new SelfUnitPermanentAttributes();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setConditions($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes$Conditions.decode(reader, reader.uint32()));
                    break;

                case 2:
                    msg.setCost($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes$Cost.decode(reader, reader.uint32()));
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): SelfUnitPermanentAttributes {
        return SelfUnitPermanentAttributes.decode(this.encode());
    }

    public override getSchemaName(): "SelfUnitPermanentAttributes" {
        return "SelfUnitPermanentAttributes";
    }

    public checkHasConditions(): boolean {
        return this._conditions != null;
    }
    public getConditions(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes$Conditions | null | undefined {
        return this._conditions;
    }
    public setConditions(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes$Conditions | null | undefined): void {
        this._conditions = value;
    }
    public createIfNotExistsConditions(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes$Conditions {
        return this._conditions ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes$Conditions();
    }

    public checkHasCost(): boolean {
        return this._cost != null;
    }
    public getCost(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes$Cost | null | undefined {
        return this._cost;
    }
    public setCost(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes$Cost | null | undefined): void {
        this._cost = value;
    }
    public createIfNotExistsCost(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes$Cost {
        return this._cost ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitPermanentAttributes$Cost();
    }
}
