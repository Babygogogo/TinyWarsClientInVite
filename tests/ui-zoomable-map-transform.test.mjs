import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import ts from "typescript";
import { loadModules } from "./helpers/load-modules.mjs";

const GRID_WIDTH    = 24;
const GRID_HEIGHT   = 24;

const runtime = (async () => {
    const loadProto = await loadModules(fileURLToPath(new URL("../src/proto/schema/CommonProto/Structure/GridIndex.ts", import.meta.url)));
    const proto     = await loadProto(fileURLToPath(new URL("../src/proto/schema/CommonProto/Structure/GridIndex.ts", import.meta.url)));

    class FakeNode {
        constructor() {
            this.x          = 0;
            this.y          = 0;
            this.width      = 0;
            this.height     = 0;
            this.scaleX     = 1;
            this.scaleY     = 1;
            this.visible    = true;
            this.parent     = null;
            this.$children  = [];
            this._unscaledManualWidth   = undefined;
            this._unscaledManualHeight  = undefined;
            this._sizerInfo = {
                setSizerOptions : () => {},
                addSizerOptions : () => {},
            };
            this._eventAgent = {
                addPointerEventListener     : () => {},
                removePointerEventListener  : () => {},
                addUiCommonEventListener    : () => {},
                removeUiCommonEventListener : () => {},
            };
        }
        get numChildren() {
            return this.$children.length;
        }
        addChild(child) {
            if (child.parent && child.parent !== this) {
                child.parent.removeChild(child);
            }
            const idx = this.$children.indexOf(child);
            if (idx >= 0) {
                this.$children.splice(idx, 1);
            }
            this.$children.push(child);
            child.parent = this;
            return child;
        }
        addChildAt(child, index) {
            if (child.parent && child.parent !== this) {
                child.parent.removeChild(child);
            }
            const idx = this.$children.indexOf(child);
            if (idx >= 0) {
                this.$children.splice(idx, 1);
            }
            this.$children.splice(index, 0, child);
            child.parent = this;
            return child;
        }
        removeChild(child) {
            const idx = this.$children.indexOf(child);
            if (idx >= 0) {
                this.$children.splice(idx, 1);
                child.parent = null;
            }
            return child;
        }
        removeChildAt(index) {
            const [child] = this.$children.splice(index, 1);
            if (child) {
                child.parent = null;
            }
            return child;
        }
        removeChildren() {
            for (const child of this.$children) {
                child.parent = null;
            }
            this.$children.length = 0;
        }
        getChildAt(index) {
            return this.$children[index];
        }
        setChildIndex(child, index) {
            const idx = this.$children.indexOf(child);
            if (idx >= 0) {
                this.$children.splice(idx, 1);
                this.$children.splice(index, 0, child);
            }
        }
        getUiChildAt(index) {
            return this.getChildAt(index);
        }
        getUiChildren() {
            return this.$children;
        }
        addUiChild(child) {
            return this.addChild(child);
        }
        addUiChildAt(child, index) {
            return this.addChildAt(child, index);
        }
        removeUiChild(child) {
            return this.removeChild(child);
        }
        removeUiChildren() {
            const children = this.$children.concat();
            this.removeChildren();
            return children;
        }
        setUiChildIndex(child, index) {
            this.setChildIndex(child, index);
        }
        getParent() {
            return this.parent ?? undefined;
        }
        checkAndInitSizerInfo() {
            return this._sizerInfo;
        }
        getEventAgent() {
            return this._eventAgent;
        }
        setIsTouchChildrenEnabled() {}
        setIsTouchEnabled() {}
        getIsTouchEnabled() {
            return false;
        }
        setMouseStyle() {}
        setIsVisible(visible) {
            this.visible = visible;
        }
        getIsVisible() {
            return this.visible;
        }
        getX() {
            return this.x;
        }
        setX(x) {
            this.x = x;
        }
        getY() {
            return this.y;
        }
        setY(y) {
            this.y = y;
        }
        getScaleX() {
            return this.scaleX;
        }
        setScaleX(scaleX) {
            this.scaleX = scaleX;
        }
        getScaleY() {
            return this.scaleY;
        }
        setScaleY(scaleY) {
            this.scaleY = scaleY;
        }
        getUnscaledManualWidth() {
            return this._unscaledManualWidth;
        }
        setUnscaledManualWidth(width) {
            if (this._unscaledManualWidth === width) {
                return false;
            }
            this._unscaledManualWidth = width;
            this.width = width ?? NaN;
            return true;
        }
        getUnscaledManualHeight() {
            return this._unscaledManualHeight;
        }
        setUnscaledManualHeight(height) {
            if (this._unscaledManualHeight === height) {
                return false;
            }
            this._unscaledManualHeight = height;
            this.height = height ?? NaN;
            return true;
        }
        getUnscaledWidth() {
            return this._unscaledManualWidth ?? this.width;
        }
        getScaledWidth() {
            return this.getUnscaledWidth() * this.scaleX;
        }
        getUnscaledHeight() {
            return this._unscaledManualHeight ?? this.height;
        }
        getScaledHeight() {
            return this.getUnscaledHeight() * this.scaleY;
        }
        applySizeFromSizerInfo(width, height) {
            let isUpdated = false;
            if ((width != null) && (Number.isFinite(width))) {
                isUpdated ||= (this.scaleX !== 1) || (this.width !== width) || (this._unscaledManualWidth !== width);
                this.scaleX = 1;
                this.width  = width;
                this._unscaledManualWidth = width;
            }
            if ((height != null) && (Number.isFinite(height))) {
                isUpdated ||= (this.scaleY !== 1) || (this.height !== height) || (this._unscaledManualHeight !== height);
                this.scaleY = 1;
                this.height = height;
                this._unscaledManualHeight = height;
            }
            return isUpdated;
        }
        localToGlobal(x, y) {
            let gx = x;
            let gy = y;
            let cur = this;
            while (cur) {
                gx = gx * cur.scaleX + cur.x;
                gy = gy * cur.scaleY + cur.y;
                cur = cur.parent;
            }
            return { x : gx, y : gy };
        }
        globalToLocal(x, y) {
            const chain = [];
            let cur = this;
            while (cur) {
                chain.push(cur);
                cur = cur.parent;
            }
            let lx = x;
            let ly = y;
            for (let i = chain.length - 1; i >= 0; --i) {
                const node = chain[i];
                lx = (lx - node.x) / node.scaleX;
                ly = (ly - node.y) / node.scaleY;
            }
            return { x : lx, y : ly };
        }
    }

    const tweenRemovedTargets = [];
    const mockGameConfig = {
        getUnitTemplateCfg(unitTypeId) {
            // 0: Infantry (Ground = 1), 16: Fighter (Air = 2), 20: Cruiser (Sea = 0)
            const layer = unitTypeId === 16 ? 2 : (unitTypeId === 20 ? 0 : 1);
            return {
                getLayer                : () => layer,
                getMaxFuel              : () => 99,
                getPrimaryWeaponMaxAmmo : () => 9,
                getFlareMaxAmmo         : () => 0,
                getMaxProduceMaterial   : () => 0,
                getMaxBuildMaterial     : () => 0,
            };
        },
    };

    const internal = {
        Graphics_Utils : {
            getCurrentTextureResolutionConfig : () => ({ gridWidth : GRID_WIDTH, gridHeight : GRID_HEIGHT }),
        },
        Maps_Constants : {},
        Players_Constants : {
            PlayerIndex : {
                Neutral : 0,
                First   : 1,
                Max     : 4,
            },
        },
        CoSkills_Constants : {
            SkillTypeId : {
                Passive : 0,
            },
        },
        ForceSkins_Constants : {
            SkinId : {
                Neutral : 0,
                First   : 1,
            },
        },
        ForceSkins_Utils : {
            getDefaultSkinId : (playerIndex) => playerIndex,
        },
        Units_Constants : {
            Hp              : { MaxNormalizedHp : 10 },
            AnimationTypeId : { Stand : 0 },
            ActionStateId   : { Acted : 1 },
            DisplayLayerId  : { Sea : 0, Ground : 1, Air : 2 },
            UnitTypeId      : { First : 0 },
        },
        Units_Utils_Common : {
            getNormalizedHp             : (hp) => Math.ceil((hp ?? 100) / 10),
            checkIsFuelInShort          : () => false,
            checkIsPrimaryAmmoInShort   : () => false,
            checkIsFlareAmmoInShort     : () => false,
            checkIsProduceMaterialInShort : () => false,
            checkIsBuildMaterialInShort : () => false,
        },
        BaseWar_Model_War   : {},
        ReplayWar_Model_RwWar : { RwWar : class {} },
        Tiles_Tile          : {},
        Units_Unit          : {},
        GameConfigs_GameConfig : {},
        Helpers_PointerInput : {
            PointerEventType : {},
            MouseStyleType   : { Pointer : 1 },
        },
        Ui_Types_UiHorizontalAlign  : { UiHorizontalAlign : { Center : 1 } },
        Ui_Types_UiVerticalAlign    : { UiVerticalAlign : { Middle : 1 } },
        Ui_Types_UiCommonEventType  : { UiCommonEventType : { AddedToStage : "added", RemovedFromStage : "removed" } },
        Ui_Components_UiContainerBase : { UiContainerBase : FakeNode },
        Ui_Components_UiContainer     : { UiContainer : FakeNode },
        Notifications_Dispatcher : {
            dispatch            : () => {},
            addEventListeners   : () => {},
            removeEventListeners : () => {},
        },
        Tween_Executor : {
            Executor : {
                removeTweens : (target) => {
                    tweenRemovedTargets.push(target);
                },
                get : () => ({ to : () => ({}) }),
            },
            __removedTargets : tweenRemovedTargets,
        },
        Users_Model : {
            getSelfSettingsIsShowGridBorder : () => true,
        },
        Campaigns_Mains_Provider    : {},
        NormalMap_Model_NormalMapModel : {},
        Helpers_ProtoSchema_WarSerialization_SerialWar : {
            getNormalMapId : () => null,
        },
        GameConfigs_Provider : {
            getGameConfig : async () => mockGameConfig,
            __mockGameConfig : mockGameConfig,
        },
        Utils_ClientErrorCode : {
            ClientErrorCode : { WarMapView_AddUnit_00 : 1 },
        },
        Maps_Views_MapBorder : {
            MapBorder : class extends FakeNode {
                constructor() {
                    super();
                    this.lastRefreshSize = null;
                }
                refresh(mapSize) {
                    this.lastRefreshSize = mapSize.clone();
                }
            },
        },
        Maps_Views_GridBorder : {
            GridBorder : class extends FakeNode {
                constructor() {
                    super();
                    this.lastRefreshSize = null;
                }
                refresh(mapSize) {
                    this.lastRefreshSize = mapSize.clone();
                }
            },
        },
    };

    function loadSource(filename) {
        const source    = readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), "utf8");
        const compiled  = ts.transpileModule(source, {
            compilerOptions : {
                target : ts.ScriptTarget.ES2023,
                module : ts.ModuleKind.CommonJS,
            },
        }).outputText;
        const context = {
            exports : {},
            require(specifier) {
                if (/\/internal(?:Board)?(?:\.ts)?$/.test(specifier)) {
                    return internal;
                }
                if (/\/proto\//.test(specifier)) {
                    return proto;
                }
                throw new Error(`Unexpected require in ${filename}: ${specifier}`);
            },
        };
        vm.runInNewContext(compiled, context);
        return context.exports;
    }

    for (const [name, filename] of Object.entries({
        Helpers_Misc                    : "helpers/Misc",
        Helpers_Collection              : "helpers/Collection",
        Numbers_Constants               : "numbers/Constants",
        Numbers_Utils                   : "numbers/Utils",
        Geometries_Constants            : "geometries/Constants",
        Geometries_Utils_Common         : "geometries/utils/Common",
        AuxiliaryTypes_GridIndex        : "auxiliaryTypes/GridIndex",
        AuxiliaryTypes_MapSize          : "auxiliaryTypes/MapSize",
        Tiles_Constants_Common          : "tiles/constants/Common",
        TileBases_Utils                 : "tileBases/Utils",
        TileDecorations_Utils           : "tileDecorations/Utils",
        TileObjects_Utils               : "tileObjects/Utils",
        Geometries_Utils_BoardViewTransform   : "geometries/utils/BoardViewTransform",
        Tiles_TileViewData              : "tiles/TileViewData",
        Units_UnitViewData              : "units/UnitViewData",
    })) {
        internal[name] = loadSource(filename);
    }

    class FakeTileView {
        constructor() {
            this._viewData      = new internal.Tiles_TileViewData.TileViewData();
            this._imgBase       = new FakeNode();
            this._imgDecoration = new FakeNode();
            this._imgObject     = new FakeNode();
        }
        dispose() {}
        getViewData() {
            return this._viewData;
        }
        loadViewData(viewData, useDefaultValues = false) {
            if (useDefaultValues) {
                const defaultData = new internal.Tiles_TileViewData.TileViewData();
                defaultData.mergeFrom(viewData);
                return this._viewData.mergeFrom(defaultData);
            }
            return this._viewData.mergeFrom(viewData);
        }
        refreshAllViews() {
            const x = this._viewData.gridX * GRID_WIDTH;
            const y = this._viewData.gridY * GRID_HEIGHT;
            this._imgBase.setX(x);
            this._imgBase.setY(y);
            this._imgDecoration.setX(x);
            this._imgDecoration.setY(y);
            this._imgObject.setX(x);
            this._imgObject.setY(y);
        }
        getImgBase() {
            return this._imgBase;
        }
        getImgDecoration() {
            return this._imgDecoration;
        }
        getImgObject() {
            return this._imgObject;
        }
    }

    class FakeUnitView extends FakeNode {
        constructor() {
            super();
            this._viewData = new internal.Units_UnitViewData.UnitViewData();
        }
        getViewData() {
            return this._viewData;
        }
        loadViewData(viewData) {
            return this._viewData.mergeFrom(viewData);
        }
        refreshAllViews() {
            this.setX(this._viewData.gridX * GRID_WIDTH);
            this.setY(this._viewData.gridY * GRID_HEIGHT);
        }
    }

    internal.Tiles_TileViewPool = {
        TileViewPool : {
            getInstance : () => ({
                acquire : () => new FakeTileView(),
                release : () => {},
            }),
        },
    };
    internal.Units_UnitViewPool = {
        UnitViewPool : {
            getInstance : () => ({
                acquire : () => new FakeUnitView(),
                release : () => {},
            }),
        },
    };

    for (const [name, filename] of Object.entries({
        Common_View_CommonMapView           : "common/view/CommonMapView",
        Ui_Components_UiZoomableComponent   : "ui/components/UiZoomableComponent",
        Ui_Components_UiZoomableMap         : "ui/components/UiZoomableMap",
    })) {
        internal[name] = loadSource(filename);
    }

    return internal;
})();

