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

function createFakeTimers() {
  let nextId = 1
  const intervals = new Map()
  return {
    intervals,
    setInterval(fn, ms) {
      const id = nextId++
      intervals.set(id, { fn, ms })
      return id
    },
    clearInterval(id) {
      intervals.delete(id)
    },
    countByMs(ms) {
      let count = 0
      for (const entry of intervals.values()) {
        if (entry.ms === ms) {
          ++count
        }
      }
      return count
    },
    stepByMs(ms) {
      const entries = [...intervals.values()].filter(entry => entry.ms === ms)
      assert.ok(entries.length > 0, `Expected at least one active interval for ${ms}ms`)
      for (const entry of entries) {
        entry.fn()
      }
    },
  }
}

function createFakeFrameClock(initialNow = 0) {
  let now = initialNow
  let nextId = 1
  const queue = new Map()
  return {
    queue,
    adapter: {
      now: () => now,
      scheduleFrame: callback => {
        const id = nextId++
        queue.set(id, callback)
        return () => {
          queue.delete(id)
        }
      },
    },
    stepFrame(timestampMs) {
      now = timestampMs
      const entries = [...queue.entries()]
      assert.equal(entries.length, 1, `Expected 1 scheduled frame, got ${entries.length}`)
      const [id, cb] = entries[0]
      queue.delete(id)
      cb(now)
    },
  }
}

function createFakeVisibilityEnv(initialHidden = false) {
  const docListeners = new Map()
  const winListeners = new Map()
  const doc = {
    hidden: initialHidden,
    addEventListener(type, fn) {
      let set = docListeners.get(type)
      if (!set) {
        set = new Set()
        docListeners.set(type, set)
      }
      set.add(fn)
    },
    removeEventListener(type, fn) {
      docListeners.get(type)?.delete(fn)
    },
  }
  const win = {
    URL,
    Number,
    document: doc,
    addEventListener(type, fn) {
      let set = winListeners.get(type)
      if (!set) {
        set = new Set()
        winListeners.set(type, set)
      }
      set.add(fn)
    },
    removeEventListener(type, fn) {
      winListeners.get(type)?.delete(fn)
    },
  }
  return {
    win,
    doc,
    setHidden(hidden) {
      doc.hidden = hidden
      for (const fn of [...(docListeners.get('visibilitychange') ?? [])]) {
        fn({ hidden })
      }
    },
  }
}

function createFakeLocalStorage() {
  const map = new Map()
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)) },
    removeItem: key => { map.delete(key) },
    clear: () => { map.clear() },
  }
}

async function createClockHarness(options = {}) {
  const timers = createFakeTimers()
  const frameClock = createFakeFrameClock(0)
  const vis = createFakeVisibilityEnv(options.initialHidden ?? false)
  const fakeLocalStorage = createFakeLocalStorage()
  const load = await loadInternalModules({
    window: vis.win,
    document: vis.doc,
    localStorage: fakeLocalStorage,
    setInterval: timers.setInterval,
    clearInterval: timers.clearInterval,
  })
  const internal = await load(path.join(srcDir, 'internal.ts'))
  const commonModel = internal.Common_Model_CommonModel
  const frameScheduler = internal.Helpers_FrameScheduler
  const dispatcher = internal.Notifications_Dispatcher
  const compatibility = internal.Helpers_Compatibility
  const storage = internal.LocalData_Storage
  const registry = internal.AppSessions_DomainReadModelRegistry

  await storage.init()
  storage.setShowTileAnimation(options.showTile ?? true)
  storage.setShowUnitAnimation(options.showUnit ?? true)

  compatibility.init()
  frameScheduler.setClockAdapterForTest(frameClock.adapter)

  const cleanup = () => {
    commonModel.resetForTest()
    compatibility.resetForTest()
    frameScheduler.resetForTest()
    fakeLocalStorage.clear()
  }

  return {
    timers,
    frameClock,
    vis,
    commonModel,
    frameScheduler,
    dispatcher,
    compatibility,
    storage,
    registry,
    cleanup,
  }
}

