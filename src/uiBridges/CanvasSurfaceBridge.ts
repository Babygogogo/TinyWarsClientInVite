import {
    AuxiliaryTypes_ExternalStore,
} from "../internal.ts";

export type WebGlContextState = "ok" | "lost" | "unrecoverable";

export type CanvasSurfaceSnapshot = Readonly<{
    isCanvasActive                 : boolean;
    isBoardActive                  : boolean;
    isMapPreviewActive             : boolean;
    hasPendingLegacyOverlay        : boolean;
    activeLegacyForegroundPanelIds : readonly string[];
    activeLegacyModalPanelIds      : readonly string[];
    shouldYieldOpaquePage          : boolean;
    shouldYieldOverlayInput        : boolean;
    shouldElevateCanvas            : boolean;
    legacyTopErrorOrderSeq         : number;
    legacyBlockOrderSeq            : number;
    legacyModalMaxOrderSeq         : number;
    mapPreviewOrderSeq             : number;
    yieldReactOverlaysBelowSeq     : number;
    webglContextState              : WebGlContextState;
    contextLostCount               : number;
    contextRestoredCount           : number;
    revision                       : number;
}>;

export interface LegacyPanelStateUpdate {
    readonly foregroundPanelIds       : readonly string[];
    readonly modalPanelIds            : readonly string[];
    readonly topErrorOrderSeq?        : number;
    readonly blockOrderSeq?           : number;
    readonly modalMaxOrderSeq?        : number;
    readonly hasPendingLegacyOverlay? : boolean;
}

export type CanvasSurfaceListener =
    AuxiliaryTypes_ExternalStore.StoreListener<CanvasSurfaceSnapshot>;

const _EMPTY_PANEL_IDS: readonly string[] = Object.freeze([]);
const _INITIAL_SNAPSHOT: CanvasSurfaceSnapshot = Object.freeze({
    isCanvasActive                 : false,
    isBoardActive                  : false,
    isMapPreviewActive             : false,
    hasPendingLegacyOverlay        : false,
    activeLegacyForegroundPanelIds : _EMPTY_PANEL_IDS,
    activeLegacyModalPanelIds      : _EMPTY_PANEL_IDS,
    shouldYieldOpaquePage          : false,
    shouldYieldOverlayInput        : false,
    shouldElevateCanvas            : false,
    legacyTopErrorOrderSeq         : 0,
    legacyBlockOrderSeq            : 0,
    legacyModalMaxOrderSeq         : 0,
    mapPreviewOrderSeq             : 0,
    yieldReactOverlaysBelowSeq     : 0,
    webglContextState              : "ok",
    contextLostCount               : 0,
    contextRestoredCount           : 0,
    revision                       : 0,
});

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<CanvasSurfaceSnapshot>(
    _INITIAL_SNAPSHOT,
);
let _nextModalOrderSeq = 0;

export function allocateModalOrderSeq(): number {
    return ++_nextModalOrderSeq;
}

function _normalizeOrderSeq(value: number | undefined): number {
    return ((typeof value === "number") && Number.isFinite(value) && (value > 0))
        ? Math.floor(value)
        : 0;
}

function _computeYieldReactOverlaysBelowSeq(
    topErrorSeq   : number,
    blockSeq      : number,
    modalMaxSeq   : number,
    mapPreviewSeq : number,
): number {
    return Math.max(topErrorSeq, blockSeq, modalMaxSeq, mapPreviewSeq);
}

function _hasAddedPanelId(prevIds: readonly string[], nextIds: readonly string[]): boolean {
    const prevSet = new Set(prevIds);
    for (const id of nextIds) {
        if (!prevSet.has(id)) {
            return true;
        }
    }
    return false;
}

function _resolveCompatModalMaxOrderSeq(
    prevModalIds         : readonly string[],
    prevModalMaxOrderSeq : number,
    nextModalIds         : readonly string[],
): number {
    if (nextModalIds.length === 0) {
        return 0;
    }
    if ((prevModalMaxOrderSeq === 0) || _hasAddedPanelId(prevModalIds, nextModalIds)) {
        return allocateModalOrderSeq();
    }
    return prevModalMaxOrderSeq;
}

