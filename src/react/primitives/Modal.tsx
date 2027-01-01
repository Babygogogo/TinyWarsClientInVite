import { useId, type ReactNode } from "react";
import { X } from "lucide-react";
import type { AppSessions_NavigationTypes } from "../../internal.ts";
import { useModalBlocker } from "../hooks/useModalBlocker.ts";
import { useOverlayRegistration } from "../hooks/useOverlayRegistration.ts";
import { useViewportMode } from "../hooks/useViewportMode.ts";
import { cn } from "../utils/cn.ts";
import { playUiSfx } from "../utils/sfx.ts";
import { Button } from "./Button.tsx";
import { OverlayPortal, stopCanvasPointerEvent, stopCanvasWheelEvent } from "./OverlayPortal.tsx";

export type ModalSize = "sm" | "md" | "lg" | "xl";

export interface ModalProps {
    readonly open: boolean;
    readonly onClose: (reason?: AppSessions_NavigationTypes.OverlayCloseReason) => void;
    readonly title?: ReactNode;
    readonly description?: ReactNode;
    readonly footer?: ReactNode;
    readonly children?: ReactNode;
    readonly size?: ModalSize;
    readonly blocking?: boolean;
    readonly dismissibleByEscape?: boolean;
    readonly closeOnScrimClick?: boolean;
    readonly showCloseButton?: boolean;
    readonly overlayId?: string;
    readonly panelId?: string;
    readonly scope?: AppSessions_NavigationTypes.OverlayScope;
    readonly layer?: number;
    readonly preserveOnLoginReset?: boolean;
    readonly className?: string;
    readonly containerClassName?: string;
    readonly bodyClassName?: string;
    readonly closeButtonLabel?: string;
}

const MODAL_SIZE_CLASSES: Readonly<Record<ModalSize, string>> = {
    sm: "max-w-sm",
    md: "max-w-lg",
    lg: "max-w-2xl",
    xl: "max-w-4xl",
};

export function Modal(props: ModalProps) {
    const {
        open,
        onClose,
        title,
        description,
        footer,
        children,
        size = "md",
        blocking = true,
        dismissibleByEscape = true,
        closeOnScrimClick = true,
        showCloseButton = true,
        overlayId,
        panelId = "ReactModal",
        scope = "route",
        layer = 0,
        preserveOnLoginReset = false,
        className,
        containerClassName,
        bodyClassName,
        closeButtonLabel = "Close",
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
        if (closeOnScrimClick && dismissibleByEscape) {
            handleRequestClose();
        }
    };

    return (
        <OverlayPortal>
            <div
                data-tw-overlay="modal"
                data-viewport-mode={mode}
                className={cn(
                    "tw-react-root fixed inset-0 flex items-center justify-center",
                    "pl-[calc(var(--tw-safe-left)+0.75rem)] pr-[calc(var(--tw-safe-right)+0.75rem)]",
                    "pt-[calc(var(--tw-safe-top)+0.5rem)] pb-[calc(var(--tw-safe-bottom)+0.5rem)]",
                    blocking ? "pointer-events-auto bg-surface-scrim" : "pointer-events-none",
                    containerClassName ?? "z-30",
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
                    data-panel-id={panelId}
                    data-tw-modal-compact={isShortLandscape ? "true" : undefined}
                    aria-modal={blocking ? "true" : undefined}
                    aria-labelledby={title != null ? titleId : undefined}
                    onPointerDown={stopCanvasPointerEvent}
                    onWheel={stopCanvasWheelEvent}
                    className={cn(
                        "pointer-events-auto flex w-full flex-col overflow-hidden rounded-panel",
                        "bg-surface-3 border border-border-strong text-text-primary",
                        "shadow-2xl transition-[opacity,transform] duration-[var(--tw-duration-fast)]",
                        isShortLandscape ? "max-h-[94dvh] max-w-2xl" : "max-h-[88dvh]",
                        !isShortLandscape && MODAL_SIZE_CLASSES[size],
                        className,
                    )}
                >
                    {(title != null || description != null || showCloseButton) && (
                        <div
                            className={cn(
                                "sticky top-0 z-10 shrink-0 border-b border-border-subtle bg-surface-3",
                                isShortLandscape ? "px-3.5 py-1" : "px-4 py-1.5",
                            )}
                        >
                            {(title != null || showCloseButton) && (
                                <div className="flex items-center justify-between gap-3">
                                    <div className="min-w-0 flex-1">
                                        {title != null && (
                                            <h2
                                                id={titleId}
                                                className={cn(
                                                    "font-semibold leading-snug text-text-primary",
                                                    isShortLandscape ? "text-sm" : "text-base",
                                                )}
                                            >
                                                {title}
                                            </h2>
                                        )}
                                    </div>
                                    {showCloseButton && (
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            sfx="none"
                                            aria-label={closeButtonLabel}
                                            onClick={handleRequestClose}
                                            className={cn(
                                                "relative shrink-0 min-h-0 min-w-0 p-0 -mr-1 before:content-[''] before:absolute before:-inset-1.5",
                                                isShortLandscape ? "size-7" : "size-8",
                                            )}
                                        >
                                            <X className="size-4" aria-hidden="true" />
                                        </Button>
                                    )}
                                </div>
                            )}
                            {description != null && (
                                <p
                                    className={cn(
                                        (title != null || showCloseButton) && (isShortLandscape ? "mt-0.5" : "mt-1"),
                                        "text-[13px] leading-snug text-text-secondary",
                                    )}
                                >
                                    {description}
                                </p>
                            )}
                        </div>
                    )}
                    <div
                        className={cn(
                            "min-h-0 flex-1 overflow-y-auto",
                            isShortLandscape ? "px-3.5 py-2.5" : "px-4 py-3",
                            bodyClassName,
                        )}
                    >
                        {children}
                    </div>
                    {footer != null && (
                        <div
                            className={cn(
                                "sticky bottom-0 z-10 flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border-subtle bg-surface-3",
                                isShortLandscape ? "px-3.5 py-1.5" : "px-4 py-1.5",
                            )}
                        >
                            {footer}
                        </div>
                    )}
                </div>
            </div>
        </OverlayPortal>
    );
}
