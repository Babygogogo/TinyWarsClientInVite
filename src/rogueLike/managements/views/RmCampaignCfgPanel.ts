import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Lang_TextType,
    Lang_Utils,
    Numbers_Constants,
    RogueLike_Constants,
    RogueLike_Mains_Provider,
    RogueLike_Managements_Gateway,
    RogueLike_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Ui_Components_UiPanel,
    Users_Model,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
} from "../../../internal.ts";
import { RlwCampaignCfg } from "../../../proto/schema/CommonProto/RogueLike/RlwCampaignCfg.ts";

export interface OpenData {
    rlwCampaignId : number;
}
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!                                  : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!                                    : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!                               : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnClose!                                 : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _groupHelpInitialGold!                     : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelInitialGoldTitle!                    : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupModifyInitialGold!                   : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelInitialGold!                         : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupHelpInitialShopRarityMultipliers!    : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelInitialShopRarityMultipliersTitle!   : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupModifyInitialShopRarityMultipliers!  : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelInitialShopRarityMultipliers!        : Ui_Interfaces_IUiLabel.IUiLabel;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged",     callback : this._onNotifyLanguageChanged },
            { type : "MsgRmSetCampaignCfg", callback : this._onNotifyMsgRmSetCampaignCfg },
        ]);
        this._setUiListenerArray([
            { ui : this._btnClose,                                  callback : this.closePanel },
            { ui : this._groupHelpInitialGold,                      callback : this._onTouchedGroupHelpInitialGold },
            { ui : this._groupModifyInitialGold,                    callback : this._onTouchedModifyInitialGold },
            { ui : this._groupHelpInitialShopRarityMultipliers,     callback : this._onTouchedGroupHelpInitialShopRarityMultipliers },
            { ui : this._groupModifyInitialShopRarityMultipliers,   callback : this._onTouchedModifyInitialShopRarityMultipliers },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);
    }

    protected override async _doApplyOpenData(): Promise<void> {
        await this._updateView();
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
        void this._updateCfgFields();
    }

    private _onNotifyMsgRmSetCampaignCfg(): void {
        FloatText.showLang(Lang_TextType.TextType.OperationSucceeded);
        void this._updateCfgFields();
    }

    private _openHelpPanel(titleTextType: Lang_TextType.TextType, contentTextType: Lang_TextType.TextType): void {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getTitle   : () => Lang_Utils.getText(titleTextType),
            getContent : () => Lang_Utils.getText(contentTextType),
        });
    }

    private _onTouchedGroupHelpInitialGold(): void {
        this._openHelpPanel(Lang_TextType.TextType.RlwInitialGold, Lang_TextType.TextType.RlwHelpInitialGold);
    }

    private async _onTouchedModifyInitialGold(): Promise<void> {
        const selfUserId    = Users_Model.getSelfUserId();
        const rlwCampaignId = this.getOpenData()?.rlwCampaignId;
        if ((selfUserId == null) || (rlwCampaignId == null)) {
            FloatText.showLang(Lang_TextType.TextType.A0102);
            return;
        }

        const campaignInfo = await RogueLike_Mains_Provider.getCampaignInfo(rlwCampaignId);
        if ((campaignInfo == null) || (!campaignInfo.getDesignerUserIdArray().includes(selfUserId))) {
            FloatText.showLang(Lang_TextType.TextType.A0102);
            return;
        }

        const existingCfg = campaignInfo.getRlwCampaignCfg();
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.RlwInitialGold),
            currentValue : existingCfg?.getInitialGold() ?? 0,
            minValue     : 0,
            maxValue     : Numbers_Constants.MaxInt32,
            callback     : value => {
                const nextCfg = existingCfg?.clone() ?? new RlwCampaignCfg();
                nextCfg.setInitialGold(value);
                RogueLike_Managements_Gateway.reqRmSetCampaignCfg(rlwCampaignId, nextCfg);
            },
        });
    }

    private _onTouchedGroupHelpInitialShopRarityMultipliers(): void {
        this._openHelpPanel(
            Lang_TextType.TextType.RlwInitialShopRarityMultipliers,
            Lang_TextType.TextType.RlwHelpInitialShopRarityMultipliers,
        );
    }

    private async _onTouchedModifyInitialShopRarityMultipliers(): Promise<void> {
        const selfUserId    = Users_Model.getSelfUserId();
        const rlwCampaignId = this.getOpenData()?.rlwCampaignId;
        if ((selfUserId == null) || (rlwCampaignId == null)) {
            FloatText.showLang(Lang_TextType.TextType.A0102);
            return;
        }

        const campaignInfo = await RogueLike_Mains_Provider.getCampaignInfo(rlwCampaignId);
        if ((campaignInfo == null) || (!campaignInfo.getDesignerUserIdArray().includes(selfUserId))) {
            FloatText.showLang(Lang_TextType.TextType.A0102);
            return;
        }

        const existingCfg        = campaignInfo.getRlwCampaignCfg();
        const currentMultipliers = existingCfg?.getInitialShopRarityWeightMultipliers() ?? [];
        const defaultTips        = RogueLike_Utils.getDefaultShopRarityWeightMultipliers(RogueLike_Constants.DifficultyId.Easy).join(",");
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputPanel, {
            title        : Lang_Utils.getText(Lang_TextType.TextType.RlwInitialShopRarityMultipliers),
            tips         : `e.g. ${defaultTips}`,
            currentValue : currentMultipliers.join(","),
            maxChars     : 64,
            charRestrict : "0-9, ",
            canBeEmpty   : true,
            isAutoClose  : false,
            callback     : panel => {
                const rawText = panel.getInputText().trim();
                const nextCfg = existingCfg?.clone() ?? new RlwCampaignCfg();
                if (rawText.length === 0) {
                    nextCfg.setInitialShopRarityWeightMultipliers([]);
                    RogueLike_Managements_Gateway.reqRmSetCampaignCfg(rlwCampaignId, nextCfg);
                    panel.closePanel();
                    return;
                }

                const parsed = RogueLike_Utils.parseRarityWeightMultipliers(rawText);
                if (parsed == null) {
                    FloatText.showLang(Lang_TextType.TextType.A0098);
                    return;
                }

                nextCfg.setInitialShopRarityWeightMultipliers(parsed);
                RogueLike_Managements_Gateway.reqRmSetCampaignCfg(rlwCampaignId, nextCfg);
                panel.closePanel();
            },
        });
    }

    private async _updateView(): Promise<void> {
        this._updateComponentsForLanguage();
        await this._updateCfgFields();
    }

    private _updateComponentsForLanguage(): void {
        const rlwCampaignId = this.getOpenData()?.rlwCampaignId;
        this._labelTitle.setText(`${Lang_Utils.getText(Lang_TextType.TextType.RlwCampaignSettings)} #${rlwCampaignId ?? 0}`);
        this._labelInitialGoldTitle.setLangText(Lang_TextType.TextType.RlwInitialGold);
        this._labelInitialShopRarityMultipliersTitle.setLangText(Lang_TextType.TextType.RlwInitialShopRarityMultipliers);
    }

    private async _updateCfgFields(): Promise<void> {
        const rlwCampaignId = this.getOpenData()?.rlwCampaignId;
        if (rlwCampaignId == null) {
            this._labelInitialGold.setText(`0`);
            this._labelInitialShopRarityMultipliers.setText(``);
            return;
        }

        const campaignInfo = await RogueLike_Mains_Provider.getCampaignInfo(rlwCampaignId);
        if (rlwCampaignId !== this.getOpenData()?.rlwCampaignId) {
            return;
        }

        const cfg         = campaignInfo?.getRlwCampaignCfg();
        const initialGold = cfg?.getInitialGold() ?? 0;
        const multipliers = cfg?.getInitialShopRarityWeightMultipliers() ?? [];
        const defaultArr  = RogueLike_Utils.getDefaultShopRarityWeightMultipliers(RogueLike_Constants.DifficultyId.Easy);

        this._labelInitialGold.setText(`${initialGold}`);
        this._labelInitialShopRarityMultipliers.setText(
            multipliers.length === RogueLike_Constants.AllRarityIdArray.length
                ? multipliers.join(",")
                : `${Lang_Utils.getText(Lang_TextType.TextType.B0543)} (${defaultArr.join(",")})`,
        );
    }
}
