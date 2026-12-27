import assert from 'node:assert/strict'
import { test } from 'node:test'
import vm from 'node:vm'
import { loadModules, sourceFor } from './module-loader.mjs'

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

async function createStageManagerHarness({ viewport = { width: 1280, height: 720 } } = {}) {
  const player = new web.WebPlayer()
  const bounds = { ...viewport, top: 0 }
  const layers = []
  let resize
  let updateAllScreensCount = 0
  let getBoundingClientRectCount = 0
  let setContentSizeCalls = 0
  let screenAdapterAtSetContentSize = null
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
    Stages_EgretHost: {
      getWebPlayer: () => player,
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
