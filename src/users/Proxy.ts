import {
    LocalData_Storage,
    Networks_Manager,
    Networks_MessageCodes,
    Notifications_Dispatcher,
    Users_Model,
    Utils_ServerErrorCode,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../internal.ts";
import { S as UserLoginResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserLogin/S.ts";
import { S as UserSetDiscordInfoResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserSetDiscordInfo/S.ts";
import { UserDiscordInfo, type UserDiscordInfoJson } from "../proto/schema/CommonProto/User/UserDiscordInfo.ts";
import { UserSettings, type UserSettingsJson } from "../proto/schema/CommonProto/User/UserSettings.ts";
import { SceneBgmSettings, type SceneBgmSettingsJson } from "../proto/schema/CommonProto/User/UserSettings/SceneBgmSettings.ts";

export function init(): void {
    Networks_Manager.addPushListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgUserLogout,                           callback : _onPushMsgUserLogout },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgUserGetPublicInfo,                    callback : _onPushMsgUserGetPublicInfo },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgUserGetBriefInfo,                     callback : _onPushMsgUserGetBriefInfo },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgUserSetNickname,                      callback : _onPushMsgUserSetNickname },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgUserSetDiscordInfo,                   callback : _onPushMsgUserSetDiscordInfo },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgUserSetSettings,                      callback : _onPushMsgUserSetSettings },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgUserSetMapRating,                     callback : _onPushMsgUserSetMapRating },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgUserSetRelation,                      callback : _onPushMsgUserSetRelation },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgUserModifyFavoriteReplayIdArray,      callback : _onPushMsgUserModifyFavoriteReplayIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgUserRequestEmailVerificationCode,     callback : _onPushMsgUserRequestEmailVerificationCode },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgUserSetAvatarId,                      callback : _onPushMsgUserSetAvatarId },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgUserSetMapEditorAutoSaveTime,         callback : _onPushMsgUserSetMapEditorAutoSaveTime },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgUserSetCoBgmSettings,                 callback : _onPushMsgUserSetCoBgmSettings },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgUserSetSceneBgmSettings,              callback : _onPushMsgUserSetSceneBgmSettings },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgUserSetShowMedalIdArray,              callback : _onPushMsgUserSetShowMedalIdArray },
        { msgCode : Networks_MessageCodes.MessageCodes.MsgUserVerifyEmail,                      callback : _onPushMsgUserVerifyEmail },
    ]);
}

export async function reqLogin(
    account             : string,
    rawPassword         : string,
    isPersistentSession : boolean,
    isAutoRelogin       = false,
    options?            : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserLogin"]>> {
    const res = await Networks_Manager.request("MsgUserLogin", c => {
        c.setAccount(account);
        c.setPassword(rawPassword);
        c.setIsPersistentSession(isPersistentSession);
        c.setIsAutoRelogin(isAutoRelogin);
    }, options);
    if (res.ok) {
        Users_Model.updateOnMsgUserLogin(res.data, isPersistentSession);
        Notifications_Dispatcher.dispatch("MsgUserLogin", { msg : res.data });
    } else if ((res.reason === "serverError") && (res.data != null)) {
        Notifications_Dispatcher.dispatch("MsgUserLoginFailed", { msg : res.data });
    }
    return res;
}

