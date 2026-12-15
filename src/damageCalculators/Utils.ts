import {
    AuxiliaryTypes_BattleInfo,
    AuxiliaryTypes_GridIndex,
    Cos_Constants,
    CoSkills_Utils_InstantMisc_AfterBattle_SelfFund,
    CoSkills_Utils_InstantMisc_AfterBattle_UnitCoOnboard,
    CoSkills_Utils_InstantMisc_AfterBattle_UnitPromotion,
    DamageCalculators_Constants,
    Destructions_Utils,
    Helpers_Misc,
    Helpers_Team,
    Numbers_Constants,
    Numbers_Utils,
    Players_Constants,
    Units_Constants,
    Units_Utils_Common,
    Utils_ClientErrorCode,
    Visibilities_Utils,
    type AuxiliaryTypes_AuxiliaryTypes,
    type BaseWar_Model_War,
    type GameConfigs_GameConfig,
    type Players_Player,
    type Tiles_Tile,
    type Units_Unit,
    type Units_UnitMap,
} from "../internal.ts";
import { BattleDamageInfo } from "../proto/schema/CommonProto/Structure/BattleDamageInfo.ts";
import { WsUnitStatistics } from "../proto/schema/CommonProto/WarSerialization/WsUnitStatistics.ts";

function checkIsInAttackRange({ gridIndex1, gridIndex2, minAttackRange1, maxAttackRange1 }: {
    gridIndex1      : AuxiliaryTypes_GridIndex.GridIndex;
    gridIndex2      : AuxiliaryTypes_GridIndex.GridIndex;
    minAttackRange1  : number | null;
    maxAttackRange1  : number | null;
}): boolean {
    if ((minAttackRange1 == null) || (maxAttackRange1 == null)) {
        return false;
    } else {
        const distance = gridIndex1.getDistance(gridIndex2);
        return (distance >= minAttackRange1) && (distance <= maxAttackRange1);
    }
}

function getLuckValue(war: BaseWar_Model_War.War, attackerUnit: Units_Unit.Unit, attackerGridIndex: AuxiliaryTypes_GridIndex.GridIndex, isEstimated: boolean): number {
    const playerIndex               = attackerUnit.getPlayerIndex();
    const playerRule                = war.getCommonSettingManager().getPlayerRule(playerIndex);
    const lowerLimitForSettings     = playerRule.getLuckLowerLimit();
    const upperLimitForSettings     = playerRule.getLuckUpperLimit();
    const lowerLimitModifierByOpa   = war.getWarEventManager().getOpaLuckLowerLimitModifier(attackerUnit, attackerGridIndex);
    const upperLimitModifierByOpa   = war.getWarEventManager().getOpaLuckUpperLimitModifier(attackerUnit, attackerGridIndex);
    const modifierByCo              = attackerUnit.getLuckLimitModifierByCo(attackerGridIndex);
    let lowerLimit                  = lowerLimitForSettings + modifierByCo.lower + lowerLimitModifierByOpa;
    let upperLimit                  = upperLimitForSettings + modifierByCo.upper + upperLimitModifierByOpa;
    if (lowerLimit > upperLimit) {
        [lowerLimit, upperLimit] = [upperLimit, lowerLimit];
    }
    lowerLimit = Math.ceil(lowerLimit);
    upperLimit = Math.floor(upperLimit);

    if (isEstimated) {
        return Math.min(lowerLimit, upperLimit);
    } else {
        const randomNumber = war.getRandomNumberManager().getAndTickNextNumber();
        return Math.floor(randomNumber * (Math.abs(upperLimit - lowerLimit) + 1)) + Math.min(lowerLimit, upperLimit);
    }
}

export function getDamageMultiplierForDefenseBonus(gcData: GameConfigs_GameConfig.GameConfig, bonus: number): number {    // DONE
    const formulaTypeId = gcData.getSystemCfg().getDamageFormulaTypeId();
    if (formulaTypeId === DamageCalculators_Constants.DamageFormulaTypeId.Dor) {
        return (bonus >= 0)
            ? 1 / (1 + bonus / 100)
            : 1 - bonus / 100;

    } else if (formulaTypeId === DamageCalculators_Constants.DamageFormulaTypeId.Trilogy) {
        return Math.max(0, 1 - bonus / 100);

    } else {
        throw Helpers_Misc.newError(`Invalid formula type: ${formulaTypeId}`);
    }
}

function getAttackBonusMultiplier({ war, attacker, attackerGridIndex, isCounter, observerTeamIndexSet, useDamagePreviewSettings }: {
    war                         : BaseWar_Model_War.War;
    attacker                    : Units_Unit.Unit;
    attackerGridIndex           : AuxiliaryTypes_GridIndex.GridIndex;
    targetUnit                  : Units_Unit.Unit | null;
    targetGridIndex             : AuxiliaryTypes_GridIndex.GridIndex;
    isCounter                   : boolean;
    observerTeamIndexSet        : Set<number> | null;
    useDamagePreviewSettings    : boolean;
}): number {
    const attackerPlayerIndex       = attacker.getPlayerIndex();
    const amountFromCommonSettings  = war.getCommonSettingManager().getPlayerRule(attackerPlayerIndex).getAttackPowerModifier();
    const amountFromGlobalTiles     = war.getTileMap().getTotalGlobalAttackBonus(attackerPlayerIndex, observerTeamIndexSet, useDamagePreviewSettings);
    const amountFromPromotion       = attacker.getPromotionAttackBonus();
    const amountFromOpa             = war.getWarEventManager().getOpaAttackPowerModifier(attacker, attackerGridIndex);
    const amountFromWeather         = attacker.getAttackModifierByWeather(attackerGridIndex, observerTeamIndexSet, useDamagePreviewSettings);
    const amountFromCo              = attacker.getAttackModifierByCo({
        selfGridIndex            : attackerGridIndex,
        isCounter                : isCounter,
        observerTeamIndexSet     : observerTeamIndexSet,
        useDamagePreviewSettings : useDamagePreviewSettings,
    });

    const totalAmount = amountFromCommonSettings
        + amountFromGlobalTiles
        + amountFromPromotion
        + amountFromOpa
        + amountFromWeather
        + amountFromCo;
    return Math.max(1 + totalAmount / 100, 0);
}

function getDefenseBonusMultiplierForUnit({ war, attacker, attackerGridIndex, target, targetGridIndex, observerTeamIndexSet, useDamagePreviewSettings }: {
    war                         : BaseWar_Model_War.War;
    attacker                    : Units_Unit.Unit;
    attackerGridIndex           : AuxiliaryTypes_GridIndex.GridIndex;
    target                      : Units_Unit.Unit;
    targetGridIndex             : AuxiliaryTypes_GridIndex.GridIndex;
    isCounter                   : boolean;
    observerTeamIndexSet        : Set<number> | null;
    useDamagePreviewSettings    : boolean;
}): number {
    const tileMap               = war.getTileMap();
    const targetPlayerIndex     = target.getPlayerIndex();
    const amountFromTile        = tileMap.getTile(targetGridIndex).getDefenseAmountForUnit(target, observerTeamIndexSet, useDamagePreviewSettings);
    const amountFromPromotion   = target.getPromotionDefenseBonus();
    const amountFromRule        = war.getCommonSettingManager().getPlayerRule(targetPlayerIndex).getDefenseModifier();
    const amountFromOpa         = war.getWarEventManager().getOpaDefenseModifier(target, targetGridIndex);
    const amountFromGlobalTiles = tileMap.getTotalGlobalDefenseBonus(targetPlayerIndex, observerTeamIndexSet, useDamagePreviewSettings);
    const amountFromCo          = target.getDefenseModifierByCo({
        selfGridIndex            : targetGridIndex,
        attackerUnitTypeId       : attacker.getUnitTypeId(),
        observerTeamIndexSet     : observerTeamIndexSet,
        useDamagePreviewSettings : useDamagePreviewSettings,
    });

    const attackerOffensePierce = attacker.getEffectiveOffensePierce(attackerGridIndex);
    return getDamageMultiplierForDefenseBonus(
        war.getGcData(),
        amountFromTile          * (100 - attackerOffensePierce[0]) / 100 +
        amountFromPromotion     * (100 - attackerOffensePierce[1]) / 100 +
        amountFromCo            * (100 - attackerOffensePierce[2]) / 100 +
        amountFromGlobalTiles   * (100 - attackerOffensePierce[3]) / 100 +
        amountFromRule          * (100 - attackerOffensePierce[4]) / 100 +
        amountFromOpa           * (100 - attackerOffensePierce[5]) / 100,
    );
}
function getDefenseBonusMultiplierForTile(): number {
    return 1;
}

