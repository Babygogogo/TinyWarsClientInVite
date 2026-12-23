import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Lang_TextType,
    Lang_Utils,
    MultiPlayerWar_Model_MpwProxy,
    MultiPlayerWar_Model_MpwWar,
    RogueLike_Constants,
    RogueLike_Utils,
    RogueLike_War,
    SinglePlayerWars_LocalGateway,
    SinglePlayerWars_War,
    Ui_Components_UiListItemRenderer,
    Ui_Components_UiPanel,
    type BaseWar_Model_War,
    type GameConfigs_GameConfig,
    type Players_Player,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiListItemRenderer,
    type Ui_Interfaces_IUiScrollList,
    type Ui_Types_UiListItemData,
} from "../../internalLegacy.ts";
import { WoContainer } from "../../proto/schema/CommonProto/WarOperation/WoContainer.ts";

export interface OpenData {
    war : BaseWar_Model_War.War;
}

export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!         : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!           : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!      : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelStatus!     : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelDesc!       : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _listOffer!       : Ui_Interfaces_IUiScrollList.IUiScrollList<DataForOfferRenderer>;
    private readonly _btnOwnedTalents! : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnSkip!         : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnClose!        : Ui_Interfaces_IUiButton.IUiButton;

    private _isSubmitting = false;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnOwnedTalents, callback : this._onTouchedBtnOwnedTalents },
            { ui : this._btnSkip,         callback : this._onTouchedBtnSkip },
            { ui : this._btnClose,        callback : this.closePanel },
        ]);
        this._setNotifyListenerArray([
            { type : "LanguageChanged",            callback : this._onNotifyLanguageChanged },
            { type : "BwPlayerTalentDrawChanged",  callback : this._onNotifyBwPlayerTalentDrawChanged },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._listOffer.setItemRendererClass(OfferRenderer);
    }

    protected override async _doApplyOpenData(): Promise<void> {
        this._isSubmitting = false;
        await this._updateView();
    }

    protected override async _onClosed(): Promise<void> {
        this._isSubmitting = false;
        GamePanels_Manager.closePanel(GamePanels_Dict.getDict().RlwOwnedTalentListPanel);
        GamePanels_Manager.closePanel(GamePanels_Dict.getDict().SpwPlayerTalentPanel);
        await this._listOffer.removeAllItems();
        await super._onClosed();
    }

    public async claimTalent(talentId: number): Promise<void> {
        if (this._isSubmitting) {
            return;
        }
        const war = this.getOpenData()?.war;
        if ((war == null) || (!war.getIsRunning())) {
            this.closePanel();
            return;
        }

        this._isSubmitting = true;
        try {
            if (war instanceof SinglePlayerWars_War.War) {
                await SinglePlayerWars_LocalGateway.reqPlayerClaimTalentDraw(war, talentId);
            } else if (war instanceof MultiPlayerWar_Model_MpwWar.MpwWar) {
                MultiPlayerWar_Model_MpwProxy.reqMpwExecuteWarOperation(
                    war,
                    WoContainer.fromJson({
                        WoPlayerClaimTalentDraw : { talentId : talentId },
                    }),
                );
            }
            this.closePanel();
        } finally {
            this._isSubmitting = false;
        }
    }

    private _onTouchedBtnOwnedTalents(): void {
        const war = this.getOpenData()?.war;
        if ((war == null) || (!war.getIsRunning())) {
            return;
        }

        const playerInTurn = war.getPlayerInTurn();
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().RlwOwnedTalentListPanel, {
            gameConfig         : war.getGcData(),
            war                : war,
            initialPlayerIndex : playerInTurn.getPlayerIndex(),
        });
    }

    private _onTouchedBtnSkip(): void {
        const war = this.getOpenData()?.war;
        if ((war == null) || (!war.getIsRunning())) {
            this.closePanel();
            return;
        }

        const isRlw      = war instanceof RogueLike_War.War;
        const bonusScore = isRlw ? RogueLike_Utils.calculateSkipActiveTalentDrawScoreGainForWar(war) : 0;
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
            getTitle   : () => Lang_Utils.getText(Lang_TextType.TextType.RlwSkip),
            getContent : () => isRlw
                ? Lang_Utils.getFormattedText(Lang_TextType.TextType.FormatConfirmSkipInBattleTalentDrawWithScore, bonusScore)
                : Lang_Utils.getText(Lang_TextType.TextType.ConfirmSkipInBattleTalentDraw),
            callback : () => {
                void this.claimTalent(0);
            },
        });
    }

    private _onNotifyLanguageChanged(): void {
        void this._updateView();
    }

    private _onNotifyBwPlayerTalentDrawChanged(): void {
        const war = this.getOpenData()?.war;
        if ((war == null) || (!war.getIsRunning())) {
            this.closePanel();
            return;
        }
        if (war.getPlayerInTurn().getActiveTalentDraw() == null) {
            this.closePanel();
        }
    }

    private async _updateView(): Promise<void> {
        const war = this.getOpenData()?.war;
        if ((war == null) || (!war.getIsRunning())) {
            this.closePanel();
            return;
        }

        const playerInTurn = war.getPlayerInTurn();
        const offerIds     = playerInTurn.getActiveTalentDraw()?.getOfferArray() ?? [];
        if (offerIds.length <= 0) {
            this.closePanel();
            return;
        }

        this._labelTitle.setLangText(Lang_TextType.TextType.InBattleTalentDraw);
        this._labelStatus.setText(Lang_Utils.getFormattedText(
            Lang_TextType.TextType.FormatPendingDrawTickets,
            playerInTurn.getPendingTalentDrawTicketArray().length,
        ));
        this._labelDesc.setLangText(Lang_TextType.TextType.HelpInBattleTalentDraw);
        this._btnOwnedTalents.setLangText(Lang_TextType.TextType.RlwOwnedTalents);
        this._btnSkip.setLangText(Lang_TextType.TextType.RlwSkip);
        this._btnClose.setLangText(Lang_TextType.TextType.DecideLater);

        const gcData     = war.getGcData();
        const ownedArray = playerInTurn.getOwnedTalentArray();
        const dataArray  : DataForOfferRenderer[] = [];
        for (const talentId of offerIds) {
            if (gcData.getRogueLikeTalentCfg(talentId) != null) {
                dataArray.push({
                    talentId   : talentId,
                    gameConfig : gcData,
                    ownedCount : RogueLike_Utils.getOwnedTalentCount(ownedArray, talentId),
                    player     : playerInTurn,
                    panel      : this,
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
    player     : Players_Player.Player;
    panel      : Panel;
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

        const player = openData.player;
        if (RogueLike_Utils.checkWouldExceedAdditionalCoSkillLimitByCounts(
            player.getAdditionalPassiveSkillIdList().length,
            player.getAdditionalCopSkillIdList().length,
            player.getAdditionalScopSkillIdList().length,
            cfg,
        )) {
            FloatText.showLang(Lang_TextType.TextType.RlwExceedAdditionalCoSkillLimit);
            return;
        }

        void openData.panel.claimTalent(openData.talentId);
    }
}
