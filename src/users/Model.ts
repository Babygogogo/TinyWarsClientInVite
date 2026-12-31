import {
    AppSessions_AuthUserStore,
    AppSessions_DomainReadModelRegistry,
    AppSessions_UserSettingsController,
    AutoTourneys_Constants,
    AuxiliaryTypes_CachedDataAccessor,
    AuxiliaryTypes_ReadResource,
    Chat_Gateway,
    Common_Model_CommonModel,
    GameVersions_Constants,
    GameVersions_Utils,
    Graphics_Constants,
    Helpers_AppEnv,
    Helpers_Collection,
    Helpers_Compatibility,
    Helpers_Misc,
    Lang_TextType,
    LocalData_Storage,
    Networks_Manager,
    Notifications_Dispatcher,
    Sounds_Constants,
    UiBridges_AppUiBridge,
    Users_Constants,
    Users_Proxy,
    Utils_ClientErrorCode,
    WarTypes_Constants,
    type AuxiliaryTypes_AuxiliaryTypes,
    type Notifications_Mapping,
} from "../internal.ts";
import type { S as CampaignGetScoreResponse } from "../proto/schema/CommonProto/NetMessage/MsgCampaignGetScore/S.ts";
import type { S as CampaignValidateWarResponse } from "../proto/schema/CommonProto/NetMessage/MsgCampaignValidateWar/S.ts";
import type { S as GmSetUserPrivilegeResponse } from "../proto/schema/CommonProto/NetMessage/MsgGmSetUserPrivilege/S.ts";
import type { S as UserCompleteAccountResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserCompleteAccount/S.ts";
import type { S as UserGetBriefInfoResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserGetBriefInfo/S.ts";
import type { S as UserGetOnlineStateResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserGetOnlineState/S.ts";
import type { S as UserGetPublicInfoResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserGetPublicInfo/S.ts";
import type { S as UserLoginBySessionTokenResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserLoginBySessionToken/S.ts";
import type { S as UserLoginResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserLogin/S.ts";
import type { S as UserModifyFavoriteReplayIdArrayResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserModifyFavoriteReplayIdArray/S.ts";
import type { S as UserRequestEmailVerificationCodeResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserRequestEmailVerificationCode/S.ts";
import type { S as UserSetAvatarIdResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserSetAvatarId/S.ts";
import type { S as UserSetCoBgmSettingsResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserSetCoBgmSettings/S.ts";
import type { S as UserSetDiscordInfoResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserSetDiscordInfo/S.ts";
import type { S as UserSetMapEditorAutoSaveTimeResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserSetMapEditorAutoSaveTime/S.ts";
import type { S as UserSetMapRatingResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserSetMapRating/S.ts";
import type { S as UserSetNicknameResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserSetNickname/S.ts";
import type { S as UserSetPasswordResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserSetPassword/S.ts";
import type { S as UserSetRelationResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserSetRelation/S.ts";
import type { S as UserSetSceneBgmSettingsResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserSetSceneBgmSettings/S.ts";
import type { S as UserSetSettingsResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserSetSettings/S.ts";
import type { S as UserSetShowMedalIdArrayResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserSetShowMedalIdArray/S.ts";
import type { S as UserSilentLoginResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserSilentLogin/S.ts";
import type { S as UserVerifyEmailResponse } from "../proto/schema/CommonProto/NetMessage/MsgUserVerifyEmail/S.ts";
import type { UserBriefInfo } from "../proto/schema/CommonProto/User/UserBriefInfo.ts";
import type { UserComplexInfo } from "../proto/schema/CommonProto/User/UserComplexInfo.ts";
import type { UserDiscordInfo } from "../proto/schema/CommonProto/User/UserDiscordInfo.ts";
import { UserMapRating } from "../proto/schema/CommonProto/User/UserMapRating.ts";
import { UserOpacitySettings } from "../proto/schema/CommonProto/User/UserOpacitySettings.ts";
import { UserPrivilege } from "../proto/schema/CommonProto/User/UserPrivilege.ts";
import type { UserPublicInfo } from "../proto/schema/CommonProto/User/UserPublicInfo.ts";
import type { UserMrwRankInfo } from "../proto/schema/CommonProto/User/UserRankInfo/UserMrwRankInfo.ts";
import type { UserSelfInfo } from "../proto/schema/CommonProto/User/UserSelfInfo.ts";
import type { UserSettings } from "../proto/schema/CommonProto/User/UserSettings.ts";
import { CoBgmSettings } from "../proto/schema/CommonProto/User/UserSettings/CoBgmSettings.ts";
import { UserCawStatistics } from "../proto/schema/CommonProto/User/UserWarStatistics/UserCawStatistics.ts";
import type { UserMpwStatistics } from "../proto/schema/CommonProto/User/UserWarStatistics/UserMpwStatistics.ts";

let _isLoggedIn                 = false;
let _selfInfo                   : UserSelfInfo | null = null;
let _selfAccount                : string | null = null;
let _selfSilentLoginToken       : string | null = null;
let _activeSessionToken         : string | null = null;
let _activeSessionExpireTime    : number | null = null;
let _activeSessionIsPersistent  = false;
const ROTATED_SESSION_GUARD_MS                                                    = 2_000;
let _rotatedSessionGuardCleanup : (() => void) | null                             = null;
let _rotatedSessionGuardTimerId : ReturnType<typeof globalThis.setTimeout> | null = null;
const _userPublicInfoController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, UserPublicInfo>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, UserPublicInfo>({
        maxBatchSize : 16,
        fetchBatch   : async (userIdArray: readonly number[]) => Networks_Manager.mapRpcResult(
            await Users_Proxy.reqUserGetPublicInfoArray(userIdArray),
            data => {
                const map = new Map<number, UserPublicInfo>();
                for (const info of data.getInfoArray()) {
                    const userId = info.getUserId();
                    if (userId != null) {
                        map.set(userId, info);
                    }
                }
                return map;
            },
        ),
    }),
});
const _userBriefInfoController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, UserBriefInfo>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, UserBriefInfo>({
        maxBatchSize : 64,
        fetchBatch   : async (userIdArray: readonly number[]) => Networks_Manager.mapRpcResult(
            await Users_Proxy.reqUserGetBriefInfoArray(userIdArray),
            data => {
                const map = new Map<number, UserBriefInfo>();
                for (const info of data.getInfoArray()) {
                    const userId = info.getUserId();
                    if (userId != null) {
                        map.set(userId, info);
                    }
                }
                return map;
            },
        ),
    }),
});
const _userOnlineStateController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, AuxiliaryTypes_AuxiliaryTypes.UserOnlineState>({
    accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, AuxiliaryTypes_AuxiliaryTypes.UserOnlineState>({
        maxBatchSize : 64,
        fetchBatch   : async (userIdArray: readonly number[]) => Networks_Manager.mapRpcResult(
            await Users_Proxy.reqUserGetOnlineStateArray(userIdArray),
            data => {
                const map = new Map<number, AuxiliaryTypes_AuxiliaryTypes.UserOnlineState>();
                for (const item of data.getInfoArray()) {
                    const userId = item.getUserId();
                    if (userId != null) {
                        map.set(userId, Object.freeze({
                            isOnline              : !!item.getIsOnline(),
                            lastActivityTimestamp : item.getLastActivityTime() ?? 0,
                        }));
                    }
                }
                return map;
            },
        ),
        dataExpireTime : 5,
    }),
    normalizeData : state => state == null ? null : Object.freeze({ ...state }),
});

export const UserPublicInfoResource: AuxiliaryTypes_ReadResource.ReadResource<number, UserPublicInfo> = _userPublicInfoController.resource;
export const UserBriefInfoResource: AuxiliaryTypes_ReadResource.ReadResource<number, UserBriefInfo> = _userBriefInfoController.resource;
export const UserOnlineStateResource: AuxiliaryTypes_ReadResource.ReadResource<number, AuxiliaryTypes_AuxiliaryTypes.UserOnlineState> = _userOnlineStateController.resource;

AppSessions_DomainReadModelRegistry.registerReadResource(
    "Users_Model.UserPublicInfoResource",
    "public",
    _userPublicInfoController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "Users_Model.UserBriefInfoResource",
    "public",
    _userBriefInfoController,
);
AppSessions_DomainReadModelRegistry.registerReadResource(
    "Users_Model.UserOnlineStateResource",
    "public",
    _userOnlineStateController,
    { reconnectPolicy : "invalidate" },
);

export function init(): void {
    Notifications_Dispatcher.addEventListeners([
        { type : "NetworkDisconnected",    callback : _onNotifyNetworkDisconnected },
        { type : "MsgUserLogout",          callback : _onNotifyMsgUserLogout },
    ], null);
}

function _getProjectedTextureVersion(): Graphics_Constants.TextureVersionId {
    if (GameVersions_Utils.getGameEssentialConfig(Helpers_AppEnv.getGameVersion()) != null) {
        return getSelfSettingsTextureVersion();
    }
    return getSelfSettings()?.getUnitAndTileTextureVersion() ?? Graphics_Constants.TextureVersionId.V0;
}

function _syncAuthUserStore(): void {
    const selfInfo        = getSelfInfo();
    const selfComplexInfo = getSelfUserComplexInfo();
    const privilege       = getSelfUserPrivilege();
    const rawDiscordInfo  = getSelfDiscordInfo();
    const rawOpacity      = getSelfSettingsOpacitySettings();
    const mapRatings      : AppSessions_AuthUserStore.AuthUserMapRatingSnapshot[] = [];
    for (const item of selfComplexInfo?.getUserMapRatingArray() ?? []) {
        const normalMapId = item.getNormalMapId();
        if (normalMapId != null) {
            mapRatings.push({
                normalMapId : normalMapId,
                rating      : item.getRating() ?? null,
            });
        }
    }

    AppSessions_AuthUserStore.applyProjection({
        auth : {
            isLoggedIn      : getIsLoggedIn(),
            userId          : getSelfUserId() ?? null,
            account         : getSelfAccount() ?? null,
            isSilentAccount : getIsSelfSilentAccount(),
        },
        profile : {
            nickname                      : getSelfNickname() ?? null,
            avatarId                      : getSelfAvatarId() ?? null,
            emailAddress                  : selfInfo?.getEmailAddress() ?? null,
            unverifiedEmailAddress        : selfComplexInfo?.getUnverifiedEmailAddress() ?? null,
            emailVerificationEndTimestamp : selfComplexInfo?.getEmailVerificationEndTimestamp() ?? null,
            showMedalIdArray              : getSelfShowMedalIdArray(),
            ownMedalArray                 : (selfComplexInfo?.getUserMedalInfo()?.getOwnMedalArray() ?? []).map(item => ({
                medalId         : item.getMedalId(),
                obtainTimestamp : item.getObtainTimestamp(),
                expireTimestamp : item.getExpireTimestamp() ?? null,
            })),
            discordInfo : rawDiscordInfo == null
                ? null
                : {
                    discordId                   : rawDiscordInfo.getDiscordId() ?? null,
                    ignoreRankPhaseNotification : !!rawDiscordInfo.getIgnoreRankPhaseNotification(),
                    ignoreTurnNotification      : !!rawDiscordInfo.getIgnoreTurnNotification(),
                    ignoreRoomNotification      : !!rawDiscordInfo.getIgnoreRoomNotification(),
                },
        },
        privileges : {
            canLogin               : !!privilege?.getCanLogin(),
            canChat                : !!privilege?.getCanChat(),
            isAdmin                : getIsSelfAdmin(),
            isMapCommittee         : getIsSelfMapCommittee(),
            isChangeLogEditor      : !!privilege?.getIsChangeLogEditor(),
            isChatManager          : getIsSelfChatManager(),
            isAutoTourneyCommittee : getIsSelfAutoTourneyCommittee(),
            isCampaignManager      : getIsSelfCampaignManager(),
            isRogueLikeManager     : getIsSelfRogueLikeManager(),
        },
        settings : {
            textureVersion                : _getProjectedTextureVersion(),
            isSetPathMode                 : getSelfSettingsIsSetPathMode(),
            isShowGridBorder              : getSelfSettingsIsShowGridBorder(),
            isAutoScrollMap               : getSelfSettingsIsAutoScrollMap(),
            isUnitFlickeringOnFullEnergy  : getSelfSettingsIsUnitFlickeringOnFullEnergy(),
            isReplayResultVisible         : getSelfSettingsIsReplayResultVisible(),
            canAcceptNotFollowingMessages : getSelfSettingsCanAcceptNotFollowingMessages(),
            unitMoveAniSpeedMultiplierPct : getSelfSettingsUnitMoveAniSpeedMultiplierPct(),
            isScreenVibrationEnabled      : getSelfSettingsIsScreenVibrationEnabled(),
            lobbyBgmCode                  : getSelfSettingsBgmCodeForLobby(),
            mapEditorBgmCode              : getSelfSettingsBgmCodeForMapEditor(),
            mapEditorAutoSaveTime         : getSelfMapEditorAutoSaveTime() ?? null,
            opacitySettings               : rawOpacity == null
                ? null
                : {
                    tileBaseOpacity       : rawOpacity.getTileBaseOpacity() ?? null,
                    tileDecorationOpacity : rawOpacity.getTileDecorationOpacity() ?? null,
                    tileObjectOpacity     : rawOpacity.getTileObjectOpacity() ?? null,
                    unitOpacity           : rawOpacity.getUnitOpacity() ?? null,
                },
            coBgmSettings : (getSelfSettings()?.getCoBgmSettings() ?? []).map(item => ({
                coCategoryId : item.getCoCategoryId() ?? 0,
                bgmCodeArray : item.getBgmCodeArray(),
            })),
        },
        relations : {
            followingUserIdArray  : getFollowingUserIdArray() ?? [],
            blockingUserIdArray   : getSelfInfo()?.getUserRelationInfo()?.getBlockingUserIdArray() ?? [],
            favoriteReplayIdArray : getFavoriteReplayIdArray() ?? [],
        },
        records : {
            mapRatings    : mapRatings,
            cawHighScores : (selfComplexInfo?.getUserWarStatistics()?.getCawArray() ?? []).map(item => ({
                campaignId          : item.getCampaignId(),
                campaignMapId       : item.getCampaignMapId(),
                campaignMapRevision : item.getCampaignMapRevision(),
                configVersion       : item.getConfigVersion() ?? ``,
                highScore           : item.getHighScore() ?? null,
            })),
            canRegisterAutoTourney : checkCanRegisterAutoTourney(),
        },
    });
}

export function cleanupLocalTokensForLogoutReason(reason: number | null | undefined): void {
    if (reason === Users_Constants.LogoutTypeId.AccountBanned) {
        LocalData_Storage.clearSavedSessionToken();
        LocalData_Storage.clearSavedSessionAccount();
        return;
    }

    if (reason === Users_Constants.LogoutTypeId.AccountCompleted) {
        LocalData_Storage.clearSilentLoginToken();
    }

    if (
        (reason === Users_Constants.LogoutTypeId.PasswordChanged)
        || (reason === Users_Constants.LogoutTypeId.AccountCompleted)
        || (reason === Users_Constants.LogoutTypeId.SessionRevoked)
    ) {
        const activeToken = _activeSessionToken;
        if ((activeToken != null) && (LocalData_Storage.getSavedSessionToken() === activeToken)) {
            LocalData_Storage.clearSavedSessionToken();
            LocalData_Storage.clearSavedSessionAccount();
        }
    }
}

export function updateOnMsgUserLogout(): void {
    setIsLoggedIn(false);
    setSelfInfo(null);
    _selfAccount = null;
    clearActiveSession();
    setSelfSilentLoginToken(null);
    _syncAuthUserStore();
}

function setIsLoggedIn(isLoggedIn: boolean): void {
    _isLoggedIn = isLoggedIn;
}
export function getIsLoggedIn(): boolean {
    return _isLoggedIn;
}

function setSelfInfo(selfInfo: UserSelfInfo | null): void {
    _selfInfo = selfInfo;
}
export function getSelfInfo(): UserSelfInfo | null {
    return _selfInfo;
}
function getSelfUserComplexInfo(): AuxiliaryTypes_AuxiliaryTypes.Undefinable<UserComplexInfo> {
    return getSelfInfo()?.getUserComplexInfo();
}

export function getSelfUserId(): AuxiliaryTypes_AuxiliaryTypes.Undefinable<number> {
    return getSelfInfo()?.getUserId();
}

export function setSelfAccount(account: string | null): void {
    _selfAccount = account;
    _syncAuthUserStore();
}
export function getSelfAccount(): string | null {
    return _selfAccount;
}

function _disarmRotatedSavedSessionGuard(): void {
    if (_rotatedSessionGuardTimerId != null) {
        globalThis.clearTimeout(_rotatedSessionGuardTimerId);
        _rotatedSessionGuardTimerId = null;
    }
    const cleanup = _rotatedSessionGuardCleanup;
    _rotatedSessionGuardCleanup = null;
    cleanup?.();
}

function _persistAndGuardRotatedSavedSession(sessionToken: string, account: string | null): void {
    _disarmRotatedSavedSessionGuard();
    LocalData_Storage.setSavedSessionToken(sessionToken);
    if (account) {
        LocalData_Storage.setSavedSessionAccount(account);
    }

    if ((typeof window === "undefined") || (typeof window.addEventListener !== "function")) {
        return;
    }

    const tokenKey   = LocalData_Storage.getSavedSessionTokenStorageKey?.();
    const accountKey = LocalData_Storage.getSavedSessionAccountStorageKey?.();
    if ((tokenKey == null) || (accountKey == null)) {
        return;
    }

    const onStorage = (event: StorageEvent): void => {
        if (
            (!_isLoggedIn)
            || (_activeSessionToken !== sessionToken)
            || (!_activeSessionIsPersistent)
            || (!LocalData_Storage.getIsRememberSession())
        ) {
            _disarmRotatedSavedSessionGuard();
            return;
        }

        const resolvedAccount = account ?? _selfAccount ?? LocalData_Storage.getSavedSessionAccount();
        const isEmptyNewValue = (event.newValue == null) || (event.newValue.length === 0);
        if ((event.key === tokenKey) && (event.oldValue === sessionToken) && isEmptyNewValue) {
            LocalData_Storage.setSavedSessionToken(sessionToken);
            if (resolvedAccount) {
                LocalData_Storage.setSavedSessionAccount(resolvedAccount);
            }
        } else if (
            (event.key === accountKey)
            && (resolvedAccount != null)
            && (event.oldValue === resolvedAccount)
            && isEmptyNewValue
            && (LocalData_Storage.getSavedSessionToken() === sessionToken)
        ) {
            LocalData_Storage.setSavedSessionAccount(resolvedAccount);
        }
    };

    window.addEventListener("storage", onStorage);
    _rotatedSessionGuardCleanup = () => {
        if (typeof window.removeEventListener === "function") {
            window.removeEventListener("storage", onStorage);
        }
    };
    const timerId = globalThis.setTimeout(() => {
        _disarmRotatedSavedSessionGuard();
    }, ROTATED_SESSION_GUARD_MS);
    (timerId as unknown as { unref?: () => void })?.unref?.();
    _rotatedSessionGuardTimerId = timerId;
}

export function setActiveSession(token: string, expireTime: number | null, isPersistent: boolean): void {
    _disarmRotatedSavedSessionGuard();
    _activeSessionToken        = token;
    _activeSessionExpireTime   = expireTime;
    _activeSessionIsPersistent = isPersistent;
}
export function clearActiveSession(): void {
    _disarmRotatedSavedSessionGuard();
    _activeSessionToken        = null;
    _activeSessionExpireTime   = null;
    _activeSessionIsPersistent = false;
}
export function getActiveSessionToken(): string | null {
    return _activeSessionToken;
}
export function getActiveSessionExpireTime(): number | null {
    return _activeSessionExpireTime;
}
export function getActiveSessionIsPersistent(): boolean {
    return _activeSessionIsPersistent;
}

export function getSelfSilentLoginToken(): string | null {
    return _selfSilentLoginToken;
}
export function setSelfSilentLoginToken(token: string | null): void {
    _selfSilentLoginToken = token;
}

export function getIsSelfSilentAccount(): boolean {
    return !!getSelfInfo()?.getIsSilentAccount();
}

export function getSelfUserPrivilege(): AuxiliaryTypes_AuxiliaryTypes.Undefinable<UserPrivilege> {
    return getSelfUserComplexInfo()?.getUserPrivilege();
}
function setSelfUserPrivilege(userPrivilege: UserPrivilege): void {
    getSelfUserComplexInfo()?.setUserPrivilege(userPrivilege);
}
export function getIsSelfAdmin(): boolean {
    return !!getSelfUserPrivilege()?.getIsAdmin();
}
export function getIsSelfMapCommittee(): boolean {
    return !!getSelfUserPrivilege()?.getIsMapCommittee();
}
export function checkCanSelfEditChangeLog(): boolean {
    const privilege = getSelfUserPrivilege();
    return (!!privilege)
        && ((!!privilege.getIsAdmin()) || (!!privilege.getIsChangeLogEditor()));
}
export function getIsSelfChatManager(): boolean {
    return !!getSelfUserPrivilege()?.getIsChatManager();
}
export function getIsSelfAutoTourneyCommittee(): boolean {
    return !!getSelfUserPrivilege()?.getIsAutoTourneyCommittee();
}
export function getIsSelfCampaignManager(): boolean {
    return !!getSelfUserPrivilege()?.getIsCampaignManager();
}
export function getIsSelfRogueLikeManager(): boolean {
    return !!getSelfUserPrivilege()?.getIsRogueLikeManager();
}

export function getSelfNickname(): AuxiliaryTypes_AuxiliaryTypes.Undefinable<string> {
    return getSelfInfo()?.getNickname();
}
function setSelfNickname(nickname: string): void {
    getSelfInfo()?.setNickname(nickname);
}

export function getSelfAvatarId(): AuxiliaryTypes_AuxiliaryTypes.Undefinable<number> {
    return getSelfInfo()?.getUserComplexInfo()?.getAvatarId();
}
export function setSelfAvatarId(avatarId: number): void {
    getSelfInfo()?.getUserComplexInfo()?.setAvatarId(avatarId);
    _syncAuthUserStore();
}

export function getSelfShowMedalIdArray(): number[] {
    return getSelfInfo()?.getUserComplexInfo()?.getUserMedalInfo()?.getShowMedalIdArray() ?? [];
}

export function getSelfMapEditorAutoSaveTime(): AuxiliaryTypes_AuxiliaryTypes.Undefinable<number> {
    return getSelfInfo()?.getUserComplexInfo()?.getMapEditorAutoSaveTime();
}
export function setSelfMapEditorAutoSaveTime(time: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>): void {
    getSelfInfo()?.getUserComplexInfo()?.setMapEditorAutoSaveTime(time);
    _syncAuthUserStore();
}

export function getSelfDiscordInfo(): AuxiliaryTypes_AuxiliaryTypes.Undefinable<UserDiscordInfo> {
    return getSelfUserComplexInfo()?.getUserDiscordInfo();
}
function setSelfDiscordInfo(discordInfo: AuxiliaryTypes_AuxiliaryTypes.Undefinable<UserDiscordInfo>): void {
    getSelfUserComplexInfo()?.setUserDiscordInfo(discordInfo);
}

export function checkHasUserPublicInfo(userId: number): boolean {
    return _userPublicInfoController.hasKey(userId);
}
interface UserPublicAndBriefPatch {
    readonly nickname?         : string;
    readonly avatarId?         : number;
    readonly showMedalIdArray? : readonly number[];
    readonly userPrivilege?    : UserPrivilege;
}

function _patchCachedUserPublicAndBriefInfo(
    userId : number | null | undefined,
    patch  : UserPublicAndBriefPatch,
): void {
    if (userId == null) {
        return;
    }

    if (_userPublicInfoController.hasKey(userId)) {
        const cached = UserPublicInfoResource.getSnapshot(userId).data;
        if (cached != null) {
            const cloned = cached.clone();
            if (patch.nickname !== undefined) {
                cloned.setNickname(patch.nickname);
            }
            if (patch.avatarId !== undefined) {
                cloned.setAvatarId(patch.avatarId);
            }
            if (patch.showMedalIdArray !== undefined) {
                cloned.setShowMedalIdArray([...patch.showMedalIdArray]);
            }
            if (patch.userPrivilege !== undefined) {
                cloned.setUserPrivilege(patch.userPrivilege.clone());
            }
            _userPublicInfoController.setData(userId, cloned);
        }
    }

    const hasBriefPatch = (patch.nickname !== undefined)
        || (patch.avatarId !== undefined)
        || (patch.showMedalIdArray !== undefined);
    if (hasBriefPatch && _userBriefInfoController.hasKey(userId)) {
        const cached = UserBriefInfoResource.getSnapshot(userId).data;
        if (cached != null) {
            const cloned = cached.clone();
            if (patch.nickname !== undefined) {
                cloned.setNickname(patch.nickname);
            }
            if (patch.avatarId !== undefined) {
                cloned.setAvatarId(patch.avatarId);
            }
            if (patch.showMedalIdArray !== undefined) {
                cloned.setShowMedalIdArray([...patch.showMedalIdArray]);
            }
            _userBriefInfoController.setData(userId, cloned);
        }
    }
}

export function getUserPublicInfo(userId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<UserPublicInfo>> {
    return UserPublicInfoResource.load(userId);
}
function setUserPublicInfo(userId: number, info: AuxiliaryTypes_AuxiliaryTypes.Undefinable<UserPublicInfo>): void {
    _userPublicInfoController.setData(userId, info);
}

export function getUserBriefInfo(userId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<UserBriefInfo>> {
    return UserBriefInfoResource.load(userId);
}
function setUserBriefInfo(userId: number, info: AuxiliaryTypes_AuxiliaryTypes.Undefinable<UserBriefInfo>): void {
    _userBriefInfoController.setData(userId, info);
}

export function getUserOnlineState(userId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_AuxiliaryTypes.UserOnlineState>> {
    return UserOnlineStateResource.load(userId);
}
function setUserOnlineState(userId: number, state: AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_AuxiliaryTypes.UserOnlineState>): void {
    _userOnlineStateController.setData(userId, state);
}

export async function getUserNickname(userId: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<string>> {
    return (await getUserPublicInfo(userId))?.getNickname();
}
export async function getUserMrwRankScoreInfo(userId: number, warType: WarTypes_Constants.WarTypeId, playersCount: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<UserMrwRankInfo>> {
    return (await getUserPublicInfo(userId))
        ?.getUserMrwRankInfoArray()
        ?.find(v => (v.getWarType() === warType) && (v.getPlayersCountUnneutral() === playersCount));
}
export async function getUserMpwStatisticsData(userId: number, warType: WarTypes_Constants.WarTypeId, playersCount: number): Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<UserMpwStatistics>> {
    return (await getUserPublicInfo(userId))
        ?.getUserMpwStatisticsArray()
        ?.find(v => (v.getWarType() === warType) && (v.getPlayersCountUnneutral() === playersCount));
}
export function getMapRating(normalMapId: number): AuxiliaryTypes_AuxiliaryTypes.Undefinable<number> {
    return getSelfUserComplexInfo()?.getUserMapRatingArray()?.find(v => v.getNormalMapId() === normalMapId)?.getRating();
}

export function checkCanRegisterAutoTourney(): boolean {
    return getSelfUserComplexInfo()?.getUserRankInfo()?.getMrwArray()?.find(v =>
        ((v.getWarType() === WarTypes_Constants.WarTypeId.MrwFog) || (v.getWarType() === WarTypes_Constants.WarTypeId.MrwStd))  &&
        (v.getPlayersCountUnneutral() === AutoTourneys_Constants.Common.PlayersCountUnneutral),
    )?.getLastWarEndTime() != null;
}

export function getSelfSettings(): AuxiliaryTypes_AuxiliaryTypes.Undefinable<UserSettings> {
    return getSelfUserComplexInfo()?.getUserSettings();
}
export function getSelfSettingsTextureVersion(): Graphics_Constants.TextureVersionId {
    return GameVersions_Utils.getCurrentGameEssentialConfig().textureResolutionTypeId === Graphics_Constants.TextureResolutionId.Trilogy
        ? Graphics_Constants.TextureVersionId.V1
        : (getSelfSettings()?.getUnitAndTileTextureVersion() ?? Graphics_Constants.TextureVersionId.V0);
}
export function getSelfSettingsIsSetPathMode(): boolean {
    return getSelfSettings()?.getIsSetPathMode() ?? false;
}
export function getSelfSettingsCanAcceptNotFollowingMessages(): boolean {
    return !!getSelfSettings()?.getCanAcceptNotFollowingMessages();
}
export function getSelfSettingsIsShowGridBorder(): boolean {
    return !!getSelfSettings()?.getIsShowGridBorder();
}
export function getSelfSettingsIsAutoScrollMap(): boolean {
    return !!getSelfSettings()?.getIsAutoScrollMap();
}
export function getSelfSettingsIsUnitFlickeringOnFullEnergy(): boolean {
    return getSelfSettings()?.getIsUnitFlickeringOnFullEnergy() ?? true;
}
export function getSelfSettingsUnitMoveAniSpeedMultiplierPct(): number {
    return getSelfSettings()?.getUnitMoveAniSpeedMultiplierPct() ?? 100;
}
export function getSelfSettingsIsReplayResultVisible(): boolean {
    return getSelfSettings()?.getIsReplayResultVisible() ?? true;
}
export function getSelfSettingsBgmCodeForLobby(): number {
    return getSelfSettings()?.getSceneBgmSettings()?.getLobbyBgmCode() ?? Sounds_Constants.BgmSfxCode.Lobby;
}
export function getSelfSettingsBgmCodeForMapEditor(): number {
    return getSelfSettings()?.getSceneBgmSettings()?.getMapEditorBgmCode() ?? Sounds_Constants.BgmSfxCode.MapEditor;
}
export function getSelfSettingsCoBgmCodeArray(coCategoryId: number): AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]> {
    return getSelfSettings()?.getCoBgmSettings()?.find(v => (v.getCoCategoryId() ?? 0) === coCategoryId)?.getBgmCodeArray();
}
export function getSelfSettingsIsScreenVibrationEnabled(): boolean {
    return getSelfSettings()?.getIsScreenVibrationEnabled() ?? true;
}

export function getSelfSettingsOpacitySettings(): AuxiliaryTypes_AuxiliaryTypes.Undefinable<UserOpacitySettings> {
    return getSelfSettings()?.getOpacitySettings() ?? null;
}
export function setSelfSettingsOpacitySettings(opacitySettings: UserOpacitySettings): void {
    const selfSettings = getSelfSettings();
    if (selfSettings == null) {
        return;
    }

    selfSettings.setOpacitySettings(opacitySettings);
    _syncAuthUserStore();
    Notifications_Dispatcher.dispatch("UserSettingsOpacitySettingsChanged");
}
export function reqTickSelfSettingsUnitOpacity(): void {
    void AppSessions_UserSettingsController.tickUnitOpacity();
}
function mergeSelfSettingsOpacitySettings(newOpacitySettings: UserOpacitySettings): void {
    const selfSettings = getSelfSettings();
    if (selfSettings == null) {
        return;
    }

    const currentOpacitySettings = selfSettings.getOpacitySettings();
    if (currentOpacitySettings == null) {
        selfSettings.setOpacitySettings(UserOpacitySettings.decode(newOpacitySettings.encode()));
    } else {
        currentOpacitySettings.setTileBaseOpacity(newOpacitySettings.getTileBaseOpacity() ?? currentOpacitySettings.getTileBaseOpacity());
        currentOpacitySettings.setTileDecorationOpacity(newOpacitySettings.getTileDecorationOpacity() ?? currentOpacitySettings.getTileDecorationOpacity());
        currentOpacitySettings.setTileObjectOpacity(newOpacitySettings.getTileObjectOpacity() ?? currentOpacitySettings.getTileObjectOpacity());
        currentOpacitySettings.setUnitOpacity(newOpacitySettings.getUnitOpacity() ?? currentOpacitySettings.getUnitOpacity());
    }

    _syncAuthUserStore();
    Notifications_Dispatcher.dispatch("UserSettingsOpacitySettingsChanged");
}

export function getFollowingUserIdArray(): AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]> {
    return getSelfInfo()?.getUserRelationInfo()?.getFollowingUserIdArray();
}
export function checkIsFollowingUser(userId: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>): boolean {
    return userId == null
        ? false
        : !!getFollowingUserIdArray()?.includes(userId);
}
export function checkIsBlockingUser(userId: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>): boolean {
    return userId == null
        ? false
        : !!getSelfInfo()?.getUserRelationInfo()?.getBlockingUserIdArray()?.includes(userId);
}

export function getFavoriteReplayIdArray(): AuxiliaryTypes_AuxiliaryTypes.Undefinable<number[]> {
    return getSelfUserComplexInfo()?.getFavoriteReplayIdArray();
}
export function checkIsFavoriteReplayId(replayId: number): AuxiliaryTypes_AuxiliaryTypes.Undefinable<boolean> {
    return getSelfUserComplexInfo()?.getFavoriteReplayIdArray().includes(replayId);
}

export function getSelfCawHighScoreInfo(campaignId: number, campaignMapId: number): AuxiliaryTypes_AuxiliaryTypes.Undefinable<UserCawStatistics> {
    return getSelfUserComplexInfo()
        ?.getUserWarStatistics()
        ?.getCawArray()
        ?.find(v => ((v.getCampaignId()) == campaignId) && ((v.getCampaignMapId()) == campaignMapId));
}
function setSelfCawHighScore({ configVersion, campaignId, campaignMapId, campaignMapRevision, highScore }: {
    configVersion       : string;
    campaignId          : number;
    campaignMapId       : number;
    campaignMapRevision : number;
    highScore           : AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>;
}): void {
    const userComplexInfo = getSelfUserComplexInfo();
    if (userComplexInfo == null) {
        return;
    }

    const cawArray      = userComplexInfo.createIfNotExistsUserWarStatistics().getCawArray();
    const existingInfo  = cawArray.find(v => ((v.getCampaignId()) == campaignId) && ((v.getCampaignMapId()) == campaignMapId));
    if (existingInfo != null) {
        const existingConfigVersion = existingInfo.getConfigVersion() ?? ``;
        const existingMapRevision   = existingInfo.getCampaignMapRevision();
        if ((existingConfigVersion == configVersion) && (existingMapRevision == campaignMapRevision)) {
            if ((highScore != null) && (highScore >= (existingInfo.getHighScore() ?? 0))) {
                existingInfo.setHighScore(highScore);
            }

        } else if ((campaignMapRevision > existingMapRevision) || (configVersion.toLowerCase() > existingConfigVersion.toLowerCase())) {
            existingInfo.setCampaignMapRevision(campaignMapRevision);
            existingInfo.setConfigVersion(configVersion);
            existingInfo.setHighScore(highScore);
        }

    } else {
        cawArray.push(UserCawStatistics.fromJson({
            configVersion       : configVersion,
            campaignId          : campaignId,
            campaignMapId       : campaignMapId,
            campaignMapRevision : campaignMapRevision,
            highScore           : highScore,
        }));
    }

    _syncAuthUserStore();
}

function _applyLoginSuccessCommon(userSelfInfo: AuxiliaryTypes_AuxiliaryTypes.Undefinable<UserSelfInfo>): void {
    setIsLoggedIn(true);
    if (userSelfInfo) {
        setSelfInfo(userSelfInfo);
    }

    _syncAuthUserStore();
    _updateDocumentTitle();
    Chat_Gateway.reqGetAllMessages();
    Chat_Gateway.reqGetAllReadProgressList();
}

export function updateOnMsgUserLogin(data: UserLoginResponse, isPersistent = false): void {
    setSelfSilentLoginToken(null);

    const sessionToken = data.getSessionToken?.();
    if (sessionToken) {
        setActiveSession(sessionToken, data.getSessionExpireTime?.() ?? null, isPersistent);
    }

    _applyLoginSuccessCommon(data.getUserSelfInfo());
}
export function updateOnMsgUserLoginBySessionToken(
    data          : UserLoginBySessionTokenResponse,
    sessionToken? : string,
    isPersistent? : boolean,
): void {
    const userSelfInfo  = data.getUserSelfInfo();
    const resolvedToken = sessionToken ?? _activeSessionToken;
    if (resolvedToken) {
        setActiveSession(
            resolvedToken,
            data.getSessionExpireTime?.() ?? _activeSessionExpireTime,
            isPersistent ?? _activeSessionIsPersistent,
        );
    }

    if (userSelfInfo?.getIsSilentAccount()) {
        _selfAccount = null;
    } else {
        setSelfSilentLoginToken(null);
    }

    _applyLoginSuccessCommon(userSelfInfo);
}
export function updateOnMsgUserSilentLogin(data: UserSilentLoginResponse): void {
    _selfAccount = null;

    const silentToken = data.getSilentToken();
    if (silentToken) {
        LocalData_Storage.setSilentLoginToken(silentToken);
        setSelfSilentLoginToken(silentToken);
    }

    const sessionToken = data.getSessionToken?.();
    if (sessionToken) {
        setActiveSession(sessionToken, data.getSessionExpireTime?.() ?? null, false);
    }

    _applyLoginSuccessCommon(data.getUserSelfInfo());
}
export function updateOnMsgUserSetPassword(data: UserSetPasswordResponse): void {
    const sessionToken = data.getSessionToken?.();
    if (sessionToken) {
        const isPersistent = _activeSessionIsPersistent;
        setActiveSession(sessionToken, data.getSessionExpireTime?.() ?? null, isPersistent);
        if (isPersistent && LocalData_Storage.getIsRememberSession()) {
            const account = _selfAccount ?? LocalData_Storage.getSavedSessionAccount();
            _persistAndGuardRotatedSavedSession(sessionToken, account);
        }
    }
}
export function updateOnMsgUserCompleteAccount(data: UserCompleteAccountResponse): void {
    const selfInfo = getSelfInfo();
    if (selfInfo) {
        selfInfo.setIsSilentAccount(false);
    }

    const nickname = data.getNickname();
    if (nickname) {
        setSelfNickname(nickname);
        _patchCachedUserPublicAndBriefInfo(getSelfUserId(), { nickname : nickname });
        _updateDocumentTitle();
    }

    const account = data.getAccount();
    if (account) {
        _selfAccount = account;
        LocalData_Storage.setAccount(account);
    }

    const sessionToken = data.getSessionToken?.();
    if (sessionToken) {
        setActiveSession(sessionToken, data.getSessionExpireTime?.() ?? null, true);
        if (LocalData_Storage.getIsRememberSession()) {
            _persistAndGuardRotatedSavedSession(sessionToken, account ?? null);
        }
    }

    setSelfSilentLoginToken(null);
    LocalData_Storage.clearSilentLoginToken();
    _syncAuthUserStore();
}

export function updateOnMsgUserGetOnlineState(data: UserGetOnlineStateResponse): void {
    setUserOnlineState(
        data.getUserId() ?? 0,
        {
            isOnline              : !!data.getIsOnline(),
            lastActivityTimestamp : data.getLastActivityTime() ?? 0,
        },
    );
}

export function updateOnMsgUserGetPublicInfo(data: UserGetPublicInfoResponse): void {
    setUserPublicInfo(data.getUserId() ?? 0, data.getUserPublicInfo());
}

export function updateOnMsgUserGetBriefInfo(data: UserGetBriefInfoResponse): void {
    setUserBriefInfo(data.getUserId() ?? 0, data.getUserBriefInfo() ?? null);
}

export function updateOnMsgUserSetNickname(data: UserSetNicknameResponse): void {
    const nickname = Helpers_Misc.getExisted(data.getNickname());
    setSelfNickname(nickname);
    _patchCachedUserPublicAndBriefInfo(getSelfUserId(), { nickname : nickname });

    _syncAuthUserStore();
    _updateDocumentTitle();
}
export function updateOnMsgUserSetDiscordInfo(data: UserSetDiscordInfoResponse): void {
    setSelfDiscordInfo(data.getDiscordInfo());
    _syncAuthUserStore();
}
export function updateOnMsgGmSetUserPrivilege(data: GmSetUserPrivilegeResponse): void {
    const userId = data.getUserId() ?? 0;
    const userPrivilege = data.getUserPrivilege() ?? new UserPrivilege();
    if (userId === getSelfUserId()) {
        setSelfUserPrivilege(userPrivilege);
        _syncAuthUserStore();
    }
    _patchCachedUserPublicAndBriefInfo(userId, { userPrivilege : userPrivilege });
}
export function updateOnMsgUserSetSettings(data: UserSetSettingsResponse): void {
    const selfSettings  = getSelfSettings();
    const newSettings   = data.getUserSettings();
    if ((selfSettings == null) || (newSettings == null)) {
        return;
    }

    const oldIsShowGridBorder               = getSelfSettingsIsShowGridBorder();
    const oldVersion                        = getSelfSettingsTextureVersion();
    const oldIsAutoScrollMap                = getSelfSettingsIsAutoScrollMap();
    const oldIsUnitFlickeringOnFullEnergy   = getSelfSettingsIsUnitFlickeringOnFullEnergy();
    const oldIsReplayResultVisible          = getSelfSettingsIsReplayResultVisible();
    const oldIsSetPathMode                  = getSelfSettingsIsSetPathMode();
    const oldUnitMoveAniSpeedMultiplierPct  = getSelfSettingsUnitMoveAniSpeedMultiplierPct();
    const oldCanAcceptNotFollowingMessages  = getSelfSettingsCanAcceptNotFollowingMessages();
    const oldIsScreenVibrationEnabled       = getSelfSettingsIsScreenVibrationEnabled();
    if (newSettings.getIsSetPathMode() != null) {
        selfSettings.setIsSetPathMode(newSettings.getIsSetPathMode());
    }
    if (newSettings.getIsShowGridBorder() != null) {
        selfSettings.setIsShowGridBorder(newSettings.getIsShowGridBorder());
    }
    if (newSettings.getUnitAndTileTextureVersion() != null) {
        selfSettings.setUnitAndTileTextureVersion(newSettings.getUnitAndTileTextureVersion());
    }
    if (newSettings.getIsAutoScrollMap() != null) {
        selfSettings.setIsAutoScrollMap(newSettings.getIsAutoScrollMap());
    }
    if (newSettings.getIsUnitFlickeringOnFullEnergy() != null) {
        selfSettings.setIsUnitFlickeringOnFullEnergy(newSettings.getIsUnitFlickeringOnFullEnergy());
    }
    if (newSettings.getUnitMoveAniSpeedMultiplierPct() != null) {
        selfSettings.setUnitMoveAniSpeedMultiplierPct(newSettings.getUnitMoveAniSpeedMultiplierPct());
    }
    if (newSettings.getIsReplayResultVisible() != null) {
        selfSettings.setIsReplayResultVisible(newSettings.getIsReplayResultVisible());
    }
    if (newSettings.getCanAcceptNotFollowingMessages() != null) {
        selfSettings.setCanAcceptNotFollowingMessages(newSettings.getCanAcceptNotFollowingMessages());
    }
    if (newSettings.getIsScreenVibrationEnabled() != null) {
        selfSettings.setIsScreenVibrationEnabled(newSettings.getIsScreenVibrationEnabled());
    }

    {
        const opacitySettings = newSettings.getOpacitySettings();
        if (opacitySettings != null) {
            mergeSelfSettingsOpacitySettings(opacitySettings);
        } else {
            _syncAuthUserStore();
        }
    }

    if (oldVersion !== getSelfSettingsTextureVersion()) {
        Common_Model_CommonModel.updateOnUnitAndTileTextureVersionChanged();
        Notifications_Dispatcher.dispatch("UnitAndTileTextureVersionChanged");
    }
    if (oldIsShowGridBorder !== getSelfSettingsIsShowGridBorder()) {
        Notifications_Dispatcher.dispatch("UserSettingsIsShowGridBorderChanged");
    }
    if (oldIsAutoScrollMap !== getSelfSettingsIsAutoScrollMap()) {
        Notifications_Dispatcher.dispatch("UserSettingsIsAutoScrollMapChanged");
    }
    if (oldIsUnitFlickeringOnFullEnergy !== getSelfSettingsIsUnitFlickeringOnFullEnergy()) {
        Notifications_Dispatcher.dispatch("UserSettingsIsUnitFlickeringOnFullEnergyChanged");
    }
    if (oldUnitMoveAniSpeedMultiplierPct !== getSelfSettingsUnitMoveAniSpeedMultiplierPct()) {
        Notifications_Dispatcher.dispatch("UserSettingsUnitMoveAniSpeedMultiplierPctChanged");
    }
    if (oldIsReplayResultVisible !== getSelfSettingsIsReplayResultVisible()) {
        Notifications_Dispatcher.dispatch("UserSettingsIsReplayResultVisibleChanged");
    }
    if (oldIsSetPathMode !== getSelfSettingsIsSetPathMode()) {
        Notifications_Dispatcher.dispatch("UserSettingsIsSetPathModeChanged");
    }
    if (oldCanAcceptNotFollowingMessages !== getSelfSettingsCanAcceptNotFollowingMessages()) {
        Notifications_Dispatcher.dispatch("UserSettingsCanAcceptNotFollowingMessagesChanged");
    }
    if (oldIsScreenVibrationEnabled !== getSelfSettingsIsScreenVibrationEnabled()) {
        Notifications_Dispatcher.dispatch("UserSettingsIsScreenVibrationEnabledChanged");
    }
}
export function updateOnMsgUserSetMapRating(data: UserSetMapRatingResponse): void {
    const complexInfo   = Helpers_Misc.getExisted(getSelfUserComplexInfo());
    const normalMapId   = data.getNormalMapId();
    const rating        = data.getRating();
    const array         = complexInfo.getUserMapRatingArray();
    const info          = array.find(v => v.getNormalMapId() === normalMapId);
    if (info) {
        info.setRating(rating);
    } else {
        array.push(UserMapRating.fromJson({
            normalMapId : normalMapId,
            rating      : rating,
        }));
    }

    _syncAuthUserStore();
}
export function updateOnMsgUserSetAvatarId(data: UserSetAvatarIdResponse): void {
    const avatarId = Helpers_Misc.getExisted(data.getAvatarId(), Utils_ClientErrorCode.ClientErrorCode.UserModel_UpdateOnMsgUserSetAvatarId_00);
    setSelfAvatarId(avatarId);
    _patchCachedUserPublicAndBriefInfo(getSelfUserId(), { avatarId : avatarId });
}
export function updateOnMsgUserSetMapEditorAutoSaveTime(data: UserSetMapEditorAutoSaveTimeResponse): void {
    setSelfMapEditorAutoSaveTime(data.getTime());
}
export function updateOnMsgUserSetCoBgmSettings(data: UserSetCoBgmSettingsResponse): void {
    const selfSettings = getSelfSettings();
    if (selfSettings == null) {
        return;
    }

    const coCategoryId  = Helpers_Misc.getExisted(data.getCoCategoryId());
    const bgmCodeArray  = data.getBgmCodeArray();
    const coBgmSettings = selfSettings.getCoBgmSettings();
    const index         = coBgmSettings.findIndex(v => v.getCoCategoryId() === coCategoryId);
    if (index >= 0) {
        if (bgmCodeArray) {
            coBgmSettings[index].setBgmCodeArray(bgmCodeArray);
        } else {
            coBgmSettings.splice(index, 1);
        }
    } else {
        if (bgmCodeArray) {
            coBgmSettings.push(CoBgmSettings.fromJson({
                coCategoryId : coCategoryId,
                bgmCodeArray : bgmCodeArray,
            }));
        }
    }

    _syncAuthUserStore();
}
export function updateOnMsgUserSetSceneBgmSettings(data: UserSetSceneBgmSettingsResponse): void {
    const selfSettings = getSelfSettings();
    if (selfSettings == null) {
        return;
    }

    const oldSceneBgmSettings   = selfSettings.createIfNotExistsSceneBgmSettings();
    const newSceneBgmSettings   = data.getSceneBgmSettings();
    {
        const lobbyBgmCode = newSceneBgmSettings?.getLobbyBgmCode();
        if (lobbyBgmCode != null) {
            oldSceneBgmSettings.setLobbyBgmCode(lobbyBgmCode);
        }
    }
    {
        const mapEditorBgmCode = newSceneBgmSettings?.getMapEditorBgmCode();
        if (mapEditorBgmCode != null) {
            oldSceneBgmSettings.setMapEditorBgmCode(mapEditorBgmCode);
        }
    }

    _syncAuthUserStore();
}
export function updateOnMsgUserSetRelation(data: UserSetRelationResponse): void {
    const selfInfo = getSelfInfo();
    if (selfInfo == null) {
        return;
    }

    const userId                = Helpers_Misc.getExisted(data.getTargetUserId());
    const relationInfo          = selfInfo.createIfNotExistsUserRelationInfo();
    const followingUserIdArray  = relationInfo.getFollowingUserIdArray();
    if (data.getIsFollowing()) {
        Helpers_Collection.addElementToListIfNotExists(followingUserIdArray, userId);
    } else {
        Helpers_Collection.deleteElementFromList(followingUserIdArray, userId);
    }

    const blockingUserIdArray = relationInfo.getBlockingUserIdArray();
    if (data.getIsBlocking()) {
        Helpers_Collection.addElementToListIfNotExists(blockingUserIdArray, userId);
    } else {
        Helpers_Collection.deleteElementFromList(blockingUserIdArray, userId);
    }

    _syncAuthUserStore();
}
export function updateOnMsgUserSetShowMedalIdArray(data: UserSetShowMedalIdArrayResponse): void {
    const selfInfo = getSelfInfo();
    if (selfInfo == null) {
        return;
    }

    const showMedalIdArray = data.getShowMedalIdArray();
    selfInfo.createIfNotExistsUserComplexInfo().createIfNotExistsUserMedalInfo().setShowMedalIdArray(showMedalIdArray);
    _patchCachedUserPublicAndBriefInfo(getSelfUserId(), { showMedalIdArray : showMedalIdArray });
    _syncAuthUserStore();
}
export function updateOnMsgUserModifyFavoriteReplayIdArray(data: UserModifyFavoriteReplayIdArrayResponse): void {
    const info = getSelfUserComplexInfo();
    if (info == null) {
        return;
    }

    const replayIdSet = new Set(info.getFavoriteReplayIdArray());
    for (const replayId of data.getAddIdArray()) {
        replayIdSet.add(replayId);
    }
    for (const replayId of data.getDeleteIdArray()) {
        replayIdSet.delete(replayId);
    }
    info.setFavoriteReplayIdArray([...replayIdSet]);
    _syncAuthUserStore();
}
export function updateOnMsgUserRequestEmailVerificationCode(data: UserRequestEmailVerificationCodeResponse): void {
    const selfInfo = getSelfInfo();
    if (selfInfo) {
        const complexInfo = selfInfo.createIfNotExistsUserComplexInfo();
        complexInfo.setUnverifiedEmailAddress(data.getEmailAddress());
        complexInfo.setEmailVerificationEndTimestamp(data.getEndTimestamp());
        _syncAuthUserStore();
    }
}
export function updateOnMsgUserVerifyEmail(data: UserVerifyEmailResponse): void {
    const info = getSelfInfo();
    if (info) {
        info.setEmailAddress(data.getEmailAddress());
        _syncAuthUserStore();
    }
}

export function updateOnMsgCampaignValidateWar(data: CampaignValidateWarResponse): void {
    setSelfCawHighScore({
        configVersion       : data.getConfigVersion() ?? ``,
        campaignId          : data.getCampaignId() ?? 0,
        campaignMapId       : data.getCampaignMapId() ?? 0,
        campaignMapRevision : data.getCampaignMapRevision() ?? 0,
        highScore           : null,
    });
}
export function updateOnMsgCampaignGetScore(data:CampaignGetScoreResponse): void {
    setSelfCawHighScore({
        configVersion       : data.getConfigVersion() ?? ``,
        campaignId          : data.getCampaignId() ?? 0,
        campaignMapId       : data.getCampaignMapId() ?? 0,
        campaignMapRevision : data.getCampaignMapRevision() ?? 0,
        highScore           : data.getHighScore(),
    });
}

function _onNotifyNetworkDisconnected(): void {
    setIsLoggedIn(false);
    _syncAuthUserStore();
}
function _onNotifyMsgUserLogout(data: Notifications_Mapping.Mapping["MsgUserLogout"]): void {
    const reason = (data.msg).getReason();
    if (reason === Users_Constants.LogoutTypeId.SelfRequest) {
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0005);
    } else if (reason === Users_Constants.LogoutTypeId.LoginCollision) {
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0006);
    } else if (reason === Users_Constants.LogoutTypeId.NetworkFailure) {
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0013);
    } else if (reason === Users_Constants.LogoutTypeId.AccountBanned) {
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A1075);
    } else if (reason === Users_Constants.LogoutTypeId.PasswordChanged) {
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A1076);
    } else if (reason === Users_Constants.LogoutTypeId.AccountCompleted) {
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A1077);
    } else if (reason === Users_Constants.LogoutTypeId.SessionRevoked) {
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A1078);
    }

    setIsLoggedIn(false);
    _syncAuthUserStore();
}

function _updateDocumentTitle(): void {
    const nickname  = getSelfNickname();
    const prefix    = _getDocumentTitlePrefix();
    Helpers_Compatibility.setDocumentTitle(nickname == null ? prefix : `${prefix} - ${nickname}`);
}
function _getDocumentTitlePrefix(): string {
    switch (Helpers_AppEnv.getGameVersion()) {
        case GameVersions_Constants.TypeName.Legacy       : return `TW Classic`;
        case GameVersions_Constants.TypeName.Trilogy      : return `TW Tri.`;
        case GameVersions_Constants.TypeName.Test         : return `TW Exp.`;
        case GameVersions_Constants.TypeName.Dor          : return `TW DoR`;
        case GameVersions_Constants.TypeName.TinyWars2    : return `TW2`;
        default                                             : return `TW`;
    }
}
