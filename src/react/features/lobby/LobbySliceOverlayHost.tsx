import { useIsSliceEnabled } from "../../bridge/ReactPanelRegistry.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import {
    LOBBY_SLICE_ID,
    closeQuickJump,
    getLobbySliceSnapshot,
    subscribeLobbySlice,
} from "./lobbySliceStore.ts";
import { QuickJumpOverlay } from "./QuickJumpOverlay.tsx";

const _lobbySliceAdapter = {
    getSnapshot: getLobbySliceSnapshot,
    subscribe: subscribeLobbySlice,
};

export function LobbySliceOverlayHost() {
    const isEnabled = useIsSliceEnabled(LOBBY_SLICE_ID);
    const quickJumpOpen = useExternalStoreSelector(_lobbySliceAdapter, s => s.quickJumpOpen);

    if (!isEnabled) {
        return null;
    }

    return (
        <QuickJumpOverlay
            open={quickJumpOpen}
            onClose={() => closeQuickJump(false)}
        />
    );
}
