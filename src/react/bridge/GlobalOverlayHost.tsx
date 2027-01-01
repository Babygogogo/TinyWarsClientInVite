import { ToastViewport } from "../primitives/Toast.tsx";
import { BlockOverlay } from "./BlockOverlay.tsx";
import { MapPreviewOverlay } from "./MapPreviewOverlay.tsx";
import { ReactAppUiDialogs } from "./ReactAppUiDialogs.tsx";
import { type ReactAppUiBridgeController, reactAppUiBridge } from "./ReactAppUiBridge.ts";
import { APP_GLOBAL_SLICE_ID, useIsSliceEnabled } from "./ReactPanelRegistry.ts";
import { WebGlRecoveryOverlay } from "./WebGlRecoveryOverlay.tsx";

export interface GlobalOverlayHostProps {
    readonly controller?: ReactAppUiBridgeController;
    readonly onReload?: () => void;
}

export function GlobalOverlayHost({ controller = reactAppUiBridge, onReload }: GlobalOverlayHostProps) {
    const isEnabled = useIsSliceEnabled(APP_GLOBAL_SLICE_ID);

    return (
        <>
            <WebGlRecoveryOverlay onReload={onReload} />
            {isEnabled && (
                <>
                    <MapPreviewOverlay />
                    <ReactAppUiDialogs controller={controller} />
                    <BlockOverlay />
                    <ToastViewport />
                </>
            )}
        </>
    );
}
