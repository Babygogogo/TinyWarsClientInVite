export const enum DifficultyId {
    Easy      = 1,
    Normal    = 2,
    Hard      = 3,
    Nightmare = 4,
}

export const AllDifficultyIdArray = [
    DifficultyId.Easy,
    DifficultyId.Normal,
    DifficultyId.Hard,
    DifficultyId.Nightmare,
];

export const enum RunPhase {
    LevelReady       = 1,
    InWar            = 2,
    PostBattleReward = 3,
    // 4 was previously CampShop (removed)
    Completed        = 5,
}

export const enum RarityId {
    Common    = 1,
    Rare      = 2,
    Legendary = 3,
}

export const AllRarityIdArray = [
    RarityId.Common,
    RarityId.Rare,
    RarityId.Legendary,
];

export const MaxNameLength                   = 30;
export const MaxDescLength                   = 1000;
export const MaxMapsCount                    = 100;
export const MinStageIndex                   = 1;
export const MaxStageIndex                   = MaxMapsCount;
export const MaxExtraLinkLength              = 100;
export const MaxPresetTalentStackCount       = 100;
export const DefaultPostBattleTalentDrawCount = 1;
export const MinPostBattleTalentDrawCount    = 0;
export const MaxPostBattleTalentDrawCount    = 10;
export const MinPostBattleTalentChoiceCount  = 1;
export const MaxPostBattleTalentChoiceCount  = 10;
export const DefaultPostBattleSkipRewardGold = 100;
export const MinPostBattleSkipRewardGold     = 0;
export const MinShopTalentSlotCount          = 0;
export const MaxShopTalentSlotCount          = 20;
