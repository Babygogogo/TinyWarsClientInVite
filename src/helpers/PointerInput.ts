import {
    Egret_Egret,
    type Egret_Web,
    Geometries_Utils_Common,
    Helpers_Compatibility,
    Helpers_InputGate,
    Helpers_Misc,
    Notifications_Dispatcher,
    Stages_EgretHost,
    Stages_StageManager,
    Ui_Utils_UiHelpers,
    type AuxiliaryTypes_AuxiliaryTypes,
} from "../internalBoard.ts";

/**
 * 已知的egret事件相关信息：
 * - 多次注册同事件类型、相同回调的监听器，只有第一次会成功，后续的会被自动忽略
 * - 注册事件监听器与DisplayObject垃圾回收的关系：
 *   - egret.Event.ENTER_FRAME和egret.Event.RENDER会阻止垃圾回收，原因未知，有可能是因为调用太频繁
 *   - 否则，一般情况下都可以回收（对于频繁调用的事件类型，需要实测是否可以正常回收，或者确保把监听器移除掉以防止回收失败）
 *
 * scale不影响getBounds()结果
 * 对于非容器
 * - 设置宽高会影响getBounds()结果
 * - scale，skew，rotation都不影响结果
 * 对于容器
 * - getBounds()只由子元素决定，所以设置容器宽高不影响结果
 * - 子元素的位置和大小都会影响结果，结果是包含所有子元素的最小矩形
 * - 若calculateAnchor为真或留空，则会计入锚点，也就是说如果有元素在负数坐标，返回的矩形的坐标也是负数，以此类推
 * 对于touchEnabled / touchChildren
 * - touchEnabled 默认 false，touchChildren 默认 true
 * - 对于con和其子元素sub，仅当 con.touchChildren == sub.touchEnabled == true 时，sub才能接收到触摸事件
 * 进行DisplayObjectContainer.$hitTest时
 * - 如果con.touchChildren == false
 *   - 如果存在任意命中的sub，不论其touchEnabled是什么，直接返回con
 *   - 否则（一个sub都未命中），返回DisplayObject.$hitTest的值
 * - 否则
 *   - 如果存在命中的sub
 *     - 如果存在touchEnabled的sub，返回sub
 *     - 否则，返回con
 *   - 否则（一个sub都未命中），返回DisplayObject.$hitTest的值
 */


export const enum MouseStyleType {
    Auto,
    Default,
    Pointer,
    Text,
}

export interface PointerInputRuntimeAdapter {
    getStage      : () => Egret_Egret.Stage;
    getWebPlayer  : () => Stages_EgretHost.WebPlayer;
    getWindow     : () => Window | undefined;
    isPc          : () => boolean;
    hitTestTarget : (stage: Egret_Egret.Stage, stageX: number, stageY: number) => Egret_Egret.DisplayObject | undefined;
    startTick     : (callback: Egret_Egret.TickCallback, thisObject: unknown) => void;
    stopTick      : (callback: Egret_Egret.TickCallback, thisObject: unknown) => void;
}

type MouseExpectedStyle = {
    displayObject   : WeakRef<Egret_Egret.DisplayObject>;
    expectedStyle   : MouseStyleType;
};
type PointerPressStatus = {
    originX     : number;
    originY     : number;
    hasMoved    : boolean;
};

const LIMIT_MOVE_EVENT_FREQUENCY    = false;

const _defaultRuntimeAdapter: PointerInputRuntimeAdapter = {
    getStage      : () => Stages_StageManager.getStage(),
    getWebPlayer  : () => Helpers_Misc.getExisted(Stages_EgretHost.getWebPlayer()),
    getWindow     : () => (typeof window !== "undefined") ? window : undefined,
    isPc          : () => Helpers_Compatibility.isPc,
    hitTestTarget : (stage, stageX, stageY) => Ui_Utils_UiHelpers.hitTestTarget(stage, stageX, stageY).mostInnerObject,
    startTick     : (callback, thisObject) => Egret_Egret.startTick(callback, thisObject),
    stopTick      : (callback, thisObject) => Egret_Egret.stopTick(callback, thisObject),
};