export async function reqLoginBySessionToken(
    sessionToken  : string,
    isAutoRelogin : boolean,
    options?      : Networks_Manager.RpcRequestOptions & { readonly isPersistent?: boolean },
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserLoginBySessionToken"]>> {
    const res = await Networks_Manager.request("MsgUserLoginBySessionToken", c => {
        c.setSessionToken(sessionToken);
        c.setIsAutoRelogin(isAutoRelogin);
    }, options == null
        ? undefined
        : {
            timeoutMs        : options.timeoutMs,
            silentErrorToast : options.silentErrorToast,
            signal           : options.signal,
        });
    if (res.ok) {
        Users_Model.updateOnMsgUserLoginBySessionToken(res.data, sessionToken, options?.isPersistent);
        const compatibleMsg = new UserLoginResponse();
        compatibleMsg.setErrorCode(res.data.getErrorCode());
        compatibleMsg.setUserSelfInfo(res.data.getUserSelfInfo());
        compatibleMsg.setIsAutoRelogin(res.data.getIsAutoRelogin() ?? isAutoRelogin);
        compatibleMsg.setSessionToken(sessionToken);
        compatibleMsg.setSessionExpireTime(res.data.getSessionExpireTime());
        Notifications_Dispatcher.dispatch("MsgUserLogin", { msg : compatibleMsg });
    } else if ((res.reason === "serverError") && (res.data != null)) {
        const compatibleMsg = new UserLoginResponse();
        compatibleMsg.setErrorCode(res.data.getErrorCode());
        compatibleMsg.setIsAutoRelogin(res.data.getIsAutoRelogin() ?? isAutoRelogin);
        Notifications_Dispatcher.dispatch("MsgUserLoginFailed", { msg : compatibleMsg });
    }
    return res;
}

export async function reqUserSilentLogin(
    silentToken   : string | null,
    isAutoRelogin : boolean,
    options?      : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserSilentLogin"]>> {
    const res = await Networks_Manager.request("MsgUserSilentLogin", c => {
        c.setSilentToken(silentToken);
        c.setIsAutoRelogin(isAutoRelogin);
    }, options);
    if (res.ok) {
        Users_Model.updateOnMsgUserSilentLogin(res.data);
        Notifications_Dispatcher.dispatch("MsgUserSilentLogin", { msg : res.data });
    } else if (res.reason === "serverError") {
        const errorCode = res.errorCode;
        if (
            (errorCode === Utils_ServerErrorCode.ServerErrorCode.ExeUserSilentLogin_0001)           ||
            (errorCode === Utils_ServerErrorCode.ServerErrorCode.ExeUserSilentLogin_0002)           ||
            (errorCode === Utils_ServerErrorCode.ServerErrorCode.ExeUserSilentLogin_0003)           ||
            (errorCode === Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserSilentLogin_0000) ||
            (errorCode === Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserSilentLogin_0002)
        ) {
            LocalData_Storage.clearSilentLoginToken();
            Users_Model.setSelfSilentLoginToken(null);
        }
        if (res.data != null) {
            if (res.data.getIsAutoRelogin() == null) {
                res.data.setIsAutoRelogin(isAutoRelogin);
            }
            Notifications_Dispatcher.dispatch("MsgUserSilentLoginFailed", { msg : res.data });
        }
    }
    return res;
}

export async function reqUserCompleteAccount(
    account     : string,
    rawPassword : string,
    nickname    : string,
    options?    : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserCompleteAccount"]>> {
    const res = await Networks_Manager.request("MsgUserCompleteAccount", c => {
        c.setAccount(account);
        c.setPassword(rawPassword);
        c.setNickname(nickname);
    }, options);
    if (res.ok) {
        _applyMsgUserCompleteAccount(res.data);
    }
    return res;
}
function _applyMsgUserCompleteAccount(data: Networks_Manager.ResponseMapping["MsgUserCompleteAccount"]): void {
    Users_Model.updateOnMsgUserCompleteAccount(data);
    Notifications_Dispatcher.dispatch("MsgUserCompleteAccount", { msg : data });
}

export async function reqUserRegister(
    account     : string,
    rawPassword : string,
    nickname    : string,
    options?    : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserRegister"]>> {
    const res = await Networks_Manager.request("MsgUserRegister", c => {
        c.setAccount(account);
        c.setPassword(rawPassword);
        c.setNickname(nickname);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgUserRegister", { msg : res.data });
    }
    return res;
}

export async function reqLogout(): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserLogout"]>> {
    const res = await Networks_Manager.request("MsgUserLogout", () => {});
    if (res.ok) {
        _applyMsgUserLogout(res.data);
    }
    return res;
}
function _applyMsgUserLogout(data: Networks_Manager.ResponseMapping["MsgUserLogout"]): void {
    Notifications_Dispatcher.dispatch("MsgUserLogout", { msg : data });
}
function _onPushMsgUserLogout(data: Networks_Manager.ResponseMapping["MsgUserLogout"]): void {
    if (!data.getErrorCode()) {
        _applyMsgUserLogout(data);
    }
}

