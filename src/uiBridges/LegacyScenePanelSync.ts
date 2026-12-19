import {
    AppSessions_SceneStore,
    type AppSessions_SceneTypes,
    GamePanels_Dict,
    GamePanels_Manager,
    type GamePanels_Types,
} from "../internal.ts";

let _unsubscribe: (() => void) | null = null;

export function install(): () => void {
    if (_unsubscribe != null) {
        return _unsubscribe;
    }

    const rawUnsubscribe = AppSessions_SceneStore.subscribe(_onSceneChanged);
    const unsubscribe = () => {
        if (_unsubscribe !== unsubscribe) {
            return;
        }
        rawUnsubscribe();
        _unsubscribe = null;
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

function _onSceneChanged(snapshot: AppSessions_SceneTypes.AppSceneSnapshot): void {
    const dict  = GamePanels_Dict.getDict();
    const scene = snapshot.scene;

    switch (scene.type) {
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
            const war = scene.war;
            GamePanels_Manager.closeAllPanelsExcept([
                dict.BwBackgroundPanel,
                dict.BroadcastPanel,
            ]);
            GamePanels_Manager.openPanel(dict.BwBackgroundPanel, void 0);
            GamePanels_Manager.openPanel(dict.MpwTopPanel, { war : war });
            GamePanels_Manager.openPanel(dict.MpwSidePanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwWarPanel, { war : war });
            GamePanels_Manager.openPanel(dict.ActionPlannerPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwTileBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwUnitBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BroadcastPanel, void 0);
            return;
        }
        case "SinglePlayerWar": {
            const war = scene.war;
            GamePanels_Manager.closeAllPanelsExcept([
                dict.BwBackgroundPanel,
                dict.BroadcastPanel,
            ]);
            GamePanels_Manager.openPanel(dict.BwBackgroundPanel, void 0);
            GamePanels_Manager.openPanel(dict.SpwTopPanel, { war : war });
            GamePanels_Manager.openPanel(dict.SpwSidePanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwWarPanel, { war : war });
            GamePanels_Manager.openPanel(dict.ActionPlannerPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwTileBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwUnitBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BroadcastPanel, void 0);
            return;
        }
        case "ReplayWar": {
            const war = scene.war;
            GamePanels_Manager.closeAllPanelsExcept([
                dict.BwBackgroundPanel,
                dict.BroadcastPanel,
            ]);
            GamePanels_Manager.openPanel(dict.BwBackgroundPanel, void 0);
            GamePanels_Manager.openPanel(dict.RwTopPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwWarPanel, { war : war });
            GamePanels_Manager.openPanel(dict.ActionPlannerPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwTileBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwUnitBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BroadcastPanel, void 0);
            return;
        }
        case "HalfwayReplayWar": {
            const war = scene.war;
            GamePanels_Manager.closeAllPanelsExcept([
                dict.BwBackgroundPanel,
                dict.BroadcastPanel,
            ]);
            GamePanels_Manager.openPanel(dict.BwBackgroundPanel, void 0);
            GamePanels_Manager.openPanel(dict.HrwTopPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwWarPanel, { war : war });
            GamePanels_Manager.openPanel(dict.ActionPlannerPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwTileBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BwUnitBriefPanel, { war : war });
            GamePanels_Manager.openPanel(dict.BroadcastPanel, void 0);
            return;
        }
        case "MapEditorWar": {
            const war = scene.war;
            GamePanels_Manager.closeAllPanelsExcept([
                dict.BwBackgroundPanel,
                dict.BroadcastPanel,
            ]);
            GamePanels_Manager.openPanel(dict.BwBackgroundPanel, void 0);
            GamePanels_Manager.openPanel(dict.MeTopPanel, void 0);
            GamePanels_Manager.openPanel(dict.BwWarPanel, { war : war });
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
            _openLobbyCommonPanels();
            GamePanels_Manager.openPanel(dict.RwReplayListPanel, scene.openData);
            return;
        }
        case "WatchWarList": {
            _openLobbyCommonPanels();
            GamePanels_Manager.openPanel(dict.WwOngoingWarsPanel, void 0);
            return;
        }
        case "McrRoomInfo": {
            _openLobbyCommonPanels();
            GamePanels_Manager.openPanel(dict.McrRoomInfoPanel, { roomId : scene.roomId });
            return;
        }
        case "CcrRoomInfo": {
            _openLobbyCommonPanels();
            GamePanels_Manager.openPanel(dict.CcrRoomInfoPanel, { roomId : scene.roomId });
            return;
        }
        case "MfrRoomInfo": {
            _openLobbyCommonPanels();
            GamePanels_Manager.openPanel(dict.MfrRoomInfoPanel, { roomId : scene.roomId });
            return;
        }
        case "MfrCreateSettings": {
            _openLobbyCommonPanels();
            GamePanels_Manager.openPanel(dict.MfrCreateSettingsPanel, { roomCreator : scene.roomCreator });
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
            GamePanels_Manager.openPanel(dict.CampaignCreateMapsPanel, { campaignId : scene.campaignId });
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
            const exhaustiveCheck: never = scene;
            void exhaustiveCheck;
        }
    }
}
