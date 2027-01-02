import type { ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "../utils/cn.ts";
import { Button } from "./Button.tsx";

export interface OverlayHeaderProps {
    readonly title?: ReactNode;
    readonly description?: ReactNode;
    readonly titleId: string;
    readonly headerActions?: ReactNode;
    readonly showCloseButton: boolean;
    readonly closeButtonLabel?: string;
    readonly onClose: () => void;
    readonly isShortLandscape: boolean;
}

export function getOverlayHeaderIconButtonClassName(isShortLandscape: boolean, className?: string): string {
    return cn(
        "relative z-[1] shrink-0 min-h-0 min-w-0 p-0 before:content-[''] before:absolute before:-inset-y-1.5 before:-left-1.5 before:right-0",
        isShortLandscape ? "size-7" : "size-8",
        className,
    );
}

export function getOverlayHeaderActionButtonClassName(isShortLandscape: boolean, className?: string): string {
    return cn(
        "relative z-[1] shrink-0 min-h-0 py-0 text-xs gap-1.5 before:content-[''] before:absolute before:-inset-y-1.5 before:-left-1.5 before:right-0",
        isShortLandscape ? "h-7 px-2" : "h-8 px-2.5",
        className,
    );
}

export function OverlayHeader({
    title,
    description,
    titleId,
    headerActions,
    showCloseButton,
    closeButtonLabel,
    onClose,
    isShortLandscape,
}: OverlayHeaderProps) {
    const hasHeaderControls = (headerActions != null) || showCloseButton;
    if ((title == null) && (description == null) && (!hasHeaderControls)) {
        return null;
    }

    const resolvedCloseLabel = (closeButtonLabel != null) && (closeButtonLabel.length > 0)
        ? closeButtonLabel
        : "Close";

    return (
        <div
            data-tw-overlay-header="true"
            className={cn(
                "sticky top-0 z-10 shrink-0 border-b border-border-subtle bg-surface-3",
                isShortLandscape ? "px-3.5 py-1" : "px-4 py-1.5",
            )}
        >
            {(title != null || hasHeaderControls) && (
                <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                        {title != null && (
                            <h2
                                id={titleId}
                                className={cn(
                                    "font-semibold leading-snug text-text-primary",
                                    isShortLandscape ? "text-sm" : "text-base",
                                )}
                            >
                                {title}
                            </h2>
                        )}
                    </div>
                    {hasHeaderControls && (
                        <div className="flex shrink-0 items-center gap-1.5">
                            {headerActions}
                            {showCloseButton && (
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    sfx="none"
                                    aria-label={resolvedCloseLabel}
                                    onClick={onClose}
                                    className={cn(
                                        "relative shrink-0 min-h-0 min-w-0 p-0 -mr-1 before:content-[''] before:absolute before:-inset-1.5",
                                        isShortLandscape ? "size-7" : "size-8",
                                    )}
                                >
                                    <X className="size-4" aria-hidden="true" />
                                </Button>
                            )}
                        </div>
                    )}
                </div>
            )}
            {description != null && (
                <p
                    className={cn(
                        (title != null || hasHeaderControls) && (isShortLandscape ? "mt-0.5" : "mt-1"),
                        "text-[13px] leading-snug text-text-secondary",
                    )}
                >
                    {description}
                </p>
            )}
        </div>
    );
}

export function getOverlayBodyClassName(isShortLandscape: boolean, bodyClassName?: string): string {
    return cn(
        "min-h-0 flex-1 overflow-y-auto",
        isShortLandscape ? "px-3.5 py-2.5" : "px-4 py-3",
        bodyClassName,
    );
}

export interface OverlayFooterProps {
    readonly footer?: ReactNode;
    readonly isShortLandscape: boolean;
}

export function OverlayFooter({ footer, isShortLandscape }: OverlayFooterProps) {
    if (footer == null) {
        return null;
    }

    return (
        <div
            data-tw-overlay-footer="true"
            className={cn(
                "sticky bottom-0 z-10 flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border-subtle bg-surface-3",
                isShortLandscape ? "px-3.5 py-1.5" : "px-4 py-1.5",
            )}
        >
            {footer}
        </div>
    );
}
