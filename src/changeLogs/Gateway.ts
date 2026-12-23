import {
    Networks_Manager,
    Notifications_Dispatcher,
    Networks_MessageCodes,
    ChangeLogs_Provider,
} from "../internal.ts";
import type { LanguageText } from "../proto/schema/CommonProto/Structure/LanguageText.ts";

export function init(): void {
    Networks_Manager.addListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgChangeLogAddMessage,         callback : _onMsgChangeLogAddMessage },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgChangeLogModifyMessage,      callback : _onMsgChangeLogModifyMessage },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgChangeLogGetMessageList,     callback : _onMsgChangeLogGetMessageList },
    ], null);
}

export function reqChangeLogAddMessage(textList: LanguageText[]): void {
    Networks_Manager.send({
        MsgChangeLogAddMessage : {
            c : {
                textList : textList.map(v => v.toJson()),
            },
        },
    });
}
function _onMsgChangeLogAddMessage(data: Networks_Manager.ResponseMapping["MsgChangeLogAddMessage"]): void {
    if (!data.getErrorCode()) {
        Notifications_Dispatcher.dispatch("MsgChangeLogAddMessage", { msg: data });
    }
}

export function reqChangeLogModifyMessage(messageId: number, textList: LanguageText[]): void {
    Networks_Manager.send({
        MsgChangeLogModifyMessage : {
            c : {
                messageId : messageId,
                textList  : textList.map(v => v.toJson()),
            },
        },
    });
}
function _onMsgChangeLogModifyMessage(data: Networks_Manager.ResponseMapping["MsgChangeLogModifyMessage"]): void {
    if (!data.getErrorCode()) {
        Notifications_Dispatcher.dispatch("MsgChangeLogModifyMessage", { msg: data });
    }
}

export function reqChangeLogGetMessageList(): void {
    Networks_Manager.send({
        MsgChangeLogGetMessageList : {
            c : {
            },
        },
    });
}
function _onMsgChangeLogGetMessageList(data: Networks_Manager.ResponseMapping["MsgChangeLogGetMessageList"]): void {
    if (!data.getErrorCode()) {
        ChangeLogs_Provider.setAllMessageList(data.getMessageList());
        Notifications_Dispatcher.dispatch("MsgChangeLogGetMessageList", { msg: data });
    }
}
