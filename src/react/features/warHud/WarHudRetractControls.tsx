import type { RefObject } from "react";
import { Redo2, Undo2 } from "lucide-react";
import {
    Lang_TextType,
    type SinglePlayerWars_War,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import type { ViewportMode } from "../../hooks/useViewportMode.ts";
import { Tooltip } from "../../primitives/Tooltip.tsx";
import { cn } from "../../utils/cn.ts";
import {
    getHudSurfaceEventHandlers,
    triggerSpwRedo,
    triggerSpwUndo,
} from "./warHudActions.ts";

export interface WarHudRetractControlsProps {
    readonly containerRef?: RefObject<HTMLDivElement | null>;
    readonly war: SinglePlayerWars_War.War;
    readonly canUndo: boolean;
    readonly canRedo: boolean;
    readonly mode: ViewportMode;
    readonly className?: string;
}

export function WarHudRetractControls({
    containerRef,
    war,
    canUndo,
    canRedo,
    mode,
    className,
}: WarHudRetractControlsProps) {
    const { t } = useLang();
    const handlers = getHudSurfaceEventHandlers();
    const isPortraitMobile = mode === "mobilePortrait";
    const isShortLandscape = mode === "mobileLandscapeShort";
    const isTouchMode = isPortraitMobile || isShortLandscape;

    const undoLabel = t(Lang_TextType.TextType.B0923);
    const redoLabel = t(Lang_TextType.TextType.B0924);

    const btnClassName = cn(
        "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-control border border-border-default bg-surface-2/95 text-text-primary",
        "transition-colors duration-[var(--tw-duration-fast)] hover:border-border-strong hover:bg-surface-3",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
        "disabled:cursor-not-allowed disabled:opacity-45",
        isTouchMode ? "size-9" : "size-8",
    );

    const undoButton = (
        <button
            type="button"
            data-war-hud-action="undo"
            aria-label={undoLabel}
            title={isTouchMode ? undoLabel : undefined}
            disabled={!canUndo}
            onClick={() => triggerSpwUndo(war)}
            className={btnClassName}
        >
            <Undo2 className="size-4 shrink-0" aria-hidden="true" />
        </button>
    );

    const redoButton = (
        <button
            type="button"
            data-war-hud-action="redo"
            aria-label={redoLabel}
            title={isTouchMode ? redoLabel : undefined}
            disabled={!canRedo}
            onClick={() => triggerSpwRedo(war)}
            className={btnClassName}
        >
            <Redo2 className="size-4 shrink-0" aria-hidden="true" />
        </button>
    );

    return (
        <div
            ref={containerRef}
            data-war-hud-retract="true"
            data-war-hud-retract-variant={mode}
            className={cn("pointer-events-none flex shrink-0", className)}
        >
            <div
                {...handlers}
                className={cn(
                    "tw-hud-surface pointer-events-auto inline-flex items-center rounded-panel",
                    isPortraitMobile ? "gap-1 p-1" : "gap-1.5 p-1.5",
                )}
            >
                {isTouchMode ? (
                    <>
                        {undoButton}
                        {redoButton}
                    </>
                ) : (
                    <>
                        <Tooltip content={undoLabel} side="top">
                            <span className="inline-flex">{undoButton}</span>
                        </Tooltip>
                        <Tooltip content={redoLabel} side="top">
                            <span className="inline-flex">{redoButton}</span>
                        </Tooltip>
                    </>
                )}
            </div>
        </div>
    );
}
