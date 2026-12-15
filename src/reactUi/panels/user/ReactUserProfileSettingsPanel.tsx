import { useState, type ReactNode } from "react";
import { Award, Image, KeyRound, Mail, MessageSquare, ShieldCheck, Tag, UserCog } from "lucide-react";
import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_Misc,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Constants,
    Users_Model,
    Users_Proxy,
    Users_Utils,
    type GamePanels_Types,
    type Users_Views_UserProfileSettingsPanel,
} from "../../../internal.ts";
import { TwButton, TwModalFrame } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

export function ReactUserProfileSettingsPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Users_Views_UserProfileSettingsPanel.OpenData>;
}): ReactNode {
    useGameLanguage();
    const [, setTick] = useState(0);
    const refresh     = (): void => setTick(v => v + 1);

    useNotify("MsgUserGetPublicInfo", refresh);
    useNotify("MsgUserSetNickname", () => {
        FloatText.showLang(Lang_TextType.TextType.OperationSucceeded);
        Users_Proxy.reqUserGetPublicInfo(Helpers_Misc.getExisted(Users_Model.getSelfUserId()));
    });
    useNotify("MsgUserSetDiscordInfo", () => {
        Users_Proxy.reqUserGetPublicInfo(Helpers_Misc.getExisted(Users_Model.getSelfUserId()));
    });
    useNotify("MsgUserSetShowMedalIdArray", () => {
        FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.OperationSucceeded));
    });
    useNotify("MsgUserCompleteAccount", () => {
        refresh();
        Users_Proxy.reqUserGetPublicInfo(Helpers_Misc.getExisted(Users_Model.getSelfUserId()));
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

    const isSilentAccount = Users_Model.getIsSelfSilentAccount();

    const openSub = (fn: () => void): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        fn();
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0560)}
            icon={<UserCog className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-md"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                </TwButton>
            )}
        >
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <TwButton
                    variant="secondary"
                    className="w-full justify-start"
                    icon={<Image className="h-4 w-4" />}
                    onClick={() => openSub(() => {
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserSetAvatarPanel, void 0);
                    })}
                >
                    {Lang_Utils.getText(Lang_TextType.TextType.B0707)}
                </TwButton>

                <TwButton
                    variant="secondary"
                    className="w-full justify-start"
                    icon={<Award className="h-4 w-4" />}
                    onClick={() => openSub(() => {
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserMedalPanel, void 0);
                    })}
                >
                    {Lang_Utils.getText(Lang_TextType.TextType.B1018)}
                </TwButton>

                <TwButton
                    variant="secondary"
                    className="w-full justify-start"
                    icon={<Tag className="h-4 w-4" />}
                    onClick={() => openSub(() => {
                        const currentNickname = Users_Model.getSelfNickname() ?? "";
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
                    })}
                >
                    {Lang_Utils.getText(Lang_TextType.TextType.B0175)}
                </TwButton>

                {isSilentAccount ? (
                    <TwButton
                        variant="secondary"
                        badgeDot={true}
                        className="w-full justify-start"
                        icon={<ShieldCheck className="h-4 w-4" />}
                        onClick={() => openSub(() => {
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserCompleteAccountPanel, void 0);
                        })}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B1486)}
                    </TwButton>
                ) : (
                    <TwButton
                        variant="secondary"
                        className="w-full justify-start"
                        icon={<KeyRound className="h-4 w-4" />}
                        onClick={() => openSub(() => {
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserSetPasswordPanel, void 0);
                        })}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0171)}
                    </TwButton>
                )}

                <TwButton
                    variant="secondary"
                    className="w-full justify-start"
                    icon={<Mail className="h-4 w-4" />}
                    onClick={() => openSub(() => {
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserSetEmailPanel, void 0);
                    })}
                >
                    {Lang_Utils.getText(Lang_TextType.TextType.B1332)}
                </TwButton>

                <TwButton
                    variant="secondary"
                    className="w-full justify-start"
                    icon={<MessageSquare className="h-4 w-4" />}
                    onClick={() => openSub(() => {
                        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserSetDiscordInfoPanel, void 0);
                    })}
                >
                    {Lang_Utils.getText(Lang_TextType.TextType.B0150)}
                </TwButton>
            </div>
        </TwModalFrame>
    );
}
