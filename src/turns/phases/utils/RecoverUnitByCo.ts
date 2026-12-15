import {
    AuxiliaryTypes_ChangedThingsForWarOperation,
    CoSkills_Utils_InstantPeriodic_Conditions,
    Helpers_Misc,
    Helpers_Team,
    ReplayWar_Model_RwWarBase,
    Turns_Phases_Utils_SortRepairUnits,
    Units_Constants,
    Visibilities_Utils,
    type BaseWar_Model_BwWarStatisticsManager,
    type BaseWar_Model_War,
    type Turns_Manager,
    type Units_Unit,
} from "../../../internal.ts";
import { WsUnitStatistics } from "../../../proto/schema/CommonProto/WarSerialization/WsUnitStatistics.ts";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function runAsOuterWar(turnManager: Turns_Manager.Manager, isFastExecute: boolean, timing: number): void {
    // nothing to do
}

export function runAsLocalWar(turnManager: Turns_Manager.Manager, timing: number, isFastExecute: boolean): AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation {
    const playerIndex   = turnManager.getPlayerIndexInTurn();
    const war           = Helpers_Misc.getExisted(turnManager.getWar());
    const player        = war.getPlayer(playerIndex);
    const changedThings = new AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation();
    const currentSkills = player.getCoCurrentSkills();
    if (!currentSkills.length) {
        return changedThings;
    }

    const gameConfig                = war.getGcData();
    const coZoneRadius              = player.getCoZoneRadius();
    const unitMap                   = war.getUnitMap();
    const tileMap                   = war.getTileMap();
    const gridVisionEffect          = war.getGridVisualEffect();
    const warStatisticsManager      = war.getWarStatisticsManager();
    const getCoGridIndexArrayOnMap  = Helpers_Misc.createLazyFunc(() => player.getCoGridIndexListOnMap());
    const visibleUnits              = ((war instanceof ReplayWar_Model_RwWarBase.RwWarBase) && (war.getIsBatchExecuteAction()))
        ? null
        : Visibilities_Utils.getAllUnitsOnMapVisibleToTeams(war, war.getPlayerManager().getWatcherTeamIndexesForSelf());
    for (const skillId of currentSkills) {
        const skillCfg = gameConfig.getCoSkillCfg(skillId);

        {
            const attributes    = skillCfg?.getInstantPeriodic()?.getUnitAttributes();
            const recoverCfg    = attributes?.getSelfHp();
            const conditions    = attributes?.getConditions();
            const recoverAmount = recoverCfg?.getActOffset();
            if ((recoverCfg != null) && (conditions != null) && (recoverAmount != null) && (conditions.getTiming() === timing)) {
                const conUnitActionStateId = recoverCfg.getConUnitActionStateId();
                const conNeedOwnTile       = recoverCfg.getConNeedOwnTile();
                const targetUnits          : Units_Unit.Unit[] = [];
                for (const unit of unitMap.getAllUnits()) {
                    if ((unit.getPlayerIndex() !== playerIndex)                                                             ||
                        ((conUnitActionStateId != null) && (unit.getActionState() !== conUnitActionStateId))                ||
                        (!CoSkills_Utils_InstantPeriodic_Conditions.checkIsMeet({
                            conditions                  : conditions,
                            timing                      : timing,
                            unit                        : unit,
                            tileMap                     : tileMap,
                            gameConfig                  : gameConfig,
                            getSkillUserCoGridIndexList : getCoGridIndexArrayOnMap,
                            skillUserCoZoneRadius       : coZoneRadius,
                            isSkillUserCoOnboard        : unit.getIsCoOnboard(),
                        }))
                    ) {
                        continue;
                    }

                    if ((conNeedOwnTile != null) && ((tileMap.getTile(unit.getGridIndex()).getPlayerIndex() == playerIndex) != conNeedOwnTile)) {
                        continue;
                    }

                    targetUnits.push(unit);
                }

                const recoverCostModifier = (recoverCfg.getActCostMultiplierPct()) / 100;
                for (const unit of targetUnits.sort(Turns_Phases_Utils_SortRepairUnits.sorterForRepairUnits)) {
                    const normalizedMaxHp       = unit.getNormalizedMaxHp();
                    const normalizedCurrentHp   = unit.getNormalizedCurrentHp();
                    const currentFund           = player.getFund();
                    const revisedProductionCost = unit.getProductionFinalCost() * recoverCostModifier;
                    const currentHp             = unit.getCurrentHp();
                    const normalizedRepairHp    = revisedProductionCost <= 0
                        ? Math.min(
                            normalizedMaxHp - normalizedCurrentHp,
                            recoverAmount,
                        )
                        : Math.min(
                            normalizedMaxHp - normalizedCurrentHp,
                            recoverAmount,
                            Math.floor(currentFund * normalizedMaxHp / revisedProductionCost),
                        );
                    const repairAmount = (normalizedRepairHp + normalizedCurrentHp) * Units_Constants.Hp.Normalizer - currentHp;

                    if (repairAmount > 0) {
                        unit.addCurrentHp(repairAmount);

                        const offsetFund = - Math.floor(normalizedRepairHp * revisedProductionCost / normalizedMaxHp);
                        player.addAndValidateFund(offsetFund, !isFastExecute);

                        {
                            const offsetNormalizedHp = unit.getNormalizedCurrentHp() - normalizedCurrentHp;
                            if (offsetNormalizedHp !== 0) {
                                const observerTeamIndexes = Visibilities_Utils.getObserverTeamIndexListForUnitOnMap({ war : war, gridIndex : unit.getGridIndex() });
                                if (observerTeamIndexes != null) {
                                    warStatisticsManager.addUnitStatistics(WsUnitStatistics.fromJson({
                                        unitType                   : unit.getUnitTypeId(),
                                        dstPlayerIndex             : playerIndex,
                                        unitGain                   : 0,
                                        unitLoss                   : 0,
                                        normalizedHpGain           : offsetNormalizedHp > 0 ? offsetNormalizedHp : 0,
                                        normalizedHpLoss           : offsetNormalizedHp < 0 ? -offsetNormalizedHp : 0,
                                        groupedObserverTeamIndexes : Helpers_Team.encodeTeamIndex(observerTeamIndexes),
                                    }));
                                }
                            }
                        }

                        changedThings.addUnit(unit);

                        if (offsetFund != 0) {
                            changedThings.addPlayer(player);
                        }

                        if ((!isFastExecute) && (visibleUnits?.has(unit))) {
                            gridVisionEffect?.showEffectRepair(unit.getGridIndex());
                        }
                    }
                }
            }
        }

        {
            const attributes    = skillCfg?.getInstantPeriodic()?.getUnitAttributes();
            const offsetPct     = attributes?.getSelfFuel()?.getOffsetPct();
            const conditions    = attributes?.getConditions();
            if ((offsetPct != null) && (conditions != null) && (conditions.getTiming() === timing)) {
                for (const unit of unitMap.getAllUnits()) {
                    if ((unit.getPlayerIndex() !== playerIndex) ||
                        (!CoSkills_Utils_InstantPeriodic_Conditions.checkIsMeet({
                            conditions                  : conditions,
                            timing                      : timing,
                            unit                        : unit,
                            tileMap                     : tileMap,
                            gameConfig                  : gameConfig,
                            getSkillUserCoGridIndexList : getCoGridIndexArrayOnMap,
                            skillUserCoZoneRadius       : coZoneRadius,
                            isSkillUserCoOnboard        : unit.getIsCoOnboard(),
                        }))
                    ) {
                        continue;
                    }

                    const maxFuel       = unit.getMaxFuel();
                    const currentFuel   = unit.getCurrentFuel();
                    const offsetFuel    = Math.max(-currentFuel, Math.min(Math.floor(maxFuel * offsetPct / 100), maxFuel - currentFuel));
                    unit.addCurrentFuel(offsetFuel);

                    const actualOffset = unit.getCurrentFuel() - currentFuel;
                    if (actualOffset !== 0) {
                        changedThings.addUnit(unit);
                    }

                    if ((!isFastExecute) && (visibleUnits?.has(unit))) {
                        if (actualOffset > 0) {
                            gridVisionEffect?.showEffectSupply(unit.getGridIndex());
                        }
                    }
                }
            }
        }

        {
            const attributes    = skillCfg?.getInstantPeriodic()?.getUnitAttributes();
            const offsetPct     = attributes?.getSelfPrimaryAmmo()?.getOffsetPct();
            const conditions    = attributes?.getConditions();
            if ((offsetPct != null) && (conditions != null) && (conditions.getTiming() === timing)) {
                for (const unit of unitMap.getAllUnits()) {
                    if ((unit.getPlayerIndex() !== playerIndex) ||
                        (!CoSkills_Utils_InstantPeriodic_Conditions.checkIsMeet({
                            conditions                  : conditions,
                            timing                      : timing,
                            unit                        : unit,
                            tileMap                     : tileMap,
                            gameConfig                  : gameConfig,
                            getSkillUserCoGridIndexList : getCoGridIndexArrayOnMap,
                            skillUserCoZoneRadius       : coZoneRadius,
                            isSkillUserCoOnboard        : unit.getIsCoOnboard(),
                        }))
                    ) {
                        continue;
                    }

                    const maxAmmo = unit.getPrimaryWeaponMaxAmmo();
                    if (maxAmmo) {
                        const currentAmmo               = unit.getPrimaryWeaponCurrentAmmo();
                        const offsetPrimaryWeaponAmmo   = Math.min(Math.floor(maxAmmo * offsetPct / 100), maxAmmo - currentAmmo);
                        unit.addAndValidatePrimaryWeaponCurrentAmmo(offsetPrimaryWeaponAmmo);

                        const actualOffset = unit.getPrimaryWeaponCurrentAmmo() - currentAmmo;
                        if (actualOffset !== 0) {
                            changedThings.addUnit(unit);
                        }

                        if ((!isFastExecute) && (visibleUnits?.has(unit))) {
                            if (actualOffset > 0) {
                                gridVisionEffect?.showEffectSupply(unit.getGridIndex());
                            }
                        }
                    }
                }
            }
        }

        {
            const attributes = skillCfg?.getInstantPeriodic()?.getEnemyUnitAttributes();
            const hpCfg      = attributes?.getHp();
            const conditions = attributes?.getConditions();
            const actOffset  = hpCfg?.getActOffset();
            if ((hpCfg != null) && (conditions != null) && (actOffset != null) && (conditions.getTiming() === timing)) {
                const teamIndex   = player.getTeamIndex();
                const targetUnits : Units_Unit.Unit[] = [];
                for (const unit of unitMap.getAllUnits()) {
                    if ((unit.getTeamIndex() === teamIndex) ||
                        (!CoSkills_Utils_InstantPeriodic_Conditions.checkIsMeetForEnemyUnitAttributes({
                            conditions                  : conditions,
                            timing                      : timing,
                            unit                        : unit,
                            tileMap                     : tileMap,
                            gameConfig                  : gameConfig,
                            getSkillUserCoGridIndexList : getCoGridIndexArrayOnMap,
                            skillUserCoZoneRadius       : coZoneRadius,
                        }))
                    ) {
                        continue;
                    }

                    targetUnits.push(unit);
                }

                const actCostMultiplierPct = hpCfg.getActCostMultiplierPct();
                const isCostingFund        = (actOffset > 0) !== (actCostMultiplierPct > 0);
                const absCostModifier      = Math.abs(actCostMultiplierPct) / 100;
                const costModifier         = isCostingFund ? absCostModifier : -absCostModifier;
                for (const unit of targetUnits.sort(Turns_Phases_Utils_SortRepairUnits.sorterForRepairUnits)) {
                    const normalizedMaxHp       = unit.getNormalizedMaxHp();
                    const normalizedCurrentHp   = unit.getNormalizedCurrentHp();
                    const currentFund           = player.getFund();
                    const revisedProductionCost = unit.getProductionFinalCost() * costModifier;
                    const currentHp             = unit.getCurrentHp();

                    if (actOffset >= 0) {
                        const normalizedRepairHp = revisedProductionCost <= 0
                            ? Math.min(
                                normalizedMaxHp - normalizedCurrentHp,
                                actOffset,
                            )
                            : Math.min(
                                normalizedMaxHp - normalizedCurrentHp,
                                actOffset,
                                Math.floor(Math.max(0, currentFund) * normalizedMaxHp / revisedProductionCost),
                            );
                        const repairAmount = (normalizedRepairHp + normalizedCurrentHp) * Units_Constants.Hp.Normalizer - currentHp;

                        if (repairAmount > 0) {
                            unit.addCurrentHp(repairAmount);

                            const offsetFund = (normalizedRepairHp === 0) || (revisedProductionCost === 0)
                                ? 0
                                : -Math.floor(normalizedRepairHp * revisedProductionCost / normalizedMaxHp);
                            if (offsetFund !== 0) {
                                player.addAndValidateFund(offsetFund, !isFastExecute);
                                changedThings.addPlayer(player);
                            }

                            recordUnitHpStatistics({
                                war                  : war,
                                warStatisticsManager : warStatisticsManager,
                                unit                 : unit,
                                offsetNormalizedHp   : unit.getNormalizedCurrentHp() - normalizedCurrentHp,
                            });

                            changedThings.addUnit(unit);

                            if (!isFastExecute) {
                                if (visibleUnits?.has(unit)) {
                                    gridVisionEffect?.showEffectRepair(unit.getGridIndex());
                                }
                                unit.flushDataToView();
                            }
                        }
                    } else {
                        const maxDamageSteps     = -actOffset;
                        const allowedDamageSteps = revisedProductionCost <= 0
                            ? maxDamageSteps
                            : Math.min(
                                maxDamageSteps,
                                Math.floor(Math.max(0, currentFund) * normalizedMaxHp / revisedProductionCost),
                            );
                        if (allowedDamageSteps > 0) {
                            const newHp    = Math.max(1, currentHp - allowedDamageSteps * Units_Constants.Hp.Normalizer);
                            const hpOffset = newHp - currentHp;
                            if (hpOffset < 0) {
                                unit.addCurrentHp(hpOffset);

                                const normalizedLostHp = normalizedCurrentHp - unit.getNormalizedCurrentHp();
                                const offsetFund       = (normalizedLostHp === 0) || (revisedProductionCost === 0)
                                    ? 0
                                    : -Math.floor(normalizedLostHp * revisedProductionCost / normalizedMaxHp);
                                if (offsetFund !== 0) {
                                    player.addAndValidateFund(offsetFund, !isFastExecute);
                                    changedThings.addPlayer(player);
                                }

                                recordUnitHpStatistics({
                                    war                  : war,
                                    warStatisticsManager : warStatisticsManager,
                                    unit                 : unit,
                                    offsetNormalizedHp   : unit.getNormalizedCurrentHp() - normalizedCurrentHp,
                                });

                                changedThings.addUnit(unit);

                                if (!isFastExecute) {
                                    if (visibleUnits?.has(unit)) {
                                        gridVisionEffect?.showEffectDamage(unit.getGridIndex());
                                    }
                                    unit.flushDataToView();
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    return changedThings;
}

function recordUnitHpStatistics({
    war,
    warStatisticsManager,
    unit,
    offsetNormalizedHp,
}: {
    war                  : BaseWar_Model_War.War;
    warStatisticsManager : BaseWar_Model_BwWarStatisticsManager.BwWarStatisticsManager;
    unit                 : Units_Unit.Unit;
    offsetNormalizedHp   : number;
}): void {
    if (offsetNormalizedHp === 0) {
        return;
    }

    const observerTeamIndexes = Visibilities_Utils.getObserverTeamIndexListForUnitOnMap({ war : war, gridIndex : unit.getGridIndex() });
    if (observerTeamIndexes != null) {
        warStatisticsManager.addUnitStatistics(WsUnitStatistics.fromJson({
            unitType                   : unit.getUnitTypeId(),
            dstPlayerIndex             : unit.getPlayerIndex(),
            unitGain                   : 0,
            unitLoss                   : 0,
            normalizedHpGain           : offsetNormalizedHp > 0 ? offsetNormalizedHp : 0,
            normalizedHpLoss           : offsetNormalizedHp < 0 ? -offsetNormalizedHp : 0,
            groupedObserverTeamIndexes : Helpers_Team.encodeTeamIndex(observerTeamIndexes),
        }));
    }
}