function checkCanAttackTile({ unit1, movePath1, maxAttackRange1, canAttackAfterMoving1, tile2 }: {
    unit1                   : Units_Unit.Unit;
    movePath1               : AuxiliaryTypes_GridIndex.GridIndex[];
    maxAttackRange1         : number | null;
    canAttackAfterMoving1   : boolean;
    tile2                   : Tiles_Tile.Tile;
}): boolean {
    if (unit1.getTeamIndex() === tile2.getTeamIndex()) {
        return false;
    }

    const armorType = tile2.getArmorType();
    if (armorType == null) {
        return false;
    }

    if ((!canAttackAfterMoving1) && (movePath1.length > 1)) {
        return false;
    }

    if (!checkIsInAttackRange({
        gridIndex1      : unit1.getGridIndex(),
        gridIndex2      : tile2.getGridIndex(),
        minAttackRange1 : unit1.getMinAttackRange(),
        maxAttackRange1 : maxAttackRange1,
    })) {
        return false;
    }

    return unit1.getBaseDamage(armorType) != null;
}
function checkCanAttackUnit({ unit1, movePath1, maxAttackRange1, canAttackAfterMoving1, unit2, isCounter }: {
    unit1                   : Units_Unit.Unit;
    movePath1               : AuxiliaryTypes_GridIndex.GridIndex[] | null;
    maxAttackRange1         : number | null;
    canAttackAfterMoving1   : boolean;
    unit2                   : Units_Unit.Unit;
    isCounter               : boolean;
}): boolean {
    if (unit1.getTeamIndex() === unit2.getTeamIndex()) {
        return false;
    }
    if ((!canAttackAfterMoving1) && ((movePath1?.length ?? 0) > 1)) {
        return false;
    }
    if ((unit2.getIsDiving())                                                                                   &&
        (!unit2.getTemplateCfg().getDiveCfg()?.getCanBeAttackedByUnitTypeArray().includes(unit1.getUnitTypeId()))
    ) {
        return false;
    }

    const gridIndex1 = unit1.getGridIndex();
    if ((isCounter) && (!unit1.checkCanCounterAttackByCo(gridIndex1))) {
        return false;
    }

    const gridIndex2 = unit2.getGridIndex();
    if ((isCounter) && (!unit2.checkCanBeCounterAttackedByCo(gridIndex2))) {
        return false;
    }

    if (!checkIsInAttackRange({
        gridIndex1      : gridIndex1,
        gridIndex2      : gridIndex2,
        minAttackRange1 : unit1.getMinAttackRange(),
        maxAttackRange1 : maxAttackRange1,
    })) {
        return false;
    }

    return unit1.getBaseDamage(unit2.getArmorType()) != null;
}

function getAttackDamageForAttackUnit({ war, unit1, unit2, isCounter, isEstimated, observerTeamIndexSet, useDamagePreviewSettings }: {
    war                         : BaseWar_Model_War.War;
    unit1                       : Units_Unit.Unit;
    unit2                       : Units_Unit.Unit;
    isCounter                   : boolean;
    isEstimated                 : boolean;
    observerTeamIndexSet        : Set<number> | null;
    useDamagePreviewSettings    : boolean;
}): number {
    const unitHp1 = unit1.getCurrentHp();
    if (unitHp1 <= 0) {
        return 0;
    }

    const baseAttackDamage  = Helpers_Misc.getExisted(unit1.getBaseDamage(unit2.getArmorType()));
    const gridIndex1        = unit1.getGridIndex();
    const gridIndex2        = unit2.getGridIndex();
    const attackBonusMultiplier     = getAttackBonusMultiplier({
        war                      : war,
        attacker                 : unit1,
        attackerGridIndex        : gridIndex1,
        targetUnit               : unit2,
        targetGridIndex          : gridIndex2,
        isCounter                : isCounter,
        observerTeamIndexSet     : observerTeamIndexSet,
        useDamagePreviewSettings : useDamagePreviewSettings,
    });
    const defenseBonusMultiplier    = getDefenseBonusMultiplierForUnit({
        war                      : war,
        attacker                 : unit1,
        attackerGridIndex        : gridIndex1,
        target                   : unit2,
        targetGridIndex          : gridIndex2,
        isCounter                : isCounter,
        observerTeamIndexSet     : observerTeamIndexSet,
        useDamagePreviewSettings : useDamagePreviewSettings,
    });
    const luckValue                 = unit2.checkIsArmorAffectByLuck()
        ? getLuckValue(war, unit1, gridIndex1, isEstimated)
        : 0;
    return Numbers_Utils.getValueInRange({
        minValue : 0,
        maxValue : Numbers_Constants.MaxInt32,
        rawValue : Math.floor(0.000001 +
            (baseAttackDamage * attackBonusMultiplier + luckValue)      *
            (Units_Utils_Common.getNormalizedHp(unitHp1) / 10) *
            defenseBonusMultiplier,
        ),
    });
}
function getAttackDamageForAttackTile({ war, unit1, tile2, isCounter, isEstimated, observerTeamIndexSet, useDamagePreviewSettings }: {
    war                         : BaseWar_Model_War.War;
    unit1                       : Units_Unit.Unit;
    tile2                       : Tiles_Tile.Tile;
    isCounter                   : boolean;
    isEstimated                 : boolean;
    observerTeamIndexSet        : Set<number> | null;
    useDamagePreviewSettings    : boolean;
}): number {
    const unitHp1 = unit1.getCurrentHp();
    if (unitHp1 <= 0) {
        return 0;
    }

    const baseAttackDamage      = Helpers_Misc.getExisted(unit1.getBaseDamage(Helpers_Misc.getExisted(tile2.getArmorType())));
    const gridIndex1            = unit1.getGridIndex();
    const gridIndex2            = tile2.getGridIndex();
    const attackBonusMultiplier = getAttackBonusMultiplier({
        war                      : war,
        attacker                 : unit1,
        attackerGridIndex        : gridIndex1,
        targetUnit               : null,
        targetGridIndex          : gridIndex2,
        isCounter                : isCounter,
        observerTeamIndexSet     : observerTeamIndexSet,
        useDamagePreviewSettings : useDamagePreviewSettings,
    });
    const defenseBonusMultiplier    = getDefenseBonusMultiplierForTile();
    const luckValue                 = tile2.checkIsArmorAffectByLuck()
        ? getLuckValue(war, unit1, gridIndex1, isEstimated)
        : 0;
    return Numbers_Utils.getValueInRange({
        minValue : 0,
        maxValue : Numbers_Constants.MaxInt32,
        rawValue : Math.floor(0.000001 +
            (baseAttackDamage * attackBonusMultiplier + luckValue)      *
            (Units_Utils_Common.getNormalizedHp(unitHp1) / 10) *
            defenseBonusMultiplier,
        ),
    });
}

