import {
    AppSessions_SessionDraftStore,
    AuxiliaryTypes_ExternalStore,
    Logger,
    type AppSessions_NavigationTypes,
} from "../internal.ts";

export type NavigationListener = AuxiliaryTypes_ExternalStore.StoreListener<AppSessions_NavigationTypes.NavigationSnapshot>;

export interface ClearOverlaysOptions {
    readonly includeGlobal?             : boolean;
    readonly preserveLoginResetEntries? : boolean;
    readonly reason?                    : AppSessions_NavigationTypes.OverlayCloseReason;
}

export type OverlayPatch = Partial<Pick<
    AppSessions_NavigationTypes.OverlayEntry,
    "blocking" | "dismissibleByEscape" | "scope" | "preserveOnLoginReset" | "layer" | "draftId"
>>;

interface PendingDismissal {
    readonly overlayId : string;
    readonly onDismiss : (reason: AppSessions_NavigationTypes.OverlayCloseReason) => void;
    readonly reason    : AppSessions_NavigationTypes.OverlayCloseReason;
}

const _INITIAL_ROUTE: AppSessions_NavigationTypes.MainRoute = Object.freeze({ type : "Boot" } as const);
const _INITIAL_MAIN_STACK: readonly AppSessions_NavigationTypes.MainRoute[] = Object.freeze([_INITIAL_ROUTE]);
const _EMPTY_OVERLAY_STACK: readonly AppSessions_NavigationTypes.OverlayEntry[] = Object.freeze([]);
const _INITIAL_SNAPSHOT: AppSessions_NavigationTypes.NavigationSnapshot = Object.freeze({
    mainStack    : _INITIAL_MAIN_STACK,
    currentRoute : _INITIAL_ROUTE,
    overlayStack : _EMPTY_OVERLAY_STACK,
    revision     : 0,
});

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<AppSessions_NavigationTypes.NavigationSnapshot>(_INITIAL_SNAPSHOT);
const _dismissHandlers = new Map<string, (reason: AppSessions_NavigationTypes.OverlayCloseReason) => void>();
let _nextOverlaySeq = 0;

function _freezeRoute(route: AppSessions_NavigationTypes.MainRoute): AppSessions_NavigationTypes.MainRoute {
    switch (route.type) {
        case "Boot":
            return Object.freeze({ type : "Boot" });
        case "Login":
            return Object.freeze({ type : "Login" });
        case "Lobby":
            return Object.freeze({ type : "Lobby" });
        case "LobbyShell":
            return Object.freeze({ type : "LobbyShell" });
        case "MultiPlayerWar":
            return route.warId !== undefined
                ? Object.freeze({ type : "MultiPlayerWar", warId : route.warId })
                : Object.freeze({ type : "MultiPlayerWar" });
        case "SinglePlayerWar":
            return route.slotIndex !== undefined
                ? Object.freeze({ type : "SinglePlayerWar", slotIndex : route.slotIndex })
                : Object.freeze({ type : "SinglePlayerWar" });
        case "ReplayWar":
            return Object.freeze({ type : "ReplayWar", replayId : route.replayId });
        case "HalfwayReplayWar":
            return route.warId !== undefined
                ? Object.freeze({ type : "HalfwayReplayWar", warId : route.warId })
                : Object.freeze({ type : "HalfwayReplayWar" });
        case "MapEditorWar":
            return Object.freeze({
                type      : "MapEditorWar",
                slotIndex : route.slotIndex,
                isReview  : route.isReview,
            });
        case "MpwMyWarList":
            return Object.freeze({ type : "MpwMyWarList" });
        case "SpmWarList":
            return Object.freeze({ type : "SpmWarList" });
        case "RwReplayList":
            return route.draftId !== undefined
                ? Object.freeze({ type : "RwReplayList", draftId : route.draftId })
                : Object.freeze({ type : "RwReplayList" });
        case "WatchWarList":
            return Object.freeze({ type : "WatchWarList" });
        case "McrRoomInfo":
            return Object.freeze({ type : "McrRoomInfo", roomId : route.roomId });
        case "CcrRoomInfo":
            return Object.freeze({ type : "CcrRoomInfo", roomId : route.roomId });
        case "MfrRoomInfo":
            return Object.freeze({ type : "MfrRoomInfo", roomId : route.roomId });
        case "MfrCreateSettings":
            return Object.freeze({ type : "MfrCreateSettings", draftId : route.draftId });
        case "SrrCreateMapList":
            return Object.freeze({ type : "SrrCreateMapList" });
        case "CampaignCreateMaps":
            return Object.freeze({ type : "CampaignCreateMaps", campaignId : route.campaignId });
        case "RlwCampaignList":
            return Object.freeze({ type : "RlwCampaignList" });
        case "RlwCamp":
            return Object.freeze({ type : "RlwCamp" });
    }
}

