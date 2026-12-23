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

function createIsolatedEnv() {
  const doc = createFakeDocument()
  const win = createFakeWindow()
  const toasts = []
  const toastLangs = []
  const blockEvents = []
  const bootCalls = []
  const submitCalls = []
  const bgmCalls = []
  const sfxCalls = []
  const idleCalls = []
  const warnCalls = []

  const TextType = {
    A0040: 10040,
    A0041: 10041,
    A0042: 10042,
    A0043: 10043,
    A0044: 10044,
    A0304: 10304,
    B0088: 20088,
    YouCanNotDoThisRightNow: 30001,
  }

  const KeyCode = {
    Num1: 1,
    Num2: 2,
    Num3: 3,
    Alt: 10,
    Shift: 11,
    Whitespace: 12,
  }

  const ShortSfxCode = {
    ButtonNeutral01: 101,
  }

  const rawInternal = {
    ActionPlanners_States_Idle: {
      Idle: {
        getInstance: () => ({
          apply: planner => {
            idleCalls.push(planner)
          },
        }),
      },
    },
    Keyboard_KbTypes: {
      KeyCode,
    },
    Lang_TextType: {
      TextType,
    },
    Lang_Utils: {
      getText: code => `text:${code}`,
    },
    Logger: {
      warn: (...args) => {
        warnCalls.push(args)
      },
    },
    MapEditor_Models_MeHelpers: {
      getCriticalErrorCodeForMapRawData: async () => 0,
    },
    MapEditor_Models_MeModel: {
      getReviewingMapSlotIndex: async () => null,
    },
    MapEditor_Models_MeProxy: {
      reqMeSubmitNormalMap: data => {
        submitCalls.push(data)
      },
    },
    MultiPlayerWar_Model_MpwProxy: {
      reqMpwCommonHandleBoot: warId => {
        bootCalls.push(warId)
      },
    },
    Sounds_Constants: {
      ShortSfxCode,
    },
    Sounds_SoundPlayer: {
      playCoBgmWithWar: params => {
        bgmCalls.push(params)
      },
      playShortSfx: code => {
        sfxCalls.push(code)
      },
    },
    Timer_TimerModel: {
      getServerTimestamp: () => 0,
      checkAndCallLater: async () => {},
    },
    Users_Model: {
      getSelfMapEditorAutoSaveTime: () => null,
      getSelfSettingsCoBgmCodeArray: () => undefined,
    },
  }

  const guardedInternal = new Proxy(rawInternal, {
    get(target, prop) {
      if (typeof prop === 'string' && isForbiddenNamespace(prop)) {
        throw new Error(`WarSessionController accessed forbidden namespace: ${prop}`)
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
    ['AppSessions_WarSessionController', 'appSessions/WarSessionController.ts'],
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
    openBlock: options => { blockEvents.push(['open', options]) },
    closeBlock: () => { blockEvents.push(['close']) },
  })

  return {
    doc,
    win,
    toasts,
    toastLangs,
    blockEvents,
    bootCalls,
    submitCalls,
    bgmCalls,
    sfxCalls,
    idleCalls,
    warnCalls,
    TextType,
    ShortSfxCode,
    activeWarStore: rawInternal.AppSessions_ActiveWarStore,
    dispatcher: rawInternal.Notifications_Dispatcher,
    kbManager: rawInternal.Keyboard_KbManager,
    controller: rawInternal.AppSessions_WarSessionController,
  }
}

function createFakeMpwWar({ warId = 42, isExecuting = false, isBoot = true, coCategoryId = 7 } = {}) {
  const planner = {
    isRequesting: false,
    checkIsStateRequesting() { return this.isRequesting },
  }
  return {
    warId,
    isExecuting,
    isBoot,
    planner,
    getWarId() { return this.warId },
    getIsExecutingAction() { return this.isExecuting },
    checkIsBoot() { return this.isBoot },
    getActionPlanner() { return this.planner },
    getPlayerInTurn: () => ({
      getCoCategoryId: () => coCategoryId,
    }),
  }
}

function createFakeSpwWar({ isExecuting = false, coCategoryId = 9 } = {}) {
  const planner = {
    isRequesting: false,
    checkIsStateRequesting() { return this.isRequesting },
  }
  return {
    isExecuting,
    planner,
    getIsExecutingAction() { return this.isExecuting },
    getActionPlanner() { return this.planner },
    getPlayerInTurn: () => ({
      getCoCategoryId: () => coCategoryId,
    }),
  }
}

function createFakeEditorWar({ slotIndex = 3, isModified = true, isReviewing = false } = {}) {
  const serialized = { tag: `map:${slotIndex}` }
  let serializeImpl = async () => serialized
  return {
    serialized,
    isModified,
    isReviewing,
    slotIndex,
    setSerializeImpl(fn) { serializeImpl = fn },
    getIsMapModified() { return this.isModified },
    getIsReviewingMap() { return this.isReviewing },
    getMapSlotIndex() { return this.slotIndex },
    getSrcNormalMapIdForAddEvent: () => 123,
    getGridMarkData: () => ({ marks: [] }),
    serializeForMap: () => serializeImpl(),
  }
}

function createFakeReplayWar({
  isRunning = true,
  isExecuting = false,
  isBeginning = false,
  isEnd = false,
  isTicking = false,
  isAutoReplay = false,
  checkpointCount = 4,
  coCategoryId = 5,
} = {}) {
  const calls = []
  let loadCheckpointImpl = async id => {
    calls.push(['loadCheckpoint', id])
  }
  return {
    calls,
    isRunning,
    isExecuting,
    isBeginning,
    isEnd,
    isTicking,
    isAutoReplay,
    checkpointCount,
    setLoadCheckpointImpl(fn) { loadCheckpointImpl = fn },
    getIsRunning() { return this.isRunning },
    getIsExecutingAction() { return this.isExecuting },
    checkIsInBeginning() { return this.isBeginning },
    checkIsInEnd() { return this.isEnd },
    getIsTickingReplay() { return this.isTicking },
    getIsAutoReplay() { return this.isAutoReplay },
    setIsAutoReplay(value) {
      this.isAutoReplay = value
      calls.push(['setIsAutoReplay', value])
    },
    getAllCheckpointInfoArray() {
      return new Array(this.checkpointCount).fill({})
    },
    getPlayerInTurn: () => ({
      getCoCategoryId: () => coCategoryId,
    }),
    async loadPreviousAction() { calls.push(['loadPreviousAction']) },
    async loadPreviousCheckpoint() { calls.push(['loadPreviousCheckpoint']) },
    async loadCheckpoint(id) { return loadCheckpointImpl(id) },
    async loadNextAction() { calls.push(['loadNextAction']) },
    async loadNextCheckpoint() { calls.push(['loadNextCheckpoint']) },
  }
}

test('install() is idempotent, picks up pre-existing active scene, and cleans up on uninstall/reset', () => {
  const env = createIsolatedEnv()
  const { activeWarStore, dispatcher, controller } = env
  const war = createFakeMpwWar({ warId: 7 })

  activeWarStore.setActiveWar({ kind: 'MultiPlayerWar', war })

  const uninstall1 = controller.install()
  const uninstall2 = controller.install()
  assert.equal(uninstall1, uninstall2)
  assert.equal(controller.getActiveWar(), war)

  dispatcher.dispatch('TimeTick')
  assert.deepEqual(env.bootCalls, [7])

  uninstall1()
  uninstall1()
  assert.equal(controller.getActiveWar(), null)

  dispatcher.dispatch('TimeTick')
  assert.deepEqual(env.bootCalls, [7])

  controller.resetForTest()
  activeWarStore.reset()
})

test('MPW boot polling triggers only when MultiPlayerWar is active, has warId, is not executing, and checkIsBoot() is true', () => {
  const env = createIsolatedEnv()
  const { activeWarStore, dispatcher, controller } = env
  controller.install()

  // Non-MPW state ignores TimeTick
  activeWarStore.clearActiveWar()
  dispatcher.dispatch('TimeTick')
  assert.deepEqual(env.bootCalls, [])

  const war = createFakeMpwWar({ warId: 99, isExecuting: false, isBoot: true })
  activeWarStore.setActiveWar({ kind: 'MultiPlayerWar', war })
  dispatcher.dispatch('TimeTick')
  assert.deepEqual(env.bootCalls, [99])

  war.isExecuting = true
  dispatcher.dispatch('TimeTick')
  assert.deepEqual(env.bootCalls, [99])

  war.isExecuting = false
  war.isBoot = false
  dispatcher.dispatch('TimeTick')
  assert.deepEqual(env.bootCalls, [99])

  war.isBoot = true
  war.warId = null
  dispatcher.dispatch('TimeTick')
  assert.deepEqual(env.bootCalls, [99])

  controller.resetForTest()
  activeWarStore.reset()
})

test('MapEditor auto-save handles guards, critical errors, re-entrancy lock, and war-switch race', async () => {
  const env = createIsolatedEnv()
  const { activeWarStore, dispatcher, controller, TextType } = env
  let autoSaveTime = 10
  let timestamp = 20
  let reviewingSlotIndex = null
  let criticalErrorCode = 0
  const adapterSubmitCalls = []

  controller.setRuntimeAdapterForTest({
    getSelfMapEditorAutoSaveTime: () => autoSaveTime,
    getServerTimestamp: () => timestamp,
    getReviewingMapSlotIndex: async () => reviewingSlotIndex,
    getCriticalErrorCodeForMapRawData: async () => criticalErrorCode,
    reqMeSubmitNormalMap: data => { adapterSubmitCalls.push(data) },
  })
  controller.install()

  const war1 = createFakeEditorWar({ slotIndex: 2, isModified: true, isReviewing: false })
  activeWarStore.setActiveWar({ kind: 'MapEditorWar', war: war1 })

  // Valid auto-save
  dispatcher.dispatch('TimeTick')
  await flushAsync()
  assert.equal(adapterSubmitCalls.length, 1)
  assert.equal(adapterSubmitCalls[0].slotIndex, 2)
  assert.equal(adapterSubmitCalls[0].mapRawData, war1.serialized)
  assert.equal(adapterSubmitCalls[0].needReview, false)

  // Skip conditions: null / zero autoSaveTime, non-divisible timestamp, unmodified, reviewing, reviewing slot match
  autoSaveTime = null
  dispatcher.dispatch('TimeTick')
  await flushAsync()
  assert.equal(adapterSubmitCalls.length, 1)

  autoSaveTime = 10
  timestamp = 21
  dispatcher.dispatch('TimeTick')
  await flushAsync()
  assert.equal(adapterSubmitCalls.length, 1)

  timestamp = 30
  war1.isModified = false
  dispatcher.dispatch('TimeTick')
  await flushAsync()
  assert.equal(adapterSubmitCalls.length, 1)

  war1.isModified = true
  war1.isReviewing = true
  dispatcher.dispatch('TimeTick')
  await flushAsync()
  assert.equal(adapterSubmitCalls.length, 1)

  war1.isReviewing = false
  reviewingSlotIndex = 2
  dispatcher.dispatch('TimeTick')
  await flushAsync()
  assert.equal(adapterSubmitCalls.length, 1)

  // Critical error shows A0304 toast and does not submit
  reviewingSlotIndex = null
  criticalErrorCode = 500
  dispatcher.dispatch('TimeTick')
  await flushAsync()
  assert.equal(adapterSubmitCalls.length, 1)
  assert.deepEqual(env.toasts, [`text:${TextType.A0304}`])

  // Re-entrancy lock prevents concurrent auto-saves while serializeForMap is pending
  criticalErrorCode = 0
  const serializeDeferred1 = createDeferred()
  let serializeCalls1 = 0
  war1.setSerializeImpl(() => {
    ++serializeCalls1
    return serializeDeferred1.promise
  })
  dispatcher.dispatch('TimeTick')
  dispatcher.dispatch('TimeTick')
  await flushAsync()
  assert.equal(serializeCalls1, 1)
  serializeDeferred1.resolve(war1.serialized)
  await flushAsync()
  assert.equal(adapterSubmitCalls.length, 2)

  // Scene-switch race: stale promise neither submits nor toasts, and does NOT block a new MapEditorWar
  const staleDeferred = createDeferred()
  war1.setSerializeImpl(() => staleDeferred.promise)
  dispatcher.dispatch('TimeTick')
  await flushAsync()

  const war2 = createFakeEditorWar({ slotIndex: 5, isModified: true, isReviewing: false })
  activeWarStore.setActiveWar({ kind: 'MapEditorWar', war: war2 })
  dispatcher.dispatch('TimeTick')
  await flushAsync()
  assert.equal(adapterSubmitCalls.length, 3)
  assert.equal(adapterSubmitCalls[2].slotIndex, 5)

  staleDeferred.resolve(war1.serialized)
  await flushAsync()
  assert.equal(adapterSubmitCalls.length, 3)
  assert.equal(env.toasts.length, 1)

  controller.resetForTest()
  activeWarStore.reset()
})

test('right-click cancel applies Idle in MPW/SPW, skips invalid states, and respects priority-10 interception', () => {
  const env = createIsolatedEnv()
  const { activeWarStore, dispatcher, controller } = env
  controller.install()

  const mpwWar = createFakeMpwWar({ isExecuting: false })
  activeWarStore.setActiveWar({ kind: 'MultiPlayerWar', war: mpwWar })
  dispatcher.dispatch('MouseRightButtonClicked', {})
  assert.deepEqual(env.idleCalls, [mpwWar.planner])

  mpwWar.isExecuting = true
  dispatcher.dispatch('MouseRightButtonClicked', {})
  assert.equal(env.idleCalls.length, 1)

  mpwWar.isExecuting = false
  mpwWar.planner.isRequesting = true
  dispatcher.dispatch('MouseRightButtonClicked', {})
  assert.equal(env.idleCalls.length, 1)

  mpwWar.planner.isRequesting = false
  // Priority-10 modal blocker (like CommonConfirmPanel) intercepts right-click
  const removeBlocker = dispatcher.addEventListener(
    'MouseRightButtonClicked',
    (_data, control) => { control.stopImmediatePropagation() },
    null,
    10,
  )
  dispatcher.dispatch('MouseRightButtonClicked', {})
  assert.equal(env.idleCalls.length, 1)
  removeBlocker()

  // Works in SinglePlayerWar
  const spwWar = createFakeSpwWar({ isExecuting: false })
  activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war: spwWar })
  dispatcher.dispatch('MouseRightButtonClicked', {})
  assert.equal(env.idleCalls.length, 2)
  assert.equal(env.idleCalls[1], spwWar.planner)

  // Null planner safely ignored
  spwWar.getActionPlanner = () => null
  dispatcher.dispatch('MouseRightButtonClicked', {})
  assert.equal(env.idleCalls.length, 2)

  // Other war kinds ignore right-click
  activeWarStore.setActiveWar({ kind: 'ReplayWar', war: createFakeReplayWar() })
  dispatcher.dispatch('MouseRightButtonClicked', {})
  assert.equal(env.idleCalls.length, 2)

  controller.resetForTest()
  activeWarStore.reset()
})

