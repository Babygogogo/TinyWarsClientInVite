import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
    AppSessions_AuthUserStore,
    AppSessions_NavigationBackController,
    AppSessions_NavigationStore,
    AutoTourneys_Mains_Provider,
    GameVersions_Constants,
    Helpers_AppEnv,
    Helpers_GameFlow,
    Helpers_InputGate,
    Lang_CommonText,
    Lang_TextType,
    Lobby_BadgeController,
    Lobby_BadgeStore,
    RogueLike_Constants,
    RogueLike_Mains_Provider,
    UiBridges_AppUiBridge,
    UiBridges_LegacyRuntime,
    UiBridges_PanelOverrideRegistry,
    WarTypes_Constants,
} from "../../src/internal.ts";
import {
    LobbyMenuPage,
    LobbyPage,
    LobbySliceOverlayHost,
    installLobbySlice,
    openQuickJump,
    resetLobbySliceStoreForTest,
} from "../../src/react/features/lobby/index.ts";
import {
    LoginSliceModalHost,
    installLoginSlice,
    resetLoginSliceStoreForTest,
} from "../../src/react/features/login/index.ts";
import { AppHeader } from "../../src/react/shell/AppHeader.tsx";
import { MainRouteView } from "../../src/react/shell/MainRouteView.tsx";

function seedCommonText(): void {
    const entries: Array<[Lang_TextType.TextType, string]> = [
        [Lang_TextType.TextType.B0000, "Create Room"],
        [Lang_TextType.TextType.B0024, "Continue"],
        [Lang_TextType.TextType.B0025, "Disconnected"],
        [Lang_TextType.TextType.B0026, "Confirm"],
        [Lang_TextType.TextType.B0084, "Ban Maps"],
        [Lang_TextType.TextType.B0092, "Replays"],
        [Lang_TextType.TextType.B0137, "Multi Player"],
        [Lang_TextType.TextType.B0138, "Single Player"],
        [Lang_TextType.TextType.B0146, "Back"],
        [Lang_TextType.TextType.B0154, "Cancel"],
        [Lang_TextType.TextType.B0169, "Profile"],
        [Lang_TextType.TextType.B0170, "Account"],
        [Lang_TextType.TextType.B0171, "Password"],
        [Lang_TextType.TextType.B0175, "Nickname"],
        [Lang_TextType.TextType.B0204, "Close"],
        [Lang_TextType.TextType.B0206, "Spectate Wars"],
        [Lang_TextType.TextType.B0207, "Make Request"],
        [Lang_TextType.TextType.B0208, "Handle Request"],
        [Lang_TextType.TextType.B0219, "Delete Spectator"],
        [Lang_TextType.TextType.B0222, "Continue Spectating"],
        [Lang_TextType.TextType.B0271, "Map Editor"],
        [Lang_TextType.TextType.B0278, "No tournament"],
        [Lang_TextType.TextType.B0383, "Chat"],
        [Lang_TextType.TextType.B0385, "Legacy"],
        [Lang_TextType.TextType.B0404, "Ranked Match"],
        [Lang_TextType.TextType.B0410, "My Rooms"],
        [Lang_TextType.TextType.B0413, "Set Number of Games"],
        [Lang_TextType.TextType.B0423, "Info"],
        [Lang_TextType.TextType.B0429, "Confirm Password"],
        [Lang_TextType.TextType.B0537, "QQ Group"],
        [Lang_TextType.TextType.B0538, "Discord"],
        [Lang_TextType.TextType.B0539, "GitHub"],
        [Lang_TextType.TextType.B0557, "Free Mode"],
        [Lang_TextType.TextType.B0560, "Settings"],
        [Lang_TextType.TextType.B0580, "Join Room"],
        [Lang_TextType.TextType.B0588, "My Wars"],
        [Lang_TextType.TextType.B0594, "Preview Maps"],
        [Lang_TextType.TextType.B0603, "Custom Mode"],
        [Lang_TextType.TextType.B0604, "Game Settings"],
        [Lang_TextType.TextType.B0614, "War Room"],
        [Lang_TextType.TextType.B0620, "Switch Game Version"],
        [Lang_TextType.TextType.B0646, "Coop Mode"],
        [Lang_TextType.TextType.B0676, "Online"],
        [Lang_TextType.TextType.B0710, "Replay"],
        [Lang_TextType.TextType.B0872, "Spectate"],
        [Lang_TextType.TextType.B0900, "Game Chart"],
        [Lang_TextType.TextType.B1011, "Versus Mode"],
        [Lang_TextType.TextType.B1012, "Unranked Match"],
        [Lang_TextType.TextType.B1013, "Game Modes"],
        [Lang_TextType.TextType.B1022, "Regular Tournament"],
        [Lang_TextType.TextType.B1025, "Registration"],
        [Lang_TextType.TextType.B1135, "Campaign"],
        [Lang_TextType.TextType.B1262, "Sandbox Mode"],
        [Lang_TextType.TextType.B1276, "Mail"],
        [Lang_TextType.TextType.B1277, "Game Version"],
        [Lang_TextType.TextType.B1283, "My Games"],
        [Lang_TextType.TextType.B1284, "Set Game Timer"],
        [Lang_TextType.TextType.B1288, "Lobby"],
        [Lang_TextType.TextType.B1377, "Map Editor"],
        [Lang_TextType.TextType.B1380, "Registration"],
        [Lang_TextType.TextType.B1381, "Tournament Info"],
        [Lang_TextType.TextType.B1382, "Continue Spectating"],
        [Lang_TextType.TextType.B1486, "Set Login Info"],
        [Lang_TextType.TextType.A0195, "Welcome to TinyWars"],
        [Lang_TextType.TextType.A0198, "Free mode cannot create room"],
        [Lang_TextType.TextType.A0403, "No active registration"],
        [Lang_TextType.TextType.A0797, "Versus help text"],
        [Lang_TextType.TextType.A0798, "Ranked help text"],
        [Lang_TextType.TextType.A0833, "Tactical turn-based strategy"],
        [Lang_TextType.TextType.F0065, "Open %s?"],
        [Lang_TextType.TextType.RogueLike, "RogueLike"],
        [Lang_TextType.TextType.RlwPendingClear, "Pending Clear"],
        [Lang_TextType.TextType.RlwContinueRun, "Continue Run"],
        [Lang_TextType.TextType.QuickNavigation, "Quick Jump"],
        [Lang_TextType.TextType.ContinueMultiPlayer, "Continue Multiplayer"],
        [Lang_TextType.TextType.ContinueSinglePlayer, "Continue Single Player"],
        [Lang_TextType.TextType.GuestAccountBadge, "Guest Account"],
        [Lang_TextType.TextType.GuestAccountUpgradeHint, "Upgrade hint"],
        [Lang_TextType.TextType.LobbyCommunityLinks, "Community & Links"],
        [Lang_TextType.TextType.ModeHelpTooltip, "Mode Info"],
        [Lang_TextType.TextType.FormatYourTurnWars, "Your Turn · %d"],
        [Lang_TextType.TextType.FormatActionableRooms, "Rooms Ready · %d"],
        [Lang_TextType.TextType.FormatWatchRequests, "Spectate Requests · %d"],
        [Lang_TextType.TextType.FormatPendingTurnBadge, "%d pending"],
        [Lang_TextType.TextType.LoadingInterfaceModule, "Loading interface module..."],
    ];
    for (const [textType, text] of entries) {
        Lang_CommonText.CommonText[textType] = [text, text, text];
    }
}

