import {
    Chat_Provider,
    Helpers_Misc,
    Networks_Manager,
    Networks_MessageCodes,
    Notifications_Dispatcher,
    Timer_TimerModel,
    type Chat_Constants,
} from "../internal.ts";

export function init(): void {
    Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgChatAddMessage,         callback : _onPushMsgChatAddMessage },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgChatDeleteMessage,      callback : _onPushMsgChatDeleteMessage },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgChatUpdateReadProgress, callback : _onPushMsgChatUpdateReadProgress },
    ], null);
}

export async function reqChatAddMessage(
    content     : string,
    toCategory  : Chat_Constants.ToCategoryId,
    toTarget    : number,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgChatAddMessage"]>> {
    const res = await Networks_Manager.request("MsgChatAddMessage", c => {
        c.setToCategory(toCategory);
        c.setToTarget(toTarget);
        c.setContent(content);
    });
    if (res.ok) {
        _applyMsgChatAddMessage(res.data);
    }
    return res;
}
function _applyMsgChatAddMessage(data: Networks_Manager.ResponseMapping["MsgChatAddMessage"]): void {
    Chat_Provider.updateOnAddMessage(Helpers_Misc.getExisted(data.getMessage()), true);
    Notifications_Dispatcher.dispatch("MsgChatAddMessage", { msg : data });
}
function _onPushMsgChatAddMessage(data: Networks_Manager.ResponseMapping["MsgChatAddMessage"]): void {
    if (!data.getErrorCode()) {
        _applyMsgChatAddMessage(data);
    }
}

export async function reqGetAllMessages(): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgChatGetAllMessages"]>> {
    const res = await Networks_Manager.request("MsgChatGetAllMessages", () => {}, {
        timeoutMs : 60_000,
    });
    if (res.ok) {
        Chat_Provider.setAllMessages(res.data.getMessageList());
        Notifications_Dispatcher.dispatch("MsgChatGetAllMessages", { msg : res.data });
    }
    return res;
}

export async function reqUpdateReadProgress(
    toCategory  : Chat_Constants.ToCategoryId,
    toTarget    : number,
    timestamp   = Timer_TimerModel.getServerTimestamp(),
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgChatUpdateReadProgress"]>> {
    const res = await Networks_Manager.request("MsgChatUpdateReadProgress", c => {
        const progress = c.createIfNotExistsProgress();
        progress.setToCategory(toCategory);
        progress.setToTarget(toTarget);
        progress.setTimestamp(timestamp);
    });
    if (res.ok) {
        _applyMsgChatUpdateReadProgress(res.data);
    }
    return res;
}
function _applyMsgChatUpdateReadProgress(data: Networks_Manager.ResponseMapping["MsgChatUpdateReadProgress"]): void {
    Chat_Provider.setReadProgress(Helpers_Misc.getExisted(data.getProgress()));
    Notifications_Dispatcher.dispatch("MsgChatUpdateReadProgress", { msg : data });
}
function _onPushMsgChatUpdateReadProgress(data: Networks_Manager.ResponseMapping["MsgChatUpdateReadProgress"]): void {
    if (!data.getErrorCode()) {
        _applyMsgChatUpdateReadProgress(data);
    }
}

export async function reqGetAllReadProgressList(): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgChatGetAllReadProgressList"]>> {
    const res = await Networks_Manager.request("MsgChatGetAllReadProgressList", () => {});
    if (res.ok) {
        Chat_Provider.resetAllReadProgress(res.data.getList());
        Notifications_Dispatcher.dispatch("MsgChatGetAllReadProgressList", { msg : res.data });
    }
    return res;
}

export async function reqChatDeleteMessage(messageId: number): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgChatDeleteMessage"]>> {
    const res = await Networks_Manager.request("MsgChatDeleteMessage", c => {
        c.setMessageId(messageId);
    });
    if (res.ok) {
        _applyMsgChatDeleteMessage(res.data);
    }
    return res;
}
function _applyMsgChatDeleteMessage(data: Networks_Manager.ResponseMapping["MsgChatDeleteMessage"]): void {
    Chat_Provider.updateOnDeleteMessage(Helpers_Misc.getExisted(data.getMessageId()));
    Notifications_Dispatcher.dispatch("MsgChatDeleteMessage", { msg : data });
}
function _onPushMsgChatDeleteMessage(data: Networks_Manager.ResponseMapping["MsgChatDeleteMessage"]): void {
    if (!data.getErrorCode()) {
        _applyMsgChatDeleteMessage(data);
    }
}
