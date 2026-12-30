import {
    Networks_Manager,
    Notifications_Dispatcher,
    Networks_MessageCodes,
    MultiFreeRoom_Model_MfrModel,
} from "../../internal.ts";
import type { C as MfrCreateRoomRequest } from "../../proto/schema/CommonProto/NetMessage/MsgMfrCreateRoom/C.ts";
import type { C as MfrSetSelfSettingsRequest } from "../../proto/schema/CommonProto/NetMessage/MsgMfrSetSelfSettings/C.ts";

export function init(): void {
    Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMfrDeleteRoom,           callback : _onPushMsgMfrDeleteRoom },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMfrExitRoom,             callback : _onPushMsgMfrExitRoom },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMfrGetJoinedRoomIdArray, callback : _onPushMsgMfrGetJoinedRoomIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMfrGetRoomPlayerInfo,    callback : _onPushMsgMfrGetRoomPlayerInfo },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMfrGetRoomStaticInfo,    callback : _onPushMsgMfrGetRoomStaticInfo },
    ], null);
}

export async function reqCreateRoom(param: MfrCreateRoomRequest, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMfrCreateRoom"]>> {
    const res = await Networks_Manager.request("MsgMfrCreateRoom", param, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 60_000 }, options));
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMfrCreateRoom", { msg: res.data });
    }
    return res;
}

