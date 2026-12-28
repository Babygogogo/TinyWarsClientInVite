import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

function toPlain(value) {
  return JSON.parse(JSON.stringify(value))
}

function loadTsModule(relPath, deps) {
  const source = readFileSync(new URL(`../src/${relPath}`, import.meta.url), 'utf8')
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS },
  }).outputText
  const ctx = {
    exports: {},
    Math,
    Set,
    Map,
    Object,
    Array,
    Number,
    require(specifier) {
      if (/\/proto\//.test(specifier)) {
        return { MapRawData: {}, SerialWar: {}, MapSimpleDialogue: {}, GridMarkData: class {}, SerialDrawVoteManager: class {} }
      }
      assert.match(specifier, /\/internal(?:\.ts)?$/)
      return deps
    },
  }
  vm.runInNewContext(compiled, ctx)
  return ctx.exports
}

function createGridIndex(x, y) {
  return class GridIndex {
    constructor(gx = x, gy = y) {
      this._x = gx
      this._y = gy
    }
    getX() { return this._x }
    getY() { return this._y }
    checkIsEqual(other) { return other != null && this._x === other.getX() && this._y === other.getY() }
    checkIsInsideMap(size) { return this._x >= 0 && this._y >= 0 && this._x < size.w && this._y < size.h }
  }
}

function createEnvironment() {
  let showAutoAdjustToggle = false
  const GridIndex = createGridIndex(0, 0)

  const DrawerMode = {
    Preview: 0,
    DrawUnit: 1,
    DrawTileBase: 2,
    DrawTileDecoration: 3,
    DrawTileObject: 4,
    DeleteUnit: 5,
    DeleteTileDecoration: 6,
    DeleteTileObject: 7,
    AddTileToLocation: 8,
    DeleteTileFromLocation: 9,
    PasteTile: 10,
    PasteUnit: 11,
  }

  const rawInternal = {
    AuxiliaryTypes_GridIndex: { GridIndex },
    Geometries_Constants: { SymmetryTypeId: { None: 0, LeftToRight: 1, UpToDown: 2 }, BoardViewTransformId: { Identity: 0 } },
    Geometries_Utils_BoardViewTransform: {},
    LocalData_Storage: { getShowMapEditorAutoAdjustToggle: () => showAutoAdjustToggle },
    MapEditors_Constants: { DrawerMode },
  }

  rawInternal.AuxiliaryTypes_ExternalStore = loadTsModule('auxiliaryTypes/ExternalStore.ts', rawInternal)
  rawInternal.Notifications_Dispatcher = loadTsModule('notifications/Dispatcher.ts', rawInternal)
  rawInternal.UiBridges_BoardCameraBridge = loadTsModule('uiBridges/BoardCameraBridge.ts', rawInternal)
  rawInternal.AppSessions_ActiveWarStore = loadTsModule('appSessions/ActiveWarStore.ts', rawInternal)
  rawInternal.AppSessions_MeEditorStore = loadTsModule('appSessions/MeEditorStore.ts', rawInternal)

  const makeMockMeWar = (opts = {}) => {
    const locations = new Map(opts.locations ?? [])
    const state = {
      isReviewingMap: opts.isReviewingMap ?? false,
      isMapModified: opts.isMapModified ?? false,
      mode: opts.mode ?? DrawerMode.Preview,
      tileBase: null,
      tileDecoration: null,
      tileObject: null,
      targetUnit: null,
      canUndo: false,
      canRedo: false,
      pasteTile: null,
      pasteUnit: null,
      symmetry: 0,
      isRealTimeAdjust: true,
      cursorGrid: opts.cursorGrid ?? new GridIndex(1, 2),
      mapSize: opts.mapSize ?? { w: 10, h: 10 },
    }
    const cursor = { getGridIndex: () => state.cursorGrid }
    const drawer = {
      getMode: () => state.mode,
      getDrawTargetTileBaseData: () => state.tileBase,
      getDrawTargetTileDecorationData: () => state.tileDecoration,
      getDrawTargetTileObjectData: () => state.tileObject,
      getDrawTargetUnit: () => state.targetUnit,
      checkCanUndo: () => state.canUndo,
      checkCanRedo: () => state.canRedo,
      getDataForPasteTile: () => state.pasteTile,
      getDataForPasteUnit: () => state.pasteUnit,
      getSymmetricalDrawType: () => state.symmetry,
      getIsRealTimeAdjust: () => state.isRealTimeAdjust,
    }
    return {
      _state: state,
      _locations: locations,
      getDrawer: () => drawer,
      getIsReviewingMap: () => state.isReviewingMap,
      getIsMapModified: () => state.isMapModified,
      getCursor: () => cursor,
      getTileMap: () => ({
        getMapSize: () => state.mapSize,
        getTile: g => ({ getLocationIdList: () => locations.get(`${g.getX()},${g.getY()}`) ?? [] }),
      }),
    }
  }

  return {
    GridIndex,
    DrawerMode,
    store: rawInternal.AppSessions_MeEditorStore,
    activeWarStore: rawInternal.AppSessions_ActiveWarStore,
    dispatcher: rawInternal.Notifications_Dispatcher,
    cameraBridge: rawInternal.UiBridges_BoardCameraBridge,
    makeMockMeWar,
    setShowAutoAdjustToggle: v => { showAutoAdjustToggle = v },
  }
}

