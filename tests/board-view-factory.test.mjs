import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadBoardInternalModules, loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function createStubFactory(calls = []) {
  const mk = name => () => {
    calls.push(name)
    return {
      kind: name,
      dispose() {
        calls.push(`${name}.dispose`)
      },
    }
  }
  return {
    createWarView: mk('warView'),
    createFieldView: () => {
      calls.push('fieldView')
      const visibility = {
        units: true,
        tileObjects: true,
        tileBases: true,
        tileDecorations: true,
      }
      return {
        kind: 'fieldView',
        dispose() {
          calls.push('fieldView.dispose')
        },
        setUnitsVisible(v) { visibility.units = v },
        getUnitsVisible() { return visibility.units },
        setTileObjectsVisible(v) { visibility.tileObjects = v },
        getTileObjectsVisible() { return visibility.tileObjects },
        setTileBasesVisible(v) { visibility.tileBases = v },
        getTileBasesVisible() { return visibility.tileBases },
        setTileDecorationsVisible(v) { visibility.tileDecorations = v },
        getTileDecorationsVisible() { return visibility.tileDecorations },
      }
    },
    createTileMapView: mk('tileMapView'),
    acquireTileView: mk('tileView'),
    releaseTileView(view) {
      calls.push('releaseTileView')
      view.dispose()
    },
    createUnitMapView: mk('unitMapView'),
    acquireUnitView: mk('unitView'),
    releaseUnitView(view) {
      calls.push('releaseUnitView')
      view.dispose()
    },
    createActionPlannerView: mk('actionPlannerView'),
    createCursorView: mk('cursorView'),
    createGridVisualEffectView: mk('gridVisualEffectView'),
    createWeatherView: mk('weatherView'),
  }
}

test('BoardViewFactory handles unregistered errors, token-safe unregister, and concurrent/retryable ensureBoardLoaded', async () => {
  const load = await loadInternalModules()
  const internal = await load(path.join(srcDir, 'internal.ts'))
  const bvf = internal.UiBridges_BoardViewFactory

  try {
    bvf.resetForTest()
    assert.equal(bvf.hasFactory(), false)
    assert.throws(() => bvf.requireFactory(), /Board view factory is not registered/)

    // Safe resolve when no loader is registered
    await bvf.ensureBoardLoaded()
    assert.equal(bvf.hasFactory(), false)

    // Token-protected unregister prevents stale callback from clearing newer factory
    const factoryA = createStubFactory()
    const factoryB = createStubFactory()
    const unregA = bvf.registerFactory(factoryA)
    assert.equal(bvf.hasFactory(), true)
    assert.equal(bvf.requireFactory(), factoryA)

    const unregB = bvf.registerFactory(factoryB)
    unregA()
    assert.equal(bvf.hasFactory(), true)
    assert.equal(bvf.requireFactory(), factoryB)

    unregB()
    unregB()
    assert.equal(bvf.hasFactory(), false)

    // Fast-path when factory is already registered skips loader
    let loaderCalls = 0
    bvf.registerBoardLoader(async () => { ++loaderCalls })
    const unregFast = bvf.registerFactory(factoryA)
    await bvf.ensureBoardLoaded()
    assert.equal(loaderCalls, 0)
    unregFast()

    // Concurrent calls share the exact same Promise
    const d1 = createDeferred()
    bvf.registerBoardLoader(() => {
      ++loaderCalls
      return d1.promise
    })
    const p1 = bvf.ensureBoardLoaded()
    const p2 = bvf.ensureBoardLoaded()
    assert.equal(p1, p2)
    assert.equal(loaderCalls, 1)
    d1.resolve()
    await Promise.all([p1, p2])

    // Async rejection preserves original error, clears in-flight slot, and allows retry
    const boomAsync = new Error('board chunk failed')
    const d2 = createDeferred()
    bvf.registerBoardLoader(() => {
      ++loaderCalls
      return d2.promise
    })
    const pFail = bvf.ensureBoardLoaded()
    const pFail2 = bvf.ensureBoardLoaded()
    assert.equal(pFail, pFail2)
    d2.reject(boomAsync)
    await assert.rejects(() => pFail, err => err === boomAsync)

    const d3 = createDeferred()
    bvf.registerBoardLoader(() => {
      ++loaderCalls
      bvf.registerFactory(factoryA)
      return d3.promise
    })
    const pRetry = bvf.ensureBoardLoaded()
    assert.equal(loaderCalls, 3)
    d3.resolve()
    await pRetry
    assert.equal(bvf.hasFactory(), true)

    // Sync throw returns rejected Promise without sticking in-flight slot
    bvf.resetForTest()
    const boomSync = new Error('sync loader error')
    let syncAttempts = 0
    bvf.registerBoardLoader(() => {
      ++syncAttempts
      if (syncAttempts === 1) {
        throw boomSync
      }
      bvf.registerFactory(factoryB)
      return Promise.resolve()
    })
    await assert.rejects(() => bvf.ensureBoardLoaded(), err => err === boomSync)
    await bvf.ensureBoardLoaded()
    assert.equal(syncAttempts, 2)
    assert.equal(bvf.requireFactory(), factoryB)

    // resetForTest() prevents stale in-flight completion from clobbering a new loader
    bvf.resetForTest()
    const staleDeferred = createDeferred()
    const freshDeferred = createDeferred()
    bvf.registerBoardLoader(() => staleDeferred.promise)
    const stalePromise = bvf.ensureBoardLoaded()

    bvf.resetForTest()
    bvf.registerBoardLoader(() => {
      bvf.registerFactory(factoryA)
      return freshDeferred.promise
    })
    const freshPromise = bvf.ensureBoardLoaded()
    assert.notEqual(stalePromise, freshPromise)

    staleDeferred.resolve()
    await stalePromise
    freshDeferred.resolve()
    await freshPromise
    assert.equal(bvf.requireFactory(), factoryA)
  } finally {
    bvf.resetForTest()
  }
})

