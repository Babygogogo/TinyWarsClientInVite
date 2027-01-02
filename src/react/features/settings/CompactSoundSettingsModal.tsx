import {
    AppSessions_LocalSettingsController,
    Lang_TextType,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { AudioControlsSection } from "./AudioControlsSection.tsx";

export interface CompactSoundSettingsModalProps {
    readonly open: boolean;
    readonly onClose: () => void;
}

export function CompactSoundSettingsModal({ open, onClose }: CompactSoundSettingsModalProps) {
    const { t } = useLang();

    const handleClose = (): void => {
        AppSessions_LocalSettingsController.persistAudioSettings();
        onClose();
    };

    return (
        <AdaptiveOverlay
            open={open}
            onClose={handleClose}
            panelId="SoundsSettingsPanel"
            scope="route"
            size="md"
            title={t(Lang_TextType.TextType.B0540)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            footer={(
                <Button variant="primary" sfx="neutral" onClick={handleClose}>
                    {t(Lang_TextType.TextType.B0204)}
                </Button>
            )}
        >
            <AudioControlsSection />
        </AdaptiveOverlay>
    );
}
