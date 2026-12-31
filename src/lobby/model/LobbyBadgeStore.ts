import {
    AppSessions_AuthUserStore,
    AuxiliaryTypes_ExternalStore,
    Chat_Store,
    LocalData_Storage,
    Mail_Model_MailStore,
    Notifications_Dispatcher,
    WarTypes_Constants,
} from "../../internal.ts";

export interface MyTurnWarBadgeItem {
    readonly warId   : number;
    readonly warType : number;
}

export interface ServerBadgeSummarySnapshot {
    readonly myTurnWarArray             : readonly MyTurnWarBadgeItem[];
    readonly mcrActionableRoomIdArray   : readonly number[];
    readonly ccrActionableRoomIdArray   : readonly number[];
    readonly mfrActionableRoomIdArray   : readonly number[];
    readonly mrrActionableRoomIdArray   : readonly number[];
    readonly mmrActionableRoomIdArray   : readonly number[];
    readonly atrActionableRoomIdArray   : readonly number[];
    readonly watchRequestedWarIdArray   : readonly number[];
    readonly registrationTourneyIdArray : readonly number[];
    readonly reviewingMapCount          : number;
}

export interface LobbyBadgeSnapshot {
    readonly isHydrated                        : boolean;
    readonly lastSyncedAtMs                    : number | null;
    readonly server                            : ServerBadgeSummarySnapshot;
    readonly hasMyTurnMcwWar                   : boolean;
    readonly hasMyTurnMrwWar                   : boolean;
    readonly hasMyTurnMmwWar                   : boolean;
    readonly hasMyTurnAtwWar                   : boolean;
    readonly hasMyTurnMfwWar                   : boolean;
    readonly hasMyTurnCcwWar                   : boolean;
    readonly hasAnyMyTurnWar                   : boolean;
    readonly hasMcrActionableRoom              : boolean;
    readonly hasCcrActionableRoom              : boolean;
    readonly hasMfrActionableRoom              : boolean;
    readonly hasMrrActionableRoom              : boolean;
    readonly hasMmrActionableRoom              : boolean;
    readonly hasAtrActionableRoom              : boolean;
    readonly hasAnyActionableRoom              : boolean;
    readonly hasWatchRequest                   : boolean;
    readonly unnotifiedRegistrationTourneyIds  : readonly number[];
    readonly hasAutoTourneyRegistrationRed     : boolean;
    readonly hasReviewingMaps                  : boolean;
    readonly unreadMailCount                   : number;
    readonly hasUnreadMail                     : boolean;
    readonly hasUnreadChat                     : boolean;
    readonly isSilentAccount                   : boolean;
    readonly hasMultiCustomModeRed             : boolean;
    readonly hasMultiFreeModeRed               : boolean;
    readonly hasMultiCoopModeRed               : boolean;
    readonly hasMultiMatchModeRed              : boolean;
    readonly hasAutoTourneyModeRed             : boolean;
    readonly hasRankedModeRed                  : boolean;
    readonly hasMultiPlayerRedWithoutRanked    : boolean;
    readonly hasMultiPlayerRedWithRanked       : boolean;
    readonly hasGameSettingsRed                : boolean;
    readonly hasStartButtonRed                 : boolean;
    readonly revision                          : number;
}

export type LobbyBadgeListener = AuxiliaryTypes_ExternalStore.StoreListener<LobbyBadgeSnapshot>;

const _EMPTY_NUMBER_ARRAY: readonly number[] = Object.freeze([]);
const _EMPTY_MY_TURN_WAR_ARRAY: readonly MyTurnWarBadgeItem[] = Object.freeze([]);

