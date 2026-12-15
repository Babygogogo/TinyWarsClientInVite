import protobuf from "protobufjs/minimal.js";
import { ProtoSchemaBase as $ProtoSchemaBase, type ProtoSchemaJsonBase as $ProtoSchemaJsonBase } from "../../../../$runtime.js";
import { AbleToDoCounterAttacks as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$AbleToDoCounterAttacks, type AbleToDoCounterAttacksJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$AbleToDoCounterAttacks } from "./SelfUnitCommonAttributes/AbleToDoCounterAttacks.js";
import { ArmorPenetrations as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ArmorPenetrations, type ArmorPenetrationsJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ArmorPenetrations } from "./SelfUnitCommonAttributes/ArmorPenetrations.js";
import { AttackRangeOffsets as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$AttackRangeOffsets, type AttackRangeOffsetsJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$AttackRangeOffsets } from "./SelfUnitCommonAttributes/AttackRangeOffsets.js";
import { CaptureAmounts as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CaptureAmounts, type CaptureAmountsJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CaptureAmounts } from "./SelfUnitCommonAttributes/CaptureAmounts.js";
import { CoBoardingCosts as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CoBoardingCosts, type CoBoardingCostsJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CoBoardingCosts } from "./SelfUnitCommonAttributes/CoBoardingCosts.js";
import { CoBoardingPermissions as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CoBoardingPermissions, type CoBoardingPermissionsJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CoBoardingPermissions } from "./SelfUnitCommonAttributes/CoBoardingPermissions.js";
import { Conditions as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Conditions, type ConditionsJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Conditions } from "./SelfUnitCommonAttributes/Conditions.js";
import { DefensePercentOffsets as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$DefensePercentOffsets, type DefensePercentOffsetsJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$DefensePercentOffsets } from "./SelfUnitCommonAttributes/DefensePercentOffsets.js";
import { FuelConsumptions as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$FuelConsumptions, type FuelConsumptionsJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$FuelConsumptions } from "./SelfUnitCommonAttributes/FuelConsumptions.js";
import { ImmuneToCounterAttacks as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ImmuneToCounterAttacks, type ImmuneToCounterAttacksJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ImmuneToCounterAttacks } from "./SelfUnitCommonAttributes/ImmuneToCounterAttacks.js";
import { ImmuneToWeathers as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ImmuneToWeathers, type ImmuneToWeathersJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ImmuneToWeathers } from "./SelfUnitCommonAttributes/ImmuneToWeathers.js";
import { Invisibilities as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Invisibilities, type InvisibilitiesJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Invisibilities } from "./SelfUnitCommonAttributes/Invisibilities.js";
import { LuckRangeOffsets as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$LuckRangeOffsets, type LuckRangeOffsetsJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$LuckRangeOffsets } from "./SelfUnitCommonAttributes/LuckRangeOffsets.js";
import { MoveAndAttack as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveAndAttack, type MoveAndAttackJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveAndAttack } from "./SelfUnitCommonAttributes/MoveAndAttack.js";
import { MoveCosts as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveCosts, type MoveCostsJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveCosts } from "./SelfUnitCommonAttributes/MoveCosts.js";
import { MoveRangeOffsets as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveRangeOffsets, type MoveRangeOffsetsJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveRangeOffsets } from "./SelfUnitCommonAttributes/MoveRangeOffsets.js";
import { OffensePercentOffsets as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$OffensePercentOffsets, type OffensePercentOffsetsJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$OffensePercentOffsets } from "./SelfUnitCommonAttributes/OffensePercentOffsets.js";
import { PromotionOffsetsWhenProduced as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$PromotionOffsetsWhenProduced, type PromotionOffsetsWhenProducedJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$PromotionOffsetsWhenProduced } from "./SelfUnitCommonAttributes/PromotionOffsetsWhenProduced.js";
import { RebornWhenDeleted as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RebornWhenDeleted, type RebornWhenDeletedJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RebornWhenDeleted } from "./SelfUnitCommonAttributes/RebornWhenDeleted.js";
import { ReceiveFullTileDefenseWhenDamaged as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ReceiveFullTileDefenseWhenDamaged, type ReceiveFullTileDefenseWhenDamagedJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ReceiveFullTileDefenseWhenDamaged } from "./SelfUnitCommonAttributes/ReceiveFullTileDefenseWhenDamaged.js";
import { RepairAmounts as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RepairAmounts, type RepairAmountsJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RepairAmounts } from "./SelfUnitCommonAttributes/RepairAmounts.js";
import { RepairCosts as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RepairCosts, type RepairCostsJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RepairCosts } from "./SelfUnitCommonAttributes/RepairCosts.js";
import { Visions as $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Visions, type VisionsJson as $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Visions } from "./SelfUnitCommonAttributes/Visions.js";

