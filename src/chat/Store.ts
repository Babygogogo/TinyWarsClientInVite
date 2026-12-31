import {
    AppSessions_DomainReadModelRegistry,
    AuxiliaryTypes_ExternalStore,
    Chat_Constants,
    Helpers_Misc,
} from "../internal.ts";

export type ChatMessageSnapshot = Readonly<{
    messageId  : number;
    fromUserId : number;
    toCategory : Chat_Constants.ToCategoryId;
    toTarget   : number;
    content    : string;
    timestamp  : number;
}>;

export interface ChatMessageBucketEntry {
    readonly toCategory   : Chat_Constants.ToCategoryId;
    readonly bucketTarget : number;
    readonly message      : ChatMessageSnapshot;
}

export interface ChatReadProgressEntry {
    readonly toCategory : Chat_Constants.ToCategoryId;
    readonly toTarget   : number;
    readonly timestamp  : number;
}

export type ChatMessagesByTargetMap = ReadonlyMap<number, readonly ChatMessageSnapshot[]>;
export type ChatMessagesByCategoryMap = ReadonlyMap<Chat_Constants.ToCategoryId, ChatMessagesByTargetMap>;
export type ChatReadProgressByTargetMap = ReadonlyMap<number, number>;
export type ChatReadProgressByCategoryMap = ReadonlyMap<Chat_Constants.ToCategoryId, ChatReadProgressByTargetMap>;
export type ChatUnreadByTargetMap = ReadonlyMap<number, boolean>;
export type ChatUnreadByCategoryMap = ReadonlyMap<Chat_Constants.ToCategoryId, ChatUnreadByTargetMap>;

export type ChatStoreSnapshot = Readonly<{
    messagesByCategory     : ChatMessagesByCategoryMap;
    readProgressByCategory : ChatReadProgressByCategoryMap;
    unreadByCategory       : ChatUnreadByCategoryMap;
    hasAnyUnread           : boolean;
    hasSyncedMessages      : boolean;
    syncedUserId           : number | null;
    lastSyncedMessageId    : number;
    revision               : number;
}>;

export interface ChatSetAllMessagesOptions {
    readonly syncedUserId?       : number | null;
    readonly watermarkMessageId? : number;
}

export interface ChatIncrementalSyncParams {
    readonly entries          : readonly ChatMessageBucketEntry[];
    readonly activeMessageIds : readonly number[];
    readonly sinceMessageId   : number;
    readonly syncedUserId     : number | null;
}

export type ChatStoreListener = AuxiliaryTypes_ExternalStore.StoreListener<ChatStoreSnapshot>;

const _EMPTY_MESSAGES_BY_CATEGORY: ChatMessagesByCategoryMap = Object.freeze(new Map<Chat_Constants.ToCategoryId, ChatMessagesByTargetMap>());
const _EMPTY_READ_PROGRESS_BY_CATEGORY: ChatReadProgressByCategoryMap = Object.freeze(new Map<Chat_Constants.ToCategoryId, ChatReadProgressByTargetMap>());
const _EMPTY_UNREAD_BY_CATEGORY: ChatUnreadByCategoryMap = Object.freeze(new Map<Chat_Constants.ToCategoryId, ChatUnreadByTargetMap>());

const _INITIAL_SNAPSHOT: ChatStoreSnapshot = Object.freeze({
    messagesByCategory     : _EMPTY_MESSAGES_BY_CATEGORY,
    readProgressByCategory : _EMPTY_READ_PROGRESS_BY_CATEGORY,
    unreadByCategory       : _EMPTY_UNREAD_BY_CATEGORY,
    hasAnyUnread           : false,
    hasSyncedMessages      : false,
    syncedUserId           : null,
    lastSyncedMessageId    : 0,
    revision               : 0,
});

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<ChatStoreSnapshot>(_INITIAL_SNAPSHOT);