test('CO BGM auto-switch fires for MPW/SPW/RW/HRW, fires on SpwRetractStateLoaded for SPW, and ignores MapEditorWar/Lobby', () => {
  const env = createIsolatedEnv()
  const { activeWarStore, dispatcher, controller } = env
  const settingsMap = new Map([
    [7, [701, 702, 703]],
    [9, [901, 902, 903]],
    [5, [501, 502, 503]],
  ])
  controller.setRuntimeAdapterForTest({
    getSelfSettingsCoBgmCodeArray: id => settingsMap.get(id),
  })
  controller.install()

  const mpwWar = createFakeMpwWar({ coCategoryId: 7 })
  activeWarStore.setActiveWar({ kind: 'MultiPlayerWar', war: mpwWar })
  dispatcher.dispatch('BwPlayerIndexInTurnChanged')
  dispatcher.dispatch('BwCoUsingSkillTypeChanged')
  dispatcher.dispatch('SpwRetractStateLoaded')
  assert.equal(env.bgmCalls.length, 2)
  assert.deepEqual(env.bgmCalls[0].coBgmCodeArrayFromUserSettings, [701, 702, 703])
  assert.equal(env.bgmCalls[0].force, false)

  const spwWar = createFakeSpwWar({ coCategoryId: 9 })
  activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war: spwWar })
  dispatcher.dispatch('BwPlayerIndexInTurnChanged')
  dispatcher.dispatch('BwCoUsingSkillTypeChanged')
  dispatcher.dispatch('SpwRetractStateLoaded')
  assert.equal(env.bgmCalls.length, 5)
  assert.deepEqual(env.bgmCalls[4].coBgmCodeArrayFromUserSettings, [901, 902, 903])

  const rwWar = createFakeReplayWar({ coCategoryId: 5 })
  activeWarStore.setActiveWar({ kind: 'ReplayWar', war: rwWar })
  dispatcher.dispatch('BwPlayerIndexInTurnChanged')
  dispatcher.dispatch('BwCoUsingSkillTypeChanged')
  dispatcher.dispatch('SpwRetractStateLoaded')
  assert.equal(env.bgmCalls.length, 7)

  const hrwWar = createFakeReplayWar({ coCategoryId: 5 })
  activeWarStore.setActiveWar({ kind: 'HalfwayReplayWar', war: hrwWar })
  dispatcher.dispatch('BwPlayerIndexInTurnChanged')
  dispatcher.dispatch('BwCoUsingSkillTypeChanged')
  assert.equal(env.bgmCalls.length, 9)

  activeWarStore.setActiveWar({ kind: 'MapEditorWar', war: createFakeEditorWar() })
  dispatcher.dispatch('BwPlayerIndexInTurnChanged')
  dispatcher.dispatch('BwCoUsingSkillTypeChanged')
  dispatcher.dispatch('SpwRetractStateLoaded')
  assert.equal(env.bgmCalls.length, 9)

  activeWarStore.clearActiveWar()
  dispatcher.dispatch('BwPlayerIndexInTurnChanged')
  dispatcher.dispatch('BwCoUsingSkillTypeChanged')
  assert.equal(env.bgmCalls.length, 9)

  controller.resetForTest()
  activeWarStore.reset()
})

