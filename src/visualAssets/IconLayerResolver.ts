import {
    VisualAssets_SpriteManifest,
} from "../internal.ts";

export interface SpriteLayerRef {
    readonly spriteKey : string;
}

export interface ResolvedSpriteLayer<T extends SpriteLayerRef = SpriteLayerRef> {
    readonly layer  : T;
    readonly sprite : VisualAssets_SpriteManifest.SpriteDescriptor | null;
}

export function getLoadedSpriteLayers<T extends SpriteLayerRef>(
    layers : readonly T[],
): ResolvedSpriteLayer<T>[] {
    return layers.map(layer => ({
        layer  : layer,
        sprite : VisualAssets_SpriteManifest.getLoadedSprite(layer.spriteKey),
    }));
}

export async function resolveSpriteLayersAsync<T extends SpriteLayerRef>(
    layers : readonly T[],
): Promise<ResolvedSpriteLayer<T>[]> {
    if (layers.length <= 0) {
        return [];
    }

    await VisualAssets_SpriteManifest.preloadSpriteKeys(layers.map(layer => layer.spriteKey));
    return getLoadedSpriteLayers(layers);
}
