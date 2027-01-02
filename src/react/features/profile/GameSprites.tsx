import type { CSSProperties } from "react";
import {
    ForceSkins_Constants,
    ForceSkins_Utils,
    GameVersions_Utils,
    Graphics_Constants,
    Helpers_ImageSource,
    Lang_TextType,
    Players_Constants,
    Tiles_Constants_Common,
    Tiles_TileViewData,
    Units_Constants,
    Units_UnitViewData,
    Users_Model,
    VisualAssets_ColorTokens,
    VisualAssets_TileIconLayers,
    VisualAssets_UnitIconLayers,
    type BaseWar_Model_War,
    type GameConfigs_GameConfig,
    type Tiles_Tile,
    type Units_Unit,
} from "../../../internal.ts";
import { SpriteIcon } from "../../primitives/SpriteIcon.tsx";
import { cn } from "../../utils/cn.ts";

function _resolveSafeTextureContext(): {
    readonly resolutionId: Graphics_Constants.TextureResolutionId;
    readonly version: Graphics_Constants.TextureVersionId;
} {
    let resolutionId: Graphics_Constants.TextureResolutionId;
    let version: Graphics_Constants.TextureVersionId;
    try {
        resolutionId = GameVersions_Utils.getCurrentGameEssentialConfig().textureResolutionTypeId;
    } catch {
        resolutionId = Graphics_Constants.TextureResolutionId.Dor;
    }
    try {
        version = Users_Model.getSelfSettingsTextureVersion();
    } catch {
        version = resolutionId === Graphics_Constants.TextureResolutionId.Trilogy
            ? Graphics_Constants.TextureVersionId.V1
            : Graphics_Constants.TextureVersionId.V0;
    }
    return { resolutionId, version };
}

// Unit textures are 1.5x the standard cell size in both res01 (36 vs 24) and res02 (72 vs 48),
// with the standard cell centered horizontally (-0.25 * size left offset) and aligned to the bottom.
const UNIT_TEXTURE_TO_STANDARD_RATIO = 1.5;
const UNIT_TEXTURE_LEFT_OFFSET_RATIO = -0.25;

export interface UnitSpriteProps {
    readonly unitTypeId: number;
    readonly playerIndex?: number;
    readonly skinId?: number;
    readonly size?: number;
    readonly alt?: string;
    readonly className?: string;
}

export function UnitSprite({
    unitTypeId,
    playerIndex = Players_Constants.PlayerIndex.First,
    skinId,
    size = 32,
    alt = "",
    className,
}: UnitSpriteProps) {
    const { resolutionId, version } = _resolveSafeTextureContext();
    const resolvedSkinId = skinId ?? ForceSkins_Utils.getDefaultSkinId(playerIndex);
    const spriteKey = VisualAssets_UnitIconLayers.resolveUnitBaseSpriteKey(
        {
            unitTypeId,
            skinId: resolvedSkinId,
            isDark: false,
            animationTypeId: Units_Constants.AnimationTypeId.Stand,
        },
        {
            resolutionId,
            version,
            unitAnimationTick: 0,
        },
    );

    const textureSize = size * UNIT_TEXTURE_TO_STANDARD_RATIO;
    const offsetLeft = size * UNIT_TEXTURE_LEFT_OFFSET_RATIO;

    return (
        <span
            role={alt.length > 0 ? "img" : undefined}
            aria-label={alt.length > 0 ? alt : undefined}
            aria-hidden={alt.length === 0 ? true : undefined}
            data-unit-sprite-type={unitTypeId}
            data-unit-sprite-size={size}
            style={{ width: `${size}px`, height: `${size}px` }}
            className={cn("relative inline-block shrink-0 overflow-visible select-none", className)}
        >
            <SpriteIcon
                spriteKey={spriteKey}
                width={textureSize}
                height={textureSize}
                pixelated
                style={{
                    position: "absolute",
                    left: `${offsetLeft}px`,
                    bottom: 0,
                }}
                className="pointer-events-none border-0 bg-transparent"
            />
        </span>
    );
}

// Tile base textures are 1x1 standard cells (res01: 24x24; res02: 48x48);
// tile object textures are 1x2 standard cells (res01: 24x48; res02: 48x96), vertically bottom-aligned.
// Use an exact size x size layout box (matching UnitSprite) with overflow-visible so flat tiles align
// with adjacent text while tall objects extend upward without clipping.
const TILE_OBJECT_HEIGHT_RATIO = 2;

