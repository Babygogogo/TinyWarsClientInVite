import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadBoardInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

function toPlain(value) {
  if (Array.isArray(value)) {
    return Array.from(value, toPlain)
  }
  if (value != null && typeof value === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(value)) {
      out[k] = toPlain(v)
    }
    return out
  }
  return value
}

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function flushAsync() {
  await Promise.resolve()
  await new Promise(resolve => setImmediate(resolve))
}

function createFakeLayer() {
  const children = []
  const events = []
  return {
    children,
    events,
    getUiChildren: () => children.slice(),
    addUiChild(child) {
      children.push(child)
      events.push(['add', child])
      return child
    },
    removeUiChild(child) {
      const idx = children.indexOf(child)
      if (idx < 0) {
        throw new Error('removeUiChild called for missing child')
      }
      children.splice(idx, 1)
      events.push(['remove', child])
      return child
    },
  }
}

function createFakeZoomableMap(options = {}) {
  let transformId = 0
  let sizerOptions = null
  let touchEnabled = false
  let wheelEnabled = false
  let boundarySpacings = null
  const calls = []

  return {
    calls,
    getSizerOptions: () => sizerOptions,
    getTouchEnabled: () => touchEnabled,
    getWheelEnabled: () => wheelEnabled,
    getBoundarySpacings: () => boundarySpacings,
    checkAndInitSizerInfo: () => ({
      setSizerOptions(opts) {
        sizerOptions = opts
        calls.push(['setSizerOptions', opts])
      },
    }),
    setTouchListenerEnabled(enabled) {
      touchEnabled = enabled
      calls.push(['setTouchListenerEnabled', enabled])
    },
    setMouseWheelListenerEnabled(enabled) {
      wheelEnabled = enabled
      calls.push(['setMouseWheelListenerEnabled', enabled])
    },
    setBoundarySpacings(left = 0, right = 0, top = 0, bottom = 0) {
      boundarySpacings = { left, right, top, bottom }
      calls.push(['setBoundarySpacings', boundarySpacings])
    },
    showMapByMapData(args) {
      calls.push(['showMapByMapData', args])
      if (options.onShowMapData) {
        options.onShowMapData(args)
      }
    },
    async showMapByWarData(args) {
      calls.push(['showMapByWarData', args])
      if (options.onShowWarData) {
        await options.onShowWarData(args)
      }
    },
    clearMap() {
      calls.push(['clearMap'])
    },
    getBoardViewTransformId: () => transformId,
    setBoardViewTransformId(nextId) {
      calls.push(['setBoardViewTransformId', nextId])
      if (nextId === transformId) return false
      transformId = nextId
      return true
    },
    rotateBoardClockwise90() {
      return this.setBoardViewTransformId((transformId + 1) % 4)
    },
    rotateBoardCounterClockwise90() {
      return this.setBoardViewTransformId((transformId + 3) % 4)
    },
    flipBoardHorizontal() {
      return this.setBoardViewTransformId(transformId ^ 4)
    },
    flipBoardVertical() {
      return this.setBoardViewTransformId(transformId ^ 5)
    },
    resetBoardViewTransform() {
      return this.setBoardViewTransformId(0)
    },
  }
}

function createFakeBackdrop() {
  const displayObject = { kind: 'fake-backdrop' }
  const sizeHistory = []
  const styleHistory = []
  let disposeCount = 0
  return {
    displayObject,
    sizeHistory,
    styleHistory,
    getDisposeCount: () => disposeCount,
    setSize(width, height) {
      sizeHistory.push({ width, height })
    },
    setStyle(color, alpha) {
      styleHistory.push({ color, alpha })
    },
    dispose() {
      ++disposeCount
    },
  }
}

