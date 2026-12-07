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
    Epic      = 3,
    Legendary = 4,
}

export const AllRarityIdArray = [
    RarityId.Common,
    RarityId.Rare,
    RarityId.Epic,
    RarityId.Legendary,
];

export const MaxNameLength      = 30;
export const MaxDescLength      = 1000;
export const MaxMapsCount       = 100;
export const MaxExtraLinkLength = 100;
