import {
    Networks_Manager,
    Notifications_Dispatcher,
    Common_Model_CommonModel,
} from "../../internal.ts";

export function init(): void {
    // CommonProxy messages are pure RPC; no push listeners required.
}

export async function reqCommonGetServerStatus(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCommonGetServerStatus"]>> {
    const res = await Networks_Manager.request("MsgCommonGetServerStatus", () => {}, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgCommonGetServerStatus", { msg: res.data });
    }
    return res;
}

export async function reqGetRankList(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCommonGetRankList"]>> {
    const res = await Networks_Manager.request("MsgCommonGetRankList", () => {}, options);
    if (res.ok) {
        Common_Model_CommonModel.setMrwRankArray(res.data.getMrwRankDataArray());
        Notifications_Dispatcher.dispatch("MsgCommonGetRankList", { msg: res.data });
    }
    return res;
}

export async function reqCommonGetCoStatistics(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCommonGetCoStatistics"]>> {
    const res = await Networks_Manager.request("MsgCommonGetCoStatistics", () => {}, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        Common_Model_CommonModel.setCoStatistics(res.data);
        Notifications_Dispatcher.dispatch("MsgCommonGetCoStatistics", { msg: res.data });
    }
    return res;
}
