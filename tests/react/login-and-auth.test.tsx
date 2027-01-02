import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
    AppSessions_AuthController,
    AppSessions_AuthUserStore,
    AppSessions_NavigationBackController,
    AppSessions_NavigationStore,
    AppSessions_NetworkStore,
    Helpers_InputGate,
    Lang_CommonText,
    Lang_Constants,
    Lang_TextType,
    LocalData_Storage,
    Notifications_Dispatcher,
    UiBridges_AppUiBridge,
    UiBridges_LegacyRuntime,
    UiBridges_PanelOverrideRegistry,
    Users_Constants,
    Users_Proxy,
} from "../../src/internal.ts";
import {
    LoginPage,
    LoginSliceModalHost,
    installLoginSlice,
    openForgotPasswordModal,
    resetLoginSliceStoreForTest,
    resetWebGlSupportCacheForTest,
    setLoginTab,
} from "../../src/react/features/login/index.ts";
import { MainRouteView } from "../../src/react/shell/MainRouteView.tsx";

function seedCommonText(): void {
    const entries: Array<[Lang_TextType.TextType, string]> = [
        [Lang_TextType.TextType.B0025, "Disconnected"],
        [Lang_TextType.TextType.B0026, "Confirm"],
        [Lang_TextType.TextType.B0143, "Help"],
        [Lang_TextType.TextType.B0154, "Cancel"],
        [Lang_TextType.TextType.B0159, "Screen Orientation"],
        [Lang_TextType.TextType.B0170, "Account"],
        [Lang_TextType.TextType.B0171, "Password"],
        [Lang_TextType.TextType.B0172, "Remember Password"],
        [Lang_TextType.TextType.B0173, "Login"],
        [Lang_TextType.TextType.B0174, "Register"],
        [Lang_TextType.TextType.B0175, "Nickname"],
        [Lang_TextType.TextType.B0204, "Close"],
        [Lang_TextType.TextType.B0382, "Send Code"],
        [Lang_TextType.TextType.B0385, "Legacy"],
        [Lang_TextType.TextType.B0429, "Confirm Password"],
        [Lang_TextType.TextType.B0540, "Sound Settings"],
        [Lang_TextType.TextType.B0567, "Reset"],
        [Lang_TextType.TextType.B0620, "Switch Game Version"],
        [Lang_TextType.TextType.B0622, "Test"],
        [Lang_TextType.TextType.B0624, "中文"],
        [Lang_TextType.TextType.B0625, "English"],
        [Lang_TextType.TextType.B0626, "Forget?"],
        [Lang_TextType.TextType.B0676, "Online"],
        [Lang_TextType.TextType.B0978, "Tutorial"],
        [Lang_TextType.TextType.B1334, "Verification Code"],
        [Lang_TextType.TextType.B1336, "Reset Password"],
        [Lang_TextType.TextType.B1470, "Export Map Cache"],
        [Lang_TextType.TextType.B1486, "Set Login Info"],
        [Lang_TextType.TextType.B1487, "Guest"],
        [Lang_TextType.TextType.A0000, "Login succeeded"],
        [Lang_TextType.TextType.A0195, "Welcome to TinyWars"],
        [Lang_TextType.TextType.A0733, "Privacy Notice"],
        [Lang_TextType.TextType.A0734, "Copyright 0"],
        [Lang_TextType.TextType.A0735, "Copyright 1"],
        [Lang_TextType.TextType.A0736, "WebGL unavailable"],
        [Lang_TextType.TextType.A0863, "Code sent"],
        [Lang_TextType.TextType.A0868, "Step 1"],
        [Lang_TextType.TextType.A0869, "Step 2"],
        [Lang_TextType.TextType.A1000, "Account completed"],
        [Lang_TextType.TextType.A1001, "Complete account help"],
        [Lang_TextType.TextType.R0005, "Register help text"],
        [Lang_TextType.TextType.LoginSavedPasswordPrompt, "Saved — click Login directly"],
        [Lang_TextType.TextType.OperationSucceeded, "Operation succeeded."],
        [Lang_TextType.TextType.GuestAccountUpgradeHint, "Upgrade guest hint"],
        [Lang_TextType.TextType.GuestAccountBadge, "Guest Account"],
        [Lang_TextType.TextType.FormalAccount, "Full Account"],
        [Lang_TextType.TextType.GuestLoginAction, "Play as Guest"],
        [Lang_TextType.TextType.GuestCompareFastEntry, "No sign-up, instant play"],
        [Lang_TextType.TextType.FormalCompareAccountLogin, "Account & password login"],
        [Lang_TextType.TextType.AccountCompareFullGameplay, "Full gameplay & progress"],
        [Lang_TextType.TextType.GuestCompareBrowserOnly, "This browser only; lost if data is cleared"],
        [Lang_TextType.TextType.FormalCompareCrossDevice, "Play on any device with email recovery"],
        [Lang_TextType.TextType.GuestUpgradeAnytimeNote, "Upgrade to a full account anytime via Set Login Info."],
        [Lang_TextType.TextType.MoreTools, "More Tools"],
        [Lang_TextType.TextType.ShowPassword, "Show Password"],
        [Lang_TextType.TextType.HidePassword, "Hide Password"],
        [Lang_TextType.TextType.ServiceStatus, "Service Status"],
        [Lang_TextType.TextType.ClearSavedPassword, "Clear Saved Password"],
        [Lang_TextType.TextType.PrivacyAndCopyright, "Privacy & Credits"],
        [Lang_TextType.TextType.NetworkConnecting, "Connecting..."],
        [Lang_TextType.TextType.NetworkReconnecting, "Reconnecting..."],
        [Lang_TextType.TextType.LoadingInterfaceModule, "Loading interface module..."],
    ];
    for (const [textType, text] of entries) {
        Lang_CommonText.CommonText[textType] = [text, text, text];
    }
    Lang_CommonText.CommonText[Lang_TextType.TextType.B0624] = ["中文", "中文", "中文"];
    Lang_CommonText.CommonText[Lang_TextType.TextType.B0625] = ["English", "English", "English"];
    // Spanish name fallback
    Lang_CommonText.CommonText[Lang_TextType.TextType.B0626] = ["找回密码", "Forget?", "Olvidé mi contraseña"];
}

