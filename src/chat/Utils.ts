import {
    Chat_Constants,
} from "../internal.ts";

export type ChatMessageValidationResult =
    | { readonly ok: true; readonly normalized: string }
    | { readonly ok: false; readonly normalized: string; readonly reason: "empty" | "tooLong" };

export function normalizeMessageContent(raw: string): string {
    return raw.trim().replace(/\r?\n/g, " ");
}

export function validateMessageContent(raw: string): ChatMessageValidationResult {
    const normalized = normalizeMessageContent(raw);
    if (normalized.length === 0) {
        return {
            ok         : false,
            normalized : normalized,
            reason     : "empty",
        };
    }
    if (normalized.length > Chat_Constants.Common.MaxMessageLength) {
        return {
            ok         : false,
            normalized : normalized,
            reason     : "tooLong",
        };
    }
    return {
        ok         : true,
        normalized : normalized,
    };
}

export function checkIsValidMessageContent(raw: string): boolean {
    return validateMessageContent(raw).ok;
}
