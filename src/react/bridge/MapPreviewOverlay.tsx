import { useCallback, useEffect, useRef } from "react";
import {
    FlipHorizontal2,
    FlipVertical2,
    RefreshCw,
    RotateCcw,
    RotateCw,
    X,
} from "lucide-react";
import {
    Geometries_Constants,
    Lang_TextType,
    UiBridges_MapPreviewBridge,
} from "../../internal.ts";
import { useElementSafeArea, type ElementSafeAreaInsets } from "../hooks/useElementSafeArea.ts";
import { useExternalStoreSelector } from "../hooks/useExternalStoreSelector.ts";
import { useLang } from "../hooks/useLang.ts";
import { useViewportMode } from "../hooks/useViewportMode.ts";
import { Button } from "../primitives/Button.tsx";
import { Spinner } from "../primitives/EmptyState.tsx";
import { OverlayPortal, stopCanvasPointerEvent, stopCanvasWheelEvent } from "../primitives/OverlayPortal.tsx";
import { cn } from "../utils/cn.ts";
import { APP_GLOBAL_SLICE_ID, useIsSliceEnabled } from "./ReactPanelRegistry.ts";

const _mapPreviewStoreAdapter = {
    getSnapshot: () => UiBridges_MapPreviewBridge.getSnapshot(),
    subscribe: (listener: UiBridges_MapPreviewBridge.MapPreviewListener) => UiBridges_MapPreviewBridge.subscribe(listener),
};

interface MapPreviewControlsBarProps {
    readonly snapshot: UiBridges_MapPreviewBridge.MapPreviewSnapshot;
}

function MapPreviewControlsBar({ snapshot }: MapPreviewControlsBarProps) {
    const topBarRef = useRef<HTMLDivElement | null>(null);
    const { t } = useLang();
    const { mode } = useViewportMode();
    const isCompact = (mode === "mobilePortrait") || (mode === "mobileLandscapeShort");

    const reportSafeArea = useCallback((insets: ElementSafeAreaInsets): void => {
        UiBridges_MapPreviewBridge.setSafeAreaInsets({
            top: insets.top,
            right: insets.right,
            bottom: insets.bottom,
            left: insets.left,
            unit: "viewport",
        });
    }, []);

    useElementSafeArea({ topRef: topBarRef }, reportSafeArea);

    useEffect(() => {
        return () => {
            UiBridges_MapPreviewBridge.setSafeAreaInsets(null);
        };
    }, []);

    const isIdentity = snapshot.transformId === Geometries_Constants.BoardViewTransformId.Identity;
    const rotateCwLabel = `${t(Lang_TextType.TextType.B1485)} 90°`;
    const rotateCcwLabel = `${t(Lang_TextType.TextType.B1485)} -90°`;
    const flipHLabel = t(Lang_TextType.TextType.B1483);
    const flipVLabel = t(Lang_TextType.TextType.B1484);
    const resetLabel = t(Lang_TextType.TextType.B0567);
    const closeLabel = t(Lang_TextType.TextType.B0204);

    return (
        <OverlayPortal>
            <div
                data-tw-overlay="map-preview"
                data-viewport-mode={mode}
                className="tw-react-root pointer-events-none fixed inset-0 z-20 flex flex-col justify-between"
            >
                <div
                    ref={topBarRef}
                    data-map-preview-toolbar="true"
                    onPointerDown={stopCanvasPointerEvent}
                    onWheel={stopCanvasWheelEvent}
                    className={cn(
                        "tw-hud-surface pointer-events-auto",
                        "flex w-full flex-wrap items-center justify-between gap-2 border-x-0 border-t-0",
                        "pl-[calc(var(--tw-safe-left)+0.75rem)] pr-[calc(var(--tw-safe-right)+0.75rem)]",
                        isCompact
                            ? "pt-[calc(var(--tw-safe-top)+0.375rem)] pb-1.5"
                            : "pt-[calc(var(--tw-safe-top)+0.5rem)] pb-2",
                    )}
                >
                    <div className="flex min-w-0 items-center gap-2">
                        <span className="text-sm font-semibold text-text-primary">
                            {t(Lang_TextType.TextType.MapPreviewTitle)}
                        </span>
                        {!snapshot.isReady && (
                            <Spinner size="sm" label={t(Lang_TextType.TextType.LoadingInterfaceModule)} />
                        )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                            variant="secondary"
                            size={isCompact ? "icon" : "sm"}
                            aria-label={rotateCwLabel}
                            title={rotateCwLabel}
                            leftIcon={<RotateCw className="size-4" aria-hidden="true" />}
                            onClick={() => UiBridges_MapPreviewBridge.rotateClockwise90()}
                        >
                            {!isCompact && rotateCwLabel}
                        </Button>
                        <Button
                            variant="secondary"
                            size={isCompact ? "icon" : "sm"}
                            aria-label={rotateCcwLabel}
                            title={rotateCcwLabel}
                            leftIcon={<RotateCcw className="size-4" aria-hidden="true" />}
                            onClick={() => UiBridges_MapPreviewBridge.rotateCounterClockwise90()}
                        >
                            {!isCompact && rotateCcwLabel}
                        </Button>
                        <Button
                            variant="secondary"
                            size={isCompact ? "icon" : "sm"}
                            aria-label={flipHLabel}
                            title={flipHLabel}
                            leftIcon={<FlipHorizontal2 className="size-4" aria-hidden="true" />}
                            onClick={() => UiBridges_MapPreviewBridge.flipHorizontal()}
                        >
                            {!isCompact && flipHLabel}
                        </Button>
                        <Button
                            variant="secondary"
                            size={isCompact ? "icon" : "sm"}
                            aria-label={flipVLabel}
                            title={flipVLabel}
                            leftIcon={<FlipVertical2 className="size-4" aria-hidden="true" />}
                            onClick={() => UiBridges_MapPreviewBridge.flipVertical()}
                        >
                            {!isCompact && flipVLabel}
                        </Button>
                        <Button
                            variant="secondary"
                            size={isCompact ? "icon" : "sm"}
                            disabled={isIdentity}
                            aria-label={resetLabel}
                            title={resetLabel}
                            leftIcon={<RefreshCw className="size-4" aria-hidden="true" />}
                            onClick={() => UiBridges_MapPreviewBridge.resetTransform()}
                        >
                            {!isCompact && resetLabel}
                        </Button>
                        <Button
                            variant="primary"
                            size={isCompact ? "icon" : "sm"}
                            sfx="cancel"
                            aria-label={closeLabel}
                            title={closeLabel}
                            shortcutHint={isCompact ? undefined : "Esc"}
                            leftIcon={<X className="size-4" aria-hidden="true" />}
                            onClick={() => UiBridges_MapPreviewBridge.close()}
                        >
                            {!isCompact && closeLabel}
                        </Button>
                    </div>
                </div>
            </div>
        </OverlayPortal>
    );
}

export function MapPreviewOverlay() {
    const isEnabled = useIsSliceEnabled(APP_GLOBAL_SLICE_ID);
    const snapshot = useExternalStoreSelector(_mapPreviewStoreAdapter, s => s);

    if (!isEnabled || !snapshot.isOpen) {
        return null;
    }

    return <MapPreviewControlsBar snapshot={snapshot} />;
}
