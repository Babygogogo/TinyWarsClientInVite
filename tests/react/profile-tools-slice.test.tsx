import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
    AppSessions_AuthUserStore,
    AppSessions_NavigationBackController,
    ChangeLogs_Gateway,
    ChangeLogs_Store,
    Common_Model_CommonProxy,
    GameVersions_Constants,
    Helpers_AppEnv,
    Lang_CommonText,
    Lang_TextType,
    UiBridges_AppUiBridge,
    UiBridges_LegacyRuntime,
    UiBridges_PanelOverrideRegistry,
} from "../../src/internal.ts";
import { S as ServerStatusResponse } from "../../src/proto/schema/CommonProto/NetMessage/MsgCommonGetServerStatus/S.ts";
import { openPanelOrLegacy } from "../../src/react/bridge/ReactPanelRegistry.ts";
import {
    PROFILE_SLICE_ID,
    ProfileSliceOverlayHost,
    installProfileSlice,
    resetProfileSliceStoreForTest,
} from "../../src/react/features/profile/index.ts";

function seedCommonText(): void {
    const entries: Array<[Lang_TextType.TextType, string]> = [
        [Lang_TextType.TextType.B0014, "d"],
        [Lang_TextType.TextType.B0015, "h"],
        [Lang_TextType.TextType.B0016, "m"],
        [Lang_TextType.TextType.B0017, "s"],
        [Lang_TextType.TextType.B0143, "Help"],
        [Lang_TextType.TextType.B0146, "Back"],
        [Lang_TextType.TextType.B0154, "Cancel"],
        [Lang_TextType.TextType.B0204, "Close"],
        [Lang_TextType.TextType.B0278, "No Data"],
        [Lang_TextType.TextType.B0317, "Modify"],
        [Lang_TextType.TextType.B0327, "Server Status"],
        [Lang_TextType.TextType.B0328, "Accounts"],
        [Lang_TextType.TextType.B0329, "Users' Online Time"],
        [Lang_TextType.TextType.B0330, "New Accounts"],
        [Lang_TextType.TextType.B0331, "Active Accounts"],
        [Lang_TextType.TextType.B0385, "Legacy"],
        [Lang_TextType.TextType.B0454, "Add Message"],
        [Lang_TextType.TextType.B0457, "Change Log"],
        [Lang_TextType.TextType.B0520, "Switch"],
        [Lang_TextType.TextType.B0622, "Test"],
        [Lang_TextType.TextType.B0623, "Current Version"],
        [Lang_TextType.TextType.B0932, "Tutorial 1"],
        [Lang_TextType.TextType.B0933, "Tutorial 2"],
        [Lang_TextType.TextType.B0978, "Tutorial"],
        [Lang_TextType.TextType.B1029, "Previous"],
        [Lang_TextType.TextType.B1030, "Next"],
        [Lang_TextType.TextType.B1101, "Ongoing MP Games"],
        [Lang_TextType.TextType.B1131, "DoR"],
        [Lang_TextType.TextType.B1179, "Download APK"],
        [Lang_TextType.TextType.B1277, "Game Version"],
        [Lang_TextType.TextType.B1308, "Tiny Wars 2"],
        [Lang_TextType.TextType.B1348, "Trilogy"],
        [Lang_TextType.TextType.A0040, "Loading..."],
        [Lang_TextType.TextType.A0217, "Classic description text"],
        [Lang_TextType.TextType.A0218, "Test description text"],
        [Lang_TextType.TextType.A0219, "Version help"],
        [Lang_TextType.TextType.A0321, "Tutorial body 1"],
        [Lang_TextType.TextType.A0322, "Tutorial body 2"],
        [Lang_TextType.TextType.A0438, "DoR description text"],
        [Lang_TextType.TextType.A0555, "Download APK confirm?"],
        [Lang_TextType.TextType.A0843, "Tiny Wars 2 description text"],
        [Lang_TextType.TextType.A0886, "Trilogy description text"],
        [Lang_TextType.TextType.Players, "Players"],
    ];
    for (const [textType, text] of entries) {
        Lang_CommonText.CommonText[textType] = [text, text, text];
    }
}

afterEach(() => {
    resetProfileSliceStoreForTest();
    ChangeLogs_Store.resetForTest();
    AppSessions_AuthUserStore.reset();
    vi.restoreAllMocks();
});

