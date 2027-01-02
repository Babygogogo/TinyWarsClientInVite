import { useCallback, useEffect, useRef, useState } from "react";
import {
    Graphics_Constants,
    Helpers_ImageSource,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    VisualAssets_ColorTokens,
} from "../../../internal.ts";
import type { ActiveBeginTurnEntry } from "../../bridge/ReactWarUiBridge.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useModalBlocker } from "../../hooks/useModalBlocker.ts";
import { useOverlayRegistration } from "../../hooks/useOverlayRegistration.ts";
import { OverlayPortal, stopCanvasMouseEvent, stopCanvasPointerEvent, stopCanvasWheelEvent } from "../../primitives/OverlayPortal.tsx";
import { SpriteIcon } from "../../primitives/SpriteIcon.tsx";
import { cn } from "../../utils/cn.ts";

const ENTER_MS = 250;
const HOLD_MS = 1500;
const EXIT_MS = 200;
const REDUCED_HOLD_MS = 1500;

function _prefersReducedMotion(): boolean {
    if ((typeof window === "undefined") || (typeof window.matchMedia !== "function")) {
        return false;
    }
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export interface WarBeginTurnBannerProps {
    readonly entry: ActiveBeginTurnEntry;
    readonly onFinish: (id: number) => void;
}

export function WarBeginTurnBanner({ entry, onFinish }: WarBeginTurnBannerProps) {
    const { t } = useLang();
    const { id, options } = entry;
    const [phase, setPhase] = useState<"enter" | "hold" | "exit">("enter");
    const finishedRef = useRef(false);
    const timersRef = useRef<number[]>([]);
    const onFinishRef = useRef(onFinish);
    onFinishRef.current = onFinish;

    const clearTimers = (): void => {
        for (const timerId of timersRef.current) {
            window.clearTimeout(timerId);
        }
        timersRef.current = [];
    };

    const finishOnce = useCallback((playSkipSfx: boolean): void => {
        if (finishedRef.current) {
            return;
        }
        finishedRef.current = true;
        clearTimers();
        if (playSkipSfx) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        }
        onFinishRef.current(id);
    }, [id]);

    const handleSkip = useCallback((): void => {
        finishOnce(true);
    }, [finishOnce]);

    useModalBlocker(true);
    useOverlayRegistration({
        open: true,
        overlayId: `war-begin-turn-${id}`,
        panelId: "BwBeginTurnPanel",
        blocking: true,
        dismissibleByEscape: true,
        scope: "route",
        layer: Graphics_Constants.DisplayLayerId.Hud1,
        onClose: handleSkip,
    });

    useEffect(() => {
        const reduced = _prefersReducedMotion();
        if (reduced) {
            setPhase("hold");
            timersRef.current.push(window.setTimeout(() => {
                finishOnce(false);
            }, REDUCED_HOLD_MS));
        } else {
            const rafId = window.requestAnimationFrame(() => {
                setPhase("hold");
            });
            timersRef.current.push(window.setTimeout(() => {
                setPhase("exit");
                timersRef.current.push(window.setTimeout(() => {
                    finishOnce(false);
                }, EXIT_MS));
            }, ENTER_MS + HOLD_MS));

            return () => {
                window.cancelAnimationFrame(rafId);
                clearTimers();
            };
        }

        return () => {
            clearTimers();
        };
    }, [finishOnce]);

    useEffect(() => {
        if (typeof window === "undefined") {
            return;
        }
        const onKeyDown = (event: KeyboardEvent): void => {
            if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) {
                return;
            }
            if ((event.key === "Control") || (event.key === "Shift") || (event.key === "Alt") || (event.key === "Meta")) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            handleSkip();
        };
        window.addEventListener("keydown", onKeyDown, true);
        return () => {
            window.removeEventListener("keydown", onKeyDown, true);
        };
    }, [handleSkip]);

    const skinVars = VisualAssets_ColorTokens.getForceSkinCssVars(options.unitAndTileSkinId);
    const frameSpriteKey = Helpers_ImageSource.getCoHeadFrame(options.unitAndTileSkinId);
    const coHeadKey = Helpers_ImageSource.getCoHead(options.gameConfig, options.coId);
    const forceName = Lang_Utils.getPlayerForceName(options.playerIndex);
    const teamName = Lang_Utils.getPlayerTeamName(options.teamIndex);

    return (
        <OverlayPortal>
            <div
                role="dialog"
                aria-modal="true"
                aria-label={t(Lang_TextType.TextType.B0679)}
                data-war-begin-turn="true"
                data-panel-id="BwBeginTurnPanel"
                data-phase={phase}
                onPointerDown={stopCanvasPointerEvent}
                onPointerUp={stopCanvasPointerEvent}
                onMouseDown={stopCanvasMouseEvent}
                onMouseUp={stopCanvasMouseEvent}
                onWheel={stopCanvasWheelEvent}
                onClick={event => {
                    stopCanvasMouseEvent(event);
                    handleSkip();
                }}
                className="tw-react-root pointer-events-auto fixed inset-0 z-[33] flex cursor-pointer items-center justify-center bg-surface-scrim/60 p-4 select-none"
            >
                <div
                    style={{
                        ...skinVars,
                        borderColor: "var(--tw-skin-border)",
                        borderLeftColor: "var(--tw-skin-primary)",
                        backgroundColor: "var(--tw-surface-hud)",
                    }}
                    className={cn(
                        "flex w-full max-w-sm items-center gap-3.5 rounded-panel border border-l-4 px-4 py-3 shadow-2xl",
                        "transition-[opacity,transform] duration-[var(--tw-duration-ceremony)] ease-out",
                        phase === "enter" && "opacity-0 -translate-x-6",
                        phase === "hold" && "opacity-100 translate-x-0",
                        phase === "exit" && "opacity-0 translate-x-6",
                    )}
                >
                    <div
                        style={{ borderColor: "var(--tw-skin-border)" }}
                        className="relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-control border bg-surface-1"
                    >
                        <SpriteIcon
                            spriteKey={frameSpriteKey}
                            width={80}
                            height={80}
                            pixelated={false}
                            className="absolute inset-0 h-full w-full border-0 bg-transparent"
                        />
                        {coHeadKey != null && (
                            <SpriteIcon
                                spriteKey={coHeadKey}
                                width={76}
                                height={76}
                                pixelated={false}
                                className="relative z-10 h-full w-full border-0 bg-transparent"
                            />
                        )}
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="text-xs font-medium text-text-secondary">
                            {`${forceName} (${teamName})`}
                        </span>
                        <span className="truncate text-base font-semibold text-text-primary">
                            {options.nickname}
                        </span>
                        <span className="text-sm font-bold text-accent-gold">
                            {t(Lang_TextType.TextType.B0679)}
                        </span>
                    </div>
                </div>
            </div>
        </OverlayPortal>
    );
}