const _EMPTY_SERVER_SUMMARY: ServerBadgeSummarySnapshot = Object.freeze({
    myTurnWarArray             : _EMPTY_MY_TURN_WAR_ARRAY,
    mcrActionableRoomIdArray   : _EMPTY_NUMBER_ARRAY,
    ccrActionableRoomIdArray   : _EMPTY_NUMBER_ARRAY,
    mfrActionableRoomIdArray   : _EMPTY_NUMBER_ARRAY,
    mrrActionableRoomIdArray   : _EMPTY_NUMBER_ARRAY,
    mmrActionableRoomIdArray   : _EMPTY_NUMBER_ARRAY,
    atrActionableRoomIdArray   : _EMPTY_NUMBER_ARRAY,
    watchRequestedWarIdArray   : _EMPTY_NUMBER_ARRAY,
    registrationTourneyIdArray : _EMPTY_NUMBER_ARRAY,
    reviewingMapCount          : 0,
});

const _INITIAL_SNAPSHOT: LobbyBadgeSnapshot = Object.freeze({
    isHydrated                       : false,
    lastSyncedAtMs                   : null,
    server                           : _EMPTY_SERVER_SUMMARY,
    hasMyTurnMcwWar                  : false,
    hasMyTurnMrwWar                  : false,
    hasMyTurnMmwWar                  : false,
    hasMyTurnAtwWar                  : false,
    hasMyTurnMfwWar                  : false,
    hasMyTurnCcwWar                  : false,
    hasAnyMyTurnWar                  : false,
    hasMcrActionableRoom             : false,
    hasCcrActionableRoom             : false,
    hasMfrActionableRoom             : false,
    hasMrrActionableRoom             : false,
    hasMmrActionableRoom             : false,
    hasAtrActionableRoom             : false,
    hasAnyActionableRoom             : false,
    hasWatchRequest                  : false,
    unnotifiedRegistrationTourneyIds : _EMPTY_NUMBER_ARRAY,
    hasAutoTourneyRegistrationRed    : false,
    hasReviewingMaps                 : false,
    unreadMailCount                  : 0,
    hasUnreadMail                    : false,
    hasUnreadChat                    : false,
    isSilentAccount                  : false,
    hasMultiCustomModeRed            : false,
    hasMultiFreeModeRed              : false,
    hasMultiCoopModeRed              : false,
    hasMultiMatchModeRed             : false,
    hasAutoTourneyModeRed            : false,
    hasRankedModeRed                 : false,
    hasMultiPlayerRedWithoutRanked   : false,
    hasMultiPlayerRedWithRanked      : false,
    hasGameSettingsRed               : false,
    hasStartButtonRed                : false,
    revision                         : 0,
});

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<LobbyBadgeSnapshot>(_INITIAL_SNAPSHOT);
let _lastSyncedAtMs: number | null = null;

function _isMcwWarType(warType: number): boolean {
    return (warType === WarTypes_Constants.WarTypeId.McwStd) || (warType === WarTypes_Constants.WarTypeId.McwFog);
}

function _isMrwWarType(warType: number): boolean {
    return (warType === WarTypes_Constants.WarTypeId.MrwStd) || (warType === WarTypes_Constants.WarTypeId.MrwFog);
}

function _isMfwWarType(warType: number): boolean {
    return (warType === WarTypes_Constants.WarTypeId.MfwStd) || (warType === WarTypes_Constants.WarTypeId.MfwFog);
}

function _isCcwWarType(warType: number): boolean {
    return (warType === WarTypes_Constants.WarTypeId.CcwStd) || (warType === WarTypes_Constants.WarTypeId.CcwFog);
}

function _isMmwWarType(warType: number): boolean {
    return (warType === WarTypes_Constants.WarTypeId.MmwStd) || (warType === WarTypes_Constants.WarTypeId.MmwFog);
}

function _isAtwWarType(warType: number): boolean {
    return (warType === WarTypes_Constants.WarTypeId.AtwStd) || (warType === WarTypes_Constants.WarTypeId.AtwFog);
}

