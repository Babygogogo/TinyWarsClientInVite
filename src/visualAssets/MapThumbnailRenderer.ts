import {
    type AuxiliaryTypes_AuxiliaryTypes,
    AuxiliaryTypes_MapSize,
    Campaigns_Mains_Provider,
    ForceSkins_Utils,
    type GameConfigs_GameConfig,
    GameConfigs_Provider,
    GameVersions_Utils,
    Geometries_Constants,
    Geometries_Utils_BoardViewTransform,
    Graphics_Constants,
    Graphics_Utils,
    Helpers_Collection,
    Helpers_Misc,
    Helpers_ProtoSchema_WarSerialization_SerialWar,
    Logger,
    NormalMap_Model_NormalMapModel,
    RogueLike_Mains_Provider,
    Tiles_Constants_Common,
    type Tiles_TileViewData,
    Units_Constants,
    Units_UnitViewData,
    Users_Model,
    VisualAssets_SpriteManifest,
    VisualAssets_TileIconLayers,
    VisualAssets_UnitIconLayers,
} from "../internal.ts";
import type { MapRawData } from "../proto/schema/CommonProto/Map/MapRawData.ts";
import type { SerialPlayer } from "../proto/schema/CommonProto/WarSerialization/SerialPlayer.ts";
import type { SerialTile } from "../proto/schema/CommonProto/WarSerialization/SerialTile.ts";
import type { SerialUnit } from "../proto/schema/CommonProto/WarSerialization/SerialUnit.ts";
import type { SerialWar } from "../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

export interface MapThumbnailOptions {
    readonly version?        : Graphics_Constants.TextureVersionId;
    readonly resolutionId?   : Graphics_Constants.TextureResolutionId;
    readonly transformId?    : Geometries_Constants.BoardViewTransformId;
    readonly maxWidth?       : number;
    readonly maxHeight?      : number;
    readonly scale?          : number;
    readonly showGridBorder? : boolean;
    readonly showUnits?      : boolean;
    readonly backgroundHex?  : string | null;
    readonly cacheKey?       : string;
}

export interface MapThumbnailResult {
    readonly key    : string;
    readonly url    : string;
    readonly width  : number;
    readonly height : number;
}

export interface MapThumbnailLease extends MapThumbnailResult {
    readonly release : () => void;
}

interface LeaseWaiter {
    readonly resolve : (lease: MapThumbnailLease | null) => void;
    readonly reject  : (error: unknown) => void;
}

interface InFlightEntry {
    promise               : Promise<MapThumbnailResult | null>;
    readonly backend      : ThumbnailRenderBackend;
    readonly generation   : number;
    readonly leaseWaiters : LeaseWaiter[];
    hasUnleasedWaiter     : boolean;
}

export interface ThumbnailCanvas2DContext {
    fillStyle             : string | CanvasGradient | CanvasPattern;
    strokeStyle           : string | CanvasGradient | CanvasPattern;
    globalAlpha           : number;
    lineWidth             : number;
    imageSmoothingEnabled : boolean;
    save                  : () => void;
    restore               : () => void;
    translate             : (x: number, y: number) => void;
    scale                 : (x: number, y: number) => void;
    fillRect              : (x: number, y: number, w: number, h: number) => void;
    beginPath             : () => void;
    moveTo                : (x: number, y: number) => void;
    lineTo                : (x: number, y: number) => void;
    stroke                : () => void;
    drawImage             : (
        image : unknown,
        sx    : number,
        sy    : number,
        sw    : number,
        sh    : number,
        dx    : number,
        dy    : number,
        dw    : number,
        dh    : number,
    ) => void;
}

export interface ThumbnailCanvasLike {
    width          : number;
    height         : number;
    getContext     : (type: "2d") => ThumbnailCanvas2DContext | null;
    convertToBlob? : (options?: { type?: string }) => Promise<Blob>;
    toBlob?        : (callback: (blob: Blob | null) => void, type?: string) => void;
}

export interface ThumbnailRenderBackend {
    createCanvas : (width: number, height: number) => ThumbnailCanvasLike;
    loadImage    : (url: string) => Promise<{ width: number; height: number } | null>;
    createUrl    : (blob: Blob) => string;
    revokeUrl    : (url: string) => void;
}

interface ResolvedRenderOptions {
    readonly version        : Graphics_Constants.TextureVersionId;
    readonly resolutionId   : Graphics_Constants.TextureResolutionId;
    readonly transformId    : Geometries_Constants.BoardViewTransformId;
    readonly maxWidth       : number | null;
    readonly maxHeight      : number | null;
    readonly scale          : number;
    readonly showGridBorder : boolean;
    readonly showUnits      : boolean;
    readonly backgroundHex  : string | null;
}

interface PositionedTileComposite {
    readonly visualX   : number;
    readonly visualY   : number;
    readonly composite : VisualAssets_TileIconLayers.TileIconComposite;
}

interface PositionedUnitComposite {
    readonly visualX   : number;
    readonly visualY   : number;
    readonly composite : VisualAssets_UnitIconLayers.UnitIconComposite;
}

interface RenderSceneInput {
    readonly mapSize      : AuxiliaryTypes_MapSize.MapSize;
    readonly tileDataList : readonly SerialTile[];
    readonly unitDataList : readonly SerialUnit[];
    readonly players      : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
    readonly gameConfig   : GameConfigs_GameConfig.GameConfig;
    readonly options      : ResolvedRenderOptions;
}

const DEFAULT_MAX_CACHE_ENTRIES = 128;
const PNG_MIME_TYPE             = "image/png";
const GRID_BORDER_COLOR         = "#000000";
const GRID_BORDER_ALPHA         = 0.3;

