import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import ts from "typescript";

const root = fileURLToPath(new URL("..", import.meta.url));

function createStorageMock() {
    const map = new Map();
    return {
        map,
        getItem(key) {
            return map.has(key) ? map.get(key) : null;
        },
        setItem(key, value) {
            map.set(key, String(value));
        },
        removeItem(key) {
            map.delete(key);
        },
        clear() {
            map.clear();
        },
    };
}

function loadSource(filename, internal, { windowObj = {}, protoStub = {} } = {}) {
    const source = readFileSync(path.join(root, "src", filename), "utf8");
    const compiled = ts.transpileModule(source, {
        compilerOptions: {
            target: ts.ScriptTarget.ES2023,
            module: ts.ModuleKind.CommonJS,
        },
    }).outputText;

    const context = {
        exports: {},
        window: windowObj,
        require(specifier) {
            if (/\/internal(?:Board)?(?:\.ts)?$/.test(specifier)) {
                return internal;
            }
            if (/\/proto\//.test(specifier)) {
                return protoStub;
            }
            throw new Error(`Unexpected require in ${filename}: ${specifier}`);
        },
    };
    vm.runInNewContext(compiled, context);
    return context.exports;
}

function createRuntime({ failLocalStorage = false } = {}) {
    const localStorage = createStorageMock();
    const cookieStore = new Map();
    let selfUserId = undefined;
    const dispatched = [];
    const windowObj = {
        GAME_VERSION: "test",
        localStorage: failLocalStorage
            ? {
                getItem() { throw new Error("storage blocked"); },
                setItem() { throw new Error("storage blocked"); },
                removeItem() { throw new Error("storage blocked"); },
            }
            : localStorage,
    };

    class MpwWar {}
    class McwWar extends MpwWar {}
    class HrwWar {}
    class RwWarBase {}
    class RwWar extends RwWarBase {}
    class SinglePlayerWar {}
    class MeWar {}

    class UiContainerMock {
        checkAndInitSizerInfo() {
            return {
                setSizerOptions() { return this; },
                addSizerOptions() { return this; },
            };
        }
        addUiChild() {}
        setIsTouchChildrenEnabled() {}
        setIsVisible() {}
        getIsVisible() { return true; }
    }
    class UiLabelMock extends UiContainerMock {
        setFontSize() {}
        setStrokeWidth() {}
        setY() {}
        setHorizontalAlign() {}
        setText() {}
    }
    class UiZoomableComponentMock extends UiContainerMock {
        setBoundarySpacings() {}
        removeAllContents() {}
        setContentSize() {}
        addContent() {}
        setContentScale() {}
        fitContentToBoundary() {}
        getFitContentScale() { return 1; }
        getMinContentScale() { return 1; }
        getHasUserAdjustedScale() { return false; }
        setMouseWheelListenerEnabled() {}
        getContentsContainerGlobalToLocal() { return { x: 0, y: 0 }; }
        getContentsContainerLocalToGlobal() { return { x: 0, y: 0 }; }
        getRevisedContentX(x) { return x; }
        getRevisedContentY(y) { return y; }
        setContentX() {}
        setContentY() {}
    }

    const internal = {
        Helpers_Misc: {
            createLazyFunc: fn => fn,
            getExisted: v => {
                if (v == null) throw new Error("Missing value");
                return v;
            },
        },
        Helpers_Gzip: {
            compress: x => x,
            decompress: x => x,
        },
        Helpers_Cookies: {
            getInt(key) {
                if (!cookieStore.has(key)) return null;
                const parsed = parseInt(cookieStore.get(key));
                return Number.isNaN(parsed) ? null : parsed;
            },
            setValue(key, value) { cookieStore.set(key, value); },
            removeValue(key) { cookieStore.delete(key); },
        },
        LocalData_IndexedDbAccessor: {
            Store1: class {},
            Store2: class {},
        },
        Logger: { warn() {} },
        Lang_Constants: {},
        Lang_Utils: {},
        Lang_TextType: {},
        Stages_Constants: {},
        Stages_BoardRuntime: {
            asConcreteFieldView: v => v,
            asConcreteWeatherView: v => v,
        },
        Stages_StageManager: {
            getStage: () => ({ stageWidth: 960, stageHeight: 540 }),
        },
        Graphics_Utils: {
            getCurrentTextureResolutionConfig: () => ({ gridWidth: 24, gridHeight: 24 }),
        },
        Numbers_Utils: { getValueInRange: ({ rawValue }) => rawValue },
        Tween_Executor: { Executor: { removeTweens() {} } },
        Notifications_Dispatcher: {
            addEventListeners() {},
            removeEventListeners() {},
            dispatch(type, data) { dispatched.push({ type, data }); },
        },
        Egret_Egret: {
            Event: { ENTER_FRAME: "enterFrame" },
            $warn() {},
        },
        Ui_Components_UiContainer: { UiContainer: UiContainerMock },
        Ui_Components_UiLabel: { UiLabel: UiLabelMock },
        Ui_Components_UiZoomableComponent: { UiZoomableComponent: UiZoomableComponentMock },
        Ui_Types_UiHorizontalAlign: { UiHorizontalAlign: { Center: 0 } },
        Ui_Types_UiVerticalAlign: { UiVerticalAlign: { Middle: 0 } },
        AuxiliaryTypes_GridIndex: {
            GridIndex: class {
                constructor(x, y) { this._x = x; this._y = y; }
                getX() { return this._x; }
                getY() { return this._y; }
            },
        },
        AuxiliaryTypes_MapSize: {
            MapSize: class MapSize {
                constructor(w, h) { this._w = w; this._h = h; }
                getWidth() { return this._w; }
                getHeight() { return this._h; }
                clone() { return new MapSize(this._w, this._h); }
            },
        },
        TileBases_Utils: {},
        TileDecorations_Utils: {},
        TileObjects_Utils: {},
        MultiPlayerWar_Model_MpwWar: { MpwWar },
        MultiCustomWar_Model_McwWar: { McwWar },
        HalfwayReplayWar_Model_HrwWar: { HrwWar },
        ReplayWar_Model_RwWarBase: { RwWarBase },
        ReplayWar_Model_RwWar: { RwWar },
        SinglePlayerWars_War: { War: SinglePlayerWar },
        MapEditor_Models_MeWar: { MeWar },
        Users_Model: {
            getSelfUserId: () => selfUserId,
        },
    };

    const protoStub = new Proxy({}, {
        get: () => class {
            static decode(x) { return x; }
        },
    });

    internal.Geometries_Constants = loadSource("geometries/Constants.ts", internal, { windowObj, protoStub });
    internal.Geometries_Utils_BoardViewTransform = loadSource("geometries/utils/BoardViewTransform.ts", internal, { windowObj, protoStub });
    internal.Helpers_AppEnv = loadSource("helpers/AppEnv.ts", internal, { windowObj, protoStub });
    internal.LocalData_Utils = loadSource("localData/Utils.ts", internal, { windowObj, protoStub });
    internal.Egret_LocalStorage = loadSource("egret/LocalStorage.ts", internal, { windowObj, protoStub });
    internal.LocalData_Storage = loadSource("localData/Storage.ts", internal, { windowObj, protoStub });
    internal.BaseWar_View_WarView = loadSource("baseWar/view/WarView.ts", internal, { windowObj, protoStub });

    return {
        internal,
        localStorage,
        cookieStore,
        dispatched,
        setSelfUserId(id) { selfUserId = id; },
    };
}

