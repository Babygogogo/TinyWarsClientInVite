import {
    ForceSkins_Constants,
    Graphics_Constants,
} from "../internal.ts";

export type HexColor = `#${string}`;

export interface ForceSkinColorToken {
    readonly skinId        : number;
    readonly key           : string;
    readonly primary       : HexColor;
    readonly primaryHover  : HexColor;
    readonly surface       : HexColor;
    readonly surfaceStrong : HexColor;
    readonly border        : HexColor;
    readonly badge         : HexColor;
    readonly accent        : HexColor;
    readonly textOnPrimary : HexColor;
    readonly textOnSurface : HexColor;
}

export interface CoForceColorToken {
    readonly forceId       : number;
    readonly key           : string;
    readonly primary       : HexColor;
    readonly surface       : HexColor;
    readonly border        : HexColor;
    readonly textOnPrimary : HexColor;
}

export type OnlineStateId = "online" | "away" | "offline";

export interface OnlineStateColorToken {
    readonly stateId : OnlineStateId;
    readonly color   : HexColor;
    readonly label   : string;
}

export type ForceSkinCssVarName =
    | "--tw-skin-primary"
    | "--tw-skin-primary-hover"
    | "--tw-skin-surface"
    | "--tw-skin-surface-strong"
    | "--tw-skin-border"
    | "--tw-skin-badge"
    | "--tw-skin-accent"
    | "--tw-skin-text-on-primary"
    | "--tw-skin-text-on-surface";

export type CoForceCssVarName =
    | "--tw-co-force-primary"
    | "--tw-co-force-surface"
    | "--tw-co-force-border"
    | "--tw-co-force-text-on-primary";

const ONLINE_STATE_AWAY_THRESHOLD_SECONDS = 60;
const HEX_COLOR_6_REGEX                   = /^#([0-9A-Fa-f]{6})$/;
const HEX_COLOR_3_REGEX                   = /^#([0-9A-Fa-f]{3})$/;

function _rgbNumberToHex(rgb: number): HexColor {
    return `#${(rgb & 0xFFFFFF).toString(16).toUpperCase().padStart(6, "0")}`;
}

export function hexToRgbNumber(hex: HexColor): number {
    const match6 = HEX_COLOR_6_REGEX.exec(hex);
    if (match6 != null) {
        return Number.parseInt(match6[1], 16);
    }

    const match3 = HEX_COLOR_3_REGEX.exec(hex);
    if (match3 != null) {
        const [r, g, b] = match3[1];
        return Number.parseInt(`${r}${r}${g}${g}${b}${b}`, 16);
    }

    throw new RangeError(`Invalid hex color: ${hex}`);
}

const _neutralForceSkinToken: ForceSkinColorToken = Object.freeze({
    skinId        : ForceSkins_Constants.SkinId.Neutral,
    key           : "neutral",
    primary       : "#3D4D65",
    primaryHover  : "#344257",
    surface       : "#1B2331",
    surfaceStrong : "#202938",
    border        : "#505F74",
    badge         : "#526582",
    accent        : "#94A3B8",
    textOnPrimary : "#FFFFFF",
    textOnSurface : "#E9ECF0",
});

/**
 * Pixel-sampled from `src/assets/resource/assets/texture/common/uncompressed.webp`.
 * Frame keys match `Helpers_ImageSource` (button background / head frame / eye triangle / selected circle).
 */