test('shared replay commands enforce preconditions, execute happy paths, and guarantee closeBlock in try/finally', async () => {
  const env = createIsolatedEnv()
  const { controller, TextType } = env

  // Rewind preconditions
  const notRunning = createFakeReplayWar({ isRunning: false })
  assert.equal(await controller.replayRewindAction(notRunning), false)
  assert.equal(notRunning.isAutoReplay, false)
  assert.equal(env.toasts.at(-1), `text:${TextType.A0040}`)

  const executing = createFakeReplayWar({ isExecuting: true })
  assert.equal(await controller.replayRewindTurn(executing), false)
  assert.equal(env.toasts.at(-1), `text:${TextType.A0044}`)

  const beginning = createFakeReplayWar({ isBeginning: true })
  assert.equal(await controller.replayRewindBegin(beginning), false)
  assert.equal(env.toasts.at(-1), `text:${TextType.A0042}`)

  const ticking = createFakeReplayWar({ isTicking: true })
  assert.equal(await controller.replayRewindAction(ticking), false)
  assert.equal(env.toastLangs.at(-1), TextType.YouCanNotDoThisRightNow)

  // Forward preconditions
  assert.equal(await controller.replayForwardAction(notRunning), false)
  assert.equal(env.toasts.at(-1), `text:${TextType.A0040}`)

  assert.equal(await controller.replayForwardTurn(executing), false)
  assert.equal(env.toasts.at(-1), `text:${TextType.A0044}`)

  const ended = createFakeReplayWar({ isEnd: true })
  assert.equal(await controller.replayForwardEnd(ended), false)
  assert.equal(env.toasts.at(-1), `text:${TextType.A0043}`)

  assert.equal(await controller.replayForwardAction(ticking), false)
  assert.equal(env.toastLangs.at(-1), TextType.YouCanNotDoThisRightNow)

  // Happy paths
  const war = createFakeReplayWar({ checkpointCount: 5 })
  assert.equal(await controller.replayRewindAction(war), true)
  assert.equal(await controller.replayRewindTurn(war), true)
  assert.equal(await controller.replayRewindBegin(war), true)
  assert.equal(await controller.replayForwardAction(war), true)
  assert.equal(await controller.replayForwardTurn(war), true)
  assert.equal(await controller.replayForwardEnd(war), true)

  assert.ok(war.calls.some(([name]) => name === 'loadPreviousAction'))
  assert.ok(war.calls.some(([name]) => name === 'loadPreviousCheckpoint'))
  assert.ok(war.calls.some(([name, id]) => name === 'loadCheckpoint' && id === 0))
  assert.ok(war.calls.some(([name]) => name === 'loadNextAction'))
  assert.ok(war.calls.some(([name]) => name === 'loadNextCheckpoint'))
  assert.ok(war.calls.some(([name, id]) => name === 'loadCheckpoint' && id === 4))
  assert.equal(env.blockEvents.length, 2)
  assert.equal(env.blockEvents[0][0], 'open')
  assert.equal(env.blockEvents[0][1].title, `text:${TextType.B0088}`)
  assert.equal(env.blockEvents[0][1].content, `text:${TextType.A0040}`)
  assert.deepEqual(env.blockEvents[1], ['close'])

  // replayForwardEnd closes block even when loadCheckpoint throws
  env.blockEvents.length = 0
  war.setLoadCheckpointImpl(async () => {
    throw new Error('checkpoint failure')
  })
  await assert.rejects(() => controller.replayForwardEnd(war), /checkpoint failure/)
  assert.equal(env.blockEvents.length, 2)
  assert.equal(env.blockEvents[0][0], 'open')
  assert.equal(env.blockEvents[0][1].title, `text:${TextType.B0088}`)
  assert.equal(env.blockEvents[0][1].content, `text:${TextType.A0040}`)
  assert.deepEqual(env.blockEvents[1], ['close'])

  // Play / Pause / Toggle / SingleAction
  assert.equal(controller.replayPlay(ended), false)
  assert.equal(env.toasts.at(-1), `text:${TextType.A0041}`)
  assert.equal(controller.replayPlaySingleAction(ended), false)
  assert.equal(env.toasts.at(-1), `text:${TextType.A0041}`)

  const playWar = createFakeReplayWar({ isAutoReplay: false })
  assert.equal(controller.replayPlay(playWar), true)
  assert.equal(playWar.isAutoReplay, true)
  controller.replayPause(playWar)
  assert.equal(playWar.isAutoReplay, false)

  controller.replayTogglePlayPause(playWar)
  assert.equal(playWar.isAutoReplay, true)
  controller.replayTogglePlayPause(playWar)
  assert.equal(playWar.isAutoReplay, false)

  playWar.calls.length = 0
  assert.equal(controller.replayPlaySingleAction(playWar), true)
  assert.deepEqual(playWar.calls, [
    ['setIsAutoReplay', true],
    ['setIsAutoReplay', false],
  ])

  controller.resetForTest()
})

