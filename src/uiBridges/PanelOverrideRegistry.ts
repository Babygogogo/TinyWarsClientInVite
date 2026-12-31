import {
    Logger,
    type AppSessions_NavigationTypes,
    type UiBridges_PanelOpenDataMap,
} from "../internal.ts";

export type AnyPanelId = UiBridges_PanelOpenDataMap.KnownPanelId | (string & {});

export interface PanelOverrideContext {
    panelId      : string;
    layer        : number;
    notifyClosed : () => void;
}

export interface PanelOverrideHandler<T = unknown> {
    open  : (openData: T, context: PanelOverrideContext) => void | Promise<void>;
    close : () => void | Promise<void>;
}

export type PanelOverrideChangeEvent =
    | { readonly type : "registered"; readonly panelId : string }
    | { readonly type : "unregistered"; readonly panelId : string }
    | { readonly type : "reset" };

export type PanelOverrideChangeListener = (event: PanelOverrideChangeEvent) => void;

export interface PanelOverrideRegisterOptions {
    readonly sliceId? : string;
}

export type PanelOverrideSnapshot = Readonly<{
    registeredPanelIds   : readonly string[];
    registeredRouteTypes : readonly ReactRouteType[];
    disabledSlices       : readonly string[];
    revision             : number;
}>;

export type PanelOverrideSnapshotListener = (snapshot: PanelOverrideSnapshot) => void;

export type ReactRouteType = Exclude<AppSessions_NavigationTypes.MainRoute["type"], "Boot">;

export type ReactRouteMatcher<T extends ReactRouteType = ReactRouteType> = (
    route: Extract<AppSessions_NavigationTypes.MainRoute, { readonly type : T }>,
) => boolean;

export interface ReactRouteRegisterOptions<T extends ReactRouteType = ReactRouteType> {
    readonly sliceId? : string;
    readonly match?   : ReactRouteMatcher<T>;
}

interface OverrideEntry {
    readonly token   : number;
    readonly handler : PanelOverrideHandler<unknown>;
    readonly sliceId : string | null;
}

interface ReactRouteEntry {
    readonly token   : number;
    readonly sliceId : string | null;
    readonly match   : ((route: AppSessions_NavigationTypes.MainRoute) => boolean) | null;
}

const _EMPTY_STRING_LIST: readonly string[]           = Object.freeze([]);
const _EMPTY_ROUTE_TYPE_LIST: readonly ReactRouteType[] = Object.freeze([]);
const _overrideMap                                    = new Map<string, OverrideEntry>();
const _reactRouteMap                                  = new Map<ReactRouteType, ReactRouteEntry[]>();
const _changeListeners                                = new Set<PanelOverrideChangeListener>();
const _snapshotListeners                              = new Set<PanelOverrideSnapshotListener>();
let _disabledSliceSet                                 = new Set<string>();
let _disabledSlices: readonly string[]                = _EMPTY_STRING_LIST;
let _nextToken                                        = 0;
let _snapshotRevision                                 = 0;
let _snapshot: PanelOverrideSnapshot                  = Object.freeze({
    registeredPanelIds   : _EMPTY_STRING_LIST,
    registeredRouteTypes : _EMPTY_ROUTE_TYPE_LIST,
    disabledSlices       : _EMPTY_STRING_LIST,
    revision             : 0,
});

function _normalizeSliceId(raw: string | undefined): string | null {
    if (typeof raw !== "string") {
        return null;
    }
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
}

function _normalizeDisabledSlices(slices: readonly string[]): readonly string[] {
    if (slices.length === 0) {
        return _EMPTY_STRING_LIST;
    }
    const unique = new Set<string>();
    for (const item of slices) {
        if (typeof item !== "string") {
            continue;
        }
        const trimmed = item.trim();
        if (trimmed.length > 0) {
            unique.add(trimmed);
        }
    }
    return unique.size === 0
        ? _EMPTY_STRING_LIST
        : Object.freeze(Array.from(unique).sort());
}