const _defaultBackend: ThumbnailRenderBackend = {
    createCanvas : (width: number, height: number): ThumbnailCanvasLike => {
        if (typeof OffscreenCanvas !== "undefined") {
            return new OffscreenCanvas(width, height) as unknown as ThumbnailCanvasLike;
        }
        if (typeof document !== "undefined") {
            const canvas  = document.createElement("canvas");
            canvas.width  = width;
            canvas.height = height;
            return canvas as unknown as ThumbnailCanvasLike;
        }
        throw Helpers_Misc.newError("MapThumbnailRenderer: no Canvas2D implementation available.");
    },
    loadImage : (url: string): Promise<{ width: number; height: number } | null> => {
        if (typeof Image === "undefined") {
            return Promise.resolve(null);
        }
        return new Promise(resolve => {
            const img = new Image();
            img.onload = () => {
                resolve(img);
            };
            img.onerror = () => {
                Logger.warn(`VisualAssets_MapThumbnailRenderer: failed to load image "${url}"`);
                resolve(null);
            };
            img.src = url;
        });
    },
    createUrl : (blob: Blob): string => URL.createObjectURL(blob),
    revokeUrl : (url: string): void => {
        URL.revokeObjectURL(url);
    },
};

let _backend              : ThumbnailRenderBackend = _defaultBackend;
let _maxCacheEntries      = DEFAULT_MAX_CACHE_ENTRIES;
let _cacheGeneration      = 0;
let _imageGeneration      = 0;
let _leaseResetGeneration = 0;

const _cache              = new Map<string, MapThumbnailResult>();
const _inFlight           = new Map<string, InFlightEntry>();
const _leaseCountByUrl    = new Map<string, number>();
const _pendingRevokeByUrl = new Map<string, ThumbnailRenderBackend>();
const _imageCache         = new Map<string, { width: number; height: number }>();
const _imageInFlight      = new Map<string, Promise<{ width: number; height: number } | null>>();

function _normalizePositiveFinite(value: number | undefined): number | null {
    return (value != null) && Number.isFinite(value) && (value > 0) ? value : null;
}

function _resolveOptions(options?: MapThumbnailOptions): ResolvedRenderOptions {
    const rawTransformId = options?.transformId ?? Geometries_Constants.BoardViewTransformId.Identity;
    const transformId    = Geometries_Utils_BoardViewTransform.checkIsValidBoardViewTransformId(rawTransformId)
        ? rawTransformId
        : Geometries_Constants.BoardViewTransformId.Identity;

    return {
        version        : options?.version ?? Users_Model.getSelfSettingsTextureVersion(),
        resolutionId   : options?.resolutionId ?? GameVersions_Utils.getCurrentGameEssentialConfig().textureResolutionTypeId,
        transformId    : transformId,
        maxWidth       : _normalizePositiveFinite(options?.maxWidth),
        maxHeight      : _normalizePositiveFinite(options?.maxHeight),
        scale          : _normalizePositiveFinite(options?.scale) ?? 1,
        showGridBorder : options?.showGridBorder ?? false,
        showUnits      : options?.showUnits ?? true,
        backgroundHex  : options?.backgroundHex ?? null,
    };
}

function _buildPlayersSignature(players: AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>): string {
    if ((players == null) || (players.length <= 0)) {
        return "";
    }
    return players
        .map(player => `${player.getPlayerIndex()}:${player.getUnitAndTileSkinId()}:${player.getCoUsingSkillType()}`)
        .sort()
        .join(",");
}

function _buildOptionsSignature(
    options : ResolvedRenderOptions,
    players : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>,
): string {
    return [
        `v=${options.version}`,
        `r=${options.resolutionId}`,
        `t=${options.transformId}`,
        `u=${options.showUnits ? 1 : 0}`,
        `g=${options.showGridBorder ? 1 : 0}`,
        `bg=${options.backgroundHex ?? ""}`,
        `s=${options.scale}`,
        `mw=${options.maxWidth ?? ""}`,
        `mh=${options.maxHeight ?? ""}`,
        `p=${_buildPlayersSignature(players)}`,
    ].join("|");
}

function _buildMapRawDataCacheKey(
    mapRawData        : MapRawData,
    overridingPlayers : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>,
    options           : ResolvedRenderOptions,
    explicitCacheKey? : string,
): string | null {
    if ((explicitCacheKey != null) && (explicitCacheKey.length > 0)) {
        return explicitCacheKey;
    }

    const normalMapId = mapRawData.getNormalMapId();
    if (normalMapId > 0) {
        return `map:normal:${normalMapId}:${mapRawData.getModifiedTime()}|${_buildOptionsSignature(options, overridingPlayers)}`;
    }

    const campaignMapData = mapRawData.getCampaignMapData();
    if (campaignMapData != null) {
        return `map:campaign:${campaignMapData.getCampaignId()}:${campaignMapData.getCampaignMapId()}:${campaignMapData.getRevision()}|${_buildOptionsSignature(options, overridingPlayers)}`;
    }

    const rogueLikeMapData = mapRawData.getRogueLikeMapData();
    if (rogueLikeMapData != null) {
        return `map:rlw:${rogueLikeMapData.getRlwCampaignId()}:${rogueLikeMapData.getLevelId()}:${rogueLikeMapData.getRevision()}|${_buildOptionsSignature(options, overridingPlayers)}`;
    }

    return null;
}

