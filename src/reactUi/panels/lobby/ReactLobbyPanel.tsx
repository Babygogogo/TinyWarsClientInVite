import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ChevronRight, Compass, ExternalLink, FileText, RefreshCw, Swords, Trophy } from "lucide-react";
import {
    GamePanels_Dict,
    GamePanels_Manager,
    Lang_TextType,
    Lang_Utils,
    Lobby_Model_LobbyModel,
    MultiPlayerWar_Model_MpwModel,
    MultiRankRoom_Model_MrrModel,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Urls_Constants,
    Users_Model,
    type GamePanels_Types,
    type Lobby_View_LobbyPanel,
} from "../../../internal.ts";
import { SpriteImage } from "../../components/SpriteImage.tsx";
import { TwBadge, TwButton, TwPanel } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

export function ReactLobbyPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Lobby_View_LobbyPanel.OpenData>;
}): ReactNode {
    useGameLanguage();

    const [isMpRed, setIsMpRed]     = useState(false);
    const [isRankRed, setIsRankRed] = useState(false);

    const refreshMpRed = useCallback(() => {
        void Lobby_Model_LobbyModel.checkIsRedForMultiPlayer().then(setIsMpRed);
    }, []);

    const refreshRankRed = useCallback(() => {
        void (async () => {
            const r = (await MultiPlayerWar_Model_MpwModel.checkIsRedForMyMrwWars())
                || (await MultiRankRoom_Model_MrrModel.checkIsRed());
            setIsRankRed(r);
        })();
    }, []);

    useEffect(() => {
        refreshMpRed();
        refreshRankRed();
        Sounds_SoundPlayer.playBgm(Users_Model.getSelfSettingsBgmCodeForLobby());
    }, [refreshMpRed, refreshRankRed]);

    useNotify("MsgUserLogout", () => {
        GamePanels_Manager.closePanel(config);
    });
    useNotify("MsgMcrGetRoomPlayerInfo", refreshMpRed);
    useNotify("MsgMfrGetRoomPlayerInfo", refreshMpRed);
    useNotify("MsgCcrGetRoomPlayerInfo", refreshMpRed);
    useNotify("MsgMrrGetJoinedRoomIdArray", refreshRankRed);
    useNotify("MsgMpwCommonGetWarProgressInfo", () => {
        refreshMpRed();
        refreshRankRed();
    });
    useNotify("MsgMpwWatchGetRequestedWarIdArray", refreshMpRed);

    const handleOpenExternal = (siteName: string, url: string): void => {
        if ((window) && (window.open)) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                getContent : () => Lang_Utils.getFormattedText(Lang_TextType.TextType.F0065, siteName),
                callback   : () => {
                    window.open(url);
                },
            });
        }
    };

    const handleMultiPlayer = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.closePanel(config);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().McrMainMenuPanel, void 0);
    };

    const handleRanked = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.closePanel(config);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MrrMainMenuPanel, void 0);
    };

    const handleSinglePlayer = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.closePanel(config);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().SpmMainMenuPanel, void 0);
    };

    return (
        <div className="pointer-events-none fixed inset-x-0 top-16 bottom-16 flex items-center justify-center overflow-y-auto px-4 py-3 tw-scrollbar tw-touch-scroll sm:px-6">
            <div className="pointer-events-auto grid w-full max-w-6xl items-center gap-4 md:grid-cols-[1fr_1.15fr]">
                {/* Left Briefing & Community Panel */}
                <TwPanel
                    title={Lang_Utils.getText(Lang_TextType.TextType.A0195)}
                    subtitle={Lang_Utils.getText(Lang_TextType.TextType.A0833)}
                    headerRight={(
                        <div className="flex items-center gap-1.5">
                            <TwButton
                                size="sm"
                                variant="secondary"
                                icon={<FileText className="h-3.5 w-3.5" />}
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().ChangeLogPanel, void 0);
                                }}
                            >
                                {Lang_Utils.getText(Lang_TextType.TextType.B0457)}
                            </TwButton>
                            <TwButton
                                size="sm"
                                variant="secondary"
                                icon={<RefreshCw className="h-3.5 w-3.5" />}
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChangeVersionPanel, void 0);
                                }}
                            >
                                {`${Lang_Utils.getText(Lang_TextType.TextType.B1277)}: ${Lang_Utils.getGameVersionName(window.GAME_VERSION)}`}
                            </TwButton>
                        </div>
                    )}
                    bodyClassName="space-y-3 p-4"
                >
                    <p className="text-xs leading-relaxed sm:text-sm" style={{ color : "var(--tw-text-secondary)" }}>
                        {Lang_Utils.getText(Lang_TextType.TextType.A0833)}
                    </p>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div className="tw-elevated-surface flex items-center justify-between px-3 py-2 text-left">
                            <div className="min-w-0">
                                <div className="text-[11px]" style={{ color : "var(--tw-text-muted)" }}>
                                    {Lang_Utils.getText(Lang_TextType.TextType.B0537)}
                                </div>
                                <div className="truncate text-xs font-semibold tabular-nums" style={{ color : "var(--tw-text-primary)" }}>
                                    368142455
                                </div>
                            </div>
                        </div>

                        <button
                            type="button"
                            onClick={() => handleOpenExternal("Discord", Urls_Constants.Constants.DiscordUrl)}
                            className="tw-elevated-surface flex cursor-pointer items-center justify-between px-3 py-2 text-left transition hover:brightness-110"
                        >
                            <div className="min-w-0">
                                <div className="text-[11px]" style={{ color : "var(--tw-text-muted)" }}>
                                    {Lang_Utils.getText(Lang_TextType.TextType.B0538)}
                                </div>
                                <div className="truncate text-xs font-semibold" style={{ color : "var(--tw-accent-secondary)" }}>
                                    {Urls_Constants.Constants.DiscordUrl}
                                </div>
                            </div>
                            <ExternalLink className="ml-2 h-3.5 w-3.5 shrink-0" style={{ color : "var(--tw-text-muted)" }} />
                        </button>

                        <button
                            type="button"
                            onClick={() => handleOpenExternal("GitHub", Urls_Constants.Constants.GithubUrl)}
                            className="tw-elevated-surface flex cursor-pointer items-center justify-between px-3 py-2 text-left transition hover:brightness-110"
                        >
                            <div className="min-w-0">
                                <div className="text-[11px]" style={{ color : "var(--tw-text-muted)" }}>
                                    {Lang_Utils.getText(Lang_TextType.TextType.B0539)}
                                </div>
                                <div className="truncate text-xs font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                                    {Urls_Constants.Constants.GithubUrl}
                                </div>
                            </div>
                            <ExternalLink className="ml-2 h-3.5 w-3.5 shrink-0" style={{ color : "var(--tw-text-muted)" }} />
                        </button>
                    </div>
                </TwPanel>

                {/* Right 3 Primary Entry Cards */}
                <div className="flex flex-col gap-3">
                    <ModeEntryCard
                        title={Lang_Utils.getText(Lang_TextType.TextType.B0137)}
                        subtitle={`${Lang_Utils.getText(Lang_TextType.TextType.B0000)} · ${Lang_Utils.getText(Lang_TextType.TextType.B0580)} · ${Lang_Utils.getText(Lang_TextType.TextType.B1022)}`}
                        badgeText={isMpRed ? Lang_Utils.getText(Lang_TextType.TextType.B0024) : null}
                        badgeTone="danger"
                        hasRedDot={isMpRed}
                        coHead="coHead0001"
                        icon={<Swords className="h-5 w-5" />}
                        onClick={handleMultiPlayer}
                    />
                    <ModeEntryCard
                        title={Lang_Utils.getText(Lang_TextType.TextType.B0404)}
                        subtitle={`${Lang_Utils.getText(Lang_TextType.TextType.B0415)} · ${Lang_Utils.getText(Lang_TextType.TextType.B0416)}`}
                        badgeText={isRankRed ? Lang_Utils.getText(Lang_TextType.TextType.B0024) : null}
                        badgeTone="accent"
                        hasRedDot={isRankRed}
                        coHead="coHead0002"
                        icon={<Trophy className="h-5 w-5" />}
                        onClick={handleRanked}
                    />
                    <ModeEntryCard
                        title={Lang_Utils.getText(Lang_TextType.TextType.B0138)}
                        subtitle={`${Lang_Utils.getText(Lang_TextType.TextType.B1135)} · ${Lang_Utils.getText(Lang_TextType.TextType.B0614)} · ${Lang_Utils.getText(Lang_TextType.TextType.B1262)}`}
                        badgeText={null}
                        badgeTone="info"
                        hasRedDot={false}
                        coHead="coHead0004"
                        icon={<Compass className="h-5 w-5" />}
                        onClick={handleSinglePlayer}
                    />
                </div>
            </div>
        </div>
    );
}