function _freezeMessage(message: ChatMessageSnapshot): ChatMessageSnapshot {
    return Object.freeze({
        messageId  : message.messageId,
        fromUserId : message.fromUserId,
        toCategory : message.toCategory,
        toTarget   : message.toTarget,
        content    : message.content,
        timestamp  : message.timestamp,
    });
}

function _insertSortedCapped(
    prevMessages : readonly ChatMessageSnapshot[] | undefined,
    newMessage   : ChatMessageSnapshot,
): readonly ChatMessageSnapshot[] {
    const maxCount = Chat_Constants.Common.HistoryMessageCount;
    if ((prevMessages == null) || (prevMessages.length === 0)) {
        return Object.freeze([_freezeMessage(newMessage)]);
    }

    for (let i = 0; i < prevMessages.length; ++i) {
        if (prevMessages[i].messageId === newMessage.messageId) {
            return prevMessages;
        }
    }

    if ((prevMessages.length >= maxCount) && (newMessage.messageId < prevMessages[0].messageId)) {
        return prevMessages;
    }

    const frozenMessage = _freezeMessage(newMessage);
    let next: ChatMessageSnapshot[];
    if (frozenMessage.messageId > prevMessages[prevMessages.length - 1].messageId) {
        next = [...prevMessages, frozenMessage];
    } else {
        let insertIndex = prevMessages.length;
        for (let i = 0; i < prevMessages.length; ++i) {
            if (prevMessages[i].messageId > frozenMessage.messageId) {
                insertIndex = i;
                break;
            }
        }
        next = prevMessages.slice();
        next.splice(insertIndex, 0, frozenMessage);
    }

    if (next.length > maxCount) {
        next = next.slice(next.length - maxCount);
    }

    return Object.freeze(next);
}

function _normalizeBucketEntries(entries: readonly ChatMessageBucketEntry[]): {
    readonly messagesByCategory : ChatMessagesByCategoryMap;
    readonly maxMessageId       : number;
} {
    const maxCount = Chat_Constants.Common.HistoryMessageCount;
    const mutableByCategory = new Map<Chat_Constants.ToCategoryId, Map<number, Map<number, ChatMessageSnapshot>>>();
    let maxMessageId = 0;

    for (let i = 0; i < entries.length; ++i) {
        const entry = entries[i];
        if (entry.message.messageId > maxMessageId) {
            maxMessageId = entry.message.messageId;
        }

        let targetMap = mutableByCategory.get(entry.toCategory);
        if (targetMap == null) {
            targetMap = new Map<number, Map<number, ChatMessageSnapshot>>();
            mutableByCategory.set(entry.toCategory, targetMap);
        }
        let messageMap = targetMap.get(entry.bucketTarget);
        if (messageMap == null) {
            messageMap = new Map<number, ChatMessageSnapshot>();
            targetMap.set(entry.bucketTarget, messageMap);
        }
        messageMap.set(entry.message.messageId, _freezeMessage(entry.message));
    }

    const nextByCategory = new Map<Chat_Constants.ToCategoryId, ChatMessagesByTargetMap>();
    for (const [toCategory, targetMap] of mutableByCategory) {
        const frozenTargetMap = new Map<number, readonly ChatMessageSnapshot[]>();
        for (const [toTarget, messageMap] of targetMap) {
            let sorted = Array.from(messageMap.values()).sort((a, b) => a.messageId - b.messageId);
            if (sorted.length > maxCount) {
                sorted = sorted.slice(sorted.length - maxCount);
            }
            frozenTargetMap.set(toTarget, Object.freeze(sorted));
        }
        nextByCategory.set(toCategory, Object.freeze(frozenTargetMap));
    }

    return {
        messagesByCategory : nextByCategory.size === 0 ? _EMPTY_MESSAGES_BY_CATEGORY : Object.freeze(nextByCategory),
        maxMessageId       : maxMessageId,
    };
}

