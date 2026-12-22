import {
    AppSessions_SceneStore,
    type AppSessions_SceneTypes,
    type BaseWar_Model_War,
    type BaseWar_View_WarView,
    Egret_Egret,
    Geometries_Constants,
    Graphics_Constants,
    Graphics_Utils,
    Logger,
    Notifications_Dispatcher,
    Stages_EgretHost,
    Stages_StageManager,
    Tween_Executor,
    type Ui_Interfaces_IUiLayer,
    UiBridges_BoardCameraBridge,
    UiBridges_CanvasSurfaceBridge,
} from "../internal.ts";

export interface BoardHostRuntimeAdapter {
    ensureBoardReady            : () => Promise<unknown>;
    acquireRenderLease          : (owner: string) => () => void;
    getSceneLayer               : () => Ui_Interfaces_IUiLayer.IUiLayer | null;
    getStageSize                : () => { width: number; height: number } | null;
    getCanvasBoundingClientRect : () => DOMRect | null;
    addStageResizeListener      : (callback: () => void) => () => void;
    addZoomableMovedListener    : (callback: () => void) => () => void;
    addTransformChangedListener : (callback: () => void) => () => void;
    animateFadeIn               : (view: BaseWar_View_WarView.WarView) => void;
    cancelFadeIn                : (view: BaseWar_View_WarView.WarView) => void;
}

const FADE_IN_DURATION_MS = 1000;
const RENDER_LEASE_OWNER  = "war-board";

