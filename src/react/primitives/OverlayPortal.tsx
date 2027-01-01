import type { PointerEvent, ReactNode, WheelEvent } from "react";
import { createPortal } from "react-dom";
import { Stages_DomHost } from "../../internal.ts";

export function getOverlayPortalContainer(): HTMLElement | null {
    if (typeof document === "undefined") {
        return null;
    }
    return Stages_DomHost.getModalRoot() ?? document.body ?? null;
}

export function stopCanvasPointerEvent(event: PointerEvent<HTMLElement>): void {
    event.stopPropagation();
}

export function stopCanvasWheelEvent(event: WheelEvent<HTMLElement>): void {
    event.stopPropagation();
}

export interface OverlayPortalProps {
    readonly children: ReactNode;
}

export function OverlayPortal({ children }: OverlayPortalProps) {
    const container = getOverlayPortalContainer();
    if (container == null) {
        return null;
    }
    return createPortal(children, container);
}
