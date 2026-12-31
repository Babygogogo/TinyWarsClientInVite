import {
    AuxiliaryTypes_ExternalStore,
    Emails_Constants,
    Helpers_NoSleep,
    Lang_TextType,
    Lang_Utils,
    LocalData_Storage,
    Notifications_Dispatcher,
    Timer_TimerModel,
    UiBridges_AppUiBridge,
    Users_Constants,
    Users_Model,
    Users_Proxy,
    Users_Utils,
    Utils_ServerErrorCode,
    type Networks_Manager,
    type Notifications_Types,
} from "../internal.ts";
import { S as UserLogoutResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserLogout/S.ts";

export type AuthFlowPhase =
    | "idle"
    | "submitting"
    | "reconnecting"
    | "authenticated";

export type AuthControllerSnapshot = Readonly<{
    phase           : AuthFlowPhase;
    rememberSession : boolean;
    hasSavedSession : boolean;
    savedAccount    : string | null;
    lastErrorCode   : number | null;
    revision        : number;
}>;

export type AuthActionField =
    | "account"
    | "password"
    | "confirmPassword"
    | "oldPassword"
    | "newPassword"
    | "nickname"
    | "verificationCode";

export type AuthActionOptions = {
    readonly silentToast? : boolean;
    readonly signal?      : AbortSignal;
};

export type AuthActionResult =
    | { readonly ok: true }
    | {
        readonly ok              : false;
        readonly reason          : "validation" | "cooldown" | "noSavedSession" | "inFlight" | "serverError" | "network" | "aborted";
        readonly field?          : AuthActionField;
        readonly validationText? : string;
        readonly errorCode?      : Utils_ServerErrorCode.ServerErrorCode;
    };

export type AutoReloginResult = "succeeded" | "skipped" | "invalidToken" | "transientFailure";

const _INITIAL_SNAPSHOT: AuthControllerSnapshot = Object.freeze({
    phase           : "idle",
    rememberSession : true,
    hasSavedSession : false,
    savedAccount    : null,
    lastErrorCode   : null,
    revision        : 0,
});

const _INVALID_SESSION_ERROR_CODES = new Set<Utils_ServerErrorCode.ServerErrorCode>([
    Utils_ServerErrorCode.ServerErrorCode.ExeUserLoginBySessionToken_0000,
    Utils_ServerErrorCode.ServerErrorCode.ExeUserLoginBySessionToken_0002,
    Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserLoginBySessionToken_0000,
]);

const _INVALID_SILENT_LOGIN_ERROR_CODES = new Set<Utils_ServerErrorCode.ServerErrorCode>([
    Utils_ServerErrorCode.ServerErrorCode.ExeUserSilentLogin_0001,
    Utils_ServerErrorCode.ServerErrorCode.ExeUserSilentLogin_0002,
    Utils_ServerErrorCode.ServerErrorCode.ExeUserSilentLogin_0003,
    Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserSilentLogin_0000,
    Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserSilentLogin_0001,
    Utils_ServerErrorCode.ServerErrorCode.GrainUser_ExeUserSilentLogin_0002,
]);

const _NOTIFY_EVENTS: Notifications_Types.Listener[] = [
    { type : "NetworkDisconnected",    callback : _onAuthStateEvent },
    { type : "MsgUserLogin",           callback : _onAuthSuccessEvent },
    { type : "MsgUserSilentLogin",     callback : _onAuthSuccessEvent },
    { type : "MsgUserLogout",          callback : _onAuthStateEvent },
    { type : "MsgUserCompleteAccount", callback : _onAuthStateEvent },
    { type : "MsgUserSetPassword",     callback : _onAuthStateEvent },
];

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<AuthControllerSnapshot>(_INITIAL_SNAPSHOT);

let _removeNotifyListeners: (() => void) | null = null;
let _isAutoRelogging                            = false;
let _isLoggingOut                               = false;
let _lastPasswordResetCodeRequestTimestamp      = 0;

function _syncSnapshot(overrides?: {
    phase?         : AuthFlowPhase;
    lastErrorCode? : number | null;
}): void {
    const savedToken      = LocalData_Storage.getSavedSessionToken();
    const savedAccount    = savedToken != null ? LocalData_Storage.getSavedSessionAccount() : null;
    const rememberSession = LocalData_Storage.getIsRememberSession();
    const hasSavedSession = savedToken != null;

    _store.update(prev => {
        const phase = overrides?.phase
            ?? (_isAutoRelogging
                ? "reconnecting"
                : (Users_Model.getIsLoggedIn() ? "authenticated" : "idle"));
        const lastErrorCode = overrides && ("lastErrorCode" in overrides)
            ? (overrides.lastErrorCode ?? null)
            : prev.lastErrorCode;

        if (
            (prev.phase === phase)
            && (prev.rememberSession === rememberSession)
            && (prev.hasSavedSession === hasSavedSession)
            && (prev.savedAccount === savedAccount)
            && (prev.lastErrorCode === lastErrorCode)
        ) {
            return prev;
        }

        return Object.freeze({
            phase           : phase,
            rememberSession : rememberSession,
            hasSavedSession : hasSavedSession,
            savedAccount    : savedAccount,
            lastErrorCode   : lastErrorCode,
            revision        : prev.revision + 1,
        });
    });
}

function _onAuthStateEvent(): void {
    _syncSnapshot();
}

function _onAuthSuccessEvent(): void {
    _syncSnapshot({
        phase         : "authenticated",
        lastErrorCode : null,
    });
}

function _checkIsInvalidSessionError(errorCode: Utils_ServerErrorCode.ServerErrorCode): boolean {
    return _INVALID_SESSION_ERROR_CODES.has(errorCode);
}

function _checkIsInvalidSilentLoginError(errorCode: Utils_ServerErrorCode.ServerErrorCode): boolean {
    return _INVALID_SILENT_LOGIN_ERROR_CODES.has(errorCode);
}

function _toRpcOptions(options?: AuthActionOptions): Networks_Manager.RpcRequestOptions | undefined {
    if (options == null) {
        return undefined;
    }
    return {
        silentErrorToast : options.silentToast,
        signal           : options.signal,
    };
}

function _failValidation(
    text     : string,
    field    : AuthActionField,
    options? : AuthActionOptions,
): AuthActionResult {
    if (options?.silentToast !== true) {
        UiBridges_AppUiBridge.showToast(text);
    }
    return {
        ok             : false,
        reason         : "validation",
        field          : field,
        validationText : text,
    };
}

function _validateAccountPasswordNickname(
    account         : string,
    rawPassword     : string,
    confirmPassword : string,
    nickname        : string,
    options?        : AuthActionOptions,
): AuthActionResult | null {
    if (!Users_Utils.checkIsAccountValid(account)) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0001), "account", options);
    }
    if (Users_Utils.checkIsGuestUserAccountOrNickname(account)) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0367), "account", options);
    }
    if (!Users_Utils.checkIsPasswordValid(rawPassword)) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0003), "password", options);
    }
    if (rawPassword !== confirmPassword) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0147), "confirmPassword", options);
    }
    if (!Users_Utils.checkIsNicknameValid(nickname)) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0002), "nickname", options);
    }
    if (Users_Utils.checkIsGuestUserAccountOrNickname(nickname)) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0368), "nickname", options);
    }
    return null;
}