test('CommonModel.init() is idempotent and registers each of the 4 clocks exactly once', async () => {
  const h = await createClockHarness({ showTile: true, showUnit: true })
  try {
    assert.deepEqual({ ...h.commonModel.getIconAnimationSnapshot() }, {
      tileAnimationTick: 0,
      unitAnimationTick: 0,
      isUnitFlashVisible: false,
      stateIndicatorTick: 0,
      isTileTicking: false,
      isUnitTicking: false,
      isPaused: false,
      revision: 0,
    })
    assert.equal(Object.isFrozen(h.commonModel.getIconAnimationSnapshot()), true)

    const snapshots = []
    const unsub = h.commonModel.subscribeIconAnimation(snap => snapshots.push(snap))

    h.commonModel.init()
    assert.equal(h.timers.intervals.size, 3)
    assert.equal(h.timers.countByMs(200), 1)
    assert.equal(h.timers.countByMs(100), 1)
    assert.equal(h.timers.countByMs(720), 1)
    assert.equal(h.frameClock.queue.size, 1)
    assert.equal(h.commonModel.checkIsTileAnimationTicking(), true)
    assert.equal(h.commonModel.getIsUnitAnimationTicking(), true)
    assert.equal(snapshots.length, 1)
    assert.deepEqual({ ...snapshots[0] }, {
      tileAnimationTick: 0,
      unitAnimationTick: 0,
      isUnitFlashVisible: false,
      stateIndicatorTick: 0,
      isTileTicking: true,
      isUnitTicking: true,
      isPaused: false,
      revision: 1,
    })

    // Calling init() again is a complete no-op
    h.commonModel.init()
    assert.equal(h.timers.intervals.size, 3)
    assert.equal(h.frameClock.queue.size, 1)
    assert.equal(snapshots.length, 1)

    unsub()
  } finally {
    h.cleanup()
  }
})

test('GameHidden pauses all 4 clocks, preserves desired flags, honors toggles while hidden, and resumes on GameShown', async () => {
  const h = await createClockHarness({ showTile: true, showUnit: true })
  try {
    h.commonModel.init()
    const snapshots = []
    const unsub = h.commonModel.subscribeIconAnimation(snap => snapshots.push(snap))

    // Hide pauses all 4 clocks
    h.dispatcher.dispatch('GameHidden')
    assert.equal(h.timers.intervals.size, 0)
    assert.equal(h.frameClock.queue.size, 0)
    assert.equal(h.commonModel.checkIsTileAnimationTicking(), false)
    assert.equal(h.commonModel.getIsUnitAnimationTicking(), false)
    assert.equal(h.commonModel.getIconAnimationSnapshot().isPaused, true)
    assert.equal(h.commonModel.getIconAnimationSnapshot().isTileTicking, false)
    assert.equal(h.commonModel.getIconAnimationSnapshot().isUnitTicking, false)
    const revOnHide = h.commonModel.getIconAnimationSnapshot().revision

    // Duplicate GameHidden is a no-op
    h.dispatcher.dispatch('GameHidden')
    assert.equal(h.commonModel.getIconAnimationSnapshot().revision, revOnHide)

    // Show restores both tile & unit plus grid & stateIndicator
    h.dispatcher.dispatch('GameShown')
    assert.equal(h.timers.intervals.size, 3)
    assert.equal(h.frameClock.queue.size, 1)
    assert.equal(h.commonModel.checkIsTileAnimationTicking(), true)
    assert.equal(h.commonModel.getIsUnitAnimationTicking(), true)
    assert.equal(h.commonModel.getIconAnimationSnapshot().isPaused, false)
    const revOnShow = h.commonModel.getIconAnimationSnapshot().revision

    // Duplicate GameShown is a no-op
    h.dispatcher.dispatch('GameShown')
    assert.equal(h.commonModel.getIconAnimationSnapshot().revision, revOnShow)

    // Toggling off tile while hidden must not restart tile on GameShown
    h.dispatcher.dispatch('GameHidden')
    h.commonModel.stopTileAnimationTick()
    assert.equal(h.timers.intervals.size, 0)
    h.dispatcher.dispatch('GameShown')
    assert.equal(h.timers.countByMs(200), 0)
    assert.equal(h.timers.countByMs(100), 1)
    assert.equal(h.timers.countByMs(720), 1)
    assert.equal(h.frameClock.queue.size, 1)
    assert.equal(h.commonModel.checkIsTileAnimationTicking(), false)
    assert.equal(h.commonModel.getIsUnitAnimationTicking(), true)

    // Toggling on tile & toggling off unit while hidden must keep loops stopped while hidden and apply on GameShown
    h.dispatcher.dispatch('GameHidden')
    h.commonModel.startTileAnimationTick()
    h.commonModel.stopUnitAnimationTick()
    assert.equal(h.timers.intervals.size, 0)
    assert.equal(h.frameClock.queue.size, 0)
    h.dispatcher.dispatch('GameShown')
    assert.equal(h.timers.countByMs(200), 1)
    assert.equal(h.timers.countByMs(100), 1)
    assert.equal(h.timers.countByMs(720), 1)
    assert.equal(h.frameClock.queue.size, 0)
    assert.equal(h.commonModel.checkIsTileAnimationTicking(), true)
    assert.equal(h.commonModel.getIsUnitAnimationTicking(), false)

    unsub()
  } finally {
    h.cleanup()
  }
})