describe("profile system tools (1C-1)", () => {
    it("opens ChangeVersionModal with 5 versions, marks current, confirms APK download, and supports hot rollback", async () => {
        seedCommonText();
        const showConfirmSpy = vi.spyOn(UiBridges_AppUiBridge, "showConfirm").mockImplementation(() => {});
        const legacyOpenSpy = vi.spyOn(UiBridges_LegacyRuntime, "openLegacyPanel").mockResolvedValue(true);
        vi.spyOn(Helpers_AppEnv, "getGameVersion").mockReturnValue(GameVersions_Constants.TypeName.Legacy);
        const windowOpenSpy = vi.spyOn(window, "open").mockImplementation(() => null);

        const uninstall = installProfileSlice();
        render(<ProfileSliceOverlayHost />);

        const handled = await act(async () => openPanelOrLegacy("CommonChangeVersionPanel"));
        expect(handled).toBe(true);
        expect(legacyOpenSpy).not.toHaveBeenCalled();

        const dialog = screen.getByRole("dialog");
        expect(dialog.getAttribute("data-panel-id")).toBe("CommonChangeVersionPanel");
        expect(within(dialog).getAllByRole("radio")).toHaveLength(5);
        expect(within(dialog).getByText("Current Version")).toBeInTheDocument();
        expect(within(dialog).getByRole("button", { name: "Switch" })).toBeDisabled();

        fireEvent.click(within(dialog).getByRole("button", { name: "Download APK" }));
        expect(showConfirmSpy).toHaveBeenCalledTimes(1);

        // Select another version and switch
        fireEvent.click(within(dialog).getByRole("radio", { name: /Test/ }));
        const switchBtn = within(dialog).getByRole("button", { name: "Switch" });
        expect(switchBtn).not.toBeDisabled();
        fireEvent.click(switchBtn);
        expect(windowOpenSpy).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

        // Re-open then hot rollback
        await act(async () => openPanelOrLegacy("CommonChangeVersionPanel"));
        expect(screen.getByRole("dialog")).toBeInTheDocument();
        act(() => {
            UiBridges_PanelOverrideRegistry.setDisabledSlices([PROFILE_SLICE_ID]);
        });
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

        await act(async () => openPanelOrLegacy("CommonChangeVersionPanel"));
        expect(legacyOpenSpy).toHaveBeenCalledWith("CommonChangeVersionPanel", undefined);

        uninstall();
    });

    it("places icon-only Help next to Close in ChangeVersionModal header and keeps full-width description layout", async () => {
        seedCommonText();
        const showHelpSpy = vi.spyOn(UiBridges_AppUiBridge, "showHelp").mockImplementation(() => {});
        vi.spyOn(Helpers_AppEnv, "getGameVersion").mockReturnValue(GameVersions_Constants.TypeName.Legacy);
        const origW = window.innerWidth;
        const origH = window.innerHeight;

        const uninstall = installProfileSlice();
        try {
            Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });

            const { unmount } = render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacy("CommonChangeVersionPanel"));

            const dialog = screen.getByRole("dialog");
            const header = dialog.querySelector("[data-tw-overlay-header='true']") as HTMLElement;
            const footer = dialog.querySelector("[data-tw-overlay-footer='true']") as HTMLElement;

            const helpBtn = within(header).getByRole("button", { name: "Help" });
            const closeBtn = within(header).getByRole("button", { name: "Close" });
            expect(helpBtn).toHaveAttribute("title", "Help");
            expect(helpBtn.textContent).toBe("");
            expect(helpBtn).toHaveClass("size-8");
            expect(helpBtn.nextElementSibling).toBe(closeBtn);
            expect(within(footer).queryByRole("button", { name: "Help" })).not.toBeInTheDocument();

            fireEvent.click(helpBtn);
            expect(showHelpSpy).toHaveBeenCalledTimes(1);
            expect(showHelpSpy.mock.calls[0][0].getContent()).toBe("Version help");

            const radios = within(dialog).getAllByRole("radio");
            expect(radios).toHaveLength(5);
            for (const radio of radios) {
                const desc = radio.querySelector("p");
                expect(desc).not.toBeNull();
                expect(desc?.parentElement).toBe(radio);
                const check = radio.querySelector("[data-selected-check]");
                expect(check).not.toBeNull();
                const isSelected = radio.getAttribute("aria-checked") === "true";
                expect(check).toHaveAttribute("data-selected-check", isSelected ? "true" : "false");
                if (isSelected) {
                    expect(check).not.toHaveClass("invisible");
                } else {
                    expect(check).toHaveClass("invisible");
                }
            }

            // Switching selection toggles check visibility without changing DOM structure
            const testRadio = within(dialog).getByRole("radio", { name: /Test/ });
            const legacyRadio = within(dialog).getByRole("radio", { name: /Legacy/ });
            fireEvent.click(testRadio);
            expect(testRadio.querySelector("[data-selected-check]")).toHaveAttribute("data-selected-check", "true");
            expect(testRadio.querySelector("[data-selected-check]")).not.toHaveClass("invisible");
            expect(legacyRadio.querySelector("[data-selected-check]")).toHaveAttribute("data-selected-check", "false");
            expect(legacyRadio.querySelector("[data-selected-check]")).toHaveClass("invisible");
            expect(testRadio.querySelector("p")?.parentElement).toBe(testRadio);
            unmount();

            // Short landscape (844x390) uses compact size-7 header icon button
            Object.defineProperty(window, "innerWidth", { value: 844, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 390, configurable: true });
            render(<ProfileSliceOverlayHost />);
            const compactDialog = screen.getByRole("dialog");
            const compactHeader = compactDialog.querySelector("[data-tw-overlay-header='true']") as HTMLElement;
            expect(within(compactHeader).getByRole("button", { name: "Help" })).toHaveClass("size-7");
        } finally {
            uninstall();
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
        }
    });

    it("loads ChangeLog entries and exposes Add/Modify for editors", async () => {
        seedCommonText();
        AppSessions_AuthUserStore.applyProjection({
            auth: { isLoggedIn: true, userId: 1, account: "admin", isSilentAccount: false },
            profile: {
                nickname: "Admin",
                avatarId: 1,
                emailAddress: null,
                unverifiedEmailAddress: null,
                emailVerificationEndTimestamp: null,
                showMedalIdArray: [],
                discordInfo: null,
            },
            privileges: {
                isAdmin: false,
                isMapCommittee: false,
                isChangeLogEditor: true,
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
        const reqSpy = vi.spyOn(ChangeLogs_Gateway, "reqChangeLogGetMessageList").mockImplementation(async () => {
            ChangeLogs_Store.setAllMessages([
                {
                    messageId: 42,
                    createTimestamp: 1700000000,
                    textList: [{ languageType: 1, text: "Hello changelog" }],
                },
            ]);
            return { ok: false, reason: "aborted" };
        });
        const inputLangSpy = vi.spyOn(UiBridges_AppUiBridge, "inputLanguageText").mockImplementation(() => {});

        const uninstall = installProfileSlice();
        render(<ProfileSliceOverlayHost />);

        await act(async () => openPanelOrLegacy("ChangeLogPanel"));
        expect(reqSpy).toHaveBeenCalledTimes(1);

        const dialog = screen.getByRole("dialog");
        await waitFor(() => {
            expect(within(dialog).getByText("Hello changelog")).toBeInTheDocument();
        });

        fireEvent.click(within(dialog).getByRole("button", { name: "Add Message" }));
        expect(inputLangSpy).toHaveBeenCalledTimes(1);
        fireEvent.click(within(dialog).getByRole("button", { name: "Modify" }));
        expect(inputLangSpy).toHaveBeenCalledTimes(2);

        uninstall();
    });

    it("renders TutorialModal with 44 chapters and navigates between topics", async () => {
        seedCommonText();
        const origScrollIntoView = HTMLElement.prototype.scrollIntoView;
        const scrollIntoViewSpy = vi.fn();
        Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
            value: scrollIntoViewSpy,
            configurable: true,
            writable: true,
        });

        const uninstall = installProfileSlice();
        try {
            render(<ProfileSliceOverlayHost />);

            await act(async () => openPanelOrLegacy("CommonTutorialPanel"));
            const dialog = screen.getByRole("dialog");
            expect(dialog.getAttribute("data-panel-id")).toBe("CommonTutorialPanel");
            expect(within(dialog).getByText("1 / 44")).toBeInTheDocument();
            expect(within(dialog).getByText("Tutorial body 1")).toBeInTheDocument();

            const prevBtn = within(dialog).getByRole("button", { name: "Previous" });
            const nextBtn = within(dialog).getByRole("button", { name: "Next" });
            expect(prevBtn).toBeDisabled();
            expect(nextBtn).not.toBeDisabled();

            scrollIntoViewSpy.mockClear();
            fireEvent.click(nextBtn);
            expect(within(dialog).getByText("2 / 44")).toBeInTheDocument();
            expect(within(dialog).getByText("Tutorial body 2")).toBeInTheDocument();
            expect(prevBtn).not.toBeDisabled();
            expect(scrollIntoViewSpy).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" });
            expect((scrollIntoViewSpy.mock.contexts.at(-1) as HTMLElement | undefined)?.getAttribute("data-tutorial-item")).toBe("2");

            // Keyboard ArrowLeft / ArrowRight stepping
            scrollIntoViewSpy.mockClear();
            fireEvent.keyDown(window, { key: "ArrowLeft" });
            expect(within(dialog).getByText("1 / 44")).toBeInTheDocument();
            expect(within(dialog).getByText("Tutorial body 1")).toBeInTheDocument();
            expect(prevBtn).toBeDisabled();
            expect((scrollIntoViewSpy.mock.contexts.at(-1) as HTMLElement | undefined)?.getAttribute("data-tutorial-item")).toBe("1");

            fireEvent.keyDown(window, { key: "ArrowRight" });
            expect(within(dialog).getByText("2 / 44")).toBeInTheDocument();
            expect(within(dialog).getByText("Tutorial body 2")).toBeInTheDocument();
        } finally {
            uninstall();
            if (origScrollIntoView === undefined) {
                Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
            } else {
                Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
                    value: origScrollIntoView,
                    configurable: true,
                    writable: true,
                });
            }
        }
    });

    it("uses custom styled Select dropdown in mobile portrait TutorialModal and closes only popup on Back", async () => {
        seedCommonText();
        const origW = window.innerWidth;
        const origH = window.innerHeight;
        const uninstall = installProfileSlice();
        const modalRoot = document.getElementById("tw-modal-root")!;
        try {
            Object.defineProperty(window, "innerWidth", { value: 375, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 812, configurable: true });

            render(<ProfileSliceOverlayHost />);
            await act(async () => openPanelOrLegacy("CommonTutorialPanel"));

            const dialog = screen.getByRole("dialog");
            expect(dialog.getAttribute("data-panel-id")).toBe("CommonTutorialPanel");
            expect(dialog.querySelector("select")).toBeNull();

            const selectContainer = dialog.querySelector("[data-tutorial-select='true']") as HTMLElement;
            expect(selectContainer).not.toBeNull();

            const trigger = within(selectContainer).getByRole("combobox", { name: "Tutorial" });
            expect(trigger).toHaveTextContent("1");
            expect(trigger).toHaveTextContent("Tutorial 1");

            fireEvent.mouseDown(trigger, { button: 0 });
            const backdrop = await waitFor(() => {
                const el = modalRoot.querySelector("[data-tw-select-backdrop='true']") as HTMLElement | null;
                expect(el).not.toBeNull();
                return el!;
            });
            expect(backdrop).toHaveClass("bg-surface-scrim/60");

            const listbox = screen.getByRole("listbox", { name: "Tutorial" });
            const options = within(listbox).getAllByRole("option");
            expect(options).toHaveLength(44);
            expect(options[0]).toHaveAttribute("aria-selected", "true");

            const option2 = options[1];
            expect(option2).toHaveTextContent("Tutorial 2");
            fireEvent.pointerDown(option2, { pointerType: "touch", button: 0 });
            fireEvent.click(option2, { button: 0 });

            await waitFor(() => {
                expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).toBeNull();
            });
            expect(within(dialog).getByText("Tutorial body 2")).toBeInTheDocument();
            expect(within(dialog).getByText("2 / 44")).toBeInTheDocument();
            expect(trigger).toHaveTextContent("2");
            expect(trigger).toHaveTextContent("Tutorial 2");

            // Re-open dropdown and press apkBack -> closes only the chapter popup, keeping TutorialModal open
            fireEvent.mouseDown(trigger, { button: 0 });
            await waitFor(() => {
                expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).not.toBeNull();
            });
            act(() => {
                expect(AppSessions_NavigationBackController.requestBack("apkBack")).toBe("consumed");
            });
            await waitFor(() => {
                expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).toBeNull();
            });
            expect(screen.getByRole("dialog")).toHaveAttribute("data-panel-id", "CommonTutorialPanel");
        } finally {
            uninstall();
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
        }
    });

    it("fetches and renders ServerStatusModal metrics", async () => {
        seedCommonText();
        const response = ServerStatusResponse.fromJson({
            totalAccounts: 1234,
            totalOnlineTime: 7200,
            newAccounts: [1, 2, 3],
            activeAccounts: [4, 5, 6],
            ongoingMpwInfo: [7, 14],
        });
        const statusSpy = vi.spyOn(Common_Model_CommonProxy, "reqCommonGetServerStatus").mockResolvedValue({
            ok: true,
            data: response,
        });

        const uninstall = installProfileSlice();
        render(<ProfileSliceOverlayHost />);

        await act(async () => openPanelOrLegacy("CommonServerStatusPanel"));
        expect(statusSpy).toHaveBeenCalledTimes(1);

        const dialog = screen.getByRole("dialog");
        await waitFor(() => {
            expect(within(dialog).getByText("1234")).toBeInTheDocument();
        });
        expect(within(dialog).getByText("2h")).toBeInTheDocument();
        expect(within(dialog).getByText("1 / 2 / 3")).toBeInTheDocument();
        expect(within(dialog).getByText("4 / 5 / 6")).toBeInTheDocument();
        expect(within(dialog).getByText("7 (Players: 14)")).toBeInTheDocument();

        uninstall();
    });
});
