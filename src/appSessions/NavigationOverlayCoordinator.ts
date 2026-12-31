import {
    AppSessions_BlockStore,
    AppSessions_NavigationBackController,
    AppSessions_NavigationStore,
    AppSessions_SessionDraftStore,
    Graphics_Constants,
    Helpers_InputGate,
    Logger,
    UiBridges_CanvasSurfaceBridge,
    UiBridges_MapPreviewBridge,
    type AppSessions_NavigationTypes,
    type UiBridges_PanelOverrideRegistry,
} from "../internal.ts";

export type CrossStackBackTarget =
    | { readonly kind : "topErrorLegacy" }
    | { readonly kind : "topErrorReact"; readonly overlayId : string; readonly dismissibleByEscape : boolean }
    | { readonly kind : "block" }
    | { readonly kind : "legacyModal"; readonly orderSeq : number }
    | { readonly kind : "mapPreview"; readonly orderSeq : number }
    | { readonly kind : "reactOverlay"; readonly overlayId : string; readonly blocking : boolean; readonly dismissibleByEscape : boolean; readonly orderSeq : number }
    | { readonly kind : "none" };

export interface CrossStackModalResolution {
    readonly yieldReactOverlaysBelowSeq : number;
    readonly shouldHoldInputGate        : boolean;
    readonly hasActiveFloatingUi        : boolean;
    readonly activeTopTarget            : CrossStackBackTarget;
    readonly canDismissMapPreview       : boolean;
}

export interface NavigationOverlayCoordinatorRuntimeAdapter {
    getNavigationSnapshot    : () => AppSessions_NavigationTypes.NavigationSnapshot;
    subscribeNavigation      : (listener: (snapshot: AppSessions_NavigationTypes.NavigationSnapshot) => void) => () => void;
    getCanvasSurfaceSnapshot : () => UiBridges_CanvasSurfaceBridge.CanvasSurfaceSnapshot;
    subscribeCanvasSurface   : (listener: (snapshot: UiBridges_CanvasSurfaceBridge.CanvasSurfaceSnapshot) => void) => () => void;
    getBlockSnapshot         : () => AppSessions_BlockStore.BlockStoreSnapshot;
    subscribeBlock           : (listener: (snapshot: AppSessions_BlockStore.BlockStoreSnapshot) => void) => () => void;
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
    getBlockSnapshot         : () => AppSessions_BlockStore.getSnapshot(),
    subscribeBlock           : listener => AppSessions_BlockStore.subscribe(listener),
    closeMapPreview          : () => UiBridges_MapPreviewBridge.close(),
    pushModalBlocker         : () => Helpers_InputGate.pushModalBlocker(),
    addDomKeydownListener    : (listener) => {
        if ((typeof document === "undefined") || (typeof document.addEventListener !== "function")) {
            return () => {};
        }
        document.addEventListener("keydown", listener, false);
        let isRemoved = false;
        return () => {
            if (isRemoved) {
                return;
            }
            isRemoved = true;
            if (typeof document.removeEventListener === "function") {
                document.removeEventListener("keydown", listener, false);
            }
        };
    },
};

let _runtimeAdapter       : NavigationOverlayCoordinatorRuntimeAdapter = _defaultRuntimeAdapter;
let _uninstall            : (() => void) | null = null;
let _releaseModalBlocker  : (() => void) | null = null;

function _isReactTopErrorOverlay(entry: AppSessions_NavigationTypes.OverlayEntry): boolean {
    return (entry.panelId === "CommonErrorPanel")
        && (entry.layer === Graphics_Constants.DisplayLayerId.Top);
}

