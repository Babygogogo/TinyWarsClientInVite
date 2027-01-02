import { useId, type ReactNode } from "react";
import type { AppSessions_NavigationTypes } from "../../internal.ts";
import { useModalBlocker } from "../hooks/useModalBlocker.ts";
import { useOverlayRegistration } from "../hooks/useOverlayRegistration.ts";
import { useViewportMode } from "../hooks/useViewportMode.ts";
import { cn } from "../utils/cn.ts";
import { playUiSfx } from "../utils/sfx.ts";
import { OverlayFooter, OverlayHeader, getOverlayBodyClassName } from "./OverlayChrome.tsx";
import { OverlayPortal, useOverlayScrim } from "./OverlayPortal.tsx";

export interface DrawerProps {
    readonly open: boolean;
    readonly onClose: (reason?: AppSessions_NavigationTypes.OverlayCloseReason) => void;
    readonly title?: ReactNode;
    readonly description?: ReactNode;
    readonly headerActions?: ReactNode;
    readonly footer?: ReactNode;
    readonly children?: ReactNode;
    readonly side?: "right" | "left";
    readonly blocking?: boolean;
    readonly dismissibleByEscape?: boolean;
    readonly closeOnScrimClick?: boolean;
    readonly showCloseButton?: boolean;
    readonly widthClassName?: string;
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

export function Drawer(props: DrawerProps) {
    const {
        open,
        onClose,
        title,
        description,
        headerActions,
        footer,
        children,
        side = "right",
        blocking = true,
        dismissibleByEscape = true,
        closeOnScrimClick = true,
        showCloseButton = true,
        widthClassName = "w-full sm:w-[25rem]",
        overlayId,
        panelId = "ReactDrawer",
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

    const handleRequestClose = (): void => {
        playUiSfx("cancel");
        onClose("close");
    };

    const { scrimRef, containerHandlers, dialogHandlers } = useOverlayScrim({
        open,
        blocking,
        canDismissOnScrimClick: blocking && closeOnScrimClick && dismissibleByEscape,
        onDismiss: handleRequestClose,
    });

    if (!open) {
        return null;
    }

    return (
        <OverlayPortal>
            <div
                data-tw-overlay="drawer"
                data-viewport-mode={mode}
                data-blocking={blocking ? "true" : "false"}
                data-side={side}
                className={cn(
                    "tw-react-root fixed inset-0 flex",
                    side === "right" ? "justify-end" : "justify-start",
                    blocking ? "pointer-events-auto" : "pointer-events-none",
                    containerClassName ?? "z-30",
                )}
                {...containerHandlers}
            >
                {blocking && (
                    <div
                        ref={scrimRef}
                        data-tw-overlay-scrim="true"
                        aria-hidden="true"
                        className="pointer-events-auto absolute inset-0 touch-none bg-surface-scrim"
                    />
                )}
                <aside
                    role="dialog"
                    data-panel-id={panelId}
                    data-tw-modal-compact={isShortLandscape ? "true" : undefined}
                    aria-modal={blocking ? "true" : undefined}
                    aria-labelledby={title != null ? titleId : undefined}
                    {...dialogHandlers}
                    className={cn(
                        "relative z-10 pointer-events-auto flex h-[100dvh] flex-col bg-surface-3 text-text-primary shadow-2xl",
                        side === "right"
                            ? "border-l border-border-strong pr-[var(--tw-safe-right)]"
                            : "border-r border-border-strong pl-[var(--tw-safe-left)]",
                        "pt-[var(--tw-safe-top)] pb-[var(--tw-safe-bottom)]",
                        "transition-[transform,opacity] duration-[var(--tw-duration-fast)]",
                        widthClassName,
                        className,
                    )}
                >
                    <OverlayHeader
                        title={title}
                        description={description}
                        titleId={titleId}
                        headerActions={headerActions}
                        showCloseButton={showCloseButton}
                        closeButtonLabel={closeButtonLabel}
                        onClose={handleRequestClose}
                        isShortLandscape={isShortLandscape}
                    />
                    <div className={getOverlayBodyClassName(isShortLandscape, bodyClassName)}>
                        {children}
                    </div>
                    <OverlayFooter footer={footer} isShortLandscape={isShortLandscape} />
                </aside>
            </div>
        </OverlayPortal>
    );
}
