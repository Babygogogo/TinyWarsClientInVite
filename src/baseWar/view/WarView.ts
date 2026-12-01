import {
    type AuxiliaryTypes_AuxiliaryTypes,
    type AuxiliaryTypes_GridIndex,
    type AuxiliaryTypes_MapSize,
    type BaseWar_Model_War,
    type Notifications_Mapping,
    type Notifications_Types,
    type Ui_Interfaces_IUiComponent,
    type Ui_Interfaces_IUiZoomableComponent,
    Egret_Egret,
    Geometries_BoardViewTransform,
    Geometries_Constants,
    Graphics_Utils,
    HalfwayReplayWar_Model_HrwWar,
    Helpers_Misc,
    Lang_Constants,
    Lang_Utils,
    LocalData_Storage,
    MapEditor_Model_MeWar,
    MultiPlayerWar_Model_MpwWar,
    Notifications_Dispatcher,
    Numbers_Utils,
    ReplayWar_Model_RwWar,
    ReplayWar_Model_RwWarBase,
    SinglePlayerWars_War,
    Stages_StageManager,
    Tween_Executor,
    Ui_Components_UiContainer,
    Ui_Components_UiLabel,
    Ui_Components_UiZoomableComponent,
    Ui_Types_UiHorizontalAlign,
    Ui_Types_UiVerticalAlign,
    Users_Model,
} from "../../internal.ts";

const getGridWidth      = Helpers_Misc.createLazyFunc(() => Graphics_Utils.getCurrentTextureResolutionConfig().gridWidth);
const getGridHeight     = Helpers_Misc.createLazyFunc(() => Graphics_Utils.getCurrentTextureResolutionConfig().gridHeight);
const CENTRAL_PADDING   = 120;

type Padding = {
    left    : number;
    right   : number;
    bottom  : number;
    top     : number;
};

const enum PaddingType {
    Default,
    Replay,
    MapEditor,
}
const PADDINGS = new Map<PaddingType, Padding>([
    [PaddingType.Default,   {
        left : 150,    right : 150,     top : 120,   bottom : 20,
    }],
    [PaddingType.MapEditor, {
        left : 90,     right : 90,      top : 120,   bottom : 120,
    }],
    [PaddingType.Replay,    {
        left : 150,    right : 150,     top : 60,    bottom : 20,
    }],
]);

export class WarView extends Ui_Components_UiContainer.UiContainer {
    private readonly _fieldContainer         = new Ui_Components_UiZoomableComponent.UiZoomableComponent();
    private readonly _weatherContainer       = new Ui_Components_UiContainer.UiContainer();
    private readonly _labelPersistentText    = new Ui_Components_UiLabel.UiLabel();

    private _isShowingVibration = false;
    private _vibrationMaxOffset = 4;
    private _vibrationTimeoutId : number | null = null;
    private _boardViewTransformId = Geometries_Constants.BoardViewTransformId.Identity;
    private _initialBoardViewTransformId: Geometries_Constants.BoardViewTransformId | null = null;

    private _war? : BaseWar_Model_War.War;

    private readonly _notifyListeners: Notifications_Types.Listener[] = [
        { type : "LanguageChanged",         callback : this._onNotifyLanguageChanged },
        { type : "BwFieldZoomedByTouch",    callback : this._onNotifyBwFieldZoomedByTouch },
        { type : "BwFieldDragged",          callback : this._onNotifyBwFieldDragged },
    ];
    private readonly _uiListeners: AuxiliaryTypes_AuxiliaryTypes.UiListener[] = [
        { ui : this,     callback : this._onEnterFrame,   eventType : Egret_Egret.Event.ENTER_FRAME },
    ];

    public constructor() {
        super();

        this.checkAndInitSizerInfo().addSizerOptions({
            verticalAlign   : { align : Ui_Types_UiVerticalAlign.UiVerticalAlign.Middle },
            horizontalAlign : { align : Ui_Types_UiHorizontalAlign.UiHorizontalAlign.Center },
            width           : { percentage : 100 },
            height          : { percentage : 100 },
        });

        {
            const fieldContainer = this._fieldContainer;
            resetContainer(fieldContainer);
            this.addUiChild(fieldContainer);
        }

        {
            const weatherContainer = this._weatherContainer;
            weatherContainer.setIsTouchChildrenEnabled(false);
            resetContainer(weatherContainer);
            this.addUiChild(weatherContainer);
        }

        {
            const labelPersistentText = this._labelPersistentText;
            labelPersistentText.setFontSize(12);
            labelPersistentText.setStrokeWidth(2);
            labelPersistentText.setY(60);
            labelPersistentText.setHorizontalAlign(Ui_Types_UiHorizontalAlign.UiHorizontalAlign.Center);
            labelPersistentText.checkAndInitSizerInfo().setSizerOptions({
                horizontalAlign : { align : Ui_Types_UiHorizontalAlign.UiHorizontalAlign.Center },
            });
            this.addUiChild(labelPersistentText);
        }
    }