function makeTile({ x, y, baseType = 1, baseShapeId = 0, decorationType = 0, decorationShapeId = 0, objectType = 0, objectShapeId = 0, playerIndex = 0 }) {
    return {
        getGridIndex         : () => ({ getX : () => x, getY : () => y }),
        getBaseType          : () => baseType,
        getBaseShapeId       : () => baseShapeId,
        getDecorationType    : () => decorationType,
        getDecorationShapeId : () => decorationShapeId,
        getObjectType        : () => objectType,
        getObjectShapeId     : () => objectShapeId,
        getPlayerIndex       : () => playerIndex,
    };
}

function makeUnit({ unitId, unitType, x, y, playerIndex = 1, loaderUnitId = null }) {
    return {
        getUnitId               : () => unitId,
        getUnitType             : () => unitType,
        getGridIndex            : () => ({ getX : () => x, getY : () => y }),
        getPlayerIndex          : () => playerIndex,
        getLoaderUnitId         : () => loaderUnitId,
        getCurrentHp            : () => 100,
        getActionState          : () => 0,
        getCurrentPromotion     : () => 0,
        getIsCoOnboard          : () => false,
        getCurrentFuel          : () => 50,
        getPrimaryWeaponCurrentAmmo : () => 5,
        getFlareCurrentAmmo     : () => 0,
        getCurrentProduceMaterial : () => 0,
        getCurrentBuildMaterial : () => 0,
        getIsDiving             : () => false,
        getBuffArray            : () => [],
    };
}

