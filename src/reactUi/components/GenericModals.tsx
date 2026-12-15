import type { ReactNode } from "react";
import { Check, HelpCircle, Settings } from "lucide-react";
import { Lang_TextType, Lang_Utils } from "../../internal.ts";
import { TwButton, TwEmptyState, TwModalFrame } from "./primitives.tsx";

export interface GenericSelectModalProps<T> {
    isOpen          : boolean;
    mode            : "single-two-tap" | "single-instant" | "multi";
    title           : ReactNode;
    subtitle?       : ReactNode;
    tips?           : ReactNode;
    icon?           : ReactNode;
    items           : readonly T[];
    getKey          : (item: T) => string | number;
    renderItem      : (item: T, isSelected: boolean) => ReactNode;
    isSelected      : (item: T) => boolean;
    onItemClick     : (item: T) => void;
    columnsClass?   : string;
    maxWidthClass?  : string;
    emptyText?      : ReactNode;
    showSelectAll?  : boolean;
    isAllSelected?  : boolean;
    onToggleAll?    : () => void;
    selectedText?   : ReactNode;
    confirmText?    : ReactNode;
    cancelText?     : ReactNode;
    onConfirm?      : () => void;
    onClose         : () => void;
    onHelp?         : () => void;
    onSettings?     : () => void;
    closeOnBackdrop?: boolean;
    extraFooterLeft?: ReactNode;
    dangerAccent?   : boolean;
}