export async function reqUserGetPublicInfo(userId: number): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserGetPublicInfo"]>> {
    const res = await Networks_Manager.request("MsgUserGetPublicInfo", c => {
        c.setUserId(userId);
    });
    if (res.ok) {
        _applyMsgUserGetPublicInfo(res.data);
    }
    return res;
}
function _applyMsgUserGetPublicInfo(data: Networks_Manager.ResponseMapping["MsgUserGetPublicInfo"]): void {
    Users_Model.updateOnMsgUserGetPublicInfo(data);
    Notifications_Dispatcher.dispatch("MsgUserGetPublicInfo", { msg : data });
}
function _onPushMsgUserGetPublicInfo(data: Networks_Manager.ResponseMapping["MsgUserGetPublicInfo"]): void {
    if (!data.getErrorCode()) {
        _applyMsgUserGetPublicInfo(data);
    }
}

export async function reqUserGetPublicInfoArray(userIdArray: readonly number[]): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserGetPublicInfoArray"]>> {
    const res = await Networks_Manager.request("MsgUserGetPublicInfoArray", c => {
        c.setUserIdArray([...userIdArray]);
    }, {
        timeoutMs : 60_000,
    });
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgUserGetPublicInfoArray", { msg : res.data });
    }
    return res;
}

export async function reqUserGetBriefInfoArray(userIdArray: readonly number[]): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserGetBriefInfoArray"]>> {
    return Networks_Manager.request("MsgUserGetBriefInfoArray", c => {
        c.setUserIdArray([...userIdArray]);
    });
}

export async function reqUserGetOnlineStateArray(userIdArray: readonly number[]): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserGetOnlineStateArray"]>> {
    return Networks_Manager.request("MsgUserGetOnlineStateArray", c => {
        c.setUserIdArray([...userIdArray]);
    });
}

export async function reqUserGetBriefInfo(userId: number): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserGetBriefInfo"]>> {
    const res = await Networks_Manager.request("MsgUserGetBriefInfo", c => {
        c.setUserId(userId);
    });
    if (res.ok) {
        _applyMsgUserGetBriefInfo(res.data);
    }
    return res;
}
function _applyMsgUserGetBriefInfo(data: Networks_Manager.ResponseMapping["MsgUserGetBriefInfo"]): void {
    Users_Model.updateOnMsgUserGetBriefInfo(data);
    Notifications_Dispatcher.dispatch("MsgUserGetBriefInfo", { msg : data });
}
function _onPushMsgUserGetBriefInfo(data: Networks_Manager.ResponseMapping["MsgUserGetBriefInfo"]): void {
    if (!data.getErrorCode()) {
        _applyMsgUserGetBriefInfo(data);
    }
}

export async function reqUserGetOnlineState(userId: number): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserGetOnlineState"]>> {
    const res = await Networks_Manager.request("MsgUserGetOnlineState", c => {
        c.setUserId(userId);
    });
    if (res.ok) {
        Users_Model.updateOnMsgUserGetOnlineState(res.data);
        Notifications_Dispatcher.dispatch("MsgUserGetOnlineState", { msg : res.data });
    }
    return res;
}

export async function reqUserGetUsersByNickname(nickname: string, isFollowing: boolean | null): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserGetUsersByNickname"]>> {
    const res = await Networks_Manager.request("MsgUserGetUsersByNickname", c => {
        c.setNickname(nickname);
        c.setIsFollowing(isFollowing);
    });
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgUserGetUsersByNickname", { msg : res.data });
    }
    return res;
}

