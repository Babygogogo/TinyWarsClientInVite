import {
    Helpers_Misc,
    Networks_Manager,
    Networks_MessageCodes,
    Notifications_Dispatcher,
    GameConfigs_Provider,
} from "../internal.ts";


export function init(): void {
    Networks_Manager.addListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgCommonLatestConfigVersion,    callback : _onMsgCommonLatestConfigVersion },
    ], null);
}

export function reqCommonLatestConfigVersion(): void {
    Networks_Manager.send({
        MsgCommonLatestConfigVersion : { c : {} },
    });
}
function _onMsgCommonLatestConfigVersion(data: Networks_Manager.ResponseMapping["MsgCommonLatestConfigVersion"]): void {
    if (!data.getErrorCode()) {
        GameConfigs_Provider.setLatestConfigVersion(Helpers_Misc.getExisted(data.getVersion()));
        Notifications_Dispatcher.dispatch("MsgCommonLatestConfigVersion", { msg: data });
    }
}
