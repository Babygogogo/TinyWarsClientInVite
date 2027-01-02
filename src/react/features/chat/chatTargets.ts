import {
    type AuxiliaryTypes_AuxiliaryTypes,
    AuxiliaryTypes_ChatToTarget,
    Chat_Constants,
    Chat_Provider,
    CoopCustomRoom_Model_CcrModel,
    Helpers_GameFlow,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    MultiCustomRoom_Model_McrModel,
    MultiFreeRoom_Model_MfrModel,
    MultiPlayerWar_Model_MpwModel,
    MultiPlayerWar_Model_MpwWar,
    NormalMap_Model_NormalMapModel,
    Timer_TimerModel,
    Users_Model,
    VisualAssets_ColorTokens,
    WarTypes_Constants,
} from "../../../internal.ts";
import type { ChatMessage } from "../../../proto/schema/CommonProto/Chat/ChatMessage.ts";

export interface ChatTargetItem {
    readonly toCategory: Chat_Constants.ToCategoryId;
    readonly toTarget: number;
    readonly latestTimestamp: number;
}

export interface ChatTargetDisplay {
    readonly typeLabel: string;
    readonly nameLabel: string;
    readonly isTypeHighlighted: boolean;
    readonly isNameHighlighted: boolean;
    readonly onlineStateId: VisualAssets_ColorTokens.OnlineStateId | null;
}

export const CHAT_MAIN_CATEGORIES: ReadonlyArray<{
    readonly id: Chat_Constants.MainCategoryId;
    readonly labelTextType: Lang_TextType.TextType;
}> = [
    { id: Chat_Constants.MainCategoryId.PublicChannel, labelTextType: Lang_TextType.TextType.B0376 },
    { id: Chat_Constants.MainCategoryId.War, labelTextType: Lang_TextType.TextType.B0719 },
    { id: Chat_Constants.MainCategoryId.Room, labelTextType: Lang_TextType.TextType.B0405 },
    { id: Chat_Constants.MainCategoryId.Following, labelTextType: Lang_TextType.TextType.B0997 },
    { id: Chat_Constants.MainCategoryId.Stranger, labelTextType: Lang_TextType.TextType.B0998 },
    { id: Chat_Constants.MainCategoryId.MapReview, labelTextType: Lang_TextType.TextType.B0892 },
];

let _preferredChatToTarget = new AuxiliaryTypes_ChatToTarget.ChatToTarget();
const _preferredChatToTargetDict = new Map<Chat_Constants.MainCategoryId, AuxiliaryTypes_ChatToTarget.ChatToTarget>();

export function resetPreferredChatTargetsForTest(): void {
    _preferredChatToTarget = new AuxiliaryTypes_ChatToTarget.ChatToTarget();
    _preferredChatToTargetDict.clear();
}

export function getLastPreferredChatTarget(): AuxiliaryTypes_ChatToTarget.ChatToTarget {
    return _preferredChatToTarget;
}

export function getPreferredChatTargetForCategory(
    mainCategory: Chat_Constants.MainCategoryId,
): AuxiliaryTypes_ChatToTarget.ChatToTarget {
    return _preferredChatToTargetDict.get(mainCategory) ?? new AuxiliaryTypes_ChatToTarget.ChatToTarget();
}

export function rememberIncomingOpenTarget(
    chatToTarget: AuxiliaryTypes_ChatToTarget.ChatToTarget | null | undefined,
): void {
    if ((chatToTarget == null) || checkIsEmptyChatToTarget(chatToTarget)) {
        return;
    }
    const cloned = chatToTarget.clone();
    _preferredChatToTarget = cloned;
    _preferredChatToTargetDict.set(getDefaultSelectedMainCategory(cloned), cloned.clone());
}

export function rememberSelectedChatTarget(target: Pick<ChatTargetItem, "toCategory" | "toTarget">): void {
    const chatToTarget = generateChatToTarget(target);
    _preferredChatToTarget = chatToTarget;
    _preferredChatToTargetDict.set(getDefaultSelectedMainCategory(chatToTarget), chatToTarget.clone());
}

