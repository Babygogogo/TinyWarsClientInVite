import {
    ForceSkins_Constants,
    ForceSkins_Utils,
    GameVersions_Utils,
    Graphics_Constants,
    Lang_TextType,
    Players_Constants,
    Tiles_Constants_Common,
    Units_Constants,
    Users_Model,
    VisualAssets_ColorTokens,
    VisualAssets_TileIconLayers,
    VisualAssets_UnitIconLayers,
    type GameConfigs_GameConfig,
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
    readonly size?: number;
    readonly alt?: string;
    readonly className?: string;
}

export function UnitSprite({
    unitTypeId,
    playerIndex = Players_Constants.PlayerIndex.First,
    size = 32,
    alt = "",
    className,
}: UnitSpriteProps) {
    const { resolutionId, version } = _resolveSafeTextureContext();
    const skinId = ForceSkins_Utils.getDefaultSkinId(playerIndex);
    const spriteKey = VisualAssets_UnitIconLayers.resolveUnitBaseSpriteKey(
        {
            unitTypeId,
            skinId,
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
