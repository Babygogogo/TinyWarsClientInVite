import {
    Egret_Egret,
    Geometries_Constants,
    Graphics_Constants,
    Helpers_InputGate,
    Helpers_PointerInput,
    Logger,
    Stages_EgretHost,
    Stages_StageManager,
    Ui_Components_UiContainerBase,
    Ui_Components_UiZoomableMap,
    Ui_Types_UiHorizontalAlign,
    Ui_Types_UiVerticalAlign,
    UiBridges_BoardCameraBridge,
    UiBridges_MapPreviewBridge,
    type Ui_Interfaces_IUiComponent,
    type Ui_Interfaces_IUiLayer,
    type Ui_Interfaces_IUiZoomableMap,
} from "../internalBoard.ts";

export interface MapPreviewBackdropHandle {
    readonly displayObject : Ui_Interfaces_IUiComponent.IUiComponent;
    setSize                : (width: number, height: number) => void;
    setStyle               : (color: number, alpha: number) => void;
    dispose                : () => void;
}

export interface MapPreviewHostRuntimeAdapter {
    ensureBoardReady            : () => Promise<unknown>;
    acquireRenderLease          : (owner: string) => () => void;
    pushKeyboardBlocker         : () => () => void;
    getHostLayer                : () => Ui_Interfaces_IUiLayer.IUiLayer | null;
    getStageSize                : () => { width: number; height: number } | null;
    getCanvasBoundingClientRect : () => DOMRect | null;
    addStageResizeListener      : (callback: () => void) => () => void;
    createBackdrop              : () => MapPreviewBackdropHandle;
    createZoomableMap           : () => Ui_Interfaces_IUiZoomableMap.IUiZoomableMap;
}

const RENDER_LEASE_OWNER     = "map-preview";
const DEFAULT_BACKDROP_COLOR = 0x000000;
const DEFAULT_BACKDROP_ALPHA = 0.85;

const _ZERO_PADDING: UiBridges_BoardCameraBridge.StagePadding = Object.freeze({
    left   : 0,
    right  : 0,
    top    : 0,
    bottom : 0,
});

const _SWALLOWED_POINTER_EVENTS: readonly Helpers_PointerInput.PointerEventType[] = [
    Helpers_PointerInput.PointerEventType.Press,
    Helpers_PointerInput.PointerEventType.ReleaseIn,
    Helpers_PointerInput.PointerEventType.ReleaseOut,
    Helpers_PointerInput.PointerEventType.Tap,
    Helpers_PointerInput.PointerEventType.Wheel,
];

class _MapPreviewBackdropContainer extends Ui_Components_UiContainerBase.UiContainerBase {}

function _sanitizePadding(value: number | undefined): number {
    return (value != null) && Number.isFinite(value) ? Math.max(0, value) : 0;
}

function _freezePadding(padding: UiBridges_BoardCameraBridge.StagePadding | null | undefined): UiBridges_BoardCameraBridge.StagePadding {
    if (padding == null) {
        return _ZERO_PADDING;
    }
    const left   = _sanitizePadding(padding.left);
    const right  = _sanitizePadding(padding.right);
    const top    = _sanitizePadding(padding.top);
    const bottom = _sanitizePadding(padding.bottom);
    if ((left === 0) && (right === 0) && (top === 0) && (bottom === 0)) {
        return _ZERO_PADDING;
    }
    return Object.freeze({
        left   : left,
        right  : right,
        top    : top,
        bottom : bottom,
    });
}

function _freezeSafeAreaInsets(insets: UiBridges_BoardCameraBridge.SafeAreaInsets): UiBridges_BoardCameraBridge.SafeAreaInsets {
    return Object.freeze({
        left   : _sanitizePadding(insets.left),
        right  : _sanitizePadding(insets.right),
        top    : _sanitizePadding(insets.top),
        bottom : _sanitizePadding(insets.bottom),
        unit   : insets.unit,
    });
}

function _isPaddingEqual(a: UiBridges_BoardCameraBridge.StagePadding, b: UiBridges_BoardCameraBridge.StagePadding): boolean {
    return (a.left === b.left)
        && (a.right === b.right)
        && (a.top === b.top)
        && (a.bottom === b.bottom);
}

