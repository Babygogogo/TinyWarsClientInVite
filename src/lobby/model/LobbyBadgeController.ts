import {
    AppSessions_ActiveWarStore,
    AppSessions_AuthUserStore,
    AppSessions_DomainReadModelRegistry,
    AppSessions_NavigationStore,
    type AppSessions_NavigationTypes,
    Chat_Store,
    Lobby_BadgeGateway,
    Lobby_BadgeStore,
    Logger,
    Mail_Model_MailStore,
    Notifications_Dispatcher,
    type Notifications_Mapping,
    type Notifications_Types,
    Users_Model,
    WatchWar_Model_WwModel,
} from "../../internal.ts";
import type { S as MsgLobbyGetBadgeSummaryS } from "../../proto/schema/CommonProto/NetMessage/MsgLobbyGetBadgeSummary/S.ts";
import type { WoContainer } from "../../proto/schema/CommonProto/WarOperation/WoContainer.ts";

export const REFRESH_DEBOUNCE_MS = 400;
export const SOFT_REFRESH_COOLDOWN_MS = 15_000;

let _isInitialized = false;
let _generation = 0;
let _debounceTimerId: ReturnType<typeof setTimeout> | null = null;
let _inFlightPromise: Promise<Lobby_BadgeStore.LobbyBadgeSnapshot> | null = null;
let _hasPendingFollowUp = false;
let _lastRouteType: AppSessions_NavigationTypes.MainRoute["type"] | null = null;
let _unsubscribeList: Array<() => void> = [];

function _cancelPendingRefresh(): void {
    if (_debounceTimerId != null) {
        globalThis.clearTimeout(_debounceTimerId);
        _debounceTimerId = null;
    }
    _hasPendingFollowUp = false;
    _inFlightPromise = null;
}

function _handleNetworkDisconnected(): void {
    ++_generation;
    _cancelPendingRefresh();
}

function _handleUserLogout(): void {
    ++_generation;
    _cancelPendingRefresh();
    Lobby_BadgeStore.clear();
}

function _handleResetForTest(): void {
    ++_generation;
    _cancelPendingRefresh();
    Lobby_BadgeStore.reset(true);
}

function _getActiveMultiPlayerWarId(): number | null {
    const activeWar = AppSessions_ActiveWarStore.getActiveWar();
    if ((activeWar == null) || (activeWar.kind !== "MultiPlayerWar")) {
        return null;
    }
    const war = activeWar.war as { getWarId?: () => number | null | undefined };
    return typeof war.getWarId === "function" ? (war.getWarId() ?? null) : null;
}

function _isBadgeRelevantWarOperation(actionContainer: WoContainer | null | undefined): boolean {
    if (actionContainer == null) {
        return true;
    }
    return actionContainer.checkHasWoPlayerEndTurn()
        || actionContainer.checkHasWoSystemEndTurn()
        || actionContainer.checkHasWoSystemBeginTurn()
        || actionContainer.checkHasWoSystemEndWar()
        || actionContainer.checkHasWoPlayerSurrender()
        || actionContainer.checkHasWoSystemDestroyPlayerForce()
        || actionContainer.checkHasWoSystemHandleBootPlayer()
        || actionContainer.checkHasWoSystemVoteForDraw();
}

function _onNotifyAutoTourneyRegistrationNotifiedChanged(): void {
    Lobby_BadgeStore.recomputeDerived();
}

function _onNotifyGameShown(): void {
    requestSoftRefresh();
}

function _onNotifyMsgMpwCommonGetWarTimestamp(data: Notifications_Mapping.Mapping["MsgMpwCommonGetWarTimestamp"]): void {
    const warId = data?.msg.getWarId();
    if ((warId != null) && (warId === _getActiveMultiPlayerWarId())) {
        return;
    }
    scheduleRefresh();
}

function _onNotifyMsgMpwExecuteWarOperation(data: Notifications_Mapping.Mapping["MsgMpwExecuteWarOperation"]): void {
    const warId = data?.msg.getWarId();
    if ((warId != null) && (warId === _getActiveMultiPlayerWarId()) && (!_isBadgeRelevantWarOperation(data?.msg.getActionContainer()))) {
        return;
    }
    scheduleRefresh();
}

function _onNotifyBwPlayerIndexInTurnChanged(): void {
    if (_getActiveMultiPlayerWarId() != null) {
        scheduleRefresh();
    }
}