// const MouseWheelMultiplier      = (egret.Capabilities.os === `Unknown` || navigator?.userAgent?.toLocaleLowerCase()?.includes(`firefox`)) ? 40 : 1;
const MouseExpectedStyleArray   : MouseExpectedStyle[] = [];
const PointerHoverObjectDict    = new Map<number, WeakRef<Egret_Egret.DisplayObject>>();
const PointerPressObjectDict    = new Map<number, WeakRef<Egret_Egret.DisplayObject>>();
const PointerPressStatusDict    = new Map<number, PointerPressStatus>();
const PointerMoveTimeDict       = new Map<number, number>();
const _capturedPointerIdSet     = new Set<number>();
export type MousePositionClearedListener = () => void;

const _mousePositionClearedListeners = new Set<MousePositionClearedListener>();
const _cleanupCallbacks              : Array<() => void> = [];

let _runtimeAdapter             : PointerInputRuntimeAdapter = _defaultRuntimeAdapter;
let _stage                      : Egret_Egret.Stage | undefined;
let _webTouchHandler            : Egret_Web.WebTouchHandler | undefined;
let _canvas                     : HTMLCanvasElement | undefined;

let _isEnabled                  = false;
// let _currentTarget              : egret.DisplayObject | null = null;
let _mouseX                     : number | undefined;
let _mouseY                     : number | undefined;
let _frames                     = 0;
let _tempPointerMoveEventData   : PointerUnifiedEventData | undefined;

export type PointerUnifiedEventData = {
    pointerId       : number;   // wheel事件为-1
    stageX          : number;
    stageY          : number;
    wheelValue      : number | undefined;
    lastHover       : Egret_Egret.DisplayObject | undefined;
    currentHover    : Egret_Egret.DisplayObject | undefined;
    lastPress       : Egret_Egret.DisplayObject | undefined;
    currentPress    : Egret_Egret.DisplayObject | undefined;
    rawEvent        : PointerEvent | WheelEvent | undefined;
    dispatcher      : Egret_Egret.DisplayObject | undefined;
};

export const enum PointerEventType {
    Press       = "PointerPress",
    ReleaseIn   = "PointerReleaseIn",
    ReleaseOut  = "PointerReleaseOut",
    PressMove   = "PointerPressMove",
    Tap         = "PointerTap",         // 按下后原地松开

    HoverIn     = "PointerHoverIn",
    HoverOut    = "PointerHoverOut",

    Wheel       = "PointerWheel",
}

export function addMousePositionClearedListener(
    listener: MousePositionClearedListener,
): () => void {
    _mousePositionClearedListeners.add(listener);

    let isRemoved = false;
    return () => {
        if (isRemoved) {
            return;
        }
        isRemoved = true;
        _mousePositionClearedListeners.delete(listener);
    };
}

function _clearMousePos(): void {
    const hadPos = (_mouseX != null) || (_mouseY != null);
    _mouseX = undefined;
    _mouseY = undefined;
    if (!hadPos) {
        return;
    }
    for (const listener of Array.from(_mousePositionClearedListeners)) {
        if (_mousePositionClearedListeners.has(listener)) {
            listener();
        }
    }
}

export function setRuntimeAdapterForTest(adapter: Partial<PointerInputRuntimeAdapter> | null): void {
    _runtimeAdapter = adapter ? { ..._defaultRuntimeAdapter, ...adapter } : _defaultRuntimeAdapter;
}

