import { useEffect, useRef, useState, type ReactNode } from "react";
import {
    AuxiliaryTypes_MapSize,
    Campaigns_Mains_Provider,
    ForceSkins_Constants,
    ForceSkins_Utils,
    GameConfigs_Provider,
    GameVersions_Utils,
    Geometries_Constants,
    Geometries_Utils_BoardViewTransform,
    Graphics_Utils,
    Helpers_Collection,
    Helpers_ImageSource,
    Helpers_Misc,
    Helpers_ProtoSchema_WarSerialization_SerialWar,
    Helpers_Text,
    NormalMap_Model_NormalMapModel,
    RogueLike_Mains_Provider,
    Tiles_Constants_Common,
    Units_Constants,
    Units_UnitViewData,
    Users_Model,
    type AuxiliaryTypes_AuxiliaryTypes,
    type GameConfigs_GameConfig,
} from "../../internal.ts";
import type { MapRawData } from "../../proto/schema/CommonProto/Map/MapRawData.ts";
import type { SerialPlayer } from "../../proto/schema/CommonProto/WarSerialization/SerialPlayer.ts";
import type { SerialTile } from "../../proto/schema/CommonProto/WarSerialization/SerialTile.ts";
import type { SerialUnit } from "../../proto/schema/CommonProto/WarSerialization/SerialUnit.ts";
import type { SerialWar } from "../../proto/schema/CommonProto/WarSerialization/SerialWar.ts";
import { useNotify } from "../hooks/useNotify.tsx";
import { loadGameAtlas, type LoadedGameAtlas } from "./GameSprites.tsx";

export interface MiniMapCanvasProps {
    mapInfo? : {
        mapRawData        : MapRawData;
        gameConfig        : GameConfigs_GameConfig.GameConfig;
        overridingPlayers : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
    } | null;
    warInfo? : {
        warData            : SerialWar;
        showInitialWarData : boolean;
        overridingPlayers  : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
    } | null;
    boardViewTransformId? : Geometries_Constants.BoardViewTransformId;
    interactive?          : boolean;
    showGridBorder?       : boolean;
    className?            : string;
    onClick?              : () => void;
    emptyText?            : string;
}

interface ResolvedMapSnapshot {
    mapSize    : AuxiliaryTypes_MapSize.MapSize;
    tiles      : SerialTile[];
    units      : SerialUnit[];
    players    : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
    gameConfig : GameConfigs_GameConfig.GameConfig;
}

interface LoadedRenderAtlases {
    tileBase       : LoadedGameAtlas | null;
    tileDecoration : LoadedGameAtlas | null;
    tileObject     : LoadedGameAtlas | null;
    unit           : LoadedGameAtlas | null;
}

