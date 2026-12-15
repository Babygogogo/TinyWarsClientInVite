import {
    GamePanels_Manager,
    type GamePanels_Types,
    type Ui_Interfaces_IUiPanel,
} from "../internal.ts";

export interface ReactPanelEntry<T = unknown> {
    componentKey : string;
    config       : GamePanels_Types.PanelConfig<T>;
    openData     : T;
    openedAt     : number;
}

type AnyPanelConfig     = GamePanels_Types.PanelConfig<unknown>;
type PanelAdapter<T>    = Ui_Interfaces_IUiPanel.IUiPanel<T> & {
    _previousOpenData? : T;
    _openData?         : T;
};

let _isEnabled                              = false;
let _snapshot : readonly ReactPanelEntry[]  = [];
const _registeredKeys                       = new Map<AnyPanelConfig, string>();
const _openEntries                          = new Map<AnyPanelConfig, ReactPanelEntry>();
const _adapters                             = new Map<AnyPanelConfig, PanelAdapter<unknown>>();
const _managedAdapters                      = new WeakSet<object>();
const _listeners                            = new Set<() => void>();

export function setIsEnabled(enabled: boolean): void {
    if (_isEnabled === enabled) {
        return;
    }
    _isEnabled = enabled;
    _emitChange();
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

function _rebuildSnapshot(): void {
    _snapshot = Array.from(_openEntries.values());
}

function _emitChange(): void {
    for (const listener of _listeners) {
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
                });
                _rebuildSnapshot();
                _emitChange();
            }
        },
    };

    _managedAdapters.add(adapter);
    return adapter as unknown as PanelAdapter<T>;
}