export function enable(): void {
    if (_isEnabled) {
        return;
    }

    const adapter       = _runtimeAdapter;
    const stage         = adapter.getStage();
    const webPlayer     = adapter.getWebPlayer();
    const webTouch      = webPlayer.webTouchHandler;
    const canvas        = webPlayer.canvas;
    const win           = adapter.getWindow();

    _isEnabled          = true;
    _stage              = stage;
    _webTouchHandler    = webTouch;
    _canvas             = canvas;

    canvas.style.touchAction = "none";
    if (Helpers_InputGate.isPointerBlocked()) {
        _resetCanvasCursor();
    }

    const onCanvasTouchEnd = (e: TouchEvent): void => {
        if (Helpers_InputGate.isPointerBlocked()) {
            return;
        }
        if (e.cancelable) {
            e.preventDefault();
        }
    };
    canvas.addEventListener("touchend", onCanvasTouchEnd, { passive : false });
    _cleanupCallbacks.push(() => {
        canvas.removeEventListener("touchend", onCanvasTouchEnd);
    });

    const onCanvasContextMenu = (e: MouseEvent): void => {
        if (e.button >= 0) {
            e.preventDefault();
        }
    };
    canvas.addEventListener("contextmenu", onCanvasContextMenu);
    _cleanupCallbacks.push(() => {
        canvas.removeEventListener("contextmenu", onCanvasContextMenu);
    });

    const onCanvasWheel = (e: WheelEvent): void => {
        if (Helpers_InputGate.isPointerBlocked()) {
            return;
        }
        if (e.ctrlKey && e.cancelable) {
            e.preventDefault();
        }

        // Notify.Dispatcher.dispatch(Notify.NotifyType.MouseWheel, -(e.deltaX || e.deltaY) * MouseWheelMultiplier);
        const value = e.deltaX + e.deltaY;
        if (value === 0) {
            return;
        }

        const revisedValue = value > 0 ? -100 : 100;
        Notifications_Dispatcher.dispatch("MouseWheel", { num : revisedValue });

        const point         = getStagePoint(e);
        const targetObject  = getPointerTargetObject(point);
        if (targetObject) {
            targetObject.dispatchEventWith(
                PointerEventType.Wheel,
                true,
                {
                    pointerId    : -1,
                    stageX       : point.x,
                    stageY       : point.y,
                    wheelValue   : revisedValue,
                    lastHover    : targetObject,
                    currentHover : targetObject,
                    lastPress    : undefined,
                    currentPress : undefined,
                    rawEvent     : e,
                    dispatcher   : targetObject,
                } as PointerUnifiedEventData,
            );
        }
    };
    canvas.addEventListener("wheel", onCanvasWheel, { passive : false });
    _cleanupCallbacks.push(() => {
        canvas.removeEventListener("wheel", onCanvasWheel, false);
    });

    // pointercancel    done
    // pointerdown      done
    // pointermove
    // pointerup

    const onCanvasPointerCancel = (e: PointerEvent): void => {
        if (Helpers_InputGate.isPointerBlocked()) {
            return;
        }

        // console.log("pointercancel", e, e.button, e.buttons);
        if (e.button === 2) {
            return;
        }

        const point = getStagePoint(e);
        checkAndUpdateMousePos(point);

        const pointerId         = e.pointerId;
        const lastPressObject   = getPointerPressObject(pointerId);
        setPointerPressObject(pointerId, undefined);
        setPointerPressStatus(pointerId, undefined);
        _tryReleasePointerCapture(pointerId);

        if (lastPressObject) {
            const hoverObject = getPointerHoverObject(pointerId);
            lastPressObject.dispatchEventWith(
                PointerEventType.ReleaseOut,
                true,
                {
                    pointerId    : pointerId,
                    stageX       : point.x,
                    stageY       : point.y,
                    wheelValue   : undefined,
                    lastHover    : hoverObject,
                    currentHover : hoverObject,
                    lastPress    : lastPressObject,
                    currentPress : undefined,
                    rawEvent     : e,
                    dispatcher   : lastPressObject,
                } as PointerUnifiedEventData,
            );
        }
    };
    canvas.addEventListener("pointercancel", onCanvasPointerCancel);
    _cleanupCallbacks.push(() => {
        canvas.removeEventListener("pointercancel", onCanvasPointerCancel);
    });

    const onCanvasPointerDown = (e: PointerEvent): void => {
        if (Helpers_InputGate.isPointerBlocked()) {
            return;
        }

        // console.log("pointerdown", e, e.button, e.buttons);
        if (e.button === 2) {
            Notifications_Dispatcher.dispatch("MouseRightButtonClicked", e);
            return;
        }

        const point = getStagePoint(e);
        checkAndUpdateMousePos(point);

        const pointerId         = e.pointerId;
        const lastPressObject   = getPointerPressObject(pointerId);
        const targetObject      = getPointerTargetObject(point);
        const stageX            = point.x;
        const stageY            = point.y;
        // console.log(`pointdown ${stageX}, ${stageY}`);
        setPointerPressObject(pointerId, targetObject);
        setPointerPressStatus(pointerId, {
            originX  : stageX,
            originY  : stageY,
            hasMoved : false,
        });
        if (targetObject != null) {
            _tryCapturePointer(pointerId);
        } else {
            _tryReleasePointerCapture(pointerId);
        }

        if ((lastPressObject != null) || (targetObject != null)) {
            const hoverObject = getPointerHoverObject(pointerId);
            lastPressObject?.dispatchEventWith(
                PointerEventType.ReleaseOut,
                true,
                {
                    pointerId    : pointerId,
                    stageX       : stageX,
                    stageY       : stageY,
                    wheelValue   : undefined,
                    lastHover    : hoverObject,
                    currentHover : hoverObject,
                    lastPress    : lastPressObject,
                    currentPress : targetObject,
                    rawEvent     : e,
                    dispatcher   : lastPressObject,
                } as PointerUnifiedEventData,
            );
            targetObject?.dispatchEventWith(
                PointerEventType.Press,
                true,
                {
                    pointerId    : pointerId,
                    stageX       : stageX,
                    stageY       : stageY,
                    wheelValue   : undefined,
                    lastHover    : hoverObject,
                    currentHover : hoverObject,
                    lastPress    : lastPressObject,
                    currentPress : targetObject,
                    rawEvent     : e,
                    dispatcher   : targetObject,
                } as PointerUnifiedEventData,
            );
        }
    };
    canvas.addEventListener("pointerdown", onCanvasPointerDown);
    _cleanupCallbacks.push(() => {
        canvas.removeEventListener("pointerdown", onCanvasPointerDown);
    });

    const onCanvasPointerUp = (e: PointerEvent): void => {
        if (Helpers_InputGate.isPointerBlocked()) {
            return;
        }

        // console.log("pointerup", e, e.button, e.buttons);
        if (e.button === 2) {
            return;
        }

        const point = getStagePoint(e);
        checkAndUpdateMousePos(point);

        const pointerId         = e.pointerId;
        const lastPressObject   = getPointerPressObject(pointerId);
        const pressStatus       = getPointerPressStatus(pointerId);
        setPointerPressObject(pointerId, undefined);
        setPointerPressStatus(pointerId, undefined);
        _tryReleasePointerCapture(pointerId);

        if (lastPressObject != null) {
            const hoverObject   = getPointerHoverObject(pointerId);
            const unifiedEvent  : PointerUnifiedEventData = {
                pointerId    : pointerId,
                stageX       : point.x,
                stageY       : point.y,
                wheelValue   : undefined,
                lastHover    : hoverObject,
                currentHover : hoverObject,
                lastPress    : lastPressObject,
                currentPress : undefined,
                rawEvent     : e,
                dispatcher   : lastPressObject,
            };

            if (!checkIsSameOrAncestor(lastPressObject, getPointerTargetObject(point))) {
                lastPressObject.dispatchEventWith(PointerEventType.ReleaseOut, true, unifiedEvent);

            } else {
                lastPressObject.dispatchEventWith(PointerEventType.ReleaseIn, true, unifiedEvent);
                if (!pressStatus?.hasMoved) {
                    lastPressObject.dispatchEventWith(PointerEventType.Tap, true, unifiedEvent);
                }
            }
        }
    };
    canvas.addEventListener("pointerup", onCanvasPointerUp);
    _cleanupCallbacks.push(() => {
        canvas.removeEventListener("pointerup", onCanvasPointerUp);
    });

    const onCanvasPointerMove = (e: PointerEvent): void => {
        if (Helpers_InputGate.isPointerBlocked()) {
            return;
        }

        // console.log("pointermove", e, e.button, e.buttons);
        if (e.button === 2) {
            return;
        }

        const pointerId = e.pointerId;
        if (LIMIT_MOVE_EVENT_FREQUENCY) {
            const currentTime   = Date.now();
            const lastTime      = PointerMoveTimeDict.get(pointerId) ?? 0;
            if (currentTime - lastTime <= 8) {
                return;
            }
            PointerMoveTimeDict.set(pointerId, currentTime);
        }

        const point = getStagePoint(e);
        checkAndUpdateMousePos(point);

        const stageX        = point.x;
        const stageY        = point.y;
        const pressStatus   = getPointerPressStatus(pointerId);
        if (pressStatus != null) {
            pressStatus.hasMoved ||= Geometries_Utils_Common.getSquaredPointDistance(pressStatus.originX, pressStatus.originY, stageX, stageY) > 100;
        }

        const lastHoverObject   = getPointerHoverObject(pointerId);
        const targetObject      = getPointerTargetObject(point);
        setPointerHoverObject(pointerId, targetObject);

        const lastPressObject       = getPointerPressObject(pointerId);
        _tempPointerMoveEventData   = {
            pointerId    : pointerId,
            stageX       : stageX,
            stageY       : stageY,
            wheelValue   : undefined,
            lastHover    : lastHoverObject,
            currentHover : targetObject,
            lastPress    : lastPressObject,
            currentPress : lastPressObject,
            rawEvent     : e,
            dispatcher   : undefined,
        };
        Notifications_Dispatcher.dispatch("PointerGlobalMove", _tempPointerMoveEventData);

        lastPressObject?.dispatchEventWith(
            PointerEventType.PressMove,
            true,
            {
                pointerId    : pointerId,
                stageX       : stageX,
                stageY       : stageY,
                wheelValue   : undefined,
                lastHover    : lastHoverObject,
                currentHover : targetObject,
                lastPress    : lastPressObject,
                currentPress : lastPressObject,
                rawEvent     : e,
                dispatcher   : lastPressObject,
            } as PointerUnifiedEventData,
        );
        if (lastHoverObject !== targetObject) {
            // TODO
            lastHoverObject?.dispatchEventWith(
                PointerEventType.HoverOut,
                true,
                {
                    pointerId    : pointerId,
                    stageX       : stageX,
                    stageY       : stageY,
                    wheelValue   : undefined,
                    lastHover    : lastHoverObject,
                    currentHover : targetObject,
                    lastPress    : lastPressObject,
                    currentPress : lastPressObject,
                    rawEvent     : e,
                    dispatcher   : lastHoverObject,
                } as PointerUnifiedEventData,
            );
            targetObject?.dispatchEventWith(
                PointerEventType.HoverIn,
                true,
                {
                    pointerId    : pointerId,
                    stageX       : stageX,
                    stageY       : stageY,
                    wheelValue   : undefined,
                    lastHover    : lastHoverObject,
                    currentHover : targetObject,
                    lastPress    : lastPressObject,
                    currentPress : lastPressObject,
                    rawEvent     : e,
                    dispatcher   : targetObject,
                } as PointerUnifiedEventData,
            );
        }
    };
    canvas.addEventListener("pointermove", onCanvasPointerMove);
    _cleanupCallbacks.push(() => {
        canvas.removeEventListener("pointermove", onCanvasPointerMove);
    });

    const onCanvasPointerLeave = (e: PointerEvent): void => {
        const pointerId         = e.pointerId;
        const lastHoverObject   = getPointerHoverObject(pointerId);
        setPointerHoverObject(pointerId, undefined);

        const point = lastHoverObject != null ? getSafeStagePoint(e) : undefined;
        _resetCanvasCursor();
        _clearMousePos();

        if ((lastHoverObject != null) && (point != null)) {
            const lastPressObject = getPointerPressObject(pointerId);
            lastHoverObject.dispatchEventWith(
                PointerEventType.HoverOut,
                true,
                {
                    pointerId    : pointerId,
                    stageX       : point.x,
                    stageY       : point.y,
                    wheelValue   : undefined,
                    lastHover    : lastHoverObject,
                    currentHover : undefined,
                    lastPress    : lastPressObject,
                    currentPress : lastPressObject,
                    rawEvent     : e,
                    dispatcher   : lastHoverObject,
                } as PointerUnifiedEventData,
            );
        }
    };
    canvas.addEventListener("pointerleave", onCanvasPointerLeave);
    _cleanupCallbacks.push(() => {
        canvas.removeEventListener("pointerleave", onCanvasPointerLeave);
    });

    if ((win != null) && (typeof win.addEventListener === "function")) {
        const onWindowPointerEnd = (e: PointerEvent): void => {
            if ((e.button === 2) || (e.target === canvas)) {
                return;
            }

            const pointerId = e.pointerId;
            if (!PointerPressObjectDict.has(pointerId)) {
                _tryReleasePointerCapture(pointerId);
                return;
            }

            const lastPressObject = getPointerPressObject(pointerId);
            setPointerPressObject(pointerId, undefined);
            setPointerPressStatus(pointerId, undefined);
            _tryReleasePointerCapture(pointerId);

            if (lastPressObject != null) {
                const point         = getSafeStagePoint(e);
                const hoverObject   = getPointerHoverObject(pointerId);
                lastPressObject.dispatchEventWith(
                    PointerEventType.ReleaseOut,
                    true,
                    {
                        pointerId    : pointerId,
                        stageX       : point.x,
                        stageY       : point.y,
                        wheelValue   : undefined,
                        lastHover    : hoverObject,
                        currentHover : hoverObject,
                        lastPress    : lastPressObject,
                        currentPress : undefined,
                        rawEvent     : e,
                        dispatcher   : lastPressObject,
                    } as PointerUnifiedEventData,
                );
            }
        };
        const onWindowBlur = (): void => {
            cancelAllActivePointers();
        };

        win.addEventListener("pointerup", onWindowPointerEnd);
        _cleanupCallbacks.push(() => {
            win.removeEventListener("pointerup", onWindowPointerEnd);
        });
        win.addEventListener("pointercancel", onWindowPointerEnd);
        _cleanupCallbacks.push(() => {
            win.removeEventListener("pointercancel", onWindowPointerEnd);
        });
        win.addEventListener("blur", onWindowBlur);
        _cleanupCallbacks.push(() => {
            win.removeEventListener("blur", onWindowBlur);
        });
    }

    const unsubscribeGameHidden = Notifications_Dispatcher.addEventListener("GameHidden", cancelAllActivePointers);
    _cleanupCallbacks.push(unsubscribeGameHidden);

    const unsubscribeInputGate = Helpers_InputGate.subscribePointerBlocked(isBlocked => {
        if (isBlocked) {
            cancelAllActivePointers();
        }
    });
    _cleanupCallbacks.push(unsubscribeInputGate);

    adapter.startTick(_onCursorTick, undefined);
    _cleanupCallbacks.push(() => {
        adapter.stopTick(_onCursorTick, undefined);
    });
}

