import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
    AppSessions_AuthController,
    AppSessions_AuthUserStore,
    AppSessions_LocalSettingsController,
    AppSessions_LocalSettingsStore,
    AppSessions_UserSettingsController,
    Campaigns_Managements_Provider,
    Cos_Constants,
    GameConfigs_Provider,
    Graphics_Constants,
    Helpers_ImageSource,
    Lang_CommonText,
    Lang_TextType,
    NormalMap_Model_NormalMapModel,
    RogueLike_Managements_Provider,
    Sounds_SoundPlayer,
    Sounds_Utils,
    UiBridges_AppUiBridge,
    UiBridges_LegacyRuntime,
    UiBridges_PanelOverrideRegistry,
    Users_Proxy,
} from "../../src/internal.ts";
import { openPanelOrLegacy, openPanelOrLegacyUnsafe } from "../../src/react/bridge/ReactPanelRegistry.ts";
import {
    SETTINGS_SLICE_ID,
    SettingsSliceOverlayHost,
    installSettingsSlice,
    openAvatarPickerModal,
    openChangeNicknameModal,
    openChangePasswordModal,
    openChooseSingleBgmModal,
    openMedalPickerModal,
    resetEmailCooldownForTest,
    resetSettingsSliceStoreForTest,
} from "../../src/react/features/settings/index.ts";

function seedCommonText(): void {
    const entries: Array<[Lang_TextType.TextType, string]> = [
        [Lang_TextType.TextType.B0001, "None"],
        [Lang_TextType.TextType.B0026, "Confirm"],
        [Lang_TextType.TextType.B0132, "Filter"],
        [Lang_TextType.TextType.B0143, "Help"],
        [Lang_TextType.TextType.B0145, "Choose CO"],
        [Lang_TextType.TextType.B0146, "Back"],
        [Lang_TextType.TextType.B0149, "Change Nickname"],
        [Lang_TextType.TextType.B0150, "Discord ID"],
        [Lang_TextType.TextType.B0154, "Cancel"],
        [Lang_TextType.TextType.B0159, "Screen Orientation"],
        [Lang_TextType.TextType.B0169, "Profile"],
        [Lang_TextType.TextType.B0171, "Password"],
        [Lang_TextType.TextType.B0175, "Nickname"],
        [Lang_TextType.TextType.B0192, "Map Management"],
        [Lang_TextType.TextType.B0204, "Close"],
        [Lang_TextType.TextType.B0243, "New ID"],
        [Lang_TextType.TextType.B0271, "Map Editor"],
        [Lang_TextType.TextType.B0278, "No Data"],
        [Lang_TextType.TextType.B0327, "Server Status"],
        [Lang_TextType.TextType.B0382, "Send"],
        [Lang_TextType.TextType.B0425, "CO"],
        [Lang_TextType.TextType.B0426, "Change Password"],
        [Lang_TextType.TextType.B0427, "Old Password"],
        [Lang_TextType.TextType.B0428, "New Password"],
        [Lang_TextType.TextType.B0429, "Confirm Password"],
        [Lang_TextType.TextType.B0430, "Set Path"],
        [Lang_TextType.TextType.B0453, "Complaint"],
        [Lang_TextType.TextType.B0457, "Change Log"],
        [Lang_TextType.TextType.B0460, "Set Privilege"],
        [Lang_TextType.TextType.B0540, "Sound Settings"],
        [Lang_TextType.TextType.B0541, "BGM"],
        [Lang_TextType.TextType.B0542, "SFX"],
        [Lang_TextType.TextType.B0543, "Default"],
        [Lang_TextType.TextType.B0558, "Resolution Settings"],
        [Lang_TextType.TextType.B0560, "Settings"],
        [Lang_TextType.TextType.B0567, "Reset"],
        [Lang_TextType.TextType.B0576, "D2D"],
        [Lang_TextType.TextType.B0577, "COP"],
        [Lang_TextType.TextType.B0578, "SCOP"],
        [Lang_TextType.TextType.B0584, "Border Lines"],
        [Lang_TextType.TextType.B0624, "中文"],
        [Lang_TextType.TextType.B0625, "English"],
        [Lang_TextType.TextType.B0627, "Language"],
        [Lang_TextType.TextType.B0629, "Unit Animation"],
        [Lang_TextType.TextType.B0630, "Tile Animation"],
        [Lang_TextType.TextType.B0707, "Avatar"],
        [Lang_TextType.TextType.B0793, "Auto Scroll Map"],
        [Lang_TextType.TextType.B0827, "Opacity Settings"],
        [Lang_TextType.TextType.B0828, "Damage Calculator"],
        [Lang_TextType.TextType.B0844, "Save"],
        [Lang_TextType.TextType.B0878, "Game Management"],
        [Lang_TextType.TextType.B0880, "Manage Broadcast"],
        [Lang_TextType.TextType.B0900, "Game Chart"],
        [Lang_TextType.TextType.B0918, "Turn Notifications"],
        [Lang_TextType.TextType.B0919, "Ban/Pick Notifications"],
        [Lang_TextType.TextType.B0920, "Room Notifications"],
        [Lang_TextType.TextType.B0978, "Tutorial"],
        [Lang_TextType.TextType.B0984, "Graphic Settings"],
        [Lang_TextType.TextType.B0985, "Weather Animation"],
        [Lang_TextType.TextType.B0992, "CO BGM Settings"],
        [Lang_TextType.TextType.B1018, "Medal"],
        [Lang_TextType.TextType.B1019, "Show"],
        [Lang_TextType.TextType.B1020, "Acquisition"],
        [Lang_TextType.TextType.B1021, "Expiration"],
        [Lang_TextType.TextType.B1036, "Manage Regular Tourney"],
        [Lang_TextType.TextType.B1133, "Manage Campaigns"],
        [Lang_TextType.TextType.B1165, "Unit Flickering"],
        [Lang_TextType.TextType.B1241, "Show Replay Results"],
        [Lang_TextType.TextType.B1276, "Mail"],
        [Lang_TextType.TextType.B1277, "Game Version"],
        [Lang_TextType.TextType.B1278, "Misc Settings"],
        [Lang_TextType.TextType.B1279, "Misc"],
        [Lang_TextType.TextType.B1280, "New Texture"],
        [Lang_TextType.TextType.B1281, "Playing"],
        [Lang_TextType.TextType.B1286, "BGM Settings"],
        [Lang_TextType.TextType.B1287, "Scene"],
        [Lang_TextType.TextType.B1288, "Lobby"],
        [Lang_TextType.TextType.B1300, "Not Verified"],
        [Lang_TextType.TextType.B1325, "Master Volume"],
        [Lang_TextType.TextType.B1330, "Go to Discord"],
        [Lang_TextType.TextType.B1332, "Email"],
        [Lang_TextType.TextType.B1333, "Address"],
        [Lang_TextType.TextType.B1334, "Verification Code"],
        [Lang_TextType.TextType.B1335, "Verify"],
        [Lang_TextType.TextType.B1353, "Accept PMs from Not Following"],
        [Lang_TextType.TextType.B1368, "Units Move Faster"],
        [Lang_TextType.TextType.B1397, "Screen Vibration"],
        [Lang_TextType.TextType.B1486, "Set Login Info"],
        [Lang_TextType.TextType.B1488, "Logout"],
        [Lang_TextType.TextType.A0002, "Invalid nickname"],
        [Lang_TextType.TextType.A0048, "Invalid Discord ID"],
        [Lang_TextType.TextType.A0049, "Discord updated"],
        [Lang_TextType.TextType.A0066, "Nickname rules"],
        [Lang_TextType.TextType.A0067, "Discord help"],
        [Lang_TextType.TextType.A0148, "Password changed"],
        [Lang_TextType.TextType.A0401, "No medals"],
        [Lang_TextType.TextType.A0402, "Medal help"],
        [Lang_TextType.TextType.A0820, "BGM help"],
        [Lang_TextType.TextType.A0822, "SetPath help"],
        [Lang_TextType.TextType.A0823, "AutoScroll help"],
        [Lang_TextType.TextType.A0824, "ReplayResult help"],
        [Lang_TextType.TextType.A0860, "Email step 1"],
        [Lang_TextType.TextType.A0861, "Email step 2"],
        [Lang_TextType.TextType.A0862, "Email help"],
        [Lang_TextType.TextType.A0863, "Code sent"],
        [Lang_TextType.TextType.A0864, "Verified"],
        [Lang_TextType.TextType.A0865, "Unverified"],
        [Lang_TextType.TextType.A0866, "Verifying"],
        [Lang_TextType.TextType.A0867, "Sending code"],
        [Lang_TextType.TextType.A0888, "PM help"],
        [Lang_TextType.TextType.A1002, "Confirm logout?"],
        [Lang_TextType.TextType.Units, "Units"],
        [Lang_TextType.TextType.TileBase, "Tile Base"],
        [Lang_TextType.TextType.TileObject, "Tile Object"],
        [Lang_TextType.TextType.TileDecoration, "Tile Decoration"],
        [Lang_TextType.TextType.OperationSucceeded, "Operation succeeded."],
        [Lang_TextType.TextType.AreYouSureYouWantToContinue, "Are you sure?"],
        [Lang_TextType.TextType.GuestAccountUpgradeHint, "Upgrade guest hint"],
        [Lang_TextType.TextType.RogueLikeManagement, "RogueLike Management"],
        [Lang_TextType.TextType.ShowPassword, "Show Password"],
        [Lang_TextType.TextType.HidePassword, "Hide Password"],
        [Lang_TextType.TextType.SettingsTabGraphics, "Graphics"],
        [Lang_TextType.TextType.SettingsTabSound, "Sound"],
        [Lang_TextType.TextType.SettingsTabTools, "Tools"],
    ];
    for (const [textType, text] of entries) {
        Lang_CommonText.CommonText[textType] = [text, text, text];
    }
}