afterEach(() => {
    resetLoginSliceStoreForTest();
    resetWebGlSupportCacheForTest();
    AppSessions_AuthController.resetForTest();
    localStorage.clear();
});

describe("LoginPage auth flows", () => {
    it("submits password login, guest login, remember-session toggle, and shows A0000 toast", async () => {
        seedCommonText();
        const showToastLang = vi.fn();
        UiBridges_AppUiBridge.setBaseHandler({ showToastLang });

        const loginSpy = vi.spyOn(AppSessions_AuthController, "loginWithPassword").mockResolvedValue({ ok: true });
        const guestSpy = vi.spyOn(AppSessions_AuthController, "loginAsGuest").mockResolvedValue({ ok: true });
        const rememberSpy = vi.spyOn(AppSessions_AuthController, "setRememberSession");

        AppSessions_NetworkStore.updateState({ status: "connected", isConnected: true });
        const uninstall = installLoginSlice();
        try {
            render(
                <>
                    <LoginPage />
                    <LoginSliceModalHost />
                </>,
            );

            fireEvent.change(screen.getByLabelText("Account"), { target: { value: "commander_1" } });
            fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret123" } });

            // Toggle password visibility
            fireEvent.click(screen.getByRole("button", { name: "Show Password" }));
            expect(screen.getByLabelText("Password")).toHaveAttribute("type", "text");
            fireEvent.click(screen.getByRole("button", { name: "Hide Password" }));
            expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");

            // Toggle remember session
            fireEvent.click(screen.getByRole("switch", { name: "Remember Password" }));
            expect(rememberSpy).toHaveBeenCalledWith(false);

            // Verify top-level tabs and that Guest button is not beside the Login submit button
            expect(screen.getByRole("tab", { name: "Login" })).toBeInTheDocument();
            expect(screen.getByRole("tab", { name: "Register" })).toBeInTheDocument();
            expect(screen.getByRole("tab", { name: "Guest" })).toBeInTheDocument();
            expect(screen.queryByRole("button", { name: "Play as Guest" })).not.toBeInTheDocument();
            expect(screen.queryByRole("button", { name: "Guest" })).not.toBeInTheDocument();

            // Submit login
            fireEvent.click(screen.getByRole("button", { name: "Login" }));
            await waitFor(() => {
                expect(loginSpy).toHaveBeenCalledWith("commander_1", "secret123");
                expect(showToastLang).toHaveBeenCalledWith(Lang_TextType.TextType.A0000);
            });

            // Switch to Guest tab, inspect comparison card, and submit guest login
            fireEvent.click(screen.getByRole("tab", { name: "Guest" }));
            const guestPanel = await waitFor(() => screen.getByRole("tabpanel"));
            const guestScope = within(guestPanel);
            expect(guestPanel.querySelector("[data-login-guest-panel='true']")).not.toBeNull();
            expect(guestScope.getByText("Guest Account")).toBeInTheDocument();
            expect(guestScope.getByText("Full Account")).toBeInTheDocument();
            expect(guestScope.getByText("No sign-up, instant play")).toBeInTheDocument();
            expect(guestScope.getByText("Account & password login")).toBeInTheDocument();
            expect(guestScope.getAllByText("Full gameplay & progress")).toHaveLength(2);
            expect(guestScope.getByText("This browser only; lost if data is cleared")).toBeInTheDocument();
            expect(guestScope.getByText("Play on any device with email recovery")).toBeInTheDocument();
            expect(guestScope.getByText("Upgrade to a full account anytime via Set Login Info.")).toBeInTheDocument();

            fireEvent.click(guestScope.getByRole("button", { name: "Play as Guest" }));
            await waitFor(() => {
                expect(guestSpy).toHaveBeenCalledTimes(1);
                expect(showToastLang).toHaveBeenCalledTimes(2);
            });
        } finally {
            uninstall();
        }
    });

    it("uses saved session when password is empty and allows clearing saved password", async () => {
        seedCommonText();
        const showToastLang = vi.fn();
        UiBridges_AppUiBridge.setBaseHandler({ showToastLang });

        LocalData_Storage.setSavedSessionToken("tok_saved_1");
        LocalData_Storage.setSavedSessionAccount("saved_user");
        LocalData_Storage.setIsRememberSession(true);
        AppSessions_AuthController.syncFromStorage();

        const savedSpy = vi.spyOn(AppSessions_AuthController, "loginWithSavedSession").mockResolvedValue({ ok: true });
        const clearSpy = vi.spyOn(AppSessions_AuthController, "clearSavedSession");

        const uninstall = installLoginSlice();
        try {
            render(<LoginPage />);

            expect(screen.getByLabelText("Account")).toHaveValue("saved_user");
            expect(screen.getByLabelText("Password")).toHaveAttribute("placeholder", "Saved — click Login directly");

            fireEvent.click(screen.getByRole("button", { name: "Login" }));
            await waitFor(() => {
                expect(savedSpy).toHaveBeenCalledTimes(1);
                expect(showToastLang).toHaveBeenCalledWith(Lang_TextType.TextType.A0000);
            });

            fireEvent.click(screen.getByRole("button", { name: "Clear Saved Password" }));
            expect(clearSpy).toHaveBeenCalledTimes(1);
        } finally {
            uninstall();
        }
    });

    it("keeps saved session after logout so LoginPage logs back in without re-entering password", async () => {
        seedCommonText();
        const showToastLang = vi.fn();
        UiBridges_AppUiBridge.setBaseHandler({ showToastLang });

        LocalData_Storage.setSavedSessionToken("tok_after_logout");
        LocalData_Storage.setSavedSessionAccount("logout_user");
        LocalData_Storage.setIsRememberSession(true);
        AppSessions_AuthController.syncFromStorage();

        const logoutSpy = vi.spyOn(Users_Proxy, "reqLogout").mockImplementation(async () => {
            Notifications_Dispatcher.dispatch("MsgUserLogout", {
                msg: { getReason: () => Users_Constants.LogoutTypeId.SelfRequest } as never,
            });
            return { ok: true, data: {} as never };
        });
        const savedSpy = vi.spyOn(AppSessions_AuthController, "loginWithSavedSession").mockResolvedValue({ ok: true });

        const uninstall = installLoginSlice();
        try {
            const logoutRes = await AppSessions_AuthController.logout();
            expect(logoutRes).toEqual({ ok: true });
            expect(logoutSpy).toHaveBeenCalledTimes(1);
            expect(LocalData_Storage.getSavedSessionToken()).toBe("tok_after_logout");
            expect(LocalData_Storage.getSavedSessionAccount()).toBe("logout_user");
            expect(AppSessions_AuthController.getSnapshot().hasSavedSession).toBe(true);

            render(<LoginPage />);

            expect(screen.getByLabelText("Account")).toHaveValue("logout_user");
            expect(screen.getByLabelText("Password")).toHaveValue("");
            expect(screen.getByLabelText("Password")).toHaveAttribute("placeholder", "Saved — click Login directly");

            fireEvent.click(screen.getByRole("button", { name: "Login" }));
            await waitFor(() => {
                expect(savedSpy).toHaveBeenCalledTimes(1);
                expect(showToastLang).toHaveBeenCalledWith(Lang_TextType.TextType.A0000);
            });
        } finally {
            logoutSpy.mockRestore();
            savedSpy.mockRestore();
            uninstall();
        }
    });

    it("supports inline Register tab with Help button and registerAndLogin submission", async () => {
        seedCommonText();
        const showHelp = vi.fn();
        const showToastLang = vi.fn();
        UiBridges_AppUiBridge.setBaseHandler({ showHelp, showToastLang });

        const regSpy = vi.spyOn(AppSessions_AuthController, "registerAndLogin").mockResolvedValue({ ok: true });
        const uninstall = installLoginSlice();
        try {
            render(<LoginPage />);

            act(() => {
                setLoginTab("register");
            });

            const panel = await waitFor(() => screen.getByRole("tabpanel"));
            const regScope = within(panel);

            fireEvent.click(regScope.getByRole("button", { name: "Help" }));
            expect(showHelp).toHaveBeenCalledTimes(1);
            expect(showHelp.mock.calls[0][0].getContent()).toBe("Register help text");

            fireEvent.change(regScope.getByLabelText("Account"), { target: { value: "  new_user  " } });
            fireEvent.change(regScope.getByLabelText("Nickname"), { target: { value: "  NewHero " } });
            fireEvent.change(regScope.getByLabelText("Password"), { target: { value: "  pw12345  " } });
            fireEvent.change(regScope.getByLabelText("Confirm Password"), { target: { value: "  pw12345  " } });

            fireEvent.click(regScope.getByRole("button", { name: "Register" }));
            await waitFor(() => {
                expect(regSpy).toHaveBeenCalledWith("new_user", "pw12345", "pw12345", "NewHero");
                expect(showToastLang).toHaveBeenCalledWith(Lang_TextType.TextType.A0000);
            });
        } finally {
            uninstall();
        }
    });

    it("switches to 2-column split layout in short landscape (844x390) and opens untruncated Privacy & Credits help dialog", () => {
        seedCommonText();
        const showHelp = vi.fn();
        UiBridges_AppUiBridge.setBaseHandler({ showHelp });

        const origW = window.innerWidth;
        const origH = window.innerHeight;
        const uninstall = installLoginSlice();
        try {
            Object.defineProperty(window, "innerWidth", { value: 844, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 390, configurable: true });

            const { container } = render(<LoginPage />);
            expect(container.querySelector("[data-login-layout]")).toHaveAttribute("data-login-layout", "split");
            expect(container.querySelector("footer")).toBeNull();
            expect(screen.queryByText("Copyright 0")).not.toBeInTheDocument();

            fireEvent.click(screen.getByRole("button", { name: "Privacy & Credits" }));
            expect(showHelp).toHaveBeenCalledTimes(1);
            expect(showHelp.mock.calls[0][0].getTitle()).toBe("Privacy & Credits");
            expect(showHelp.mock.calls[0][0].getContent()).toBe("Privacy Notice\n\nCopyright 0\n\nCopyright 1");

            act(() => {
                setLoginTab("guest");
            });
            const guestPanel = container.querySelector("[data-login-guest-panel='true']") as HTMLElement;
            expect(guestPanel).not.toBeNull();
            expect(within(guestPanel).getByRole("button", { name: "Play as Guest" })).toBeInTheDocument();
        } finally {
            uninstall();
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
        }
    });

    it("closes More Tools popover when clicking Tutorial, Screen Orientation, or Export Map Cache", async () => {
        seedCommonText();
        const showHelp = vi.fn();
        UiBridges_AppUiBridge.setBaseHandler({ showHelp });
        const openLegacySpy = vi.spyOn(UiBridges_LegacyRuntime, "openLegacyPanel").mockResolvedValue(true);
        const uninstall = installLoginSlice();
        try {
            render(<LoginPage />);

            // 1. Tutorial
            fireEvent.click(screen.getByRole("button", { name: "More Tools" }));
            expect(screen.getByRole("button", { name: "Tutorial" })).toBeInTheDocument();
            expect(screen.getByRole("button", { name: "Screen Orientation" })).toBeInTheDocument();
            expect(screen.getByRole("button", { name: "Export Map Cache" })).toBeInTheDocument();

            fireEvent.click(screen.getByRole("button", { name: "Tutorial" }));
            await waitFor(() => {
                expect(screen.queryByRole("button", { name: "Tutorial" })).not.toBeInTheDocument();
            });
            expect(openLegacySpy).toHaveBeenCalledWith("CommonTutorialPanel", undefined);

            // 2. Screen Orientation
            fireEvent.click(screen.getByRole("button", { name: "More Tools" }));
            fireEvent.click(screen.getByRole("button", { name: "Screen Orientation" }));
            await waitFor(() => {
                expect(screen.queryByRole("button", { name: "Screen Orientation" })).not.toBeInTheDocument();
            });
            expect(showHelp).toHaveBeenCalledTimes(1);

            // 3. Export Map Cache
            fireEvent.click(screen.getByRole("button", { name: "More Tools" }));
            fireEvent.click(screen.getByRole("button", { name: "Export Map Cache" }));
            await waitFor(() => {
                expect(screen.queryByRole("button", { name: "Export Map Cache" })).not.toBeInTheDocument();
            });
            await waitFor(() => {
                expect(showHelp).toHaveBeenCalledTimes(2);
            });
        } finally {
            openLegacySpy.mockRestore();
            uninstall();
        }
    });

    it("blocks outside interactions for More Tools popover and closes on backdrop click or apkBack", async () => {
        seedCommonText();
        const guestSpy = vi.spyOn(AppSessions_AuthController, "loginAsGuest").mockResolvedValue({ ok: true });
        const uninstall = installLoginSlice();
        try {
            render(<LoginPage />);
            const modalRoot = document.getElementById("tw-modal-root")!;

            fireEvent.click(screen.getByRole("button", { name: "More Tools" }));
            const backdrop = modalRoot.querySelector("[data-tw-popover-backdrop='true']") as HTMLElement;
            expect(backdrop).not.toBeNull();
            expect(Helpers_InputGate.isPointerBlocked()).toBe(true);
            expect(AppSessions_NavigationStore.getOverlayStack().some(o => o.panelId === "LoginMoreToolsPopover")).toBe(true);

            // Clicking backdrop closes popover without triggering underlying login actions.
            fireEvent.pointerDown(backdrop, { button: 0 });
            fireEvent.mouseDown(backdrop, { button: 0 });
            expect(modalRoot.querySelector("[data-tw-popover-backdrop='true']")).not.toBeNull();
            fireEvent.pointerUp(backdrop, { button: 0 });
            fireEvent.mouseUp(backdrop, { button: 0 });
            fireEvent.click(backdrop, { button: 0 });
            await waitFor(() => {
                expect(modalRoot.querySelector("[data-tw-popover-backdrop='true']")).toBeNull();
            });
            expect(guestSpy).not.toHaveBeenCalled();
            expect(Helpers_InputGate.isPointerBlocked()).toBe(false);
            expect(AppSessions_NavigationStore.getOverlayStack()).toHaveLength(0);

            // Re-open and close via apkBack.
            fireEvent.click(screen.getByRole("button", { name: "More Tools" }));
            expect(modalRoot.querySelector("[data-tw-popover-backdrop='true']")).not.toBeNull();
            act(() => {
                expect(AppSessions_NavigationBackController.requestBack("apkBack")).toBe("consumed");
            });
            await waitFor(() => {
                expect(modalRoot.querySelector("[data-tw-popover-backdrop='true']")).toBeNull();
            });
            expect(Helpers_InputGate.isPointerBlocked()).toBe(false);
        } finally {
            guestSpy.mockRestore();
            uninstall();
        }
    });
});

