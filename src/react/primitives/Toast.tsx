import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { AuxiliaryTypes_ExternalStore } from "../../internal.ts";
import { useExternalStoreSelector } from "../hooks/useExternalStoreSelector.ts";
import { cn } from "../utils/cn.ts";
import { OverlayPortal, stopCanvasPointerEvent, stopCanvasWheelEvent } from "./OverlayPortal.tsx";

export type ToastVariant = "info" | "success" | "warning" | "error";

export interface ToastItem {
    readonly id: string;
    readonly message: string;
    readonly variant: ToastVariant;
    readonly durationMs: number;
}

export interface ToastOptions {
    readonly variant?: ToastVariant;
    readonly durationMs?: number;
}

export interface ToastStoreApi {
    readonly getSnapshot: () => readonly ToastItem[];
    readonly subscribe: (listener: (items: readonly ToastItem[]) => void) => () => void;
    readonly showToast: (message: string, options?: ToastOptions) => string;
    readonly dismissToast: (id: string) => void;
    readonly clearToasts: () => void;
}

const DEFAULT_DURATION_MS = 3200;
const MAX_VISIBLE_TOASTS = 4;

export function createToastStore(): ToastStoreApi {
    const store = AuxiliaryTypes_ExternalStore.createExternalStore<readonly ToastItem[]>(Object.freeze([]));
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    let nextSeq = 0;

    const clearTimer = (id: string): void => {
        const timerId = timers.get(id);
        if (timerId != null) {
            timers.delete(id);
            clearTimeout(timerId);
        }
    };

    const dismissToastImpl = (id: string): void => {
        clearTimer(id);
        store.update(prev => {
            const next = prev.filter(item => item.id !== id);
            return next.length === prev.length ? prev : Object.freeze(next);
        });
    };

    const showToastImpl = (message: string, options?: ToastOptions): string => {
        const id = `toast-${++nextSeq}`;
        const variant = options?.variant ?? "info";
        const durationMs = options?.durationMs ?? DEFAULT_DURATION_MS;
        const item: ToastItem = Object.freeze({
            id,
            message,
            variant,
            durationMs,
        });

        store.update(prev => {
            const combined = [...prev, item];
            const dropped = combined.length > MAX_VISIBLE_TOASTS
                ? combined.slice(0, combined.length - MAX_VISIBLE_TOASTS)
                : [];
            for (const old of dropped) {
                clearTimer(old.id);
            }
            const kept = dropped.length > 0 ? combined.slice(-MAX_VISIBLE_TOASTS) : combined;
            return Object.freeze(kept);
        });

        if (durationMs > 0) {
            const timerId = setTimeout(() => {
                dismissToastImpl(id);
            }, durationMs);
            timers.set(id, timerId);
        }

        return id;
    };

    const clearToastsImpl = (): void => {
        for (const timerId of timers.values()) {
            clearTimeout(timerId);
        }
        timers.clear();
        store.setState(Object.freeze([]));
    };

    return {
        getSnapshot: () => store.getSnapshot(),
        subscribe: listener => store.subscribe(listener),
        showToast: showToastImpl,
        dismissToast: dismissToastImpl,
        clearToasts: clearToastsImpl,
    };
}

const _defaultToastStore = createToastStore();

export function showToast(message: string, options?: ToastOptions): string {
    return _defaultToastStore.showToast(message, options);
}

export function dismissToast(id: string): void {
    _defaultToastStore.dismissToast(id);
}

export function clearToasts(): void {
    _defaultToastStore.clearToasts();
}

const TOAST_VARIANT_CLASSES: Readonly<Record<ToastVariant, string>> = {
    info: "border-status-info/50 text-text-primary",
    success: "border-status-success/50 text-text-primary",
    warning: "border-status-warning/50 text-text-primary",
    error: "border-status-error/50 text-text-primary",
};

const TOAST_ICONS: Readonly<Record<ToastVariant, ReactNode>> = {
    info: <Info className="size-4 shrink-0 text-status-info" aria-hidden="true" />,
    success: <CheckCircle2 className="size-4 shrink-0 text-status-success" aria-hidden="true" />,
    warning: <AlertTriangle className="size-4 shrink-0 text-status-warning" aria-hidden="true" />,
    error: <XCircle className="size-4 shrink-0 text-status-error" aria-hidden="true" />,
};

export interface ToastViewportProps {
    readonly store?: ToastStoreApi;
}

export function ToastViewport({ store = _defaultToastStore }: ToastViewportProps) {
    const items = useExternalStoreSelector(store, snapshot => snapshot);

    if (items.length === 0) {
        return null;
    }

    return (
        <OverlayPortal>
            <div
                aria-live="polite"
                aria-relevant="additions text"
                className={cn(
                    "tw-react-root pointer-events-none fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2",
                    "pt-[calc(var(--tw-safe-top)+0.75rem)] pl-[calc(var(--tw-safe-left)+0.75rem)] pr-[calc(var(--tw-safe-right)+0.75rem)]",
                )}
            >
                {items.map(item => (
                    <div
                        key={item.id}
                        role="status"
                        data-toast-variant={item.variant}
                        onPointerDown={stopCanvasPointerEvent}
                        onWheel={stopCanvasWheelEvent}
                        className={cn(
                            "pointer-events-auto flex w-full max-w-md items-start gap-2.5 rounded-panel border bg-surface-3 px-3.5 py-2.5 shadow-xl",
                            "transition-[transform,opacity] duration-[var(--tw-duration-fast)]",
                            TOAST_VARIANT_CLASSES[item.variant],
                        )}
                    >
                        <span className="mt-0.5">{TOAST_ICONS[item.variant]}</span>
                        <span className="min-w-0 flex-1 text-[13px] leading-snug text-text-primary break-words">
                            {item.message}
                        </span>
                        <button
                            type="button"
                            aria-label="Dismiss"
                            onClick={() => store.dismissToast(item.id)}
                            className="inline-flex shrink-0 items-center justify-center rounded-control p-0.5 text-text-muted hover:bg-surface-2 hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring cursor-pointer"
                        >
                            <X className="size-3.5" aria-hidden="true" />
                        </button>
                    </div>
                ))}
            </div>
        </OverlayPortal>
    );
}
