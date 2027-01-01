import { isValidElement, useRef, useState, type ReactElement, type ReactNode } from "react";
import { Popover as BasePopover } from "@base-ui/react/popover";
import { useModalBlocker } from "../hooks/useModalBlocker.ts";
import { useOverlayRegistration } from "../hooks/useOverlayRegistration.ts";
import { cn } from "../utils/cn.ts";
import { playUiSfx } from "../utils/sfx.ts";
import {
    getOverlayPortalContainer,
    stopCanvasMouseEvent,
    stopCanvasPointerEvent,
    stopCanvasWheelEvent,
} from "./OverlayPortal.tsx";

export interface PopoverProps {
    readonly trigger: ReactNode;
    readonly title?: ReactNode;
    readonly children: ReactNode;
    readonly side?: "top" | "right" | "bottom" | "left";
    readonly align?: "start" | "center" | "end";
    readonly blocking?: boolean;
    readonly overlayId?: string;
    readonly panelId?: string;
    readonly className?: string;
    readonly open?: boolean;
    readonly onOpenChange?: (open: boolean) => void;
}

export function Popover(props: PopoverProps) {
    const {
        trigger,
        title,
        children,
        side = "bottom",
        align = "start",
        blocking = false,
        overlayId,
        panelId,
        className,
        open,
        onOpenChange,
    } = props;

    const isControlled = open !== undefined;
    const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
    const isOpen = isControlled ? open : uncontrolledOpen;
    const actionsRef = useRef<BasePopover.Root.Actions | null>(null);
    const lastCloseEventRef = useRef<Event | null>(null);

    const requestClose = (): void => {
        if (actionsRef.current != null) {
            actionsRef.current.close();
            return;
        }
        if (!isControlled) {
            setUncontrolledOpen(false);
        }
        onOpenChange?.(false);
    };

    const handleBaseOpenChange = (
        nextOpen: boolean,
        eventDetails: BasePopover.Root.ChangeEventDetails,
    ): void => {
        if (
            blocking
            && !nextOpen
            && (eventDetails.reason === "outside-press")
            && (eventDetails.event?.type !== "click")
        ) {
            eventDetails.cancel();
            return;
        }

        if (!nextOpen) {
            lastCloseEventRef.current = eventDetails.event ?? null;
            if (blocking) {
                playUiSfx("cancel");
            }
        }

        if (!isControlled) {
            setUncontrolledOpen(nextOpen);
        }
        onOpenChange?.(nextOpen);
    };

    useModalBlocker(isOpen && blocking);
    useOverlayRegistration({
        open: isOpen && blocking,
        overlayId,
        panelId: panelId ?? "ReactPopover",
        blocking: true,
        dismissibleByEscape: true,
        scope: "route",
        onClose: () => {
            requestClose();
        },
    });

    const portalContainer = getOverlayPortalContainer();

    return (
        <BasePopover.Root
            actionsRef={actionsRef}
            modal={false}
            open={isControlled ? open : undefined}
            onOpenChange={handleBaseOpenChange}
        >
            {isValidElement(trigger) ? (
                <BasePopover.Trigger render={trigger as ReactElement} />
            ) : (
                <BasePopover.Trigger className="inline-flex items-center">
                    {trigger}
                </BasePopover.Trigger>
            )}
            <BasePopover.Portal container={portalContainer}>
                {blocking && (
                    <BasePopover.Backdrop
                        data-tw-popover-backdrop="true"
                        className="tw-react-root pointer-events-auto fixed inset-0 z-[calc(var(--tw-z-modal-root)+14)] touch-none bg-surface-scrim"
                        onPointerDown={stopCanvasPointerEvent}
                        onPointerUp={stopCanvasPointerEvent}
                        onMouseDown={stopCanvasMouseEvent}
                        onMouseUp={stopCanvasMouseEvent}
                        onWheel={stopCanvasWheelEvent}
                        onClick={event => {
                            event.stopPropagation();
                            if (lastCloseEventRef.current === event.nativeEvent) {
                                return;
                            }
                            requestClose();
                        }}
                    />
                )}
                <BasePopover.Positioner
                    side={side}
                    align={align}
                    sideOffset={6}
                    className="tw-react-root z-[calc(var(--tw-z-modal-root)+15)] outline-none"
                >
                    <BasePopover.Popup
                        aria-modal={blocking ? "true" : undefined}
                        onPointerDown={stopCanvasPointerEvent}
                        onPointerUp={stopCanvasPointerEvent}
                        onMouseDown={stopCanvasMouseEvent}
                        onMouseUp={stopCanvasMouseEvent}
                        onClick={stopCanvasMouseEvent}
                        onWheel={stopCanvasWheelEvent}
                        className={cn(
                            "pointer-events-auto max-w-xs rounded-panel border border-border-strong bg-surface-3 p-3 text-text-primary shadow-xl outline-none",
                            className,
                        )}
                    >
                        {title != null && (
                            <BasePopover.Title className="mb-1.5 text-[13px] font-semibold leading-snug text-text-primary">
                                {title}
                            </BasePopover.Title>
                        )}
                        <div className="text-[13px] leading-snug text-text-secondary">{children}</div>
                    </BasePopover.Popup>
                </BasePopover.Positioner>
            </BasePopover.Portal>
        </BasePopover.Root>
    );
}