export interface SelfUnitCommonAttributesJson extends $ProtoSchemaJsonBase {
    conditions?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Conditions | null | undefined;
    offensePercentOffsets?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$OffensePercentOffsets | null | undefined;
    defensePercentOffsets?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$DefensePercentOffsets | null | undefined;
    moveRangeOffsets?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveRangeOffsets | null | undefined;
    attackRangeOffsets?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$AttackRangeOffsets | null | undefined;
    visions?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Visions | null | undefined;
    fuelConsumptions?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$FuelConsumptions | null | undefined;
    luckRangeOffsets?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$LuckRangeOffsets | null | undefined;
    coBoardingCosts?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CoBoardingCosts | null | undefined;
    coBoardingPermissions?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CoBoardingPermissions | null | undefined;
    captureAmounts?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CaptureAmounts | null | undefined;
    immuneToWeathers?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ImmuneToWeathers | null | undefined;
    moveCosts?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveCosts | null | undefined;
    armorPenetrations?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ArmorPenetrations | null | undefined;
    receiveFullTileDefenseWhenDamaged?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ReceiveFullTileDefenseWhenDamaged | null | undefined;
    invisibilities?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Invisibilities | null | undefined;
    immuneToCounterAttacks?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ImmuneToCounterAttacks | null | undefined;
    ableToDoCounterAttacks?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$AbleToDoCounterAttacks | null | undefined;
    repairAmounts?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RepairAmounts | null | undefined;
    promotionOffsetsWhenProduced?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$PromotionOffsetsWhenProduced | null | undefined;
    repairCosts?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RepairCosts | null | undefined;
    moveAndAttack?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveAndAttack | null | undefined;
    rebornWhenDeleted?: $Json$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RebornWhenDeleted | null | undefined;
}

export class SelfUnitCommonAttributes extends $ProtoSchemaBase {
    private _conditions?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Conditions | null | undefined;
    private _offensePercentOffsets?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$OffensePercentOffsets | null | undefined;
    private _defensePercentOffsets?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$DefensePercentOffsets | null | undefined;
    private _moveRangeOffsets?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveRangeOffsets | null | undefined;
    private _attackRangeOffsets?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$AttackRangeOffsets | null | undefined;
    private _visions?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Visions | null | undefined;
    private _fuelConsumptions?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$FuelConsumptions | null | undefined;
    private _luckRangeOffsets?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$LuckRangeOffsets | null | undefined;
    private _coBoardingCosts?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CoBoardingCosts | null | undefined;
    private _coBoardingPermissions?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CoBoardingPermissions | null | undefined;
    private _captureAmounts?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CaptureAmounts | null | undefined;
    private _immuneToWeathers?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ImmuneToWeathers | null | undefined;
    private _moveCosts?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveCosts | null | undefined;
    private _armorPenetrations?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ArmorPenetrations | null | undefined;
    private _receiveFullTileDefenseWhenDamaged?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ReceiveFullTileDefenseWhenDamaged | null | undefined;
    private _invisibilities?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Invisibilities | null | undefined;
    private _immuneToCounterAttacks?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ImmuneToCounterAttacks | null | undefined;
    private _ableToDoCounterAttacks?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$AbleToDoCounterAttacks | null | undefined;
    private _repairAmounts?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RepairAmounts | null | undefined;
    private _promotionOffsetsWhenProduced?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$PromotionOffsetsWhenProduced | null | undefined;
    private _repairCosts?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RepairCosts | null | undefined;
    private _moveAndAttack?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveAndAttack | null | undefined;
    private _rebornWhenDeleted?: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RebornWhenDeleted | null | undefined;

