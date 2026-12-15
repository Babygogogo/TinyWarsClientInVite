import {
    Cos_Constants,
    ForceSkins_Constants,
    Helpers_Misc,
    Lang_TextType,
    Lang_Utils,
    Numbers_Constants,
    Numbers_Utils,
    Players_Constants,
    Players_Utils_Common,
    RandomNumbers_SeedRandom,
    RogueLike_Constants,
    Urls_Utils,
    Utils_ClientErrorCode,
    type BaseWar_Model_War,
    type GameConfigs_GameConfig,
    type Players_Player,
    type RandomNumbers_Manager,
    type RogueLike_War,
} from "../internal.ts";
import type { RogueLikeGlobalCfg } from "../proto/schema/CommonProto/Config/RogueLikeGlobalCfg.ts";
import type { RogueLikeTalentCfg } from "../proto/schema/CommonProto/Config/RogueLikeTalentCfg.ts";
import type { MapRawData } from "../proto/schema/CommonProto/Map/MapRawData.ts";
import { RlwDifficultyPlayerTalentData } from "../proto/schema/CommonProto/Map/RlwDifficultyPlayerTalentData.ts";
import { RlwDifficultyRuleData } from "../proto/schema/CommonProto/Map/RlwDifficultyRuleData.ts";
import type { RogueLikeMapData } from "../proto/schema/CommonProto/Map/RogueLikeMapData.ts";
import { OwnedTalentData } from "../proto/schema/CommonProto/RogueLike/OwnedTalentData.ts";
import type { RlwCampaignInfo } from "../proto/schema/CommonProto/RogueLike/RlwCampaignInfo.ts";
import type { WorldSave } from "../proto/schema/CommonProto/RogueLike/WorldSave.ts";
import type { TemplateWarRule } from "../proto/schema/CommonProto/WarRule/TemplateWarRule.ts";
import { PlayerAttributeBonus } from "../proto/schema/CommonProto/WarSerialization/PlayerAttributeBonus.ts";
import type { SerialPlayer } from "../proto/schema/CommonProto/WarSerialization/SerialPlayer.ts";

export function calculateLevelScore({
    standardTurns,
    standardOperationsCount,
    turns,
    executedOperationsCount,
    taskObjectiveScore,
    unusedTalentDrawScore = 0,
    scoreMultiplierPct,
    guaranteedScore,
}: {
    standardTurns           : number;
    standardOperationsCount : number;
    turns                   : number;
    executedOperationsCount : number;
    taskObjectiveScore      : number;
    unusedTalentDrawScore?  : number;
    scoreMultiplierPct      : number;
    guaranteedScore         : number;
}): number {
    const rawDelta   = (standardTurns - turns) * 100 + standardOperationsCount - executedOperationsCount + taskObjectiveScore + Math.max(0, unusedTalentDrawScore);
    const bonusScore = (rawDelta > 0 && scoreMultiplierPct > 0)
        ? Math.floor((rawDelta * scoreMultiplierPct) / 100)
        : 0;
    return Numbers_Utils.getValueInRange({
        minValue : 0,
        maxValue : Numbers_Constants.MaxInt32,
        rawValue : bonusScore + guaranteedScore,
    });
}

export function getUnusedTalentDrawScoreForWar(war: BaseWar_Model_War.War): number {
    const humanPlayer = war.getPlayerManager().getAllPlayers(false).find(p => p.getUserId() != null);
    if (humanPlayer == null) {
        return 0;
    }

    let totalScore = Math.max(0, humanPlayer.getSkippedTalentDrawScore());
    for (const ticket of humanPlayer.getPendingTalentDrawTicketArray()) {
        totalScore += Math.max(0, ticket.getUnusedScore());
    }
    const activeDraw = humanPlayer.getActiveTalentDraw();
    if ((activeDraw != null) && (activeDraw.getOfferArray().length > 0)) {
        totalScore += Math.max(0, activeDraw.getUnusedScore());
    }
    return Numbers_Utils.getValueInRange({
        minValue : 0,
        maxValue : Numbers_Constants.MaxInt32,
        rawValue : totalScore,
    });
}

export function calculateSkipActiveTalentDrawScoreGainForWar(war: RogueLike_War.War): number {
    const humanPlayer = war.getPlayerManager().getAllPlayers(false).find(p => p.getUserId() != null);
    const activeDraw  = humanPlayer?.getActiveTalentDraw();
    if ((humanPlayer == null) || (activeDraw == null) || (activeDraw.getOfferArray().length <= 0)) {
        return 0;
    }

    const activeUnusedScore = Math.max(0, activeDraw.getUnusedScore());
    if (activeUnusedScore <= 0) {
        return 0;
    }

    let otherUnusedScore = Math.max(0, humanPlayer.getSkippedTalentDrawScore());
    for (const ticket of humanPlayer.getPendingTalentDrawTicketArray()) {
        otherUnusedScore += Math.max(0, ticket.getUnusedScore());
    }
    const unusedScoreIfClaim = Numbers_Utils.getValueInRange({
        minValue : 0,
        maxValue : Numbers_Constants.MaxInt32,
        rawValue : otherUnusedScore,
    });
    const unusedScoreIfSkip = Numbers_Utils.getValueInRange({
        minValue : 0,
        maxValue : Numbers_Constants.MaxInt32,
        rawValue : otherUnusedScore + activeUnusedScore,
    });

    const settings                = war.getSettingsForRlw();
    const turns                   = war.getTurnManager().getTurnIndex();
    const nextOperationsCount     = war.getExecutedOperationManager().getExecutedOperationsCount() + 1;
    const taskObjectiveScore      = Numbers_Utils.getValueInInt32(war.getTaskObjectiveManager().getScore());
    const scoreMultiplierPct      = settings.getScoreMultiplierPct();
    const guaranteedScore         = settings.getGuaranteedScore();
    const standardTurns           = settings.getStandardTurns();
    const standardOperationsCount = settings.getStandardOperationsCount();

    const scoreIfSkip = calculateLevelScore({
        standardTurns           : standardTurns,
        standardOperationsCount : standardOperationsCount,
        turns                   : turns,
        executedOperationsCount : nextOperationsCount,
        taskObjectiveScore      : taskObjectiveScore,
        unusedTalentDrawScore   : unusedScoreIfSkip,
        scoreMultiplierPct      : scoreMultiplierPct,
        guaranteedScore         : guaranteedScore,
    });
    const scoreIfClaim = calculateLevelScore({
        standardTurns           : standardTurns,
        standardOperationsCount : standardOperationsCount,
        turns                   : turns,
        executedOperationsCount : nextOperationsCount,
        taskObjectiveScore      : taskObjectiveScore,
        unusedTalentDrawScore   : unusedScoreIfClaim,
        scoreMultiplierPct      : scoreMultiplierPct,
        guaranteedScore         : guaranteedScore,
    });
    return Math.max(0, scoreIfSkip - scoreIfClaim);
}

export function calculateGoldEarned(levelScore: number): number {
    return Math.max(0, levelScore);
}

export function calculateTalentBuyPrice(talentCfg: RogueLikeTalentCfg, ownedCount: number): number {
    return Numbers_Utils.getValueInRange({
        minValue : 0,
        maxValue : Numbers_Constants.MaxInt32,
        rawValue : talentCfg.getBuyPrice() + Math.max(0, ownedCount) * talentCfg.getBuyPriceIncrement(),
    });
}

export function calculateTalentBuyOwnedPrice(talentCfg: RogueLikeTalentCfg, ownedCount: number): number | null {
    const multiplierPct = talentCfg.getBuyOwnedPriceMultiplierPct();
    if ((multiplierPct == null) || (multiplierPct <= 0)) {
        return null;
    }

    const basePrice = calculateTalentBuyPrice(talentCfg, ownedCount);
    return Numbers_Utils.getValueInRange({
        minValue : 0,
        maxValue : Numbers_Constants.MaxInt32,
        rawValue : Math.floor((basePrice * multiplierPct) / 100),
    });
}

export function getOwnedTalentCount(ownedTalentArray: readonly OwnedTalentData[], talentId: number): number {
    let total = 0;
    for (const owned of ownedTalentArray) {
        if (owned.getTalentId() === talentId) {
            total += Math.max(0, owned.getCount());
        }
    }
    return total;
}

export function getTotalOwnedTalentCount(ownedTalentArray: readonly OwnedTalentData[]): number {
    let total = 0;
    for (const owned of ownedTalentArray) {
        total += Math.max(0, owned.getCount());
    }
    return total;
}