function seedUser(options?: { userId?: number; nickname?: string; isSilent?: boolean }): void {
    AppSessions_AuthUserStore.applyProjection({
        auth: {
            isLoggedIn: true,
            userId: options?.userId ?? 123,
            account: options?.isSilent ? null : "cmdr",
            isSilentAccount: options?.isSilent ?? false,
        },
        profile: {
            nickname: options?.nickname ?? "CommanderX",
            avatarId: 2,
            emailAddress: null,
            unverifiedEmailAddress: null,
            emailVerificationEndTimestamp: null,
            showMedalIdArray: [5],
            discordInfo: null,
        },
        privileges: {
            isAdmin: false,
            isMapCommittee: false,
            isChangeLogEditor: false,
            isChatManager: false,
            isAutoTourneyCommittee: false,
            isCampaignManager: false,
            isRogueLikeManager: false,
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

afterEach(() => {
    resetLobbySliceStoreForTest();
    resetLoginSliceStoreForTest();
    Lobby_BadgeStore.reset(true);
});

describe("LobbyPage", () => {
    it("renders calm continue bar when no urgent badges, deduplicates AppHeader nickname, and opens guest CompleteAccountModal", () => {
        seedCommonText();
        seedUser({ userId: 77, nickname: "GuestHero", isSilent: true });
        vi.spyOn(Lobby_BadgeController, "ensureHydrated").mockResolvedValue(Lobby_BadgeStore.getSnapshot());
        vi.spyOn(Helpers_AppEnv, "getGameVersion").mockReturnValue(GameVersions_Constants.TypeName.Legacy);
        const openLegacySpy = vi.spyOn(UiBridges_LegacyRuntime, "openLegacyPanel").mockResolvedValue(true);

        const uninstallLogin = installLoginSlice();
        const uninstallLobby = installLobbySlice();
        try {
            AppSessions_NavigationStore.resetRoute({ type: "Lobby" });
            render(
                <>
                    <AppHeader />
                    <LobbyPage />
                    <LoginSliceModalHost />
                    <LobbySliceOverlayHost />
                </>,
            );

            // Header hides redundant nickname pill on Lobby and shows clickable Game Version pill
            expect(document.querySelector("[data-header-user-badge]")).toBeNull();
            const versionPill = document.querySelector("[data-header-version-pill]");
            expect(versionPill).not.toBeNull();
            expect(versionPill).toHaveTextContent("Legacy");
            fireEvent.click(versionPill!);
            expect(openLegacySpy).toHaveBeenCalledWith("CommonChangeVersionPanel", undefined);
            openLegacySpy.mockClear();

            // Utility grid has exactly 3 buttons without Game Version
            const utilityGrid = document.querySelector("[data-lobby-utility-grid]");
            expect(utilityGrid).not.toBeNull();
            expect(utilityGrid!.querySelectorAll("button")).toHaveLength(3);
            expect(utilityGrid).toHaveTextContent("Map Editor");
            expect(utilityGrid).toHaveTextContent("Game Chart");
            expect(utilityGrid).toHaveTextContent("Quick Jump");
            expect(utilityGrid).not.toHaveTextContent("Game Version");

            expect(screen.getByText("GuestHero")).toBeInTheDocument();
            expect(screen.getByText("ID: 77")).toBeInTheDocument();
            expect(screen.getByText("Guest Account")).toBeInTheDocument();
            const avatarFrame = document.querySelector("[data-lobby-avatar-frame]");
            expect(avatarFrame).not.toBeNull();
            expect(avatarFrame).toHaveClass("rounded-full");
            expect(avatarFrame).not.toHaveClass("rounded-panel");
            const silentDot = document.querySelector("[data-red-dot='account-silent']");
            expect(silentDot).not.toBeNull();
            expect(avatarFrame!.contains(silentDot)).toBe(false);
            expect(document.querySelector("[data-lobby-continue-strip]")).toHaveAttribute("data-lobby-continue-strip", "calm");
            expect(screen.getByRole("button", { name: "Continue Multiplayer" })).toBeInTheDocument();
            expect(screen.getByRole("button", { name: "Continue Single Player" })).toBeInTheDocument();

            // Guest upgrade button opens React CompleteAccountModal without calling legacy
            fireEvent.click(screen.getByRole("button", { name: "Set Login Info" }));
            expect(screen.getByLabelText("Account")).toBeInTheDocument();
            expect(openLegacySpy).not.toHaveBeenCalled();

            // Clicking account summary opens legacy UserPanel
            fireEvent.click(screen.getByText("GuestHero"));
            expect(openLegacySpy).toHaveBeenCalledWith("UserPanel", { userId: 77 });
        } finally {
            uninstallLobby();
            uninstallLogin();
        }
    });

    it("hides header Game Version pill on LobbyMenu route", () => {
        seedCommonText();
        seedUser();
        vi.spyOn(Lobby_BadgeController, "ensureHydrated").mockResolvedValue(Lobby_BadgeStore.getSnapshot());
        AppSessions_NavigationStore.resetRoute({ type: "LobbyMenu", menu: "Mcr" });
        render(<AppHeader />);
        expect(document.querySelector("[data-header-version-pill]")).toBeNull();
    });

    it("renders urgent amber continue bar with exact counts from LobbyBadgeStore and opens external links via confirm", () => {
        seedCommonText();
        seedUser();
        vi.spyOn(Lobby_BadgeController, "ensureHydrated").mockResolvedValue(Lobby_BadgeStore.getSnapshot());
        const showConfirm = vi.fn();
        UiBridges_AppUiBridge.setBaseHandler({ showConfirm });

        const openMpwMyWarListSpy = vi.spyOn(Helpers_GameFlow, "openMpwMyWarList").mockImplementation(() => {});
        const openMpwMyRoomListSpy = vi.spyOn(Helpers_GameFlow, "openMpwMyRoomList").mockImplementation(() => {});
        const openWatchWarSpy = vi.spyOn(Helpers_GameFlow, "openWatchWar").mockImplementation(() => {});
        const windowOpenSpy = vi.spyOn(window, "open").mockImplementation(() => null);

        act(() => {
            Lobby_BadgeStore.applyServerSummary({
                myTurnWarArray: [
                    { warId: 1, warType: WarTypes_Constants.WarTypeId.McwStd },
                    { warId: 2, warType: WarTypes_Constants.WarTypeId.MrwStd },
                ],
                mcrActionableRoomIdArray: [10],
                ccrActionableRoomIdArray: [],
                mfrActionableRoomIdArray: [],
                mrrActionableRoomIdArray: [20],
                mmrActionableRoomIdArray: [],
                atrActionableRoomIdArray: [],
                watchRequestedWarIdArray: [99],
                registrationTourneyIdArray: [],
                reviewingMapCount: 0,
            }, Date.now());
        });

        render(<LobbyPage />);

        expect(document.querySelector("[data-lobby-continue-strip]")).toHaveAttribute("data-lobby-continue-strip", "urgent");
        expect(screen.getByText("5 pending")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Your Turn · 2" }));
        expect(openMpwMyWarListSpy).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole("button", { name: "Rooms Ready · 2" }));
        expect(openMpwMyRoomListSpy).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole("button", { name: "Spectate Requests · 1" }));
        expect(openWatchWarSpy).toHaveBeenCalledWith("HandleRequest");

        // Mode cards have red dots
        expect(document.querySelector("[data-red-dot='mode-multi']")).not.toBeNull();
        expect(document.querySelector("[data-red-dot='mode-ranked']")).not.toBeNull();

        // Discord link confirmation
        fireEvent.click(screen.getByRole("button", { name: "Discord" }));
        expect(showConfirm).toHaveBeenCalledTimes(1);
        expect(showConfirm.mock.calls[0][0].getContent()).toBe("Open Discord?");
        showConfirm.mock.calls[0][0].callback();
        expect(windowOpenSpy).toHaveBeenCalled();
    });

    it("folds Community & Links into a popover and shows clamped mode subtitles on mobile viewports", async () => {
        seedCommonText();
        seedUser();
        vi.spyOn(Lobby_BadgeController, "ensureHydrated").mockResolvedValue(Lobby_BadgeStore.getSnapshot());
        const showConfirm = vi.fn();
        UiBridges_AppUiBridge.setBaseHandler({ showConfirm });

        const expectedSubtitles = [
            "Versus Mode · Coop Mode · Unranked Match · Regular Tournament",
            "Preview Maps · Set Number of Games · Set Game Timer",
            "Campaign · RogueLike · War Room · Custom Mode",
        ];

        const origW = window.innerWidth;
        const origH = window.innerHeight;
        try {
            Object.defineProperty(window, "innerWidth", { value: 375, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 812, configurable: true });

            const { container, unmount } = render(<LobbyPage />);
            expect(container.querySelector("[data-lobby-community]")).toBeNull();
            const portraitSubtitles = Array.from(container.querySelectorAll("[data-lobby-mode-subtitle]"));
            expect(portraitSubtitles).toHaveLength(3);
            expect(portraitSubtitles.map(el => el.textContent)).toEqual(expectedSubtitles);
            for (const el of portraitSubtitles) {
                expect(el).toHaveClass("line-clamp-2");
            }

            const trigger = container.querySelector("[data-lobby-community-trigger]");
            expect(trigger).not.toBeNull();
            fireEvent.click(trigger!);

            expect(screen.queryByText("Welcome to TinyWars")).not.toBeInTheDocument();
            expect(screen.queryByText("Tactical turn-based strategy")).not.toBeInTheDocument();
            expect(screen.getByText("QQ Group: 368142455")).toBeInTheDocument();
            expect(screen.getByRole("button", { name: "GitHub" })).toBeInTheDocument();

            fireEvent.click(screen.getByRole("button", { name: "Discord" }));
            await waitFor(() => {
                expect(screen.queryByText("QQ Group: 368142455")).not.toBeInTheDocument();
            });
            expect(showConfirm).toHaveBeenCalledTimes(1);
            expect(showConfirm.mock.calls[0][0].getContent()).toBe("Open Discord?");
            unmount();

            Object.defineProperty(window, "innerWidth", { value: 844, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 390, configurable: true });
            const landscapeRender = render(<LobbyPage />);
            expect(landscapeRender.container.querySelector("[data-lobby-community]")).toBeNull();
            const landscapeSubtitles = Array.from(landscapeRender.container.querySelectorAll("[data-lobby-mode-subtitle]"));
            expect(landscapeSubtitles).toHaveLength(3);
            expect(landscapeSubtitles.map(el => el.textContent)).toEqual(expectedSubtitles);
            for (const el of landscapeSubtitles) {
                expect(el).toHaveClass("line-clamp-2");
            }
            landscapeRender.unmount();

            Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });
            const desktopRender = render(<LobbyPage />);
            const desktopSubtitles = Array.from(desktopRender.container.querySelectorAll("[data-lobby-mode-subtitle]"));
            expect(desktopSubtitles).toHaveLength(3);
            expect(desktopSubtitles.map(el => el.textContent)).toEqual(expectedSubtitles);
            for (const el of desktopSubtitles) {
                expect(el).not.toHaveClass("line-clamp-2");
            }
        } finally {
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
        }
    });

    it("blocks outside interactions when mobile Community popover is open and dismisses on backdrop click or back", async () => {
        seedCommonText();
        seedUser();
        vi.spyOn(Lobby_BadgeController, "ensureHydrated").mockResolvedValue(Lobby_BadgeStore.getSnapshot());
        const openLobbyMenuSpy = vi.spyOn(Helpers_GameFlow, "openLobbyMenu").mockImplementation(() => {});

        const origW = window.innerWidth;
        const origH = window.innerHeight;
        try {
            Object.defineProperty(window, "innerWidth", { value: 375, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 812, configurable: true });

            const { container } = render(<LobbyPage />);
            const trigger = container.querySelector("[data-lobby-community-trigger]") as HTMLElement;
            expect(trigger).not.toBeNull();

            fireEvent.click(trigger);
            const modalRoot = document.getElementById("tw-modal-root")!;
            const backdrop = modalRoot.querySelector("[data-tw-popover-backdrop='true']") as HTMLElement;
            expect(backdrop).not.toBeNull();
            expect(backdrop).toHaveClass("pointer-events-auto", "fixed", "inset-0");
            expect(Helpers_InputGate.isPointerBlocked()).toBe(true);
            expect(AppSessions_NavigationStore.getOverlayStack().some(o => o.panelId === "LobbyCommunityPopover")).toBe(true);

            // Clicking inside keeps the popover open.
            fireEvent.click(screen.getByText("QQ Group: 368142455"));
            expect(modalRoot.querySelector("[data-tw-popover-backdrop='true']")).not.toBeNull();

            // Clicking outside (backdrop) closes the popover without triggering lobby buttons.
            fireEvent.click(backdrop);
            await waitFor(() => {
                expect(screen.queryByText("QQ Group: 368142455")).not.toBeInTheDocument();
                expect(modalRoot.querySelector("[data-tw-popover-backdrop='true']")).toBeNull();
            });
            expect(openLobbyMenuSpy).not.toHaveBeenCalled();
            expect(Helpers_InputGate.isPointerBlocked()).toBe(false);
            expect(AppSessions_NavigationStore.getOverlayStack()).toHaveLength(0);

            // Re-open and close via apkBack.
            fireEvent.click(trigger);
            expect(screen.getByText("QQ Group: 368142455")).toBeInTheDocument();
            act(() => {
                expect(AppSessions_NavigationBackController.requestBack("apkBack")).toBe("consumed");
            });
            await waitFor(() => {
                expect(screen.queryByText("QQ Group: 368142455")).not.toBeInTheDocument();
                expect(modalRoot.querySelector("[data-tw-popover-backdrop='true']")).toBeNull();
            });
            expect(Helpers_InputGate.isPointerBlocked()).toBe(false);
        } finally {
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
        }
    });

    it("unifies account summary and calm continue actions inside command bar on desktop and mobile landscape", () => {
        seedCommonText();
        seedUser({ userId: 88, nickname: "GuestCmdr", isSilent: true });
        vi.spyOn(Lobby_BadgeController, "ensureHydrated").mockResolvedValue(Lobby_BadgeStore.getSnapshot());

        const origW = window.innerWidth;
        const origH = window.innerHeight;
        try {
            // Desktop (1440×900)
            Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });
            const { container, unmount } = render(<LobbyPage />);
            const desktopBar = container.querySelector("[data-lobby-command-bar]");
            expect(desktopBar).not.toBeNull();
            expect(desktopBar!.querySelector("[data-lobby-account-summary]")).not.toBeNull();
            expect(desktopBar!.querySelector("[data-lobby-continue-strip='calm']")).not.toBeNull();
            expect(desktopBar!.querySelector("[data-lobby-guest-strip]")).not.toBeNull();
            const desktopCommunity = container.querySelector("[data-lobby-community]");
            expect(desktopCommunity).not.toBeNull();
            expect(desktopCommunity).toHaveTextContent("Welcome to TinyWars");
            expect(desktopCommunity).not.toHaveTextContent("Tactical turn-based strategy");
            expect(container.querySelector("[data-lobby-community-trigger]")).toBeNull();
            expect(screen.getAllByRole("button", { name: "Continue Single Player" })).toHaveLength(1);
            unmount();

            // Mobile short landscape (844×390)
            Object.defineProperty(window, "innerWidth", { value: 844, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 390, configurable: true });
            const landscape = render(<LobbyPage />);
            const landscapeBar = landscape.container.querySelector("[data-lobby-command-bar]");
            expect(landscapeBar).not.toBeNull();
            expect(landscapeBar!.querySelector("[data-lobby-account-summary]")).not.toBeNull();
            expect(landscapeBar!.querySelector("[data-lobby-continue-strip='calm']")).not.toBeNull();
            expect(landscapeBar!.querySelector("[data-lobby-guest-strip]")).not.toBeNull();
            expect(landscapeBar!.querySelector("[data-lobby-community-trigger]")).not.toBeNull();
            expect(landscape.container.querySelector("[data-lobby-community]")).toBeNull();
            expect(screen.getAllByRole("button", { name: "Continue Single Player" })).toHaveLength(1);
        } finally {
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
        }
    });

    it("places urgent continue strip below command bar and keeps a single Continue Single Player button across viewports", () => {
        seedCommonText();
        seedUser();
        vi.spyOn(Lobby_BadgeController, "ensureHydrated").mockResolvedValue(Lobby_BadgeStore.getSnapshot());

        act(() => {
            Lobby_BadgeStore.applyServerSummary({
                myTurnWarArray: [{ warId: 1, warType: WarTypes_Constants.WarTypeId.McwStd }],
                mcrActionableRoomIdArray: [],
                ccrActionableRoomIdArray: [],
                mfrActionableRoomIdArray: [],
                mrrActionableRoomIdArray: [],
                mmrActionableRoomIdArray: [],
                atrActionableRoomIdArray: [],
                watchRequestedWarIdArray: [],
                registrationTourneyIdArray: [],
                reviewingMapCount: 0,
            }, Date.now());
        });

        const origW = window.innerWidth;
        const origH = window.innerHeight;
        try {
            const viewports = [
                { width: 1440, height: 900, expectInCommandBar: true },
                { width: 844, height: 390, expectInCommandBar: true },
                { width: 375, height: 812, expectInCommandBar: false },
            ] as const;

            for (const vp of viewports) {
                Object.defineProperty(window, "innerWidth", { value: vp.width, configurable: true });
                Object.defineProperty(window, "innerHeight", { value: vp.height, configurable: true });
                const { container, unmount } = render(<LobbyPage />);
                const topSection = container.querySelector("[data-lobby-top-section]");
                const commandBar = container.querySelector("[data-lobby-command-bar]");
                const urgentStrip = container.querySelector("[data-lobby-continue-strip='urgent']");

                expect(topSection).not.toBeNull();
                expect(commandBar).not.toBeNull();
                expect(urgentStrip).not.toBeNull();
                expect(topSection!.contains(commandBar)).toBe(true);
                expect(topSection!.contains(urgentStrip)).toBe(true);
                expect(commandBar!.contains(urgentStrip)).toBe(false);

                const continueSingleButtons = screen.getAllByRole("button", { name: "Continue Single Player" });
                expect(continueSingleButtons).toHaveLength(1);
                expect(commandBar!.contains(continueSingleButtons[0])).toBe(vp.expectInCommandBar);
                expect(urgentStrip!.contains(continueSingleButtons[0])).toBe(!vp.expectInCommandBar);
                if (vp.width === 844) {
                    expect(commandBar!.querySelector("[data-lobby-community-trigger]")).not.toBeNull();
                } else if (vp.width === 375) {
                    expect(commandBar!.querySelector("[data-lobby-account-summary] [data-lobby-community-trigger]")).not.toBeNull();
                } else {
                    expect(commandBar!.querySelector("[data-lobby-community-trigger]")).toBeNull();
                }
                unmount();
            }
        } finally {
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
        }
    });

    it("applies matching themed hover border classes without clobbering left accent strips on mode cards", () => {
        seedCommonText();
        seedUser();
        vi.spyOn(Lobby_BadgeController, "ensureHydrated").mockResolvedValue(Lobby_BadgeStore.getSnapshot());

        const { container } = render(<LobbyPage />);
        const multiCard = container.querySelector("[data-lobby-mode-card='multi']") as HTMLElement;
        const rankedCard = container.querySelector("[data-lobby-mode-card='ranked']") as HTMLElement;
        const singleCard = container.querySelector("[data-lobby-mode-card='single']") as HTMLElement;

        expect(multiCard).toHaveClass(
            "border-l-[3px]",
            "border-l-accent-primary",
            "hover:border-border-strong",
            "hover:border-l-accent-primary-hover",
        );
        expect(rankedCard).toHaveClass(
            "border-l-[3px]",
            "border-l-accent-gold",
            "hover:border-accent-gold-border",
            "hover:border-l-accent-gold",
        );
        expect(singleCard).toHaveClass(
            "border-l-[3px]",
            "border-l-status-success",
            "hover:border-status-success-border",
            "hover:border-l-status-success",
        );
        expect(singleCard).not.toHaveClass("hover:border-border-strong");
    });
});