function _sanitizeBackdropColor(color: number | undefined): number {
    if ((color == null) || (!Number.isFinite(color))) {
        return DEFAULT_BACKDROP_COLOR;
    }
    return Math.max(0, Math.min(0xFFFFFF, Math.floor(color)));
}

function _sanitizeBackdropAlpha(alpha: number | undefined): number {
    if ((alpha == null) || (!Number.isFinite(alpha))) {
        return DEFAULT_BACKDROP_ALPHA;
    }
    return Math.max(0, Math.min(1, alpha));
}

function _createDefaultBackdrop(): MapPreviewBackdropHandle {
    const container = new _MapPreviewBackdropContainer();
    container.setIsTouchEnabled(true);
    container.setIsTouchChildrenEnabled(false);

    const shape = new Egret_Egret.Shape();
    container.addChild(shape);

    const swallowEvent = (event: Egret_Egret.Event<Helpers_PointerInput.PointerUnifiedEventData>): void => {
        event.stopPropagation();
    };
    const eventAgent = container.getEventAgent();
    for (const eventType of _SWALLOWED_POINTER_EVENTS) {
        eventAgent.addPointerEventListener(eventType, swallowEvent, undefined);
    }

    let width      = 0;
    let height     = 0;
    let color      = DEFAULT_BACKDROP_COLOR;
    let alpha      = DEFAULT_BACKDROP_ALPHA;
    let isDisposed = false;

    const redraw = (): void => {
        const graphics = shape.graphics;
        graphics.clear();
        if ((width > 0) && (height > 0)) {
            graphics.beginFill(color, alpha);
            graphics.drawRect(0, 0, width, height);
            graphics.endFill();
        }
    };

    return {
        displayObject : container,
        setSize       : (nextWidth: number, nextHeight: number) => {
            if (isDisposed) {
                return;
            }
            width  = _sanitizePadding(nextWidth);
            height = _sanitizePadding(nextHeight);
            container.setUnscaledManualWidth(width);
            container.setUnscaledManualHeight(height);
            redraw();
        },
        setStyle : (nextColor: number, nextAlpha: number) => {
            if (isDisposed) {
                return;
            }
            color = _sanitizeBackdropColor(nextColor);
            alpha = _sanitizeBackdropAlpha(nextAlpha);
            redraw();
        },
        dispose : () => {
            if (isDisposed) {
                return;
            }
            isDisposed = true;
            for (const eventType of _SWALLOWED_POINTER_EVENTS) {
                eventAgent.removePointerEventListener(eventType, swallowEvent, undefined);
            }
            shape.graphics.clear();
            if (shape.parent === container) {
                container.removeChild(shape);
            }
        },
    };
}

const _defaultRuntimeAdapter: MapPreviewHostRuntimeAdapter = {
    ensureBoardReady    : () => Stages_EgretHost.ensureBoardReady(),
    acquireRenderLease  : owner => Stages_EgretHost.acquireRenderLease(owner),
    pushKeyboardBlocker : () => Helpers_InputGate.pushKeyboardBlocker(),
    getHostLayer        : () => {
        try {
            return Stages_StageManager.getLayer(Graphics_Constants.DisplayLayerId.Hud1);
        } catch {
            return null;
        }
    },
    getStageSize : () => {
        try {
            const stage = Stages_StageManager.getStage();
            return stage != null
                ? { width : stage.stageWidth, height : stage.stageHeight }
                : null;
        } catch {
            return null;
        }
    },
    getCanvasBoundingClientRect : () => {
        try {
            return Stages_StageManager.getCanvasBoundingClientRect();
        } catch {
            return null;
        }
    },
    addStageResizeListener : callback => {
        let stage: Egret_Egret.Stage | null = null;
        try {
            stage = Stages_StageManager.getStage() ?? null;
        } catch {
            return () => undefined;
        }
        if (stage == null) {
            return () => undefined;
        }
        stage.addEventListener(Egret_Egret.Event.RESIZE, callback, undefined);
        let isRemoved = false;
        return () => {
            if (isRemoved) {
                return;
            }
            isRemoved = true;
            stage.removeEventListener(Egret_Egret.Event.RESIZE, callback, undefined);
        };
    },
    createBackdrop    : () => _createDefaultBackdrop(),
    createZoomableMap : () => new Ui_Components_UiZoomableMap.UiZoomableMap(),
};

