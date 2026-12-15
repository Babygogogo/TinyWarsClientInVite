import { useState, type ReactNode } from "react";
import { AlertOctagon, Check, Copy } from "lucide-react";
import {
    GamePanels_Manager,
    Keyboard_KbTypes,
    Lang_TextType,
    Lang_Utils,
    Sounds_Constants,
    Sounds_SoundPlayer,
    type Common_View_CommonErrorPanel,
    type GamePanels_Types,
} from "../../internal.ts";
import { TwButton, TwModalFrame } from "../components/primitives.tsx";
import { useGameLanguage } from "../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../hooks/useModalKeyboard.tsx";

export function ReactCommonErrorPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Common_View_CommonErrorPanel.OpenData>;
    openData : Common_View_CommonErrorPanel.OpenData | undefined;
}): ReactNode {
    useGameLanguage();
    const [copied, setCopied] = useState(false);

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        const cb = openData?.callback;
        GamePanels_Manager.closePanel(config);
        cb?.();
    };

    useModalKeyboard(openData != null, data => {
        if (data.newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    });

    if (!openData) {
        return null;
    }

    const title     = Lang_Utils.getText(Lang_TextType.TextType.A0056) || "Error";
    const fullBody  = `${openData.content}\n\n${Lang_Utils.getText(Lang_TextType.TextType.A0777)}`;
    const closeText = Lang_Utils.getText(Lang_TextType.TextType.B0026) || "Close";

    const handleCopy = async (): Promise<void> => {
        try {
            await navigator.clipboard.writeText(openData.content);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1800);
        } catch {
            // clipboard unavailable
        }
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={title}
            accentTone="danger"
            maxWidthClass="max-w-2xl"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            icon={<AlertOctagon className="h-4 w-4" style={{ color : "var(--tw-danger)" }} />}
            footer={(
                <>
                    <TwButton
                        variant="secondary"
                        icon={copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        onClick={handleCopy}
                    >
                        {copied ? "Copied" : "Copy"}
                    </TwButton>
                    <TwButton variant="danger" onClick={handleClose}>
                        {closeText}
                    </TwButton>
                </>
            )}
        >
            <div
                className="tw-scrollbar select-text rounded border p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words"
                style={{
                    backgroundColor : "var(--tw-bg-input)",
                    borderColor     : "var(--tw-border-subtle)",
                    color           : "var(--tw-text-primary)",
                }}
            >
                {fullBody}
            </div>
        </TwModalFrame>
    );
}
