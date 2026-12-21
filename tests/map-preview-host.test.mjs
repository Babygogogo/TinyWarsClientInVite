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

function createIsolatedPreviewHarness() {
  const warnings = []
  const activeLeases = new Map()
  const leaseEvents = []
  const createdMaps = []
  let nextLeaseId = 0
  let layer = createFakeLayer()
  let ensureBoardReadyImpl = async () => {}
  let createMapImpl = () => createFakeZoomableMap()

  const internal = {
    Geometries_Constants: { BoardViewTransformId: { Identity: 0, Rotate90: 1 } },
    Graphics_Constants: { DisplayLayerId: { Hud1: 6 } },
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
        assert.match(specifier, /\/internal(?:\.ts)?$/)
        return internal
      },
    }
    vm.runInNewContext(compiled, ctx)
    return ctx.exports
  }

  const bridge = loadModule('uiBridges/MapPreviewBridge.ts')
  internal.UiBridges_MapPreviewBridge = bridge
  const host = loadModule('stages/MapPreviewHost.ts')

  host.setRuntimeAdapterForTest({
    getHostLayer: () => layer,
    createZoomableMap: () => {
      const map = createMapImpl()
      createdMaps.push(map)
      return map
    },
  })

  return {
    bridge,
    host,
    warnings,
    activeLeases,
    leaseEvents,
    createdMaps,
    getLayer: () => layer,
    setLayer(nextLayer) {
      layer = nextLayer
    },
    setEnsureBoardReady(fn) {
      ensureBoardReadyImpl = fn
    },
    setCreateMap(fn) {
      createMapImpl = fn
    },
  }
}

test('MapPreviewBridge enforces fullscreen-only API, unbound defaults, subscribe-before-bind, and adapter swapping', async () => {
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
  assert.deepEqual(toPlain(bridge.getSnapshot()), { isOpen: false, isReady: false, transformId: 0, revision: 0 })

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
  let adapterSnap = { isOpen: true, isReady: false, transformId: 0, revision: 1 }
  bridge.bindAdapter({
    open: async () => {},
    close: () => {},
    setBoardViewTransform: () => false,
    rotateClockwise90: () => false,
    rotateCounterClockwise90: () => false,
    flipHorizontal: () => false,
    flipVertical: () => false,
    resetTransform: () => false,
    getSnapshot: () => adapterSnap,
    subscribe(listener) {
      adapterListener = listener
      return () => { adapterListener = null }
    },
  })

  assert.equal(seen.length, 1)
  assert.equal(seen[0].isOpen, true)
  assert.equal(seen[0].revision, 1)

  adapterSnap = { isOpen: true, isReady: true, transformId: 1, revision: 2 }
  adapterListener(adapterSnap)
  assert.equal(seen.length, 2)
  assert.equal(seen[1].isReady, true)
  assert.equal(seen[1].transformId, 1)

  // Unbind resets snapshot to closed and clears adapter subscription
  bridge.bindAdapter(null)
  assert.equal(adapterListener, null)
  assert.equal(bridge.getSnapshot().isOpen, false)
  unsub1()
  bridge.resetForTest()
})

