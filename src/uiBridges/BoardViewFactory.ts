import type {
    ActionPlanners_IActionPlannerView,
    AuxiliaryTypes_AuxiliaryTypes,
    AuxiliaryTypes_GridIndex,
    BaseWar_Model_BwCursor,
    BaseWar_Model_BwGridVisualEffect,
    BaseWar_Model_War,
    Fields_Field,
    Geometries_Constants,
    Tiles_Tile,
    Tiles_TileMap,
    Tiles_TileViewData,
    Units_Unit,
    Units_UnitMap,
    Units_UnitViewData,
    Weathers_Manager,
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

let _factory        : BoardViewFactory | null = null;
let _factoryToken   = 0;
let _loader         : BoardLoader | null = null;
let _loadingPromise : Promise<void> | null = null;
let _resetGeneration = 0;

export function registerFactory(factory: BoardViewFactory): () => void {
    const token = ++_factoryToken;
    _factory = factory;
    let isUnregistered = false;
    return () => {
        if (isUnregistered) {
            return;
        }
        isUnregistered = true;
        if (_factoryToken === token) {
            _factory = null;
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
    let rawPromise: Promise<void>;
    try {
        rawPromise = Promise.resolve(loader());
    } catch (error) {
        return Promise.reject(error);
    }

    const inFlight = rawPromise.then(
        () => {
            if ((_resetGeneration === generation) && (_loadingPromise === inFlight)) {
                _loadingPromise = null;
            }
        },
        (error: unknown) => {
            if ((_resetGeneration === generation) && (_loadingPromise === inFlight)) {
                _loadingPromise = null;
            }
            throw error;
        },
    );
    _loadingPromise = inFlight;
    return inFlight;
}

export function resetForTest(): void {
    ++_resetGeneration;
    ++_factoryToken;
    _factory        = null;
    _loader         = null;
    _loadingPromise = null;
}