/// <summary>
/// 此函数会把战斗产生的影响直接写入战局（部分数据除外，参看下文）。因此，对于伤害预览，调用者必须把战局还原到调用此函数之前的状态。<para />
/// 调用本函数前，部队必须已经移动到位，因移动而发生的变动（比如建筑点数、视野）也要预先计算及应用。不过在伤害预览中，视野可以不预先更新，因为持续性属性修改与视野无关，且与视野有关的部队统计在预览中也是不用更新的。<para />
/// 某些数据（如部队统计）虽然严格来说要在战斗过程中就计算并更新，但由于持续性属性修改与这些数据无关，所以可以不在战斗中更新。为了方便，直接做成实战时自动更新，预览时不更新。<para />
/// 总而言之，在目前的战斗过程实现中：<para />
/// - 无论是否预览，视野都不会被计算和应用（因为战斗过程中视野本来就不会变动）<para />
/// - 部队统计在预览模式下不会计算和应用，在实战模式下会自动计算和应用<para />
/// - 其余所有数据，包括弹药、HP、晋升、资金、能量、击杀、玩家存活状态，都会被自动计算和应用<para />
/// </summary>
function doRunBattleForAttackUnit({ battleInfo, war, movePath1, launchUnitId1, maxAttackRange1, canAttackAfterMoving1, gridIndex2, maxAttackRange2, canAttackAfterMoving2, isEstimated, observerTeamIndexSet, useDamagePreviewSettings }: {
    battleInfo                  : AuxiliaryTypes_BattleInfo.BattleInfo;
    war                         : BaseWar_Model_War.War;
    movePath1                   : AuxiliaryTypes_GridIndex.GridIndex[];
    launchUnitId1               : AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>;
    maxAttackRange1             : number | null;
    canAttackAfterMoving1       : boolean;
    gridIndex2                  : AuxiliaryTypes_GridIndex.GridIndex;
    maxAttackRange2             : number | null;
    canAttackAfterMoving2       : boolean;
    isEstimated                 : boolean;
    observerTeamIndexSet        : Set<number> | null;
    useDamagePreviewSettings    : boolean;
}): void {
    const unitMap     = war.getUnitMap();
    const gridIndex1  = movePath1[movePath1.length - 1];
    const unit1       = Helpers_Misc.getExisted(unitMap.getUnit(gridIndex1, launchUnitId1));
    const unitId1     = unit1.getUnitId();
    const unit2       = Helpers_Misc.getExisted(unitMap.getUnitOnMap(gridIndex2));
    const unitId2     = unit2.getUnitId();
    if (!checkCanAttackUnit({
        unit1                 : unit1,
        movePath1             : movePath1,
        maxAttackRange1       : maxAttackRange1,
        canAttackAfterMoving1 : canAttackAfterMoving1,
        unit2                 : unit2,
        isCounter             : false,
    })) {
        return;
    }

    const attackDamage = getAttackDamageForAttackUnit({
        war                      : war,
        unit1                    : unit1,
        unit2                    : unit2,
        isEstimated              : isEstimated,
        isCounter                : false,
        observerTeamIndexSet     : observerTeamIndexSet,
        useDamagePreviewSettings : useDamagePreviewSettings,
    });
    battleInfo.damageInfoArray.push(BattleDamageInfo.fromJson({
        attackerUnitId      : unitId1,
        targetUnitId        : unitId2,
        damage              : attackDamage,
        targetTileGridIndex : null,
    }));
    handleAttackUnit({
        battleInfo  : battleInfo,
        war         : war,
        unit1       : unit1,
        unit2       : unit2,
        damage      : attackDamage,
        isEstimated : isEstimated,
    });

    if ((gridIndex1.getDistance(gridIndex2) <= 1)   &&
        (unit2.getCurrentHp() > 0)                  &&
        (checkCanAttackUnit({
            unit1                 : unit2,
            movePath1             : null,
            maxAttackRange1       : maxAttackRange2,
            canAttackAfterMoving1 : canAttackAfterMoving2,
            unit2                 : unit1,
            isCounter             : true,
        }))
    ) {
        const counterDamage = getAttackDamageForAttackUnit({
            war                      : war,
            unit1                    : unit2,
            unit2                    : unit1,
            isEstimated              : isEstimated,
            isCounter                : true,
            observerTeamIndexSet     : observerTeamIndexSet,
            useDamagePreviewSettings : useDamagePreviewSettings,
        });
        battleInfo.damageInfoArray.push(BattleDamageInfo.fromJson({
            attackerUnitId      : unitId2,
            targetUnitId        : unitId1,
            damage              : counterDamage,
            targetTileGridIndex : null,
        }));
        handleAttackUnit({
            battleInfo  : battleInfo,
            war         : war,
            unit1       : unit2,
            unit2       : unit1,
            damage      : counterDamage,
            isEstimated : isEstimated,
        });
    }

    for (const player of battleInfo.playersForDestroyedUnits) {
        const playerIndex = player.getPlayerIndex();
        if ((!player.checkIsNeutral())                                          &&
            (player.getAliveState() != Players_Constants.AliveStateId.Dead)  &&
            (!unitMap.checkHasUnitForPlayer(playerIndex))
        ) {
            if (!isEstimated) {
                battleInfo.changedThings.addPlayer(player);
            } else {
                if (!battleInfo.oldPlayers.has(playerIndex)) {
                    battleInfo.oldPlayers.set(playerIndex, player.serialize());
                }
            }

            player.setAliveState(Players_Constants.AliveStateId.Dying);
        }
    }
}
function handleAttackUnit({ battleInfo, war, unit1, unit2, damage, isEstimated }: {
    battleInfo  : AuxiliaryTypes_BattleInfo.BattleInfo;
    war         : BaseWar_Model_War.War;
    unit1       : Units_Unit.Unit;
    unit2       : Units_Unit.Unit;
    damage      : number;
    isEstimated : boolean;
}): void {
    const warStatisticsManager    = war.getWarStatisticsManager();
    const unitOldHp2              = unit2.getCurrentHp();
    const player1                 = unit1.getPlayer();
    const player2                 = unit2.getPlayer();
    const unitGridIndex1          = unit1.getGridIndex();
    const unitGridIndex2          = unit2.getGridIndex();
    const coGridIndexArray1       = player1.getCoGridIndexListOnMap();
    const coGridIndexArray2       = player2.getCoGridIndexListOnMap();
    const unitNewHp2              = Math.max(0, unitOldHp2 - damage);
    const isUnitDestroyed2        = unitNewHp2 <= 0;
    const unitLostNormalizedHp2   = Units_Utils_Common.getNormalizedHp(unitOldHp2) - Units_Utils_Common.getNormalizedHp(unitNewHp2);
    const isInCoZone1             = (unit1.getIsCoOnboard()) || (player1.checkIsInCoZone(unitGridIndex1, coGridIndexArray1));
    const unitOldPromotion1       = unit1.getCurrentPromotion();
    if ((!isEstimated) && (unitLostNormalizedHp2 != 0)) {
        const observerTeamIndexes = Visibilities_Utils.getObserverTeamIndexListForUnitOnMap({
            war       : war,
            gridIndex : unitGridIndex2,
        });
        if (observerTeamIndexes != null) {
            warStatisticsManager.addUnitStatistics(WsUnitStatistics.fromJson({
                unitType                   : unit2.getUnitTypeId(),
                dstPlayerIndex             : unit2.getPlayerIndex(),
                normalizedHpGain           : 0,
                normalizedHpLoss           : unitLostNormalizedHp2,
                unitGain                   : 0,
                unitLoss                   : 0,
                groupedObserverTeamIndexes : Helpers_Team.encodeTeamIndex(observerTeamIndexes),
            }));
        }
    }
    handlePrimaryWeaponAmmoForAttackUnit({
        battleInfo  : battleInfo,
        isEstimated : isEstimated,
        unit1       : unit1,
        targetUnit  : unit2,
    });
    handleHpForAttackUnit({
        battleInfo  : battleInfo,
        isEstimated : isEstimated,
        unit        : unit2,
        unitNewHp   : unitNewHp2,
    });
    handlePromotionForAttackUnit({
        battleInfo                   : battleInfo,
        isEstimated                  : isEstimated,
        player1                      : player1,
        unit1                        : unit1,
        targetLostNormalizedHp       : unitLostNormalizedHp2,
        attackerCoGridIndexListOnMap : coGridIndexArray1,
        isTargetDestroyed            : isUnitDestroyed2,
    });
    handleFundForAttackUnit({
        battleInfo                   : battleInfo,
        isEstimated                  : isEstimated,
        attackerPlayer               : player1,
        attackerUnit                 : unit1,
        targetUnit                   : unit2,
        targetLostNormalizedHp       : unitLostNormalizedHp2,
        attackerCoGridIndexListOnMap : coGridIndexArray1,
    });
    handleEnergyForAttackUnit({
        battleInfo                 : battleInfo,
        isEstimated                : isEstimated,
        war                        : war,
        attackerPlayer             : player1,
        targetPlayer               : player2,
        targetLostNormalizedHp     : unitLostNormalizedHp2,
        targetCfgEnergyValue       : unit2.getTemplateCfg().getEnergyPerNormalizedHp(),
        isAttackerInAttackerCoZone : isInCoZone1,
        isTargetInTargetCoZone     : (unit2.getIsCoOnboard()) || (player2.checkIsInCoZone(unitGridIndex2, coGridIndexArray2)),
    });
    handleCoOnboardForAttackUnit({
        battleInfo                   : battleInfo,
        isEstimated                  : isEstimated,
        player1                      : player1,
        unit1                        : unit1,
        attackerPromotionBeforeBattle: unitOldPromotion1,
        attackerCoGridIndexListOnMap : coGridIndexArray1,
        isTargetDestroyed            : isUnitDestroyed2,
    });
    handleDestructionForAttackUnit({
        battleInfo      : battleInfo,
        war             : war,
        unit            : unit2,
        isUnitDestroyed : isUnitDestroyed2,
        isEstimated     : isEstimated,
    });

    if (isUnitDestroyed2) {
        battleInfo.playersForDestroyedUnits.add(player2);
    }
}
function handlePrimaryWeaponAmmoForAttackUnit({ battleInfo, isEstimated, unit1, targetUnit }: {
    battleInfo  : AuxiliaryTypes_BattleInfo.BattleInfo;
    isEstimated : boolean;
    unit1       : Units_Unit.Unit;
    targetUnit  : Units_Unit.Unit;
}): void {
    const attackerAmmo = unit1.getPrimaryWeaponCurrentAmmo();
    if ((attackerAmmo != null)                                                                                  &&
        (attackerAmmo > 0)                                                                                      &&
        (unit1.getCfgBaseDamage(targetUnit.getArmorType(), Units_Constants.WeaponTypeId.Primary) != null)
    ) {
        if (!isEstimated) {
            battleInfo.changedThings.addUnit(unit1);
        } else {
            const unitId1 = unit1.getUnitId();
            if (!battleInfo.oldUnits.has(unitId1)) {
                battleInfo.oldUnits.set(unitId1, unit1.serialize());
            }
        }

        unit1.addAndValidatePrimaryWeaponCurrentAmmo(-1);
    }
}
function handleHpForAttackUnit({ battleInfo, isEstimated, unit, unitNewHp }: {
    battleInfo  : AuxiliaryTypes_BattleInfo.BattleInfo;
    isEstimated : boolean;
    unit        : Units_Unit.Unit;
    unitNewHp   : number;
}): void {
    const unitId = unit.getUnitId();
    battleInfo.damagedUnits.set(unitId, unit);

    if (unit.getCurrentHp() != unitNewHp) {
        if (!isEstimated) {
            battleInfo.changedThings.addUnit(unit);
        } else {
            if (!battleInfo.oldUnits.has(unitId)) {
                battleInfo.oldUnits.set(unitId, unit.serialize());
            }
        }

        unit.setCurrentHp(unitNewHp);
    }
}
function handlePromotionForAttackUnit({ battleInfo, isEstimated, player1, unit1, targetLostNormalizedHp, attackerCoGridIndexListOnMap, isTargetDestroyed }: {
    battleInfo                      : AuxiliaryTypes_BattleInfo.BattleInfo;
    isEstimated                     : boolean;
    player1                         : Players_Player.Player;
    unit1                           : Units_Unit.Unit;
    targetLostNormalizedHp          : number;
    attackerCoGridIndexListOnMap    : AuxiliaryTypes_GridIndex.GridIndex[];
    isTargetDestroyed               : boolean;
}): void {
    const gcData                = unit1.getGcData();
    const attackerUnitTypeId    = unit1.getUnitTypeId();
    const attackerGridIndex     = unit1.getGridIndex();
    const unitId1               = unit1.getUnitId();
    if (isTargetDestroyed) {
        if (!isEstimated) {
            battleInfo.changedThings.addUnit(unit1);
        } else {
            if (!battleInfo.oldUnits.has(unitId1)) {
                battleInfo.oldUnits.set(unitId1, unit1.serialize());
            }
        }

        if (gcData.getSystemCfg().getCanUnitGetPromotionAfterDestroyingUnit()) {
            unit1.addAndReviseCurrentPromotion(1);
        }
    }

    const currentSkills = player1.getCoCurrentSkills();
    if (currentSkills.length > 0) {
        const attackerCoZoneRadius      = player1.getCoZoneRadius();
        const isAttackerCoOnBoard       = unit1.getIsCoOnboard();
        const getCoGridIndexArrayOnMap  = () => attackerCoGridIndexListOnMap;
        let offset                      = 0;
        for (const skillId of currentSkills) {
            offset += CoSkills_Utils_InstantMisc_AfterBattle_UnitPromotion.getTotalOffset({
                cfg                      : gcData.getCoSkillCfg(skillId)?.getInstantMisc()?.getAfterBattle(),
                gameConfig               : gcData,
                unitTypeId               : attackerUnitTypeId,
                coZoneRadius             : attackerCoZoneRadius,
                gridIndex                : attackerGridIndex,
                isCoOnboard              : isAttackerCoOnBoard,
                getCoGridIndexArrayOnMap : getCoGridIndexArrayOnMap,
                targetLostNormalizedHp   : targetLostNormalizedHp,
                isTargetKilled           : isTargetDestroyed,
            });
        }

        if (offset !== 0) {
            if (!isEstimated) {
                battleInfo.changedThings.addUnit(unit1);
            } else {
                if (!battleInfo.oldUnits.has(unitId1)) {
                    battleInfo.oldUnits.set(unitId1, unit1.serialize());
                }
            }

            unit1.addAndReviseCurrentPromotion(offset);
        }
    }
}
function handleFundForAttackUnit({ battleInfo, isEstimated, attackerPlayer, attackerUnit, targetUnit, targetLostNormalizedHp, attackerCoGridIndexListOnMap }: {
    battleInfo                      : AuxiliaryTypes_BattleInfo.BattleInfo;
    isEstimated                     : boolean;
    attackerPlayer                  : Players_Player.Player;
    attackerUnit                    : Units_Unit.Unit;
    targetUnit                      : Units_Unit.Unit;
    targetLostNormalizedHp          : number;
    attackerCoGridIndexListOnMap    : AuxiliaryTypes_GridIndex.GridIndex[];
}): void {
    if (targetLostNormalizedHp == 0) {
        return;
    }

    const currentSkills = attackerPlayer.getCoCurrentSkills();
    if (!currentSkills.length) {
        return;
    }

    const gameConfig                = attackerUnit.getGcData();
    const attackerUnitTypeId        = attackerUnit.getUnitTypeId();
    const attackerGridIndex         = attackerUnit.getGridIndex();
    const attackerCoZoneRadius      = attackerPlayer.getCoZoneRadius();
    const isAttackerCoOnboard       = attackerUnit.getIsCoOnboard();
    const getCoGridIndexArrayOnMap  = () => attackerCoGridIndexListOnMap;
    const targetUnitCost            = targetUnit.getProductionFinalCost();
    const targetNormalizedMaxHp     = targetUnit.getNormalizedMaxHp();
    let addFund                     = 0;
    for (const skillId of currentSkills) {
        addFund += CoSkills_Utils_InstantMisc_AfterBattle_SelfFund.getTotalOffset({
            cfg                      : gameConfig.getCoSkillCfg(skillId)?.getInstantMisc()?.getAfterBattle(),
            gameConfig               : gameConfig,
            selfUnitTypeId           : attackerUnitTypeId,
            isCoOnboard              : isAttackerCoOnboard,
            gridIndex                : attackerGridIndex,
            coZoneRadius             : attackerCoZoneRadius,
            getCoGridIndexArrayOnMap : getCoGridIndexArrayOnMap,
            enemyFinalProductionCost : targetUnitCost,
            enemyNormalizedLostHp    : targetLostNormalizedHp,
            enemyNormalizedMaxHp     : targetNormalizedMaxHp,
        });
    }

    if (addFund !== 0) {
        const playerIndex = attackerPlayer.getPlayerIndex();
        if (!isEstimated) {
            battleInfo.changedThings.addPlayer(attackerPlayer);
        } else {
            if (!battleInfo.oldPlayers.has(playerIndex)) {
                battleInfo.oldPlayers.set(playerIndex, attackerPlayer.serialize());
            }
        }

        attackerPlayer.addAndValidateFund(addFund, !isEstimated);
    }
}
function handleCoOnboardForAttackUnit({ battleInfo, isEstimated, player1, unit1, attackerPromotionBeforeBattle, attackerCoGridIndexListOnMap, isTargetDestroyed }: {
    battleInfo                      : AuxiliaryTypes_BattleInfo.BattleInfo;
    isEstimated                     : boolean;
    player1                         : Players_Player.Player;
    unit1                           : Units_Unit.Unit;
    attackerPromotionBeforeBattle   : number;
    attackerCoGridIndexListOnMap    : AuxiliaryTypes_GridIndex.GridIndex[];
    isTargetDestroyed               : boolean;
}): void {
    if ((!isTargetDestroyed) || (unit1.getIsCoOnboard())) {
        return;
    }

    const currentSkills = player1.getCoCurrentSkills();
    if (currentSkills.length === 0) {
        return;
    }

    const gcData                    = unit1.getGcData();
    const attackerUnitTypeId        = unit1.getUnitTypeId();
    const attackerGridIndex         = unit1.getGridIndex();
    const attackerCoZoneRadius      = player1.getCoZoneRadius();
    const getCoGridIndexArrayOnMap  = () => attackerCoGridIndexListOnMap;
    for (const skillId of currentSkills) {
        if (CoSkills_Utils_InstantMisc_AfterBattle_UnitCoOnboard.checkCanCoOnboard({
            cfg                      : gcData.getCoSkillCfg(skillId)?.getInstantMisc()?.getAfterBattle(),
            gameConfig               : gcData,
            unitTypeId               : attackerUnitTypeId,
            unitPromotion            : attackerPromotionBeforeBattle,
            isCoOnboard              : false,
            gridIndex                : attackerGridIndex,
            coZoneRadius             : attackerCoZoneRadius,
            getCoGridIndexArrayOnMap : getCoGridIndexArrayOnMap,
            isTargetKilled           : true,
        })) {
            if (!isEstimated) {
                battleInfo.changedThings.addUnit(unit1);
            } else {
                const unitId1 = unit1.getUnitId();
                if (!battleInfo.oldUnits.has(unitId1)) {
                    battleInfo.oldUnits.set(unitId1, unit1.serialize());
                }
            }

            unit1.setIsCoOnboard(true);
            break;
        }
    }
}
function handleEnergyForAttackUnit({ battleInfo, isEstimated, war, attackerPlayer, targetPlayer, targetLostNormalizedHp, targetCfgEnergyValue, isAttackerInAttackerCoZone, isTargetInTargetCoZone }: {
    battleInfo                  : AuxiliaryTypes_BattleInfo.BattleInfo;
    isEstimated                 : boolean;
    war                         : BaseWar_Model_War.War;
    attackerPlayer              : Players_Player.Player;
    targetPlayer                : Players_Player.Player;
    targetLostNormalizedHp      : number;
    targetCfgEnergyValue        : number;
    isAttackerInAttackerCoZone  : boolean;
    isTargetInTargetCoZone      : boolean;
}): void {
    if (targetLostNormalizedHp <= 0) {
        return;
    }

    const commonSettingManager    = war.getCommonSettingManager();
    const gameConfig              = war.getGcData();
    const warEventManager         = war.getWarEventManager();
    const unitMap                 = war.getUnitMap();
    if (attackerPlayer.checkCanGetEnergyWithBattle()) {
        const coEnergyType1   = attackerPlayer.getCoEnergyType();
        const playerIndex1    = attackerPlayer.getPlayerIndex();
        if (coEnergyType1 == Cos_Constants.EnergyTypeId.Trilogy) {
            if (!isEstimated) {
                battleInfo.changedThings.addPlayer(attackerPlayer);
            } else {
                if (!battleInfo.oldPlayers.has(playerIndex1)) {
                    battleInfo.oldPlayers.set(playerIndex1, attackerPlayer.serialize());
                }
            }

            const energyParameters1 = gameConfig.getTrilogyEnergyGainRateForAttacker();
            const multiplier1       = commonSettingManager.getPlayerRule(playerIndex1).getEnergyGrowthMultiplier()
                + warEventManager.getOpaEnergyGrowthMultiplierModifier(playerIndex1)
                + attackerPlayer.getCoEnergyGrowthPercentageOffsetByCo();
            attackerPlayer.addAndValidateCoCurrentEnergy(targetLostNormalizedHp * targetCfgEnergyValue * multiplier1 * energyParameters1 / 100 / 100, !isEstimated);

        } else if (coEnergyType1 == Cos_Constants.EnergyTypeId.Dor) {
            if (isAttackerInAttackerCoZone) {
                if (!isEstimated) {
                    battleInfo.changedThings.addPlayer(attackerPlayer);
                } else {
                    if (!battleInfo.oldPlayers.has(playerIndex1)) {
                        battleInfo.oldPlayers.set(playerIndex1, attackerPlayer.serialize());
                    }
                }

                const coUnitsCount1 = unitMap.getAllCoUnits(playerIndex1).length;
                const multiplier1   = commonSettingManager.getPlayerRule(playerIndex1).getEnergyGrowthMultiplier()
                    + warEventManager.getOpaEnergyGrowthMultiplierModifier(playerIndex1)
                    + attackerPlayer.getCoEnergyGrowthPercentageOffsetByCo();
                attackerPlayer.addAndValidateCoCurrentEnergy(
                    targetLostNormalizedHp * multiplier1 * gameConfig.getDorEnergyGainRateForAttacker() / 100 / Math.max(1, coUnitsCount1),
                    !isEstimated,
                );
            }

        } else {
            throw Helpers_Misc.newError(`Invalid coEnergyType1: ${coEnergyType1}`);
        }
    }

    if (targetPlayer.checkCanGetEnergyWithBattle()) {
        const coEnergyType2   = targetPlayer.getCoEnergyType();
        const playerIndex2    = targetPlayer.getPlayerIndex();
        if (coEnergyType2 == Cos_Constants.EnergyTypeId.Trilogy) {
            if (!isEstimated) {
                battleInfo.changedThings.addPlayer(targetPlayer);
            } else {
                if (!battleInfo.oldPlayers.has(playerIndex2)) {
                    battleInfo.oldPlayers.set(playerIndex2, targetPlayer.serialize());
                }
            }

            const energyParameters2 = gameConfig.getTrilogyEnergyGainRateForDefender();
            const multiplier2       = commonSettingManager.getPlayerRule(playerIndex2).getEnergyGrowthMultiplier()
                + warEventManager.getOpaEnergyGrowthMultiplierModifier(playerIndex2)
                + targetPlayer.getCoEnergyGrowthPercentageOffsetByCo();
            targetPlayer.addAndValidateCoCurrentEnergy(targetLostNormalizedHp * targetCfgEnergyValue * multiplier2 * energyParameters2 / 100 / 100, !isEstimated);

        } else if (coEnergyType2 == Cos_Constants.EnergyTypeId.Dor) {
            if (isTargetInTargetCoZone) {
                if (!isEstimated) {
                    battleInfo.changedThings.addPlayer(targetPlayer);
                } else {
                    if (!battleInfo.oldPlayers.has(playerIndex2)) {
                        battleInfo.oldPlayers.set(playerIndex2, targetPlayer.serialize());
                    }
                }

                const coUnitsCount2 = unitMap.getAllCoUnits(playerIndex2).length;
                const multiplier2   = commonSettingManager.getPlayerRule(playerIndex2).getEnergyGrowthMultiplier()
                    + warEventManager.getOpaEnergyGrowthMultiplierModifier(playerIndex2)
                    + targetPlayer.getCoEnergyGrowthPercentageOffsetByCo();
                targetPlayer.addAndValidateCoCurrentEnergy(
                    targetLostNormalizedHp * multiplier2 * gameConfig.getDorEnergyGainRateForDefender() / 100 / Math.max(1, coUnitsCount2),
                    !isEstimated,
                );
            }

        } else {
            throw Helpers_Misc.newError(`Invalid coEnergyType2: ${coEnergyType2}`);
        }
    }
}
function handleDestructionForAttackUnit({ battleInfo, war, unit, isUnitDestroyed, isEstimated }: {
    battleInfo      : AuxiliaryTypes_BattleInfo.BattleInfo;
    war             : BaseWar_Model_War.War;
    unit            : Units_Unit.Unit;
    isUnitDestroyed : boolean;
    isEstimated     : boolean;
}): void {
    if (isUnitDestroyed) {
        Destructions_Utils.destroyUnitOnMapForWarDamageCalculator({
            battleInfo  : battleInfo,
            war         : war,
            gridIndex   : unit.getGridIndex(),
            isEstimated : isEstimated,
        });
    }
}