test('MeEditorStore activates only for MapEditorWar, is idempotent, and resets on war switch or exit', () => {
  const env = createEnvironment()
  const u1 = env.store.install()
  const u2 = env.store.install()
  assert.equal(u1, u2)
  assert.equal(env.store.isInstalled(), true)

  // Ignores non-MapEditorWar
  env.activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war: {} })
  assert.equal(env.store.getSnapshot().isActive, false)

  const me1 = env.makeMockMeWar({ locations: [['1,2', [3, 7]]] })
  env.activeWarStore.setActiveWar({ kind: 'MapEditorWar', war: me1 })
  let snap = env.store.getSnapshot()
  assert.equal(snap.isActive, true)
  assert.deepEqual(toPlain(snap.cursorLocation), { x: 1, y: 2, locationIds: [3, 7] })

  // Add a recent brush on me1
  me1._state.mode = env.DrawerMode.DrawTileBase
  me1._state.tileBase = { baseType: 1, shapeId: 2 }
  env.dispatcher.dispatch('MeDrawerModeChanged')
  assert.equal(env.store.getSnapshot().recentBrushes.length, 1)

  // Switching to a different MeWar resets recentBrushes
  const me2 = env.makeMockMeWar()
  env.activeWarStore.setActiveWar({ kind: 'MapEditorWar', war: me2 })
  snap = env.store.getSnapshot()
  assert.equal(snap.isActive, true)
  assert.equal(snap.recentBrushes.length, 0)
  assert.equal(snap.activeBrush, null)

  // Exiting resets to inactive
  env.activeWarStore.clearActiveWar()
  assert.equal(env.store.getSnapshot().isActive, false)
  env.store.resetForTest()
  assert.equal(env.store.isInstalled(), false)
})

