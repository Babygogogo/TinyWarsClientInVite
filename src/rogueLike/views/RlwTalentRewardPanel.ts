import {
    FloatText,
    GameConfigs_Provider,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_GameFlow,
    Lang_TextType,
    Lang_Utils,
    RogueLike_Constants,
    RogueLike_Mains_Gateway,
    RogueLike_Mains_Provider,
    RogueLike_Utils,
    Ui_Components_UiListItemRenderer,
    Ui_Components_UiPanel,
    type Egret_Egret,
    type GameConfigs_GameConfig,
    type Notifications_Mapping,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiListItemRenderer,
    type Ui_Interfaces_IUiScrollList,
    type Ui_Types_UiListItemData,
} from "../../internal.ts";
import type { OwnedTalentData } from "../../proto/schema/CommonProto/RogueLike/OwnedTalentData.ts";

export type OpenData = void;
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!     : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!       : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!  : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelStatus! : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _listOffer!       : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForOfferRenderer>;
    private readonly _btnOwnedTalents! : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnSkip!         : Ui_Interfaces_IUiButton.IUiButton;

    private _gameConfig       : GameConfigs_GameConfig.GameConfig | null = null;
    private _ownedTalentArray : readonly OwnedTalentData[] = [];
    private _coId             : number | null = null;
    private _skipRewardGold   = 0;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnOwnedTalents, callback : this._onTouchedBtnOwnedTalents },
            { ui : this._btnSkip,         callback : this._onTouchedBtnSkip },
        ]);
        this._setNotifyListenerArray([
            { type : "LanguageChanged",       callback : this._onNotifyLanguageChanged },
            { type : "MsgRlwClaimTalentReward", callback : this._onNotifyMsgRlwClaimTalentReward },
        ]);
        this._setIsTouchMaskEnabled();
        this._enableKeyEscapeToClosePanel(() => {
            // Block Escape so underlying panels (e.g. RlwCampPanel) do not navigate away while choosing a talent.
        });
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._listOffer.setItemRendererClass(OfferRenderer);
    }
    protected override async _doApplyOpenData(): Promise<void> {
        await this._updateView();
    }
    protected override async _onClosed(): Promise<void> {
        this._gameConfig       = null;
        this._ownedTalentArray = [];
        this._coId             = null;
        this._skipRewardGold   = 0;
        GamePanels_Manager.closePanel(GamePanels_Dict.getDict().RlwOwnedTalentListPanel);
        await this._listOffer.removeAllItems();
        await super._onClosed();
    }

    private _onTouchedBtnOwnedTalents(): void {
        if (this._gameConfig != null) {
            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwOwnedTalentListPanel, {
                gameConfig       : this._gameConfig,
                ownedTalentArray : this._ownedTalentArray,
                coId             : this._coId,
            });
        }
    }

    private _onTouchedBtnSkip(): void {
        const skipRewardGold = this._skipRewardGold;
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.RlwSkip),
            getContent : () => skipRewardGold > 0
                ? Lang_Utils.getFormattedText(Lang_TextType.TextType.RlwFormatConfirmSkipPostBattleRewardWithGold, skipRewardGold)
                : Lang_Utils.getText(Lang_TextType.TextType.A1039),
            callback   : () => RogueLike_Mains_Gateway.reqRlwClaimTalentReward(0),
        });
    }

    private _onNotifyLanguageChanged(): void {
        this._updateView();
    }

    private _onNotifyMsgRlwClaimTalentReward(e: Egret_Egret.Event<Notifications_Mapping.Mapping["MsgRlwClaimTalentReward"]>): void {
        const worldSave = e.data?.msg.getWorldSave() ?? RogueLike_Mains_Provider.getCachedWorldSave();
        if (worldSave?.getPhase() === RogueLike_Constants.RunPhase.PostBattleReward) {
            void this._updateView();
            return;
        }
        this.closePanel();
        Helpers_GameFlow.gotoRlwCampPanel();
    }

    private async _updateView(): Promise<void> {
        this._labelTitle.setLangText(Lang_TextType.TextType.RlwPostBattleTalent);
        this._btnOwnedTalents.setLangText(Lang_TextType.TextType.RlwOwnedTalents);

        const worldSave = await RogueLike_Mains_Provider.getWorldSave();
        if (worldSave == null) {
            this.closePanel();
            return;
        }
        if (worldSave.getPhase() !== RogueLike_Constants.RunPhase.PostBattleReward) {
            this.closePanel();
            RogueLike_Mains_Provider.openRlwFlowForWorldSave(worldSave);
            return;
        }

        const skipRewardGold = Math.max(0, worldSave.getPostBattleSkipRewardGold());
        this._skipRewardGold = skipRewardGold;
        if (skipRewardGold > 0) {
            this._btnSkip.setText(`${Lang_Utils.getText(Lang_TextType.TextType.RlwSkip)} (+${skipRewardGold})`);
        } else {
            this._btnSkip.setLangText(Lang_TextType.TextType.RlwSkip);
        }

        const configVersion = worldSave.getConfigVersion();
        const gameConfig = configVersion
            ? await GameConfigs_Provider.getGameConfig(configVersion).catch(() => GameConfigs_Provider.getLatestGameConfig())
            : await GameConfigs_Provider.getLatestGameConfig();

        const ownedArray     = worldSave.getOwnedTalentArray();
        const remainingDraws = Math.max(0, worldSave.getPostBattleRemainingDrawCount());
        this._gameConfig       = gameConfig;
        this._ownedTalentArray = ownedArray;
        this._coId             = worldSave.getCoId();
        const baseStatusText   = `${Lang_Utils.getText(Lang_TextType.TextType.RlwGold)}: ${worldSave.getGold()} | ${Lang_Utils.getText(Lang_TextType.TextType.RlwOwnedTalents)}: ${RogueLike_Utils.getTotalOwnedTalentCount(ownedArray)}`;
        this._labelStatus.setText(remainingDraws > 0
            ? `${Lang_Utils.getFormattedText(Lang_TextType.TextType.RlwFormatPostBattleRemainingDraws, remainingDraws + 1)} | ${baseStatusText}`
            : baseStatusText);

        const dataArray: DataForOfferRenderer[] = [];
        for (const talentId of worldSave.getPostBattleTalentOfferArray()) {
            if (gameConfig.getRogueLikeTalentCfg(talentId) != null) {
                dataArray.push({
                    talentId,
                    gameConfig,
                    ownedCount : RogueLike_Utils.getOwnedTalentCount(ownedArray, talentId),
                    ownedArray,
                });
            }
        }
        await this._listOffer.bindData(dataArray);
    }
}

