import {
    GameModes_Constants,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_GameFlow,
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
                switch (mode) {
                    case GameModes_Constants.ModeId.Versus:
                        Helpers_GameFlow.replaceLobbyMenu("Mcr");
                        return;
                    case GameModes_Constants.ModeId.Coop:
                        Helpers_GameFlow.replaceLobbyMenu("Ccr");
                        return;
                    case GameModes_Constants.ModeId.Free:
                        Helpers_GameFlow.replaceLobbyMenu("Mfr");
                        return;
                    case GameModes_Constants.ModeId.UnrankedMatch:
                        Helpers_GameFlow.replaceLobbyMenu("Mmr");
                        return;
                    case GameModes_Constants.ModeId.RankedMatch:
                        Helpers_GameFlow.replaceLobbyMenu("Mrr");
                        return;
                    case GameModes_Constants.ModeId.AutoTourney:
                        Helpers_GameFlow.replaceLobbyMenu("Atr");
                        return;
                }
            }
        },
    });
}
