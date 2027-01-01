import type { ReactNode } from "react";
import { ArrowLeft, GitBranch, Mail, MessageSquare, Settings, Wrench } from "lucide-react";
import {
    AppSessions_AuthUserStore,
    AppSessions_NavigationBackController,
    AppSessions_NavigationStore,
    AppSessions_NetworkStore,
    AuxiliaryTypes_ChatToTarget,
    Helpers_AppEnv,
    Lang_TextType,
    Lang_Utils,
    Lobby_BadgeStore,
    UiBridges_LegacyRuntime,
    type VisualAssets_ColorTokens,
} from "../../internal.ts";
import { useExternalStoreSelector } from "../hooks/useExternalStoreSelector.ts";
import { useLang } from "../hooks/useLang.ts";
import { useViewportMode } from "../hooks/useViewportMode.ts";
import { OnlineIndicator } from "../primitives/Badge.tsx";
import { Button } from "../primitives/Button.tsx";
import { cn } from "../utils/cn.ts";
import { getMainRouteMeta } from "./routeMeta.ts";

const _navStoreAdapter = {
    getSnapshot: () => AppSessions_NavigationStore.getSnapshot(),
    subscribe: (listener: AppSessions_NavigationStore.NavigationListener) => (
        AppSessions_NavigationStore.subscribe(listener)
    ),
};

const _authStoreAdapter = {
    getSnapshot: () => AppSessions_AuthUserStore.getSnapshot(),
    subscribe: (listener: AppSessions_AuthUserStore.AuthUserListener) => (
        AppSessions_AuthUserStore.subscribe(listener)
    ),
};

const _networkStoreAdapter = {
    getSnapshot: () => AppSessions_NetworkStore.getSnapshot(),
    subscribe: (listener: AppSessions_NetworkStore.NetworkListener) => (
        AppSessions_NetworkStore.subscribe(listener)
    ),
};

const _badgeStoreAdapter = {
    getSnapshot: () => Lobby_BadgeStore.getSnapshot(),
    subscribe: (listener: Lobby_BadgeStore.LobbyBadgeListener) => (
        Lobby_BadgeStore.subscribe(listener)
    ),
};

export interface AppHeaderProps {
    readonly titleOverride?: string;
    readonly rightSlot?: ReactNode;
    readonly onOpenChat?: () => void;
    readonly onOpenMail?: () => void;
    readonly onOpenSettings?: () => void;
    readonly onOpenSwitchVersion?: () => void;
    readonly className?: string;
}

function _mapNetworkIndicator(
    status: AppSessions_NetworkStore.NetworkStatus,
    isConnected: boolean,
): { readonly stateId: VisualAssets_ColorTokens.OnlineStateId; readonly labelKey: Lang_TextType.TextType } {
    if (isConnected || (status === "connected")) {
        return { stateId: "online", labelKey: Lang_TextType.TextType.B0676 };
    }
    if (status === "connecting") {
        return { stateId: "away", labelKey: Lang_TextType.TextType.NetworkConnecting };
    }
    if (status === "reconnecting") {
        return { stateId: "away", labelKey: Lang_TextType.TextType.NetworkReconnecting };
    }
    return { stateId: "offline", labelKey: Lang_TextType.TextType.B0025 };
}