export function init(): void {
    if (_removeNotifyListeners == null) {
        _removeNotifyListeners = Notifications_Dispatcher.addEventListeners(_NOTIFY_EVENTS, null);
    }
    _syncSnapshot({ lastErrorCode : null });
}

export function getSnapshot(): AuthControllerSnapshot {
    return _store.getSnapshot();
}

export function subscribe(listener: AuxiliaryTypes_ExternalStore.StoreListener<AuthControllerSnapshot>): () => void {
    return _store.subscribe(listener);
}

export function syncFromStorage(): void {
    const prevPhase = _store.getSnapshot().phase;
    _syncSnapshot(prevPhase === "submitting" ? { phase : "submitting" } : undefined);
}

export function handleUserLogout(): void {
    _lastPasswordResetCodeRequestTimestamp = 0;
    _syncSnapshot();
}

export function resetForTest(): void {
    _removeNotifyListeners?.();
    _removeNotifyListeners = null;
    _isAutoRelogging = false;
    _isLoggingOut = false;
    _lastPasswordResetCodeRequestTimestamp = 0;
    _store.reset(true);
}

export function setRememberSession(remember: boolean): void {
    LocalData_Storage.setIsRememberSession(remember);
    if (!remember) {
        clearSavedSession();
    } else {
        _syncSnapshot();
    }
}