test('replay keyboard shortcuts handle all 8 combos in ReplayWar and HalfwayReplayWar, respect handled events, and detach on exit', async () => {
  const env = createIsolatedEnv()
  const { doc, activeWarStore, controller, ShortSfxCode } = env
  controller.install()

  for (const warKind of ['ReplayWar', 'HalfwayReplayWar']) {
    const war = createFakeReplayWar({ checkpointCount: 3 })
    activeWarStore.setActiveWar({ kind: warKind, war })
    env.sfxCalls.length = 0

    // Num3 -> forwardEnd
    doc.dispatch('keydown', createKeyEvent('3'))
    doc.dispatch('keyup', createKeyEvent('3'))
    await flushAsync()
    assert.ok(war.calls.some(([name, id]) => name === 'loadCheckpoint' && id === 2))

    // Alt+Num3 -> rewindBegin
    doc.dispatch('keydown', createKeyEvent('Alt'))
    doc.dispatch('keydown', createKeyEvent('3'))
    doc.dispatch('keyup', createKeyEvent('3'))
    doc.dispatch('keyup', createKeyEvent('Alt'))
    await flushAsync()
    assert.ok(war.calls.some(([name, id]) => name === 'loadCheckpoint' && id === 0))

    // Num2 -> forwardTurn
    doc.dispatch('keydown', createKeyEvent('2'))
    doc.dispatch('keyup', createKeyEvent('2'))
    await flushAsync()
    assert.ok(war.calls.some(([name]) => name === 'loadNextCheckpoint'))

    // Alt+Num2 -> rewindTurn
    doc.dispatch('keydown', createKeyEvent('Alt'))
    doc.dispatch('keydown', createKeyEvent('2'))
    doc.dispatch('keyup', createKeyEvent('2'))
    doc.dispatch('keyup', createKeyEvent('Alt'))
    await flushAsync()
    assert.ok(war.calls.some(([name]) => name === 'loadPreviousCheckpoint'))

    // Num1 -> forwardAction
    doc.dispatch('keydown', createKeyEvent('1'))
    doc.dispatch('keyup', createKeyEvent('1'))
    await flushAsync()
    assert.ok(war.calls.some(([name]) => name === 'loadNextAction'))

    // Alt+Num1 -> rewindAction
    doc.dispatch('keydown', createKeyEvent('Alt'))
    doc.dispatch('keydown', createKeyEvent('1'))
    doc.dispatch('keyup', createKeyEvent('1'))
    doc.dispatch('keyup', createKeyEvent('Alt'))
    await flushAsync()
    assert.ok(war.calls.some(([name]) => name === 'loadPreviousAction'))

    // Space -> togglePlayPause (starts playing)
    war.isAutoReplay = false
    doc.dispatch('keydown', createKeyEvent(' '))
    doc.dispatch('keyup', createKeyEvent(' '))
    assert.equal(war.isAutoReplay, true)

    // Shift+Space -> playSingleAction (sets true then false)
    war.calls.length = 0
    doc.dispatch('keydown', createKeyEvent('Shift'))
    doc.dispatch('keydown', createKeyEvent(' '))
    doc.dispatch('keyup', createKeyEvent(' '))
    doc.dispatch('keyup', createKeyEvent('Shift'))
    assert.deepEqual(war.calls, [
      ['setIsAutoReplay', true],
      ['setIsAutoReplay', false],
    ])

    // Unrelated key does not trigger SFX
    const sfxCount = env.sfxCalls.length
    assert.equal(sfxCount, 8)
    assert.ok(env.sfxCalls.every(c => c === ShortSfxCode.ButtonNeutral01))
    doc.dispatch('keydown', createKeyEvent('z'))
    doc.dispatch('keyup', createKeyEvent('z'))
    assert.equal(env.sfxCalls.length, 8)

    // Already handled event (from higher priority listener) is ignored
    const removeHighPriority = env.kbManager.addListener(data => {
      data.isHandled = true
    }, null, 10)
    doc.dispatch('keydown', createKeyEvent('1'))
    doc.dispatch('keyup', createKeyEvent('1'))
    removeHighPriority()
    assert.equal(env.sfxCalls.length, 8)

    // Exiting replay war detaches keyboard listener
    activeWarStore.clearActiveWar()
    doc.dispatch('keydown', createKeyEvent('1'))
    doc.dispatch('keyup', createKeyEvent('1'))
    assert.equal(env.sfxCalls.length, 8)
  }

  controller.resetForTest()
  activeWarStore.reset()
})

