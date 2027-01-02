import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { loadBoardInternalModules } from "./helpers/load-modules.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const srcDir = path.join(root, "src");

function loadTranspiledBoardModule(relPath, internal, extraGlobals = {}) {
    const source = readFileSync(path.join(srcDir, relPath), "utf8");
    const compiled = ts.transpileModule(source, {
        compilerOptions : {
            target : ts.ScriptTarget.ES2023,
            module : ts.ModuleKind.CommonJS,
        },
    }).outputText;
    const context = {
        exports : {},
        Math    : extraGlobals.Math ?? Math,
        require : function (specifier) {
            assert.match(specifier, /\/internal(?:Board)?(?:\.ts)?$/);
            return internal;
        },
        ...extraGlobals,
    };
    vm.runInNewContext(compiled, context);
    return context.exports;
}

function createDeterministicMath(sequence) {
    let idx = 0;
    const patched = Object.create(Math);
    patched.random = function () {
        const value = sequence[idx % sequence.length];
        idx += 1;
        return value;
    };
    return patched;
}

function createVisualScaleCalculator() {
    return function (mode, stageWidth, stageHeight) {
        if (mode !== "viewport") {
            return 1;
        }
        if (!Number.isFinite(stageWidth) || !Number.isFinite(stageHeight) || (stageWidth <= 0) || (stageHeight <= 0)) {
            return 1;
        }
        return Math.max(1, Math.min(stageWidth / 960, stageHeight / 540));
    };
}

function createZoomableHarness({
    mode = "legacyScaled",
    stageWidth = 960,
    stageHeight = 540,
    visualScaleOverride,
    omitStageManager = false,
} = {}) {
    const calculateVisualScale = createVisualScaleCalculator();
    const state = {
        mode        : mode,
        stageWidth  : stageWidth,
        stageHeight : stageHeight,
    };

    class FakeContainerBase {
        constructor() {
            this._x = 0;
            this._y = 0;
            this._scaleX = 1;
            this._scaleY = 1;
            this._w = 0;
            this._h = 0;
            this._unscaledW = 960;
            this._unscaledH = 540;
        }
        addChild() {}
        applySizeFromSizerInfo(width, height) {
            let updated = false;
            if (width != null) {
                updated = updated || (this._unscaledW !== width);
                this._unscaledW = width;
            }
            if (height != null) {
                updated = updated || (this._unscaledH !== height);
                this._unscaledH = height;
            }
            return updated;
        }
        getUnscaledWidth() {
            return this._unscaledW;
        }
        getUnscaledHeight() {
            return this._unscaledH;
        }
        getUnscaledManualWidth() {
            return this._w;
        }
        getUnscaledManualHeight() {
            return this._h;
        }
        setUnscaledManualWidth(w) {
            this._w = w;
            this._unscaledW = w;
            return true;
        }
        setUnscaledManualHeight(h) {
            this._h = h;
            this._unscaledH = h;
            return true;
        }
        getX() {
            return this._x;
        }
        setX(x) {
            this._x = x;
        }
        getY() {
            return this._y;
        }
        setY(y) {
            this._y = y;
        }
        getScaleX() {
            return this._scaleX;
        }
        setScaleX(s) {
            this._scaleX = s;
        }
        getScaleY() {
            return this._scaleY;
        }
        setScaleY(s) {
            this._scaleY = s;
        }
        localToGlobal(x, y) {
            return {
                x : this._x + x * this._scaleX,
                y : this._y + y * this._scaleY,
            };
        }
        globalToLocal(x, y) {
            return {
                x : (x - this._x) / this._scaleX,
                y : (y - this._y) / this._scaleY,
            };
        }
    }

    const internal = {
        Notifications_Dispatcher : { dispatch : function () {} },
        Tween_Executor           : {
            Executor : {
                removeTweens : function () {},
                get          : function () {
                    return { to : function () {} }; 
                }, 
            }, 
        },
        Helpers_Misc : {
            getExisted : function (v) {
                return v; 
            }, 
        },
        Geometries_Utils_Common : {
            getPointDistance : function (x1, y1, x2, y2) {
                return Math.hypot(x2 - x1, y2 - y1);
            },
        },
        Helpers_PointerInput          : { MouseStyleType : { Pointer : 0 }, PointerEventType : {} },
        Ui_Components_UiContainer     : { UiContainer : FakeContainerBase },
        Ui_Components_UiContainerBase : { UiContainerBase : FakeContainerBase },
    };

    if (!omitStageManager) {
        internal.Stages_StageManager = {
            getScreenAdapterMode : function () {
                return state.mode;
            },
            getViewportVisualScale : function () {
                if (visualScaleOverride !== undefined) {
                    return visualScaleOverride;
                }
                return calculateVisualScale(state.mode, state.stageWidth, state.stageHeight);
            },
        };
    }

    const mod = loadTranspiledBoardModule("ui/components/UiZoomableComponent.ts", internal);
    const zoomable = new mod.UiZoomableComponent();
    return {
        zoomable : zoomable,
        state    : state,
    };
}

