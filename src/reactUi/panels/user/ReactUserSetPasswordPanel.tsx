import { useState, type FormEvent, type ReactNode } from "react";
import { KeyRound } from "lucide-react";
import {
    FloatText,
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
    type Users_Views_UserSetPasswordPanel,
} from "../../../internal.ts";
import { TwButton, TwInput, TwModalFrame } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

export function ReactUserSetPasswordPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Users_Views_UserSetPasswordPanel.OpenData>;
}): ReactNode {
    useGameLanguage();

    const [oldPassword, setOldPassword]   = useState("");
    const [newPassword0, setNewPassword0] = useState("");
    const [newPassword1, setNewPassword1] = useState("");

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(true, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    useNotify("MsgUserSetPassword", () => {
        FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0148));
        const trimmed = newPassword0.trim();
        LocalData_Storage.setPassword(trimmed);
        Users_Model.setSelfPassword(trimmed);
        GamePanels_Manager.closePanel(config);
    });

    const handleSubmit = (e: FormEvent): void => {
        e.preventDefault();
        const trimmedNew0 = newPassword0.trim();
        const trimmedNew1 = newPassword1.trim();
        const trimmedOld  = oldPassword.trim();
        if (!Users_Utils.checkIsPasswordValid(trimmedNew0)) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0003));
        } else if (trimmedNew0 !== trimmedNew1) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0147));
        } else {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
            Users_Proxy.reqUserSetPassword(trimmedOld, trimmedNew0);
        }
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0426)}
            icon={<KeyRound className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <>
                    <TwButton variant="secondary" onClick={handleClose}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                    </TwButton>
                    <TwButton variant="primary" onClick={handleSubmit}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0026)}
                    </TwButton>
                </>
            )}
        >
            <form onSubmit={handleSubmit} className="space-y-3.5">
                <TwInput
                    label={Lang_Utils.getText(Lang_TextType.TextType.B0427)}
                    icon={<KeyRound className="h-4 w-4" />}
                    isPassword
                    value={oldPassword}
                    onChange={e => setOldPassword(e.target.value)}
                    autoComplete="current-password"
                />
                <TwInput
                    label={Lang_Utils.getText(Lang_TextType.TextType.B0428)}
                    icon={<KeyRound className="h-4 w-4" />}
                    isPassword
                    value={newPassword0}
                    onChange={e => setNewPassword0(e.target.value)}
                    autoComplete="new-password"
                />
                <TwInput
                    label={Lang_Utils.getText(Lang_TextType.TextType.B0429)}
                    icon={<KeyRound className="h-4 w-4" />}
                    isPassword
                    value={newPassword1}
                    onChange={e => setNewPassword1(e.target.value)}
                    autoComplete="new-password"
                />
                <button type="submit" className="hidden" aria-hidden="true" />
            </form>
        </TwModalFrame>
    );
}
