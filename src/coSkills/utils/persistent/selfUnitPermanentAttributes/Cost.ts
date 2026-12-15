import {
    CoSkills_Utils_Persistent_SelfUnitPermanentAttributes_Conditions,
    type AuxiliaryTypes_AuxiliaryTypes,
    type GameConfigs_GameConfig,
} from "../../../../internal.ts";
import type { SelfUnitPermanentAttributes } from "../../../../proto/schema/CommonProto/Config/CoSkillCfg/Persistent/SelfUnitPermanentAttributes.ts";

export function getTotalMultiplier({
    cfg,
    gameConfig,
    unitTypeId,
}: {
    cfg        : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SelfUnitPermanentAttributes>;
    gameConfig : GameConfigs_GameConfig.GameConfig;
    unitTypeId : number;
}): number {
    const cost = cfg?.getCost();
    if ((cfg == null)                                                                       ||
        (cost == null)                                                                      ||
        (!cost.checkHasMultiplierPct())                                                     ||
        (!CoSkills_Utils_Persistent_SelfUnitPermanentAttributes_Conditions.checkIsMeet({
            conditions  : cfg.getConditions(),
            gameConfig  : gameConfig,
            unitTypeId  : unitTypeId,
        }))
    ) {
        return 1;
    }

    return (cost.getMultiplierPct()) / 100;
}

export function getTotalOffset({
    cfg,
    gameConfig,
    unitTypeId,
}: {
    cfg        : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SelfUnitPermanentAttributes>;
    gameConfig : GameConfigs_GameConfig.GameConfig;
    unitTypeId : number;
}): number {
    const cost = cfg?.getCost();
    if ((cfg == null)                                                                       ||
        (cost == null)                                                                      ||
        (!CoSkills_Utils_Persistent_SelfUnitPermanentAttributes_Conditions.checkIsMeet({
            conditions  : cfg.getConditions(),
            gameConfig  : gameConfig,
            unitTypeId  : unitTypeId,
        }))
    ) {
        return 0;
    }

    return cost.getOffset();
}
