import { isValidElement, type ReactElement, type ReactNode } from "react";
import { Popover as BasePopover } from "@base-ui/react/popover";
import { cn } from "../utils/cn.ts";
import { getOverlayPortalContainer, stopCanvasPointerEvent, stopCanvasWheelEvent } from "./OverlayPortal.tsx";

export interface PopoverProps {
    readonly trigger: ReactNode;
    readonly title?: ReactNode;
    readonly children: ReactNode;
    readonly side?: "top" | "right" | "bottom" | "left";
    readonly align?: "start" | "center" | "end";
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
        className,
        open,
        onOpenChange,
    } = props;

    const portalContainer = getOverlayPortalContainer();

    return (
        <BasePopover.Root modal={false} open={open} onOpenChange={onOpenChange}>
            {isValidElement(trigger) ? (
                <BasePopover.Trigger render={trigger as ReactElement} />
            ) : (
                <BasePopover.Trigger className="inline-flex items-center">
                    {trigger}
                </BasePopover.Trigger>
            )}
            <BasePopover.Portal container={portalContainer}>
                <BasePopover.Positioner
                    side={side}
                    align={align}
                    sideOffset={6}
                    className="tw-react-root z-[calc(var(--tw-z-modal-root)+15)] outline-none"
                >
                    <BasePopover.Popup
                        onPointerDown={stopCanvasPointerEvent}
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
