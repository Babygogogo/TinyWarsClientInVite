import type { CSSProperties, HTMLAttributes, ReactNode } from "react";
import { VisualAssets_ColorTokens } from "../../internal.ts";
import { cn } from "../utils/cn.ts";

export type FactionChipVariant = "dot" | "badge" | "row";

interface FactionChipBaseProps extends HTMLAttributes<HTMLDivElement> {
    readonly variant?: FactionChipVariant;
    readonly active?: boolean;
    readonly label?: ReactNode;
    readonly meta?: ReactNode;
    readonly children?: ReactNode;
}

export type FactionChipProps = FactionChipBaseProps & (
    | { readonly skinId: number; readonly coForceId?: undefined }
    | { readonly coForceId: number; readonly skinId?: undefined }
);

interface ResolvedFactionVars {
    readonly vars: Readonly<Record<string, string>>;
    readonly primaryVar: string;
    readonly surfaceVar: string;
    readonly borderVar: string;
    readonly textOnPrimaryVar: string;
    readonly key: string;
}

function _resolveFactionVars(props: FactionChipProps): ResolvedFactionVars {
    if (props.skinId !== undefined) {
        const token = VisualAssets_ColorTokens.getForceSkinColorToken(props.skinId);
        return {
            vars: VisualAssets_ColorTokens.getForceSkinCssVars(props.skinId),
            primaryVar: "var(--tw-skin-primary)",
            surfaceVar: "var(--tw-skin-surface)",
            borderVar: "var(--tw-skin-border)",
            textOnPrimaryVar: "var(--tw-skin-text-on-primary)",
            key: `skin-${token.skinId}-${token.key}`,
        };
    }

    const coToken = VisualAssets_ColorTokens.getCoForceColorToken(props.coForceId);
    const coVars = VisualAssets_ColorTokens.getCoForceCssVars(props.coForceId);
    if ((coToken != null) && (coVars != null)) {
        return {
            vars: coVars,
            primaryVar: "var(--tw-co-force-primary)",
            surfaceVar: "var(--tw-co-force-surface)",
            borderVar: "var(--tw-co-force-border)",
            textOnPrimaryVar: "var(--tw-co-force-text-on-primary)",
            key: `co-${coToken.forceId}-${coToken.key}`,
        };
    }

    const fallbackToken = VisualAssets_ColorTokens.getForceSkinColorToken(0);
    return {
        vars: VisualAssets_ColorTokens.getForceSkinCssVars(0),
        primaryVar: "var(--tw-skin-primary)",
        surfaceVar: "var(--tw-skin-surface)",
        borderVar: "var(--tw-skin-border)",
        textOnPrimaryVar: "var(--tw-skin-text-on-primary)",
        key: `skin-${fallbackToken.skinId}-${fallbackToken.key}`,
    };
}

export function FactionChip(props: FactionChipProps) {
    const {
        variant = "badge",
        active = false,
        label,
        meta,
        skinId,
        coForceId,
        className,
        style,
        children,
        ...rest
    } = props;

    const resolved = _resolveFactionVars(props);
    const baseVarsStyle = resolved.vars as CSSProperties;

    if (variant === "dot") {
        return (
            <div
                data-faction={resolved.key}
                data-skin-id={skinId}
                data-co-force-id={coForceId}
                style={baseVarsStyle}
                className={cn("inline-flex items-center gap-1.5 text-[13px] text-text-primary", className)}
                {...rest}
            >
                <span
                    aria-hidden="true"
                    className="inline-block size-2.5 shrink-0 rounded-full border border-border-strong/50"
                    style={{ backgroundColor: resolved.primaryVar }}
                />
                {label != null && <span className="min-w-0 leading-snug">{label}</span>}
                {children}
            </div>
        );
    }

    if (variant === "row") {
        const rowStyle: CSSProperties = {
            ...baseVarsStyle,
            borderLeftColor: resolved.primaryVar,
            backgroundColor: active ? resolved.surfaceVar : undefined,
            borderTopColor: active ? resolved.borderVar : undefined,
            borderRightColor: active ? resolved.borderVar : undefined,
            borderBottomColor: active ? resolved.borderVar : undefined,
            ...style,
        };

        return (
            <div
                data-faction={resolved.key}
                data-skin-id={skinId}
                data-co-force-id={coForceId}
                data-active={active ? "true" : "false"}
                style={rowStyle}
                className={cn(
                    "flex items-center justify-between gap-3 rounded-panel border border-border-subtle border-l-4 px-3 py-2",
                    !active && "bg-surface-1",
                    "transition-[background-color,border-color] duration-[var(--tw-duration-fast)]",
                    className,
                )}
                {...rest}
            >
                <div className="flex min-w-0 items-center gap-2.5">
                    <span
                        aria-hidden="true"
                        className="inline-block size-2.5 shrink-0 rounded-full ring-1 ring-border-strong/40"
                        style={{ backgroundColor: resolved.primaryVar }}
                    />
                    <div className="min-w-0">
                        {label != null && (
                            <div className="truncate text-sm font-medium text-text-primary">{label}</div>
                        )}
                        {children}
                    </div>
                </div>
                {meta != null && (
                    <div className="shrink-0 text-[13px] text-text-secondary tw-tabular">{meta}</div>
                )}
            </div>
        );
    }

    const badgeStyle: CSSProperties = {
        ...baseVarsStyle,
        ...(active ? {
            backgroundColor: resolved.surfaceVar,
            borderColor: resolved.borderVar,
        } : null),
        ...style,
    };

    return (
        <div
            data-faction={resolved.key}
            data-skin-id={skinId}
            data-co-force-id={coForceId}
            data-active={active ? "true" : "false"}
            style={badgeStyle}
            className={cn(
                "inline-flex items-center gap-1.5 rounded-control border px-2 py-0.5 text-xs leading-snug",
                "transition-[background-color,border-color,color] duration-[var(--tw-duration-fast)]",
                active
                    ? "font-semibold text-text-primary"
                    : "border-border-default bg-surface-2 font-medium text-text-secondary",
                className,
            )}
            {...rest}
        >
            <span
                aria-hidden="true"
                className="inline-block size-2 shrink-0 rounded-full ring-1 ring-border-strong/50"
                style={{ backgroundColor: resolved.primaryVar }}
            />
            {label != null && <span>{label}</span>}
            {children}
        </div>
    );
}
