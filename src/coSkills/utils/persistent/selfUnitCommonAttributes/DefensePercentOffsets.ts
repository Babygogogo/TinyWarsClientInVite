import {
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_Conditions,
    Units_Utils_Common,
    type AuxiliaryTypes_AuxiliaryTypes,
    type AuxiliaryTypes_GridIndex,
    type GameConfigs_GameConfig,
} from "../../../../internal.ts";
import type { SelfUnitCommonAttributes } from "../../../../proto/schema/CommonProto/Config/CoSkillCfg/Persistent/SelfUnitCommonAttributes.ts";

function getTotalPctFromOwnTiles(cfg: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>, getOwnTilesCount: (tileCategoryId: number) => number): number {
    if (!cfg?.length) {
        return 0;
    } else {
        return getOwnTilesCount(cfg[0]) * cfg[1];
    }
}
function getTotalPctFromTileDefense(cfg: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>, tileDefenseAmount: number, canTileDefendUnit: boolean): number {
    if (!cfg?.length) {
        return 0;
    } else {
        return ((canTileDefendUnit) || (!cfg[1])) ? cfg[0] / 100 * tileDefenseAmount : 0;
    }
}
function getTotalOffsetPctFromAgainstSpecificEnemy(gameConfig: GameConfigs_GameConfig.GameConfig, cfg: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]>, attackerUnitTypeId: number | null): number {
    if ((!cfg) || (cfg.length !== 2) || (attackerUnitTypeId == null)) {
        return 0;
    }
    return gameConfig.checkIsUnitTypeInCategory(attackerUnitTypeId, cfg[0])
        ? cfg[1]
        : 0;
}

export function getTotalDefensePercentOffset({
    cfg,
    gameConfig,
    unitTypeId1,
    unitTypeId2,
    tileTypeId2,
    weatherTypeId,
    isCoOnboard,
    isInCozByPreviewSettings,
    gridIndex,
    coZoneRadius,
    getOwnTilesCount,
    getCoGridIndexArrayOnMap,
    fund,
    promotion,
    hp,
    tileDefenseAmount,
    canTileDefendUnit,
}: {
    cfg                         : SelfUnitCommonAttributes | null | undefined;
    gameConfig                  : GameConfigs_GameConfig.GameConfig;
    unitTypeId1                 : number | null;
    unitTypeId2                 : number;
    tileTypeId2                 : number;
    weatherTypeId               : number;
    isCoOnboard                 : boolean;
    isInCozByPreviewSettings    : boolean;
    gridIndex                   : AuxiliaryTypes_GridIndex.GridIndex;
    coZoneRadius                : number;
    getCoGridIndexArrayOnMap    : () => AuxiliaryTypes_GridIndex.GridIndex[];
    getOwnTilesCount            : (tileCategoryId: number) => number;
    fund                        : number;
    promotion                   : number;
    hp                          : number;
    tileDefenseAmount           : number;
    canTileDefendUnit           : boolean;
}): number {
    if (cfg == null) {
        return 0;
    }

    const defensePercentOffsets = cfg.getDefensePercentOffsets();
    if ((defensePercentOffsets == null)                                                 ||
        (!CoSkills_Utils_Persistent_SelfUnitCommonAttributes_Conditions.checkIsMeet({
            conditions               : cfg.getConditions(),
            gameConfig               : gameConfig,
            unitTypeId               : unitTypeId2,
            tileTypeId               : tileTypeId2,
            weatherTypeId            : weatherTypeId,
            isCoOnboard              : isCoOnboard,
            isInCozByPreviewSettings : isInCozByPreviewSettings,
            gridIndex                : gridIndex,
            coZoneRadius             : coZoneRadius,
            getCoGridIndexArrayOnMap : getCoGridIndexArrayOnMap,
        }))
    ) {
        return 0;
    }

    return (defensePercentOffsets.getOffsetPct())
        + (defensePercentOffsets.getFundConversion()) * fund / 10000
        + ((defensePercentOffsets.getOffsetPctFromPromotion())[promotion] ?? 0)
        + getTotalPctFromTileDefense(defensePercentOffsets.getOffsetPctFromTileDefense(), tileDefenseAmount, canTileDefendUnit)
        + (hp > 0 ? (defensePercentOffsets.getOffsetPctFromHp())[Units_Utils_Common.getNormalizedHp(hp) - 1] ?? 0 : 0)
        + getTotalPctFromOwnTiles(defensePercentOffsets.getOffsetPctFromOwnTile(), getOwnTilesCount)
        + getTotalOffsetPctFromAgainstSpecificEnemy(gameConfig, defensePercentOffsets.getOffsetPctAgainstSpecificEnemy(), unitTypeId1)
        + (unitTypeId1 != unitTypeId2 ? 0 : defensePercentOffsets.getOffsetPctAgainstSameEnemy());
}

export function getTotalDefensePercentOffsetForDamageCalculatorPanel({
    cfg,
    gameConfig,
    unitTypeId1,
    unitTypeId2,
    tileTypeId2,
    weatherTypeId,
    isCoOnboard,
    fund,
    promotion,
    hp,
    tileDefenseAmount,
    canTileDefendUnit,
    getOwnTilesCount,
}: {
    cfg                 : SelfUnitCommonAttributes | null | undefined;
    gameConfig          : GameConfigs_GameConfig.GameConfig;
    unitTypeId1         : number;
    unitTypeId2         : number;
    tileTypeId2         : number;
    weatherTypeId       : number;
    isCoOnboard         : boolean;
    fund                : number;
    promotion           : number;
    hp                  : number;
    tileDefenseAmount   : number;
    canTileDefendUnit   : boolean;
    getOwnTilesCount    : (tileCategoryId: number) => number;
}): number {
    if (cfg == null) {
        return 0;
    }

    const defensePercentOffsets = cfg.getDefensePercentOffsets();
    if ((defensePercentOffsets == null)                                                                         ||
        (!CoSkills_Utils_Persistent_SelfUnitCommonAttributes_Conditions.checkIsMeetForDamageCalculatorPanel({
            conditions    : cfg.getConditions(),
            gameConfig    : gameConfig,
            unitTypeId    : unitTypeId2,
            tileTypeId    : tileTypeId2,
            weatherTypeId : weatherTypeId,
            isCoOnboard   : isCoOnboard,
        }))
    ) {
        return 0;
    }

    return (defensePercentOffsets.getOffsetPct())
        + (defensePercentOffsets.getFundConversion()) * fund / 10000
        + ((defensePercentOffsets.getOffsetPctFromPromotion())[promotion] ?? 0)
        + getTotalPctFromTileDefense(defensePercentOffsets.getOffsetPctFromTileDefense(), tileDefenseAmount, canTileDefendUnit)
        + (hp > 0 ? (defensePercentOffsets.getOffsetPctFromHp())[Units_Utils_Common.getNormalizedHp(hp) - 1] ?? 0 : 0)
        + getTotalPctFromOwnTiles(defensePercentOffsets.getOffsetPctFromOwnTile(), getOwnTilesCount)
        + getTotalOffsetPctFromAgainstSpecificEnemy(gameConfig, defensePercentOffsets.getOffsetPctAgainstSpecificEnemy(), unitTypeId1)
        + (unitTypeId1 != unitTypeId2 ? 0 : defensePercentOffsets.getOffsetPctAgainstSameEnemy());
}
