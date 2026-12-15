import {
    type AuxiliaryTypes_MapSize,
    type BaseWar_Model_War,
    type Egret_Egret,
    type Notifications_Mapping,
    type Notifications_Types,
    type Tiles_TileMap,
    type Tiles_TileView,
    type Ui_Interfaces_IUiImage,
    AuxiliaryTypes_GridIndex,
    ForceSkins_Utils,
    Geometries_Utils_BoardViewTransform,
    Geometries_Constants,
    Graphics_Utils,
    Helpers_ImageSource,
    Helpers_Misc,
    Helpers_Text,
    Locations_Constants,
    MapEditor_Models_MeWar,
    Maps_Views_GridBorder,
    Maps_Views_MapBorder,
    MultiPlayerWar_Model_MpwWar,
    Notifications_Dispatcher,
    Players_Constants,
    ReplayWar_Model_RwWar,
    ReplayWar_Model_RwWarBase,
    SinglePlayerWars_War,
    Tween_Executor,
    Ui_Components_UiContainer,
    Ui_Components_UiImage,
    Users_Model,
    Visibilities_Utils,
} from "../internal.ts";

import type { GridIdAndMarkTypeId } from "../proto/schema/CommonProto/Structure/GridIdAndMarkTypeId.ts";

const getGridWidth  = Helpers_Misc.createLazyFunc(() => Graphics_Utils.getCurrentTextureResolutionConfig().gridWidth);
const getGridHeight = Helpers_Misc.createLazyFunc(() => Graphics_Utils.getCurrentTextureResolutionConfig().gridHeight);

export class TileMapView extends Ui_Components_UiContainer.UiContainer {
    private readonly _mapBorder                 = new Maps_Views_MapBorder.MapBorder();
    private readonly _tileViewArray             : Tiles_TileView.TileView[] = [];
    private readonly _baseLayer                 = new Ui_Components_UiContainer.UiContainer();
    private readonly _decorationLayer           = new Ui_Components_UiContainer.UiContainer();
    private readonly _gridBorder                = new Maps_Views_GridBorder.GridBorder();
    private readonly _objectLayer               = new Ui_Components_UiContainer.UiContainer();
    private readonly _buffLayer                 = new Ui_Components_UiContainer.UiContainer();
    private readonly _highlightLayer            = new Ui_Components_UiContainer.UiContainer();
    private readonly _locationLayer             = new Ui_Components_UiContainer.UiContainer();
    private readonly _coZoneContainer           = new Ui_Components_UiContainer.UiContainer();
    private readonly _coZoneAreaImageDict       = new Map<number, Ui_Interfaces_IUiImage.IUiImage[][]>();
    private readonly _coZoneBorderImageArray    : Ui_Interfaces_IUiImage.IUiImage[] = [];
    private readonly _markLayer                 = new Ui_Components_UiContainer.UiContainer();

    private readonly _notifyListeners: Notifications_Types.Listener[] = [
        { type : "UserSettingsIsShowGridBorderChanged",                 callback : this._onNotifyIsShowGridBorderChanged },
        { type : "BwTileHasLocationIdSet",                              callback : this._onNotifyBwTileHasLocationIdSet },
        { type : "BwOverridingSkinIdChanged",                           callback : this._onNotifyBwOverridingSkinIdChanged },
        { type : "GridMarkAdded",                                       callback : this._onNotifyGridMarkAdded },
        { type : "GridMarkDeleted",                                     callback : this._onNotifyGridMarkDeleted },
        { type : "GridMarkListChanged",                                 callback : this._onNotifyGridMarkListChanged },
        { type : "HiddenGridMarkTypeIdListChanged",                     callback : this._onNotifyHiddenGridMarkTypeIdListChanged },
        { type : "BwPlayerPlayerIndexArrayForShowMarkedGridUpdated",    callback : this._onNotifyBwPlayerPlayerIndexArrayForShowMarkedGridUpdated },
        { type : "UserSettingsOpacitySettingsChanged",                  callback : this._onNotifyUserSettingsOpacitySettingsChanged },
        { type : "BwBoardViewTransformChanged",                         callback : this._onNotifyBwBoardViewTransformChanged },
    ];

    private _tileMap?: Tiles_TileMap.TileMap;

