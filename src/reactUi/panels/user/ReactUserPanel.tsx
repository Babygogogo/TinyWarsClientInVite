import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
    Award,
    BarChart2,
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
import { TwBadge, TwButton, TwModalFrame } from "../../components/primitives.tsx";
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
    const d = Lang_Utils.getTimestampShortText(time, { hour : false, minute : false, second : false });
    const t = Lang_Utils.getTimestampShortText(time, { year : false, month : false, date : false });
    return `${d} ${t}`;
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
            title={(
                <button
                    type="button"
                    onClick={handleCopyNickname}
                    className="inline-flex max-w-full cursor-pointer items-center gap-2 text-left hover:underline"
                >
                    <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor : view?.onlineColor ?? "var(--tw-text-muted)" }}
                    />
                    <span className="truncate">{titleText}</span>
                    <Copy className="h-3.5 w-3.5 shrink-0 opacity-65" />
                </button>
            )}
            maxWidthClass="max-w-2xl"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <TwButton
                        size="sm"
                        variant="secondary"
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
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0620)}
                    </TwButton>

                    <TwButton variant="secondary" onClick={handleClose}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                    </TwButton>
                </div>
            )}
        >
            <div className="space-y-4">
                {/* Identity Header + Action Buttons */}
                <div className="tw-elevated-surface flex flex-wrap items-center justify-between gap-4 p-4">
                    <div className="flex items-center gap-3.5">
                        <div
                            className="overflow-hidden border"
                            style={{ borderColor : "var(--tw-border-accent)", backgroundColor : "var(--tw-bg-input)" }}
                        >
                            <SpriteImage
                                atlas="userAvatar"
                                frameKey={Helpers_ImageSource.getUserAvatar(view?.avatarId ?? 1)}
                                size={64}
                                alt={view?.nickname}
                            />
                        </div>
                        <div className="space-y-1">
                            <div className="flex items-center gap-2">
                                <span className="text-base font-bold" style={{ color : "var(--tw-text-primary)" }}>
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
                                        className="cursor-pointer transition hover:scale-110"
                                        title="Medal"
                                    >
                                        <SpriteImage
                                            atlas="medal"
                                            frameKey={Helpers_ImageSource.getMedal(view.medalId)}
                                            size={26}
                                        />
                                    </button>
                                )}
                            </div>
                            <div className="font-mono text-xs tabular-nums" style={{ color : "var(--tw-text-muted)" }}>
                                {`${Lang_Utils.getText(Lang_TextType.TextType.B0640)}: ${userId}`}
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {isSelf && (
                            <TwButton
                                size="sm"
                                variant="primary"
                                badgeDot={isSilent}
                                icon={<Settings className="h-3.5 w-3.5" />}
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserProfileSettingsPanel, void 0);
                                }}
                            >
                                {Lang_Utils.getText(Lang_TextType.TextType.B0560)}
                            </TwButton>
                        )}
                        {!isSelf && (
                            <>
                                <TwButton
                                    size="sm"
                                    variant="primary"
                                    icon={<MessageSquare className="h-3.5 w-3.5" />}
                                    onClick={() => {
                                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                        GamePanels_Manager.closePanel(config);
                                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().ChatPanel, {
                                            toTarget : new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toUserId : userId }),
                                        });
                                    }}
                                >
                                    {Lang_Utils.getText(Lang_TextType.TextType.B0383)}
                                </TwButton>
                                <TwButton
                                    size="sm"
                                    variant="secondary"
                                    icon={<UserCheck className="h-3.5 w-3.5" />}
                                    onClick={() => {
                                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserSetRelationPanel, { userId : userId });
                                    }}
                                >
                                    {Lang_Utils.getText(Lang_TextType.TextType.B1001)}
                                </TwButton>
                            </>
                        )}
                        {canSetPriv && (
                            <TwButton
                                size="sm"
                                variant="secondary"
                                icon={<Shield className="h-3.5 w-3.5" />}
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().GmSetUserFullPrivilegePanel, { userId : userId });
                                    GamePanels_Manager.closePanel(config);
                                }}
                            >
                                GM
                            </TwButton>
                        )}
                    </div>
                </div>

                {/* Rank & Statistics Cards */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {/* Std Rank */}
                    <div className="tw-elevated-surface space-y-2 p-3">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold" style={{ color : "var(--tw-accent-primary)" }}>
                                {Lang_Utils.getText(Lang_TextType.TextType.B1328)}
                            </span>
                            <Trophy className="h-3.5 w-3.5" style={{ color : "var(--tw-accent-primary)" }} />
                        </div>
                        <div className="space-y-1 text-xs tabular-nums">
                            <div className="flex justify-between">
                                <span style={{ color : "var(--tw-text-muted)" }}>{Lang_Utils.getText(Lang_TextType.TextType.B0060)}</span>
                                <span className="font-semibold" style={{ color : "var(--tw-text-primary)" }}>{view?.stdRankText ?? "--"}</span>
                            </div>
                            <div className="flex justify-between">
                                <span style={{ color : "var(--tw-text-muted)" }}>{Lang_Utils.getText(Lang_TextType.TextType.B0252)}</span>
                                <span className="font-semibold" style={{ color : "var(--tw-text-primary)" }}>{view?.stdGames ?? "--"}</span>
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                            <TwButton
                                size="sm"
                                variant="secondary"
                                icon={<History className="h-3 w-3" />}
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserWarHistoryPanel, {
                                        userId      : userId,
                                        historyType : AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType.RankStd,
                                    });
                                }}
                            >
                                {Lang_Utils.getText(Lang_TextType.TextType.B0201)}
                            </TwButton>
                            <TwButton
                                size="sm"
                                variant="secondary"
                                icon={<BarChart2 className="h-3 w-3" />}
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserMpwStatisticsPanel, { userId : userId });
                                }}
                            >
                                {Lang_Utils.getText(Lang_TextType.TextType.B0548)}
                            </TwButton>
                        </div>
                    </div>

                    {/* Fog Rank */}
                    <div className="tw-elevated-surface space-y-2 p-3">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold" style={{ color : "var(--tw-accent-secondary)" }}>
                                {Lang_Utils.getText(Lang_TextType.TextType.B1329)}
                            </span>
                            <Trophy className="h-3.5 w-3.5" style={{ color : "var(--tw-accent-secondary)" }} />
                        </div>
                        <div className="space-y-1 text-xs tabular-nums">
                            <div className="flex justify-between">
                                <span style={{ color : "var(--tw-text-muted)" }}>{Lang_Utils.getText(Lang_TextType.TextType.B0060)}</span>
                                <span className="font-semibold" style={{ color : "var(--tw-text-primary)" }}>{view?.fogRankText ?? "--"}</span>
                            </div>
                            <div className="flex justify-between">
                                <span style={{ color : "var(--tw-text-muted)" }}>{Lang_Utils.getText(Lang_TextType.TextType.B0252)}</span>
                                <span className="font-semibold" style={{ color : "var(--tw-text-primary)" }}>{view?.fogGames ?? "--"}</span>
                            </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                            <TwButton
                                size="sm"
                                variant="secondary"
                                icon={<History className="h-3 w-3" />}
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserWarHistoryPanel, {
                                        userId      : userId,
                                        historyType : AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType.RankFow,
                                    });
                                }}
                            >
                                {Lang_Utils.getText(Lang_TextType.TextType.B0201)}
                            </TwButton>
                            <TwButton
                                size="sm"
                                variant="secondary"
                                icon={<BarChart2 className="h-3 w-3" />}
                                onClick={() => {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserMpwStatisticsPanel, { userId : userId });
                                }}
                            >
                                {Lang_Utils.getText(Lang_TextType.TextType.B0548)}
                            </TwButton>
                        </div>
                    </div>

                    {/* SPM War Room Rank */}
                    <div className="tw-elevated-surface space-y-2 p-3">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold" style={{ color : "var(--tw-text-primary)" }}>
                                {Lang_Utils.getText(Lang_TextType.TextType.B0614)}
                            </span>
                            <Award className="h-3.5 w-3.5" style={{ color : "var(--tw-text-muted)" }} />
                        </div>
                        <div className="space-y-1 text-xs tabular-nums">
                            <div className="flex justify-between">
                                <span style={{ color : "var(--tw-text-muted)" }}>{Lang_Utils.getText(Lang_TextType.TextType.B0819)}</span>
                                <span className="font-semibold" style={{ color : "var(--tw-text-primary)" }}>{view?.spmRankText ?? "--"}</span>
                            </div>
                        </div>
                        {isSelf && (
                            <div className="pt-1">
                                <TwButton
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => {
                                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().SpmMyWarRoomRecordPanel, void 0);
                                    }}
                                >
                                    {Lang_Utils.getText(Lang_TextType.TextType.B0614)}
                                </TwButton>
                            </div>
                        )}
                    </div>
                </div>

                {/* Account Metadata Grid */}
                <div className="tw-elevated-surface grid grid-cols-1 gap-2.5 p-3.5 text-xs tabular-nums sm:grid-cols-2">
                    <InfoRow label={Lang_Utils.getText(Lang_TextType.TextType.B0194)} value={view?.registerTime ?? "--"} />
                    <InfoRow label={Lang_Utils.getText(Lang_TextType.TextType.B0195)} value={view?.lastLoginTime ?? "--"} />
                    <InfoRow label={Lang_Utils.getText(Lang_TextType.TextType.B0196)} value={view?.onlineTime ?? "--"} />
                    <InfoRow label={Lang_Utils.getText(Lang_TextType.TextType.B0197)} value={view?.loginCount ?? "--"} />
                    <InfoRow label={Lang_Utils.getText(Lang_TextType.TextType.B0917)} value={view?.lastActivity ?? "--"} />
                </div>
            </div>
        </TwModalFrame>
    );
}

function InfoRow({ label, value }: { label: string | null; value: string }): ReactNode {
    return (
        <div className="flex items-center justify-between gap-2 border-b pb-1.5" style={{ borderColor : "var(--tw-border-subtle)" }}>
            <span style={{ color : "var(--tw-text-muted)" }}>{label ?? "--"}</span>
            <span className="font-medium" style={{ color : "var(--tw-text-primary)" }}>{value}</span>
        </div>
    );
}