export interface TileLayersSpriteProps {
    readonly baseTypeId: number;
    readonly objectTypeId?: number;
    readonly baseShapeId?: number;
    readonly objectShapeId?: number;
    readonly themeTypeId?: Tiles_Constants_Common.ThemeTypeId;
    readonly size?: number;
    readonly skinId?: number;
    readonly alt?: string;
    readonly className?: string;
    readonly dataTileSpriteType?: number;
}

export function TileLayersSprite({
    baseTypeId,
    objectTypeId = -1,
    baseShapeId = 0,
    objectShapeId = 0,
    themeTypeId = Tiles_Constants_Common.ThemeTypeId.Normal,
    size = 32,
    skinId = ForceSkins_Constants.SkinId.Neutral,
    alt = "",
    className,
    dataTileSpriteType,
}: TileLayersSpriteProps) {
    const { resolutionId, version } = _resolveSafeTextureContext();
    const baseKey = VisualAssets_TileIconLayers.resolveTileBaseSpriteKey(
        {
            baseTypeId,
            baseShapeId,
            themeTypeId,
            hasFog: false,
        },
        {
            resolutionId,
            version,
            tileAnimationTick: 0,
        },
    );
    const objectKey = VisualAssets_TileIconLayers.resolveTileObjectSpriteKey(
        {
            objectTypeId,
            objectShapeId,
            themeTypeId,
            skinId,
            hasFog: false,
        },
        {
            resolutionId,
            version,
            tileAnimationTick: 0,
        },
    );

    const objectHeight = Math.round(size * TILE_OBJECT_HEIGHT_RATIO);

    return (
        <span
            role={alt.length > 0 ? "img" : undefined}
            aria-label={alt.length > 0 ? alt : undefined}
            aria-hidden={alt.length === 0 ? true : undefined}
            data-tile-sprite-type={dataTileSpriteType}
            data-tile-sprite-size={size}
            style={{ width: `${size}px`, height: `${size}px` }}
            className={cn("relative inline-block shrink-0 overflow-visible select-none", className)}
        >
            {baseKey != null && (
                <SpriteIcon
                    spriteKey={baseKey}
                    width={size}
                    height={size}
                    pixelated
                    style={{
                        position: "absolute",
                        left: 0,
                        bottom: 0,
                    }}
                    className="pointer-events-none border-0 bg-transparent"
                />
            )}
            {objectKey != null && (
                <SpriteIcon
                    spriteKey={objectKey}
                    width={size}
                    height={objectHeight}
                    pixelated
                    style={{
                        position: "absolute",
                        left: 0,
                        bottom: 0,
                    }}
                    className="pointer-events-none border-0 bg-transparent"
                />
            )}
        </span>
    );
}

export interface TileSpriteProps {
    readonly gameConfig: GameConfigs_GameConfig.GameConfig;
    readonly tileType: number;
    readonly size?: number;
    readonly skinId?: number;
    readonly alt?: string;
    readonly className?: string;
}

export function TileSprite({
    gameConfig,
    tileType,
    size = 32,
    skinId = ForceSkins_Constants.SkinId.Neutral,
    alt = "",
    className,
}: TileSpriteProps) {
    const template = gameConfig.getTileTemplateCfg(tileType);
    const baseTypeId = template?.getToTileBaseTypeId() ?? -1;
    const objectTypeId = template?.getToTileObjectTypeId() ?? -1;

    return (
        <TileLayersSprite
            baseTypeId={baseTypeId}
            objectTypeId={objectTypeId}
            size={size}
            skinId={skinId}
            alt={alt}
            className={className}
            dataTileSpriteType={tileType}
        />
    );
}

export function formatOnlineStateLabel(
    stateId: VisualAssets_ColorTokens.OnlineStateId,
    t: (textType: Lang_TextType.TextType) => string,
): string {
    switch (stateId) {
        case "online":
            return t(Lang_TextType.TextType.B0676);
        case "away":
            return t(Lang_TextType.TextType.UserOnlineStateAway);
        case "offline":
            return t(Lang_TextType.TextType.B0677);
        default:
            return "";
    }
}