export async function reqSetNickname(
    nickname : string,
    options? : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserSetNickname"]>> {
    const res = await Networks_Manager.request("MsgUserSetNickname", c => {
        c.setNickname(nickname);
    }, options);
    if (res.ok) {
        _applyMsgUserSetNickname(res.data);
    } else if (res.data != null) {
        Notifications_Dispatcher.dispatch("MsgUserSetNicknameFailed", { msg : res.data });
    }
    return res;
}
function _applyMsgUserSetNickname(data: Networks_Manager.ResponseMapping["MsgUserSetNickname"]): void {
    Users_Model.updateOnMsgUserSetNickname(data);
    Notifications_Dispatcher.dispatch("MsgUserSetNickname", { msg : data });
}
function _onPushMsgUserSetNickname(data: Networks_Manager.ResponseMapping["MsgUserSetNickname"]): void {
    if (!data.getErrorCode()) {
        _applyMsgUserSetNickname(data);
    }
}

export async function reqSetDiscordInfo(
    discordInfo : UserDiscordInfoJson,
    options?    : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserSetDiscordInfo"]>> {
    const res = await Networks_Manager.request("MsgUserSetDiscordInfo", c => {
        c.setDiscordInfo(UserDiscordInfo.fromJson(discordInfo));
    }, options);
    if (res.ok) {
        _applyMsgUserSetDiscordInfo(res.data);
    } else if (res.reason !== "aborted") {
        Notifications_Dispatcher.dispatch("MsgUserSetDiscordInfoFailed", { msg : res.data ?? new UserSetDiscordInfoResponse() });
    }
    return res;
}
function _applyMsgUserSetDiscordInfo(data: Networks_Manager.ResponseMapping["MsgUserSetDiscordInfo"]): void {
    Users_Model.updateOnMsgUserSetDiscordInfo(data);
    Notifications_Dispatcher.dispatch("MsgUserSetDiscordInfo", { msg : data });
}
function _onPushMsgUserSetDiscordInfo(data: Networks_Manager.ResponseMapping["MsgUserSetDiscordInfo"]): void {
    if (!data.getErrorCode()) {
        _applyMsgUserSetDiscordInfo(data);
    }
}

export async function reqUserGetOnlineUserIdArray(): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserGetOnlineUserIdArray"]>> {
    const res = await Networks_Manager.request("MsgUserGetOnlineUserIdArray", () => {});
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgUserGetOnlineUserIdArray", { msg : res.data });
    }
    return res;
}

export async function reqUserSetPassword(
    oldRawPassword : string,
    newRawPassword : string,
    options?       : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserSetPassword"]>> {
    const res = await Networks_Manager.request("MsgUserSetPassword", c => {
        c.setOldPassword(oldRawPassword);
        c.setNewPassword(newRawPassword);
    }, options);
    if (res.ok) {
        Users_Model.updateOnMsgUserSetPassword(res.data);
        Notifications_Dispatcher.dispatch("MsgUserSetPassword", { msg : res.data });
    }
    return res;
}

export async function reqUserSetSettings(
    userSettings : UserSettingsJson,
    options?     : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserSetSettings"]>> {
    const res = await Networks_Manager.request("MsgUserSetSettings", c => {
        c.setUserSettings(UserSettings.fromJson(userSettings));
    }, options);
    if (res.ok) {
        _applyMsgUserSetSettings(res.data);
    }
    return res;
}
function _applyMsgUserSetSettings(data: Networks_Manager.ResponseMapping["MsgUserSetSettings"]): void {
    Users_Model.updateOnMsgUserSetSettings(data);
    Notifications_Dispatcher.dispatch("MsgUserSetSettings", { msg : data });
}
function _onPushMsgUserSetSettings(data: Networks_Manager.ResponseMapping["MsgUserSetSettings"]): void {
    if (!data.getErrorCode()) {
        _applyMsgUserSetSettings(data);
    }
}

