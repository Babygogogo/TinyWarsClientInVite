import { HelpCircle } from "lucide-react";
import { cn } from "../../utils/cn.ts";

export interface ChartStatCardProps {
    readonly label: string;
    readonly value: string;
    readonly extra?: string;
    readonly valueIsNumeric?: boolean;
    readonly extraIsNumeric?: boolean;
    readonly onHelp?: () => void;
    readonly helpButtonLabel?: string;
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
    dataUnitStat,
    dataTileStat,
}: ChartStatCardProps) {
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
                {onHelp != null && (
                    <button
                        type="button"
                        aria-label={helpButtonLabel ?? label}
                        onClick={onHelp}
                        className="relative inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-control text-text-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring before:absolute before:-inset-1 before:content-['']"
                    >
                        <HelpCircle className="size-3.5" aria-hidden="true" />
                    </button>
                )}
            </div>
            <div
                data-stat-card-row="value"
                className="flex min-h-4 min-w-0 items-baseline gap-1.5"
            >
                <span
                    data-stat-card-value="true"
                    title={valueIsNumeric ? undefined : value}
                    className={cn(
                        "text-xs font-semibold leading-4 text-text-primary",
                        valueIsNumeric
                            ? "tw-tabular shrink-0 whitespace-nowrap font-mono"
                            : "min-w-0 truncate",
                    )}
                >
                    {value}
                </span>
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
