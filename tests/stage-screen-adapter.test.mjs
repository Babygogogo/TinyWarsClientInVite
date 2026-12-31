import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import { loadBoardInternalModules } from './helpers/load-modules.mjs'
import { loadModules, sourceFor } from './module-loader.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

const load = await loadModules('internalBoard.ts')
const egret = await load('egret/Egret.ts')
const sys = await load('egret/Sys.ts')
const web = await load('egret/Web.ts')
const constants = await load('stages/Constants.ts')
const graphics = await load('graphics/Constants.ts')

function originalCalculateStageSize(screenWidth, screenHeight, stageScale) {
  const ratioForMinHeight = constants.Dimension.DesignWidth / constants.Dimension.DesignMinHeight
  const revise = num => {
    num = Math.floor(num)
    return (num % 2 === 0) ? num : num + 1
  }
  const clampedScale = Math.min(Math.max(constants.Scale.MinScale, stageScale), constants.Scale.MaxScale)
  const scaler = clampedScale / 100
  if (screenWidth / screenHeight > ratioForMinHeight) {
    return {
      stageWidth: revise(constants.Dimension.DesignMinHeight * screenWidth / screenHeight * scaler),
      stageHeight: revise(constants.Dimension.DesignMinHeight * scaler),
      displayWidth: revise(screenWidth),
      displayHeight: revise(screenHeight),
    }
  }
  return {
    stageWidth: revise(constants.Dimension.DesignWidth * scaler),
    stageHeight: revise(constants.Dimension.DesignWidth * screenHeight / screenWidth * scaler),
    displayWidth: revise(screenWidth),
    displayHeight: revise(screenHeight),
  }
}