function _computeUnreadState(
    messagesByCategory     : ChatMessagesByCategoryMap,
    readProgressByCategory : ChatReadProgressByCategoryMap,
): {
    readonly unreadByCategory : ChatUnreadByCategoryMap;
    readonly hasAnyUnread     : boolean;
} {
    const unreadByCategory = new Map<Chat_Constants.ToCategoryId, ChatUnreadByTargetMap>();
    let hasAnyUnread = false;

    for (const [toCategory, targetMap] of messagesByCategory) {
        const progressMap = readProgressByCategory.get(toCategory);
        const unreadTargetMap = new Map<number, boolean>();
        let hasCategoryEntries = false;

        for (const [toTarget, messages] of targetMap) {
            if (messages.length === 0) {
                continue;
            }
            const latestTimestamp = messages[messages.length - 1].timestamp;
            const readTimestamp = progressMap?.get(toTarget) ?? 0;
            const isUnread = readTimestamp < latestTimestamp;
            unreadTargetMap.set(toTarget, isUnread);
            hasCategoryEntries = true;
            if (isUnread) {
                hasAnyUnread = true;
            }
        }

        if (hasCategoryEntries) {
            unreadByCategory.set(toCategory, Object.freeze(unreadTargetMap));
        }
    }

    return {
        unreadByCategory : unreadByCategory.size === 0 ? _EMPTY_UNREAD_BY_CATEGORY : Object.freeze(unreadByCategory),
        hasAnyUnread     : hasAnyUnread,
    };
}

export function getSnapshot(): ChatStoreSnapshot {
    return _store.getSnapshot();
}

export function subscribe(listener: ChatStoreListener): () => void {
    return _store.subscribe(listener);
}

export function setAllMessages(
    entries  : readonly ChatMessageBucketEntry[],
    options? : ChatSetAllMessagesOptions,
): ChatStoreSnapshot {
    return _store.update((prev) => {
        const nextSyncedUserId = options?.syncedUserId !== undefined ? options.syncedUserId : prev.syncedUserId;
        const { messagesByCategory, maxMessageId } = _normalizeBucketEntries(entries);
        const nextLastSyncedMessageId = Math.max(0, options?.watermarkMessageId ?? 0, maxMessageId);

        if (
            (entries.length === 0)
            && (prev.messagesByCategory.size === 0)
            && prev.hasSyncedMessages
            && (nextSyncedUserId === prev.syncedUserId)
            && (nextLastSyncedMessageId === prev.lastSyncedMessageId)
        ) {
            return prev;
        }

        const { unreadByCategory, hasAnyUnread } = _computeUnreadState(messagesByCategory, prev.readProgressByCategory);

        return Object.freeze({
            messagesByCategory     : messagesByCategory,
            readProgressByCategory : prev.readProgressByCategory,
            unreadByCategory       : unreadByCategory,
            hasAnyUnread           : hasAnyUnread,
            hasSyncedMessages      : true,
            syncedUserId           : nextSyncedUserId,
            lastSyncedMessageId    : nextLastSyncedMessageId,
            revision               : prev.revision + 1,
        });
    });
}