function _areRoutesEqual(
    a : AppSessions_NavigationTypes.MainRoute,
    b : AppSessions_NavigationTypes.MainRoute,
): boolean {
    if (a.type !== b.type) {
        return false;
    }

    switch (a.type) {
        case "Boot":
        case "Login":
        case "Lobby":
        case "LobbyShell":
        case "MpwMyWarList":
        case "SpmWarList":
        case "WatchWarList":
        case "SrrCreateMapList":
        case "RlwCampaignList":
        case "RlwCamp":
            return true;
        case "MultiPlayerWar":
            return Object.is(a.warId ?? null, (b as Extract<AppSessions_NavigationTypes.MainRoute, { type : "MultiPlayerWar" }>).warId ?? null);
        case "SinglePlayerWar":
            return Object.is(a.slotIndex ?? null, (b as Extract<AppSessions_NavigationTypes.MainRoute, { type : "SinglePlayerWar" }>).slotIndex ?? null);
        case "ReplayWar":
            return Object.is(a.replayId, (b as Extract<AppSessions_NavigationTypes.MainRoute, { type : "ReplayWar" }>).replayId);
        case "HalfwayReplayWar":
            return Object.is(a.warId ?? null, (b as Extract<AppSessions_NavigationTypes.MainRoute, { type : "HalfwayReplayWar" }>).warId ?? null);
        case "MapEditorWar": {
            const other = b as Extract<AppSessions_NavigationTypes.MainRoute, { type : "MapEditorWar" }>;
            return Object.is(a.slotIndex, other.slotIndex) && Object.is(a.isReview, other.isReview);
        }
        case "RwReplayList":
            return Object.is(a.draftId ?? null, (b as Extract<AppSessions_NavigationTypes.MainRoute, { type : "RwReplayList" }>).draftId ?? null);
        case "McrRoomInfo":
            return Object.is(a.roomId, (b as Extract<AppSessions_NavigationTypes.MainRoute, { type : "McrRoomInfo" }>).roomId);
        case "CcrRoomInfo":
            return Object.is(a.roomId, (b as Extract<AppSessions_NavigationTypes.MainRoute, { type : "CcrRoomInfo" }>).roomId);
        case "MfrRoomInfo":
            return Object.is(a.roomId, (b as Extract<AppSessions_NavigationTypes.MainRoute, { type : "MfrRoomInfo" }>).roomId);
        case "MfrCreateSettings":
            return Object.is(a.draftId, (b as Extract<AppSessions_NavigationTypes.MainRoute, { type : "MfrCreateSettings" }>).draftId);
        case "CampaignCreateMaps":
            return Object.is(a.campaignId, (b as Extract<AppSessions_NavigationTypes.MainRoute, { type : "CampaignCreateMaps" }>).campaignId);
    }
}

function _collectActiveDraftIds(snapshot: AppSessions_NavigationTypes.NavigationSnapshot): Set<string> {
    const activeIds = new Set<string>();
    for (const route of snapshot.mainStack) {
        if ((route.type === "RwReplayList") && (route.draftId)) {
            activeIds.add(route.draftId);
        } else if ((route.type === "MfrCreateSettings") && (route.draftId)) {
            activeIds.add(route.draftId);
        }
    }
    for (const entry of snapshot.overlayStack) {
        if (entry.draftId) {
            activeIds.add(entry.draftId);
        }
    }
    return activeIds;
}

function _extractDismissals(
    entries : readonly AppSessions_NavigationTypes.OverlayEntry[],
    reason  : AppSessions_NavigationTypes.OverlayCloseReason,
): PendingDismissal[] {
    const dismissals: PendingDismissal[] = [];
    for (const entry of entries) {
        const handler = _dismissHandlers.get(entry.overlayId);
        if (handler != null) {
            _dismissHandlers.delete(entry.overlayId);
            dismissals.push({
                overlayId : entry.overlayId,
                onDismiss : handler,
                reason    : reason,
            });
        }
    }
    return dismissals;
}

function _invokeDismissals(dismissals: readonly PendingDismissal[]): void {
    for (const item of dismissals) {
        try {
            item.onDismiss(item.reason);
        } catch (error) {
            Logger.warn(`NavigationStore overlay onDismiss failed for "${item.overlayId}" (${item.reason}).`, error);
        }
    }
}

