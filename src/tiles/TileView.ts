import {
    type BaseWar_Model_War,
    Common_Model_CommonModel,
    GameVersions_Utils,
    Graphics_Utils,
    Helpers_Misc,
    Tiles_Tile,
    Tiles_TileViewData,
    Ui_Components_UiImage,
    Users_Model,
    VisualAssets_TileIconLayers,
    type Ui_Interfaces_IUiImage,
} from "../internalBoard.ts";

const getResolutionId = Helpers_Misc.createLazyFunc(() => GameVersions_Utils.getCurrentGameEssentialConfig().textureResolutionTypeId);
const getGridWidth    = Helpers_Misc.createLazyFunc(() => Graphics_Utils.getCurrentTextureResolutionConfig().gridWidth);
const getGridHeight   = Helpers_Misc.createLazyFunc(() => Graphics_Utils.getCurrentTextureResolutionConfig().gridHeight);

export class TileView {
    private readonly _imgBase       = new Ui_Components_UiImage.UiImage();
    private readonly _imgDecoration = new Ui_Components_UiImage.UiImage();
    private readonly _imgObject     = new Ui_Components_UiImage.UiImage();
    private readonly _imgBuff       = new Ui_Components_UiImage.UiImage();
    private readonly _imgHighlight  = new Ui_Components_UiImage.UiImage({ textureSourceName : `uncompressedColorWhite0000` });

    private readonly _viewData          = new Tiles_TileViewData.TileViewData();
    private readonly _buffIconSources   = new Array<string>();

    public constructor() {
        {
            const imgBase = this.getImgBase();
            imgBase.setIsSmoothing(false);
            // imgBase.setAnchorOffsetY(getGridHeight());
        }

        {
            const imgDecoration = this.getImgDecoration();
            imgDecoration.setIsSmoothing(false);
            // imgDecoration.setAnchorOffsetY(getGridHeight());
        }

        {
            const imgObject = this.getImgObject();
            imgObject.setIsSmoothing(false);
            // imgObject.setAnchorOffsetY(getGridHeight() * 2);
            imgObject.setAnchorOffsetY(getGridHeight());
        }

        {
            const imgBuff = this.getImgBuff();
            imgBuff.setIsSmoothing(false);
            // imgBuff.setAnchorOffsetY(getGridHeight());
        }

        {
            const imgHighlight = this.getImgHighlight();
            imgHighlight.setIsSmoothing(false);
            imgHighlight.setUnscaledManualWidth(getGridWidth());
            imgHighlight.setUnscaledManualHeight(getGridHeight());
            imgHighlight.setAlpha(0.6);
            // imgHighlight.setAnchorOffsetY(getGridHeight());
        }
    }