function createWarViewHarness({
    mode = "legacyScaled",
    stageWidth = 960,
    stageHeight = 540,
    math = createDeterministicMath([0.8, 0.9, 0.6, 0.1]),
    withStage = true,
    stageSupportsListeners = true,
} = {}) {
    const calculateVisualScale = createVisualScaleCalculator();
    const state = {
        mode            : mode,
        stageWidth      : stageWidth,
        stageHeight     : stageHeight,
        resizeListeners : [],
        addCalls        : 0,
        removeCalls     : 0,
    };

    const stage = withStage
        ? {
            get stageWidth() {
                return state.stageWidth;
            },
            get stageHeight() {
                return state.stageHeight;
            },
        }
        : undefined;

    if (stage && stageSupportsListeners) {
        stage.addEventListener = function (type, listener, thisObject) {
            state.addCalls += 1;
            state.resizeListeners.push({ type : type, listener : listener, thisObject : thisObject });
        };
        stage.removeEventListener = function (type, listener, thisObject) {
            state.removeCalls += 1;
            const idx = state.resizeListeners.findIndex(function (entry) {
                return entry.type === type && entry.listener === listener && entry.thisObject === thisObject;
            });
            if (idx >= 0) {
                state.resizeListeners.splice(idx, 1);
            }
        };
    }

    function dispatchStageResize() {
        for (const entry of state.resizeListeners.slice()) {
            entry.listener.call(entry.thisObject);
        }
    }

    class FakeRwWarBase {}
    class FakeMeWar {}

    class FakeUiContainer {
        constructor() {
            this._children = [];
            this._visible = true;
            this._lastSizerOptions = null;
            this._addedSizerHistory = [];
            this._eventListeners = [];
            this._sizerInfo = {
                addSizerOptions : (opts) => {
                    this._addedSizerHistory.push(opts);
                },
                setSizerOptions : (opts) => {
                    this._lastSizerOptions = opts;
                },
            };
        }
        checkAndInitSizerInfo() {
            return this._sizerInfo;
        }
        addUiChild(child) {
            this._children.push(child);
            return child;
        }
        addEventListener(type, listener, thisObject) {
            this._eventListeners.push({ type : type, listener : listener, thisObject : thisObject });
        }
        removeEventListener(type, listener, thisObject) {
            const idx = this._eventListeners.findIndex(function (entry) {
                return entry.type === type && entry.listener === listener && entry.thisObject === thisObject;
            });
            if (idx >= 0) {
                this._eventListeners.splice(idx, 1);
            }
        }
        setIsTouchChildrenEnabled() {}
        setIsVisible(visible) {
            this._visible = visible;
        }
        getIsVisible() {
            return this._visible;
        }
    }

    class FakeUiLabel extends FakeUiContainer {
        constructor() {
            super();
            this._text = "";
            this._fontSize = null;
            this._strokeWidth = null;
            this._y = null;
            this.layoutHistory = [];
        }
        setFontSize(size) {
            this._fontSize = size;
            this._record();
        }
        setStrokeWidth(width) {
            this._strokeWidth = width;
            this._record();
        }
        setY(y) {
            this._y = y;
            this._record();
        }
        _record() {
            this.layoutHistory.push({
                fontSize    : this._fontSize,
                strokeWidth : this._strokeWidth,
                y           : this._y,
            });
        }
        setHorizontalAlign() {}
        setText(text) {
            this._text = text;
        }
        getText() {
            return this._text;
        }
    }

    class FakeZoomableComponent extends FakeUiContainer {
        constructor() {
            super();
            this._boundarySpacings = null;
            this._boundaryHistory = [];
            this._contentX = 0;
            this._contentY = 0;
            this._contentScale = 1;
            this._hasUserAdjustedScale = false;
            this.fitCalls = 0;
            this.tweenCalls = [];
        }
        setBoundarySpacings(left, right, top, bottom) {
            const spacing = {
                left : left, right : right, top : top, bottom : bottom, 
            };
            this._boundarySpacings = spacing;
            this._boundaryHistory.push(spacing);
        }
        removeAllContents() {}
        setContentSize() {}
        addContent() {}
        setContentScale(scale) {
            this._hasUserAdjustedScale = true;
            this._contentScale = scale;
        }
        getContentScale() {
            return this._contentScale;
        }
        fitContentToBoundary() {
            this._hasUserAdjustedScale = false;
            this.fitCalls += 1;
        }
        getFitContentScale() {
            return 1;
        }
        getMinContentScale() {
            return 1;
        }
        getHasUserAdjustedScale() {
            return this._hasUserAdjustedScale;
        }
        setContentX(x) {
            this._contentX = x;
        }
        setContentY(y) {
            this._contentY = y;
        }
        getContentX() {
            return this._contentX;
        }
        getContentY() {
            return this._contentY;
        }
        getRevisedContentX(x) {
            return x;
        }
        getRevisedContentY(y) {
            return y;
        }
        getContentsContainerLocalToGlobal(point) {
            return {
                x : this._contentX + point.x * this._contentScale,
                y : this._contentY + point.y * this._contentScale,
            };
        }
        tweenContentToPoint(x, y) {
            this.tweenCalls.push([x, y]);
        }
        setMouseWheelListenerEnabled() {}
    }

    const internal = {
        BaseWar_Model_BwHudHelpers : {
            extractPersistentTextLines : function (war) {
                if (!war?.getIsRunning()) {
                    return [];
                }
                const warEventManager = war.getWarEventManager();
                const textArray = [];
                for (const actionId of warEventManager.getOpaIdArray()) {
                    const action = warEventManager.getWarEventAction(actionId).getWeaPersistentShowText();
                    if (action) {
                        textArray.push(warEventManager.handleEscapeText(
                            internal.Lang_Utils.getLanguageText({ textArray : action.getTextArray() }) ?? internal.Lang_Constants.UndefinedError,
                        ));
                    }
                }
                return textArray;
            },
        },
        Egret_Egret : {
            Event      : { ENTER_FRAME : "enterFrame", RESIZE : "resize" },
            setTimeout : function () {
                return 1; 
            },
            clearTimeout : function () {},
        },
        Geometries_Constants                : { BoardViewTransformId : { Identity : 0 } },
        Geometries_Utils_BoardViewTransform : {
            loadBoardViewTransformId : function () {
                return 0; 
            },
            getVisualMapSize : function (mapSize) {
                return mapSize; 
            },
            getVisualGridIndex : function (gridIndex) {
                return gridIndex; 
            },
            getLogicalGridIndex : function (gridIndex) {
                return gridIndex; 
            },
        },
        Graphics_Utils : {
            getCurrentTextureResolutionConfig : function () {
                return { gridWidth : 40, gridHeight : 40 }; 
            },
        },
        Helpers_Misc : {
            createLazyFunc : function (fn) {
                return fn; 
            },
            getExisted : function (v) {
                if (v == null) {
                    throw new Error("expected value");
                }
                return v;
            },
        },
        Lang_Constants : { UndefinedError : "ERR" },
        Lang_Utils     : {
            getLanguageText : function () {
                return ""; 
            }, 
        },
        MapEditor_Models_MeWar   : { MeWar : FakeMeWar },
        Notifications_Dispatcher : {
            addEventListeners    : function () {},
            removeEventListeners : function () {},
        },
        Numbers_Utils : {
            getValueInRange : function ({ minValue, maxValue, rawValue }) {
                return Math.min(maxValue, Math.max(minValue, rawValue));
            },
        },
        ReplayWar_Model_RwWarBase : { RwWarBase : FakeRwWarBase },
        Stages_BoardRuntime       : {
            asConcreteFieldView : function (v) {
                return v; 
            },
            asConcreteWeatherView : function (v) {
                return v; 
            },
        },
        Stages_StageManager : {
            getStage : function () {
                return stage; 
            },
            getScreenAdapterMode : function () {
                return state.mode; 
            },
            getViewportVisualScale : function () {
                return calculateVisualScale(state.mode, state.stageWidth, state.stageHeight);
            },
        },
        Tween_Executor                    : { Executor : { removeTweens : function () {} } },
        Ui_Components_UiContainer         : { UiContainer : FakeUiContainer },
        Ui_Components_UiLabel             : { UiLabel : FakeUiLabel },
        Ui_Components_UiZoomableComponent : { UiZoomableComponent : FakeZoomableComponent },
        Ui_Types_UiHorizontalAlign        : { UiHorizontalAlign : { Center : 1 } },
        Ui_Types_UiVerticalAlign          : { UiVerticalAlign : { Middle : 1 } },
        Users_Model                       : {
            getSelfSettingsIsScreenVibrationEnabled : function () {
                return true; 
            }, 
        },
    };

    const mod = loadTranspiledBoardModule("baseWar/view/WarView.ts", internal, { Math : math });
    const view = new mod.WarView();

    function makeWar(Proto) {
        const war = Object.create(Proto);
        war.getTileMap = function () {
            return {
                getMapSize : function () {
                    return {
                        getWidth : function () {
                            return 20; 
                        },
                        getHeight : function () {
                            return 20; 
                        }, 
                    }; 
                }, 
            };
        };
        war.getField = function () {
            return {
                getView : function () {
                    return null; 
                }, 
            };
        };
        war.getWeatherManager = function () {
            return {
                getView : function () {
                    return null; 
                }, 
            };
        };
        war.getIsRunning = function () {
            return false;
        };
        return war;
    }

    return {
        view                : view,
        state               : state,
        FakeRwWarBase       : FakeRwWarBase,
        FakeMeWar           : FakeMeWar,
        makeWar             : makeWar,
        dispatchStageResize : dispatchStageResize,
    };
}