function createIsolatedPreviewHarness() {
  const warnings = []
  const activeLeases = new Map()
  const leaseEvents = []
  const activeKeyboardBlockers = new Map()
  const keyboardBlockerEvents = []
  const createdMaps = []
  const createdBackdrops = []
  const resizeListeners = new Set()
  let nextLeaseId = 0
  let nextKeyboardBlockerId = 0
  let layer = createFakeLayer()
  let stageSize = { width: 960, height: 640 }
  let canvasRect = { left: 0, top: 0, width: 1920, height: 1280 }
  let ensureBoardReadyImpl = async () => {}
  let createMapImpl = () => createFakeZoomableMap()
  let createBackdropImpl = () => createFakeBackdrop()

  const internal = {
    AuxiliaryTypes_GridIndex: { GridIndex: class {} },
    Egret_Egret: {
      Event: { RESIZE: 'resize' },
      Shape: class {
        constructor() {
          this.parent = null
          this.graphics = { clear() {}, beginFill() {}, drawRect() {}, endFill() {} }
        }
      },
    },
    Geometries_Constants: { BoardViewTransformId: { Identity: 0, Rotate90: 1 } },
    Geometries_Utils_BoardViewTransform: {},
    Graphics_Constants: { DisplayLayerId: { Hud1: 6 } },
    Helpers_PointerInput: {
      PointerEventType: {
        Press: 'PointerPress',
        ReleaseIn: 'PointerReleaseIn',
        ReleaseOut: 'PointerReleaseOut',
        Tap: 'PointerTap',
        Wheel: 'PointerWheel',
      },
    },
    Helpers_InputGate: {
      pushKeyboardBlocker: () => {
        const id = ++nextKeyboardBlockerId
        activeKeyboardBlockers.set(id, true)
        keyboardBlockerEvents.push(['push', id])
        let released = false
        return () => {
          if (released) return
          released = true
          activeKeyboardBlockers.delete(id)
          keyboardBlockerEvents.push(['release', id])
        }
      },
      pushPointerBlocker: () => {
        throw new Error('MapPreviewHost must not call Helpers_InputGate.pushPointerBlocker()')
      },
      pushModalBlocker: () => {
        throw new Error('MapPreviewHost must not call Helpers_InputGate.pushModalBlocker()')
      },
    },
    Ui_Components_UiContainerBase: { UiContainerBase: class {} },
    Ui_Types_UiHorizontalAlign: { UiHorizontalAlign: { Center: 1 } },
    Ui_Types_UiVerticalAlign: { UiVerticalAlign: { Middle: 1 } },
    Logger: { warn: (...args) => warnings.push(args) },
    Stages_EgretHost: {
      ensureBoardReady: () => ensureBoardReadyImpl(),
      acquireRenderLease: owner => {
        const id = ++nextLeaseId
        activeLeases.set(id, owner)
        leaseEvents.push(['acquire', owner, id])
        let released = false
        return () => {
          if (released) return
          released = true
          activeLeases.delete(id)
          leaseEvents.push(['release', owner, id])
        }
      },
    },
    Stages_StageManager: {
      getLayer: () => layer,
      getStage: () => null,
      getCanvasBoundingClientRect: () => canvasRect,
    },
    Ui_Components_UiZoomableMap: {
      UiZoomableMap: class {},
    },
  }

  function loadModule(relPath) {
    const compiled = ts.transpileModule(
      readFileSync(path.join(srcDir, relPath), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const ctx = {
      exports: {},
      console,
      require(specifier) {
        assert.match(specifier, /\/internal(?:Board)?(?:\.ts)?$/)
        return internal
      },
    }
    vm.runInNewContext(compiled, ctx)
    return ctx.exports
  }

  const boardCameraBridge = loadModule('uiBridges/BoardCameraBridge.ts')
  internal.UiBridges_BoardCameraBridge = boardCameraBridge
  const boardViewFactory = loadModule('uiBridges/BoardViewFactory.ts')
  internal.UiBridges_BoardViewFactory = boardViewFactory
  const bridge = loadModule('uiBridges/MapPreviewBridge.ts')
  internal.UiBridges_MapPreviewBridge = bridge
  const host = loadModule('stages/MapPreviewHost.ts')

  host.setRuntimeAdapterForTest({
    getHostLayer: () => layer,
    getStageSize: () => stageSize,
    getCanvasBoundingClientRect: () => canvasRect,
    addStageResizeListener: cb => {
      resizeListeners.add(cb)
      let removed = false
      return () => {
        if (removed) return
        removed = true
        resizeListeners.delete(cb)
      }
    },
    createBackdrop: () => {
      const backdrop = createBackdropImpl()
      createdBackdrops.push(backdrop)
      return backdrop
    },
    createZoomableMap: () => {
      const map = createMapImpl()
      createdMaps.push(map)
      return map
    },
  })

  return {
    boardCameraBridge,
    bridge,
    host,
    warnings,
    activeLeases,
    leaseEvents,
    activeKeyboardBlockers,
    keyboardBlockerEvents,
    createdMaps,
    createdBackdrops,
    resizeListeners,
    getLayer: () => layer,
    setLayer(nextLayer) {
      layer = nextLayer
    },
    setStageSize(next) {
      stageSize = next
    },
    setCanvasRect(next) {
      canvasRect = next
    },
    fireResize() {
      for (const cb of Array.from(resizeListeners)) {
        cb()
      }
    },
    setEnsureBoardReady(fn) {
      ensureBoardReadyImpl = fn
    },
    setCreateMap(fn) {
      createMapImpl = fn
    },
    setCreateBackdrop(fn) {
      createBackdropImpl = fn
    },
  }
}

test('MapPreviewBridge enforces fullscreen-only API, unbound defaults, subscribe-before-bind, snapshot stability, and adapter swapping', async () => {
  const h = createIsolatedPreviewHarness()
  const { bridge } = h

  // Fullscreen-only contract: no DOM slot cutout/rect APIs
  for (const forbidden of ['setSlotRect', 'syncDomSlot', 'setCutoutRect', 'updateClipRect']) {
    assert.equal(forbidden in bridge, false, `MapPreviewBridge must not expose ${forbidden}`)
  }

  // Unbound defaults
  await bridge.open({ source: { kind: 'mapData', mapRawData: {}, gameConfig: {} } })
  bridge.close()
  assert.equal(bridge.setBoardViewTransform(1), false)
  assert.equal(bridge.rotateClockwise90(), false)
  assert.equal(bridge.rotateCounterClockwise90(), false)
  assert.equal(bridge.flipHorizontal(), false)
  assert.equal(bridge.flipVertical(), false)
  assert.equal(bridge.resetTransform(), false)
  assert.equal(bridge.getSafeAreaInsets(), null)
  const closedSnap = bridge.getSnapshot()
  assert.equal(Object.isFrozen(closedSnap), true)
  assert.equal(Object.isFrozen(closedSnap.safeAreaStage), true)
  assert.equal(Object.is(bridge.getSnapshot(), closedSnap), true)
  assert.deepEqual(toPlain(closedSnap), {
    isOpen: false,
    isReady: false,
    transformId: 0,
    safeAreaStage: { left: 0, right: 0, top: 0, bottom: 0 },
    backdropEnabled: false,
    revision: 0,
  })

  // Subscribe before bind receives snapshot immediately on bind
  const seen = []
  let unsubSelf = () => {}
  const unsub1 = bridge.subscribe(snap => {
    seen.push(snap)
    if (snap.revision === 2) {
      unsubSelf()
    }
  })
  unsubSelf = bridge.subscribe(() => {})

  let adapterListener = null
  const appliedPaddings = []
  let adapterSnap = {
    isOpen: true,
    isReady: false,
    transformId: 0,
    safeAreaStage: { left: 0, right: 0, top: 0, bottom: 0 },
    backdropEnabled: true,
    revision: 1,
  }
  bridge.bindAdapter({
    open: async () => {},
    close: () => {},
    setBoardViewTransform: () => false,
    rotateClockwise90: () => false,
    rotateCounterClockwise90: () => false,
    flipHorizontal: () => false,
    flipVertical: () => false,
    resetTransform: () => false,
    applyStagePadding: padding => appliedPaddings.push(padding),
    getStageSize: () => ({ width: 800, height: 600 }),
    getCanvasRect: () => ({ width: 1600, height: 1200 }),
    getSnapshot: () => adapterSnap,
    subscribe(listener) {
      adapterListener = listener
      return () => { adapterListener = null }
    },
  })

  assert.equal(seen.length, 1)
  assert.equal(seen[0].isOpen, true)
  assert.equal(seen[0].backdropEnabled, true)
  assert.equal(seen[0].revision, 1)
  assert.equal(Object.is(bridge.getSnapshot(), seen[0]), true)

  // Reading a newer adapter snapshot via getSnapshot() stabilizes reference without suppressing later notifications
  adapterSnap = {
    isOpen: true,
    isReady: true,
    transformId: 1,
    safeAreaStage: { left: 10, right: 20, top: 30, bottom: 40 },
    backdropEnabled: true,
    revision: 2,
  }
  const readSnap1 = bridge.getSnapshot()
  const readSnap2 = bridge.getSnapshot()
  assert.equal(Object.is(readSnap1, readSnap2), true)
  assert.equal(Object.isFrozen(readSnap1), true)
  assert.equal(Object.isFrozen(readSnap1.safeAreaStage), true)
  assert.equal(seen.length, 1)

  adapterListener(adapterSnap)
  assert.equal(seen.length, 2)
  assert.equal(seen[1].isReady, true)
  assert.equal(seen[1].transformId, 1)
  assert.deepEqual(toPlain(seen[1].safeAreaStage), { left: 10, right: 20, top: 30, bottom: 40 })

  // Fallback setSafeAreaInsets path when adapter lacks onSafeAreaInsetsChanged
  bridge.setSafeAreaInsets({ left: 100, right: 200, top: -10, bottom: Number.NaN, unit: 'viewport' })
  assert.deepEqual(toPlain(appliedPaddings.at(-1)), { left: 50, right: 100, top: 0, bottom: 0 })
  bridge.setSafeAreaInsets(null)
  assert.deepEqual(toPlain(appliedPaddings.at(-1)), { left: 0, right: 0, top: 0, bottom: 0 })

  // Unbind resets snapshot to closed and clears adapter subscription
  bridge.bindAdapter(null)
  assert.equal(adapterListener, null)
  assert.equal(bridge.getSnapshot().isOpen, false)
  unsub1()
  bridge.resetForTest()
})

test('MapPreviewHost mounts fullscreen backdrop + UiZoomableMap on open, manages map-preview lease, handles transforms, and closes cleanly', async () => {
  const h = createIsolatedPreviewHarness()
  const { bridge, host } = h

  const uninstall = host.install()
  assert.equal(host.install(), uninstall) // idempotent

  const snapshots = []
  bridge.subscribe(snap => snapshots.push(snap))

  const mapRawData = { id: 'm1' }
  const gameConfig = { id: 'gc1' }
  await bridge.open({
    source: { kind: 'mapData', mapRawData, gameConfig },
    transformId: 1,
    paddings: { left: 10, right: -5, top: 20, bottom: Number.NaN },
  })

  assert.equal(h.activeLeases.size, 1)
  assert.deepEqual(Array.from(h.activeLeases.values()), ['map-preview'])
  assert.equal(h.activeKeyboardBlockers.size, 1)
  assert.equal(h.createdBackdrops.length, 1)
  assert.equal(h.createdMaps.length, 1)

  const backdrop = h.createdBackdrops[0]
  const zoomMap = h.createdMaps[0]
  assert.deepEqual(h.getLayer().children, [backdrop.displayObject, zoomMap])
  assert.deepEqual(toPlain(backdrop.styleHistory.at(-1)), { color: 0x000000, alpha: 0.85 })
  assert.deepEqual(toPlain(backdrop.sizeHistory.at(-1)), { width: 960, height: 640 })
  assert.equal(h.resizeListeners.size, 1)

  assert.deepEqual(toPlain(zoomMap.getSizerOptions()), {
    width: { percentage: 100 },
    height: { percentage: 100 },
    horizontalAlign: { align: 1 },
    verticalAlign: { align: 1 },
  })
  assert.equal(zoomMap.getTouchEnabled(), true)
  assert.equal(zoomMap.getWheelEnabled(), true)
  assert.deepEqual(toPlain(zoomMap.getBoundarySpacings()), { left: 10, right: 0, top: 20, bottom: 0 })

  assert.deepEqual(toPlain(bridge.getSnapshot()), {
    isOpen: true,
    isReady: true,
    transformId: 1,
    safeAreaStage: { left: 10, right: 0, top: 20, bottom: 0 },
    backdropEnabled: true,
    revision: 2,
  })
  assert.equal(snapshots[0].isReady, false)
  assert.equal(snapshots[1].isReady, true)
  assert.equal(Object.is(snapshots[0].safeAreaStage, snapshots[1].safeAreaStage), true)

  // Transforms
  assert.equal(bridge.rotateClockwise90(), true)
  assert.equal(bridge.getSnapshot().transformId, 2)
  assert.equal(bridge.rotateCounterClockwise90(), true)
  assert.equal(bridge.getSnapshot().transformId, 1)
  assert.equal(bridge.flipHorizontal(), true)
  assert.equal(bridge.getSnapshot().transformId, 5)
  assert.equal(bridge.flipVertical(), true)
  assert.equal(bridge.getSnapshot().transformId, 0)
  assert.equal(bridge.resetTransform(), false)

  // Close clears map, disposes backdrop, detaches resize, removes children, and releases lease
  bridge.close()
  assert.equal(h.getLayer().children.length, 0)
  assert.equal(h.activeLeases.size, 0)
  assert.equal(h.activeKeyboardBlockers.size, 0)
  assert.equal(h.resizeListeners.size, 0)
  assert.equal(backdrop.getDisposeCount(), 1)
  assert.equal(zoomMap.calls.some(c => c[0] === 'clearMap'), true)
  assert.equal(bridge.getSnapshot().isOpen, false)
  assert.equal(bridge.getSnapshot().backdropEnabled, false)
  assert.deepEqual(toPlain(bridge.getSnapshot().safeAreaStage), { left: 0, right: 0, top: 0, bottom: 0 })
  assert.equal(bridge.rotateClockwise90(), false)

  // Idempotent close
  bridge.close()
  assert.equal(h.leaseEvents.filter(e => e[0] === 'release').length, 1)
  assert.equal(h.keyboardBlockerEvents.filter(e => e[0] === 'release').length, 1)
  assert.equal(backdrop.getDisposeCount(), 1)

  uninstall()
  uninstall()
  host.resetForTest()
})

test('MapPreviewBridge/Host enforce safeAreaInsets priority, dynamic updates, and RESIZE recomputation', async () => {
  const h = createIsolatedPreviewHarness()
  const { bridge, host } = h
  const uninstall = host.install()

  try {
    h.setStageSize({ width: 800, height: 600 })
    h.setCanvasRect({ left: 0, top: 0, width: 1600, height: 1200 })

    // 1. Pre-open global safeAreaInsets does not alter closed snapshot, then applies over legacy paddings
    bridge.setSafeAreaInsets({ left: 200, right: 100, top: 80, bottom: 40, unit: 'viewport' })
    assert.equal(bridge.getSnapshot().isOpen, false)
    assert.deepEqual(toPlain(bridge.getSnapshot().safeAreaStage), { left: 0, right: 0, top: 0, bottom: 0 })

    await bridge.open({
      source: { kind: 'mapData', mapRawData: { id: 'global' }, gameConfig: {} },
      paddings: { left: 5, right: 5, top: 5, bottom: 5 },
    })
    assert.deepEqual(toPlain(h.createdMaps.at(-1).getBoundarySpacings()), { left: 100, right: 50, top: 40, bottom: 20 })
    assert.deepEqual(toPlain(bridge.getSnapshot().safeAreaStage), { left: 100, right: 50, top: 40, bottom: 20 })

    // RESIZE recomputes viewport safeAreaInsets and updates backdrop size
    h.setStageSize({ width: 1000, height: 500 })
    h.setCanvasRect({ left: 0, top: 0, width: 1000, height: 1000 })
    h.fireResize()
    assert.deepEqual(toPlain(h.createdBackdrops.at(-1).sizeHistory.at(-1)), { width: 1000, height: 500 })
    assert.deepEqual(toPlain(h.createdMaps.at(-1).getBoundarySpacings()), { left: 200, right: 100, top: 40, bottom: 20 })
    assert.deepEqual(toPlain(bridge.getSnapshot().safeAreaStage), { left: 200, right: 100, top: 40, bottom: 20 })

    // Dynamic setSafeAreaInsets(stage) updates while open; RESIZE updates backdrop only without altering paddings
    bridge.setSafeAreaInsets({ left: 12, right: 24, top: 36, bottom: 48, unit: 'stage' })
    assert.deepEqual(toPlain(h.createdMaps.at(-1).getBoundarySpacings()), { left: 12, right: 24, top: 36, bottom: 48 })
    assert.deepEqual(toPlain(bridge.getSnapshot().safeAreaStage), { left: 12, right: 24, top: 36, bottom: 48 })
    h.setStageSize({ width: 1200, height: 700 })
    h.fireResize()
    assert.deepEqual(toPlain(h.createdBackdrops.at(-1).sizeHistory.at(-1)), { width: 1200, height: 700 })
    assert.deepEqual(toPlain(h.createdMaps.at(-1).getBoundarySpacings()), { left: 12, right: 24, top: 36, bottom: 48 })

    // Clearing global safeAreaInsets falls back to legacy options.paddings while open
    bridge.setSafeAreaInsets(null)
    assert.deepEqual(toPlain(h.createdMaps.at(-1).getBoundarySpacings()), { left: 5, right: 5, top: 5, bottom: 5 })
    assert.deepEqual(toPlain(bridge.getSnapshot().safeAreaStage), { left: 5, right: 5, top: 5, bottom: 5 })

    // 2. Explicit options.safeAreaInsets beats both global safeAreaInsets and legacy paddings
    bridge.setSafeAreaInsets({ left: 99, right: 99, top: 99, bottom: 99, unit: 'stage' })
    await bridge.open({
      source: { kind: 'mapData', mapRawData: { id: 'explicit' }, gameConfig: {} },
      safeAreaInsets: { left: 15, right: 25, top: 35, bottom: 45, unit: 'stage' },
      paddings: { left: 1, right: 2, top: 3, bottom: 4 },
    })
    assert.deepEqual(toPlain(h.createdMaps.at(-1).getBoundarySpacings()), { left: 15, right: 25, top: 35, bottom: 45 })
    assert.deepEqual(toPlain(bridge.getSnapshot().safeAreaStage), { left: 15, right: 25, top: 35, bottom: 45 })

    // Updating global safeAreaInsets while explicit override is active must NOT override explicit insets
    bridge.setSafeAreaInsets({ left: 300, right: 300, top: 300, bottom: 300, unit: 'stage' })
    assert.deepEqual(toPlain(h.createdMaps.at(-1).getBoundarySpacings()), { left: 15, right: 25, top: 35, bottom: 45 })

    // 3. safeAreaInsets: null falls through to global safeAreaInsets (does NOT hide global)
    await bridge.open({
      source: { kind: 'mapData', mapRawData: { id: 'null-explicit' }, gameConfig: {} },
      safeAreaInsets: null,
      paddings: { left: 1, right: 2, top: 3, bottom: 4 },
    })
    assert.deepEqual(toPlain(h.createdMaps.at(-1).getBoundarySpacings()), { left: 300, right: 300, top: 300, bottom: 300 })

    // 4. All omitted -> zero padding
    bridge.setSafeAreaInsets(null)
    await bridge.open({
      source: { kind: 'mapData', mapRawData: { id: 'zero' }, gameConfig: {} },
    })
    assert.deepEqual(toPlain(h.createdMaps.at(-1).getBoundarySpacings()), { left: 0, right: 0, top: 0, bottom: 0 })
    assert.deepEqual(toPlain(bridge.getSnapshot().safeAreaStage), { left: 0, right: 0, top: 0, bottom: 0 })

    // Uninstall detaches resize listener and cleans up backdrop
    const lastBackdrop = h.createdBackdrops.at(-1)
    uninstall()
    assert.equal(h.resizeListeners.size, 0)
    assert.equal(lastBackdrop.getDisposeCount(), 1)
  } finally {
    host.resetForTest()
    bridge.resetForTest()
  }
})

test('MapPreviewHost supports custom backdrop style, disabled backdrop, and cleans up backdrop/resize on all error paths', async () => {
  const h = createIsolatedPreviewHarness()
  const { bridge, host } = h
  host.install()

  try {
    // 1. Custom style with clamping sanity
    await bridge.open({
      source: { kind: 'mapData', mapRawData: { id: 'custom-bg' }, gameConfig: {} },
      backdrop: { color: 0x112233, alpha: 0.6 },
    })
    assert.deepEqual(toPlain(h.createdBackdrops.at(-1).styleHistory.at(-1)), { color: 0x112233, alpha: 0.6 })
    assert.equal(bridge.getSnapshot().backdropEnabled, true)

    // 2. Disabled backdrop mounts only zoomMap (previous backdrop disposed)
    const prevBackdrop = h.createdBackdrops.at(-1)
    await bridge.open({
      source: { kind: 'mapData', mapRawData: { id: 'no-bg' }, gameConfig: {} },
      backdrop: { enabled: false },
    })
    assert.equal(prevBackdrop.getDisposeCount(), 1)
    assert.equal(h.createdBackdrops.length, 1)
    assert.deepEqual(h.getLayer().children, [h.createdMaps.at(-1)])
    assert.equal(bridge.getSnapshot().backdropEnabled, false)
    assert.equal(h.resizeListeners.size, 1)

    // 3. createZoomableMap() throwing after backdrop mount cleans up backdrop & resize listener
    h.setCreateMap(() => {
      throw new Error('zoom map boom')
    })
    await bridge.open({
      source: { kind: 'mapData', mapRawData: { id: 'throw-after-bg' }, gameConfig: {} },
      backdrop: { enabled: true },
    })
    assert.equal(h.createdBackdrops.length, 2)
    assert.equal(h.createdBackdrops.at(-1).getDisposeCount(), 1)
    assert.equal(h.getLayer().children.length, 0)
    assert.equal(h.resizeListeners.size, 0)
    assert.equal(h.activeLeases.size, 0)
    assert.equal(h.activeKeyboardBlockers.size, 0)
    assert.equal(bridge.getSnapshot().isOpen, false)
    assert.equal(bridge.getSnapshot().backdropEnabled, false)

    // 4. backdrop.setStyle() throwing before mount still disposes backdrop
    const badBackdrop = createFakeBackdrop()
    badBackdrop.setStyle = () => {
      throw new Error('style boom')
    }
    h.setCreateBackdrop(() => badBackdrop)
    h.setCreateMap(() => createFakeZoomableMap())
    await bridge.open({
      source: { kind: 'mapData', mapRawData: { id: 'bad-bg' }, gameConfig: {} },
    })
    assert.equal(badBackdrop.getDisposeCount(), 1)
    assert.equal(h.getLayer().children.length, 0)
    assert.equal(h.resizeListeners.size, 0)
    assert.equal(h.activeLeases.size, 0)
    assert.equal(h.activeKeyboardBlockers.size, 0)
    assert.equal(bridge.getSnapshot().isOpen, false)
  } finally {
    host.resetForTest()
    bridge.resetForTest()
  }
})

test('MapPreviewHost prevents generation races on open->close, open->warData close, open->open, and error recovery', async () => {
  const h = createIsolatedPreviewHarness()
  const { bridge, host } = h
  host.install()

  try {
    // 1. open A -> close while ensureBoardReady is pending
    const readyA = createDeferred()
    h.setEnsureBoardReady(() => readyA.promise)
    const openAPromise = bridge.open({ source: { kind: 'mapData', mapRawData: { id: 'A' }, gameConfig: {} } })
    assert.equal(h.activeLeases.size, 1)
    assert.equal(h.activeKeyboardBlockers.size, 1)
    bridge.close()
    assert.equal(h.activeLeases.size, 0)
    assert.equal(h.activeKeyboardBlockers.size, 0)

    readyA.resolve()
    await openAPromise
    assert.equal(h.createdMaps.length, 0)
    assert.equal(h.createdBackdrops.length, 0)
    assert.equal(h.getLayer().children.length, 0)
    assert.equal(h.resizeListeners.size, 0)
    assert.equal(h.activeLeases.size, 0)
    assert.equal(h.activeKeyboardBlockers.size, 0)
    assert.equal(bridge.getSnapshot().isOpen, false)

    // 2. open A -> open B while ensureBoardReady is pending (reuses single lease & keyboard blocker)
    const ready1 = createDeferred()
    const ready2 = createDeferred()
    let callIdx = 0
    h.setEnsureBoardReady(() => (++callIdx === 1 ? ready1.promise : ready2.promise))

    const p1 = bridge.open({ source: { kind: 'mapData', mapRawData: { id: '1' }, gameConfig: {} } })
    const p2 = bridge.open({ source: { kind: 'mapData', mapRawData: { id: '2' }, gameConfig: {} } })
    assert.equal(h.activeLeases.size, 1)
    assert.equal(h.activeKeyboardBlockers.size, 1)

    ready2.resolve()
    await p2
    ready1.resolve()
    await p1

    assert.equal(h.createdMaps.length, 1)
    assert.equal(h.createdBackdrops.length, 1)
    assert.equal(h.createdMaps[0].calls.find(c => c[0] === 'showMapByMapData')[1].mapRawData.id, '2')
    assert.equal(h.activeLeases.size, 1)
    assert.equal(h.activeKeyboardBlockers.size, 1)
    assert.equal(h.resizeListeners.size, 1)

    // 3. open warData -> close during async showMapByWarData
    const warDeferred = createDeferred()
    h.setEnsureBoardReady(async () => {})
    h.setCreateMap(() => createFakeZoomableMap({
      onShowWarData: () => warDeferred.promise,
    }))
    const pWar = bridge.open({ source: { kind: 'warData', warData: {}, showInitialWarData: true } })
    await flushAsync()
    assert.equal(h.getLayer().children.length, 2)
    const warMap = h.createdMaps[h.createdMaps.length - 1]
    const warBackdrop = h.createdBackdrops[h.createdBackdrops.length - 1]
    bridge.close()
    assert.equal(h.getLayer().children.length, 0)
    assert.equal(h.resizeListeners.size, 0)
    assert.equal(warBackdrop.getDisposeCount(), 1)
    assert.equal(h.activeLeases.size, 0)
    assert.equal(h.activeKeyboardBlockers.size, 0)

    warDeferred.resolve()
    await pWar
    assert.equal(h.getLayer().children.length, 0)
    assert.equal(h.resizeListeners.size, 0)
    assert.equal(warBackdrop.getDisposeCount(), 1)
    assert.equal(h.activeLeases.size, 0)
    assert.equal(h.activeKeyboardBlockers.size, 0)
    assert.equal(warMap.calls.filter(c => c[0] === 'clearMap').length, 2)

    // 4. ensureBoardReady rejection releases lease and resets snapshot
    h.setEnsureBoardReady(async () => {
      throw new Error('board boot failed')
    })
    await bridge.open({ source: { kind: 'mapData', mapRawData: { id: 'err' }, gameConfig: {} } })
    assert.equal(h.activeLeases.size, 0)
    assert.equal(h.activeKeyboardBlockers.size, 0)
    assert.equal(h.resizeListeners.size, 0)
    assert.equal(bridge.getSnapshot().isOpen, false)
    assert.ok(h.warnings.length >= 1)

    // 5. showMapByWarData rejection unmounts, clears, disposes backdrop, and releases lease
    h.setEnsureBoardReady(async () => {})
    h.setCreateMap(() => createFakeZoomableMap({
      onShowWarData: async () => {
        throw new Error('war load failed')
      },
    }))
    await bridge.open({ source: { kind: 'warData', warData: {}, showInitialWarData: false } })
    assert.equal(h.getLayer().children.length, 0)
    assert.equal(h.resizeListeners.size, 0)
    assert.equal(h.createdBackdrops.at(-1).getDisposeCount(), 1)
    assert.equal(h.activeLeases.size, 0)
    assert.equal(h.activeKeyboardBlockers.size, 0)
    assert.equal(bridge.getSnapshot().isOpen, false)

    // 6. createZoomableMap() throwing releases lease, leaves layer empty, disposes backdrop, and resets snapshot
    const warningsBeforeCreateError = h.warnings.length
    h.setEnsureBoardReady(async () => {})
    h.setCreateMap(() => {
      throw new Error('create zoomable map failed')
    })
    await bridge.open({ source: { kind: 'mapData', mapRawData: { id: 'create-err' }, gameConfig: {} } })
    assert.equal(h.getLayer().children.length, 0)
    assert.equal(h.resizeListeners.size, 0)
    assert.equal(h.createdBackdrops.at(-1).getDisposeCount(), 1)
    assert.equal(h.activeLeases.size, 0)
    assert.equal(h.activeKeyboardBlockers.size, 0)
    assert.equal(bridge.getSnapshot().isOpen, false)
    assert.equal(bridge.getSnapshot().isReady, false)
    assert.equal(h.warnings.length, warningsBeforeCreateError + 1)

    // 7. hostLayer == null releases lease and keyboard blocker cleanly
    h.setLayer(null)
    h.setCreateMap(() => createFakeZoomableMap())
    await bridge.open({ source: { kind: 'mapData', mapRawData: { id: 'no-layer' }, gameConfig: {} } })
    assert.equal(h.activeLeases.size, 0)
    assert.equal(h.activeKeyboardBlockers.size, 0)
    assert.equal(bridge.getSnapshot().isOpen, false)
  } finally {
    host.resetForTest()
    bridge.resetForTest()
  }
})

test('Stages_MapPreviewHost default backdrop and UiBridges_MapPreviewBridge integrate cleanly in real internalBoard.ts module graph', async () => {
  const load = await loadBoardInternalModules({ window: { URL, Number, CLIENT_VERSION: 'DEVELOP', console } })
  const internal = await load(path.join(srcDir, 'internalBoard.ts'))

  const bridge = internal.UiBridges_MapPreviewBridge
  const host = internal.Stages_MapPreviewHost
  const layer = createFakeLayer()
  const resizeListeners = new Set()
  let leaseHeld = false

  host.setRuntimeAdapterForTest({
    ensureBoardReady: async () => {},
    acquireRenderLease: owner => {
      assert.equal(owner, 'map-preview')
      leaseHeld = true
      return () => { leaseHeld = false }
    },
    getHostLayer: () => layer,
    getStageSize: () => ({ width: 960, height: 640 }),
    getCanvasBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 640 }),
    addStageResizeListener: cb => {
      resizeListeners.add(cb)
      return () => resizeListeners.delete(cb)
    },
    createZoomableMap: () => createFakeZoomableMap(),
  })

  try {
    const uninstall = host.install()
    await bridge.open({ source: { kind: 'mapData', mapRawData: {}, gameConfig: {} } })
    assert.equal(leaseHeld, true)
    assert.equal(internal.Keyboard_KbManager.isBlocked(), true)
    assert.equal(internal.Helpers_InputGate.isPointerBlocked(), false)
    assert.equal(bridge.getSnapshot().isReady, true)
    assert.equal(bridge.getSnapshot().backdropEnabled, true)
    assert.equal(layer.children.length, 2)
    assert.equal(resizeListeners.size, 1)

    const backdropDisplay = layer.children[0]
    assert.equal(backdropDisplay instanceof internal.Ui_Components_UiContainerBase.UiContainerBase, true)
    assert.equal(backdropDisplay.getIsTouchEnabled(), true)
    assert.equal(backdropDisplay.getIsTouchChildrenEnabled(), false)

    // Swallows all 5 pointer events via stopPropagation() (verified with real Egret bubbling Event)
    const pointerTypes = internal.Helpers_PointerInput.PointerEventType
    const parentContainer = new internal.Egret_Egret.DisplayObjectContainer()
    const leakedEvents = []
    for (const eventType of [
      pointerTypes.Press,
      pointerTypes.ReleaseIn,
      pointerTypes.ReleaseOut,
      pointerTypes.Tap,
      pointerTypes.Wheel,
    ]) {
      parentContainer.addEventListener(eventType, () => leakedEvents.push(eventType), undefined)
    }

    parentContainer.addChild(backdropDisplay)
    for (const eventType of [
      pointerTypes.Press,
      pointerTypes.ReleaseIn,
      pointerTypes.ReleaseOut,
      pointerTypes.Tap,
      pointerTypes.Wheel,
    ]) {
      const event = new internal.Egret_Egret.Event(eventType, true)
      backdropDisplay.dispatchEvent(event)
      assert.equal(event.isDefaultPrevented(), false)
    }
    assert.deepEqual(leakedEvents, [])

    // After close, listeners are removed and backdrop stops swallowing events
    bridge.close()
    assert.equal(internal.Keyboard_KbManager.isBlocked(), false)
    assert.equal(internal.Helpers_InputGate.isPointerBlocked(), false)
    assert.equal(layer.children.length, 0)
    assert.equal(resizeListeners.size, 0)
    parentContainer.addChild(backdropDisplay)
    const expectedAfterClose = [
      pointerTypes.Press,
      pointerTypes.ReleaseIn,
      pointerTypes.ReleaseOut,
      pointerTypes.Tap,
      pointerTypes.Wheel,
    ]
    for (const eventType of expectedAfterClose) {
      backdropDisplay.dispatchEvent(new internal.Egret_Egret.Event(eventType, true))
    }
    assert.deepEqual(leakedEvents, expectedAfterClose)

    // backdrop: { enabled: false } mounts only zoomMap
    await bridge.open({
      source: { kind: 'mapData', mapRawData: {}, gameConfig: {} },
      backdrop: { enabled: false },
    })
    assert.equal(layer.children.length, 1)
    assert.equal(bridge.getSnapshot().backdropEnabled, false)
    assert.equal(internal.Keyboard_KbManager.isBlocked(), true)
    assert.equal(internal.Helpers_InputGate.isPointerBlocked(), false)

    uninstall()
    assert.equal(leaseHeld, false)
    assert.equal(internal.Keyboard_KbManager.isBlocked(), false)
    assert.equal(layer.children.length, 0)
    assert.equal(resizeListeners.size, 0)
    assert.equal(bridge.getSnapshot().isOpen, false)
  } finally {
    host.resetForTest()
    bridge.resetForTest()
  }
})

