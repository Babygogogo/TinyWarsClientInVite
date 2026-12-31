import {
    AppSessions_ClientErrorReporter,
    type ActionPlanners_IActionPlannerView,
    type AuxiliaryTypes_AuxiliaryTypes,
    type AuxiliaryTypes_GridIndex,
    type BaseWar_Model_BwCursor,
    type BaseWar_Model_BwGridVisualEffect,
    type BaseWar_Model_War,
    type Fields_Field,
    type Geometries_Constants,
    type Tiles_Tile,
    type Tiles_TileMap,
    type Tiles_TileViewData,
    type Units_Unit,
    type Units_UnitMap,
    type Units_UnitViewData,
    type Weathers_Manager,
} from "../internal.ts";
import type { GridIndexAndPathInfo } from "../proto/schema/CommonProto/Structure/GridIndexAndPathInfo.ts";

export type IBoardActionPlannerView = ActionPlanners_IActionPlannerView.IActionPlannerView;

export interface IBoardWarView {
    init(war: BaseWar_Model_War.War): void;
    fastInit(war: BaseWar_Model_War.War): void;
    startRunningView(): void;
    stopRunning(): void;
    dispose(): void;
    setInitialBoardViewTransformId(transformId: AuxiliaryTypes_AuxiliaryTypes.Undefinable<Geometries_Constants.BoardViewTransformId>): void;
    getBoardViewTransformId(): Geometries_Constants.BoardViewTransformId;
    tweenGridToCentralArea(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
    moveGridToCenter(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
    showVibration(duration?: number, maxOffset?: number): void;
    updatePersistentText(): void;
    zoomField(stageX: number, stageY: number, isZoomIn: boolean): void;
}

export interface IBoardFieldView {
    init(field: Fields_Field.Field): void;
    fastInit(field: Fields_Field.Field): void;
    startRunning(): void;
    stopRunning(): void;
    dispose(): void;
    setUnitsVisible(visible: boolean): void;
    getUnitsVisible(): boolean;
    setTileObjectsVisible(visible: boolean): void;
    getTileObjectsVisible(): boolean;
    setTileBasesVisible(visible: boolean): void;
    getTileBasesVisible(): boolean;
    setTileDecorationsVisible(visible: boolean): void;
    getTileDecorationsVisible(): boolean;
}

export interface IBoardTileMapView {
    init(tileMap: Tiles_TileMap.TileMap): void;
    fastInit(tileMap: Tiles_TileMap.TileMap): void;
    startRunning(): void;
    stopRunning(): void;
    dispose(): void;
    resetLocationLayer(): void;
    resetMarkLayer(): void;
    updateCoZone(): void;
}

export interface IBoardTileView {
    dispose(): void;
    loadViewData(viewData: Partial<Tiles_TileViewData.ITileViewData>, useDefaultValues?: boolean): boolean;
    loadViewDataFromTile(tile: Tiles_Tile.Tile, war: BaseWar_Model_War.War, ignorePosition?: boolean): boolean;
    refreshAllViews(): void;
}

export interface IBoardUnitView {
    dispose(): void;
    loadViewData(viewData: Partial<Units_UnitViewData.IUnitViewData>, useDefaultValues?: boolean): boolean;
    loadViewDataFromUnit(unit: Units_Unit.Unit, war: BaseWar_Model_War.War, ignorePosition?: boolean): boolean;
    refreshAllViews(): void;
    setIsVisible(visible: boolean): void;
    moveAlongPath(params: {
        unit                : Units_Unit.Unit;
        path                : AuxiliaryTypes_GridIndex.GridIndex[];
        isDiving            : boolean;
        isBlocked           : boolean;
        aiming              : AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_GridIndex.GridIndex[]>;
        updateViewAfterMove : boolean;
    }): Promise<void>;
    moveAlongExtraPath(params: {
        war    : BaseWar_Model_War.War;
        path   : GridIndexAndPathInfo[];
        aiming : AuxiliaryTypes_AuxiliaryTypes.Undefinable<AuxiliaryTypes_GridIndex.GridIndex[]>;
    }): Promise<void>;
}

export interface IBoardUnitMapView {
    init(unitMap: Units_UnitMap.UnitMap): void;
    startRunning(): void;
    stopRunning(): void;
    dispose(): void;
    addUnitView(view: IBoardUnitView, needResetZOrder: boolean): void;
    deleteUnitView(view: IBoardUnitView): void;
}

export interface IBoardCursorView {
    init(cursor: BaseWar_Model_BwCursor.BwCursor): void;
    fastInit(cursor: BaseWar_Model_BwCursor.BwCursor): void;
    startRunningView(): void;
    stopRunningView(): void;
    updateView(): void;
    setIsVisible(visible: boolean): void;
    getIsVisible(): boolean;
    setTargetAreaRadius(radius: number): void;
}

export interface IBoardGridVisualEffectView {
    init(gridVisualEffect: BaseWar_Model_BwGridVisualEffect.BwGridVisualEffect): void;
    fastInit(gridVisualEffect: BaseWar_Model_BwGridVisualEffect.BwGridVisualEffect): void;
    startRunningView(): void;
    stopRunningView(): void;
    showEffectBlock(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
    showEffectDive(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
    showEffectExplosion(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
    showEffectFlare(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
    showEffectDamage(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
    showEffectSupply(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
    showEffectRepair(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
    showEffectSiloExplosion(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
    showEffectCoPowerActivation(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
    showEffectCoSuperPowerActivation(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
    showEffectCharge(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
    showEffectSurface(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void;
    showEffectAiming(gridIndex: AuxiliaryTypes_GridIndex.GridIndex, timeMs: number): void;
}

export interface IBoardWeatherView {
    init(manager: Weathers_Manager.Manager): void;
    startRunningView(): void;
    stopRunningView(): void;
    resetView(isForce: boolean): void;
}

export interface BoardViewFactory {
    createWarView              : () => IBoardWarView;
    createFieldView            : () => IBoardFieldView;
    createTileMapView          : () => IBoardTileMapView;
    acquireTileView            : () => IBoardTileView;
    releaseTileView            : (view: IBoardTileView) => void;
    createUnitMapView          : () => IBoardUnitMapView;
    acquireUnitView            : () => IBoardUnitView;
    releaseUnitView            : (view: IBoardUnitView) => void;
    createActionPlannerView    : () => ActionPlanners_IActionPlannerView.IActionPlannerView;
    createCursorView           : () => IBoardCursorView;
    createGridVisualEffectView : () => IBoardGridVisualEffectView;
    createWeatherView          : () => IBoardWeatherView;
}

export type BoardLoader = () => Promise<void>;

export type BoardLoadStatus = "idle" | "loading" | "loaded" | "error";

export type PreferredScreenAdapterMode = "legacyScaled" | "viewport";

export interface BoardLoadSnapshot {
    readonly status           : BoardLoadStatus;
    readonly hasFactory       : boolean;
    readonly lastErrorMessage : string | null;
    readonly revision         : number;
}

export type BoardLoadListener = (snapshot: BoardLoadSnapshot) => void;

const _INITIAL_SNAPSHOT: BoardLoadSnapshot = Object.freeze({
    status           : "idle",
    hasFactory       : false,
    lastErrorMessage : null,
    revision         : 0,
});

let _factory          : BoardViewFactory | null = null;
let _factoryToken     = 0;
let _loader           : BoardLoader | null = null;
let _loadingPromise   : Promise<void> | null = null;
let _resetGeneration  = 0;
let _status           : BoardLoadStatus = "idle";
let _lastErrorMessage : string | null = null;
let _revision         = 0;
let _snapshot         : BoardLoadSnapshot = _INITIAL_SNAPSHOT;
let _listeners        = new Set<BoardLoadListener>();
let _preferredScreenAdapterMode: PreferredScreenAdapterMode = "legacyScaled";

function _createSnapshot(
    status           : BoardLoadStatus,
    hasFactoryValue  : boolean,
    lastErrorMessage : string | null,
    revision         : number,
): BoardLoadSnapshot {
    return Object.freeze({
        status           : status,
        hasFactory       : hasFactoryValue,
        lastErrorMessage : lastErrorMessage,
        revision         : revision,
    });
}

function _publishState(
    nextStatus       : BoardLoadStatus,
    nextErrorMessage : string | null,
): void {
    const hasFactoryValue = _factory != null;
    if (
        (_status === nextStatus)
        && (_snapshot.hasFactory === hasFactoryValue)
        && (_lastErrorMessage === nextErrorMessage)
    ) {
        return;
    }

    _status           = nextStatus;
    _lastErrorMessage = nextErrorMessage;
    _revision        += 1;
    const nextSnapshot = _createSnapshot(nextStatus, hasFactoryValue, nextErrorMessage, _revision);
    _snapshot = nextSnapshot;

    const activeListeners = _listeners;
    for (const listener of Array.from(activeListeners)) {
        if ((_listeners === activeListeners) && activeListeners.has(listener)) {
            listener(nextSnapshot);
        }
    }
}

function _extractErrorMessage(error: unknown): string {
    if (error instanceof Error) {
        const message = error.message.trim();
        if (message.length > 0) {
            return message;
        }
        const name = error.name.trim();
        if (name.length > 0) {
            return name;
        }
        return "Unknown error.";
    }
    if (typeof error === "string") {
        const message = error.trim();
        return message.length > 0 ? message : "Unknown error.";
    }
    if ((typeof error === "object") && (error !== null)) {
        const candidate = (error as { readonly message?: unknown }).message;
        if (typeof candidate === "string") {
            const message = candidate.trim();
            if (message.length > 0) {
                return message;
            }
        }
        return String(error);
    }
    const fallback = String(error ?? "").trim();
    return fallback.length > 0 ? fallback : "Unknown error.";
}

function _reportBoardLoadError(error: unknown): void {
    try {
        AppSessions_ClientErrorReporter?.reportBootstrapError?.("boardChunk", error);
    } catch {
        // Ignore telemetry errors so the original chunk failure always propagates.
    }
}

export function registerFactory(factory: BoardViewFactory): () => void {
    const token = ++_factoryToken;
    _factory = factory;
    _publishState("loaded", null);
    let isUnregistered = false;
    return () => {
        if (isUnregistered) {
            return;
        }
        isUnregistered = true;
        if (_factoryToken === token) {
            _factory = null;
            _publishState(_loadingPromise != null ? "loading" : "idle", null);
        }
    };
}

export function hasFactory(): boolean {
    return _factory != null;
}

export function requireFactory(): BoardViewFactory {
    if (_factory == null) {
        throw new Error("[BoardViewFactory] Board view factory is not registered. Call Stages_BoardRuntime.install() or await ensureBoardLoaded() before constructing views.");
    }
    return _factory;
}

export function registerBoardLoader(loader: BoardLoader | null): void {
    _loader = loader;
}

export function ensureBoardLoaded(): Promise<void> {
    if (hasFactory()) {
        _publishState("loaded", null);
        return Promise.resolve();
    }
    if (_loadingPromise != null) {
        return _loadingPromise;
    }
    const loader = _loader;
    if (loader == null) {
        return Promise.resolve();
    }

    const generation = _resetGeneration;
    _publishState("loading", null);

    let rawPromise: Promise<void>;
    try {
        rawPromise = Promise.resolve(loader());
    } catch (error) {
        if (_resetGeneration === generation) {
            _publishState("error", _extractErrorMessage(error));
            _reportBoardLoadError(error);
        }
        return Promise.reject(error);
    }

    const inFlight = rawPromise.then(
        () => {
            if ((_resetGeneration === generation) && (_loadingPromise === inFlight)) {
                _loadingPromise = null;
                _publishState(hasFactory() ? "loaded" : "idle", null);
            }
        },
        (error: unknown) => {
            if ((_resetGeneration === generation) && (_loadingPromise === inFlight)) {
                _loadingPromise = null;
                _publishState("error", _extractErrorMessage(error));
                _reportBoardLoadError(error);
            }
            throw error;
        },
    );
    _loadingPromise = inFlight;
    return inFlight;
}

export function getSnapshot(): BoardLoadSnapshot {
    return _snapshot;
}

export function subscribe(listener: BoardLoadListener): () => void {
    const activeListeners = _listeners;
    activeListeners.add(listener);

    let isUnsubscribed = false;
    return () => {
        if (isUnsubscribed) {
            return;
        }
        isUnsubscribed = true;
        activeListeners.delete(listener);
    };
}

export function setPreferredScreenAdapterMode(mode: PreferredScreenAdapterMode): void {
    _preferredScreenAdapterMode = mode;
}

export function getPreferredScreenAdapterMode(): PreferredScreenAdapterMode {
    return _preferredScreenAdapterMode;
}

export function resetForTest(): void {
    ++_resetGeneration;
    ++_factoryToken;
    _factory                    = null;
    _loader                     = null;
    _loadingPromise             = null;
    _status                     = "idle";
    _lastErrorMessage           = null;
    _revision                   = 0;
    _snapshot                   = _INITIAL_SNAPSHOT;
    _preferredScreenAdapterMode = "legacyScaled";
    _listeners.clear();
    _listeners                  = new Set<BoardLoadListener>();
}