function createWeatherHarness({
    width = 960,
    height = 540,
    visualScale = 1,
    animType = 1,
    math = createDeterministicMath([0.5]),
} = {}) {
    const state = {
        width       : width,
        height      : height,
        visualScale : visualScale,
        animType    : animType,
        tweens      : [],
    };

    class FakeContainer {
        constructor() {
            this._w = state.width;
            this._h = state.height;
            this._children = [];
            this._sizerInfo = {
                addSizerOptions : function () {},
                setSizerOptions : function () {},
            };
        }
        checkAndInitSizerInfo() {
            return this._sizerInfo;
        }
        setIsTouchChildrenEnabled() {}
        setRotationInDegree() {}
        setAlpha() {}
        addUiChild(child) {
            if (!this._children.includes(child)) {
                this._children.push(child);
            }
            child._parent = this;
            return child;
        }
        removeChild(child) {
            const idx = this._children.indexOf(child);
            if (idx >= 0) {
                this._children.splice(idx, 1);
            }
            child._parent = null;
            return child;
        }
        getUnscaledWidth() {
            return this._w;
        }
        getUnscaledHeight() {
            return this._h;
        }
        setUnscaledManualWidth(w) {
            this._w = w;
            return true;
        }
        setUnscaledManualHeight(h) {
            this._h = h;
            return true;
        }
        applySizeFromSizerInfo(w, h) {
            const changed = (w !== this._w) || (h !== this._h);
            if (w != null) {
                this._w = w;
            }
            if (h != null) {
                this._h = h;
            }
            return changed;
        }
    }

    class FakeUiImage {
        constructor(options) {
            this.textureSourceName = options.textureSourceName;
            this._w = null;
            this._h = null;
            this._scaleX = 1;
            this._scaleY = 1;
            this._rotation = 0;
            this._parent = null;
            this.manualWidthWrites = [];
        }
        setUnscaledManualWidth(w) {
            this._w = w;
            this.manualWidthWrites.push(w);
        }
        getUnscaledManualWidth() {
            return this._w;
        }
        setUnscaledManualHeight(h) {
            this._h = h;
        }
        getUnscaledManualHeight() {
            return this._h;
        }
        setScaleX(sx) {
            this._scaleX = sx;
        }
        getScaleX() {
            return this._scaleX;
        }
        setScaleY(sy) {
            this._scaleY = sy;
        }
        getScaleY() {
            return this._scaleY;
        }
        setRotationInDegree(deg) {
            this._rotation = deg;
        }
        getParent() {
            return this._parent;
        }
    }

    const internal = {
        Helpers_Misc : {
            getExisted : function (v) {
                return v; 
            }, 
        },
        LocalData_Storage : {
            getShowWeatherAnimation : function () {
                return true; 
            }, 
        },
        Notifications_Dispatcher : {
            addEventListeners    : function () {},
            removeEventListeners : function () {},
        },
        Stages_StageManager : {
            getViewportVisualScale : function () {
                return state.visualScale; 
            },
        },
        Tween_Ease     : { sineInOut : "sineInOut" },
        Tween_Executor : {
            Executor : {
                removeTweens : function () {},
                get          : function (target, options) {
                    const record = {
                        target  : target,
                        options : options ?? null,
                        steps   : [],
                    };
                    state.tweens.push(record);
                    const chain = {
                        set : function (props) {
                            record.steps.push({ kind : "set", props : props });
                            return chain;
                        },
                        to : function (props, duration, ease) {
                            record.steps.push({
                                kind : "to", props : props, duration : duration, ease : ease, 
                            });
                            return chain;
                        },
                        call : function (fn) {
                            record.steps.push({ kind : "call", fn : fn });
                            return chain;
                        },
                    };
                    return chain;
                },
            },
        },
        Ui_Components_UiContainer  : { UiContainer : FakeContainer },
        Ui_Components_UiImage      : { UiImage : FakeUiImage },
        Ui_Types_UiHorizontalAlign : { UiHorizontalAlign : { Center : 1 } },
        Ui_Types_UiVerticalAlign   : { UiVerticalAlign : { Middle : 1 } },
        Utils_ClientErrorCode      : { ClientErrorCode : { BwWeatherManagerView_GetWeatherManager_00 : 1 } },
        Weathers_Constants         : { AnimationType : { Rainy : 1, Sandstorm : 2, Snowy : 3 } },
        Weathers_Manager           : {},
    };

    const mod = loadTranspiledBoardModule("weathers/View.ts", internal, { Math : math });
    const view = new mod.View();
    view.init({
        getCurrentWeatherType : function () {
            return 1; 
        },
        getWar : function () {
            return {
                getGcData : function () {
                    return {
                        getWeatherCfg : function () {
                            return {
                                getAnim : function () {
                                    return state.animType; 
                                }, 
                            };
                        },
                    };
                },
            };
        },
    });
    return {
        view  : view,
        state : state,
    };
}

test("StageManager.calculateViewportVisualScale and getViewportVisualScale cover all 7 resolutions and invalid inputs", async () => {
    const load = await loadBoardInternalModules();
    const Stages_StageManager = await load(path.join(srcDir, "stages", "StageManager.ts"));
    Stages_StageManager.resetForTest();

    assert.equal(Stages_StageManager.calculateViewportVisualScale("legacyScaled", 390, 844), 1);
    assert.equal(Stages_StageManager.calculateViewportVisualScale("legacyScaled", 1920, 1080), 1);
    assert.equal(Stages_StageManager.calculateViewportVisualScale("legacyScaled", 3840, 2160), 1);

    const cases = [
        [960, 540, 1],
        [390, 844, 1],
        [844, 390, 1],
        [1280, 720, 1280 / 960],
        [1920, 1080, 2],
        [2560, 1440, 2560 / 960],
        [3840, 2160, 4],
    ];
    for (const [w, h, expected] of cases) {
        const actual = Stages_StageManager.calculateViewportVisualScale("viewport", w, h);
        assert.ok(Math.abs(actual - expected) < 1e-9, `Expected ${w}x${h} -> ${expected}, got ${actual}`);
    }

    for (const [w, h] of [[0, 540], [960, 0], [-100, 540], [960, -100], [Number.NaN, 540], [960, Number.POSITIVE_INFINITY]]) {
        assert.equal(Stages_StageManager.calculateViewportVisualScale("viewport", w, h), 1);
    }

    assert.equal(Stages_StageManager.getViewportVisualScale(), 1);
    Stages_StageManager.setScreenAdapterMode("viewport");
    assert.equal(Stages_StageManager.getViewportVisualScale(), 1);

    const fakeStage = {
        stageWidth          : 1920,
        stageHeight         : 1080,
        orientation         : "",
        setContentSize      : function () {},
        addEventListener    : function () {},
        removeEventListener : function () {},
        addChild            : function () {},
    };
    const liveManager = loadTranspiledBoardModule("stages/StageManager.ts", {
        Stages_Constants : {
            Dimension : { DesignWidth : 960, DesignMinHeight : 540 },
            Scale     : { MinScale : 100, MaxScale : 200 },
        },
        Stages_EgretHost : {
            getWebPlayer : function () {
                return undefined; 
            }, 
        },
        Graphics_Constants : {
            DisplayLayerId : {
                Bottom : 0, Scene : 1, Hud0 : 2, Hud1 : 3, Hud2 : 4, Hud3 : 5, Notify0 : 6, Notify1 : 7, FloatText : 8, Top : 9, 
            }, 
        },
        Helpers_PointerInput : { enable : function () {} },
        Helpers_Misc         : {
            getExisted : function (v) {
                return v; 
            },
            newError : function (m) {
                return new Error(m); 
            }, 
        },
        Ui_Components_UiLayer : {
            UiLayer : class {
                resize() {} 
            }, 
        },
        Ui_Utils_UiSizerHelpers : { init : function () {}, resetForTest : function () {} },
        Egret_Egret             : {
            startTick        : function () {},
            stopTick         : function () {},
            updateAllScreens : function () {},
            OrientationMode  : { AUTO : "auto" },
            Event            : { RESIZE : "resize" },
        },
        Utils_ClientErrorCode : { ClientErrorCode : { StageManager_AddLayer_00 : 1 } },
        Egret_Sys             : { ScreenAdapterHelper : { screenAdapter : undefined } },
    });
    liveManager.init(fakeStage, { screenAdapterMode : "viewport" });
    assert.equal(liveManager.getViewportVisualScale(), 2);

    fakeStage.stageWidth = 3840;
    fakeStage.stageHeight = 2160;
    assert.equal(liveManager.getViewportVisualScale(), 4);

    fakeStage.stageWidth = 390;
    fakeStage.stageHeight = 844;
    assert.equal(liveManager.getViewportVisualScale(), 1);

    liveManager.setScreenAdapterMode("legacyScaled");
    fakeStage.stageWidth = 3840;
    fakeStage.stageHeight = 2160;
    assert.equal(liveManager.getViewportVisualScale(), 1);

    liveManager.resetForTest();
    assert.equal(liveManager.getViewportVisualScale(), 1);
});

