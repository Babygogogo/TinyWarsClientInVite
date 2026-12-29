import {
    type AuxiliaryTypes_AuxiliaryTypes,
    type AuxiliaryTypes_GridIndex,
    type AuxiliaryTypes_MapSize,
    type BaseWar_Model_War,
    type Notifications_Mapping,
    type Notifications_Types,
    type Ui_Interfaces_IUiComponent,
    type Ui_Interfaces_IUiZoomableComponent,
    type Ui_Types_UiListener,
    Egret_Egret,
    Geometries_Constants,
    Geometries_Utils_BoardViewTransform,
    Graphics_Utils,
    Helpers_Misc,
    Lang_Constants,
    Lang_Utils,
    MapEditor_Models_MeWar,
    Notifications_Dispatcher,
    Numbers_Utils,
    ReplayWar_Model_RwWarBase,
    Stages_BoardRuntime,
    Stages_StageManager,
    Tween_Executor,
    Ui_Components_UiContainer,
    Ui_Components_UiLabel,
    Ui_Components_UiZoomableComponent,
    Ui_Types_UiHorizontalAlign,
    Ui_Types_UiVerticalAlign,
    Users_Model,
} from "../../internalBoard.ts";

const getGridWidth      = Helpers_Misc.createLazyFunc(() => Graphics_Utils.getCurrentTextureResolutionConfig().gridWidth);
const getGridHeight     = Helpers_Misc.createLazyFunc(() => Graphics_Utils.getCurrentTextureResolutionConfig().gridHeight);
const CENTRAL_PADDING                   = 120;
const PERSISTENT_TEXT_BASE_FONT_SIZE    = 12;
const PERSISTENT_TEXT_BASE_STROKE_WIDTH = 2;
const PERSISTENT_TEXT_BASE_Y            = 60;

export interface WarViewPadding {
    readonly left   : number;
    readonly right  : number;
    readonly top    : number;
    readonly bottom : number;
}

export interface WarViewCameraState {
    readonly contentX     : number;
    readonly contentY     : number;
    readonly contentScale : number;
    readonly transformId  : Geometries_Constants.BoardViewTransformId;
    readonly gridWidth    : number;
    readonly gridHeight   : number;
    readonly stageWidth   : number;
    readonly stageHeight  : number;
}

