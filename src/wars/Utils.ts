import {
    SinglePlayerWars_Constants,
    Wars_Constants,
} from "../internal.ts";

const NUMERIC_WAR_PASSWORD_REGEX = /^\d{1,4}$/;

export function normalizeWarName(raw: string): string {
    return raw.trim();
}

export function checkIsValidWarName(raw: string): boolean {
    return (raw === raw.trim())
        && (raw.length > 0)
        && (raw.length <= Wars_Constants.Misc.MaxNameLength);
}

export function normalizeWarPassword(raw: string): string {
    return raw.trim();
}

export function checkIsValidWarPassword(raw: string): boolean {
    return (raw === raw.trim())
        && (raw.length > 0)
        && (raw.length <= Wars_Constants.Misc.MaxPasswordLength);
}

export function checkIsNumericWarPassword(raw: string): boolean {
    return NUMERIC_WAR_PASSWORD_REGEX.test(raw);
}

export function normalizeWarComment(raw: string): string {
    return raw.trim();
}

export function checkIsValidWarComment(raw: string): boolean {
    return (raw === raw.trim())
        && (raw.length > 0)
        && (raw.length <= Wars_Constants.Misc.MaxCommentLength);
}

export function normalizeSpmSaveSlotComment(raw: string): string {
    return raw.trim();
}

export function checkIsValidSpmSaveSlotComment(raw: string): boolean {
    return raw.length <= SinglePlayerWars_Constants.Common.MaxSaveSlotCommentLength;
}
