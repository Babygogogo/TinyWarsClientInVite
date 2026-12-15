import { useEffect, useState, type ButtonHTMLAttributes, type CSSProperties, type InputHTMLAttributes, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Eye, EyeOff, HelpCircle, Info, X } from "lucide-react";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";
export type ButtonSize = "xs" | "sm" | "md" | "lg";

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
        xs : "h-6.5 px-2 text-[11px] gap-1",
        sm : "h-8 px-3 text-xs gap-1.5",
        md : "h-9.5 px-4 text-sm gap-2",
        lg : "h-11 px-5 text-sm font-semibold gap-2",
    };

    if (variant === "ghost") {
        return (
            <div className="relative inline-flex shrink-0">
                <button
                    type={rest.type ?? "button"}
                    disabled={disabled}
                    className={`tw-chamfer-control-inner relative inline-flex items-center justify-center font-medium transition-all duration-150 select-none cursor-pointer active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed hover:bg-white/10 ${sizeClasses[size]} ${className}`}
                    style={{
                        backgroundColor : "transparent",
                        color           : "var(--tw-text-secondary)",
                        ...style,
                    }}
                    {...rest}
                >
                    {icon}
                    {children}
                </button>
                {badgeDot && (
                    <span
                        className="pointer-events-none absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2"
                        style={{
                            backgroundColor   : "var(--tw-danger)",
                            "--tw-ring-color" : "var(--tw-bg-surface)",
                        } as CSSProperties}
                    />
                )}
            </div>
        );
    }

    const frameBorder = variant === "primary"
        ? "var(--tw-metallic-border-accent)"
        : (variant === "danger" ? "var(--tw-metallic-border-danger)" : "var(--tw-metallic-border)");

    const innerStyle: CSSProperties = variant === "primary"
        ? {
            background : "var(--tw-accent-primary)",
            color      : "var(--tw-text-on-accent)",
        }
        : variant === "danger"
            ? {
                background : "var(--tw-danger)",
                color      : "#ffffff",
            }
            : {
                background : "var(--tw-bg-elevated)",
                color      : "var(--tw-text-primary)",
            };

    return (
        <div
            className={`relative inline-flex shrink-0 ${className.includes("w-full") ? "w-full" : ""}`}
            style={{
                filter : variant === "primary" ? "drop-shadow(0 4px 12px var(--tw-accent-glow))" : undefined,
            }}
        >
            <div
                className={`tw-chamfer-control transition-all duration-150 ${className.includes("w-full") ? "w-full" : ""}`}
                style={{ background : frameBorder }}
            >
                <button
                    type={rest.type ?? "button"}
                    disabled={disabled}
                    className={`tw-chamfer-control-inner relative inline-flex items-center justify-center font-medium tracking-wide transition-all duration-150 select-none cursor-pointer active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed disabled:active:scale-100 hover:brightness-110 ${sizeClasses[size]} ${className}`}
                    style={{
                        ...innerStyle,
                        ...style,
                    }}
                    {...rest}
                >
                    <span className="pointer-events-none absolute inset-x-0 top-0 tw-metallic-top-line opacity-65" />
                    {icon}
                    {children}
                </button>
            </div>
            {badgeDot && (
                <span
                    className="pointer-events-none absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full ring-2"
                    style={{
                        backgroundColor   : "var(--tw-danger)",
                        "--tw-ring-color" : "var(--tw-bg-surface)",
                    } as CSSProperties}
                />
            )}
        </div>
    );
}

export interface TwPanelProps {
    title?          : ReactNode;
    subtitle?       : ReactNode;
    headerRight?    : ReactNode;
    className?      : string;
    bodyClassName?  : string;
    accentBorder?   : boolean;
    children        : ReactNode;
}

