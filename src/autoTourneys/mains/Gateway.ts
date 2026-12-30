import {
    Networks_Manager,
    Notifications_Dispatcher,
    Networks_MessageCodes,
    AutoTourneys_Mains_Provider,
} from "../../internal.ts";
import type { InitialBracket } from "../../proto/schema/CommonProto/NetMessage/MsgAtSetInitialBrackets/InitialBracket.ts";
import type { SimpleMapInfo } from "../../proto/schema/CommonProto/NetMessage/MsgAtSetMapPool/SimpleMapInfo.ts";
import type { LanguageText } from "../../proto/schema/CommonProto/Structure/LanguageText.ts";

export function init(): void {
    Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgAtGetGlobalSettings,   callback : _onPushMsgAtGetGlobalSettings },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgAtGetPhaseInfo,        callback : _onPushMsgAtGetPhaseInfo },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgAtGetRegistrationInfo, callback : _onPushMsgAtGetRegistrationInfo },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgAtGetTourneyInfo,      callback : _onPushMsgAtGetTourneyInfo },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgAtGetFullMapInfo,      callback : _onPushMsgAtGetFullMapInfo },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgAtGetFullBracketInfo,  callback : _onPushMsgAtGetFullBracketInfo },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgAtGetUserArray,        callback : _onPushMsgAtGetUserArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgAtRegister,            callback : _onPushMsgAtRegister },
    ]);
}

export async function reqAtGetGlobalSettings(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtGetGlobalSettings"]>> {
    const res = await Networks_Manager.request("MsgAtGetGlobalSettings", () => {}, options);
    if (res.ok) {
        _applyMsgAtGetGlobalSettings(res.data);
    }
    return res;
}
function _applyMsgAtGetGlobalSettings(data: Networks_Manager.ResponseMapping["MsgAtGetGlobalSettings"]): void {
    AutoTourneys_Mains_Provider.updateOnMsgAtGetGlobalSettings(data);
    Notifications_Dispatcher.dispatch("MsgAtGetGlobalSettings", { msg : data });
}
function _onPushMsgAtGetGlobalSettings(data: Networks_Manager.ResponseMapping["MsgAtGetGlobalSettings"]): void {
    if (!data.getErrorCode()) {
        _applyMsgAtGetGlobalSettings(data);
    }
}

