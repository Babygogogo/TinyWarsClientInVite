import { useState, type ReactNode } from "react";
import {
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_ImageSource,
    Helpers_Misc,
    Lang_Constants,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Model,
    type GamePanels_Types,
    type Lobby_View_LobbyTopPanel,
} from "../../../internal.ts";
import { SpriteImage } from "../../components/SpriteImage.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

export function ReactLobbyTopPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Lobby_View_LobbyTopPanel.OpenData>;
}): ReactNode {
    useGameLanguage();
    const [, setTick] = useState(0);
    const refresh     = (): void => setTick(v => v + 1);

    useNotify("MsgUserLogin", refresh);
    useNotify("MsgUserSilentLogin", refresh);
    useNotify("MsgUserCompleteAccount", refresh);
    useNotify("MsgUserSetNickname", refresh);
    useNotify("MsgUserSetAvatarId", refresh);
    useNotify("MsgUserSetShowMedalIdArray", refresh);
    useNotify("MsgUserLogout", () => {
        GamePanels_Manager.closePanel(config);
    });

    const userId    = Users_Model.getSelfUserId();
    const nickname  = Users_Model.getSelfNickname() ?? Lang_Constants.UndefinedError;
    const avatarId  = Users_Model.getSelfAvatarId() ?? 1;
    const medalId   = Users_Model.getSelfShowMedalIdArray()[0];
    const isSilent  = Users_Model.getIsSelfSilentAccount();

    const handleOpenProfile = (): void => {
        GamePanels_Manager.closePanel(GamePanels_Dict.getDict().UserOnlineUsersPanel);
        GamePanels_Manager.closePanel(GamePanels_Dict.getDict().ChatPanel);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserPanel, {
            userId : Helpers_Misc.getExisted(Users_Model.getSelfUserId()),
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    };

    return (
        <div className="pointer-events-none fixed top-3 left-3 sm:left-5">
            <div className="tw-chamfer-shell pointer-events-auto relative inline-flex">
                <button
                    type="button"
                    onClick={handleOpenProfile}
                    className="tw-chamfer-control cursor-pointer text-left transition hover:brightness-110"
                    style={{ background : "var(--tw-metallic-border)" }}
                >
                    <div
                        className="tw-chamfer-control-inner flex items-center gap-2.5 px-3 py-1.5"
                        style={{ backgroundColor : "var(--tw-bg-surface)" }}
                    >
                        <div
                            className="relative overflow-hidden border"
                            style={{
                                borderColor     : "var(--tw-border-accent)",
                                backgroundColor : "var(--tw-bg-elevated)",
                            }}
                        >
                            <SpriteImage
                                atlas="userAvatar"
                                frameKey={Helpers_ImageSource.getUserAvatar(avatarId)}
                                size={38}
                                alt={nickname}
                            />
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                                <span
                                    className="max-w-[140px] truncate text-sm font-bold sm:max-w-[200px]"
                                    style={{ color : "var(--tw-text-primary)" }}
                                >
                                    {nickname}
                                </span>
                                {medalId != null && (
                                    <SpriteImage
                                        atlas="medal"
                                        frameKey={Helpers_ImageSource.getMedal(medalId)}
                                        size={18}
                                    />
                                )}
                            </div>
                            <div className="flex items-center gap-2 text-[11px] tabular-nums" style={{ color : "var(--tw-text-muted)" }}>
                                <span>{`ID: ${userId ?? "--"}`}</span>
                                <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor : "var(--tw-success)" }} />
                            </div>
                        </div>
                    </div>
                </button>
                {isSilent && (
                    <span
                        className="pointer-events-none absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full ring-2"
                        style={{
                            backgroundColor   : "var(--tw-danger)",
                            "--tw-ring-color" : "var(--tw-bg-surface)",
                        } as Record<string, string>}
                    />
                )}
            </div>
        </div>
    );
}