let _runtimeAdapter               : MapPreviewHostRuntimeAdapter = _defaultRuntimeAdapter;
let _uninstall                    : (() => void) | null = null;
let _openGeneration               = 0;
let _revision                     = 0;
let _isOpen                       = false;
let _isReady                      = false;
let _transformId                  : Geometries_Constants.BoardViewTransformId = Geometries_Constants.BoardViewTransformId.Identity;
let _safeAreaStage                : UiBridges_BoardCameraBridge.StagePadding = _ZERO_PADDING;
let _backdropEnabled              = false;
let _activeExplicitSafeAreaInsets : UiBridges_BoardCameraBridge.SafeAreaInsets | null = null;
let _activeLegacyPaddings         : UiBridges_BoardCameraBridge.StagePadding | null = null;
let _mountedMap                   : Ui_Interfaces_IUiZoomableMap.IUiZoomableMap | null = null;
let _mountedBackdrop              : MapPreviewBackdropHandle | null = null;
let _mountedLayer                 : Ui_Interfaces_IUiLayer.IUiLayer | null = null;
let _removeResizeListener         : (() => void) | null = null;
let _releaseRenderLease           : (() => void) | null = null;
let _releaseKeyboardBlocker       : (() => void) | null = null;
const _listeners                  = new Set<UiBridges_MapPreviewBridge.MapPreviewListener>();

function _getActiveSafeAreaInsets(): UiBridges_BoardCameraBridge.SafeAreaInsets | null {
    return _activeExplicitSafeAreaInsets ?? UiBridges_MapPreviewBridge.getSafeAreaInsets();
}

function _resolveEffectivePadding(
    fallbackWhenViewportUnresolvable : UiBridges_BoardCameraBridge.StagePadding | null,
): UiBridges_BoardCameraBridge.StagePadding | null {
    const activeInsets = _getActiveSafeAreaInsets();
    if (activeInsets != null) {
        const resolved = UiBridges_BoardCameraBridge.resolveSafeAreaInStage(
            activeInsets,
            _runtimeAdapter.getStageSize(),
            _runtimeAdapter.getCanvasBoundingClientRect(),
        );
        if (resolved != null) {
            return _freezePadding(resolved);
        }
        return fallbackWhenViewportUnresolvable;
    }

    if (_activeLegacyPaddings != null) {
        return _activeLegacyPaddings;
    }

    return _ZERO_PADDING;
}

function _buildSnapshot(): UiBridges_MapPreviewBridge.MapPreviewSnapshot {
    return Object.freeze({
        isOpen          : _isOpen,
        isReady         : _isReady,
        transformId     : _transformId,
        safeAreaStage   : _safeAreaStage,
        backdropEnabled : _backdropEnabled,
        revision        : _revision,
    });
}

function _notifySnapshot(): void {
    const snapshot = _buildSnapshot();
    for (const listener of Array.from(_listeners)) {
        if (_listeners.has(listener)) {
            listener(snapshot);
        }
    }
}

function _detachResizeListener(): void {
    const remove = _removeResizeListener;
    _removeResizeListener = null;
    remove?.();
}

function _attachResizeListener(): void {
    _detachResizeListener();
    _removeResizeListener = _runtimeAdapter.addStageResizeListener(_onStageResize);
}

function _releaseLeaseIfHeld(): void {
    const release = _releaseRenderLease;
    _releaseRenderLease = null;
    release?.();
}

function _releaseKeyboardBlockerIfHeld(): void {
    const release = _releaseKeyboardBlocker;
    _releaseKeyboardBlocker = null;
    release?.();
}