export function TwPanel({
    title,
    subtitle,
    headerRight,
    className = "",
    bodyClassName = "",
    accentBorder = false,
    children,
}: TwPanelProps): ReactNode {
    return (
        <div className={`tw-chamfer-shell ${className}`}>
            <div
                className="tw-chamfer-panel h-full w-full"
                style={{
                    background : accentBorder ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)",
                }}
            >
                <div className="tw-chamfer-panel-inner relative flex h-full w-full flex-col overflow-hidden">
                    <div className="tw-metallic-top-line shrink-0 opacity-75" />
                    {(title || headerRight) && (
                        <div
                            className="flex items-center justify-between gap-3 border-b px-5 py-3"
                            style={{
                                borderColor     : "var(--tw-border-subtle)",
                                backgroundColor : "var(--tw-bg-elevated)",
                            }}
                        >
                            <div className="min-w-0">
                                {title && (
                                    <div
                                        className="truncate text-sm font-bold tracking-wide"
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
                    <div className={`flex-1 ${bodyClassName}`}>{children}</div>
                </div>
            </div>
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
                    className="block text-xs font-semibold tracking-wide"
                    style={{ color : "var(--tw-text-secondary)" }}
                >
                    {label}
                </span>
            )}
            <div className="tw-chamfer-control transition-all focus-within:brightness-110">
                <div
                    className="tw-chamfer-control-inner flex items-center gap-2 px-3"
                    style={{ backgroundColor : "var(--tw-bg-input)" }}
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
    const toneStyle: Record<BadgeTone, CSSProperties> = {
        neutral : {
            backgroundColor : "var(--tw-bg-subtle)",
            color           : "var(--tw-text-secondary)",
        },
        accent : {
            backgroundColor : "var(--tw-accent-glow)",
            color           : "var(--tw-accent-primary)",
        },
        danger : {
            backgroundColor : "rgba(239, 68, 68, 0.2)",
            color           : "var(--tw-danger)",
        },
        success : {
            backgroundColor : "rgba(34, 197, 94, 0.2)",
            color           : "var(--tw-success)",
        },
        info : {
            backgroundColor : "rgba(56, 189, 248, 0.2)",
            color           : "var(--tw-accent-secondary)",
        },
    };

    const borderBg: Record<BadgeTone, string> = {
        neutral : "var(--tw-border-strong)",
        accent  : "var(--tw-border-accent)",
        danger  : "rgba(239, 68, 68, 0.55)",
        success : "rgba(34, 197, 94, 0.55)",
        info    : "rgba(56, 189, 248, 0.55)",
    };

    return (
        <span
            className="tw-chamfer-badge inline-flex p-[1px]"
            style={{ background : borderBg[tone] }}
        >
            <span
                className={`tw-chamfer-badge inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide tabular-nums ${className}`}
                style={toneStyle[tone]}
            >
                {children}
            </span>
        </span>
    );
}

export interface TwModalFrameProps {
    isOpen          : boolean;
    title           : ReactNode;
    subtitle?       : ReactNode;
    icon?           : ReactNode;
    headerRight?    : ReactNode;
    accentTone?     : "accent" | "danger" | "info";
    maxWidthClass?  : string;
    compact?        : boolean;
    bodyClassName?  : string;
    showCloseButton?: boolean;
    closeOnBackdrop?: boolean;
    onClose?        : () => void;
    footer?         : ReactNode;
    children        : ReactNode;
}

export function TwModalFrame({
    isOpen,
    title,
    subtitle,
    icon,
    headerRight,
    accentTone = "accent",
    maxWidthClass = "max-w-lg",
    compact = false,
    bodyClassName = "",
    showCloseButton = false,
    closeOnBackdrop = false,
    onClose,
    footer,
    children,
}: TwModalFrameProps): ReactNode {
    if (!isOpen) {
        return null;
    }

    const frameGradient = accentTone === "danger"
        ? "var(--tw-metallic-border-danger)"
        : "var(--tw-metallic-border)";

    return (
        <div
            className={`pointer-events-auto fixed inset-0 z-50 flex items-center justify-center ${compact ? "p-2 sm:p-4" : "p-4 sm:p-6"}`}
            style={{ backgroundColor : "var(--tw-bg-overlay)" }}
            onContextMenu={e => {
                e.preventDefault();
                e.stopPropagation();
            }}
            onClick={() => {
                if (closeOnBackdrop && onClose) {
                    onClose();
                }
            }}
        >
            <div
                className={`tw-chamfer-shell tw-animate-modal-in w-full ${maxWidthClass}`}
                onClick={e => e.stopPropagation()}
            >
                <div className="tw-chamfer-panel w-full" style={{ background : frameGradient }}>
                    <div
                        className={`tw-chamfer-panel-inner flex w-full flex-col overflow-hidden ${compact ? "max-h-[calc(100dvh-16px)] sm:max-h-[90dvh]" : "max-h-[86vh]"}`}
                    >
                        <div className="tw-metallic-top-line shrink-0 opacity-85" />

                        {/* Header */}
                        <div
                            className={compact
                                ? "flex shrink-0 items-center justify-between gap-2 border-b px-2.5 py-1 sm:px-3 sm:py-1"
                                : "flex items-center justify-between gap-3 border-b px-5 py-3.5"}
                            style={{
                                borderColor     : "var(--tw-border-subtle)",
                                backgroundColor : "var(--tw-bg-elevated)",
                            }}
                        >
                            <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                {icon && <span className="shrink-0">{icon}</span>}
                                <div className="min-w-0 flex-1">
                                    <h3
                                        className={compact
                                            ? "truncate text-xs font-bold leading-tight tracking-wide sm:text-[13px]"
                                            : "truncate text-base font-bold tracking-wide"}
                                        style={{ color : "var(--tw-text-primary)" }}
                                    >
                                        {title}
                                    </h3>
                                    {subtitle && (
                                        <div className="truncate text-[11px]" style={{ color : "var(--tw-text-muted)" }}>
                                            {subtitle}
                                        </div>
                                    )}
                                </div>
                            </div>
                            {(headerRight || (showCloseButton && onClose)) && (
                                <div className={`flex shrink-0 items-center ${compact ? "gap-0.5" : "gap-1"}`}>
                                    {headerRight}
                                    {showCloseButton && onClose && (
                                        <button
                                            type="button"
                                            onClick={onClose}
                                            className={compact
                                                ? "tw-chamfer-badge inline-flex h-6 w-6 cursor-pointer items-center justify-center opacity-75 transition hover:bg-white/10 hover:opacity-100"
                                                : "tw-chamfer-badge cursor-pointer p-1.5 opacity-75 transition hover:bg-white/10 hover:opacity-100"}
                                            style={{ color : "var(--tw-text-secondary)" }}
                                            aria-label="Close"
                                        >
                                            <X className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} />
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Spacious Scrollable Body */}
                        <div
                            className={`${compact
                                ? "tw-scrollbar tw-touch-scroll flex-1 overflow-y-auto px-2.5 py-2 text-xs leading-snug sm:px-3.5 sm:py-3"
                                : "tw-scrollbar tw-touch-scroll flex-1 overflow-y-auto px-6 py-5 text-sm leading-relaxed"} ${bodyClassName}`}
                            style={{ color : "var(--tw-text-secondary)" }}
                        >
                            {children}
                        </div>

                        {/* Optional Footer Action Bar */}
                        {footer && (
                            <div
                                className={compact
                                    ? "flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-3 py-2 sm:px-3.5 sm:py-2.5"
                                    : "flex flex-wrap items-center justify-end gap-2.5 border-t px-6 py-3.5"}
                                style={{
                                    borderColor     : "var(--tw-border-subtle)",
                                    backgroundColor : "var(--tw-bg-elevated)",
                                }}
                            >
                                {footer}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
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

    return (
        <TwModalFrame
            isOpen={isOpen}
            title={title}
            accentTone={dangerConfirm ? "danger" : "accent"}
            showCloseButton={showCloseButton}
            closeOnBackdrop={showCloseButton}
            onClose={onClose ?? onCancel}
            icon={dangerConfirm
                ? <AlertTriangle className="h-4 w-4" style={{ color : "var(--tw-danger)" }} />
                : <Info className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            footer={(
                <>
                    <TwButton variant="secondary" onClick={onCancel}>
                        {cancelText}
                    </TwButton>
                    <TwButton variant={dangerConfirm ? "danger" : "primary"} onClick={onConfirm}>
                        {confirmText}
                    </TwButton>
                </>
            )}
        >
            <div className="whitespace-pre-wrap">{content}</div>
        </TwModalFrame>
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
    onDismiss?  : (id: number) => void;
}): ReactNode {
    if (toasts.length === 0) {
        return null;
    }

    return (
        <div className="pointer-events-none fixed top-14 left-1/2 z-[990] flex w-full max-w-xl -translate-x-1/2 flex-col items-center gap-2 px-4">
            {toasts.map(toast => {
                const iconColor = toast.tone === "success"
                    ? "var(--tw-success)"
                    : (toast.tone === "warning" ? "var(--tw-warning)" : "var(--tw-accent-primary)");
                return (
                    <div
                        key={toast.id}
                        className="tw-chamfer-shell tw-animate-toast-in pointer-events-auto max-w-full"
                    >
                        <div className="tw-chamfer-control" style={{ background : "var(--tw-metallic-border)" }}>
                            <div
                                className="tw-chamfer-control-inner relative flex items-center gap-2.5 px-4 py-2 text-xs font-medium"
                                style={{ background : "var(--tw-bg-surface)" }}
                            >
                                <span
                                    className="h-3.5 w-0.5 shrink-0"
                                    style={{ backgroundColor : iconColor }}
                                />
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" style={{ color : iconColor }} />
                                <span className="leading-snug break-words" style={{ color : "var(--tw-text-primary)" }}>
                                    {toast.text}
                                </span>
                            {onDismiss && (
                                <button
                                    type="button"
                                    onClick={() => onDismiss(toast.id)}
                                    className="ml-1 shrink-0 cursor-pointer opacity-60 hover:opacity-100"
                                    style={{ color : "var(--tw-text-muted)" }}
                                >
                                    <X className="h-3 w-3" />
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            );
        })}
    </div>
    );
}

export interface TwSwitchProps {
    label       : ReactNode;
    description?: ReactNode;
    checked     : boolean;
    disabled?   : boolean;
    onChange    : (next: boolean) => void;
    onHelp?     : () => void;
    className?  : string;
}

export function TwSwitch({
    label,
    description,
    checked,
    disabled = false,
    onChange,
    onHelp,
    className = "",
}: TwSwitchProps): ReactNode {
    return (
        <div
            className={`tw-elevated-surface flex items-center justify-between gap-3 px-3.5 py-2.5 ${className}`}
        >
            <div className="flex min-w-0 flex-1 items-center gap-2">
                <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium" style={{ color : "var(--tw-text-primary)" }}>
                        {label}
                    </div>
                    {description && (
                        <div className="truncate text-[11px]" style={{ color : "var(--tw-text-muted)" }}>
                            {description}
                        </div>
                    )}
                </div>
                {onHelp && (
                    <button
                        type="button"
                        onClick={onHelp}
                        className="tw-chamfer-badge shrink-0 cursor-pointer p-1 opacity-75 transition hover:bg-white/10 hover:opacity-100"
                        style={{ color : "var(--tw-accent-secondary)" }}
                        aria-label="Help"
                    >
                        <HelpCircle className="h-4 w-4" />
                    </button>
                )}
            </div>

            <button
                type="button"
                role="switch"
                aria-checked={checked}
                disabled={disabled}
                onClick={() => onChange(!checked)}
                className="tw-chamfer-control relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center transition disabled:cursor-not-allowed disabled:opacity-45"
                style={{
                    background : checked ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)",
                }}
            >
                <span
                    className="tw-chamfer-control-inner relative flex h-full w-full items-center px-0.5 transition-colors"
                    style={{
                        backgroundColor : checked ? "var(--tw-accent-primary)" : "var(--tw-bg-input)",
                    }}
                >
                    <span
                        className="tw-chamfer-badge h-4 w-4 transition-transform duration-150"
                        style={{
                            transform       : checked ? "translateX(20px)" : "translateX(0px)",
                            backgroundColor : checked ? "var(--tw-text-on-accent)" : "var(--tw-text-muted)",
                        }}
                    />
                </span>
            </button>
        </div>
    );
}

export interface TwSliderProps {
    label       : ReactNode;
    value       : number;
    min         : number;
    max         : number;
    step?       : number;
    valueText?  : string;
    disabled?   : boolean;
    onChange    : (next: number) => void;
    onCommit?   : (next: number) => void;
    leftAddon?  : ReactNode;
    className?  : string;
}

export function TwSlider({
    label,
    value,
    min,
    max,
    step = 1,
    valueText,
    disabled = false,
    onChange,
    onCommit,
    leftAddon,
    className = "",
}: TwSliderProps): ReactNode {
    return (
        <div className={`tw-elevated-surface space-y-2 px-3.5 py-2.5 ${className}`}>
            <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                    {leftAddon}
                    <span className="truncate text-xs font-semibold" style={{ color : "var(--tw-text-primary)" }}>
                        {label}
                    </span>
                </div>
                <TwBadge tone="accent">{valueText ?? String(value)}</TwBadge>
            </div>
            <input
                type="range"
                min={min}
                max={max}
                step={step}
                value={value}
                disabled={disabled}
                onChange={e => onChange(Number(e.target.value))}
                onPointerUp={e => onCommit?.(Number((e.target as HTMLInputElement).value))}
                onKeyUp={e => onCommit?.(Number((e.target as HTMLInputElement).value))}
                className="h-2 w-full cursor-pointer accent-amber-400 disabled:cursor-not-allowed disabled:opacity-45"
                style={{ accentColor : "var(--tw-accent-primary)" }}
            />
        </div>
    );
}

export interface TwTabItem<T extends string | number = string> {
    id          : T;
    label       : ReactNode;
    hasRedDot?  : boolean;
}

export function TwTabs<T extends string | number>({
    items,
    activeId,
    onSelect,
    className = "",
}: {
    items       : readonly TwTabItem<T>[];
    activeId    : T;
    onSelect    : (id: T) => void;
    className?  : string;
}): ReactNode {
    return (
        <div className={`flex flex-wrap gap-1.5 ${className}`}>
            {items.map(item => {
                const isActive = item.id === activeId;
                return (
                    <div key={String(item.id)} className="relative inline-flex">
                        <button
                            type="button"
                            onClick={() => onSelect(item.id)}
                            className="tw-chamfer-control cursor-pointer transition hover:brightness-110"
                            style={{
                                background : isActive ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)",
                            }}
                        >
                            <span
                                className="tw-chamfer-control-inner flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
                                style={{
                                    backgroundColor : isActive ? "var(--tw-accent-primary)" : "var(--tw-bg-elevated)",
                                    color           : isActive ? "var(--tw-text-on-accent)" : "var(--tw-text-secondary)",
                                }}
                            >
                                <span>{item.label}</span>
                            </span>
                        </button>
                        {item.hasRedDot && (
                            <span
                                className="pointer-events-none absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full ring-2"
                                style={{
                                    backgroundColor   : "var(--tw-danger)",
                                    "--tw-ring-color" : "var(--tw-bg-surface)",
                                } as CSSProperties}
                            />
                        )}
                    </div>
                );
            })}
        </div>
    );
}

export function TwEmptyState({
    text,
    className = "",
}: {
    text        : ReactNode;
    className?  : string;
}): ReactNode {
    return (
        <div
            className={`tw-elevated-surface flex min-h-[120px] items-center justify-center p-6 text-center text-xs ${className}`}
            style={{ color : "var(--tw-text-muted)" }}
        >
            {text}
        </div>
    );
}