/// <summary>
/// 此函数会把战斗产生的影响直接写入战局（部分数据除外，参看下文）。因此，对于伤害预览，调用者必须把战局还原到调用此函数之前的状态。<para />
/// 调用本函数前，部队必须已经移动到位，因移动而发生的变动（比如建筑点数、视野）也要预先计算及应用。不过在伤害预览中，视野可以不预先更新，因为持续性属性修改与视野无关，且与视野有关的部队统计在预览中也是不用更新的。<para />
/// 某些数据（如部队统计）虽然严格来说要在战斗过程中就计算并更新，但由于持续性属性修改与这些数据无关，所以可以不在战斗中更新。为了方便，直接做成实战时自动更新，预览时不更新。<para />
/// 总而言之，在目前的战斗过程实现中：<para />
/// - 无论是否预览，视野都不会被计算和应用（因为战斗过程中视野本来就不会变动）<para />
/// - 部队统计在预览模式下不会计算和应用，在实战模式下会自动计算和应用<para />
/// - 其余所有数据，包括弹药、HP、晋升、资金、能量、击杀、玩家存活状态，都会被自动计算和应用<para />
/// </summary>
function doRunBattleForAttackTile({ battleInfo, war, movePath1, launchUnitId1, maxAttackRange1, canAttackAfterMoving1, gridIndex2, isEstimated, observerTeamIndexSet, useDamagePreviewSettings }: {
    battleInfo                  : AuxiliaryTypes_BattleInfo.BattleInfo;
    war                         : BaseWar_Model_War.War;
    movePath1                   : AuxiliaryTypes_GridIndex.GridIndex[];
    launchUnitId1               : AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>;
    maxAttackRange1             : number | null;
    canAttackAfterMoving1       : boolean;
    gridIndex2                  : AuxiliaryTypes_GridIndex.GridIndex;
    isEstimated                 : boolean;
    observerTeamIndexSet        : Set<number> | null;
    useDamagePreviewSettings    : boolean;
}): void {
    const unitMap     = war.getUnitMap();
    const gridIndex1  = movePath1[movePath1.length - 1];
    const unit1       = Helpers_Misc.getExisted(unitMap.getUnit(gridIndex1, launchUnitId1));
    const tile2       = war.getTileMap().getTile(gridIndex2);
    if (!checkCanAttackTile({
        unit1                 : unit1,
        movePath1             : movePath1,
        maxAttackRange1       : maxAttackRange1,
        canAttackAfterMoving1 : canAttackAfterMoving1,
        tile2                 : tile2,
    })) {
        return;
    }

    const attackDamage = getAttackDamageForAttackTile({
        war                      : war,
        unit1                    : unit1,
        tile2                    : tile2,
        isEstimated              : isEstimated,
        isCounter                : false,
        observerTeamIndexSet     : observerTeamIndexSet,
        useDamagePreviewSettings : useDamagePreviewSettings,
    });
    battleInfo.damageInfoArray.push(BattleDamageInfo.fromJson({
        attackerUnitId      : unit1.getUnitId(),
        targetUnitId        : null,
        targetTileGridIndex : gridIndex2.toProto().toJson(),
        damage              : attackDamage,
    }));
    handleAttackTile({
        battleInfo  : battleInfo,
        war         : war,
        unit1       : unit1,
        tile2       : tile2,
        damage      : attackDamage,
        isEstimated : isEstimated,
    });

    for (const player of battleInfo.playersForDestroyedUnits) {
        const playerIndex = player.getPlayerIndex();
        if ((!player.checkIsNeutral())                                          &&
            (player.getAliveState() != Players_Constants.AliveStateId.Dead)  &&
            (!unitMap.checkHasUnitForPlayer(playerIndex))
        ) {
            if (!isEstimated) {
                battleInfo.changedThings.addPlayer(player);
            } else {
                if (!battleInfo.oldPlayers.has(playerIndex)) {
                    battleInfo.oldPlayers.set(playerIndex, player.serialize());
                }
            }

            player.setAliveState(Players_Constants.AliveStateId.Dying);
        }
    }
}
function handleAttackTile({ battleInfo, war, unit1, tile2, damage, isEstimated }: {
    battleInfo  : AuxiliaryTypes_BattleInfo.BattleInfo;
    war         : BaseWar_Model_War.War;
    unit1       : Units_Unit.Unit;
    tile2       : Tiles_Tile.Tile;
    damage      : number;
    isEstimated : boolean;
}): void {
    const tileOldHp2 = tile2.getCurrentHp();
    handlePrimaryWeaponAmmoForAttackTile({
        battleInfo  : battleInfo,
        isEstimated : isEstimated,
        unit1       : unit1,
        tile2       : tile2,
    });
    handleHpForAttackTile({
        battleInfo  : battleInfo,
        isEstimated : isEstimated,
        tile2       : tile2,
        tileNewHp2  : Math.max(0, tileOldHp2 - damage),
    });
    handleDestructionForAttackTile({
        battleInfo  : battleInfo,
        isEstimated : isEstimated,
        war         : war,
        tile2       : tile2,
    });
}
function handlePrimaryWeaponAmmoForAttackTile({ battleInfo, isEstimated, unit1, tile2 }: {
    battleInfo  : AuxiliaryTypes_BattleInfo.BattleInfo;
    isEstimated : boolean;
    unit1       : Units_Unit.Unit;
    tile2       : Tiles_Tile.Tile;
}): void {
    const armorType2 = Helpers_Misc.getExisted(tile2.getArmorType());
    const attackerAmmo = unit1.getPrimaryWeaponCurrentAmmo();
    if ((attackerAmmo != null)                                                                  &&
        (attackerAmmo > 0)                                                                      &&
        (unit1.getCfgBaseDamage(armorType2, Units_Constants.WeaponTypeId.Primary) != null)
    ) {
        if (!isEstimated) {
            battleInfo.changedThings.addUnit(unit1);
        } else {
            const unitId1 = unit1.getUnitId();
            if (!battleInfo.oldUnits.has(unitId1)) {
                battleInfo.oldUnits.set(unitId1, unit1.serialize());
            }
        }

        unit1.addAndValidatePrimaryWeaponCurrentAmmo(-1);
    }
}
function handleHpForAttackTile({ battleInfo, isEstimated, tile2, tileNewHp2 }: {
    battleInfo  : AuxiliaryTypes_BattleInfo.BattleInfo;
    isEstimated : boolean;
    tile2       : Tiles_Tile.Tile;
    tileNewHp2  : number;
}): void {
    const gridId2 = tile2.getGridIndex().getGridId(tile2.getWar().getTileMap().getMapSize());
    battleInfo.damagedTiles.set(gridId2, tile2);

    if (tile2.getCurrentHp() != tileNewHp2) {
        if (!isEstimated) {
            battleInfo.changedThings.addTile(tile2);
        } else {
            if (!battleInfo.oldTiles.has(gridId2)) {
                battleInfo.oldTiles.set(gridId2, tile2.serialize());
            }
        }

        tile2.setCurrentHp(tileNewHp2);
    }
}
function handleDestructionForAttackTile({ battleInfo, isEstimated, war, tile2 }: {
    battleInfo  : AuxiliaryTypes_BattleInfo.BattleInfo;
    isEstimated : boolean;
    war         : BaseWar_Model_War.War;
    tile2       : Tiles_Tile.Tile;
}): void {
    const hp = tile2.getCurrentHp();
    if (hp <= 0) {
        const gridIndex2  = tile2.getGridIndex();
        const tileMap     = war.getTileMap();
        const mapSize     = tileMap.getMapSize();
        const destroyConnectedTileType = tile2.getTemplateCfg().getDestroyConnectedTypeIdWhenDestroyed();
        if (destroyConnectedTileType != null) {
            for (const connectedGridIndex of tileMap.getConnectedGridIndexArrayWithTileType(gridIndex2, destroyConnectedTileType)) {
                const connectedTile     = tileMap.getTile(connectedGridIndex);
                const connectedGridId   = connectedGridIndex.getGridId(mapSize);
                battleInfo.destroyedTiles.set(connectedGridId, connectedTile);

                if (!isEstimated) {
                    battleInfo.changedThings.addTile(connectedTile);
                } else {
                    if (!battleInfo.oldTiles.has(connectedGridId)) {
                        battleInfo.oldTiles.set(connectedGridId, connectedTile.serialize());
                    }
                }

                connectedTile.resetOnTileObjectDestroyed();
            }
        }

        const gridId2 = gridIndex2.getGridId(mapSize);
        battleInfo.destroyedTiles.set(gridId2, tile2);
        if (!isEstimated) {
            battleInfo.changedThings.addTile(tile2);
        } else {
            if (!battleInfo.oldTiles.has(gridId2)) {
                battleInfo.oldTiles.set(gridId2, tile2.serialize());
            }
        }

        tile2.resetOnTileObjectDestroyed();
    }
}

