import { useId, type ReactNode } from "react";
import { X } from "lucide-react";
import type { AppSessions_NavigationTypes } from "../../internal.ts";
import { useModalBlocker } from "../hooks/useModalBlocker.ts";
import { useOverlayRegistration } from "../hooks/useOverlayRegistration.ts";
import { useViewportMode } from "../hooks/useViewportMode.ts";
import { cn } from "../utils/cn.ts";
import { playUiSfx } from "../utils/sfx.ts";
import { Button } from "./Button.tsx";
import { Drawer } from "./Drawer.tsx";
import { Modal, type ModalSize } from "./Modal.tsx";
import { OverlayPortal, stopCanvasPointerEvent, stopCanvasWheelEvent } from "./OverlayPortal.tsx";

export interface BottomSheetProps {
    readonly open: boolean;
    readonly onClose: (reason?: AppSessions_NavigationTypes.OverlayCloseReason) => void;
    readonly title?: ReactNode;
    readonly footer?: ReactNode;
    readonly children?: ReactNode;
    readonly fullscreen?: boolean;
    readonly blocking?: boolean;
    readonly dismissibleByEscape?: boolean;
    readonly closeOnScrimClick?: boolean;
    readonly overlayId?: string;
    readonly panelId?: string;
    readonly scope?: AppSessions_NavigationTypes.OverlayScope;
    readonly layer?: number;
    readonly preserveOnLoginReset?: boolean;
    readonly className?: string;
    readonly bodyClassName?: string;
}

export function BottomSheet(props: BottomSheetProps) {
    const {
        open,
        onClose,
        title,
        footer,
        children,
        fullscreen = false,
        blocking = true,
        dismissibleByEscape = true,
        closeOnScrimClick = true,
        overlayId,
        panelId = "ReactBottomSheet",
        scope = "route",
        layer = 0,
        preserveOnLoginReset = false,
        className,
        bodyClassName,
    } = props;

    const titleId = useId();
    const { mode } = useViewportMode();
    const isShortLandscape = mode === "mobileLandscapeShort";

    useModalBlocker(open && blocking);
    useOverlayRegistration({
        open,
        overlayId,
        panelId,
        blocking,
        dismissibleByEscape,
        scope,
        layer,
        preserveOnLoginReset,
        onClose: reason => {
            onClose(reason);
        },
    });

    if (!open) {
        return null;
    }

    const handleRequestClose = (): void => {
        playUiSfx("cancel");
        onClose("close");
    };

    const handleScrimClick = (): void => {
        if (blocking && closeOnScrimClick && dismissibleByEscape) {
            handleRequestClose();
        }
    };

    return (
        <OverlayPortal>
            <div
                data-tw-overlay="bottom-sheet"
                data-viewport-mode={mode}
                className={cn(
                    "tw-react-root fixed inset-0 flex justify-center",
                    (isShortLandscape || fullscreen) ? "items-center" : "items-end",
                    isShortLandscape && "pl-[calc(var(--tw-safe-left)+0.75rem)] pr-[calc(var(--tw-safe-right)+0.75rem)]",
                    blocking ? "pointer-events-auto bg-surface-scrim" : "pointer-events-none",
                )}
                onPointerDown={event => {
                    if (blocking) {
                        stopCanvasPointerEvent(event);
                    }
                    if (event.target === event.currentTarget) {
                        handleScrimClick();
                    }
                }}
                onWheel={blocking ? stopCanvasWheelEvent : undefined}
            >
                <div
                    role="dialog"
                    aria-modal={blocking ? "true" : undefined}
                    aria-labelledby={title != null ? titleId : undefined}
                    onPointerDown={stopCanvasPointerEvent}
                    onWheel={stopCanvasWheelEvent}
                    className={cn(
                        "pointer-events-auto flex w-full flex-col overflow-hidden bg-surface-3 text-text-primary shadow-2xl",
                        "border-border-strong transition-[transform,opacity] duration-[var(--tw-duration-fast)]",
                        fullscreen && !isShortLandscape
                            ? "h-[100dvh] pt-[var(--tw-safe-top)] pb-[var(--tw-safe-bottom)] border-0"
                            : isShortLandscape
                                ? "max-h-[94dvh] max-w-3xl rounded-panel border"
                                : "max-h-[85dvh] rounded-t-panel border-t border-x pb-[var(--tw-safe-bottom)]",
                        className,
                    )}
                >
                    {!fullscreen && !isShortLandscape && (
                        <div className="flex shrink-0 justify-center pt-2 pb-1" aria-hidden="true">
                            <span className="h-1 w-10 rounded-full bg-border-strong" />
                        </div>
                    )}
                    <div className="sticky top-0 z-10 flex shrink-0 items-center justify-between gap-2 border-b border-border-subtle bg-surface-3 px-4 py-2.5">
                        {title != null ? (
                            <h2 id={titleId} className="min-w-0 flex-1 text-base font-semibold leading-snug text-text-primary">
                                {title}
                            </h2>
                        ) : (
                            <span />
                        )}
                        <Button
                            variant="ghost"
                            size="icon"
                            sfx="none"
                            aria-label="Close"
                            onClick={handleRequestClose}
                            className="shrink-0 -mr-1"
                        >
                            <X className="size-4" aria-hidden="true" />
                        </Button>
                    </div>
                    <div className={cn("min-h-0 flex-1 overflow-y-auto px-4 py-3.5", bodyClassName)}>
                        {children}
                    </div>
                    {footer != null && (
                        <div className="sticky bottom-0 z-10 flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border-subtle bg-surface-3 px-4 py-2.5">
                            {footer}
                        </div>
                    )}
                </div>
            </div>
        </OverlayPortal>
    );
}

export interface AdaptiveOverlayProps {
    readonly open: boolean;
    readonly onClose: (reason?: AppSessions_NavigationTypes.OverlayCloseReason) => void;
    readonly title?: ReactNode;
    readonly description?: ReactNode;
    readonly footer?: ReactNode;
    readonly children?: ReactNode;
    readonly desktopVariant?: "modal" | "drawer";
    readonly mobileVariant?: "sheet" | "fullscreen";
    readonly size?: ModalSize;
    readonly blocking?: boolean;
    readonly dismissibleByEscape?: boolean;
    readonly overlayId?: string;
    readonly panelId?: string;
    readonly scope?: AppSessions_NavigationTypes.OverlayScope;
    readonly layer?: number;
    readonly preserveOnLoginReset?: boolean;
}

export function AdaptiveOverlay(props: AdaptiveOverlayProps) {
    const {
        desktopVariant = "modal",
        mobileVariant = "sheet",
        size = "lg",
        description,
        ...shared
    } = props;
    const { mode } = useViewportMode();

    if ((mode === "mobilePortrait") || (mode === "mobileLandscapeShort")) {
        return (
            <BottomSheet
                {...shared}
                fullscreen={(mode === "mobilePortrait") && (mobileVariant === "fullscreen")}
            />
        );
    }

    if (desktopVariant === "drawer") {
        return <Drawer {...shared} />;
    }

    return <Modal {...shared} size={size} description={description} />;
}
