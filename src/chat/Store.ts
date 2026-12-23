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
    revision               : number;
}>;

export type ChatStoreListener = AuxiliaryTypes_ExternalStore.StoreListener<ChatStoreSnapshot>;

const _EMPTY_MESSAGES_BY_CATEGORY: ChatMessagesByCategoryMap = Object.freeze(new Map<Chat_Constants.ToCategoryId, ChatMessagesByTargetMap>());
const _EMPTY_READ_PROGRESS_BY_CATEGORY: ChatReadProgressByCategoryMap = Object.freeze(new Map<Chat_Constants.ToCategoryId, ChatReadProgressByTargetMap>());
const _EMPTY_UNREAD_BY_CATEGORY: ChatUnreadByCategoryMap = Object.freeze(new Map<Chat_Constants.ToCategoryId, ChatUnreadByTargetMap>());

const _INITIAL_SNAPSHOT: ChatStoreSnapshot = Object.freeze({
    messagesByCategory     : _EMPTY_MESSAGES_BY_CATEGORY,
    readProgressByCategory : _EMPTY_READ_PROGRESS_BY_CATEGORY,
    unreadByCategory       : _EMPTY_UNREAD_BY_CATEGORY,
    hasAnyUnread           : false,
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

export function setAllMessages(entries: readonly ChatMessageBucketEntry[]): ChatStoreSnapshot {
    return _store.update((prev) => {
        if ((entries.length === 0) && (prev.messagesByCategory.size === 0)) {
            return prev;
        }

        const mutableByCategory = new Map<Chat_Constants.ToCategoryId, Map<number, ChatMessageSnapshot[]>>();
        for (const entry of entries) {
            let targetMap = mutableByCategory.get(entry.toCategory);
            if (targetMap == null) {
                targetMap = new Map<number, ChatMessageSnapshot[]>();
                mutableByCategory.set(entry.toCategory, targetMap);
            }
            let messageList = targetMap.get(entry.bucketTarget);
            if (messageList == null) {
                messageList = [];
                targetMap.set(entry.bucketTarget, messageList);
            }
            messageList.push(_freezeMessage(entry.message));
        }

        const nextByCategory = new Map<Chat_Constants.ToCategoryId, ChatMessagesByTargetMap>();
        for (const [toCategory, targetMap] of mutableByCategory) {
            const frozenTargetMap = new Map<number, readonly ChatMessageSnapshot[]>();
            for (const [toTarget, messageList] of targetMap) {
                frozenTargetMap.set(toTarget, Object.freeze(messageList));
            }
            nextByCategory.set(toCategory, Object.freeze(frozenTargetMap));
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
        const frozenMessage = _freezeMessage(message);
        const prevTargetMap = prev.messagesByCategory.get(toCategory);
        const prevMessages = prevTargetMap?.get(bucketTarget);

        const nextMessages = prevMessages == null
            ? Object.freeze([frozenMessage])
            : Object.freeze([...prevMessages, frozenMessage]);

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

export function selectHasUnreadForTarget(
    snapshot   : ChatStoreSnapshot,
    toCategory : Chat_Constants.ToCategoryId,
    toTarget   : number,
): boolean {
    return !!snapshot.unreadByCategory.get(toCategory)?.get(toTarget);
}

function _selectHasUnreadForChatCategory(
    snapshot   : ChatStoreSnapshot,
    toCategory : Chat_Constants.ToCategoryId,
    predicate  : ((toTarget: number) => boolean) | null,
): boolean {
    const unreadTargetMap = snapshot.unreadByCategory.get(toCategory);
    if (unreadTargetMap == null) {
        return false;
    }
    for (const [toTarget, isUnread] of unreadTargetMap) {
        if (isUnread && ((predicate == null) || predicate(toTarget))) {
            return true;
        }
    }
    return false;
}

export function selectHasUnreadForMainCategory(
    snapshot           : ChatStoreSnapshot,
    followingUserIdSet : ReadonlySet<number>,
    mainCategory       : Chat_Constants.MainCategoryId,
): boolean {
    if (mainCategory === Chat_Constants.MainCategoryId.PublicChannel) {
        return _selectHasUnreadForChatCategory(snapshot, Chat_Constants.ToCategoryId.PublicChannel, null);

    } else if (mainCategory === Chat_Constants.MainCategoryId.War) {
        return _selectHasUnreadForChatCategory(snapshot, Chat_Constants.ToCategoryId.WarAndTeam, null);

    } else if (mainCategory === Chat_Constants.MainCategoryId.Room) {
        return _selectHasUnreadForChatCategory(snapshot, Chat_Constants.ToCategoryId.CcrRoom, null)
            || _selectHasUnreadForChatCategory(snapshot, Chat_Constants.ToCategoryId.McrRoom, null)
            || _selectHasUnreadForChatCategory(snapshot, Chat_Constants.ToCategoryId.MfrRoom, null);

    } else if (mainCategory === Chat_Constants.MainCategoryId.Following) {
        return _selectHasUnreadForChatCategory(snapshot, Chat_Constants.ToCategoryId.Private, toTarget => followingUserIdSet.has(toTarget));

    } else if (mainCategory === Chat_Constants.MainCategoryId.Stranger) {
        return _selectHasUnreadForChatCategory(snapshot, Chat_Constants.ToCategoryId.Private, toTarget => !followingUserIdSet.has(toTarget));

    } else if (mainCategory === Chat_Constants.MainCategoryId.MapReview) {
        return _selectHasUnreadForChatCategory(snapshot, Chat_Constants.ToCategoryId.MapReview, null);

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
