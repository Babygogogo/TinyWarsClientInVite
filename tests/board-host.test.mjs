import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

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

function createFakeWar(name) {
  const visibilityCalls = []
  const paddingCalls = []
  const view = {
    name,
    visibilityCalls,
    paddingCalls,
    setLegacyPersistentTextVisible(visible) {
      visibilityCalls.push(visible)
    },
    setSafeAreaPadding(padding) {
      paddingCalls.push(padding)
    },
    getEffectivePadding: () => ({ left: 0, right: 0, top: 0, bottom: 0 }),
    getBoardViewTransformId: () => 0,
    getCameraState: () => ({
      contentX: 0,
      contentY: 0,
      contentScale: 1,
      transformId: 0,
      gridWidth: 40,
      gridHeight: 40,
      stageWidth: 1280,
      stageHeight: 720,
    }),
    getFieldContainer: () => ({
      getContentX: () => 0,
      getContentY: () => 0,
      getContentScale: () => 1,
      getContentsContainerLocalToGlobal: pt => ({ x: pt.x, y: pt.y }),
      getContentsContainerGlobalToLocal: pt => ({ x: pt.x, y: pt.y }),
    }),
  }
  return {
    name,
    view,
    getView: () => view,
    getTileMap: () => ({
      getMapSize: () => ({ getWidth: () => 10, getHeight: () => 10 }),
    }),
  }
}