function makeMapRawData({ width = 5, height = 3, tiles, units }) {
    return {
        getMapWidth      : () => width,
        getMapHeight     : () => height,
        getTileDataArray : () => tiles,
        getUnitDataArray : () => units,
    };
}

function makeWarData({ width = 5, height = 3, tiles, units }) {
    const players = [
        { getPlayerIndex : () => 0, getUnitAndTileSkinId : () => 0, getCoUsingSkillType : () => 0 },
        { getPlayerIndex : () => 1, getUnitAndTileSkinId : () => 1, getCoUsingSkillType : () => 0 },
    ];
    return {
        getSettingsForSfw    : () => null,
        getSettingsForMfw    : () => null,
        getSettingsForCaw    : () => null,
        getSettingsForCommon : () => ({ getConfigVersion : () => "1" }),
        getPlayerManager     : () => ({ getPlayers : () => players }),
        getField             : () => ({
            getTileMap : () => ({ getTiles : () => tiles }),
            getUnitMap : () => ({ getUnits : () => units }),
        }),
    };
}

function buildSample5x3Data() {
    // 5x3 map: include directional CannonUp (objectType=27) at (0, 0),
    // directional Road/Beach decoration (decorationType=1, shapeId=1 -> rotates),
    // directional Base (Sea=2, shapeId=1), and another tall object at (4, 2)
    const tiles = [];
    for (let y = 0; y < 3; ++y) {
        for (let x = 0; x < 5; ++x) {
            if (x === 0 && y === 0) {
                tiles.push(makeTile({ x, y, baseType : 2, baseShapeId : 1, decorationType : 1, decorationShapeId : 1, objectType : 27, objectShapeId : 0, playerIndex : 1 }));
            } else if (x === 4 && y === 2) {
                tiles.push(makeTile({ x, y, baseType : 1, baseShapeId : 0, objectType : 1, objectShapeId : 0, playerIndex : 1 }));
            } else {
                tiles.push(makeTile({ x, y }));
            }
        }
    }
    const units = [
        makeUnit({ unitId : 1, unitType : 0, x : 0, y : 0, playerIndex : 1 }), // Ground
        makeUnit({ unitId : 2, unitType : 0, x : 4, y : 2, playerIndex : 1 }), // Ground
        makeUnit({ unitId : 3, unitType : 16, x : 2, y : 1, playerIndex : 1 }), // Air
        makeUnit({ unitId : 4, unitType : 20, x : 3, y : 0, playerIndex : 1 }), // Sea
        makeUnit({ unitId : 5, unitType : 0, x : 0, y : 0, playerIndex : 1, loaderUnitId : 1 }), // Loaded -> ignored
    ];
    return { tiles : tiles, units : units };
}

