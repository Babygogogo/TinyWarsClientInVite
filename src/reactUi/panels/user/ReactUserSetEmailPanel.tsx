import { useEffect, useState, type ReactNode } from "react";
import { HelpCircle, Mail, MailCheck, Send } from "lucide-react";
import {
    Emails_Constants,
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_Misc,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Timer_TimerModel,
    Users_Model,
    Users_Proxy,
    type GamePanels_Types,
    type Users_Views_UserSetEmailPanel,
} from "../../../internal.ts";
import { TwBadge, TwButton, TwInput, TwModalFrame } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

let _lastRequestTimestamp = 0;

function validateEmail(email: string): RegExpMatchArray | null {
    return email.toLocaleLowerCase().match(
        /[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?/,
    );
}

function getInitialEmail(): string {
    const selfInfo        = Users_Model.getSelfInfo();
    const userComplexInfo = selfInfo?.getUserComplexInfo();
    const verifiedAddress = selfInfo?.getEmailAddress() ?? "";
    if (userComplexInfo) {
        const endTimestamp = userComplexInfo.getEmailVerificationEndTimestamp();
        if ((endTimestamp) && (endTimestamp > Timer_TimerModel.getServerTimestamp())) {
            return userComplexInfo.getUnverifiedEmailAddress() ?? verifiedAddress;
        }
    }
    return verifiedAddress;
}

export function ReactUserSetEmailPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Users_Views_UserSetEmailPanel.OpenData>;
}): ReactNode {
    useGameLanguage();

    const [email, setEmail]   = useState<string>(getInitialEmail);
    const [code, setCode]     = useState("");
    const [, setTick]         = useState(0);

    useEffect(() => {
        setEmail(getInitialEmail());
        setCode("");
    }, []);

    useNotify("MsgUserRequestEmailVerificationCode", e => {
        FloatText.showLang(Lang_TextType.TextType.A0863);
        _lastRequestTimestamp = (Helpers_Misc.getExisted(e.data).msg.getEndTimestamp() ?? 0) - Emails_Constants.Common.VerificationCodeExpiration;
        setTick(v => v + 1);
    });
    useNotify("MsgUserVerifyEmail", () => {
        FloatText.showLang(Lang_TextType.TextType.OperationSucceeded);
        setTick(v => v + 1);
    });

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(true, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    const trimmedEmail = email.trim();
    const selfInfo     = Users_Model.getSelfInfo();
    let stateTone: "success" | "info" | "neutral" = "neutral";
    let stateTextType: Lang_TextType.TextType     = Lang_TextType.TextType.A0865;
    if ((trimmedEmail) && (trimmedEmail === selfInfo?.getEmailAddress())) {
        stateTone     = "success";
        stateTextType = Lang_TextType.TextType.A0864;
    } else if ((trimmedEmail) && (trimmedEmail === selfInfo?.getUserComplexInfo()?.getUnverifiedEmailAddress())) {
        stateTone     = "info";
        stateTextType = Lang_TextType.TextType.A0866;
    }

    const handleRequest = (): void => {
        const address = email.trim();
        setEmail(address);
        if (!validateEmail(address)) {
            FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, Lang_Utils.getText(Lang_TextType.TextType.B1333)));
            return;
        }
        const cd = Emails_Constants.Common.VerificationCodeRefreshInterval - (Timer_TimerModel.getServerTimestamp() - _lastRequestTimestamp);
        if (cd >= 0) {
            FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0204, cd));
        } else {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
            Users_Proxy.reqUserRequestEmailVerificationCode(address);
            FloatText.showLang(Lang_TextType.TextType.A0867);
        }
    };

    const handleVerify = (): void => {
        const trimmedCode = code.trim();
        setCode(trimmedCode);
        if (trimmedCode.length !== Emails_Constants.Common.VerificationCodeLength) {
            FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, Lang_Utils.getText(Lang_TextType.TextType.B1334)));
        } else {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
            Users_Proxy.reqUserVerifyEmail(trimmedCode);
        }
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B1332)}
            icon={<Mail className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            showCloseButton={true}
            closeOnBackdrop={false}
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
                                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0862),
                            });
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0143)}
                    </TwButton>

                    <TwButton variant="secondary" onClick={handleClose}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                    </TwButton>
                </div>
            )}
        >
            <div className="space-y-4">
                {/* Step 1 */}
                <div className="tw-elevated-surface space-y-3 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs leading-snug" style={{ color : "var(--tw-text-secondary)" }}>
                            {Lang_Utils.getText(Lang_TextType.TextType.A0860)}
                        </span>
                        <TwBadge tone={stateTone}>{Lang_Utils.getText(stateTextType)}</TwBadge>
                    </div>
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
                        <div className="flex-1">
                            <TwInput
                                label={Lang_Utils.getText(Lang_TextType.TextType.B1333)}
                                icon={<Mail className="h-4 w-4" />}
                                maxLength={Emails_Constants.Common.MaxAddressLength}
                                value={email}
                                onChange={e => setEmail(e.target.value)}
                                onBlur={() => setEmail(v => v.trim())}
                            />
                        </div>
                        <TwButton
                            variant="primary"
                            icon={<Send className="h-3.5 w-3.5" />}
                            onClick={handleRequest}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0382)}
                        </TwButton>
                    </div>
                </div>

                {/* Step 2 */}
                <div className="tw-elevated-surface space-y-3 p-4">
                    <div className="text-xs leading-snug" style={{ color : "var(--tw-text-secondary)" }}>
                        {Lang_Utils.getText(Lang_TextType.TextType.A0861)}
                    </div>
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
                        <div className="flex-1">
                            <TwInput
                                label={Lang_Utils.getText(Lang_TextType.TextType.B1334)}
                                icon={<MailCheck className="h-4 w-4" />}
                                maxLength={Emails_Constants.Common.VerificationCodeLength}
                                value={code}
                                onChange={e => setCode(e.target.value)}
                                onBlur={() => setCode(v => v.trim())}
                            />
                        </div>
                        <TwButton variant="primary" onClick={handleVerify}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B1335)}
                        </TwButton>
                    </div>
                </div>
            </div>
        </TwModalFrame>
    );
}
