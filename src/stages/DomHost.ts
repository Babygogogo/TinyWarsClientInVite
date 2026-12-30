import {
    UiBridges_CanvasSurfaceBridge,
    UiBridges_MapPreviewBridge,
    UiBridges_PanelOverrideRegistry,
} from "../internal.ts";

export const DOM_IDS = Object.freeze({
    egretPlayerClass      : "egret-player",
    textInputContainer    : "TextInputContainer",
    transparentTouchLayer : "TransparentTouchLayer",
    uiRoot                : "tw-ui-root",
    modalRoot             : "tw-modal-root",
    loadingLayer          : "outLoadingLayer",
    loadingText           : "loadingTxt",
} as const);

export const DOM_Z_INDEX = Object.freeze({
    canvas             : 0,
    legacyInput        : 10,
    legacyTouch        : 15,
    uiRoot             : 20,
    canvasOverlay      : 25,
    legacyInputOverlay : 26,
    legacyTouchOverlay : 27,
    modalRoot          : 30,
    loading            : 10000,
} as const);

export interface DomHostElementLike {
    style : {
        visibility    : string;
        pointerEvents : string;
        zIndex?       : string;
    };
}

export type TransparentTouchLayerFallbackEventType =
    | "pointerup"
    | "pointercancel"
    | "blur"
    | "keydown";

export interface DomHostInstallOptions {
    readonly enableWebGlFallbackOverlay? : boolean;
}

export interface DomHostRuntimeAdapter {
    getEgretContainer          : () => DomHostElementLike | null;
    getTextInputContainer      : () => HTMLDivElement | null;
    getTransparentTouchLayer   : () => DomHostElementLike | null;
    getUiRoot                  : () => HTMLElement | null;
    getModalRoot               : () => HTMLElement | null;
    getLoadingLayer            : () => HTMLElement | null;
    getLoadingText             : () => HTMLElement | null;
    createButton               : (label: string) => HTMLButtonElement | null;
    reloadPage                 : () => void;
    addWindowCaptureListener   : (type: TransparentTouchLayerFallbackEventType, listener: () => void) => () => void;
    getCanvasSurfaceSnapshot   : () => UiBridges_CanvasSurfaceBridge.CanvasSurfaceSnapshot;
    subscribeCanvasSurface     : (listener: UiBridges_CanvasSurfaceBridge.CanvasSurfaceListener) => () => void;
    getMapPreviewSnapshot      : () => UiBridges_MapPreviewBridge.MapPreviewSnapshot;
    subscribeMapPreview        : (listener: UiBridges_MapPreviewBridge.MapPreviewListener) => () => void;
    mountWebGlFallbackOverlay? : (onReload: () => void) => () => void;
}

const _TRANSPARENT_TOUCH_FALLBACK_EVENTS: readonly TransparentTouchLayerFallbackEventType[] = [
    "pointerup",
    "pointercancel",
    "blur",
    "keydown",
];

