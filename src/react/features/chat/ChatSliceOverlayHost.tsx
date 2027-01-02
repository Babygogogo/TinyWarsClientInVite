import { Chat_Provider } from "../../../internal.ts";
import { useIsSliceEnabled } from "../../bridge/ReactPanelRegistry.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { ChatCommandActionSheet } from "./ChatCommandPopover.tsx";
import { ChatOverlay } from "./ChatOverlay.tsx";
import {
    CHAT_SLICE_ID,
    closeChatCommandPanel,
    closeChatPanel,
    getChatSliceSnapshot,
    subscribeChatSlice,
} from "./chatSliceStore.ts";

const _chatSliceAdapter = {
    getSnapshot: getChatSliceSnapshot,
    subscribe: subscribeChatSlice,
};

export function ChatSliceOverlayHost() {
    const isEnabled = useIsSliceEnabled(CHAT_SLICE_ID);
    const snapshot = useExternalStoreSelector(_chatSliceAdapter, s => s);

    if (!isEnabled) {
        return null;
    }

    const commandFallbackContent = snapshot.commandRequest != null
        ? (Chat_Provider.getMessage(snapshot.commandRequest.messageId)?.getContent() ?? undefined)
        : undefined;

    return (
        <>
            {snapshot.chatOpen && (
                <ChatOverlay
                    open
                    initialTarget={snapshot.initialTarget}
                    openNonce={snapshot.openNonce}
                    onClose={() => closeChatPanel(false)}
                />
            )}
            {snapshot.commandRequest != null && (
                <ChatCommandActionSheet
                    request={snapshot.commandRequest}
                    fallbackContent={commandFallbackContent}
                    onClose={() => closeChatCommandPanel(false)}
                />
            )}
        </>
    );
}
