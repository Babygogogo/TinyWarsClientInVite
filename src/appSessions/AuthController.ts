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

export type AuthActionResult =
    | { readonly ok: true }
    | {
        readonly ok              : false;
        readonly reason          : "validation" | "cooldown" | "noSavedSession" | "inFlight" | "serverError" | "network";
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

function _failValidation(text: string): AuthActionResult {
    UiBridges_AppUiBridge.showToast(text);
    return {
        ok             : false,
        reason         : "validation",
        validationText : text,
    };
}

function _validateAccountPasswordNickname(
    account         : string,
    rawPassword     : string,
    confirmPassword : string,
    nickname        : string,
): AuthActionResult | null {
    if (!Users_Utils.checkIsAccountValid(account)) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0001));
    }
    if (account.toLocaleLowerCase().indexOf("guest_") === 0) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0367));
    }
    if (!Users_Utils.checkIsPasswordValid(rawPassword)) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0003));
    }
    if (rawPassword !== confirmPassword) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0147));
    }
    if (!Users_Utils.checkIsNicknameValid(nickname)) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0002));
    }
    if (nickname.toLocaleLowerCase().indexOf("guest_") === 0) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0368));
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
): Promise<AuthActionResult> {
    if (!Users_Utils.checkIsAccountValid(account)) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0001));
    }
    if (!Users_Utils.checkIsLoginPasswordInputValid(rawPassword)) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0003));
    }

    const effectiveRemember = rememberSession ?? LocalData_Storage.getIsRememberSession();
    if (rememberSession !== undefined) {
        LocalData_Storage.setIsRememberSession(effectiveRemember);
    }

    Helpers_NoSleep.enable();
    Users_Model.setSelfAccount(account);
    _syncSnapshot({ phase : "submitting", lastErrorCode : null });

    const res = await Users_Proxy.reqLogin(account, rawPassword, effectiveRemember, false);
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

export async function loginWithSavedSession(): Promise<AuthActionResult> {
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

    const res = await Users_Proxy.reqLoginBySessionToken(token, false, { isPersistent : true });
    if (res.ok) {
        if (savedAccount) {
            LocalData_Storage.setAccount(savedAccount);
        }
        _syncSnapshot({ phase : "authenticated", lastErrorCode : null });
        return { ok : true };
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

export async function loginAsGuest(): Promise<AuthActionResult> {
    Helpers_NoSleep.enable();
    const silentToken = LocalData_Storage.getSilentLoginToken();
    if (silentToken) {
        Users_Model.setSelfSilentLoginToken(silentToken);
    }
    _syncSnapshot({ phase : "submitting", lastErrorCode : null });

    const res = await Users_Proxy.reqUserSilentLogin(silentToken, false);
    if (res.ok) {
        _syncSnapshot({ phase : "authenticated", lastErrorCode : null });
        return { ok : true };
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
): Promise<AuthActionResult> {
    const validationError = _validateAccountPasswordNickname(account, rawPassword, confirmPassword, nickname);
    if (validationError != null) {
        return validationError;
    }

    _syncSnapshot({ phase : "submitting", lastErrorCode : null });
    const res = await Users_Proxy.reqUserRegister(account, rawPassword, nickname);
    if (!res.ok) {
        if (res.reason === "serverError") {
            _syncSnapshot({ phase : "idle", lastErrorCode : res.errorCode });
            return { ok : false, reason : "serverError", errorCode : res.errorCode };
        }
        _syncSnapshot({ phase : "idle" });
        return { ok : false, reason : "network" };
    }

    UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0004));
    const registeredAccount = res.data.getAccount() || account;
    return loginWithPassword(registeredAccount, rawPassword, getSnapshot().rememberSession);
}

export async function completeAccount(
    account         : string,
    rawPassword     : string,
    confirmPassword : string,
    nickname        : string,
): Promise<AuthActionResult> {
    const validationError = _validateAccountPasswordNickname(account, rawPassword, confirmPassword, nickname);
    if (validationError != null) {
        return validationError;
    }

    const res = await Users_Proxy.reqUserCompleteAccount(account, rawPassword, nickname);
    if (res.ok) {
        _syncSnapshot({ lastErrorCode : null });
        return { ok : true };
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
): Promise<AuthActionResult> {
    if (!Users_Utils.checkIsLoginPasswordInputValid(oldPassword)) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0003));
    }
    if (!Users_Utils.checkIsPasswordValid(newPassword)) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0003));
    }
    if (newPassword !== confirmPassword) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0147));
    }

    const res = await Users_Proxy.reqUserSetPassword(oldPassword, newPassword);
    if (res.ok) {
        _syncSnapshot({ lastErrorCode : null });
        return { ok : true };
    }

    if (res.reason === "serverError") {
        _syncSnapshot({ lastErrorCode : res.errorCode });
        return { ok : false, reason : "serverError", errorCode : res.errorCode };
    }
    return { ok : false, reason : "network" };
}