test('Core models construct with isNeedView=false without factory, throw when true without factory, and delegate when registered', async () => {
  const load = await loadInternalModules()
  const internal = await load(path.join(srcDir, 'internal.ts'))
  const bvf = internal.UiBridges_BoardViewFactory

  class DummyWar extends internal.BaseWar_Model_War.War {
    constructor(isNeedView) { super(isNeedView) }
    init() {}
    getNormalMapId() { return null }
    getCanCheat() { return false }
    getShouldSerializeFullInfoForFreeModeGames() { return false }
    getWarEventManager() { return {} }
    getBootRestTime() { return null }
    getSettingsBootTimerParams() { return [] }
    updateTilesAndUnitsOnVisibilityChanged() {}
  }

  try {
    bvf.resetForTest()

    // isNeedView=false succeeds with no factory registered
    assert.doesNotThrow(() => new DummyWar(false))
    assert.doesNotThrow(() => new internal.Fields_Field.Field(false))
    assert.doesNotThrow(() => new internal.Tiles_TileMap.TileMap(false))
    assert.doesNotThrow(() => new internal.Tiles_Tile.Tile(false))
    assert.doesNotThrow(() => new internal.Units_UnitMap.UnitMap(false))
    assert.doesNotThrow(() => new internal.Units_Unit.Unit(false))
    assert.doesNotThrow(() => new internal.Weathers_Manager.Manager(false))

    // isNeedView=true throws clearly when unregistered
    assert.throws(() => new DummyWar(true), /Board view factory is not registered/)
    assert.throws(() => new internal.Fields_Field.Field(true), /Board view factory is not registered/)
    assert.throws(() => new internal.Tiles_TileMap.TileMap(true), /Board view factory is not registered/)
    assert.throws(() => new internal.Tiles_Tile.Tile(true), /Board view factory is not registered/)
    assert.throws(() => new internal.Units_UnitMap.UnitMap(true), /Board view factory is not registered/)
    assert.throws(() => new internal.Units_Unit.Unit(true), /Board view factory is not registered/)
    assert.throws(() => new internal.Weathers_Manager.Manager(true), /Board view factory is not registered/)

    // When registered, models delegate creation and disposal/release cleanly (single dispose)
    const calls = []
    bvf.registerFactory(createStubFactory(calls))

    const war = new DummyWar(true)
    assert.equal(war.getView().kind, 'warView')

    const field = new internal.Fields_Field.Field(true)
    const stubFieldView = field.getView()
    assert.equal(stubFieldView.kind, 'fieldView')
    for (const [getter, setter] of [
      ['getUnitsVisible', 'setUnitsVisible'],
      ['getTileObjectsVisible', 'setTileObjectsVisible'],
      ['getTileBasesVisible', 'setTileBasesVisible'],
      ['getTileDecorationsVisible', 'setTileDecorationsVisible'],
    ]) {
      assert.equal(stubFieldView[getter](), true, `stub ${getter} default`)
      stubFieldView[setter](false)
      assert.equal(stubFieldView[getter](), false, `stub ${getter} after false`)
      stubFieldView[setter](true)
      assert.equal(stubFieldView[getter](), true, `stub ${getter} after true`)
    }

    const tile = new internal.Tiles_Tile.Tile(true)
    assert.equal(tile.getView().kind, 'tileView')
    calls.length = 0
    tile.dispose()
    assert.deepEqual(calls, ['releaseTileView', 'tileView.dispose'])

    const unit = new internal.Units_Unit.Unit(true)
    assert.equal(unit.getView().kind, 'unitView')
    calls.length = 0
    unit.dispose()
    assert.deepEqual(calls, ['releaseUnitView', 'unitView.dispose'])
  } finally {
    bvf.resetForTest()
  }
})

