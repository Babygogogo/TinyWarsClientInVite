import {
    Lobby_BadgeController,
    Networks_Manager,
    Networks_MessageCodes,
} from "../../internal.ts";

let _removePushListeners: (() => void) | null = null;

export function init(): void {
    _removePushListeners?.();
    _removePushListeners = Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgLobbyGetBadgeSummary, callback : _onPushMsgLobbyGetBadgeSummary },
    ], null);
}

export function resetForTest(): void {
    _removePushListeners?.();
    _removePushListeners = null;
}

export async function reqLobbyGetBadgeSummary(
    options?: Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgLobbyGetBadgeSummary"]>> {
    if ((options?.silentErrorToast === true) && (!Networks_Manager.isConnected())) {
        return {
            ok     : false,
            reason : "notConnected",
        };
    }

    const requestGeneration = Lobby_BadgeController.getGeneration();
    const res = await Networks_Manager.request("MsgLobbyGetBadgeSummary", () => {}, options);
    if (res.ok && (requestGeneration === Lobby_BadgeController.getGeneration())) {
        Lobby_BadgeController.applyServerResponse(res.data);
    }
    return res;
}

function _onPushMsgLobbyGetBadgeSummary(data: Networks_Manager.ResponseMapping["MsgLobbyGetBadgeSummary"]): void {
    if (!data.getErrorCode()) {
        Lobby_BadgeController.applyServerResponse(data);
    }
}
