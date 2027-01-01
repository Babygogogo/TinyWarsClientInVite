import { useEffect, type ReactNode } from "react";
import { VisualAssets_SpriteManifest } from "../../internal.ts";
import { useExternalStoreSelector } from "../hooks/useExternalStoreSelector.ts";
import { cn } from "../utils/cn.ts";

export type TacticalBackdropVariant = "login" | "lobby" | "lobbyMenu";

export interface TacticalBackdropProps {
    readonly variant?: TacticalBackdropVariant;
    readonly children: ReactNode;
    readonly className?: string;
    readonly contentClassName?: string;
}

const BACKDROP_SPRITE_KEY = "bg_002";

const _manifestStoreAdapter = {
    getSnapshot: () => VisualAssets_SpriteManifest.getSnapshot(),
    subscribe: (listener: VisualAssets_SpriteManifest.SpriteManifestListener) => (
        VisualAssets_SpriteManifest.subscribe(listener)
    ),
};

export function TacticalBackdrop({
    variant = "lobby",
    children,
    className,
    contentClassName,
}: TacticalBackdropProps) {
    useExternalStoreSelector(_manifestStoreAdapter, snapshot => snapshot.revision);

    const sprite = VisualAssets_SpriteManifest.getLoadedSprite(BACKDROP_SPRITE_KEY);

    useEffect(() => {
        if (sprite != null) {
            return;
        }
        void VisualAssets_SpriteManifest.resolveSpriteAsync(BACKDROP_SPRITE_KEY);
    }, [sprite]);

    const imageUrl = sprite?.imageUrl ?? null;
    const isDense = variant === "lobbyMenu";

    return (
        <div
            data-tw-backdrop={variant}
            className={cn(
                "relative flex h-full w-full flex-col overflow-hidden bg-surface-0",
                className,
            )}
        >
            <div
                aria-hidden="true"
                className="pointer-events-none fixed inset-0 z-0 select-none overflow-hidden"
            >
                {imageUrl != null && (
                    <img
                        src={imageUrl}
                        alt=""
                        draggable={false}
                        className={cn(
                            "h-full w-full object-cover object-center",
                            isDense ? "opacity-35" : "opacity-55",
                        )}
                    />
                )}
                <div
                    className={cn(
                        "absolute inset-0",
                        isDense ? "tw-backdrop-vignette-dense" : "tw-backdrop-vignette",
                    )}
                />
            </div>
            <div className={cn("relative z-10 flex min-h-0 w-full flex-1 flex-col overflow-hidden", contentClassName)}>
                {children}
            </div>
        </div>
    );
}