function _computeShouldYieldOpaquePage(
    isMapPreviewActive             : boolean,
    activeLegacyForegroundPanelIds : readonly string[],
): boolean {
    return isMapPreviewActive || (activeLegacyForegroundPanelIds.length > 0);
}

function _computeShouldYieldOverlayInput(
    isMapPreviewActive        : boolean,
    activeLegacyModalPanelIds : readonly string[],
): boolean {
    return isMapPreviewActive || (activeLegacyModalPanelIds.length > 0);
}

function _computeShouldElevateCanvas(
    isMapPreviewActive             : boolean,
    hasPendingLegacyOverlay        : boolean,
    activeLegacyForegroundPanelIds : readonly string[],
    activeLegacyModalPanelIds      : readonly string[],
    legacyTopErrorOrderSeq         : number,
    legacyBlockOrderSeq            : number,
): boolean {
    return isMapPreviewActive
        || hasPendingLegacyOverlay
        || (activeLegacyForegroundPanelIds.length > 0)
        || (activeLegacyModalPanelIds.length > 0)
        || (legacyTopErrorOrderSeq > 0)
        || (legacyBlockOrderSeq > 0);
}

function _normalizePanelIds(panelIds: readonly string[]): readonly string[] {
    const uniqueIds = new Set<string>();
    for (const panelId of panelIds) {
        if (panelId) {
            uniqueIds.add(panelId);
        }
    }
    if (uniqueIds.size === 0) {
        return _EMPTY_PANEL_IDS;
    }
    const sorted = Array.from(uniqueIds).sort((a, b) => (a < b ? -1 : (a > b ? 1 : 0)));
    return Object.freeze(sorted);
}

function _areStringArraysEqual(a: readonly string[], b: readonly string[]): boolean {
    if (a.length !== b.length) {
        return false;
    }
    for (let i = 0; i < a.length; ++i) {
        if (!Object.is(a[i], b[i])) {
            return false;
        }
    }
    return true;
}

export function getSnapshot(): CanvasSurfaceSnapshot {
    return _store.getSnapshot();
}

export function subscribe(listener: CanvasSurfaceListener): () => void {
    return _store.subscribe(listener);
}

export function setCanvasActive(isActive: boolean): CanvasSurfaceSnapshot {
    const nextValue = Boolean(isActive);
    return _store.update((prev) => {
        if (prev.isCanvasActive === nextValue) {
            return prev;
        }
        return Object.freeze({
            isCanvasActive                 : nextValue,
            isBoardActive                  : prev.isBoardActive,
            isMapPreviewActive             : prev.isMapPreviewActive,
            hasPendingLegacyOverlay        : prev.hasPendingLegacyOverlay,
            activeLegacyForegroundPanelIds : prev.activeLegacyForegroundPanelIds,
            activeLegacyModalPanelIds      : prev.activeLegacyModalPanelIds,
            shouldYieldOpaquePage          : prev.shouldYieldOpaquePage,
            shouldYieldOverlayInput        : prev.shouldYieldOverlayInput,
            shouldElevateCanvas            : prev.shouldElevateCanvas,
            legacyTopErrorOrderSeq         : prev.legacyTopErrorOrderSeq,
            legacyBlockOrderSeq            : prev.legacyBlockOrderSeq,
            legacyModalMaxOrderSeq         : prev.legacyModalMaxOrderSeq,
            mapPreviewOrderSeq             : prev.mapPreviewOrderSeq,
            yieldReactOverlaysBelowSeq     : prev.yieldReactOverlaysBelowSeq,
            webglContextState              : prev.webglContextState,
            contextLostCount               : prev.contextLostCount,
            contextRestoredCount           : prev.contextRestoredCount,
            revision                       : prev.revision + 1,
        });
    });
}