    public static fromJson(obj: SelfUnitCommonAttributesJson): SelfUnitCommonAttributes {
        return new SelfUnitCommonAttributes().loadJson(obj);
    }
    public override loadJson(obj: SelfUnitCommonAttributesJson): this {
        this.setConditions(obj.conditions != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Conditions.fromJson(obj.conditions) : null);
        this.setOffensePercentOffsets(obj.offensePercentOffsets != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$OffensePercentOffsets.fromJson(obj.offensePercentOffsets) : null);
        this.setDefensePercentOffsets(obj.defensePercentOffsets != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$DefensePercentOffsets.fromJson(obj.defensePercentOffsets) : null);
        this.setMoveRangeOffsets(obj.moveRangeOffsets != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveRangeOffsets.fromJson(obj.moveRangeOffsets) : null);
        this.setAttackRangeOffsets(obj.attackRangeOffsets != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$AttackRangeOffsets.fromJson(obj.attackRangeOffsets) : null);
        this.setVisions(obj.visions != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Visions.fromJson(obj.visions) : null);
        this.setFuelConsumptions(obj.fuelConsumptions != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$FuelConsumptions.fromJson(obj.fuelConsumptions) : null);
        this.setLuckRangeOffsets(obj.luckRangeOffsets != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$LuckRangeOffsets.fromJson(obj.luckRangeOffsets) : null);
        this.setCoBoardingCosts(obj.coBoardingCosts != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CoBoardingCosts.fromJson(obj.coBoardingCosts) : null);
        this.setCoBoardingPermissions(obj.coBoardingPermissions != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CoBoardingPermissions.fromJson(obj.coBoardingPermissions) : null);
        this.setCaptureAmounts(obj.captureAmounts != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CaptureAmounts.fromJson(obj.captureAmounts) : null);
        this.setImmuneToWeathers(obj.immuneToWeathers != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ImmuneToWeathers.fromJson(obj.immuneToWeathers) : null);
        this.setMoveCosts(obj.moveCosts != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveCosts.fromJson(obj.moveCosts) : null);
        this.setArmorPenetrations(obj.armorPenetrations != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ArmorPenetrations.fromJson(obj.armorPenetrations) : null);
        this.setReceiveFullTileDefenseWhenDamaged(obj.receiveFullTileDefenseWhenDamaged != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ReceiveFullTileDefenseWhenDamaged.fromJson(obj.receiveFullTileDefenseWhenDamaged) : null);
        this.setInvisibilities(obj.invisibilities != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Invisibilities.fromJson(obj.invisibilities) : null);
        this.setImmuneToCounterAttacks(obj.immuneToCounterAttacks != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ImmuneToCounterAttacks.fromJson(obj.immuneToCounterAttacks) : null);
        this.setAbleToDoCounterAttacks(obj.ableToDoCounterAttacks != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$AbleToDoCounterAttacks.fromJson(obj.ableToDoCounterAttacks) : null);
        this.setRepairAmounts(obj.repairAmounts != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RepairAmounts.fromJson(obj.repairAmounts) : null);
        this.setPromotionOffsetsWhenProduced(obj.promotionOffsetsWhenProduced != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$PromotionOffsetsWhenProduced.fromJson(obj.promotionOffsetsWhenProduced) : null);
        this.setRepairCosts(obj.repairCosts != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RepairCosts.fromJson(obj.repairCosts) : null);
        this.setMoveAndAttack(obj.moveAndAttack != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveAndAttack.fromJson(obj.moveAndAttack) : null);
        this.setRebornWhenDeleted(obj.rebornWhenDeleted != null ? $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RebornWhenDeleted.fromJson(obj.rebornWhenDeleted) : null);
        return this;
    }
    public override toJson(obj?: SelfUnitCommonAttributesJson): SelfUnitCommonAttributesJson {
        obj ??= ({} as SelfUnitCommonAttributesJson);

        {
            const value = this.getConditions();
            (value != null) && (obj.conditions = value.toJson());
        }

        {
            const value = this.getOffensePercentOffsets();
            (value != null) && (obj.offensePercentOffsets = value.toJson());
        }

        {
            const value = this.getDefensePercentOffsets();
            (value != null) && (obj.defensePercentOffsets = value.toJson());
        }

        {
            const value = this.getMoveRangeOffsets();
            (value != null) && (obj.moveRangeOffsets = value.toJson());
        }

        {
            const value = this.getAttackRangeOffsets();
            (value != null) && (obj.attackRangeOffsets = value.toJson());
        }

        {
            const value = this.getVisions();
            (value != null) && (obj.visions = value.toJson());
        }

        {
            const value = this.getFuelConsumptions();
            (value != null) && (obj.fuelConsumptions = value.toJson());
        }

        {
            const value = this.getLuckRangeOffsets();
            (value != null) && (obj.luckRangeOffsets = value.toJson());
        }

        {
            const value = this.getCoBoardingCosts();
            (value != null) && (obj.coBoardingCosts = value.toJson());
        }

        {
            const value = this.getCoBoardingPermissions();
            (value != null) && (obj.coBoardingPermissions = value.toJson());
        }

        {
            const value = this.getCaptureAmounts();
            (value != null) && (obj.captureAmounts = value.toJson());
        }

        {
            const value = this.getImmuneToWeathers();
            (value != null) && (obj.immuneToWeathers = value.toJson());
        }

        {
            const value = this.getMoveCosts();
            (value != null) && (obj.moveCosts = value.toJson());
        }

        {
            const value = this.getArmorPenetrations();
            (value != null) && (obj.armorPenetrations = value.toJson());
        }

        {
            const value = this.getReceiveFullTileDefenseWhenDamaged();
            (value != null) && (obj.receiveFullTileDefenseWhenDamaged = value.toJson());
        }

        {
            const value = this.getInvisibilities();
            (value != null) && (obj.invisibilities = value.toJson());
        }

        {
            const value = this.getImmuneToCounterAttacks();
            (value != null) && (obj.immuneToCounterAttacks = value.toJson());
        }

        {
            const value = this.getAbleToDoCounterAttacks();
            (value != null) && (obj.ableToDoCounterAttacks = value.toJson());
        }

        {
            const value = this.getRepairAmounts();
            (value != null) && (obj.repairAmounts = value.toJson());
        }

        {
            const value = this.getPromotionOffsetsWhenProduced();
            (value != null) && (obj.promotionOffsetsWhenProduced = value.toJson());
        }

        {
            const value = this.getRepairCosts();
            (value != null) && (obj.repairCosts = value.toJson());
        }

        {
            const value = this.getMoveAndAttack();
            (value != null) && (obj.moveAndAttack = value.toJson());
        }

        {
            const value = this.getRebornWhenDeleted();
            (value != null) && (obj.rebornWhenDeleted = value.toJson());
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
            const value = this.getOffensePercentOffsets();
            if (value != null) {
                value.toWriter(writer.uint32(18).fork()).ldelim();
            }
        }

        {
            const value = this.getDefensePercentOffsets();
            if (value != null) {
                value.toWriter(writer.uint32(26).fork()).ldelim();
            }
        }

        {
            const value = this.getMoveRangeOffsets();
            if (value != null) {
                value.toWriter(writer.uint32(34).fork()).ldelim();
            }
        }

        {
            const value = this.getAttackRangeOffsets();
            if (value != null) {
                value.toWriter(writer.uint32(42).fork()).ldelim();
            }
        }

        {
            const value = this.getVisions();
            if (value != null) {
                value.toWriter(writer.uint32(50).fork()).ldelim();
            }
        }

        {
            const value = this.getFuelConsumptions();
            if (value != null) {
                value.toWriter(writer.uint32(58).fork()).ldelim();
            }
        }

        {
            const value = this.getLuckRangeOffsets();
            if (value != null) {
                value.toWriter(writer.uint32(66).fork()).ldelim();
            }
        }

        {
            const value = this.getCoBoardingCosts();
            if (value != null) {
                value.toWriter(writer.uint32(74).fork()).ldelim();
            }
        }

        {
            const value = this.getCoBoardingPermissions();
            if (value != null) {
                value.toWriter(writer.uint32(82).fork()).ldelim();
            }
        }

        {
            const value = this.getCaptureAmounts();
            if (value != null) {
                value.toWriter(writer.uint32(90).fork()).ldelim();
            }
        }

        {
            const value = this.getImmuneToWeathers();
            if (value != null) {
                value.toWriter(writer.uint32(98).fork()).ldelim();
            }
        }

        {
            const value = this.getMoveCosts();
            if (value != null) {
                value.toWriter(writer.uint32(106).fork()).ldelim();
            }
        }

        {
            const value = this.getArmorPenetrations();
            if (value != null) {
                value.toWriter(writer.uint32(114).fork()).ldelim();
            }
        }

        {
            const value = this.getReceiveFullTileDefenseWhenDamaged();
            if (value != null) {
                value.toWriter(writer.uint32(122).fork()).ldelim();
            }
        }

        {
            const value = this.getInvisibilities();
            if (value != null) {
                value.toWriter(writer.uint32(130).fork()).ldelim();
            }
        }

        {
            const value = this.getImmuneToCounterAttacks();
            if (value != null) {
                value.toWriter(writer.uint32(138).fork()).ldelim();
            }
        }

        {
            const value = this.getAbleToDoCounterAttacks();
            if (value != null) {
                value.toWriter(writer.uint32(146).fork()).ldelim();
            }
        }

        {
            const value = this.getRepairAmounts();
            if (value != null) {
                value.toWriter(writer.uint32(154).fork()).ldelim();
            }
        }

        {
            const value = this.getPromotionOffsetsWhenProduced();
            if (value != null) {
                value.toWriter(writer.uint32(162).fork()).ldelim();
            }
        }

        {
            const value = this.getRepairCosts();
            if (value != null) {
                value.toWriter(writer.uint32(170).fork()).ldelim();
            }
        }

        {
            const value = this.getMoveAndAttack();
            if (value != null) {
                value.toWriter(writer.uint32(178).fork()).ldelim();
            }
        }

        {
            const value = this.getRebornWhenDeleted();
            if (value != null) {
                value.toWriter(writer.uint32(186).fork()).ldelim();
            }
        }

        return writer;
    }

