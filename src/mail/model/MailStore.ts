import {
    AppSessions_DomainReadModelRegistry,
    AuxiliaryTypes_ExternalStore,
} from "../../internal.ts";
import type { MailContainer } from "../../proto/schema/CommonProto/Mail/MailContainer.ts";

export type MailItemSnapshot = Readonly<{
    mailId          : number;
    createTimestamp : number;
    isNew           : boolean;
    mailContainer   : MailContainer;
}>;

export type MailStoreSnapshot = Readonly<{
    isLoaded    : boolean;
    mailList    : readonly MailItemSnapshot[];
    mailById    : ReadonlyMap<number, MailItemSnapshot>;
    unreadCount : number;
    hasUnread   : boolean;
    revision    : number;
}>;

export type MailStoreListener = AuxiliaryTypes_ExternalStore.StoreListener<MailStoreSnapshot>;

const _EMPTY_MAIL_LIST: readonly MailItemSnapshot[] = Object.freeze([]);
const _EMPTY_MAIL_BY_ID: ReadonlyMap<number, MailItemSnapshot> = Object.freeze(new Map<number, MailItemSnapshot>());

const _INITIAL_SNAPSHOT: MailStoreSnapshot = Object.freeze({
    isLoaded    : false,
    mailList    : _EMPTY_MAIL_LIST,
    mailById    : _EMPTY_MAIL_BY_ID,
    unreadCount : 0,
    hasUnread   : false,
    revision    : 0,
});

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<MailStoreSnapshot>(_INITIAL_SNAPSHOT);

function _freezeMailItem(item: MailItemSnapshot): MailItemSnapshot {
    return Object.freeze({
        mailId          : item.mailId,
        createTimestamp : item.createTimestamp,
        isNew           : !!item.isNew,
        mailContainer   : item.mailContainer,
    });
}

function _buildSnapshot(
    isLoaded : boolean,
    mailList : readonly MailItemSnapshot[],
    revision : number,
): MailStoreSnapshot {
    const mailById = new Map<number, MailItemSnapshot>();
    let unreadCount = 0;

    for (const item of mailList) {
        mailById.set(item.mailId, item);
        if (item.isNew) {
            ++unreadCount;
        }
    }

    return Object.freeze({
        isLoaded    : isLoaded,
        mailList    : mailList.length === 0 ? _EMPTY_MAIL_LIST : mailList,
        mailById    : mailById.size === 0 ? _EMPTY_MAIL_BY_ID : Object.freeze(mailById),
        unreadCount : unreadCount,
        hasUnread   : unreadCount > 0,
        revision    : revision,
    });
}

export function getSnapshot(): MailStoreSnapshot {
    return _store.getSnapshot();
}

export function subscribe(listener: MailStoreListener): () => void {
    return _store.subscribe(listener);
}

export function resetAllMails(items: readonly MailItemSnapshot[]): MailStoreSnapshot {
    return _store.update((prev) => {
        if (prev.isLoaded && (prev.mailList.length === 0) && (items.length === 0)) {
            return prev;
        }

        const nextList = items.map(_freezeMailItem);
        nextList.sort((v1, v2) => v2.mailId - v1.mailId);

        return _buildSnapshot(true, Object.freeze(nextList), prev.revision + 1);
    });
}

export function upsertMail(item: MailItemSnapshot): MailStoreSnapshot {
    return _store.update((prev) => {
        const frozenItem = _freezeMailItem(item);
        const index = prev.mailList.findIndex(v => v.mailId === frozenItem.mailId);
        let nextList: MailItemSnapshot[];

        if (index >= 0) {
            nextList = prev.mailList.slice();
            nextList[index] = frozenItem;
        } else {
            nextList = [...prev.mailList, frozenItem];
            nextList.sort((v1, v2) => v2.mailId - v1.mailId);
        }

        return _buildSnapshot(prev.isLoaded, Object.freeze(nextList), prev.revision + 1);
    });
}

export function deleteMail(mailId: number): MailStoreSnapshot {
    return _store.update((prev) => {
        const index = prev.mailList.findIndex(v => v.mailId === mailId);
        if (index < 0) {
            return prev;
        }

        const nextList = prev.mailList.filter(v => v.mailId !== mailId);
        return _buildSnapshot(prev.isLoaded, Object.freeze(nextList), prev.revision + 1);
    });
}

export function setMailIsNew(mailId: number, isNew: boolean): MailStoreSnapshot {
    return _store.update((prev) => {
        const normalizedIsNew = !!isNew;
        const index = prev.mailList.findIndex(v => v.mailId === mailId);
        if (index < 0) {
            return prev;
        }

        const existing = prev.mailList[index];
        if (existing.isNew === normalizedIsNew) {
            return prev;
        }

        const nextItem = Object.freeze({
            mailId          : existing.mailId,
            createTimestamp : existing.createTimestamp,
            isNew           : normalizedIsNew,
            mailContainer   : existing.mailContainer,
        });
        const nextList = prev.mailList.slice();
        nextList[index] = nextItem;

        return _buildSnapshot(prev.isLoaded, Object.freeze(nextList), prev.revision + 1);
    });
}

export function clear(): MailStoreSnapshot {
    return _store.reset(false);
}

export function reset(clearListeners = true): MailStoreSnapshot {
    return _store.reset(clearListeners);
}

export function resetForTest(): MailStoreSnapshot {
    return _store.reset(true);
}

AppSessions_DomainReadModelRegistry.register({
    id                    : "Mail_Model_MailStore",
    scope                 : "user",
    onNetworkDisconnected : () => {},
    onUserLogout          : () => {
        clear();
    },
    onResetForTest : () => {
        reset(true);
    },
});