export function setBoardActive(isActive: boolean): CanvasSurfaceSnapshot {
    const nextValue = Boolean(isActive);
    return _store.update((prev) => {
        if (prev.isBoardActive === nextValue) {
            return prev;
        }
        return Object.freeze({
            isCanvasActive                 : prev.isCanvasActive,
            isBoardActive                  : nextValue,
            isMapPreviewActive             : prev.isMapPreviewActive,
            hasPendingLegacyOverlay        : prev.hasPendingLegacyOverlay,
            activeLegacyForegroundPanelIds : prev.activeLegacyForegroundPanelIds,
            activeLegacyModalPanelIds      : prev.activeLegacyModalPanelIds,
            shouldYieldOpaquePage          : prev.shouldYieldOpaquePage,
            shouldYieldOverlayInput        : prev.shouldYieldOverlayInput,
            shouldElevateCanvas            : prev.shouldElevateCanvas,
            legacyTopErrorOrderSeq         : prev.legacyTopErrorOrderSeq,
            legacyBlockOrderSeq            : prev.legacyBlockOrderSeq,
            legacyModalMaxOrderSeq         : prev.legacyModalMaxOrderSeq,
            mapPreviewOrderSeq             : prev.mapPreviewOrderSeq,
            yieldReactOverlaysBelowSeq     : prev.yieldReactOverlaysBelowSeq,
            webglContextState              : prev.webglContextState,
            contextLostCount               : prev.contextLostCount,
            contextRestoredCount           : prev.contextRestoredCount,
            revision                       : prev.revision + 1,
        });
    });
}

export function setMapPreviewActive(isActive: boolean): CanvasSurfaceSnapshot {
    const nextValue = Boolean(isActive);
    return _store.update((prev) => {
        if (prev.isMapPreviewActive === nextValue) {
            return prev;
        }
        const nextMapPreviewOrderSeq = nextValue ? allocateModalOrderSeq() : 0;
        return Object.freeze({
            isCanvasActive                 : prev.isCanvasActive,
            isBoardActive                  : prev.isBoardActive,
            isMapPreviewActive             : nextValue,
            hasPendingLegacyOverlay        : prev.hasPendingLegacyOverlay,
            activeLegacyForegroundPanelIds : prev.activeLegacyForegroundPanelIds,
            activeLegacyModalPanelIds      : prev.activeLegacyModalPanelIds,
            shouldYieldOpaquePage          : _computeShouldYieldOpaquePage(nextValue, prev.activeLegacyForegroundPanelIds),
            shouldYieldOverlayInput        : _computeShouldYieldOverlayInput(nextValue, prev.activeLegacyModalPanelIds),
            shouldElevateCanvas            : _computeShouldElevateCanvas(
                nextValue,
                prev.hasPendingLegacyOverlay,
                prev.activeLegacyForegroundPanelIds,
                prev.activeLegacyModalPanelIds,
                prev.legacyTopErrorOrderSeq,
                prev.legacyBlockOrderSeq,
            ),
            legacyTopErrorOrderSeq     : prev.legacyTopErrorOrderSeq,
            legacyBlockOrderSeq        : prev.legacyBlockOrderSeq,
            legacyModalMaxOrderSeq     : prev.legacyModalMaxOrderSeq,
            mapPreviewOrderSeq         : nextMapPreviewOrderSeq,
            yieldReactOverlaysBelowSeq : _computeYieldReactOverlaysBelowSeq(
                prev.legacyTopErrorOrderSeq,
                prev.legacyBlockOrderSeq,
                prev.legacyModalMaxOrderSeq,
                nextMapPreviewOrderSeq,
            ),
            webglContextState    : prev.webglContextState,
            contextLostCount     : prev.contextLostCount,
            contextRestoredCount : prev.contextRestoredCount,
            revision             : prev.revision + 1,
        });
    });
}