/** 调用此函数前，部队必须未移动 */
export function getEstimatedBattleInfo({
    war,
    movePath1,
    launchUnitId1,
    gridIndex2,
    fuelConsumption,
    observerTeamIndexSet,
    useDamagePreviewSettings,
    isAttackUnit,
}: {
    war                         : BaseWar_Model_War.War;
    movePath1                   : AuxiliaryTypes_GridIndex.GridIndex[];
    launchUnitId1               : number | null;
    gridIndex2                  : AuxiliaryTypes_GridIndex.GridIndex;
    fuelConsumption             : number;
    observerTeamIndexSet        : Set<number> | null;
    useDamagePreviewSettings    : boolean;
    isAttackUnit                : boolean;
}): AuxiliaryTypes_BattleInfo.BattleInfo {
    // 预处理
    const beginningGridIndex    = movePath1[0];
    const battleInfo            = new AuxiliaryTypes_BattleInfo.BattleInfo();
    const unitMap               = war.getUnitMap();
    const tileMap               = war.getTileMap();
    const mapSize               = tileMap.getMapSize();
    const unit1                 = Helpers_Misc.getExisted(unitMap.getUnit(beginningGridIndex, launchUnitId1));
    const unit2                 = unitMap.getUnitOnMap(gridIndex2);
    const maxAttackRange1       = unit1.getFinalMaxAttackRange();                   // 预先计算，不能延后
    const maxAttackRange2       = unit2?.getFinalMaxAttackRange() ?? null;          // 预先计算，不能延后
    const canAttackAfterMoving1 = unit1.getFinalCanAttackAfterMoving();             // 预先计算，不能延后
    const canAttackAfterMoving2 = unit2?.getFinalCanAttackAfterMoving() ?? false;   // 预先计算，不能延后

    if (movePath1.length > 1) {
        const unitId1 = unit1.getUnitId();
        if (!battleInfo.oldUnits.has(unitId1)) {
            battleInfo.oldUnits.set(unitId1, unit1.serialize());
        }

        if (launchUnitId1 != null) {
            unitMap.deleteUnitLoaded(launchUnitId1);

        } else {
            unitMap.deleteUnitOnMap(beginningGridIndex, false);

            const tile    = tileMap.getTile(beginningGridIndex);
            const gridId  = beginningGridIndex.getGridId(mapSize);
            if (!battleInfo.oldTiles.has(gridId)) {
                battleInfo.oldTiles.set(gridId, tile.serialize());
            }
            tile.updateOnUnitLeave();
        }

        const destination = movePath1[movePath1.length - 1];
        unit1.setCurrentFuel(unit1.getCurrentFuel() - fuelConsumption);
        unit1.setLoaderUnitId(null);
        unit1.setGridIndex(destination);
        unitMap.setUnitOnMap(unit1);

        for (const loadedUnit of unitMap.getUnitsLoadedByLoader(unit1, true)) {
            const loadedUnitId = loadedUnit.getUnitId();
            if (!battleInfo.oldUnits.has(loadedUnitId)) {
                battleInfo.oldUnits.set(loadedUnitId, loadedUnit.serialize());
            }

            loadedUnit.setGridIndex(destination);
        }
    }

    // 战斗
    if (isAttackUnit) {
        doRunBattleForAttackUnit({
            battleInfo               : battleInfo,
            war                      : war,
            movePath1                : movePath1,
            launchUnitId1            : launchUnitId1,
            maxAttackRange1          : maxAttackRange1,
            canAttackAfterMoving1    : canAttackAfterMoving1,
            gridIndex2               : gridIndex2,
            maxAttackRange2          : maxAttackRange2,
            canAttackAfterMoving2    : canAttackAfterMoving2,
            isEstimated              : true,
            observerTeamIndexSet     : observerTeamIndexSet,
            useDamagePreviewSettings : useDamagePreviewSettings,
        });
    } else {
        doRunBattleForAttackTile({
            battleInfo               : battleInfo,
            war                      : war,
            movePath1                : movePath1,
            launchUnitId1            : launchUnitId1,
            maxAttackRange1          : maxAttackRange1,
            canAttackAfterMoving1    : canAttackAfterMoving1,
            gridIndex2               : gridIndex2,
            isEstimated              : true,
            observerTeamIndexSet     : observerTeamIndexSet,
            useDamagePreviewSettings : useDamagePreviewSettings,
        });
    }

    // 还原数据
    const playerManager   = war.getPlayerManager();
    const gameConfig      = war.getGcData();
    for (const [playerIndex, playerData] of battleInfo.oldPlayers) {
        playerManager.getPlayer(playerIndex).init(playerData, gameConfig, false);
    }
    for (const [gridId, tileData] of battleInfo.oldTiles) {
        tileMap.getTileWithGridId(gridId).init(tileData, gameConfig);
    }
    for (const [unitId, unitData] of battleInfo.oldUnits) {
        if (battleInfo.destroyedUnits.has(unitId)) {
            continue;
        }

        const unit = Helpers_Misc.getExisted(unitMap.getUnitById(unitId));
        if (unit.getLoaderUnitId() == null) {
            unitMap.deleteUnitOnMap(unit.getGridIndex(), false);
        } else {
            unitMap.deleteUnitLoaded(unitId);
        }

        unit.init(unitData, gameConfig);
        unit.flushDataToView();
        if (unit.getLoaderUnitId() == null) {
            unitMap.setUnitOnMap(unit);
        } else {
            unitMap.setUnitLoaded(unit);
        }
    }
    for (const [unitId, unitData] of battleInfo.oldUnits) {
        const unit = battleInfo.destroyedUnits.get(unitId);
        if (unit == null) {
            continue;
        }

        unit.init(unitData, gameConfig);
        unit.flushDataToView();
        if (unit.getLoaderUnitId() == null) {
            unitMap.setUnitOnMap(unit);
        } else {
            unitMap.setUnitLoaded(unit);
        }
    }

    return battleInfo;
}

