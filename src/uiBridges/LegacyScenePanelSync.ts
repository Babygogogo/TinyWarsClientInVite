import {
    AppSessions_ActiveWarStore,
    AppSessions_NavigationStore,
    type AppSessions_NavigationTypes,
    AppSessions_SessionDraftStore,
    type AuxiliaryTypes_RoomFilter,
    type AuxiliaryTypes_WarFilter,
    type CoopCustomRoom_Model_CcrRoomCreator,
    GamePanels_Dict,
    GamePanels_Manager,
    type GamePanels_Types,
    Logger,
    type MultiCustomRoom_Model_McrRoomCreator,
    type MultiFreeRoom_Model_MfrRoomCreator,
    MultiPlayerRooms_Constants,
    type ReplayWar_Types,
    type SingleCustomRoom_Model_ScrWarCreator,
    type SingleRankRoom_Model_SrrWarCreator,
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

function _openLobbyFullChromePanels(targetPanel: GamePanels_Types.PanelConfig<void>): void {
    const dict = GamePanels_Dict.getDict();
    GamePanels_Manager.closeAllPanelsExcept([
        dict.BroadcastPanel,
        dict.LobbyBackgroundPanel,
        dict.LobbyBottomPanel,
        dict.LobbyTopPanel,
        dict.LobbyTopRightPanel,
        targetPanel,
    ]);
    GamePanels_Manager.openPanel(dict.BroadcastPanel, void 0);
    GamePanels_Manager.openPanel(dict.LobbyBackgroundPanel, void 0);
    GamePanels_Manager.openPanel(dict.LobbyBottomPanel, void 0);
    GamePanels_Manager.openPanel(dict.LobbyTopPanel, void 0);
    GamePanels_Manager.openPanel(dict.LobbyTopRightPanel, void 0);
    GamePanels_Manager.openPanel(targetPanel, void 0);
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
            _openLobbyFullChromePanels(dict.LobbyPanel);
            return;
        }
        case "LobbyMenu": {
            switch (route.menu) {
                case "Mcr":
                    _openLobbyFullChromePanels(dict.McrMainMenuPanel);
                    return;
                case "Ccr":
                    _openLobbyFullChromePanels(dict.CcrMainMenuPanel);
                    return;
                case "Mfr":
                    _openLobbyFullChromePanels(dict.MfrMainMenuPanel);
                    return;
                case "Mmr":
                    _openLobbyFullChromePanels(dict.MmrMainMenuPanel);
                    return;
                case "Mrr":
                    _openLobbyFullChromePanels(dict.MrrMainMenuPanel);
                    return;
                case "Atr":
                    _openLobbyFullChromePanels(dict.AtrMainMenuPanel);
                    return;
                case "Spm":
                    _openLobbyFullChromePanels(dict.SpmMainMenuPanel);
                    return;
                case "Ww":
                    _openLobbyFullChromePanels(dict.WwMainMenuPanel);
                    return;
            }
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
        case "MpwJoinRoomList": {
            const filter = (route.draftId != null)
                ? (AppSessions_SessionDraftStore.getDraft<AuxiliaryTypes_RoomFilter.RoomFilter | null>(route.draftId) ?? null)
                : null;
            let preferredRoomType: MultiPlayerRooms_Constants.MultiPlayerRoomType;
            switch (route.preferredRoomType) {
                case "Mcr":
                    preferredRoomType = MultiPlayerRooms_Constants.MultiPlayerRoomType.Mcr;
                    break;
                case "Ccr":
                    preferredRoomType = MultiPlayerRooms_Constants.MultiPlayerRoomType.Ccr;
                    break;
                case "Mfr":
                    preferredRoomType = MultiPlayerRooms_Constants.MultiPlayerRoomType.Mfr;
                    break;
            }
            _openLobbyCommonPanels();
            GamePanels_Manager.openPanel(dict.MpwJoinRoomListPanel, {
                preferredRoomType : preferredRoomType,
                filter            : filter,
            });
            return;
        }
        case "MpwMyRoomList": {
            _openLobbyCommonPanels();
            GamePanels_Manager.openPanel(dict.MpwMyRoomListPanel, void 0);
            return;
        }
        case "RoomInfo": {
            _openLobbyCommonPanels();
            switch (route.roomType) {
                case "Mcr":
                    GamePanels_Manager.openPanel(dict.McrRoomInfoPanel, { roomId : route.roomId });
                    return;
                case "Ccr":
                    GamePanels_Manager.openPanel(dict.CcrRoomInfoPanel, { roomId : route.roomId });
                    return;
                case "Mfr":
                    GamePanels_Manager.openPanel(dict.MfrRoomInfoPanel, { roomId : route.roomId });
                    return;
                case "Mmr":
                    GamePanels_Manager.openPanel(dict.MmrRoomInfoPanel, { roomId : route.roomId });
                    return;
                case "Mrr":
                    GamePanels_Manager.openPanel(dict.MrrRoomInfoPanel, { roomId : route.roomId });
                    return;
                case "Atr":
                    GamePanels_Manager.openPanel(dict.AtrRoomInfoPanel, { roomId : route.roomId });
                    return;
            }
            return;
        }
        case "CreateMapList": {
            const openData = (route.draftId != null)
                ? AppSessions_SessionDraftStore.getDraft<AppSessions_NavigationTypes.CreateMapListOpenDraft>(route.draftId)
                : undefined;
            const resolvedOpenData: AppSessions_NavigationTypes.CreateMapListOpenDraft = openData ?? {
                mapFilter            : null,
                mapSorter            : null,
                usePreviousFilter    : true,
                usePreviousPageIndex : true,
            };
            _openLobbyCommonPanels();
            switch (route.mode) {
                case "Mcr":
                    GamePanels_Manager.openPanel(dict.McrCreateMapListPanel, resolvedOpenData);
                    return;
                case "Ccr":
                    GamePanels_Manager.openPanel(dict.CcrCreateMapListPanel, resolvedOpenData);
                    return;
                case "Scr":
                    GamePanels_Manager.openPanel(dict.ScrCreateMapListPanel, resolvedOpenData);
                    return;
                case "Srr":
                    GamePanels_Manager.openPanel(dict.SrrCreateMapListPanel, resolvedOpenData);
                    return;
            }
            return;
        }
        case "CreateSettings": {
            switch (route.mode) {
                case "Mcr": {
                    const roomCreator = AppSessions_SessionDraftStore.getDraft<MultiCustomRoom_Model_McrRoomCreator.McrRoomCreator>(route.draftId);
                    if (roomCreator == null) {
                        Logger.warn(`LegacyScenePanelSync missing McrRoomCreator draft: ${route.draftId}`);
                        return;
                    }
                    _openLobbyCommonPanels();
                    GamePanels_Manager.openPanel(dict.McrCreateSettingsPanel, { roomCreator : roomCreator });
                    return;
                }
                case "Ccr": {
                    const roomCreator = AppSessions_SessionDraftStore.getDraft<CoopCustomRoom_Model_CcrRoomCreator.CcrRoomCreator>(route.draftId);
                    if (roomCreator == null) {
                        Logger.warn(`LegacyScenePanelSync missing CcrRoomCreator draft: ${route.draftId}`);
                        return;
                    }
                    _openLobbyCommonPanels();
                    GamePanels_Manager.openPanel(dict.CcrCreateSettingsPanel, { roomCreator : roomCreator });
                    return;
                }
                case "Mfr": {
                    const roomCreator = AppSessions_SessionDraftStore.getDraft<MultiFreeRoom_Model_MfrRoomCreator.MfrRoomCreator>(route.draftId);
                    if (roomCreator == null) {
                        Logger.warn(`LegacyScenePanelSync missing MfrRoomCreator draft: ${route.draftId}`);
                        return;
                    }
                    _openLobbyCommonPanels();
                    GamePanels_Manager.openPanel(dict.MfrCreateSettingsPanel, { roomCreator : roomCreator });
                    return;
                }
                case "Scr": {
                    const warCreator = AppSessions_SessionDraftStore.getDraft<SingleCustomRoom_Model_ScrWarCreator.ScrWarCreator>(route.draftId);
                    if (warCreator == null) {
                        Logger.warn(`LegacyScenePanelSync missing ScrWarCreator draft: ${route.draftId}`);
                        return;
                    }
                    _openLobbyCommonPanels();
                    GamePanels_Manager.openPanel(dict.ScrCreateSettingsPanel, { warCreator : warCreator });
                    return;
                }
                case "Srr": {
                    const warCreator = AppSessions_SessionDraftStore.getDraft<SingleRankRoom_Model_SrrWarCreator.SrrWarCreator>(route.draftId);
                    if (warCreator == null) {
                        Logger.warn(`LegacyScenePanelSync missing SrrWarCreator draft: ${route.draftId}`);
                        return;
                    }
                    _openLobbyCommonPanels();
                    GamePanels_Manager.openPanel(dict.SrrCreateSettingsPanel, { warCreator : warCreator });
                    return;
                }
            }
            return;
        }
        case "PreviewMapList": {
            _openLobbyCommonPanels();
            if (route.mode === "Atr") {
                GamePanels_Manager.openPanel(dict.AtrPreviewMapListPanel, { tourneyId : route.tourneyId });
                return;
            }
            if (route.mode === "Mrr") {
                GamePanels_Manager.openPanel(dict.MrrPreviewMapListPanel, { hasFog : route.hasFog });
                return;
            }
            GamePanels_Manager.openPanel(dict.MmrPreviewMapListPanel, { hasFog : route.hasFog });
            return;
        }
        case "WatchWar": {
            switch (route.tab) {
                case "Ongoing":
                    _openLobbyCommonPanels();
                    GamePanels_Manager.openPanel(dict.WwOngoingWarsPanel, void 0);
                    return;
                case "MakeRequest": {
                    const filter = (route.draftId != null)
                        ? (AppSessions_SessionDraftStore.getDraft<AuxiliaryTypes_WarFilter.WarFilter | null>(route.draftId) ?? null)
                        : null;
                    _openLobbyCommonPanels();
                    GamePanels_Manager.openPanel(dict.WwMakeRequestWarsPanel, { filter : filter });
                    return;
                }
                case "HandleRequest":
                    _openLobbyCommonPanels();
                    GamePanels_Manager.openPanel(dict.WwHandleRequestWarsPanel, void 0);
                    return;
                case "DeleteWatcher":
                    _openLobbyCommonPanels();
                    GamePanels_Manager.openPanel(dict.WwDeleteWatcherWarsPanel, void 0);
                    return;
            }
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
        case "CampaignCreateCampaigns": {
            _openLobbyCommonPanels();
            GamePanels_Manager.openPanel(dict.CampaignCreateCampaignsPanel, void 0);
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
