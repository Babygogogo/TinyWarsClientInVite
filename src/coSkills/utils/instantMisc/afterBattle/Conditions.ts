import type {
    AuxiliaryTypes_AuxiliaryTypes,
    AuxiliaryTypes_GridIndex,
    GameConfigs_GameConfig,
} from "../../../../internal.ts";
import type { Conditions } from "../../../../proto/schema/CommonProto/Config/CoSkillCfg/InstantMisc/AfterBattle/Conditions.ts";

export function checkIsMeet({
    conditions,
    gameConfig,
    unitTypeId,
    isCoOnboard,
    gridIndex,
    coZoneRadius,
    getCoGridIndexArrayOnMap,
}: {
    conditions                  : AuxiliaryTypes_AuxiliaryTypes.Undefinable<Conditions>;
    gameConfig                  : GameConfigs_GameConfig.GameConfig;
    unitTypeId                  : number;
    isCoOnboard                 : boolean;
    gridIndex                   : AuxiliaryTypes_GridIndex.GridIndex;
    coZoneRadius                : number;
    getCoGridIndexArrayOnMap    : () => AuxiliaryTypes_GridIndex.GridIndex[];
}): boolean {
    if (conditions == null) {
        return false;
    }

    if (!gameConfig.checkIsUnitTypeInCategory(unitTypeId, conditions.getUnitCategoryId())) {
        return false;
    }

    if ((!isCoOnboard)                                                  &&
        (!gridIndex.checkIsInsideCoSkillArea({
            coSkillAreaType          : conditions.getCoSkillAreaTypeId(),
            coZoneRadius             : coZoneRadius,
            getCoGridIndexArrayOnMap : getCoGridIndexArrayOnMap,
        }))
    ) {
        return false;
    }

    return true;
}
