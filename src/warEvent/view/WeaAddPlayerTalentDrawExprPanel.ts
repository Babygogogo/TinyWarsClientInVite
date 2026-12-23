import {
    ExpressionParsers_Enums,
    GamePanels_Dict,
    GamePanels_Manager,
    Graphics_Constants,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Notifications_Dispatcher,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Ui_Components_UiPanel,
    WarEvents_Actions_Constants_AddPlayerTalentDrawExpr,
    WarEvents_Actions_Utils_Common,
    type AuxiliaryTypes_AuxiliaryTypes,
    type MapEditor_Models_MeWar,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiLayout,
    type Ui_Interfaces_IUiScroller,
} from "../../internalLegacy.ts";
import type { WarEventAction } from "../../proto/schema/CommonProto/WarEvent/WarEventAction.ts";
import type { WarEventFullData } from "../../proto/schema/CommonProto/WarEvent/WarEventFullData.ts";
import type { WeaAddPlayerTalentDrawExpr } from "../../proto/schema/CommonProto/WarEvent/WeaAddPlayerTalentDrawExpr.ts";

export interface OpenData {
    war         : MapEditor_Models_MeWar.MeWar;
    fullData    : WarEventFullData;
    action      : WarEventAction;
}

export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!                                  : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!                                    : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!                               : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnType!                                  : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnClose!                                 : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnIdentifier!                            : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _groupDesc!                                : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _labelDesc!                                : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelError!                               : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _scrExpression!                            : Ui_Interfaces_IUiScroller.IUiScroller<Ui_Interfaces_IUiLayout.IUiLayout>;
    private readonly _groupExpression!                          : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _groupCon!                                 : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _groupAct!                                 : Ui_Interfaces_IUiLayout.IUiLayout;

    private readonly _groupConPlayerFilter!                     : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _groupModifyConPlayerFilter!               : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnConPlayerFilter!                       : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelConPlayerFilter!                     : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupActChoiceCount!                      : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _groupModifyActChoiceCount!                : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnActChoiceCount!                        : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelActChoiceCount!                      : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupActDrawCount!                        : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _groupModifyActDrawCount!                  : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnActDrawCount!                          : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelActDrawCount!                        : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupActRarityWeightMultipliers!          : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _groupModifyActRarityWeightMultipliers!    : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnActRarityWeightMultipliers!            : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelActRarityWeightMultipliers!          : Ui_Interfaces_IUiLabel.IUiLabel;

    private readonly _groupActUnusedDrawScore!                  : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _groupModifyActUnusedDrawScore!            : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _btnActUnusedDrawScore!                    : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _labelActUnusedDrawScore!                  : Ui_Interfaces_IUiLabel.IUiLabel;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged",                 callback : this._onNotifyLanguageChanged },
            { type : "WarEventFullDataChanged",         callback : this._onNotifyWarEventFullDataChanged },
        ]);
        this._setUiListenerArray([
            { ui : this._btnClose,                               callback : this.closePanel },
            { ui : this._btnType,                                callback : this._onTouchedBtnType },
            { ui : this._btnIdentifier,                          callback : this._onTouchedBtnIdentifier },

            { ui : this._groupModifyConPlayerFilter,             callback : this._onTouchedGroupModifyConPlayerFilter },
            { ui : this._btnConPlayerFilter,                     callback : this._onTouchedBtnConPlayerFilter },

            { ui : this._groupModifyActChoiceCount,              callback : this._onTouchedGroupModifyActChoiceCount },
            { ui : this._btnActChoiceCount,                      callback : this._onTouchedBtnActChoiceCount },

            { ui : this._groupModifyActDrawCount,                callback : this._onTouchedGroupModifyActDrawCount },
            { ui : this._btnActDrawCount,                        callback : this._onTouchedBtnActDrawCount },

            { ui : this._groupModifyActRarityWeightMultipliers,  callback : this._onTouchedGroupModifyActRarityWeightMultipliers },
            { ui : this._btnActRarityWeightMultipliers,          callback : this._onTouchedBtnActRarityWeightMultipliers },

            { ui : this._groupModifyActUnusedDrawScore,          callback : this._onTouchedGroupModifyActUnusedDrawScore },
            { ui : this._btnActUnusedDrawScore,                  callback : this._onTouchedBtnActUnusedDrawScore },
        ]);
        this._setIsTouchMaskEnabled(true);
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);
    }

    protected override async _doApplyOpenData(): Promise<void> {
        this._updateView();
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
            fullData : openData.fullData,
            action   : openData.action,
            war      : openData.war,
        });
    }

    private _onTouchedBtnIdentifier(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonApiPanel, {
            contextType : ExpressionParsers_Enums.ContextType.Player,
        });
    }

    private _onTouchedBtnConPlayerFilter(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ConPlayerFilter.getHelpText(),
        });
    }
    private _onTouchedGroupModifyConPlayerFilter(): void {
        this._openExpressionInput(
            this.getAction()?.getConPlayerFilter(),
            WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ConPlayerFilter,
            (action, text) => {
                if (action.getConPlayerFilter() != text) {
                    action.setConPlayerFilter(text);
                    return true;
                }
                return false;
            },
        );
    }

    private _onTouchedBtnActChoiceCount(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActChoiceCount.getHelpText(),
        });
    }
    private _onTouchedGroupModifyActChoiceCount(): void {
        this._openExpressionInput(
            this.getAction()?.getActChoiceCount(),
            WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActChoiceCount,
            (action, text) => {
                if (action.getActChoiceCount() != text) {
                    action.setActChoiceCount(text);
                    return true;
                }
                return false;
            },
        );
    }

    private _onTouchedBtnActDrawCount(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActDrawCount.getHelpText(),
        });
    }
    private _onTouchedGroupModifyActDrawCount(): void {
        this._openExpressionInput(
            this.getAction()?.getActDrawCount(),
            WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActDrawCount,
            (action, text) => {
                if (action.getActDrawCount() != text) {
                    action.setActDrawCount(text);
                    return true;
                }
                return false;
            },
        );
    }

    private _onTouchedBtnActRarityWeightMultipliers(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActRarityWeightMultipliers.getHelpText(),
        });
    }
    private _onTouchedGroupModifyActRarityWeightMultipliers(): void {
        this._openExpressionInput(
            this.getAction()?.getActRarityWeightMultipliers(),
            WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActRarityWeightMultipliers,
            (action, text) => {
                if (action.getActRarityWeightMultipliers() != text) {
                    action.setActRarityWeightMultipliers(text);
                    return true;
                }
                return false;
            },
        );
    }

    private _onTouchedBtnActUnusedDrawScore(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActUnusedDrawScore.getHelpText(),
        });
    }
    private _onTouchedGroupModifyActUnusedDrawScore(): void {
        this._openExpressionInput(
            this.getAction()?.getActUnusedDrawScore(),
            WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActUnusedDrawScore,
            (action, text) => {
                if (action.getActUnusedDrawScore() != text) {
                    action.setActUnusedDrawScore(text);
                    return true;
                }
                return false;
            },
        );
    }

    private _openExpressionInput(
        currentValue   : AuxiliaryTypes_AuxiliaryTypes.Undefinable<string>,
        expressionInfo : typeof WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict[keyof typeof WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict],
        setter         : (action: WeaAddPlayerTalentDrawExpr, text: string | null) => boolean,
    ): void {
        const openData = this.getOpenData();
        if (openData == null) {
            return;
        }

        const action = this.getAction();
        if (action == null) {
            return;
        }

        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputExpressionPanel, {
            currentValue   : currentValue,
            expressionInfo : expressionInfo,
            fullData       : openData.fullData,
            isReviewingMap : openData.war.getIsReviewingMap(),
            callback       : text => {
                if (setter(action, text)) {
                    Notifications_Dispatcher.dispatch("WarEventFullDataChanged");
                }
            },
        });
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
    }

    private _updateView(): void {
        this._updateComponentsForLanguage();
        this._updateLabelDescAndLabelError();
        this._updateInputs();
    }

    private _updateComponentsForLanguage(): void {
        this._labelTitle.setText(`${Lang_Utils.getText(Lang_TextType.TextType.B0533)} A${this.getOpenData()?.action.getWeaCommonData()?.getActionId()}`);
        this._btnType.setLangText(Lang_TextType.TextType.B0516);
        this._btnIdentifier.setLangText(Lang_TextType.TextType.B0131);
        this._btnConPlayerFilter.setText(WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ConPlayerFilter.getTitleText());
        this._btnActChoiceCount.setText(WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActChoiceCount.getTitleText());
        this._btnActDrawCount.setText(WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActDrawCount.getTitleText());
        this._btnActRarityWeightMultipliers.setText(WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActRarityWeightMultipliers.getTitleText());
        this._btnActUnusedDrawScore.setText(WarEvents_Actions_Constants_AddPlayerTalentDrawExpr.ExpressionInfoDict.ActUnusedDrawScore.getTitleText());

        this._updateLabelDescAndLabelError();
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
        labelError.setTextColor(errorTip ? Graphics_Constants.ColorValue.Yellow : Graphics_Constants.ColorValue.Green);
        this._labelDesc.setText(WarEvents_Actions_Utils_Common.getBriefDescForAction(action, war.getGcData()) || Lang_Constants.UndefinedError);
        this._groupDesc.arrangeItems();
    }

    private _updateInputs(): void {
        const action = this.getAction();
        if (action == null) {
            return;
        }

        const rows: {
            group : Ui_Interfaces_IUiContainer.IUiContainer;
            label : Ui_Interfaces_IUiLabel.IUiLabel;
            text  : string;
        }[] = [
            { group : this._groupConPlayerFilter,            label : this._labelConPlayerFilter,            text : action.getConPlayerFilter() ?? `` },
            { group : this._groupActChoiceCount,             label : this._labelActChoiceCount,             text : action.getActChoiceCount() ?? `` },
            { group : this._groupActDrawCount,               label : this._labelActDrawCount,               text : action.getActDrawCount() ?? `` },
            { group : this._groupActRarityWeightMultipliers, label : this._labelActRarityWeightMultipliers, text : action.getActRarityWeightMultipliers() ?? `` },
            { group : this._groupActUnusedDrawScore,         label : this._labelActUnusedDrawScore,         text : action.getActUnusedDrawScore() ?? `` },
        ];
        for (const { group, label, text } of rows) {
            label.setText(text);
            group.setUnscaledManualHeight(Math.max(30, label.getScaledHeight()));
        }

        const groupExpression = this._groupExpression;
        const scrExpression   = this._scrExpression;
        this._groupCon.arrangeItems();
        this._groupAct.arrangeItems();
        groupExpression.arrangeItems();
        scrExpression.updateOnItemsChanged();
        scrExpression.setUnscaledManualHeight(Math.min(380, groupExpression.getScaledHeight()));
    }

    private getAction(): AuxiliaryTypes_AuxiliaryTypes.Undefinable<WeaAddPlayerTalentDrawExpr> {
        return this.getOpenData()?.action.getWeaAddPlayerTalentDrawExpr();
    }
}
