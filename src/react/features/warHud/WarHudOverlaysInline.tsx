import { Check } from "lucide-react";
import {
    type AppSessions_WarHudStore,
    Lang_TextType,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { cn } from "../../utils/cn.ts";
import {
    getHudSurfaceEventHandlers,
    toggleIgnoreAlly,
    toggleIgnoreEnemy,
    type SupportedActiveWarEntry,
} from "./warHudActions.ts";

export interface WarHudOverlaysInlineProps {
    readonly entry: SupportedActiveWarEntry;
    readonly persistentTextLines: readonly string[];
    readonly actionPlanner: AppSessions_WarHudStore.WarHudActionPlannerSlice | null;
    readonly showIgnorePill: boolean;
}

export function WarHudOverlaysInline({
    entry,
    persistentTextLines,
    actionPlanner,
    showIgnorePill,
}: WarHudOverlaysInlineProps) {
    const { t } = useLang();
    const handlers = getHudSurfaceEventHandlers();
    const showIgnore = showIgnorePill && !!(actionPlanner?.showIgnoreAlly || actionPlanner?.showIgnoreEnemy);

    if ((persistentTextLines.length === 0) && !showIgnore) {
        return null;
    }

    return (
        <div className="pointer-events-none flex flex-col items-center gap-1.5 px-3 pt-1.5">
            {persistentTextLines.length > 0 && (
                <div
                    data-war-hud-persistent-text="true"
                    role="status"
                    aria-live="polite"
                    className="tw-hud-surface max-w-[min(100%,44rem)] rounded-panel px-3 py-1.5 text-center text-[13px] leading-snug text-text-primary shadow-md"
                >
                    {persistentTextLines.map((line, index) => (
                        <p key={index} className="whitespace-pre-line break-words">
                            {line}
                        </p>
                    ))}
                </div>
            )}

            {showIgnore && (actionPlanner != null) && (
                <div
                    data-war-hud-ignore-obstructive="true"
                    {...handlers}
                    className="tw-hud-surface pointer-events-auto inline-flex flex-wrap items-center gap-2 rounded-panel px-2.5 py-1 text-xs"
                >
                    <span className="font-medium text-text-secondary">
                        {t(Lang_TextType.TextType.B1297)}
                    </span>
                    {actionPlanner.showIgnoreAlly && (
                        <button
                            type="button"
                            data-war-hud-ignore-ally="true"
                            aria-pressed={actionPlanner.isIgnoreAlly}
                            onClick={() => toggleIgnoreAlly(entry.war, actionPlanner.isIgnoreAlly)}
                            className={cn(
                                "inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-control border px-2 font-medium",
                                "transition-colors duration-[var(--tw-duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                actionPlanner.isIgnoreAlly
                                    ? "border-accent-primary-hover bg-accent-primary/25 text-text-primary"
                                    : "border-border-default bg-surface-2 text-text-secondary hover:border-border-strong",
                            )}
                        >
                            <span className={cn(
                                "inline-flex size-3.5 items-center justify-center rounded border",
                                actionPlanner.isIgnoreAlly
                                    ? "border-focus-ring bg-accent-primary text-accent-primary-text"
                                    : "border-border-strong bg-surface-0",
                            )}
                            >
                                {actionPlanner.isIgnoreAlly && <Check className="size-2.5" aria-hidden="true" />}
                            </span>
                            <span>{t(Lang_TextType.TextType.B1298)}</span>
                        </button>
                    )}
                    {actionPlanner.showIgnoreEnemy && (
                        <button
                            type="button"
                            data-war-hud-ignore-enemy="true"
                            aria-pressed={actionPlanner.isIgnoreEnemy}
                            onClick={() => toggleIgnoreEnemy(entry.war, actionPlanner.isIgnoreEnemy)}
                            className={cn(
                                "inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-control border px-2 font-medium",
                                "transition-colors duration-[var(--tw-duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                actionPlanner.isIgnoreEnemy
                                    ? "border-accent-primary-hover bg-accent-primary/25 text-text-primary"
                                    : "border-border-default bg-surface-2 text-text-secondary hover:border-border-strong",
                            )}
                        >
                            <span className={cn(
                                "inline-flex size-3.5 items-center justify-center rounded border",
                                actionPlanner.isIgnoreEnemy
                                    ? "border-focus-ring bg-accent-primary text-accent-primary-text"
                                    : "border-border-strong bg-surface-0",
                            )}
                            >
                                {actionPlanner.isIgnoreEnemy && <Check className="size-2.5" aria-hidden="true" />}
                            </span>
                            <span>{t(Lang_TextType.TextType.B1299)}</span>
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}