export async function reqUserSetMapRating(
    normalMapId : number,
    rating      : number,
    options?    : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserSetMapRating"]>> {
    const res = await Networks_Manager.request("MsgUserSetMapRating", c => {
        c.setNormalMapId(normalMapId);
        c.setRating(rating);
    }, options);
    if (res.ok) {
        _applyMsgUserSetMapRating(res.data);
    }
    return res;
}
function _applyMsgUserSetMapRating(data: Networks_Manager.ResponseMapping["MsgUserSetMapRating"]): void {
    Users_Model.updateOnMsgUserSetMapRating(data);
    Notifications_Dispatcher.dispatch("MsgUserSetMapRating", { msg : data });
}
function _onPushMsgUserSetMapRating(data: Networks_Manager.ResponseMapping["MsgUserSetMapRating"]): void {
    if (!data.getErrorCode()) {
        _applyMsgUserSetMapRating(data);
    }
}

export async function reqUserSetRelation(
    targetUserId : number,
    isFollow     : boolean,
    isBlock      : boolean,
    options?     : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserSetRelation"]>> {
    const res = await Networks_Manager.request("MsgUserSetRelation", c => {
        c.setTargetUserId(targetUserId);
        c.setIsFollowing(isFollow);
        c.setIsBlocking(isBlock);
    }, options);
    if (res.ok) {
        _applyMsgUserSetRelation(res.data);
    }
    return res;
}
function _applyMsgUserSetRelation(data: Networks_Manager.ResponseMapping["MsgUserSetRelation"]): void {
    Users_Model.updateOnMsgUserSetRelation(data);
    Notifications_Dispatcher.dispatch("MsgUserSetRelation", { msg : data });
}
function _onPushMsgUserSetRelation(data: Networks_Manager.ResponseMapping["MsgUserSetRelation"]): void {
    if (!data.getErrorCode()) {
        _applyMsgUserSetRelation(data);
    }
}

export async function reqUserModifyFavoriteReplayIdArray(
    addIdArray    : number[],
    deleteIdArray : number[],
    options?      : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserModifyFavoriteReplayIdArray"]>> {
    const res = await Networks_Manager.request("MsgUserModifyFavoriteReplayIdArray", c => {
        c.setAddIdArray(addIdArray);
        c.setDeleteIdArray(deleteIdArray);
    }, options);
    if (res.ok) {
        _applyMsgUserModifyFavoriteReplayIdArray(res.data);
    }
    return res;
}
function _applyMsgUserModifyFavoriteReplayIdArray(data: Networks_Manager.ResponseMapping["MsgUserModifyFavoriteReplayIdArray"]): void {
    Users_Model.updateOnMsgUserModifyFavoriteReplayIdArray(data);
    Notifications_Dispatcher.dispatch("MsgUserModifyFavoriteReplayIdArray", { msg : data });
}
function _onPushMsgUserModifyFavoriteReplayIdArray(data: Networks_Manager.ResponseMapping["MsgUserModifyFavoriteReplayIdArray"]): void {
    if (!data.getErrorCode()) {
        _applyMsgUserModifyFavoriteReplayIdArray(data);
    }
}

export async function reqSetAvatarId(
    avatarId : number,
    options? : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserSetAvatarId"]>> {
    const res = await Networks_Manager.request("MsgUserSetAvatarId", c => {
        c.setAvatarId(avatarId);
    }, options);
    if (res.ok) {
        _applyMsgUserSetAvatarId(res.data);
    } else if (res.data != null) {
        Notifications_Dispatcher.dispatch("MsgUserSetAvatarIdFailed", { msg : res.data });
    }
    return res;
}
function _applyMsgUserSetAvatarId(data: Networks_Manager.ResponseMapping["MsgUserSetAvatarId"]): void {
    Users_Model.updateOnMsgUserSetAvatarId(data);
    Notifications_Dispatcher.dispatch("MsgUserSetAvatarId", { msg : data });
}
function _onPushMsgUserSetAvatarId(data: Networks_Manager.ResponseMapping["MsgUserSetAvatarId"]): void {
    if (!data.getErrorCode()) {
        _applyMsgUserSetAvatarId(data);
    }
}

