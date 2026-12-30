import {
    Networks_Manager,
    Notifications_Dispatcher,
    Networks_MessageCodes,
    MultiCustomRoom_Model_McrModel,
} from "../../internal.ts";
import type { C as McrCreateRoomRequest } from "../../proto/schema/CommonProto/NetMessage/MsgMcrCreateRoom/C.ts";
import type { C as McrSetSelfSettingsRequest } from "../../proto/schema/CommonProto/NetMessage/MsgMcrSetSelfSettings/C.ts";

export function init(): void {
    Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMcrDeleteRoom,           callback : _onPushMsgMcrDeleteRoom },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMcrExitRoom,             callback : _onPushMsgMcrExitRoom },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMcrGetJoinedRoomIdArray, callback : _onPushMsgMcrGetJoinedRoomIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMcrGetRoomPlayerInfo,    callback : _onPushMsgMcrGetRoomPlayerInfo },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMcrGetRoomStaticInfo,    callback : _onPushMsgMcrGetRoomStaticInfo },
    ], null);
}

export async function reqCreateRoom(param: McrCreateRoomRequest, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMcrCreateRoom"]>> {
    const res = await Networks_Manager.request("MsgMcrCreateRoom", param, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMcrCreateRoom", { msg: res.data });
    } else if (res.data != null) {
        Notifications_Dispatcher.dispatch("MsgMcrCreateRoomFailed", { msg: res.data });
    }
    return res;
}

