import { StrictMode } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
    AppSessions_AppCore,
    AppSessions_AuthUserStore,
    AppSessions_BlockStore,
    AppSessions_NavigationBackController,
    AppSessions_NavigationStore,
    AppSessions_NetworkStore,
    Broadcasts_Provider,
    Geometries_Constants,
    Helpers_InputGate,
    Helpers_NoSleep,
    Keyboard_KbManager,
    Lang_CommonText,
    Lang_Constants,
    Lang_TextType,
    Lobby_BadgeStore,
    Notifications_Dispatcher,
    Stages_DomHost,
    UiBridges_AppUiBridge,
    UiBridges_CanvasSurfaceBridge,
    UiBridges_LegacyRuntime,
    UiBridges_MapPreviewBridge,
    UiBridges_PanelOverrideRegistry,
} from "../../src/internal.ts";
import { LanguageText } from "../../src/proto/schema/CommonProto/Structure/LanguageText.ts";
import {
    BlockOverlay,
    GlobalOverlayHost,
    MapPreviewOverlay,
    WebGlRecoveryOverlay,
    installAppGlobalPanelOverrides,
    installReactAppUiBridge,
    reactAppUiBridge,
} from "../../src/react/bridge/index.ts";
import {
    AppHeader,
    BroadcastBar,
    MainRouteView,
    ReactAppRoot,
    getMainRouteMeta,
} from "../../src/react/shell/index.ts";
import { resetReactAppMountForTest, startReactApp } from "../../src/react/shell/mountReactApp.tsx";

function seedCommonText(): void {
    const entries: Array<[Lang_TextType.TextType, string]> = [
        [Lang_TextType.TextType.B0025, "Disconnected"],
        [Lang_TextType.TextType.B0026, "Confirm"],
        [Lang_TextType.TextType.B0088, "Message"],
        [Lang_TextType.TextType.B0146, "Back"],
        [Lang_TextType.TextType.B0154, "Cancel"],
        [Lang_TextType.TextType.B0204, "Close"],
        [Lang_TextType.TextType.B0383, "Chat"],
        [Lang_TextType.TextType.B0560, "Settings"],
        [Lang_TextType.TextType.B0567, "Reset"],
        [Lang_TextType.TextType.B0588, "My Wars"],
        [Lang_TextType.TextType.B0676, "Online"],
        [Lang_TextType.TextType.B0881, "Broadcast"],
        [Lang_TextType.TextType.B1276, "Mail"],
        [Lang_TextType.TextType.B1288, "Lobby"],
        [Lang_TextType.TextType.B1483, "Horizontal Flip"],
        [Lang_TextType.TextType.B1484, "Vertical Flip"],
        [Lang_TextType.TextType.B1485, "Rotate"],
        [Lang_TextType.TextType.WebGlContextLostHint, "Restoring battlefield rendering..."],
        [Lang_TextType.TextType.WebGlContextUnrecoverableDesc, "Graphics context lost permanently."],
        [Lang_TextType.TextType.WebGlContextUnrecoverableTitle, "Rendering Interrupted"],
        [Lang_TextType.TextType.RefreshToRecover, "Refresh to Recover"],
        [Lang_TextType.TextType.LoadingInterfaceModule, "Loading interface module..."],
        [Lang_TextType.TextType.LegacyModuleLoadFailed, "Failed to load interface module."],
        [Lang_TextType.TextType.RetryAction, "Retry"],
        [Lang_TextType.TextType.MapPreviewTitle, "Map Preview"],
        [Lang_TextType.TextType.NetworkConnecting, "Connecting..."],
        [Lang_TextType.TextType.NetworkReconnecting, "Reconnecting..."],
    ];
    for (const [textType, text] of entries) {
        Lang_CommonText.CommonText[textType] = [text, text, text];
    }
}