test("checkIsValidBoardViewTransformId accepts 0..7 and rejects non-integers or out-of-range ids", () => {
    const { internal } = createRuntime();
    const { checkIsValidBoardViewTransformId } = internal.Geometries_Utils_BoardViewTransform;

    for (let id = 0; id <= 7; ++id) {
        assert.equal(checkIsValidBoardViewTransformId(id), true);
    }
    for (const invalid of [-1, 8, 1.5, NaN, Infinity, -Infinity]) {
        assert.equal(checkIsValidBoardViewTransformId(invalid), false);
    }
});

test("LocalData_Storage persists, isolates, validates, and deletes board view transform settings", () => {
    const { internal, localStorage } = createRuntime();
    const Storage = internal.LocalData_Storage;

    assert.equal(Storage.getMpwBoardViewTransformId(101), 0);
    assert.equal(Storage.getRwBoardViewTransformId(202), 0);
    assert.equal(Storage.getSpwBoardViewTransformId(10, 3), 0);

    for (let id = 1; id <= 7; ++id) {
        Storage.setMpwBoardViewTransformId(101, id);
        Storage.setRwBoardViewTransformId(202, id);
        Storage.setSpwBoardViewTransformId(10, 3, id);

        assert.equal(Storage.getMpwBoardViewTransformId(101), id);
        assert.equal(Storage.getRwBoardViewTransformId(202), id);
        assert.equal(Storage.getSpwBoardViewTransformId(10, 3), id);
    }

    Storage.setMpwBoardViewTransformId(102, 2);
    Storage.setRwBoardViewTransformId(203, 5);
    Storage.setSpwBoardViewTransformId(11, 3, 6);
    Storage.setSpwBoardViewTransformId(10, 4, 4);
    assert.equal(Storage.getMpwBoardViewTransformId(101), 7);
    assert.equal(Storage.getMpwBoardViewTransformId(102), 2);
    assert.equal(Storage.getRwBoardViewTransformId(202), 7);
    assert.equal(Storage.getRwBoardViewTransformId(203), 5);
    assert.equal(Storage.getSpwBoardViewTransformId(10, 3), 7);
    assert.equal(Storage.getSpwBoardViewTransformId(11, 3), 6);
    assert.equal(Storage.getSpwBoardViewTransformId(10, 4), 4);

    // Setting Identity (0), null, or undefined removes the key
    Storage.setMpwBoardViewTransformId(101, 0);
    Storage.setRwBoardViewTransformId(202, null);
    Storage.setSpwBoardViewTransformId(10, 3, undefined);
    assert.equal(localStorage.map.has("TinyWarsStorage_test_MpwBoardViewTransformId_101"), false);
    assert.equal(localStorage.map.has("TinyWarsStorage_test_RwBoardViewTransformId_202"), false);
    assert.equal(localStorage.map.has("TinyWarsStorage_test_SpwBoardViewTransformId_10_3"), false);
    assert.equal(Storage.getMpwBoardViewTransformId(101), 0);
    assert.equal(Storage.getRwBoardViewTransformId(202), 0);
    assert.equal(Storage.getSpwBoardViewTransformId(10, 3), 0);

    // Corrupted / out-of-range values fall back to Identity
    localStorage.setItem("TinyWarsStorage_test_MpwBoardViewTransformId_999", "99");
    localStorage.setItem("TinyWarsStorage_test_RwBoardViewTransformId_999", "-3");
    localStorage.setItem("TinyWarsStorage_test_SpwBoardViewTransformId_10_9", "not-a-number");
    assert.equal(Storage.getMpwBoardViewTransformId(999), 0);
    assert.equal(Storage.getRwBoardViewTransformId(999), 0);
    assert.equal(Storage.getSpwBoardViewTransformId(10, 9), 0);
});

