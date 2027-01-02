import { useCallback, useEffect, useState } from "react";
import {
    BarChart2,
    Copy,
    History,
    MessageSquare,
    Search,
    Settings,
    Shield,
    Trophy,
    UserCog,
} from "lucide-react";
import {
    AppSessions_AuthUserStore,
    AuxiliaryTypes_AuxiliaryTypes,
    AuxiliaryTypes_ChatToTarget,
    Helpers_ImageSource,
    Helpers_Text,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Leaderboard_Model_LeaderboardModel,
    MultiRankedWars_Constants,
    Notifications_Dispatcher,
    Timer_TimerModel,
    UiBridges_AppUiBridge,
    Users_Model,
    Users_Proxy,
    VisualAssets_ColorTokens,
    WarTypes_Constants,
} from "../../../internal.ts";
import type { UserPublicInfo } from "../../../proto/schema/CommonProto/User/UserPublicInfo.ts";
import { openPanelOrLegacy, openPanelOrLegacyUnsafe } from "../../bridge/ReactPanelRegistry.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { OnlineIndicator } from "../../primitives/Badge.tsx";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { Spinner } from "../../primitives/EmptyState.tsx";
import { getOverlayHeaderIconButtonClassName } from "../../primitives/OverlayChrome.tsx";
import { SpriteIcon } from "../../primitives/SpriteIcon.tsx";
import { formatOnlineStateLabel } from "./GameSprites.tsx";

const _authStoreAdapter = {
    getSnapshot: () => AppSessions_AuthUserStore.getSnapshot(),
    subscribe: (listener: AppSessions_AuthUserStore.AuthUserListener) => AppSessions_AuthUserStore.subscribe(listener),
};

export interface UserProfileModalProps {
    readonly open: boolean;
    readonly userId: number;
    readonly onClose: () => void;
}

interface LoadedProfileData {
    readonly info: UserPublicInfo | null;
    readonly onlineState: AuxiliaryTypes_AuxiliaryTypes.UserOnlineState | null;
    readonly stdScore: number;
    readonly stdRankIndex: number | null;
    readonly stdGamesCount: number;
    readonly fogScore: number;
    readonly fogRankIndex: number | null;
    readonly fogGamesCount: number;
    readonly spmScore: number;
    readonly spmRankIndex: number;
}