test('MeEditorStore handles 4 brush types, exact dedup move-to-front, and MAX_RECENT_BRUSH_COUNT = 30 cap', () => {
  const env = createEnvironment()
  env.store.install()
  const me = env.makeMockMeWar()
  env.activeWarStore.setActiveWar({ kind: 'MapEditorWar', war: me })

  assert.equal(env.store.MAX_RECENT_BRUSH_COUNT, 30)

  // Push all 4 kinds
  me._state.mode = env.DrawerMode.DrawTileBase
  me._state.tileBase = { baseType: 1, shapeId: 0 }
  env.dispatcher.dispatch('MeDrawerModeChanged')

  me._state.mode = env.DrawerMode.DrawTileDecoration
  me._state.tileDecoration = { decorationType: 2, shapeId: 1 }
  env.dispatcher.dispatch('MeDrawerModeChanged')

  me._state.mode = env.DrawerMode.DrawTileObject
  me._state.tileObject = { objectType: 3, shapeId: 0, playerIndex: 2 }
  env.dispatcher.dispatch('MeDrawerModeChanged')

  me._state.mode = env.DrawerMode.DrawUnit
  me._state.targetUnit = { getUnitTypeId: () => 5, getPlayerIndex: () => 1 }
  env.dispatcher.dispatch('MeDrawerModeChanged')

  assert.deepEqual(toPlain(env.store.getSnapshot().recentBrushes), [
    { kind: 'unit', unitType: 5, playerIndex: 1 },
    { kind: 'tileObject', objectType: 3, shapeId: 0, playerIndex: 2 },
    { kind: 'tileDecoration', decorationType: 2, shapeId: 1 },
    { kind: 'tileBase', baseType: 1, shapeId: 0 },
  ])

  // Re-selecting the same top brush keeps exact same array reference
  const prevBrushes = env.store.getSnapshot().recentBrushes
  env.dispatcher.dispatch('MeDrawerModeChanged')
  assert.equal(env.store.getSnapshot().recentBrushes, prevBrushes)

  // Re-selecting an older brush moves it to front without duplicating
  me._state.mode = env.DrawerMode.DrawTileBase
  me._state.tileBase = { baseType: 1, shapeId: 0 }
  env.dispatcher.dispatch('MeDrawerModeChanged')
  assert.equal(env.store.getSnapshot().recentBrushes.length, 4)
  assert.deepEqual(toPlain(env.store.getSnapshot().recentBrushes[0]), { kind: 'tileBase', baseType: 1, shapeId: 0 })

  // Cap at 30 entries
  for (let i = 1; i <= 35; ++i) {
    me._state.mode = env.DrawerMode.DrawTileBase
    me._state.tileBase = { baseType: 100 + i, shapeId: 0 }
    env.dispatcher.dispatch('MeDrawerModeChanged')
  }
  const capped = env.store.getSnapshot().recentBrushes
  assert.equal(capped.length, 30)
  assert.deepEqual(toPlain(capped[0]), { kind: 'tileBase', baseType: 135, shapeId: 0 })
  assert.deepEqual(toPlain(capped[29]), { kind: 'tileBase', baseType: 106, shapeId: 0 })
})

