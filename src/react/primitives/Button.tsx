import { forwardRef, type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "../utils/cn.ts";
import { playUiSfx, type UiSfxKind } from "../utils/sfx.ts";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "gold";
export type ButtonSize = "sm" | "md" | "lg" | "icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    readonly variant?: ButtonVariant;
    readonly size?: ButtonSize;
    readonly loading?: boolean;
    readonly leftIcon?: ReactNode;
    readonly rightIcon?: ReactNode;
    readonly shortcutHint?: string;
    readonly sfx?: UiSfxKind;
    readonly onDisabledClick?: () => void;
}

const VARIANT_CLASSES: Readonly<Record<ButtonVariant, string>> = {
    primary: [
        "bg-accent-primary text-accent-primary-text border-accent-primary-hover/60",
        "hover:bg-accent-primary-hover active:bg-accent-primary-active",
    ].join(" "),
    secondary: [
        "bg-surface-2 text-text-primary border-border-default",
        "hover:bg-surface-3 hover:border-border-strong active:bg-surface-1",
    ].join(" "),
    ghost: [
        "bg-transparent text-text-secondary border-transparent",
        "hover:bg-surface-2 hover:text-text-primary active:bg-surface-3",
    ].join(" "),
    danger: [
        "bg-danger text-danger-text border-danger-hover/60",
        "hover:bg-danger-hover active:bg-danger-active",
    ].join(" "),
    gold: [
        "bg-accent-gold-subtle text-accent-gold border-accent-gold-border",
        "hover:bg-accent-gold/25 active:bg-accent-gold/30",
    ].join(" "),
};

const SIZE_CLASSES: Readonly<Record<ButtonSize, string>> = {
    sm: "min-h-[var(--tw-control-height-sm)] px-2.5 py-1 text-[13px] gap-1.5",
    md: "min-h-[var(--tw-control-height-md)] px-3.5 py-1.5 text-sm gap-2",
    lg: "min-h-[var(--tw-control-height-lg)] px-5 py-2 text-sm font-semibold gap-2",
    icon: "min-h-[var(--tw-control-height-md)] min-w-[var(--tw-control-height-md)] p-1.5 text-sm justify-center",
};

function _resolveDefaultSfx(variant: ButtonVariant): UiSfxKind {
    if ((variant === "primary") || (variant === "danger")) {
        return "confirm";
    }
    return "neutral";
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function ButtonImpl(props, ref) {
    const {
        variant = "secondary",
        size = "md",
        loading = false,
        leftIcon,
        rightIcon,
        shortcutHint,
        sfx,
        onDisabledClick,
        disabled = false,
        type = "button",
        className,
        children,
        onClick,
        "aria-disabled": ariaDisabled,
        ...rest
    } = props;

    const isVisuallyDisabled = disabled || loading || (ariaDisabled === true) || (ariaDisabled === "true");
    const useSoftDisabled = !disabled && (isVisuallyDisabled && (onDisabledClick != null));
    const resolvedSfx = sfx ?? _resolveDefaultSfx(variant);

    const handleClick = (event: MouseEvent<HTMLButtonElement>): void => {
        if (isVisuallyDisabled) {
            if (useSoftDisabled) {
                event.preventDefault();
                playUiSfx("forbidden");
                onDisabledClick?.();
            }
            return;
        }
        playUiSfx(resolvedSfx);
        onClick?.(event);
    };

    return (
        <button
            ref={ref}
            type={type}
            disabled={disabled || (loading && (onDisabledClick == null))}
            aria-disabled={isVisuallyDisabled || undefined}
            aria-busy={loading || undefined}
            onClick={handleClick}
            className={cn(
                "inline-flex items-center justify-center rounded-control border font-medium leading-snug",
                "transition-[background-color,border-color,color,opacity,transform] duration-[var(--tw-duration-fast)]",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-1 focus-visible:ring-offset-surface-0",
                "cursor-pointer select-none whitespace-normal text-center",
                VARIANT_CLASSES[variant],
                SIZE_CLASSES[size],
                isVisuallyDisabled && "opacity-50 cursor-not-allowed pointer-events-auto",
                className,
            )}
            {...rest}
        >
            {loading ? (
                <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden="true" />
            ) : (
                leftIcon != null && <span className="inline-flex shrink-0 items-center">{leftIcon}</span>
            )}
            {children != null && <span className="min-w-0 leading-snug">{children}</span>}
            {rightIcon != null && <span className="inline-flex shrink-0 items-center">{rightIcon}</span>}
            {shortcutHint != null && shortcutHint.length > 0 && (
                <kbd
                    className={cn(
                        "tw-desktop-shortcut items-center rounded border border-border-default/80",
                        "bg-surface-0/60 px-1 py-0.5 font-mono text-[11px] leading-none text-text-muted",
                    )}
                >
                    {shortcutHint}
                </kbd>
            )}
        </button>
    );
});