function _commitAndGc(
    nextSnapshot : AppSessions_NavigationTypes.NavigationSnapshot,
    dismissals   : readonly PendingDismissal[],
): AppSessions_NavigationTypes.NavigationSnapshot {
    _store.setState(nextSnapshot);
    AppSessions_SessionDraftStore.retainOnly(_collectActiveDraftIds(_store.getSnapshot()));
    _invokeDismissals(dismissals);
    return nextSnapshot;
}

function _partitionOverlays(
    overlays      : readonly AppSessions_NavigationTypes.OverlayEntry[],
    shouldRemove  : (entry: AppSessions_NavigationTypes.OverlayEntry) => boolean,
): { kept : readonly AppSessions_NavigationTypes.OverlayEntry[]; removed : AppSessions_NavigationTypes.OverlayEntry[] } {
    const kept: AppSessions_NavigationTypes.OverlayEntry[] = [];
    const removed: AppSessions_NavigationTypes.OverlayEntry[] = [];
    for (const entry of overlays) {
        if (shouldRemove(entry)) {
            removed.push(entry);
        } else {
            kept.push(entry);
        }
    }
    if (removed.length === 0) {
        return { kept : overlays, removed : removed };
    }
    return {
        kept    : kept.length === 0 ? _EMPTY_OVERLAY_STACK : Object.freeze(kept),
        removed : removed,
    };
}

export function getSnapshot(): AppSessions_NavigationTypes.NavigationSnapshot {
    return _store.getSnapshot();
}

export function getCurrentRoute(): AppSessions_NavigationTypes.MainRoute {
    return _store.getSnapshot().currentRoute;
}

export function getMainStack(): readonly AppSessions_NavigationTypes.MainRoute[] {
    return _store.getSnapshot().mainStack;
}

export function getOverlayStack(): readonly AppSessions_NavigationTypes.OverlayEntry[] {
    return _store.getSnapshot().overlayStack;
}

export function hasBlockingOverlay(): boolean {
    return _store.getSnapshot().overlayStack.some(entry => entry.blocking);
}

export function subscribe(listener: NavigationListener): () => void {
    return _store.subscribe(listener);
}

export function pushRoute(route: AppSessions_NavigationTypes.MainRoute): AppSessions_NavigationTypes.NavigationSnapshot {
    const prev = _store.getSnapshot();
    const frozenRoute = _freezeRoute(route);
    const nextMainStack = Object.freeze([...prev.mainStack, frozenRoute]);
    const { kept, removed } = _partitionOverlays(prev.overlayStack, entry => entry.scope === "route");
    const dismissals = _extractDismissals(removed, "routeChanged");

    const nextSnapshot: AppSessions_NavigationTypes.NavigationSnapshot = Object.freeze({
        mainStack    : nextMainStack,
        currentRoute : frozenRoute,
        overlayStack : kept,
        revision     : prev.revision + 1,
    });
    return _commitAndGc(nextSnapshot, dismissals);
}

export function replaceRoute(route: AppSessions_NavigationTypes.MainRoute): AppSessions_NavigationTypes.NavigationSnapshot {
    const prev = _store.getSnapshot();
    const frozenRoute = _freezeRoute(route);
    const isStackSame = _areRoutesEqual(prev.currentRoute, frozenRoute);
    const { kept, removed } = _partitionOverlays(prev.overlayStack, entry => entry.scope === "route");

    if (isStackSame && (removed.length === 0)) {
        return prev;
    }

    const nextMainStack = isStackSame
        ? prev.mainStack
        : Object.freeze([...prev.mainStack.slice(0, -1), frozenRoute]);
    const nextCurrentRoute = isStackSame ? prev.currentRoute : frozenRoute;
    const dismissals = _extractDismissals(removed, "routeChanged");

    const nextSnapshot: AppSessions_NavigationTypes.NavigationSnapshot = Object.freeze({
        mainStack    : nextMainStack,
        currentRoute : nextCurrentRoute,
        overlayStack : kept,
        revision     : prev.revision + 1,
    });
    return _commitAndGc(nextSnapshot, dismissals);
}

