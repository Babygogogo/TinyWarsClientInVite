import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
    AppSessions_AuthUserStore,
    AppSessions_NavigationStore,
    AutoTourneys_Mains_Provider,
    GameVersions_Constants,
    Helpers_AppEnv,
    Helpers_GameFlow,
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
});

describe("LobbyMenuPage", () => {
    it("switches multiplayer 6 modes inline with 0 legacy modal calls and shows mode help via React bridge", () => {
        seedCommonText();
        seedUser();
        vi.spyOn(Lobby_BadgeController, "ensureHydrated").mockResolvedValue(Lobby_BadgeStore.getSnapshot());
        const replaceSpy = vi.spyOn(Helpers_GameFlow, "replaceLobbyMenu").mockImplementation(() => {});
        const openLegacySpy = vi.spyOn(UiBridges_LegacyRuntime, "openLegacyPanel").mockResolvedValue(true);
        const showHelp = vi.fn();
        UiBridges_AppUiBridge.setBaseHandler({ showHelp });

        render(<LobbyMenuPage menu="Mcr" />);

        fireEvent.click(screen.getByRole("tab", { name: "Coop Mode" }));
        expect(replaceSpy).toHaveBeenCalledWith("Ccr");
        expect(openLegacySpy).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("button", { name: "Mode Info" }));
        expect(showHelp).toHaveBeenCalledTimes(1);
        expect(showHelp.mock.calls[0][0].getContent()).toBe("Versus help text");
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

        // Regular player sees pending clear badge
        seedUser({ userId: 200 });
        render(<LobbyMenuPage menu="Spm" />);
        expect((await screen.findAllByText("Pending Clear")).length).toBeGreaterThanOrEqual(1);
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
});