export function GenericSelectModal<T>({
    isOpen,
    mode,
    title,
    subtitle,
    tips,
    icon,
    items,
    getKey,
    renderItem,
    isSelected,
    onItemClick,
    columnsClass = "grid-cols-2 sm:grid-cols-3",
    maxWidthClass = "max-w-3xl",
    emptyText,
    showSelectAll = false,
    isAllSelected = false,
    onToggleAll,
    selectedText,
    confirmText,
    cancelText,
    onConfirm,
    onClose,
    onHelp,
    onSettings,
    closeOnBackdrop = true,
    extraFooterLeft,
    dangerAccent = false,
}: GenericSelectModalProps<T>): ReactNode {
    const headerTools = (onHelp || onSettings) ? (
        <div className="flex items-center gap-1.5">
            {onSettings && (
                <TwButton size="sm" variant="secondary" icon={<Settings className="h-3.5 w-3.5" />} onClick={onSettings} />
            )}
            {onHelp && (
                <TwButton size="sm" variant="secondary" icon={<HelpCircle className="h-3.5 w-3.5" />} onClick={onHelp} />
            )}
        </div>
    ) : null;

    return (
        <TwModalFrame
            isOpen={isOpen}
            title={title}
            subtitle={subtitle}
            icon={icon}
            maxWidthClass={maxWidthClass}
            showCloseButton={true}
            closeOnBackdrop={closeOnBackdrop}
            onClose={onClose}
            footer={(
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        {extraFooterLeft}
                        {headerTools}
                        {selectedText && (
                            <span className="text-xs font-semibold tabular-nums" style={{ color : "var(--tw-text-secondary)" }}>
                                {selectedText}
                            </span>
                        )}
                    </div>
                    <div className="flex items-center gap-2">
                        {cancelText && (
                            <TwButton variant="secondary" onClick={onClose}>
                                {cancelText}
                            </TwButton>
                        )}
                        {mode === "multi" && onConfirm && (
                            <TwButton variant="primary" onClick={onConfirm}>
                                {confirmText ?? Lang_Utils.getText(Lang_TextType.TextType.B0026)}
                            </TwButton>
                        )}
                    </div>
                </div>
            )}
        >
            <div className="space-y-3">
                {(tips || (showSelectAll && items.length > 0 && onToggleAll)) && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs" style={{ color : "var(--tw-text-muted)" }}>
                            {tips}
                        </div>
                        {showSelectAll && items.length > 0 && onToggleAll && (
                            <button
                                type="button"
                                onClick={onToggleAll}
                                className="tw-chamfer-control cursor-pointer transition hover:brightness-110"
                                style={{ background : isAllSelected ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)" }}
                            >
                                <span
                                    className="tw-chamfer-control-inner flex items-center gap-1.5 px-3 py-1 text-xs font-semibold"
                                    style={{
                                        backgroundColor : isAllSelected ? "var(--tw-accent-primary)" : "var(--tw-bg-elevated)",
                                        color           : isAllSelected ? "var(--tw-text-on-accent)" : "var(--tw-text-primary)",
                                    }}
                                >
                                    <Check className={`h-3.5 w-3.5 ${isAllSelected ? "opacity-100" : "opacity-35"}`} />
                                    {Lang_Utils.getText(Lang_TextType.TextType.B0761)}
                                </span>
                            </button>
                        )}
                    </div>
                )}

                {items.length === 0 ? (
                    <TwEmptyState text={emptyText ?? Lang_Utils.getText(Lang_TextType.TextType.B0278)} />
                ) : (
                    <div className={`tw-scrollbar tw-touch-scroll grid max-h-[54vh] gap-2 overflow-y-auto pr-1 ${columnsClass}`}>
                        {items.map(item => {
                            const selected = isSelected(item);
                            const borderBg = selected
                                ? (dangerAccent ? "var(--tw-metallic-border-danger)" : "var(--tw-metallic-border-accent)")
                                : "var(--tw-metallic-border)";
                            return (
                                <button
                                    key={String(getKey(item))}
                                    type="button"
                                    onClick={() => onItemClick(item)}
                                    className={`tw-chamfer-control w-full cursor-pointer text-left transition hover:brightness-110 ${selected && mode === "single-two-tap" ? "ring-1 ring-[var(--tw-accent-primary)]" : ""}`}
                                    style={{ background : borderBg }}
                                >
                                    <div
                                        className="tw-chamfer-control-inner h-full w-full px-3 py-2"
                                        style={{
                                            backgroundColor : selected ? "var(--tw-bg-subtle)" : "var(--tw-bg-elevated)",
                                        }}
                                    >
                                        {renderItem(item, selected)}
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>
        </TwModalFrame>
    );
}

export interface GenericInputModalProps {
    isOpen         : boolean;
    title          : ReactNode;
    subtitle?      : ReactNode;
    icon?          : ReactNode;
    maxWidthClass? : string;
    onHelp?        : () => void;
    onCancel       : () => void;
    onConfirm      : () => void;
    confirmText?   : ReactNode;
    cancelText?    : ReactNode;
    extraLeft?     : ReactNode;
    children       : ReactNode;
}

export function GenericInputModal({
    isOpen,
    title,
    subtitle,
    icon,
    maxWidthClass = "max-w-lg",
    onHelp,
    onCancel,
    onConfirm,
    confirmText,
    cancelText,
    extraLeft,
    children,
}: GenericInputModalProps): ReactNode {
    return (
        <TwModalFrame
            isOpen={isOpen}
            title={title}
            subtitle={subtitle}
            icon={icon}
            maxWidthClass={maxWidthClass}
            showCloseButton={true}
            closeOnBackdrop={false}
            onClose={onCancel}
            footer={(
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        {extraLeft}
                        {onHelp && (
                            <TwButton size="sm" variant="secondary" icon={<HelpCircle className="h-3.5 w-3.5" />} onClick={onHelp} />
                        )}
                    </div>
                    <div className="flex items-center gap-2">
                        <TwButton variant="secondary" onClick={onCancel}>
                            {cancelText ?? Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                        </TwButton>
                        <TwButton variant="primary" onClick={onConfirm}>
                            {confirmText ?? Lang_Utils.getText(Lang_TextType.TextType.B0026)}
                        </TwButton>
                    </div>
                </div>
            )}
        >
            {children}
        </TwModalFrame>
    );
}