export function clearSavedSession(): void {
    LocalData_Storage.clearSavedSessionToken();
    LocalData_Storage.clearSavedSessionAccount();
    _syncSnapshot();
}

export async function loginWithPassword(
    account          : string,
    rawPassword      : string,
    rememberSession? : boolean,
    options?         : AuthActionOptions,
): Promise<AuthActionResult> {
    if (!Users_Utils.checkIsAccountValid(account)) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0001), "account", options);
    }
    if (!Users_Utils.checkIsLoginPasswordInputValid(rawPassword)) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0003), "password", options);
    }

    const effectiveRemember = rememberSession ?? LocalData_Storage.getIsRememberSession();
    if (rememberSession !== undefined) {
        LocalData_Storage.setIsRememberSession(effectiveRemember);
    }

    Helpers_NoSleep.enable();
    Users_Model.setSelfAccount(account);
    _syncSnapshot({ phase : "submitting", lastErrorCode : null });

    const res = await Users_Proxy.reqLogin(account, rawPassword, effectiveRemember, false, _toRpcOptions(options));
    if (res.ok) {
        LocalData_Storage.setAccount(account);
        const token = res.data.getSessionToken?.();
        if (effectiveRemember && token) {
            LocalData_Storage.setSavedSessionToken(token);
            LocalData_Storage.setSavedSessionAccount(account);
        } else {
            LocalData_Storage.clearSavedSessionToken();
            LocalData_Storage.clearSavedSessionAccount();
        }
        _syncSnapshot({ phase : "authenticated", lastErrorCode : null });
        return { ok : true };
    }

    if (res.reason === "aborted") {
        _syncSnapshot({ phase : Users_Model.getIsLoggedIn() ? "authenticated" : "idle" });
        return { ok : false, reason : "aborted" };
    }

    if (res.reason === "serverError") {
        _syncSnapshot({
            phase         : Users_Model.getIsLoggedIn() ? "authenticated" : "idle",
            lastErrorCode : res.errorCode,
        });
        return { ok : false, reason : "serverError", errorCode : res.errorCode };
    }

    _syncSnapshot({ phase : Users_Model.getIsLoggedIn() ? "authenticated" : "idle" });
    return { ok : false, reason : "network" };
}

export async function loginWithSavedSession(options?: AuthActionOptions): Promise<AuthActionResult> {
    const token = LocalData_Storage.getSavedSessionToken();
    if (!token) {
        clearSavedSession();
        return { ok : false, reason : "noSavedSession" };
    }

    const savedAccount = LocalData_Storage.getSavedSessionAccount();
    Helpers_NoSleep.enable();
    if (savedAccount) {
        Users_Model.setSelfAccount(savedAccount);
    }
    _syncSnapshot({ phase : "submitting", lastErrorCode : null });

    const res = await Users_Proxy.reqLoginBySessionToken(token, false, {
        isPersistent : true,
        ..._toRpcOptions(options),
    });
    if (res.ok) {
        if (savedAccount) {
            LocalData_Storage.setAccount(savedAccount);
        }
        _syncSnapshot({ phase : "authenticated", lastErrorCode : null });
        return { ok : true };
    }

    if (res.reason === "aborted") {
        _syncSnapshot({ phase : Users_Model.getIsLoggedIn() ? "authenticated" : "idle" });
        return { ok : false, reason : "aborted" };
    }

    if (res.reason === "serverError") {
        if (_checkIsInvalidSessionError(res.errorCode)) {
            LocalData_Storage.clearSavedSessionToken();
            LocalData_Storage.clearSavedSessionAccount();
            Users_Model.clearActiveSession();
        }
        _syncSnapshot({
            phase         : Users_Model.getIsLoggedIn() ? "authenticated" : "idle",
            lastErrorCode : res.errorCode,
        });
        return { ok : false, reason : "serverError", errorCode : res.errorCode };
    }

    _syncSnapshot({ phase : Users_Model.getIsLoggedIn() ? "authenticated" : "idle" });
    return { ok : false, reason : "network" };
}