function _buildWarDataCacheKey(
    warData            : SerialWar,
    showInitialWarData : boolean,
    overridingPlayers  : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>,
    options            : ResolvedRenderOptions,
    explicitCacheKey?  : string,
): string | null {
    if ((explicitCacheKey != null) && (explicitCacheKey.length > 0)) {
        return explicitCacheKey;
    }

    const warId = warData.getWarId();
    if ((warId != null) && (warId > 0)) {
        return `war:${warId}:${warData.getModifiedTime()}:init=${showInitialWarData ? 1 : 0}|${_buildOptionsSignature(options, overridingPlayers)}`;
    }

    return null;
}

function _revokeCachedUrl(backend: ThumbnailRenderBackend, url: string): void {
    try {
        backend.revokeUrl(url);
    } catch (error) {
        Logger.warn("VisualAssets_MapThumbnailRenderer: failed to revoke object URL.", error);
    }
}

function _scheduleOrRevokeUrl(backend: ThumbnailRenderBackend, url: string): void {
    if ((_leaseCountByUrl.get(url) ?? 0) > 0) {
        _pendingRevokeByUrl.set(url, backend);
    } else {
        _revokeCachedUrl(backend, url);
    }
}

function _retainUrl(url: string): () => void {
    _leaseCountByUrl.set(url, (_leaseCountByUrl.get(url) ?? 0) + 1);
    const leaseGen = _leaseResetGeneration;
    let isReleased = false;
    return () => {
        if (isReleased || (leaseGen !== _leaseResetGeneration)) {
            return;
        }
        isReleased = true;
        const next = (_leaseCountByUrl.get(url) ?? 0) - 1;
        if (next > 0) {
            _leaseCountByUrl.set(url, next);
            return;
        }
        _leaseCountByUrl.delete(url);
        if (_pendingRevokeByUrl.has(url)) {
            const pendingBackend = _pendingRevokeByUrl.get(url)!;
            _pendingRevokeByUrl.delete(url);
            _revokeCachedUrl(pendingBackend, url);
        }
        if (_cache.size > _maxCacheEntries) {
            _evictExcessEntries();
        }
    };
}

function _createLease(result: MapThumbnailResult): MapThumbnailLease {
    const release = _retainUrl(result.url);
    return Object.freeze<MapThumbnailLease>({
        key     : result.key,
        url     : result.url,
        width   : result.width,
        height  : result.height,
        release : release,
    });
}

function _touchLruEntry(key: string, entry: MapThumbnailResult): void {
    _cache.delete(key);
    _cache.set(key, entry);
}

function _evictExcessEntries(protectedKey?: string): void {
    for (const [key, entry] of _cache) {
        if (_cache.size <= _maxCacheEntries) {
            break;
        }
        if ((key === protectedKey) || ((_leaseCountByUrl.get(entry.url) ?? 0) > 0)) {
            continue;
        }
        _cache.delete(key);
        _revokeCachedUrl(_backend, entry.url);
    }
}

function _storeInCache(key: string, result: MapThumbnailResult, backend: ThumbnailRenderBackend): boolean {
    if (_maxCacheEntries <= 0) {
        return false;
    }
    const existing = _cache.get(key);
    if ((existing != null) && (existing.url !== result.url)) {
        _scheduleOrRevokeUrl(backend, existing.url);
    }
    _cache.delete(key);
    _cache.set(key, result);
    _evictExcessEntries(key);
    return true;
}

function _clearImageCache(): void {
    ++_imageGeneration;
    _imageCache.clear();
    _imageInFlight.clear();
}

async function _loadImageCached(
    url     : string,
    backend : ThumbnailRenderBackend,
): Promise<{ width: number; height: number } | null> {
    const cached = _imageCache.get(url);
    if (cached != null) {
        return cached;
    }

    const existing = _imageInFlight.get(url);
    if (existing != null) {
        return existing;
    }

    const imageGeneration = _imageGeneration;
    let task: Promise<{ width: number; height: number } | null> | null = null;
    task = (async (): Promise<{ width: number; height: number } | null> => {
        let image: { width: number; height: number } | null;
        try {
            image = await backend.loadImage(url);
        } catch (error) {
            Logger.warn(`VisualAssets_MapThumbnailRenderer: error loading image "${url}".`, error);
            return null;
        }

        if ((image != null) && (imageGeneration === _imageGeneration)) {
            _imageCache.set(url, image);
        }
        return image;
    })().finally(() => {
        if (_imageInFlight.get(url) === task) {
            _imageInFlight.delete(url);
        }
    });

    _imageInFlight.set(url, task);
    return task;
}

async function _canvasToBlob(canvas: ThumbnailCanvasLike): Promise<Blob | null> {
    if (typeof canvas.convertToBlob === "function") {
        return canvas.convertToBlob({ type : PNG_MIME_TYPE });
    }
    if (typeof canvas.toBlob === "function") {
        return new Promise(resolve => {
            canvas.toBlob?.(blob => {
                resolve(blob);
            }, PNG_MIME_TYPE);
        });
    }
    return null;
}

