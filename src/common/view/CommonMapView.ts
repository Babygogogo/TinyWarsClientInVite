import {
    AuxiliaryTypes_MapSize,
    Campaigns_Mains_Provider,
    ForceSkins_Utils,
    GameConfigs_Provider,
    Geometries_Utils_BoardViewTransform,
    Geometries_Constants,
    Graphics_Utils,
    Helpers_Collection,
    Helpers_Misc,
    Helpers_ProtoSchema_WarSerialization_SerialWar,
    Maps_Views_GridBorder,
    Maps_Views_MapBorder,
    NormalMap_Model_NormalMapModel,
    Notifications_Dispatcher,
    RogueLike_Mains_Provider,
    Tiles_TileView,
    Tiles_TileViewPool,
    Ui_Components_UiContainer,
    Ui_Components_UiContainerBase,
    Ui_Types_UiCommonEventType,
    Units_Constants,
    Units_UnitView,
    Units_UnitViewData,
    Units_UnitViewPool,
    Users_Model,
    Utils_ClientErrorCode,
    type AuxiliaryTypes_AuxiliaryTypes,
    type Egret_Egret,
    type GameConfigs_GameConfig,
    type Notifications_Types,
    type Ui_Interfaces_IUiContainer,
} from "../../internalBoard.ts";
import type { MapRawData } from "../../proto/schema/CommonProto/Map/MapRawData.ts";
import type { SerialPlayer } from "../../proto/schema/CommonProto/WarSerialization/SerialPlayer.ts";
import type { SerialTile } from "../../proto/schema/CommonProto/WarSerialization/SerialTile.ts";
import type { SerialUnit } from "../../proto/schema/CommonProto/WarSerialization/SerialUnit.ts";
import type { SerialWar } from "../../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

const getGridWidth  = Helpers_Misc.createLazyFunc(() => Graphics_Utils.getCurrentTextureResolutionConfig().gridWidth);
const getGridHeight = Helpers_Misc.createLazyFunc(() => Graphics_Utils.getCurrentTextureResolutionConfig().gridHeight);

export class CommonMapView extends Ui_Components_UiContainerBase.UiContainerBase {
    private readonly _tileMapView   = new TileMapView();
    private readonly _unitMapView   = new WarMapUnitMapView();
    private _mapSize                : AuxiliaryTypes_MapSize.MapSize | null = null;
    private _boardViewTransformId   = Geometries_Constants.BoardViewTransformId.Identity;

    public constructor() {
        super();

        this.addChild(this._tileMapView);
        this.addChild(this._unitMapView);

        this.setIsTouchChildrenEnabled(false);
    }

    public getMapSize(): AuxiliaryTypes_MapSize.MapSize | null {
        return this._mapSize;
    }
    public getBoardViewTransformId(): Geometries_Constants.BoardViewTransformId {
        return this._boardViewTransformId;
    }
    public setBoardViewTransformId(transformId: Geometries_Constants.BoardViewTransformId): boolean {
        const mapSize = this._mapSize;
        if ((mapSize == null)                                                               ||
            (!Geometries_Utils_BoardViewTransform.checkIsValidBoardViewTransformId(transformId))  ||
            (transformId === this._boardViewTransformId)
        ) {
            return false;
        }

        this._boardViewTransformId = transformId;

        const visualMapSize = Geometries_Utils_BoardViewTransform.getVisualMapSize(mapSize, transformId);
        this.setUnscaledManualWidth(getGridWidth() * visualMapSize.getWidth());
        this.setUnscaledManualHeight(getGridHeight() * visualMapSize.getHeight());
        this._tileMapView.applyBoardViewTransform(mapSize, transformId);
        this._unitMapView.applyBoardViewTransform(mapSize, transformId);
        return true;
    }