async function createStageManagerHarness({ viewport = { width: 1280, height: 720 }, isRenderLoopAttached } = {}) {
  const player = new web.WebPlayer()
  const bounds = { ...viewport, top: 0 }
  const layers = []
  let resize
  let updateAllScreensCount = 0
  let getBoundingClientRectCount = 0
  let setContentSizeCalls = 0
  let screenAdapterAtSetContentSize = null
  let sizerInitCalls = 0
  let sizerResetCalls = 0
  let renderLoopAttached = isRenderLoopAttached
  const startTickCallbacks = []
  const stopTickCallbacks = []
  const removedStageListeners = []
  const stage = {
    $orientation: 'landscape',
    $scaleMode: 'fixedWidth',
    stageWidth: 960,
    stageHeight: 540,
    set orientation(value) { this.$orientation = value },
    setContentSize(width, height) {
      ++setContentSizeCalls
      screenAdapterAtSetContentSize = sys.ScreenAdapterHelper.screenAdapter
      player.setContentSize(width, height)
    },
    addEventListener(type, listener) {
      assert.equal(type, egret.Event.RESIZE)
      resize = listener
    },
    removeEventListener(type, listener, thisObject) {
      removedStageListeners.push({ type, listener, thisObject })
    },
    addChild(layer) { layers.push(layer) },
  }
  player.stage = stage
  player.canvas = {
    width: 0,
    height: 0,
    style: {},
    getBoundingClientRect() {
      ++getBoundingClientRectCount
      return { ...bounds }
    },
  }
  player.container = { getBoundingClientRect: () => bounds }
  player.playerOption = { contentWidth: 960, contentHeight: 540 }
  player.webTouchHandler = { updateScaleMode() {} }
  player.webInput = { $updateSize() {} }
  player.player = {
    updateStageSize(width, height) {
      stage.stageWidth = width
      stage.stageHeight = height
      resize?.()
    },
  }

  const dependencies = {
    Egret_Egret: {
      ...egret,
      Capabilities: { isMobile: false },
      startTick(cb) {
        startTickCallbacks.push(cb)
      },
      stopTick(cb) {
        stopTickCallbacks.push(cb)
      },
      updateAllScreens() {
        ++updateAllScreensCount
        player.updateScreenSize()
      },
    },
    Egret_Sys: sys,
    Stages_Constants: constants,
    Graphics_Constants: graphics,
    Helpers_PointerInput: { enable() {} },
    Helpers_Misc: {
      getExisted(val) {
        if (val == null) {
          throw new Error('Expected value to exist')
        }
        return val
      },
    },
    Stages_EgretHost: isRenderLoopAttached === undefined
      ? {
          getWebPlayer: () => player,
        }
      : {
          getWebPlayer: () => player,
          getSnapshot: () => ({ isRenderLoopAttached: renderLoopAttached }),
        },
    Utils_ClientErrorCode: {
      ClientErrorCode: {
        StageManager_AddLayer_00: 1,
      },
    },
    Ui_Components_UiLayer: {
      UiLayer: class {
        resize(width, height) { Object.assign(this, { width, height }) }
      },
    },
    Ui_Utils_UiSizerHelpers: {
      init() { ++sizerInitCalls },
      resetForTest() { ++sizerResetCalls },
    },
  }
  const context = vm.createContext({ DOMRect: class {} })
  const internal = new vm.SyntheticModule(Object.keys(dependencies), function () {
    for (const [name, value] of Object.entries(dependencies)) this.setExport(name, value)
  }, { context })
  const manager = new vm.SourceTextModule(
    sourceFor(new URL('../src/stages/StageManager.ts', import.meta.url)),
    { context },
  )
  await manager.link(() => internal)
  await manager.evaluate()

  return {
    player,
    stage,
    bounds,
    layers,
    manager: manager.namespace,
    getUpdateAllScreensCount: () => updateAllScreensCount,
    resetUpdateAllScreensCount: () => { updateAllScreensCount = 0 },
    getBoundingClientRectCount: () => getBoundingClientRectCount,
    getSetContentSizeCalls: () => setContentSizeCalls,
    getScreenAdapterAtSetContentSize: () => screenAdapterAtSetContentSize,
    getResizeListener: () => resize,
    getSizerInitCalls: () => sizerInitCalls,
    getSizerResetCalls: () => sizerResetCalls,
    setRenderLoopAttached: value => { renderLoopAttached = value },
    startTickCallbacks,
    stopTickCallbacks,
    removedStageListeners,
  }
}

test('StageManager defaults to legacyScaled and calculateStageSizeForMode matches legacy formula pixel-for-pixel', async () => {
  const harness = await createStageManagerHarness()
  assert.equal(harness.manager.getScreenAdapterMode(), 'legacyScaled')

  const viewports = [
    [1920, 1080],
    [2560, 720],
    [960, 540],
    [390, 844],
    [800, 800],
    [1281.7, 721.3],
    [375, 667],
  ]
  const scales = [50, 100, 150, 200, 300, 400]

  for (const [w, h] of viewports) {
    for (const scale of scales) {
      const actual = harness.manager.calculateStageSizeForMode('legacyScaled', w, h, scale)
      const expected = originalCalculateStageSize(w, h, scale)
      assert.deepEqual({ ...actual }, expected)
      assert.equal(actual.stageWidth % 2, 0)
      assert.equal(actual.stageHeight % 2, 0)
      assert.equal(actual.displayWidth % 2, 0)
      assert.equal(actual.displayHeight % 2, 0)
    }
  }
})

test('calculateStageSizeForMode viewport mode aligns 1:1 to even CSS viewport ignoring stageScale and guards invalid sizes', async () => {
  const harness = await createStageManagerHarness()

  for (const [w, h, expW, expH] of [
    [1280, 720, 1280, 720],
    [1281, 721, 1282, 722],
    [390.9, 843.2, 390, 844],
    [2560, 720, 2560, 720],
    [0, 0, 0, 0],
    [-100, -50, 0, 0],
    [Number.NaN, Number.POSITIVE_INFINITY, 0, 0],
  ]) {
    for (const scale of [100, 150, 250, 300]) {
      const size = harness.manager.calculateStageSizeForMode('viewport', w, h, scale)
      assert.deepEqual({ ...size }, {
        stageWidth: expW,
        stageHeight: expH,
        displayWidth: expW,
        displayHeight: expH,
      })
      assert.equal(size.stageWidth % 2, 0)
      assert.equal(size.stageHeight % 2, 0)
    }
  }
})

