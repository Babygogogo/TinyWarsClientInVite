import type { ReactNode } from "react";
import { Monitor, SlidersHorizontal, UserRound, Volume2, Wrench } from "lucide-react";
import {
    AppSessions_AuthUserStore,
    Lang_TextType,
    Lobby_BadgeStore,
} from "../../../internal.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { cn } from "../../utils/cn.ts";
import { GraphicsSettingsTab } from "./GraphicsSettingsTab.tsx";
import { MiscSettingsTab } from "./MiscSettingsTab.tsx";
import { ProfileSettingsTab } from "./ProfileSettingsTab.tsx";
import {
    clearSettingsHighlight,
    setSettingsTab,
    type SettingsHighlightSection,
    type SettingsTabId,
} from "./settingsSliceStore.ts";
import { SoundSettingsTab } from "./SoundSettingsTab.tsx";
import { ToolsSettingsTab } from "./ToolsSettingsTab.tsx";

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

export interface SettingsOverlayProps {
    readonly open: boolean;
    readonly activeTab: SettingsTabId;
    readonly highlightSection: SettingsHighlightSection | null;
    readonly onClose: () => void;
}

interface NavTabDef {
    readonly id: SettingsTabId;
    readonly label: string;
    readonly icon: ReactNode;
    readonly showRedDot?: boolean;
}

export function SettingsOverlay({
    open,
    activeTab,
    highlightSection,
    onClose,
}: SettingsOverlayProps) {
    const isLoggedIn = useExternalStoreSelector(_authStoreAdapter, s => s.auth.isLoggedIn);
    const isSilentAccount = useExternalStoreSelector(_authStoreAdapter, s => s.auth.isSilentAccount);
    const hasGameSettingsRed = useExternalStoreSelector(_badgeStoreAdapter, s => s.hasGameSettingsRed);
    const hasUnreadMail = useExternalStoreSelector(_badgeStoreAdapter, s => s.hasUnreadMail);
    const { t } = useLang();
    const { mode } = useViewportMode();
    const isMobile = mode === "mobilePortrait" || mode === "mobileLandscapeShort";

    const tabs: NavTabDef[] = [
        {
            id: "misc",
            label: t(Lang_TextType.TextType.B1279),
            icon: <SlidersHorizontal className="size-4 shrink-0" aria-hidden="true" />,
        },
        {
            id: "graphics",
            label: t(Lang_TextType.TextType.SettingsTabGraphics),
            icon: <Monitor className="size-4 shrink-0" aria-hidden="true" />,
        },
        {
            id: "sound",
            label: t(Lang_TextType.TextType.SettingsTabSound),
            icon: <Volume2 className="size-4 shrink-0" aria-hidden="true" />,
        },
        ...(isLoggedIn ? [
            {
                id: "profile" as const,
                label: t(Lang_TextType.TextType.B0169),
                icon: <UserRound className="size-4 shrink-0" aria-hidden="true" />,
                showRedDot: isSilentAccount,
            },
            {
                id: "tools" as const,
                label: t(Lang_TextType.TextType.SettingsTabTools),
                icon: <Wrench className="size-4 shrink-0" aria-hidden="true" />,
                showRedDot: hasGameSettingsRed || hasUnreadMail,
            },
        ] : []),
    ];

    const resolvedTab: SettingsTabId = tabs.some(item => item.id === activeTab) ? activeTab : "misc";

    const handleHighlightConsumed = (): void => {
        clearSettingsHighlight();
    };

    const renderTabContent = (): ReactNode => {
        switch (resolvedTab) {
            case "misc":
                return <MiscSettingsTab />;
            case "graphics":
                return <GraphicsSettingsTab />;
            case "sound":
                return <SoundSettingsTab />;
            case "profile":
                return <ProfileSettingsTab />;
            case "tools":
                return (
                    <ToolsSettingsTab
                        highlightGameManagement={highlightSection === "gameManagement"}
                        onHighlightConsumed={handleHighlightConsumed}
                    />
                );
        }
    };

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="UserSettingsPanel"
            scope="route"
            size="xl"
            mobileVariant="fullscreen"
            title={t(Lang_TextType.TextType.B0560)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            bodyClassName={cn(
                "flex min-h-0 flex-1 overflow-hidden p-0",
                isMobile ? "flex-col" : "flex-row",
            )}
            className={!isMobile ? "h-[min(42rem,86dvh)]" : undefined}
            footer={(
                <Button variant="primary" sfx="neutral" onClick={onClose}>
                    {t(Lang_TextType.TextType.B0204)}
                </Button>
            )}
        >
            <nav
                role="tablist"
                aria-label={t(Lang_TextType.TextType.B0560)}
                className={cn(
                    "shrink-0 bg-surface-2/70",
                    isMobile
                        ? "flex items-center gap-1 overflow-x-auto overscroll-x-contain border-b border-border-subtle px-2 py-1.5"
                        : "flex w-48 flex-col gap-1 overflow-y-auto border-r border-border-subtle p-2",
                )}
            >
                {tabs.map(tab => {
                    const isActive = resolvedTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            data-settings-tab={tab.id}
                            onClick={() => setSettingsTab(tab.id)}
                            className={cn(
                                "relative flex min-h-[var(--tw-control-height-md)] shrink-0 cursor-pointer items-center gap-2 rounded-control border px-3 py-1.5 text-left text-[13px] font-medium leading-snug",
                                "transition-colors duration-[var(--tw-duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                isMobile && "whitespace-nowrap",
                                isActive
                                    ? "border-accent-gold-border bg-surface-3 text-text-primary"
                                    : "border-transparent text-text-secondary hover:bg-surface-3/60 hover:text-text-primary",
                            )}
                        >
                            {tab.icon}
                            <span className={cn(!isMobile && "min-w-0 flex-1 whitespace-normal break-words")}>
                                {tab.label}
                            </span>
                            {tab.showRedDot && (
                                <span
                                    data-settings-tab-dot={tab.id}
                                    aria-hidden="true"
                                    className="size-2 shrink-0 rounded-full bg-status-error"
                                />
                            )}
                        </button>
                    );
                })}
            </nav>

            <div
                role="tabpanel"
                data-settings-tabpanel={resolvedTab}
                className={cn(
                    "min-h-0 flex-1 overflow-y-auto",
                    mode === "mobileLandscapeShort" ? "px-3.5 py-2.5" : "px-4 py-3",
                )}
            >
                {renderTabContent()}
            </div>
        </AdaptiveOverlay>
    );
}
