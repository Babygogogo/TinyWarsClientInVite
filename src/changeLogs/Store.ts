import {
    AppSessions_DomainReadModelRegistry,
    AuxiliaryTypes_ExternalStore,
} from "../internal.ts";

export type ChangeLogLanguageTextSnapshot = Readonly<{
    languageType : number;
    text         : string;
}>;

export type ChangeLogMessageSnapshot = Readonly<{
    messageId       : number;
    createTimestamp : number;
    textList        : readonly ChangeLogLanguageTextSnapshot[];
}>;

export type ChangeLogStoreSnapshot = Readonly<{
    isLoaded    : boolean;
    messageList : readonly ChangeLogMessageSnapshot[];
    revision    : number;
}>;

export type ChangeLogStoreListener = AuxiliaryTypes_ExternalStore.StoreListener<ChangeLogStoreSnapshot>;

const _EMPTY_MESSAGE_LIST: readonly ChangeLogMessageSnapshot[] = Object.freeze([]);
const _EMPTY_TEXT_LIST: readonly ChangeLogLanguageTextSnapshot[] = Object.freeze([]);

const _INITIAL_SNAPSHOT: ChangeLogStoreSnapshot = Object.freeze({
    isLoaded    : false,
    messageList : _EMPTY_MESSAGE_LIST,
    revision    : 0,
});

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<ChangeLogStoreSnapshot>(_INITIAL_SNAPSHOT);

function _freezeTextList(textList: readonly ChangeLogLanguageTextSnapshot[]): readonly ChangeLogLanguageTextSnapshot[] {
    if (textList.length === 0) {
        return _EMPTY_TEXT_LIST;
    }
    return Object.freeze(textList.map(v => Object.freeze({
        languageType : v.languageType,
        text         : v.text,
    })));
}

function _freezeMessage(message: ChangeLogMessageSnapshot): ChangeLogMessageSnapshot {
    return Object.freeze({
        messageId       : message.messageId,
        createTimestamp : message.createTimestamp,
        textList        : _freezeTextList(message.textList),
    });
}

function _areTextListsEqual(
    a : readonly ChangeLogLanguageTextSnapshot[],
    b : readonly ChangeLogLanguageTextSnapshot[],
): boolean {
    if (a.length !== b.length) {
        return false;
    }
    for (let i = 0; i < a.length; ++i) {
        if ((a[i].languageType !== b[i].languageType) || (a[i].text !== b[i].text)) {
            return false;
        }
    }
    return true;
}

function _areMessageListsEqual(
    a : readonly ChangeLogMessageSnapshot[],
    b : readonly ChangeLogMessageSnapshot[],
): boolean {
    if (a.length !== b.length) {
        return false;
    }
    for (let i = 0; i < a.length; ++i) {
        const msgA = a[i];
        const msgB = b[i];
        if (
            (msgA.messageId !== msgB.messageId)
            || (msgA.createTimestamp !== msgB.createTimestamp)
            || (!_areTextListsEqual(msgA.textList, msgB.textList))
        ) {
            return false;
        }
    }
    return true;
}

export function getSnapshot(): ChangeLogStoreSnapshot {
    return _store.getSnapshot();
}

export function subscribe(listener: ChangeLogStoreListener): () => void {
    return _store.subscribe(listener);
}

export function setAllMessages(messageList: readonly ChangeLogMessageSnapshot[]): ChangeLogStoreSnapshot {
    return _store.update((prev) => {
        const nextList = messageList.map(_freezeMessage);
        nextList.sort((v1, v2) => v2.messageId - v1.messageId);

        if (prev.isLoaded && _areMessageListsEqual(prev.messageList, nextList)) {
            return prev;
        }

        return Object.freeze({
            isLoaded    : true,
            messageList : nextList.length === 0 ? _EMPTY_MESSAGE_LIST : Object.freeze(nextList),
            revision    : prev.revision + 1,
        });
    });
}

export function selectMessageById(
    snapshot  : ChangeLogStoreSnapshot,
    messageId : number,
): ChangeLogMessageSnapshot | null {
    return snapshot.messageList.find(v => v.messageId === messageId) ?? null;
}

export function clear(): ChangeLogStoreSnapshot {
    return _store.reset(false);
}

export function reset(clearListeners = true): ChangeLogStoreSnapshot {
    return _store.reset(clearListeners);
}

export function resetForTest(): ChangeLogStoreSnapshot {
    return _store.reset(true);
}

AppSessions_DomainReadModelRegistry.register({
    id                    : "ChangeLogs_Store",
    scope                 : "public",
    onNetworkDisconnected : () => {},
    onUserLogout          : () => {},
    onResetForTest        : () => {
        reset(true);
    },
});
