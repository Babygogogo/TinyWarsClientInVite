import type { ReactNode } from "react";
import {
    GamePanels_Manager,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonConfirmPanel,
    type GamePanels_Types,
} from "../../internal.ts";
import { TwConfirmModal } from "../components/primitives.tsx";

export function ReactCommonConfirmPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonConfirmPanel.OpenData>;
    openData : Common_View_CommonConfirmPanel.OpenData | undefined;
}): ReactNode {
    if (!openData) {
        return null;
    }

    const title         = openData.getTitle?.() || Lang_Utils.getText(Lang_TextType.TextType.B0088) || "Confirm";
    const content       = openData.getContent();
    const confirmText   = openData.getTextForConfirm?.() || Lang_Utils.getText(Lang_TextType.TextType.B0026) || "Confirm";
    const cancelText    = openData.getTextForCancel?.() || Lang_Utils.getText(Lang_TextType.TextType.B0154) || "Cancel";

    const handleConfirm = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonConfirm01);
        const cb = openData.callback;
        GamePanels_Manager.closePanel(config);
        cb();
    };

    const handleCancel = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        const cb = openData.callbackOnCancel;
        GamePanels_Manager.closePanel(config);
        cb?.();
    };

    const handleClose = (): void => {
        if ((openData.showButtonClose) || (openData.callbackOnCancel == null)) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
            GamePanels_Manager.closePanel(config);
        } else {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonForbidden01);
        }
    };

    return (
        <TwConfirmModal
            isOpen={true}
            title={title}
            content={content}
            confirmText={confirmText}
            cancelText={cancelText}
            showCloseButton={!!openData.showButtonClose}
            dangerConfirm={!!openData.showRedConfirm}
            onConfirm={handleConfirm}
            onCancel={handleCancel}
            onClose={handleClose}
        />
    );
}
