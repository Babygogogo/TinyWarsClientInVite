import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import {
    AppSessions_AuthUserStore,
    AppSessions_BlockStore,
    AppSessions_LangStore,
    AppSessions_NavigationBackController,
    AppSessions_NavigationOverlayCoordinator,
    AppSessions_NavigationStore,
    AppSessions_NetworkStore,
    Broadcasts_Store,
    Chat_Provider,
    Chat_Store,
    Helpers_InputGate,
    Helpers_NoSleep,
    Keyboard_KbManager,
    Lang_CommonText,
    Lang_Utils,
    Stages_DomHost,
    UiBridges_AppUiBridge,
    UiBridges_CanvasSurfaceBridge,
    UiBridges_LegacyRuntime,
    UiBridges_MapPreviewBridge,
    UiBridges_PanelOverrideRegistry,
    UiBridges_WarUiBridge,
    VisualAssets_SpriteManifest,
} from "../../src/internal.ts";
import { resetReactAppUiBridgeForTest } from "../../src/react/bridge/ReactAppUiBridge.ts";
import { resetReactWarUiBridgeForTest } from "../../src/react/bridge/ReactWarUiBridge.ts";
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
    resetReactAppUiBridgeForTest();
    resetReactWarUiBridgeForTest();
    AppSessions_NavigationOverlayCoordinator.resetForTest();
    AppSessions_NavigationBackController.resetForTest();
    AppSessions_NavigationStore.resetForTest();
    AppSessions_BlockStore.resetForTest();
    AppSessions_AuthUserStore.reset();
    AppSessions_NetworkStore.reset();
    AppSessions_LangStore.reset();
    Lang_Utils.resetForTest();
    Lang_CommonText.resetForTest();
    Broadcasts_Store.resetForTest();
    Chat_Store.reset(true);
    Chat_Provider.resetRefreshCooldown();
    UiBridges_AppUiBridge.resetHandler();
    UiBridges_WarUiBridge.resetHandler();
    UiBridges_MapPreviewBridge.resetForTest();
    UiBridges_CanvasSurfaceBridge.resetForTest();
    UiBridges_PanelOverrideRegistry.resetForTest();
    UiBridges_LegacyRuntime.resetForTest();
    Stages_DomHost.resetForTest();
    Helpers_InputGate.resetForTest();
    Helpers_NoSleep.resetForTest();
    Keyboard_KbManager.resetForTest();
    VisualAssets_SpriteManifest.resetForTest();
});
