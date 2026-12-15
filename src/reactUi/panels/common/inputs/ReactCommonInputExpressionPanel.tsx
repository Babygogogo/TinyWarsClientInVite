import { useEffect, useState, type ReactNode } from "react";
import { BookOpen, Code2, Eraser, Variable } from "lucide-react";
import {
    ExpressionParsers_Parser,
    GamePanels_Dict,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    WarEvents_Constants,
    type Common_View_CommonInputExpressionPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { GenericInputModal } from "../../../components/GenericModals.tsx";
import { TwButton } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonInputExpressionPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonInputExpressionPanel.OpenData>;
    openData : Common_View_CommonInputExpressionPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const [text, setText] = useState<string>(() => openData?.currentValue ?? "");

    useEffect(() => {
        setText(openData?.currentValue ?? "");
    }, [openData]);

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

    const expressionInfo       = openData.expressionInfo;
    const customCounterNameSet = new Set(openData.fullData.getCustomCounterNameArray().map(v => v.getName() ?? ""));
    const errorData            = ExpressionParsers_Parser.Parser.getErrorDataForString2({
        str                  : text.trim(),
        expressionInfo       : expressionInfo,
        customCounterNameSet : customCounterNameSet,
    });
    const hasError             = Boolean(errorData.errorCode);
    const errorMessage         = hasError
        ? `${Lang_Utils.getFormattedText(Lang_TextType.TextType.F0091, expressionInfo.getTitleText())} ${errorData.errorText ?? ""}`
        : Lang_Utils.getText(Lang_TextType.TextType.B0493);

    const handleConfirm = (): void => {
        const trimmed = text.trim();
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        openData.callback(trimmed);
        GamePanels_Manager.closePanel(config);
    };

    return (
        <GenericInputModal
            isOpen={true}
            title={expressionInfo.getTitleText()}
            icon={<Code2 className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-2xl"
            onHelp={() => {
                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                    getContent : () => expressionInfo.getHelpText(),
                });
            }}
            onCancel={handleClose}
            onConfirm={handleConfirm}
            extraLeft={(
                <div className="flex flex-wrap items-center gap-1.5">
                    <TwButton
                        size="sm"
                        variant="secondary"
                        icon={<BookOpen className="h-3.5 w-3.5" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonApiPanel, {
                                contextType : expressionInfo.contextType,
                            });
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B0131)}
                    </TwButton>
                    <TwButton
                        size="sm"
                        variant="secondary"
                        icon={<Variable className="h-3.5 w-3.5" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            GamePanels_Manager.openPanel(GamePanels_Dict.getDict().WeCustomCounterNameListPanel, {
                                isReviewingMap : openData.isReviewingMap,
                                fullData       : openData.fullData,
                            });
                        }}
                    >
                        {Lang_Utils.getText(Lang_TextType.TextType.B1143)}
                    </TwButton>
                    <TwButton
                        size="sm"
                        variant="secondary"
                        icon={<Eraser className="h-3.5 w-3.5" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            setText("");
                        }}
                    />
                </div>
            )}
        >
            <div className="space-y-3">
                <div className="text-xs" style={{ color : "var(--tw-text-muted)" }}>
                    {Lang_Utils.getText(expressionInfo.isRequired ? Lang_TextType.TextType.B1310 : Lang_TextType.TextType.B1311)}
                </div>

                <div className="tw-chamfer-control">
                    <div className="tw-chamfer-control-inner p-2" style={{ backgroundColor : "var(--tw-bg-input)" }}>
                        <textarea
                            autoFocus
                            rows={5}
                            maxLength={WarEvents_Constants.Event.MaxExpressionLength}
                            value={text}
                            onChange={e => setText(e.target.value)}
                            onBlur={() => setText(v => v.trim())}
                            className="tw-scrollbar w-full resize-y bg-transparent px-1 font-mono text-sm outline-none"
                            style={{ color : "var(--tw-text-primary)" }}
                        />
                    </div>
                </div>

                <div
                    className="tw-elevated-surface px-3 py-2 text-xs font-medium break-words"
                    style={{ color : hasError ? "var(--tw-warning)" : "var(--tw-success)" }}
                >
                    {errorMessage}
                </div>
            </div>
        </GenericInputModal>
    );
}