export interface LiveTileSpriteProps {
    readonly tile: Tiles_Tile.Tile;
    readonly war: BaseWar_Model_War.War;
    readonly size?: number;
    readonly className?: string;
}

export function LiveTileSprite({ tile, war, size = 28, className }: LiveTileSpriteProps) {
    let layers: readonly VisualAssets_TileIconLayers.TileSpriteLayerSpec[];
    let gridWidth = size;
    let gridHeight = size;
    try {
        const viewData = Tiles_TileViewData.TileViewData.generateFromTile(tile, war, true);
        const composite = VisualAssets_TileIconLayers.buildTileIconCompositeWithCurrentSettings(viewData);
        layers = composite.layers;
        gridWidth = composite.gridWidth || size;
        gridHeight = composite.gridHeight || size;
    } catch {
        layers = [];
    }

    const scale = size / gridWidth;
    const objectHeight = Math.round(gridHeight * 2 * scale);

    return (
        <span
            aria-hidden="true"
            data-live-tile-sprite={tile.getTileTypeId()}
            style={{ width: `${size}px`, height: `${size}px` }}
            className={cn("relative inline-block shrink-0 overflow-visible select-none", className)}
        >
            {layers.map((layer, index) => {
                const isObject = layer.kind === "object";
                const layerWidth = layer.width != null ? Math.round(layer.width * scale) : size;
                const layerHeight = isObject
                    ? objectHeight
                    : (layer.height != null ? Math.round(layer.height * scale) : Math.round(gridHeight * scale));
                return (
                    <SpriteIcon
                        key={`${layer.kind}-${index}`}
                        spriteKey={layer.spriteKey}
                        width={layerWidth}
                        height={layerHeight}
                        pixelated
                        style={{
                            position: "absolute",
                            left: `${Math.round(layer.x * scale)}px`,
                            bottom: 0,
                            opacity: layer.alpha,
                            transform: layer.scaleX < 0 ? "scaleX(-1)" : undefined,
                        }}
                        className="pointer-events-none border-0 bg-transparent"
                    />
                );
            })}
        </span>
    );
}

export interface LiveUnitSpriteProps {
    readonly unit: Units_Unit.Unit;
    readonly war: BaseWar_Model_War.War;
    readonly size?: number;
    readonly className?: string;
}

const LIVE_UNIT_TEXTURE_TO_CELL_RATIO = 1.5;

export function LiveUnitSprite({ unit, war, size = 28, className }: LiveUnitSpriteProps) {
    let layers: readonly VisualAssets_UnitIconLayers.UnitSpriteLayerSpec[];
    let gridWidth = 24;
    let gridHeight = 24;
    try {
        const viewData = Units_UnitViewData.UnitViewData.generateFromUnit(unit, war, true);
        const composite = VisualAssets_UnitIconLayers.buildUnitIconCompositeWithCurrentSettings(viewData);
        layers = composite.layers;
        gridWidth = composite.gridWidth || 24;
        gridHeight = composite.gridHeight || 24;
    } catch {
        layers = [];
    }

    const scale = size / gridWidth;
    const textureSize = Math.round(size * LIVE_UNIT_TEXTURE_TO_CELL_RATIO);
    const offsetLeft = Math.round(-0.25 * size);

    return (
        <span
            aria-hidden="true"
            data-live-unit-sprite={unit.getUnitTypeId()}
            style={{ width: `${size}px`, height: `${size}px` }}
            className={cn("relative inline-block shrink-0 overflow-visible select-none", className)}
        >
            {layers.map((layer, index) => {
                if (layer.kind === "flash") {
                    return null;
                }
                if (layer.kind === "unit") {
                    return (
                        <SpriteIcon
                            key={`${layer.kind}-${index}`}
                            spriteKey={layer.spriteKey}
                            width={textureSize}
                            height={textureSize}
                            pixelated
                            style={{
                                position: "absolute",
                                left: `${offsetLeft}px`,
                                bottom: 0,
                                opacity: layer.alpha,
                                transform: layer.scaleX < 0 ? "scaleX(-1)" : undefined,
                            }}
                            className="pointer-events-none border-0 bg-transparent"
                        />
                    );
                }

                const badgeSize = Math.max(10, Math.round(size * 0.42));
                const isHp = layer.kind === "hp";
                const topPx = Math.max(0, Math.round(layer.y * scale));
                void topPx;
                return (
                    <SpriteIcon
                        key={`${layer.kind}-${index}`}
                        spriteKey={layer.spriteKey}
                        width={badgeSize}
                        height={badgeSize}
                        pixelated
                        style={{
                            position: "absolute",
                            bottom: 0,
                            right: isHp ? 0 : undefined,
                            left: isHp ? undefined : 0,
                            opacity: layer.alpha,
                            maxHeight: `${Math.round(gridHeight * scale)}px`,
                        }}
                        className="pointer-events-none border-0 bg-transparent"
                    />
                );
            })}
        </span>
    );
}

