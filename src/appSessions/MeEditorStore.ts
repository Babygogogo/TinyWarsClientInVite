import {
    AppSessions_ActiveWarStore,
    AuxiliaryTypes_ExternalStore,
    Geometries_Constants,
    LocalData_Storage,
    MapEditors_Constants,
    Notifications_Dispatcher,
    UiBridges_BoardCameraBridge,
    type AppSessions_NavigationTypes,
    type AuxiliaryTypes_GridIndex,
    type MapEditor_Models_MeWar,
    type Notifications_Mapping,
    type Notifications_Types,
} from "../internal.ts";

export const MAX_RECENT_BRUSH_COUNT = 30;

export type MeRecentBrushEntry =
    | { readonly kind : "tileBase";       readonly baseType : number;       readonly shapeId : number }
    | { readonly kind : "tileDecoration"; readonly decorationType : number; readonly shapeId : number }
    | { readonly kind : "tileObject";     readonly objectType : number;     readonly shapeId : number; readonly playerIndex : number }
    | { readonly kind : "unit";           readonly unitType : number;       readonly playerIndex : number };

export interface MeGridLocationInfo {
    readonly x           : number;
    readonly y           : number;
    readonly locationIds : readonly number[];
}

export interface MeEditorSnapshot {
    readonly isActive             : boolean;
    readonly isReviewingMap       : boolean;
    readonly isMapModified        : boolean;
    readonly drawerMode           : MapEditors_Constants.DrawerMode;
    readonly activeBrush          : MeRecentBrushEntry | null;
    readonly recentBrushes        : readonly MeRecentBrushEntry[];
    readonly canUndo              : boolean;
    readonly canRedo              : boolean;
    readonly hasPasteTile         : boolean;
    readonly hasPasteUnit         : boolean;
    readonly symmetricalDrawType  : Geometries_Constants.SymmetryTypeId;
    readonly isRealTimeAdjust     : boolean;
    readonly showAutoAdjustToggle : boolean;
    readonly cursorLocation       : MeGridLocationInfo | null;
    readonly hoverLocation        : MeGridLocationInfo | null;
    readonly revision             : number;
}

export type MeEditorListener = AuxiliaryTypes_ExternalStore.StoreListener<MeEditorSnapshot>;
export type MeEditorSelectorListener<S> = AuxiliaryTypes_ExternalStore.SelectorListener<S>;

const _EMPTY_RECENT_BRUSHES: readonly MeRecentBrushEntry[] = Object.freeze([]);
const _EMPTY_LOCATION_IDS: readonly number[] = Object.freeze([]);

const _INITIAL_SNAPSHOT: MeEditorSnapshot = Object.freeze({
    isActive             : false,
    isReviewingMap       : false,
    isMapModified        : false,
    drawerMode           : MapEditors_Constants.DrawerMode.Preview,
    activeBrush          : null,
    recentBrushes        : _EMPTY_RECENT_BRUSHES,
    canUndo              : false,
    canRedo              : false,
    hasPasteTile         : false,
    hasPasteUnit         : false,
    symmetricalDrawType  : Geometries_Constants.SymmetryTypeId.None,
    isRealTimeAdjust     : true,
    showAutoAdjustToggle : false,
    cursorLocation       : null,
    hoverLocation        : null,
    revision             : 0,
});

const _store = AuxiliaryTypes_ExternalStore.createExternalStore<MeEditorSnapshot>(_INITIAL_SNAPSHOT);

let _uninstall           : (() => void) | null = null;
let _activeWar           : MapEditor_Models_MeWar.MeWar | null = null;
let _detachWarListeners  : (() => void) | null = null;