describe("LobbyMenuPage", () => {
    it("switches multiplayer 5 modes inline without Ranked Match and shows mode help via React bridge", () => {
        seedCommonText();
        seedUser();
        vi.spyOn(Lobby_BadgeController, "ensureHydrated").mockResolvedValue(Lobby_BadgeStore.getSnapshot());
        const replaceSpy = vi.spyOn(Helpers_GameFlow, "replaceLobbyMenu").mockImplementation(() => {});
        const openLegacySpy = vi.spyOn(UiBridges_LegacyRuntime, "openLegacyPanel").mockResolvedValue(true);
        const showHelp = vi.fn();
        UiBridges_AppUiBridge.setBaseHandler({ showHelp });

        render(<LobbyMenuPage menu="Mcr" />);

        const tabs = screen.getAllByRole("tab");
        expect(tabs).toHaveLength(5);
        expect(tabs.map(tab => tab.getAttribute("data-mode-tab"))).toEqual(["Mcr", "Ccr", "Mfr", "Mmr", "Atr"]);
        expect(screen.queryByRole("tab", { name: "Ranked Match" })).toBeNull();
        expect(document.querySelector("[data-mode-tab='Mrr']")).toBeNull();

        fireEvent.click(screen.getByRole("tab", { name: "Coop Mode" }));
        expect(replaceSpy).toHaveBeenCalledWith("Ccr");
        expect(openLegacySpy).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("button", { name: "Mode Info" }));
        expect(showHelp).toHaveBeenCalledTimes(1);
        expect(showHelp.mock.calls[0][0].getContent()).toBe("Versus help text");
    });

    it("hides multiplayer submode bar on Mrr and places Mode Info action card after Preview Maps", () => {
        seedCommonText();
        seedUser();
        vi.spyOn(Lobby_BadgeController, "ensureHydrated").mockResolvedValue(Lobby_BadgeStore.getSnapshot());
        const replaceSpy = vi.spyOn(Helpers_GameFlow, "replaceLobbyMenu").mockImplementation(() => {});
        const showHelp = vi.fn();
        UiBridges_AppUiBridge.setBaseHandler({ showHelp });

        const { container } = render(<LobbyMenuPage menu="Mrr" />);

        expect(screen.queryByRole("tablist")).toBeNull();
        expect(container.querySelector("[data-mode-tab]")).toBeNull();

        const grid = container.querySelector("[data-lobby-menu-grid]");
        expect(grid).not.toBeNull();
        const actionIds = Array.from(grid!.querySelectorAll("[data-menu-action]")).map(el => (
            el.getAttribute("data-menu-action")
        ));
        expect(actionIds).toEqual([
            "mrr-set-count",
            "mrr-ban-map",
            "mrr-set-timer",
            "mrr-my-rooms",
            "mrr-continue",
            "mrr-preview-maps",
            "mrr-mode-help",
        ]);

        fireEvent.click(grid!.querySelector("[data-menu-action='mrr-mode-help']")!);
        expect(showHelp).toHaveBeenCalledTimes(1);
        expect(showHelp.mock.calls[0][0].getTitle()).toBe("Ranked Match");
        expect(showHelp.mock.calls[0][0].getContent()).toBe("Ranked help text");

        fireEvent.click(screen.getByRole("button", { name: "Multi Player" }));
        expect(replaceSpy).toHaveBeenCalledWith("Mcr");
    });

    it("covers Mfr create toast, Atr empty & populated registration, and Ww back navigation", async () => {
        seedCommonText();
        seedUser();
        vi.spyOn(Lobby_BadgeController, "ensureHydrated").mockResolvedValue(Lobby_BadgeStore.getSnapshot());
        const showToastLang = vi.fn();
        UiBridges_AppUiBridge.setBaseHandler({ showToastLang });
        const openLegacySpy = vi.spyOn(UiBridges_LegacyRuntime, "openLegacyPanel").mockResolvedValue(true);
        const openLegacyUnsafeSpy = vi.spyOn(UiBridges_LegacyRuntime, "openLegacyPanelUnsafe").mockResolvedValue(true);
        const goBackSpy = vi.spyOn(Helpers_GameFlow, "goBack").mockReturnValue("handled");

        const { rerender } = render(<LobbyMenuPage menu="Mfr" />);
        fireEvent.click(screen.getByRole("button", { name: "Create Room" }));
        expect(showToastLang).toHaveBeenCalledWith(Lang_TextType.TextType.A0198);

        // Atr empty registration
        const phaseSpy = vi.spyOn(AutoTourneys_Mains_Provider, "getSinglePhaseInfoArrayForPhase")
            .mockResolvedValueOnce([]);
        rerender(<LobbyMenuPage menu="Atr" />);
        fireEvent.click(screen.getByRole("button", { name: "Registration" }));
        await waitFor(() => {
            expect(showToastLang).toHaveBeenCalledWith(Lang_TextType.TextType.A0403);
        });
        expect(openLegacySpy).not.toHaveBeenCalled();
        expect(openLegacyUnsafeSpy).not.toHaveBeenCalled();

        // Atr populated registration marks notified & opens AtRegisterPanel
        phaseSpy.mockResolvedValueOnce([
            { getTourneyId: () => 55 } as unknown as Awaited<ReturnType<typeof AutoTourneys_Mains_Provider.getSinglePhaseInfoArrayForPhase>>[number],
        ]);
        const notifySpy = vi.spyOn(AutoTourneys_Mains_Provider, "setIsNotifiedForRegistration").mockImplementation(() => {});
        fireEvent.click(screen.getByRole("button", { name: "Registration" }));
        await waitFor(() => {
            expect(notifySpy).toHaveBeenCalledWith(55, true);
            expect(openLegacyUnsafeSpy).toHaveBeenCalledWith("AtRegisterPanel", undefined);
        });

        // Ww sub-menu back
        rerender(<LobbyMenuPage menu="Ww" />);
        fireEvent.click(screen.getAllByRole("button", { name: "Back" })[0]);
        expect(goBackSpy).toHaveBeenCalledTimes(1);
    });

    it("shows RogueLike pending clear / continue run status on Spm and guards AI user IDs 10000..10099", async () => {
        seedCommonText();
        seedUser({ userId: 10005 });
        vi.spyOn(Lobby_BadgeController, "ensureHydrated").mockResolvedValue(Lobby_BadgeStore.getSnapshot());
        const worldSaveSpy = vi.spyOn(RogueLike_Mains_Provider, "getWorldSave").mockResolvedValue({
            getPendingLevelClear: () => ({}),
            getPhase: () => RogueLike_Constants.RunPhase.Battle,
        } as unknown as Awaited<ReturnType<typeof RogueLike_Mains_Provider.getWorldSave>>);

        const { unmount } = render(<LobbyMenuPage menu="Spm" />);
        expect(worldSaveSpy).not.toHaveBeenCalled();
        expect(screen.queryByText("Pending Clear")).not.toBeInTheDocument();
        unmount();

        // Regular player sees pending clear badge (once, no duplicate description)
        seedUser({ userId: 200 });
        const origW = window.innerWidth;
        const origH = window.innerHeight;
        try {
            Object.defineProperty(window, "innerWidth", { value: 844, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 390, configurable: true });
            const { container } = render(<LobbyMenuPage menu="Spm" />);
            expect(await screen.findAllByText("Pending Clear")).toHaveLength(1);
            expect(container.querySelector("[data-lobby-menu-grid]")).toHaveClass("grid-cols-3");
        } finally {
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
        }
    });

    it("applies matching themed accent hover borders to primary action cards and neutral hover borders to secondary cards", () => {
        seedCommonText();
        seedUser();
        vi.spyOn(Lobby_BadgeController, "ensureHydrated").mockResolvedValue(Lobby_BadgeStore.getSnapshot());

        const { container, rerender } = render(<LobbyMenuPage menu="Mcr" />);
        expect(container.querySelector("[data-menu-action='mcr-create']")).toHaveClass(
            "border-l-[3px]",
            "border-l-accent-primary",
            "hover:border-border-strong",
            "hover:border-l-accent-primary-hover",
        );
        const mcrJoin = container.querySelector("[data-menu-action='mcr-join']") as HTMLElement;
        expect(mcrJoin).toHaveClass("hover:border-border-strong");
        expect(mcrJoin).not.toHaveClass("border-l-[3px]");

        rerender(<LobbyMenuPage menu="Mrr" />);
        const mrrPrimary = container.querySelector("[data-menu-action='mrr-set-count']") as HTMLElement;
        expect(mrrPrimary).toHaveClass(
            "border-l-[3px]",
            "border-l-accent-gold",
            "hover:border-accent-gold-border",
            "hover:border-l-accent-gold",
        );
        expect(mrrPrimary).not.toHaveClass("hover:border-border-strong");

        rerender(<LobbyMenuPage menu="Atr" />);
        const atrPrimary = container.querySelector("[data-menu-action='atr-register']") as HTMLElement;
        expect(atrPrimary).toHaveClass(
            "border-l-[3px]",
            "border-l-accent-gold",
            "hover:border-accent-gold-border",
            "hover:border-l-accent-gold",
        );
        expect(atrPrimary).not.toHaveClass("hover:border-border-strong");

        rerender(<LobbyMenuPage menu="Spm" />);
        const spmPrimary = container.querySelector("[data-menu-action='spm-campaign']") as HTMLElement;
        expect(spmPrimary).toHaveClass(
            "border-l-[3px]",
            "border-l-status-success",
            "hover:border-status-success-border",
            "hover:border-l-status-success",
        );
        expect(spmPrimary).not.toHaveClass("hover:border-border-strong");
        const spmContinue = container.querySelector("[data-menu-action='spm-continue']") as HTMLElement;
        expect(spmContinue).toHaveClass("hover:border-border-strong");
        expect(spmContinue).not.toHaveClass("border-l-[3px]");
    });
});

