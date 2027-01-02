import { Film, HelpCircle } from "lucide-react";
import {
    Lang_TextType,
    Lang_Utils,
    UiBridges_AppUiBridge,
} from "../../../internal.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import {
    getOverlayHeaderActionButtonClassName,
    getOverlayHeaderIconButtonClassName,
} from "../../primitives/OverlayChrome.tsx";
import { CoInfoView, confirmAndOpenCoReplays } from "./CoInfoView.tsx";

export interface CoInfoModalProps {
    readonly open: boolean;
    readonly request: UiBridges_AppUiBridge.ShowCoInfoOptions;
    readonly onClose: () => void;
}

export function CoInfoModal({ open, request, onClose }: CoInfoModalProps) {
    const { t } = useLang();
    const { mode } = useViewportMode();
    const isShortLandscape = mode === "mobileLandscapeShort";
    const coCategoryId = request.gameConfig.getCoBasicCfg(request.coId)?.getCoCategoryId() ?? null;

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="CommonCoInfoPanel"
            scope="route"
            layer={20}
            containerClassName="z-[33]"
            size="lg"
            title={t(Lang_TextType.TextType.B0140)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            headerActions={(
                <>
                    {coCategoryId != null && (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            data-co-replay-btn="true"
                            leftIcon={<Film className="size-3.5" aria-hidden="true" />}
                            onClick={() => confirmAndOpenCoReplays(coCategoryId, onClose)}
                            className={getOverlayHeaderActionButtonClassName(isShortLandscape)}
                        >
                            {t(Lang_TextType.TextType.B0710)}
                        </Button>
                    )}
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={t(Lang_TextType.TextType.B0143)}
                        title={t(Lang_TextType.TextType.B0143)}
                        onClick={() => {
                            UiBridges_AppUiBridge.showHelp({
                                getContent: () => Lang_Utils.getText(Lang_TextType.TextType.R0004),
                            });
                        }}
                        className={getOverlayHeaderIconButtonClassName(isShortLandscape)}
                    >
                        <HelpCircle className="size-4" aria-hidden="true" />
                    </Button>
                </>
            )}
            footer={(
                <Button type="button" variant="primary" sfx="neutral" onClick={onClose}>
                    {t(Lang_TextType.TextType.B0204)}
                </Button>
            )}
        >
            <CoInfoView
                gameConfig={request.gameConfig}
                coId={request.coId}
            />
        </AdaptiveOverlay>
    );
}
