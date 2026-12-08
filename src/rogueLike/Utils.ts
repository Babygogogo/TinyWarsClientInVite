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
    RogueLike_Constants,
    Urls_Utils,
    Utils_ClientErrorCode,
    type GameConfigs_GameConfig,
} from "../internal.ts";
import type { RogueLikeGlobalCfg } from "../proto/schema/CommonProto/Config/RogueLikeGlobalCfg.ts";
import type { RogueLikeTalentCfg } from "../proto/schema/CommonProto/Config/RogueLikeTalentCfg.ts";
import type { MapRawData } from "../proto/schema/CommonProto/Map/MapRawData.ts";
import { RlwDifficultyRuleData } from "../proto/schema/CommonProto/Map/RlwDifficultyRuleData.ts";
import type { RogueLikeMapData } from "../proto/schema/CommonProto/Map/RogueLikeMapData.ts";
import type { OwnedTalentData } from "../proto/schema/CommonProto/RogueLike/OwnedTalentData.ts";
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

export function calculateTalentBuyPrice(talentCfg: RogueLikeTalentCfg, ownedCount: number): number {
    return Numbers_Utils.getValueInRange({
        minValue : 0,
        maxValue : Numbers_Constants.MaxInt32,
        rawValue : talentCfg.getBuyPrice() + Math.max(0, ownedCount) * talentCfg.getBuyPriceIncrement(),
    });
}

export function calculateTalentBuyOwnedPrice(talentCfg: RogueLikeTalentCfg, ownedCount: number): number {
    const basePrice     = calculateTalentBuyPrice(talentCfg, ownedCount);
    const multiplierPct = Math.max(0, talentCfg.getBuyOwnedPriceMultiplierPct());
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
    const addPassive = targetCfg.getAdditionalPassiveSkillIdList().length;
    const addCop     = targetCfg.getAdditionalCopSkillIdList().length;
    const addScop    = targetCfg.getAdditionalScopSkillIdList().length;
    if ((addPassive === 0) && (addCop === 0) && (addScop === 0)) {
        return false;
    }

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

    const maxCount = Players_Constants.AdditionalCoSkillIdList.MaxCount;
    return (passiveCount + addPassive > maxCount)
        || (copCount + addCop > maxCount)
        || (scopCount + addScop > maxCount);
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
        case RogueLike_Constants.DifficultyId.Easy      : return [100, 75, 45, 15, 5];
        case RogueLike_Constants.DifficultyId.Normal    : return [80, 70, 50, 25, 10];
        case RogueLike_Constants.DifficultyId.Hard      : return [60, 65, 55, 35, 20];
        case RogueLike_Constants.DifficultyId.Nightmare : return [40, 55, 60, 50, 35];
        default                                         : throw Helpers_Misc.newError(`Invalid difficultyId: ${difficultyId}`);
    }
}