const _NOTIFY_EVENTS: Notifications_Types.Listener[] = [
    { type : "AutoTourneyRegistrationNotifiedChanged", callback : _onNotifyAutoTourneyRegistrationNotifiedChanged },
    { type : "GameShown",                              callback : _onNotifyGameShown },

    { type : "MsgMpwCommonGetWarTimestamp",            callback : _onNotifyMsgMpwCommonGetWarTimestamp },
    { type : "MsgMpwExecuteWarOperation",              callback : _onNotifyMsgMpwExecuteWarOperation },
    { type : "BwPlayerIndexInTurnChanged",             callback : _onNotifyBwPlayerIndexInTurnChanged },
    { type : "MsgMpwCommonBroadcastGameStart",         callback : scheduleRefresh },
    { type : "MsgMpwCommonSyncWar",                    callback : scheduleRefresh },
    { type : "MsgMpwCommonHandleBoot",                 callback : scheduleRefresh },

    { type : "MsgMcrGetJoinedRoomIdArray",             callback : scheduleRefresh },
    { type : "MsgMcrGetRoomPlayerInfo",                callback : scheduleRefresh },
    { type : "MsgMcrDeleteRoom",                       callback : scheduleRefresh },
    { type : "MsgMcrExitRoom",                         callback : scheduleRefresh },

    { type : "MsgCcrGetJoinedRoomIdArray",             callback : scheduleRefresh },
    { type : "MsgCcrGetRoomPlayerInfo",                callback : scheduleRefresh },
    { type : "MsgCcrDeleteRoom",                       callback : scheduleRefresh },
    { type : "MsgCcrExitRoom",                         callback : scheduleRefresh },

    { type : "MsgMfrGetJoinedRoomIdArray",             callback : scheduleRefresh },
    { type : "MsgMfrGetRoomPlayerInfo",                callback : scheduleRefresh },
    { type : "MsgMfrDeleteRoom",                       callback : scheduleRefresh },
    { type : "MsgMfrExitRoom",                         callback : scheduleRefresh },

    { type : "MsgMrrGetJoinedRoomIdArray",             callback : scheduleRefresh },
    { type : "MsgMrrSetBannedCoIdArray",               callback : scheduleRefresh },
    { type : "MsgMrrSetSelfSettings",                  callback : scheduleRefresh },
    { type : "MsgMrrDeleteRoomByServer",               callback : scheduleRefresh },

    { type : "MsgMmrGetJoinedRoomIdArray",             callback : scheduleRefresh },
    { type : "MsgMmrSetBannedCoIdArray",               callback : scheduleRefresh },
    { type : "MsgMmrSetSelfSettings",                  callback : scheduleRefresh },
    { type : "MsgMmrDeleteRoomByServer",               callback : scheduleRefresh },

    { type : "MsgAtrGetJoinedRoomIdArray",             callback : scheduleRefresh },
    { type : "MsgAtrSetBannedCoIdArray",               callback : scheduleRefresh },
    { type : "MsgAtrSetSelfSettings",                  callback : scheduleRefresh },
    { type : "MsgAtrDeleteRoomByServer",               callback : scheduleRefresh },

    { type : "MsgMpwWatchGetIncomingInfo",             callback : scheduleRefresh },
    { type : "MsgMpwWatchHandleRequest",               callback : scheduleRefresh },
    { type : "MsgMpwWatchDeleteWatcher",               callback : scheduleRefresh },

    { type : "MsgAtGetPhaseInfo",                      callback : scheduleRefresh },
    { type : "MsgAtCreateTourney",                     callback : scheduleRefresh },
    { type : "MsgAtDeleteLastTourney",                 callback : scheduleRefresh },

    { type : "MsgMmReviewMap",                         callback : scheduleRefresh },
    { type : "MsgMmAddIgnoredReviewingMap",            callback : scheduleRefresh },
    { type : "MsgMeSubmitNormalMap",                   callback : scheduleRefresh },
];

export function getGeneration(): number {
    return _generation;
}

export function init(): void {
    if (_isInitialized) {
        return;
    }
    _isInitialized = true;

    _unsubscribeList.push(Chat_Store.subscribe(() => {
        Lobby_BadgeStore.recomputeDerived();
    }));
    _unsubscribeList.push(Mail_Model_MailStore.subscribe(() => {
        Lobby_BadgeStore.recomputeDerived();
    }));
    _unsubscribeList.push(AppSessions_AuthUserStore.subscribe(() => {
        Lobby_BadgeStore.recomputeDerived();
    }));

    _lastRouteType = AppSessions_NavigationStore.getCurrentRoute().type;
    _unsubscribeList.push(AppSessions_NavigationStore.subscribe(snapshot => {
        const nextRouteType = snapshot.currentRoute.type;
        const prevRouteType = _lastRouteType;
        _lastRouteType = nextRouteType;
        if ((nextRouteType === "Lobby") && (prevRouteType !== "Lobby")) {
            requestSoftRefresh();
        }
    }));

    _unsubscribeList.push(Notifications_Dispatcher.addEventListeners(_NOTIFY_EVENTS, null));
    Lobby_BadgeStore.recomputeDerived();
}

export function resetForTest(): void {
    const unsubscribes = _unsubscribeList;
    _unsubscribeList = [];
    for (const unsubscribe of unsubscribes) {
        unsubscribe();
    }
    _isInitialized = false;
    _lastRouteType = null;
    _handleResetForTest();
}

