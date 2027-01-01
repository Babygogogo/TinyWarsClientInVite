import type { ReactNode } from "react";
import { Inbox, Loader2 } from "lucide-react";
import { cn } from "../utils/cn.ts";

export interface SpinnerProps {
    readonly size?: "sm" | "md" | "lg";
    readonly label?: string;
    readonly className?: string;
}

const SPINNER_SIZES: Readonly<Record<"sm" | "md" | "lg", string>> = {
    sm: "size-4",
    md: "size-6",
    lg: "size-8",
};

export function Spinner({ size = "md", label = "Loading...", className }: SpinnerProps) {
    return (
        <span role="status" aria-label={label} className={cn("inline-flex items-center justify-center text-focus-ring", className)}>
            <Loader2 className={cn("animate-spin", SPINNER_SIZES[size])} aria-hidden="true" />
        </span>
    );
}

export interface EmptyStateProps {
    readonly icon?: ReactNode;
    readonly title: ReactNode;
    readonly description?: ReactNode;
    readonly action?: ReactNode;
    readonly className?: string;
}

export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
    return (
        <div
            className={cn(
                "flex flex-col items-center justify-center gap-2.5 rounded-panel border border-dashed border-border-default bg-surface-1 px-5 py-8 text-center",
                className,
            )}
        >
            <div className="flex size-10 items-center justify-center rounded-full bg-surface-2 text-text-muted">
                {icon ?? <Inbox className="size-5" aria-hidden="true" />}
            </div>
            <div className="text-sm font-semibold text-text-primary">{title}</div>
            {description != null && (
                <p className="max-w-sm text-[13px] leading-relaxed text-text-secondary">{description}</p>
            )}
            {action != null && <div className="mt-1">{action}</div>}
        </div>
    );
}