test("UiZoomableComponent scales MAX_CONTENT_SCALE by visualScale and re-clamps on shrink", () => {
    const legacy = createZoomableHarness({ mode : "legacyScaled", stageWidth : 1920, stageHeight : 1080 });
    legacy.zoomable.setContentSize(400, 300);
    legacy.zoomable.setContentScale(100, true);
    assert.equal(legacy.zoomable.getContentScale(), 6);
    legacy.zoomable.setContentScale(1, false);
    legacy.zoomable.setZoomByScroll(10, 10, 100000);
    assert.equal(legacy.zoomable.getContentScale(), 6);

    const scaleCases = [
        [390, 844, 6],
        [1280, 720, 8],
        [1920, 1080, 12],
        [3840, 2160, 24],
    ];
    for (const [w, h, expectedMax] of scaleCases) {
        const harness = createZoomableHarness({ mode : "viewport", stageWidth : w, stageHeight : h });
        harness.zoomable.setContentSize(400, 300);
        harness.zoomable.setContentScale(100, true);
        assert.ok(Math.abs(harness.zoomable.getContentScale() - expectedMax) < 1e-9, `Expected ${w}x${h} max scale ${expectedMax}, got ${harness.zoomable.getContentScale()}`);
    }

    // Shrinking stage re-clamps scale from 12 down to 6 on applySizeFromSizerInfo and setBoundarySpacings
    const shrinkA = createZoomableHarness({ mode : "viewport", stageWidth : 1920, stageHeight : 1080 });
    shrinkA.zoomable.setContentSize(400, 300);
    shrinkA.zoomable.setContentScale(12, true);
    assert.equal(shrinkA.zoomable.getContentScale(), 12);
    shrinkA.state.stageWidth = 390;
    shrinkA.state.stageHeight = 844;
    shrinkA.zoomable.applySizeFromSizerInfo(390, 844);
    assert.equal(shrinkA.zoomable.getContentScale(), 6);

    const shrinkB = createZoomableHarness({ mode : "viewport", stageWidth : 1920, stageHeight : 1080 });
    shrinkB.zoomable.setContentSize(400, 300);
    shrinkB.zoomable.setContentScale(12, true);
    assert.equal(shrinkB.zoomable.getContentScale(), 12);
    shrinkB.state.stageWidth = 390;
    shrinkB.state.stageHeight = 844;
    shrinkB.zoomable.setBoundarySpacings(10, 10, 10, 10);
    assert.equal(shrinkB.zoomable.getContentScale(), 6);

    // Omitted Stages_StageManager or invalid visualScale falls back to 1 (max scale 6)
    const omitted = createZoomableHarness({ omitStageManager : true });
    omitted.zoomable.setContentSize(400, 300);
    omitted.zoomable.setContentScale(100, true);
    assert.equal(omitted.zoomable.getContentScale(), 6);

    for (const invalid of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
        const harness = createZoomableHarness({ visualScaleOverride : invalid });
        harness.zoomable.setContentSize(400, 300);
        harness.zoomable.setContentScale(100, true);
        assert.equal(harness.zoomable.getContentScale(), 6);
    }
});