export function checkWouldExceedAdditionalCoSkillLimit(
    gcData           : GameConfigs_GameConfig.GameConfig,
    ownedTalentArray : readonly OwnedTalentData[],
    targetCfg        : RogueLikeTalentCfg,
): boolean {
    let passiveCount = 0;
    let copCount     = 0;
    let scopCount    = 0;
    for (const owned of ownedTalentArray) {
        const count = owned.getCount();
        if (count <= 0) {
            continue;
        }
        const cfg = gcData.getRogueLikeTalentCfg(owned.getTalentId());
        if (cfg == null) {
            continue;
        }
        passiveCount += cfg.getAdditionalPassiveSkillIdList().length * count;
        copCount     += cfg.getAdditionalCopSkillIdList().length * count;
        scopCount    += cfg.getAdditionalScopSkillIdList().length * count;
    }

    return checkWouldExceedAdditionalCoSkillLimitByCounts(passiveCount, copCount, scopCount, targetCfg);
}

export function checkWouldExceedAdditionalCoSkillLimitByCounts(
    currentPassiveCount : number,
    currentCopCount     : number,
    currentScopCount    : number,
    targetCfg           : RogueLikeTalentCfg,
): boolean {
    const addPassive = targetCfg.getAdditionalPassiveSkillIdList().length;
    const addCop     = targetCfg.getAdditionalCopSkillIdList().length;
    const addScop    = targetCfg.getAdditionalScopSkillIdList().length;
    if ((addPassive === 0) && (addCop === 0) && (addScop === 0)) {
        return false;
    }

    const maxCount = Players_Constants.AdditionalCoSkillIdList.MaxCount;
    return (currentPassiveCount + addPassive > maxCount)
        || (currentCopCount + addCop > maxCount)
        || (currentScopCount + addScop > maxCount);
}

export function hasTalentMutexConflict(
    gcData           : GameConfigs_GameConfig.GameConfig,
    ownedTalentArray : readonly OwnedTalentData[],
    targetCfg        : RogueLikeTalentCfg,
): boolean {
    const targetMutexGroupId = targetCfg.getMutexGroupId();
    if (targetMutexGroupId === 0) {
        return false;
    }

    const targetTalentId = targetCfg.getTalentId();
    for (const owned of ownedTalentArray) {
        if ((owned.getCount() <= 0) || (owned.getTalentId() === targetTalentId)) {
            continue;
        }
        const ownedCfg = gcData.getRogueLikeTalentCfg(owned.getTalentId());
        if ((ownedCfg != null) && (ownedCfg.getMutexGroupId() === targetMutexGroupId)) {
            return true;
        }
    }
    return false;
}

export function formatOwnedTalentCountText(count: number, maxStackCount = 0): string {
    return Lang_Utils.getFormattedText(
        Lang_TextType.TextType.RlwOwnedCount,
        maxStackCount > 0 ? `${count}/${maxStackCount}` : `${count}`,
    );
}
export function formatTalentCountText(count: number, maxStackCount = 0): string {
    return maxStackCount > 0 ? `${count}/${maxStackCount}` : `${count}`;
}

export function calculateShopRerollPrice(globalCfg: RogueLikeGlobalCfg, shopRerollCount: number): number {
    return Numbers_Utils.getValueInRange({
        minValue : 0,
        maxValue : Numbers_Constants.MaxInt32,
        rawValue : globalCfg.getRerollBasePrice() + Math.max(0, shopRerollCount) * globalCfg.getRerollPriceIncrement(),
    });
}

export function getDefaultRewardRarityWeightMultipliers(difficultyId: RogueLike_Constants.DifficultyId): number[] {
    switch (difficultyId) {
        case RogueLike_Constants.DifficultyId.Easy      : return [100, 40, 10];
        case RogueLike_Constants.DifficultyId.Normal    : return [80, 50, 15];
        case RogueLike_Constants.DifficultyId.Hard      : return [60, 55, 25];
        case RogueLike_Constants.DifficultyId.Nightmare : return [40, 60, 40];
        default                                         : throw Helpers_Misc.newError(`Invalid difficultyId: ${difficultyId}`);
    }
}

export function getDefaultShopRarityWeightMultipliers(difficultyId: RogueLike_Constants.DifficultyId): number[] {
    switch (difficultyId) {
        case RogueLike_Constants.DifficultyId.Easy      : return [100, 40, 10];
        case RogueLike_Constants.DifficultyId.Normal    : return [80, 50, 15];
        case RogueLike_Constants.DifficultyId.Hard      : return [60, 55, 25];
        case RogueLike_Constants.DifficultyId.Nightmare : return [40, 60, 40];
        default                                         : throw Helpers_Misc.newError(`Invalid difficultyId: ${difficultyId}`);
    }
}

