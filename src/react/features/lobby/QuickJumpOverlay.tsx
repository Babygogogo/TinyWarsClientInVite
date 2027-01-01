import type { ReactNode } from "react";
import {
    Ban,
    BarChart3,
    ChevronRight,
    ClipboardList,
    Clock,
    Compass,
    DoorOpen,
    Eye,
    Film,
    Flame,
    Gamepad2,
    Hash,
    Info,
    Map,
    MessageSquare,
    Play,
    PlusCircle,
    Settings,
    Shield,
    Swords,
    Trophy,
    UserMinus,
    UserPlus,
    UserRound,
    Users,
} from "lucide-react";
import {
    AppSessions_AuthUserStore,
    AutoTourneys_Constants,
    AutoTourneys_Mains_Provider,
    AuxiliaryTypes_ChatToTarget,
    Helpers_GameFlow,
    Lang_TextType,
    Lobby_BadgeStore,
    UiBridges_AppUiBridge,
    UiBridges_LegacyRuntime,
    WarTypes_Constants,
} from "../../../internal.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { cn } from "../../utils/cn.ts";

interface QuickJumpItem {
    readonly id: string;
    readonly label: string;
    readonly icon?: ReactNode;
    readonly isRed?: boolean;
    readonly onClick: () => void | Promise<void>;
}

const _badgeStoreAdapter = {
    getSnapshot: () => Lobby_BadgeStore.getSnapshot(),
    subscribe: (listener: Lobby_BadgeStore.LobbyBadgeListener) => (
        Lobby_BadgeStore.subscribe(listener)
    ),
};

const _authStoreAdapter = {
    getSnapshot: () => AppSessions_AuthUserStore.getSnapshot(),
    subscribe: (listener: AppSessions_AuthUserStore.AuthUserListener) => (
        AppSessions_AuthUserStore.subscribe(listener)
    ),
};

export interface QuickJumpOverlayProps {
    readonly open: boolean;
    readonly onClose: () => void;
}

function QuickJumpGroup({
    title,
    isRed,
    items,
    onRun,
}: {
    readonly title: string;
    readonly isRed?: boolean;
    readonly items: readonly QuickJumpItem[];
    readonly onRun: (fn: () => void | Promise<void>) => void;
}) {
    return (
        <section className="flex flex-col gap-1.5">
            <h3 className="inline-flex items-center gap-1.5 px-1 text-xs font-semibold uppercase tracking-wide text-text-muted">
                <span>{title}</span>
                {isRed && (
                    <span aria-hidden="true" className="size-2 rounded-full bg-status-error" />
                )}
            </h3>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {items.map(item => (
                    <button
                        key={item.id}
                        type="button"
                        data-quick-jump-item={item.id}
                        onClick={() => onRun(item.onClick)}
                        className={cn(
                            "flex min-h-[var(--tw-control-height-md)] cursor-pointer items-center justify-between gap-2 rounded-control border border-border-subtle bg-surface-2 px-2.5 py-1.5 text-left text-[13px] font-medium text-text-primary",
                            "transition-colors duration-[var(--tw-duration-fast)] hover:border-border-strong hover:bg-surface-3",
                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                        )}
                    >
                        <span className="inline-flex min-w-0 items-center gap-2">
                            {item.icon != null && (
                                <span className="inline-flex shrink-0 text-text-secondary">{item.icon}</span>
                            )}
                            <span className="whitespace-normal break-words leading-snug">{item.label}</span>
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1">
                            {item.isRed && (
                                <span aria-hidden="true" className="size-2 rounded-full bg-status-error" />
                            )}
                            <ChevronRight className="size-3.5 text-text-muted" aria-hidden="true" />
                        </span>
                    </button>
                ))}
            </div>
        </section>
    );
}

