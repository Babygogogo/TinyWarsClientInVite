import {
    Networks_Manager,
    Notifications_Dispatcher,
    Networks_MessageCodes,
    CoopCustomRoom_Model_CcrModel,
} from "../../internal.ts";
import type { C as CcrCreateRoomRequest } from "../../proto/schema/CommonProto/NetMessage/MsgCcrCreateRoom/C.ts";
import type { C as CcrSetSelfSettingsRequest } from "../../proto/schema/CommonProto/NetMessage/MsgCcrSetSelfSettings/C.ts";

export function init(): void {
    Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgCcrDeleteRoom,           callback : _onPushMsgCcrDeleteRoom },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgCcrExitRoom,             callback : _onPushMsgCcrExitRoom },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgCcrGetJoinedRoomIdArray, callback : _onPushMsgCcrGetJoinedRoomIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgCcrGetRoomPlayerInfo,    callback : _onPushMsgCcrGetRoomPlayerInfo },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgCcrGetRoomStaticInfo,    callback : _onPushMsgCcrGetRoomStaticInfo },
    ], null);
}

export async function reqCreateRoom(param: CcrCreateRoomRequest, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCcrCreateRoom"]>> {
    const res = await Networks_Manager.request("MsgCcrCreateRoom", param, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgCcrCreateRoom", { msg: res.data });
    }
    return res;
}