const _defaultRuntimeAdapter: DomHostRuntimeAdapter = {
    getEgretContainer : () => (
        (typeof document !== "undefined") && (typeof document.querySelector === "function")
            ? (document.querySelector(`.${DOM_IDS.egretPlayerClass}`) as DomHostElementLike | null)
            : null
    ),
    getTextInputContainer : () => (
        (typeof document !== "undefined") && (typeof document.getElementById === "function")
            ? (document.getElementById(DOM_IDS.textInputContainer) as HTMLDivElement | null)
            : null
    ),
    getTransparentTouchLayer : () => (
        (typeof document !== "undefined") && (typeof document.getElementById === "function")
            ? (document.getElementById(DOM_IDS.transparentTouchLayer) as DomHostElementLike | null)
            : null
    ),
    getUiRoot : () => (
        (typeof document !== "undefined") && (typeof document.getElementById === "function")
            ? document.getElementById(DOM_IDS.uiRoot)
            : null
    ),
    getModalRoot : () => (
        (typeof document !== "undefined") && (typeof document.getElementById === "function")
            ? document.getElementById(DOM_IDS.modalRoot)
            : null
    ),
    getLoadingLayer : () => (
        (typeof document !== "undefined") && (typeof document.getElementById === "function")
            ? document.getElementById(DOM_IDS.loadingLayer)
            : null
    ),
    getLoadingText : () => (
        (typeof document !== "undefined") && (typeof document.getElementById === "function")
            ? document.getElementById(DOM_IDS.loadingText)
            : null
    ),
    createButton : label => {
        if ((typeof document === "undefined") || (typeof document.createElement !== "function")) {
            return null;
        }
        const button = document.createElement("button");
        button.textContent = label;
        return button;
    },
    reloadPage : () => {
        if (typeof window !== "undefined") {
            window.location?.reload();
        }
    },
    addWindowCaptureListener : (type, listener) => {
        if ((typeof window === "undefined") || (typeof window.addEventListener !== "function")) {
            return () => {};
        }
        window.addEventListener(type, listener, true);
        let isRemoved = false;
        return () => {
            if (isRemoved) {
                return;
            }
            isRemoved = true;
            if (typeof window.removeEventListener === "function") {
                window.removeEventListener(type, listener, true);
            }
        };
    },
    getCanvasSurfaceSnapshot  : () => UiBridges_CanvasSurfaceBridge.getSnapshot(),
    subscribeCanvasSurface    : listener => UiBridges_CanvasSurfaceBridge.subscribe(listener),
    getMapPreviewSnapshot     : () => UiBridges_MapPreviewBridge.getSnapshot(),
    subscribeMapPreview       : listener => UiBridges_MapPreviewBridge.subscribe(listener),
    mountWebGlFallbackOverlay : onReload => {
        if ((typeof document === "undefined") || (typeof document.createElement !== "function")) {
            return () => {};
        }
        const host = _runtimeAdapter.getModalRoot() ?? document.body ?? null;
        if (host == null) {
            return () => {};
        }

        const overlay = document.createElement("div");
        overlay.setAttribute("data-tw-webgl-fallback", "true");
        overlay.setAttribute("role", "alertdialog");
        overlay.setAttribute("aria-live", "assertive");
        overlay.style.cssText = [
            "position: fixed",
            "inset: 0",
            "display: flex",
            "align-items: center",
            "justify-content: center",
            "padding: 16px",
            "box-sizing: border-box",
            "background: rgba(0, 0, 0, 0.72)",
            "pointer-events: auto",
            `z-index: ${DOM_Z_INDEX.modalRoot}`,
            'font-family: system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif',
        ].join("; ");

        const card = document.createElement("div");
        card.style.cssText = [
            "max-width: 420px",
            "width: 100%",
            "padding: 20px 24px",
            "box-sizing: border-box",
            "border-radius: 10px",
            "background: #1f2937",
            "border: 1px solid #4b5563",
            "box-shadow: 0 12px 32px rgba(0, 0, 0, 0.65)",
            "color: #f9fafb",
            "text-align: center",
        ].join("; ");

        const messageZh = document.createElement("div");
        messageZh.textContent = "图形渲染上下文暂时中断，请刷新页面恢复。";
        messageZh.style.cssText = "font-size: 15px; line-height: 1.5; margin-bottom: 6px;";

        const messageEn = document.createElement("div");
        messageEn.textContent = "Graphics rendering context lost. Please reload to recover.";
        messageEn.style.cssText = "font-size: 13px; line-height: 1.45; color: #d1d5db; margin-bottom: 16px;";

        const reloadButton = document.createElement("button");
        reloadButton.type = "button";
        reloadButton.textContent = "刷新 / Reload";
        reloadButton.style.cssText = [
            "padding: 8px 20px",
            "border: 1px solid #8fb3f0",
            "border-radius: 6px",
            "background: #3b5998",
            "color: #ffffff",
            "font-size: 14px",
            "font-weight: 600",
            "cursor: pointer",
        ].join("; ");
        reloadButton.onclick = () => {
            onReload();
        };

        card.appendChild(messageZh);
        card.appendChild(messageEn);
        card.appendChild(reloadButton);
        overlay.appendChild(card);
        host.appendChild(overlay);

        let isUnmounted = false;
        return () => {
            if (isUnmounted) {
                return;
            }
            isUnmounted = true;
            reloadButton.onclick = null;
            overlay.parentNode?.removeChild(overlay);
        };
    },
};

let _runtimeAdapter               : DomHostRuntimeAdapter = _defaultRuntimeAdapter;
let _uninstall                    : (() => void) | null = null;
const _transparentTouchCleanups   : Array<() => void> = [];
let _transparentTouchGeneration   = 0;
let _isWebGlFallbackOverlayEnabled = true;
let _unmountWebGlFallbackOverlay  : (() => void) | null = null;

