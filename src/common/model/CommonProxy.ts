import {
    Networks_Manager,
    Notifications_Dispatcher,
    Common_Model_CommonModel,
} from "../../internal.ts";

export function init(): void {
    // CommonProxy messages are pure RPC; no push listeners required.
}

export async function reqCommonGetServerStatus(): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCommonGetServerStatus"]>> {
    const res = await Networks_Manager.request("MsgCommonGetServerStatus", () => {});
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgCommonGetServerStatus", { msg: res.data });
    }
    return res;
}

export async function reqGetRankList(): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCommonGetRankList"]>> {
    const res = await Networks_Manager.request("MsgCommonGetRankList", () => {});
    if (res.ok) {
        Common_Model_CommonModel.setMrwRankArray(res.data.getMrwRankDataArray());
        Notifications_Dispatcher.dispatch("MsgCommonGetRankList", { msg: res.data });
    }
    return res;
}

export async function reqCommonGetCoStatistics(): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCommonGetCoStatistics"]>> {
    const res = await Networks_Manager.request("MsgCommonGetCoStatistics", () => {}, {
        timeoutMs : 60_000,
    });
    if (res.ok) {
        Common_Model_CommonModel.setCoStatistics(res.data);
        Notifications_Dispatcher.dispatch("MsgCommonGetCoStatistics", { msg: res.data });
    }
    return res;
}