test("UiZoomableMap rotates and flips 5x3 map tiles, directional objects, borders, z-order, and units", async () => {
    const internal      = await runtime;
    const Transform     = internal.Geometries_Utils_BoardViewTransform;
    const TransformId   = internal.Geometries_Constants.BoardViewTransformId;
    const MapSize       = internal.AuxiliaryTypes_MapSize.MapSize;
    const zoomMap       = new internal.Ui_Components_UiZoomableMap.UiZoomableMap();
    const zoom          = zoomMap._zoomableComponent;
    const mapView       = zoomMap._mapView;

    zoom.applySizeFromSizerInfo(480, 320);

    const { tiles, units } = buildSample5x3Data();
    zoomMap.showMapByMapData({
        mapRawData        : makeMapRawData({ width : 5, height : 3, tiles : tiles, units : units }),
        gameConfig        : internal.GameConfigs_Provider.__mockGameConfig,
        overridingPlayers : undefined,
    });

    assert.equal(zoomMap.getBoardViewTransformId(), TransformId.Identity);
    assert.equal(mapView.getScaledWidth(), 5 * GRID_WIDTH);
    assert.equal(mapView.getScaledHeight(), 3 * GRID_HEIGHT);

    const cannonEntry = mapView._tileMapView._tileEntryList.find(e => e.logicalGridX === 0 && e.logicalGridY === 0);
    const hqEntry     = mapView._tileMapView._tileEntryList.find(e => e.logicalGridX === 4 && e.logicalGridY === 2);
    assert.ok(cannonEntry);
    assert.ok(hqEntry);

    // Rotate CW 90 -> Rotate90 (3x5)
    assert.equal(zoomMap.rotateBoardClockwise90(), true);
    assert.equal(zoomMap.getBoardViewTransformId(), TransformId.Rotate90);
    assert.equal(mapView.getScaledWidth(), 3 * GRID_WIDTH);
    assert.equal(mapView.getScaledHeight(), 5 * GRID_HEIGHT);
    assert.equal(mapView._tileMapView._mapBorder.lastRefreshSize.getWidth(), 3);
    assert.equal(mapView._tileMapView._mapBorder.lastRefreshSize.getHeight(), 5);
    assert.equal(mapView._tileMapView._gridBorder.lastRefreshSize.getWidth(), 3);
    assert.equal(mapView._tileMapView._gridBorder.lastRefreshSize.getHeight(), 5);

    // Cannon (0,0) on 5x3 under Rotate90 -> visual (2, 0), objectType 27 (Up) -> 30 (Right), skin preserved
    assert.equal(cannonEntry.tileView.getViewData().gridX, 2);
    assert.equal(cannonEntry.tileView.getViewData().gridY, 0);
    assert.equal(cannonEntry.tileView.getViewData().objectTypeId, 30);
    assert.equal(cannonEntry.tileView.getViewData().playerIndex, 1);
    assert.equal(cannonEntry.tileView.getViewData().skinId, 1);
    assert.equal(
        cannonEntry.tileView.getViewData().baseShapeId,
        Transform.getVisualTileBaseShapeId(2, 1, TransformId.Rotate90),
    );
    assert.equal(
        cannonEntry.tileView.getViewData().decorationShapeId,
        Transform.getVisualTileDecorationShapeId(1, 1, TransformId.Rotate90),
    );

    // HQ (4,2) under Rotate90 -> visual (0, 4)
    assert.equal(hqEntry.tileView.getViewData().gridX, 0);
    assert.equal(hqEntry.tileView.getViewData().gridY, 4);

    // _objectLayer z-order must be sorted by (visualY, visualX)
    const objChildren = mapView._tileMapView._objectLayer.getUiChildren();
    assert.equal(objChildren.indexOf(cannonEntry.tileView.getImgObject()) < objChildren.indexOf(hqEntry.tileView.getImgObject()), true);

    // Rotate CW 90 again -> Rotate180 (5x3): HQ at (0, 0) comes BEFORE Cannon at (4, 2) in _objectLayer!
    assert.equal(zoomMap.rotateBoardClockwise90(), true);
    assert.equal(zoomMap.getBoardViewTransformId(), TransformId.Rotate180);
    assert.equal(mapView.getScaledWidth(), 5 * GRID_WIDTH);
    assert.equal(mapView.getScaledHeight(), 3 * GRID_HEIGHT);
    assert.equal(cannonEntry.tileView.getViewData().gridX, 4);
    assert.equal(cannonEntry.tileView.getViewData().gridY, 2);
    assert.equal(cannonEntry.tileView.getViewData().objectTypeId, 28); // Down
    assert.equal(hqEntry.tileView.getViewData().gridX, 0);
    assert.equal(hqEntry.tileView.getViewData().gridY, 0);
    assert.equal(objChildren.indexOf(hqEntry.tileView.getImgObject()) < objChildren.indexOf(cannonEntry.tileView.getImgObject()), true);

    // Ground layer units must also be sorted by (visualY, visualX)
    const groundChildren = mapView._unitMapView._groundLayer.getUiChildren();
    assert.equal(groundChildren.length, 2);
    assert.equal(groundChildren[0].getViewData().gridX, 0);
    assert.equal(groundChildren[0].getViewData().gridY, 0);
    assert.equal(groundChildren[1].getViewData().gridX, 4);
    assert.equal(groundChildren[1].getViewData().gridY, 2);

    // Rotate CW 90 two more times -> Rotate270 -> Identity
    assert.equal(zoomMap.rotateBoardClockwise90(), true);
    assert.equal(zoomMap.getBoardViewTransformId(), TransformId.Rotate270);
    assert.equal(cannonEntry.tileView.getViewData().objectTypeId, 29); // Left
    assert.equal(zoomMap.rotateBoardClockwise90(), true);
    assert.equal(zoomMap.getBoardViewTransformId(), TransformId.Identity);
    assert.equal(cannonEntry.tileView.getViewData().objectTypeId, 27); // Back to Up

    // Flip horizontal & vertical, then reset
    assert.equal(zoomMap.flipBoardHorizontal(), true);
    assert.equal(zoomMap.getBoardViewTransformId(), TransformId.FlipH);
    assert.equal(cannonEntry.tileView.getViewData().gridX, 4);
    assert.equal(cannonEntry.tileView.getViewData().gridY, 0);
    assert.equal(cannonEntry.tileView.getViewData().objectTypeId, 27);

    assert.equal(zoomMap.flipBoardVertical(), true);
    assert.equal(zoomMap.getBoardViewTransformId(), TransformId.Rotate180);

    assert.equal(zoomMap.rotateBoardCounterClockwise90(), true);
    assert.equal(zoomMap.getBoardViewTransformId(), TransformId.Rotate90);

    assert.equal(zoomMap.resetBoardViewTransform(), true);
    assert.equal(zoomMap.getBoardViewTransformId(), TransformId.Identity);
    assert.equal(cannonEntry.tileView.getViewData().gridX, 0);
    assert.equal(cannonEntry.tileView.getViewData().gridY, 0);

    // Also verify units across Air/Sea layers obey transform
    const airUnit = mapView._unitMapView._airLayer.getUiChildAt(0);
    const seaUnit = mapView._unitMapView._seaLayer.getUiChildAt(0);
    zoomMap.setBoardViewTransformId(TransformId.Transpose);
    const map5x3 = new MapSize(5, 3);
    const airVisual = Transform.getVisualGridXY(2, 1, map5x3, TransformId.Transpose);
    const seaVisual = Transform.getVisualGridXY(3, 0, map5x3, TransformId.Transpose);
    assert.equal(airUnit.getViewData().gridX, airVisual.x);
    assert.equal(airUnit.getViewData().gridY, airVisual.y);
    assert.equal(seaUnit.getViewData().gridX, seaVisual.x);
    assert.equal(seaUnit.getViewData().gridY, seaVisual.y);
});

