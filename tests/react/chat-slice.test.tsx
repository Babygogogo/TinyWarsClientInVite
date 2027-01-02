import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
    AppSessions_AuthUserStore,
    AppSessions_NavigationStore,
    AuxiliaryTypes_ChatToTarget,
    Chat_Constants,
    Chat_Gateway,
    Chat_Provider,
    Chat_Store,
    Keyboard_KbManager,
    Lang_CommonText,
    Lang_TextType,
    Lobby_BadgeController,
    Lobby_BadgeStore,
    Timer_TimerModel,
    UiBridges_AppUiBridge,
    UiBridges_LegacyRuntime,
    UiBridges_PanelOverrideRegistry,
    Users_Model,
} from "../../src/internal.ts";
import { openPanelOrLegacy, openPanelOrLegacyUnsafe } from "../../src/react/bridge/ReactPanelRegistry.ts";
import {
    CHAT_SLICE_ID,
    ChatSliceOverlayHost,
    installChatSlice,
    resetChatSliceStoreForTest,
    resetPreferredChatTargetsForTest,
} from "../../src/react/features/chat/index.ts";
import { AppHeader } from "../../src/react/shell/AppHeader.tsx";

function seedCommonText(): void {
    const entries: Array<[Lang_TextType.TextType, string]> = [
        [Lang_TextType.TextType.B0025, "Disconnected"],
        [Lang_TextType.TextType.B0143, "Help"],
        [Lang_TextType.TextType.B0155, "Actions"],
        [Lang_TextType.TextType.B0204, "Close"],
        [Lang_TextType.TextType.B0224, "User Info"],
        [Lang_TextType.TextType.B0278, "No Data"],
        [Lang_TextType.TextType.B0375, "Message too long"],
        [Lang_TextType.TextType.B0376, "Channel"],
        [Lang_TextType.TextType.B0378, "Private"],
        [Lang_TextType.TextType.B0379, "All"],
        [Lang_TextType.TextType.B0381, "No messages"],
        [Lang_TextType.TextType.B0382, "Send"],
        [Lang_TextType.TextType.B0383, "Chat"],
        [Lang_TextType.TextType.B0405, "Room"],
        [Lang_TextType.TextType.B0560, "Settings"],
        [Lang_TextType.TextType.B0602, "Refresh"],
        [Lang_TextType.TextType.B0620, "Switch Version"],
        [Lang_TextType.TextType.B0676, "Online"],
        [Lang_TextType.TextType.B0719, "War"],
        [Lang_TextType.TextType.B0838, "Delete"],
        [Lang_TextType.TextType.B0892, "Map Review"],
        [Lang_TextType.TextType.B0997, "Following"],
        [Lang_TextType.TextType.B0998, "Stranger"],
        [Lang_TextType.TextType.B1147, "Copy"],
        [Lang_TextType.TextType.B1276, "Mail"],
        [Lang_TextType.TextType.B1277, "Game Version"],
        [Lang_TextType.TextType.B1301, "Blocked user message"],
        [Lang_TextType.TextType.A0275, "Copy failed"],
        [Lang_TextType.TextType.A0286, "Delete this message?"],
        [Lang_TextType.TextType.A0870, "Chat help text"],
        [Lang_TextType.TextType.F0026, "Please wait %ss"],
        [Lang_TextType.TextType.OperationSucceeded, "Operation succeeded"],
        [Lang_TextType.TextType.ChatNewPrivateMessage, "New Private Chat"],
        [Lang_TextType.TextType.ChatNewMessages, "New messages"],
        [Lang_TextType.TextType.ChatInputPlaceholder, "Type a message..."],
        [Lang_TextType.TextType.ChatConversations, "Conversations"],
        [Lang_TextType.TextType.ChatSelectConversationHint, "Select a conversation"],
        [Lang_TextType.TextType.UserOnlineStateAway, "Away"],
    ];
    for (const [textType, text] of entries) {
        Lang_CommonText.CommonText[textType] = [text, text, text];
    }
}