    public init(war: BaseWar_Model_War.War): void {
        const mapSize           = war.getTileMap().getMapSize();
        const fieldContainer    = this._fieldContainer;
        const padding           = getPadding(war);
        this._war                           = war;
        this._boardViewTransformId          = this._initialBoardViewTransformId ?? loadBoardViewTransformId(war);
        this._initialBoardViewTransformId   = null;
        const visualMapSize                 = this.getVisualMapSize(mapSize);
        fieldContainer.setBoundarySpacings(padding.left, padding.right, padding.top, padding.bottom);
        fieldContainer.removeAllContents();
        fieldContainer.setContentSize(
            visualMapSize.getWidth() * getGridWidth(),
            visualMapSize.getHeight() * getGridHeight(),
        );

        const fieldView = war.getField().getView();
        if (fieldView) {
            fieldContainer.addContent(fieldView);
        }
        fieldContainer.setContentScale(0, true);

        {
            const view = war.getWeatherManager().getView();
            if (view) {
                this._weatherContainer.addUiChild(view);
            }
        }
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    public fastInit(war: BaseWar_Model_War.War): void {
        // nothing to do
    }

    public startRunningView(): void {
        Notifications_Dispatcher.addEventListeners(this._notifyListeners, this);
        for (const listener of this._uiListeners) {
            listener.ui.addEventListener(Helpers_Misc.getExisted(listener.eventType), listener.callback as Egret_Egret.EventListener, this);
        }

        this._fieldContainer.setMouseWheelListenerEnabled(true);

        this.updatePersistentText();
    }
    public stopRunning(): void {
        Notifications_Dispatcher.removeEventListeners(this._notifyListeners, this);
        for (const listener of this._uiListeners) {
            listener.ui.removeEventListener(Helpers_Misc.getExisted(listener.eventType), listener.callback as Egret_Egret.EventListener, this);
        }

        this._fieldContainer.setMouseWheelListenerEnabled(false);
    }
    public dispose(): void {
        this.stopRunning();
    }

    public getFieldContainer(): Ui_Interfaces_IUiZoomableComponent.IUiZoomableComponent {
        return this._fieldContainer;
    }

    public setInitialBoardViewTransformId(transformId: AuxiliaryTypes_AuxiliaryTypes.Undefinable<Geometries_Constants.BoardViewTransformId>): void {
        this._initialBoardViewTransformId = (transformId != null) && (Geometries_BoardViewTransform.checkIsValidBoardViewTransformId(transformId))
            ? transformId
            : null;
    }

    public getBoardViewTransformId(): Geometries_Constants.BoardViewTransformId {
        return this._boardViewTransformId;
    }
    public saveBoardViewTransformId(): void {
        const war = this._war;
        if (war != null) {
            saveBoardViewTransformId(war, this._boardViewTransformId);
        }
    }
    public setBoardViewTransformId(transformId: Geometries_Constants.BoardViewTransformId): boolean {
        const war = this._war;
        if ((war == null)                                                                   ||
            (war.getIsExecutingAction())                                                    ||
            (war.getActionPlanner()?.checkIsStateRequesting())                              ||
            (!Geometries_BoardViewTransform.checkIsValidBoardViewTransformId(transformId))  ||
            (transformId === this._boardViewTransformId)
        ) {
            return false;
        }

        const container = this._fieldContainer;
        Tween_Executor.Executor.removeTweens(container);

        const stage             = Stages_StageManager.getStage();
        const centerStageX      = stage.stageWidth / 2;
        const centerStageY      = stage.stageHeight / 2;
        const gridWidth         = getGridWidth();
        const gridHeight        = getGridHeight();
        const mapSize           = war.getTileMap().getMapSize();
        const oldLocalCenter    = container.getContentsContainerGlobalToLocal({ x : centerStageX, y : centerStageY });
        const logicalCenter     = Geometries_BoardViewTransform.getLogicalContinuousGridPoint(
            oldLocalCenter.x / gridWidth,
            oldLocalCenter.y / gridHeight,
            mapSize,
            this._boardViewTransformId,
        );

        this._boardViewTransformId  = transformId;
        this.saveBoardViewTransformId();
        const visualMapSize         = this.getVisualMapSize(mapSize);
        container.setContentSize(
            visualMapSize.getWidth() * gridWidth,
            visualMapSize.getHeight() * gridHeight,
        );

        const newVisualCenter   = Geometries_BoardViewTransform.getVisualContinuousGridPoint(
            logicalCenter.x,
            logicalCenter.y,
            mapSize,
            transformId,
        );
        const point1 = container.getContentsContainerLocalToGlobal({
            x : newVisualCenter.x * gridWidth,
            y : newVisualCenter.y * gridHeight,
        });
        const point2 = container.getContentsContainerLocalToGlobal({ x : 0, y : 0 });
        container.setContentX(container.getRevisedContentX(-point1.x + point2.x + centerStageX), false);
        container.setContentY(container.getRevisedContentY(-point1.y + point2.y + centerStageY), false);

        Notifications_Dispatcher.dispatch("BwBoardViewTransformChanged", { war : war });
        return true;
    }
    public rotateBoardClockwise90(): boolean {
        return this.setBoardViewTransformId(Geometries_BoardViewTransform.rotateClockwise90(this._boardViewTransformId));
    }
    public rotateBoardCounterClockwise90(): boolean {
        return this.setBoardViewTransformId(Geometries_BoardViewTransform.rotateCounterClockwise90(this._boardViewTransformId));
    }
    public flipBoardHorizontal(): boolean {
        return this.setBoardViewTransformId(Geometries_BoardViewTransform.flipHorizontal(this._boardViewTransformId));
    }
    public flipBoardVertical(): boolean {
        return this.setBoardViewTransformId(Geometries_BoardViewTransform.flipVertical(this._boardViewTransformId));
    }
    public resetBoardViewTransform(): boolean {
        return this.setBoardViewTransformId(Geometries_Constants.BoardViewTransformId.Identity);
    }

    public getVisualMapSize(mapSize: AuxiliaryTypes_MapSize.MapSize): AuxiliaryTypes_MapSize.MapSize {
        return Geometries_BoardViewTransform.getVisualMapSize(mapSize, this._boardViewTransformId);
    }
    public getVisualGridIndex(
        gridIndex   : AuxiliaryTypes_GridIndex.GridIndex,
        mapSize     : AuxiliaryTypes_MapSize.MapSize,
    ): AuxiliaryTypes_GridIndex.GridIndex {
        return Geometries_BoardViewTransform.getVisualGridIndex(gridIndex, mapSize, this._boardViewTransformId);
    }
    public getLogicalGridIndex(
        visualGridIndex : AuxiliaryTypes_GridIndex.GridIndex,
        mapSize         : AuxiliaryTypes_MapSize.MapSize,
    ): AuxiliaryTypes_GridIndex.GridIndex {
        return Geometries_BoardViewTransform.getLogicalGridIndex(visualGridIndex, mapSize, this._boardViewTransformId);
    }

    public tweenGridToCentralArea(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void {
        const stage             = Stages_StageManager.getStage();
        const container         = this._fieldContainer;
        const stageWidth        = stage.stageWidth;
        const stageHeight       = stage.stageHeight;
        const war               = this._war;
        const visualGridIndex   = war ? this.getVisualGridIndex(gridIndex, war.getTileMap().getMapSize()) : gridIndex;
        const gridX             = visualGridIndex.getX();
        const gridY             = visualGridIndex.getY();
        const currPoint         = container.getContentsContainerLocalToGlobal({ x : (gridX + 0.5) * getGridWidth(),   y : (gridY + 0.5) * getGridHeight() });
        const topLeftPoint      = container.getContentsContainerLocalToGlobal({ x : gridX * getGridWidth(),           y : gridY * getGridHeight() });
        const bottomRightPoint  = container.getContentsContainerLocalToGlobal({ x : (gridX + 1) * getGridWidth(),     y : (gridY + 1) * getGridHeight() });
        const currX             = currPoint.x;
        const currY             = currPoint.y;
        // const padding           = this._padding;
        const newX              = Numbers_Utils.getValueInRange({
            minValue : CENTRAL_PADDING + currX - topLeftPoint.x,
            maxValue : stageWidth - CENTRAL_PADDING + currX - bottomRightPoint.x,
            rawValue : currX,
        });
        const newY              = Numbers_Utils.getValueInRange({
            minValue : CENTRAL_PADDING + currY - topLeftPoint.y,
            maxValue : stageHeight - CENTRAL_PADDING + currY - bottomRightPoint.y,
            rawValue : currY,
        });
        const newPoint  = this._getRevisedContentPointForMoveGrid(gridIndex, newX, newY);
        container.tweenContentToPoint(newPoint.x, newPoint.y, false);
    }
    public moveGridToCenter(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void {
        const stage = Stages_StageManager.getStage();
        this._moveGridToPoint(gridIndex, stage.stageWidth / 2, stage.stageHeight / 2);
    }
    private _moveGridToPoint(gridIndex: AuxiliaryTypes_GridIndex.GridIndex, x: number, y: number): void {
        const point     = this._getRevisedContentPointForMoveGrid(gridIndex, x, y);
        const container = this._fieldContainer;
        container.setContentX(point.x, false);
        container.setContentY(point.y, false);
    }
    private _getRevisedContentPointForMoveGrid(gridIndex: AuxiliaryTypes_GridIndex.GridIndex, x: number, y: number): AuxiliaryTypes_AuxiliaryTypes.Point {
        const container         = this._fieldContainer;
        const war               = this._war;
        const visualGridIndex   = war ? this.getVisualGridIndex(gridIndex, war.getTileMap().getMapSize()) : gridIndex;
        const point1            = container.getContentsContainerLocalToGlobal({
            x : (visualGridIndex.getX() + 0.5) * getGridWidth(),
            y : (visualGridIndex.getY() + 0.5) * getGridHeight(),
        });
        const point2    = container.getContentsContainerLocalToGlobal({ x : 0, y : 0 });
        return {
            x : container.getRevisedContentX(- point1.x + point2.x + x),
            y : container.getRevisedContentY(- point1.y + point2.y + y),
        };
    }

    public showVibration(duration = 450, maxOffset = 5): void {
        this.stopVibration();

        if (!Users_Model.getSelfSettingsIsScreenVibrationEnabled()) {
            return;
        }

        this._isShowingVibration    = true;
        this._vibrationMaxOffset    = maxOffset;
        this._vibrationTimeoutId    = Egret_Egret.setTimeout(() => {
            this.stopVibration();
        }, this, duration);
    }
    public stopVibration(): void {
        this._isShowingVibration = false;
        resetContainer(this._fieldContainer);

        if (this._vibrationTimeoutId != null) {
            Egret_Egret.clearTimeout(this._vibrationTimeoutId);
            this._vibrationTimeoutId = null;
        }
    }
    private _checkAndVibrate(): void {
        if (this._isShowingVibration) {
            const maxOffset = this._vibrationMaxOffset;
            const offsetX   = Math.random() * maxOffset * (Math.random() > 0.5 ? 1 : -1);
            const offsetY   = Math.random() * maxOffset * (Math.random() > 0.5 ? 1 : -1);
            this._fieldContainer.checkAndInitSizerInfo().addSizerOptions({
                verticalAlign   : { offset : offsetX },
                horizontalAlign : { offset : offsetY },
            });
        }
    }

    public updatePersistentText(): void {
        const war   = this._war;
        const label = this._labelPersistentText;
        if (!war?.getIsRunning()) {
            label.setText(``);
            return;
        }

        const warEventManager   = war.getWarEventManager();
        const textArray         : string[] = [];
        for (const actionId of warEventManager.getOpaIdArray()) {
            const action = warEventManager.getWarEventAction(actionId).getWeaPersistentShowText();
            if (action) {
                textArray.push(war.getWarEventManager().handleEscapeText(
                    Lang_Utils.getLanguageText({ textArray : action.getTextArray() }) ?? Lang_Constants.UndefinedError,
                ));
            }
        }
        label.setText(textArray.join(`\n`));
    }

    public zoomField(stageX: number, stageY: number, isZoomIn: boolean): void {
        this._fieldContainer.setZoomByScroll(stageX, stageY, isZoomIn ? 30 : -30);
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    // Callbacks.
    ////////////////////////////////////////////////////////////////////////////////////////////////////
    private _onNotifyLanguageChanged(): void {
        this.updatePersistentText();
    }

    private _onNotifyBwFieldZoomedByTouch(e: Egret_Egret.Event<Notifications_Mapping.Mapping["BwFieldZoomedByTouch"]>): void {
        const data = Helpers_Misc.getExisted(e.data);
        this._fieldContainer.setZoomByTouches(data.current, data.previous);
    }
    private _onNotifyBwFieldDragged(e: Egret_Egret.Event<Notifications_Mapping.Mapping["BwFieldDragged"]>): void {
        const data = Helpers_Misc.getExisted(e.data);
        this._fieldContainer.setDragByTouches(data.current, data.previous);
    }

    private _onEnterFrame(): void {
        this._checkAndVibrate();
    }
}

function resetContainer(container: Ui_Interfaces_IUiComponent.IUiComponent): void {
    container.checkAndInitSizerInfo().setSizerOptions({
        verticalAlign   : { align : Ui_Types_UiVerticalAlign.UiVerticalAlign.Middle },
        horizontalAlign : { align : Ui_Types_UiHorizontalAlign.UiHorizontalAlign.Center },
        width           : { percentage : 100 },
        height          : { percentage : 100 },
    });
}

function getPadding(war: BaseWar_Model_War.War): Padding {
    if (war instanceof ReplayWar_Model_RwWarBase.RwWarBase) {
        return Helpers_Misc.getExisted(PADDINGS.get(PaddingType.Replay));
    } else if (war instanceof MapEditor_Model_MeWar.MeWar) {
        return Helpers_Misc.getExisted(PADDINGS.get(PaddingType.MapEditor));
    } else {
        return Helpers_Misc.getExisted(PADDINGS.get(PaddingType.Default));
    }
}

export function loadBoardViewTransformId(war: BaseWar_Model_War.War): Geometries_Constants.BoardViewTransformId {
    if ((war instanceof MultiPlayerWar_Model_MpwWar.MpwWar) || (war instanceof HalfwayReplayWar_Model_HrwWar.HrwWar)) {
        const warId = war.getWarId();
        return warId == null
            ? Geometries_Constants.BoardViewTransformId.Identity
            : LocalData_Storage.getMpwBoardViewTransformId(warId);
    }

    if (war instanceof ReplayWar_Model_RwWar.RwWar) {
        const replayId = war.getRawReplayId();
        return (replayId != null) && (replayId >= 0)
            ? LocalData_Storage.getRwBoardViewTransformId(replayId)
            : Geometries_Constants.BoardViewTransformId.Identity;
    }

    if (war instanceof SinglePlayerWars_War.War) {
        const slotIndex = war.getSaveSlotIndex();
        const userId    = Users_Model.getSelfUserId();
        return (slotIndex != null) && (userId != null)
            ? LocalData_Storage.getSpwBoardViewTransformId(userId, slotIndex)
            : Geometries_Constants.BoardViewTransformId.Identity;
    }

    return Geometries_Constants.BoardViewTransformId.Identity;
}

export function saveBoardViewTransformId(war: BaseWar_Model_War.War, transformId: Geometries_Constants.BoardViewTransformId): void {
    if ((war instanceof MultiPlayerWar_Model_MpwWar.MpwWar) || (war instanceof HalfwayReplayWar_Model_HrwWar.HrwWar)) {
        const warId = war.getWarId();
        if (warId != null) {
            LocalData_Storage.setMpwBoardViewTransformId(warId, transformId);
        }
        return;
    }

    if (war instanceof ReplayWar_Model_RwWar.RwWar) {
        const replayId = war.getRawReplayId();
        if ((replayId != null) && (replayId >= 0)) {
            LocalData_Storage.setRwBoardViewTransformId(replayId, transformId);
        }
        return;
    }

    if (war instanceof SinglePlayerWars_War.War) {
        const slotIndex = war.getSaveSlotIndex();
        const userId    = Users_Model.getSelfUserId();
        if ((slotIndex != null) && (userId != null)) {
            LocalData_Storage.setSpwBoardViewTransformId(userId, slotIndex, transformId);
        }
        return;
    }
}