test('MapEditor auto-save catches async rejections, logs via Logger.warn, and releases lock for subsequent ticks', async () => {
  const env = createIsolatedEnv()
  const { activeWarStore, dispatcher, controller } = env
  const adapterSubmitCalls = []
  const boom = new Error('serialize boom')

  controller.setRuntimeAdapterForTest({
    getSelfMapEditorAutoSaveTime: () => 10,
    getServerTimestamp: () => 20,
    getReviewingMapSlotIndex: async () => null,
    getCriticalErrorCodeForMapRawData: async () => 0,
    reqMeSubmitNormalMap: data => { adapterSubmitCalls.push(data) },
  })
  controller.install()

  const war = createFakeEditorWar({ slotIndex: 4, isModified: true, isReviewing: false })
  activeWarStore.setActiveWar({ kind: 'MapEditorWar', war })

  war.setSerializeImpl(async () => { throw boom })
  dispatcher.dispatch('TimeTick')
  await flushAsync()

  assert.equal(adapterSubmitCalls.length, 0)
  assert.equal(env.warnCalls.length, 1)
  assert.equal(env.warnCalls[0][0], 'WarSessionController map editor auto-save failed.')
  assert.equal(env.warnCalls[0][1], boom)

  // Lock must be released so the next tick auto-saves normally
  war.setSerializeImpl(async () => war.serialized)
  dispatcher.dispatch('TimeTick')
  await flushAsync()

  assert.equal(adapterSubmitCalls.length, 1)
  assert.equal(adapterSubmitCalls[0].slotIndex, 4)
  assert.equal(adapterSubmitCalls[0].mapRawData, war.serialized)

  controller.resetForTest()
  activeWarStore.reset()
})