export function setPendingLegacyOverlay(hasPending: boolean): CanvasSurfaceSnapshot {
    const nextValue = Boolean(hasPending);
    return _store.update((prev) => {
        if (prev.hasPendingLegacyOverlay === nextValue) {
            return prev;
        }
        return Object.freeze({
            isCanvasActive                 : prev.isCanvasActive,
            isBoardActive                  : prev.isBoardActive,
            isMapPreviewActive             : prev.isMapPreviewActive,
            hasPendingLegacyOverlay        : nextValue,
            activeLegacyForegroundPanelIds : prev.activeLegacyForegroundPanelIds,
            activeLegacyModalPanelIds      : prev.activeLegacyModalPanelIds,
            shouldYieldOpaquePage          : prev.shouldYieldOpaquePage,
            shouldYieldOverlayInput        : prev.shouldYieldOverlayInput,
            shouldElevateCanvas            : _computeShouldElevateCanvas(
                prev.isMapPreviewActive,
                nextValue,
                prev.activeLegacyForegroundPanelIds,
                prev.activeLegacyModalPanelIds,
                prev.legacyTopErrorOrderSeq,
                prev.legacyBlockOrderSeq,
            ),
            legacyTopErrorOrderSeq     : prev.legacyTopErrorOrderSeq,
            legacyBlockOrderSeq        : prev.legacyBlockOrderSeq,
            legacyModalMaxOrderSeq     : prev.legacyModalMaxOrderSeq,
            mapPreviewOrderSeq         : prev.mapPreviewOrderSeq,
            yieldReactOverlaysBelowSeq : prev.yieldReactOverlaysBelowSeq,
            webglContextState          : prev.webglContextState,
            contextLostCount           : prev.contextLostCount,
            contextRestoredCount       : prev.contextRestoredCount,
            revision                   : prev.revision + 1,
        });
    });
}

export function setActiveLegacyForegroundPanelIds(
    panelIds: readonly string[],
): CanvasSurfaceSnapshot {
    const normalized = _normalizePanelIds(panelIds);
    return _store.update((prev) => {
        if (_areStringArraysEqual(prev.activeLegacyForegroundPanelIds, normalized)) {
            return prev;
        }
        return Object.freeze({
            isCanvasActive                 : prev.isCanvasActive,
            isBoardActive                  : prev.isBoardActive,
            isMapPreviewActive             : prev.isMapPreviewActive,
            hasPendingLegacyOverlay        : prev.hasPendingLegacyOverlay,
            activeLegacyForegroundPanelIds : normalized,
            activeLegacyModalPanelIds      : prev.activeLegacyModalPanelIds,
            shouldYieldOpaquePage          : _computeShouldYieldOpaquePage(prev.isMapPreviewActive, normalized),
            shouldYieldOverlayInput        : prev.shouldYieldOverlayInput,
            shouldElevateCanvas            : _computeShouldElevateCanvas(
                prev.isMapPreviewActive,
                prev.hasPendingLegacyOverlay,
                normalized,
                prev.activeLegacyModalPanelIds,
                prev.legacyTopErrorOrderSeq,
                prev.legacyBlockOrderSeq,
            ),
            legacyTopErrorOrderSeq     : prev.legacyTopErrorOrderSeq,
            legacyBlockOrderSeq        : prev.legacyBlockOrderSeq,
            legacyModalMaxOrderSeq     : prev.legacyModalMaxOrderSeq,
            mapPreviewOrderSeq         : prev.mapPreviewOrderSeq,
            yieldReactOverlaysBelowSeq : prev.yieldReactOverlaysBelowSeq,
            webglContextState          : prev.webglContextState,
            contextLostCount           : prev.contextLostCount,
            contextRestoredCount       : prev.contextRestoredCount,
            revision                   : prev.revision + 1,
        });
    });
}

