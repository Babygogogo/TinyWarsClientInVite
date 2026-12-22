import {
    AppSessions_NavigationStore,
    AppSessions_SessionDraftStore,
    Helpers_InputGate,
    Logger,
    UiBridges_CanvasSurfaceBridge,
    UiBridges_MapPreviewBridge,
    type AppSessions_NavigationTypes,
    type UiBridges_PanelOverrideRegistry,
} from "../internal.ts";

export interface NavigationOverlayCoordinatorRuntimeAdapter {
    getNavigationSnapshot    : () => AppSessions_NavigationTypes.NavigationSnapshot;
    subscribeNavigation      : (listener: (snapshot: AppSessions_NavigationTypes.NavigationSnapshot) => void) => () => void;
    getCanvasSurfaceSnapshot : () => UiBridges_CanvasSurfaceBridge.CanvasSurfaceSnapshot;
    subscribeCanvasSurface   : (listener: (snapshot: UiBridges_CanvasSurfaceBridge.CanvasSurfaceSnapshot) => void) => () => void;
    closeMapPreview          : () => void;
    pushModalBlocker         : () => () => void;
    addDomKeydownListener    : (listener: (event: KeyboardEvent) => void) => () => void;
}

export interface OverlayBackedOverrideOptions<T> {
    readonly panelId?              : string;
    readonly blocking?             : boolean;
    readonly dismissibleByEscape?  : boolean;
    readonly scope?                : AppSessions_NavigationTypes.OverlayScope;
    readonly preserveOnLoginReset? : boolean;
    readonly onOpen?               : (openData: T, overlayId: string) => void | Promise<void>;
    readonly onClose?              : (reason: AppSessions_NavigationTypes.OverlayCloseReason) => void | Promise<void>;
}

const _defaultRuntimeAdapter: NavigationOverlayCoordinatorRuntimeAdapter = {
    getNavigationSnapshot    : () => AppSessions_NavigationStore.getSnapshot(),
    subscribeNavigation      : listener => AppSessions_NavigationStore.subscribe(listener),
    getCanvasSurfaceSnapshot : () => UiBridges_CanvasSurfaceBridge.getSnapshot(),
    subscribeCanvasSurface   : listener => UiBridges_CanvasSurfaceBridge.subscribe(listener),
    closeMapPreview          : () => UiBridges_MapPreviewBridge.close(),
    pushModalBlocker         : () => Helpers_InputGate.pushModalBlocker(),
    addDomKeydownListener    : (listener) => {
        if ((typeof document === "undefined") || (typeof document.addEventListener !== "function")) {
            return () => {};
        }
        document.addEventListener("keydown", listener, true);
        let isRemoved = false;
        return () => {
            if (isRemoved) {
                return;
            }
            isRemoved = true;
            document.removeEventListener("keydown", listener, true);
        };
    },
};

let _runtimeAdapter       : NavigationOverlayCoordinatorRuntimeAdapter = _defaultRuntimeAdapter;
let _uninstall            : (() => void) | null = null;
let _releaseModalBlocker  : (() => void) | null = null;

function _syncModalBlocker(): void {
    const hasBlockingOverlay = _runtimeAdapter.getNavigationSnapshot().overlayStack.some(entry => entry.blocking);
    const shouldHold = hasBlockingOverlay && (!_runtimeAdapter.getCanvasSurfaceSnapshot().shouldYieldOpaquePage);

    if (shouldHold && (_releaseModalBlocker == null)) {
        _releaseModalBlocker = _runtimeAdapter.pushModalBlocker();
    } else if ((!shouldHold) && (_releaseModalBlocker != null)) {
        const release = _releaseModalBlocker;
        _releaseModalBlocker = null;
        release();
    }
}

function _onDomKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.isComposing || (event.key === "Process") || (event.key !== "Escape")) {
        return;
    }

    const surface = _runtimeAdapter.getCanvasSurfaceSnapshot();
    if (surface.activeLegacyForegroundPanelIds.length > 0) {
        return;
    }

    const overlayStack = _runtimeAdapter.getNavigationSnapshot().overlayStack;
    if (surface.isMapPreviewActive) {
        const topOverlay = overlayStack.length > 0 ? overlayStack[overlayStack.length - 1] : null;
        event.preventDefault();
        event.stopPropagation();
        if ((topOverlay != null) && topOverlay.blocking && (!topOverlay.dismissibleByEscape)) {
            return;
        }
        _runtimeAdapter.closeMapPreview();
        return;
    }

    for (let i = overlayStack.length - 1; i >= 0; --i) {
        const entry = overlayStack[i];
        if ((!entry.dismissibleByEscape) && entry.blocking) {
            event.preventDefault();
            event.stopPropagation();
            return;
        }
        if (entry.dismissibleByEscape) {
            event.preventDefault();
            event.stopPropagation();
            AppSessions_NavigationStore.closeOverlay(entry.overlayId, "escape");
            return;
        }
    }
}