function seedAuthUser(options?: {
    userId?: number;
    isAdmin?: boolean;
    isChatManager?: boolean;
    following?: number[];
    blocking?: number[];
}): void {
    const selfId = options?.userId ?? 1000001;
    const following = options?.following ?? [];
    const blocking = options?.blocking ?? [];
    vi.spyOn(Users_Model, "getSelfUserId").mockReturnValue(selfId);
    vi.spyOn(Users_Model, "getIsSelfAdmin").mockReturnValue(options?.isAdmin ?? false);
    vi.spyOn(Users_Model, "getIsSelfChatManager").mockReturnValue(options?.isChatManager ?? false);
    vi.spyOn(Users_Model, "getFollowingUserIdArray").mockReturnValue(following);
    vi.spyOn(Users_Model, "checkIsFollowingUser").mockImplementation(uid => uid != null && following.includes(uid));
    vi.spyOn(Users_Model, "checkIsBlockingUser").mockImplementation(uid => uid != null && blocking.includes(uid));
    AppSessions_AuthUserStore.applyProjection({
        auth: {
            isLoggedIn: true,
            userId: selfId,
            account: "tester",
            isSilentAccount: false,
        },
        profile: {
            nickname: "Tester",
            avatarId: 1,
            emailAddress: null,
            unverifiedEmailAddress: null,
            emailVerificationEndTimestamp: null,
            showMedalIdArray: [],
            discordInfo: null,
        },
        privileges: {
            isAdmin: options?.isAdmin ?? false,
            isMapCommittee: false,
            isChangeLogEditor: false,
            isChatManager: options?.isChatManager ?? false,
            isAutoTourneyCommittee: false,
            isCampaignManager: false,
            isRogueLikeManager: false,
        },
        relations: {
            followingUserIdArray: following,
            blockingUserIdArray: blocking,
            favoriteReplayIdArray: [],
        },
        settings: {
            textureVersion: 0,
            isSetPathMode: false,
            isShowGridBorder: false,
            isAutoScrollMap: false,
            isUnitFlickeringOnFullEnergy: true,
            isReplayResultVisible: true,
            canAcceptNotFollowingMessages: false,
            unitMoveAniSpeedMultiplierPct: 100,
            isScreenVibrationEnabled: true,
            lobbyBgmCode: 10000,
            mapEditorBgmCode: 10100,
            mapEditorAutoSaveTime: null,
            opacitySettings: null,
        },
    });
}

function mockUserLookups(): void {
    vi.spyOn(Users_Model, "getUserPublicInfo").mockResolvedValue(null);
    vi.spyOn(Users_Model, "getUserOnlineState").mockResolvedValue(null);
    vi.spyOn(Users_Model, "getUserNickname").mockImplementation(async uid => `User${uid}`);
    vi.spyOn(Users_Model, "getUserBriefInfo").mockResolvedValue(null);
    vi.spyOn(Timer_TimerModel, "getServerTimestamp").mockReturnValue(1700000100);
}

afterEach(() => {
    resetChatSliceStoreForTest();
    resetPreferredChatTargetsForTest();
    Chat_Store.reset(true);
    Chat_Provider.resetRefreshCooldown();
    Lobby_BadgeController.resetForTest();
    Lobby_BadgeStore.resetForTest();
    vi.restoreAllMocks();
});

