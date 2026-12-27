import {
    Helpers_AppEnv,
    Helpers_Misc,
} from "./internal.ts";

const LogLevel = {
    All   : 0,
    Trace : 1,
    Debug : 2,
    Log   : 3,
    Info  : 4,
    Warn  : 5,
    Error : 6,
    Off   : 0xFFFFFFFF,
} as const;

const CONSOLE           = typeof window === "undefined" ? globalThis.console : window.console;
const LOG_LEVEL: number = (typeof window === "undefined") || Helpers_AppEnv.isDevelopClient() ? LogLevel.All : LogLevel.Off;
const IS_ASSERT_ENABLED = true;

export function trace(...rest: unknown[]): void {
    if (LOG_LEVEL <= LogLevel.Trace) {
        if (Helpers_Misc.checkIsMobile()) {
            CONSOLE.trace(rest.join(" "));
        } else {
            CONSOLE.trace(...rest);
        }
    }
}

export function debug(...rest: unknown[]): void {
    if (LOG_LEVEL <= LogLevel.Debug) {
        if (Helpers_Misc.checkIsMobile()) {
            CONSOLE.debug(rest.join(" "));
        } else {
            CONSOLE.debug(...rest);
        }
    }
}

export function log(...rest: unknown[]): void {
    if (LOG_LEVEL <= LogLevel.Log) {
        if (Helpers_Misc.checkIsMobile()) {
            CONSOLE.log(rest.join(" "));
        } else {
            CONSOLE.log(...rest);
        }
    }
}

export function info(...rest: unknown[]): void {
    if (LOG_LEVEL <= LogLevel.Info) {
        if (Helpers_Misc.checkIsMobile()) {
            CONSOLE.info(rest.join(" "));
        } else {
            CONSOLE.info(...rest);
        }
    }
}

export function warn(...rest: unknown[]): void {
    if (LOG_LEVEL <= LogLevel.Warn) {
        if (Helpers_Misc.checkIsMobile()) {
            CONSOLE.warn(rest.join(" "));
        } else {
            CONSOLE.warn(...rest);
        }
    }
}

export function error(...rest: unknown[]): void {
    if (LOG_LEVEL <= LogLevel.Error) {
        if (Helpers_Misc.checkIsMobile()) {
            CONSOLE.error(rest.join(" "));
        } else {
            CONSOLE.error(...rest);
        }
    }
}

export function isLogEnabled(): boolean {
    return LOG_LEVEL <= LogLevel.Log;
}

export function isDebugEnabled(): boolean {
    return LOG_LEVEL <= LogLevel.Debug;
}

export function dump(obj: unknown): void {
    if (isLogEnabled()) {
        log(JSON.stringify(obj));
    }
}

export function assert(cond: boolean, ...rest: unknown[]): void {
    if (IS_ASSERT_ENABLED) {
        if (Helpers_Misc.checkIsMobile()) {
            CONSOLE.assert(cond, rest.join(" "));
        } else {
            CONSOLE.assert(cond, ...rest);
        }
    }
}
