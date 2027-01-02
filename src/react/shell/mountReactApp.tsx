import { StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
    AppSessions_ActiveWarStore,
    AppSessions_AppCore,
    AppSessions_AuthController,
    AppSessions_AuthUserStore,
    AppSessions_BlockStore,
    AppSessions_NavigationBackController,
    AppSessions_NavigationStore,
    AppSessions_NetworkStore,
    AppSessions_WarHudStore,
    Broadcasts_Store,
    Helpers_GameFlow,
    Helpers_InputGate,
    Keyboard_KbManager,
    Lang_Utils,
    Lobby_BadgeStore,
    Stages_DomHost,
    UiBridges_AppUiBridge,
    UiBridges_BoardCameraBridge,
    UiBridges_BoardViewFactory,
    UiBridges_CanvasSurfaceBridge,
    UiBridges_LegacyRuntime,
    UiBridges_MapPreviewBridge,
    UiBridges_PanelOverrideRegistry,
    UiBridges_WarUiBridge,
} from "../../internal.ts";
import "../styles/base.css";
import {
    installAppGlobalPanelOverrides,
    installReactAppUiBridge,
    installReactWarUiBridge,
    reactAppUiBridge,
    reactWarDialogsBridge,
    reactWarUiBridge,
} from "../bridge/index.ts";
import { installChatSlice } from "../features/chat/index.ts";
import { installLobbySlice } from "../features/lobby/index.ts";
import { installLoginSlice } from "../features/login/index.ts";
import { installProfileSlice } from "../features/profile/index.ts";
import { installSettingsSlice } from "../features/settings/index.ts";
import { ReactAppRoot } from "./ReactAppRoot.tsx";
import { installWarDialogsSlice } from "./warDialogsRegistration.ts";
import { installWarHudSlice } from "./warHudRegistration.ts";

const HTTP_BOOTSTRAP_TIMEOUT_MS = 800;

let _mountedRoot: Root | null = null;
let _mountedContainer: HTMLElement | null = null;
let _isRuntimeWired = false;
let _uninstallLazyFallback: (() => void) | null = null;
let _uninstallBridge: (() => void) | null = null;
let _uninstallOverrides: (() => void) | null = null;
let _uninstallLoginSlice: (() => void) | null = null;
let _uninstallLobbySlice: (() => void) | null = null;
let _uninstallSettingsSlice: (() => void) | null = null;
let _uninstallChatSlice: (() => void) | null = null;
let _uninstallProfileSlice: (() => void) | null = null;
let _uninstallWarHudSlice: (() => void) | null = null;
let _uninstallWarDialogsSlice: (() => void) | null = null;
let _uninstallWarUiBridge: (() => void) | null = null;
let _uninstallHybridSync: (() => void) | null = null;
let _previousPreferredAdapterMode: UiBridges_BoardViewFactory.PreferredScreenAdapterMode | null = null;

interface DevReactShellHandle {
    readonly ActiveWarStore: typeof AppSessions_ActiveWarStore;
    readonly AppUiBridge: typeof UiBridges_AppUiBridge;
    readonly AuthController: typeof AppSessions_AuthController;
    readonly AuthUserStore: typeof AppSessions_AuthUserStore;
    readonly BlockStore: typeof AppSessions_BlockStore;
    readonly BoardCameraBridge: typeof UiBridges_BoardCameraBridge;
    readonly BroadcastsStore: typeof Broadcasts_Store;
    readonly CanvasSurfaceBridge: typeof UiBridges_CanvasSurfaceBridge;
    readonly GameFlow: typeof Helpers_GameFlow;
    readonly InputGate: typeof Helpers_InputGate;
    readonly KeyboardManager: typeof Keyboard_KbManager;
    readonly LangUtils: typeof Lang_Utils;
    readonly LobbyBadgeStore: typeof Lobby_BadgeStore;
    readonly MapPreviewBridge: typeof UiBridges_MapPreviewBridge;
    readonly NavigationBackController: typeof AppSessions_NavigationBackController;
    readonly NavigationStore: typeof AppSessions_NavigationStore;
    readonly NetworkStore: typeof AppSessions_NetworkStore;
    readonly PanelOverrideRegistry: typeof UiBridges_PanelOverrideRegistry;
    readonly WarHudStore: typeof AppSessions_WarHudStore;
    readonly WarUiBridge: typeof UiBridges_WarUiBridge;
    readonly DomHost: typeof Stages_DomHost;
    readonly reactAppUiBridge: typeof reactAppUiBridge;
    readonly reactWarDialogsBridge: typeof reactWarDialogsBridge;
    readonly reactWarUiBridge: typeof reactWarUiBridge;
}

