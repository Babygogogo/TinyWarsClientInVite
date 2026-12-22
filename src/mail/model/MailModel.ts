import {
    Helpers_Misc,
    Mail_Model_MailData,
    Mail_Model_MailStore,
} from "../../internal.ts";
import { MailContainer } from "../../proto/schema/CommonProto/Mail/MailContainer.ts";
import type { MailFullData } from "../../proto/schema/CommonProto/Mail/MailFullData.ts";
import type { S as MailSetIsNewResponse } from "../../proto/schema/CommonProto/NetMessage/MsgMailSetIsNew/S.ts";

let _cachedLegacySnapshot: Mail_Model_MailStore.MailStoreSnapshot | null = null;
let _cachedLegacyMailArray: Mail_Model_MailData.MailData[] = [];
let _cachedLegacyMailById: Map<number, Mail_Model_MailData.MailData> = new Map();

function _toMailItemSnapshot(mailFullData: MailFullData): Mail_Model_MailStore.MailItemSnapshot {
    return {
        mailId          : mailFullData.getMailId() ?? 0,
        createTimestamp : mailFullData.getCreateTimestamp() ?? 0,
        isNew           : !!mailFullData.getIsNew(),
        mailContainer   : MailContainer.decode(Helpers_Misc.getExisted(mailFullData.getEncodedContainer())),
    };
}

function _ensureLegacyCache(): void {
    const snapshot = Mail_Model_MailStore.getSnapshot();
    if (_cachedLegacySnapshot === snapshot) {
        return;
    }
    _cachedLegacySnapshot = snapshot;
    const mailArray: Mail_Model_MailData.MailData[] = [];
    const mailById = new Map<number, Mail_Model_MailData.MailData>();
    for (const item of snapshot.mailList) {
        const mailData = Mail_Model_MailData.MailData.fromDecoded(item);
        mailArray.push(mailData);
        mailById.set(item.mailId, mailData);
    }
    _cachedLegacyMailArray = mailArray;
    _cachedLegacyMailById = mailById;
}

export function resetAllMailDataArray(mailFullDataArray: MailFullData[]): void {
    Mail_Model_MailStore.resetAllMails((mailFullDataArray || []).map(_toMailItemSnapshot));
}
export function getAllMailDataArray(): Mail_Model_MailData.MailData[] {
    _ensureLegacyCache();
    return _cachedLegacyMailArray;
}
export function getMail(mailId: number): Mail_Model_MailData.MailData | null {
    _ensureLegacyCache();
    return _cachedLegacyMailById.get(mailId) ?? null;
}

export function checkIsRed(): boolean {
    return Mail_Model_MailStore.getSnapshot().hasUnread;
}

export function updateOnMsgMailGetMail(mailFullData: MailFullData): void {
    Mail_Model_MailStore.upsertMail(_toMailItemSnapshot(mailFullData));
}
export function updateOnMsgMailDeleteMail(mailId: number): void {
    Mail_Model_MailStore.deleteMail(mailId);
}
export function updateOnMsgMailSetIsNew(msg: MailSetIsNewResponse): void {
    Mail_Model_MailStore.setMailIsNew(Helpers_Misc.getExisted(msg.getMailId()), !!msg.getIsNew());
}
