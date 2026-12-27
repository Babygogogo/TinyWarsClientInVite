import {
    Networks_Manager,
    Notifications_Dispatcher,
    Networks_MessageCodes,
    WatchWar_Model_WwModel,
} from "../../internal.ts";

export function init(): void {
    Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMpwWatchGetIncomingInfo, callback : _onPushMsgMpwWatchGetIncomingInfo },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMpwWatchGetOutgoingInfo, callback : _onPushMsgMpwWatchGetOutgoingInfo },
    ], null);
}

export async function reqMpwWatchGetRequestableWarIdArray({ warId, coCategoryId, normalMapId, userId, playersCountUnneutral, warName }: {
    warId?                  : number | null;
    coCategoryId?           : number | null;
    normalMapId?            : number | null;
    userId?                 : number | null;
    playersCountUnneutral?  : number | null;
    warName?                : string | null;
}): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwWatchGetRequestableWarIdArray"]>> {
    const res = await Networks_Manager.request("MsgMpwWatchGetRequestableWarIdArray", c => {
        c.setWarId(warId);
        c.setCoCategoryId(coCategoryId);
        c.setNormalMapId(normalMapId);
        c.setUserId(userId);
        c.setPlayersCountUnneutral(playersCountUnneutral);
        c.setWarName(warName);
    });
    if (res.ok) {
        WatchWar_Model_WwModel.setRequestableWarIdArray(res.data.getWarIdArray());
        Notifications_Dispatcher.dispatch("MsgMpwWatchGetRequestableWarIdArray", { msg : res.data });
    }
    return res;
}

export async function reqMpwWatchGetOngoingWarIdArray(): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwWatchGetOngoingWarIdArray"]>> {
    const res = await Networks_Manager.request("MsgMpwWatchGetOngoingWarIdArray", () => {});
    if (res.ok) {
        WatchWar_Model_WwModel.setOngoingWarIdArray(res.data.getWarIdArray());
        Notifications_Dispatcher.dispatch("MsgMpwWatchGetOngoingWarInfos", { msg : res.data });
    }
    return res;
}

export async function reqMpwWatchRequestedWarIdArray(): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwWatchGetRequestedWarIdArray"]>> {
    const res = await Networks_Manager.request("MsgMpwWatchGetRequestedWarIdArray", () => {});
    if (res.ok) {
        WatchWar_Model_WwModel.setRequestedWarIdArray(res.data.getWarIdArray());
        Notifications_Dispatcher.dispatch("MsgMpwWatchGetRequestedWarIdArray", { msg : res.data });
    }
    return res;
}

export async function reqMpwWatchWatchedWarIdArray(): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwWatchGetWatchedWarIdArray"]>> {
    const res = await Networks_Manager.request("MsgMpwWatchGetWatchedWarIdArray", () => {});
    if (res.ok) {
        WatchWar_Model_WwModel.setWatchedWarIdArray(res.data.getWarIdArray());
        Notifications_Dispatcher.dispatch("MsgMpwWatchGetWatchedWarInfos", { msg : res.data });
    }
    return res;
}

export async function reqWatchMakeRequest(warId: number, dstUserIds: number[]): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwWatchMakeRequest"]>> {
    const res = await Networks_Manager.request("MsgMpwWatchMakeRequest", c => {
        c.setWarId(warId);
        c.setDstUserIds(dstUserIds);
    });
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMpwWatchMakeRequest", { msg : res.data });
    }
    return res;
}

export async function reqWatchHandleRequest(warId: number, acceptSrcUserIds: number[], declineSrcUserIds: number[]): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwWatchHandleRequest"]>> {
    const res = await Networks_Manager.request("MsgMpwWatchHandleRequest", c => {
        c.setWarId(warId);
        c.setAcceptSrcUserIds(acceptSrcUserIds);
        c.setDeclineSrcUserIds(declineSrcUserIds);
    });
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMpwWatchHandleRequest", { msg : res.data });
    }
    return res;
}

export async function reqWatchDeleteWatcher(warId: number, watcherUserIds: number[]): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwWatchDeleteWatcher"]>> {
    const res = await Networks_Manager.request("MsgMpwWatchDeleteWatcher", c => {
        c.setWarId(warId);
        c.setWatcherUserIds(watcherUserIds);
    });
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMpwWatchDeleteWatcher", { msg : res.data });
    }
    return res;
}

export async function reqWatchContinueWar(warId: number): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwWatchContinueWar"]>> {
    const res = await Networks_Manager.request("MsgMpwWatchContinueWar", c => {
        c.setWarId(warId);
    }, {
        timeoutMs : 60_000,
    });
    if (res.ok) {
        await WatchWar_Model_WwModel.updateOnMsgMpwWatchContinueWar(res.data);
        Notifications_Dispatcher.dispatch("MsgMpwWatchContinueWar", { msg : res.data });
    }
    return res;
}

export async function reqMpwWatchGetIncomingInfoArray(warIdArray: readonly number[]): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwWatchGetIncomingInfoArray"]>> {
    return Networks_Manager.request("MsgMpwWatchGetIncomingInfoArray", c => {
        c.setWarIdArray([...warIdArray]);
    });
}

export async function reqMpwWatchGetOutgoingInfoArray(warIdArray: readonly number[]): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwWatchGetOutgoingInfoArray"]>> {
    return Networks_Manager.request("MsgMpwWatchGetOutgoingInfoArray", c => {
        c.setWarIdArray([...warIdArray]);
    });
}

export async function reqMpwWatchGetIncomingInfo(warId: number): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwWatchGetIncomingInfo"]>> {
    const res = await Networks_Manager.request("MsgMpwWatchGetIncomingInfo", c => {
        c.setWarId(warId);
    });
    if (res.ok) {
        _applyMsgMpwWatchGetIncomingInfo(res.data);
    }
    return res;
}
function _applyMsgMpwWatchGetIncomingInfo(data: Networks_Manager.ResponseMapping["MsgMpwWatchGetIncomingInfo"]): void {
    WatchWar_Model_WwModel.updateOnMsgMpwWatchGetIncomingInfo(data);
    Notifications_Dispatcher.dispatch("MsgMpwWatchGetIncomingInfo", { msg : data });
}
function _onPushMsgMpwWatchGetIncomingInfo(data: Networks_Manager.ResponseMapping["MsgMpwWatchGetIncomingInfo"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMpwWatchGetIncomingInfo(data);
    }
}

export async function reqMpwWatchGetOutgoingInfo(warId: number): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwWatchGetOutgoingInfo"]>> {
    const res = await Networks_Manager.request("MsgMpwWatchGetOutgoingInfo", c => {
        c.setWarId(warId);
    });
    if (res.ok) {
        _applyMsgMpwWatchGetOutgoingInfo(res.data);
    }
    return res;
}
function _applyMsgMpwWatchGetOutgoingInfo(data: Networks_Manager.ResponseMapping["MsgMpwWatchGetOutgoingInfo"]): void {
    WatchWar_Model_WwModel.updateOnMsgMpwWatchGetOutgoingInfo(data);
    Notifications_Dispatcher.dispatch("MsgMpwWatchGetOutgoingInfo", { msg : data });
}
function _onPushMsgMpwWatchGetOutgoingInfo(data: Networks_Manager.ResponseMapping["MsgMpwWatchGetOutgoingInfo"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMpwWatchGetOutgoingInfo(data);
    }
}
