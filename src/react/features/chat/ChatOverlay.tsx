import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
    ArrowDown,
    ChevronDown,
    ChevronUp,
    HelpCircle,
    RefreshCw,
    Send,
    UserPlus,
} from "lucide-react";
import {
    AppSessions_AuthUserStore,
    AuxiliaryTypes_ChatToTarget,
    Chat_Constants,
    Chat_Gateway,
    Chat_Provider,
    Chat_Store,
    Chat_Utils,
    Helpers_ImageSource,
    Lang_TextType,
    Lang_Utils,
    Timer_TimerModel,
    UiBridges_AppUiBridge,
    Users_Model,
    VisualAssets_ColorTokens,
} from "../../../internal.ts";
import { openPanelOrLegacy, openPanelOrLegacyUnsafe } from "../../bridge/ReactPanelRegistry.ts";
import { useExternalStoreSelector } from "../../hooks/useExternalStoreSelector.ts";
import { useLang } from "../../hooks/useLang.ts";
import { useViewportMode } from "../../hooks/useViewportMode.ts";
import { useVisualViewportInset } from "../../hooks/useVisualViewportInset.ts";
import { OnlineIndicator } from "../../primitives/Badge.tsx";
import { Button } from "../../primitives/Button.tsx";
import { Drawer } from "../../primitives/Drawer.tsx";
import { EmptyState } from "../../primitives/EmptyState.tsx";
import { Input } from "../../primitives/Input.tsx";
import { OverlayFooter, getOverlayHeaderIconButtonClassName } from "../../primitives/OverlayChrome.tsx";
import { SpriteIcon } from "../../primitives/SpriteIcon.tsx";
import { cn } from "../../utils/cn.ts";
import { ChatMessageActionPopover } from "./ChatCommandPopover.tsx";
import { openChatCommandPanel } from "./chatSliceStore.ts";
import {
    CHAT_MAIN_CATEGORIES,
    buildChatTargetList,
    getChatTargetKey,
    getDefaultSelectedMainCategory,
    getDefaultSelectedToCategory,
    getDefaultSelectedToTarget,
    getLastPreferredChatTarget,
    getPreferredChatTargetForCategory,
    rememberIncomingOpenTarget,
    rememberSelectedChatTarget,
    resolveChatTargetDisplay,
    resolveDefaultTargetInList,
    type ChatTargetDisplay,
    type ChatTargetItem,
} from "./chatTargets.ts";

const NEAR_BOTTOM_THRESHOLD_PX = 48;

const _chatStoreAdapter = {
    getSnapshot: () => Chat_Store.getSnapshot(),
    subscribe: (listener: Chat_Store.ChatStoreListener) => Chat_Store.subscribe(listener),
};

const _authStoreAdapter = {
    getSnapshot: () => AppSessions_AuthUserStore.getSnapshot(),
    subscribe: (listener: AppSessions_AuthUserStore.AuthUserListener) => AppSessions_AuthUserStore.subscribe(listener),
};

interface SenderMeta {
    readonly nickname: string;
    readonly avatarId: number;
    readonly medalId: number | null;
    readonly onlineStateId: VisualAssets_ColorTokens.OnlineStateId;
}

function _formatShortTimestamp(ts: number): string {
    try {
        return Lang_Utils.getTimestampShortText(ts);
    } catch {
        return "";
    }
}

export interface ChatOverlayProps {
    readonly open: boolean;
    readonly initialTarget: AuxiliaryTypes_ChatToTarget.ChatToTarget | null;
    readonly openNonce: number;
    readonly onClose: () => void;
}

