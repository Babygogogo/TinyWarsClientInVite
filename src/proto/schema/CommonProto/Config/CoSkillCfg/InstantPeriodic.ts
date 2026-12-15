import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../$runtime.js";
import { EnemyUnitAttributes as $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes, type EnemyUnitAttributesJson as $Json$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes } from "./InstantPeriodic/EnemyUnitAttributes.js";
import { Fund as $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$Fund, type FundJson as $Json$CommonProto$Config$CoSkillCfg$InstantPeriodic$Fund } from "./InstantPeriodic/Fund.js";
import { UnitAttributes as $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$UnitAttributes, type UnitAttributesJson as $Json$CommonProto$Config$CoSkillCfg$InstantPeriodic$UnitAttributes } from "./InstantPeriodic/UnitAttributes.js";

export interface InstantPeriodicJson extends $ProtoSchemaJsonBase {
    unitAttributes?: $Json$CommonProto$Config$CoSkillCfg$InstantPeriodic$UnitAttributes | null | undefined;
    fund?: $Json$CommonProto$Config$CoSkillCfg$InstantPeriodic$Fund | null | undefined;
    enemyUnitAttributes?: $Json$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes | null | undefined;
}

export class InstantPeriodic extends $ProtoSchemaBase {
    private _unitAttributes?: $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$UnitAttributes | null | undefined;
    private _fund?: $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$Fund | null | undefined;
    private _enemyUnitAttributes?: $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes | null | undefined;

    public static fromJson(obj: InstantPeriodicJson): InstantPeriodic {
        return new InstantPeriodic().loadJson(obj);
    }
    public override loadJson(obj: InstantPeriodicJson): this {
        this.setUnitAttributes(obj.unitAttributes != null ? $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$UnitAttributes.fromJson(obj.unitAttributes) : null);
        this.setFund(obj.fund != null ? $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$Fund.fromJson(obj.fund) : null);
        this.setEnemyUnitAttributes(obj.enemyUnitAttributes != null ? $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes.fromJson(obj.enemyUnitAttributes) : null);
        return this;
    }
    public override toJson(obj?: InstantPeriodicJson): InstantPeriodicJson {
        obj ??= ({} as InstantPeriodicJson);

        {
            const value = this.getUnitAttributes();
            (value != null) && (obj.unitAttributes = value.toJson());
        }

        {
            const value = this.getFund();
            (value != null) && (obj.fund = value.toJson());
        }

        {
            const value = this.getEnemyUnitAttributes();
            (value != null) && (obj.enemyUnitAttributes = value.toJson());
        }
        return obj;
    }

    public override toWriter(writer = protobuf.Writer.create()): protobuf.Writer {
        {
            const value = this.getUnitAttributes();
            if (value != null) {
                value.toWriter(writer.uint32(10).fork()).ldelim();
            }
        }

        {
            const value = this.getFund();
            if (value != null) {
                value.toWriter(writer.uint32(18).fork()).ldelim();
            }
        }

        {
            const value = this.getEnemyUnitAttributes();
            if (value != null) {
                value.toWriter(writer.uint32(26).fork()).ldelim();
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): InstantPeriodic {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new InstantPeriodic();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setUnitAttributes($Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$UnitAttributes.decode(reader, reader.uint32()));
                    break;

                case 2:
                    msg.setFund($Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$Fund.decode(reader, reader.uint32()));
                    break;

                case 3:
                    msg.setEnemyUnitAttributes($Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes.decode(reader, reader.uint32()));
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): InstantPeriodic {
        return InstantPeriodic.decode(this.encode());
    }

    public override getSchemaName(): "InstantPeriodic" {
        return "InstantPeriodic";
    }

    public checkHasUnitAttributes(): boolean {
        return this._unitAttributes != null;
    }
    public getUnitAttributes(): $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$UnitAttributes | null | undefined {
        return this._unitAttributes;
    }
    public setUnitAttributes(value: $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$UnitAttributes | null | undefined): void {
        this._unitAttributes = value;
    }
    public createIfNotExistsUnitAttributes(): $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$UnitAttributes {
        return this._unitAttributes ??= new $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$UnitAttributes();
    }

    public checkHasFund(): boolean {
        return this._fund != null;
    }
    public getFund(): $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$Fund | null | undefined {
        return this._fund;
    }
    public setFund(value: $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$Fund | null | undefined): void {
        this._fund = value;
    }
    public createIfNotExistsFund(): $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$Fund {
        return this._fund ??= new $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$Fund();
    }

    public checkHasEnemyUnitAttributes(): boolean {
        return this._enemyUnitAttributes != null;
    }
    public getEnemyUnitAttributes(): $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes | null | undefined {
        return this._enemyUnitAttributes;
    }
    public setEnemyUnitAttributes(value: $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes | null | undefined): void {
        this._enemyUnitAttributes = value;
    }
    public createIfNotExistsEnemyUnitAttributes(): $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes {
        return this._enemyUnitAttributes ??= new $Message$CommonProto$Config$CoSkillCfg$InstantPeriodic$EnemyUnitAttributes();
    }
}
