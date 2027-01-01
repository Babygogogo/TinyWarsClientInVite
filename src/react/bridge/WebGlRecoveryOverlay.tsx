import { useEffect } from "react";
import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import {
    Graphics_Constants,
    Lang_TextType,
    Stages_DomHost,
    UiBridges_CanvasSurfaceBridge,
} from "../../internal.ts";
import { useExternalStoreSelector } from "../hooks/useExternalStoreSelector.ts";
import { useLang } from "../hooks/useLang.ts";
import { Button } from "../primitives/Button.tsx";
import { Modal } from "../primitives/Modal.tsx";
import { OverlayPortal } from "../primitives/OverlayPortal.tsx";
import { APP_GLOBAL_SLICE_ID, useIsSliceEnabled } from "./ReactPanelRegistry.ts";

const _canvasSurfaceStoreAdapter = {
    getSnapshot: () => UiBridges_CanvasSurfaceBridge.getSnapshot(),
    subscribe: (listener: UiBridges_CanvasSurfaceBridge.CanvasSurfaceListener) => (
        UiBridges_CanvasSurfaceBridge.subscribe(listener)
    ),
};

export interface WebGlRecoveryOverlayProps {
    readonly onReload?: () => void;
}

export function WebGlRecoveryOverlay({ onReload }: WebGlRecoveryOverlayProps) {
    const isEnabled = useIsSliceEnabled(APP_GLOBAL_SLICE_ID);
    const webglState = useExternalStoreSelector(_canvasSurfaceStoreAdapter, s => s.webglContextState);
    const { t } = useLang();

    useEffect(() => {
        if (!isEnabled) {
            Stages_DomHost.setWebGlFallbackOverlayEnabled(true);
            return;
        }
        Stages_DomHost.setWebGlFallbackOverlayEnabled(false);
        return () => {
            Stages_DomHost.setWebGlFallbackOverlayEnabled(true);
        };
    }, [isEnabled]);

    if (!isEnabled || (webglState === "ok")) {
        return null;
    }

    const handleReload = (): void => {
        if (onReload != null) {
            onReload();
            return;
        }
        if (typeof window !== "undefined") {
            window.location?.reload();
        }
    };

    if (webglState === "lost") {
        return (
            <OverlayPortal>
                <div
                    data-tw-overlay="webgl-recovery"
                    data-webgl-state="lost"
                    role="status"
                    aria-live="polite"
                    className="tw-react-root pointer-events-none fixed inset-x-0 top-0 z-[70] flex justify-center pt-[calc(var(--tw-safe-top)+3.5rem)] pl-[calc(var(--tw-safe-left)+0.75rem)] pr-[calc(var(--tw-safe-right)+0.75rem)]"
                >
                    <div className="tw-hud-surface inline-flex items-center gap-2.5 rounded-panel border-status-warning/60 px-4 py-2 text-[13px] font-medium text-text-primary shadow-xl">
                        <Loader2 className="size-4 shrink-0 animate-spin text-status-warning" aria-hidden="true" />
                        <span>{t(Lang_TextType.TextType.WebGlContextLostHint)}</span>
                    </div>
                </div>
            </OverlayPortal>
        );
    }

    return (
        <Modal
            open
            blocking
            dismissibleByEscape={false}
            closeOnScrimClick={false}
            showCloseButton={false}
            scope="global"
            preserveOnLoginReset
            layer={Graphics_Constants.DisplayLayerId.Top}
            panelId="WebGlRecoveryOverlay"
            overlayId="app-webgl-unrecoverable"
            containerClassName="z-[70]"
            size="sm"
            onClose={() => {}}
            title={(
                <span className="inline-flex items-center gap-2 text-status-error">
                    <AlertTriangle className="size-5 shrink-0" aria-hidden="true" />
                    <span>{t(Lang_TextType.TextType.WebGlContextUnrecoverableTitle)}</span>
                </span>
            )}
            footer={(
                <Button
                    variant="primary"
                    leftIcon={<RefreshCw className="size-4" aria-hidden="true" />}
                    onClick={handleReload}
                >
                    {t(Lang_TextType.TextType.RefreshToRecover)}
                </Button>
            )}
        >
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-text-secondary">
                {t(Lang_TextType.TextType.WebGlContextUnrecoverableDesc)}
            </p>
        </Modal>
    );
}
