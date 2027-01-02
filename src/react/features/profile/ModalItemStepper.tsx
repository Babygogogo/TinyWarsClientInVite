import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AppSessions_NavigationStore, Lang_TextType } from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { Button } from "../../primitives/Button.tsx";
import { cn } from "../../utils/cn.ts";
import { playUiSfx } from "../../utils/sfx.ts";

export interface ModalItemStepperProps {
    readonly currentIndex: number;
    readonly totalCount: number;
    readonly onPrev: () => void;
    readonly onNext: () => void;
    readonly prevLabel?: string;
    readonly nextLabel?: string;
    readonly className?: string;
}

export function ModalItemStepper({
    currentIndex,
    totalCount,
    onPrev,
    onNext,
    prevLabel,
    nextLabel,
    className,
}: ModalItemStepperProps) {
    const { t } = useLang();
    const resolvedPrevLabel = prevLabel ?? t(Lang_TextType.TextType.B1029);
    const resolvedNextLabel = nextLabel ?? t(Lang_TextType.TextType.B1030);

    const hasItems = totalCount > 0;
    const clampedIndex = hasItems ? Math.max(0, Math.min(totalCount - 1, currentIndex)) : -1;
    const hasPrev = hasItems && (clampedIndex > 0);
    const hasNext = hasItems && (clampedIndex < totalCount - 1);
    const counterText = hasItems ? `${clampedIndex + 1} / ${totalCount}` : "0 / 0";

    return (
        <div
            data-modal-item-stepper="true"
            className={cn("mr-auto flex items-center gap-1.5", className)}
        >
            <Button
                type="button"
                variant="secondary"
                size="icon"
                data-stepper-action="prev"
                aria-label={resolvedPrevLabel}
                title={resolvedPrevLabel}
                disabled={!hasPrev}
                onClick={onPrev}
            >
                <ChevronLeft className="size-4" aria-hidden="true" />
            </Button>
            <span
                data-stepper-counter="true"
                className="tw-tabular px-1 font-mono text-xs text-text-secondary"
            >
                {counterText}
            </span>
            <Button
                type="button"
                variant="secondary"
                size="icon"
                data-stepper-action="next"
                aria-label={resolvedNextLabel}
                title={resolvedNextLabel}
                disabled={!hasNext}
                onClick={onNext}
            >
                <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
        </div>
    );
}

export interface UseModalStepperShortcutsOptions {
    readonly enabled: boolean;
    readonly panelId: string;
    readonly canPrev: boolean;
    readonly canNext: boolean;
    readonly onPrev: () => void;
    readonly onNext: () => void;
}

function _isInteractiveKeyboardTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) {
        return false;
    }
    if (target.isContentEditable) {
        return true;
    }
    const tagName = target.tagName;
    if ((tagName === "INPUT") || (tagName === "TEXTAREA") || (tagName === "SELECT")) {
        return true;
    }
    return target.closest("[contenteditable='true'], [role='listbox'], [role='combobox'], [role='menu'], [role='slider'], [role='tablist']") != null;
}

export function useModalStepperShortcuts({
    enabled,
    panelId,
    canPrev,
    canNext,
    onPrev,
    onNext,
}: UseModalStepperShortcutsOptions): void {
    const stateRef = useRef({ canPrev, canNext, onPrev, onNext });
    stateRef.current = { canPrev, canNext, onPrev, onNext };

    useEffect(() => {
        if ((!enabled) || (typeof window === "undefined")) {
            return;
        }

        const handleKeyDown = (event: KeyboardEvent): void => {
            if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
                return;
            }
            if ((event.key !== "ArrowLeft") && (event.key !== "ArrowRight")) {
                return;
            }
            const stack = AppSessions_NavigationStore.getOverlayStack();
            const topOverlay = stack.length > 0 ? stack[stack.length - 1] : null;
            if (topOverlay?.panelId !== panelId) {
                return;
            }
            if (_isInteractiveKeyboardTarget(event.target)) {
                return;
            }

            if (event.key === "ArrowLeft") {
                if (stateRef.current.canPrev) {
                    event.preventDefault();
                    playUiSfx("neutral");
                    stateRef.current.onPrev();
                }
                return;
            }

            if (stateRef.current.canNext) {
                event.preventDefault();
                playUiSfx("neutral");
                stateRef.current.onNext();
            }
        };

        window.addEventListener("keydown", handleKeyDown, false);
        return () => {
            window.removeEventListener("keydown", handleKeyDown, false);
        };
    }, [enabled, panelId]);
}
