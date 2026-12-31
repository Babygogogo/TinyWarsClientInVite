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

async function flushAsync() {
  await Promise.resolve()
  await new Promise(resolve => setImmediate(resolve))
}

function createFakeDocument() {
  const listeners = new Map()
  return {
    addEventListener(type, fn) {
      let list = listeners.get(type)
      if (!list) {
        list = []
        listeners.set(type, list)
      }
      list.push(fn)
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type)
      if (!list) return
      const idx = list.indexOf(fn)
      if (idx >= 0) list.splice(idx, 1)
    },
    dispatch(type, event) {
      for (const fn of (listeners.get(type) ?? []).slice()) {
        fn(event)
      }
    },
  }
}

function createFakeWindow() {
  const listeners = new Map()
  return {
    addEventListener(type, fn) {
      let list = listeners.get(type)
      if (!list) {
        list = []
        listeners.set(type, list)
      }
      list.push(fn)
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type)
      if (!list) return
      const idx = list.indexOf(fn)
      if (idx >= 0) list.splice(idx, 1)
    },
    dispatch(type, event) {
      for (const fn of (listeners.get(type) ?? []).slice()) {
        fn(event)
      }
    },
  }
}

function createKeyEvent(key, extra = {}) {
  return {
    key,
    isComposing: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    target: null,
    preventDefault() {},
    ...extra,
  }
}

function isForbiddenNamespace(name) {
  return name.startsWith('Egret_')
    || name.startsWith('Stages_')
    || name.startsWith('Ui_')
    || name.startsWith('GamePanels_')
    || name === 'FloatText'
    || name === 'ResManager'
    || name.includes('_View_')
    || name.includes('_Views_')
}

function createFakeGridIndexClass() {
  return class GridIndex {
    constructor(x, y) {
      this._x = x
      this._y = y
    }
    getX() { return this._x }
    getY() { return this._y }
    checkIsEqual(other) {
      return (this._x === other.getX()) && (this._y === other.getY())
    }
  }
}

function createFakeMapSizeClass() {
  return class MapSize {
    constructor(width, height) {
      this._width = width
      this._height = height
    }
    getWidth() { return this._width }
    getHeight() { return this._height }
    clone() { return new MapSize(this._width, this._height) }
  }
}

