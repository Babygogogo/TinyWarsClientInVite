import {
    Common_Model_CommonModel,
    CoSkills_Constants,
    GameVersions_Utils,
    Graphics_Constants,
    Graphics_Utils,
    Helpers_ImageSource,
    Helpers_Misc,
    Units_Constants,
    Users_Model,
    VisualAssets_TileIconLayers,
    type Units_UnitViewData,
} from "../internal.ts";

export type SpriteLayerSpec = VisualAssets_TileIconLayers.SpriteLayerSpec;

export type UnitSpriteLayerKind = "unit" | "flash" | "cornerIcon" | "hp";

export interface UnitSpriteLayerSpec extends VisualAssets_TileIconLayers.SpriteLayerSpec {
    readonly kind : UnitSpriteLayerKind;
}

export interface UnitIconRenderContext {
    readonly resolutionId       : Graphics_Constants.TextureResolutionId;
    readonly version            : Graphics_Constants.TextureVersionId;
    readonly unitAnimationTick  : number;
    readonly stateIndicatorTick : number;
    readonly showFlash          : boolean;
    readonly isFlippedX?        : boolean;
}

export interface UnitIconComposite {
    readonly gridWidth            : number;
    readonly gridHeight           : number;
    readonly layers               : readonly UnitSpriteLayerSpec[];
    readonly cornerIconSpriteKeys : readonly string[];
}

export interface UnitSpriteKeyResolvers {
    resolveUnit? : (args: {
        version       : Graphics_Constants.TextureVersionId;
        skinId        : number;
        unitType      : number;
        isDark        : boolean;
        animationType : Units_Constants.AnimationTypeId;
        tickCount     : number;
    }) => string;
    resolveFlash? : (args: {
        version  : Graphics_Constants.TextureVersionId;
        skinId   : number;
        unitType : number;
    }) => string;
}

const FLASH_ALPHA = 0.3;

export function getUnitDefaultFlippedX(playerIndex: number): boolean {
    return playerIndex % 2 === 0;
}

export function resolveUnitBaseSpriteKey(
    viewData  : Pick<Units_UnitViewData.IUnitViewData, "unitTypeId" | "skinId" | "isDark" | "animationTypeId">,
    context   : Pick<UnitIconRenderContext, "resolutionId" | "version" | "unitAnimationTick">,
    resolver? : UnitSpriteKeyResolvers["resolveUnit"],
): string {
    if (resolver != null) {
        return resolver({
            version       : context.version,
            skinId        : viewData.skinId,
            unitType      : viewData.unitTypeId,
            isDark        : viewData.isDark,
            animationType : viewData.animationTypeId,
            tickCount     : context.unitAnimationTick,
        });
    }

    return Helpers_ImageSource.getUnit({
        version       : context.version,
        skinId        : viewData.skinId,
        unitTypeId    : viewData.unitTypeId,
        isDark        : viewData.isDark,
        animationType : viewData.animationTypeId,
        tickCount     : context.unitAnimationTick,
        resolutionId  : context.resolutionId,
    });
}

export function resolveUnitFlashSpriteKey(
    viewData  : Pick<Units_UnitViewData.IUnitViewData, "unitTypeId" | "skinId" | "animationTypeId" | "isActiveCoSkillReady">,
    context   : Pick<UnitIconRenderContext, "resolutionId" | "version" | "showFlash">,
    resolver? : UnitSpriteKeyResolvers["resolveFlash"],
): string | null {
    if (
        (viewData.animationTypeId !== Units_Constants.AnimationTypeId.Stand)
        || (!viewData.isActiveCoSkillReady)
        || (!context.showFlash)
    ) {
        return null;
    }

    if (resolver != null) {
        return resolver({
            version  : context.version,
            skinId   : viewData.skinId,
            unitType : viewData.unitTypeId,
        });
    }

    return Helpers_ImageSource.getUnitFlash({
        version      : context.version,
        skinId       : viewData.skinId,
        unitType     : viewData.unitTypeId,
        resolutionId : context.resolutionId,
    });
}

export function resolveUnitHpSpriteKey(
    viewData : Pick<Units_UnitViewData.IUnitViewData, "normalizedHp" | "isDark">,
    context  : Pick<UnitIconRenderContext, "resolutionId" | "version">,
): string | null {
    const hp = viewData.normalizedHp;
    if (hp >= Units_Constants.Hp.MaxNormalizedHp) {
        return null;
    }

    return Helpers_ImageSource.getUnitHp({
        version      : context.version,
        hp           : hp,
        isDark       : viewData.isDark,
        isYellow     : false,
        resolutionId : context.resolutionId,
    });
}

