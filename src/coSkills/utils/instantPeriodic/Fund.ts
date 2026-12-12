import type { Fund } from "../../../proto/schema/CommonProto/Config/CoSkillCfg/InstantPeriodic/Fund.ts";

export function getTotalOffset({ cfg, turnIndex }: {
    cfg       : Fund | null | undefined;
    turnIndex : number;
}): number {
    if (cfg == null) {
        return 0;
    }

    const conTurnIndex = cfg.getConTurnIndex();
    return ((conTurnIndex === 0) || (conTurnIndex === turnIndex))
        ? cfg.getOffset()
        : 0;
}

export function getTotalPercentageOffset({ cfg, turnIndex }: {
    cfg       : Fund | null | undefined;
    turnIndex : number;
}): number {
    if (cfg == null) {
        return 0;
    }

    const conTurnIndex = cfg.getConTurnIndex();
    return ((conTurnIndex === 0) || (conTurnIndex === turnIndex))
        ? cfg.getPercentageOffset()
        : 0;
}
