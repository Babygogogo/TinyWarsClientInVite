import {
    Networks_Manager,
    Notifications_Dispatcher,
    Networks_MessageCodes,
    Users_Model,
} from "../../internal.ts";
import type { UserPrivilege } from "../../proto/schema/CommonProto/User/UserPrivilege.ts";

export function init(): void {
    Networks_Manager.addListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgGmSetUserPrivilege,               callback : _onMsgGmSetUserPrivilege },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgGmDeleteSpmAllScoreAndReplay,     callback : _onMsgGmDeleteSpmAllScoreAndReplay },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgGmAddUserMedal,                   callback : _onMsgGmAddUserMedal },
    ]);
}

export function reqGmDeleteMcrRoom(roomId: number): void {
    Networks_Manager.send({
        MsgGmDeleteMcrRoom : {
            c : {
                roomId : roomId,
            }, 
        }, 
    });
}
export function reqGmDeleteMfrRoom(roomId: number): void {
    Networks_Manager.send({
        MsgGmDeleteMfrRoom : {
            c : {
                roomId : roomId,
            }, 
        }, 
    });
}
export function reqGmDeleteMmrRoom(roomId: number): void {
    Networks_Manager.send({
        MsgGmDeleteMmrRoom : {
            c : {
                roomId : roomId,
            }, 
        }, 
    });
}
export function reqGmDeleteMrrRoom(roomId: number): void {
    Networks_Manager.send({
        MsgGmDeleteMrrRoom : {
            c : {
                roomId : roomId,
            }, 
        }, 
    });
}
export function reqGmDeleteCcrRoom(roomId: number): void {
    Networks_Manager.send({
        MsgGmDeleteCcrRoom : {
            c : {
                roomId : roomId,
            }, 
        }, 
    });
}

export function reqGmSetUserPrivilege(userId: number, userPrivilege: UserPrivilege): void {
    Networks_Manager.send({
        MsgGmSetUserPrivilege : {
            c : {
                userId        : userId,
                userPrivilege : userPrivilege.toJson(),
            }, 
        }, 
    });
}
async function _onMsgGmSetUserPrivilege(data: Networks_Manager.ResponseMapping["MsgGmSetUserPrivilege"]): Promise<void> {
    if (!data.getErrorCode()) {
        Users_Model.updateOnMsgGmSetUserPrivilege(data);
        Notifications_Dispatcher.dispatch("MsgGmSetUserPrivilege", { msg: data });
    }
}

export function reqGmDeleteSpmAllScoreAndReplay(): void {
    Networks_Manager.send({
        MsgGmDeleteSpmAllScoreAndReplay : {
            c : {
            }, 
        },
    });
}
function _onMsgGmDeleteSpmAllScoreAndReplay(data: Networks_Manager.ResponseMapping["MsgGmDeleteSpmAllScoreAndReplay"]): void {
    if (!data.getErrorCode()) {
        Notifications_Dispatcher.dispatch("MsgGmDeleteSpmAllScoreAndReplay", { msg: data });
    }
}

export function reqGmAddUserMedal(userId: number, medalId: number, expireTimestamp: number): void {
    Networks_Manager.send({
        MsgGmAddUserMedal : {
            c : {
                userId          : userId,
                medalId         : medalId,
                expireTimestamp : expireTimestamp,
            }, 
        },
    });
}
function _onMsgGmAddUserMedal(data: Networks_Manager.ResponseMapping["MsgGmAddUserMedal"]): void {
    if (!data.getErrorCode()) {
        Notifications_Dispatcher.dispatch("MsgGmAddUserMedal", { msg: data });
    }
}

export function reqGmUpdateReplayInfo(minReplayId: number, maxReplayId: number): void {
    Networks_Manager.send({
        MsgGmUpdateReplayInfo : {
            c : {
                minReplayId : minReplayId,
                maxReplayId : maxReplayId,
            }, 
        },
    });
}
