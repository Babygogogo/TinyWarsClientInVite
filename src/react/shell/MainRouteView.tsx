import type { ReactNode } from "react";
import {
    AppSessions_NavigationStore,
    type AppSessions_NavigationTypes,
    Lang_TextType,
} from "../../internal.ts";
import { useIsRouteOwnedByReact } from "../bridge/ReactPanelRegistry.ts";
import { useExternalStoreSelector } from "../hooks/useExternalStoreSelector.ts";
import { useLang } from "../hooks/useLang.ts";
import { Spinner } from "../primitives/EmptyState.tsx";
import { cn } from "../utils/cn.ts";
import { AppHeader } from "./AppHeader.tsx";
import { LegacyHybridFallback } from "./LegacyHybridFallback.tsx";
import { getMainRouteMeta } from "./routeMeta.ts";

const _navigationStoreAdapter = {
    getSnapshot: () => AppSessions_NavigationStore.getSnapshot(),
    subscribe: (listener: AppSessions_NavigationStore.NavigationListener) => (
        AppSessions_NavigationStore.subscribe(listener)
    ),
};

export type MainRouteRendererMap = Partial<Record<
    Exclude<AppSessions_NavigationTypes.MainRoute["type"], "Boot">,
    (route: AppSessions_NavigationTypes.MainRoute) => ReactNode
>>;

export interface MainRouteViewProps {
    readonly routeRenderers?: MainRouteRendererMap;
    readonly onOpenChat?: () => void;
    readonly onOpenMail?: () => void;
    readonly onOpenSettings?: () => void;
}

function _renderLayoutWidthClass(layoutWidth: "full" | "wide" | "narrow"): string {
    if (layoutWidth === "narrow") {
        return "mx-auto w-full max-w-4xl";
    }
    if (layoutWidth === "wide") {
        return "mx-auto w-full max-w-7xl";
    }
    return "h-full w-full";
}

function _lookupRenderer(
    route: AppSessions_NavigationTypes.MainRoute,
    renderers?: MainRouteRendererMap,
): ((targetRoute: AppSessions_NavigationTypes.MainRoute) => ReactNode) | null {
    if (renderers == null) {
        return null;
    }
    switch (route.type) {
        case "Boot":
            return null;
        case "Login":
            return renderers.Login ?? null;
        case "Lobby":
            return renderers.Lobby ?? null;
        case "LobbyMenu":
            return renderers.LobbyMenu ?? null;
        case "MultiPlayerWar":
            return renderers.MultiPlayerWar ?? null;
        case "SinglePlayerWar":
            return renderers.SinglePlayerWar ?? null;
        case "ReplayWar":
            return renderers.ReplayWar ?? null;
        case "HalfwayReplayWar":
            return renderers.HalfwayReplayWar ?? null;
        case "MapEditorWar":
            return renderers.MapEditorWar ?? null;
        case "MpwMyWarList":
            return renderers.MpwMyWarList ?? null;
        case "MpwJoinRoomList":
            return renderers.MpwJoinRoomList ?? null;
        case "MpwMyRoomList":
            return renderers.MpwMyRoomList ?? null;
        case "RoomInfo":
            return renderers.RoomInfo ?? null;
        case "CreateMapList":
            return renderers.CreateMapList ?? null;
        case "CreateSettings":
            return renderers.CreateSettings ?? null;
        case "PreviewMapList":
            return renderers.PreviewMapList ?? null;
        case "WatchWar":
            return renderers.WatchWar ?? null;
        case "RwReplayList":
            return renderers.RwReplayList ?? null;
        case "SpmWarList":
            return renderers.SpmWarList ?? null;
        case "CampaignCreateCampaigns":
            return renderers.CampaignCreateCampaigns ?? null;
        case "CampaignCreateMaps":
            return renderers.CampaignCreateMaps ?? null;
        case "RlwCampaignList":
            return renderers.RlwCampaignList ?? null;
        case "RlwCamp":
            return renderers.RlwCamp ?? null;
        default: {
            const _exhaustive: never = route;
            void _exhaustive;
            return null;
        }
    }
}

export function MainRouteView({
    routeRenderers,
    onOpenChat,
    onOpenMail,
    onOpenSettings,
}: MainRouteViewProps) {
    const currentRoute = useExternalStoreSelector(_navigationStoreAdapter, s => s.currentRoute);
    const isRouteOwnedByReact = useIsRouteOwnedByReact(currentRoute);
    const { t } = useLang();

    if (currentRoute.type === "Boot") {
        return (
            <div
                data-current-route="Boot"
                data-route-owner="boot"
                className="pointer-events-auto flex h-full w-full flex-col items-center justify-center gap-3 bg-surface-0 p-4"
            >
                <Spinner size="lg" label={t(Lang_TextType.TextType.LoadingInterfaceModule)} />
                <p className="text-sm text-text-secondary">
                    {t(Lang_TextType.TextType.LoadingInterfaceModule)}
                </p>
            </div>
        );
    }

    const renderer = isRouteOwnedByReact ? _lookupRenderer(currentRoute, routeRenderers) : null;
    if (renderer == null) {
        return (
            <div
                data-current-route={currentRoute.type}
                data-route-owner="legacy"
                className="pointer-events-none h-full w-full"
            >
                <LegacyHybridFallback route={currentRoute} />
            </div>
        );
    }

    const meta = getMainRouteMeta(currentRoute);

    return (
        <div
            data-current-route={currentRoute.type}
            data-route-owner="react"
            className={cn(
                "flex h-full w-full flex-col overflow-hidden",
                meta.isWarRoute ? "pointer-events-none bg-transparent" : "pointer-events-auto bg-surface-0",
            )}
        >
            {meta.showAppHeader && (
                <AppHeader
                    onOpenChat={onOpenChat}
                    onOpenMail={onOpenMail}
                    onOpenSettings={onOpenSettings}
                />
            )}
            <main
                className={cn(
                    "min-h-0 flex-1 overflow-hidden",
                    meta.isWarRoute && "pointer-events-none",
                )}
            >
                <div className={cn(_renderLayoutWidthClass(meta.layoutWidth), "h-full min-h-0 overflow-hidden")}>
                    {renderer(currentRoute)}
                </div>
            </main>
        </div>
    );
}