    public constructor() {
        super();

        this.addUiChild(this._mapBorder);
        this.addUiChild(this._baseLayer);
        this.addUiChild(this._decorationLayer);
        this.addUiChild(this._gridBorder);
        this.addUiChild(this._objectLayer);
        this.addUiChild(this._buffLayer);
        this.addUiChild(this._highlightLayer);
        this.addUiChild(this._locationLayer);
        this.addUiChild(this._coZoneContainer);
        this.addUiChild(this._markLayer);
        this._locationLayer.setAlpha(0.6);

        this._updateOpacityForTileLayers();

        this.setIsTouchChildrenEnabled(false);
    }

    public init(tileMap: Tiles_TileMap.TileMap): void {
        this._tileMap = tileMap;

        {
            const tileViewArray     = this._tileViewArray;
            const baseLayer         = this._baseLayer;
            const decorationLayer   = this._decorationLayer;
            const objectLayer       = this._objectLayer;
            const buffLayer         = this._buffLayer;
            const highlightLayer    = this._highlightLayer;
            tileViewArray.length    = 0;
            baseLayer.removeUiChildren();
            decorationLayer.removeUiChildren();
            objectLayer.removeUiChildren();
            buffLayer.removeUiChildren();
            highlightLayer.removeUiChildren();

            for (const tile of tileMap.getAllTiles()) {
                const view  = Helpers_Misc.getExisted(tile.getView());
                const x     = getGridWidth() * tile.getGridX();
                const y     = getGridHeight() * (tile.getGridY() + 1);
                tileViewArray.push(view);

                {
                    const imgBase   = view.getImgBase();
                    imgBase.setX(x);
                    imgBase.setY(y);
                    baseLayer.addUiChild(imgBase);
                }

                {
                    const imgDecoration = view.getImgDecoration();
                    imgDecoration.setX(x);
                    imgDecoration.setY(y);
                    decorationLayer.addUiChild(imgDecoration);
                }

                {
                    const imgObject = view.getImgObject();
                    imgObject.setX(x);
                    imgObject.setY(y);
                    objectLayer.addUiChild(imgObject);
                }

                {
                    const img   = view.getImgBuff();
                    img.setX(x);
                    img.setY(y);
                    buffLayer.addUiChild(img);
                }

                {
                    const imgHighlight  = view.getImgHighlight();
                    imgHighlight.setX(x);
                    imgHighlight.setY(y);
                    highlightLayer.addUiChild(imgHighlight);
                }
            }
        }

        const mapSize = tileMap.getMapSize();
        this._gridBorder.refresh(this._getVisualMapSize());
        this._updateGridBorderLayerVisible();

        const { width: mapWidth, height: mapHeight } = mapSize.getWH();
        {
            const locationLayer = this._locationLayer;
            locationLayer.removeUiChildren();

            for (let y = 0; y < mapHeight; ++y) {
                for (let x = 0; x < mapWidth; ++x) {
                    const imgLocation       = new Ui_Components_UiImage.UiImage({ textureSourceName : `uncompressedColorWhite0000` });
                    imgLocation.setIsSmoothing(false);
                    imgLocation.setX(x * getGridWidth());
                    imgLocation.setY(y * getGridHeight());
                    imgLocation.setUnscaledManualWidth(getGridWidth());
                    imgLocation.setUnscaledManualHeight(getGridHeight());
                    locationLayer.addUiChild(imgLocation);
                }
            }
        }

        {
            const layer = this._markLayer;
            layer.removeUiChildren();

            for (let y = 0; y < mapHeight; ++y) {
                for (let x = 0; x < mapWidth; ++x) {
                    const img = new Ui_Components_UiImage.UiImage();
                    img.setIsSmoothing(false);
                    img.setX(x * getGridWidth());
                    img.setY(y * getGridHeight());
                    img.setUnscaledManualWidth(getGridWidth());
                    img.setUnscaledManualHeight(getGridHeight());
                    layer.addUiChild(img);
                }
            }
        }

        this._repositionLocationAndMarkLayers();
        this._updateBorderLayer();
    }
    public fastInit(tileMap: Tiles_TileMap.TileMap): void {
        this._tileMap = tileMap;
    }

