import { useCallback, useEffect, useRef, useState } from "react";
import {
    Graphics_Constants,
    Lang_TextType,
    Sounds_Constants,
    Sounds_SoundPlayer,
} from "../../../internal.ts";
import type { ActiveCaptureProgressEntry } from "../../bridge/ReactWarUiBridge.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useModalBlocker } from "../../hooks/useModalBlocker.ts";
import { useOverlayRegistration } from "../../hooks/useOverlayRegistration.ts";
import { OverlayPortal, stopCanvasMouseEvent, stopCanvasPointerEvent, stopCanvasWheelEvent } from "../../primitives/OverlayPortal.tsx";

const LEAD_IN_MS = 250;
const ANIMATE_MS = 250;
const HOLD_MS = 500;
const REDUCED_HOLD_MS = 350;

function _prefersReducedMotion(): boolean {
    if ((typeof window === "undefined") || (typeof window.matchMedia !== "function")) {
        return false;
    }
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export interface WarCaptureProgressOverlayProps {
    readonly entry: ActiveCaptureProgressEntry;
    readonly onFinish: (id: number) => void;
}

export function WarCaptureProgressOverlay({ entry, onFinish }: WarCaptureProgressOverlayProps) {
    const { t } = useLang();
    const { id, options } = entry;
    const maxValue = Math.max(1, options.maxValue);
    const startValue = Math.max(0, Math.min(maxValue, options.currentValue));
    const targetValue = Math.max(0, Math.min(maxValue, options.newValue));

    const [displayValue, setDisplayValue] = useState(startValue);
    const finishedRef = useRef(false);
    const timersRef = useRef<number[]>([]);
    const rafRef = useRef<number | null>(null);
    const onFinishRef = useRef(onFinish);
    onFinishRef.current = onFinish;

    const clearScheduled = (): void => {
        for (const timerId of timersRef.current) {
            window.clearTimeout(timerId);
        }
        timersRef.current = [];
        if (rafRef.current != null) {
            window.cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
        }
    };

    const finishOnce = useCallback((wasSkipped: boolean): void => {
        if (finishedRef.current) {
            return;
        }
        finishedRef.current = true;
        clearScheduled();
        if (wasSkipped) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        } else if (options.newValue >= options.maxValue) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.Capture);
        }
        onFinishRef.current(id);
    }, [id, options.newValue, options.maxValue]);

    const handleSkip = useCallback((): void => {
        finishOnce(true);
    }, [finishOnce]);

    useModalBlocker(true);
    useOverlayRegistration({
        open: true,
        overlayId: `war-capture-progress-${id}`,
        panelId: "BwCaptureProgressPanel",
        blocking: true,
        dismissibleByEscape: true,
        scope: "route",
        layer: Graphics_Constants.DisplayLayerId.Hud1,
        onClose: handleSkip,
    });

    useEffect(() => {
        const reduced = _prefersReducedMotion();
        if (reduced) {
            setDisplayValue(targetValue);
            timersRef.current.push(window.setTimeout(() => {
                finishOnce(false);
            }, REDUCED_HOLD_MS));
            return () => {
                clearScheduled();
            };
        }

        timersRef.current.push(window.setTimeout(() => {
            const animStart = performance.now();
            const tick = (now: number): void => {
                const elapsed = now - animStart;
                const progress = Math.min(1, Math.max(0, elapsed / ANIMATE_MS));
                setDisplayValue(startValue + (targetValue - startValue) * progress);
                if (progress < 1) {
                    rafRef.current = window.requestAnimationFrame(tick);
                    return;
                }
                rafRef.current = null;
                setDisplayValue(targetValue);
                timersRef.current.push(window.setTimeout(() => {
                    finishOnce(false);
                }, HOLD_MS));
            };
            rafRef.current = window.requestAnimationFrame(tick);
        }, LEAD_IN_MS));

        return () => {
            clearScheduled();
        };
    }, [startValue, targetValue, finishOnce]);

    useEffect(() => {
        if (typeof window === "undefined") {
            return;
        }
        const onKeyDown = (event: KeyboardEvent): void => {
            if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey) {
                return;
            }
            if (
                (event.key === "Enter")
                || (event.key === " ")
                || (event.key === "Escape")
                || (event.key.toUpperCase() === "J")
                || (event.key.toUpperCase() === "K")
            ) {
                event.preventDefault();
                event.stopPropagation();
                handleSkip();
            }
        };
        window.addEventListener("keydown", onKeyDown, true);
        return () => {
            window.removeEventListener("keydown", onKeyDown, true);
        };
    }, [handleSkip]);

    const ratioPct = Math.max(0, Math.min(100, (displayValue / maxValue) * 100));
    const roundedDisplay = Math.round(displayValue);

    return (
        <OverlayPortal>
            <div
                role="dialog"
                aria-modal="true"
                aria-label={t(Lang_TextType.TextType.B1221)}
                data-war-capture-progress="true"
                data-panel-id="BwCaptureProgressPanel"
                onPointerDown={stopCanvasPointerEvent}
                onPointerUp={stopCanvasPointerEvent}
                onMouseDown={stopCanvasMouseEvent}
                onMouseUp={stopCanvasMouseEvent}
                onWheel={stopCanvasWheelEvent}
                onClick={event => {
                    stopCanvasMouseEvent(event);
                    handleSkip();
                }}
                className="tw-react-root pointer-events-auto fixed inset-0 z-[33] flex cursor-pointer items-center justify-center bg-surface-scrim/50 p-4 select-none"
            >
                <div className="tw-hud-surface flex w-full max-w-xs flex-col gap-2 rounded-panel px-4 py-3 shadow-2xl">
                    <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-text-secondary">
                            {t(Lang_TextType.TextType.B1221)}
                        </span>
                        <span
                            data-capture-progress-value="true"
                            className="tw-tabular font-mono font-semibold text-accent-gold"
                        >
                            {`${roundedDisplay} / ${options.maxValue}`}
                        </span>
                    </div>
                    <div
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={options.maxValue}
                        aria-valuenow={roundedDisplay}
                        className="h-3.5 w-full overflow-hidden rounded-control border border-border-default bg-surface-0"
                    >
                        <div
                            data-capture-progress-fill="true"
                            style={{ transform: `scaleX(${ratioPct / 100})`, transformOrigin: "left center" }}
                            className="h-full w-full bg-accent-gold"
                        />
                    </div>
                </div>
            </div>
        </OverlayPortal>
    );
}
