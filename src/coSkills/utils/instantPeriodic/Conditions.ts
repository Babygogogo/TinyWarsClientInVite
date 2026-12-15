import type {
    AuxiliaryTypes_GridIndex,
    GameConfigs_GameConfig,
    Tiles_TileMap,
    Units_Unit,
} from "../../../internal.ts";
import type { Conditions } from "../../../proto/schema/CommonProto/Config/CoSkillCfg/InstantPeriodic/UnitAttributes/Conditions.ts";
import type { Conditions as EnemyUnitConditions } from "../../../proto/schema/CommonProto/Config/CoSkillCfg/InstantPeriodic/EnemyUnitAttributes/Conditions.ts";

export function checkIsMeet({
    conditions,
    timing,
    unit,
    tileMap,
    gameConfig,
    getSkillUserCoGridIndexList,
    skillUserCoZoneRadius,
    isSkillUserCoOnboard,
}: {
    conditions                  : Conditions;
    timing                      : number;
    unit                        : Units_Unit.Unit;
    tileMap                     : Tiles_TileMap.TileMap;
    gameConfig                  : GameConfigs_GameConfig.GameConfig;
    getSkillUserCoGridIndexList : () => AuxiliaryTypes_GridIndex.GridIndex[];
    skillUserCoZoneRadius       : number;
    isSkillUserCoOnboard        : boolean;
}): boolean {
    if (conditions.getTiming() !== timing) {
        return false;
    }

    if (!unit.checkIsMeetLoadedState(conditions.getUnitLoadedStateId())) {
        return false;
    }

    if (!gameConfig.checkIsUnitTypeInCategory(unit.getUnitTypeId(), conditions.getUnitCategoryId())) {
        return false;
    }

    const gridIndex = unit.getGridIndex();
    if (!gameConfig.checkIsTileTypeInCategory(tileMap.getTile(gridIndex).getTileTypeId(), conditions.getTileCategoryId())) {
        return false;
    }

    {
        const conIsCoOnboard = conditions.getIsCoOnboard();
        if ((conIsCoOnboard != null) && (conIsCoOnboard !== unit.getIsCoOnboard())) {
            return false;
        }
    }

    return (isSkillUserCoOnboard)
        || (gridIndex.checkIsInsideCoSkillArea({
            coSkillAreaType          : conditions.getCoSkillAreaTypeId(),
            getCoGridIndexArrayOnMap : getSkillUserCoGridIndexList,
            coZoneRadius             : skillUserCoZoneRadius,
        }));
}

export function checkIsMeetForEnemyUnitAttributes({
    conditions,
    timing,
    unit,
    tileMap,
    gameConfig,
    getSkillUserCoGridIndexList,
    skillUserCoZoneRadius,
}: {
    conditions                  : EnemyUnitConditions;
    timing                      : number;
    unit                        : Units_Unit.Unit;
    tileMap                     : Tiles_TileMap.TileMap;
    gameConfig                  : GameConfigs_GameConfig.GameConfig;
    getSkillUserCoGridIndexList : () => AuxiliaryTypes_GridIndex.GridIndex[];
    skillUserCoZoneRadius       : number;
}): boolean {
    if (conditions.getTiming() !== timing) {
        return false;
    }

    if (!unit.checkIsMeetLoadedState(conditions.getUnitLoadedStateId())) {
        return false;
    }

    if (!gameConfig.checkIsUnitTypeInCategory(unit.getUnitTypeId(), conditions.getUnitCategoryId())) {
        return false;
    }

    const gridIndex = unit.getGridIndex();
    if (!gameConfig.checkIsTileTypeInCategory(tileMap.getTile(gridIndex).getTileTypeId(), conditions.getTileCategoryId())) {
        return false;
    }

    return gridIndex.checkIsInsideCoSkillArea({
        coSkillAreaType          : conditions.getCoSkillAreaTypeId(),
        getCoGridIndexArrayOnMap : getSkillUserCoGridIndexList,
        coZoneRadius             : skillUserCoZoneRadius,
    });
}
