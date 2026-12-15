import {
    CoSkills_Utils_InstantMisc_AfterBattle_Conditions,
    type AuxiliaryTypes_AuxiliaryTypes,
    type AuxiliaryTypes_GridIndex,
    type GameConfigs_GameConfig,
} from "../../../../internal.ts";
import type { AfterBattle } from "../../../../proto/schema/CommonProto/Config/CoSkillCfg/InstantMisc/AfterBattle.ts";

export function checkCanCoOnboard({
    cfg,
    gameConfig,
    unitTypeId,
    unitPromotion,
    isCoOnboard,
    gridIndex,
    coZoneRadius,
    getCoGridIndexArrayOnMap,
    isTargetKilled,
}: {
    cfg                         : AuxiliaryTypes_AuxiliaryTypes.Undefinable<AfterBattle>;
    gameConfig                  : GameConfigs_GameConfig.GameConfig;
    unitTypeId                  : number;
    unitPromotion               : number;
    isCoOnboard                 : boolean;
    gridIndex                   : AuxiliaryTypes_GridIndex.GridIndex;
    coZoneRadius                : number;
    getCoGridIndexArrayOnMap    : () => AuxiliaryTypes_GridIndex.GridIndex[];
    isTargetKilled              : boolean;
}): boolean {
    if ((cfg == null) || (!isTargetKilled)) {
        return false;
    }

    const unitCoOnboard         = cfg.getUnitCoOnboard();
    const conMinPromotionOnKill = unitCoOnboard?.getConMinPromotionOnKill();
    if ((unitCoOnboard == null) || (conMinPromotionOnKill == null) || (unitPromotion < conMinPromotionOnKill)) {
        return false;
    }

    return CoSkills_Utils_InstantMisc_AfterBattle_Conditions.checkIsMeet({
        conditions               : cfg.getConditions(),
        gameConfig               : gameConfig,
        unitTypeId               : unitTypeId,
        isCoOnboard              : isCoOnboard,
        gridIndex                : gridIndex,
        coZoneRadius             : coZoneRadius,
        getCoGridIndexArrayOnMap : getCoGridIndexArrayOnMap,
    });
}
