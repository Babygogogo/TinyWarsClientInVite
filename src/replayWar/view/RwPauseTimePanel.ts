import {
    AppSessions_LocalSettingsController,
    GamePanels_Dict,
    GamePanels_Manager,
    Lang_TextType,
    Lang_Utils,
    LocalData_Storage,
    Ui_Components_UiPanel,
    type ReplayWar_Model_RwWarBase,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
} from "../../internalLegacy.ts";

export interface OpenData {
    war     : ReplayWar_Model_RwWarBase.RwWarBase;
}
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!                      : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!                        : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!                   : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnClose!                     : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _labelPauseTimeTitle!          : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelPauseTime!               : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnPauseTime!                 : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _labelTurnStartTitle!          : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelTurnStart!               : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnTurnStart!                 : Ui_Interfaces_IUiButton.IUiButton;

    public updateOnLoadedSkin(): void {
        this._setUiListenerArray([
            { ui : this._btnClose,                   callback : this.closePanel },

            { ui : this._btnPauseTime,               callback : this._onTouchedBtnPauseTime },
            { ui : this._btnTurnStart,               callback : this._onTouchedBtnTurnStart },
        ]);
        this._setNotifyListenerArray([
            { type : "LanguageChanged",    callback : this._onNotifyLanguageChanged },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);
    }
    protected override async _doApplyOpenData(): Promise<void> {
        this._updateComponentsForLanguage();
        this._updateComponentsForFilter();
    }

    private _onTouchedBtnPauseTime(): void {
        const minValue  = 0;
        const maxValue  = 5000;
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputIntegerPanel, {
            getTitle     : () => Lang_Utils.getText(Lang_TextType.TextType.B0846),
            minValue     : minValue,
            maxValue     : maxValue,
            currentValue : LocalData_Storage.getReplayPauseTime(),
            getHelpText  : () => Lang_Utils.getText(Lang_TextType.TextType.A0290),
            callback     : value => {
                AppSessions_LocalSettingsController.setReplayPauseTime(value);
                this._updateLabelPauseTime();
            },
        });
    }

    private _onTouchedBtnTurnStart(): void {
        const war = this.getOpenData()?.war;
        if (war == null) {
            return;
        }

        AppSessions_LocalSettingsController.setIsShowReplayTurnStartPopup(!LocalData_Storage.getIsShowReplayTurnStartPopup());
        this._updateLabelTurnStart();
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }

    private _updateComponentsForLanguage(): void {
        this._labelTitle.setLangText(Lang_TextType.TextType.B0846);
        this._labelPauseTimeTitle.setLangText(Lang_TextType.TextType.B0846);
        this._labelTurnStartTitle.setLangText(Lang_TextType.TextType.B1337);
    }
    private _updateComponentsForFilter(): void {
        this._updateLabelPauseTime();
        this._updateLabelTurnStart();
    }

    private _updateLabelPauseTime(): void {
        this._labelPauseTime.setText(`${LocalData_Storage.getReplayPauseTime()}ms`);
    }

    private _updateLabelTurnStart(): void {
        this._labelTurnStart.setLangText(LocalData_Storage.getIsShowReplayTurnStartPopup() ? Lang_TextType.TextType.Yes : Lang_TextType.TextType.No);
    }
}