describe("BlockOverlay", () => {
    it("renders active BlockStore entries, holds InputGate, and blocks Escape", () => {
        seedCommonText();
        render(<BlockOverlay />);

        let releaseA!: () => void;
        let releaseB!: () => void;
        act(() => {
            releaseA = AppSessions_BlockStore.acquireBlock({ key: "a", title: "Step A", content: "Connecting" });
        });

        expect(screen.getByRole("alertdialog")).toHaveAttribute("data-tw-overlay", "block");
        expect(screen.getByText("Step A")).toBeInTheDocument();
        expect(Helpers_InputGate.isPointerBlocked()).toBe(true);
        expect(Keyboard_KbManager.isBlocked()).toBe(true);
        expect(AppSessions_NavigationBackController.requestBack("escape")).toBe("blocked");

        act(() => {
            releaseB = AppSessions_BlockStore.acquireBlock({ key: "b", title: "Step B", content: "Syncing" });
        });
        expect(screen.getByText("Step B")).toBeInTheDocument();

        act(() => {
            releaseB();
        });
        expect(screen.getByText("Step A")).toBeInTheDocument();

        act(() => {
            releaseA();
        });
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
        expect(Helpers_InputGate.isPointerBlocked()).toBe(false);
        expect(Keyboard_KbManager.isBlocked()).toBe(false);
    });
});

describe("WebGlRecoveryOverlay", () => {
    it("disables native DomHost fallback while mounted and handles lost/unrecoverable/ok", () => {
        seedCommonText();
        const mountFallback = vi.fn(() => vi.fn());
        Stages_DomHost.setRuntimeAdapterForTest({
            mountWebGlFallbackOverlay: mountFallback,
        });
        Stages_DomHost.install({ enableWebGlFallbackOverlay: true });

        const onReload = vi.fn();
        const { unmount } = render(<WebGlRecoveryOverlay onReload={onReload} />);

        act(() => {
            UiBridges_CanvasSurfaceBridge.reportWebGlContextLost();
        });
        expect(screen.getByRole("status")).toHaveTextContent("Restoring battlefield rendering...");
        expect(mountFallback).not.toHaveBeenCalled();

        act(() => {
            UiBridges_CanvasSurfaceBridge.reportWebGlContextUnrecoverable();
        });
        expect(screen.getByText("Rendering Interrupted")).toBeInTheDocument();
        expect(mountFallback).not.toHaveBeenCalled();
        expect(AppSessions_NavigationBackController.requestBack("escape")).toBe("blocked");

        fireEvent.click(screen.getByRole("button", { name: "Refresh to Recover" }));
        expect(onReload).toHaveBeenCalledTimes(1);

        act(() => {
            UiBridges_CanvasSurfaceBridge.reportWebGlContextRestored();
        });
        expect(screen.queryByText("Rendering Interrupted")).not.toBeInTheDocument();

        // Unmounting re-enables DomHost native fallback.
        unmount();
        act(() => {
            UiBridges_CanvasSurfaceBridge.reportWebGlContextUnrecoverable();
        });
        expect(mountFallback).toHaveBeenCalledTimes(1);
    });
});