test('init() honors pre-existing hidden state and standalone start/stop work without init()', async () => {
  const h = await createClockHarness({ showTile: true, showUnit: true })
  try {
    // Standalone start/stop before init() starts immediately
    h.commonModel.startTileAnimationTick()
    h.commonModel.startUnitAnimationTick()
    assert.equal(h.timers.countByMs(200), 1)
    assert.equal(h.frameClock.queue.size, 1)
    assert.equal(h.commonModel.checkIsTileAnimationTicking(), true)
    assert.equal(h.commonModel.getIsUnitAnimationTicking(), true)
    h.commonModel.resetForTest()

    // Trigger real Helpers_Compatibility hidden state before CommonModel.init()
    h.vis.setHidden(true)
    assert.equal(h.compatibility.getIsGameHidden(), true)

    h.commonModel.init()
    assert.equal(h.timers.intervals.size, 0)
    assert.equal(h.frameClock.queue.size, 0)
    assert.equal(h.commonModel.getIconAnimationSnapshot().isPaused, true)
    assert.equal(h.commonModel.checkIsTileAnimationTicking(), false)
    assert.equal(h.commonModel.getIsUnitAnimationTicking(), false)

    h.vis.setHidden(false)
    assert.equal(h.compatibility.getIsGameHidden(), false)
    assert.equal(h.timers.intervals.size, 3)
    assert.equal(h.frameClock.queue.size, 1)
    assert.equal(h.commonModel.getIconAnimationSnapshot().isPaused, false)
    assert.equal(h.commonModel.checkIsTileAnimationTicking(), true)
    assert.equal(h.commonModel.getIsUnitAnimationTicking(), true)
  } finally {
    h.cleanup()
  }
})

