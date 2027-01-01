import { useEffect } from "react";
import {
    BarChart3,
    ChevronRight,
    Compass,
    DoorOpen,
    ExternalLink,
    Eye,
    Gamepad2,
    Map,
    Play,
    ShieldAlert,
    Swords,
    Trophy,
    UserRound,
} from "lucide-react";
import {
    AppSessions_AuthUserStore,
    Helpers_GameFlow,
    Helpers_ImageSource,
    Lang_TextType,
    Lobby_BadgeController,
    Lobby_BadgeStore,
    UiBridges_LegacyRuntime,
    UiBridges_PanelOverrideRegistry,
    Urls_Constants,
    WarTypes_Constants,
} from "../../../internal.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { Badge } from "../../primitives/Badge.tsx";
import { Button } from "../../primitives/Button.tsx";
import { SpriteIcon } from "../../primitives/SpriteIcon.tsx";
import { TacticalBackdrop } from "../../shell/TacticalBackdrop.tsx";
import { cn } from "../../utils/cn.ts";
import { LOGIN_SLICE_ID, openCompleteAccountModal } from "../login/loginSliceStore.ts";
import { confirmOpenExternalUrl, getLobbyBadgeCounts } from "./lobbyModes.ts";
import { openQuickJump } from "./lobbySliceStore.ts";

const QQ_GROUP_NUMBER = "368142455";

const _authStoreAdapter = {
    getSnapshot: () => AppSessions_AuthUserStore.getSnapshot(),
    subscribe: (listener: AppSessions_AuthUserStore.AuthUserListener) => (
        AppSessions_AuthUserStore.subscribe(listener)
    ),
};

const _badgeStoreAdapter = {
    getSnapshot: () => Lobby_BadgeStore.getSnapshot(),
    subscribe: (listener: Lobby_BadgeStore.LobbyBadgeListener) => (
        Lobby_BadgeStore.subscribe(listener)
    ),
};

function RedDot({ testId, className }: { readonly testId?: string; readonly className?: string }) {
    return (
        <span
            data-red-dot={testId}
            aria-hidden="true"
            className={cn("inline-block size-2.5 shrink-0 rounded-full bg-status-error ring-2 ring-surface-1", className)}
        />
    );
}

