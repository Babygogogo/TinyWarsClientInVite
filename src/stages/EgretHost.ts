import {
    Egret_Egret,
    Egret_Sys,
    Egret_Web,
    Helpers_Compatibility,
    Helpers_FrameScheduler,
    Logger,
    Notifications_Dispatcher,
    ResManager,
    Stages_StageManager,
    UiBridges_BoardViewFactory,
    UiBridges_CanvasSurfaceBridge,
} from "../internalBoard.ts";

export type TimeoutHandle = ReturnType<typeof globalThis.setTimeout>;

const UNRECOVERABLE_TIMEOUT_MS = 8_000;

export type WebPlayer = {
    canvas          : HTMLCanvasElement;
    webTouchHandler : Egret_Web.WebTouchHandler;
};

export interface EgretHostSnapshot {
    readonly isBooted               : boolean;
    readonly isConfigLoaded         : boolean;
    readonly isLegacySkinsLoaded    : boolean;
    readonly isLegacyMainLoaded     : boolean;
    readonly activeRenderLeaseCount : number;
    readonly isRenderLoopAttached   : boolean;
    readonly webglContextState      : UiBridges_CanvasSurfaceBridge.WebGlContextState;
    readonly contextLostCount       : number;
    readonly contextRestoredCount   : number;
    readonly revision               : number;
}

export type EgretHostListener = (snapshot: EgretHostSnapshot) => void;

export interface EgretHostBootOptions {
    readonly screenAdapterMode?: Stages_StageManager.ScreenAdapterMode;
}

export interface EgretHostRuntimeAdapter {
    runEgret                         : (options: Egret_Web.RunEgretOptions) => void | Promise<void>;
    queryWebPlayer                   : () => WebPlayer | null;
    initStageManager                 : (stage: Egret_Egret.Stage, options?: EgretHostBootOptions) => void;
    setScreenAdapterMode             : (mode: Stages_StageManager.ScreenAdapterMode) => void;
    setStageScale                    : (scale: number) => void;
    tickEgret                        : () => void;
    checkIsWebGl                     : () => boolean;
    ensureConfigLoaded               : () => Promise<void>;
    ensureLegacySkinsLoaded          : () => Promise<void>;
    ensureLegacyMainGroupLoaded      : () => Promise<void>;
    checkIsConfigLoaded              : () => boolean;
    checkIsLegacySkinsLoaded         : () => boolean;
    checkIsLoadedMainResource        : () => boolean;
    getDevicePixelRatio              : () => number;
    setCanvasActive?                 : (isActive: boolean) => void;
    attachWebGlContextListeners?     : (listener: Egret_Web.WebGlContextLifecycleListener) => () => void;
    requestWebGlRedraw?              : () => void;
    resetTextureReloadFailures?      : () => void;
    isGameHidden?                    : () => boolean;
    addVisibilityListeners?          : (handlers: { readonly onHidden: () => void; readonly onShown: () => void; }) => () => void;
    addNetworkConnectedListener?     : (handler: () => void) => () => void;
    setTimeout?                      : (callback: () => void, delayMs: number) => TimeoutHandle;
    clearTimeout?                    : (handle: TimeoutHandle) => void;
    reportWebGlContextLost?          : () => void;
    reportWebGlContextRestored?      : () => void;
    reportWebGlContextUnrecoverable? : () => void;
}

type EgretPlayerContainer = Element & {
    ["egret-player"]?: WebPlayer;
};

type BackingStoreCanvasContext = Egret_Sys.CanvasContext & {
    backingStorePixelRatio?       : number;
    webkitBackingStorePixelRatio? : number;
    mozBackingStorePixelRatio?    : number;
    msBackingStorePixelRatio?     : number;
    oBackingStorePixelRatio?      : number;
};

