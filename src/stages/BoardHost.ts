import {
    AppSessions_SceneStore,
    type AppSessions_SceneTypes,
    type BaseWar_Model_War,
    type BaseWar_View_WarView,
    Egret_Egret,
    Graphics_Constants,
    Logger,
    Notifications_Dispatcher,
    Stages_EgretHost,
    Stages_StageManager,
    Tween_Executor,
    type Ui_Interfaces_IUiLayer,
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
let _isLegacyPersistentTextVisible = true;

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
    const view  = _mountedWarView;
    const layer = _mountedLayer;
    _mountedWar     = null;
    _mountedWarView = null;
    _mountedLayer   = null;

    if (view == null) {
        return;
    }

    _runtimeAdapter.cancelFadeIn(view);
    if (layer != null) {
        if ((typeof layer.getUiChildren !== "function") || (layer.getUiChildren().includes(view))) {
            layer.removeUiChild(view);
        }
    }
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

    warView.setLegacyPersistentTextVisible(_isLegacyPersistentTextVisible);
    _runtimeAdapter.animateFadeIn(warView);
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
    _isLegacyPersistentTextVisible = true;
    _runtimeAdapter                = _defaultRuntimeAdapter;
}