test("WarView calibrates default padding, focus clamping, custom safe area, Stage.RESIZE lifecycle, vibration, and persistent text", () => {
    // 1. legacyScaled preserves exact defaults
    const legacy = createWarViewHarness({ mode : "legacyScaled", stageWidth : 1920, stageHeight : 1080 });
    assert.deepEqual({ ...legacy.view.getEffectivePadding() }, {
        left : 150, right : 150, top : 120, bottom : 20, 
    });
    assert.equal(legacy.view.getFocusCentralPadding(), 120);
    assert.equal(legacy.view._labelPersistentText._fontSize, 12);
    assert.equal(legacy.view._labelPersistentText._strokeWidth, 2);
    assert.equal(legacy.view._labelPersistentText._y, 60);

    legacy.view.init(legacy.makeWar(legacy.FakeRwWarBase.prototype));
    assert.deepEqual({ ...legacy.view.getEffectivePadding() }, {
        left : 150, right : 150, top : 60, bottom : 20, 
    });
    legacy.view.init(legacy.makeWar(legacy.FakeMeWar.prototype));
    assert.deepEqual({ ...legacy.view.getEffectivePadding() }, {
        left : 90, right : 90, top : 120, bottom : 120, 
    });

    // legacyScaled tweenGridToCentralArea fallback uses 120
    const legacyField = legacy.view.getFieldContainer();
    legacyField.setContentScale(1, false);
    legacyField.tweenCalls.length = 0;
    legacy.view.tweenGridToCentralArea({
        getX : function () {
            return 0; 
        },
        getY : function () {
            return 0; 
        }, 
    });
    // Grid (0,0) center = (20,20), topLeft = (0,0), bottomRight = (40,40), left=120 -> minX=140, contentX = 120
    assert.deepEqual(legacyField.tweenCalls, [[120, 120]]);

    // 2. viewport 390x844 clamps single side <= 25% (97px horizontal)
    const portrait = createWarViewHarness({ mode : "viewport", stageWidth : 390, stageHeight : 844 });
    const portraitDefault = portrait.view.getEffectivePadding();
    assert.equal(Object.isFrozen(portraitDefault), true);
    assert.deepEqual({ ...portraitDefault }, {
        left : 97, right : 97, top : 120, bottom : 20, 
    });
    portrait.view.init(portrait.makeWar(portrait.FakeRwWarBase.prototype));
    assert.deepEqual({ ...portrait.view.getEffectivePadding() }, {
        left : 97, right : 97, top : 60, bottom : 20, 
    });
    portrait.view.init(portrait.makeWar(portrait.FakeMeWar.prototype));
    assert.deepEqual({ ...portrait.view.getEffectivePadding() }, {
        left : 90, right : 90, top : 120, bottom : 120, 
    });

    const portraitField = portrait.view.getFieldContainer();
    portraitField.setContentScale(1, false);
    portraitField.tweenCalls.length = 0;
    portrait.view.tweenGridToCentralArea({
        getX : function () {
            return 0; 
        },
        getY : function () {
            return 0; 
        }, 
    });
    assert.deepEqual(portraitField.tweenCalls, [[97, 120]]);

    // 3. viewport 844x390 clamps vertical single side to 97px
    const landscape = createWarViewHarness({ mode : "viewport", stageWidth : 844, stageHeight : 390 });
    assert.deepEqual({ ...landscape.view.getEffectivePadding() }, {
        left : 150, right : 150, top : 97, bottom : 20, 
    });
    landscape.view.init(landscape.makeWar(landscape.FakeMeWar.prototype));
    assert.deepEqual({ ...landscape.view.getEffectivePadding() }, {
        left : 90, right : 90, top : 97, bottom : 97, 
    });
    const landscapeField = landscape.view.getFieldContainer();
    landscapeField.setContentScale(1, false);
    landscapeField.tweenCalls.length = 0;
    landscape.view.tweenGridToCentralArea({
        getX : function () {
            return 0; 
        },
        getY : function () {
            return 0; 
        }, 
    });
    assert.deepEqual(landscapeField.tweenCalls, [[120, 97]]);

    // 4. viewport 1920x1080 & 3840x2160 scale padding & focus central padding
    const fhd = createWarViewHarness({ mode : "viewport", stageWidth : 1920, stageHeight : 1080 });
    assert.deepEqual({ ...fhd.view.getEffectivePadding() }, {
        left : 300, right : 300, top : 240, bottom : 40, 
    });
    assert.equal(fhd.view.getFocusCentralPadding(), 240);
    assert.equal(fhd.view._labelPersistentText._fontSize, 24);
    assert.equal(fhd.view._labelPersistentText._strokeWidth, 4);
    assert.equal(fhd.view._labelPersistentText._y, 120);

    const uhd = createWarViewHarness({ mode : "viewport", stageWidth : 3840, stageHeight : 2160 });
    assert.deepEqual({ ...uhd.view.getEffectivePadding() }, {
        left : 600, right : 600, top : 480, bottom : 80, 
    });
    assert.equal(uhd.view.getFocusCentralPadding(), 480);
    assert.equal(uhd.view._labelPersistentText._fontSize, 48);
    assert.equal(uhd.view._labelPersistentText._strokeWidth, 8);
    assert.equal(uhd.view._labelPersistentText._y, 240);

    // 1280x720 persistent text layout (16, 3, 80)
    const hd = createWarViewHarness({ mode : "viewport", stageWidth : 1280, stageHeight : 720 });
    assert.equal(hd.view._labelPersistentText._fontSize, 16);
    assert.equal(hd.view._labelPersistentText._strokeWidth, 3);
    assert.equal(hd.view._labelPersistentText._y, 80);

    // 5. Custom safe area bypasses viewport scaling/clamping and survives Stage.RESIZE while text updates
    const resizeHarness = createWarViewHarness({ mode : "viewport", stageWidth : 1920, stageHeight : 1080 });
    resizeHarness.view.startRunningView();
    resizeHarness.view.startRunningView();
    assert.equal(resizeHarness.state.resizeListeners.length, 1);

    const custom = {
        left : 700, right : 10, top : 30, bottom : 40, 
    };
    resizeHarness.view.setSafeAreaPadding(custom);
    assert.deepEqual({ ...resizeHarness.view.getEffectivePadding() }, custom);

    resizeHarness.state.stageWidth = 3840;
    resizeHarness.state.stageHeight = 2160;
    resizeHarness.dispatchStageResize();
    assert.deepEqual({ ...resizeHarness.view.getFieldContainer()._boundarySpacings }, custom);
    assert.equal(resizeHarness.view._labelPersistentText._fontSize, 48);
    assert.equal(resizeHarness.view._labelPersistentText._strokeWidth, 8);
    assert.equal(resizeHarness.view._labelPersistentText._y, 240);

    resizeHarness.view.setSafeAreaPadding(null);
    assert.deepEqual({ ...resizeHarness.view.getEffectivePadding() }, {
        left : 600, right : 600, top : 480, bottom : 80, 
    });

    resizeHarness.state.stageWidth = 390;
    resizeHarness.state.stageHeight = 844;
    resizeHarness.dispatchStageResize();
    assert.deepEqual({ ...resizeHarness.view.getFieldContainer()._boundarySpacings }, {
        left : 97, right : 97, top : 120, bottom : 20, 
    });
    assert.equal(resizeHarness.view._labelPersistentText._fontSize, 12);
    assert.equal(resizeHarness.view._labelPersistentText._strokeWidth, 2);
    assert.equal(resizeHarness.view._labelPersistentText._y, 60);

    resizeHarness.view.stopRunning();
    assert.equal(resizeHarness.state.resizeListeners.length, 0);
    resizeHarness.state.stageWidth = 1920;
    resizeHarness.state.stageHeight = 1080;
    resizeHarness.dispatchStageResize();
    assert.deepEqual({ ...resizeHarness.view.getFieldContainer()._boundarySpacings }, {
        left : 97, right : 97, top : 120, bottom : 20, 
    });
    assert.equal(resizeHarness.view._labelPersistentText._fontSize, 12);

    // dispose() also removes resize listener
    resizeHarness.view.startRunningView();
    assert.equal(resizeHarness.state.resizeListeners.length, 1);
    resizeHarness.view.dispose();
    assert.equal(resizeHarness.state.resizeListeners.length, 0);

    // Null-safe when stage is missing or lacks listener methods
    const noStage = createWarViewHarness({ withStage : false });
    assert.doesNotThrow(function () {
        noStage.view.startRunningView();
        noStage.view.stopRunning();
    });
    const minimalStage = createWarViewHarness({ stageSupportsListeners : false });
    assert.doesNotThrow(function () {
        minimalStage.view.startRunningView();
        minimalStage.view.stopRunning();
    });

    // 6. Vibration scaling (1x, 2x, 4x)
    const vibCases = [
        ["legacyScaled", 1920, 1080, 1],
        ["viewport", 1920, 1080, 2],
        ["viewport", 3840, 2160, 4],
    ];
    for (const [m, w, h, expectedScale] of vibCases) {
        const vib = createWarViewHarness({
            mode        : m,
            stageWidth  : w,
            stageHeight : h,
            math        : createDeterministicMath([0.8, 0.9, 0.6, 0.1]),
        });
        vib.view.showVibration(450, 5);
        vib.view._checkAndVibrate();
        const last = vib.view.getFieldContainer()._addedSizerHistory.at(-1);
        assert.ok(Math.abs(last.verticalAlign.offset - 0.8 * 5 * expectedScale) < 1e-9);
        assert.ok(Math.abs(last.horizontalAlign.offset - -0.6 * 5 * expectedScale) < 1e-9);
    }
});

