import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_Misc,
    Lang_TextType,
    Lang_Utils,
    LocalData_Storage,
    Sounds_Constants,
    Ui_Components_UiPanel,
    Users_Model,
    Users_Proxy,
    Users_Utils,
    Utils_ClientErrorCode,
    type Egret_Egret,
    type Notifications_Mapping,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiPromptedInput,
} from "../../internal.ts";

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
            { type : "MsgUserRegister", callback : this._onMsgUserRegister },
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

    private _onMsgUserRegister(e: Egret_Egret.Event<Notifications_Mapping.Mapping["MsgUserRegister"]>): void {
        const data = (Helpers_Misc.getExisted(e.data)).msg;
        FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0004));

        const account   = Helpers_Misc.getExisted(data.getAccount(), Utils_ClientErrorCode.ClientErrorCode.UserRegisterPanel_OnMsgUserRegister_00);
        const password  = this._inputPassword0.trimInputText() ?? ``;
        LocalData_Storage.setAccount(account);
        LocalData_Storage.setPassword(password);
        Users_Model.setSelfAccount(account);
        Users_Model.setSelfPassword(password);
        Users_Proxy.reqLogin(account, password, false);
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
            Users_Proxy.reqUserRegister(account, password0, nickname);
        }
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
