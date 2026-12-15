import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
    Award,
    BarChart2,
    ChevronRight,
    Copy,
    History,
    MessageSquare,
    Search,
    Settings,
    Shield,
    Trophy,
    UserCheck,
} from "lucide-react";
import {
    AuxiliaryTypes_AuxiliaryTypes,
    AuxiliaryTypes_ChatToTarget,
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_ImageSource,
    Helpers_Text,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Leaderboard_Model_LeaderboardModel,
    MultiRankedWars_Constants,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Timer_TimerModel,
    Users_Model,
    Users_Proxy,
    WarTypes_Constants,
    type GamePanels_Types,
    type Users_Views_UserPanel,
} from "../../../internal.ts";
import { SpriteImage } from "../../components/SpriteImage.tsx";
import { TwButton, TwModalFrame } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

interface UserPanelViewData {
    nickname        : string;
    avatarId        : number;
    medalId         : number | null;
    onlineColor     : string;
    registerTime    : string;
    lastLoginTime   : string;
    lastActivity    : string;
    onlineTime      : string;
    loginCount      : string;
    stdRankText     : string;
    stdGames        : number;
    fogRankText     : string;
    fogGames        : number;
    spmRankText     : string;
}

function formatDateTime(time: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>): string {
    if (time == null) {
        return Lang_Constants.UndefinedError;
    }
    return Lang_Utils.getTimestampShortText(time);
}

function getOnlineStatusColor(state: AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_AuxiliaryTypes.UserOnlineState>): string {
    if ((state == null) || (!state.isOnline)) {
        return "var(--tw-danger)";
    }
    return (Timer_TimerModel.getServerTimestamp() - state.lastActivityTimestamp > 60)
        ? "var(--tw-warning)"
        : "var(--tw-success)";
}

async function getUserMpwGamesCount(userId: number, hasFog: boolean): Promise<number> {
    let totalCount = 0;
    for (const data of (await Users_Model.getUserPublicInfo(userId))?.getUserMpwStatisticsArray() ?? []) {
        const warType = data.getWarType() ?? 0;
        const count   = (data.getDraws() ?? 0) + (data.getLoses() ?? 0) + (data.getWins() ?? 0);
        if (hasFog) {
            if ((warType === WarTypes_Constants.WarTypeId.AtwFog)
                || (warType === WarTypes_Constants.WarTypeId.CcwFog)
                || (warType === WarTypes_Constants.WarTypeId.McwFog)
                || (warType === WarTypes_Constants.WarTypeId.MfwFog)
                || (warType === WarTypes_Constants.WarTypeId.MmwFog)
                || (warType === WarTypes_Constants.WarTypeId.MrwFog)
            ) {
                totalCount += count;
            }
        } else {
            if ((warType === WarTypes_Constants.WarTypeId.AtwStd)
                || (warType === WarTypes_Constants.WarTypeId.CcwStd)
                || (warType === WarTypes_Constants.WarTypeId.McwStd)
                || (warType === WarTypes_Constants.WarTypeId.MfwStd)
                || (warType === WarTypes_Constants.WarTypeId.MmwStd)
                || (warType === WarTypes_Constants.WarTypeId.MrwStd)
            ) {
                totalCount += count;
            }
        }
    }
    return totalCount;
}