function seedLoggedInUser(options?: { readonly isAdmin?: boolean; readonly isSilentAccount?: boolean }): void {
    AppSessions_AuthUserStore.applyProjection({
        auth: {
            isLoggedIn: true,
            userId: 1001,
            account: "tester",
            isSilentAccount: options?.isSilentAccount ?? false,
        },
        profile: {
            nickname: "Commander",
            avatarId: 2,
            emailAddress: "verified@example.com",
            unverifiedEmailAddress: null,
            emailVerificationEndTimestamp: null,
            showMedalIdArray: [1],
            ownMedalArray: [
                { medalId: 1, obtainTimestamp: 1700000000, expireTimestamp: null },
            ],
            discordInfo: {
                discordId: "123456789012345678",
                ignoreRankPhaseNotification: true,
                ignoreTurnNotification: false,
                ignoreRoomNotification: false,
            },
        },
        privileges: {
            canLogin: true,
            canChat: true,
            isAdmin: options?.isAdmin ?? false,
            isMapCommittee: false,
            isChangeLogEditor: false,
            isChatManager: false,
            isAutoTourneyCommittee: false,
            isCampaignManager: false,
            isRogueLikeManager: false,
        },
        settings: {
            textureVersion: Graphics_Constants.TextureVersionId.V0,
            isSetPathMode: false,
            isShowGridBorder: true,
            isAutoScrollMap: false,
            isUnitFlickeringOnFullEnergy: true,
            isReplayResultVisible: true,
            canAcceptNotFollowingMessages: false,
            unitMoveAniSpeedMultiplierPct: 100,
            isScreenVibrationEnabled: true,
            lobbyBgmCode: 10000,
            mapEditorBgmCode: 10100,
            mapEditorAutoSaveTime: null,
            opacitySettings: {
                unitOpacity: 90,
                tileBaseOpacity: 100,
                tileObjectOpacity: 80,
                tileDecorationOpacity: 100,
            },
            coBgmSettings: [],
        },
    });
}

function createFakeBgmGameConfig() {
    const displayCategoryId = Cos_Constants.DisplayCategoryArray[0] ?? 0;
    const force = Cos_Constants.ForceArray[0] ?? 0;
    const coData: Readonly<Record<number, { readonly coId: number; readonly name: string; readonly bgmCodeArray: readonly number[] }>> = {
        1: { coId: 101, name: "Andy", bgmCodeArray: [10000, 10100, 10200] },
        2: { coId: 102, name: "Max", bgmCodeArray: [10100, 10200, 10000] },
    };

    const fakeConfig = {
        getTextArray: (textId: number) => {
            if (textId === 1) {
                return ["Lobby Theme (AW)"];
            }
            if (textId === 2) {
                return ["Editor Beat (Custom)"];
            }
            return ["Power Surge (AW)"];
        },
        getAllEnabledCoCategoryIdArray: () => [1, 2],
        getCoCategoryCfg: (coCategoryId: number) => {
            const entry = coData[coCategoryId];
            if (entry == null) {
                return null;
            }
            return {
                getName: () => entry.name,
                getBgmCodeArray: () => entry.bgmCodeArray,
            };
        },
        getCoIdByCategoryId: (coCategoryId: number) => coData[coCategoryId]?.coId ?? null,
        getCoBasicCfg: (coId: number) => {
            const found = Object.values(coData).find(entry => entry.coId === coId);
            if (found == null) {
                return null;
            }
            return {
                getName: () => found.name,
                getDisplayCategoryId: () => displayCategoryId,
                getForce: () => force,
            };
        },
    } as unknown as Parameters<typeof openChooseSingleBgmModal>[0]["gameConfig"];

    vi.spyOn(GameConfigs_Provider, "getLatestGameConfig").mockResolvedValue(fakeConfig);
    vi.spyOn(Sounds_Utils, "getAllBgmCodeArray").mockReturnValue([10000, 10100, 10200]);
    vi.spyOn(Sounds_Utils, "getBgmSfxCfg").mockImplementation((code: number) => ({
        nameTextId: code === 10000 ? 1 : (code === 10100 ? 2 : 3),
    }) as unknown as ReturnType<typeof Sounds_Utils.getBgmSfxCfg>);
    vi.spyOn(Helpers_ImageSource, "getCoEye").mockReturnValue(null);

    return fakeConfig;
}