function _buildTileViewData(
    tileData    : SerialTile,
    players     : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>,
    mapSize     : AuxiliaryTypes_MapSize.MapSize,
    transformId : Geometries_Constants.BoardViewTransformId,
): Tiles_TileViewData.ITileViewData {
    const gridIndex         = tileData.getGridIndex();
    const logicalGridX      = gridIndex?.getX() ?? 0;
    const logicalGridY      = gridIndex?.getY() ?? 0;
    const baseTypeId        = tileData.getBaseType();
    const baseShapeId       = tileData.getBaseShapeId();
    const decorationTypeId  = tileData.getDecorationType();
    const decorationShapeId = tileData.getDecorationShapeId();
    const objectTypeId      = tileData.getObjectType();
    const objectShapeId     = tileData.getObjectShapeId();
    const playerIndex       = tileData.getPlayerIndex();
    const visualGridXY      = Geometries_Utils_BoardViewTransform.getVisualGridXY(logicalGridX, logicalGridY, mapSize, transformId);
    const visualObject      = Geometries_Utils_BoardViewTransform.getVisualTileObjectTypeAndShapeId(objectTypeId, objectShapeId, transformId);
    const skinId            = players?.find(v => v.getPlayerIndex() === playerIndex)?.getUnitAndTileSkinId()
        ?? ForceSkins_Utils.getDefaultSkinId(playerIndex);

    return {
        baseTypeId        : baseTypeId,
        baseShapeId       : Geometries_Utils_BoardViewTransform.getVisualTileBaseShapeId(baseTypeId, baseShapeId, transformId),
        decorationTypeId  : decorationTypeId,
        decorationShapeId : Geometries_Utils_BoardViewTransform.getVisualTileDecorationShapeId(decorationTypeId, decorationShapeId, transformId),
        objectTypeId      : visualObject.objectTypeId,
        objectShapeId     : visualObject.objectShapeId,
        gridX             : visualGridXY.x,
        gridY             : visualGridXY.y,
        playerIndex       : playerIndex,
        themeTypeId       : Tiles_Constants_Common.ThemeTypeId.Normal,
        skinId            : skinId,
        hasFog            : false,
        isHighlighted     : false,
        buffTypeIdList    : [],
    };
}

function _compareVisualPosition(
    a : { readonly visualX: number; readonly visualY: number },
    b : { readonly visualX: number; readonly visualY: number },
): number {
    return (a.visualY - b.visualY) || (a.visualX - b.visualX);
}

function _drawSpriteLayer(
    ctx      : ThumbnailCanvas2DContext,
    layer    : VisualAssets_TileIconLayers.SpriteLayerSpec,
    cellX    : number,
    cellY    : number,
    sprite   : VisualAssets_SpriteManifest.SpriteDescriptor,
    image    : { width: number; height: number },
): void {
    ctx.save();
    if (layer.alpha !== 1) {
        ctx.globalAlpha = layer.alpha;
    }

    ctx.translate(cellX + layer.x, cellY + layer.y);
    if (layer.scaleX !== 1) {
        ctx.scale(layer.scaleX, 1);
    }
    if ((layer.anchorOffsetX !== 0) || (layer.anchorOffsetY !== 0)) {
        ctx.translate(-layer.anchorOffsetX, -layer.anchorOffsetY);
    }

    if (sprite.kind === "sheetFrame") {
        const destX = layer.width != null ? 0 : sprite.offX;
        const destY = layer.height != null ? 0 : sprite.offY;
        const destW = layer.width ?? sprite.w;
        const destH = layer.height ?? sprite.h;
        ctx.drawImage(
            image,
            sprite.x,
            sprite.y,
            sprite.w,
            sprite.h,
            destX,
            destY,
            destW,
            destH,
        );
    } else {
        const destW = layer.width ?? image.width;
        const destH = layer.height ?? image.height;
        ctx.drawImage(
            image,
            0,
            0,
            image.width,
            image.height,
            0,
            0,
            destW,
            destH,
        );
    }

    ctx.restore();
}

function _drawTileLayerKind(
    ctx          : ThumbnailCanvas2DContext,
    tiles        : readonly PositionedTileComposite[],
    kind         : VisualAssets_TileIconLayers.TileSpriteLayerKind,
    gridWidth    : number,
    gridHeight   : number,
    overflowTop  : number,
    imagesByUrl  : ReadonlyMap<string, { width: number; height: number }>,
): void {
    for (const entry of tiles) {
        const cellX = entry.visualX * gridWidth;
        const cellY = overflowTop + entry.visualY * gridHeight;
        for (const layer of entry.composite.layers) {
            if (layer.kind !== kind) {
                continue;
            }
            const sprite = VisualAssets_SpriteManifest.getLoadedSprite(layer.spriteKey);
            if (sprite == null) {
                continue;
            }
            const image = imagesByUrl.get(sprite.imageUrl);
            if (image == null) {
                continue;
            }
            _drawSpriteLayer(ctx, layer, cellX, cellY, sprite, image);
        }
    }
}

function _drawUnitBucket(
    ctx         : ThumbnailCanvas2DContext,
    units       : readonly PositionedUnitComposite[],
    gridWidth   : number,
    gridHeight  : number,
    overflowTop : number,
    imagesByUrl : ReadonlyMap<string, { width: number; height: number }>,
): void {
    for (const entry of units) {
        const cellX = entry.visualX * gridWidth;
        const cellY = overflowTop + entry.visualY * gridHeight;
        for (const layer of entry.composite.layers) {
            const sprite = VisualAssets_SpriteManifest.getLoadedSprite(layer.spriteKey);
            if (sprite == null) {
                continue;
            }
            const image = imagesByUrl.get(sprite.imageUrl);
            if (image == null) {
                continue;
            }
            _drawSpriteLayer(ctx, layer, cellX, cellY, sprite, image);
        }
    }
}

function _drawGridBorders(
    ctx          : ThumbnailCanvas2DContext,
    visualWidth  : number,
    visualHeight : number,
    gridWidth    : number,
    gridHeight   : number,
    overflowTop  : number,
): void {
    const borderWidth  = visualWidth * gridWidth;
    const borderHeight = visualHeight * gridHeight;

    ctx.save();
    ctx.strokeStyle = GRID_BORDER_COLOR;
    ctx.globalAlpha = GRID_BORDER_ALPHA;
    ctx.lineWidth   = 1;

    ctx.beginPath();
    for (let x = 1; x < visualWidth; ++x) {
        const lineX = x * gridWidth;
        ctx.moveTo(lineX, overflowTop);
        ctx.lineTo(lineX, overflowTop + borderHeight);
    }
    for (let y = 1; y < visualHeight; ++y) {
        const lineY = overflowTop + y * gridHeight;
        ctx.moveTo(0, lineY);
        ctx.lineTo(borderWidth, lineY);
    }
    ctx.stroke();
    ctx.restore();
}

