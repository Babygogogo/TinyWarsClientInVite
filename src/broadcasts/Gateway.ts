import {
    Networks_Manager,
    Notifications_Dispatcher,
    Networks_MessageCodes,
    Broadcasts_Provider,
} from "../internal.ts";
import type { LanguageText } from "../proto/schema/CommonProto/Structure/LanguageText.ts";

export function init(): void {
    Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgBroadcastGetAllMessageIdArray, callback : _onPushMsgBroadcastGetAllMessageIdArray },
    ], null);
}

export async function reqBroadcastAddMessage(textList: LanguageText[], startTime: number, endTime: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgBroadcastAddMessage"]>> {
    const res = await Networks_Manager.request("MsgBroadcastAddMessage", c => {
        c.setTextList(textList);
        c.setStartTime(startTime);
        c.setEndTime(endTime);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgBroadcastAddMessage", { msg: res.data });
    }
    return res;
}

export async function reqBroadcastDeleteMessage(messageId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgBroadcastDeleteMessage"]>> {
    const res = await Networks_Manager.request("MsgBroadcastDeleteMessage", c => {
        c.setMessageId(messageId);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgBroadcastDeleteMessage", { msg: res.data });
    }
    return res;
}

export async function reqBroadcastDoBroadcast(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgBroadcastDoBroadcast"]>> {
    const res = await Networks_Manager.request("MsgBroadcastDoBroadcast", () => {}, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgBroadcastDoBroadcast", { msg: res.data });
    }
    return res;
}

export async function reqBroadcastGetAllMessageIdArray(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgBroadcastGetAllMessageIdArray"]>> {
    const res = await Networks_Manager.request("MsgBroadcastGetAllMessageIdArray", () => {}, options);
    if (res.ok) {
        _applyMsgBroadcastGetAllMessageIdArray(res.data);
    }
    return res;
}
function _applyMsgBroadcastGetAllMessageIdArray(data: Networks_Manager.ResponseMapping["MsgBroadcastGetAllMessageIdArray"]): void {
    Broadcasts_Provider.setAllMessageIdArray(data.getMessageIdArray());
    Notifications_Dispatcher.dispatch("MsgBroadcastGetAllMessageIdArray", { msg: data });
}
function _onPushMsgBroadcastGetAllMessageIdArray(data: Networks_Manager.ResponseMapping["MsgBroadcastGetAllMessageIdArray"]): void {
    if (!data.getErrorCode()) {
        _applyMsgBroadcastGetAllMessageIdArray(data);
    }
}

export async function reqBroadcastGetMessageDataArray(messageIdArray: readonly number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgBroadcastGetMessageDataArray"]>> {
    return Networks_Manager.request("MsgBroadcastGetMessageDataArray", c => {
        c.setMessageIdArray([...messageIdArray]);
    }, options);
}

export async function reqBroadcastGetMessageData(messageId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgBroadcastGetMessageData"]>> {
    const res = await Networks_Manager.request("MsgBroadcastGetMessageData", c => {
        c.setMessageId(messageId);
    }, options);
    if (res.ok) {
        Broadcasts_Provider.updateOnMsgBroadcastGetMessageData(res.data);
        Notifications_Dispatcher.dispatch("MsgBroadcastGetMessageData", { msg: res.data });
    }
    return res;
}
