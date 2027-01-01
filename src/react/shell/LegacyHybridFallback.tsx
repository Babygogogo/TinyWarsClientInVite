import { AlertTriangle, RefreshCw } from "lucide-react";
import {
    type AppSessions_NavigationTypes,
    Lang_TextType,
    UiBridges_CanvasSurfaceBridge,
    UiBridges_LegacyRuntime,
} from "../../internal.ts";
import { useExternalStoreSelector } from "../hooks/useExternalStoreSelector.ts";
import { useLang } from "../hooks/useLang.ts";
import { Button } from "../primitives/Button.tsx";
import { EmptyState, Spinner } from "../primitives/EmptyState.tsx";

const _legacyRuntimeStoreAdapter = {
    getSnapshot: () => UiBridges_LegacyRuntime.getSnapshot(),
    subscribe: (listener: UiBridges_LegacyRuntime.LegacyRuntimeListener) => (
        UiBridges_LegacyRuntime.subscribe(listener)
    ),
};

const _canvasSurfaceStoreAdapter = {
    getSnapshot: () => UiBridges_CanvasSurfaceBridge.getSnapshot(),
    subscribe: (listener: UiBridges_CanvasSurfaceBridge.CanvasSurfaceListener) => (
        UiBridges_CanvasSurfaceBridge.subscribe(listener)
    ),
};

export interface LegacyHybridFallbackProps {
    readonly route: AppSessions_NavigationTypes.MainRoute;
}

export function LegacyHybridFallback({ route }: LegacyHybridFallbackProps) {
    const legacySnapshot = useExternalStoreSelector(_legacyRuntimeStoreAdapter, s => s);
    const shouldYieldOpaquePage = useExternalStoreSelector(
        _canvasSurfaceStoreAdapter,
        s => s.shouldYieldOpaquePage,
    );
    const { t } = useLang();

    const isError = (legacySnapshot.hybridSceneStatus === "error") || (legacySnapshot.status === "error");
    const isActive = (legacySnapshot.hybridSceneStatus === "active") || shouldYieldOpaquePage;
    const isLoading = !isError && !isActive && (
        (legacySnapshot.hybridSceneStatus === "loading")
        || (legacySnapshot.status === "loading")
        || (legacySnapshot.hybridSceneStatus === "idle")
    );

    if (isError) {
        const errorDetail = legacySnapshot.hybridSceneErrorMessage ?? legacySnapshot.lastErrorMessage ?? undefined;
        return (
            <div
                data-legacy-hybrid-status="error"
                data-legacy-route={route.type}
                className="pointer-events-auto flex h-full w-full items-center justify-center bg-surface-0 p-4"
            >
                <EmptyState
                    icon={<AlertTriangle className="size-5 text-status-error" aria-hidden="true" />}
                    title={t(Lang_TextType.TextType.LegacyModuleLoadFailed)}
                    description={errorDetail}
                    action={(
                        <Button
                            variant="primary"
                            leftIcon={<RefreshCw className="size-4" aria-hidden="true" />}
                            onClick={() => UiBridges_LegacyRuntime.retryHybridSceneSync()}
                        >
                            {t(Lang_TextType.TextType.RetryAction)}
                        </Button>
                    )}
                />
            </div>
        );
    }

    if (isLoading) {
        return (
            <div
                data-legacy-hybrid-status="loading"
                data-legacy-route={route.type}
                className="pointer-events-auto flex h-full w-full flex-col items-center justify-center gap-3 bg-surface-0 p-4 text-center"
            >
                <Spinner size="lg" label={t(Lang_TextType.TextType.LoadingInterfaceModule)} />
                <p className="text-sm text-text-secondary">
                    {t(Lang_TextType.TextType.LoadingInterfaceModule)}
                </p>
            </div>
        );
    }

    return (
        <div
            data-legacy-hybrid-status="active"
            data-legacy-route={route.type}
            className="pointer-events-none h-full w-full"
        />
    );
}
