import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_Misc,
    Lang_TextType,
    Lang_Utils,
    type Notifications_Mapping,
    RogueLike_Mains_Provider,
    RogueLike_Managements_Gateway,
    RogueLike_Managements_Provider,
    Ui_Components_UiListItemRenderer,
    Ui_Components_UiPanel,
    Users_Model,
    type Egret_Egret,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiScrollList,
    type Ui_Types_UiListItemData,
} from "../../../internal.ts";

export type OpenData = void;
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!              : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!                : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!           : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnClose!             : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnCreateCampaign!    : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _listCampaign!         : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForCampaignRenderer>;
    private readonly _labelNoData!          : Ui_Interfaces_IUiLabel.IUiLabel;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged",     callback : this._onNotifyLanguageChanged },
            { type : "MsgRmCreateCampaign", callback : this._onNotifyMsgRmCreateCampaign },
        ]);
        this._setUiListenerArray([
            { ui : this._btnClose,          callback : this.closePanel },
            { ui : this._btnCreateCampaign, callback : this._onTouchedBtnCreateCampaign },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._listCampaign.setItemRendererClass(CampaignRenderer);

        this._updateView();
    }
    protected override async _doApplyOpenData(): Promise<void> {
        this._updateView();
    }
    protected override async _onClosed(): Promise<void> {
        await this._listCampaign.removeAllItems();

        await super._onClosed();
    }

    private _onTouchedBtnCreateCampaign(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.B1134),
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.AreYouSureYouWantToContinue),
            callback   : () => RogueLike_Managements_Gateway.reqRmCreateCampaign(),
        });
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }

    private _onNotifyMsgRmCreateCampaign(): void {
        FloatText.showLang(Lang_TextType.TextType.OperationSucceeded);
        this._updateComponentsForListCampaign();
    }

    private _updateView(): void {
        this._updateComponentsForLanguage();

        this._updateTopButtons();
        this._updateComponentsForListCampaign();
    }

    private _updateComponentsForLanguage(): void {
        this._labelTitle.setLangText(Lang_TextType.TextType.RogueLikeManagement);
        this._labelNoData.setLangText(Lang_TextType.TextType.B0278);
    }

    private _updateTopButtons(): void {
        this._btnCreateCampaign.setIsVisible(Users_Model.getIsSelfRogueLikeManager());
    }

    private async _updateComponentsForListCampaign(): Promise<void> {
        const label = this._labelNoData;
        const list  = this._listCampaign;
        const rlwCampaignIdArray = Users_Model.getIsSelfRogueLikeManager()
            ? await RogueLike_Managements_Provider.getAllCampaignIdArray()
            : await RogueLike_Managements_Provider.getDesigningCampaignIdArray();
        if (!rlwCampaignIdArray?.length) {
            label.setIsVisible(true);
            await list.removeAllItems();
        } else {
            label.setIsVisible(false);

            const dataArray: DataForCampaignRenderer[] = rlwCampaignIdArray
                .sort((v1, v2) => v1 - v2)
                .map((v, index) => ({ index, rlwCampaignId : v }));
            await list.bindData(dataArray);
        }
    }
}

interface DataForCampaignRenderer extends Ui_Types_UiListItemData.UiListItemData {
    index         : number;
    rlwCampaignId : number;
}
class CampaignRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForCampaignRenderer> {
    private readonly _imgBg!     : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _labelName! : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnModify! : Ui_Interfaces_IUiButton.IUiButton;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged",     callback : this._onNotifyLanguageChanged },
            { type : "MsgRmSetCampaignName", callback : this._onNotifyMsgRmSetCampaignName },
        ]);
        this._setUiListenerArray([
            { ui : this._btnModify, callback : this._onTouchedBtnModify },
        ]);
    }

    protected override _doApplyOpenData(): void {
        this._updateComponentsForLanguage();
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }
    private _onNotifyMsgRmSetCampaignName(e: Egret_Egret.Event<Notifications_Mapping.Mapping["MsgRmSetCampaignName"]>): void {
        const data = (Helpers_Misc.getExisted(e.data)).msg;
        if ((data.getRlwCampaignId() ?? 0) === this.getOpenData()?.rlwCampaignId) {
            this._updateLabelName();
        }
    }

    private _onTouchedBtnModify(): void {
        const rlwCampaignId = this.getOpenData()?.rlwCampaignId;
        if (rlwCampaignId == null) {
            return;
        }
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RmCampaignCommandsPanel, {
            rlwCampaignId : rlwCampaignId,
        });
    }

    private _updateComponentsForLanguage(): void {
        this._btnModify.setLangText(Lang_TextType.TextType.B0317);
        this._updateLabelName();
    }

    private async _updateLabelName(): Promise<void> {
        const label = this._labelName;
        label.setText(``);

        const rlwCampaignId = this.getOpenData()?.rlwCampaignId;
        if (rlwCampaignId == null) {
            return;
        }

        const campaignInfo = await RogueLike_Mains_Provider.getCampaignInfo(rlwCampaignId);
        if (rlwCampaignId === this.getOpenData()?.rlwCampaignId) {
            label.setText(`#${rlwCampaignId} ${Lang_Utils.getLanguageText({ textArray : campaignInfo?.getNameArray() }) ?? Lang_Utils.getText(Lang_TextType.TextType.B0277)}`);
        }
    }
}