export function resolveUnitCornerIconSpriteKeys(
    viewData : Pick<
        Units_UnitViewData.IUnitViewData,
        | "skinId"
        | "isDark"
        | "coSkillTypeIdInUse"
        | "isCoOnboard"
        | "promotion"
        | "isFuelInShort"
        | "isAmmoInShort"
        | "isDived"
        | "isCapturingTile"
        | "isBuildingTile"
        | "hasLoadedUnits"
        | "isMaterialInShort"
        | "buffTypeIdList"
    >,
    context  : Pick<UnitIconRenderContext, "resolutionId" | "version">,
): string[] {
    const keys         : string[] = [];
    const version      = context.version;
    const resolutionId = context.resolutionId;
    const isDark       = viewData.isDark;
    const skinId       = viewData.skinId;

    // 1. CO active skill in use
    const skillTypeId = viewData.coSkillTypeIdInUse;
    if (skillTypeId === CoSkills_Constants.SkillTypeId.Power) {
        keys.push(Helpers_ImageSource.getUnitCornerStateIcon({
            version      : version,
            isDark       : isDark,
            iconTypeId   : Units_Constants.CornerStateIconTypeId.ActivatingCoPower,
            skinId       : skinId,
            resolutionId : resolutionId,
        }));
    } else if (skillTypeId === CoSkills_Constants.SkillTypeId.SuperPower) {
        keys.push(Helpers_ImageSource.getUnitCornerStateIcon({
            version      : version,
            isDark       : isDark,
            iconTypeId   : Units_Constants.CornerStateIconTypeId.ActivatingCoSuperPower,
            skinId       : skinId,
            resolutionId : resolutionId,
        }));
    }

    // 2. CO onboard vs. promotion (mutually exclusive)
    if (viewData.isCoOnboard) {
        keys.push(Helpers_ImageSource.getUnitCornerStateIcon({
            version      : version,
            isDark       : isDark,
            iconTypeId   : Units_Constants.CornerStateIconTypeId.CoOnboard,
            skinId       : skinId,
            resolutionId : resolutionId,
        }));
    } else if (viewData.promotion > 0) {
        keys.push(Helpers_ImageSource.getUnitPromotion({
            version      : version,
            isDark       : isDark,
            promotion    : viewData.promotion,
            skinId       : skinId,
            resolutionId : resolutionId,
        }));
    }

    // 3. Low fuel
    if (viewData.isFuelInShort) {
        keys.push(Helpers_ImageSource.getUnitCornerStateIcon({
            version      : version,
            isDark       : isDark,
            iconTypeId   : Units_Constants.CornerStateIconTypeId.LowFuel,
            skinId       : skinId,
            resolutionId : resolutionId,
        }));
    }

    // 4. Low primary ammo
    if (viewData.isAmmoInShort) {
        keys.push(Helpers_ImageSource.getUnitCornerStateIcon({
            version      : version,
            isDark       : isDark,
            iconTypeId   : Units_Constants.CornerStateIconTypeId.LowPrimaryAmmo,
            skinId       : skinId,
            resolutionId : resolutionId,
        }));
    }

    // 5. Diving
    if (viewData.isDived) {
        keys.push(Helpers_ImageSource.getUnitCornerStateIcon({
            version      : version,
            isDark       : isDark,
            iconTypeId   : Units_Constants.CornerStateIconTypeId.Diving,
            skinId       : skinId,
            resolutionId : resolutionId,
        }));
    }

    // 6. Capturing tile
    if (viewData.isCapturingTile) {
        keys.push(Helpers_ImageSource.getUnitCornerStateIcon({
            version      : version,
            isDark       : isDark,
            iconTypeId   : Units_Constants.CornerStateIconTypeId.CapturingTile,
            skinId       : skinId,
            resolutionId : resolutionId,
        }));
    }

    // 7. Building tile
    if (viewData.isBuildingTile) {
        keys.push(Helpers_ImageSource.getUnitCornerStateIcon({
            version      : version,
            isDark       : isDark,
            iconTypeId   : Units_Constants.CornerStateIconTypeId.BuildingTile,
            skinId       : skinId,
            resolutionId : resolutionId,
        }));
    }

    // 8. Loaded units
    if (viewData.hasLoadedUnits) {
        keys.push(Helpers_ImageSource.getUnitCornerStateIcon({
            version      : version,
            isDark       : isDark,
            iconTypeId   : Units_Constants.CornerStateIconTypeId.LoadingUnits,
            skinId       : skinId,
            resolutionId : resolutionId,
        }));
    }

    // 9. Low build material
    if (viewData.isMaterialInShort) {
        keys.push(Helpers_ImageSource.getUnitCornerStateIcon({
            version      : version,
            isDark       : isDark,
            iconTypeId   : Units_Constants.CornerStateIconTypeId.LowBuildMaterial,
            skinId       : skinId,
            resolutionId : resolutionId,
        }));
    }

    // 10. Unit buff list
    for (const buffTypeId of viewData.buffTypeIdList) {
        keys.push(Helpers_ImageSource.getUnitBuff({
            version      : version,
            isDark       : isDark,
            buffTypeId   : buffTypeId,
            resolutionId : resolutionId,
        }));
    }

    return keys;
}