export function buildPlayerAttributeBonusFromTalents(
    gcData: GameConfigs_GameConfig.GameConfig,
    ownedTalentArray: readonly OwnedTalentData[],
): PlayerAttributeBonus {
    let coMaxBoardCountOffset          = 0;
    let coBoardCostPercentageOffset    = 0;
    let coZoneRadiusOffset             = 0;
    let copOverridingBaseEnergy        : number | null = null;
    let scopOverridingBaseEnergy       : number | null = null;
    const additionalPassiveSkillIdList : number[] = [];
    const additionalCopSkillIdList     : number[] = [];
    const additionalScopSkillIdList    : number[] = [];

    for (const owned of ownedTalentArray) {
        const count = owned.getCount();
        if (count <= 0) {
            continue;
        }
        const cfg = gcData.getRogueLikeTalentCfg(owned.getTalentId());
        if (cfg == null) {
            continue;
        }

        coMaxBoardCountOffset       += cfg.getCoMaxBoardCountOffset() * count;
        coBoardCostPercentageOffset += cfg.getCoBoardCostPercentageOffset() * count;
        coZoneRadiusOffset          += cfg.getCoZoneRadiusOffset() * count;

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

        const passiveSkills = cfg.getAdditionalPassiveSkillIdList();
        const copSkills     = cfg.getAdditionalCopSkillIdList();
        const scopSkills    = cfg.getAdditionalScopSkillIdList();
        const maxSkills     = Players_Constants.AdditionalCoSkillIdList.MaxCount;
        for (let i = 0; i < count; ++i) {
            if ((passiveSkills.length > 0) && (additionalPassiveSkillIdList.length < maxSkills)) {
                additionalPassiveSkillIdList.push(...passiveSkills);
            }
            if ((copSkills.length > 0) && (additionalCopSkillIdList.length < maxSkills)) {
                additionalCopSkillIdList.push(...copSkills);
            }
            if ((scopSkills.length > 0) && (additionalScopSkillIdList.length < maxSkills)) {
                additionalScopSkillIdList.push(...scopSkills);
            }
        }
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

export function checkIsValidExtraLink(extraLink: string): boolean {
    return (extraLink !== "")
        && (extraLink === extraLink.trim())
        && (extraLink.length <= RogueLike_Constants.MaxExtraLinkLength)
        && (Urls_Utils.checkIsValidHttp(extraLink));
}

export function getDifficultyNameTextType(difficultyId: RogueLike_Constants.DifficultyId): Lang_TextType.TextType {
    switch (difficultyId) {
        case RogueLike_Constants.DifficultyId.Easy      : return Lang_TextType.TextType.RlwDifficultyEasy;
        case RogueLike_Constants.DifficultyId.Normal    : return Lang_TextType.TextType.RlwDifficultyNormal;
        case RogueLike_Constants.DifficultyId.Hard      : return Lang_TextType.TextType.RlwDifficultyHard;
        case RogueLike_Constants.DifficultyId.Nightmare : return Lang_TextType.TextType.RlwDifficultyNightmare;
        default                                         : throw Helpers_Misc.newError(`Invalid difficultyId: ${difficultyId}`);
    }
}

export function createDefaultRlwDifficultyRuleData(difficultyId: RogueLike_Constants.DifficultyId, templateWarRuleId: number): RlwDifficultyRuleData {
    return RlwDifficultyRuleData.fromJson({
        difficultyId                  : difficultyId,
        templateWarRuleId             : templateWarRuleId,
        standardTurns                 : 10,
        standardOperationsCount       : 50,
        scoreMultiplierPct            : 100,
        guaranteedScore               : 1000,
        postBattleSkipRewardGold      : RogueLike_Constants.DefaultPostBattleSkipRewardGold,
        rewardRarityWeightMultipliers : getDefaultRewardRarityWeightMultipliers(difficultyId),
        shopRarityWeightMultipliers   : getDefaultShopRarityWeightMultipliers(difficultyId),
        playerTalentArray             : [],
    });
}

export function getAvailableDifficultyIdArray(
    mapRawData: MapRawData | null | undefined,
): RogueLike_Constants.DifficultyId[] {
    const difficultyRuleArray = mapRawData?.getRogueLikeMapData()?.getDifficultyRuleArray() ?? [];
    const presentSet          = new Set<number>();
    for (const rule of difficultyRuleArray) {
        const diffId = rule.getDifficultyId() ?? 0;
        if (RogueLike_Constants.AllDifficultyIdArray.includes(diffId as RogueLike_Constants.DifficultyId)) {
            presentSet.add(diffId);
        }
    }

    return RogueLike_Constants.AllDifficultyIdArray.filter(diffId => presentSet.has(diffId));
}

export function resolveSelectedDifficultyId({
    availableDifficultyIdArray,
    preferredDifficultyId,
    fallbackDifficultyId,
}: {
    availableDifficultyIdArray : readonly RogueLike_Constants.DifficultyId[];
    preferredDifficultyId?     : number | null;
    fallbackDifficultyId?      : number | null;
}): RogueLike_Constants.DifficultyId | null {
    if (!availableDifficultyIdArray.length) {
        return null;
    }

    if ((preferredDifficultyId != null) &&
        (availableDifficultyIdArray.includes(preferredDifficultyId as RogueLike_Constants.DifficultyId))
    ) {
        return preferredDifficultyId as RogueLike_Constants.DifficultyId;
    }

    if ((fallbackDifficultyId != null) &&
        (availableDifficultyIdArray.includes(fallbackDifficultyId as RogueLike_Constants.DifficultyId))
    ) {
        return fallbackDifficultyId as RogueLike_Constants.DifficultyId;
    }

    if (availableDifficultyIdArray.includes(RogueLike_Constants.DifficultyId.Normal)) {
        return RogueLike_Constants.DifficultyId.Normal;
    }

    return availableDifficultyIdArray[0];
}

export function ensureAtLeastOneDifficultyRule(rogueLikeMapData: RogueLikeMapData, defaultTemplateWarRuleId: number): boolean {
    if (rogueLikeMapData.getDifficultyRuleArray().length > 0) {
        return false;
    }

    rogueLikeMapData.setDifficultyRuleArray([
        createDefaultRlwDifficultyRuleData(RogueLike_Constants.DifficultyId.Normal, defaultTemplateWarRuleId),
    ]);
    return true;
}

export function setDifficultyRuleEnabled({
    rogueLikeMapData,
    difficultyId,
    isEnabled,
    defaultTemplateWarRuleId,
    cachedRule,
}: {
    rogueLikeMapData         : RogueLikeMapData;
    difficultyId             : RogueLike_Constants.DifficultyId;
    isEnabled                : boolean;
    defaultTemplateWarRuleId : number;
    cachedRule?              : RlwDifficultyRuleData | null;
}): boolean {
    if (!RogueLike_Constants.AllDifficultyIdArray.includes(difficultyId)) {
        return false;
    }

    const existingRules = rogueLikeMapData.getDifficultyRuleArray();
    if (isEnabled) {
        if (existingRules.some(v => v.getDifficultyId() === difficultyId)) {
            return false;
        }

        const existingById = new Map<number, RlwDifficultyRuleData>();
        for (const rule of existingRules) {
            const id = rule.getDifficultyId() ?? 0;
            if ((RogueLike_Constants.AllDifficultyIdArray.includes(id as RogueLike_Constants.DifficultyId)) &&
                (!existingById.has(id))
            ) {
                existingById.set(id, rule);
            }
        }

        const newRule = cachedRule != null
            ? cachedRule.clone()
            : createDefaultRlwDifficultyRuleData(difficultyId, defaultTemplateWarRuleId);
        newRule.setDifficultyId(difficultyId);
        existingById.set(difficultyId, newRule);

        const ordered: RlwDifficultyRuleData[] = [];
        for (const id of RogueLike_Constants.AllDifficultyIdArray) {
            const rule = existingById.get(id);
            if (rule != null) {
                ordered.push(rule);
            }
        }
        rogueLikeMapData.setDifficultyRuleArray(ordered);
        return true;
    } else {
        const targetIndex = existingRules.findIndex(v => v.getDifficultyId() === difficultyId);
        if ((targetIndex < 0) || (existingRules.length <= 1)) {
            return false;
        }

        rogueLikeMapData.setDifficultyRuleArray(existingRules.filter((_, index) => index !== targetIndex));
        return true;
    }
}

export function parseRarityWeightMultipliers(rawText: string): number[] | null {
    const trimmed = rawText.trim();
    if (trimmed.length === 0) {
        return null;
    }

    const parts = trimmed.split(",").map(v => v.trim());
    if (parts.length !== RogueLike_Constants.AllRarityIdArray.length) {
        return null;
    }

    const values: number[] = [];
    for (const part of parts) {
        if (!/^\d+$/.test(part)) {
            return null;
        }
        const n = Number(part);
        if (!Number.isSafeInteger(n) || (n < 0) || (n > Numbers_Constants.MaxInt32)) {
            return null;
        }
        values.push(n);
    }
    return values;
}

export function parseOptionalIntegerInRange(
    rawText  : string,
    minValue : number,
    maxValue : number,
): { isValid: boolean; value: number | null } {
    const trimmed = rawText.trim();
    if (trimmed.length === 0) {
        return { isValid : true, value : null };
    }
    if (!/^\d+$/.test(trimmed)) {
        return { isValid : false, value : null };
    }
    const n = Number(trimmed);
    if (!Number.isSafeInteger(n) || (n < minValue) || (n > maxValue)) {
        return { isValid : false, value : null };
    }
    return { isValid : true, value : n };
}

export function getErrorCodeForRogueLikeMapData(
    mapRawData : MapRawData,
    gameConfig : GameConfigs_GameConfig.GameConfig,
): Utils_ClientErrorCode.ClientErrorCode {
    const rogueLikeMapData = mapRawData.getRogueLikeMapData();
    if (rogueLikeMapData == null) {
        return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_00;
    }

    if (rogueLikeMapData.getRlwCampaignId() <= 0) {
        return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_01;
    }
    if (rogueLikeMapData.getLevelId() <= 0) {
        return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_02;
    }
    if (rogueLikeMapData.getRevision() < 0) {
        return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_03;
    }

    const difficultyRuleArray = rogueLikeMapData.getDifficultyRuleArray();
    if ((difficultyRuleArray.length <= 0) ||
        (difficultyRuleArray.length > RogueLike_Constants.AllDifficultyIdArray.length)
    ) {
        return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_04;
    }

    const playersCountUnneutral    = mapRawData.getPlayersCountUnneutral();
    const templateWarRuleById      = new Map(mapRawData.getTemplateWarRuleArray().map(v => [v.getRuleId(), v] as const));
    const usedTemplateWarRuleIdSet = new Set<number>();
    const difficultyIdSet          = new Set<number>();
    for (const rule of difficultyRuleArray) {
        const difficultyId = rule.getDifficultyId();
        if ((!RogueLike_Constants.AllDifficultyIdArray.includes(difficultyId as RogueLike_Constants.DifficultyId)) ||
            (difficultyIdSet.has(difficultyId))
        ) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_05;
        }
        difficultyIdSet.add(difficultyId);

        const templateWarRuleId = rule.getTemplateWarRuleId();
        const templateWarRule   = templateWarRuleById.get(templateWarRuleId);
        if (templateWarRule == null) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_06;
        }
        if (usedTemplateWarRuleIdSet.has(templateWarRuleId)) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_07;
        }
        usedTemplateWarRuleIdSet.add(templateWarRuleId);

        if (rule.getStandardTurns() < 1) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_08;
        }
        if (rule.getStandardOperationsCount() < 0) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_09;
        }
        if (rule.getScoreMultiplierPct() < 0) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_10;
        }
        if (rule.getGuaranteedScore() < 0) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_11;
        }

        const rewardMultipliers = rule.getRewardRarityWeightMultipliers();
        if (rewardMultipliers.length !== RogueLike_Constants.AllRarityIdArray.length) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_12;
        }
        if (rewardMultipliers.some(v => v < 0)) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_13;
        }

        const shopMultipliers = rule.getShopRarityWeightMultipliers();
        if (shopMultipliers.length !== RogueLike_Constants.AllRarityIdArray.length) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_14;
        }
        if (shopMultipliers.some(v => v < 0)) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_15;
        }

        const drawCount = rule.getPostBattleTalentDrawCount();
        if ((drawCount != null) &&
            ((drawCount < RogueLike_Constants.MinPostBattleTalentDrawCount) ||
             (drawCount > RogueLike_Constants.MaxPostBattleTalentDrawCount))
        ) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_26;
        }

        const choiceCount = rule.getPostBattleTalentChoiceCount();
        if ((choiceCount != null) &&
            ((choiceCount < RogueLike_Constants.MinPostBattleTalentChoiceCount) ||
             (choiceCount > RogueLike_Constants.MaxPostBattleTalentChoiceCount))
        ) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_27;
        }

        if (rule.getPostBattleSkipRewardGold() < RogueLike_Constants.MinPostBattleSkipRewardGold) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_28;
        }

        const slotCount = rule.getShopTalentSlotCount();
        if ((slotCount != null) &&
            ((slotCount < RogueLike_Constants.MinShopTalentSlotCount) ||
             (slotCount > RogueLike_Constants.MaxShopTalentSlotCount))
        ) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_29;
        }

        const playerTalentError = getErrorCodeForDifficultyPlayerTalentArray({
            playerTalentArray     : rule.getPlayerTalentArray(),
            templateWarRule       : templateWarRule,
            playersCountUnneutral : playersCountUnneutral,
            gameConfig            : gameConfig,
        });
        if (playerTalentError !== Utils_ClientErrorCode.ClientErrorCode.NoError) {
            return playerTalentError;
        }
    }

    return Utils_ClientErrorCode.ClientErrorCode.NoError;
}

