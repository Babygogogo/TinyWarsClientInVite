import { useIsSliceEnabled } from "../../bridge/ReactPanelRegistry.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { ApkScreenOrientationModal } from "./ApkScreenOrientationModal.tsx";
import { CompleteAccountModal } from "./CompleteAccountModal.tsx";
import { ForgotPasswordModal } from "./ForgotPasswordModal.tsx";
import {
    LOGIN_SLICE_ID,
    closeApkOrientationModal,
    closeCompleteAccountModal,
    closeForgotPasswordModal,
    closeRegisterPanel,
    getLoginSliceSnapshot,
    subscribeLoginSlice,
} from "./loginSliceStore.ts";
import { RegisterModal } from "./RegisterModal.tsx";

const _loginSliceAdapter = {
    getSnapshot: getLoginSliceSnapshot,
    subscribe: subscribeLoginSlice,
};

export function LoginSliceModalHost() {
    const isEnabled = useIsSliceEnabled(LOGIN_SLICE_ID);
    const snapshot = useExternalStoreSelector(_loginSliceAdapter, s => s);

    if (!isEnabled) {
        return null;
    }

    return (
        <>
            <RegisterModal
                open={snapshot.registerModalOpen}
                onClose={() => closeRegisterPanel(false)}
            />
            <CompleteAccountModal
                open={snapshot.completeAccountModalOpen}
                onClose={() => closeCompleteAccountModal(false)}
            />
            <ForgotPasswordModal
                open={snapshot.forgotPasswordModalOpen}
                initialAccount={snapshot.forgotPasswordInitialAccount}
                onClose={() => closeForgotPasswordModal(false)}
            />
            <ApkScreenOrientationModal
                open={snapshot.apkOrientationModalOpen}
                onClose={closeApkOrientationModal}
            />
        </>
    );
}