function _isMpwWarType(warType: number): boolean {
    return _isMcwWarType(warType)
        || _isMrwWarType(warType)
        || _isMfwWarType(warType)
        || _isCcwWarType(warType)
        || _isMmwWarType(warType)
        || _isAtwWarType(warType);
}

function _normalizeNumberArray(values: readonly number[]): readonly number[] {
    if (values.length === 0) {
        return _EMPTY_NUMBER_ARRAY;
    }
    const sorted = Array.from(new Set(values)).sort((a, b) => a - b);
    return Object.freeze(sorted);
}

function _normalizeMyTurnWarArray(items: readonly MyTurnWarBadgeItem[]): readonly MyTurnWarBadgeItem[] {
    if (items.length === 0) {
        return _EMPTY_MY_TURN_WAR_ARRAY;
    }
    const byWarId = new Map<number, MyTurnWarBadgeItem>();
    for (const item of items) {
        byWarId.set(item.warId, Object.freeze({
            warId   : item.warId,
            warType : item.warType,
        }));
    }
    const sorted = Array.from(byWarId.values()).sort((a, b) => {
        if (a.warId !== b.warId) {
            return a.warId - b.warId;
        }
        return a.warType - b.warType;
    });
    return Object.freeze(sorted);
}

function _normalizeServerSummary(summary: ServerBadgeSummarySnapshot): ServerBadgeSummarySnapshot {
    const rawCount = summary.reviewingMapCount ?? 0;
    const reviewingMapCount = Number.isFinite(rawCount) ? Math.max(0, Math.trunc(rawCount)) : 0;

    return Object.freeze({
        myTurnWarArray             : _normalizeMyTurnWarArray(summary.myTurnWarArray),
        mcrActionableRoomIdArray   : _normalizeNumberArray(summary.mcrActionableRoomIdArray),
        ccrActionableRoomIdArray   : _normalizeNumberArray(summary.ccrActionableRoomIdArray),
        mfrActionableRoomIdArray   : _normalizeNumberArray(summary.mfrActionableRoomIdArray),
        mrrActionableRoomIdArray   : _normalizeNumberArray(summary.mrrActionableRoomIdArray),
        mmrActionableRoomIdArray   : _normalizeNumberArray(summary.mmrActionableRoomIdArray),
        atrActionableRoomIdArray   : _normalizeNumberArray(summary.atrActionableRoomIdArray),
        watchRequestedWarIdArray   : _normalizeNumberArray(summary.watchRequestedWarIdArray),
        registrationTourneyIdArray : _normalizeNumberArray(summary.registrationTourneyIdArray),
        reviewingMapCount          : reviewingMapCount,
    });
}

function _areNumberArraysEqual(a: readonly number[], b: readonly number[]): boolean {
    if (a === b) {
        return true;
    }
    if (a.length !== b.length) {
        return false;
    }
    for (let i = 0; i < a.length; ++i) {
        if (a[i] !== b[i]) {
            return false;
        }
    }
    return true;
}

function _areMyTurnWarArraysEqual(a: readonly MyTurnWarBadgeItem[], b: readonly MyTurnWarBadgeItem[]): boolean {
    if (a === b) {
        return true;
    }
    if (a.length !== b.length) {
        return false;
    }
    for (let i = 0; i < a.length; ++i) {
        if ((a[i].warId !== b[i].warId) || (a[i].warType !== b[i].warType)) {
            return false;
        }
    }
    return true;
}