    public startRunning(): void {
        Notifications_Dispatcher.addEventListeners(this._notifyListeners, this);

        this._updateBorderLayer();
        this._gridBorder.refresh(this._getVisualMapSize());
        this._repositionLocationAndMarkLayers();
        this._resetObjectLayerZOrder();
        this.resetLocationLayer();
        this.resetMarkLayer();
        this._initCoZoneContainer();
        this._startCoZoneAnimation();
        this.updateCoZone();
    }
    public stopRunning(): void {
        Notifications_Dispatcher.removeEventListeners(this._notifyListeners, this);

        this._stopCoZoneAnimation();
    }
    public dispose(): void {
        this.stopRunning();
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    public setBaseLayerVisible(visible: boolean): void {
        this._baseLayer.setIsVisible(visible);
    }
    public getBaseLayerVisible(): boolean {
        return this._baseLayer.getIsVisible();
    }

    public setDecorationLayerVisible(visible: boolean): void {
        this._decorationLayer.setIsVisible(visible);
    }
    public getDecorationLayerVisible(): boolean {
        return this._decorationLayer.getIsVisible();
    }

    public setObjectLayerVisible(visible: boolean): void {
        this._objectLayer.setIsVisible(visible);
    }
    public getObjectLayerVisible(): boolean {
        return this._objectLayer.getIsVisible();
    }

    public resetLocationLayer(): void {
        const locationIdArray   : number[] = [];
        const tileMap           = Helpers_Misc.getExisted(this._tileMap);
        for (let locationId = Locations_Constants.MinId; locationId <= Locations_Constants.MaxId; ++locationId) {
            if (tileMap.getIsLocationVisible(locationId)) {
                locationIdArray.push(locationId);
            }
        }

        const mapSize   = tileMap.getMapSize();
        const width     = mapSize.getWidth();
        const height    = mapSize.getHeight();
        const layer     = this._locationLayer;
        for (let y = 0; y < height; ++y) {
            for (let x = 0; x < width; ++x) {
                const gridIndex = new AuxiliaryTypes_GridIndex.GridIndex(x, y);
                const tile      = tileMap.getTile(gridIndex);
                layer.getUiChildAt(gridIndex.getGridId(mapSize))?.setIsVisible(locationIdArray.some(v => tile.getHasLocationId(v)));
            }
        }
    }

    public resetMarkLayer(): void {
        const tileMap       = Helpers_Misc.getExisted(this._tileMap);
        const dataArray     = getGridMarkDataArray(tileMap.getWar());
        const mapSize       = tileMap.getMapSize();
        const width         = mapSize.getWidth();
        const height        = mapSize.getHeight();
        const layer         = this._markLayer;
        for (let y = 0; y < height; ++y) {
            for (let x = 0; x < width; ++x) {
                const gridId    = AuxiliaryTypes_GridIndex.GridIndex.getGridId(x, y, mapSize);
                const img       = layer.getUiChildAt(gridId) as Ui_Interfaces_IUiImage.IUiImage | undefined;
                if (img) {
                    const markTypeId = dataArray.find(v => v.getGridId() === gridId)?.getMarkTypeId();
                    if (markTypeId == null) {
                        img.setIsVisible(false);
                    } else {
                        img.setIsVisible(true);
                        img.loadSource(Helpers_ImageSource.getGridMark(markTypeId));
                    }
                }
            }
        }
    }
    private _updateMarkGrid(gridId: number): void {
        const img = this._markLayer.getUiChildAt(gridId) as Ui_Interfaces_IUiImage.IUiImage | undefined;
        if (img) {
            const markTypeId = getGridMarkDataArray(Helpers_Misc.getExisted(this._tileMap?.getWar())).find(v => v.getGridId() === gridId)?.getMarkTypeId();
            if (markTypeId == null) {
                img.setIsVisible(false);
            } else {
                img.setIsVisible(true);
                img.loadSource(Helpers_ImageSource.getGridMark(markTypeId));
            }
        }
    }

    private _initCoZoneContainer(): void {
        const container     = this._coZoneContainer;
        const tileMap       = Helpers_Misc.getExisted(this._tileMap);
        const mapSize       = tileMap.getMapSize();
        const mapWidth      = mapSize.getWidth();
        const mapHeight     = mapSize.getHeight();
        const transformId   = this._getBoardViewTransformId();
        const visualMapSize = this._getVisualMapSize();
        const visualWidth   = visualMapSize.getWidth();
        const visualHeight  = visualMapSize.getHeight();
        const playerManager = tileMap.getWar().getPlayerManager();
        const playersCount  = playerManager.getTotalPlayersCount(false);

        {
            const imageDict = this._coZoneAreaImageDict;
            for (let playerIndex = 1; playerIndex <= playersCount; ++playerIndex) {
                if (!imageDict.has(playerIndex)) {
                    imageDict.set(playerIndex, []);
                }

                const imgSource = `c08_t03_s${Helpers_Text.getNumText(playerManager.getPlayer(playerIndex).getUnitAndTileSkinId())}_f01`;
                const matrix    = Helpers_Misc.getExisted(imageDict.get(playerIndex));
                for (let x = 0; x < mapWidth; ++x) {
                    if (matrix[x] == null) {
                        matrix[x] = [];
                    }

                    const column = matrix[x];
                    for (let y = 0; y < mapHeight; ++y) {
                        if (column[y] == null) {
                            const img       = new Ui_Components_UiImage.UiImage({ textureSourceName : imgSource });
                            img.setIsSmoothing(false);
                            container.addUiChild(img);

                            column[y] = img;
                        }
                        const { x: vx, y: vy } = Geometries_Utils_BoardViewTransform.getVisualGridXY(x, y, mapSize, transformId);
                        column[y].setX(getGridWidth() * vx);
                        column[y].setY(getGridHeight() * vy);
                        column[y].loadSource(imgSource);
                    }

                    for (let y = mapHeight; y < column.length; ++y) {
                        const img = column[y];
                        img?.getParent()?.removeChild(img as unknown as Egret_Egret.DisplayObject);
                    }
                    column.length = mapHeight;
                }

                for (let x = mapWidth; x < matrix.length; ++x) {
                    for (const img of matrix[x] || []) {
                        img?.getParent()?.removeChild(img as unknown as Egret_Egret.DisplayObject);
                    }
                }
                matrix.length = mapWidth;
            }

            for (let playerIndex = playersCount + 1; playerIndex <= Players_Constants.PlayerIndex.Max; ++playerIndex) {
                for (const column of imageDict.get(playerIndex) || []) {
                    for (const img of column || []) {
                        img?.getParent()?.removeChild(img as unknown as Egret_Egret.DisplayObject);
                    }
                }
                imageDict.delete(playerIndex);
            }
        }

        {
            const imgArray  = this._coZoneBorderImageArray;
            const imgsCount = (visualWidth + 1) * visualHeight + (visualHeight + 1) * visualWidth;
            for (let i = imgsCount; i < imgArray.length; ++i) {
                const img = imgArray[i];
                img?.getParent()?.removeChild(img as unknown as Egret_Egret.DisplayObject);
            }
            imgArray.length = imgsCount;

            let i = 0;
            for (let y = 0; y <= visualHeight; ++y) {
                for (let x = 0; x < visualWidth; ++x) {
                    if (imgArray[i] == null) {
                        const img       = new Ui_Components_UiImage.UiImage({ textureSourceName : `uncompressedColorWhite0000` });
                        imgArray[i]     = img;
                        img.setIsSmoothing(false);
                        container.addUiChild(img);
                    }

                    const img = imgArray[i];
                    img.setUnscaledManualWidth(getGridWidth() - 2);
                    img.setUnscaledManualHeight(2);
                    img.setX(x * getGridWidth() + 1);
                    img.setY(y * getGridHeight() - 1);

                    ++i;
                }
            }
            for (let y = 0; y < visualHeight; ++y) {
                for (let x = 0; x <= visualWidth; ++x) {
                    if (imgArray[i] == null) {
                        const img       = new Ui_Components_UiImage.UiImage({ textureSourceName : `uncompressedColorWhite0000` });
                        imgArray[i]     = img;
                        img.setIsSmoothing(false);
                        container.addUiChild(img);
                    }

                    const img   = imgArray[i];
                    img.setUnscaledManualWidth(2);
                    img.setUnscaledManualHeight(getGridHeight() - 2);
                    img.setX(x * getGridWidth() - 1);
                    img.setY(y * getGridHeight() + 1);

                    ++i;
                }
            }
        }
    }
    public updateCoZone(): void {
        const tileMap               = Helpers_Misc.getExisted(this._tileMap);
        const war                   = tileMap.getWar();
        const mapSize               = tileMap.getMapSize();
        const mapWidth              = mapSize.getWidth();
        const mapHeight             = mapSize.getHeight();
        const transformId           = this._getBoardViewTransformId();
        const visualMapSize         = this._getVisualMapSize();
        const visualWidth           = visualMapSize.getWidth();
        const visualHeight          = visualMapSize.getHeight();
        const playerManager         = war.getPlayerManager();
        const unitMap               = war.getUnitMap();
        const areaImgDict           = this._coZoneAreaImageDict;
        const borderImgArray        = this._coZoneBorderImageArray;
        const playersCount          = playerManager.getTotalPlayersCount(false);
        const watcherTeamIndexes    = ((war instanceof ReplayWar_Model_RwWar.RwWar) && (!war.getIsShowAllUnits()))
            ? new Set([war.getVisionTeamIndex() ?? war.getPlayerInTurn().getTeamIndex()])
            : playerManager.getWatcherTeamIndexesForSelf();
        for (const img of borderImgArray) {
            img.setIsVisible(false);
        }

        for (let playerIndex = 1; playerIndex <= playersCount; ++playerIndex) {
            const player        = war.getPlayer(playerIndex);
            const radius        = player.getCoZoneRadius();
            const gridIndexList = ((radius == null) || (!player.checkHasZoneSkillForCurrentSkills()))
                ? []
                : player.getCoGridIndexListOnMap().filter(gridIndex => {
                    const unit = unitMap.getUnitOnMap(gridIndex);
                    return (!!unit)
                        && (Visibilities_Utils.checkIsUnitOnMapVisibleToTeams({
                            war                 : war,
                            gridIndex           : gridIndex,
                            unitType            : unit.getUnitTypeId(),
                            isDiving            : unit.getIsDiving(),
                            isInvisible         : unit.checkIsInvisible(gridIndex),
                            unitPlayerIndex     : playerIndex,
                            observerTeamIndexes : watcherTeamIndexes,
                        }));
                });

            {
                const matrix    = Helpers_Misc.getExisted(areaImgDict.get(playerIndex));
                const imgSource = `c08_t03_s${Helpers_Text.getNumText(ForceSkins_Utils.getFinalSkinId(war, playerIndex))}_f01`;
                for (let x = 0; x < mapWidth; ++x) {
                    for (let y = 0; y < mapHeight; ++y) {
                        const img = matrix[x][y];
                        if ((gridIndexList.length > 0) && (radius >= new AuxiliaryTypes_GridIndex.GridIndex(x, y).getMinDistance(gridIndexList))) {
                            img.setIsVisible(true);
                            img.loadSource(imgSource);
                        } else {
                            img.setIsVisible(false);
                        }
                    }
                }
            }

            for (const coGridIndex of gridIndexList) {
                const { x: coVx, y: coVy } = Geometries_Utils_BoardViewTransform.getVisualGridXY(coGridIndex.getX(), coGridIndex.getY(), mapSize, transformId);
                for (const gridIndex of coGridIndex.getGridsWithinDistance({ minDistance : radius, maxDistance : radius, mapSize : mapSize })) {
                    const { x: vx, y: vy }  = Geometries_Utils_BoardViewTransform.getVisualGridXY(gridIndex.getX(), gridIndex.getY(), mapSize, transformId);
                    const deltaX            = vx - coVx;
                    if (deltaX >= 0) {
                        borderImgArray[vy * (visualWidth + 1) + vx + 1 + (visualHeight + 1) * visualWidth].setIsVisible(true);
                    }
                    if (deltaX <= 0) {
                        borderImgArray[vy * (visualWidth + 1) + vx + (visualHeight + 1) * visualWidth].setIsVisible(true);
                    }

                    const deltaY = vy - coVy;
                    if (deltaY >= 0) {
                        borderImgArray[(vy + 1) * visualWidth + vx].setIsVisible(true);
                    }
                    if (deltaY <= 0) {
                        borderImgArray[vy * visualWidth + vx].setIsVisible(true);
                    }
                }
            }
        }
    }
    private _startCoZoneAnimation(): void {
        this._stopCoZoneAnimation();

        const coZoneContainer = this._coZoneContainer;
        coZoneContainer.setAlpha(0);
        Tween_Executor.Executor.get(coZoneContainer, { loop : true })
            .to({ customAlpha : 0.75 }, 1000)
            .to({ customAlpha : 0 }, 1000);
    }
    private _stopCoZoneAnimation(): void {
        Tween_Executor.Executor.removeTweens(this._coZoneContainer);
    }

    private _onNotifyIsShowGridBorderChanged(): void {
        this._updateGridBorderLayerVisible();
    }

    private _onNotifyBwTileHasLocationIdSet(e: Egret_Egret.Event<Notifications_Mapping.Mapping["BwTileHasLocationIdSet"]>): void {
        const tileMap   = Helpers_Misc.getExisted(this._tileMap);
        const { tile }  = Helpers_Misc.getExisted(e.data);
        const img       = this._locationLayer.getUiChildAt(tile.getGridIndex().getGridId(tileMap.getMapSize()));
        for (let locationId = Locations_Constants.MinId; locationId <= Locations_Constants.MaxId; ++locationId) {
            if ((tileMap.getIsLocationVisible(locationId)) && (tile.getHasLocationId(locationId))) {
                img?.setIsVisible(true);
                return;
            }
        }

        img?.setIsVisible(false);
    }
    private _onNotifyBwOverridingSkinIdChanged(): void {
        this.updateCoZone();
    }
    private _onNotifyGridMarkAdded(e: Egret_Egret.Event<Notifications_Mapping.Mapping["GridMarkAdded"]>): void {
        const data = Helpers_Misc.getExisted(e.data);
        if (data.war === this._tileMap?.getWar()) {
            this._updateMarkGrid(data.gridId);
        }
    }
    private _onNotifyGridMarkDeleted(e: Egret_Egret.Event<Notifications_Mapping.Mapping["GridMarkDeleted"]>): void {
        const data = Helpers_Misc.getExisted(e.data);
        if (data.war === this._tileMap?.getWar()) {
            this._updateMarkGrid(data.gridId);
        }
    }
    private _onNotifyHiddenGridMarkTypeIdListChanged(e: Egret_Egret.Event<Notifications_Mapping.Mapping["HiddenGridMarkTypeIdListChanged"]>): void {
        const data = Helpers_Misc.getExisted(e.data);
        if (data.war === this._tileMap?.getWar()) {
            this.resetMarkLayer();
        }
    }
    private _onNotifyGridMarkListChanged(e: Egret_Egret.Event<Notifications_Mapping.Mapping["GridMarkListChanged"]>): void {
        const data = Helpers_Misc.getExisted(e.data);
        if (data.war === this._tileMap?.getWar()) {
            this.resetMarkLayer();
        }
    }
    private _onNotifyBwPlayerPlayerIndexArrayForShowMarkedGridUpdated(e: Egret_Egret.Event<Notifications_Mapping.Mapping["BwPlayerPlayerIndexArrayForShowMarkedGridUpdated"]>): void {
        const data = Helpers_Misc.getExisted(e.data);
        if (data.player.getWar() === this._tileMap?.getWar()) {
            this.resetMarkLayer();
        }
    }

    private _onNotifyUserSettingsOpacitySettingsChanged(): void {
        this._updateOpacityForTileLayers();
    }
    private _onNotifyBwBoardViewTransformChanged(e: Egret_Egret.Event<Notifications_Mapping.Mapping["BwBoardViewTransformChanged"]>): void {
        const tileMap = this._tileMap;
        if ((tileMap == null) || (Helpers_Misc.getExisted(e.data).war !== tileMap.getRawWar())) {
            return;
        }

        tileMap.forEachTile(tile => tile.flushDataToView());
        this._updateBorderLayer();
        this._gridBorder.refresh(this._getVisualMapSize());
        this._repositionLocationAndMarkLayers();
        this._resetObjectLayerZOrder();
        this._initCoZoneContainer();
        this.updateCoZone();
    }

    private _getBoardViewTransformId(): Geometries_Constants.BoardViewTransformId {
        return this._tileMap?.getRawWar()?.getView()?.getBoardViewTransformId() ?? Geometries_Constants.BoardViewTransformId.Identity;
    }
    private _getVisualMapSize(): AuxiliaryTypes_MapSize.MapSize {
        const mapSize = Helpers_Misc.getExisted(this._tileMap).getMapSize();
        return Geometries_Utils_BoardViewTransform.getVisualMapSize(mapSize, this._getBoardViewTransformId());
    }
    private _resetObjectLayerZOrder(): void {
        const sorted = [...this._tileViewArray].sort((v1, v2) => {
            const d1 = v1.getViewData();
            const d2 = v2.getViewData();
            return (d1.gridY - d2.gridY) || (d1.gridX - d2.gridX);
        });
        const objectLayer = this._objectLayer;
        for (let i = 0; i < sorted.length; ++i) {
            objectLayer.setUiChildIndex(sorted[i].getImgObject(), i);
        }
    }
    private _repositionLocationAndMarkLayers(): void {
        const tileMap = this._tileMap;
        if (tileMap == null) {
            return;
        }

        const mapSize       = tileMap.getMapSize();
        const mapWidth      = mapSize.getWidth();
        const mapHeight     = mapSize.getHeight();
        const transformId   = this._getBoardViewTransformId();
        const locationLayer = this._locationLayer;
        const markLayer     = this._markLayer;
        const gridWidth     = getGridWidth();
        const gridHeight    = getGridHeight();
        for (let y = 0; y < mapHeight; ++y) {
            for (let x = 0; x < mapWidth; ++x) {
                const gridId            = y * mapWidth + x;
                const { x: vx, y: vy }  = Geometries_Utils_BoardViewTransform.getVisualGridXY(x, y, mapSize, transformId);
                const pixelX            = vx * gridWidth;
                const pixelY            = vy * gridHeight;

                const imgLocation = locationLayer.getUiChildAt(gridId);
                if (imgLocation) {
                    imgLocation.setX(pixelX);
                    imgLocation.setY(pixelY);
                }

                const imgMark = markLayer.getUiChildAt(gridId);
                if (imgMark) {
                    imgMark.setX(pixelX);
                    imgMark.setY(pixelY);
                }
            }
        }
    }

    private _updateGridBorderLayerVisible(): void {
        this._gridBorder.setIsVisible(Users_Model.getSelfSettingsIsShowGridBorder());
    }

    private _updateOpacityForTileLayers(): void {
        const opacitySettings = Users_Model.getSelfSettingsOpacitySettings();
        this._baseLayer.setAlpha((opacitySettings?.getTileBaseOpacity() ?? 100) / 100);
        this._objectLayer.setAlpha((opacitySettings?.getTileObjectOpacity() ?? 100) / 100);
        this._decorationLayer.setAlpha((opacitySettings?.getTileDecorationOpacity() ?? 100) / 100);
    }

    private _updateBorderLayer(): void {
        const tileMap = this._tileMap;
        if (tileMap == null) {
            return;
        }

        this._mapBorder.refresh(this._getVisualMapSize());
    }
}

function getGridMarkDataArray(war: BaseWar_Model_War.War): GridIdAndMarkTypeId[] {
    if (war instanceof MultiPlayerWar_Model_MpwWar.MpwWar) {
        const player = war.getPlayerLoggedIn();
        if (player == null) {
            return [];
        }

        const hiddenGridMarkTypeIdList = player.getHiddenGridMarkTypeIdList();
        return player.getGridMarkList().filter(v => !hiddenGridMarkTypeIdList.includes(v.getMarkTypeId()));

    } else if ((war instanceof MapEditor_Models_MeWar.MeWar) || (war instanceof ReplayWar_Model_RwWarBase.RwWarBase)) {
        const data                      = war.getGridMarkData();
        const hiddenGridMarkTypeIdList  = data.getHiddenMarkTypeIdList();
        return data.getGridIdAndMarkTypeIdList().filter(v => !hiddenGridMarkTypeIdList.includes(v.getMarkTypeId()));

    } else if (war instanceof SinglePlayerWars_War.War) {
        const data                      = war.getSaveSlotExtraData().getGridMarkData();
        const hiddenGridMarkTypeIdList  = data?.getHiddenMarkTypeIdList() ?? [];
        return data?.getGridIdAndMarkTypeIdList().filter(v => !hiddenGridMarkTypeIdList.includes(v.getMarkTypeId())) ?? [];

    } else {
        // TODO
        return [];
    }
}
