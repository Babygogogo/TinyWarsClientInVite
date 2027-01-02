import {
    AuxiliaryTypes_ExternalStore,
    type AuxiliaryTypes_ChatToTarget,
    UiBridges_AppUiBridge,
    UiBridges_PanelOverrideRegistry,
} from "../../../internal.ts";

export const CHAT_SLICE_ID = "chat";

export const CHAT_OVERRIDE_PANEL_IDS = [
    "ChatPanel",
    "ChatCommandPanel",
] as const;

export interface ChatCommandOpenData {
    readonly userId: number | null;
    readonly messageId: number;
}

export interface ChatSliceSnapshot {
    readonly chatOpen: boolean;
    readonly initialTarget: AuxiliaryTypes_ChatToTarget.ChatToTarget | null;
    readonly openNonce: number;
    readonly commandRequest: ChatCommandOpenData | null;
    readonly revision: number;
}

export type ChatSliceListener = AuxiliaryTypes_ExternalStore.StoreListener<ChatSliceSnapshot>;

const _INITIAL_SNAPSHOT: ChatSliceSnapshot = Object.freeze({
    chatOpen: false,
    initialTarget: null,
    openNonce: 0,
    commandRequest: null,
    revision: 0,
});

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<ChatSliceSnapshot>(_INITIAL_SNAPSHOT);

type NotifyKey = "chat" | "command";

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

function _patch(patch: Partial<Omit<ChatSliceSnapshot, "revision">>): void {
    _store.update(prev => {
        const nextChatOpen = patch.chatOpen ?? prev.chatOpen;
        const nextInitialTarget = patch.initialTarget !== undefined ? patch.initialTarget : prev.initialTarget;
        const nextOpenNonce = patch.openNonce ?? prev.openNonce;
        const nextCommandRequest = patch.commandRequest !== undefined ? patch.commandRequest : prev.commandRequest;

        if (
            (prev.chatOpen === nextChatOpen)
            && (prev.initialTarget === nextInitialTarget)
            && (prev.openNonce === nextOpenNonce)
            && (prev.commandRequest === nextCommandRequest)
        ) {
            return prev;
        }

        return Object.freeze({
            chatOpen: nextChatOpen,
            initialTarget: nextInitialTarget,
            openNonce: nextOpenNonce,
            commandRequest: nextCommandRequest,
            revision: prev.revision + 1,
        });
    });
}

export function getChatSliceSnapshot(): ChatSliceSnapshot {
    return _store.getSnapshot();
}

export function subscribeChatSlice(listener: ChatSliceListener): () => void {
    return _store.subscribe(listener);
}

export function openChatPanel(
    toTarget: AuxiliaryTypes_ChatToTarget.ChatToTarget | null | undefined,
    notifyClosed?: () => void,
): void {
    _setNotify("chat", notifyClosed);
    const clonedTarget = toTarget != null ? toTarget.clone() : null;
    _patch({
        chatOpen: true,
        initialTarget: clonedTarget,
        openNonce: _store.getSnapshot().openNonce + 1,
    });
}

export function closeChatPanel(silently = false): void {
    _patch({
        chatOpen: false,
        commandRequest: null,
    });
    if (silently) {
        _clearNotify("chat");
        _clearNotify("command");
        return;
    }
    _consumeNotify("command");
    _consumeNotify("chat");
}

export function openChatCommandPanel(
    data: ChatCommandOpenData,
    notifyClosed?: () => void,
): void {
    _setNotify("command", notifyClosed);
    _patch({
        commandRequest: Object.freeze({
            userId: data.userId,
            messageId: data.messageId,
        }),
    });
}

export function closeChatCommandPanel(silently = false): void {
    _patch({ commandRequest: null });
    if (silently) {
        _clearNotify("command");
        return;
    }
    _consumeNotify("command");
}

export function resetChatSliceStoreForTest(): void {
    _notifyCallbacks.clear();
    _store.reset(true);
}

export function installChatSlice(): () => void {
    const unregisters: Array<() => void> = [];
    const registerOptions: UiBridges_PanelOverrideRegistry.PanelOverrideRegisterOptions = {
        sliceId: CHAT_SLICE_ID,
    };

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride(
            "ChatPanel",
            {
                open: (openData, context) => {
                    openChatPanel(openData?.toTarget, () => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeChatPanel(true);
                },
            },
            registerOptions,
        ),
    );

    unregisters.push(
        UiBridges_PanelOverrideRegistry.registerOverride<ChatCommandOpenData, "ChatCommandPanel">(
            "ChatCommandPanel",
            {
                open: (openData, context) => {
                    if (openData == null) {
                        context.notifyClosed();
                        return;
                    }
                    openChatCommandPanel(openData, () => {
                        context.notifyClosed();
                    });
                },
                close: () => {
                    closeChatCommandPanel(true);
                },
            },
            registerOptions,
        ),
    );

    let revokeBridgePatch: (() => void) | null = null;
    let isUninstalled = false;

    const syncBridgePatch = (): void => {
        if (isUninstalled) {
            return;
        }
        const disabled = UiBridges_PanelOverrideRegistry.isSliceDisabled(CHAT_SLICE_ID);
        if (!disabled) {
            if (revokeBridgePatch == null) {
                revokeBridgePatch = UiBridges_AppUiBridge.patchHandler({
                    isChatPanelOpen: () => getChatSliceSnapshot().chatOpen,
                });
            }
            return;
        }
        if (revokeBridgePatch != null) {
            const revoke = revokeBridgePatch;
            revokeBridgePatch = null;
            revoke();
        }
        closeChatPanel(true);
        closeChatCommandPanel(true);
    };

    syncBridgePatch();
    const unsubscribeRegistry = UiBridges_PanelOverrideRegistry.subscribe(() => {
        syncBridgePatch();
    });

    return () => {
        if (isUninstalled) {
            return;
        }
        isUninstalled = true;
        unsubscribeRegistry();
        if (revokeBridgePatch != null) {
            const revoke = revokeBridgePatch;
            revokeBridgePatch = null;
            revoke();
        }
        while (unregisters.length > 0) {
            unregisters.pop()?.();
        }
    };
}
