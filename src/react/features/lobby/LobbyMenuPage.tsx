import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
    ArrowLeft,
    Ban,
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
    HelpCircle,
    Info,
    Map,
    Play,
    PlusCircle,
    Shield,
    Swords,
    Trophy,
    UserMinus,
    UserPlus,
    Users,
} from "lucide-react";
import {
    AppSessions_AuthUserStore,
    type AppSessions_NavigationTypes,
    AutoTourneys_Constants,
    AutoTourneys_Mains_Provider,
    GameModes_Constants,
    Helpers_GameFlow,
    Lang_TextType,
    Lang_Utils,
    Lobby_BadgeController,
    Lobby_BadgeStore,
    Notifications_Dispatcher,
    RogueLike_Constants,
    RogueLike_Mains_Provider,
    UiBridges_AppUiBridge,
    UiBridges_LegacyRuntime,
} from "../../../internal.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { Badge } from "../../primitives/Badge.tsx";
import { Button } from "../../primitives/Button.tsx";
import { TacticalBackdrop } from "../../shell/TacticalBackdrop.tsx";
import { cn } from "../../utils/cn.ts";
import {
    LOBBY_CARD_ACCENT_CLASSES,
    MULTIPLAYER_SUBMODES,
    getMultiPlayerSubmode,
    type LobbyCardAccent,
} from "./lobbyModes.ts";

interface MenuActionCard {
    readonly id: string;
    readonly title: string;
    readonly description?: string;
    readonly icon: ReactNode;
    readonly isRed?: boolean;
    readonly badgeText?: string;
    readonly accent?: LobbyCardAccent;
    readonly onClick: () => void | Promise<void>;
}

type RlwStatus = "none" | "pendingClear" | "continueRun";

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

function RedDot({ className }: { readonly className?: string }) {
    return (
        <span
            aria-hidden="true"
            className={cn("inline-block size-2 shrink-0 rounded-full bg-status-error", className)}
        />
    );
}

export interface LobbyMenuPageProps {
    readonly menu: AppSessions_NavigationTypes.LobbyMenuId;
}

