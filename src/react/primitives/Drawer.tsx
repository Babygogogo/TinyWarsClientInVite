import { useId, type ReactNode } from "react";
import { X } from "lucide-react";
import type { AppSessions_NavigationTypes } from "../../internal.ts";
import { useModalBlocker } from "../hooks/useModalBlocker.ts";
import { useOverlayRegistration } from "../hooks/useOverlayRegistration.ts";
import { cn } from "../utils/cn.ts";
import { playUiSfx } from "../utils/sfx.ts";
import { Button } from "./Button.tsx";
import { OverlayPortal, stopCanvasPointerEvent, stopCanvasWheelEvent } from "./OverlayPortal.tsx";

export interface DrawerProps {
    readonly open: boolean;
    readonly onClose: (reason?: AppSessions_NavigationTypes.OverlayCloseReason) => void;
    readonly title?: ReactNode;
    readonly footer?: ReactNode;
    readonly children?: ReactNode;
    readonly side?: "right" | "left";
    readonly blocking?: boolean;
    readonly dismissibleByEscape?: boolean;
    readonly closeOnScrimClick?: boolean;
    readonly widthClassName?: string;
    readonly overlayId?: string;
    readonly panelId?: string;
    readonly scope?: AppSessions_NavigationTypes.OverlayScope;
    readonly layer?: number;
    readonly preserveOnLoginReset?: boolean;
    readonly className?: string;
    readonly bodyClassName?: string;
}

export function Drawer(props: DrawerProps) {
    const {
        open,
        onClose,
        title,
        footer,
        children,
        side = "right",
        blocking = true,
        dismissibleByEscape = true,
        closeOnScrimClick = true,
        widthClassName = "w-full sm:w-[25rem]",
        overlayId,
        panelId = "ReactDrawer",
        scope = "route",
        layer = 0,
        preserveOnLoginReset = false,
        className,
        bodyClassName,
    } = props;

    const titleId = useId();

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
                data-tw-overlay="drawer"
                data-blocking={blocking ? "true" : "false"}
                data-side={side}
                className={cn(
                    "tw-react-root fixed inset-0 flex",
                    side === "right" ? "justify-end" : "justify-start",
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
                <aside
                    role="dialog"
                    aria-modal={blocking ? "true" : undefined}
                    aria-labelledby={title != null ? titleId : undefined}
                    onPointerDown={stopCanvasPointerEvent}
                    onWheel={stopCanvasWheelEvent}
                    className={cn(
                        "pointer-events-auto flex h-[100dvh] flex-col bg-surface-3 text-text-primary shadow-2xl",
                        side === "right"
                            ? "border-l border-border-strong pr-[var(--tw-safe-right)]"
                            : "border-r border-border-strong pl-[var(--tw-safe-left)]",
                        "pt-[var(--tw-safe-top)] pb-[var(--tw-safe-bottom)]",
                        "transition-[transform,opacity] duration-[var(--tw-duration-fast)]",
                        widthClassName,
                        className,
                    )}
                >
                    <div className="sticky top-0 z-10 flex shrink-0 items-center justify-between gap-2 border-b border-border-subtle bg-surface-3 px-4 py-3">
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
                </aside>
            </div>
        </OverlayPortal>
    );
}