export function disable(): void {
    if (!_isEnabled) {
        return;
    }
    _isEnabled = false;

    while (_cleanupCallbacks.length > 0) {
        _cleanupCallbacks.pop()?.();
    }

    _releaseAllPointerCaptures();
    _resetCanvasCursor();
    _stage              = undefined;
    _webTouchHandler    = undefined;
    _canvas             = undefined;

    cancelAllActivePointers();
}

export function cancelAllActivePointers(): void {
    _releaseAllPointerCaptures();
    const stageX = _mouseX ?? 0;
    const stageY = _mouseY ?? 0;

    const pressEntries: Array<{
        pointerId   : number;
        pressObject : Egret_Egret.DisplayObject;
        hoverObject : Egret_Egret.DisplayObject | undefined;
    }> = [];
    for (const [pointerId, pressRef] of PointerPressObjectDict) {
        const pressObject = pressRef.deref();
        if (pressObject != null) {
            pressEntries.push({
                pointerId   : pointerId,
                pressObject : pressObject,
                hoverObject : getPointerHoverObject(pointerId),
            });
        }
    }

    const hoverEntries: Array<{
        pointerId   : number;
        hoverObject : Egret_Egret.DisplayObject;
    }> = [];
    for (const [pointerId, hoverRef] of PointerHoverObjectDict) {
        const hoverObject = hoverRef.deref();
        if (hoverObject != null) {
            hoverEntries.push({
                pointerId   : pointerId,
                hoverObject : hoverObject,
            });
        }
    }

    PointerPressObjectDict.clear();
    PointerPressStatusDict.clear();
    PointerHoverObjectDict.clear();
    _resetCanvasCursor();
    _clearMousePos();

    for (const entry of pressEntries) {
        entry.pressObject.dispatchEventWith(
            PointerEventType.ReleaseOut,
            true,
            {
                pointerId    : entry.pointerId,
                stageX       : stageX,
                stageY       : stageY,
                wheelValue   : undefined,
                lastHover    : entry.hoverObject,
                currentHover : undefined,
                lastPress    : entry.pressObject,
                currentPress : undefined,
                rawEvent     : undefined,
                dispatcher   : entry.pressObject,
            } as PointerUnifiedEventData,
        );
    }

    for (const entry of hoverEntries) {
        entry.hoverObject.dispatchEventWith(
            PointerEventType.HoverOut,
            true,
            {
                pointerId    : entry.pointerId,
                stageX       : stageX,
                stageY       : stageY,
                wheelValue   : undefined,
                lastHover    : entry.hoverObject,
                currentHover : undefined,
                lastPress    : undefined,
                currentPress : undefined,
                rawEvent     : undefined,
                dispatcher   : entry.hoverObject,
            } as PointerUnifiedEventData,
        );
    }
}