export function ReactUserPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Users_Views_UserPanel.OpenData>;
    openData : Users_Views_UserPanel.OpenData | undefined;
}): ReactNode {
    const langTick        = useGameLanguage();
    const userId          = openData?.userId;
    const [view, setView] = useState<UserPanelViewData | null>(null);
    const [rev, setRev]   = useState(0);

    const loadData = useCallback(async () => {
        if (userId == null) {
            return;
        }
        const [
            info,
            onlineState,
            nickname,
            stdData,
            stdRankIdx,
            stdGames,
            fogData,
            fogRankIdx,
            fogGames,
            spmInfo,
        ] = await Promise.all([
            Users_Model.getUserPublicInfo(userId),
            Users_Model.getUserOnlineState(userId),
            Users_Model.getUserNickname(userId),
            Users_Model.getUserMrwRankScoreInfo(userId, WarTypes_Constants.WarTypeId.MrwStd, 2),
            Leaderboard_Model_LeaderboardModel.getMrwRankIndex(WarTypes_Constants.WarTypeId.MrwStd, userId),
            getUserMpwGamesCount(userId, false),
            Users_Model.getUserMrwRankScoreInfo(userId, WarTypes_Constants.WarTypeId.MrwFog, 2),
            Leaderboard_Model_LeaderboardModel.getMrwRankIndex(WarTypes_Constants.WarTypeId.MrwFog, userId),
            getUserMpwGamesCount(userId, true),
            Leaderboard_Model_LeaderboardModel.getSpmOverallRankInfo(userId),
        ]);

        const stdScore     = stdData?.getCurrentScore() ?? MultiRankedWars_Constants.Common.InitialScore;
        const stdRankLabel = stdRankIdx == null
            ? (Lang_Utils.getText(Lang_TextType.TextType.B0435) ?? "--")
            : `${stdRankIdx}${Helpers_Text.getSuffixForRankIndex(stdRankIdx)}`;

        const fogScore     = fogData?.getCurrentScore() ?? MultiRankedWars_Constants.Common.InitialScore;
        const fogRankLabel = fogRankIdx == null
            ? (Lang_Utils.getText(Lang_TextType.TextType.B0435) ?? "--")
            : `${fogRankIdx}${Helpers_Text.getSuffixForRankIndex(fogRankIdx)}`;

        const spmScore     = spmInfo?.score ?? 0;
        const spmIdx       = spmInfo?.rankIndex ?? 0;
        const isSpmValid   = (spmIdx > 0) && (spmScore > 0);
        const spmRankLabel = isSpmValid
            ? `${spmIdx}${Helpers_Text.getSuffixForRankIndex(spmIdx)}`
            : (Lang_Utils.getText(Lang_TextType.TextType.B0435) ?? "--");
        const spmScoreText = spmScore > 0 ? Helpers_Text.format("%.2f", spmScore) : "--";

        const onlineTime   = info?.getOnlineTime();

        setView({
            nickname      : nickname ?? Lang_Constants.UndefinedError,
            avatarId      : info?.getAvatarId() ?? 1,
            medalId       : info?.getShowMedalIdArray()[0] ?? null,
            onlineColor   : getOnlineStatusColor(onlineState),
            registerTime  : formatDateTime(info?.getRegisterTime()),
            lastLoginTime : formatDateTime(info?.getLastLoginTime()),
            lastActivity  : formatDateTime(onlineState?.lastActivityTimestamp),
            onlineTime    : onlineTime == null ? Lang_Constants.UndefinedError : Lang_Utils.getTimeDurationText2(onlineTime),
            loginCount    : `${info?.getLoginCount() ?? "--"}`,
            stdRankText   : `${stdScore} (${stdRankLabel})`,
            stdGames      : stdGames,
            fogRankText   : `${fogScore} (${fogRankLabel})`,
            fogGames      : fogGames,
            spmRankText   : `${spmScoreText} (${spmRankLabel})`,
        });
    }, [userId]);

    useEffect(() => {
        if (userId != null) {
            Users_Proxy.reqUserGetPublicInfo(userId);
        }
    }, [userId]);

    useEffect(() => {
        void loadData();
    }, [loadData, langTick, rev]);

    useNotify("MsgUserGetPublicInfo", () => setRev(v => v + 1));
    useNotify("MsgUserSetNickname", () => {
        if ((userId != null) && (userId === Users_Model.getSelfUserId())) {
            Users_Proxy.reqUserGetPublicInfo(userId);
        }
    });
    useNotify("MsgUserSetAvatarId", () => {
        if ((userId != null) && (userId === Users_Model.getSelfUserId())) {
            Users_Proxy.reqUserGetPublicInfo(userId);
        }
    });
    useNotify("MsgUserCompleteAccount", () => setRev(v => v + 1));

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(openData != null, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    if (userId == null) {
        return null;
    }

    const isSelf         = userId === Users_Model.getSelfUserId();
    const isSilent       = isSelf && Users_Model.getIsSelfSilentAccount();
    const privilege      = Users_Model.getSelfUserPrivilege();
    const canSetPriv     = (privilege != null) && ((privilege.getIsAdmin()) || (privilege.getIsChatManager()));
    const titleText      = Lang_Utils.getFormattedText(Lang_TextType.TextType.F0009, view?.nickname ?? "...");
    const switchLabel    = Lang_Utils.getText(Lang_TextType.TextType.B0620) ?? "Switch";
    const chatLabel      = Lang_Utils.getText(Lang_TextType.TextType.B0383) ?? "Chat";
    const relationLabel  = Lang_Utils.getText(Lang_TextType.TextType.B1001) ?? "Relation";

    const handleCopyNickname = (): void => {
        if (!view?.nickname) {
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        if (navigator?.clipboard?.writeText == null) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0275));
        } else {
            try {
                void navigator.clipboard.writeText(view.nickname);
                FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0839));
            } catch {
                FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0275));
            }
        }
    };

    return (
        <TwModalFrame
            isOpen={true}
            compact={true}
            title={(
                <button
                    type="button"
                    onClick={handleCopyNickname}
                    className="inline-flex max-w-full cursor-pointer items-center gap-1.5 text-left hover:underline"
                >
                    <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor : view?.onlineColor ?? "var(--tw-text-muted)" }}
                    />
                    <span className="truncate">{titleText}</span>
                    <Copy className="h-3 w-3 shrink-0 opacity-60" />
                </button>
            )}
            headerRight={(
                <>
                    {canSetPriv && (
                        <HeaderIconButton
                            title="GM"
                            icon={<Shield className="h-3.5 w-3.5" />}
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().GmSetUserFullPrivilegePanel, { userId : userId });
                                GamePanels_Manager.closePanel(config);
                            }}
                        />
                    )}
                    {!isSelf && (
                        <>
                            <HeaderIconButton
                                title={chatLabel}
                                color="var(--tw-accent-primary)"
                                icon={<MessageSquare className="h-3.5 w-3.5" />}
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    GamePanels_Manager.closePanel(config);
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().ChatPanel, {
                                        toTarget : new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toUserId : userId }),
                                    });
                                }}
                            />
                            <HeaderIconButton
                                title={relationLabel}
                                icon={<UserCheck className="h-3.5 w-3.5" />}
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserSetRelationPanel, { userId : userId });
                                }}
                            />
                        </>
                    )}
                    <HeaderIconButton
                        title={switchLabel}
                        icon={<Search className="h-3.5 w-3.5" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.closePanel(config);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonSearchSingleUserPanel, {
                                getTitleText      : null,
                                callbackOnConfirm : nextUserId => {
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserPanel, {
                                        userId : nextUserId,
                                    });
                                },
                            });
                        }}
                    />
                    <span
                        className="mx-0.5 h-3.5 w-px shrink-0"
                        style={{ backgroundColor : "var(--tw-border-subtle)" }}
                    />
                </>
            )}
            maxWidthClass="max-w-[560px] sm:max-w-[580px]"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
        >
            <div className="grid grid-cols-1 gap-2 min-[520px]:grid-cols-2 min-[520px]:grid-rows-[auto_1fr] min-[520px]:gap-x-3 min-[520px]:gap-y-2">
                {/* Block 1: Compact Identity Strip */}
                <div className="tw-elevated-surface flex items-center justify-between gap-2 px-2.5 py-1.5 min-[520px]:col-start-1 min-[520px]:row-start-1">
                    <div className="flex min-w-0 items-center gap-2">
                        <div
                            className="shrink-0 overflow-hidden border"
                            style={{ borderColor : "var(--tw-border-accent)", backgroundColor : "var(--tw-bg-input)" }}
                        >
                            <SpriteImage
                                atlas="userAvatar"
                                frameKey={Helpers_ImageSource.getUserAvatar(view?.avatarId ?? 1)}
                                size={36}
                                alt={view?.nickname}
                            />
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                                <span
                                    className="truncate text-xs font-bold leading-tight sm:text-[13px]"
                                    style={{ color : "var(--tw-text-primary)" }}
                                >
                                    {view?.nickname ?? "..."}
                                </span>
                                {view?.medalId != null && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const desc = view.medalId == null ? null : Lang_Utils.getMedalDesc(view.medalId);
                                            if (desc) {
                                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                                                    getContent : () => desc,
                                                });
                                            }
                                        }}
                                        className="shrink-0 cursor-pointer transition hover:scale-110"
                                        title="Medal"
                                    >
                                        <SpriteImage
                                            atlas="medal"
                                            frameKey={Helpers_ImageSource.getMedal(view.medalId)}
                                            size={20}
                                        />
                                    </button>
                                )}
                            </div>
                            <div
                                className="truncate font-mono text-[10px] leading-tight tabular-nums sm:text-[11px]"
                                style={{ color : "var(--tw-text-muted)" }}
                            >
                                {`${Lang_Utils.getText(Lang_TextType.TextType.B0640)}: ${userId}`}
                            </div>
                        </div>
                    </div>

                    {isSelf && (
                        <TwButton
                            size="xs"
                            variant="primary"
                            badgeDot={isSilent}
                            icon={<Settings className="h-3 w-3" />}
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserProfileSettingsPanel, void 0);
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0560)}
                        </TwButton>
                    )}
                </div>

                {/* Block 2: Compact Rank & Statistics (first after identity on portrait; right column on landscape/desktop) */}
                <div className="flex flex-col justify-between gap-1.5 sm:gap-2 min-[520px]:col-start-2 min-[520px]:row-start-1 min-[520px]:row-span-2">
                    {/* Std Rank */}
                    <div>
                        <div className="flex items-center justify-between px-1 pb-0.5 text-[11px] font-bold tracking-wide">
                            <span style={{ color : "var(--tw-accent-primary)" }}>
                                {Lang_Utils.getText(Lang_TextType.TextType.B1328)}
                            </span>
                            <Trophy className="h-3 w-3" style={{ color : "var(--tw-accent-primary)" }} />
                        </div>
                        <div className="space-y-1">
                            <RankStatRow
                                label={Lang_Utils.getText(Lang_TextType.TextType.B0060)}
                                value={view?.stdRankText ?? "--"}
                                actionIcon={<History className="h-3 w-3" />}
                                actionTitle={Lang_Utils.getText(Lang_TextType.TextType.B0201)}
                                onAction={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserWarHistoryPanel, {
                                        userId      : userId,
                                        historyType : AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType.RankStd,
                                    });
                                }}
                            />
                            <RankStatRow
                                label={Lang_Utils.getText(Lang_TextType.TextType.B0252)}
                                value={view != null ? String(view.stdGames) : "--"}
                                actionIcon={<BarChart2 className="h-3 w-3" />}
                                actionTitle={Lang_Utils.getText(Lang_TextType.TextType.B0548)}
                                onAction={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserMpwStatisticsPanel, { userId : userId });
                                }}
                            />
                        </div>
                    </div>

                    {/* Fog Rank */}
                    <div>
                        <div className="flex items-center justify-between px-1 pb-0.5 text-[11px] font-bold tracking-wide">
                            <span style={{ color : "var(--tw-accent-secondary)" }}>
                                {Lang_Utils.getText(Lang_TextType.TextType.B1329)}
                            </span>
                            <Trophy className="h-3 w-3" style={{ color : "var(--tw-accent-secondary)" }} />
                        </div>
                        <div className="space-y-1">
                            <RankStatRow
                                label={Lang_Utils.getText(Lang_TextType.TextType.B0060)}
                                value={view?.fogRankText ?? "--"}
                                actionIcon={<History className="h-3 w-3" />}
                                actionTitle={Lang_Utils.getText(Lang_TextType.TextType.B0201)}
                                onAction={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserWarHistoryPanel, {
                                        userId      : userId,
                                        historyType : AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType.RankFow,
                                    });
                                }}
                            />
                            <RankStatRow
                                label={Lang_Utils.getText(Lang_TextType.TextType.B0252)}
                                value={view != null ? String(view.fogGames) : "--"}
                                actionIcon={<BarChart2 className="h-3 w-3" />}
                                actionTitle={Lang_Utils.getText(Lang_TextType.TextType.B0548)}
                                onAction={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserMpwStatisticsPanel, { userId : userId });
                                }}
                            />
                        </div>
                    </div>

                    {/* SPM War Room Rank */}
                    <div>
                        <div className="flex items-center justify-between px-1 pb-0.5 text-[11px] font-bold tracking-wide">
                            <span style={{ color : "var(--tw-text-primary)" }}>
                                {Lang_Utils.getText(Lang_TextType.TextType.B0614)}
                            </span>
                            <Award className="h-3 w-3" style={{ color : "var(--tw-text-muted)" }} />
                        </div>
                        <RankStatRow
                            label={Lang_Utils.getText(Lang_TextType.TextType.B0819)}
                            value={view?.spmRankText ?? "--"}
                            actionIcon={isSelf ? <ChevronRight className="h-3.5 w-3.5" /> : undefined}
                            actionTitle={isSelf ? Lang_Utils.getText(Lang_TextType.TextType.B0614) : undefined}
                            onAction={isSelf
                                ? () => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().SpmMyWarRoomRecordPanel, void 0);
                                }
                                : undefined}
                        />
                    </div>
                </div>

                {/* Block 3: Compact Account Metadata */}
                <div className="tw-elevated-surface flex flex-col justify-center px-2.5 py-1.5 sm:px-3 sm:py-2 min-[520px]:col-start-1 min-[520px]:row-start-2">
                    <InfoRow label={Lang_Utils.getText(Lang_TextType.TextType.B0194)} value={view?.registerTime ?? "--"} />
                    <InfoRow label={Lang_Utils.getText(Lang_TextType.TextType.B0195)} value={view?.lastLoginTime ?? "--"} />
                    <InfoRow label={Lang_Utils.getText(Lang_TextType.TextType.B0917)} value={view?.lastActivity ?? "--"} />
                    <InfoRow label={Lang_Utils.getText(Lang_TextType.TextType.B0196)} value={view?.onlineTime ?? "--"} />
                    <InfoRow label={Lang_Utils.getText(Lang_TextType.TextType.B0197)} value={view?.loginCount ?? "--"} />
                </div>
            </div>
        </TwModalFrame>
    );
}

