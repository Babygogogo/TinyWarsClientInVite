import { useId, type ReactNode } from "react";
import { Switch as BaseSwitch } from "@base-ui/react/switch";
import { cn } from "../utils/cn.ts";
import { playUiSfx, type UiSfxKind } from "../utils/sfx.ts";

export interface SwitchProps {
    readonly checked: boolean;
    readonly onCheckedChange: (checked: boolean) => void;
    readonly label?: ReactNode;
    readonly description?: ReactNode;
    readonly disabled?: boolean;
    readonly id?: string;
    readonly name?: string;
    readonly "aria-label"?: string;
    readonly "aria-labelledby"?: string;
    readonly sfx?: UiSfxKind;
    readonly className?: string;
}

export function Switch(props: SwitchProps) {
    const {
        checked,
        onCheckedChange,
        label,
        description,
        disabled = false,
        id,
        name,
        "aria-label": ariaLabel,
        "aria-labelledby": ariaLabelledBy,
        sfx = "neutral",
        className,
    } = props;

    const generatedId = useId();
    const switchId = id ?? generatedId;

    return (
        <div
            className={cn(
                "flex min-h-[var(--tw-control-height-md)] items-center justify-between gap-3",
                disabled && "opacity-55",
                className,
            )}
        >
            {(label != null || description != null) && (
                <label
                    htmlFor={switchId}
                    className={cn(
                        "flex min-w-0 flex-1 flex-col",
                        disabled ? "cursor-not-allowed" : "cursor-pointer",
                    )}
                >
                    {label != null && (
                        <span className="text-[13px] font-medium leading-snug text-text-primary">{label}</span>
                    )}
                    {description != null && (
                        <span className="text-xs leading-snug text-text-muted">{description}</span>
                    )}
                </label>
            )}
            <BaseSwitch.Root
                id={switchId}
                name={name}
                checked={checked}
                disabled={disabled}
                aria-label={ariaLabel}
                aria-labelledby={ariaLabelledBy}
                onCheckedChange={nextChecked => {
                    playUiSfx(sfx);
                    onCheckedChange(nextChecked);
                }}
                className={cn(
                    "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5",
                    "transition-[background-color,border-color] duration-[var(--tw-duration-fast)]",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-1 focus-visible:ring-offset-surface-0",
                    checked
                        ? "border-accent-primary-hover bg-accent-primary"
                        : "border-border-strong bg-surface-0",
                    disabled ? "cursor-not-allowed" : "cursor-pointer",
                )}
            >
                <BaseSwitch.Thumb
                    className={cn(
                        "pointer-events-none block size-4 rounded-full bg-text-primary shadow-sm",
                        "transition-transform duration-[var(--tw-duration-fast)]",
                        checked ? "translate-x-5" : "translate-x-0",
                    )}
                />
            </BaseSwitch.Root>
        </div>
    );
}