export function addMessage(
    toCategory   : Chat_Constants.ToCategoryId,
    bucketTarget : number,
    message      : ChatMessageSnapshot,
): ChatStoreSnapshot {
    return _store.update((prev) => {
        const prevTargetMap = prev.messagesByCategory.get(toCategory);
        const prevMessages = prevTargetMap?.get(bucketTarget);
        const nextMessages = _insertSortedCapped(prevMessages, message);
        const nextLastSyncedMessageId = prev.hasSyncedMessages
            ? Math.max(prev.lastSyncedMessageId, message.messageId)
            : prev.lastSyncedMessageId;

        if ((nextMessages === prevMessages) && (nextLastSyncedMessageId === prev.lastSyncedMessageId)) {
            return prev;
        }

        if (nextMessages === prevMessages) {
            return Object.freeze({
                messagesByCategory     : prev.messagesByCategory,
                readProgressByCategory : prev.readProgressByCategory,
                unreadByCategory       : prev.unreadByCategory,
                hasAnyUnread           : prev.hasAnyUnread,
                hasSyncedMessages      : prev.hasSyncedMessages,
                syncedUserId           : prev.syncedUserId,
                lastSyncedMessageId    : nextLastSyncedMessageId,
                revision               : prev.revision + 1,
            });
        }

        const nextTargetMap = new Map<number, readonly ChatMessageSnapshot[]>(prevTargetMap ?? undefined);
        nextTargetMap.set(bucketTarget, nextMessages);

        const nextByCategory = new Map<Chat_Constants.ToCategoryId, ChatMessagesByTargetMap>(prev.messagesByCategory);
        nextByCategory.set(toCategory, Object.freeze(nextTargetMap));

        const messagesByCategory = Object.freeze(nextByCategory);
        const { unreadByCategory, hasAnyUnread } = _computeUnreadState(messagesByCategory, prev.readProgressByCategory);

        return Object.freeze({
            messagesByCategory     : messagesByCategory,
            readProgressByCategory : prev.readProgressByCategory,
            unreadByCategory       : unreadByCategory,
            hasAnyUnread           : hasAnyUnread,
            hasSyncedMessages      : prev.hasSyncedMessages,
            syncedUserId           : prev.syncedUserId,
            lastSyncedMessageId    : nextLastSyncedMessageId,
            revision               : prev.revision + 1,
        });
    });
}

