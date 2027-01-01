import type { HTMLAttributes } from "react";
import type { VisualAssets_ColorTokens } from "../../internal.ts";
import { cn } from "../utils/cn.ts";

export type BadgeVariant =
    | "neutral"
    | "primary"
    | "gold"
    | "success"
    | "warning"
    | "error"
    | "info"
    | "danger";

export type BadgeSize = "sm" | "md";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
    readonly variant?: BadgeVariant;
    readonly size?: BadgeSize;
    readonly numeric?: boolean;
}

const BADGE_VARIANT_CLASSES: Readonly<Record<BadgeVariant, string>> = {
    neutral: "bg-surface-2 text-text-secondary border-border-default",
    primary: "bg-accent-primary/25 text-focus-ring border-accent-primary/60",
    gold: "bg-accent-gold-subtle text-accent-gold border-accent-gold-border",
    success: "bg-status-success-subtle text-status-success border-status-success/40",
    warning: "bg-status-warning-subtle text-status-warning border-status-warning/40",
    error: "bg-status-error-subtle text-status-error border-status-error/40",
    info: "bg-status-info-subtle text-status-info border-status-info/40",
    danger: "bg-danger-subtle text-status-error border-danger-border",
};

const BADGE_SIZE_CLASSES: Readonly<Record<BadgeSize, string>> = {
    sm: "px-1.5 py-0.5 text-[11px] leading-none",
    md: "px-2 py-0.5 text-xs leading-snug",
};

export function Badge(props: BadgeProps) {
    const {
        variant = "neutral",
        size = "md",
        numeric = false,
        className,
        children,
        ...rest
    } = props;

    return (
        <span
            className={cn(
                "inline-flex items-center gap-1 rounded-control border font-medium whitespace-nowrap",
                BADGE_VARIANT_CLASSES[variant],
                BADGE_SIZE_CLASSES[size],
                numeric && "tw-tabular",
                className,
            )}
            {...rest}
        >
            {children}
        </span>
    );
}

export interface OnlineIndicatorProps extends HTMLAttributes<HTMLSpanElement> {
    readonly stateId: VisualAssets_ColorTokens.OnlineStateId;
    readonly showLabel?: boolean;
    readonly label?: string;
    readonly size?: "sm" | "md";
}

const ONLINE_DOT_CLASSES: Readonly<Record<VisualAssets_ColorTokens.OnlineStateId, string>> = {
    online: "bg-status-online",
    away: "bg-status-away",
    offline: "bg-status-offline",
};

const ONLINE_DEFAULT_LABELS: Readonly<Record<VisualAssets_ColorTokens.OnlineStateId, string>> = {
    online: "Online",
    away: "Away",
    offline: "Offline",
};

const ONLINE_TEXT_CLASSES: Readonly<Record<VisualAssets_ColorTokens.OnlineStateId, string>> = {
    online: "text-status-online",
    away: "text-status-away",
    offline: "text-text-muted",
};

export function OnlineIndicator(props: OnlineIndicatorProps) {
    const {
        stateId,
        showLabel = false,
        label,
        size = "md",
        className,
        ...rest
    } = props;

    const resolvedLabel = label ?? ONLINE_DEFAULT_LABELS[stateId];
    const dotSize = size === "sm" ? "size-2" : "size-2.5";

    return (
        <span
            data-online-state={stateId}
            aria-label={showLabel ? undefined : resolvedLabel}
            className={cn("inline-flex items-center gap-1.5 text-xs font-medium", className)}
            {...rest}
        >
            <span
                aria-hidden="true"
                className={cn("inline-block shrink-0 rounded-full", dotSize, ONLINE_DOT_CLASSES[stateId])}
            />
            {showLabel && (
                <span className={cn("leading-none", ONLINE_TEXT_CLASSES[stateId])}>
                    {resolvedLabel}
                </span>
            )}
        </span>
    );
}