/** 调用此函数前，部队必须已经移动到位，且maxAttackRange必须在移动前就计算完毕 */
export function runBattleForAttackUnit({
    war,
    movePath1,
    launchUnitId1,
    maxAttackRange1,
    canAttackAfterMoving1,
    gridIndex2,
    maxAttackRange2,
    canAttackAfterMoving2,
}: {
    war                     : BaseWar_Model_War.War;
    movePath1               : AuxiliaryTypes_GridIndex.GridIndex[];
    launchUnitId1           : AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>;
    maxAttackRange1         : number | null;
    canAttackAfterMoving1   : boolean;
    gridIndex2              : AuxiliaryTypes_GridIndex.GridIndex;
    maxAttackRange2         : number | null;
    canAttackAfterMoving2   : boolean;
}): AuxiliaryTypes_BattleInfo.BattleInfo {
    const battleInfo = new AuxiliaryTypes_BattleInfo.BattleInfo();
    doRunBattleForAttackUnit({
        battleInfo               : battleInfo,
        war                      : war,
        movePath1                : movePath1,
        launchUnitId1            : launchUnitId1,
        maxAttackRange1          : maxAttackRange1,
        canAttackAfterMoving1    : canAttackAfterMoving1,
        gridIndex2               : gridIndex2,
        maxAttackRange2          : maxAttackRange2,
        canAttackAfterMoving2    : canAttackAfterMoving2,
        isEstimated              : false,
        observerTeamIndexSet     : null,
        useDamagePreviewSettings : false,
    });

    return battleInfo;
}
/** 调用此函数前，部队必须已经移动到位，且maxAttackRange必须在移动前就计算完毕 */
export function runBattleForAttackTile({
    war,
    movePath1,
    launchUnitId1,
    maxAttackRange1,
    canAttackAfterMoving1,
    gridIndex2,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    maxAttackRange2,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    canAttackAfterMoving2,
}: {
    war                     : BaseWar_Model_War.War;
    movePath1               : AuxiliaryTypes_GridIndex.GridIndex[];
    launchUnitId1           : AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>;
    maxAttackRange1         : number | null;
    canAttackAfterMoving1   : boolean;
    gridIndex2              : AuxiliaryTypes_GridIndex.GridIndex;
    maxAttackRange2         : number | null;
    canAttackAfterMoving2   : boolean;
}): AuxiliaryTypes_BattleInfo.BattleInfo {
    const battleInfo = new AuxiliaryTypes_BattleInfo.BattleInfo();
    doRunBattleForAttackTile({
        battleInfo               : battleInfo,
        war                      : war,
        movePath1                : movePath1,
        launchUnitId1            : launchUnitId1,
        maxAttackRange1          : maxAttackRange1,
        canAttackAfterMoving1    : canAttackAfterMoving1,
        gridIndex2               : gridIndex2,
        isEstimated              : false,
        observerTeamIndexSet     : null,
        useDamagePreviewSettings : false,
    });

    return battleInfo;
}

