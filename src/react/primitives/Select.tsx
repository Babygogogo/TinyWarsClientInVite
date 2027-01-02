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

export type SelectBackdropVariant = "transparent" | "scrim";

export interface SelectOption<T extends string | number> {
    readonly value: T;
    readonly label: ReactNode;
    readonly textValue?: string;
    readonly disabled?: boolean;
}

export interface SelectProps<T extends string | number> {
    readonly value: T;
    readonly onValueChange: (value: T) => void;
    readonly options: readonly SelectOption<T>[];
    readonly label?: ReactNode;
    readonly "aria-label"?: string;
    readonly "aria-labelledby"?: string;
    readonly placeholder?: string;
    readonly hint?: ReactNode;
    readonly error?: ReactNode;
    readonly disabled?: boolean;
    readonly id?: string;
    readonly name?: string;
    readonly panelId?: string;
    readonly backdropVariant?: SelectBackdropVariant;
    readonly renderValue?: (selectedOption: SelectOption<T> | undefined) => ReactNode;
    readonly sfx?: UiSfxKind;
    readonly className?: string;
    readonly valueClassName?: string;
    readonly containerClassName?: string;
    readonly popupClassName?: string;
    readonly listClassName?: string;
}

export function Select<T extends string | number>(props: SelectProps<T>) {
    const {
        value,
        onValueChange,
        options,
        label,
        "aria-label": ariaLabel,
        "aria-labelledby": ariaLabelledBy,
        placeholder = "Select...",
        hint,
        error,
        disabled = false,
        id,
        name,
        panelId = "ReactSelect",
        backdropVariant = "transparent",
        renderValue,
        sfx = "neutral",
        className,
        valueClassName,
        containerClassName,
        popupClassName,
        listClassName,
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
        panelId,
        blocking: true,
        dismissibleByEscape: true,
        scope: "route",
        onClose: () => {
            requestClose();
        },
    });

    const portalContainer = getOverlayPortalContainer();
    const selectedOption = options.find(opt => Object.is(opt.value, value));
    const items = options.map(opt => ({
        value: opt.value,
        label: opt.textValue ?? opt.label,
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
                    aria-label={ariaLabel}
                    aria-labelledby={ariaLabelledBy}
                    aria-invalid={error != null || undefined}
                    className={cn(
                        "tw-react-input flex min-h-[var(--tw-control-height-md)] w-full items-center justify-between gap-2 rounded-control border bg-surface-2 px-3 py-1.5 text-left text-text-primary",
                        "transition-colors duration-[var(--tw-duration-fast)]",
                        error != null ? "border-status-error" : "border-border-default hover:border-border-strong focus-visible:border-focus-ring data-[popup-open]:border-focus-ring",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring/30",
                        "cursor-pointer select-none disabled:opacity-55 disabled:cursor-not-allowed",
                        className,
                    )}
                >
                    {renderValue != null ? (
                        <BaseSelect.Value placeholder={placeholder} className={cn("min-w-0 flex-1 overflow-hidden", valueClassName)}>
                            {() => renderValue(selectedOption)}
                        </BaseSelect.Value>
                    ) : (
                        <BaseSelect.Value placeholder={placeholder} className="min-w-0 flex-1 truncate" />
                    )}
                    <BaseSelect.Icon className="inline-flex shrink-0 text-text-muted transition-transform duration-[var(--tw-duration-fast)] data-[popup-open]:rotate-180 data-[popup-open]:text-text-primary">
                        <ChevronDown className="size-4" aria-hidden="true" />
                    </BaseSelect.Icon>
                </BaseSelect.Trigger>
                <BaseSelect.Portal container={portalContainer}>
                    {isOpen && (
                        <BaseSelect.Backdrop
                            data-tw-select-backdrop="true"
                            className={cn(
                                "tw-react-root pointer-events-auto fixed inset-0 z-[calc(var(--tw-z-modal-root)+9)] touch-none",
                                backdropVariant === "scrim" ? "bg-surface-scrim/60" : "bg-transparent",
                            )}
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
                        side="bottom"
                        align="start"
                        sideOffset={4}
                        collisionPadding={8}
                        alignItemWithTrigger={false}
                        className="tw-react-root z-[calc(var(--tw-z-modal-root)+10)] outline-none"
                    >
                        <BaseSelect.Popup
                            onPointerDown={stopCanvasPointerEvent}
                            onPointerUp={stopCanvasPointerEvent}
                            onMouseDown={stopCanvasMouseEvent}
                            onMouseUp={stopCanvasMouseEvent}
                            onClick={stopCanvasMouseEvent}
                            onWheel={stopCanvasWheelEvent}
                            className={cn(
                                "pointer-events-auto flex flex-col overflow-hidden rounded-panel border border-border-strong bg-surface-3 text-text-primary shadow-2xl outline-none",
                                "min-w-[var(--anchor-width)] max-w-[calc(100vw-1rem)]",
                                "origin-[var(--transform-origin)] transition-[opacity,transform] duration-[var(--tw-duration-fast)]",
                                "data-[starting-style]:scale-[0.98] data-[starting-style]:opacity-0 data-[ending-style]:scale-[0.98] data-[ending-style]:opacity-0",
                                popupClassName,
                            )}
                        >
                            <BaseSelect.List
                                aria-label={ariaLabel}
                                className={cn(
                                    "flex max-h-[min(18rem,var(--available-height,18rem))] flex-col gap-0.5 overflow-y-auto overscroll-contain scroll-py-1.5 p-1.5",
                                    listClassName,
                                )}
                            >
                                {options.map(opt => (
                                    <BaseSelect.Item
                                        key={String(opt.value)}
                                        value={opt.value}
                                        label={opt.textValue}
                                        disabled={opt.disabled}
                                        className={cn(
                                            "group/select-item flex min-h-[var(--tw-control-height-sm)] cursor-pointer select-none items-center justify-between gap-2 rounded-control border border-transparent px-2.5 py-1.5 text-[13px] leading-snug text-text-secondary outline-none",
                                            "transition-colors duration-[var(--tw-duration-fast)]",
                                            "data-[highlighted]:bg-surface-2 data-[highlighted]:text-text-primary",
                                            "data-[selected]:border-accent-gold-border data-[selected]:bg-accent-gold-subtle data-[selected]:font-medium data-[selected]:text-text-primary",
                                            "data-[disabled]:opacity-45 data-[disabled]:cursor-not-allowed",
                                        )}
                                    >
                                        <BaseSelect.ItemText className="min-w-0 flex-1 whitespace-normal break-words">{opt.label}</BaseSelect.ItemText>
                                        <BaseSelect.ItemIndicator className="inline-flex shrink-0 text-accent-gold">
                                            <Check className="size-3.5" aria-hidden="true" />
                                        </BaseSelect.ItemIndicator>
                                    </BaseSelect.Item>
                                ))}
                            </BaseSelect.List>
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
