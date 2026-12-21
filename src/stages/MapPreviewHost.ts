import {
    Geometries_Constants,
    Graphics_Constants,
    Logger,
    Stages_EgretHost,
    Stages_StageManager,
    Ui_Components_UiZoomableMap,
    Ui_Types_UiHorizontalAlign,
    Ui_Types_UiVerticalAlign,
    UiBridges_MapPreviewBridge,
    type Ui_Interfaces_IUiLayer,
    type Ui_Interfaces_IUiZoomableMap,
} from "../internal.ts";

export interface MapPreviewHostRuntimeAdapter {
    ensureBoardReady   : () => Promise<unknown>;
    acquireRenderLease : (owner: string) => () => void;
    getHostLayer       : () => Ui_Interfaces_IUiLayer.IUiLayer | null;
    createZoomableMap  : () => Ui_Interfaces_IUiZoomableMap.IUiZoomableMap;
}

const RENDER_LEASE_OWNER = "map-preview";

const _defaultRuntimeAdapter: MapPreviewHostRuntimeAdapter = {
    ensureBoardReady   : () => Stages_EgretHost.ensureBoardReady(),
    acquireRenderLease : owner => Stages_EgretHost.acquireRenderLease(owner),
    getHostLayer       : () => {
        try {
            return Stages_StageManager.getLayer(Graphics_Constants.DisplayLayerId.Hud1);
        } catch {
            return null;
        }
    },
    createZoomableMap : () => new Ui_Components_UiZoomableMap.UiZoomableMap(),
};

let _runtimeAdapter     : MapPreviewHostRuntimeAdapter = _defaultRuntimeAdapter;
let _uninstall          : (() => void) | null = null;
let _openGeneration     = 0;
let _revision           = 0;
let _isOpen             = false;
let _isReady            = false;
let _transformId        : Geometries_Constants.BoardViewTransformId = Geometries_Constants.BoardViewTransformId.Identity;
let _mountedMap         : Ui_Interfaces_IUiZoomableMap.IUiZoomableMap | null = null;
let _mountedLayer       : Ui_Interfaces_IUiLayer.IUiLayer | null = null;
let _releaseRenderLease : (() => void) | null = null;
const _listeners        = new Set<UiBridges_MapPreviewBridge.MapPreviewListener>();

function _sanitizePadding(value: number | undefined): number {
    return (value != null) && Number.isFinite(value) ? Math.max(0, value) : 0;
}

function _buildSnapshot(): UiBridges_MapPreviewBridge.MapPreviewSnapshot {
    return Object.freeze({
        isOpen      : _isOpen,
        isReady     : _isReady,
        transformId : _transformId,
        revision    : _revision,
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

function _releaseLeaseIfHeld(): void {
    const release = _releaseRenderLease;
    _releaseRenderLease = null;
    release?.();
}

function _unmountCurrentMap(): void {
    const map   = _mountedMap;
    const layer = _mountedLayer;
    _mountedMap   = null;
    _mountedLayer = null;

    if (map == null) {
        return;
    }

    try {
        map.clearMap();
    } catch (error) {
        Logger.warn("MapPreviewHost: failed to clear map.", error);
    }

    if (layer != null) {
        if ((typeof layer.getUiChildren !== "function") || layer.getUiChildren().includes(map)) {
            layer.removeUiChild(map);
        }
    }
}

function _resetToClosed(shouldNotify: boolean): void {
    _unmountCurrentMap();
    _releaseLeaseIfHeld();

    const hadState = _isOpen || _isReady || (_transformId !== Geometries_Constants.BoardViewTransformId.Identity);
    _isOpen      = false;
    _isReady     = false;
    _transformId = Geometries_Constants.BoardViewTransformId.Identity;

    if (shouldNotify && hadState) {
        ++_revision;
        _notifySnapshot();
    }
}

function _configureZoomableMap(
    zoomMap  : Ui_Interfaces_IUiZoomableMap.IUiZoomableMap,
    paddings : UiBridges_MapPreviewBridge.MapPreviewPaddings | undefined,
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
        _sanitizePadding(paddings?.left),
        _sanitizePadding(paddings?.right),
        _sanitizePadding(paddings?.top),
        _sanitizePadding(paddings?.bottom),
    );
}

async function _openAsync(options: UiBridges_MapPreviewBridge.MapPreviewOpenOptions): Promise<void> {
    const generation = ++_openGeneration;
    _unmountCurrentMap();

    if (_releaseRenderLease == null) {
        _releaseRenderLease = _runtimeAdapter.acquireRenderLease(RENDER_LEASE_OWNER);
    }

    _isOpen      = true;
    _isReady     = false;
    _transformId = Geometries_Constants.BoardViewTransformId.Identity;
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

    let zoomMap: Ui_Interfaces_IUiZoomableMap.IUiZoomableMap | null = null;
    try {
        zoomMap = _runtimeAdapter.createZoomableMap();
        _configureZoomableMap(zoomMap, options.paddings);
        hostLayer.addUiChild(zoomMap);
        _mountedMap   = zoomMap;
        _mountedLayer = hostLayer;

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
    if ((!_isOpen) && (!_isReady) && (_mountedMap == null) && (_releaseRenderLease == null)) {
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
    getSnapshot              : () => _buildSnapshot(),
    subscribe                : listener => {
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