function _attachDevHandleIfDev(): void {
    if ((typeof import.meta.env !== "undefined") && import.meta.env.DEV && (typeof window !== "undefined")) {
        const handle: DevReactShellHandle = {
            ActiveWarStore: AppSessions_ActiveWarStore,
            AppUiBridge: UiBridges_AppUiBridge,
            AuthController: AppSessions_AuthController,
            AuthUserStore: AppSessions_AuthUserStore,
            BlockStore: AppSessions_BlockStore,
            BoardCameraBridge: UiBridges_BoardCameraBridge,
            BroadcastsStore: Broadcasts_Store,
            CanvasSurfaceBridge: UiBridges_CanvasSurfaceBridge,
            GameFlow: Helpers_GameFlow,
            InputGate: Helpers_InputGate,
            KeyboardManager: Keyboard_KbManager,
            LangUtils: Lang_Utils,
            LobbyBadgeStore: Lobby_BadgeStore,
            MapPreviewBridge: UiBridges_MapPreviewBridge,
            NavigationBackController: AppSessions_NavigationBackController,
            NavigationStore: AppSessions_NavigationStore,
            NetworkStore: AppSessions_NetworkStore,
            PanelOverrideRegistry: UiBridges_PanelOverrideRegistry,
            WarHudStore: AppSessions_WarHudStore,
            WarUiBridge: UiBridges_WarUiBridge,
            DomHost: Stages_DomHost,
            reactAppUiBridge,
            reactWarDialogsBridge,
            reactWarUiBridge,
        };
        (window as unknown as Record<string, unknown>).__TW_REACT_SHELL_DEV__ = handle;
    }
}

export function resetReactAppMountForTest(): void {
    _mountedRoot?.unmount();
    _mountedRoot = null;
    _mountedContainer = null;

    _uninstallHybridSync?.();
    _uninstallHybridSync = null;
    _uninstallWarUiBridge?.();
    _uninstallWarUiBridge = null;
    _uninstallWarDialogsSlice?.();
    _uninstallWarDialogsSlice = null;
    _uninstallWarHudSlice?.();
    _uninstallWarHudSlice = null;
    _uninstallProfileSlice?.();
    _uninstallProfileSlice = null;
    _uninstallChatSlice?.();
    _uninstallChatSlice = null;
    _uninstallSettingsSlice?.();
    _uninstallSettingsSlice = null;
    _uninstallLobbySlice?.();
    _uninstallLobbySlice = null;
    _uninstallLoginSlice?.();
    _uninstallLoginSlice = null;
    _uninstallOverrides?.();
    _uninstallOverrides = null;
    _uninstallBridge?.();
    _uninstallBridge = null;
    _uninstallLazyFallback?.();
    _uninstallLazyFallback = null;

    if (_previousPreferredAdapterMode != null) {
        UiBridges_BoardViewFactory.setPreferredScreenAdapterMode(_previousPreferredAdapterMode);
        _previousPreferredAdapterMode = null;
    } else {
        UiBridges_BoardViewFactory.setPreferredScreenAdapterMode("legacyScaled");
    }

    _isRuntimeWired = false;
}

export async function startReactApp(): Promise<void> {
    if (!Stages_DomHost.isInstalled()) {
        Stages_DomHost.install({ enableWebGlFallbackOverlay: false });
    } else {
        Stages_DomHost.setWebGlFallbackOverlayEnabled(false);
    }

    const uiRoot = Stages_DomHost.getUiRoot();
    if (uiRoot == null) {
        throw new Error("ReactApp: missing #tw-ui-root container.");
    }

    try {
        if (!_isRuntimeWired) {
            _previousPreferredAdapterMode = UiBridges_BoardViewFactory.getPreferredScreenAdapterMode();
            UiBridges_BoardViewFactory.setPreferredScreenAdapterMode("viewport");
            Stages_DomHost.applyCanvasVisibility(false);
            _uninstallLazyFallback = UiBridges_LegacyRuntime.installLazyBridgeFallback();
            _uninstallBridge = installReactAppUiBridge(reactAppUiBridge);
            _uninstallOverrides = installAppGlobalPanelOverrides(reactAppUiBridge);
            _uninstallLoginSlice = installLoginSlice();
            _uninstallLobbySlice = installLobbySlice();
            _uninstallSettingsSlice = installSettingsSlice();
            _uninstallChatSlice = installChatSlice();
            _uninstallProfileSlice = installProfileSlice();
            _uninstallWarHudSlice = installWarHudSlice(reactWarUiBridge);
            _uninstallWarDialogsSlice = installWarDialogsSlice(reactWarDialogsBridge);
            _uninstallWarUiBridge = installReactWarUiBridge(reactWarUiBridge);
        }

        if ((_mountedRoot == null) || (_mountedContainer !== uiRoot)) {
            _mountedRoot?.unmount();
            _mountedContainer = uiRoot;
            _mountedRoot = createRoot(uiRoot);
        }

        _mountedRoot.render(
            <StrictMode>
                <ReactAppRoot manageRuntimeLifecycle={false} />
            </StrictMode>,
        );

        if (!_isRuntimeWired) {
            _uninstallHybridSync = UiBridges_LegacyRuntime.installHybridSceneSync();
            _attachDevHandleIfDev();
            _isRuntimeWired = true;
        }
    } catch (error) {
        if (!_isRuntimeWired) {
            resetReactAppMountForTest();
        }
        throw error;
    }

    let didLangTextFail = false;
    await AppSessions_AppCore.bootstrap({
        requireUiReadyForLobby: false,
        awaitHttpBootstrapTimeoutMs: HTTP_BOOTSTRAP_TIMEOUT_MS,
        onLangTextError: error => {
            didLangTextFail = true;
            console.error("Failed to load CommonText.", error);
            const didRender = Stages_DomHost.showLoadingReloadRetry("Failed to load language resources. Please retry.");
            if (!didRender) {
                throw error;
            }
        },
        onBeforeFirstLoginScene: () => {
            Stages_DomHost.dismissLoadingOverlay();
        },
    });

    if (didLangTextFail) {
        return;
    }
}
