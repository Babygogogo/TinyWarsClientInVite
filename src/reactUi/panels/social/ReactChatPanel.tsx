import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { HelpCircle, MessageSquare, RefreshCw, Send } from "lucide-react";
import {
    AuxiliaryTypes_ChatToTarget,
    Chat_Constants,
    Chat_Gateway,
    Chat_Provider,
    CoopCustomRoom_Model_CcrModel,
    FloatText,
    GamePanels_Dict,
    GamePanels_Manager,
    Helpers_GameFlow,
    Helpers_ImageSource,
    Helpers_Misc,
    Keyboard_KbTypes,
    Lang_Constants,
    Lang_TextType,
    Lang_Utils,
    MultiCustomRoom_Model_McrModel,
    MultiFreeRoom_Model_MfrModel,
    MultiPlayerWar_Model_MpwModel,
    MultiPlayerWar_Model_MpwWar,
    NormalMap_Model_NormalMapModel,
    Sounds_Constants,
    Sounds_SoundPlayer,
    Timer_TimerModel,
    Users_Model,
    WarTypes_Constants,
    type AuxiliaryTypes_AuxiliaryTypes,
    type Chat_View_ChatPanel,
    type GamePanels_Types,
} from "../../../internal.ts";
import type { ChatMessage } from "../../../proto/schema/CommonProto/Chat/ChatMessage.ts";
import { SpriteImage } from "../../components/SpriteImage.tsx";
import { TwButton, TwEmptyState, TwModalFrame, TwTabs } from "../../components/primitives.tsx";
import { useGameLanguage } from "../../hooks/useGameLanguage.tsx";
import { useModalKeyboard } from "../../hooks/useModalKeyboard.tsx";
import { useNotify } from "../../hooks/useNotify.tsx";

let _preferredChatToTarget          = new AuxiliaryTypes_ChatToTarget.ChatToTarget();
const _preferredChatToTargetDict    = new Map<Chat_Constants.MainCategoryId, AuxiliaryTypes_ChatToTarget.ChatToTarget>();

const MAIN_CATEGORIES: readonly Chat_Constants.MainCategoryId[] = [
    Chat_Constants.MainCategoryId.PublicChannel,
    Chat_Constants.MainCategoryId.War,
    Chat_Constants.MainCategoryId.Room,
    Chat_Constants.MainCategoryId.Following,
    Chat_Constants.MainCategoryId.Stranger,
    Chat_Constants.MainCategoryId.MapReview,
];

interface ResolvedTargetItem {
    toCategory  : Chat_Constants.ToCategoryId;
    toTarget    : number;
    typeLabel   : string;
    nameLabel   : string;
    typeGreen   : boolean;
    nameGreen   : boolean;
    onlineColor : string | null;
    hasRed      : boolean;
}

interface ResolvedMessageItem {
    messageId   : number;
    fromUserId  : number;
    nickname    : string;
    avatarId    : number;
    medalId     : number | null;
    onlineColor : string;
    timeText    : string;
    content     : string;
    isBlocked   : boolean;
    isSelf      : boolean;
}

function getMainCategoryLabel(cat: Chat_Constants.MainCategoryId): string {
    switch (cat) {
        case Chat_Constants.MainCategoryId.PublicChannel : return Lang_Utils.getText(Lang_TextType.TextType.B0376) ?? "Public";
        case Chat_Constants.MainCategoryId.War           : return Lang_Utils.getText(Lang_TextType.TextType.B0719) ?? "War";
        case Chat_Constants.MainCategoryId.Room          : return Lang_Utils.getText(Lang_TextType.TextType.B0405) ?? "Room";
        case Chat_Constants.MainCategoryId.Following     : return Lang_Utils.getText(Lang_TextType.TextType.B0997) ?? "Following";
        case Chat_Constants.MainCategoryId.Stranger      : return Lang_Utils.getText(Lang_TextType.TextType.B0998) ?? "Stranger";
        case Chat_Constants.MainCategoryId.MapReview     : return Lang_Utils.getText(Lang_TextType.TextType.B0892) ?? "Map Review";
        default                                          : return Lang_Constants.UndefinedError;
    }
}

function checkIsEmptyChatToTarget(t: AuxiliaryTypes_ChatToTarget.ChatToTarget): boolean {
    return (t.toCcrRoomId == null)
        && (t.toMapReviewTarget == null)
        && (t.toMcrRoomId == null)
        && (t.toMfrRoomId == null)
        && (t.toUserId == null)
        && (t.toPublicChannel == null)
        && (t.toWarAndTeam == null)
        && (t.toWarAndSelf == null);
}

function getDefaultSelectedMainCategory(t: AuxiliaryTypes_ChatToTarget.ChatToTarget): Chat_Constants.MainCategoryId {
    if (t.toCcrRoomId != null || t.toMcrRoomId != null || t.toMfrRoomId != null) {
        return Chat_Constants.MainCategoryId.Room;
    } else if (t.toMapReviewTarget != null) {
        return Chat_Constants.MainCategoryId.MapReview;
    } else if (t.toUserId != null) {
        return Users_Model.checkIsFollowingUser(t.toUserId) ? Chat_Constants.MainCategoryId.Following : Chat_Constants.MainCategoryId.Stranger;
    } else if (t.toWarAndTeam != null || t.toWarAndSelf != null) {
        return Chat_Constants.MainCategoryId.War;
    }
    return Chat_Constants.MainCategoryId.PublicChannel;
}