const _defaultRuntimeAdapter: BoardHostRuntimeAdapter = {
    ensureBoardReady   : () => Stages_EgretHost.ensureBoardReady(),
    acquireRenderLease : owner => Stages_EgretHost.acquireRenderLease(owner),
    getSceneLayer      : () => {
        try {
            return Stages_StageManager.getLayer(Graphics_Constants.DisplayLayerId.Scene);
        } catch {
            return null;
        }
    },
    getStageSize : () => {
        const stage = Stages_StageManager.getStage();
        return stage != null
            ? { width : stage.stageWidth, height : stage.stageHeight }
            : null;
    },
    getCanvasBoundingClientRect : () => {
        try {
            return Stages_StageManager.getCanvasBoundingClientRect();
        } catch {
            return null;
        }
    },
    addStageResizeListener : callback => {
        const stage = Stages_StageManager.getStage();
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
    addZoomableMovedListener : callback => Notifications_Dispatcher.addEventListener("ZoomableContentsMoved", () => {
        callback();
    }),
    addTransformChangedListener : callback => Notifications_Dispatcher.addEventListener("BwBoardViewTransformChanged", () => {
        callback();
    }),
    animateFadeIn : view => {
        Tween_Executor.Executor.reset({
            obj        : view,
            beginProps : { customAlpha : 0 },
            endProps   : { customAlpha : 1 },
            tweenTime  : FADE_IN_DURATION_MS,
        });
    },
    cancelFadeIn : view => {
        Tween_Executor.Executor.removeTweens(view);
    },
};

let _runtimeAdapter                : BoardHostRuntimeAdapter = _defaultRuntimeAdapter;
let _uninstall                     : (() => void) | null = null;
let _mountGeneration               = 0;
let _targetWar                     : BaseWar_Model_War.War | null = null;
let _mountedWar                    : BaseWar_Model_War.War | null = null;
let _mountedWarView                : BaseWar_View_WarView.WarView | null = null;
let _mountedLayer                  : Ui_Interfaces_IUiLayer.IUiLayer | null = null;
let _releaseRenderLease            : (() => void) | null = null;
let _detachCameraListenersFn       : (() => void) | null = null;
let _isLegacyPersistentTextVisible = true;

function _applyCurrentSafeAreaToView(warView: BaseWar_View_WarView.WarView): void {
    const insets = UiBridges_BoardCameraBridge.getSafeAreaInsets();
    if (insets == null) {
        warView.setSafeAreaPadding(null);
        return;
    }

    const resolved = UiBridges_BoardCameraBridge.resolveSafeAreaInStage(
        insets,
        _runtimeAdapter.getStageSize(),
        _runtimeAdapter.getCanvasBoundingClientRect(),
    );
    if (resolved != null) {
        warView.setSafeAreaPadding(resolved);
    }
}

function _onStageResize(): void {
    const warView = _mountedWarView;
    const insets  = UiBridges_BoardCameraBridge.getSafeAreaInsets();
    if ((warView != null) && (insets?.unit === "viewport")) {
        const resolved = UiBridges_BoardCameraBridge.resolveSafeAreaInStage(
            insets,
            _runtimeAdapter.getStageSize(),
            _runtimeAdapter.getCanvasBoundingClientRect(),
        );
        if (resolved != null) {
            warView.setSafeAreaPadding(resolved);
        }
    }
    UiBridges_BoardCameraBridge.notifyCameraChanged();
}

function _onCameraSignal(): void {
    UiBridges_BoardCameraBridge.notifyCameraChanged();
}

function _attachCameraListeners(): void {
    _detachCameraListeners();
    const removeResize    = _runtimeAdapter.addStageResizeListener(_onStageResize);
    const removeMoved     = _runtimeAdapter.addZoomableMovedListener(_onCameraSignal);
    const removeTransform = _runtimeAdapter.addTransformChangedListener(_onCameraSignal);
    let isDetached        = false;
    _detachCameraListenersFn = () => {
        if (isDetached) {
            return;
        }
        isDetached = true;
        removeResize();
        removeMoved();
        removeTransform();
    };
}

function _detachCameraListeners(): void {
    const detach = _detachCameraListenersFn;
    _detachCameraListenersFn = null;
    detach?.();
}

const _cameraAdapter: UiBridges_BoardCameraBridge.BoardCameraAdapter = {
    isReady       : () => (_mountedWar != null) && (_mountedWarView != null),
    getStageSize  : () => _runtimeAdapter.getStageSize(),
    getCanvasRect : () => {
        const rect = _runtimeAdapter.getCanvasBoundingClientRect();
        if (rect == null) {
            return null;
        }
        return {
            left   : rect.left,
            top    : rect.top,
            width  : rect.width,
            height : rect.height,
        };
    },
    getGridSize : () => {
        const warView = _mountedWarView;
        if (warView != null) {
            const state = warView.getCameraState();
            return {
                width  : state.gridWidth,
                height : state.gridHeight,
            };
        }
        const resolution = Graphics_Utils.getCurrentTextureResolutionConfig();
        return {
            width  : resolution.gridWidth,
            height : resolution.gridHeight,
        };
    },
    getMapSize              : () => _mountedWar?.getTileMap().getMapSize() ?? null,
    getBoardViewTransformId : () => _mountedWarView?.getBoardViewTransformId() ?? Geometries_Constants.BoardViewTransformId.Identity,
    getContentTransform     : () => {
        const container = _mountedWarView?.getFieldContainer();
        if (container == null) {
            return null;
        }
        return {
            x     : container.getContentX(),
            y     : container.getContentY(),
            scale : container.getContentScale(),
        };
    },
    getEffectiveStagePadding : () => _mountedWarView?.getEffectivePadding() ?? null,
    localToStagePoint        : localPoint => {
        const container = _mountedWarView?.getFieldContainer();
        if (container == null) {
            return null;
        }
        const point = container.getContentsContainerLocalToGlobal(localPoint);
        return {
            x : point.x,
            y : point.y,
        };
    },
    stageToLocalPoint : stagePoint => {
        const container = _mountedWarView?.getFieldContainer();
        if (container == null) {
            return null;
        }
        const point = container.getContentsContainerGlobalToLocal(stagePoint);
        return {
            x : point.x,
            y : point.y,
        };
    },
    applyStagePadding : padding => {
        _mountedWarView?.setSafeAreaPadding(padding);
    },
    focusGrid : (gridIndex, mode) => {
        const warView = _mountedWarView;
        if (warView == null) {
            return;
        }
        if (mode === "center") {
            warView.moveGridToCenter(gridIndex);
        } else {
            warView.tweenGridToCentralArea(gridIndex);
        }
    },
    zoomAtStagePoint : (stageX, stageY, isZoomIn) => {
        _mountedWarView?.zoomField(stageX, stageY, isZoomIn);
    },
    setBoardViewTransform    : transformId => _mountedWarView?.setBoardViewTransformId(transformId) ?? false,
    rotateClockwise90        : () => _mountedWarView?.rotateBoardClockwise90() ?? false,
    rotateCounterClockwise90 : () => _mountedWarView?.rotateBoardCounterClockwise90() ?? false,
    flipHorizontal           : () => _mountedWarView?.flipBoardHorizontal() ?? false,
    flipVertical             : () => _mountedWarView?.flipBoardVertical() ?? false,
    resetBoardViewTransform  : () => _mountedWarView?.resetBoardViewTransform() ?? false,
};

function _extractWarFromScene(scene: AppSessions_SceneTypes.AppScene): BaseWar_Model_War.War | null {
    switch (scene.type) {
        case "MultiPlayerWar":
        case "SinglePlayerWar":
        case "ReplayWar":
        case "HalfwayReplayWar":
        case "MapEditorWar": {
            return scene.war;
        }
        default: {
            return null;
        }
    }
}

function _releaseLeaseIfHeld(): void {
    const release = _releaseRenderLease;
    _releaseRenderLease = null;
    release?.();
}

function _unmountCurrentView(): void {
    _detachCameraListeners();

    const view  = _mountedWarView;
    const layer = _mountedLayer;
    _mountedWar     = null;
    _mountedWarView = null;
    _mountedLayer   = null;
    UiBridges_CanvasSurfaceBridge.setBoardActive(false);

    if (view == null) {
        return;
    }

    _runtimeAdapter.cancelFadeIn(view);
    if (layer != null) {
        if ((typeof layer.getUiChildren !== "function") || (layer.getUiChildren().includes(view))) {
            layer.removeUiChild(view);
        }
    }
    UiBridges_BoardCameraBridge.notifyCameraChanged();
}

function _clearMountedBoard(): void {
    ++_mountGeneration;
    _targetWar = null;
    _unmountCurrentView();
    _releaseLeaseIfHeld();
}

async function _mountWarAsync(war: BaseWar_Model_War.War, generation: number): Promise<void> {
    try {
        await _runtimeAdapter.ensureBoardReady();
    } catch (error) {
        Logger.warn("BoardHost.ensureBoardReady() failed.", error);
        if (generation === _mountGeneration) {
            _targetWar = null;
            _releaseLeaseIfHeld();
        }
        return;
    }

    if (generation !== _mountGeneration) {
        return;
    }

    const warView    = war.getView();
    const sceneLayer = _runtimeAdapter.getSceneLayer();
    if ((warView == null) || (sceneLayer == null)) {
        _targetWar = null;
        _releaseLeaseIfHeld();
        return;
    }

    _runtimeAdapter.cancelFadeIn(warView);
    sceneLayer.addUiChild(warView);
    _mountedWar     = war;
    _mountedWarView = warView;
    _mountedLayer   = sceneLayer;
    UiBridges_CanvasSurfaceBridge.setBoardActive(true);

    warView.setLegacyPersistentTextVisible(_isLegacyPersistentTextVisible);
    _applyCurrentSafeAreaToView(warView);
    _attachCameraListeners();
    _runtimeAdapter.animateFadeIn(warView);
    UiBridges_BoardCameraBridge.notifyCameraChanged();
}

function _syncScene(scene: AppSessions_SceneTypes.AppScene): void {
    const nextWar = _extractWarFromScene(scene);
    if (nextWar === _targetWar) {
        return;
    }

    const generation = ++_mountGeneration;
    _targetWar = nextWar;
    _unmountCurrentView();

    if (nextWar == null) {
        _releaseLeaseIfHeld();
        return;
    }

    if (_releaseRenderLease == null) {
        _releaseRenderLease = _runtimeAdapter.acquireRenderLease(RENDER_LEASE_OWNER);
    }

    void _mountWarAsync(nextWar, generation);
}

export function install(): () => void {
    if (_uninstall != null) {
        return _uninstall;
    }

    UiBridges_BoardCameraBridge.bindAdapter(_cameraAdapter);
    const unsubscribeScene = AppSessions_SceneStore.subscribe(snapshot => {
        _syncScene(snapshot.scene);
    });
    const uninstall = () => {
        if (_uninstall !== uninstall) {
            return;
        }
        _uninstall = null;
        unsubscribeScene();
        _clearMountedBoard();
        UiBridges_BoardCameraBridge.bindAdapter(null);
    };
    _uninstall = uninstall;

    _syncScene(AppSessions_SceneStore.getCurrentScene());
    return uninstall;
}

export function getMountedWar(): BaseWar_Model_War.War | null {
    return _mountedWar;
}

export function getMountedWarView(): BaseWar_View_WarView.WarView | null {
    return _mountedWarView;
}

export function setLegacyPersistentTextVisible(visible: boolean): void {
    _isLegacyPersistentTextVisible = visible;
    _mountedWarView?.setLegacyPersistentTextVisible(visible);
}

export function setRuntimeAdapterForTest(adapter: Partial<BoardHostRuntimeAdapter> | null): void {
    _runtimeAdapter = adapter
        ? { ..._defaultRuntimeAdapter, ...adapter }
        : _defaultRuntimeAdapter;
}

export function resetForTest(): void {
    const uninstall = _uninstall;
    uninstall?.();
    _clearMountedBoard();
    UiBridges_BoardCameraBridge.bindAdapter(null);
    _isLegacyPersistentTextVisible = true;
    _runtimeAdapter                = _defaultRuntimeAdapter;
}
