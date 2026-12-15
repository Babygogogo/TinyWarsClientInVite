import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import {
    ForceSkins_Constants,
    Graphics_Constants,
    Graphics_Utils,
    Helpers_ImageSource,
    Tiles_Constants_Common,
    Units_Constants,
    Users_Model,
    type GameConfigs_GameConfig,
} from "../../internal.ts";

export interface GameSpriteFrame {
    x        : number;
    y        : number;
    w        : number;
    h        : number;
    offX?    : number;
    offY?    : number;
    sourceW? : number;
    sourceH? : number;
}

interface RawSpriteAtlasJson {
    frames : Record<string, GameSpriteFrame>;
    meta?  : {
        sheetsize? : string;
    };
}

export interface LoadedGameAtlas {
    imgUrl : string;
    imgEl  : HTMLImageElement;
    frames : Record<string, GameSpriteFrame>;
    sheetW : number;
    sheetH : number;
}

const atlasJsonLoaders = import.meta.glob("../../assets/resource/assets/texture/**/*.json");
const atlasImgLoaders  = import.meta.glob("../../assets/resource/assets/texture/**/*.webp", { import : "default" });

const _loadedAtlasCache  = new Map<string, LoadedGameAtlas | null>();
const _pendingAtlasLoads = new Map<string, Promise<LoadedGameAtlas | null>>();

function getJsonLoaderKey(atlasKey: string): string {
    return `../../assets/resource/assets/texture/${atlasKey}.json`;
}

function getImgLoaderKey(atlasKey: string): string {
    return `../../assets/resource/assets/texture/${atlasKey}.webp`;
}

export function resolveAtlasKeyForFrame(frameKey: string): string | null {
    if (!frameKey) {
        return null;
    }
    if (/^coBust\d{4}$/.test(frameKey)) {
        return `co/${frameKey}`;
    }
    if (frameKey.startsWith("coEye") || frameKey.startsWith("coHead")) {
        return "co/coHead";
    }
    {
        const match = /^tileBase_(res\d{2}_ver\d{2})_/.exec(frameKey);
        if (match) {
            return `tileBase/tileBase_${match[1]}`;
        }
    }
    {
        const match = /^tileDecoration_(res\d{2}_ver\d{2})_/.exec(frameKey);
        if (match) {
            return `tileDecoration/tileDecoration_${match[1]}`;
        }
    }
    {
        const match = /^(?:tileObject|tileBuff)_(res\d{2}_ver\d{2})_/.exec(frameKey);
        if (match) {
            return `tileObject/tileObject_${match[1]}`;
        }
    }
    {
        const match = /^(?:unit|unitHp|unitState|unitPromotion|unitBuff)_(res\d{2}_ver\d{2})_/.exec(frameKey);
        if (match) {
            return `unit/unit_${match[1]}`;
        }
    }
    {
        const match = /^(?:gridMark|grid|cursorAim|cursorArea|cursorCorner|movePath)_(res\d{2})(?:_|$)/.exec(frameKey);
        if (match) {
            return `common/grid_${match[1]}`;
        }
    }
    if (frameKey.startsWith("uncompressed")) {
        return "common/uncompressed";
    }
    if (frameKey.startsWith("medal")) {
        return "common/medal";
    }
    if (frameKey.startsWith("userAvatar")) {
        return "common/userAvatar";
    }
    if (frameKey.startsWith("tutorial")) {
        return "common/tutorial";
    }
    if (frameKey.startsWith("common") || frameKey.startsWith("c08_")) {
        return "common/common2";
    }
    return "common/common";
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = err => reject(err);
        img.src = src;
    });
}

export function getCachedGameAtlas(atlasKey: string): LoadedGameAtlas | null | undefined {
    return _loadedAtlasCache.get(atlasKey);
}

