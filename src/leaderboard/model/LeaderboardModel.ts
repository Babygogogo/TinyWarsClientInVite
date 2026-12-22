import {
    AppSessions_DomainReadModelRegistry,
    AuxiliaryTypes_CachedDataAccessor,
    AuxiliaryTypes_ReadResource,
    Helpers_Misc,
    Leaderboard_Model_LeaderboardProxy,
    WarTypes_Constants,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../../internal.ts";
import type { LbSpmOverall } from "../../proto/schema/CommonProto/Leaderboard/LbSpmOverall.ts";
import type { S as LbMrwGetRankIndexResponse } from "../../proto/schema/CommonProto/NetMessage/MsgLbMrwGetRankIndex/S.ts";
import type { S as LbSpmOverallGetRankInfoResponse } from "../../proto/schema/CommonProto/NetMessage/MsgLbSpmOverallGetRankInfo/S.ts";
import type { S as LbSpmOverallGetTopDataArrayResponse } from "../../proto/schema/CommonProto/NetMessage/MsgLbSpmOverallGetTopDataArray/S.ts";

export type SpmOverallRankInfo = Readonly<{
    rankIndex : number | null;
    score     : number | null;
}>;

const _spmOverallTopDataArrayController = AuxiliaryTypes_ReadResource.createMemoryReadResource<string, LbSpmOverall>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<string, LbSpmOverall>({
        reqData : (configVersion: string) => Leaderboard_Model_LeaderboardProxy.reqLbSpmOverallGetTopDataArray(configVersion),
    }),
});
const _spmOverallRankInfoController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, SpmOverallRankInfo>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, SpmOverallRankInfo>({
        reqData : (userId: number) => Leaderboard_Model_LeaderboardProxy.reqLbSpmOverallGetRankInfo(userId),
    }),
    normalizeData : data => data == null ? null : Object.freeze({ ...data }),
});
const _mrwStdRankIndexController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, number>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, number>({
        reqData : (userId: number) => Leaderboard_Model_LeaderboardProxy.reqLbMrwGetRankIndex(WarTypes_Constants.WarTypeId.MrwStd, 2, userId),
    }),
});
const _mrwFogRankIndexController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, number>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, number>({
        reqData : (userId: number) => Leaderboard_Model_LeaderboardProxy.reqLbMrwGetRankIndex(WarTypes_Constants.WarTypeId.MrwFog, 2, userId),
    }),
});

export const SpmOverallTopDataArrayResource: AuxiliaryTypes_ReadResource.ReadResource<string, LbSpmOverall> = _spmOverallTopDataArrayController.resource;
export const SpmOverallRankInfoResource: AuxiliaryTypes_ReadResource.ReadResource<number, SpmOverallRankInfo> = _spmOverallRankInfoController.resource;
export const MrwStdRankIndexResource: AuxiliaryTypes_ReadResource.ReadResource<number, number> = _mrwStdRankIndexController.resource;
export const MrwFogRankIndexResource: AuxiliaryTypes_ReadResource.ReadResource<number, number> = _mrwFogRankIndexController.resource;

AppSessions_DomainReadModelRegistry.registerReadResource(
    "Leaderboard_Model_LeaderboardModel.SpmOverallTopDataArrayResource",
    "public",
    _spmOverallTopDataArrayController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "Leaderboard_Model_LeaderboardModel.SpmOverallRankInfoResource",
    "public",
    _spmOverallRankInfoController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "Leaderboard_Model_LeaderboardModel.MrwStdRankIndexResource",
    "public",
    _mrwStdRankIndexController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "Leaderboard_Model_LeaderboardModel.MrwFogRankIndexResource",
    "public",
    _mrwFogRankIndexController,
);

export function getSpmOverallTopDataArray(configVersion: string): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<LbSpmOverall>> {
    return SpmOverallTopDataArrayResource.load(configVersion);
}

export function getSpmOverallRankInfo(userId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<SpmOverallRankInfo>> {
    return SpmOverallRankInfoResource.load(userId);
}
function setSpmOverallRankInfo(userId: number, data: SpmOverallRankInfo | null): void {
    _spmOverallRankInfoController.setData(userId, data);
}

export function getMrwRankIndex(warType: WarTypes_Constants.WarTypeId, userId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>> {
    if (warType === WarTypes_Constants.WarTypeId.MrwStd) {
        return MrwStdRankIndexResource.load(userId);
    } else if (warType === WarTypes_Constants.WarTypeId.MrwFog) {
        return MrwFogRankIndexResource.load(userId);
    } else {
        throw Helpers_Misc.newError(`Invalid warType: ${warType}`);
    }
}

export function updateOnMsgLbMrwGetRankIndex(data: LbMrwGetRankIndexResponse): void {
    const userId    = Helpers_Misc.getExisted(data.getUserId());
    const warType   = data.getWarType();
    const rankIndex = data.getRankIndex() ?? null;
    if (warType === WarTypes_Constants.WarTypeId.MrwStd) {
        _mrwStdRankIndexController.setData(userId, rankIndex);
    } else if (warType === WarTypes_Constants.WarTypeId.MrwFog) {
        _mrwFogRankIndexController.setData(userId, rankIndex);
    } else {
        throw Helpers_Misc.newError(`Invalid warType: ${warType}`);
    }
}
export function updateOnFailedMsgLbMrwGetRankIndex(data: LbMrwGetRankIndexResponse): void {
    const warType               = data.getWarType();
    const userId                = data.getUserId();
    const playersCountUnneutral = data.getPlayersCountUnneutral();
    if ((warType == null) || (userId == null) || (playersCountUnneutral == null)) {
        return;
    }

    if (playersCountUnneutral === 2) {
        const errorCode = data.getErrorCode() ?? undefined;
        if (warType === WarTypes_Constants.WarTypeId.MrwStd) {
            _mrwStdRankIndexController.updateOnRequestFailed(userId, errorCode);
        } else if (warType === WarTypes_Constants.WarTypeId.MrwFog) {
            _mrwFogRankIndexController.updateOnRequestFailed(userId, errorCode);
        }
    }
}

export function updateOnMsgLbSpmOverallGetTopDataArray(data: LbSpmOverallGetTopDataArrayResponse): void {
    _spmOverallTopDataArrayController.setData(Helpers_Misc.getExisted(data.getConfigVersion()), data.getLeaderboard() ?? null);
}

export function updateOnMsgLbSpmOverallGetRankInfo(data: LbSpmOverallGetRankInfoResponse): void {
    setSpmOverallRankInfo(
        data.getUserId() ?? 0,
        {
            rankIndex : data.getRankIndex() ?? null,
            score     : data.getScore() ?? null,
        },
    );
}
export function updateOnFailedMsgLbSpmOverallGetRankInfo(data: LbSpmOverallGetRankInfoResponse): void {
    const userId = data.getUserId();
    if (userId != null) {
        _spmOverallRankInfoController.updateOnRequestFailed(userId, data.getErrorCode() ?? undefined);
    }
}
