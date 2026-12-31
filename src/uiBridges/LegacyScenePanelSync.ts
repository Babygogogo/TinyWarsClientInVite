import {
    AppSessions_ActiveWarStore,
    AppSessions_BlockStore,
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

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- PanelConfig<T> is invariant in OpenData; heterogeneous exception lists mix openData types.
type AnyPanelConfig = GamePanels_Types.PanelConfig<any>;

function _withActiveBlockException(exceptions: AnyPanelConfig[]): AnyPanelConfig[] {
    if (!AppSessions_BlockStore.hasActiveBlock()) {
        return exceptions;
    }
    const blockConfig = GamePanels_Dict.getDict().CommonBlockPanel;
    return exceptions.includes(blockConfig) ? exceptions : [...exceptions, blockConfig];
}

function _getPreservedOverlayExceptions(): AnyPanelConfig[] {
    const dict = GamePanels_Dict.getDict();
    const exceptions: AnyPanelConfig[] = [];
    if (AppSessions_BlockStore.hasActiveBlock()) {
        exceptions.push(dict.CommonBlockPanel);
    }
    if (GamePanels_Manager.checkIsPanelOpen(dict.CommonErrorPanel)) {
        exceptions.push(dict.CommonErrorPanel);
    }
    return exceptions;
}

export async function clearScene(): Promise<void> {
    await GamePanels_Manager.closeAllPanelsExcept(_getPreservedOverlayExceptions());
}

function _syncLobbyFullChromeScene(targetPanel: GamePanels_Types.PanelConfig<void>): void {
    const dict = GamePanels_Dict.getDict();
    GamePanels_Manager.closeAllPanelsExcept(_withActiveBlockException([
        dict.BroadcastPanel,
        dict.LobbyBackgroundPanel,
        dict.LobbyBottomPanel,
        dict.LobbyTopPanel,
        dict.LobbyTopRightPanel,
        targetPanel,
    ]));
    GamePanels_Manager.openPanel(dict.BroadcastPanel, void 0);
    GamePanels_Manager.openPanel(dict.LobbyBackgroundPanel, void 0);
    GamePanels_Manager.openPanel(dict.LobbyBottomPanel, void 0);
    GamePanels_Manager.openPanel(dict.LobbyTopPanel, void 0);
    GamePanels_Manager.openPanel(dict.LobbyTopRightPanel, void 0);
    GamePanels_Manager.openPanel(targetPanel, void 0);
}

function _syncLobbyCommonChromeScene<T>(targetPanel: GamePanels_Types.PanelConfig<T>, openData: T): void {
    const dict = GamePanels_Dict.getDict();
    GamePanels_Manager.closeAllPanelsExcept(_withActiveBlockException([
        dict.BroadcastPanel,
        dict.LobbyBackgroundPanel,
        dict.LobbyTopRightPanel,
        targetPanel,
    ]));
    GamePanels_Manager.openPanel(dict.BroadcastPanel, void 0);
    GamePanels_Manager.openPanel(dict.LobbyBackgroundPanel, void 0);
    GamePanels_Manager.openPanel(dict.LobbyTopRightPanel, void 0);
    GamePanels_Manager.openPanel(targetPanel, openData);
}

function _fallbackFromMissingCreateSettingsDraft(route: Extract<AppSessions_NavigationTypes.MainRoute, { type : "CreateSettings" }>): void {
    Logger.warn(`LegacyScenePanelSync missing CreateSettings (${route.mode}) draft: ${route.draftId}`);
    const fallbackRoute = AppSessions_NavigationStore.getFallbackParentRoute(route) ?? ({ type : "Lobby" } as const);
    const stack = AppSessions_NavigationStore.getMainStack();
    if (stack.length > 1) {
        const prevRoute = stack[stack.length - 2];
        if (
            ((fallbackRoute.type === "LobbyMenu") && (prevRoute.type === "LobbyMenu") && (prevRoute.menu === fallbackRoute.menu))
            || ((fallbackRoute.type === "CreateMapList") && (prevRoute.type === "CreateMapList") && (prevRoute.mode === fallbackRoute.mode))
        ) {
            AppSessions_NavigationStore.popRoute();
            return;
        }
    }
    AppSessions_NavigationStore.replaceRoute(fallbackRoute);
}

function _onNavigationChanged(snapshot: AppSessions_NavigationTypes.NavigationSnapshot): void {
    const route = snapshot.currentRoute;
    if (route === _lastSyncedRoute) {
        return;
    }

    _lastSyncedRoute = route;
    syncRoute(route);
}

export function syncRoute(route: AppSessions_NavigationTypes.MainRoute): boolean {
    const dict = GamePanels_Dict.getDict();

    switch (route.type) {
        case "Boot": {
            return false;
        }
        case "Login": {
            GamePanels_Manager.closeAllPanelsExcept(_withActiveBlockException([
                dict.UserLoginBackgroundPanel,
                dict.UserLoginPanel,
                dict.BroadcastPanel,
            ]));
            GamePanels_Manager.openPanel(dict.UserLoginBackgroundPanel, void 0);
            GamePanels_Manager.openPanel(dict.UserLoginPanel, void 0);
            GamePanels_Manager.openPanel(dict.BroadcastPanel, void 0);
            return true;
        }
        case "Lobby": {
            _syncLobbyFullChromeScene(dict.LobbyPanel);
            return true;
        }
        case "LobbyMenu": {
            switch (route.menu) {
                case "Mcr":
                    _syncLobbyFullChromeScene(dict.McrMainMenuPanel);
                    return true;
                case "Ccr":
                    _syncLobbyFullChromeScene(dict.CcrMainMenuPanel);
                    return true;
                case "Mfr":
                    _syncLobbyFullChromeScene(dict.MfrMainMenuPanel);
                    return true;
                case "Mmr":
                    _syncLobbyFullChromeScene(dict.MmrMainMenuPanel);
                    return true;
                case "Mrr":
                    _syncLobbyFullChromeScene(dict.MrrMainMenuPanel);
                    return true;
                case "Atr":
                    _syncLobbyFullChromeScene(dict.AtrMainMenuPanel);
                    return true;
                case "Spm":
                    _syncLobbyFullChromeScene(dict.SpmMainMenuPanel);
                    return true;
                case "Ww":
                    _syncLobbyFullChromeScene(dict.WwMainMenuPanel);
                    return true;
            }
            return false;
        }
        case "MultiPlayerWar": {
            const activeWar = AppSessions_ActiveWarStore.getActiveWar();
            if (activeWar?.kind !== route.type) {
                return false;
            }
            const war = activeWar.war;
            GamePanels_Manager.closeAllPanelsExcept(_withActiveBlockException([
                dict.BwBackgroundPanel,
                dict.BroadcastPanel,
            ]));
            GamePanels_Manager.openPanel(dict.BwBackgroundPanel, void 0);
            GamePanels_Manager.openPanel(dict.MpwTopPanel, { war : war });
            GamePanels_Manager.openPanel(dict.MpwSidePanel, { war : war });
            GamePanels_Manager.openPanel(dict.ActionPlannerPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwTileBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwUnitBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BroadcastPanel, void 0);
            return true;
        }
        case "SinglePlayerWar": {
            const activeWar = AppSessions_ActiveWarStore.getActiveWar();
            if (activeWar?.kind !== route.type) {
                return false;
            }
            const war = activeWar.war;
            GamePanels_Manager.closeAllPanelsExcept(_withActiveBlockException([
                dict.BwBackgroundPanel,
                dict.BroadcastPanel,
            ]));
            GamePanels_Manager.openPanel(dict.BwBackgroundPanel, void 0);
            GamePanels_Manager.openPanel(dict.SpwTopPanel, { war : war });
            GamePanels_Manager.openPanel(dict.SpwSidePanel, { war : war });
            GamePanels_Manager.openPanel(dict.ActionPlannerPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwTileBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwUnitBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BroadcastPanel, void 0);
            return true;
        }
        case "ReplayWar": {
            const activeWar = AppSessions_ActiveWarStore.getActiveWar();
            if (activeWar?.kind !== route.type) {
                return false;
            }
            const war = activeWar.war;
            GamePanels_Manager.closeAllPanelsExcept(_withActiveBlockException([
                dict.BwBackgroundPanel,
                dict.BroadcastPanel,
            ]));
            GamePanels_Manager.openPanel(dict.BwBackgroundPanel, void 0);
            GamePanels_Manager.openPanel(dict.RwTopPanel, { war : war });
            GamePanels_Manager.openPanel(dict.ActionPlannerPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwTileBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwUnitBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BroadcastPanel, void 0);
            return true;
        }
        case "HalfwayReplayWar": {
            const activeWar = AppSessions_ActiveWarStore.getActiveWar();
            if (activeWar?.kind !== route.type) {
                return false;
            }
            const war = activeWar.war;
            GamePanels_Manager.closeAllPanelsExcept(_withActiveBlockException([
                dict.BwBackgroundPanel,
                dict.BroadcastPanel,
            ]));
            GamePanels_Manager.openPanel(dict.BwBackgroundPanel, void 0);
            GamePanels_Manager.openPanel(dict.HrwTopPanel, { war : war });
            GamePanels_Manager.openPanel(dict.ActionPlannerPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwTileBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwUnitBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BroadcastPanel, void 0);
            return true;
        }
        case "MapEditorWar": {
            const activeWar = AppSessions_ActiveWarStore.getActiveWar();
            if (activeWar?.kind !== route.type) {
                return false;
            }
            const war = activeWar.war;
            GamePanels_Manager.closeAllPanelsExcept(_withActiveBlockException([
                dict.BwBackgroundPanel,
                dict.BroadcastPanel,
            ]));
            GamePanels_Manager.openPanel(dict.BwBackgroundPanel, void 0);
            GamePanels_Manager.openPanel(dict.MeTopPanel, void 0);
            GamePanels_Manager.openPanel(dict.ActionPlannerPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwTileBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwUnitBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BroadcastPanel, void 0);
            return true;
        }
        case "MpwMyWarList": {
            _syncLobbyCommonChromeScene(dict.MpwMyWarListPanel, void 0);
            return true;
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
            _syncLobbyCommonChromeScene(dict.MpwJoinRoomListPanel, {
                preferredRoomType : preferredRoomType,
                filter            : filter,
            });
            return true;
        }
        case "MpwMyRoomList": {
            _syncLobbyCommonChromeScene(dict.MpwMyRoomListPanel, void 0);
            return true;
        }
        case "RoomInfo": {
            switch (route.roomType) {
                case "Mcr":
                    _syncLobbyCommonChromeScene(dict.McrRoomInfoPanel, { roomId : route.roomId });
                    return true;
                case "Ccr":
                    _syncLobbyCommonChromeScene(dict.CcrRoomInfoPanel, { roomId : route.roomId });
                    return true;
                case "Mfr":
                    _syncLobbyCommonChromeScene(dict.MfrRoomInfoPanel, { roomId : route.roomId });
                    return true;
                case "Mmr":
                    _syncLobbyCommonChromeScene(dict.MmrRoomInfoPanel, { roomId : route.roomId });
                    return true;
                case "Mrr":
                    _syncLobbyCommonChromeScene(dict.MrrRoomInfoPanel, { roomId : route.roomId });
                    return true;
                case "Atr":
                    _syncLobbyCommonChromeScene(dict.AtrRoomInfoPanel, { roomId : route.roomId });
                    return true;
            }
            return false;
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
            switch (route.mode) {
                case "Mcr":
                    _syncLobbyCommonChromeScene(dict.McrCreateMapListPanel, resolvedOpenData);
                    return true;
                case "Ccr":
                    _syncLobbyCommonChromeScene(dict.CcrCreateMapListPanel, resolvedOpenData);
                    return true;
                case "Scr":
                    _syncLobbyCommonChromeScene(dict.ScrCreateMapListPanel, resolvedOpenData);
                    return true;
                case "Srr":
                    _syncLobbyCommonChromeScene(dict.SrrCreateMapListPanel, resolvedOpenData);
                    return true;
            }
            return false;
        }
        case "CreateSettings": {
            switch (route.mode) {
                case "Mcr": {
                    const roomCreator = AppSessions_SessionDraftStore.getDraft<MultiCustomRoom_Model_McrRoomCreator.McrRoomCreator>(route.draftId);
                    if (roomCreator == null) {
                        _fallbackFromMissingCreateSettingsDraft(route);
                        return false;
                    }
                    _syncLobbyCommonChromeScene(dict.McrCreateSettingsPanel, { roomCreator : roomCreator });
                    return true;
                }
                case "Ccr": {
                    const roomCreator = AppSessions_SessionDraftStore.getDraft<CoopCustomRoom_Model_CcrRoomCreator.CcrRoomCreator>(route.draftId);
                    if (roomCreator == null) {
                        _fallbackFromMissingCreateSettingsDraft(route);
                        return false;
                    }
                    _syncLobbyCommonChromeScene(dict.CcrCreateSettingsPanel, { roomCreator : roomCreator });
                    return true;
                }
                case "Mfr": {
                    const roomCreator = AppSessions_SessionDraftStore.getDraft<MultiFreeRoom_Model_MfrRoomCreator.MfrRoomCreator>(route.draftId);
                    if (roomCreator == null) {
                        _fallbackFromMissingCreateSettingsDraft(route);
                        return false;
                    }
                    _syncLobbyCommonChromeScene(dict.MfrCreateSettingsPanel, { roomCreator : roomCreator });
                    return true;
                }
                case "Scr": {
                    const warCreator = AppSessions_SessionDraftStore.getDraft<SingleCustomRoom_Model_ScrWarCreator.ScrWarCreator>(route.draftId);
                    if (warCreator == null) {
                        _fallbackFromMissingCreateSettingsDraft(route);
                        return false;
                    }
                    _syncLobbyCommonChromeScene(dict.ScrCreateSettingsPanel, { warCreator : warCreator });
                    return true;
                }
                case "Srr": {
                    const warCreator = AppSessions_SessionDraftStore.getDraft<SingleRankRoom_Model_SrrWarCreator.SrrWarCreator>(route.draftId);
                    if (warCreator == null) {
                        _fallbackFromMissingCreateSettingsDraft(route);
                        return false;
                    }
                    _syncLobbyCommonChromeScene(dict.SrrCreateSettingsPanel, { warCreator : warCreator });
                    return true;
                }
            }
            return false;
        }
        case "PreviewMapList": {
            if (route.mode === "Atr") {
                _syncLobbyCommonChromeScene(dict.AtrPreviewMapListPanel, { tourneyId : route.tourneyId });
                return true;
            }
            if (route.mode === "Mrr") {
                _syncLobbyCommonChromeScene(dict.MrrPreviewMapListPanel, { hasFog : route.hasFog });
                return true;
            }
            _syncLobbyCommonChromeScene(dict.MmrPreviewMapListPanel, { hasFog : route.hasFog });
            return true;
        }
        case "WatchWar": {
            switch (route.tab) {
                case "Ongoing":
                    _syncLobbyCommonChromeScene(dict.WwOngoingWarsPanel, void 0);
                    return true;
                case "MakeRequest": {
                    const filter = (route.draftId != null)
                        ? (AppSessions_SessionDraftStore.getDraft<AuxiliaryTypes_WarFilter.WarFilter | null>(route.draftId) ?? null)
                        : null;
                    _syncLobbyCommonChromeScene(dict.WwMakeRequestWarsPanel, { filter : filter });
                    return true;
                }
                case "HandleRequest":
                    _syncLobbyCommonChromeScene(dict.WwHandleRequestWarsPanel, void 0);
                    return true;
                case "DeleteWatcher":
                    _syncLobbyCommonChromeScene(dict.WwDeleteWatcherWarsPanel, void 0);
                    return true;
            }
            return false;
        }
        case "SpmWarList": {
            _syncLobbyCommonChromeScene(dict.SpmWarListPanel, void 0);
            return true;
        }
        case "RwReplayList": {
            const openData = (route.draftId != null)
                ? AppSessions_SessionDraftStore.getDraft<ReplayWar_Types.ReplayListOpenData>(route.draftId)
                : undefined;
            _syncLobbyCommonChromeScene(dict.RwReplayListPanel, openData ?? {
                filter               : null,
                usePreviousFilter    : true,
                usePreviousPageIndex : true,
            });
            return true;
        }
        case "CampaignCreateCampaigns": {
            _syncLobbyCommonChromeScene(dict.CampaignCreateCampaignsPanel, void 0);
            return true;
        }
        case "CampaignCreateMaps": {
            _syncLobbyCommonChromeScene(dict.CampaignCreateMapsPanel, { campaignId : route.campaignId });
            return true;
        }
        case "RlwCampaignList": {
            _syncLobbyCommonChromeScene(dict.RlwCampaignListPanel, void 0);
            return true;
        }
        case "RlwCamp": {
            _syncLobbyCommonChromeScene(dict.RlwCampPanel, void 0);
            return true;
        }
        default: {
            const exhaustiveCheck: never = route;
            void exhaustiveCheck;
            return false;
        }
    }
}
