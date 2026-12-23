import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Lang_TextType,
    Lang_Utils,
    LocalData_Storage,
    Sounds_Constants,
    Ui_Components_UiPanel,
    Users_Model,
    Users_Proxy,
    Users_Utils,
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
    private readonly _btnConfirm!       : Ui_Interfaces_IUiButton.IUiButton;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged",         callback : this._onNotifyLanguageChanged },
            { type : "MsgUserCompleteAccount",  callback : this._onMsgUserCompleteAccount },
        ]);
        this._setUiListenerArray([
            { ui : this._btnClose,      callback : this.closePanel },
            { ui : this._btnHelp,       callback : this._onTouchedBtnHelp },
            { ui : this._btnConfirm,    callback : this._onTouchedBtnConfirm },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._btnConfirm.setShortSfxCode(Sounds_Constants.ShortSfxCode.ButtonConfirm01);

        this._updateComponentsForLanguage();
    }
    protected override async _doApplyOpenData(): Promise<void> {
        this._inputAccount.setInputText(``);
        this._inputPassword0.setInputText(``);
        this._inputPassword1.setInputText(``);
        this._inputNickname.setInputText(Users_Model.getSelfNickname() ?? ``);
    }

    private _onMsgUserCompleteAccount(): void {
        const password = this._inputPassword0.trimInputText() ?? ``;
        if (password.length > 0) {
            LocalData_Storage.setPassword(password);
            Users_Model.setSelfPassword(password);
        }

        FloatText.showLang(Lang_TextType.TextType.A1000);
        this.closePanel();
    }
    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }

    private _onTouchedBtnHelp(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
            getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1001),
        });
    }

    private _onTouchedBtnConfirm(): void {
        const account   = this._inputAccount.trimInputText() ?? ``;
        const password0 = this._inputPassword0.trimInputText() ?? ``;
        const password1 = this._inputPassword1.trimInputText() ?? ``;
        const nickname  = this._inputNickname.trimInputText() ?? ``;
        if (!Users_Utils.checkIsAccountValid(account)) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0001));
        } else if (account.toLocaleLowerCase().indexOf("guest_") === 0) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0367));
        } else if (!Users_Utils.checkIsPasswordValid(password0)) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0003));
        } else if (password0 !== password1) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0147));
        } else if (!Users_Utils.checkIsNicknameValid(nickname)) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0002));
        } else if (nickname.toLocaleLowerCase().indexOf("guest_") === 0) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0368));
        } else {
            Users_Proxy.reqUserCompleteAccount(account, password0, nickname);
        }
    }

    private _updateComponentsForLanguage(): void {
        this._btnConfirm.setLangText(Lang_TextType.TextType.B0026);
        this._btnClose.setLangText(Lang_TextType.TextType.B0154);
        this._labelTitle.setLangText(Lang_TextType.TextType.B1486);
        this._labelAccount.setLangText(Lang_TextType.TextType.B0170);
        this._labelPassword0.setLangText(Lang_TextType.TextType.B0171);
        this._labelPassword1.setLangText(Lang_TextType.TextType.B0429);
        this._labelNickname.setLangText(Lang_TextType.TextType.B0175);
    }
}
