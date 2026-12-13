import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Graphics_Constants,
    Lang_TextType,
    Lang_Utils,
    Numbers_Constants,
    RogueLike_Constants,
    RogueLike_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Ui_Components_UiPanel,
    Ui_Interfaces_IUiLayout,
    Utils_ClientErrorCode,
    type MapEditor_Models_MeWar,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
} from "../../internal.ts";
import type { RlwDifficultyRuleData } from "../../proto/schema/CommonProto/Map/RlwDifficultyRuleData.ts";
import type { RogueLikeMapData } from "../../proto/schema/CommonProto/Map/RogueLikeMapData.ts";

export interface OpenData {
    war : MapEditor_Models_MeWar.MeWar;
}
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!                              : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!                                : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnClose!                             : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _groupTitle!                           : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _labelTitle!                           : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelMapInfo!                         : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _btnEasy!                              : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnNormal!                            : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnHard!                              : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnNightmare!                         : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _groupHelpEnableDifficulty!            : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelEnableDifficultyTitle!           : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupToggleDifficulty!                : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelEnableDifficulty!                : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupHelpTemplateWarRule!             : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTemplateWarRuleTitle!            : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupModifyTemplateWarRule!           : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTemplateWarRule!                 : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupHelpStandardTurns!               : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelStandardTurnsTitle!              : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupModifyStandardTurns!             : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelStandardTurns!                   : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupHelpStandardOps!                 : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelStandardOpsTitle!                : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupModifyStandardOps!               : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelStandardOps!                     : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupHelpScoreMultiplierPct!          : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelScoreMultiplierPctTitle!         : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupModifyScoreMultiplierPct!        : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelScoreMultiplierPct!              : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupHelpGuaranteedScore!             : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelGuaranteedScoreTitle!            : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupModifyGuaranteedScore!           : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelGuaranteedScore!                 : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupHelpPostBattleTalentDrawCount!     : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelPostBattleTalentDrawCountTitle!    : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupModifyPostBattleTalentDrawCount!   : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelPostBattleTalentDrawCount!         : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupHelpPostBattleTalentChoiceCount!   : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelPostBattleTalentChoiceCountTitle!  : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupModifyPostBattleTalentChoiceCount! : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelPostBattleTalentChoiceCount!       : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupHelpPostBattleSkipRewardGold!      : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelPostBattleSkipRewardGoldTitle!     : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupModifyPostBattleSkipRewardGold!    : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelPostBattleSkipRewardGold!          : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupHelpRewardRarityMultipliers!     : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelRewardRarityMultipliersTitle!    : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupModifyRewardRarityMultipliers!   : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelRewardRarityMultipliers!         : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupHelpShopTalentSlotCount!           : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelShopTalentSlotCountTitle!          : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupModifyShopTalentSlotCount!         : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelShopTalentSlotCount!               : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupHelpShopRarityMultipliers!       : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelShopRarityMultipliersTitle!      : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupModifyShopRarityMultipliers!     : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelShopRarityMultipliers!           : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupHelpPlayerTalents!               : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelPlayerTalentsTitle!              : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupModifyPlayerTalents!             : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelPlayerTalents!                   : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _labelStatus!                          : Ui_Interfaces_IUiLabel.IUiLabel;

    private _selectedDifficultyId  : RogueLike_Constants.DifficultyId = RogueLike_Constants.DifficultyId.Easy;
    private _cachedRemovedRuleMap  = new Map<RogueLike_Constants.DifficultyId, RlwDifficultyRuleData>();

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged", callback : this._onNotifyLanguageChanged },
        ]);
        this._setUiListenerArray([
            { ui : this._btnClose,                              callback : this.closePanel },
            { ui : this._btnEasy,                               callback : this._onTouchedBtnEasy },
            { ui : this._btnNormal,                             callback : this._onTouchedBtnNormal },
            { ui : this._btnHard,                               callback : this._onTouchedBtnHard },
            { ui : this._btnNightmare,                          callback : this._onTouchedBtnNightmare },
            { ui : this._groupHelpEnableDifficulty,            callback : this._onTouchedGroupHelpEnableDifficulty },
            { ui : this._groupToggleDifficulty,                 callback : this._onTouchedToggleDifficulty },
            { ui : this._groupHelpTemplateWarRule,             callback : this._onTouchedGroupHelpTemplateWarRule },
            { ui : this._groupModifyTemplateWarRule,            callback : this._onTouchedTemplateWarRule },
            { ui : this._groupHelpStandardTurns,               callback : this._onTouchedGroupHelpStandardTurns },
            { ui : this._groupModifyStandardTurns,              callback : this._onTouchedStandardTurns },
            { ui : this._groupHelpStandardOps,                 callback : this._onTouchedGroupHelpStandardOps },
            { ui : this._groupModifyStandardOps,                callback : this._onTouchedStandardOps },
            { ui : this._groupHelpScoreMultiplierPct,          callback : this._onTouchedGroupHelpScoreMultiplierPct },
            { ui : this._groupModifyScoreMultiplierPct,         callback : this._onTouchedScoreMultiplierPct },
            { ui : this._groupHelpGuaranteedScore,                callback : this._onTouchedGroupHelpGuaranteedScore },
            { ui : this._groupModifyGuaranteedScore,              callback : this._onTouchedGuaranteedScore },
            { ui : this._groupHelpPostBattleTalentDrawCount,      callback : this._onTouchedGroupHelpPostBattleTalentDrawCount },
            { ui : this._groupModifyPostBattleTalentDrawCount,    callback : this._onTouchedPostBattleTalentDrawCount },
            { ui : this._groupHelpPostBattleTalentChoiceCount,    callback : this._onTouchedGroupHelpPostBattleTalentChoiceCount },
            { ui : this._groupModifyPostBattleTalentChoiceCount,  callback : this._onTouchedPostBattleTalentChoiceCount },
            { ui : this._groupHelpPostBattleSkipRewardGold,       callback : this._onTouchedGroupHelpPostBattleSkipRewardGold },
            { ui : this._groupModifyPostBattleSkipRewardGold,     callback : this._onTouchedPostBattleSkipRewardGold },
            { ui : this._groupHelpRewardRarityMultipliers,        callback : this._onTouchedGroupHelpRewardRarityMultipliers },
            { ui : this._groupModifyRewardRarityMultipliers,      callback : this._onTouchedRewardRarityMultipliers },
            { ui : this._groupHelpShopTalentSlotCount,            callback : this._onTouchedGroupHelpShopTalentSlotCount },
            { ui : this._groupModifyShopTalentSlotCount,          callback : this._onTouchedShopTalentSlotCount },
            { ui : this._groupHelpShopRarityMultipliers,       callback : this._onTouchedGroupHelpShopRarityMultipliers },
            { ui : this._groupModifyShopRarityMultipliers,      callback : this._onTouchedShopRarityMultipliers },
            { ui : this._groupHelpPlayerTalents,                callback : this._onTouchedGroupHelpPlayerTalents },
            { ui : this._groupModifyPlayerTalents,              callback : this._onTouchedPlayerTalents },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);
    }

    protected override async _doApplyOpenData(): Promise<void> {
        this._cachedRemovedRuleMap.clear();

        const war     = this.getOpenData()?.war;
        const rlwData = war?.getRogueLikeMapData();
        if ((war != null) && (rlwData != null) && (!war.getIsReviewingMap())) {
            const defaultRuleId = war.getTemplateWarRuleArray()?.[0]?.getRuleId() ?? 0;
            if (RogueLike_Utils.ensureAtLeastOneDifficultyRule(rlwData, defaultRuleId)) {
                war.setIsMapModified(true);
            }
        }

        const firstEnabledDiffId = RogueLike_Constants.AllDifficultyIdArray.find(diffId =>
            rlwData?.getDifficultyRuleArray().some(v => v.getDifficultyId() === diffId),
        );
        this._selectedDifficultyId = firstEnabledDiffId ?? RogueLike_Constants.DifficultyId.Normal;
        this._updateView();
    }

    protected override async _onClosed(): Promise<void> {
        GamePanels_Manager.closePanel(GamePanels_Dict.getDict().MeRlwDifficultyPlayerTalentPanel);
        this._cachedRemovedRuleMap.clear();
        await super._onClosed();
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }

    private _onTouchedBtnEasy(): void {
        this._selectedDifficultyId = RogueLike_Constants.DifficultyId.Easy;
        this._updateView();
    }
    private _onTouchedBtnNormal(): void {
        this._selectedDifficultyId = RogueLike_Constants.DifficultyId.Normal;
        this._updateView();
    }
    private _onTouchedBtnHard(): void {
        this._selectedDifficultyId = RogueLike_Constants.DifficultyId.Hard;
        this._updateView();
    }
    private _onTouchedBtnNightmare(): void {
        this._selectedDifficultyId = RogueLike_Constants.DifficultyId.Nightmare;
        this._updateView();
    }

    private _openHelpPanel(titleTextType: Lang_TextType.TextType, contentTextType: Lang_TextType.TextType): void {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getTitle   : () => Lang_Utils.getText(titleTextType),
            getContent : () => Lang_Utils.getText(contentTextType),
        });
    }

    private _onTouchedGroupHelpEnableDifficulty(): void {
        this._openHelpPanel(Lang_TextType.TextType.B0433, Lang_TextType.TextType.RlwHelpEnableDifficulty);
    }

    private _onTouchedToggleDifficulty(): void {
        const war     = this.getOpenData()?.war;
        const rlwData = this._getRogueLikeMapData();
        if ((war == null) || (rlwData == null) || (war.getIsReviewingMap())) {
            return;
        }

        const difficultyId = this._selectedDifficultyId;
        const existingRule = this._getSelectedDifficultyRule();
        if (existingRule != null) {
            if (rlwData.getDifficultyRuleArray().length <= 1) {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
                FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
                return;
            }

            this._cachedRemovedRuleMap.set(difficultyId, existingRule.clone());
            const defaultRuleId = war.getTemplateWarRuleArray()?.[0]?.getRuleId() ?? 0;
            if (RogueLike_Utils.setDifficultyRuleEnabled({
                rogueLikeMapData         : rlwData,
                difficultyId             : difficultyId,
                isEnabled                : false,
                defaultTemplateWarRuleId : defaultRuleId,
            })) {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                war.setIsMapModified(true);
                this._updateView();
            }
        } else {
            const templateRuleArray = war.getTemplateWarRuleArray();
            const usedRuleIdSet     = new Set(rlwData.getDifficultyRuleArray().map(v => v.getTemplateWarRuleId() ?? -1));
            const firstUnusedRule   = templateRuleArray.find(v => !usedRuleIdSet.has(v.getRuleId()));
            const defaultRuleId     = firstUnusedRule?.getRuleId() ?? templateRuleArray[0]?.getRuleId() ?? 0;
            if (RogueLike_Utils.setDifficultyRuleEnabled({
                rogueLikeMapData         : rlwData,
                difficultyId             : difficultyId,
                isEnabled                : true,
                defaultTemplateWarRuleId : defaultRuleId,
                cachedRule               : this._cachedRemovedRuleMap.get(difficultyId),
            })) {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                war.setIsMapModified(true);
                this._updateView();
            }
        }
    }

    private _onTouchedGroupHelpTemplateWarRule(): void {
        this._openHelpPanel(Lang_TextType.TextType.B0314, Lang_TextType.TextType.RlwHelpTemplateWarRule);
    }

    private _onTouchedTemplateWarRule(): void {
        const war = this.getOpenData()?.war;
        const rule = this._getSelectedDifficultyRule();
        if ((war == null) || (rule == null) || (war.getIsReviewingMap())) {
            return;
        }

        const ruleArray = war.getTemplateWarRuleArray();
        if (!ruleArray.length) {
            FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }

        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        const currRuleId = rule.getTemplateWarRuleId() ?? -1;
        const currIndex  = ruleArray.findIndex(v => v.getRuleId() === currRuleId);
        const nextRule   = ruleArray[(currIndex + 1) % ruleArray.length];
        rule.setTemplateWarRuleId(nextRule.getRuleId());
        war.setIsMapModified(true);
        this._updateView();
    }

    private _onTouchedGroupHelpStandardTurns(): void {
        this._openHelpPanel(Lang_TextType.TextType.RlwStandardTurns, Lang_TextType.TextType.RlwHelpStandardTurns);
    }

    private _onTouchedStandardTurns(): void {
        const war  = this.getOpenData()?.war;
        const rule = this._getSelectedDifficultyRule();
        if ((war == null) || (rule == null) || (war.getIsReviewingMap())) {
            return;
        }

        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.RlwStandardTurns),
            currentValue : rule.getStandardTurns() ?? 10,
            minValue     : 1,
            maxValue     : 9999,
            callback     : value => {
                rule.setStandardTurns(value);
                war.setIsMapModified(true);
                this._updateView();
            },
        });
    }

    private _onTouchedGroupHelpStandardOps(): void {
        this._openHelpPanel(Lang_TextType.TextType.RlwStandardOps, Lang_TextType.TextType.RlwHelpStandardOps);
    }

    private _onTouchedStandardOps(): void {
        const war  = this.getOpenData()?.war;
        const rule = this._getSelectedDifficultyRule();
        if ((war == null) || (rule == null) || (war.getIsReviewingMap())) {
            return;
        }

        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.RlwStandardOps),
            currentValue : rule.getStandardOperationsCount() ?? 50,
            minValue     : 0,
            maxValue     : 999999,
            callback     : value => {
                rule.setStandardOperationsCount(value);
                war.setIsMapModified(true);
                this._updateView();
            },
        });
    }

    private _onTouchedGroupHelpScoreMultiplierPct(): void {
        this._openHelpPanel(Lang_TextType.TextType.RlwScoreMultiplierPct, Lang_TextType.TextType.RlwHelpScoreMultiplierPct);
    }

    private _onTouchedScoreMultiplierPct(): void {
        const war  = this.getOpenData()?.war;
        const rule = this._getSelectedDifficultyRule();
        if ((war == null) || (rule == null) || (war.getIsReviewingMap())) {
            return;
        }

        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.RlwScoreMultiplierPct),
            currentValue : rule.getScoreMultiplierPct() ?? 100,
            minValue     : 0,
            maxValue     : 10000,
            callback     : value => {
                rule.setScoreMultiplierPct(value);
                war.setIsMapModified(true);
                this._updateView();
            },
        });
    }

    private _onTouchedGroupHelpGuaranteedScore(): void {
        this._openHelpPanel(Lang_TextType.TextType.RlwGuaranteedScore, Lang_TextType.TextType.RlwHelpGuaranteedScore);
    }

    private _onTouchedGuaranteedScore(): void {
        const war  = this.getOpenData()?.war;
        const rule = this._getSelectedDifficultyRule();
        if ((war == null) || (rule == null) || (war.getIsReviewingMap())) {
            return;
        }

        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.RlwGuaranteedScore),
            currentValue : rule.getGuaranteedScore() ?? 1000,
            minValue     : 0,
            maxValue     : Numbers_Constants.MaxInt32,
            callback     : value => {
                rule.setGuaranteedScore(value);
                war.setIsMapModified(true);
                this._updateView();
            },
        });
    }

    private _onTouchedGroupHelpPostBattleTalentDrawCount(): void {
        this._openHelpPanel(
            Lang_TextType.TextType.RlwPostBattleTalentDrawCount,
            Lang_TextType.TextType.RlwHelpPostBattleTalentDrawCount,
        );
    }

    private _onTouchedPostBattleTalentDrawCount(): void {
        this._openOptionalIntegerInput({
            getTitle : () => Lang_Utils.getText(Lang_TextType.TextType.RlwPostBattleTalentDrawCount),
            minValue : RogueLike_Constants.MinPostBattleTalentDrawCount,
            maxValue : RogueLike_Constants.MaxPostBattleTalentDrawCount,
            getter   : rule => rule.getPostBattleTalentDrawCount(),
            setter   : (rule, value) => rule.setPostBattleTalentDrawCount(value),
        });
    }

    private _onTouchedGroupHelpPostBattleTalentChoiceCount(): void {
        this._openHelpPanel(
            Lang_TextType.TextType.RlwPostBattleTalentChoiceCount,
            Lang_TextType.TextType.RlwHelpPostBattleTalentChoiceCount,
        );
    }

    private _onTouchedPostBattleTalentChoiceCount(): void {
        this._openOptionalIntegerInput({
            getTitle : () => Lang_Utils.getText(Lang_TextType.TextType.RlwPostBattleTalentChoiceCount),
            minValue : RogueLike_Constants.MinPostBattleTalentChoiceCount,
            maxValue : RogueLike_Constants.MaxPostBattleTalentChoiceCount,
            getter   : rule => rule.getPostBattleTalentChoiceCount(),
            setter   : (rule, value) => rule.setPostBattleTalentChoiceCount(value),
        });
    }

    private _onTouchedGroupHelpPostBattleSkipRewardGold(): void {
        this._openHelpPanel(
            Lang_TextType.TextType.RlwPostBattleSkipRewardGold,
            Lang_TextType.TextType.RlwHelpPostBattleSkipRewardGold,
        );
    }

    private _onTouchedPostBattleSkipRewardGold(): void {
        const war  = this.getOpenData()?.war;
        const rule = this._getSelectedDifficultyRule();
        if ((war == null) || (rule == null) || (war.getIsReviewingMap())) {
            return;
        }

        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.RlwPostBattleSkipRewardGold),
            currentValue : rule.getPostBattleSkipRewardGold(),
            minValue     : RogueLike_Constants.MinPostBattleSkipRewardGold,
            maxValue     : Numbers_Constants.MaxInt32,
            callback     : value => {
                rule.setPostBattleSkipRewardGold(value);
                war.setIsMapModified(true);
                this._updateView();
            },
        });
    }

    private _onTouchedGroupHelpRewardRarityMultipliers(): void {
        this._openHelpPanel(Lang_TextType.TextType.RlwRewardRarityMultipliers, Lang_TextType.TextType.RlwHelpRewardRarityMultipliers);
    }

    private _onTouchedRewardRarityMultipliers(): void {
        this._openRarityMultipliersInput(
            () => Lang_Utils.getText(Lang_TextType.TextType.RlwRewardRarityMultipliers),
            rule => rule.getRewardRarityWeightMultipliers(),
            (rule, arr) => rule.setRewardRarityWeightMultipliers(arr),
        );
    }

    private _onTouchedGroupHelpShopTalentSlotCount(): void {
        this._openHelpPanel(
            Lang_TextType.TextType.RlwShopTalentSlotCount,
            Lang_TextType.TextType.RlwHelpShopTalentSlotCount,
        );
    }

    private _onTouchedShopTalentSlotCount(): void {
        this._openOptionalIntegerInput({
            getTitle : () => Lang_Utils.getText(Lang_TextType.TextType.RlwShopTalentSlotCount),
            minValue : RogueLike_Constants.MinShopTalentSlotCount,
            maxValue : RogueLike_Constants.MaxShopTalentSlotCount,
            getter   : rule => rule.getShopTalentSlotCount(),
            setter   : (rule, value) => rule.setShopTalentSlotCount(value),
        });
    }

    private _onTouchedGroupHelpShopRarityMultipliers(): void {
        this._openHelpPanel(Lang_TextType.TextType.RlwShopRarityMultipliers, Lang_TextType.TextType.RlwHelpShopRarityMultipliers);
    }

    private _onTouchedShopRarityMultipliers(): void {
        this._openRarityMultipliersInput(
            () => Lang_Utils.getText(Lang_TextType.TextType.RlwShopRarityMultipliers),
            rule => rule.getShopRarityWeightMultipliers(),
            (rule, arr) => rule.setShopRarityWeightMultipliers(arr),
        );
    }

    private _onTouchedGroupHelpPlayerTalents(): void {
        this._openHelpPanel(Lang_TextType.TextType.RlwAiPresetTalents, Lang_TextType.TextType.RlwHelpAiPresetTalents);
    }

    private _onTouchedPlayerTalents(): void {
        const war  = this.getOpenData()?.war;
        const rule = this._getSelectedDifficultyRule();
        if ((war == null) || (rule == null)) {
            return;
        }

        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().MeRlwDifficultyPlayerTalentPanel, {
            war            : war,
            difficultyRule : rule,
            onModified     : () => {
                this._updateView();
            },
        });
    }

    private _openRarityMultipliersInput(
        getTitle : () => string,
        getter   : (rule: RlwDifficultyRuleData) => number[],
        setter   : (rule: RlwDifficultyRuleData, arr: number[]) => void,
    ): void {
        const war  = this.getOpenData()?.war;
        const rule = this._getSelectedDifficultyRule();
        if ((war == null) || (rule == null) || (war.getIsReviewingMap())) {
            return;
        }

        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        const currentArr = getter(rule);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputPanel, {
            title        : getTitle(),
            tips         : "e.g. 80,70,50,25,10",
            currentValue : currentArr.join(","),
            maxChars     : 64,
            charRestrict : "0-9, ",
            canBeEmpty   : false,
            isAutoClose  : false,
            callback     : panel => {
                const parsed = RogueLike_Utils.parseRarityWeightMultipliers(panel.getInputText());
                if (parsed == null) {
                    FloatText.showLang(Lang_TextType.TextType.A0098);
                    return;
                }
                setter(rule, parsed);
                war.setIsMapModified(true);
                panel.closePanel();
                this._updateView();
            },
        });
    }

    private _openOptionalIntegerInput({
        getTitle,
        minValue,
        maxValue,
        getter,
        setter,
    }: {
        getTitle : () => string;
        minValue : number;
        maxValue : number;
        getter   : (rule: RlwDifficultyRuleData) => number | null | undefined;
        setter   : (rule: RlwDifficultyRuleData, value: number | null) => void;
    }): void {
        const war  = this.getOpenData()?.war;
        const rule = this._getSelectedDifficultyRule();
        if ((war == null) || (rule == null) || (war.getIsReviewingMap())) {
            return;
        }

        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        const currentValue = getter(rule);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputPanel, {
            title        : getTitle(),
            tips         : `[${minValue}, ${maxValue}]`,
            currentValue : currentValue == null ? `` : `${currentValue}`,
            maxChars     : 4,
            charRestrict : `0-9`,
            canBeEmpty   : true,
            isAutoClose  : false,
            callback     : panel => {
                const parsed = RogueLike_Utils.parseOptionalIntegerInRange(panel.getInputText(), minValue, maxValue);
                if (!parsed.isValid) {
                    FloatText.showLang(Lang_TextType.TextType.A0098);
                    return;
                }
                setter(rule, parsed.value);
                war.setIsMapModified(true);
                panel.closePanel();
                this._updateView();
            },
        });
    }

    private _getRogueLikeMapData(): RogueLikeMapData | null {
        return this.getOpenData()?.war.getRogueLikeMapData() ?? null;
    }

    private _getSelectedDifficultyRule(): RlwDifficultyRuleData | null {
        const rlwData = this._getRogueLikeMapData();
        if (rlwData == null) {
            return null;
        }
        return rlwData.getDifficultyRuleArray().find(v => v.getDifficultyId() === this._selectedDifficultyId) ?? null;
    }

    private _updateView(): void {
        this._updateComponentsForLanguage();
        this._updateDifficultyButtons();
        this._updateRuleFields();
        void this._updateStatus();
    }

    private _updateComponentsForLanguage(): void {
        this._updateGroupTitle();
        this._btnEasy.setLangText(Lang_TextType.TextType.RlwDifficultyEasy);
        this._btnNormal.setLangText(Lang_TextType.TextType.RlwDifficultyNormal);
        this._btnHard.setLangText(Lang_TextType.TextType.RlwDifficultyHard);
        this._btnNightmare.setLangText(Lang_TextType.TextType.RlwDifficultyNightmare);

        this._labelEnableDifficultyTitle.setLangText(Lang_TextType.TextType.B0433);
        this._labelTemplateWarRuleTitle.setLangText(Lang_TextType.TextType.B0314);
        this._labelStandardTurnsTitle.setLangText(Lang_TextType.TextType.RlwStandardTurns);
        this._labelStandardOpsTitle.setLangText(Lang_TextType.TextType.RlwStandardOps);
        this._labelScoreMultiplierPctTitle.setLangText(Lang_TextType.TextType.RlwScoreMultiplierPct);
        this._labelGuaranteedScoreTitle.setLangText(Lang_TextType.TextType.RlwGuaranteedScore);
        this._labelPostBattleTalentDrawCountTitle.setLangText(Lang_TextType.TextType.RlwPostBattleTalentDrawCount);
        this._labelPostBattleTalentChoiceCountTitle.setLangText(Lang_TextType.TextType.RlwPostBattleTalentChoiceCount);
        this._labelPostBattleSkipRewardGoldTitle.setLangText(Lang_TextType.TextType.RlwPostBattleSkipRewardGold);
        this._labelRewardRarityMultipliersTitle.setLangText(Lang_TextType.TextType.RlwRewardRarityMultipliers);
        this._labelShopTalentSlotCountTitle.setLangText(Lang_TextType.TextType.RlwShopTalentSlotCount);
        this._labelShopRarityMultipliersTitle.setLangText(Lang_TextType.TextType.RlwShopRarityMultipliers);
        this._labelPlayerTalentsTitle.setLangText(Lang_TextType.TextType.RlwAiPresetTalents);
    }

    private _updateDifficultyButtons(): void {
        const diff       = this._selectedDifficultyId;
        const enabledSet = new Set(
            this._getRogueLikeMapData()?.getDifficultyRuleArray().map(v => v.getDifficultyId() ?? 0) ?? [],
        );
        const buttons: [RogueLike_Constants.DifficultyId, Ui_Interfaces_IUiButton.IUiButton][] = [
            [RogueLike_Constants.DifficultyId.Easy,      this._btnEasy],
            [RogueLike_Constants.DifficultyId.Normal,    this._btnNormal],
            [RogueLike_Constants.DifficultyId.Hard,      this._btnHard],
            [RogueLike_Constants.DifficultyId.Nightmare, this._btnNightmare],
        ];
        for (const [diffId, btn] of buttons) {
            const isSelected = diffId === diff;
            const isEnabled  = enabledSet.has(diffId);
            btn.setAlpha(isEnabled ? 1 : 0.45);
            btn.setTextBold(isSelected);
            btn.setTextColor(isSelected
                ? Graphics_Constants.ColorValue.Yellow
                : (isEnabled ? Graphics_Constants.ColorValue.White : Graphics_Constants.ColorValue.Dark));
        }
    }

    private _updateGroupTitle(): void {
        const rlwData = this._getRogueLikeMapData();
        this._labelTitle.setLangText(Lang_TextType.TextType.RlwMapSettings);
        this._labelMapInfo.setText(rlwData == null
            ? `--`
            : `#${rlwData.getRlwCampaignId()}-${rlwData.getLevelId()} (rev ${rlwData.getRevision()})`,
        );

        this._groupTitle.arrangeItems();
    }

    private _updateRuleFields(): void {
        const rlwData   = this._getRogueLikeMapData();
        const war       = this.getOpenData()?.war;
        const rule      = this._getSelectedDifficultyRule();
        if (rule == null) {
            this._labelEnableDifficulty.setLangText(Lang_TextType.TextType.B0432);
            this._labelEnableDifficulty.setTextColor(Graphics_Constants.ColorValue.Red);
        } else {
            this._labelEnableDifficulty.setLangText(Lang_TextType.TextType.B0431);
            this._labelEnableDifficulty.setTextColor(Graphics_Constants.ColorValue.Green);
        }

        if ((war == null) || (rule == null)) {
            this._labelTemplateWarRule.setText(`--`);
            this._labelTemplateWarRule.setTextColor(Graphics_Constants.ColorValue.Dark);
            this._labelStandardTurns.setText(`--`);
            this._labelStandardOps.setText(`--`);
            this._labelScoreMultiplierPct.setText(`--`);
            this._labelGuaranteedScore.setText(`--`);
            this._labelPostBattleTalentDrawCount.setText(`--`);
            this._labelPostBattleTalentDrawCount.setTextColor(Graphics_Constants.ColorValue.Dark);
            this._labelPostBattleTalentChoiceCount.setText(`--`);
            this._labelPostBattleTalentChoiceCount.setTextColor(Graphics_Constants.ColorValue.Dark);
            this._labelPostBattleSkipRewardGold.setText(`--`);
            this._labelPostBattleSkipRewardGold.setTextColor(Graphics_Constants.ColorValue.Dark);
            this._labelRewardRarityMultipliers.setText(`--`);
            this._labelRewardRarityMultipliers.setTextColor(Graphics_Constants.ColorValue.Dark);
            this._labelShopTalentSlotCount.setText(`--`);
            this._labelShopTalentSlotCount.setTextColor(Graphics_Constants.ColorValue.Dark);
            this._labelShopRarityMultipliers.setText(`--`);
            this._labelShopRarityMultipliers.setTextColor(Graphics_Constants.ColorValue.Dark);
            this._labelPlayerTalents.setText(`--`);
            this._labelPlayerTalents.setTextColor(Graphics_Constants.ColorValue.Dark);
            return;
        }

        const ruleId          = rule.getTemplateWarRuleId() ?? 0;
        const templateRule    = war.getTemplateWarRuleArray().find(v => v.getRuleId() === ruleId);
        const hasDuplicateId  = rlwData != null && rlwData.getDifficultyRuleArray().some(v =>
            (v.getDifficultyId() !== rule.getDifficultyId()) && ((v.getTemplateWarRuleId() ?? 0) === ruleId),
        );
        if (templateRule == null) {
            this._labelTemplateWarRule.setText(`#${ruleId} (missing)`);
            this._labelTemplateWarRule.setTextColor(Graphics_Constants.ColorValue.Red);
        } else {
            const ruleName = Lang_Utils.getLanguageText({ textArray : templateRule.getRuleNameArray() }) ?? Lang_Utils.getText(Lang_TextType.TextType.B0277);
            this._labelTemplateWarRule.setText(`#${ruleId} ${ruleName}`);
            this._labelTemplateWarRule.setTextColor(hasDuplicateId ? Graphics_Constants.ColorValue.Red : Graphics_Constants.ColorValue.White);
        }

        this._labelStandardTurns.setText(`${rule.getStandardTurns() ?? 0}`);
        this._labelStandardOps.setText(`${rule.getStandardOperationsCount() ?? 0}`);
        this._labelScoreMultiplierPct.setText(`${rule.getScoreMultiplierPct() ?? 0}%`);
        this._labelGuaranteedScore.setText(`${rule.getGuaranteedScore() ?? 0}`);

        const globalCfg   = war.getGcData().getRogueLikeGlobalCfg();
        const defaultText = Lang_Utils.getText(Lang_TextType.TextType.B0543);

        const drawCount = rule.getPostBattleTalentDrawCount();
        this._labelPostBattleTalentDrawCount.setText(drawCount == null
            ? `${defaultText} (${RogueLike_Constants.DefaultPostBattleTalentDrawCount})`
            : `${drawCount}`);
        this._labelPostBattleTalentDrawCount.setTextColor(
            (drawCount == null) || ((drawCount >= RogueLike_Constants.MinPostBattleTalentDrawCount) && (drawCount <= RogueLike_Constants.MaxPostBattleTalentDrawCount))
                ? Graphics_Constants.ColorValue.White
                : Graphics_Constants.ColorValue.Red,
        );

        const choiceCount = rule.getPostBattleTalentChoiceCount();
        this._labelPostBattleTalentChoiceCount.setText(choiceCount == null
            ? `${defaultText} (${globalCfg.getPostBattleTalentChoiceCount()})`
            : `${choiceCount}`);
        this._labelPostBattleTalentChoiceCount.setTextColor(
            (choiceCount == null) || ((choiceCount >= RogueLike_Constants.MinPostBattleTalentChoiceCount) && (choiceCount <= RogueLike_Constants.MaxPostBattleTalentChoiceCount))
                ? Graphics_Constants.ColorValue.White
                : Graphics_Constants.ColorValue.Red,
        );

        const skipGold = rule.getPostBattleSkipRewardGold();
        this._labelPostBattleSkipRewardGold.setText(`${skipGold}`);
        this._labelPostBattleSkipRewardGold.setTextColor(
            skipGold >= RogueLike_Constants.MinPostBattleSkipRewardGold
                ? Graphics_Constants.ColorValue.White
                : Graphics_Constants.ColorValue.Red,
        );

        const rewardArr     = rule.getRewardRarityWeightMultipliers();
        const isRewardValid = (rewardArr.length === RogueLike_Constants.AllRarityIdArray.length) && (rewardArr.every(v => v >= 0));
        this._labelRewardRarityMultipliers.setText(rewardArr.length ? rewardArr.join(",") : Lang_Utils.getText(Lang_TextType.TextType.None));
        this._labelRewardRarityMultipliers.setTextColor(isRewardValid ? Graphics_Constants.ColorValue.White : Graphics_Constants.ColorValue.Red);

        const slotCount = rule.getShopTalentSlotCount();
        this._labelShopTalentSlotCount.setText(slotCount == null
            ? `${defaultText} (${globalCfg.getShopTalentSlotCount()})`
            : `${slotCount}`);
        this._labelShopTalentSlotCount.setTextColor(
            (slotCount == null) || ((slotCount >= RogueLike_Constants.MinShopTalentSlotCount) && (slotCount <= RogueLike_Constants.MaxShopTalentSlotCount))
                ? Graphics_Constants.ColorValue.White
                : Graphics_Constants.ColorValue.Red,
        );

        const shopArr     = rule.getShopRarityWeightMultipliers();
        const isShopValid = (shopArr.length === RogueLike_Constants.AllRarityIdArray.length) && (shopArr.every(v => v >= 0));
        this._labelShopRarityMultipliers.setText(shopArr.length ? shopArr.join(",") : Lang_Utils.getText(Lang_TextType.TextType.None));
        this._labelShopRarityMultipliers.setTextColor(isShopValid ? Graphics_Constants.ColorValue.White : Graphics_Constants.ColorValue.Red);

        const { forcesCount, totalStacks } = RogueLike_Utils.getDifficultyPlayerTalentCountSummary(rule);
        const playerTalentError            = templateRule != null
            ? RogueLike_Utils.getErrorCodeForDifficultyPlayerTalentArray({
                playerTalentArray     : rule.getPlayerTalentArray(),
                templateWarRule       : templateRule,
                playersCountUnneutral : war.getPlayersCountUnneutral(),
                gameConfig            : war.getGcData(),
            })
            : Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_06;
        this._labelPlayerTalents.setText(forcesCount > 0
            ? Lang_Utils.getFormattedText(Lang_TextType.TextType.RlwFormatAiPresetTalentsBrief, forcesCount, totalStacks)
            : Lang_Utils.getText(Lang_TextType.TextType.None));
        this._labelPlayerTalents.setTextColor(playerTalentError === Utils_ClientErrorCode.ClientErrorCode.NoError
            ? Graphics_Constants.ColorValue.White
            : Graphics_Constants.ColorValue.Red);
    }

    private async _updateStatus(): Promise<void> {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const mapRawData = await war.serializeForMap();
        const errorCode  = RogueLike_Utils.getErrorCodeForRogueLikeMapData(mapRawData, war.getGcData());
        if (errorCode === Utils_ClientErrorCode.ClientErrorCode.NoError) {
            this._labelStatus.setLangText(Lang_TextType.TextType.A0786);
            this._labelStatus.setTextColor(Graphics_Constants.ColorValue.Green);
        } else {
            this._labelStatus.setText(Lang_Utils.getErrorText(errorCode));
            this._labelStatus.setTextColor(Graphics_Constants.ColorValue.Yellow);
        }
    }
}