test('replay keyboard shortcut catches async rejections, logs via Logger.warn, and still closes block overlay', async () => {
  const env = createIsolatedEnv()
  const { doc, activeWarStore, controller, TextType } = env
  const boom = new Error('keyboard checkpoint boom')
  let unhandledCount = 0
  const onUnhandled = () => { ++unhandledCount }
  process.on('unhandledRejection', onUnhandled)

  try {
    controller.install()
    const war = createFakeReplayWar({ checkpointCount: 3 })
    war.setLoadCheckpointImpl(async () => { throw boom })
    activeWarStore.setActiveWar({ kind: 'ReplayWar', war })

    doc.dispatch('keydown', createKeyEvent('3'))
    doc.dispatch('keyup', createKeyEvent('3'))
    await flushAsync()

    assert.equal(unhandledCount, 0)
    assert.equal(env.warnCalls.length, 1)
    assert.equal(env.warnCalls[0][0], 'WarSessionController replay keyboard command failed.')
    assert.equal(env.warnCalls[0][1], boom)
    assert.equal(env.blockEvents.length, 2)
    assert.equal(env.blockEvents[0][0], 'open')
    assert.equal(env.blockEvents[0][1].title, `text:${TextType.B0088}`)
    assert.equal(env.blockEvents[0][1].content, `text:${TextType.A0040}`)
    assert.deepEqual(env.blockEvents[1], ['close'])
  } finally {
    process.off('unhandledRejection', onUnhandled)
    controller.resetForTest()
    activeWarStore.reset()
  }
})

