import { Suspense, lazy, useEffect, useMemo } from "react";
import {
    AppSessions_NavigationStore,
    Helpers_NoSleep,
    Stages_DomHost,
    UiBridges_BoardViewFactory,
    UiBridges_LegacyRuntime,
} from "../../internal.ts";
import {
    GlobalOverlayHost,
    WAR_DIALOGS_SLICE_ID,
    WAR_HUD_SLICE_ID,
    hasActiveWarDialog,
    installAppGlobalPanelOverrides,
    installReactAppUiBridge,
    installReactWarUiBridge,
    reactAppUiBridge,
    reactWarDialogsBridge,
    reactWarUiBridge,
    useIsRouteOwnedByReact,
    useIsSliceEnabled,
} from "../bridge/index.ts";
import { useExternalStoreSelector } from "../hooks/useExternalStoreSelector.ts";
import {
    ChatSliceOverlayHost,
    installChatSlice,
} from "../features/chat/index.ts";
import {
    LobbyMenuPage,
    LobbyPage,
    LobbySliceOverlayHost,
    installLobbySlice,
} from "../features/lobby/index.ts";
import {
    LoginPage,
    LoginSliceModalHost,
    installLoginSlice,
} from "../features/login/index.ts";
import {
    ProfileSliceOverlayHost,
    installProfileSlice,
} from "../features/profile/index.ts";
import {
    SettingsSliceOverlayHost,
    installSettingsSlice,
} from "../features/settings/index.ts";
import { useNavigationEscapeListener } from "../hooks/useOverlayRegistration.ts";
import { BroadcastBar } from "./BroadcastBar.tsx";
import { MainRouteView, type MainRouteRendererMap } from "./MainRouteView.tsx";
import { installWarHudSlice } from "./warHudRegistration.ts";
import { installWarDialogsSlice } from "./warDialogsRegistration.ts";

const LazyWarHudPage = lazy(() => (
    import("../features/warHud/WarHudPage.tsx").then(module => ({ default: module.WarHudPage }))
));

const LazyWarPresentationOverlayHost = lazy(() => (
    import("../features/warHud/WarPresentationOverlayHost.tsx").then(module => ({
        default: module.WarPresentationOverlayHost,
    }))
));

const LazyWarDialogsOverlayHost = lazy(() => (
    import("../features/warDialogs/WarDialogsOverlayHost.tsx").then(module => ({
        default: module.WarDialogsOverlayHost,
    }))
));

const _navigationStoreAdapter = {
    getSnapshot: () => AppSessions_NavigationStore.getSnapshot(),
    subscribe: (listener: AppSessions_NavigationStore.NavigationListener) => (
        AppSessions_NavigationStore.subscribe(listener)
    ),
};

function _isGameplayWarRouteType(routeType: string): boolean {
    return (routeType === "MultiPlayerWar")
        || (routeType === "SinglePlayerWar")
        || (routeType === "ReplayWar")
        || (routeType === "HalfwayReplayWar");
}

function WarPresentationOverlayGate() {
    const isSliceEnabled = useIsSliceEnabled(WAR_HUD_SLICE_ID);
    const currentRoute = useExternalStoreSelector(_navigationStoreAdapter, s => s.currentRoute);
    const isOwnedByReact = useIsRouteOwnedByReact(currentRoute);
    const hasPresentation = useExternalStoreSelector(
        reactWarUiBridge,
        s => (s.activeBeginTurn != null)
            || (s.activeCaptureProgress != null)
            || (s.activeBigDialogue != null)
            || (s.activeSmallDialogue != null),
    );

    if (!isSliceEnabled) {
        return null;
    }

    const shouldLoadHost = hasPresentation || (isOwnedByReact && _isGameplayWarRouteType(currentRoute.type));
    if (!shouldLoadHost) {
        return null;
    }

    return (
        <Suspense fallback={null}>
            <LazyWarPresentationOverlayHost controller={reactWarUiBridge} />
        </Suspense>
    );
}

function WarDialogsOverlayGate() {
    const isSliceEnabled = useIsSliceEnabled(WAR_DIALOGS_SLICE_ID);
    const currentRoute = useExternalStoreSelector(_navigationStoreAdapter, s => s.currentRoute);
    const isOwnedByReact = useIsRouteOwnedByReact(currentRoute);
    const hasDialog = useExternalStoreSelector(reactWarDialogsBridge, hasActiveWarDialog);

    if (!isSliceEnabled) {
        return null;
    }

    const shouldLoadHost = hasDialog || (isOwnedByReact && _isGameplayWarRouteType(currentRoute.type));
    if (!shouldLoadHost) {
        return null;
    }

    return (
        <Suspense fallback={null}>
            <LazyWarDialogsOverlayHost controller={reactWarDialogsBridge} />
        </Suspense>
    );
}

