import {
    Networks_Manager,
    Notifications_Dispatcher,
    Networks_MessageCodes,
    WatchWar_Model_WwModel,
} from "../../internal.ts";

export function init(): void {
    Networks_Manager.addListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMpwWatchGetRequestableWarIdArray,     callback : _onMsgMpwWatchGetRequestableWarIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMpwWatchGetOngoingWarIdArray,         callback : _onMsgMpwWatchGetOngoingWarIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMpwWatchGetRequestedWarIdArray,       callback : _onMsgMpwWatchGetRequestedWarIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMpwWatchGetWatchedWarIdArray,         callback : _onMsgMpwWatchGetWatchedWarIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMpwWatchMakeRequest,                  callback : _onMsgMpwWatchMakeRequest },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMpwWatchHandleRequest,                callback : _onMsgMpwWatchHandleRequest },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMpwWatchDeleteWatcher,                callback : _onMsgMpwWatchDeleteWatcher },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMpwWatchContinueWar,                  callback : _onMsgMpwWatchContinueWar },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMpwWatchGetIncomingInfo,              callback : _onMsgMpwWatchGetIncomingInfo },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgMpwWatchGetOutgoingInfo,              callback : _onMsgMpwWatchGetOutgoingInfo },
    ], null);
}

export function reqMpwWatchGetRequestableWarIdArray({ warId, coCategoryId, normalMapId, userId, playersCountUnneutral, warName }: {
    warId?                  : number | null;
    coCategoryId?           : number | null;
    normalMapId?            : number | null;
    userId?                 : number | null;
    playersCountUnneutral?  : number | null;
    warName?                : string | null;
}): void {
    Networks_Manager.send({
        MsgMpwWatchGetRequestableWarIdArray : {
            c : {
                warId                 : warId,
                coCategoryId          : coCategoryId,
                normalMapId           : normalMapId,
                userId                : userId,
                playersCountUnneutral : playersCountUnneutral,
                warName               : warName,
            },
        },
    });
}
function _onMsgMpwWatchGetRequestableWarIdArray(data: Networks_Manager.ResponseMapping["MsgMpwWatchGetRequestableWarIdArray"]): void {
    if (!data.getErrorCode()) {
        WatchWar_Model_WwModel.setRequestableWarIdArray(data.getWarIdArray());
        Notifications_Dispatcher.dispatch("MsgMpwWatchGetRequestableWarIdArray", { msg : data });
    }
}

export function reqMpwWatchGetOngoingWarIdArray(): void {
    Networks_Manager.send({
        MsgMpwWatchGetOngoingWarIdArray : {
            c : {
            },
        },
    });
}
function _onMsgMpwWatchGetOngoingWarIdArray(data: Networks_Manager.ResponseMapping["MsgMpwWatchGetOngoingWarIdArray"]): void {
    if (!data.getErrorCode()) {
        WatchWar_Model_WwModel.setOngoingWarIdArray(data.getWarIdArray());
        Notifications_Dispatcher.dispatch("MsgMpwWatchGetOngoingWarInfos", { msg : data });
    }
}

export function reqMpwWatchRequestedWarIdArray(): void {
    Networks_Manager.send({
        MsgMpwWatchGetRequestedWarIdArray : {
            c : {
            },
        },
    });
}
function _onMsgMpwWatchGetRequestedWarIdArray(data: Networks_Manager.ResponseMapping["MsgMpwWatchGetRequestedWarIdArray"]): void {
    if (!data.getErrorCode()) {
        WatchWar_Model_WwModel.setRequestedWarIdArray(data.getWarIdArray());
        Notifications_Dispatcher.dispatch("MsgMpwWatchGetRequestedWarIdArray", { msg : data });
    }
}

export function reqMpwWatchWatchedWarIdArray(): void {
    Networks_Manager.send({
        MsgMpwWatchGetWatchedWarIdArray : {
            c : {
            },
        },
    });
}
function _onMsgMpwWatchGetWatchedWarIdArray(data: Networks_Manager.ResponseMapping["MsgMpwWatchGetWatchedWarIdArray"]): void {
    if (!data.getErrorCode()) {
        WatchWar_Model_WwModel.setWatchedWarIdArray(data.getWarIdArray());
        Notifications_Dispatcher.dispatch("MsgMpwWatchGetWatchedWarInfos", { msg : data });
    }
}

