import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import {
    AppSessions_NavigationBackController,
    AppSessions_NavigationStore,
    Helpers_InputGate,
    Keyboard_KbManager,
    VisualAssets_SpriteManifest,
} from "../../src/internal.ts";
import { clearToasts } from "../../src/react/primitives/Toast.tsx";

if (typeof globalThis.ResizeObserver === "undefined") {
    class MockResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
    }
    globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
}

if (typeof window !== "undefined" && typeof window.matchMedia !== "function") {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
    }));
}

function _ensureDomContainer(id: string): HTMLDivElement {
    let el = document.getElementById(id) as HTMLDivElement | null;
    if (el == null) {
        el = document.createElement("div");
        el.id = id;
        document.body.appendChild(el);
    }
    return el;
}

beforeEach(() => {
    _ensureDomContainer("tw-ui-root");
    _ensureDomContainer("tw-modal-root");
});

afterEach(() => {
    cleanup();
    clearToasts();
    AppSessions_NavigationBackController.resetForTest();
    AppSessions_NavigationStore.resetForTest();
    Helpers_InputGate.resetForTest();
    Keyboard_KbManager.resetForTest();
    VisualAssets_SpriteManifest.resetForTest();
});
