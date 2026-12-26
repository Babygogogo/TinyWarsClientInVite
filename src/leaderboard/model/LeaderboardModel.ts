import {
    AppSessions_DomainReadModelRegistry,
    AuxiliaryTypes_CachedDataAccessor,
    AuxiliaryTypes_ReadResource,
    Helpers_Misc,
    Leaderboard_Model_LeaderboardProxy,
    Networks_Manager,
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
        fetchData : async (configVersion: string) => Networks_Manager.mapRpcResult(
            await Leaderboard_Model_LeaderboardProxy.reqLbSpmOverallGetTopDataArray(configVersion),
            data => data.getLeaderboard() ?? null,
        ),
    }),
});
const _spmOverallRankInfoController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, SpmOverallRankInfo>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, SpmOverallRankInfo>({
        fetchData : async (userId: number) => Networks_Manager.mapRpcResult(
            await Leaderboard_Model_LeaderboardProxy.reqLbSpmOverallGetRankInfo(userId),
            data => ({
                rankIndex : data.getRankIndex() ?? null,
                score     : data.getScore() ?? null,
            }),
        ),
    }),
    normalizeData : data => data == null ? null : Object.freeze({ ...data }),
});
const _mrwStdRankIndexController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, number>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, number>({
        fetchData : async (userId: number) => Networks_Manager.mapRpcResult(
            await Leaderboard_Model_LeaderboardProxy.reqLbMrwGetRankIndex(WarTypes_Constants.WarTypeId.MrwStd, 2, userId),
            data => data.getRankIndex() ?? null,
        ),
    }),
});
const _mrwFogRankIndexController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, number>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, number>({
        fetchData : async (userId: number) => Networks_Manager.mapRpcResult(
            await Leaderboard_Model_LeaderboardProxy.reqLbMrwGetRankIndex(WarTypes_Constants.WarTypeId.MrwFog, 2, userId),
            data => data.getRankIndex() ?? null,
        ),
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
    { reconnectPolicy : "invalidate" },
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "Leaderboard_Model_LeaderboardModel.SpmOverallRankInfoResource",
    "public",
    _spmOverallRankInfoController,
    { reconnectPolicy : "invalidate" },
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "Leaderboard_Model_LeaderboardModel.MrwStdRankIndexResource",
    "public",
    _mrwStdRankIndexController,
    { reconnectPolicy : "invalidate" },
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "Leaderboard_Model_LeaderboardModel.MrwFogRankIndexResource",
    "public",
    _mrwFogRankIndexController,
    { reconnectPolicy : "invalidate" },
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