export async function loadGameAtlas(atlasKey: string): Promise<LoadedGameAtlas | null> {
    if (_loadedAtlasCache.has(atlasKey)) {
        return _loadedAtlasCache.get(atlasKey) ?? null;
    }
    const existing = _pendingAtlasLoads.get(atlasKey);
    if (existing) {
        return existing;
    }

    const promise = (async (): Promise<LoadedGameAtlas | null> => {
        const jsonLoader = atlasJsonLoaders[getJsonLoaderKey(atlasKey)];
        const imgLoader  = atlasImgLoaders[getImgLoaderKey(atlasKey)];
        if (!jsonLoader || !imgLoader) {
            _loadedAtlasCache.set(atlasKey, null);
            return null;
        }
        try {
            const [rawJsonMod, imgUrl] = await Promise.all([
                jsonLoader() as Promise<RawSpriteAtlasJson | { default : RawSpriteAtlasJson }>,
                imgLoader() as Promise<string>,
            ]);
            const rawJson = ("default" in rawJsonMod ? rawJsonMod.default : rawJsonMod) as RawSpriteAtlasJson;
            const imgEl   = await loadHtmlImage(imgUrl);
            let sheetW    = imgEl.naturalWidth;
            let sheetH    = imgEl.naturalHeight;
            const sheetSize = rawJson.meta?.sheetsize;
            if (sheetSize) {
                const [wStr, hStr] = sheetSize.split("x");
                const parsedW      = Number(wStr);
                const parsedH      = Number(hStr);
                if (parsedW > 0 && parsedH > 0) {
                    sheetW = parsedW;
                    sheetH = parsedH;
                }
            }
            const loaded: LoadedGameAtlas = {
                imgUrl : imgUrl,
                imgEl  : imgEl,
                frames : rawJson.frames ?? {},
                sheetW : sheetW,
                sheetH : sheetH,
            };
            _loadedAtlasCache.set(atlasKey, loaded);
            return loaded;
        } catch {
            _loadedAtlasCache.set(atlasKey, null);
            return null;
        } finally {
            _pendingAtlasLoads.delete(atlasKey);
        }
    })();

    _pendingAtlasLoads.set(atlasKey, promise);
    return promise;
}