export function reqWatchMakeRequest(warId: number, dstUserIds: number[]): void {
    Networks_Manager.send({
        MsgMpwWatchMakeRequest : {
            c : {
                warId      : warId,
                dstUserIds : dstUserIds,
            },
        },
    });
}
function _onMsgMpwWatchMakeRequest(data: Networks_Manager.ResponseMapping["MsgMpwWatchMakeRequest"]): void {
    if (!data.getErrorCode()) {
        Notifications_Dispatcher.dispatch("MsgMpwWatchMakeRequest", { msg : data });
    }
}

export function reqWatchHandleRequest(warId: number, acceptSrcUserIds: number[], declineSrcUserIds: number[]): void {
    Networks_Manager.send({
        MsgMpwWatchHandleRequest : {
            c : {
                warId             : warId,
                acceptSrcUserIds  : acceptSrcUserIds,
                declineSrcUserIds : declineSrcUserIds,
            },
        },
    });
}
function _onMsgMpwWatchHandleRequest(data: Networks_Manager.ResponseMapping["MsgMpwWatchHandleRequest"]): void {
    if (!data.getErrorCode()) {
        Notifications_Dispatcher.dispatch("MsgMpwWatchHandleRequest", { msg : data });
    }
}

export function reqWatchDeleteWatcher(warId: number, watcherUserIds: number[]): void {
    Networks_Manager.send({
        MsgMpwWatchDeleteWatcher : {
            c : {
                warId          : warId,
                watcherUserIds : watcherUserIds,
            },
        },
    });
}
function _onMsgMpwWatchDeleteWatcher(data: Networks_Manager.ResponseMapping["MsgMpwWatchDeleteWatcher"]): void {
    if (!data.getErrorCode()) {
        Notifications_Dispatcher.dispatch("MsgMpwWatchDeleteWatcher", { msg : data });
    }
}

export function reqWatchContinueWar(warId: number): void {
    Networks_Manager.send({
        MsgMpwWatchContinueWar : {
            c : {
                warId : warId,
            },
        },
    });
}
async function _onMsgMpwWatchContinueWar(data: Networks_Manager.ResponseMapping["MsgMpwWatchContinueWar"]): Promise<void> {
    if (data.getErrorCode()) {
        WatchWar_Model_WwModel.updateOnFailedMsgMpwWatchContinueWar(data);
    } else {
        await WatchWar_Model_WwModel.updateOnMsgMpwWatchContinueWar(data);
        Notifications_Dispatcher.dispatch("MsgMpwWatchContinueWar", { msg : data });
    }
}

export function reqMpwWatchGetIncomingInfo(warId: number): void {
    Networks_Manager.send({
        MsgMpwWatchGetIncomingInfo : {
            c : {
                warId : warId,
            },
        },
    });
}
function _onMsgMpwWatchGetIncomingInfo(data: Networks_Manager.ResponseMapping["MsgMpwWatchGetIncomingInfo"]): void {
    if (data.getErrorCode()) {
        WatchWar_Model_WwModel.updateOnFailedMpwWatchGetIncomingInfo(data);
    } else {
        WatchWar_Model_WwModel.updateOnMsgMpwWatchGetIncomingInfo(data);
        Notifications_Dispatcher.dispatch("MsgMpwWatchGetIncomingInfo", { msg : data });
    }
}

export function reqMpwWatchGetOutgoingInfo(warId: number): void {
    Networks_Manager.send({
        MsgMpwWatchGetOutgoingInfo : {
            c : {
                warId : warId,
            },
        },
    });
}
function _onMsgMpwWatchGetOutgoingInfo(data: Networks_Manager.ResponseMapping["MsgMpwWatchGetOutgoingInfo"]): void {
    if (data.getErrorCode()) {
        WatchWar_Model_WwModel.updateOnFailedMpwWatchGetOutgoingInfo(data);
    } else {
        WatchWar_Model_WwModel.updateOnMsgMpwWatchGetOutgoingInfo(data);
        Notifications_Dispatcher.dispatch("MsgMpwWatchGetOutgoingInfo", { msg : data });
    }
}
