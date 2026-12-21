import {
    Lang_TextType,
    Lang_Utils,
    Timer_TimerModel,
    Tween_Executor,
    UiBridges_MapPreviewActions,
    Ui_Components_UiPanel,
    Ui_Types_UiHorizontalAlign,
    Ui_Types_UiVerticalAlign,
    type AuxiliaryTypes_AuxiliaryTypes,
    type GameConfigs_GameConfig,
    type Notifications_Mapping,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiLayout,
    type Ui_Interfaces_IUiPanel,
    type Ui_Interfaces_IUiZoomableMap,
} from "../../internalLegacy.ts";
import type { MapRawData } from "../../proto/schema/CommonProto/Map/MapRawData.ts";
import type { SerialPlayer } from "../../proto/schema/CommonProto/WarSerialization/SerialPlayer.ts";
import type { SerialWar } from "../../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

export interface OpenData {
    warInfo?    : {
        warData             : SerialWar;
        showInitialWarData  : boolean;
        overridingPlayers   : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
    },
    mapInfo?    : {
        mapRawData          : MapRawData;
        gameConfig          : GameConfigs_GameConfig.GameConfig;
        overridingPlayers   : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
    },
}
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!          : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _btnReplay!        : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRating!        : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _layoutTopRight!   : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _btnPlay!          : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnDesigner!      : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnEdit!          : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRotate!        : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnClose!         : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _uiZoomMap!        : Ui_Interfaces_IUiZoomableMap.IUiZoomableMap;
    private readonly _labelNoData!      : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelMapName!     : Ui_Interfaces_IUiLabel.IUiLabel;

    private _revisedMapRawData          : MapRawData | null = null;
    private _previewMeta                : UiBridges_MapPreviewActions.MapPreviewMeta | null = null;
    private _applyToken                 = 0;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnClose,       callback : this.closePanel },
            { ui : this._btnEdit,        callback : this._onTouchedBtnEdit },
            { ui : this._btnRotate,      callback : this._onTouchedBtnRotate },
            { ui : this._btnPlay,        callback : this._onTouchedBtnPlay },
            { ui : this._btnDesigner,    callback : this._onTouchedBtnDesigner },
            { ui : this._btnReplay,      callback : this._onTouchedBtnReplay },
            { ui : this._btnRating,      callback : this._onTouchedBtnRating },
        ]);
        this._setNotifyListenerArray([
            { type : "LanguageChanged",         callback : this._onNotifyLanguageChanged },
            { type : "MsgMeSubmitNormalMap",    callback : this._onNotifyMsgMeSubmitNormalMap },
            { type : "MsgUserSetMapRating",     callback : this._onNotifyMsgUserSetMapRating },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();

        const uiZoomMap = this._uiZoomMap;
        uiZoomMap.checkAndInitSizerInfo().setSizerOptions({
            width           : { percentage : 80 },
            height          : { percentage : 80 },
            horizontalAlign : { align : Ui_Types_UiHorizontalAlign.UiHorizontalAlign.Center },
            verticalAlign   : { align : Ui_Types_UiVerticalAlign.UiVerticalAlign.Middle },
        });
        uiZoomMap.setTouchListenerEnabled(true);
        uiZoomMap.setMouseWheelListenerEnabled(true);
    }
    protected override async _doApplyOpenData(): Promise<void> {
        const token    = ++this._applyToken;
        const openData = this.getOpenData();
        if (openData == null) {
            this._revisedMapRawData = null;
            this._previewMeta       = null;
            return;
        }

        const revisedMapRawData = await UiBridges_MapPreviewActions.generateRevisedMapRawData(openData);
        if ((token !== this._applyToken) || (this.getOpenData() !== openData)) {
            return;
        }

        const previewMeta = await UiBridges_MapPreviewActions.buildMapPreviewMeta(openData, revisedMapRawData);
        if ((token !== this._applyToken) || (this.getOpenData() !== openData)) {
            return;
        }

        this._revisedMapRawData = revisedMapRawData;
        this._previewMeta       = previewMeta;

        await this._updateView();
    }
    protected async _onClosed(): Promise<void> {
        ++this._applyToken;
        this._revisedMapRawData = null;
        this._previewMeta       = null;
        this._uiZoomMap.clearMap();

        await super._onClosed();
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    // Callbacks.
    ////////////////////////////////////////////////////////////////////////////////////////////////////
    private _onTouchedBtnEdit(): void {
        UiBridges_MapPreviewActions.requestEditPreviewMap(this._revisedMapRawData);
    }
    private _onTouchedBtnRotate(): void {
        this._uiZoomMap.rotateBoardClockwise90();
    }
    private async _onTouchedBtnPlay(): Promise<void> {
        await UiBridges_MapPreviewActions.playPreviewMap(this._revisedMapRawData);
    }
    private _onTouchedBtnDesigner(): void {
        UiBridges_MapPreviewActions.openDesignerProfile(
            this._previewMeta?.designerUserId ?? this._revisedMapRawData?.getDesignerUserId() ?? null,
        );
    }
    private _onTouchedBtnReplay(): void {
        UiBridges_MapPreviewActions.openMapReplays(
            this._previewMeta?.normalMapId ?? this._revisedMapRawData?.getNormalMapId() ?? null,
        );
    }
    private _onTouchedBtnRating(): void {
        UiBridges_MapPreviewActions.ratePreviewMap(
            this._previewMeta?.normalMapId ?? this._revisedMapRawData?.getNormalMapId() ?? null,
        );
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
        void this._refreshPreviewMetaAndView();
    }
    private _onNotifyMsgMeSubmitNormalMap(data: Notifications_Mapping.Mapping["MsgMeSubmitNormalMap"]): void {
        const slotIndex = (data.msg).getSlotIndex() ?? 0;
        UiBridges_MapPreviewActions.confirmOpenSubmittedEditorSlot(slotIndex);
    }
    private _onNotifyMsgUserSetMapRating(): void {
        void this._refreshPreviewMetaAndView();
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    // Functions for view.
    ////////////////////////////////////////////////////////////////////////////////////////////////////
    private async _refreshPreviewMetaAndView(): Promise<void> {
        const token             = this._applyToken;
        const openData          = this.getOpenData();
        const revisedMapRawData = this._revisedMapRawData;
        if (openData == null) {
            return;
        }

        const previewMeta = await UiBridges_MapPreviewActions.buildMapPreviewMeta(openData, revisedMapRawData);
        if ((token !== this._applyToken) || (this.getOpenData() !== openData) || (this._revisedMapRawData !== revisedMapRawData)) {
            return;
        }

        this._previewMeta = previewMeta;
        this._updateBtnRating();
        this._labelMapName.setText(openData.mapInfo ? previewMeta.title : ``);
    }

    private async _updateView(): Promise<void> {
        this._updateComponentsForLanguage();

        this._updateLayoutTopRight();
        this._updateBtnReplay();
        this._updateBtnRating();
        await this.showMap();
    }

    private _updateLayoutTopRight(): void {
        const meta   = this._previewMeta;
        const layout = this._layoutTopRight;
        layout.removeAllItems(false);

        if (meta?.canPlay) {
            layout.addItem(this._btnPlay, false);
        }

        if (meta?.designerUserId != null) {
            layout.addItem(this._btnDesigner, false);
        }

        layout.addItem(this._btnEdit, false);
        layout.addItem(this._btnRotate, false);
        layout.addItem(this._btnClose, false);

        layout.arrangeItems();
    }
    private _updateBtnReplay(): void {
        const normalMapId = this._previewMeta?.normalMapId ?? null;
        this._btnReplay.setIsVisible(normalMapId != null);
    }
    private _updateBtnRating(): void {
        const meta        = this._previewMeta;
        const normalMapId = meta?.normalMapId ?? null;
        const btn         = this._btnRating;
        if (normalMapId == null) {
            btn.setIsVisible(false);
        } else {
            btn.setIsVisible(true);

            const rating = meta?.userRating ?? null;
            btn.setText(`${Lang_Utils.getText(Lang_TextType.TextType.B0363)}:\n${rating != null ? rating : `--`}`);
        }
    }

    private async showMap(): Promise<void> {
        const uiZoomMap     = this._uiZoomMap;
        const labelNoData   = this._labelNoData;
        const labelMapName  = this._labelMapName;
        labelNoData.setIsVisible(false);
        labelMapName.setText(``);

        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        {
            const mapInfo = openData.mapInfo;
            if (mapInfo) {
                labelNoData.setIsVisible(false);
                uiZoomMap.setIsVisible(true);
                uiZoomMap.showMapByMapData({
                    mapRawData        : mapInfo.mapRawData,
                    gameConfig        : mapInfo.gameConfig,
                    overridingPlayers : mapInfo.overridingPlayers,
                });
                labelMapName.setText(this._previewMeta?.title ?? ``);
                return;
            }
        }

        {
            const warInfo = openData.warInfo;
            if (warInfo) {
                labelNoData.setIsVisible(false);
                uiZoomMap.setIsVisible(true);
                await uiZoomMap.showMapByWarData({
                    warData            : warInfo.warData,
                    showInitialWarData : warInfo.showInitialWarData,
                    overridingPlayers  : warInfo.overridingPlayers,
                });
                labelMapName.setText(``);
                return;
            }
        }

        labelNoData.setIsVisible(true);
        labelMapName.setText(``);
        uiZoomMap.setIsVisible(false);
        uiZoomMap.clearMap();
    }

    private _updateComponentsForLanguage(): void {
        this._labelNoData.setLangText(Lang_TextType.TextType.B0278);
        this._btnReplay.setLangText(Lang_TextType.TextType.B0710);
    }

    protected _showOpenAnimation(): Promise<void> {
        Tween_Executor.Executor.reset({
            obj        : this as Ui_Interfaces_IUiPanel.IUiPanel<OpenData>,
            beginProps : { customAlpha : 0 },
            endProps   : { customAlpha : 1 },
        });

        return Timer_TimerModel.wait();
    }
    protected _showCloseAnimation(): Promise<void> {
        Tween_Executor.Executor.reset({
            obj        : this as Ui_Interfaces_IUiPanel.IUiPanel<OpenData>,
            beginProps : { customAlpha : 1 },
            endProps   : { customAlpha : 0 },
        });

        return Timer_TimerModel.wait();
    }
}
