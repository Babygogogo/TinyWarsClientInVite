import {
    Networks_Manager,
    Notifications_Dispatcher,
    Networks_MessageCodes,
    Common_Model_CommonModel,
} from "../../internal.ts";

export function init(): void {
    Networks_Manager.addListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgCommonError,                  callback : _onMsgCommonError },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgCommonGetServerStatus,        callback : _onMsgCommonGetServerStatus },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgCommonGetRankList,            callback : _onMsgCommonGetRankList },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgCommonGetCoStatistics,        callback : _onMsgCommonGetCoStatistics },
    ], null);
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
function _onMsgCommonError(data: Networks_Manager.ResponseMapping["MsgCommonError"]): void {
    // TODO: Handle common error message.
}

export function reqCommonGetServerStatus(): void {
    Networks_Manager.send({ MsgCommonGetServerStatus : { c : {} } });
}
function _onMsgCommonGetServerStatus(data: Networks_Manager.ResponseMapping["MsgCommonGetServerStatus"]): void {
    if (!data.getErrorCode()) {
        Notifications_Dispatcher.dispatch("MsgCommonGetServerStatus", { msg: data });
    }
}

export function reqGetRankList(): void {
    Networks_Manager.send({ MsgCommonGetRankList : { c : {} } });
}
function _onMsgCommonGetRankList(data: Networks_Manager.ResponseMapping["MsgCommonGetRankList"]): void {
    if (!data.getErrorCode()) {
        Common_Model_CommonModel.setMrwRankArray(data.getMrwRankDataArray());
        Notifications_Dispatcher.dispatch("MsgCommonGetRankList", { msg: data });
    }
}

export function reqCommonGetCoStatistics(): void {
    Networks_Manager.send({ MsgCommonGetCoStatistics : { c : {} } });
}
function _onMsgCommonGetCoStatistics(data: Networks_Manager.ResponseMapping["MsgCommonGetCoStatistics"]): void {
    if (!data.getErrorCode()) {
        Common_Model_CommonModel.setCoStatistics(data);
        Notifications_Dispatcher.dispatch("MsgCommonGetCoStatistics", { msg: data });
    }
}
