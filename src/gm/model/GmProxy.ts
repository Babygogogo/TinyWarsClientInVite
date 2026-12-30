import {
    Networks_Manager,
    Notifications_Dispatcher,
    Networks_MessageCodes,
    Users_Model,
} from "../../internal.ts";
import type { UserPrivilege } from "../../proto/schema/CommonProto/User/UserPrivilege.ts";

export function init(): void {
    Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgGmSetUserPrivilege, callback : _onPushMsgGmSetUserPrivilege },
    ]);
}

export function reqGmDeleteMcrRoom(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgGmDeleteMcrRoom"]>> {
    return Networks_Manager.request("MsgGmDeleteMcrRoom", c => {
        c.setRoomId(roomId);
    }, options);
}
export function reqGmDeleteMfrRoom(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgGmDeleteMfrRoom"]>> {
    return Networks_Manager.request("MsgGmDeleteMfrRoom", c => {
        c.setRoomId(roomId);
    }, options);
}
export function reqGmDeleteMmrRoom(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgGmDeleteMmrRoom"]>> {
    return Networks_Manager.request("MsgGmDeleteMmrRoom", c => {
        c.setRoomId(roomId);
    }, options);
}
export function reqGmDeleteMrrRoom(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgGmDeleteMrrRoom"]>> {
    return Networks_Manager.request("MsgGmDeleteMrrRoom", c => {
        c.setRoomId(roomId);
    }, options);
}
export function reqGmDeleteCcrRoom(roomId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgGmDeleteCcrRoom"]>> {
    return Networks_Manager.request("MsgGmDeleteCcrRoom", c => {
        c.setRoomId(roomId);
    }, options);
}

export async function reqGmSetUserPrivilege(userId: number, userPrivilege: UserPrivilege, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgGmSetUserPrivilege"]>> {
    const res = await Networks_Manager.request("MsgGmSetUserPrivilege", c => {
        c.setUserId(userId);
        c.setUserPrivilege(userPrivilege);
    }, options);
    if (res.ok) {
        _applyMsgGmSetUserPrivilege(res.data);
    }
    return res;
}
function _applyMsgGmSetUserPrivilege(data: Networks_Manager.ResponseMapping["MsgGmSetUserPrivilege"]): void {
    Users_Model.updateOnMsgGmSetUserPrivilege(data);
    Notifications_Dispatcher.dispatch("MsgGmSetUserPrivilege", { msg: data });
}
function _onPushMsgGmSetUserPrivilege(data: Networks_Manager.ResponseMapping["MsgGmSetUserPrivilege"]): void {
    if (!data.getErrorCode()) {
        _applyMsgGmSetUserPrivilege(data);
    }
}

export async function reqGmAddUserMedal(userId: number, medalId: number, expireTimestamp: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgGmAddUserMedal"]>> {
    const res = await Networks_Manager.request("MsgGmAddUserMedal", c => {
        c.setUserId(userId);
        c.setMedalId(medalId);
        c.setExpireTimestamp(expireTimestamp);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgGmAddUserMedal", { msg: res.data });
    }
    return res;
}

export function reqGmUpdateReplayInfo(minReplayId: number, maxReplayId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgGmUpdateReplayInfo"]>> {
    return Networks_Manager.request("MsgGmUpdateReplayInfo", c => {
        c.setMinReplayId(minReplayId);
        c.setMaxReplayId(maxReplayId);
    }, Networks_Manager.mergeRpcRequestOptions({ timeoutMs : 120_000 }, options));
}
