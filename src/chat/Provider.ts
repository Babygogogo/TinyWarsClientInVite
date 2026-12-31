import {
    Chat_Constants,
    Chat_Store,
    Logger,
    UiBridges_AppUiBridge,
    Users_Model,
} from "../internal.ts";
import { ChatMessage } from "../proto/schema/CommonProto/Chat/ChatMessage.ts";
import type { ChatReadProgress } from "../proto/schema/CommonProto/Chat/ChatReadProgress.ts";

type MessageDict                    = Map<number, ChatMessage[]>;
let _cachedMessagesRef              : Chat_Store.ChatMessagesByCategoryMap | null = null;
let _cachedLegacyAllMessageDict     : Map<Chat_Constants.ToCategoryId, MessageDict> = new Map();
let _cachedLegacyMessageById        : Map<number, ChatMessage> = new Map();
let _timestampForNextSetAllMessages = 0;

function _ensureLegacyMessageCache(): void {
    const messagesByCategory = Chat_Store.getSnapshot().messagesByCategory;
    if (_cachedMessagesRef === messagesByCategory) {
        return;
    }

    _cachedMessagesRef = messagesByCategory;
    const nextAllDict = new Map<Chat_Constants.ToCategoryId, MessageDict>();
    const nextById = new Map<number, ChatMessage>();

    for (const [toCategory, targetMap] of messagesByCategory) {
        const legacyTargetMap: MessageDict = new Map();
        for (const [toTarget, snapshots] of targetMap) {
            const msgList = snapshots.map((snap) => {
                const msg = ChatMessage.fromJson({
                    messageId  : snap.messageId,
                    fromUserId : snap.fromUserId,
                    toCategory : snap.toCategory,
                    toTarget   : snap.toTarget,
                    content    : snap.content,
                    timestamp  : snap.timestamp,
                });
                nextById.set(snap.messageId, msg);
                return msg;
            });
            legacyTargetMap.set(toTarget, msgList);
        }
        nextAllDict.set(toCategory, legacyTargetMap);
    }

    _cachedLegacyAllMessageDict = nextAllDict;
    _cachedLegacyMessageById = nextById;
}

function _toMessageBucketEntry(msg: ChatMessage): (Chat_Store.ChatMessageBucketEntry & { readonly isSentBySelf: boolean }) | null {
    const fromUserId = msg.getFromUserId();
    if (fromUserId == null) {
        Logger.warn(`ChatModel.updateOnAddMessage() invalid msg!`, msg);
        return null;
    }

    const msgToCategory = msg.getToCategory() as Chat_Constants.ToCategoryId;
    const msgToTarget   = msg.getToTarget();
    const isSentBySelf  = Users_Model.getSelfUserId() === fromUserId;
    let bucketTarget: number;

    if (
        (msgToCategory === Chat_Constants.ToCategoryId.PublicChannel)
        || (msgToCategory === Chat_Constants.ToCategoryId.WarAndTeam)
        || (msgToCategory === Chat_Constants.ToCategoryId.WarAndSelf)
        || (msgToCategory === Chat_Constants.ToCategoryId.McrRoom)
        || (msgToCategory === Chat_Constants.ToCategoryId.MfrRoom)
        || (msgToCategory === Chat_Constants.ToCategoryId.CcrRoom)
        || (msgToCategory === Chat_Constants.ToCategoryId.MapReview)
    ) {
        bucketTarget = msgToTarget;
    } else if (msgToCategory === Chat_Constants.ToCategoryId.Private) {
        bucketTarget = isSentBySelf ? msgToTarget : fromUserId;
    } else {
        Logger.warn(`ChatModel.updateOnAddMessage() invalid msg!`, msg);
        return null;
    }

    return {
        toCategory   : msgToCategory,
        bucketTarget : bucketTarget,
        isSentBySelf : isSentBySelf,
        message      : {
            messageId  : msg.getMessageId(),
            fromUserId : fromUserId,
            toCategory : msgToCategory,
            toTarget   : msgToTarget,
            content    : msg.getContent() ?? "",
            timestamp  : msg.getTimestamp(),
        },
    };
}

function _toBucketEntries(msgList: ChatMessage[]): Chat_Store.ChatMessageBucketEntry[] {
    const entries: Chat_Store.ChatMessageBucketEntry[] = [];
    for (const msg of msgList || []) {
        const entry = _toMessageBucketEntry(msg);
        if (entry != null) {
            entries.push({
                toCategory   : entry.toCategory,
                bucketTarget : entry.bucketTarget,
                message      : entry.message,
            });
        }
    }
    return entries;
}

export function setAllMessages(
    msgList  : ChatMessage[],
    options? : { readonly watermarkMessageId?: number },
): void {
    Chat_Store.setAllMessages(_toBucketEntries(msgList), {
        syncedUserId       : Users_Model.getSelfUserId() ?? null,
        watermarkMessageId : options?.watermarkMessageId,
    });
}