export function install(): () => void {
    if (_uninstall != null) {
        return _uninstall;
    }

    const adapter = _runtimeAdapter;
    let isActive = true;
    const unsubscribeNavigation = adapter.subscribeNavigation(() => {
        if (isActive) {
            _syncModalBlocker();
        }
    });
    const unsubscribeCanvasSurface = adapter.subscribeCanvasSurface(() => {
        if (isActive) {
            _syncModalBlocker();
        }
    });
    const removeDomKeydownListener = adapter.addDomKeydownListener((event) => {
        if (isActive) {
            _onDomKeydown(event);
        }
    });

    const uninstall = () => {
        if (_uninstall !== uninstall) {
            return;
        }
        isActive = false;
        _uninstall = null;
        removeDomKeydownListener();
        unsubscribeCanvasSurface();
        unsubscribeNavigation();

        const release = _releaseModalBlocker;
        _releaseModalBlocker = null;
        release?.();
    };
    _uninstall = uninstall;

    _syncModalBlocker();
    return uninstall;
}

export function isModalBlockerHeld(): boolean {
    return _releaseModalBlocker != null;
}

interface OverrideSession {
    overlayId          : string | null;
    context            : UiBridges_PanelOverrideRegistry.PanelOverrideContext;
    dismissed          : boolean;
    closingFromManager : boolean;
    rollingBackOpen    : boolean;
}

export function createOverlayBackedOverride<T = unknown>(
    options: OverlayBackedOverrideOptions<T> = {},
): UiBridges_PanelOverrideRegistry.PanelOverrideHandler<T> {
    let activeSession: OverrideSession | null = null;

    const invokeOnClose = (reason: AppSessions_NavigationTypes.OverlayCloseReason): void => {
        try {
            const result = options.onClose?.(reason);
            if ((result != null) && (typeof (result as Promise<void>).catch === "function")) {
                (result as Promise<void>).catch((error) => {
                    Logger.warn(`NavigationOverlayCoordinator override onClose failed (${reason}).`, error);
                });
            }
        } catch (error) {
            Logger.warn(`NavigationOverlayCoordinator override onClose threw (${reason}).`, error);
        }
    };

    return {
        open : async (openData: T, context: UiBridges_PanelOverrideRegistry.PanelOverrideContext): Promise<void> => {
            const panelId = options.panelId ?? context.panelId;
            const draftId = AppSessions_SessionDraftStore.putDraft(openData, { prefix : `override-${panelId}` });

            let currentSession: OverrideSession;
            let currentOverlayId: string;
            if (
                (activeSession != null)
                && (activeSession.overlayId != null)
                && AppSessions_NavigationStore.updateOverlay(activeSession.overlayId, {
                    draftId : draftId,
                    layer   : context.layer,
                })
            ) {
                currentSession         = activeSession;
                currentOverlayId       = activeSession.overlayId;
                currentSession.context = context;
            } else {
                const session: OverrideSession = {
                    overlayId          : null,
                    context            : context,
                    dismissed          : false,
                    closingFromManager : false,
                    rollingBackOpen    : false,
                };
                activeSession = session;

                let createdOverlayId: string;
                try {
                    createdOverlayId = AppSessions_NavigationStore.pushOverlay({
                        panelId              : panelId,
                        source               : "override",
                        blocking             : options.blocking,
                        dismissibleByEscape  : options.dismissibleByEscape,
                        scope                : options.scope,
                        preserveOnLoginReset : options.preserveOnLoginReset,
                        layer                : context.layer,
                        draftId              : draftId,
                        onDismiss            : (reason) => {
                            if (activeSession !== session) {
                                return;
                            }
                            session.dismissed = true;
                            activeSession     = null;
                            if (session.rollingBackOpen || session.closingFromManager) {
                                return;
                            }
                            session.context.notifyClosed();
                            invokeOnClose(reason);
                        },
                    });
                } catch (error) {
                    if (activeSession === session) {
                        activeSession = null;
                    }
                    AppSessions_SessionDraftStore.deleteDraft(draftId);
                    throw error;
                }

                if (session.dismissed || (activeSession !== session)) {
                    return;
                }
                session.overlayId = createdOverlayId;
                currentSession    = session;
                currentOverlayId  = createdOverlayId;
            }

            if (options.onOpen != null) {
                try {
                    await options.onOpen(openData, currentOverlayId);
                } catch (error) {
                    if ((activeSession === currentSession) && (currentSession.overlayId != null)) {
                        currentSession.rollingBackOpen = true;
                        try {
                            AppSessions_NavigationStore.closeOverlay(currentSession.overlayId, "close");
                            context.notifyClosed();
                        } finally {
                            currentSession.rollingBackOpen = false;
                            if (activeSession === currentSession) {
                                activeSession = null;
                            }
                        }
                    }
                    throw error;
                }
            }
        },

        close : async (): Promise<void> => {
            const session = activeSession;
            if ((session == null) || (session.overlayId == null)) {
                return;
            }

            session.closingFromManager = true;
            try {
                AppSessions_NavigationStore.closeOverlay(session.overlayId, "close");
            } finally {
                session.closingFromManager = false;
                if (activeSession === session) {
                    activeSession = null;
                }
            }

            await options.onClose?.("close");
        },
    };
}

export function setRuntimeAdapterForTest(adapter: Partial<NavigationOverlayCoordinatorRuntimeAdapter> | null): void {
    _runtimeAdapter = adapter
        ? { ..._defaultRuntimeAdapter, ...adapter }
        : _defaultRuntimeAdapter;
}

export function resetForTest(): void {
    const uninstall = _uninstall;
    uninstall?.();

    const release = _releaseModalBlocker;
    _releaseModalBlocker = null;
    release?.();

    _runtimeAdapter = _defaultRuntimeAdapter;
}