function getDefaultSelectedToCategory(t: AuxiliaryTypes_ChatToTarget.ChatToTarget): Chat_Constants.ToCategoryId | null {
    if (t.toCcrRoomId != null) { return Chat_Constants.ToCategoryId.CcrRoom; }
    if (t.toMapReviewTarget != null) { return Chat_Constants.ToCategoryId.MapReview; }
    if (t.toMcrRoomId != null) { return Chat_Constants.ToCategoryId.McrRoom; }
    if (t.toMfrRoomId != null) { return Chat_Constants.ToCategoryId.MfrRoom; }
    if (t.toUserId != null) { return Chat_Constants.ToCategoryId.Private; }
    if (t.toWarAndTeam != null) { return Chat_Constants.ToCategoryId.WarAndTeam; }
    if (t.toWarAndSelf != null) { return Chat_Constants.ToCategoryId.WarAndSelf; }
    if (t.toPublicChannel != null) { return Chat_Constants.ToCategoryId.PublicChannel; }
    return null;
}

function getDefaultSelectedToTarget(t: AuxiliaryTypes_ChatToTarget.ChatToTarget): number | null {
    return t.toCcrRoomId
        ?? t.toMapReviewTarget
        ?? t.toMcrRoomId
        ?? t.toMfrRoomId
        ?? t.toUserId
        ?? t.toWarAndTeam
        ?? t.toWarAndSelf
        ?? t.toPublicChannel
        ?? null;
}

function makeChatToTarget(toCategory: Chat_Constants.ToCategoryId, toTarget: number): AuxiliaryTypes_ChatToTarget.ChatToTarget {
    if (toCategory === Chat_Constants.ToCategoryId.CcrRoom) { return new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toCcrRoomId : toTarget }); }
    if (toCategory === Chat_Constants.ToCategoryId.MapReview) { return new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toMapReviewTarget : toTarget }); }
    if (toCategory === Chat_Constants.ToCategoryId.McrRoom) { return new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toMcrRoomId : toTarget }); }
    if (toCategory === Chat_Constants.ToCategoryId.MfrRoom) { return new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toMfrRoomId : toTarget }); }
    if (toCategory === Chat_Constants.ToCategoryId.Private) { return new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toUserId : toTarget }); }
    if (toCategory === Chat_Constants.ToCategoryId.PublicChannel) { return new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toPublicChannel : toTarget }); }
    if (toCategory === Chat_Constants.ToCategoryId.WarAndTeam) { return new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toWarAndTeam : toTarget }); }
    if (toCategory === Chat_Constants.ToCategoryId.WarAndSelf) { return new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toWarAndSelf : toTarget }); }
    return new AuxiliaryTypes_ChatToTarget.ChatToTarget();
}

function checkIsMessageInMainCategory(
    mainCategory: Chat_Constants.MainCategoryId,
    toCategory: Chat_Constants.ToCategoryId,
    toTarget: number,
    fromUserId: AuxiliaryTypes_AuxiliaryTypes.Undefinable<number>,
): boolean {
    if (mainCategory === Chat_Constants.MainCategoryId.PublicChannel) {
        return toCategory === Chat_Constants.ToCategoryId.PublicChannel;
    } else if (mainCategory === Chat_Constants.MainCategoryId.Room) {
        return (toCategory === Chat_Constants.ToCategoryId.CcrRoom) || (toCategory === Chat_Constants.ToCategoryId.McrRoom) || (toCategory === Chat_Constants.ToCategoryId.MfrRoom);
    } else if (mainCategory === Chat_Constants.MainCategoryId.War) {
        return (toCategory === Chat_Constants.ToCategoryId.WarAndTeam) || (toCategory === Chat_Constants.ToCategoryId.WarAndSelf);
    } else if (mainCategory === Chat_Constants.MainCategoryId.Following) {
        return (toCategory === Chat_Constants.ToCategoryId.Private)
            && (Users_Model.checkIsFollowingUser(toTarget) || Users_Model.checkIsFollowingUser(fromUserId));
    } else if (mainCategory === Chat_Constants.MainCategoryId.Stranger) {
        return (toCategory === Chat_Constants.ToCategoryId.Private)
            && !Users_Model.checkIsFollowingUser(toTarget)
            && !Users_Model.checkIsFollowingUser(fromUserId);
    } else if (mainCategory === Chat_Constants.MainCategoryId.MapReview) {
        return toCategory === Chat_Constants.ToCategoryId.MapReview;
    }
    return false;
}

function getLatestTimestamp(msgList: ChatMessage[] | null | undefined): number {
    let ts = 0;
    for (const msg of msgList ?? []) {
        ts = Math.max(ts, msg.getTimestamp());
    }
    return ts;
}

function getOnlineColor(state: AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_AuxiliaryTypes.UserOnlineState>): string {
    if ((state == null) || (!state.isOnline)) {
        return "var(--tw-danger)";
    }
    return (Timer_TimerModel.getServerTimestamp() - state.lastActivityTimestamp > 60)
        ? "var(--tw-warning)"
        : "var(--tw-success)";
}

