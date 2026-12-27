import type { GameVersions_Constants } from "../internal.ts";

export interface ApkInjectBridge {
    readonly getScreenOrientation : () => number;
    readonly setScreenOrientation : (orientation: number) => void;
}

export interface AppEnvOverrides {
    readonly clientVersion? : string;
    readonly gameVersion?   : GameVersions_Constants.TypeName;
    readonly apkBridge?     : ApkInjectBridge | null;
}

let _overrides: AppEnvOverrides | null = null;

export function getClientVersion(): string {
    if (_overrides?.clientVersion !== undefined) {
        return _overrides.clientVersion;
    }
    if ((typeof window !== "undefined") && (typeof window.CLIENT_VERSION === "string")) {
        return window.CLIENT_VERSION;
    }
    return "";
}

export function isDevelopClient(): boolean {
    return getClientVersion() === "DEVELOP";
}

export function getGameVersion(): GameVersions_Constants.TypeName {
    if (_overrides?.gameVersion !== undefined) {
        return _overrides.gameVersion;
    }
    if ((typeof window !== "undefined") && (window.GAME_VERSION != null)) {
        return window.GAME_VERSION;
    }
    return "" as GameVersions_Constants.TypeName;
}

export function getApkBridge(): ApkInjectBridge | null {
    if ((_overrides != null) && (_overrides.apkBridge !== undefined)) {
        return _overrides.apkBridge;
    }
    if (typeof window !== "undefined") {
        return window.TW_APK_INJECT ?? null;
    }
    return null;
}

export function setEnvForTest(overrides: AppEnvOverrides | null): void {
    _overrides = overrides ? { ...overrides } : null;
}

export function resetForTest(): void {
    _overrides = null;
}