test("UiZoomableMap refits at min scale and preserves viewport center when zoomed in with spacings", async () => {
    const internal      = await runtime;
    const Transform     = internal.Geometries_Utils_BoardViewTransform;
    const TransformId   = internal.Geometries_Constants.BoardViewTransformId;
    const MapSize       = internal.AuxiliaryTypes_MapSize.MapSize;
    const zoomMap       = new internal.Ui_Components_UiZoomableMap.UiZoomableMap();
    const zoom          = zoomMap._zoomableComponent;

    // Position UiZoomableMap off-origin on a parent container to ensure local coords are used
    const stageParent = new internal.Ui_Components_UiContainer.UiContainer();
    stageParent.addUiChild(zoomMap);
    zoomMap.setX(120);
    zoomMap.setY(80);
    zoom.applySizeFromSizerInfo(300, 200);
    zoomMap.setBoundarySpacings(20, 40, 10, 30);
    // Effective boundary: width = 300 - 60 = 240, height = 200 - 40 = 160
    // Center in zoom local space: (20 + 240/2, 10 + 160/2) = (140, 90)

    const { tiles, units } = buildSample5x3Data();
    zoomMap.showMapByMapData({
        mapRawData        : makeMapRawData({ width : 5, height : 3, tiles : tiles, units : units }),
        gameConfig        : internal.GameConfigs_Provider.__mockGameConfig,
        overridingPlayers : undefined,
    });

    // Initially at min scale for 5x3 (120 x 72): min(240/120, 160/72) = 2
    assert.ok(Math.abs(zoom.getContentScale() - 2) < 1e-6);

    // Rotate 90° while at min scale -> content becomes 72 x 120, new min scale = min(240/72, 160/120) = 4/3
    assert.equal(zoomMap.rotateBoardClockwise90(), true);
    const expectedMinScaleRotated = 160 / 120;
    assert.ok(Math.abs(zoom.getContentScale() - expectedMinScaleRotated) < 1e-6);
    assert.ok(Math.abs(zoom.getContentX() - (20 + (240 - 72 * expectedMinScaleRotated) / 2)) < 1e-6);
    assert.ok(Math.abs(zoom.getContentY() - 10) < 1e-6);

    // Reset back to Identity and zoom in to scale 4, focusing at logical (2.25, 1.4)
    // which stays strictly inside unclamped bounds before and after 90-degree rotation
    zoomMap.resetBoardViewTransform();
    zoom.setContentScale(4, true);
    const targetLogicalX = 2.25;
    const targetLogicalY = 1.4;
    zoom.setContentX(140 - targetLogicalX * GRID_WIDTH * 4, true);
    zoom.setContentY(90 - targetLogicalY * GRID_HEIGHT * 4, true);

    const beforeLogical = Transform.getLogicalContinuousGridPoint(
        ((140 - zoom.getContentX()) / zoom.getContentScale()) / GRID_WIDTH,
        ((90 - zoom.getContentY()) / zoom.getContentScale()) / GRID_HEIGHT,
        new MapSize(5, 3),
        zoomMap.getBoardViewTransformId(),
    );

    // Rotate 90° while zoomed in (72 * 4 = 288 > 240, 120 * 4 = 480 > 160 so center isn't clamped)
    assert.equal(zoomMap.rotateBoardClockwise90(), true);
    const afterRotateLogical = Transform.getLogicalContinuousGridPoint(
        ((140 - zoom.getContentX()) / zoom.getContentScale()) / GRID_WIDTH,
        ((90 - zoom.getContentY()) / zoom.getContentScale()) / GRID_HEIGHT,
        new MapSize(5, 3),
        zoomMap.getBoardViewTransformId(),
    );
    assert.ok(Math.abs(afterRotateLogical.x - beforeLogical.x) < 1e-6);
    assert.ok(Math.abs(afterRotateLogical.y - beforeLogical.y) < 1e-6);

    // Flip horizontal while zoomed in
    assert.equal(zoomMap.flipBoardHorizontal(), true);
    const afterFlipLogical = Transform.getLogicalContinuousGridPoint(
        ((140 - zoom.getContentX()) / zoom.getContentScale()) / GRID_WIDTH,
        ((90 - zoom.getContentY()) / zoom.getContentScale()) / GRID_HEIGHT,
        new MapSize(5, 3),
        zoomMap.getBoardViewTransformId(),
    );
    assert.ok(Math.abs(afterFlipLogical.x - beforeLogical.x) < 1e-6);
    assert.ok(Math.abs(afterFlipLogical.y - beforeLogical.y) < 1e-6);
    assert.equal(zoomMap.getBoardViewTransformId(), TransformId.Transpose);
});