export function LobbyMenuPage({ menu }: LobbyMenuPageProps) {
    const badge = useExternalStoreSelector(_badgeStoreAdapter, s => s);
    const isLoggedIn = useExternalStoreSelector(_authStoreAdapter, s => s.auth.isLoggedIn);
    const userId = useExternalStoreSelector(_authStoreAdapter, s => s.auth.userId);

    const { t } = useLang();
    const { mode } = useViewportMode();
    const isShortLandscape = mode === "mobileLandscapeShort";
    const isPortraitMobile = mode === "mobilePortrait";
    const isMobile = isPortraitMobile || isShortLandscape;

    const [rlwStatus, setRlwStatus] = useState<RlwStatus>("none");

    useEffect(() => {
        void Lobby_BadgeController.ensureHydrated();
    }, []);

    const refreshRlwStatus = useCallback(async (isCancelled?: () => boolean): Promise<void> => {
        if ((!isLoggedIn) || (userId == null) || ((userId >= 10000) && (userId <= 10099))) {
            if (!isCancelled?.()) {
                setRlwStatus("none");
            }
            return;
        }
        try {
            const worldSave = await RogueLike_Mains_Provider.getWorldSave();
            if (isCancelled?.()) {
                return;
            }
            if (worldSave?.getPendingLevelClear() != null) {
                setRlwStatus("pendingClear");
            } else if ((worldSave != null) && (worldSave.getPhase() !== RogueLike_Constants.RunPhase.Completed)) {
                setRlwStatus("continueRun");
            } else {
                setRlwStatus("none");
            }
        } catch {
            if (!isCancelled?.()) {
                setRlwStatus("none");
            }
        }
    }, [isLoggedIn, userId]);

    useEffect(() => {
        if (menu !== "Spm") {
            return;
        }
        let cancelled = false;
        void refreshRlwStatus(() => cancelled);
        const remove = Notifications_Dispatcher.addEventListeners([
            {
                type: "MsgRlwGetUserSaveTimestamps",
                callback: () => {
                    void refreshRlwStatus(() => cancelled);
                },
            },
            {
                type: "MsgRlwStartRun",
                callback: () => {
                    void refreshRlwStatus(() => cancelled);
                },
            },
            {
                type: "MsgRlwAbandonRun",
                callback: () => {
                    void refreshRlwStatus(() => cancelled);
                },
            },
            {
                type: "MsgRlwConfirmLevelClear",
                callback: () => {
                    void refreshRlwStatus(() => cancelled);
                },
            },
            {
                type: "MsgRlwDiscardPendingLevelClear",
                callback: () => {
                    void refreshRlwStatus(() => cancelled);
                },
            },
            {
                type: "MsgRlwLevelClearValidated",
                callback: () => {
                    void refreshRlwStatus(() => cancelled);
                },
            },
        ], null);
        return () => {
            cancelled = true;
            remove();
        };
    }, [menu, refreshRlwStatus]);

    useEffect(() => {
        if ((menu !== "Mmr") && (menu !== "Mrr")) {
            return;
        }
        return Notifications_Dispatcher.addEventListeners([
            {
                type: menu === "Mmr" ? "MsgMmrSetBootTimerDaysRange" : "MsgMrrSetBootTimerDaysRange",
                callback: () => {
                    UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
                },
            },
        ], null);
    }, [menu]);

    const activeSubmode = getMultiPlayerSubmode(menu);
    const activeCategory: "multi" | "ranked" | "single" = menu === "Spm"
        ? "single"
        : menu === "Mrr"
            ? "ranked"
            : "multi";

    const openModeHelp = (modeId: GameModes_Constants.ModeId): void => {
        UiBridges_AppUiBridge.showHelp({
            getTitle: () => Lang_Utils.getGameModeName(modeId) ?? "",
            getContent: () => Lang_Utils.getGameModeHelpText(modeId) ?? "",
        });
    };

    const handleShowModeHelp = (): void => {
        if (activeSubmode == null) {
            return;
        }
        openModeHelp(activeSubmode.modeId);
    };

    const handleAtrRegistration = async (): Promise<void> => {
        const phaseArray = await AutoTourneys_Mains_Provider.getSinglePhaseInfoArrayForPhase(
            AutoTourneys_Constants.PhaseId.Registration,
        );
        const tourneyIdArray = (phaseArray ?? []).map(item => item.getTourneyId());
        if (tourneyIdArray.length <= 0) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0403);
            return;
        }
        for (const tourneyId of tourneyIdArray) {
            AutoTourneys_Mains_Provider.setIsNotifiedForRegistration(tourneyId, true);
        }
        void UiBridges_LegacyRuntime.openLegacyPanelUnsafe("AtRegisterPanel", undefined);
    };

    const handleAtrPreviewMaps = async (): Promise<void> => {
        const info = await AutoTourneys_Mains_Provider.getAtPhaseInfo();
        const tourneyIdArray = info?.infoArray.map(item => item.getTourneyId()) ?? [];
        if (tourneyIdArray.length <= 0) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.B0278);
            return;
        }
        Helpers_GameFlow.openPreviewMapList({
            mode: "Atr",
            tourneyId: Math.max(...tourneyIdArray),
        });
    };

    const handleAtrTourneyInfo = async (): Promise<void> => {
        if ((await AutoTourneys_Mains_Provider.getLastTourneyId()) == null) {
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.B0278);
            return;
        }
        void UiBridges_LegacyRuntime.openLegacyPanelUnsafe("AtTourneyInfoPanel", undefined);
    };

    let actions: MenuActionCard[] = [];
    switch (menu) {
        case "Mcr":
            actions = [
                {
                    id: "mcr-create",
                    title: t(Lang_TextType.TextType.B0000),
                    icon: <PlusCircle className="size-5 text-focus-ring" aria-hidden="true" />,
                    accent: "primary",
                    onClick: () => Helpers_GameFlow.openCreateMapList("Mcr"),
                },
                {
                    id: "mcr-join",
                    title: t(Lang_TextType.TextType.B0580),
                    icon: <Users className="size-5 text-focus-ring" aria-hidden="true" />,
                    onClick: () => Helpers_GameFlow.openMpwJoinRoomList("Mcr"),
                },
                {
                    id: "mcr-my-rooms",
                    title: t(Lang_TextType.TextType.B0410),
                    icon: <DoorOpen className="size-5 text-text-secondary" aria-hidden="true" />,
                    isRed: badge.hasAnyActionableRoom,
                    onClick: () => Helpers_GameFlow.openMpwMyRoomList(),
                },
                {
                    id: "mcr-continue",
                    title: t(Lang_TextType.TextType.B0024),
                    icon: <Play className="size-5 text-accent-gold" aria-hidden="true" />,
                    isRed: badge.hasAnyMyTurnWar,
                    onClick: () => Helpers_GameFlow.openMpwMyWarList(),
                },
                {
                    id: "mcr-watch",
                    title: t(Lang_TextType.TextType.B0206),
                    icon: <Eye className="size-5 text-text-secondary" aria-hidden="true" />,
                    isRed: badge.hasWatchRequest,
                    onClick: () => Helpers_GameFlow.openLobbyMenu("Ww"),
                },
                {
                    id: "mcr-replay",
                    title: t(Lang_TextType.TextType.B0092),
                    icon: <Film className="size-5 text-text-secondary" aria-hidden="true" />,
                    onClick: () => Helpers_GameFlow.openRwReplayList(),
                },
            ];
            break;
        case "Ccr":
            actions = [
                {
                    id: "ccr-create",
                    title: t(Lang_TextType.TextType.B0000),
                    icon: <PlusCircle className="size-5 text-focus-ring" aria-hidden="true" />,
                    accent: "primary",
                    onClick: () => Helpers_GameFlow.openCreateMapList("Ccr"),
                },
                {
                    id: "ccr-join",
                    title: t(Lang_TextType.TextType.B0580),
                    icon: <Users className="size-5 text-focus-ring" aria-hidden="true" />,
                    onClick: () => Helpers_GameFlow.openMpwJoinRoomList("Ccr"),
                },
                {
                    id: "ccr-my-rooms",
                    title: t(Lang_TextType.TextType.B0410),
                    icon: <DoorOpen className="size-5 text-text-secondary" aria-hidden="true" />,
                    isRed: badge.hasCcrActionableRoom,
                    onClick: () => Helpers_GameFlow.openMpwMyRoomList(),
                },
                {
                    id: "ccr-continue",
                    title: t(Lang_TextType.TextType.B0024),
                    icon: <Play className="size-5 text-accent-gold" aria-hidden="true" />,
                    isRed: badge.hasMyTurnCcwWar,
                    onClick: () => Helpers_GameFlow.openMpwMyWarList(),
                },
            ];
            break;
        case "Mfr":
            actions = [
                {
                    id: "mfr-create",
                    title: t(Lang_TextType.TextType.B0000),
                    icon: <PlusCircle className="size-5 text-text-muted" aria-hidden="true" />,
                    onClick: () => UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0198),
                },
                {
                    id: "mfr-join",
                    title: t(Lang_TextType.TextType.B0580),
                    icon: <Users className="size-5 text-focus-ring" aria-hidden="true" />,
                    accent: "primary",
                    onClick: () => Helpers_GameFlow.openMpwJoinRoomList("Mfr"),
                },
                {
                    id: "mfr-my-rooms",
                    title: t(Lang_TextType.TextType.B0410),
                    icon: <DoorOpen className="size-5 text-text-secondary" aria-hidden="true" />,
                    isRed: badge.hasMfrActionableRoom,
                    onClick: () => Helpers_GameFlow.openMpwMyRoomList(),
                },
                {
                    id: "mfr-continue",
                    title: t(Lang_TextType.TextType.B0024),
                    icon: <Play className="size-5 text-accent-gold" aria-hidden="true" />,
                    isRed: badge.hasMyTurnMfwWar,
                    onClick: () => Helpers_GameFlow.openMpwMyWarList(),
                },
            ];
            break;
        case "Mmr":
            actions = [
                {
                    id: "mmr-set-count",
                    title: t(Lang_TextType.TextType.B0413),
                    icon: <Hash className="size-5 text-focus-ring" aria-hidden="true" />,
                    accent: "primary",
                    onClick: () => {
                        void UiBridges_LegacyRuntime.openLegacyPanelUnsafe("MmrSetMaxConcurrentCountPanel", undefined);
                    },
                },
                {
                    id: "mmr-ban-map",
                    title: t(Lang_TextType.TextType.B0084),
                    icon: <Ban className="size-5 text-text-secondary" aria-hidden="true" />,
                    onClick: () => {
                        void UiBridges_LegacyRuntime.openLegacyPanelUnsafe("MmrBanMapPanel", undefined);
                    },
                },
                {
                    id: "mmr-set-timer",
                    title: t(Lang_TextType.TextType.B1284),
                    icon: <Clock className="size-5 text-text-secondary" aria-hidden="true" />,
                    onClick: () => {
                        void UiBridges_LegacyRuntime.openLegacyPanelUnsafe("MmrSetTimerPanel", undefined);
                    },
                },
                {
                    id: "mmr-my-rooms",
                    title: t(Lang_TextType.TextType.B0410),
                    icon: <DoorOpen className="size-5 text-text-secondary" aria-hidden="true" />,
                    isRed: badge.hasMmrActionableRoom,
                    onClick: () => Helpers_GameFlow.openMpwMyRoomList(),
                },
                {
                    id: "mmr-continue",
                    title: t(Lang_TextType.TextType.B0024),
                    icon: <Play className="size-5 text-accent-gold" aria-hidden="true" />,
                    isRed: badge.hasMyTurnMmwWar,
                    onClick: () => Helpers_GameFlow.openMpwMyWarList(),
                },
                {
                    id: "mmr-preview-maps",
                    title: t(Lang_TextType.TextType.B0594),
                    icon: <Map className="size-5 text-text-secondary" aria-hidden="true" />,
                    onClick: () => Helpers_GameFlow.openPreviewMapList({ mode: "Mmr", hasFog: false }),
                },
            ];
            break;
        case "Mrr":
            actions = [
                {
                    id: "mrr-set-count",
                    title: t(Lang_TextType.TextType.B0413),
                    icon: <Hash className="size-5 text-accent-gold" aria-hidden="true" />,
                    accent: "gold",
                    onClick: () => {
                        void UiBridges_LegacyRuntime.openLegacyPanelUnsafe("MrrSetMaxConcurrentCountPanel", undefined);
                    },
                },
                {
                    id: "mrr-ban-map",
                    title: t(Lang_TextType.TextType.B0084),
                    icon: <Ban className="size-5 text-text-secondary" aria-hidden="true" />,
                    onClick: () => {
                        void UiBridges_LegacyRuntime.openLegacyPanelUnsafe("MrrBanMapPanel", undefined);
                    },
                },
                {
                    id: "mrr-set-timer",
                    title: t(Lang_TextType.TextType.B1284),
                    icon: <Clock className="size-5 text-text-secondary" aria-hidden="true" />,
                    onClick: () => {
                        void UiBridges_LegacyRuntime.openLegacyPanelUnsafe("MrrSetTimerPanel", undefined);
                    },
                },
                {
                    id: "mrr-my-rooms",
                    title: t(Lang_TextType.TextType.B0410),
                    icon: <DoorOpen className="size-5 text-text-secondary" aria-hidden="true" />,
                    isRed: badge.hasMrrActionableRoom,
                    onClick: () => Helpers_GameFlow.openMpwMyRoomList(),
                },
                {
                    id: "mrr-continue",
                    title: t(Lang_TextType.TextType.B0024),
                    icon: <Play className="size-5 text-accent-gold" aria-hidden="true" />,
                    isRed: badge.hasMyTurnMrwWar,
                    onClick: () => Helpers_GameFlow.openMpwMyWarList(),
                },
                {
                    id: "mrr-preview-maps",
                    title: t(Lang_TextType.TextType.B0594),
                    icon: <Map className="size-5 text-text-secondary" aria-hidden="true" />,
                    onClick: () => Helpers_GameFlow.openPreviewMapList({ mode: "Mrr", hasFog: false }),
                },
                {
                    id: "mrr-mode-help",
                    title: t(Lang_TextType.TextType.ModeHelpTooltip),
                    icon: <HelpCircle className="size-5 text-text-secondary" aria-hidden="true" />,
                    onClick: () => openModeHelp(GameModes_Constants.ModeId.RankedMatch),
                },
            ];
            break;
        case "Atr":
            actions = [
                {
                    id: "atr-register",
                    title: t(Lang_TextType.TextType.B1380),
                    icon: <ClipboardList className="size-5 text-accent-gold" aria-hidden="true" />,
                    accent: "gold",
                    isRed: badge.hasAutoTourneyRegistrationRed,
                    onClick: handleAtrRegistration,
                },
                {
                    id: "atr-my-rooms",
                    title: t(Lang_TextType.TextType.B0410),
                    icon: <DoorOpen className="size-5 text-text-secondary" aria-hidden="true" />,
                    isRed: badge.hasAtrActionableRoom,
                    onClick: () => Helpers_GameFlow.openMpwMyRoomList(),
                },
                {
                    id: "atr-continue",
                    title: t(Lang_TextType.TextType.B0024),
                    icon: <Play className="size-5 text-accent-gold" aria-hidden="true" />,
                    isRed: badge.hasMyTurnAtwWar,
                    onClick: () => Helpers_GameFlow.openMpwMyWarList(),
                },
                {
                    id: "atr-preview-maps",
                    title: t(Lang_TextType.TextType.B0594),
                    icon: <Map className="size-5 text-text-secondary" aria-hidden="true" />,
                    onClick: handleAtrPreviewMaps,
                },
                {
                    id: "atr-info",
                    title: t(Lang_TextType.TextType.B1381),
                    icon: <Info className="size-5 text-text-secondary" aria-hidden="true" />,
                    onClick: handleAtrTourneyInfo,
                },
            ];
            break;
        case "Spm":
            actions = [
                {
                    id: "spm-campaign",
                    title: t(Lang_TextType.TextType.B1135),
                    icon: <Compass className="size-5 text-status-success" aria-hidden="true" />,
                    accent: "success",
                    onClick: () => Helpers_GameFlow.openCampaignCreateCampaigns(),
                },
                {
                    id: "spm-roguelike",
                    title: t(Lang_TextType.TextType.RogueLike),
                    badgeText: rlwStatus === "pendingClear"
                        ? t(Lang_TextType.TextType.RlwPendingClear)
                        : rlwStatus === "continueRun"
                            ? t(Lang_TextType.TextType.RlwContinueRun)
                            : undefined,
                    icon: <Flame className="size-5 text-accent-gold" aria-hidden="true" />,
                    isRed: rlwStatus !== "none",
                    onClick: () => Helpers_GameFlow.openRlwCampaignList(),
                },
                {
                    id: "spm-war-room",
                    title: t(Lang_TextType.TextType.B0614),
                    icon: <Shield className="size-5 text-focus-ring" aria-hidden="true" />,
                    onClick: () => Helpers_GameFlow.openCreateMapList("Srr"),
                },
                {
                    id: "spm-custom",
                    title: t(Lang_TextType.TextType.B0603),
                    icon: <Gamepad2 className="size-5 text-text-secondary" aria-hidden="true" />,
                    onClick: () => Helpers_GameFlow.openCreateMapList("Scr"),
                },
                {
                    id: "spm-continue",
                    title: t(Lang_TextType.TextType.B0024),
                    icon: <Play className="size-5 text-status-success" aria-hidden="true" />,
                    onClick: () => Helpers_GameFlow.openSpmWarList(),
                },
            ];
            break;
        case "Ww":
            actions = [
                {
                    id: "ww-make-request",
                    title: t(Lang_TextType.TextType.B0207),
                    icon: <UserPlus className="size-5 text-focus-ring" aria-hidden="true" />,
                    accent: "primary",
                    onClick: () => Helpers_GameFlow.openWatchWar("MakeRequest"),
                },
                {
                    id: "ww-handle-request",
                    title: t(Lang_TextType.TextType.B0208),
                    icon: <ClipboardList className="size-5 text-accent-gold" aria-hidden="true" />,
                    isRed: badge.hasWatchRequest,
                    onClick: () => Helpers_GameFlow.openWatchWar("HandleRequest"),
                },
                {
                    id: "ww-delete-watcher",
                    title: t(Lang_TextType.TextType.B0219),
                    icon: <UserMinus className="size-5 text-text-secondary" aria-hidden="true" />,
                    onClick: () => Helpers_GameFlow.openWatchWar("DeleteWatcher"),
                },
                {
                    id: "ww-ongoing",
                    title: t(Lang_TextType.TextType.B1382),
                    icon: <Eye className="size-5 text-focus-ring" aria-hidden="true" />,
                    onClick: () => Helpers_GameFlow.openWatchWar("Ongoing"),
                },
                {
                    id: "ww-back",
                    title: t(Lang_TextType.TextType.B0146),
                    icon: <ArrowLeft className="size-5 text-text-muted" aria-hidden="true" />,
                    onClick: () => Helpers_GameFlow.goBack(),
                },
            ];
            break;
    }

    return (
        <TacticalBackdrop variant="lobbyMenu">
            <div
                data-lobby-menu-page={menu}
                data-tw-modal-compact={isMobile ? "true" : undefined}
                className={cn(
                    "mx-auto flex h-full min-h-0 w-full max-w-6xl flex-col overflow-hidden",
                    "pl-[calc(var(--tw-safe-left)+0.75rem)] pr-[calc(var(--tw-safe-right)+0.75rem)]",
                    "sm:pl-[calc(var(--tw-safe-left)+1.25rem)] sm:pr-[calc(var(--tw-safe-right)+1.25rem)]",
                    isShortLandscape
                        ? "gap-2 pt-2 pb-[calc(var(--tw-safe-bottom)+0.5rem)]"
                        : isPortraitMobile
                            ? "gap-2.5 pt-2.5 pb-[calc(var(--tw-safe-bottom)+0.625rem)]"
                            : "gap-4 pt-4 sm:pt-5 pb-[calc(var(--tw-safe-bottom)+1rem)]",
                )}
            >
                {/* Top Category Switcher */}
                <div
                    className={cn(
                        "shrink-0 rounded-panel border border-border-default bg-surface-1/90",
                        isMobile
                            ? "grid grid-cols-3 gap-1 p-1 sm:flex sm:flex-wrap sm:items-center sm:gap-1"
                            : "flex flex-wrap items-center gap-1.5 p-1.5",
                    )}
                >
                    <Button
                        variant={activeCategory === "multi" ? "primary" : "ghost"}
                        size="sm"
                        leftIcon={!isPortraitMobile ? <Swords className="size-3.5" aria-hidden="true" /> : undefined}
                        onClick={() => {
                            if (activeCategory !== "multi" || menu === "Ww") {
                                Helpers_GameFlow.replaceLobbyMenu("Mcr");
                            }
                        }}
                        className="relative h-full w-full px-1.5 text-xs sm:w-auto sm:px-2.5 sm:text-[13px]"
                    >
                        <span className="inline-flex items-center gap-1.5">
                            <span>{t(Lang_TextType.TextType.B0137)}</span>
                            {badge.hasMultiPlayerRedWithoutRanked && !isPortraitMobile && <RedDot />}
                        </span>
                        {badge.hasMultiPlayerRedWithoutRanked && isPortraitMobile && (
                            <RedDot className="absolute right-1.5 top-1.5 size-1.5" />
                        )}
                    </Button>
                    <Button
                        variant={activeCategory === "ranked" ? "primary" : "ghost"}
                        size="sm"
                        leftIcon={!isPortraitMobile ? <Trophy className="size-3.5" aria-hidden="true" /> : undefined}
                        onClick={() => {
                            if (menu !== "Mrr") {
                                Helpers_GameFlow.replaceLobbyMenu("Mrr");
                            }
                        }}
                        className="relative h-full w-full px-1.5 text-xs sm:w-auto sm:px-2.5 sm:text-[13px]"
                    >
                        <span className="inline-flex items-center gap-1.5">
                            <span>{t(Lang_TextType.TextType.B0404)}</span>
                            {badge.hasRankedModeRed && !isPortraitMobile && <RedDot />}
                        </span>
                        {badge.hasRankedModeRed && isPortraitMobile && (
                            <RedDot className="absolute right-1.5 top-1.5 size-1.5" />
                        )}
                    </Button>
                    <Button
                        variant={activeCategory === "single" ? "primary" : "ghost"}
                        size="sm"
                        leftIcon={!isPortraitMobile ? <Gamepad2 className="size-3.5" aria-hidden="true" /> : undefined}
                        onClick={() => {
                            if (menu !== "Spm") {
                                Helpers_GameFlow.replaceLobbyMenu("Spm");
                            }
                        }}
                        className="h-full w-full px-1.5 text-xs sm:w-auto sm:px-2.5 sm:text-[13px]"
                    >
                        {t(Lang_TextType.TextType.B0138)}
                    </Button>
                </div>

                {/* Inline 5-mode horizontal scrollable switcher for Multiplayer modes */}
                {activeSubmode != null && (
                    <div className="flex shrink-0 items-center gap-2 border-b border-border-default">
                        <div
                            role="tablist"
                            aria-label={t(Lang_TextType.TextType.B1013)}
                            className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto overscroll-x-contain pb-0"
                        >
                            {MULTIPLAYER_SUBMODES.map(submode => {
                                const isSelected = menu === submode.menu;
                                const isRed = submode.isRed(badge);
                                return (
                                    <button
                                        key={submode.menu}
                                        type="button"
                                        role="tab"
                                        aria-selected={isSelected}
                                        data-mode-tab={submode.menu}
                                        onClick={() => {
                                            if (!isSelected) {
                                                Helpers_GameFlow.replaceLobbyMenu(submode.menu);
                                            }
                                        }}
                                        className={cn(
                                            "inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap border-b-2 font-medium leading-snug",
                                            "transition-colors duration-[var(--tw-duration-fast)]",
                                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-inset",
                                            isShortLandscape
                                                ? "min-h-8 px-2.5 py-1 text-xs"
                                                : "min-h-[var(--tw-control-height-md)] px-3 py-1.5 text-[13px]",
                                            isSelected
                                                ? "border-accent-gold text-text-primary"
                                                : "border-transparent text-text-secondary hover:text-text-primary",
                                        )}
                                    >
                                        <span>{submode.getLabel(t)}</span>
                                        {isRed && <RedDot />}
                                    </button>
                                );
                            })}
                        </div>
                        <Button
                            variant="ghost"
                            size="icon"
                            aria-label={t(Lang_TextType.TextType.ModeHelpTooltip)}
                            title={t(Lang_TextType.TextType.ModeHelpTooltip)}
                            onClick={handleShowModeHelp}
                            className="shrink-0"
                        >
                            <HelpCircle className="size-4" aria-hidden="true" />
                        </Button>
                    </div>
                )}

                {/* Spectate Subheader */}
                {menu === "Ww" && (
                    <div
                        className={cn(
                            "flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-panel border border-border-default bg-surface-1/90",
                            isMobile ? "px-3 py-1.5" : "px-3.5 py-2.5",
                        )}
                    >
                        <div className="inline-flex items-center gap-2 text-sm font-semibold text-text-primary">
                            <Eye className="size-4 text-focus-ring" aria-hidden="true" />
                            <span>{t(Lang_TextType.TextType.B0206)}</span>
                        </div>
                        <Button
                            variant="ghost"
                            size="sm"
                            sfx="cancel"
                            leftIcon={<ArrowLeft className="size-4" aria-hidden="true" />}
                            onClick={() => Helpers_GameFlow.goBack()}
                        >
                            {t(Lang_TextType.TextType.B0146)}
                        </Button>
                    </div>
                )}

                {/* Responsive Action Card Grid */}
                <div
                    data-lobby-menu-grid="true"
                    className={cn(
                        "grid min-h-0",
                        isShortLandscape
                            ? "grid-cols-3 auto-rows-fr gap-2"
                            : isPortraitMobile
                                ? "grid-cols-1 auto-rows-fr gap-2"
                                : "grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3",
                    )}
                >
                    {actions.map(action => (
                        <button
                            key={action.id}
                            type="button"
                            data-menu-action={action.id}
                            onClick={() => {
                                void action.onClick();
                            }}
                            className={cn(
                                "tw-surface-card-alpha group flex min-w-0 cursor-pointer items-center justify-between gap-2.5 rounded-panel border border-border-default text-left",
                                "transition-[border-color,background-color] duration-[var(--tw-duration-fast)]",
                                "hover:bg-surface-2",
                                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                action.accent != null
                                    ? LOBBY_CARD_ACCENT_CLASSES[action.accent]
                                    : "hover:border-border-strong",
                                isShortLandscape
                                    ? "min-h-[3.25rem] px-3 py-2"
                                    : isPortraitMobile
                                        ? "min-h-[3.25rem] px-3 py-2"
                                        : "min-h-[4.25rem] gap-3 p-3.5 sm:p-4",
                            )}
                        >
                            <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                                <span
                                    className={cn(
                                        "inline-flex shrink-0 items-center justify-center rounded-control border border-border-subtle bg-surface-2",
                                        isShortLandscape ? "size-8" : (isPortraitMobile ? "size-9" : "size-10"),
                                    )}
                                >
                                    {action.icon}
                                </span>
                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="whitespace-normal break-words text-sm font-semibold leading-snug text-text-primary sm:text-[15px]">
                                            {action.title}
                                        </span>
                                        {action.badgeText != null && (
                                            <Badge variant="gold" size="sm">
                                                {action.badgeText}
                                            </Badge>
                                        )}
                                    </div>
                                    {action.description != null && (
                                        <p className="mt-0.5 text-xs leading-snug text-text-secondary">
                                            {action.description}
                                        </p>
                                    )}
                                </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                                {action.isRed && <RedDot />}
                                <ChevronRight
                                    className="size-4 text-text-muted transition-transform duration-[var(--tw-duration-fast)] group-hover:translate-x-0.5 group-hover:text-text-primary"
                                    aria-hidden="true"
                                />
                            </div>
                        </button>
                    ))}
                </div>
            </div>
        </TacticalBackdrop>
    );
}
