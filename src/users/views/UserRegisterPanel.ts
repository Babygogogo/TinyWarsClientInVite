import {
    AppSessions_AuthController,
    GamePanels_Dict,
    GamePanels_Manager,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Ui_Components_UiPanel,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiPromptedInput,
} from "../../internalLegacy.ts";

export type OpenData = void;
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!          : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _group!            : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _labelTitle!       : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnClose!         : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnHelp!          : Ui_Interfaces_IUiButton.IUiButton;

    private readonly _labelAccount!     : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _inputAccount!     : Ui_Interfaces_IUiPromptedInput.IUiPromptedInput;
    private readonly _labelPassword0!   : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _inputPassword0!   : Ui_Interfaces_IUiPromptedInput.IUiPromptedInput;
    private readonly _labelPassword1!   : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _inputPassword1!   : Ui_Interfaces_IUiPromptedInput.IUiPromptedInput;
    private readonly _labelNickname!    : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _inputNickname!    : Ui_Interfaces_IUiPromptedInput.IUiPromptedInput;
    private readonly _btnRegister!      : Ui_Interfaces_IUiButton.IUiButton;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged", callback : this._onNotifyLanguageChanged },
        ]);
        this._setUiListenerArray([
            { ui : this._btnClose,      callback : this.closePanel },
            { ui : this._btnHelp,       callback : this._onTouchedBtnHelp },
            { ui : this._btnRegister,   callback : this._onTouchedBtnRegister },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._btnRegister.setShortSfxCode(Sounds_Constants.ShortSfxCode.ButtonConfirm01);

        this._updateComponentsForLanguage();
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }

    private _onTouchedBtnHelp(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.R0005),
        });
    }

    private _onTouchedBtnRegister(): void {
        const account   = this._inputAccount.trimInputText() ?? ``;
        const password0 = this._inputPassword0.trimInputText() ?? ``;
        const password1 = this._inputPassword1.trimInputText() ?? ``;
        const nickname  = this._inputNickname.trimInputText() ?? ``;
        void AppSessions_AuthController.registerAndLogin(account, password0, password1, nickname);
    }

    private _updateComponentsForLanguage(): void {
        this._btnRegister.setLangText(Lang_TextType.TextType.B0174);
        this._btnClose.setLangText(Lang_TextType.TextType.B0154);
        this._labelTitle.setLangText(Lang_TextType.TextType.B0174);
        this._labelAccount.setLangText(Lang_TextType.TextType.B0170);
        this._labelPassword0.setLangText(Lang_TextType.TextType.B0171);
        this._labelPassword1.setLangText(Lang_TextType.TextType.B0429);
        this._labelNickname.setLangText(Lang_TextType.TextType.B0175);
    }
}