export function popRoute(): AppSessions_NavigationTypes.NavigationSnapshot {
    const prev = _store.getSnapshot();
    if (prev.mainStack.length <= 1) {
        return prev;
    }

    const nextMainStack = Object.freeze(prev.mainStack.slice(0, -1));
    const nextCurrentRoute = nextMainStack[nextMainStack.length - 1];
    const { kept, removed } = _partitionOverlays(prev.overlayStack, entry => entry.scope === "route");
    const dismissals = _extractDismissals(removed, "routeChanged");

    const nextSnapshot: AppSessions_NavigationTypes.NavigationSnapshot = Object.freeze({
        mainStack    : nextMainStack,
        currentRoute : nextCurrentRoute,
        overlayStack : kept,
        revision     : prev.revision + 1,
    });
    return _commitAndGc(nextSnapshot, dismissals);
}

export function resetRoute(
    route    : AppSessions_NavigationTypes.MainRoute,
    options? : AppSessions_NavigationTypes.RouteTransitionOptions,
): AppSessions_NavigationTypes.NavigationSnapshot {
    const prev = _store.getSnapshot();
    const frozenRoute = _freezeRoute(route);
    const isLoginReset = options?.isLoginReset === true;
    const force = options?.force === true;
    const isStackSame = (prev.mainStack.length === 1) && _areRoutesEqual(prev.mainStack[0], frozenRoute);
    const { kept, removed } = _partitionOverlays(
        prev.overlayStack,
        entry => (isLoginReset ? !entry.preserveOnLoginReset : entry.scope === "route"),
    );

    if ((!force) && isStackSame && (removed.length === 0)) {
        return prev;
    }

    const shouldReuseStack = (!force) && isStackSame;
    const nextMainStack = shouldReuseStack ? prev.mainStack : Object.freeze([frozenRoute]);
    const nextCurrentRoute = shouldReuseStack ? prev.currentRoute : frozenRoute;
    const dismissals = _extractDismissals(removed, isLoginReset ? "loginReset" : "routeChanged");

    const nextSnapshot: AppSessions_NavigationTypes.NavigationSnapshot = Object.freeze({
        mainStack    : nextMainStack,
        currentRoute : nextCurrentRoute,
        overlayStack : kept,
        revision     : prev.revision + 1,
    });
    return _commitAndGc(nextSnapshot, dismissals);
}

export function pushOverlay(input: AppSessions_NavigationTypes.PushOverlayInput): string {
    const prev = _store.getSnapshot();
    const overlayId = (input.overlayId && (input.overlayId.length > 0))
        ? input.overlayId
        : `overlay-${++_nextOverlaySeq}`;

    const existing = prev.overlayStack.find(entry => entry.overlayId === overlayId);
    const dismissals = existing != null ? _extractDismissals([existing], "replaced") : [];
    const baseStack = existing != null
        ? prev.overlayStack.filter(entry => entry.overlayId !== overlayId)
        : prev.overlayStack;

    const entry: AppSessions_NavigationTypes.OverlayEntry = Object.freeze({
        overlayId            : overlayId,
        panelId              : input.panelId,
        source               : input.source ?? "react",
        blocking             : input.blocking ?? true,
        dismissibleByEscape  : input.dismissibleByEscape ?? true,
        scope                : input.scope ?? "route",
        preserveOnLoginReset : input.preserveOnLoginReset ?? false,
        layer                : input.layer ?? 0,
        draftId              : input.draftId ?? null,
        revision             : existing != null ? existing.revision + 1 : 1,
    });

    if (input.onDismiss != null) {
        _dismissHandlers.set(overlayId, input.onDismiss);
    } else {
        _dismissHandlers.delete(overlayId);
    }

    const nextSnapshot: AppSessions_NavigationTypes.NavigationSnapshot = Object.freeze({
        mainStack    : prev.mainStack,
        currentRoute : prev.currentRoute,
        overlayStack : Object.freeze([...baseStack, entry]),
        revision     : prev.revision + 1,
    });
    _commitAndGc(nextSnapshot, dismissals);
    return overlayId;
}

