import type { AppSessions_WarHudStore } from "../../../internal.ts";
import { cn } from "../../utils/cn.ts";

export interface WarHudAttrIconProps {
    readonly className?: string;
}

export function HpAttrIcon({ className }: WarHudAttrIconProps) {
    return (
        <svg
            viewBox="0 0 16 16"
            fill="currentColor"
            aria-hidden="true"
            data-war-attr-icon="hp"
            className={cn("size-3 shrink-0", className)}
        >
            <path d="M8 14.25 C8 14.25 1.75 10.1 1.75 5.65 C1.75 3.45 3.45 1.9 5.45 1.9 C6.65 1.9 7.55 2.5 8 3.35 C8.45 2.5 9.35 1.9 10.55 1.9 C12.55 1.9 14.25 3.45 14.25 5.65 C14.25 10.1 8 14.25 8 14.25 Z" />
        </svg>
    );
}

export function FuelAttrIcon({ className }: WarHudAttrIconProps) {
    return (
        <svg
            viewBox="0 0 16 16"
            fill="currentColor"
            fillRule="evenodd"
            clipRule="evenodd"
            aria-hidden="true"
            data-war-attr-icon="fuel"
            className={cn("size-3 shrink-0", className)}
        >
            <path d="M3 1 H6 V2.5 H8.5 C9.4 2.5 10.2 2.9 10.9 3.6 L12.9 5.6 C13.6 6.3 14 7.1 14 8 V13.5 C14 14.33 13.33 15 12.5 15 H3.5 C2.67 15 2 14.33 2 13.5 V4 C2 3.17 2.45 2.5 3 2.5 Z M8 6.8 C8 6.8 10.1 9.25 10.1 10.75 C10.1 11.91 9.16 12.85 8 12.85 C6.84 12.85 5.9 11.91 5.9 10.75 C5.9 9.25 8 6.8 8 6.8 Z" />
        </svg>
    );
}

export function AmmoAttrIcon({ className }: WarHudAttrIconProps) {
    return (
        <svg
            viewBox="0 0 16 16"
            fill="currentColor"
            aria-hidden="true"
            data-war-attr-icon="ammo"
            className={cn("size-3 shrink-0", className)}
        >
            <path d="M3 1.25 C4 2.2 4.5 3.6 4.5 5.2 V13 H1.5 V5.2 C1.5 3.6 2 2.2 3 1.25 Z M1.5 13.6 H4.5 V14.75 H1.5 Z" />
            <path d="M8 1.25 C9 2.2 9.5 3.6 9.5 5.2 V13 H6.5 V5.2 C6.5 3.6 7 2.2 8 1.25 Z M6.5 13.6 H9.5 V14.75 H6.5 Z" />
            <path d="M13 1.25 C14 2.2 14.5 3.6 14.5 5.2 V13 H11.5 V5.2 C11.5 3.6 12 2.2 13 1.25 Z M11.5 13.6 H14.5 V14.75 H11.5 Z" />
        </svg>
    );
}

export function DefenseAttrIcon({ className }: WarHudAttrIconProps) {
    return (
        <svg
            viewBox="0 0 16 16"
            fill="currentColor"
            aria-hidden="true"
            data-war-attr-icon="defense"
            className={cn("size-3 shrink-0", className)}
        >
            <path d="M8 1.2 L10.05 5.35 L14.65 6.02 L11.32 9.26 L12.1 13.84 L8 11.68 L3.9 13.84 L4.68 9.26 L1.35 6.02 L5.95 5.35 Z" />
        </svg>
    );
}

export function CaptureAttrIcon({ className }: WarHudAttrIconProps) {
    return (
        <svg
            viewBox="0 0 16 16"
            fill="currentColor"
            fillRule="evenodd"
            clipRule="evenodd"
            aria-hidden="true"
            data-war-attr-icon="capture"
            className={cn("size-3 shrink-0", className)}
        >
            <path d="M2.5 1.5 H13.5 V14.5 H2.5 Z M4.5 3.25 V5.25 H7 V3.25 Z M9 3.25 V5.25 H11.5 V3.25 Z M4.5 6.75 V8.75 H7 V6.75 Z M9 6.75 V8.75 H11.5 V6.75 Z M4.5 10.25 V12.25 H7 V10.25 Z M9 10.25 V12.25 H11.5 V10.25 Z" />
        </svg>
    );
}

export function MaterialAttrIcon({ className }: WarHudAttrIconProps) {
    return (
        <svg
            viewBox="0 0 16 16"
            fill="currentColor"
            fillRule="evenodd"
            clipRule="evenodd"
            aria-hidden="true"
            data-war-attr-icon="material"
            className={cn("size-3 shrink-0", className)}
        >
            <path d="M2 6 C2 3.1 4.6 1.5 8 1.5 C11.4 1.5 14 3.1 14 6 H14.75 V7.75 H1.25 V6 Z M7.25 1.7 V4.2 H8.75 V1.7 Z" />
            <path d="M5.5 8.5 H10.5 V10 H5.5 Z M6.1 10 H9.9 V11 H6.1 Z M5.5 11 H10.5 V12.5 H5.5 Z M6.1 12.5 H9.9 V13.5 H6.1 Z M5.5 13.5 H10.5 V14.75 H5.5 Z" />
        </svg>
    );
}

export interface TileStateAttrIconProps {
    readonly stateKind: AppSessions_WarHudStore.WarHudCursorTileBrief["stateKind"];
    readonly className?: string;
}

export function TileStateAttrIcon({ stateKind, className }: TileStateAttrIconProps) {
    if (stateKind === "hp") {
        return <HpAttrIcon className={cn("text-status-error", className)} />;
    }
    return <CaptureAttrIcon className={cn("text-text-secondary", className)} />;
}

export interface UnitSecondaryAttrIconProps {
    readonly kind: AppSessions_WarHudStore.WarHudCursorUnitBrief["secondaryKind"];
    readonly className?: string;
}

export function UnitSecondaryAttrIcon({ kind, className }: UnitSecondaryAttrIconProps) {
    if ((kind === "buildMaterial") || (kind === "produceMaterial")) {
        return <MaterialAttrIcon className={cn("text-text-secondary", className)} />;
    }
    return <AmmoAttrIcon className={cn("text-accent-gold", className)} />;
}