export function getErrorCodeForDifficultyPlayerTalentArray({
    playerTalentArray,
    templateWarRule,
    playersCountUnneutral,
    gameConfig,
}: {
    playerTalentArray     : readonly RlwDifficultyPlayerTalentData[];
    templateWarRule       : TemplateWarRule;
    playersCountUnneutral : number;
    gameConfig            : GameConfigs_GameConfig.GameConfig;
}): Utils_ClientErrorCode.ClientErrorCode {
    if (playerTalentArray.length <= 0) {
        return Utils_ClientErrorCode.ClientErrorCode.NoError;
    }

    const playerRuleList = templateWarRule.getWarRuleCommonData()?.getPlayerRuleList() ?? [];
    const seenPlayerIds  = new Set<number>();
    for (const entry of playerTalentArray) {
        const playerIndex = entry.getPlayerIndex();
        if ((playerIndex < Players_Constants.PlayerIndex.First) ||
            (playerIndex > playersCountUnneutral)               ||
            (seenPlayerIds.has(playerIndex))
        ) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_16;
        }
        seenPlayerIds.add(playerIndex);

        const playerRule = playerRuleList.find(v => v.getPlayerIndex() === playerIndex);
        const aiCoId     = playerRule?.getRlwAiCoId();
        if (aiCoId == null) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_17;
        }

        const coBasicCfg = gameConfig.getCoBasicCfg(aiCoId);
        if (coBasicCfg == null) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_22;
        }

        const ownedTalentArray = entry.getOwnedTalentArray();
        if (ownedTalentArray.length <= 0) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_18;
        }

        const seenTalentIds    = new Set<number>();
        const seenMutexGroupId = new Set<number>();
        let   passiveCount     = 0;
        let   copCount         = 0;
        let   scopCount        = 0;
        const coEnergyTypeId   = coBasicCfg.getCoEnergyTypeId();
        for (const owned of ownedTalentArray) {
            const talentId = owned.getTalentId();
            if ((talentId <= 0) || (seenTalentIds.has(talentId))) {
                return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_19;
            }
            seenTalentIds.add(talentId);

            const talentCfg = gameConfig.getRogueLikeTalentCfg(talentId);
            if (talentCfg == null) {
                return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_19;
            }

            if ((!talentCfg.getIsEnabled()) || (talentCfg.getBaseWeight() <= 0)) {
                return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_20;
            }

            const count         = owned.getCount();
            const maxStackCount = talentCfg.getMaxStackCount();
            if ((!Number.isInteger(count))                                      ||
                (count < 1)                                                     ||
                (count > RogueLike_Constants.MaxPresetTalentStackCount)         ||
                ((maxStackCount > 0) && (count > maxStackCount))
            ) {
                return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_21;
            }

            if (!checkIsCoCompatibleWithTalent(gameConfig, talentCfg, aiCoId, coEnergyTypeId)) {
                return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_22;
            }

            const mutexGroupId = talentCfg.getMutexGroupId();
            if (mutexGroupId !== 0) {
                if (seenMutexGroupId.has(mutexGroupId)) {
                    return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_23;
                }
                seenMutexGroupId.add(mutexGroupId);
            }

            passiveCount += talentCfg.getAdditionalPassiveSkillIdList().length * count;
            copCount     += talentCfg.getAdditionalCopSkillIdList().length * count;
            scopCount    += talentCfg.getAdditionalScopSkillIdList().length * count;
            if ((passiveCount > Players_Constants.AdditionalCoSkillIdList.MaxCount) ||
                (copCount     > Players_Constants.AdditionalCoSkillIdList.MaxCount) ||
                (scopCount    > Players_Constants.AdditionalCoSkillIdList.MaxCount)
            ) {
                return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_24;
            }
        }
    }

    return Utils_ClientErrorCode.ClientErrorCode.NoError;
}

export function getDifficultyPlayerOwnedTalentArray(
    difficultyRule : RlwDifficultyRuleData | null | undefined,
    playerIndex    : number,
    gameConfig?    : GameConfigs_GameConfig.GameConfig | null,
): OwnedTalentData[] {
    const entry = difficultyRule?.getPlayerTalentArray().find(v => v.getPlayerIndex() === playerIndex);
    if (entry == null) {
        return [];
    }

    const result: OwnedTalentData[] = [];
    for (const owned of entry.getOwnedTalentArray()) {
        const talentId = owned.getTalentId();
        const count    = owned.getCount();
        if ((talentId <= 0) || (count <= 0)) {
            continue;
        }
        if ((gameConfig != null) && (gameConfig.getRogueLikeTalentCfg(talentId) == null)) {
            continue;
        }
        result.push(owned.clone());
    }
    return result;
}

export function getDifficultyPlayerTalentCountSummary(
    difficultyRule: RlwDifficultyRuleData | null | undefined,
): { forcesCount: number; totalStacks: number } {
    if (difficultyRule == null) {
        return { forcesCount : 0, totalStacks : 0 };
    }

    let forcesCount = 0;
    let totalStacks = 0;
    for (const entry of difficultyRule.getPlayerTalentArray()) {
        const stacks = getTotalOwnedTalentCount(entry.getOwnedTalentArray());
        if (stacks > 0) {
            ++forcesCount;
            totalStacks += stacks;
        }
    }
    return { forcesCount, totalStacks };
}

export function setDifficultyPlayerTalentCount({
    difficultyRule,
    playerIndex,
    talentId,
    count,
}: {
    difficultyRule : RlwDifficultyRuleData;
    playerIndex    : number;
    talentId       : number;
    count          : number;
}): boolean {
    const normalizedCount = Math.max(0, Math.floor(count));
    const entries         = difficultyRule.getPlayerTalentArray().map(v => v.clone());
    const entryIndex      = entries.findIndex(v => v.getPlayerIndex() === playerIndex);

    if (normalizedCount <= 0) {
        if (entryIndex < 0) {
            return false;
        }
        const entry       = entries[entryIndex];
        const nextTalents = entry.getOwnedTalentArray().filter(v => v.getTalentId() !== talentId);
        if (nextTalents.length === entry.getOwnedTalentArray().length) {
            return false;
        }
        if (nextTalents.length > 0) {
            entry.setOwnedTalentArray(nextTalents);
        } else {
            entries.splice(entryIndex, 1);
        }
        difficultyRule.setPlayerTalentArray(entries);
        return true;
    }

    let entry: RlwDifficultyPlayerTalentData;
    if (entryIndex >= 0) {
        entry = entries[entryIndex];
    } else {
        entry = RlwDifficultyPlayerTalentData.fromJson({
            playerIndex      : playerIndex,
            ownedTalentArray : [],
        });
        entries.push(entry);
        entries.sort((a, b) => a.getPlayerIndex() - b.getPlayerIndex());
    }

    const ownedArray = entry.getOwnedTalentArray();
    const existing   = ownedArray.find(v => v.getTalentId() === talentId);
    if (existing != null) {
        if (existing.getCount() === normalizedCount) {
            return false;
        }
        existing.setCount(normalizedCount);
    } else {
        ownedArray.push(OwnedTalentData.fromJson({
            talentId : talentId,
            count    : normalizedCount,
        }));
        ownedArray.sort((a, b) => a.getTalentId() - b.getTalentId());
    }

    difficultyRule.setPlayerTalentArray(entries);
    return true;
}

export function clearDifficultyPlayerTalents(difficultyRule: RlwDifficultyRuleData, playerIndex: number): boolean {
    const entries = difficultyRule.getPlayerTalentArray();
    const next    = entries.filter(v => v.getPlayerIndex() !== playerIndex);
    if (next.length === entries.length) {
        return false;
    }
    difficultyRule.setPlayerTalentArray(next);
    return true;
}

