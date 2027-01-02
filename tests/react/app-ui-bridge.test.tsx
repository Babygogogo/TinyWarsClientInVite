import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
    AppSessions_BlockStore,
    AppSessions_NavigationBackController,
    AppSessions_NavigationOverlayCoordinator,
    AppSessions_NavigationStore,
    Helpers_InputGate,
    Keyboard_KbManager,
    Lang_CommonText,
    Lang_Constants,
    Lang_TextType,
    UiBridges_AppUiBridge,
    UiBridges_CanvasSurfaceBridge,
    UiBridges_PanelOverrideRegistry,
} from "../../src/internal.ts";
import {
    GlobalOverlayHost,
    installAppGlobalPanelOverrides,
    installReactAppUiBridge,
    reactAppUiBridge,
} from "../../src/react/bridge/index.ts";
import { LanguageText } from "../../src/proto/schema/CommonProto/Structure/LanguageText.ts";

function seedCommonText(lang: Lang_Constants.LanguageType = Lang_Constants.LanguageType.English): void {
    const entries: Array<[Lang_TextType.TextType, string]> = [
        [Lang_TextType.TextType.A0056, "Internal Error"],
        [Lang_TextType.TextType.A0098, "Invalid value. Please retry."],
        [Lang_TextType.TextType.A0155, "The texts are too short."],
        [Lang_TextType.TextType.A0156, "Please fill text in at least one of the box."],
        [Lang_TextType.TextType.A0777, "Report this issue on Discord or QQ."],
        [Lang_TextType.TextType.A0787, "Please input text."],
        [Lang_TextType.TextType.B0022, "Empty"],
        [Lang_TextType.TextType.B0026, "Confirm"],
        [Lang_TextType.TextType.B0088, "Message"],
        [Lang_TextType.TextType.B0143, "Help"],
        [Lang_TextType.TextType.B0154, "Cancel"],
        [Lang_TextType.TextType.B0204, "Close"],
        [Lang_TextType.TextType.B0319, "Range"],
        [Lang_TextType.TextType.B0391, "Clear"],
        [Lang_TextType.TextType.B0624, "Chinese"],
        [Lang_TextType.TextType.B0625, "English"],
        [Lang_TextType.TextType.B0708, "Rename"],
        [Lang_TextType.TextType.B1435, "Spanish"],
        [Lang_TextType.TextType.F0034, "Please limit the text length to %d characters."],
        [Lang_TextType.TextType.OperationSucceeded, "Operation succeeded."],
    ];
    for (const [textType, text] of entries) {
        const slot = Lang_CommonText.CommonText[textType] ?? [];
        slot[lang] = text;
        slot[Lang_Constants.LanguageType.Chinese] ??= text;
        slot[Lang_Constants.LanguageType.English] ??= text;
        slot[Lang_Constants.LanguageType.Spanish] ??= text;
        Lang_CommonText.CommonText[textType] = slot;
    }
}