export function updateOverlay(overlayId: string, patch: OverlayPatch): boolean {
    const prev = _store.getSnapshot();
    const index = prev.overlayStack.findIndex(entry => entry.overlayId === overlayId);
    if (index === -1) {
        return false;
    }

    const existing = prev.overlayStack[index];
    const blocking             = patch.blocking !== undefined ? patch.blocking : existing.blocking;
    const dismissibleByEscape  = patch.dismissibleByEscape !== undefined ? patch.dismissibleByEscape : existing.dismissibleByEscape;
    const scope                = patch.scope !== undefined ? patch.scope : existing.scope;
    const preserveOnLoginReset = patch.preserveOnLoginReset !== undefined ? patch.preserveOnLoginReset : existing.preserveOnLoginReset;
    const layer                = patch.layer !== undefined ? patch.layer : existing.layer;
    const draftId              = patch.draftId !== undefined ? patch.draftId : existing.draftId;

    if (
        Object.is(blocking, existing.blocking)
        && Object.is(dismissibleByEscape, existing.dismissibleByEscape)
        && Object.is(scope, existing.scope)
        && Object.is(preserveOnLoginReset, existing.preserveOnLoginReset)
        && Object.is(layer, existing.layer)
        && Object.is(draftId, existing.draftId)
    ) {
        return true;
    }

    const updated: AppSessions_NavigationTypes.OverlayEntry = Object.freeze({
        overlayId            : existing.overlayId,
        panelId              : existing.panelId,
        source               : existing.source,
        blocking             : blocking,
        dismissibleByEscape  : dismissibleByEscape,
        scope                : scope,
        preserveOnLoginReset : preserveOnLoginReset,
        layer                : layer,
        draftId              : draftId,
        revision             : existing.revision + 1,
    });

    const nextOverlays = prev.overlayStack.slice();
    nextOverlays[index] = updated;

    const nextSnapshot: AppSessions_NavigationTypes.NavigationSnapshot = Object.freeze({
        mainStack    : prev.mainStack,
        currentRoute : prev.currentRoute,
        overlayStack : Object.freeze(nextOverlays),
        revision     : prev.revision + 1,
    });
    _commitAndGc(nextSnapshot, []);
    return true;
}

export function closeOverlay(
    overlayId : string,
    reason    : AppSessions_NavigationTypes.OverlayCloseReason = "close",
): boolean {
    const prev = _store.getSnapshot();
    const { kept, removed } = _partitionOverlays(prev.overlayStack, entry => entry.overlayId === overlayId);
    if (removed.length === 0) {
        return false;
    }

    const dismissals = _extractDismissals(removed, reason);
    const nextSnapshot: AppSessions_NavigationTypes.NavigationSnapshot = Object.freeze({
        mainStack    : prev.mainStack,
        currentRoute : prev.currentRoute,
        overlayStack : kept,
        revision     : prev.revision + 1,
    });
    _commitAndGc(nextSnapshot, dismissals);
    return true;
}

export function closeTopOverlay(
    reason : AppSessions_NavigationTypes.OverlayCloseReason = "close",
): boolean {
    const overlayStack = _store.getSnapshot().overlayStack;
    if (overlayStack.length === 0) {
        return false;
    }
    return closeOverlay(overlayStack[overlayStack.length - 1].overlayId, reason);
}

export function closeTopDismissibleOverlay(
    reason : AppSessions_NavigationTypes.OverlayCloseReason = "escape",
): boolean {
    const overlayStack = _store.getSnapshot().overlayStack;
    for (let i = overlayStack.length - 1; i >= 0; --i) {
        const entry = overlayStack[i];
        if (entry.dismissibleByEscape) {
            return closeOverlay(entry.overlayId, reason);
        }
        if (entry.blocking) {
            return false;
        }
    }
    return false;
}

export function clearOverlays(options?: ClearOverlaysOptions): number {
    const prev = _store.getSnapshot();
    const includeGlobal = options?.includeGlobal ?? true;
    const preserveLoginResetEntries = options?.preserveLoginResetEntries ?? false;
    const reason = options?.reason ?? "close";

    const { kept, removed } = _partitionOverlays(
        prev.overlayStack,
        entry => (includeGlobal || (entry.scope === "route"))
            && !(preserveLoginResetEntries && entry.preserveOnLoginReset),
    );
    if (removed.length === 0) {
        return 0;
    }

    const dismissals = _extractDismissals(removed, reason);
    const nextSnapshot: AppSessions_NavigationTypes.NavigationSnapshot = Object.freeze({
        mainStack    : prev.mainStack,
        currentRoute : prev.currentRoute,
        overlayStack : kept,
        revision     : prev.revision + 1,
    });
    _commitAndGc(nextSnapshot, dismissals);
    return removed.length;
}

export function resetForTest(): void {
    const dismissals = _extractDismissals(_store.getSnapshot().overlayStack, "reset");
    for (const [overlayId, onDismiss] of _dismissHandlers) {
        dismissals.push({
            overlayId : overlayId,
            onDismiss : onDismiss,
            reason    : "reset",
        });
    }
    _dismissHandlers.clear();
    _nextOverlaySeq = 0;
    _store.reset(true);
    AppSessions_SessionDraftStore.retainOnly(new Set());
    _invokeDismissals(dismissals);
}
