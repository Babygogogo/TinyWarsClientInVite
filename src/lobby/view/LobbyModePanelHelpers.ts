import {
    GameModes_Constants,
    GamePanels_Dict,
    GamePanels_Manager,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Lobby_Model_LobbyModel,
} from "../../internalLegacy.ts";

export function openMultiPlayerModePanel(currentMode: GameModes_Constants.ModeId): void {
    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleNumberPanel, {
        availableNumberArray : [
            GameModes_Constants.ModeId.Versus,
            GameModes_Constants.ModeId.Coop,
            GameModes_Constants.ModeId.Free,
            GameModes_Constants.ModeId.UnrankedMatch,
            GameModes_Constants.ModeId.RankedMatch,
            GameModes_Constants.ModeId.AutoTourney,
        ],
        currentNumber     : currentMode,
        keepOrder         : true,
        getTitleText      : () => Lang_Utils.getText(Lang_TextType.TextType.B1013),
        getNumberMainText : mode => Lang_Utils.getGameModeName(mode) ?? Lang_Constants.UndefinedError,
        getNumberHelpText : mode => Lang_Utils.getGameModeHelpText(mode) ?? Lang_Constants.UndefinedError,
        checkIsNumberRed  : mode => {
            switch (mode) {
                case GameModes_Constants.ModeId.Versus          : return Lobby_Model_LobbyModel.checkIsRedForMultiCustomMode();
                case GameModes_Constants.ModeId.Coop            : return Lobby_Model_LobbyModel.checkIsRedForMultiCoopMode();
                case GameModes_Constants.ModeId.Free            : return Lobby_Model_LobbyModel.checkIsRedForMultiFreeMode();
                case GameModes_Constants.ModeId.UnrankedMatch   : return Lobby_Model_LobbyModel.checkIsRedForMultiMatchMode();
                case GameModes_Constants.ModeId.RankedMatch     : return Lobby_Model_LobbyModel.checkIsRedForRankedMode();
                case GameModes_Constants.ModeId.AutoTourney     : return Lobby_Model_LobbyModel.checkIsRedForAutoTourneyMode();
                default                                         : return false;
            }
        },
        callbackOnConfirm : mode => {
            if (currentMode !== mode) {
                GamePanels_Manager.closePanel(GamePanels_Dict.getDict().McrMainMenuPanel);
                GamePanels_Manager.closePanel(GamePanels_Dict.getDict().MfrMainMenuPanel);
                GamePanels_Manager.closePanel(GamePanels_Dict.getDict().CcrMainMenuPanel);
                GamePanels_Manager.closePanel(GamePanels_Dict.getDict().MmrMainMenuPanel);
                GamePanels_Manager.closePanel(GamePanels_Dict.getDict().MrrMainMenuPanel);
                GamePanels_Manager.closePanel(GamePanels_Dict.getDict().AtrMainMenuPanel);

                switch (mode) {
                    case GameModes_Constants.ModeId.Versus:
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().McrMainMenuPanel, void 0);
                        return;
                    case GameModes_Constants.ModeId.Coop:
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CcrMainMenuPanel, void 0);
                        return;
                    case GameModes_Constants.ModeId.Free:
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MfrMainMenuPanel, void 0);
                        return;
                    case GameModes_Constants.ModeId.UnrankedMatch:
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MmrMainMenuPanel, void 0);
                        return;
                    case GameModes_Constants.ModeId.RankedMatch:
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MrrMainMenuPanel, void 0);
                        return;
                    case GameModes_Constants.ModeId.AutoTourney:
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().AtrMainMenuPanel, void 0);
                        return;
                }
            }
        },
    });
}
