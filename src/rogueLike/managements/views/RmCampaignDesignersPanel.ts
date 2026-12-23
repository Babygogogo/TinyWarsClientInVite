import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Lang_TextType,
    Lang_Utils,
    RogueLike_Mains_Provider,
    RogueLike_Managements_Gateway,
    Ui_Components_UiListItemRenderer,
    Ui_Components_UiPanel,
    Users_Model,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiScrollList,
    type Ui_Types_UiListItemData,
} from "../../../internalLegacy.ts";

export interface OpenData {
    rlwCampaignId : number;
}
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!        : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!          : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!     : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnClose!       : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnAddDesigner! : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _listDesigner!   : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForDesignerRenderer>;
    private readonly _labelNoData!    : Ui_Interfaces_IUiLabel.IUiLabel;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged",              callback : this._onNotifyLanguageChanged },
            { type : "MsgRmUpdateCampaignDesigners", callback : this._onNotifyMsgRmUpdateCampaignDesigners },
        ]);
        this._setUiListenerArray([
            { ui : this._btnClose,       callback : this.closePanel },
            { ui : this._btnAddDesigner, callback : this._onTouchedBtnAddDesigner },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._listDesigner.setItemRendererClass(DesignerRenderer);

        this._updateView();
    }
    protected override async _doApplyOpenData(): Promise<void> {
        this._updateView();
    }
    protected override async _onClosed(): Promise<void> {
        await this._listDesigner.removeAllItems();

        await super._onClosed();
    }

    private async _onTouchedBtnAddDesigner(): Promise<void> {
        const rlwCampaignId = this.getOpenData()?.rlwCampaignId;
        if (rlwCampaignId == null) {
            return;
        }

        const campaignInfo = await RogueLike_Mains_Provider.getCampaignInfo(rlwCampaignId);
        if (campaignInfo == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonSearchMultiUserPanel, {
            getTitleText      : () => Lang_Utils.getText(Lang_TextType.TextType.B1138),
            minChooseCount    : 1,
            maxChooseCount    : 5,
            callbackOnConfirm : userIdArray => {
                const userIdSet = new Set(campaignInfo.getDesignerUserIdArray());
                let hasAdded    = false;
                for (const userId of userIdArray) {
                    if (!userIdSet.has(userId)) {
                        userIdSet.add(userId);
                        hasAdded = true;
                    }
                }
                if (hasAdded) {
                    RogueLike_Managements_Gateway.reqRmUpdateCampaignDesigners(rlwCampaignId, [...userIdSet].sort((v1, v2) => v1 - v2));
                }
            },
        });
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }

    private _onNotifyMsgRmUpdateCampaignDesigners(): void {
        FloatText.showLang(Lang_TextType.TextType.OperationSucceeded);
        this._updateComponentsForListDesigner();
    }

    private _updateView(): void {
        this._updateComponentsForLanguage();

        this._updateTopButtons();
        this._updateComponentsForListDesigner();
    }

    private _updateComponentsForLanguage(): void {
        this._labelTitle.setLangText(Lang_TextType.TextType.B1136);
        this._labelNoData.setLangText(Lang_TextType.TextType.B0278);
    }

    private _updateTopButtons(): void {
        this._btnAddDesigner.setIsVisible(Users_Model.getIsSelfRogueLikeManager());
    }

    private async _updateComponentsForListDesigner(): Promise<void> {
        const rlwCampaignId = this.getOpenData()?.rlwCampaignId;
        if (rlwCampaignId == null) {
            return;
        }

        const label               = this._labelNoData;
        const list                = this._listDesigner;
        const designerUserIdArray = (await RogueLike_Mains_Provider.getCampaignInfo(rlwCampaignId))?.getDesignerUserIdArray();
        if (!designerUserIdArray?.length) {
            label.setIsVisible(true);
            await list.removeAllItems();
        } else {
            label.setIsVisible(false);

            const dataArray: DataForDesignerRenderer[] = designerUserIdArray
                .concat()
                .sort((v1, v2) => v1 - v2)
                .map((v, index) => ({
                    index          : index,
                    designerUserId : v,
                    rlwCampaignId  : rlwCampaignId,
                }));
            await list.bindData(dataArray);
        }
    }
}

interface DataForDesignerRenderer extends Ui_Types_UiListItemData.UiListItemData {
    index          : number;
    rlwCampaignId  : number;
    designerUserId : number;
}
class DesignerRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForDesignerRenderer> {
    private readonly _imgBg!     : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _labelName! : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnDelete! : Ui_Interfaces_IUiButton.IUiButton;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged", callback : this._onNotifyLanguageChanged },
        ]);
        this._setUiListenerArray([
            { ui : this._btnDelete, callback : this._onTouchedBtnDelete },
        ]);
    }

    protected override _doApplyOpenData(): void {
        this._btnDelete.setIsVisible(Users_Model.getIsSelfRogueLikeManager());
        this._updateComponentsForLanguage();
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }

    private async _onTouchedBtnDelete(): Promise<void> {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const campaignInfo = await RogueLike_Mains_Provider.getCampaignInfo(openData.rlwCampaignId);
        if (campaignInfo == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.AreYouSureYouWantToContinue),
            callback   : () => {
                const newArray = campaignInfo.getDesignerUserIdArray().filter(id => id !== openData.designerUserId);
                RogueLike_Managements_Gateway.reqRmUpdateCampaignDesigners(openData.rlwCampaignId, newArray);
            },
        });
    }

    private _updateComponentsForLanguage(): void {
        this._btnDelete.setLangText(Lang_TextType.TextType.B0220);
        this._updateLabelName();
    }

    private async _updateLabelName(): Promise<void> {
        const label = this._labelName;
        label.setText(``);

        const userId = this.getOpenData()?.designerUserId;
        if (userId == null) {
            return;
        }

        const userNickname = await Users_Model.getUserNickname(userId);
        if (userId === this.getOpenData()?.designerUserId) {
            label.setText(`#${userId} ${userNickname ?? Lang_Utils.getText(Lang_TextType.TextType.B0277)}`);
        }
    }
}
