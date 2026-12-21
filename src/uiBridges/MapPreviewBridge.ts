import {
    type AuxiliaryTypes_AuxiliaryTypes,
    type GameConfigs_GameConfig,
    Geometries_Constants,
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

export interface MapPreviewOpenOptions {
    readonly source       : MapPreviewSource;
    readonly transformId? : Geometries_Constants.BoardViewTransformId;
    readonly paddings?    : MapPreviewPaddings;
}

export interface MapPreviewSnapshot {
    readonly isOpen      : boolean;
    readonly isReady     : boolean;
    readonly transformId : Geometries_Constants.BoardViewTransformId;
    readonly revision    : number;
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
    getSnapshot              : () => MapPreviewSnapshot;
    subscribe                : (listener: MapPreviewListener) => () => void;
}

let _adapter                 : MapPreviewAdapter | null = null;
let _unsubscribeFromAdapter  : (() => void) | null = null;
let _closedSnapshot          : MapPreviewSnapshot | null = null;
let _lastSnapshot            : MapPreviewSnapshot | null = null;
const _listeners             = new Set<MapPreviewListener>();

function _getClosedSnapshot(): MapPreviewSnapshot {
    if (_closedSnapshot == null) {
        _closedSnapshot = Object.freeze({
            isOpen      : false,
            isReady     : false,
            transformId : Geometries_Constants.BoardViewTransformId.Identity,
            revision    : 0,
        });
    }
    return _closedSnapshot;
}

function _freezeSnapshot(snapshot: MapPreviewSnapshot): MapPreviewSnapshot {
    return Object.freeze({
        isOpen      : snapshot.isOpen,
        isReady     : snapshot.isReady,
        transformId : snapshot.transformId,
        revision    : snapshot.revision,
    });
}

function _isSnapshotEqual(a: MapPreviewSnapshot, b: MapPreviewSnapshot): boolean {
    return (a.isOpen === b.isOpen)
        && (a.isReady === b.isReady)
        && (a.transformId === b.transformId)
        && (a.revision === b.revision);
}

function _publishSnapshot(snapshot: MapPreviewSnapshot): void {
    const frozen   = _freezeSnapshot(snapshot);
    const previous = _lastSnapshot ?? _getClosedSnapshot();
    if (_isSnapshotEqual(previous, frozen)) {
        return;
    }

    _lastSnapshot = frozen;
    for (const listener of Array.from(_listeners)) {
        if (_listeners.has(listener)) {
            listener(frozen);
        }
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
    _publishSnapshot(adapter.getSnapshot());
}

export function open(options: MapPreviewOpenOptions): Promise<void> {
    if (_adapter == null) {
        return Promise.resolve();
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
    const current  = _adapter.getSnapshot();
    const previous = _lastSnapshot ?? _getClosedSnapshot();
    if (_isSnapshotEqual(previous, current)) {
        return previous;
    }
    return _freezeSnapshot(current);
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

    _adapter        = null;
    _closedSnapshot = null;
    _lastSnapshot   = null;
    _listeners.clear();
}
