import {
    AuxiliaryTypes_GridIndex,
    type AuxiliaryTypes_MapSize,
    Geometries_Constants,
    Geometries_Utils_BoardViewTransform,
} from "../internal.ts";

export type SafeAreaUnit = "viewport" | "stage";

export interface SafeAreaInsets {
    readonly left   : number;
    readonly right  : number;
    readonly top    : number;
    readonly bottom : number;
    readonly unit   : SafeAreaUnit;
}

export interface StagePadding {
    readonly left   : number;
    readonly right  : number;
    readonly top    : number;
    readonly bottom : number;
}

export interface Point2D {
    readonly x : number;
    readonly y : number;
}

export interface Rect2D {
    readonly x      : number;
    readonly y      : number;
    readonly width  : number;
    readonly height : number;
}

export interface BoardCameraSnapshot {
    readonly isReady       : boolean;
    readonly stageWidth    : number;
    readonly stageHeight   : number;
    readonly contentScale  : number;
    readonly contentX      : number;
    readonly contentY      : number;
    readonly transformId   : Geometries_Constants.BoardViewTransformId;
    readonly safeAreaStage : StagePadding;
}

export interface BoardCameraAdapter {
    isReady                  : () => boolean;
    getStageSize             : () => { width: number; height: number } | null;
    getCanvasRect            : () => { left: number; top: number; width: number; height: number } | null;
    getGridSize              : () => { width: number; height: number };
    getMapSize               : () => AuxiliaryTypes_MapSize.MapSize | null;
    getBoardViewTransformId  : () => Geometries_Constants.BoardViewTransformId;
    getContentTransform      : () => { x: number; y: number; scale: number } | null;
    getEffectiveStagePadding?: () => StagePadding | null;
    localToStagePoint        : (localPoint: Point2D) => Point2D | null;
    stageToLocalPoint        : (stagePoint: Point2D) => Point2D | null;
    applyStagePadding        : (padding: StagePadding | null) => void;
    focusGrid                : (gridIndex: AuxiliaryTypes_GridIndex.GridIndex, mode: "center" | "centralArea") => void;
    zoomAtStagePoint         : (stageX: number, stageY: number, isZoomIn: boolean) => void;
    setBoardViewTransform    : (transformId: Geometries_Constants.BoardViewTransformId) => boolean;
    rotateClockwise90        : () => boolean;
    rotateCounterClockwise90 : () => boolean;
    flipHorizontal           : () => boolean;
    flipVertical             : () => boolean;
    resetBoardViewTransform  : () => boolean;
}

export type CameraChangedListener = (snapshot: BoardCameraSnapshot) => void;

export interface BoardHoverSnapshot {
    readonly gridIndex : AuxiliaryTypes_GridIndex.GridIndex | null;
    readonly revision  : number;
}

export type HoverChangedListener = (snapshot: BoardHoverSnapshot) => void;

const _ZERO_PADDING: StagePadding = Object.freeze({
    left   : 0,
    right  : 0,
    top    : 0,
    bottom : 0,
});

const _EMPTY_HOVER_SNAPSHOT: BoardHoverSnapshot = Object.freeze({
    gridIndex : null,
    revision  : 0,
});

let _adapter                 : BoardCameraAdapter | null = null;
let _safeAreaInsets          : SafeAreaInsets | null = null;
let _emptySnapshot           : BoardCameraSnapshot | null = null;
let _lastPublishedSnapshot   : BoardCameraSnapshot | null = null;
let _lastReadSnapshot        : BoardCameraSnapshot | null = null;
let _lastPublishedCanvasRect : Rect2D | null = null;
let _hoverSnapshot           : BoardHoverSnapshot = _EMPTY_HOVER_SNAPSHOT;
const _listeners             = new Set<CameraChangedListener>();
const _hoverListeners        = new Set<HoverChangedListener>();