async function resolveTargetList(
    mainCategory: Chat_Constants.MainCategoryId,
    chatToTarget: AuxiliaryTypes_ChatToTarget.ChatToTarget,
): Promise<ResolvedTargetItem[]> {
    const rawList: { toCategory: Chat_Constants.ToCategoryId; toTarget: number; timestamp: number }[] = [];
    const hasKey = (cat: Chat_Constants.ToCategoryId, target: number): boolean => rawList.some(v => v.toCategory === cat && v.toTarget === target);
    const selfUserId = Users_Model.getSelfUserId();

    if (mainCategory === Chat_Constants.MainCategoryId.PublicChannel) {
        for (const [toChannelId, msgList] of Chat_Provider.getMessagesForCategory(Chat_Constants.ToCategoryId.PublicChannel)) {
            rawList.push({ toCategory : Chat_Constants.ToCategoryId.PublicChannel, toTarget : toChannelId, timestamp : getLatestTimestamp(msgList) });
        }
        if (!hasKey(Chat_Constants.ToCategoryId.PublicChannel, Chat_Constants.PublicChannelId.PublicCn)) {
            rawList.push({ toCategory : Chat_Constants.ToCategoryId.PublicChannel, toTarget : Chat_Constants.PublicChannelId.PublicCn, timestamp : 0 });
        }
        if (!hasKey(Chat_Constants.ToCategoryId.PublicChannel, Chat_Constants.PublicChannelId.PublicEn)) {
            rawList.push({ toCategory : Chat_Constants.ToCategoryId.PublicChannel, toTarget : Chat_Constants.PublicChannelId.PublicEn, timestamp : 0 });
        }
    } else if (mainCategory === Chat_Constants.MainCategoryId.War) {
        for (const [toWarAndTeam, msgList] of Chat_Provider.getMessagesForCategory(Chat_Constants.ToCategoryId.WarAndTeam)) {
            rawList.push({ toCategory : Chat_Constants.ToCategoryId.WarAndTeam, toTarget : toWarAndTeam, timestamp : getLatestTimestamp(msgList) });
        }
        for (const [toWarAndSelf, msgList] of Chat_Provider.getMessagesForCategory(Chat_Constants.ToCategoryId.WarAndSelf)) {
            rawList.push({ toCategory : Chat_Constants.ToCategoryId.WarAndSelf, toTarget : toWarAndSelf, timestamp : getLatestTimestamp(msgList) });
        }
        if (selfUserId != null) {
            for (const warId of await MultiPlayerWar_Model_MpwModel.getJoinedMpwIdArray() ?? []) {
                const warProgressInfo = await MultiPlayerWar_Model_MpwModel.getWarProgressInfo(warId);
                if ((warProgressInfo != null) && (!warProgressInfo.getIsEnded())) {
                    const toWarAndTeam1 = warId * Chat_Constants.Common.TeamDivider;
                    if (!hasKey(Chat_Constants.ToCategoryId.WarAndTeam, toWarAndTeam1)) {
                        rawList.push({ toCategory : Chat_Constants.ToCategoryId.WarAndTeam, toTarget : toWarAndTeam1, timestamp : 0 });
                    }
                    const selfPlayerInfo = (await MultiPlayerWar_Model_MpwModel.getWarSettings(warId))?.getPlayerInfoArray().find(v => (v.getUserId() ?? 0) == selfUserId);
                    const toWarAndTeam2  = toWarAndTeam1 + (selfPlayerInfo?.getTeamIndex() ?? 0);
                    if (!hasKey(Chat_Constants.ToCategoryId.WarAndTeam, toWarAndTeam2)) {
                        rawList.push({ toCategory : Chat_Constants.ToCategoryId.WarAndTeam, toTarget : toWarAndTeam2, timestamp : 0 });
                    }
                    const toWarAndSelf = warId * Chat_Constants.Common.TeamDivider + (selfPlayerInfo?.getPlayerIndex() ?? 0);
                    if (!hasKey(Chat_Constants.ToCategoryId.WarAndSelf, toWarAndSelf)) {
                        rawList.push({ toCategory : Chat_Constants.ToCategoryId.WarAndSelf, toTarget : toWarAndSelf, timestamp : 0 });
                    }
                }
            }
        }
    } else if (mainCategory === Chat_Constants.MainCategoryId.Room) {
        for (const [toRoomId, msgList] of Chat_Provider.getMessagesForCategory(Chat_Constants.ToCategoryId.McrRoom)) {
            if (await MultiCustomRoom_Model_McrModel.getRoomStaticInfo(toRoomId)) {
                rawList.push({ toCategory : Chat_Constants.ToCategoryId.McrRoom, toTarget : toRoomId, timestamp : getLatestTimestamp(msgList) });
            }
        }
        for (const [toRoomId, msgList] of Chat_Provider.getMessagesForCategory(Chat_Constants.ToCategoryId.CcrRoom)) {
            if (await CoopCustomRoom_Model_CcrModel.getRoomStaticInfo(toRoomId)) {
                rawList.push({ toCategory : Chat_Constants.ToCategoryId.CcrRoom, toTarget : toRoomId, timestamp : getLatestTimestamp(msgList) });
            }
        }
        for (const [toRoomId, msgList] of Chat_Provider.getMessagesForCategory(Chat_Constants.ToCategoryId.MfrRoom)) {
            if (await MultiFreeRoom_Model_MfrModel.getRoomStaticInfo(toRoomId)) {
                rawList.push({ toCategory : Chat_Constants.ToCategoryId.MfrRoom, toTarget : toRoomId, timestamp : getLatestTimestamp(msgList) });
            }
        }
        for (const roomId of await MultiCustomRoom_Model_McrModel.getJoinedRoomIdArray(false) ?? []) {
            if (!hasKey(Chat_Constants.ToCategoryId.McrRoom, roomId)) {
                rawList.push({ toCategory : Chat_Constants.ToCategoryId.McrRoom, toTarget : roomId, timestamp : 0 });
            }
        }
        for (const roomId of await CoopCustomRoom_Model_CcrModel.getJoinedRoomIdArray(false) ?? []) {
            if (!hasKey(Chat_Constants.ToCategoryId.CcrRoom, roomId)) {
                rawList.push({ toCategory : Chat_Constants.ToCategoryId.CcrRoom, toTarget : roomId, timestamp : 0 });
            }
        }
        for (const roomId of await MultiFreeRoom_Model_MfrModel.getJoinedRoomIdArray(false) ?? []) {
            if (!hasKey(Chat_Constants.ToCategoryId.MfrRoom, roomId)) {
                rawList.push({ toCategory : Chat_Constants.ToCategoryId.MfrRoom, toTarget : roomId, timestamp : 0 });
            }
        }
    } else if (mainCategory === Chat_Constants.MainCategoryId.MapReview) {
        for (const [toMapReviewTarget, msgList] of Chat_Provider.getMessagesForCategory(Chat_Constants.ToCategoryId.MapReview)) {
            rawList.push({ toCategory : Chat_Constants.ToCategoryId.MapReview, toTarget : toMapReviewTarget, timestamp : getLatestTimestamp(msgList) });
        }
        if ((chatToTarget.toMapReviewTarget != null) && !hasKey(Chat_Constants.ToCategoryId.MapReview, chatToTarget.toMapReviewTarget)) {
            rawList.push({ toCategory : Chat_Constants.ToCategoryId.MapReview, toTarget : chatToTarget.toMapReviewTarget, timestamp : 0 });
        }
        if ((selfUserId != null) && !hasKey(Chat_Constants.ToCategoryId.MapReview, selfUserId)) {
            rawList.push({ toCategory : Chat_Constants.ToCategoryId.MapReview, toTarget : selfUserId, timestamp : 0 });
        }
    } else if (mainCategory === Chat_Constants.MainCategoryId.Following) {
        for (const [toUserId, msgList] of Chat_Provider.getMessagesForCategory(Chat_Constants.ToCategoryId.Private)) {
            if (Users_Model.checkIsFollowingUser(toUserId) && !Users_Model.checkIsBlockingUser(toUserId)) {
                rawList.push({ toCategory : Chat_Constants.ToCategoryId.Private, toTarget : toUserId, timestamp : getLatestTimestamp(msgList) });
            }
        }
        for (const toUserId of Users_Model.getSelfInfo()?.getUserRelationInfo()?.getFollowingUserIdArray() ?? []) {
            if (!Users_Model.checkIsBlockingUser(toUserId) && !hasKey(Chat_Constants.ToCategoryId.Private, toUserId)) {
                rawList.push({ toCategory : Chat_Constants.ToCategoryId.Private, toTarget : toUserId, timestamp : 0 });
            }
        }
    } else if (mainCategory === Chat_Constants.MainCategoryId.Stranger) {
        for (const [toUserId, msgList] of Chat_Provider.getMessagesForCategory(Chat_Constants.ToCategoryId.Private)) {
            if (!Users_Model.checkIsFollowingUser(toUserId) && !Users_Model.checkIsBlockingUser(toUserId)) {
                rawList.push({ toCategory : Chat_Constants.ToCategoryId.Private, toTarget : toUserId, timestamp : getLatestTimestamp(msgList) });
            }
        }
        const toUserId = chatToTarget.toUserId;
        if ((toUserId != null) && !Users_Model.checkIsFollowingUser(toUserId) && !Users_Model.checkIsBlockingUser(toUserId) && !hasKey(Chat_Constants.ToCategoryId.Private, toUserId)) {
            rawList.push({ toCategory : Chat_Constants.ToCategoryId.Private, toTarget : toUserId, timestamp : 0 });
        }
    }

    rawList.sort((a, b) => b.timestamp - a.timestamp);

    return Promise.all(rawList.map(async ({ toCategory, toTarget }) => {
        let typeLabel = "";
        let nameLabel = "";
        let typeGreen = false;
        let nameGreen = false;
        let onlineColor: string | null = null;

        if (toCategory === Chat_Constants.ToCategoryId.PublicChannel) {
            const languageType = toTarget === Chat_Constants.PublicChannelId.PublicCn
                ? Lang_Constants.LanguageType.Chinese
                : (toTarget === Chat_Constants.PublicChannelId.PublicEn ? Lang_Constants.LanguageType.English : Lang_Utils.getCurrentLanguageType());
            typeLabel = Lang_Utils.getText(Lang_TextType.TextType.B0376, languageType) ?? "";
            nameLabel = Lang_Utils.getChatChannelName(toTarget, languageType) ?? Lang_Constants.UndefinedError;
        } else if (toCategory === Chat_Constants.ToCategoryId.WarAndTeam) {
            const divider   = Chat_Constants.Common.TeamDivider;
            const teamIndex = toTarget % divider;
            const warId     = Math.floor(toTarget / divider);
            const warType   = await MultiPlayerWar_Model_MpwModel.getWarType(warId);
            const war       = Helpers_GameFlow.getOngoingWar();
            if (war?.getWarId() !== warId) {
                typeLabel = `${warType == null ? Lang_Constants.UndefinedError : Lang_Utils.getWarTypeName(warType) ?? Lang_Constants.UndefinedError} #${warId}`;
                nameLabel = `${teamIndex === 0 ? Lang_Utils.getText(Lang_TextType.TextType.B0379) : Lang_Utils.getPlayerTeamName(teamIndex)}`;
            } else {
                typeLabel = `${Lang_Utils.getText(Lang_TextType.TextType.B1341)} #${warId}`;
                typeGreen = true;
                if (teamIndex === 0) {
                    nameLabel = Lang_Utils.getText(Lang_TextType.TextType.B0379) ?? "";
                } else if ((war instanceof MultiPlayerWar_Model_MpwWar.MpwWar) && (teamIndex === war.getPlayerManager().getPlayerLoggedIn()?.getTeamIndex())) {
                    nameLabel = `${Lang_Utils.getText(Lang_TextType.TextType.B1342)} (${Lang_Utils.getPlayerShortTeamName(teamIndex)})`;
                    nameGreen = true;
                } else {
                    nameLabel = Lang_Utils.getPlayerTeamName(teamIndex) ?? Lang_Constants.UndefinedError;
                }
            }
        } else if (toCategory === Chat_Constants.ToCategoryId.WarAndSelf) {
            const warId   = Math.floor(toTarget / Chat_Constants.Common.TeamDivider);
            const warType = await MultiPlayerWar_Model_MpwModel.getWarType(warId);
            nameLabel     = Lang_Utils.getText(Lang_TextType.TextType.B1367) ?? "";
            nameGreen     = true;
            if (Helpers_GameFlow.getOngoingWar()?.getWarId() !== warId) {
                typeLabel = `${warType == null ? Lang_Constants.UndefinedError : Lang_Utils.getWarTypeName(warType) ?? Lang_Constants.UndefinedError} #${warId}`;
            } else {
                typeLabel = `${Lang_Utils.getText(Lang_TextType.TextType.B1341)} #${warId}`;
                typeGreen = true;
            }
        } else if (toCategory === Chat_Constants.ToCategoryId.Private) {
            typeLabel   = Lang_Utils.getText(Lang_TextType.TextType.B0378) ?? "";
            onlineColor = getOnlineColor(await Users_Model.getUserOnlineState(toTarget));
            nameLabel   = (await Users_Model.getUserNickname(toTarget)) ?? Lang_Constants.UndefinedError;
        } else if (toCategory === Chat_Constants.ToCategoryId.McrRoom) {
            const roomInfo = await MultiCustomRoom_Model_McrModel.getRoomStaticInfo(toTarget);
            const hasFog   = roomInfo?.getSettingsForCommon()?.getInstanceWarRule()?.getWarRuleCommonData()?.getHasFogByDefault();
            typeLabel      = `${Lang_Utils.getWarTypeName(hasFog ? WarTypes_Constants.WarTypeId.McwFog : WarTypes_Constants.WarTypeId.McwStd)} #${toTarget}`;
            if (roomInfo != null) {
                const settings = Helpers_Misc.getExisted(roomInfo.getSettingsForMcw());
                nameLabel      = settings.getWarName() || (await NormalMap_Model_NormalMapModel.getMapNameInCurrentLanguage(settings.getNormalMapId()) ?? Lang_Constants.UndefinedError);
            }
        } else if (toCategory === Chat_Constants.ToCategoryId.CcrRoom) {
            const roomInfo = await CoopCustomRoom_Model_CcrModel.getRoomStaticInfo(toTarget);
            const hasFog   = roomInfo?.getSettingsForCommon()?.getInstanceWarRule()?.getWarRuleCommonData()?.getHasFogByDefault();
            typeLabel      = `${Lang_Utils.getWarTypeName(hasFog ? WarTypes_Constants.WarTypeId.CcwFog : WarTypes_Constants.WarTypeId.CcwStd)} #${toTarget}`;
            if (roomInfo != null) {
                const settings = Helpers_Misc.getExisted(roomInfo.getSettingsForCcw());
                nameLabel      = settings.getWarName() || (await NormalMap_Model_NormalMapModel.getMapNameInCurrentLanguage(settings.getNormalMapId()) ?? Lang_Constants.UndefinedError);
            }
        } else if (toCategory === Chat_Constants.ToCategoryId.MfrRoom) {
            const roomInfo = await MultiFreeRoom_Model_MfrModel.getRoomStaticInfo(toTarget);
            const hasFog   = roomInfo?.getSettingsForMfw()?.getInitialWarData()?.getSettingsForCommon()?.getInstanceWarRule()?.getWarRuleCommonData()?.getHasFogByDefault();
            typeLabel      = `${Lang_Utils.getWarTypeName(hasFog ? WarTypes_Constants.WarTypeId.MfwFog : WarTypes_Constants.WarTypeId.MfwStd)} #${toTarget}`;
            if (roomInfo != null) {
                nameLabel = roomInfo.getSettingsForMfw()?.getWarName() ?? Lang_Utils.getText(Lang_TextType.TextType.B0555) ?? "";
            }
        } else if (toCategory === Chat_Constants.ToCategoryId.MapReview) {
            typeLabel = Lang_Utils.getText(Lang_TextType.TextType.B0892) ?? "";
            nameLabel = (await Users_Model.getUserBriefInfo(toTarget))?.getNickname() ?? Lang_Constants.UndefinedError;
        }

        return {
            toCategory  : toCategory,
            toTarget    : toTarget,
            typeLabel   : typeLabel,
            nameLabel   : nameLabel,
            typeGreen   : typeGreen,
            nameGreen   : nameGreen,
            onlineColor : onlineColor,
            hasRed      : Chat_Provider.checkHasUnreadMessageForTarget(toCategory, toTarget),
        };
    }));
}

