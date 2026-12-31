import {
    Networks_Manager,
    Notifications_Dispatcher,
    ChangeLogs_Provider,
} from "../internal.ts";
import type { LanguageText } from "../proto/schema/CommonProto/Structure/LanguageText.ts";

export function init(): void {
    // Pure RPC; no push listeners required.
}

export async function reqChangeLogAddMessage(textList: LanguageText[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgChangeLogAddMessage"]>> {
    const res = await Networks_Manager.request("MsgChangeLogAddMessage", c => {
        c.setTextList(textList);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgChangeLogAddMessage", { msg: res.data });
    }
    return res;
}

export async function reqChangeLogModifyMessage(messageId: number, textList: LanguageText[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgChangeLogModifyMessage"]>> {
    const res = await Networks_Manager.request("MsgChangeLogModifyMessage", c => {
        c.setMessageId(messageId);
        c.setTextList(textList);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgChangeLogModifyMessage", { msg: res.data });
    }
    return res;
}

export async function reqChangeLogGetMessageList(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgChangeLogGetMessageList"]>> {
    const res = await Networks_Manager.request("MsgChangeLogGetMessageList", () => {}, options);
    if (res.ok) {
        ChangeLogs_Provider.setAllMessageList(res.data.getMessageList());
        Notifications_Dispatcher.dispatch("MsgChangeLogGetMessageList", { msg: res.data });
    }
    return res;
}