    public dispose(): void {
        // nothing to do
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    public updateOnNotifyTileAnimationTick(): void {
        this._refreshAnimation();
    }
    public updateOnNotifyStateIndicatorTick(): void {
        this._refreshImgBuff();
    }
    public updateOnNotifyBwOverridingSkinIdChanged(war: BaseWar_Model_War.War): void {
        const viewData = this.getViewData();
        if (this.loadViewData({
            skinId : Tiles_TileViewData.TileViewData.getNewSkinId({
                war          : war,
                playerIndex  : viewData.playerIndex,
                baseTypeId   : viewData.baseTypeId,
                objectTypeId : viewData.objectTypeId,
                hasFog       : viewData.hasFog,
                skinId       : viewData.skinId,
            }),
        })) {
            this._refreshAnimation();
        }
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    public getViewData(): Tiles_TileViewData.TileViewData {
        return this._viewData;
    }
    public loadViewData(viewData: Partial<Tiles_TileViewData.ITileViewData>, useDefaultValues = false): boolean {
        if (useDefaultValues) {
            const defaultData = new Tiles_TileViewData.TileViewData();
            defaultData.mergeFrom(viewData);
            return this.getViewData().mergeFrom(defaultData);
        } else {
            return this.getViewData().mergeFrom(viewData);
        }
    }
    public loadViewDataFromTile(tile: Tiles_Tile.Tile, war: BaseWar_Model_War.War, ignorePosition = false): boolean {
        return this.loadViewData(Tiles_TileViewData.TileViewData.generateFromTile(tile, war, ignorePosition));
    }

    private _getBuffIconSources(): string[] {
        return this._buffIconSources;
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    public refreshAllViews(): void {
        this._refreshBuffIconSources();
        this._refreshPosition();
        this._refreshAnimation();
        this._refreshImgBuff();
        this._refreshImgHighlight();
    }

    private _refreshAnimation(): void {
        const viewData = this.getViewData();
        const context  = {
            resolutionId      : getResolutionId(),
            version           : Users_Model.getSelfSettingsTextureVersion(),
            tileAnimationTick : Common_Model_CommonModel.getTileAnimationTickCount(),
        };

        {
            const imgObject = this.getImgObject();
            const spriteKey = VisualAssets_TileIconLayers.resolveTileObjectSpriteKey(
                viewData,
                context,
                Common_Model_CommonModel.getCachedTileObjectImageSource,
            );
            if (spriteKey == null) {
                imgObject.setIsVisible(false);
            } else {
                imgObject.setIsVisible(true);
                imgObject.loadSource(spriteKey);
            }
        }

        {
            const imgBase   = this.getImgBase();
            const spriteKey = VisualAssets_TileIconLayers.resolveTileBaseSpriteKey(
                viewData,
                context,
                Common_Model_CommonModel.getCachedTileBaseImageSource,
            );
            if (spriteKey == null) {
                imgBase.setIsVisible(false);
            } else {
                imgBase.setIsVisible(true);
                imgBase.loadSource(spriteKey);
            }
        }

        {
            const imgDecoration = this.getImgDecoration();
            const spriteKey     = VisualAssets_TileIconLayers.resolveTileDecorationSpriteKey(
                viewData,
                context,
                Common_Model_CommonModel.getCachedTileDecorationImageSource,
            );
            if (spriteKey == null) {
                imgDecoration.setIsVisible(false);
            } else {
                imgDecoration.setIsVisible(true);
                imgDecoration.loadSource(spriteKey);
            }
        }
    }

    private _refreshImgBuff(): void {
        const img       = this.getImgBuff();
        const spriteKey = VisualAssets_TileIconLayers.pickCycleSpriteKey(
            this._getBuffIconSources(),
            Common_Model_CommonModel.getStateIndicatorTickCount(),
        );
        if (spriteKey == null) {
            img.setIsVisible(false);
        } else {
            img.setIsVisible(true);
            img.loadSource(spriteKey);
        }
    }

    private _refreshImgHighlight(): void {
        this.getImgHighlight().setIsVisible(this.getViewData().isHighlighted);
    }

    private _refreshBuffIconSources(): void {
        const buffIconSources  = this._getBuffIconSources();
        buffIconSources.length = 0;

        const keys = VisualAssets_TileIconLayers.resolveTileBuffSpriteKeys(
            this.getViewData(),
            {
                resolutionId : getResolutionId(),
                version      : Users_Model.getSelfSettingsTextureVersion(),
            },
            Common_Model_CommonModel.getCachedTileBuffImageSource,
        );
        if (keys.length > 0) {
            buffIconSources.push(...keys);
        }
    }

    private _refreshPosition(): void {
        const viewData  = this.getViewData();
        const x         = getGridWidth() * viewData.gridX;
        const y         = getGridHeight() * viewData.gridY;
        setXy(this.getImgBase(), x, y);
        setXy(this.getImgObject(), x, y);
        setXy(this.getImgDecoration(), x, y);
        setXy(this.getImgBuff(), x, y);
        setXy(this.getImgHighlight(), x, y);
    }

    ////////////////////////////////////////////////////////////////////////////////////////////////////
    public getImgHighlight(): Ui_Interfaces_IUiImage.IUiImage {
        return this._imgHighlight;
    }
    public getImgObject(): Ui_Interfaces_IUiImage.IUiImage {
        return this._imgObject;
    }
    public getImgBuff(): Ui_Interfaces_IUiImage.IUiImage {
        return this._imgBuff;
    }
    public getImgDecoration(): Ui_Interfaces_IUiImage.IUiImage {
        return this._imgDecoration;
    }
    public getImgBase(): Ui_Interfaces_IUiImage.IUiImage {
        return this._imgBase;
    }
}

function setXy(img: Ui_Interfaces_IUiImage.IUiImage, x: number, y: number): void {
    img.setX(x);
    img.setY(y);
}