function createIsolatedEnv() {
  const doc = createFakeDocument()
  const win = createFakeWindow()
  const toasts = []
  const toastLangs = []
  const confirms = []
  const sfxCalls = []
  const idleCalls = []
  const endTurnCalls = []
  const saveCalls = []
  const replayCalls = []
  const zoomCalls = []
  const tappedEvents = []
  const draggedEvents = []
  const warnCalls = []
  let now = 10_000
  let warBackHandler = null
  let mapPreviewOpen = false
  let stageRectForGrid = () => ({ x: 100, y: 200, width: 40, height: 60 })
  let saveImpl = async mode => {
    saveCalls.push(mode)
    return true
  }
  let replayAsyncImpl = async (name, war) => {
    replayCalls.push([name, war])
    return true
  }

  const StateId = {
    Idle: 0,
    ExecutingAction: 1,
    ChoosingUnitMovePath: 2,
  }

  const DrawerMode = {
    Preview: 0,
    DrawTileBase: 1,
    DrawUnit: 2,
  }

  const KeyCode = {
    A: 1, D: 2, E: 3, I: 4, J: 5, K: 6, Q: 7, S: 8, U: 9, W: 10, Y: 11,
    Num1: 21, Num2: 22, Num3: 23,
    Alt: 30, Shift: 31, Control: 32, Enter: 33, Escape: 34, Whitespace: 35,
  }

  const ShortSfxCode = {
    ButtonNeutral01: 101,
    ButtonCancel01: 102,
    ButtonForbidden01: 103,
    CursorConfirm01: 104,
  }

  const TextType = {
    A0034: 10034,
    A0421: 10421,
    B0036: 20036,
  }

  const BoardViewTransformId = {
    Identity: 0,
    Rotate90: 1,
    Rotate180: 2,
    Rotate270: 3,
    FlipH: 4,
    FlipV: 5,
    Transpose: 6,
    AntiTranspose: 7,
  }

  const SymmetryTypeId = {
    None: -1,
    UpToDown: 0,
    UpRightToDownLeft: 1,
    LeftToRight: 2,
    UpLeftToDownRight: 3,
    Rotation: 4,
  }

  const GridIndex = createFakeGridIndexClass()
  const MapSize = createFakeMapSizeClass()

  const rawInternal = {
    ActionPlanners_Constants: { StateId },
    ActionPlanners_States_Idle: {
      Idle: {
        getInstance: () => ({
          apply: planner => { idleCalls.push(planner) },
        }),
      },
    },
    ActionPlanners_States_RequestingPlayerEndTurn: {
      RequestingPlayerEndTurn: {
        getInstance: () => ({
          doApplyOnChooseAction: planner => { endTurnCalls.push(planner) },
        }),
      },
    },
    AppSessions_NavigationBackController: {
      setWarBackHandler: handler => {
        warBackHandler = handler
        return () => {
          if (warBackHandler === handler) warBackHandler = null
        }
      },
    },
    AppSessions_WarSessionController: {
      saveActiveMapEditorMap: mode => saveImpl(mode),
      replayRewindAction: war => replayAsyncImpl('rewindAction', war),
      replayRewindTurn: war => replayAsyncImpl('rewindTurn', war),
      replayRewindBegin: war => replayAsyncImpl('rewindBegin', war),
      replayForwardAction: war => replayAsyncImpl('forwardAction', war),
      replayForwardTurn: war => replayAsyncImpl('forwardTurn', war),
      replayForwardEnd: war => replayAsyncImpl('forwardEnd', war),
      replayTogglePlayPause: war => { replayCalls.push(['togglePlayPause', war]) },
      replayPlaySingleAction: war => {
        replayCalls.push(['playSingleAction', war])
        return true
      },
    },
    AuxiliaryTypes_GridIndex: { GridIndex },
    AuxiliaryTypes_MapSize: { MapSize },
    Geometries_Constants: { BoardViewTransformId, SymmetryTypeId },
    HalfwayReplayWar_Model_HrwWar: { HrwWar: class HrwWar {} },
    Keyboard_KbTypes: { KeyCode },
    Lang_TextType: { TextType },
    Lang_Utils: { getText: code => `text:${code}` },
    LocalData_Storage: {},
    Logger: { warn: (...args) => { warnCalls.push(args) } },
    MapEditors_Constants: { DrawerMode },
    MultiPlayerWar_Model_MpwWar: { MpwWar: class MpwWar {} },
    Numbers_Utils: {
      getValueInRange: ({ minValue, maxValue, rawValue }) => Math.min(maxValue, Math.max(minValue, rawValue)),
    },
    ReplayWar_Model_RwWar: { RwWar: class RwWar {} },
    SinglePlayerWars_War: { War: class War {} },
    Sounds_Constants: { ShortSfxCode },
    Sounds_SoundPlayer: { playShortSfx: code => { sfxCalls.push(code) } },
    TileBases_Utils: {},
    TileDecorations_Utils: {},
    TileObjects_Utils: {},
    UiBridges_BoardCameraBridge: {
      gridToStageRect: gridIndex => stageRectForGrid(gridIndex),
      zoomAtStagePoint: (stageX, stageY, isZoomIn) => { zoomCalls.push({ stageX, stageY, isZoomIn }) },
    },
    UiBridges_MapPreviewBridge: {
      getSnapshot: () => ({ isOpen: mapPreviewOpen }),
    },
    Users_Model: {},
  }

  const guardedInternal = new Proxy(rawInternal, {
    get(target, prop) {
      if (typeof prop === 'string' && isForbiddenNamespace(prop)) {
        throw new Error(`WarInputController accessed forbidden namespace: ${prop}`)
      }
      return target[prop]
    },
  })

  for (const [exportName, file] of [
    ['AuxiliaryTypes_ExternalStore', 'auxiliaryTypes/ExternalStore.ts'],
    ['AppSessions_ActiveWarStore', 'appSessions/ActiveWarStore.ts'],
    ['Notifications_Dispatcher', 'notifications/Dispatcher.ts'],
    ['UiBridges_AppUiBridge', 'uiBridges/AppUiBridge.ts'],
    ['Keyboard_KbManager', 'keyboard/KbManager.ts'],
    ['Geometries_Utils_BoardViewTransform', 'geometries/utils/BoardViewTransform.ts'],
    ['AppSessions_WarInputController', 'appSessions/WarInputController.ts'],
  ]) {
    const compiled = ts.transpileModule(
      readFileSync(path.join(srcDir, file), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const ctx = {
      console,
      document: doc,
      window: win,
      exports: {},
      require(specifier) {
        assert.match(specifier, /\/internal(?:\.ts)?$/)
        return guardedInternal
      },
    }
    vm.runInNewContext(compiled, ctx)
    rawInternal[exportName] = ctx.exports
  }

  rawInternal.Keyboard_KbManager.init()
  rawInternal.UiBridges_AppUiBridge.setHandler({
    showToast: text => { toasts.push(text) },
    showToastLang: textType => { toastLangs.push(textType) },
    showConfirm: options => { confirms.push(options) },
  })
  rawInternal.Notifications_Dispatcher.addEventListener('BwCursorTapped', data => {
    tappedEvents.push([data.current.getX(), data.current.getY(), data.tappedOn.getX(), data.tappedOn.getY()])
  })
  rawInternal.Notifications_Dispatcher.addEventListener('BwCursorDragged', data => {
    draggedEvents.push([data.current.getX(), data.current.getY(), data.draggedTo.getX(), data.draggedTo.getY()])
  })

  rawInternal.AppSessions_WarInputController.setRuntimeAdapterForTest({
    getNow: () => now,
  })

  return {
    doc,
    win,
    toasts,
    toastLangs,
    confirms,
    sfxCalls,
    idleCalls,
    endTurnCalls,
    saveCalls,
    replayCalls,
    zoomCalls,
    tappedEvents,
    draggedEvents,
    warnCalls,
    StateId,
    DrawerMode,
    KeyCode,
    ShortSfxCode,
    TextType,
    BoardViewTransformId,
    GridIndex,
    MapSize,
    getNow: () => now,
    setNow: value => { now = value },
    setMapPreviewOpen: value => { mapPreviewOpen = value },
    setStageRectForGrid: fn => { stageRectForGrid = fn },
    setSaveImpl: fn => { saveImpl = fn },
    setReplayAsyncImpl: fn => { replayAsyncImpl = fn },
    invokeWarBack: source => warBackHandler ? warBackHandler(source) : 'no-handler',
    hasWarBackHandler: () => warBackHandler != null,
    activeWarStore: rawInternal.AppSessions_ActiveWarStore,
    dispatcher: rawInternal.Notifications_Dispatcher,
    kbManager: rawInternal.Keyboard_KbManager,
    bvt: rawInternal.Geometries_Utils_BoardViewTransform,
    controller: rawInternal.AppSessions_WarInputController,
  }
}

function createFakeWar(env, {
  isRunning = true,
  isEnded = false,
  isExecuting = false,
  stateId = env.StateId.Idle,
  isRequesting = false,
  hasPlanner = true,
  hasCursor = true,
  cursorX = 2,
  cursorY = 1,
  mapWidth = 5,
  mapHeight = 4,
  transformId = env.BoardViewTransformId.Identity,
  userId = 1,
  playerIndexLoggedIn = 1,
  playerIndexInTurn = 1,
  idleBuilding = null,
  idleUnit = null,
  needVote = false,
  drawerMode = env.DrawerMode.Preview,
} = {}) {
  const calls = []
  const cursor = {
    gridIndex: new env.GridIndex(cursorX, cursorY),
    getGridIndex() { return this.gridIndex },
    setGridIndex(g) {
      this.gridIndex = g
      calls.push(['cursor.setGridIndex', g.getX(), g.getY()])
    },
    updateView() { calls.push(['cursor.updateView']) },
  }
  const planner = {
    stateId,
    isRequesting,
    getStateId() { return this.stateId },
    checkIsStateRequesting() { return this.isRequesting },
    cancelCurrentState() { calls.push(['planner.cancelCurrentState']) },
  }
  const drawer = {
    mode: drawerMode,
    getMode() { return this.mode },
    setModePreview() {
      this.mode = env.DrawerMode.Preview
      calls.push(['drawer.setModePreview'])
    },
  }
  const view = {
    transformId,
    getBoardViewTransformId() { return this.transformId },
    tweenGridToCentralArea(g) { calls.push(['view.tweenGridToCentralArea', g.getX(), g.getY()]) },
  }
  const gve = {
    showEffectAiming(g, timeMs) { calls.push(['gve.showEffectAiming', g.getX(), g.getY(), timeMs]) },
  }
  const mapSize = new env.MapSize(mapWidth, mapHeight)

  return {
    calls,
    isRunning,
    isEnded,
    isExecuting,
    hasPlanner,
    hasCursor,
    cursor,
    planner,
    drawer,
    view,
    userId,
    playerIndexLoggedIn,
    playerIndexInTurn,
    idleBuilding,
    idleUnit,
    needVote,
    getIsRunning() { return this.isRunning },
    getIsEnded() { return this.isEnded },
    getIsExecutingAction() { return this.isExecuting },
    getCursor() { return this.hasCursor ? this.cursor : undefined },
    getActionPlanner() { return this.hasPlanner ? this.planner : undefined },
    getDrawer() { return this.drawer },
    getView() { return this.view },
    getGridVisualEffect() { return gve },
    getTileMap: () => ({ getMapSize: () => mapSize }),
    getPlayerInTurn() { return { getUserId: () => this.userId } },
    getPlayerIndexLoggedIn() { return this.playerIndexLoggedIn },
    getPlayerIndexInTurn() { return this.playerIndexInTurn },
    getIdleBuildingGridIndex() { return this.idleBuilding },
    getIdleUnitGridIndex() { return this.idleUnit },
    getDrawVoteManager() { return { checkNeedVoteBeforeEndTurn: () => this.needVote } },
    getHintForEndTurn: () => 'end-turn-hint',
  }
}

test('install() is idempotent, picks up pre-existing active war, registers warBackHandler, and cleans up on uninstall/reset', () => {
  const env = createIsolatedEnv()
  const war = createFakeWar(env)
  env.activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war })

  const uninstall1 = env.controller.install()
  const uninstall2 = env.controller.install()
  assert.equal(uninstall1, uninstall2)
  assert.equal(env.controller.isInstalled(), true)
  assert.equal(env.controller.getActiveWar(), war)
  assert.equal(env.hasWarBackHandler(), true)

  env.win.dispatch('keydown', createKeyEvent('j'))
  env.win.dispatch('keyup', createKeyEvent('j'))
  assert.deepEqual(env.tappedEvents, [[2, 1, 2, 1]])

  uninstall1()
  uninstall1()
  assert.equal(env.controller.isInstalled(), false)
  assert.equal(env.controller.getActiveWar(), null)
  assert.equal(env.hasWarBackHandler(), false)

  env.win.dispatch('keydown', createKeyEvent('j'))
  env.win.dispatch('keyup', createKeyEvent('j'))
  assert.equal(env.tappedEvents.length, 1)

  env.controller.resetForTest()
  env.activeWarStore.reset()
})