function createIsolatedBoardHost() {
  const events = []
  const warnings = []
  const activeLeases = new Map()
  let nextLeaseId = 0
  let ensureBoardReadyImpl = async () => {
    events.push('ensureBoardReady')
  }
  let layer = createFakeLayer()

  const hoverCalls = []
  const stagePointToGridCalls = []
  const notifyCameraChangedCalls = []
  let stagePointToGridImpl = () => null

  const internal = {
    Egret_Egret: { Event: { RESIZE: 'resize' } },
    Geometries_Constants: { BoardViewTransformId: { Identity: 0 } },
    Graphics_Constants: { DisplayLayerId: { Scene: 1 } },
    Graphics_Utils: { getCurrentTextureResolutionConfig: () => ({ gridWidth: 40, gridHeight: 40 }) },
    Helpers_Compatibility: { isPc: true },
    Helpers_PointerInput: {
      getMouseX: () => undefined,
      getMouseY: () => undefined,
      addMousePositionClearedListener: () => () => {},
    },
    Logger: { warn: (...args) => warnings.push(args) },
    Notifications_Dispatcher: { addEventListener: () => () => {} },
    Ui_Utils_UiSizerHelpers: { flushAutoSizer: () => {} },
    UiBridges_BoardCameraBridge: {
      bindAdapter: () => {},
      notifyCameraChanged: () => {
        notifyCameraChangedCalls.push(Date.now())
      },
      getSafeAreaInsets: () => null,
      resolveSafeAreaInStage: () => null,
      stagePointToGrid: (stageX, stageY) => {
        stagePointToGridCalls.push([stageX, stageY])
        return stagePointToGridImpl(stageX, stageY)
      },
      setHoveredGridIndex: gridIndex => {
        hoverCalls.push(gridIndex)
      },
    },
    Stages_EgretHost: {
      ensureBoardReady: () => ensureBoardReadyImpl(),
      acquireRenderLease: owner => {
        const id = ++nextLeaseId
        activeLeases.set(id, owner)
        events.push(['acquireLease', owner, id])
        return () => {
          if (activeLeases.delete(id)) {
            events.push(['releaseLease', owner, id])
          }
        }
      },
    },
    Stages_BoardRuntime: {
      asConcreteWarView: v => v,
    },
    Stages_StageManager: {
      getLayer: () => layer,
      getStage: () => ({ stageWidth: 1280, stageHeight: 720, addEventListener() {}, removeEventListener() {} }),
      getCanvasBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    },
    Tween_Executor: {
      Executor: {
        reset: () => {},
        removeTweens: () => {},
      },
    },
  }

  for (const [exportName, file] of [
    ['AuxiliaryTypes_ExternalStore', 'auxiliaryTypes/ExternalStore.ts'],
    ['UiBridges_CanvasSurfaceBridge', 'uiBridges/CanvasSurfaceBridge.ts'],
    ['AppSessions_ActiveWarStore', 'appSessions/ActiveWarStore.ts'],
    ['Stages_BoardHost', 'stages/BoardHost.ts'],
  ]) {
    const compiled = ts.transpileModule(
      readFileSync(path.join(srcDir, file), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const ctx = {
      exports: {},
      require(specifier) {
        assert.match(specifier, /\/internal(?:Board)?(?:\.ts)?$/)
        return internal
      },
    }
    vm.runInNewContext(compiled, ctx)
    internal[exportName] = ctx.exports
  }

  const host = internal.Stages_BoardHost
  const store = internal.AppSessions_ActiveWarStore
  host.setRuntimeAdapterForTest({
    ensureBoardReady: () => ensureBoardReadyImpl(),
    acquireRenderLease: owner => internal.Stages_EgretHost.acquireRenderLease(owner),
    getSceneLayer: () => layer,
    animateFadeIn: view => events.push(['fadeIn', view.name]),
    cancelFadeIn: view => events.push(['cancelFadeIn', view.name]),
  })

  return {
    host,
    store,
    surfaceBridge: internal.UiBridges_CanvasSurfaceBridge,
    events,
    warnings,
    activeLeases,
    hoverCalls,
    stagePointToGridCalls,
    notifyCameraChangedCalls,
    setStagePointToGrid(fn) {
      stagePointToGridImpl = fn
    },
    setEnsureBoardReady(fn) {
      ensureBoardReadyImpl = fn
    },
    setLayer(nextLayer) {
      layer = nextLayer
    },
    getLayer() {
      return layer
    },
  }
}

test('LegacyScenePanelSync no longer references BwWarPanel', () => {
  const source = readFileSync(path.join(srcDir, 'uiBridges', 'LegacyScenePanelSync.ts'), 'utf8')
  assert.equal(source.includes('BwWarPanel'), false)
})

test('BoardHost mounts and fades in WarView across all 5 war kinds, manages war-board lease, and unmounts on clearActiveWar', async () => {
  const env = createIsolatedBoardHost()
  const { host, store, surfaceBridge, events, activeLeases } = env
  const uninstall = host.install()

  try {
    assert.equal(surfaceBridge.getSnapshot().isBoardActive, false)
    assert.equal(surfaceBridge.getSnapshot().shouldYieldOpaquePage, false)

    const warKinds = [
      'MultiPlayerWar',
      'SinglePlayerWar',
      'ReplayWar',
      'HalfwayReplayWar',
      'MapEditorWar',
    ]

    for (const warKind of warKinds) {
      const war = createFakeWar(warKind)
      events.length = 0

      store.setActiveWar({ kind: warKind, war })
      await flushAsync()

      assert.equal(host.getMountedWar(), war)
      assert.equal(host.getMountedWarView(), war.view)
      assert.equal(surfaceBridge.getSnapshot().isBoardActive, true)
      assert.equal(surfaceBridge.getSnapshot().shouldYieldOpaquePage, false)
      assert.equal(env.getLayer().children.length, 1)
      assert.equal(env.getLayer().children[0], war.view)
      assert.deepEqual([...activeLeases.values()], ['war-board'])
      assert.deepEqual(war.view.visibilityCalls, [true])
      assert.equal(events.some(e => Array.isArray(e) && e[0] === 'fadeIn' && e[1] === warKind), true)

      store.clearActiveWar()
      assert.equal(host.getMountedWar(), null)
      assert.equal(host.getMountedWarView(), null)
      assert.equal(surfaceBridge.getSnapshot().isBoardActive, false)
      assert.equal(surfaceBridge.getSnapshot().shouldYieldOpaquePage, false)
      assert.equal(env.getLayer().children.length, 0)
      assert.equal(activeLeases.size, 0)
      assert.equal(events.some(e => Array.isArray(e) && e[0] === 'cancelFadeIn' && e[1] === warKind), true)
    }
  } finally {
    uninstall()
    host.resetForTest()
    store.reset()
    surfaceBridge.resetForTest()
  }
})

test('BoardHost switches directly between War A and War B reusing a single render lease and deduplicates same-war entries', async () => {
  const env = createIsolatedBoardHost()
  const { host, store, surfaceBridge, events, activeLeases } = env
  const uninstall = host.install()

  try {
    const warA = createFakeWar('WarA')
    const warB = createFakeWar('WarB')

    store.setActiveWar({ kind: 'MultiPlayerWar', war: warA })
    await flushAsync()
    assert.equal(host.getMountedWar(), warA)
    assert.equal(surfaceBridge.getSnapshot().isBoardActive, true)
    assert.equal(activeLeases.size, 1)

    // Duplicate same war should be a complete no-op
    events.length = 0
    store.setActiveWar({ kind: 'MultiPlayerWar', war: warA })
    await flushAsync()
    assert.deepEqual(events, [])
    assert.equal(host.getMountedWar(), warA)
    assert.equal(surfaceBridge.getSnapshot().isBoardActive, true)

    // Direct switch War A -> War B reuses lease without releasing/re-acquiring
    events.length = 0
    store.setActiveWar({ kind: 'SinglePlayerWar', war: warB })
    // Immediately unmounts War A synchronously
    assert.equal(host.getMountedWar(), null)
    assert.equal(surfaceBridge.getSnapshot().isBoardActive, false)
    assert.equal(env.getLayer().children.length, 0)
    assert.equal(activeLeases.size, 1)

    await flushAsync()
    assert.equal(host.getMountedWar(), warB)
    assert.equal(surfaceBridge.getSnapshot().isBoardActive, true)
    assert.deepEqual(env.getLayer().children, [warB.view])
    assert.equal(activeLeases.size, 1)
    assert.equal(events.some(e => Array.isArray(e) && e[0] === 'releaseLease'), false)
    assert.equal(events.some(e => Array.isArray(e) && e[0] === 'acquireLease'), false)
    assert.equal(events.some(e => Array.isArray(e) && e[0] === 'fadeIn' && e[1] === 'WarB'), true)
  } finally {
    uninstall()
    host.resetForTest()
    store.reset()
    surfaceBridge.resetForTest()
  }
})

test('BoardHost supports setActiveWar before install(), idempotent install/uninstall, and persistent text toggle forwarding', async () => {
  const env = createIsolatedBoardHost()
  const { host, store, surfaceBridge, activeLeases } = env

  const war = createFakeWar('PreMounted')
  host.setLegacyPersistentTextVisible(false)
  store.setActiveWar({ kind: 'SinglePlayerWar', war })

  const unsub1 = host.install()
  const unsub2 = host.install()
  assert.equal(unsub1, unsub2)

  await flushAsync()
  assert.equal(host.getMountedWar(), war)
  assert.equal(surfaceBridge.getSnapshot().isBoardActive, true)
  assert.deepEqual(war.view.visibilityCalls, [false])

  host.setLegacyPersistentTextVisible(true)
  assert.deepEqual(war.view.visibilityCalls, [false, true])

  unsub1()
  unsub1()
  assert.equal(host.getMountedWar(), null)
  assert.equal(surfaceBridge.getSnapshot().isBoardActive, false)
  assert.equal(env.getLayer().children.length, 0)
  assert.equal(activeLeases.size, 0)
  host.resetForTest()
  store.reset()
  surfaceBridge.resetForTest()
})

test('BoardHost guards async ensureBoardReady() races against leaving, out-of-order switching, and uninstall', async () => {
  const env = createIsolatedBoardHost()
  const { host, store, activeLeases } = env
  const uninstall = host.install()

  try {
    // Race 1: War A pending -> clear -> War A resolves -> must not mount or leak lease
    const d1 = createDeferred()
    env.setEnsureBoardReady(() => d1.promise)
    const warA = createFakeWar('RaceA')
    store.setActiveWar({ kind: 'MultiPlayerWar', war: warA })
    assert.equal(activeLeases.size, 1)

    // Same war while still mounting must not trigger a second ensureBoardReady or lease
    let calls = 0
    env.setEnsureBoardReady(() => {
      ++calls
      return d1.promise
    })
    store.setActiveWar({ kind: 'MultiPlayerWar', war: warA })
    assert.equal(calls, 0)
    assert.equal(activeLeases.size, 1)

    store.clearActiveWar()
    assert.equal(activeLeases.size, 0)
    d1.resolve()
    await flushAsync()
    assert.equal(host.getMountedWar(), null)
    assert.equal(env.getLayer().children.length, 0)
    assert.equal(activeLeases.size, 0)

    // Race 2: War A pending -> War B pending -> B resolves, then A resolves -> only B remains mounted
    const dA = createDeferred()
    const dB = createDeferred()
    let seq = 0
    env.setEnsureBoardReady(() => (++seq === 1 ? dA.promise : dB.promise))
    const warB = createFakeWar('RaceB')
    store.setActiveWar({ kind: 'MultiPlayerWar', war: warA })
    store.setActiveWar({ kind: 'ReplayWar', war: warB })
    dB.resolve()
    await flushAsync()
    assert.equal(host.getMountedWar(), warB)
    dA.resolve()
    await flushAsync()
    assert.equal(host.getMountedWar(), warB)
    assert.deepEqual(env.getLayer().children, [warB.view])
    assert.equal(activeLeases.size, 1)

    // Race 3: War C pending -> uninstall -> C resolves -> must not mount or leak lease
    const dC = createDeferred()
    env.setEnsureBoardReady(() => dC.promise)
    const warC = createFakeWar('RaceC')
    store.setActiveWar({ kind: 'HalfwayReplayWar', war: warC })
    uninstall()
    assert.equal(activeLeases.size, 0)
    dC.resolve()
    await flushAsync()
    assert.equal(host.getMountedWar(), null)
    assert.equal(env.getLayer().children.length, 0)
    assert.equal(activeLeases.size, 0)
  } finally {
    host.resetForTest()
    store.reset()
  }
})

test('BoardHost releases lease on ensureBoardReady rejection or missing view/layer and recovers on retry', async () => {
  const env = createIsolatedBoardHost()
  const { host, store, surfaceBridge, activeLeases, warnings } = env
  const uninstall = host.install()

  try {
    const war = createFakeWar('RecoverWar')

    // Case 1: ensureBoardReady rejects
    env.setEnsureBoardReady(async () => {
      throw new Error('config failed')
    })
    store.setActiveWar({ kind: 'SinglePlayerWar', war })
    await flushAsync()
    assert.equal(host.getMountedWar(), null)
    assert.equal(surfaceBridge.getSnapshot().isBoardActive, false)
    assert.equal(activeLeases.size, 0)
    assert.equal(warnings.length, 1)

    // Retry same war succeeds after clearing ActiveWarStore (same kind+war is idempotent)
    env.setEnsureBoardReady(async () => undefined)
    store.clearActiveWar()
    store.setActiveWar({ kind: 'SinglePlayerWar', war })
    await flushAsync()
    assert.equal(host.getMountedWar(), war)
    assert.equal(surfaceBridge.getSnapshot().isBoardActive, true)
    assert.equal(activeLeases.size, 1)

    // Case 2: war.getView() returns null
    const nullViewWar = { getView: () => null }
    store.setActiveWar({ kind: 'MultiPlayerWar', war: nullViewWar })
    await flushAsync()
    assert.equal(host.getMountedWar(), null)
    assert.equal(surfaceBridge.getSnapshot().isBoardActive, false)
    assert.equal(activeLeases.size, 0)

    // Case 3: scene layer is null
    env.setLayer(null)
    store.setActiveWar({ kind: 'MapEditorWar', war })
    await flushAsync()
    assert.equal(host.getMountedWar(), null)
    assert.equal(surfaceBridge.getSnapshot().isBoardActive, false)
    assert.equal(activeLeases.size, 0)
  } finally {
    uninstall()
    host.resetForTest()
    store.reset()
    surfaceBridge.resetForTest()
  }
})

test('WarView supports dynamic safe area padding (with clamp and null reset), degenerate focus bounds, and legacy persistent text toggle', async () => {
  const fakeStage = { stageWidth: 800, stageHeight: 600 }
  class FakeRwWarBase {}
  class FakeMeWar {}

  class FakeUiContainer {
    constructor() {
      this._children = []
      this._visible = true
      this._sizerInfo = {
        addSizerOptions() {},
        setSizerOptions() {},
      }
    }
    checkAndInitSizerInfo() { return this._sizerInfo }
    addUiChild(child) { this._children.push(child); return child }
    setIsTouchChildrenEnabled() {}
    setIsVisible(visible) { this._visible = visible }
    getIsVisible() { return this._visible }
  }

  class FakeUiLabel extends FakeUiContainer {
    constructor() {
      super()
      this._text = ''
    }
    setFontSize() {}
    setStrokeWidth() {}
    setY() {}
    setHorizontalAlign() {}
    setText(text) { this._text = text }
    getText() { return this._text }
  }

  class FakeZoomableComponent extends FakeUiContainer {
    constructor() {
      super()
      this._boundarySpacings = null
      this._contentX = 0
      this._contentY = 0
      this._contentScale = 1
      this.tweenCalls = []
      this.setContentCalls = []
    }
    setBoundarySpacings(left, right, top, bottom) {
      this._boundarySpacings = { left, right, top, bottom }
    }
    removeAllContents() {}
    setContentSize() {}
    addContent() {}
    setContentScale(scale) { this._contentScale = scale }
    getContentScale() { return this._contentScale }
    fitContentToBoundary() {}
    getFitContentScale() { return 1 }
    getMinContentScale() { return 1 }
    getHasUserAdjustedScale() { return false }
    setContentX(x) {
      this._contentX = x
      this.setContentCalls.push(['x', x])
    }
    setContentY(y) {
      this._contentY = y
      this.setContentCalls.push(['y', y])
    }
    getContentX() { return this._contentX }
    getContentY() { return this._contentY }
    getRevisedContentX(x) { return x }
    getRevisedContentY(y) { return y }
    getContentsContainerLocalToGlobal(point) {
      return {
        x: this._contentX + point.x * this._contentScale,
        y: this._contentY + point.y * this._contentScale,
      }
    }
    tweenContentToPoint(x, y) {
      this.tweenCalls.push([x, y])
    }
    setMouseWheelListenerEnabled() {}
  }

  const fakeDeps = {
    BaseWar_Model_BwHudHelpers: {
      extractPersistentTextLines: war => {
        if (!war?.getIsRunning()) {
          return []
        }
        const warEventManager = war.getWarEventManager()
        const textArray = []
        for (const actionId of warEventManager.getOpaIdArray()) {
          const action = warEventManager.getWarEventAction(actionId).getWeaPersistentShowText()
          if (action) {
            textArray.push(warEventManager.handleEscapeText(
              fakeDeps.Lang_Utils.getLanguageText({ textArray: action.getTextArray() }) ?? fakeDeps.Lang_Constants.UndefinedError,
            ))
          }
        }
        return textArray
      },
    },
    Egret_Egret: {
      Event: { ENTER_FRAME: 'enterFrame' },
      setTimeout: () => 1,
      clearTimeout: () => {},
    },
    Geometries_Constants: { BoardViewTransformId: { Identity: 0 } },
    Geometries_Utils_BoardViewTransform: {
      loadBoardViewTransformId: () => 0,
      getVisualMapSize: mapSize => mapSize,
      getVisualGridIndex: gridIndex => gridIndex,
      getLogicalGridIndex: gridIndex => gridIndex,
    },
    Graphics_Utils: {
      getCurrentTextureResolutionConfig: () => ({ gridWidth: 40, gridHeight: 40 }),
    },
    Helpers_Misc: {
      createLazyFunc: fn => fn,
      getExisted: v => {
        if (v == null) throw new Error('expected value')
        return v
      },
    },
    Lang_Constants: { UndefinedError: 'ERR' },
    Lang_Utils: {
      getLanguageText: ({ textArray }) => textArray?.[0]?.text ?? null,
    },
    MapEditor_Models_MeWar: { MeWar: FakeMeWar },
    Notifications_Dispatcher: {
      addEventListeners: () => {},
      removeEventListeners: () => {},
    },
    Numbers_Utils: {
      getValueInRange: ({ minValue, maxValue, rawValue }) => {
        if (minValue > maxValue) throw new Error(`Invalid range: ${minValue} > ${maxValue}`)
        return Math.min(maxValue, Math.max(minValue, rawValue))
      },
    },
    ReplayWar_Model_RwWarBase: { RwWarBase: FakeRwWarBase },
    Stages_BoardRuntime: {
      asConcreteFieldView: v => v,
      asConcreteWeatherView: v => v,
    },
    Stages_StageManager: {
      getStage: () => fakeStage,
    },
    Tween_Executor: {
      Executor: { removeTweens: () => {} },
    },
    Ui_Components_UiContainer: { UiContainer: FakeUiContainer },
    Ui_Components_UiLabel: { UiLabel: FakeUiLabel },
    Ui_Components_UiZoomableComponent: { UiZoomableComponent: FakeZoomableComponent },
    Ui_Types_UiHorizontalAlign: { UiHorizontalAlign: { Center: 1 } },
    Ui_Types_UiVerticalAlign: { UiVerticalAlign: { Middle: 1 } },
    Users_Model: { getSelfSettingsIsScreenVibrationEnabled: () => false },
  }

  const compiled = ts.transpileModule(
    readFileSync(path.join(srcDir, 'baseWar', 'view', 'WarView.ts'), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const ctx = {
    exports: {},
    require(specifier) {
      assert.match(specifier, /\/internal(?:Board)?(?:\.ts)?$/)
      return fakeDeps
    },
  }
  vm.runInNewContext(compiled, ctx)

  function makeWar(Proto, textLines = []) {
    const war = Object.create(Proto)
    war.getTileMap = () => ({ getMapSize: () => ({ getWidth: () => 10, getHeight: () => 10 }) })
    war.getField = () => ({ getView: () => null })
    war.getWeatherManager = () => ({ getView: () => null })
    war.getIsRunning = () => true
    war.getWarEventManager = () => ({
      getOpaIdArray: () => textLines.map((_, idx) => idx),
      getWarEventAction: idx => ({
        getWeaPersistentShowText: () => ({
          getTextArray: () => [{ languageType: 1, text: textLines[idx] }],
        }),
      }),
      handleEscapeText: text => text,
    })
    return war
  }

  const view = new ctx.exports.WarView()

  // Default fallback padding before init
  assert.deepEqual({ ...view.getEffectivePadding() }, { left: 150, right: 150, top: 120, bottom: 20 })
  assert.equal(view.getFocusCentralPadding(), 120)

  // Replay war fallback
  const rwWar = makeWar(FakeRwWarBase.prototype, ['Hello'])
  view.init(rwWar)
  assert.deepEqual({ ...view.getEffectivePadding() }, { left: 150, right: 150, top: 60, bottom: 20 })

  // MapEditor war fallback
  const meWar = makeWar(FakeMeWar.prototype, ['Edit'])
  view.init(meWar)
  assert.deepEqual({ ...view.getEffectivePadding() }, { left: 90, right: 90, top: 120, bottom: 120 })

  // Custom padding clamps negative & non-finite values
  view.setSafeAreaPadding({ left: -20, right: Number.NaN, top: 50, bottom: Number.POSITIVE_INFINITY })
  assert.deepEqual({ ...view.getEffectivePadding() }, { left: 0, right: 0, top: 50, bottom: 0 })

  // Custom padding persists across init() until cleared
  view.setSafeAreaPadding({ left: 100, right: 200, top: 40, bottom: 60 })
  view.init(rwWar)
  assert.deepEqual({ ...view.getEffectivePadding() }, { left: 100, right: 200, top: 40, bottom: 60 })
  assert.deepEqual({ ...view.getFieldContainer()._boundarySpacings }, { left: 100, right: 200, top: 40, bottom: 60 })

  // Camera state snapshot is frozen and exposes stage + transform metadata
  const cam = view.getCameraState()
  assert.equal(Object.isFrozen(cam), true)
  assert.equal(cam.gridWidth, 40)
  assert.equal(cam.gridHeight, 40)
  assert.equal(cam.stageWidth, 800)
  assert.equal(cam.stageHeight, 600)

  // moveGridToCenter shifts target toward safe area center
  const fieldContainer = view.getFieldContainer()
  fieldContainer.setContentScale(1, false)
  fieldContainer.setContentCalls.length = 0
  view.moveGridToCenter({ getX: () => 0, getY: () => 0 })
  // Safe center X = (100 + 800 - 200) / 2 = 350; grid center local = 20 -> contentX = 330
  // Safe center Y = (40 + 600 - 60) / 2 = 290; grid center local = 20 -> contentY = 270
  assert.deepEqual(fieldContainer.setContentCalls, [['x', 330], ['y', 270]])

  // Degenerate safe area (left + right > stageWidth) must not throw in tweenGridToCentralArea
  fieldContainer.tweenCalls.length = 0
  view.setSafeAreaPadding({ left: 500, right: 500, top: 400, bottom: 400 })
  assert.doesNotThrow(() => view.tweenGridToCentralArea({ getX: () => 2, getY: () => 2 }))
  assert.equal(fieldContainer.tweenCalls.length, 1)

  // Asymmetric degenerate safe area clamps target center into [0, stageWidth] x [0, stageHeight]
  fieldContainer.tweenCalls.length = 0
  view.setSafeAreaPadding({ left: 2000, right: 0, top: 0, bottom: 2000 })
  view.tweenGridToCentralArea({ getX: () => 2, getY: () => 2 })
  // newX clamped to 800, newY clamped to 0; grid (2,2) local center = (100, 100) -> (700, -100)
  assert.deepEqual(fieldContainer.tweenCalls, [[700, -100]])

  // Resetting safe area to null falls back to war-type padding
  view.setSafeAreaPadding(null)
  assert.deepEqual({ ...view.getEffectivePadding() }, { left: 150, right: 150, top: 60, bottom: 20 })

  // Default moveGridToCenter uses stage center (400, 300)
  fieldContainer.setContentCalls.length = 0
  view.moveGridToCenter({ getX: () => 0, getY: () => 0 })
  assert.deepEqual(fieldContainer.setContentCalls, [['x', 380], ['y', 280]])

  // Legacy persistent text toggle controls label visibility without breaking war updates
  const label = view._labelPersistentText
  assert.equal(view.getIsLegacyPersistentTextVisible(), true)
  view.updatePersistentText()
  assert.equal(label.getIsVisible(), true)
  assert.equal(label.getText(), 'Hello')

  view.setLegacyPersistentTextVisible(false)
  assert.equal(view.getIsLegacyPersistentTextVisible(), false)
  assert.equal(label.getIsVisible(), false)

  // Updating persistent text while hidden keeps it hidden
  view.updatePersistentText()
  assert.equal(label.getIsVisible(), false)
  assert.equal(label.getText(), 'Hello')

  // Re-enabling makes existing non-empty text visible again
  view.setLegacyPersistentTextVisible(true)
  assert.equal(label.getIsVisible(), true)

  // Clearing war running state hides label even when toggle is true
  rwWar.getIsRunning = () => false
  view.updatePersistentText()
  assert.equal(label.getText(), '')
  assert.equal(label.getIsVisible(), false)
})

test('BoardHost synchronizes hovered grid across mount, pointer move, mouse cleared, camera/resize, non-PC, and unmount', async () => {
  const env = createIsolatedBoardHost()
  const { host, store, hoverCalls, stagePointToGridCalls } = env
  const resizeListeners = new Set()
  const movedListeners = new Set()
  const transformListeners = new Set()
  const pointerMoveListeners = new Set()
  const mouseClearedListeners = new Set()
  let isPc = true
  let mousePoint = { x: 80, y: 120 }

  env.setStagePointToGrid((x, y) => ({ x: Math.floor(x / 40), y: Math.floor(y / 40) }))
  host.setRuntimeAdapterForTest({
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

  const uninstall = host.install()
  try {
    const war = createFakeWar('HoverWar')
    store.setActiveWar({ kind: 'MapEditorWar', war })
    await flushAsync()

    // 1. Mount syncs current PC mouse point
    assert.deepEqual(stagePointToGridCalls.at(-1), [80, 120])
    assert.deepEqual(hoverCalls.at(-1), { x: 2, y: 3 })
    assert.equal(pointerMoveListeners.size, 1)
    assert.equal(mouseClearedListeners.size, 1)

    // 2. PointerGlobalMove syncs stage coordinates
    for (const cb of pointerMoveListeners) cb(160, 40)
    assert.deepEqual(hoverCalls.at(-1), { x: 4, y: 1 })

    // 3. MousePositionCleared clears hover
    for (const cb of mouseClearedListeners) cb()
    assert.equal(hoverCalls.at(-1), null)

    // 4. Camera moved, transform changed, and stage resize recompute from current mouse point
    mousePoint = { x: 200, y: 240 }
    for (const cb of movedListeners) cb()
    assert.deepEqual(hoverCalls.at(-1), { x: 5, y: 6 })

    mousePoint = { x: 40, y: 80 }
    for (const cb of transformListeners) cb()
    assert.deepEqual(hoverCalls.at(-1), { x: 1, y: 2 })

    mousePoint = { x: 120, y: 160 }
    for (const cb of resizeListeners) cb()
    assert.deepEqual(hoverCalls.at(-1), { x: 3, y: 4 })

    // Null mouse point on camera signal clears hover
    mousePoint = null
    for (const cb of movedListeners) cb()
    assert.equal(hoverCalls.at(-1), null)

    // 5. Non-PC suppresses hover lookup
    mousePoint = { x: 120, y: 160 }
    isPc = false
    const callsBeforeNonPc = stagePointToGridCalls.length
    for (const cb of pointerMoveListeners) cb(120, 160)
    assert.equal(hoverCalls.at(-1), null)
    for (const cb of resizeListeners) cb()
    assert.equal(hoverCalls.at(-1), null)
    assert.equal(stagePointToGridCalls.length, callsBeforeNonPc)

    // 6. Unmount detaches listeners and clears hover
    isPc = true
    hoverCalls.length = 0
    store.clearActiveWar()
    assert.equal(pointerMoveListeners.size, 0)
    assert.equal(mouseClearedListeners.size, 0)
    assert.deepEqual(hoverCalls, [null])
  } finally {
    uninstall()
    host.resetForTest()
    store.reset()
  }
})

test('BoardHost.captureCameraSnapshot and restoreCameraSnapshot enforce order, notify camera & hover, and reject stale snapshots', async () => {
  const env = createIsolatedBoardHost()
  const { host, store, hoverCalls, notifyCameraChangedCalls } = env
  const uninstall = host.install()

  const containerCalls = []
  let transformId = 0
  let cameraState = {
    contentX: 120,
    contentY: -45,
    contentScale: 1.5,
    transformId: 0,
    gridWidth: 40,
    gridHeight: 40,
    stageWidth: 1280,
    stageHeight: 720,
  }
  let fieldContainer = {
    getContentX: () => cameraState.contentX,
    getContentY: () => cameraState.contentY,
    getContentScale: () => cameraState.contentScale,
    getContentsContainerLocalToGlobal: pt => ({ x: pt.x, y: pt.y }),
    getContentsContainerGlobalToLocal: pt => ({ x: pt.x, y: pt.y }),
    setContentScale(scale, needRevise) {
      containerCalls.push(['setContentScale', scale, needRevise])
      cameraState = { ...cameraState, contentScale: scale }
    },
    setContentX(x, needRevise) {
      containerCalls.push(['setContentX', x, needRevise])
      cameraState = { ...cameraState, contentX: x }
    },
    setContentY(y, needRevise) {
      containerCalls.push(['setContentY', y, needRevise])
      cameraState = { ...cameraState, contentY: y }
    },
  }

  const warA = {
    name: 'CameraWarA',
    view: {
      setLegacyPersistentTextVisible() {},
      setSafeAreaPadding() {},
      getEffectivePadding: () => ({ left: 0, right: 0, top: 0, bottom: 0 }),
      getBoardViewTransformId: () => transformId,
      getCameraState: () => ({ ...cameraState, transformId }),
      getFieldContainer: () => fieldContainer,
    },
    getView() { return this.view },
    getTileMap: () => ({ getMapSize: () => ({ getWidth: () => 10, getHeight: () => 10 }) }),
  }
  const warB = createFakeWar('CameraWarB')

  env.setStagePointToGrid((x, y) => ({ x: Math.floor(x / 40), y: Math.floor(y / 40) }))
  let flushCount = 0
  host.setRuntimeAdapterForTest({
    isPc: () => true,
    getMouseStagePoint: () => ({ x: 80, y: 120 }),
    animateFadeIn: () => {},
    cancelFadeIn: () => {},
    flushAutoSizer: () => {
      ++flushCount
      containerCalls.push(['flushAutoSizer'])
    },
  })

  try {
    // Unmounted host returns null / false safely without flushing.
    assert.equal(host.captureCameraSnapshot(), null)
    assert.equal(host.restoreCameraSnapshot(null), false)
    assert.equal(flushCount, 0)

    // Capture returns frozen snapshot with exact camera fields.
    store.setActiveWar({ kind: 'MultiPlayerWar', war: warA })
    await flushAsync()
    const snapshot = host.captureCameraSnapshot()
    assert.ok(snapshot != null)
    assert.equal(Object.isFrozen(snapshot), true)
    assert.equal(snapshot.war, warA)
    assert.equal(snapshot.transformId, 0)
    assert.equal(snapshot.contentScale, 1.5)
    assert.equal(snapshot.contentX, 120)
    assert.equal(snapshot.contentY, -45)
    assert.equal(snapshot.stageWidth, 1280)
    assert.equal(snapshot.stageHeight, 720)

    // Simulate camera drift during legacy modal and restore.
    cameraState = { ...cameraState, contentScale: 0.75, contentX: 10, contentY: 20 }
    containerCalls.length = 0
    notifyCameraChangedCalls.length = 0
    hoverCalls.length = 0
    flushCount = 0
    assert.equal(host.restoreCameraSnapshot(snapshot), true)
    assert.deepEqual(containerCalls, [
      ['flushAutoSizer'],
      ['setContentScale', 1.5, true],
      ['setContentX', 120, true],
      ['setContentY', -45, true],
    ])
    assert.equal(notifyCameraChangedCalls.length, 1)
    assert.deepEqual(hoverCalls, [{ x: 2, y: 3 }])

    // Reject restore when board transformId changed (e.g. rotated/flipped) without flushing.
    transformId = 1
    containerCalls.length = 0
    notifyCameraChangedCalls.length = 0
    hoverCalls.length = 0
    flushCount = 0
    assert.equal(host.restoreCameraSnapshot(snapshot), false)
    assert.equal(flushCount, 0)
    assert.deepEqual(containerCalls, [])
    assert.equal(notifyCameraChangedCalls.length, 0)
    assert.deepEqual(hoverCalls, [])
    transformId = 0

    // Reject restore when fieldContainer is missing without flushing.
    const savedContainer = fieldContainer
    fieldContainer = null
    flushCount = 0
    assert.equal(host.restoreCameraSnapshot(snapshot), false)
    assert.equal(flushCount, 0)
    fieldContainer = savedContainer

    // Reject restore after switching war or unmounting without flushing.
    store.setActiveWar({ kind: 'SinglePlayerWar', war: warB })
    await flushAsync()
    flushCount = 0
    assert.equal(host.restoreCameraSnapshot(snapshot), false)
    assert.equal(flushCount, 0)
    store.clearActiveWar()
    flushCount = 0
    assert.equal(host.restoreCameraSnapshot(snapshot), false)
    assert.equal(flushCount, 0)
  } finally {
    uninstall()
    host.resetForTest()
    store.reset()
  }
})

test('BoardHost.restoreCameraSnapshot flushes stale legacyScaled container bounds before revising camera on desktop and mobile', async () => {
  const cases = [
    {
      name: 'desktop 1280x720 minZoom (stale 960x540 -> 1280x720)',
      targetBounds: { width: 1280, height: 720, left: 200, right: 200, top: 160, bottom: 27 },
      staleBounds: { width: 960, height: 540, left: 200, right: 200, top: 160, bottom: 27 },
      contentWidth: 480,
      contentHeight: 360,
      savedCamera: { contentScale: 1.4805555555555556, contentX: 284.66666666666663, contentY: 160 },
      expectedScale: 1.4805555555555556,
      expectedX: 284.66666666666663,
      expectedY: 160,
    },
    {
      name: 'mobile 390x844 minZoom (stale 960x2078 -> 390x844)',
      targetBounds: { width: 390, height: 844, left: 97, right: 97, top: 120, bottom: 20 },
      staleBounds: { width: 960, height: 2078, left: 97, right: 97, top: 120, bottom: 20 },
      contentWidth: 480,
      contentHeight: 360,
      savedCamera: { contentScale: 196 / 480, contentX: 97, contentY: 398.5 },
      expectedScale: 196 / 480,
      expectedX: 97,
      expectedY: 398.5,
    },
    {
      name: 'viewport 0.5x fitScale zoom-out restore',
      targetBounds: { width: 960, height: 540, left: 100, right: 100, top: 60, bottom: 60 },
      staleBounds: { width: 960, height: 540, left: 100, right: 100, top: 60, bottom: 60 },
      contentWidth: 480,
      contentHeight: 360,
      minScaleFactor: 0.5,
      savedCamera: { contentScale: (760 / 480) > (420 / 360) ? (420 / 360) * 0.5 : (760 / 480) * 0.5, contentX: 340, contentY: 165 },
      expectedScale: (420 / 360) * 0.5,
      expectedX: 100 + (760 - 480 * (420 / 360) * 0.5) / 2,
      expectedY: 60 + (420 - 360 * (420 / 360) * 0.5) / 2,
    },
  ]

  for (const tc of cases) {
    const env = createIsolatedBoardHost()
    const { host, store } = env
    const uninstall = host.install()

    let bounds = { ...tc.targetBounds }
    let scale = tc.savedCamera.contentScale
    let x = tc.savedCamera.contentX
    let y = tc.savedCamera.contentY

    const calcMinScale = () => {
      const bw = bounds.width - bounds.left - bounds.right
      const bh = bounds.height - bounds.top - bounds.bottom
      return Math.min(bw / tc.contentWidth, bh / tc.contentHeight) * (tc.minScaleFactor ?? 1)
    }
    const clampAxis = (val, contentLen, start, end, total) => {
      const bw = total - start - end
      const scaled = contentLen * scale
      if (scaled <= bw) {
        return start + (bw - scaled) / 2
      }
      const minV = start - (scaled - bw)
      const maxV = start
      return Math.min(maxV, Math.max(minV, val))
    }

    const fieldContainer = {
      getContentX: () => x,
      getContentY: () => y,
      getContentScale: () => scale,
      getContentsContainerLocalToGlobal: pt => ({ x: pt.x, y: pt.y }),
      getContentsContainerGlobalToLocal: pt => ({ x: pt.x, y: pt.y }),
      setContentScale(nextScale, needRevise) {
        scale = nextScale
        if (needRevise) {
          scale = Math.max(scale, calcMinScale())
          x = clampAxis(x, tc.contentWidth, bounds.left, bounds.right, bounds.width)
          y = clampAxis(y, tc.contentHeight, bounds.top, bounds.bottom, bounds.height)
        }
      },
      setContentX(nextX, needRevise) {
        x = needRevise ? clampAxis(nextX, tc.contentWidth, bounds.left, bounds.right, bounds.width) : nextX
      },
      setContentY(nextY, needRevise) {
        y = needRevise ? clampAxis(nextY, tc.contentHeight, bounds.top, bounds.bottom, bounds.height) : nextY
      },
    }

    const war = {
      name: tc.name,
      view: {
        setLegacyPersistentTextVisible() {},
        setSafeAreaPadding() {},
        getEffectivePadding: () => ({ left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom }),
        getBoardViewTransformId: () => 0,
        getCameraState: () => ({
          contentX: x,
          contentY: y,
          contentScale: scale,
          transformId: 0,
          gridWidth: 24,
          gridHeight: 24,
          stageWidth: tc.targetBounds.width,
          stageHeight: tc.targetBounds.height,
        }),
        getFieldContainer: () => fieldContainer,
      },
      getView() { return this.view },
      getTileMap: () => ({ getMapSize: () => ({ getWidth: () => 20, getHeight: () => 15 }) }),
    }

    host.setRuntimeAdapterForTest({
      animateFadeIn: () => {},
      cancelFadeIn: () => {},
      flushAutoSizer: () => {
        bounds = { ...tc.targetBounds }
      },
    })

    try {
      store.setActiveWar({ kind: 'SinglePlayerWar', war })
      await flushAsync()
      const snapshot = host.captureCameraSnapshot()
      assert.ok(snapshot != null, tc.name)

      // Simulate legacyScaled modal resize & stale container bounds right after switching back to viewport.
      bounds = { ...tc.staleBounds }
      scale = calcMinScale()
      x = 150
      y = 120

      assert.equal(host.restoreCameraSnapshot(snapshot), true, tc.name)
      assert.ok(Math.abs(scale - tc.expectedScale) <= 1e-6, `${tc.name}: expected scale ${tc.expectedScale}, got ${scale}`)
      assert.ok(Math.abs(x - tc.expectedX) <= 1e-6, `${tc.name}: expected x ${tc.expectedX}, got ${x}`)
      assert.ok(Math.abs(y - tc.expectedY) <= 1e-6, `${tc.name}: expected y ${tc.expectedY}, got ${y}`)
    } finally {
      uninstall()
      host.resetForTest()
      store.reset()
    }
  }
})
