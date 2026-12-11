import type { SelfCoEnergy } from "../../../proto/schema/CommonProto/Config/CoSkillCfg/Persistent/SelfCoEnergy.ts";

export function getTotalGrowthPercentageOffset(cfg: SelfCoEnergy | null | undefined): number {
    if (cfg == null) {
        return 0;
    }

    return cfg.getGrowthPercentageOffset();
}
