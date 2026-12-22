import {
    ChangeLogs_Store,
} from "../internal.ts";
import { ChangeLogMessage } from "../proto/schema/CommonProto/ChangeLog/ChangeLogMessage.ts";

let _cachedLegacySnapshot: ChangeLogs_Store.ChangeLogStoreSnapshot | null = null;
let _cachedLegacyMessageList: ChangeLogMessage[] | null = null;

function _ensureLegacyCache(): ChangeLogMessage[] | null {
    const snapshot = ChangeLogs_Store.getSnapshot();
    if (!snapshot.isLoaded) {
        _cachedLegacySnapshot = snapshot;
        _cachedLegacyMessageList = null;
        return null;
    }
    if (_cachedLegacySnapshot === snapshot) {
        return _cachedLegacyMessageList;
    }
    _cachedLegacySnapshot = snapshot;
    _cachedLegacyMessageList = snapshot.messageList.map(msg => ChangeLogMessage.fromJson({
        messageId       : msg.messageId,
        createTimestamp : msg.createTimestamp,
        textList        : msg.textList.map(t => ({
            languageType : t.languageType,
            text         : t.text,
        })),
    }));
    return _cachedLegacyMessageList;
}

export function setAllMessageList(messageList: ChangeLogMessage[]): void {
    ChangeLogs_Store.setAllMessages((messageList || []).map(msg => ({
        messageId       : msg.getMessageId(),
        createTimestamp : msg.getCreateTimestamp(),
        textList        : msg.getTextList().map(t => ({
            languageType : t.getLanguageType(),
            text         : t.getText() ?? "",
        })),
    })));
}
export function getAllMessageList(): ChangeLogMessage[] | null {
    return _ensureLegacyCache();
}
export function getMessage(messageId: number): ChangeLogMessage | null {
    return getAllMessageList()?.find(v => v.getMessageId() === messageId) ?? null;
}
