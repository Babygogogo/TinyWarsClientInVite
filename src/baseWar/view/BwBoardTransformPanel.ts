import {
    FloatText,
    Lang_TextType,
    Lang_Utils,
    Stages_BoardRuntime,
    Ui_Components_UiPanel,
    type BaseWar_Model_War,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
} from "../../internalLegacy.ts";

export interface OpenData {
    war : BaseWar_Model_War.War;
}
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!          : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!            : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!       : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnClose!         : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _btnRotate1!       : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnRotate2!       : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnFlipH!         : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnFlipV!         : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnReset!         : Ui_Interfaces_IUiButton.IUiButton;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnClose,                  callback : this.closePanel },

            { ui : this._btnReset,                  callback : this._onTouchedBtnReset },
            { ui : this._btnRotate1,                callback : this._onTouchedBtnRotate1 },
            { ui : this._btnRotate2,                callback : this._onTouchedBtnRotate2 },
            { ui : this._btnFlipH,                  callback : this._onTouchedBtnFlipH },
            { ui : this._btnFlipV,                  callback : this._onTouchedBtnFipV },
        ]);
        this._setNotifyListenerArray([
            { type : "LanguageChanged",             callback : this._onNotifyLanguageChanged },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._updateComponentsForLanguage();
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }

    private _onTouchedBtnReset(): void {
        const war = this.getOpenData()?.war;
        if ((war == null) || (war.getIsExecutingAction()) || (war.getActionPlanner()?.checkIsStateRequesting())) {
            FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }

        const warView = war.getView();
        if (warView != null) {
            Stages_BoardRuntime.asConcreteWarView(warView).resetBoardViewTransform();
        }
    }
    private _onTouchedBtnRotate1(): void {
        const war = this.getOpenData()?.war;
        if ((war == null) || (war.getIsExecutingAction()) || (war.getActionPlanner()?.checkIsStateRequesting())) {
            FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }

        const warView = war.getView();
        if (warView != null) {
            Stages_BoardRuntime.asConcreteWarView(warView).rotateBoardClockwise90();
        }
    }
    private _onTouchedBtnRotate2(): void {
        const war = this.getOpenData()?.war;
        if ((war == null) || (war.getIsExecutingAction()) || (war.getActionPlanner()?.checkIsStateRequesting())) {
            FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }

        const warView = war.getView();
        if (warView != null) {
            Stages_BoardRuntime.asConcreteWarView(warView).rotateBoardCounterClockwise90();
        }
    }
    private _onTouchedBtnFlipH(): void {
        const war = this.getOpenData()?.war;
        if ((war == null) || (war.getIsExecutingAction()) || (war.getActionPlanner()?.checkIsStateRequesting())) {
            FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }

        const warView = war.getView();
        if (warView != null) {
            Stages_BoardRuntime.asConcreteWarView(warView).flipBoardHorizontal();
        }
    }
    private _onTouchedBtnFipV(): void {
        const war = this.getOpenData()?.war;
        if ((war == null) || (war.getIsExecutingAction()) || (war.getActionPlanner()?.checkIsStateRequesting())) {
            FloatText.showLang(Lang_TextType.TextType.YouCanNotDoThisRightNow);
            return;
        }

        const warView = war.getView();
        if (warView != null) {
            Stages_BoardRuntime.asConcreteWarView(warView).flipBoardVertical();
        }
    }

    ////////////////////////////////////////////////////////////////////////////////
    // View functions.
    ////////////////////////////////////////////////////////////////////////////////
    private _updateComponentsForLanguage(): void {
        this._labelTitle.setLangText(Lang_TextType.TextType.B1482);
        this._btnReset.setLangText(Lang_TextType.TextType.B0567);
        this._btnRotate1.setText(`${Lang_Utils.getText(Lang_TextType.TextType.B1485)} 90°`);
        this._btnRotate2.setText(`${Lang_Utils.getText(Lang_TextType.TextType.B1485)} -90°`);
        this._btnFlipH.setLangText(Lang_TextType.TextType.B1483);
        this._btnFlipV.setLangText(Lang_TextType.TextType.B1484);
    }
}
