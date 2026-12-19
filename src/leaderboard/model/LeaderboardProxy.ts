import {
    Networks_Manager,
    Notifications_Dispatcher,
    Networks_MessageCodes,
    Leaderboard_Model_LeaderboardModel,
    type WarTypes_Constants,
} from "../../internal.ts";

export function init(): void {
    Networks_Manager.addListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgLbSpmOverallGetTopDataArray,  callback : _onMsgLbSpmOverallGetTopDataArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgLbSpmOverallGetRankInfo,      callback : _onMsgLbSpmOverallGetRankInfo },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgLbMrwGetRankIndex,            callback : _onMsgLbMrwGetRankIndex },
    ]);
}

export function reqLbSpmOverallGetTopDataArray(configVersion: string): void {
    Networks_Manager.send({
        MsgLbSpmOverallGetTopDataArray : {
            c : {
                configVersion : configVersion,
            }, 
        }, 
    });
}
function _onMsgLbSpmOverallGetTopDataArray(data: Networks_Manager.ResponseMapping["MsgLbSpmOverallGetTopDataArray"]): void {
    if (!data.getErrorCode()) {
        Leaderboard_Model_LeaderboardModel.updateOnMsgLbSpmOverallGetTopDataArray(data);
        Notifications_Dispatcher.dispatch("MsgLbSpmOverallGetTopDataArray", { msg: data });
    }
}

export function reqLbSpmOverallGetRankInfo(userId: number): void {
    Networks_Manager.send({
        MsgLbSpmOverallGetRankInfo : {
            c : {
                userId,
            }, 
        }, 
    });
}
function _onMsgLbSpmOverallGetRankInfo(data: Networks_Manager.ResponseMapping["MsgLbSpmOverallGetRankInfo"]): void {
    if (data.getErrorCode()) {
        Leaderboard_Model_LeaderboardModel.updateOnFailedMsgLbSpmOverallGetRankInfo(data);
    } else {
        Leaderboard_Model_LeaderboardModel.updateOnMsgLbSpmOverallGetRankInfo(data);
        Notifications_Dispatcher.dispatch("MsgLbSpmOverallGetRankInfo", { msg: data });
    }
}

export function reqLbMrwGetRankIndex(warType: WarTypes_Constants.WarTypeId, playersCountUnneutral: number, userId: number): void {
    Networks_Manager.send({
        MsgLbMrwGetRankIndex : {
            c : {
                warType,
                playersCountUnneutral,
                userId,
            }, 
        }, 
    });
}
function _onMsgLbMrwGetRankIndex(data: Networks_Manager.ResponseMapping["MsgLbMrwGetRankIndex"]): void {
    if (data.getErrorCode()) {
        Leaderboard_Model_LeaderboardModel.updateOnFailedMsgLbMrwGetRankIndex(data);
    } else {
        Leaderboard_Model_LeaderboardModel.updateOnMsgLbMrwGetRankIndex(data);
        Notifications_Dispatcher.dispatch("MsgLbMrwGetRankIndex", { msg: data });
    }
}
