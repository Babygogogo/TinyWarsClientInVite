import { useEffect, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Eye, EyeOff, Info, X } from "lucide-react";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";

export interface TwButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    variant?    : ButtonVariant;
    size?       : ButtonSize;
    icon?       : ReactNode;
    badgeDot?   : boolean;
}

export function TwButton({
    variant = "secondary",
    size = "md",
    icon,
    badgeDot = false,
    className = "",
    style,
    children,
    disabled,
    ...rest
}: TwButtonProps): ReactNode {
    const sizeClasses: Record<ButtonSize, string> = {
        sm : "h-8 px-3 text-xs gap-1.5",
        md : "h-9.5 px-4 text-sm gap-2",
        lg : "h-11 px-5 text-sm font-semibold gap-2",
    };

    const variantStyles: Record<ButtonVariant, React.CSSProperties> = {
        primary : {
            background  : "var(--tw-accent-primary)",
            color       : "var(--tw-text-on-accent)",
            borderColor : "var(--tw-accent-primary)",
            boxShadow   : "0 4px 14px var(--tw-accent-glow)",
        },
        secondary : {
            background  : "var(--tw-bg-elevated)",
            color       : "var(--tw-text-primary)",
            borderColor : "var(--tw-border-strong)",
        },
        danger : {
            background  : "var(--tw-danger)",
            color       : "#ffffff",
            borderColor : "var(--tw-danger)",
        },
        ghost : {
            background  : "transparent",
            color       : "var(--tw-text-secondary)",
            borderColor : "transparent",
        },
    };

    return (
        <button
            type={rest.type ?? "button"}
            disabled={disabled}
            className={`relative inline-flex items-center justify-center border font-medium transition-all duration-150 select-none cursor-pointer active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed disabled:active:scale-100 hover:brightness-110 ${sizeClasses[size]} ${className}`}
            style={{
                borderRadius : "var(--tw-radius-control)",
                ...variantStyles[variant],
                ...style,
            }}
            {...rest}
        >
            {icon}
            {children}
            {badgeDot && (
                <span
                    className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full ring-2"
                    style={{
                        backgroundColor : "var(--tw-danger)",
                        "--tw-ring-color" : "var(--tw-bg-surface)",
                    } as React.CSSProperties}
                />
            )}
        </button>
    );
}

export interface TwPanelProps {
    title?      : ReactNode;
    subtitle?   : ReactNode;
    headerRight?: ReactNode;
    className?  : string;
    bodyClassName?: string;
    children    : ReactNode;
}

export function TwPanel({
    title,
    subtitle,
    headerRight,
    className = "",
    bodyClassName = "",
    children,
}: TwPanelProps): ReactNode {
    return (
        <div className={`tw-panel-surface relative overflow-hidden ${className}`}>
            {/* Tactical bracket corners visible in tactical-dark theme */}
            <span
                className="pointer-events-none absolute top-0 left-0 h-2.5 w-2.5 border-t-2 border-l-2"
                style={{
                    borderColor : "var(--tw-accent-primary)",
                    opacity     : "var(--tw-corner-visible)",
                }}
            />
            <span
                className="pointer-events-none absolute top-0 right-0 h-2.5 w-2.5 border-t-2 border-r-2"
                style={{
                    borderColor : "var(--tw-accent-primary)",
                    opacity     : "var(--tw-corner-visible)",
                }}
            />
            {(title || headerRight) && (
                <div
                    className="flex items-center justify-between gap-3 border-b px-4 py-2.5"
                    style={{ borderColor : "var(--tw-border-subtle)" }}
                >
                    <div className="min-w-0">
                        {title && (
                            <div
                                className="truncate text-sm font-semibold tracking-wide"
                                style={{ color : "var(--tw-text-primary)" }}
                            >
                                {title}
                            </div>
                        )}
                        {subtitle && (
                            <div
                                className="truncate text-[11px]"
                                style={{ color : "var(--tw-text-muted)" }}
                            >
                                {subtitle}
                            </div>
                        )}
                    </div>
                    {headerRight && <div className="shrink-0">{headerRight}</div>}
                </div>
            )}
            <div className={bodyClassName}>{children}</div>
        </div>
    );
}

