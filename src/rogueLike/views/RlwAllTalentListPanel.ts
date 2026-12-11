import {
    Cos_Constants,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_ImageSource,
    Lang_TextType,
    RogueLike_Constants,
    RogueLike_Utils,
    Ui_Components_UiListItemRenderer,
    Ui_Components_UiPanel,
    type GameConfigs_GameConfig,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiLayout,
    type Ui_Interfaces_IUiScrollList,
    type Ui_Interfaces_IUiSwitch,
    type Ui_Types_UiListItemData,
} from "../../internal.ts";

export interface OpenData {
    gameConfig   : GameConfigs_GameConfig.GameConfig;
    initialCoId? : number | null;
}

export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!             : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!               : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!          : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnToggleListMode!   : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnClose!            : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _groupCoFilterToggle! : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _labelCoFilter!       : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _uiSwitchCoFilter!    : Ui_Interfaces_IUiSwitch.IUiSwitch;
    private readonly _groupCoInfo!         : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _imgCoHead!           : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _btnChangeCo!         : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _btnRarityAll!        : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRarityCommon!     : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRarityUncommon!   : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRarityRare!       : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRarityEpic!       : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRarityLegendary!  : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _labelNoTalent!       : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _listTalent!          : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForTalentRenderer>;
    private readonly _listTalentBrief!     : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForTalentBriefRenderer>;

    private _selectedRarity    : RogueLike_Constants.RarityId | null = null;
    private _isBriefMode       = false;
    private _filterCoId        : number | null = null;
    private _isCoFilterEnabled = false;
    private _isActive          = false;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnClose,           callback : this.closePanel },
            { ui : this._btnToggleListMode,  callback : this._onTouchedBtnToggleListMode },
            { ui : this._btnChangeCo,        callback : this._onTouchedBtnChangeCo },
            { ui : this._btnRarityAll,       callback : () => this._selectRarity(null) },
            { ui : this._btnRarityCommon,    callback : () => this._selectRarity(RogueLike_Constants.RarityId.Common) },
            { ui : this._btnRarityUncommon,  callback : () => this._selectRarity(RogueLike_Constants.RarityId.Uncommon) },
            { ui : this._btnRarityRare,      callback : () => this._selectRarity(RogueLike_Constants.RarityId.Rare) },
            { ui : this._btnRarityEpic,      callback : () => this._selectRarity(RogueLike_Constants.RarityId.Epic) },
            { ui : this._btnRarityLegendary, callback : () => this._selectRarity(RogueLike_Constants.RarityId.Legendary) },
        ]);
        this._setNotifyListenerArray([
            { type : "LanguageChanged", callback : this._onNotifyLanguageChanged },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._uiSwitchCoFilter.setCallbackOnTouch(() => {
            void this._onTouchedSwitchCoFilter();
        });
        this._listTalent.setItemRendererClass(TalentRenderer);
        this._listTalentBrief.setItemRendererClass(TalentBriefRenderer);
    }

    protected override async _doApplyOpenData(): Promise<void> {
        this._isActive       = true;
        this._selectedRarity = null;
        this._isBriefMode    = false;

        const openData    = this.getOpenData();
        const gameConfig  = openData?.gameConfig;
        const initialCoId = openData?.initialCoId;
        if ((gameConfig != null) && (initialCoId != null) && (gameConfig.getCoBasicCfg(initialCoId) != null)) {
            this._filterCoId        = initialCoId;
            this._isCoFilterEnabled = true;
        } else {
            this._filterCoId        = null;
            this._isCoFilterEnabled = false;
        }

        await this._updateView(true, false);
    }

    protected override async _onClosed(): Promise<void> {
        this._isActive          = false;
        this._filterCoId        = null;
        this._isCoFilterEnabled = false;
        GamePanels_Manager.closePanel(GamePanels_Dict.getDict().CommonChooseSingleCoIdPanel);
        await Promise.all([
            this._listTalent.removeAllItems(),
            this._listTalentBrief.removeAllItems(),
        ]);
        await super._onClosed();
    }

    private _onNotifyLanguageChanged(): void {
        void this._updateView(false, false);
    }

    private async _onTouchedSwitchCoFilter(): Promise<void> {
        if (this._isCoFilterEnabled) {
            this._isCoFilterEnabled = false;
            this._updateCoFilterArea(true);
            await this._updateTalentList(true);
            return;
        }

        if (this._filterCoId != null) {
            this._isCoFilterEnabled = true;
            this._updateCoFilterArea(true);
            await this._updateTalentList(true);
            return;
        }

        this._openChooseCoPanel();
    }

    private _onTouchedBtnChangeCo(): void {
        this._openChooseCoPanel();
    }

    private _getAvailableCoIdArray(gameConfig: GameConfigs_GameConfig.GameConfig): number[] {
        const coIdArray = gameConfig.getAllEnabledCoArray()
            .filter(v => v.getCoCategoryId() !== Cos_Constants.CategoryId.Random)
            .map(v => v.getCoId());
        const currentCoId = this._filterCoId;
        if ((currentCoId != null) && (gameConfig.getCoBasicCfg(currentCoId) != null) && (!coIdArray.includes(currentCoId))) {
            coIdArray.push(currentCoId);
        }
        return coIdArray;
    }

    private _openChooseCoPanel(): void {
        const gameConfig = this.getOpenData()?.gameConfig;
        if (gameConfig == null) {
            return;
        }

        const availableCoIdArray = this._getAvailableCoIdArray(gameConfig);
        if (availableCoIdArray.length <= 0) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleCoIdPanel, {
            gameConfig         : gameConfig,
            availableCoIdArray : availableCoIdArray,
            currentCoId        : this._filterCoId,
            isBan              : false,
            callbackOnConfirm  : coId => {
                if (!this._isActive) {
                    return;
                }
                this._filterCoId        = coId;
                this._isCoFilterEnabled = true;
                this._updateCoFilterArea(true);
                void this._updateTalentList(true);
            },
        });
    }

    private async _selectRarity(rarity: RogueLike_Constants.RarityId | null): Promise<void> {
        if (this._selectedRarity === rarity) {
            return;
        }
        this._selectedRarity = rarity;
        this._updateRarityButtons();
        await this._updateTalentList(true);
    }

    private async _onTouchedBtnToggleListMode(): Promise<void> {
        this._isBriefMode = !this._isBriefMode;
        await this._updateTalentList(true);
    }

    private async _updateView(resetPosition: boolean, isSwitchTween: boolean): Promise<void> {
        this._labelTitle.setLangText(Lang_TextType.TextType.RlwAllTalents);
        this._labelNoTalent.setLangText(Lang_TextType.TextType.None);

        this._btnRarityAll.setLangText(Lang_TextType.TextType.B0120);
        this._btnRarityCommon.setLangText(RogueLike_Utils.getRarityNameTextType(RogueLike_Constants.RarityId.Common));
        this._btnRarityUncommon.setLangText(RogueLike_Utils.getRarityNameTextType(RogueLike_Constants.RarityId.Uncommon));
        this._btnRarityRare.setLangText(RogueLike_Utils.getRarityNameTextType(RogueLike_Constants.RarityId.Rare));
        this._btnRarityEpic.setLangText(RogueLike_Utils.getRarityNameTextType(RogueLike_Constants.RarityId.Epic));
        this._btnRarityLegendary.setLangText(RogueLike_Utils.getRarityNameTextType(RogueLike_Constants.RarityId.Legendary));

        this._updateCoFilterArea(isSwitchTween);
        this._updateRarityButtons();
        await this._updateTalentList(resetPosition);
    }

    private _updateCoFilterArea(isSwitchTween: boolean): void {
        this._labelCoFilter.setLangText(Lang_TextType.TextType.RlwCoFilter);
        this._groupCoFilterToggle.arrangeItems();
        this._uiSwitchCoFilter.setIsSwitchOn(this._isCoFilterEnabled, isSwitchTween);

        const gameConfig = this.getOpenData()?.gameConfig;
        const coId       = this._filterCoId;
        const hasCo      = (gameConfig != null) && (coId != null);
        this._groupCoInfo.setIsVisible(hasCo);
        this._btnChangeCo.setLangText(hasCo ? Lang_TextType.TextType.B0230 : Lang_TextType.TextType.B0145);
        if (hasCo) {
            this._groupCoInfo.setAlpha(this._isCoFilterEnabled ? 1 : 0.55);
            this._imgCoHead.loadSource(Helpers_ImageSource.getCoHead(gameConfig, coId) ?? ``);
        }
    }

    private _updateRarityButtons(): void {
        const rarityButtons: [RogueLike_Constants.RarityId | null, Ui_Interfaces_IUiButton.IUiButton][] = [
            [null,                                  this._btnRarityAll],
            [RogueLike_Constants.RarityId.Common,    this._btnRarityCommon],
            [RogueLike_Constants.RarityId.Uncommon,  this._btnRarityUncommon],
            [RogueLike_Constants.RarityId.Rare,      this._btnRarityRare],
            [RogueLike_Constants.RarityId.Epic,      this._btnRarityEpic],
            [RogueLike_Constants.RarityId.Legendary, this._btnRarityLegendary],
        ];
        for (const [rarity, btn] of rarityButtons) {
            const isSelected = rarity === this._selectedRarity;
            btn.setTextColor(rarity == null ? 0xFFFFFF : RogueLike_Utils.getRarityColor(rarity));
            btn.setTextBold(isSelected);
            btn.setAlpha(isSelected ? 1 : 0.55);
        }
    }

    private async _updateTalentList(resetPosition: boolean): Promise<void> {
        const isBrief = this._isBriefMode;
        this._btnToggleListMode.setLangText(isBrief ? Lang_TextType.TextType.B1187 : Lang_TextType.TextType.B1186);
        this._listTalent.setIsVisible(!isBrief);
        this._listTalentBrief.setIsVisible(isBrief);

        const gameConfig = this.getOpenData()?.gameConfig;
        if (gameConfig == null) {
            this._labelNoTalent.setIsVisible(true);
            await Promise.all([
                this._listTalent.removeAllItems(),
                this._listTalentBrief.removeAllItems(),
            ]);
            return;
        }

        const filterCoId     = this._isCoFilterEnabled ? this._filterCoId : null;
        const talentCfgArray = RogueLike_Utils.getEnabledRogueLikeTalentCfgArray(gameConfig, this._selectedRarity, filterCoId);
        if (isBrief) {
            const briefData: DataForTalentBriefRenderer[] = talentCfgArray.map(cfg => ({
                talentId   : cfg.getTalentId(),
                gameConfig : gameConfig,
            }));
            this._labelNoTalent.setIsVisible(briefData.length <= 0);
            await Promise.all([
                this._listTalent.removeAllItems(),
                this._listTalentBrief.bindData(briefData, resetPosition),
            ]);
        } else {
            const dataArray: DataForTalentRenderer[] = talentCfgArray.map(cfg => ({
                talentId   : cfg.getTalentId(),
                gameConfig : gameConfig,
            }));
            this._labelNoTalent.setIsVisible(dataArray.length <= 0);
            await Promise.all([
                this._listTalentBrief.removeAllItems(),
                this._listTalent.bindData(dataArray, resetPosition),
            ]);
        }
    }
}