function _isSameBrush(a: MeRecentBrushEntry | null, b: MeRecentBrushEntry | null): boolean {
    if (a === b) {
        return true;
    }
    if ((a == null) || (b == null) || (a.kind !== b.kind)) {
        return false;
    }
    if (a.kind === "tileBase" && b.kind === "tileBase") {
        return (a.baseType === b.baseType) && (a.shapeId === b.shapeId);
    }
    if (a.kind === "tileDecoration" && b.kind === "tileDecoration") {
        return (a.decorationType === b.decorationType) && (a.shapeId === b.shapeId);
    }
    if (a.kind === "tileObject" && b.kind === "tileObject") {
        return (a.objectType === b.objectType)
            && (a.shapeId === b.shapeId)
            && (a.playerIndex === b.playerIndex);
    }
    if (a.kind === "unit" && b.kind === "unit") {
        return (a.unitType === b.unitType) && (a.playerIndex === b.playerIndex);
    }
    return false;
}

function _isSameLocationInfo(a: MeGridLocationInfo | null, b: MeGridLocationInfo | null): boolean {
    if (a === b) {
        return true;
    }
    if ((a == null) || (b == null)) {
        return false;
    }
    if ((a.x !== b.x) || (a.y !== b.y) || (a.locationIds.length !== b.locationIds.length)) {
        return false;
    }
    for (let i = 0; i < a.locationIds.length; ++i) {
        if (a.locationIds[i] !== b.locationIds[i]) {
            return false;
        }
    }
    return true;
}

function _isSameSnapshotFields(a: MeEditorSnapshot, b: MeEditorSnapshot): boolean {
    return (a.isActive === b.isActive)
        && (a.isReviewingMap === b.isReviewingMap)
        && (a.isMapModified === b.isMapModified)
        && (a.drawerMode === b.drawerMode)
        && (a.activeBrush === b.activeBrush)
        && (a.recentBrushes === b.recentBrushes)
        && (a.canUndo === b.canUndo)
        && (a.canRedo === b.canRedo)
        && (a.hasPasteTile === b.hasPasteTile)
        && (a.hasPasteUnit === b.hasPasteUnit)
        && (a.symmetricalDrawType === b.symmetricalDrawType)
        && (a.isRealTimeAdjust === b.isRealTimeAdjust)
        && (a.showAutoAdjustToggle === b.showAutoAdjustToggle)
        && (a.cursorLocation === b.cursorLocation)
        && (a.hoverLocation === b.hoverLocation);
}

function _extractActiveBrush(war: MapEditor_Models_MeWar.MeWar): MeRecentBrushEntry | null {
    const drawer = war.getDrawer();
    const mode   = drawer.getMode();
    if (mode === MapEditors_Constants.DrawerMode.DrawTileBase) {
        const data = drawer.getDrawTargetTileBaseData();
        if (data == null) {
            return null;
        }
        return Object.freeze({
            kind     : "tileBase",
            baseType : data.baseType,
            shapeId  : data.shapeId,
        });
    }
    if (mode === MapEditors_Constants.DrawerMode.DrawTileDecoration) {
        const data = drawer.getDrawTargetTileDecorationData();
        if (data == null) {
            return null;
        }
        return Object.freeze({
            kind           : "tileDecoration",
            decorationType : data.decorationType,
            shapeId        : data.shapeId,
        });
    }
    if (mode === MapEditors_Constants.DrawerMode.DrawTileObject) {
        const data = drawer.getDrawTargetTileObjectData();
        if (data == null) {
            return null;
        }
        return Object.freeze({
            kind        : "tileObject",
            objectType  : data.objectType,
            shapeId     : data.shapeId,
            playerIndex : data.playerIndex,
        });
    }
    if (mode === MapEditors_Constants.DrawerMode.DrawUnit) {
        const unit = drawer.getDrawTargetUnit();
        if (unit == null) {
            return null;
        }
        return Object.freeze({
            kind        : "unit",
            unitType    : unit.getUnitTypeId(),
            playerIndex : unit.getPlayerIndex(),
        });
    }
    return null;
}

