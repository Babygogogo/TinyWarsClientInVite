import {
    AuxiliaryTypes_ExternalStore,
    UiBridges_PanelOverrideRegistry,
} from "../../../internal.ts";

export const LOBBY_SLICE_ID = "lobby";

export const LOBBY_OVERRIDE_PANEL_IDS = [
    "LobbyStartPanel",
] as const;

export interface LobbySliceSnapshot {
    readonly quickJumpOpen: boolean;
    readonly revision: number;
}

export type LobbySliceListener = AuxiliaryTypes_ExternalStore.StoreListener<LobbySliceSnapshot>;

const _INITIAL_SNAPSHOT: LobbySliceSnapshot = Object.freeze({
    quickJumpOpen: false,
    revision: 0,
});

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<LobbySliceSnapshot>(_INITIAL_SNAPSHOT);

let _quickJumpNotifyClosed: (() => void) | null = null;

function _consumeQuickJumpNotify(): void {
    const cb = _quickJumpNotifyClosed;
    _quickJumpNotifyClosed = null;
    cb?.();
}

function _setQuickJumpOpen(open: boolean): void {
    _store.update(prev => {
        if (prev.quickJumpOpen === open) {
            return prev;
        }
        return Object.freeze({
            quickJumpOpen: open,
            revision: prev.revision + 1,
        });
    });
}

export function getLobbySliceSnapshot(): LobbySliceSnapshot {
    return _store.getSnapshot();
}

export function subscribeLobbySlice(listener: LobbySliceListener): () => void {
    return _store.subscribe(listener);
}

export function openQuickJump(notifyClosed?: () => void): void {
    _consumeQuickJumpNotify();
    _quickJumpNotifyClosed = notifyClosed ?? null;
    _setQuickJumpOpen(true);
}

export function closeQuickJump(silently = false): void {
    _setQuickJumpOpen(false);
    if (silently) {
        _quickJumpNotifyClosed = null;
        return;
    }
    _consumeQuickJumpNotify();
}

export function resetLobbySliceStoreForTest(): void {
    _quickJumpNotifyClosed = null;
    _store.reset(true);
}

export function installLobbySlice(): () => void {
    const unregisters: Array<() => void> = [];

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerReactRoute("Lobby", {
            sliceId: LOBBY_SLICE_ID,
        }),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerReactRoute("LobbyMenu", {
            sliceId: LOBBY_SLICE_ID,
        }),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "LobbyStartPanel",
            {
                open: (_openData, context) => {
                    openQuickJump(() => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeQuickJump(true);
                },
            },
            { sliceId: LOBBY_SLICE_ID },
        ),
    );

    let wasDisabled = UiBridges_PanelOverrideRegistry.isSliceDisabled(LOBBY_SLICE_ID);
    unregisters.push(
        UiBridges_PanelOverrideRegistry.subscribe(() => {
            const isDisabled = UiBridges_PanelOverrideRegistry.isSliceDisabled(LOBBY_SLICE_ID);
            if (isDisabled && !wasDisabled) {
                closeQuickJump(false);
            }
            wasDisabled = isDisabled;
        }),
    );

    let isUninstalled = false;
    return () => {
        if (isUninstalled) {
            return;
        }
        isUninstalled = true;
        closeQuickJump(false);
        while (unregisters.length > 0) {
            unregisters.pop()?.();
        }
    };
}