async function resolveSnapshotFromWarData(
    warData: SerialWar,
    showInitialWarData: boolean,
    overridingPlayers: AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>,
): Promise<ResolvedMapSnapshot | null> {
    if (showInitialWarData) {
        const sfwInit = warData.getSettingsForSfw()?.getInitialWarData();
        if (sfwInit) {
            return resolveSnapshotFromWarData(sfwInit, false, overridingPlayers);
        }
        const mfwInit = warData.getSettingsForMfw()?.getInitialWarData();
        if (mfwInit) {
            return resolveSnapshotFromWarData(mfwInit, false, overridingPlayers);
        }

        const cfgVer     = Helpers_Misc.getExisted(warData.getSettingsForCommon()?.getConfigVersion());
        const gameConfig = await GameConfigs_Provider.getGameConfig(cfgVer);

        const settingsForCaw = warData.getSettingsForCaw();
        if (settingsForCaw) {
            const mapRawData = await Campaigns_Mains_Provider.getCampaignMapRawData(
                settingsForCaw.getCampaignId(),
                settingsForCaw.getCampaignMapId(),
            );
            if (mapRawData && ((mapRawData.getCampaignMapData()?.getRevision() ?? 0) === settingsForCaw.getCampaignMapRevision())) {
                return {
                    mapSize    : new AuxiliaryTypes_MapSize.MapSize(mapRawData.getMapWidth(), mapRawData.getMapHeight()),
                    tiles      : mapRawData.getTileDataArray(),
                    units      : mapRawData.getUnitDataArray(),
                    players    : overridingPlayers,
                    gameConfig : gameConfig,
                };
            }
            return null;
        }

        const settingsForRlw = warData.getSettingsForRlw();
        if (settingsForRlw) {
            const mapRawData = await RogueLike_Mains_Provider.getLevelMapRawData(
                settingsForRlw.getRlwCampaignId(),
                settingsForRlw.getLevelId(),
            );
            if (mapRawData && ((mapRawData.getRogueLikeMapData()?.getRevision() ?? 0) === settingsForRlw.getLevelRevision())) {
                return {
                    mapSize    : new AuxiliaryTypes_MapSize.MapSize(mapRawData.getMapWidth(), mapRawData.getMapHeight()),
                    tiles      : mapRawData.getTileDataArray(),
                    units      : mapRawData.getUnitDataArray(),
                    players    : overridingPlayers,
                    gameConfig : gameConfig,
                };
            }
            return null;
        }

        const normalMapId = Helpers_ProtoSchema_WarSerialization_SerialWar.getNormalMapId(warData);
        if (normalMapId != null) {
            const mapRawData = await NormalMap_Model_NormalMapModel.getRawData(normalMapId);
            if (!mapRawData) {
                return null;
            }
            return {
                mapSize    : new AuxiliaryTypes_MapSize.MapSize(mapRawData.getMapWidth(), mapRawData.getMapHeight()),
                tiles      : mapRawData.getTileDataArray(),
                units      : mapRawData.getUnitDataArray(),
                players    : overridingPlayers,
                gameConfig : gameConfig,
            };
        }
    }

    const cfgVer     = Helpers_Misc.getExisted(warData.getSettingsForCommon()?.getConfigVersion());
    const gameConfig = await GameConfigs_Provider.getGameConfig(cfgVer);
    const field      = warData.getField();
    const tileMap    = field?.getTileMap();
    if (!field || !tileMap) {
        return null;
    }

    return {
        mapSize    : AuxiliaryTypes_MapSize.MapSize.createWithSerialTileMap(tileMap),
        tiles      : tileMap.getTiles(),
        units      : field.getUnitMap()?.getUnits() ?? [],
        players    : overridingPlayers ?? warData.getPlayerManager()?.getPlayers(),
        gameConfig : gameConfig,
    };
}

function drawAtlasFrame(
    ctx     : CanvasRenderingContext2D,
    atlas   : LoadedGameAtlas | null,
    key     : string,
    destX   : number,
    destY   : number,
    flipX   = false,
    anchorX = 0,
): void {
    if (!atlas || !key) {
        return;
    }
    const frame = atlas.frames[key];
    if (!frame) {
        return;
    }
    const offX = frame.offX ?? 0;
    const offY = frame.offY ?? 0;

    if (!flipX) {
        ctx.drawImage(
            atlas.imgEl,
            frame.x,
            frame.y,
            frame.w,
            frame.h,
            destX + offX,
            destY + offY,
            frame.w,
            frame.h,
        );
        return;
    }

    ctx.save();
    ctx.translate(anchorX, 0);
    ctx.scale(-1, 1);
    ctx.translate(-anchorX, 0);
    ctx.drawImage(
        atlas.imgEl,
        frame.x,
        frame.y,
        frame.w,
        frame.h,
        destX + offX,
        destY + offY,
        frame.w,
        frame.h,
    );
    ctx.restore();
}