export interface TwInputProps extends InputHTMLAttributes<HTMLInputElement> {
    label?      : string;
    icon?       : ReactNode;
    isPassword? : boolean;
}

export function TwInput({
    label,
    icon,
    isPassword = false,
    className = "",
    style,
    ...rest
}: TwInputProps): ReactNode {
    const [showPassword, setShowPassword] = useState(false);

    return (
        <label className="block space-y-1.5">
            {label && (
                <span
                    className="block text-xs font-medium tracking-wide"
                    style={{ color : "var(--tw-text-secondary)" }}
                >
                    {label}
                </span>
            )}
            <div
                className="flex items-center gap-2 border px-3 transition-colors focus-within:ring-2"
                style={{
                    backgroundColor     : "var(--tw-bg-input)",
                    borderColor         : "var(--tw-border-strong)",
                    borderRadius        : "var(--tw-radius-control)",
                    "--tw-ring-color"   : "var(--tw-accent-glow)",
                } as React.CSSProperties}
            >
                {icon && (
                    <span className="shrink-0" style={{ color : "var(--tw-text-muted)" }}>
                        {icon}
                    </span>
                )}
                <input
                    {...rest}
                    type={isPassword ? (showPassword ? "text" : "password") : rest.type}
                    className={`h-10 w-full bg-transparent text-sm outline-none placeholder:opacity-55 ${className}`}
                    style={{
                        color : "var(--tw-text-primary)",
                        ...style,
                    }}
                />
                {isPassword && (
                    <button
                        type="button"
                        onClick={() => setShowPassword(v => !v)}
                        className="shrink-0 cursor-pointer p-1 opacity-70 hover:opacity-100"
                        style={{ color : "var(--tw-text-secondary)" }}
                        tabIndex={-1}
                    >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                )}
            </div>
        </label>
    );
}

export type BadgeTone = "neutral" | "accent" | "danger" | "success" | "info";