    public showMapByMapData({ mapRawData, gameConfig, overridingPlayers }: {
        mapRawData          : MapRawData;
        gameConfig          : GameConfigs_GameConfig.GameConfig;
        overridingPlayers   : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
    }): void {
        const mapSize               = new AuxiliaryTypes_MapSize.MapSize(mapRawData.getMapWidth(), mapRawData.getMapHeight());
        this._mapSize               = mapSize;
        this._boardViewTransformId  = Geometries_Constants.BoardViewTransformId.Identity;

        this.setUnscaledManualWidth(getGridWidth()  * mapSize.getWidth());
        this.setUnscaledManualHeight(getGridHeight() * mapSize.getHeight());
        this._tileMapView.showTileMap({
            tileDataList : mapRawData.getTileDataArray(),
            players      : overridingPlayers,
            mapSize      : mapSize,
            transformId  : this._boardViewTransformId,
        });
        this._unitMapView.showUnitMap({
            unitDataArray : mapRawData.getUnitDataArray(),
            players       : overridingPlayers,
            gameConfig    : gameConfig,
            mapSize       : mapSize,
            transformId   : this._boardViewTransformId,
        });
    }
    public async showMapByWarData({ warData, showInitialWarData, overridingPlayers }: {
        warData             : SerialWar;
        showInitialWarData  : boolean;
        overridingPlayers   : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
    }): Promise<void> {
        if (!showInitialWarData) {
            await this._showMapByWarData(warData, overridingPlayers);
            return;
        }

        {
            const settingsForSfw = warData.getSettingsForSfw();
            if (settingsForSfw) {
                await this._showMapByWarData(settingsForSfw.getInitialWarData() ?? warData, overridingPlayers);
                return;
            }
        }

        {
            const settingsForMfw = warData.getSettingsForMfw();
            if (settingsForMfw) {
                await this._showMapByWarData(settingsForMfw.getInitialWarData() ?? warData, overridingPlayers);
                return;
            }
        }

        const gameConfig = await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(warData.getSettingsForCommon()?.getConfigVersion()));
        {
            const settingsForCaw = warData.getSettingsForCaw();
            if (settingsForCaw) {
                const mapRawData = Helpers_Misc.getExisted(await Campaigns_Mains_Provider.getCampaignMapRawData(settingsForCaw.getCampaignId(), settingsForCaw.getCampaignMapId()));
                if ((mapRawData.getCampaignMapData()?.getRevision() ?? 0) === (settingsForCaw.getCampaignMapRevision())) {
                    this.showMapByMapData({
                        mapRawData        : mapRawData,
                        gameConfig        : gameConfig,
                        overridingPlayers : overridingPlayers,
                    });
                } else {
                    this.clear();
                }

                return;
            }
        }

        {
            const settingsForRlw = warData.getSettingsForRlw();
            if (settingsForRlw) {
                const mapRawData = await RogueLike_Mains_Provider.getLevelMapRawData(settingsForRlw.getRlwCampaignId(), settingsForRlw.getLevelId());
                if ((mapRawData != null) && ((mapRawData.getRogueLikeMapData()?.getRevision() ?? 0) === (settingsForRlw.getLevelRevision()))) {
                    this.showMapByMapData({
                        mapRawData        : mapRawData,
                        gameConfig        : gameConfig,
                        overridingPlayers : overridingPlayers,
                    });
                } else {
                    this.clear();
                }

                return;
            }
        }

        {
            const normalMapId = Helpers_ProtoSchema_WarSerialization_SerialWar.getNormalMapId(warData);
            if (normalMapId != null) {
                this.showMapByMapData({
                    mapRawData        : Helpers_Misc.getExisted(await NormalMap_Model_NormalMapModel.getRawData(normalMapId)),
                    gameConfig        : gameConfig,
                    overridingPlayers : overridingPlayers,
                });
                return;
            }
        }

