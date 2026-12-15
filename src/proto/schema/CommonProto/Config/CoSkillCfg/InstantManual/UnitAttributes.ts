import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../$runtime.js";
import { Conditions as $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$Conditions, type ConditionsJson as $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$Conditions } from "./UnitAttributes/Conditions.js";
import { EnemyAddBuff as $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyAddBuff, type EnemyAddBuffJson as $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyAddBuff } from "./UnitAttributes/EnemyAddBuff.js";
import { EnemyFuel as $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyFuel, type EnemyFuelJson as $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyFuel } from "./UnitAttributes/EnemyFuel.js";
import { EnemyHp as $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyHp, type EnemyHpJson as $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyHp } from "./UnitAttributes/EnemyHp.js";
import { EnemyMaterial as $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyMaterial, type EnemyMaterialJson as $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyMaterial } from "./UnitAttributes/EnemyMaterial.js";
import { EnemyPrimaryAmmo as $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyPrimaryAmmo, type EnemyPrimaryAmmoJson as $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyPrimaryAmmo } from "./UnitAttributes/EnemyPrimaryAmmo.js";
import { SelfActionState as $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfActionState, type SelfActionStateJson as $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfActionState } from "./UnitAttributes/SelfActionState.js";
import { SelfAddBuff as $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfAddBuff, type SelfAddBuffJson as $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfAddBuff } from "./UnitAttributes/SelfAddBuff.js";
import { SelfCoOnboard as $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfCoOnboard, type SelfCoOnboardJson as $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfCoOnboard } from "./UnitAttributes/SelfCoOnboard.js";
import { SelfFlareAmmo as $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfFlareAmmo, type SelfFlareAmmoJson as $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfFlareAmmo } from "./UnitAttributes/SelfFlareAmmo.js";
import { SelfFuel as $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfFuel, type SelfFuelJson as $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfFuel } from "./UnitAttributes/SelfFuel.js";
import { SelfHp as $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfHp, type SelfHpJson as $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfHp } from "./UnitAttributes/SelfHp.js";
import { SelfMaterial as $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfMaterial, type SelfMaterialJson as $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfMaterial } from "./UnitAttributes/SelfMaterial.js";
import { SelfPrimaryAmmo as $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfPrimaryAmmo, type SelfPrimaryAmmoJson as $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfPrimaryAmmo } from "./UnitAttributes/SelfPrimaryAmmo.js";
import { SelfPromotion as $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfPromotion, type SelfPromotionJson as $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfPromotion } from "./UnitAttributes/SelfPromotion.js";

export interface UnitAttributesJson extends $ProtoSchemaJsonBase {
    conditions?: $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$Conditions | null | undefined;
    selfHp?: $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfHp | null | undefined;
    enemyHp?: $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyHp | null | undefined;
    selfPrimaryAmmo?: $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfPrimaryAmmo | null | undefined;
    enemyPrimaryAmmo?: $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyPrimaryAmmo | null | undefined;
    selfFuel?: $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfFuel | null | undefined;
    enemyFuel?: $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyFuel | null | undefined;
    selfFlareAmmo?: $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfFlareAmmo | null | undefined;
    selfMaterial?: $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfMaterial | null | undefined;
    enemyMaterial?: $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyMaterial | null | undefined;
    selfAddBuff?: $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfAddBuff | null | undefined;
    enemyAddBuff?: $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyAddBuff | null | undefined;
    selfPromotion?: $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfPromotion | null | undefined;
    selfCoOnboard?: $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfCoOnboard | null | undefined;
    selfActionState?: $Json$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfActionState | null | undefined;
}

