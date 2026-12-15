import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { HelpCircle, KeyRound, ShieldCheck, Tag, User } from "lucide-react";
import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    LocalData_Storage,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Model,
    Users_Proxy,
    Users_Utils,
    type GamePanels_Types,
    type Users_Views_UserCompleteAccountPanel,
} from "../../../internal.ts";
import { TwButton, TwInput, TwModalFrame } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

export function ReactUserCompleteAccountPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Users_Views_UserCompleteAccountPanel.OpenData>;
}): ReactNode {
    useGameLanguage();

    const [account, setAccount]     = useState("");
    const [password0, setPassword0] = useState("");
    const [password1, setPassword1] = useState("");
    const [nickname, setNickname]   = useState(() => Users_Model.getSelfNickname() ?? "");

    useEffect(() => {
        setAccount("");
        setPassword0("");
        setPassword1("");
        setNickname(Users_Model.getSelfNickname() ?? "");
    }, []);

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(true, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    useNotify("MsgUserCompleteAccount", () => {
        const trimmedPwd = password0.trim();
        if (trimmedPwd.length) {
            LocalData_Storage.setPassword(trimmedPwd);
            Users_Model.setSelfPassword(trimmedPwd);
        }
        FloatText.showLang(Lang_TextType.TextType.A1000);
        GamePanels_Manager.closePanel(config);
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
            Users_Proxy.reqUserCompleteAccount(trimmedAccount, trimmedPwd0, trimmedNickname);
        }
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B1486)}
            icon={<ShieldCheck className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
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
                                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A1001),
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
                            {Lang_Utils.getText(Lang_TextType.TextType.B0026)}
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