        await this._showMapByWarData(warData, overridingPlayers);
    }
    private async _showMapByWarData(warData: SerialWar, overridingPlayers: AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>): Promise<void> {
        const gameConfig            = await GameConfigs_Provider.getGameConfig(Helpers_Misc.getExisted(warData.getSettingsForCommon()?.getConfigVersion()));
        const field                 = Helpers_Misc.getExisted(warData.getField());
        const tileMap               = Helpers_Misc.getExisted(field.getTileMap());
        const mapSize               = AuxiliaryTypes_MapSize.MapSize.createWithSerialTileMap(tileMap);
        this._mapSize               = mapSize;
        this._boardViewTransformId  = Geometries_Constants.BoardViewTransformId.Identity;
        this.setUnscaledManualWidth(getGridWidth() * mapSize.getWidth());
        this.setUnscaledManualHeight(getGridHeight() * mapSize.getHeight());

        overridingPlayers ??= Helpers_Misc.getExisted(warData.getPlayerManager()?.getPlayers());
        this._tileMapView.showTileMap({
            tileDataList : tileMap.getTiles(),
            players      : overridingPlayers,
            mapSize      : mapSize,
            transformId  : this._boardViewTransformId,
        });
        this._unitMapView.showUnitMap({
            unitDataArray : field.getUnitMap()?.getUnits() ?? [],
            players       : overridingPlayers,
            gameConfig    : gameConfig,
            mapSize       : mapSize,
            transformId   : this._boardViewTransformId,
        });
    }

    public clear(): void {
        this._mapSize               = null;
        this._boardViewTransformId  = Geometries_Constants.BoardViewTransformId.Identity;
        this.setUnscaledManualWidth(0);
        this.setUnscaledManualHeight(0);
        this._tileMapView.clear();
        this._unitMapView.clear();
    }
}

interface TileEntry {
    tileView          : Tiles_TileView.TileView;
    logicalGridX      : number;
    logicalGridY      : number;
    baseTypeId        : number;
    baseShapeId       : number;
    decorationTypeId  : number;
    decorationShapeId : number;
    objectTypeId      : number;
    objectShapeId     : number;
}

class TileMapView extends Ui_Components_UiContainer.UiContainer {
    private readonly _mapBorder             = new Maps_Views_MapBorder.MapBorder();
    private readonly _baseLayer             = new Ui_Components_UiContainer.UiContainer();
    private readonly _decorationLayer       = new Ui_Components_UiContainer.UiContainer();
    private readonly _gridBorder            = new Maps_Views_GridBorder.GridBorder();
    private readonly _objectLayer           = new Ui_Components_UiContainer.UiContainer();

    private readonly _tileEntryList         = new Array<TileEntry>();

    private readonly _notifyListenerArray   : Notifications_Types.Listener[] = [
        { type : "UserSettingsIsShowGridBorderChanged", callback : this._onNotifyIsShowGridBorderChanged },
    ];

    public constructor() {
        super();

        this.addUiChild(this._mapBorder);
        this.addUiChild(this._baseLayer);
        this.addUiChild(this._decorationLayer);
        this.addUiChild(this._gridBorder);
        this.addUiChild(this._objectLayer);

        {
            const agent = this.getEventAgent();
            agent.addUiCommonEventListener(Ui_Types_UiCommonEventType.UiCommonEventType.AddedToStage, this._onAddedToStage, this);
            agent.addUiCommonEventListener(Ui_Types_UiCommonEventType.UiCommonEventType.RemovedFromStage, this._onRemovedFromStage, this);
        }
    }

