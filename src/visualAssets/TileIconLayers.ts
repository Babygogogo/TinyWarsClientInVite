import {
    Common_Model_CommonModel,
    ForceSkins_Constants,
    GameVersions_Utils,
    Graphics_Constants,
    Graphics_Utils,
    Helpers_ImageSource,
    Helpers_Misc,
    Users_Model,
    type Tiles_TileViewData,
} from "../internal.ts";

export interface SpriteLayerSpec {
    readonly kind          : string;
    readonly spriteKey     : string;
    readonly x             : number;
    readonly y             : number;
    readonly anchorOffsetX : number;
    readonly anchorOffsetY : number;
    readonly scaleX        : number;
    readonly alpha         : number;
    readonly width?        : number;
    readonly height?       : number;
}

export type TileSpriteLayerKind = "base" | "decoration" | "object" | "buff" | "highlight";

export interface TileSpriteLayerSpec extends SpriteLayerSpec {
    readonly kind : TileSpriteLayerKind;
}

export interface TileIconRenderContext {
    readonly resolutionId       : Graphics_Constants.TextureResolutionId;
    readonly version            : Graphics_Constants.TextureVersionId;
    readonly tileAnimationTick  : number;
    readonly stateIndicatorTick : number;
}

export interface TileIconComposite {
    readonly gridWidth      : number;
    readonly gridHeight     : number;
    readonly overflowTop    : number;
    readonly layers         : readonly TileSpriteLayerSpec[];
    readonly buffSpriteKeys : readonly string[];
}

export interface TileSpriteKeyResolvers {
    resolveBase? : (args: {
        version   : Graphics_Constants.TextureVersionId;
        themeType : number;
        skinId    : number;
        shapeId   : number;
        baseType  : number;
        isDark    : boolean;
        tickCount : number;
    }) => string;
    resolveDecoration? : (args: {
        version            : Graphics_Constants.TextureVersionId;
        themeType          : number;
        skinId             : number;
        tileDecorationType : number;
        shapeId            : number;
        isDark             : boolean;
        tickCount          : number;
    }) => string;
    resolveObject? : (args: {
        version    : Graphics_Constants.TextureVersionId;
        themeType  : number;
        skinId     : number;
        shapeId    : number;
        objectType : number;
        isDark     : boolean;
        tickCount  : number;
    }) => string;
    resolveBuff? : (args: {
        version  : Graphics_Constants.TextureVersionId;
        buffType : number;
        isDark   : boolean;
    }) => string;
}

const HIGHLIGHT_SPRITE_KEY = "uncompressedColorWhite0000";
const HIGHLIGHT_ALPHA      = 0.6;

export function pickCycleSpriteKey(keys: readonly string[], tick: number): string | null {
    const length = keys.length;
    if (length <= 0) {
        return null;
    }
    const truncated = Number.isFinite(tick) ? Math.trunc(tick) : 0;
    return keys[((truncated % length) + length) % length];
}

export function resolveTileBaseSpriteKey(
    viewData  : Pick<Tiles_TileViewData.ITileViewData, "baseTypeId" | "baseShapeId" | "themeTypeId" | "hasFog">,
    context   : Pick<TileIconRenderContext, "resolutionId" | "version" | "tileAnimationTick">,
    resolver? : TileSpriteKeyResolvers["resolveBase"],
): string | null {
    const baseTypeId  = viewData.baseTypeId;
    const baseShapeId = viewData.baseShapeId;
    if ((baseTypeId <= 0) || (baseShapeId < 0)) {
        return null;
    }

    if (resolver != null) {
        return resolver({
            version   : context.version,
            themeType : viewData.themeTypeId,
            skinId    : ForceSkins_Constants.SkinId.Neutral,
            shapeId   : baseShapeId,
            baseType  : baseTypeId,
            isDark    : viewData.hasFog,
            tickCount : context.tileAnimationTick,
        });
    }

    return Helpers_ImageSource.getTileBase({
        version      : context.version,
        themeType    : viewData.themeTypeId,
        skinId       : ForceSkins_Constants.SkinId.Neutral,
        shapeId      : baseShapeId,
        baseType     : baseTypeId,
        isDark       : viewData.hasFog,
        tickCount    : context.tileAnimationTick,
        resolutionId : context.resolutionId,
    });
}

