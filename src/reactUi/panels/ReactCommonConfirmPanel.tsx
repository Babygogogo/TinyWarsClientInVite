import type { ReactNode } from "react";
import { AlertTriangle, HelpCircle } from "lucide-react";
import {
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonConfirmPanel,
    type GamePanels_Types,
} from "../../internal.ts";
import { TwButton, TwModalFrame } from "../components/primitives.tsx";
import { useGameLanguage } from "../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../hooks/useModalKeyboard.tsx";

export function ReactCommonConfirmPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonConfirmPanel.OpenData>;
    openData : Common_View_CommonConfirmPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();

    const handleConfirm = (): void => {
        if (!openData) {
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        const cb = openData.callback;
        GamePanels_Manager.closePanel(config);
        cb();
    };

    const handleCancel = (): void => {
        if (!openData) {
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        const cb = openData.callbackOnCancel;
        GamePanels_Manager.closePanel(config);
        cb?.();
    };

    const handleClose = (): void => {
        if (!openData) {
            return;
        }
        if ((openData.showButtonClose) || (openData.callbackOnCancel == null)) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
            GamePanels_Manager.closePanel(config);
        } else {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
        }
    };

    useModalKeyboard(openData != null, data => {
        const newKeys = data.newKeys;
        if (newKeys.has(Keyboard_KbTypes.KeyCode.J)) {
            handleConfirm();
        } else if (newKeys.has(Keyboard_KbTypes.KeyCode.K)) {
            handleCancel();
        } else if (newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    if (!openData) {
        return null;
    }

    const title         = openData.getTitle?.() || Lang_Utils.getText(Lang_TextType.TextType.B0088) || "Confirm";
    const content       = openData.getContent();
    const confirmText   = openData.getTextForConfirm?.() || Lang_Utils.getText(Lang_TextType.TextType.B0026) || "Confirm";
    const cancelText    = openData.getTextForCancel?.() || Lang_Utils.getText(Lang_TextType.TextType.B0154) || "Cancel";
    const isDanger      = !!openData.showRedConfirm;

    return (
        <TwModalFrame
            isOpen={true}
            title={title}
            accentTone={isDanger ? "danger" : "accent"}
            showCloseButton={!!openData.showButtonClose}
            closeOnBackdrop={false}
            onClose={handleClose}
            icon={isDanger
                ? <AlertTriangle className="h-4 w-4" style={{ color : "var(--tw-danger)" }} />
                : <HelpCircle className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            footer={(
                <>
                    <TwButton variant="secondary" onClick={handleCancel}>
                        {cancelText}
                    </TwButton>
                    <TwButton variant={isDanger ? "danger" : "primary"} onClick={handleConfirm}>
                        {confirmText}
                    </TwButton>
                </>
            )}
        >
            <div className="whitespace-pre-wrap">{content}</div>
        </TwModalFrame>
    );
}
