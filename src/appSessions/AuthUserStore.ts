import {
    AuxiliaryTypes_ExternalStore,
    type Graphics_Constants,
} from "../internal.ts";

export type AuthUserAuthSlice = Readonly<{
    isLoggedIn      : boolean;
    userId          : number | null;
    account         : string | null;
    isSilentAccount : boolean;
}>;

export type AuthUserDiscordInfoSnapshot = Readonly<{
    discordId                   : string | null;
    ignoreRankPhaseNotification : boolean;
    ignoreTurnNotification      : boolean;
    ignoreRoomNotification      : boolean;
}>;

export type AuthUserProfileSlice = Readonly<{
    nickname                      : string | null;
    avatarId                      : number | null;
    emailAddress                  : string | null;
    unverifiedEmailAddress        : string | null;
    emailVerificationEndTimestamp : number | null;
    showMedalIdArray              : readonly number[];
    discordInfo                   : AuthUserDiscordInfoSnapshot | null;
}>;

export type AuthUserPrivilegesSlice = Readonly<{
    isAdmin                : boolean;
    isMapCommittee         : boolean;
    isChangeLogEditor      : boolean;
    isChatManager          : boolean;
    isAutoTourneyCommittee : boolean;
    isCampaignManager      : boolean;
    isRogueLikeManager     : boolean;
}>;

export type AuthUserOpacitySettingsSnapshot = Readonly<{
    tileBaseOpacity       : number | null;
    tileDecorationOpacity : number | null;
    tileObjectOpacity     : number | null;
    unitOpacity           : number | null;
}>;

export type AuthUserSettingsSlice = Readonly<{
    textureVersion                : Graphics_Constants.TextureVersionId;
    isSetPathMode                 : boolean;
    isShowGridBorder              : boolean;
    isAutoScrollMap               : boolean;
    isUnitFlickeringOnFullEnergy  : boolean;
    isReplayResultVisible         : boolean;
    canAcceptNotFollowingMessages : boolean;
    unitMoveAniSpeedMultiplierPct : number;
    isScreenVibrationEnabled      : boolean;
    lobbyBgmCode                  : number;
    mapEditorBgmCode              : number;
    mapEditorAutoSaveTime         : number | null;
    opacitySettings               : AuthUserOpacitySettingsSnapshot | null;
}>;

export type AuthUserRelationsSlice = Readonly<{
    followingUserIdArray  : readonly number[];
    blockingUserIdArray   : readonly number[];
    favoriteReplayIdArray : readonly number[];
}>;

export type AuthUserSnapshot = Readonly<{
    auth       : AuthUserAuthSlice;
    profile    : AuthUserProfileSlice;
    privileges : AuthUserPrivilegesSlice;
    settings   : AuthUserSettingsSlice;
    relations  : AuthUserRelationsSlice;
    revision   : number;
}>;

export interface AuthUserProjectionInput {
    auth               : AuthUserAuthSlice;
    profile            : AuthUserProfileSlice;
    privileges         : AuthUserPrivilegesSlice;
    settings           : AuthUserSettingsSlice;
    relations?         : AuthUserRelationsSlice;
    forceBumpRevision? : boolean;
}

export type AuthUserListener = AuxiliaryTypes_ExternalStore.StoreListener<AuthUserSnapshot>;

const _INITIAL_AUTH: AuthUserAuthSlice = Object.freeze({
    isLoggedIn      : false,
    userId          : null,
    account         : null,
    isSilentAccount : false,
});

const _INITIAL_PROFILE: AuthUserProfileSlice = Object.freeze({
    nickname                      : null,
    avatarId                      : null,
    emailAddress                  : null,
    unverifiedEmailAddress        : null,
    emailVerificationEndTimestamp : null,
    showMedalIdArray              : Object.freeze([]),
    discordInfo                   : null,
});

const _INITIAL_PRIVILEGES: AuthUserPrivilegesSlice = Object.freeze({
    isAdmin                : false,
    isMapCommittee         : false,
    isChangeLogEditor      : false,
    isChatManager          : false,
    isAutoTourneyCommittee : false,
    isCampaignManager      : false,
    isRogueLikeManager     : false,
});

// Literal defaults match Graphics_Constants.TextureVersionId.V0 (0),
// Sounds_Constants.BgmSfxCode.Lobby (10000), and MapEditor (10100) to avoid TDZ/runtime deps.
const _INITIAL_SETTINGS: AuthUserSettingsSlice = Object.freeze({
    textureVersion                : 0 as Graphics_Constants.TextureVersionId,
    isSetPathMode                 : false,
    isShowGridBorder              : false,
    isAutoScrollMap               : false,
    isUnitFlickeringOnFullEnergy  : true,
    isReplayResultVisible         : true,
    canAcceptNotFollowingMessages : false,
    unitMoveAniSpeedMultiplierPct : 100,
    isScreenVibrationEnabled      : true,
    lobbyBgmCode                  : 10000,
    mapEditorBgmCode              : 10100,
    mapEditorAutoSaveTime         : null,
    opacitySettings               : null,
});

