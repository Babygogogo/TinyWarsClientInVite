import {
    ActionPlanners_Constants,
    Helpers_Misc,
    Notifications_Dispatcher,
    type Notifications_Mapping,
    type Notifications_Types,
    ReplayWar_Model_RwWar,
    ReplayWar_Model_RwWarBase,
    Stages_BoardRuntime,
    Ui_Components_UiContainer,
    type Ui_Interfaces_IUiContainer,
    type UiBridges_BoardViewFactory,
    Units_Constants,
    type Units_UnitMap,
    type Units_UnitView,
    Users_Model,
    Utils_ClientErrorCode,
    Visibilities_Utils,
} from "../internalBoard.ts";

export class UnitMapView extends Ui_Components_UiContainer.UiContainer {
    private readonly _layerForNaval     = new Ui_Components_UiContainer.UiContainer();
    private readonly _layerForGround    = new Ui_Components_UiContainer.UiContainer();
    private readonly _layerForAir       = new Ui_Components_UiContainer.UiContainer();
    private readonly _notifyListeners   : Notifications_Types.Listener[] = [
        { type : "ActionPlannerStateSet",               callback : this._onNotifyActionPlannerStateSet },
        { type : "UserSettingsOpacitySettingsChanged",  callback : this._onNotifyUserSettingsOpacitySettingsChanged },
        { type : "BwBoardViewTransformChanged",         callback : this._onNotifyBwBoardViewTransformChanged },
    ];

    private _unitMap    : Units_UnitMap.UnitMap | null = null;

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    // Initializers.
    ////////////////////////////////////////////////////////////////////////////////////////////////////
    public constructor() {
        super();

        this.addUiChild(this._layerForNaval);
        this.addUiChild(this._layerForGround);
        this.addUiChild(this._layerForAir);
        this._updateOpacityForAllLayers();

        this.setIsTouchChildrenEnabled(false);
    }

    public init(unitMap: Units_UnitMap.UnitMap): void {
        this._setUnitMap(unitMap);

        this._clearAllUnits();
        for (const unit of this._getUnitMap().getAllUnits()) {
            const view = unit.getView();
            if (view) {
                this.addUnitView(view, false);
            }
        }
        this._resetZOrderForAllLayers();
    }

