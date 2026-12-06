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
    private readonly _imgMask!                       : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!                         : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!                    : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnClose!                      : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelMapInfo!                  : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _btnEasy!                       : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnNormal!                     : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnHard!                       : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnNightmare!                  : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _labelTemplateWarRuleTitle!     : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupModifyTemplateWarRule!    : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTemplateWarRule!          : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _labelStandardTurnsTitle!       : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupModifyStandardTurns!      : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelStandardTurns!            : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _labelStandardOpsTitle!         : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupModifyStandardOps!        : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelStandardOps!              : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _labelScoreMultiplierPctTitle!  : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupModifyScoreMultiplierPct! : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelScoreMultiplierPct!       : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _labelGuaranteedScoreTitle!     : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupModifyGuaranteedScore!    : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelGuaranteedScore!          : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _labelRewardRarityOverrideTitle!  : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupModifyRewardRarityOverride! : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelRewardRarityOverride!       : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _labelShopRarityOverrideTitle!    : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _groupModifyShopRarityOverride!   : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelShopRarityOverride!         : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _labelStatus!                   : Ui_Interfaces_IUiLabel.IUiLabel;

    private _selectedDifficultyId : RogueLike_Constants.DifficultyId = RogueLike_Constants.DifficultyId.Easy;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged", callback : this._onNotifyLanguageChanged },
        ]);
        this._setUiListenerArray([
            { ui : this._btnClose,                         callback : this.closePanel },
            { ui : this._btnEasy,                          callback : () => this._onTouchedDifficulty(RogueLike_Constants.DifficultyId.Easy) },
            { ui : this._btnNormal,                        callback : () => this._onTouchedDifficulty(RogueLike_Constants.DifficultyId.Normal) },
            { ui : this._btnHard,                          callback : () => this._onTouchedDifficulty(RogueLike_Constants.DifficultyId.Hard) },
            { ui : this._btnNightmare,                     callback : () => this._onTouchedDifficulty(RogueLike_Constants.DifficultyId.Nightmare) },
            { ui : this._groupModifyTemplateWarRule,       callback : this._onTouchedTemplateWarRule },
            { ui : this._groupModifyStandardTurns,         callback : this._onTouchedStandardTurns },
            { ui : this._groupModifyStandardOps,           callback : this._onTouchedStandardOps },
            { ui : this._groupModifyScoreMultiplierPct,    callback : this._onTouchedScoreMultiplierPct },
            { ui : this._groupModifyGuaranteedScore,       callback : this._onTouchedGuaranteedScore },
            { ui : this._groupModifyRewardRarityOverride,  callback : this._onTouchedRewardRarityOverride },
            { ui : this._groupModifyShopRarityOverride,    callback : this._onTouchedShopRarityOverride },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);
    }

    protected override async _doApplyOpenData(): Promise<void> {
        const war = this.getOpenData()?.war;
        const rlwData = war?.getRogueLikeMapData();
        if ((war != null) && (rlwData != null)) {
            const defaultRuleId = war.getTemplateWarRuleArray()?.[0]?.getRuleId() ?? 0;
            RogueLike_Utils.ensureAllDifficultyRules(rlwData, defaultRuleId);
        }
        this._selectedDifficultyId = RogueLike_Constants.DifficultyId.Easy;
        this._updateView();
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }

    private _onTouchedDifficulty(difficultyId: RogueLike_Constants.DifficultyId): void {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        this._selectedDifficultyId = difficultyId;
        this._updateView();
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

    private _onTouchedRewardRarityOverride(): void {
        this._openRarityOverrideInput(
            () => Lang_Utils.getText(Lang_TextType.TextType.RlwRewardRarityOverride),
            rule => rule.getRewardRarityWeightMultiplierOverride(),
            (rule, arr) => rule.setRewardRarityWeightMultiplierOverride(arr),
        );
    }

    private _onTouchedShopRarityOverride(): void {
        this._openRarityOverrideInput(
            () => Lang_Utils.getText(Lang_TextType.TextType.RlwShopRarityOverride),
            rule => rule.getShopRarityWeightMultiplierOverride(),
            (rule, arr) => rule.setShopRarityWeightMultiplierOverride(arr),
        );
    }

    private _openRarityOverrideInput(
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
            tips         : "e.g. 0,0,0,100 (empty = global table)",
            currentValue : currentArr.join(","),
            maxChars     : 64,
            charRestrict : "0-9, ",
            canBeEmpty   : true,
            isAutoClose  : false,
            callback     : panel => {
                const parsed = RogueLike_Utils.parseRarityWeightMultiplierOverride(panel.getInputText());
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
        this._labelTitle.setLangText(Lang_TextType.TextType.RlwMapSettings);
        this._btnEasy.setLangText(Lang_TextType.TextType.RlwDifficultyEasy);
        this._btnNormal.setLangText(Lang_TextType.TextType.RlwDifficultyNormal);
        this._btnHard.setLangText(Lang_TextType.TextType.RlwDifficultyHard);
        this._btnNightmare.setLangText(Lang_TextType.TextType.RlwDifficultyNightmare);

        this._labelTemplateWarRuleTitle.setLangText(Lang_TextType.TextType.B0314);
        this._labelStandardTurnsTitle.setLangText(Lang_TextType.TextType.RlwStandardTurns);
        this._labelStandardOpsTitle.setLangText(Lang_TextType.TextType.RlwStandardOps);
        this._labelScoreMultiplierPctTitle.setLangText(Lang_TextType.TextType.RlwScoreMultiplierPct);
        this._labelGuaranteedScoreTitle.setLangText(Lang_TextType.TextType.RlwGuaranteedScore);
        this._labelRewardRarityOverrideTitle.setLangText(Lang_TextType.TextType.RlwRewardRarityOverride);
        this._labelShopRarityOverrideTitle.setLangText(Lang_TextType.TextType.RlwShopRarityOverride);
    }

    private _updateDifficultyButtons(): void {
        const diff = this._selectedDifficultyId;
        this._btnEasy.setTextColor(diff === RogueLike_Constants.DifficultyId.Easy ? Graphics_Constants.ColorValue.Yellow : Graphics_Constants.ColorValue.White);
        this._btnNormal.setTextColor(diff === RogueLike_Constants.DifficultyId.Normal ? Graphics_Constants.ColorValue.Yellow : Graphics_Constants.ColorValue.White);
        this._btnHard.setTextColor(diff === RogueLike_Constants.DifficultyId.Hard ? Graphics_Constants.ColorValue.Yellow : Graphics_Constants.ColorValue.White);
        this._btnNightmare.setTextColor(diff === RogueLike_Constants.DifficultyId.Nightmare ? Graphics_Constants.ColorValue.Yellow : Graphics_Constants.ColorValue.White);
    }

    private _updateRuleFields(): void {
        const rlwData = this._getRogueLikeMapData();
        this._labelMapInfo.setText(rlwData == null
            ? `--`
            : `${Lang_Utils.getText(Lang_TextType.TextType.RlwCampaign)} #${rlwData.getRlwCampaignId()}-${rlwData.getLevelId()} (rev ${rlwData.getRevision()})`,
        );

        const war  = this.getOpenData()?.war;
        const rule = this._getSelectedDifficultyRule();
        if ((war == null) || (rule == null)) {
            this._labelTemplateWarRule.setText(`--`);
            this._labelStandardTurns.setText(`--`);
            this._labelStandardOps.setText(`--`);
            this._labelScoreMultiplierPct.setText(`--`);
            this._labelGuaranteedScore.setText(`--`);
            this._labelRewardRarityOverride.setText(`--`);
            this._labelShopRarityOverride.setText(`--`);
            return;
        }

        const ruleId       = rule.getTemplateWarRuleId() ?? 0;
        const templateRule = war.getTemplateWarRuleArray().find(v => v.getRuleId() === ruleId);
        if (templateRule == null) {
            this._labelTemplateWarRule.setText(`#${ruleId} (missing)`);
            this._labelTemplateWarRule.setTextColor(Graphics_Constants.ColorValue.Red);
        } else {
            const ruleName = Lang_Utils.getLanguageText({ textArray : templateRule.getRuleNameArray() }) ?? Lang_Utils.getText(Lang_TextType.TextType.B0277);
            this._labelTemplateWarRule.setText(`#${ruleId} ${ruleName}`);
            this._labelTemplateWarRule.setTextColor(Graphics_Constants.ColorValue.White);
        }

        this._labelStandardTurns.setText(`${rule.getStandardTurns() ?? 0}`);
        this._labelStandardOps.setText(`${rule.getStandardOperationsCount() ?? 0}`);
        this._labelScoreMultiplierPct.setText(`${rule.getScoreMultiplierPct() ?? 0}%`);
        this._labelGuaranteedScore.setText(`${rule.getGuaranteedScore() ?? 0}`);

        const rewardArr = rule.getRewardRarityWeightMultiplierOverride();
        this._labelRewardRarityOverride.setText(rewardArr.length ? rewardArr.join(",") : Lang_Utils.getText(Lang_TextType.TextType.None));

        const shopArr = rule.getShopRarityWeightMultiplierOverride();
        this._labelShopRarityOverride.setText(shopArr.length ? shopArr.join(",") : Lang_Utils.getText(Lang_TextType.TextType.None));
    }

    private async _updateStatus(): Promise<void> {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const mapRawData = await war.serializeForMap();
        const errorCode  = RogueLike_Utils.getErrorCodeForRogueLikeMapData(mapRawData);
        if (errorCode === Utils_ClientErrorCode.ClientErrorCode.NoError) {
            this._labelStatus.setLangText(Lang_TextType.TextType.A0786);
            this._labelStatus.setTextColor(Graphics_Constants.ColorValue.Green);
        } else {
            this._labelStatus.setText(Lang_Utils.getErrorText(errorCode));
            this._labelStatus.setTextColor(Graphics_Constants.ColorValue.Yellow);
        }
    }
}
