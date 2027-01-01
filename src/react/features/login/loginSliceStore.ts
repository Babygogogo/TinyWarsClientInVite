import {
    AppSessions_NavigationStore,
    AuxiliaryTypes_ExternalStore,
    UiBridges_PanelOverrideRegistry,
} from "../../../internal.ts";

export const LOGIN_SLICE_ID = "login";

export const LOGIN_OVERRIDE_PANEL_IDS = [
    "UserRegisterPanel",
    "UserCompleteAccountPanel",
    "UserSetPasswordWithEmailPanel",
] as const;

export type LoginTabId = "login" | "register" | "guest";

export interface LoginSliceSnapshot {
    readonly activeTab: LoginTabId;
    readonly registerModalOpen: boolean;
    readonly completeAccountModalOpen: boolean;
    readonly forgotPasswordModalOpen: boolean;
    readonly forgotPasswordInitialAccount: string;
    readonly apkOrientationModalOpen: boolean;
    readonly revision: number;
}

export type LoginSliceListener = AuxiliaryTypes_ExternalStore.StoreListener<LoginSliceSnapshot>;

const _INITIAL_SNAPSHOT: LoginSliceSnapshot = Object.freeze({
    activeTab: "login",
    registerModalOpen: false,
    completeAccountModalOpen: false,
    forgotPasswordModalOpen: false,
    forgotPasswordInitialAccount: "",
    apkOrientationModalOpen: false,
    revision: 0,
});

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<LoginSliceSnapshot>(_INITIAL_SNAPSHOT);

let _registerNotifyClosed: (() => void) | null = null;
let _registerTabNotifyClosed: (() => void) | null = null;
let _completeAccountNotifyClosed: (() => void) | null = null;
let _forgotPasswordNotifyClosed: (() => void) | null = null;

function _consumeNotify(callbackRef: "register" | "registerTab" | "complete" | "forgot"): void {
    let cb: (() => void) | null;
    if (callbackRef === "register") {
        cb = _registerNotifyClosed;
        _registerNotifyClosed = null;
    } else if (callbackRef === "registerTab") {
        cb = _registerTabNotifyClosed;
        _registerTabNotifyClosed = null;
    } else if (callbackRef === "complete") {
        cb = _completeAccountNotifyClosed;
        _completeAccountNotifyClosed = null;
    } else {
        cb = _forgotPasswordNotifyClosed;
        _forgotPasswordNotifyClosed = null;
    }
    cb?.();
}

function _patch(patch: Partial<Omit<LoginSliceSnapshot, "revision">>): void {
    _store.update(prev => {
        const nextActiveTab = patch.activeTab ?? prev.activeTab;
        const nextRegisterModalOpen = patch.registerModalOpen ?? prev.registerModalOpen;
        const nextCompleteAccountModalOpen = patch.completeAccountModalOpen ?? prev.completeAccountModalOpen;
        const nextForgotPasswordModalOpen = patch.forgotPasswordModalOpen ?? prev.forgotPasswordModalOpen;
        const nextForgotPasswordInitialAccount = patch.forgotPasswordInitialAccount ?? prev.forgotPasswordInitialAccount;
        const nextApkOrientationModalOpen = patch.apkOrientationModalOpen ?? prev.apkOrientationModalOpen;

        if (
            (prev.activeTab === nextActiveTab)
            && (prev.registerModalOpen === nextRegisterModalOpen)
            && (prev.completeAccountModalOpen === nextCompleteAccountModalOpen)
            && (prev.forgotPasswordModalOpen === nextForgotPasswordModalOpen)
            && (prev.forgotPasswordInitialAccount === nextForgotPasswordInitialAccount)
            && (prev.apkOrientationModalOpen === nextApkOrientationModalOpen)
        ) {
            return prev;
        }

        return Object.freeze({
            activeTab: nextActiveTab,
            registerModalOpen: nextRegisterModalOpen,
            completeAccountModalOpen: nextCompleteAccountModalOpen,
            forgotPasswordModalOpen: nextForgotPasswordModalOpen,
            forgotPasswordInitialAccount: nextForgotPasswordInitialAccount,
            apkOrientationModalOpen: nextApkOrientationModalOpen,
            revision: prev.revision + 1,
        });
    });
}

export function getLoginSliceSnapshot(): LoginSliceSnapshot {
    return _store.getSnapshot();
}

export function subscribeLoginSlice(listener: LoginSliceListener): () => void {
    return _store.subscribe(listener);
}

export function setLoginTab(tab: LoginTabId): void {
    _patch({ activeTab: tab });
    if (tab !== "register") {
        _consumeNotify("registerTab");
    }
}

