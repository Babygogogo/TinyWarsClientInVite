import { Logger } from "../internal.ts";

const _modules = import.meta.glob<{ default: string }>(
    [
        "../assets/**/*.*",
        "!../assets/resource/config/*.bin",
        "!../assets/resource/AllSkins.json",
    ],
    {
        query : "?url",
        eager : true,
    },
);

export function getAssetUrl(virtualPath: string): string {
    const normalizedPath    = virtualPath.replace(/^\/+/, "");
    const mod               = _modules[`../assets/${normalizedPath}`];
    return mod?.default || "";
}

export async function fetchBinary(virtualPath: string): Promise<ArrayBuffer | null> {
    const url = getAssetUrl(virtualPath);
    if (!url) {
        Logger.warn(`AssetLoader.fetchBinary() missing asset URL for: ${virtualPath}`);
        return null;
    }

    try {
        const response = await globalThis.fetch(url);
        if (!response.ok) {
            Logger.error(`AssetLoader.fetchBinary() failed to fetch ${virtualPath}: HTTP ${response.status}`);
            return null;
        }

        return await response.arrayBuffer();
    } catch (e) {
        Logger.error(`AssetLoader.fetchBinary() error fetching ${virtualPath}:`, e);
        return null;
    }
}
