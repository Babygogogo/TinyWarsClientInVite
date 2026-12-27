import {
    type ActionPlanners_IActionPlannerView,
    ActionPlanners_ActionPlannerView,
    BaseWar_View_BwCursorView,
    BaseWar_View_BwGridVisualEffectView,
    BaseWar_View_WarView,
    Fields_FieldView,
    Stages_BoardHost,
    Stages_MapPreviewHost,
    Tiles_TileMapView,
    Tiles_TileView,
    Tiles_TileViewPool,
    UiBridges_BoardViewFactory,
    Units_UnitMapView,
    Units_UnitView,
    Units_UnitViewPool,
    Weathers_View,
} from "../internalBoard.ts";

function _assertConcrete<T>(view: unknown, ctor: new () => T, label: string): T {
    if (view instanceof ctor) {
        return view;
    }
    throw new Error(`[BoardRuntime] Expected concrete ${label} instance.`);
}

export function asConcreteWarView(view: UiBridges_BoardViewFactory.IBoardWarView): BaseWar_View_WarView.WarView {
    return _assertConcrete(view, BaseWar_View_WarView.WarView, "WarView");
}

export function asConcreteFieldView(view: UiBridges_BoardViewFactory.IBoardFieldView): Fields_FieldView.FieldView {
    return _assertConcrete(view, Fields_FieldView.FieldView, "FieldView");
}

export function asConcreteTileMapView(view: UiBridges_BoardViewFactory.IBoardTileMapView): Tiles_TileMapView.TileMapView {
    return _assertConcrete(view, Tiles_TileMapView.TileMapView, "TileMapView");
}

export function asConcreteTileView(view: UiBridges_BoardViewFactory.IBoardTileView): Tiles_TileView.TileView {
    return _assertConcrete(view, Tiles_TileView.TileView, "TileView");
}

export function asConcreteUnitMapView(view: UiBridges_BoardViewFactory.IBoardUnitMapView): Units_UnitMapView.UnitMapView {
    return _assertConcrete(view, Units_UnitMapView.UnitMapView, "UnitMapView");
}

export function asConcreteUnitView(view: UiBridges_BoardViewFactory.IBoardUnitView): Units_UnitView.UnitView {
    return _assertConcrete(view, Units_UnitView.UnitView, "UnitView");
}

export function asConcreteActionPlannerView(view: ActionPlanners_IActionPlannerView.IActionPlannerView): ActionPlanners_ActionPlannerView.ActionPlannerView {
    return _assertConcrete(view, ActionPlanners_ActionPlannerView.ActionPlannerView, "ActionPlannerView");
}

export function asConcreteCursorView(view: UiBridges_BoardViewFactory.IBoardCursorView): BaseWar_View_BwCursorView.BwCursorView {
    return _assertConcrete(view, BaseWar_View_BwCursorView.BwCursorView, "BwCursorView");
}

export function asConcreteGridVisualEffectView(view: UiBridges_BoardViewFactory.IBoardGridVisualEffectView): BaseWar_View_BwGridVisualEffectView.BwGridVisualEffectView {
    return _assertConcrete(view, BaseWar_View_BwGridVisualEffectView.BwGridVisualEffectView, "BwGridVisualEffectView");
}

export function asConcreteWeatherView(view: UiBridges_BoardViewFactory.IBoardWeatherView): Weathers_View.View {
    return _assertConcrete(view, Weathers_View.View, "Weathers_View.View");
}

const _defaultBoardViewFactory: UiBridges_BoardViewFactory.BoardViewFactory = {
    createWarView     : () => new BaseWar_View_WarView.WarView(),
    createFieldView   : () => new Fields_FieldView.FieldView(),
    createTileMapView : () => new Tiles_TileMapView.TileMapView(),
    acquireTileView   : () => Tiles_TileViewPool.TileViewPool.getInstance().acquire(),
    releaseTileView   : view => {
        const concrete = asConcreteTileView(view);
        concrete.dispose();
        Tiles_TileViewPool.TileViewPool.getInstance().release(concrete);
    },
    createUnitMapView : () => new Units_UnitMapView.UnitMapView(),
    acquireUnitView   : () => Units_UnitViewPool.UnitViewPool.getInstance().acquire(),
    releaseUnitView   : view => {
        const concrete = asConcreteUnitView(view);
        concrete.dispose();
        Units_UnitViewPool.UnitViewPool.getInstance().release(concrete);
    },
    createActionPlannerView    : () => new ActionPlanners_ActionPlannerView.ActionPlannerView(),
    createCursorView           : () => new BaseWar_View_BwCursorView.BwCursorView(),
    createGridVisualEffectView : () => new BaseWar_View_BwGridVisualEffectView.BwGridVisualEffectView(),
    createWeatherView          : () => new Weathers_View.View(),
};

let _isInstalled              = false;
let _unregisterFactory        : (() => void) | null = null;
let _uninstallBoardHost       : (() => void) | null = null;
let _uninstallMapPreviewHost  : (() => void) | null = null;

export function install(): void {
    if (_isInstalled) {
        return;
    }
    _isInstalled = true;

    try {
        _unregisterFactory       = UiBridges_BoardViewFactory.registerFactory(_defaultBoardViewFactory);
        _uninstallBoardHost      = Stages_BoardHost.install();
        _uninstallMapPreviewHost = Stages_MapPreviewHost.install();
    } catch (error) {
        uninstallForTest();
        throw error;
    }
}

export function uninstallForTest(): void {
    const uninstallMapPreviewHost = _uninstallMapPreviewHost;
    _uninstallMapPreviewHost = null;
    uninstallMapPreviewHost?.();

    const uninstallBoardHost = _uninstallBoardHost;
    _uninstallBoardHost = null;
    uninstallBoardHost?.();

    const unregisterFactory = _unregisterFactory;
    _unregisterFactory = null;
    unregisterFactory?.();

    _isInstalled = false;
}

export function isInstalled(): boolean {
    return _isInstalled;
}
