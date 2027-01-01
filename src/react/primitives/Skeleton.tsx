import type { HTMLAttributes } from "react";
import { cn } from "../utils/cn.ts";

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
    readonly rounded?: "control" | "panel" | "full";
}

export function Skeleton({ rounded = "control", className, ...rest }: SkeletonProps) {
    return (
        <div
            aria-hidden="true"
            className={cn(
                "tw-skeleton-animate bg-surface-2",
                rounded === "full" ? "rounded-full" : rounded === "panel" ? "rounded-panel" : "rounded-control",
                className,
            )}
            {...rest}
        />
    );
}

export function CardListSkeleton({ count = 3, className }: { readonly count?: number; readonly className?: string }) {
    return (
        <div aria-busy="true" className={cn("grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3", className)}>
            {Array.from({ length: count }, (_, idx) => (
                <div key={idx} className="flex flex-col gap-2.5 rounded-panel border border-border-subtle bg-surface-1 p-3.5">
                    <div className="flex items-center gap-3">
                        <Skeleton className="size-12 shrink-0" />
                        <div className="flex min-w-0 flex-1 flex-col gap-2">
                            <Skeleton className="h-4 w-3/4" />
                            <Skeleton className="h-3 w-1/2" />
                        </div>
                    </div>
                    <Skeleton className="h-3 w-full" />
                    <div className="flex items-center justify-between pt-1">
                        <Skeleton className="h-5 w-16" />
                        <Skeleton className="h-7 w-20" />
                    </div>
                </div>
            ))}
        </div>
    );
}

export function TableRowSkeleton({ rows = 4, className }: { readonly rows?: number; readonly className?: string }) {
    return (
        <div aria-busy="true" className={cn("flex flex-col divide-y divide-border-subtle rounded-panel border border-border-subtle bg-surface-1", className)}>
            {Array.from({ length: rows }, (_, idx) => (
                <div key={idx} className="flex items-center gap-3 px-3.5 py-2.5">
                    <Skeleton rounded="full" className="size-2.5 shrink-0" />
                    <Skeleton className="h-4 flex-1" />
                    <Skeleton className="hidden h-4 w-20 sm:block" />
                    <Skeleton className="h-4 w-14 shrink-0" />
                </div>
            ))}
        </div>
    );
}

export function DetailBlockSkeleton({ className }: { readonly className?: string }) {
    return (
        <div aria-busy="true" className={cn("flex flex-col gap-3 rounded-panel border border-border-subtle bg-surface-1 p-4", className)}>
            <Skeleton className="h-36 w-full" rounded="panel" />
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-5/6" />
            <div className="grid grid-cols-2 gap-2 pt-2">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
            </div>
        </div>
    );
}