const _INITIAL_RELATIONS: AuthUserRelationsSlice = Object.freeze({
    followingUserIdArray  : Object.freeze([]),
    blockingUserIdArray   : Object.freeze([]),
    favoriteReplayIdArray : Object.freeze([]),
});

const _INITIAL_SNAPSHOT: AuthUserSnapshot = Object.freeze({
    auth       : _INITIAL_AUTH,
    profile    : _INITIAL_PROFILE,
    privileges : _INITIAL_PRIVILEGES,
    settings   : _INITIAL_SETTINGS,
    relations  : _INITIAL_RELATIONS,
    revision   : 0,
});

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<AuthUserSnapshot>(_INITIAL_SNAPSHOT);

function _areNumberArraysEqual(a: readonly number[], b: readonly number[]): boolean {
    if (a === b) {
        return true;
    }
    if (a.length !== b.length) {
        return false;
    }
    for (let i = 0; i < a.length; ++i) {
        if (!Object.is(a[i], b[i])) {
            return false;
        }
    }
    return true;
}

function _areNullableObjectsShallowEqual<T extends object>(a: T | null, b: T | null): boolean {
    if (a === b) {
        return true;
    }
    if (a === null || b === null) {
        return false;
    }
    return AuxiliaryTypes_ExternalStore.shallowEqual(a, b);
}

function _resolveAuthSlice(
    prev : AuthUserAuthSlice,
    next : AuthUserAuthSlice,
): AuthUserAuthSlice {
    if (AuxiliaryTypes_ExternalStore.shallowEqual(prev, next)) {
        return prev;
    }
    return Object.freeze({
        isLoggedIn      : next.isLoggedIn,
        userId          : next.userId,
        account         : next.account,
        isSilentAccount : next.isSilentAccount,
    });
}

function _resolvePrivilegesSlice(
    prev : AuthUserPrivilegesSlice,
    next : AuthUserPrivilegesSlice,
): AuthUserPrivilegesSlice {
    if (AuxiliaryTypes_ExternalStore.shallowEqual(prev, next)) {
        return prev;
    }
    return Object.freeze({
        isAdmin                : next.isAdmin,
        isMapCommittee         : next.isMapCommittee,
        isChangeLogEditor      : next.isChangeLogEditor,
        isChatManager          : next.isChatManager,
        isAutoTourneyCommittee : next.isAutoTourneyCommittee,
        isCampaignManager      : next.isCampaignManager,
        isRogueLikeManager     : next.isRogueLikeManager,
    });
}

function _resolveDiscordInfo(
    prev : AuthUserDiscordInfoSnapshot | null,
    next : AuthUserDiscordInfoSnapshot | null,
): AuthUserDiscordInfoSnapshot | null {
    if (_areNullableObjectsShallowEqual(prev, next)) {
        return prev;
    }
    if (next === null) {
        return null;
    }
    return Object.freeze({
        discordId                   : next.discordId,
        ignoreRankPhaseNotification : next.ignoreRankPhaseNotification,
        ignoreTurnNotification      : next.ignoreTurnNotification,
        ignoreRoomNotification      : next.ignoreRoomNotification,
    });
}

function _resolveProfileSlice(
    prev : AuthUserProfileSlice,
    next : AuthUserProfileSlice,
): AuthUserProfileSlice {
    const showMedalIdArray = _areNumberArraysEqual(prev.showMedalIdArray, next.showMedalIdArray)
        ? prev.showMedalIdArray
        : Object.freeze([...next.showMedalIdArray]);
    const discordInfo = _resolveDiscordInfo(prev.discordInfo, next.discordInfo);

    if (
        Object.is(prev.nickname, next.nickname)
        && Object.is(prev.avatarId, next.avatarId)
        && Object.is(prev.emailAddress, next.emailAddress)
        && Object.is(prev.unverifiedEmailAddress, next.unverifiedEmailAddress)
        && Object.is(prev.emailVerificationEndTimestamp, next.emailVerificationEndTimestamp)
        && Object.is(prev.showMedalIdArray, showMedalIdArray)
        && Object.is(prev.discordInfo, discordInfo)
    ) {
        return prev;
    }

    return Object.freeze({
        nickname                      : next.nickname,
        avatarId                      : next.avatarId,
        emailAddress                  : next.emailAddress,
        unverifiedEmailAddress        : next.unverifiedEmailAddress,
        emailVerificationEndTimestamp : next.emailVerificationEndTimestamp,
        showMedalIdArray              : showMedalIdArray,
        discordInfo                   : discordInfo,
    });
}

function _resolveOpacitySettings(
    prev : AuthUserOpacitySettingsSnapshot | null,
    next : AuthUserOpacitySettingsSnapshot | null,
): AuthUserOpacitySettingsSnapshot | null {
    if (_areNullableObjectsShallowEqual(prev, next)) {
        return prev;
    }
    if (next === null) {
        return null;
    }
    return Object.freeze({
        tileBaseOpacity       : next.tileBaseOpacity,
        tileDecorationOpacity : next.tileDecorationOpacity,
        tileObjectOpacity     : next.tileObjectOpacity,
        unitOpacity           : next.unitOpacity,
    });
}