const enum PaddingType {
    Default,
    Replay,
    MapEditor,
}
const PADDINGS = new Map<PaddingType, WarViewPadding>([
    [PaddingType.Default,   {
        left   : 150,
        right  : 150,
        top    : 120,
        bottom : 20,
    }],
    [PaddingType.MapEditor, {
        left   : 90,
        right  : 90,
        top    : 120,
        bottom : 120,
    }],
    [PaddingType.Replay,    {
        left   : 150,
        right  : 150,
        top    : 60,
        bottom : 20,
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
    private _customStagePadding: WarViewPadding | null = null;
    private _isLegacyPersistentTextVisible = true;
    private _resizeBoundStage: Egret_Egret.Stage | null = null;

    private _war? : BaseWar_Model_War.War;

    private readonly _notifyListeners: Notifications_Types.Listener[] = [
        { type : "LanguageChanged",         callback : this._onNotifyLanguageChanged },
        { type : "BwFieldZoomedByTouch",    callback : this._onNotifyBwFieldZoomedByTouch },
        { type : "BwFieldDragged",          callback : this._onNotifyBwFieldDragged },
    ];
    private readonly _uiListeners: Ui_Types_UiListener.UiListener[] = [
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
            this._updatePersistentTextLayout();
            labelPersistentText.setHorizontalAlign(Ui_Types_UiHorizontalAlign.UiHorizontalAlign.Center);
            labelPersistentText.checkAndInitSizerInfo().setSizerOptions({
                horizontalAlign : { align : Ui_Types_UiHorizontalAlign.UiHorizontalAlign.Center },
            });
            labelPersistentText.setIsVisible(false);
            this.addUiChild(labelPersistentText);
        }
    }

    public init(war: BaseWar_Model_War.War): void {
        const mapSize           = war.getTileMap().getMapSize();
        const fieldContainer    = this._fieldContainer;
        this._war                           = war;
        this._boardViewTransformId          = this._initialBoardViewTransformId ?? Geometries_Utils_BoardViewTransform.loadBoardViewTransformId(war);
        this._initialBoardViewTransformId   = null;
        const padding                       = this.getEffectivePadding();
        const visualMapSize                 = this.getVisualMapSize(mapSize);
        this._updatePersistentTextLayout();
        fieldContainer.setBoundarySpacings(padding.left, padding.right, padding.top, padding.bottom);
        fieldContainer.removeAllContents();
        fieldContainer.setContentSize(
            visualMapSize.getWidth() * getGridWidth(),
            visualMapSize.getHeight() * getGridHeight(),
        );

        const fieldView = war.getField().getView();
        if (fieldView) {
            fieldContainer.addContent(Stages_BoardRuntime.asConcreteFieldView(fieldView));
        }
        fieldContainer.setContentScale(0, true);

        {
            const view = war.getWeatherManager().getView();
            if (view) {
                this._weatherContainer.addUiChild(Stages_BoardRuntime.asConcreteWeatherView(view));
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
        this._bindStageResizeListener();

        this._fieldContainer.setMouseWheelListenerEnabled(true);

        this.updatePersistentText();
    }
    public stopRunning(): void {
        Notifications_Dispatcher.removeEventListeners(this._notifyListeners, this);
        for (const listener of this._uiListeners) {
            listener.ui.removeEventListener(Helpers_Misc.getExisted(listener.eventType), listener.callback as Egret_Egret.EventListener, this);
        }
        this._unbindStageResizeListener();

        this._fieldContainer.setMouseWheelListenerEnabled(false);
    }
    public dispose(): void {
        this.stopRunning();
    }

    public getFieldContainer(): Ui_Interfaces_IUiZoomableComponent.IUiZoomableComponent {
        return this._fieldContainer;
    }

    public setSafeAreaPadding(padding: WarViewPadding | null): void {
        this._customStagePadding = padding != null ? _normalizePadding(padding) : null;
        const effective = this.getEffectivePadding();
        this._fieldContainer.setBoundarySpacings(effective.left, effective.right, effective.top, effective.bottom);
    }

    public getEffectivePadding(): WarViewPadding {
        if (this._customStagePadding != null) {
            return this._customStagePadding;
        }
        const basePadding = this._war != null
            ? getPadding(this._war)
            : Helpers_Misc.getExisted(PADDINGS.get(PaddingType.Default));
        if (!_isViewportAdapterMode()) {
            return basePadding;
        }
        const visualScale = _getViewportVisualScale();
        const stage       = Stages_StageManager?.getStage?.();
        const stageWidth  = stage?.stageWidth ?? 0;
        const stageHeight = stage?.stageHeight ?? 0;
        return Object.freeze({
            left   : _resolveViewportAxisPadding(basePadding.left, visualScale, stageWidth),
            right  : _resolveViewportAxisPadding(basePadding.right, visualScale, stageWidth),
            top    : _resolveViewportAxisPadding(basePadding.top, visualScale, stageHeight),
            bottom : _resolveViewportAxisPadding(basePadding.bottom, visualScale, stageHeight),
        });
    }

    public getFocusCentralPadding(): number {
        if (!_isViewportAdapterMode()) {
            return CENTRAL_PADDING;
        }
        return Math.round(CENTRAL_PADDING * _getViewportVisualScale());
    }

    public getCameraState(): WarViewCameraState {
        const container = this._fieldContainer;
        const stage     = Stages_StageManager.getStage();
        return Object.freeze({
            contentX     : container.getContentX(),
            contentY     : container.getContentY(),
            contentScale : container.getContentScale(),
            transformId  : this._boardViewTransformId,
            gridWidth    : getGridWidth(),
            gridHeight   : getGridHeight(),
            stageWidth   : stage?.stageWidth ?? 0,
            stageHeight  : stage?.stageHeight ?? 0,
        });
    }

    public setInitialBoardViewTransformId(transformId: AuxiliaryTypes_AuxiliaryTypes.Undefinable<Geometries_Constants.BoardViewTransformId>): void {
        this._initialBoardViewTransformId = (transformId != null) && (Geometries_Utils_BoardViewTransform.checkIsValidBoardViewTransformId(transformId))
            ? transformId
            : null;
    }

    public getBoardViewTransformId(): Geometries_Constants.BoardViewTransformId {
        return this._boardViewTransformId;
    }
    public saveBoardViewTransformId(): void {
        const war = this._war;
        if (war != null) {
            Geometries_Utils_BoardViewTransform.saveBoardViewTransformId(war, this._boardViewTransformId);
        }
    }
    public setBoardViewTransformId(transformId: Geometries_Constants.BoardViewTransformId): boolean {
        const war = this._war;
        if ((war == null)                                                                   ||
            (war.getIsExecutingAction())                                                    ||
            (war.getActionPlanner()?.checkIsStateRequesting())                              ||
            (!Geometries_Utils_BoardViewTransform.checkIsValidBoardViewTransformId(transformId))  ||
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
        const logicalCenter     = Geometries_Utils_BoardViewTransform.getLogicalContinuousGridPoint(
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

        const newVisualCenter   = Geometries_Utils_BoardViewTransform.getVisualContinuousGridPoint(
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
        return this.setBoardViewTransformId(Geometries_Utils_BoardViewTransform.rotateClockwise90(this._boardViewTransformId));
    }
    public rotateBoardCounterClockwise90(): boolean {
        return this.setBoardViewTransformId(Geometries_Utils_BoardViewTransform.rotateCounterClockwise90(this._boardViewTransformId));
    }
    public flipBoardHorizontal(): boolean {
        return this.setBoardViewTransformId(Geometries_Utils_BoardViewTransform.flipHorizontal(this._boardViewTransformId));
    }
    public flipBoardVertical(): boolean {
        return this.setBoardViewTransformId(Geometries_Utils_BoardViewTransform.flipVertical(this._boardViewTransformId));
    }
    public resetBoardViewTransform(): boolean {
        return this.setBoardViewTransformId(Geometries_Constants.BoardViewTransformId.Identity);
    }

    public getVisualMapSize(mapSize: AuxiliaryTypes_MapSize.MapSize): AuxiliaryTypes_MapSize.MapSize {
        return Geometries_Utils_BoardViewTransform.getVisualMapSize(mapSize, this._boardViewTransformId);
    }
    public getVisualGridIndex(
        gridIndex   : AuxiliaryTypes_GridIndex.GridIndex,
        mapSize     : AuxiliaryTypes_MapSize.MapSize,
    ): AuxiliaryTypes_GridIndex.GridIndex {
        return Geometries_Utils_BoardViewTransform.getVisualGridIndex(gridIndex, mapSize, this._boardViewTransformId);
    }
    public getLogicalGridIndex(
        visualGridIndex : AuxiliaryTypes_GridIndex.GridIndex,
        mapSize         : AuxiliaryTypes_MapSize.MapSize,
    ): AuxiliaryTypes_GridIndex.GridIndex {
        return Geometries_Utils_BoardViewTransform.getLogicalGridIndex(visualGridIndex, mapSize, this._boardViewTransformId);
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
        const customPadding     = this._customStagePadding;
        let left                : number;
        let right               : number;
        let top                 : number;
        let bottom              : number;
        if (customPadding != null) {
            left   = customPadding.left;
            right  = customPadding.right;
            top    = customPadding.top;
            bottom = customPadding.bottom;
        } else if (_isViewportAdapterMode()) {
            const visualScale = _getViewportVisualScale();
            const horizontal  = _resolveViewportAxisPadding(CENTRAL_PADDING, visualScale, stageWidth);
            const vertical    = _resolveViewportAxisPadding(CENTRAL_PADDING, visualScale, stageHeight);
            left   = horizontal;
            right  = horizontal;
            top    = vertical;
            bottom = vertical;
        } else {
            left   = CENTRAL_PADDING;
            right  = CENTRAL_PADDING;
            top    = CENTRAL_PADDING;
            bottom = CENTRAL_PADDING;
        }
        const minX              = left + currX - topLeftPoint.x;
        const maxX              = stageWidth - right + currX - bottomRightPoint.x;
        const newX              = minX > maxX
            ? Math.max(0, Math.min(stageWidth, (left + stageWidth - right) / 2))
            : Numbers_Utils.getValueInRange({
                minValue : minX,
                maxValue : maxX,
                rawValue : currX,
            });
        const minY              = top + currY - topLeftPoint.y;
        const maxY              = stageHeight - bottom + currY - bottomRightPoint.y;
        const newY              = minY > maxY
            ? Math.max(0, Math.min(stageHeight, (top + stageHeight - bottom) / 2))
            : Numbers_Utils.getValueInRange({
                minValue : minY,
                maxValue : maxY,
                rawValue : currY,
            });
        const newPoint  = this._getRevisedContentPointForMoveGrid(gridIndex, newX, newY);
        container.tweenContentToPoint(newPoint.x, newPoint.y, false);
    }
    public moveGridToCenter(gridIndex: AuxiliaryTypes_GridIndex.GridIndex): void {
        const stage         = Stages_StageManager.getStage();
        const customPadding = this._customStagePadding;
        if (customPadding == null) {
            this._moveGridToPoint(gridIndex, stage.stageWidth / 2, stage.stageHeight / 2);
            return;
        }
        const targetX = Math.max(0, Math.min(stage.stageWidth, (customPadding.left + stage.stageWidth - customPadding.right) / 2));
        const targetY = Math.max(0, Math.min(stage.stageHeight, (customPadding.top + stage.stageHeight - customPadding.bottom) / 2));
        this._moveGridToPoint(gridIndex, targetX, targetY);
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
            const maxOffset = this._vibrationMaxOffset * _getViewportVisualScale();
            const offsetX   = Math.random() * maxOffset * (Math.random() > 0.5 ? 1 : -1);
            const offsetY   = Math.random() * maxOffset * (Math.random() > 0.5 ? 1 : -1);
            this._fieldContainer.checkAndInitSizerInfo().addSizerOptions({
                verticalAlign   : { offset : offsetX },
                horizontalAlign : { offset : offsetY },
            });
        }
    }

    public getIsLegacyPersistentTextVisible(): boolean {
        return this._isLegacyPersistentTextVisible;
    }

    public setLegacyPersistentTextVisible(visible: boolean): void {
        this._isLegacyPersistentTextVisible = visible;
        const label = this._labelPersistentText;
        label.setIsVisible(visible && (label.getText().trim() !== ``));
    }

    public updatePersistentText(): void {
        const war   = this._war;
        const label = this._labelPersistentText;
        if (!war?.getIsRunning()) {
            label.setText(``);
            label.setIsVisible(false);
            return;
        }

        const text = extractPersistentTextLines(war).join(`\n`);
        label.setText(text);
        label.setIsVisible(this._isLegacyPersistentTextVisible && (text.trim() !== ``));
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

    private _onNotifyBwFieldZoomedByTouch(data: Notifications_Mapping.Mapping["BwFieldZoomedByTouch"]): void {
        this._fieldContainer.setZoomByTouches(data.current, data.previous);
    }
    private _onNotifyBwFieldDragged(data: Notifications_Mapping.Mapping["BwFieldDragged"]): void {
        this._fieldContainer.setDragByTouches(data.current, data.previous);
    }

    private _onEnterFrame(): void {
        this._checkAndVibrate();
    }

    private _bindStageResizeListener(): void {
        this._unbindStageResizeListener();
        const stage     = Stages_StageManager?.getStage?.();
        const eventType = Egret_Egret?.Event?.RESIZE;
        if ((stage != null) && (eventType != null) && (typeof stage.addEventListener === "function")) {
            stage.addEventListener(eventType, this._onStageResize, this);
            this._resizeBoundStage = stage;
        }
    }

    private _unbindStageResizeListener(): void {
        const stage     = this._resizeBoundStage;
        const eventType = Egret_Egret?.Event?.RESIZE;
        if ((stage != null) && (eventType != null) && (typeof stage.removeEventListener === "function")) {
            stage.removeEventListener(eventType, this._onStageResize, this);
        }
        this._resizeBoundStage = null;
    }

    private _updatePersistentTextLayout(): void {
        const visualScale = _getViewportVisualScale();
        const label       = this._labelPersistentText;
        label.setFontSize(Math.max(1, Math.round(PERSISTENT_TEXT_BASE_FONT_SIZE * visualScale)));
        label.setStrokeWidth(Math.max(1, Math.round(PERSISTENT_TEXT_BASE_STROKE_WIDTH * visualScale)));
        label.setY(Math.round(PERSISTENT_TEXT_BASE_Y * visualScale));
    }

    private _onStageResize(): void {
        if (this._customStagePadding == null) {
            const effective = this.getEffectivePadding();
            this._fieldContainer.setBoundarySpacings(effective.left, effective.right, effective.top, effective.bottom);
        }
        this._updatePersistentTextLayout();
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

function _normalizePadding(padding: WarViewPadding): WarViewPadding {
    return Object.freeze({
        left   : Number.isFinite(padding.left) ? Math.max(0, padding.left) : 0,
        right  : Number.isFinite(padding.right) ? Math.max(0, padding.right) : 0,
        top    : Number.isFinite(padding.top) ? Math.max(0, padding.top) : 0,
        bottom : Number.isFinite(padding.bottom) ? Math.max(0, padding.bottom) : 0,
    });
}

// Local until M5 moves this helper into WarHudStore as the single source of truth.
function extractPersistentTextLines(war: BaseWar_Model_War.War): readonly string[] {
    if (!war.getIsRunning()) {
        return [];
    }

    const warEventManager = war.getWarEventManager();
    const textArray       : string[] = [];
    for (const actionId of warEventManager.getOpaIdArray()) {
        const action = warEventManager.getWarEventAction(actionId).getWeaPersistentShowText();
        if (action) {
            textArray.push(warEventManager.handleEscapeText(
                Lang_Utils.getLanguageText({ textArray : action.getTextArray() }) ?? Lang_Constants.UndefinedError,
            ));
        }
    }
    return textArray;
}

function getPadding(war: BaseWar_Model_War.War): WarViewPadding {
    if (war instanceof ReplayWar_Model_RwWarBase.RwWarBase) {
        return Helpers_Misc.getExisted(PADDINGS.get(PaddingType.Replay));
    } else if (war instanceof MapEditor_Models_MeWar.MeWar) {
        return Helpers_Misc.getExisted(PADDINGS.get(PaddingType.MapEditor));
    } else {
        return Helpers_Misc.getExisted(PADDINGS.get(PaddingType.Default));
    }
}

function _getViewportVisualScale(): number {
    const rawScale = Stages_StageManager?.getViewportVisualScale?.();
    return (typeof rawScale === "number") && Number.isFinite(rawScale) && (rawScale > 0)
        ? rawScale
        : 1;
}

function _isViewportAdapterMode(): boolean {
    return Stages_StageManager?.getScreenAdapterMode?.() === "viewport";
}

function _resolveViewportAxisPadding(base: number, visualScale: number, axisSize: number): number {
    if (!Number.isFinite(axisSize) || (axisSize <= 0)) {
        return base;
    }
    return Math.min(Math.round(base * visualScale), Math.floor(axisSize * 0.25));
}
