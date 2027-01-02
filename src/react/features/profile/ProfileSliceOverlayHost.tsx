import { useIsSliceEnabled } from "../../bridge/ReactPanelRegistry.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { ChangeLogModal } from "./ChangeLogModal.tsx";
import { ChangeVersionModal } from "./ChangeVersionModal.tsx";
import {
    PROFILE_SLICE_ID,
    closeChangeLogModal,
    closeChangeVersionModal,
    closeServerStatusModal,
    closeTutorialModal,
    getProfileSliceSnapshot,
    subscribeProfileSlice,
} from "./profileSliceStore.ts";
import { ServerStatusModal } from "./ServerStatusModal.tsx";
import { TutorialModal } from "./TutorialModal.tsx";

const _profileSliceAdapter = {
    getSnapshot: getProfileSliceSnapshot,
    subscribe: subscribeProfileSlice,
};

export function ProfileSliceOverlayHost() {
    const isEnabled = useIsSliceEnabled(PROFILE_SLICE_ID);
    const snapshot = useExternalStoreSelector(_profileSliceAdapter, s => s);

    if (!isEnabled) {
        return null;
    }

    return (
        <>
            {snapshot.changeVersionOpen && (
                <ChangeVersionModal
                    open
                    onClose={() => closeChangeVersionModal(false)}
                />
            )}
            {snapshot.changeLogOpen && (
                <ChangeLogModal
                    open
                    onClose={() => closeChangeLogModal(false)}
                />
            )}
            {snapshot.tutorialOpen && (
                <TutorialModal
                    open
                    onClose={() => closeTutorialModal(false)}
                />
            )}
            {snapshot.serverStatusOpen && (
                <ServerStatusModal
                    open
                    onClose={() => closeServerStatusModal(false)}
                />
            )}
        </>
    );
}
