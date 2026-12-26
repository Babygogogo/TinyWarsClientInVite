import {
    AppSessions_AuthController,
    Lang_Utils,
    FloatText,
    Lang_TextType,
    Ui_Components_UiPanel,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiPromptedInput,
} from "../../internalLegacy.ts";

export type OpenData = void;
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!                  : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!                    : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!               : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _labelOldPasswordTitle!    : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _inputOldPassword!         : Ui_Interfaces_IUiPromptedInput.IUiPromptedInput;
    private readonly _labelNewPasswordTitle0!   : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _inputNewPassword0!        : Ui_Interfaces_IUiPromptedInput.IUiPromptedInput;
    private readonly _labelNewPasswordTitle1!   : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _inputNewPassword1!        : Ui_Interfaces_IUiPromptedInput.IUiPromptedInput;
    private readonly _btnConfirm!               : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnClose!                 : Ui_Interfaces_IUiButton.IUiButton;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged",     callback : this._onNotifyLanguageChanged },
            { type : "MsgUserSetPassword",  callback : this._onMsgUserSetPassword },
        ]);
        this._setUiListenerArray([
            { ui : this._btnClose,   callback : this.closePanel },
            { ui : this._btnConfirm, callback : this._onTouchedBtnConfirm },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._updateOnLanguageChanged();
    }
    protected override async _doApplyOpenData(): Promise<void> {
        // nothing to do
    }

    private _onMsgUserSetPassword(): void {
        FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0148));
        this.closePanel();
    }
    private _onNotifyLanguageChanged(): void {
        this._updateOnLanguageChanged();
    }

    private _onTouchedBtnConfirm(): void {
        const oldPassword  = this._inputOldPassword.trimInputText() ?? ``;
        const newPassword0 = this._inputNewPassword0.trimInputText() ?? ``;
        const newPassword1 = this._inputNewPassword1.trimInputText() ?? ``;
        void AppSessions_AuthController.changePassword(oldPassword, newPassword0, newPassword1);
    }

    private _updateOnLanguageChanged(): void {
        this._labelTitle.setLangText(Lang_TextType.TextType.B0426);
        this._labelOldPasswordTitle.setLangText(Lang_TextType.TextType.B0427);
        this._labelNewPasswordTitle0.setLangText(Lang_TextType.TextType.B0428);
        this._labelNewPasswordTitle1.setLangText(Lang_TextType.TextType.B0429);
        this._btnConfirm.setLangText(Lang_TextType.TextType.B0026);
        this._btnClose.setLangText(Lang_TextType.TextType.B0154);
    }
}