export async function reqSetMapEditorAutoSaveTime(
    time     : AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>,
    options? : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserSetMapEditorAutoSaveTime"]>> {
    const res = await Networks_Manager.request("MsgUserSetMapEditorAutoSaveTime", c => {
        c.setTime(time);
    }, options);
    if (res.ok) {
        _applyMsgUserSetMapEditorAutoSaveTime(res.data);
    } else if (res.data != null) {
        Notifications_Dispatcher.dispatch("MsgUserSetMapEditorAutoSaveTimeFailed", { msg : res.data });
    }
    return res;
}
function _applyMsgUserSetMapEditorAutoSaveTime(data: Networks_Manager.ResponseMapping["MsgUserSetMapEditorAutoSaveTime"]): void {
    Users_Model.updateOnMsgUserSetMapEditorAutoSaveTime(data);
    Notifications_Dispatcher.dispatch("MsgUserSetMapEditorAutoSaveTime", { msg : data });
}
function _onPushMsgUserSetMapEditorAutoSaveTime(data: Networks_Manager.ResponseMapping["MsgUserSetMapEditorAutoSaveTime"]): void {
    if (!data.getErrorCode()) {
        _applyMsgUserSetMapEditorAutoSaveTime(data);
    }
}

export async function reqUserSetCoBgmSettings(
    coCategoryId : number,
    bgmCodeArray : number[] | null,
    options?     : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserSetCoBgmSettings"]>> {
    const res = await Networks_Manager.request("MsgUserSetCoBgmSettings", c => {
        c.setCoCategoryId(coCategoryId);
        c.setBgmCodeArray(bgmCodeArray ?? []);
    }, options);
    if (res.ok) {
        _applyMsgUserSetCoBgmSettings(res.data);
    }
    return res;
}
function _applyMsgUserSetCoBgmSettings(data: Networks_Manager.ResponseMapping["MsgUserSetCoBgmSettings"]): void {
    Users_Model.updateOnMsgUserSetCoBgmSettings(data);
    Notifications_Dispatcher.dispatch("MsgUserSetCoBgmSettings", { msg : data });
}
function _onPushMsgUserSetCoBgmSettings(data: Networks_Manager.ResponseMapping["MsgUserSetCoBgmSettings"]): void {
    if (!data.getErrorCode()) {
        _applyMsgUserSetCoBgmSettings(data);
    }
}

export async function reqUserSetSceneBgmSettings(
    settings : SceneBgmSettingsJson,
    options? : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserSetSceneBgmSettings"]>> {
    const res = await Networks_Manager.request("MsgUserSetSceneBgmSettings", c => {
        c.setSceneBgmSettings(SceneBgmSettings.fromJson(settings));
    }, options);
    if (res.ok) {
        _applyMsgUserSetSceneBgmSettings(res.data);
    }
    return res;
}
function _applyMsgUserSetSceneBgmSettings(data: Networks_Manager.ResponseMapping["MsgUserSetSceneBgmSettings"]): void {
    Users_Model.updateOnMsgUserSetSceneBgmSettings(data);
    Notifications_Dispatcher.dispatch("MsgUserSetSceneBgmSettings", { msg : data });
}
function _onPushMsgUserSetSceneBgmSettings(data: Networks_Manager.ResponseMapping["MsgUserSetSceneBgmSettings"]): void {
    if (!data.getErrorCode()) {
        _applyMsgUserSetSceneBgmSettings(data);
    }
}

export async function reqUserSetShowMedalIdArray(
    showMedalIdArray : number[],
    options?         : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserSetShowMedalIdArray"]>> {
    const res = await Networks_Manager.request("MsgUserSetShowMedalIdArray", c => {
        c.setShowMedalIdArray(showMedalIdArray);
    }, options);
    if (res.ok) {
        _applyMsgUserSetShowMedalIdArray(res.data);
    }
    return res;
}
function _applyMsgUserSetShowMedalIdArray(data: Networks_Manager.ResponseMapping["MsgUserSetShowMedalIdArray"]): void {
    Users_Model.updateOnMsgUserSetShowMedalIdArray(data);
    Notifications_Dispatcher.dispatch("MsgUserSetShowMedalIdArray", { msg : data });
}
function _onPushMsgUserSetShowMedalIdArray(data: Networks_Manager.ResponseMapping["MsgUserSetShowMedalIdArray"]): void {
    if (!data.getErrorCode()) {
        _applyMsgUserSetShowMedalIdArray(data);
    }
}

