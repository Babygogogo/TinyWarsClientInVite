import { useEffect } from "react";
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
import { useNavigationEscapeListener } from "../hooks/useOverlayRegistration.ts";
import { BroadcastBar } from "./BroadcastBar.tsx";
import { MainRouteView, type MainRouteRendererMap } from "./MainRouteView.tsx";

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
        const uninstallHybridSync = UiBridges_LegacyRuntime.installHybridSceneSync();

        return () => {
            uninstallHybridSync();
            uninstallOverrides();
            uninstallBridge();
            uninstallLazyFallback();
            uninstallDomHost?.();
        };
    }, [manageRuntimeLifecycle]);

    return (
        <div className="tw-react-root pointer-events-none fixed inset-0 flex flex-col">
            <MainRouteView
                routeRenderers={routeRenderers}
                onOpenChat={onOpenChat}
                onOpenMail={onOpenMail}
                onOpenSettings={onOpenSettings}
            />
            <BroadcastBar overrideMessages={overrideBroadcastMessages} />
            <GlobalOverlayHost controller={reactAppUiBridge} onReload={onReload} />
        </div>
    );
}