function _areServerSummariesEqual(a: ServerBadgeSummarySnapshot, b: ServerBadgeSummarySnapshot): boolean {
    return (a.reviewingMapCount === b.reviewingMapCount)
        && _areMyTurnWarArraysEqual(a.myTurnWarArray, b.myTurnWarArray)
        && _areNumberArraysEqual(a.mcrActionableRoomIdArray, b.mcrActionableRoomIdArray)
        && _areNumberArraysEqual(a.ccrActionableRoomIdArray, b.ccrActionableRoomIdArray)
        && _areNumberArraysEqual(a.mfrActionableRoomIdArray, b.mfrActionableRoomIdArray)
        && _areNumberArraysEqual(a.mrrActionableRoomIdArray, b.mrrActionableRoomIdArray)
        && _areNumberArraysEqual(a.mmrActionableRoomIdArray, b.mmrActionableRoomIdArray)
        && _areNumberArraysEqual(a.atrActionableRoomIdArray, b.atrActionableRoomIdArray)
        && _areNumberArraysEqual(a.watchRequestedWarIdArray, b.watchRequestedWarIdArray)
        && _areNumberArraysEqual(a.registrationTourneyIdArray, b.registrationTourneyIdArray);
}

function _computeUnnotifiedRegistrationTourneyIds(registrationTourneyIdArray: readonly number[]): readonly number[] {
    if (registrationTourneyIdArray.length === 0) {
        return _EMPTY_NUMBER_ARRAY;
    }
    const filtered = registrationTourneyIdArray.filter(id => !LocalData_Storage.getIsAutoTourneyNotified(id));
    if (filtered.length === 0) {
        return _EMPTY_NUMBER_ARRAY;
    }
    return Object.freeze(filtered);
}

