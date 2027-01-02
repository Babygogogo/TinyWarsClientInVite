import { useId, type ReactNode } from "react";
import { Slider as BaseSlider } from "@base-ui/react/slider";
import { cn } from "../utils/cn.ts";

export interface SliderProps {
    readonly value: number;
    readonly onValueChange: (value: number) => void;
    readonly onValueCommitted?: (value: number) => void;
    readonly min?: number;
    readonly max?: number;
    readonly step?: number;
    readonly label?: ReactNode;
    readonly formatValue?: (value: number) => string;
    readonly disabled?: boolean;
    readonly id?: string;
    readonly name?: string;
    readonly className?: string;
}

export function Slider(props: SliderProps) {
    const {
        value,
        onValueChange,
        onValueCommitted,
        min = 0,
        max = 100,
        step = 1,
        label,
        formatValue,
        disabled = false,
        id,
        name,
        className,
    } = props;

    const generatedId = useId();
    const sliderId = id ?? generatedId;
    const formatted = formatValue ? formatValue(value) : String(value);

    return (
        <div className={cn("flex w-full flex-col gap-0.5", disabled && "opacity-55", className)}>
            {(label != null || formatValue != null) && (
                <div className="flex items-center justify-between gap-2">
                    {label != null ? (
                        <label htmlFor={sliderId} className="text-[13px] font-medium leading-snug text-text-secondary">
                            {label}
                        </label>
                    ) : (
                        <span />
                    )}
                    <span className="tw-tabular font-mono text-[13px] font-medium text-accent-gold">
                        {formatted}
                    </span>
                </div>
            )}
            <BaseSlider.Root
                id={sliderId}
                name={name}
                value={value}
                min={min}
                max={max}
                step={step}
                disabled={disabled}
                onValueChange={nextValue => {
                    if (typeof nextValue === "number") {
                        onValueChange(nextValue);
                    }
                }}
                onValueCommitted={onValueCommitted != null ? nextValue => {
                    if (typeof nextValue === "number") {
                        onValueCommitted(nextValue);
                    }
                } : undefined}
                className="w-full px-2"
            >
                <BaseSlider.Control
                    data-tw-allow-horizontal-drag="true"
                    data-tw-slider-control="true"
                    className={cn(
                        "flex h-[var(--tw-slider-hit-height)] w-full touch-none select-none items-center",
                        disabled ? "cursor-not-allowed" : "cursor-pointer",
                    )}
                >
                    <BaseSlider.Track className="relative h-1.5 w-full rounded-full bg-surface-0 border border-border-subtle">
                        <BaseSlider.Indicator className="h-full rounded-full bg-accent-primary" />
                        <BaseSlider.Thumb
                            className={cn(
                                "block size-4 rounded-full border-2 border-accent-primary-hover bg-text-primary shadow-sm",
                                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-1 focus-visible:ring-offset-surface-0",
                            )}
                        />
                    </BaseSlider.Track>
                </BaseSlider.Control>
            </BaseSlider.Root>
        </div>
    );
}