async function _renderSceneUncached(
    sceneInput : RenderSceneInput,
    resultKey  : string,
    backend    : ThumbnailRenderBackend,
    generation : number,
): Promise<MapThumbnailResult | null> {
    const {
        mapSize,
        tileDataList,
        unitDataList,
        players,
        gameConfig,
        options,
    } = sceneInput;

    const visualMapSize = Geometries_Utils_BoardViewTransform.getVisualMapSize(mapSize, options.transformId);
    const visualWidth   = visualMapSize.getWidth();
    const visualHeight  = visualMapSize.getHeight();
    if ((visualWidth <= 0) || (visualHeight <= 0)) {
        return null;
    }

    const resCfg     = Helpers_Misc.getExisted(Graphics_Utils.getTextureResolutionConfig(options.resolutionId));
    const gridWidth  = resCfg.gridWidth;
    const gridHeight = resCfg.gridHeight;
    const overflowTop = gridHeight;

    const rawWidth  = visualWidth * gridWidth;
    const rawHeight = visualHeight * gridHeight + overflowTop;

    let effectiveScale = options.scale;
    if (options.maxWidth != null) {
        effectiveScale = Math.min(effectiveScale, options.maxWidth / rawWidth);
    }
    if (options.maxHeight != null) {
        effectiveScale = Math.min(effectiveScale, options.maxHeight / rawHeight);
    }

    const outputWidth  = Math.max(1, Math.round(rawWidth * effectiveScale));
    const outputHeight = Math.max(1, Math.round(rawHeight * effectiveScale));

    const tileContext: VisualAssets_TileIconLayers.TileIconRenderContext = {
        resolutionId       : options.resolutionId,
        version            : options.version,
        tileAnimationTick  : 0,
        stateIndicatorTick : 0,
    };
    const unitContext: VisualAssets_UnitIconLayers.UnitIconRenderContext = {
        resolutionId       : options.resolutionId,
        version            : options.version,
        unitAnimationTick  : 0,
        stateIndicatorTick : 0,
        showFlash          : false,
    };

    const spriteKeySet = new Set<string>();
    const tileEntries  : PositionedTileComposite[] = [];
    for (const tileData of tileDataList) {
        const viewData  = _buildTileViewData(tileData, players, mapSize, options.transformId);
        const composite = VisualAssets_TileIconLayers.buildTileIconComposite(viewData, tileContext);
        for (const layer of composite.layers) {
            spriteKeySet.add(layer.spriteKey);
        }
        tileEntries.push({
            visualX   : viewData.gridX,
            visualY   : viewData.gridY,
            composite : composite,
        });
    }

    const seaUnits    : PositionedUnitComposite[] = [];
    const groundUnits : PositionedUnitComposite[] = [];
    const airUnits    : PositionedUnitComposite[] = [];

    if (options.showUnits && (unitDataList.length > 0)) {
        const loaderUnitIdSet = new Set(Helpers_Collection.getNonNullElements(unitDataList.map(v => v.getLoaderUnitId())));
        for (const unitData of unitDataList) {
            if (unitData.getLoaderUnitId() != null) {
                continue;
            }
            const matchingPlayer = players?.find(v => v.getPlayerIndex() === unitData.getPlayerIndex());
            const unitViewData   = Units_UnitViewData.UnitViewData.generateFromSerialUnit(unitData, gameConfig, matchingPlayer);
            unitViewData.hasLoadedUnits = loaderUnitIdSet.has(unitData.getUnitId());

            const visualGridXY = Geometries_Utils_BoardViewTransform.getVisualGridXY(
                unitViewData.gridX,
                unitViewData.gridY,
                mapSize,
                options.transformId,
            );
            unitViewData.gridX = visualGridXY.x;
            unitViewData.gridY = visualGridXY.y;

            const composite = VisualAssets_UnitIconLayers.buildUnitIconComposite(unitViewData, unitContext);
            for (const layer of composite.layers) {
                spriteKeySet.add(layer.spriteKey);
            }

            const entry: PositionedUnitComposite = {
                visualX   : visualGridXY.x,
                visualY   : visualGridXY.y,
                composite : composite,
            };

            const layerId = gameConfig.getUnitTemplateCfg(unitViewData.unitTypeId)?.getLayer();
            if (layerId === Units_Constants.DisplayLayerId.Sea) {
                seaUnits.push(entry);
            } else if (layerId === Units_Constants.DisplayLayerId.Air) {
                airUnits.push(entry);
            } else if (layerId === Units_Constants.DisplayLayerId.Ground) {
                groundUnits.push(entry);
            } else {
                Logger.warn(`VisualAssets_MapThumbnailRenderer: unknown unit layer "${String(layerId)}" for unitType ${unitViewData.unitTypeId}, defaulting to Ground.`);
                groundUnits.push(entry);
            }
        }
    }

    if (spriteKeySet.size > 0) {
        await VisualAssets_SpriteManifest.preloadSpriteKeys(Array.from(spriteKeySet));
    }

    const imageUrlSet = new Set<string>();
    for (const key of spriteKeySet) {
        const sprite = VisualAssets_SpriteManifest.getLoadedSprite(key);
        if (sprite != null) {
            imageUrlSet.add(sprite.imageUrl);
        }
    }

    const imagesByUrl = new Map<string, { width: number; height: number }>();
    if (imageUrlSet.size > 0) {
        const urls   = Array.from(imageUrlSet);
        const images = await Promise.all(urls.map(url => _loadImageCached(url, backend)));
        for (let i = 0; i < urls.length; ++i) {
            const img = images[i];
            if (img != null) {
                imagesByUrl.set(urls[i], img);
            }
        }
    }

    if (generation !== _cacheGeneration) {
        return null;
    }

    const canvas = backend.createCanvas(outputWidth, outputHeight);
    const ctx    = canvas.getContext("2d");
    if (ctx == null) {
        return null;
    }

    ctx.imageSmoothingEnabled = false;
    if ((options.backgroundHex != null) && (options.backgroundHex.length > 0)) {
        ctx.fillStyle = options.backgroundHex;
        ctx.fillRect(0, 0, outputWidth, outputHeight);
    }

    ctx.save();
    ctx.scale(outputWidth / rawWidth, outputHeight / rawHeight);

    _drawTileLayerKind(ctx, tileEntries, "base", gridWidth, gridHeight, overflowTop, imagesByUrl);
    _drawTileLayerKind(ctx, tileEntries, "decoration", gridWidth, gridHeight, overflowTop, imagesByUrl);
    if (options.showGridBorder) {
        _drawGridBorders(ctx, visualWidth, visualHeight, gridWidth, gridHeight, overflowTop);
    }

    const sortedObjects = [...tileEntries].sort(_compareVisualPosition);
    _drawTileLayerKind(ctx, sortedObjects, "object", gridWidth, gridHeight, overflowTop, imagesByUrl);

    if (options.showUnits) {
        seaUnits.sort(_compareVisualPosition);
        groundUnits.sort(_compareVisualPosition);
        airUnits.sort(_compareVisualPosition);
        _drawUnitBucket(ctx, seaUnits, gridWidth, gridHeight, overflowTop, imagesByUrl);
        _drawUnitBucket(ctx, groundUnits, gridWidth, gridHeight, overflowTop, imagesByUrl);
        _drawUnitBucket(ctx, airUnits, gridWidth, gridHeight, overflowTop, imagesByUrl);
    }

    ctx.restore();

    const blob = await _canvasToBlob(canvas);
    if (blob == null) {
        return null;
    }

    if (generation !== _cacheGeneration) {
        return null;
    }

    const url = backend.createUrl(blob);
    if (generation !== _cacheGeneration) {
        _revokeCachedUrl(backend, url);
        return null;
    }

    return Object.freeze<MapThumbnailResult>({
        key    : resultKey,
        url    : url,
        width  : outputWidth,
        height : outputHeight,
    });
}