test('_onWarBack enforces full truth table across war kinds, states, and back sources', () => {
  const env = createIsolatedEnv()
  env.controller.install()
  const sources = ['escape', 'browserPopState', 'apkBack', 'ui']

  // No active war
  for (const src of sources) {
    assert.equal(env.invokeWarBack(src), 'none')
  }

  // Ordinary / replay wars
  for (const kind of ['MultiPlayerWar', 'SinglePlayerWar', 'ReplayWar', 'HalfwayReplayWar']) {
    const war = createFakeWar(env, { stateId: env.StateId.ChoosingUnitMovePath })
    env.activeWarStore.setActiveWar({ kind, war })

    // Not running / ended -> none
    war.isRunning = false
    for (const src of sources) {
      assert.equal(env.invokeWarBack(src), 'none')
    }
    war.isRunning = true
    war.isEnded = true
    for (const src of sources) {
      assert.equal(env.invokeWarBack(src), 'none')
    }
    war.isEnded = false

    // Missing actionPlanner -> none
    war.hasPlanner = false
    for (const src of sources) {
      assert.equal(env.invokeWarBack(src), 'none')
    }
    war.hasPlanner = true

    // Executing / requesting -> escape blocked, others none
    war.isExecuting = true
    assert.equal(env.invokeWarBack('escape'), 'blocked')
    assert.equal(env.invokeWarBack('browserPopState'), 'none')
    assert.equal(env.invokeWarBack('apkBack'), 'none')
    assert.equal(env.invokeWarBack('ui'), 'none')
    war.isExecuting = false

    war.planner.isRequesting = true
    assert.equal(env.invokeWarBack('escape'), 'blocked')
    assert.equal(env.invokeWarBack('browserPopState'), 'none')
    assert.equal(env.invokeWarBack('apkBack'), 'none')
    assert.equal(env.invokeWarBack('ui'), 'none')
    war.planner.isRequesting = false

    // Non-Idle -> cancels current state and returns consumed
    for (const src of sources) {
      war.calls.length = 0
      assert.equal(env.invokeWarBack(src), 'consumed')
      assert.deepEqual(war.calls, [['planner.cancelCurrentState']])
    }

    // Idle -> none
    war.planner.stateId = env.StateId.Idle
    war.calls.length = 0
    for (const src of sources) {
      assert.equal(env.invokeWarBack(src), 'none')
    }
    assert.deepEqual(war.calls, [])
  }

  // MapEditorWar
  const editorWar = createFakeWar(env, { drawerMode: env.DrawerMode.DrawTileBase })
  env.activeWarStore.setActiveWar({ kind: 'MapEditorWar', war: editorWar })
  for (const src of sources) {
    editorWar.drawer.mode = env.DrawerMode.DrawUnit
    editorWar.calls.length = 0
    env.sfxCalls.length = 0
    assert.equal(env.invokeWarBack(src), 'consumed')
    assert.equal(editorWar.drawer.mode, env.DrawerMode.Preview)
    assert.deepEqual(editorWar.calls, [['drawer.setModePreview']])
    assert.deepEqual(env.sfxCalls, [env.ShortSfxCode.ButtonCancel01])
  }

  // MapEditorWar in Preview -> none
  for (const src of sources) {
    assert.equal(env.invokeWarBack(src), 'none')
  }

  // MapEditorWar ended -> none even if drawer is not Preview
  editorWar.drawer.mode = env.DrawerMode.DrawTileBase
  editorWar.isEnded = true
  for (const src of sources) {
    assert.equal(env.invokeWarBack(src), 'none')
  }

  env.controller.resetForTest()
  env.activeWarStore.reset()
})

