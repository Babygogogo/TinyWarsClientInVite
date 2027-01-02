import {
    AuxiliaryTypes_ExternalStore,
    UiBridges_PanelOverrideRegistry,
} from "../../../internal.ts";

export const PROFILE_SLICE_ID = "profile";

export const PROFILE_SYSTEM_TOOL_PANEL_IDS = [
    "CommonChangeVersionPanel",
    "ChangeLogPanel",
    "CommonTutorialPanel",
    "CommonServerStatusPanel",
] as const;

export interface ProfileSliceSnapshot {
    readonly changeVersionOpen: boolean;
    readonly changeLogOpen: boolean;
    readonly tutorialOpen: boolean;
    readonly serverStatusOpen: boolean;
    readonly revision: number;
}

export type ProfileSliceListener = AuxiliaryTypes_ExternalStore.StoreListener<ProfileSliceSnapshot>;

const _INITIAL_SNAPSHOT: ProfileSliceSnapshot = Object.freeze({
    changeVersionOpen: false,
    changeLogOpen: false,
    tutorialOpen: false,
    serverStatusOpen: false,
    revision: 0,
});

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<ProfileSliceSnapshot>(_INITIAL_SNAPSHOT);

type NotifyKey =
    | "changeVersion"
    | "changeLog"
    | "tutorial"
    | "serverStatus";

const _notifyCallbacks = new Map<NotifyKey, () => void>();

function _consumeNotify(key: NotifyKey): void {
    const cb = _notifyCallbacks.get(key);
    if (cb != null) {
        _notifyCallbacks.delete(key);
        cb();
    }
}

function _setNotify(key: NotifyKey, cb?: () => void): void {
    _consumeNotify(key);
    if (cb != null) {
        _notifyCallbacks.set(key, cb);
    }
}

function _clearNotify(key: NotifyKey): void {
    _notifyCallbacks.delete(key);
}

function _patch(patch: Partial<Omit<ProfileSliceSnapshot, "revision">>): void {
    _store.update(prev => {
        const nextChangeVersion = patch.changeVersionOpen ?? prev.changeVersionOpen;
        const nextChangeLog = patch.changeLogOpen ?? prev.changeLogOpen;
        const nextTutorial = patch.tutorialOpen ?? prev.tutorialOpen;
        const nextServerStatus = patch.serverStatusOpen ?? prev.serverStatusOpen;

        if (
            (prev.changeVersionOpen === nextChangeVersion)
            && (prev.changeLogOpen === nextChangeLog)
            && (prev.tutorialOpen === nextTutorial)
            && (prev.serverStatusOpen === nextServerStatus)
        ) {
            return prev;
        }

        return Object.freeze({
            changeVersionOpen: nextChangeVersion,
            changeLogOpen: nextChangeLog,
            tutorialOpen: nextTutorial,
            serverStatusOpen: nextServerStatus,
            revision: prev.revision + 1,
        });
    });
}

export function getProfileSliceSnapshot(): ProfileSliceSnapshot {
    return _store.getSnapshot();
}

export function subscribeProfileSlice(listener: ProfileSliceListener): () => void {
    return _store.subscribe(listener);
}

export function openChangeVersionModal(notifyClosed?: () => void): void {
    _setNotify("changeVersion", notifyClosed);
    _patch({ changeVersionOpen: true });
}

export function closeChangeVersionModal(silently = false): void {
    _patch({ changeVersionOpen: false });
    if (silently) {
        _clearNotify("changeVersion");
        return;
    }
    _consumeNotify("changeVersion");
}

export function openChangeLogModal(notifyClosed?: () => void): void {
    _setNotify("changeLog", notifyClosed);
    _patch({ changeLogOpen: true });
}

export function closeChangeLogModal(silently = false): void {
    _patch({ changeLogOpen: false });
    if (silently) {
        _clearNotify("changeLog");
        return;
    }
    _consumeNotify("changeLog");
}

export function openTutorialModal(notifyClosed?: () => void): void {
    _setNotify("tutorial", notifyClosed);
    _patch({ tutorialOpen: true });
}

export function closeTutorialModal(silently = false): void {
    _patch({ tutorialOpen: false });
    if (silently) {
        _clearNotify("tutorial");
        return;
    }
    _consumeNotify("tutorial");
}

export function openServerStatusModal(notifyClosed?: () => void): void {
    _setNotify("serverStatus", notifyClosed);
    _patch({ serverStatusOpen: true });
}

export function closeServerStatusModal(silently = false): void {
    _patch({ serverStatusOpen: false });
    if (silently) {
        _clearNotify("serverStatus");
        return;
    }
    _consumeNotify("serverStatus");
}

export function resetProfileSliceStoreForTest(): void {
    _notifyCallbacks.clear();
    _store.reset(true);
}

export function installProfileSlice(): () => void {
    const unregisters: Array<() => void> = [];
    const registerOptions: UiBridges_PanelOverrideRegistry.PanelOverrideRegisterOptions = {
        sliceId: PROFILE_SLICE_ID,
    };

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "CommonChangeVersionPanel",
            {
                open: (_openData, context) => {
                    openChangeVersionModal(() => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeChangeVersionModal(true);
                },
            },
            registerOptions,
        ),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "ChangeLogPanel",
            {
                open: (_openData, context) => {
                    openChangeLogModal(() => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeChangeLogModal(true);
                },
            },
            registerOptions,
        ),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "CommonTutorialPanel",
            {
                open: (_openData, context) => {
                    openTutorialModal(() => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeTutorialModal(true);
                },
            },
            registerOptions,
        ),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "CommonServerStatusPanel",
            {
                open: (_openData, context) => {
                    openServerStatusModal(() => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeServerStatusModal(true);
                },
            },
            registerOptions,
        ),
    );

    let isUninstalled = false;
    return () => {
        if (isUninstalled) {
            return;
        }
        isUninstalled = true;
        while (unregisters.length > 0) {
            unregisters.pop()?.();
        }
    };
}