export async function reqMfrJoinRoom(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMfrJoinRoom"]>> {
    const res = await Networks_Manager.request("MsgMfrJoinRoom", c => {
        c.setRoomId(roomId);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMfrJoinRoom", { msg: res.data });
    }
    return res;
}

export async function reqMfrDeleteRoom(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMfrDeleteRoom"]>> {
    const res = await Networks_Manager.request("MsgMfrDeleteRoom", c => {
        c.setRoomId(roomId);
    }, options);
    if (res.ok) {
        _applyMsgMfrDeleteRoom(res.data);
    }
    return res;
}
function _applyMsgMfrDeleteRoom(data: Networks_Manager.ResponseMapping["MsgMfrDeleteRoom"]): void {
    Notifications_Dispatcher.dispatch("MsgMfrDeleteRoom", { msg: data });
}
function _onPushMsgMfrDeleteRoom(data: Networks_Manager.ResponseMapping["MsgMfrDeleteRoom"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMfrDeleteRoom(data);
    }
}

export async function reqMfrExitRoom(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMfrExitRoom"]>> {
    const res = await Networks_Manager.request("MsgMfrExitRoom", c => {
        c.setRoomId(roomId);
    }, options);
    if (res.ok) {
        _applyMsgMfrExitRoom(res.data);
    }
    return res;
}
function _applyMsgMfrExitRoom(data: Networks_Manager.ResponseMapping["MsgMfrExitRoom"]): void {
    Notifications_Dispatcher.dispatch("MsgMfrExitRoom", { msg: data });
}
function _onPushMsgMfrExitRoom(data: Networks_Manager.ResponseMapping["MsgMfrExitRoom"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMfrExitRoom(data);
    }
}

export async function reqMfrDeletePlayer(roomId: number, playerIndex: number, forbidReentrance: boolean, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMfrDeletePlayer"]>> {
    const res = await Networks_Manager.request("MsgMfrDeletePlayer", c => {
        c.setRoomId(roomId);
        c.setPlayerIndex(playerIndex);
        c.setForbidReentrance(forbidReentrance);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMfrDeletePlayer", { msg: res.data });
    }
    return res;
}

export async function reqMfrAddDummy(roomId: number, playerIndex: number, coId: number, unitAndTileSkinId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMfrAddDummy"]>> {
    const res = await Networks_Manager.request("MsgMfrAddDummy", c => {
        c.setRoomId(roomId);
        c.setPlayerIndex(playerIndex);
        c.setCoId(coId);
        c.setUnitAndTileSkinId(unitAndTileSkinId);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMfrAddDummy", { msg: res.data });
    }
    return res;
}

export async function reqMfrSetDummySettings(roomId: number, playerIndex: number, coId: number, unitAndTileSkinId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMfrSetDummySettings"]>> {
    const res = await Networks_Manager.request("MsgMfrSetDummySettings", c => {
        c.setRoomId(roomId);
        c.setPlayerIndex(playerIndex);
        c.setCoId(coId);
        c.setUnitAndTileSkinId(unitAndTileSkinId);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMfrSetDummySettings", { msg: res.data });
    }
    return res;
}

export async function reqMfrInvite(roomId: number, userIdArray: number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMfrInvite"]>> {
    const res = await Networks_Manager.request("MsgMfrInvite", c => {
        c.setRoomId(roomId);
        c.setUserIdArray(userIdArray);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMfrInvite", { msg: res.data });
    }
    return res;
}

export async function reqMfrSetReady(roomId: number, isReady: boolean, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMfrSetReady"]>> {
    const res = await Networks_Manager.request("MsgMfrSetReady", c => {
        c.setRoomId(roomId);
        c.setIsReady(isReady);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMfrSetReady", { msg: res.data });
    }
    return res;
}

export async function reqMfrSetSelfSettings(data: MfrSetSelfSettingsRequest, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMfrSetSelfSettings"]>> {
    const res = await Networks_Manager.request("MsgMfrSetSelfSettings", data, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMfrSetSelfSettings", { msg: res.data });
    }
    return res;
}

export async function reqMfrGetRoomStaticInfoArray(roomIdArray: readonly number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMfrGetRoomStaticInfoArray"]>> {
    return Networks_Manager.request("MsgMfrGetRoomStaticInfoArray", c => {
        c.setRoomIdArray([...roomIdArray]);
    }, options);
}

export async function reqMfrGetRoomPlayerInfoArray(roomIdArray: readonly number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMfrGetRoomPlayerInfoArray"]>> {
    return Networks_Manager.request("MsgMfrGetRoomPlayerInfoArray", c => {
        c.setRoomIdArray([...roomIdArray]);
    }, options);
}

export async function reqMfrGetRoomStaticInfo(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMfrGetRoomStaticInfo"]>> {
    const res = await Networks_Manager.request("MsgMfrGetRoomStaticInfo", c => {
        c.setRoomId(roomId);
    }, options);
    if (res.ok) {
        await _applyMsgMfrGetRoomStaticInfo(res.data);
    }
    return res;
}
async function _applyMsgMfrGetRoomStaticInfo(data: Networks_Manager.ResponseMapping["MsgMfrGetRoomStaticInfo"]): Promise<void> {
    await MultiFreeRoom_Model_MfrModel.updateOnMsgMfrGetRoomStaticInfo(data);
    Notifications_Dispatcher.dispatch("MsgMfrGetRoomStaticInfo", { msg: data });
}
async function _onPushMsgMfrGetRoomStaticInfo(data: Networks_Manager.ResponseMapping["MsgMfrGetRoomStaticInfo"]): Promise<void> {
    if (!data.getErrorCode()) {
        await _applyMsgMfrGetRoomStaticInfo(data);
    }
}

export async function reqMfrGetRoomPlayerInfo(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMfrGetRoomPlayerInfo"]>> {
    const res = await Networks_Manager.request("MsgMfrGetRoomPlayerInfo", c => {
        c.setRoomId(roomId);
    }, options);
    if (res.ok) {
        _applyMsgMfrGetRoomPlayerInfo(res.data);
    }
    return res;
}
function _applyMsgMfrGetRoomPlayerInfo(data: Networks_Manager.ResponseMapping["MsgMfrGetRoomPlayerInfo"]): void {
    MultiFreeRoom_Model_MfrModel.updateOnMsgMfrGetRoomPlayerInfo(data);
    Notifications_Dispatcher.dispatch("MsgMfrGetRoomPlayerInfo", { msg: data });
}
function _onPushMsgMfrGetRoomPlayerInfo(data: Networks_Manager.ResponseMapping["MsgMfrGetRoomPlayerInfo"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMfrGetRoomPlayerInfo(data);
    }
}

export async function reqMfrGetJoinableRoomIdArray(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMfrGetJoinableRoomIdArray"]>> {
    const res = await Networks_Manager.request("MsgMfrGetJoinableRoomIdArray", () => {}, options);
    if (res.ok) {
        MultiFreeRoom_Model_MfrModel.setJoinableRoomIdArray(res.data.getRoomIdArray());
        Notifications_Dispatcher.dispatch("MsgMfrGetJoinableRoomIdArray", { msg: res.data });
    }
    return res;
}

export async function reqMfrGetJoinedRoomIdArray(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMfrGetJoinedRoomIdArray"]>> {
    const res = await Networks_Manager.request("MsgMfrGetJoinedRoomIdArray", () => {}, options);
    if (res.ok) {
        _applyMsgMfrGetJoinedRoomIdArray(res.data);
    }
    return res;
}
function _applyMsgMfrGetJoinedRoomIdArray(data: Networks_Manager.ResponseMapping["MsgMfrGetJoinedRoomIdArray"]): void {
    MultiFreeRoom_Model_MfrModel.setJoinedRoomIdArray(data.getRoomIdArray());
    Notifications_Dispatcher.dispatch("MsgMfrGetJoinedRoomIdArray", { msg: data });
}
function _onPushMsgMfrGetJoinedRoomIdArray(data: Networks_Manager.ResponseMapping["MsgMfrGetJoinedRoomIdArray"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMfrGetJoinedRoomIdArray(data);
    }
}

export async function reqMfrStartWar(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMfrStartWar"]>> {
    const res = await Networks_Manager.request("MsgMfrStartWar", c => {
        c.setRoomId(roomId);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgMfrStartWar", { msg: res.data });
    }
    return res;
}