    public static decode(reader: Uint8Array | protobuf.Reader, length?: number): SelfUnitCommonAttributes {
        if (!(reader instanceof protobuf.Reader)) {
            reader = protobuf.Reader.create(reader);
        }

        const end = length == null ? reader.len : reader.pos + length;
        const msg = new SelfUnitCommonAttributes();
        while (reader.pos < end) {
            const tag = reader.uint32();
            switch (tag >>> 3) {
                case 1:
                    msg.setConditions($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Conditions.decode(reader, reader.uint32()));
                    break;

                case 2:
                    msg.setOffensePercentOffsets($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$OffensePercentOffsets.decode(reader, reader.uint32()));
                    break;

                case 3:
                    msg.setDefensePercentOffsets($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$DefensePercentOffsets.decode(reader, reader.uint32()));
                    break;

                case 4:
                    msg.setMoveRangeOffsets($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveRangeOffsets.decode(reader, reader.uint32()));
                    break;

                case 5:
                    msg.setAttackRangeOffsets($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$AttackRangeOffsets.decode(reader, reader.uint32()));
                    break;

                case 6:
                    msg.setVisions($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Visions.decode(reader, reader.uint32()));
                    break;

                case 7:
                    msg.setFuelConsumptions($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$FuelConsumptions.decode(reader, reader.uint32()));
                    break;

                case 8:
                    msg.setLuckRangeOffsets($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$LuckRangeOffsets.decode(reader, reader.uint32()));
                    break;

                case 9:
                    msg.setCoBoardingCosts($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CoBoardingCosts.decode(reader, reader.uint32()));
                    break;

                case 10:
                    msg.setCoBoardingPermissions($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CoBoardingPermissions.decode(reader, reader.uint32()));
                    break;

                case 11:
                    msg.setCaptureAmounts($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CaptureAmounts.decode(reader, reader.uint32()));
                    break;

                case 12:
                    msg.setImmuneToWeathers($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ImmuneToWeathers.decode(reader, reader.uint32()));
                    break;

                case 13:
                    msg.setMoveCosts($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveCosts.decode(reader, reader.uint32()));
                    break;

                case 14:
                    msg.setArmorPenetrations($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ArmorPenetrations.decode(reader, reader.uint32()));
                    break;

                case 15:
                    msg.setReceiveFullTileDefenseWhenDamaged($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ReceiveFullTileDefenseWhenDamaged.decode(reader, reader.uint32()));
                    break;

                case 16:
                    msg.setInvisibilities($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Invisibilities.decode(reader, reader.uint32()));
                    break;

                case 17:
                    msg.setImmuneToCounterAttacks($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ImmuneToCounterAttacks.decode(reader, reader.uint32()));
                    break;

                case 18:
                    msg.setAbleToDoCounterAttacks($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$AbleToDoCounterAttacks.decode(reader, reader.uint32()));
                    break;

                case 19:
                    msg.setRepairAmounts($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RepairAmounts.decode(reader, reader.uint32()));
                    break;

                case 20:
                    msg.setPromotionOffsetsWhenProduced($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$PromotionOffsetsWhenProduced.decode(reader, reader.uint32()));
                    break;

                case 21:
                    msg.setRepairCosts($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RepairCosts.decode(reader, reader.uint32()));
                    break;

                case 22:
                    msg.setMoveAndAttack($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveAndAttack.decode(reader, reader.uint32()));
                    break;

                case 23:
                    msg.setRebornWhenDeleted($Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RebornWhenDeleted.decode(reader, reader.uint32()));
                    break;

                default:
                    reader.skipType(tag & 7);
                    break;
            }
        }

        return msg;
    }