test("UiZoomableMap guards invalid inputs and resets transform on showMap and clearMap", async () => {
    const internal      = await runtime;
    const TransformId   = internal.Geometries_Constants.BoardViewTransformId;
    const zoomMap       = new internal.Ui_Components_UiZoomableMap.UiZoomableMap();
    const zoom          = zoomMap._zoomableComponent;

    zoom.applySizeFromSizerInfo(300, 200);

    // Before map loaded: all transforms return false and stay Identity
    assert.equal(zoomMap.getBoardViewTransformId(), TransformId.Identity);
    assert.equal(zoomMap.rotateBoardClockwise90(), false);
    assert.equal(zoomMap.rotateBoardCounterClockwise90(), false);
    assert.equal(zoomMap.flipBoardHorizontal(), false);
    assert.equal(zoomMap.flipBoardVertical(), false);
    assert.equal(zoomMap.resetBoardViewTransform(), false);
    assert.equal(zoomMap.setBoardViewTransformId(TransformId.Rotate90), false);
    assert.equal(zoomMap.getBoardViewTransformId(), TransformId.Identity);

    const { tiles, units } = buildSample5x3Data();
    zoomMap.showMapByMapData({
        mapRawData        : makeMapRawData({ width : 5, height : 3, tiles : tiles, units : units }),
        gameConfig        : internal.GameConfigs_Provider.__mockGameConfig,
        overridingPlayers : undefined,
    });

    // Invalid transform IDs and same-ID no-op return false
    assert.equal(zoomMap.setBoardViewTransformId(-1), false);
    assert.equal(zoomMap.setBoardViewTransformId(8), false);
    assert.equal(zoomMap.setBoardViewTransformId(1.5), false);
    assert.equal(zoomMap.setBoardViewTransformId(TransformId.Identity), false);

    // Apply transform, then verify showMapByMapData resets to Identity
    assert.equal(zoomMap.rotateBoardClockwise90(), true);
    assert.equal(zoomMap.getBoardViewTransformId(), TransformId.Rotate90);
    zoomMap.showMapByMapData({
        mapRawData        : makeMapRawData({ width : 5, height : 3, tiles : tiles, units : units }),
        gameConfig        : internal.GameConfigs_Provider.__mockGameConfig,
        overridingPlayers : undefined,
    });
    assert.equal(zoomMap.getBoardViewTransformId(), TransformId.Identity);

    // Apply transform, then verify showMapByWarData resets to Identity
    assert.equal(zoomMap.flipBoardHorizontal(), true);
    assert.equal(zoomMap.getBoardViewTransformId(), TransformId.FlipH);
    await zoomMap.showMapByWarData({
        warData            : makeWarData({ width : 5, height : 3, tiles : tiles, units : units }),
        overridingPlayers  : undefined,
        showInitialWarData : false,
    });
    assert.equal(zoomMap.getBoardViewTransformId(), TransformId.Identity);

    // Apply transform, then verify clearMap resets to Identity and blocks further transforms
    assert.equal(zoomMap.flipBoardVertical(), true);
    assert.equal(zoomMap.getBoardViewTransformId(), TransformId.FlipV);
    zoomMap.clearMap();
    assert.equal(zoomMap.getBoardViewTransformId(), TransformId.Identity);
    assert.equal(zoomMap._mapView.getUnscaledManualWidth(), 0);
    assert.equal(zoomMap._mapView.getUnscaledManualHeight(), 0);
    assert.equal(zoom.getContentWidth(), 0);
    assert.equal(zoom.getContentHeight(), 0);
    assert.equal(zoomMap.rotateBoardClockwise90(), false);
});