test('keyboard handles J/Enter/K, does not handle Escape, and ignores busy/stopped wars', () => {
  const env = createIsolatedEnv()
  const war = createFakeWar(env, { cursorX: 3, cursorY: 2 })
  env.activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war })
  env.controller.install()

  env.win.dispatch('keydown', createKeyEvent('j'))
  env.win.dispatch('keyup', createKeyEvent('j'))
  env.win.dispatch('keydown', createKeyEvent('Enter'))
  env.win.dispatch('keyup', createKeyEvent('Enter'))
  env.win.dispatch('keydown', createKeyEvent('k'))
  env.win.dispatch('keyup', createKeyEvent('k'))
  assert.deepEqual(env.tappedEvents, [
    [3, 2, 3, 2],
    [3, 2, 3, 2],
  ])
  assert.deepEqual(war.calls, [['planner.cancelCurrentState']])

  // Escape must NOT be handled by _onKeyboard (single-track via NavigationBackController)
  let escapeHandled = null
  const removeSpy = env.kbManager.addListener(data => {
    escapeHandled = data.isHandled
  }, null, -10)
  env.win.dispatch('keydown', createKeyEvent('Escape'))
  env.win.dispatch('keyup', createKeyEvent('Escape'))
  removeSpy()
  assert.equal(escapeHandled, false)

  // Busy / stopped / ended / missing cursor/planner skip board keys
  for (const mutate of [
    w => { w.isExecuting = true },
    w => { w.planner.isRequesting = true },
    w => { w.isRunning = false },
    w => { w.isEnded = true },
    w => { w.hasCursor = false },
    w => { w.hasPlanner = false },
  ]) {
    const busyWar = createFakeWar(env)
    mutate(busyWar)
    env.activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war: busyWar })
    env.tappedEvents.length = 0
    env.win.dispatch('keydown', createKeyEvent('j'))
    env.win.dispatch('keyup', createKeyEvent('j'))
    assert.deepEqual(env.tappedEvents, [])
  }

  env.controller.resetForTest()
  env.activeWarStore.reset()
})

test('Ctrl+S triggers manual save only in MapEditorWar with 500ms debounce, 10s cooldown, and rejection logging', async () => {
  const env = createIsolatedEnv()
  env.controller.install()

  // Ignored in SinglePlayerWar
  const spwWar = createFakeWar(env)
  env.activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war: spwWar })
  env.setNow(100)
  env.win.dispatch('keydown', createKeyEvent('Control'))
  env.win.dispatch('keydown', createKeyEvent('s', { ctrlKey: true }))
  env.win.dispatch('keyup', createKeyEvent('s'))
  env.win.dispatch('keyup', createKeyEvent('Control'))
  await flushAsync()
  assert.deepEqual(env.saveCalls, [])

  // Active MapEditorWar: first Ctrl+S works even at small timestamp (100ms)
  const editorWar = createFakeWar(env)
  env.activeWarStore.setActiveWar({ kind: 'MapEditorWar', war: editorWar })
  env.win.dispatch('keydown', createKeyEvent('Control'))
  env.win.dispatch('keydown', createKeyEvent('s', { ctrlKey: true }))
  env.win.dispatch('keyup', createKeyEvent('s'))
  await flushAsync()
  assert.deepEqual(env.saveCalls, ['manual'])

  // Within 500ms -> debounced silently
  env.setNow(400)
  env.win.dispatch('keydown', createKeyEvent('s', { ctrlKey: true }))
  env.win.dispatch('keyup', createKeyEvent('s'))
  await flushAsync()
  assert.deepEqual(env.saveCalls, ['manual'])
  assert.deepEqual(env.toastLangs, [])

  // Between 500ms and 10_000ms -> A0421 cooldown toast
  env.setNow(1000)
  env.win.dispatch('keydown', createKeyEvent('s', { ctrlKey: true }))
  env.win.dispatch('keyup', createKeyEvent('s'))
  await flushAsync()
  assert.deepEqual(env.saveCalls, ['manual'])
  assert.deepEqual(env.toastLangs, [env.TextType.A0421])

  // Holding Ctrl+S with key repeat must NOT move cursor down (WASD S)
  env.draggedEvents.length = 0
  env.win.dispatch('keydown', createKeyEvent('s', { ctrlKey: true }))
  env.win.dispatch('keydown', createKeyEvent('s', { ctrlKey: true, repeat: true }))
  env.win.dispatch('keyup', createKeyEvent('s'))
  env.win.dispatch('keyup', createKeyEvent('Control'))
  assert.deepEqual(env.draggedEvents, [])

  // After 10_000ms -> triggers manual save and catches rejection via Logger.warn
  const boom = new Error('manual save boom')
  env.setSaveImpl(async () => { throw boom })
  env.setNow(11_000)
  env.win.dispatch('keydown', createKeyEvent('Control'))
  env.win.dispatch('keydown', createKeyEvent('s', { ctrlKey: true }))
  env.win.dispatch('keyup', createKeyEvent('s'))
  env.win.dispatch('keyup', createKeyEvent('Control'))
  await flushAsync()
  assert.equal(env.warnCalls.length, 1)
  assert.equal(env.warnCalls[0][0], 'WarInputController manual save failed.')
  assert.equal(env.warnCalls[0][1], boom)

  env.controller.resetForTest()
  env.activeWarStore.reset()
})