export function TwBadge({
    tone = "neutral",
    className = "",
    children,
}: {
    tone?       : BadgeTone;
    className?  : string;
    children    : ReactNode;
}): ReactNode {
    const toneStyle: Record<BadgeTone, React.CSSProperties> = {
        neutral : {
            backgroundColor : "var(--tw-bg-subtle)",
            color           : "var(--tw-text-secondary)",
            borderColor     : "var(--tw-border-subtle)",
        },
        accent : {
            backgroundColor : "var(--tw-accent-glow)",
            color           : "var(--tw-accent-primary)",
            borderColor     : "var(--tw-border-accent)",
        },
        danger : {
            backgroundColor : "rgba(239, 68, 68, 0.16)",
            color           : "var(--tw-danger)",
            borderColor     : "rgba(239, 68, 68, 0.42)",
        },
        success : {
            backgroundColor : "rgba(34, 197, 94, 0.16)",
            color           : "var(--tw-success)",
            borderColor     : "rgba(34, 197, 94, 0.42)",
        },
        info : {
            backgroundColor : "rgba(56, 189, 248, 0.16)",
            color           : "var(--tw-accent-secondary)",
            borderColor     : "rgba(56, 189, 248, 0.4)",
        },
    };

    return (
        <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tabular-nums ${className}`}
            style={toneStyle[tone]}
        >
            {children}
        </span>
    );
}

export interface TwConfirmModalProps {
    isOpen          : boolean;
    title           : string;
    content         : string;
    confirmText?    : string;
    cancelText?     : string;
    showCloseButton?: boolean;
    dangerConfirm?  : boolean;
    onConfirm       : () => void;
    onCancel        : () => void;
    onClose?        : () => void;
}

export function TwConfirmModal({
    isOpen,
    title,
    content,
    confirmText = "确认",
    cancelText = "取消",
    showCloseButton = false,
    dangerConfirm = false,
    onConfirm,
    onCancel,
    onClose,
}: TwConfirmModalProps): ReactNode {
    useEffect(() => {
        if (!isOpen) {
            return;
        }
        const handleKeyDown = (e: KeyboardEvent): void => {
            if (e.key === "Escape") {
                e.stopPropagation();
                (onClose ?? onCancel)();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isOpen, onCancel, onClose]);

    if (!isOpen) {
        return null;
    }

    return (
        <div
            className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ backgroundColor : "var(--tw-bg-overlay)" }}
            onClick={() => {
                if (showCloseButton) {
                    (onClose ?? onCancel)();
                }
            }}
        >
            <div
                className="tw-panel-surface tw-animate-modal-in w-full max-w-md overflow-hidden"
                onClick={e => e.stopPropagation()}
            >
                <div
                    className="flex items-center justify-between border-b px-5 py-3.5"
                    style={{ borderColor : "var(--tw-border-subtle)" }}
                >
                    <div className="flex items-center gap-2.5">
                        {dangerConfirm ? (
                            <AlertTriangle className="h-4 w-4 shrink-0" style={{ color : "var(--tw-danger)" }} />
                        ) : (
                            <Info className="h-4 w-4 shrink-0" style={{ color : "var(--tw-accent-primary)" }} />
                        )}
                        <h3 className="text-base font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                            {title}
                        </h3>
                    </div>
                    {showCloseButton && (
                        <button
                            type="button"
                            onClick={onClose ?? onCancel}
                            className="cursor-pointer rounded p-1 opacity-70 transition hover:opacity-100"
                            style={{ color : "var(--tw-text-secondary)" }}
                        >
                            <X className="h-4 w-4" />
                        </button>
                    )}
                </div>

                <div
                    className="tw-scrollbar tw-touch-scroll max-h-64 overflow-y-auto px-5 py-4 text-sm leading-relaxed whitespace-pre-wrap"
                    style={{ color : "var(--tw-text-secondary)" }}
                >
                    {content}
                </div>

                <div
                    className="flex items-center justify-end gap-2.5 border-t px-5 py-3"
                    style={{
                        borderColor     : "var(--tw-border-subtle)",
                        backgroundColor : "var(--tw-bg-elevated)",
                    }}
                >
                    <TwButton variant="secondary" onClick={onCancel}>
                        {cancelText}
                    </TwButton>
                    <TwButton variant={dangerConfirm ? "danger" : "primary"} onClick={onConfirm}>
                        {confirmText}
                    </TwButton>
                </div>
            </div>
        </div>
    );
}

export interface ToastMessage {
    id      : number;
    text    : string;
    tone?   : "info" | "success" | "warning";
}

export function TwToastStack({
    toasts,
    onDismiss,
}: {
    toasts      : readonly ToastMessage[];
    onDismiss   : (id: number) => void;
}): ReactNode {
    if (toasts.length === 0) {
        return null;
    }

    return (
        <div className="pointer-events-none fixed top-16 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2">
            {toasts.map(toast => {
                const iconColor = toast.tone === "success"
                    ? "var(--tw-success)"
                    : (toast.tone === "warning" ? "var(--tw-warning)" : "var(--tw-accent-secondary)");
                return (
                    <div
                        key={toast.id}
                        className="tw-panel-surface tw-animate-modal-in pointer-events-auto flex items-center gap-2.5 px-4 py-2 text-xs font-medium shadow-xl"
                    >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" style={{ color : iconColor }} />
                        <span style={{ color : "var(--tw-text-primary)" }}>{toast.text}</span>
                        <button
                            type="button"
                            onClick={() => onDismiss(toast.id)}
                            className="cursor-pointer opacity-60 hover:opacity-100"
                            style={{ color : "var(--tw-text-muted)" }}
                        >
                            <X className="h-3 w-3" />
                        </button>
                    </div>
                );
            })}
        </div>
    );
}
