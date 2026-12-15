import type { ReactNode } from "react";
import { Copy, MessageSquare, Trash2, User } from "lucide-react";
import {
    AuxiliaryTypes_ChatToTarget,
    Chat_Gateway,
    Chat_Provider,
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Model,
    type Chat_View_ChatCommandPanel,
    type GamePanels_Types,
} from "../../../internal.ts";
import { TwButton, TwModalFrame } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";

export function ReactChatCommandPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Chat_View_ChatCommandPanel.OpenData>;
    openData : Chat_View_ChatCommandPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    useModalKeyboard(openData != null, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    if (!openData) {
        return null;
    }

    const { userId, messageId } = openData;
    const selfUserId            = Users_Model.getSelfUserId();
    const showUserInfo          = (userId != null) && (userId > 1000000);
    const showPrivateChat       = showUserInfo && (userId !== selfUserId);
    const canDelete             = Users_Model.getIsSelfAdmin()
        || Users_Model.getIsSelfChatManager()
        || ((Chat_Provider.getMessage(messageId)?.getFromUserId() ?? 0) === selfUserId);

    const handleCopy = async (): Promise<void> => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        if (navigator?.clipboard?.writeText == null) {
            FloatText.showLang(Lang_TextType.TextType.A0275);
            return;
        }
        try {
            const text = Chat_Provider.getMessage(messageId)?.getContent();
            await navigator.clipboard.writeText(text ?? "");
            FloatText.showLang(Lang_TextType.TextType.OperationSucceeded);
        } catch {
            FloatText.showLang(Lang_TextType.TextType.A0275);
        }
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0155)}
            maxWidthClass="max-w-xs"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                </TwButton>
            )}
        >
            <div className="flex flex-col gap-2.5">
                <TwButton
                    variant="secondary"
                    className="w-full justify-start"
                    icon={<Copy className="h-4 w-4" />}
                    onClick={() => void handleCopy()}
                >
                    {Lang_Utils.getText(Lang_TextType.TextType.B1147)}
                </TwButton>

                {showUserInfo && userId != null && (
                    <TwButton
                        variant="secondary"
                        className="w-full justify-start"
                        icon={<User className="h-4 w-4" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().UserPanel, { userId : userId });
                            GamePanels_Manager.closePanel(config);
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0224)}
                    </TwButton>
                )}

                {showPrivateChat && userId != null && (
                    <TwButton
                        variant="secondary"
                        className="w-full justify-start"
                        icon={<MessageSquare className="h-4 w-4" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().ChatPanel, {
                                toTarget : new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toUserId : userId }),
                            });
                            GamePanels_Manager.closePanel(config);
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0383)}
                    </TwButton>
                )}

                {canDelete && (
                    <TwButton
                        variant="danger"
                        className="w-full justify-start"
                        icon={<Trash2 className="h-4 w-4" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                                getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0286),
                                callback   : () => {
                                    Chat_Gateway.reqChatDeleteMessage(messageId);
                                    GamePanels_Manager.closePanel(config);
                                },
                            });
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0838)}
                    </TwButton>
                )}
            </div>
        </TwModalFrame>
    );
}
