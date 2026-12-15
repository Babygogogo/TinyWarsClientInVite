import type { ReactNode } from "react";
import { Info } from "lucide-react";
import {
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonAlertPanel,
    type GamePanels_Types,
} from "../../internal.ts";
import { TwButton, TwModalFrame } from "../components/primitives.tsx";
import { useGameLanguage } from "../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../hooks/useModalKeyboard.tsx";

export function ReactCommonAlertPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonAlertPanel.OpenData>;
    openData : Common_View_CommonAlertPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const handleConfirm = (sfx: Sounds_Constants.ShortSfxCode): void => {
        if (!openData) {
            return;
        }
        Sounds_SoundPlayer.playShortSfx(sfx);
        const cb = openData.callback;
        GamePanels_Manager.closePanel(config);
        cb?.();
    };

    useModalKeyboard(openData != null, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleConfirm(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        } else if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Enter)) {
            handleConfirm(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        }
    });

    if (!openData) {
        return null;
    }

    const title         = openData.getTitle();
    const content       = openData.getContent();
    const confirmText   = Lang_Utils.getText(Lang_TextType.TextType.B0026) || "Confirm";

    return (
        <TwModalFrame
            isOpen={true}
            title={title}
            accentTone="accent"
            showCloseButton={false}
            closeOnBackdrop={false}
            icon={<Info className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            footer={(
                <TwButton variant="primary" onClick={() => handleConfirm(Sounds_Constants.ShortSfxCode.ButtonConfirm01)}>
                    {confirmText}
                </TwButton>
            )}
        >
            <div className="whitespace-pre-wrap">{content}</div>
        </TwModalFrame>
    );
}