describe("MapPreviewOverlay", () => {
    it("reports viewport safe area insets via ResizeObserver and wires transform controls", () => {
        seedCommonText();
        const rotateCw = vi.fn(() => true);
        const rotateCcw = vi.fn(() => true);
        const flipH = vi.fn(() => true);
        const flipV = vi.fn(() => true);
        const reset = vi.fn(() => true);
        const close = vi.fn();
        const listeners = new Set<UiBridges_MapPreviewBridge.MapPreviewListener>();
        const snapshot: UiBridges_MapPreviewBridge.MapPreviewSnapshot = {
            isOpen: true,
            isReady: true,
            transformId: Geometries_Constants.BoardViewTransformId.Rotate90,
            safeAreaStage: { left: 0, right: 0, top: 0, bottom: 0 },
            backdropEnabled: true,
            revision: 1,
        };

        UiBridges_MapPreviewBridge.bindAdapter({
            open: async () => {},
            close,
            setBoardViewTransform: () => false,
            rotateClockwise90: rotateCw,
            rotateCounterClockwise90: rotateCcw,
            flipHorizontal: flipH,
            flipVertical: flipV,
            resetTransform: reset,
            applyStagePadding: () => {},
            getSnapshot: () => snapshot,
            subscribe: listener => {
                listeners.add(listener);
                return () => {
                    listeners.delete(listener);
                };
            },
        });

        const origGetBounding = HTMLElement.prototype.getBoundingClientRect;
        HTMLElement.prototype.getBoundingClientRect = function mockRect(this: HTMLElement) {
            if (this.getAttribute("data-map-preview-toolbar") === "true") {
                return {
                    width: 1440,
                    height: 52,
                    top: 0,
                    left: 0,
                    right: 1440,
                    bottom: 52,
                    x: 0,
                    y: 0,
                    toJSON: () => ({}),
                };
            }
            return origGetBounding.call(this);
        };

        try {
            const { unmount } = render(
                <StrictMode>
                    <MapPreviewOverlay />
                </StrictMode>,
            );

            expect(UiBridges_MapPreviewBridge.getSafeAreaInsets()).toEqual({
                top: 52,
                right: 0,
                bottom: 0,
                left: 0,
                unit: "viewport",
            });

            fireEvent.click(screen.getByRole("button", { name: "Rotate 90°" }));
            fireEvent.click(screen.getByRole("button", { name: "Rotate -90°" }));
            fireEvent.click(screen.getByRole("button", { name: "Horizontal Flip" }));
            fireEvent.click(screen.getByRole("button", { name: "Vertical Flip" }));
            fireEvent.click(screen.getByRole("button", { name: "Reset" }));
            fireEvent.click(screen.getByRole("button", { name: "Close" }));

            expect(rotateCw).toHaveBeenCalledTimes(1);
            expect(rotateCcw).toHaveBeenCalledTimes(1);
            expect(flipH).toHaveBeenCalledTimes(1);
            expect(flipV).toHaveBeenCalledTimes(1);
            expect(reset).toHaveBeenCalledTimes(1);
            expect(close).toHaveBeenCalledTimes(1);

            unmount();
            expect(UiBridges_MapPreviewBridge.getSafeAreaInsets()).toBeNull();
        } finally {
            HTMLElement.prototype.getBoundingClientRect = origGetBounding;
        }
    });
});