export function resolveCrossStackModalState(
    navSnapshot     : AppSessions_NavigationTypes.NavigationSnapshot,
    surfaceSnapshot : UiBridges_CanvasSurfaceBridge.CanvasSurfaceSnapshot,
    blockSnapshot   : AppSessions_BlockStore.BlockStoreSnapshot,
): CrossStackModalResolution {
    const overlayStack = navSnapshot.overlayStack;
    const legacyTopErrorOrderSeq = surfaceSnapshot.legacyTopErrorOrderSeq ?? 0;
    const legacyBlockOrderSeq = surfaceSnapshot.legacyBlockOrderSeq ?? 0;
    const legacyModalMaxOrderSeq = surfaceSnapshot.legacyModalMaxOrderSeq ?? 0;
    const mapPreviewOrderSeq = surfaceSnapshot.mapPreviewOrderSeq ?? 0;
    const yieldReactOverlaysBelowSeq = surfaceSnapshot.yieldReactOverlaysBelowSeq
        ?? Math.max(legacyTopErrorOrderSeq, legacyBlockOrderSeq, legacyModalMaxOrderSeq, mapPreviewOrderSeq);

    const topOverlay = overlayStack.length > 0 ? overlayStack[overlayStack.length - 1] : null;
    const canDismissMapPreview = !((topOverlay != null) && topOverlay.blocking && (!topOverlay.dismissibleByEscape));
    const hasActiveFloatingUi = blockSnapshot.isBlocked
        || (legacyTopErrorOrderSeq > 0)
        || (legacyBlockOrderSeq > 0)
        || (legacyModalMaxOrderSeq > 0)
        || (surfaceSnapshot.activeLegacyModalPanelIds.length > 0)
        || surfaceSnapshot.isMapPreviewActive
        || (overlayStack.length > 0);

    // Priority 0a: DisplayLayerId.Top (CommonErrorPanel) always supersedes Block and normal modals.
    let topReactError: AppSessions_NavigationTypes.OverlayEntry | null = null;
    for (const entry of overlayStack) {
        if (_isReactTopErrorOverlay(entry)) {
            if ((topReactError == null) || (entry.orderSeq >= topReactError.orderSeq)) {
                topReactError = entry;
            }
        }
    }
    if ((legacyTopErrorOrderSeq > 0) || (topReactError != null)) {
        if ((topReactError != null) && ((legacyTopErrorOrderSeq <= 0) || (topReactError.orderSeq > legacyTopErrorOrderSeq))) {
            return Object.freeze({
                yieldReactOverlaysBelowSeq : yieldReactOverlaysBelowSeq,
                shouldHoldInputGate        : true,
                hasActiveFloatingUi        : hasActiveFloatingUi,
                activeTopTarget            : Object.freeze({
                    kind                : "topErrorReact" as const,
                    overlayId           : topReactError.overlayId,
                    dismissibleByEscape : topReactError.dismissibleByEscape,
                }),
                canDismissMapPreview : canDismissMapPreview,
            });
        }
        return Object.freeze({
            yieldReactOverlaysBelowSeq : yieldReactOverlaysBelowSeq,
            shouldHoldInputGate        : false,
            hasActiveFloatingUi        : hasActiveFloatingUi,
            activeTopTarget            : Object.freeze({ kind : "topErrorLegacy" as const }),
            canDismissMapPreview       : canDismissMapPreview,
        });
    }

    // Priority 0b: Active Block supersedes normal modals and MapPreview.
    // Hold InputGate when Block is rendered by React or while the legacy block panel is still pending;
    // release once the legacy block panel is mounted so its inner scroll container stays usable.
    if (blockSnapshot.isBlocked) {
        return Object.freeze({
            yieldReactOverlaysBelowSeq : yieldReactOverlaysBelowSeq,
            shouldHoldInputGate        : legacyBlockOrderSeq <= 0,
            hasActiveFloatingUi        : hasActiveFloatingUi,
            activeTopTarget            : Object.freeze({ kind : "block" as const }),
            canDismissMapPreview       : canDismissMapPreview,
        });
    }

    // Priority 1-3: Compare unified orderSeq across legacy modals, MapPreview, and React overlays.
    let topActionableReact: AppSessions_NavigationTypes.OverlayEntry | null = null;
    for (let i = overlayStack.length - 1; i >= 0; --i) {
        const entry = overlayStack[i];
        if (entry.blocking || entry.dismissibleByEscape) {
            topActionableReact = entry;
            break;
        }
    }

    const effectiveLegacyModalSeq = legacyModalMaxOrderSeq > 0
        ? legacyModalMaxOrderSeq
        : (surfaceSnapshot.activeLegacyModalPanelIds.length > 0 ? Number.MAX_SAFE_INTEGER : 0);
    const effectiveMapPreviewSeq = surfaceSnapshot.isMapPreviewActive
        ? (mapPreviewOrderSeq > 0 ? mapPreviewOrderSeq : Number.MAX_SAFE_INTEGER - 1)
        : 0;
    const reactSeq = topActionableReact != null ? topActionableReact.orderSeq : 0;
    const maxSeq = Math.max(effectiveLegacyModalSeq, effectiveMapPreviewSeq, reactSeq);

    let activeTopTarget: CrossStackBackTarget;
    if (maxSeq <= 0) {
        activeTopTarget = Object.freeze({ kind : "none" as const });
    } else if (effectiveLegacyModalSeq === maxSeq) {
        activeTopTarget = Object.freeze({
            kind     : "legacyModal" as const,
            orderSeq : effectiveLegacyModalSeq,
        });
    } else if (effectiveMapPreviewSeq === maxSeq) {
        activeTopTarget = Object.freeze({
            kind     : "mapPreview" as const,
            orderSeq : effectiveMapPreviewSeq,
        });
    } else {
        const reactEntry = topActionableReact!;
        activeTopTarget = Object.freeze({
            kind                : "reactOverlay" as const,
            overlayId           : reactEntry.overlayId,
            blocking            : reactEntry.blocking,
            dismissibleByEscape : reactEntry.dismissibleByEscape,
            orderSeq            : reactSeq,
        });
    }

    const shouldHoldInputGate = overlayStack.some(
        entry => entry.blocking && (entry.orderSeq > yieldReactOverlaysBelowSeq),
    );
    return Object.freeze({
        yieldReactOverlaysBelowSeq : yieldReactOverlaysBelowSeq,
        shouldHoldInputGate        : shouldHoldInputGate,
        hasActiveFloatingUi        : hasActiveFloatingUi,
        activeTopTarget            : activeTopTarget,
        canDismissMapPreview       : canDismissMapPreview,
    });
}

