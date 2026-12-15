import { useEffect, useState, type ReactNode } from "react";
import { Edit3, FileText, Plus } from "lucide-react";
import {
    ChangeLogs_Constants,
    ChangeLogs_Gateway,
    ChangeLogs_Provider,
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_Text,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Users_Model,
    type ChangeLogs_ChangeLogPanel,
    type GamePanels_Types,
} from "../../../internal.ts";
import { TwBadge, TwButton, TwEmptyState, TwModalFrame } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

export function ReactChangeLogPanel({
    config,
}: {
    config : GamePanels_Types.PanelConfig<ChangeLogs_ChangeLogPanel.OpenData>;
}): ReactNode {
    useGameLanguage();
    const [, setTick] = useState(0);
    const refresh     = (): void => setTick(v => v + 1);

    useEffect(() => {
        if (!ChangeLogs_Provider.getAllMessageList()) {
            ChangeLogs_Gateway.reqChangeLogGetMessageList();
        }
    }, []);

    useNotify("MsgChangeLogGetMessageList", refresh);
    useNotify("MsgChangeLogAddMessage", () => {
        FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0154));
        ChangeLogs_Gateway.reqChangeLogGetMessageList();
    });
    useNotify("MsgChangeLogModifyMessage", () => {
        FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0154));
        ChangeLogs_Gateway.reqChangeLogGetMessageList();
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

    const canEdit       = Users_Model.checkCanSelfEditChangeLog();
    const messageList   = ChangeLogs_Provider.getAllMessageList() ?? [];

    const handleAdd = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputLanguageTextPanel, {
            getTitle         : () => Lang_Utils.getText(Lang_TextType.TextType.B0457),
            currentTextArray : null,
            isMultiline      : true,
            maxLength        : ChangeLogs_Constants.Constants.TextMaxLength,
            callback         : textArray => {
                ChangeLogs_Gateway.reqChangeLogAddMessage(textArray);
            },
        });
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0457)}
            icon={<FileText className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-2xl"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <div className="flex w-full items-center justify-between gap-2">
                    <div>
                        {canEdit && (
                            <TwButton
                                variant="primary"
                                icon={<Plus className="h-4 w-4" />}
                                onClick={handleAdd}
                            >
                                {Lang_Utils.getText(Lang_TextType.TextType.B0454)}
                            </TwButton>
                        )}
                    </div>
                    <TwButton variant="secondary" onClick={handleClose}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                    </TwButton>
                </div>
            )}
        >
            {messageList.length === 0 ? (
                <TwEmptyState text={Lang_Utils.getText(Lang_TextType.TextType.B0278)} />
            ) : (
                <div className="space-y-3">
                    {messageList.map((msg, idx) => {
                        const messageId       = msg.getMessageId();
                        const createTimestamp = msg.getCreateTimestamp();
                        const textArray       = msg.getTextList();
                        const headerText      = `#${messageId == null ? Lang_Constants.UndefinedError : Helpers_Text.getNumText(messageId, 3)} (${createTimestamp == null ? Lang_Constants.UndefinedError : Lang_Utils.getTimestampShortText(createTimestamp)})`;
                        const bodyText        = textArray == null
                            ? Lang_Constants.UndefinedError
                            : (Lang_Utils.getLanguageText({ textArray }) || Lang_Constants.UndefinedError);

                        return (
                            <div
                                key={messageId ?? idx}
                                className="tw-elevated-surface space-y-2 p-3.5"
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <TwBadge tone="accent">{headerText}</TwBadge>
                                    {canEdit && messageId != null && (
                                        <TwButton
                                            size="sm"
                                            variant="secondary"
                                            icon={<Edit3 className="h-3.5 w-3.5" />}
                                            onClick={() => {
                                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonInputLanguageTextPanel, {
                                                    getTitle         : () => `${Lang_Utils.getText(Lang_TextType.TextType.B0317)} #${messageId}`,
                                                    currentTextArray : msg.getTextList() ?? null,
                                                    maxLength        : ChangeLogs_Constants.Constants.TextMaxLength,
                                                    isMultiline      : true,
                                                    callback         : nextTextArray => {
                                                        ChangeLogs_Gateway.reqChangeLogModifyMessage(messageId, nextTextArray);
                                                    },
                                                });
                                            }}
                                        >
                                            {Lang_Utils.getText(Lang_TextType.TextType.B0317)}
                                        </TwButton>
                                    )}
                                </div>
                                <div className="text-sm leading-relaxed whitespace-pre-wrap" style={{ color : "var(--tw-text-primary)" }}>
                                    {bodyText}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </TwModalFrame>
    );
}
