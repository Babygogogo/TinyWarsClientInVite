import { useState, type FormEvent, type ReactNode } from "react";
import { HelpCircle, KeyRound, Tag, User, UserPlus } from "lucide-react";
import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_Misc,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    LocalData_Storage,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Model,
    Users_Proxy,
    Users_Utils,
    Utils_ClientErrorCode,
    type GamePanels_Types,
    type Users_Views_UserRegisterPanel,
} from "../../../internal.ts";
import { TwButton, TwInput, TwModalFrame } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

export function ReactUserRegisterPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Users_Views_UserRegisterPanel.OpenData>;
}): ReactNode {
    useGameLanguage();

    const [account, setAccount]     = useState("");
    const [password0, setPassword0] = useState("");
    const [password1, setPassword1] = useState("");
    const [nickname, setNickname]   = useState("");

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(true, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    useNotify("MsgUserRegister", e => {
        const accountRegistered = Helpers_Misc.getExisted(
            e.data?.msg.getAccount(),
            Utils_ClientErrorCode.ClientErrorCode.UserRegisterPanel_OnMsgUserRegister_00,
        );
        const trimmedPwd = password0.trim();
        FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0004));
        LocalData_Storage.setAccount(accountRegistered);
        LocalData_Storage.setPassword(trimmedPwd);
        Users_Model.setSelfAccount(accountRegistered);
        Users_Model.setSelfPassword(trimmedPwd);
        Users_Proxy.reqLogin(accountRegistered, trimmedPwd, false);
    });

    const handleSubmit = (e: FormEvent): void => {
        e.preventDefault();
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);

        const trimmedAccount    = account.trim();
        const trimmedPwd0       = password0.trim();
        const trimmedPwd1       = password1.trim();
        const trimmedNickname   = nickname.trim();

        if (!Users_Utils.checkIsAccountValid(trimmedAccount)) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0001));
        } else if (trimmedAccount.toLocaleLowerCase().indexOf("guest_") === 0) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0367));
        } else if (!Users_Utils.checkIsPasswordValid(trimmedPwd0)) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0003));
        } else if (trimmedPwd0 !== trimmedPwd1) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0147));
        } else if (!Users_Utils.checkIsNicknameValid(trimmedNickname)) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0002));
        } else if (trimmedNickname.toLocaleLowerCase().indexOf("guest_") === 0) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0368));
        } else {
            Users_Proxy.reqUserRegister(trimmedAccount, trimmedPwd0, trimmedNickname);
        }
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0174)}
            icon={<UserPlus className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <div className="flex w-full items-center justify-between gap-2">
                    <TwButton
                        variant="ghost"
                        size="sm"
                        icon={<HelpCircle className="h-4 w-4" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.R0005),
                            });
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0143)}
                    </TwButton>
                    <div className="flex items-center gap-2">
                        <TwButton variant="secondary" onClick={handleClose}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                        </TwButton>
                        <TwButton variant="primary" onClick={handleSubmit}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0174)}
                        </TwButton>
                    </div>
                </div>
            )}
        >
            <form onSubmit={handleSubmit} className="space-y-3.5">
                <TwInput
                    label={Lang_Utils.getText(Lang_TextType.TextType.B0170)}
                    icon={<User className="h-4 w-4" />}
                    value={account}
                    onChange={e => setAccount(e.target.value)}
                    autoComplete="username"
                />
                <TwInput
                    label={Lang_Utils.getText(Lang_TextType.TextType.B0171)}
                    icon={<KeyRound className="h-4 w-4" />}
                    isPassword
                    value={password0}
                    onChange={e => setPassword0(e.target.value)}
                    autoComplete="new-password"
                />
                <TwInput
                    label={Lang_Utils.getText(Lang_TextType.TextType.B0429)}
                    icon={<KeyRound className="h-4 w-4" />}
                    isPassword
                    value={password1}
                    onChange={e => setPassword1(e.target.value)}
                    autoComplete="new-password"
                />
                <TwInput
                    label={Lang_Utils.getText(Lang_TextType.TextType.B0175)}
                    icon={<Tag className="h-4 w-4" />}
                    value={nickname}
                    onChange={e => setNickname(e.target.value)}
                />
                <button type="submit" className="hidden" aria-hidden="true" />
            </form>
        </TwModalFrame>
    );
}