function _computeMpwGamesCount(info: UserPublicInfo | null, hasFog: boolean): number {
    let totalCount = 0;
    for (const data of info?.getUserMpwStatisticsArray() ?? []) {
        const warType = data.getWarType() ?? 0;
        const count = (data.getDraws() ?? 0) + (data.getLoses() ?? 0) + (data.getWins() ?? 0);
        if (hasFog) {
            if (
                (warType === WarTypes_Constants.WarTypeId.AtwFog)
                || (warType === WarTypes_Constants.WarTypeId.CcwFog)
                || (warType === WarTypes_Constants.WarTypeId.McwFog)
                || (warType === WarTypes_Constants.WarTypeId.MfwFog)
                || (warType === WarTypes_Constants.WarTypeId.MmwFog)
                || (warType === WarTypes_Constants.WarTypeId.MrwFog)
            ) {
                totalCount += count;
            }
        } else {
            if (
                (warType === WarTypes_Constants.WarTypeId.AtwStd)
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

function _formatTimestamp(time: number | null | undefined): string {
    if (time == null) {
        return Lang_Constants.UndefinedError;
    }
    try {
        const d = Lang_Utils.getTimestampShortText(time, { hour: false, minute: false, second: false });
        const tm = Lang_Utils.getTimestampShortText(time, { year: false, month: false, date: false });
        return `${d} ${tm}`;
    } catch {
        return "--";
    }
}

function _formatDuration(seconds: number | null | undefined): string {
    if (seconds == null) {
        return Lang_Constants.UndefinedError;
    }
    try {
        return Lang_Utils.getTimeDurationText2(seconds);
    } catch {
        return "--";
    }
}

export function UserProfileModal({ open, userId, onClose }: UserProfileModalProps) {
    const { t, tf } = useLang();
    const { mode } = useViewportMode();
    const isShortLandscape = mode === "mobileLandscapeShort";

    const selfUserId = useExternalStoreSelector(_authStoreAdapter, s => s.auth.userId);
    const isSilentAccount = useExternalStoreSelector(_authStoreAdapter, s => s.auth.isSilentAccount);
    const isAdmin = useExternalStoreSelector(_authStoreAdapter, s => s.privileges.isAdmin);
    const isChatManager = useExternalStoreSelector(_authStoreAdapter, s => s.privileges.isChatManager);

    const isSelf = (selfUserId != null) && (selfUserId === userId);
    const canSetPrivilege = isAdmin || isChatManager;

    const [profileData, setProfileData] = useState<LoadedProfileData | null>(null);
    const [isLoading, setIsLoading] = useState(false);

    const refreshData = useCallback(async (showSpinner = false): Promise<void> => {
        if (showSpinner) {
            setIsLoading(true);
        }
        try {
            const [info, onlineState, stdRankInfo, fogRankInfo, stdRankIndex, fogRankIndex, spmRankInfo] = await Promise.all([
                Users_Model.getUserPublicInfo(userId).catch(() => null),
                Users_Model.getUserOnlineState(userId).catch(() => null),
                Users_Model.getUserMrwRankScoreInfo(userId, WarTypes_Constants.WarTypeId.MrwStd, 2).catch(() => null),
                Users_Model.getUserMrwRankScoreInfo(userId, WarTypes_Constants.WarTypeId.MrwFog, 2).catch(() => null),
                Leaderboard_Model_LeaderboardModel.getMrwRankIndex(WarTypes_Constants.WarTypeId.MrwStd, userId).catch(() => null),
                Leaderboard_Model_LeaderboardModel.getMrwRankIndex(WarTypes_Constants.WarTypeId.MrwFog, userId).catch(() => null),
                Leaderboard_Model_LeaderboardModel.getSpmOverallRankInfo(userId).catch(() => null),
            ]);

            setProfileData({
                info: info ?? null,
                onlineState: onlineState ?? null,
                stdScore: stdRankInfo?.getCurrentScore() ?? MultiRankedWars_Constants.Common.InitialScore,
                stdRankIndex: stdRankIndex ?? null,
                stdGamesCount: _computeMpwGamesCount(info ?? null, false),
                fogScore: fogRankInfo?.getCurrentScore() ?? MultiRankedWars_Constants.Common.InitialScore,
                fogRankIndex: fogRankIndex ?? null,
                fogGamesCount: _computeMpwGamesCount(info ?? null, true),
                spmScore: spmRankInfo?.score ?? 0,
                spmRankIndex: spmRankInfo?.rankIndex ?? 0,
            });
        } finally {
            if (showSpinner) {
                setIsLoading(false);
            }
        }
    }, [userId]);

    useEffect(() => {
        if (!open) {
            return;
        }
        setProfileData(null);
        void Users_Proxy.reqUserGetPublicInfo(userId);
        void refreshData(true);

        const removeListeners = Notifications_Dispatcher.addEventListeners([
            {
                type: "MsgUserGetPublicInfo",
                callback: () => {
                    void refreshData(false);
                },
            },
            {
                type: "MsgUserSetNickname",
                callback: () => {
                    if (userId === Users_Model.getSelfUserId()) {
                        void refreshData(false);
                    }
                },
            },
            {
                type: "MsgUserSetAvatarId",
                callback: () => {
                    if (userId === Users_Model.getSelfUserId()) {
                        void refreshData(false);
                    }
                },
            },
            {
                type: "MsgUserSetShowMedalIdArray",
                callback: () => {
                    if (userId === Users_Model.getSelfUserId()) {
                        void refreshData(false);
                    }
                },
            },
            {
                type: "MsgUserCompleteAccount",
                callback: () => {
                    void refreshData(false);
                },
            },
        ], null);

        return () => {
            removeListeners();
        };
    }, [open, userId, refreshData]);

    const info = profileData?.info ?? null;
    const nickname = info?.getNickname() ?? `#${userId}`;
    const avatarId = info?.getAvatarId() ?? 1;
    const medalId = info?.getShowMedalIdArray()[0] ?? null;
    const onlineStateId = VisualAssets_ColorTokens.getOnlineStateId(
        profileData?.onlineState,
        Timer_TimerModel.getServerTimestamp(),
    );

    const handleCopyNickname = async (): Promise<void> => {
        const text = info?.getNickname();
        if (!text) {
            return;
        }
        if ((typeof navigator === "undefined") || (navigator.clipboard?.writeText == null)) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0275);
            return;
        }
        try {
            await navigator.clipboard.writeText(text);
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0839);
        } catch {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0275);
        }
    };

    const handleSwitchUser = (): void => {
        onClose();
        void openPanelOrLegacyUnsafe("CommonSearchSingleUserPanel", {
            getTitleText: null,
            callbackOnConfirm: (nextUserId: number) => {
                void openPanelOrLegacy("UserPanel", { userId: nextUserId });
            },
        });
    };

    const handleMedalClick = (): void => {
        if (medalId == null) {
            return;
        }
        const desc = Lang_Utils.getMedalDesc(medalId);
        if (desc) {
            UiBridges_AppUiBridge.showHelp({
                getContent: () => desc,
            });
        }
    };

    const formatRankText = (rankIndex: number | null | undefined): string => (
        (rankIndex == null) || (rankIndex <= 0)
            ? t(Lang_TextType.TextType.B0435)
            : `${rankIndex}${Helpers_Text.getSuffixForRankIndex(rankIndex)}`
    );

    const spmRankValid = ((profileData?.spmRankIndex ?? 0) > 0) && ((profileData?.spmScore ?? 0) > 0);
    const spmScoreText = (profileData?.spmScore ?? 0) > 0 ? Helpers_Text.format("%.2f", profileData!.spmScore) : "--";

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="UserPanel"
            scope="route"
            layer={23}
            containerClassName="z-[34]"
            size="lg"
            title={tf(Lang_TextType.TextType.F0009, info?.getNickname() ?? `#${userId}`)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            headerActions={(
                <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t(Lang_TextType.TextType.B0520)}
                    title={t(Lang_TextType.TextType.B0520)}
                    onClick={handleSwitchUser}
                    className={getOverlayHeaderIconButtonClassName(isShortLandscape)}
                >
                    <Search className="size-4" aria-hidden="true" />
                </Button>
            )}
            footer={(
                <Button type="button" variant="primary" sfx="neutral" onClick={onClose}>
                    {t(Lang_TextType.TextType.B0204)}
                </Button>
            )}
        >
            {isLoading && profileData == null ? (
                <div className="flex flex-col items-center justify-center gap-2 py-12">
                    <Spinner size="md" label={t(Lang_TextType.TextType.A0040)} />
                    <span className="text-sm text-text-secondary">{t(Lang_TextType.TextType.A0040)}</span>
                </div>
            ) : (
                <div className="flex flex-col gap-3">
                    {/* Hero Card */}
                    <section className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-border-default bg-surface-1 p-3">
                        <div className="flex min-w-0 items-center gap-3">
                            <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border-strong bg-surface-2">
                                <SpriteIcon
                                    spriteKey={Helpers_ImageSource.getUserAvatar(avatarId)}
                                    width={52}
                                    height={52}
                                    alt={nickname}
                                    className="rounded-full border-0"
                                />
                            </div>
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <button
                                        type="button"
                                        data-user-copy-nickname="true"
                                        onClick={() => {
                                            void handleCopyNickname();
                                        }}
                                        className="inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-control px-1 py-0.5 text-left text-base font-semibold text-text-primary hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                                    >
                                        <span className="truncate">{nickname}</span>
                                        <Copy className="size-3.5 shrink-0 text-text-muted" aria-hidden="true" />
                                    </button>
                                    {medalId != null && (
                                        <button
                                            type="button"
                                            data-user-medal-btn="true"
                                            onClick={handleMedalClick}
                                            className="inline-flex cursor-pointer items-center rounded-control p-0.5 hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                                        >
                                            <SpriteIcon
                                                spriteKey={Helpers_ImageSource.getMedal(medalId)}
                                                width={24}
                                                height={24}
                                            />
                                        </button>
                                    )}
                                </div>
                                <div className="mt-1 flex flex-wrap items-center gap-2.5 text-xs text-text-secondary">
                                    <OnlineIndicator
                                        stateId={onlineStateId}
                                        size="sm"
                                        showLabel
                                        label={formatOnlineStateLabel(onlineStateId, t)}
                                    />
                                    <span className="tw-tabular font-mono text-text-muted">
                                        {`${t(Lang_TextType.TextType.B0640)}: ${userId}`}
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                            {!isSelf && (
                                <>
                                    <Button
                                        type="button"
                                        variant="primary"
                                        size="sm"
                                        leftIcon={<MessageSquare className="size-3.5" aria-hidden="true" />}
                                        onClick={() => {
                                            onClose();
                                            void openPanelOrLegacy("ChatPanel", {
                                                toTarget: new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toUserId: userId }),
                                            });
                                        }}
                                    >
                                        {t(Lang_TextType.TextType.B0383)}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        leftIcon={<UserCog className="size-3.5" aria-hidden="true" />}
                                        onClick={() => {
                                            void openPanelOrLegacyUnsafe("UserSetRelationPanel", { userId });
                                        }}
                                    >
                                        {t(Lang_TextType.TextType.B1001)}
                                    </Button>
                                </>
                            )}
                            {isSelf && (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    leftIcon={<Settings className="size-3.5" aria-hidden="true" />}
                                    onClick={() => {
                                        onClose();
                                        void openPanelOrLegacyUnsafe("UserProfileSettingsPanel", undefined);
                                    }}
                                    className="relative"
                                >
                                    {t(Lang_TextType.TextType.B0560)}
                                    {isSilentAccount && (
                                        <span
                                            aria-hidden="true"
                                            className="ml-1 inline-block size-2 rounded-full bg-status-error"
                                        />
                                    )}
                                </Button>
                            )}
                            {canSetPrivilege && (
                                <Button
                                    type="button"
                                    variant="danger"
                                    size="sm"
                                    leftIcon={<Shield className="size-3.5" aria-hidden="true" />}
                                    onClick={() => {
                                        onClose();
                                        void openPanelOrLegacyUnsafe("GmSetUserFullPrivilegePanel", { userId });
                                    }}
                                >
                                    {t(Lang_TextType.TextType.B0460)}
                                </Button>
                            )}
                        </div>
                    </section>

                    {/* Competitive Summary Cards */}
                    <section className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        {/* STD */}
                        <div
                            data-user-stat-card="std"
                            className="flex flex-col justify-between gap-2 rounded-panel border border-border-default bg-surface-1 p-3"
                        >
                            <div>
                                <h3 className="text-xs font-semibold text-text-secondary">
                                    {t(Lang_TextType.TextType.B1328)}
                                </h3>
                                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                                    <span className="text-xs text-text-muted">{t(Lang_TextType.TextType.B0060)}</span>
                                    <span className="tw-tabular font-mono text-sm font-semibold text-accent-gold">
                                        {`${profileData?.stdScore ?? MultiRankedWars_Constants.Common.InitialScore} (${formatRankText(profileData?.stdRankIndex)})`}
                                    </span>
                                </div>
                                <div className="mt-1 flex items-baseline justify-between gap-2">
                                    <span className="text-xs text-text-muted">{t(Lang_TextType.TextType.B0252)}</span>
                                    <span className="tw-tabular font-mono text-sm font-semibold text-text-primary">
                                        {profileData?.stdGamesCount ?? 0}
                                    </span>
                                </div>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    leftIcon={<History className="size-3.5" aria-hidden="true" />}
                                    onClick={() => {
                                        void openPanelOrLegacy("UserWarHistoryPanel", {
                                            userId,
                                            historyType: AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType.RankStd,
                                        });
                                    }}
                                    className="flex-1"
                                >
                                    {t(Lang_TextType.TextType.B0201)}
                                </Button>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    leftIcon={<BarChart2 className="size-3.5" aria-hidden="true" />}
                                    onClick={() => {
                                        void openPanelOrLegacy("UserMpwStatisticsPanel", { userId });
                                    }}
                                    className="flex-1"
                                >
                                    {t(Lang_TextType.TextType.B0876)}
                                </Button>
                            </div>
                        </div>

                        {/* FOG */}
                        <div
                            data-user-stat-card="fog"
                            className="flex flex-col justify-between gap-2 rounded-panel border border-border-default bg-surface-1 p-3"
                        >
                            <div>
                                <h3 className="text-xs font-semibold text-text-secondary">
                                    {t(Lang_TextType.TextType.B1329)}
                                </h3>
                                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                                    <span className="text-xs text-text-muted">{t(Lang_TextType.TextType.B0060)}</span>
                                    <span className="tw-tabular font-mono text-sm font-semibold text-accent-gold">
                                        {`${profileData?.fogScore ?? MultiRankedWars_Constants.Common.InitialScore} (${formatRankText(profileData?.fogRankIndex)})`}
                                    </span>
                                </div>
                                <div className="mt-1 flex items-baseline justify-between gap-2">
                                    <span className="text-xs text-text-muted">{t(Lang_TextType.TextType.B0252)}</span>
                                    <span className="tw-tabular font-mono text-sm font-semibold text-text-primary">
                                        {profileData?.fogGamesCount ?? 0}
                                    </span>
                                </div>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    leftIcon={<History className="size-3.5" aria-hidden="true" />}
                                    onClick={() => {
                                        void openPanelOrLegacy("UserWarHistoryPanel", {
                                            userId,
                                            historyType: AuxiliaryTypes_AuxiliaryTypes.UserWarHistoryType.RankFow,
                                        });
                                    }}
                                    className="flex-1"
                                >
                                    {t(Lang_TextType.TextType.B0201)}
                                </Button>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    leftIcon={<BarChart2 className="size-3.5" aria-hidden="true" />}
                                    onClick={() => {
                                        void openPanelOrLegacy("UserMpwStatisticsPanel", { userId });
                                    }}
                                    className="flex-1"
                                >
                                    {t(Lang_TextType.TextType.B0876)}
                                </Button>
                            </div>
                        </div>

                        {/* SPM / War Room */}
                        <div
                            data-user-stat-card="spm"
                            className="flex flex-col justify-between gap-2 rounded-panel border border-border-default bg-surface-1 p-3"
                        >
                            <div>
                                <h3 className="text-xs font-semibold text-text-secondary">
                                    {t(Lang_TextType.TextType.B0614)}
                                </h3>
                                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                                    <span className="text-xs text-text-muted">{t(Lang_TextType.TextType.B0819)}</span>
                                    <span className="tw-tabular font-mono text-sm font-semibold text-text-primary">
                                        {`${spmScoreText} (${spmRankValid ? formatRankText(profileData?.spmRankIndex) : t(Lang_TextType.TextType.B0435)})`}
                                    </span>
                                </div>
                            </div>
                            {isSelf && (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    leftIcon={<Trophy className="size-3.5 text-accent-gold" aria-hidden="true" />}
                                    onClick={() => {
                                        void openPanelOrLegacyUnsafe("SpmMyWarRoomRecordPanel", undefined);
                                    }}
                                    className="w-full"
                                >
                                    {t(Lang_TextType.TextType.B0906)}
                                </Button>
                            )}
                        </div>
                    </section>

                    {/* Account Details Grid */}
                    <section className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {[
                            { id: "registerTime", label: t(Lang_TextType.TextType.B0194), value: _formatTimestamp(info?.getRegisterTime()) },
                            { id: "lastLoginTime", label: t(Lang_TextType.TextType.B0195), value: _formatTimestamp(info?.getLastLoginTime()) },
                            { id: "lastActivity", label: t(Lang_TextType.TextType.B0917), value: _formatTimestamp(profileData?.onlineState?.lastActivityTimestamp) },
                            { id: "onlineTime", label: t(Lang_TextType.TextType.B0196), value: _formatDuration(info?.getOnlineTime()) },
                            { id: "loginCount", label: t(Lang_TextType.TextType.B0197), value: info != null ? String(info.getLoginCount()) : "--" },
                        ].map(item => (
                            <div
                                key={item.id}
                                data-user-detail={item.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2 px-3 py-2"
                            >
                                <span className="text-xs text-text-secondary">{item.label}</span>
                                <span className="tw-tabular font-mono text-xs font-semibold text-text-primary">
                                    {item.value}
                                </span>
                            </div>
                        ))}
                    </section>
                </div>
            )}
        </AdaptiveOverlay>
    );
}