test('I/U/Y enforce SPW/MPW turn permissions, focus idle grids, and handle draw vote vs end-turn confirm', () => {
  const env = createIsolatedEnv()
  env.controller.install()

  // SPW unauthorized (AI turn: userId == null)
  const spwWar = createFakeWar(env, { userId: null })
  env.activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war: spwWar })
  for (const key of ['i', 'u', 'y']) {
    env.win.dispatch('keydown', createKeyEvent(key))
    env.win.dispatch('keyup', createKeyEvent(key))
  }
  assert.deepEqual(env.sfxCalls, [
    env.ShortSfxCode.ButtonForbidden01,
    env.ShortSfxCode.ButtonForbidden01,
    env.ShortSfxCode.ButtonForbidden01,
  ])
  assert.equal(env.idleCalls.length, 0)
  assert.equal(env.confirms.length, 0)

  // SPW authorized with no idle targets
  env.sfxCalls.length = 0
  spwWar.userId = 10
  env.win.dispatch('keydown', createKeyEvent('i'))
  env.win.dispatch('keyup', createKeyEvent('i'))
  env.win.dispatch('keydown', createKeyEvent('u'))
  env.win.dispatch('keyup', createKeyEvent('u'))
  assert.equal(env.idleCalls.length, 2)
  assert.deepEqual(env.sfxCalls, [
    env.ShortSfxCode.ButtonForbidden01,
    env.ShortSfxCode.ButtonForbidden01,
  ])

  // MPW authorized with idle building and idle unit
  const mpwWar = createFakeWar(env, {
    playerIndexLoggedIn: 2,
    playerIndexInTurn: 2,
    idleBuilding: new env.GridIndex(4, 2),
    idleUnit: new env.GridIndex(1, 3),
  })
  env.activeWarStore.setActiveWar({ kind: 'MultiPlayerWar', war: mpwWar })
  env.sfxCalls.length = 0
  env.win.dispatch('keydown', createKeyEvent('i'))
  env.win.dispatch('keyup', createKeyEvent('i'))
  assert.deepEqual(mpwWar.calls, [
    ['cursor.setGridIndex', 4, 2],
    ['cursor.updateView'],
    ['view.tweenGridToCentralArea', 4, 2],
    ['gve.showEffectAiming', 4, 2, 800],
  ])
  mpwWar.calls.length = 0
  env.win.dispatch('keydown', createKeyEvent('u'))
  env.win.dispatch('keyup', createKeyEvent('u'))
  assert.deepEqual(mpwWar.calls, [
    ['cursor.setGridIndex', 1, 3],
    ['cursor.updateView'],
    ['view.tweenGridToCentralArea', 1, 3],
    ['gve.showEffectAiming', 1, 3, 800],
  ])
  assert.deepEqual(env.sfxCalls, [
    env.ShortSfxCode.ButtonNeutral01,
    env.ShortSfxCode.ButtonNeutral01,
  ])

  // Y blocked by required draw vote
  mpwWar.needVote = true
  env.sfxCalls.length = 0
  env.win.dispatch('keydown', createKeyEvent('y'))
  env.win.dispatch('keyup', createKeyEvent('y'))
  assert.deepEqual(env.toasts, [`text:${env.TextType.A0034}`])
  assert.deepEqual(env.sfxCalls, [env.ShortSfxCode.ButtonForbidden01])
  assert.equal(env.confirms.length, 0)

  // Y opens confirm dialog and callback calls applyRequestingPlayerEndTurn
  mpwWar.needVote = false
  env.sfxCalls.length = 0
  env.win.dispatch('keydown', createKeyEvent('y'))
  env.win.dispatch('keyup', createKeyEvent('y'))
  assert.equal(env.confirms.length, 1)
  assert.equal(env.confirms[0].getTitle(), `text:${env.TextType.B0036}`)
  assert.equal(env.confirms[0].getContent(), 'end-turn-hint')
  assert.deepEqual(env.sfxCalls, [env.ShortSfxCode.CursorConfirm01])
  env.confirms[0].callback()
  assert.deepEqual(env.endTurnCalls, [mpwWar.planner])

  // MPW unauthorized turn
  mpwWar.playerIndexInTurn = 1
  env.sfxCalls.length = 0
  env.win.dispatch('keydown', createKeyEvent('y'))
  env.win.dispatch('keyup', createKeyEvent('y'))
  assert.deepEqual(env.sfxCalls, [env.ShortSfxCode.ButtonForbidden01])
  assert.equal(env.confirms.length, 1)

  env.controller.resetForTest()
  env.activeWarStore.reset()
})

test('Q/E zoom around cursor stage center via BoardCameraBridge and ignore dual press or null rect', () => {
  const env = createIsolatedEnv()
  const war = createFakeWar(env, { cursorX: 2, cursorY: 1 })
  env.activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war })
  env.controller.install()

  env.win.dispatch('keydown', createKeyEvent('q'))
  env.win.dispatch('keyup', createKeyEvent('q'))
  env.win.dispatch('keydown', createKeyEvent('e'))
  env.win.dispatch('keyup', createKeyEvent('e'))
  assert.deepEqual(env.zoomCalls, [
    { stageX: 120, stageY: 230, isZoomIn: false },
    { stageX: 120, stageY: 230, isZoomIn: true },
  ])

  // Pressing Q and E simultaneously is ignored (first press of Q zooms out once; pressing E while Q held does not zoom; releasing E while Q still held zooms out again)
  env.zoomCalls.length = 0
  env.win.dispatch('keydown', createKeyEvent('q'))
  assert.equal(env.zoomCalls.length, 1)
  env.win.dispatch('keydown', createKeyEvent('e'))
  assert.equal(env.zoomCalls.length, 1)
  env.win.dispatch('keyup', createKeyEvent('e'))
  assert.equal(env.zoomCalls.length, 2)
  env.win.dispatch('keyup', createKeyEvent('q'))
  assert.equal(env.zoomCalls.length, 2)

  // Null rect is safely ignored
  env.setStageRectForGrid(() => null)
  env.win.dispatch('keydown', createKeyEvent('e'))
  env.win.dispatch('keyup', createKeyEvent('e'))
  assert.equal(env.zoomCalls.length, 2)

  env.controller.resetForTest()
  env.activeWarStore.reset()
})

test('WASD maps visual directions across all 8 BoardViewTransformIds and enforces 300ms/80ms repeat throttle', () => {
  const env = createIsolatedEnv()
  env.controller.install()

  const mapWidth = 5
  const mapHeight = 4
  const mapSize = new env.MapSize(mapWidth, mapHeight)
  const start = new env.GridIndex(2, 1)
  const visualDeltas = [
    ['a', -1, 0],
    ['d', 1, 0],
    ['w', 0, -1],
    ['s', 0, 1],
  ]

  for (let transformId = 0; transformId <= 7; ++transformId) {
    const war = createFakeWar(env, {
      cursorX: start.getX(),
      cursorY: start.getY(),
      mapWidth,
      mapHeight,
      transformId,
    })
    env.activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war })

    for (const [key, dx, dy] of visualDeltas) {
      env.draggedEvents.length = 0
      const visualStart = env.bvt.getVisualGridIndex(start, mapSize, transformId)
      const expectedLogical = env.bvt.getLogicalGridIndex(
        new env.GridIndex(visualStart.getX() + dx, visualStart.getY() + dy),
        mapSize,
        transformId,
      )
      env.win.dispatch('keydown', createKeyEvent(key))
      env.win.dispatch('keyup', createKeyEvent(key))
      assert.deepEqual(
        env.draggedEvents,
        [[start.getX(), start.getY(), expectedLogical.getX(), expectedLogical.getY()]],
        `transformId=${transformId} key=${key}`,
      )
    }
  }

  // Repeat throttle: initial press at 1000, hold repeat at 1200 (blocked), 1350 (allowed), 1400 (blocked), 1450 (allowed)
  const war = createFakeWar(env, { cursorX: 2, cursorY: 1 })
  env.activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war })
  env.draggedEvents.length = 0
  env.setNow(1000)
  env.win.dispatch('keydown', createKeyEvent('d'))
  assert.equal(env.draggedEvents.length, 1)

  env.setNow(1200)
  env.win.dispatch('keydown', createKeyEvent('d', { repeat: true }))
  assert.equal(env.draggedEvents.length, 1)

  env.setNow(1350)
  env.win.dispatch('keydown', createKeyEvent('d', { repeat: true }))
  assert.equal(env.draggedEvents.length, 2)

  env.setNow(1400)
  env.win.dispatch('keydown', createKeyEvent('d', { repeat: true }))
  assert.equal(env.draggedEvents.length, 2)

  env.setNow(1450)
  env.win.dispatch('keydown', createKeyEvent('d', { repeat: true }))
  assert.equal(env.draggedEvents.length, 3)

  env.win.dispatch('keyup', createKeyEvent('d'))
  env.controller.resetForTest()
  env.activeWarStore.reset()
})

