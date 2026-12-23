import {
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_Misc,
    Lang_Constants, Lang_TextType,
    MapEditor_Models_MeModel,
    Tiles_Constants_Common,
    Tiles_TileViewBox,
    Tiles_TileViewBoxPool,
    Ui_Components_UiListItemRenderer,
    Ui_Components_UiPanel,
    Units_UnitView,
    Units_UnitViewPool,
    type GameConfigs_GameConfig,
    type MapEditor_Models_MeWar,
    type MapEditor_Models_MeTypes,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiLayout,
    type Ui_Interfaces_IUiScroller,
    type Ui_Interfaces_IUiScrollList,
    type Ui_Types_UiListItemData,
} from "../../internalLegacy.ts";

export interface OpenData {
    war     : MapEditor_Models_MeWar.MeWar;
}
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!              : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!                : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!           : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnClose!             : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _scrData!              : Ui_Interfaces_IUiScroller.IUiScroller<Ui_Interfaces_IUiLayout.IUiLayout>;
    private readonly _groupData!            : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _listTile!             : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForTileRenderer>;
    private readonly _listUnit!             : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForUnitRenderer>;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged",                     callback : this._onNotifyLanguageChanged },
            { type : "UnitAndTileTextureVersionChanged",    callback : this._onNotifyUnitAndTileTextureVersionChanged },
        ]);
        this._setUiListenerArray([
            { ui : this._btnClose,               callback : this.closePanel },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._listTile.setItemRendererClass(TileRenderer);
        this._listUnit.setItemRendererClass(UnitRenderer);
    }
    protected override async _doApplyOpenData(): Promise<void> {
        this._updateView();
    }
    protected override async _onClosed(): Promise<void> {
        await Promise.all([
            this._listTile.removeAllItems(),
            this._listUnit.removeAllItems(),
        ]);

        await super._onClosed();
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    // Callbacks.
    ////////////////////////////////////////////////////////////////////////////////////////////////////
    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }

    private _onNotifyUnitAndTileTextureVersionChanged(): void {
        this._updateView();
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    // Functions for view.
    ////////////////////////////////////////////////////////////////////////////////////////////////////
    private async _updateView(): Promise<void> {
        this._updateComponentsForLanguage();

        await this._updateListTile();
        await this._updateListUnit();
        this._groupData.arrangeItems();
        this._scrData.updateOnItemsChanged();
    }

    private _updateComponentsForLanguage(): void {
        this._labelTitle.setLangText(Lang_TextType.TextType.B1244);
    }

    private async _updateListTile(): Promise<void> {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const dictForTileBases      = new Map<number, DataForTileRenderer>();
        const dictForTileObjects    = new Map<number, DataForTileRenderer>();
        const gameConfig            = war.getGcData();
        for (const tile of war.getTileMap().getAllTiles()) {
            const tileObjectType    = tile.getObjectTypeId();
            const tileBaseType      = tile.getBaseTypeId();
            const tileType          = tile.getTileTypeId();
            const playerIndex       = tile.getPlayerIndex();

            if (tileObjectType == Tiles_Constants_Common.ObjectTypeId.Empty) {
                if (dictForTileBases.has(tileBaseType)) {
                    ++Helpers_Misc.getExisted(dictForTileBases.get(tileBaseType)).count;
                } else {
                    dictForTileBases.set(tileBaseType, {
                        baseType   : tileBaseType,
                        objectType : null,
                        count      : 1,
                        tileType,
                        playerIndex,
                        gameConfig,
                    });
                }
            } else {
                if (dictForTileObjects.has(tileObjectType)) {
                    ++Helpers_Misc.getExisted(dictForTileObjects.get(tileObjectType)).count;
                } else {
                    dictForTileObjects.set(tileObjectType, {
                        baseType   : null,
                        objectType : tileObjectType,
                        count      : 1,
                        tileType,
                        playerIndex,
                        gameConfig,
                    });
                }
            }
        }

        const dataList : DataForTileRenderer[] = [];
        for (const [, v] of dictForTileBases) {
            dataList.push(v);
        }
        for (const [, v] of dictForTileObjects) {
            dataList.push(v);
        }
        await this._listTile.bindData(dataList.sort((v1, v2) => {
            if (v1.tileType !== v2.tileType) {
                return v1.tileType - v2.tileType;
            } else {
                return v1.playerIndex - v2.playerIndex;
            }
        }));
    }

    private async _updateListUnit(): Promise<void> {
        const dict = new Map<number, Map<number, DataForUnitRenderer>>();
        for (const unit of this.getOpenData()?.war.getUnitMap().getAllUnits() ?? []) {
            const unitType = unit.getUnitTypeId();
            if (!dict.has(unitType)) {
                dict.set(unitType, new Map());
            }

            const subDict       = Helpers_Misc.getExisted(dict.get(unitType));
            const playerIndex   = unit.getPlayerIndex();
            if (subDict.has(playerIndex)) {
                ++Helpers_Misc.getExisted(subDict.get(playerIndex)).count;
            } else {
                subDict.set(playerIndex, {
                    count           : 1,
                    dataForDrawUnit : {
                        unitType,
                        playerIndex,
                    },
                });
            }
        }

        const dataList: DataForUnitRenderer[] = [];
        for (const [, subDict] of dict) {
            for (const [, v] of subDict) {
                dataList.push(v);
            }
        }
        await this._listUnit.bindData(dataList.sort((v1, v2) => {
            const d1 = v1.dataForDrawUnit;
            const d2 = v2.dataForDrawUnit;
            const p1 = d1.playerIndex;
            const p2 = d2.playerIndex;
            if (p1 !== p2) {
                return p1 - p2;
            } else {
                return d1.unitType - d2.unitType;
            }
        }));
    }
}

interface DataForTileRenderer extends Ui_Types_UiListItemData.UiListItemData {
    baseType    : number | null;
    objectType  : number | null;
    count       : number;
    tileType    : number;
    playerIndex : number;
    gameConfig  : GameConfigs_GameConfig.GameConfig;
}
class TileRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForTileRenderer> {
    private readonly _group!        : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelNum!     : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _conTileView!  : Ui_Interfaces_IUiContainer.IUiContainer;

    private _tileView               : Tiles_TileViewBox.TileViewBox | undefined;

    protected override async _onOpened(): Promise<void> {
        await super._onOpened();

        if (this._tileView == null) {
            const view      = Tiles_TileViewBoxPool.TileViewBoxPool.getInstance().acquire();
            this._tileView  = view;
            this._conTileView.addUiChild(view);

            this._updateTileView();
        }
    }
    protected override _doApplyOpenData(): void {
        this._updateView();
    }
    protected override async _onClosed(): Promise<void> {
        if (this._tileView) {
            const view = this._tileView;
            this._conTileView.removeUiChild(view);

            Tiles_TileViewBoxPool.TileViewBoxPool.getInstance().release(view);
            delete this._tileView;
        }

        await super._onClosed();
    }

    private _updateView(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }
        this._labelNum.setText(`${openData.count}`);

        this._updateTileView();
    }

    private _updateTileView(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const tileView = this._tileView?.getView();
        tileView?.loadViewData({
            baseTypeId    : openData.baseType ?? -1,
            baseShapeId   : 0,
            objectTypeId  : openData.objectType ?? -1,
            objectShapeId : 0,
            skinId        : openData.playerIndex,
        }, true);
        tileView?.refreshAllViews();
    }
}