export function pruneInvalidDifficultyPlayerTalents({
    difficultyRule,
    templateWarRule,
    playersCountUnneutral,
    gameConfig,
}: {
    difficultyRule        : RlwDifficultyRuleData;
    templateWarRule       : TemplateWarRule | null | undefined;
    playersCountUnneutral : number;
    gameConfig            : GameConfigs_GameConfig.GameConfig;
}): boolean {
    const rawEntries = difficultyRule.getPlayerTalentArray();
    if (rawEntries.length <= 0) {
        return false;
    }

    const playerRuleList  = templateWarRule?.getWarRuleCommonData()?.getPlayerRuleList() ?? [];
    const seenPlayerIds   = new Set<number>();
    const prunedEntries   : RlwDifficultyPlayerTalentData[] = [];

    for (const entry of rawEntries) {
        const playerIndex = entry.getPlayerIndex();
        if ((playerIndex < Players_Constants.PlayerIndex.First) ||
            (playerIndex > playersCountUnneutral)               ||
            (seenPlayerIds.has(playerIndex))
        ) {
            continue;
        }
        seenPlayerIds.add(playerIndex);

        const aiCoId     = playerRuleList.find(v => v.getPlayerIndex() === playerIndex)?.getRlwAiCoId();
        const coBasicCfg = aiCoId != null ? gameConfig.getCoBasicCfg(aiCoId) : null;
        if ((aiCoId == null) || (coBasicCfg == null)) {
            continue;
        }

        const coEnergyTypeId   = coBasicCfg.getCoEnergyTypeId();
        const seenTalentIds    = new Set<number>();
        const seenMutexGroupId = new Set<number>();
        let   passiveCount     = 0;
        let   copCount         = 0;
        let   scopCount        = 0;
        const validTalents     : OwnedTalentData[] = [];

        for (const owned of entry.getOwnedTalentArray()) {
            const talentId = owned.getTalentId();
            if ((talentId <= 0) || (seenTalentIds.has(talentId))) {
                continue;
            }
            seenTalentIds.add(talentId);

            const cfg = gameConfig.getRogueLikeTalentCfg(talentId);
            if ((cfg == null) || (!cfg.getIsEnabled()) || ((!cfg.getIsUnitAlt()) && (cfg.getBaseWeight() <= 0))) {
                continue;
            }
            if (!checkIsCoCompatibleWithTalent(gameConfig, cfg, aiCoId, coEnergyTypeId)) {
                continue;
            }

            const mutexGroupId = cfg.getMutexGroupId();
            if ((mutexGroupId !== 0) && (seenMutexGroupId.has(mutexGroupId))) {
                continue;
            }

            const maxStack     = cfg.getMaxStackCount() > 0
                ? Math.min(cfg.getMaxStackCount(), RogueLike_Constants.MaxPresetTalentStackCount)
                : RogueLike_Constants.MaxPresetTalentStackCount;
            const clampedCount = Math.min(Math.floor(owned.getCount()), maxStack);
            if (clampedCount < 1) {
                continue;
            }

            const addPassive = cfg.getAdditionalPassiveSkillIdList().length;
            const addCop     = cfg.getAdditionalCopSkillIdList().length;
            const addScop    = cfg.getAdditionalScopSkillIdList().length;
            const maxSkills  = Players_Constants.AdditionalCoSkillIdList.MaxCount;
            let   finalCount = clampedCount;
            if (addPassive > 0) {
                finalCount = Math.min(finalCount, Math.floor((maxSkills - passiveCount) / addPassive));
            }
            if (addCop > 0) {
                finalCount = Math.min(finalCount, Math.floor((maxSkills - copCount) / addCop));
            }
            if (addScop > 0) {
                finalCount = Math.min(finalCount, Math.floor((maxSkills - scopCount) / addScop));
            }
            if (finalCount < 1) {
                continue;
            }

            if (mutexGroupId !== 0) {
                seenMutexGroupId.add(mutexGroupId);
            }
            passiveCount += addPassive * finalCount;
            copCount     += addCop * finalCount;
            scopCount    += addScop * finalCount;
            validTalents.push(OwnedTalentData.fromJson({
                talentId : talentId,
                count    : finalCount,
            }));
        }

        if (validTalents.length > 0) {
            validTalents.sort((a, b) => a.getTalentId() - b.getTalentId());
            prunedEntries.push(RlwDifficultyPlayerTalentData.fromJson({
                playerIndex      : playerIndex,
                ownedTalentArray : validTalents.map(v => v.toJson()),
            }));
        }
    }

    prunedEntries.sort((a, b) => a.getPlayerIndex() - b.getPlayerIndex());
    const prevJson = JSON.stringify(rawEntries.map(v => v.toJson()));
    const nextJson = JSON.stringify(prunedEntries.map(v => v.toJson()));
    if (prevJson === nextJson) {
        return false;
    }

    difficultyRule.setPlayerTalentArray(prunedEntries);
    return true;
}

export function applyRlwDifficultyPlayerTalentsToSerialPlayers({
    players,
    rogueLikeMapData,
    templateWarRule,
    gameConfig,
}: {
    players          : readonly SerialPlayer[];
    rogueLikeMapData : RogueLikeMapData | null | undefined;
    templateWarRule  : TemplateWarRule | null | undefined;
    gameConfig       : GameConfigs_GameConfig.GameConfig;
}): void {
    if (rogueLikeMapData == null) {
        return;
    }

    for (const player of players) {
        player.setOwnedTalentArray([]);
        player.setPlayerAttributeBonus(null);
    }

    if (templateWarRule == null) {
        return;
    }

    const difficultyRule = rogueLikeMapData.getDifficultyRuleArray()
        .find(v => v.getTemplateWarRuleId() === templateWarRule.getRuleId());
    if (difficultyRule == null) {
        return;
    }

    const playerRuleList = templateWarRule.getWarRuleCommonData()?.getPlayerRuleList() ?? [];
    for (const player of players) {
        const playerIndex = player.getPlayerIndex();
        if (playerIndex < Players_Constants.PlayerIndex.First) {
            continue;
        }
        const playerRule = playerRuleList.find(v => v.getPlayerIndex() === playerIndex);
        if (playerRule?.getRlwAiCoId() == null) {
            continue;
        }

        const aiTalents = getDifficultyPlayerOwnedTalentArray(difficultyRule, playerIndex, gameConfig);
        if (aiTalents.length > 0) {
            player.setOwnedTalentArray(aiTalents);
            player.setPlayerAttributeBonus(buildPlayerAttributeBonusFromTalents(gameConfig, aiTalents));
        }
    }
}

export function getNeededLevelIdsForTimestampSync(
    infoArray               : readonly { levelId: number; timestamp: number }[],
    existingModifiedTimeMap : ReadonlyMap<number, number>,
): number[] {
    const neededLevelIds: number[] = [];
    for (const info of infoArray) {
        if ((!existingModifiedTimeMap.has(info.levelId)) ||
            (existingModifiedTimeMap.get(info.levelId) !== info.timestamp)
        ) {
            neededLevelIds.push(info.levelId);
        }
    }
    return neededLevelIds;
}

export function getRarityNameTextType(rarity: RogueLike_Constants.RarityId): Lang_TextType.TextType {
    switch (rarity) {
        case RogueLike_Constants.RarityId.Common    : return Lang_TextType.TextType.RlwRarityCommon;
        case RogueLike_Constants.RarityId.Rare      : return Lang_TextType.TextType.RlwRarityRare;
        case RogueLike_Constants.RarityId.Legendary : return Lang_TextType.TextType.RlwRarityLegendary;
        default                                     : throw Helpers_Misc.newError(`Invalid rarity: ${rarity}`);
    }
}

export function getRarityColor(rarity: RogueLike_Constants.RarityId): number {
    switch (rarity) {
        case RogueLike_Constants.RarityId.Common    : return 0xFFFFFF;
        case RogueLike_Constants.RarityId.Rare      : return 0x4FC3F7;
        case RogueLike_Constants.RarityId.Legendary : return 0xFFD54F;
        default                                     : return 0xFFFFFF;
    }
}

export function checkIsCoCompatibleWithTalent(
    gameConfig           : GameConfigs_GameConfig.GameConfig,
    talentCfg            : RogueLikeTalentCfg,
    coId                 : number,
    lockedCoEnergyTypeId : number,
): boolean {
    const energyTypeId = talentCfg.getCoEnergyTypeId();
    if ((energyTypeId !== 0) && (energyTypeId !== lockedCoEnergyTypeId)) {
        return false;
    }

    const conMinCoZoneRadius = talentCfg.getConMinCoZoneRadius();
    const conMaxCoZoneRadius = talentCfg.getConMaxCoZoneRadius();
    if ((conMinCoZoneRadius != null) || (conMaxCoZoneRadius != null)) {
        const coCfg = gameConfig.getCoBasicCfg(coId);
        if ((lockedCoEnergyTypeId !== Cos_Constants.EnergyTypeId.Dor) ||
            (coCfg == null) ||
            (coCfg.getCoEnergyTypeId() !== Cos_Constants.EnergyTypeId.Dor)
        ) {
            return false;
        }

        const zoneRadius = coCfg.getZoneRadius();
        if (((conMinCoZoneRadius != null) && (zoneRadius < conMinCoZoneRadius)) ||
            ((conMaxCoZoneRadius != null) && (zoneRadius > conMaxCoZoneRadius))
        ) {
            return false;
        }
    }

    return true;
}

export function getTalentName(gameConfig: GameConfigs_GameConfig.GameConfig, talentCfg: RogueLikeTalentCfg): string {
    return gameConfig.getTextArray(talentCfg.getNameTextId(), Lang_Utils.getCurrentLanguageType())?.[0]
        ?? `#${talentCfg.getTalentId()}`;
}