function _unmountFallbackOverlay(): void {
    const unmount = _unmountWebGlFallbackOverlay;
    if (unmount == null) {
        return;
    }
    _unmountWebGlFallbackOverlay = null;
    unmount();
}

function _syncWebGlFallbackOverlay(
    snapshot: UiBridges_CanvasSurfaceBridge.CanvasSurfaceSnapshot,
): void {
    const shouldMount = _isWebGlFallbackOverlayEnabled && (snapshot.webglContextState === "unrecoverable");
    if (shouldMount) {
        if (_unmountWebGlFallbackOverlay == null) {
            const mount = _runtimeAdapter.mountWebGlFallbackOverlay;
            if (mount != null) {
                _unmountWebGlFallbackOverlay = mount(() => {
                    _runtimeAdapter.reloadPage();
                });
            }
        }
    } else {
        _unmountFallbackOverlay();
    }
}

function _syncCanvasSurface(snapshot: UiBridges_CanvasSurfaceBridge.CanvasSurfaceSnapshot): void {
    applyCanvasVisibility(snapshot.isCanvasActive);
    applyCanvasElevation(Boolean(snapshot.shouldElevateCanvas));
    _syncWebGlFallbackOverlay(snapshot);
}

function _syncMapPreviewActive(snapshot: UiBridges_MapPreviewBridge.MapPreviewSnapshot): void {
    UiBridges_CanvasSurfaceBridge.setMapPreviewActive(snapshot.isOpen);
}

export function install(options?: DomHostInstallOptions): () => void {
    if (options?.enableWebGlFallbackOverlay !== undefined) {
        _isWebGlFallbackOverlayEnabled = Boolean(options.enableWebGlFallbackOverlay);
    }
    if (_uninstall != null) {
        if (options?.enableWebGlFallbackOverlay !== undefined) {
            _syncWebGlFallbackOverlay(_runtimeAdapter.getCanvasSurfaceSnapshot());
        }
        return _uninstall;
    }

    const adapter = _runtimeAdapter;
    let isActive = true;
    const unsubscribeCanvasSurface = adapter.subscribeCanvasSurface(snapshot => {
        if (isActive) {
            _syncCanvasSurface(snapshot);
        }
    });
    const unsubscribeMapPreview = adapter.subscribeMapPreview(snapshot => {
        if (isActive) {
            _syncMapPreviewActive(snapshot);
        }
    });

    const uninstall = () => {
        if (_uninstall !== uninstall) {
            return;
        }
        isActive   = false;
        _uninstall = null;
        _unmountFallbackOverlay();
        applyCanvasElevation(false);
        disarmLegacyTransparentTouchLayer();
        unsubscribeCanvasSurface();
        unsubscribeMapPreview();
    };
    _uninstall = uninstall;

    _syncCanvasSurface(adapter.getCanvasSurfaceSnapshot());
    _syncMapPreviewActive(adapter.getMapPreviewSnapshot());
    return uninstall;
}

export function isInstalled(): boolean {
    return _uninstall != null;
}

export function setWebGlFallbackOverlayEnabled(enabled: boolean): void {
    _isWebGlFallbackOverlayEnabled = Boolean(enabled);
    if (_uninstall != null) {
        _syncWebGlFallbackOverlay(_runtimeAdapter.getCanvasSurfaceSnapshot());
    } else if (!_isWebGlFallbackOverlayEnabled) {
        _unmountFallbackOverlay();
    }
}

function _clearTransparentTouchFallbackListeners(): void {
    ++_transparentTouchGeneration;
    while (_transparentTouchCleanups.length > 0) {
        _transparentTouchCleanups.pop()?.();
    }
}

export function armLegacyTransparentTouchLayer(): boolean {
    _clearTransparentTouchFallbackListeners();
    if (UiBridges_PanelOverrideRegistry.hasOverride("CommonConfirmPanel")) {
        disarmLegacyTransparentTouchLayer();
        return false;
    }

    const layer = _runtimeAdapter.getTransparentTouchLayer();
    if (layer == null) {
        disarmLegacyTransparentTouchLayer();
        return false;
    }

    layer.style.pointerEvents = "auto";
    const generation = _transparentTouchGeneration;
    for (const eventType of _TRANSPARENT_TOUCH_FALLBACK_EVENTS) {
        const listener = (): void => {
            if (eventType === "pointerup") {
                void Promise.resolve().then(() => {
                    if (generation === _transparentTouchGeneration) {
                        disarmLegacyTransparentTouchLayer();
                    }
                });
                return;
            }
            if (generation === _transparentTouchGeneration) {
                disarmLegacyTransparentTouchLayer();
            }
        };
        _transparentTouchCleanups.push(_runtimeAdapter.addWindowCaptureListener(eventType, listener));
    }

    return true;
}