async function resolveMessages(
    toCategory: Chat_Constants.ToCategoryId,
    toTarget: number,
): Promise<ResolvedMessageItem[]> {
    const rawList    = Chat_Provider.getMessagesForCategory(toCategory).get(toTarget) ?? [];
    const selfUserId = Users_Model.getSelfUserId();
    return Promise.all(rawList.map(async msg => {
        const fromUserId = msg.getFromUserId();
        const isBlocked  = Users_Model.checkIsBlockingUser(fromUserId);
        const [userInfo, onlineState] = await Promise.all([
            Users_Model.getUserPublicInfo(fromUserId),
            Users_Model.getUserOnlineState(fromUserId),
        ]);
        return {
            messageId   : msg.getMessageId(),
            fromUserId  : fromUserId,
            nickname    : userInfo?.getNickname() || "???",
            avatarId    : userInfo?.getAvatarId() ?? 1,
            medalId     : userInfo?.getShowMedalIdArray()?.[0] ?? null,
            onlineColor : getOnlineColor(onlineState),
            timeText    : Lang_Utils.getTimestampShortText(msg.getTimestamp()),
            content     : isBlocked ? `(${Lang_Utils.getText(Lang_TextType.TextType.B1301)})` : (msg.getContent() ?? Lang_Constants.UndefinedError),
            isBlocked   : isBlocked,
            isSelf      : fromUserId === selfUserId,
        };
    }));
}