test('StageManager.init applies screenAdapterMode option before setContentSize and gates setStageScale in viewport mode', async () => {
  const harness = await createStageManagerHarness({ viewport: { width: 1281, height: 721 } })
  const { manager, stage, player, bounds } = harness

  // Calling setScreenAdapterMode before init updates mode without calling updateAllScreens
  manager.setScreenAdapterMode('viewport')
  assert.equal(manager.getScreenAdapterMode(), 'viewport')
  assert.equal(harness.getUpdateAllScreensCount(), 0)

  // resetForTest restores defaults
  manager.resetForTest()
  assert.equal(manager.getScreenAdapterMode(), 'legacyScaled')
  assert.equal(manager.getStageScale(), 100)

  // init with explicit viewport mode
  manager.init(stage, { screenAdapterMode: 'viewport' })
  assert.equal(manager.getScreenAdapterMode(), 'viewport')
  assert.equal(harness.getSetContentSizeCalls(), 1)
  assert.ok(harness.getScreenAdapterAtSetContentSize() != null)
  player.updateScreenSize()
  assert.equal(stage.stageWidth, 1282)
  assert.equal(stage.stageHeight, 722)

  // Warm canvas bounding rect cache
  manager.getCanvasBoundingClientRect()
  assert.equal(harness.getBoundingClientRectCount(), 1)
  manager.getCanvasBoundingClientRect()
  assert.equal(harness.getBoundingClientRectCount(), 1)

  // In viewport mode, setStageScale updates stored scale but MUST NOT trigger updateAllScreens or invalidate cache
  harness.resetUpdateAllScreensCount()
  manager.setStageScale(200)
  assert.equal(manager.getStageScale(), 200)
  assert.equal(harness.getUpdateAllScreensCount(), 0)
  manager.getCanvasBoundingClientRect()
  assert.equal(harness.getBoundingClientRectCount(), 1)

  // Setting same mode is a no-op
  manager.setScreenAdapterMode('viewport')
  assert.equal(harness.getUpdateAllScreensCount(), 0)
  manager.getCanvasBoundingClientRect()
  assert.equal(harness.getBoundingClientRectCount(), 1)

  // Switching to legacyScaled invalidates cache, triggers updateAllScreens, and applies stored stageScale=200
  Object.assign(bounds, { width: 1280, height: 720 })
  manager.setScreenAdapterMode('legacyScaled')
  assert.equal(manager.getScreenAdapterMode(), 'legacyScaled')
  assert.equal(harness.getUpdateAllScreensCount(), 1)
  const expectedLegacy = originalCalculateStageSize(1280, 720, 200)
  assert.equal(stage.stageWidth, expectedLegacy.stageWidth)
  assert.equal(stage.stageHeight, expectedLegacy.stageHeight)
  manager.getCanvasBoundingClientRect()
  assert.equal(harness.getBoundingClientRectCount(), 2)

  // In legacyScaled mode, setStageScale invalidates cache and triggers updateAllScreens
  harness.resetUpdateAllScreensCount()
  manager.setStageScale(150)
  assert.equal(manager.getStageScale(), 150)
  assert.equal(harness.getUpdateAllScreensCount(), 1)
  const expectedLegacy150 = originalCalculateStageSize(1280, 720, 150)
  assert.equal(stage.stageWidth, expectedLegacy150.stageWidth)
  assert.equal(stage.stageHeight, expectedLegacy150.stageHeight)
  manager.getCanvasBoundingClientRect()
  assert.equal(harness.getBoundingClientRectCount(), 3)

  // Calling setStageScale with the same value is a no-op
  harness.resetUpdateAllScreensCount()
  manager.setStageScale(150)
  assert.equal(harness.getUpdateAllScreensCount(), 0)
  manager.getCanvasBoundingClientRect()
  assert.equal(harness.getBoundingClientRectCount(), 3)

  // Switching back to viewport restores 1:1 CSS viewport sizing
  harness.resetUpdateAllScreensCount()
  manager.setScreenAdapterMode('viewport')
  assert.equal(harness.getUpdateAllScreensCount(), 1)
  assert.equal(stage.stageWidth, 1280)
  assert.equal(stage.stageHeight, 720)
  manager.getCanvasBoundingClientRect()
  assert.equal(harness.getBoundingClientRectCount(), 4)

  // resetForTest clears stage, layers, mode, scale, bounds cache, listeners, tick callback, and screenAdapter
  const registeredResize = harness.getResizeListener()
  const registeredTick = harness.startTickCallbacks[0]
  assert.equal(typeof registeredResize, 'function')
  assert.equal(typeof registeredTick, 'function')
  assert.ok(sys.ScreenAdapterHelper.screenAdapter != null)
  harness.stopTickCallbacks.length = 0
  manager.resetForTest()
  assert.equal(manager.getScreenAdapterMode(), 'legacyScaled')
  assert.equal(manager.getStageScale(), 100)
  assert.equal(manager.getStage(), undefined)
  assert.equal(harness.removedStageListeners.length, 1)
  assert.equal(harness.removedStageListeners[0].type, egret.Event.RESIZE)
  assert.equal(harness.removedStageListeners[0].listener, registeredResize)
  assert.equal(harness.removedStageListeners[0].thisObject, undefined)
  assert.equal(harness.stopTickCallbacks.length, 1)
  assert.equal(harness.stopTickCallbacks[0], registeredTick)
  assert.equal(sys.ScreenAdapterHelper.screenAdapter, undefined)
  manager.setScreenAdapterMode('viewport')
  assert.equal(harness.getUpdateAllScreensCount(), 1)
  manager.getCanvasBoundingClientRect()
  assert.equal(harness.getBoundingClientRectCount(), 5)
})

