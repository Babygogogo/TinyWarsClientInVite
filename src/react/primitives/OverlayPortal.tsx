import { useEffect, useRef, type MouseEvent, type PointerEvent, type ReactNode, type WheelEvent } from "react";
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

export function stopCanvasMouseEvent(event: MouseEvent<HTMLElement>): void {
    event.stopPropagation();
}

export function stopCanvasWheelEvent(event: WheelEvent<HTMLElement>): void {
    event.stopPropagation();
}

export interface UseOverlayScrimOptions {
    readonly open: boolean;
    readonly blocking: boolean;
    readonly canDismissOnScrimClick: boolean;
    readonly onDismiss: () => void;
}

export function useOverlayScrim(options: UseOverlayScrimOptions) {
    const { open, blocking, canDismissOnScrimClick, onDismiss } = options;
    const scrimRef = useRef<HTMLDivElement | null>(null);
    const pressStartTargetRef = useRef<"scrim" | "content" | null>(null);
    const pressEndTargetRef = useRef<"scrim" | "content" | null>(null);

    useEffect(() => {
        if (!open) {
            pressStartTargetRef.current = null;
            pressEndTargetRef.current = null;
        }
    }, [open]);

    const isScrimTarget = (target: EventTarget, currentTarget: EventTarget): boolean => (
        (target === currentTarget) || ((scrimRef.current != null) && (target === scrimRef.current))
    );

    const containerHandlers = {
        onPointerDownCapture: (event: PointerEvent<HTMLElement>): void => {
            if (!blocking) {
                return;
            }
            if ((event.pointerType === "mouse") && (event.button !== 0)) {
                pressStartTargetRef.current = "content";
                pressEndTargetRef.current = null;
                return;
            }
            pressStartTargetRef.current = isScrimTarget(event.target, event.currentTarget) ? "scrim" : "content";
            pressEndTargetRef.current = null;
        },
        onPointerUpCapture: (event: PointerEvent<HTMLElement>): void => {
            if (!blocking) {
                return;
            }
            pressEndTargetRef.current = isScrimTarget(event.target, event.currentTarget) ? "scrim" : "content";
        },
        onPointerCancelCapture: (): void => {
            pressStartTargetRef.current = null;
            pressEndTargetRef.current = null;
        },
        onMouseDownCapture: (event: MouseEvent<HTMLElement>): void => {
            if (!blocking) {
                return;
            }
            if (pressStartTargetRef.current == null) {
                if (event.button !== 0) {
                    pressStartTargetRef.current = "content";
                    pressEndTargetRef.current = null;
                } else {
                    pressStartTargetRef.current = isScrimTarget(event.target, event.currentTarget) ? "scrim" : "content";
                    pressEndTargetRef.current = null;
                }
            }
        },
        onMouseUpCapture: (event: MouseEvent<HTMLElement>): void => {
            if (!blocking) {
                return;
            }
            if (pressEndTargetRef.current == null) {
                pressEndTargetRef.current = isScrimTarget(event.target, event.currentTarget) ? "scrim" : "content";
            }
        },
        onPointerDown: (event: PointerEvent<HTMLElement>): void => {
            if (blocking) {
                stopCanvasPointerEvent(event);
            }
        },
        onPointerUp: (event: PointerEvent<HTMLElement>): void => {
            if (blocking) {
                stopCanvasPointerEvent(event);
            }
        },
        onMouseDown: (event: MouseEvent<HTMLElement>): void => {
            if (blocking) {
                stopCanvasMouseEvent(event);
            }
        },
        onMouseUp: (event: MouseEvent<HTMLElement>): void => {
            if (blocking) {
                stopCanvasMouseEvent(event);
            }
        },
        onClick: (event: MouseEvent<HTMLElement>): void => {
            if (blocking) {
                stopCanvasMouseEvent(event);
            }
            const startTarget = pressStartTargetRef.current;
            const endTarget = pressEndTargetRef.current;
            pressStartTargetRef.current = null;
            pressEndTargetRef.current = null;
            if (
                blocking
                && canDismissOnScrimClick
                && (event.button === 0)
                && isScrimTarget(event.target, event.currentTarget)
                && (startTarget !== "content")
                && (endTarget !== "content")
            ) {
                onDismiss();
            }
        },
        onWheel: blocking ? stopCanvasWheelEvent : undefined,
    };

    const dialogHandlers = {
        onPointerDown: stopCanvasPointerEvent,
        onPointerUp: stopCanvasPointerEvent,
        onMouseDown: stopCanvasMouseEvent,
        onMouseUp: stopCanvasMouseEvent,
        onClick: blocking ? undefined : stopCanvasMouseEvent,
        onWheel: stopCanvasWheelEvent,
    };

    return {
        scrimRef,
        containerHandlers,
        dialogHandlers,
    };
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