export class UnitAttributes extends $ProtoSchemaBase {
    private _conditions?: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$Conditions | null | undefined;
    private _selfHp?: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfHp | null | undefined;
    private _enemyHp?: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyHp | null | undefined;
    private _selfPrimaryAmmo?: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfPrimaryAmmo | null | undefined;
    private _enemyPrimaryAmmo?: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyPrimaryAmmo | null | undefined;
    private _selfFuel?: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfFuel | null | undefined;
    private _enemyFuel?: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyFuel | null | undefined;
    private _selfFlareAmmo?: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfFlareAmmo | null | undefined;
    private _selfMaterial?: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfMaterial | null | undefined;
    private _enemyMaterial?: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyMaterial | null | undefined;
    private _selfAddBuff?: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfAddBuff | null | undefined;
    private _enemyAddBuff?: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyAddBuff | null | undefined;
    private _selfPromotion?: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfPromotion | null | undefined;
    private _selfCoOnboard?: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfCoOnboard | null | undefined;
    private _selfActionState?: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfActionState | null | undefined;

    public static fromJson(obj: UnitAttributesJson): UnitAttributes {
        return new UnitAttributes().loadJson(obj);
    }
    public override loadJson(obj: UnitAttributesJson): this {
        this.setConditions(obj.conditions != null ? $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$Conditions.fromJson(obj.conditions) : null);
        this.setSelfHp(obj.selfHp != null ? $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfHp.fromJson(obj.selfHp) : null);
        this.setEnemyHp(obj.enemyHp != null ? $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyHp.fromJson(obj.enemyHp) : null);
        this.setSelfPrimaryAmmo(obj.selfPrimaryAmmo != null ? $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfPrimaryAmmo.fromJson(obj.selfPrimaryAmmo) : null);
        this.setEnemyPrimaryAmmo(obj.enemyPrimaryAmmo != null ? $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyPrimaryAmmo.fromJson(obj.enemyPrimaryAmmo) : null);
        this.setSelfFuel(obj.selfFuel != null ? $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfFuel.fromJson(obj.selfFuel) : null);
        this.setEnemyFuel(obj.enemyFuel != null ? $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyFuel.fromJson(obj.enemyFuel) : null);
        this.setSelfFlareAmmo(obj.selfFlareAmmo != null ? $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfFlareAmmo.fromJson(obj.selfFlareAmmo) : null);
        this.setSelfMaterial(obj.selfMaterial != null ? $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfMaterial.fromJson(obj.selfMaterial) : null);
        this.setEnemyMaterial(obj.enemyMaterial != null ? $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyMaterial.fromJson(obj.enemyMaterial) : null);
        this.setSelfAddBuff(obj.selfAddBuff != null ? $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfAddBuff.fromJson(obj.selfAddBuff) : null);
        this.setEnemyAddBuff(obj.enemyAddBuff != null ? $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyAddBuff.fromJson(obj.enemyAddBuff) : null);
        this.setSelfPromotion(obj.selfPromotion != null ? $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfPromotion.fromJson(obj.selfPromotion) : null);
        this.setSelfCoOnboard(obj.selfCoOnboard != null ? $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfCoOnboard.fromJson(obj.selfCoOnboard) : null);
        this.setSelfActionState(obj.selfActionState != null ? $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfActionState.fromJson(obj.selfActionState) : null);
        return this;
    }
    public override toJson(obj?: UnitAttributesJson): UnitAttributesJson {
        obj ??= ({} as UnitAttributesJson);

        {
            const value = this.getConditions();
            (value != null) && (obj.conditions = value.toJson());
        }

        {
            const value = this.getSelfHp();
            (value != null) && (obj.selfHp = value.toJson());
        }

        {
            const value = this.getEnemyHp();
            (value != null) && (obj.enemyHp = value.toJson());
        }

        {
            const value = this.getSelfPrimaryAmmo();
            (value != null) && (obj.selfPrimaryAmmo = value.toJson());
        }

        {
            const value = this.getEnemyPrimaryAmmo();
            (value != null) && (obj.enemyPrimaryAmmo = value.toJson());
        }

        {
            const value = this.getSelfFuel();
            (value != null) && (obj.selfFuel = value.toJson());
        }

        {
            const value = this.getEnemyFuel();
            (value != null) && (obj.enemyFuel = value.toJson());
        }

        {
            const value = this.getSelfFlareAmmo();
            (value != null) && (obj.selfFlareAmmo = value.toJson());
        }

        {
            const value = this.getSelfMaterial();
            (value != null) && (obj.selfMaterial = value.toJson());
        }

        {
            const value = this.getEnemyMaterial();
            (value != null) && (obj.enemyMaterial = value.toJson());
        }

        {
            const value = this.getSelfAddBuff();
            (value != null) && (obj.selfAddBuff = value.toJson());
        }

        {
            const value = this.getEnemyAddBuff();
            (value != null) && (obj.enemyAddBuff = value.toJson());
        }

        {
            const value = this.getSelfPromotion();
            (value != null) && (obj.selfPromotion = value.toJson());
        }

        {
            const value = this.getSelfCoOnboard();
            (value != null) && (obj.selfCoOnboard = value.toJson());
        }

        {
            const value = this.getSelfActionState();
            (value != null) && (obj.selfActionState = value.toJson());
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
            const value = this.getSelfHp();
            if (value != null) {
                value.toWriter(writer.uint32(18).fork()).ldelim();
            }
        }

        {
            const value = this.getEnemyHp();
            if (value != null) {
                value.toWriter(writer.uint32(26).fork()).ldelim();
            }
        }

        {
            const value = this.getSelfPrimaryAmmo();
            if (value != null) {
                value.toWriter(writer.uint32(34).fork()).ldelim();
            }
        }

        {
            const value = this.getEnemyPrimaryAmmo();
            if (value != null) {
                value.toWriter(writer.uint32(42).fork()).ldelim();
            }
        }

        {
            const value = this.getSelfFuel();
            if (value != null) {
                value.toWriter(writer.uint32(50).fork()).ldelim();
            }
        }

        {
            const value = this.getEnemyFuel();
            if (value != null) {
                value.toWriter(writer.uint32(58).fork()).ldelim();
            }
        }

        {
            const value = this.getSelfFlareAmmo();
            if (value != null) {
                value.toWriter(writer.uint32(66).fork()).ldelim();
            }
        }

        {
            const value = this.getSelfMaterial();
            if (value != null) {
                value.toWriter(writer.uint32(74).fork()).ldelim();
            }
        }

        {
            const value = this.getEnemyMaterial();
            if (value != null) {
                value.toWriter(writer.uint32(82).fork()).ldelim();
            }
        }

        {
            const value = this.getSelfAddBuff();
            if (value != null) {
                value.toWriter(writer.uint32(90).fork()).ldelim();
            }
        }

        {
            const value = this.getEnemyAddBuff();
            if (value != null) {
                value.toWriter(writer.uint32(98).fork()).ldelim();
            }
        }

        {
            const value = this.getSelfPromotion();
            if (value != null) {
                value.toWriter(writer.uint32(106).fork()).ldelim();
            }
        }

        {
            const value = this.getSelfCoOnboard();
            if (value != null) {
                value.toWriter(writer.uint32(114).fork()).ldelim();
            }
        }

        {
            const value = this.getSelfActionState();
            if (value != null) {
                value.toWriter(writer.uint32(122).fork()).ldelim();
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): UnitAttributes {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new UnitAttributes();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setConditions($Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$Conditions.decode(reader, reader.uint32()));
                    break;

                case 2:
                    msg.setSelfHp($Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfHp.decode(reader, reader.uint32()));
                    break;

                case 3:
                    msg.setEnemyHp($Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyHp.decode(reader, reader.uint32()));
                    break;

                case 4:
                    msg.setSelfPrimaryAmmo($Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfPrimaryAmmo.decode(reader, reader.uint32()));
                    break;

                case 5:
                    msg.setEnemyPrimaryAmmo($Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyPrimaryAmmo.decode(reader, reader.uint32()));
                    break;

                case 6:
                    msg.setSelfFuel($Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfFuel.decode(reader, reader.uint32()));
                    break;

                case 7:
                    msg.setEnemyFuel($Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyFuel.decode(reader, reader.uint32()));
                    break;

                case 8:
                    msg.setSelfFlareAmmo($Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfFlareAmmo.decode(reader, reader.uint32()));
                    break;

                case 9:
                    msg.setSelfMaterial($Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfMaterial.decode(reader, reader.uint32()));
                    break;

                case 10:
                    msg.setEnemyMaterial($Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyMaterial.decode(reader, reader.uint32()));
                    break;

                case 11:
                    msg.setSelfAddBuff($Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfAddBuff.decode(reader, reader.uint32()));
                    break;

                case 12:
                    msg.setEnemyAddBuff($Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyAddBuff.decode(reader, reader.uint32()));
                    break;

                case 13:
                    msg.setSelfPromotion($Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfPromotion.decode(reader, reader.uint32()));
                    break;

                case 14:
                    msg.setSelfCoOnboard($Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfCoOnboard.decode(reader, reader.uint32()));
                    break;

                case 15:
                    msg.setSelfActionState($Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfActionState.decode(reader, reader.uint32()));
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): UnitAttributes {
        return UnitAttributes.decode(this.encode());
    }

    public override getSchemaName(): "UnitAttributes" {
        return "UnitAttributes";
    }

    public checkHasConditions(): boolean {
        return this._conditions != null;
    }
    public getConditions(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$Conditions | null | undefined {
        return this._conditions;
    }
    public setConditions(value: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$Conditions | null | undefined): void {
        this._conditions = value;
    }
    public createIfNotExistsConditions(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$Conditions {
        return this._conditions ??= new $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$Conditions();
    }

    public checkHasSelfHp(): boolean {
        return this._selfHp != null;
    }
    public getSelfHp(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfHp | null | undefined {
        return this._selfHp;
    }
    public setSelfHp(value: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfHp | null | undefined): void {
        this._selfHp = value;
    }
    public createIfNotExistsSelfHp(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfHp {
        return this._selfHp ??= new $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfHp();
    }

    public checkHasEnemyHp(): boolean {
        return this._enemyHp != null;
    }
    public getEnemyHp(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyHp | null | undefined {
        return this._enemyHp;
    }
    public setEnemyHp(value: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyHp | null | undefined): void {
        this._enemyHp = value;
    }
    public createIfNotExistsEnemyHp(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyHp {
        return this._enemyHp ??= new $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyHp();
    }

    public checkHasSelfPrimaryAmmo(): boolean {
        return this._selfPrimaryAmmo != null;
    }
    public getSelfPrimaryAmmo(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfPrimaryAmmo | null | undefined {
        return this._selfPrimaryAmmo;
    }
    public setSelfPrimaryAmmo(value: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfPrimaryAmmo | null | undefined): void {
        this._selfPrimaryAmmo = value;
    }
    public createIfNotExistsSelfPrimaryAmmo(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfPrimaryAmmo {
        return this._selfPrimaryAmmo ??= new $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfPrimaryAmmo();
    }

    public checkHasEnemyPrimaryAmmo(): boolean {
        return this._enemyPrimaryAmmo != null;
    }
    public getEnemyPrimaryAmmo(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyPrimaryAmmo | null | undefined {
        return this._enemyPrimaryAmmo;
    }
    public setEnemyPrimaryAmmo(value: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyPrimaryAmmo | null | undefined): void {
        this._enemyPrimaryAmmo = value;
    }
    public createIfNotExistsEnemyPrimaryAmmo(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyPrimaryAmmo {
        return this._enemyPrimaryAmmo ??= new $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyPrimaryAmmo();
    }

    public checkHasSelfFuel(): boolean {
        return this._selfFuel != null;
    }
    public getSelfFuel(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfFuel | null | undefined {
        return this._selfFuel;
    }
    public setSelfFuel(value: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfFuel | null | undefined): void {
        this._selfFuel = value;
    }
    public createIfNotExistsSelfFuel(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfFuel {
        return this._selfFuel ??= new $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfFuel();
    }

    public checkHasEnemyFuel(): boolean {
        return this._enemyFuel != null;
    }
    public getEnemyFuel(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyFuel | null | undefined {
        return this._enemyFuel;
    }
    public setEnemyFuel(value: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyFuel | null | undefined): void {
        this._enemyFuel = value;
    }
    public createIfNotExistsEnemyFuel(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyFuel {
        return this._enemyFuel ??= new $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyFuel();
    }

    public checkHasSelfFlareAmmo(): boolean {
        return this._selfFlareAmmo != null;
    }
    public getSelfFlareAmmo(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfFlareAmmo | null | undefined {
        return this._selfFlareAmmo;
    }
    public setSelfFlareAmmo(value: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfFlareAmmo | null | undefined): void {
        this._selfFlareAmmo = value;
    }
    public createIfNotExistsSelfFlareAmmo(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfFlareAmmo {
        return this._selfFlareAmmo ??= new $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfFlareAmmo();
    }

    public checkHasSelfMaterial(): boolean {
        return this._selfMaterial != null;
    }
    public getSelfMaterial(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfMaterial | null | undefined {
        return this._selfMaterial;
    }
    public setSelfMaterial(value: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfMaterial | null | undefined): void {
        this._selfMaterial = value;
    }
    public createIfNotExistsSelfMaterial(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfMaterial {
        return this._selfMaterial ??= new $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfMaterial();
    }

    public checkHasEnemyMaterial(): boolean {
        return this._enemyMaterial != null;
    }
    public getEnemyMaterial(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyMaterial | null | undefined {
        return this._enemyMaterial;
    }
    public setEnemyMaterial(value: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyMaterial | null | undefined): void {
        this._enemyMaterial = value;
    }
    public createIfNotExistsEnemyMaterial(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyMaterial {
        return this._enemyMaterial ??= new $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyMaterial();
    }

    public checkHasSelfAddBuff(): boolean {
        return this._selfAddBuff != null;
    }
    public getSelfAddBuff(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfAddBuff | null | undefined {
        return this._selfAddBuff;
    }
    public setSelfAddBuff(value: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfAddBuff | null | undefined): void {
        this._selfAddBuff = value;
    }
    public createIfNotExistsSelfAddBuff(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfAddBuff {
        return this._selfAddBuff ??= new $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfAddBuff();
    }

    public checkHasEnemyAddBuff(): boolean {
        return this._enemyAddBuff != null;
    }
    public getEnemyAddBuff(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyAddBuff | null | undefined {
        return this._enemyAddBuff;
    }
    public setEnemyAddBuff(value: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyAddBuff | null | undefined): void {
        this._enemyAddBuff = value;
    }
    public createIfNotExistsEnemyAddBuff(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyAddBuff {
        return this._enemyAddBuff ??= new $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$EnemyAddBuff();
    }

    public checkHasSelfPromotion(): boolean {
        return this._selfPromotion != null;
    }
    public getSelfPromotion(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfPromotion | null | undefined {
        return this._selfPromotion;
    }
    public setSelfPromotion(value: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfPromotion | null | undefined): void {
        this._selfPromotion = value;
    }
    public createIfNotExistsSelfPromotion(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfPromotion {
        return this._selfPromotion ??= new $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfPromotion();
    }

    public checkHasSelfCoOnboard(): boolean {
        return this._selfCoOnboard != null;
    }
    public getSelfCoOnboard(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfCoOnboard | null | undefined {
        return this._selfCoOnboard;
    }
    public setSelfCoOnboard(value: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfCoOnboard | null | undefined): void {
        this._selfCoOnboard = value;
    }
    public createIfNotExistsSelfCoOnboard(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfCoOnboard {
        return this._selfCoOnboard ??= new $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfCoOnboard();
    }

    public checkHasSelfActionState(): boolean {
        return this._selfActionState != null;
    }
    public getSelfActionState(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfActionState | null | undefined {
        return this._selfActionState;
    }
    public setSelfActionState(value: $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfActionState | null | undefined): void {
        this._selfActionState = value;
    }
    public createIfNotExistsSelfActionState(): $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfActionState {
        return this._selfActionState ??= new $Message$CommonProto$Config$CoSkillCfg$InstantManual$UnitAttributes$SelfActionState();
    }
}
