import {
    Helpers_Misc,
    Networks_Manager,
    Notifications_Dispatcher,
    GameConfigs_Provider,
} from "../internal.ts";

export function init(): void {
    // MsgCommonLatestConfigVersion is pure RPC; no push listeners required.
}

export async function reqCommonLatestConfigVersion(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCommonLatestConfigVersion"]>> {
    const res = await Networks_Manager.request("MsgCommonLatestConfigVersion", () => {}, options);
    if (res.ok) {
        GameConfigs_Provider.setLatestConfigVersion(Helpers_Misc.getExisted(res.data.getVersion()));
        Notifications_Dispatcher.dispatch("MsgCommonLatestConfigVersion", { msg: res.data });
    }
    return res;
}