export function applyIncrementalSync(params: ChatIncrementalSyncParams): ChatStoreSnapshot {
    return _store.update((prev) => {
        let serverWatermark = Math.max(0, params.sinceMessageId);
        for (let i = 0; i < params.activeMessageIds.length; ++i) {
            const id = params.activeMessageIds[i];
            if (id > serverWatermark) {
                serverWatermark = id;
            }
        }
        for (let i = 0; i < params.entries.length; ++i) {
            const id = params.entries[i].message.messageId;
            if (id > serverWatermark) {
                serverWatermark = id;
            }
        }

        const activeSet = new Set<number>(params.activeMessageIds);
        let messagesChanged = false;
        const workingByCategory = new Map<Chat_Constants.ToCategoryId, ChatMessagesByTargetMap | Map<number, readonly ChatMessageSnapshot[]>>();
        const modifiedCategories = new Set<Chat_Constants.ToCategoryId>();

        // Phase A: Prune missing messages <= serverWatermark before merging incoming entries
        // so simultaneous delete + add on a 50-item bucket does not evict a surviving active message.
        for (const [toCategory, prevTargetMap] of prev.messagesByCategory) {
            let categoryChanged = false;
            const nextTargetMap = new Map<number, readonly ChatMessageSnapshot[]>();

            for (const [toTarget, prevMessages] of prevTargetMap) {
                let targetChanged = false;
                let kept: ChatMessageSnapshot[] | null = null;

                for (let i = 0; i < prevMessages.length; ++i) {
                    const msg = prevMessages[i];
                    const shouldKeep = (msg.messageId > serverWatermark) || activeSet.has(msg.messageId);
                    if (shouldKeep) {
                        if (kept != null) {
                            kept.push(msg);
                        }
                    } else {
                        if (kept == null) {
                            kept = prevMessages.slice(0, i);
                        }
                        targetChanged = true;
                    }
                }

                if (!targetChanged) {
                    nextTargetMap.set(toTarget, prevMessages);
                } else {
                    categoryChanged = true;
                    messagesChanged = true;
                    if ((kept != null) && (kept.length > 0)) {
                        nextTargetMap.set(toTarget, Object.freeze(kept));
                    }
                }
            }

            if (!categoryChanged) {
                workingByCategory.set(toCategory, prevTargetMap);
            } else {
                modifiedCategories.add(toCategory);
                if (nextTargetMap.size > 0) {
                    workingByCategory.set(toCategory, nextTargetMap);
                }
            }
        }

        // Phase B: Merge new entries sorted ascending and capped at HistoryMessageCount.
        for (let i = 0; i < params.entries.length; ++i) {
            const entry = params.entries[i];
            const existingTargetMap = workingByCategory.get(entry.toCategory);
            const prevMessages = existingTargetMap?.get(entry.bucketTarget);
            const nextMessages = _insertSortedCapped(prevMessages, entry.message);
            if (nextMessages === prevMessages) {
                continue;
            }

            messagesChanged = true;
            let mutableTargetMap: Map<number, readonly ChatMessageSnapshot[]>;
            if ((existingTargetMap != null) && modifiedCategories.has(entry.toCategory)) {
                mutableTargetMap = existingTargetMap as Map<number, readonly ChatMessageSnapshot[]>;
            } else {
                mutableTargetMap = new Map<number, readonly ChatMessageSnapshot[]>(existingTargetMap ?? undefined);
                workingByCategory.set(entry.toCategory, mutableTargetMap);
                modifiedCategories.add(entry.toCategory);
            }
            mutableTargetMap.set(entry.bucketTarget, nextMessages);
        }

        const nextHasSyncedMessages = true;
        const nextSyncedUserId = params.syncedUserId ?? prev.syncedUserId;
        const nextLastSyncedMessageId = Math.max(prev.lastSyncedMessageId, serverWatermark);

        if (
            (!messagesChanged)
            && (prev.hasSyncedMessages === nextHasSyncedMessages)
            && (prev.syncedUserId === nextSyncedUserId)
            && (prev.lastSyncedMessageId === nextLastSyncedMessageId)
        ) {
            return prev;
        }

        let messagesByCategory: ChatMessagesByCategoryMap;
        if (!messagesChanged) {
            messagesByCategory = prev.messagesByCategory;
        } else if (workingByCategory.size === 0) {
            messagesByCategory = _EMPTY_MESSAGES_BY_CATEGORY;
        } else {
            const frozenByCategory = new Map<Chat_Constants.ToCategoryId, ChatMessagesByTargetMap>();
            for (const [toCategory, targetMap] of workingByCategory) {
                if (modifiedCategories.has(toCategory)) {
                    frozenByCategory.set(toCategory, Object.freeze(targetMap as Map<number, readonly ChatMessageSnapshot[]>));
                } else {
                    frozenByCategory.set(toCategory, targetMap as ChatMessagesByTargetMap);
                }
            }
            messagesByCategory = Object.freeze(frozenByCategory);
        }

        const unreadState = messagesChanged
            ? _computeUnreadState(messagesByCategory, prev.readProgressByCategory)
            : { unreadByCategory : prev.unreadByCategory, hasAnyUnread : prev.hasAnyUnread };

        return Object.freeze({
            messagesByCategory     : messagesByCategory,
            readProgressByCategory : prev.readProgressByCategory,
            unreadByCategory       : unreadState.unreadByCategory,
            hasAnyUnread           : unreadState.hasAnyUnread,
            hasSyncedMessages      : nextHasSyncedMessages,
            syncedUserId           : nextSyncedUserId,
            lastSyncedMessageId    : nextLastSyncedMessageId,
            revision               : prev.revision + 1,
        });
    });
}