interface DataForTalentRenderer extends Ui_Types_UiListItemData.UiListItemData {
    talentId   : number;
    gameConfig : GameConfigs_GameConfig.GameConfig;
}
class TalentRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForTalentRenderer> {
    private readonly _labelName!   : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelRarity! : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelDesc!   : Ui_Interfaces_IUiLabel.IUiLabel;

    protected override _doApplyOpenData(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const { talentId, gameConfig } = openData;
        const cfg = gameConfig.getRogueLikeTalentCfg(talentId);
        if (cfg == null) {
            return;
        }

        const rarity      = cfg.getRarity() as RogueLike_Constants.RarityId;
        const rarityColor = RogueLike_Utils.getRarityColor(rarity);
        this._labelName.setText(`${RogueLike_Utils.getTalentName(gameConfig, cfg)}(${cfg.getBuyPrice()})`);
        this._labelName.setTextColor(rarityColor);
        this._labelRarity.setLangText(RogueLike_Utils.getRarityNameTextType(rarity));
        this._labelRarity.setTextColor(rarityColor);
        this._labelDesc.setText(RogueLike_Utils.getTalentDesc(gameConfig, cfg));
    }
}

interface DataForTalentBriefRenderer extends Ui_Types_UiListItemData.UiListItemData {
    talentId   : number;
    gameConfig : GameConfigs_GameConfig.GameConfig;
}
class TalentBriefRenderer extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForTalentBriefRenderer> {
    private readonly _labelName!   : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelRarity! : Ui_Interfaces_IUiLabel.IUiLabel;

    protected override _doApplyOpenData(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const { talentId, gameConfig } = openData;
        const cfg = gameConfig.getRogueLikeTalentCfg(talentId);
        if (cfg == null) {
            return;
        }

        const rarity      = cfg.getRarity() as RogueLike_Constants.RarityId;
        const rarityColor = RogueLike_Utils.getRarityColor(rarity);
        this._labelName.setText(`${RogueLike_Utils.getTalentName(gameConfig, cfg)}(${cfg.getBuyPrice()})`);
        this._labelName.setTextColor(rarityColor);
        this._labelRarity.setLangText(RogueLike_Utils.getRarityNameTextType(rarity));
        this._labelRarity.setTextColor(rarityColor);
    }
}