export function checkIsEmptyChatToTarget(chatToTarget: AuxiliaryTypes_ChatToTarget.ChatToTarget): boolean {
    return (chatToTarget.toCcrRoomId == null)
        && (chatToTarget.toMapReviewTarget == null)
        && (chatToTarget.toMcrRoomId == null)
        && (chatToTarget.toMfrRoomId == null)
        && (chatToTarget.toUserId == null)
        && (chatToTarget.toPublicChannel == null)
        && (chatToTarget.toWarAndTeam == null)
        && (chatToTarget.toWarAndSelf == null);
}

export function getDefaultSelectedMainCategory(
    chatToTarget: AuxiliaryTypes_ChatToTarget.ChatToTarget,
): Chat_Constants.MainCategoryId {
    if (chatToTarget.toCcrRoomId != null) {
        return Chat_Constants.MainCategoryId.Room;
    }
    if (chatToTarget.toMapReviewTarget != null) {
        return Chat_Constants.MainCategoryId.MapReview;
    }
    if (chatToTarget.toMcrRoomId != null) {
        return Chat_Constants.MainCategoryId.Room;
    }
    if (chatToTarget.toMfrRoomId != null) {
        return Chat_Constants.MainCategoryId.Room;
    }
    if (chatToTarget.toUserId != null) {
        return Users_Model.checkIsFollowingUser(chatToTarget.toUserId)
            ? Chat_Constants.MainCategoryId.Following
            : Chat_Constants.MainCategoryId.Stranger;
    }
    if (chatToTarget.toWarAndTeam != null) {
        return Chat_Constants.MainCategoryId.War;
    }
    if (chatToTarget.toWarAndSelf != null) {
        return Chat_Constants.MainCategoryId.War;
    }
    return Chat_Constants.MainCategoryId.PublicChannel;
}

export function getDefaultSelectedToCategory(
    chatToTarget: AuxiliaryTypes_ChatToTarget.ChatToTarget,
): Chat_Constants.ToCategoryId | null {
    if (chatToTarget.toCcrRoomId != null) {
        return Chat_Constants.ToCategoryId.CcrRoom;
    }
    if (chatToTarget.toMapReviewTarget != null) {
        return Chat_Constants.ToCategoryId.MapReview;
    }
    if (chatToTarget.toMcrRoomId != null) {
        return Chat_Constants.ToCategoryId.McrRoom;
    }
    if (chatToTarget.toMfrRoomId != null) {
        return Chat_Constants.ToCategoryId.MfrRoom;
    }
    if (chatToTarget.toUserId != null) {
        return Chat_Constants.ToCategoryId.Private;
    }
    if (chatToTarget.toWarAndTeam != null) {
        return Chat_Constants.ToCategoryId.WarAndTeam;
    }
    if (chatToTarget.toWarAndSelf != null) {
        return Chat_Constants.ToCategoryId.WarAndSelf;
    }
    if (chatToTarget.toPublicChannel != null) {
        return Chat_Constants.ToCategoryId.PublicChannel;
    }
    return null;
}

export function getDefaultSelectedToTarget(
    chatToTarget: AuxiliaryTypes_ChatToTarget.ChatToTarget,
): number | null {
    return chatToTarget.toCcrRoomId
        ?? chatToTarget.toMapReviewTarget
        ?? chatToTarget.toMcrRoomId
        ?? chatToTarget.toMfrRoomId
        ?? chatToTarget.toUserId
        ?? chatToTarget.toWarAndTeam
        ?? chatToTarget.toWarAndSelf
        ?? chatToTarget.toPublicChannel
        ?? null;
}

export function generateChatToTarget(
    target: Pick<ChatTargetItem, "toCategory" | "toTarget"> | null,
): AuxiliaryTypes_ChatToTarget.ChatToTarget {
    if (target == null) {
        return new AuxiliaryTypes_ChatToTarget.ChatToTarget();
    }
    switch (target.toCategory) {
        case Chat_Constants.ToCategoryId.CcrRoom:
            return new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toCcrRoomId: target.toTarget });
        case Chat_Constants.ToCategoryId.MapReview:
            return new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toMapReviewTarget: target.toTarget });
        case Chat_Constants.ToCategoryId.McrRoom:
            return new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toMcrRoomId: target.toTarget });
        case Chat_Constants.ToCategoryId.MfrRoom:
            return new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toMfrRoomId: target.toTarget });
        case Chat_Constants.ToCategoryId.Private:
            return new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toUserId: target.toTarget });
        case Chat_Constants.ToCategoryId.PublicChannel:
            return new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toPublicChannel: target.toTarget });
        case Chat_Constants.ToCategoryId.WarAndTeam:
            return new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toWarAndTeam: target.toTarget });
        case Chat_Constants.ToCategoryId.WarAndSelf:
            return new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toWarAndSelf: target.toTarget });
        default:
            return new AuxiliaryTypes_ChatToTarget.ChatToTarget();
    }
}

