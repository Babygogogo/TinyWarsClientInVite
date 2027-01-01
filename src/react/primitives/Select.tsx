import { useId, useRef, useState, type ReactNode } from "react";
import { Select as BaseSelect } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import { useModalBlocker } from "../hooks/useModalBlocker.ts";
import { useOverlayRegistration } from "../hooks/useOverlayRegistration.ts";
import { cn } from "../utils/cn.ts";
import { playUiSfx, type UiSfxKind } from "../utils/sfx.ts";
import {
    getOverlayPortalContainer,
    stopCanvasMouseEvent,
    stopCanvasPointerEvent,
    stopCanvasWheelEvent,
} from "./OverlayPortal.tsx";

export interface SelectOption<T extends string | number> {
    readonly value: T;
    readonly label: ReactNode;
    readonly disabled?: boolean;
}

export interface SelectProps<T extends string | number> {
    readonly value: T;
    readonly onValueChange: (value: T) => void;
    readonly options: readonly SelectOption<T>[];
    readonly label?: ReactNode;
    readonly placeholder?: string;
    readonly hint?: ReactNode;
    readonly error?: ReactNode;
    readonly disabled?: boolean;
    readonly id?: string;
    readonly name?: string;
    readonly sfx?: UiSfxKind;
    readonly className?: string;
    readonly containerClassName?: string;
}

