import { useEffect, useState, type ReactNode } from "react";
import { Eraser, Type } from "lucide-react";
import {
    FloatText,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonInputPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { GenericInputModal } from "../../../components/GenericModals.tsx";
import { TwButton } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

function compileRestrictRegex(charRestrict: string | null | undefined): RegExp | null {
    if (!charRestrict) {
        return null;
    }
    try {
        return new RegExp(`^[${charRestrict}]*$`);
    } catch {
        return null;
    }
}

export function ReactCommonInputPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonInputPanel.OpenData>;
    openData : Common_View_CommonInputPanel.OpenData | undefined;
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

    const restrictRegex = compileRestrictRegex(openData.charRestrict);

    const handleTextChange = (nextVal: string): void => {
        let filtered = nextVal;
        if (restrictRegex && !restrictRegex.test(filtered)) {
            filtered = Array.from(filtered).filter(ch => restrictRegex.test(ch)).join("");
        }
        if (openData.maxChars != null && filtered.length > openData.maxChars) {
            filtered = filtered.slice(0, openData.maxChars);
        }
        setText(filtered);
    };

    const handleConfirm = (): void => {
        const trimmed = text.trim();
        setText(trimmed);

        if (!openData.canBeEmpty && !trimmed.length) {
            FloatText.showLang(Lang_TextType.TextType.A0787);
            return;
        }
        if (openData.minLength != null && trimmed.length < openData.minLength) {
            FloatText.showLang(Lang_TextType.TextType.A0155);
            return;
        }

        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        openData.callback({
            getInputText : () => trimmed,
        } as unknown as Common_View_CommonInputPanel.Panel);

        if (openData.isAutoClose !== false) {
            GamePanels_Manager.closePanel(config);
        }
    };

    const maxChars = openData.maxChars ?? undefined;

    return (
        <GenericInputModal
            isOpen={true}
            title={openData.title}
            icon={<Type className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass={openData.isMultiLine ? "max-w-xl" : "max-w-md"}
            onCancel={handleClose}
            onConfirm={handleConfirm}
            extraLeft={(
                <TwButton
                    size="sm"
                    variant="secondary"
                    icon={<Eraser className="h-3.5 w-3.5" />}
                    onClick={() => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        setText("");
                    }}
                >
                    {Lang_Utils.getText(Lang_TextType.TextType.B0220)}
                </TwButton>
            )}
        >
            <div className="space-y-3">
                {openData.tips && (
                    <div className="text-xs leading-relaxed whitespace-pre-wrap" style={{ color : "var(--tw-text-muted)" }}>
                        {openData.tips}
                    </div>
                )}

                <div className="tw-chamfer-control transition-all focus-within:brightness-110">
                    <div className="tw-chamfer-control-inner p-2" style={{ backgroundColor : "var(--tw-bg-input)" }}>
                        {openData.isMultiLine ? (
                            <textarea
                                autoFocus
                                rows={5}
                                maxLength={maxChars}
                                value={text}
                                onChange={e => handleTextChange(e.target.value)}
                                onBlur={() => setText(v => v.trim())}
                                className="tw-scrollbar w-full resize-y bg-transparent px-1 py-1 text-sm outline-none"
                                style={{ color : "var(--tw-text-primary)" }}
                            />
                        ) : (
                            <input
                                autoFocus
                                type="text"
                                maxLength={maxChars}
                                value={text}
                                onChange={e => handleTextChange(e.target.value)}
                                onBlur={() => setText(v => v.trim())}
                                onKeyDown={e => {
                                    if (e.key === "Enter") {
                                        e.preventDefault();
                                        handleConfirm();
                                    }
                                }}
                                className="h-9 w-full bg-transparent px-1 text-sm outline-none"
                                style={{ color : "var(--tw-text-primary)" }}
                            />
                        )}
                    </div>
                </div>

                {maxChars != null && (
                    <div className="text-right font-mono text-[11px] tabular-nums" style={{ color : "var(--tw-text-muted)" }}>
                        {text.length} / {maxChars}
                    </div>
                )}
            </div>
        </GenericInputModal>
    );
}
