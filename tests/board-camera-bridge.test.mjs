import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

function loadTsModule(relPath, internal) {
  const compiled = ts.transpileModule(
    readFileSync(path.join(srcDir, relPath), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const ctx = {
    exports: {},
    require(specifier) {
      if (specifier.includes('/proto/schema/CommonProto/Structure/GridIndex')) {
        return { GridIndex: { fromJson: raw => raw } }
      }
      assert.match(specifier, /\/internal(?:Board|Legacy)?(?:\.ts)?$/)
      return internal
    },
  }
  vm.runInNewContext(compiled, ctx)
  return ctx.exports
}

function createRealMathInternal() {
  const internal = {
    Helpers_Misc: {
      createLazyFunc: fn => fn,
      getExisted: v => {
        if (v == null) throw new Error('expected value')
        return v
      },
    },
    Numbers_Utils: {
      getValueInRange: ({ minValue, maxValue, rawValue }) => Math.min(maxValue, Math.max(minValue, rawValue)),
    },
    Numbers_Constants: { MaxValue: 1e9 },
    Maps_Constants: { Common: { MaxGridsCount: 10000 } },
    CoSkills_Constants: { AreaTypeId: { Halo: 0, OnMap: 1, Zone: 2 } },
    TileBases_Utils: {},
    TileDecorations_Utils: {},
    TileObjects_Utils: {},
    MultiPlayerWar_Model_MpwWar: { MpwWar: class {} },
    HalfwayReplayWar_Model_HrwWar: { HrwWar: class {} },
    ReplayWar_Model_RwWar: { RwWar: class {} },
    SinglePlayerWars_War: { War: class {} },
    LocalData_Storage: {},
    Users_Model: {},
    Graphics_Utils: {
      getCurrentTextureResolutionConfig: () => ({ gridWidth: 24, gridHeight: 24 }),
    },
    Geometries_Constants: {
      DirectionId: { Undefined: 0, Left: 1, Right: 2, Up: 3, Down: 4 },
      SymmetryTypeId: { None: -1, UpToDown: 0, UpRightToDownLeft: 1, LeftToRight: 2, UpLeftToDownRight: 3, Rotation: 4 },
      BoardViewTransformId: {
        Identity: 0,
        Rotate90: 1,
        Rotate180: 2,
        Rotate270: 3,
        FlipH: 4,
        FlipV: 5,
        Transpose: 6,
        AntiTranspose: 7,
      },
    },
  }

  internal.AuxiliaryTypes_GridIndex = loadTsModule('auxiliaryTypes/GridIndex.ts', internal)
  internal.AuxiliaryTypes_MapSize = loadTsModule('auxiliaryTypes/MapSize.ts', internal)
  internal.Geometries_Utils_BoardViewTransform = loadTsModule('geometries/utils/BoardViewTransform.ts', internal)
  internal.UiBridges_BoardCameraBridge = loadTsModule('uiBridges/BoardCameraBridge.ts', internal)
  return internal
}

function createFakeAdapter(internal, initialState = {}) {
  const state = {
    isReady: true,
    stageSize: { width: 960, height: 640 },
    canvasRect: { left: 40, top: 20, width: 1440, height: 960 },
    gridSize: { width: 24, height: 24 },
    mapSize: new internal.AuxiliaryTypes_MapSize.MapSize(7, 4),
    transformId: 0,
    contentX: 50,
    contentY: -30,
    contentScale: 2,
    effectivePadding: { left: 10, right: 20, top: 30, bottom: 40 },
    appliedPaddings: [],
    focusCalls: [],
    zoomCalls: [],
    transformCalls: [],
    ...initialState,
  }

  const adapter = {
    state,
    isReady: () => state.isReady,
    getStageSize: () => state.stageSize,
    getCanvasRect: () => state.canvasRect,
    getGridSize: () => state.gridSize,
    getMapSize: () => state.mapSize,
    getBoardViewTransformId: () => state.transformId,
    getContentTransform: () => ({ x: state.contentX, y: state.contentY, scale: state.contentScale }),
    getEffectiveStagePadding: () => state.effectivePadding,
    localToStagePoint: pt => ({
      x: state.contentX + pt.x * state.contentScale,
      y: state.contentY + pt.y * state.contentScale,
    }),
    stageToLocalPoint: pt => ({
      x: (pt.x - state.contentX) / state.contentScale,
      y: (pt.y - state.contentY) / state.contentScale,
    }),
    applyStagePadding: padding => {
      state.appliedPaddings.push(padding)
      if (padding != null) {
        state.effectivePadding = padding
      }
    },
    focusGrid: (gridIndex, mode) => {
      state.focusCalls.push([gridIndex.getX(), gridIndex.getY(), mode])
    },
    zoomAtStagePoint: (stageX, stageY, isZoomIn) => {
      state.zoomCalls.push([stageX, stageY, isZoomIn])
    },
    setBoardViewTransform: transformId => {
      state.transformCalls.push(['set', transformId])
      if (state.transformId === transformId) {
        return false
      }
      state.transformId = transformId
      return true
    },
    rotateClockwise90: () => {
      state.transformCalls.push(['cw90'])
      state.transformId = internal.Geometries_Utils_BoardViewTransform.rotateClockwise90(state.transformId)
      return true
    },
    rotateCounterClockwise90: () => {
      state.transformCalls.push(['ccw90'])
      state.transformId = internal.Geometries_Utils_BoardViewTransform.rotateCounterClockwise90(state.transformId)
      return true
    },
    flipHorizontal: () => {
      state.transformCalls.push(['flipH'])
      state.transformId = internal.Geometries_Utils_BoardViewTransform.flipHorizontal(state.transformId)
      return true
    },
    flipVertical: () => {
      state.transformCalls.push(['flipV'])
      state.transformId = internal.Geometries_Utils_BoardViewTransform.flipVertical(state.transformId)
      return true
    },
    resetBoardViewTransform: () => {
      state.transformCalls.push(['reset'])
      if (state.transformId === 0) {
        return false
      }
      state.transformId = 0
      return true
    },
  }
  return adapter
}

function assertClose(actual, expected, eps = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= eps, `Expected ${actual} to be close to ${expected}`)
}

async function flushAsync() {
  await Promise.resolve()
  await new Promise(resolve => setImmediate(resolve))
}

test('BoardCameraBridge returns frozen empty defaults and safe no-ops when unbound or not ready', () => {
  const internal = createRealMathInternal()
  const bridge = internal.UiBridges_BoardCameraBridge
  const grid = new internal.AuxiliaryTypes_GridIndex.GridIndex(1, 2)

  const snap = bridge.getCameraSnapshot()
  assert.equal(Object.isFrozen(snap), true)
  assert.equal(Object.isFrozen(snap.safeAreaStage), true)
  assert.equal(snap.isReady, false)
  assert.equal(snap.transformId, 0)
  assert.equal(bridge.stagePointToViewport({ x: 10, y: 20 }), null)
  assert.equal(bridge.viewportPointToStage(10, 20), null)
  assert.equal(bridge.gridToStageRect(grid), null)
  assert.equal(bridge.gridToViewportRect(grid), null)
  assert.equal(bridge.stagePointToGrid(10, 20), null)
  assert.equal(bridge.viewportToGrid(10, 20), null)
  const hoverSnap = bridge.getHoverSnapshot()
  assert.equal(Object.isFrozen(hoverSnap), true)
  assert.equal(hoverSnap.gridIndex, null)
  assert.equal(hoverSnap.revision, 0)
  assert.equal(bridge.setBoardViewTransform(1), false)
  assert.equal(bridge.rotateClockwise90(), false)
  assert.equal(bridge.rotateCounterClockwise90(), false)
  assert.equal(bridge.flipHorizontal(), false)
  assert.equal(bridge.flipVertical(), false)
  assert.equal(bridge.resetBoardViewTransform(), false)
  assert.doesNotThrow(() => bridge.focusGrid(grid))
  assert.doesNotThrow(() => bridge.zoomAtStagePoint(100, 100, true))

  const adapter = createFakeAdapter(internal, { isReady: false })
  let canvasRectCalls = 0
  let listenerCalls = 0
  const origGetCanvasRect = adapter.getCanvasRect
  adapter.getCanvasRect = () => {
    ++canvasRectCalls
    return origGetCanvasRect()
  }
  bridge.subscribeCameraChanged(() => {
    ++listenerCalls
  })
  bridge.bindAdapter(adapter)
  assert.equal(bridge.getCameraSnapshot().isReady, false)
  assert.equal(bridge.stagePointToViewport({ x: 10, y: 20 }), null)
  assert.equal(bridge.gridToViewportRect(grid), null)
  assert.equal(bridge.rotateClockwise90(), false)
  assert.equal(adapter.state.focusCalls.length, 0)

  bridge.setSafeAreaInsets({ left: 10, right: 20, top: 30, bottom: 40, unit: 'viewport' })
  bridge.notifyCameraChanged()
  assert.equal(canvasRectCalls, 0)
  assert.equal(adapter.state.appliedPaddings.length, 0)
  assert.equal(listenerCalls, 0)
  bridge.resetForTest()
})

test('BoardCameraBridge projects stage <-> viewport accurately under uniform and anisotropic ScreenAdapter scaling with offsets', () => {
  const internal = createRealMathInternal()
  const bridge = internal.UiBridges_BoardCameraBridge

  // Uniform 1.5x scale with offset (left: 40, top: 20)
  const adapter = createFakeAdapter(internal, {
    stageSize: { width: 960, height: 640 },
    canvasRect: { left: 40, top: 20, width: 1440, height: 960 },
  })
  bridge.bindAdapter(adapter)

  const vp = bridge.stagePointToViewport({ x: 200, y: 100 })
  assertClose(vp.x, 40 + 200 * 1.5)
  assertClose(vp.y, 20 + 100 * 1.5)

  const st = bridge.viewportPointToStage(vp.x, vp.y)
  assertClose(st.x, 200)
  assertClose(st.y, 100)

  // Anisotropic X/Y scale
  adapter.state.stageSize = { width: 1000, height: 500 }
  adapter.state.canvasRect = { left: 100, top: 60, width: 1250, height: 1000 }
  const vp2 = bridge.stagePointToViewport({ x: 400, y: 250 })
  assertClose(vp2.x, 100 + 400 * 1.25)
  assertClose(vp2.y, 60 + 250 * 2)
  const st2 = bridge.viewportPointToStage(vp2.x, vp2.y)
  assertClose(st2.x, 400)
  assertClose(st2.y, 250)

  // Invalid dimensions / non-finite points return null
  assert.equal(bridge.stagePointToViewport({ x: Number.NaN, y: 0 }), null)
  assert.equal(bridge.viewportPointToStage(Number.POSITIVE_INFINITY, 0), null)
  adapter.state.canvasRect = { left: 0, top: 0, width: 0, height: 500 }
  assert.equal(bridge.stagePointToViewport({ x: 10, y: 10 }), null)
  assert.equal(bridge.viewportPointToStage(10, 10), null)
  adapter.state.canvasRect = { left: 0, top: 0, width: 500, height: 500 }
  adapter.state.stageSize = { width: 0, height: 500 }
  assert.equal(bridge.stagePointToViewport({ x: 10, y: 10 }), null)
  assert.equal(bridge.viewportPointToStage(10, 10), null)

  bridge.resetForTest()
})

test('BoardCameraBridge round-trips gridToStageRect, gridToViewportRect, and viewportToGrid across all 8 transforms on non-square map', () => {
  const internal = createRealMathInternal()
  const bridge = internal.UiBridges_BoardCameraBridge
  const adapter = createFakeAdapter(internal, {
    stageSize: { width: 960, height: 640 },
    canvasRect: { left: 32, top: 18, width: 1200, height: 960 },
    gridSize: { width: 24, height: 24 },
    mapSize: new internal.AuxiliaryTypes_MapSize.MapSize(7, 4),
    contentX: 84,
    contentY: -12,
    contentScale: 1.75,
  })
  bridge.bindAdapter(adapter)

  for (let transformId = 0; transformId <= 7; ++transformId) {
    adapter.state.transformId = transformId
    for (let y = 0; y < 4; ++y) {
      for (let x = 0; x < 7; ++x) {
        const logical = new internal.AuxiliaryTypes_GridIndex.GridIndex(x, y)
        const stageRect = bridge.gridToStageRect(logical)
        const vpRect = bridge.gridToViewportRect(logical)
        assert.ok(stageRect != null && vpRect != null)
        assert.ok(stageRect.width > 0 && stageRect.height > 0)
        assert.ok(vpRect.width > 0 && vpRect.height > 0)
        assertClose(stageRect.width, 24 * 1.75)
        assertClose(stageRect.height, 24 * 1.75)

        const hit = bridge.viewportToGrid(vpRect.x + vpRect.width / 2, vpRect.y + vpRect.height / 2)
        assert.ok(hit != null, `transformId=${transformId} (${x},${y}) returned null`)
        assert.equal(hit.getX(), x, `transformId=${transformId} x mismatch`)
        assert.equal(hit.getY(), y, `transformId=${transformId} y mismatch`)
      }
    }

    // Outside visual bounds returns null
    assert.equal(bridge.viewportToGrid(-5000, -5000), null)
    assert.equal(bridge.viewportToGrid(5000, 5000), null)
  }

  // Degenerate non-positive map size returns null for grid projections
  adapter.state.mapSize = new internal.AuxiliaryTypes_MapSize.MapSize(0, 0)
  const origin = new internal.AuxiliaryTypes_GridIndex.GridIndex(0, 0)
  assert.equal(bridge.gridToStageRect(origin), null)
  assert.equal(bridge.gridToViewportRect(origin), null)
  assert.equal(bridge.stagePointToGrid(100, 100), null)
  assert.equal(bridge.viewportToGrid(100, 100), null)

  adapter.state.mapSize = new internal.AuxiliaryTypes_MapSize.MapSize(4, 0)
  assert.equal(bridge.gridToStageRect(origin), null)
  assert.equal(bridge.gridToViewportRect(origin), null)
  assert.equal(bridge.stagePointToGrid(100, 100), null)
  assert.equal(bridge.viewportToGrid(100, 100), null)

  bridge.resetForTest()
})

test('BoardCameraBridge stagePointToGrid round-trips all 8 transforms and rejects invalid inputs', () => {
  const internal = createRealMathInternal()
  const bridge = internal.UiBridges_BoardCameraBridge
  const adapter = createFakeAdapter(internal, {
    gridSize: { width: 24, height: 24 },
    mapSize: new internal.AuxiliaryTypes_MapSize.MapSize(7, 4),
    contentX: 84,
    contentY: -12,
    contentScale: 1.75,
  })
  bridge.bindAdapter(adapter)

  for (let transformId = 0; transformId <= 7; ++transformId) {
    adapter.state.transformId = transformId
    for (let y = 0; y < 4; ++y) {
      for (let x = 0; x < 7; ++x) {
        const logical = new internal.AuxiliaryTypes_GridIndex.GridIndex(x, y)
        const stageRect = bridge.gridToStageRect(logical)
        assert.ok(stageRect != null)
        const hit = bridge.stagePointToGrid(stageRect.x + stageRect.width / 2, stageRect.y + stageRect.height / 2)
        assert.ok(hit != null, `transformId=${transformId} (${x},${y}) returned null`)
        assert.equal(hit.getX(), x, `transformId=${transformId} x mismatch`)
        assert.equal(hit.getY(), y, `transformId=${transformId} y mismatch`)
      }
    }
    assert.equal(bridge.stagePointToGrid(-1000, -1000), null)
    assert.equal(bridge.stagePointToGrid(10000, 10000), null)
  }

  assert.equal(bridge.stagePointToGrid(Number.NaN, 100), null)
  assert.equal(bridge.stagePointToGrid(100, Number.POSITIVE_INFINITY), null)

  adapter.state.gridSize = { width: 0, height: 24 }
  assert.equal(bridge.stagePointToGrid(100, 100), null)
  adapter.state.gridSize = { width: 24, height: -1 }
  assert.equal(bridge.stagePointToGrid(100, 100), null)

  bridge.resetForTest()
})

test('BoardCameraBridge hover channel is isolated from camera, clones/freezes GridIndex, deduplicates, and cleans up', () => {
  const internal = createRealMathInternal()
  const bridge = internal.UiBridges_BoardCameraBridge
  const adapter = createFakeAdapter(internal)
  const mapSize = adapter.state.mapSize

  // Initial frozen snapshot
  const initial = bridge.getHoverSnapshot()
  assert.equal(Object.isFrozen(initial), true)
  assert.equal(initial.gridIndex, null)
  assert.equal(initial.revision, 0)

  let cameraCalls = 0
  const hoverEvents = []
  let bCalls = 0
  let unsubB = () => {}

  bridge.bindAdapter(adapter)
  bridge.subscribeCameraChanged(() => { ++cameraCalls })
  const unsubA = bridge.subscribeHoverChanged(snap => {
    hoverEvents.push(snap)
    unsubB()
  })
  unsubB = bridge.subscribeHoverChanged(() => { ++bCalls })

  // null -> null is a complete no-op
  assert.equal(bridge.setHoveredGridIndex(null), initial)
  assert.equal(hoverEvents.length, 0)
  assert.equal(cameraCalls, 0)

  // Setting a grid clones and freezes GridIndex; source mutation cannot corrupt snapshot
  const source = new internal.AuxiliaryTypes_GridIndex.GridIndex(3, 2)
  const snap1 = bridge.setHoveredGridIndex(source)
  source.setX(99)
  assert.equal(Object.isFrozen(snap1), true)
  assert.equal(Object.isFrozen(snap1.gridIndex), true)
  assert.equal(snap1.revision, 1)
  assert.equal(snap1.gridIndex.getX(), 3)
  assert.equal(snap1.gridIndex.getY(), 2)
  assert.equal(snap1.gridIndex.checkIsEqual(new internal.AuxiliaryTypes_GridIndex.GridIndex(3, 2)), true)
  assert.equal(snap1.gridIndex.checkIsInsideMap(mapSize), true)
  assert.throws(() => { snap1.gridIndex.setX(5) }, { name: 'TypeError' })
  assert.equal(hoverEvents.length, 1)
  assert.equal(bCalls, 0) // removed by A before B ran
  assert.equal(cameraCalls, 0)

  // Same-grid dedup returns original snapshot reference with zero notifications
  const same = new internal.AuxiliaryTypes_GridIndex.GridIndex(3, 2)
  assert.equal(bridge.setHoveredGridIndex(same), snap1)
  assert.equal(hoverEvents.length, 1)
  assert.equal(cameraCalls, 0)

  // Non-finite coordinates normalize to null without NaN churn
  const nanGrid = new internal.AuxiliaryTypes_GridIndex.GridIndex(Number.NaN, 1)
  const snap2 = bridge.setHoveredGridIndex(nanGrid)
  assert.equal(snap2.gridIndex, null)
  assert.equal(snap2.revision, 2)
  assert.equal(bridge.setHoveredGridIndex(new internal.AuxiliaryTypes_GridIndex.GridIndex(1, Number.POSITIVE_INFINITY)), snap2)
  assert.equal(hoverEvents.length, 2)
  assert.equal(cameraCalls, 0)

  // Different grid notifies hover only
  const snap3 = bridge.setHoveredGridIndex(new internal.AuxiliaryTypes_GridIndex.GridIndex(1, 0))
  assert.equal(snap3.revision, 3)
  assert.equal(hoverEvents.length, 3)
  assert.equal(cameraCalls, 0)

  // bindAdapter(null) clears hovered grid and notifies hover listeners
  bridge.bindAdapter(null)
  assert.equal(bridge.getHoverSnapshot().gridIndex, null)
  assert.equal(bridge.getHoverSnapshot().revision, 4)
  assert.equal(hoverEvents.length, 4)

  // Idempotent unsubscribe
  unsubA()
  unsubA()
  bridge.setHoveredGridIndex(new internal.AuxiliaryTypes_GridIndex.GridIndex(2, 2))
  assert.equal(hoverEvents.length, 4)

  // resetForTest restores initial snapshot and clears listeners
  let postResetCalls = 0
  bridge.subscribeHoverChanged(() => { ++postResetCalls })
  bridge.resetForTest()
  assert.equal(bridge.getHoverSnapshot().gridIndex, null)
  assert.equal(bridge.getHoverSnapshot().revision, 0)
  bridge.setHoveredGridIndex(new internal.AuxiliaryTypes_GridIndex.GridIndex(0, 0))
  assert.equal(postResetCalls, 0)
  bridge.resetForTest()
})

test('BoardCameraBridge resolves viewport and stage safe areas with clamping and null reset', () => {
  const internal = createRealMathInternal()
  const bridge = internal.UiBridges_BoardCameraBridge

  assert.equal(bridge.resolveSafeAreaInStage(null, { width: 800, height: 600 }, { width: 1600, height: 1200 }), null)

  assert.deepEqual(
    { ...bridge.resolveSafeAreaInStage(
      { left: -10, right: 25, top: Number.NaN, bottom: 40, unit: 'stage' },
      { width: 800, height: 600 },
      { width: 0, height: 0 },
    ) },
    { left: 0, right: 25, top: 0, bottom: 40 },
  )

  assert.deepEqual(
    { ...bridge.resolveSafeAreaInStage(
      { left: 100, right: 200, top: 50, bottom: 150, unit: 'viewport' },
      { width: 800, height: 600 },
      { width: 1600, height: 1000 },
    ) },
    { left: 50, right: 100, top: 30, bottom: 90 },
  )

  assert.equal(
    bridge.resolveSafeAreaInStage(
      { left: 10, right: 10, top: 10, bottom: 10, unit: 'viewport' },
      { width: 800, height: 600 },
      { width: 0, height: 600 },
    ),
    null,
  )

  const adapter = createFakeAdapter(internal, {
    stageSize: { width: 800, height: 600 },
    canvasRect: { left: 0, top: 0, width: 1600, height: 1200 },
  })
  bridge.bindAdapter(adapter)

  bridge.setSafeAreaInsets({ left: -5, right: 200, top: 100, bottom: Number.POSITIVE_INFINITY, unit: 'viewport' })
  assert.deepEqual({ ...bridge.getSafeAreaInsets() }, { left: 0, right: 200, top: 100, bottom: 0, unit: 'viewport' })
  assert.deepEqual({ ...adapter.state.appliedPaddings.at(-1) }, { left: 0, right: 100, top: 50, bottom: 0 })
  assert.deepEqual({ ...bridge.getCameraSnapshot().safeAreaStage }, { left: 0, right: 100, top: 50, bottom: 0 })

  bridge.setSafeAreaInsets(null)
  assert.equal(bridge.getSafeAreaInsets(), null)
  assert.equal(adapter.state.appliedPaddings.at(-1), null)

  bridge.resetForTest()
})

test('BoardCameraBridge deduplicates camera notifications, fires on canvasRect change, and supports re-entrant/idempotent unsubscribe', () => {
  const internal = createRealMathInternal()
  const bridge = internal.UiBridges_BoardCameraBridge
  const adapter = createFakeAdapter(internal)
  const received = []
  let bCalls = 0
  let unsubB = () => {}

  const unsubA = bridge.subscribeCameraChanged(snapshot => {
    received.push(snapshot)
    unsubB()
  })
  unsubB = bridge.subscribeCameraChanged(() => {
    ++bCalls
  })

  bridge.bindAdapter(adapter)
  assert.equal(received.length, 1)
  assert.equal(bCalls, 0) // removed by A before B ran

  // No change -> no duplicate notification
  bridge.notifyCameraChanged()
  assert.equal(received.length, 1)

  // Snapshot reference stays stable when unchanged
  assert.equal(bridge.getCameraSnapshot(), received[0])

  // canvasRect change -> MUST notify subscribers even though stage snapshot fields match
  adapter.state.canvasRect = { left: 100, top: 50, width: 1440, height: 960 }
  bridge.notifyCameraChanged()
  assert.equal(received.length, 2)

  // Pan change -> notifies
  adapter.state.contentX = 123
  bridge.notifyCameraChanged()
  assert.equal(received.length, 3)
  assert.equal(received[2].contentX, 123)

  unsubA()
  unsubA()
  adapter.state.contentX = 456
  bridge.notifyCameraChanged()
  assert.equal(received.length, 3)

  bridge.resetForTest()
})

test('BoardCameraBridge forwards focus, zoom, and transform commands and notifies on state change', () => {
  const internal = createRealMathInternal()
  const bridge = internal.UiBridges_BoardCameraBridge
  const adapter = createFakeAdapter(internal)
  const notices = []
  bridge.bindAdapter(adapter)
  bridge.subscribeCameraChanged(snap => notices.push(snap.transformId))

  const grid = new internal.AuxiliaryTypes_GridIndex.GridIndex(2, 3)
  bridge.focusGrid(grid)
  bridge.focusGrid(grid, 'center')
  assert.deepEqual(adapter.state.focusCalls, [[2, 3, 'centralArea'], [2, 3, 'center']])

  bridge.zoomAtStagePoint(300, 200, true)
  assert.deepEqual(adapter.state.zoomCalls, [[300, 200, true]])

  assert.equal(bridge.setBoardViewTransform(0), false)
  assert.equal(notices.length, 0)
  assert.equal(bridge.rotateClockwise90(), true)
  assert.equal(bridge.rotateCounterClockwise90(), true)
  assert.equal(bridge.flipHorizontal(), true)
  assert.equal(bridge.flipVertical(), true)
  assert.equal(bridge.setBoardViewTransform(2), false)
  assert.equal(bridge.resetBoardViewTransform(), true)
  assert.equal(bridge.resetBoardViewTransform(), false)
  assert.deepEqual(notices, [1, 0, 4, 2, 0])
  // Verify exact transform sequence: Identity(0) -> CW(1) -> CCW(0) -> FlipH(4) -> FlipV(Rotate180=2) -> set(2, no-op) -> reset(0)
  assert.deepEqual(adapter.state.transformCalls, [
    ['set', 0],
    ['cw90'],
    ['ccw90'],
    ['flipH'],
    ['flipV'],
    ['set', 2],
    ['reset'],
    ['reset'],
  ])

  bridge.resetForTest()
})

test('BoardHost <-> BoardCameraBridge integration applies pre-mount safe area, tracks resize/move/transform, and detaches on unmount/uninstall', async () => {
  const internal = createRealMathInternal()
  const resizeListeners = new Set()
  const movedListeners = new Set()
  const transformListeners = new Set()
  let stageSize = { width: 960, height: 640 }
  let canvasRect = { left: 20, top: 10, width: 1920, height: 1280 }
  const layerChildren = []
  const layer = {
    getUiChildren: () => layerChildren.slice(),
    addUiChild: child => { layerChildren.push(child); return child },
    removeUiChild: child => {
      const idx = layerChildren.indexOf(child)
      if (idx >= 0) layerChildren.splice(idx, 1)
      return child
    },
  }

  Object.assign(internal, {
    Egret_Egret: { Event: { RESIZE: 'resize' } },
    Graphics_Constants: { DisplayLayerId: { Scene: 1 } },
    Helpers_Compatibility: { isPc: true },
    Helpers_PointerInput: {
      getMouseX: () => undefined,
      getMouseY: () => undefined,
      addMousePositionClearedListener: () => () => {},
    },
    Logger: { warn: () => {} },
    Notifications_Dispatcher: { addEventListener: () => () => {} },
    Stages_EgretHost: {
      ensureBoardReady: async () => undefined,
      acquireRenderLease: () => () => {},
    },
    Stages_BoardRuntime: {
      asConcreteWarView: v => v,
    },
    Stages_StageManager: {
      getLayer: () => layer,
      getStage: () => ({ stageWidth: stageSize.width, stageHeight: stageSize.height, addEventListener() {}, removeEventListener() {} }),
      getCanvasBoundingClientRect: () => canvasRect,
    },
    Tween_Executor: {
      Executor: { reset: () => {}, removeTweens: () => {} },
    },
  })

  internal.AuxiliaryTypes_ExternalStore = loadTsModule('auxiliaryTypes/ExternalStore.ts', internal)
  internal.UiBridges_CanvasSurfaceBridge = loadTsModule('uiBridges/CanvasSurfaceBridge.ts', internal)
  const activeWarStore = loadTsModule('appSessions/ActiveWarStore.ts', internal)
  internal.AppSessions_ActiveWarStore = activeWarStore
  const boardHost = loadTsModule('stages/BoardHost.ts', internal)
  const bridge = internal.UiBridges_BoardCameraBridge

  boardHost.setRuntimeAdapterForTest({
    getSceneLayer: () => layer,
    getStageSize: () => stageSize,
    getCanvasBoundingClientRect: () => canvasRect,
    addStageResizeListener: cb => { resizeListeners.add(cb); return () => resizeListeners.delete(cb) },
    addZoomableMovedListener: cb => { movedListeners.add(cb); return () => movedListeners.delete(cb) },
    addTransformChangedListener: cb => { transformListeners.add(cb); return () => transformListeners.delete(cb) },
    animateFadeIn: () => {},
    cancelFadeIn: () => {},
  })

  const paddingHistory = []
  let contentX = 0
  let transformId = 0
  const fakeView = {
    setLegacyPersistentTextVisible: () => {},
    setSafeAreaPadding: p => { paddingHistory.push(p) },
    getEffectivePadding: () => paddingHistory.at(-1) ?? { left: 0, right: 0, top: 0, bottom: 0 },
    getBoardViewTransformId: () => transformId,
    getCameraState: () => ({
      contentX,
      contentY: 0,
      contentScale: 1,
      transformId,
      gridWidth: 24,
      gridHeight: 24,
      stageWidth: stageSize.width,
      stageHeight: stageSize.height,
    }),
    getFieldContainer: () => ({
      getContentX: () => contentX,
      getContentY: () => 0,
      getContentScale: () => 1,
      getContentsContainerLocalToGlobal: pt => ({ x: pt.x + contentX, y: pt.y }),
      getContentsContainerGlobalToLocal: pt => ({ x: pt.x - contentX, y: pt.y }),
    }),
  }
  const fakeWar = {
    getView: () => fakeView,
    getTileMap: () => ({ getMapSize: () => new internal.AuxiliaryTypes_MapSize.MapSize(6, 5) }),
  }

  const events = []
  bridge.subscribeCameraChanged(snap => events.push(snap))
  bridge.setSafeAreaInsets({ left: 200, right: 100, top: 80, bottom: 40, unit: 'viewport' })

  const uninstall = boardHost.install()
  activeWarStore.setActiveWar({ kind: 'MultiPlayerWar', war: fakeWar })
  await flushAsync()

  // Pre-mount viewport safe area applied (scaleX = 0.5, scaleY = 0.5)
  assert.deepEqual({ ...paddingHistory.at(-1) }, { left: 100, right: 50, top: 40, bottom: 20 })
  assert.equal(resizeListeners.size, 1)
  assert.equal(movedListeners.size, 1)
  assert.equal(transformListeners.size, 1)
  assert.equal(bridge.getCameraSnapshot().isReady, true)

  // Stage resize recomputes viewport safe area
  stageSize = { width: 800, height: 600 }
  canvasRect = { left: 0, top: 0, width: 800, height: 600 }
  for (const cb of resizeListeners) cb()
  assert.deepEqual({ ...paddingHistory.at(-1) }, { left: 200, right: 100, top: 80, bottom: 40 })
  assert.deepEqual({ ...bridge.getCameraSnapshot().safeAreaStage }, { left: 200, right: 100, top: 80, bottom: 40 })

  // ZoomableContentsMoved propagates
  contentX = 42
  for (const cb of movedListeners) cb()
  assert.equal(bridge.getCameraSnapshot().contentX, 42)

  // BwBoardViewTransformChanged propagates
  transformId = 1
  for (const cb of transformListeners) cb()
  assert.equal(bridge.getCameraSnapshot().transformId, 1)

  // Unmount detaches listeners and marks snapshot not ready
  activeWarStore.clearActiveWar()
  assert.equal(resizeListeners.size, 0)
  assert.equal(movedListeners.size, 0)
  assert.equal(transformListeners.size, 0)
  assert.equal(bridge.getCameraSnapshot().isReady, false)

  // Uninstall unbinds adapter
  uninstall()
  boardHost.resetForTest()
  activeWarStore.reset()
  bridge.resetForTest()
})

test('BoardHost <-> BoardCameraBridge hover integration covers mount, move, cleared, camera/resize recompute, non-PC, and unmount', async () => {
  const internal = createRealMathInternal()
  const resizeListeners = new Set()
  const movedListeners = new Set()
  const transformListeners = new Set()
  const pointerMoveListeners = new Set()
  const mouseClearedListeners = new Set()
  let stageSize = { width: 960, height: 640 }
  let canvasRect = { left: 0, top: 0, width: 960, height: 640 }
  let isPc = true
  let mousePoint = { x: 36, y: 12 } // (1, 0) at scale=1, contentX=0, gridSize=24
  const layerChildren = []
  const layer = {
    getUiChildren: () => layerChildren.slice(),
    addUiChild: child => { layerChildren.push(child); return child },
    removeUiChild: child => {
      const idx = layerChildren.indexOf(child)
      if (idx >= 0) layerChildren.splice(idx, 1)
      return child
    },
  }

  Object.assign(internal, {
    Egret_Egret: { Event: { RESIZE: 'resize' } },
    Graphics_Constants: { DisplayLayerId: { Scene: 1 } },
    Helpers_Compatibility: { isPc: true },
    Helpers_PointerInput: {
      getMouseX: () => mousePoint?.x,
      getMouseY: () => mousePoint?.y,
      addMousePositionClearedListener: cb => { mouseClearedListeners.add(cb); return () => mouseClearedListeners.delete(cb) },
    },
    Logger: { warn: () => {} },
    Notifications_Dispatcher: { addEventListener: () => () => {} },
    Stages_EgretHost: {
      ensureBoardReady: async () => undefined,
      acquireRenderLease: () => () => {},
    },
    Stages_BoardRuntime: { asConcreteWarView: v => v },
    Stages_StageManager: {
      getLayer: () => layer,
      getStage: () => ({ stageWidth: stageSize.width, stageHeight: stageSize.height, addEventListener() {}, removeEventListener() {} }),
      getCanvasBoundingClientRect: () => canvasRect,
    },
    Tween_Executor: { Executor: { reset: () => {}, removeTweens: () => {} } },
  })

  internal.AuxiliaryTypes_ExternalStore = loadTsModule('auxiliaryTypes/ExternalStore.ts', internal)
  internal.UiBridges_CanvasSurfaceBridge = loadTsModule('uiBridges/CanvasSurfaceBridge.ts', internal)
  const activeWarStore = loadTsModule('appSessions/ActiveWarStore.ts', internal)
  internal.AppSessions_ActiveWarStore = activeWarStore
  const boardHost = loadTsModule('stages/BoardHost.ts', internal)
  const bridge = internal.UiBridges_BoardCameraBridge

  boardHost.setRuntimeAdapterForTest({
    getSceneLayer: () => layer,
    getStageSize: () => stageSize,
    getCanvasBoundingClientRect: () => canvasRect,
    addStageResizeListener: cb => { resizeListeners.add(cb); return () => resizeListeners.delete(cb) },
    addZoomableMovedListener: cb => { movedListeners.add(cb); return () => movedListeners.delete(cb) },
    addTransformChangedListener: cb => { transformListeners.add(cb); return () => transformListeners.delete(cb) },
    isPc: () => isPc,
    getMouseStagePoint: () => mousePoint,
    addPointerMoveListener: cb => { pointerMoveListeners.add(cb); return () => pointerMoveListeners.delete(cb) },
    addMousePositionClearedListener: cb => { mouseClearedListeners.add(cb); return () => mouseClearedListeners.delete(cb) },
    animateFadeIn: () => {},
    cancelFadeIn: () => {},
  })

  let contentX = 0
  let transformId = 0
  const mapSize = new internal.AuxiliaryTypes_MapSize.MapSize(6, 4)
  const fakeView = {
    setLegacyPersistentTextVisible: () => {},
    setSafeAreaPadding: () => {},
    getEffectivePadding: () => ({ left: 0, right: 0, top: 0, bottom: 0 }),
    getBoardViewTransformId: () => transformId,
    getCameraState: () => ({
      contentX,
      contentY: 0,
      contentScale: 1,
      transformId,
      gridWidth: 24,
      gridHeight: 24,
      stageWidth: stageSize.width,
      stageHeight: stageSize.height,
    }),
    getFieldContainer: () => ({
      getContentX: () => contentX,
      getContentY: () => 0,
      getContentScale: () => 1,
      getContentsContainerLocalToGlobal: pt => ({ x: pt.x + contentX, y: pt.y }),
      getContentsContainerGlobalToLocal: pt => ({ x: pt.x - contentX, y: pt.y }),
    }),
  }
  const fakeWar = {
    getView: () => fakeView,
    getTileMap: () => ({ getMapSize: () => mapSize }),
  }

  let cameraEvents = 0
  const hoverHistory = []
  bridge.subscribeCameraChanged(() => { ++cameraEvents })
  bridge.subscribeHoverChanged(snap => hoverHistory.push(snap.gridIndex ? [snap.gridIndex.getX(), snap.gridIndex.getY()] : null))

  const uninstall = boardHost.install()
  activeWarStore.setActiveWar({ kind: 'MultiPlayerWar', war: fakeWar })
  await flushAsync()

  // 1. Pre-existing PC mouse synced on mount
  assert.deepEqual(hoverHistory.at(-1), [1, 0])
  assert.equal(pointerMoveListeners.size, 1)
  assert.equal(mouseClearedListeners.size, 1)

  // 2. PointerGlobalMove updates hovered grid, deduplicates same-grid, clears out-of-bounds, zero camera events
  const camBeforeMove = cameraEvents
  const countBeforeMove = hoverHistory.length
  mousePoint = { x: 40, y: 15 } // still (1, 0)
  for (const cb of pointerMoveListeners) cb(mousePoint.x, mousePoint.y)
  assert.equal(hoverHistory.length, countBeforeMove)
  mousePoint = { x: 60, y: 36 } // (2, 1)
  for (const cb of pointerMoveListeners) cb(mousePoint.x, mousePoint.y)
  assert.deepEqual(hoverHistory.at(-1), [2, 1])
  assert.equal(cameraEvents, camBeforeMove)
  // Out-of-bounds clears hover
  for (const cb of pointerMoveListeners) cb(500, 500)
  assert.equal(hoverHistory.at(-1), null)
  assert.equal(cameraEvents, camBeforeMove)
  // Move back to (2, 1)
  for (const cb of pointerMoveListeners) cb(mousePoint.x, mousePoint.y)
  assert.deepEqual(hoverHistory.at(-1), [2, 1])

  // 3. Stationary mouse recomputes on ZoomableContentsMoved, BwBoardViewTransformChanged, and RESIZE
  contentX = 24
  for (const cb of movedListeners) cb()
  assert.deepEqual(hoverHistory.at(-1), [1, 1])

  transformId = 4 // FlipH on 6x4: visual (1, 1) -> logical (4, 1)
  for (const cb of transformListeners) cb()
  assert.deepEqual(hoverHistory.at(-1), [4, 1])

  contentX = 0 // visual (2, 1) under FlipH -> logical (3, 1)
  for (const cb of resizeListeners) cb()
  assert.deepEqual(hoverHistory.at(-1), [3, 1])

  // 4. MousePositionCleared clears hover
  for (const cb of mouseClearedListeners) cb()
  assert.equal(hoverHistory.at(-1), null)

  // 5. Non-PC suppresses hover updates
  isPc = false
  for (const cb of pointerMoveListeners) cb(60, 36)
  assert.equal(bridge.getHoverSnapshot().gridIndex, null)
  for (const cb of movedListeners) cb()
  assert.equal(bridge.getHoverSnapshot().gridIndex, null)

  // Restore PC hover, then verify unmount detaches listeners and clears hover
  isPc = true
  for (const cb of pointerMoveListeners) cb(60, 36)
  assert.deepEqual(hoverHistory.at(-1), [3, 1])

  activeWarStore.clearActiveWar()
  assert.equal(pointerMoveListeners.size, 0)
  assert.equal(mouseClearedListeners.size, 0)
  assert.equal(bridge.getHoverSnapshot().gridIndex, null)

  uninstall()
  boardHost.resetForTest()
  activeWarStore.reset()
  bridge.resetForTest()
})

test('BwUnitActionsPanel._updatePosition projects through BoardCameraBridge with clamping, transforms, and safe not-ready no-op', () => {
  const internal = createRealMathInternal()
  const bridge = internal.UiBridges_BoardCameraBridge
  const fakeStage = { stageWidth: 800, stageHeight: 600 }

  class FakeUiPanel {
    constructor() { this._openData = null }
    getOpenData() { return this._openData }
    async _onClosed() {}
  }

  Object.assign(internal, {
    Keyboard_KbTypes: { KeyCode: {} },
    Lang_Constants: { UndefinedError: 'ERR' },
    Lang_TextType: { TextType: { B0079: 1 } },
    Lang_Utils: { getUnitActionName: () => '', getText: () => '' },
    Sounds_Constants: { ShortSfxCode: { None: 0 } },
    Sounds_SoundPlayer: { playShortSfx: () => {} },
    Stages_StageManager: { getStage: () => fakeStage },
    Timer_TimerModel: { wait: async () => {} },
    Tween_Executor: { Executor: { reset: () => {}, removeTweens: () => {}, get: () => ({ to: () => ({ to: () => {} }) }) } },
    Ui_Components_UiListItemRenderer: { UiListItemRenderer: class {} },
    Ui_Components_UiPanel: { UiPanel: FakeUiPanel },
    Units_Constants: { ActionTypeId: { ProduceUnit: 1 } },
    Units_Unit: { Unit: class {} },
    Units_UnitView: { UnitView: class {} },
    Units_UnitViewPool: { UnitViewPool: { getInstance: () => ({ acquire: () => ({}), release: () => {} }) } },
    Units_Utils_Serialization: { createDefault: () => ({}) },
  })

  const { Panel } = loadTsModule('baseWar/view/BwUnitActionsPanel.ts', internal)
  const panel = new Panel()
  const groupPos = { x: -1, y: -1 }
  panel._group = {
    setX: x => { groupPos.x = x },
    setY: y => { groupPos.y = y },
    getScaledHeight: () => 120,
  }
  panel._openData = {
    war: {},
    destination: new internal.AuxiliaryTypes_GridIndex.GridIndex(2, 1),
    actionList: [],
  }

  // Not ready -> safe no-op
  panel._updatePosition()
  assert.deepEqual(groupPos, { x: -1, y: -1 })

  // Ready with pan/zoom (Identity)
  const adapter = createFakeAdapter(internal, {
    gridSize: { width: 24, height: 24 },
    mapSize: new internal.AuxiliaryTypes_MapSize.MapSize(7, 4),
    contentX: 50,
    contentY: 30,
    contentScale: 2,
    transformId: 0,
  })
  bridge.bindAdapter(adapter)
  panel._updatePosition()
  // Logical (2,1) -> visual (2,1) -> bottom-right local (72, 48) -> stage (50+144, 30+96) = (194, 126)
  assert.deepEqual(groupPos, { x: 194, y: 126 })

  // Rotate90: map 7x4, logical (2,1) -> visual (4-1-1, 2) = (2, 2) -> bottom-right local (72, 72) -> stage (194, 174)
  adapter.state.transformId = 1
  panel._updatePosition()
  assert.deepEqual(groupPos, { x: 194, y: 174 })

  // FlipH + clamping to right/bottom edges
  adapter.state.transformId = 4
  adapter.state.contentX = 700
  adapter.state.contentY = 550
  panel._updatePosition()
  assert.deepEqual(groupPos, { x: 800 - 140, y: 600 - 120 })

  bridge.resetForTest()
})

test('UiZoomableComponent dispatches ZoomableContentsMoved once on scale-only zoom and pure setContentScale', () => {
  const dispatched = []
  class FakeContainerBase {
    constructor() {
      this._x = 0
      this._y = 0
      this._scaleX = 1
      this._scaleY = 1
      this._w = 0
      this._h = 0
    }
    addChild() {}
    getUnscaledWidth() { return 400 }
    getUnscaledHeight() { return 300 }
    getUnscaledManualWidth() { return this._w }
    getUnscaledManualHeight() { return this._h }
    setUnscaledManualWidth(w) { this._w = w; return true }
    setUnscaledManualHeight(h) { this._h = h; return true }
    getX() { return this._x }
    setX(x) { this._x = x }
    getY() { return this._y }
    setY(y) { this._y = y }
    getScaleX() { return this._scaleX }
    setScaleX(s) { this._scaleX = s }
    getScaleY() { return this._scaleY }
    setScaleY(s) { this._scaleY = s }
    localToGlobal(x, y) { return { x: this._x + x * this._scaleX, y: this._y + y * this._scaleY } }
    globalToLocal(x, y) { return { x: (x - this._x) / this._scaleX, y: (y - this._y) / this._scaleY } }
  }

  const internal = {
    Notifications_Dispatcher: {
      dispatch: type => dispatched.push(type),
    },
    Tween_Executor: { Executor: { removeTweens: () => {}, get: () => ({ to: () => {} }) } },
    Helpers_Misc: { getExisted: v => v },
    Geometries_Utils_Common: { getPointDistance: () => 1 },
    Helpers_PointerInput: { MouseStyleType: { Pointer: 0 }, PointerEventType: {} },
    Ui_Components_UiContainer: { UiContainer: FakeContainerBase },
    Ui_Components_UiContainerBase: { UiContainerBase: FakeContainerBase },
  }

  const { UiZoomableComponent } = loadTsModule('ui/components/UiZoomableComponent.ts', internal)
  const zoomable = new UiZoomableComponent()
  zoomable.setContentSize(400, 300)
  dispatched.length = 0

  // Zoom focused at (0,0) changes scale without changing contentX/contentY
  zoomable.setZoomByScroll(0, 0, 500)
  assert.equal(zoomable.getContentX(), 0)
  assert.equal(zoomable.getContentY(), 0)
  assert.ok(zoomable.getContentScale() > 1)
  assert.deepEqual(dispatched, ['ZoomableContentsMoved'])

  // Setting identical scale is a no-op
  dispatched.length = 0
  zoomable.setContentScale(zoomable.getContentScale(), false)
  assert.deepEqual(dispatched, [])

  // Pure setContentScale(needRevise=false) dispatches once
  zoomable.setContentScale(2.5, false)
  assert.deepEqual(dispatched, ['ZoomableContentsMoved'])
})

test('BwDamagePreviewPanel._updatePosition projects through BoardCameraBridge with clamping, top-edge overflow, and transforms', () => {
  const internal = createRealMathInternal()
  const bridge = internal.UiBridges_BoardCameraBridge
  // Intentionally omit Stages_StageManager, Stages_BoardRuntime, and Graphics_Utils
  delete internal.Graphics_Utils

  class FakeUiPanel {
    constructor() { this._openData = null }
    getOpenData() { return this._openData }
  }

  Object.assign(internal, {
    ActionPlanners_Constants: { StateId: {} },
    AuxiliaryTypes_DamageCalculatorPlayerData: { DamageCalculatorPlayerData: class {} },
    Common_Model_CommonModel: {},
    CoSkills_Constants: { SkillTypeId: {} },
    DamageCalculators_Utils: {},
    GamePanels_Dict: { getDict: () => ({}) },
    GamePanels_Manager: {},
    Lang_TextType: { TextType: {} },
    Lang_Utils: { getText: () => '' },
    ReplayWar_Model_RwWarBase: { RwWarBase: class {} },
    SinglePlayerWars_War: { War: class {} },
    Sounds_Constants: { ShortSfxCode: {} },
    Sounds_SoundPlayer: {},
    Tiles_Constants_Common: { TileTypeId: {}, ThemeTypeId: {}, ObjectTypeId: {} },
    Ui_Components_UiPanel: { UiPanel: FakeUiPanel },
    Units_Constants: { WeaponTypeId: {} },
    Users_Model: {},
  })

  const { Panel } = loadTsModule('baseWar/view/BwDamagePreviewPanel.ts', internal)
  const panel = new Panel()
  const groupPos = { x: -999, y: -999 }
  panel._group = {
    getUnscaledWidth: () => 160,
    getUnscaledHeight: () => 100,
    setX: x => { groupPos.x = x },
    setY: y => { groupPos.y = y },
  }

  // Safe no-ops: null openData, null cursor, unbound bridge
  panel._openData = null
  panel._updatePosition()
  assert.deepEqual(groupPos, { x: -999, y: -999 })

  panel._openData = { war: { getCursor: () => null } }
  panel._updatePosition()
  assert.deepEqual(groupPos, { x: -999, y: -999 })

  let cursor = new internal.AuxiliaryTypes_GridIndex.GridIndex(2, 1)
  panel._openData = { war: { getCursor: () => ({ getGridIndex: () => cursor }) } }
  panel._updatePosition()
  assert.deepEqual(groupPos, { x: -999, y: -999 })

  const adapter = createFakeAdapter(internal, {
    stageSize: { width: 800, height: 600 },
    gridSize: { width: 24, height: 24 },
    mapSize: new internal.AuxiliaryTypes_MapSize.MapSize(7, 4),
    contentX: 100,
    contentY: 120,
    contentScale: 2,
    transformId: 0,
  })
  bridge.bindAdapter(adapter)

  try {
    // 1. Normal centered (Identity, cursor (2, 1))
    panel._updatePosition()
    assert.deepEqual(groupPos, { x: 140, y: 68 })

    // 2. Top-edge overflow allowed — unclamped negative Y
    adapter.state.contentY = 60
    cursor = new internal.AuxiliaryTypes_GridIndex.GridIndex(2, 0)
    panel._updatePosition()
    assert.deepEqual(groupPos, { x: 140, y: -40 })

    // 3. Top-edge overflow allowed — clamped at -(groupHeight - 40) = -60
    adapter.state.contentY = 10
    cursor = new internal.AuxiliaryTypes_GridIndex.GridIndex(2, 0)
    panel._updatePosition()
    assert.deepEqual(groupPos, { x: 140, y: -60 })

    // 4. Left edge clamp
    adapter.state.contentX = -10
    adapter.state.contentY = 120
    cursor = new internal.AuxiliaryTypes_GridIndex.GridIndex(0, 1)
    panel._updatePosition()
    assert.deepEqual(groupPos, { x: 0, y: 68 })

    // 5. Right & bottom edge clamp
    adapter.state.contentX = 760
    adapter.state.contentY = 620
    cursor = new internal.AuxiliaryTypes_GridIndex.GridIndex(0, 1)
    panel._updatePosition()
    assert.deepEqual(groupPos, { x: 640, y: 500 })

    // 6. Transformed board (Rotate90 & FlipH)
    adapter.state.contentX = 100
    adapter.state.contentY = 120
    adapter.state.transformId = 1 // Rotate90
    cursor = new internal.AuxiliaryTypes_GridIndex.GridIndex(2, 1)
    panel._updatePosition()
    assert.deepEqual(groupPos, { x: 140, y: 116 })

    adapter.state.transformId = 4 // FlipH
    cursor = new internal.AuxiliaryTypes_GridIndex.GridIndex(0, 1)
    panel._updatePosition()
    assert.deepEqual(groupPos, { x: 332, y: 68 })

    // 7. Dynamic stageWidth/stageHeight from BoardCameraBridge.getCameraSnapshot()
    adapter.state.stageSize = { width: 390, height: 844 }
    adapter.state.transformId = 0
    adapter.state.contentX = 400
    adapter.state.contentY = 900
    cursor = new internal.AuxiliaryTypes_GridIndex.GridIndex(0, 0)
    panel._updatePosition()
    assert.deepEqual(groupPos, { x: 230, y: 744 })
  } finally {
    bridge.resetForTest()
  }
})

test('MeTopPanel subscribes to BoardCameraBridge hover channel without EnterFrame polling and cleans up on close', async () => {
  const meTopSource = readFileSync(path.join(srcDir, 'mapEditors', 'views', 'MeTopPanel.ts'), 'utf8')
  assert.equal(meTopSource.includes('addAutoEnterFrameListener'), false)
  assert.equal(meTopSource.includes('_onEnterFrame'), false)
  assert.equal(meTopSource.includes('Helpers_PointerInput'), false)
  assert.equal(meTopSource.includes('Stages_BoardRuntime'), false)

  const internal = createRealMathInternal()
  const bridge = internal.UiBridges_BoardCameraBridge

  let hoverLabel = 'Hover'
  let locLabel = 'Loc'
  const tileLocations = new Map([
    ['1,2', [1, 3]],
    ['0,0', []],
  ])
  const mapSize = new internal.AuxiliaryTypes_MapSize.MapSize(4, 3)
  let currentWar = {
    getCursor: () => null,
    getTileMap: () => ({
      getMapSize: () => mapSize,
      getTile: g => ({
        getLocationIdList: () => tileLocations.get(`${g.getX()},${g.getY()}`) ?? [],
      }),
    }),
  }

  const recentBrushes = []
  let recentBrushListener = null
  let recentBrushUnsubscribeCount = 0

  Object.assign(internal, {
    AppSessions_MeEditorStore: {
      getSnapshot: () => ({ recentBrushes }),
      subscribeSelector: (selector, cb) => {
        assert.deepEqual(selector({ recentBrushes }), recentBrushes)
        recentBrushListener = cb
        return () => {
          ++recentBrushUnsubscribeCount
          if (recentBrushListener === cb) {
            recentBrushListener = null
          }
        }
      },
    },
    AuxiliaryTypes_ChatToTarget: {},
    FloatText: {},
    ForceSkins_Utils: {},
    GamePanels_Dict: {},
    GamePanels_Manager: {},
    Helpers_Compatibility: { isPc: true },
    Helpers_GameFlow: {},
    Lang_TextType: { TextType: { B1112: 'B1112', Location: 'Location' } },
    Lang_Utils: { getText: key => (key === 'B1112' ? hoverLabel : locLabel) },
    MapEditor_Models_MeDrawer: {},
    MapEditor_Models_MeHelpers: {},
    MapEditor_Models_MeModel: { getWar: () => currentWar },
    MapEditors_Constants: {},
    NormalMap_Model_NormalMapProxy: {},
    Players_Constants: {},
    Sounds_Constants: {},
    Sounds_SoundPlayer: {},
    Tiles_TileViewBox: {},
    Tiles_TileViewBoxPool: {},
    Ui_Components_UiListItemRenderer: { UiListItemRenderer: class {} },
    Ui_Components_UiPanel: { UiPanel: class { async _onClosed() {} } },
    Units_UnitView: {},
    Units_UnitViewPool: {},
    Utils_ClientErrorCode: {},
    WarTypes_Constants: {},
  })

  const { Panel } = loadTsModule('mapEditors/views/MeTopPanel.ts', internal)
  const panel = new Panel()
  const labelState = { visible: true, text: '' }
  panel._labelMouseHover = {
    setIsVisible: v => { labelState.visible = v },
    setText: t => { labelState.text = t },
  }
  panel._labelLocation = { setText: () => {} }
  let boundRecent = null
  let removeAllItemsCount = 0
  panel._listRecent = {
    bindData: async data => { boundRecent = data },
    removeAllItems: async () => { ++removeAllItemsCount; boundRecent = [] },
  }
  panel._updateView = () => { panel._updateLabelMouseHover() }

  try {
    await panel._doApplyOpenData()
    assert.deepEqual(boundRecent, [])
    assert.equal(typeof recentBrushListener, 'function')

    recentBrushListener([
      { kind: 'tileBase', baseType: 1, shapeId: 2 },
      { kind: 'unit', unitType: 3, playerIndex: 1 },
    ])
    await Promise.resolve()
    assert.equal(boundRecent.length, 2)
    assert.equal(boundRecent[0].dataForDrawTileBase.baseType, 1)
    assert.equal(boundRecent[0].dataForDrawTileBase.shapeId, 2)
    assert.equal(boundRecent[0].dataForDrawUnit, null)
    assert.equal(boundRecent[1].dataForDrawUnit.playerIndex, 1)
    assert.equal(boundRecent[1].dataForDrawUnit.unitType, 3)
    assert.equal(boundRecent[1].dataForDrawTileBase, null)

    // 1. Initially null -> hidden
    assert.equal(labelState.visible, false)

    // 2. Grid with locations
    bridge.setHoveredGridIndex(new internal.AuxiliaryTypes_GridIndex.GridIndex(1, 2))
    assert.equal(labelState.visible, true)
    assert.equal(labelState.text, 'Hover: x1 y2, Loc: 1 3')

    // 3. Grid without locations
    bridge.setHoveredGridIndex(new internal.AuxiliaryTypes_GridIndex.GridIndex(0, 0))
    assert.equal(labelState.visible, true)
    assert.equal(labelState.text, 'Hover: x0 y0, Loc: --')

    // 4. Location mutation refreshes label (foreign-war event is ignored)
    tileLocations.set('0,0', [9])
    panel._onNotifyBwTileLocationFlatSet({ tile: { getWar: () => ({}) } })
    assert.equal(labelState.visible, true)
    assert.equal(labelState.text, 'Hover: x0 y0, Loc: --')

    tileLocations.set('0,0', [5])
    panel._onNotifyBwTileLocationFlatSet({ tile: { getWar: () => currentWar } })
    assert.equal(labelState.visible, true)
    assert.equal(labelState.text, 'Hover: x0 y0, Loc: 5')

    // 5. Language change refreshes label
    hoverLabel = '悬停'
    locLabel = '区域'
    panel._updateLabelMouseHover()
    assert.equal(labelState.visible, true)
    assert.equal(labelState.text, '悬停: x0 y0, 区域: 5')

    // 6. Out-of-bounds grid hides label
    bridge.setHoveredGridIndex(new internal.AuxiliaryTypes_GridIndex.GridIndex(9, 9))
    assert.equal(labelState.visible, false)

    // 7. Clearing hover hides label
    bridge.setHoveredGridIndex(null)
    assert.equal(labelState.visible, false)

    // 8. Non-PC hides label
    internal.Helpers_Compatibility.isPc = false
    bridge.setHoveredGridIndex(new internal.AuxiliaryTypes_GridIndex.GridIndex(1, 2))
    assert.equal(labelState.visible, false)
    internal.Helpers_Compatibility.isPc = true

    // 9. Missing war hides label without throwing (and clears recent list safely)
    const savedWar = currentWar
    currentWar = null
    const prevRemoveAllItemsCount = removeAllItemsCount
    recentBrushListener([])
    await Promise.resolve()
    assert.equal(removeAllItemsCount, prevRemoveAllItemsCount + 1)
    bridge.setHoveredGridIndex(new internal.AuxiliaryTypes_GridIndex.GridIndex(0, 0))
    assert.equal(labelState.visible, false)
    currentWar = savedWar

    // 10. Closing panel unsubscribes hover and recent-brush listeners
    await panel._onClosed()
    assert.equal(recentBrushUnsubscribeCount, 1)
    assert.equal(recentBrushListener, null)
    labelState.visible = false
    labelState.text = 'stale'
    bridge.setHoveredGridIndex(new internal.AuxiliaryTypes_GridIndex.GridIndex(1, 2))
    assert.equal(labelState.visible, false)
    assert.equal(labelState.text, 'stale')
  } finally {
    bridge.resetForTest()
  }
})

test('BoardCameraBridge getCameraSnapshot preserves Object.is reference stability across unbound, reset, drift, and canvasRect updates', async () => {
  const internal = createRealMathInternal()
  const bridge = internal.UiBridges_BoardCameraBridge

  // 1. Unbound before bindAdapter: consecutive reads return the exact same frozen singleton
  const empty1 = bridge.getCameraSnapshot()
  const empty2 = bridge.getCameraSnapshot()
  assert.equal(Object.isFrozen(empty1), true)
  assert.equal(Object.is(empty1, empty2), true)

  // 2. Bound and ready: published snapshot stays stable across repeated reads
  const adapter = createFakeAdapter(internal)
  const published = []
  bridge.subscribeCameraChanged(snap => published.push(snap))
  bridge.bindAdapter(adapter)
  assert.equal(published.length, 1)
  assert.equal(Object.is(bridge.getCameraSnapshot(), published[0]), true)
  assert.equal(Object.is(bridge.getCameraSnapshot(), published[0]), true)

  // 3. Un-notified adapter state drift returns a new frozen object that is then Object.is-stable
  adapter.state.contentX = 77
  const drift1 = bridge.getCameraSnapshot()
  const drift2 = bridge.getCameraSnapshot()
  assert.equal(Object.isFrozen(drift1), true)
  assert.notEqual(drift1, published[0])
  assert.equal(drift1.contentX, 77)
  assert.equal(Object.is(drift1, drift2), true)
  assert.equal(published.length, 1)

  // 4. Further drift updates cached snapshot cleanly
  adapter.state.contentY = -99
  const drift3 = bridge.getCameraSnapshot()
  assert.notEqual(drift3, drift1)
  assert.equal(drift3.contentY, -99)
  assert.equal(Object.is(bridge.getCameraSnapshot(), drift3), true)

  // 5. Reverting back to published state reuses the published snapshot reference
  adapter.state.contentX = 50
  adapter.state.contentY = -30
  assert.equal(Object.is(bridge.getCameraSnapshot(), published[0]), true)

  // 6. canvasRect-only change via notifyCameraChanged() produces a fresh frozen snapshot that stays stable
  adapter.state.canvasRect = { left: 100, top: 40, width: 1440, height: 960 }
  bridge.notifyCameraChanged()
  assert.equal(published.length, 2)
  assert.notEqual(published[1], published[0])
  assert.equal(Object.is(bridge.getCameraSnapshot(), published[1]), true)
  assert.equal(Object.is(bridge.getCameraSnapshot(), published[1]), true)

  // 7. resetForTest clears cached snapshots and restores stable frozen empty reads
  bridge.resetForTest()
  const afterReset1 = bridge.getCameraSnapshot()
  const afterReset2 = bridge.getCameraSnapshot()
  assert.equal(Object.isFrozen(afterReset1), true)
  assert.equal(afterReset1.isReady, false)
  assert.equal(Object.is(afterReset1, afterReset2), true)

  // 8. Real src/internal.ts graph loads without TDZ despite UiBridges_BoardCameraBridge preceding Geometries_Constants
  const load = await loadInternalModules()
  const coreInternal = await load(path.join(srcDir, 'internal.ts'))
  const coreBridge = coreInternal.UiBridges_BoardCameraBridge
  coreBridge.resetForTest()
  const coreEmpty1 = coreBridge.getCameraSnapshot()
  const coreEmpty2 = coreBridge.getCameraSnapshot()
  assert.equal(Object.isFrozen(coreEmpty1), true)
  assert.equal(coreEmpty1.transformId, 0)
  assert.equal(Object.is(coreEmpty1, coreEmpty2), true)
})

test('BoardCameraBridge getCameraSnapshot stays Object.is-stable across bound-unready, isReady transitions, safeArea updates, and full useSyncExternalStore transition matrix', () => {
  const internal = createRealMathInternal()
  const bridge = internal.UiBridges_BoardCameraBridge
  const assertStable = (label) => {
    const first = bridge.getCameraSnapshot()
    const second = bridge.getCameraSnapshot()
    assert.equal(Object.isFrozen(first), true, `${label}: snapshot must be frozen`)
    assert.equal(Object.is(first, second), true, `${label}: consecutive reads must be Object.is-equal`)
    return first
  }

  try {
    // 1. Unbound
    const unbound = assertStable('unbound')
    assert.equal(unbound.isReady, false)

    // 2. Bound but adapter.isReady() === false (e.g. BoardHost installed before war mounts)
    const adapter = createFakeAdapter(internal)
    adapter.state.isReady = false
    bridge.bindAdapter(adapter)
    const boundUnready = assertStable('bound-unready')
    assert.equal(boundUnready.isReady, false)
    assert.equal(Object.is(boundUnready, unbound), true)

    // 3. Flip isReady -> true without calling notifyCameraChanged()
    adapter.state.isReady = true
    const readyDrift = assertStable('ready-drift')
    assert.equal(readyDrift.isReady, true)
    assert.notEqual(readyDrift, boundUnready)

    // 4. Flip isReady -> false without calling notifyCameraChanged()
    adapter.state.isReady = false
    const unreadyDrift = assertStable('unready-drift')
    assert.equal(unreadyDrift.isReady, false)
    assert.equal(Object.is(unreadyDrift, unbound), true)

    // 5. Flip back to ready and notify
    adapter.state.isReady = true
    bridge.notifyCameraChanged()
    const notified = assertStable('notify')
    assert.equal(notified.isReady, true)

    // 6. setSafeAreaInsets updates safeAreaStage and equal insets preserve exact snapshot reference
    bridge.setSafeAreaInsets({ top: 12, right: 16, bottom: 20, left: 24 })
    const withSafeArea = assertStable('safeArea')
    assert.equal(Object.isFrozen(withSafeArea.safeAreaStage), true)
    assert.notEqual(withSafeArea, notified)
    assert.ok(
      withSafeArea.safeAreaStage.top > 0
      && withSafeArea.safeAreaStage.right > 0
      && withSafeArea.safeAreaStage.bottom > 0
      && withSafeArea.safeAreaStage.left > 0,
    )
    bridge.setSafeAreaInsets({ top: 12, right: 16, bottom: 20, left: 24 })
    const withSameSafeArea = assertStable('safeArea-equal')
    assert.equal(Object.is(withSameSafeArea, withSafeArea), true)

    // 7. Unbind returns to stable empty snapshot
    bridge.bindAdapter(null)
    const afterUnbind = assertStable('unbind')
    assert.equal(afterUnbind.isReady, false)
    assert.equal(Object.is(afterUnbind, unbound), true)

    // 8. resetForTest returns to stable empty snapshot
    bridge.resetForTest()
    const afterReset = assertStable('resetForTest')
    assert.equal(afterReset.isReady, false)
  } finally {
    bridge.resetForTest()
  }
})
