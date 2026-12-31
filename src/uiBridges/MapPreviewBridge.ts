import {
    type AuxiliaryTypes_AuxiliaryTypes,
    type GameConfigs_GameConfig,
    Geometries_Constants,
    UiBridges_BoardCameraBridge,
    UiBridges_BoardViewFactory,
} from "../internal.ts";
import type { MapRawData } from "../proto/schema/CommonProto/Map/MapRawData.ts";
import type { SerialPlayer } from "../proto/schema/CommonProto/WarSerialization/SerialPlayer.ts";
import type { SerialWar } from "../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

export type MapPreviewSource =
    | {
        readonly kind               : "mapData";
        readonly mapRawData         : MapRawData;
        readonly gameConfig         : GameConfigs_GameConfig.GameConfig;
        readonly overridingPlayers? : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
    }
    | {
        readonly kind               : "warData";
        readonly warData            : SerialWar;
        readonly showInitialWarData : boolean;
        readonly overridingPlayers? : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
    };

export interface MapPreviewPaddings {
    readonly left   : number;
    readonly right  : number;
    readonly top    : number;
    readonly bottom : number;
}

export interface MapPreviewBackdropOptions {
    readonly enabled? : boolean;
    readonly color?   : number;
    readonly alpha?   : number;
}

export interface MapPreviewOpenOptions {
    readonly source          : MapPreviewSource;
    readonly transformId?    : Geometries_Constants.BoardViewTransformId;
    readonly paddings?       : MapPreviewPaddings;
    readonly safeAreaInsets? : UiBridges_BoardCameraBridge.SafeAreaInsets | null;
    readonly backdrop?       : MapPreviewBackdropOptions | null;
}

export interface MapPreviewSnapshot {
    readonly isOpen          : boolean;
    readonly isReady         : boolean;
    readonly transformId     : Geometries_Constants.BoardViewTransformId;
    readonly safeAreaStage   : UiBridges_BoardCameraBridge.StagePadding;
    readonly backdropEnabled : boolean;
    readonly revision        : number;
}

export type MapPreviewListener = (snapshot: MapPreviewSnapshot) => void;

export interface MapPreviewAdapter {
    open                     : (options: MapPreviewOpenOptions) => Promise<void>;
    close                    : () => void;
    setBoardViewTransform    : (transformId: Geometries_Constants.BoardViewTransformId) => boolean;
    rotateClockwise90        : () => boolean;
    rotateCounterClockwise90 : () => boolean;
    flipHorizontal           : () => boolean;
    flipVertical             : () => boolean;
    resetTransform           : () => boolean;
    applyStagePadding        : (padding: UiBridges_BoardCameraBridge.StagePadding) => void;
    getStageSize?            : () => { width: number; height: number } | null;
    getCanvasRect?           : () => { width: number; height: number } | null;
    onSafeAreaInsetsChanged? : () => void;
    getSnapshot              : () => MapPreviewSnapshot;
    subscribe                : (listener: MapPreviewListener) => () => void;
}

const _ZERO_PADDING: UiBridges_BoardCameraBridge.StagePadding = Object.freeze({
    left   : 0,
    right  : 0,
    top    : 0,
    bottom : 0,
});

let _adapter                : MapPreviewAdapter | null = null;
let _unsubscribeFromAdapter : (() => void) | null = null;
let _safeAreaInsets         : UiBridges_BoardCameraBridge.SafeAreaInsets | null = null;
let _closedSnapshot         : MapPreviewSnapshot | null = null;
let _lastSnapshot           : MapPreviewSnapshot | null = null;
let _lastReadSnapshot       : MapPreviewSnapshot | null = null;
const _listeners            = new Set<MapPreviewListener>();

