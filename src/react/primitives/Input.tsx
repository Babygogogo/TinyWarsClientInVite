import {
    forwardRef,
    useId,
    useState,
    type FocusEvent,
    type InputHTMLAttributes,
    type ReactNode,
    type TextareaHTMLAttributes,
} from "react";
import { Minus, Plus } from "lucide-react";
import { useKeyboardBlocker } from "../hooks/useModalBlocker.ts";
import { cn } from "../utils/cn.ts";
import { Button } from "./Button.tsx";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
    readonly label?: ReactNode;
    readonly hint?: ReactNode;
    readonly error?: ReactNode;
    readonly leftSlot?: ReactNode;
    readonly rightSlot?: ReactNode;
    readonly containerClassName?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function InputImpl(props, ref) {
    const {
        label,
        hint,
        error,
        leftSlot,
        rightSlot,
        id,
        className,
        containerClassName,
        onFocus,
        onBlur,
        disabled = false,
        ...rest
    } = props;

    const generatedId = useId();
    const inputId = id ?? generatedId;
    const [isFocused, setIsFocused] = useState(false);

    useKeyboardBlocker(isFocused);

    const handleFocus = (event: FocusEvent<HTMLInputElement>): void => {
        setIsFocused(true);
        onFocus?.(event);
    };

    const handleBlur = (event: FocusEvent<HTMLInputElement>): void => {
        setIsFocused(false);
        onBlur?.(event);
    };

    return (
        <div className={cn("flex w-full flex-col gap-1", containerClassName)}>
            {label != null && (
                <label htmlFor={inputId} className="text-[13px] font-medium leading-snug text-text-secondary">
                    {label}
                </label>
            )}
            <div
                className={cn(
                    "flex min-h-[var(--tw-control-height-md)] items-center gap-2 rounded-control border bg-surface-2 px-2.5",
                    error != null ? "border-status-error" : "border-border-default focus-within:border-focus-ring",
                    "focus-within:ring-2 focus-within:ring-focus-ring/30",
                    disabled && "opacity-55 cursor-not-allowed",
                )}
            >
                {leftSlot != null && <span className="inline-flex shrink-0 items-center text-text-muted">{leftSlot}</span>}
                <input
                    ref={ref}
                    id={inputId}
                    disabled={disabled}
                    aria-invalid={error != null || undefined}
                    onFocus={handleFocus}
                    onBlur={handleBlur}
                    className={cn(
                        "tw-react-input min-w-0 flex-1 bg-transparent py-1 text-text-primary placeholder:text-text-muted",
                        "focus:outline-none disabled:cursor-not-allowed",
                        className,
                    )}
                    {...rest}
                />
                {rightSlot != null && <span className="inline-flex shrink-0 items-center text-text-muted">{rightSlot}</span>}
            </div>
            {error != null ? (
                <p role="alert" className="text-xs leading-snug text-status-error">{error}</p>
            ) : hint != null ? (
                <p className="text-xs leading-snug text-text-muted">{hint}</p>
            ) : null}
        </div>
    );
});

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
    readonly label?: ReactNode;
    readonly hint?: ReactNode;
    readonly error?: ReactNode;
    readonly containerClassName?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function TextareaImpl(props, ref) {
    const {
        label,
        hint,
        error,
        id,
        className,
        containerClassName,
        onFocus,
        onBlur,
        disabled = false,
        rows = 3,
        ...rest
    } = props;

    const generatedId = useId();
    const textareaId = id ?? generatedId;
    const [isFocused, setIsFocused] = useState(false);

    useKeyboardBlocker(isFocused);

    return (
        <div className={cn("flex w-full flex-col gap-1", containerClassName)}>
            {label != null && (
                <label htmlFor={textareaId} className="text-[13px] font-medium leading-snug text-text-secondary">
                    {label}
                </label>
            )}
            <textarea
                ref={ref}
                id={textareaId}
                rows={rows}
                disabled={disabled}
                aria-invalid={error != null || undefined}
                onFocus={event => {
                    setIsFocused(true);
                    onFocus?.(event);
                }}
                onBlur={event => {
                    setIsFocused(false);
                    onBlur?.(event);
                }}
                className={cn(
                    "tw-react-input w-full rounded-control border bg-surface-2 px-2.5 py-2 text-text-primary placeholder:text-text-muted",
                    error != null ? "border-status-error" : "border-border-default focus:border-focus-ring",
                    "focus:outline-none focus:ring-2 focus:ring-focus-ring/30 disabled:opacity-55 disabled:cursor-not-allowed",
                    className,
                )}
                {...rest}
            />
            {error != null ? (
                <p role="alert" className="text-xs leading-snug text-status-error">{error}</p>
            ) : hint != null ? (
                <p className="text-xs leading-snug text-text-muted">{hint}</p>
            ) : null}
        </div>
    );
});

export interface NumberInputProps {
    readonly value: number;
    readonly onValueChange: (value: number) => void;
    readonly min?: number;
    readonly max?: number;
    readonly step?: number;
    readonly label?: ReactNode;
    readonly hint?: ReactNode;
    readonly error?: ReactNode;
    readonly disabled?: boolean;
    readonly id?: string;
    readonly name?: string;
    readonly className?: string;
    readonly containerClassName?: string;
}

