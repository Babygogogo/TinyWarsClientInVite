let _cachedResult: boolean | null = null;

/**
 * Lightweight browser-native WebGL probe that avoids importing Stages_EgretHost
 * from internalBoard.ts so the login screen stays at 0 KB board chunk.
 */
export function checkWebGlSupport(): boolean {
    if (_cachedResult !== null) {
        return _cachedResult;
    }

    if ((typeof document === "undefined") || (typeof window === "undefined")) {
        return true;
    }

    if (typeof window.WebGLRenderingContext === "undefined") {
        // Non-WebGL test environments (e.g. happy-dom) should not show false warnings.
        return true;
    }

    try {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("webgl2")
            ?? canvas.getContext("webgl")
            ?? canvas.getContext("experimental-webgl");
        _cachedResult = ctx != null;
    } catch {
        _cachedResult = false;
    }

    return _cachedResult;
}

export function resetWebGlSupportCacheForTest(): void {
    _cachedResult = null;
}
