import {
    ForceSkins_Utils,
    Helpers_Misc,
    Lang_Constants, Lang_TextType,
    Lang_Utils,
    Numbers_Utils,
    Players_Constants,
    Stages_Constants,
    Tiles_TileViewBox,
    Tiles_TileViewBoxPool,
    Tween_Executor,
    Ui_Components_UiListItemRenderer,
    Ui_Components_UiPanel,
    type GameConfigs_GameConfig,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiLayout,
    type Ui_Interfaces_IUiScrollList,
    type Ui_Types_UiListItemData,
} from "../../internalLegacy.ts";

export interface OpenData {
    gameConfig          : GameConfigs_GameConfig.GameConfig;
    currentTileType     : number;
    tileTypeArray       : number[];
    callback            : (tileType: number) => void;
}
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!      : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!        : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!   : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnClose!     : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelTips!    : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _listType!     : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForTypeRenderer>;

    private _selectedTileType       : number | null = null;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged",    callback : this._onNotifyLanguageChanged },
        ]);
        this._setUiListenerArray([
            { ui : this._btnClose,       callback : this.closePanel },
        ]);
        this._setIsTouchMaskEnabled(true);
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._listType.setItemRendererClass(TypeRenderer);

    }
    protected override async _doApplyOpenData(): Promise<void> {
        const currentTileType = this.getOpenData()?.currentTileType;
        if (currentTileType == null) {
            return;
        }

        this._selectedTileType = currentTileType;
        this._updateView();
    }
    protected override async _onClosed(): Promise<void> {
        await this._listType.removeAllItems();

        await super._onClosed();
    }

    public checkIsTileTypeSelected(tileType: number): boolean {
        return this._selectedTileType === tileType;
    }
    public updateOnSelectedTileType(tileType: number): void {
        const oldTileType = this._selectedTileType;
        if (oldTileType === tileType) {
            this.getOpenData()?.callback(tileType);
            this.closePanel();
        } else {
            this._selectedTileType = tileType;

            const list      = this._listType;
            const dataArray = list.getBoundDataArray() ?? [];
            const oldIndex  = dataArray.findIndex(v => v?.tileType === oldTileType);
            const newIndex  = dataArray.findIndex(v => v?.tileType === tileType);
            if (oldIndex >= 0) {
                list.updateSingleData(oldIndex, dataArray[oldIndex]);
            }
            if (newIndex >= 0) {
                list.updateSingleData(newIndex, dataArray[newIndex]);
            }
        }
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }

    private _updateView(): void {
        this._updateComponentsForLanguage();

        this._updateListType();
    }

    private _updateComponentsForLanguage(): void {
        this._labelTitle.setLangText(Lang_TextType.TextType.B0516);
        this._labelTips.setLangText(Lang_TextType.TextType.B1249);
    }
    private async _updateListType(): Promise<void> {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const gameConfig    = openData.gameConfig;
        const dataArray     : DataForTypeRenderer[] = [];
        for (const newTileType of openData.tileTypeArray) {
            dataArray.push({
                gameConfig : gameConfig,
                tileType   : newTileType,
                panel      : this,
                callback   : openData.callback,
            });
        }
        await this._listType.bindData(dataArray);

        const rowCount = Math.ceil(dataArray.length / 4);
        this._group.setUnscaledManualHeight(Numbers_Utils.getValueInRange({
            rawValue : rowCount * 36 + (rowCount - 1) * 10 + 80,
            minValue : 200,
            maxValue : Stages_Constants.Dimension.DesignMinHeight,
        }));
    }
}

interface DataForTypeRenderer extends Ui_Types_UiListItemData.UiListItemData {
    gameConfig  : GameConfigs_GameConfig.GameConfig;
    tileType    : number;
    callback    : (tileType: number) => void;
    panel       : Panel;
}
class TypeRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForTypeRenderer> {
    private readonly _conTileView!  : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _imgSelected!  : Ui_Interfaces_IUiImage.IUiImage;

    private readonly _layoutName!   : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _labelType!    : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelId!      : Ui_Interfaces_IUiLabel.IUiLabel;

    private _tileView               : Tiles_TileViewBox.TileViewBox | undefined;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged",     callback : this._onNotifyLanguageChanged },
        ]);
        this._applySettingsForWholeTouch();
    }
    protected override async _onOpened(): Promise<void> {
        await super._onOpened();

        {
            const imgSelected = this._imgSelected;
            imgSelected.setAlpha(0);
            Tween_Executor.Executor.removeTweens(imgSelected);
            Tween_Executor.Executor.get(imgSelected, { loop : true })
                .to({ customAlpha : 0.6 }, 500)
                .to({ customAlpha : 0 }, 500);
        }

        if (this._tileView == null) {
            const view      = Tiles_TileViewBoxPool.TileViewBoxPool.getInstance().acquire();
            this._tileView  = view;
            this._conTileView.addUiChild(view);

            this._updateTileView();
        }
    }
    protected override async _onClosed(): Promise<void> {
        if (this._tileView) {
            const view = this._tileView;
            this._conTileView.removeUiChild(view);

            Tiles_TileViewBoxPool.TileViewBoxPool.getInstance().release(view);
            delete this._tileView;
        }

        Tween_Executor.Executor.removeTweens(this._imgSelected);

        await super._onClosed();
    }

    protected override async _doApplyOpenData(): Promise<void> {
        this._updateComponentsForLanguage();

        this._updateLabelId();
        this._updateLabelType();
        this._updateTileView();
        this._updateImgSelected();
    }

    public onItemTapEvent(): void {
        const data = this.getOpenData();
        data?.panel.updateOnSelectedTileType(data.tileType);
    }

    private _onNotifyLanguageChanged(): void {        // DONE
        this._updateComponentsForLanguage();
    }

    private _updateComponentsForLanguage(): void {
        this._updateLabelType();
    }

    private _updateLabelType(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        this._labelType.setText(Lang_Utils.getTileName(openData.tileType, openData.gameConfig) ?? Lang_Constants.UndefinedError);
        this._layoutName.arrangeItems();
    }
    private _updateLabelId(): void {
        this._labelId.setText(`#${this.getOpenData()?.tileType}`);
        this._layoutName.arrangeItems();
    }
    private _updateTileView(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const tileType      = openData.tileType;
        const gameConfig    = openData.gameConfig;
        const tileView      = this._tileView?.getView();
        tileView?.loadViewData({
            baseTypeId    : Helpers_Misc.getExisted(gameConfig.getTileBaseTypeByTileType(tileType)),
            baseShapeId   : 0,
            objectTypeId  : Helpers_Misc.getExisted(gameConfig.getTileObjectTypeByTileType(tileType)),
            objectShapeId : 0,
            skinId        : ForceSkins_Utils.getDefaultSkinId(Players_Constants.PlayerIndex.Neutral),
        }, true);
        tileView?.refreshAllViews();
    }
    private _updateImgSelected(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        this._imgSelected.setIsVisible(openData.panel.checkIsTileTypeSelected(openData.tileType));
    }
}
