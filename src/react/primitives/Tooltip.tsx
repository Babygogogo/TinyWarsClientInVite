import { isValidElement, type ReactElement, type ReactNode } from "react";
import { Tooltip as BaseTooltip } from "@base-ui/react/tooltip";
import { cn } from "../utils/cn.ts";
import { getOverlayPortalContainer } from "./OverlayPortal.tsx";

export interface TooltipProps {
    readonly content: ReactNode;
    readonly shortcutHint?: string;
    readonly side?: "top" | "right" | "bottom" | "left";
    readonly delay?: number;
    readonly children: ReactNode;
    readonly className?: string;
}

export function Tooltip(props: TooltipProps) {
    const {
        content,
        shortcutHint,
        side = "top",
        delay = 250,
        children,
        className,
    } = props;

    const portalContainer = getOverlayPortalContainer();

    return (
        <BaseTooltip.Provider delay={delay}>
            <BaseTooltip.Root>
                {isValidElement(children) ? (
                    <BaseTooltip.Trigger render={children as ReactElement} />
                ) : (
                    <BaseTooltip.Trigger className="inline-flex items-center">
                        {children}
                    </BaseTooltip.Trigger>
                )}
                <BaseTooltip.Portal container={portalContainer}>
                    <BaseTooltip.Positioner
                        side={side}
                        sideOffset={6}
                        className="tw-react-root pointer-events-none z-[calc(var(--tw-z-modal-root)+20)]"
                    >
                        <BaseTooltip.Popup
                            className={cn(
                                "inline-flex items-center gap-2 rounded-control border border-border-strong bg-surface-3 px-2.5 py-1.5 text-xs leading-snug text-text-primary shadow-xl",
                                className,
                            )}
                        >
                            <span>{content}</span>
                            {shortcutHint != null && shortcutHint.length > 0 && (
                                <kbd className="tw-desktop-shortcut items-center rounded border border-border-default bg-surface-0/70 px-1 py-0.5 font-mono text-[11px] leading-none text-text-muted">
                                    {shortcutHint}
                                </kbd>
                            )}
                        </BaseTooltip.Popup>
                    </BaseTooltip.Positioner>
                </BaseTooltip.Portal>
            </BaseTooltip.Root>
        </BaseTooltip.Provider>
    );
}