export function resolveTileDecorationSpriteKey(
    viewData  : Pick<Tiles_TileViewData.ITileViewData, "decorationTypeId" | "decorationShapeId" | "themeTypeId" | "hasFog">,
    context   : Pick<TileIconRenderContext, "resolutionId" | "version" | "tileAnimationTick">,
    resolver? : TileSpriteKeyResolvers["resolveDecoration"],
): string | null {
    const decorationTypeId  = viewData.decorationTypeId;
    const decorationShapeId = viewData.decorationShapeId;
    if ((decorationTypeId <= 0) || (decorationShapeId < 0)) {
        return null;
    }

    if (resolver != null) {
        return resolver({
            version            : context.version,
            themeType          : viewData.themeTypeId,
            skinId             : ForceSkins_Constants.SkinId.Neutral,
            tileDecorationType : decorationTypeId,
            shapeId            : decorationShapeId,
            isDark             : viewData.hasFog,
            tickCount          : context.tileAnimationTick,
        });
    }

    return Helpers_ImageSource.getTileDecoration({
        version            : context.version,
        themeType          : viewData.themeTypeId,
        skinId             : ForceSkins_Constants.SkinId.Neutral,
        tileDecorationType : decorationTypeId,
        shapeId            : decorationShapeId,
        isDark             : viewData.hasFog,
        tickCount          : context.tileAnimationTick,
        resolutionId       : context.resolutionId,
    });
}

export function resolveTileObjectSpriteKey(
    viewData  : Pick<Tiles_TileViewData.ITileViewData, "objectTypeId" | "objectShapeId" | "themeTypeId" | "skinId" | "hasFog">,
    context   : Pick<TileIconRenderContext, "resolutionId" | "version" | "tileAnimationTick">,
    resolver? : TileSpriteKeyResolvers["resolveObject"],
): string | null {
    const objectTypeId  = viewData.objectTypeId;
    const objectShapeId = viewData.objectShapeId;
    if ((objectTypeId < 0) || (objectShapeId < 0) || ((objectTypeId === 0) && (objectShapeId === 0))) {
        return null;
    }

    if (resolver != null) {
        return resolver({
            version    : context.version,
            themeType  : viewData.themeTypeId,
            skinId     : viewData.skinId,
            shapeId    : objectShapeId,
            objectType : objectTypeId,
            isDark     : viewData.hasFog,
            tickCount  : context.tileAnimationTick,
        });
    }

    return Helpers_ImageSource.getTileObject({
        version      : context.version,
        themeType    : viewData.themeTypeId,
        skinId       : viewData.skinId,
        shapeId      : objectShapeId,
        objectType   : objectTypeId,
        isDark       : viewData.hasFog,
        tickCount    : context.tileAnimationTick,
        resolutionId : context.resolutionId,
    });
}

export function resolveTileBuffSpriteKeys(
    viewData  : Pick<Tiles_TileViewData.ITileViewData, "buffTypeIdList" | "hasFog">,
    context   : Pick<TileIconRenderContext, "resolutionId" | "version">,
    resolver? : TileSpriteKeyResolvers["resolveBuff"],
): string[] {
    const buffTypeIdList = viewData.buffTypeIdList;
    if (buffTypeIdList.length <= 0) {
        return [];
    }

    if (resolver != null) {
        return buffTypeIdList.map(buffType => resolver({
            version  : context.version,
            buffType : buffType,
            isDark   : viewData.hasFog,
        }));
    }

    return buffTypeIdList.map(buffType => Helpers_ImageSource.getTileBuff({
        version      : context.version,
        buffType     : buffType,
        isDark       : viewData.hasFog,
        resolutionId : context.resolutionId,
    }));
}