interface DataForOfferRenderer extends Ui_Types_UiListItemData.UiListItemData {
    talentId   : number;
    gameConfig : GameConfigs_GameConfig.GameConfig;
    ownedCount : number;
    ownedArray : readonly OwnedTalentData[];
}
class OfferRenderer
    extends Ui_Components_UiListItemRenderer.UiListItemRenderer<DataForOfferRenderer>
    implements Ui_Interfaces_IUiListItemRenderer.IUiListItemRenderer<DataForOfferRenderer> {
    private readonly _labelRarity!     : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelName!       : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelOwnedCount! : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelDesc!       : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnSelect!       : Ui_Interfaces_IUiButton.IUiButton;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnSelect, callback : this._onTouchedBtnSelect },
        ]);
    }
    protected override _doApplyOpenData(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const { talentId, gameConfig, ownedCount } = openData;
        const cfg = gameConfig.getRogueLikeTalentCfg(talentId);
        if (cfg == null) {
            return;
        }

        const rarity      = cfg.getRarity() as RogueLike_Constants.RarityId;
        const rarityColor = RogueLike_Utils.getRarityColor(rarity);
        this._labelRarity.setLangText(RogueLike_Utils.getRarityNameTextType(rarity));
        this._labelRarity.setTextColor(rarityColor);
        this._labelName.setText(RogueLike_Utils.getTalentName(gameConfig, cfg));
        this._labelName.setTextColor(rarityColor);
        this._labelDesc.setText(RogueLike_Utils.getTalentDesc(gameConfig, cfg));
        this._btnSelect.setLangText(Lang_TextType.TextType.B0026);

        if (ownedCount > 0) {
            this._labelOwnedCount.setIsVisible(true);
            this._labelOwnedCount.setText(RogueLike_Utils.formatOwnedTalentCountText(ownedCount, cfg.getMaxStackCount()));
        } else {
            this._labelOwnedCount.setIsVisible(false);
        }
    }

    private _onTouchedBtnSelect(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }
        const cfg = openData.gameConfig.getRogueLikeTalentCfg(openData.talentId);
        if (cfg == null) {
            return;
        }
        if (RogueLike_Utils.checkWouldExceedAdditionalCoSkillLimit(openData.gameConfig, openData.ownedArray, cfg)) {
            FloatText.showLang(Lang_TextType.TextType.RlwExceedAdditionalCoSkillLimit);
            return;
        }
        RogueLike_Mains_Gateway.reqRlwClaimTalentReward(openData.talentId);
    }
}