export async function reqUserRequestEmailVerificationCode(
    address  : string,
    options? : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserRequestEmailVerificationCode"]>> {
    const res = await Networks_Manager.request("MsgUserRequestEmailVerificationCode", c => {
        c.setEmailAddress(address);
    }, {
        timeoutMs : 60_000,
        ...(options?.silentErrorToast !== undefined ? { silentErrorToast : options.silentErrorToast } : {}),
        ...(options?.signal !== undefined ? { signal : options.signal } : {}),
        ...(options?.timeoutMs !== undefined ? { timeoutMs : options.timeoutMs } : {}),
    });
    if (res.ok) {
        _applyMsgUserRequestEmailVerificationCode(res.data);
    } else if (res.data != null) {
        Notifications_Dispatcher.dispatch("MsgUserRequestEmailVerificationCodeFailed", { msg : res.data });
    }
    return res;
}
function _applyMsgUserRequestEmailVerificationCode(data: Networks_Manager.ResponseMapping["MsgUserRequestEmailVerificationCode"]): void {
    Users_Model.updateOnMsgUserRequestEmailVerificationCode(data);
    Notifications_Dispatcher.dispatch("MsgUserRequestEmailVerificationCode", { msg : data });
}
function _onPushMsgUserRequestEmailVerificationCode(data: Networks_Manager.ResponseMapping["MsgUserRequestEmailVerificationCode"]): void {
    if (!data.getErrorCode()) {
        _applyMsgUserRequestEmailVerificationCode(data);
    }
}

export async function reqUserVerifyEmail(
    code     : string,
    options? : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserVerifyEmail"]>> {
    const res = await Networks_Manager.request("MsgUserVerifyEmail", c => {
        c.setVerificationCode(code);
    }, options);
    if (res.ok) {
        _applyMsgUserVerifyEmail(res.data);
    }
    return res;
}
function _applyMsgUserVerifyEmail(data: Networks_Manager.ResponseMapping["MsgUserVerifyEmail"]): void {
    Users_Model.updateOnMsgUserVerifyEmail(data);
    Notifications_Dispatcher.dispatch("MsgUserVerifyEmail", { msg : data });
}
function _onPushMsgUserVerifyEmail(data: Networks_Manager.ResponseMapping["MsgUserVerifyEmail"]): void {
    if (!data.getErrorCode()) {
        _applyMsgUserVerifyEmail(data);
    }
}

export async function reqUserRequestPasswordVerificationCode(
    account  : string,
    options? : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserRequestPasswordVerificationCode"]>> {
    const res = await Networks_Manager.request("MsgUserRequestPasswordVerificationCode", c => {
        c.setAccount(account);
    }, {
        timeoutMs : 60_000,
        ...(options?.silentErrorToast !== undefined ? { silentErrorToast : options.silentErrorToast } : {}),
        ...(options?.signal !== undefined ? { signal : options.signal } : {}),
        ...(options?.timeoutMs !== undefined ? { timeoutMs : options.timeoutMs } : {}),
    });
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgUserRequestPasswordVerificationCode", { msg : res.data });
    } else if (res.data != null) {
        Notifications_Dispatcher.dispatch("MsgUserRequestPasswordVerificationCodeFailed", { msg : res.data });
    }
    return res;
}

export async function reqUserResetPasswordWithEmail(
    code           : string,
    account        : string,
    newRawPassword : string,
    options?       : Networks_Manager.RpcRequestOptions,
): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgUserResetPasswordWithEmail"]>> {
    const res = await Networks_Manager.request("MsgUserResetPasswordWithEmail", c => {
        c.setVerificationCode(code);
        c.setAccount(account);
        c.setNewPassword(newRawPassword);
    }, options);
    if (res.ok) {
        Notifications_Dispatcher.dispatch("MsgUserResetPasswordWithEmail", { msg : res.data });
    }
    return res;
}
