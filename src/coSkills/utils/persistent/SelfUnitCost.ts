import {
    type GameConfigs_GameConfig,
} from "../../../internal.ts";
import type { SelfUnitCost } from "../../../proto/schema/CommonProto/Config/CoSkillCfg/Persistent/SelfUnitCost.ts";

export function getTotalMultiplier({ cfg, gameConfig, unitTypeId }: {
    cfg        : SelfUnitCost | null | undefined;
    gameConfig : GameConfigs_GameConfig.GameConfig;
    unitTypeId : number;
}): number {
    if ((cfg == null) || (!cfg.checkHasMultiplierPct())) {
        return 1;
    }

    {
        const unitCategoryId = cfg.getUnitCategoryId();
        if ((unitCategoryId != null) && (!gameConfig.checkIsUnitTypeInCategory(unitTypeId, unitCategoryId))) {
            return 1;
        }
    }

    return (cfg.getMultiplierPct()) / 100;
}

export function getTotalOffset({ cfg, gameConfig, unitTypeId }: {
    cfg        : SelfUnitCost | null | undefined;
    gameConfig : GameConfigs_GameConfig.GameConfig;
    unitTypeId : number;
}): number {
    if (cfg == null) {
        return 0;
    }

    {
        const unitCategoryId = cfg.getUnitCategoryId();
        if ((unitCategoryId != null) && (!gameConfig.checkIsUnitTypeInCategory(unitTypeId, unitCategoryId))) {
            return 0;
        }
    }

    return cfg.getOffset();
}
