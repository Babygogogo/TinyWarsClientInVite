import {
    Stages_Constants,
    Stages_EgretHost,
    Graphics_Constants,
    Helpers_PointerInput,
    Helpers_Misc,
    Ui_Components_UiLayer,
    Ui_Utils_UiSizerHelpers,
    type Ui_Interfaces_IUiLayer,
    Egret_Egret,
    Utils_ClientErrorCode,
    Egret_Sys,
} from "../internalBoard.ts";

export type ScreenAdapterMode = "legacyScaled" | "viewport";

export interface StageManagerInitOptions {
    readonly screenAdapterMode?: ScreenAdapterMode;
}

// Expand either dimension to fit the viewport while preserving the minimum design size.
const RATIO_FOR_MIN_HEIGHT = Stages_Constants.Dimension.DesignWidth / Stages_Constants.Dimension.DesignMinHeight;

const _canvasBoundsInfo: { isUpdated: boolean; rect?: DOMRect } = {
    isUpdated : false,
};

let   _stage             : Egret_Egret.Stage | undefined;
let   _stageScale        = Stages_Constants.Scale.MinScale;
let   _screenAdapterMode : ScreenAdapterMode = "legacyScaled";
const _LAYERS            = new Map<Graphics_Constants.DisplayLayerId, Ui_Interfaces_IUiLayer.IUiLayer>();

export function init(stg: Egret_Egret.Stage, options?: StageManagerInitOptions): void {
    _stage = stg;
    _canvasBoundsInfo.isUpdated = false;
    if (options?.screenAdapterMode != null) {
        _screenAdapterMode = options.screenAdapterMode;
    }

    Egret_Egret.startTick(_resetCanvasBoundsUpdated, undefined);

    Helpers_PointerInput.enable();
    Ui_Utils_UiSizerHelpers.init();

    stg.orientation = Egret_Egret.OrientationMode.AUTO;
    Egret_Sys.ScreenAdapterHelper.screenAdapter = new ScreenAdapter();
    _stage.setContentSize(_stage.stageWidth, _stage.stageHeight);
    _stage.addEventListener(Egret_Egret.Event.RESIZE, _onStageResize, undefined);

    _addLayer(Graphics_Constants.DisplayLayerId.Bottom);
    _addLayer(Graphics_Constants.DisplayLayerId.Scene);
    _addLayer(Graphics_Constants.DisplayLayerId.Hud0);
    _addLayer(Graphics_Constants.DisplayLayerId.Hud1);
    _addLayer(Graphics_Constants.DisplayLayerId.Hud2);
    _addLayer(Graphics_Constants.DisplayLayerId.Hud3);
    _addLayer(Graphics_Constants.DisplayLayerId.Notify0);
    _addLayer(Graphics_Constants.DisplayLayerId.Notify1);
    _addLayer(Graphics_Constants.DisplayLayerId.FloatText);
    _addLayer(Graphics_Constants.DisplayLayerId.Top);
}

export function getStage(): Egret_Egret.Stage {
    return _stage!;
}

export function getScreenAdapterMode(): ScreenAdapterMode {
    return _screenAdapterMode;
}

export function setScreenAdapterMode(mode: ScreenAdapterMode): void {
    if (_screenAdapterMode === mode) {
        return;
    }
    _screenAdapterMode = mode;
    _canvasBoundsInfo.isUpdated = false;
    if (_stage != null) {
        Egret_Egret.updateAllScreens();
    }
}

export function invalidateCanvasBoundsCache(): void {
    _canvasBoundsInfo.isUpdated = false;
}

export function getCanvasBoundingClientRect(): DOMRect {
    const isRenderLoopAttached = Stages_EgretHost.getSnapshot?.()?.isRenderLoopAttached ?? true;
    if (!isRenderLoopAttached) {
        _canvasBoundsInfo.isUpdated = false;
        const rect = Helpers_Misc.getExisted(
            Stages_EgretHost.getWebPlayer()?.canvas.getBoundingClientRect(),
        );
        _canvasBoundsInfo.rect = rect;
        return rect;
    }
    if (!_canvasBoundsInfo.isUpdated) {
        _canvasBoundsInfo.isUpdated = true;
        _canvasBoundsInfo.rect      = Helpers_Misc.getExisted(
            Stages_EgretHost.getWebPlayer()?.canvas.getBoundingClientRect(),
        );
    }
    return Helpers_Misc.getExisted(_canvasBoundsInfo.rect);
}

export function getLayer(layer: Graphics_Constants.DisplayLayerId): Ui_Interfaces_IUiLayer.IUiLayer {
    return Helpers_Misc.getExisted(_LAYERS.get(layer));
}

/** @deprecated Legacy-only (`"legacyScaled"` mode). Ignored in `"viewport"` mode and scheduled for removal with `internalLegacy.ts`. */
export function setStageScale(scale: number): void {
    if (!Number.isFinite(scale)) {
        return;
    }
    const s = Math.min(Math.max(Stages_Constants.Scale.MinScale, scale), Stages_Constants.Scale.MaxScale);
    if (getStageScale() !== s) {
        _stageScale = s;
        if (_screenAdapterMode === "legacyScaled") {
            _canvasBoundsInfo.isUpdated = false;
            Egret_Egret.updateAllScreens();
        }
    }
}
/** @deprecated Legacy-only (`"legacyScaled"` mode). Ignored in `"viewport"` mode and scheduled for removal with `internalLegacy.ts`. */
export function getStageScale(): number {
    return _stageScale;
}