export function buildUnitIconComposite(
    viewData   : Units_UnitViewData.IUnitViewData,
    context    : UnitIconRenderContext,
    resolvers? : UnitSpriteKeyResolvers,
): UnitIconComposite {
    const resCfg            = Helpers_Misc.getExisted(Graphics_Utils.getTextureResolutionConfig(context.resolutionId));
    const gridWidth         = resCfg.gridWidth;
    const gridHeight        = resCfg.gridHeight;
    const unitX             = gridWidth * 2 / 4;
    const unitAnchorOffsetX = gridWidth * 3 / 4;
    const unitAnchorOffsetY = gridHeight / 2;
    const isFlippedX        = context.isFlippedX ?? getUnitDefaultFlippedX(viewData.playerIndex);
    const unitScaleX        = isFlippedX ? -1 : 1;
    const layers            : UnitSpriteLayerSpec[] = [];

    // 1. Unit base layer
    layers.push({
        kind          : "unit",
        spriteKey     : resolveUnitBaseSpriteKey(viewData, context, resolvers?.resolveUnit),
        x             : unitX,
        y             : 0,
        anchorOffsetX : unitAnchorOffsetX,
        anchorOffsetY : unitAnchorOffsetY,
        scaleX        : unitScaleX,
        alpha         : 1,
    });

    // 2. Flash layer
    const flashKey = resolveUnitFlashSpriteKey(viewData, context, resolvers?.resolveFlash);
    if (flashKey != null) {
        layers.push({
            kind          : "flash",
            spriteKey     : flashKey,
            x             : unitX,
            y             : 0,
            anchorOffsetX : unitAnchorOffsetX,
            anchorOffsetY : unitAnchorOffsetY,
            scaleX        : unitScaleX,
            alpha         : FLASH_ALPHA,
        });
    }

    // 3. Corner status icon layer
    const cornerIconSpriteKeys = resolveUnitCornerIconSpriteKeys(viewData, context);
    const activeCornerKey      = VisualAssets_TileIconLayers.pickCycleSpriteKey(cornerIconSpriteKeys, context.stateIndicatorTick);
    if (activeCornerKey != null) {
        layers.push({
            kind          : "cornerIcon",
            spriteKey     : activeCornerKey,
            x             : 0,
            y             : gridHeight - resCfg.imgUnitStateHeight,
            anchorOffsetX : 0,
            anchorOffsetY : 0,
            scaleX        : 1,
            alpha         : 1,
        });
    }

    // 4. HP layer
    const hpKey = resolveUnitHpSpriteKey(viewData, context);
    if (hpKey != null) {
        layers.push({
            kind          : "hp",
            spriteKey     : hpKey,
            x             : gridWidth - resCfg.imgUnitStateWidth - 1,
            y             : gridHeight - resCfg.imgUnitStateHeight,
            anchorOffsetX : 0,
            anchorOffsetY : 0,
            scaleX        : 1,
            alpha         : 1,
        });
    }

    return {
        gridWidth            : gridWidth,
        gridHeight           : gridHeight,
        layers               : layers,
        cornerIconSpriteKeys : cornerIconSpriteKeys,
    };
}

export function buildUnitIconCompositeWithCurrentSettings(
    viewData   : Units_UnitViewData.IUnitViewData,
    overrides? : Partial<UnitIconRenderContext>,
): UnitIconComposite {
    const context: UnitIconRenderContext = {
        resolutionId       : overrides?.resolutionId ?? GameVersions_Utils.getCurrentGameEssentialConfig().textureResolutionTypeId,
        version            : overrides?.version ?? Users_Model.getSelfSettingsTextureVersion(),
        unitAnimationTick  : overrides?.unitAnimationTick ?? Common_Model_CommonModel.getUnitAnimationTickCount(),
        stateIndicatorTick : overrides?.stateIndicatorTick ?? Common_Model_CommonModel.getStateIndicatorTickCount(),
        showFlash          : overrides?.showFlash ?? (Common_Model_CommonModel.getIsUnitFlashVisible() && Users_Model.getSelfSettingsIsUnitFlickeringOnFullEnergy()),
        isFlippedX         : overrides?.isFlippedX,
    };
    return buildUnitIconComposite(viewData, context);
}
