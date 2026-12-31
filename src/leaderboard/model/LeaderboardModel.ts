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

const _EMPTY_SPM_OVERALL_RANK_INFO: SpmOverallRankInfo = Object.freeze({
    rankIndex : null,
    score     : null,
});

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
        maxBatchSize : 64,
        fetchBatch   : async (userIdArray: readonly number[]) => Networks_Manager.mapRpcResult(
            await Leaderboard_Model_LeaderboardProxy.reqLbSpmOverallGetRankInfoArray(userIdArray),
            data => {
                const map = new Map<number, SpmOverallRankInfo>();
                for (const userId of userIdArray) {
                    map.set(userId, _EMPTY_SPM_OVERALL_RANK_INFO);
                }
                for (const item of data.getInfoArray()) {
                    const userId = item.getUserId();
                    if (userId != null) {
                        map.set(userId, Object.freeze({
                            rankIndex : item.getRankIndex() ?? null,
                            score     : item.getScore() ?? null,
                        }));
                    }
                }
                return map;
            },
        ),
    }),
    normalizeData : data => data == null ? null : Object.freeze({ ...data }),
});
const _mrwStdRankIndexController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, number>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, number>({
        maxBatchSize : 64,
        fetchBatch   : async (userIdArray: readonly number[]) => Networks_Manager.mapRpcResult(
            await Leaderboard_Model_LeaderboardProxy.reqLbMrwGetRankIndexArray(WarTypes_Constants.WarTypeId.MrwStd, 2, userIdArray),
            data => {
                const map = new Map<number, number>();
                for (const item of data.getInfoArray()) {
                    const userId    = item.getUserId();
                    const rankIndex = item.getRankIndex();
                    if ((userId != null) && (rankIndex != null)) {
                        map.set(userId, rankIndex);
                    }
                }
                return map;
            },
        ),
    }),
});
const _mrwFogRankIndexController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, number>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, number>({
        maxBatchSize : 64,
        fetchBatch   : async (userIdArray: readonly number[]) => Networks_Manager.mapRpcResult(
            await Leaderboard_Model_LeaderboardProxy.reqLbMrwGetRankIndexArray(WarTypes_Constants.WarTypeId.MrwFog, 2, userIdArray),
            data => {
                const map = new Map<number, number>();
                for (const item of data.getInfoArray()) {
                    const userId    = item.getUserId();
                    const rankIndex = item.getRankIndex();
                    if ((userId != null) && (rankIndex != null)) {
                        map.set(userId, rankIndex);
                    }
                }
                return map;
            },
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