export function useGameAtlasFrame(frameKey: string | null | undefined): {
    atlas : LoadedGameAtlas | null;
    frame : GameSpriteFrame | null;
} {
    const atlasKey = frameKey ? resolveAtlasKeyForFrame(frameKey) : null;
    const [atlas, setAtlas] = useState<LoadedGameAtlas | null>(() => {
        if (!atlasKey) {
            return null;
        }
        return _loadedAtlasCache.get(atlasKey) ?? null;
    });

    useEffect(() => {
        if (!atlasKey) {
            setAtlas(null);
            return;
        }
        const cached = _loadedAtlasCache.get(atlasKey);
        if (cached !== undefined) {
            setAtlas(cached);
            return;
        }
        let cancelled = false;
        void loadGameAtlas(atlasKey).then(loaded => {
            if (!cancelled) {
                setAtlas(loaded);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [atlasKey]);

    const frame = (atlas && frameKey) ? (atlas.frames[frameKey] ?? null) : null;
    return { atlas : atlas, frame : frame };
}

export interface GameSpriteProps {
    frameKey    : string | null | undefined;
    size?       : number;
    width?      : number;
    height?     : number;
    flipX?      : boolean;
    pixelated?  : boolean;
    className?  : string;
    style?      : CSSProperties;
    alt?        : string;
}

export function GameSprite({
    frameKey,
    size,
    width,
    height,
    flipX = false,
    pixelated = false,
    className = "",
    style,
    alt,
}: GameSpriteProps): ReactNode {
    const { atlas, frame } = useGameAtlasFrame(frameKey);

    if (!frameKey || !atlas || !frame) {
        return (
            <div
                aria-label={alt}
                className={`inline-flex shrink-0 items-center justify-center ${className}`}
                style={{
                    width  : width ?? size ?? 24,
                    height : height ?? size ?? 24,
                    ...style,
                }}
            />
        );
    }

    const sourceW = frame.sourceW ?? frame.w;
    const sourceH = frame.sourceH ?? frame.h;
    const offX    = frame.offX ?? 0;
    const offY    = frame.offY ?? 0;

    const targetW = width ?? size ?? sourceW;
    const targetH = height ?? (size != null ? Math.round((size * sourceH) / Math.max(1, sourceW)) : sourceH);
    const scale   = Math.min(targetW / Math.max(1, sourceW), targetH / Math.max(1, sourceH));
    const drawW   = sourceW * scale;
    const drawH   = sourceH * scale;

    return (
        <div
            role={alt ? "img" : undefined}
            aria-label={alt}
            className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden select-none ${className}`}
            style={{
                width  : targetW,
                height : targetH,
                ...style,
            }}
        >
            <div
                style={{
                    position   : "relative",
                    width      : drawW,
                    height     : drawH,
                    flexShrink : 0,
                    transform  : flipX ? "scaleX(-1)" : undefined,
                }}
            >
                <div
                    style={{
                        position        : "absolute",
                        left            : 0,
                        top             : 0,
                        width           : sourceW,
                        height          : sourceH,
                        transform       : `scale(${scale})`,
                        transformOrigin : "top left",
                    }}
                >
                    <div
                        style={{
                            position           : "absolute",
                            left               : offX,
                            top                : offY,
                            width              : frame.w,
                            height             : frame.h,
                            backgroundImage    : `url(${atlas.imgUrl})`,
                            backgroundRepeat   : "no-repeat",
                            backgroundSize     : `${atlas.sheetW}px ${atlas.sheetH}px`,
                            backgroundPosition : `-${frame.x}px -${frame.y}px`,
                            imageRendering     : pixelated ? "pixelated" : undefined,
                        }}
                    />
                </div>
            </div>
        </div>
    );
}

export function CoBustImage({
    gameConfig,
    coId,
    width = 210,
    height,
    className = "",
    style,
}: {
    gameConfig : GameConfigs_GameConfig.GameConfig;
    coId       : number;
    width?     : number;
    height?    : number;
    className? : string;
    style?     : CSSProperties;
}): ReactNode {
    const frameKey = Helpers_ImageSource.getCoBust(gameConfig, coId);
    const name     = gameConfig.getCoBasicCfg(coId)?.getName() ?? undefined;
    return (
        <GameSprite
            frameKey={frameKey}
            width={width}
            height={height}
            className={className}
            style={style}
            alt={name}
        />
    );
}

const SKIN_SWATCH_COLORS: Record<number, string> = {
    0 : "#64748b",
    1 : "#ef4444",
    2 : "#3b82f6",
    3 : "#eab308",
    4 : "#22c55e",
    5 : "#475569",
    6 : "#a855f7",
    7 : "#ec4899",
    8 : "#06b6d4",
};

export function getSkinDisplayColor(skinId: number): string {
    return SKIN_SWATCH_COLORS[skinId] ?? "#94a3b8";
}

export function CoEyeImage({
    gameConfig,
    coId,
    isAlive = true,
    skinId,
    forceBgByCoId = true,
    width = 64,
    height,
    className = "",
}: {
    gameConfig     : GameConfigs_GameConfig.GameConfig;
    coId           : number;
    isAlive?       : boolean;
    skinId?        : number;
    forceBgByCoId? : boolean;
    width?         : number;
    height?        : number;
    className?     : string;
}): ReactNode {
    const eyeFrame = Helpers_ImageSource.getCoEye(gameConfig, coId, isAlive);
    const bgFrame  = skinId != null && skinId > 0
        ? Helpers_ImageSource.getCoEyeBackground(skinId)
        : (forceBgByCoId ? Helpers_ImageSource.getCoEyeBackgroundByCoId(gameConfig, coId) : null);

    const targetH = height ?? Math.round(width * 0.45);
    return (
        <div
            className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden ${className}`}
            style={{ width : width, height : targetH }}
        >
            {bgFrame && (
                <GameSprite
                    frameKey={bgFrame}
                    width={width}
                    height={targetH}
                    className="pointer-events-none absolute inset-0 opacity-85"
                />
            )}
            <GameSprite
                frameKey={eyeFrame}
                width={width}
                height={targetH}
                className="relative"
                alt={gameConfig.getCoBasicCfg(coId)?.getName() ?? undefined}
            />
        </div>
    );
}

export function CoHeadImage({
    gameConfig,
    coId,
    size = 44,
    showForceBg = true,
    className = "",
}: {
    gameConfig   : GameConfigs_GameConfig.GameConfig;
    coId         : number;
    size?        : number;
    showForceBg? : boolean;
    className?   : string;
}): ReactNode {
    const headFrame = Helpers_ImageSource.getCoHead(gameConfig, coId);
    const bgFrame   = showForceBg ? Helpers_ImageSource.getCoHeadBackgroundByCoId(gameConfig, coId) : null;
    return (
        <div
            className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden ${className}`}
            style={{ width : size, height : size }}
        >
            {bgFrame && (
                <GameSprite
                    frameKey={bgFrame}
                    width={size}
                    height={size}
                    className="pointer-events-none absolute inset-0"
                />
            )}
            <GameSprite
                frameKey={headFrame}
                size={size}
                className="relative"
                alt={gameConfig.getCoBasicCfg(coId)?.getName() ?? undefined}
            />
        </div>
    );
}

export function SkinCircleIcon({
    skinId,
    isSelected = true,
    size = 24,
    className = "",
}: {
    skinId      : number;
    isSelected? : boolean;
    size?       : number;
    className?  : string;
}): ReactNode {
    const frameKey = Helpers_ImageSource.getSkinCircle(skinId, isSelected);
    if (!frameKey) {
        return (
            <span
                className={`inline-block shrink-0 rounded-full border ${className}`}
                style={{
                    width           : size,
                    height          : size,
                    backgroundColor : getSkinDisplayColor(skinId),
                    borderColor     : "var(--tw-border-strong)",
                }}
            />
        );
    }
    return <GameSprite frameKey={frameKey} size={size} pixelated={true} className={className} />;
}

export function UnitSprite({
    unitTypeId,
    skinId,
    playerIndex = 1,
    isDark = false,
    size = 32,
    className = "",
}: {
    unitTypeId   : number;
    skinId       : number;
    playerIndex? : number;
    isDark?      : boolean;
    size?        : number;
    className?   : string;
}): ReactNode {
    const version  = Users_Model.getSelfSettingsTextureVersion();
    const frameKey = Helpers_ImageSource.getUnit({
        version       : version,
        skinId        : skinId,
        unitTypeId    : unitTypeId,
        isDark        : isDark,
        animationType : Units_Constants.AnimationTypeId.Stand,
        tickCount     : 0,
    });
    return (
        <GameSprite
            frameKey={frameKey}
            size={size}
            flipX={playerIndex % 2 === 0}
            pixelated={true}
            className={className}
        />
    );
}

export function TileSprite({
    baseTypeId = -1,
    baseShapeId = 0,
    decorationTypeId = -1,
    decorationShapeId = 0,
    objectTypeId = -1,
    objectShapeId = 0,
    skinId = ForceSkins_Constants.SkinId.Neutral,
    themeTypeId = Tiles_Constants_Common.ThemeTypeId.Normal,
    isDark = false,
    size = 32,
    className = "",
}: {
    baseTypeId?        : number;
    baseShapeId?       : number;
    decorationTypeId?  : number;
    decorationShapeId? : number;
    objectTypeId?      : number;
    objectShapeId?     : number;
    skinId?            : number;
    themeTypeId?       : number;
    isDark?            : boolean;
    size?              : number;
    className?         : string;
}): ReactNode {
    const version   = Users_Model.getSelfSettingsTextureVersion();
    const resCfg    = Graphics_Utils.getCurrentTextureResolutionConfig();
    const gridW     = resCfg.gridWidth;
    const gridH     = resCfg.gridHeight;
    const scale     = size / Math.max(1, gridW);
    const hasBase   = baseTypeId > 0 && baseShapeId >= 0;
    const hasDeco   = decorationTypeId > 0 && decorationShapeId >= 0;
    const hasObj    = objectTypeId >= 0 && objectShapeId >= 0 && !(objectTypeId === 0 && objectShapeId === 0);

    const baseKey = hasBase
        ? Helpers_ImageSource.getTileBase({
            version   : version,
            themeType : themeTypeId,
            skinId    : ForceSkins_Constants.SkinId.Neutral,
            baseType  : baseTypeId,
            isDark    : isDark,
            shapeId   : baseShapeId,
            tickCount : 0,
        })
        : null;
    const decoKey = hasDeco
        ? Helpers_ImageSource.getTileDecoration({
            version            : version,
            themeType          : themeTypeId,
            skinId             : ForceSkins_Constants.SkinId.Neutral,
            tileDecorationType : decorationTypeId,
            isDark             : isDark,
            shapeId            : decorationShapeId,
            tickCount          : 0,
        })
        : null;
    const objKey = hasObj
        ? Helpers_ImageSource.getTileObject({
            version    : version,
            themeType  : themeTypeId,
            skinId     : skinId,
            objectType : objectTypeId,
            isDark     : isDark,
            shapeId    : objectShapeId,
            tickCount  : 0,
        })
        : null;

    const totalH = Math.round(size * 1.5);
    const cellH  = Math.round(gridH * scale);
    const objH   = Math.round(gridH * 2 * scale);

    return (
        <div
            className={`relative inline-block shrink-0 overflow-hidden select-none ${className}`}
            style={{ width : size, height : totalH }}
        >
            {baseKey && (
                <div className="absolute bottom-0 left-0" style={{ width : size, height : cellH }}>
                    <GameSprite frameKey={baseKey} width={size} height={cellH} pixelated={true} />
                </div>
            )}
            {decoKey && (
                <div className="absolute bottom-0 left-0" style={{ width : size, height : cellH }}>
                    <GameSprite frameKey={decoKey} width={size} height={cellH} pixelated={true} />
                </div>
            )}
            {objKey && (
                <div className="absolute bottom-0 left-0" style={{ width : size, height : objH }}>
                    <GameSprite frameKey={objKey} width={size} height={objH} pixelated={true} />
                </div>
            )}
        </div>
    );
}
