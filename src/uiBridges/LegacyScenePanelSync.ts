import {
    AppSessions_ActiveWarStore,
    AppSessions_NavigationStore,
    type AppSessions_NavigationTypes,
    AppSessions_SessionDraftStore,
    GamePanels_Dict,
    GamePanels_Manager,
    type GamePanels_Types,
    Logger,
    type MultiFreeRoom_Model_MfrRoomCreator,
    type ReplayWar_Types,
} from "../internalLegacy.ts";

let _unsubscribe: (() => void) | null = null;
let _lastSyncedRoute: AppSessions_NavigationTypes.MainRoute | null = null;

export function install(): () => void {
    if (_unsubscribe != null) {
        return _unsubscribe;
    }

    _lastSyncedRoute = AppSessions_NavigationStore.getCurrentRoute();

    const rawUnsubscribe = AppSessions_NavigationStore.subscribe(_onNavigationChanged);
    const unsubscribe = () => {
        if (_unsubscribe !== unsubscribe) {
            return;
        }
        rawUnsubscribe();
        _unsubscribe     = null;
        _lastSyncedRoute = null;
    };
    _unsubscribe = unsubscribe;
    return unsubscribe;
}

function _openLobbyCommonPanels(extraPanelExceptions: GamePanels_Types.PanelConfig<unknown>[] = []): void {
    const dict = GamePanels_Dict.getDict();
    GamePanels_Manager.closeAllPanelsExcept([
        dict.BroadcastPanel,
        dict.LobbyBackgroundPanel,
        dict.LobbyTopRightPanel,
        ...extraPanelExceptions,
    ]);
    GamePanels_Manager.openPanel(dict.BroadcastPanel, void 0);
    GamePanels_Manager.openPanel(dict.LobbyBackgroundPanel, void 0);
    GamePanels_Manager.openPanel(dict.LobbyTopRightPanel, void 0);
}