    public showTileMap({ tileDataList, players, mapSize, transformId }: {
        tileDataList : SerialTile[];
        players      : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
        mapSize      : AuxiliaryTypes_MapSize.MapSize;
        transformId  : Geometries_Constants.BoardViewTransformId;
    }): void {
        this._resetTileViews(tileDataList, players, mapSize, transformId);
        this._resetObjectLayerZOrder();

        const visualMapSize = Geometries_Utils_BoardViewTransform.getVisualMapSize(mapSize, transformId);
        this._resetGridBorderLayer(visualMapSize);
        this._updateBorderLayer(visualMapSize);
    }
    public applyBoardViewTransform(mapSize: AuxiliaryTypes_MapSize.MapSize, transformId: Geometries_Constants.BoardViewTransformId): void {
        for (const entry of this._tileEntryList) {
            const tileView      = entry.tileView;
            const visualGridXY  = Geometries_Utils_BoardViewTransform.getVisualGridXY(entry.logicalGridX, entry.logicalGridY, mapSize, transformId);
            const visualObject  = Geometries_Utils_BoardViewTransform.getVisualTileObjectTypeAndShapeId(entry.objectTypeId, entry.objectShapeId, transformId);
            tileView.loadViewData({
                baseTypeId        : entry.baseTypeId,
                baseShapeId       : Geometries_Utils_BoardViewTransform.getVisualTileBaseShapeId(entry.baseTypeId, entry.baseShapeId, transformId),
                decorationTypeId  : entry.decorationTypeId,
                decorationShapeId : Geometries_Utils_BoardViewTransform.getVisualTileDecorationShapeId(entry.decorationTypeId, entry.decorationShapeId, transformId),
                objectTypeId      : visualObject.objectTypeId,
                objectShapeId     : visualObject.objectShapeId,
                gridX             : visualGridXY.x,
                gridY             : visualGridXY.y,
            });
            tileView.refreshAllViews();
        }
        this._resetObjectLayerZOrder();

        const visualMapSize = Geometries_Utils_BoardViewTransform.getVisualMapSize(mapSize, transformId);
        this._resetGridBorderLayer(visualMapSize);
        this._updateBorderLayer(visualMapSize);
    }
    public clear(): void {
        this._clearTileViews();

        const emptySize = new AuxiliaryTypes_MapSize.MapSize(0, 0);
        this._resetGridBorderLayer(emptySize);
        this._updateBorderLayer(emptySize);
    }

    private _onAddedToStage(): void {
        Notifications_Dispatcher.addEventListeners(this._notifyListenerArray, this);
    }
    private _onRemovedFromStage(): void {
        Notifications_Dispatcher.removeEventListeners(this._notifyListenerArray, this);
    }

    private _onNotifyIsShowGridBorderChanged(): void {
        this._updateGridBorderLayerVisible();
    }

    private _clearTileViews(): void {
        const tileEntryList = this._tileEntryList;
        const tileViewPool  = Tiles_TileViewPool.TileViewPool.getInstance();
        for (const entry of tileEntryList) {
            entry.tileView.dispose();
            tileViewPool.release(entry.tileView);
        }
        tileEntryList.length = 0;

        this._baseLayer.removeUiChildren();
        this._decorationLayer.removeUiChildren();
        this._objectLayer.removeUiChildren();
    }

    private _resetTileViews(
        tileDataArray : SerialTile[],
        players       : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>,
        mapSize       : AuxiliaryTypes_MapSize.MapSize,
        transformId   : Geometries_Constants.BoardViewTransformId,
    ): void {
        this._clearTileViews();

        const tileEntryList     = this._tileEntryList;
        const tileViewPool      = Tiles_TileViewPool.TileViewPool.getInstance();
        const baseLayer         = this._baseLayer;
        const decorationLayer   = this._decorationLayer;
        const objectLayer       = this._objectLayer;

        for (const tileData of tileDataArray) {
            const tileView          = tileViewPool.acquire();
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
            tileView.loadViewData({
                baseTypeId        : baseTypeId,
                baseShapeId       : Geometries_Utils_BoardViewTransform.getVisualTileBaseShapeId(baseTypeId, baseShapeId, transformId),
                decorationTypeId  : decorationTypeId,
                decorationShapeId : Geometries_Utils_BoardViewTransform.getVisualTileDecorationShapeId(decorationTypeId, decorationShapeId, transformId),
                objectTypeId      : visualObject.objectTypeId,
                objectShapeId     : visualObject.objectShapeId,
                gridX             : visualGridXY.x,
                gridY             : visualGridXY.y,

                playerIndex : playerIndex,
                skinId      : players?.find(v => v.getPlayerIndex() === playerIndex)?.getUnitAndTileSkinId() ?? ForceSkins_Utils.getDefaultSkinId(playerIndex),
            }, true);
            tileView.refreshAllViews();

            baseLayer.addUiChild(tileView.getImgBase());
            decorationLayer.addUiChild(tileView.getImgDecoration());
            objectLayer.addUiChild(tileView.getImgObject());

            tileEntryList.push({
                tileView          : tileView,
                logicalGridX      : logicalGridX,
                logicalGridY      : logicalGridY,
                baseTypeId        : baseTypeId,
                baseShapeId       : baseShapeId,
                decorationTypeId  : decorationTypeId,
                decorationShapeId : decorationShapeId,
                objectTypeId      : objectTypeId,
                objectShapeId     : objectShapeId,
            });
        }
    }

