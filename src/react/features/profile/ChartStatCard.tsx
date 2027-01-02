import { ChevronRight, HelpCircle, Pencil } from "lucide-react";
import { cn } from "../../utils/cn.ts";

export interface ChartStatCardProps {
    readonly label: string;
    readonly value: string;
    readonly extra?: string;
    readonly valueIsNumeric?: boolean;
    readonly extraIsNumeric?: boolean;
    readonly onHelp?: () => void;
    readonly helpButtonLabel?: string;
    readonly onEdit?: () => void;
    readonly editButtonLabel?: string;
    readonly editButtonProps?: Readonly<Record<`data-${string}`, string | undefined>>;
    readonly onValueClick?: () => void;
    readonly valueButtonAriaLabel?: string;
    readonly valueButtonProps?: Readonly<Record<`data-${string}`, string | undefined>>;
    readonly dataUnitStat?: string;
    readonly dataTileStat?: string;
}

export function ChartStatCard({
    label,
    value,
    extra,
    valueIsNumeric = true,
    extraIsNumeric = false,
    onHelp,
    helpButtonLabel,
    onEdit,
    editButtonLabel,
    editButtonProps,
    onValueClick,
    valueButtonAriaLabel,
    valueButtonProps,
    dataUnitStat,
    dataTileStat,
}: ChartStatCardProps) {
    const hasActions = (onHelp != null) || (onEdit != null);

    const helpButton = onHelp != null ? (
        <button
            type="button"
            aria-label={helpButtonLabel ?? label}
            onClick={onHelp}
            className="relative inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-control text-text-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring before:absolute before:-inset-1 before:content-['']"
        >
            <HelpCircle className="size-3.5" aria-hidden="true" />
        </button>
    ) : null;

    const editButton = onEdit != null ? (
        <button
            type="button"
            aria-label={editButtonLabel ?? `Edit ${label}`}
            onClick={onEdit}
            {...editButtonProps}
            className="relative inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-control text-text-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring before:absolute before:-inset-1 before:content-['']"
        >
            <Pencil className="size-3" aria-hidden="true" />
        </button>
    ) : null;

    return (
        <div
            data-unit-stat={dataUnitStat}
            data-tile-stat={dataTileStat}
            className="flex flex-col gap-0.5 rounded-control border border-border-subtle bg-surface-2 px-2.5 py-1.5"
        >
            <div
                data-stat-card-row="label"
                className="flex min-h-4 items-center justify-between gap-1"
            >
                <span
                    title={label}
                    className="min-w-0 truncate text-[11px] leading-4 text-text-muted"
                >
                    {label}
                </span>
                {hasActions && (
                    (helpButton != null && editButton != null) ? (
                        <div className="flex shrink-0 items-center gap-1">
                            {helpButton}
                            {editButton}
                        </div>
                    ) : (helpButton ?? editButton)
                )}
            </div>
            <div
                data-stat-card-row="value"
                className="flex min-h-4 min-w-0 items-baseline gap-1.5"
            >
                {onValueClick != null ? (
                    <button
                        type="button"
                        data-stat-card-value="true"
                        aria-label={valueButtonAriaLabel ?? `${label}: ${value}`}
                        onClick={onValueClick}
                        {...valueButtonProps}
                        className={cn(
                            "inline-flex max-w-full min-w-0 cursor-pointer items-center gap-1 rounded border border-border-default bg-surface-3 px-1.5 text-xs font-semibold leading-4 text-text-primary",
                            "transition-colors duration-[var(--tw-duration-fast)] hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                            valueIsNumeric && "tw-tabular font-mono",
                        )}
                    >
                        <span className="min-w-0 truncate">{value}</span>
                        <ChevronRight className="size-3 shrink-0 text-text-muted" aria-hidden="true" />
                    </button>
                ) : (
                    <span
                        data-stat-card-value="true"
                        title={(!valueIsNumeric || extra == null) ? value : undefined}
                        className={cn(
                            "text-xs font-semibold leading-4 text-text-primary",
                            valueIsNumeric
                                ? (extra == null
                                    ? "tw-tabular min-w-0 truncate font-mono"
                                    : "tw-tabular shrink-0 whitespace-nowrap font-mono")
                                : "min-w-0 truncate",
                        )}
                    >
                        {value}
                    </span>
                )}
                {extra != null && (
                    <span
                        data-stat-card-extra="true"
                        title={extraIsNumeric ? undefined : extra}
                        className={cn(
                            "text-[11px] font-medium leading-4 text-accent-gold",
                            extraIsNumeric
                                ? "tw-tabular shrink-0 whitespace-nowrap font-mono"
                                : valueIsNumeric
                                    ? "min-w-0 truncate"
                                    : "shrink-0 whitespace-nowrap",
                        )}
                    >
                        {extra}
                    </span>
                )}
            </div>
        </div>
    );
}