test("UiZoomableComponent relaxes min scale to 0.5x fitScale only in viewport mode and keeps initial fit", () => {
    // 1. legacyScaled keeps min scale === fitScale across setContentScale, scroll, and pinch
    const legacy = createZoomableHarness({ mode : "legacyScaled", stageWidth : 960, stageHeight : 540 });
    legacy.zoomable.applySizeFromSizerInfo(800, 400);
    legacy.zoomable.setContentSize(400, 200);
    legacy.zoomable.fitContentToBoundary();
    assert.ok(Math.abs(legacy.zoomable.getFitContentScale() - 2) < 1e-9);
    assert.ok(Math.abs(legacy.zoomable.getMinContentScale() - 2) < 1e-9);
    assert.ok(Math.abs(legacy.zoomable.getContentScale() - 2) < 1e-9);

    legacy.zoomable.setContentScale(0.5, true);
    assert.ok(Math.abs(legacy.zoomable.getContentScale() - 2) < 1e-9);
    legacy.zoomable.setZoomByScroll(400, 200, -500);
    assert.ok(Math.abs(legacy.zoomable.getContentScale() - 2) < 1e-9);
    legacy.zoomable.setZoomByTouches(
        new Map([[1, { x : 350, y : 200 }], [2, { x : 450, y : 200 }]]),
        new Map([[1, { x : 200, y : 200 }], [2, { x : 600, y : 200 }]]),
    );
    assert.ok(Math.abs(legacy.zoomable.getContentScale() - 2) < 1e-9);

    // 2. viewport mode fits to fitScale (2) initially, allows zoom-out to 0.5 * fitScale (1), clamps below, and centers
    const vp = createZoomableHarness({ mode : "viewport", stageWidth : 960, stageHeight : 540 });
    vp.zoomable.applySizeFromSizerInfo(800, 400);
    vp.zoomable.setBoundarySpacings(100, 100, 50, 50); // boundary 600x300, content 400x200 => fit=1.5, min=0.75
    vp.zoomable.setContentSize(400, 200);
    vp.zoomable.fitContentToBoundary();
    assert.ok(Math.abs(vp.zoomable.getFitContentScale() - 1.5) < 1e-9);
    assert.ok(Math.abs(vp.zoomable.getMinContentScale() - 0.75) < 1e-9);
    assert.ok(Math.abs(vp.zoomable.getContentScale() - 1.5) < 1e-9);
    assert.equal(vp.zoomable.getHasUserAdjustedScale(), false);

    // Scroll zoom out below fitScale down to 0.75 clamp
    vp.zoomable.setZoomByScroll(400, 200, -500); // factor 0.5 => 0.75
    assert.equal(vp.zoomable.getHasUserAdjustedScale(), true);
    assert.ok(Math.abs(vp.zoomable.getContentScale() - 0.75) < 1e-9);
    // Centered in boundary (left=100, width=600, content=400*0.75=300 => x=250; top=50, height=300, content=200*0.75=150 => y=125)
    assert.ok(Math.abs(vp.zoomable.getContentX() - 250) < 1e-9);
    assert.ok(Math.abs(vp.zoomable.getContentY() - 125) < 1e-9);

    // Further scroll zoom out stays clamped at 0.75
    vp.zoomable.setZoomByScroll(400, 200, -500);
    assert.ok(Math.abs(vp.zoomable.getContentScale() - 0.75) < 1e-9);

    // Pinch zoom out from fitScale reaches 0.75 and clamps there
    vp.zoomable.fitContentToBoundary();
    assert.ok(Math.abs(vp.zoomable.getContentScale() - 1.5) < 1e-9);
    vp.zoomable.setZoomByTouches(
        new Map([[1, { x : 350, y : 200 }], [2, { x : 450, y : 200 }]]),
        new Map([[1, { x : 200, y : 200 }], [2, { x : 600, y : 200 }]]),
    );
    assert.ok(Math.abs(vp.zoomable.getContentScale() - 0.75) < 1e-9);
    assert.ok(Math.abs(vp.zoomable.getContentX() - 250) < 1e-9);
    assert.ok(Math.abs(vp.zoomable.getContentY() - 125) < 1e-9);

    // setContentScale clamps below 0.75 to 0.75
    vp.zoomable.setContentScale(0.1, true);
    assert.ok(Math.abs(vp.zoomable.getContentScale() - 0.75) < 1e-9);

    // 3. Deferred fitContentToBoundary before layout size arrives resolves to fitScale once sized
    const deferred = createZoomableHarness({ mode : "viewport", stageWidth : 960, stageHeight : 540 });
    deferred.zoomable.applySizeFromSizerInfo(0, 0);
    deferred.zoomable.setBoundarySpacings(50, 50, 25, 25);
    deferred.zoomable.setContentSize(200, 100);
    deferred.zoomable.fitContentToBoundary();
    deferred.zoomable.applySizeFromSizerInfo(500, 250); // boundary 400x200 => fit=2, min=1
    assert.ok(Math.abs(deferred.zoomable.getContentScale() - 2) < 1e-9);
    assert.ok(Math.abs(deferred.zoomable.getContentX() - 50) < 1e-9);
    assert.ok(Math.abs(deferred.zoomable.getContentY() - 25) < 1e-9);

    // Deferred fit is cancelled if setContentScale is invoked before valid bounds arrive
    const cancelled = createZoomableHarness({ mode : "viewport", stageWidth : 960, stageHeight : 540 });
    cancelled.zoomable.applySizeFromSizerInfo(0, 0);
    cancelled.zoomable.setContentSize(200, 100);
    cancelled.zoomable.fitContentToBoundary();
    cancelled.zoomable.setContentScale(1.2, true);
    cancelled.zoomable.applySizeFromSizerInfo(400, 200); // fit=2, min=1; manual scale 1.2 stays
    assert.ok(Math.abs(cancelled.zoomable.getContentScale() - 1.2) < 1e-9);

    // 4. Tiny map where fitScale > MAX_CONTENT_SCALE * visualScale still fits cleanly
    const tiny = createZoomableHarness({ mode : "viewport", stageWidth : 960, stageHeight : 540 });
    tiny.zoomable.applySizeFromSizerInfo(800, 400);
    tiny.zoomable.setContentSize(20, 20); // fit=20 > 6
    tiny.zoomable.fitContentToBoundary();
    assert.ok(Math.abs(tiny.zoomable.getFitContentScale() - 20) < 1e-9);
    assert.ok(Math.abs(tiny.zoomable.getMinContentScale() - 10) < 1e-9);
    assert.ok(Math.abs(tiny.zoomable.getContentScale() - 20) < 1e-9);

    // 5. Omitted Stages_StageManager falls back safely to legacy fitScale min limit
    const omitted = createZoomableHarness({ omitStageManager : true });
    omitted.zoomable.applySizeFromSizerInfo(800, 400);
    omitted.zoomable.setContentSize(400, 200);
    omitted.zoomable.fitContentToBoundary();
    assert.ok(Math.abs(omitted.zoomable.getMinContentScale() - 2) < 1e-9);
    omitted.zoomable.setContentScale(0.5, true);
    assert.ok(Math.abs(omitted.zoomable.getContentScale() - 2) < 1e-9);
});

test("WarView fits on init and refits once on first custom safe area unless user adjusted scale", () => {
    // Case A: default -> first custom refits once; second custom does NOT refit
    const hA = createWarViewHarness({ mode : "viewport", stageWidth : 960, stageHeight : 540 });
    const fieldA = hA.view.getFieldContainer();
    hA.view.init(hA.makeWar(hA.FakeRwWarBase.prototype));
    assert.equal(fieldA.fitCalls, 1);

    hA.view.setSafeAreaPadding({
        left : 40, right : 40, top : 60, bottom : 80,
    });
    assert.equal(fieldA.fitCalls, 2);

    hA.view.setSafeAreaPadding({
        left : 80, right : 80, top : 60, bottom : 80,
    });
    assert.equal(fieldA.fitCalls, 2);

    // Case B: user adjusts scale before first custom safe area -> does NOT refit
    const hB = createWarViewHarness({ mode : "viewport", stageWidth : 960, stageHeight : 540 });
    const fieldB = hB.view.getFieldContainer();
    hB.view.init(hB.makeWar(hB.FakeRwWarBase.prototype));
    assert.equal(fieldB.fitCalls, 1);

    fieldB.setContentScale(0.8, true);
    hB.view.setSafeAreaPadding({
        left : 40, right : 40, top : 60, bottom : 80,
    });
    assert.equal(fieldB.fitCalls, 1);
    assert.equal(fieldB.getContentScale(), 0.8);

    // Case C: custom safe area already set before init -> init marks it applied and later update does not refit
    const hC = createWarViewHarness({ mode : "viewport", stageWidth : 960, stageHeight : 540 });
    const fieldC = hC.view.getFieldContainer();
    hC.view.setSafeAreaPadding({
        left : 20, right : 20, top : 20, bottom : 20,
    });
    assert.equal(fieldC.fitCalls, 1);
    hC.view.init(hC.makeWar(hC.FakeRwWarBase.prototype));
    assert.equal(fieldC.fitCalls, 2);
    hC.view.setSafeAreaPadding(null);
    hC.view.setSafeAreaPadding({
        left : 60, right : 60, top : 60, bottom : 60,
    });
    assert.equal(fieldC.fitCalls, 2);
});