test('UnitFlashTick deduplicates unchanged 60Hz frames, coalesces same-frame revision bump, and prevents white-frame stuck state', async () => {
  const h = await createClockHarness({ showTile: false, showUnit: true })
  try {
    let unitTickEvents = 0
    let flashTickEvents = 0
    const flashValuesOnEvent = []
    const snapFlashValuesOnEvent = []
    const unsubUnit = h.dispatcher.addEventListener('UnitAnimationTick', () => {
      ++unitTickEvents
    })
    const unsubFlash = h.dispatcher.addEventListener('UnitFlashTick', () => {
      ++flashTickEvents
      flashValuesOnEvent.push(h.commonModel.getIsUnitFlashVisible())
      snapFlashValuesOnEvent.push(h.commonModel.getIconAnimationSnapshot().isUnitFlashVisible)
    })

    const snapshots = []
    const unsubSnap = h.commonModel.subscribeIconAnimation(snap => snapshots.push(snap))

    h.commonModel.init()
    assert.equal(snapshots.length, 1)

    // time = 1440: unitAnimationTick 0 -> 12 AND isUnitFlashVisible false -> true on the SAME frame -> 1 revision bump
    h.frameClock.stepFrame(1440)
    assert.equal(unitTickEvents, 1)
    assert.equal(flashTickEvents, 1)
    assert.deepEqual(flashValuesOnEvent, [true])
    assert.deepEqual(snapFlashValuesOnEvent, [true])
    assert.equal(snapshots.length, 2)
    assert.equal(snapshots[1].unitAnimationTick, 12)
    assert.equal(snapshots[1].isUnitFlashVisible, true)
    assert.equal(snapshots[1].revision, 2)

    // Repeated 60Hz frames while still visible emit zero notifications and zero revision bumps
    h.frameClock.stepFrame(1456)
    h.frameClock.stepFrame(1472)
    h.frameClock.stepFrame(1490)
    assert.equal(unitTickEvents, 1)
    assert.equal(flashTickEvents, 1)
    assert.equal(snapshots.length, 2)

    // stopUnitAnimationTick() while flashing resets flash to false, syncs snapshot BEFORE dispatching UnitFlashTick
    h.commonModel.stopUnitAnimationTick()
    assert.equal(h.commonModel.getIsUnitFlashVisible(), false)
    assert.equal(flashTickEvents, 2)
    assert.deepEqual(flashValuesOnEvent, [true, false])
    assert.deepEqual(snapFlashValuesOnEvent, [true, false])

    // Calling stopUnitAnimationTick() again while already false does NOT dispatch UnitFlashTick
    h.commonModel.stopUnitAnimationTick()
    assert.equal(flashTickEvents, 2)

    // Restart and trigger GameHidden while flashing -> resets to false and dispatches UnitFlashTick
    h.commonModel.startUnitAnimationTick()
    h.frameClock.stepFrame(2880) // newCount = 24 (24 % 4 === 0), 2880 % 1440 === 0 -> flash true
    assert.equal(h.commonModel.getIsUnitFlashVisible(), true)
    assert.equal(flashTickEvents, 3)

    h.dispatcher.dispatch('GameHidden')
    assert.equal(h.commonModel.getIsUnitFlashVisible(), false)
    assert.equal(flashTickEvents, 4)
    assert.deepEqual(flashValuesOnEvent, [true, false, true, false])
    assert.deepEqual(snapFlashValuesOnEvent, [true, false, true, false])

    // Calling GameHidden again while already hidden does NOT dispatch UnitFlashTick
    h.dispatcher.dispatch('GameHidden')
    assert.equal(flashTickEvents, 4)

    unsubUnit()
    unsubFlash()
    unsubSnap()
  } finally {
    h.cleanup()
  }
})

test('IconAnimationClockSnapshot isolates 100ms gridAnimationTick while tracking tile and stateIndicator ticks', async () => {
  const h = await createClockHarness({ showTile: true, showUnit: false })
  try {
    let gridEvents = 0
    const unsubGrid = h.dispatcher.addEventListener('GridAnimationTick', () => {
      ++gridEvents
    })

    h.commonModel.init()
    const revAfterInit = h.commonModel.getIconAnimationSnapshot().revision
    const snapshots = []
    const unsubSnap = h.commonModel.subscribeIconAnimation(snap => snapshots.push(snap))

    for (let i = 0; i < 10; ++i) {
      h.timers.stepByMs(100)
    }
    assert.equal(gridEvents, 10)
    assert.equal(h.commonModel.getGridAnimationTickCount(), 10)
    assert.equal(snapshots.length, 0)
    assert.equal(h.commonModel.getIconAnimationSnapshot().revision, revAfterInit)

    h.timers.stepByMs(200)
    assert.equal(snapshots.length, 1)
    assert.equal(snapshots[0].tileAnimationTick, 1)
    assert.equal(snapshots[0].revision, revAfterInit + 1)
    assert.equal(Object.isFrozen(snapshots[0]), true)

    h.timers.stepByMs(720)
    assert.equal(snapshots.length, 2)
    assert.equal(snapshots[1].stateIndicatorTick, 1)
    assert.equal(snapshots[1].revision, revAfterInit + 2)

    unsubGrid()
    unsubSnap()
  } finally {
    h.cleanup()
  }
})

