import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
    BottomSheet,
    Drawer,
    FactionChip,
    Input,
    Modal,
    NumberInput,
    OnlineIndicator,
    Select,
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
                        { value: "a", label: "Alpha", content: <div>Alpha Body</div> },
                        { value: "b", label: "Beta", content: <div>Beta Body</div> },
                    ]}
                />
            </div>,
        );

        await user.click(screen.getByRole("switch", { name: "Fog" }));
        expect(onCheckedChange).toHaveBeenCalledWith(true);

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
