import {
    CoSkills_Constants,
    Helpers_Misc,
    type GameConfigs_GameConfig,
} from "../../internal.ts";
import type { CoBasicCfg } from "../../proto/schema/CommonProto/Config/CoBasicCfg.ts";

export function checkIsValidSkillTypeId(skillTypeId: number): boolean {
    return CoSkills_Constants.AllSkillTypeIdArray.includes(skillTypeId);
}
export function checkIsValidSkillTypeIdSubset(subset: number[]): boolean {
    return ((new Set(subset)).size === subset.length)
        && (subset.every(v => checkIsValidSkillTypeId(v)));
}

function getActiveSkillIds(coConfig: CoBasicCfg, skillType: CoSkills_Constants.SkillTypeId): number[] {
    switch (skillType) {
        case CoSkills_Constants.SkillTypeId.Power      : return coConfig.getPowerSkillIds();
        case CoSkills_Constants.SkillTypeId.SuperPower : return coConfig.getSuperPowerSkillIds();
        default                                        : throw Helpers_Misc.newError(`Invalid skillType: ${skillType}`);
    }
}

export function getPowerSkillTargetsCount(gameConfig: GameConfigs_GameConfig.GameConfig, coConfig: CoBasicCfg, skillType: CoSkills_Constants.SkillTypeId): number {
    let maxCount = 0;
    for (const skillId of getActiveSkillIds(coConfig, skillType)) {
        const count = gameConfig.getCoSkillCfg(skillId)?.getTargetsCount() ?? 0;
        if (count > maxCount) {
            maxCount = count;
        }
    }
    return maxCount;
}

export function getPowerSkillTargetRadius(gameConfig: GameConfigs_GameConfig.GameConfig, coConfig: CoBasicCfg, skillType: CoSkills_Constants.SkillTypeId): number {
    let maxRadius = 0;
    for (const skillId of getActiveSkillIds(coConfig, skillType)) {
        const skillCfg = gameConfig.getCoSkillCfg(skillId);
        if ((skillCfg != null) && (skillCfg.getTargetsCount() > 0)) {
            const radius = skillCfg.getTargetRadius();
            if (radius > maxRadius) {
                maxRadius = radius;
            }
        }
    }
    return maxRadius;
}
