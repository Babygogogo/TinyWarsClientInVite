import {
    FloatText,
    GameConfigs_Provider,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_GameFlow,
    Helpers_ImageSource,
    Helpers_Misc,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    RogueLike_Mains_Gateway,
    Ui_Components_UiListItemRenderer,
    Ui_Components_UiPanel,
    type GameConfigs_GameConfig,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiCoInfo,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiListItemRenderer,
    type Ui_Interfaces_IUiScrollList,
    type Ui_Types_UiListItemData,
} from "../../internal.ts";

export interface OpenData {
    rlwCampaignId : number;
}
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!    : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!      : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle! : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnClose!   : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelTips!  : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _listCo!     : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForCoRenderer>;
    private readonly _uiCoInfo!   : Ui_Interfaces_IUiCoInfo.IUiCoInfo;
    private readonly _btnConfirm! : Ui_Interfaces_IUiButton.IUiButton;

    private _gameConfig   : GameConfigs_GameConfig.GameConfig | null = null;
    private _selectedCoId : number | null = null;
    private _isRequesting = false;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnClose,   callback : this.closePanel },
            { ui : this._btnConfirm, callback : this._onTouchedBtnConfirm },
        ]);
        this._setNotifyListenerArray([
            { type : "LanguageChanged",     callback : this._onNotifyLanguageChanged },
            { type : "MsgRlwStartRun",      callback : this._onNotifyMsgRlwStartRun },
            { type : "MsgRlwStartRunFailed",callback : this._onNotifyMsgRlwStartRunFailed },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._listCo.setItemRendererClass(CoRenderer);
    }
    protected override async _onOpened(): Promise<void> {
        await super._onOpened();
        await this._uiCoInfo.open();
    }
    protected override async _doApplyOpenData(): Promise<void> {
        this._isRequesting = false;
        this._updateConfirmBtnState();
        await this._updateView();
    }
    protected override async _onClosed(): Promise<void> {
        this._isRequesting = false;
        await this._listCo.removeAllItems();
        await this._uiCoInfo.close();
        await super._onClosed();
    }

    public setSelectedCoId(coId: number): void {
        if (this._selectedCoId === coId) {
            return;
        }
        this._selectedCoId = coId;
        const index = this._listCo.getRevisedFirstIndex(v => v?.coId === coId);
        this._listCo.setSelectedItemIndex(index);
        this._updatePreviewCoInfo();
    }

    private _onTouchedBtnConfirm(): void {
        if (this._isRequesting) {
            return;
        }
        const openData = this.getOpenData();
        const coId     = this._selectedCoId;
        if ((openData == null) || (coId == null)) {
            FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }

        this._isRequesting = true;
        this._updateConfirmBtnState();
        RogueLike_Mains_Gateway.reqRlwStartRun(openData.rlwCampaignId, coId);
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }

    private _onNotifyMsgRlwStartRun(): void {
        this._isRequesting = false;
        this.closePanel();
        GamePanels_Manager.closePanel(GamePanels_Dict.getDict().RlwCampaignListPanel);
        Helpers_GameFlow.gotoRlwCampPanel();
    }

    private _onNotifyMsgRlwStartRunFailed(): void {
        this._isRequesting = false;
        this._updateConfirmBtnState();
    }

    private async _updateView(): Promise<void> {
        this._updateComponentsForLanguage();

        const gameConfig = await GameConfigs_Provider.getLatestGameConfig();
        this._gameConfig = gameConfig;
        const coIds      = gameConfig.getEnabledRlwInitialCoIdArray();
        const dataArray  : DataForCoRenderer[] = coIds.map(coId => ({
            coId,
            gameConfig,
            panel : this,
        }));
        await this._listCo.bindData(dataArray);

        if (coIds.length > 0) {
            this._selectedCoId = coIds[0];
            this._listCo.setSelectedItemIndex(0);
            await this._updatePreviewCoInfo();
        } else {
            this._selectedCoId = null;
        }
        this._updateConfirmBtnState();
    }

    private _updateComponentsForLanguage(): void {
        this._labelTitle.setLangText(Lang_TextType.TextType.RlwNewRun);
        this._labelTips.setLangText(Lang_TextType.TextType.A1041);
        this._btnConfirm.setLangText(Lang_TextType.TextType.B0026);
    }

    private _updateConfirmBtnState(): void {
        const canConfirm = (!this._isRequesting) && (this._selectedCoId != null);
        this._btnConfirm.setIsTouchEnabled(canConfirm);
        this._btnConfirm.setAlpha(canConfirm ? 1 : 0.5);
    }

    private async _updatePreviewCoInfo(): Promise<void> {
        const gameConfig = this._gameConfig;
        const coId       = this._selectedCoId;
        if ((gameConfig == null) || (coId == null)) {
            return;
        }

        const uiCoInfo = this._uiCoInfo;
        uiCoInfo.setOpenData({
            gameConfig : gameConfig,
            coId       : coId,
        });
        await uiCoInfo.applyOpenData();
    }
}

interface DataForCoRenderer extends Ui_Types_UiListItemData.UiListItemData {
    coId       : number;
    gameConfig : GameConfigs_GameConfig.GameConfig;
    panel      : Panel;
}
class CoRenderer
    extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForCoRenderer>
    implements Ui_Interfaces_IUiListItemRenderer.IUiListItemRenderer<DataForCoRenderer> {
    private readonly _imgCoHead!       : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _labelCoName!     : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelEnergyType! : Ui_Interfaces_IUiLabel.IUiLabel;

    public updateOnLoadedSkin(): void {
        this._applySettingsForWholeTouch();
    }
    protected override _doApplyOpenData(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }
        const { coId, gameConfig } = openData;
        const coCfg                = Helpers_Misc.getExisted(gameConfig.getCoBasicCfg(coId));
        this._imgCoHead.loadSource(Helpers_ImageSource.getCoHead(gameConfig, coId) ?? Lang_Constants.UndefinedError);
        this._labelCoName.setText(coCfg.getName());
        this._labelEnergyType.setText(Lang_Utils.getCoEnergyTypeName(coCfg.getCoEnergyTypeId()) ?? Lang_Constants.UndefinedError);
    }
    public override onItemTapEvent(): void {
        const openData = this.getOpenData();
        if (openData != null) {
            openData.panel.setSelectedCoId(openData.coId);
        }
    }
}
