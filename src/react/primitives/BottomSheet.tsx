import { useId, type ReactNode } from "react";
import type { AppSessions_NavigationTypes } from "../../internal.ts";
import { useModalBlocker } from "../hooks/useModalBlocker.ts";
import { useOverlayRegistration } from "../hooks/useOverlayRegistration.ts";
import { useViewportMode } from "../hooks/useViewportMode.ts";
import { cn } from "../utils/cn.ts";
import { playUiSfx } from "../utils/sfx.ts";
import { Drawer } from "./Drawer.tsx";
import { Modal, type ModalSize } from "./Modal.tsx";
import { OverlayFooter, OverlayHeader, getOverlayBodyClassName } from "./OverlayChrome.tsx";
import { OverlayPortal, useOverlayScrim } from "./OverlayPortal.tsx";

export interface BottomSheetProps {
    readonly open: boolean;
    readonly onClose: (reason?: AppSessions_NavigationTypes.OverlayCloseReason) => void;
    readonly title?: ReactNode;
    readonly description?: ReactNode;
    readonly headerActions?: ReactNode;
    readonly footer?: ReactNode;
    readonly children?: ReactNode;
    readonly fullscreen?: boolean;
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

export function BottomSheet(props: BottomSheetProps) {
    const {
        open,
        onClose,
        title,
        description,
        headerActions,
        footer,
        children,
        fullscreen = false,
        blocking = true,
        dismissibleByEscape = true,
        closeOnScrimClick = true,
        showCloseButton = true,
        overlayId,
        panelId = "ReactBottomSheet",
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
                data-tw-overlay="bottom-sheet"
                data-viewport-mode={mode}
                className={cn(
                    "tw-react-root fixed inset-0 flex justify-center",
                    (isShortLandscape || fullscreen) ? "items-center" : "items-end",
                    isShortLandscape && "pl-[calc(var(--tw-safe-left)+0.75rem)] pr-[calc(var(--tw-safe-right)+0.75rem)] pt-[calc(var(--tw-safe-top)+0.5rem)] pb-[calc(var(--tw-safe-bottom)+0.5rem)]",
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
                <div
                    role="dialog"
                    data-panel-id={panelId}
                    data-tw-modal-compact={isShortLandscape ? "true" : undefined}
                    aria-modal={blocking ? "true" : undefined}
                    aria-labelledby={title != null ? titleId : undefined}
                    {...dialogHandlers}
                    className={cn(
                        "relative z-10 pointer-events-auto flex w-full flex-col overflow-hidden bg-surface-3 text-text-primary shadow-2xl",
                        "border-border-strong transition-[transform,opacity] duration-[var(--tw-duration-fast)]",
                        fullscreen && !isShortLandscape
                            ? "h-[100dvh] pt-[var(--tw-safe-top)] pb-[var(--tw-safe-bottom)] border-0"
                            : isShortLandscape
                                ? "max-h-[94dvh] max-w-3xl rounded-panel border"
                                : "max-h-[85dvh] rounded-t-panel border-t border-x pb-[var(--tw-safe-bottom)]",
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
    readonly headerActions?: ReactNode;
    readonly footer?: ReactNode;
    readonly children?: ReactNode;
    readonly desktopVariant?: "modal" | "drawer";
    readonly mobileVariant?: "sheet" | "fullscreen";
    readonly size?: ModalSize;
    readonly blocking?: boolean;
    readonly dismissibleByEscape?: boolean;
    readonly closeOnScrimClick?: boolean;
    readonly showCloseButton?: boolean;
    readonly className?: string;
    readonly containerClassName?: string;
    readonly bodyClassName?: string;
    readonly closeButtonLabel?: string;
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

    return <Modal {...shared} size={size} />;
}