export async function reqMcrJoinRoom(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMcrJoinRoom"]>> {
    const res = await Networks_Manager.request("MsgMcrJoinRoom", c => {
        c.setRoomId(roomId);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMcrJoinRoom", { msg: res.data });
    }
    return res;
}

export async function reqMcrDeleteRoom(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMcrDeleteRoom"]>> {
    const res = await Networks_Manager.request("MsgMcrDeleteRoom", c => {
        c.setRoomId(roomId);
    }, options);
    if (res.ok) {
        _applyMsgMcrDeleteRoom(res.data);
    }
    return res;
}
function _applyMsgMcrDeleteRoom(data: Networks_Manager.ResponseMapping["MsgMcrDeleteRoom"]): void {
    Notifications_Dispatcher.dispatch("MsgMcrDeleteRoom", { msg: data });
}
function _onPushMsgMcrDeleteRoom(data: Networks_Manager.ResponseMapping["MsgMcrDeleteRoom"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMcrDeleteRoom(data);
    }
}

export async function reqMcrExitRoom(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMcrExitRoom"]>> {
    const res = await Networks_Manager.request("MsgMcrExitRoom", c => {
        c.setRoomId(roomId);
    }, options);
    if (res.ok) {
        _applyMsgMcrExitRoom(res.data);
    }
    return res;
}
function _applyMsgMcrExitRoom(data: Networks_Manager.ResponseMapping["MsgMcrExitRoom"]): void {
    Notifications_Dispatcher.dispatch("MsgMcrExitRoom", { msg: data });
}
function _onPushMsgMcrExitRoom(data: Networks_Manager.ResponseMapping["MsgMcrExitRoom"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMcrExitRoom(data);
    }
}

export async function reqMcrDeletePlayer(roomId: number, playerIndex: number, forbidReentrance: boolean, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMcrDeletePlayer"]>> {
    const res = await Networks_Manager.request("MsgMcrDeletePlayer", c => {
        c.setRoomId(roomId);
        c.setPlayerIndex(playerIndex);
        c.setForbidReentrance(forbidReentrance);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMcrDeletePlayer", { msg: res.data });
    }
    return res;
}

export async function reqMcrAddDummy(roomId: number, playerIndex: number, coId: number, unitAndTileSkinId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMcrAddDummy"]>> {
    const res = await Networks_Manager.request("MsgMcrAddDummy", c => {
        c.setRoomId(roomId);
        c.setPlayerIndex(playerIndex);
        c.setCoId(coId);
        c.setUnitAndTileSkinId(unitAndTileSkinId);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMcrAddDummy", { msg: res.data });
    }
    return res;
}

export async function reqMcrSetDummySettings(roomId: number, playerIndex: number, coId: number, unitAndTileSkinId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMcrSetDummySettings"]>> {
    const res = await Networks_Manager.request("MsgMcrSetDummySettings", c => {
        c.setRoomId(roomId);
        c.setPlayerIndex(playerIndex);
        c.setCoId(coId);
        c.setUnitAndTileSkinId(unitAndTileSkinId);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMcrSetDummySettings", { msg: res.data });
    }
    return res;
}

export async function reqMcrInvite(roomId: number, userIdArray: number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMcrInvite"]>> {
    const res = await Networks_Manager.request("MsgMcrInvite", c => {
        c.setRoomId(roomId);
        c.setUserIdArray(userIdArray);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMcrInvite", { msg: res.data });
    }
    return res;
}

export async function reqMcrSetReady(roomId: number, isReady: boolean, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMcrSetReady"]>> {
    const res = await Networks_Manager.request("MsgMcrSetReady", c => {
        c.setRoomId(roomId);
        c.setIsReady(isReady);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMcrSetReady", { msg: res.data });
    }
    return res;
}

export async function reqMcrSetSelfSettings(data: McrSetSelfSettingsRequest, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMcrSetSelfSettings"]>> {
    const res = await Networks_Manager.request("MsgMcrSetSelfSettings", data, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMcrSetSelfSettings", { msg: res.data });
    }
    return res;
}

export async function reqMcrGetRoomStaticInfoArray(roomIdArray: readonly number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMcrGetRoomStaticInfoArray"]>> {
    return Networks_Manager.request("MsgMcrGetRoomStaticInfoArray", c => {
        c.setRoomIdArray([...roomIdArray]);
    }, options);
}

export async function reqMcrGetRoomPlayerInfoArray(roomIdArray: readonly number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMcrGetRoomPlayerInfoArray"]>> {
    return Networks_Manager.request("MsgMcrGetRoomPlayerInfoArray", c => {
        c.setRoomIdArray([...roomIdArray]);
    }, options);
}

export async function reqMcrGetRoomStaticInfo(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMcrGetRoomStaticInfo"]>> {
    const res = await Networks_Manager.request("MsgMcrGetRoomStaticInfo", c => {
        c.setRoomId(roomId);
    }, options);
    if (res.ok) {
        await _applyMsgMcrGetRoomStaticInfo(res.data);
    } else if (res.data != null) {
        Notifications_Dispatcher.dispatch("MsgMcrGetRoomStaticInfoFailed", { msg: res.data });
    }
    return res;
}
async function _applyMsgMcrGetRoomStaticInfo(data: Networks_Manager.ResponseMapping["MsgMcrGetRoomStaticInfo"]): Promise<void> {
    await MultiCustomRoom_Model_McrModel.updateOnMsgMcrGetRoomStaticInfo(data);
    Notifications_Dispatcher.dispatch("MsgMcrGetRoomStaticInfo", { msg: data });
}
async function _onPushMsgMcrGetRoomStaticInfo(data: Networks_Manager.ResponseMapping["MsgMcrGetRoomStaticInfo"]): Promise<void> {
    if (!data.getErrorCode()) {
        await _applyMsgMcrGetRoomStaticInfo(data);
    }
}

export async function reqMcrGetRoomPlayerInfo(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMcrGetRoomPlayerInfo"]>> {
    const res = await Networks_Manager.request("MsgMcrGetRoomPlayerInfo", c => {
        c.setRoomId(roomId);
    }, options);
    if (res.ok) {
        _applyMsgMcrGetRoomPlayerInfo(res.data);
    } else if (res.data != null) {
        Notifications_Dispatcher.dispatch("MsgMcrGetRoomPlayerInfoFailed", { msg: res.data });
    }
    return res;
}
function _applyMsgMcrGetRoomPlayerInfo(data: Networks_Manager.ResponseMapping["MsgMcrGetRoomPlayerInfo"]): void {
    MultiCustomRoom_Model_McrModel.updateOnMsgMcrGetRoomPlayerInfo(data);
    Notifications_Dispatcher.dispatch("MsgMcrGetRoomPlayerInfo", { msg: data });
}
function _onPushMsgMcrGetRoomPlayerInfo(data: Networks_Manager.ResponseMapping["MsgMcrGetRoomPlayerInfo"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMcrGetRoomPlayerInfo(data);
    }
}

export async function reqMcrGetJoinableRoomIdArray(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMcrGetJoinableRoomIdArray"]>> {
    const res = await Networks_Manager.request("MsgMcrGetJoinableRoomIdArray", () => {}, options);
    if (res.ok) {
        MultiCustomRoom_Model_McrModel.setJoinableRoomIdArray(res.data.getRoomIdArray());
        Notifications_Dispatcher.dispatch("MsgMcrGetJoinableRoomIdArray", { msg: res.data });
    }
    return res;
}

export async function reqMcrGetJoinedRoomIdArray(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMcrGetJoinedRoomIdArray"]>> {
    const res = await Networks_Manager.request("MsgMcrGetJoinedRoomIdArray", () => {}, options);
    if (res.ok) {
        _applyMsgMcrGetJoinedRoomIdArray(res.data);
    }
    return res;
}
function _applyMsgMcrGetJoinedRoomIdArray(data: Networks_Manager.ResponseMapping["MsgMcrGetJoinedRoomIdArray"]): void {
    MultiCustomRoom_Model_McrModel.setJoinedRoomIdArray(data.getRoomIdArray());
    Notifications_Dispatcher.dispatch("MsgMcrGetJoinedRoomIdArray", { msg: data });
}
function _onPushMsgMcrGetJoinedRoomIdArray(data: Networks_Manager.ResponseMapping["MsgMcrGetJoinedRoomIdArray"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMcrGetJoinedRoomIdArray(data);
    }
}

export async function reqMcrStartWar(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMcrStartWar"]>> {
    const res = await Networks_Manager.request("MsgMcrStartWar", c => {
        c.setRoomId(roomId);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMcrStartWar", { msg: res.data });
    }
    return res;
}