function _buildSnapshot(
    prev           : LobbyBadgeSnapshot,
    isHydrated     : boolean,
    lastSyncedAtMs : number | null,
    server         : ServerBadgeSummarySnapshot,
): LobbyBadgeSnapshot {
    const mailSnap = Mail_Model_MailStore.getSnapshot();
    const unreadMailCount = mailSnap.unreadCount;
    const hasUnreadMail = mailSnap.hasUnread;
    const authSnap = AppSessions_AuthUserStore.getSnapshot();
    const blockingUserIdArray = authSnap.relations.blockingUserIdArray;
    const blockingSet = blockingUserIdArray.length > 0 ? new Set(blockingUserIdArray) : null;
    const hasUnreadChat = Chat_Store.selectHasAnyUnread(Chat_Store.getSnapshot(), blockingSet);
    const isSilentAccount = authSnap.auth.isSilentAccount;
    const unnotifiedRegistrationTourneyIds = _computeUnnotifiedRegistrationTourneyIds(server.registrationTourneyIdArray);

    const isServerEqual = _areServerSummariesEqual(prev.server, server);
    if (
        (prev.isHydrated === isHydrated)
        && isServerEqual
        && (prev.unreadMailCount === unreadMailCount)
        && (prev.hasUnreadMail === hasUnreadMail)
        && (prev.hasUnreadChat === hasUnreadChat)
        && (prev.isSilentAccount === isSilentAccount)
        && _areNumberArraysEqual(prev.unnotifiedRegistrationTourneyIds, unnotifiedRegistrationTourneyIds)
    ) {
        return prev;
    }

    const resolvedServer = isServerEqual ? prev.server : server;
    const resolvedUnnotified = _areNumberArraysEqual(prev.unnotifiedRegistrationTourneyIds, unnotifiedRegistrationTourneyIds)
        ? prev.unnotifiedRegistrationTourneyIds
        : unnotifiedRegistrationTourneyIds;

    let hasMyTurnMcwWar = false;
    let hasMyTurnMrwWar = false;
    let hasMyTurnMmwWar = false;
    let hasMyTurnAtwWar = false;
    let hasMyTurnMfwWar = false;
    let hasMyTurnCcwWar = false;
    for (const item of resolvedServer.myTurnWarArray) {
        if (_isMcwWarType(item.warType)) {
            hasMyTurnMcwWar = true;
        } else if (_isMrwWarType(item.warType)) {
            hasMyTurnMrwWar = true;
        } else if (_isMmwWarType(item.warType)) {
            hasMyTurnMmwWar = true;
        } else if (_isAtwWarType(item.warType)) {
            hasMyTurnAtwWar = true;
        } else if (_isMfwWarType(item.warType)) {
            hasMyTurnMfwWar = true;
        } else if (_isCcwWarType(item.warType)) {
            hasMyTurnCcwWar = true;
        }
    }

    const hasAnyMyTurnWar = hasMyTurnMcwWar
        || hasMyTurnMrwWar
        || hasMyTurnMmwWar
        || hasMyTurnAtwWar
        || hasMyTurnMfwWar
        || hasMyTurnCcwWar;

    const hasMcrActionableRoom = resolvedServer.mcrActionableRoomIdArray.length > 0;
    const hasCcrActionableRoom = resolvedServer.ccrActionableRoomIdArray.length > 0;
    const hasMfrActionableRoom = resolvedServer.mfrActionableRoomIdArray.length > 0;
    const hasMrrActionableRoom = resolvedServer.mrrActionableRoomIdArray.length > 0;
    const hasMmrActionableRoom = resolvedServer.mmrActionableRoomIdArray.length > 0;
    const hasAtrActionableRoom = resolvedServer.atrActionableRoomIdArray.length > 0;
    const hasAnyActionableRoom = hasMcrActionableRoom
        || hasCcrActionableRoom
        || hasMfrActionableRoom
        || hasMrrActionableRoom
        || hasMmrActionableRoom
        || hasAtrActionableRoom;

    const hasWatchRequest = resolvedServer.watchRequestedWarIdArray.length > 0;
    const hasAutoTourneyRegistrationRed = resolvedUnnotified.length > 0;
    const hasReviewingMaps = resolvedServer.reviewingMapCount > 0;

    const hasMultiCustomModeRed = hasMyTurnMcwWar || hasMcrActionableRoom || hasWatchRequest;
    const hasMultiFreeModeRed = hasMyTurnMfwWar || hasMfrActionableRoom;
    const hasMultiCoopModeRed = hasMyTurnCcwWar || hasCcrActionableRoom;
    const hasMultiMatchModeRed = hasMyTurnMmwWar || hasMmrActionableRoom;
    const hasAutoTourneyModeRed = hasMyTurnAtwWar || hasAtrActionableRoom || hasAutoTourneyRegistrationRed;
    const hasRankedModeRed = hasMyTurnMrwWar || hasMrrActionableRoom;

    const hasMultiPlayerRedWithoutRanked = hasMultiCustomModeRed
        || hasMultiFreeModeRed
        || hasMultiCoopModeRed
        || hasMultiMatchModeRed
        || hasAutoTourneyModeRed;
    const hasMultiPlayerRedWithRanked = hasMultiPlayerRedWithoutRanked || hasRankedModeRed;
    const hasGameSettingsRed = hasUnreadMail || hasReviewingMaps;
    const hasStartButtonRed = hasUnreadChat || hasMultiPlayerRedWithRanked || hasGameSettingsRed;

    return Object.freeze({
        isHydrated                       : isHydrated,
        lastSyncedAtMs                   : lastSyncedAtMs,
        server                           : resolvedServer,
        hasMyTurnMcwWar                  : hasMyTurnMcwWar,
        hasMyTurnMrwWar                  : hasMyTurnMrwWar,
        hasMyTurnMmwWar                  : hasMyTurnMmwWar,
        hasMyTurnAtwWar                  : hasMyTurnAtwWar,
        hasMyTurnMfwWar                  : hasMyTurnMfwWar,
        hasMyTurnCcwWar                  : hasMyTurnCcwWar,
        hasAnyMyTurnWar                  : hasAnyMyTurnWar,
        hasMcrActionableRoom             : hasMcrActionableRoom,
        hasCcrActionableRoom             : hasCcrActionableRoom,
        hasMfrActionableRoom             : hasMfrActionableRoom,
        hasMrrActionableRoom             : hasMrrActionableRoom,
        hasMmrActionableRoom             : hasMmrActionableRoom,
        hasAtrActionableRoom             : hasAtrActionableRoom,
        hasAnyActionableRoom             : hasAnyActionableRoom,
        hasWatchRequest                  : hasWatchRequest,
        unnotifiedRegistrationTourneyIds : resolvedUnnotified,
        hasAutoTourneyRegistrationRed    : hasAutoTourneyRegistrationRed,
        hasReviewingMaps                 : hasReviewingMaps,
        unreadMailCount                  : unreadMailCount,
        hasUnreadMail                    : hasUnreadMail,
        hasUnreadChat                    : hasUnreadChat,
        isSilentAccount                  : isSilentAccount,
        hasMultiCustomModeRed            : hasMultiCustomModeRed,
        hasMultiFreeModeRed              : hasMultiFreeModeRed,
        hasMultiCoopModeRed              : hasMultiCoopModeRed,
        hasMultiMatchModeRed             : hasMultiMatchModeRed,
        hasAutoTourneyModeRed            : hasAutoTourneyModeRed,
        hasRankedModeRed                 : hasRankedModeRed,
        hasMultiPlayerRedWithoutRanked   : hasMultiPlayerRedWithoutRanked,
        hasMultiPlayerRedWithRanked      : hasMultiPlayerRedWithRanked,
        hasGameSettingsRed               : hasGameSettingsRed,
        hasStartButtonRed                : hasStartButtonRed,
        revision                         : prev.revision + 1,
    });
}

