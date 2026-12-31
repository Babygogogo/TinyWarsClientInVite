import {
    Networks_Manager,
    Notifications_Dispatcher,
    Leaderboard_Model_LeaderboardModel,
    type WarTypes_Constants,
} from "../../internal.ts";

export function init(): void {
    // Pure RPC; no push listeners required.
}

export async function reqLbSpmOverallGetTopDataArray(configVersion: string, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgLbSpmOverallGetTopDataArray"]>> {
    const res = await Networks_Manager.request("MsgLbSpmOverallGetTopDataArray", c => {
        c.setConfigVersion(configVersion);
    }, options);
    if (res.ok) {
        Leaderboard_Model_LeaderboardModel.updateOnMsgLbSpmOverallGetTopDataArray(res.data);
        Notifications_Dispatcher.dispatch("MsgLbSpmOverallGetTopDataArray", { msg: res.data });
    }
    return res;
}

export async function reqLbSpmOverallGetRankInfoArray(userIdArray: readonly number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgLbSpmOverallGetRankInfoArray"]>> {
    return Networks_Manager.request("MsgLbSpmOverallGetRankInfoArray", c => {
        c.setUserIdArray([...userIdArray]);
    }, options);
}

export async function reqLbMrwGetRankIndexArray(
    warType               : WarTypes_Constants.WarTypeId,
    playersCountUnneutral : number,
    userIdArray           : readonly number[],
    options?: Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgLbMrwGetRankIndexArray"]>> {
    return Networks_Manager.request("MsgLbMrwGetRankIndexArray", c => {
        c.setWarType(warType);
        c.setPlayersCountUnneutral(playersCountUnneutral);
        c.setUserIdArray([...userIdArray]);
    }, options);
}

export async function reqLbSpmOverallGetRankInfo(userId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgLbSpmOverallGetRankInfo"]>> {
    const res = await Networks_Manager.request("MsgLbSpmOverallGetRankInfo", c => {
        c.setUserId(userId);
    }, options);
    if (res.ok) {
        Leaderboard_Model_LeaderboardModel.updateOnMsgLbSpmOverallGetRankInfo(res.data);
        Notifications_Dispatcher.dispatch("MsgLbSpmOverallGetRankInfo", { msg: res.data });
    }
    return res;
}

export async function reqLbMrwGetRankIndex(warType: WarTypes_Constants.WarTypeId, playersCountUnneutral: number, userId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgLbMrwGetRankIndex"]>> {
    const res = await Networks_Manager.request("MsgLbMrwGetRankIndex", c => {
        c.setWarType(warType);
        c.setPlayersCountUnneutral(playersCountUnneutral);
        c.setUserId(userId);
    }, options);
    if (res.ok) {
        Leaderboard_Model_LeaderboardModel.updateOnMsgLbMrwGetRankIndex(res.data);
        Notifications_Dispatcher.dispatch("MsgLbMrwGetRankIndex", { msg: res.data });
    }
    return res;
}