export async function loginAsGuest(options?: AuthActionOptions): Promise<AuthActionResult> {
    Helpers_NoSleep.enable();
    const silentToken = LocalData_Storage.getSilentLoginToken();
    if (silentToken) {
        Users_Model.setSelfSilentLoginToken(silentToken);
    }
    _syncSnapshot({ phase : "submitting", lastErrorCode : null });

    const res = await Users_Proxy.reqUserSilentLogin(silentToken, false, _toRpcOptions(options));
    if (res.ok) {
        _syncSnapshot({ phase : "authenticated", lastErrorCode : null });
        return { ok : true };
    }

    if (res.reason === "aborted") {
        _syncSnapshot({ phase : Users_Model.getIsLoggedIn() ? "authenticated" : "idle" });
        return { ok : false, reason : "aborted" };
    }

    if (res.reason === "serverError") {
        _syncSnapshot({
            phase         : Users_Model.getIsLoggedIn() ? "authenticated" : "idle",
            lastErrorCode : res.errorCode,
        });
        return { ok : false, reason : "serverError", errorCode : res.errorCode };
    }

    _syncSnapshot({ phase : Users_Model.getIsLoggedIn() ? "authenticated" : "idle" });
    return { ok : false, reason : "network" };
}

export async function registerAndLogin(
    account         : string,
    rawPassword     : string,
    confirmPassword : string,
    nickname        : string,
    options?        : AuthActionOptions,
): Promise<AuthActionResult> {
    const validationError = _validateAccountPasswordNickname(account, rawPassword, confirmPassword, nickname, options);
    if (validationError != null) {
        return validationError;
    }

    _syncSnapshot({ phase : "submitting", lastErrorCode : null });
    const res = await Users_Proxy.reqUserRegister(account, rawPassword, nickname, _toRpcOptions(options));
    if (!res.ok) {
        if (res.reason === "aborted") {
            _syncSnapshot({ phase : Users_Model.getIsLoggedIn() ? "authenticated" : "idle" });
            return { ok : false, reason : "aborted" };
        }
        if (res.reason === "serverError") {
            _syncSnapshot({ phase : "idle", lastErrorCode : res.errorCode });
            return { ok : false, reason : "serverError", errorCode : res.errorCode };
        }
        _syncSnapshot({ phase : "idle" });
        return { ok : false, reason : "network" };
    }

    if (options?.silentToast !== true) {
        UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0004));
    }
    const registeredAccount = res.data.getAccount() || account;
    return loginWithPassword(registeredAccount, rawPassword, getSnapshot().rememberSession, options);
}

export async function completeAccount(
    account         : string,
    rawPassword     : string,
    confirmPassword : string,
    nickname        : string,
    options?        : AuthActionOptions,
): Promise<AuthActionResult> {
    const validationError = _validateAccountPasswordNickname(account, rawPassword, confirmPassword, nickname, options);
    if (validationError != null) {
        return validationError;
    }

    const res = await Users_Proxy.reqUserCompleteAccount(account, rawPassword, nickname, _toRpcOptions(options));
    if (res.ok) {
        _syncSnapshot({ lastErrorCode : null });
        return { ok : true };
    }

    if (res.reason === "aborted") {
        return { ok : false, reason : "aborted" };
    }

    if (res.reason === "serverError") {
        _syncSnapshot({ lastErrorCode : res.errorCode });
        return { ok : false, reason : "serverError", errorCode : res.errorCode };
    }
    return { ok : false, reason : "network" };
}