export function getSnapshot(): LobbyBadgeSnapshot {
    return _store.getSnapshot();
}

export function getLastSyncedAtMs(): number | null {
    return _lastSyncedAtMs;
}

export function subscribe(listener: LobbyBadgeListener): () => void {
    return _store.subscribe(listener);
}

export function applyServerSummary(
    summary    : ServerBadgeSummarySnapshot,
    syncedAtMs : number,
): LobbyBadgeSnapshot {
    _lastSyncedAtMs = syncedAtMs;
    const prev = _store.getSnapshot();
    const normalizedServer = _normalizeServerSummary(summary);
    const next = _buildSnapshot(prev, true, syncedAtMs, normalizedServer);
    if (next === prev) {
        return prev;
    }
    _store.setState(next);
    Notifications_Dispatcher.dispatch("LobbyBadgeUpdated");
    return next;
}

export function recomputeDerived(): LobbyBadgeSnapshot {
    const prev = _store.getSnapshot();
    const next = _buildSnapshot(prev, prev.isHydrated, prev.lastSyncedAtMs, prev.server);
    if (next === prev) {
        return prev;
    }
    _store.setState(next);
    Notifications_Dispatcher.dispatch("LobbyBadgeUpdated");
    return next;
}

export function clear(): LobbyBadgeSnapshot {
    _lastSyncedAtMs = null;
    const prev = _store.getSnapshot();
    const next = _store.reset(false);
    if (next !== prev) {
        Notifications_Dispatcher.dispatch("LobbyBadgeUpdated");
    }
    return next;
}

export function reset(clearListeners = true): LobbyBadgeSnapshot {
    if (!clearListeners) {
        return clear();
    }
    _lastSyncedAtMs = null;
    return _store.reset(true);
}

export function resetForTest(): LobbyBadgeSnapshot {
    return reset(true);
}

export function selectIsRedForAllMyWars(
    snapshot          : LobbyBadgeSnapshot,
    ignoreWarIdArray? : readonly number[],
): boolean {
    const myTurnWarArray = snapshot.server.myTurnWarArray;
    if (myTurnWarArray.length === 0) {
        return false;
    }
    if ((ignoreWarIdArray == null) || (ignoreWarIdArray.length === 0)) {
        return myTurnWarArray.some(item => _isMpwWarType(item.warType));
    }
    const ignoreSet = new Set(ignoreWarIdArray);
    return myTurnWarArray.some(item => _isMpwWarType(item.warType) && (!ignoreSet.has(item.warId)));
}