export async function reqAtSetGlobalSettings(isEnabled: boolean, interval: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtSetGlobalSettings"]>> {
    const res = await Networks_Manager.request("MsgAtSetGlobalSettings", c => {
        const globalSettings = c.createIfNotExistsGlobalSettings();
        globalSettings.setIsEnabled(isEnabled);
        globalSettings.setInterval(interval);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgAtSetGlobalSettings", { msg : res.data });
    }
    return res;
}

export async function reqAtCreateTourney(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtCreateTourney"]>> {
    const res = await Networks_Manager.request("MsgAtCreateTourney", () => {}, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgAtCreateTourney", { msg : res.data });
    }
    return res;
}

export async function reqAtDeleteLastTourney(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtDeleteLastTourney"]>> {
    const res = await Networks_Manager.request("MsgAtDeleteLastTourney", () => {}, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgAtDeleteLastTourney", { msg : res.data });
    }
    return res;
}

export async function reqAtSetRegistrationDuration(tourneyId: number, duration: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtSetRegistrationDuration"]>> {
    const res = await Networks_Manager.request("MsgAtSetRegistrationDuration", c => {
        c.setTourneyId(tourneyId);
        c.setDuration(duration);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgAtSetRegistrationDuration", { msg : res.data });
    }
    return res;
}

export async function reqAtSetAdjustmentDuration(tourneyId: number, duration: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtSetAdjustmentDuration"]>> {
    const res = await Networks_Manager.request("MsgAtSetAdjustmentDuration", c => {
        c.setTourneyId(tourneyId);
        c.setDuration(duration);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgAtSetAdjustmentDuration", { msg : res.data });
    }
    return res;
}

export async function reqAtSetInitialBrackets(tourneyId: number, bracketArray: InitialBracket[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtSetInitialBrackets"]>> {
    const res = await Networks_Manager.request("MsgAtSetInitialBrackets", c => {
        c.setTourneyId(tourneyId);
        c.setInitialBracketArray(bracketArray);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgAtSetInitialBrackets", { msg : res.data });
    }
    return res;
}

export async function reqAtDeleteUser(tourneyId: number, userIdArray: number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtDeleteUser"]>> {
    const res = await Networks_Manager.request("MsgAtDeleteUser", c => {
        c.setTourneyId(tourneyId);
        c.setUserIdArray(userIdArray);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgAtDeleteUser", { msg : res.data });
    }
    return res;
}

export async function reqAtSetMapPool(tourneyId: number, mapInfoArray: SimpleMapInfo[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtSetMapPool"]>> {
    const res = await Networks_Manager.request("MsgAtSetMapPool", c => {
        c.setTourneyId(tourneyId);
        c.setSimpleMapInfoArray(mapInfoArray);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgAtSetMapPool", { msg : res.data });
    }
    return res;
}

export async function reqAtSetName(tourneyId: number, nameArray: LanguageText[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtSetName"]>> {
    const res = await Networks_Manager.request("MsgAtSetName", c => {
        c.setTourneyId(tourneyId);
        c.setNameArray(nameArray);
    }, options);
    if (res.ok) {
        await AutoTourneys_Mains_Provider.updateOnMsgAtSetName(res.data);
        Notifications_Dispatcher.dispatch("MsgAtSetName", { msg : res.data });
    }
    return res;
}

export async function reqAtSetBootTimer(tourneyId: number, bootTimerParams: number[], options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtSetBootTimer"]>> {
    const res = await Networks_Manager.request("MsgAtSetBootTimer", c => {
        c.setTourneyId(tourneyId);
        c.setBootTimerParams(bootTimerParams);
    }, options);
    if (res.ok) {
        await AutoTourneys_Mains_Provider.updateOnMsgAtSetBootTimer(res.data);
        Notifications_Dispatcher.dispatch("MsgAtSetBootTimer", { msg : res.data });
    }
    return res;
}

export async function reqAtGetPhaseInfo(options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtGetPhaseInfo"]>> {
    const res = await Networks_Manager.request("MsgAtGetPhaseInfo", () => {}, options);
    if (res.ok) {
        _applyMsgAtGetPhaseInfo(res.data);
    }
    return res;
}
function _applyMsgAtGetPhaseInfo(data: Networks_Manager.ResponseMapping["MsgAtGetPhaseInfo"]): void {
    AutoTourneys_Mains_Provider.updateOnMsgAtGetPhaseInfo(data);
    Notifications_Dispatcher.dispatch("MsgAtGetPhaseInfo", { msg : data });
}
function _onPushMsgAtGetPhaseInfo(data: Networks_Manager.ResponseMapping["MsgAtGetPhaseInfo"]): void {
    if (!data.getErrorCode()) {
        _applyMsgAtGetPhaseInfo(data);
    }
}

export async function reqAtGetRegistrationInfo(tourneyId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtGetRegistrationInfo"]>> {
    const res = await Networks_Manager.request("MsgAtGetRegistrationInfo", c => {
        c.setTourneyId(tourneyId);
    }, options);
    if (res.ok) {
        _applyMsgAtGetRegistrationInfo(res.data);
    }
    return res;
}
function _applyMsgAtGetRegistrationInfo(data: Networks_Manager.ResponseMapping["MsgAtGetRegistrationInfo"]): void {
    AutoTourneys_Mains_Provider.updateOnMsgAtGetRegistrationInfo(data);
    Notifications_Dispatcher.dispatch("MsgAtGetRegistrationInfo", { msg : data });
}
function _onPushMsgAtGetRegistrationInfo(data: Networks_Manager.ResponseMapping["MsgAtGetRegistrationInfo"]): void {
    if (!data.getErrorCode()) {
        _applyMsgAtGetRegistrationInfo(data);
    }
}

export async function reqAtGetTourneyInfo(tourneyId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtGetTourneyInfo"]>> {
    const res = await Networks_Manager.request("MsgAtGetTourneyInfo", c => {
        c.setTourneyId(tourneyId);
    }, options);
    if (res.ok) {
        _applyMsgAtGetTourneyInfo(res.data);
    }
    return res;
}
function _applyMsgAtGetTourneyInfo(data: Networks_Manager.ResponseMapping["MsgAtGetTourneyInfo"]): void {
    AutoTourneys_Mains_Provider.setAtTourneyInfo(data.getTourneyId() ?? 0, data.getTourneyInfo() ?? null);
    Notifications_Dispatcher.dispatch("MsgAtGetTourneyInfo", { msg : data });
}
function _onPushMsgAtGetTourneyInfo(data: Networks_Manager.ResponseMapping["MsgAtGetTourneyInfo"]): void {
    if (!data.getErrorCode()) {
        _applyMsgAtGetTourneyInfo(data);
    }
}

export async function reqAtGetFullMapInfo(tourneyId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtGetFullMapInfo"]>> {
    const res = await Networks_Manager.request("MsgAtGetFullMapInfo", c => {
        c.setTourneyId(tourneyId);
    }, options);
    if (res.ok) {
        _applyMsgAtGetFullMapInfo(res.data);
    }
    return res;
}
function _applyMsgAtGetFullMapInfo(data: Networks_Manager.ResponseMapping["MsgAtGetFullMapInfo"]): void {
    AutoTourneys_Mains_Provider.setAtFullMapInfo(data.getTourneyId() ?? 0, data.getFullMapInfo() ?? null);
    Notifications_Dispatcher.dispatch("MsgAtGetFullMapInfo", { msg : data });
}
function _onPushMsgAtGetFullMapInfo(data: Networks_Manager.ResponseMapping["MsgAtGetFullMapInfo"]): void {
    if (!data.getErrorCode()) {
        _applyMsgAtGetFullMapInfo(data);
    }
}

export async function reqAtGetFullBracketInfo(tourneyId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtGetFullBracketInfo"]>> {
    const res = await Networks_Manager.request("MsgAtGetFullBracketInfo", c => {
        c.setTourneyId(tourneyId);
    }, options);
    if (res.ok) {
        _applyMsgAtGetFullBracketInfo(res.data);
    }
    return res;
}
function _applyMsgAtGetFullBracketInfo(data: Networks_Manager.ResponseMapping["MsgAtGetFullBracketInfo"]): void {
    AutoTourneys_Mains_Provider.setAtFullBracketInfo(data.getTourneyId() ?? 0, data.getFullBracketInfo() ?? null);
    Notifications_Dispatcher.dispatch("MsgAtGetFullBracketInfo", { msg : data });
}
function _onPushMsgAtGetFullBracketInfo(data: Networks_Manager.ResponseMapping["MsgAtGetFullBracketInfo"]): void {
    if (!data.getErrorCode()) {
        _applyMsgAtGetFullBracketInfo(data);
    }
}

export async function reqAtGetUserArray(tourneyId: number, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtGetUserArray"]>> {
    const res = await Networks_Manager.request("MsgAtGetUserArray", c => {
        c.setTourneyId(tourneyId);
    }, options);
    if (res.ok) {
        _applyMsgAtGetUserArray(res.data);
    }
    return res;
}
function _applyMsgAtGetUserArray(data: Networks_Manager.ResponseMapping["MsgAtGetUserArray"]): void {
    AutoTourneys_Mains_Provider.setAtUserArray(data.getTourneyId() ?? 0, data.getUserIdArray());
    Notifications_Dispatcher.dispatch("MsgAtGetUserArray", { msg : data });
}
function _onPushMsgAtGetUserArray(data: Networks_Manager.ResponseMapping["MsgAtGetUserArray"]): void {
    if (!data.getErrorCode()) {
        _applyMsgAtGetUserArray(data);
    }
}

export async function reqAtRegister(tourneyId: number, isRegister: boolean, options?: Networks_Manager.RpcRequestOptions): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgAtRegister"]>> {
    const res = await Networks_Manager.request("MsgAtRegister", c => {
        c.setTourneyId(tourneyId);
        c.setIsRegister(isRegister);
    }, options);
    if (res.ok) {
        _applyMsgAtRegister(res.data);
    }
    return res;
}
function _applyMsgAtRegister(data: Networks_Manager.ResponseMapping["MsgAtRegister"]): void {
    Notifications_Dispatcher.dispatch("MsgAtRegister", { msg : data });
}
function _onPushMsgAtRegister(data: Networks_Manager.ResponseMapping["MsgAtRegister"]): void {
    if (!data.getErrorCode()) {
        _applyMsgAtRegister(data);
    }
}