const _defaultRuntimeAdapter: EgretHostRuntimeAdapter = {
    runEgret       : options => Egret_Egret.runEgret(options),
    queryWebPlayer : () => {
        if (typeof document === "undefined") {
            return null;
        }
        const containerList = document.querySelectorAll(".egret-player");
        const container     = containerList[0] as EgretPlayerContainer | undefined;
        return container?.["egret-player"] ?? null;
    },
    initStageManager            : (stage, options) => Stages_StageManager.init(stage, options),
    setScreenAdapterMode        : mode => Stages_StageManager.setScreenAdapterMode(mode),
    setStageScale               : scale => Stages_StageManager.setStageScale(scale),
    tickEgret                   : () => Egret_Sys.SystemTicker.instance.update(),
    checkIsWebGl                : () => Egret_Egret.Capabilities.renderMode === "webgl",
    ensureConfigLoaded          : () => ResManager.ensureConfigLoaded(),
    ensureLegacySkinsLoaded     : () => ResManager.ensureLegacySkinsLoaded(),
    ensureLegacyMainGroupLoaded : () => ResManager.ensureLegacyMainGroupLoaded(),
    checkIsConfigLoaded         : () => ResManager.checkIsConfigLoaded(),
    checkIsLegacySkinsLoaded    : () => ResManager.checkIsLegacySkinsLoaded(),
    checkIsLoadedMainResource   : () => ResManager.checkIsLoadedMainResource(),
    getDevicePixelRatio         : () => ((typeof window !== "undefined") && window.devicePixelRatio) || 1,
    setCanvasActive             : isActive => {
        UiBridges_CanvasSurfaceBridge.setCanvasActive(isActive);
    },
    attachWebGlContextListeners : listener => {
        const context = Egret_Web.WebGLRenderContext.instance;
        if (context == null) {
            return () => {};
        }
        return context.addContextLifecycleListener(listener);
    },
    requestWebGlRedraw : () => {
        Egret_Sys.RenderHelper.$requestRenderingFlag = true;
        if ((_bootedStage != null) && (_renderLeases.size > 0) && (!_isRequestingWebGlRedraw)) {
            _isRequestingWebGlRedraw = true;
            try {
                _runtimeAdapter.tickEgret();
            } finally {
                _isRequestingWebGlRedraw = false;
            }
        }
    },
    resetTextureReloadFailures : () => {
        Egret_Web.WebGLRenderContext.instance?.resetTextureReloadFailures();
    },
    isGameHidden           : () => Helpers_Compatibility.getIsGameHidden(),
    addVisibilityListeners : handlers => {
        const unsubscribeHidden = Notifications_Dispatcher.addEventListener("GameHidden", handlers.onHidden);
        const unsubscribeShown  = Notifications_Dispatcher.addEventListener("GameShown", handlers.onShown);
        let isRemoved = false;
        return () => {
            if (isRemoved) {
                return;
            }
            isRemoved = true;
            unsubscribeHidden();
            unsubscribeShown();
        };
    },
    addNetworkConnectedListener : handler => {
        const unsubscribe = Notifications_Dispatcher.addEventListener("NetworkConnected", handler);
        let isRemoved = false;
        return () => {
            if (isRemoved) {
                return;
            }
            isRemoved = true;
            unsubscribe();
        };
    },
    setTimeout : (callback, delayMs) => (
        typeof window !== "undefined"
            ? window.setTimeout(callback, delayMs)
            : globalThis.setTimeout(callback, delayMs)
    ),
    clearTimeout : handle => {
        if (typeof window !== "undefined") {
            window.clearTimeout(handle);
        } else {
            globalThis.clearTimeout(handle);
        }
    },
    reportWebGlContextLost          : () => UiBridges_CanvasSurfaceBridge.reportWebGlContextLost(),
    reportWebGlContextRestored      : () => UiBridges_CanvasSurfaceBridge.reportWebGlContextRestored(),
    reportWebGlContextUnrecoverable : () => UiBridges_CanvasSurfaceBridge.reportWebGlContextUnrecoverable(),
};

let _runtimeAdapter               : EgretHostRuntimeAdapter = _defaultRuntimeAdapter;
let _resetGeneration              = 0;
let _webPlayer                    : WebPlayer | null = null;
let _bootedStage                  : Egret_Egret.Stage | null = null;
let _bootPromise                  : Promise<Egret_Egret.Stage> | null = null;
let _boardReadyPromise            : Promise<Egret_Egret.Stage> | null = null;
let _legacyUiReadyPromise         : Promise<Egret_Egret.Stage> | null = null;
let _legacyMainResourcesPromise   : Promise<void> | null = null;
let _onEntryAddedToStage          : ((stage: Egret_Egret.Stage) => void) | null = null;
let _pendingBootScreenAdapterMode : Stages_StageManager.ScreenAdapterMode | undefined;
let _nextLeaseToken               = 0;
let _renderLoopHandle             : Helpers_FrameScheduler.FrameLoopHandle | null = null;
let _webglContextState            : UiBridges_CanvasSurfaceBridge.WebGlContextState = "ok";
let _contextLostCount             = 0;
let _contextRestoredCount         = 0;
let _unrecoverableTimerId         : TimeoutHandle | null = null;
let _detachWebGlRuntimeListeners  : (() => void) | null = null;
let _isRequestingWebGlRedraw      = false;
const _renderLeases               = new Map<number, string>();
const _listeners                  = new Set<EgretHostListener>();