function _onNavigationChanged(snapshot: AppSessions_NavigationTypes.NavigationSnapshot): void {
    const route = snapshot.currentRoute;
    if (route === _lastSyncedRoute) {
        return;
    }

    _lastSyncedRoute = route;
    const dict = GamePanels_Dict.getDict();

    switch (route.type) {
        case "Boot": {
            return;
        }
        case "Login": {
            GamePanels_Manager.closeAllPanelsExcept([
                dict.UserLoginBackgroundPanel,
                dict.UserLoginPanel,
                dict.BroadcastPanel,
            ]);
            GamePanels_Manager.openPanel(dict.UserLoginBackgroundPanel, void 0);
            GamePanels_Manager.openPanel(dict.UserLoginPanel, void 0);
            GamePanels_Manager.openPanel(dict.BroadcastPanel, void 0);
            return;
        }
        case "Lobby": {
            GamePanels_Manager.closeAllPanelsExcept([
                dict.BroadcastPanel,
                dict.LobbyBackgroundPanel,
                dict.LobbyBottomPanel,
                dict.LobbyTopPanel,
                dict.LobbyTopRightPanel,
                dict.LobbyPanel,
            ]);
            GamePanels_Manager.openPanel(dict.BroadcastPanel, void 0);
            GamePanels_Manager.openPanel(dict.LobbyBackgroundPanel, void 0);
            GamePanels_Manager.openPanel(dict.LobbyBottomPanel, void 0);
            GamePanels_Manager.openPanel(dict.LobbyTopPanel, void 0);
            GamePanels_Manager.openPanel(dict.LobbyTopRightPanel, void 0);
            GamePanels_Manager.openPanel(dict.LobbyPanel, void 0);
            return;
        }
        case "LobbyShell": {
            _openLobbyCommonPanels();
            return;
        }
        case "MultiPlayerWar": {
            const activeWar = AppSessions_ActiveWarStore.getActiveWar();
            if (activeWar?.kind !== route.type) {
                return;
            }
            const war = activeWar.war;
            GamePanels_Manager.closeAllPanelsExcept([
                dict.BwBackgroundPanel,
                dict.BroadcastPanel,
            ]);
            GamePanels_Manager.openPanel(dict.BwBackgroundPanel, void 0);
            GamePanels_Manager.openPanel(dict.MpwTopPanel, { war : war });
            GamePanels_Manager.openPanel(dict.MpwSidePanel, { war : war });
            GamePanels_Manager.openPanel(dict.ActionPlannerPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwTileBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwUnitBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BroadcastPanel, void 0);
            return;
        }
        case "SinglePlayerWar": {
            const activeWar = AppSessions_ActiveWarStore.getActiveWar();
            if (activeWar?.kind !== route.type) {
                return;
            }
            const war = activeWar.war;
            GamePanels_Manager.closeAllPanelsExcept([
                dict.BwBackgroundPanel,
                dict.BroadcastPanel,
            ]);
            GamePanels_Manager.openPanel(dict.BwBackgroundPanel, void 0);
            GamePanels_Manager.openPanel(dict.SpwTopPanel, { war : war });
            GamePanels_Manager.openPanel(dict.SpwSidePanel, { war : war });
            GamePanels_Manager.openPanel(dict.ActionPlannerPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwTileBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwUnitBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BroadcastPanel, void 0);
            return;
        }
        case "ReplayWar": {
            const activeWar = AppSessions_ActiveWarStore.getActiveWar();
            if (activeWar?.kind !== route.type) {
                return;
            }
            const war = activeWar.war;
            GamePanels_Manager.closeAllPanelsExcept([
                dict.BwBackgroundPanel,
                dict.BroadcastPanel,
            ]);
            GamePanels_Manager.openPanel(dict.BwBackgroundPanel, void 0);
            GamePanels_Manager.openPanel(dict.RwTopPanel, { war : war });
            GamePanels_Manager.openPanel(dict.ActionPlannerPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwTileBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwUnitBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BroadcastPanel, void 0);
            return;
        }
        case "HalfwayReplayWar": {
            const activeWar = AppSessions_ActiveWarStore.getActiveWar();
            if (activeWar?.kind !== route.type) {
                return;
            }
            const war = activeWar.war;
            GamePanels_Manager.closeAllPanelsExcept([
                dict.BwBackgroundPanel,
                dict.BroadcastPanel,
            ]);
            GamePanels_Manager.openPanel(dict.BwBackgroundPanel, void 0);
            GamePanels_Manager.openPanel(dict.HrwTopPanel, { war : war });
            GamePanels_Manager.openPanel(dict.ActionPlannerPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwTileBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwUnitBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BroadcastPanel, void 0);
            return;
        }
        case "MapEditorWar": {
            const activeWar = AppSessions_ActiveWarStore.getActiveWar();
            if (activeWar?.kind !== route.type) {
                return;
            }
            const war = activeWar.war;
            GamePanels_Manager.closeAllPanelsExcept([
                dict.BwBackgroundPanel,
                dict.BroadcastPanel,
            ]);
            GamePanels_Manager.openPanel(dict.BwBackgroundPanel, void 0);
            GamePanels_Manager.openPanel(dict.MeTopPanel, void 0);
            GamePanels_Manager.openPanel(dict.ActionPlannerPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwTileBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwUnitBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BroadcastPanel, void 0);
            return;
        }
        case "MpwMyWarList": {
            _openLobbyCommonPanels();
            GamePanels_Manager.openPanel(dict.MpwMyWarListPanel, void 0);
            return;
        }
        case "SpmWarList": {
            _openLobbyCommonPanels();
            GamePanels_Manager.openPanel(dict.SpmWarListPanel, void 0);
            return;
        }
        case "RwReplayList": {
            const openData = (route.draftId != null)
                ? AppSessions_SessionDraftStore.getDraft<ReplayWar_Types.ReplayListOpenData>(route.draftId)
                : undefined;
            _openLobbyCommonPanels();
            GamePanels_Manager.openPanel(dict.RwReplayListPanel, openData ?? {
                filter               : null,
                usePreviousFilter    : true,
                usePreviousPageIndex : true,
            });
            return;
        }
        case "WatchWarList": {
            _openLobbyCommonPanels();
            GamePanels_Manager.openPanel(dict.WwOngoingWarsPanel, void 0);
            return;
        }
        case "McrRoomInfo": {
            _openLobbyCommonPanels();
            GamePanels_Manager.openPanel(dict.McrRoomInfoPanel, { roomId : route.roomId });
            return;
        }
        case "CcrRoomInfo": {
            _openLobbyCommonPanels();
            GamePanels_Manager.openPanel(dict.CcrRoomInfoPanel, { roomId : route.roomId });
            return;
        }
        case "MfrRoomInfo": {
            _openLobbyCommonPanels();
            GamePanels_Manager.openPanel(dict.MfrRoomInfoPanel, { roomId : route.roomId });
            return;
        }
        case "MfrCreateSettings": {
            const roomCreator = AppSessions_SessionDraftStore.getDraft<MultiFreeRoom_Model_MfrRoomCreator.MfrRoomCreator>(route.draftId);
            if (roomCreator == null) {
                Logger.warn(`LegacyScenePanelSync missing MfrRoomCreator draft: ${route.draftId}`);
                return;
            }
            _openLobbyCommonPanels();
            GamePanels_Manager.openPanel(dict.MfrCreateSettingsPanel, { roomCreator : roomCreator });
            return;
        }
        case "SrrCreateMapList": {
            _openLobbyCommonPanels();
            GamePanels_Manager.openPanel(dict.SrrCreateMapListPanel, {
                mapFilter            : null,
                mapSorter            : null,
                usePreviousFilter    : true,
                usePreviousPageIndex : true,
            });
            return;
        }
        case "CampaignCreateMaps": {
            _openLobbyCommonPanels();
            GamePanels_Manager.openPanel(dict.CampaignCreateMapsPanel, { campaignId : route.campaignId });
            return;
        }
        case "RlwCampaignList": {
            _openLobbyCommonPanels([dict.RlwCampaignListPanel]);
            GamePanels_Manager.openPanel(dict.RlwCampaignListPanel, void 0);
            return;
        }
        case "RlwCamp": {
            _openLobbyCommonPanels([dict.RlwCampPanel]);
            GamePanels_Manager.openPanel(dict.RlwCampPanel, void 0);
            return;
        }
        default: {
            const exhaustiveCheck: never = route;
            void exhaustiveCheck;
        }
    }
}