test("UiZoomableComponent enforces 20% screen-edge pan margins (with vertical UI floor) and locks center below inner span in viewport mode", () => {
    // 1. legacyScaled keeps flush clamping when content > boundary and locks center when content <= boundary
    const legacy = createZoomableHarness({ mode : "legacyScaled", stageWidth : 960, stageHeight : 540 });
    legacy.zoomable.applySizeFromSizerInfo(800, 400);
    legacy.zoomable.setBoundarySpacings(100, 100, 50, 50); // boundary 600x300
    legacy.zoomable.setContentSize(400, 200);
    legacy.zoomable.setContentScale(2, true);
    assert.ok(Math.abs(legacy.zoomable.getRevisedContentX(-500) - (-100)) < 1e-9);
    assert.ok(Math.abs(legacy.zoomable.getRevisedContentX(500) - 100) < 1e-9);
    assert.ok(Math.abs(legacy.zoomable.getRevisedContentY(-500) - (-50)) < 1e-9);
    assert.ok(Math.abs(legacy.zoomable.getRevisedContentY(500) - 50) < 1e-9);
    legacy.zoomable.fitContentToBoundary();
    assert.ok(Math.abs(legacy.zoomable.getRevisedContentX(-500) - 100) < 1e-9);
    assert.ok(Math.abs(legacy.zoomable.getRevisedContentX(500) - 100) < 1e-9);
    assert.ok(Math.abs(legacy.zoomable.getRevisedContentY(-500) - 50) < 1e-9);
    assert.ok(Math.abs(legacy.zoomable.getRevisedContentY(500) - 50) < 1e-9);

    // Omitted Stages_StageManager also stays strictly legacy
    const omitted = createZoomableHarness({ omitStageManager : true });
    omitted.zoomable.applySizeFromSizerInfo(800, 400);
    omitted.zoomable.setBoundarySpacings(100, 100, 50, 50);
    omitted.zoomable.setContentSize(400, 200);
    omitted.zoomable.setContentScale(2, true);
    assert.ok(Math.abs(omitted.zoomable.getRevisedContentX(500) - 100) < 1e-9);
    omitted.zoomable.fitContentToBoundary();
    assert.ok(Math.abs(omitted.zoomable.getRevisedContentX(500) - 100) < 1e-9);

    // 2. viewport mode with normal UI spacings (< 20% of screen): stage 1000x500, asymmetric spacings (80, 120, 40, 60)
    //    Horizontal ignores UI spacings -> marginX=200, panSpanW=600
    //    Vertical uses 20% -> marginY=100, panSpanH=300
    const vp = createZoomableHarness({ mode : "viewport", stageWidth : 1000, stageHeight : 500 });
    vp.zoomable.applySizeFromSizerInfo(1000, 500);
    vp.zoomable.setBoundarySpacings(80, 120, 40, 60);
    vp.zoomable.setContentSize(400, 200);

    // 2a. content > panSpan (scale=2 => content 800x400):
    //     X in [1000 - 200 - 800, 200] = [0, 200]; Y in [500 - 100 - 400, 100] = [0, 100]
    vp.zoomable.setContentScale(2, true);
    vp.zoomable.setDragByTouches({ x : 1000, y : 1000 }, { x : 0, y : 0 });
    assert.ok(Math.abs(vp.zoomable.getContentX() - 200) < 1e-9);
    assert.ok(Math.abs(vp.zoomable.getContentY() - 100) < 1e-9);
    vp.zoomable.setDragByTouches({ x : -2000, y : -2000 }, { x : 0, y : 0 });
    assert.ok(Math.abs(vp.zoomable.getContentX() - 0) < 1e-9);
    assert.ok(Math.abs(vp.zoomable.getContentY() - 0) < 1e-9);

    // 2b. content <= panSpan (scale=1 => content 400x200 <= 600x300): locked centered at (300, 150)
    vp.zoomable.setContentScale(1, true);
    assert.ok(Math.abs(vp.zoomable.getContentX() - 300) < 1e-9);
    assert.ok(Math.abs(vp.zoomable.getContentY() - 150) < 1e-9);
    vp.zoomable.setDragByTouches({ x : 500, y : 500 }, { x : 0, y : 0 });
    assert.ok(Math.abs(vp.zoomable.getContentX() - 300) < 1e-9);
    assert.ok(Math.abs(vp.zoomable.getContentY() - 150) < 1e-9);
    vp.zoomable.setDragByTouches({ x : -500, y : -500 }, { x : 0, y : 0 });
    assert.ok(Math.abs(vp.zoomable.getContentX() - 300) < 1e-9);
    assert.ok(Math.abs(vp.zoomable.getContentY() - 150) < 1e-9);

    // 2c. Continuity at exact boundary content === panSpan (scale=1.5 => content 600x300)
    vp.zoomable.setContentScale(1.5, true);
    assert.ok(Math.abs(vp.zoomable.getRevisedContentX(-500) - 200) < 1e-9);
    assert.ok(Math.abs(vp.zoomable.getRevisedContentX(500) - 200) < 1e-9);
    assert.ok(Math.abs(vp.zoomable.getRevisedContentY(-500) - 100) < 1e-9);
    assert.ok(Math.abs(vp.zoomable.getRevisedContentY(500) - 100) < 1e-9);

    // 3. viewport mode with tall mobile-portrait bottom UI (> 20% of screen height):
    //    stage 400x800, spacings (0, 0, 50, 200); marginY=160 -> panTop=160, panBottom=200, panSpanH=440
    const portrait = createZoomableHarness({ mode : "viewport", stageWidth : 400, stageHeight : 800 });
    portrait.zoomable.applySizeFromSizerInfo(400, 800);
    portrait.zoomable.setBoundarySpacings(0, 0, 50, 200); // safe boundary 400x550
    portrait.zoomable.setContentSize(400, 550); // fitScale=1 -> fills [50, 600]
    portrait.zoomable.fitContentToBoundary();
    // minY = 800 - 200 - 550 = 50, maxY = 160; initial fit stays at y=50 (bottom edge at 600)
    assert.ok(Math.abs(portrait.zoomable.getContentY() - 50) < 1e-9);
    assert.ok(Math.abs(portrait.zoomable.getRevisedContentY(-500) - 50) < 1e-9);
    assert.ok(Math.abs(portrait.zoomable.getRevisedContentY(500) - 160) < 1e-9);

    // Shrunk below panSpanH=440 (contentHeight=300): locked centered at 160 + (440 - 300)/2 = 230
    portrait.zoomable.setContentSize(400, 300);
    portrait.zoomable.setContentScale(1, true);
    assert.ok(Math.abs(portrait.zoomable.getRevisedContentY(-500) - 230) < 1e-9);
    assert.ok(Math.abs(portrait.zoomable.getRevisedContentY(500) - 230) < 1e-9);

    // 4. Deferred fitContentToBoundary centers inside safe area when content > panSpan, and locks centered when <= panSpan
    const deferredWide = createZoomableHarness({ mode : "viewport", stageWidth : 1000, stageHeight : 500 });
    deferredWide.zoomable.applySizeFromSizerInfo(0, 0);
    deferredWide.zoomable.setBoundarySpacings(80, 120, 40, 60); // safe boundary 800x400
    deferredWide.zoomable.setContentSize(400, 200); // fitScale=2 -> 800x400 > panSpan 600x300
    deferredWide.zoomable.setContentX(-50, false);
    deferredWide.zoomable.setContentY(-50, false);
    deferredWide.zoomable.fitContentToBoundary();
    deferredWide.zoomable.applySizeFromSizerInfo(1000, 500);
    assert.ok(Math.abs(deferredWide.zoomable.getContentScale() - 2) < 1e-9);
    assert.ok(Math.abs(deferredWide.zoomable.getContentX() - 80) < 1e-9);
    assert.ok(Math.abs(deferredWide.zoomable.getContentY() - 40) < 1e-9);

    const deferredNarrow = createZoomableHarness({ mode : "viewport", stageWidth : 800, stageHeight : 400 });
    deferredNarrow.zoomable.applySizeFromSizerInfo(0, 0);
    deferredNarrow.zoomable.setBoundarySpacings(100, 100, 50, 50); // safe boundary 600x300; panSpan 480x240
    deferredNarrow.zoomable.setContentSize(100, 300); // fitScale=1 -> 100x300 (X locked at 350, Y in [20, 80] centered at 50)
    deferredNarrow.zoomable.setContentX(0, false);
    deferredNarrow.zoomable.setContentY(0, false);
    deferredNarrow.zoomable.fitContentToBoundary();
    deferredNarrow.zoomable.applySizeFromSizerInfo(800, 400);
    assert.ok(Math.abs(deferredNarrow.zoomable.getContentScale() - 1) < 1e-9);
    assert.ok(Math.abs(deferredNarrow.zoomable.getContentX() - 350) < 1e-9);
    assert.ok(Math.abs(deferredNarrow.zoomable.getContentY() - 50) < 1e-9);

    // 5. Degenerate vertical boundary (spacingTop + spacingBottom > stageHeight) stays finite with min <= max
    const degen = createZoomableHarness({ mode : "viewport", stageWidth : 400, stageHeight : 100 });
    degen.zoomable.applySizeFromSizerInfo(400, 100);
    degen.zoomable.setBoundarySpacings(0, 0, 80, 80); // panSpanH = -60
    degen.zoomable.setContentSize(200, 200);
    const rx = degen.zoomable.getRevisedContentX(0);
    const ry = degen.zoomable.getRevisedContentY(0);
    assert.ok(Number.isFinite(rx) && Number.isFinite(ry));
    assert.ok(degen.zoomable.getRevisedContentX(-1000) <= degen.zoomable.getRevisedContentX(1000));
    assert.ok(degen.zoomable.getRevisedContentY(-1000) <= degen.zoomable.getRevisedContentY(1000));
});