export function applyIncrementalMessages(
    msgList          : ChatMessage[],
    activeMessageIds : readonly number[],
    sinceMessageId   : number,
): readonly number[] {
    const nextSnapshot = Chat_Store.applyIncrementalSync({
        entries          : _toBucketEntries(msgList),
        activeMessageIds : activeMessageIds,
        sinceMessageId   : sinceMessageId,
        syncedUserId     : Users_Model.getSelfUserId() ?? null,
    });
    return Chat_Store.selectMissingMessageIds(nextSnapshot, activeMessageIds);
}

export function getMessage(messageId: number): ChatMessage | null {
    _ensureLegacyMessageCache();
    return _cachedLegacyMessageById.get(messageId) ?? null;
}

export function setTimestampForNextReqAllMessages(timestamp: number): void {
    _timestampForNextSetAllMessages = timestamp;
}
export function getTimestampForNextReqAllMessages(): number {
    return _timestampForNextSetAllMessages;
}
export function resetRefreshCooldown(): void {
    _timestampForNextSetAllMessages = 0;
}

export function updateOnAddMessage(msg: ChatMessage, showFloatText: boolean): void {
    const entry = _toMessageBucketEntry(msg);
    if (entry == null) {
        return;
    }

    Chat_Store.addMessage(entry.toCategory, entry.bucketTarget, entry.message);

    const { toCategory, isSentBySelf, message } = entry;
    if (
        (toCategory === Chat_Constants.ToCategoryId.WarAndTeam)
        || (toCategory === Chat_Constants.ToCategoryId.Private)
        || (toCategory === Chat_Constants.ToCategoryId.McrRoom)
        || (toCategory === Chat_Constants.ToCategoryId.MfrRoom)
        || (toCategory === Chat_Constants.ToCategoryId.CcrRoom)
        || (toCategory === Chat_Constants.ToCategoryId.MapReview)
    ) {
        if ((!isSentBySelf) && showFloatText && (!UiBridges_AppUiBridge.isChatPanelOpen())) {
            const msgContent = msg.getContent();
            Users_Model.getUserNickname(message.fromUserId).then(name => UiBridges_AppUiBridge.showToast(`💬${name}: ${msgContent}`));
        }
    }
}

export function updateOnDeleteMessage(messageId: number): void {
    Chat_Store.deleteMessage(messageId);
}

export function getMessagesForCategory(toCategory: Chat_Constants.ToCategoryId): MessageDict {
    _ensureLegacyMessageCache();
    return _cachedLegacyAllMessageDict.get(toCategory) ?? new Map();
}
export function getLatestMessageTimestamp(toCategory: Chat_Constants.ToCategoryId, toTarget: number): number {
    return Chat_Store.selectLatestMessageTimestamp(Chat_Store.getSnapshot(), toCategory, toTarget);
}

export function resetAllReadProgress(list: ChatReadProgress[]): void {
    Chat_Store.resetAllReadProgress((list || []).map(p => ({
        toCategory : p.getToCategory() as Chat_Constants.ToCategoryId,
        toTarget   : p.getToTarget(),
        timestamp  : p.getTimestamp(),
    })));
}
export function setReadProgress(progress: ChatReadProgress): void {
    Chat_Store.setReadProgress({
        toCategory : progress.getToCategory() as Chat_Constants.ToCategoryId,
        toTarget   : progress.getToTarget(),
        timestamp  : progress.getTimestamp(),
    });
}
export function getReadProgressTimestamp(toCategory: Chat_Constants.ToCategoryId, toTarget: number): number {
    return Chat_Store.selectReadProgressTimestamp(Chat_Store.getSnapshot(), toCategory, toTarget);
}

function _getBlockingUserIdSet(): ReadonlySet<number> | null {
    const blockingUserIdArray = Users_Model.getSelfInfo?.()?.getUserRelationInfo?.()?.getBlockingUserIdArray?.();
    if ((blockingUserIdArray == null) || (blockingUserIdArray.length === 0)) {
        return null;
    }
    return new Set(blockingUserIdArray);
}

export function checkHasUnreadMessage(): boolean {
    return Chat_Store.selectHasAnyUnread(Chat_Store.getSnapshot(), _getBlockingUserIdSet());
}
export function checkHasUnreadMessageForTarget(toCategory: Chat_Constants.ToCategoryId, toTarget: number): boolean {
    return Chat_Store.selectHasUnreadForTarget(Chat_Store.getSnapshot(), toCategory, toTarget, _getBlockingUserIdSet());
}
export function checkHasUnreadMessageForMainCategory(mainCategory: Chat_Constants.MainCategoryId): boolean {
    return Chat_Store.selectHasUnreadForMainCategory(
        Chat_Store.getSnapshot(),
        new Set(Users_Model.getFollowingUserIdArray() ?? []),
        mainCategory,
        _getBlockingUserIdSet(),
    );
}
