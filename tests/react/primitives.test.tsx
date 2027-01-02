import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
    AppSessions_NavigationBackController,
    AppSessions_NavigationStore,
    Helpers_InputGate,
    Keyboard_KbManager,
    VisualAssets_SpriteManifest,
} from "../../src/internal.ts";
import {
    AdaptiveOverlay,
    BottomSheet,
    Button,
    Drawer,
    FactionChip,
    Input,
    Modal,
    NumberInput,
    OnlineIndicator,
    Panel,
    Popover,
    Select,
    Slider,
    SpriteIcon,
    Switch,
    Tabs,
    ToastViewport,
    showToast,
} from "../../src/react/primitives/index.ts";

describe("Overlay primitives (Modal, Drawer, BottomSheet)", () => {
    it("portals Modal into #tw-modal-root, blocks input, and closes on Escape", () => {
        const onClose = vi.fn();
        render(
            <Modal open onClose={onClose} title="Confirm Action" panelId="TestModal">
                <p>Body text</p>
            </Modal>,
        );

        const modalRoot = document.getElementById("tw-modal-root")!;
        expect(modalRoot.querySelector("[data-tw-overlay='modal']")).not.toBeNull();
        expect(Helpers_InputGate.isPointerBlocked()).toBe(true);
        expect(Keyboard_KbManager.isBlocked()).toBe(true);
        expect(AppSessions_NavigationStore.getOverlayStack().length).toBe(1);

        act(() => {
            const result = AppSessions_NavigationBackController.requestBack("escape");
            expect(result).toBe("consumed");
        });
        expect(onClose).toHaveBeenCalledWith("escape");
    });

    it("keeps non-dismissible Modal open on Escape", () => {
        const onClose = vi.fn();
        render(
            <Modal open onClose={onClose} title="Locked" dismissibleByEscape={false} panelId="LockedModal" />,
        );

        act(() => {
            const result = AppSessions_NavigationBackController.requestBack("escape");
            expect(result).toBe("blocked");
        });
        expect(onClose).not.toHaveBeenCalled();
    });

    it("distinguishes blocking vs non-blocking Drawer", () => {
        const onClose = vi.fn();
        const { rerender } = render(
            <Drawer open onClose={onClose} title="Blocking" blocking panelId="BlockDrawer" />,
        );
        expect(Helpers_InputGate.isPointerBlocked()).toBe(true);
        expect(Keyboard_KbManager.isBlocked()).toBe(true);

        rerender(
            <Drawer open onClose={onClose} title="Chat" blocking={false} panelId="ChatDrawer" />,
        );
        expect(Helpers_InputGate.isPointerBlocked()).toBe(false);
        expect(Keyboard_KbManager.isBlocked()).toBe(false);
        expect(AppSessions_NavigationStore.getOverlayStack().length).toBe(1);
    });

    it("portals BottomSheet into #tw-modal-root and closes on Escape", () => {
        const onClose = vi.fn();
        render(
            <BottomSheet open onClose={onClose} title="Sheet" panelId="TestSheet">
                <div>Sheet body</div>
            </BottomSheet>,
        );
        const modalRoot = document.getElementById("tw-modal-root")!;
        expect(modalRoot.querySelector("[data-tw-overlay='bottom-sheet']")).not.toBeNull();
        expect(Helpers_InputGate.isPointerBlocked()).toBe(true);

        act(() => {
            expect(AppSessions_NavigationBackController.requestBack("escape")).toBe("consumed");
        });
        expect(onClose).toHaveBeenCalledWith("escape");
    });

    it("renders blocking Popover with scrim backdrop in #tw-modal-root, blocks input, and closes once on outside click", async () => {
        const onOpenChange = vi.fn();
        render(
            <Popover
                blocking
                panelId="TestBlockingPopover"
                onOpenChange={onOpenChange}
                title="Info"
                trigger={<Button>Open</Button>}
            >
                <p>Popover body</p>
            </Popover>,
        );

        const modalRoot = document.getElementById("tw-modal-root")!;
        expect(modalRoot.querySelector("[data-tw-popover-backdrop='true']")).toBeNull();
        expect(Helpers_InputGate.isPointerBlocked()).toBe(false);

        fireEvent.click(screen.getByRole("button", { name: "Open" }));
        expect(onOpenChange).toHaveBeenCalledTimes(1);
        expect(onOpenChange).toHaveBeenLastCalledWith(true);

        const backdrop = modalRoot.querySelector("[data-tw-popover-backdrop='true']") as HTMLElement;
        expect(backdrop).not.toBeNull();
        expect(backdrop).toHaveClass("pointer-events-auto", "fixed", "inset-0", "bg-surface-scrim");
        expect(Helpers_InputGate.isPointerBlocked()).toBe(true);
        expect(Keyboard_KbManager.isBlocked()).toBe(true);
        expect(AppSessions_NavigationStore.getOverlayStack().length).toBe(1);
        expect(screen.getByRole("dialog")).toHaveAttribute("aria-modal", "true");

        // Clicking inside keeps it open.
        fireEvent.click(screen.getByText("Popover body"));
        expect(modalRoot.querySelector("[data-tw-popover-backdrop='true']")).not.toBeNull();
        expect(onOpenChange).toHaveBeenCalledTimes(1);

        // Clicking backdrop closes it once and releases blockers/overlay state.
        fireEvent.click(backdrop);
        await waitFor(() => {
            expect(modalRoot.querySelector("[data-tw-popover-backdrop='true']")).toBeNull();
        });
        expect(onOpenChange).toHaveBeenCalledTimes(2);
        expect(onOpenChange).toHaveBeenLastCalledWith(false);
        expect(Helpers_InputGate.isPointerBlocked()).toBe(false);
        expect(Keyboard_KbManager.isBlocked()).toBe(false);
        expect(AppSessions_NavigationStore.getOverlayStack().length).toBe(0);
    });

    it("keeps blocking Popover mounted on touch mousedown and closes once on click", async () => {
        const onOpenChange = vi.fn();
        render(
            <Popover
                blocking
                onOpenChange={onOpenChange}
                title="Touch Info"
                trigger={<Button>Open Touch</Button>}
            >
                <p>Touch body</p>
            </Popover>,
        );

        fireEvent.click(screen.getByRole("button", { name: "Open Touch" }));
        const modalRoot = document.getElementById("tw-modal-root")!;
        const backdrop = modalRoot.querySelector("[data-tw-popover-backdrop='true']") as HTMLElement;
        expect(backdrop).not.toBeNull();
        onOpenChange.mockClear();

        fireEvent.pointerDown(backdrop, { pointerType: "touch", button: 0 });
        fireEvent.mouseDown(backdrop, { button: 0 });
        expect(modalRoot.querySelector("[data-tw-popover-backdrop='true']")).not.toBeNull();
        expect(screen.getByText("Touch body")).toBeInTheDocument();
        expect(onOpenChange).not.toHaveBeenCalled();

        fireEvent.mouseUp(backdrop, { button: 0 });
        fireEvent.click(backdrop, { button: 0 });
        await waitFor(() => {
            expect(modalRoot.querySelector("[data-tw-popover-backdrop='true']")).toBeNull();
        });
        expect(onOpenChange).toHaveBeenCalledTimes(1);
        expect(onOpenChange).toHaveBeenLastCalledWith(false);
        expect(Helpers_InputGate.isPointerBlocked()).toBe(false);
    });

    it("closes blocking Popover via NavigationBackController escape and apkBack", async () => {
        render(
            <Popover
                blocking
                panelId="BackPopover"
                title="Back Info"
                trigger={<Button>Open Back</Button>}
            >
                <p>Back body</p>
            </Popover>,
        );

        fireEvent.click(screen.getByRole("button", { name: "Open Back" }));
        expect(screen.getByText("Back body")).toBeInTheDocument();
        act(() => {
            expect(AppSessions_NavigationBackController.requestBack("escape")).toBe("consumed");
        });
        await waitFor(() => {
            expect(screen.queryByText("Back body")).not.toBeInTheDocument();
        });
        expect(Helpers_InputGate.isPointerBlocked()).toBe(false);

        fireEvent.click(screen.getByRole("button", { name: "Open Back" }));
        expect(screen.getByText("Back body")).toBeInTheDocument();
        act(() => {
            expect(AppSessions_NavigationBackController.requestBack("apkBack")).toBe("consumed");
        });
        await waitFor(() => {
            expect(screen.queryByText("Back body")).not.toBeInTheDocument();
        });
        expect(Helpers_InputGate.isPointerBlocked()).toBe(false);
    });

    it("keeps non-blocking Popover free of backdrop and input blockers by default", () => {
        render(
            <Popover title="Plain Info" trigger={<Button>Open Plain</Button>}>
                <p>Plain body</p>
            </Popover>,
        );

        fireEvent.click(screen.getByRole("button", { name: "Open Plain" }));
        const modalRoot = document.getElementById("tw-modal-root")!;
        expect(screen.getByText("Plain body")).toBeInTheDocument();
        expect(modalRoot.querySelector("[data-tw-popover-backdrop='true']")).toBeNull();
        expect(Helpers_InputGate.isPointerBlocked()).toBe(false);
        expect(Keyboard_KbManager.isBlocked()).toBe(false);
        expect(AppSessions_NavigationStore.getOverlayStack().length).toBe(0);
    });

    it("closes Modal only on clean scrim click, stops propagation, and ignores drag-out/drag-in", () => {
        const onClose = vi.fn();
        const onParentClick = vi.fn();
        const { rerender } = render(
            <div onClick={onParentClick}>
                <Modal open onClose={onClose} title="Help Dialog" panelId="TestScrimModal">
                    <p>Modal content</p>
                </Modal>
            </div>,
        );

        const modalRoot = document.getElementById("tw-modal-root")!;
        const overlay = modalRoot.querySelector("[data-tw-overlay='modal']") as HTMLElement;
        const scrim = modalRoot.querySelector("[data-tw-overlay-scrim='true']") as HTMLElement;
        const dialog = screen.getByRole("dialog");
        const content = screen.getByText("Modal content");
        expect(scrim).not.toBeNull();
        expect(scrim).toHaveClass("touch-none", "bg-surface-scrim");
        expect(dialog).not.toHaveClass("touch-none");

        // Pressing and releasing on scrim must NOT close before click.
        fireEvent.pointerDown(scrim, { button: 0 });
        fireEvent.mouseDown(scrim, { button: 0 });
        fireEvent.pointerUp(scrim, { button: 0 });
        fireEvent.mouseUp(scrim, { button: 0 });
        expect(onClose).not.toHaveBeenCalled();
        expect(Helpers_InputGate.isPointerBlocked()).toBe(true);
        expect(screen.getByRole("dialog")).toBeInTheDocument();

        // Drag-out: press inside dialog, release & click on scrim -> ignored.
        fireEvent.pointerDown(content, { button: 0 });
        fireEvent.pointerUp(scrim, { button: 0 });
        fireEvent.click(scrim, { button: 0 });
        expect(onClose).not.toHaveBeenCalled();
        expect(onParentClick).not.toHaveBeenCalled();

        // Drag-in: press on scrim, release inside dialog, click on overlay -> ignored.
        fireEvent.pointerDown(scrim, { button: 0 });
        fireEvent.pointerUp(content, { button: 0 });
        fireEvent.click(overlay, { button: 0 });
        expect(onClose).not.toHaveBeenCalled();
        expect(onParentClick).not.toHaveBeenCalled();

        // Clean scrim click closes once and stops propagation.
        fireEvent.pointerDown(scrim, { button: 0 });
        fireEvent.mouseDown(scrim, { button: 0 });
        fireEvent.pointerUp(scrim, { button: 0 });
        fireEvent.mouseUp(scrim, { button: 0 });
        fireEvent.click(scrim, { button: 0 });
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledWith("close");
        expect(onParentClick).not.toHaveBeenCalled();

        // closeOnScrimClick={false} keeps modal open on scrim click.
        onClose.mockClear();
        rerender(
            <div onClick={onParentClick}>
                <Modal open onClose={onClose} closeOnScrimClick={false} title="Sticky Dialog" panelId="StickyModal">
                    <p>Sticky content</p>
                </Modal>
            </div>,
        );
        const stickyScrim = modalRoot.querySelector("[data-tw-overlay-scrim='true']") as HTMLElement;
        fireEvent.pointerDown(stickyScrim, { button: 0 });
        fireEvent.pointerUp(stickyScrim, { button: 0 });
        fireEvent.click(stickyScrim, { button: 0 });
        expect(onClose).not.toHaveBeenCalled();
        expect(onParentClick).not.toHaveBeenCalled();
    });

    it("closes blocking Drawer only on clean scrim click and ignores drag-out", () => {
        const onClose = vi.fn();
        render(
            <Drawer open onClose={onClose} title="Drawer Title" blocking panelId="ScrimDrawer">
                <p>Drawer body</p>
            </Drawer>,
        );

        const modalRoot = document.getElementById("tw-modal-root")!;
        const scrim = modalRoot.querySelector("[data-tw-overlay-scrim='true']") as HTMLElement;
        const body = screen.getByText("Drawer body");
        expect(scrim).not.toBeNull();
        expect(scrim).toHaveClass("touch-none");

        fireEvent.pointerDown(scrim, { button: 0 });
        fireEvent.mouseDown(scrim, { button: 0 });
        fireEvent.mouseUp(scrim, { button: 0 });
        expect(onClose).not.toHaveBeenCalled();
        expect(Helpers_InputGate.isPointerBlocked()).toBe(true);

        // Drag-out from inside dialog onto scrim is ignored.
        fireEvent.pointerDown(body, { button: 0 });
        fireEvent.pointerUp(scrim, { button: 0 });
        fireEvent.click(scrim, { button: 0 });
        expect(onClose).not.toHaveBeenCalled();

        // Clean click closes once.
        fireEvent.pointerDown(scrim, { button: 0 });
        fireEvent.pointerUp(scrim, { button: 0 });
        fireEvent.click(scrim, { button: 0 });
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledWith("close");
    });

    it("closes blocking BottomSheet only on clean scrim click and ignores drag-out", () => {
        const onClose = vi.fn();
        render(
            <BottomSheet open onClose={onClose} title="Sheet Title" blocking panelId="ScrimSheet">
                <p>Sheet content</p>
            </BottomSheet>,
        );

        const modalRoot = document.getElementById("tw-modal-root")!;
        const scrim = modalRoot.querySelector("[data-tw-overlay-scrim='true']") as HTMLElement;
        const content = screen.getByText("Sheet content");
        expect(scrim).not.toBeNull();
        expect(scrim).toHaveClass("touch-none");

        fireEvent.pointerDown(scrim, { button: 0 });
        fireEvent.mouseDown(scrim, { button: 0 });
        fireEvent.mouseUp(scrim, { button: 0 });
        expect(onClose).not.toHaveBeenCalled();
        expect(Helpers_InputGate.isPointerBlocked()).toBe(true);

        // Drag-out from inside dialog onto scrim is ignored.
        fireEvent.pointerDown(content, { button: 0 });
        fireEvent.pointerUp(scrim, { button: 0 });
        fireEvent.click(scrim, { button: 0 });
        expect(onClose).not.toHaveBeenCalled();

        // Clean click closes once.
        fireEvent.pointerDown(scrim, { button: 0 });
        fireEvent.pointerUp(scrim, { button: 0 });
        fireEvent.click(scrim, { button: 0 });
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledWith("close");
    });

    it("unifies compact header/footer chrome across Modal, Drawer, BottomSheet, AdaptiveOverlay, and Panel", () => {
        const origW = window.innerWidth;
        const origH = window.innerHeight;
        const modalRoot = document.getElementById("tw-modal-root")!;
        try {
            // Desktop (1440x900)
            Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });

            const { unmount: uModal } = render(
                <Modal
                    open
                    onClose={() => {}}
                    panelId="ChromeModal"
                    title="Title"
                    description="Desc"
                    headerActions={<Button variant="ghost" size="icon" aria-label="Help">?</Button>}
                    closeButtonLabel="Cerrar"
                    footer={<Button>OK</Button>}
                >
                    <p>Body</p>
                </Modal>,
            );
            const modalDialog = modalRoot.querySelector("[data-panel-id='ChromeModal']") as HTMLElement;
            const modalHeader = modalDialog.querySelector("[data-tw-overlay-header='true']") as HTMLElement;
            const modalFooter = modalDialog.querySelector("[data-tw-overlay-footer='true']") as HTMLElement;
            const modalHelp = within(modalHeader).getByRole("button", { name: "Help" });
            const modalClose = within(modalHeader).getByRole("button", { name: "Cerrar" });
            expect(modalHeader).toHaveClass("px-4", "py-1.5");
            expect(modalFooter).toHaveClass("px-4", "py-1.5");
            expect(modalHelp.nextElementSibling).toBe(modalClose);
            expect(modalClose).toHaveClass("size-8", "min-h-0", "min-w-0", "p-0", "before:-inset-1.5");
            expect(modalHeader).toHaveTextContent("Desc");
            expect(modalDialog).not.toHaveAttribute("data-tw-modal-compact");
            uModal();

            const { unmount: uDrawer } = render(
                <Drawer
                    open
                    onClose={() => {}}
                    panelId="ChromeDrawer"
                    title="Drawer Title"
                    description="Drawer Desc"
                    closeButtonLabel="Cerrar"
                    footer={<Button>OK</Button>}
                >
                    <p>Body</p>
                </Drawer>,
            );
            const drawerDialog = modalRoot.querySelector("[data-panel-id='ChromeDrawer']") as HTMLElement;
            const drawerHeader = drawerDialog.querySelector("[data-tw-overlay-header='true']") as HTMLElement;
            const drawerFooter = drawerDialog.querySelector("[data-tw-overlay-footer='true']") as HTMLElement;
            const drawerClose = within(drawerHeader).getByRole("button", { name: "Cerrar" });
            expect(drawerHeader).toHaveClass("px-4", "py-1.5");
            expect(drawerFooter).toHaveClass("px-4", "py-1.5");
            expect(drawerClose).toHaveClass("size-8", "min-h-0", "min-w-0", "p-0", "before:-inset-1.5");
            expect(drawerHeader).toHaveTextContent("Drawer Desc");
            uDrawer();

            // Mobile portrait (375x812) - no decorative drag handle on BottomSheet
            Object.defineProperty(window, "innerWidth", { value: 375, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 812, configurable: true });

            const { unmount: uSheet } = render(
                <BottomSheet
                    open
                    onClose={() => {}}
                    panelId="ChromeSheet"
                    title="Sheet Title"
                    description="Sheet Desc"
                    closeButtonLabel="关闭"
                    footer={<Button>OK</Button>}
                >
                    <p>Body</p>
                </BottomSheet>,
            );
            const sheetDialog = modalRoot.querySelector("[data-panel-id='ChromeSheet']") as HTMLElement;
            const sheetHeader = sheetDialog.querySelector("[data-tw-overlay-header='true']") as HTMLElement;
            const sheetFooter = sheetDialog.querySelector("[data-tw-overlay-footer='true']") as HTMLElement;
            const sheetClose = within(sheetHeader).getByRole("button", { name: "关闭" });
            expect(sheetHeader).toHaveClass("px-4", "py-1.5");
            expect(sheetFooter).toHaveClass("px-4", "py-1.5");
            expect(sheetClose).toHaveClass("size-8", "min-h-0", "min-w-0", "p-0", "before:-inset-1.5");
            expect(sheetHeader).toHaveTextContent("Sheet Desc");
            expect(sheetDialog.querySelector(".w-10")).toBeNull();
            expect(sheetDialog.firstElementChild).toBe(sheetHeader);
            uSheet();

            // Short landscape (844x390) - compact chrome & data-tw-modal-compact forwarded via AdaptiveOverlay
            Object.defineProperty(window, "innerWidth", { value: 844, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 390, configurable: true });

            const { unmount: uAdaptive } = render(
                <AdaptiveOverlay
                    open
                    onClose={() => {}}
                    panelId="ChromeAdaptive"
                    title="Adaptive Title"
                    description="Adaptive Desc"
                    headerActions={<Button variant="ghost" size="icon" aria-label="Help">?</Button>}
                    closeButtonLabel="Close"
                    className="custom-overlay"
                    bodyClassName="custom-body"
                    footer={<Button>OK</Button>}
                >
                    <p>Body</p>
                </AdaptiveOverlay>,
            );
            const adaptiveDialog = modalRoot.querySelector("[data-panel-id='ChromeAdaptive']") as HTMLElement;
            const adaptiveHeader = adaptiveDialog.querySelector("[data-tw-overlay-header='true']") as HTMLElement;
            const adaptiveFooter = adaptiveDialog.querySelector("[data-tw-overlay-footer='true']") as HTMLElement;
            const adaptiveHelp = within(adaptiveHeader).getByRole("button", { name: "Help" });
            const adaptiveClose = within(adaptiveHeader).getByRole("button", { name: "Close" });
            expect(adaptiveDialog).toHaveAttribute("data-tw-modal-compact", "true");
            expect(adaptiveDialog).toHaveClass("custom-overlay");
            expect(adaptiveHeader).toHaveClass("px-3.5", "py-1");
            expect(adaptiveHeader).toHaveTextContent("Adaptive Desc");
            expect(adaptiveFooter).toHaveClass("px-3.5", "py-1.5");
            expect(adaptiveHelp.nextElementSibling).toBe(adaptiveClose);
            expect(adaptiveClose).toHaveClass("size-7", "min-h-0", "min-w-0", "p-0", "before:-inset-1.5");
            expect(adaptiveDialog.querySelector(".custom-body")).not.toBeNull();
            uAdaptive();

            // Desktop AdaptiveOverlay (drawer variant) forwards description & closeButtonLabel
            Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });
            const { unmount: uAdaptiveDrawer } = render(
                <AdaptiveOverlay
                    open
                    onClose={() => {}}
                    desktopVariant="drawer"
                    panelId="ChromeAdaptiveDrawer"
                    title="AD"
                    description="AD Desc"
                    closeButtonLabel="Cerrar"
                >
                    <p>Body</p>
                </AdaptiveOverlay>,
            );
            const adDialog = modalRoot.querySelector("[data-panel-id='ChromeAdaptiveDrawer']") as HTMLElement;
            const adHeader = adDialog.querySelector("[data-tw-overlay-header='true']") as HTMLElement;
            expect(adHeader).toHaveTextContent("AD Desc");
            expect(within(adHeader).getByRole("button", { name: "Cerrar" })).toHaveClass("size-8");
            uAdaptiveDrawer();

            // Inline Panel compact header/footer
            const { container: panelContainer } = render(
                <Panel header={<span>Header</span>} footer={<Button>Save</Button>}>
                    <span>Content</span>
                </Panel>,
            );
            const panelHeader = panelContainer.querySelector(".border-b") as HTMLElement;
            const panelFooter = panelContainer.querySelector(".border-t") as HTMLElement;
            expect(panelHeader).toHaveClass("min-h-9", "px-3.5", "py-1.5");
            expect(panelFooter).toHaveClass("px-3.5", "py-1.5");
        } finally {
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
        }
    });

    it("keeps blocking Popover mounted on touch touchMove/touchEnd jitter before closing once on click", async () => {
        const onOpenChange = vi.fn();
        render(
            <Popover
                blocking
                onOpenChange={onOpenChange}
                title="Touch Jitter"
                trigger={<Button>Open Jitter</Button>}
            >
                <p>Jitter body</p>
            </Popover>,
        );

        fireEvent.click(screen.getByRole("button", { name: "Open Jitter" }));
        const modalRoot = document.getElementById("tw-modal-root")!;
        const backdrop = modalRoot.querySelector("[data-tw-popover-backdrop='true']") as HTMLElement;
        expect(backdrop).not.toBeNull();
        onOpenChange.mockClear();

        fireEvent.touchStart(backdrop, { touches: [{ clientX: 10, clientY: 10 }] });
        fireEvent.touchMove(backdrop, { touches: [{ clientX: 30, clientY: 10 }] });
        fireEvent.touchEnd(backdrop, { changedTouches: [{ clientX: 30, clientY: 10 }] });
        expect(modalRoot.querySelector("[data-tw-popover-backdrop='true']")).not.toBeNull();
        expect(screen.getByText("Jitter body")).toBeInTheDocument();
        expect(onOpenChange).not.toHaveBeenCalled();

        fireEvent.click(backdrop, { button: 0 });
        await waitFor(() => {
            expect(modalRoot.querySelector("[data-tw-popover-backdrop='true']")).toBeNull();
        });
        expect(onOpenChange).toHaveBeenCalledTimes(1);
        expect(onOpenChange).toHaveBeenLastCalledWith(false);
    });

    it("blocks outside interactions for open Select, ignores trailing trigger click, and closes on backdrop click or apkBack", async () => {
        const onValueChange = vi.fn();
        render(
            <Select
                label="Terrain"
                value="plain"
                onValueChange={onValueChange}
                options={[
                    { value: "plain", label: "Plain" },
                    { value: "woods", label: "Woods" },
                ]}
            />,
        );

        const modalRoot = document.getElementById("tw-modal-root")!;
        const trigger = screen.getByRole("combobox");
        expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).toBeNull();
        expect(Helpers_InputGate.isPointerBlocked()).toBe(false);

        fireEvent.mouseDown(trigger, { button: 0 });
        const backdrop = await waitFor(() => {
            const el = modalRoot.querySelector("[data-tw-select-backdrop='true']") as HTMLElement | null;
            expect(el).not.toBeNull();
            return el!;
        });
        expect(Helpers_InputGate.isPointerBlocked()).toBe(true);
        expect(Keyboard_KbManager.isBlocked()).toBe(true);

        // Trailing synthetic click (detail: 1) without prior backdrop press must NOT dismiss.
        fireEvent.click(backdrop, { button: 0, detail: 1 });
        expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).not.toBeNull();
        expect(Helpers_InputGate.isPointerBlocked()).toBe(true);

        // Pressing on backdrop stays open until click.
        fireEvent.pointerDown(backdrop, { button: 0 });
        fireEvent.mouseDown(backdrop, { button: 0 });
        expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).not.toBeNull();
        expect(Helpers_InputGate.isPointerBlocked()).toBe(true);

        fireEvent.pointerUp(backdrop, { button: 0 });
        fireEvent.mouseUp(backdrop, { button: 0 });
        fireEvent.click(backdrop, { button: 0, detail: 1 });
        await waitFor(() => {
            expect(modalRoot.querySelector("[data-tw-select-backdrop='true']")).toBeNull();
        });
        expect(Helpers_InputGate.isPointerBlocked()).toBe(false);
        expect(Keyboard_KbManager.isBlocked()).toBe(false);

        // Re-open and close via apkBack.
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
        expect(Helpers_InputGate.isPointerBlocked()).toBe(false);
    });
});