type AttackAndCounterDamage = {
    attackDamage    : number | null;
    counterDamage   : number | null;
};
export function getAttackAndCounterDamage({ battleDamageInfoArray, attackerUnitId, targetGridIndex, unitMap }: {
    battleDamageInfoArray   : BattleDamageInfo[];
    attackerUnitId          : number;
    targetGridIndex         : AuxiliaryTypes_GridIndex.GridIndex;
    unitMap                 : Units_UnitMap.UnitMap;
}): AttackAndCounterDamage {
    let attackDamage    : number | null = null;
    let counterDamage   : number | null = null;
    for (const info of battleDamageInfoArray) {
        const damage                = info.getDamage();
        const infoAttackerUnitId    = info.getAttackerUnitId();
        const infoTargetUnitId      = info.getTargetUnitId();
        const targetTileGridIndex   = AuxiliaryTypes_GridIndex.GridIndex.convertGridIndex(info.getTargetTileGridIndex());
        if (attackerUnitId === infoAttackerUnitId) {
            if (targetTileGridIndex != null) {
                if (targetGridIndex.checkIsEqual(targetTileGridIndex)) {
                    attackDamage = (attackDamage || 0) + damage;
                }
            } else {
                if (infoTargetUnitId == null) {
                    throw Helpers_Misc.newError(`Empty infoTargetUnitId.`, Utils_ClientErrorCode.ClientErrorCode.DamageCalculator_GetAttackAndCounterDamage_02);
                }

                const unit = Helpers_Misc.getExisted(unitMap.getUnitById(infoTargetUnitId), Utils_ClientErrorCode.ClientErrorCode.DamageCalculator_GetAttackAndCounterDamage_03);
                if (unitMap.getUnitOnMap(targetGridIndex) === unit) {
                    attackDamage = (attackDamage || 0) + damage;
                }
            }

        } else if (attackerUnitId === infoTargetUnitId) {
            const unit = Helpers_Misc.getExisted(unitMap.getUnitById(infoAttackerUnitId), Utils_ClientErrorCode.ClientErrorCode.DamageCalculator_GetAttackAndCounterDamage_04);
            if (unitMap.getUnitOnMap(targetGridIndex) === unit) {
                counterDamage = (counterDamage || 0) + damage;
            }
        }
    }

    return {
        attackDamage  : attackDamage,
        counterDamage : counterDamage,
    };
}