describe("Login slice panel overrides & hot rollback", () => {
    it("handles ForgotPasswordModal 2-step flow via UserSetPasswordWithEmailPanel override", async () => {
        seedCommonText();
        const showToastLang = vi.fn();
        UiBridges_AppUiBridge.setBaseHandler({ showToastLang });

        const reqSpy = vi.spyOn(AppSessions_AuthController, "requestPasswordResetCode").mockResolvedValue({ ok: true });
        const resetSpy = vi.spyOn(AppSessions_AuthController, "resetPasswordWithEmail").mockResolvedValue({ ok: true });
        const notifyClosed = vi.fn();

        const uninstall = installLoginSlice();
        try {
            render(<LoginSliceModalHost />);

            const override = UiBridges_PanelOverrideRegistry.getOverride("UserSetPasswordWithEmailPanel");
            expect(override).not.toBeNull();

            act(() => {
                void override!.open(
                    { account: "lost_user" },
                    { panelId: "UserSetPasswordWithEmailPanel", layer: 0, notifyClosed },
                );
            });

            expect(screen.getByLabelText("Account")).toHaveValue("lost_user");
            fireEvent.click(screen.getByRole("button", { name: "Send Code" }));
            await waitFor(() => {
                expect(reqSpy).toHaveBeenCalledWith("lost_user");
                expect(showToastLang).toHaveBeenCalledWith(Lang_TextType.TextType.A0863);
            });

            fireEvent.change(screen.getByLabelText("Verification Code"), { target: { value: "123456" } });
            fireEvent.change(screen.getByLabelText("Password"), { target: { value: "newpass1" } });
            fireEvent.change(screen.getByLabelText("Confirm Password"), { target: { value: "newpass1" } });

            fireEvent.click(screen.getByRole("button", { name: "Reset" }));
            await waitFor(() => {
                expect(resetSpy).toHaveBeenCalledWith("123456", "lost_user", "newpass1", "newpass1");
                expect(showToastLang).toHaveBeenCalledWith(Lang_TextType.TextType.OperationSucceeded);
                expect(notifyClosed).toHaveBeenCalledTimes(1);
            });
        } finally {
            uninstall();
        }
    });

    it("renders compact CommonHelpPanel-aligned chrome on ForgotPasswordModal, RegisterModal, and CompleteAccountModal", async () => {
        seedCommonText();
        const showHelp = vi.fn();
        const showToastLang = vi.fn();
        UiBridges_AppUiBridge.setBaseHandler({ showHelp, showToastLang });
        const regSpy = vi.spyOn(AppSessions_AuthController, "registerAndLogin").mockResolvedValue({ ok: true });

        const origW = window.innerWidth;
        const origH = window.innerHeight;
        const modalRoot = document.getElementById("tw-modal-root")!;
        const uninstall = installLoginSlice();
        try {
            // Mobile portrait ForgotPasswordModal
            Object.defineProperty(window, "innerWidth", { value: 375, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 812, configurable: true });
            const { unmount: uForgotPortrait } = render(<LoginSliceModalHost />);
            act(() => {
                openForgotPasswordModal("alice");
            });
            const forgotPortrait = modalRoot.querySelector("[data-panel-id='UserSetPasswordWithEmailPanel']") as HTMLElement;
            const forgotPortraitHeader = forgotPortrait.querySelector("[data-tw-overlay-header='true']") as HTMLElement;
            const forgotPortraitFooter = forgotPortrait.querySelector("[data-tw-overlay-footer='true']") as HTMLElement;
            expect(forgotPortraitHeader).toHaveClass("px-4", "py-1.5");
            expect(forgotPortraitFooter).toHaveClass("px-4", "py-1.5");
            expect(within(forgotPortraitHeader).getByRole("button", { name: "Close" })).toHaveClass("size-8", "before:-inset-1.5");
            expect(forgotPortrait.querySelector(".w-10")).toBeNull();
            uForgotPortrait();

            // Short landscape ForgotPasswordModal
            Object.defineProperty(window, "innerWidth", { value: 844, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 390, configurable: true });
            const { unmount: uForgotLandscape } = render(<LoginSliceModalHost />);
            const forgotLandscape = modalRoot.querySelector("[data-panel-id='UserSetPasswordWithEmailPanel']") as HTMLElement;
            const forgotLandscapeHeader = forgotLandscape.querySelector("[data-tw-overlay-header='true']") as HTMLElement;
            const forgotLandscapeFooter = forgotLandscape.querySelector("[data-tw-overlay-footer='true']") as HTMLElement;
            expect(forgotLandscape).toHaveAttribute("data-tw-modal-compact", "true");
            expect(forgotLandscapeHeader).toHaveClass("px-3.5", "py-1");
            expect(forgotLandscapeFooter).toHaveClass("px-3.5", "py-1.5");
            expect(within(forgotLandscapeHeader).getByRole("button", { name: "Close" })).toHaveClass("size-7", "before:-inset-1.5");
            uForgotLandscape();

            // Reset modal state and open RegisterModal via UserRegisterPanel override
            resetLoginSliceStoreForTest();
            const notifyRegClosed = vi.fn();
            const regOverride = UiBridges_PanelOverrideRegistry.getOverride("UserRegisterPanel");
            expect(regOverride).not.toBeNull();
            render(<LoginSliceModalHost />);
            act(() => {
                void regOverride!.open(undefined, { panelId: "UserRegisterPanel", layer: 0, notifyClosed: notifyRegClosed });
            });
            const regDialog = modalRoot.querySelector("[data-panel-id='UserRegisterPanel']") as HTMLElement;
            const regHeader = regDialog.querySelector("[data-tw-overlay-header='true']") as HTMLElement;
            const regFooter = regDialog.querySelector("[data-tw-overlay-footer='true']") as HTMLElement;
            expect(within(regHeader).getByRole("button", { name: "Close" })).toBeInTheDocument();
            expect(within(regFooter).getByRole("button", { name: "Help" })).toBeInTheDocument();
            expect(within(regFooter).getByRole("button", { name: "Cancel" })).toBeInTheDocument();
            expect(within(regFooter).getByRole("button", { name: "Register" })).toBeInTheDocument();

            fireEvent.click(within(regFooter).getByRole("button", { name: "Help" }));
            expect(showHelp).toHaveBeenCalledTimes(1);
            expect(showHelp.mock.calls[0][0].getContent()).toBe("Register help text");

            fireEvent.change(within(regDialog).getByLabelText("Account"), { target: { value: "modal_user" } });
            fireEvent.change(within(regDialog).getByLabelText("Nickname"), { target: { value: "ModalHero" } });
            fireEvent.change(within(regDialog).getByLabelText("Password"), { target: { value: "pw12345" } });
            fireEvent.change(within(regDialog).getByLabelText("Confirm Password"), { target: { value: "pw12345" } });
            fireEvent.click(within(regFooter).getByRole("button", { name: "Register" }));
            await waitFor(() => {
                expect(regSpy).toHaveBeenCalledWith("modal_user", "pw12345", "pw12345", "ModalHero");
                expect(notifyRegClosed).toHaveBeenCalledTimes(1);
            });

            // CompleteAccountModal chrome & localized Close button
            const completeOverride = UiBridges_PanelOverrideRegistry.getOverride("UserCompleteAccountPanel");
            expect(completeOverride).not.toBeNull();
            act(() => {
                void completeOverride!.open(undefined, { panelId: "UserCompleteAccountPanel", layer: 0, notifyClosed: () => {} });
            });
            const completeDialog = modalRoot.querySelector("[data-panel-id='UserCompleteAccountPanel']") as HTMLElement;
            const completeHeader = completeDialog.querySelector("[data-tw-overlay-header='true']") as HTMLElement;
            const completeFooter = completeDialog.querySelector("[data-tw-overlay-footer='true']") as HTMLElement;
            expect(completeHeader).toHaveClass("px-3.5", "py-1");
            expect(completeFooter).toHaveClass("px-3.5", "py-1.5");
            expect(within(completeHeader).getByRole("button", { name: "Close" })).toBeInTheDocument();
        } finally {
            regSpy.mockRestore();
            uninstall();
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
        }
    });

    it("handles CompleteAccountModal via UserCompleteAccountPanel override", async () => {
        seedCommonText();
        const showHelp = vi.fn();
        const showToastLang = vi.fn();
        UiBridges_AppUiBridge.setBaseHandler({ showHelp, showToastLang });

        AppSessions_AuthUserStore.applyProjection({
            auth: { isLoggedIn: true, userId: 42, account: null, isSilentAccount: true },
            profile: {
                nickname: "Guest42",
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

        const completeSpy = vi.spyOn(AppSessions_AuthController, "completeAccount").mockResolvedValue({ ok: true });
        const notifyClosed = vi.fn();
        const uninstall = installLoginSlice();
        try {
            render(<LoginSliceModalHost />);

            const override = UiBridges_PanelOverrideRegistry.getOverride("UserCompleteAccountPanel");
            expect(override).not.toBeNull();

            act(() => {
                void override!.open(
                    undefined,
                    { panelId: "UserCompleteAccountPanel", layer: 0, notifyClosed },
                );
            });

            expect(screen.getByLabelText("Nickname")).toHaveValue("Guest42");
            fireEvent.click(screen.getByRole("button", { name: "Help" }));
            expect(showHelp).toHaveBeenCalledTimes(1);
            expect(showHelp.mock.calls[0][0].getContent()).toBe("Complete account help");

            fireEvent.change(screen.getByLabelText("Account"), { target: { value: "hero_acct" } });
            fireEvent.change(screen.getByLabelText("Password"), { target: { value: "pass1234" } });
            fireEvent.change(screen.getByLabelText("Confirm Password"), { target: { value: "pass1234" } });

            fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
            await waitFor(() => {
                expect(completeSpy).toHaveBeenCalledWith("hero_acct", "pass1234", "pass1234", "Guest42");
                expect(showToastLang).toHaveBeenCalledWith(Lang_TextType.TextType.A1000);
                expect(notifyClosed).toHaveBeenCalledTimes(1);
            });
        } finally {
            uninstall();
        }
    });

    it("hot-rolls back Login route and active auth modal when disabledReactSlices includes login", () => {
        seedCommonText();
        AppSessions_NavigationStore.resetRoute({ type: "Login" });
        const uninstall = installLoginSlice();
        try {
            const { container } = render(
                <>
                    <MainRouteView routeRenderers={{ Login: () => <LoginPage /> }} />
                    <LoginSliceModalHost />
                </>,
            );

            expect(container.querySelector("[data-current-route='Login']")).toHaveAttribute("data-route-owner", "react");

            act(() => {
                openForgotPasswordModal("abc");
            });
            expect(screen.getByText("Reset Password")).toBeInTheDocument();

            act(() => {
                UiBridges_PanelOverrideRegistry.setDisabledSlices(["login"]);
            });

            expect(container.querySelector("[data-current-route='Login']")).toHaveAttribute("data-route-owner", "legacy");
            expect(screen.queryByText("Reset Password")).not.toBeInTheDocument();
            expect(UiBridges_PanelOverrideRegistry.hasOverride("UserRegisterPanel")).toBe(false);
            expect(UiBridges_PanelOverrideRegistry.hasOverride("UserCompleteAccountPanel")).toBe(false);
            expect(UiBridges_PanelOverrideRegistry.hasOverride("UserSetPasswordWithEmailPanel")).toBe(false);

            act(() => {
                UiBridges_PanelOverrideRegistry.setDisabledSlices([]);
            });

            expect(container.querySelector("[data-current-route='Login']")).toHaveAttribute("data-route-owner", "react");
            expect(UiBridges_PanelOverrideRegistry.hasOverride("UserRegisterPanel")).toBe(true);
            // Avoid accidental legacy calls during test
            expect(UiBridges_LegacyRuntime.getSnapshot().status).toBe("idle");
        } finally {
            uninstall();
        }
        // Keep LanguageType referenced for clarity
        expect(Lang_Constants.LanguageType.Chinese).toBe(0);
    });
});