function _resolveSettingsSlice(
    prev : AuthUserSettingsSlice,
    next : AuthUserSettingsSlice,
): AuthUserSettingsSlice {
    const opacitySettings = _resolveOpacitySettings(prev.opacitySettings, next.opacitySettings);

    if (
        Object.is(prev.textureVersion, next.textureVersion)
        && Object.is(prev.isSetPathMode, next.isSetPathMode)
        && Object.is(prev.isShowGridBorder, next.isShowGridBorder)
        && Object.is(prev.isAutoScrollMap, next.isAutoScrollMap)
        && Object.is(prev.isUnitFlickeringOnFullEnergy, next.isUnitFlickeringOnFullEnergy)
        && Object.is(prev.isReplayResultVisible, next.isReplayResultVisible)
        && Object.is(prev.canAcceptNotFollowingMessages, next.canAcceptNotFollowingMessages)
        && Object.is(prev.unitMoveAniSpeedMultiplierPct, next.unitMoveAniSpeedMultiplierPct)
        && Object.is(prev.isScreenVibrationEnabled, next.isScreenVibrationEnabled)
        && Object.is(prev.lobbyBgmCode, next.lobbyBgmCode)
        && Object.is(prev.mapEditorBgmCode, next.mapEditorBgmCode)
        && Object.is(prev.mapEditorAutoSaveTime, next.mapEditorAutoSaveTime)
        && Object.is(prev.opacitySettings, opacitySettings)
    ) {
        return prev;
    }

    return Object.freeze({
        textureVersion                : next.textureVersion,
        isSetPathMode                 : next.isSetPathMode,
        isShowGridBorder              : next.isShowGridBorder,
        isAutoScrollMap               : next.isAutoScrollMap,
        isUnitFlickeringOnFullEnergy  : next.isUnitFlickeringOnFullEnergy,
        isReplayResultVisible         : next.isReplayResultVisible,
        canAcceptNotFollowingMessages : next.canAcceptNotFollowingMessages,
        unitMoveAniSpeedMultiplierPct : next.unitMoveAniSpeedMultiplierPct,
        isScreenVibrationEnabled      : next.isScreenVibrationEnabled,
        lobbyBgmCode                  : next.lobbyBgmCode,
        mapEditorBgmCode              : next.mapEditorBgmCode,
        mapEditorAutoSaveTime         : next.mapEditorAutoSaveTime,
        opacitySettings               : opacitySettings,
    });
}

function _resolveRelationsSlice(
    prev : AuthUserRelationsSlice,
    next?: AuthUserRelationsSlice,
): AuthUserRelationsSlice {
    if (next === undefined) {
        return prev;
    }

    const followingUserIdArray = _areNumberArraysEqual(prev.followingUserIdArray, next.followingUserIdArray)
        ? prev.followingUserIdArray
        : Object.freeze([...next.followingUserIdArray]);
    const blockingUserIdArray = _areNumberArraysEqual(prev.blockingUserIdArray, next.blockingUserIdArray)
        ? prev.blockingUserIdArray
        : Object.freeze([...next.blockingUserIdArray]);
    const favoriteReplayIdArray = _areNumberArraysEqual(prev.favoriteReplayIdArray, next.favoriteReplayIdArray)
        ? prev.favoriteReplayIdArray
        : Object.freeze([...next.favoriteReplayIdArray]);

    if (
        Object.is(prev.followingUserIdArray, followingUserIdArray)
        && Object.is(prev.blockingUserIdArray, blockingUserIdArray)
        && Object.is(prev.favoriteReplayIdArray, favoriteReplayIdArray)
    ) {
        return prev;
    }

    return Object.freeze({
        followingUserIdArray  : followingUserIdArray,
        blockingUserIdArray   : blockingUserIdArray,
        favoriteReplayIdArray : favoriteReplayIdArray,
    });
}

export function getSnapshot(): AuthUserSnapshot {
    return _store.getSnapshot();
}

export function subscribe(listener: AuthUserListener): () => void {
    return _store.subscribe(listener);
}

export function applyProjection(next: AuthUserProjectionInput): AuthUserSnapshot {
    return _store.update((prev) => {
        const auth       = _resolveAuthSlice(prev.auth, next.auth);
        const profile    = _resolveProfileSlice(prev.profile, next.profile);
        const privileges = _resolvePrivilegesSlice(prev.privileges, next.privileges);
        const settings   = _resolveSettingsSlice(prev.settings, next.settings);
        const relations  = _resolveRelationsSlice(prev.relations, next.relations);

        if (
            !next.forceBumpRevision
            && Object.is(auth, prev.auth)
            && Object.is(profile, prev.profile)
            && Object.is(privileges, prev.privileges)
            && Object.is(settings, prev.settings)
            && Object.is(relations, prev.relations)
        ) {
            return prev;
        }

        return Object.freeze({
            auth       : auth,
            profile    : profile,
            privileges : privileges,
            settings   : settings,
            relations  : relations,
            revision   : prev.revision + 1,
        });
    });
}

export function reset(): AuthUserSnapshot {
    return _store.reset(true);
}
