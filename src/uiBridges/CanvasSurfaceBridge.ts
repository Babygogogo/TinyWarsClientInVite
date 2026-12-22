import {
    AuxiliaryTypes_ExternalStore,
} from "../internal.ts";

export type CanvasSurfaceSnapshot = Readonly<{
    isCanvasActive                 : boolean;
    isBoardActive                  : boolean;
    isMapPreviewActive             : boolean;
    activeLegacyForegroundPanelIds : readonly string[];
    shouldYieldOpaquePage          : boolean;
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
    shouldYieldOpaquePage          : false,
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
            shouldYieldOpaquePage          : prev.shouldYieldOpaquePage,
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
            shouldYieldOpaquePage          : prev.shouldYieldOpaquePage,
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
            shouldYieldOpaquePage          : _computeShouldYieldOpaquePage(nextValue, prev.activeLegacyForegroundPanelIds),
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
            shouldYieldOpaquePage          : _computeShouldYieldOpaquePage(prev.isMapPreviewActive, normalized),
            revision                       : prev.revision + 1,
        });
    });
}

export function resetForTest(): void {
    _store.reset(true);
}
