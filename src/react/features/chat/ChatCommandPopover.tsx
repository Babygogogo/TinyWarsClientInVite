import { useState, type ReactNode } from "react";
import { Copy, MessageSquare, Trash2, UserRound } from "lucide-react";
import {
    AuxiliaryTypes_ChatToTarget,
    Chat_Gateway,
    Chat_Provider,
    Lang_TextType,
    Lang_Utils,
    UiBridges_AppUiBridge,
    Users_Model,
} from "../../../internal.ts";
import { openPanelOrLegacy } from "../../bridge/ReactPanelRegistry.ts";
import { useLang } from "../../hooks/useLang.ts";
import { BottomSheet } from "../../primitives/BottomSheet.tsx";
import { Button } from "../../primitives/Button.tsx";
import { Popover } from "../../primitives/Popover.tsx";
import type { ChatCommandOpenData } from "./chatSliceStore.ts";

export interface ChatCommandAvailability {
    readonly canViewUserInfo: boolean;
    readonly canPrivateChat: boolean;
    readonly canDelete: boolean;
}

export function getChatCommandAvailability(
    messageId: number,
    userId: number | null,
): ChatCommandAvailability {
    const selfUserId = Users_Model.getSelfUserId();
    const hasProfileUser = (userId != null) && (userId > 1000000);
    const msgFromUserId = Chat_Provider.getMessage(messageId)?.getFromUserId() ?? userId ?? 0;

    return {
        canViewUserInfo: hasProfileUser,
        canPrivateChat: hasProfileUser && (userId !== selfUserId),
        canDelete: Users_Model.getIsSelfAdmin()
            || Users_Model.getIsSelfChatManager()
            || ((selfUserId != null) && (msgFromUserId === selfUserId)),
    };
}

export async function copyChatMessageText(
    messageId: number,
    fallbackContent?: string,
): Promise<void> {
    if ((typeof navigator === "undefined") || (navigator.clipboard?.writeText == null)) {
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0275);
        return;
    }
    try {
        const text = Chat_Provider.getMessage(messageId)?.getContent() ?? fallbackContent ?? "";
        await navigator.clipboard.writeText(text);
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
    } catch {
        UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.A0275);
    }
}

function ChatCommandButtons({
    messageId,
    userId,
    fallbackContent,
    onDone,
}: {
    readonly messageId: number;
    readonly userId: number | null;
    readonly fallbackContent?: string;
    readonly onDone: () => void;
}) {
    const { t } = useLang();
    const availability = getChatCommandAvailability(messageId, userId);

    const handleCopy = (): void => {
        onDone();
        void copyChatMessageText(messageId, fallbackContent);
    };

    const handleUserInfo = (): void => {
        if (userId == null) {
            return;
        }
        onDone();
        void openPanelOrLegacy("UserPanel", { userId });
    };

    const handlePrivateChat = (): void => {
        if (userId == null) {
            return;
        }
        onDone();
        void openPanelOrLegacy("ChatPanel", {
            toTarget: new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toUserId: userId }),
        });
    };

    const handleDelete = (): void => {
        onDone();
        UiBridges_AppUiBridge.showConfirm({
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0286),
            callback: () => {
                void Chat_Gateway.reqChatDeleteMessage(messageId);
            },
        });
    };

    return (
        <div className="flex flex-col gap-1">
            <Button
                type="button"
                variant="ghost"
                size="sm"
                leftIcon={<Copy className="size-3.5" aria-hidden="true" />}
                onClick={handleCopy}
                className="w-full justify-start"
            >
                {t(Lang_TextType.TextType.B1147)}
            </Button>
            {availability.canViewUserInfo && (
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    leftIcon={<UserRound className="size-3.5" aria-hidden="true" />}
                    onClick={handleUserInfo}
                    className="w-full justify-start"
                >
                    {t(Lang_TextType.TextType.B0224)}
                </Button>
            )}
            {availability.canPrivateChat && (
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    leftIcon={<MessageSquare className="size-3.5" aria-hidden="true" />}
                    onClick={handlePrivateChat}
                    className="w-full justify-start"
                >
                    {t(Lang_TextType.TextType.B0383)}
                </Button>
            )}
            {availability.canDelete && (
                <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    leftIcon={<Trash2 className="size-3.5" aria-hidden="true" />}
                    onClick={handleDelete}
                    className="mt-0.5 w-full justify-start"
                >
                    {t(Lang_TextType.TextType.B0838)}
                </Button>
            )}
        </div>
    );
}

export interface ChatMessageActionPopoverProps {
    readonly messageId: number;
    readonly userId: number | null;
    readonly fallbackContent?: string;
    readonly trigger: ReactNode;
}

export function ChatMessageActionPopover({
    messageId,
    userId,
    fallbackContent,
    trigger,
}: ChatMessageActionPopoverProps) {
    const { t } = useLang();
    const [open, setOpen] = useState(false);

    return (
        <Popover
            open={open}
            onOpenChange={setOpen}
            side="left"
            align="start"
            panelId="ChatCommandPanel"
            title={t(Lang_TextType.TextType.B0155)}
            className="w-48 p-2"
            trigger={trigger}
        >
            <ChatCommandButtons
                messageId={messageId}
                userId={userId}
                fallbackContent={fallbackContent}
                onDone={() => setOpen(false)}
            />
        </Popover>
    );
}

export interface ChatCommandActionSheetProps {
    readonly request: ChatCommandOpenData;
    readonly fallbackContent?: string;
    readonly onClose: () => void;
}

export function ChatCommandActionSheet({
    request,
    fallbackContent,
    onClose,
}: ChatCommandActionSheetProps) {
    const { t } = useLang();

    return (
        <BottomSheet
            open
            onClose={onClose}
            panelId="ChatCommandPanel"
            scope="route"
            layer={18}
            containerClassName="z-[32]"
            title={t(Lang_TextType.TextType.B0155)}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            footer={(
                <Button type="button" variant="secondary" sfx="cancel" onClick={onClose}>
                    {t(Lang_TextType.TextType.B0204)}
                </Button>
            )}
        >
            <ChatCommandButtons
                messageId={request.messageId}
                userId={request.userId}
                fallbackContent={fallbackContent}
                onDone={onClose}
            />
        </BottomSheet>
    );
}