export function openRegisterPanel(notifyClosed?: () => void): void {
    if (AppSessions_NavigationStore.getCurrentRoute().type === "Login") {
        _consumeNotify("registerTab");
        _registerTabNotifyClosed = notifyClosed ?? null;
        _patch({
            activeTab: "register",
            registerModalOpen: false,
        });
        return;
    }

    _consumeNotify("register");
    _registerNotifyClosed = notifyClosed ?? null;
    _patch({ registerModalOpen: true });
}

export function closeRegisterPanel(silently = false): void {
    const wasModalOpen = _store.getSnapshot().registerModalOpen;
    const wasTabTracked = _registerTabNotifyClosed != null;
    _patch({
        registerModalOpen: false,
        ...(wasTabTracked ? { activeTab: "login" } : null),
    });
    if (silently) {
        _registerNotifyClosed = null;
        _registerTabNotifyClosed = null;
        return;
    }
    if (wasModalOpen) {
        _consumeNotify("register");
    }
    if (wasTabTracked) {
        _consumeNotify("registerTab");
    }
}

export function openCompleteAccountModal(notifyClosed?: () => void): void {
    _consumeNotify("complete");
    _completeAccountNotifyClosed = notifyClosed ?? null;
    _patch({ completeAccountModalOpen: true });
}

export function closeCompleteAccountModal(silently = false): void {
    _patch({ completeAccountModalOpen: false });
    if (silently) {
        _completeAccountNotifyClosed = null;
        return;
    }
    _consumeNotify("complete");
}

export function openForgotPasswordModal(initialAccount = "", notifyClosed?: () => void): void {
    _consumeNotify("forgot");
    _forgotPasswordNotifyClosed = notifyClosed ?? null;
    _patch({
        forgotPasswordModalOpen: true,
        forgotPasswordInitialAccount: initialAccount,
    });
}

export function closeForgotPasswordModal(silently = false): void {
    _patch({ forgotPasswordModalOpen: false });
    if (silently) {
        _forgotPasswordNotifyClosed = null;
        return;
    }
    _consumeNotify("forgot");
}

export function openApkOrientationModal(): void {
    _patch({ apkOrientationModalOpen: true });
}

export function closeApkOrientationModal(): void {
    _patch({ apkOrientationModalOpen: false });
}

export function closeAllLoginModalsAndNotify(): void {
    _patch({
        activeTab: "login",
        registerModalOpen: false,
        completeAccountModalOpen: false,
        forgotPasswordModalOpen: false,
        apkOrientationModalOpen: false,
    });
    _consumeNotify("register");
    _consumeNotify("registerTab");
    _consumeNotify("complete");
    _consumeNotify("forgot");
}

export function resetLoginSliceStoreForTest(): void {
    _registerNotifyClosed = null;
    _registerTabNotifyClosed = null;
    _completeAccountNotifyClosed = null;
    _forgotPasswordNotifyClosed = null;
    _store.reset(true);
}

export function installLoginSlice(): () => void {
    const unregisters: Array<() => void> = [];
    const registerOptions: UiBridges_PanelOverrideRegistry.PanelOverrideRegisterOptions = {
        sliceId: LOGIN_SLICE_ID,
    };

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerReactRoute("Login", {
            sliceId: LOGIN_SLICE_ID,
        }),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "UserRegisterPanel",
            {
                open: (_openData, context) => {
                    openRegisterPanel(() => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeRegisterPanel(true);
                },
            },
            registerOptions,
        ),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "UserCompleteAccountPanel",
            {
                open: (_openData, context) => {
                    openCompleteAccountModal(() => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeCompleteAccountModal(true);
                },
            },
            registerOptions,
        ),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "UserSetPasswordWithEmailPanel",
            {
                open: (openData, context) => {
                    openForgotPasswordModal(openData?.account ?? "", () => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeForgotPasswordModal(true);
                },
            },
            registerOptions,
        ),
    );

    let wasDisabled = UiBridges_PanelOverrideRegistry.isSliceDisabled(LOGIN_SLICE_ID);
    const unsubRegistry = UiBridges_PanelOverrideRegistry.subscribe(() => {
        const isDisabled = UiBridges_PanelOverrideRegistry.isSliceDisabled(LOGIN_SLICE_ID);
        if (isDisabled && !wasDisabled) {
            closeAllLoginModalsAndNotify();
        }
        wasDisabled = isDisabled;
    });
    unregisters.push(unsubRegistry);

    const unsubNav = AppSessions_NavigationStore.subscribe(snapshot => {
        if ((snapshot.currentRoute.type !== "Login") && (_registerTabNotifyClosed != null)) {
            _consumeNotify("registerTab");
            _patch({ activeTab: "login" });
        }
    });
    unregisters.push(unsubNav);

    let isUninstalled = false;
    return () => {
        if (isUninstalled) {
            return;
        }
        isUninstalled = true;
        closeAllLoginModalsAndNotify();
        while (unregisters.length > 0) {
            unregisters.pop()?.();
        }
    };
}