test('replay keyboard shortcuts handle all 8 combos, fall through to board keys, log rejections, and respect priority -1', async () => {
  const env = createIsolatedEnv()
  env.controller.install()

  for (const warKind of ['ReplayWar', 'HalfwayReplayWar']) {
    const war = createFakeWar(env, { cursorX: 1, cursorY: 1 })
    env.activeWarStore.setActiveWar({ kind: warKind, war })
    env.sfxCalls.length = 0
    env.replayCalls.length = 0

    // Num3 -> forwardEnd
    env.win.dispatch('keydown', createKeyEvent('3'))
    env.win.dispatch('keyup', createKeyEvent('3'))
    await flushAsync()
    // Alt+Num3 -> rewindBegin
    env.win.dispatch('keydown', createKeyEvent('Alt', { altKey: true }))
    env.win.dispatch('keydown', createKeyEvent('3', { altKey: true }))
    env.win.dispatch('keyup', createKeyEvent('3', { altKey: true }))
    env.win.dispatch('keyup', createKeyEvent('Alt'))
    await flushAsync()
    // Num2 -> forwardTurn
    env.win.dispatch('keydown', createKeyEvent('2'))
    env.win.dispatch('keyup', createKeyEvent('2'))
    await flushAsync()
    // Alt+Num2 -> rewindTurn
    env.win.dispatch('keydown', createKeyEvent('Alt', { altKey: true }))
    env.win.dispatch('keydown', createKeyEvent('2', { altKey: true }))
    env.win.dispatch('keyup', createKeyEvent('2', { altKey: true }))
    env.win.dispatch('keyup', createKeyEvent('Alt'))
    await flushAsync()
    // Num1 -> forwardAction
    env.win.dispatch('keydown', createKeyEvent('1'))
    env.win.dispatch('keyup', createKeyEvent('1'))
    await flushAsync()
    // Alt+Num1 -> rewindAction
    env.win.dispatch('keydown', createKeyEvent('Alt', { altKey: true }))
    env.win.dispatch('keydown', createKeyEvent('1', { altKey: true }))
    env.win.dispatch('keyup', createKeyEvent('1', { altKey: true }))
    env.win.dispatch('keyup', createKeyEvent('Alt'))
    await flushAsync()
    // Space -> togglePlayPause
    env.win.dispatch('keydown', createKeyEvent(' '))
    env.win.dispatch('keyup', createKeyEvent(' '))
    // Shift+Space -> playSingleAction
    env.win.dispatch('keydown', createKeyEvent('Shift', { shiftKey: true }))
    env.win.dispatch('keydown', createKeyEvent(' ', { shiftKey: true }))
    env.win.dispatch('keyup', createKeyEvent(' ', { shiftKey: true }))
    env.win.dispatch('keyup', createKeyEvent('Shift'))

    assert.deepEqual(
      env.replayCalls.map(([name]) => name),
      [
        'forwardEnd',
        'rewindBegin',
        'forwardTurn',
        'rewindTurn',
        'forwardAction',
        'rewindAction',
        'togglePlayPause',
        'playSingleAction',
      ],
    )
    assert.equal(env.sfxCalls.length, 8)
    assert.ok(env.sfxCalls.every(c => c === env.ShortSfxCode.ButtonNeutral01))

    // Non-replay key (WASD) still falls through to board cursor navigation
    env.draggedEvents.length = 0
    env.win.dispatch('keydown', createKeyEvent('d'))
    env.win.dispatch('keyup', createKeyEvent('d'))
    assert.deepEqual(env.draggedEvents, [[1, 1, 2, 1]])

    // Priority 0 modal listener intercepts 1/2/3/J/WASD before priority -1 WarInputController
    const removeModal = env.kbManager.addListener(data => {
      data.isHandled = true
    }, null, 0)
    env.replayCalls.length = 0
    env.tappedEvents.length = 0
    env.draggedEvents.length = 0
    for (const key of ['1', '2', '3', 'j', 'd']) {
      env.win.dispatch('keydown', createKeyEvent(key))
      env.win.dispatch('keyup', createKeyEvent(key))
    }
    removeModal()
    assert.equal(env.replayCalls.length, 0)
    assert.equal(env.tappedEvents.length, 0)
    assert.equal(env.draggedEvents.length, 0)
  }

  // Async rejection is caught and logged via Logger.warn
  const boom = new Error('replay boom')
  let unhandledCount = 0
  const onUnhandled = () => { ++unhandledCount }
  process.on('unhandledRejection', onUnhandled)
  try {
    env.setReplayAsyncImpl(async () => { throw boom })
    env.activeWarStore.setActiveWar({ kind: 'ReplayWar', war: createFakeWar(env) })
    env.win.dispatch('keydown', createKeyEvent('3'))
    env.win.dispatch('keyup', createKeyEvent('3'))
    await flushAsync()
    assert.equal(unhandledCount, 0)
    assert.equal(env.warnCalls.length, 1)
    assert.equal(env.warnCalls[0][0], 'WarInputController replay keyboard command failed.')
    assert.equal(env.warnCalls[0][1], boom)
  } finally {
    process.off('unhandledRejection', onUnhandled)
    env.controller.resetForTest()
    env.activeWarStore.reset()
  }
})

test('right-click cancel applies Idle in MPW/SPW, skips busy/null states, respects priority-10 interception, and detaches on exit', () => {
  const env = createIsolatedEnv()
  env.controller.install()

  const mpwWar = createFakeWar(env, { isExecuting: false })
  env.activeWarStore.setActiveWar({ kind: 'MultiPlayerWar', war: mpwWar })
  env.dispatcher.dispatch('MouseRightButtonClicked', {})
  assert.deepEqual(env.idleCalls, [mpwWar.planner])

  mpwWar.isExecuting = true
  env.dispatcher.dispatch('MouseRightButtonClicked', {})
  assert.equal(env.idleCalls.length, 1)

  mpwWar.isExecuting = false
  mpwWar.planner.isRequesting = true
  env.dispatcher.dispatch('MouseRightButtonClicked', {})
  assert.equal(env.idleCalls.length, 1)

  mpwWar.planner.isRequesting = false
  const removeBlocker = env.dispatcher.addEventListener(
    'MouseRightButtonClicked',
    (_data, control) => { control.stopImmediatePropagation() },
    null,
    10,
  )
  env.dispatcher.dispatch('MouseRightButtonClicked', {})
  assert.equal(env.idleCalls.length, 1)
  removeBlocker()

  const spwWar = createFakeWar(env, { isExecuting: false })
  env.activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war: spwWar })
  env.dispatcher.dispatch('MouseRightButtonClicked', {})
  assert.equal(env.idleCalls.length, 2)
  assert.equal(env.idleCalls[1], spwWar.planner)

  spwWar.hasPlanner = false
  env.dispatcher.dispatch('MouseRightButtonClicked', {})
  assert.equal(env.idleCalls.length, 2)

  env.activeWarStore.setActiveWar({ kind: 'ReplayWar', war: createFakeWar(env) })
  env.dispatcher.dispatch('MouseRightButtonClicked', {})
  assert.equal(env.idleCalls.length, 2)

  env.activeWarStore.clearActiveWar()
  env.dispatcher.dispatch('MouseRightButtonClicked', {})
  assert.equal(env.idleCalls.length, 2)

  env.controller.resetForTest()
  env.activeWarStore.reset()
})