export function Select<T extends string | number>(props: SelectProps<T>) {
    const {
        value,
        onValueChange,
        options,
        label,
        placeholder = "Select...",
        hint,
        error,
        disabled = false,
        id,
        name,
        sfx = "neutral",
        className,
        containerClassName,
    } = props;

    const generatedId = useId();
    const selectId = id ?? generatedId;
    const [isOpen, setIsOpen] = useState(false);
    const actionsRef = useRef<BaseSelect.Root.Actions | null>(null);
    const lastCloseEventRef = useRef<Event | null>(null);
    const backdropPressStartedRef = useRef(false);

    const requestClose = (): void => {
        if (actionsRef.current != null) {
            actionsRef.current.close();
            return;
        }
        setIsOpen(false);
    };

    const handleOpenChange = (
        nextOpen: boolean,
        eventDetails: BaseSelect.Root.ChangeEventDetails,
    ): void => {
        if (
            !nextOpen
            && (eventDetails.reason === "outside-press")
            && (eventDetails.event?.type !== "click")
        ) {
            eventDetails.cancel();
            return;
        }

        if (!nextOpen) {
            lastCloseEventRef.current = eventDetails.event ?? null;
            backdropPressStartedRef.current = false;
        }

        setIsOpen(nextOpen);
    };

    useModalBlocker(isOpen);
    useOverlayRegistration({
        open: isOpen,
        panelId: "ReactSelect",
        blocking: true,
        dismissibleByEscape: true,
        scope: "route",
        onClose: () => {
            requestClose();
        },
    });

    const portalContainer = getOverlayPortalContainer();
    const items = options.map(opt => ({
        value: opt.value,
        label: opt.label,
    }));

    return (
        <div className={cn("flex w-full flex-col gap-1", containerClassName)}>
            {label != null && (
                <label htmlFor={selectId} className="text-[13px] font-medium leading-snug text-text-secondary">
                    {label}
                </label>
            )}
            <BaseSelect.Root<T>
                actionsRef={actionsRef}
                id={selectId}
                name={name}
                value={value}
                items={items}
                disabled={disabled}
                modal={false}
                onOpenChange={handleOpenChange}
                onValueChange={nextValue => {
                    if (nextValue != null) {
                        playUiSfx(sfx);
                        onValueChange(nextValue);
                    }
                }}
            >
                <BaseSelect.Trigger
                    aria-invalid={error != null || undefined}
                    className={cn(
                        "tw-react-input flex min-h-[var(--tw-control-height-md)] w-full items-center justify-between gap-2 rounded-control border bg-surface-2 px-2.5 text-left text-text-primary",
                        error != null ? "border-status-error" : "border-border-default hover:border-border-strong focus-visible:border-focus-ring",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring/30",
                        "cursor-pointer select-none disabled:opacity-55 disabled:cursor-not-allowed",
                        className,
                    )}
                >
                    <BaseSelect.Value placeholder={placeholder} className="min-w-0 flex-1 truncate" />
                    <BaseSelect.Icon className="inline-flex shrink-0 text-text-muted">
                        <ChevronDown className="size-4" aria-hidden="true" />
                    </BaseSelect.Icon>
                </BaseSelect.Trigger>
                <BaseSelect.Portal container={portalContainer}>
                    {isOpen && (
                        <BaseSelect.Backdrop
                            data-tw-select-backdrop="true"
                            className="tw-react-root pointer-events-auto fixed inset-0 z-[calc(var(--tw-z-modal-root)+9)] touch-none bg-transparent"
                            onPointerDown={event => {
                                stopCanvasPointerEvent(event);
                                backdropPressStartedRef.current = true;
                            }}
                            onPointerUp={stopCanvasPointerEvent}
                            onMouseDown={event => {
                                stopCanvasMouseEvent(event);
                                backdropPressStartedRef.current = true;
                            }}
                            onMouseUp={stopCanvasMouseEvent}
                            onWheel={stopCanvasWheelEvent}
                            onClick={event => {
                                stopCanvasMouseEvent(event);
                                const hadPress = backdropPressStartedRef.current;
                                backdropPressStartedRef.current = false;
                                if (!hadPress && (event.detail !== 0)) {
                                    return;
                                }
                                if (lastCloseEventRef.current === event.nativeEvent) {
                                    return;
                                }
                                requestClose();
                            }}
                        />
                    )}
                    <BaseSelect.Positioner
                        sideOffset={4}
                        alignItemWithTrigger={false}
                        className="tw-react-root z-[calc(var(--tw-z-modal-root)+10)] outline-none"
                    >
                        <BaseSelect.Popup
                            onPointerDown={stopCanvasPointerEvent}
                            onPointerUp={stopCanvasPointerEvent}
                            onMouseDown={stopCanvasMouseEvent}
                            onMouseUp={stopCanvasMouseEvent}
                            onWheel={stopCanvasWheelEvent}
                            className={cn(
                                "pointer-events-auto max-h-64 min-w-[var(--anchor-width)] overflow-y-auto rounded-panel border border-border-strong bg-surface-3 p-1 text-text-primary shadow-xl outline-none",
                            )}
                        >
                            {options.map(opt => (
                                <BaseSelect.Item
                                    key={String(opt.value)}
                                    value={opt.value}
                                    disabled={opt.disabled}
                                    className={cn(
                                        "flex min-h-[var(--tw-control-height-sm)] cursor-pointer select-none items-center justify-between gap-2 rounded-control px-2.5 py-1.5 text-[13px] leading-snug text-text-primary outline-none",
                                        "data-[highlighted]:bg-surface-2 data-[selected]:text-focus-ring data-[disabled]:opacity-45 data-[disabled]:cursor-not-allowed",
                                    )}
                                >
                                    <BaseSelect.ItemText className="min-w-0 flex-1">{opt.label}</BaseSelect.ItemText>
                                    <BaseSelect.ItemIndicator className="inline-flex shrink-0 text-focus-ring">
                                        <Check className="size-3.5" aria-hidden="true" />
                                    </BaseSelect.ItemIndicator>
                                </BaseSelect.Item>
                            ))}
                        </BaseSelect.Popup>
                    </BaseSelect.Positioner>
                </BaseSelect.Portal>
            </BaseSelect.Root>
            {error != null ? (
                <p role="alert" className="text-xs leading-snug text-status-error">{error}</p>
            ) : hint != null ? (
                <p className="text-xs leading-snug text-text-muted">{hint}</p>
            ) : null}
        </div>
    );
}