function _removeChildFromLayer(
    layer : Ui_Interfaces_IUiLayer.IUiLayer | null,
    child : Ui_Interfaces_IUiComponent.IUiComponent,
): void {
    if (layer == null) {
        return;
    }
    if ((typeof layer.getUiChildren !== "function") || layer.getUiChildren().includes(child)) {
        layer.removeUiChild(child);
    }
}

function _unmountCurrentMap(): void {
    _detachResizeListener();

    const map      = _mountedMap;
    const backdrop = _mountedBackdrop;
    const layer    = _mountedLayer;
    _mountedMap      = null;
    _mountedBackdrop = null;
    _mountedLayer    = null;

    if (map != null) {
        try {
            map.clearMap();
        } catch (error) {
            Logger.warn("MapPreviewHost: failed to clear map.", error);
        }
        _removeChildFromLayer(layer, map);
    }

    if (backdrop != null) {
        try {
            backdrop.dispose();
        } catch (error) {
            Logger.warn("MapPreviewHost: failed to dispose backdrop.", error);
        }
        _removeChildFromLayer(layer, backdrop.displayObject);
    }
}

function _resetToClosed(shouldNotify: boolean): void {
    _unmountCurrentMap();
    _releaseLeaseIfHeld();
    _releaseKeyboardBlockerIfHeld();

    const hadState = _isOpen
        || _isReady
        || (_transformId !== Geometries_Constants.BoardViewTransformId.Identity)
        || (!_isPaddingEqual(_safeAreaStage, _ZERO_PADDING))
        || _backdropEnabled;
    _isOpen                       = false;
    _isReady                      = false;
    _transformId                  = Geometries_Constants.BoardViewTransformId.Identity;
    _safeAreaStage                = _ZERO_PADDING;
    _backdropEnabled              = false;
    _activeExplicitSafeAreaInsets = null;
    _activeLegacyPaddings         = null;

    if (shouldNotify && hadState) {
        ++_revision;
        _notifySnapshot();
    }
}

function _configureZoomableMap(
    zoomMap  : Ui_Interfaces_IUiZoomableMap.IUiZoomableMap,
    paddings : UiBridges_BoardCameraBridge.StagePadding,
): void {
    zoomMap.checkAndInitSizerInfo().setSizerOptions({
        width           : { percentage : 100 },
        height          : { percentage : 100 },
        horizontalAlign : { align : Ui_Types_UiHorizontalAlign.UiHorizontalAlign.Center },
        verticalAlign   : { align : Ui_Types_UiVerticalAlign.UiVerticalAlign.Middle },
    });
    zoomMap.setTouchListenerEnabled(true);
    zoomMap.setMouseWheelListenerEnabled(true);
    zoomMap.setBoundarySpacings(
        _sanitizePadding(paddings.left),
        _sanitizePadding(paddings.right),
        _sanitizePadding(paddings.top),
        _sanitizePadding(paddings.bottom),
    );
}

function _applyStagePadding(padding: UiBridges_BoardCameraBridge.StagePadding): void {
    if ((!_isOpen) || (_mountedMap == null)) {
        return;
    }

    const frozen = _freezePadding(padding);
    if (_isPaddingEqual(_safeAreaStage, frozen)) {
        return;
    }

    _mountedMap.setBoundarySpacings(frozen.left, frozen.right, frozen.top, frozen.bottom);
    _safeAreaStage = frozen;
    ++_revision;
    _notifySnapshot();
}

function _onSafeAreaInsetsChanged(): void {
    if ((!_isOpen) || (_mountedMap == null)) {
        return;
    }
    const resolved = _resolveEffectivePadding(null);
    if (resolved != null) {
        _applyStagePadding(resolved);
    }
}

function _onStageResize(): void {
    if (_mountedBackdrop != null) {
        const stageSize = _runtimeAdapter.getStageSize();
        if (stageSize != null) {
            _mountedBackdrop.setSize(stageSize.width, stageSize.height);
        }
    }

    if ((_mountedMap != null) && (_getActiveSafeAreaInsets()?.unit === "viewport")) {
        const resolved = UiBridges_BoardCameraBridge.resolveSafeAreaInStage(
            _getActiveSafeAreaInsets(),
            _runtimeAdapter.getStageSize(),
            _runtimeAdapter.getCanvasBoundingClientRect(),
        );
        if (resolved != null) {
            _applyStagePadding(resolved);
        }
    }
}