export function ChatOverlay({ open, initialTarget, openNonce, onClose }: ChatOverlayProps) {
    const { t, tf, languageType } = useLang();
    const { mode } = useViewportMode();
    const { keyboardInsetBottom } = useVisualViewportInset();
    const isShortLandscape = mode === "mobileLandscapeShort";
    const isPortraitMobile = mode === "mobilePortrait";
    const isMobile = isPortraitMobile || isShortLandscape;

    const chatRevision = useExternalStoreSelector(_chatStoreAdapter, s => s.revision);
    const messagesByCategory = useExternalStoreSelector(_chatStoreAdapter, s => s.messagesByCategory);
    const unreadByCategory = useExternalStoreSelector(_chatStoreAdapter, s => s.unreadByCategory);
    const readProgressByCategory = useExternalStoreSelector(_chatStoreAdapter, s => s.readProgressByCategory);

    const selfUserId = useExternalStoreSelector(_authStoreAdapter, s => s.auth.userId);
    const followingUserIdArray = useExternalStoreSelector(_authStoreAdapter, s => s.relations.followingUserIdArray);
    const blockingUserIdArray = useExternalStoreSelector(_authStoreAdapter, s => s.relations.blockingUserIdArray);

    const blockingUserIdSet = useMemo(() => new Set<number>(blockingUserIdArray), [blockingUserIdArray]);
    const followingUserIdSet = useMemo(() => new Set<number>(followingUserIdArray), [followingUserIdArray]);

    const [activeMainCategory, setActiveMainCategory] = useState<Chat_Constants.MainCategoryId>(
        Chat_Constants.MainCategoryId.PublicChannel,
    );
    const [targetList, setTargetList] = useState<readonly ChatTargetItem[]>([]);
    const [targetDisplays, setTargetDisplays] = useState<ReadonlyMap<string, ChatTargetDisplay>>(() => new Map());
    const [activeTarget, setActiveTarget] = useState<ChatTargetItem | null>(null);
    const [targetPickerExpanded, setTargetPickerExpanded] = useState(false);
    const [senderMetaMap, setSenderMetaMap] = useState<ReadonlyMap<number, SenderMeta>>(() => new Map());

    const [draft, setDraft] = useState("");
    const [isSending, setIsSending] = useState(false);
    const [hasUnseenNewMessages, setHasUnseenNewMessages] = useState(false);

    const scrollRef = useRef<HTMLDivElement | null>(null);
    const isNearBottomRef = useRef(true);
    const prevTargetKeyRef = useRef<string | null>(null);
    const prevLastMessageIdRef = useRef<number | null>(null);
    const targetListGenRef = useRef(0);
    const activeTargetRef = useRef<ChatTargetItem | null>(null);
    activeTargetRef.current = activeTarget;

    // Reset preferred category/target whenever ChatPanel is explicitly opened with a target or openNonce changes
    useEffect(() => {
        if (!open) {
            return;
        }
        rememberIncomingOpenTarget(initialTarget);
        const preferred = getLastPreferredChatTarget();
        const nextCategory = getDefaultSelectedMainCategory(preferred);
        setActiveMainCategory(nextCategory);
        setTargetPickerExpanded(false);
        setHasUnseenNewMessages(false);
    }, [open, openNonce, initialTarget]);

    // Build conversation list for active category when category, messages, or relations change
    useEffect(() => {
        if (!open) {
            return;
        }
        const gen = ++targetListGenRef.current;
        const preferredForCategory = getPreferredChatTargetForCategory(activeMainCategory);
        const fallbackPreferred = initialTarget ?? preferredForCategory;

        void buildChatTargetList(activeMainCategory, fallbackPreferred).then(async list => {
            if (targetListGenRef.current !== gen) {
                return;
            }
            setTargetList(list);

            setActiveTarget(prev => {
                // Preserve currently selected target if it still belongs to the list and matches the same category
                const currentPref = getPreferredChatTargetForCategory(activeMainCategory);
                const prefToCat = getDefaultSelectedToCategory(currentPref);
                const prefToTarget = getDefaultSelectedToTarget(currentPref);
                const resolved = resolveDefaultTargetInList(list, prefToCat, prefToTarget, languageType);
                if (resolved != null) {
                    return resolved;
                }
                if (prev != null) {
                    const stillPresent = list.find(v => (v.toCategory === prev.toCategory) && (v.toTarget === prev.toTarget));
                    if (stillPresent != null) {
                        return stillPresent;
                    }
                }
                return list[0] ?? null;
            });

            const displayPairs = await Promise.all(
                list.map(async item => [
                    getChatTargetKey(item.toCategory, item.toTarget),
                    await resolveChatTargetDisplay(item, languageType),
                ] as const),
            );
            if (targetListGenRef.current !== gen) {
                return;
            }
            setTargetDisplays(new Map(displayPairs));
        });
    }, [
        open,
        openNonce,
        activeMainCategory,
        chatRevision,
        followingUserIdArray,
        blockingUserIdArray,
        languageType,
        initialTarget,
    ]);

    const activeMessages = useMemo<readonly Chat_Store.ChatMessageSnapshot[]>(() => {
        if (activeTarget == null) {
            return [];
        }
        return messagesByCategory.get(activeTarget.toCategory)?.get(activeTarget.toTarget) ?? [];
    }, [activeTarget, messagesByCategory]);

    const activeTargetKey = activeTarget != null
        ? getChatTargetKey(activeTarget.toCategory, activeTarget.toTarget)
        : null;

    const syncReadProgressIfUnread = useCallback((target: ChatTargetItem | null): void => {
        if (target == null) {
            return;
        }
        if (Chat_Provider.checkHasUnreadMessageForTarget(target.toCategory, target.toTarget)) {
            const latestTs = Chat_Provider.getLatestMessageTimestamp(target.toCategory, target.toTarget);
            void Chat_Gateway.reqUpdateReadProgress(target.toCategory, target.toTarget, latestTs);
        }
    }, []);

    // Load sender avatars, nicknames, medals, and online state for active conversation messages
    useEffect(() => {
        if (!open || activeMessages.length === 0) {
            return;
        }
        const uniqueSenderIds = Array.from(new Set(activeMessages.map(m => m.fromUserId)));
        let cancelled = false;
        void Promise.all(uniqueSenderIds.map(async uid => {
            const [pub, onlineState] = await Promise.all([
                Users_Model.getUserPublicInfo(uid).catch(() => null),
                Users_Model.getUserOnlineState(uid).catch(() => null),
            ]);
            const medalId = pub?.getShowMedalIdArray()[0] ?? null;
            return [
                uid,
                {
                    nickname: pub?.getNickname() || "???",
                    avatarId: pub?.getAvatarId() ?? 1,
                    medalId: medalId ?? null,
                    onlineStateId: VisualAssets_ColorTokens.getOnlineStateId(
                        onlineState,
                        Timer_TimerModel.getServerTimestamp(),
                    ),
                } satisfies SenderMeta,
            ] as const;
        })).then(entries => {
            if (cancelled) {
                return;
            }
            setSenderMetaMap(prev => {
                const next = new Map(prev);
                for (const [uid, meta] of entries) {
                    next.set(uid, meta);
                }
                return next;
            });
        });
        return () => {
            cancelled = true;
        };
    }, [open, activeMessages]);

    const virtualizer = useVirtualizer({
        count: activeMessages.length,
        getScrollElement: () => scrollRef.current,
        estimateSize: () => 68,
        overscan: 6,
        initialRect: { width: 380, height: 480 },
    });

    const scrollToBottom = useCallback((): void => {
        const el = scrollRef.current;
        if (el != null) {
            el.scrollTop = el.scrollHeight;
        }
        if (activeMessages.length > 0) {
            try {
                virtualizer.scrollToIndex(activeMessages.length - 1, { align: "end" });
            } catch {
                // Fallback scrollTop already applied above.
            }
        }
        isNearBottomRef.current = true;
        setHasUnseenNewMessages(false);
    }, [activeMessages.length, virtualizer]);

    // Smart scroll + read progress sync on conversation switch or new messages
    useEffect(() => {
        if (!open) {
            prevTargetKeyRef.current = null;
            prevLastMessageIdRef.current = null;
            return;
        }
        if (activeTarget == null) {
            prevTargetKeyRef.current = null;
            prevLastMessageIdRef.current = null;
            return;
        }

        const lastMsg = activeMessages.length > 0 ? activeMessages[activeMessages.length - 1] : null;
        const lastMsgId = lastMsg?.messageId ?? null;
        const didSwitchTarget = prevTargetKeyRef.current !== activeTargetKey;

        if (didSwitchTarget) {
            prevTargetKeyRef.current = activeTargetKey;
            prevLastMessageIdRef.current = lastMsgId;
            rememberSelectedChatTarget(activeTarget);
            isNearBottomRef.current = true;
            setHasUnseenNewMessages(false);
            scrollToBottom();
            syncReadProgressIfUnread(activeTarget);
            return;
        }

        if ((lastMsg != null) && (lastMsgId !== prevLastMessageIdRef.current)) {
            prevLastMessageIdRef.current = lastMsgId;
            const isFromSelf = (selfUserId != null) && (lastMsg.fromUserId === selfUserId);
            if (isNearBottomRef.current || isFromSelf) {
                scrollToBottom();
                syncReadProgressIfUnread(activeTarget);
            } else {
                const isBlockedSender = blockingUserIdSet.has(lastMsg.fromUserId);
                if (!isBlockedSender) {
                    setHasUnseenNewMessages(true);
                }
            }
        }
    }, [
        open,
        activeTarget,
        activeTargetKey,
        activeMessages,
        selfUserId,
        blockingUserIdSet,
        scrollToBottom,
        syncReadProgressIfUnread,
    ]);

    const handleScroll = useCallback((): void => {
        const el = scrollRef.current;
        if (el == null) {
            return;
        }
        const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
        const nearBottom = distanceToBottom <= NEAR_BOTTOM_THRESHOLD_PX;
        isNearBottomRef.current = nearBottom;
        if (nearBottom) {
            setHasUnseenNewMessages(false);
            syncReadProgressIfUnread(activeTargetRef.current);
        }
    }, [syncReadProgressIfUnread]);

    const handleSelectCategory = (category: Chat_Constants.MainCategoryId): void => {
        setActiveMainCategory(category);
        setTargetPickerExpanded(false);
    };

    const handleSelectTarget = (target: ChatTargetItem): void => {
        rememberSelectedChatTarget(target);
        setActiveTarget(target);
        setTargetPickerExpanded(false);
        isNearBottomRef.current = true;
        setHasUnseenNewMessages(false);
        syncReadProgressIfUnread(target);
    };

    const handleRefresh = (): void => {
        const currTime = Timer_TimerModel.getServerTimestamp();
        const cdTime = Chat_Provider.getTimestampForNextReqAllMessages() - currTime;
        if (cdTime > 0) {
            UiBridges_AppUiBridge.showToast(tf(Lang_TextType.TextType.F0026, cdTime));
            return;
        }
        Chat_Provider.setTimestampForNextReqAllMessages(currTime + 30);
        void Chat_Gateway.reqGetAllMessages({ forceFull: true });
    };

    const handleHelp = (): void => {
        UiBridges_AppUiBridge.showHelp({
            getContent: () => Lang_Utils.getText(Lang_TextType.TextType.A0870),
        });
    };

    const handleNewPrivateChat = (): void => {
        void openPanelOrLegacyUnsafe("CommonSearchSingleUserPanel", {
            getTitleText: () => Lang_Utils.getText(Lang_TextType.TextType.ChatNewPrivateMessage),
            callbackOnConfirm: (userId: number) => {
                void openPanelOrLegacy("ChatPanel", {
                    toTarget: new AuxiliaryTypes_ChatToTarget.ChatToTarget({ toUserId: userId }),
                });
            },
        });
    };

    const handleSend = async (): Promise<void> => {
        if ((activeTarget == null) || isSending) {
            return;
        }
        const validation = Chat_Utils.validateMessageContent(draft);
        if (!validation.ok) {
            if (validation.reason === "tooLong") {
                UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.B0375);
            }
            return;
        }
        setIsSending(true);
        try {
            const res = await Chat_Gateway.reqChatAddMessage(
                validation.normalized,
                activeTarget.toCategory,
                activeTarget.toTarget,
            );
            if (res.ok) {
                setDraft("");
            }
        } finally {
            setIsSending(false);
        }
    };

    const categoryUnreadMap = useMemo(() => {
        const snap = Chat_Store.getSnapshot();
        const map = new Map<Chat_Constants.MainCategoryId, boolean>();
        for (const cat of CHAT_MAIN_CATEGORIES) {
            map.set(
                cat.id,
                Chat_Store.selectHasUnreadForMainCategory(snap, followingUserIdSet, cat.id, blockingUserIdSet),
            );
        }
        return map;
    }, [messagesByCategory, unreadByCategory, readProgressByCategory, followingUserIdSet, blockingUserIdSet]);

    const getCategoryLabel = (id: Chat_Constants.MainCategoryId): string => {
        switch (id) {
            case Chat_Constants.MainCategoryId.PublicChannel:
                return t(Lang_TextType.TextType.B0376);
            case Chat_Constants.MainCategoryId.War:
                return t(Lang_TextType.TextType.B0719);
            case Chat_Constants.MainCategoryId.Room:
                return t(Lang_TextType.TextType.B0405);
            case Chat_Constants.MainCategoryId.Following:
                return t(Lang_TextType.TextType.B0997);
            case Chat_Constants.MainCategoryId.Stranger:
                return t(Lang_TextType.TextType.B0998);
            case Chat_Constants.MainCategoryId.MapReview:
                return t(Lang_TextType.TextType.B0892);
            default:
                return "";
        }
    };

    const activeDisplay = activeTargetKey != null ? targetDisplays.get(activeTargetKey) : undefined;
    const isPublicChannelCategory = activeMainCategory === Chat_Constants.MainCategoryId.PublicChannel;

    const categoryPillsNode = (
        <div
            role="tablist"
            data-chat-category-tabs="true"
            aria-label={t(Lang_TextType.TextType.B0383)}
            className="flex shrink-0 items-center gap-1 overflow-x-auto overscroll-x-contain border-b border-border-subtle bg-surface-1 px-2.5 py-1.5"
        >
            {CHAT_MAIN_CATEGORIES.map(cat => {
                const isSelected = cat.id === activeMainCategory;
                const hasUnread = categoryUnreadMap.get(cat.id) === true;
                return (
                    <button
                        key={cat.id}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        data-chat-category={cat.id}
                        onClick={() => handleSelectCategory(cat.id)}
                        className={cn(
                            "relative inline-flex min-h-[var(--tw-control-height-sm)] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-control border px-2.5 py-1 text-xs font-medium",
                            "transition-colors duration-[var(--tw-duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                            isSelected
                                ? "border-accent-gold-border bg-accent-gold-subtle text-text-primary"
                                : "border-border-subtle bg-surface-2 text-text-secondary hover:border-border-default hover:text-text-primary",
                        )}
                    >
                        <span>{getCategoryLabel(cat.id)}</span>
                        {hasUnread && (
                            <span
                                data-chat-unread-dot={`cat-${cat.id}`}
                                aria-hidden="true"
                                className="size-2 shrink-0 rounded-full bg-status-error"
                            />
                        )}
                    </button>
                );
            })}
        </div>
    );

    const renderTargetRow = (item: ChatTargetItem, compact = false) => {
        const key = getChatTargetKey(item.toCategory, item.toTarget);
        const display = targetDisplays.get(key);
        const isSelected = key === activeTargetKey;
        const isUnread = Chat_Provider.checkHasUnreadMessageForTarget(item.toCategory, item.toTarget);
        return (
            <button
                key={key}
                type="button"
                data-chat-target={key}
                aria-pressed={isSelected}
                onClick={() => handleSelectTarget(item)}
                className={cn(
                    "flex w-full cursor-pointer items-center justify-between gap-2 rounded-control border text-left",
                    "transition-colors duration-[var(--tw-duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                    compact ? "px-2 py-1.5" : "px-2.5 py-2",
                    isSelected
                        ? "border-accent-gold-border bg-accent-gold-subtle text-text-primary"
                        : "border-border-subtle bg-surface-2 text-text-secondary hover:border-border-default hover:text-text-primary",
                )}
            >
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                        {display?.onlineStateId != null && (
                            <OnlineIndicator stateId={display.onlineStateId} size="sm" />
                        )}
                        <span
                            className={cn(
                                "truncate text-xs font-semibold",
                                display?.isTypeHighlighted ? "text-status-success" : "text-text-secondary",
                            )}
                        >
                            {display?.typeLabel ?? `#${item.toTarget}`}
                        </span>
                    </div>
                    <span
                        className={cn(
                            "truncate text-xs",
                            display?.isNameHighlighted ? "text-status-success" : "text-text-primary",
                        )}
                    >
                        {display?.nameLabel ?? ""}
                    </span>
                </div>
                {isUnread && (
                    <span
                        data-chat-unread-dot={`target-${key}`}
                        aria-hidden="true"
                        className="size-2 shrink-0 rounded-full bg-status-error"
                    />
                )}
            </button>
        );
    };

    const conversationSwitcherBarNode = (
        <div className="shrink-0 border-b border-border-subtle bg-surface-1 px-2.5 py-1.5">
            {targetList.length === 0 ? (
                <div className="py-1 text-xs text-text-muted">{t(Lang_TextType.TextType.B0278)}</div>
            ) : isPublicChannelCategory ? (
                <div data-chat-public-channels="true" className="flex flex-wrap items-center gap-1.5">
                    {targetList.map(item => {
                        const key = getChatTargetKey(item.toCategory, item.toTarget);
                        const display = targetDisplays.get(key);
                        const isSelected = key === activeTargetKey;
                        const isUnread = Chat_Provider.checkHasUnreadMessageForTarget(item.toCategory, item.toTarget);
                        return (
                            <button
                                key={key}
                                type="button"
                                data-chat-target={key}
                                aria-pressed={isSelected}
                                onClick={() => handleSelectTarget(item)}
                                className={cn(
                                    "inline-flex min-h-[var(--tw-control-height-sm)] cursor-pointer items-center gap-1.5 rounded-control border px-2.5 py-1 text-xs font-medium",
                                    "transition-colors duration-[var(--tw-duration-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                    isSelected
                                        ? "border-accent-primary-hover bg-accent-primary/25 text-text-primary"
                                        : "border-border-subtle bg-surface-2 text-text-secondary hover:border-border-default hover:text-text-primary",
                                )}
                            >
                                <span>{display?.nameLabel ?? `#${item.toTarget}`}</span>
                                {isUnread && (
                                    <span
                                        data-chat-unread-dot={`target-${key}`}
                                        aria-hidden="true"
                                        className="size-2 shrink-0 rounded-full bg-status-error"
                                    />
                                )}
                            </button>
                        );
                    })}
                </div>
            ) : (
                <div className="flex flex-col gap-1.5">
                    <button
                        type="button"
                        data-chat-target-switcher="true"
                        aria-expanded={targetPickerExpanded}
                        onClick={() => setTargetPickerExpanded(prev => !prev)}
                        className="flex min-h-[var(--tw-control-height-sm)] w-full cursor-pointer items-center justify-between gap-2 rounded-control border border-border-default bg-surface-2 px-2.5 py-1.5 text-left text-xs transition-colors duration-[var(--tw-duration-fast)] hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                    >
                        <span className="flex min-w-0 flex-1 items-center gap-1.5">
                            {activeDisplay?.onlineStateId != null && (
                                <OnlineIndicator stateId={activeDisplay.onlineStateId} size="sm" />
                            )}
                            <span
                                className={cn(
                                    "shrink-0 font-semibold",
                                    activeDisplay?.isTypeHighlighted ? "text-status-success" : "text-text-secondary",
                                )}
                            >
                                {activeDisplay?.typeLabel ?? t(Lang_TextType.TextType.ChatConversations)}
                            </span>
                            <span
                                className={cn(
                                    "min-w-0 truncate",
                                    activeDisplay?.isNameHighlighted ? "text-status-success" : "text-text-primary",
                                )}
                            >
                                {activeDisplay?.nameLabel ?? t(Lang_TextType.TextType.ChatSelectConversationHint)}
                            </span>
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 text-text-muted">
                            <span className="tw-tabular font-mono">{targetList.length}</span>
                            {targetPickerExpanded
                                ? <ChevronUp className="size-4" aria-hidden="true" />
                                : <ChevronDown className="size-4" aria-hidden="true" />}
                        </span>
                    </button>

                    {targetPickerExpanded && (
                        <div
                            data-chat-target-dropdown="true"
                            className="flex max-h-48 flex-col gap-1 overflow-y-auto rounded-control border border-border-subtle bg-surface-0 p-1.5"
                        >
                            {targetList.map(item => renderTargetRow(item, true))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );

    const messageStreamNode = (
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-surface-0">
            <div
                ref={scrollRef}
                data-chat-message-list="true"
                onScroll={handleScroll}
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 py-2"
            >
                {activeTarget == null ? (
                    <EmptyState
                        title={t(Lang_TextType.TextType.ChatSelectConversationHint)}
                        className="py-10"
                    />
                ) : activeMessages.length === 0 ? (
                    <EmptyState
                        title={t(Lang_TextType.TextType.B0381)}
                        className="py-10"
                    />
                ) : (
                    <div
                        style={{
                            height: `${virtualizer.getTotalSize()}px`,
                            width: "100%",
                            position: "relative",
                        }}
                    >
                        {virtualizer.getVirtualItems().map(vItem => {
                            const msg = activeMessages[vItem.index];
                            if (msg == null) {
                                return null;
                            }
                            const isBlocked = blockingUserIdSet.has(msg.fromUserId);
                            const isSelf = (selfUserId != null) && (msg.fromUserId === selfUserId);
                            const meta = senderMetaMap.get(msg.fromUserId);
                            const displayContent = isBlocked
                                ? `(${t(Lang_TextType.TextType.B1301)})`
                                : msg.content;
                            const timeText = _formatShortTimestamp(msg.timestamp);

                            const rowContent = (
                                <button
                                    type="button"
                                    data-chat-message-id={msg.messageId}
                                    onClick={isMobile ? () => {
                                        openChatCommandPanel({
                                            messageId: msg.messageId,
                                            userId: msg.fromUserId,
                                        });
                                    } : undefined}
                                    className={cn(
                                        "flex w-full cursor-pointer items-start gap-2.5 rounded-control border border-transparent px-2 py-1.5 text-left",
                                        "transition-colors duration-[var(--tw-duration-fast)] hover:border-border-subtle hover:bg-surface-2/80",
                                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring",
                                        isSelf && "bg-surface-1/70",
                                    )}
                                >
                                    <div className="relative mt-0.5 size-8 shrink-0">
                                        <SpriteIcon
                                            spriteKey={Helpers_ImageSource.getUserAvatar(meta?.avatarId ?? 1)}
                                            width={32}
                                            height={32}
                                            className="rounded-full border border-border-default bg-surface-2"
                                        />
                                        {meta?.onlineStateId != null && (
                                            <span
                                                data-online-state={meta.onlineStateId}
                                                aria-hidden="true"
                                                className={cn(
                                                    "absolute bottom-0 right-0 size-2.5 rounded-full ring-2 ring-surface-0",
                                                    meta.onlineStateId === "online"
                                                        ? "bg-status-online"
                                                        : meta.onlineStateId === "away"
                                                            ? "bg-status-away"
                                                            : "bg-status-offline",
                                                )}
                                            />
                                        )}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                            {meta?.medalId != null && (
                                                <SpriteIcon
                                                    spriteKey={Helpers_ImageSource.getMedal(meta.medalId)}
                                                    width={16}
                                                    height={16}
                                                    className="shrink-0"
                                                />
                                            )}
                                            <span
                                                className={cn(
                                                    "truncate text-xs font-semibold",
                                                    isSelf ? "text-status-success" : "text-text-primary",
                                                )}
                                            >
                                                {meta?.nickname ?? `#${msg.fromUserId}`}
                                            </span>
                                            <span className="tw-tabular ml-auto shrink-0 font-mono text-[11px] text-text-muted">
                                                {timeText}
                                            </span>
                                        </div>
                                        <p
                                            className={cn(
                                                "mt-0.5 whitespace-pre-wrap break-words text-[13px] leading-snug",
                                                isBlocked ? "italic text-text-muted" : "text-text-primary",
                                            )}
                                        >
                                            {displayContent}
                                        </p>
                                    </div>
                                </button>
                            );

                            return (
                                <div
                                    key={msg.messageId}
                                    data-index={vItem.index}
                                    ref={virtualizer.measureElement}
                                    style={{
                                        position: "absolute",
                                        top: 0,
                                        left: 0,
                                        width: "100%",
                                        transform: `translateY(${vItem.start}px)`,
                                    }}
                                    className="pb-1"
                                >
                                    {isMobile ? rowContent : (
                                        <ChatMessageActionPopover
                                            messageId={msg.messageId}
                                            userId={msg.fromUserId}
                                            fallbackContent={msg.content}
                                            trigger={rowContent}
                                        />
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {hasUnseenNewMessages && (
                <button
                    type="button"
                    data-chat-new-messages-pill="true"
                    onClick={() => {
                        scrollToBottom();
                        syncReadProgressIfUnread(activeTarget);
                    }}
                    className="absolute bottom-2 left-1/2 z-10 inline-flex -translate-x-1/2 cursor-pointer items-center gap-1 rounded-full border border-accent-gold-border bg-surface-3 px-3 py-1 text-xs font-semibold text-accent-gold shadow-lg transition-colors duration-[var(--tw-duration-fast)] hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                >
                    <span>{t(Lang_TextType.TextType.ChatNewMessages)}</span>
                    <ArrowDown className="size-3.5" aria-hidden="true" />
                </button>
            )}
        </div>
    );

    const composerNode = (
        <div className="flex w-full items-center gap-2">
            <Input
                value={draft}
                maxLength={Chat_Constants.Common.MaxMessageLength}
                disabled={activeTarget == null}
                placeholder={t(Lang_TextType.TextType.ChatInputPlaceholder)}
                containerClassName="min-w-0 flex-1"
                onChange={event => setDraft(event.target.value)}
                onKeyDown={event => {
                    const native = event.nativeEvent;
                    if (
                        event.defaultPrevented
                        || native.isComposing
                        || native.keyCode === 229
                        || event.key === "Process"
                        || event.repeat
                    ) {
                        return;
                    }
                    if (
                        event.key === "Enter"
                        && !event.shiftKey
                        && !event.ctrlKey
                        && !event.altKey
                        && !event.metaKey
                    ) {
                        event.preventDefault();
                        void handleSend();
                    }
                }}
            />
            <Button
                type="button"
                variant="primary"
                size={isShortLandscape ? "sm" : "md"}
                disabled={(activeTarget == null) || (draft.trim().length === 0) || isSending}
                loading={isSending}
                leftIcon={<Send className="size-4" aria-hidden="true" />}
                onClick={() => {
                    void handleSend();
                }}
                className="shrink-0"
            >
                {t(Lang_TextType.TextType.B0382)}
            </Button>
        </div>
    );

    const headerActions = (
        <>
            <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t(Lang_TextType.TextType.ChatNewPrivateMessage)}
                title={t(Lang_TextType.TextType.ChatNewPrivateMessage)}
                onClick={handleNewPrivateChat}
                className={getOverlayHeaderIconButtonClassName(isShortLandscape)}
            >
                <UserPlus className="size-4" aria-hidden="true" />
            </Button>
            <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t(Lang_TextType.TextType.B0602)}
                title={t(Lang_TextType.TextType.B0602)}
                onClick={handleRefresh}
                className={getOverlayHeaderIconButtonClassName(isShortLandscape)}
            >
                <RefreshCw className="size-4" aria-hidden="true" />
            </Button>
            <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t(Lang_TextType.TextType.B0143)}
                title={t(Lang_TextType.TextType.B0143)}
                onClick={handleHelp}
                className={getOverlayHeaderIconButtonClassName(isShortLandscape)}
            >
                <HelpCircle className="size-4" aria-hidden="true" />
            </Button>
        </>
    );

    const keyboardStyle = isMobile && keyboardInsetBottom > 0
        ? { paddingBottom: `${keyboardInsetBottom}px` }
        : undefined;

    return (
        <Drawer
            open={open}
            onClose={onClose}
            side="right"
            blocking={isMobile}
            panelId="ChatPanel"
            scope="route"
            layer={12}
            containerClassName="z-[31]"
            widthClassName={isMobile ? "w-full" : "w-[24.5rem] lg:w-[26rem]"}
            className={isMobile ? "border-l-0" : undefined}
            bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden p-0"
            title={t(Lang_TextType.TextType.B0383)}
            headerActions={headerActions}
            closeButtonLabel={t(Lang_TextType.TextType.B0204)}
            footer={isMobile ? undefined : composerNode}
        >
            {isShortLandscape ? (
                <div
                    data-chat-layout="split"
                    style={keyboardStyle}
                    className="flex min-h-0 flex-1 flex-row overflow-hidden pl-[var(--tw-safe-left)]"
                >
                    <aside className="flex w-56 shrink-0 flex-col overflow-hidden border-r border-border-subtle bg-surface-1 sm:w-64">
                        {categoryPillsNode}
                        <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-1.5">
                            {targetList.length === 0 ? (
                                <div className="p-2 text-xs text-text-muted">{t(Lang_TextType.TextType.B0278)}</div>
                            ) : (
                                targetList.map(item => renderTargetRow(item, true))
                            )}
                        </div>
                    </aside>
                    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                        {activeDisplay != null && (
                            <div className="flex shrink-0 items-center gap-1.5 border-b border-border-subtle bg-surface-1 px-2.5 py-1 text-xs">
                                {activeDisplay.onlineStateId != null && (
                                    <OnlineIndicator stateId={activeDisplay.onlineStateId} size="sm" />
                                )}
                                <span
                                    className={cn(
                                        "shrink-0 font-semibold",
                                        activeDisplay.isTypeHighlighted ? "text-status-success" : "text-text-secondary",
                                    )}
                                >
                                    {activeDisplay.typeLabel}
                                </span>
                                <span
                                    className={cn(
                                        "min-w-0 truncate",
                                        activeDisplay.isNameHighlighted ? "text-status-success" : "text-text-primary",
                                    )}
                                >
                                    {activeDisplay.nameLabel}
                                </span>
                            </div>
                        )}
                        {messageStreamNode}
                        <OverlayFooter footer={composerNode} isShortLandscape />
                    </div>
                </div>
            ) : (
                <div
                    data-chat-layout={isPortraitMobile ? "fullscreen" : "drawer"}
                    style={keyboardStyle}
                    className="flex min-h-0 flex-1 flex-col overflow-hidden"
                >
                    {categoryPillsNode}
                    {conversationSwitcherBarNode}
                    {messageStreamNode}
                    {isPortraitMobile && (
                        <OverlayFooter footer={composerNode} isShortLandscape={false} />
                    )}
                </div>
            )}
        </Drawer>
    );
}
