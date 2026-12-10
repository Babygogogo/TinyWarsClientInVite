

 
export const enum PlayerIndex {
    Neutral     = 0,
    First       = 1,
    Max         = 8,
}

 
export const enum AliveStateId {
    Alive   = 0,
    Dying   = 1,
    Dead    = 2,
}
export const AllAliveStateIdArray = [
    AliveStateId.Alive,
    AliveStateId.Dying,
    AliveStateId.Dead,
];

 
export const enum Fund {
    MaxFund     = 1000000000,
    MinFund     = -1000000000,
}

export const enum CoMaxBoardCountOffset {
    Min = -1000,
    Max = 1000,
}

export const enum CoBoardCostPercentageOffset {
    Min = -1000,
    Max = 1000,
}

export const enum CopOverridingBaseEnergy {
    Min = -1,
    Max = 1000000,
}

export const enum ScopOverridingBaseEnergy {
    Min = -1,
    Max = 1000000,
}

export const enum CoZoneRadiusOffset {
    Min = -1000,
    Max = 1000,
}

export const enum AdditionalCoSkillIdList {
    MaxCount = 100,
}

export const enum TalentDraw {
    MaxPendingTicketsCount = 50,
    MinChoiceCount         = 1,
    MaxChoiceCount         = 10,
    DefaultChoiceCount     = 3,
    MinDrawCount           = 1,
    MaxDrawCount           = 10,
    DefaultDrawCount       = 1,
    RarityCount            = 5,
    MinUnusedDrawScore     = 0,
    MaxUnusedDrawScore     = 1000000,
    DefaultUnusedDrawScore = 300,
}

export const DefaultTalentDrawRarityWeightMultipliers: readonly number[] = [80, 70, 50, 25, 10];
