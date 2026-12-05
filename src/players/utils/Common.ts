import {
    Players_Constants,
    Numbers_Utils,
    type AuxiliaryTypes_AuxiliaryTypes,
    type GameConfigs_GameConfig,
} from "../../internal.ts";
import type { SerialPlayerManager } from "../../proto/schema/CommonProto/WarSerialization/SerialPlayerManager.ts";

export function checkIsValidAliveStateId(aliveState: number): boolean {
    return Players_Constants.AllAliveStateIdArray.includes(aliveState);
}
export function checkIsValidAliveStateIdSubset(aliveStateArray: number[]): boolean {
    return ((new Set(aliveStateArray)).size === aliveStateArray.length)
        && (aliveStateArray.every(v => checkIsValidAliveStateId(v)));
}

export function checkIsValidPlayerIndex(playerIndex: number, playersCountUnneutral: number): boolean {
    return (playerIndex >= Players_Constants.PlayerIndex.Neutral) && (playerIndex <= playersCountUnneutral);
}
export function checkIsValidPlayerIndexSubset(playerIndexArray: number[], playersCountUnneutral: number): boolean {
    return ((new Set(playerIndexArray)).size === playerIndexArray.length)
        && (playerIndexArray.every(v => checkIsValidPlayerIndex(v, playersCountUnneutral)));
}

export function checkIsValidFund(fund: number): boolean {
    return (Math.floor(fund) === fund)
        && (fund >= Players_Constants.Fund.MinFund)
        && (fund <= Players_Constants.Fund.MaxFund);
}
export function getValidFund(fund: number): number {
    return Numbers_Utils.getValueInRange({
        minValue : Players_Constants.Fund.MinFund,
        maxValue : Players_Constants.Fund.MaxFund,
        rawValue : Math.floor(fund),
    });
}

export function checkIsValidCoMaxBoardCountOffset(offset: number): boolean {
    return (Math.floor(offset) === offset)
        && (offset >= Players_Constants.CoMaxBoardCountOffset.Min)
        && (offset <= Players_Constants.CoMaxBoardCountOffset.Max);
}
export function getValidCoMaxBoardCountOffset(offset: number): number {
    return Numbers_Utils.getValueInRange({
        minValue : Players_Constants.CoMaxBoardCountOffset.Min,
        maxValue : Players_Constants.CoMaxBoardCountOffset.Max,
        rawValue : Math.floor(offset),
    });
}

export function checkIsValidCoBoardCostPercentageOffset(offset: number): boolean {
    return (Math.floor(offset) === offset)
        && (offset >= Players_Constants.CoBoardCostPercentageOffset.Min)
        && (offset <= Players_Constants.CoBoardCostPercentageOffset.Max);
}
export function getValidCoBoardCostPercentageOffset(offset: number): number {
    return Numbers_Utils.getValueInRange({
        minValue : Players_Constants.CoBoardCostPercentageOffset.Min,
        maxValue : Players_Constants.CoBoardCostPercentageOffset.Max,
        rawValue : Math.floor(offset),
    });
}

export function checkIsValidCopOverridingBaseEnergy(energy: number | null): boolean {
    return (energy == null)
        || ((Math.floor(energy) === energy)
            && (energy >= Players_Constants.CopOverridingBaseEnergy.Min)
            && (energy <= Players_Constants.CopOverridingBaseEnergy.Max));
}
export function getValidCopOverridingBaseEnergy(energy: number | null): number | null {
    return energy == null
        ? null
        : Numbers_Utils.getValueInRange({
            minValue : Players_Constants.CopOverridingBaseEnergy.Min,
            maxValue : Players_Constants.CopOverridingBaseEnergy.Max,
            rawValue : Math.floor(energy),
        });
}

export function checkIsValidScopOverridingBaseEnergy(energy: number | null): boolean {
    return (energy == null)
        || ((Math.floor(energy) === energy)
            && (energy >= Players_Constants.ScopOverridingBaseEnergy.Min)
            && (energy <= Players_Constants.ScopOverridingBaseEnergy.Max));
}
export function getValidScopOverridingBaseEnergy(energy: number | null): number | null {
    return energy == null
        ? null
        : Numbers_Utils.getValueInRange({
            minValue : Players_Constants.ScopOverridingBaseEnergy.Min,
            maxValue : Players_Constants.ScopOverridingBaseEnergy.Max,
            rawValue : Math.floor(energy),
        });
}

export function checkIsValidCoZoneRadiusOffset(offset: number): boolean {
    return (Math.floor(offset) === offset)
        && (offset >= Players_Constants.CoZoneRadiusOffset.Min)
        && (offset <= Players_Constants.CoZoneRadiusOffset.Max);
}
export function getValidCoZoneRadiusOffset(offset: number): number {
    return Numbers_Utils.getValueInRange({
        minValue : Players_Constants.CoZoneRadiusOffset.Min,
        maxValue : Players_Constants.CoZoneRadiusOffset.Max,
        rawValue : Math.floor(offset),
    });
}

export function checkIsValidAdditionalCoSkillIdList(skillIdList: readonly number[], gcData: GameConfigs_GameConfig.GameConfig): boolean {
    return (skillIdList.length <= Players_Constants.AdditionalCoSkillIdList.MaxCount)
        && (skillIdList.every(v => (Math.floor(v) === v) && (gcData.getCoSkillCfg(v) != null)));
}
export function getValidAdditionalCoSkillIdList(skillIdList: readonly number[], gcData: GameConfigs_GameConfig.GameConfig): number[] {
    const result: number[] = [];
    const maxCount = Players_Constants.AdditionalCoSkillIdList.MaxCount;
    for (const v of skillIdList) {
        if (result.length >= maxCount) {
            break;
        }
        if ((Math.floor(v) === v) && (gcData.getCoSkillCfg(v) != null)) {
            result.push(v);
        }
    }
    return result;
}

export function getPlayersCountUnneutral(playerManagerData: AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayerManager>): number {
    const playerIndexSet = new Set<number>();
    for (const playerData of playerManagerData ? playerManagerData.getPlayers() : []) {
        const playerIndex = playerData.getPlayerIndex();
        if (playerIndex >= Players_Constants.PlayerIndex.First) {
            playerIndexSet.add(playerIndex);
        }
    }
    return playerIndexSet.size;
}