export function AppHeader({
    titleOverride,
    rightSlot,
    onOpenChat,
    onOpenMail,
    onOpenSettings,
    onOpenSwitchVersion,
    className,
}: AppHeaderProps) {
    const currentRoute = useExternalStoreSelector(_navStoreAdapter, s => s.currentRoute);
    const mainStackLength = useExternalStoreSelector(_navStoreAdapter, s => s.mainStack.length);
    const isLoggedIn = useExternalStoreSelector(_authStoreAdapter, s => s.auth.isLoggedIn);
    const userId = useExternalStoreSelector(_authStoreAdapter, s => s.auth.userId);
    const isSilentAccount = useExternalStoreSelector(_authStoreAdapter, s => s.auth.isSilentAccount);
    const nickname = useExternalStoreSelector(_authStoreAdapter, s => s.profile.nickname);
    const networkStatus = useExternalStoreSelector(_networkStoreAdapter, s => s.status);
    const isConnected = useExternalStoreSelector(_networkStoreAdapter, s => s.isConnected);
    const hasUnreadChat = useExternalStoreSelector(_badgeStoreAdapter, s => s.hasUnreadChat);
    const hasUnreadMail = useExternalStoreSelector(_badgeStoreAdapter, s => s.hasUnreadMail);
    const unreadMailCount = useExternalStoreSelector(_badgeStoreAdapter, s => s.unreadMailCount);
    const hasGameSettingsRed = useExternalStoreSelector(_badgeStoreAdapter, s => s.hasGameSettingsRed);

    const { t } = useLang();
    const { mode } = useViewportMode();
    const isShortLandscape = mode === "mobileLandscapeShort";
    const isNarrow = mode === "mobilePortrait";

    const meta = getMainRouteMeta(currentRoute);
    const resolvedTitle = titleOverride ?? (meta.titleTextType != null ? t(meta.titleTextType) : "TinyWars");
    const canGoBack = (mainStackLength > 1) || (AppSessions_NavigationStore.getFallbackParentRoute(currentRoute) != null);
    const showUserBadge = isLoggedIn
        && (userId != null)
        && (nickname != null)
        && (nickname.length > 0)
        && (currentRoute.type === "LobbyMenu");
    const showVersionPill = currentRoute.type === "Lobby";
    const gameVersionName = showVersionPill ? (Lang_Utils.getGameVersionName(Helpers_AppEnv.getGameVersion()) ?? "") : "";
    const versionLabel = gameVersionName.length > 0 ? gameVersionName : t(Lang_TextType.TextType.B1277);
    const versionAriaLabel = gameVersionName.length > 0
        ? `${t(Lang_TextType.TextType.B0620)} · ${t(Lang_TextType.TextType.B1277)}: ${gameVersionName}`
        : t(Lang_TextType.TextType.B0620);

    const netIndicator = _mapNetworkIndicator(networkStatus, isConnected);
    const netLabel = t(netIndicator.labelKey);

    const handleOpenSwitchVersion = (): void => {
        if (onOpenSwitchVersion != null) {
            onOpenSwitchVersion();
            return;
        }
        void UiBridges_LegacyRuntime.openLegacyPanel("CommonChangeVersionPanel", undefined);
    };

    const handleOpenChat = (): void => {
        if (onOpenChat != null) {
            onOpenChat();
            return;
        }
        void UiBridges_LegacyRuntime.openLegacyPanel("ChatPanel", {
            toTarget: new AuxiliaryTypes_ChatToTarget.ChatToTarget({}),
        });
    };

    const handleOpenMail = (): void => {
        if (onOpenMail != null) {
            onOpenMail();
            return;
        }
        void UiBridges_LegacyRuntime.openLegacyPanel("MailPanel", undefined);
    };

    const handleOpenSettings = (): void => {
        if (onOpenSettings != null) {
            onOpenSettings();
            return;
        }
        void UiBridges_LegacyRuntime.openLegacyPanel("UserSettingsPanel", undefined);
    };

    return (
        <header
            data-tw-app-header="true"
            data-viewport-mode={mode}
            className={cn(
                "pointer-events-auto relative z-10 flex shrink-0 items-center justify-between gap-2",
                "border-b border-border-subtle bg-surface-1 text-text-primary",
                "pt-[var(--tw-safe-top)] pl-[calc(var(--tw-safe-left)+0.625rem)] pr-[calc(var(--tw-safe-right)+0.625rem)]",
                "sm:pl-[calc(var(--tw-safe-left)+1rem)] sm:pr-[calc(var(--tw-safe-right)+1rem)]",
                isShortLandscape ? "h-10" : "h-11 sm:h-12",
                className,
            )}
        >
            <div className="flex min-w-0 flex-1 items-center gap-2">
                {canGoBack && (
                    <Button
                        variant="ghost"
                        size={isNarrow || isShortLandscape ? "icon" : "sm"}
                        sfx="cancel"
                        aria-label={t(Lang_TextType.TextType.B0146)}
                        title={t(Lang_TextType.TextType.B0146)}
                        leftIcon={<ArrowLeft className="size-4" aria-hidden="true" />}
                        onClick={() => AppSessions_NavigationBackController.requestBack("ui")}
                        className="shrink-0"
                    >
                        {!isNarrow && !isShortLandscape && t(Lang_TextType.TextType.B0146)}
                    </Button>
                )}
                <h1 className="min-w-0 text-sm font-semibold leading-tight text-text-primary sm:text-base">
                    {resolvedTitle}
                </h1>
                {showUserBadge && userId != null && (
                    <button
                        type="button"
                        data-header-user-badge="true"
                        onClick={() => {
                            void UiBridges_LegacyRuntime.openLegacyPanel("UserPanel", { userId });
                        }}
                        className="relative hidden max-w-44 cursor-pointer items-center gap-1.5 rounded-control border border-border-subtle bg-surface-2 px-2 py-0.5 text-xs text-text-secondary transition-colors duration-[var(--tw-duration-fast)] hover:border-border-strong hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring sm:inline-flex"
                    >
                        <span className="truncate">{nickname}</span>
                        {isSilentAccount && (
                            <span
                                data-header-badge="profile"
                                aria-hidden="true"
                                className="size-1.5 shrink-0 rounded-full bg-status-error"
                            />
                        )}
                    </button>
                )}
            </div>

            <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
                {rightSlot}
                {showVersionPill && (
                    <button
                        type="button"
                        data-header-version-pill="true"
                        aria-label={versionAriaLabel}
                        title={versionAriaLabel}
                        onClick={handleOpenSwitchVersion}
                        className={cn(
                            "inline-flex cursor-pointer items-center gap-1 rounded-control border border-border-default bg-surface-2 px-1.5 py-1 text-xs font-medium text-text-primary",
                            "transition-colors duration-[var(--tw-duration-fast)] hover:border-border-strong hover:bg-surface-3",
                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                            "sm:gap-1.5 sm:px-2",
                        )}
                    >
                        <GitBranch className="size-3 shrink-0 text-text-secondary sm:size-3.5" aria-hidden="true" />
                        <span className="max-w-[4.5rem] truncate sm:max-w-none">{versionLabel}</span>
                        <Wrench className="size-3 shrink-0 text-text-muted" aria-hidden="true" />
                    </button>
                )}
                <div
                    data-network-status={networkStatus}
                    className="hidden items-center rounded-control border border-border-subtle bg-surface-2 px-2 py-1 sm:inline-flex"
                >
                    <OnlineIndicator
                        stateId={netIndicator.stateId}
                        size="sm"
                        showLabel
                        label={netLabel}
                    />
                </div>
                <div className="inline-flex items-center px-1 sm:hidden" title={netLabel}>
                    <OnlineIndicator stateId={netIndicator.stateId} size="sm" label={netLabel} />
                </div>

                {isLoggedIn && (
                    <>
                        <div className="relative">
                            <Button
                                variant="ghost"
                                size="icon"
                                aria-label={t(Lang_TextType.TextType.B0383)}
                                title={t(Lang_TextType.TextType.B0383)}
                                onClick={handleOpenChat}
                            >
                                <MessageSquare className="size-4" aria-hidden="true" />
                            </Button>
                            {hasUnreadChat && (
                                <span
                                    data-header-badge="chat"
                                    aria-hidden="true"
                                    className="pointer-events-none absolute right-1 top-1 size-2 rounded-full bg-status-error ring-1 ring-surface-1"
                                />
                            )}
                        </div>

                        <div className="relative">
                            <Button
                                variant="ghost"
                                size="icon"
                                aria-label={t(Lang_TextType.TextType.B1276)}
                                title={t(Lang_TextType.TextType.B1276)}
                                onClick={handleOpenMail}
                            >
                                <Mail className="size-4" aria-hidden="true" />
                            </Button>
                            {hasUnreadMail && (
                                <span
                                    data-header-badge="mail"
                                    aria-hidden="true"
                                    className="tw-tabular pointer-events-none absolute right-0.5 top-0.5 inline-flex min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[11px] font-semibold leading-tight text-danger-text"
                                >
                                    {unreadMailCount > 99 ? "99+" : (unreadMailCount > 0 ? unreadMailCount : "")}
                                </span>
                            )}
                        </div>

                        <div className="relative">
                            <Button
                                variant="ghost"
                                size="icon"
                                aria-label={t(Lang_TextType.TextType.B0560)}
                                title={t(Lang_TextType.TextType.B0560)}
                                onClick={handleOpenSettings}
                            >
                                <Settings className="size-4" aria-hidden="true" />
                            </Button>
                            {hasGameSettingsRed && (
                                <span
                                    data-header-badge="settings"
                                    aria-hidden="true"
                                    className="pointer-events-none absolute right-1 top-1 size-2 rounded-full bg-status-error ring-1 ring-surface-1"
                                />
                            )}
                        </div>
                    </>
                )}
            </div>
        </header>
    );
}