test("Weathers_View normalizes rain, sandstorm, and snow particles and refreshes reused raindrop widths", () => {
    // 1. Rain: 960x540 (scale 1) vs 1920x1080 (scale 2)
    const rain1 = createWeatherHarness({
        width : 960, height : 540, visualScale : 1, animType : 1, math : createDeterministicMath([0.5]), 
    });
    rain1.view.resetView(true);
    const rain2 = createWeatherHarness({
        width : 1920, height : 1080, visualScale : 2, animType : 1, math : createDeterministicMath([0.5]), 
    });
    rain2.view.resetView(true);

    assert.equal(rain1.view._imgArrayForRain.length, 144);
    assert.equal(rain2.view._imgArrayForRain.length, 144);
    assert.equal(rain1.view._imgArrayForRain[0].getUnscaledManualWidth(), 1);
    assert.equal(rain2.view._imgArrayForRain[0].getUnscaledManualWidth(), 2);
    assert.equal(rain2.view._imgArrayForRain[0].getUnscaledManualHeight(), rain1.view._imgArrayForRain[0].getUnscaledManualHeight() * 2);

    const rainDur1 = rain1.state.tweens[0].steps.find(function (s) {
        return s.kind === "to"; 
    }).duration;
    const rainDur2 = rain2.state.tweens[0].steps.find(function (s) {
        return s.kind === "to"; 
    }).duration;
    assert.ok(Math.abs(rainDur1 - rainDur2) < 1e-9, `Expected normalized rain duration, got ${rainDur1} vs ${rainDur2}`);

    // Reused raindrop width sync: 1920x1080 (w=2, 144) -> 390x844 (w=1, 58) -> 3840x2160 (w=4, 144)
    const rainResize = createWeatherHarness({
        width : 1920, height : 1080, visualScale : 2, animType : 1, 
    });
    rainResize.view.resetView(true);
    assert.equal(rainResize.view._imgArrayForRain.length, 144);
    for (const img of rainResize.view._imgArrayForRain) {
        assert.equal(img.getUnscaledManualWidth(), 2);
    }

    rainResize.state.visualScale = 1;
    rainResize.view.applySizeFromSizerInfo(390, 844);
    assert.equal(rainResize.view._imgArrayForRain.length, 58);
    for (const img of rainResize.view._imgArrayForRain) {
        assert.equal(img.getUnscaledManualWidth(), 1);
    }
    const reusedFirst = rainResize.view._imgArrayForRain[0];

    rainResize.state.visualScale = 4;
    rainResize.view.applySizeFromSizerInfo(3840, 2160);
    assert.equal(rainResize.view._imgArrayForRain.length, 144);
    assert.equal(rainResize.view._imgArrayForRain[0], reusedFirst);
    for (const img of rainResize.view._imgArrayForRain) {
        assert.equal(img.getUnscaledManualWidth(), 4);
    }

    // 2. Sandstorm: 960x540 (scale 1) vs 1920x1080 (scale 2)
    const sand1 = createWeatherHarness({
        width : 960, height : 540, visualScale : 1, animType : 2, math : createDeterministicMath([0.5]), 
    });
    sand1.view.resetView(true);
    const sand2 = createWeatherHarness({
        width : 1920, height : 1080, visualScale : 2, animType : 2, math : createDeterministicMath([0.5]), 
    });
    sand2.view.resetView(true);

    assert.equal(sand1.view._imgArrayForSandstorm.length, 144);
    assert.equal(sand2.view._imgArrayForSandstorm.length, 144);
    assert.ok(Math.abs(sand1.view._imgArrayForSandstorm[0].getScaleX() - 1.2) < 1e-9);
    assert.ok(Math.abs(sand1.view._imgArrayForSandstorm[0].getScaleY() - 1.2) < 1e-9);
    assert.ok(Math.abs(sand2.view._imgArrayForSandstorm[0].getScaleX() - 2.4) < 1e-9);
    assert.ok(Math.abs(sand2.view._imgArrayForSandstorm[0].getScaleY() - 2.4) < 1e-9);

    const sandDur1 = sand1.state.tweens[0].steps.find(function (s) {
        return s.kind === "to"; 
    }).duration;
    const sandDur2 = sand2.state.tweens[0].steps.find(function (s) {
        return s.kind === "to"; 
    }).duration;
    // imgHeight stays fixed at 1px in _resetTweenForImgSandstorm, so duration differs by 0.6 * (1 - 1 / visualScale) = 0.3ms.
    const expectedSandDelta = 0.6 * (1 - 1 / 2);
    assert.ok(Math.abs((sandDur1 - sandDur2) - expectedSandDelta) < 1e-9, `Expected sand duration delta ${expectedSandDelta}, got ${sandDur1} vs ${sandDur2}`);

    // 3. Snow: 960x540 (scale 1) vs 1920x1080 (scale 2)
    const snow1 = createWeatherHarness({
        width : 960, height : 540, visualScale : 1, animType : 3, math : createDeterministicMath([0.5]), 
    });
    snow1.view.resetView(true);
    const snow2 = createWeatherHarness({
        width : 1920, height : 1080, visualScale : 2, animType : 3, math : createDeterministicMath([0.5]), 
    });
    snow2.view.resetView(true);

    assert.equal(snow1.view._imgArrayForSnow.length, 144);
    assert.equal(snow2.view._imgArrayForSnow.length, 144);
    assert.ok(Math.abs(snow2.view._imgArrayForSnow[0].getScaleX() - snow1.view._imgArrayForSnow[0].getScaleX() * 2) < 1e-9);
    assert.ok(Math.abs(snow2.view._imgArrayForSnow[0].getScaleY() - snow1.view._imgArrayForSnow[0].getScaleY() * 2) < 1e-9);

    const snowFallDur1 = snow1.state.tweens[0].steps.find(function (s) {
        return s.kind === "to"; 
    }).duration;
    const snowFallDur2 = snow2.state.tweens[0].steps.find(function (s) {
        return s.kind === "to"; 
    }).duration;
    assert.ok(Math.abs(snowFallDur1 - snowFallDur2) < 1e-9, `Expected normalized snow duration, got ${snowFallDur1} vs ${snowFallDur2}`);

    const sway1 = snow1.state.tweens[1];
    const sway2 = snow2.state.tweens[1];
    const swaySpan1 = sway1.steps[1].props.customX - sway1.steps[0].props.customX;
    const swaySpan2 = sway2.steps[1].props.customX - sway2.steps[0].props.customX;
    assert.ok(Math.abs(swaySpan1 - 40) < 1e-9);
    assert.ok(Math.abs(swaySpan2 - 80) < 1e-9);

    // 4. Invalid visualScale safely falls back to 1
    for (const invalid of [0, -2, Number.NaN, Number.POSITIVE_INFINITY]) {
        const fallback = createWeatherHarness({
            width : 960, height : 540, visualScale : invalid, animType : 1, 
        });
        fallback.view.resetView(true);
        assert.equal(fallback.view._imgArrayForRain.length, 144);
        assert.equal(fallback.view._imgArrayForRain[0].getUnscaledManualWidth(), 1);
    }
});