export function deleteMessage(messageId: number): ChatStoreSnapshot {
    return _store.update((prev) => {
        let didDelete = false;
        const nextByCategory = new Map<Chat_Constants.ToCategoryId, ChatMessagesByTargetMap>();

        for (const [toCategory, prevTargetMap] of prev.messagesByCategory) {
            let categoryChanged = false;
            const nextTargetMap = new Map<number, readonly ChatMessageSnapshot[]>();

            for (const [toTarget, prevMessages] of prevTargetMap) {
                const index = prevMessages.findIndex(v => v.messageId === messageId);
                if (index < 0) {
                    nextTargetMap.set(toTarget, prevMessages);
                    continue;
                }

                didDelete = true;
                categoryChanged = true;
                if (prevMessages.length > 1) {
                    const filtered = prevMessages.filter(v => v.messageId !== messageId);
                    if (filtered.length > 0) {
                        nextTargetMap.set(toTarget, Object.freeze(filtered));
                    }
                }
            }

            if (!categoryChanged) {
                nextByCategory.set(toCategory, prevTargetMap);
            } else if (nextTargetMap.size > 0) {
                nextByCategory.set(toCategory, Object.freeze(nextTargetMap));
            }
        }

        if (!didDelete) {
            return prev;
        }

        const messagesByCategory = nextByCategory.size === 0
            ? _EMPTY_MESSAGES_BY_CATEGORY
            : Object.freeze(nextByCategory);
        const { unreadByCategory, hasAnyUnread } = _computeUnreadState(messagesByCategory, prev.readProgressByCategory);

        return Object.freeze({
            messagesByCategory     : messagesByCategory,
            readProgressByCategory : prev.readProgressByCategory,
            unreadByCategory       : unreadByCategory,
            hasAnyUnread           : hasAnyUnread,
            hasSyncedMessages      : prev.hasSyncedMessages,
            syncedUserId           : prev.syncedUserId,
            lastSyncedMessageId    : prev.lastSyncedMessageId,
            revision               : prev.revision + 1,
        });
    });
}

export function resetAllReadProgress(entries: readonly ChatReadProgressEntry[]): ChatStoreSnapshot {
    return _store.update((prev) => {
        if ((entries.length === 0) && (prev.readProgressByCategory.size === 0)) {
            return prev;
        }

        const mutableByCategory = new Map<Chat_Constants.ToCategoryId, Map<number, number>>();
        for (const entry of entries) {
            let targetMap = mutableByCategory.get(entry.toCategory);
            if (targetMap == null) {
                targetMap = new Map<number, number>();
                mutableByCategory.set(entry.toCategory, targetMap);
            }
            targetMap.set(entry.toTarget, entry.timestamp);
        }

        const nextByCategory = new Map<Chat_Constants.ToCategoryId, ChatReadProgressByTargetMap>();
        for (const [toCategory, targetMap] of mutableByCategory) {
            nextByCategory.set(toCategory, Object.freeze(targetMap));
        }

        const readProgressByCategory = nextByCategory.size === 0
            ? _EMPTY_READ_PROGRESS_BY_CATEGORY
            : Object.freeze(nextByCategory);
        const { unreadByCategory, hasAnyUnread } = _computeUnreadState(prev.messagesByCategory, readProgressByCategory);

        return Object.freeze({
            messagesByCategory     : prev.messagesByCategory,
            readProgressByCategory : readProgressByCategory,
            unreadByCategory       : unreadByCategory,
            hasAnyUnread           : hasAnyUnread,
            hasSyncedMessages      : prev.hasSyncedMessages,
            syncedUserId           : prev.syncedUserId,
            lastSyncedMessageId    : prev.lastSyncedMessageId,
            revision               : prev.revision + 1,
        });
    });
}

export function setReadProgress(entry: ChatReadProgressEntry): ChatStoreSnapshot {
    return _store.update((prev) => {
        const prevTargetMap = prev.readProgressByCategory.get(entry.toCategory);
        if ((prevTargetMap != null) && prevTargetMap.has(entry.toTarget) && Object.is(prevTargetMap.get(entry.toTarget), entry.timestamp)) {
            return prev;
        }

        const nextTargetMap = new Map<number, number>(prevTargetMap ?? undefined);
        nextTargetMap.set(entry.toTarget, entry.timestamp);

        const nextByCategory = new Map<Chat_Constants.ToCategoryId, ChatReadProgressByTargetMap>(prev.readProgressByCategory);
        nextByCategory.set(entry.toCategory, Object.freeze(nextTargetMap));

        const readProgressByCategory = Object.freeze(nextByCategory);
        const { unreadByCategory, hasAnyUnread } = _computeUnreadState(prev.messagesByCategory, readProgressByCategory);

        return Object.freeze({
            messagesByCategory     : prev.messagesByCategory,
            readProgressByCategory : readProgressByCategory,
            unreadByCategory       : unreadByCategory,
            hasAnyUnread           : hasAnyUnread,
            hasSyncedMessages      : prev.hasSyncedMessages,
            syncedUserId           : prev.syncedUserId,
            lastSyncedMessageId    : prev.lastSyncedMessageId,
            revision               : prev.revision + 1,
        });
    });
}