interface DataForUnitRenderer extends Ui_Types_UiListItemData.UiListItemData {
    count           : number;
    dataForDrawUnit : MapEditor_Models_MeTypes.DataForDrawUnit;
}
class UnitRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForUnitRenderer> {
    private readonly _group!        : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelNum!     : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _conUnitView!  : Ui_Interfaces_IUiContainer.IUiContainer;

    private _unitView               : Units_UnitView.UnitView | undefined;

    public updateOnLoadedSkin(): void {
        this._applySettingsForWholeTouch();
    }
    protected override async _onOpened(): Promise<void> {
        await super._onOpened();

        if (this._unitView == null) {
            const view      = Units_UnitViewPool.UnitViewPool.getInstance().acquire();
            this._unitView  = view;
            this._conUnitView.addUiChild(view);

            this._updateUnitView();
        }
    }
    protected override async _onClosed(): Promise<void> {
        if (this._unitView) {
            const view = this._unitView;
            this._conUnitView.removeUiChild(view);

            Units_UnitViewPool.UnitViewPool.getInstance().release(view);
            delete this._unitView;
        }

        await super._onClosed();
    }

    protected override _doApplyOpenData(): void {
        this._updateView();
    }

    public onItemTapEvent(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        GamePanels_Manager.closePanel(GamePanels_Dict.getDict().MeChooseUnitPanel);
        Helpers_Misc.getExisted(MapEditor_Models_MeModel.getWar()).getDrawer().setModeDrawUnit(openData.dataForDrawUnit);
    }

    private _updateView(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        this._labelNum.setText(`${openData.count}`);

        this._updateUnitView();
    }

    private _updateUnitView(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const dataForDrawUnit   = openData.dataForDrawUnit;
        const unitView          = this._unitView;
        unitView?.loadViewData({
            unitTypeId  : dataForDrawUnit.unitType,
            playerIndex : dataForDrawUnit.playerIndex,
            skinId      : dataForDrawUnit.playerIndex,
        }, true);
        unitView?.refreshAllViews();
    }
}
