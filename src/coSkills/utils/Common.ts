import {
    CoSkills_Constants,
    CoSkills_Types,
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
    let totalCount = 0;
    for (const skillId of skillIdList) {
        const count = gameConfig.getCoSkillCfg(skillId)?.getTargetsCount() ?? 0;
        if (count > 0) {
            totalCount += count;
        }
    }
    return totalCount;
}

export function getMaxSinglePowerSkillTargetsCountBySkillIds(gameConfig: GameConfigs_GameConfig.GameConfig, skillIdList: readonly number[]): number {
    let maxCount = 0;
    for (const skillId of skillIdList) {
        const count = gameConfig.getCoSkillCfg(skillId)?.getTargetsCount() ?? 0;
        if (count > maxCount) {
            maxCount = count;
        }
    }
    return maxCount;
}

export function getPowerSkillTargetsCountListBySkillIds(gameConfig: GameConfigs_GameConfig.GameConfig, skillIdList: readonly number[]): number[] {
    const countList: number[] = [];
    for (const skillId of skillIdList) {
        const count = gameConfig.getCoSkillCfg(skillId)?.getTargetsCount() ?? 0;
        if (count > 0) {
            countList.push(count);
        }
    }
    return countList;
}

export function getPowerSkillTargetRadiusBySkillIds(gameConfig: GameConfigs_GameConfig.GameConfig, skillIdList: readonly number[], targetIndex = 0): number {
    let offset      = 0;
    let lastRadius  = 0;
    for (const skillId of skillIdList) {
        const skillCfg = gameConfig.getCoSkillCfg(skillId);
        if (skillCfg != null) {
            const count = skillCfg.getTargetsCount();
            if (count > 0) {
                const radius = skillCfg.getTargetRadius();
                if (targetIndex < offset + count) {
                    return radius;
                }
                offset += count;
                lastRadius = radius;
            }
        }
    }
    return lastRadius;
}

export function getPowerSkillTargetRangeBySkillIds(gameConfig: GameConfigs_GameConfig.GameConfig, skillIdList: readonly number[], targetIndex: number): CoSkills_Types.PowerSkillTargetRange | null {
    if (targetIndex < 0) {
        return null;
    }

    let offset = 0;
    for (const skillId of skillIdList) {
        const skillCfg = gameConfig.getCoSkillCfg(skillId);
        if (skillCfg != null) {
            const count = skillCfg.getTargetsCount();
            if (count > 0) {
                if (targetIndex < offset + count) {
                    return {
                        startIndex   : offset,
                        targetsCount : count,
                        targetRadius : skillCfg.getTargetRadius(),
                    };
                }
                offset += count;
            }
        }
    }
    return null;
}

export function sliceTargetGridIndexesBySkillIds<T>(gameConfig: GameConfigs_GameConfig.GameConfig, skillIdList: readonly number[], targetGridIndexes: readonly T[] | null | undefined): T[][] {
    const slices: T[][] = [];
    let offset = 0;
    for (const skillId of skillIdList) {
        const count = gameConfig.getCoSkillCfg(skillId)?.getTargetsCount() ?? 0;
        if (count > 0) {
            slices.push(targetGridIndexes ? targetGridIndexes.slice(offset, offset + count) : []);
            offset += count;
        } else {
            slices.push([]);
        }
    }
    return slices;
}