function _pushRecentBrush(
    prevList : readonly MeRecentBrushEntry[],
    entry    : MeRecentBrushEntry | null,
): readonly MeRecentBrushEntry[] {
    if (entry == null) {
        return prevList;
    }
    if ((prevList.length > 0) && _isSameBrush(prevList[0], entry)) {
        return prevList;
    }

    const filtered = prevList.filter(item => !_isSameBrush(item, entry));
    filtered.unshift(entry);
    if (filtered.length > MAX_RECENT_BRUSH_COUNT) {
        filtered.length = MAX_RECENT_BRUSH_COUNT;
    }
    return Object.freeze(filtered);
}

function _readGridLocationInfo(
    war       : MapEditor_Models_MeWar.MeWar,
    gridIndex : AuxiliaryTypes_GridIndex.GridIndex | null | undefined,
): MeGridLocationInfo | null {
    if (gridIndex == null) {
        return null;
    }
    const tileMap = war.getTileMap();
    if (!gridIndex.checkIsInsideMap(tileMap.getMapSize())) {
        return null;
    }

    const rawLocationIds = tileMap.getTile(gridIndex).getLocationIdList(true);
    return Object.freeze({
        x           : gridIndex.getX(),
        y           : gridIndex.getY(),
        locationIds : rawLocationIds.length > 0 ? Object.freeze(rawLocationIds.slice()) : _EMPTY_LOCATION_IDS,
    });
}

function _commitNext(updater: (prev: MeEditorSnapshot) => MeEditorSnapshot): void {
    _store.update(prev => {
        const next = updater(prev);
        if ((next === prev) || _isSameSnapshotFields(prev, next)) {
            return prev;
        }
        return Object.freeze({
            ...next,
            revision : prev.revision + 1,
        });
    });
}

function _isForeignWarEvent(data: { war : MapEditor_Models_MeWar.MeWar } | undefined): boolean {
    return (_activeWar == null) || (data == null) || (data.war !== _activeWar);
}

function _onNotifyMeDrawerModeChanged(): void {
    const war = _activeWar;
    if (war == null) {
        return;
    }

    const drawer = war.getDrawer();
    const rawBrush = _extractActiveBrush(war);
    _commitNext(prev => {
        const activeBrush   = _isSameBrush(prev.activeBrush, rawBrush) ? prev.activeBrush : rawBrush;
        const recentBrushes = _pushRecentBrush(prev.recentBrushes, activeBrush);
        return {
            ...prev,
            drawerMode    : drawer.getMode(),
            activeBrush   : activeBrush,
            recentBrushes : recentBrushes,
        };
    });
}

function _onNotifyMeDrawerCheckpointChanged(data: Notifications_Mapping.Mapping["MeDrawerCheckpointChanged"]): void {
    if (_isForeignWarEvent(data)) {
        return;
    }
    const war = _activeWar!;
    const drawer = war.getDrawer();
    const nextCursor = _readGridLocationInfo(war, war.getCursor()?.getGridIndex());
    const nextHover  = _readGridLocationInfo(war, UiBridges_BoardCameraBridge.getHoverSnapshot().gridIndex);

    _commitNext(prev => ({
        ...prev,
        canUndo        : drawer.checkCanUndo(),
        canRedo        : drawer.checkCanRedo(),
        cursorLocation : _isSameLocationInfo(prev.cursorLocation, nextCursor) ? prev.cursorLocation : nextCursor,
        hoverLocation  : _isSameLocationInfo(prev.hoverLocation, nextHover) ? prev.hoverLocation : nextHover,
    }));
}

function _onNotifyMeDrawerPasteDataChanged(data: Notifications_Mapping.Mapping["MeDrawerPasteDataChanged"]): void {
    if (_isForeignWarEvent(data)) {
        return;
    }
    const drawer = _activeWar!.getDrawer();
    _commitNext(prev => ({
        ...prev,
        hasPasteTile : drawer.getDataForPasteTile() != null,
        hasPasteUnit : (drawer.getDataForPasteUnit()?.length ?? 0) > 0,
    }));
}