export function resetForTest(): void {
    _mousePositionClearedListeners.clear();
    disable();
    _mousePositionClearedListeners.clear();
    _capturedPointerIdSet.clear();
    PointerHoverObjectDict.clear();
    PointerPressObjectDict.clear();
    PointerPressStatusDict.clear();
    PointerMoveTimeDict.clear();
    MouseExpectedStyleArray.length = 0;
    _mouseX                     = undefined;
    _mouseY                     = undefined;
    _frames                     = 0;
    _tempPointerMoveEventData   = undefined;
    _runtimeAdapter             = _defaultRuntimeAdapter;
}

function _onCursorTick(): boolean {
    ++_frames;
    if (_frames % 2 === 0) {
        updateMouseStyle();
    }
    return false;
}

function _resetCanvasCursor(): void {
    if (_canvas?.style != null) {
        _canvas.style.cursor = getStyleString(MouseStyleType.Auto);
    }
}

function _tryCapturePointer(pointerId: number): void {
    const canvas = _canvas;
    if ((canvas == null) || (typeof canvas.setPointerCapture !== "function")) {
        return;
    }
    try {
        canvas.setPointerCapture(pointerId);
        _capturedPointerIdSet.add(pointerId);
    } catch {
        // Synthetic events or detached canvases may reject pointer capture.
    }
}