const _renderWarHudRoute = () => (
    <Suspense fallback={null}>
        <LazyWarHudPage />
    </Suspense>
);

const _DEFAULT_ROUTE_RENDERERS: MainRouteRendererMap = {
    Login: () => <LoginPage />,
    Lobby: () => <LobbyPage />,
    LobbyMenu: route => (route.type === "LobbyMenu" ? <LobbyMenuPage menu={route.menu} /> : null),
    MultiPlayerWar: _renderWarHudRoute,
    SinglePlayerWar: _renderWarHudRoute,
    ReplayWar: _renderWarHudRoute,
    HalfwayReplayWar: _renderWarHudRoute,
};

export interface ReactAppRootProps {
    readonly routeRenderers?: MainRouteRendererMap;
    readonly manageRuntimeLifecycle?: boolean;
    readonly onReload?: () => void;
    readonly overrideBroadcastMessages?: readonly string[];
    readonly onOpenChat?: () => void;
    readonly onOpenMail?: () => void;
    readonly onOpenSettings?: () => void;
}

export function ReactAppRoot({
    routeRenderers,
    manageRuntimeLifecycle = true,
    onReload,
    overrideBroadcastMessages,
    onOpenChat,
    onOpenMail,
    onOpenSettings,
}: ReactAppRootProps) {
    useNavigationEscapeListener(true);

    useEffect(() => {
        Helpers_NoSleep.enable();
        return () => {
            Helpers_NoSleep.disable();
        };
    }, []);

    const mergedRouteRenderers = useMemo<MainRouteRendererMap>(
        () => (routeRenderers != null ? { ..._DEFAULT_ROUTE_RENDERERS, ...routeRenderers } : _DEFAULT_ROUTE_RENDERERS),
        [routeRenderers],
    );

    useEffect(() => {
        if (!manageRuntimeLifecycle) {
            return;
        }
        const ownsDomHost = !Stages_DomHost.isInstalled();
        const previousAdapterMode = UiBridges_BoardViewFactory.getPreferredScreenAdapterMode();
        UiBridges_BoardViewFactory.setPreferredScreenAdapterMode("viewport");
        const uninstallDomHost = ownsDomHost
            ? Stages_DomHost.install({ enableWebGlFallbackOverlay: false })
            : null;
        const uninstallLazyFallback = UiBridges_LegacyRuntime.installLazyBridgeFallback();
        const uninstallBridge = installReactAppUiBridge(reactAppUiBridge);
        const uninstallOverrides = installAppGlobalPanelOverrides(reactAppUiBridge);
        const uninstallLogin = installLoginSlice();
        const uninstallLobby = installLobbySlice();
        const uninstallSettings = installSettingsSlice();
        const uninstallChat = installChatSlice();
        const uninstallProfile = installProfileSlice();
        const uninstallWarHud = installWarHudSlice(reactWarUiBridge);
        const uninstallWarDialogs = installWarDialogsSlice(reactWarDialogsBridge);
        const uninstallWarUiBridge = installReactWarUiBridge(reactWarUiBridge);
        const uninstallHybridSync = UiBridges_LegacyRuntime.installHybridSceneSync();

        return () => {
            uninstallHybridSync();
            uninstallWarUiBridge();
            uninstallWarDialogs();
            uninstallWarHud();
            uninstallProfile();
            uninstallChat();
            uninstallSettings();
            uninstallLobby();
            uninstallLogin();
            uninstallOverrides();
            uninstallBridge();
            uninstallLazyFallback();
            uninstallDomHost?.();
            UiBridges_BoardViewFactory.setPreferredScreenAdapterMode(previousAdapterMode);
        };
    }, [manageRuntimeLifecycle]);

    return (
        <div className="tw-react-root pointer-events-none fixed inset-0 flex h-[100dvh] w-[100vw] flex-col overflow-hidden">
            <MainRouteView
                routeRenderers={mergedRouteRenderers}
                onOpenChat={onOpenChat}
                onOpenMail={onOpenMail}
                onOpenSettings={onOpenSettings}
            />
            <BroadcastBar overrideMessages={overrideBroadcastMessages} />
            <LoginSliceModalHost />
            <LobbySliceOverlayHost />
            <WarDialogsOverlayGate />
            <SettingsSliceOverlayHost />
            <ChatSliceOverlayHost />
            <ProfileSliceOverlayHost />
            <WarPresentationOverlayGate />
            <GlobalOverlayHost controller={reactAppUiBridge} onReload={onReload} />
        </div>
    );
}