export function setActiveLegacyModalPanelIds(
    panelIds: readonly string[],
): CanvasSurfaceSnapshot {
    const normalized = _normalizePanelIds(panelIds);
    return _store.update((prev) => {
        if (_areStringArraysEqual(prev.activeLegacyModalPanelIds, normalized)) {
            return prev;
        }
        const nextModalMaxOrderSeq = _resolveCompatModalMaxOrderSeq(
            prev.activeLegacyModalPanelIds,
            prev.legacyModalMaxOrderSeq,
            normalized,
        );
        return Object.freeze({
            isCanvasActive                 : prev.isCanvasActive,
            isBoardActive                  : prev.isBoardActive,
            isMapPreviewActive             : prev.isMapPreviewActive,
            hasPendingLegacyOverlay        : prev.hasPendingLegacyOverlay,
            activeLegacyForegroundPanelIds : prev.activeLegacyForegroundPanelIds,
            activeLegacyModalPanelIds      : normalized,
            shouldYieldOpaquePage          : prev.shouldYieldOpaquePage,
            shouldYieldOverlayInput        : _computeShouldYieldOverlayInput(prev.isMapPreviewActive, normalized),
            shouldElevateCanvas            : _computeShouldElevateCanvas(
                prev.isMapPreviewActive,
                prev.hasPendingLegacyOverlay,
                prev.activeLegacyForegroundPanelIds,
                normalized,
                prev.legacyTopErrorOrderSeq,
                prev.legacyBlockOrderSeq,
            ),
            legacyTopErrorOrderSeq     : prev.legacyTopErrorOrderSeq,
            legacyBlockOrderSeq        : prev.legacyBlockOrderSeq,
            legacyModalMaxOrderSeq     : nextModalMaxOrderSeq,
            mapPreviewOrderSeq         : prev.mapPreviewOrderSeq,
            yieldReactOverlaysBelowSeq : _computeYieldReactOverlaysBelowSeq(
                prev.legacyTopErrorOrderSeq,
                prev.legacyBlockOrderSeq,
                nextModalMaxOrderSeq,
                prev.mapPreviewOrderSeq,
            ),
            webglContextState    : prev.webglContextState,
            contextLostCount     : prev.contextLostCount,
            contextRestoredCount : prev.contextRestoredCount,
            revision             : prev.revision + 1,
        });
    });
}

export function setActiveLegacyPanelIds(params: {
    readonly foregroundPanelIds : readonly string[];
    readonly modalPanelIds      : readonly string[];
}): CanvasSurfaceSnapshot {
    const normalizedForeground = _normalizePanelIds(params.foregroundPanelIds);
    const normalizedModal      = _normalizePanelIds(params.modalPanelIds);
    return _store.update((prev) => {
        const isForegroundSame = _areStringArraysEqual(prev.activeLegacyForegroundPanelIds, normalizedForeground);
        const isModalSame      = _areStringArraysEqual(prev.activeLegacyModalPanelIds, normalizedModal);
        if (isForegroundSame && isModalSame) {
            return prev;
        }
        const nextForeground = isForegroundSame ? prev.activeLegacyForegroundPanelIds : normalizedForeground;
        const nextModal      = isModalSame ? prev.activeLegacyModalPanelIds : normalizedModal;
        const nextModalMaxOrderSeq = isModalSame
            ? prev.legacyModalMaxOrderSeq
            : _resolveCompatModalMaxOrderSeq(
                prev.activeLegacyModalPanelIds,
                prev.legacyModalMaxOrderSeq,
                nextModal,
            );
        return Object.freeze({
            isCanvasActive                 : prev.isCanvasActive,
            isBoardActive                  : prev.isBoardActive,
            isMapPreviewActive             : prev.isMapPreviewActive,
            hasPendingLegacyOverlay        : prev.hasPendingLegacyOverlay,
            activeLegacyForegroundPanelIds : nextForeground,
            activeLegacyModalPanelIds      : nextModal,
            shouldYieldOpaquePage          : _computeShouldYieldOpaquePage(prev.isMapPreviewActive, nextForeground),
            shouldYieldOverlayInput        : _computeShouldYieldOverlayInput(prev.isMapPreviewActive, nextModal),
            shouldElevateCanvas            : _computeShouldElevateCanvas(
                prev.isMapPreviewActive,
                prev.hasPendingLegacyOverlay,
                nextForeground,
                nextModal,
                prev.legacyTopErrorOrderSeq,
                prev.legacyBlockOrderSeq,
            ),
            legacyTopErrorOrderSeq     : prev.legacyTopErrorOrderSeq,
            legacyBlockOrderSeq        : prev.legacyBlockOrderSeq,
            legacyModalMaxOrderSeq     : nextModalMaxOrderSeq,
            mapPreviewOrderSeq         : prev.mapPreviewOrderSeq,
            yieldReactOverlaysBelowSeq : _computeYieldReactOverlaysBelowSeq(
                prev.legacyTopErrorOrderSeq,
                prev.legacyBlockOrderSeq,
                nextModalMaxOrderSeq,
                prev.mapPreviewOrderSeq,
            ),
            webglContextState    : prev.webglContextState,
            contextLostCount     : prev.contextLostCount,
            contextRestoredCount : prev.contextRestoredCount,
            revision             : prev.revision + 1,
        });
    });
}

