import {
    type AuxiliaryTypes_AuxiliaryTypes,
    Logger,
} from "../internal.ts";

export function checkIsCharInRange(char: string, minChar: string, maxChar: string): boolean {
    return (char >= minChar) && (char <= maxChar);
}

export function format(...args: (AuxiliaryTypes_AuxiliaryTypes.Undefinable<number | string>)[]): string {
    const firstArg = args[0];
    if (firstArg == null) {
        return "";
    }

    let i = 1;
    let f = String(firstArg);
    const o: string[] = [];

    while (f) {
        const literalMatch = /^[^\x25]+/.exec(f);
        if (literalMatch) {
            o.push(literalMatch[0]);
            f = f.substring(literalMatch[0].length);
            continue;
        }

        const percentMatch = /^\x25{2}/.exec(f);
        if (percentMatch) {
            o.push("%");
            f = f.substring(percentMatch[0].length);
            continue;
        }

        const placeholderMatch = /^\x25(?:(\d+)\$)?(\+)?(0|'[^$])?(-)?(\d+)?(?:\.(\d+))?([b-fiosuxX])/.exec(f);
        if (placeholderMatch) {
            const token = placeholderMatch[0];
            const argIndex = placeholderMatch[1] ? Number(placeholderMatch[1]) : i++;
            const rawArg = args[argIndex];
            if (rawArg == null) {
                Logger.warn(`Helpers_Text.format(): too few arguments for placeholder "${token}" (index ${argIndex}).`);
                o.push(token);
                f = f.substring(token.length);
                continue;
            }

            const specifier = placeholderMatch[7];
            const precision = placeholderMatch[6] ? Number(placeholderMatch[6]) : undefined;
            const width = placeholderMatch[5] ? Number(placeholderMatch[5]) : undefined;
            let formatted: string;

            if (specifier === "s") {
                const str = String(rawArg);
                formatted = precision != null ? str.substring(0, precision) : str;
            } else {
                const num = Number(rawArg);
                if (Number.isNaN(num)) {
                    Logger.warn(`Helpers_Text.format(): expecting number for placeholder "${token}" but found ${typeof rawArg}.`);
                    o.push(token);
                    f = f.substring(token.length);
                    continue;
                }
                if (((specifier === "e") || (specifier === "f")) && (precision != null) && ((precision < 0) || (precision > 100))) {
                    Logger.warn(`Helpers_Text.format(): precision out of range (${precision}) for placeholder "${token}".`);
                    o.push(token);
                    f = f.substring(token.length);
                    continue;
                }
                switch (specifier) {
                    case "b" :
                        formatted = num.toString(2);
                        break;
                    case "c" :
                        formatted = String.fromCharCode(num);
                        break;
                    case "i" :
                    case "d" :
                        formatted = String(parseInt(String(num)));
                        break;
                    case "e" :
                        formatted = precision != null ? num.toExponential(precision) : num.toExponential();
                        break;
                    case "f" :
                        formatted = precision != null ? parseFloat(String(num)).toFixed(precision) : String(parseFloat(String(num)));
                        break;
                    case "o" :
                        formatted = num.toString(8);
                        break;
                    case "u" :
                        formatted = String(Math.abs(num));
                        break;
                    case "x" :
                        formatted = num.toString(16);
                        break;
                    case "X" :
                        formatted = num.toString(16).toUpperCase();
                        break;
                    default :
                        Logger.warn(`Helpers_Text.format(): unsupported specifier "${specifier}" in placeholder "${token}".`);
                        o.push(token);
                        f = f.substring(token.length);
                        continue;
                }
            }

            if (/[def]/.test(specifier) && placeholderMatch[2] && (Number(formatted) >= 0)) {
                formatted = `+${formatted}`;
            }

            const padChar = placeholderMatch[3]
                ? (placeholderMatch[3] === "0" ? "0" : placeholderMatch[3].charAt(1))
                : " ";
            const padding = width != null ? repeat(padChar, width - formatted.length) : "";
            o.push(placeholderMatch[4] ? formatted + padding : padding + formatted);
            f = f.substring(token.length);
            continue;
        }

        Logger.warn(`Helpers_Text.format(): invalid format sequence near "${f}".`);
        o.push(f.charAt(0));
        f = f.substring(1);
    }

    return o.join("");
}

/** 获取一个整数的位数。不计负数的符号；0-9计为1；10-99计为2；以此类推 */
export function getDigitsCount(num: number): number {
    num = Math.abs(num);
    let count = 1;
    while (num >= 10) {
        ++count;
        num = Math.floor(num / 10);
    }

    return count;
}

export function getNumText(num: number, targetLength = 2): string {
    return repeat("0", targetLength - getDigitsCount(num)) + num;
}
export function getSignedNumText(num: number): string {
    return num >= 0 ? `+${num}` : `${num}`;
}

export function getSuffixForRankIndex(rank: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>): string | null {
    if (rank == null) {
        return null;
    } else {
        if (Math.floor(rank / 10) % 10 === 1) {
            return `th`;
        } else {
            const num = rank % 10;
            if (num === 1) {
                return `st`;
            } else if (num === 2) {
                return `nd`;
            } else if (num === 3) {
                return `rd`;
            } else {
                return `th`;
            }
        }
    }
}

export function getTextColor(value: number, defaultValue: number, isLessBetter = false): number {
    if (value > defaultValue) {
        return isLessBetter ? 0xFF0000 : 0x00FF00;
    } else if (value < defaultValue) {
        return isLessBetter ? 0x00FF00 : 0xFF0000;
    } else {
        return 0xFFFFFF;
    }
}

export function getTruncatedText(text: string, limit: number): string {
    text = text.trim().replace(/\n/g, ` `);
    if (text.length <= limit) {
        return text;
    } else {
        return `${text.substring(0, limit)}...`;
    }
}

export function repeat(str: string, times: number): string {
    return (new Array(Math.max(times, 0) + 1)).join(str);
}
