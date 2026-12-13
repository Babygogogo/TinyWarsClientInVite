import type {
    AuxiliaryTypes_AuxiliaryTypes,
    GameConfigs_GameConfig,
} from "../../../../internal.ts";
import type { Conditions } from "../../../../proto/schema/CommonProto/Config/CoSkillCfg/Persistent/SelfUnitPermanentAttributes/Conditions.ts";

export function checkIsMeet({
    conditions,
    gameConfig,
    unitTypeId,
}: {
    conditions  : AuxiliaryTypes_AuxiliaryTypes.Undefinable<Conditions>;
    gameConfig  : GameConfigs_GameConfig.GameConfig;
    unitTypeId  : number;
}): boolean {
    if (conditions == null) {
        return false;
    }

    if (!gameConfig.checkIsUnitTypeInCategory(unitTypeId, conditions.getUnitCategoryId())) {
        return false;
    }

    return true;
}
