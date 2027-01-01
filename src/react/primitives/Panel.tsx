import {
    forwardRef,
    type CSSProperties,
    type HTMLAttributes,
    type PointerEvent,
    type ReactNode,
    type WheelEvent,
} from "react";
import { VisualAssets_ColorTokens } from "../../internal.ts";
import { cn } from "../utils/cn.ts";

export type PanelVariant = "surface" | "elevated" | "hud" | "inset";
export type PanelPadding = "none" | "sm" | "md" | "lg";

export interface PanelProps extends HTMLAttributes<HTMLDivElement> {
    readonly variant?: PanelVariant;
    readonly padding?: PanelPadding;
    readonly factionSkinId?: number;
    readonly coForceId?: number;
    readonly tintSurface?: boolean;
    readonly header?: ReactNode;
    readonly footer?: ReactNode;
    readonly stopCanvasPropagation?: boolean;
}

const VARIANT_CLASSES: Readonly<Record<PanelVariant, string>> = {
    surface: "bg-surface-1 border border-border-subtle",
    elevated: "bg-surface-2 border border-border-default",
    hud: "tw-hud-surface",
    inset: "bg-surface-0 border border-border-subtle",
};

const PADDING_CLASSES: Readonly<Record<PanelPadding, string>> = {
    none: "",
    sm: "p-2.5",
    md: "p-3.5",
    lg: "p-5",
};

export const Panel = forwardRef<HTMLDivElement, PanelProps>(function PanelImpl(props, ref) {
    const {
        variant = "surface",
        padding = "md",
        factionSkinId,
        coForceId,
        tintSurface = false,
        header,
        footer,
        stopCanvasPropagation = false,
        className,
        style,
        onPointerDown,
        onWheel,
        children,
        ...rest
    } = props;

    let accentVarName: string | null = null;
    let tintVarName: string | null = null;
    let injectedVars: Record<string, string> | null = null;

    if (factionSkinId !== undefined) {
        injectedVars = { ...VisualAssets_ColorTokens.getForceSkinCssVars(factionSkinId) };
        accentVarName = "var(--tw-skin-primary)";
        tintVarName = tintSurface ? "var(--tw-skin-surface)" : null;
    } else if (coForceId !== undefined) {
        const coVars = VisualAssets_ColorTokens.getCoForceCssVars(coForceId);
        if (coVars != null) {
            injectedVars = { ...coVars };
            accentVarName = "var(--tw-co-force-primary)";
            tintVarName = tintSurface ? "var(--tw-co-force-surface)" : null;
        }
    }

    const mergedStyle: CSSProperties = {
        ...(injectedVars as CSSProperties | null),
        ...(tintVarName != null ? { backgroundColor: tintVarName } : null),
        ...(accentVarName != null ? { borderLeftWidth: "3px", borderLeftColor: accentVarName } : null),
        ...style,
    };

    const handlePointerDown = (event: PointerEvent<HTMLDivElement>): void => {
        if (stopCanvasPropagation) {
            event.stopPropagation();
        }
        onPointerDown?.(event);
    };

    const handleWheel = (event: WheelEvent<HTMLDivElement>): void => {
        if (stopCanvasPropagation) {
            event.stopPropagation();
        }
        onWheel?.(event);
    };

    return (
        <div
            ref={ref}
            style={mergedStyle}
            onPointerDown={handlePointerDown}
            onWheel={handleWheel}
            className={cn(
                "rounded-panel text-text-primary",
                VARIANT_CLASSES[variant],
                header == null && footer == null && PADDING_CLASSES[padding],
                className,
            )}
            {...rest}
        >
            {header != null && (
                <div className="flex min-h-9 items-center justify-between gap-2 border-b border-border-subtle px-3.5 py-1.5">
                    {header}
                </div>
            )}
            {(header != null) || (footer != null) ? (
                <div className={cn(PADDING_CLASSES[padding])}>{children}</div>
            ) : (
                children
            )}
            {footer != null && (
                <div className="flex items-center justify-end gap-2 border-t border-border-subtle px-3.5 py-1.5">
                    {footer}
                </div>
            )}
        </div>
    );
});