test("UiZoomableMap in viewport mode fits initially, refits once on first non-zero spacing, zooms out to 0.5x fit, and preserves zoomed-out scale on rotate", async () => {
    const internal      = await runtime;
    const prevManager   = internal.Stages_StageManager;
    internal.Stages_StageManager = {
        getScreenAdapterMode   : () => "viewport",
        getViewportVisualScale : () => 1,
    };

    try {
        const { tiles, units } = buildSample5x3Data();

        // 1. Immediate fit on showMapByMapData, refit once on first non-zero spacing, then no refit on subsequent spacing updates
        const zoomMap   = new internal.Ui_Components_UiZoomableMap.UiZoomableMap();
        const zoom      = zoomMap._zoomableComponent;
        zoom.applySizeFromSizerInfo(300, 200);
        zoomMap.showMapByMapData({
            mapRawData        : makeMapRawData({ width : 5, height : 3, tiles : tiles, units : units }),
            gameConfig        : internal.GameConfigs_Provider.__mockGameConfig,
            overridingPlayers : undefined,
        });
        // 5x3 = 120x72 inside 300x200 => fitScale = min(300/120, 200/72) = 2.5
        assert.ok(Math.abs(zoom.getContentScale() - 2.5) < 1e-6);

        // First non-zero spacing: boundary 240x160 => fitScale = min(240/120, 160/72) = 2
        zoomMap.setBoundarySpacings(20, 40, 10, 30);
        assert.ok(Math.abs(zoom.getContentScale() - 2) < 1e-6);

        // Subsequent non-zero spacing update must NOT refit (boundary 120x144 => fitScale = 1, stays at 2 clamped to [0.5, 6])
        zoomMap.setBoundarySpacings(90, 90, 28, 28);
        assert.ok(Math.abs(zoom.getContentScale() - 2) < 1e-6);

        // Reset spacing back to 240x160 and verify fit centering + 20% screen-edge pan margins at fitScale=2
        // Stage 300x200, spacings (20, 40, 10, 30) => marginX=60 (panSpanW=180), marginY=40 (panSpanH=120)
        zoomMap.setBoundarySpacings(20, 40, 10, 30);
        zoom.fitContentToBoundary();
        assert.ok(Math.abs(zoom.getContentScale() - 2) < 1e-6);
        assert.ok(Math.abs(zoom.getContentX() - 20) < 1e-6);
        assert.ok(Math.abs(zoom.getContentY() - 18) < 1e-6);
        // At fitScale=2, content=240x144 > panSpan 180x120 => X in [0, 60], Y in [16, 40]
        zoom.setDragByTouches({ x : 1000, y : 1000 }, { x : 0, y : 0 });
        assert.ok(Math.abs(zoom.getContentX() - 60) < 1e-6);
        assert.ok(Math.abs(zoom.getContentY() - 40) < 1e-6);
        zoom.setDragByTouches({ x : -2000, y : -2000 }, { x : 0, y : 0 });
        assert.ok(Math.abs(zoom.getContentX() - 0) < 1e-6);
        assert.ok(Math.abs(zoom.getContentY() - 16) < 1e-6);

        // Refit and verify zoom-out to 0.5 * fitScale = 1 (content 120x72 <= panSpan 180x120) locks centered at (90, 64)
        zoom.fitContentToBoundary();
        zoom.setZoomByScroll(140, 90, -500);
        assert.ok(Math.abs(zoom.getContentScale() - 1) < 1e-6);
        assert.ok(Math.abs(zoom.getContentX() - 90) < 1e-6);
        assert.ok(Math.abs(zoom.getContentY() - 64) < 1e-6);
        zoom.setDragByTouches({ x : 1000, y : 1000 }, { x : 0, y : 0 });
        assert.ok(Math.abs(zoom.getContentX() - 90) < 1e-6);
        assert.ok(Math.abs(zoom.getContentY() - 64) < 1e-6);
        zoom.setDragByTouches({ x : -2000, y : -2000 }, { x : 0, y : 0 });
        assert.ok(Math.abs(zoom.getContentX() - 90) < 1e-6);
        assert.ok(Math.abs(zoom.getContentY() - 64) < 1e-6);

        // Further scroll zoom out stays clamped at 1
        zoom.setZoomByScroll(140, 90, -500);
        assert.ok(Math.abs(zoom.getContentScale() - 1) < 1e-6);

        // Rotate 90° while manually zoomed out below fitScale: keeps scale=1 (new content 72x120, new fit=4/3, new min=2/3)
        assert.equal(zoomMap.rotateBoardClockwise90(), true);
        assert.ok(Math.abs(zoom.getContentScale() - 1) < 1e-6);

        // Fit to rotated fitScale (4/3), then rotate back while at fitScale -> refits to 2
        zoom.fitContentToBoundary();
        assert.ok(Math.abs(zoom.getContentScale() - (160 / 120)) < 1e-6);
        assert.equal(zoomMap.rotateBoardClockwise90(), true);
        assert.ok(Math.abs(zoom.getContentScale() - 2) < 1e-6);

        // 2. Deferred showMapByWarData before applySizeFromSizerInfo fits to fitScale once sized
        const deferredMap   = new internal.Ui_Components_UiZoomableMap.UiZoomableMap();
        const deferredZoom  = deferredMap._zoomableComponent;
        deferredMap.setBoundarySpacings(20, 40, 10, 30);
        await deferredMap.showMapByWarData({
            warData            : makeWarData({ width : 5, height : 3, tiles : tiles, units : units }),
            overridingPlayers  : undefined,
            showInitialWarData : false,
        });
        deferredZoom.applySizeFromSizerInfo(300, 200);
        assert.ok(Math.abs(deferredZoom.getContentScale() - 2) < 1e-6);
        assert.ok(Math.abs(deferredZoom.getMinContentScale() - 1) < 1e-6);
    } finally {
        if (prevManager === undefined) {
            delete internal.Stages_StageManager;
        } else {
            internal.Stages_StageManager = prevManager;
        }
    }
});