describe("chat slice (1C-2)", () => {
    it("opens desktop non-blocking right drawer with no scrim, isolates events, and patches isChatPanelOpen", async () => {
        seedCommonText();
        seedAuthUser();
        mockUserLookups();
        const origW = window.innerWidth;
        const origH = window.innerHeight;
        Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
        Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });

        const legacyOpenSpy = vi.spyOn(UiBridges_LegacyRuntime, "openLegacyPanel").mockResolvedValue(true);
        const parentClick = vi.fn();
        const parentWheel = vi.fn();
        const uninstall = installChatSlice();
        try {
            render(
                <div onPointerDown={parentClick} onWheel={parentWheel}>
                    <ChatSliceOverlayHost />
                </div>,
            );
            expect(UiBridges_AppUiBridge.isChatPanelOpen()).toBe(false);

            const handled = await act(async () => openPanelOrLegacy("ChatPanel"));
            expect(handled).toBe(true);
            expect(legacyOpenSpy).not.toHaveBeenCalled();
            expect(UiBridges_AppUiBridge.isChatPanelOpen()).toBe(true);

            const dialog = await screen.findByRole("dialog");
            expect(dialog).toHaveAttribute("data-panel-id", "ChatPanel");
            expect(dialog).toHaveClass("w-[24.5rem]");
            expect(dialog).toHaveClass("lg:w-[26rem]");
            expect(document.querySelector("[data-chat-layout='drawer']")).not.toBeNull();
            expect(document.querySelector("[data-tw-drawer-backdrop='true']")).toBeNull();

            // Event isolation against React parent tree (e.g., canvas wrapper) across portal
            fireEvent.pointerDown(dialog);
            fireEvent.wheel(dialog, { deltaY: 120 });
            expect(parentClick).not.toHaveBeenCalled();
            expect(parentWheel).not.toHaveBeenCalled();

            // Non-blocking desktop drawer leaves keyboard unblocked until composer input is focused
            const input = screen.getByPlaceholderText("Type a message...");
            expect(Keyboard_KbManager.isBlocked()).toBe(false);
            fireEvent.focus(input);
            expect(Keyboard_KbManager.isBlocked()).toBe(true);
            fireEvent.blur(input);
            expect(Keyboard_KbManager.isBlocked()).toBe(false);

            // Close resets isChatPanelOpen
            fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
            expect(UiBridges_AppUiBridge.isChatPanelOpen()).toBe(false);
        } finally {
            uninstall();
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
        }
    });

    it("renders mobile portrait fullscreen layout with 6 pill tabs, collapsible switcher, keyboard inset, and InputGate", async () => {
        seedCommonText();
        seedAuthUser({ following: [1000002, 1000003] });
        mockUserLookups();
        const origW = window.innerWidth;
        const origH = window.innerHeight;
        const origVV = window.visualViewport;
        const listeners = new Map<string, Set<EventListener>>();
        const mockVV = {
            height: 812,
            offsetTop: 0,
            addEventListener: (type: string, cb: EventListener) => {
                if (!listeners.has(type)) {
                    listeners.set(type, new Set());
                }
                listeners.get(type)!.add(cb);
            },
            removeEventListener: (type: string, cb: EventListener) => {
                listeners.get(type)?.delete(cb);
            },
        };
        Object.defineProperty(window, "innerWidth", { value: 375, configurable: true });
        Object.defineProperty(window, "innerHeight", { value: 812, configurable: true });
        Object.defineProperty(window, "visualViewport", { value: mockVV, configurable: true });

        const uninstall = installChatSlice();
        try {
            render(<ChatSliceOverlayHost />);
            await act(async () => openPanelOrLegacy("ChatPanel"));

            const layout = await waitFor(() => {
                const el = document.querySelector("[data-chat-layout='fullscreen']") as HTMLElement | null;
                expect(el).not.toBeNull();
                return el!;
            });
            const dialog = screen.getByRole("dialog");
            expect(dialog).toHaveClass("w-full");

            const tabs = within(dialog).getAllByRole("tab");
            expect(tabs).toHaveLength(6);
            expect(document.querySelector("[data-chat-public-channels='true']")).not.toBeNull();

            // Switch to Following -> collapsible conversation switcher appears
            fireEvent.click(dialog.querySelector("[data-chat-category='3']") as HTMLElement);
            const switcher = await waitFor(() => {
                const el = dialog.querySelector("[data-chat-target-switcher='true']") as HTMLElement | null;
                expect(el).not.toBeNull();
                return el!;
            });
            expect(switcher).toHaveAttribute("aria-expanded", "false");
            fireEvent.click(switcher);
            expect(dialog.querySelector("[data-chat-target-dropdown='true']")).not.toBeNull();

            // Simulate soft keyboard opening via visualViewport resize
            act(() => {
                mockVV.height = 512;
                for (const cb of listeners.get("resize") ?? []) {
                    cb(new Event("resize"));
                }
            });
            expect(layout.style.paddingBottom).toBe("300px");

            // Mobile fullscreen drawer is blocking={true}, so Keyboard_KbManager stays blocked on focus & blur
            const input = screen.getByPlaceholderText("Type a message...");
            fireEvent.focus(input);
            expect(Keyboard_KbManager.isBlocked()).toBe(true);
            fireEvent.blur(input);
            expect(Keyboard_KbManager.isBlocked()).toBe(true);
        } finally {
            uninstall();
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
            Object.defineProperty(window, "visualViewport", { value: origVV, configurable: true });
        }
    });

    it("renders mobile short landscape fullscreen 2-column split layout", async () => {
        seedCommonText();
        seedAuthUser();
        mockUserLookups();
        const origW = window.innerWidth;
        const origH = window.innerHeight;
        Object.defineProperty(window, "innerWidth", { value: 844, configurable: true });
        Object.defineProperty(window, "innerHeight", { value: 390, configurable: true });

        const uninstall = installChatSlice();
        try {
            render(<ChatSliceOverlayHost />);
            await act(async () => openPanelOrLegacy("ChatPanel"));
            await waitFor(() => {
                expect(document.querySelector("[data-chat-layout='split']")).not.toBeNull();
            });
            expect(screen.getByRole("dialog")).toHaveClass("w-full");
        } finally {
            uninstall();
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
        }
    });

    it("handles smart scroll, new-messages pill, read progress sync, and AppHeader unread dot", async () => {
        seedCommonText();
        seedAuthUser({ userId: 1000001 });
        mockUserLookups();
        const origW = window.innerWidth;
        const origH = window.innerHeight;
        Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
        Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });

        const readProgressSpy = vi.spyOn(Chat_Gateway, "reqUpdateReadProgress").mockResolvedValue({ ok: false, reason: "aborted" });
        Lobby_BadgeController.init();
        Chat_Store.addMessage(Chat_Constants.ToCategoryId.PublicChannel, Chat_Constants.PublicChannelId.PublicEn, {
            messageId: 1,
            fromUserId: 1000002,
            toCategory: Chat_Constants.ToCategoryId.PublicChannel,
            toTarget: Chat_Constants.PublicChannelId.PublicEn,
            content: "First message",
            timestamp: 1000,
        });

        AppSessions_NavigationStore.resetRoute({ type: "Lobby" });
        const uninstall = installChatSlice();
        try {
            render(
                <>
                    <AppHeader />
                    <ChatSliceOverlayHost />
                </>,
            );

            // Unread dot appears on header when chat has unread messages
            expect(Chat_Store.selectHasAnyUnread(Chat_Store.getSnapshot(), new Set())).toBe(true);
            await waitFor(() => {
                expect(document.querySelector("[data-header-badge='chat']")).not.toBeNull();
            });

            await act(async () => {
                await openPanelOrLegacy("ChatPanel", {
                    toTarget: new AuxiliaryTypes_ChatToTarget.ChatToTarget({
                        toPublicChannel: Chat_Constants.PublicChannelId.PublicEn,
                    }),
                });
            });

            await waitFor(() => {
                expect(readProgressSpy).toHaveBeenCalledWith(
                    Chat_Constants.ToCategoryId.PublicChannel,
                    Chat_Constants.PublicChannelId.PublicEn,
                    1000,
                );
            });

            // Simulate user scrolling up away from bottom
            const listEl = document.querySelector("[data-chat-message-list='true']") as HTMLDivElement;
            Object.defineProperty(listEl, "scrollHeight", { value: 1000, configurable: true });
            Object.defineProperty(listEl, "clientHeight", { value: 300, configurable: true });
            listEl.scrollTop = 100;
            fireEvent.scroll(listEl);

            readProgressSpy.mockClear();
            act(() => {
                Chat_Store.addMessage(Chat_Constants.ToCategoryId.PublicChannel, Chat_Constants.PublicChannelId.PublicEn, {
                    messageId: 2,
                    fromUserId: 1000002,
                    toCategory: Chat_Constants.ToCategoryId.PublicChannel,
                    toTarget: Chat_Constants.PublicChannelId.PublicEn,
                    content: "Incoming while scrolled up",
                    timestamp: 2000,
                });
            });

            const pill = await waitFor(() => {
                const el = document.querySelector("[data-chat-new-messages-pill='true']") as HTMLButtonElement | null;
                expect(el).not.toBeNull();
                return el!;
            });
            expect(readProgressSpy).not.toHaveBeenCalled();

            fireEvent.click(pill);
            await waitFor(() => {
                expect(document.querySelector("[data-chat-new-messages-pill='true']")).toBeNull();
            });
            expect(readProgressSpy).toHaveBeenCalledWith(
                Chat_Constants.ToCategoryId.PublicChannel,
                Chat_Constants.PublicChannelId.PublicEn,
                2000,
            );

            // Marking read progress clears the AppHeader unread dot
            act(() => {
                Chat_Store.setReadProgress({
                    toCategory: Chat_Constants.ToCategoryId.PublicChannel,
                    toTarget: Chat_Constants.PublicChannelId.PublicEn,
                    timestamp: 2000,
                });
            });
            await waitFor(() => {
                expect(document.querySelector("[data-header-badge='chat']")).toBeNull();
            });
        } finally {
            uninstall();
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
        }
    });

    it("enforces 30s refresh cooldown, masks blocked user messages, and opens SearchSingleUser for New Private Chat", async () => {
        seedCommonText();
        seedAuthUser({ userId: 1000001, blocking: [1000099] });
        mockUserLookups();
        const showToastSpy = vi.spyOn(UiBridges_AppUiBridge, "showToast").mockImplementation(() => {});
        const reqAllSpy = vi.spyOn(Chat_Gateway, "reqGetAllMessages").mockResolvedValue({ ok: false, reason: "aborted" });
        const searchOpenSpy = vi.fn();
        const unregSearch = UiBridges_PanelOverrideRegistry.registerOverride<unknown, "CommonSearchSingleUserPanel">(
            "CommonSearchSingleUserPanel",
            {
                open: data => searchOpenSpy(data),
                close: () => {},
            },
            { sliceId: "profile" },
        );

        Chat_Store.addMessage(Chat_Constants.ToCategoryId.PublicChannel, Chat_Constants.PublicChannelId.PublicEn, {
            messageId: 10,
            fromUserId: 1000099,
            toCategory: Chat_Constants.ToCategoryId.PublicChannel,
            toTarget: Chat_Constants.PublicChannelId.PublicEn,
            content: "secret spam",
            timestamp: 1000,
        });

        const origClientWidthDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
        const origClientHeightDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight");
        Object.defineProperty(HTMLElement.prototype, "clientWidth", {
            configurable: true,
            get() {
                return this.getAttribute?.("data-chat-message-list") === "true"
                    ? 380
                    : (origClientWidthDesc?.get?.call(this) ?? 0);
            },
        });
        Object.defineProperty(HTMLElement.prototype, "clientHeight", {
            configurable: true,
            get() {
                return this.getAttribute?.("data-chat-message-list") === "true"
                    ? 480
                    : (origClientHeightDesc?.get?.call(this) ?? 0);
            },
        });
        const origW = window.innerWidth;
        const origH = window.innerHeight;
        Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
        Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });

        const uninstall = installChatSlice();
        try {
            render(<ChatSliceOverlayHost />);
            await act(async () => {
                await openPanelOrLegacy("ChatPanel", {
                    toTarget: new AuxiliaryTypes_ChatToTarget.ChatToTarget({
                        toPublicChannel: Chat_Constants.PublicChannelId.PublicEn,
                    }),
                });
            });

            await waitFor(() => {
                expect(screen.getByText("(Blocked user message)")).toBeInTheDocument();
            });
            expect(screen.queryByText("secret spam")).not.toBeInTheDocument();

            // Refresh triggers reqGetAllMessages once, second press hits 30s cooldown toast
            const refreshBtn = screen.getByRole("button", { name: "Refresh" });
            fireEvent.click(refreshBtn);
            expect(reqAllSpy).toHaveBeenCalledTimes(1);
            fireEvent.click(refreshBtn);
            expect(reqAllSpy).toHaveBeenCalledTimes(1);
            expect(showToastSpy).toHaveBeenCalledWith(expect.stringContaining("30"));

            // New Private Chat opens CommonSearchSingleUserPanel
            fireEvent.click(screen.getByRole("button", { name: "New Private Chat" }));
            await waitFor(() => {
                expect(searchOpenSpy).toHaveBeenCalledTimes(1);
            });
        } finally {
            unregSearch();
            uninstall();
            if (origClientWidthDesc != null) {
                Object.defineProperty(HTMLElement.prototype, "clientWidth", origClientWidthDesc);
            }
            if (origClientHeightDesc != null) {
                Object.defineProperty(HTMLElement.prototype, "clientHeight", origClientHeightDesc);
            }
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
        }
    });

    it("supports ChatCommandPanel actions, registry override compatibility, and hot rollback", async () => {
        seedCommonText();
        seedAuthUser({ userId: 1000001, isAdmin: false });
        mockUserLookups();
        const showConfirmSpy = vi.spyOn(UiBridges_AppUiBridge, "showConfirm").mockImplementation(opts => {
            opts.callback?.();
        });
        const deleteSpy = vi.spyOn(Chat_Gateway, "reqChatDeleteMessage").mockResolvedValue({ ok: false, reason: "aborted" });
        const writeTextSpy = vi.fn().mockResolvedValue(undefined);
        Object.defineProperty(navigator, "clipboard", {
            value: { writeText: writeTextSpy },
            configurable: true,
        });
        const legacyOpenSpy = vi.spyOn(UiBridges_LegacyRuntime, "openLegacyPanel").mockResolvedValue(true);

        Chat_Store.addMessage(Chat_Constants.ToCategoryId.PublicChannel, Chat_Constants.PublicChannelId.PublicEn, {
            messageId: 77,
            fromUserId: 1000001,
            toCategory: Chat_Constants.ToCategoryId.PublicChannel,
            toTarget: Chat_Constants.PublicChannelId.PublicEn,
            content: "Hello copy delete",
            timestamp: 1500,
        });

        const uninstall = installChatSlice();
        try {
            render(<ChatSliceOverlayHost />);
            const handled = await act(async () => openPanelOrLegacyUnsafe("ChatCommandPanel", {
                messageId: 77,
                userId: 1000001,
            }));
            expect(handled).toBe(true);
            expect(legacyOpenSpy).not.toHaveBeenCalled();

            const dialog = await screen.findByRole("dialog");
            expect(dialog).toHaveAttribute("data-panel-id", "ChatCommandPanel");

            // Copy action
            fireEvent.click(within(dialog).getByRole("button", { name: "Copy" }));
            await waitFor(() => {
                expect(writeTextSpy).toHaveBeenCalledWith("Hello copy delete");
            });

            // Reopen and delete own message
            await act(async () => openPanelOrLegacyUnsafe("ChatCommandPanel", {
                messageId: 77,
                userId: 1000001,
            }));
            const dialog2 = await screen.findByRole("dialog");
            fireEvent.click(within(dialog2).getByRole("button", { name: "Delete" }));
            expect(showConfirmSpy).toHaveBeenCalledTimes(1);
            expect(deleteSpy).toHaveBeenCalledWith(77);

            // Hot rollback closes React chat, revokes isChatPanelOpen patch, routes subsequent open to legacy
            await act(async () => openPanelOrLegacy("ChatPanel"));
            expect(UiBridges_AppUiBridge.isChatPanelOpen()).toBe(true);
            act(() => {
                UiBridges_PanelOverrideRegistry.setDisabledSlices([CHAT_SLICE_ID]);
            });
            expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
            expect(UiBridges_AppUiBridge.isChatPanelOpen()).toBe(false);

            await act(async () => openPanelOrLegacy("ChatPanel"));
            expect(legacyOpenSpy).toHaveBeenCalledWith("ChatPanel", undefined);
        } finally {
            uninstall();
        }
    });
});
