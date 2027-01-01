import { useEffect, type CSSProperties } from "react";
import { VisualAssets_SpriteManifest } from "../../internal.ts";
import { useExternalStoreSelector } from "../hooks/useExternalStoreSelector.ts";
import { cn } from "../utils/cn.ts";

export interface SpriteIconProps {
    readonly spriteKey: string;
    readonly width?: number;
    readonly height?: number;
    readonly scale?: number;
    readonly fit?: "contain" | "cover" | "stretch";
    readonly pixelated?: boolean;
    readonly alt?: string;
    readonly className?: string;
    readonly style?: CSSProperties;
}

const _manifestStoreAdapter = {
    getSnapshot: () => VisualAssets_SpriteManifest.getSnapshot(),
    subscribe: (listener: VisualAssets_SpriteManifest.SpriteManifestListener) => VisualAssets_SpriteManifest.subscribe(listener),
};

export function SpriteIcon(props: SpriteIconProps) {
    const {
        spriteKey,
        width,
        height,
        scale,
        fit = "contain",
        pixelated,
        alt = "",
        className,
        style,
    } = props;

    useExternalStoreSelector(_manifestStoreAdapter, snapshot => snapshot.revision);

    const sprite = spriteKey.length > 0 ? VisualAssets_SpriteManifest.getLoadedSprite(spriteKey) : null;
    const isPixelated = pixelated ?? VisualAssets_SpriteManifest.isStandardBoardSpriteKey(spriteKey);

    useEffect(() => {
        if ((spriteKey.length === 0) || (sprite != null)) {
            return;
        }
        void VisualAssets_SpriteManifest.resolveSpriteAsync(spriteKey);
    }, [spriteKey, sprite]);

    if (sprite == null) {
        const placeholderStyle: CSSProperties = {
            width: width !== undefined ? `${width}px` : undefined,
            height: height !== undefined ? `${height}px` : undefined,
            ...style,
        };
        return (
            <span
                role={alt.length > 0 ? "img" : undefined}
                aria-label={alt.length > 0 ? alt : undefined}
                aria-hidden={alt.length === 0 ? true : undefined}
                data-sprite-key={spriteKey}
                data-sprite-state="loading"
                style={placeholderStyle}
                className={cn(
                    "inline-block shrink-0 rounded-control bg-surface-2 border border-border-subtle/60",
                    className,
                )}
            />
        );
    }

    if (sprite.kind === "standaloneImage") {
        return (
            <img
                src={sprite.imageUrl}
                alt={alt}
                draggable={false}
                data-sprite-key={spriteKey}
                data-sprite-state="loaded"
                data-sprite-kind="standaloneImage"
                style={{
                    width: width !== undefined ? `${width}px` : undefined,
                    height: height !== undefined ? `${height}px` : undefined,
                    objectFit: fit === "stretch" ? "fill" : fit,
                    imageRendering: isPixelated ? "pixelated" : "auto",
                    ...style,
                }}
                className={cn("inline-block shrink-0 select-none", isPixelated && "tw-pixelated", className)}
            />
        );
    }

    const layout = VisualAssets_SpriteManifest.computeSpriteFrameCssLayout(sprite, {
        scale,
        targetWidth: width,
        targetHeight: height,
        fit,
        pixelated: isPixelated,
    });

    const outerStyle: CSSProperties = {
        position: "relative",
        display: "inline-block",
        width: `${layout.outerWidth}px`,
        height: `${layout.outerHeight}px`,
        overflow: "hidden",
        flexShrink: 0,
        ...style,
    };

    const innerStyle: CSSProperties = {
        position: "absolute",
        left: `${layout.innerLeft}px`,
        top: `${layout.innerTop}px`,
        width: `${layout.innerWidth}px`,
        height: `${layout.innerHeight}px`,
        backgroundImage: layout.backgroundImage,
        backgroundPosition: `${layout.backgroundPositionX}px ${layout.backgroundPositionY}px`,
        backgroundRepeat: "no-repeat",
        backgroundSize: (layout.backgroundSizeWidth != null) && (layout.backgroundSizeHeight != null)
            ? `${layout.backgroundSizeWidth}px ${layout.backgroundSizeHeight}px`
            : "auto",
        imageRendering: layout.imageRendering,
    };

    return (
        <span
            role={alt.length > 0 ? "img" : undefined}
            aria-label={alt.length > 0 ? alt : undefined}
            aria-hidden={alt.length === 0 ? true : undefined}
            data-sprite-key={spriteKey}
            data-sprite-state="loaded"
            data-sprite-kind="sheetFrame"
            data-pixelated={layout.imageRendering === "pixelated" ? "true" : "false"}
            style={outerStyle}
            className={cn("select-none", className)}
        >
            <span style={innerStyle} className={cn(isPixelated && "tw-pixelated")} />
        </span>
    );
}