test('MeEditorStore updates editor flags and keeps brush/cursor references stable on hover changes', () => {
  const env = createEnvironment()
  env.store.install()
  const me = env.makeMockMeWar({ locations: [['3,4', [9]], ['1,2', [1]]] })
  env.activeWarStore.setActiveWar({ kind: 'MapEditorWar', war: me })

  me._state.mode = env.DrawerMode.DrawTileBase
  me._state.tileBase = { baseType: 2, shapeId: 1 }
  env.dispatcher.dispatch('MeDrawerModeChanged')

  const baseSnap = env.store.getSnapshot()
  env.cameraBridge.setHoveredGridIndex(new env.GridIndex(3, 4))
  const afterHover = env.store.getSnapshot()
  assert.deepEqual(toPlain(afterHover.hoverLocation), { x: 3, y: 4, locationIds: [9] })
  assert.equal(afterHover.recentBrushes, baseSnap.recentBrushes)
  assert.equal(afterHover.activeBrush, baseSnap.activeBrush)
  assert.equal(afterHover.cursorLocation, baseSnap.cursorLocation)

  // Foreign war events ignored
  const otherWar = env.makeMockMeWar()
  me._state.canUndo = true
  env.dispatcher.dispatch('MeDrawerCheckpointChanged', { war: otherWar })
  assert.equal(env.store.getSnapshot().canUndo, false)

  // Active war checkpoint/paste/symmetry/modified/adjust events update properly
  me._state.canRedo = true
  env.dispatcher.dispatch('MeDrawerCheckpointChanged', { war: me })
  assert.equal(env.store.getSnapshot().canUndo, true)
  assert.equal(env.store.getSnapshot().canRedo, true)
  assert.equal(env.store.getSnapshot().recentBrushes, baseSnap.recentBrushes)

  me._state.pasteTile = {}
  me._state.pasteUnit = [{}]
  env.dispatcher.dispatch('MeDrawerPasteDataChanged', { war: me })
  assert.equal(env.store.getSnapshot().hasPasteTile, true)
  assert.equal(env.store.getSnapshot().hasPasteUnit, true)

  me._state.symmetry = 1
  env.dispatcher.dispatch('MeDrawerSymmetryChanged', { war: me })
  assert.equal(env.store.getSnapshot().symmetricalDrawType, 1)

  env.dispatcher.dispatch('MeMapModifiedChanged', { war: me, isModified: true })
  assert.equal(env.store.getSnapshot().isMapModified, true)

  me._state.isRealTimeAdjust = false
  env.dispatcher.dispatch('MeRealTimeAdjustChanged')
  assert.equal(env.store.getSnapshot().isRealTimeAdjust, false)

  env.setShowAutoAdjustToggle(true)
  env.dispatcher.dispatch('MeAutoAdjustToggleVisibilityChanged')
  assert.equal(env.store.getSnapshot().showAutoAdjustToggle, true)

  // Foreign cursor BwCursorGridIndexChanged ignored
  const beforeCursor = env.store.getSnapshot()
  me._state.cursorGrid = new env.GridIndex(3, 4)
  env.dispatcher.dispatch('BwCursorGridIndexChanged', { cursor: {} })
  assert.equal(env.store.getSnapshot(), beforeCursor)

  // Active cursor BwCursorGridIndexChanged updates ONLY cursorLocation
  env.dispatcher.dispatch('BwCursorGridIndexChanged', { cursor: me.getCursor() })
  const afterCursor = env.store.getSnapshot()
  assert.deepEqual(toPlain(afterCursor.cursorLocation), { x: 3, y: 4, locationIds: [9] })
  assert.equal(afterCursor.recentBrushes, baseSnap.recentBrushes)
  assert.equal(afterCursor.activeBrush, baseSnap.activeBrush)
  assert.equal(afterCursor.hoverLocation, beforeCursor.hoverLocation)

  // BwTileHasLocationIdSet updates both cursorLocation and hoverLocation while preserving recentBrushes
  me._locations.set('3,4', [2, 8])
  env.dispatcher.dispatch('BwTileHasLocationIdSet')
  const afterLoc = env.store.getSnapshot()
  assert.deepEqual(toPlain(afterLoc.cursorLocation), { x: 3, y: 4, locationIds: [2, 8] })
  assert.deepEqual(toPlain(afterLoc.hoverLocation), { x: 3, y: 4, locationIds: [2, 8] })
  assert.equal(afterLoc.recentBrushes, baseSnap.recentBrushes)
})