function HeaderIconButton({
    title,
    icon,
    color,
    onClick,
}: {
    title   : string;
    icon    : ReactNode;
    color?  : string;
    onClick : () => void;
}): ReactNode {
    return (
        <button
            type="button"
            title={title}
            aria-label={title}
            onClick={onClick}
            className="tw-chamfer-badge inline-flex h-6 w-6 cursor-pointer items-center justify-center transition hover:bg-white/10 active:scale-95"
            style={{ color : color ?? "var(--tw-text-secondary)" }}
        >
            {icon}
        </button>
    );
}

function RankStatRow({
    label,
    value,
    actionIcon,
    actionTitle,
    onAction,
}: {
    label       : string | null;
    value       : string;
    actionIcon? : ReactNode;
    actionTitle?: string | null;
    onAction?   : () => void;
}): ReactNode {
    const rowContent = (
        <>
            <span className="shrink-0" style={{ color : "var(--tw-text-muted)" }}>
                {label ?? "--"}
            </span>
            <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                    {value}
                </span>
                {actionIcon && (
                    <span
                        className="tw-chamfer-badge inline-flex h-5 w-5 shrink-0 items-center justify-center"
                        style={{
                            backgroundColor : "var(--tw-bg-subtle)",
                            color           : "var(--tw-accent-primary)",
                        }}
                    >
                        {actionIcon}
                    </span>
                )}
            </span>
        </>
    );

    const baseClass = "flex min-h-[28px] w-full items-center justify-between gap-2 border px-2.5 py-1 text-[11px] tabular-nums sm:text-xs";
    const baseStyle = {
        backgroundColor : "var(--tw-bg-elevated)",
        borderColor     : "var(--tw-border-subtle)",
    };

    if (onAction) {
        return (
            <button
                type="button"
                title={actionTitle ?? undefined}
                aria-label={actionTitle ?? undefined}
                onClick={onAction}
                className={`${baseClass} cursor-pointer text-left transition hover:brightness-110 active:scale-[0.99]`}
                style={baseStyle}
            >
                {rowContent}
            </button>
        );
    }

    return (
        <div className={baseClass} style={baseStyle}>
            {rowContent}
        </div>
    );
}

function InfoRow({ label, value }: { label: string | null; value: string }): ReactNode {
    return (
        <div
            className="flex items-center justify-between gap-2 border-b py-1 text-[11px] leading-tight tabular-nums last:border-b-0 sm:text-xs"
            style={{ borderColor : "var(--tw-border-subtle)" }}
        >
            <span className="shrink-0" style={{ color : "var(--tw-text-muted)" }}>
                {label ?? "--"}
            </span>
            <span className="truncate text-right font-medium" style={{ color : "var(--tw-text-primary)" }}>
                {value}
            </span>
        </div>
    );
}
