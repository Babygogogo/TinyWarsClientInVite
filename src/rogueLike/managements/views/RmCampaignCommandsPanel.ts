import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Lang_TextType,
    Lang_Utils,
    RogueLike_Constants,
    RogueLike_Mains_Provider,
    RogueLike_Managements_Gateway,
    RogueLike_Utils,
    Ui_Components_UiPanel,
    Users_Model,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiScroller,
} from "../../../internal.ts";

export type OpenData = {
    rlwCampaignId : number;
};
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!          : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!            : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!       : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnClose!         : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _scroller!         : Ui_Interfaces_IUiScroller.IUiScroller<Ui_Interfaces_IUiContainer.IUiContainer>;
    private readonly _groupButtons!     : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnSetDesigner!   : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnSetName!       : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnSetDesc!       : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnSetExtraLink!  : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnSetCfg!        : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnSetEnabled!    : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnModifyMap!     : Ui_Interfaces_IUiButton.IUiButton;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged",         callback : this._onNotifyLanguageChanged },
            { type : "MsgRmSetCampaignName",    callback : this._onNotifyMsgRmSetCampaignName },
            { type : "MsgRmSetCampaignDesc",    callback : this._onNotifyMsgRmSetCampaignDesc },
            { type : "MsgRmSetCampaignEnabled", callback : this._onNotifyMsgRmSetCampaignEnabled },
            { type : "MsgRmSetExtraLink",       callback : this._onNotifyMsgRmSetExtraLink },
        ]);
        this._setUiListenerArray([
            { ui : this._btnClose,        callback : this.closePanel },
            { ui : this._btnSetDesigner,  callback : this._onTouchedBtnSetDesigner },
            { ui : this._btnSetName,      callback : this._onTouchedBtnSetName },
            { ui : this._btnSetDesc,      callback : this._onTouchedBtnSetDesc },
            { ui : this._btnSetExtraLink, callback : this._onTouchedBtnSetExtraLink },
            { ui : this._btnSetCfg,       callback : this._onTouchedBtnSetCfg },
            { ui : this._btnSetEnabled,   callback : this._onTouchedBtnSetEnabled },
            { ui : this._btnModifyMap,    callback : this._onTouchedBtnModifyMap },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._scroller.scrollTop();
    }
    protected override async _doApplyOpenData(): Promise<void> {
        this._updateView();
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }
    private _onNotifyMsgRmSetCampaignName(): void {
        FloatText.showLang(Lang_TextType.TextType.OperationSucceeded);
    }
    private _onNotifyMsgRmSetCampaignDesc(): void {
        FloatText.showLang(Lang_TextType.TextType.OperationSucceeded);
    }
    private _onNotifyMsgRmSetCampaignEnabled(): void {
        FloatText.showLang(Lang_TextType.TextType.OperationSucceeded);
        this._updateBtnSetEnabled();
    }
    private _onNotifyMsgRmSetExtraLink(): void {
        FloatText.showLang(Lang_TextType.TextType.OperationSucceeded);
    }

    private _onTouchedBtnSetDesigner(): void {
        const rlwCampaignId = this.getOpenData()?.rlwCampaignId;
        if (rlwCampaignId == null) {
            return;
        }
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RmCampaignDesignersPanel, {
            rlwCampaignId : rlwCampaignId,
        });
    }
    private async _onTouchedBtnSetName(): Promise<void> {
        const selfUserId = Users_Model.getSelfUserId();
        if (selfUserId == null) {
            FloatText.showLang(Lang_TextType.TextType.A0102);
            return;
        }

        const rlwCampaignId = this.getOpenData()?.rlwCampaignId;
        if (rlwCampaignId == null) {
            return;
        }

        const campaignInfo = await RogueLike_Mains_Provider.getCampaignInfo(rlwCampaignId);
        if ((campaignInfo == null) || (!campaignInfo.getDesignerUserIdArray().includes(selfUserId))) {
            FloatText.showLang(Lang_TextType.TextType.A0102);
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputShortLangTextPanel, {
            currentTextArray : campaignInfo.getNameArray(),
            maxTextLength    : RogueLike_Constants.MaxNameLength,
            callback         : nameArray => RogueLike_Managements_Gateway.reqRmSetCampaignName(rlwCampaignId, nameArray),
        });
    }
    private async _onTouchedBtnSetDesc(): Promise<void> {
        const selfUserId = Users_Model.getSelfUserId();
        if (selfUserId == null) {
            FloatText.showLang(Lang_TextType.TextType.A0102);
            return;
        }

        const rlwCampaignId = this.getOpenData()?.rlwCampaignId;
        if (rlwCampaignId == null) {
            return;
        }

        const campaignInfo = await RogueLike_Mains_Provider.getCampaignInfo(rlwCampaignId);
        if ((campaignInfo == null) || (!campaignInfo.getDesignerUserIdArray().includes(selfUserId))) {
            FloatText.showLang(Lang_TextType.TextType.A0102);
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputLanguageTextPanel, {
            getTitle         : () => Lang_Utils.getText(Lang_TextType.TextType.B1137),
            currentTextArray : campaignInfo.getDescArray(),
            maxLength        : RogueLike_Constants.MaxDescLength,
            callback         : descArray => RogueLike_Managements_Gateway.reqRmSetCampaignDesc(rlwCampaignId, descArray),
        });
    }
    private async _onTouchedBtnSetExtraLink(): Promise<void> {
        const selfUserId = Users_Model.getSelfUserId();
        if (selfUserId == null) {
            FloatText.showLang(Lang_TextType.TextType.A0102);
            return;
        }

        const rlwCampaignId = this.getOpenData()?.rlwCampaignId;
        if (rlwCampaignId == null) {
            FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }

        const campaignInfo = await RogueLike_Mains_Provider.getCampaignInfo(rlwCampaignId);
        if ((campaignInfo == null) || (!campaignInfo.getDesignerUserIdArray().includes(selfUserId))) {
            FloatText.showLang(Lang_TextType.TextType.A0102);
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputPanel, {
            title        : Lang_Utils.getText(Lang_TextType.TextType.B1481),
            currentValue : campaignInfo.getExtraLink() ?? ``,
            minLength    : 0,
            maxChars     : RogueLike_Constants.MaxExtraLinkLength,
            tips         : Lang_Utils.getText(Lang_TextType.TextType.A0999),
            charRestrict : null,
            isMultiLine  : false,
            canBeEmpty   : true,
            isAutoClose  : false,
            callback     : panel => {
                const link = panel.getInputText();
                if ((link == "") || (RogueLike_Utils.checkIsValidExtraLink(link))) {
                    RogueLike_Managements_Gateway.reqRmSetExtraLink(rlwCampaignId, link);
                    panel.closePanel();
                } else {
                    FloatText.showLang(Lang_TextType.TextType.A0098);
                }
            },
        });
    }
    private _onTouchedBtnSetCfg(): void {
        const rlwCampaignId = this.getOpenData()?.rlwCampaignId;
        if (rlwCampaignId == null) {
            return;
        }
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RmCampaignCfgPanel, {
            rlwCampaignId : rlwCampaignId,
        });
    }
    private async _onTouchedBtnSetEnabled(): Promise<void> {
        if (!Users_Model.getIsSelfRogueLikeManager()) {
            FloatText.showLang(Lang_TextType.TextType.A0102);
            return;
        }

        const rlwCampaignId = this.getOpenData()?.rlwCampaignId;
        if (rlwCampaignId == null) {
            return;
        }

        const campaignInfo = await RogueLike_Mains_Provider.getCampaignInfo(rlwCampaignId);
        if (campaignInfo == null) {
            FloatText.showLang(Lang_TextType.TextType.A0102);
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.AreYouSureYouWantToContinue),
            callback   : () => RogueLike_Managements_Gateway.reqRmSetCampaignEnabled(rlwCampaignId, !campaignInfo.getIsEnabled()),
        });
    }
    private _onTouchedBtnModifyMap(): void {
        const rlwCampaignId = this.getOpenData()?.rlwCampaignId;
        if (rlwCampaignId == null) {
            return;
        }
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RmCampaignMapsPanel, {
            rlwCampaignId : rlwCampaignId,
        });
    }

    private _updateView(): void {
        this._updateComponentsForLanguage();
    }

    private _updateComponentsForLanguage(): void {
        this._labelTitle.setText(`${Lang_Utils.getText(Lang_TextType.TextType.RlwCampaign)} #${this.getOpenData()?.rlwCampaignId}`);
        this._btnSetDesigner.setLangText(Lang_TextType.TextType.B1136);
        this._btnSetName.setLangText(Lang_TextType.TextType.B0708);
        this._btnSetDesc.setLangText(Lang_TextType.TextType.B1137);
        this._btnSetExtraLink.setLangText(Lang_TextType.TextType.B1481);
        this._btnSetCfg.setLangText(Lang_TextType.TextType.RlwCampaignSettings);
        this._btnModifyMap.setLangText(Lang_TextType.TextType.B1045);

        this._updateBtnSetEnabled();
    }
    private async _updateBtnSetEnabled(): Promise<void> {
        const rlwCampaignId = this.getOpenData()?.rlwCampaignId;
        if (rlwCampaignId == null) {
            return;
        }

        const info = await RogueLike_Mains_Provider.getCampaignInfo(rlwCampaignId);
        this._btnSetEnabled.setText(`${Lang_Utils.getText(Lang_TextType.TextType.B1140)}: ${Lang_Utils.getTextForYesOrNo(info?.getIsEnabled())}`);
    }
}