test('MapPreviewHost mounts fullscreen UiZoomableMap on open, manages map-preview lease, handles transforms, and closes cleanly', async () => {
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
  assert.equal(h.getLayer().children.length, 1)

  const zoomMap = h.createdMaps[0]
  assert.deepEqual(toPlain(zoomMap.getSizerOptions()), {
    width: { percentage: 100 },
    height: { percentage: 100 },
    horizontalAlign: { align: 1 },
    verticalAlign: { align: 1 },
  })
  assert.equal(zoomMap.getTouchEnabled(), true)
  assert.equal(zoomMap.getWheelEnabled(), true)
  assert.deepEqual(toPlain(zoomMap.getBoundarySpacings()), { left: 10, right: 0, top: 20, bottom: 0 })

  assert.deepEqual(toPlain(bridge.getSnapshot()), { isOpen: true, isReady: true, transformId: 1, revision: 2 })
  assert.equal(snapshots[0].isReady, false)
  assert.equal(snapshots[1].isReady, true)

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

  // Close clears map, removes child, and releases lease
  bridge.close()
  assert.equal(h.getLayer().children.length, 0)
  assert.equal(h.activeLeases.size, 0)
  assert.equal(zoomMap.calls.some(c => c[0] === 'clearMap'), true)
  assert.equal(bridge.getSnapshot().isOpen, false)
  assert.equal(bridge.rotateClockwise90(), false)

  // Idempotent close
  bridge.close()
  assert.equal(h.leaseEvents.filter(e => e[0] === 'release').length, 1)

  uninstall()
  uninstall()
  host.resetForTest()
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
    bridge.close()
    assert.equal(h.activeLeases.size, 0)

    readyA.resolve()
    await openAPromise
    assert.equal(h.createdMaps.length, 0)
    assert.equal(h.getLayer().children.length, 0)
    assert.equal(h.activeLeases.size, 0)
    assert.equal(bridge.getSnapshot().isOpen, false)

    // 2. open A -> open B while ensureBoardReady is pending (reuses single lease)
    const ready1 = createDeferred()
    const ready2 = createDeferred()
    let callIdx = 0
    h.setEnsureBoardReady(() => (++callIdx === 1 ? ready1.promise : ready2.promise))

    const p1 = bridge.open({ source: { kind: 'mapData', mapRawData: { id: '1' }, gameConfig: {} } })
    const p2 = bridge.open({ source: { kind: 'mapData', mapRawData: { id: '2' }, gameConfig: {} } })
    assert.equal(h.activeLeases.size, 1)

    ready2.resolve()
    await p2
    ready1.resolve()
    await p1

    assert.equal(h.createdMaps.length, 1)
    assert.equal(h.createdMaps[0].calls.find(c => c[0] === 'showMapByMapData')[1].mapRawData.id, '2')
    assert.equal(h.activeLeases.size, 1)

    // 3. open warData -> close during async showMapByWarData
    const warDeferred = createDeferred()
    h.setEnsureBoardReady(async () => {})
    h.setCreateMap(() => createFakeZoomableMap({
      onShowWarData: () => warDeferred.promise,
    }))
    const pWar = bridge.open({ source: { kind: 'warData', warData: {}, showInitialWarData: true } })
    await flushAsync()
    assert.equal(h.getLayer().children.length, 1)
    const warMap = h.createdMaps[h.createdMaps.length - 1]
    bridge.close()
    assert.equal(h.getLayer().children.length, 0)
    assert.equal(h.activeLeases.size, 0)

    warDeferred.resolve()
    await pWar
    assert.equal(h.getLayer().children.length, 0)
    assert.equal(h.activeLeases.size, 0)
    assert.equal(warMap.calls.filter(c => c[0] === 'clearMap').length, 2)

    // 4. ensureBoardReady rejection releases lease and resets snapshot
    h.setEnsureBoardReady(async () => {
      throw new Error('board boot failed')
    })
    await bridge.open({ source: { kind: 'mapData', mapRawData: { id: 'err' }, gameConfig: {} } })
    assert.equal(h.activeLeases.size, 0)
    assert.equal(bridge.getSnapshot().isOpen, false)
    assert.ok(h.warnings.length >= 1)

    // 5. showMapByWarData rejection unmounts, clears, and releases lease
    h.setEnsureBoardReady(async () => {})
    h.setCreateMap(() => createFakeZoomableMap({
      onShowWarData: async () => {
        throw new Error('war load failed')
      },
    }))
    await bridge.open({ source: { kind: 'warData', warData: {}, showInitialWarData: false } })
    assert.equal(h.getLayer().children.length, 0)
    assert.equal(h.activeLeases.size, 0)
    assert.equal(bridge.getSnapshot().isOpen, false)

    // 6. createZoomableMap() throwing releases lease, leaves layer empty, and resets snapshot
    const warningsBeforeCreateError = h.warnings.length
    h.setEnsureBoardReady(async () => {})
    h.setCreateMap(() => {
      throw new Error('create zoomable map failed')
    })
    await bridge.open({ source: { kind: 'mapData', mapRawData: { id: 'create-err' }, gameConfig: {} } })
    assert.equal(h.getLayer().children.length, 0)
    assert.equal(h.activeLeases.size, 0)
    assert.equal(bridge.getSnapshot().isOpen, false)
    assert.equal(bridge.getSnapshot().isReady, false)
    assert.equal(h.warnings.length, warningsBeforeCreateError + 1)
  } finally {
    host.resetForTest()
    bridge.resetForTest()
  }
})

test('Stages_MapPreviewHost and UiBridges_MapPreviewBridge integrate cleanly in real internal.ts module graph', async () => {
  const load = await loadInternalModules({ window: { URL, Number, CLIENT_VERSION: 'DEVELOP', console } })
  const internal = await load(path.join(srcDir, 'internal.ts'))

  const bridge = internal.UiBridges_MapPreviewBridge
  const host = internal.Stages_MapPreviewHost
  const layer = createFakeLayer()
  let leaseHeld = false

  host.setRuntimeAdapterForTest({
    ensureBoardReady: async () => {},
    acquireRenderLease: owner => {
      assert.equal(owner, 'map-preview')
      leaseHeld = true
      return () => { leaseHeld = false }
    },
    getHostLayer: () => layer,
    createZoomableMap: () => createFakeZoomableMap(),
  })

  try {
    const uninstall = host.install()
    await bridge.open({ source: { kind: 'mapData', mapRawData: {}, gameConfig: {} } })
    assert.equal(leaseHeld, true)
    assert.equal(bridge.getSnapshot().isReady, true)
    assert.equal(layer.children.length, 1)

    uninstall()
    assert.equal(leaseHeld, false)
    assert.equal(layer.children.length, 0)
    assert.equal(bridge.getSnapshot().isOpen, false)
  } finally {
    host.resetForTest()
    bridge.resetForTest()
  }
})