export function applyServerResponse(data: MsgLobbyGetBadgeSummaryS): Lobby_BadgeStore.LobbyBadgeSnapshot {
    const myTurnWarArray: Lobby_BadgeStore.MyTurnWarBadgeItem[] = [];
    for (const item of data.getMyTurnWarArray()) {
        const warId = item.getWarId();
        const warType = item.getWarType();
        if ((warId != null) && (warType != null)) {
            myTurnWarArray.push({
                warId   : warId,
                warType : warType,
            });
        }
    }

    const watchRequestedWarIdArray = Array.from(new Set(data.getWatchRequestedWarIdArray())).sort((a, b) => a - b);
    const summary: Lobby_BadgeStore.ServerBadgeSummarySnapshot = {
        myTurnWarArray             : myTurnWarArray,
        mcrActionableRoomIdArray   : data.getMcrActionableRoomIdArray(),
        ccrActionableRoomIdArray   : data.getCcrActionableRoomIdArray(),
        mfrActionableRoomIdArray   : data.getMfrActionableRoomIdArray(),
        mrrActionableRoomIdArray   : data.getMrrActionableRoomIdArray(),
        mmrActionableRoomIdArray   : data.getMmrActionableRoomIdArray(),
        atrActionableRoomIdArray   : data.getAtrActionableRoomIdArray(),
        watchRequestedWarIdArray   : watchRequestedWarIdArray,
        registrationTourneyIdArray : data.getRegistrationTourneyIdArray(),
        reviewingMapCount          : data.getReviewingMapCount() ?? 0,
    };

    // Sync WwModel before dispatching LobbyBadgeUpdated so synchronous listeners see consistent state.
    WatchWar_Model_WwModel.setRequestedWarIdArray(watchRequestedWarIdArray);
    return Lobby_BadgeStore.applyServerSummary(summary, Date.now());
}

export function scheduleRefresh(): void {
    if (!Users_Model.getIsLoggedIn()) {
        return;
    }

    if (_debounceTimerId != null) {
        globalThis.clearTimeout(_debounceTimerId);
    }
    _hasPendingFollowUp = false;

    const generation = _generation;
    _debounceTimerId = globalThis.setTimeout(() => {
        _debounceTimerId = null;
        if ((generation !== _generation) || (!Users_Model.getIsLoggedIn())) {
            return;
        }
        if (_inFlightPromise != null) {
            _hasPendingFollowUp = true;
            return;
        }
        void refreshNow();
    }, REFRESH_DEBOUNCE_MS);
}

export function requestSoftRefresh(): void {
    if (!Users_Model.getIsLoggedIn()) {
        return;
    }

    const snap = Lobby_BadgeStore.getSnapshot();
    const lastSyncedAtMs = Lobby_BadgeStore.getLastSyncedAtMs();
    if (snap.isHydrated && (lastSyncedAtMs != null) && ((Date.now() - lastSyncedAtMs) < SOFT_REFRESH_COOLDOWN_MS)) {
        return;
    }
    void refreshNow();
}

export function refreshNow(): Promise<Lobby_BadgeStore.LobbyBadgeSnapshot> {
    if (!Users_Model.getIsLoggedIn()) {
        return Promise.resolve(Lobby_BadgeStore.getSnapshot());
    }
    if (_inFlightPromise != null) {
        return _inFlightPromise;
    }

    if (_debounceTimerId != null) {
        globalThis.clearTimeout(_debounceTimerId);
        _debounceTimerId = null;
    }
    _hasPendingFollowUp = false;

    const generation = _generation;
    const promise = (async (): Promise<Lobby_BadgeStore.LobbyBadgeSnapshot> => {
        try {
            await Lobby_BadgeGateway.reqLobbyGetBadgeSummary({ silentErrorToast : true });
        } catch (error) {
            Logger.warn("[Lobby_BadgeController] refreshNow failed:", error);
        } finally {
            if (generation === _generation) {
                _inFlightPromise = null;
                if (_hasPendingFollowUp && (_debounceTimerId == null) && Users_Model.getIsLoggedIn()) {
                    _hasPendingFollowUp = false;
                    void refreshNow();
                }
            }
        }
        return Lobby_BadgeStore.getSnapshot();
    })();

    _inFlightPromise = promise;
    return promise;
}

export function ensureHydrated(): Promise<Lobby_BadgeStore.LobbyBadgeSnapshot> {
    if (!Users_Model.getIsLoggedIn()) {
        return Promise.resolve(Lobby_BadgeStore.getSnapshot());
    }

    const snap = Lobby_BadgeStore.getSnapshot();
    if (snap.isHydrated) {
        return Promise.resolve(snap);
    }

    return refreshNow();
}

AppSessions_DomainReadModelRegistry.register({
    id                    : "Lobby_BadgeController",
    scope                 : "user",
    reconnectPolicy       : "none",
    onNetworkDisconnected : _handleNetworkDisconnected,
    onUserLogout          : _handleUserLogout,
    onResetForTest        : _handleResetForTest,
});
