import {
    GamePanels_Manager,
    type GamePanels_Types,
    type Graphics_Constants,
    type Ui_Interfaces_IUiPanel,
} from "../internal.ts";

export interface ReactPanelEntry<T = unknown> {
    componentKey : string;
    config       : GamePanels_Types.PanelConfig<T>;
    openData     : T;
    openedAt     : number;
    order        : number;
}

export interface ActiveEgretPanelEntry {
    config : GamePanels_Types.PanelConfig<unknown>;
    layer  : Graphics_Constants.DisplayLayerId;
    order  : number;
}

export interface ReactFloatTextItem {
    id        : number;
    text      : string;
    createdAt : number;
}

type AnyPanelConfig     = GamePanels_Types.PanelConfig<unknown>;
type PanelAdapter<T>    = Ui_Interfaces_IUiPanel.IUiPanel<T> & {
    _previousOpenData? : T;
    _openData?         : T;
};

const MAX_FLOAT_TEXT_COUNT = 6;

let _isEnabled                                      = true;
let _orderCounter                                   = 0;
let _snapshot : readonly ReactPanelEntry[]          = [];
const _registeredKeys                               = new Map<AnyPanelConfig, string>();
const _openEntries                                  = new Map<AnyPanelConfig, ReactPanelEntry>();
const _activeEgretPanels                            = new Map<AnyPanelConfig, ActiveEgretPanelEntry>();
let _topEgretPanel : ActiveEgretPanelEntry | null   = null;
const _adapters                                     = new Map<AnyPanelConfig, PanelAdapter<unknown>>();
const _managedAdapters                              = new WeakSet<object>();
const _listeners                                    = new Set<() => void>();

let _hasFloatTextHost                               = false;
let _floatTextCounter                               = 0;
let _floatTextList : ReactFloatTextItem[]           = [];
let _floatTextSnapshot : readonly ReactFloatTextItem[] = [];
const _floatTextListeners                           = new Set<() => void>();

export function setIsEnabled(enabled: boolean): void {
    if (_isEnabled === enabled) {
        return;
    }
    _isEnabled = enabled;
    _emitChange();
    _emitFloatTextChange();
}

export function getIsEnabled(): boolean {
    return _isEnabled;
}

export function registerPanel<T>(config: GamePanels_Types.PanelConfig<T>, componentKey: string): void {
    _registeredKeys.set(config as AnyPanelConfig, componentKey);
}

export function hasRegisteredPanel(config: AnyPanelConfig): boolean {
    return _registeredKeys.has(config);
}

export function shouldHandlePanel(config: AnyPanelConfig): boolean {
    return (_isEnabled) && (_registeredKeys.has(config));
}

export function openPanel<T>(config: GamePanels_Types.PanelConfig<T>, openData: T): Ui_Interfaces_IUiPanel.IUiPanel<T> {
    const keyConfig     = config as AnyPanelConfig;
    const componentKey  = _registeredKeys.get(keyConfig) ?? config.skinName;
    const prevEntry     = _openEntries.get(keyConfig);
    const entry         : ReactPanelEntry<T> = {
        componentKey : componentKey,
        config       : config,
        openData     : openData,
        openedAt     : prevEntry?.openedAt ?? Date.now(),
        order        : ++_orderCounter,
    };
    _openEntries.set(keyConfig, entry as ReactPanelEntry);

    let adapter = _adapters.get(keyConfig) as PanelAdapter<T> | undefined;
    if (adapter == null) {
        adapter = _createAdapter(config, openData);
        _adapters.set(keyConfig, adapter as PanelAdapter<unknown>);
    } else {
        adapter._previousOpenData   = adapter._openData;
        adapter._openData           = openData;
    }

    _rebuildSnapshot();
    _emitChange();
    return adapter;
}

export function closePanel<T>(config: GamePanels_Types.PanelConfig<T>): void {
    const keyConfig = config as AnyPanelConfig;
    if (!_openEntries.has(keyConfig)) {
        return;
    }

    _openEntries.delete(keyConfig);
    _rebuildSnapshot();
    _emitChange();
}

export function isManagedAdapter(panel: unknown): boolean {
    return (typeof panel === "object") && (panel !== null) && (_managedAdapters.has(panel));
}

export function subscribe(listener: () => void): () => void {
    _listeners.add(listener);
    return () => {
        _listeners.delete(listener);
    };
}

export function getSnapshot(): readonly ReactPanelEntry[] {
    return _snapshot;
}

export function notifyEgretPanelOpened<T>(config: GamePanels_Types.PanelConfig<T>): void {
    const keyConfig = config as AnyPanelConfig;
    _activeEgretPanels.set(keyConfig, {
        config : keyConfig,
        layer  : config.layer,
        order  : ++_orderCounter,
    });
    _recomputeTopEgretPanel();
    _emitChange();
}