export function clear(): ChatStoreSnapshot {
    return _store.reset(false);
}

export function reset(clearListeners = true): ChatStoreSnapshot {
    return _store.reset(clearListeners);
}

export function resetForTest(): ChatStoreSnapshot {
    return _store.reset(true);
}

export function selectMissingMessageIds(
    snapshot         : ChatStoreSnapshot,
    activeMessageIds : readonly number[],
): number[] {
    if (activeMessageIds.length === 0) {
        return [];
    }

    const localIds = new Set<number>();
    for (const [, targetMap] of snapshot.messagesByCategory) {
        for (const [, messages] of targetMap) {
            for (let i = 0; i < messages.length; ++i) {
                localIds.add(messages[i].messageId);
            }
        }
    }

    const missingSet = new Set<number>();
    for (let i = 0; i < activeMessageIds.length; ++i) {
        const id = activeMessageIds[i];
        if (!localIds.has(id)) {
            missingSet.add(id);
        }
    }

    return Array.from(missingSet).sort((a, b) => a - b);
}

export function selectMessageById(
    snapshot  : ChatStoreSnapshot,
    messageId : number,
): ChatMessageSnapshot | null {
    for (const [, targetMap] of snapshot.messagesByCategory) {
        for (const [, messages] of targetMap) {
            for (const message of messages) {
                if (message.messageId === messageId) {
                    return message;
                }
            }
        }
    }
    return null;
}

export function selectLatestMessageTimestamp(
    snapshot   : ChatStoreSnapshot,
    toCategory : Chat_Constants.ToCategoryId,
    toTarget   : number,
): number {
    const messages = snapshot.messagesByCategory.get(toCategory)?.get(toTarget);
    if ((messages == null) || (messages.length === 0)) {
        return 0;
    }
    return messages[messages.length - 1].timestamp;
}

export function selectReadProgressTimestamp(
    snapshot   : ChatStoreSnapshot,
    toCategory : Chat_Constants.ToCategoryId,
    toTarget   : number,
): number {
    return snapshot.readProgressByCategory.get(toCategory)?.get(toTarget) ?? 0;
}

function _hasUnreadForTargetWithBlocking(
    snapshot          : ChatStoreSnapshot,
    toCategory        : Chat_Constants.ToCategoryId,
    toTarget          : number,
    blockingUserIdSet : ReadonlySet<number> | null | undefined,
): boolean {
    if ((blockingUserIdSet == null) || (blockingUserIdSet.size === 0)) {
        return !!snapshot.unreadByCategory.get(toCategory)?.get(toTarget);
    }
    if ((toCategory === Chat_Constants.ToCategoryId.Private) && blockingUserIdSet.has(toTarget)) {
        return false;
    }
    const messages = snapshot.messagesByCategory.get(toCategory)?.get(toTarget);
    if ((messages == null) || (messages.length === 0)) {
        return false;
    }
    const readTimestamp = snapshot.readProgressByCategory.get(toCategory)?.get(toTarget) ?? 0;
    for (let i = messages.length - 1; i >= 0; --i) {
        const msg = messages[i];
        if (blockingUserIdSet.has(msg.fromUserId)) {
            continue;
        }
        return readTimestamp < msg.timestamp;
    }
    return false;
}

export function selectHasAnyUnread(
    snapshot           : ChatStoreSnapshot,
    blockingUserIdSet? : ReadonlySet<number> | null,
): boolean {
    if ((blockingUserIdSet == null) || (blockingUserIdSet.size === 0)) {
        return snapshot.hasAnyUnread;
    }
    if (!snapshot.hasAnyUnread) {
        return false;
    }
    for (const [toCategory, unreadTargetMap] of snapshot.unreadByCategory) {
        for (const [toTarget, isUnread] of unreadTargetMap) {
            if (isUnread && _hasUnreadForTargetWithBlocking(snapshot, toCategory, toTarget, blockingUserIdSet)) {
                return true;
            }
        }
    }
    return false;
}