test('StageManager.setStageScale ignores non-finite values and calculateStageSizeForMode guards invalid legacyScaled inputs', async () => {
  const harness = await createStageManagerHarness({ viewport: { width: 1280, height: 720 } })
  const { manager } = harness

  manager.init(harness.stage)
  manager.setStageScale(150)
  assert.equal(manager.getStageScale(), 150)
  harness.resetUpdateAllScreensCount()

  for (const invalidScale of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    manager.setStageScale(invalidScale)
    assert.equal(manager.getStageScale(), 150)
    assert.equal(harness.getUpdateAllScreensCount(), 0)
  }

  for (const [w, h] of [
    [0, 0],
    [0, 720],
    [1280, 0],
    [-100, 720],
    [1280, -50],
    [Number.NaN, 720],
    [1280, Number.POSITIVE_INFINITY],
  ]) {
    assert.deepEqual({ ...manager.calculateStageSizeForMode('legacyScaled', w, h, 200) }, {
      stageWidth: 0,
      stageHeight: 0,
      displayWidth: 0,
      displayHeight: 0,
    })
  }

  const expectedMinScale = originalCalculateStageSize(1280, 720, 100)
  for (const badScale of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.deepEqual(
      { ...manager.calculateStageSizeForMode('legacyScaled', 1280, 720, badScale) },
      expectedMinScale,
    )
  }

  manager.resetForTest()
})

