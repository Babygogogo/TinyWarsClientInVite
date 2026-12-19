import {
    Networks_Manager,
    Notifications_Dispatcher,
    Networks_MessageCodes,
    Broadcasts_Provider,
} from "../internal.ts";
import type { LanguageText } from "../proto/schema/CommonProto/Structure/LanguageText.ts";

export function init(): void {
    Networks_Manager.addListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgBroadcastAddMessage,              callback : _onMsgBroadcastAddMessage },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgBroadcastDeleteMessage,           callback : _onMsgBroadcastDeleteMessage },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgBroadcastDoBroadcast,             callback : _onMsgBroadcastDoBroadcast },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgBroadcastGetAllMessageIdArray,    callback : _onMsgBroadcastGetAllMessageIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgBroadcastGetMessageData,          callback : _onMsgBroadcastGetMessageData },
    ], null);
}

export function reqBroadcastAddMessage(textList: LanguageText[], startTime: number, endTime: number): void {
    Networks_Manager.send({
        MsgBroadcastAddMessage : {
            c : {
                textList  : textList.map(v => v.toJson()),
                startTime : startTime,
                endTime   : endTime,
            }, 
        },
    });
}
function _onMsgBroadcastAddMessage(data: Networks_Manager.ResponseMapping["MsgBroadcastAddMessage"]): void {
    if (!data.getErrorCode()) {
        Notifications_Dispatcher.dispatch("MsgBroadcastAddMessage", { msg: data });
    }
}

export function reqBroadcastDeleteMessage(messageId: number): void {
    Networks_Manager.send({
        MsgBroadcastDeleteMessage : {
            c : {
                messageId,
            }, 
        },
    });
}
function _onMsgBroadcastDeleteMessage(data: Networks_Manager.ResponseMapping["MsgBroadcastDeleteMessage"]): void {
    if (!data.getErrorCode()) {
        Notifications_Dispatcher.dispatch("MsgBroadcastDeleteMessage", { msg: data });
    }
}

export function reqBroadcastDoBroadcast(): void {
    Networks_Manager.send({
        MsgBroadcastDoBroadcast : {
            c : {
            }, 
        },
    });
}
function _onMsgBroadcastDoBroadcast(data: Networks_Manager.ResponseMapping["MsgBroadcastDoBroadcast"]): void {
    if (!data.getErrorCode()) {
        Notifications_Dispatcher.dispatch("MsgBroadcastDoBroadcast", { msg: data });
    }
}

export function reqBroadcastGetAllMessageIdArray(): void {
    Networks_Manager.send({
        MsgBroadcastGetAllMessageIdArray : {
            c : {
            }, 
        }, 
    });
}
function _onMsgBroadcastGetAllMessageIdArray(data: Networks_Manager.ResponseMapping["MsgBroadcastGetAllMessageIdArray"]): void {
    if (!data.getErrorCode()) {
        Broadcasts_Provider.setAllMessageIdArray(data.getMessageIdArray());
        Notifications_Dispatcher.dispatch("MsgBroadcastGetAllMessageIdArray", { msg: data });
    }
}

export function reqBroadcastGetMessageData(messageId: number): void {
    Networks_Manager.send({
        MsgBroadcastGetMessageData : {
            c : {
                messageId,
            }, 
        }, 
    });
}
function _onMsgBroadcastGetMessageData(data: Networks_Manager.ResponseMapping["MsgBroadcastGetMessageData"]): void {
    if (data.getErrorCode()) {
        Broadcasts_Provider.updateOnFailedMsgBroadcastGetMessageData(data);
    } else {
        Broadcasts_Provider.updateOnMsgBroadcastGetMessageData(data);
        Notifications_Dispatcher.dispatch("MsgBroadcastGetMessageData", { msg: data });
    }
}