describe("QuickJumpOverlay & disabledReactSlices hot rollback for lobby", () => {
    it("opens via LobbyStartPanel override and hot-rolls back Lobby & LobbyMenu cleanly", () => {
        seedCommonText();
        seedUser();
        vi.spyOn(Lobby_BadgeController, "ensureHydrated").mockResolvedValue(Lobby_BadgeStore.getSnapshot());
        const uninstall = installLobbySlice();
        const notifyClosed = vi.fn();
        try {
            AppSessions_NavigationStore.resetRoute({ type: "LobbyMenu", menu: "Mcr" });
            const { container } = render(
                <>
                    <MainRouteView
                        routeRenderers={{
                            Lobby: () => <LobbyPage />,
                            LobbyMenu: route => route.type === "LobbyMenu" ? <LobbyMenuPage menu={route.menu} /> : null,
                        }}
                    />
                    <LobbySliceOverlayHost />
                </>,
            );

            expect(container.querySelector("[data-current-route='LobbyMenu']")).toHaveAttribute("data-route-owner", "react");

            const override = UiBridges_PanelOverrideRegistry.getOverride("LobbyStartPanel");
            expect(override).not.toBeNull();
            act(() => {
                void override!.open(undefined, { panelId: "LobbyStartPanel", layer: 0, notifyClosed });
            });
            expect(screen.getByText("Quick Jump")).toBeInTheDocument();
            const quickJumpDialog = document.getElementById("tw-modal-root")!.querySelector("[data-panel-id='LobbyStartPanel']") as HTMLElement;
            expect(quickJumpDialog).not.toBeNull();
            const quickJumpHeader = quickJumpDialog.querySelector("[data-tw-overlay-header='true']") as HTMLElement;
            expect(quickJumpHeader).toHaveClass("px-4", "py-1.5");
            expect(quickJumpHeader.querySelector("button[aria-label='Close']")).not.toBeNull();

            // Disable lobby slice -> hot rollback closes QuickJump and returns ownership to legacy
            act(() => {
                UiBridges_PanelOverrideRegistry.setDisabledSlices(["lobby"]);
            });
            expect(container.querySelector("[data-current-route='LobbyMenu']")).toHaveAttribute("data-route-owner", "legacy");
            expect(screen.queryByText("Quick Jump")).not.toBeInTheDocument();
            expect(notifyClosed).toHaveBeenCalledTimes(1);
            expect(UiBridges_PanelOverrideRegistry.hasOverride("LobbyStartPanel")).toBe(false);

            // Re-enable -> restores cleanly
            act(() => {
                UiBridges_PanelOverrideRegistry.setDisabledSlices([]);
            });
            expect(container.querySelector("[data-current-route='LobbyMenu']")).toHaveAttribute("data-route-owner", "react");
            act(() => {
                openQuickJump();
            });
            expect(screen.getByText("Quick Jump")).toBeInTheDocument();
        } finally {
            uninstall();
        }
    });

    it("includes RogueLike under Single Player and navigates to RlwCampaignList", () => {
        seedCommonText();
        seedUser();
        vi.spyOn(Lobby_BadgeController, "ensureHydrated").mockResolvedValue(Lobby_BadgeStore.getSnapshot());
        const gotoRlwSpy = vi.spyOn(Helpers_GameFlow, "gotoRlwCampaignListPanel").mockImplementation(() => {});
        const uninstall = installLobbySlice();
        try {
            render(<LobbySliceOverlayHost />);
            act(() => {
                openQuickJump();
            });

            const quickJumpDialog = document.getElementById("tw-modal-root")!.querySelector("[data-panel-id='LobbyStartPanel']") as HTMLElement;
            expect(quickJumpDialog).not.toBeNull();
            const spIds = Array.from(quickJumpDialog.querySelectorAll("[data-quick-jump-item^='sp-']"))
                .map(el => el.getAttribute("data-quick-jump-item"));
            expect(spIds).toEqual([
                "sp-campaign",
                "sp-roguelike",
                "sp-war-room",
                "sp-sandbox",
                "sp-continue",
            ]);

            const rogueLikeButton = quickJumpDialog.querySelector("[data-quick-jump-item='sp-roguelike']") as HTMLElement;
            expect(rogueLikeButton).toHaveTextContent("RogueLike");

            fireEvent.click(rogueLikeButton);
            expect(gotoRlwSpy).toHaveBeenCalledTimes(1);
            expect(screen.queryByText("Quick Jump")).not.toBeInTheDocument();
        } finally {
            uninstall();
        }
    });
});