export async function changePassword(
    oldPassword     : string,
    newPassword     : string,
    confirmPassword : string,
    options?        : AuthActionOptions,
): Promise<AuthActionResult> {
    if (!Users_Utils.checkIsLoginPasswordInputValid(oldPassword)) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0003), "oldPassword", options);
    }
    if (!Users_Utils.checkIsPasswordValid(newPassword)) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0003), "newPassword", options);
    }
    if (newPassword !== confirmPassword) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0147), "confirmPassword", options);
    }

    const res = await Users_Proxy.reqUserSetPassword(oldPassword, newPassword, _toRpcOptions(options));
    if (res.ok) {
        _syncSnapshot({ lastErrorCode : null });
        return { ok : true };
    }

    if (res.reason === "aborted") {
        return { ok : false, reason : "aborted" };
    }

    if (res.reason === "serverError") {
        _syncSnapshot({ lastErrorCode : res.errorCode });
        return { ok : false, reason : "serverError", errorCode : res.errorCode };
    }
    return { ok : false, reason : "network" };
}

export async function requestPasswordResetCode(
    account  : string,
    options? : AuthActionOptions,
): Promise<AuthActionResult> {
    if (!Users_Utils.checkIsAccountValid(account)) {
        return _failValidation(
            Lang_Utils.getFormattedText(
                Lang_TextType.TextType.F0091,
                Lang_Utils.getText(Lang_TextType.TextType.B0170),
            ),
            "account",
            options,
        );
    }

    const cd = Emails_Constants.Common.VerificationCodeRefreshInterval
        - (Timer_TimerModel.getServerTimestamp() - _lastPasswordResetCodeRequestTimestamp);
    if (cd >= 0) {
        const text = Lang_Utils.getFormattedText(Lang_TextType.TextType.F0204, cd);
        if (options?.silentToast !== true) {
            UiBridges_AppUiBridge.showToast(text);
        }
        return {
            ok             : false,
            reason         : "cooldown",
            field          : "account",
            validationText : text,
        };
    }

    if (options?.signal?.aborted === true) {
        return { ok : false, reason : "aborted" };
    }

    if (options?.silentToast !== true) {
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0867);
    }
    const res = await Users_Proxy.reqUserRequestPasswordVerificationCode(account, _toRpcOptions(options));
    if (res.ok) {
        _lastPasswordResetCodeRequestTimestamp = (res.data.getEndTimestamp() ?? 0)
            - Emails_Constants.Common.VerificationCodeExpiration;
        return { ok : true };
    }

    if (res.reason === "aborted") {
        return { ok : false, reason : "aborted" };
    }

    if (res.reason === "serverError") {
        return { ok : false, reason : "serverError", errorCode : res.errorCode };
    }
    return { ok : false, reason : "network" };
}

export async function resetPasswordWithEmail(
    code            : string,
    account         : string,
    newPassword     : string,
    confirmPassword : string,
    options?        : AuthActionOptions,
): Promise<AuthActionResult> {
    if (code.length !== Emails_Constants.Common.VerificationCodeLength) {
        return _failValidation(
            Lang_Utils.getFormattedText(
                Lang_TextType.TextType.F0091,
                Lang_Utils.getText(Lang_TextType.TextType.B1334),
            ),
            "verificationCode",
            options,
        );
    }
    if (!Users_Utils.checkIsAccountValid(account)) {
        return _failValidation(
            Lang_Utils.getFormattedText(
                Lang_TextType.TextType.F0091,
                Lang_Utils.getText(Lang_TextType.TextType.B0170),
            ),
            "account",
            options,
        );
    }
    if (!Users_Utils.checkIsPasswordValid(newPassword)) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0003), "newPassword", options);
    }
    if (newPassword !== confirmPassword) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0147), "confirmPassword", options);
    }

    const res = await Users_Proxy.reqUserResetPasswordWithEmail(code, account, newPassword, _toRpcOptions(options));
    if (res.ok) {
        clearSavedSession();
        return { ok : true };
    }

    if (res.reason === "aborted") {
        return { ok : false, reason : "aborted" };
    }

    if (res.reason === "serverError") {
        return { ok : false, reason : "serverError", errorCode : res.errorCode };
    }
    return { ok : false, reason : "network" };
}

