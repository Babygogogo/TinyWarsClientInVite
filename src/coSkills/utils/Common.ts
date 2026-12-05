import {
    CoSkills_Constants,
    type GameConfigs_GameConfig,
} from "../../internal.ts";

export function checkIsValidSkillTypeId(skillTypeId: number): boolean {
    return CoSkills_Constants.AllSkillTypeIdArray.includes(skillTypeId);
}
export function checkIsValidSkillTypeIdSubset(subset: number[]): boolean {
    return ((new Set(subset)).size === subset.length)
        && (subset.every(v => checkIsValidSkillTypeId(v)));
}

export function getPowerSkillTargetsCountBySkillIds(gameConfig: GameConfigs_GameConfig.GameConfig, skillIdList: readonly number[]): number {
    let maxCount = 0;
    for (const skillId of skillIdList) {
        const count = gameConfig.getCoSkillCfg(skillId)?.getTargetsCount() ?? 0;
        if (count > maxCount) {
            maxCount = count;
        }
    }
    return maxCount;
}

export function getPowerSkillTargetRadiusBySkillIds(gameConfig: GameConfigs_GameConfig.GameConfig, skillIdList: readonly number[]): number {
    let maxRadius = 0;
    for (const skillId of skillIdList) {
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
