import { useRef } from "react";
import { HelpCircle, UserPlus } from "lucide-react";
import {
    AppSessions_AuthController,
    Lang_TextType,
    Lang_Utils,
    UiBridges_AppUiBridge,
} from "../../../internal.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { AdaptiveOverlay } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { RegisterForm } from "./RegisterForm.tsx";

const _authControllerAdapter = {
    getSnapshot: () => AppSessions_AuthController.getSnapshot(),
    subscribe: (listener: (snapshot: AppSessions_AuthController.AuthControllerSnapshot) => void) => (
        AppSessions_AuthController.subscribe(listener)
    ),
};

export interface RegisterModalProps {
    readonly open: boolean;
    readonly onClose: () => void;
}

export function RegisterModal({ open, onClose }: RegisterModalProps) {
    const authPhase = useExternalStoreSelector(_authControllerAdapter, s => s.phase);
    const { t } = useLang();
    const { mode } = useViewportMode();
    const isShortLandscape = mode === "mobileLandscapeShort";
    const submitRef = useRef<(() => void) | null>(null);
    const isSubmitting = (authPhase === "submitting") || (authPhase === "reconnecting");

    const handleOpenHelp = (): void => {
        UiBridges_AppUiBridge.showHelp({
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.R0005),
        });
    };

    return (
        <AdaptiveOverlay
            open={open}
            onClose={onClose}
            panelId="UserRegisterPanel"
            scope="route"
            size="md"
            title={t(Lang_TextType.TextType.B0174)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            footer={(
                <>
                    <Button
                        variant="ghost"
                        size="sm"
                        leftIcon={<HelpCircle className="size-4" aria-hidden="true" />}
                        disabled={isSubmitting}
                        onClick={handleOpenHelp}
                    >
                        {t(Lang_TextType.TextType.B0143)}
                    </Button>
                    <Button
                        variant="secondary"
                        sfx="cancel"
                        disabled={isSubmitting}
                        onClick={onClose}
                    >
                        {t(Lang_TextType.TextType.B0154)}
                    </Button>
                    <Button
                        variant="primary"
                        sfx="confirm"
                        loading={isSubmitting}
                        leftIcon={<UserPlus className="size-4" aria-hidden="true" />}
                        onClick={() => submitRef.current?.()}
                    >
                        {t(Lang_TextType.TextType.B0174)}
                    </Button>
                </>
            )}
        >
            <RegisterForm
                onSuccess={onClose}
                compact={isShortLandscape}
                hideActions
                submitRef={submitRef}
            />
        </AdaptiveOverlay>
    );
}