export function ReactChatPanel({
    config,
    openData,
}: {
    config   : GamePanels_Types.PanelConfig<Chat_View_ChatPanel.OpenData>;
    openData : Chat_View_ChatPanel.OpenData | undefined;
}): ReactNode {
    const langTick = useGameLanguage();

    const [mainCategory, setMainCategory] = useState<Chat_Constants.MainCategoryId>(() => {
        const t = openData?.toTarget;
        if ((t != null) && !checkIsEmptyChatToTarget(t)) {
            _preferredChatToTarget = t.clone();
            _preferredChatToTargetDict.set(getDefaultSelectedMainCategory(t), t.clone());
        }
        return getDefaultSelectedMainCategory(_preferredChatToTarget);
    });
    const [targets, setTargets]           = useState<ResolvedTargetItem[]>([]);
    const [selectedPair, setSelectedPair] = useState<{ toCategory: Chat_Constants.ToCategoryId; toTarget: number } | null>(null);
    const [messages, setMessages]         = useState<ResolvedMessageItem[]>([]);
    const [inputText, setInputText]       = useState("");
    const [rev, setRev]                   = useState(0);
    const [msgRev, setMsgRev]             = useState(0);
    const messagesEndRef                  = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        const t = openData?.toTarget;
        if ((t != null) && !checkIsEmptyChatToTarget(t)) {
            _preferredChatToTarget = t.clone();
            _preferredChatToTargetDict.set(getDefaultSelectedMainCategory(t), t.clone());
            setMainCategory(getDefaultSelectedMainCategory(_preferredChatToTarget));
        }
    }, [openData]);

    const selectTarget = useCallback((list: readonly ResolvedTargetItem[], cat: Chat_Constants.ToCategoryId | null, target: number | null) => {
        let found: ResolvedTargetItem | undefined;
        if ((cat != null) && (target != null)) {
            found = list.find(v => v.toCategory === cat && v.toTarget === target);
        }
        if (!found) {
            const preferredPub = Lang_Utils.getCurrentLanguageType() === Lang_Constants.LanguageType.Chinese
                ? Chat_Constants.PublicChannelId.PublicCn
                : Chat_Constants.PublicChannelId.PublicEn;
            found = list.find(v => v.toCategory !== Chat_Constants.ToCategoryId.PublicChannel || v.toTarget === (target ?? preferredPub))
                ?? list[0];
        }
        if (!found) {
            setSelectedPair(null);
            return;
        }
        setSelectedPair({ toCategory : found.toCategory, toTarget : found.toTarget });
        if (Chat_Provider.checkHasUnreadMessageForTarget(found.toCategory, found.toTarget)) {
            Chat_Gateway.reqUpdateReadProgress(
                found.toCategory,
                found.toTarget,
                Chat_Provider.getLatestMessageTimestamp(found.toCategory, found.toTarget),
            );
        }
        const chatToTarget = makeChatToTarget(found.toCategory, found.toTarget);
        _preferredChatToTarget = chatToTarget;
        _preferredChatToTargetDict.set(getDefaultSelectedMainCategory(chatToTarget), chatToTarget.clone());
    }, []);

    useEffect(() => {
        if (!openData) {
            return;
        }
        let cancelled = false;
        void resolveTargetList(mainCategory, openData.toTarget).then(list => {
            if (cancelled) {
                return;
            }
            setTargets(list);
            const pref = _preferredChatToTargetDict.get(mainCategory) ?? new AuxiliaryTypes_ChatToTarget.ChatToTarget();
            selectTarget(list, getDefaultSelectedToCategory(pref), getDefaultSelectedToTarget(pref));
        });
        return () => {
            cancelled = true;
        };
    }, [mainCategory, openData, langTick, rev, selectTarget]);

    useEffect(() => {
        if (!selectedPair) {
            setMessages([]);
            return;
        }
        let cancelled = false;
        void resolveMessages(selectedPair.toCategory, selectedPair.toTarget).then(list => {
            if (!cancelled) {
                setMessages(list);
                setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior : "auto" }), 0);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [selectedPair, langTick, msgRev, rev]);

    useNotify("MsgChatAddMessage", e => {
        const message       = Helpers_Misc.getExisted(Helpers_Misc.getExisted(e.data).msg.getMessage());
        const msgFromUserId = message.getFromUserId();
        if (msgFromUserId === Users_Model.getSelfUserId()) {
            setInputText("");
        }
        const msgToCategory = message.getToCategory() as Chat_Constants.ToCategoryId;
        const msgToTarget   = message.getToTarget();
        if (checkIsMessageInMainCategory(mainCategory, msgToCategory, msgToTarget, msgFromUserId)) {
            setRev(v => v + 1);
        }
    });
    useNotify("MsgChatDeleteMessage", e => {
        const deletedId = Helpers_Misc.getExisted(e.data).msg.getMessageId();
        if (messages.some(m => m.messageId === deletedId)) {
            setMsgRev(v => v + 1);
        }
    });
    useNotify("MsgChatGetAllMessages", () => setRev(v => v + 1));
    useNotify("MsgChatGetAllReadProgressList", () => setRev(v => v + 1));
    useNotify("MsgChatUpdateReadProgress", () => setRev(v => v + 1));

    const handleClose = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonCancel01);
        GamePanels_Manager.closePanel(config);
    };

    const handleSend = (): void => {
        const content = inputText.trim();
        if (!content) {
            return;
        }
        if (content.length > Chat_Constants.Common.MaxMessageLength) {
            FloatText.show(Lang_Utils.getText(Lang_TextType.TextType.B0375));
            return;
        }
        if (selectedPair) {
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
            Chat_Gateway.reqChatAddMessage(content, selectedPair.toCategory, selectedPair.toTarget);
        }
    };

    useModalKeyboard(openData != null, data => {
        const newKeys = data.newKeys;
        const allKeys = data.allKeys;
        if ((newKeys.has(Keyboard_KbTypes.KeyCode.Enter)) && (!allKeys.has(Keyboard_KbTypes.KeyCode.Shift))) {
            handleSend();
        } else if (newKeys.has(Keyboard_KbTypes.KeyCode.Escape)) {
            handleClose();
        }
    }, 2);

    if (!openData) {
        return null;
    }

    const handleRefresh = (): void => {
        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
        const currTime = Timer_TimerModel.getServerTimestamp();
        const cdTime   = Chat_Provider.getTimestampForNextReqAllMessages() - currTime;
        if (cdTime > 0) {
            FloatText.show(Lang_Utils.getFormattedText(Lang_TextType.TextType.F0026, cdTime));
        } else {
            Chat_Provider.setTimestampForNextReqAllMessages(currTime + 30);
            Chat_Gateway.reqGetAllMessages();
        }
    };

    return (
        <TwModalFrame
            isOpen={true}
            title={Lang_Utils.getText(Lang_TextType.TextType.B0383)}
            icon={<MessageSquare className="h-4 w-4" style={{ color : "var(--tw-accent-primary)" }} />}
            maxWidthClass="max-w-5xl"
            showCloseButton={true}
            closeOnBackdrop={true}
            onClose={handleClose}
            footer={(
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <TwButton
                            size="sm"
                            variant="secondary"
                            icon={<RefreshCw className="h-3.5 w-3.5" />}
                            onClick={handleRefresh}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0602)}
                        </TwButton>
                        <TwButton
                            size="sm"
                            variant="ghost"
                            icon={<HelpCircle className="h-4 w-4" />}
                            onClick={() => {
                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().CommonHelpPanel, {
                                    getContent : () => Lang_Utils.getText(Lang_TextType.TextType.A0870),
                                });
                            }}
                        >
                            {Lang_Utils.getText(Lang_TextType.TextType.B0143)}
                        </TwButton>
                    </div>

                    <TwButton variant="secondary" onClick={handleClose}>
                        {Lang_Utils.getText(Lang_TextType.TextType.B0146)}
                    </TwButton>
                </div>
            )}
        >
            <div className="space-y-3">
                {/* Main Category Tabs */}
                <TwTabs
                    activeId={mainCategory}
                    onSelect={cat => {
                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                        setMainCategory(cat);
                    }}
                    items={MAIN_CATEGORIES.map(cat => ({
                        id        : cat,
                        label     : getMainCategoryLabel(cat),
                        hasRedDot : Chat_Provider.checkHasUnreadMessageForMainCategory(cat),
                    }))}
                />

                {/* Target List + Message Feed */}
                <div className="grid gap-3 md:grid-cols-[240px_1fr]">
                    {/* Left Targets */}
                    <div className="tw-scrollbar tw-touch-scroll flex max-h-[48vh] flex-col gap-1.5 overflow-y-auto pr-1">
                        {targets.length === 0 ? (
                            <TwEmptyState text={Lang_Utils.getText(Lang_TextType.TextType.B0278)} />
                        ) : targets.map(t => {
                            const isSelected = (selectedPair?.toCategory === t.toCategory) && (selectedPair?.toTarget === t.toTarget);
                            return (
                                <button
                                    key={`${t.toCategory}-${t.toTarget}`}
                                    type="button"
                                    onClick={() => {
                                        Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                        selectTarget(targets, t.toCategory, t.toTarget);
                                    }}
                                    className="tw-chamfer-control cursor-pointer text-left transition hover:brightness-110"
                                    style={{
                                        background : isSelected ? "var(--tw-metallic-border-accent)" : "var(--tw-metallic-border)",
                                    }}
                                >
                                    <div
                                        className="tw-chamfer-control-inner space-y-0.5 px-3 py-2"
                                        style={{
                                            backgroundColor : isSelected ? "var(--tw-bg-subtle)" : "var(--tw-bg-elevated)",
                                        }}
                                    >
                                        <div className="flex items-center justify-between gap-1.5">
                                            <span
                                                className="truncate text-[11px] font-semibold"
                                                style={{ color : t.typeGreen ? "var(--tw-success)" : "var(--tw-text-muted)" }}
                                            >
                                                {t.typeLabel}
                                            </span>
                                            {t.hasRed && (
                                                <span
                                                    className="h-2 w-2 shrink-0 rounded-full"
                                                    style={{ backgroundColor : "var(--tw-danger)" }}
                                                />
                                            )}
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            {t.onlineColor && (
                                                <span
                                                    className="h-2 w-2 shrink-0 rounded-full"
                                                    style={{ backgroundColor : t.onlineColor }}
                                                />
                                            )}
                                            <span
                                                className="truncate text-xs font-bold"
                                                style={{ color : t.nameGreen ? "var(--tw-success)" : "var(--tw-text-primary)" }}
                                            >
                                                {t.nameLabel}
                                            </span>
                                        </div>
                                    </div>
                                </button>
                            );
                        })}
                    </div>

                    {/* Right Messages + Input */}
                    <div className="flex h-[48vh] flex-col gap-2.5">
                        <div className="tw-elevated-surface tw-scrollbar tw-touch-scroll flex-1 space-y-2 overflow-y-auto p-3">
                            {messages.length === 0 ? (
                                <TwEmptyState text={Lang_Utils.getText(Lang_TextType.TextType.B0381)} className="h-full" />
                            ) : (
                                <>
                                    {messages.map(msg => (
                                        <button
                                            key={msg.messageId}
                                            type="button"
                                            onClick={() => {
                                                Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.ButtonNeutral01);
                                                GamePanels_Manager.openPanel(GamePanels_Dict.getDict().ChatCommandPanel, {
                                                    messageId : msg.messageId,
                                                    userId    : msg.fromUserId,
                                                });
                                            }}
                                            className="flex w-full cursor-pointer items-start gap-2.5 border-b pb-2 text-left transition hover:bg-white/5"
                                            style={{ borderColor : "var(--tw-border-subtle)" }}
                                        >
                                            <div className="relative shrink-0">
                                                <div
                                                    className="overflow-hidden border"
                                                    style={{ borderColor : "var(--tw-border-strong)", backgroundColor : "var(--tw-bg-input)" }}
                                                >
                                                    <SpriteImage
                                                        atlas="userAvatar"
                                                        frameKey={Helpers_ImageSource.getUserAvatar(msg.avatarId)}
                                                        size={34}
                                                        alt={msg.nickname}
                                                    />
                                                </div>
                                                <span
                                                    className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full ring-2"
                                                    style={{
                                                        backgroundColor   : msg.onlineColor,
                                                        "--tw-ring-color" : "var(--tw-bg-elevated)",
                                                    } as Record<string, string>}
                                                />
                                            </div>
                                            <div className="min-w-0 flex-1 space-y-0.5">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span
                                                        className="text-xs font-bold"
                                                        style={{ color : msg.isSelf ? "var(--tw-success)" : "var(--tw-accent-primary)" }}
                                                    >
                                                        {msg.nickname}
                                                    </span>
                                                    {msg.medalId != null && (
                                                        <SpriteImage
                                                            atlas="medal"
                                                            frameKey={Helpers_ImageSource.getMedal(msg.medalId)}
                                                            size={16}
                                                        />
                                                    )}
                                                    <span className="font-mono text-[10px] tabular-nums" style={{ color : "var(--tw-text-muted)" }}>
                                                        {msg.timeText}
                                                    </span>
                                                </div>
                                                <div
                                                    className="text-xs leading-relaxed break-words whitespace-pre-wrap"
                                                    style={{ color : msg.isBlocked ? "var(--tw-text-muted)" : "var(--tw-text-primary)" }}
                                                >
                                                    {msg.content}
                                                </div>
                                            </div>
                                        </button>
                                    ))}
                                    <div ref={messagesEndRef} />
                                </>
                            )}
                        </div>

                        {/* Input Bar */}
                        <div className="flex items-center gap-2">
                            <div className="tw-chamfer-control flex-1" style={{ background : "var(--tw-metallic-border)" }}>
                                <div className="tw-chamfer-control-inner px-3" style={{ backgroundColor : "var(--tw-bg-input)" }}>
                                    <input
                                        type="text"
                                        maxLength={Chat_Constants.Common.MaxMessageLength}
                                        value={inputText}
                                        onChange={e => setInputText(e.target.value)}
                                        onKeyDown={e => {
                                            if ((e.key === "Enter") && (!e.shiftKey)) {
                                                e.preventDefault();
                                                handleSend();
                                            }
                                        }}
                                        placeholder={Lang_Utils.getText(Lang_TextType.TextType.B0383) ?? "Message..."}
                                        className="h-10 w-full bg-transparent text-sm outline-none placeholder:opacity-55"
                                        style={{ color : "var(--tw-text-primary)" }}
                                    />
                                </div>
                            </div>
                            <TwButton
                                variant="primary"
                                disabled={!selectedPair}
                                icon={<Send className="h-4 w-4" />}
                                onClick={handleSend}
                            >
                                {Lang_Utils.getText(Lang_TextType.TextType.B0380)}
                            </TwButton>
                        </div>
                    </div>
                </div>
            </div>
        </TwModalFrame>
    );
}
