import type { ReactNode } from "react";
import { Languages } from "lucide-react";
import {
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonShowLangTextPanel,
    type GamePanels_Types,
} from "../../../../internal.ts";
import { TwButton, TwModalFrame } from "../../../components/primitives.tsx";
import { useGameLanguage } from "../../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../../hooks/useModalKeyboard.tsx";

export function ReactCommonShowLangTextPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonShowLangTextPanel.OpenData>;
    openData : Common_View_CommonShowLangTextPanel.OpenData | undefined;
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

    const lang1 = Lang_Utils.getCurrentLanguageType();
    const lang2 = Lang_Utils.getSecondaryLanguageType();
    const text1 = Lang_Utils.getLanguageText({ textArray : openData.textArray, languageType : lang1, useAlternate : false }) || "----";
    const text2 = Lang_Utils.getLanguageText({ textArray : openData.textArray, languageType : lang2, useAlternate : false }) || "----";

    return (
        <TwModalFrame
            isOpen={true}
            title={openData.getTitleText ? openData.getTitleText() : Lang_Utils.getText(Lang_TextType.TextType.B1250)}
            icon={<Languages className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-xl"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {Lang_Utils.getText(Lang_TextType.TextType.B0154)}
                </TwButton>
            )}
        >
            <div className="space-y-4">
                <div className="tw-elevated-surface space-y-1.5 p-3.5">
                    <div className="text-xs font-bold" style={{ color : "var(--tw-accent-primary)" }}>
                        {Lang_Utils.getLanguageTypeName(lang1) ?? Lang_Constants.UndefinedError}
                    </div>
                    <div className="text-sm leading-relaxed whitespace-pre-wrap" style={{ color : "var(--tw-text-primary)" }}>
                        {text1}
                    </div>
                </div>
                <div className="tw-elevated-surface space-y-1.5 p-3.5">
                    <div className="text-xs font-bold" style={{ color : "var(--tw-accent-secondary)" }}>
                        {Lang_Utils.getLanguageTypeName(lang2) ?? Lang_Constants.UndefinedError}
                    </div>
                    <div className="text-sm leading-relaxed whitespace-pre-wrap" style={{ color : "var(--tw-text-primary)" }}>
                        {text2}
                    </div>
                </div>
            </div>
        </TwModalFrame>
    );
}