export function getTalentDesc(gameConfig: GameConfigs_GameConfig.GameConfig, talentCfg: RogueLikeTalentCfg): string {
    return gameConfig.getTextArray(talentCfg.getDescTextId(), Lang_Utils.getCurrentLanguageType())?.[0]
        ?? ``;
}

export function getEnabledRogueLikeTalentCfgArray(
    gameConfig : GameConfigs_GameConfig.GameConfig,
    rarity?    : RogueLike_Constants.RarityId | null,
    coId?      : number | null,
): RogueLikeTalentCfg[] {
    const coEnergyTypeId = coId != null ? gameConfig.getCoEnergyType(coId) : null;
    if ((coId != null) && (coEnergyTypeId == null)) {
        return [];
    }

    const result: RogueLikeTalentCfg[] = [];
    for (const cfg of gameConfig.getAllRogueLikeTalentCfgArray()) {
        if (!cfg.getIsEnabled()) {
            continue;
        }
        if ((rarity != null) && (cfg.getRarity() !== rarity)) {
            continue;
        }
        if ((coId != null) && (coEnergyTypeId != null) && (!checkIsCoCompatibleWithTalent(gameConfig, cfg, coId, coEnergyTypeId))) {
            continue;
        }
        result.push(cfg);
    }

    result.sort((a, b) => (a.getRarity() - b.getRarity()) || (a.getTalentId() - b.getTalentId()));
    return result;
}

export function getShopUnitAltTalentCfgArray(
    gameConfig           : GameConfigs_GameConfig.GameConfig,
    coId                 : number,
    lockedCoEnergyTypeId : number,
): RogueLikeTalentCfg[] {
    const result: RogueLikeTalentCfg[] = [];
    for (const cfg of gameConfig.getAllRogueLikeTalentCfgArray()) {
        if ((!cfg.getIsEnabled()) || (!cfg.getIsUnitAlt())) {
            continue;
        }
        if (!checkIsCoCompatibleWithTalent(gameConfig, cfg, coId, lockedCoEnergyTypeId)) {
            continue;
        }
        result.push(cfg);
    }

    result.sort((a, b) => (a.getRarity() - b.getRarity()) || (a.getTalentId() - b.getTalentId()));
    return result;
}

export function createDefaultSkinIdArray(
    playersCountUnneutral : number,
    preferredSkinIdArray? : readonly number[] | null,
): number[] {
    const count = Math.max(0, Math.floor(playersCountUnneutral));
    if (count === 0) {
        return [];
    }

    const minSkin = ForceSkins_Constants.SkinId.First;
    const maxSkin = ForceSkins_Constants.SkinId.Last;
    if ((preferredSkinIdArray != null) && (preferredSkinIdArray.length === count)) {
        const seen = new Set<number>();
        let allValid = true;
        for (const skinId of preferredSkinIdArray) {
            if ((!Number.isInteger(skinId)) || (skinId < minSkin) || (skinId > maxSkin) || (seen.has(skinId))) {
                allValid = false;
                break;
            }
            seen.add(skinId);
        }
        if (allValid) {
            return preferredSkinIdArray.concat();
        }
    }

    const result: number[] = [];
    for (let i = 0; i < count; ++i) {
        result.push(((minSkin - 1 + i) % maxSkin) + 1);
    }
    return result;
}

export function tickDistinctSkinId(skinIdArray: readonly number[], playerIndex: number): number[] {
    const result = skinIdArray.concat();
    const idx    = playerIndex - 1;
    if ((idx < 0) || (idx >= result.length)) {
        return result;
    }

    const maxSkin    = ForceSkins_Constants.SkinId.Last;
    const oldSkinId  = result[idx];
    const newSkinId  = (oldSkinId % maxSkin) + 1;
    const otherIndex = result.indexOf(newSkinId);
    if ((otherIndex >= 0) && (otherIndex !== idx)) {
        result[otherIndex] = oldSkinId;
    }
    result[idx] = newSkinId;
    return result;
}

const _MAX_LT_ONE = 1 - Math.pow(2, -53);

export function filterEligibleTalents({
    gcData,
    coId,
    lockedCoEnergyTypeId,
    ownedTalentArray,
    currentPassiveSkillCount,
    currentCopSkillCount,
    currentScopSkillCount,
}: {
    gcData                   : GameConfigs_GameConfig.GameConfig;
    coId                     : number;
    lockedCoEnergyTypeId     : number;
    ownedTalentArray         : readonly OwnedTalentData[];
    currentPassiveSkillCount : number;
    currentCopSkillCount     : number;
    currentScopSkillCount    : number;
}): RogueLikeTalentCfg[] {
    const ownedCountByTalentId     = new Map<number, number>();
    const ownedMutexGroupToTalents = new Map<number, Set<number>>();
    for (const owned of ownedTalentArray) {
        const count = owned.getCount();
        if (count <= 0) {
            continue;
        }
        const talentId = owned.getTalentId();
        const ownedCfg = gcData.getRogueLikeTalentCfg(talentId);
        if (ownedCfg == null) {
            continue;
        }

        ownedCountByTalentId.set(talentId, (ownedCountByTalentId.get(talentId) ?? 0) + count);

        const mutexGroupId = ownedCfg.getMutexGroupId();
        if (mutexGroupId !== 0) {
            let talentSet = ownedMutexGroupToTalents.get(mutexGroupId);
            if (talentSet == null) {
                talentSet = new Set<number>();
                ownedMutexGroupToTalents.set(mutexGroupId, talentSet);
            }
            talentSet.add(talentId);
        }
    }

    const result: RogueLikeTalentCfg[] = [];
    for (const t of gcData.getAllRogueLikeTalentCfgArray()) {
        if ((!t.getIsEnabled()) || (t.getIsUnitAlt()) || (t.getBaseWeight() <= 0)) {
            continue;
        }

        if (!checkIsCoCompatibleWithTalent(gcData, t, coId, lockedCoEnergyTypeId)) {
            continue;
        }

        const talentId     = t.getTalentId();
        const mutexGroupId = t.getMutexGroupId();
        if (mutexGroupId !== 0) {
            const blockingTalentIds = ownedMutexGroupToTalents.get(mutexGroupId);
            if (blockingTalentIds != null) {
                let hasBlockingOther = false;
                for (const id of blockingTalentIds) {
                    if (id !== talentId) {
                        hasBlockingOther = true;
                        break;
                    }
                }
                if (hasBlockingOther) {
                    continue;
                }
            }
        }

        const maxStackCount = t.getMaxStackCount();
        if ((maxStackCount > 0) && ((ownedCountByTalentId.get(talentId) ?? 0) >= maxStackCount)) {
            continue;
        }

        if (checkWouldExceedAdditionalCoSkillLimitByCounts(
            currentPassiveSkillCount,
            currentCopSkillCount,
            currentScopSkillCount,
            t,
        )) {
            continue;
        }

        result.push(t);
    }

    result.sort((a, b) => a.getTalentId() - b.getTalentId());
    return result;
}

export function getTalentEffectiveWeight(talent: RogueLikeTalentCfg, rarityTable: readonly number[]): number {
    const idx = talent.getRarity() - RogueLike_Constants.RarityId.Common;
    if ((idx < 0) || (idx >= rarityTable.length) || (talent.getBaseWeight() <= 0) || (rarityTable[idx] <= 0)) {
        return 0;
    }
    return talent.getBaseWeight() * rarityTable[idx];
}

export function sampleTalents({
    eligiblePool,
    rarityTable,
    targetCount,
    nextRandomDouble,
}: {
    eligiblePool     : readonly RogueLikeTalentCfg[];
    rarityTable      : readonly number[];
    targetCount      : number;
    nextRandomDouble : () => number;
}): RogueLikeTalentCfg[] {
    if (targetCount <= 0) {
        return [];
    }

    const result              : RogueLikeTalentCfg[] = [];
    const pickedTalentIds     = new Set<number>();
    const pickedMutexGroupIds = new Set<number>();
    let candidates: Array<{ cfg: RogueLikeTalentCfg; weight: number }> = [];
    for (const cfg of eligiblePool) {
        const weight = getTalentEffectiveWeight(cfg, rarityTable);
        if (weight > 0) {
            candidates.push({ cfg, weight });
        }
    }

    while ((result.length < targetCount) && (candidates.length > 0)) {
        let totalWeight = 0;
        for (const item of candidates) {
            totalWeight += item.weight;
        }
        if (totalWeight <= 0) {
            break;
        }

        let r = nextRandomDouble();
        if (Number.isNaN(r) || (r < 0.0)) {
            r = 0.0;
        } else if (r >= 1.0) {
            r = _MAX_LT_ONE;
        }

        let roll = Math.floor(r * totalWeight);
        if (roll >= totalWeight) {
            roll = totalWeight - 1;
        } else if (roll < 0) {
            roll = 0;
        }

        let picked: RogueLikeTalentCfg | null = null;
        let acc = 0;
        for (const item of candidates) {
            acc += item.weight;
            if (acc > roll) {
                picked = item.cfg;
                break;
            }
        }
        if (picked == null) {
            picked = candidates[candidates.length - 1].cfg;
        }

        result.push(picked);

        const pickedTalentId     = picked.getTalentId();
        const pickedMutexGroupId = picked.getMutexGroupId();
        pickedTalentIds.add(pickedTalentId);
        if (pickedMutexGroupId !== 0) {
            pickedMutexGroupIds.add(pickedMutexGroupId);
        }

        candidates = candidates.filter(c =>
            (c.cfg.getTalentId() !== pickedTalentId) &&
            ((pickedMutexGroupId === 0) || (c.cfg.getMutexGroupId() !== pickedMutexGroupId)),
        );
    }

    return result;
}