let _snapshot: EgretHostSnapshot = Object.freeze({
    isBooted               : false,
    isConfigLoaded         : false,
    isLegacySkinsLoaded    : false,
    isLegacyMainLoaded     : false,
    activeRenderLeaseCount : 0,
    isRenderLoopAttached   : false,
    webglContextState      : "ok",
    contextLostCount       : 0,
    contextRestoredCount   : 0,
    revision               : 0,
});

class EgretEntryRoot extends Egret_Egret.DisplayObjectContainer {
    public constructor() {
        super();

        this.once(Egret_Egret.Event.ADDED_TO_STAGE, this._onAddedToStage, this);
    }

    private _onAddedToStage(): void {
        if (this.stage) {
            _onEntryAddedToStage?.(this.stage);
        }
    }
}

function _calculateCanvasScaleFactor(context: Egret_Sys.CanvasContext): number {
    const backingContext = context as BackingStoreCanvasContext;
    const backingStore =
        backingContext.backingStorePixelRatio ||
        backingContext.webkitBackingStorePixelRatio ||
        backingContext.mozBackingStorePixelRatio ||
        backingContext.msBackingStorePixelRatio ||
        backingContext.oBackingStorePixelRatio || 1;

    return _runtimeAdapter.getDevicePixelRatio() / backingStore;
}

function _createSnapshot(revision: number): EgretHostSnapshot {
    return Object.freeze({
        isBooted               : _bootedStage != null,
        isConfigLoaded         : _runtimeAdapter.checkIsConfigLoaded(),
        isLegacySkinsLoaded    : _runtimeAdapter.checkIsLegacySkinsLoaded(),
        isLegacyMainLoaded     : _runtimeAdapter.checkIsLoadedMainResource(),
        activeRenderLeaseCount : _renderLeases.size,
        isRenderLoopAttached   : _renderLoopHandle != null,
        webglContextState      : _webglContextState,
        contextLostCount       : _contextLostCount,
        contextRestoredCount   : _contextRestoredCount,
        revision               : revision,
    });
}

function _publishSnapshotIfChanged(onBeforeNotifyListeners?: () => void): EgretHostSnapshot {
    const prev = _snapshot;
    const next = _createSnapshot(prev.revision + 1);
    if (
        (next.isBooted === prev.isBooted)
        && (next.isConfigLoaded === prev.isConfigLoaded)
        && (next.isLegacySkinsLoaded === prev.isLegacySkinsLoaded)
        && (next.isLegacyMainLoaded === prev.isLegacyMainLoaded)
        && (next.activeRenderLeaseCount === prev.activeRenderLeaseCount)
        && (next.isRenderLoopAttached === prev.isRenderLoopAttached)
        && (next.webglContextState === prev.webglContextState)
        && (next.contextLostCount === prev.contextLostCount)
        && (next.contextRestoredCount === prev.contextRestoredCount)
    ) {
        return prev;
    }

    _snapshot = next;
    const prevCanvasActive = prev.activeRenderLeaseCount > 0;
    const nextCanvasActive = next.activeRenderLeaseCount > 0;
    if (nextCanvasActive !== prevCanvasActive) {
        _runtimeAdapter.setCanvasActive?.(nextCanvasActive);
    }
    onBeforeNotifyListeners?.();
    for (const listener of Array.from(_listeners)) {
        if (_listeners.has(listener)) {
            listener(next);
        }
    }
    return next;
}

function _clearUnrecoverableTimer(adapter: EgretHostRuntimeAdapter = _runtimeAdapter): void {
    const handle = _unrecoverableTimerId;
    if (handle == null) {
        return;
    }
    _unrecoverableTimerId = null;
    adapter.clearTimeout?.(handle);
}