function _startOrGetInFlight(
    cacheKey          : string,
    producer          : (resultKey: string, backend: ThumbnailRenderBackend, generation: number) => Promise<MapThumbnailResult | null>,
    hasUnleasedWaiter : boolean,
): InFlightEntry {
    const existing = _inFlight.get(cacheKey);
    if (existing != null) {
        if (hasUnleasedWaiter) {
            existing.hasUnleasedWaiter = true;
        }
        return existing;
    }

    const backend    = _backend;
    const generation = _cacheGeneration;
    const entry: InFlightEntry = {
        promise           : Promise.resolve(null),
        backend           : backend,
        generation        : generation,
        leaseWaiters      : [],
        hasUnleasedWaiter : hasUnleasedWaiter,
    };

    entry.promise = (async (): Promise<MapThumbnailResult | null> => {
        try {
            const result = await producer(cacheKey, backend, generation);
            if ((generation === _cacheGeneration) && (_inFlight.get(cacheKey) === entry)) {
                _inFlight.delete(cacheKey);
            }
            if (result == null) {
                const nullWaiters = entry.leaseWaiters.splice(0);
                for (const waiter of nullWaiters) {
                    waiter.resolve(null);
                }
                return null;
            }
            if (generation !== _cacheGeneration) {
                _revokeCachedUrl(backend, result.url);
                const staleWaiters = entry.leaseWaiters.splice(0);
                for (const waiter of staleWaiters) {
                    waiter.resolve(null);
                }
                return null;
            }

            const waiters = entry.leaseWaiters.splice(0);
            const leases  = waiters.map(() => _createLease(result));
            const stored  = _storeInCache(cacheKey, result, backend);
            if ((!stored) && (leases.length > 0) && (!entry.hasUnleasedWaiter)) {
                _pendingRevokeByUrl.set(result.url, backend);
            }
            for (let i = 0; i < waiters.length; ++i) {
                waiters[i].resolve(leases[i]);
            }
            return result;
        } catch (err) {
            if ((generation === _cacheGeneration) && (_inFlight.get(cacheKey) === entry)) {
                _inFlight.delete(cacheKey);
            }
            const failedWaiters = entry.leaseWaiters.splice(0);
            for (const waiter of failedWaiters) {
                waiter.reject(err);
            }
            throw err;
        } finally {
            if ((generation === _cacheGeneration) && (_inFlight.get(cacheKey) === entry)) {
                _inFlight.delete(cacheKey);
            }
        }
    })();

    _inFlight.set(cacheKey, entry);
    return entry;
}

function _executeWithCache(
    cacheKey : string | null,
    producer : (resultKey: string, backend: ThumbnailRenderBackend, generation: number) => Promise<MapThumbnailResult | null>,
): Promise<MapThumbnailResult | null> {
    const backend    = _backend;
    const generation = _cacheGeneration;

    if (cacheKey == null) {
        return producer("", backend, generation);
    }

    const cached = _cache.get(cacheKey);
    if (cached != null) {
        _touchLruEntry(cacheKey, cached);
        return Promise.resolve(cached);
    }

    return _startOrGetInFlight(cacheKey, producer, true).promise;
}

