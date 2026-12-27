import type { UiBridges_PanelOpenDataMap } from "../internal.ts";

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

interface OverrideEntry {
    readonly token   : number;
    readonly handler : PanelOverrideHandler<unknown>;
}

const _overrideMap     = new Map<string, OverrideEntry>();
const _changeListeners = new Set<PanelOverrideChangeListener>();
let _nextToken         = 0;

function _emitChange(event: PanelOverrideChangeEvent): void {
    const listeners = Array.from(_changeListeners);
    for (const listener of listeners) {
        if (_changeListeners.has(listener)) {
            listener(event);
        }
    }
}

export function registerOverride<K extends UiBridges_PanelOpenDataMap.KnownPanelId>(
    panelId : K,
    handler : PanelOverrideHandler<UiBridges_PanelOpenDataMap.KnownPanelOpenDataMap[K]>,
): () => void;
export function registerOverride<T = unknown, P extends string = string>(
    panelId : P extends UiBridges_PanelOpenDataMap.KnownPanelId ? never : P,
    handler : PanelOverrideHandler<T>,
): () => void;
export function registerOverride(
    panelId : string,
    handler : PanelOverrideHandler<never>,
): () => void {
    if (_overrideMap.has(panelId)) {
        throw new Error(`PanelOverrideRegistry.registerOverride() duplicate override for panelId: ${panelId}.`);
    }

    const token = ++_nextToken;
    _overrideMap.set(panelId, {
        token   : token,
        handler : handler as PanelOverrideHandler<unknown>,
    });
    _emitChange({
        type    : "registered",
        panelId : panelId,
    });

    return () => {
        const current = _overrideMap.get(panelId);
        if ((current == null) || (current.token !== token)) {
            return;
        }

        _overrideMap.delete(panelId);
        _emitChange({
            type    : "unregistered",
            panelId : panelId,
        });
    };
}

export function unregisterOverride(panelId: AnyPanelId): boolean {
    if (!_overrideMap.has(panelId)) {
        return false;
    }

    _overrideMap.delete(panelId);
    _emitChange({
        type    : "unregistered",
        panelId : panelId,
    });
    return true;
}

export function getOverride(panelId: AnyPanelId): PanelOverrideHandler<unknown> | null {
    return _overrideMap.get(panelId)?.handler ?? null;
}

export function hasOverride(panelId: AnyPanelId): boolean {
    return _overrideMap.has(panelId);
}

export function getRegisteredPanelIds(): string[] {
    return Array.from(_overrideMap.keys());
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
    _overrideMap.clear();
    _emitChange({ type : "reset" });
}