export function checkHasEligibleTalentForInBattleDraw(
    gcData      : GameConfigs_GameConfig.GameConfig,
    player      : Players_Player.Player,
    rarityTable : readonly number[],
): boolean {
    const eligiblePool = filterEligibleTalents({
        gcData,
        coId                     : player.getCoId(),
        lockedCoEnergyTypeId     : player.getCoEnergyType(),
        ownedTalentArray         : player.getOwnedTalentArray(),
        currentPassiveSkillCount : player.getAdditionalPassiveSkillIdList().length,
        currentCopSkillCount     : player.getAdditionalCopSkillIdList().length,
        currentScopSkillCount    : player.getAdditionalScopSkillIdList().length,
    });
    return eligiblePool.some(t => getTalentEffectiveWeight(t, rarityTable) > 0);
}

export function sampleInBattleTalentOffers({
    gcData,
    player,
    choiceCount,
    rarityTable,
    randomNumberManager,
}: {
    gcData              : GameConfigs_GameConfig.GameConfig;
    player              : Players_Player.Player;
    choiceCount         : number;
    rarityTable         : readonly number[];
    randomNumberManager : RandomNumbers_Manager.Manager;
}): number[] {
    let r = randomNumberManager.getAndTickNextNumber();
    if (Number.isNaN(r) || (r < 0.0)) {
        r = 0.0;
    } else if (r >= 1.0) {
        r = _MAX_LT_ONE;
    }

    const seedInt = Math.floor(r * 0x100000000);
    const subRng  = new RandomNumbers_SeedRandom.Generator(String(seedInt));
    const eligiblePool = filterEligibleTalents({
        gcData,
        coId                     : player.getCoId(),
        lockedCoEnergyTypeId     : player.getCoEnergyType(),
        ownedTalentArray         : player.getOwnedTalentArray(),
        currentPassiveSkillCount : player.getAdditionalPassiveSkillIdList().length,
        currentCopSkillCount     : player.getAdditionalCopSkillIdList().length,
        currentScopSkillCount    : player.getAdditionalScopSkillIdList().length,
    });
    return sampleTalents({
        eligiblePool,
        rarityTable,
        targetCount      : choiceCount,
        nextRandomDouble : () => subRng.getNext(),
    }).map(t => t.getTalentId());
}

export function getMaxEditableTalentStackCount(cfg: RogueLikeTalentCfg): number {
    const cfgMax = cfg.getMaxStackCount();
    return cfgMax > 0
        ? Math.min(cfgMax, RogueLike_Constants.MaxPresetTalentStackCount)
        : RogueLike_Constants.MaxPresetTalentStackCount;
}

export function checkWouldExceedAdditionalCoSkillLimitAfterSet(
    gameConfig   : GameConfigs_GameConfig.GameConfig,
    currentOwned : readonly OwnedTalentData[],
    targetCfg    : RogueLikeTalentCfg,
    targetCount  : number,
): boolean {
    const targetId = targetCfg.getTalentId();
    let passive    = targetCfg.getAdditionalPassiveSkillIdList().length * targetCount;
    let cop        = targetCfg.getAdditionalCopSkillIdList().length * targetCount;
    let scop       = targetCfg.getAdditionalScopSkillIdList().length * targetCount;
    for (const owned of currentOwned) {
        if ((owned.getTalentId() === targetId) || (owned.getCount() <= 0)) {
            continue;
        }
        const cfg = gameConfig.getRogueLikeTalentCfg(owned.getTalentId());
        if (cfg == null) {
            continue;
        }
        passive += cfg.getAdditionalPassiveSkillIdList().length * owned.getCount();
        cop     += cfg.getAdditionalCopSkillIdList().length * owned.getCount();
        scop    += cfg.getAdditionalScopSkillIdList().length * owned.getCount();
    }
    const maxSkills = Players_Constants.AdditionalCoSkillIdList.MaxCount;
    return (passive > maxSkills) || (cop > maxSkills) || (scop > maxSkills);
}

export function setOwnedTalentCount(
    ownedTalentArray : readonly OwnedTalentData[],
    talentId         : number,
    count            : number,
): OwnedTalentData[] | null {
    const normalizedCount = Math.max(0, Math.floor(count));
    const nextTalents     = ownedTalentArray
        .filter(v => (v.getTalentId() > 0) && (v.getCount() > 0))
        .map(v => v.clone());

    if (normalizedCount <= 0) {
        const filtered = nextTalents.filter(v => v.getTalentId() !== talentId);
        if (filtered.length === nextTalents.length) {
            return null;
        }
        return filtered;
    }

    const existing = nextTalents.find(v => v.getTalentId() === talentId);
    if (existing != null) {
        if (existing.getCount() === normalizedCount) {
            return null;
        }
        existing.setCount(normalizedCount);
    } else {
        nextTalents.push(OwnedTalentData.fromJson({
            talentId : talentId,
            count    : normalizedCount,
        }));
        nextTalents.sort((a, b) => a.getTalentId() - b.getTalentId());
    }

    return nextTalents;
}

export function getErrorCodeForPlayerOwnedTalentArray({
    ownedTalentArray,
    coId,
    gameConfig,
}: {
    ownedTalentArray : readonly OwnedTalentData[];
    coId             : number;
    gameConfig       : GameConfigs_GameConfig.GameConfig;
}): Utils_ClientErrorCode.ClientErrorCode {
    if (ownedTalentArray.length <= 0) {
        return Utils_ClientErrorCode.ClientErrorCode.NoError;
    }

    const coBasicCfg = gameConfig.getCoBasicCfg(coId);
    if (coBasicCfg == null) {
        return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_22;
    }

    const seenTalentIds    = new Set<number>();
    const seenMutexGroupId = new Set<number>();
    let   passiveCount     = 0;
    let   copCount         = 0;
    let   scopCount        = 0;
    const coEnergyTypeId   = coBasicCfg.getCoEnergyTypeId();
    for (const owned of ownedTalentArray) {
        const talentId = owned.getTalentId();
        if ((talentId <= 0) || (seenTalentIds.has(talentId))) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_19;
        }
        seenTalentIds.add(talentId);

        const talentCfg = gameConfig.getRogueLikeTalentCfg(talentId);
        if (talentCfg == null) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_19;
        }

        if ((!talentCfg.getIsEnabled()) || ((!talentCfg.getIsUnitAlt()) && (talentCfg.getBaseWeight() <= 0))) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_20;
        }

        const count         = owned.getCount();
        const maxStackCount = talentCfg.getMaxStackCount();
        if ((!Number.isInteger(count))                                  ||
            (count < 1)                                                 ||
            (count > RogueLike_Constants.MaxPresetTalentStackCount)     ||
            ((maxStackCount > 0) && (count > maxStackCount))
        ) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_21;
        }

        if (!checkIsCoCompatibleWithTalent(gameConfig, talentCfg, coId, coEnergyTypeId)) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_22;
        }

        const mutexGroupId = talentCfg.getMutexGroupId();
        if (mutexGroupId !== 0) {
            if (seenMutexGroupId.has(mutexGroupId)) {
                return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_23;
            }
            seenMutexGroupId.add(mutexGroupId);
        }

        passiveCount += talentCfg.getAdditionalPassiveSkillIdList().length * count;
        copCount     += talentCfg.getAdditionalCopSkillIdList().length * count;
        scopCount    += talentCfg.getAdditionalScopSkillIdList().length * count;
        if ((passiveCount > Players_Constants.AdditionalCoSkillIdList.MaxCount) ||
            (copCount     > Players_Constants.AdditionalCoSkillIdList.MaxCount) ||
            (scopCount    > Players_Constants.AdditionalCoSkillIdList.MaxCount)
        ) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_24;
        }
    }

    return Utils_ClientErrorCode.ClientErrorCode.NoError;
}