test('all 7 legacy panels have zero duplicate M4 side-effect listeners or calls', () => {
  const mpwTop = readFileSync(path.join(srcDir, 'multiPlayerWar/view/MpwTopPanel.ts'), 'utf8')
  const mpwSide = readFileSync(path.join(srcDir, 'multiPlayerWar/view/MpwSidePanel.ts'), 'utf8')
  const spwTop = readFileSync(path.join(srcDir, 'singlePlayerWar/view/SpwTopPanel.ts'), 'utf8')
  const spwSide = readFileSync(path.join(srcDir, 'singlePlayerWar/view/SpwSidePanel.ts'), 'utf8')
  const rwTop = readFileSync(path.join(srcDir, 'replayWar/view/RwTopPanel.ts'), 'utf8')
  const hrwTop = readFileSync(path.join(srcDir, 'halfwayReplayWar/view/HrwTopPanel.ts'), 'utf8')
  const meTop = readFileSync(path.join(srcDir, 'mapEditors/views/MeTopPanel.ts'), 'utf8')

  for (const [name, content] of [
    ['MpwTopPanel', mpwTop],
    ['MpwSidePanel', mpwSide],
    ['SpwTopPanel', spwTop],
    ['SpwSidePanel', spwSide],
    ['RwTopPanel', rwTop],
    ['HrwTopPanel', hrwTop],
    ['MeTopPanel', meTop],
  ]) {
    assert.doesNotMatch(content, /playCoBgmWithWar/, `${name} must not call playCoBgmWithWar`)
    assert.doesNotMatch(content, /reqMpwCommonHandleBoot/, `${name} must not call reqMpwCommonHandleBoot`)
    assert.doesNotMatch(content, /MouseRightButtonClicked/, `${name} must not listen to MouseRightButtonClicked`)
    assert.doesNotMatch(content, /_setKeyboardListener/, `${name} must not register _setKeyboardListener`)
  }

  // SpwSidePanel must still dispatch SpwRetractStateLoaded after undo/redo
  assert.match(spwSide, /dispatch\("SpwRetractStateLoaded"\)/)

  // MeTopPanel must not subscribe to TimeTick or call getSelfMapEditorAutoSaveTime / reqMeSubmitNormalMap
  assert.doesNotMatch(meTop, /TimeTick/)
  assert.doesNotMatch(meTop, /getSelfMapEditorAutoSaveTime/)
  assert.doesNotMatch(meTop, /reqMeSubmitNormalMap/)

  // RwTopPanel and HrwTopPanel must delegate replay commands to AppSessions_WarSessionController
  for (const [name, content] of [['RwTopPanel', rwTop], ['HrwTopPanel', hrwTop]]) {
    assert.match(content, /AppSessions_WarSessionController\.replayRewindAction/, name)
    assert.match(content, /AppSessions_WarSessionController\.replayRewindTurn/, name)
    assert.match(content, /AppSessions_WarSessionController\.replayRewindBegin/, name)
    assert.match(content, /AppSessions_WarSessionController\.replayForwardAction/, name)
    assert.match(content, /AppSessions_WarSessionController\.replayForwardTurn/, name)
    assert.match(content, /AppSessions_WarSessionController\.replayForwardEnd/, name)
    assert.match(content, /AppSessions_WarSessionController\.replayPlay\(/, name)
    assert.match(content, /AppSessions_WarSessionController\.replayPause\(/, name)
    assert.match(content, /AppSessions_WarSessionController\.replayPlaySingleAction/, name)
    assert.doesNotMatch(content, /CommonBlockPanel/, name)
  }
})