function _tryReleasePointerCapture(pointerId: number): void {
    const wasCaptured = _capturedPointerIdSet.delete(pointerId);
    const canvas      = _canvas;
    if ((!wasCaptured) || (canvas == null) || (typeof canvas.releasePointerCapture !== "function")) {
        return;
    }
    try {
        if ((typeof canvas.hasPointerCapture !== "function") || canvas.hasPointerCapture(pointerId)) {
            canvas.releasePointerCapture(pointerId);
        }
    } catch {
        // Browser may have already implicitly released the pointer capture.
    }
}

function _releaseAllPointerCaptures(): void {
    for (const pointerId of Array.from(_capturedPointerIdSet)) {
        _tryReleasePointerCapture(pointerId);
    }
    _capturedPointerIdSet.clear();
}

function getMouseExpectedStyle(obj: Egret_Egret.DisplayObject): MouseExpectedStyle | undefined {
    return MouseExpectedStyleArray.find(v => v.displayObject.deref() === obj);
}
export function getMouseExpectedStyleType(obj: Egret_Egret.DisplayObject): MouseStyleType | undefined {
    return getMouseExpectedStyle(obj)?.expectedStyle;
}
export function setMouseExpectedStyleType(obj: Egret_Egret.DisplayObject, style: MouseStyleType): void {
    const status = getMouseExpectedStyle(obj);
    if (status) {
        status.expectedStyle = style;
    } else {
        MouseExpectedStyleArray.push({
            displayObject : new WeakRef(obj),
            expectedStyle : style,
        });
    }
}

