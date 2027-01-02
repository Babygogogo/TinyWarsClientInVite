import {
    Common_View_CommonMapView,
    Geometries_Utils_BoardViewTransform,
    Geometries_Constants,
    Graphics_Utils,
    Helpers_Misc,
    Tween_Executor,
    Ui_Components_UiContainer,
    Ui_Components_UiZoomableComponent,
    Ui_Types_UiHorizontalAlign,
    Ui_Types_UiVerticalAlign,
    type AuxiliaryTypes_AuxiliaryTypes,
    type GameConfigs_GameConfig,
    type Helpers_PointerInput,
    type Ui_Interfaces_IUiZoomableMap,
} from "../../internalBoard.ts";
import type { MapRawData } from "../../proto/schema/CommonProto/Map/MapRawData.ts";
import type { SerialPlayer } from "../../proto/schema/CommonProto/WarSerialization/SerialPlayer.ts";
import type { SerialWar } from "../../proto/schema/CommonProto/WarSerialization/SerialWar.ts";

const getGridWidth  = Helpers_Misc.createLazyFunc(() => Graphics_Utils.getCurrentTextureResolutionConfig().gridWidth);
const getGridHeight = Helpers_Misc.createLazyFunc(() => Graphics_Utils.getCurrentTextureResolutionConfig().gridHeight);

export class UiZoomableMap extends Ui_Components_UiContainer.UiContainer implements Ui_Interfaces_IUiZoomableMap.IUiZoomableMap {
    private readonly _mapView           = new Common_View_CommonMapView.CommonMapView();
    private readonly _zoomableComponent = new Ui_Components_UiZoomableComponent.UiZoomableComponent();
    private _spacingForLeft             = 0;
    private _spacingForRight            = 0;
    private _spacingForTop                      = 0;
    private _spacingForBottom                   = 0;
    private _hasAppliedInitialNonZeroPaddingFit = false;

    public constructor() {
        super();

        const zoom = this._zoomableComponent;
        zoom.checkAndInitSizerInfo().setSizerOptions({
            width           : { percentage : 100 },
            height          : { percentage : 100 },
            horizontalAlign : { align : Ui_Types_UiHorizontalAlign.UiHorizontalAlign.Center },
            verticalAlign   : { align : Ui_Types_UiVerticalAlign.UiVerticalAlign.Middle },
        });
        zoom.addContent(this._mapView);
        this.addUiChild(zoom);
    }

    public showMapByMapData({ mapRawData, gameConfig, overridingPlayers }: {
        mapRawData          : MapRawData;
        gameConfig          : GameConfigs_GameConfig.GameConfig;
        overridingPlayers   : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
    }): void {
        const mapView = this._mapView;
        mapView.showMapByMapData({ mapRawData : mapRawData, gameConfig : gameConfig, overridingPlayers : overridingPlayers });

        const zoom = this._zoomableComponent;
        Tween_Executor.Executor.removeTweens(zoom);
        zoom.setContentSize(mapView.getScaledWidth(), mapView.getScaledHeight());
        this._hasAppliedInitialNonZeroPaddingFit = (this._spacingForLeft > 0)
            || (this._spacingForRight > 0)
            || (this._spacingForTop > 0)
            || (this._spacingForBottom > 0);
        zoom.fitContentToBoundary();
    }
    public async showMapByWarData({ warData, overridingPlayers, showInitialWarData }: {
        warData             : SerialWar;
        overridingPlayers   : AuxiliaryTypes_AuxiliaryTypes.Undefinable<SerialPlayer[]>;
        showInitialWarData  : boolean;
    }): Promise<void> {
        const mapView = this._mapView;
        await mapView.showMapByWarData({ warData : warData, showInitialWarData : showInitialWarData, overridingPlayers : overridingPlayers });

        const zoom = this._zoomableComponent;
        Tween_Executor.Executor.removeTweens(zoom);
        zoom.setContentSize(mapView.getScaledWidth(), mapView.getScaledHeight());
        this._hasAppliedInitialNonZeroPaddingFit = (this._spacingForLeft > 0)
            || (this._spacingForRight > 0)
            || (this._spacingForTop > 0)
            || (this._spacingForBottom > 0);
        zoom.fitContentToBoundary();
    }

    public clearMap(): void {
        const zoom = this._zoomableComponent;
        Tween_Executor.Executor.removeTweens(zoom);
        this._mapView.clear();
        zoom.setContentSize(0, 0);
        this._hasAppliedInitialNonZeroPaddingFit = false;
    }