    public startRunning(): void {
        Notifications_Dispatcher.addEventListeners(this._notifyListeners, this);
        this._resetZOrderForAllLayers();
    }
    public stopRunning(): void {
        Notifications_Dispatcher.removeEventListeners(this._notifyListeners, this);
    }
    public dispose(): void {
        this.stopRunning();
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    private _getUnitMap(): Units_UnitMap.UnitMap {
        return Helpers_Misc.getExisted(this._unitMap);
    }
    private _setUnitMap(unitMap: Units_UnitMap.UnitMap): void {
        this._unitMap = unitMap;
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    // Other public functions.
    ////////////////////////////////////////////////////////////////////////////////////////////////////
    public addUnitView(view: UiBridges_BoardViewFactory.IBoardUnitView, needResetZOrder: boolean): void {
        const concreteView  = Stages_BoardRuntime.asConcreteUnitView(view);
        const viewData      = concreteView.getViewData();
        if (viewData.isLoadedByUnit) {
            concreteView.setIsVisible(false);
        }

        const layer = this._getLayerByUnitType(viewData.unitTypeId);
        layer.addUiChild(concreteView);

        if (needResetZOrder) {
            this._resetZOrderForLayer(layer);
        }
    }

    public deleteUnitView(view: UiBridges_BoardViewFactory.IBoardUnitView): void {
        const concreteView = Stages_BoardRuntime.asConcreteUnitView(view);
        concreteView.getParent()?.removeChild(concreteView);
    }

    public resetZOrder(unitType: number): void {
        this._resetZOrderForLayer(this._getLayerByUnitType(unitType));
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    // Callbacks.
    ////////////////////////////////////////////////////////////////////////////////////////////////////
    private _onNotifyActionPlannerStateSet(data: Notifications_Mapping.Mapping["ActionPlannerStateSet"]): void {
        const war = this._getUnitMap().getWar();
        if (data.war !== war) {
            return;
        }
        if ((war instanceof ReplayWar_Model_RwWarBase.RwWarBase) && (war.getIsBatchExecuteAction())) {
            return;
        }

        const actionPlanner = war.getActionPlanner();
        if (actionPlanner == null) {
            return;
        }

        const state = actionPlanner.getStateId();
        if (state === ActionPlanners_Constants.StateId.Idle) {
            this._resetVisibleForAllUnitsOnMap();

        } else if (state === ActionPlanners_Constants.StateId.ExecutingAction) {
            this._resetVisibleForAllUnitsOnMap();

        } else if (state === ActionPlanners_Constants.StateId.ChoosingUnitMovePath) {
            this._resetVisibleForAllUnitsOnMap();
            Helpers_Misc.getExisted(actionPlanner.getFocusUnitOnMap()).setViewVisible(false);
            actionPlanner.getFocusUnitLoaded()?.setViewVisible(false);

        } else if (state === ActionPlanners_Constants.StateId.ChoosingUnitAction) {
            this._resetVisibleForAllUnitsOnMap();
            Helpers_Misc.getExisted(actionPlanner.getFocusUnitOnMap()).setViewVisible(false);
            actionPlanner.getFocusUnitLoaded()?.setViewVisible(false);

        } else if (state === ActionPlanners_Constants.StateId.ChoosingUnitAttackTarget) {
            this._resetVisibleForAllUnitsOnMap();
            Helpers_Misc.getExisted(actionPlanner.getFocusUnitOnMap()).setViewVisible(false);
            actionPlanner.getFocusUnitLoaded()?.setViewVisible(false);

        } else if (state === ActionPlanners_Constants.StateId.ChoosingUnitCrushTarget) {
            this._resetVisibleForAllUnitsOnMap();
            actionPlanner.getFocusUnitOnMap()?.setViewVisible(false);
            actionPlanner.getFocusUnitLoaded()?.setViewVisible(false);

        } else if (state === ActionPlanners_Constants.StateId.ChoosingCoActiveSkillTarget) {
            this._resetVisibleForAllUnitsOnMap();
            actionPlanner.getFocusUnitOnMap()?.setViewVisible(false);
            actionPlanner.getFocusUnitLoaded()?.setViewVisible(false);

        } else if (state === ActionPlanners_Constants.StateId.ChoosingUnitDropDestination) {
            this._resetVisibleForAllUnitsOnMap();
            Helpers_Misc.getExisted(actionPlanner.getFocusUnitOnMap()).setViewVisible(false);
            actionPlanner.getFocusUnitLoaded()?.setViewVisible(false);

        } else if (state === ActionPlanners_Constants.StateId.ChoosingUnitFlareDestination) {
            this._resetVisibleForAllUnitsOnMap();
            Helpers_Misc.getExisted(actionPlanner.getFocusUnitOnMap()).setViewVisible(false);
            actionPlanner.getFocusUnitLoaded()?.setViewVisible(false);

        } else if (state === ActionPlanners_Constants.StateId.ChoosingUnitRepairTarget) {
            this._resetVisibleForAllUnitsOnMap();
            actionPlanner.getFocusUnitOnMap()?.setViewVisible(false);
            actionPlanner.getFocusUnitLoaded()?.setViewVisible(false);

        } else if (state === ActionPlanners_Constants.StateId.ChoosingUnitSiloDestination) {
            this._resetVisibleForAllUnitsOnMap();
            Helpers_Misc.getExisted(actionPlanner.getFocusUnitOnMap()).setViewVisible(false);
            actionPlanner.getFocusUnitLoaded()?.setViewVisible(false);

        } else if (state === ActionPlanners_Constants.StateId.ChoosingTileProductionTarget) {
            this._resetVisibleForAllUnitsOnMap();

        } else if (state === ActionPlanners_Constants.StateId.PreviewingUnitAttackableArea) {
            this._resetVisibleForAllUnitsOnMap();
            for (const [, unit] of actionPlanner.getUnitsForPreviewingAttackableArea()) {
                unit.setViewVisible(false);
            }

        } else if (state === ActionPlanners_Constants.StateId.PreviewingUnitMovableArea) {
            this._resetVisibleForAllUnitsOnMap();
            Helpers_Misc.getExisted(actionPlanner.getUnitForPreviewingMovableArea()).setViewVisible(false);

        } else if (state === ActionPlanners_Constants.StateId.PreviewingUnitVisibleArea) {
            this._resetVisibleForAllUnitsOnMap();
            Helpers_Misc.getExisted(actionPlanner.getUnitForPreviewingVisibleArea()).setViewVisible(false);

        } else if (state === ActionPlanners_Constants.StateId.PreviewingTileAttackableArea) {
            this._resetVisibleForAllUnitsOnMap();

        } else {
            // Nothing to do.
        }
    }

    private _onNotifyUserSettingsOpacitySettingsChanged(): void {
        this._updateOpacityForAllLayers();
    }
    private _onNotifyBwBoardViewTransformChanged(data: Notifications_Mapping.Mapping["BwBoardViewTransformChanged"]): void {
        const unitMap = this._unitMap;
        if ((unitMap == null) || (data.war !== unitMap.getWar())) {
            return;
        }

        for (const unit of unitMap.getAllUnits()) {
            unit.flushDataToView();
        }
        this._resetZOrderForAllLayers();
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    // Other private functions.
    ////////////////////////////////////////////////////////////////////////////////////////////////////
    private _clearAllUnits(): void {
        this._layerForAir.removeUiChildren();
        this._layerForGround.removeUiChildren();
        this._layerForNaval.removeUiChildren();
    }

    private _resetZOrderForLayer(layer: Ui_Interfaces_IUiContainer.IUiContainer): void {
        const viewsCount    = layer.getUiChildren().length;
        const views         = new Array<Units_UnitView.UnitView>(viewsCount);
        for (let i = 0; i < viewsCount; ++i) {
            views[i] = layer.getUiChildAt(i) as Units_UnitView.UnitView;
        }
        views.sort((v1, v2) => {
            const d1 = v1.getViewData();
            const d2 = v2.getViewData();
            return (d1.gridY - d2.gridY) || (d1.gridX - d2.gridX);
        });
        for (let i = 0; i < viewsCount; ++i) {
            layer.setUiChildIndex(views[i], i);
        }
    }
    private _resetZOrderForAllLayers(): void {
        this._resetZOrderForLayer(this._layerForAir);
        this._resetZOrderForLayer(this._layerForGround);
        this._resetZOrderForLayer(this._layerForNaval);
    }

    private _getLayerByUnitType(unitType: number): Ui_Interfaces_IUiContainer.IUiContainer {
        switch (this._getUnitMap().getGameConfig()?.getUnitTemplateCfg(unitType)?.getLayer()) {
            case Units_Constants.DisplayLayerId.Air     : return this._layerForAir;
            case Units_Constants.DisplayLayerId.Ground  : return this._layerForGround;
            case Units_Constants.DisplayLayerId.Sea     : return this._layerForNaval;
            default                                     : throw Helpers_Misc.newError(`Invalid layer.`, Utils_ClientErrorCode.ClientErrorCode.BwUnitMapView_GetLayerByUnitType_00);
        }
    }

    private _resetVisibleForAllUnitsOnMap(): void {
        const unitMap       = this._getUnitMap();
        const war           = unitMap.getWar();
        const visibleUnits  = Visibilities_Utils.getAllUnitsOnMapVisibleToTeams(
            war,
            ((war instanceof ReplayWar_Model_RwWar.RwWar) && (!war.getIsShowAllUnits()))
                ? new Set([war.getVisionTeamIndex() ?? war.getPlayerInTurn().getTeamIndex()])
                : war.getPlayerManager().getWatcherTeamIndexesForSelf(),
        );
        for (const unit of unitMap.getAllUnitsOnMap()) {
            unit.setViewVisible(visibleUnits.has(unit));
        }
    }

    private _updateOpacityForAllLayers(): void {
        const opacity = (Users_Model.getSelfSettingsOpacitySettings()?.getUnitOpacity() ?? 100) / 100;
        this._layerForAir.setAlpha(opacity);
        this._layerForGround.setAlpha(opacity);
        this._layerForNaval.setAlpha(opacity);
    }
}