describe("Form primitives (Input, NumberInput, Switch, Tabs, Select)", () => {
    it("locks and releases keyboard hotkeys on Input focus/blur", () => {
        render(<Input label="Room Name" />);
        const input = screen.getByLabelText("Room Name");

        expect(Keyboard_KbManager.isBlocked()).toBe(false);
        fireEvent.focus(input);
        expect(Keyboard_KbManager.isBlocked()).toBe(true);
        fireEvent.blur(input);
        expect(Keyboard_KbManager.isBlocked()).toBe(false);
    });

    it("clamps NumberInput values and handles stepper buttons", () => {
        const onChange = vi.fn();
        render(<NumberInput label="Turns" value={10} min={5} max={15} step={5} onValueChange={onChange} />);

        fireEvent.click(screen.getByRole("button", { name: "Increase" }));
        expect(onChange).toHaveBeenCalledWith(15);

        fireEvent.click(screen.getByRole("button", { name: "Decrease" }));
        expect(onChange).toHaveBeenCalledWith(5);

        const input = screen.getByLabelText("Turns");
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: "99" } });
        expect(screen.getByRole("alert")).toHaveTextContent("Range:");
        fireEvent.blur(input);
        expect(onChange).toHaveBeenLastCalledWith(15);
    });

    it("toggles Switch and navigates Tabs", async () => {
        const user = userEvent.setup();
        const onCheckedChange = vi.fn();
        const onTabChange = vi.fn();

        render(
            <div>
                <Switch label="Fog" checked={false} onCheckedChange={onCheckedChange} />
                <Tabs
                    onValueChange={onTabChange}
                    items={[
                        { value: "a", label: "Alpha", tabProps: { "data-custom-tab": "alpha" }, content: <div>Alpha Body</div> },
                        { value: "b", label: "Beta", content: <div>Beta Body</div> },
                    ]}
                />
            </div>,
        );

        await user.click(screen.getByRole("switch", { name: "Fog" }));
        expect(onCheckedChange).toHaveBeenCalledWith(true);

        expect(screen.getByRole("tab", { name: "Alpha" })).toHaveAttribute("data-custom-tab", "alpha");
        expect(screen.getByText("Alpha Body")).toBeInTheDocument();
        await user.click(screen.getByRole("tab", { name: "Beta" }));
        expect(onTabChange).toHaveBeenCalledWith("b");
        expect(screen.getByText("Beta Body")).toBeInTheDocument();
    });

    it("opens Select popup and picks an option", async () => {
        const user = userEvent.setup();
        const onValueChange = vi.fn();
        render(
            <Select
                label="Mode"
                value="std"
                onValueChange={onValueChange}
                options={[
                    { value: "std", label: "Standard" },
                    { value: "fog", label: "Fog of War" },
                ]}
            />,
        );

        await user.click(screen.getByRole("combobox"));
        await user.click(await screen.findByRole("option", { name: "Fog of War" }));
        expect(onValueChange).toHaveBeenCalledWith("fog");
    });

    it("supports Select aria-label, scrim backdrop, custom renderValue, and listbox role", async () => {
        const user = userEvent.setup();
        const onValueChange = vi.fn();
        render(
            <Select
                aria-label="Chapter"
                value={1}
                onValueChange={onValueChange}
                backdropVariant="scrim"
                panelId="CustomChapterSelect"
                renderValue={opt => (
                    <span data-testid="custom-select-value">{`#${opt?.value}: ${String(opt?.textValue ?? "")}`}</span>
                )}
                options={[
                    { value: 1, textValue: "Intro", label: <span>Intro</span> },
                    { value: 2, textValue: "Combat", label: <span>Combat</span> },
                ]}
            />,
        );

        const trigger = screen.getByRole("combobox", { name: "Chapter" });
        expect(within(trigger).getByTestId("custom-select-value")).toHaveTextContent("#1: Intro");

        await user.click(trigger);
        const modalRoot = document.getElementById("tw-modal-root")!;
        const backdrop = await waitFor(() => {
            const el = modalRoot.querySelector("[data-tw-select-backdrop='true']") as HTMLElement | null;
            expect(el).not.toBeNull();
            return el!;
        });
        expect(backdrop).toHaveClass("bg-surface-scrim/60");

        const listbox = screen.getByRole("listbox", { name: "Chapter" });
        await user.click(within(listbox).getByRole("option", { name: "Combat" }));
        expect(onValueChange).toHaveBeenCalledWith(2);
    });

    it("renders Slider with tightened spacing, hit height, horizontal inset, and keyboard updates", () => {
        const onValueChange = vi.fn();
        const onValueCommitted = vi.fn();
        const { container } = render(
            <Slider
                id="test-volume"
                label="Volume"
                value={50}
                min={0}
                max={100}
                step={1}
                formatValue={v => `${v}%`}
                onValueChange={onValueChange}
                onValueCommitted={onValueCommitted}
            />,
        );

        const wrapper = container.firstElementChild as HTMLElement;
        expect(wrapper).toHaveClass("gap-0.5");
        expect(screen.getByText("50%")).toBeInTheDocument();

        const root = screen.getByRole("group");
        expect(root).toHaveClass("px-2");

        const control = container.querySelector("[data-tw-slider-control='true']") as HTMLElement;
        expect(control).not.toBeNull();
        expect(control).toHaveAttribute("data-tw-allow-horizontal-drag", "true");
        expect(control).toHaveClass("h-[var(--tw-slider-hit-height)]");

        const input = screen.getByRole("slider");
        fireEvent.keyDown(input, { key: "ArrowRight" });
        expect(onValueChange).toHaveBeenCalledWith(51);
        expect(onValueCommitted).toHaveBeenCalledWith(51);
    });
});