export function checkIsMessageInMainCategory({ mainCategory, toCategory, toTarget, fromUserId }: {
    readonly mainCategory: Chat_Constants.MainCategoryId;
    readonly toCategory: Chat_Constants.ToCategoryId;
    readonly toTarget: number;
    readonly fromUserId: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>;
}): boolean {
    switch (mainCategory) {
        case Chat_Constants.MainCategoryId.PublicChannel:
            return toCategory === Chat_Constants.ToCategoryId.PublicChannel;
        case Chat_Constants.MainCategoryId.Room:
            return (toCategory === Chat_Constants.ToCategoryId.CcrRoom)
                || (toCategory === Chat_Constants.ToCategoryId.McrRoom)
                || (toCategory === Chat_Constants.ToCategoryId.MfrRoom);
        case Chat_Constants.MainCategoryId.War:
            return (toCategory === Chat_Constants.ToCategoryId.WarAndTeam)
                || (toCategory === Chat_Constants.ToCategoryId.WarAndSelf);
        case Chat_Constants.MainCategoryId.Following:
            return (toCategory === Chat_Constants.ToCategoryId.Private)
                && (Users_Model.checkIsFollowingUser(toTarget) || Users_Model.checkIsFollowingUser(fromUserId));
        case Chat_Constants.MainCategoryId.Stranger:
            return (toCategory === Chat_Constants.ToCategoryId.Private)
                && (!Users_Model.checkIsFollowingUser(toTarget))
                && (!Users_Model.checkIsFollowingUser(fromUserId));
        case Chat_Constants.MainCategoryId.MapReview:
            return toCategory === Chat_Constants.ToCategoryId.MapReview;
        default:
            return false;
    }
}

export function getChatTargetKey(toCategory: Chat_Constants.ToCategoryId, toTarget: number): string {
    return `${toCategory}:${toTarget}`;
}

export function resolveDefaultTargetInList(
    list: readonly ChatTargetItem[],
    preferredToCategory: Chat_Constants.ToCategoryId | null,
    preferredToTarget: number | null,
    currentLanguageType: Lang_Constants.LanguageType,
): ChatTargetItem | null {
    if (list.length === 0) {
        return null;
    }
    if ((preferredToCategory != null) && (preferredToTarget != null)) {
        const matched = list.find(v => (v.toCategory === preferredToCategory) && (v.toTarget === preferredToTarget));
        if (matched != null) {
            return matched;
        }
    }
    const defaultPublicChannel = currentLanguageType === Lang_Constants.LanguageType.Chinese
        ? Chat_Constants.PublicChannelId.PublicCn
        : Chat_Constants.PublicChannelId.PublicEn;
    const matchedPublic = list.find(v => (
        (v.toCategory !== Chat_Constants.ToCategoryId.PublicChannel)
        || (v.toTarget === defaultPublicChannel)
    ));
    return matchedPublic ?? list[0] ?? null;
}

function _getLatestTimestamp(msgList: readonly ChatMessage[] | null | undefined): number {
    let timestamp = 0;
    for (const msg of msgList ?? []) {
        const ts = msg.getTimestamp();
        if (ts > timestamp) {
            timestamp = ts;
        }
    }
    return timestamp;
}