export function notifyEgretPanelClosed<T>(config: GamePanels_Types.PanelConfig<T>): void {
    const keyConfig = config as AnyPanelConfig;
    if (!_activeEgretPanels.has(keyConfig)) {
        return;
    }
    _activeEgretPanels.delete(keyConfig);
    _recomputeTopEgretPanel();
    _emitChange();
}

export function getTopEgretPanel(): ActiveEgretPanelEntry | null {
    return _topEgretPanel;
}

export function isReactPanelBelowTopEgret(entry: ReactPanelEntry): boolean {
    if (_topEgretPanel == null) {
        return false;
    }
    if (entry.config.layer > _topEgretPanel.layer) {
        return true;
    }
    return (entry.config.layer === _topEgretPanel.layer) && (entry.order < _topEgretPanel.order);
}

export function setHasFloatTextHost(hasHost: boolean): void {
    if (_hasFloatTextHost === hasHost) {
        return;
    }
    _hasFloatTextHost = hasHost;
    _emitFloatTextChange();
}

export function shouldHandleFloatText(): boolean {
    return (_isEnabled) && (_hasFloatTextHost);
}

export function pushFloatText(text: string): number {
    const id    = ++_floatTextCounter;
    const item  : ReactFloatTextItem = {
        id        : id,
        text      : text,
        createdAt : Date.now(),
    };
    const nextList = [..._floatTextList, item];
    if (nextList.length > MAX_FLOAT_TEXT_COUNT) {
        nextList.splice(0, nextList.length - MAX_FLOAT_TEXT_COUNT);
    }
    _floatTextList      = nextList;
    _floatTextSnapshot  = nextList.slice();
    _emitFloatTextChange();
    return id;
}

export function dismissFloatText(id: number): void {
    const idx = _floatTextList.findIndex(item => item.id === id);
    if (idx < 0) {
        return;
    }
    const nextList      = _floatTextList.filter(item => item.id !== id);
    _floatTextList      = nextList;
    _floatTextSnapshot  = nextList.slice();
    _emitFloatTextChange();
}

export function clearFloatTexts(): void {
    if (_floatTextList.length === 0) {
        return;
    }
    _floatTextList      = [];
    _floatTextSnapshot  = [];
    _emitFloatTextChange();
}

export function subscribeFloatText(listener: () => void): () => void {
    _floatTextListeners.add(listener);
    return () => {
        _floatTextListeners.delete(listener);
    };
}

export function getFloatTextSnapshot(): readonly ReactFloatTextItem[] {
    return _floatTextSnapshot;
}

function _rebuildSnapshot(): void {
    _snapshot = Array.from(_openEntries.values());
}

function _recomputeTopEgretPanel(): void {
    let best: ActiveEgretPanelEntry | null = null;
    for (const entry of _activeEgretPanels.values()) {
        if ((best == null)
            || (entry.layer < best.layer)
            || ((entry.layer === best.layer) && (entry.order > best.order))
        ) {
            best = entry;
        }
    }
    _topEgretPanel = best;
}

function _emitChange(): void {
    for (const listener of _listeners) {
        listener();
    }
}

function _emitFloatTextChange(): void {
    for (const listener of _floatTextListeners) {
        listener();
    }
}

function _createAdapter<T>(
    config: GamePanels_Types.PanelConfig<T>,
    initialOpenData: T,
): PanelAdapter<T> {
    let currentConfig   = config;
    const adapter       = {
        _previousOpenData : undefined as T | undefined,
        _openData         : initialOpenData as T | undefined,
        setPanelConfig    : function (nextConfig: GamePanels_Types.PanelConfig<T>): void {
            currentConfig = nextConfig;
        },
        getPanelConfig : function (): GamePanels_Types.PanelConfig<T> {
            return currentConfig;
        },
        closePanel : function (): void {
            GamePanels_Manager.closePanel(currentConfig);
        },
        resize : function (): void {
            // React DOM layout responds automatically via CSS viewport sizing.
        },
        open : async function (): Promise<void> {
            // React state is already mounted via openPanel().
        },
        close : async function (): Promise<void> {
            // React state is already unmounted via closePanel().
        },
        getPreviousOpenData : function (): T | undefined {
            return adapter._previousOpenData;
        },
        getOpenData : function (): T | undefined {
            return adapter._openData;
        },
        setOpenData : function (data: T | undefined): void {
            adapter._previousOpenData   = adapter._openData;
            adapter._openData           = data;
        },
        applyOpenData : function (): void {
            const keyConfig = currentConfig as AnyPanelConfig;
            const existing  = _openEntries.get(keyConfig);
            if (existing) {
                _openEntries.set(keyConfig, {
                    componentKey : existing.componentKey,
                    config       : existing.config,
                    openData     : adapter._openData,
                    openedAt     : existing.openedAt,
                    order        : existing.order,
                });
                _rebuildSnapshot();
                _emitChange();
            }
        },
    };

    _managedAdapters.add(adapter);
    return adapter as unknown as PanelAdapter<T>;
}
