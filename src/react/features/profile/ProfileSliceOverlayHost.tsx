import { useIsSliceEnabled } from "../../bridge/ReactPanelRegistry.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { ChangeLogModal } from "./ChangeLogModal.tsx";
import { ChangeVersionModal } from "./ChangeVersionModal.tsx";
import { CoBrowserModal } from "./CoBrowserModal.tsx";
import { CoInfoModal } from "./CoInfoModal.tsx";
import { CoStatisticsModal } from "./CoStatisticsModal.tsx";
import { DamageChartModal } from "./DamageChartModal.tsx";
import { GameChartMenuModal } from "./GameChartMenuModal.tsx";
import {
    PROFILE_SLICE_ID,
    closeChangeLogModal,
    closeChangeVersionModal,
    closeChooseCoCategoryModal,
    closeCoInfoModal,
    closeCoStatisticsModal,
    closeDamageChartModal,
    closeGameChartMenuModal,
    closeOnlineUsersModal,
    closeSearchSingleUserModal,
    closeServerStatusModal,
    closeShowCoIdModal,
    closeTileChartModal,
    closeTutorialModal,
    closeUserMpwStatsModal,
    closeUserProfileModal,
    closeUserSetRelationModal,
    closeUserWarHistoryModal,
    getProfileSliceSnapshot,
    subscribeProfileSlice,
} from "./profileSliceStore.ts";
import { SearchSingleUserModal } from "./SearchSingleUserModal.tsx";
import { ServerStatusModal } from "./ServerStatusModal.tsx";
import { TileChartModal } from "./TileChartModal.tsx";
import { TutorialModal } from "./TutorialModal.tsx";
import { UserMpwStatisticsModal } from "./UserMpwStatisticsModal.tsx";
import { UserOnlineUsersModal } from "./UserOnlineUsersModal.tsx";
import { UserProfileModal } from "./UserProfileModal.tsx";
import { UserSetRelationModal } from "./UserSetRelationModal.tsx";
import { UserWarHistoryModal } from "./UserWarHistoryModal.tsx";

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
            {/* z-[31] */}
            {snapshot.changeVersionOpen && (
                <ChangeVersionModal
                    open
                    onClose={() => closeChangeVersionModal(false)}
                />
            )}
            {snapshot.gameChartMenuOpen && (
                <GameChartMenuModal
                    open
                    onClose={() => closeGameChartMenuModal(false)}
                />
            )}

            {/* z-[32] */}
            {snapshot.damageChartGameConfig != null && (
                <DamageChartModal
                    open
                    gameConfig={snapshot.damageChartGameConfig}
                    onClose={() => closeDamageChartModal(false)}
                />
            )}
            {snapshot.tileChartGameConfig != null && (
                <TileChartModal
                    open
                    gameConfig={snapshot.tileChartGameConfig}
                    onClose={() => closeTileChartModal(false)}
                />
            )}
            {snapshot.showCoIdRequest != null && (
                <CoBrowserModal
                    open
                    mode="browse"
                    data={snapshot.showCoIdRequest}
                    onClose={() => closeShowCoIdModal(false)}
                />
            )}
            {snapshot.coStatisticsRequest != null && (
                <CoStatisticsModal
                    open
                    request={snapshot.coStatisticsRequest}
                    onClose={() => closeCoStatisticsModal(false)}
                />
            )}
            {snapshot.onlineUsersOpen && (
                <UserOnlineUsersModal
                    open
                    onClose={() => closeOnlineUsersModal(false)}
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

            {/* z-[33] */}
            {snapshot.coInfoRequest != null && (
                <CoInfoModal
                    open
                    request={snapshot.coInfoRequest}
                    onClose={() => closeCoInfoModal(false)}
                />
            )}
            {snapshot.chooseCoCategoryRequest != null && (
                <CoBrowserModal
                    open
                    mode="chooseCategory"
                    data={snapshot.chooseCoCategoryRequest}
                    onClose={() => closeChooseCoCategoryModal(false)}
                />
            )}
            {snapshot.searchSingleUserRequest != null && (
                <SearchSingleUserModal
                    open
                    request={snapshot.searchSingleUserRequest}
                    onClose={() => closeSearchSingleUserModal(false)}
                />
            )}

            {/* z-[34] — UserProfileModal first, then sub-modals */}
            {snapshot.userProfileUserId != null && (
                <UserProfileModal
                    open
                    userId={snapshot.userProfileUserId}
                    onClose={() => closeUserProfileModal(false)}
                />
            )}
            {snapshot.userMpwStatsUserId != null && (
                <UserMpwStatisticsModal
                    open
                    userId={snapshot.userMpwStatsUserId}
                    onClose={() => closeUserMpwStatsModal(false)}
                />
            )}
            {snapshot.userWarHistoryRequest != null && (
                <UserWarHistoryModal
                    open
                    userId={snapshot.userWarHistoryRequest.userId}
                    initialHistoryType={snapshot.userWarHistoryRequest.historyType}
                    onClose={() => closeUserWarHistoryModal(false)}
                />
            )}
            {snapshot.userSetRelationUserId != null && (
                <UserSetRelationModal
                    open
                    userId={snapshot.userSetRelationUserId}
                    onClose={() => closeUserSetRelationModal(false)}
                />
            )}
        </>
    );
}