export const FORCE_SKIN_COLOR_TOKENS: ReadonlyMap<number, ForceSkinColorToken> = new Map<number, ForceSkinColorToken>([
    [ForceSkins_Constants.SkinId.Neutral, _neutralForceSkinToken],
    [ForceSkins_Constants.SkinId.First, Object.freeze({
        skinId        : ForceSkins_Constants.SkinId.First,
        key           : "red",
        primary       : "#FF5A73",
        primaryHover  : "#FF7187",
        surface       : "#372532",
        surfaceStrong : "#532C3C",
        border        : "#DB7367",
        badge         : "#DB7367",
        accent        : "#FF6E53",
        textOnPrimary : "#0F172A",
        textOnSurface : "#F9EDF1",
    })],
    [2, Object.freeze({
        skinId        : 2,
        key           : "blue",
        primary       : "#0A96BA",
        primaryHover  : "#2CA5C4",
        surface       : "#142D3C",
        surfaceStrong : "#133C4E",
        border        : "#5977D3",
        badge         : "#5977D3",
        accent        : "#34A7DE",
        textOnPrimary : "#0F172A",
        textOnSurface : "#E5F2F7",
    })],
    [3, Object.freeze({
        skinId        : 3,
        key           : "yellow",
        primary       : "#FFCB3C",
        primaryHover  : "#FFD257",
        surface       : "#37342B",
        surfaceStrong : "#534A2D",
        border        : "#D3B54B",
        badge         : "#D3B54B",
        accent        : "#F9D803",
        textOnPrimary : "#0F172A",
        textOnSurface : "#F9F6ED",
    })],
    [4, Object.freeze({
        skinId        : 4,
        key           : "green",
        primary       : "#33BF6B",
        primaryHover  : "#50C880",
        surface       : "#1A3331",
        surfaceStrong : "#1E4639",
        border        : "#3ADA22",
        badge         : "#51CC5F",
        accent        : "#3ADA22",
        textOnPrimary : "#0F172A",
        textOnSurface : "#E8F5F0",
    })],
    [5, Object.freeze({
        skinId        : 5,
        key           : "black",
        primary       : "#666F7F",
        primaryHover  : "#585F6D",
        surface       : "#212834",
        surfaceStrong : "#2B323F",
        border        : "#757D8C",
        badge         : "#282E32",
        accent        : "#94A3B8",
        textOnPrimary : "#FFFFFF",
        textOnSurface : "#ECEFF2",
    })],
    [6, Object.freeze({
        skinId        : 6,
        key           : "purple",
        primary       : "#C770EF",
        primaryHover  : "#CF84F1",
        surface       : "#2F2844",
        surfaceStrong : "#44325C",
        border        : "#8667DB",
        badge         : "#9067DB",
        accent        : "#9D49E1",
        textOnPrimary : "#0F172A",
        textOnSurface : "#F4EFFB",
    })],
    [7, Object.freeze({
        skinId        : 7,
        key           : "cyan",
        primary       : "#49D9E1",
        primaryHover  : "#62DEE5",
        surface       : "#1D3642",
        surfaceStrong : "#234D58",
        border        : "#67D3DB",
        badge         : "#67D8DB",
        accent        : "#49D9E1",
        textOnPrimary : "#0F172A",
        textOnSurface : "#EAF7FA",
    })],
    [8, Object.freeze({
        skinId        : 8,
        key           : "magenta",
        primary       : "#E149BB",
        primaryHover  : "#E562C5",
        surface       : "#32223D",
        surfaceStrong : "#4B284E",
        border        : "#DB67BF",
        badge         : "#DB67C4",
        accent        : "#E149BB",
        textOnPrimary : "#0F172A",
        textOnSurface : "#F6ECF7",
    })],
]);

/**
 * Pixel-sampled from `src/assets/resource/assets/texture/common/uncompressed.webp`.
 * Force 5 uses `uncompressedTriangle0005` (`#1E2327`) so it stays distinct from pure black backgrounds.
 */
export const CO_FORCE_COLOR_TOKENS: ReadonlyMap<number, CoForceColorToken> = new Map<number, CoForceColorToken>([
    [1, Object.freeze({
        forceId       : 1,
        key           : "red",
        primary       : "#FF6E53",
        surface       : "#3B292F",
        border        : "#DB7367",
        textOnPrimary : "#0F172A",
    })],
    [2, Object.freeze({
        forceId       : 2,
        key           : "blue",
        primary       : "#34A7DE",
        surface       : "#1B3245",
        border        : "#5977D3",
        textOnPrimary : "#0F172A",
    })],
    [3, Object.freeze({
        forceId       : 3,
        key           : "yellow",
        primary       : "#FFCB3C",
        surface       : "#3B382B",
        border        : "#D3B54B",
        textOnPrimary : "#0F172A",
    })],
    [4, Object.freeze({
        forceId       : 4,
        key           : "green",
        primary       : "#33BF6B",
        surface       : "#1B3633",
        border        : "#3ADA22",
        textOnPrimary : "#0F172A",
    })],
    [5, Object.freeze({
        forceId       : 5,
        key           : "black",
        primary       : "#1E2327",
        surface       : "#171D28",
        border        : "#4B5563",
        textOnPrimary : "#FFFFFF",
    })],
    [6, Object.freeze({
        forceId       : 6,
        key           : "grey",
        primary       : "#AAAAAA",
        surface       : "#2E333D",
        border        : "#8C95A6",
        textOnPrimary : "#0F172A",
    })],
]);

