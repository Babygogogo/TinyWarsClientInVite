import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Graphics_Constants,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Maps_Constants,
    Notifications_Dispatcher,
    Players_Constants,
    RogueLike_Constants,
    RogueLike_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Ui_Components_UiPanel,
    ValueAndComparators_Constants,
    ValueAndComparators_Utils,
    WarEvents_Actions_Utils_Common,
    type AuxiliaryTypes_AuxiliaryTypes,
    type MapEditor_Models_MeWar,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiLayout,
    type Ui_Interfaces_IUiScroller,
} from "../../internal.ts";
import { ValueAndComparator } from "../../proto/schema/CommonProto/Structure/ValueAndComparator.ts";
import type { WarEventAction } from "../../proto/schema/CommonProto/WarEvent/WarEventAction.ts";
import type { WarEventFullData } from "../../proto/schema/CommonProto/WarEvent/WarEventFullData.ts";
import type { WeaAddPlayerTalentDrawSimple } from "../../proto/schema/CommonProto/WarEvent/WeaAddPlayerTalentDrawSimple.ts";

export interface OpenData {
    war         : MapEditor_Models_MeWar.MeWar;
    fullData    : WarEventFullData;
    action      : WarEventAction;
}

export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!                      : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!                        : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!                   : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnType!                      : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnClose!                     : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _groupDesc!                    : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _labelDesc!                    : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelError!                   : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _sclContent!                   : Ui_Interfaces_IUiScroller.IUiScroller<Ui_Interfaces_IUiContainer.IUiContainer>;

    private readonly _btnConPlayerFilter!           : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _groupModifyConPlayerFilter!   : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelConPlayerFilter!         : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _btnConUnitFilter!             : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _groupModifyConUnitFilter!     : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelConUnitFilter!           : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _btnConUnitComparator!         : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _groupModifyConUnitComparator! : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelConUnitComparator!       : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _btnConTileFilter!             : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _groupModifyConTileFilter!     : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelConTileFilter!           : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _btnConTileComparator!         : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _groupModifyConTileComparator! : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelConTileComparator!       : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _btnActChoiceCount!            : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _groupModifyActChoiceCount!    : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelActChoiceCount!          : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _btnActDrawCount!              : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _groupModifyActDrawCount!      : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelActDrawCount!            : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _btnActRarityWeights!          : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _groupModifyActRarityWeights!  : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelActRarityWeights!        : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _btnActUnusedDrawScore!        : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _groupModifyActUnusedDrawScore!: Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelActUnusedDrawScore!      : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _btnPresetEasy!                : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnPresetNormal!              : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnPresetHard!                : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnPresetNightmare!           : Ui_Interfaces_IUiButton.IUiButton;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnType,                       callback : this._onTouchedBtnType },
            { ui : this._btnClose,                      callback : this.closePanel },

            { ui : this._groupModifyConPlayerFilter,    callback : this._onTouchedGroupModifyConPlayerFilter },
            { ui : this._btnConPlayerFilter,            callback : this._onTouchedBtnConPlayerFilter },

            { ui : this._groupModifyConUnitFilter,      callback : this._onTouchedGroupModifyConUnitFilter },
            { ui : this._btnConUnitFilter,              callback : this._onTouchedBtnConUnitFilter },

            { ui : this._groupModifyConUnitComparator,  callback : this._onTouchedGroupModifyConUnitComparator },
            { ui : this._btnConUnitComparator,          callback : this._onTouchedBtnConUnitComparator },

            { ui : this._groupModifyConTileFilter,      callback : this._onTouchedGroupModifyConTileFilter },
            { ui : this._btnConTileFilter,              callback : this._onTouchedBtnConTileFilter },

            { ui : this._groupModifyConTileComparator,  callback : this._onTouchedGroupModifyConTileComparator },
            { ui : this._btnConTileComparator,          callback : this._onTouchedBtnConTileComparator },

            { ui : this._groupModifyActChoiceCount,     callback : this._onTouchedGroupModifyActChoiceCount },
            { ui : this._btnActChoiceCount,             callback : this._onTouchedBtnActChoiceCount },

            { ui : this._groupModifyActDrawCount,       callback : this._onTouchedGroupModifyActDrawCount },
            { ui : this._btnActDrawCount,               callback : this._onTouchedBtnActDrawCount },

            { ui : this._groupModifyActRarityWeights,   callback : this._onTouchedGroupModifyActRarityWeights },
            { ui : this._btnActRarityWeights,           callback : this._onTouchedBtnActRarityWeights },

            { ui : this._groupModifyActUnusedDrawScore, callback : this._onTouchedGroupModifyActUnusedDrawScore },
            { ui : this._btnActUnusedDrawScore,         callback : this._onTouchedBtnActUnusedDrawScore },

            { ui : this._btnPresetEasy,                 callback : this._onTouchedBtnPresetEasy },
            { ui : this._btnPresetNormal,               callback : this._onTouchedBtnPresetNormal },
            { ui : this._btnPresetHard,                 callback : this._onTouchedBtnPresetHard },
            { ui : this._btnPresetNightmare,            callback : this._onTouchedBtnPresetNightmare },
        ]);
        this._setNotifyListenerArray([
            { type : "LanguageChanged",         callback : this._onNotifyLanguageChanged },
            { type : "WarEventFullDataChanged", callback : this._onNotifyWarEventFullDataChanged },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);
    }

    protected override async _doApplyOpenData(): Promise<void> {
        this._updateView();
        this._sclContent.scrollTop();
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }

    private _onNotifyWarEventFullDataChanged(): void {
        this._updateView();
    }

    private _onTouchedBtnType(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeActionTypeListPanel, {
            war      : openData.war,
            fullData : openData.fullData,
            action   : openData.action,
        });
    }

    private _onTouchedBtnConPlayerFilter(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1007),
        });
    }
    private _onTouchedGroupModifyConPlayerFilter(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const action = this._getAction();
        if (action == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WePlayerFilterPanel, {
            gameConfig            : war.getGcData(),
            playersCountUnneutral : war.getPlayersCountUnneutral(),
            currentFilter         : action.getConPlayerFilter(),
            callback              : filter => {
                action.setConPlayerFilter(filter);
                Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
            },
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnConUnitFilter(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1008),
        });
    }
    private _onTouchedGroupModifyConUnitFilter(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const action = this._getAction();
        if (action == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeUnitFilterPanel, {
            gameConfig            : war.getGcData(),
            playersCountUnneutral : war.getPlayersCountUnneutral(),
            mapSize               : war.getTileMap().getMapSize(),
            currentFilter         : action.getConUnitFilter(),
            callback              : filter => {
                action.setConUnitFilter(filter);

                if ((filter != null) && (!action.getConUnitComparator())) {
                    action.setConUnitComparator(ValueAndComparator.fromJson({
                        comparator : ValueAndComparators_Constants.ComparatorId.EqualTo,
                        value      : 0,
                    }));
                }

                Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
            },
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnConUnitComparator(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1009),
        });
    }
    private _onTouchedGroupModifyConUnitComparator(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const action = this._getAction();
        if (action == null) {
            return;
        }

        const oldCon = action.getConUnitComparator();
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleNumberPanel, {
            getTitleText         : () => Lang_Utils.getText(Lang_TextType.TextType.Comparator),
            availableNumberArray : ValueAndComparators_Constants.AllComparatorIdArray,
            currentNumber        : oldCon?.getComparator(),
            getNumberMainText    : num => Lang_Utils.getComparatorName(num) ?? Lang_Constants.UndefinedError,
            callbackOnConfirm    : sign => {
                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputNullableIntegerPanel, {
                    getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B0160),
                    currentValue : oldCon?.getValue() ?? 0,
                    minValue     : 0,
                    maxValue     : 100000,
                    callback     : unitsCount => {
                        if (unitsCount == null) {
                            action.setConUnitComparator(null);
                            action.setConUnitFilter(null);
                            Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
                        } else {
                            if (oldCon) {
                                oldCon.setValue(unitsCount);
                                oldCon.setComparator(sign);
                            } else {
                                action.setConUnitComparator(ValueAndComparator.fromJson({
                                    value      : unitsCount,
                                    comparator : sign,
                                }));
                            }

                            Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
                        }
                    },
                });
            },
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnConTileFilter(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1010),
        });
    }
    private _onTouchedGroupModifyConTileFilter(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const action = this._getAction();
        if (action == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeTileFilterPanel, {
            gameConfig            : war.getGcData(),
            playersCountUnneutral : war.getPlayersCountUnneutral(),
            mapSize               : war.getTileMap().getMapSize(),
            currentFilter         : action.getConTileFilter(),
            callback              : filter => {
                action.setConTileFilter(filter);

                if ((filter != null) && (!action.getConTileComparator())) {
                    action.setConTileComparator(ValueAndComparator.fromJson({
                        comparator : ValueAndComparators_Constants.ComparatorId.EqualTo,
                        value      : 0,
                    }));
                }

                Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
            },
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnConTileComparator(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1011),
        });
    }
    private _onTouchedGroupModifyConTileComparator(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        const action = this._getAction();
        if (action == null) {
            return;
        }

        const oldCon = action.getConTileComparator();
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonChooseSingleNumberPanel, {
            getTitleText         : () => Lang_Utils.getText(Lang_TextType.TextType.Comparator),
            availableNumberArray : ValueAndComparators_Constants.AllComparatorIdArray,
            currentNumber        : oldCon?.getComparator(),
            getNumberMainText    : num => Lang_Utils.getComparatorName(num) ?? Lang_Constants.UndefinedError,
            callbackOnConfirm    : sign => {
                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputNullableIntegerPanel, {
                    getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B0778),
                    currentValue : oldCon?.getValue() ?? 0,
                    minValue     : 0,
                    maxValue     : Maps_Constants.Common.MaxGridsCount,
                    callback     : tilesCount => {
                        if (tilesCount == null) {
                            action.setConTileComparator(null);
                            action.setConTileFilter(null);
                            Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
                        } else {
                            if (oldCon) {
                                oldCon.setValue(tilesCount);
                                oldCon.setComparator(sign);
                            } else {
                                action.setConTileComparator(ValueAndComparator.fromJson({
                                    value      : tilesCount,
                                    comparator : sign,
                                }));
                            }

                            Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
                        }
                    },
                });
            },
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnActChoiceCount(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.HelpInBattleTalentDraw),
        });
    }
    private _onTouchedGroupModifyActChoiceCount(): void {
        const action = this._getAction();
        if (action == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.ChoiceCount),
            minValue     : Players_Constants.TalentDraw.MinChoiceCount,
            maxValue     : Players_Constants.TalentDraw.MaxChoiceCount,
            currentValue : action.getActChoiceCount(),
            callback     : newValue => {
                action.setActChoiceCount(newValue);
                Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
            },
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnActDrawCount(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.HelpInBattleTalentDraw),
        });
    }
    private _onTouchedGroupModifyActDrawCount(): void {
        const action = this._getAction();
        if (action == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.DrawCount),
            minValue     : Players_Constants.TalentDraw.MinDrawCount,
            maxValue     : Players_Constants.TalentDraw.MaxDrawCount,
            currentValue : action.getActDrawCount(),
            callback     : newValue => {
                action.setActDrawCount(newValue);
                Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
            },
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnActRarityWeights(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.InvalidRarityWeightsTip),
        });
    }
    private _onTouchedBtnActUnusedDrawScore(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.HelpUnusedDrawScore),
        });
    }
    private _onTouchedGroupModifyActUnusedDrawScore(): void {
        const action = this._getAction();
        if (action == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.UnusedDrawScore),
            minValue     : Players_Constants.TalentDraw.MinUnusedDrawScore,
            maxValue     : Players_Constants.TalentDraw.MaxUnusedDrawScore,
            currentValue : action.getActUnusedDrawScore(),
            callback     : newValue => {
                action.setActUnusedDrawScore(newValue);
                Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
            },
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }
    private _onTouchedGroupModifyActRarityWeights(): void {
        const action = this._getAction();
        if (action == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputPanel, {
            title        : Lang_Utils.getText(Lang_TextType.TextType.RarityWeightMultipliers),
            currentValue : action.getActRarityWeightMultipliers().join(`,`),
            tips         : Lang_Utils.getText(Lang_TextType.TextType.InvalidRarityWeightsTip),
            maxChars     : 64,
            charRestrict : `0-9, `,
            isAutoClose  : false,
            callback     : panel => {
                const parsed = _parseRarityWeights(panel.getInputText());
                if (parsed == null) {
                    FloatText.showLang(Lang_TextType.TextType.InvalidRarityWeightsTip);
                    return;
                }

                action.setActRarityWeightMultipliers(parsed);
                Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
                panel.closePanel();
            },
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _onTouchedBtnPresetEasy(): void {
        this._applyRarityPreset(RogueLike_Constants.DifficultyId.Easy);
    }

    private _onTouchedBtnPresetNormal(): void {
        this._applyRarityPreset(RogueLike_Constants.DifficultyId.Normal);
    }

    private _onTouchedBtnPresetHard(): void {
        this._applyRarityPreset(RogueLike_Constants.DifficultyId.Hard);
    }

    private _onTouchedBtnPresetNightmare(): void {
        this._applyRarityPreset(RogueLike_Constants.DifficultyId.Nightmare);
    }

    private _applyRarityPreset(difficultyId: RogueLike_Constants.DifficultyId): void {
        const action = this._getAction();
        if (action == null) {
            return;
        }

        action.setActRarityWeightMultipliers(RogueLike_Utils.getDefaultRewardRarityWeightMultipliers(difficultyId));
        Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
    }

    private _updateView(): void {
        this._updateComponentsForLanguage();
    }

    private _updateComponentsForLanguage(): void {
        this._labelTitle.setText(`${Lang_Utils.getText(Lang_TextType.TextType.WeaAddPlayerTalentDrawSimple)} A${this.getOpenData()?.action.getWeaCommonData()?.getActionId()}`);
        this._btnType.setLangText(Lang_TextType.TextType.B0516);

        this._btnConPlayerFilter.setLangText(Lang_TextType.TextType.PlayerFilter);
        this._btnConUnitFilter.setLangText(Lang_TextType.TextType.UnitFilter);
        this._btnConUnitComparator.setLangText(Lang_TextType.TextType.Comparator);
        this._btnConTileFilter.setLangText(Lang_TextType.TextType.TileFilter);
        this._btnConTileComparator.setLangText(Lang_TextType.TextType.Comparator);
        this._btnActChoiceCount.setLangText(Lang_TextType.TextType.ChoiceCount);
        this._btnActDrawCount.setLangText(Lang_TextType.TextType.DrawCount);
        this._btnActRarityWeights.setLangText(Lang_TextType.TextType.RarityWeightMultipliers);
        this._btnActUnusedDrawScore.setLangText(Lang_TextType.TextType.UnusedDrawScore);

        this._btnPresetEasy.setLangText(Lang_TextType.TextType.RlwDifficultyEasy);
        this._btnPresetNormal.setLangText(Lang_TextType.TextType.RlwDifficultyNormal);
        this._btnPresetHard.setLangText(Lang_TextType.TextType.RlwDifficultyHard);
        this._btnPresetNightmare.setLangText(Lang_TextType.TextType.RlwDifficultyNightmare);

        this._updateLabelDescAndLabelError();
        this._updateLabelsForAction();
    }

    private _updateLabelDescAndLabelError(): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const action     = openData.action;
        const war        = openData.war;
        const errorTip   = WarEvents_Actions_Utils_Common.getErrorTipForAction(openData.fullData, action, war);
        const labelError = this._labelError;
        labelError.setText(errorTip || Lang_Utils.getText(Lang_TextType.TextType.B0493));
        labelError.setTextColor(errorTip ? Graphics_Constants.ColorValue.Red : Graphics_Constants.ColorValue.Green);
        this._labelDesc.setText(WarEvents_Actions_Utils_Common.getDetailDescForAction(action, war.getGcData()) || ``);
        this._groupDesc.arrangeItems();
    }

    private _updateLabelsForAction(): void {
        const action            = this._getAction();
        const conUnitComparator = action?.getConUnitComparator();
        const conTileComparator = action?.getConTileComparator();
        this._labelConPlayerFilter.setText(action?.getConPlayerFilter() == null ? `` : Lang_Utils.getText(Lang_TextType.TextType.B1408));
        this._labelConUnitFilter.setText(action?.getConUnitFilter() == null ? `` : Lang_Utils.getText(Lang_TextType.TextType.B1408));
        this._labelConUnitComparator.setText(conUnitComparator == null ? `` : ValueAndComparators_Utils.getBriefDesc(conUnitComparator));
        this._labelConTileFilter.setText(action?.getConTileFilter() == null ? `` : Lang_Utils.getText(Lang_TextType.TextType.B1408));
        this._labelConTileComparator.setText(conTileComparator == null ? `` : ValueAndComparators_Utils.getBriefDesc(conTileComparator));
        this._labelActChoiceCount.setText(action == null ? `` : `${action.getActChoiceCount()}`);
        this._labelActDrawCount.setText(action == null ? `` : `${action.getActDrawCount()}`);
        this._labelActRarityWeights.setText(action == null ? `` : action.getActRarityWeightMultipliers().join(`, `));
        this._labelActUnusedDrawScore.setText(action == null ? `` : `${action.getActUnusedDrawScore()}`);
    }

    private _getAction(): AuxiliaryTypes_AuxiliaryTypes.Undefinable<WeaAddPlayerTalentDrawSimple> {
        return this.getOpenData()?.action.getWeaAddPlayerTalentDrawSimple();
    }
}

function _parseRarityWeights(rawText: string): number[] | null {
    const parts = rawText.split(`,`).map(v => v.trim());
    if (parts.length !== Players_Constants.TalentDraw.RarityCount) {
        return null;
    }

    const values: number[] = [];
    let sum = 0;
    for (const part of parts) {
        if (!/^\d+$/.test(part)) {
            return null;
        }
        const n = Number(part);
        if (!Number.isSafeInteger(n) || (n < 0)) {
            return null;
        }
        values.push(n);
        sum += n;
    }

    return sum > 0 ? values : null;
}
