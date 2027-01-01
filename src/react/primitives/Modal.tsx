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
    readonly bodyClassName?: string;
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
                        "pointer-events-auto flex w-full flex-col overflow-hidden rounded-panel",
                        "bg-surface-3 border border-border-strong text-text-primary",
                        "shadow-2xl transition-[opacity,transform] duration-[var(--tw-duration-fast)]",
                        isShortLandscape ? "max-h-[94dvh] max-w-2xl" : "max-h-[88dvh]",
                        !isShortLandscape && MODAL_SIZE_CLASSES[size],
                        className,
                    )}
                >
                    {(title != null || showCloseButton) && (
                        <div className="sticky top-0 z-10 flex shrink-0 items-start justify-between gap-3 border-b border-border-subtle bg-surface-3 px-4 py-3">
                            <div className="min-w-0 flex-1">
                                {title != null && (
                                    <h2 id={titleId} className="text-base font-semibold leading-snug text-text-primary">
                                        {title}
                                    </h2>
                                )}
                                {description != null && (
                                    <p className="mt-0.5 text-[13px] leading-snug text-text-secondary">
                                        {description}
                                    </p>
                                )}
                            </div>
                            {showCloseButton && (
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    sfx="none"
                                    aria-label="Close"
                                    onClick={handleRequestClose}
                                    className="shrink-0 -mr-1 -mt-0.5"
                                >
                                    <X className="size-4" aria-hidden="true" />
                                </Button>
                            )}
                        </div>
                    )}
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