export function setActiveLegacyPanelState(params: LegacyPanelStateUpdate): CanvasSurfaceSnapshot {
    const normalizedForeground = _normalizePanelIds(params.foregroundPanelIds);
    const normalizedModal      = _normalizePanelIds(params.modalPanelIds);
    const nextTopErrorOrderSeq = _normalizeOrderSeq(params.topErrorOrderSeq);
    const nextBlockOrderSeq    = _normalizeOrderSeq(params.blockOrderSeq);
    const nextModalMaxOrderSeq = _normalizeOrderSeq(params.modalMaxOrderSeq);
    const hasPendingParam      = params.hasPendingLegacyOverlay;
    return _store.update((prev) => {
        const nextHasPending   = hasPendingParam !== undefined ? Boolean(hasPendingParam) : prev.hasPendingLegacyOverlay;
        const isForegroundSame = _areStringArraysEqual(prev.activeLegacyForegroundPanelIds, normalizedForeground);
        const isModalSame      = _areStringArraysEqual(prev.activeLegacyModalPanelIds, normalizedModal);
        const isOrderSame      = (prev.legacyTopErrorOrderSeq === nextTopErrorOrderSeq)
            && (prev.legacyBlockOrderSeq === nextBlockOrderSeq)
            && (prev.legacyModalMaxOrderSeq === nextModalMaxOrderSeq);
        const isPendingSame    = prev.hasPendingLegacyOverlay === nextHasPending;
        if (isForegroundSame && isModalSame && isOrderSame && isPendingSame) {
            return prev;
        }
        const nextForeground = isForegroundSame ? prev.activeLegacyForegroundPanelIds : normalizedForeground;
        const nextModal      = isModalSame ? prev.activeLegacyModalPanelIds : normalizedModal;
        return Object.freeze({
            isCanvasActive                 : prev.isCanvasActive,
            isBoardActive                  : prev.isBoardActive,
            isMapPreviewActive             : prev.isMapPreviewActive,
            hasPendingLegacyOverlay        : nextHasPending,
            activeLegacyForegroundPanelIds : nextForeground,
            activeLegacyModalPanelIds      : nextModal,
            shouldYieldOpaquePage          : _computeShouldYieldOpaquePage(prev.isMapPreviewActive, nextForeground),
            shouldYieldOverlayInput        : _computeShouldYieldOverlayInput(prev.isMapPreviewActive, nextModal),
            shouldElevateCanvas            : _computeShouldElevateCanvas(
                prev.isMapPreviewActive,
                nextHasPending,
                nextForeground,
                nextModal,
                nextTopErrorOrderSeq,
                nextBlockOrderSeq,
            ),
            legacyTopErrorOrderSeq     : nextTopErrorOrderSeq,
            legacyBlockOrderSeq        : nextBlockOrderSeq,
            legacyModalMaxOrderSeq     : nextModalMaxOrderSeq,
            mapPreviewOrderSeq         : prev.mapPreviewOrderSeq,
            yieldReactOverlaysBelowSeq : _computeYieldReactOverlaysBelowSeq(
                nextTopErrorOrderSeq,
                nextBlockOrderSeq,
                nextModalMaxOrderSeq,
                prev.mapPreviewOrderSeq,
            ),
            webglContextState    : prev.webglContextState,
            contextLostCount     : prev.contextLostCount,
            contextRestoredCount : prev.contextRestoredCount,
            revision             : prev.revision + 1,
        });
    });
}