function _onNotifyMeDrawerSymmetryChanged(data: Notifications_Mapping.Mapping["MeDrawerSymmetryChanged"]): void {
    if (_isForeignWarEvent(data)) {
        return;
    }
    const drawer = _activeWar!.getDrawer();
    _commitNext(prev => ({
        ...prev,
        symmetricalDrawType : drawer.getSymmetricalDrawType(),
    }));
}

function _onNotifyMeMapModifiedChanged(data: Notifications_Mapping.Mapping["MeMapModifiedChanged"]): void {
    if (_isForeignWarEvent(data)) {
        return;
    }
    _commitNext(prev => ({
        ...prev,
        isMapModified : data.isModified,
    }));
}

function _onNotifyMeRealTimeAdjustChanged(): void {
    const war = _activeWar;
    if (war == null) {
        return;
    }
    const drawer = war.getDrawer();
    _commitNext(prev => ({
        ...prev,
        isRealTimeAdjust : drawer.getIsRealTimeAdjust(),
    }));
}

function _onNotifyMeAutoAdjustToggleVisibilityChanged(): void {
    if (_activeWar == null) {
        return;
    }
    _commitNext(prev => ({
        ...prev,
        showAutoAdjustToggle : LocalData_Storage.getShowMapEditorAutoAdjustToggle(),
    }));
}

function _onNotifyBwCursorGridIndexChanged(data: Notifications_Mapping.Mapping["BwCursorGridIndexChanged"]): void {
    const war = _activeWar;
    if ((war == null) || ((data != null) && (data.cursor !== war.getCursor()))) {
        return;
    }
    const nextCursor = _readGridLocationInfo(war, war.getCursor()?.getGridIndex());
    _commitNext(prev => ({
        ...prev,
        cursorLocation : _isSameLocationInfo(prev.cursorLocation, nextCursor) ? prev.cursorLocation : nextCursor,
    }));
}

function _onNotifyMapLocationsChanged(): void {
    const war = _activeWar;
    if (war == null) {
        return;
    }
    const nextCursor = _readGridLocationInfo(war, war.getCursor()?.getGridIndex());
    const nextHover  = _readGridLocationInfo(war, UiBridges_BoardCameraBridge.getHoverSnapshot().gridIndex);
    _commitNext(prev => ({
        ...prev,
        cursorLocation : _isSameLocationInfo(prev.cursorLocation, nextCursor) ? prev.cursorLocation : nextCursor,
        hoverLocation  : _isSameLocationInfo(prev.hoverLocation, nextHover) ? prev.hoverLocation : nextHover,
    }));
}

function _onHoverChanged(): void {
    const war = _activeWar;
    if (war == null) {
        return;
    }
    const nextHover = _readGridLocationInfo(war, UiBridges_BoardCameraBridge.getHoverSnapshot().gridIndex);
    _commitNext(prev => ({
        ...prev,
        hoverLocation : _isSameLocationInfo(prev.hoverLocation, nextHover) ? prev.hoverLocation : nextHover,
    }));
}

const _WAR_NOTIFY_EVENTS: Notifications_Types.Listener[] = [
    { type : "MeDrawerModeChanged",                 callback : _onNotifyMeDrawerModeChanged },
    { type : "MeDrawerCheckpointChanged",           callback : _onNotifyMeDrawerCheckpointChanged },
    { type : "MeDrawerPasteDataChanged",            callback : _onNotifyMeDrawerPasteDataChanged },
    { type : "MeDrawerSymmetryChanged",             callback : _onNotifyMeDrawerSymmetryChanged },
    { type : "MeMapModifiedChanged",                callback : _onNotifyMeMapModifiedChanged },
    { type : "MeRealTimeAdjustChanged",             callback : _onNotifyMeRealTimeAdjustChanged },
    { type : "MeAutoAdjustToggleVisibilityChanged", callback : _onNotifyMeAutoAdjustToggleVisibilityChanged },
    { type : "BwCursorGridIndexChanged",            callback : _onNotifyBwCursorGridIndexChanged },
    { type : "BwTileHasLocationIdSet",              callback : _onNotifyMapLocationsChanged },
    { type : "MeMapCleared",                        callback : _onNotifyMapLocationsChanged },
    { type : "MeMapSizeChanged",                    callback : _onNotifyMapLocationsChanged },
];