export const ONLINE_STATE_COLOR_TOKENS: Readonly<Record<OnlineStateId, OnlineStateColorToken>> = Object.freeze({
    online : Object.freeze({
        stateId : "online",
        color   : "#00FF00",
        label   : "Online",
    }),
    away : Object.freeze({
        stateId : "away",
        color   : "#FFFF00",
        label   : "Away",
    }),
    offline : Object.freeze({
        stateId : "offline",
        color   : "#FF0000",
        label   : "Offline",
    }),
});

export const SEMANTIC_COLOR_TOKENS: Readonly<{
    readonly danger  : HexColor;
    readonly light   : HexColor;
    readonly warning : HexColor;
    readonly success : HexColor;
    readonly muted   : HexColor;
}> = Object.freeze({
    danger  : _rgbNumberToHex(Graphics_Constants.ColorValue.Red),
    light   : _rgbNumberToHex(Graphics_Constants.ColorValue.White),
    warning : _rgbNumberToHex(Graphics_Constants.ColorValue.Yellow),
    success : _rgbNumberToHex(Graphics_Constants.ColorValue.Green),
    muted   : _rgbNumberToHex(Graphics_Constants.ColorValue.Dark),
});

const _forceSkinCssVarsById = new Map<number, Readonly<Record<ForceSkinCssVarName, HexColor>>>();
for (const [skinId, token] of FORCE_SKIN_COLOR_TOKENS) {
    _forceSkinCssVarsById.set(skinId, Object.freeze({
        "--tw-skin-primary"         : token.primary,
        "--tw-skin-primary-hover"   : token.primaryHover,
        "--tw-skin-surface"         : token.surface,
        "--tw-skin-surface-strong"  : token.surfaceStrong,
        "--tw-skin-border"          : token.border,
        "--tw-skin-badge"           : token.badge,
        "--tw-skin-accent"          : token.accent,
        "--tw-skin-text-on-primary" : token.textOnPrimary,
        "--tw-skin-text-on-surface" : token.textOnSurface,
    }));
}
const _neutralForceSkinCssVars = _forceSkinCssVarsById.get(ForceSkins_Constants.SkinId.Neutral)!;

const _coForceCssVarsById = new Map<number, Readonly<Record<CoForceCssVarName, HexColor>>>();
for (const [forceId, token] of CO_FORCE_COLOR_TOKENS) {
    _coForceCssVarsById.set(forceId, Object.freeze({
        "--tw-co-force-primary"         : token.primary,
        "--tw-co-force-surface"         : token.surface,
        "--tw-co-force-border"          : token.border,
        "--tw-co-force-text-on-primary" : token.textOnPrimary,
    }));
}

export function getForceSkinColorToken(skinId: number): ForceSkinColorToken {
    return FORCE_SKIN_COLOR_TOKENS.get(skinId) ?? _neutralForceSkinToken;
}

export function getCoForceColorToken(forceId: number): CoForceColorToken | null {
    return CO_FORCE_COLOR_TOKENS.get(forceId) ?? null;
}

export function getOnlineStateId(
    state           : { isOnline?: boolean; lastActivityTimestamp?: number } | null | undefined,
    serverTimestamp : number,
): OnlineStateId {
    if ((state == null) || (!state.isOnline)) {
        return "offline";
    }
    if ((typeof state.lastActivityTimestamp !== "number") || (!Number.isFinite(state.lastActivityTimestamp))) {
        return "away";
    }
    return (serverTimestamp - state.lastActivityTimestamp > ONLINE_STATE_AWAY_THRESHOLD_SECONDS)
        ? "away"
        : "online";
}

export function getOnlineStateColorToken(stateId: OnlineStateId): OnlineStateColorToken {
    return ONLINE_STATE_COLOR_TOKENS[stateId];
}

export function getForceSkinCssVars(skinId: number): Readonly<Record<ForceSkinCssVarName, HexColor>> {
    return _forceSkinCssVarsById.get(skinId) ?? _neutralForceSkinCssVars;
}

export function getCoForceCssVars(forceId: number): Readonly<Record<CoForceCssVarName, HexColor>> | null {
    return _coForceCssVarsById.get(forceId) ?? null;
}