export function reportWebGlContextLost(): CanvasSurfaceSnapshot {
    return _store.update((prev) => {
        if (prev.webglContextState !== "ok") {
            return prev;
        }
        return Object.freeze({
            isCanvasActive                 : prev.isCanvasActive,
            isBoardActive                  : prev.isBoardActive,
            isMapPreviewActive             : prev.isMapPreviewActive,
            hasPendingLegacyOverlay        : prev.hasPendingLegacyOverlay,
            activeLegacyForegroundPanelIds : prev.activeLegacyForegroundPanelIds,
            activeLegacyModalPanelIds      : prev.activeLegacyModalPanelIds,
            shouldYieldOpaquePage          : prev.shouldYieldOpaquePage,
            shouldYieldOverlayInput        : prev.shouldYieldOverlayInput,
            shouldElevateCanvas            : prev.shouldElevateCanvas,
            legacyTopErrorOrderSeq         : prev.legacyTopErrorOrderSeq,
            legacyBlockOrderSeq            : prev.legacyBlockOrderSeq,
            legacyModalMaxOrderSeq         : prev.legacyModalMaxOrderSeq,
            mapPreviewOrderSeq             : prev.mapPreviewOrderSeq,
            yieldReactOverlaysBelowSeq     : prev.yieldReactOverlaysBelowSeq,
            webglContextState              : "lost",
            contextLostCount               : prev.contextLostCount + 1,
            contextRestoredCount           : prev.contextRestoredCount,
            revision                       : prev.revision + 1,
        });
    });
}

export function reportWebGlContextRestored(): CanvasSurfaceSnapshot {
    return _store.update((prev) => {
        if (prev.webglContextState === "ok") {
            return prev;
        }
        return Object.freeze({
            isCanvasActive                 : prev.isCanvasActive,
            isBoardActive                  : prev.isBoardActive,
            isMapPreviewActive             : prev.isMapPreviewActive,
            hasPendingLegacyOverlay        : prev.hasPendingLegacyOverlay,
            activeLegacyForegroundPanelIds : prev.activeLegacyForegroundPanelIds,
            activeLegacyModalPanelIds      : prev.activeLegacyModalPanelIds,
            shouldYieldOpaquePage          : prev.shouldYieldOpaquePage,
            shouldYieldOverlayInput        : prev.shouldYieldOverlayInput,
            shouldElevateCanvas            : prev.shouldElevateCanvas,
            legacyTopErrorOrderSeq         : prev.legacyTopErrorOrderSeq,
            legacyBlockOrderSeq            : prev.legacyBlockOrderSeq,
            legacyModalMaxOrderSeq         : prev.legacyModalMaxOrderSeq,
            mapPreviewOrderSeq             : prev.mapPreviewOrderSeq,
            yieldReactOverlaysBelowSeq     : prev.yieldReactOverlaysBelowSeq,
            webglContextState              : "ok",
            contextLostCount               : prev.contextLostCount,
            contextRestoredCount           : prev.contextRestoredCount + 1,
            revision                       : prev.revision + 1,
        });
    });
}

export function reportWebGlContextUnrecoverable(): CanvasSurfaceSnapshot {
    return _store.update((prev) => {
        if (prev.webglContextState === "unrecoverable") {
            return prev;
        }
        return Object.freeze({
            isCanvasActive                 : prev.isCanvasActive,
            isBoardActive                  : prev.isBoardActive,
            isMapPreviewActive             : prev.isMapPreviewActive,
            hasPendingLegacyOverlay        : prev.hasPendingLegacyOverlay,
            activeLegacyForegroundPanelIds : prev.activeLegacyForegroundPanelIds,
            activeLegacyModalPanelIds      : prev.activeLegacyModalPanelIds,
            shouldYieldOpaquePage          : prev.shouldYieldOpaquePage,
            shouldYieldOverlayInput        : prev.shouldYieldOverlayInput,
            shouldElevateCanvas            : prev.shouldElevateCanvas,
            legacyTopErrorOrderSeq         : prev.legacyTopErrorOrderSeq,
            legacyBlockOrderSeq            : prev.legacyBlockOrderSeq,
            legacyModalMaxOrderSeq         : prev.legacyModalMaxOrderSeq,
            mapPreviewOrderSeq             : prev.mapPreviewOrderSeq,
            yieldReactOverlaysBelowSeq     : prev.yieldReactOverlaysBelowSeq,
            webglContextState              : "unrecoverable",
            contextLostCount               : prev.contextLostCount,
            contextRestoredCount           : prev.contextRestoredCount,
            revision                       : prev.revision + 1,
        });
    });
}

export function resetForTest(): void {
    _nextModalOrderSeq = 0;
    _store.reset(true);
}