describe("Domain visual primitives (FactionChip, OnlineIndicator, Toast, SpriteIcon)", () => {
    it("injects --tw-skin-* and --tw-co-force-* CSS variables on FactionChip", () => {
        const { container } = render(
            <div>
                <FactionChip skinId={2} variant="row" active label="Player 2" />
                <FactionChip coForceId={4} variant="badge" label="Force 4" />
                <OnlineIndicator stateId="offline" showLabel label="Offline" />
            </div>,
        );

        const skinEl = container.querySelector("[data-skin-id='2']") as HTMLElement;
        expect(skinEl.style.getPropertyValue("--tw-skin-primary")).toBe("#0A96BA");

        const coEl = container.querySelector("[data-co-force-id='4']") as HTMLElement;
        expect(coEl.style.getPropertyValue("--tw-co-force-primary")).toBe("#33BF6B");

        expect(container.querySelector("[data-online-state='offline']")).toHaveTextContent("Offline");
    });

    it("preserves FactionChip row borderLeftColor across active true/false toggles without shorthand clobbering", () => {
        const { container, rerender } = render(
            <FactionChip skinId={2} variant="row" active label="Player 2" />,
        );
        const rowEl = container.querySelector("[data-skin-id='2']") as HTMLElement;
        expect(rowEl.style.borderLeftColor).toBe("var(--tw-skin-primary)");
        expect(rowEl.style.borderTopColor).toBe("var(--tw-skin-border)");
        expect(rowEl.style.borderRightColor).toBe("var(--tw-skin-border)");
        expect(rowEl.style.borderBottomColor).toBe("var(--tw-skin-border)");

        rerender(<FactionChip skinId={2} variant="row" active={false} label="Player 2" />);
        expect(rowEl.style.borderLeftColor).toBe("var(--tw-skin-primary)");
        expect(rowEl.style.borderTopColor).toBe("");
        expect(rowEl.style.borderRightColor).toBe("");
        expect(rowEl.style.borderBottomColor).toBe("");
    });

    it("renders and dismisses Toasts via ToastViewport", () => {
        render(<ToastViewport />);
        let toastId = "";
        act(() => {
            toastId = showToast("Saved successfully", { variant: "success", durationMs: 0 });
        });
        expect(toastId.length).toBeGreaterThan(0);
        expect(screen.getByText("Saved successfully")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
        expect(screen.queryByText("Saved successfully")).not.toBeInTheDocument();
    });

    it("renders SpriteIcon pixelated for standard board sprites and smooth for standalone images", async () => {
        VisualAssets_SpriteManifest.setAssetTransport({
            resolveAssetUrl: vpath => `/mock/${vpath}`,
            fetchJson: async <T,>(url: string): Promise<T | null> => {
                if (url.endsWith("default.res.json")) {
                    return {
                        resources: [
                            { name: "bg_sample", type: "image", url: "assets/bg_sample.png" },
                            {
                                name: "unit_res01_ver01_json",
                                type: "sheet",
                                url: "assets/unit.json",
                                subkeys: "unit_res01_ver01_type00_state00_act00_skin01_frame00",
                            },
                        ],
                    } as T;
                }
                if (url.endsWith("unit.json")) {
                    return {
                        file: "unit.png",
                        meta: { sheetsize: "256x256" },
                        frames: {
                            unit_res01_ver01_type00_state00_act00_skin01_frame00: {
                                x: 0,
                                y: 0,
                                w: 24,
                                h: 24,
                                offX: 0,
                                offY: 0,
                                sourceW: 24,
                                sourceH: 24,
                            },
                        },
                    } as T;
                }
                return null;
            },
        });

        const { container } = render(
            <div>
                <SpriteIcon spriteKey="unit_res01_ver01_type00_state00_act00_skin01_frame00" width={48} height={48} />
                <SpriteIcon spriteKey="bg_sample" width={64} height={32} />
            </div>,
        );

        await waitFor(() => {
            const unitEl = container.querySelector("[data-sprite-key='unit_res01_ver01_type00_state00_act00_skin01_frame00']");
            expect(unitEl).toHaveAttribute("data-sprite-state", "loaded");
            expect(unitEl).toHaveAttribute("data-pixelated", "true");
        });

        const imgEl = container.querySelector("img[data-sprite-key='bg_sample']") as HTMLImageElement;
        expect(imgEl).not.toBeNull();
        expect(imgEl.style.imageRendering).toBe("auto");
    });
});
