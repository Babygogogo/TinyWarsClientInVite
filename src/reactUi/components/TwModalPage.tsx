import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, HelpCircle, X } from "lucide-react";
import { TwButton } from "./primitives.tsx";

export interface TwModalPagePagination {
    pageIndex          : number;
    totalPages         : number;
    onPrev             : () => void;
    onNext             : () => void;
    filterActiveLabel? : string | null;
}

export interface TwModalPageProps {
    isOpen            : boolean;
    title             : ReactNode;
    subtitle?         : ReactNode;
    icon?             : ReactNode;
    maxWidthClass?    : string;
    heightClass?      : string;
    headerRight?      : ReactNode;
    toolbar?          : ReactNode;
    leftPane?         : ReactNode;
    leftPaneClassName?: string;
    pagination?       : TwModalPagePagination;
    footer?           : ReactNode;
    showCloseButton?  : boolean;
    closeOnBackdrop?  : boolean;
    onClose?          : () => void;
    onHelp?           : () => void;
    children          : ReactNode;
}

export function TwModalPage({
    isOpen,
    title,
    subtitle,
    icon,
    maxWidthClass = "max-w-5xl",
    heightClass = "h-[86vh]",
    headerRight,
    toolbar,
    leftPane,
    leftPaneClassName = "w-full lg:w-[44%]",
    pagination,
    footer,
    showCloseButton = true,
    closeOnBackdrop = true,
    onClose,
    onHelp,
    children,
}: TwModalPageProps): ReactNode {
    if (!isOpen) {
        return null;
    }

    return (
        <div
            className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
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
                <div className="tw-chamfer-panel w-full" style={{ background : "var(--tw-metallic-border)" }}>
                    <div className={`tw-chamfer-panel-inner flex w-full flex-col overflow-hidden ${heightClass}`}>
                        <div className="tw-metallic-top-line shrink-0 opacity-85" />

                        {/* Sticky Header */}
                        <div
                            className="flex shrink-0 items-center justify-between gap-3 border-b px-5 py-3"
                            style={{
                                borderColor     : "var(--tw-border-subtle)",
                                backgroundColor : "var(--tw-bg-elevated)",
                            }}
                        >
                            <div className="flex min-w-0 items-center gap-2.5">
                                {icon && <span className="shrink-0">{icon}</span>}
                                <div className="min-w-0">
                                    <h3
                                        className="truncate text-base font-bold tracking-wide"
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

                            <div className="flex shrink-0 items-center gap-2">
                                {headerRight}
                                {onHelp && (
                                    <button
                                        type="button"
                                        onClick={onHelp}
                                        className="tw-chamfer-badge cursor-pointer p-1.5 opacity-80 transition hover:bg-white/10 hover:opacity-100"
                                        style={{ color : "var(--tw-accent-secondary)" }}
                                        aria-label="Help"
                                    >
                                        <HelpCircle className="h-4 w-4" />
                                    </button>
                                )}
                                {showCloseButton && onClose && (
                                    <button
                                        type="button"
                                        onClick={onClose}
                                        className="tw-chamfer-badge cursor-pointer p-1.5 opacity-75 transition hover:bg-white/10 hover:opacity-100"
                                        style={{ color : "var(--tw-text-secondary)" }}
                                        aria-label="Close"
                                    >
                                        <X className="h-4 w-4" />
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* Optional Toolbar */}
                        {toolbar && (
                            <div
                                className="shrink-0 border-b px-5 py-2.5"
                                style={{
                                    borderColor     : "var(--tw-border-subtle)",
                                    backgroundColor : "var(--tw-bg-surface)",
                                }}
                            >
                                {toolbar}
                            </div>
                        )}

                        {/* Main Split or Single Body */}
                        <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
                            {leftPane && (
                                <div
                                    className={`tw-scrollbar tw-touch-scroll flex shrink-0 flex-col overflow-y-auto border-b p-4 lg:border-r lg:border-b-0 ${leftPaneClassName}`}
                                    style={{ borderColor : "var(--tw-border-subtle)" }}
                                >
                                    {leftPane}
                                </div>
                            )}
                            <div className="tw-scrollbar tw-touch-scroll flex min-h-0 flex-1 flex-col overflow-y-auto p-4 sm:p-5">
                                {children}
                            </div>
                        </div>

                        {/* Optional Pagination + Footer */}
                        {(pagination || footer) && (
                            <div
                                className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t px-5 py-3"
                                style={{
                                    borderColor     : "var(--tw-border-subtle)",
                                    backgroundColor : "var(--tw-bg-elevated)",
                                }}
                            >
                                {pagination ? (
                                    <div className="flex items-center gap-2">
                                        <TwButton
                                            size="sm"
                                            variant="secondary"
                                            icon={<ChevronLeft className="h-3.5 w-3.5" />}
                                            disabled={pagination.pageIndex <= 0}
                                            onClick={pagination.onPrev}
                                        >
                                            Prev
                                        </TwButton>
                                        <span
                                            className="px-2 font-mono text-xs font-semibold tabular-nums"
                                            style={{ color : pagination.filterActiveLabel ? "var(--tw-warning)" : "var(--tw-text-primary)" }}
                                        >
                                            {pagination.pageIndex + 1} / {Math.max(1, pagination.totalPages)}
                                            {pagination.filterActiveLabel ? ` (${pagination.filterActiveLabel})` : ""}
                                        </span>
                                        <TwButton
                                            size="sm"
                                            variant="secondary"
                                            icon={<ChevronRight className="h-3.5 w-3.5" />}
                                            disabled={pagination.pageIndex + 1 >= pagination.totalPages}
                                            onClick={pagination.onNext}
                                        >
                                            Next
                                        </TwButton>
                                    </div>
                                ) : <div />}

                                {footer && <div className="flex flex-wrap items-center gap-2.5">{footer}</div>}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