export async function requestPasswordResetCode(account: string): Promise<AuthActionResult> {
    if (!Users_Utils.checkIsAccountValid(account)) {
        return _failValidation(Lang_Utils.getFormattedText(
            Lang_TextType.TextType.F0091,
            Lang_Utils.getText(Lang_TextType.TextType.B0170),
        ));
    }

    const cd = Emails_Constants.Common.VerificationCodeRefreshInterval
        - (Timer_TimerModel.getServerTimestamp() - _lastPasswordResetCodeRequestTimestamp);
    if (cd >= 0) {
        const text = Lang_Utils.getFormattedText(Lang_TextType.TextType.F0204, cd);
        UiBridges_AppUiBridge.showToast(text);
        return {
            ok             : false,
            reason         : "cooldown",
            validationText : text,
        };
    }

    UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0867);
    const res = await Users_Proxy.reqUserRequestPasswordVerificationCode(account);
    if (res.ok) {
        _lastPasswordResetCodeRequestTimestamp = (res.data.getEndTimestamp() ?? 0)
            - Emails_Constants.Common.VerificationCodeExpiration;
        return { ok : true };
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
): Promise<AuthActionResult> {
    if (code.length !== Emails_Constants.Common.VerificationCodeLength) {
        return _failValidation(Lang_Utils.getFormattedText(
            Lang_TextType.TextType.F0091,
            Lang_Utils.getText(Lang_TextType.TextType.B1334),
        ));
    }
    if (!Users_Utils.checkIsAccountValid(account)) {
        return _failValidation(Lang_Utils.getFormattedText(
            Lang_TextType.TextType.F0091,
            Lang_Utils.getText(Lang_TextType.TextType.B0170),
        ));
    }
    if (!Users_Utils.checkIsPasswordValid(newPassword)) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0003));
    }
    if (newPassword !== confirmPassword) {
        return _failValidation(Lang_Utils.getText(Lang_TextType.TextType.A0147));
    }

    const res = await Users_Proxy.reqUserResetPasswordWithEmail(code, account, newPassword);
    if (res.ok) {
        clearSavedSession();
        return { ok : true };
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

    const activeToken = Users_Model.getActiveSessionToken();
    if (!activeToken) {
        return "skipped";
    }

    const isPersistent = Users_Model.getActiveSessionIsPersistent();
    _isAutoRelogging = true;
    _syncSnapshot({ phase : "reconnecting" });

    try {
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
            _isAutoRelogging = false;
            _syncSnapshot({ phase : "idle", lastErrorCode : res.errorCode });
            return "invalidToken";
        }

        _isAutoRelogging = false;
        _syncSnapshot({
            lastErrorCode : res.reason === "serverError" ? res.errorCode : null,
        });
        return "transientFailure";
    } finally {
        _isAutoRelogging = false;
    }
}