test('Stages_BoardRuntime installs idempotently, preserves dispose-before-release pool order, narrows concretely, and tears down cleanly', async () => {
  const load = await loadBoardInternalModules({
    window: {
      URL,
      Number,
      CLIENT_VERSION: 'DEVELOP',
      GAME_VERSION: 'Legacy',
      console,
    },
  })
  const board = await load(path.join(srcDir, 'internalBoard.ts'))
  const origLoadSource = board.Ui_Components_UiImage.UiImage.prototype.loadSource
  board.Ui_Components_UiImage.UiImage.prototype.loadSource = function () {
    return Promise.resolve()
  }
  const bvf = board.UiBridges_BoardViewFactory
  const runtime = board.Stages_BoardRuntime
  const tilePool = board.Tiles_TileViewPool.TileViewPool.getInstance()
  const unitPool = board.Units_UnitViewPool.UnitViewPool.getInstance()

  try {
    runtime.uninstallForTest()
    bvf.resetForTest()
    assert.equal(runtime.isInstalled(), false)
    assert.equal(bvf.hasFactory(), false)

    runtime.install()
    runtime.install()
    assert.equal(runtime.isInstalled(), true)
    assert.equal(bvf.hasFactory(), true)

    const factory = bvf.requireFactory()

    // TileView dispose strictly precedes pool release
    const tileOrder = []
    const tileView = factory.acquireTileView()
    const origTileDispose = tileView.dispose.bind(tileView)
    const origTileRelease = tilePool.release.bind(tilePool)
    tileView.dispose = () => {
      tileOrder.push('dispose')
      origTileDispose()
    }
    tilePool.release = v => {
      tileOrder.push('release')
      origTileRelease(v)
    }
    try {
      factory.releaseTileView(tileView)
    } finally {
      tileView.dispose = origTileDispose
      tilePool.release = origTileRelease
    }
    assert.deepEqual(tileOrder, ['dispose', 'release'])

    // UnitView dispose strictly precedes pool release
    const unitOrder = []
    const unitView = factory.acquireUnitView()
    const origUnitDispose = unitView.dispose.bind(unitView)
    const origUnitRelease = unitPool.release.bind(unitPool)
    unitView.dispose = () => {
      unitOrder.push('dispose')
      origUnitDispose()
    }
    unitPool.release = v => {
      unitOrder.push('release')
      origUnitRelease(v)
    }
    try {
      factory.releaseUnitView(unitView)
    } finally {
      unitView.dispose = origUnitDispose
      unitPool.release = origUnitRelease
    }
    assert.deepEqual(unitOrder, ['dispose', 'release'])

    // Concrete narrowing helpers accept real instances and reject fakes
    assert.equal(runtime.asConcreteWarView(factory.createWarView()) instanceof board.BaseWar_View_WarView.WarView, true)
    assert.equal(runtime.asConcreteFieldView(factory.createFieldView()) instanceof board.Fields_FieldView.FieldView, true)
    assert.equal(runtime.asConcreteTileMapView(factory.createTileMapView()) instanceof board.Tiles_TileMapView.TileMapView, true)
    assert.equal(runtime.asConcreteTileView(tileView) instanceof board.Tiles_TileView.TileView, true)
    assert.equal(runtime.asConcreteUnitMapView(factory.createUnitMapView()) instanceof board.Units_UnitMapView.UnitMapView, true)
    assert.equal(runtime.asConcreteUnitView(unitView) instanceof board.Units_UnitView.UnitView, true)
    assert.equal(runtime.asConcreteActionPlannerView(factory.createActionPlannerView()) instanceof board.ActionPlanners_ActionPlannerView.ActionPlannerView, true)
    assert.equal(runtime.asConcreteCursorView(factory.createCursorView()) instanceof board.BaseWar_View_BwCursorView.BwCursorView, true)
    assert.equal(runtime.asConcreteGridVisualEffectView(factory.createGridVisualEffectView()) instanceof board.BaseWar_View_BwGridVisualEffectView.BwGridVisualEffectView, true)
    assert.equal(runtime.asConcreteWeatherView(factory.createWeatherView()) instanceof board.Weathers_View.View, true)

    assert.throws(() => runtime.asConcreteWarView({}), /Expected concrete WarView/)
    assert.throws(() => runtime.asConcreteFieldView({}), /Expected concrete FieldView/)
    assert.throws(() => runtime.asConcreteTileView({}), /Expected concrete TileView/)
    assert.throws(() => runtime.asConcreteUnitView({}), /Expected concrete UnitView/)

    // Real FieldView implements all 8 IBoardFieldView layer visibility methods and forwards to child views
    const fieldView = factory.createFieldView()
    const tileMapView = factory.createTileMapView()
    const unitMapView = factory.createUnitMapView()
    fieldView.init({
      getTileMap: () => ({ getView: () => tileMapView }),
      getUnitMap: () => ({ getView: () => unitMapView }),
      getActionPlanner: () => undefined,
      getCursor: () => undefined,
      getGridVisualEffect: () => undefined,
    })
    for (const [getter, setter, readChild] of [
      ['getUnitsVisible', 'setUnitsVisible', () => unitMapView.getIsVisible()],
      ['getTileObjectsVisible', 'setTileObjectsVisible', () => tileMapView.getObjectLayerVisible()],
      ['getTileBasesVisible', 'setTileBasesVisible', () => tileMapView.getBaseLayerVisible()],
      ['getTileDecorationsVisible', 'setTileDecorationsVisible', () => tileMapView.getDecorationLayerVisible()],
    ]) {
      assert.equal(fieldView[getter](), true, `${getter} default`)
      assert.equal(readChild(), true, `${getter} child default`)
      fieldView[setter](false)
      assert.equal(fieldView[getter](), false, `${getter} after false`)
      assert.equal(readChild(), false, `${getter} child after false`)
      fieldView[setter](true)
      assert.equal(fieldView[getter](), true, `${getter} after true`)
      assert.equal(readChild(), true, `${getter} child after true`)
    }

    runtime.uninstallForTest()
    runtime.uninstallForTest()
    assert.equal(runtime.isInstalled(), false)
    assert.equal(bvf.hasFactory(), false)
  } finally {
    board.Ui_Components_UiImage.UiImage.prototype.loadSource = origLoadSource
    runtime.uninstallForTest()
    bvf.resetForTest()
    board.Stages_BoardHost.resetForTest()
    board.Stages_MapPreviewHost.resetForTest()
  }
})