export function LobbyPage() {
    const userId = useExternalStoreSelector(_authStoreAdapter, s => s.auth.userId);
    const isSilentAccount = useExternalStoreSelector(_authStoreAdapter, s => s.auth.isSilentAccount);
    const nickname = useExternalStoreSelector(_authStoreAdapter, s => s.profile.nickname);
    const avatarId = useExternalStoreSelector(_authStoreAdapter, s => s.profile.avatarId);
    const showMedalId = useExternalStoreSelector(_authStoreAdapter, s => s.profile.showMedalIdArray[0] ?? null);
    const badge = useExternalStoreSelector(_badgeStoreAdapter, s => s);

    const { t, tf } = useLang();
    const { mode } = useViewportMode();
    const isShortLandscape = mode === "mobileLandscapeShort";

    useEffect(() => {
        void Lobby_BadgeController.ensureHydrated();
    }, []);

    const counts = getLobbyBadgeCounts(badge);
    const hasUrgentActions = counts.totalActionableCount > 0;

    const handleOpenProfile = (): void => {
        if (userId == null) {
            return;
        }
        void UiBridges_LegacyRuntime.openLegacyPanel("UserPanel", { userId });
    };

    const handleUpgradeAccount = (): void => {
        if (UiBridges_PanelOverrideRegistry.isSliceDisabled(LOGIN_SLICE_ID)) {
            void UiBridges_LegacyRuntime.openLegacyPanel("UserCompleteAccountPanel", undefined);
            return;
        }
        openCompleteAccountModal();
    };

    const handleOpenGameChart = (): void => {
        void UiBridges_LegacyRuntime.openLegacyPanel("CommonGameChartPanel", {});
    };

    const handleOpenMapEditor = (): void => {
        Helpers_GameFlow.gotoMyWarListPanel(WarTypes_Constants.WarTypeId.Me);
    };

    const modeCards = [
        {
            id: "multi",
            title: t(Lang_TextType.TextType.B0137),
            subtitle: [
                t(Lang_TextType.TextType.B1011),
                t(Lang_TextType.TextType.B0646),
                t(Lang_TextType.TextType.B1012),
                t(Lang_TextType.TextType.B1022),
            ].join(" · "),
            icon: <Swords className="size-5 text-focus-ring" aria-hidden="true" />,
            accentClass: "border-l-accent-primary hover:border-border-strong",
            isRed: badge.hasMultiPlayerRedWithoutRanked,
            onClick: () => Helpers_GameFlow.openLobbyMenu("Mcr"),
        },
        {
            id: "ranked",
            title: t(Lang_TextType.TextType.B0404),
            subtitle: [
                t(Lang_TextType.TextType.B0594),
                t(Lang_TextType.TextType.B0413),
                t(Lang_TextType.TextType.B1284),
            ].join(" · "),
            icon: <Trophy className="size-5 text-accent-gold" aria-hidden="true" />,
            accentClass: "border-l-accent-gold hover:border-accent-gold-border",
            isRed: badge.hasRankedModeRed,
            onClick: () => Helpers_GameFlow.openLobbyMenu("Mrr"),
        },
        {
            id: "single",
            title: t(Lang_TextType.TextType.B0138),
            subtitle: [
                t(Lang_TextType.TextType.B1135),
                t(Lang_TextType.TextType.RogueLike),
                t(Lang_TextType.TextType.B0614),
                t(Lang_TextType.TextType.B0603),
            ].join(" · "),
            icon: <Gamepad2 className="size-5 text-status-success" aria-hidden="true" />,
            accentClass: "border-l-status-success hover:border-border-strong",
            isRed: false,
            onClick: () => Helpers_GameFlow.openLobbyMenu("Spm"),
        },
    ] as const;

    return (
        <TacticalBackdrop variant="lobby">
            <div
                data-lobby-page="true"
                className={cn(
                    "mx-auto flex w-full max-w-6xl flex-col",
                    "pl-[calc(var(--tw-safe-left)+0.75rem)] pr-[calc(var(--tw-safe-right)+0.75rem)]",
                    "sm:pl-[calc(var(--tw-safe-left)+1.25rem)] sm:pr-[calc(var(--tw-safe-right)+1.25rem)]",
                    isShortLandscape
                        ? "gap-2.5 py-2.5 pb-[calc(var(--tw-safe-bottom)+0.75rem)]"
                        : "gap-4 py-4 sm:gap-5 sm:py-6 pb-[calc(var(--tw-safe-bottom)+1.25rem)]",
                )}
            >
                {/* Section 1: Account Summary + State-Aware Continue War Strip */}
                <section className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
                    <div
                        data-lobby-account-summary="true"
                        className={cn(
                            "tw-surface-card-alpha flex flex-col justify-between gap-2.5 rounded-panel border border-border-default",
                            isShortLandscape ? "p-2.5" : "p-3.5",
                        )}
                    >
                        <button
                            type="button"
                            onClick={handleOpenProfile}
                            className="group flex min-w-0 cursor-pointer items-center gap-3 rounded-control text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                        >
                            <div className="relative flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-panel border border-border-default bg-surface-2">
                                <SpriteIcon
                                    spriteKey={Helpers_ImageSource.getUserAvatar(avatarId ?? 1)}
                                    width={44}
                                    height={44}
                                    alt={nickname ?? ""}
                                />
                                {isSilentAccount && (
                                    <RedDot
                                        testId="account-silent"
                                        className="absolute right-0.5 top-0.5 size-2 ring-1"
                                    />
                                )}
                            </div>
                            <div className="min-w-0 flex-1">
                                <div className="flex min-w-0 items-center gap-1.5">
                                    {showMedalId != null && (
                                        <SpriteIcon
                                            spriteKey={Helpers_ImageSource.getMedal(showMedalId)}
                                            width={20}
                                            height={20}
                                            className="shrink-0"
                                        />
                                    )}
                                    <span className="truncate text-base font-semibold leading-tight text-text-primary group-hover:text-focus-ring">
                                        {nickname ?? "—"}
                                    </span>
                                    {isSilentAccount && (
                                        <Badge variant="warning" size="sm" className="shrink-0">
                                            {t(Lang_TextType.TextType.GuestAccountBadge)}
                                        </Badge>
                                    )}
                                </div>
                                <p className="tw-tabular mt-0.5 font-mono text-xs text-text-muted">
                                    {`ID: ${userId ?? "—"}`}
                                </p>
                            </div>
                            <ChevronRight className="size-4 shrink-0 text-text-muted transition-transform duration-[var(--tw-duration-fast)] group-hover:translate-x-0.5 group-hover:text-text-primary" aria-hidden="true" />
                        </button>

                        {isSilentAccount && (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-accent-gold-border bg-accent-gold-subtle px-2.5 py-1.5">
                                <span className="inline-flex min-w-0 flex-1 items-center gap-1.5 text-xs leading-snug text-text-primary">
                                    <ShieldAlert className="size-3.5 shrink-0 text-accent-gold" aria-hidden="true" />
                                    <span>{t(Lang_TextType.TextType.GuestAccountUpgradeHint)}</span>
                                </span>
                                <Button
                                    variant="gold"
                                    size="sm"
                                    leftIcon={<UserRound className="size-3.5" aria-hidden="true" />}
                                    onClick={handleUpgradeAccount}
                                    className="shrink-0"
                                >
                                    {t(Lang_TextType.TextType.B1486)}
                                </Button>
                            </div>
                        )}
                    </div>

                    {hasUrgentActions ? (
                        <div
                            data-lobby-continue-strip="urgent"
                            className={cn(
                                "flex flex-col justify-between gap-2.5 rounded-panel border border-accent-gold-border border-l-4 border-l-accent-gold bg-surface-1",
                                isShortLandscape ? "p-2.5" : "p-3.5",
                            )}
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-text-primary">
                                    <Play className="size-4 text-accent-gold" aria-hidden="true" />
                                    <span>{t(Lang_TextType.TextType.B0024)}</span>
                                </span>
                                <Badge variant="gold" numeric>
                                    {tf(Lang_TextType.TextType.FormatPendingTurnBadge, counts.totalActionableCount)}
                                </Badge>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                {counts.myTurnWarCount > 0 && (
                                    <Button
                                        variant="primary"
                                        size={isShortLandscape ? "sm" : "md"}
                                        leftIcon={<Swords className="size-4" aria-hidden="true" />}
                                        onClick={() => Helpers_GameFlow.openMpwMyWarList()}
                                        className="tw-tabular"
                                    >
                                        {tf(Lang_TextType.TextType.FormatYourTurnWars, counts.myTurnWarCount)}
                                    </Button>
                                )}
                                {counts.actionableRoomCount > 0 && (
                                    <Button
                                        variant={counts.myTurnWarCount > 0 ? "secondary" : "primary"}
                                        size={isShortLandscape ? "sm" : "md"}
                                        leftIcon={<DoorOpen className="size-4" aria-hidden="true" />}
                                        onClick={() => Helpers_GameFlow.openMpwMyRoomList()}
                                        className="tw-tabular"
                                    >
                                        {tf(Lang_TextType.TextType.FormatActionableRooms, counts.actionableRoomCount)}
                                    </Button>
                                )}
                                {counts.watchRequestCount > 0 && (
                                    <Button
                                        variant="secondary"
                                        size={isShortLandscape ? "sm" : "md"}
                                        leftIcon={<Eye className="size-4" aria-hidden="true" />}
                                        onClick={() => Helpers_GameFlow.openWatchWar("HandleRequest")}
                                        className="tw-tabular"
                                    >
                                        {tf(Lang_TextType.TextType.FormatWatchRequests, counts.watchRequestCount)}
                                    </Button>
                                )}
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => Helpers_GameFlow.openSpmWarList()}
                                >
                                    {t(Lang_TextType.TextType.ContinueSinglePlayer)}
                                </Button>
                            </div>
                        </div>
                    ) : (
                        <div
                            data-lobby-continue-strip="calm"
                            className={cn(
                                "tw-surface-card-alpha flex flex-col justify-center gap-2 rounded-panel border border-border-default",
                                isShortLandscape ? "p-2.5" : "p-3.5",
                            )}
                        >
                            <span className="text-xs font-medium text-text-muted">
                                {t(Lang_TextType.TextType.B0024)}
                            </span>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                <Button
                                    variant="secondary"
                                    size={isShortLandscape ? "sm" : "md"}
                                    leftIcon={<Swords className="size-4 text-focus-ring" aria-hidden="true" />}
                                    onClick={() => Helpers_GameFlow.openMpwMyWarList()}
                                    className="w-full justify-between"
                                    rightIcon={<ChevronRight className="size-4 text-text-muted" aria-hidden="true" />}
                                >
                                    {t(Lang_TextType.TextType.ContinueMultiPlayer)}
                                </Button>
                                <Button
                                    variant="secondary"
                                    size={isShortLandscape ? "sm" : "md"}
                                    leftIcon={<Gamepad2 className="size-4 text-status-success" aria-hidden="true" />}
                                    onClick={() => Helpers_GameFlow.openSpmWarList()}
                                    className="w-full justify-between"
                                    rightIcon={<ChevronRight className="size-4 text-text-muted" aria-hidden="true" />}
                                >
                                    {t(Lang_TextType.TextType.ContinueSinglePlayer)}
                                </Button>
                            </div>
                        </div>
                    )}
                </section>

                {/* Section 2: 3 Primary Tactical Mode Cards */}
                <section
                    aria-label={t(Lang_TextType.TextType.B1013)}
                    className="grid grid-cols-1 gap-3 sm:grid-cols-3"
                >
                    {modeCards.map(card => (
                        <button
                            key={card.id}
                            type="button"
                            data-lobby-mode-card={card.id}
                            onClick={card.onClick}
                            className={cn(
                                "tw-surface-card-alpha group relative flex cursor-pointer flex-col justify-between gap-2 rounded-panel border border-l-[3px] border-border-default text-left",
                                "transition-[border-color,background-color,transform] duration-[var(--tw-duration-fast)]",
                                "hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                card.accentClass,
                                isShortLandscape ? "min-h-[4.75rem] p-3" : "min-h-[6.5rem] p-4 sm:min-h-[7.5rem]",
                            )}
                        >
                            <div className="flex items-start justify-between gap-2">
                                <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-control border border-border-subtle bg-surface-2">
                                    {card.icon}
                                </span>
                                <div className="flex items-center gap-1.5">
                                    {card.isRed && <RedDot testId={`mode-${card.id}`} />}
                                    <ChevronRight
                                        className="size-4 text-text-muted transition-transform duration-[var(--tw-duration-fast)] group-hover:translate-x-0.5 group-hover:text-text-primary"
                                        aria-hidden="true"
                                    />
                                </div>
                            </div>
                            <div className="flex flex-col gap-1">
                                <h2 className="whitespace-normal break-words text-base font-semibold leading-snug text-text-primary">
                                    {card.title}
                                </h2>
                                <p className="text-xs leading-snug text-text-secondary">
                                    {card.subtitle}
                                </p>
                            </div>
                        </button>
                    ))}
                </section>

                {/* Section 3: Utility Shortcuts + Compact Community Strip */}
                <section className="flex flex-col gap-3">
                    <div
                        data-lobby-utility-grid="true"
                        className="grid grid-cols-1 auto-rows-fr gap-2 sm:grid-cols-3 sm:gap-3"
                    >
                        <Button
                            variant="secondary"
                            size={isShortLandscape ? "sm" : "md"}
                            leftIcon={<Map className="size-4 text-text-secondary" aria-hidden="true" />}
                            onClick={handleOpenMapEditor}
                            className="h-full w-full"
                        >
                            {t(Lang_TextType.TextType.B1377)}
                        </Button>
                        <Button
                            variant="secondary"
                            size={isShortLandscape ? "sm" : "md"}
                            leftIcon={<BarChart3 className="size-4 text-text-secondary" aria-hidden="true" />}
                            onClick={handleOpenGameChart}
                            className="h-full w-full"
                        >
                            {t(Lang_TextType.TextType.B0900)}
                        </Button>
                        <div className="relative flex h-full w-full">
                            <Button
                                variant="secondary"
                                size={isShortLandscape ? "sm" : "md"}
                                leftIcon={<Compass className="size-4 text-accent-gold" aria-hidden="true" />}
                                onClick={() => openQuickJump()}
                                className="h-full w-full"
                            >
                                {t(Lang_TextType.TextType.QuickNavigation)}
                            </Button>
                            {badge.hasStartButtonRed && (
                                <RedDot
                                    testId="quick-jump"
                                    className="pointer-events-none absolute right-2 top-2 size-2 ring-1"
                                />
                            )}
                        </div>
                    </div>

                    <footer
                        data-lobby-community="true"
                        className="tw-surface-card-alpha flex flex-col gap-2 rounded-panel border border-border-subtle px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                        <div className="min-w-0 text-xs leading-snug text-text-secondary">
                            <span className="font-medium text-text-primary">{t(Lang_TextType.TextType.A0195)}</span>
                            <span className="mx-2 text-border-strong">·</span>
                            <span className="text-text-muted">{t(Lang_TextType.TextType.A0833)}</span>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs">
                            <span className="tw-tabular rounded-control border border-border-subtle bg-surface-2 px-2 py-1 font-mono text-text-secondary">
                                {`${t(Lang_TextType.TextType.B0537)}: ${QQ_GROUP_NUMBER}`}
                            </span>
                            <Button
                                variant="ghost"
                                size="sm"
                                rightIcon={<ExternalLink className="size-3" aria-hidden="true" />}
                                onClick={() => confirmOpenExternalUrl("Discord", Urls_Constants.Constants.DiscordUrl)}
                            >
                                {t(Lang_TextType.TextType.B0538)}
                            </Button>
                            <Button
                                variant="ghost"
                                size="sm"
                                rightIcon={<ExternalLink className="size-3" aria-hidden="true" />}
                                onClick={() => confirmOpenExternalUrl("GitHub", Urls_Constants.Constants.GithubUrl)}
                            >
                                {t(Lang_TextType.TextType.B0539)}
                            </Button>
                        </div>
                    </footer>
                </section>
            </div>
        </TacticalBackdrop>
    );
}