test('WarInputController ignores unintended Ctrl/Alt/Meta modifier combos across board, editor, and replay shortcuts', async () => {
  const env = createIsolatedEnv()
  env.controller.install()

  const handledStates = []
  const removeSpy = env.kbManager.addListener(data => {
    handledStates.push(data.isHandled)
  }, null, -10)

  try {
    // 1. Ordinary wars (SPW & MPW): single keys with Ctrl/Alt/Meta produce zero side effects.
    for (const warKind of ['SinglePlayerWar', 'MultiPlayerWar']) {
      const war = createFakeWar(env, {
        cursorX: 2,
        cursorY: 1,
        idleBuilding: new env.GridIndex(4, 2),
        idleUnit: new env.GridIndex(1, 3),
      })
      env.activeWarStore.setActiveWar({ kind: warKind, war })
      env.tappedEvents.length = 0
      env.draggedEvents.length = 0
      env.zoomCalls.length = 0
      env.confirms.length = 0
      env.idleCalls.length = 0
      env.sfxCalls.length = 0
      war.calls.length = 0
      handledStates.length = 0

      for (const key of ['j', 'Enter', 'k', 'i', 'u', 'y', 'q', 'e', 'w', 'a', 's', 'd']) {
        for (const mods of [{ ctrlKey: true }, { altKey: true }, { ctrlKey: true, altKey: true }]) {
          env.win.dispatch('keydown', createKeyEvent(key, mods))
          env.win.dispatch('keyup', createKeyEvent(key, mods))
        }
      }
      for (const key of ['j', 'k', 'y', 'q', 'w']) {
        env.win.dispatch('keydown', createKeyEvent(key, { metaKey: true }))
        env.win.dispatch('keyup', createKeyEvent(key, { metaKey: true }))
      }

      assert.equal(env.tappedEvents.length, 0, warKind)
      assert.equal(env.draggedEvents.length, 0, warKind)
      assert.equal(env.zoomCalls.length, 0, warKind)
      assert.equal(env.confirms.length, 0, warKind)
      assert.equal(env.idleCalls.length, 0, warKind)
      assert.equal(env.sfxCalls.length, 0, warKind)
      assert.equal(war.calls.length, 0, warKind)
      assert.ok(handledStates.every(flag => flag === false), warKind)
    }

    // 2. MapEditorWar: Ctrl+Alt+S / Alt+S / Meta+S do not save or move cursor; clean Ctrl+S saves.
    const editorWar = createFakeWar(env, { cursorX: 2, cursorY: 1 })
    env.activeWarStore.setActiveWar({ kind: 'MapEditorWar', war: editorWar })
    env.saveCalls.length = 0
    env.draggedEvents.length = 0
    env.setNow(20_000)
    for (const mods of [{ ctrlKey: true, altKey: true }, { altKey: true }, { metaKey: true }]) {
      env.win.dispatch('keydown', createKeyEvent('s', mods))
      env.win.dispatch('keyup', createKeyEvent('s', mods))
    }
    await flushAsync()
    assert.deepEqual(env.saveCalls, [])
    assert.deepEqual(env.draggedEvents, [])

    env.win.dispatch('keydown', createKeyEvent('s', { ctrlKey: true }))
    env.win.dispatch('keyup', createKeyEvent('s'))
    await flushAsync()
    assert.deepEqual(env.saveCalls, ['manual'])

    // 3. ReplayWar & HalfwayReplayWar: invalid modifier combos ignored; legal combos still work.
    for (const warKind of ['ReplayWar', 'HalfwayReplayWar']) {
      const replayWar = createFakeWar(env, { cursorX: 1, cursorY: 1 })
      env.activeWarStore.setActiveWar({ kind: warKind, war: replayWar })
      env.replayCalls.length = 0
      env.sfxCalls.length = 0
      handledStates.length = 0

      for (const key of ['1', '2', '3']) {
        for (const mods of [{ ctrlKey: true }, { ctrlKey: true, altKey: true }]) {
          env.win.dispatch('keydown', createKeyEvent(key, mods))
          env.win.dispatch('keyup', createKeyEvent(key, mods))
        }
      }
      for (const mods of [
        { ctrlKey: true },
        { altKey: true },
        { ctrlKey: true, shiftKey: true },
        { altKey: true, shiftKey: true },
      ]) {
        env.win.dispatch('keydown', createKeyEvent(' ', mods))
        env.win.dispatch('keyup', createKeyEvent(' ', mods))
      }
      for (const key of ['1', ' ']) {
        env.win.dispatch('keydown', createKeyEvent(key, { metaKey: true }))
        env.win.dispatch('keyup', createKeyEvent(key, { metaKey: true }))
      }

      assert.equal(env.replayCalls.length, 0, warKind)
      assert.equal(env.sfxCalls.length, 0, warKind)
      assert.ok(handledStates.every(flag => flag === false), warKind)

      // Legal combos still function cleanly.
      env.win.dispatch('keydown', createKeyEvent('1'))
      env.win.dispatch('keyup', createKeyEvent('1'))
      env.win.dispatch('keydown', createKeyEvent('1', { altKey: true }))
      env.win.dispatch('keyup', createKeyEvent('1', { altKey: true }))
      env.win.dispatch('keydown', createKeyEvent(' '))
      env.win.dispatch('keyup', createKeyEvent(' '))
      env.win.dispatch('keydown', createKeyEvent(' ', { shiftKey: true }))
      env.win.dispatch('keyup', createKeyEvent(' ', { shiftKey: true }))
      await flushAsync()
      assert.deepEqual(
        env.replayCalls.map(([name]) => name),
        ['forwardAction', 'rewindAction', 'togglePlayPause', 'playSingleAction'],
        warKind,
      )
      assert.equal(env.sfxCalls.length, 4, warKind)
    }
  } finally {
    removeSpy()
    env.controller.resetForTest()
    env.activeWarStore.reset()
  }
})

