import { useCallback, useEffect, useState, type ReactNode } from "react";
import { BarChart3, Hammer, MessageSquare, Play, RefreshCw, User } from "lucide-react";
import {
    AuxiliaryTypes_ChatToTarget,
    Chat_Provider,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_Compatibility,
    Helpers_GameFlow,
    Helpers_Misc,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Lobby_Model_LobbyModel,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Timer_TimerModel,
    Users_Model,
    WarTypes_Constants,
    type GamePanels_Types,
    type Lobby_View_LobbyBottomPanel,
} from "../../../internal.ts";
import { TwButton } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

export function ReactLobbyBottomPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Lobby_View_LobbyBottomPanel.OpenData>;
}): ReactNode {
    useGameLanguage();

    const [isStartRed, setIsStartRed]     = useState(false);
    const [isProfileRed, setIsProfileRed] = useState(() => Users_Model.getIsSelfSilentAccount());
    const [isChatRed, setIsChatRed]       = useState(() => Chat_Provider.checkHasUnreadMessage());

    const refreshStartRed = useCallback(() => {
        void Lobby_Model_LobbyModel.checkIsRedForStartButton().then(setIsStartRed);
    }, []);

    useEffect(() => {
        refreshStartRed();
        setIsProfileRed(Users_Model.getIsSelfSilentAccount());
        setIsChatRed(Chat_Provider.checkHasUnreadMessage());
    }, [refreshStartRed]);

    useNotify("TimeTick", () => {
        if ((Timer_TimerModel.getServerTimestamp() % 10 === 0)
            && (!Helpers_Compatibility.getIsGameHidden())
            && (!GamePanels_Manager.getRunningPanel(GamePanels_Dict.getDict().LobbyStartPanel))
        ) {
            refreshStartRed();
        }
    });
    useNotify("MsgUserLogout", () => {
        GamePanels_Manager.closePanel(config);
    });
    useNotify("MsgUserCompleteAccount", () => {
        setIsProfileRed(Users_Model.getIsSelfSilentAccount());
    });
    useNotify("MsgChatGetAllReadProgressList", () => setIsChatRed(Chat_Provider.checkHasUnreadMessage()));
    useNotify("MsgChatUpdateReadProgress", () => setIsChatRed(Chat_Provider.checkHasUnreadMessage()));
    useNotify("MsgChatGetAllMessages", () => setIsChatRed(Chat_Provider.checkHasUnreadMessage()));
    useNotify("MsgChatAddMessage", () => setIsChatRed(Chat_Provider.checkHasUnreadMessage()));

    const versionLabel = Lang_Utils.getGameVersionName(window.GAME_VERSION) ?? Lang_Constants.UndefinedError;

    return (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 flex justify-center">
            <footer
                className="pointer-events-auto flex w-full flex-wrap items-center justify-between gap-2 border-t px-4 py-2 sm:px-6"
                style={{
                    borderColor     : "var(--tw-border-subtle)",
                    backgroundColor : "var(--tw-bg-surface)",
                    backdropFilter  : "var(--tw-panel-blur)",
                }}
            >
                <div className="flex flex-wrap items-center gap-1 sm:gap-2">
                    <TwButton
                        size="sm"
                        variant="ghost"
                        badgeDot={isProfileRed}
                        icon={<User className="h-4 w-4" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.closePanel(GamePanels_Dict.getDict().UserOnlineUsersPanel);
                            GamePanels_Manager.closePanel(GamePanels_Dict.getDict().ChatPanel);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserPanel, {
                                userId : Helpers_Misc.getExisted(Users_Model.getSelfUserId()),
                            });
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B1375)}
                    </TwButton>

                    <TwButton
                        size="sm"
                        variant="ghost"
                        badgeDot={isChatRed}
                        icon={<MessageSquare className="h-4 w-4" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.closePanel(GamePanels_Dict.getDict().UserOnlineUsersPanel);
                            GamePanels_Manager.closePanel(GamePanels_Dict.getDict().UserPanel);
                            if (!GamePanels_Manager.getRunningPanel(GamePanels_Dict.getDict().ChatPanel)) {
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().ChatPanel, {
                                    toTarget : new AuxiliaryTypes_ChatToTarget.ChatToTarget({}),
                                });
                            } else {
                                GamePanels_Manager.closePanel(GamePanels_Dict.getDict().ChatPanel);
                            }
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B1376)}
                    </TwButton>

                    <TwButton
                        size="sm"
                        variant="ghost"
                        icon={<Hammer className="h-4 w-4" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            Helpers_GameFlow.gotoMyWarListPanel(WarTypes_Constants.WarTypeId.Me);
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B1377)}
                    </TwButton>

                    <TwButton
                        size="sm"
                        variant="ghost"
                        icon={<BarChart3 className="h-4 w-4" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonGameChartPanel, void 0);
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0900)}
                    </TwButton>

                    <TwButton
                        size="sm"
                        variant="ghost"
                        icon={<RefreshCw className="h-3.5 w-3.5" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChangeVersionPanel, void 0);
                        }}
                    >
                        {versionLabel}
                    </TwButton>
                </div>

                {/* Keep clear of DEVELOP bottom-right switcher on dev builds with sm:mr-48 only when DEVELOP */}
                <div className={window.CLIENT_VERSION === "DEVELOP" ? "mr-48 sm:mr-52" : ""}>
                    <TwButton
                        size="md"
                        variant="primary"
                        badgeDot={isStartRed}
                        icon={<Play className="h-4 w-4 fill-current" />}
                        onClick={() => {
                            refreshStartRed();
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().LobbyStartPanel, void 0);
                        }}
                    >
                        START
                    </TwButton>
                </div>
            </footer>
        </div>
    );
}