export function getCrossStackModalState(): CrossStackModalResolution {
    return resolveCrossStackModalState(
        _runtimeAdapter.getNavigationSnapshot(),
        _runtimeAdapter.getCanvasSurfaceSnapshot(),
        _runtimeAdapter.getBlockSnapshot(),
    );
}

export function isOverlayYielded(overlayId: string): boolean {
    const navSnapshot = _runtimeAdapter.getNavigationSnapshot();
    const entry = navSnapshot.overlayStack.find(item => item.overlayId === overlayId);
    if (entry == null) {
        return false;
    }
    const surfaceSnapshot = _runtimeAdapter.getCanvasSurfaceSnapshot();
    const blockSnapshot = _runtimeAdapter.getBlockSnapshot();
    const resolution = resolveCrossStackModalState(navSnapshot, surfaceSnapshot, blockSnapshot);
    if ((resolution.activeTopTarget.kind === "topErrorReact") && (resolution.activeTopTarget.overlayId === overlayId)) {
        return false;
    }
    if (resolution.activeTopTarget.kind === "topErrorLegacy") {
        return true;
    }
    if (blockSnapshot.isBlocked && ((surfaceSnapshot.legacyBlockOrderSeq ?? 0) > 0)) {
        return true;
    }
    return entry.orderSeq < resolution.yieldReactOverlaysBelowSeq;
}

function _syncModalBlocker(): void {
    const resolution = resolveCrossStackModalState(
        _runtimeAdapter.getNavigationSnapshot(),
        _runtimeAdapter.getCanvasSurfaceSnapshot(),
        _runtimeAdapter.getBlockSnapshot(),
    );
    const shouldHold = resolution.shouldHoldInputGate;

    if (shouldHold && (_releaseModalBlocker == null)) {
        _releaseModalBlocker = _runtimeAdapter.pushModalBlocker();
    } else if ((!shouldHold) && (_releaseModalBlocker != null)) {
        const release = _releaseModalBlocker;
        _releaseModalBlocker = null;
        release();
    }
}

function _onDomKeydown(event: KeyboardEvent): void {
    const adapter = _runtimeAdapter;
    AppSessions_NavigationBackController.handleDomEscape(
        event,
        adapter === _defaultRuntimeAdapter
            ? undefined
            : {
                closeMapPreview          : adapter.closeMapPreview,
                getNavigationSnapshot    : adapter.getNavigationSnapshot,
                getCanvasSurfaceSnapshot : adapter.getCanvasSurfaceSnapshot,
                getBlockSnapshot         : adapter.getBlockSnapshot,
            },
    );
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
    const unsubscribeBlock = adapter.subscribeBlock(() => {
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
        unsubscribeBlock();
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
                    draftId      : draftId,
                    layer        : context.layer,
                    bringToFront : true,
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