test('MapPreviewBridge.open awaits ensureBoardLoaded when unbound and proceeds if loader binds adapter', async () => {
  const load = await loadInternalModules()
  const internal = await load(path.join(srcDir, 'internal.ts'))
  const bvf = internal.UiBridges_BoardViewFactory
  const bridge = internal.UiBridges_MapPreviewBridge

  try {
    bvf.resetForTest()
    bridge.resetForTest()

    const events = []
    // Unbound with no loader resolves safely as no-op
    await bridge.open({ source: { kind: 'mapData', mapRawData: {}, gameConfig: {} } })
    assert.deepEqual(events, [])

    // Loader binds adapter asynchronously before _adapter.open runs
    bvf.registerBoardLoader(async () => {
      events.push('ensureBoardLoaded')
      bridge.bindAdapter({
        open: async () => { events.push('adapter.open') },
        close() {},
        setBoardViewTransform: () => false,
        rotateClockwise90: () => false,
        rotateCounterClockwise90: () => false,
        flipHorizontal: () => false,
        flipVertical: () => false,
        resetTransform: () => false,
        applyStagePadding() {},
        getSnapshot: () => ({
          isOpen: false,
          isReady: false,
          transformId: 0,
          safeAreaStage: { left: 0, right: 0, top: 0, bottom: 0 },
          backdropEnabled: false,
          revision: 0,
        }),
        subscribe: () => () => {},
      })
    })
    await bridge.open({ source: { kind: 'mapData', mapRawData: {}, gameConfig: {} } })
    assert.deepEqual(events, ['ensureBoardLoaded', 'adapter.open'])
  } finally {
    bridge.resetForTest()
    bvf.resetForTest()
  }
})