function _areStringArraysEqual(a: readonly string[], b: readonly string[]): boolean {
    if (a === b) {
        return true;
    }
    if (a.length !== b.length) {
        return false;
    }
    for (let i = 0; i < a.length; ++i) {
        if (a[i] !== b[i]) {
            return false;
        }
    }
    return true;
}

function _isPanelOrSliceDisabled(panelId: string, sliceId: string | null): boolean {
    if (_disabledSliceSet.has("*")) {
        return true;
    }
    if (_disabledSliceSet.has(panelId)) {
        return true;
    }
    return (sliceId !== null) && _disabledSliceSet.has(sliceId);
}

function _isEntryActive(panelId: string, entry: OverrideEntry): boolean {
    return !_isPanelOrSliceDisabled(panelId, entry.sliceId);
}

function _collectActivePanelIds(): string[] {
    const activeIds: string[] = [];
    for (const [panelId, entry] of _overrideMap.entries()) {
        if (_isEntryActive(panelId, entry)) {
            activeIds.push(panelId);
        }
    }
    return activeIds;
}

function _isRouteEntryEnabled(routeType: ReactRouteType, entry: ReactRouteEntry): boolean {
    if (_disabledSliceSet.has("*") || _disabledSliceSet.has(routeType)) {
        return false;
    }
    return (entry.sliceId === null) || (!_disabledSliceSet.has(entry.sliceId));
}

function _collectActiveRouteTypes(): ReactRouteType[] {
    if (_disabledSliceSet.has("*")) {
        return [];
    }
    const activeRouteTypes: ReactRouteType[] = [];
    for (const [routeType, entries] of _reactRouteMap.entries()) {
        if (_disabledSliceSet.has(routeType)) {
            continue;
        }
        if (entries.some(entry => (entry.sliceId === null) || (!_disabledSliceSet.has(entry.sliceId)))) {
            activeRouteTypes.push(routeType);
        }
    }
    return activeRouteTypes;
}

function _findMatchedReactRouteEntry(route: AppSessions_NavigationTypes.MainRoute): ReactRouteEntry | null {
    if (route.type === "Boot") {
        return null;
    }
    const entries = _reactRouteMap.get(route.type);
    if ((entries == null) || (entries.length === 0)) {
        return null;
    }
    for (const entry of entries) {
        if (entry.match === null) {
            return entry;
        }
        try {
            if (entry.match(route)) {
                return entry;
            }
        } catch (error) {
            Logger.warn(`[PanelOverrideRegistry] React route matcher threw for "${route.type}":`, error);
        }
    }
    return null;
}

function _syncSnapshot(): void {
    const activeIds = _collectActivePanelIds();
    const nextIds = activeIds.length === 0
        ? _EMPTY_STRING_LIST
        : Object.freeze(activeIds.sort());
    const activeRouteTypes = _collectActiveRouteTypes();
    const nextRouteTypes = activeRouteTypes.length === 0
        ? _EMPTY_ROUTE_TYPE_LIST
        : Object.freeze(activeRouteTypes.sort());
    ++_snapshotRevision;
    _snapshot = Object.freeze({
        registeredPanelIds   : nextIds,
        registeredRouteTypes : nextRouteTypes,
        disabledSlices       : _disabledSlices,
        revision             : _snapshotRevision,
    });
    for (const listener of Array.from(_snapshotListeners)) {
        if (_snapshotListeners.has(listener)) {
            listener(_snapshot);
        }
    }
}

function _emitChange(event: PanelOverrideChangeEvent): void {
    const listeners = Array.from(_changeListeners);
    for (const listener of listeners) {
        if (_changeListeners.has(listener)) {
            listener(event);
        }
    }
}