test('right-click cancel is suppressed while MapPreviewBridge is open (default and custom adapters)', () => {
  const env = createIsolatedEnv()
  env.controller.install()

  try {
    for (const kind of ['MultiPlayerWar', 'SinglePlayerWar']) {
      env.controller.setRuntimeAdapterForTest(null)
      const war = createFakeWar(env, { isExecuting: false })
      env.activeWarStore.setActiveWar({ kind, war })
      env.idleCalls.length = 0

      // 1. Default adapter reads UiBridges_MapPreviewBridge.getSnapshot().isOpen
      env.setMapPreviewOpen(true)
      env.dispatcher.dispatch('MouseRightButtonClicked', {})
      assert.equal(env.idleCalls.length, 0, `${kind}: suppressed via default adapter`)

      env.setMapPreviewOpen(false)
      env.dispatcher.dispatch('MouseRightButtonClicked', {})
      assert.deepEqual(env.idleCalls, [war.planner], `${kind}: resumes when preview closes`)

      // 2. Runtime adapter override isMapPreviewOpen
      env.idleCalls.length = 0
      env.controller.setRuntimeAdapterForTest({ isMapPreviewOpen: () => true })
      env.dispatcher.dispatch('MouseRightButtonClicked', {})
      assert.equal(env.idleCalls.length, 0, `${kind}: suppressed via adapter override`)

      env.controller.setRuntimeAdapterForTest({ isMapPreviewOpen: () => false })
      env.dispatcher.dispatch('MouseRightButtonClicked', {})
      assert.deepEqual(env.idleCalls, [war.planner], `${kind}: resumes via adapter override`)
    }
  } finally {
    env.setMapPreviewOpen(false)
    env.controller.resetForTest()
    env.activeWarStore.reset()
  }
})

test('MapPreview open + InputGate.pushKeyboardBlocker suppresses both right-click cancel and war keyboard hotkeys while keeping pointer gate unblocked', async () => {
  // 1. Isolated env: MapEditorWar and ReplayWar right-click stay safe no-ops when preview is open.
  const env = createIsolatedEnv()
  env.controller.install()
  try {
    for (const kind of ['MapEditorWar', 'ReplayWar']) {
      const war = createFakeWar(env, { isExecuting: false })
      env.activeWarStore.setActiveWar({ kind, war })
      env.idleCalls.length = 0
      env.setMapPreviewOpen(true)
      env.dispatcher.dispatch('MouseRightButtonClicked', {})
      assert.equal(env.idleCalls.length, 0, `${kind}: right-click no-op while preview open`)
    }
  } finally {
    env.setMapPreviewOpen(false)
    env.controller.resetForTest()
    env.activeWarStore.reset()
  }

  // 2. Real internal.ts integration: pushKeyboardBlocker suppresses KbManager hotkeys without blocking pointer gate.
  const win = createFakeWindow()
  const load = await loadInternalModules({ window: win })
  const internal = await load(path.join(srcDir, 'internal.ts'))
  const controller = internal.AppSessions_WarInputController
  const activeWarStore = internal.AppSessions_ActiveWarStore
  const inputGate = internal.Helpers_InputGate
  const kbManager = internal.Keyboard_KbManager
  const dispatcher = internal.Notifications_Dispatcher

  controller.resetForTest()
  activeWarStore.reset()
  inputGate.resetForTest()
  kbManager.resetForTest()

  const idleCalls = []
  const cancelCalls = []
  const keyEvents = []
  kbManager.init()
  kbManager.addListener(eventData => {
    keyEvents.push({ all: [...eventData.allKeys], added: [...eventData.newKeys] })
  }, null)
  controller.install()

  const fakeWar = {
    getCursor: () => ({ getGridIndex: () => ({ getX: () => 0, getY: () => 0 }) }),
    getActionPlanner: () => ({
      getIsStateIdle: () => false,
      checkIsStateRequesting: () => false,
      applyIdleState: () => { idleCalls.push(true) },
      cancelCurrentState: () => { cancelCalls.push(true) },
    }),
    getIsExecutingAction: () => false,
    getIsEnded: () => false,
    getIsRunning: () => true,
  }
  activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war: fakeWar })

  try {
    const releaseKb = inputGate.pushKeyboardBlocker()
    controller.setRuntimeAdapterForTest({
      isMapPreviewOpen: () => true,
      applyIdleState: planner => planner.applyIdleState(),
    })
    assert.equal(kbManager.isBlocked(), true)
    assert.equal(inputGate.isPointerBlocked(), false)

    dispatcher.dispatch('MouseRightButtonClicked', {})
    assert.equal(idleCalls.length, 0)

    for (const [key, code] of [
      ['w', 'KeyW'],
      ['j', 'KeyJ'],
      ['k', 'KeyK'],
      ['q', 'KeyQ'],
      ['e', 'KeyE'],
      [' ', 'Space'],
    ]) {
      win.dispatch('keydown', {
        key,
        code,
        repeat: false,
        ctrlKey: false,
        altKey: false,
        metaKey: false,
        shiftKey: false,
        isComposing: false,
        target: null,
        preventDefault() {},
        stopPropagation() {},
      })
      win.dispatch('keyup', {
        key,
        code,
        ctrlKey: false,
        altKey: false,
        metaKey: false,
        shiftKey: false,
        isComposing: false,
        target: null,
        preventDefault() {},
        stopPropagation() {},
      })
    }
    assert.equal(keyEvents.length, 0)
    assert.equal(cancelCalls.length, 0)

    // Releasing blocker and closing preview restores both right-click and keyboard delivery.
    releaseKb()
    controller.setRuntimeAdapterForTest({
      isMapPreviewOpen: () => false,
      applyIdleState: planner => planner.applyIdleState(),
    })
    assert.equal(kbManager.isBlocked(), false)
    assert.equal(inputGate.isPointerBlocked(), false)

    dispatcher.dispatch('MouseRightButtonClicked', {})
    assert.equal(idleCalls.length, 1)

    win.dispatch('keydown', {
      key: 'k',
      code: 'KeyK',
      repeat: false,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      shiftKey: false,
      isComposing: false,
      target: null,
      preventDefault() {},
      stopPropagation() {},
    })
    assert.ok(keyEvents.length >= 1)
    assert.equal(cancelCalls.length, 1)
  } finally {
    controller.resetForTest()
    activeWarStore.reset()
    inputGate.resetForTest()
    kbManager.resetForTest()
  }
})
