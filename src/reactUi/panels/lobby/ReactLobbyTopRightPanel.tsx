import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Settings } from "lucide-react";
import {
    GamePanels_Dict,
    GamePanels_Manager,
    Lang_TextType,
    Lang_Utils,
    Lobby_Model_LobbyModel,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type GamePanels_Types,
    type Lobby_View_LobbyTopRightPanel,
} from "../../../internal.ts";
import { TwButton } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

export function ReactLobbyTopRightPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Lobby_View_LobbyTopRightPanel.OpenData>;
}): ReactNode {
    useGameLanguage();
    const [hasRed, setHasRed] = useState(false);

    const refreshRed = useCallback(() => {
        void Lobby_Model_LobbyModel.checkIsRedForGameSettings().then(setHasRed);
    }, []);

    useEffect(() => {
        refreshRed();
    }, [refreshRed]);

    useNotify("MsgMailGetAllMailArray", refreshRed);
    useNotify("MsgMailGetMail", refreshRed);
    useNotify("MsgMailDeleteMail", refreshRed);
    useNotify("MsgMailSetIsNew", refreshRed);
    useNotify("MsgUserLogout", () => {
        GamePanels_Manager.closePanel(config);
    });

    return (
        <div className="pointer-events-none fixed top-3 right-3 sm:right-5">
            <div className="pointer-events-auto">
                <TwButton
                    size="sm"
                    variant="secondary"
                    badgeDot={hasRed}
                    icon={<Settings className="h-4 w-4" />}
                    onClick={() => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserSettingsPanel, void 0);
                    }}
                >
                    <span className="hidden sm:inline">{Lang_Utils.getText(Lang_TextType.TextType.B0560)}</span>
                </TwButton>
            </div>
        </div>
    );
}