export function calculateStageSizeForMode(
    mode         : ScreenAdapterMode,
    screenWidth  : number,
    screenHeight : number,
    stageScale   : number = getStageScale(),
): Egret_Sys.StageSize {
    if (mode === "viewport") {
        const width  = reviseStageDisplaySize(screenWidth);
        const height = reviseStageDisplaySize(screenHeight);
        return {
            stageWidth    : width,
            stageHeight   : height,
            displayWidth  : width,
            displayHeight : height,
        };
    }

    // Legacy-only scaled mode (960x540 design baseline * stageScale / 100).
    if (!Number.isFinite(screenWidth) || !Number.isFinite(screenHeight) || (screenWidth <= 0) || (screenHeight <= 0)) {
        return {
            stageWidth    : 0,
            stageHeight   : 0,
            displayWidth  : 0,
            displayHeight : 0,
        };
    }
    const safeScale    = Number.isFinite(stageScale) ? stageScale : Stages_Constants.Scale.MinScale;
    const clampedScale = Math.min(Math.max(Stages_Constants.Scale.MinScale, safeScale), Stages_Constants.Scale.MaxScale);
    const scaler       = clampedScale / 100;
    if (screenWidth / screenHeight > RATIO_FOR_MIN_HEIGHT) {
        // 屏幕高度不足
        return {
            stageWidth    : reviseStageDisplaySize(Stages_Constants.Dimension.DesignMinHeight * screenWidth / screenHeight * scaler),
            stageHeight   : reviseStageDisplaySize(Stages_Constants.Dimension.DesignMinHeight * scaler),
            displayWidth  : reviseStageDisplaySize(screenWidth),
            displayHeight : reviseStageDisplaySize(screenHeight),
        };
    } else {
        // 屏幕高度充足
        return {
            stageWidth    : reviseStageDisplaySize(Stages_Constants.Dimension.DesignWidth * scaler),
            stageHeight   : reviseStageDisplaySize(Stages_Constants.Dimension.DesignWidth * screenHeight / screenWidth * scaler),
            displayWidth  : reviseStageDisplaySize(screenWidth),
            displayHeight : reviseStageDisplaySize(screenHeight),
        };
    }
}

export function calculateViewportVisualScale(
    mode        : ScreenAdapterMode,
    stageWidth  : number,
    stageHeight : number,
): number {
    if (mode !== "viewport") {
        return 1;
    }
    if (!Number.isFinite(stageWidth) || !Number.isFinite(stageHeight) || (stageWidth <= 0) || (stageHeight <= 0)) {
        return 1;
    }
    return Math.max(
        1,
        Math.min(
            stageWidth / Stages_Constants.Dimension.DesignWidth,
            stageHeight / Stages_Constants.Dimension.DesignMinHeight,
        ),
    );
}

export function getViewportVisualScale(): number {
    if (_screenAdapterMode !== "viewport") {
        return 1;
    }
    return calculateViewportVisualScale(
        _screenAdapterMode,
        _stage?.stageWidth ?? 0,
        _stage?.stageHeight ?? 0,
    );
}

export function resetForTest(): void {
    if ((_stage != null) && (typeof _stage.removeEventListener === "function")) {
        _stage.removeEventListener(Egret_Egret.Event.RESIZE, _onStageResize, undefined);
    }
    if (typeof Egret_Egret.stopTick === "function") {
        Egret_Egret.stopTick(_resetCanvasBoundsUpdated, undefined);
    }
    if (Egret_Sys?.ScreenAdapterHelper != null) {
        Egret_Sys.ScreenAdapterHelper.screenAdapter = undefined;
    }
    Ui_Utils_UiSizerHelpers?.resetForTest?.();
    _stage                      = undefined;
    _stageScale                 = Stages_Constants.Scale.MinScale;
    _screenAdapterMode          = "legacyScaled";
    _canvasBoundsInfo.isUpdated = false;
    _canvasBoundsInfo.rect      = undefined;
    _LAYERS.clear();
}

function _resetCanvasBoundsUpdated(): boolean {
    _canvasBoundsInfo.isUpdated = false;
    return false;
}

function _onStageResize(): void {
    _canvasBoundsInfo.isUpdated = false;

    const stage     = getStage();
    const width     = stage.stageWidth;
    const height    = stage.stageHeight;
    for (const [, layer] of _LAYERS) {
        layer.resize(width, height);
    }
}

function _addLayer(layerType: Graphics_Constants.DisplayLayerId): void {
    if (_LAYERS.has(layerType)) {
        throw Helpers_Misc.newError(`StageManager._addLayer() duplicated layer: ${layerType}.`, Utils_ClientErrorCode.ClientErrorCode.StageManager_AddLayer_00);
    }

    const stage     = getStage();
    const width     = stage.stageWidth;
    const height    = stage.stageHeight;
    const layer     = new Ui_Components_UiLayer.UiLayer();
    layer.resize(width, height);
    _LAYERS.set(layerType, layer);
    getStage().addChild(layer as unknown as Egret_Egret.DisplayObject);
}

class ScreenAdapter implements Egret_Sys.IScreenAdapter {
    public calculateStageSize(_scaleMode: string, screenWidth: number, screenHeight: number): Egret_Sys.StageSize {
        return calculateStageSizeForMode(_screenAdapterMode, screenWidth, screenHeight, getStageScale());
    }
}

function reviseStageDisplaySize(num: number): number {
    if (!Number.isFinite(num) || (num <= 0)) {
        return 0;
    }
    // 宽高不是2的整数倍会导致图片绘制出现问题
    num = Math.floor(num);
    return (num % 2 === 0) ? num : num + 1;
}