function _startUnrecoverableTimer(generation: number): void {
    _clearUnrecoverableTimer();
    const adapter = _runtimeAdapter;
    const schedule = adapter.setTimeout;
    if (schedule == null) {
        return;
    }
    _unrecoverableTimerId = schedule(() => {
        _unrecoverableTimerId = null;
        if (
            (generation !== _resetGeneration)
            || (_bootedStage == null)
            || (_webglContextState !== "lost")
            || (_runtimeAdapter.isGameHidden?.() ?? false)
        ) {
            return;
        }
        _webglContextState = "unrecoverable";
        Logger.error("[EgretHost] WebGL context stayed lost in foreground for 8000ms; marking unrecoverable.");
        _publishSnapshotIfChanged(() => {
            _runtimeAdapter.reportWebGlContextUnrecoverable?.();
        });
    }, UNRECOVERABLE_TIMEOUT_MS);
}

function _attachWebGlRuntimeListeners(generation: number): void {
    if (_detachWebGlRuntimeListeners != null) {
        return;
    }
    const adapter = _runtimeAdapter;
    const isActive = (): boolean => (generation === _resetGeneration) && (_bootedStage != null);

    const detachWebGl = adapter.attachWebGlContextListeners?.({
        onContextLost : () => {
            if ((!isActive()) || (_webglContextState !== "ok")) {
                return;
            }
            _webglContextState = "lost";
            ++_contextLostCount;
            if (!(_runtimeAdapter.isGameHidden?.() ?? false)) {
                _startUnrecoverableTimer(generation);
            }
            _publishSnapshotIfChanged(() => {
                _runtimeAdapter.reportWebGlContextLost?.();
            });
        },
        onContextRestored : () => {
            if (!isActive()) {
                return;
            }
            _clearUnrecoverableTimer();
            if (_webglContextState === "ok") {
                return;
            }
            _webglContextState = "ok";
            ++_contextRestoredCount;
            _publishSnapshotIfChanged(() => {
                _runtimeAdapter.reportWebGlContextRestored?.();
            });
            _runtimeAdapter.requestWebGlRedraw?.();
        },
        onContextRestoreFailed : error => {
            if (!isActive()) {
                return;
            }
            _clearUnrecoverableTimer();
            if (_webglContextState === "unrecoverable") {
                return;
            }
            _webglContextState = "unrecoverable";
            Logger.error("[EgretHost] WebGL context restoration failed.", error);
            _publishSnapshotIfChanged(() => {
                _runtimeAdapter.reportWebGlContextUnrecoverable?.();
            });
        },
        onTextureReloaded : () => {
            if (isActive() && (_webglContextState === "ok")) {
                _runtimeAdapter.requestWebGlRedraw?.();
            }
        },
    }) ?? (() => {});

    const detachVisibility = adapter.addVisibilityListeners?.({
        onHidden : () => {
            if (isActive() && (_webglContextState === "lost")) {
                _clearUnrecoverableTimer();
            }
        },
        onShown : () => {
            if (!isActive()) {
                return;
            }
            _runtimeAdapter.resetTextureReloadFailures?.();
            if (_webglContextState === "lost") {
                _startUnrecoverableTimer(generation);
            } else if (_webglContextState === "ok") {
                _runtimeAdapter.requestWebGlRedraw?.();
            }
        },
    }) ?? (() => {});

    const detachNetwork = adapter.addNetworkConnectedListener?.(() => {
        if (!isActive()) {
            return;
        }
        _runtimeAdapter.resetTextureReloadFailures?.();
        if (_webglContextState === "ok") {
            _runtimeAdapter.requestWebGlRedraw?.();
        }
    }) ?? (() => {});

    let isDetached = false;
    _detachWebGlRuntimeListeners = () => {
        if (isDetached) {
            return;
        }
        isDetached = true;
        detachWebGl();
        detachVisibility();
        detachNetwork();
    };
}

function _syncRenderLoopAttachment(): void {
    const shouldAttach = (_bootedStage != null) && (_renderLeases.size > 0);
    if (shouldAttach && (_renderLoopHandle == null)) {
        const generation = _resetGeneration;
        const handle = Helpers_FrameScheduler.startFrameLoop(() => {
            _runtimeAdapter.tickEgret();
        }, { phase : "render" });
        if ((generation === _resetGeneration) && (_bootedStage != null) && (_renderLeases.size > 0) && (_renderLoopHandle == null)) {
            _renderLoopHandle = handle;
        } else {
            handle.cancel();
        }
    } else if (!shouldAttach && (_renderLoopHandle != null)) {
        const handle = _renderLoopHandle;
        _renderLoopHandle = null;
        handle.cancel();
    }
}