export function getMouseX(): number | undefined {
    return _mouseX;
}
export function getMouseY(): number | undefined {
    return _mouseY;
}
function checkAndUpdateMousePos(point: AuxiliaryTypes_AuxiliaryTypes.Point): void {
    if (_runtimeAdapter.isPc()) {
        _mouseX = point.x;
        _mouseY = point.y;
    }
}

export function getPointerHoverObject(pointerId: number): Egret_Egret.DisplayObject | undefined {
    return PointerHoverObjectDict.get(pointerId)?.deref();
}
function setPointerHoverObject(pointerId: number, obj: Egret_Egret.DisplayObject | undefined): void {
    if (obj == null) {
        PointerHoverObjectDict.delete(pointerId);
    } else {
        PointerHoverObjectDict.set(pointerId, new WeakRef(obj));
    }
}
export function getPointerPressObject(pointerId: number): Egret_Egret.DisplayObject | undefined {
    return PointerPressObjectDict.get(pointerId)?.deref();
}
function setPointerPressObject(pointerId: number, obj: Egret_Egret.DisplayObject | undefined): void {
    if (obj == null) {
        PointerPressObjectDict.delete(pointerId);
    } else {
        PointerPressObjectDict.set(pointerId, new WeakRef(obj));
    }
}
export function getPointerPressStatus(pointerId: number): PointerPressStatus | undefined {
    return PointerPressStatusDict.get(pointerId);
}
function setPointerPressStatus(pointerId: number, status: PointerPressStatus | undefined): void {
    if (status == null) {
        PointerPressStatusDict.delete(pointerId);
    } else {
        PointerPressStatusDict.set(pointerId, status);
    }
}