test('CommonModel.resetForTest() clears timers, listeners, state, and snapshot while preserving CoStatisticsResource (84 registry entries)', async () => {
  const h = await createClockHarness({ showTile: true, showUnit: true })
  try {
    const entriesBefore = h.registry.getRegisteredEntries()
    assert.equal(entriesBefore.length, 84)
    assert.ok(entriesBefore.some(entry => entry.id === 'Common_Model_CommonModel.CoStatisticsResource'))

    h.commonModel.init()
    h.timers.stepByMs(200)
    h.timers.stepByMs(100)
    h.timers.stepByMs(720)
    h.frameClock.stepFrame(1440)
    h.commonModel.setMrwRankArray([{ playerId: 1 }])
    h.commonModel.setIsTransparentTouchLayerTouched(true)

    let flashEventsAfterReset = 0
    const unsubFlash = h.dispatcher.addEventListener('UnitFlashTick', () => {
      ++flashEventsAfterReset
    })
    const staleSnapshots = []
    h.commonModel.subscribeIconAnimation(snap => staleSnapshots.push(snap))

    h.commonModel.resetForTest()
    assert.equal(flashEventsAfterReset, 0)
    assert.equal(h.timers.intervals.size, 0)
    assert.equal(h.frameClock.queue.size, 0)
    assert.equal(h.commonModel.checkIsTileAnimationTicking(), false)
    assert.equal(h.commonModel.getIsUnitAnimationTicking(), false)
    assert.equal(h.commonModel.getIsUnitFlashVisible(), false)
    assert.equal(h.commonModel.getTileAnimationTickCount(), 0)
    assert.equal(h.commonModel.getUnitAnimationTickCount(), 0)
    assert.equal(h.commonModel.getStateIndicatorTickCount(), 0)
    assert.equal(h.commonModel.getGridAnimationTickCount(), 0)
    assert.equal(h.commonModel.getMrwRankList(), null)
    assert.equal(h.commonModel.getIsTransparentTouchLayerTouched(), false)
    assert.deepEqual({ ...h.commonModel.getIconAnimationSnapshot() }, {
      tileAnimationTick: 0,
      unitAnimationTick: 0,
      isUnitFlashVisible: false,
      stateIndicatorTick: 0,
      isTileTicking: false,
      isUnitTicking: false,
      isPaused: false,
      revision: 0,
    })

    // GameHidden/GameShown listeners were detached
    h.dispatcher.dispatch('GameHidden')
    assert.equal(h.commonModel.getIconAnimationSnapshot().isPaused, false)
    h.dispatcher.dispatch('GameShown')
    assert.equal(h.timers.intervals.size, 0)

    // Re-init after reset works cleanly and does not notify stale subscribers
    h.commonModel.init()
    assert.equal(h.timers.intervals.size, 3)
    assert.equal(h.frameClock.queue.size, 1)
    assert.equal(staleSnapshots.length, 0)

    // CoStatisticsResource remains registered (84 total)
    const entriesAfter = h.registry.getRegisteredEntries()
    assert.equal(entriesAfter.length, 84)
    assert.ok(entriesAfter.some(entry => entry.id === 'Common_Model_CommonModel.CoStatisticsResource'))

    unsubFlash()
  } finally {
    h.cleanup()
  }
})