function ModeEntryCard({
    title,
    subtitle,
    badgeText,
    badgeTone,
    hasRedDot,
    coHead,
    icon,
    onClick,
}: {
    title       : string;
    subtitle    : string;
    badgeText   : string | null;
    badgeTone   : "accent" | "danger" | "info";
    hasRedDot   : boolean;
    coHead      : string;
    icon        : ReactNode;
    onClick     : () => void;
}): ReactNode {
    return (
        <div className="tw-chamfer-shell relative">
            <button
                type="button"
                onClick={onClick}
                className="tw-chamfer-panel group w-full cursor-pointer text-left transition-all duration-150 hover:-translate-x-1 hover:brightness-110"
                style={{ background : hasRedDot ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)" }}
            >
                <div
                    className="tw-chamfer-panel-inner flex items-center justify-between gap-3 p-3.5"
                    style={{ backgroundColor : "var(--tw-bg-surface)" }}
                >
                    <div className="flex min-w-0 items-center gap-3.5">
                        <div
                            className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden border"
                            style={{
                                borderColor     : "var(--tw-border-strong)",
                                backgroundColor : "var(--tw-bg-elevated)",
                            }}
                        >
                            <SpriteImage atlas="coHead" frameKey={coHead} size={48} />
                        </div>

                        <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                                <span style={{ color : "var(--tw-accent-primary)" }}>{icon}</span>
                                <span className="text-base font-bold tracking-wide" style={{ color : "var(--tw-text-primary)" }}>
                                    {title}
                                </span>
                                {badgeText && <TwBadge tone={badgeTone}>{badgeText}</TwBadge>}
                            </div>
                            <p className="mt-0.5 truncate text-xs" style={{ color : "var(--tw-text-secondary)" }}>
                                {subtitle}
                            </p>
                        </div>
                    </div>

                    <ChevronRight
                        className="h-5 w-5 shrink-0 transition-transform group-hover:translate-x-0.5"
                        style={{ color : "var(--tw-text-muted)" }}
                    />
                </div>
            </button>
            {hasRedDot && (
                <span
                    className="pointer-events-none absolute -top-1 -right-1 h-3 w-3 rounded-full ring-2"
                    style={{
                        backgroundColor   : "var(--tw-danger)",
                        "--tw-ring-color" : "var(--tw-bg-surface)",
                    } as Record<string, string>}
                />
            )}
        </div>
    );
}
