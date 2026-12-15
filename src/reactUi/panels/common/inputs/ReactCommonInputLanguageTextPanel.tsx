import { useEffect, useState, type ReactNode } from "react";
import { Eraser, Languages } from "lucide-react";
import {
    FloatText,
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonInputLanguageTextPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { LanguageText } from "../../../../proto/schema/CommonProto/Structure/LanguageText.ts";
import { GenericInputModal } from "../../../components/GenericModals.tsx";
import { TwButton } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonInputLanguageTextPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonInputLanguageTextPanel.OpenData>;
    openData : Common_View_CommonInputLanguageTextPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const primaryLang   = Lang_Utils.getCurrentLanguageType();
    const secondaryLang = Lang_Utils.getSecondaryLanguageType();

    const [text1, setText1] = useState<string>(() => (
        Lang_Utils.getLanguageText({
            textArray    : openData?.currentTextArray ?? null,
            languageType : primaryLang,
            useAlternate : false,
        }) ?? ""
    ));
    const [text2, setText2] = useState<string>(() => (
        Lang_Utils.getLanguageText({
            textArray    : openData?.currentTextArray ?? null,
            languageType : secondaryLang,
            useAlternate : false,
        }) ?? ""
    ));

    useEffect(() => {
        if (openData) {
            setText1(
                Lang_Utils.getLanguageText({
                    textArray    : openData.currentTextArray,
                    languageType : Lang_Utils.getCurrentLanguageType(),
                    useAlternate : false,
                }) ?? "",
            );
            setText2(
                Lang_Utils.getLanguageText({
                    textArray    : openData.currentTextArray,
                    languageType : Lang_Utils.getSecondaryLanguageType(),
                    useAlternate : false,
                }) ?? "",
            );
        }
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

    const handleConfirm = (): void => {
        const t1 = text1.trim();
        const t2 = text2.trim();
        setText1(t1);
        setText2(t2);

        if (!t1 && !t2) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0156));
            return;
        }

        const result: LanguageText[] = [];
        if (t1) {
            result.push(LanguageText.fromJson({ languageType : primaryLang, text : t1 }));
        }
        if (t2) {
            result.push(LanguageText.fromJson({ languageType : secondaryLang, text : t2 }));
        }

        if (result.every(v => (v.getText()?.length ?? 0) <= 0)) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.A0155));
            return;
        }
        if (result.some(v => (v.getText()?.length ?? 0) > openData.maxLength)) {
            FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0034, openData.maxLength));
            return;
        }

        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        openData.callback(result);
        GamePanels_Manager.closePanel(config);
    };

    const renderField = (
        label: string,
        val: string,
        setVal: (v: string) => void,
    ): ReactNode => (
        <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold" style={{ color : "var(--tw-text-secondary)" }}>
                    {label}
                </span>
                <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] tabular-nums" style={{ color : "var(--tw-text-muted)" }}>
                        {val.length} / {openData.maxLength}
                    </span>
                    <TwButton
                        size="sm"
                        variant="ghost"
                        icon={<Eraser className="h-3.5 w-3.5" />}
                        onClick={() => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            setVal("");
                        }}
                    />
                </div>
            </div>
            <div className="tw-chamfer-control">
                <div className="tw-chamfer-control-inner p-2" style={{ backgroundColor : "var(--tw-bg-input)" }}>
                    {openData.isMultiline ? (
                        <textarea
                            rows={4}
                            maxLength={openData.maxLength}
                            value={val}
                            onChange={e => setVal(e.target.value)}
                            onBlur={() => setVal(val.trim())}
                            className="tw-scrollbar w-full resize-y bg-transparent px-1 text-sm outline-none"
                            style={{ color : "var(--tw-text-primary)" }}
                        />
                    ) : (
                        <input
                            type="text"
                            maxLength={openData.maxLength}
                            value={val}
                            onChange={e => setVal(e.target.value)}
                            onBlur={() => setVal(val.trim())}
                            className="h-9 w-full bg-transparent px-1 text-sm outline-none"
                            style={{ color : "var(--tw-text-primary)" }}
                        />
                    )}
                </div>
            </div>
        </div>
    );

    return (
        <GenericInputModal
            isOpen={true}
            title={openData.getTitle() ?? Lang_Constants.UndefinedError}
            icon={<Languages className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass={openData.isMultiline ? "max-w-xl" : "max-w-lg"}
            onCancel={handleClose}
            onConfirm={handleConfirm}
        >
            <div className="space-y-4">
                {renderField(Lang_Utils.getLanguageTypeName(primaryLang) ?? Lang_Constants.UndefinedError, text1, setText1)}
                {renderField(Lang_Utils.getLanguageTypeName(secondaryLang) ?? Lang_Constants.UndefinedError, text2, setText2)}
            </div>
        </GenericInputModal>
    );
}