afterEach(() => {
    resetSettingsSliceStoreForTest();
    resetEmailCooldownForTest();
    AppSessions_AuthUserStore.reset();
    AppSessions_LocalSettingsStore.reset();
    AppSessions_LocalSettingsController.resetForTest();
    AppSessions_UserSettingsController.resetForTest();
    AppSessions_AuthController.resetForTest();
    vi.restoreAllMocks();
});

describe("settings slice (1C-1)", () => {
    it("routes SoundsSettingsPanel to compact modal when logged out and falls back to legacy when slice disabled", async () => {
        seedCommonText();
        const uninstall = installSettingsSlice();
        const legacyOpenSpy = vi.spyOn(UiBridges_LegacyRuntime, "openLegacyPanel").mockResolvedValue(true);

        render(<SettingsSliceOverlayHost />);

        const handledByReact = await act(async () => openPanelOrLegacy("SoundsSettingsPanel"));
        expect(handledByReact).toBe(true);
        expect(legacyOpenSpy).not.toHaveBeenCalled();

        const dialog = screen.getByRole("dialog");
        expect(dialog.getAttribute("data-panel-id")).toBe("SoundsSettingsPanel");
        expect(within(dialog).getByText("Master Volume")).toBeInTheDocument();
        expect(within(dialog).queryByRole("tab")).not.toBeInTheDocument();

        act(() => {
            UiBridges_PanelOverrideRegistry.setDisabledSlices([SETTINGS_SLICE_ID]);
        });
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

        await act(async () => openPanelOrLegacy("UserSettingsPanel"));
        expect(legacyOpenSpy).toHaveBeenCalledWith("UserSettingsPanel", undefined);

        uninstall();
    });

    it("renders 5 grouped tabs when logged in, omits stageScale, and wires audio mute toggles", async () => {
        seedCommonText();
        seedLoggedInUser({ isAdmin: true });
        vi.spyOn(Users_Proxy, "reqUserGetPublicInfo").mockResolvedValue({ ok: false, reason: "network" });
        vi.spyOn(Campaigns_Managements_Provider, "getDesigningCampaignIdArray").mockResolvedValue(null);
        vi.spyOn(RogueLike_Managements_Provider, "getDesigningCampaignIdArray").mockResolvedValue(null);
        vi.spyOn(NormalMap_Model_NormalMapModel, "checkIsRedForMapManagement").mockResolvedValue(false);
        const setMainMuteSpy = vi.spyOn(AppSessions_LocalSettingsController, "setIsMainMute");

        const uninstall = installSettingsSlice();
        render(<SettingsSliceOverlayHost />);

        await act(async () => openPanelOrLegacy("UserSettingsPanel"));
        const dialog = screen.getByRole("dialog");
        expect(dialog.getAttribute("data-panel-id")).toBe("UserSettingsPanel");

        const tabs = within(dialog).getAllByRole("tab");
        expect(tabs).toHaveLength(5);
        expect(tabs.map(tab => tab.textContent?.trim())).toEqual([
            "Misc",
            "Graphics",
            "Sound",
            "Profile",
            "Tools",
        ]);
        expect(within(dialog).queryByText("Resolution Settings")).not.toBeInTheDocument();

        // Switch to Graphics tab and verify Opacity entry button exists without inline sliders or stageScale
        fireEvent.click(within(dialog).getByRole("tab", { name: "Graphics" }));
        expect(within(dialog).getByRole("button", { name: "Opacity Settings" })).toBeInTheDocument();
        expect(within(dialog).queryByText("Units")).not.toBeInTheDocument();
        expect(within(dialog).queryByText("Resolution Settings")).not.toBeInTheDocument();

        // Switch to Sound tab and toggle master mute
        fireEvent.click(within(dialog).getByRole("tab", { name: "Sound" }));
        const muteBtn = within(dialog).getByRole("button", { name: "Master Volume" });
        fireEvent.click(muteBtn);
        expect(setMainMuteSpy).toHaveBeenCalledWith(true);

        // Switch to Tools tab and verify heading and admin game management section appear
        fireEvent.click(within(dialog).getByRole("tab", { name: "Tools" }));
        expect(within(dialog).getByRole("heading", { name: "Tools" })).toBeInTheDocument();
        await waitFor(() => {
            expect(within(dialog).getByText("Game Management")).toBeInTheDocument();
        });
        expect(within(dialog).getByRole("button", { name: "Set Privilege" })).toBeInTheDocument();

        uninstall();
    });

    it("handles Profile standalone nickname modal, standalone Discord modal, and logout confirm", async () => {
        seedCommonText();
        seedLoggedInUser({ isAdmin: false });
        const getPublicInfoSpy = vi.spyOn(Users_Proxy, "reqUserGetPublicInfo").mockResolvedValue({ ok: false, reason: "network" });
        vi.spyOn(Campaigns_Managements_Provider, "getDesigningCampaignIdArray").mockResolvedValue(null);
        vi.spyOn(RogueLike_Managements_Provider, "getDesigningCampaignIdArray").mockResolvedValue(null);
        vi.spyOn(NormalMap_Model_NormalMapModel, "checkIsRedForMapManagement").mockResolvedValue(false);
        const setNicknameSpy = vi.spyOn(Users_Proxy, "reqSetNickname").mockResolvedValue({ ok: true, data: {} as never });
        const toastLangSpy = vi.spyOn(UiBridges_AppUiBridge, "showToastLang").mockImplementation(() => {});
        const setDiscordSpy = vi.spyOn(Users_Proxy, "reqSetDiscordInfo").mockResolvedValue({ ok: true, data: {} as never });
        const showConfirmSpy = vi.spyOn(UiBridges_AppUiBridge, "showConfirm").mockImplementation(() => {});

        const uninstall = installSettingsSlice();
        render(<SettingsSliceOverlayHost />);

        await act(async () => openPanelOrLegacy("UserSettingsPanel"));
        const dialog = screen.getByRole("dialog");

        fireEvent.click(within(dialog).getByRole("tab", { name: "Profile" }));
        const avatarEntry = dialog.querySelector('[data-profile-avatar-entry="true"]') as HTMLElement;
        const medalEntry = dialog.querySelector('[data-profile-medal-entry="true"]') as HTMLElement;
        expect(avatarEntry).not.toBeNull();
        expect(medalEntry).not.toBeNull();
        expect(medalEntry.querySelector(".size-10")).not.toBeNull();
        expect(within(dialog).queryByLabelText("Nickname")).not.toBeInTheDocument();

        const nicknameEntry = dialog.querySelector('[data-profile-nickname-entry="true"]') as HTMLElement;
        expect(nicknameEntry).not.toBeNull();
        expect(within(nicknameEntry).getByText("Commander")).toBeInTheDocument();
        fireEvent.click(within(nicknameEntry).getByRole("button", { name: "Change Nickname" }));

        const nicknameDialog = screen.getAllByRole("dialog").find(
            el => el.getAttribute("data-panel-id") === "UserSetNicknamePanel",
        ) as HTMLElement;
        expect(nicknameDialog).toBeDefined();
        expect(screen.getAllByRole("dialog").map(el => el.getAttribute("data-panel-id")))
            .toEqual(["UserSettingsPanel", "UserSetNicknamePanel"]);

        const confirmNicknameBtn = within(nicknameDialog).getByRole("button", { name: "Confirm" });
        expect(confirmNicknameBtn).toBeDisabled();

        const nicknameInput = within(nicknameDialog).getByLabelText("Nickname");
        fireEvent.change(nicknameInput, { target: { value: "a" } });
        fireEvent.click(confirmNicknameBtn);
        expect(within(nicknameDialog).getByText("Invalid nickname")).toBeInTheDocument();
        expect(setNicknameSpy).not.toHaveBeenCalled();

        getPublicInfoSpy.mockClear();
        fireEvent.change(nicknameInput, { target: { value: "NewCommander" } });
        fireEvent.click(confirmNicknameBtn);
        await waitFor(() => {
            expect(setNicknameSpy).toHaveBeenCalledWith("NewCommander");
        });
        await waitFor(() => {
            expect(toastLangSpy).toHaveBeenCalledWith(Lang_TextType.TextType.OperationSucceeded);
        });
        expect(getPublicInfoSpy).toHaveBeenCalledWith(1001);
        await waitFor(() => {
            expect(screen.getAllByRole("dialog").map(el => el.getAttribute("data-panel-id")))
                .toEqual(["UserSettingsPanel"]);
        });
        expect(within(screen.getByRole("dialog")).getByRole("tab", { name: "Profile" }))
            .toHaveAttribute("aria-selected", "true");

        // Profile shows compact entry cards without inline email/discord forms
        const emailEntry = dialog.querySelector('[data-profile-email-entry="true"]') as HTMLElement;
        const discordEntry = dialog.querySelector('[data-profile-discord-entry="true"]') as HTMLElement;
        expect(emailEntry).not.toBeNull();
        expect(discordEntry).not.toBeNull();
        expect(within(emailEntry).getByText("verified@example.com")).toBeInTheDocument();
        expect(emailEntry.querySelector('[data-email-status="verified"]')).not.toBeNull();
        expect(within(emailEntry).queryByText("Verified")).not.toBeInTheDocument();
        expect(within(discordEntry).getByText("123456789012345678")).toBeInTheDocument();
        expect(within(dialog).queryByLabelText("Address")).not.toBeInTheDocument();
        expect(within(dialog).queryByLabelText("New ID")).not.toBeInTheDocument();
        expect(within(dialog).queryByRole("switch", { name: "Ban/Pick Notifications" })).not.toBeInTheDocument();

        // Open standalone Discord modal from entry card
        fireEvent.click(within(discordEntry).getByRole("button", { name: "Settings" }));
        const discordDialog = screen.getAllByRole("dialog").find(
            el => el.getAttribute("data-panel-id") === "UserSetDiscordInfoPanel",
        ) as HTMLElement;
        expect(discordDialog).toBeDefined();

        // Discord switch polarity: ignoreRankPhaseNotification=true -> switch starts OFF
        const rankPhaseSwitch = within(discordDialog).getByRole("switch", { name: "Ban/Pick Notifications" });
        expect(rankPhaseSwitch).toHaveAttribute("aria-checked", "false");

        // Invalid Discord ID (>25 chars) shows inline error
        const discordIdInput = within(discordDialog).getByLabelText("New ID");
        fireEvent.change(discordIdInput, { target: { value: "12345678901234567890123456" } });
        fireEvent.click(within(discordDialog).getByRole("button", { name: "Confirm" }));
        expect(within(discordDialog).getByText("Invalid Discord ID")).toBeInTheDocument();
        expect(setDiscordSpy).not.toHaveBeenCalled();

        // Valid Discord ID saves inverted flags and closes only Discord modal
        fireEvent.change(discordIdInput, { target: { value: "123456789012345678" } });
        fireEvent.click(within(discordDialog).getByRole("button", { name: "Confirm" }));
        await waitFor(() => {
            expect(setDiscordSpy).toHaveBeenCalledWith({
                discordId: "123456789012345678",
                ignoreTurnNotification: null,
                ignoreRankPhaseNotification: true,
                ignoreRoomNotification: null,
            });
        });
        await waitFor(() => {
            expect(screen.getAllByRole("dialog").map(el => el.getAttribute("data-panel-id")))
                .toEqual(["UserSettingsPanel"]);
        });

        // Logout asks for red confirmation
        fireEvent.click(within(dialog).getByRole("tab", { name: "Tools" }));
        fireEvent.click(within(dialog).getByRole("button", { name: "Logout" }));
        expect(showConfirmSpy).toHaveBeenCalledWith(expect.objectContaining({ showRedConfirm: true }));

        uninstall();
    });

    it("opens standalone OpacitySettingsModal from Graphics tab with preview/default/confirm/cancel/close lifecycle", async () => {
        seedCommonText();
        seedLoggedInUser();
        vi.spyOn(Users_Proxy, "reqUserGetPublicInfo").mockResolvedValue({ ok: false, reason: "network" });
        const defaultSpy = vi.spyOn(AppSessions_UserSettingsController, "resetOpacityPreviewToDefault");
        const revertSpy = vi.spyOn(AppSessions_UserSettingsController, "revertOpacityPreview");
        const commitSpy = vi.spyOn(AppSessions_UserSettingsController, "commitOpacityPreview").mockResolvedValue(true);

        const uninstall = installSettingsSlice();
        render(<SettingsSliceOverlayHost />);

        await act(async () => openPanelOrLegacy("UserSettingsPanel"));
        const settingsDialog = screen.getByRole("dialog");
        fireEvent.click(within(settingsDialog).getByRole("tab", { name: "Graphics" }));
        expect(within(settingsDialog).queryByText("Units")).not.toBeInTheDocument();

        // Open standalone OpacitySettingsModal; SettingsOverlay temporarily hides
        fireEvent.click(within(settingsDialog).getByRole("button", { name: "Opacity Settings" }));
        let opacityDialog = screen.getByRole("dialog");
        expect(opacityDialog.getAttribute("data-panel-id")).toBe("UserSetOpacityPanel");
        expect(screen.getAllByRole("dialog")).toHaveLength(1);
        expect(within(opacityDialog).getByText("90%")).toBeInTheDocument();
        expect(within(opacityDialog).getByText("80%")).toBeInTheDocument();
        expect(within(opacityDialog).getAllByText("100%")).toHaveLength(2);

        // Default + Confirm commits without reverting and restores SettingsOverlay on graphics tab
        fireEvent.click(within(opacityDialog).getByRole("button", { name: "Default" }));
        expect(defaultSpy).toHaveBeenCalledTimes(1);
        expect(AppSessions_UserSettingsController.getSnapshot().isOpacityPreviewActive).toBe(true);
        fireEvent.click(within(opacityDialog).getByRole("button", { name: "Confirm" }));
        await waitFor(() => {
            expect(commitSpy).toHaveBeenCalledTimes(1);
        });
        await waitFor(() => {
            expect(screen.getByRole("dialog").getAttribute("data-panel-id")).toBe("UserSettingsPanel");
        });
        expect(revertSpy).not.toHaveBeenCalled();
        expect(within(screen.getByRole("dialog")).getByRole("tab", { name: "Graphics" }))
            .toHaveAttribute("aria-selected", "true");

        // Re-open, Default + Cancel reverts and restores SettingsOverlay
        AppSessions_UserSettingsController.revertOpacityPreview();
        revertSpy.mockClear();
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Opacity Settings" }));
        opacityDialog = screen.getByRole("dialog");
        expect(opacityDialog.getAttribute("data-panel-id")).toBe("UserSetOpacityPanel");
        fireEvent.click(within(opacityDialog).getByRole("button", { name: "Default" }));
        fireEvent.click(within(opacityDialog).getByRole("button", { name: "Cancel" }));
        expect(revertSpy).toHaveBeenCalled();
        expect(screen.getByRole("dialog").getAttribute("data-panel-id")).toBe("UserSettingsPanel");

        // Re-open, Default + Header Close reverts and restores SettingsOverlay
        revertSpy.mockClear();
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Opacity Settings" }));
        opacityDialog = screen.getByRole("dialog");
        fireEvent.click(within(opacityDialog).getByRole("button", { name: "Default" }));
        fireEvent.click(within(opacityDialog).getByRole("button", { name: "Close" }));
        expect(revertSpy).toHaveBeenCalled();
        expect(screen.getByRole("dialog").getAttribute("data-panel-id")).toBe("UserSettingsPanel");

        uninstall();
    });

    it("opens UserSetOpacityPanel directly standalone and hides Opacity entry when logged out", async () => {
        seedCommonText();
        const uninstall = installSettingsSlice();
        render(<SettingsSliceOverlayHost />);

        // Logged out: Graphics tab omits Opacity entry button
        await act(async () => openPanelOrLegacy("UserGraphicSettingsPanel"));
        const settingsDialog = screen.getByRole("dialog");
        expect(settingsDialog.getAttribute("data-panel-id")).toBe("UserSettingsPanel");
        expect(within(settingsDialog).queryByRole("button", { name: "Opacity Settings" })).not.toBeInTheDocument();
        fireEvent.click(within(settingsDialog).getAllByRole("button", { name: "Close" })[0]);
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

        // Direct override launch opens standalone UserSetOpacityPanel without SettingsOverlay
        seedLoggedInUser();
        await act(async () => openPanelOrLegacy("UserSetOpacityPanel"));
        const opacityDialog = screen.getByRole("dialog");
        expect(opacityDialog.getAttribute("data-panel-id")).toBe("UserSetOpacityPanel");
        expect(screen.getAllByRole("dialog")).toHaveLength(1);
        fireEvent.click(within(opacityDialog).getByRole("button", { name: "Cancel" }));
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

        uninstall();
    });

    it("handles ChooseSingleBgmModal filter, preview, confirm, and cancel rollback", async () => {
        seedCommonText();
        vi.spyOn(Sounds_Utils, "getAllBgmCodeArray").mockReturnValue([10000, 10100]);
        const playBgmSpy = vi.spyOn(Sounds_SoundPlayer, "playBgm").mockImplementation(() => {});
        const confirmSpy = vi.fn();
        const cancelSpy = vi.fn();
        const fakeConfig = {
            getTextArray: (textId: number) => (
                textId === 1
                    ? ["Lobby Theme (AW)"]
                    : ["Editor Beat (Custom)"]
            ),
        } as unknown as Parameters<typeof openChooseSingleBgmModal>[0]["gameConfig"];
        vi.spyOn(Sounds_Utils, "getBgmSfxCfg").mockImplementation((code: number) => ({
            nameTextId: code === 10000 ? 1 : 2,
        }) as unknown as ReturnType<typeof Sounds_Utils.getBgmSfxCfg>);

        render(<SettingsSliceOverlayHost />);

        act(() => {
            openChooseSingleBgmModal({
                gameConfig: fakeConfig,
                currentBgmCode: 10000,
                callbackOnConfirm: confirmSpy,
                callbackOnCancel: cancelSpy,
            });
        });

        const dialog = screen.getByRole("dialog");
        expect(dialog.getAttribute("data-panel-id")).toBe("SoundsChooseSingleBgmPanel");
        const filterInput = within(dialog).getByPlaceholderText("Filter");
        fireEvent.change(filterInput, { target: { value: "Editor" } });
        const options = within(dialog).getAllByRole("option");
        expect(options).toHaveLength(1);

        fireEvent.click(options[0]);
        expect(playBgmSpy).toHaveBeenCalledWith(10100);
        fireEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));
        expect(confirmSpy).toHaveBeenCalledWith(10100);

        act(() => {
            openChooseSingleBgmModal({
                gameConfig: fakeConfig,
                currentBgmCode: 10000,
                callbackOnConfirm: confirmSpy,
                callbackOnCancel: cancelSpy,
            });
        });
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
        expect(cancelSpy).toHaveBeenCalledTimes(1);
    });

    it("opens Avatar, Medal, and ChangePassword sub-modals and validates email inputs", async () => {
        seedCommonText();
        seedLoggedInUser();
        vi.spyOn(Users_Proxy, "reqUserGetPublicInfo").mockResolvedValue({ ok: false, reason: "network" });
        const changePwdSpy = vi.spyOn(AppSessions_AuthController, "changePassword").mockResolvedValue({
            ok: false,
            reason: "validation",
            field: "confirmPassword",
            validationText: "Mismatch",
        });
        const showToastSpy = vi.spyOn(UiBridges_AppUiBridge, "showToast").mockImplementation(() => {});

        const uninstall = installSettingsSlice();
        render(<SettingsSliceOverlayHost />);

        // Avatar modal
        act(() => openAvatarPickerModal());
        const avatarDialog = screen.getByRole("dialog");
        expect(avatarDialog.getAttribute("data-panel-id")).toBe("UserSetAvatarPanel");
        const avatarBtn = avatarDialog.querySelector("[data-avatar-id]") as HTMLElement | null;
        expect(avatarBtn).not.toBeNull();
        expect(avatarBtn?.className).toContain("p-1.5");
        fireEvent.click(within(avatarDialog).getByRole("button", { name: "Cancel" }));

        // Medal modal
        act(() => openMedalPickerModal());
        const medalDialog = screen.getByRole("dialog");
        expect(medalDialog.getAttribute("data-panel-id")).toBe("UserMedalPanel");
        const medalBtn = medalDialog.querySelector("[data-medal-id]") as HTMLElement | null;
        expect(medalBtn).not.toBeNull();
        expect(medalBtn?.className).not.toContain("aspect-square");
        expect(medalBtn?.className).toContain("p-1.5");
        expect(medalBtn?.querySelector(".size-12")).not.toBeNull();
        fireEvent.click(within(medalDialog).getByRole("button", { name: "Cancel" }));

        // Change Nickname modal
        act(() => openChangeNicknameModal());
        expect(screen.getByRole("dialog").getAttribute("data-panel-id")).toBe("UserSetNicknamePanel");
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

        // Change Password modal
        act(() => openChangePasswordModal());
        const pwdDialog = screen.getByRole("dialog");
        expect(pwdDialog.getAttribute("data-panel-id")).toBe("UserSetPasswordPanel");
        fireEvent.change(within(pwdDialog).getByLabelText("Old Password"), { target: { value: "old123" } });
        fireEvent.change(within(pwdDialog).getByLabelText("New Password"), { target: { value: "new123" } });
        fireEvent.change(within(pwdDialog).getByLabelText("Confirm Password"), { target: { value: "diff" } });
        fireEvent.click(within(pwdDialog).getByRole("button", { name: "Confirm" }));
        await waitFor(() => {
            expect(changePwdSpy).toHaveBeenCalledWith("old123", "new123", "diff");
        });
        expect(await within(pwdDialog).findByText("Mismatch")).toBeInTheDocument();
        fireEvent.click(within(pwdDialog).getByRole("button", { name: "Cancel" }));

        // Email validation in standalone EmailSettingsModal opened from Profile entry card
        await act(async () => openPanelOrLegacy("UserSettingsPanel"));
        const settingsDialog = screen.getByRole("dialog");
        fireEvent.click(within(settingsDialog).getByRole("tab", { name: "Profile" }));
        const emailEntry = settingsDialog.querySelector('[data-profile-email-entry="true"]') as HTMLElement;
        fireEvent.click(within(emailEntry).getByRole("button", { name: "Settings" }));

        const emailDialog = screen.getAllByRole("dialog").find(
            el => el.getAttribute("data-panel-id") === "UserSetEmailPanel",
        ) as HTMLElement;
        expect(emailDialog).toBeDefined();

        fireEvent.change(within(emailDialog).getByLabelText("Address"), { target: { value: "bad-email" } });
        fireEvent.click(within(emailDialog).getByRole("button", { name: "Send" }));
        expect(showToastSpy).toHaveBeenCalled();

        fireEvent.change(within(emailDialog).getByLabelText("Verification Code"), { target: { value: "12" } });
        fireEvent.click(within(emailDialog).getByRole("button", { name: "Verify" }));
        expect(showToastSpy).toHaveBeenCalledTimes(2);

        // Close button dismisses only EmailSettingsModal while UserSettingsPanel stays open
        fireEvent.click(within(emailDialog).getAllByRole("button", { name: "Close" })[0]);
        expect(screen.getAllByRole("dialog").map(el => el.getAttribute("data-panel-id")))
            .toEqual(["UserSettingsPanel"]);

        uninstall();
    });

    it("opens UserSetEmailPanel and UserSetDiscordInfoPanel directly standalone", async () => {
        seedCommonText();
        seedLoggedInUser();
        const uninstall = installSettingsSlice();
        render(<SettingsSliceOverlayHost />);

        await act(async () => openPanelOrLegacy("UserSetEmailPanel"));
        let dialogs = screen.getAllByRole("dialog");
        expect(dialogs).toHaveLength(1);
        expect(dialogs[0].getAttribute("data-panel-id")).toBe("UserSetEmailPanel");
        fireEvent.click(within(dialogs[0]).getAllByRole("button", { name: "Close" })[0]);
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

        await act(async () => openPanelOrLegacy("UserSetDiscordInfoPanel"));
        dialogs = screen.getAllByRole("dialog");
        expect(dialogs).toHaveLength(1);
        expect(dialogs[0].getAttribute("data-panel-id")).toBe("UserSetDiscordInfoPanel");
        fireEvent.click(within(dialogs[0]).getByRole("button", { name: "Cancel" }));
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

        uninstall();
    });

    it("shows Scene and CO BGM entry cards in Sound tab without inline editors when logged in, and hides them when logged out", async () => {
        seedCommonText();
        createFakeBgmGameConfig();
        const uninstall = installSettingsSlice();
        render(<SettingsSliceOverlayHost />);

        // Logged out: Sound tab omits entry cards and inline editors
        await act(async () => openPanelOrLegacy("UserSettingsPanel"));
        let settingsDialog = screen.getByRole("dialog");
        fireEvent.click(within(settingsDialog).getByRole("tab", { name: "Sound" }));
        expect(settingsDialog.querySelector('[data-sound-scene-entry="true"]')).toBeNull();
        expect(settingsDialog.querySelector('[data-sound-co-entry="true"]')).toBeNull();
        expect(settingsDialog.querySelector('[data-scene-bgm="lobby"]')).toBeNull();
        expect(settingsDialog.querySelector('[data-co-bgm-slot="0"]')).toBeNull();
        fireEvent.click(within(settingsDialog).getAllByRole("button", { name: "Close" })[0]);

        // Logged in: Sound tab renders entry cards, no inline editors
        seedLoggedInUser();
        vi.spyOn(Users_Proxy, "reqUserGetPublicInfo").mockResolvedValue({ ok: false, reason: "network" });
        await act(async () => openPanelOrLegacy("UserSettingsPanel"));
        settingsDialog = screen.getByRole("dialog");
        fireEvent.click(within(settingsDialog).getByRole("tab", { name: "Sound" }));

        await waitFor(() => {
            expect(settingsDialog.querySelector('[data-sound-scene-entry="true"]')).not.toBeNull();
        });
        expect(settingsDialog.querySelector('[data-sound-co-entry="true"]')).not.toBeNull();
        expect(settingsDialog.querySelector('[data-scene-bgm="lobby"]')).toBeNull();
        expect(settingsDialog.querySelector('[data-co-bgm-slot="0"]')).toBeNull();
        expect(within(settingsDialog).queryByRole("button", { name: "Reset" })).not.toBeInTheDocument();

        uninstall();
    });

    it("opens standalone SceneBgmSettingsModal from Sound tab entry, updates lobby BGM, and restores Sound tab", async () => {
        seedCommonText();
        seedLoggedInUser();
        createFakeBgmGameConfig();
        vi.spyOn(Users_Proxy, "reqUserGetPublicInfo").mockResolvedValue({ ok: false, reason: "network" });
        vi.spyOn(Sounds_SoundPlayer, "playBgm").mockImplementation(() => {});
        const setSceneBgmSpy = vi.spyOn(Users_Proxy, "reqUserSetSceneBgmSettings").mockResolvedValue({ ok: true, data: {} as never });
        const toastLangSpy = vi.spyOn(UiBridges_AppUiBridge, "showToastLang").mockImplementation(() => {});

        const uninstall = installSettingsSlice();
        render(<SettingsSliceOverlayHost />);

        await act(async () => openPanelOrLegacy("UserSettingsPanel"));
        const settingsDialog = screen.getByRole("dialog");
        fireEvent.click(within(settingsDialog).getByRole("tab", { name: "Sound" }));

        await waitFor(() => {
            expect(settingsDialog.querySelector('[data-open-scene-bgm-settings="true"]')).not.toBeNull();
        });
        fireEvent.click(settingsDialog.querySelector('[data-open-scene-bgm-settings="true"]') as HTMLElement);

        const sceneDialog = screen.getAllByRole("dialog").find(
            el => el.getAttribute("data-panel-id") === "UserSceneBgmSettingsPanel",
        ) as HTMLElement;
        expect(sceneDialog).toBeDefined();
        expect(screen.getAllByRole("dialog").map(el => el.getAttribute("data-panel-id")))
            .toEqual(["UserSettingsPanel", "UserSceneBgmSettingsPanel"]);

        await waitFor(() => {
            expect(sceneDialog.querySelector('[data-scene-bgm="lobby"]')).not.toBeDisabled();
        });
        fireEvent.click(sceneDialog.querySelector('[data-scene-bgm="lobby"]') as HTMLElement);

        const bgmPicker = screen.getAllByRole("dialog").find(
            el => el.getAttribute("data-panel-id") === "SoundsChooseSingleBgmPanel",
        ) as HTMLElement;
        expect(bgmPicker).toBeDefined();

        fireEvent.click(bgmPicker.querySelector('[data-bgm-code="10100"]') as HTMLElement);
        fireEvent.click(within(bgmPicker).getByRole("button", { name: "Confirm" }));

        await waitFor(() => {
            expect(setSceneBgmSpy).toHaveBeenCalledWith({ lobbyBgmCode: 10100 });
        });
        await waitFor(() => {
            expect(toastLangSpy).toHaveBeenCalledWith(Lang_TextType.TextType.OperationSucceeded);
        });

        fireEvent.click(within(sceneDialog).getAllByRole("button", { name: "Close" })[0]);
        expect(screen.getAllByRole("dialog").map(el => el.getAttribute("data-panel-id")))
            .toEqual(["UserSettingsPanel"]);
        expect(within(screen.getByRole("dialog")).getByRole("tab", { name: "Sound" }))
            .toHaveAttribute("aria-selected", "true");

        uninstall();
    });

    it("opens standalone CoBgmSettingsModal from Sound tab entry, switches CO, updates slot, resets with confirm, and preserves Sound tab", async () => {
        seedCommonText();
        seedLoggedInUser();
        createFakeBgmGameConfig();
        vi.spyOn(Users_Proxy, "reqUserGetPublicInfo").mockResolvedValue({ ok: false, reason: "network" });
        vi.spyOn(Sounds_SoundPlayer, "playBgm").mockImplementation(() => {});
        const setCoBgmSpy = vi.spyOn(Users_Proxy, "reqUserSetCoBgmSettings").mockResolvedValue({ ok: true, data: {} as never });
        const toastLangSpy = vi.spyOn(UiBridges_AppUiBridge, "showToastLang").mockImplementation(() => {});
        let capturedResetConfirm: (() => void) | undefined;
        const showConfirmSpy = vi.spyOn(UiBridges_AppUiBridge, "showConfirm").mockImplementation(opts => {
            capturedResetConfirm = opts.callback;
        });

        const uninstall = installSettingsSlice();
        render(<SettingsSliceOverlayHost />);

        await act(async () => openPanelOrLegacy("UserSettingsPanel"));
        const settingsDialog = screen.getByRole("dialog");
        fireEvent.click(within(settingsDialog).getByRole("tab", { name: "Sound" }));

        await waitFor(() => {
            expect(settingsDialog.querySelector('[data-open-co-bgm-settings="true"]')).not.toBeNull();
        });
        fireEvent.click(settingsDialog.querySelector('[data-open-co-bgm-settings="true"]') as HTMLElement);

        const coDialog = screen.getAllByRole("dialog").find(
            el => el.getAttribute("data-panel-id") === "UserSetCoBgmSettingsPanel",
        ) as HTMLElement;
        expect(coDialog).toBeDefined();
        expect(screen.getAllByRole("dialog").map(el => el.getAttribute("data-panel-id")))
            .toEqual(["UserSettingsPanel", "UserSetCoBgmSettingsPanel"]);

        await waitFor(() => {
            expect(within(coDialog).getByText("Andy")).toBeInTheDocument();
        });

        // Switch CO via CoCategoryPickerModal
        fireEvent.click(coDialog.querySelector('[data-co-bgm-choose-co="true"]') as HTMLElement);
        const coPicker = screen.getAllByRole("dialog").find(
            el => el.getAttribute("data-panel-id") === "CoCategoryPickerModal",
        ) as HTMLElement;
        expect(coPicker).toBeDefined();
        fireEvent.click(coPicker.querySelector('[data-co-category-id="2"]') as HTMLElement);
        await waitFor(() => {
            expect(within(coDialog).getByText("Max")).toBeInTheDocument();
        });

        // Update slot 1 (COP) for CO 2 (default slots [10100, 10200, 10000])
        fireEvent.click(coDialog.querySelector('[data-co-bgm-slot="1"]') as HTMLElement);
        const bgmPicker = screen.getAllByRole("dialog").find(
            el => el.getAttribute("data-panel-id") === "SoundsChooseSingleBgmPanel",
        ) as HTMLElement;
        expect(bgmPicker).toBeDefined();
        fireEvent.click(bgmPicker.querySelector('[data-bgm-code="10000"]') as HTMLElement);
        fireEvent.click(within(bgmPicker).getByRole("button", { name: "Confirm" }));

        await waitFor(() => {
            expect(setCoBgmSpy).toHaveBeenCalledWith(2, [10100, 10000, 10000]);
        });
        await waitFor(() => {
            expect(toastLangSpy).toHaveBeenCalledWith(Lang_TextType.TextType.OperationSucceeded);
        });

        // Reset CO 2 BGM settings via confirm dialog
        fireEvent.click(within(coDialog).getByRole("button", { name: "Reset" }));
        expect(showConfirmSpy).toHaveBeenCalledTimes(1);
        expect(capturedResetConfirm).toBeDefined();
        act(() => {
            capturedResetConfirm?.();
        });
        await waitFor(() => {
            expect(setCoBgmSpy).toHaveBeenCalledWith(2, null);
        });

        // Close CO BGM modal and verify UserSettingsPanel remains open on Sound tab
        fireEvent.click(within(coDialog).getAllByRole("button", { name: "Close" })[0]);
        expect(screen.getAllByRole("dialog").map(el => el.getAttribute("data-panel-id")))
            .toEqual(["UserSettingsPanel"]);
        expect(within(screen.getByRole("dialog")).getByRole("tab", { name: "Sound" }))
            .toHaveAttribute("aria-selected", "true");

        uninstall();
    });

    it("opens UserSceneBgmSettingsPanel and UserSetCoBgmSettingsPanel directly standalone", async () => {
        seedCommonText();
        seedLoggedInUser();
        const fakeConfig = createFakeBgmGameConfig();
        const uninstall = installSettingsSlice();
        render(<SettingsSliceOverlayHost />);

        await act(async () => openPanelOrLegacyUnsafe("UserSceneBgmSettingsPanel", { gameConfig: fakeConfig }));
        let dialogs = screen.getAllByRole("dialog");
        expect(dialogs).toHaveLength(1);
        expect(dialogs[0].getAttribute("data-panel-id")).toBe("UserSceneBgmSettingsPanel");
        fireEvent.click(within(dialogs[0]).getAllByRole("button", { name: "Close" })[0]);
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

        await act(async () => openPanelOrLegacyUnsafe("UserSetCoBgmSettingsPanel", { gameConfig: fakeConfig }));
        dialogs = screen.getAllByRole("dialog");
        expect(dialogs).toHaveLength(1);
        expect(dialogs[0].getAttribute("data-panel-id")).toBe("UserSetCoBgmSettingsPanel");
        await waitFor(() => {
            expect(within(dialogs[0]).getByText("Andy")).toBeInTheDocument();
        });
        fireEvent.click(within(dialogs[0]).getAllByRole("button", { name: "Close" })[0]);
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

        uninstall();
    });

    it("moves AvatarPickerModal preview to footer and tightens grid density in mobileLandscapeShort", async () => {
        const origW = window.innerWidth;
        const origH = window.innerHeight;
        let uninstall: (() => void) | undefined;

        try {
            Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });

            seedCommonText();
            seedLoggedInUser();
            const setAvatarSpy = vi.spyOn(Users_Proxy, "reqSetAvatarId").mockResolvedValue({ ok: true, data: {} as never });
            const toastLangSpy = vi.spyOn(UiBridges_AppUiBridge, "showToastLang").mockImplementation(() => {});

            uninstall = installSettingsSlice();
            render(<SettingsSliceOverlayHost />);

            act(() => openAvatarPickerModal());
            const dialog = screen.getByRole("dialog");
            expect(dialog.getAttribute("data-panel-id")).toBe("UserSetAvatarPanel");

            // Desktop keeps preview in body and default grid columns
            expect(dialog.querySelector('[data-avatar-preview="body"]')).not.toBeNull();
            expect(dialog.querySelector('[data-avatar-preview="footer"]')).toBeNull();
            const desktopGrid = dialog.querySelector('[data-avatar-grid="true"]') as HTMLElement | null;
            expect(desktopGrid).not.toBeNull();
            expect(desktopGrid?.className).toContain("grid-cols-4");
            expect(desktopGrid?.className).toContain("sm:grid-cols-6");

            // Resize to mobileLandscapeShort (844x390)
            act(() => {
                Object.defineProperty(window, "innerWidth", { value: 844, configurable: true });
                Object.defineProperty(window, "innerHeight", { value: 390, configurable: true });
                window.dispatchEvent(new Event("resize"));
            });

            const landscapeDialog = screen.getByRole("dialog");
            expect(landscapeDialog.querySelector('[data-avatar-preview="body"]')).toBeNull();
            const footerPreview = landscapeDialog.querySelector('[data-tw-overlay-footer="true"] [data-avatar-preview="footer"]') as HTMLElement | null;
            expect(footerPreview).not.toBeNull();
            expect(footerPreview?.className).toContain("mr-auto");
            expect(footerPreview).toHaveTextContent("#2");

            const landscapeGrid = landscapeDialog.querySelector('[data-avatar-grid="true"]') as HTMLElement | null;
            expect(landscapeGrid?.className).toContain("grid-cols-[repeat(auto-fill,minmax(4.25rem,1fr))]");
            expect(landscapeGrid?.className).toContain("gap-1.5");

            const targetBtn = landscapeDialog.querySelector('[data-avatar-id="3"]') as HTMLElement | null;
            expect(targetBtn).not.toBeNull();
            expect(targetBtn?.className).toContain("p-1.5");

            fireEvent.click(targetBtn as HTMLElement);
            expect(footerPreview).toHaveTextContent("#3");
            const footerSprite = footerPreview?.querySelector("[data-sprite-key]");
            expect(footerSprite?.getAttribute("data-sprite-key")).toBe(Helpers_ImageSource.getUserAvatar(3));

            fireEvent.click(within(landscapeDialog).getByRole("button", { name: "Confirm" }));
            await waitFor(() => {
                expect(setAvatarSpy).toHaveBeenCalledWith(3);
            });
            await waitFor(() => {
                expect(toastLangSpy).toHaveBeenCalledWith(Lang_TextType.TextType.OperationSucceeded);
            });
            await waitFor(() => {
                expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
            });
        } finally {
            uninstall?.();
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
        }
    });

    it("renders 94x34 left-aligned CoEyeFrame in CoBgmSettingsModal and CoCategoryPickerModal when eye key is present", async () => {
        seedCommonText();
        seedLoggedInUser();
        const fakeConfig = createFakeBgmGameConfig();
        vi.spyOn(Helpers_ImageSource, "getCoEye").mockReturnValue("coEyeNormal0001");

        const uninstall = installSettingsSlice();
        try {
            render(<SettingsSliceOverlayHost />);

            await act(async () => openPanelOrLegacyUnsafe("UserSetCoBgmSettingsPanel", { gameConfig: fakeConfig }));
            const coDialog = screen.getByRole("dialog");
            await waitFor(() => {
                expect(coDialog.querySelector('[data-co-eye-frame="true"]')).not.toBeNull();
            });
            const modalEye = coDialog.querySelector('[data-co-eye-frame="true"]') as HTMLElement;
            expect(modalEye).toHaveAttribute("data-co-eye-height", "30");
            expect(modalEye).toHaveClass("box-border", "justify-start", "p-px", "border");
            expect(modalEye.style.width).toBe("94px");
            expect(modalEye.style.height).toBe("34px");

            fireEvent.click(coDialog.querySelector('[data-co-bgm-choose-co="true"]') as HTMLElement);
            const coPicker = screen.getAllByRole("dialog").find(
                el => el.getAttribute("data-panel-id") === "CoCategoryPickerModal",
            ) as HTMLElement;
            expect(coPicker).toBeDefined();
            const pickerCard = coPicker.querySelector('[data-co-category-id="1"]') as HTMLElement;
            expect(pickerCard).toHaveClass("flex-col");
            const pickerEye = pickerCard.querySelector('[data-co-eye-frame="true"]') as HTMLElement;
            expect(pickerEye).not.toBeNull();
            expect(pickerEye).toHaveAttribute("data-co-eye-height", "30");
            expect(pickerEye.style.width).toBe("94px");
            expect(pickerEye.style.height).toBe("34px");
        } finally {
            uninstall();
        }
    });
});