export function pruneInvalidOwnedTalentArray({
    ownedTalentArray,
    coId,
    gameConfig,
}: {
    ownedTalentArray : readonly OwnedTalentData[];
    coId             : number;
    gameConfig       : GameConfigs_GameConfig.GameConfig;
}): { changed: boolean; prunedTalents: OwnedTalentData[] } {
    if (ownedTalentArray.length <= 0) {
        return { changed : false, prunedTalents : [] };
    }

    const coBasicCfg = gameConfig.getCoBasicCfg(coId);
    if (coBasicCfg == null) {
        return { changed : true, prunedTalents : [] };
    }

    const coEnergyTypeId   = coBasicCfg.getCoEnergyTypeId();
    const seenTalentIds    = new Set<number>();
    const seenMutexGroupId = new Set<number>();
    let   passiveCount     = 0;
    let   copCount         = 0;
    let   scopCount        = 0;
    const validTalents     : OwnedTalentData[] = [];

    for (const owned of ownedTalentArray) {
        const talentId = owned.getTalentId();
        if ((talentId <= 0) || (seenTalentIds.has(talentId))) {
            continue;
        }
        seenTalentIds.add(talentId);

        const cfg = gameConfig.getRogueLikeTalentCfg(talentId);
        if ((cfg == null) || (!cfg.getIsEnabled()) || (cfg.getBaseWeight() <= 0)) {
            continue;
        }
        if (!checkIsCoCompatibleWithTalent(gameConfig, cfg, coId, coEnergyTypeId)) {
            continue;
        }

        const mutexGroupId = cfg.getMutexGroupId();
        if ((mutexGroupId !== 0) && (seenMutexGroupId.has(mutexGroupId))) {
            continue;
        }

        const maxStack     = getMaxEditableTalentStackCount(cfg);
        const clampedCount = Math.min(Math.floor(owned.getCount()), maxStack);
        if (clampedCount < 1) {
            continue;
        }

        const addPassive = cfg.getAdditionalPassiveSkillIdList().length;
        const addCop     = cfg.getAdditionalCopSkillIdList().length;
        const addScop    = cfg.getAdditionalScopSkillIdList().length;
        const maxSkills  = Players_Constants.AdditionalCoSkillIdList.MaxCount;
        let   finalCount = clampedCount;
        if (addPassive > 0) {
            finalCount = Math.min(finalCount, Math.floor((maxSkills - passiveCount) / addPassive));
        }
        if (addCop > 0) {
            finalCount = Math.min(finalCount, Math.floor((maxSkills - copCount) / addCop));
        }
        if (addScop > 0) {
            finalCount = Math.min(finalCount, Math.floor((maxSkills - scopCount) / addScop));
        }
        if (finalCount < 1) {
            continue;
        }

        if (mutexGroupId !== 0) {
            seenMutexGroupId.add(mutexGroupId);
        }
        passiveCount += addPassive * finalCount;
        copCount     += addCop * finalCount;
        scopCount    += addScop * finalCount;
        validTalents.push(OwnedTalentData.fromJson({
            talentId : talentId,
            count    : finalCount,
        }));
    }

    validTalents.sort((a, b) => a.getTalentId() - b.getTalentId());
    const prevJson = JSON.stringify(ownedTalentArray.map(v => v.toJson()));
    const nextJson = JSON.stringify(validTalents.map(v => v.toJson()));
    return {
        changed       : prevJson !== nextJson,
        prunedTalents : validTalents,
    };
}

export interface RlwActiveStage {
    stageIndex   : number;
    levelIdArray : number[];
}

export function checkIsValidStageIndex(stageIndex: number): boolean {
    return Number.isInteger(stageIndex)
        && (stageIndex >= RogueLike_Constants.MinStageIndex)
        && (stageIndex <= RogueLike_Constants.MaxStageIndex);
}

export function getLevelStageIndex(
    campaignInfo : RlwCampaignInfo | null | undefined,
    levelId      : number,
): number {
    if ((campaignInfo == null) || (levelId <= 0)) {
        return 0;
    }

    const stageList = campaignInfo.getLevelStageArray?.() ?? [];
    for (const item of stageList) {
        const stageIndex = item.getStageIndex() ?? 0;
        if ((item.getLevelId() === levelId) && (stageIndex >= RogueLike_Constants.MinStageIndex)) {
            return stageIndex;
        }
    }

    const allLevelIds = campaignInfo.getAllLevelIdArray?.() ?? [];
    const indexInAll  = allLevelIds.indexOf(levelId);
    if (indexInAll >= 0) {
        return indexInAll + 1;
    }

    const enabledLevelIds = campaignInfo.getEnabledLevelIdArray?.() ?? [];
    const indexInEnabled  = enabledLevelIds.indexOf(levelId);
    return indexInEnabled >= 0 ? indexInEnabled + 1 : 0;
}

export function getMaxStageIndex(campaignInfo: RlwCampaignInfo | null | undefined): number {
    if (campaignInfo == null) {
        return 0;
    }

    const allLevelIds = campaignInfo.getAllLevelIdArray?.() ?? [];
    let maxStage = 0;
    for (const levelId of allLevelIds) {
        maxStage = Math.max(maxStage, getLevelStageIndex(campaignInfo, levelId));
    }
    return maxStage;
}

export function getSortedAllLevelIdArray(campaignInfo: RlwCampaignInfo | null | undefined): number[] {
    const allLevelIds = (campaignInfo?.getAllLevelIdArray?.() ?? []).concat();
    return allLevelIds.sort((a, b) => {
        const stageDiff = getLevelStageIndex(campaignInfo, a) - getLevelStageIndex(campaignInfo, b);
        return stageDiff !== 0 ? stageDiff : a - b;
    });
}

export function getActiveStages(campaignInfo: RlwCampaignInfo | null | undefined): RlwActiveStage[] {
    if (campaignInfo == null) {
        return [];
    }

    const enabledIds = campaignInfo.getEnabledLevelIdArray?.() ?? [];
    if (enabledIds.length <= 0) {
        return [];
    }

    const allIds      = campaignInfo.getAllLevelIdArray?.() ?? [];
    const enabledSet  = new Set(enabledIds);
    const orderedIds  = allIds.length > 0 ? allIds.filter(id => enabledSet.has(id)) : enabledIds;
    const stageMap    = new Map<number, number[]>();
    const seenLevelId = new Set<number>();

    for (const levelId of orderedIds) {
        if (seenLevelId.has(levelId)) {
            continue;
        }
        seenLevelId.add(levelId);

        const stageIndex = getLevelStageIndex(campaignInfo, levelId);
        if (stageIndex < RogueLike_Constants.MinStageIndex) {
            continue;
        }
        let list = stageMap.get(stageIndex);
        if (list == null) {
            list = [];
            stageMap.set(stageIndex, list);
        }
        list.push(levelId);
    }

    return [...stageMap.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([stageIndex, levelIdArray]) => ({ stageIndex, levelIdArray }));
}

export function resolveCurrentStageIndex(
    campaignInfo : RlwCampaignInfo | null | undefined,
    worldSave    : WorldSave | null | undefined,
): number {
    if ((campaignInfo == null) || (worldSave == null) || (worldSave.getPhase() === RogueLike_Constants.RunPhase.Completed)) {
        return 0;
    }

    const explicitStage = worldSave.getCurrentStageIndex?.() ?? 0;
    if (explicitStage >= RogueLike_Constants.MinStageIndex) {
        return explicitStage;
    }

    const currentLevelStage = getLevelStageIndex(campaignInfo, worldSave.getCurrentLevelId());
    if (currentLevelStage >= RogueLike_Constants.MinStageIndex) {
        return currentLevelStage;
    }

    const activeStages     = getActiveStages(campaignInfo);
    const lastClearedStage = getLevelStageIndex(campaignInfo, worldSave.getLastClearedLevelId());
    if (lastClearedStage >= RogueLike_Constants.MinStageIndex) {
        return activeStages.find(s => s.stageIndex > lastClearedStage)?.stageIndex ?? 0;
    }

    return activeStages[0]?.stageIndex ?? 0;
}

export function getCandidateLevelIdArrayForCurrentStage(
    campaignInfo : RlwCampaignInfo | null | undefined,
    worldSave    : WorldSave | null | undefined,
): number[] {
    const currentStageIndex = resolveCurrentStageIndex(campaignInfo, worldSave);
    if (currentStageIndex < RogueLike_Constants.MinStageIndex) {
        return [];
    }
    const stage = getActiveStages(campaignInfo).find(s => s.stageIndex === currentStageIndex);
    return stage ? stage.levelIdArray.concat() : [];
}

export function getStageProgress(
    campaignInfo : RlwCampaignInfo | null | undefined,
    worldSave    : WorldSave | null | undefined,
): { currentStageOrder: number; totalStages: number } {
    const activeStages      = getActiveStages(campaignInfo);
    const totalStages       = activeStages.length;
    const currentStageIndex = resolveCurrentStageIndex(campaignInfo, worldSave);
    const stageArrayIndex   = activeStages.findIndex(s => s.stageIndex === currentStageIndex);
    const currentStageOrder = stageArrayIndex >= 0
        ? stageArrayIndex + 1
        : (worldSave?.getClearedLevelRecordArray().length ?? 0) + 1;
    return {
        currentStageOrder,
        totalStages,
    };
}