test('Real MeDrawer checkCanUndo/checkCanRedo, _loadCheckpoint ordering, and MeWar.setIsMapModified change-only dispatch', () => {
  const events = []
  const deps = {
    BaseWar_Model_War: { War: class {} },
    BootTimers_Constants: {},
    Destructions_Utils: {},
    GameConfigs_GameConfig: {},
    Geometries_Constants: { SymmetryTypeId: { None: 0, LeftToRight: 1 } },
    Helpers_Collection: {},
    Helpers_Misc: { getExisted: v => v },
    Lang_TextType: { TextType: { A0319: 1 } },
    Lang_Utils: {},
    MapEditor_Models_MeDrawer: { MeDrawer: class {} },
    MapEditor_Models_MeHelpers: {},
    MapEditors_Constants: { DrawerMode: { Preview: 0 } },
    Notifications_Dispatcher: {
      dispatch: (type, data) => events.push({ kind: 'dispatch', type, data }),
      addEventListeners: () => {},
      removeEventListeners: () => {},
    },
    PlayerRules_Utils: {},
    Players_Constants: { PlayerIndex: { Max: 5, Neutral: 0 } },
    RogueLike_Utils: {},
    TileBases_Utils: {},
    TileDecorations_Utils: {},
    TileObjects_Utils: {},
    Tiles_Constants_Common: { TileTypeId: {}, ObjectTypeId: {} },
    Tiles_Utils_Serialization: {},
    Timer_TimerModel: {},
    UiBridges_AppUiBridge: { showToastLang: () => {} },
    Units_Unit: {},
    Units_Utils_Serialization: {},
    Users_Model: {},
    WarEvents_Actions_Utils_Common: {},
    WarEvents_Manager: {},
    WarRules_Utils_Template: {},
    WarTypes_Constants: {},
  }

  const drawerMod = loadTsModule('mapEditors/models/MeDrawer.ts', deps)
  const fakeWar = {
    stopRunning: () => events.push({ kind: 'stopRunning' }),
    startRunning: () => events.push({ kind: 'startRunning' }),
    startRunningView: () => events.push({ kind: 'startRunningView' }),
    getGcData: () => ({}),
    getField: () => ({
      init: () => events.push({ kind: 'fieldInit' }),
      serialize: () => ({ snap: events.length }),
    }),
  }
  const drawer = new drawerMod.MeDrawer()
  drawer._war = fakeWar
  assert.equal(drawer.checkCanUndo(), false)
  assert.equal(drawer.checkCanRedo(), false)

  drawer._addCheckpoint()
  drawer._addCheckpoint()
  assert.equal(drawer.checkCanUndo(), true)
  assert.equal(drawer.checkCanRedo(), false)

  events.length = 0
  drawer.loadPreviousCheckpoint()
  // First undo from head calls _addCheckpoint() before _loadCheckpoint(), so MeDrawerCheckpointChanged fires once for the saved head checkpoint and once strictly after startRunningView().
  assert.deepEqual(events.map(e => e.kind === 'dispatch' ? `dispatch:${e.type}` : e.kind), [
    'dispatch:MeDrawerCheckpointChanged',
    'stopRunning',
    'fieldInit',
    'startRunning',
    'startRunningView',
    'dispatch:MeDrawerCheckpointChanged',
  ])
  assert.equal(drawer.checkCanRedo(), true)

  events.length = 0
  drawer.setSymmetricalDrawType(0)
  assert.equal(events.length, 0)
  drawer.setSymmetricalDrawType(1)
  assert.equal(events.length, 1)
  assert.equal(events[0].type, 'MeDrawerSymmetryChanged')

  events.length = 0
  drawer.setDataForPasteTile({})
  drawer.setDataForPasteUnit([{}])
  assert.deepEqual(events.map(e => e.type), ['MeDrawerPasteDataChanged', 'MeDrawerPasteDataChanged'])

  // Real MeWar.setIsMapModified
  const meWarMod = loadTsModule('mapEditors/models/MeWar.ts', deps)
  const meWar = Object.assign(Object.create(meWarMod.MeWar.prototype), { _isMapModified: false })
  events.length = 0
  meWar.setIsMapModified(false)
  assert.equal(events.length, 0)
  meWar.setIsMapModified(true)
  assert.equal(events.length, 1)
  assert.equal(events[0].type, 'MeMapModifiedChanged')
  assert.equal(events[0].data.isModified, true)
})