export async function reqCcrJoinRoom(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCcrJoinRoom"]>> {
    const res = await Networks_Manager.request("MsgCcrJoinRoom", c => {
        c.setRoomId(roomId);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgCcrJoinRoom", { msg: res.data });
    }
    return res;
}

export async function reqCcrDeleteRoom(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCcrDeleteRoom"]>> {
    const res = await Networks_Manager.request("MsgCcrDeleteRoom", c => {
        c.setRoomId(roomId);
    }, options);
    if (res.ok) {
        _applyMsgCcrDeleteRoom(res.data);
    }
    return res;
}
function _applyMsgCcrDeleteRoom(data: Networks_Manager.ResponseMapping["MsgCcrDeleteRoom"]): void {
    Notifications_Dispatcher.dispatch("MsgCcrDeleteRoom", { msg: data });
}
function _onPushMsgCcrDeleteRoom(data: Networks_Manager.ResponseMapping["MsgCcrDeleteRoom"]): void {
    if (!data.getErrorCode()) {
        _applyMsgCcrDeleteRoom(data);
    }
}

export async function reqCcrExitRoom(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCcrExitRoom"]>> {
    const res = await Networks_Manager.request("MsgCcrExitRoom", c => {
        c.setRoomId(roomId);
    }, options);
    if (res.ok) {
        _applyMsgCcrExitRoom(res.data);
    }
    return res;
}
function _applyMsgCcrExitRoom(data: Networks_Manager.ResponseMapping["MsgCcrExitRoom"]): void {
    Notifications_Dispatcher.dispatch("MsgCcrExitRoom", { msg: data });
}
function _onPushMsgCcrExitRoom(data: Networks_Manager.ResponseMapping["MsgCcrExitRoom"]): void {
    if (!data.getErrorCode()) {
        _applyMsgCcrExitRoom(data);
    }
}

export async function reqCcrDeletePlayer(roomId: number, playerIndex: number, forbidReentrance: boolean, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCcrDeletePlayer"]>> {
    const res = await Networks_Manager.request("MsgCcrDeletePlayer", c => {
        c.setRoomId(roomId);
        c.setPlayerIndex(playerIndex);
        c.setForbidReentrance(forbidReentrance);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgCcrDeletePlayer", { msg: res.data });
    }
    return res;
}

export async function reqCcrAddDummy(roomId: number, playerIndex: number, coId: number, unitAndTileSkinId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCcrAddDummy"]>> {
    const res = await Networks_Manager.request("MsgCcrAddDummy", c => {
        c.setRoomId(roomId);
        c.setPlayerIndex(playerIndex);
        c.setCoId(coId);
        c.setUnitAndTileSkinId(unitAndTileSkinId);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgCcrAddDummy", { msg: res.data });
    }
    return res;
}

export async function reqCcrSetDummySettings(roomId: number, playerIndex: number, coId: number, unitAndTileSkinId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCcrSetDummySettings"]>> {
    const res = await Networks_Manager.request("MsgCcrSetDummySettings", c => {
        c.setRoomId(roomId);
        c.setPlayerIndex(playerIndex);
        c.setCoId(coId);
        c.setUnitAndTileSkinId(unitAndTileSkinId);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgCcrSetDummySettings", { msg: res.data });
    }
    return res;
}

export async function reqCcrInvite(roomId: number, userIdArray: number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCcrInvite"]>> {
    const res = await Networks_Manager.request("MsgCcrInvite", c => {
        c.setRoomId(roomId);
        c.setUserIdArray(userIdArray);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgCcrInvite", { msg: res.data });
    }
    return res;
}

export async function reqCcrSetReady(roomId: number, isReady: boolean, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCcrSetReady"]>> {
    const res = await Networks_Manager.request("MsgCcrSetReady", c => {
        c.setRoomId(roomId);
        c.setIsReady(isReady);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgCcrSetReady", { msg: res.data });
    }
    return res;
}

export async function reqCcrSetSelfSettings(data: CcrSetSelfSettingsRequest, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCcrSetSelfSettings"]>> {
    const res = await Networks_Manager.request("MsgCcrSetSelfSettings", data, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgCcrSetSelfSettings", { msg: res.data });
    }
    return res;
}

export async function reqCcrGetRoomStaticInfoArray(roomIdArray: readonly number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCcrGetRoomStaticInfoArray"]>> {
    return Networks_Manager.request("MsgCcrGetRoomStaticInfoArray", c => {
        c.setRoomIdArray([...roomIdArray]);
    }, options);
}

export async function reqCcrGetRoomPlayerInfoArray(roomIdArray: readonly number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCcrGetRoomPlayerInfoArray"]>> {
    return Networks_Manager.request("MsgCcrGetRoomPlayerInfoArray", c => {
        c.setRoomIdArray([...roomIdArray]);
    }, options);
}

export async function reqCcrGetRoomStaticInfo(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCcrGetRoomStaticInfo"]>> {
    const res = await Networks_Manager.request("MsgCcrGetRoomStaticInfo", c => {
        c.setRoomId(roomId);
    }, options);
    if (res.ok) {
        await _applyMsgCcrGetRoomStaticInfo(res.data);
    }
    return res;
}
async function _applyMsgCcrGetRoomStaticInfo(data: Networks_Manager.ResponseMapping["MsgCcrGetRoomStaticInfo"]): Promise<void> {
    await CoopCustomRoom_Model_CcrModel.updateOnMsgCcrGetRoomStaticInfo(data);
    Notifications_Dispatcher.dispatch("MsgCcrGetRoomStaticInfo", { msg: data });
}
async function _onPushMsgCcrGetRoomStaticInfo(data: Networks_Manager.ResponseMapping["MsgCcrGetRoomStaticInfo"]): Promise<void> {
    if (!data.getErrorCode()) {
        await _applyMsgCcrGetRoomStaticInfo(data);
    }
}

export async function reqCcrGetRoomPlayerInfo(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCcrGetRoomPlayerInfo"]>> {
    const res = await Networks_Manager.request("MsgCcrGetRoomPlayerInfo", c => {
        c.setRoomId(roomId);
    }, options);
    if (res.ok) {
        _applyMsgCcrGetRoomPlayerInfo(res.data);
    }
    return res;
}
function _applyMsgCcrGetRoomPlayerInfo(data: Networks_Manager.ResponseMapping["MsgCcrGetRoomPlayerInfo"]): void {
    CoopCustomRoom_Model_CcrModel.updateOnMsgCcrGetRoomPlayerInfo(data);
    Notifications_Dispatcher.dispatch("MsgCcrGetRoomPlayerInfo", { msg: data });
}
function _onPushMsgCcrGetRoomPlayerInfo(data: Networks_Manager.ResponseMapping["MsgCcrGetRoomPlayerInfo"]): void {
    if (!data.getErrorCode()) {
        _applyMsgCcrGetRoomPlayerInfo(data);
    }
}

export async function reqCcrGetJoinableRoomIdArray(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCcrGetJoinableRoomIdArray"]>> {
    const res = await Networks_Manager.request("MsgCcrGetJoinableRoomIdArray", () => {}, options);
    if (res.ok) {
        CoopCustomRoom_Model_CcrModel.setJoinableRoomIdArray(res.data.getRoomIdArray());
        Notifications_Dispatcher.dispatch("MsgCcrGetJoinableRoomIdArray", { msg: res.data });
    }
    return res;
}

export async function reqCcrGetJoinedRoomIdArray(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCcrGetJoinedRoomIdArray"]>> {
    const res = await Networks_Manager.request("MsgCcrGetJoinedRoomIdArray", () => {}, options);
    if (res.ok) {
        _applyMsgCcrGetJoinedRoomIdArray(res.data);
    }
    return res;
}
function _applyMsgCcrGetJoinedRoomIdArray(data: Networks_Manager.ResponseMapping["MsgCcrGetJoinedRoomIdArray"]): void {
    CoopCustomRoom_Model_CcrModel.setJoinedRoomIdArray(data.getRoomIdArray());
    Notifications_Dispatcher.dispatch("MsgCcrGetJoinedRoomIdArray", { msg: data });
}
function _onPushMsgCcrGetJoinedRoomIdArray(data: Networks_Manager.ResponseMapping["MsgCcrGetJoinedRoomIdArray"]): void {
    if (!data.getErrorCode()) {
        _applyMsgCcrGetJoinedRoomIdArray(data);
    }
}

export async function reqCcrStartWar(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgCcrStartWar"]>> {
    const res = await Networks_Manager.request("MsgCcrStartWar", c => {
        c.setRoomId(roomId);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgCcrStartWar", { msg: res.data });
    }
    return res;
}
