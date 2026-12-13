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
    unitTypeId,
    isCoOnboard,
    gridIndex,
    coZoneRadius,
    getCoGridIndexArrayOnMap,
    targetLostNormalizedHp,
    isTargetKilled,
}: {
    cfg                         : AuxiliaryTypes_AuxiliaryTypes.Undefinable<AfterBattle>;
    gameConfig                  : GameConfigs_GameConfig.GameConfig;
    unitTypeId                  : number;
    isCoOnboard                 : boolean;
    gridIndex                   : AuxiliaryTypes_GridIndex.GridIndex;
    coZoneRadius                : number;
    getCoGridIndexArrayOnMap    : () => AuxiliaryTypes_GridIndex.GridIndex[];
    targetLostNormalizedHp      : number;
    isTargetKilled              : boolean;
}): number {
    if (cfg == null) {
        return 0;
    }

    const unitPromotion = cfg.getUnitPromotion();
    if ((unitPromotion == null)                                                     ||
        (!CoSkills_Utils_InstantMisc_AfterBattle_Conditions.checkIsMeet({
            conditions               : cfg.getConditions(),
            gameConfig               : gameConfig,
            unitTypeId               : unitTypeId,
            isCoOnboard              : isCoOnboard,
            gridIndex                : gridIndex,
            coZoneRadius             : coZoneRadius,
            getCoGridIndexArrayOnMap : getCoGridIndexArrayOnMap,
        }))
    ) {
        return 0;
    }

    const arr = unitPromotion.getOffsetFromDamageDealt();
    return (arr.length ? arr[Math.min(targetLostNormalizedHp, arr.length - 1)] : 0)
        + (isTargetKilled ? unitPromotion.getOffsetFromKill() : 0);
}