test('Real MeDrawer undo/redo integrated with MeEditorStore updates canUndo/canRedo without clearing recentBrushes', () => {
  const env = createEnvironment()
  env.store.install()

  const drawerDeps = {
    BaseWar_Model_War: { War: class {} },
    BootTimers_Constants: {},
    Destructions_Utils: {},
    GameConfigs_GameConfig: {},
    Geometries_Constants: { SymmetryTypeId: { None: 0, LeftToRight: 1 } },
    Helpers_Collection: {},
    Helpers_Misc: { getExisted: v => v },
    Lang_TextType: { TextType: { A0319: 1 } },
    Lang_Utils: {},
    MapEditor_Models_MeDrawer: { MeDrawer: class {} },
    MapEditor_Models_MeHelpers: {},
    MapEditors_Constants: { DrawerMode: env.DrawerMode },
    Notifications_Dispatcher: env.dispatcher,
    PlayerRules_Utils: {},
    Players_Constants: { PlayerIndex: { Max: 5, Neutral: 0 } },
    RogueLike_Utils: {},
    TileBases_Utils: {},
    TileDecorations_Utils: {},
    TileObjects_Utils: {},
    Tiles_Constants_Common: { TileTypeId: {}, ObjectTypeId: {} },
    Tiles_Utils_Serialization: {},
    Timer_TimerModel: {},
    UiBridges_AppUiBridge: { showToastLang: () => {} },
    Units_Unit: {},
    Units_Utils_Serialization: {},
    Users_Model: {},
    WarEvents_Actions_Utils_Common: {},
    WarEvents_Manager: {},
    WarRules_Utils_Template: {},
    WarTypes_Constants: {},
  }

  const drawerMod = loadTsModule('mapEditors/models/MeDrawer.ts', drawerDeps)
  const drawer = new drawerMod.MeDrawer()
  let fieldVersion = 0
  let isRunning = true
  const cursorGrid = new env.GridIndex(0, 0)
  const cursor = { getGridIndex: () => cursorGrid }
  const meWar = {
    getDrawer: () => drawer,
    getIsReviewingMap: () => false,
    getIsMapModified: () => false,
    getCursor: () => cursor,
    getTileMap: () => ({
      getMapSize: () => ({ w: 10, h: 10 }),
      getTile: () => ({ getLocationIdList: () => [] }),
    }),
    stopRunning: () => { isRunning = false },
    startRunning: () => { isRunning = true },
    startRunningView: () => {},
    getGcData: () => ({}),
    getField: () => ({
      init: () => {},
      serialize: () => ({ version: ++fieldVersion }),
    }),
  }
  drawer._war = meWar

  env.activeWarStore.setActiveWar({ kind: 'MapEditorWar', war: meWar })
  drawer.setModeDrawTileBase({ baseType: 2, shapeId: 1 })
  const brushesBefore = env.store.getSnapshot().recentBrushes
  assert.deepEqual(toPlain(brushesBefore), [{ kind: 'tileBase', baseType: 2, shapeId: 1 }])

  drawer._addCheckpoint()
  drawer._addCheckpoint()
  assert.equal(env.store.getSnapshot().canUndo, true)
  assert.equal(env.store.getSnapshot().canRedo, false)

  drawer.loadPreviousCheckpoint()
  assert.equal(isRunning, true)
  assert.equal(env.store.getSnapshot().canUndo, true)
  assert.equal(env.store.getSnapshot().canRedo, true)
  assert.equal(env.store.getSnapshot().recentBrushes, brushesBefore)

  drawer.loadPreviousCheckpoint()
  assert.equal(isRunning, true)
  assert.equal(env.store.getSnapshot().canUndo, false)
  assert.equal(env.store.getSnapshot().canRedo, true)
  assert.equal(env.store.getSnapshot().recentBrushes, brushesBefore)

  drawer.loadNextCheckpoint()
  assert.equal(isRunning, true)
  assert.equal(env.store.getSnapshot().canUndo, true)
  assert.equal(env.store.getSnapshot().canRedo, true)
  assert.equal(env.store.getSnapshot().recentBrushes, brushesBefore)

  env.store.resetForTest()
})