export const CO_EYE_NATIVE_MAX_WIDTH = 90;
export const CO_EYE_NATIVE_HEIGHT = 30;
export const CO_EYE_FRAME_INSET = 2;

export function computeCoEyeFrameMetrics(eyeHeight = CO_EYE_NATIVE_HEIGHT): {
    readonly eyeWidth: number;
    readonly eyeHeight: number;
    readonly frameWidth: number;
    readonly frameHeight: number;
} {
    const resolvedEyeHeight = Math.max(1, Math.round(eyeHeight));
    const eyeWidth = Math.round((resolvedEyeHeight * CO_EYE_NATIVE_MAX_WIDTH) / CO_EYE_NATIVE_HEIGHT);
    return {
        eyeWidth,
        eyeHeight: resolvedEyeHeight,
        frameWidth: eyeWidth + CO_EYE_FRAME_INSET * 2,
        frameHeight: resolvedEyeHeight + CO_EYE_FRAME_INSET * 2,
    };
}

export interface CoEyeFrameProps {
    readonly spriteKey: string | null;
    readonly eyeHeight?: number;
    readonly alt?: string;
    readonly className?: string;
    readonly style?: CSSProperties;
    readonly coId?: number;
    readonly skinId?: number;
}

export function CoEyeFrame({
    spriteKey,
    eyeHeight = CO_EYE_NATIVE_HEIGHT,
    alt = "",
    className,
    style,
    coId,
    skinId,
}: CoEyeFrameProps) {
    const metrics = computeCoEyeFrameMetrics(eyeHeight);

    return (
        <span
            data-co-eye-frame="true"
            data-co-eye-height={metrics.eyeHeight}
            data-co-eye-id={coId}
            data-skin-id={skinId}
            style={{
                width: `${metrics.frameWidth}px`,
                height: `${metrics.frameHeight}px`,
                ...style,
            }}
            className={cn(
                "relative box-border inline-flex shrink-0 items-center justify-start overflow-hidden rounded-control border border-border-subtle bg-surface-0 p-px select-none",
                className,
            )}
        >
            {spriteKey != null && spriteKey.length > 0 && (
                <SpriteIcon
                    spriteKey={spriteKey}
                    width={metrics.eyeWidth}
                    height={metrics.eyeHeight}
                    fit="contain"
                    pixelated={false}
                    alt={alt}
                    className="pointer-events-none relative z-10 border-0 bg-transparent"
                />
            )}
        </span>
    );
}

export interface CoEyeThumbnailProps {
    readonly gameConfig: GameConfigs_GameConfig.GameConfig;
    readonly coId: number;
    readonly skinId: number;
    readonly isAlive?: boolean;
    readonly eyeHeight?: number;
    readonly className?: string;
}

export function CoEyeThumbnail({
    gameConfig,
    coId,
    skinId,
    isAlive = true,
    eyeHeight = CO_EYE_NATIVE_HEIGHT,
    className,
}: CoEyeThumbnailProps) {
    const eyeKey = Helpers_ImageSource.getCoEye(gameConfig, coId, isAlive);
    const skinVars = VisualAssets_ColorTokens.getForceSkinCssVars(skinId);

    return (
        <CoEyeFrame
            spriteKey={eyeKey}
            eyeHeight={eyeHeight}
            coId={coId}
            skinId={skinId}
            style={{
                ...(skinVars as CSSProperties),
                backgroundColor: "var(--tw-skin-surface-strong)",
                borderColor: "var(--tw-skin-border)",
            }}
            className={className}
        />
    );
}