export function selectHasUnreadForTarget(
    snapshot           : ChatStoreSnapshot,
    toCategory         : Chat_Constants.ToCategoryId,
    toTarget           : number,
    blockingUserIdSet? : ReadonlySet<number> | null,
): boolean {
    return _hasUnreadForTargetWithBlocking(snapshot, toCategory, toTarget, blockingUserIdSet);
}

function _selectHasUnreadForChatCategory(
    snapshot          : ChatStoreSnapshot,
    toCategory        : Chat_Constants.ToCategoryId,
    predicate         : ((toTarget: number) => boolean) | null,
    blockingUserIdSet : ReadonlySet<number> | null | undefined,
): boolean {
    const unreadTargetMap = snapshot.unreadByCategory.get(toCategory);
    if (unreadTargetMap == null) {
        return false;
    }
    for (const [toTarget, isUnread] of unreadTargetMap) {
        if (
            isUnread
            && ((predicate == null) || predicate(toTarget))
            && _hasUnreadForTargetWithBlocking(snapshot, toCategory, toTarget, blockingUserIdSet)
        ) {
            return true;
        }
    }
    return false;
}

export function selectHasUnreadForMainCategory(
    snapshot           : ChatStoreSnapshot,
    followingUserIdSet : ReadonlySet<number>,
    mainCategory       : Chat_Constants.MainCategoryId,
    blockingUserIdSet? : ReadonlySet<number> | null,
): boolean {
    if (mainCategory === Chat_Constants.MainCategoryId.PublicChannel) {
        return _selectHasUnreadForChatCategory(snapshot, Chat_Constants.ToCategoryId.PublicChannel, null, blockingUserIdSet);

    } else if (mainCategory === Chat_Constants.MainCategoryId.War) {
        return _selectHasUnreadForChatCategory(snapshot, Chat_Constants.ToCategoryId.WarAndTeam, null, blockingUserIdSet)
            || _selectHasUnreadForChatCategory(snapshot, Chat_Constants.ToCategoryId.WarAndSelf, null, blockingUserIdSet);

    } else if (mainCategory === Chat_Constants.MainCategoryId.Room) {
        return _selectHasUnreadForChatCategory(snapshot, Chat_Constants.ToCategoryId.CcrRoom, null, blockingUserIdSet)
            || _selectHasUnreadForChatCategory(snapshot, Chat_Constants.ToCategoryId.McrRoom, null, blockingUserIdSet)
            || _selectHasUnreadForChatCategory(snapshot, Chat_Constants.ToCategoryId.MfrRoom, null, blockingUserIdSet);

    } else if (mainCategory === Chat_Constants.MainCategoryId.Following) {
        return _selectHasUnreadForChatCategory(snapshot, Chat_Constants.ToCategoryId.Private, toTarget => followingUserIdSet.has(toTarget), blockingUserIdSet);

    } else if (mainCategory === Chat_Constants.MainCategoryId.Stranger) {
        return _selectHasUnreadForChatCategory(snapshot, Chat_Constants.ToCategoryId.Private, toTarget => !followingUserIdSet.has(toTarget), blockingUserIdSet);

    } else if (mainCategory === Chat_Constants.MainCategoryId.MapReview) {
        return _selectHasUnreadForChatCategory(snapshot, Chat_Constants.ToCategoryId.MapReview, null, blockingUserIdSet);

    } else {
        throw Helpers_Misc.newError(`Invalid mainCategory: ${mainCategory}`);
    }
}

AppSessions_DomainReadModelRegistry.register({
    id                    : "Chat_Store",
    scope                 : "user",
    onNetworkDisconnected : () => {},
    onUserLogout          : () => {
        clear();
    },
    onResetForTest : () => {
        reset(true);
    },
});
