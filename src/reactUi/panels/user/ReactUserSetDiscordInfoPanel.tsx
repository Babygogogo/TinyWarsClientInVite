import { useEffect, useRef, useState, type ReactNode } from "react";
import { ExternalLink, HelpCircle, MessageSquare } from "lucide-react";
import {
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Urls_Constants,
    Users_Model,
    Users_Proxy,
    Users_Utils,
    type GamePanels_Types,
    type Users_Views_UserSetDiscordInfoPanel,
} from "../../../internal.ts";
import { TwButton, TwInput, TwModalFrame, TwSwitch } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

export function ReactUserSetDiscordInfoPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<Users_Views_UserSetDiscordInfoPanel.OpenData>;
}): ReactNode {
    useGameLanguage();

    const [discordId, setDiscordId]     = useState(() => Users_Model.getSelfDiscordInfo()?.getDiscordId() ?? "");
    const [notifyTurn, setNotifyTurn]   = useState(() => !Users_Model.getSelfDiscordInfo()?.getIgnoreTurnNotification());
    const [notifyRank, setNotifyRank]   = useState(() => !Users_Model.getSelfDiscordInfo()?.getIgnoreRankPhaseNotification());
    const [notifyRoom, setNotifyRoom]   = useState(() => !Users_Model.getSelfDiscordInfo()?.getIgnoreRoomNotification());
    const isRequestingRef               = useRef(false);

    useEffect(() => {
        isRequestingRef.current = false;
        const info = Users_Model.getSelfDiscordInfo();
        setDiscordId(info?.getDiscordId() ?? "");
        setNotifyTurn(!info?.getIgnoreTurnNotification());
        setNotifyRank(!info?.getIgnoreRankPhaseNotification());
        setNotifyRoom(!info?.getIgnoreRoomNotification());
    }, []);

    useNotify("MsgUserSetDiscordInfo", () => {
        FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0049));
        GamePanels_Manager.closePanel(config);
    });
    useNotify("MsgUserSetDiscordInfoFailed", () => {
        isRequestingRef.current = false;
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

    const handleConfirm = (): void => {
        if (isRequestingRef.current) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0046));
            return;
        }
        if (!Users_Utils.checkIsDiscordIdValid(discordId)) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0048));
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        isRequestingRef.current = true;
        Users_Proxy.reqSetDiscordInfo({
            discordId                   : discordId,
            ignoreRankPhaseNotification : notifyRank ? null : true,
            ignoreRoomNotification      : notifyRoom ? null : true,
            ignoreTurnNotification      : notifyTurn ? null : true,
        });
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0150)}
            icon={<MessageSquare className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                        <TwButton
                            variant="ghost"
                            size="sm"
                            icon={<HelpCircle className="h-4 w-4" />}
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                                    getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0067),
                                });
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0143)}
                        </TwButton>
                        <TwButton
                            variant="secondary"
                            size="sm"
                            icon={<ExternalLink className="h-3.5 w-3.5" />}
                            onClick={() => {
                                if ((window) && (window.open)) {
                                    Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                    GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonConfirmPanel, {
                                        getContent : () => Lang_Utils.getFormattedText(Lang_TextType.TextType.F0065, "Discord"),
                                        callback   : () => {
                                            window.open(Urls_Constants.Constants.DiscordUrl);
                                        },
                                    });
                                }
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B1330)}
                        </TwButton>
                    </div>

                    <div className="flex items-center gap-2">
                        <TwButton variant="secondary" onClick={handleClose}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                        </TwButton>
                        <TwButton variant="primary" onClick={handleConfirm}>
                            {Lang_Utils.getText(Lang_TextType.TextType.B0026)}
                        </TwButton>
                    </div>
                </div>
            )}
        >
            <div className="space-y-3.5">
                <TwInput
                    label={Lang_Utils.getText(Lang_TextType.TextType.B0243)}
                    value={discordId}
                    onChange={e => setDiscordId(e.target.value)}
                />
                <TwSwitch
                    label={Lang_Utils.getText(Lang_TextType.TextType.B0918)}
                    checked={notifyTurn}
                    onChange={next => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        setNotifyTurn(next);
                    }}
                />
                <TwSwitch
                    label={Lang_Utils.getText(Lang_TextType.TextType.B0919)}
                    checked={notifyRank}
                    onChange={next => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        setNotifyRank(next);
                    }}
                />
                <TwSwitch
                    label={Lang_Utils.getText(Lang_TextType.TextType.B0920)}
                    checked={notifyRoom}
                    onChange={next => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        setNotifyRoom(next);
                    }}
                />
            </div>
        </TwModalFrame>
    );
}
