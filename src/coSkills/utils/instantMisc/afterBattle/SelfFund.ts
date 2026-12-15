import {
    CoSkills_Utils_InstantMisc_AfterBattle_Conditions,
    type AuxiliaryTypes_AuxiliaryTypes,
    type AuxiliaryTypes_GridIndex,
    type GameConfigs_GameConfig,
} from "../../../../internal.ts";
import type { AfterBattle } from "../../../../proto/schema/CommonProto/Config/CoSkillCfg/InstantMisc/AfterBattle.ts";

export function getTotalOffset({
    cfg,
    gameConfig,
    selfUnitTypeId,
    isCoOnboard,
    gridIndex,
    coZoneRadius,
    getCoGridIndexArrayOnMap,
    enemyNormalizedMaxHp,
    enemyNormalizedLostHp,
    enemyFinalProductionCost,
}: {
    cfg                         : AuxiliaryTypes_AuxiliaryTypes.Undefinable<AfterBattle>;
    gameConfig                  : GameConfigs_GameConfig.GameConfig;
    selfUnitTypeId              : number;
    isCoOnboard                 : boolean;
    gridIndex                   : AuxiliaryTypes_GridIndex.GridIndex;
    coZoneRadius                : number;
    getCoGridIndexArrayOnMap    : () => AuxiliaryTypes_GridIndex.GridIndex[];
    enemyNormalizedMaxHp        : number;
    enemyNormalizedLostHp       : number;
    enemyFinalProductionCost    : number;
}): number {
    if ((cfg == null) || (enemyNormalizedLostHp === 0) || (enemyFinalProductionCost === 0)) {
        return 0;
    }

    const selfFund = cfg.getSelfFund();
    if ((selfFund == null)                                                          ||
        (!CoSkills_Utils_InstantMisc_AfterBattle_Conditions.checkIsMeet({
            conditions               : cfg.getConditions(),
            gameConfig               : gameConfig,
            unitTypeId               : selfUnitTypeId,
            isCoOnboard              : isCoOnboard,
            gridIndex                : gridIndex,
            coZoneRadius             : coZoneRadius,
            getCoGridIndexArrayOnMap : getCoGridIndexArrayOnMap,
        }))
    ) {
        return 0;
    }

    return enemyFinalProductionCost / enemyNormalizedMaxHp * enemyNormalizedLostHp * (selfFund.getConversionPctFromDamageDealt()) / 100;
}