test('StageManager.init without options keeps legacyScaled default mode', async () => {
  const harness = await createStageManagerHarness({ viewport: { width: 1280, height: 720 } })
  harness.manager.init(harness.stage)
  assert.equal(harness.manager.getScreenAdapterMode(), 'legacyScaled')
  harness.player.updateScreenSize()
  const expected = originalCalculateStageSize(1280, 720, 100)
  assert.equal(harness.stage.stageWidth, expected.stageWidth)
  assert.equal(harness.stage.stageHeight, expected.stageHeight)
})

test('StageManager.init and resetForTest symmetrically manage Ui_Utils_UiSizerHelpers', async () => {
  const harness = await createStageManagerHarness()
  assert.equal(harness.getSizerInitCalls(), 0)
  assert.equal(harness.getSizerResetCalls(), 0)

  harness.manager.init(harness.stage)
  assert.equal(harness.getSizerInitCalls(), 1)
  assert.equal(harness.getSizerResetCalls(), 0)

  harness.manager.resetForTest()
  assert.equal(harness.getSizerInitCalls(), 1)
  assert.equal(harness.getSizerResetCalls(), 1)
})

test('Ui_Utils_UiSizerHelpers.init is idempotent and resetForTest removes tick callback and clears queue', async () => {
  const createSizerHarness = async ({ withRemoveTickCallback = true } = {}) => {
    const added = []
    const removed = []
    const timerModel = {
      addTickCallback(cb, priority) {
        added.push({ cb, priority })
      },
    }
    if (withRemoveTickCallback) {
      timerModel.removeTickCallback = cb => {
        removed.push(cb)
      }
    }
    const deps = {
      Timer_TimerModel: timerModel,
      Numbers_Constants: { MaxValue: Number.MAX_VALUE, DegToRad: Math.PI / 180 },
      Stages_StageManager: { getStage: () => ({}) },
      Numbers_Utils: { getValueInRange: ({ rawValue }) => rawValue },
      Ui_Components_UiContainer: { UiContainer: class {} },
      Ui_Types_UiHorizontalAlign: { UiHorizontalAlign: { Left: 0, Center: 1, Right: 2 } },
      Ui_Types_UiVerticalAlign: { UiVerticalAlign: { Top: 0, Middle: 1, Bottom: 2 } },
    }
    const context = vm.createContext({})
    const internal = new vm.SyntheticModule(Object.keys(deps), function () {
      for (const [name, value] of Object.entries(deps)) this.setExport(name, value)
    }, { context })
    const mod = new vm.SourceTextModule(
      sourceFor(new URL('../src/ui/utils/UiSizerHelpers.ts', import.meta.url)),
      { context },
    )
    await mod.link(() => internal)
    await mod.evaluate()
    return { helpers: mod.namespace, added, removed }
  }

  const h = await createSizerHarness()
  let optionsReads = 0
  const fakeSizerInfo = {
    getSizer: () => ({ getParent: () => null }),
    getHasEverApplied: () => false,
    getIsEnabled: () => false,
    getSizerOptions: () => {
      ++optionsReads
      return null
    },
  }

  assert.equal(h.helpers.isInitialized(), false)

  // resetForTest while uninitialized skips removeTickCallback and still clears queued entries
  h.helpers.addAutoSizerInfo(fakeSizerInfo, false)
  h.helpers.resetForTest()
  assert.equal(h.helpers.isInitialized(), false)
  assert.equal(h.removed.length, 0)

  // init is idempotent
  h.helpers.init()
  h.helpers.init()
  assert.equal(h.helpers.isInitialized(), true)
  assert.equal(h.added.length, 1)
  assert.equal(h.added[0].priority, -1)

  // Entry queued before uninitialized resetForTest was cleared
  h.added[0].cb()
  assert.equal(optionsReads, 0)

  // Queue entry, reset, then re-init and invoke tick: removed exact cb and cleared queue
  h.helpers.addAutoSizerInfo(fakeSizerInfo, false)
  h.helpers.resetForTest()
  assert.equal(h.helpers.isInitialized(), false)
  assert.equal(h.removed.length, 1)
  assert.equal(h.removed[0], h.added[0].cb)

  h.helpers.init()
  assert.equal(h.helpers.isInitialized(), true)
  assert.equal(h.added.length, 2)
  h.added[1].cb()
  assert.equal(optionsReads, 0)

  // resetForTest safely handles missing removeTickCallback
  const hNoRemove = await createSizerHarness({ withRemoveTickCallback: false })
  hNoRemove.helpers.init()
  assert.equal(hNoRemove.helpers.isInitialized(), true)
  hNoRemove.helpers.resetForTest()
  assert.equal(hNoRemove.helpers.isInitialized(), false)
})