function _sanitizeNonNegative(value: number): number {
    return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function _isPaddingEqual(a: UiBridges_BoardCameraBridge.StagePadding, b: UiBridges_BoardCameraBridge.StagePadding): boolean {
    return (a.left === b.left)
        && (a.right === b.right)
        && (a.top === b.top)
        && (a.bottom === b.bottom);
}

function _freezePadding(padding: UiBridges_BoardCameraBridge.StagePadding | null | undefined): UiBridges_BoardCameraBridge.StagePadding {
    if (padding == null) {
        return _ZERO_PADDING;
    }
    const left   = _sanitizeNonNegative(padding.left);
    const right  = _sanitizeNonNegative(padding.right);
    const top    = _sanitizeNonNegative(padding.top);
    const bottom = _sanitizeNonNegative(padding.bottom);
    if ((left === 0) && (right === 0) && (top === 0) && (bottom === 0)) {
        return _ZERO_PADDING;
    }
    return Object.freeze({
        left   : left,
        right  : right,
        top    : top,
        bottom : bottom,
    });
}

function _getClosedSnapshot(): MapPreviewSnapshot {
    if (_closedSnapshot == null) {
        _closedSnapshot = Object.freeze({
            isOpen          : false,
            isReady         : false,
            transformId     : Geometries_Constants.BoardViewTransformId.Identity,
            safeAreaStage   : _ZERO_PADDING,
            backdropEnabled : false,
            revision        : 0,
        });
    }
    return _closedSnapshot;
}

function _freezeSnapshot(snapshot: MapPreviewSnapshot, previousPadding?: UiBridges_BoardCameraBridge.StagePadding): MapPreviewSnapshot {
    const frozenPadding = _freezePadding(snapshot.safeAreaStage);
    const safeAreaStage = (previousPadding != null) && _isPaddingEqual(previousPadding, frozenPadding)
        ? previousPadding
        : frozenPadding;
    return Object.freeze({
        isOpen          : snapshot.isOpen,
        isReady         : snapshot.isReady,
        transformId     : snapshot.transformId,
        safeAreaStage   : safeAreaStage,
        backdropEnabled : Boolean(snapshot.backdropEnabled),
        revision        : snapshot.revision,
    });
}

function _isSnapshotEqual(a: MapPreviewSnapshot, b: MapPreviewSnapshot): boolean {
    return (a.isOpen === b.isOpen)
        && (a.isReady === b.isReady)
        && (a.transformId === b.transformId)
        && _isPaddingEqual(a.safeAreaStage, b.safeAreaStage)
        && (a.backdropEnabled === b.backdropEnabled)
        && (a.revision === b.revision);
}

function _publishSnapshot(snapshot: MapPreviewSnapshot): void {
    const previous = _lastSnapshot ?? _getClosedSnapshot();
    const frozen   = _freezeSnapshot(snapshot, previous.safeAreaStage);
    if (_isSnapshotEqual(previous, frozen)) {
        return;
    }

    _lastSnapshot     = frozen;
    _lastReadSnapshot = frozen;
    for (const listener of Array.from(_listeners)) {
        if (_listeners.has(listener)) {
            listener(frozen);
        }
    }
}

function _notifyAdapterSafeAreaChanged(adapter: MapPreviewAdapter, onlyWhenOpen: boolean): void {
    if (adapter.onSafeAreaInsetsChanged != null) {
        adapter.onSafeAreaInsetsChanged();
        return;
    }
    if (onlyWhenOpen && (!adapter.getSnapshot().isOpen)) {
        return;
    }
    if (_safeAreaInsets == null) {
        adapter.applyStagePadding(_ZERO_PADDING);
        return;
    }
    const resolved = UiBridges_BoardCameraBridge.resolveSafeAreaInStage(
        _safeAreaInsets,
        adapter.getStageSize?.() ?? null,
        adapter.getCanvasRect?.() ?? null,
    );
    if (resolved != null) {
        adapter.applyStagePadding(_freezePadding(resolved));
    }
}

export function bindAdapter(adapter: MapPreviewAdapter | null): void {
    const previousUnsub = _unsubscribeFromAdapter;
    _unsubscribeFromAdapter = null;
    previousUnsub?.();

    _adapter = adapter;
    if (adapter == null) {
        _publishSnapshot(_getClosedSnapshot());
        return;
    }

    _unsubscribeFromAdapter = adapter.subscribe(snapshot => {
        if (_adapter === adapter) {
            _publishSnapshot(snapshot);
        }
    });
    if (_safeAreaInsets != null) {
        _notifyAdapterSafeAreaChanged(adapter, true);
    }
    _publishSnapshot(adapter.getSnapshot());
}

export function setSafeAreaInsets(insets: UiBridges_BoardCameraBridge.SafeAreaInsets | null): void {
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

    if (_adapter != null) {
        _notifyAdapterSafeAreaChanged(_adapter, false);
    }
}

export function getSafeAreaInsets(): UiBridges_BoardCameraBridge.SafeAreaInsets | null {
    return _safeAreaInsets;
}

export async function open(options: MapPreviewOpenOptions): Promise<void> {
    if (_adapter == null) {
        await UiBridges_BoardViewFactory.ensureBoardLoaded();
    }
    if (_adapter == null) {
        return;
    }
    return _adapter.open(options);
}

export function close(): void {
    _adapter?.close();
}

export function setBoardViewTransform(transformId: Geometries_Constants.BoardViewTransformId): boolean {
    return _adapter?.setBoardViewTransform(transformId) ?? false;
}

export function rotateClockwise90(): boolean {
    return _adapter?.rotateClockwise90() ?? false;
}

export function rotateCounterClockwise90(): boolean {
    return _adapter?.rotateCounterClockwise90() ?? false;
}

export function flipHorizontal(): boolean {
    return _adapter?.flipHorizontal() ?? false;
}

export function flipVertical(): boolean {
    return _adapter?.flipVertical() ?? false;
}

export function resetTransform(): boolean {
    return _adapter?.resetTransform() ?? false;
}

export function getSnapshot(): MapPreviewSnapshot {
    if (_adapter == null) {
        return _lastSnapshot ?? _getClosedSnapshot();
    }
    const current   = _adapter.getSnapshot();
    const published = _lastSnapshot ?? _getClosedSnapshot();
    if (published === current) {
        return published;
    }
    const frozen = _freezeSnapshot(current, published.safeAreaStage);
    if (_isSnapshotEqual(published, frozen)) {
        return published;
    }
    if ((_lastReadSnapshot != null) && _isSnapshotEqual(_lastReadSnapshot, frozen)) {
        return _lastReadSnapshot;
    }
    _lastReadSnapshot = frozen;
    return frozen;
}

export function subscribe(listener: MapPreviewListener): () => void {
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

export function resetForTest(): void {
    const previousUnsub = _unsubscribeFromAdapter;
    _unsubscribeFromAdapter = null;
    previousUnsub?.();

    _adapter          = null;
    _safeAreaInsets   = null;
    _closedSnapshot   = null;
    _lastSnapshot     = null;
    _lastReadSnapshot = null;
    _listeners.clear();
}
