import {
    AuxiliaryTypes_ExternalStore,
} from "../internal.ts";

export type CanvasSurfaceSnapshot = Readonly<{
    isCanvasActive                 : boolean;
    isBoardActive                  : boolean;
    isMapPreviewActive             : boolean;
    activeLegacyForegroundPanelIds : readonly string[];
    activeLegacyModalPanelIds      : readonly string[];
    shouldYieldOpaquePage          : boolean;
    shouldYieldOverlayInput        : boolean;
    revision                       : number;
}>;

export type CanvasSurfaceListener =
    AuxiliaryTypes_ExternalStore.StoreListener<CanvasSurfaceSnapshot>;

const _EMPTY_PANEL_IDS: readonly string[] = Object.freeze([]);
const _INITIAL_SNAPSHOT: CanvasSurfaceSnapshot = Object.freeze({
    isCanvasActive                 : false,
    isBoardActive                  : false,
    isMapPreviewActive             : false,
    activeLegacyForegroundPanelIds : _EMPTY_PANEL_IDS,
    activeLegacyModalPanelIds      : _EMPTY_PANEL_IDS,
    shouldYieldOpaquePage          : false,
    shouldYieldOverlayInput        : false,
    revision                       : 0,
});

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<CanvasSurfaceSnapshot>(
    _INITIAL_SNAPSHOT,
);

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
            activeLegacyForegroundPanelIds : prev.activeLegacyForegroundPanelIds,
            activeLegacyModalPanelIds      : prev.activeLegacyModalPanelIds,
            shouldYieldOpaquePage          : prev.shouldYieldOpaquePage,
            shouldYieldOverlayInput        : prev.shouldYieldOverlayInput,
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
            activeLegacyForegroundPanelIds : prev.activeLegacyForegroundPanelIds,
            activeLegacyModalPanelIds      : prev.activeLegacyModalPanelIds,
            shouldYieldOpaquePage          : prev.shouldYieldOpaquePage,
            shouldYieldOverlayInput        : prev.shouldYieldOverlayInput,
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
        return Object.freeze({
            isCanvasActive                 : prev.isCanvasActive,
            isBoardActive                  : prev.isBoardActive,
            isMapPreviewActive             : nextValue,
            activeLegacyForegroundPanelIds : prev.activeLegacyForegroundPanelIds,
            activeLegacyModalPanelIds      : prev.activeLegacyModalPanelIds,
            shouldYieldOpaquePage          : _computeShouldYieldOpaquePage(nextValue, prev.activeLegacyForegroundPanelIds),
            shouldYieldOverlayInput        : _computeShouldYieldOverlayInput(nextValue, prev.activeLegacyModalPanelIds),
            revision                       : prev.revision + 1,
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
            activeLegacyForegroundPanelIds : normalized,
            activeLegacyModalPanelIds      : prev.activeLegacyModalPanelIds,
            shouldYieldOpaquePage          : _computeShouldYieldOpaquePage(prev.isMapPreviewActive, normalized),
            shouldYieldOverlayInput        : prev.shouldYieldOverlayInput,
            revision                       : prev.revision + 1,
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
        return Object.freeze({
            isCanvasActive                 : prev.isCanvasActive,
            isBoardActive                  : prev.isBoardActive,
            isMapPreviewActive             : prev.isMapPreviewActive,
            activeLegacyForegroundPanelIds : prev.activeLegacyForegroundPanelIds,
            activeLegacyModalPanelIds      : normalized,
            shouldYieldOpaquePage          : prev.shouldYieldOpaquePage,
            shouldYieldOverlayInput        : _computeShouldYieldOverlayInput(prev.isMapPreviewActive, normalized),
            revision                       : prev.revision + 1,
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
        return Object.freeze({
            isCanvasActive                 : prev.isCanvasActive,
            isBoardActive                  : prev.isBoardActive,
            isMapPreviewActive             : prev.isMapPreviewActive,
            activeLegacyForegroundPanelIds : nextForeground,
            activeLegacyModalPanelIds      : nextModal,
            shouldYieldOpaquePage          : _computeShouldYieldOpaquePage(prev.isMapPreviewActive, nextForeground),
            shouldYieldOverlayInput        : _computeShouldYieldOverlayInput(prev.isMapPreviewActive, nextModal),
            revision                       : prev.revision + 1,
        });
    });
}

export function resetForTest(): void {
    _store.reset(true);
}