    private _resetObjectLayerZOrder(): void {
        const sorted = [...this._tileEntryList].sort((e1, e2) => {
            const d1 = e1.tileView.getViewData();
            const d2 = e2.tileView.getViewData();
            return (d1.gridY - d2.gridY) || (d1.gridX - d2.gridX);
        });
        const objectLayer = this._objectLayer;
        for (let i = 0; i < sorted.length; ++i) {
            objectLayer.setUiChildIndex(sorted[i].tileView.getImgObject(), i);
        }
    }

    private _resetGridBorderLayer(visualMapSize: AuxiliaryTypes_MapSize.MapSize): void {
        this._gridBorder.refresh(visualMapSize);
        this._updateGridBorderLayerVisible();
    }
    private _updateGridBorderLayerVisible(): void {
        this._gridBorder.setIsVisible(Users_Model.getSelfSettingsIsShowGridBorder());
    }

    private _updateBorderLayer(visualMapSize: AuxiliaryTypes_MapSize.MapSize): void {
        this._mapBorder.refresh(visualMapSize);
    }
}

interface UnitEntry {
    unitView     : Units_UnitView.UnitView;
    logicalGridX : number;
    logicalGridY : number;
}

class WarMapUnitMapView extends Ui_Components_UiContainer.UiContainer {
    private readonly _unitEntryList : UnitEntry[] = [];
    private readonly _airLayer      = new Ui_Components_UiContainer.UiContainer();
    private readonly _groundLayer   = new Ui_Components_UiContainer.UiContainer();
    private readonly _seaLayer      = new Ui_Components_UiContainer.UiContainer();

    public constructor() {
        super();

        this.addUiChild(this._seaLayer);
        this.addUiChild(this._groundLayer);
        this.addUiChild(this._airLayer);
    }

    public showUnitMap({ unitDataArray, players, gameConfig, mapSize, transformId }: {
        unitDataArray   : SerialUnit[];
        players         : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
        gameConfig      : GameConfigs_GameConfig.GameConfig;
        mapSize         : AuxiliaryTypes_MapSize.MapSize;
        transformId     : Geometries_Constants.BoardViewTransformId;
    }): void {
        this._initWithDataList(
            _createUnitViewDataList({ unitDataArray : unitDataArray, players : players, gameConfig : gameConfig }),
            gameConfig,
            mapSize,
            transformId,
        );
    }
    private _initWithDataList(
        dataList    : Units_UnitViewData.UnitViewData[],
        gameConfig  : GameConfigs_GameConfig.GameConfig,
        mapSize     : AuxiliaryTypes_MapSize.MapSize,
        transformId : Geometries_Constants.BoardViewTransformId,
    ): void {
        this.clear();

        for (const data of dataList) {
            this._addUnit(data, gameConfig, mapSize, transformId);
        }
        this._reviseZOrderForAllUnits();
    }
    public applyBoardViewTransform(mapSize: AuxiliaryTypes_MapSize.MapSize, transformId: Geometries_Constants.BoardViewTransformId): void {
        for (const entry of this._unitEntryList) {
            const visualGridXY = Geometries_Utils_BoardViewTransform.getVisualGridXY(entry.logicalGridX, entry.logicalGridY, mapSize, transformId);
            entry.unitView.loadViewData({
                gridX : visualGridXY.x,
                gridY : visualGridXY.y,
            });
            entry.unitView.refreshAllViews();
        }
        this._reviseZOrderForAllUnits();
    }
    public clear(): void {
        const pool = Units_UnitViewPool.UnitViewPool.getInstance();
        for (const entry of this._unitEntryList) {
            const view = entry.unitView;
            view.getParent()?.removeChild(view as unknown as Egret_Egret.DisplayObject);
            pool.release(view);
        }
        this._unitEntryList.length = 0;
    }