function _acquireWithCache(
    cacheKey : string | null,
    producer : (resultKey: string, backend: ThumbnailRenderBackend, generation: number) => Promise<MapThumbnailResult | null>,
): Promise<MapThumbnailLease | null> {
    const backend    = _backend;
    const generation = _cacheGeneration;

    if (cacheKey == null) {
        return (async (): Promise<MapThumbnailLease | null> => {
            const result = await producer("", backend, generation);
            if (result == null) {
                return null;
            }
            if (generation !== _cacheGeneration) {
                _revokeCachedUrl(backend, result.url);
                return null;
            }
            _pendingRevokeByUrl.set(result.url, backend);
            return _createLease(result);
        })();
    }

    const cached = _cache.get(cacheKey);
    if (cached != null) {
        _touchLruEntry(cacheKey, cached);
        const lease = _createLease(cached);
        return Promise.resolve(lease);
    }

    const entry = _startOrGetInFlight(cacheKey, producer, false);
    return new Promise<MapThumbnailLease | null>((resolve, reject) => {
        entry.leaseWaiters.push({
            resolve : resolve,
            reject  : reject,
        });
    });
}

async function _resolveWarDataSceneInput(
    warData            : SerialWar,
    showInitialWarData : boolean,
    overridingPlayers  : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>,
    options            : ResolvedRenderOptions,
): Promise<RenderSceneInput | null> {
    const buildDirectWarInput = async (targetWarData: SerialWar): Promise<RenderSceneInput | null> => {
        const configVersion = targetWarData.getSettingsForCommon()?.getConfigVersion();
        if (configVersion == null) {
            return null;
        }
        const gameConfig = await GameConfigs_Provider.getGameConfig(configVersion);
        if (gameConfig == null) {
            return null;
        }
        const field   = targetWarData.getField();
        const tileMap = field?.getTileMap();
        if ((field == null) || (tileMap == null)) {
            return null;
        }
        const mapSize          = AuxiliaryTypes_MapSize.MapSize.createWithSerialTileMap(tileMap);
        const effectivePlayers = overridingPlayers ?? targetWarData.getPlayerManager()?.getPlayers();
        return {
            mapSize      : mapSize,
            tileDataList : tileMap.getTiles(),
            unitDataList : field.getUnitMap()?.getUnits() ?? [],
            players      : effectivePlayers,
            gameConfig   : gameConfig,
            options      : options,
        };
    };

    if (!showInitialWarData) {
        return buildDirectWarInput(warData);
    }

    const settingsForSfw = warData.getSettingsForSfw();
    if (settingsForSfw != null) {
        return buildDirectWarInput(settingsForSfw.getInitialWarData() ?? warData);
    }

    const settingsForMfw = warData.getSettingsForMfw();
    if (settingsForMfw != null) {
        return buildDirectWarInput(settingsForMfw.getInitialWarData() ?? warData);
    }

    const configVersion = warData.getSettingsForCommon()?.getConfigVersion();
    if (configVersion == null) {
        return null;
    }
    const gameConfig = await GameConfigs_Provider.getGameConfig(configVersion);
    if (gameConfig == null) {
        return null;
    }

    const settingsForCaw = warData.getSettingsForCaw();
    if (settingsForCaw != null) {
        const mapRawData = await Campaigns_Mains_Provider.getCampaignMapRawData(
            settingsForCaw.getCampaignId(),
            settingsForCaw.getCampaignMapId(),
        );
        if ((mapRawData == null) || ((mapRawData.getCampaignMapData()?.getRevision() ?? 0) !== settingsForCaw.getCampaignMapRevision())) {
            return null;
        }
        return {
            mapSize      : new AuxiliaryTypes_MapSize.MapSize(mapRawData.getMapWidth(), mapRawData.getMapHeight()),
            tileDataList : mapRawData.getTileDataArray(),
            unitDataList : mapRawData.getUnitDataArray(),
            players      : overridingPlayers,
            gameConfig   : gameConfig,
            options      : options,
        };
    }

    const settingsForRlw = warData.getSettingsForRlw();
    if (settingsForRlw != null) {
        const mapRawData = await RogueLike_Mains_Provider.getLevelMapRawData(
            settingsForRlw.getRlwCampaignId(),
            settingsForRlw.getLevelId(),
        );
        if ((mapRawData == null) || ((mapRawData.getRogueLikeMapData()?.getRevision() ?? 0) !== settingsForRlw.getLevelRevision())) {
            return null;
        }
        return {
            mapSize      : new AuxiliaryTypes_MapSize.MapSize(mapRawData.getMapWidth(), mapRawData.getMapHeight()),
            tileDataList : mapRawData.getTileDataArray(),
            unitDataList : mapRawData.getUnitDataArray(),
            players      : overridingPlayers,
            gameConfig   : gameConfig,
            options      : options,
        };
    }

    const normalMapId = Helpers_ProtoSchema_WarSerialization_SerialWar.getNormalMapId(warData);
    if (normalMapId != null) {
        const mapRawData = await NormalMap_Model_NormalMapModel.getRawData(normalMapId);
        if (mapRawData == null) {
            return null;
        }
        return {
            mapSize      : new AuxiliaryTypes_MapSize.MapSize(mapRawData.getMapWidth(), mapRawData.getMapHeight()),
            tileDataList : mapRawData.getTileDataArray(),
            unitDataList : mapRawData.getUnitDataArray(),
            players      : overridingPlayers,
            gameConfig   : gameConfig,
            options      : options,
        };
    }

    return buildDirectWarInput(warData);
}