export function disarmLegacyTransparentTouchLayer(): void {
    _clearTransparentTouchFallbackListeners();
    const layer = _runtimeAdapter.getTransparentTouchLayer();
    if (layer != null) {
        layer.style.pointerEvents = "none";
    }
}

export function getEgretContainer(): DomHostElementLike | null {
    return _runtimeAdapter.getEgretContainer();
}

export function getTextInputContainer(): HTMLDivElement | null {
    return _runtimeAdapter.getTextInputContainer();
}

export function getUiRoot(): HTMLElement | null {
    return _runtimeAdapter.getUiRoot();
}

export function getModalRoot(): HTMLElement | null {
    return _runtimeAdapter.getModalRoot();
}

export function applyCanvasVisibility(isActive: boolean): void {
    const normalized = Boolean(isActive);
    const container  = _runtimeAdapter.getEgretContainer();
    if (container == null) {
        return;
    }

    const nextVisibility    = normalized ? "visible" : "hidden";
    const nextPointerEvents = normalized ? "auto" : "none";
    if (container.style.visibility !== nextVisibility) {
        container.style.visibility = nextVisibility;
    }
    if (container.style.pointerEvents !== nextPointerEvents) {
        container.style.pointerEvents = nextPointerEvents;
    }
}

export function applyCanvasElevation(isElevated: boolean): void {
    const normalized = Boolean(isElevated);
    const container  = _runtimeAdapter.getEgretContainer();
    if (container?.style != null) {
        const next = normalized ? String(DOM_Z_INDEX.canvasOverlay) : "";
        if (container.style.zIndex !== next) {
            container.style.zIndex = next;
        }
    }
    const textInput = _runtimeAdapter.getTextInputContainer();
    if (textInput?.style != null) {
        const next = normalized ? String(DOM_Z_INDEX.legacyInputOverlay) : "";
        if (textInput.style.zIndex !== next) {
            textInput.style.zIndex = next;
        }
    }
    const touchLayer = _runtimeAdapter.getTransparentTouchLayer();
    if (touchLayer?.style != null) {
        const next = normalized ? String(DOM_Z_INDEX.legacyTouchOverlay) : "";
        if (touchLayer.style.zIndex !== next) {
            touchLayer.style.zIndex = next;
        }
    }
}

export function dismissLoadingOverlay(): void {
    const loadingLayer = _runtimeAdapter.getLoadingLayer();
    if (loadingLayer != null) {
        loadingLayer.parentNode?.removeChild(loadingLayer);
    }
}

export async function waitForLoadingRetry(
    message      : string,
    retryLabel   = "Retry",
    retryingText = "Retrying...",
): Promise<boolean> {
    const loadingText = _runtimeAdapter.getLoadingText();
    const retryButton = _runtimeAdapter.createButton(retryLabel);
    if ((loadingText == null) || (retryButton == null)) {
        return false;
    }

    await new Promise<void>(resolve => {
        retryButton.onclick = () => {
            retryButton.disabled = true;
            loadingText.replaceChildren(retryingText);
            resolve();
        };
        loadingText.replaceChildren(message, " ", retryButton);
    });
    return true;
}

export function showLoadingReloadRetry(
    message    : string,
    retryLabel = "Retry",
): boolean {
    const loadingText = _runtimeAdapter.getLoadingText();
    const retryButton = _runtimeAdapter.createButton(retryLabel);
    if ((loadingText == null) || (retryButton == null)) {
        return false;
    }

    retryButton.onclick = () => {
        _runtimeAdapter.reloadPage();
    };
    loadingText.replaceChildren(message, " ", retryButton);
    return true;
}

export function setRuntimeAdapterForTest(
    adapter: Partial<DomHostRuntimeAdapter> | null,
): void {
    _runtimeAdapter = adapter
        ? { ..._defaultRuntimeAdapter, ...adapter }
        : _defaultRuntimeAdapter;
}

export function resetForTest(): void {
    const uninstall = _uninstall;
    uninstall?.();
    _unmountFallbackOverlay();
    _isWebGlFallbackOverlayEnabled = true;
    applyCanvasElevation(false);
    disarmLegacyTransparentTouchLayer();
    _runtimeAdapter = _defaultRuntimeAdapter;
}
