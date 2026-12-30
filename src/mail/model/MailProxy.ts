import {
    Networks_Manager,
    Notifications_Dispatcher,
    Helpers_Misc,
    Networks_MessageCodes,
    Mail_Model_MailModel,
} from "../../internal.ts";

export function init(): void {
    Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMailGetAllMailArray, callback : _onPushMsgMailGetAllMailArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMailGetMail,         callback : _onPushMsgMailGetMail },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMailDeleteMail,      callback : _onPushMsgMailDeleteMail },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMailSetIsNew,        callback : _onPushMsgMailSetIsNew },
    ], null);
}

function _onPushMsgMailGetAllMailArray(data: Networks_Manager.ResponseMapping["MsgMailGetAllMailArray"]): void {
    Mail_Model_MailModel.resetAllMailDataArray(data.getMailFullDataArray());
    Notifications_Dispatcher.dispatch("MsgMailGetAllMailArray", { msg: data });
}

function _onPushMsgMailGetMail(data: Networks_Manager.ResponseMapping["MsgMailGetMail"]): void {
    Mail_Model_MailModel.updateOnMsgMailGetMail(Helpers_Misc.getExisted(data.getMailFullData()));
    Notifications_Dispatcher.dispatch("MsgMailGetMail", { msg: data });
}

export async function reqMailDeleteMail(mailId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMailDeleteMail"]>> {
    const res = await Networks_Manager.request("MsgMailDeleteMail", c => {
        c.setMailId(mailId);
    }, options);
    if (res.ok) {
        _applyMsgMailDeleteMail(res.data);
    }
    return res;
}
function _applyMsgMailDeleteMail(data: Networks_Manager.ResponseMapping["MsgMailDeleteMail"]): void {
    Mail_Model_MailModel.updateOnMsgMailDeleteMail(Helpers_Misc.getExisted(data.getMailId()));
    Notifications_Dispatcher.dispatch("MsgMailDeleteMail", { msg: data });
}
function _onPushMsgMailDeleteMail(data: Networks_Manager.ResponseMapping["MsgMailDeleteMail"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMailDeleteMail(data);
    }
}

export async function reqMailSetIsNew(mailId: number, isNew: boolean, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMailSetIsNew"]>> {
    const res = await Networks_Manager.request("MsgMailSetIsNew", c => {
        c.setMailId(mailId);
        c.setIsNew(isNew);
    }, options);
    if (res.ok) {
        _applyMsgMailSetIsNew(res.data);
    }
    return res;
}
function _applyMsgMailSetIsNew(data: Networks_Manager.ResponseMapping["MsgMailSetIsNew"]): void {
    Mail_Model_MailModel.updateOnMsgMailSetIsNew(data);
    Notifications_Dispatcher.dispatch("MsgMailSetIsNew", { msg: data });
}
function _onPushMsgMailSetIsNew(data: Networks_Manager.ResponseMapping["MsgMailSetIsNew"]): void {
    if (!data.getErrorCode()) {
        _applyMsgMailSetIsNew(data);
    }
}
