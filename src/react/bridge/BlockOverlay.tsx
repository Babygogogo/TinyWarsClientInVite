import { AppSessions_BlockStore } from "../../internal.ts";
import { useExternalStoreSelector } from "../hooks/useExternalStoreSelector.ts";
import { useModalBlocker } from "../hooks/useModalBlocker.ts";
import { Spinner } from "../primitives/EmptyState.tsx";
import {
    OverlayPortal,
    stopCanvasMouseEvent,
    stopCanvasPointerEvent,
    stopCanvasWheelEvent,
} from "../primitives/OverlayPortal.tsx";
import { APP_GLOBAL_SLICE_ID, useIsSliceEnabled } from "./ReactPanelRegistry.ts";

const _blockStoreAdapter = {
    getSnapshot: () => AppSessions_BlockStore.getSnapshot(),
    subscribe: (listener: AppSessions_BlockStore.BlockStoreListener) => AppSessions_BlockStore.subscribe(listener),
};

export function BlockOverlay() {
    const isEnabled = useIsSliceEnabled(APP_GLOBAL_SLICE_ID);
    const snapshot = useExternalStoreSelector(_blockStoreAdapter, s => s);
    const activeEntry = snapshot.activeEntry;
    const isActive = isEnabled && snapshot.isBlocked && (activeEntry != null);

    useModalBlocker(isActive);

    if (!isActive || (activeEntry == null)) {
        return null;
    }

    return (
        <OverlayPortal>
            <div
                data-tw-overlay="block"
                role="alertdialog"
                aria-modal="true"
                aria-busy="true"
                aria-label={activeEntry.title || activeEntry.content}
                onPointerDown={stopCanvasPointerEvent}
                onPointerUp={stopCanvasPointerEvent}
                onMouseDown={stopCanvasMouseEvent}
                onMouseUp={stopCanvasMouseEvent}
                onClick={stopCanvasMouseEvent}
                onWheel={stopCanvasWheelEvent}
                className="tw-react-root pointer-events-auto fixed inset-0 z-40 flex touch-none items-center justify-center bg-surface-scrim p-4"
            >
                <div className="flex w-full max-w-sm flex-col items-center gap-3 rounded-panel border border-border-strong bg-surface-3 px-6 py-5 text-center shadow-2xl">
                    <Spinner size="lg" label={activeEntry.title || activeEntry.content} />
                    {activeEntry.title.length > 0 && (
                        <h2 className="text-base font-semibold leading-snug text-text-primary">
                            {activeEntry.title}
                        </h2>
                    )}
                    {activeEntry.content.length > 0 && (
                        <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-text-secondary">
                            {activeEntry.content}
                        </p>
                    )}
                </div>
            </div>
        </OverlayPortal>
    );
}