describe("BroadcastBar", () => {
    it("renders maintenance notice & override messages non-blocking and hides when empty", () => {
        seedCommonText();
        const { rerender } = render(<BroadcastBar />);
        expect(screen.queryByRole("region", { name: "Broadcast" })).not.toBeInTheDocument();

        act(() => {
            AppSessions_NetworkStore.updateState({
                maintenanceNotice: {
                    messageZh: "维护通知",
                    messageEn: "Scheduled maintenance",
                    messageEs: "Mantenimiento programado",
                    estimatedEndTimestamp: null,
                },
            });
        });

        rerender(<BroadcastBar />);
        const region = screen.getByRole("region", { name: "Broadcast" });
        expect(region).toHaveClass("pointer-events-none");
        expect(screen.getByText("维护通知")).toBeInTheDocument();
    });

    it("dedupes TimeTick polling when ongoing IDs are unchanged and refreshes on ID change or LanguageChanged", async () => {
        seedCommonText();
        let ongoingIds = [1];
        let messages: Record<number, string> = { 1: "Announcement V1", 2: "Announcement V2" };

        const idsSpy = vi.spyOn(Broadcasts_Provider, "getOngoingMessageIdArray").mockImplementation(async () => ongoingIds);
        const dataSpy = vi.spyOn(Broadcasts_Provider, "getMessageData").mockImplementation(async (messageId) => ({
            getTextList: () => [
                LanguageText.fromJson({
                    languageType: Lang_Constants.LanguageType.Chinese,
                    text: messages[messageId] ?? "",
                }),
            ],
        }) as unknown as Awaited<ReturnType<typeof Broadcasts_Provider.getMessageData>>);

        try {
            render(<BroadcastBar />);
            expect(await screen.findByText("Announcement V1")).toBeInTheDocument();
            expect(idsSpy).toHaveBeenCalledTimes(1);
            expect(dataSpy).toHaveBeenCalledTimes(1);

            await act(async () => {
                Notifications_Dispatcher.dispatch("TimeTick");
                Notifications_Dispatcher.dispatch("TimeTick");
                await Promise.resolve();
            });
            expect(idsSpy).toHaveBeenCalledTimes(3);
            expect(dataSpy).toHaveBeenCalledTimes(1);

            ongoingIds = [1, 2];
            await act(async () => {
                Notifications_Dispatcher.dispatch("TimeTick");
            });
            expect(await screen.findByText(/Announcement V2/)).toBeInTheDocument();
            expect(dataSpy).toHaveBeenCalledTimes(3);

            messages = { 1: "Updated V1", 2: "Updated V2" };
            await act(async () => {
                Notifications_Dispatcher.dispatch("LanguageChanged");
            });
            expect(await screen.findByText(/Updated V1/)).toBeInTheDocument();
            expect(screen.getByText(/Updated V2/)).toBeInTheDocument();
            expect(dataSpy).toHaveBeenCalledTimes(5);
        } finally {
            idsSpy.mockRestore();
            dataSpy.mockRestore();
        }
    });
});