    private _reviseZOrderForAllUnits(): void {
        this._reviseZOrderForSingleLayer(this._airLayer);
        this._reviseZOrderForSingleLayer(this._groundLayer);
        this._reviseZOrderForSingleLayer(this._seaLayer);
    }
    private _reviseZOrderForSingleLayer(layer: Ui_Interfaces_IUiContainer.IUiContainer): void {
        const unitsCount    = layer.getUiChildren().length;
        const unitViews     : Units_UnitView.UnitView[] = [];
        for (let i = 0; i < unitsCount; ++i) {
            unitViews.push(layer.getUiChildAt(i) as Units_UnitView.UnitView);
        }
        unitViews.sort((v1, v2): number => {
            const d1 = v1.getViewData();
            const d2 = v2.getViewData();
            const y1 = d1.gridY;
            const y2 = d2.gridY;
            return (y1 !== y2)
                ? (y1 - y2)
                : (d1.gridX - d2.gridX);
        });

        for (let i = 0; i < unitsCount; ++i) {
            layer.addUiChildAt(unitViews[i], i);
        }
    }

    private _addUnit(
        viewData    : Units_UnitViewData.UnitViewData,
        gameConfig  : GameConfigs_GameConfig.GameConfig,
        mapSize     : AuxiliaryTypes_MapSize.MapSize,
        transformId : Geometries_Constants.BoardViewTransformId,
    ): void {
        const logicalGridX  = viewData.gridX;
        const logicalGridY  = viewData.gridY;
        const visualGridXY  = Geometries_Utils_BoardViewTransform.getVisualGridXY(logicalGridX, logicalGridY, mapSize, transformId);
        viewData.gridX      = visualGridXY.x;
        viewData.gridY      = visualGridXY.y;

        const view = Units_UnitViewPool.UnitViewPool.getInstance().acquire();
        view.loadViewData(viewData);
        view.refreshAllViews();
        this._unitEntryList.push({
            unitView     : view,
            logicalGridX : logicalGridX,
            logicalGridY : logicalGridY,
        });

        const layerId = gameConfig.getUnitTemplateCfg(viewData.unitTypeId)?.getLayer();
        if (layerId === Units_Constants.DisplayLayerId.Air) {
            this._airLayer.addUiChild(view);
        } else if (layerId === Units_Constants.DisplayLayerId.Ground) {
            this._groundLayer.addUiChild(view);
        } else if (layerId === Units_Constants.DisplayLayerId.Sea) {
            this._seaLayer.addUiChild(view);
        } else {
            throw Helpers_Misc.newError(`Invalid layer`, Utils_ClientErrorCode.ClientErrorCode.WarMapView_AddUnit_00);
        }
    }
}

function _createUnitViewDataList({ unitDataArray, players, gameConfig }: {
    unitDataArray   : SerialUnit[];
    players         : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
    gameConfig      : GameConfigs_GameConfig.GameConfig;
}): Units_UnitViewData.UnitViewData[] {
    const viewDataArray: Units_UnitViewData.UnitViewData[] = [];
    if (unitDataArray) {
        const loaderUnitIdSet = new Set(Helpers_Collection.getNonNullElements(unitDataArray.map(v => v.getLoaderUnitId())));
        for (const unitData of unitDataArray) {
            if (unitData.getLoaderUnitId() != null) {
                continue;
            }

            const unitViewData          = Units_UnitViewData.UnitViewData.generateFromSerialUnit(unitData, gameConfig, players?.find(v => v.getPlayerIndex() === unitData.getPlayerIndex()));
            unitViewData.hasLoadedUnits = loaderUnitIdSet.has(unitData.getUnitId());
            viewDataArray.push(unitViewData);
        }
    }

    return viewDataArray;
}
