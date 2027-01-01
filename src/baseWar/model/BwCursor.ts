import {
    type Notifications_Mapping,
    UiBridges_BoardViewFactory,
    AuxiliaryTypes_GridIndex,
    ReplayWar_Model_RwWarBase,
    type BaseWar_Model_War,
    type AuxiliaryTypes_MapSize,
    Notifications_Dispatcher,
    Helpers_Misc,
    Sounds_SoundPlayer,
    Sounds_Constants,
    type Notifications_Types,
} from "../../internal.ts";

export class BwCursor {
    private _gridX              = 0;
    private _gridY              = 0;
    private _previousGridIndex  : AuxiliaryTypes_GridIndex.GridIndex | null = null;
    private _mapSize?           : AuxiliaryTypes_MapSize.MapSize;
    private _isMovableByTouches = true;
    private readonly _view      : UiBridges_BoardViewFactory.IBoardCursorView = UiBridges_BoardViewFactory.requireFactory().createCursorView();

    private _war?               : BaseWar_Model_War.War;

    private readonly _notifyListeners: Notifications_Types.Listener[] = [
        { type : "BwCursorTapped",          callback : this._onNotifyBwCursorTapped },
        { type : "BwCursorDragged",         callback : this._onNotifyBwCursorDragged },
        { type : "ActionPlannerStateSet",   callback : this._onNotifyActionPlannerStateSet },
    ];

    public init(mapSize: AuxiliaryTypes_MapSize.MapSize): void {
        this._setMapSize(mapSize.clone());
        this.setGridIndex(new AuxiliaryTypes_GridIndex.GridIndex(0, 0), this._war != null);

        this.getView().init(this);
    }
    public fastInit(): void {
        this.getView().fastInit(this);
    }

    public startRunning(war: BaseWar_Model_War.War): void {
        this._war = war;

        Notifications_Dispatcher.addEventListeners(this._notifyListeners, this, 10);
    }
    public startRunningView(): void {
        this.getView().startRunningView();
    }
    public stopRunning(): void {
        Notifications_Dispatcher.removeEventListeners(this._notifyListeners, this);

        this.getView().stopRunningView();
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    // Callbacks.
    ////////////////////////////////////////////////////////////////////////////////////////////////////
    private _onNotifyBwCursorTapped(payload: Notifications_Mapping.Mapping["BwCursorTapped"]): void {
        if (this.getIsMovableByTouches()) {
            const data = Helpers_Misc.getExisted(payload);
            this.setGridIndex(data.tappedOn);
            this.updateView();
        }
    }
    private _onNotifyBwCursorDragged(payload: Notifications_Mapping.Mapping["BwCursorDragged"]): void {
        if (this.getIsMovableByTouches()) {
            const data = Helpers_Misc.getExisted(payload);
            this.setGridIndex(data.draggedTo);
            this.updateView();
            Sounds_SoundPlayer.playShortSfx(Sounds_Constants.ShortSfxCode.CursorMove01);
        }
    }
    private _onNotifyActionPlannerStateSet(data: Notifications_Mapping.Mapping["ActionPlannerStateSet"]): void {
        const war = this.getWar();
        if (data.war !== war) {
            return;
        }
        if ((war instanceof ReplayWar_Model_RwWarBase.RwWarBase) && (war.getIsBatchExecuteAction())) {
            return;
        }

        this.updateView();
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    // Other functions.
    ////////////////////////////////////////////////////////////////////////////////////////////////////
    public getWar(): BaseWar_Model_War.War {
        return Helpers_Misc.getExisted(this._war);
    }
    public getRawWar(): BaseWar_Model_War.War | undefined {
        return this._war;
    }

    public getView(): UiBridges_BoardViewFactory.IBoardCursorView {
        return this._view;
    }
    public updateView(): void {
        this.getView().updateView();
    }

    private _setMapSize(size: AuxiliaryTypes_MapSize.MapSize): void {
        this._mapSize = size;
    }
    public getMapSize(): AuxiliaryTypes_MapSize.MapSize {
        return Helpers_Misc.getExisted(this._mapSize);
    }

    public setIsVisible(visible: boolean): void {
        this.getView().setIsVisible(visible);
    }
    public getIsVisible(): boolean {
        return this.getView().getIsVisible();
    }

    public getGridX(): number {
        return this._gridX;
    }
    public getGridY(): number {
        return this._gridY;
    }
    public setGridIndex(gridIndex: AuxiliaryTypes_GridIndex.GridIndex, needDispatch = true): void {
        this._setPreviousGridIndex(this.getGridIndex());

        this._gridX = gridIndex.getX();
        this._gridY = gridIndex.getY();
        if (needDispatch) {
            Notifications_Dispatcher.dispatch("BwCursorGridIndexChanged", { cursor : this });
        }
    }
    public getGridIndex(): AuxiliaryTypes_GridIndex.GridIndex {
        return new AuxiliaryTypes_GridIndex.GridIndex(this.getGridX(), this.getGridY());
    }

    private _setPreviousGridIndex(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void {
        this._previousGridIndex = gridIndex;
    }
    public getPreviousGridIndex(): AuxiliaryTypes_GridIndex.GridIndex | null {
        return this._previousGridIndex;
    }

    public setIsMovableByTouches(isMovable: boolean): void {
        this._isMovableByTouches = isMovable;
    }
    public getIsMovableByTouches(): boolean {
        return this._isMovableByTouches;
    }
}