export async function buildChatTargetList(
    mainCategory: Chat_Constants.MainCategoryId,
    openToTarget: AuxiliaryTypes_ChatToTarget.ChatToTarget | null | undefined,
): Promise<ChatTargetItem[]> {
    const entries = new Map<string, ChatTargetItem>();
    const addEntry = (toCategory: Chat_Constants.ToCategoryId, toTarget: number, latestTimestamp: number): void => {
        const key = getChatTargetKey(toCategory, toTarget);
        const existing = entries.get(key);
        if (existing == null) {
            entries.set(key, { toCategory, toTarget, latestTimestamp });
        } else if (latestTimestamp > existing.latestTimestamp) {
            entries.set(key, { toCategory, toTarget, latestTimestamp });
        }
    };

    const selfUserId = Users_Model.getSelfUserId();

    if (mainCategory === Chat_Constants.MainCategoryId.PublicChannel) {
        for (const [toChannelId, msgList] of Chat_Provider.getMessagesForCategory(Chat_Constants.ToCategoryId.PublicChannel)) {
            addEntry(Chat_Constants.ToCategoryId.PublicChannel, toChannelId, _getLatestTimestamp(msgList));
        }
        addEntry(Chat_Constants.ToCategoryId.PublicChannel, Chat_Constants.PublicChannelId.PublicCn, 0);
        addEntry(Chat_Constants.ToCategoryId.PublicChannel, Chat_Constants.PublicChannelId.PublicEn, 0);
    } else if (mainCategory === Chat_Constants.MainCategoryId.War) {
        for (const [toWarAndTeam, msgList] of Chat_Provider.getMessagesForCategory(Chat_Constants.ToCategoryId.WarAndTeam)) {
            addEntry(Chat_Constants.ToCategoryId.WarAndTeam, toWarAndTeam, _getLatestTimestamp(msgList));
        }
        for (const [toWarAndSelf, msgList] of Chat_Provider.getMessagesForCategory(Chat_Constants.ToCategoryId.WarAndSelf)) {
            addEntry(Chat_Constants.ToCategoryId.WarAndSelf, toWarAndSelf, _getLatestTimestamp(msgList));
        }
        if (selfUserId != null) {
            try {
                const warIds = await MultiPlayerWar_Model_MpwModel.getJoinedMpwIdArray();
                for (const warId of warIds ?? []) {
                    const warProgressInfo = await MultiPlayerWar_Model_MpwModel.getWarProgressInfo(warId);
                    if ((warProgressInfo != null) && (!warProgressInfo.getIsEnded())) {
                        const baseTarget = warId * Chat_Constants.Common.TeamDivider;
                        addEntry(Chat_Constants.ToCategoryId.WarAndTeam, baseTarget, 0);

                        const selfPlayerInfo = (await MultiPlayerWar_Model_MpwModel.getWarSettings(warId))
                            ?.getPlayerInfoArray()
                            .find(v => (v.getUserId() ?? 0) === selfUserId);
                        const teamTarget = baseTarget + (selfPlayerInfo?.getTeamIndex() ?? 0);
                        addEntry(Chat_Constants.ToCategoryId.WarAndTeam, teamTarget, 0);

                        const selfTarget = baseTarget + (selfPlayerInfo?.getPlayerIndex() ?? 0);
                        addEntry(Chat_Constants.ToCategoryId.WarAndSelf, selfTarget, 0);
                    }
                }
            } catch {
                // Keep existing message threads even if room/war metadata cannot be fetched.
            }
        }
    } else if (mainCategory === Chat_Constants.MainCategoryId.Room) {
        for (const [toRoomId, msgList] of Chat_Provider.getMessagesForCategory(Chat_Constants.ToCategoryId.McrRoom)) {
            try {
                if (await MultiCustomRoom_Model_McrModel.getRoomStaticInfo(toRoomId)) {
                    addEntry(Chat_Constants.ToCategoryId.McrRoom, toRoomId, _getLatestTimestamp(msgList));
                }
            } catch {
                // Skip unavailable room entry.
            }
        }
        for (const [toRoomId, msgList] of Chat_Provider.getMessagesForCategory(Chat_Constants.ToCategoryId.CcrRoom)) {
            try {
                if (await CoopCustomRoom_Model_CcrModel.getRoomStaticInfo(toRoomId)) {
                    addEntry(Chat_Constants.ToCategoryId.CcrRoom, toRoomId, _getLatestTimestamp(msgList));
                }
            } catch {
                // Skip unavailable room entry.
            }
        }
        for (const [toRoomId, msgList] of Chat_Provider.getMessagesForCategory(Chat_Constants.ToCategoryId.MfrRoom)) {
            try {
                if (await MultiFreeRoom_Model_MfrModel.getRoomStaticInfo(toRoomId)) {
                    addEntry(Chat_Constants.ToCategoryId.MfrRoom, toRoomId, _getLatestTimestamp(msgList));
                }
            } catch {
                // Skip unavailable room entry.
            }
        }
        try {
            for (const roomId of (await MultiCustomRoom_Model_McrModel.getJoinedRoomIdArray(false)) ?? []) {
                addEntry(Chat_Constants.ToCategoryId.McrRoom, roomId, 0);
            }
        } catch {
            // Ignore room fetch errors.
        }
        try {
            for (const roomId of (await CoopCustomRoom_Model_CcrModel.getJoinedRoomIdArray(false)) ?? []) {
                addEntry(Chat_Constants.ToCategoryId.CcrRoom, roomId, 0);
            }
        } catch {
            // Ignore room fetch errors.
        }
        try {
            for (const roomId of (await MultiFreeRoom_Model_MfrModel.getJoinedRoomIdArray(false)) ?? []) {
                addEntry(Chat_Constants.ToCategoryId.MfrRoom, roomId, 0);
            }
        } catch {
            // Ignore room fetch errors.
        }
    } else if (mainCategory === Chat_Constants.MainCategoryId.MapReview) {
        for (const [toMapReviewTarget, msgList] of Chat_Provider.getMessagesForCategory(Chat_Constants.ToCategoryId.MapReview)) {
            addEntry(Chat_Constants.ToCategoryId.MapReview, toMapReviewTarget, _getLatestTimestamp(msgList));
        }
        if (openToTarget?.toMapReviewTarget != null) {
            addEntry(Chat_Constants.ToCategoryId.MapReview, openToTarget.toMapReviewTarget, 0);
        }
        if (selfUserId != null) {
            addEntry(Chat_Constants.ToCategoryId.MapReview, selfUserId, 0);
        }
    } else if (mainCategory === Chat_Constants.MainCategoryId.Following) {
        for (const [toUserId, msgList] of Chat_Provider.getMessagesForCategory(Chat_Constants.ToCategoryId.Private)) {
            if (Users_Model.checkIsFollowingUser(toUserId) && (!Users_Model.checkIsBlockingUser(toUserId))) {
                addEntry(Chat_Constants.ToCategoryId.Private, toUserId, _getLatestTimestamp(msgList));
            }
        }
        for (const toUserId of Users_Model.getFollowingUserIdArray() ?? []) {
            if (!Users_Model.checkIsBlockingUser(toUserId)) {
                addEntry(Chat_Constants.ToCategoryId.Private, toUserId, 0);
            }
        }
    } else if (mainCategory === Chat_Constants.MainCategoryId.Stranger) {
        for (const [toUserId, msgList] of Chat_Provider.getMessagesForCategory(Chat_Constants.ToCategoryId.Private)) {
            if ((!Users_Model.checkIsFollowingUser(toUserId)) && (!Users_Model.checkIsBlockingUser(toUserId))) {
                addEntry(Chat_Constants.ToCategoryId.Private, toUserId, _getLatestTimestamp(msgList));
            }
        }
        const preferredStrangerId = openToTarget?.toUserId;
        if (
            (preferredStrangerId != null)
            && (!Users_Model.checkIsFollowingUser(preferredStrangerId))
            && (!Users_Model.checkIsBlockingUser(preferredStrangerId))
        ) {
            addEntry(Chat_Constants.ToCategoryId.Private, preferredStrangerId, 0);
        }
    }

    return Array.from(entries.values()).sort((a, b) => b.latestTimestamp - a.latestTimestamp);
}