export function getDefaultShopRarityWeightMultipliers(difficultyId: RogueLike_Constants.DifficultyId): number[] {
    switch (difficultyId) {
        case RogueLike_Constants.DifficultyId.Easy      : return [100, 75, 45, 15, 5];
        case RogueLike_Constants.DifficultyId.Normal    : return [80, 70, 50, 25, 10];
        case RogueLike_Constants.DifficultyId.Hard      : return [60, 65, 55, 35, 20];
        case RogueLike_Constants.DifficultyId.Nightmare : return [40, 55, 60, 50, 35];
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
        rewardRarityWeightMultipliers : getDefaultRewardRarityWeightMultipliers(difficultyId),
        shopRarityWeightMultipliers   : getDefaultShopRarityWeightMultipliers(difficultyId),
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

export function getErrorCodeForRogueLikeMapData(mapRawData: MapRawData): Utils_ClientErrorCode.ClientErrorCode {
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

    const validRuleIdSet         = new Set(mapRawData.getTemplateWarRuleArray().map(v => v.getRuleId()));
    const usedTemplateWarRuleIdSet = new Set<number>();
    const difficultyIdSet        = new Set<number>();
    for (const rule of difficultyRuleArray) {
        const difficultyId = rule.getDifficultyId();
        if ((!RogueLike_Constants.AllDifficultyIdArray.includes(difficultyId as RogueLike_Constants.DifficultyId)) ||
            (difficultyIdSet.has(difficultyId))
        ) {
            return Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_05;
        }
        difficultyIdSet.add(difficultyId);

        const templateWarRuleId = rule.getTemplateWarRuleId();
        if (!validRuleIdSet.has(templateWarRuleId)) {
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
    }

    return Utils_ClientErrorCode.ClientErrorCode.NoError;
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
        case RogueLike_Constants.RarityId.Uncommon  : return Lang_TextType.TextType.RlwRarityUncommon;
        case RogueLike_Constants.RarityId.Rare      : return Lang_TextType.TextType.RlwRarityRare;
        case RogueLike_Constants.RarityId.Epic      : return Lang_TextType.TextType.RlwRarityEpic;
        case RogueLike_Constants.RarityId.Legendary : return Lang_TextType.TextType.RlwRarityLegendary;
        default                                     : throw Helpers_Misc.newError(`Invalid rarity: ${rarity}`);
    }
}

export function getRarityColor(rarity: RogueLike_Constants.RarityId): number {
    switch (rarity) {
        case RogueLike_Constants.RarityId.Common    : return 0xFFFFFF;
        case RogueLike_Constants.RarityId.Uncommon  : return 0x81C784;
        case RogueLike_Constants.RarityId.Rare      : return 0x4FC3F7;
        case RogueLike_Constants.RarityId.Epic      : return 0xCE93D8;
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

export function formatPlayerAttributeBonusSummary(
    gameConfig       : GameConfigs_GameConfig.GameConfig,
    ownedTalentArray : readonly OwnedTalentData[],
): string {
    const bonus = buildPlayerAttributeBonusFromTalents(gameConfig, ownedTalentArray);
    const parts : string[] = [];

    const maxBoardOffset = bonus.getCoMaxBoardCountOffset() ?? 0;
    if (maxBoardOffset !== 0) {
        parts.push(`${Lang_Utils.getText(Lang_TextType.TextType.B1489)}: ${maxBoardOffset > 0 ? `+${maxBoardOffset}` : maxBoardOffset}`);
    }

    const boardCostOffset = bonus.getCoBoardCostPercentageOffset() ?? 0;
    if (boardCostOffset !== 0) {
        parts.push(`${Lang_Utils.getText(Lang_TextType.TextType.CoBoardCostPercentageOffset)}: ${boardCostOffset > 0 ? `+${boardCostOffset}` : boardCostOffset}%`);
    }

    const zoneRadiusOffset = bonus.getCoZoneRadiusOffset() ?? 0;
    if (zoneRadiusOffset !== 0) {
        parts.push(`${Lang_Utils.getText(Lang_TextType.TextType.CoZoneRadiusOffset)}: ${zoneRadiusOffset > 0 ? `+${zoneRadiusOffset}` : zoneRadiusOffset}`);
    }

    const copEnergy = bonus.getCopOverridingBaseEnergy();
    if (copEnergy != null) {
        parts.push(`${Lang_Utils.getText(Lang_TextType.TextType.CopOverridingBaseEnergy)}: ${copEnergy}`);
    }

    const scopEnergy = bonus.getScopOverridingBaseEnergy();
    if (scopEnergy != null) {
        parts.push(`${Lang_Utils.getText(Lang_TextType.TextType.ScopOverridingBaseEnergy)}: ${scopEnergy}`);
    }

    const passiveSkillCount = bonus.getAdditionalPassiveSkillIdList().length;
    if (passiveSkillCount > 0) {
        parts.push(`${Lang_Utils.getText(Lang_TextType.TextType.B0576)} +${passiveSkillCount}`);
    }

    const copSkillCount = bonus.getAdditionalCopSkillIdList().length;
    if (copSkillCount > 0) {
        parts.push(`${Lang_Utils.getText(Lang_TextType.TextType.B0577)} +${copSkillCount}`);
    }

    const scopSkillCount = bonus.getAdditionalScopSkillIdList().length;
    if (scopSkillCount > 0) {
        parts.push(`${Lang_Utils.getText(Lang_TextType.TextType.B0578)} +${scopSkillCount}`);
    }

    return parts.length > 0 ? parts.join(`\n`) : Lang_Utils.getText(Lang_TextType.TextType.None);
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
