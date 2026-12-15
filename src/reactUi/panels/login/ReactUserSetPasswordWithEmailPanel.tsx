import { useEffect, useState, type ReactNode } from "react";
import { KeyRound, MailCheck, Send, ShieldAlert, User } from "lucide-react";
import {
    Emails_Constants,
    FloatText,
    GamePanels_Manager,
    Helpers_Misc,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Timer_TimerModel,
    Users_Constants,
    Users_Proxy,
    Users_Utils,
    type GamePanels_Types,
    type Users_Views_UserSetPasswordWithEmailPanel,
} from "../../../internal.ts";
import { TwBadge, TwButton, TwInput, TwModalFrame } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

let _lastRequestTimestamp = 0;

export function ReactUserSetPasswordWithEmailPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Users_Views_UserSetPasswordWithEmailPanel.OpenData>;
    openData : Users_Views_UserSetPasswordWithEmailPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [account, setAccount]                   = useState(() => openData?.account ?? "");
    const [verificationCode, setVerificationCode] = useState("");
    const [password0, setPassword0]               = useState("");
    const [password1, setPassword1]               = useState("");

    useEffect(() => {
        setAccount(openData?.account ?? "");
    }, [openData?.account]);

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(true, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    useNotify("MsgUserRequestPasswordVerificationCode", e => {
        FloatText.showLang(Lang_TextType.TextType.A0863);
        _lastRequestTimestamp = (Helpers_Misc.getExisted(e.data).msg.getEndTimestamp() ?? 0) - Emails_Constants.Common.VerificationCodeExpiration;
    });
    useNotify("MsgUserResetPasswordWithEmail", () => {
        FloatText.showLang(Lang_TextType.TextType.OperationSucceeded);
    });

    const handleRequestCode = (): void => {
        const trimmedAccount = account.trim();
        setAccount(trimmedAccount);
        if (!Users_Utils.checkIsAccountValid(trimmedAccount)) {
            FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, Lang_Utils.getText(Lang_TextType.TextType.B0170)));
            return;
        }

        const cd = Emails_Constants.Common.VerificationCodeRefreshInterval - (Timer_TimerModel.getServerTimestamp() - _lastRequestTimestamp);
        if (cd >= 0) {
            FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0204, cd));
        } else {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
            Users_Proxy.reqUserRequestPasswordVerificationCode(trimmedAccount);
            FloatText.showLang(Lang_TextType.TextType.A0867);
        }
    };

    const handleReset = (): void => {
        const trimmedCode       = verificationCode.trim();
        const trimmedAccount    = account.trim();
        const trimmedPwd0       = password0.trim();
        const trimmedPwd1       = password1.trim();
        setVerificationCode(trimmedCode);
        setAccount(trimmedAccount);
        setPassword0(trimmedPwd0);
        setPassword1(trimmedPwd1);

        if (trimmedCode.length !== Emails_Constants.Common.VerificationCodeLength) {
            FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, Lang_Utils.getText(Lang_TextType.TextType.B1334)));
            return;
        }
        if (!Users_Utils.checkIsAccountValid(trimmedAccount)) {
            FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, Lang_Utils.getText(Lang_TextType.TextType.B0170)));
            return;
        }
        if (trimmedPwd0 !== trimmedPwd1) {
            FloatText.showLang(Lang_TextType.TextType.A0147);
            return;
        }

        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        Users_Proxy.reqUserResetPasswordWithEmail(trimmedCode, trimmedAccount, trimmedPwd0);
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B1336)}
            icon={<ShieldAlert className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            showCloseButton={true}
            closeOnBackdrop={false}
            onClose={handleClose}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                </TwButton>
            )}
        >
            <div className="space-y-5">
                {/* Step 1 */}
                <div className="tw-elevated-surface space-y-3 p-4">
                    <div className="flex items-center gap-2">
                        <TwBadge tone="accent">STEP 1</TwBadge>
                        <span className="text-xs leading-snug" style={{ color : "var(--tw-text-secondary)" }}>
                            {Lang_Utils.getText(Lang_TextType.TextType.A0868)}
                        </span>
                    </div>
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
                        <div className="flex-1">
                            <TwInput
                                label={Lang_Utils.getText(Lang_TextType.TextType.B0170)}
                                icon={<User className="h-4 w-4" />}
                                maxLength={Users_Constants.Common.AccountMaxLength}
                                value={account}
                                onChange={e => setAccount(e.target.value)}
                                onBlur={() => setAccount(v => v.trim())}
                            />
                        </div>
                        <TwButton
                            variant="primary"
                            icon={<Send className="h-3.5 w-3.5" />}
                            onClick={handleRequestCode}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0382)}
                        </TwButton>
                    </div>
                </div>

                {/* Step 2 */}
                <div className="tw-elevated-surface space-y-3 p-4">
                    <div className="flex items-center gap-2">
                        <TwBadge tone="info">STEP 2</TwBadge>
                        <span className="text-xs leading-snug" style={{ color : "var(--tw-text-secondary)" }}>
                            {Lang_Utils.getText(Lang_TextType.TextType.A0869)}
                        </span>
                    </div>
                    <TwInput
                        label={Lang_Utils.getText(Lang_TextType.TextType.B1334)}
                        icon={<MailCheck className="h-4 w-4" />}
                        maxLength={Emails_Constants.Common.VerificationCodeLength}
                        value={verificationCode}
                        onChange={e => setVerificationCode(e.target.value)}
                        onBlur={() => setVerificationCode(v => v.trim())}
                    />
                    <TwInput
                        label={Lang_Utils.getText(Lang_TextType.TextType.B0171)}
                        icon={<KeyRound className="h-4 w-4" />}
                        isPassword
                        maxLength={Users_Constants.Common.RawPasswordMaxLength}
                        value={password0}
                        onChange={e => setPassword0(e.target.value)}
                        onBlur={() => setPassword0(v => v.trim())}
                    />
                    <TwInput
                        label={Lang_Utils.getText(Lang_TextType.TextType.B0429)}
                        icon={<KeyRound className="h-4 w-4" />}
                        isPassword
                        maxLength={Users_Constants.Common.RawPasswordMaxLength}
                        value={password1}
                        onChange={e => setPassword1(e.target.value)}
                        onBlur={() => setPassword1(v => v.trim())}
                    />
                    <div className="flex justify-end pt-1">
                        <TwButton variant="primary" onClick={handleReset}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0567)}
                        </TwButton>
                    </div>
                </div>
            </div>
        </TwModalFrame>
    );
}