function _clearActiveWar(): void {
    const detach = _detachWarListeners;
    _detachWarListeners = null;
    _activeWar = null;
    detach?.();
}

function _syncActiveWar(entry: AppSessions_NavigationTypes.ActiveWarEntry | null): void {
    const nextWar = entry?.kind === "MapEditorWar" ? entry.war : null;
    if (nextWar === _activeWar) {
        return;
    }

    _clearActiveWar();
    if (nextWar == null) {
        _commitNext(prev => {
            if (!prev.isActive) {
                return prev;
            }
            return {
                ..._INITIAL_SNAPSHOT,
                revision : prev.revision,
            };
        });
        return;
    }

    _activeWar = nextWar;
    const removeNotifyListeners = Notifications_Dispatcher.addEventListeners(_WAR_NOTIFY_EVENTS, null);
    const removeHoverListener   = UiBridges_BoardCameraBridge.subscribeHoverChanged(_onHoverChanged);
    _detachWarListeners = () => {
        removeNotifyListeners();
        removeHoverListener();
    };

    const drawer        = nextWar.getDrawer();
    const activeBrush   = _extractActiveBrush(nextWar);
    const recentBrushes = _pushRecentBrush(_EMPTY_RECENT_BRUSHES, activeBrush);
    const cursorLoc     = _readGridLocationInfo(nextWar, nextWar.getCursor()?.getGridIndex());
    const hoverLoc      = _readGridLocationInfo(nextWar, UiBridges_BoardCameraBridge.getHoverSnapshot().gridIndex);

    _commitNext(prev => ({
        isActive             : true,
        isReviewingMap       : nextWar.getIsReviewingMap(),
        isMapModified        : nextWar.getIsMapModified(),
        drawerMode           : drawer.getMode(),
        activeBrush          : activeBrush,
        recentBrushes        : recentBrushes,
        canUndo              : drawer.checkCanUndo(),
        canRedo              : drawer.checkCanRedo(),
        hasPasteTile         : drawer.getDataForPasteTile() != null,
        hasPasteUnit         : (drawer.getDataForPasteUnit()?.length ?? 0) > 0,
        symmetricalDrawType  : drawer.getSymmetricalDrawType(),
        isRealTimeAdjust     : drawer.getIsRealTimeAdjust(),
        showAutoAdjustToggle : LocalData_Storage.getShowMapEditorAutoAdjustToggle(),
        cursorLocation       : cursorLoc,
        hoverLocation        : hoverLoc,
        revision             : prev.revision,
    }));
}

export function install(): () => void {
    if (_uninstall != null) {
        return _uninstall;
    }

    const removeActiveWarListener = AppSessions_ActiveWarStore.subscribe(snapshot => {
        _syncActiveWar(snapshot.activeWar);
    });
    const uninstall = () => {
        if (_uninstall !== uninstall) {
            return;
        }
        _uninstall = null;
        removeActiveWarListener();
        _clearActiveWar();
    };
    _uninstall = uninstall;

    _syncActiveWar(AppSessions_ActiveWarStore.getActiveWar());
    return uninstall;
}

export function isInstalled(): boolean {
    return _uninstall != null;
}

export function getSnapshot(): MeEditorSnapshot {
    return _store.getSnapshot();
}

export function subscribe(listener: MeEditorListener): () => void {
    return _store.subscribe(listener);
}

export function subscribeSelector<S>(
    selector : (snapshot: MeEditorSnapshot) => S,
    listener : MeEditorSelectorListener<S>,
    equals?  : AuxiliaryTypes_ExternalStore.EqualityFn<S>,
): () => void {
    return AuxiliaryTypes_ExternalStore.subscribeSelector(_store, selector, listener, equals);
}

export function resetForTest(): void {
    const uninstall = _uninstall;
    uninstall?.();
    _clearActiveWar();
    _store.reset(true);
}
