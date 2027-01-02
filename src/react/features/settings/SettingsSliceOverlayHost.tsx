import { useEffect } from "react";
import { AppSessions_UserSettingsController } from "../../../internal.ts";
import { useIsSliceEnabled } from "../../bridge/ReactPanelRegistry.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { AvatarPickerModal } from "./AvatarPickerModal.tsx";
import { ChangeNicknameModal } from "./ChangeNicknameModal.tsx";
import { ChangePasswordModal } from "./ChangePasswordModal.tsx";
import { ChooseSingleBgmModal } from "./ChooseSingleBgmModal.tsx";
import { CoBgmSettingsModal } from "./CoBgmSettingsModal.tsx";
import { CompactSoundSettingsModal } from "./CompactSoundSettingsModal.tsx";
import { DiscordSettingsModal } from "./DiscordSettingsModal.tsx";
import { EmailSettingsModal } from "./EmailSettingsModal.tsx";
import { MedalPickerModal } from "./MedalPickerModal.tsx";
import { OpacitySettingsModal } from "./OpacitySettingsModal.tsx";
import { SceneBgmSettingsModal } from "./SceneBgmSettingsModal.tsx";
import { SettingsOverlay } from "./SettingsOverlay.tsx";
import {
    SETTINGS_SLICE_ID,
    closeAvatarPickerModal,
    closeChangeNicknameModal,
    closeChangePasswordModal,
    closeChooseSingleBgmModal,
    closeCoBgmSettingsModal,
    closeCompactSoundModal,
    closeDiscordSettingsModal,
    closeEmailSettingsModal,
    closeMedalPickerModal,
    closeOpacitySettingsModal,
    closeSceneBgmSettingsModal,
    closeSettingsModal,
    getSettingsSliceSnapshot,
    subscribeSettingsSlice,
} from "./settingsSliceStore.ts";

const _settingsSliceAdapter = {
    getSnapshot: getSettingsSliceSnapshot,
    subscribe: subscribeSettingsSlice,
};

export function SettingsSliceOverlayHost() {
    const isEnabled = useIsSliceEnabled(SETTINGS_SLICE_ID);
    const snapshot = useExternalStoreSelector(_settingsSliceAdapter, s => s);

    useEffect(() => {
        if (!isEnabled && AppSessions_UserSettingsController.getSnapshot().isOpacityPreviewActive) {
            AppSessions_UserSettingsController.revertOpacityPreview();
        }
    }, [isEnabled]);

    if (!isEnabled) {
        return null;
    }

    return (
        <>
            {snapshot.settingsOpen && !snapshot.opacityModalOpen && (
                <SettingsOverlay
                    open
                    activeTab={snapshot.activeTab}
                    highlightSection={snapshot.highlightSection}
                    onClose={() => closeSettingsModal(false)}
                />
            )}
            {snapshot.emailModalOpen && (
                <EmailSettingsModal
                    open
                    onClose={() => closeEmailSettingsModal(false)}
                />
            )}
            {snapshot.discordModalOpen && (
                <DiscordSettingsModal
                    open
                    onClose={() => closeDiscordSettingsModal(false)}
                />
            )}
            {snapshot.sceneBgmModalOpen && (
                <SceneBgmSettingsModal
                    open
                    gameConfig={snapshot.sceneBgmGameConfig}
                    onClose={() => closeSceneBgmSettingsModal(false)}
                />
            )}
            {snapshot.coBgmModalOpen && (
                <CoBgmSettingsModal
                    open
                    gameConfig={snapshot.coBgmGameConfig}
                    onClose={() => closeCoBgmSettingsModal(false)}
                />
            )}
            {snapshot.opacityModalOpen && (
                <OpacitySettingsModal
                    open
                    onClose={(reason, options) => {
                        closeOpacitySettingsModal(false, { skipRevert: options?.committed === true });
                        if ((reason === "routeChanged") || (reason === "loginReset")) {
                            closeSettingsModal(false);
                        }
                    }}
                />
            )}
            {snapshot.compactSoundOpen && (
                <CompactSoundSettingsModal
                    open
                    onClose={() => closeCompactSoundModal(false)}
                />
            )}
            {snapshot.avatarModalOpen && (
                <AvatarPickerModal
                    open
                    onClose={() => closeAvatarPickerModal(false)}
                />
            )}
            {snapshot.medalModalOpen && (
                <MedalPickerModal
                    open
                    onClose={() => closeMedalPickerModal(false)}
                />
            )}
            {snapshot.nicknameModalOpen && (
                <ChangeNicknameModal
                    open
                    onClose={() => closeChangeNicknameModal(false)}
                />
            )}
            {snapshot.passwordModalOpen && (
                <ChangePasswordModal
                    open
                    onClose={() => closeChangePasswordModal(false)}
                />
            )}
            {snapshot.chooseBgmRequest != null && (
                <ChooseSingleBgmModal
                    request={snapshot.chooseBgmRequest}
                    onClose={() => closeChooseSingleBgmModal(false)}
                />
            )}
        </>
    );
}
