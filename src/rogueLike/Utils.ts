import {
    Helpers_Misc,
    Numbers_Constants,
    Numbers_Utils,
    Players_Utils_Common,
    RogueLike_Constants,
    type GameConfigs_GameConfig,
} from "../internal.ts";
import type { RogueLikeGlobalCfg } from "../proto/schema/CommonProto/Config/RogueLikeGlobalCfg.ts";
import type { RogueLikeTalentCfg } from "../proto/schema/CommonProto/Config/RogueLikeTalentCfg.ts";
import { PlayerAttributeBonus } from "../proto/schema/CommonProto/WarSerialization/PlayerAttributeBonus.ts";

export function calculateLevelScore({
    standardTurns,
    standardOperationsCount,
    turns,
    executedOperationsCount,
    taskObjectiveScore,
    scoreMultiplierPct,
    guaranteedScore,
}: {
    standardTurns           : number;
    standardOperationsCount : number;
    turns                   : number;
    executedOperationsCount : number;
    taskObjectiveScore      : number;
    scoreMultiplierPct      : number;
    guaranteedScore         : number;
}): number {
    const rawDelta = (standardTurns - turns) * 100 + standardOperationsCount - executedOperationsCount + taskObjectiveScore;
    const bonusScore = (rawDelta > 0 && scoreMultiplierPct > 0)
        ? Math.floor((rawDelta * scoreMultiplierPct) / 100)
        : 0;
    return Numbers_Utils.getValueInRange({
        minValue : 0,
        maxValue : Numbers_Constants.MaxInt32,
        rawValue : bonusScore + guaranteedScore,
    });
}

export function calculateGoldEarned(levelScore: number): number {
    return Math.max(0, levelScore);
}

export function calculateShopBuyPrice(targetTalent: RogueLikeTalentCfg, ownedSameGroupTalent?: RogueLikeTalentCfg | null): number {
    return Math.max(0, targetTalent.getBuyPrice() - (ownedSameGroupTalent?.getBuyPrice() ?? 0));
}

export function calculateDirectUpgradePrice(ownedTalent: RogueLikeTalentCfg, nextTalent: RogueLikeTalentCfg): number {
    return Math.max(0, nextTalent.getBuyPrice() - ownedTalent.getSellPrice());
}

export function calculateShopRerollPrice(globalCfg: RogueLikeGlobalCfg, shopRerollCount: number): number {
    return Numbers_Utils.getValueInRange({
        minValue : 0,
        maxValue : Numbers_Constants.MaxInt32,
        rawValue : globalCfg.getRerollBasePrice() + Math.max(0, shopRerollCount) * globalCfg.getRerollPriceIncrement(),
    });
}

export function getRewardRarityWeightMultipliers(globalCfg: RogueLikeGlobalCfg, difficultyId: RogueLike_Constants.DifficultyId): number[] {
    switch (difficultyId) {
        case RogueLike_Constants.DifficultyId.Easy      : return globalCfg.getEasyRewardRarityWeightMultipliers();
        case RogueLike_Constants.DifficultyId.Normal    : return globalCfg.getNormalRewardRarityWeightMultipliers();
        case RogueLike_Constants.DifficultyId.Hard      : return globalCfg.getHardRewardRarityWeightMultipliers();
        case RogueLike_Constants.DifficultyId.Nightmare : return globalCfg.getNightmareRewardRarityWeightMultipliers();
        default                                         : throw Helpers_Misc.newError(`Invalid difficultyId: ${difficultyId}`);
    }
}

export function getShopRarityWeightMultipliers(globalCfg: RogueLikeGlobalCfg, difficultyId: RogueLike_Constants.DifficultyId): number[] {
    switch (difficultyId) {
        case RogueLike_Constants.DifficultyId.Easy      : return globalCfg.getEasyShopRarityWeightMultipliers();
        case RogueLike_Constants.DifficultyId.Normal    : return globalCfg.getNormalShopRarityWeightMultipliers();
        case RogueLike_Constants.DifficultyId.Hard      : return globalCfg.getHardShopRarityWeightMultipliers();
        case RogueLike_Constants.DifficultyId.Nightmare : return globalCfg.getNightmareShopRarityWeightMultipliers();
        default                                         : throw Helpers_Misc.newError(`Invalid difficultyId: ${difficultyId}`);
    }
}

export function buildPlayerAttributeBonusFromTalents(
    gcData: GameConfigs_GameConfig.GameConfig,
    ownedTalentIdArray: readonly number[],
): PlayerAttributeBonus {
    let coMaxBoardCountOffset          = 0;
    let coBoardCostPercentageOffset    = 0;
    let coZoneRadiusOffset             = 0;
    let copOverridingBaseEnergy        : number | null = null;
    let scopOverridingBaseEnergy       : number | null = null;
    const additionalPassiveSkillIdList : number[] = [];
    const additionalCopSkillIdList     : number[] = [];
    const additionalScopSkillIdList    : number[] = [];

    for (const talentId of ownedTalentIdArray) {
        const cfg = gcData.getRogueLikeTalentCfg(talentId);
        if (cfg == null) {
            continue;
        }

        coMaxBoardCountOffset       += cfg.getCoMaxBoardCountOffset();
        coBoardCostPercentageOffset += cfg.getCoBoardCostPercentageOffset();
        coZoneRadiusOffset          += cfg.getCoZoneRadiusOffset();

        const copVal = cfg.getCopOverridingBaseEnergy();
        if (copVal != null) {
            copOverridingBaseEnergy = copOverridingBaseEnergy == null
                ? copVal
                : Math.min(copOverridingBaseEnergy, copVal);
        }

        const scopVal = cfg.getScopOverridingBaseEnergy();
        if (scopVal != null) {
            scopOverridingBaseEnergy = scopOverridingBaseEnergy == null
                ? scopVal
                : Math.min(scopOverridingBaseEnergy, scopVal);
        }

        additionalPassiveSkillIdList.push(...cfg.getAdditionalPassiveSkillIdList());
        additionalCopSkillIdList.push(...cfg.getAdditionalCopSkillIdList());
        additionalScopSkillIdList.push(...cfg.getAdditionalScopSkillIdList());
    }

    const bonus = new PlayerAttributeBonus();
    bonus.setCoMaxBoardCountOffset(Players_Utils_Common.getValidCoMaxBoardCountOffset(coMaxBoardCountOffset));
    bonus.setCoBoardCostPercentageOffset(Players_Utils_Common.getValidCoBoardCostPercentageOffset(coBoardCostPercentageOffset));
    bonus.setCoZoneRadiusOffset(Players_Utils_Common.getValidCoZoneRadiusOffset(coZoneRadiusOffset));
    bonus.setCopOverridingBaseEnergy(Players_Utils_Common.getValidCopOverridingBaseEnergy(copOverridingBaseEnergy));
    bonus.setScopOverridingBaseEnergy(Players_Utils_Common.getValidScopOverridingBaseEnergy(scopOverridingBaseEnergy));
    bonus.setAdditionalPassiveSkillIdList(Players_Utils_Common.getValidAdditionalCoSkillIdList(additionalPassiveSkillIdList, gcData));
    bonus.setAdditionalCopSkillIdList(Players_Utils_Common.getValidAdditionalCoSkillIdList(additionalCopSkillIdList, gcData));
    bonus.setAdditionalScopSkillIdList(Players_Utils_Common.getValidAdditionalCoSkillIdList(additionalScopSkillIdList, gcData));
    return bonus;
}
