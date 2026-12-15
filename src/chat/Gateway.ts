import {
    Chat_Provider,
    Helpers_Misc,
    Networks_Manager,
    Networks_MessageCodes,
    Notifications_Dispatcher,
    Timer_TimerModel,
    type Chat_Constants,
    type Egret_Egret,
} from "../internal.ts";

export function init(): void {
    Networks_Manager.addListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgChatAddMessage,               callback : _onMsgChatAddMessage },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgChatGetAllMessages,           callback : _onMsgChatGetAllMessages },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgChatUpdateReadProgress,       callback : _onMsgChatUpdateReadProgress },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgChatGetAllReadProgressList,   callback : _onMsgChatGetAllReadProgressList },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgChatDeleteMessage,            callback : _onMsgChatDeleteMessage },
    ], null);
}

export function reqChatAddMessage(
    content     : string,
    toCategory  : Chat_Constants.ToCategoryId,
    toTarget    : number,
): void {
    Networks_Manager.send({
        MsgChatAddMessage : {
            c : {
                toCategory : toCategory,
                toTarget   : toTarget,
                content    : content,
            },
        },
    });
}
function _onMsgChatAddMessage(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgChatAddMessage"]>): void {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        Chat_Provider.updateOnAddMessage(Helpers_Misc.getExisted(data.getMessage()), true);
        Notifications_Dispatcher.dispatch("MsgChatAddMessage", { msg : data });
    }
}

export function reqGetAllMessages(): void {
    Networks_Manager.send({ MsgChatGetAllMessages : { c : {} } });
}
function _onMsgChatGetAllMessages(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgChatGetAllMessages"]>): void {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        Chat_Provider.setAllMessages(data.getMessageList());
        Notifications_Dispatcher.dispatch("MsgChatGetAllMessages", { msg : data });
    }
}

export function reqUpdateReadProgress(
    toCategory  : Chat_Constants.ToCategoryId,
    toTarget    : number,
    timestamp   = Timer_TimerModel.getServerTimestamp(),
): void {
    Networks_Manager.send({
        MsgChatUpdateReadProgress : {
            c : {
                progress : {
                    toCategory : toCategory,
                    toTarget   : toTarget,
                    timestamp  : timestamp,
                },
            },
        },
    });
}
function _onMsgChatUpdateReadProgress(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgChatUpdateReadProgress"]>): void {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        Chat_Provider.setReadProgress(Helpers_Misc.getExisted(data.getProgress()));
        Notifications_Dispatcher.dispatch("MsgChatUpdateReadProgress", { msg : data });
    }
}

export function reqGetAllReadProgressList(): void {
    Networks_Manager.send({ MsgChatGetAllReadProgressList : { c : {} } });
}
function _onMsgChatGetAllReadProgressList(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgChatGetAllReadProgressList"]>): void {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        Chat_Provider.resetAllReadProgress(data.getList());
        Notifications_Dispatcher.dispatch("MsgChatGetAllReadProgressList", { msg : data });
    }
}

export function reqChatDeleteMessage(messageId: number): void {
    Networks_Manager.send({ MsgChatDeleteMessage : { c : { messageId : messageId } } });
}
function _onMsgChatDeleteMessage(e: Egret_Egret.Event<Networks_Manager.ResponseMapping["MsgChatDeleteMessage"]>): void {
    const data = Helpers_Misc.getExisted(e.data);
    if (!data.getErrorCode()) {
        Chat_Provider.updateOnDeleteMessage(Helpers_Misc.getExisted(data.getMessageId()));
        Notifications_Dispatcher.dispatch("MsgChatDeleteMessage", { msg : data });
    }
}