test('CommonModel.resetForTest() clears all 6 image source caches', () => {
  const counts = {
    unit: 0,
    unitFlash: 0,
    tileBase: 0,
    tileDecoration: 0,
    tileObject: 0,
    tileBuff: 0,
  }
  const sourceText = readFileSync(path.join(srcDir, 'common', 'model', 'CommonModel.ts'), 'utf8')
  const externalStoreText = readFileSync(path.join(srcDir, 'auxiliaryTypes', 'ExternalStore.ts'), 'utf8')
  const transpile = text => ts.transpileModule(text, {
    compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS },
  }).outputText

  const extExports = {}
  vm.runInNewContext(transpile(externalStoreText), { exports: extExports, Object })

  const internalStub = {
    AppSessions_DomainReadModelRegistry: { registerReadResource() {} },
    AuxiliaryTypes_CachedDataAccessor: { CachedDataAccessor: class {} },
    AuxiliaryTypes_ExternalStore: extExports,
    AuxiliaryTypes_ReadResource: {
      createMemoryReadResource: () => ({ resource: {}, setData() {} }),
    },
    Common_Model_CommonProxy: { reqCommonGetCoStatistics: async () => null },
    Helpers_Compatibility: { getIsGameHidden: () => false },
    Helpers_FrameScheduler: { startFrameLoop: () => ({ cancel() {} }) },
    Helpers_ImageSource: {
      getUnit: () => `unit:${++counts.unit}`,
      getUnitFlash: () => `flash:${++counts.unitFlash}`,
      getTileBase: () => `base:${++counts.tileBase}`,
      getTileDecoration: () => `dec:${++counts.tileDecoration}`,
      getTileObject: () => `obj:${++counts.tileObject}`,
      getTileBuff: () => `buff:${++counts.tileBuff}`,
    },
    Helpers_Misc: {
      getExisted: v => {
        if (v == null) throw new Error('expected value')
        return v
      },
    },
    Helpers_Text: { getNumText: n => String(n) },
    LocalData_Storage: { getShowTileAnimation: () => false, getShowUnitAnimation: () => false },
    Notifications_Dispatcher: { addEventListeners: () => () => {}, dispatch() {} },
  }

  const cmExports = {}
  vm.runInNewContext(transpile(sourceText), {
    exports: cmExports,
    Object,
    Map,
    Math,
    require() {
      return internalStub
    },
  })

  assert.equal(cmExports.getCachedUnitImageSource({ version: 1, skinId: 1, unitType: 1, isDark: false, animationType: 0, tickCount: 0 }), 'unit:1')
  assert.equal(cmExports.getCachedUnitFlashImageSource({ version: 1, skinId: 1, unitType: 1 }), 'flash:1')
  assert.equal(cmExports.getCachedTileBaseImageSource({ version: 1, themeType: 0, skinId: 0, baseType: 1, isDark: false, shapeId: 0, tickCount: 0 }), 'base:1')
  assert.equal(cmExports.getCachedTileDecorationImageSource({ version: 1, themeType: 0, skinId: 0, tileDecorationType: 1, isDark: false, shapeId: 0, tickCount: 0 }), 'dec:1')
  assert.equal(cmExports.getCachedTileObjectImageSource({ version: 1, themeType: 0, skinId: 0, objectType: 1, isDark: false, shapeId: 0, tickCount: 0 }), 'obj:1')
  assert.equal(cmExports.getCachedTileBuffImageSource({ version: 1, buffType: 1, isDark: false }), 'buff:1')

  // Cached hits do not increment counters
  assert.equal(cmExports.getCachedUnitImageSource({ version: 1, skinId: 1, unitType: 1, isDark: false, animationType: 0, tickCount: 0 }), 'unit:1')
  assert.equal(cmExports.getCachedUnitFlashImageSource({ version: 1, skinId: 1, unitType: 1 }), 'flash:1')
  assert.equal(cmExports.getCachedTileBaseImageSource({ version: 1, themeType: 0, skinId: 0, baseType: 1, isDark: false, shapeId: 0, tickCount: 0 }), 'base:1')
  assert.equal(cmExports.getCachedTileDecorationImageSource({ version: 1, themeType: 0, skinId: 0, tileDecorationType: 1, isDark: false, shapeId: 0, tickCount: 0 }), 'dec:1')
  assert.equal(cmExports.getCachedTileObjectImageSource({ version: 1, themeType: 0, skinId: 0, objectType: 1, isDark: false, shapeId: 0, tickCount: 0 }), 'obj:1')
  assert.equal(cmExports.getCachedTileBuffImageSource({ version: 1, buffType: 1, isDark: false }), 'buff:1')
  assert.deepEqual(counts, { unit: 1, unitFlash: 1, tileBase: 1, tileDecoration: 1, tileObject: 1, tileBuff: 1 })

  cmExports.resetForTest()

  assert.equal(cmExports.getCachedUnitImageSource({ version: 1, skinId: 1, unitType: 1, isDark: false, animationType: 0, tickCount: 0 }), 'unit:2')
  assert.equal(cmExports.getCachedUnitFlashImageSource({ version: 1, skinId: 1, unitType: 1 }), 'flash:2')
  assert.equal(cmExports.getCachedTileBaseImageSource({ version: 1, themeType: 0, skinId: 0, baseType: 1, isDark: false, shapeId: 0, tickCount: 0 }), 'base:2')
  assert.equal(cmExports.getCachedTileDecorationImageSource({ version: 1, themeType: 0, skinId: 0, tileDecorationType: 1, isDark: false, shapeId: 0, tickCount: 0 }), 'dec:2')
  assert.equal(cmExports.getCachedTileObjectImageSource({ version: 1, themeType: 0, skinId: 0, objectType: 1, isDark: false, shapeId: 0, tickCount: 0 }), 'obj:2')
  assert.equal(cmExports.getCachedTileBuffImageSource({ version: 1, buffType: 1, isDark: false }), 'buff:2')
  assert.deepEqual(counts, { unit: 2, unitFlash: 2, tileBase: 2, tileDecoration: 2, tileObject: 2, tileBuff: 2 })
})