export function registerOverride<K extends UiBridges_PanelOpenDataMap.KnownPanelId>(
    panelId  : K,
    handler  : PanelOverrideHandler<UiBridges_PanelOpenDataMap.KnownPanelOpenDataMap[K]>,
    options? : PanelOverrideRegisterOptions,
): () => void;
export function registerOverride<T = unknown, P extends string = string>(
    panelId  : P extends UiBridges_PanelOpenDataMap.KnownPanelId ? never : P,
    handler  : PanelOverrideHandler<T>,
    options? : PanelOverrideRegisterOptions,
): () => void;
export function registerOverride(
    panelId  : string,
    handler  : PanelOverrideHandler<never>,
    options? : PanelOverrideRegisterOptions,
): () => void {
    if (_overrideMap.has(panelId)) {
        throw new Error(`PanelOverrideRegistry.registerOverride() duplicate override for panelId: ${panelId}.`);
    }

    const token = ++_nextToken;
    const entry: OverrideEntry = {
        token   : token,
        handler : handler as PanelOverrideHandler<unknown>,
        sliceId : _normalizeSliceId(options?.sliceId),
    };
    _overrideMap.set(panelId, entry);
    if (_isEntryActive(panelId, entry)) {
        _syncSnapshot();
        _emitChange({
            type    : "registered",
            panelId : panelId,
        });
    }

    return () => {
        const current = _overrideMap.get(panelId);
        if ((current == null) || (current.token !== token)) {
            return;
        }

        const wasActive = _isEntryActive(panelId, current);
        _overrideMap.delete(panelId);
        if (wasActive) {
            _syncSnapshot();
            _emitChange({
                type    : "unregistered",
                panelId : panelId,
            });
        }
    };
}

export function unregisterOverride(panelId: AnyPanelId): boolean {
    const current = _overrideMap.get(panelId);
    if (current == null) {
        return false;
    }

    const wasActive = _isEntryActive(panelId, current);
    _overrideMap.delete(panelId);
    if (wasActive) {
        _syncSnapshot();
        _emitChange({
            type    : "unregistered",
            panelId : panelId,
        });
    }
    return true;
}

export function setDisabledSlices(slices: readonly string[]): boolean {
    const nextSlices = _normalizeDisabledSlices(slices);
    if (_areStringArraysEqual(_disabledSlices, nextSlices)) {
        return false;
    }

    const wasActiveMap = new Map<string, boolean>();
    for (const [panelId, entry] of _overrideMap.entries()) {
        wasActiveMap.set(panelId, _isEntryActive(panelId, entry));
    }

    _disabledSlices = nextSlices;
    _disabledSliceSet = new Set(nextSlices);

    const transitionEvents: PanelOverrideChangeEvent[] = [];
    for (const panelId of Array.from(_overrideMap.keys()).sort()) {
        const entry = _overrideMap.get(panelId);
        if (entry == null) {
            continue;
        }
        const wasActive = wasActiveMap.get(panelId) === true;
        const isActive = _isEntryActive(panelId, entry);
        if (wasActive && (!isActive)) {
            transitionEvents.push({
                type    : "unregistered",
                panelId : panelId,
            });
        } else if ((!wasActive) && isActive) {
            transitionEvents.push({
                type    : "registered",
                panelId : panelId,
            });
        }
    }

    _syncSnapshot();
    for (const event of transitionEvents) {
        _emitChange(event);
    }
    return true;
}

export function getDisabledSlices(): readonly string[] {
    return _disabledSlices;
}

export function isSliceDisabled(sliceId: string): boolean {
    if (_disabledSliceSet.has("*")) {
        return true;
    }
    const normalized = _normalizeSliceId(sliceId);
    return (normalized !== null) && _disabledSliceSet.has(normalized);
}

export function isPanelOverrideDisabled(panelId: AnyPanelId): boolean {
    const entry = _overrideMap.get(panelId);
    return _isPanelOrSliceDisabled(panelId, entry?.sliceId ?? null);
}

export function getOverride(panelId: AnyPanelId): PanelOverrideHandler<unknown> | null {
    const entry = _overrideMap.get(panelId);
    if ((entry == null) || (!_isEntryActive(panelId, entry))) {
        return null;
    }
    return entry.handler;
}

export function hasOverride(panelId: AnyPanelId): boolean {
    const entry = _overrideMap.get(panelId);
    return (entry != null) && _isEntryActive(panelId, entry);
}

