import { useEffect, useMemo } from "react";
import {
    Stages_DomHost,
    UiBridges_LegacyRuntime,
} from "../../internal.ts";
import {
    GlobalOverlayHost,
    installAppGlobalPanelOverrides,
    installReactAppUiBridge,
    reactAppUiBridge,
} from "../bridge/index.ts";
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

const _DEFAULT_ROUTE_RENDERERS: MainRouteRendererMap = {
    Login: () => <LoginPage />,
    Lobby: () => <LobbyPage />,
    LobbyMenu: route => (route.type === "LobbyMenu" ? <LobbyMenuPage menu={route.menu} /> : null),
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

    const mergedRouteRenderers = useMemo<MainRouteRendererMap>(
        () => (routeRenderers != null ? { ..._DEFAULT_ROUTE_RENDERERS, ...routeRenderers } : _DEFAULT_ROUTE_RENDERERS),
        [routeRenderers],
    );

    useEffect(() => {
        if (!manageRuntimeLifecycle) {
            return;
        }
        const ownsDomHost = !Stages_DomHost.isInstalled();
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
        const uninstallHybridSync = UiBridges_LegacyRuntime.installHybridSceneSync();

        return () => {
            uninstallHybridSync();
            uninstallProfile();
            uninstallChat();
            uninstallSettings();
            uninstallLobby();
            uninstallLogin();
            uninstallOverrides();
            uninstallBridge();
            uninstallLazyFallback();
            uninstallDomHost?.();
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
            <SettingsSliceOverlayHost />
            <ChatSliceOverlayHost />
            <ProfileSliceOverlayHost />
            <GlobalOverlayHost controller={reactAppUiBridge} onReload={onReload} />
        </div>
    );
}