    public override clone(): SelfUnitCommonAttributes {
        return SelfUnitCommonAttributes.decode(this.encode());
    }

    public override getSchemaName(): "SelfUnitCommonAttributes" {
        return "SelfUnitCommonAttributes";
    }

    public checkHasConditions(): boolean {
        return this._conditions != null;
    }
    public getConditions(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Conditions | null | undefined {
        return this._conditions;
    }
    public setConditions(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Conditions | null | undefined): void {
        this._conditions = value;
    }
    public createIfNotExistsConditions(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Conditions {
        return this._conditions ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Conditions();
    }

    public checkHasOffensePercentOffsets(): boolean {
        return this._offensePercentOffsets != null;
    }
    public getOffensePercentOffsets(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$OffensePercentOffsets | null | undefined {
        return this._offensePercentOffsets;
    }
    public setOffensePercentOffsets(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$OffensePercentOffsets | null | undefined): void {
        this._offensePercentOffsets = value;
    }
    public createIfNotExistsOffensePercentOffsets(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$OffensePercentOffsets {
        return this._offensePercentOffsets ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$OffensePercentOffsets();
    }

    public checkHasDefensePercentOffsets(): boolean {
        return this._defensePercentOffsets != null;
    }
    public getDefensePercentOffsets(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$DefensePercentOffsets | null | undefined {
        return this._defensePercentOffsets;
    }
    public setDefensePercentOffsets(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$DefensePercentOffsets | null | undefined): void {
        this._defensePercentOffsets = value;
    }
    public createIfNotExistsDefensePercentOffsets(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$DefensePercentOffsets {
        return this._defensePercentOffsets ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$DefensePercentOffsets();
    }

    public checkHasMoveRangeOffsets(): boolean {
        return this._moveRangeOffsets != null;
    }
    public getMoveRangeOffsets(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveRangeOffsets | null | undefined {
        return this._moveRangeOffsets;
    }
    public setMoveRangeOffsets(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveRangeOffsets | null | undefined): void {
        this._moveRangeOffsets = value;
    }
    public createIfNotExistsMoveRangeOffsets(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveRangeOffsets {
        return this._moveRangeOffsets ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveRangeOffsets();
    }

    public checkHasAttackRangeOffsets(): boolean {
        return this._attackRangeOffsets != null;
    }
    public getAttackRangeOffsets(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$AttackRangeOffsets | null | undefined {
        return this._attackRangeOffsets;
    }
    public setAttackRangeOffsets(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$AttackRangeOffsets | null | undefined): void {
        this._attackRangeOffsets = value;
    }
    public createIfNotExistsAttackRangeOffsets(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$AttackRangeOffsets {
        return this._attackRangeOffsets ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$AttackRangeOffsets();
    }

    public checkHasVisions(): boolean {
        return this._visions != null;
    }
    public getVisions(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Visions | null | undefined {
        return this._visions;
    }
    public setVisions(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Visions | null | undefined): void {
        this._visions = value;
    }
    public createIfNotExistsVisions(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Visions {
        return this._visions ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Visions();
    }

    public checkHasFuelConsumptions(): boolean {
        return this._fuelConsumptions != null;
    }
    public getFuelConsumptions(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$FuelConsumptions | null | undefined {
        return this._fuelConsumptions;
    }
    public setFuelConsumptions(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$FuelConsumptions | null | undefined): void {
        this._fuelConsumptions = value;
    }
    public createIfNotExistsFuelConsumptions(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$FuelConsumptions {
        return this._fuelConsumptions ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$FuelConsumptions();
    }

    public checkHasLuckRangeOffsets(): boolean {
        return this._luckRangeOffsets != null;
    }
    public getLuckRangeOffsets(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$LuckRangeOffsets | null | undefined {
        return this._luckRangeOffsets;
    }
    public setLuckRangeOffsets(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$LuckRangeOffsets | null | undefined): void {
        this._luckRangeOffsets = value;
    }
    public createIfNotExistsLuckRangeOffsets(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$LuckRangeOffsets {
        return this._luckRangeOffsets ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$LuckRangeOffsets();
    }

    public checkHasCoBoardingCosts(): boolean {
        return this._coBoardingCosts != null;
    }
    public getCoBoardingCosts(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CoBoardingCosts | null | undefined {
        return this._coBoardingCosts;
    }
    public setCoBoardingCosts(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CoBoardingCosts | null | undefined): void {
        this._coBoardingCosts = value;
    }
    public createIfNotExistsCoBoardingCosts(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CoBoardingCosts {
        return this._coBoardingCosts ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CoBoardingCosts();
    }

    public checkHasCoBoardingPermissions(): boolean {
        return this._coBoardingPermissions != null;
    }
    public getCoBoardingPermissions(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CoBoardingPermissions | null | undefined {
        return this._coBoardingPermissions;
    }
    public setCoBoardingPermissions(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CoBoardingPermissions | null | undefined): void {
        this._coBoardingPermissions = value;
    }
    public createIfNotExistsCoBoardingPermissions(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CoBoardingPermissions {
        return this._coBoardingPermissions ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CoBoardingPermissions();
    }

    public checkHasCaptureAmounts(): boolean {
        return this._captureAmounts != null;
    }
    public getCaptureAmounts(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CaptureAmounts | null | undefined {
        return this._captureAmounts;
    }
    public setCaptureAmounts(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CaptureAmounts | null | undefined): void {
        this._captureAmounts = value;
    }
    public createIfNotExistsCaptureAmounts(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CaptureAmounts {
        return this._captureAmounts ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$CaptureAmounts();
    }

    public checkHasImmuneToWeathers(): boolean {
        return this._immuneToWeathers != null;
    }
    public getImmuneToWeathers(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ImmuneToWeathers | null | undefined {
        return this._immuneToWeathers;
    }
    public setImmuneToWeathers(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ImmuneToWeathers | null | undefined): void {
        this._immuneToWeathers = value;
    }
    public createIfNotExistsImmuneToWeathers(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ImmuneToWeathers {
        return this._immuneToWeathers ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ImmuneToWeathers();
    }

    public checkHasMoveCosts(): boolean {
        return this._moveCosts != null;
    }
    public getMoveCosts(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveCosts | null | undefined {
        return this._moveCosts;
    }
    public setMoveCosts(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveCosts | null | undefined): void {
        this._moveCosts = value;
    }
    public createIfNotExistsMoveCosts(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveCosts {
        return this._moveCosts ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveCosts();
    }

    public checkHasArmorPenetrations(): boolean {
        return this._armorPenetrations != null;
    }
    public getArmorPenetrations(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ArmorPenetrations | null | undefined {
        return this._armorPenetrations;
    }
    public setArmorPenetrations(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ArmorPenetrations | null | undefined): void {
        this._armorPenetrations = value;
    }
    public createIfNotExistsArmorPenetrations(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ArmorPenetrations {
        return this._armorPenetrations ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ArmorPenetrations();
    }

    public checkHasReceiveFullTileDefenseWhenDamaged(): boolean {
        return this._receiveFullTileDefenseWhenDamaged != null;
    }
    public getReceiveFullTileDefenseWhenDamaged(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ReceiveFullTileDefenseWhenDamaged | null | undefined {
        return this._receiveFullTileDefenseWhenDamaged;
    }
    public setReceiveFullTileDefenseWhenDamaged(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ReceiveFullTileDefenseWhenDamaged | null | undefined): void {
        this._receiveFullTileDefenseWhenDamaged = value;
    }
    public createIfNotExistsReceiveFullTileDefenseWhenDamaged(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ReceiveFullTileDefenseWhenDamaged {
        return this._receiveFullTileDefenseWhenDamaged ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ReceiveFullTileDefenseWhenDamaged();
    }

    public checkHasInvisibilities(): boolean {
        return this._invisibilities != null;
    }
    public getInvisibilities(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Invisibilities | null | undefined {
        return this._invisibilities;
    }
    public setInvisibilities(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Invisibilities | null | undefined): void {
        this._invisibilities = value;
    }
    public createIfNotExistsInvisibilities(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Invisibilities {
        return this._invisibilities ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$Invisibilities();
    }

    public checkHasImmuneToCounterAttacks(): boolean {
        return this._immuneToCounterAttacks != null;
    }
    public getImmuneToCounterAttacks(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ImmuneToCounterAttacks | null | undefined {
        return this._immuneToCounterAttacks;
    }
    public setImmuneToCounterAttacks(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ImmuneToCounterAttacks | null | undefined): void {
        this._immuneToCounterAttacks = value;
    }
    public createIfNotExistsImmuneToCounterAttacks(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ImmuneToCounterAttacks {
        return this._immuneToCounterAttacks ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$ImmuneToCounterAttacks();
    }

    public checkHasAbleToDoCounterAttacks(): boolean {
        return this._ableToDoCounterAttacks != null;
    }
    public getAbleToDoCounterAttacks(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$AbleToDoCounterAttacks | null | undefined {
        return this._ableToDoCounterAttacks;
    }
    public setAbleToDoCounterAttacks(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$AbleToDoCounterAttacks | null | undefined): void {
        this._ableToDoCounterAttacks = value;
    }
    public createIfNotExistsAbleToDoCounterAttacks(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$AbleToDoCounterAttacks {
        return this._ableToDoCounterAttacks ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$AbleToDoCounterAttacks();
    }

    public checkHasRepairAmounts(): boolean {
        return this._repairAmounts != null;
    }
    public getRepairAmounts(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RepairAmounts | null | undefined {
        return this._repairAmounts;
    }
    public setRepairAmounts(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RepairAmounts | null | undefined): void {
        this._repairAmounts = value;
    }
    public createIfNotExistsRepairAmounts(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RepairAmounts {
        return this._repairAmounts ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RepairAmounts();
    }

    public checkHasPromotionOffsetsWhenProduced(): boolean {
        return this._promotionOffsetsWhenProduced != null;
    }
    public getPromotionOffsetsWhenProduced(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$PromotionOffsetsWhenProduced | null | undefined {
        return this._promotionOffsetsWhenProduced;
    }
    public setPromotionOffsetsWhenProduced(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$PromotionOffsetsWhenProduced | null | undefined): void {
        this._promotionOffsetsWhenProduced = value;
    }
    public createIfNotExistsPromotionOffsetsWhenProduced(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$PromotionOffsetsWhenProduced {
        return this._promotionOffsetsWhenProduced ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$PromotionOffsetsWhenProduced();
    }

    public checkHasRepairCosts(): boolean {
        return this._repairCosts != null;
    }
    public getRepairCosts(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RepairCosts | null | undefined {
        return this._repairCosts;
    }
    public setRepairCosts(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RepairCosts | null | undefined): void {
        this._repairCosts = value;
    }
    public createIfNotExistsRepairCosts(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RepairCosts {
        return this._repairCosts ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RepairCosts();
    }

    public checkHasMoveAndAttack(): boolean {
        return this._moveAndAttack != null;
    }
    public getMoveAndAttack(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveAndAttack | null | undefined {
        return this._moveAndAttack;
    }
    public setMoveAndAttack(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveAndAttack | null | undefined): void {
        this._moveAndAttack = value;
    }
    public createIfNotExistsMoveAndAttack(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveAndAttack {
        return this._moveAndAttack ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$MoveAndAttack();
    }

    public checkHasRebornWhenDeleted(): boolean {
        return this._rebornWhenDeleted != null;
    }
    public getRebornWhenDeleted(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RebornWhenDeleted | null | undefined {
        return this._rebornWhenDeleted;
    }
    public setRebornWhenDeleted(value: $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RebornWhenDeleted | null | undefined): void {
        this._rebornWhenDeleted = value;
    }
    public createIfNotExistsRebornWhenDeleted(): $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RebornWhenDeleted {
        return this._rebornWhenDeleted ??= new $Message$CommonProto$Config$CoSkillCfg$Persistent$SelfUnitCommonAttributes$RebornWhenDeleted();
    }
}