export function registerReactRoute<T extends ReactRouteType>(
    routeType : T,
    options?  : ReactRouteRegisterOptions<T>,
): () => void {
    if ((routeType as string) === "Boot") {
        throw new Error(`PanelOverrideRegistry.registerReactRoute() does not allow registering routeType "Boot".`);
    }

    const rawMatcher = options?.match ?? null;
    const match = rawMatcher === null
        ? null
        : (route: AppSessions_NavigationTypes.MainRoute): boolean => rawMatcher(route as Extract<AppSessions_NavigationTypes.MainRoute, { readonly type : T }>);
    const existing = _reactRouteMap.get(routeType);
    if ((existing != null) && (existing.length > 0)) {
        if (existing.some(item => item.match === null)) {
            throw new Error(`PanelOverrideRegistry.registerReactRoute() duplicate route registration for routeType: ${routeType}.`);
        }
        if (match === null) {
            throw new Error(`PanelOverrideRegistry.registerReactRoute() cannot mix whole-route and matcher registrations for routeType: ${routeType}.`);
        }
    }

    const token = ++_nextToken;
    const entry: ReactRouteEntry = {
        token   : token,
        sliceId : _normalizeSliceId(options?.sliceId),
        match   : match,
    };
    if (existing == null) {
        _reactRouteMap.set(routeType, [entry]);
    } else {
        existing.push(entry);
    }

    if (_isRouteEntryEnabled(routeType, entry)) {
        _syncSnapshot();
    }

    let isUnregistered = false;
    return () => {
        if (isUnregistered) {
            return;
        }
        isUnregistered = true;

        const currentEntries = _reactRouteMap.get(routeType);
        if (currentEntries == null) {
            return;
        }
        const index = currentEntries.findIndex(item => item.token === token);
        if (index < 0) {
            return;
        }
        const [removed] = currentEntries.splice(index, 1);
        if (currentEntries.length === 0) {
            _reactRouteMap.delete(routeType);
        }
        if ((removed != null) && _isRouteEntryEnabled(routeType, removed)) {
            _syncSnapshot();
        }
    };
}

export function isRouteOwnedByReact(route: AppSessions_NavigationTypes.MainRoute): boolean {
    if (route.type === "Boot") {
        return false;
    }
    if (_disabledSliceSet.has("*") || _disabledSliceSet.has(route.type)) {
        return false;
    }
    const entry = _findMatchedReactRouteEntry(route);
    if (entry == null) {
        return false;
    }
    return (entry.sliceId === null) || (!_disabledSliceSet.has(entry.sliceId));
}

export function getMatchedReactRouteSliceId(route: AppSessions_NavigationTypes.MainRoute): string | null {
    const entry = _findMatchedReactRouteEntry(route);
    if (entry == null) {
        return null;
    }
    return entry.sliceId ?? route.type;
}

export function getRegisteredPanelIds(): string[] {
    return _collectActivePanelIds();
}

export function getSnapshot(): PanelOverrideSnapshot {
    return _snapshot;
}

export function subscribe(listener: PanelOverrideSnapshotListener): () => void {
    _snapshotListeners.add(listener);

    let isUnsubscribed = false;
    return () => {
        if (isUnsubscribed) {
            return;
        }
        isUnsubscribed = true;
        _snapshotListeners.delete(listener);
    };
}

export function subscribeChange(listener: PanelOverrideChangeListener): () => void {
    _changeListeners.add(listener);

    let isUnsubscribed = false;
    return () => {
        if (isUnsubscribed) {
            return;
        }
        isUnsubscribed = true;
        _changeListeners.delete(listener);
    };
}

export function resetForTest(): void {
    const hadSnapshotState = (_snapshot.registeredPanelIds.length > 0)
        || (_snapshot.registeredRouteTypes.length > 0)
        || (_disabledSlices.length > 0);
    _overrideMap.clear();
    _reactRouteMap.clear();
    _disabledSliceSet = new Set<string>();
    _disabledSlices = _EMPTY_STRING_LIST;
    if (hadSnapshotState) {
        _syncSnapshot();
    }
    _emitChange({ type : "reset" });
}
