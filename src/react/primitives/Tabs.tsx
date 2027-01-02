import type { ReactNode } from "react";
import { Tabs as BaseTabs } from "@base-ui/react/tabs";
import { cn } from "../utils/cn.ts";
import { playUiSfx, type UiSfxKind } from "../utils/sfx.ts";

export interface TabItem<T extends string> {
    readonly value: T;
    readonly label: ReactNode;
    readonly icon?: ReactNode;
    readonly badge?: ReactNode;
    readonly disabled?: boolean;
    readonly tabProps?: Readonly<Record<`data-${string}`, string | undefined>>;
    readonly content: ReactNode;
}

export interface TabsProps<T extends string> {
    readonly items: readonly TabItem<T>[];
    readonly value?: T;
    readonly defaultValue?: T;
    readonly onValueChange?: (value: T) => void;
    readonly sfx?: UiSfxKind;
    readonly className?: string;
    readonly listClassName?: string;
    readonly panelClassName?: string;
}

export function Tabs<T extends string>(props: TabsProps<T>) {
    const {
        items,
        value,
        defaultValue,
        onValueChange,
        sfx = "neutral",
        className,
        listClassName,
        panelClassName,
    } = props;

    return (
        <BaseTabs.Root
            value={value}
            defaultValue={defaultValue ?? items[0]?.value}
            onValueChange={nextValue => {
                if (typeof nextValue === "string") {
                    playUiSfx(sfx);
                    onValueChange?.(nextValue as T);
                }
            }}
            className={cn("flex flex-col gap-3", className)}
        >
            <BaseTabs.List
                className={cn(
                    "flex shrink-0 items-center gap-1 overflow-x-auto overscroll-x-contain border-b border-border-default pb-0",
                    listClassName,
                )}
            >
                {items.map(item => (
                    <BaseTabs.Tab
                        key={item.value}
                        value={item.value}
                        disabled={item.disabled}
                        {...item.tabProps}
                        className={cn(
                            "inline-flex min-h-[var(--tw-control-height-md)] shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-1.5 text-[13px] font-medium leading-snug",
                            "border-transparent text-text-secondary hover:text-text-primary",
                            "data-[active]:border-accent-gold data-[active]:text-text-primary",
                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-inset",
                            "cursor-pointer select-none transition-colors duration-[var(--tw-duration-fast)]",
                            "disabled:opacity-45 disabled:cursor-not-allowed",
                        )}
                    >
                        {item.icon != null && <span className="inline-flex shrink-0 items-center">{item.icon}</span>}
                        <span>{item.label}</span>
                        {item.badge != null && <span className="inline-flex shrink-0 items-center">{item.badge}</span>}
                    </BaseTabs.Tab>
                ))}
            </BaseTabs.List>
            {items.map(item => (
                <BaseTabs.Panel
                    key={item.value}
                    value={item.value}
                    className={cn("outline-none focus-visible:ring-2 focus-visible:ring-focus-ring rounded-control", panelClassName)}
                >
                    {item.content}
                </BaseTabs.Panel>
            ))}
        </BaseTabs.Root>
    );
}