test('Helpers_GameFlow awaits ensureBoardLoaded before loadWar across all 5 goto*War functions', async () => {
  const calls = []
  const fakeWar = {
    getWarId: () => 99,
    getPlayerInTurn: () => ({ getCoCategoryId: () => 1 }),
    setOverridingBgmCode() {},
  }
  const internal = {
    UiBridges_BoardViewFactory: {
      ensureBoardLoaded: async () => { calls.push('ensureBoardLoaded') },
    },
    MultiPlayerWar_Model_MpwModel: {
      loadWar: async () => { calls.push('MpwModel.loadWar'); return fakeWar },
      unloadWar() {},
    },
    ReplayWar_Model_RwModel: {
      loadWar: async () => { calls.push('RwModel.loadWar'); return fakeWar },
      unloadWar() {},
    },
    HalfwayReplayWar_Model_HrwModel: {
      loadWar: async () => { calls.push('HrwModel.loadWar'); return fakeWar },
      unloadWar() {},
    },
    SinglePlayerWars_ProviderForDualWars: {
      loadWar: async () => { calls.push('DualWars.loadWar'); return fakeWar },
      unloadWar() {},
    },
    SinglePlayerWars_ProviderForUnifiedWar: {
      loadWar: async () => { calls.push('UnifiedWar.loadWar'); return fakeWar },
      unloadWar() {},
    },
    MapEditor_Models_MeModel: {
      loadWar: async () => { calls.push('MeModel.loadWar'); return fakeWar },
      unloadWar() {},
    },
    AppSessions_ActiveWarStore: { setActiveWar() {}, clearActiveWar() {} },
    AppSessions_NavigationStore: { resetRoute() {} },
    Sounds_SoundPlayer: { playCoBgmWithWar() {}, playBgm() {} },
    Users_Model: {
      getSelfSettingsCoBgmCodeArray: () => [],
      getSelfSettingsBgmCodeForMapEditor: () => 0,
    },
    WarOperations_AutoWarOpManager: { generateAndRunAutoOps: async () => {} },
  }

  const compiled = ts.transpileModule(
    readFileSync(path.join(srcDir, 'helpers', 'GameFlow.ts'), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const ctx = {
    exports: {},
    require(specifier) {
      if (/\/internal(?:\.ts)?$/.test(specifier)) return internal
      return { SpmWarSaveSlotExtraData: { fromJson: v => v } }
    },
  }
  vm.runInNewContext(compiled, ctx)
  const gameFlow = ctx.exports

  calls.length = 0
  await gameFlow.gotoMultiPlayerWar({})
  assert.deepEqual(calls, ['ensureBoardLoaded', 'MpwModel.loadWar'])

  calls.length = 0
  await gameFlow.gotoReplayWar({}, 1)
  assert.deepEqual(calls, ['ensureBoardLoaded', 'RwModel.loadWar'])

  calls.length = 0
  await gameFlow.gotoHalfwayReplayWar({})
  assert.deepEqual(calls, ['ensureBoardLoaded', 'HrwModel.loadWar'])

  calls.length = 0
  await gameFlow.gotoSinglePlayerWar({
    warData: { getSettingsForSrw: () => false, getSettingsForCaw: () => false, getSettingsForRlw: () => false },
    slotIndex: null,
    slotExtraData: null,
  })
  assert.deepEqual(calls, ['ensureBoardLoaded', 'UnifiedWar.loadWar'])

  calls.length = 0
  await gameFlow.gotoMapEditorWar({
    mapRawData: undefined,
    slotIndex: 0,
    isReview: false,
    srcNormalMapIdForAddEvent: null,
    gridMarkData: undefined,
  })
  assert.deepEqual(calls, ['ensureBoardLoaded', 'MeModel.loadWar'])
})

test('BoardViewFactory getSnapshot and subscribe track load lifecycle, unregister edge cases, and resetForTest', async () => {
  const load = await loadInternalModules()
  const internal = await load(path.join(srcDir, 'internal.ts'))
  const bvf = internal.UiBridges_BoardViewFactory

  try {
    bvf.resetForTest()
    const s0 = bvf.getSnapshot()
    assert.equal(Object.is(s0, bvf.getSnapshot()), true)
    assert.equal(Object.isFrozen(s0), true)
    assert.deepEqual({ ...s0 }, {
      status: 'idle',
      hasFactory: false,
      lastErrorMessage: null,
      revision: 0,
    })

    const snapshots = []
    const unsubscribe = bvf.subscribe(snap => {
      snapshots.push(snap)
    })

    // No loader registered leaves snapshot unchanged
    await bvf.ensureBoardLoaded()
    assert.equal(bvf.getSnapshot().revision, 0)
    assert.equal(snapshots.length, 0)

    // idle -> loading -> loaded via loader registering factory (single loaded transition)
    const factoryA = createStubFactory()
    const d1 = createDeferred()
    bvf.registerBoardLoader(() => d1.promise)
    const p1 = bvf.ensureBoardLoaded()
    assert.deepEqual({ ...bvf.getSnapshot() }, {
      status: 'loading',
      hasFactory: false,
      lastErrorMessage: null,
      revision: 1,
    })
    const unregA = bvf.registerFactory(factoryA)
    d1.resolve()
    await p1
    assert.deepEqual({ ...bvf.getSnapshot() }, {
      status: 'loaded',
      hasFactory: true,
      lastErrorMessage: null,
      revision: 2,
    })
    assert.deepEqual(snapshots.map(s => s.status), ['loading', 'loaded'])

    // Stale unregister does not change snapshot; active unregister is idempotent
    const factoryB = createStubFactory()
    const unregB = bvf.registerFactory(factoryB)
    const revAfterB = bvf.getSnapshot().revision
    unregA()
    assert.equal(bvf.getSnapshot().revision, revAfterB)
    assert.equal(bvf.getSnapshot().hasFactory, true)
    unregB()
    unregB()
    assert.equal(bvf.getSnapshot().status, 'idle')
    assert.equal(bvf.getSnapshot().hasFactory, false)

    // Unregister during an active in-flight load falls back to loading
    const dInFlight = createDeferred()
    bvf.registerBoardLoader(() => dInFlight.promise)
    const pInFlight = bvf.ensureBoardLoaded()
    const unregMid = bvf.registerFactory(factoryA)
    assert.equal(bvf.getSnapshot().status, 'loaded')
    unregMid()
    assert.equal(bvf.getSnapshot().status, 'loading')
    // No-factory adapter-only loader resolves back to idle (neither stuck loading nor falsely loaded)
    dInFlight.resolve()
    await pInFlight
    assert.equal(bvf.getSnapshot().status, 'idle')
    assert.equal(bvf.getSnapshot().hasFactory, false)

    // Async rejection and sync throw transition error -> loading -> loaded with message extraction
    const dFail = createDeferred()
    bvf.registerBoardLoader(() => dFail.promise)
    const pFail = bvf.ensureBoardLoaded()
    const asyncErr = new Error('board chunk 404')
    dFail.reject(asyncErr)
    await assert.rejects(() => pFail, err => err === asyncErr)
    assert.equal(bvf.getSnapshot().status, 'error')
    assert.equal(bvf.getSnapshot().lastErrorMessage, 'board chunk 404')

    bvf.registerBoardLoader(() => {
      throw 'string-board-boom'
    })
    await assert.rejects(() => bvf.ensureBoardLoaded(), err => err === 'string-board-boom')
    assert.equal(bvf.getSnapshot().status, 'error')
    assert.equal(bvf.getSnapshot().lastErrorMessage, 'string-board-boom')

    bvf.registerBoardLoader(async () => {
      bvf.registerFactory(factoryA)
    })
    await bvf.ensureBoardLoaded()
    assert.equal(bvf.getSnapshot().status, 'loaded')
    assert.equal(bvf.getSnapshot().lastErrorMessage, null)

    // Re-entrant unsubscribe inside listener
    const reentrant = []
    const unsubReentrant = bvf.subscribe(snap => {
      reentrant.push(snap.status)
      unsubReentrant()
    })
    bvf.resetForTest()
    assert.equal(bvf.getSnapshot().revision, 0)
    assert.equal(bvf.getSnapshot().status, 'idle')
    bvf.registerFactory(factoryA)
    assert.deepEqual(reentrant, [])

    unsubscribe()
    unsubscribe()
    unsubReentrant()

    // Stale in-flight settle after resetForTest does not emit or clobber new snapshot
    bvf.resetForTest()
    const postResetEvents = []
    const staleDeferred = createDeferred()
    bvf.registerBoardLoader(() => staleDeferred.promise)
    const stalePromise = bvf.ensureBoardLoaded()
    bvf.resetForTest()
    bvf.subscribe(snap => postResetEvents.push(snap.status))
    staleDeferred.resolve()
    await stalePromise
    assert.deepEqual(postResetEvents, [])
    assert.equal(bvf.getSnapshot().status, 'idle')
  } finally {
    bvf.resetForTest()
  }
})

test('BoardViewFactory reports boardChunk errors safely and ignores stale rejections after resetForTest', async () => {
  const createIsolatedBvf = onReport => {
    const reports = []
    const internal = {
      AppSessions_ClientErrorReporter: {
        reportBootstrapError(stage, error) {
          reports.push({ stage, error })
          if (onReport) return onReport(stage, error)
          return true
        },
      },
    }
    const compiled = ts.transpileModule(
      readFileSync(path.join(srcDir, 'uiBridges', 'BoardViewFactory.ts'), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const ctx = {
      exports: {},
      Error,
      Object,
      Promise,
      Set,
      Array,
      String,
      require(specifier) {
        assert.match(specifier, /\/internal(?:\.ts)?$/)
        return internal
      },
    }
    vm.runInNewContext(compiled, ctx)
    return { bvf: ctx.exports, reports }
  }

  // Async reject + sync throw report exact error with stage "boardChunk"
  const { bvf, reports } = createIsolatedBvf()
  const asyncErr = new Error('async board chunk failed')
  bvf.registerBoardLoader(async () => { throw asyncErr })
  await assert.rejects(() => bvf.ensureBoardLoaded(), err => err === asyncErr)
  assert.equal(reports.length, 1)
  assert.equal(reports[0].stage, 'boardChunk')
  assert.equal(reports[0].error, asyncErr)

  const syncErr = new Error('sync board chunk failed')
  bvf.registerBoardLoader(() => { throw syncErr })
  await assert.rejects(() => bvf.ensureBoardLoaded(), err => err === syncErr)
  assert.equal(reports.length, 2)
  assert.equal(reports[1].stage, 'boardChunk')
  assert.equal(reports[1].error, syncErr)

  // Same-realm Error with whitespace-only message falls back to Error.name
  const blankErr = new Error('   ')
  bvf.registerBoardLoader(() => { throw blankErr })
  await assert.rejects(() => bvf.ensureBoardLoaded(), err => err === blankErr)
  assert.equal(bvf.getSnapshot().status, 'error')
  assert.equal(bvf.getSnapshot().lastErrorMessage, 'Error')
  assert.equal(reports.length, 3)

  // Stale in-flight rejection after resetForTest does NOT report telemetry
  const staleDeferred = createDeferred()
  bvf.registerBoardLoader(() => staleDeferred.promise)
  const stalePromise = bvf.ensureBoardLoaded()
  bvf.resetForTest()
  const staleErr = new Error('stale board reject')
  staleDeferred.reject(staleErr)
  await assert.rejects(() => stalePromise, err => err === staleErr)
  assert.equal(reports.length, 3)

  // Telemetry failure never masks original chunk error and status still records error
  const isolatedThrow = createIsolatedBvf(() => { throw new Error('telemetry boom') })
  const origErr = new Error('original board error')
  isolatedThrow.bvf.registerBoardLoader(async () => { throw origErr })
  await assert.rejects(() => isolatedThrow.bvf.ensureBoardLoaded(), err => err === origErr)
  assert.equal(isolatedThrow.reports.length, 1)
  assert.equal(isolatedThrow.bvf.getSnapshot().status, 'error')
  assert.equal(isolatedThrow.bvf.getSnapshot().lastErrorMessage, 'original board error')
})

test('BoardViewFactory manages preferred screen adapter mode with legacyScaled default and resetForTest restoration', async () => {
  const load = await loadInternalModules()
  const internal = await load(path.join(srcDir, 'internal.ts'))
  const bvf = internal.UiBridges_BoardViewFactory

  try {
    bvf.resetForTest()
    assert.equal(bvf.getPreferredScreenAdapterMode(), 'legacyScaled')

    bvf.setPreferredScreenAdapterMode('viewport')
    assert.equal(bvf.getPreferredScreenAdapterMode(), 'viewport')

    bvf.setPreferredScreenAdapterMode('legacyScaled')
    assert.equal(bvf.getPreferredScreenAdapterMode(), 'legacyScaled')

    bvf.setPreferredScreenAdapterMode('viewport')
    bvf.resetForTest()
    assert.equal(bvf.getPreferredScreenAdapterMode(), 'legacyScaled')
  } finally {
    bvf.resetForTest()
  }
})

test('Helpers_GameFlow clears ActiveWarStore before unloading or loading wars across all entry points and survives dual-war reload', async () => {
  const calls = []
  const fakeWar = {
    getWarId: () => 99,
    getPlayerInTurn: () => ({ getCoCategoryId: () => 1 }),
    setOverridingBgmCode() {},
  }
  const internal = {
    UiBridges_BoardViewFactory: {
      ensureBoardLoaded: async () => { calls.push('ensureBoardLoaded') },
    },
    MultiPlayerWar_Model_MpwModel: {
      loadWar: async () => { calls.push('MpwModel.loadWar'); return fakeWar },
      unloadWar: () => { calls.push('MpwModel.unloadWar') },
    },
    ReplayWar_Model_RwModel: {
      loadWar: async () => { calls.push('RwModel.loadWar'); return fakeWar },
      unloadWar: () => { calls.push('RwModel.unloadWar') },
    },
    HalfwayReplayWar_Model_HrwModel: {
      loadWar: async () => { calls.push('HrwModel.loadWar'); return fakeWar },
      unloadWar: () => { calls.push('HrwModel.unloadWar') },
    },
    SinglePlayerWars_ProviderForUnifiedWar: {
      loadWar: async () => { calls.push('UnifiedWar.loadWar'); return fakeWar },
      unloadWar: () => { calls.push('UnifiedWar.unloadWar') },
    },
    SinglePlayerWars_ProviderForDualWars: {
      loadWar: async () => { calls.push('DualWars.loadWar'); return fakeWar },
      unloadWar: () => { calls.push('DualWars.unloadWar') },
    },
    MapEditor_Models_MeModel: {
      loadWar: async () => { calls.push('MeModel.loadWar'); return fakeWar },
      unloadWar: () => { calls.push('MeModel.unloadWar') },
    },
    AppSessions_ActiveWarStore: {
      setActiveWar: () => { calls.push('ActiveWarStore.setActiveWar') },
      clearActiveWar: () => { calls.push('ActiveWarStore.clearActiveWar') },
    },
    AppSessions_AppCore: { markEnteredLobby() {} },
    AppSessions_NavigationStore: {
      resetRoute() {},
      resetStack() {},
      buildCanonicalStack: route => [route],
    },
    Sounds_SoundPlayer: { playCoBgmWithWar() {}, playBgm() {} },
    Users_Model: {
      getSelfSettingsCoBgmCodeArray: () => [],
      getSelfSettingsBgmCodeForLobby: () => 0,
      getSelfSettingsBgmCodeForMapEditor: () => 0,
    },
    WarOperations_AutoWarOpManager: { generateAndRunAutoOps: async () => {} },
  }

  const compiled = ts.transpileModule(
    readFileSync(path.join(srcDir, 'helpers', 'GameFlow.ts'), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const ctx = {
    exports: {},
    require(specifier) {
      if (/\/internal(?:\.ts)?$/.test(specifier)) return internal
      return { SpmWarSaveSlotExtraData: { fromJson: v => v } }
    },
  }
  vm.runInNewContext(compiled, ctx)
  const gameFlow = ctx.exports

  const expectTeardownOrder = (loadName, hasEnsureBoard = true) => {
    const clearIdx = calls.indexOf('ActiveWarStore.clearActiveWar')
    assert.ok(clearIdx >= 0, 'clearActiveWar must be called')
    if (hasEnsureBoard) {
      assert.ok(calls.indexOf('ensureBoardLoaded') < clearIdx, 'ensureBoardLoaded must precede clearActiveWar')
    }
    const unloadCalls = calls.filter(c => c.endsWith('.unloadWar'))
    assert.equal(unloadCalls.length, 6, 'all 6 war providers must be unloaded')
    for (const unloadName of unloadCalls) {
      assert.ok(clearIdx < calls.indexOf(unloadName), `clearActiveWar must precede ${unloadName}`)
    }
    if (loadName != null) {
      const loadIdx = calls.indexOf(loadName)
      assert.ok(clearIdx < loadIdx, `clearActiveWar must precede ${loadName}`)
      for (const unloadName of unloadCalls) {
        assert.ok(calls.indexOf(unloadName) < loadIdx, `${unloadName} must precede ${loadName}`)
      }
      assert.ok(loadIdx < calls.indexOf('ActiveWarStore.setActiveWar'), `${loadName} must precede setActiveWar`)
    }
  }

  calls.length = 0
  await gameFlow.gotoMultiPlayerWar({})
  expectTeardownOrder('MpwModel.loadWar')

  calls.length = 0
  await gameFlow.gotoReplayWar({}, 1)
  expectTeardownOrder('RwModel.loadWar')

  calls.length = 0
  await gameFlow.gotoHalfwayReplayWar({})
  expectTeardownOrder('HrwModel.loadWar')

  calls.length = 0
  await gameFlow.gotoSinglePlayerWar({
    warData: { getSettingsForSrw: () => false, getSettingsForCaw: () => false, getSettingsForRlw: () => true },
    slotIndex: null,
    slotExtraData: null,
  })
  expectTeardownOrder('DualWars.loadWar')

  calls.length = 0
  await gameFlow.gotoSinglePlayerWar({
    warData: { getSettingsForSrw: () => false, getSettingsForCaw: () => false, getSettingsForRlw: () => false },
    slotIndex: null,
    slotExtraData: null,
  })
  expectTeardownOrder('UnifiedWar.loadWar')

  calls.length = 0
  await gameFlow.gotoMapEditorWar({
    mapRawData: undefined,
    slotIndex: 0,
    isReview: false,
    srcNormalMapIdForAddEvent: null,
    gridMarkData: undefined,
  })
  expectTeardownOrder('MeModel.loadWar')

  calls.length = 0
  gameFlow.gotoLobby()
  expectTeardownOrder(null, false)

  calls.length = 0
  gameFlow.gotoRlwCampPanel()
  expectTeardownOrder(null, false)

  // End-to-end reload with real ActiveWarStore, WarHudStore, and Notifications_Dispatcher
  const load = await loadInternalModules()
  const realInternal = await load(path.join(srcDir, 'internal.ts'))
  const activeWarStore = realInternal.AppSessions_ActiveWarStore
  const warHudStore = realInternal.AppSessions_WarHudStore
  const dispatcher = realInternal.Notifications_Dispatcher
  const GridIndex = realInternal.AuxiliaryTypes_GridIndex.GridIndex

  warHudStore.resetForTest()
  activeWarStore.reset()
  warHudStore.install()

  try {
    const createMockDualWar = (turnIndex) => {
      let isRunning = false
      let unitMapRows = [[null]]
      const cursor = { getGridIndex: () => new GridIndex(0, 0) }
      const player = {
        getUserId: () => 1,
        getTeamIndex: () => 1,
        getCoId: () => 1,
        getCoCategoryId: () => 1,
        getAliveState: () => 0,
        getFund: () => 1000,
        getCoCurrentEnergy: () => 0,
        getCoMaxEnergy: () => 100,
        getCoPowerEnergy: () => 50,
        getCoSuperPowerEnergy: () => 100,
        getCoZoneExpansionEnergyList: () => [],
        getCoUsingSkillType: () => 0,
        getCoEnergyType: () => 0,
        getCoSkills: () => [],
        checkCanUseCoSkill: () => false,
        checkIsNeutral: () => false,
        getActiveTalentDraw: () => null,
        getPendingTalentDrawTicketArray: () => [],
        getUnitAndTileSkinId: () => 1,
      }
      const actionPlanner = {
        getStateId: () => 0,
        checkIsStateRequesting: () => false,
        getIsIgnoreAllyForPreviewingAttackableArea: () => false,
        getIsIgnoreEnemyForPreviewingAttackableArea: () => false,
        getIsIgnoreEnemyForPreviewingMovableArea: () => false,
        getTileProductionGridIndex: () => null,
        getDataForUnitActionsPanel: () => ({}),
      }
      const war = Object.assign(new realInternal.SinglePlayerWars_War.War(), {
        getIsRunning: () => isRunning,
        getIsExecutingAction: () => false,
        getIsAiPaused: () => false,
        checkIsHumanInTurn: () => true,
        getPlayerIndexInTurn: () => 1,
        getTurnManager: () => ({ getTurnIndex: () => turnIndex, getPhaseCode: () => 1, getPlayerIndexInTurn: () => 1 }),
        getPlayerInTurn: () => player,
        getPlayerManager: () => ({
          getPlayer: () => player,
          getWatcherTeamIndexesForSelf: () => new Set([1]),
          getAllPlayers: () => [player],
          getAllPlayersDict: () => new Map([[1, player]]),
        }),
        getCommonSettingManager: () => ({ getSettingsUnitAndTileSkinId: () => 1, getInstanceWarRule: () => ({ getTaskObjectiveFullData: () => null }) }),
        getFogMap: () => ({ checkHasFogCurrently: () => false }),
        getTileMap: () => ({
          getMapSize: () => ({ getWidth: () => 1, getHeight: () => 1 }),
          getTotalIncomeForPlayer: () => 0,
          getTile: () => ({
            getTileTypeId: () => 1,
            getCustomName: () => null,
            getDefenseAmount: () => 0,
            getCurrentHp: () => 0,
            getMaxHp: () => null,
            getCurrentCapturePoint: () => 0,
            getMaxCapturePoint: () => null,
            getCurrentBuildPoint: () => 0,
            getMaxBuildPoint: () => null,
            getLocationIdList: () => [],
          }),
        }),
        getUnitMap: () => ({
          getAllUnitsOnMap: () => [],
          getUnitOnMap: g => unitMapRows[g.getX()][g.getY()] ?? null,
        }),
        getWeatherManager: () => ({ getCurrentWeatherType: () => 0 }),
        getCursor: () => cursor,
        getActionPlanner: () => actionPlanner,
        getDamagePreviewSettings: () => ({ isEnabled: false, settings: [] }),
        getWarEventManager: () => ({ getOpaIdArray: () => [] }),
        getTaskObjectiveManager: () => ({ getStateArray: () => [] }),
        getRetractManager: () => ({ getCanRetract: () => false }),
        getIdleUnitGridIndex: () => null,
        getIdleBuildingGridIndex: () => null,
        calculateTotalScore: () => 0,
        setOverridingBgmCode() {},
        startRunning() {
          isRunning = true
          dispatcher.dispatch('BwCursorGridIndexChanged', { cursor })
          dispatcher.dispatch('ActionPlannerMovePathChanged', { war })
          dispatcher.dispatch('ActionPlannerStateSet', { war, prevStateId: 0, stateId: 0 })
        },
        dispose() {
          isRunning = false
          unitMapRows = []
        },
      })
      return war
    }

    let currentOuterWar = null
    let nextTurnIndex = 1
    const e2eInternal = {
      ...internal,
      AppSessions_ActiveWarStore: activeWarStore,
      SinglePlayerWars_ProviderForDualWars: {
        loadWar: async () => {
          currentOuterWar?.dispose()
          currentOuterWar = createMockDualWar(nextTurnIndex++)
          currentOuterWar.startRunning()
          return currentOuterWar
        },
        unloadWar: () => {
          currentOuterWar?.dispose()
          currentOuterWar = null
        },
      },
    }
    const e2eCtx = {
      exports: {},
      require(specifier) {
        if (/\/internal(?:\.ts)?$/.test(specifier)) return e2eInternal
        return { SpmWarSaveSlotExtraData: { fromJson: v => v } }
      },
    }
    vm.runInNewContext(compiled, e2eCtx)
    const e2eGameFlow = e2eCtx.exports
    const rlwWarData = { getSettingsForSrw: () => false, getSettingsForCaw: () => false, getSettingsForRlw: () => true }

    await e2eGameFlow.gotoSinglePlayerWar({ warData: rlwWarData, slotIndex: null, slotExtraData: null })
    const firstWar = activeWarStore.getWarInstance()
    assert.equal(warHudStore.getSnapshot().header.turnIndex, 1)

    await e2eGameFlow.gotoSinglePlayerWar({ warData: rlwWarData, slotIndex: null, slotExtraData: null })
    const secondWar = activeWarStore.getWarInstance()
    assert.notEqual(secondWar, firstWar)
    assert.equal(firstWar.getIsRunning(), false)
    assert.equal(secondWar.getIsRunning(), true)
    assert.equal(warHudStore.getSnapshot().activeWarKind, 'SinglePlayerWar')
    assert.equal(warHudStore.getSnapshot().header.turnIndex, 2)
  } finally {
    warHudStore.resetForTest()
    activeWarStore.reset()
  }
})