function _clampNumber(value: number, min?: number, max?: number): number {
    let next = value;
    if ((min !== undefined) && (next < min)) {
        next = min;
    }
    if ((max !== undefined) && (next > max)) {
        next = max;
    }
    return next;
}

export function NumberInput(props: NumberInputProps) {
    const {
        value,
        onValueChange,
        min,
        max,
        step = 1,
        label,
        hint,
        error,
        disabled = false,
        id,
        name,
        className,
        containerClassName,
    } = props;

    const generatedId = useId();
    const inputId = id ?? generatedId;
    const [isFocused, setIsFocused] = useState(false);
    const [draftText, setDraftText] = useState<string>(String(value));
    const [internalError, setInternalError] = useState<string | null>(null);

    useKeyboardBlocker(isFocused);

    const displayValue = isFocused ? draftText : String(value);
    const visibleError = error ?? internalError;

    const commitNumeric = (raw: string): void => {
        const trimmed = raw.trim();
        if (trimmed.length === 0) {
            setInternalError(null);
            setDraftText(String(value));
            return;
        }
        const parsed = Number(trimmed);
        if (!Number.isFinite(parsed)) {
            setInternalError("Invalid number");
            return;
        }
        const clamped = _clampNumber(parsed, min, max);
        if (clamped !== parsed) {
            setInternalError(`Value clamped to ${clamped}`);
        } else {
            setInternalError(null);
        }
        setDraftText(String(clamped));
        onValueChange(clamped);
    };

    const handleStep = (direction: -1 | 1): void => {
        if (disabled) {
            return;
        }
        const next = _clampNumber(Number((value + direction * step).toFixed(6)), min, max);
        setInternalError(null);
        setDraftText(String(next));
        onValueChange(next);
    };

    const canDecrement = !disabled && ((min === undefined) || (value > min));
    const canIncrement = !disabled && ((max === undefined) || (value < max));

    return (
        <div className={cn("flex w-full flex-col gap-1", containerClassName)}>
            {label != null && (
                <label htmlFor={inputId} className="text-[13px] font-medium leading-snug text-text-secondary">
                    {label}
                </label>
            )}
            <div className="flex items-stretch gap-1">
                <Button
                    variant="secondary"
                    size="icon"
                    sfx="neutral"
                    disabled={!canDecrement}
                    aria-label="Decrease"
                    onClick={() => handleStep(-1)}
                    className="shrink-0"
                >
                    <Minus className="size-3.5" aria-hidden="true" />
                </Button>
                <input
                    id={inputId}
                    name={name}
                    type="text"
                    inputMode="decimal"
                    disabled={disabled}
                    value={displayValue}
                    aria-invalid={visibleError != null || undefined}
                    onFocus={() => {
                        setIsFocused(true);
                        setDraftText(String(value));
                    }}
                    onChange={event => {
                        const raw = event.target.value;
                        setDraftText(raw);
                        const parsed = Number(raw.trim());
                        if ((raw.trim().length > 0) && Number.isFinite(parsed)) {
                            const outOfRange = ((min !== undefined) && (parsed < min))
                                || ((max !== undefined) && (parsed > max));
                            if (outOfRange) {
                                const rangeParts: string[] = [];
                                if (min !== undefined) {
                                    rangeParts.push(`>= ${min}`);
                                }
                                if (max !== undefined) {
                                    rangeParts.push(`<= ${max}`);
                                }
                                setInternalError(`Range: ${rangeParts.join(" & ")}`);
                            } else {
                                setInternalError(null);
                                onValueChange(parsed);
                            }
                        } else if (raw.trim().length > 0) {
                            setInternalError("Invalid number");
                        } else {
                            setInternalError(null);
                        }
                    }}
                    onBlur={() => {
                        setIsFocused(false);
                        commitNumeric(draftText);
                    }}
                    className={cn(
                        "tw-react-input tw-tabular min-h-[var(--tw-control-height-md)] min-w-0 flex-1 rounded-control border bg-surface-2 px-2.5 text-center text-text-primary",
                        visibleError != null ? "border-status-error" : "border-border-default focus:border-focus-ring",
                        "focus:outline-none focus:ring-2 focus:ring-focus-ring/30 disabled:opacity-55 disabled:cursor-not-allowed",
                        className,
                    )}
                />
                <Button
                    variant="secondary"
                    size="icon"
                    sfx="neutral"
                    disabled={!canIncrement}
                    aria-label="Increase"
                    onClick={() => handleStep(1)}
                    className="shrink-0"
                >
                    <Plus className="size-3.5" aria-hidden="true" />
                </Button>
            </div>
            {visibleError != null ? (
                <p role="alert" className="text-xs leading-snug text-status-error">{visibleError}</p>
            ) : hint != null ? (
                <p className="text-xs leading-snug text-text-muted">{hint}</p>
            ) : null}
        </div>
    );
}
