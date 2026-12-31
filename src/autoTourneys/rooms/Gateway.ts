import {
    Networks_Manager,
    Notifications_Dispatcher,
    Networks_MessageCodes,
    AutoTourneys_Rooms_Provider,
} from "../../internal.ts";

export function init(): void {
    Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgAtrGetRoomPublicInfo,    callback : _onPushMsgAtrGetRoomPublicInfo },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgAtrGetJoinedRoomIdArray, callback : _onPushMsgAtrGetJoinedRoomIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgAtrSetBannedCoIdArray,   callback : _onPushMsgAtrSetBannedCoIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgAtrSetSelfSettings,      callback : _onPushMsgAtrSetSelfSettings },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgAtrDeleteRoomByServer,   callback : _onPushMsgAtrDeleteRoomByServer },
    ]);
}

export async function reqAtrGetRoomPublicInfoArray(roomIdArray: readonly number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtrGetRoomPublicInfoArray"]>> {
    return Networks_Manager.request("MsgAtrGetRoomPublicInfoArray", c => {
        c.setRoomIdArray([...roomIdArray]);
    }, options);
}

export async function reqAtrGetRoomPublicInfo(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtrGetRoomPublicInfo"]>> {
    const res = await Networks_Manager.request("MsgAtrGetRoomPublicInfo", c => {
        c.setRoomId(roomId);
    }, options);
    if (res.ok) {
        await _applyMsgAtrGetRoomPublicInfo(res.data);
    }
    return res;
}
async function _applyMsgAtrGetRoomPublicInfo(data: Networks_Manager.ResponseMapping["MsgAtrGetRoomPublicInfo"]): Promise<void> {
    await AutoTourneys_Rooms_Provider.updateOnMsgAtrGetRoomPublicInfo(data);
    Notifications_Dispatcher.dispatch("MsgAtrGetRoomPublicInfo", { msg: data });
}
async function _onPushMsgAtrGetRoomPublicInfo(data: Networks_Manager.ResponseMapping["MsgAtrGetRoomPublicInfo"]): Promise<void> {
    if (!data.getErrorCode()) {
        await _applyMsgAtrGetRoomPublicInfo(data);
    }
}

export async function reqAtrGetJoinedRoomIdArray(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtrGetJoinedRoomIdArray"]>> {
    const res = await Networks_Manager.request("MsgAtrGetJoinedRoomIdArray", () => {}, options);
    if (res.ok) {
        _applyMsgAtrGetJoinedRoomIdArray(res.data);
    }
    return res;
}
function _applyMsgAtrGetJoinedRoomIdArray(data: Networks_Manager.ResponseMapping["MsgAtrGetJoinedRoomIdArray"]): void {
    AutoTourneys_Rooms_Provider.setJoinedRoomIdArray(data.getRoomIdArray());
    Notifications_Dispatcher.dispatch("MsgAtrGetJoinedRoomIdArray", { msg: data });
}
function _onPushMsgAtrGetJoinedRoomIdArray(data: Networks_Manager.ResponseMapping["MsgAtrGetJoinedRoomIdArray"]): void {
    if (!data.getErrorCode()) {
        _applyMsgAtrGetJoinedRoomIdArray(data);
    }
}

export async function reqAtrSetBannedCoIdArray(roomId: number, bannedCoIdArray: number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtrSetBannedCoIdArray"]>> {
    const res = await Networks_Manager.request("MsgAtrSetBannedCoIdArray", c => {
        c.setRoomId(roomId);
        c.setBannedCoIdArray(bannedCoIdArray);
    }, options);
    if (res.ok) {
        await _applyMsgAtrSetBannedCoIdArray(res.data);
    }
    return res;
}
async function _applyMsgAtrSetBannedCoIdArray(data: Networks_Manager.ResponseMapping["MsgAtrSetBannedCoIdArray"]): Promise<void> {
    await AutoTourneys_Rooms_Provider.updateOnMsgAtrSetBannedCoIdArray(data);
    Notifications_Dispatcher.dispatch("MsgAtrSetBannedCoIdArray", { msg: data });
}
async function _onPushMsgAtrSetBannedCoIdArray(data: Networks_Manager.ResponseMapping["MsgAtrSetBannedCoIdArray"]): Promise<void> {
    if (!data.getErrorCode()) {
        await _applyMsgAtrSetBannedCoIdArray(data);
    }
}

export async function reqAtrSetSelfSettings(roomId: number, coId: number, unitAndTileSkinId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtrSetSelfSettings"]>> {
    const res = await Networks_Manager.request("MsgAtrSetSelfSettings", c => {
        c.setRoomId(roomId);
        c.setCoId(coId);
        c.setUnitAndTileSkinId(unitAndTileSkinId);
    }, options);
    if (res.ok) {
        await _applyMsgAtrSetSelfSettings(res.data);
    }
    return res;
}
async function _applyMsgAtrSetSelfSettings(data: Networks_Manager.ResponseMapping["MsgAtrSetSelfSettings"]): Promise<void> {
    await AutoTourneys_Rooms_Provider.updateOnMsgAtrSetSelfSettings(data);
    Notifications_Dispatcher.dispatch("MsgAtrSetSelfSettings", { msg: data });
}
async function _onPushMsgAtrSetSelfSettings(data: Networks_Manager.ResponseMapping["MsgAtrSetSelfSettings"]): Promise<void> {
    if (!data.getErrorCode()) {
        await _applyMsgAtrSetSelfSettings(data);
    }
}

function _onPushMsgAtrDeleteRoomByServer(data: Networks_Manager.ResponseMapping["MsgAtrDeleteRoomByServer"]): void {
    AutoTourneys_Rooms_Provider.updateOnMsgAtrDeleteRoomByServer(data);
    Notifications_Dispatcher.dispatch("MsgAtrDeleteRoomByServer", { msg: data });
}