describe("ReactAppUiBridge global dialogs & queue settlement", () => {
    it("routes showToast and showToastLang into ToastViewport", () => {
        seedCommonText();
        const uninstall = installReactAppUiBridge(reactAppUiBridge);
        render(<GlobalOverlayHost controller={reactAppUiBridge} />);

        act(() => {
            UiBridges_AppUiBridge.showToast("Direct toast");
            UiBridges_AppUiBridge.showToastLang(Lang_TextType.TextType.OperationSucceeded);
        });

        expect(screen.getByText("Direct toast")).toBeInTheDocument();
        expect(screen.getByText("Operation succeeded.")).toBeInTheDocument();

        uninstall();
    });

    it("serializes Alert/Confirm FIFO queue and settles async promises once", async () => {
        seedCommonText();
        const uninstall = installReactAppUiBridge(reactAppUiBridge);
        render(<GlobalOverlayHost controller={reactAppUiBridge} />);

        let firstPromise!: Promise<void>;
        let secondPromise!: Promise<boolean>;
        let thirdPromise!: Promise<UiBridges_AppUiBridge.ConfirmChoiceResult>;

        act(() => {
            firstPromise = UiBridges_AppUiBridge.alertAsync({
                getTitle: () => "Alert 1",
                getContent: () => "First body",
            });
            secondPromise = UiBridges_AppUiBridge.confirmAsync({
                getTitle: () => "Confirm 2",
                getContent: () => "Second body",
                showRedConfirm: true,
                showButtonClose: true,
            });
            thirdPromise = UiBridges_AppUiBridge.confirmChoiceAsync({
                getTitle: () => "Confirm 3",
                getContent: () => "Third body",
                showButtonClose: true,
            });
        });

        expect(screen.getByText("Alert 1")).toBeInTheDocument();
        expect(screen.queryByText("Confirm 2")).not.toBeInTheDocument();
        expect(Helpers_InputGate.isPointerBlocked()).toBe(true);
        expect(Keyboard_KbManager.isBlocked()).toBe(true);

        fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
        await expect(firstPromise).resolves.toBeUndefined();

        expect(await screen.findByText("Confirm 2")).toBeInTheDocument();
        expect(screen.queryByText("Confirm 3")).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
        await expect(secondPromise).resolves.toBe(true);

        expect(await screen.findByText("Confirm 3")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
        await expect(thirdPromise).resolves.toBe("cancel");

        expect(Helpers_InputGate.isPointerBlocked()).toBe(false);
        expect(Keyboard_KbManager.isBlocked()).toBe(false);

        uninstall();
    });

    it("enforces Escape behavior on dismissible vs non-dismissible Confirm dialogs", () => {
        seedCommonText();
        const uninstallOverlayCoord = AppSessions_NavigationOverlayCoordinator.install();
        const uninstall = installReactAppUiBridge(reactAppUiBridge);
        render(<GlobalOverlayHost controller={reactAppUiBridge} />);

        const onCancelLocked = vi.fn();
        act(() => {
            UiBridges_AppUiBridge.showConfirm({
                getTitle: () => "Locked Confirm",
                getContent: () => "Cannot Escape",
                showButtonClose: false,
                callback: () => {},
                callbackOnCancel: onCancelLocked,
            });
        });

        expect(screen.getByText("Locked Confirm")).toBeInTheDocument();
        act(() => {
            expect(AppSessions_NavigationBackController.requestBack("escape")).toBe("blocked");
        });
        expect(screen.getByText("Locked Confirm")).toBeInTheDocument();
        expect(onCancelLocked).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
        expect(onCancelLocked).toHaveBeenCalledTimes(1);
        expect(screen.queryByText("Locked Confirm")).not.toBeInTheDocument();

        const onCloseDismissible = vi.fn();
        act(() => {
            UiBridges_AppUiBridge.showConfirm({
                getTitle: () => "Dismissible Confirm",
                getContent: () => "Can Escape",
                showButtonClose: true,
                callback: () => {},
                callbackOnClose: onCloseDismissible,
            });
        });

        expect(screen.getByText("Dismissible Confirm")).toBeInTheDocument();
        act(() => {
            expect(AppSessions_NavigationBackController.requestBack("escape")).toBe("consumed");
        });
        expect(onCloseDismissible).toHaveBeenCalledTimes(1);
        expect(screen.queryByText("Dismissible Confirm")).not.toBeInTheDocument();

        uninstall();
        uninstallOverlayCoord();
    });

    it("prioritizes Error dialog (DisplayLayerId.Top) above BlockStore and deduplicates identical errors", () => {
        seedCommonText();
        const uninstallOverlayCoord = AppSessions_NavigationOverlayCoordinator.install();
        const uninstall = installReactAppUiBridge(reactAppUiBridge);
        render(<GlobalOverlayHost controller={reactAppUiBridge} />);

        const releaseBlock = AppSessions_BlockStore.acquireBlock({
            key: "sync",
            title: "Syncing",
            content: "Please wait",
        });

        const onClose1 = vi.fn();
        const onClose2 = vi.fn();
        const onClose3 = vi.fn();
        act(() => {
            UiBridges_AppUiBridge.showError("Fatal error A", onClose1);
            UiBridges_AppUiBridge.showError("Fatal error A", onClose2);
            UiBridges_AppUiBridge.showError("Fatal error B", onClose3);
        });

        expect(screen.getByText("Fatal error A")).toBeInTheDocument();
        expect(screen.queryByText("Fatal error B")).not.toBeInTheDocument();

        act(() => {
            expect(AppSessions_NavigationBackController.requestBack("escape")).toBe("consumed");
        });
        expect(onClose1).toHaveBeenCalledTimes(1);
        expect(onClose2).toHaveBeenCalledTimes(1);

        expect(screen.getByText("Fatal error B")).toBeInTheDocument();
        const closeButtons = screen.getAllByRole("button", { name: "Close" });
        fireEvent.click(closeButtons[closeButtons.length - 1]);
        expect(onClose3).toHaveBeenCalledTimes(1);

        // Block is still active beneath and blocks Escape.
        expect(screen.getByText("Syncing")).toBeInTheDocument();
        act(() => {
            expect(AppSessions_NavigationBackController.requestBack("escape")).toBe("blocked");
        });

        act(() => {
            releaseBlock();
        });
        expect(screen.queryByText("Syncing")).not.toBeInTheDocument();

        uninstall();
        uninstallOverlayCoord();
    });

    it("opens Help dialog and closes cleanly via Escape", () => {
        seedCommonText();
        const uninstall = installReactAppUiBridge(reactAppUiBridge);
        render(<GlobalOverlayHost controller={reactAppUiBridge} />);

        act(() => {
            UiBridges_AppUiBridge.showHelp({
                getTitle: () => "Rule Guide",
                getContent: () => "Line 1\nLine 2",
            });
        });

        expect(screen.getByText("Rule Guide")).toBeInTheDocument();
        expect(screen.getByText(/Line 1/)).toBeInTheDocument();

        act(() => {
            expect(AppSessions_NavigationBackController.requestBack("escape")).toBe("consumed");
        });
        expect(screen.queryByText("Rule Guide")).not.toBeInTheDocument();

        uninstall();
    });

    it("validates InputText (minLength, charRestrict, isAutoClose: false) and isolates keyboard", async () => {
        seedCommonText();
        const uninstall = installReactAppUiBridge(reactAppUiBridge);
        render(<GlobalOverlayHost controller={reactAppUiBridge} />);

        let closeRef: (() => void) | null = null;
        const onConfirm = vi.fn((_text: string, closePanel: () => void) => {
            closeRef = closePanel;
        });

        act(() => {
            UiBridges_AppUiBridge.inputText({
                title: "Room Code",
                currentValue: "",
                tips: "Digits only",
                minLength: 3,
                maxChars: 5,
                charRestrict: "0-9",
                isAutoClose: false,
                callback: onConfirm,
            });
        });

        const textbox = screen.getByRole("textbox");
        fireEvent.focus(textbox);
        expect(Keyboard_KbManager.isBlocked()).toBe(true);

        // Non-digits rejected by charRestrict.
        fireEvent.change(textbox, { target: { value: "abc" } });
        expect(textbox).toHaveValue("");

        // Too short fails validation.
        fireEvent.change(textbox, { target: { value: "12" } });
        fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
        expect(onConfirm).not.toHaveBeenCalled();

        // Valid input keeps dialog open when isAutoClose === false until closePanel() is called.
        fireEvent.change(textbox, { target: { value: "123456" } });
        expect(textbox).toHaveValue("12345");
        fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
        expect(onConfirm).toHaveBeenCalledWith("12345", expect.any(Function));
        expect(screen.getByText("Room Code")).toBeInTheDocument();

        act(() => {
            closeRef?.();
        });
        expect(screen.queryByText("Room Code")).not.toBeInTheDocument();
        expect(Keyboard_KbManager.isBlocked()).toBe(false);

        uninstall();
    });

    it("handles InputInteger, InputNullableInteger, InputDuration, and dual-lang inputs", async () => {
        seedCommonText();
        const uninstall = installReactAppUiBridge(reactAppUiBridge);
        render(<GlobalOverlayHost controller={reactAppUiBridge} />);

        // InputInteger
        let intPromise!: Promise<number | null>;
        act(() => {
            intPromise = UiBridges_AppUiBridge.inputIntegerAsync({
                getTitle: () => "Pick Integer",
                currentValue: 10,
                minValue: 5,
                maxValue: 20,
            });
        });
        fireEvent.click(screen.getByRole("button", { name: "+10" }));
        fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
        await expect(intPromise).resolves.toBe(20);

        // InputNullableInteger -> Empty -> null
        let nullablePromise!: Promise<UiBridges_AppUiBridge.InputNullableIntegerResult>;
        act(() => {
            nullablePromise = UiBridges_AppUiBridge.inputNullableIntegerAsync({
                getTitle: () => "Optional Limit",
                currentValue: 12,
                minValue: 1,
                maxValue: 100,
            });
        });
        fireEvent.click(screen.getByRole("button", { name: "Empty" }));
        fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
        await expect(nullablePromise).resolves.toEqual({ confirmed: true, value: null });

        // InputDuration
        let durationPromise!: Promise<number | null>;
        act(() => {
            durationPromise = UiBridges_AppUiBridge.inputDurationAsync({
                title: "Turn Timer",
                currentValue: 60,
                minValue: 0,
                maxValue: 3600,
                tips: "Seconds",
            });
        });
        fireEvent.click(screen.getByRole("button", { name: "+1m" }));
        fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
        await expect(durationPromise).resolves.toBe(120);

        // InputShortLangText
        let shortLangPromise!: Promise<LanguageText[] | null>;
        act(() => {
            shortLangPromise = UiBridges_AppUiBridge.inputShortLangTextAsync({
                currentTextArray: [LanguageText.fromJson({ languageType: Lang_Constants.LanguageType.Chinese, text: "旧名" })],
                maxTextLength: 20,
            });
        });
        const inputs = screen.getAllByRole("textbox");
        fireEvent.change(inputs[0], { target: { value: "新标题" } });
        fireEvent.change(inputs[1], { target: { value: "New Title" } });
        fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
        const shortResult = await shortLangPromise;
        expect(shortResult?.map(item => item.getText())).toEqual(["新标题", "New Title"]);

        // InputLanguageText
        let langPromise!: Promise<LanguageText[] | null>;
        act(() => {
            langPromise = UiBridges_AppUiBridge.inputLanguageTextAsync({
                maxLength: 50,
                currentTextArray: null,
                isMultiline: true,
                getTitle: () => "Description",
            });
        });
        const textareas = screen.getAllByRole("textbox");
        fireEvent.change(textareas[0], { target: { value: "说明" } });
        fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
        const langResult = await langPromise;
        expect(langResult?.map(item => item.getText())).toEqual(["说明"]);

        uninstall();
    });

    it("wires PanelOverrideRegistry overrides for appGlobal panels and closes via notifyClosed", () => {
        seedCommonText();
        const uninstallOverrides = installAppGlobalPanelOverrides(reactAppUiBridge);
        render(<GlobalOverlayHost controller={reactAppUiBridge} />);

        const override = UiBridges_PanelOverrideRegistry.getOverride("CommonAlertPanel");
        expect(override).not.toBeNull();
        expect(UiBridges_PanelOverrideRegistry.hasOverride("BroadcastPanel")).toBe(true);
        expect(UiBridges_PanelOverrideRegistry.hasOverride("CommonBlockPanel")).toBe(true);

        const notifyClosed = vi.fn();
        const callback = vi.fn();
        act(() => {
            void override?.open(
                {
                    getTitle: () => "Override Alert",
                    getContent: () => "Via registry",
                    callback,
                },
                {
                    panelId: "CommonAlertPanel",
                    layer: 2,
                    notifyClosed,
                },
            );
        });

        expect(screen.getByText("Override Alert")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
        expect(notifyClosed).toHaveBeenCalledTimes(1);
        expect(callback).toHaveBeenCalledTimes(1);
        expect(UiBridges_CanvasSurfaceBridge.getSnapshot().webglContextState).toBe("ok");
        expect(AppSessions_NavigationStore.getOverlayStack().length).toBe(0);

        uninstallOverrides();
    });

    it("preserves 0 on DurationInputDialog blur when minValue < 0 and falls back on empty/invalid input", async () => {
        seedCommonText();
        const uninstall = installReactAppUiBridge(reactAppUiBridge);
        render(<GlobalOverlayHost controller={reactAppUiBridge} />);

        let durationPromise!: Promise<number | null>;
        act(() => {
            durationPromise = UiBridges_AppUiBridge.inputDurationAsync({
                title: "Offset Timer",
                currentValue: 60,
                minValue: -10,
                maxValue: 3600,
                tips: "Seconds",
            });
        });

        const input = screen.getByRole("textbox");
        fireEvent.change(input, { target: { value: "0" } });
        fireEvent.blur(input);
        expect(input).toHaveValue("0");

        fireEvent.change(input, { target: { value: "" } });
        fireEvent.blur(input);
        expect(input).toHaveValue("-10");

        fireEvent.change(input, { target: { value: "abc" } });
        fireEvent.blur(input);
        expect(input).toHaveValue("-10");

        fireEvent.change(input, { target: { value: "0" } });
        fireEvent.blur(input);
        expect(input).toHaveValue("0");

        fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
        await expect(durationPromise).resolves.toBe(0);

        uninstall();
    });

    it("prevents click-through on CommonHelpPanel and CommonErrorPanel scrims and stacks Help above IntegerInputDialog", () => {
        seedCommonText();
        const uninstall = installReactAppUiBridge(reactAppUiBridge);
        render(<GlobalOverlayHost controller={reactAppUiBridge} />);

        const modalRoot = document.getElementById("tw-modal-root")!;

        // 1. CommonHelpPanel stays open on pointerDown/mouseDown/mouseUp and closes on click.
        act(() => {
            UiBridges_AppUiBridge.showHelp({
                getTitle: () => "Scrim Help",
                getContent: () => "Help body",
            });
        });
        const helpOverlay = modalRoot.querySelector("[data-panel-id='CommonHelpPanel']")!.closest("[data-tw-overlay='modal']") as HTMLElement;
        const helpScrim = helpOverlay.querySelector("[data-tw-overlay-scrim='true']") as HTMLElement;
        expect(helpOverlay).toHaveClass("z-[36]");
        fireEvent.pointerDown(helpScrim, { button: 0 });
        fireEvent.mouseDown(helpScrim, { button: 0 });
        fireEvent.mouseUp(helpScrim, { button: 0 });
        expect(screen.getByText("Scrim Help")).toBeInTheDocument();
        expect(Helpers_InputGate.isPointerBlocked()).toBe(true);
        fireEvent.pointerUp(helpScrim, { button: 0 });
        fireEvent.click(helpScrim, { button: 0 });
        expect(screen.queryByText("Scrim Help")).not.toBeInTheDocument();
        expect(Helpers_InputGate.isPointerBlocked()).toBe(false);

        // 2. CommonErrorPanel stays open on pointerDown/mouseDown/mouseUp and closes on click.
        const onErrorClose = vi.fn();
        act(() => {
            UiBridges_AppUiBridge.showError("Scrim Error", onErrorClose);
        });
        const errorOverlay = modalRoot.querySelector("[data-panel-id='CommonErrorPanel']")!.closest("[data-tw-overlay='modal']") as HTMLElement;
        const errorScrim = errorOverlay.querySelector("[data-tw-overlay-scrim='true']") as HTMLElement;
        fireEvent.pointerDown(errorScrim, { button: 0 });
        fireEvent.mouseDown(errorScrim, { button: 0 });
        fireEvent.mouseUp(errorScrim, { button: 0 });
        expect(screen.getByText("Scrim Error")).toBeInTheDocument();
        expect(onErrorClose).not.toHaveBeenCalled();
        expect(Helpers_InputGate.isPointerBlocked()).toBe(true);
        fireEvent.pointerUp(errorScrim, { button: 0 });
        fireEvent.click(errorScrim, { button: 0 });
        expect(screen.queryByText("Scrim Error")).not.toBeInTheDocument();
        expect(onErrorClose).toHaveBeenCalledTimes(1);

        // 3. CommonHelpPanel opened over IntegerInputDialog stacks above z-[35] and scrim click closes only Help.
        act(() => {
            UiBridges_AppUiBridge.inputInteger({
                getTitle: () => "Value With Help",
                currentValue: 10,
                minValue: 0,
                maxValue: 20,
                getHelpText: () => "Integer help text",
                callback: () => {},
            });
        });
        const intOverlay = modalRoot.querySelector("[data-panel-id='CommonInputIntegerPanel']")!.closest("[data-tw-overlay='modal']") as HTMLElement;
        expect(intOverlay).toHaveClass("z-[35]");

        fireEvent.click(screen.getByRole("button", { name: "Help" }));
        expect(screen.getByText("Integer help text")).toBeInTheDocument();
        const stackedHelpOverlay = modalRoot.querySelector("[data-panel-id='CommonHelpPanel']")!.closest("[data-tw-overlay='modal']") as HTMLElement;
        const stackedHelpScrim = stackedHelpOverlay.querySelector("[data-tw-overlay-scrim='true']") as HTMLElement;
        expect(stackedHelpOverlay).toHaveClass("z-[36]");

        fireEvent.pointerDown(stackedHelpScrim, { button: 0 });
        fireEvent.pointerUp(stackedHelpScrim, { button: 0 });
        fireEvent.click(stackedHelpScrim, { button: 0 });
        expect(screen.queryByText("Integer help text")).not.toBeInTheDocument();
        expect(screen.getByText("Value With Help")).toBeInTheDocument();
        expect(Helpers_InputGate.isPointerBlocked()).toBe(true);

        uninstall();
    });
});