test("LocalData_Storage falls back to Helpers_Cookies on localStorage read/write/delete errors", () => {
    const { internal, cookieStore } = createRuntime({ failLocalStorage: true });
    const Storage = internal.LocalData_Storage;

    Storage.setMpwBoardViewTransformId(42, 3);
    assert.equal(cookieStore.get("TinyWarsStorage_test_MpwBoardViewTransformId_42"), "3");
    assert.equal(Storage.getMpwBoardViewTransformId(42), 3);

    Storage.setMpwBoardViewTransformId(42, 0);
    assert.equal(cookieStore.has("TinyWarsStorage_test_MpwBoardViewTransformId_42"), false);
    assert.equal(Storage.getMpwBoardViewTransformId(42), 0);
});

test("WarView auto-loads, auto-saves, shares MPW/HRW by warId, skips RwWar replayId=-1, and isolates simulation until saved", () => {
    const { internal, setSelfUserId } = createRuntime();
    const {
        AuxiliaryTypes_MapSize,
        BaseWar_View_WarView,
        HalfwayReplayWar_Model_HrwWar,
        LocalData_Storage,
        MapEditor_Models_MeWar,
        MultiCustomWar_Model_McwWar,
        ReplayWar_Model_RwWar,
        SinglePlayerWars_War,
    } = internal;

    function createWarStub(Ctor, extras = {}) {
        const war = new Ctor();
        const mapSize = new AuxiliaryTypes_MapSize.MapSize(6, 4);
        Object.assign(war, {
            getTileMap: () => ({ getMapSize: () => mapSize }),
            getField: () => ({ getView: () => null }),
            getWeatherManager: () => ({ getView: () => null }),
            getIsExecutingAction: () => false,
            getActionPlanner: () => null,
            getWarId: () => extras.warId ?? null,
            getRawReplayId: () => extras.replayId,
            getSaveSlotIndex: () => extras.slotIndex ?? null,
            ...extras,
        });
        return war;
    }

    // 1. MpwWar saves by warId and HrwWar shares the same warId setting
    const mpwWar = createWarStub(MultiCustomWar_Model_McwWar.McwWar, { warId: 500 });
    const mpwView = new BaseWar_View_WarView.WarView();
    mpwView.init(mpwWar);
    assert.equal(mpwView.getBoardViewTransformId(), 0);
    assert.equal(mpwView.setBoardViewTransformId(1), true);
    assert.equal(LocalData_Storage.getMpwBoardViewTransformId(500), 1);

    // Re-opening MpwWar restores Rotate90
    const mpwViewReopened = new BaseWar_View_WarView.WarView();
    mpwViewReopened.init(mpwWar);
    assert.equal(mpwViewReopened.getBoardViewTransformId(), 1);

    // Opening HrwWar for same warId restores Rotate90; rotating in HRW updates shared key
    const hrwWar = createWarStub(HalfwayReplayWar_Model_HrwWar.HrwWar, { warId: 500 });
    const hrwView = new BaseWar_View_WarView.WarView();
    hrwView.init(hrwWar);
    assert.equal(hrwView.getBoardViewTransformId(), 1);
    assert.equal(hrwView.setBoardViewTransformId(4), true);
    assert.equal(LocalData_Storage.getMpwBoardViewTransformId(500), 4);

    // Invalid transformId is rejected without altering state
    assert.equal(hrwView.setBoardViewTransformId(99), false);
    assert.equal(hrwView.getBoardViewTransformId(), 4);

    // 2. RwWar saves by replayId when >= 0 and skips replayId === -1
    const rwWar = createWarStub(ReplayWar_Model_RwWar.RwWar, { replayId: 77 });
    const rwView = new BaseWar_View_WarView.WarView();
    rwView.init(rwWar);
    assert.equal(rwView.setBoardViewTransformId(2), true);
    assert.equal(LocalData_Storage.getRwBoardViewTransformId(77), 2);

    const rwViewReopened = new BaseWar_View_WarView.WarView();
    rwViewReopened.init(createWarStub(ReplayWar_Model_RwWar.RwWar, { replayId: 77 }));
    assert.equal(rwViewReopened.getBoardViewTransformId(), 2);

    const srwReplayView = new BaseWar_View_WarView.WarView();
    srwReplayView.init(createWarStub(ReplayWar_Model_RwWar.RwWar, { replayId: -1 }));
    assert.equal(srwReplayView.setBoardViewTransformId(3), true);
    assert.equal(LocalData_Storage.getRwBoardViewTransformId(-1), 0);

    // 3. SinglePlayerWars_War saves by (userId, slotIndex)
    setSelfUserId(88);
    const spwWar = createWarStub(SinglePlayerWars_War.War, { slotIndex: 2 });
    const spwView = new BaseWar_View_WarView.WarView();
    spwView.init(spwWar);
    assert.equal(spwView.setBoardViewTransformId(5), true);
    assert.equal(LocalData_Storage.getSpwBoardViewTransformId(88, 2), 5);

    const spwViewReopened = new BaseWar_View_WarView.WarView();
    spwViewReopened.init(spwWar);
    assert.equal(spwViewReopened.getBoardViewTransformId(), 5);

    // Different user has isolated storage for same slotIndex
    setSelfUserId(89);
    const spwViewOtherUser = new BaseWar_View_WarView.WarView();
    spwViewOtherUser.init(spwWar);
    assert.equal(spwViewOtherUser.getBoardViewTransformId(), 0);

    // 4. Simulation inherits initialBoardViewTransformId without overwriting source war,
    //    and persists to the chosen slot upon MsgSpmCreateSfw-style save
    setSelfUserId(88);
    let simSlotIndex = null;
    const simWar = createWarStub(SinglePlayerWars_War.War, {
        getSaveSlotIndex: () => simSlotIndex,
    });
    const simView = new BaseWar_View_WarView.WarView();
    simView.setInitialBoardViewTransformId(hrwView.getBoardViewTransformId()); // 4 (FlipH)
    simView.init(simWar);
    assert.equal(simView.getBoardViewTransformId(), 4);

    // Changing transform inside unsaved simulation does not overwrite MPW warId=500
    assert.equal(simView.setBoardViewTransformId(6), true);
    assert.equal(LocalData_Storage.getMpwBoardViewTransformId(500), 4);

    // Saving simulation into slot 5 persists current transform (6) to (88, 5)
    simSlotIndex = 5;
    simView.saveBoardViewTransformId();
    assert.equal(LocalData_Storage.getSpwBoardViewTransformId(88, 5), 6);

    // 5. Non-persisted war mode (MeWar) defaults to Identity and does not persist
    const meWar = createWarStub(MapEditor_Models_MeWar.MeWar);
    const meView = new BaseWar_View_WarView.WarView();
    meView.init(meWar);
    assert.equal(meView.getBoardViewTransformId(), 0);
    assert.equal(meView.setBoardViewTransformId(1), true);
    assert.equal(meView.getBoardViewTransformId(), 1);
});

