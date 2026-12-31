import {
    Networks_Manager,
    Notifications_Dispatcher,
    Networks_MessageCodes,
    ReplayWar_Model_RwModel,
} from "../../internal.ts";

export function init(): void {
    Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgReplayGetInfoVersion, callback : _onPushMsgReplayGetInfoVersion },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgReplaySetSelfRating,  callback : _onPushMsgReplaySetSelfRating },
    ], null);
}

export async function reqReplayGetData(replayId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgReplayGetData"]>> {
    const res = await Networks_Manager.request("MsgReplayGetData", c => {
        c.setReplayId(replayId);
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        await ReplayWar_Model_RwModel.updateOnMsgReplayGetData(res.data);
        Notifications_Dispatcher.dispatch("MsgReplayGetData", { msg: res.data });
    }
    return res;
}

export async function reqReplayGetReplayInfo(replayId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgReplayGetReplayInfo"]>> {
    const res = await Networks_Manager.request("MsgReplayGetReplayInfo", c => {
        c.setReplayId(replayId);
    }, options);
    if (res.ok) {
        await ReplayWar_Model_RwModel.updateOnMsgReplayGetReplayInfo(res.data);
        Notifications_Dispatcher.dispatch("MsgReplayGetReplayInfo", { msg: res.data });
    }
    return res;
}

export async function reqReplayGetReplayInfoArray(replayIdArray: readonly number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgReplayGetReplayInfoArray"]>> {
    return Networks_Manager.request("MsgReplayGetReplayInfoArray", c => {
        c.setReplayIdArray([...replayIdArray]);
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
}

export async function reqReplayGetSelfRatingArray(replayIdArray: readonly number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgReplayGetSelfRatingArray"]>> {
    return Networks_Manager.request("MsgReplayGetSelfRatingArray", c => {
        c.setReplayIdArray([...replayIdArray]);
    }, options);
}

export async function reqReplayGetSelfRating(replayId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgReplayGetSelfRating"]>> {
    const res = await Networks_Manager.request("MsgReplayGetSelfRating", c => {
        c.setReplayId(replayId);
    }, options);
    if (res.ok) {
        ReplayWar_Model_RwModel.updateOnMsgReplayGetSelfRating(res.data);
        Notifications_Dispatcher.dispatch("MsgReplayGetSelfRating", { msg: res.data });
    }
    return res;
}

export async function reqReplaySetSelfRating(replayId: number, rating: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgReplaySetSelfRating"]>> {
    const res = await Networks_Manager.request("MsgReplaySetSelfRating", c => {
        c.setReplayId(replayId);
        c.setRating(rating);
    }, options);
    if (res.ok) {
        _applyMsgReplaySetSelfRating(res.data);
    }
    return res;
}
function _applyMsgReplaySetSelfRating(data: Networks_Manager.ResponseMapping["MsgReplaySetSelfRating"]): void {
    ReplayWar_Model_RwModel.updateOnMsgReplaySetSelfRating(data);
    Notifications_Dispatcher.dispatch("MsgReplaySetSelfRating", { msg: data });
}
function _onPushMsgReplaySetSelfRating(data: Networks_Manager.ResponseMapping["MsgReplaySetSelfRating"]): void {
    if (!data.getErrorCode()) {
        _applyMsgReplaySetSelfRating(data);
    }
}

export async function reqReplayGetAllInfoVersions(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgReplayGetAllInfoVersions"]>> {
    const res = await Networks_Manager.request("MsgReplayGetAllInfoVersions", () => {}, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        const syncRes = await ReplayWar_Model_RwModel.updateOnMsgReplayGetAllInfoVersions(res.data);
        if (!syncRes.ok) {
            return Networks_Manager.mapRpcResult(syncRes, () => res.data);
        }
        Notifications_Dispatcher.dispatch("MsgReplayGetAllInfoVersions", { msg: res.data });
    }
    return res;
}

export async function reqMsgReplayGetInfoVersion(replayId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgReplayGetInfoVersion"]>> {
    const res = await Networks_Manager.request("MsgReplayGetInfoVersion", c => {
        c.setReplayId(replayId);
    }, options);
    if (res.ok) {
        await _applyMsgReplayGetInfoVersion(res.data);
    }
    return res;
}
async function _applyMsgReplayGetInfoVersion(data: Networks_Manager.ResponseMapping["MsgReplayGetInfoVersion"]): Promise<void> {
    await ReplayWar_Model_RwModel.updateOnMsgReplayGetInfoVersion(data);
    Notifications_Dispatcher.dispatch("MsgReplayGetInfoVersion", { msg: data });
}
async function _onPushMsgReplayGetInfoVersion(data: Networks_Manager.ResponseMapping["MsgReplayGetInfoVersion"]): Promise<void> {
    if (!data.getErrorCode()) {
        await _applyMsgReplayGetInfoVersion(data);
    }
}