export function buildTileIconComposite(
    viewData   : Tiles_TileViewData.ITileViewData,
    context    : TileIconRenderContext,
    resolvers? : TileSpriteKeyResolvers,
): TileIconComposite {
    const resCfg     = Helpers_Misc.getExisted(Graphics_Utils.getTextureResolutionConfig(context.resolutionId));
    const gridWidth  = resCfg.gridWidth;
    const gridHeight = resCfg.gridHeight;
    const layers     : TileSpriteLayerSpec[] = [];
    let overflowTop  = 0;

    const baseKey = resolveTileBaseSpriteKey(viewData, context, resolvers?.resolveBase);
    if (baseKey != null) {
        layers.push({
            kind          : "base",
            spriteKey     : baseKey,
            x             : 0,
            y             : 0,
            anchorOffsetX : 0,
            anchorOffsetY : 0,
            scaleX        : 1,
            alpha         : 1,
        });
    }

    const decorationKey = resolveTileDecorationSpriteKey(viewData, context, resolvers?.resolveDecoration);
    if (decorationKey != null) {
        layers.push({
            kind          : "decoration",
            spriteKey     : decorationKey,
            x             : 0,
            y             : 0,
            anchorOffsetX : 0,
            anchorOffsetY : 0,
            scaleX        : 1,
            alpha         : 1,
        });
    }

    const objectKey = resolveTileObjectSpriteKey(viewData, context, resolvers?.resolveObject);
    if (objectKey != null) {
        overflowTop = gridHeight;
        layers.push({
            kind          : "object",
            spriteKey     : objectKey,
            x             : 0,
            y             : 0,
            anchorOffsetX : 0,
            anchorOffsetY : gridHeight,
            scaleX        : 1,
            alpha         : 1,
        });
    }

    const buffSpriteKeys = resolveTileBuffSpriteKeys(viewData, context, resolvers?.resolveBuff);
    const activeBuffKey  = pickCycleSpriteKey(buffSpriteKeys, context.stateIndicatorTick);
    if (activeBuffKey != null) {
        layers.push({
            kind          : "buff",
            spriteKey     : activeBuffKey,
            x             : 0,
            y             : 0,
            anchorOffsetX : 0,
            anchorOffsetY : 0,
            scaleX        : 1,
            alpha         : 1,
        });
    }

    if (viewData.isHighlighted) {
        layers.push({
            kind          : "highlight",
            spriteKey     : HIGHLIGHT_SPRITE_KEY,
            x             : 0,
            y             : 0,
            anchorOffsetX : 0,
            anchorOffsetY : 0,
            scaleX        : 1,
            alpha         : HIGHLIGHT_ALPHA,
            width         : gridWidth,
            height        : gridHeight,
        });
    }

    return {
        gridWidth      : gridWidth,
        gridHeight     : gridHeight,
        overflowTop    : overflowTop,
        layers         : layers,
        buffSpriteKeys : buffSpriteKeys,
    };
}

export function buildTileIconCompositeWithCurrentSettings(
    viewData   : Tiles_TileViewData.ITileViewData,
    overrides? : Partial<TileIconRenderContext>,
): TileIconComposite {
    const context: TileIconRenderContext = {
        resolutionId       : overrides?.resolutionId ?? GameVersions_Utils.getCurrentGameEssentialConfig().textureResolutionTypeId,
        version            : overrides?.version ?? Users_Model.getSelfSettingsTextureVersion(),
        tileAnimationTick  : overrides?.tileAnimationTick ?? Common_Model_CommonModel.getTileAnimationTickCount(),
        stateIndicatorTick : overrides?.stateIndicatorTick ?? Common_Model_CommonModel.getStateIndicatorTickCount(),
    };
    return buildTileIconComposite(viewData, context);
}
