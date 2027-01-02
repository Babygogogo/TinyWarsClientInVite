import { useEffect, useState } from "react";
import {
    BarChart3,
    ChevronRight,
    Compass,
    DoorOpen,
    ExternalLink,
    Eye,
    Gamepad2,
    Info,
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
import { openPanelOrLegacy } from "../../bridge/ReactPanelRegistry.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { Badge } from "../../primitives/Badge.tsx";
import { Button } from "../../primitives/Button.tsx";
import { Popover } from "../../primitives/Popover.tsx";
import { SpriteIcon } from "../../primitives/SpriteIcon.tsx";
import { TacticalBackdrop } from "../../shell/TacticalBackdrop.tsx";
import { cn } from "../../utils/cn.ts";
import { LOGIN_SLICE_ID, openCompleteAccountModal } from "../login/loginSliceStore.ts";
import {
    LOBBY_CARD_ACCENT_CLASSES,
    confirmOpenExternalUrl,
    getLobbyBadgeCounts,
    type LobbyCardAccent,
} from "./lobbyModes.ts";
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
    const isPortraitMobile = mode === "mobilePortrait";
    const isMobile = isPortraitMobile || isShortLandscape;
    const [communityOpen, setCommunityOpen] = useState(false);

    useEffect(() => {
        void Lobby_BadgeController.ensureHydrated();
    }, []);

    useEffect(() => {
        if (!isMobile) {
            setCommunityOpen(false);
        }
    }, [isMobile]);

    const counts = getLobbyBadgeCounts(badge);
    const hasUrgentActions = counts.totalActionableCount > 0;

    const handleOpenProfile = (): void => {
        if (userId == null) {
            return;
        }
        void openPanelOrLegacy("UserPanel", { userId });
    };

    const handleUpgradeAccount = (): void => {
        if (UiBridges_PanelOverrideRegistry.isSliceDisabled(LOGIN_SLICE_ID)) {
            void UiBridges_LegacyRuntime.openLegacyPanel("UserCompleteAccountPanel", undefined);
            return;
        }
        openCompleteAccountModal();
    };

    const handleOpenGameChart = (): void => {
        void openPanelOrLegacy("CommonGameChartPanel", {});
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
            accent: "primary" as LobbyCardAccent,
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
            accent: "gold" as LobbyCardAccent,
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
            accent: "success" as LobbyCardAccent,
            isRed: false,
            onClick: () => Helpers_GameFlow.openLobbyMenu("Spm"),
        },
    ] as const;

    const avatarSize = isShortLandscape ? 36 : (isPortraitMobile ? 40 : 44);

    const communityPopover = (
        <Popover
            open={communityOpen}
            onOpenChange={setCommunityOpen}
            side="bottom"
            align="end"
            blocking
            panelId="LobbyCommunityPopover"
            title={t(Lang_TextType.TextType.LobbyCommunityLinks)}
            trigger={(
                <Button
                    data-lobby-community-trigger="true"
                    variant="ghost"
                    size="icon"
                    aria-label={t(Lang_TextType.TextType.LobbyCommunityLinks)}
                    title={t(Lang_TextType.TextType.LobbyCommunityLinks)}
                    className="shrink-0"
                >
                    <Info className="size-4" aria-hidden="true" />
                </Button>
            )}
        >
            <div className="flex flex-col gap-2">
                <span className="tw-tabular w-fit rounded-control border border-border-subtle bg-surface-2 px-2 py-1 font-mono text-xs text-text-secondary">
                    {`${t(Lang_TextType.TextType.B0537)}: ${QQ_GROUP_NUMBER}`}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                        variant="secondary"
                        size="sm"
                        rightIcon={<ExternalLink className="size-3" aria-hidden="true" />}
                        onClick={() => {
                            setCommunityOpen(false);
                            confirmOpenExternalUrl("Discord", Urls_Constants.Constants.DiscordUrl);
                        }}
                    >
                        {t(Lang_TextType.TextType.B0538)}
                    </Button>
                    <Button
                        variant="secondary"
                        size="sm"
                        rightIcon={<ExternalLink className="size-3" aria-hidden="true" />}
                        onClick={() => {
                            setCommunityOpen(false);
                            confirmOpenExternalUrl("GitHub", Urls_Constants.Constants.GithubUrl);
                        }}
                    >
                        {t(Lang_TextType.TextType.B0539)}
                    </Button>
                </div>
            </div>
        </Popover>
    );

    return (
        <TacticalBackdrop variant="lobby">
            <div
                data-lobby-page="true"
                data-tw-modal-compact={isMobile ? "true" : undefined}
                className={cn(
                    "mx-auto flex h-full min-h-0 w-full max-w-6xl flex-col overflow-hidden",
                    "pl-[calc(var(--tw-safe-left)+0.75rem)] pr-[calc(var(--tw-safe-right)+0.75rem)]",
                    "sm:pl-[calc(var(--tw-safe-left)+1.25rem)] sm:pr-[calc(var(--tw-safe-right)+1.25rem)]",
                    isShortLandscape
                        ? "gap-2 pt-2 pb-[calc(var(--tw-safe-bottom)+0.5rem)]"
                        : isPortraitMobile
                            ? "gap-2.5 pt-2.5 pb-[calc(var(--tw-safe-bottom)+0.625rem)]"
                            : "gap-4 pt-4 sm:gap-5 sm:pt-5 pb-[calc(var(--tw-safe-bottom)+1rem)]",
                )}
            >
                {/* Section 1: Unified Command Banner + Conditional Full-Width Urgent Strip */}
                <section
                    data-lobby-top-section="true"
                    className={cn(
                        "flex shrink-0 flex-col",
                        isShortLandscape ? "gap-1.5" : "gap-2 sm:gap-2.5",
                    )}
                >
                    <div
                        data-lobby-command-bar="true"
                        className="tw-surface-card-alpha overflow-hidden rounded-panel border border-border-default"
                    >
                        <div
                            className={cn(
                                "flex flex-col md:flex-row md:items-center md:justify-between",
                                isShortLandscape
                                    ? "gap-2 px-2.5 py-2"
                                    : isPortraitMobile
                                        ? "gap-2 p-2.5"
                                        : "gap-2.5 px-3.5 py-2.5 sm:px-4 sm:py-3 md:gap-4",
                            )}
                        >
                            <div
                                data-lobby-account-summary="true"
                                className="flex min-w-0 items-center gap-2 md:flex-1"
                            >
                                <button
                                    type="button"
                                    onClick={handleOpenProfile}
                                    className={cn(
                                        "group flex min-w-0 cursor-pointer items-center gap-2.5 rounded-control text-left transition-colors duration-[var(--tw-duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring sm:gap-3",
                                        isPortraitMobile
                                            ? "flex-1"
                                            : "-mx-1.5 -my-1 max-w-full px-1.5 py-1 hover:bg-surface-2/60",
                                    )}
                                >
                                    <div
                                        className={cn(
                                            "relative shrink-0",
                                            isShortLandscape ? "size-9" : (isPortraitMobile ? "size-10" : "size-11"),
                                        )}
                                    >
                                        <div
                                            data-lobby-avatar-frame="true"
                                            className="flex size-full items-center justify-center overflow-hidden rounded-full border border-border-default bg-surface-2 transition-colors duration-[var(--tw-duration-fast)] group-hover:border-border-strong"
                                        >
                                            <SpriteIcon
                                                spriteKey={Helpers_ImageSource.getUserAvatar(avatarId ?? 1)}
                                                width={avatarSize - 2}
                                                height={avatarSize - 2}
                                                alt={nickname ?? ""}
                                                className="rounded-full border-0"
                                            />
                                        </div>
                                        {isSilentAccount && (
                                            <RedDot
                                                testId="account-silent"
                                                className="absolute right-0.5 top-0.5 size-2 ring-1"
                                            />
                                        )}
                                    </div>
                                    <div className={cn("min-w-0", isPortraitMobile && "flex-1")}>
                                        <div className="flex min-w-0 items-center gap-1.5">
                                            {showMedalId != null && (
                                                <SpriteIcon
                                                    spriteKey={Helpers_ImageSource.getMedal(showMedalId)}
                                                    width={20}
                                                    height={20}
                                                    className="shrink-0"
                                                />
                                            )}
                                            <span className="truncate text-sm font-semibold leading-tight text-text-primary group-hover:text-focus-ring sm:text-base">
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
                                {isPortraitMobile && communityPopover}
                            </div>

                            {!hasUrgentActions ? (
                                <div
                                    data-lobby-continue-strip="calm"
                                    role="group"
                                    aria-label={t(Lang_TextType.TextType.B0024)}
                                    className={cn(
                                        isPortraitMobile
                                            ? "flex flex-col items-stretch gap-1.5 border-t border-border-subtle pt-2"
                                            : "flex shrink-0 items-center gap-1.5 border-t border-border-subtle pt-2 md:border-l md:border-t-0 md:pl-3 md:pt-0 lg:gap-2 lg:pl-4",
                                    )}
                                >
                                    <div
                                        className={cn(
                                            "grid flex-1 gap-1.5 md:flex md:flex-initial md:items-center",
                                            isPortraitMobile ? "grid-cols-1" : "grid-cols-2 lg:gap-2",
                                        )}
                                    >
                                        <Button
                                            variant="secondary"
                                            size={isShortLandscape ? "sm" : "md"}
                                            leftIcon={<Swords className="size-4 text-focus-ring" aria-hidden="true" />}
                                            onClick={() => Helpers_GameFlow.openMpwMyWarList()}
                                            className={isPortraitMobile ? "w-full justify-between" : "w-full md:w-auto"}
                                            rightIcon={isPortraitMobile ? <ChevronRight className="size-4 text-text-muted" aria-hidden="true" /> : undefined}
                                        >
                                            {t(Lang_TextType.TextType.ContinueMultiPlayer)}
                                        </Button>
                                        <Button
                                            variant="secondary"
                                            size={isShortLandscape ? "sm" : "md"}
                                            leftIcon={<Gamepad2 className="size-4 text-status-success" aria-hidden="true" />}
                                            onClick={() => Helpers_GameFlow.openSpmWarList()}
                                            className={isPortraitMobile ? "w-full justify-between" : "w-full md:w-auto"}
                                            rightIcon={isPortraitMobile ? <ChevronRight className="size-4 text-text-muted" aria-hidden="true" /> : undefined}
                                        >
                                            {t(Lang_TextType.TextType.ContinueSinglePlayer)}
                                        </Button>
                                    </div>
                                    {isShortLandscape && communityPopover}
                                </div>
                            ) : (
                                !isPortraitMobile && (
                                    <div className="flex shrink-0 items-center justify-end gap-1.5 border-t border-border-subtle pt-2 md:border-l md:border-t-0 md:pl-3 md:pt-0 lg:pl-4">
                                        <Button
                                            variant="secondary"
                                            size={isShortLandscape ? "sm" : "md"}
                                            leftIcon={<Gamepad2 className="size-4 text-status-success" aria-hidden="true" />}
                                            onClick={() => Helpers_GameFlow.openSpmWarList()}
                                        >
                                            {t(Lang_TextType.TextType.ContinueSinglePlayer)}
                                        </Button>
                                        {isShortLandscape && communityPopover}
                                    </div>
                                )
                            )}
                        </div>

                        {isSilentAccount && (
                            <div
                                data-lobby-guest-strip="true"
                                className={cn(
                                    "flex flex-wrap items-center justify-between gap-2 border-t border-accent-gold-border bg-accent-gold-subtle",
                                    isShortLandscape
                                        ? "px-2.5 py-1"
                                        : isPortraitMobile
                                            ? "px-2.5 py-1.5"
                                            : "px-3.5 py-1.5 sm:px-4",
                                )}
                            >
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

                    {hasUrgentActions && (
                        <div
                            data-lobby-continue-strip="urgent"
                            className={cn(
                                "flex flex-col rounded-panel border border-accent-gold-border border-l-4 border-l-accent-gold bg-surface-1 md:flex-row md:items-center md:justify-between",
                                isShortLandscape
                                    ? "gap-1.5 px-2.5 py-1.5"
                                    : isPortraitMobile
                                        ? "gap-1.5 p-2.5"
                                        : "gap-2.5 px-3.5 py-2.5 sm:px-4",
                            )}
                        >
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-text-primary">
                                    <Play className="size-4 text-accent-gold" aria-hidden="true" />
                                    <span>{t(Lang_TextType.TextType.B0024)}</span>
                                </span>
                                <Badge variant="gold" numeric>
                                    {tf(Lang_TextType.TextType.FormatPendingTurnBadge, counts.totalActionableCount)}
                                </Badge>
                            </div>

                            <div className={cn("flex flex-wrap items-center md:justify-end", isMobile ? "gap-1.5" : "gap-2")}>
                                {counts.myTurnWarCount > 0 && (
                                    <Button
                                        variant="primary"
                                        size={isMobile ? "sm" : "md"}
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
                                        size={isMobile ? "sm" : "md"}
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
                                        size={isMobile ? "sm" : "md"}
                                        leftIcon={<Eye className="size-4" aria-hidden="true" />}
                                        onClick={() => Helpers_GameFlow.openWatchWar("HandleRequest")}
                                        className="tw-tabular"
                                    >
                                        {tf(Lang_TextType.TextType.FormatWatchRequests, counts.watchRequestCount)}
                                    </Button>
                                )}
                                {isPortraitMobile && (
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => Helpers_GameFlow.openSpmWarList()}
                                    >
                                        {t(Lang_TextType.TextType.ContinueSinglePlayer)}
                                    </Button>
                                )}
                            </div>
                        </div>
                    )}
                </section>

                {/* Section 2: 3 Primary Tactical Mode Cards */}
                <section
                    aria-label={t(Lang_TextType.TextType.B1013)}
                    className={cn(
                        "grid",
                        isMobile
                            ? "min-h-0 flex-1 grid-cols-1 grid-rows-3 gap-2 sm:grid-cols-3 sm:grid-rows-1"
                            : "shrink-0 grid-cols-1 gap-3 sm:grid-cols-3",
                    )}
                >
                    {modeCards.map(card => (
                        <button
                            key={card.id}
                            type="button"
                            data-lobby-mode-card={card.id}
                            onClick={card.onClick}
                            className={cn(
                                "tw-surface-card-alpha group relative flex min-h-0 min-w-0 cursor-pointer rounded-panel border border-border-default text-left",
                                "transition-[border-color,background-color,transform] duration-[var(--tw-duration-fast)]",
                                "hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                LOBBY_CARD_ACCENT_CLASSES[card.accent],
                                isPortraitMobile
                                    ? "flex-row items-center justify-between gap-3 px-3 py-2"
                                    : isShortLandscape
                                        ? "flex-col justify-between gap-1.5 p-2.5"
                                        : "min-h-[7.5rem] flex-col justify-between gap-2 p-4",
                            )}
                        >
                            {isPortraitMobile ? (
                                <>
                                    <div className="flex min-w-0 flex-1 items-center gap-3">
                                        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-control border border-border-subtle bg-surface-2">
                                            {card.icon}
                                        </span>
                                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                                            <h2 className="whitespace-normal break-words text-sm font-semibold leading-snug text-text-primary">
                                                {card.title}
                                            </h2>
                                            <p
                                                data-lobby-mode-subtitle="true"
                                                className="line-clamp-2 text-xs leading-snug text-text-secondary"
                                            >
                                                {card.subtitle}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-1.5">
                                        {card.isRed && <RedDot testId={`mode-${card.id}`} />}
                                        <ChevronRight
                                            className="size-4 text-text-muted transition-transform duration-[var(--tw-duration-fast)] group-hover:translate-x-0.5 group-hover:text-text-primary"
                                            aria-hidden="true"
                                        />
                                    </div>
                                </>
                            ) : (
                                <>
                                    <div className="flex items-start justify-between gap-2">
                                        <span
                                            className={cn(
                                                "inline-flex shrink-0 items-center justify-center rounded-control border border-border-subtle bg-surface-2",
                                                isShortLandscape ? "size-8" : "size-9",
                                            )}
                                        >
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
                                    <div className={cn("flex min-w-0 flex-col", isShortLandscape ? "gap-0.5" : "gap-1")}>
                                        <h2
                                            className={cn(
                                                "whitespace-normal break-words font-semibold leading-snug text-text-primary",
                                                isShortLandscape ? "text-sm" : "text-base",
                                            )}
                                        >
                                            {card.title}
                                        </h2>
                                        <p
                                            data-lobby-mode-subtitle="true"
                                            className={cn(
                                                "text-xs leading-snug text-text-secondary",
                                                isShortLandscape && "line-clamp-2",
                                            )}
                                        >
                                            {card.subtitle}
                                        </p>
                                    </div>
                                </>
                            )}
                        </button>
                    ))}
                </section>

                {/* Section 3: Utility Shortcuts + Desktop-only Community Strip */}
                <section className={cn("flex shrink-0 flex-col gap-3", !isMobile && "flex-1")}>
                    <div
                        data-lobby-utility-grid="true"
                        className="grid grid-cols-1 auto-rows-fr gap-1.5 sm:grid-cols-3 sm:gap-3"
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

                    {!isMobile && (
                        <footer
                            data-lobby-community="true"
                            className="tw-surface-card-alpha mt-auto flex flex-col gap-2 rounded-panel border border-border-subtle px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                        >
                            <div className="min-w-0 text-xs font-medium leading-snug text-text-primary">
                                {t(Lang_TextType.TextType.A0195)}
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
                    )}
                </section>
            </div>
        </TacticalBackdrop>
    );
}
