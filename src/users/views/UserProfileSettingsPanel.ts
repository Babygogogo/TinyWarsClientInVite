import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_Misc,
    Lang_TextType,
    Lang_Utils,
    Ui_Components_UiPanel,
    Users_Constants,
    Users_Model,
    Users_Proxy,
    Users_Utils,
    type Ui_Interfaces_IUiButton,
    type Ui_Interfaces_IUiContainer,
    type Ui_Interfaces_IUiImage,
    type Ui_Interfaces_IUiLabel,
    type Ui_Interfaces_IUiLayout,
    type Ui_Interfaces_IUiScroller,
} from "../../internal.ts";

export type OpenData = void;
export class Panel extends Ui_Components_UiPanel.UiPanel<OpenData> {
    private readonly _imgMask!                  : Ui_Interfaces_IUiImage.IUiImage;
    private readonly _labelTitle!               : Ui_Interfaces_IUiLabel.IUiLabel;
    private readonly _btnClose!                 : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _group!                    : Ui_Interfaces_IUiContainer.IUiContainer;
    private readonly _scroller!                 : Ui_Interfaces_IUiScroller.IUiScroller<Ui_Interfaces_IUiContainer.IUiContainer>;

    private readonly _groupButtons!             : Ui_Interfaces_IUiLayout.IUiLayout;
    private readonly _btnChangeAvatar!          : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnChangeNickname!        : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnChangePassword!        : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnCompleteAccount!       : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnChangeDiscordId!       : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnChangeMedal!           : Ui_Interfaces_IUiButton.IUiButton;
    private readonly _btnChangeEmail!           : Ui_Interfaces_IUiButton.IUiButton;

    public updateOnLoadedSkin(): void {
        this._setNotifyListenerArray([
            { type : "LanguageChanged",                 callback : this._onNotifyLanguageChanged },
            { type : "MsgUserGetPublicInfo",            callback : this._onMsgUserGetPublicInfo },
            { type : "MsgUserSetNickname",              callback : this._onMsgUserSetNickname },
            { type : "MsgUserSetDiscordInfo",           callback : this._onMsgUserSetDiscordId },
            { type : "MsgUserSetShowMedalIdArray",      callback : this._onMsgUserSetShowMedalIdArray },
            { type : "MsgUserCompleteAccount",          callback : this._onMsgUserCompleteAccount },
        ]);
        this._setUiListenerArray([
            { ui : this._btnClose,               callback : this.closePanel },
            { ui : this._btnChangeAvatar,        callback : this._onTouchedBtnChangeAvatar },
            { ui : this._btnChangeNickname,      callback : this._onTouchedBtnChangeNickname },
            { ui : this._btnChangePassword,      callback : this._onTouchedBtnChangePassword },
            { ui : this._btnCompleteAccount,     callback : this._onTouchedBtnCompleteAccount },
            { ui : this._btnChangeDiscordId,     callback : this._onTouchedBtnChangeDiscordId },
            { ui : this._btnChangeMedal,         callback : this._onTouchedBtnChangeMedal },
            { ui : this._btnChangeEmail,         callback : this._onTouchedBtnChangeEmail },
        ]);
        this._setIsTouchMaskEnabled();
        this._setIsCloseOnTouchedMask();
        this._enableKeyEscapeToClosePanel();
        this._enableDefaultOpenAndCloseAnimation(this._imgMask, this._group, 2);

        this._scroller.scrollTop();
        this._updateView();
    }

    private _onNotifyLanguageChanged(): void {
        this._updateComponentsForLanguage();
    }
    private _onMsgUserGetPublicInfo(): void {
        this._updateView();
    }
    private _onMsgUserSetNickname(): void {
        FloatText.showLang(Lang_TextType.TextType.OperationSucceeded);

        const selfUserId = Helpers_Misc.getExisted(Users_Model.getSelfUserId());
        Users_Proxy.reqUserGetPublicInfo(selfUserId);
    }
    private _onMsgUserSetDiscordId(): void {
        const selfUserId = Helpers_Misc.getExisted(Users_Model.getSelfUserId());
        Users_Proxy.reqUserGetPublicInfo(selfUserId);
    }
    private _onMsgUserSetShowMedalIdArray(): void {
        FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.OperationSucceeded));
    }
    private _onMsgUserCompleteAccount(): void {
        this._updateView();

        const selfUserId = Helpers_Misc.getExisted(Users_Model.getSelfUserId());
        Users_Proxy.reqUserGetPublicInfo(selfUserId);
    }

    private _onTouchedBtnChangeAvatar(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserSetAvatarPanel, void 0);
    }
    private _onTouchedBtnChangeNickname(): void {
        const currentNickname = Users_Model.getSelfNickname() ?? ``;
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputPanel, {
            title        : Lang_Utils.getText(Lang_TextType.TextType.B0149),
            tips         : Lang_Utils.getText(Lang_TextType.TextType.A0066),
            minLength    : Users_Constants.Common.NicknameMinLength,
            maxChars     : Users_Constants.Common.NicknameMaxLength,
            charRestrict : null,
            currentValue : currentNickname,
            callback     : panel => {
                const nickname = panel.getInputText();
                if (nickname === currentNickname) {
                    return;
                }

                if (!Users_Utils.checkIsNicknameValid(nickname)) {
                    FloatText.showLang(Lang_TextType.TextType.A0002);
                } else {
                    Users_Proxy.reqSetNickname(nickname);
                }
            },
        });
    }
    private _onTouchedBtnChangePassword(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserSetPasswordPanel, void 0);
    }
    private _onTouchedBtnCompleteAccount(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserCompleteAccountPanel, void 0);
    }
    private _onTouchedBtnChangeDiscordId(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserSetDiscordInfoPanel, void 0);
    }
    private _onTouchedBtnChangeMedal(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserMedalPanel, void 0);
    }
    private _onTouchedBtnChangeEmail(): void {
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserSetEmailPanel, void 0);
    }

    private async _updateView(): Promise<void> {
        this._updateComponentsForLanguage();
        this._updateGroupButtons();
    }

    private _updateGroupButtons(): void {
        const group = this._groupButtons;
        group.removeAllItems(false);
        group.addItem(this._btnChangeAvatar, false);
        group.addItem(this._btnChangeMedal, false);
        group.addItem(this._btnChangeNickname, false);
        if (Users_Model.getIsSelfSilentAccount()) {
            this._btnCompleteAccount.setRedVisible(true);
            group.addItem(this._btnCompleteAccount, false);
        } else {
            group.addItem(this._btnChangePassword, false);
        }
        group.addItem(this._btnChangeEmail, false);
        group.addItem(this._btnChangeDiscordId, false);
        group.arrangeItems();
    }

    private _updateComponentsForLanguage(): void {
        this._labelTitle.setLangText(Lang_TextType.TextType.B0560);
        this._btnChangeAvatar.setLangText(Lang_TextType.TextType.B0707);
        this._btnChangeNickname.setLangText(Lang_TextType.TextType.B0175);
        this._btnChangePassword.setLangText(Lang_TextType.TextType.B0171);
        this._btnCompleteAccount.setLangText(Lang_TextType.TextType.B1486);
        this._btnChangeDiscordId.setLangText(Lang_TextType.TextType.B0150);
        this._btnChangeMedal.setLangText(Lang_TextType.TextType.B1018);
        this._btnChangeEmail.setLangText(Lang_TextType.TextType.B1332);
    }
}