export function MiniMapCanvas({
    mapInfo,
    warInfo,
    boardViewTransformId = Geometries_Constants.BoardViewTransformId.Identity,
    interactive = false,
    showGridBorder,
    className = "",
    onClick,
    emptyText = "----",
}: MiniMapCanvasProps): ReactNode {
    const containerRef                    = useRef<HTMLDivElement | null>(null);
    const canvasRef                       = useRef<HTMLCanvasElement | null>(null);
    const [snapshot, setSnapshot]         = useState<ResolvedMapSnapshot | null>(null);
    const [atlases, setAtlases]           = useState<LoadedRenderAtlases | null>(null);
    const [gridSettingRev, setGridRev]    = useState(0);
    const [viewState, setViewState]       = useState({ scale : 1, panX : 0, panY : 0 });
    const dragRef                         = useRef<{ active : boolean; moved : boolean; lastX : number; lastY : number }>({
        active : false,
        moved  : false,
        lastX  : 0,
        lastY  : 0,
    });

    useNotify("UserSettingsIsShowGridBorderChanged", () => {
        setGridRev(v => v + 1);
    });

    // Reset pan/zoom when map changes
    useEffect(() => {
        setViewState({ scale : 1, panX : 0, panY : 0 });
    }, [mapInfo?.mapRawData, warInfo?.warData, boardViewTransformId]);

    // Resolve snapshot from mapInfo or warInfo
    useEffect(() => {
        let cancelled = false;
        if (mapInfo) {
            const raw = mapInfo.mapRawData;
            setSnapshot({
                mapSize    : new AuxiliaryTypes_MapSize.MapSize(raw.getMapWidth(), raw.getMapHeight()),
                tiles      : raw.getTileDataArray(),
                units      : raw.getUnitDataArray(),
                players    : mapInfo.overridingPlayers,
                gameConfig : mapInfo.gameConfig,
            });
            return;
        }
        if (warInfo) {
            void resolveSnapshotFromWarData(
                warInfo.warData,
                warInfo.showInitialWarData,
                warInfo.overridingPlayers,
            ).then(res => {
                if (!cancelled) {
                    setSnapshot(res);
                }
            });
            return () => {
                cancelled = true;
            };
        }
        setSnapshot(null);
        return;
    }, [mapInfo, warInfo]);

    // Load required texture atlases
    const version = Users_Model.getSelfSettingsTextureVersion();
    const resType = GameVersions_Utils.getCurrentGameEssentialConfig().textureResolutionTypeId;
    useEffect(() => {
        let cancelled = false;
        const suffix  = `res${Helpers_Text.getNumText(resType)}_ver${Helpers_Text.getNumText(version)}`;
        void Promise.all([
            loadGameAtlas(`tileBase/tileBase_${suffix}`),
            loadGameAtlas(`tileDecoration/tileDecoration_${suffix}`),
            loadGameAtlas(`tileObject/tileObject_${suffix}`),
            loadGameAtlas(`unit/unit_${suffix}`),
        ]).then(([tileBase, tileDecoration, tileObject, unit]) => {
            if (!cancelled) {
                setAtlases({
                    tileBase       : tileBase,
                    tileDecoration : tileDecoration,
                    tileObject     : tileObject,
                    unit           : unit,
                });
            }
        });
        return () => {
            cancelled = true;
        };
    }, [resType, version]);

    // Draw map onto canvas
    useEffect(() => {
        const container = containerRef.current;
        const canvas    = canvasRef.current;
        if (!container || !canvas || !snapshot || !atlases) {
            return;
        }

        const render = (): void => {
            const rect = container.getBoundingClientRect();
            const cssW = Math.max(1, Math.floor(rect.width));
            const cssH = Math.max(1, Math.floor(rect.height));
            const dpr  = Math.max(1, window.devicePixelRatio || 1);

            if (canvas.width !== Math.floor(cssW * dpr) || canvas.height !== Math.floor(cssH * dpr)) {
                canvas.width  = Math.floor(cssW * dpr);
                canvas.height = Math.floor(cssH * dpr);
            }

            const ctx = canvas.getContext("2d");
            if (!ctx) {
                return;
            }
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, cssW, cssH);
            ctx.imageSmoothingEnabled = false;

            const resCfg        = Graphics_Utils.getCurrentTextureResolutionConfig();
            const gridW         = resCfg.gridWidth;
            const gridH         = resCfg.gridHeight;
            const visualMapSize = Geometries_Utils_BoardViewTransform.getVisualMapSize(snapshot.mapSize, boardViewTransformId);
            const mapPixelW     = Math.max(1, visualMapSize.getWidth() * gridW);
            const mapPixelH     = Math.max(1, visualMapSize.getHeight() * gridH);
            const padTop        = gridH; // extra headroom for tall objects on row 0

            const fitScale = Math.min(
                (cssW - 12) / mapPixelW,
                (cssH - 12) / (mapPixelH + padTop * 0.4),
            );
            const finalScale = Math.max(0.1, fitScale * viewState.scale);
            const drawW      = mapPixelW * finalScale;
            const drawH      = mapPixelH * finalScale;
            const originX    = (cssW - drawW) / 2 + viewState.panX;
            const originY    = (cssH - drawH) / 2 + viewState.panY + (padTop * 0.2 * finalScale);

            ctx.save();
            ctx.translate(originX, originY);
            ctx.scale(finalScale, finalScale);
            ctx.imageSmoothingEnabled = false;

            const skinByPlayer = new Map<number, number>();
            if (snapshot.players) {
                for (const p of snapshot.players) {
                    const pIdx = p.getPlayerIndex();
                    const sId  = p.getUnitAndTileSkinId();
                    if (pIdx != null && sId != null) {
                        skinByPlayer.set(pIdx, sId);
                    }
                }
            }

            interface TransformedTile {
                vx                : number;
                vy                : number;
                baseTypeId        : number;
                baseShapeId       : number;
                decorationTypeId  : number;
                decorationShapeId : number;
                objectTypeId      : number;
                objectShapeId     : number;
                skinId            : number;
            }

            const transformedTiles: TransformedTile[] = snapshot.tiles.map(t => {
                const gx           = t.getGridIndex()?.getX() ?? 0;
                const gy           = t.getGridIndex()?.getY() ?? 0;
                const baseTypeId   = t.getBaseType();
                const baseShapeId  = t.getBaseShapeId();
                const decoTypeId   = t.getDecorationType();
                const decoShapeId  = t.getDecorationShapeId();
                const objTypeId    = t.getObjectType();
                const objShapeId   = t.getObjectShapeId();
                const playerIndex  = t.getPlayerIndex();
                const visualXY     = Geometries_Utils_BoardViewTransform.getVisualGridXY(gx, gy, snapshot.mapSize, boardViewTransformId);
                const visualObj    = Geometries_Utils_BoardViewTransform.getVisualTileObjectTypeAndShapeId(objTypeId, objShapeId, boardViewTransformId);
                return {
                    vx                : visualXY.x,
                    vy                : visualXY.y,
                    baseTypeId        : baseTypeId,
                    baseShapeId       : Geometries_Utils_BoardViewTransform.getVisualTileBaseShapeId(baseTypeId, baseShapeId, boardViewTransformId),
                    decorationTypeId  : decoTypeId,
                    decorationShapeId : Geometries_Utils_BoardViewTransform.getVisualTileDecorationShapeId(decoTypeId, decoShapeId, boardViewTransformId),
                    objectTypeId      : visualObj.objectTypeId,
                    objectShapeId     : visualObj.objectShapeId,
                    skinId            : skinByPlayer.get(playerIndex) ?? ForceSkins_Utils.getDefaultSkinId(playerIndex),
                };
            });

            // 1. Tile bases
            for (const tile of transformedTiles) {
                if (tile.baseTypeId <= 0 || tile.baseShapeId < 0) {
                    continue;
                }
                const key = Helpers_ImageSource.getTileBase({
                    version   : version,
                    themeType : Tiles_Constants_Common.ThemeTypeId.Normal,
                    skinId    : ForceSkins_Constants.SkinId.Neutral,
                    baseType  : tile.baseTypeId,
                    isDark    : false,
                    shapeId   : tile.baseShapeId,
                    tickCount : 0,
                });
                drawAtlasFrame(ctx, atlases.tileBase, key, tile.vx * gridW, tile.vy * gridH);
            }

            // 2. Tile decorations
            for (const tile of transformedTiles) {
                if (tile.decorationTypeId <= 0 || tile.decorationShapeId < 0) {
                    continue;
                }
                const key = Helpers_ImageSource.getTileDecoration({
                    version            : version,
                    themeType          : Tiles_Constants_Common.ThemeTypeId.Normal,
                    skinId             : ForceSkins_Constants.SkinId.Neutral,
                    tileDecorationType : tile.decorationTypeId,
                    isDark             : false,
                    shapeId            : tile.decorationShapeId,
                    tickCount          : 0,
                });
                drawAtlasFrame(ctx, atlases.tileDecoration, key, tile.vx * gridW, tile.vy * gridH);
            }

            // 3. Optional Grid Border
            const shouldDrawGrid = showGridBorder ?? Users_Model.getSelfSettingsIsShowGridBorder();
            if (shouldDrawGrid) {
                ctx.strokeStyle = "rgba(0, 0, 0, 0.22)";
                ctx.lineWidth   = Math.max(0.5, 1 / finalScale);
                ctx.beginPath();
                const vw = visualMapSize.getWidth();
                const vh = visualMapSize.getHeight();
                for (let x = 0; x <= vw; x++) {
                    ctx.moveTo(x * gridW, 0);
                    ctx.lineTo(x * gridW, mapPixelH);
                }
                for (let y = 0; y <= vh; y++) {
                    ctx.moveTo(0, y * gridH);
                    ctx.lineTo(mapPixelW, y * gridH);
                }
                ctx.stroke();
            }

            // 4. Tile objects sorted by (vy, vx)
            const sortedObjects = [...transformedTiles].sort((a, b) => (a.vy - b.vy) || (a.vx - b.vx));
            for (const tile of sortedObjects) {
                if (tile.objectTypeId < 0 || tile.objectShapeId < 0 || (tile.objectTypeId === 0 && tile.objectShapeId === 0)) {
                    continue;
                }
                const key = Helpers_ImageSource.getTileObject({
                    version    : version,
                    themeType  : Tiles_Constants_Common.ThemeTypeId.Normal,
                    skinId     : tile.skinId,
                    objectType : tile.objectTypeId,
                    isDark     : false,
                    shapeId    : tile.objectShapeId,
                    tickCount  : 0,
                });
                drawAtlasFrame(ctx, atlases.tileObject, key, tile.vx * gridW, (tile.vy - 1) * gridH);
            }

            // 5. Units grouped by Sea -> Ground -> Air, sorted by (vy, vx)
            const loaderUnitIdSet = new Set(Helpers_Collection.getNonNullElements(snapshot.units.map(v => v.getLoaderUnitId())));
            const layerGroups     : Record<number, Array<{ viewData : Units_UnitViewData.UnitViewData; vx : number; vy : number }>> = {
                [Units_Constants.DisplayLayerId.Sea]    : [],
                [Units_Constants.DisplayLayerId.Ground] : [],
                [Units_Constants.DisplayLayerId.Air]    : [],
            };
            for (const u of snapshot.units) {
                if (u.getLoaderUnitId() != null) {
                    continue;
                }
                const p       = snapshot.players?.find(pl => pl.getPlayerIndex() === u.getPlayerIndex());
                const vData   = Units_UnitViewData.UnitViewData.generateFromSerialUnit(u, snapshot.gameConfig, p);
                vData.hasLoadedUnits = loaderUnitIdSet.has(u.getUnitId());
                const visXY   = Geometries_Utils_BoardViewTransform.getVisualGridXY(vData.gridX, vData.gridY, snapshot.mapSize, boardViewTransformId);
                const layerId = snapshot.gameConfig.getUnitTemplateCfg(vData.unitTypeId)?.getLayer() ?? Units_Constants.DisplayLayerId.Ground;
                (layerGroups[layerId] ?? layerGroups[Units_Constants.DisplayLayerId.Ground]).push({
                    viewData : vData,
                    vx       : visXY.x,
                    vy       : visXY.y,
                });
            }

            const layerOrder = [
                Units_Constants.DisplayLayerId.Sea,
                Units_Constants.DisplayLayerId.Ground,
                Units_Constants.DisplayLayerId.Air,
            ];
            for (const lid of layerOrder) {
                const list = layerGroups[lid].sort((a, b) => (a.vy - b.vy) || (a.vx - b.vx));
                for (const item of list) {
                    const vd    = item.viewData;
                    const ux    = item.vx * gridW;
                    const uy    = item.vy * gridH;
                    const unitKey = Helpers_ImageSource.getUnit({
                        version       : version,
                        skinId        : vd.skinId,
                        unitTypeId    : vd.unitTypeId,
                        isDark        : vd.isDark,
                        animationType : vd.animationTypeId,
                        tickCount     : 0,
                    });
                    const flipX   = vd.playerIndex % 2 === 0;
                    const anchorX = ux + gridW * 0.5;
                    const drawX   = ux - gridW * 0.25;
                    const drawY   = uy - gridH * 0.5;
                    drawAtlasFrame(ctx, atlases.unit, unitKey, drawX, drawY, flipX, anchorX);

                    if (vd.normalizedHp < 10) {
                        const hpKey = Helpers_ImageSource.getUnitHp({
                            version : version,
                            hp      : vd.normalizedHp,
                            isDark  : vd.isDark,
                        });
                        drawAtlasFrame(
                            ctx,
                            atlases.unit,
                            hpKey,
                            ux + gridW - resCfg.imgUnitStateWidth - 1,
                            uy + gridH - resCfg.imgUnitStateHeight,
                        );
                    }
                }
            }

            ctx.restore();
        };

        render();
        const observer = new ResizeObserver(() => render());
        observer.observe(container);
        return () => observer.disconnect();
    }, [snapshot, atlases, boardViewTransformId, viewState, showGridBorder, gridSettingRev, version]);

    return (
        <div
            ref={containerRef}
            onClick={() => {
                if (!dragRef.current.moved && onClick) {
                    onClick();
                }
            }}
            onWheel={interactive ? e => {
                e.preventDefault();
                const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
                setViewState(prev => ({
                    ...prev,
                    scale : Math.max(0.5, Math.min(6, prev.scale * factor)),
                }));
            } : undefined}
            onPointerDown={interactive ? e => {
                dragRef.current = { active : true, moved : false, lastX : e.clientX, lastY : e.clientY };
                (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
            } : undefined}
            onPointerMove={interactive ? e => {
                if (!dragRef.current.active) {
                    return;
                }
                const dx = e.clientX - dragRef.current.lastX;
                const dy = e.clientY - dragRef.current.lastY;
                if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
                    dragRef.current.moved = true;
                }
                dragRef.current.lastX = e.clientX;
                dragRef.current.lastY = e.clientY;
                setViewState(prev => ({
                    ...prev,
                    panX : prev.panX + dx,
                    panY : prev.panY + dy,
                }));
            } : undefined}
            onPointerUp={interactive ? () => {
                dragRef.current.active = false;
            } : undefined}
            onDoubleClick={interactive ? () => {
                setViewState({ scale : 1, panX : 0, panY : 0 });
            } : undefined}
            className={`relative flex items-center justify-center overflow-hidden select-none ${onClick ? "cursor-pointer" : ""} ${interactive ? "cursor-grab active:cursor-grabbing" : ""} ${className}`}
            style={{ backgroundColor : "var(--tw-bg-input)" }}
        >
            {snapshot ? (
                <canvas ref={canvasRef} className="block h-full w-full" />
            ) : (
                <span className="text-xs font-medium" style={{ color : "var(--tw-text-muted)" }}>
                    {emptyText}
                </span>
            )}
        </div>
    );
}