function updateMouseStyle(): void {
    if (Helpers_InputGate.isPointerBlocked()    ||
        (!_runtimeAdapter.isPc())               ||
        (_mouseX == null)                       ||
        (_mouseY == null)                       ||
        (_stage == null)                        ||
        (_canvas == null)
    ) {
        return;
    }

    const aliveStatusArray  = MouseExpectedStyleArray.concat();
    const expectedStyleArray: {
        obj                 : Egret_Egret.DisplayObject;
        style               : MouseStyleType;
        displayIndexArray   : number[];
    }[] = [];
    for (let i = 0; i < aliveStatusArray.length; ++i) {
        const status    = aliveStatusArray[i];
        const obj       = status.displayObject.deref();
        if (obj == null) {
            aliveStatusArray.splice(i--, 1);
            continue;
        }

        const displayIndexArray = getDisplayIndexArray(obj);
        if (displayIndexArray.length <= 0) {
            continue;
        }

        expectedStyleArray.push({
            obj               : obj,
            style             : status.expectedStyle,
            displayIndexArray : displayIndexArray,
        });
    }
    if (aliveStatusArray.length !== MouseExpectedStyleArray.length) {
        MouseExpectedStyleArray.length = 0;
        MouseExpectedStyleArray.push(...aliveStatusArray);
    }

    {
        let isUpdated = false;
        if (expectedStyleArray.length > 0) {
            const targetObj = getPointerTargetObject({ x : _mouseX, y : _mouseY });
            if (targetObj != null) {
                for (const item of expectedStyleArray.sort((v1, v2) => v2.displayIndexArray.length - v1.displayIndexArray.length)) {
                    if (checkIsSameOrAncestor(item.obj, targetObj)) {
                        isUpdated               = true;
                        _canvas.style.cursor    = getStyleString(item.style);
                        break;
                    }
                }
            }
        }

        if (!isUpdated) {
            _canvas.style.cursor = getStyleString(MouseStyleType.Auto);
        }
    }
}

function getDisplayIndexArray(obj: Egret_Egret.DisplayObject): number[] {
    if (_stage == null) {
        return [];
    }

    const arr: number[] = [];
    while (obj !== _stage) {
        if (!obj.visible) {
            return [];
        }

        if ((!obj.touchEnabled)                                                         &&
            (!((obj instanceof Egret_Egret.DisplayObjectContainer) && (obj.touchChildren)))
        ) {
            return [];
        }

        const parent = obj.parent;
        if (parent == null) {
            return [];
        }

        arr.push(parent.getChildIndex(obj));
        obj = parent;
    }

    return arr.reverse();
}
function checkIsSameOrAncestor(container: Egret_Egret.DisplayObject, obj: Egret_Egret.DisplayObject | undefined): boolean {
    if (container === obj) {
        return true;
    } else {
        return (obj != null)
            && (container instanceof Egret_Egret.DisplayObjectContainer)
            && (container.contains(obj));
    }
}
function getPointerTargetObject(stagePoint: AuxiliaryTypes_AuxiliaryTypes.Point): Egret_Egret.DisplayObject | undefined {
    if (_stage == null) {
        return undefined;
    }
    return _runtimeAdapter.hitTestTarget(_stage, stagePoint.x, stagePoint.y);
}
function getStagePoint(e: PointerEvent | WheelEvent): AuxiliaryTypes_AuxiliaryTypes.Point {
    const p = Helpers_Misc.getExisted(_webTouchHandler).getLocation(e);
    return { x : p.x, y : p.y };
}
function getSafeStagePoint(e: PointerEvent | WheelEvent): AuxiliaryTypes_AuxiliaryTypes.Point {
    try {
        const point = getStagePoint(e);
        if (Number.isFinite(point.x) && Number.isFinite(point.y)) {
            return point;
        }
    } catch {
        // Fallback to the last tracked mouse coordinates below.
    }
    return {
        x : _mouseX ?? 0,
        y : _mouseY ?? 0,
    };
}

function getStyleString(style: MouseStyleType): string {
    switch (style) {
        case MouseStyleType.Auto    : return "auto";
        case MouseStyleType.Default : return "default";
        case MouseStyleType.Text    : return "text";
        case MouseStyleType.Pointer : return "pointer";
        default                     : return "auto";
    }
}