async function _openAsync(options: UiBridges_MapPreviewBridge.MapPreviewOpenOptions): Promise<void> {
    const generation = ++_openGeneration;
    _unmountCurrentMap();

    if (_releaseRenderLease == null) {
        _releaseRenderLease = _runtimeAdapter.acquireRenderLease(RENDER_LEASE_OWNER);
    }
    if (_releaseKeyboardBlocker == null) {
        _releaseKeyboardBlocker = _runtimeAdapter.pushKeyboardBlocker();
    }

    const isBackdropEnabled = options.backdrop?.enabled !== false;
    const backdropColor     = _sanitizeBackdropColor(options.backdrop?.color);
    const backdropAlpha     = _sanitizeBackdropAlpha(options.backdrop?.alpha);

    _activeExplicitSafeAreaInsets = options.safeAreaInsets != null
        ? _freezeSafeAreaInsets(options.safeAreaInsets)
        : null;
    _activeLegacyPaddings = options.paddings != null
        ? _freezePadding(options.paddings)
        : null;
    _backdropEnabled = isBackdropEnabled;
    _safeAreaStage   = _resolveEffectivePadding(_ZERO_PADDING) ?? _ZERO_PADDING;
    _isOpen          = true;
    _isReady         = false;
    _transformId     = Geometries_Constants.BoardViewTransformId.Identity;
    ++_revision;
    _notifySnapshot();

    try {
        await _runtimeAdapter.ensureBoardReady();
    } catch (error) {
        Logger.warn("MapPreviewHost.ensureBoardReady() failed.", error);
        if (generation === _openGeneration) {
            _resetToClosed(true);
        }
        return;
    }

    if (generation !== _openGeneration) {
        return;
    }

    const hostLayer = _runtimeAdapter.getHostLayer();
    if (hostLayer == null) {
        Logger.warn("MapPreviewHost: host layer is unavailable.");
        _resetToClosed(true);
        return;
    }

    let backdrop          : MapPreviewBackdropHandle | null = null;
    let isBackdropMounted = false;
    let zoomMap           : Ui_Interfaces_IUiZoomableMap.IUiZoomableMap | null = null;
    try {
        if (isBackdropEnabled) {
            backdrop = _runtimeAdapter.createBackdrop();
            backdrop.setStyle(backdropColor, backdropAlpha);
            const stageSize = _runtimeAdapter.getStageSize();
            if (stageSize != null) {
                backdrop.setSize(stageSize.width, stageSize.height);
            }
            hostLayer.addUiChild(backdrop.displayObject);
            _mountedBackdrop  = backdrop;
            _mountedLayer     = hostLayer;
            isBackdropMounted = true;
        }

        const effectivePadding = _resolveEffectivePadding(_ZERO_PADDING) ?? _ZERO_PADDING;
        zoomMap = _runtimeAdapter.createZoomableMap();
        _configureZoomableMap(zoomMap, effectivePadding);
        hostLayer.addUiChild(zoomMap);
        _mountedMap    = zoomMap;
        _mountedLayer  = hostLayer;
        _safeAreaStage = effectivePadding;

        _attachResizeListener();

        const source = options.source;
        if (source.kind === "mapData") {
            zoomMap.showMapByMapData({
                mapRawData        : source.mapRawData,
                gameConfig        : source.gameConfig,
                overridingPlayers : source.overridingPlayers,
            });
        } else {
            await zoomMap.showMapByWarData({
                warData            : source.warData,
                showInitialWarData : source.showInitialWarData,
                overridingPlayers  : source.overridingPlayers,
            });
        }
    } catch (error) {
        if ((backdrop != null) && (!isBackdropMounted)) {
            try {
                backdrop.dispose();
            } catch (disposeError) {
                Logger.warn("MapPreviewHost: failed to dispose unmounted backdrop after error.", disposeError);
            }
        }
        if (generation !== _openGeneration) {
            if (zoomMap != null) {
                try {
                    zoomMap.clearMap();
                } catch (clearError) {
                    Logger.warn("MapPreviewHost: failed to clear stale map after error.", clearError);
                }
            }
            return;
        }
        Logger.warn("MapPreviewHost: failed to show map.", error);
        _resetToClosed(true);
        return;
    }

    if (generation !== _openGeneration) {
        try {
            zoomMap.clearMap();
        } catch (clearError) {
            Logger.warn("MapPreviewHost: failed to clear stale map.", clearError);
        }
        return;
    }

    if ((options.transformId != null) && (options.transformId !== Geometries_Constants.BoardViewTransformId.Identity)) {
        zoomMap.setBoardViewTransformId(options.transformId);
    }

    _isReady     = true;
    _transformId = zoomMap.getBoardViewTransformId();
    ++_revision;
    _notifySnapshot();
}