export function boot(options?: EgretHostBootOptions): Promise<Egret_Egret.Stage> {
    if (_bootedStage != null) {
        if (options?.screenAdapterMode != null) {
            _runtimeAdapter.setScreenAdapterMode(options.screenAdapterMode);
        }
        return Promise.resolve(_bootedStage);
    }
    if (_bootPromise != null) {
        if (options?.screenAdapterMode != null) {
            _pendingBootScreenAdapterMode = options.screenAdapterMode;
        }
        return _bootPromise;
    }

    const generation = _resetGeneration;
    const adapter = _runtimeAdapter;
    if (options?.screenAdapterMode != null) {
        _pendingBootScreenAdapterMode = options.screenAdapterMode;
    }
    let isSettled = false;
    const promise = (async () => {
        let capturedStage: Egret_Egret.Stage | null = null;
        _onEntryAddedToStage = stage => {
            capturedStage = stage;
        };

        try {
            await adapter.runEgret({
                renderMode                 : "webgl",
                audioType                  : 0,
                externalTicker             : true,
                entryClass                 : EgretEntryRoot,
                calculateCanvasScaleFactor : _calculateCanvasScaleFactor,
            });
            if (capturedStage == null) {
                throw new Error("EgretHost.boot() failed: Egret stage was not attached.");
            }
            if (generation !== _resetGeneration) {
                return capturedStage;
            }

            const preferredMode = UiBridges_BoardViewFactory?.getPreferredScreenAdapterMode?.() ?? "legacyScaled";
            const resolvedScreenAdapterMode = _pendingBootScreenAdapterMode
                ?? (preferredMode !== "legacyScaled" ? preferredMode : undefined);
            const initOptions = (resolvedScreenAdapterMode != null)
                ? { screenAdapterMode : resolvedScreenAdapterMode }
                : undefined;
            _webPlayer = adapter.queryWebPlayer();
            adapter.initStageManager(capturedStage, initOptions);
            _bootedStage = capturedStage;
            _attachWebGlRuntimeListeners(generation);
            _syncRenderLoopAttachment();
            _publishSnapshotIfChanged();
            return capturedStage;
        } finally {
            isSettled = true;
            if (generation === _resetGeneration) {
                _onEntryAddedToStage          = null;
                _pendingBootScreenAdapterMode = undefined;
                _bootPromise                  = null;
            }
        }
    })();

    if (!isSettled && (generation === _resetGeneration)) {
        _bootPromise = promise;
    }
    return promise;
}

export function ensureBoardReady(): Promise<Egret_Egret.Stage> {
    if ((_bootedStage != null) && _runtimeAdapter.checkIsConfigLoaded()) {
        _publishSnapshotIfChanged();
        return Promise.resolve(_bootedStage);
    }
    if (_boardReadyPromise != null) {
        return _boardReadyPromise;
    }

    const generation = _resetGeneration;
    const adapter = _runtimeAdapter;
    let isSettled = false;
    const promise = (async () => {
        try {
            const stage = await boot();
            if (generation !== _resetGeneration) {
                return stage;
            }
            await adapter.ensureConfigLoaded();
            if (generation === _resetGeneration) {
                _publishSnapshotIfChanged();
            }
            return stage;
        } finally {
            isSettled = true;
            if (generation === _resetGeneration) {
                _boardReadyPromise = null;
            }
        }
    })();

    if (!isSettled && (generation === _resetGeneration)) {
        _boardReadyPromise = promise;
    }
    return promise;
}

export function ensureLegacyUiReady(): Promise<Egret_Egret.Stage> {
    if ((_bootedStage != null) && _runtimeAdapter.checkIsConfigLoaded() && _runtimeAdapter.checkIsLegacySkinsLoaded()) {
        _publishSnapshotIfChanged();
        return Promise.resolve(_bootedStage);
    }
    if (_legacyUiReadyPromise != null) {
        return _legacyUiReadyPromise;
    }

    const generation = _resetGeneration;
    const adapter = _runtimeAdapter;
    let isSettled = false;
    const promise = (async () => {
        try {
            const stage = await ensureBoardReady();
            if (generation !== _resetGeneration) {
                return stage;
            }
            await adapter.ensureLegacySkinsLoaded();
            if (generation === _resetGeneration) {
                _publishSnapshotIfChanged();
            }
            return stage;
        } finally {
            isSettled = true;
            if (generation === _resetGeneration) {
                _legacyUiReadyPromise = null;
            }
        }
    })();

    if (!isSettled && (generation === _resetGeneration)) {
        _legacyUiReadyPromise = promise;
    }
    return promise;
}

