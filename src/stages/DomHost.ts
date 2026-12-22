import {
    Stages_EgretHost,
    UiBridges_CanvasSurfaceBridge,
    UiBridges_MapPreviewBridge,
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
    canvas      : 0,
    legacyInput : 10,
    legacyTouch : 15,
    uiRoot      : 20,
    modalRoot   : 30,
    loading     : 10000,
} as const);

export interface DomHostElementLike {
    style : {
        visibility    : string;
        pointerEvents : string;
    };
}

export interface DomHostRuntimeAdapter {
    getEgretContainer     : () => DomHostElementLike | null;
    getUiRoot             : () => HTMLElement | null;
    getModalRoot          : () => HTMLElement | null;
    getLoadingLayer       : () => HTMLElement | null;
    getLoadingText        : () => HTMLElement | null;
    createButton          : (label: string) => HTMLButtonElement | null;
    reloadPage            : () => void;
    getEgretHostSnapshot  : () => Stages_EgretHost.EgretHostSnapshot;
    subscribeEgretHost    : (listener: Stages_EgretHost.EgretHostListener) => () => void;
    getMapPreviewSnapshot : () => UiBridges_MapPreviewBridge.MapPreviewSnapshot;
    subscribeMapPreview   : (listener: UiBridges_MapPreviewBridge.MapPreviewListener) => () => void;
}

const _defaultRuntimeAdapter: DomHostRuntimeAdapter = {
    getEgretContainer : () => (
        (typeof document !== "undefined") && (typeof document.querySelector === "function")
            ? (document.querySelector(`.${DOM_IDS.egretPlayerClass}`) as DomHostElementLike | null)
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
    getEgretHostSnapshot  : () => Stages_EgretHost.getSnapshot(),
    subscribeEgretHost    : listener => Stages_EgretHost.subscribe(listener),
    getMapPreviewSnapshot : () => UiBridges_MapPreviewBridge.getSnapshot(),
    subscribeMapPreview   : listener => UiBridges_MapPreviewBridge.subscribe(listener),
};

let _runtimeAdapter : DomHostRuntimeAdapter = _defaultRuntimeAdapter;
let _uninstall      : (() => void) | null = null;

function _syncCanvasActive(snapshot: Stages_EgretHost.EgretHostSnapshot): void {
    const isActive = snapshot.activeRenderLeaseCount > 0;
    UiBridges_CanvasSurfaceBridge.setCanvasActive(isActive);
    applyCanvasVisibility(isActive);
}

function _syncMapPreviewActive(snapshot: UiBridges_MapPreviewBridge.MapPreviewSnapshot): void {
    UiBridges_CanvasSurfaceBridge.setMapPreviewActive(snapshot.isOpen);
}

export function install(): () => void {
    if (_uninstall != null) {
        return _uninstall;
    }

    const adapter = _runtimeAdapter;
    let isActive = true;
    const unsubscribeEgretHost = adapter.subscribeEgretHost(snapshot => {
        if (isActive) {
            _syncCanvasActive(snapshot);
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
        unsubscribeEgretHost();
        unsubscribeMapPreview();
    };
    _uninstall = uninstall;

    _syncCanvasActive(adapter.getEgretHostSnapshot());
    _syncMapPreviewActive(adapter.getMapPreviewSnapshot());
    return uninstall;
}

export function getEgretContainer(): DomHostElementLike | null {
    return _runtimeAdapter.getEgretContainer();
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
    _runtimeAdapter = _defaultRuntimeAdapter;
}