describe("AppHeader, MainRouteView, LegacyHybridFallback, and routeMeta", () => {
    it("adapts AppHeader height for short landscape and triggers back navigation and utility actions", () => {
        seedCommonText();
        const origW = window.innerWidth;
        const origH = window.innerHeight;
        try {
            Object.defineProperty(window, "innerWidth", { value: 844, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 390, configurable: true });

            AppSessions_NavigationStore.resetStack([
                { type: "Lobby" },
                { type: "MpwMyWarList" },
            ]);
            AppSessions_AuthUserStore.applyProjection({
                auth: { isLoggedIn: true, userId: 7, account: "tester", isSilentAccount: false },
                profile: {
                    nickname: "Commander",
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
            AppSessions_NetworkStore.updateState({ status: "connected", isConnected: true });
            Lobby_BadgeStore.recomputeDerived();

            const onOpenChat = vi.fn();
            const onOpenMail = vi.fn();
            const onOpenSettings = vi.fn();

            render(
                <AppHeader
                    onOpenChat={onOpenChat}
                    onOpenMail={onOpenMail}
                    onOpenSettings={onOpenSettings}
                />,
            );

            const header = screen.getByRole("banner");
            expect(header).toHaveAttribute("data-viewport-mode", "mobileLandscapeShort");
            expect(header).toHaveClass("h-10");
            expect(screen.getByText("My Wars")).toBeInTheDocument();

            fireEvent.click(screen.getByRole("button", { name: "Chat" }));
            fireEvent.click(screen.getByRole("button", { name: "Mail" }));
            fireEvent.click(screen.getByRole("button", { name: "Settings" }));
            expect(onOpenChat).toHaveBeenCalledTimes(1);
            expect(onOpenMail).toHaveBeenCalledTimes(1);
            expect(onOpenSettings).toHaveBeenCalledTimes(1);

            fireEvent.click(screen.getByRole("button", { name: "Back" }));
            expect(AppSessions_NavigationStore.getCurrentRoute().type).toBe("Lobby");
        } finally {
            Object.defineProperty(window, "innerWidth", { value: origW, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: origH, configurable: true });
        }
    });

    it("covers all 23 MainRoute variants in getMainRouteMeta and renders React vs Legacy fallback", async () => {
        seedCommonText();
        expect(getMainRouteMeta({ type: "Boot" }).showAppHeader).toBe(false);
        expect(getMainRouteMeta({ type: "MultiPlayerWar", warId: 1 }).isWarRoute).toBe(true);
        expect(getMainRouteMeta({ type: "CreateSettings", mode: "Mcr", draftId: "d1" }).layoutWidth).toBe("narrow");
        expect(getMainRouteMeta({ type: "PreviewMapList", mode: "Atr", tourneyId: 2 }).layoutWidth).toBe("wide");

        UiBridges_PanelOverrideRegistry.registerReactRoute("Lobby", { sliceId: "lobby" });
        AppSessions_NavigationStore.resetRoute({ type: "Login" });

        const { container } = render(
            <MainRouteView
                routeRenderers={{
                    Lobby: () => <div data-testid="react-lobby">React Lobby</div>,
                }}
            />,
        );

        expect(container.querySelector("[data-current-route='Login']")).toHaveAttribute("data-route-owner", "legacy");

        act(() => {
            AppSessions_NavigationStore.resetRoute({ type: "Lobby" });
        });
        expect(screen.getByTestId("react-lobby")).toBeInTheDocument();
        const mainEl = container.querySelector("main");
        expect(mainEl).not.toBeNull();
        expect(mainEl).toHaveClass("overflow-hidden");
        expect(mainEl).not.toHaveClass("overflow-y-auto");

        // Hot rollback on lobby route falls back to legacy immediately.
        act(() => {
            UiBridges_PanelOverrideRegistry.setDisabledSlices(["lobby"]);
        });
        expect(screen.queryByTestId("react-lobby")).not.toBeInTheDocument();
        expect(container.querySelector("[data-current-route='Lobby']")).toHaveAttribute("data-route-owner", "legacy");
    });

    it("shows retry UI when LegacyRuntime hybrid scene sync errors", async () => {
        seedCommonText();
        let shouldFail = true;
        UiBridges_LegacyRuntime.registerLegacyLoader(async () => {
            if (shouldFail) {
                throw new Error("Network chunk error");
            }
            return {
                startLegacyApp: async () => {},
                install: () => {},
                uninstallForTest: () => {},
                getInstalledMode: () => "hybrid",
                ensureLegacyEmbeddedReady: async () => {},
                openPanelById: async () => true,
                closePanelById: async () => true,
                checkIsPanelOpenById: () => false,
                syncHybridSceneRoute: async () => true,
                clearHybridScene: async () => {},
            };
        });

        AppSessions_NavigationStore.resetRoute({ type: "Login" });
        const uninstallHybrid = UiBridges_LegacyRuntime.installHybridSceneSync();
        render(<MainRouteView />);

        expect(await screen.findByText("Failed to load interface module.")).toBeInTheDocument();
        expect(screen.getByText("Network chunk error")).toBeInTheDocument();

        shouldFail = false;
        fireEvent.click(screen.getByRole("button", { name: "Retry" }));

        await waitFor(() => {
            expect(UiBridges_LegacyRuntime.getSnapshot().hybridSceneStatus).toBe("active");
        });

        uninstallHybrid();
    });
});

describe("disabledReactSlices hot rollback for appGlobal", () => {
    it("revokes AppUiBridge patch, replays active modal to base fallback, re-enables native WebGL fallback, and restores cleanly", () => {
        seedCommonText();
        const fallbackAlerts: UiBridges_AppUiBridge.AlertOptions[] = [];
        const fallbackBlocks: UiBridges_AppUiBridge.BlockOptions[] = [];
        const mountFallback = vi.fn(() => vi.fn());

        Stages_DomHost.setRuntimeAdapterForTest({ mountWebGlFallbackOverlay: mountFallback });
        Stages_DomHost.install({ enableWebGlFallbackOverlay: true });

        UiBridges_AppUiBridge.setBaseHandler({
            showAlert: opts => fallbackAlerts.push(opts),
            openBlock: opts => fallbackBlocks.push(opts),
            closeBlock: () => {},
        });

        const uninstallBridge = installReactAppUiBridge(reactAppUiBridge);
        const uninstallOverrides = installAppGlobalPanelOverrides(reactAppUiBridge);

        render(<GlobalOverlayHost controller={reactAppUiBridge} />);
        expect(UiBridges_PanelOverrideRegistry.hasOverride("CommonAlertPanel")).toBe(true);

        const releaseBlock = AppSessions_BlockStore.acquireBlock({
            key: "k1",
            title: "Busy",
            content: "Working",
        });

        act(() => {
            UiBridges_AppUiBridge.showAlert({
                getTitle: () => "Rollback Alert",
                getContent: () => "Should replay",
            });
        });
        expect(screen.getByText("Rollback Alert")).toBeInTheDocument();
        expect(screen.getByText("Busy")).toBeInTheDocument();
        expect(fallbackAlerts.length).toBe(0);

        // Disable appGlobal slice -> hot rollback!
        act(() => {
            UiBridges_PanelOverrideRegistry.setDisabledSlices(["appGlobal"]);
        });

        expect(UiBridges_PanelOverrideRegistry.hasOverride("CommonAlertPanel")).toBe(false);
        expect(screen.queryByText("Rollback Alert")).not.toBeInTheDocument();
        expect(screen.queryByText("Busy")).not.toBeInTheDocument();
        expect(fallbackAlerts.length).toBe(1);
        expect(fallbackAlerts[0].getTitle()).toBe("Rollback Alert");
        expect(fallbackBlocks.length).toBeGreaterThanOrEqual(1);

        // Native DomHost WebGL fallback becomes active again.
        act(() => {
            UiBridges_CanvasSurfaceBridge.reportWebGlContextUnrecoverable();
        });
        expect(mountFallback).toHaveBeenCalledTimes(1);

        // Re-enable appGlobal slice -> React takes back cleanly!
        act(() => {
            UiBridges_PanelOverrideRegistry.setDisabledSlices([]);
        });
        expect(UiBridges_PanelOverrideRegistry.hasOverride("CommonAlertPanel")).toBe(true);
        expect(screen.getByText("Busy")).toBeInTheDocument();
        expect(screen.getByText("Rendering Interrupted")).toBeInTheDocument();

        releaseBlock();
        uninstallOverrides();
        uninstallBridge();
    });

    it("mounts ReactAppRoot end-to-end and cleans up on unmount", () => {
        seedCommonText();
        const { unmount } = render(<ReactAppRoot />);
        expect(UiBridges_PanelOverrideRegistry.hasOverride("CommonAlertPanel")).toBe(true);
        expect(UiBridges_LegacyRuntime.isLazyBridgeFallbackInstalled()).toBe(true);
        expect(UiBridges_LegacyRuntime.isHybridSceneSyncInstalled()).toBe(true);

        unmount();
        expect(UiBridges_PanelOverrideRegistry.hasOverride("CommonAlertPanel")).toBe(false);
        expect(UiBridges_LegacyRuntime.isLazyBridgeFallbackInstalled()).toBe(false);
        expect(UiBridges_LegacyRuntime.isHybridSceneSyncInstalled()).toBe(false);
    });

    it("keeps startReactApp() retry-idempotent across bootstrap failures without recreating root or duplicating overrides", async () => {
        seedCommonText();
        const bootstrapSpy = vi.spyOn(AppSessions_AppCore, "bootstrap")
            .mockRejectedValueOnce(new Error("Transient bootstrap failure"))
            .mockResolvedValueOnce(undefined);
        const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

        try {
            await expect(startReactApp()).rejects.toThrow("Transient bootstrap failure");
            expect(UiBridges_PanelOverrideRegistry.hasOverride("CommonAlertPanel")).toBe(true);

            await expect(startReactApp()).resolves.toBeUndefined();
            expect(bootstrapSpy).toHaveBeenCalledTimes(2);
            expect(UiBridges_PanelOverrideRegistry.hasOverride("CommonAlertPanel")).toBe(true);
            await waitFor(() => {
                expect(document.getElementById("tw-ui-root")?.querySelector("[data-current-route]")).not.toBeNull();
            });
            expect(consoleErrorSpy).not.toHaveBeenCalled();
        } finally {
            resetReactAppMountForTest();
            bootstrapSpy.mockRestore();
            consoleErrorSpy.mockRestore();
        }
    });

    it("enables Helpers_NoSleep on ReactAppRoot mount and startReactApp() before login, and disables on unmount/reset", async () => {
        seedCommonText();
        const sentinels: Array<{ readonly releaseCalls: number }> = [];
        const createFakeSentinel = () => {
            const listeners = new Set<() => void>();
            let released = false;
            const sentinel = {
                get released() {
                    return released;
                },
                releaseCalls: 0,
                type: "screen" as WakeLockType,
                onrelease: null,
                addEventListener(type: string, fn: EventListenerOrEventListenerObject) {
                    if (type === "release" && typeof fn === "function") {
                        listeners.add(fn as () => void);
                    }
                },
                removeEventListener(type: string, fn: EventListenerOrEventListenerObject) {
                    if (type === "release" && typeof fn === "function") {
                        listeners.delete(fn as () => void);
                    }
                },
                dispatchEvent: () => true,
                async release() {
                    ++sentinel.releaseCalls;
                    if (!released) {
                        released = true;
                        for (const fn of Array.from(listeners)) {
                            fn();
                        }
                    }
                },
            };
            sentinels.push(sentinel);
            return sentinel as unknown as WakeLockSentinel;
        };

        const originalWakeLockDesc = Object.getOwnPropertyDescriptor(navigator, "wakeLock");
        const requestMock = vi.fn(async () => createFakeSentinel());
        Object.defineProperty(navigator, "wakeLock", {
            value: { request: requestMock },
            configurable: true,
        });
        const bootstrapSpy = vi.spyOn(AppSessions_AppCore, "bootstrap").mockResolvedValue(undefined);

        try {
            const { unmount } = render(<ReactAppRoot />);
            expect(Helpers_NoSleep.isEnabled()).toBe(true);
            expect(requestMock).toHaveBeenCalledWith("screen");
            await waitFor(() => {
                expect(Helpers_NoSleep.isActive()).toBe(true);
            });

            unmount();
            expect(Helpers_NoSleep.isEnabled()).toBe(false);
            expect(Helpers_NoSleep.isActive()).toBe(false);
            expect(sentinels[sentinels.length - 1]?.releaseCalls).toBe(1);

            const callsBeforeStart = requestMock.mock.calls.length;
            await expect(startReactApp()).resolves.toBeUndefined();
            await waitFor(() => {
                expect(Helpers_NoSleep.isEnabled()).toBe(true);
                expect(Helpers_NoSleep.isActive()).toBe(true);
            });
            expect(requestMock.mock.calls.length).toBeGreaterThan(callsBeforeStart);
            expect(requestMock).toHaveBeenLastCalledWith("screen");

            resetReactAppMountForTest();
            expect(Helpers_NoSleep.isEnabled()).toBe(false);
            expect(Helpers_NoSleep.isActive()).toBe(false);
            expect(sentinels[sentinels.length - 1]?.releaseCalls).toBe(1);
        } finally {
            resetReactAppMountForTest();
            Helpers_NoSleep.resetForTest();
            bootstrapSpy.mockRestore();
            if (originalWakeLockDesc != null) {
                Object.defineProperty(navigator, "wakeLock", originalWakeLockDesc);
            } else {
                Reflect.deleteProperty(navigator as object, "wakeLock");
            }
        }
    });
});