export function ensureLegacyMainResourcesReady(): Promise<void> {
    if ((_bootedStage != null) && _runtimeAdapter.checkIsConfigLoaded() && _runtimeAdapter.checkIsLoadedMainResource()) {
        _publishSnapshotIfChanged();
        return Promise.resolve();
    }
    if (_legacyMainResourcesPromise != null) {
        return _legacyMainResourcesPromise;
    }

    const generation = _resetGeneration;
    const adapter = _runtimeAdapter;
    let isSettled = false;
    const promise = (async () => {
        try {
            await ensureBoardReady();
            if (generation !== _resetGeneration) {
                return;
            }
            await adapter.ensureLegacyMainGroupLoaded();
            if (generation === _resetGeneration) {
                _publishSnapshotIfChanged();
            }
        } finally {
            isSettled = true;
            if (generation === _resetGeneration) {
                _legacyMainResourcesPromise = null;
            }
        }
    })();

    if (!isSettled && (generation === _resetGeneration)) {
        _legacyMainResourcesPromise = promise;
    }
    return promise;
}

export function acquireRenderLease(owner: string): () => void {
    const token = ++_nextLeaseToken;
    const leaseGeneration = _resetGeneration;
    _renderLeases.set(token, owner);
    _syncRenderLoopAttachment();
    _publishSnapshotIfChanged();

    let isReleased = false;
    return () => {
        if (isReleased) {
            return;
        }
        isReleased = true;
        if (leaseGeneration !== _resetGeneration) {
            return;
        }
        if (!_renderLeases.delete(token)) {
            return;
        }
        _syncRenderLoopAttachment();
        _publishSnapshotIfChanged();
    };
}

export function getActiveRenderLeaseOwners(): string[] {
    return Array.from(_renderLeases.values());
}

export function setScreenAdapterMode(mode: Stages_StageManager.ScreenAdapterMode): void {
    if (_bootPromise != null) {
        _pendingBootScreenAdapterMode = mode;
    }
    _runtimeAdapter.setScreenAdapterMode(mode);
}

/** @deprecated Legacy-only (`"legacyScaled"` mode). Ignored in `"viewport"` mode and scheduled for removal with `internalLegacy.ts`. */
export function applyStageScale(scale: number): void {
    _runtimeAdapter.setStageScale(scale);
}

export function getWebPlayer(): WebPlayer | null {
    return _webPlayer;
}

export function checkIsWebGl(): boolean {
    return _runtimeAdapter.checkIsWebGl();
}

export function isBooted(): boolean {
    return _bootedStage != null;
}

export function getSnapshot(): EgretHostSnapshot {
    return _snapshot;
}

export function subscribe(listener: EgretHostListener): () => void {
    _listeners.add(listener);

    let isUnsubscribed = false;
    return () => {
        if (isUnsubscribed) {
            return;
        }
        isUnsubscribed = true;
        _listeners.delete(listener);
    };
}

export function setRuntimeAdapterForTest(adapter: Partial<EgretHostRuntimeAdapter> | null): void {
    _runtimeAdapter = adapter ? { ..._defaultRuntimeAdapter, ...adapter } : _defaultRuntimeAdapter;
    if ((_snapshot.revision === 0) && (_listeners.size === 0)) {
        _snapshot = _createSnapshot(0);
    }
}

export function resetForTest(): void {
    ++_resetGeneration;
    const previousAdapter = _runtimeAdapter;
    _clearUnrecoverableTimer(previousAdapter);
    const detachWebGlRuntimeListeners = _detachWebGlRuntimeListeners;
    _detachWebGlRuntimeListeners = null;
    detachWebGlRuntimeListeners?.();
    const handle = _renderLoopHandle;
    _renderLoopHandle = null;
    handle?.cancel();
    _renderLeases.clear();
    _listeners.clear();
    _nextLeaseToken               = 0;
    _bootedStage                  = null;
    _bootPromise                  = null;
    _boardReadyPromise            = null;
    _legacyUiReadyPromise         = null;
    _legacyMainResourcesPromise   = null;
    _onEntryAddedToStage          = null;
    _pendingBootScreenAdapterMode = undefined;
    _webPlayer                    = null;
    _webglContextState            = "ok";
    _contextLostCount             = 0;
    _contextRestoredCount         = 0;
    _isRequestingWebGlRedraw      = false;
    _runtimeAdapter               = _defaultRuntimeAdapter;
    _snapshot                     = _createSnapshot(0);
    previousAdapter.setCanvasActive?.(false);
}