export async function logout(): Promise<AuthActionResult> {
    if (_isLoggingOut) {
        return { ok : false, reason : "inFlight" };
    }

    _isLoggingOut = true;
    const wasSilentAccount = Users_Model.getIsSelfSilentAccount();
    try {
        const res = await Users_Proxy.reqLogout();
        if (!wasSilentAccount) {
            clearSavedSession();
        }
        Users_Model.clearActiveSession();

        if (!res.ok) {
            const fallbackMsg = new UserLogoutResponse();
            fallbackMsg.setReason(Users_Constants.LogoutTypeId.SelfRequest);
            Notifications_Dispatcher.dispatch("MsgUserLogout", { msg : fallbackMsg });
        }

        _syncSnapshot({ phase : "idle", lastErrorCode : null });
        return { ok : true };
    } finally {
        _isLoggingOut = false;
    }
}

export async function attemptAutoRelogin(): Promise<AutoReloginResult> {
    if (_isAutoRelogging || Users_Model.getIsLoggedIn()) {
        return "skipped";
    }

    const activeToken            = Users_Model.getActiveSessionToken();
    const initialSilentToken     = Users_Model.getSelfSilentLoginToken();
    const initialIsFormalAccount = Users_Model.getSelfAccount() != null;
    if ((!activeToken) && ((!initialSilentToken) || initialIsFormalAccount)) {
        return "skipped";
    }

    const isPersistent = Users_Model.getActiveSessionIsPersistent();
    _isAutoRelogging = true;
    _syncSnapshot({ phase : "reconnecting" });

    try {
        let firstStageInvalidToken = false;
        let firstStageErrorCode: Utils_ServerErrorCode.ServerErrorCode | null = null;

        if (activeToken) {
            const res = await Users_Proxy.reqLoginBySessionToken(activeToken, true, {
                silentErrorToast : true,
                isPersistent     : isPersistent,
            });
            if (res.ok) {
                _isAutoRelogging = false;
                _syncSnapshot({ phase : "authenticated", lastErrorCode : null });
                return "succeeded";
            }

            if ((res.reason === "serverError") && _checkIsInvalidSessionError(res.errorCode)) {
                if (isPersistent || (LocalData_Storage.getSavedSessionToken() === activeToken)) {
                    LocalData_Storage.clearSavedSessionToken();
                    LocalData_Storage.clearSavedSessionAccount();
                }
                Users_Model.clearActiveSession();
                firstStageInvalidToken = true;
                firstStageErrorCode    = res.errorCode;
            } else {
                _isAutoRelogging = false;
                _syncSnapshot({
                    lastErrorCode : res.reason === "serverError" ? res.errorCode : null,
                });
                return "transientFailure";
            }
        }

        const silentToken     = Users_Model.getSelfSilentLoginToken();
        const isFormalAccount = Users_Model.getSelfAccount() != null;
        if ((!silentToken) || isFormalAccount) {
            _isAutoRelogging = false;
            if (firstStageInvalidToken) {
                _syncSnapshot({ phase : "idle", lastErrorCode : firstStageErrorCode });
                return "invalidToken";
            }
            _syncSnapshot({ phase : Users_Model.getIsLoggedIn() ? "authenticated" : "idle" });
            return "skipped";
        }

        const silentRes = await Users_Proxy.reqUserSilentLogin(silentToken, true, {
            silentErrorToast : true,
        });
        if (silentRes.ok) {
            _isAutoRelogging = false;
            _syncSnapshot({ phase : "authenticated", lastErrorCode : null });
            return "succeeded";
        }

        if ((silentRes.reason === "serverError") && _checkIsInvalidSilentLoginError(silentRes.errorCode)) {
            LocalData_Storage.clearSilentLoginToken();
            Users_Model.setSelfSilentLoginToken(null);
            Users_Model.clearActiveSession();
            _isAutoRelogging = false;
            _syncSnapshot({ phase : "idle", lastErrorCode : silentRes.errorCode });
            return "invalidToken";
        }

        _isAutoRelogging = false;
        _syncSnapshot({
            lastErrorCode : silentRes.reason === "serverError" ? silentRes.errorCode : null,
        });
        return "transientFailure";
    } finally {
        _isAutoRelogging = false;
    }
}