function _sanitizeNonNegative(value: number): number {
    return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function _isPositiveFinite(value: number): boolean {
    return Number.isFinite(value) && (value > 0);
}

function _isValidPoint(point: Point2D | null): point is Point2D {
    return (point != null) && Number.isFinite(point.x) && Number.isFinite(point.y);
}

function _isValidStageSize(stageSize: { width: number; height: number } | null): stageSize is { width: number; height: number } {
    return (stageSize != null)
        && _isPositiveFinite(stageSize.width)
        && _isPositiveFinite(stageSize.height);
}

function _isValidCanvasRect(rect: { left: number; top: number; width: number; height: number } | null): rect is { left: number; top: number; width: number; height: number } {
    return (rect != null)
        && Number.isFinite(rect.left)
        && Number.isFinite(rect.top)
        && _isPositiveFinite(rect.width)
        && _isPositiveFinite(rect.height);
}

function _getEmptySnapshot(): BoardCameraSnapshot {
    if (_emptySnapshot == null) {
        _emptySnapshot = Object.freeze({
            isReady       : false,
            stageWidth    : 0,
            stageHeight   : 0,
            contentScale  : 1,
            contentX      : 0,
            contentY      : 0,
            transformId   : Geometries_Constants.BoardViewTransformId.Identity,
            safeAreaStage : _ZERO_PADDING,
        });
    }
    return _emptySnapshot;
}

function _freezePadding(padding: StagePadding): StagePadding {
    return Object.freeze({
        left   : _sanitizeNonNegative(padding.left),
        right  : _sanitizeNonNegative(padding.right),
        top    : _sanitizeNonNegative(padding.top),
        bottom : _sanitizeNonNegative(padding.bottom),
    });
}

function _isPaddingEqual(a: StagePadding, b: StagePadding): boolean {
    return (a.left === b.left)
        && (a.right === b.right)
        && (a.top === b.top)
        && (a.bottom === b.bottom);
}

function _isSnapshotEqual(a: BoardCameraSnapshot, b: BoardCameraSnapshot): boolean {
    return (a.isReady === b.isReady)
        && (a.stageWidth === b.stageWidth)
        && (a.stageHeight === b.stageHeight)
        && (a.contentScale === b.contentScale)
        && (a.contentX === b.contentX)
        && (a.contentY === b.contentY)
        && (a.transformId === b.transformId)
        && _isPaddingEqual(a.safeAreaStage, b.safeAreaStage);
}

function _readCanvasRect(): Rect2D | null {
    const adapter = _adapter;
    if ((adapter == null) || (!adapter.isReady())) {
        return null;
    }
    const rect = adapter.getCanvasRect();
    if (!_isValidCanvasRect(rect)) {
        return null;
    }
    return {
        x      : rect.left,
        y      : rect.top,
        width  : rect.width,
        height : rect.height,
    };
}

function _isRectEqual(a: Rect2D | null, b: Rect2D | null): boolean {
    if (a === b) {
        return true;
    }
    if ((a == null) || (b == null)) {
        return false;
    }
    return (a.x === b.x)
        && (a.y === b.y)
        && (a.width === b.width)
        && (a.height === b.height);
}

function _computeSnapshot(): BoardCameraSnapshot {
    const adapter = _adapter;
    if ((adapter == null) || (!adapter.isReady())) {
        return _getEmptySnapshot();
    }

    const stageSize        = adapter.getStageSize();
    const canvasRect       = adapter.getCanvasRect();
    const contentTransform = adapter.getContentTransform();
    const resolvedSafeArea = resolveSafeAreaInStage(_safeAreaInsets, stageSize, canvasRect);
    const effectivePadding = resolvedSafeArea
        ?? adapter.getEffectiveStagePadding?.()
        ?? _ZERO_PADDING;

    return Object.freeze({
        isReady       : true,
        stageWidth    : stageSize != null && Number.isFinite(stageSize.width) ? Math.max(0, stageSize.width) : 0,
        stageHeight   : stageSize != null && Number.isFinite(stageSize.height) ? Math.max(0, stageSize.height) : 0,
        contentScale  : contentTransform != null && Number.isFinite(contentTransform.scale) ? contentTransform.scale : 1,
        contentX      : contentTransform != null && Number.isFinite(contentTransform.x) ? contentTransform.x : 0,
        contentY      : contentTransform != null && Number.isFinite(contentTransform.y) ? contentTransform.y : 0,
        transformId   : adapter.getBoardViewTransformId(),
        safeAreaStage : _freezePadding(effectivePadding),
    });
}

function _applySafeAreaToAdapter(adapter: BoardCameraAdapter): void {
    const insets = _safeAreaInsets;
    if (insets == null) {
        adapter.applyStagePadding(null);
        return;
    }

    const resolved = resolveSafeAreaInStage(insets, adapter.getStageSize(), adapter.getCanvasRect());
    if (resolved != null) {
        adapter.applyStagePadding(resolved);
    }
}

export function bindAdapter(adapter: BoardCameraAdapter | null): void {
    _adapter = adapter;
    if (adapter == null) {
        setHoveredGridIndex(null);
    } else if (adapter.isReady() && (_safeAreaInsets != null)) {
        _applySafeAreaToAdapter(adapter);
    }
    notifyCameraChanged();
}

export function notifyCameraChanged(): void {
    const previousSnapshot   = _lastPublishedSnapshot ?? _getEmptySnapshot();
    const previousCanvasRect = _lastPublishedCanvasRect;
    const nextSnapshot       = _computeSnapshot();
    const nextCanvasRect     = _readCanvasRect();

    if (_isSnapshotEqual(previousSnapshot, nextSnapshot) && _isRectEqual(previousCanvasRect, nextCanvasRect)) {
        return;
    }

    _lastPublishedSnapshot   = nextSnapshot;
    _lastReadSnapshot        = nextSnapshot;
    _lastPublishedCanvasRect = nextCanvasRect;

    for (const listener of Array.from(_listeners)) {
        if (_listeners.has(listener)) {
            listener(nextSnapshot);
        }
    }
}

export function getCameraSnapshot(): BoardCameraSnapshot {
    const current = _computeSnapshot();
    if ((_lastReadSnapshot != null) && _isSnapshotEqual(_lastReadSnapshot, current)) {
        return _lastReadSnapshot;
    }
    if ((_lastPublishedSnapshot != null) && _isSnapshotEqual(_lastPublishedSnapshot, current)) {
        _lastReadSnapshot = _lastPublishedSnapshot;
        return _lastPublishedSnapshot;
    }
    _lastReadSnapshot = current;
    return current;
}

export function subscribeCameraChanged(listener: CameraChangedListener): () => void {
    _listeners.add(listener);

    let isUnsubscribed = false;
    return () => {
        if (isUnsubscribed) {
            return;
        }
        isUnsubscribed = true;
        _listeners.delete(listener);
    };
}

export function getHoverSnapshot(): BoardHoverSnapshot {
    return _hoverSnapshot;
}

export function subscribeHoverChanged(listener: HoverChangedListener): () => void {
    _hoverListeners.add(listener);

    let isUnsubscribed = false;
    return () => {
        if (isUnsubscribed) {
            return;
        }
        isUnsubscribed = true;
        _hoverListeners.delete(listener);
    };
}

export function setHoveredGridIndex(
    gridIndex: AuxiliaryTypes_GridIndex.GridIndex | null,
): BoardHoverSnapshot {
    const normalized = (gridIndex != null)
        && Number.isFinite(gridIndex.getX())
        && Number.isFinite(gridIndex.getY())
        ? gridIndex
        : null;
    const prev = _hoverSnapshot.gridIndex;
    if ((prev == null) && (normalized == null)) {
        return _hoverSnapshot;
    }
    if ((prev != null) && (normalized != null) && prev.checkIsEqual(normalized)) {
        return _hoverSnapshot;
    }

    let clonedGrid: AuxiliaryTypes_GridIndex.GridIndex | null = null;
    if (normalized != null) {
        clonedGrid = new AuxiliaryTypes_GridIndex.GridIndex(normalized.getX(), normalized.getY());
        Object.freeze(clonedGrid);
    }
    const next: BoardHoverSnapshot = Object.freeze({
        gridIndex : clonedGrid,
        revision  : _hoverSnapshot.revision + 1,
    });
    _hoverSnapshot = next;

    for (const listener of Array.from(_hoverListeners)) {
        if (_hoverListeners.has(listener)) {
            listener(next);
        }
    }
    return next;
}

export function setSafeAreaInsets(insets: SafeAreaInsets | null): void {
    if (insets == null) {
        _safeAreaInsets = null;
    } else {
        _safeAreaInsets = Object.freeze({
            left   : _sanitizeNonNegative(insets.left),
            right  : _sanitizeNonNegative(insets.right),
            top    : _sanitizeNonNegative(insets.top),
            bottom : _sanitizeNonNegative(insets.bottom),
            unit   : insets.unit,
        });
    }

    if ((_adapter != null) && _adapter.isReady()) {
        _applySafeAreaToAdapter(_adapter);
    }

    notifyCameraChanged();
}

export function getSafeAreaInsets(): SafeAreaInsets | null {
    return _safeAreaInsets;
}

export function resolveSafeAreaInStage(
    insets     : SafeAreaInsets | null,
    stageSize  : { width: number; height: number } | null,
    canvasRect : { width: number; height: number } | null,
): { left: number; right: number; top: number; bottom: number } | null {
    if (insets == null) {
        return null;
    }

    const left   = _sanitizeNonNegative(insets.left);
    const right  = _sanitizeNonNegative(insets.right);
    const top    = _sanitizeNonNegative(insets.top);
    const bottom = _sanitizeNonNegative(insets.bottom);

    if (insets.unit === "stage") {
        return {
            left   : left,
            right  : right,
            top    : top,
            bottom : bottom,
        };
    }

    if ((stageSize == null) || (canvasRect == null)) {
        return null;
    }
    if ((!_isPositiveFinite(stageSize.width))
        || (!_isPositiveFinite(stageSize.height))
        || (!_isPositiveFinite(canvasRect.width))
        || (!_isPositiveFinite(canvasRect.height))
    ) {
        return null;
    }

    const scaleX = stageSize.width / canvasRect.width;
    const scaleY = stageSize.height / canvasRect.height;
    return {
        left   : left * scaleX,
        right  : right * scaleX,
        top    : top * scaleY,
        bottom : bottom * scaleY,
    };
}

export function stagePointToViewport(point: Point2D): Point2D | null {
    const adapter = _adapter;
    if ((adapter == null) || (!adapter.isReady()) || (!_isValidPoint(point))) {
        return null;
    }

    const stageSize  = adapter.getStageSize();
    const canvasRect = adapter.getCanvasRect();
    if ((!_isValidStageSize(stageSize)) || (!_isValidCanvasRect(canvasRect))) {
        return null;
    }

    return {
        x : canvasRect.left + point.x * (canvasRect.width / stageSize.width),
        y : canvasRect.top + point.y * (canvasRect.height / stageSize.height),
    };
}

export function viewportPointToStage(clientX: number, clientY: number): Point2D | null {
    const adapter = _adapter;
    if ((adapter == null) || (!adapter.isReady()) || (!Number.isFinite(clientX)) || (!Number.isFinite(clientY))) {
        return null;
    }

    const stageSize  = adapter.getStageSize();
    const canvasRect = adapter.getCanvasRect();
    if ((!_isValidStageSize(stageSize)) || (!_isValidCanvasRect(canvasRect))) {
        return null;
    }

    return {
        x : (clientX - canvasRect.left) * (stageSize.width / canvasRect.width),
        y : (clientY - canvasRect.top) * (stageSize.height / canvasRect.height),
    };
}

export function gridToStageRect(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): Rect2D | null {
    const adapter = _adapter;
    if ((adapter == null) || (!adapter.isReady())) {
        return null;
    }

    const mapSize  = adapter.getMapSize();
    const gridSize = adapter.getGridSize();
    if ((mapSize == null)
        || (!_isPositiveFinite(mapSize.getWidth()))
        || (!_isPositiveFinite(mapSize.getHeight()))
        || (!_isPositiveFinite(gridSize.width))
        || (!_isPositiveFinite(gridSize.height))
    ) {
        return null;
    }

    const transformId     = adapter.getBoardViewTransformId();
    const visualGridIndex = Geometries_Utils_BoardViewTransform.getVisualGridIndex(gridIndex, mapSize, transformId);
    const vx              = visualGridIndex.getX();
    const vy              = visualGridIndex.getY();

    const p1 = adapter.localToStagePoint({
        x : vx * gridSize.width,
        y : vy * gridSize.height,
    });
    const p2 = adapter.localToStagePoint({
        x : (vx + 1) * gridSize.width,
        y : (vy + 1) * gridSize.height,
    });
    if ((!_isValidPoint(p1)) || (!_isValidPoint(p2))) {
        return null;
    }

    const minX = Math.min(p1.x, p2.x);
    const minY = Math.min(p1.y, p2.y);
    const maxX = Math.max(p1.x, p2.x);
    const maxY = Math.max(p1.y, p2.y);
    return {
        x      : minX,
        y      : minY,
        width  : maxX - minX,
        height : maxY - minY,
    };
}

export function gridToViewportRect(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): Rect2D | null {
    const stageRect = gridToStageRect(gridIndex);
    if (stageRect == null) {
        return null;
    }

    const p1 = stagePointToViewport({
        x : stageRect.x,
        y : stageRect.y,
    });
    const p2 = stagePointToViewport({
        x : stageRect.x + stageRect.width,
        y : stageRect.y + stageRect.height,
    });
    if ((p1 == null) || (p2 == null)) {
        return null;
    }

    const minX = Math.min(p1.x, p2.x);
    const minY = Math.min(p1.y, p2.y);
    const maxX = Math.max(p1.x, p2.x);
    const maxY = Math.max(p1.y, p2.y);
    return {
        x      : minX,
        y      : minY,
        width  : maxX - minX,
        height : maxY - minY,
    };
}

export function stagePointToGrid(
    stageX : number,
    stageY : number,
): AuxiliaryTypes_GridIndex.GridIndex | null {
    const adapter = _adapter;
    if ((adapter == null) || (!adapter.isReady()) || (!Number.isFinite(stageX)) || (!Number.isFinite(stageY))) {
        return null;
    }

    const mapSize  = adapter.getMapSize();
    const gridSize = adapter.getGridSize();
    if ((mapSize == null)
        || (!_isPositiveFinite(mapSize.getWidth()))
        || (!_isPositiveFinite(mapSize.getHeight()))
        || (!_isPositiveFinite(gridSize.width))
        || (!_isPositiveFinite(gridSize.height))
    ) {
        return null;
    }

    const localPoint = adapter.stageToLocalPoint({ x : stageX, y : stageY });
    if (!_isValidPoint(localPoint)) {
        return null;
    }

    const vx            = Math.floor(localPoint.x / gridSize.width);
    const vy            = Math.floor(localPoint.y / gridSize.height);
    const transformId   = adapter.getBoardViewTransformId();
    const visualMapSize = Geometries_Utils_BoardViewTransform.getVisualMapSize(mapSize, transformId);
    if ((vx < 0) || (vy < 0) || (vx >= visualMapSize.getWidth()) || (vy >= visualMapSize.getHeight())) {
        return null;
    }

    return Geometries_Utils_BoardViewTransform.getLogicalGridIndex(
        new AuxiliaryTypes_GridIndex.GridIndex(vx, vy),
        mapSize,
        transformId,
    );
}

export function viewportToGrid(clientX: number, clientY: number): AuxiliaryTypes_GridIndex.GridIndex | null {
    const stagePoint = viewportPointToStage(clientX, clientY);
    if (stagePoint == null) {
        return null;
    }
    return stagePointToGrid(stagePoint.x, stagePoint.y);
}

export function focusGrid(
    gridIndex : AuxiliaryTypes_GridIndex.GridIndex,
    mode      : "center" | "centralArea" = "centralArea",
): void {
    const adapter = _adapter;
    if ((adapter == null) || (!adapter.isReady())) {
        return;
    }
    adapter.focusGrid(gridIndex, mode);
    notifyCameraChanged();
}

export function zoomAtStagePoint(stageX: number, stageY: number, isZoomIn: boolean): void {
    const adapter = _adapter;
    if ((adapter == null) || (!adapter.isReady())) {
        return;
    }
    adapter.zoomAtStagePoint(stageX, stageY, isZoomIn);
    notifyCameraChanged();
}

export function setBoardViewTransform(transformId: Geometries_Constants.BoardViewTransformId): boolean {
    const adapter = _adapter;
    if ((adapter == null) || (!adapter.isReady())) {
        return false;
    }
    const changed = adapter.setBoardViewTransform(transformId);
    if (changed) {
        notifyCameraChanged();
    }
    return changed;
}

export function rotateClockwise90(): boolean {
    const adapter = _adapter;
    if ((adapter == null) || (!adapter.isReady())) {
        return false;
    }
    const changed = adapter.rotateClockwise90();
    if (changed) {
        notifyCameraChanged();
    }
    return changed;
}

export function rotateCounterClockwise90(): boolean {
    const adapter = _adapter;
    if ((adapter == null) || (!adapter.isReady())) {
        return false;
    }
    const changed = adapter.rotateCounterClockwise90();
    if (changed) {
        notifyCameraChanged();
    }
    return changed;
}

export function flipHorizontal(): boolean {
    const adapter = _adapter;
    if ((adapter == null) || (!adapter.isReady())) {
        return false;
    }
    const changed = adapter.flipHorizontal();
    if (changed) {
        notifyCameraChanged();
    }
    return changed;
}

export function flipVertical(): boolean {
    const adapter = _adapter;
    if ((adapter == null) || (!adapter.isReady())) {
        return false;
    }
    const changed = adapter.flipVertical();
    if (changed) {
        notifyCameraChanged();
    }
    return changed;
}

export function resetBoardViewTransform(): boolean {
    const adapter = _adapter;
    if ((adapter == null) || (!adapter.isReady())) {
        return false;
    }
    const changed = adapter.resetBoardViewTransform();
    if (changed) {
        notifyCameraChanged();
    }
    return changed;
}

export function resetForTest(): void {
    _adapter                 = null;
    _safeAreaInsets          = null;
    _emptySnapshot           = null;
    _lastPublishedSnapshot   = null;
    _lastReadSnapshot        = null;
    _lastPublishedCanvasRect = null;
    _hoverSnapshot           = _EMPTY_HOVER_SNAPSHOT;
    _listeners.clear();
    _hoverListeners.clear();
}