test('StageManager.getCanvasBoundingClientRect bypasses cache while paused and respects invalidateCanvasBoundsCache', async () => {
  const harness = await createStageManagerHarness({
    viewport: { width: 1280, height: 720 },
    isRenderLoopAttached: true,
  })
  const { manager, bounds } = harness
  manager.init(harness.stage)

  // Active render loop caches within the same frame
  const rect1 = manager.getCanvasBoundingClientRect()
  assert.equal(rect1.width, 1280)
  assert.equal(harness.getBoundingClientRectCount(), 1)
  bounds.width = 1400
  const rect2 = manager.getCanvasBoundingClientRect()
  assert.equal(rect2.width, 1280)
  assert.equal(harness.getBoundingClientRectCount(), 1)

  // Explicit invalidation forces re-read
  manager.invalidateCanvasBoundsCache()
  const rect3 = manager.getCanvasBoundingClientRect()
  assert.equal(rect3.width, 1400)
  assert.equal(harness.getBoundingClientRectCount(), 2)

  // Paused render loop bypasses cache on every read
  harness.setRenderLoopAttached(false)
  bounds.width = 800
  const rect4 = manager.getCanvasBoundingClientRect()
  assert.equal(rect4.width, 800)
  assert.equal(harness.getBoundingClientRectCount(), 3)
  bounds.width = 640
  const rect5 = manager.getCanvasBoundingClientRect()
  assert.equal(rect5.width, 640)
  assert.equal(harness.getBoundingClientRectCount(), 4)

  // Returning to active render loop reads fresh once (paused reads left isUpdated false), then resumes caching
  harness.setRenderLoopAttached(true)
  bounds.width = 1024
  const rect6 = manager.getCanvasBoundingClientRect()
  assert.equal(rect6.width, 1024)
  assert.equal(harness.getBoundingClientRectCount(), 5)
  bounds.width = 1920
  const rect7 = manager.getCanvasBoundingClientRect()
  assert.equal(rect7.width, 1024)
  assert.equal(harness.getBoundingClientRectCount(), 5)
})

test('StageManager.calculateViewportVisualScale and getViewportVisualScale match design table', async () => {
  const harness = await createStageManagerHarness({ viewport: { width: 1920, height: 1080 } })
  const { manager, stage } = harness

  // legacyScaled always returns 1
  for (const [w, h] of [[390, 844], [1280, 720], [1920, 1080], [3840, 2160], [0, 0], [Number.NaN, 1080]]) {
    assert.equal(manager.calculateViewportVisualScale('legacyScaled', w, h), 1)
  }

  // viewport resolution table
  for (const [w, h, expected] of [
    [390, 844, 1],
    [844, 390, 1],
    [960, 540, 1],
    [1280, 720, 1280 / 960],
    [1920, 1080, 2],
    [2560, 1440, 2560 / 960],
    [3840, 2160, 4],
    [2560, 720, 720 / 540],
    [0, 0, 1],
    [-1920, 1080, 1],
    [1920, -1080, 1],
    [Number.NaN, 1080, 1],
    [1920, Number.POSITIVE_INFINITY, 1],
  ]) {
    assert.equal(manager.calculateViewportVisualScale('viewport', w, h), expected)
  }

  // getViewportVisualScale before init returns 1 even in viewport mode
  manager.setScreenAdapterMode('viewport')
  assert.equal(manager.getViewportVisualScale(), 1)

  // In legacyScaled after init returns 1
  manager.resetForTest()
  stage.stageWidth = 1920
  stage.stageHeight = 1080
  manager.init(stage, { screenAdapterMode: 'legacyScaled' })
  assert.equal(manager.getViewportVisualScale(), 1)

  // In viewport mode reflects live stage dimensions
  manager.setScreenAdapterMode('viewport')
  assert.equal(manager.getViewportVisualScale(), 2)
  stage.stageWidth = 390
  stage.stageHeight = 844
  assert.equal(manager.getViewportVisualScale(), 1)
})