    public getBoardViewTransformId(): Geometries_Constants.BoardViewTransformId {
        return this._mapView.getBoardViewTransformId();
    }
    public setBoardViewTransformId(transformId: Geometries_Constants.BoardViewTransformId): boolean {
        const mapView           = this._mapView;
        const mapSize           = mapView.getMapSize();
        const oldTransformId    = mapView.getBoardViewTransformId();
        if ((mapSize == null)                                                               ||
            (!Geometries_Utils_BoardViewTransform.checkIsValidBoardViewTransformId(transformId))  ||
            (transformId === oldTransformId)
        ) {
            return false;
        }

        const zoom = this._zoomableComponent;
        Tween_Executor.Executor.removeTweens(zoom);

        const gridWidth         = getGridWidth();
        const gridHeight        = getGridHeight();
        const boundaryWidth     = zoom.getUnscaledWidth() - this._spacingForLeft - this._spacingForRight;
        const boundaryHeight    = zoom.getUnscaledHeight() - this._spacingForTop - this._spacingForBottom;
        const oldContentWidth   = zoom.getContentWidth();
        const oldContentHeight  = zoom.getContentHeight();
        const oldScale          = zoom.getContentScale();
        const hasValidViewport  = (boundaryWidth > 0) && (boundaryHeight > 0) && (oldContentWidth > 0) && (oldContentHeight > 0) && (oldScale > 0);
        const oldFitScale       = hasValidViewport ? Math.min(boundaryWidth / oldContentWidth, boundaryHeight / oldContentHeight) : 0;
        const wasAtFitScale     = (!hasValidViewport) || (Math.abs(oldScale - oldFitScale) <= 1e-6);
        const centerX           = this._spacingForLeft + boundaryWidth / 2;
        const centerY           = this._spacingForTop + boundaryHeight / 2;
        const logicalCenter     = wasAtFitScale
            ? null
            : Geometries_Utils_BoardViewTransform.getLogicalContinuousGridPoint(
                ((centerX - zoom.getContentX()) / oldScale) / gridWidth,
                ((centerY - zoom.getContentY()) / oldScale) / gridHeight,
                mapSize,
                oldTransformId,
            );

        if (!mapView.setBoardViewTransformId(transformId)) {
            return false;
        }

        zoom.setContentSize(mapView.getScaledWidth(), mapView.getScaledHeight());
        if (logicalCenter == null) {
            zoom.fitContentToBoundary();
        } else {
            const newScale          = zoom.getContentScale();
            const newVisualCenter   = Geometries_Utils_BoardViewTransform.getVisualContinuousGridPoint(
                logicalCenter.x,
                logicalCenter.y,
                mapSize,
                transformId,
            );
            zoom.setContentX(zoom.getRevisedContentX(centerX - newVisualCenter.x * gridWidth * newScale), false);
            zoom.setContentY(zoom.getRevisedContentY(centerY - newVisualCenter.y * gridHeight * newScale), false);
        }

        return true;
    }
    public rotateBoardClockwise90(): boolean {
        return this.setBoardViewTransformId(Geometries_Utils_BoardViewTransform.rotateClockwise90(this.getBoardViewTransformId()));
    }
    public rotateBoardCounterClockwise90(): boolean {
        return this.setBoardViewTransformId(Geometries_Utils_BoardViewTransform.rotateCounterClockwise90(this.getBoardViewTransformId()));
    }
    public flipBoardHorizontal(): boolean {
        return this.setBoardViewTransformId(Geometries_Utils_BoardViewTransform.flipHorizontal(this.getBoardViewTransformId()));
    }
    public flipBoardVertical(): boolean {
        return this.setBoardViewTransformId(Geometries_Utils_BoardViewTransform.flipVertical(this.getBoardViewTransformId()));
    }
    public resetBoardViewTransform(): boolean {
        return this.setBoardViewTransformId(Geometries_Constants.BoardViewTransformId.Identity);
    }

    public setContentCursor(style: Helpers_PointerInput.MouseStyleType): void {
        this._zoomableComponent.setMouseStyle(style);
    }
    public setMouseWheelListenerEnabled(enabled: boolean): void {
        this._zoomableComponent.setMouseWheelListenerEnabled(enabled);
    }
    public setTouchListenerEnabled(enabled: boolean): void {
        this._zoomableComponent.setTouchListenerEnabled(enabled);
    }
    public setBoundarySpacings(left = 0, right = 0, top = 0, bottom = 0): void {
        const wasZeroPadding = (this._spacingForLeft === 0)
            && (this._spacingForRight === 0)
            && (this._spacingForTop === 0)
            && (this._spacingForBottom === 0);
        const isNonZeroPadding  = (left > 0) || (right > 0) || (top > 0) || (bottom > 0);
        this._spacingForLeft    = left;
        this._spacingForRight   = right;
        this._spacingForTop     = top;
        this._spacingForBottom  = bottom;
        this._zoomableComponent.setBoundarySpacings(left, right, top, bottom);
        if (wasZeroPadding && isNonZeroPadding && (!this._hasAppliedInitialNonZeroPaddingFit)) {
            this._hasAppliedInitialNonZeroPaddingFit = true;
            if (!this._zoomableComponent.getHasUserAdjustedScale()) {
                this._zoomableComponent.fitContentToBoundary();
            }
        }
    }
}