export function QuickJumpOverlay({ open, onClose }: QuickJumpOverlayProps) {
    const badge = useExternalStoreSelector(_badgeStoreAdapter, s => s);
    const userId = useExternalStoreSelector(_authStoreAdapter, s => s.auth.userId);
    const isSilentAccount = useExternalStoreSelector(_authStoreAdapter, s => s.auth.isSilentAccount);
    const { t } = useLang();

    const handleRun = (fn: () => void | Promise<void>): void => {
        onClose();
        void fn();
    };

    const singlePlayerItems: QuickJumpItem[] = [
        {
            id: "sp-campaign",
            label: t(Lang_TextType.TextType.B1135),
            icon: <Compass className="size-4" aria-hidden="true" />,
            onClick: () => Helpers_GameFlow.gotoCampaignCreateCampaigns(),
        },
        {
            id: "sp-roguelike",
            label: t(Lang_TextType.TextType.RogueLike),
            icon: <Flame className="size-4" aria-hidden="true" />,
            onClick: () => Helpers_GameFlow.gotoRlwCampaignListPanel(),
        },
        {
            id: "sp-war-room",
            label: t(Lang_TextType.TextType.B0614),
            icon: <Shield className="size-4" aria-hidden="true" />,
            onClick: () => Helpers_GameFlow.gotoCreateMapList("Srr"),
        },
        {
            id: "sp-sandbox",
            label: t(Lang_TextType.TextType.B1262),
            icon: <Gamepad2 className="size-4" aria-hidden="true" />,
            onClick: () => Helpers_GameFlow.gotoCreateMapList("Scr"),
        },
        {
            id: "sp-continue",
            label: t(Lang_TextType.TextType.B0024),
            icon: <Play className="size-4" aria-hidden="true" />,
            onClick: () => Helpers_GameFlow.gotoSpmWarList(),
        },
    ];

    const multiCoreItems: QuickJumpItem[] = [
        {
            id: "mp-my-games",
            label: t(Lang_TextType.TextType.B1283),
            icon: <Swords className="size-4" aria-hidden="true" />,
            isRed: badge.hasAnyMyTurnWar,
            onClick: () => Helpers_GameFlow.gotoMpwMyWarList(),
        },
        {
            id: "mp-my-rooms",
            label: t(Lang_TextType.TextType.B0410),
            icon: <DoorOpen className="size-4" aria-hidden="true" />,
            isRed: badge.hasAnyActionableRoom,
            onClick: () => Helpers_GameFlow.gotoMpwMyRoomList(),
        },
        {
            id: "mp-join-room",
            label: t(Lang_TextType.TextType.B0580),
            icon: <Users className="size-4" aria-hidden="true" />,
            onClick: () => Helpers_GameFlow.gotoMpwJoinRoomList("Mcr"),
        },
        {
            id: "mp-create-mcr",
            label: t(Lang_TextType.TextType.B1011),
            icon: <PlusCircle className="size-4" aria-hidden="true" />,
            onClick: () => Helpers_GameFlow.gotoCreateMapList("Mcr"),
        },
        {
            id: "mp-create-ccr",
            label: t(Lang_TextType.TextType.B0646),
            icon: <PlusCircle className="size-4" aria-hidden="true" />,
            onClick: () => Helpers_GameFlow.gotoCreateMapList("Ccr"),
        },
        {
            id: "mp-replay",
            label: t(Lang_TextType.TextType.B0710),
            icon: <Film className="size-4" aria-hidden="true" />,
            onClick: () => Helpers_GameFlow.gotoRwReplayListPanel(),
        },
    ];

    const rankedItems: QuickJumpItem[] = [
        {
            id: "mrr-count",
            label: t(Lang_TextType.TextType.B0413),
            icon: <Hash className="size-4" aria-hidden="true" />,
            onClick: () => {
                void UiBridges_LegacyRuntime.openLegacyPanelUnsafe("MrrSetMaxConcurrentCountPanel", undefined);
            },
        },
        {
            id: "mrr-timer",
            label: t(Lang_TextType.TextType.B1284),
            icon: <Clock className="size-4" aria-hidden="true" />,
            onClick: () => {
                void UiBridges_LegacyRuntime.openLegacyPanelUnsafe("MrrSetTimerPanel", undefined);
            },
        },
        {
            id: "mrr-ban",
            label: t(Lang_TextType.TextType.B0084),
            icon: <Ban className="size-4" aria-hidden="true" />,
            onClick: () => {
                void UiBridges_LegacyRuntime.openLegacyPanelUnsafe("MrrBanMapPanel", undefined);
            },
        },
        {
            id: "mrr-preview",
            label: t(Lang_TextType.TextType.B0594),
            icon: <Map className="size-4" aria-hidden="true" />,
            onClick: () => Helpers_GameFlow.gotoPreviewMapList({ mode: "Mrr", hasFog: false }),
        },
    ];

    const matchItems: QuickJumpItem[] = [
        {
            id: "mmr-count",
            label: t(Lang_TextType.TextType.B0413),
            icon: <Hash className="size-4" aria-hidden="true" />,
            onClick: () => {
                void UiBridges_LegacyRuntime.openLegacyPanelUnsafe("MmrSetMaxConcurrentCountPanel", undefined);
            },
        },
        {
            id: "mmr-timer",
            label: t(Lang_TextType.TextType.B1284),
            icon: <Clock className="size-4" aria-hidden="true" />,
            onClick: () => {
                void UiBridges_LegacyRuntime.openLegacyPanelUnsafe("MmrSetTimerPanel", undefined);
            },
        },
        {
            id: "mmr-ban",
            label: t(Lang_TextType.TextType.B0084),
            icon: <Ban className="size-4" aria-hidden="true" />,
            onClick: () => {
                void UiBridges_LegacyRuntime.openLegacyPanelUnsafe("MmrBanMapPanel", undefined);
            },
        },
        {
            id: "mmr-preview",
            label: t(Lang_TextType.TextType.B0594),
            icon: <Map className="size-4" aria-hidden="true" />,
            onClick: () => Helpers_GameFlow.gotoPreviewMapList({ mode: "Mmr", hasFog: false }),
        },
    ];

    const tourneyItems: QuickJumpItem[] = [
        {
            id: "atr-register",
            label: t(Lang_TextType.TextType.B1025),
            icon: <ClipboardList className="size-4" aria-hidden="true" />,
            isRed: badge.hasAutoTourneyRegistrationRed,
            onClick: async () => {
                const phaseArray = await AutoTourneys_Mains_Provider.getSinglePhaseInfoArrayForPhase(
                    AutoTourneys_Constants.PhaseId.Registration,
                );
                const tourneyIdArray = (phaseArray ?? []).map(v => v.getTourneyId());
                if (tourneyIdArray.length <= 0) {
                    UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0403);
                    return;
                }
                for (const tourneyId of tourneyIdArray) {
                    AutoTourneys_Mains_Provider.setIsNotifiedForRegistration(tourneyId, true);
                }
                void UiBridges_LegacyRuntime.openLegacyPanelUnsafe("AtRegisterPanel", undefined);
            },
        },
        {
            id: "atr-info",
            label: t(Lang_TextType.TextType.B0423),
            icon: <Info className="size-4" aria-hidden="true" />,
            onClick: async () => {
                if ((await AutoTourneys_Mains_Provider.getLastTourneyId()) == null) {
                    UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.B0278);
                    return;
                }
                void UiBridges_LegacyRuntime.openLegacyPanelUnsafe("AtTourneyInfoPanel", undefined);
            },
        },
        {
            id: "atr-preview",
            label: t(Lang_TextType.TextType.B0594),
            icon: <Map className="size-4" aria-hidden="true" />,
            onClick: async () => {
                const tourneyIdArray = (await AutoTourneys_Mains_Provider.getAtPhaseInfo())?.infoArray.map(v => v.getTourneyId()) ?? [];
                if (tourneyIdArray.length <= 0) {
                    UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.B0278);
                    return;
                }
                Helpers_GameFlow.gotoPreviewMapList({
                    mode: "Atr",
                    tourneyId: Math.max(...tourneyIdArray),
                });
            },
        },
    ];

    const watchItems: QuickJumpItem[] = [
        {
            id: "ww-make",
            label: t(Lang_TextType.TextType.B0207),
            icon: <UserPlus className="size-4" aria-hidden="true" />,
            onClick: () => Helpers_GameFlow.gotoWatchWar("MakeRequest"),
        },
        {
            id: "ww-handle",
            label: t(Lang_TextType.TextType.B0208),
            icon: <ClipboardList className="size-4" aria-hidden="true" />,
            isRed: badge.hasWatchRequest,
            onClick: () => Helpers_GameFlow.gotoWatchWar("HandleRequest"),
        },
        {
            id: "ww-delete",
            label: t(Lang_TextType.TextType.B0219),
            icon: <UserMinus className="size-4" aria-hidden="true" />,
            onClick: () => Helpers_GameFlow.gotoWatchWar("DeleteWatcher"),
        },
        {
            id: "ww-ongoing",
            label: t(Lang_TextType.TextType.B0222),
            icon: <Eye className="size-4" aria-hidden="true" />,
            onClick: () => Helpers_GameFlow.gotoWatchWar("Ongoing"),
        },
    ];

    const utilityItems: QuickJumpItem[] = [
        {
            id: "util-map-editor",
            label: t(Lang_TextType.TextType.B0271),
            icon: <Map className="size-4" aria-hidden="true" />,
            onClick: () => Helpers_GameFlow.gotoMyWarListPanel(WarTypes_Constants.WarTypeId.Me),
        },
        {
            id: "util-chat",
            label: t(Lang_TextType.TextType.B0383),
            icon: <MessageSquare className="size-4" aria-hidden="true" />,
            isRed: badge.hasUnreadChat,
            onClick: () => {
                void UiBridges_LegacyRuntime.openLegacyPanel("ChatPanel", {
                    toTarget: new AuxiliaryTypes_ChatToTarget.ChatToTarget({}),
                });
            },
        },
        {
            id: "util-profile",
            label: t(Lang_TextType.TextType.B0169),
            icon: <UserRound className="size-4" aria-hidden="true" />,
            isRed: isSilentAccount,
            onClick: () => {
                if (userId != null) {
                    void UiBridges_LegacyRuntime.openLegacyPanel("UserPanel", { userId });
                }
            },
        },
        {
            id: "util-game-chart",
            label: t(Lang_TextType.TextType.B0900),
            icon: <BarChart3 className="size-4" aria-hidden="true" />,
            onClick: () => {
                void UiBridges_LegacyRuntime.openLegacyPanel("CommonGameChartPanel", {});
            },
        },
        {
            id: "util-settings",
            label: t(Lang_TextType.TextType.B0604),
            icon: <Settings className="size-4" aria-hidden="true" />,
            isRed: badge.hasGameSettingsRed,
            onClick: () => {
                void UiBridges_LegacyRuntime.openLegacyPanel("UserSettingsPanel", undefined);
            },
        },
    ];

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            desktopVariant="drawer"
            mobileVariant="sheet"
            panelId="LobbyStartPanel"
            scope="route"
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            title={(
                <span className="inline-flex items-center gap-2">
                    <Trophy className="size-4 text-accent-gold" aria-hidden="true" />
                    <span>{t(Lang_TextType.TextType.QuickNavigation)}</span>
                </span>
            )}
        >
            <div className="flex flex-col gap-4">
                <QuickJumpGroup
                    title={t(Lang_TextType.TextType.B0137)}
                    isRed={badge.hasMultiPlayerRedWithRanked}
                    items={multiCoreItems}
                    onRun={handleRun}
                />
                <QuickJumpGroup
                    title={t(Lang_TextType.TextType.B0404)}
                    isRed={badge.hasRankedModeRed}
                    items={rankedItems}
                    onRun={handleRun}
                />
                <QuickJumpGroup
                    title={t(Lang_TextType.TextType.B1012)}
                    isRed={badge.hasMultiMatchModeRed}
                    items={matchItems}
                    onRun={handleRun}
                />
                <QuickJumpGroup
                    title={t(Lang_TextType.TextType.B1022)}
                    isRed={badge.hasAutoTourneyModeRed}
                    items={tourneyItems}
                    onRun={handleRun}
                />
                <QuickJumpGroup
                    title={t(Lang_TextType.TextType.B0872)}
                    isRed={badge.hasWatchRequest}
                    items={watchItems}
                    onRun={handleRun}
                />
                <QuickJumpGroup
                    title={t(Lang_TextType.TextType.B0138)}
                    items={singlePlayerItems}
                    onRun={handleRun}
                />
                <QuickJumpGroup
                    title={t(Lang_TextType.TextType.B0604)}
                    isRed={badge.hasGameSettingsRed || badge.hasUnreadChat || isSilentAccount}
                    items={utilityItems}
                    onRun={handleRun}
                />
            </div>
        </AdaptiveOverlay>
    );
}
