import { useState, type ReactNode } from "react";
import { UserX } from "lucide-react";
import {
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonDeletePlayerPanel,
    type GamePanels_Types,
} from "../../internal.ts";
import { TwButton, TwModalFrame } from "../components/primitives.tsx";
import { useGameLanguage } from "../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../hooks/useModalKeyboard.tsx";

export function ReactCommonDeletePlayerPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonDeletePlayerPanel.OpenData>;
    openData : Common_View_CommonDeletePlayerPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();
    const [forbidReentrance, setForbidReentrance] = useState(false);

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    const handleConfirm = (): void => {
        if (!openData) {
            return;
        }
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        const cb = openData.callback;
        GamePanels_Manager.closePanel(config);
        cb(forbidReentrance);
    };

    useModalKeyboard(openData != null, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    if (!openData) {
        return null;
    }

    const title         = Lang_Utils.getText(Lang_TextType.TextType.B0088) || "Confirm";
    const content       = openData.content ?? Lang_Constants.UndefinedError;
    const forbidLabel   = Lang_Utils.getText(Lang_TextType.TextType.B0916) || "Forbid re-entrance";
    const cancelText    = Lang_Utils.getText(Lang_TextType.TextType.B0154) || "Cancel";
    const confirmText   = Lang_Utils.getText(Lang_TextType.TextType.B0026) || "Confirm";

    return (
        <TwModalFrame
            isOpen={true}
            title={title}
            accentTone="danger"
            showCloseButton={true}
            closeOnBackdrop={false}
            onClose={handleClose}
            icon={<UserX className="h-4 w-4" style={{ color : "var(--tw-danger)" }} />}
            footer={(
                <>
                    <TwButton variant="secondary" onClick={handleClose}>
                        {cancelText}
                    </TwButton>
                    <TwButton variant="danger" onClick={handleConfirm}>
                        {confirmText}
                    </TwButton>
                </>
            )}
        >
            <div className="space-y-4">
                <div className="whitespace-pre-wrap">{content}</div>

                <label
                    className="tw-elevated-surface flex cursor-pointer items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium select-none"
                    style={{ color : "var(--tw-text-primary)" }}
                >
                    <input
                        type="checkbox"
                        checked={forbidReentrance}
                        onChange={e => {
                            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                            setForbidReentrance(e.target.checked);
                        }}
                        className="h-4 w-4 accent-red-500"
                    />
                    <span>{forbidLabel}</span>
                </label>
            </div>
        </TwModalFrame>
    );
}