function _safeText(textType: Lang_TextType.TextType, languageType?: Lang_Constants.LanguageType): string {
    try {
        return Lang_Utils.getText(textType, languageType);
    } catch {
        return "";
    }
}

export async function resolveChatTargetDisplay(
    target: Pick<ChatTargetItem, "toCategory" | "toTarget">,
    currentLanguageType: Lang_Constants.LanguageType,
): Promise<ChatTargetDisplay> {
    const { toCategory, toTarget } = target;

    if (toCategory === Chat_Constants.ToCategoryId.PublicChannel) {
        const channelLang = toTarget === Chat_Constants.PublicChannelId.PublicCn
            ? Lang_Constants.LanguageType.Chinese
            : (toTarget === Chat_Constants.PublicChannelId.PublicEn
                ? Lang_Constants.LanguageType.English
                : currentLanguageType);
        const typeLabel = _safeText(Lang_TextType.TextType.B0376, channelLang);
        const nameLabel = (() => {
            try {
                return Lang_Utils.getChatChannelName(toTarget, channelLang) ?? Lang_Constants.UndefinedError;
            } catch {
                return `#${toTarget}`;
            }
        })();
        return {
            typeLabel,
            nameLabel,
            isTypeHighlighted: false,
            isNameHighlighted: false,
            onlineStateId: null,
        };
    }

    if (toCategory === Chat_Constants.ToCategoryId.WarAndTeam) {
        const divider = Chat_Constants.Common.TeamDivider;
        const teamIndex = toTarget % divider;
        const warId = Math.floor(toTarget / divider);
        const ongoingWar = Helpers_GameFlow.getOngoingWar();
        const isCurrentWar = ongoingWar?.getWarId() === warId;

        if (!isCurrentWar) {
            const warType = await MultiPlayerWar_Model_MpwModel.getWarType(warId).catch(() => null);
            const warTypeName = warType == null ? Lang_Constants.UndefinedError : (Lang_Utils.getWarTypeName(warType) ?? Lang_Constants.UndefinedError);
            const teamName = teamIndex === 0
                ? _safeText(Lang_TextType.TextType.B0379, currentLanguageType)
                : (Lang_Utils.getPlayerTeamName(teamIndex) ?? Lang_Constants.UndefinedError);
            return {
                typeLabel: `${warTypeName} #${warId}`,
                nameLabel: teamName,
                isTypeHighlighted: false,
                isNameHighlighted: false,
                onlineStateId: null,
            };
        }

        const selfTeamIndex = ongoingWar instanceof MultiPlayerWar_Model_MpwWar.MpwWar
            ? ongoingWar.getPlayerManager().getPlayerLoggedIn()?.getTeamIndex()
            : undefined;
        const isOwnTeam = (teamIndex !== 0) && (teamIndex === selfTeamIndex);
        const nameLabel = teamIndex === 0
            ? _safeText(Lang_TextType.TextType.B0379, currentLanguageType)
            : (isOwnTeam
                ? `${_safeText(Lang_TextType.TextType.B1342, currentLanguageType)} (${Lang_Utils.getPlayerShortTeamName(teamIndex) ?? teamIndex})`
                : (Lang_Utils.getPlayerTeamName(teamIndex) ?? Lang_Constants.UndefinedError));
        return {
            typeLabel: `${_safeText(Lang_TextType.TextType.B1341, currentLanguageType)} #${warId}`,
            nameLabel,
            isTypeHighlighted: true,
            isNameHighlighted: isOwnTeam,
            onlineStateId: null,
        };
    }

    if (toCategory === Chat_Constants.ToCategoryId.WarAndSelf) {
        const warId = Math.floor(toTarget / Chat_Constants.Common.TeamDivider);
        const ongoingWar = Helpers_GameFlow.getOngoingWar();
        const isCurrentWar = ongoingWar?.getWarId() === warId;
        const typeLabel = isCurrentWar
            ? `${_safeText(Lang_TextType.TextType.B1341, currentLanguageType)} #${warId}`
            : await (async () => {
                const warType = await MultiPlayerWar_Model_MpwModel.getWarType(warId).catch(() => null);
                const warTypeName = warType == null ? Lang_Constants.UndefinedError : (Lang_Utils.getWarTypeName(warType) ?? Lang_Constants.UndefinedError);
                return `${warTypeName} #${warId}`;
            })();
        return {
            typeLabel,
            nameLabel: _safeText(Lang_TextType.TextType.B1367, currentLanguageType),
            isTypeHighlighted: isCurrentWar,
            isNameHighlighted: true,
            onlineStateId: null,
        };
    }

    if (toCategory === Chat_Constants.ToCategoryId.Private) {
        const [onlineState, nickname] = await Promise.all([
            Users_Model.getUserOnlineState(toTarget).catch(() => null),
            Users_Model.getUserNickname(toTarget).catch(() => null),
        ]);
        return {
            typeLabel: _safeText(Lang_TextType.TextType.B0378, currentLanguageType),
            nameLabel: nickname ?? `#${toTarget}`,
            isTypeHighlighted: false,
            isNameHighlighted: false,
            onlineStateId: VisualAssets_ColorTokens.getOnlineStateId(onlineState, Timer_TimerModel.getServerTimestamp()),
        };
    }

    if (toCategory === Chat_Constants.ToCategoryId.McrRoom) {
        const roomInfo = await MultiCustomRoom_Model_McrModel.getRoomStaticInfo(toTarget).catch(() => null);
        const hasFog = !!roomInfo?.getSettingsForCommon()?.getInstanceWarRule()?.getWarRuleCommonData()?.getHasFogByDefault();
        const typeLabel = `${Lang_Utils.getWarTypeName(hasFog ? WarTypes_Constants.WarTypeId.McwFog : WarTypes_Constants.WarTypeId.McwStd) ?? "MCR"} #${toTarget}`;
        const settingsForMcw = roomInfo?.getSettingsForMcw();
        const warName = settingsForMcw?.getWarName();
        const nameLabel = warName
            ? warName
            : (settingsForMcw != null
                ? ((await NormalMap_Model_NormalMapModel.getMapNameInCurrentLanguage(settingsForMcw.getNormalMapId()).catch(() => null)) ?? Lang_Constants.UndefinedError)
                : "");
        return {
            typeLabel,
            nameLabel,
            isTypeHighlighted: false,
            isNameHighlighted: false,
            onlineStateId: null,
        };
    }

    if (toCategory === Chat_Constants.ToCategoryId.CcrRoom) {
        const roomInfo = await CoopCustomRoom_Model_CcrModel.getRoomStaticInfo(toTarget).catch(() => null);
        const hasFog = !!roomInfo?.getSettingsForCommon()?.getInstanceWarRule()?.getWarRuleCommonData()?.getHasFogByDefault();
        const typeLabel = `${Lang_Utils.getWarTypeName(hasFog ? WarTypes_Constants.WarTypeId.CcwFog : WarTypes_Constants.WarTypeId.CcwStd) ?? "CCR"} #${toTarget}`;
        const settingsForCcw = roomInfo?.getSettingsForCcw();
        const warName = settingsForCcw?.getWarName();
        const nameLabel = warName
            ? warName
            : (settingsForCcw != null
                ? ((await NormalMap_Model_NormalMapModel.getMapNameInCurrentLanguage(settingsForCcw.getNormalMapId()).catch(() => null)) ?? Lang_Constants.UndefinedError)
                : "");
        return {
            typeLabel,
            nameLabel,
            isTypeHighlighted: false,
            isNameHighlighted: false,
            onlineStateId: null,
        };
    }

    if (toCategory === Chat_Constants.ToCategoryId.MfrRoom) {
        const roomInfo = await MultiFreeRoom_Model_MfrModel.getRoomStaticInfo(toTarget).catch(() => null);
        const hasFog = !!roomInfo?.getSettingsForMfw()?.getInitialWarData()?.getSettingsForCommon()?.getInstanceWarRule()?.getWarRuleCommonData()?.getHasFogByDefault();
        const typeLabel = `${Lang_Utils.getWarTypeName(hasFog ? WarTypes_Constants.WarTypeId.MfwFog : WarTypes_Constants.WarTypeId.MfwStd) ?? "MFR"} #${toTarget}`;
        const nameLabel = roomInfo == null
            ? ""
            : (roomInfo.getSettingsForMfw()?.getWarName() ?? _safeText(Lang_TextType.TextType.B0555, currentLanguageType));
        return {
            typeLabel,
            nameLabel,
            isTypeHighlighted: false,
            isNameHighlighted: false,
            onlineStateId: null,
        };
    }

    const briefInfo = await Users_Model.getUserBriefInfo(toTarget).catch(() => null);
    return {
        typeLabel: _safeText(Lang_TextType.TextType.B0892, currentLanguageType),
        nameLabel: briefInfo?.getNickname() ?? `#${toTarget}`,
        isTypeHighlighted: false,
        isNameHighlighted: false,
        onlineStateId: null,
    };
}