export function retainThumbnail(result: Pick<MapThumbnailResult, "url"> | string): () => void {
    const url = typeof result === "string" ? result : result.url;
    if (!url) {
        return () => {
            // no-op for empty URL
        };
    }
    return _retainUrl(url);
}

export function getActiveLeaseCount(url?: string): number {
    if (url !== undefined) {
        return _leaseCountByUrl.get(url) ?? 0;
    }
    let total = 0;
    for (const count of _leaseCountByUrl.values()) {
        total += count;
    }
    return total;
}

export function renderMapRawDataThumbnail(
    mapRawData         : MapRawData,
    gameConfig         : GameConfigs_GameConfig.GameConfig,
    overridingPlayers? : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>,
    options?           : MapThumbnailOptions,
): Promise<MapThumbnailResult | null> {
    const resolvedOptions = _resolveOptions(options);
    const cacheKey        = _buildMapRawDataCacheKey(mapRawData, overridingPlayers, resolvedOptions, options?.cacheKey);
    const sceneInput      : RenderSceneInput = {
        mapSize      : new AuxiliaryTypes_MapSize.MapSize(mapRawData.getMapWidth(), mapRawData.getMapHeight()),
        tileDataList : mapRawData.getTileDataArray(),
        unitDataList : mapRawData.getUnitDataArray(),
        players      : overridingPlayers,
        gameConfig   : gameConfig,
        options      : resolvedOptions,
    };

    return _executeWithCache(
        cacheKey,
        (resultKey, backend, generation) => _renderSceneUncached(sceneInput, resultKey, backend, generation),
    );
}

export function acquireMapRawDataThumbnail(
    mapRawData         : MapRawData,
    gameConfig         : GameConfigs_GameConfig.GameConfig,
    overridingPlayers? : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>,
    options?           : MapThumbnailOptions,
): Promise<MapThumbnailLease | null> {
    const resolvedOptions = _resolveOptions(options);
    const cacheKey        = _buildMapRawDataCacheKey(mapRawData, overridingPlayers, resolvedOptions, options?.cacheKey);
    const sceneInput      : RenderSceneInput = {
        mapSize      : new AuxiliaryTypes_MapSize.MapSize(mapRawData.getMapWidth(), mapRawData.getMapHeight()),
        tileDataList : mapRawData.getTileDataArray(),
        unitDataList : mapRawData.getUnitDataArray(),
        players      : overridingPlayers,
        gameConfig   : gameConfig,
        options      : resolvedOptions,
    };

    return _acquireWithCache(
        cacheKey,
        (resultKey, backend, generation) => _renderSceneUncached(sceneInput, resultKey, backend, generation),
    );
}

export function renderWarDataThumbnail(
    warData            : SerialWar,
    showInitialWarData : boolean,
    overridingPlayers? : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>,
    options?           : MapThumbnailOptions,
): Promise<MapThumbnailResult | null> {
    const resolvedOptions = _resolveOptions(options);
    const cacheKey        = _buildWarDataCacheKey(warData, showInitialWarData, overridingPlayers, resolvedOptions, options?.cacheKey);

    return _executeWithCache(
        cacheKey,
        async (resultKey, backend, generation) => {
            const sceneInput = await _resolveWarDataSceneInput(warData, showInitialWarData, overridingPlayers, resolvedOptions);
            if ((sceneInput == null) || (generation !== _cacheGeneration)) {
                return null;
            }
            return _renderSceneUncached(sceneInput, resultKey, backend, generation);
        },
    );
}

export function acquireWarDataThumbnail(
    warData            : SerialWar,
    showInitialWarData : boolean,
    overridingPlayers? : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>,
    options?           : MapThumbnailOptions,
): Promise<MapThumbnailLease | null> {
    const resolvedOptions = _resolveOptions(options);
    const cacheKey        = _buildWarDataCacheKey(warData, showInitialWarData, overridingPlayers, resolvedOptions, options?.cacheKey);

    return _acquireWithCache(
        cacheKey,
        async (resultKey, backend, generation) => {
            const sceneInput = await _resolveWarDataSceneInput(warData, showInitialWarData, overridingPlayers, resolvedOptions);
            if ((sceneInput == null) || (generation !== _cacheGeneration)) {
                return null;
            }
            return _renderSceneUncached(sceneInput, resultKey, backend, generation);
        },
    );
}

export function clearCache(): void {
    const backend = _backend;
    ++_cacheGeneration;
    const entries = Array.from(_cache.values());
    _cache.clear();
    _inFlight.clear();
    for (const entry of entries) {
        _scheduleOrRevokeUrl(backend, entry.url);
    }
}

export function setMaxCacheEntries(maxEntries: number): void {
    const normalized = Number.isFinite(maxEntries) ? Math.max(0, Math.floor(maxEntries)) : 0;
    _maxCacheEntries = normalized;
    _evictExcessEntries();
}

export function getCacheStats(): { readonly size: number; readonly maxEntries: number } {
    return Object.freeze({
        size       : _cache.size,
        maxEntries : _maxCacheEntries,
    });
}

export function setBackendForTest(backend: ThumbnailRenderBackend | null): void {
    clearCache();
    _clearImageCache();
    _backend = backend ?? _defaultBackend;
}

export function resetForTest(): void {
    clearCache();
    _clearImageCache();
    ++_leaseResetGeneration;
    _leaseCountByUrl.clear();
    const pending = Array.from(_pendingRevokeByUrl.entries());
    _pendingRevokeByUrl.clear();
    for (const [url, pendingBackend] of pending) {
        _revokeCachedUrl(pendingBackend, url);
    }
    _backend         = _defaultBackend;
    _maxCacheEntries = DEFAULT_MAX_CACHE_ENTRIES;
}
