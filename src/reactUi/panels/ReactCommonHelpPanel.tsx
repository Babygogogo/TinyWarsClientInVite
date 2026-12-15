import type { ReactNode } from "react";
import { BookOpen } from "lucide-react";
import {
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonHelpPanel,
    type GamePanels_Types,
} from "../../internal.ts";
import { TwButton, TwModalFrame } from "../components/primitives.tsx";
import { useGameLanguage } from "../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../hooks/useModalKeyboard.tsx";

export function ReactCommonHelpPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonHelpPanel.OpenData>;
    openData : Common_View_CommonHelpPanel.OpenData | undefined;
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

    const title     = openData.getTitle?.() ?? Lang_Utils.getText(Lang_TextType.TextType.B0143) ?? "Help";
    const content   = openData.getContent() ?? Lang_Constants.UndefinedError;
    const closeText = Lang_Utils.getText(Lang_TextType.TextType.B0026) || "OK";

    return (
        <TwModalFrame
            isOpen={true}
            title={title}
            accentTone="info"
            maxWidthClass="max-w-xl"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            icon={<BookOpen className="h-4 w-4" style={{ color : "var(--tw-accent-secondary)" }} />}
            footer={(
                <TwButton variant="secondary" onClick={handleClose}>
                    {closeText}
                </TwButton>
            )}
        >
            <div className="whitespace-pre-wrap">{content}</div>
        </TwModalFrame>
    );
}