test('EgretHost + BoardViewFactory preferredScreenAdapterMode integrates with real StageManager for legacyScaled and viewport boots', async () => {
  const loadBoard = await loadBoardInternalModules({
    DOMRect: class {},
    document: {
      createElement: () => ({ style: {} }),
    },
  })
  const [
    bEgret,
    bSys,
    bWeb,
    bEgretHost,
    bStageManager,
    bResManager,
    bBvf,
    bPointerInput,
  ] = await Promise.all([
    loadBoard(path.join(srcDir, 'egret', 'Egret.ts')),
    loadBoard(path.join(srcDir, 'egret', 'Sys.ts')),
    loadBoard(path.join(srcDir, 'egret', 'Web.ts')),
    loadBoard(path.join(srcDir, 'stages', 'EgretHost.ts')),
    loadBoard(path.join(srcDir, 'stages', 'StageManager.ts')),
    loadBoard(path.join(srcDir, 'ResManager.ts')),
    loadBoard(path.join(srcDir, 'uiBridges', 'BoardViewFactory.ts')),
    loadBoard(path.join(srcDir, 'helpers', 'PointerInput.ts')),
  ])

  const createBootHarness = () => {
    const player = new bWeb.WebPlayer()
    const bounds = { width: 1281, height: 721, top: 0 }
    let resize
    const stage = {
      $orientation: 'landscape',
      $scaleMode: 'fixedWidth',
      stageWidth: 960,
      stageHeight: 540,
      set orientation(value) { this.$orientation = value },
      setContentSize(width, height) {
        player.setContentSize(width, height)
      },
      addEventListener(type, listener) {
        if (type === bEgret.Event.RESIZE) {
          resize = listener
        }
      },
      removeEventListener() {},
      addChild() {},
    }
    player.stage = stage
    player.canvas = {
      width: 0,
      height: 0,
      style: {},
      addEventListener() {},
      removeEventListener() {},
      getBoundingClientRect: () => ({ ...bounds }),
    }
    player.container = { getBoundingClientRect: () => bounds }
    player.playerOption = { contentWidth: 960, contentHeight: 540 }
    player.webTouchHandler = { updateScaleMode() {} }
    player.webInput = { $updateSize() {} }
    player.player = {
      updateStageSize(width, height) {
        stage.stageWidth = width
        stage.stageHeight = height
        resize?.()
      },
    }
    return { player, stage, bounds }
  }

  const resetAll = () => {
    bEgretHost.resetForTest()
    bResManager.resetForTest()
    bStageManager.resetForTest()
    bPointerInput.resetForTest()
    bBvf.resetForTest()
  }

  const wireAdapters = (h) => {
    bPointerInput.setRuntimeAdapterForTest({
      getStage: () => h.stage,
      getWebPlayer: () => h.player,
      getWindow: () => undefined,
      isPc: () => true,
      hitTestTarget: () => undefined,
      startTick: () => {},
      stopTick: () => {},
    })
    bResManager.setRuntimeAdapterForTest({
      registerVersionController: () => {},
      loadConfig: async () => {},
      getResByUrl: async () => ({}),
      loadGroup: async () => {},
    })
    bEgretHost.setRuntimeAdapterForTest({
      runEgret: options => {
        const entry = new options.entryClass()
        assert.equal(entry instanceof bEgret.DisplayObjectContainer, true)
        entry.$stage = h.stage
        entry.dispatchEventWith(bEgret.Event.ADDED_TO_STAGE)
      },
      queryWebPlayer: () => h.player,
      initStageManager: (s, opts) => bStageManager.init(s, opts),
      setScreenAdapterMode: mode => bStageManager.setScreenAdapterMode(mode),
      addWebGlContextListener: () => () => {},
      addVisibilityListener: () => () => {},
      addNetworkConnectedListener: () => () => {},
    })
  }

  try {
    // 1. Default legacyScaled -> parameterless boot() uses legacy formula and visualScale = 1
    resetAll()
    assert.equal(bBvf.getPreferredScreenAdapterMode(), 'legacyScaled')
    const h1 = createBootHarness()
    wireAdapters(h1)
    await bEgretHost.boot()
    assert.equal(bStageManager.getScreenAdapterMode(), 'legacyScaled')
    assert.ok(bSys.ScreenAdapterHelper.screenAdapter != null)
    h1.player.updateScreenSize()
    const expectedLegacy = originalCalculateStageSize(1281, 721, 100)
    assert.equal(h1.stage.stageWidth, expectedLegacy.stageWidth)
    assert.equal(h1.stage.stageHeight, expectedLegacy.stageHeight)
    assert.equal(bStageManager.getViewportVisualScale(), 1)

    // 2. Preferred viewport -> ensureBoardReady() aligns 1:1 even viewport, ignores setStageScale, scales visualScale
    resetAll()
    const h2 = createBootHarness()
    wireAdapters(h2)
    bBvf.setPreferredScreenAdapterMode('viewport')
    await bEgretHost.ensureBoardReady()
    assert.equal(bStageManager.getScreenAdapterMode(), 'viewport')
    h2.player.updateScreenSize()
    assert.equal(h2.stage.stageWidth, 1282)
    assert.equal(h2.stage.stageHeight, 722)
    bStageManager.setStageScale(200)
    assert.equal(bStageManager.getStageScale(), 200)
    assert.equal(h2.stage.stageWidth, 1282)
    assert.equal(h2.stage.stageHeight, 722)
    Object.assign(h2.bounds, { width: 1920, height: 1080 })
    h2.player.updateScreenSize()
    assert.equal(h2.stage.stageWidth, 1920)
    assert.equal(h2.stage.stageHeight, 1080)
    assert.equal(bStageManager.getViewportVisualScale(), 2)

    // 3. Preferred viewport -> ensureLegacyUiReady() initializes viewport mode
    resetAll()
    const h3 = createBootHarness()
    wireAdapters(h3)
    bBvf.setPreferredScreenAdapterMode('viewport')
    await bEgretHost.ensureLegacyUiReady()
    assert.equal(bStageManager.getScreenAdapterMode(), 'viewport')

    // 4. Explicit boot({ screenAdapterMode: 'legacyScaled' }) overrides preferred 'viewport'
    resetAll()
    const h4 = createBootHarness()
    wireAdapters(h4)
    bBvf.setPreferredScreenAdapterMode('viewport')
    await bEgretHost.boot({ screenAdapterMode: 'legacyScaled' })
    assert.equal(bStageManager.getScreenAdapterMode(), 'legacyScaled')

    // 5. resetForTest() restores legacyScaled default for subsequent boot()
    resetAll()
    const h5 = createBootHarness()
    wireAdapters(h5)
    assert.equal(bBvf.getPreferredScreenAdapterMode(), 'legacyScaled')
    await bEgretHost.boot()
    assert.equal(bStageManager.getScreenAdapterMode(), 'legacyScaled')
  } finally {
    resetAll()
  }
})