test('MapPreviewHost repeated open after settled is idempotent on keyboard blocker, resetForTest clears blocker, and Escape closes preview cleanly', async () => {
  // Part A: isolated harness — idempotent repeated open after settled + resetForTest() while open
  const h = await createIsolatedPreviewHarness()
  const { host, bridge } = h
  const uninstall = host.install()

  try {
    await bridge.open({ source: { kind: 'mapData', mapRawData: { id: 'first' }, gameConfig: {} } })
    assert.equal(bridge.getSnapshot().isReady, true)
    assert.equal(h.activeKeyboardBlockers.size, 1)
    assert.equal(h.keyboardBlockerEvents.filter(e => e[0] === 'push').length, 1)

    await bridge.open({ source: { kind: 'mapData', mapRawData: { id: 'second' }, gameConfig: {} } })
    assert.equal(bridge.getSnapshot().isReady, true)
    assert.equal(h.activeKeyboardBlockers.size, 1)
    assert.equal(h.keyboardBlockerEvents.filter(e => e[0] === 'push').length, 1)

    bridge.close()
    assert.equal(h.activeKeyboardBlockers.size, 0)
    assert.equal(h.keyboardBlockerEvents.filter(e => e[0] === 'release').length, 1)

    // resetForTest() while open releases held keyboard blocker and render lease symmetrically
    await bridge.open({ source: { kind: 'mapData', mapRawData: { id: 'third' }, gameConfig: {} } })
    assert.equal(h.activeKeyboardBlockers.size, 1)
    assert.equal(h.activeLeases.size, 1)
    host.resetForTest()
    assert.equal(h.activeKeyboardBlockers.size, 0)
    assert.equal(h.activeLeases.size, 0)
  } finally {
    uninstall()
    host.resetForTest()
    bridge.resetForTest()
  }

  // Part B: real internalBoard.ts integration — CanvasSurfaceBridge sync + NavigationBackController.handleDomEscape closes preview and releases KbManager blocker
  const loadBoard = await loadBoardInternalModules()
  const internal = await loadBoard(path.join(srcDir, 'internalBoard.ts'))
  const realHost = internal.Stages_MapPreviewHost
  const realBridge = internal.UiBridges_MapPreviewBridge
  const canvasSurface = internal.UiBridges_CanvasSurfaceBridge
  const backController = internal.AppSessions_NavigationBackController
  const inputGate = internal.Helpers_InputGate
  const kbManager = internal.Keyboard_KbManager
  const layer = createFakeLayer()

  realHost.resetForTest()
  realBridge.resetForTest()
  canvasSurface.resetForTest()
  backController.resetForTest()
  inputGate.resetForTest()

  realHost.setRuntimeAdapterForTest({
    ensureBoardReady: async () => {},
    acquireRenderLease: () => () => {},
    getHostLayer: () => layer,
    getStageSize: () => ({ width: 960, height: 640 }),
    getCanvasBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 640 }),
    addStageResizeListener: () => () => {},
    createZoomableMap: () => createFakeZoomableMap(),
  })

  const unsubSurface = realBridge.subscribe(snap => canvasSurface.setMapPreviewActive(snap.isOpen))
  const uninstallReal = realHost.install()
  try {
    await realBridge.open({ source: { kind: 'mapData', mapRawData: {}, gameConfig: {} } })
    assert.equal(realBridge.getSnapshot().isOpen, true)
    assert.equal(canvasSurface.getSnapshot().isMapPreviewActive, true)
    assert.equal(kbManager.isBlocked(), true)
    assert.equal(inputGate.isPointerBlocked(), false)

    let prevented = 0
    let stopped = 0
    const result = backController.handleDomEscape({
      key: 'Escape',
      defaultPrevented: false,
      isComposing: false,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      preventDefault() { ++prevented },
      stopPropagation() { ++stopped },
    })
    assert.equal(result, 'consumed')
    assert.equal(prevented, 1)
    assert.equal(stopped, 1)
    assert.equal(realBridge.getSnapshot().isOpen, false)
    assert.equal(canvasSurface.getSnapshot().isMapPreviewActive, false)
    assert.equal(kbManager.isBlocked(), false)
  } finally {
    unsubSurface()
    uninstallReal()
    realHost.resetForTest()
    realBridge.resetForTest()
    canvasSurface.resetForTest()
    backController.resetForTest()
    inputGate.resetForTest()
  }
})