function _close(): void {
    if ((!_isOpen) && (!_isReady) && (_mountedMap == null) && (_mountedBackdrop == null) && (_releaseRenderLease == null) && (_releaseKeyboardBlocker == null)) {
        return;
    }
    ++_openGeneration;
    _resetToClosed(true);
}

function _applyTransform(operation: (map: Ui_Interfaces_IUiZoomableMap.IUiZoomableMap) => boolean): boolean {
    if ((!_isOpen) || (!_isReady) || (_mountedMap == null)) {
        return false;
    }
    const changed = operation(_mountedMap);
    if (!changed) {
        return false;
    }
    _transformId = _mountedMap.getBoardViewTransformId();
    ++_revision;
    _notifySnapshot();
    return true;
}

const _bridgeAdapter: UiBridges_MapPreviewBridge.MapPreviewAdapter = {
    open                     : options => _openAsync(options),
    close                    : () => _close(),
    setBoardViewTransform    : transformId => _applyTransform(map => map.setBoardViewTransformId(transformId)),
    rotateClockwise90        : () => _applyTransform(map => map.rotateBoardClockwise90()),
    rotateCounterClockwise90 : () => _applyTransform(map => map.rotateBoardCounterClockwise90()),
    flipHorizontal           : () => _applyTransform(map => map.flipBoardHorizontal()),
    flipVertical             : () => _applyTransform(map => map.flipBoardVertical()),
    resetTransform           : () => _applyTransform(map => map.resetBoardViewTransform()),
    applyStagePadding        : padding => _applyStagePadding(padding),
    getStageSize             : () => _runtimeAdapter.getStageSize(),
    getCanvasRect            : () => {
        const rect = _runtimeAdapter.getCanvasBoundingClientRect();
        return rect != null
            ? { width : rect.width, height : rect.height }
            : null;
    },
    onSafeAreaInsetsChanged : () => _onSafeAreaInsetsChanged(),
    getSnapshot             : () => _buildSnapshot(),
    subscribe               : listener => {
        _listeners.add(listener);
        let isUnsubscribed = false;
        return () => {
            if (isUnsubscribed) {
                return;
            }
            isUnsubscribed = true;
            _listeners.delete(listener);
        };
    },
};

export function install(): () => void {
    if (_uninstall != null) {
        return _uninstall;
    }

    UiBridges_MapPreviewBridge.bindAdapter(_bridgeAdapter);
    const uninstall = () => {
        if (_uninstall !== uninstall) {
            return;
        }
        _uninstall = null;
        ++_openGeneration;
        _resetToClosed(true);
        UiBridges_MapPreviewBridge.bindAdapter(null);
    };
    _uninstall = uninstall;

    return uninstall;
}

export function setRuntimeAdapterForTest(adapter: Partial<MapPreviewHostRuntimeAdapter> | null): void {
    _runtimeAdapter = adapter
        ? { ..._defaultRuntimeAdapter, ...adapter }
        : _defaultRuntimeAdapter;
}

export function resetForTest(): void {
    const uninstall = _uninstall;
    uninstall?.();
    ++_openGeneration;
    _resetToClosed(false);
    UiBridges_MapPreviewBridge.bindAdapter(null);
    _listeners.clear();
    _revision       = 0;
    _runtimeAdapter = _defaultRuntimeAdapter;
}