test("SpmModel clears stale SPW board view transform when creating, overwriting, or deleting a save slot", async () => {
    const { internal, setSelfUserId } = createRuntime();
    setSelfUserId(77);

    const slotStore = new Map();
    internal.LocalData_Storage.StoreSpmWarSaveSlotFullData = {
        setData: async (userId, slotIndex, data) => {
            const key = `${userId}_${slotIndex}`;
            if (data == null) slotStore.delete(key);
            else slotStore.set(key, data);
        },
        setDataBatch: async () => {},
    };
    internal.AppSessions_DomainReadModelRegistry = {
        registerReadResource: () => () => {},
    };
    internal.AuxiliaryTypes_CachedDataAccessor = {
        CachedDataAccessor: class {
            setData() {}
            getData() { return Promise.resolve(new Map()); }
            invalidate() {}
            invalidateAll() {}
            abortPending() {}
        },
    };
    internal.AuxiliaryTypes_ChunkSync = {
        createChunkSyncRunner: () => ({
            progressStore: Object.freeze({
                getSnapshot: () => ({ status: "idle", totalCount: 0, completedCount: 0, currentBatch: 0, totalBatches: 0, retryCount: 0, lastErrorCode: null, generation: 0 }),
                subscribe: () => () => {},
            }),
            beginGeneration: () => ({ generation: 1, isCurrent: () => true }),
            run: async (params) => {
                params.onComplete?.();
                return { ok: true };
            },
            abort: () => {},
            reset: () => {},
        }),
    };
    internal.AuxiliaryTypes_ReadResource = {
        createMemoryReadResource: () => ({
            resource: {
                getSnapshot: () => ({ status: "idle", data: null, hasData: false, isFetching: false, isStale: false, error: null, updatedAt: null, revision: 0 }),
                subscribe: () => () => {},
                subscribeAll: () => () => {},
                load: () => Promise.resolve(new Map()),
                ensureLoaded: () => {},
                invalidate: () => {},
                invalidateAll: () => {},
            },
            setData: () => {},
            abortPending: () => {},
            clearMemory: () => {},
            hasKey: () => false,
            getCachedAccessor: () => ({}),
        }),
        createLayeredReadResource: (options) => ({
            resource: {
                getSnapshot: () => ({ status: "idle", data: null, hasData: false, isFetching: false, isStale: false, error: null, updatedAt: null, revision: 0 }),
                subscribe: () => () => {},
                subscribeAll: () => () => {},
                load: () => Promise.resolve(null),
                ensureLoaded: () => {},
                invalidate: () => {},
                invalidateAll: () => {},
            },
            setData: () => {},
            setDataAndPersist: (key, data) => options.writeLocal(key, data),
            abortPending: () => {},
            clearMemory: () => {},
            hasKey: () => false,
            getCachedAccessor: () => ({}),
        }),
    };
    internal.WarRules_Utils_Instance = {};
    internal.FogMaps_Constants = {};
    internal.Campaigns_Mains_Provider = {};
    internal.NormalMap_Model_NormalMapModel = {};
    internal.Helpers_ProtoSchema_WarSerialization_SerialWar = {};
    internal.Turns_Constants = {};
    internal.Players_Constants = {};
    internal.SinglePlayerMode_Model_SpmProxy = {};
    internal.FloatText = {};
    internal.SinglePlayerWars_Constants = {};
    internal.SingleRankedWars_Constants = {};

    const SpmModel = loadSource("singlePlayerMode/model/SpmModel.ts", internal, {
        protoStub: new Proxy({}, {
            get: () => ({
                decode: x => x,
            }),
        }),
    });

    const makeExtraData = () => ({
        getTimestamp: () => 1000,
    });
    const makeWarData = () => ({});

    for (const [label, trigger] of [
        ["MsgSpmCreateScw", () => SpmModel.updateOnMsgSpmCreateScw({ getSlotIndex: () => 1, getExtraData: makeExtraData, getWarData: makeWarData })],
        ["MsgSpmCreateSfw", () => SpmModel.updateOnMsgSpmCreateSfw({ getSlotIndex: () => 1, getExtraData: makeExtraData, getWarData: makeWarData })],
        ["MsgSpmCreateSrw", () => SpmModel.updateOnMsgSpmCreateSrw({ getSlotIndex: () => 1, getExtraData: makeExtraData, getWarData: makeWarData })],
        ["MsgCampaignCreateWar", () => SpmModel.updateOnMsgCampaignCreateWar({ getSlotIndex: () => 1, getSlotExtraData: makeExtraData, getWarData: makeWarData })],
        ["MsgSpmDeleteWarSaveSlot", () => SpmModel.updateOnMsgSpmDeleteWarSaveSlot(1)],
        ["MsgSpmGetWarSaveSlotFullData(empty)", () => SpmModel.updateOnMsgSpmGetWarSaveSlotFullData({ getSlotIndex: () => 1, getSlotData: () => null })],
    ]) {
        internal.LocalData_Storage.setSpwBoardViewTransformId(77, 1, 2);
        assert.equal(internal.LocalData_Storage.getSpwBoardViewTransformId(77, 1), 2, label);
        await trigger();
        assert.equal(internal.LocalData_Storage.getSpwBoardViewTransformId(77, 1), 0, `${label} should clear slot transform`);
    }
});
