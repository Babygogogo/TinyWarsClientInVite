import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'
import { loadInternalModules } from './helpers/load-modules.mjs'

const internalPath = new URL('../src/internal.ts', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')

async function createBackControllerEnv() {
  const load = await loadInternalModules()
  const internal = await load(internalPath)
  const back = internal.AppSessions_NavigationBackController
  const nav = internal.AppSessions_NavigationStore
  const surface = internal.UiBridges_CanvasSurfaceBridge
  const blockStore = internal.AppSessions_BlockStore
  const DisplayLayerId = internal.Graphics_Constants.DisplayLayerId
  const sounds = internal.Sounds_Constants

  back.resetForTest()
  nav.resetForTest()
  surface.resetForTest()
  blockStore.resetForTest()

  const events = []
  const timers = new Map()
  let nextTimerId = 1
  let nowMs = 1_000_000
  let popStateHandler = null
  let popStateListenerCount = 0
  let swipeGuardHandlers = null
  let swipeGuardListenerCount = 0
  let windowBackHook = null
  let windowBackBindCount = 0
  let windowBackUnbindCount = 0

  back.setRuntimeAdapterForTest({
    pushSentinel: state => {
      events.push(['pushSentinel', state])
    },
    addPopStateListener: listener => {
      popStateHandler = listener
      ++popStateListenerCount
      return () => {
        if (popStateHandler === listener) {
          popStateHandler = null
        }
        --popStateListenerCount
      }
    },
    addSwipeGuardListeners: handlers => {
      swipeGuardHandlers = handlers
      ++swipeGuardListenerCount
      return () => {
        if (swipeGuardHandlers === handlers) {
          swipeGuardHandlers = null
        }
        --swipeGuardListenerCount
      }
    },
    bindWindowBackHook: handler => {
      windowBackHook = handler
      ++windowBackBindCount
      return () => {
        ++windowBackUnbindCount
        if (windowBackHook === handler) {
          windowBackHook = null
        }
      }
    },
    getNow: () => nowMs,
    setTimer: (callback, delayMs) => {
      const id = nextTimerId++
      timers.set(id, { callback, delayMs })
      events.push(['setTimer', id, delayMs])
      return id
    },
    clearTimer: timerId => {
      timers.delete(timerId)
      events.push(['clearTimer', timerId])
    },
    showToast: text => {
      events.push(['showToast', text])
    },
    getRootExitWarningText: () => 'A0194:PressBackAgainToExit',
    playCancelSfx: () => {
      events.push(['playCancelSfx', sounds.ShortSfxCode.ButtonCancel01])
    },
    closeMapPreview: () => {
      events.push(['closeMapPreview'])
    },
  })

  function firePopState() {
    popStateHandler?.()
  }

  function makeTouchEvent(touches, options = {}) {
    let prevented = false
    return {
      touches,
      changedTouches: options.changedTouches ?? touches,
      target: options.target ?? null,
      cancelable: options.cancelable ?? true,
      preventDefault() {
        prevented = true
      },
      get prevented() {
        return prevented
      },
    }
  }

  function fireTouchStart(touches, options) {
    const ev = makeTouchEvent(touches, options)
    swipeGuardHandlers?.onTouchStart(ev)
    return ev
  }

  function fireTouchMove(touches, options) {
    const ev = makeTouchEvent(touches, options)
    swipeGuardHandlers?.onTouchMove(ev)
    return ev
  }

  function fireTouchEnd(touches = [], options) {
    const ev = makeTouchEvent(touches, options)
    swipeGuardHandlers?.onTouchEnd(ev)
    return ev
  }

  function fireTouchCancel(touches = [], options) {
    const ev = makeTouchEvent(touches, options)
    swipeGuardHandlers?.onTouchCancel(ev)
    return ev
  }

  function fireNextTimer() {
    const first = timers.entries().next()
    if (first.done) {
      return false
    }
    const [id, entry] = first.value
    timers.delete(id)
    entry.callback()
    return true
  }

  function cleanup() {
    back.resetForTest()
    nav.resetForTest()
    surface.resetForTest()
    blockStore.resetForTest()
  }

  return {
    back,
    nav,
    surface,
    blockStore,
    DisplayLayerId,
    events,
    timers,
    advanceNow: deltaMs => {
      nowMs += deltaMs
    },
    firePopState,
    fireTouchStart,
    fireTouchMove,
    fireTouchEnd,
    fireTouchCancel,
    fireNextTimer,
    getPopStateListenerCount: () => popStateListenerCount,
    getSwipeGuardListenerCount: () => swipeGuardListenerCount,
    getWindowBackHook: () => windowBackHook,
    getWindowBackBindCount: () => windowBackBindCount,
    getWindowBackUnbindCount: () => windowBackUnbindCount,
    cleanup,
  }
}

test('NavigationBackController enforces 6-level priority matrix across all back sources', async () => {
  const env = await createBackControllerEnv()
  try {
    // ------------------------------------------------------------------
    // Priority 1: Active legacy modal panels
    // ------------------------------------------------------------------
    env.nav.resetStack([
      { type: 'Lobby' },
      { type: 'LobbyMenu', menu: 'Mcr' },
      { type: 'MpwMyRoomList' },
    ])
    env.nav.pushOverlay({ overlayId: 'ov-under', panelId: 'OvUnder', dismissibleByEscape: true })
    env.surface.setMapPreviewActive(true)
    env.surface.setActiveLegacyModalPanelIds(['CommonConfirmPanel'])

    // Escape yields to legacy keyboard manager.
    assert.equal(env.back.requestBack('escape'), 'yieldToLegacy')
    assert.equal(env.events.length, 0)
    assert.equal(env.nav.getOverlayStack().length, 1)

    // Without legacyModalBackHandler registered -> blocked, never penetrates.
    for (const source of ['browserPopState', 'apkBack', 'ui']) {
      assert.equal(env.back.requestBack(source), 'blocked')
    }
    assert.equal(env.nav.getOverlayStack().length, 1)
    assert.equal(env.nav.getCurrentRoute().type, 'MpwMyRoomList')

    // Handler returning "none" while modalIds non-empty -> still blocked (never penetrates).
    let legacyResult = 'none'
    const releaseLegacy1 = env.back.setLegacyModalBackHandler(() => legacyResult)
    assert.equal(env.back.requestBack('browserPopState'), 'blocked')
    assert.equal(env.back.requestBack('apkBack'), 'blocked')
    assert.equal(env.back.requestBack('ui'), 'blocked')

    // Handler returning "blocked" -> blocked.
    legacyResult = 'blocked'
    assert.equal(env.back.requestBack('browserPopState'), 'blocked')

    // Handler returning "consumed" -> consumed.
    legacyResult = 'consumed'
    assert.equal(env.back.requestBack('browserPopState'), 'consumed')
    assert.equal(env.back.requestBack('apkBack'), 'consumed')
    assert.equal(env.back.requestBack('ui'), 'consumed')

    // Handler throwing -> caught and blocked.
    const releaseLegacy2 = env.back.setLegacyModalBackHandler(() => {
      throw new Error('legacy modal boom')
    })
    // Stale releaseLegacy1 must NOT clear legacy2.
    releaseLegacy1()
    assert.equal(env.back.requestBack('apkBack'), 'blocked')
    releaseLegacy2()

    // ------------------------------------------------------------------
    // Priority 2: MapPreview
    // ------------------------------------------------------------------
    env.surface.setActiveLegacyModalPanelIds([])
    const blockId = env.nav.pushOverlay({
      overlayId: 'ov-block',
      panelId: 'CommonBlockPanel',
      blocking: true,
      dismissibleByEscape: false,
    })
    assert.equal(env.back.requestBack('escape'), 'blocked')
    assert.equal(env.back.requestBack('browserPopState'), 'blocked')
    assert.equal(env.events.filter(e => e[0] === 'closeMapPreview').length, 0)

    env.nav.closeOverlay(blockId)
    assert.equal(env.back.requestBack('escape'), 'consumed')
    assert.equal(env.back.requestBack('browserPopState'), 'consumed')
    assert.equal(env.events.filter(e => e[0] === 'closeMapPreview').length, 2)
    assert.equal(env.nav.getOverlayStack().length, 1)

    // ------------------------------------------------------------------
    // Priority 3: React overlay stack (escape vs back close reason)
    // ------------------------------------------------------------------
    env.surface.setMapPreviewActive(false)
    const dismissed = []
    env.nav.clearOverlays()
    env.nav.pushOverlay({
      overlayId: 'ov-1',
      panelId: 'Modal1',
      dismissibleByEscape: true,
      onDismiss: r => dismissed.push(['ov-1', r]),
    })
    env.nav.pushOverlay({
      overlayId: 'ov-float',
      panelId: 'Float',
      blocking: false,
      dismissibleByEscape: false,
    })
    // Non-blocking non-dismissible skips down to ov-1.
    assert.equal(env.back.requestBack('escape'), 'consumed')
    assert.deepEqual(dismissed, [['ov-1', 'escape']])

    for (const source of ['browserPopState', 'apkBack', 'ui']) {
      env.nav.pushOverlay({
        overlayId: `ov-${source}`,
        panelId: 'Modal',
        dismissibleByEscape: true,
        onDismiss: r => dismissed.push([source, r]),
      })
      assert.equal(env.back.requestBack(source), 'consumed')
    }
    assert.deepEqual(dismissed, [
      ['ov-1', 'escape'],
      ['browserPopState', 'back'],
      ['apkBack', 'back'],
      ['ui', 'back'],
    ])

    // Blocking non-dismissible blocks lower dismissible overlay.
    env.nav.pushOverlay({
      overlayId: 'ov-lower',
      panelId: 'Lower',
      dismissibleByEscape: true,
      onDismiss: r => dismissed.push(['ov-lower', r]),
    })
    env.nav.pushOverlay({
      overlayId: 'ov-hard-block',
      panelId: 'HardBlock',
      blocking: true,
      dismissibleByEscape: false,
    })
    assert.equal(env.back.requestBack('escape'), 'blocked')
    assert.equal(env.back.requestBack('browserPopState'), 'blocked')
    assert.equal(env.back.requestBack('apkBack'), 'blocked')
    assert.equal(env.back.requestBack('ui'), 'blocked')
    env.nav.clearOverlays()

    // ------------------------------------------------------------------
    // Priority 4: All 5 war routes
    // ------------------------------------------------------------------
    const warRoutes = [
      { type: 'MultiPlayerWar', warId: 1 },
      { type: 'SinglePlayerWar', slotIndex: 0 },
      { type: 'ReplayWar', replayId: 2 },
      { type: 'HalfwayReplayWar', warId: 3 },
      { type: 'MapEditorWar', slotIndex: 4, isReview: false },
    ]
    for (const warRoute of warRoutes) {
      env.nav.resetRoute(warRoute, { force: true })
      assert.equal(env.back.requestBack('escape'), 'yieldToWar', `${warRoute.type} escape`)
      assert.equal(env.back.requestBack('ui'), 'noop', `${warRoute.type} ui`)
      assert.equal(env.back.requestBack('browserPopState'), 'rootWarning', `${warRoute.type} browserPopState`)
      assert.equal(env.back.requestBack('apkBack'), 'exitAllowed', `${warRoute.type} apkBack`)
      assert.equal(env.nav.getCurrentRoute().type, warRoute.type)
    }

    // Registered warBackHandler overrides war route behavior when returning consumed/blocked.
    const warCalls = []
    let warReply = 'consumed'
    const releaseWar1 = env.back.setWarBackHandler(source => {
      warCalls.push(source)
      return warReply
    })
    assert.equal(env.back.requestBack('escape'), 'consumed')
    warReply = 'blocked'
    assert.equal(env.back.requestBack('browserPopState'), 'blocked')
    warReply = 'none'
    assert.equal(env.back.requestBack('escape'), 'yieldToWar')
    assert.equal(env.back.requestBack('apkBack'), 'exitAllowed')
    assert.deepEqual(warCalls, ['escape', 'browserPopState', 'escape', 'apkBack'])

    // Reference-guarded release handle does not clear newer handler.
    const releaseWar2 = env.back.setWarBackHandler(() => 'blocked')
    releaseWar1()
    assert.equal(env.back.requestBack('escape'), 'blocked')
    releaseWar2()
    assert.equal(env.back.requestBack('escape'), 'yieldToWar')

    // ------------------------------------------------------------------
    // Priority 5: Non-root routes + SFX deduplication + fallback parent
    // ------------------------------------------------------------------
    env.events.length = 0
    env.nav.resetStack([
      { type: 'Lobby' },
      { type: 'LobbyMenu', menu: 'Mcr' },
      { type: 'MpwMyRoomList' },
    ])
    assert.equal(env.back.requestBack('escape'), 'consumed')
    assert.equal(env.nav.getCurrentRoute().type, 'LobbyMenu')
    assert.equal(env.events.filter(e => e[0] === 'playCancelSfx').length, 1)

    // "ui" source does NOT double-play cancel SFX.
    assert.equal(env.back.requestBack('ui'), 'consumed')
    assert.equal(env.nav.getCurrentRoute().type, 'Lobby')
    assert.equal(env.events.filter(e => e[0] === 'playCancelSfx').length, 1)

    // Single-item non-root stack uses fallbackParent.
    env.nav.resetRoute({ type: 'RlwCamp' })
    assert.equal(env.back.requestBack('browserPopState'), 'consumed')
    assert.equal(env.nav.getCurrentRoute().type, 'RlwCampaignList')
    assert.equal(env.events.filter(e => e[0] === 'playCancelSfx').length, 2)

    assert.equal(env.back.requestBack('apkBack'), 'consumed')
    assert.deepEqual({ ...env.nav.getCurrentRoute() }, { type: 'LobbyMenu', menu: 'Spm' })
    assert.equal(env.events.filter(e => e[0] === 'playCancelSfx').length, 3)

    // ------------------------------------------------------------------
    // Priority 6: Root routes
    // ------------------------------------------------------------------
    for (const rootRoute of [{ type: 'Boot' }, { type: 'Login' }, { type: 'Lobby' }]) {
      env.nav.resetRoute(rootRoute, { force: true })
      assert.equal(env.back.requestBack('escape'), 'noop')
      assert.equal(env.back.requestBack('ui'), 'noop')
      assert.equal(env.back.requestBack('apkBack'), 'exitAllowed')
      assert.equal(env.back.requestBack('browserPopState'), 'rootWarning')
    }
  } finally {
    env.cleanup()
  }
})

test('NavigationBackController popstate single-sentinel state machine handles re-arm, 2s window, timeout, state change cancel, and exit', async () => {
  const env = await createBackControllerEnv()
  try {
    env.nav.resetStack([{ type: 'Lobby' }, { type: 'LobbyMenu', menu: 'Mcr' }])

    // 1. Install arms sentinel and pushes once.
    const u1 = env.back.installBrowserBackSentinel()
    const u2 = env.back.installBrowserBackSentinel()
    assert.equal(u1, u2)
    assert.equal(env.back.getSentinelState(), 'armed')
    assert.equal(env.back.isBrowserBackSentinelInstalled(), true)
    assert.equal(env.getPopStateListenerCount(), 1)
    assert.equal(env.getSwipeGuardListenerCount(), 1)
    assert.deepEqual(env.events, [['pushSentinel', env.back.SENTINEL_STATE]])

    // 2. Non-root popstate consumes route, plays SFX, and immediately re-pushes sentinel.
    env.events.length = 0
    env.firePopState()
    assert.equal(env.nav.getCurrentRoute().type, 'Lobby')
    assert.equal(env.back.getSentinelState(), 'armed')
    assert.equal(env.events.filter(e => e[0] === 'pushSentinel').length, 1)
    assert.equal(env.events.filter(e => e[0] === 'playCancelSfx').length, 1)

    // 3. Root first popstate shows A0194 toast, enters awaitingSecondExit, starts 2000ms timer, does NOT push sentinel.
    env.events.length = 0
    env.firePopState()
    assert.equal(env.back.getSentinelState(), 'awaitingSecondExit')
    assert.deepEqual(env.events, [
      ['showToast', 'A0194:PressBackAgainToExit'],
      ['setTimer', 1, 2000],
    ])

    // 4. Timeout after 2000ms re-pushes sentinel and restores armed.
    env.events.length = 0
    assert.equal(env.fireNextTimer(), true)
    assert.equal(env.back.getSentinelState(), 'armed')
    assert.deepEqual(env.events, [['pushSentinel', env.back.SENTINEL_STATE]])

    // 5. Navigating away from root during 2s window cancels timer and re-arms sentinel.
    env.firePopState()
    assert.equal(env.back.getSentinelState(), 'awaitingSecondExit')
    env.events.length = 0
    env.nav.pushRoute({ type: 'LobbyMenu', menu: 'Spm' })
    assert.equal(env.back.getSentinelState(), 'armed')
    assert.equal(env.timers.size, 0)
    assert.equal(env.events.filter(e => e[0] === 'clearTimer').length, 1)
    assert.equal(env.events.filter(e => e[0] === 'pushSentinel').length, 1)

    // 6. Opening overlay / MapPreview / legacy modal during 2s window cancels timer and re-arms sentinel.
    env.nav.resetRoute({ type: 'Lobby' })
    for (const openFloating of [
      () => env.nav.pushOverlay({ overlayId: 'ov', panelId: 'Modal' }),
      () => env.surface.setMapPreviewActive(true),
      () => env.surface.setActiveLegacyModalPanelIds(['CommonConfirmPanel']),
    ]) {
      env.firePopState()
      assert.equal(env.back.getSentinelState(), 'awaitingSecondExit')
      env.events.length = 0
      openFloating()
      assert.equal(env.back.getSentinelState(), 'armed')
      assert.equal(env.timers.size, 0)
      assert.equal(env.events.filter(e => e[0] === 'clearTimer').length, 1)
      assert.equal(env.events.filter(e => e[0] === 'pushSentinel').length, 1)
      env.nav.clearOverlays()
      env.surface.setMapPreviewActive(false)
      env.surface.setActiveLegacyModalPanelIds([])
    }

    // 7. Second popstate at root within 2s allows exit (does NOT push sentinel, clears timer).
    env.firePopState()
    assert.equal(env.back.getSentinelState(), 'awaitingSecondExit')
    env.events.length = 0
    env.firePopState()
    assert.equal(env.back.getSentinelState(), 'inactive')
    assert.equal(env.timers.size, 0)
    assert.equal(env.events.filter(e => e[0] === 'clearTimer').length, 1)
    assert.equal(env.events.filter(e => e[0] === 'pushSentinel').length, 0)

    // Uninstall cleans up listeners.
    u1()
    assert.equal(env.back.isBrowserBackSentinelInstalled(), false)
    assert.equal(env.getPopStateListenerCount(), 0)
    assert.equal(env.getSwipeGuardListenerCount(), 0)
  } finally {
    env.cleanup()
  }
})

test('NavigationBackController binds window.TW_HANDLE_BACK_BUTTON and protects external replacement on cleanup', async () => {
  const mockWin = {
    URL,
    Number,
    location: { href: 'https://tinywars.example/' },
    history: { pushState() {} },
    addEventListener() {},
    removeEventListener() {},
  }
  const load = await loadInternalModules({ window: mockWin })
  const internal = await load(internalPath)
  const back = internal.AppSessions_NavigationBackController
  const nav = internal.AppSessions_NavigationStore
  const surface = internal.UiBridges_CanvasSurfaceBridge

  try {
    back.resetForTest()
    nav.resetForTest()
    surface.resetForTest()

    const uninstall = back.install({ enableBrowserBackSentinel: true })
    assert.equal(typeof mockWin.TW_HANDLE_BACK_BUTTON, 'function')

    // Root route -> false.
    nav.resetRoute({ type: 'Lobby' })
    assert.equal(mockWin.TW_HANDLE_BACK_BUTTON(), false)

    // Non-root route -> true and pops.
    nav.pushRoute({ type: 'LobbyMenu', menu: 'Mcr' })
    assert.equal(mockWin.TW_HANDLE_BACK_BUTTON(), true)
    assert.equal(nav.getCurrentRoute().type, 'Lobby')

    // Blocked legacy modal -> true.
    surface.setActiveLegacyModalPanelIds(['CommonBlockPanel'])
    assert.equal(mockWin.TW_HANDLE_BACK_BUTTON(), true)
    surface.setActiveLegacyModalPanelIds([])

    // Uninstall deletes our own hook.
    uninstall()
    assert.equal('TW_HANDLE_BACK_BUTTON' in mockWin, false)

    // External replacement is NOT deleted on uninstall.
    back.install({ enableBrowserBackSentinel: false })
    assert.equal(typeof mockWin.TW_HANDLE_BACK_BUTTON, 'function')
    const externalHook = () => true
    mockWin.TW_HANDLE_BACK_BUTTON = externalHook
    back.resetForTest()
    assert.equal(mockWin.TW_HANDLE_BACK_BUTTON, externalHook)
  } finally {
    back.resetForTest()
    nav.resetForTest()
    surface.resetForTest()
  }
})

test('UiPanel.triggerBackAsEscape handles escape listener, isolated custom keyboard listener, block panel, and close animation', () => {
  const sfxCalls = []
  let kbManagerCallCount = 0
  let closePanelCalls = 0
  const Escape = 42

  const internalLegacy = {
    Notifications_Dispatcher: { addEventListeners() {}, removeEventListeners() {} },
    Keyboard_KbManager: {
      addListener() { ++kbManagerCallCount },
      deleteListener() { ++kbManagerCallCount },
    },
    Keyboard_KbTypes: { KeyCode: { Escape } },
    Helpers_PointerInput: { PointerEventType: { Tap: 1, Press: 2 }, MouseStyleType: { Pointer: 1 } },
    Helpers_Misc: { getExisted: v => v, newError: m => new Error(m) },
    AuxiliaryTypes_TaskQueue: {
      TaskQueue: class { addTask(fn) { return Promise.resolve().then(fn) } },
    },
    Ui_Components_UiContainer: { UiContainer: class {} },
    Ui_Components_UiPromptedInput: { UiPromptedInput: class {} },
    Ui_Components_UiTextInput: { UiTextInput: class {} },
    Ui_Components_UiButton: { UiButton: class {} },
    GamePanels_Manager: { closePanel: () => { ++closePanelCalls } },
    Tween_Executor: { Executor: { reset() {}, removeTweens() {}, get: () => ({ to() { return this } }) } },
    Helpers_AppEnv: { isDevelopClient: () => false },
    Stages_StageManager: { getStage: () => ({ stageWidth: 960, stageHeight: 540 }) },
    Logger: { log() {} },
    Sounds_SoundPlayer: { playShortSfx: code => sfxCalls.push(code) },
    Sounds_Constants: { ShortSfxCode: { ButtonCancel01: 100008 } },
    Graphics_Constants: { Tween: { DefaultDuration: 200 } },
    Timer_TimerModel: { wait: async () => {} },
  }

  function loadTsModule(relPath) {
    const code = ts.transpileModule(
      readFileSync(new URL(relPath, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const ctx = {
      exports: {},
      Set,
      Map,
      Promise,
      Object,
      Error,
      require: () => internalLegacy,
    }
    vm.runInNewContext(code, ctx)
    return ctx.exports
  }

  const openableMod = loadTsModule('../src/ui/components/UiOpenableComponent.ts')
  internalLegacy.Ui_Components_UiOpenableComponent = openableMod
  const panelMod = loadTsModule('../src/ui/components/UiPanel.ts')
  const { UiPanel } = panelMod

  // 1. Default _enableKeyEscapeToClosePanel -> plays ButtonCancel01, closes panel, returns "consumed".
  class DefaultEscapePanel extends UiPanel {
    constructor() {
      super()
      this._enableKeyEscapeToClosePanel()
      this.setPanelConfig({ panelId: 'DefaultEscapePanel' })
    }
  }
  const p1 = new DefaultEscapePanel()
  assert.equal(p1.triggerBackAsEscape(), 'consumed')
  assert.deepEqual(sfxCalls, [100008])
  assert.equal(closePanelCalls, 1)

  // 2. Custom _enableKeyEscapeToClosePanel(callback) -> invokes callback without double SFX, returns "consumed".
  let customEscCalls = 0
  class CustomEscapePanel extends UiPanel {
    constructor() {
      super()
      this._enableKeyEscapeToClosePanel(() => { ++customEscCalls })
    }
  }
  const p2 = new CustomEscapePanel()
  assert.equal(p2.triggerBackAsEscape(), 'consumed')
  assert.equal(customEscCalls, 1)
  assert.equal(sfxCalls.length, 1)
  assert.equal(closePanelCalls, 1)

  // 3. Custom _setKeyboardListener: isolated single-panel Escape invocation (never hits Keyboard_KbManager).
  const receivedEvents = []
  class HandledKeyboardPanel extends UiPanel {
    constructor(shouldHandle) {
      super()
      this._setKeyboardListener({
        thisObject: this,
        callback(eventData) {
          receivedEvents.push({
            self: this,
            hasEscapeNew: eventData.newKeys.has(Escape),
            hasEscapeAll: eventData.allKeys.has(Escape),
          })
          if (shouldHandle) {
            eventData.isHandled = true
          }
        },
      })
    }
  }
  const p3 = new HandledKeyboardPanel(true)
  assert.equal(p3.triggerBackAsEscape(), 'consumed')
  assert.equal(receivedEvents.length, 1)
  assert.equal(receivedEvents[0].self, p3)
  assert.equal(receivedEvents[0].hasEscapeNew, true)
  assert.equal(receivedEvents[0].hasEscapeAll, true)
  assert.equal(kbManagerCallCount, 0)

  const p4 = new HandledKeyboardPanel(false)
  assert.equal(p4.triggerBackAsEscape(), 'blocked')
  assert.equal(kbManagerCallCount, 0)

  // 4. Panel with no Escape/keyboard listener (e.g. CommonBlockPanel) -> "blocked".
  class BlockPanel extends UiPanel {}
  const p5 = new BlockPanel()
  assert.equal(p5.triggerBackAsEscape(), 'blocked')

  // 5. Panel currently playing close animation -> "blocked" without invoking callback.
  const p6 = new CustomEscapePanel()
  p6._setIsShowingCloseAnimation(true)
  assert.equal(p6.triggerBackAsEscape(), 'blocked')
  assert.equal(customEscCalls, 1)
})

test('NavigationBackController integrates with real WarInputController across Escape, browserPopState, and apkBack', async () => {
  const load = await loadInternalModules()
  const internal = await load(internalPath)
  const back = internal.AppSessions_NavigationBackController
  const nav = internal.AppSessions_NavigationStore
  const surface = internal.UiBridges_CanvasSurfaceBridge
  const activeWarStore = internal.AppSessions_ActiveWarStore
  const warInput = internal.AppSessions_WarInputController
  const { StateId } = internal.ActionPlanners_Constants
  const { DrawerMode } = internal.MapEditors_Constants

  back.resetForTest()
  nav.resetForTest()
  surface.resetForTest()
  activeWarStore.reset()
  warInput.resetForTest()

  const sfxCalls = []
  const toasts = []
  let popStateHandler = null
  back.setRuntimeAdapterForTest({
    pushSentinel: () => {},
    addPopStateListener: listener => {
      popStateHandler = listener
      return () => {
        if (popStateHandler === listener) popStateHandler = null
      }
    },
    addSwipeGuardListeners: () => () => {},
    bindWindowBackHook: () => () => {},
    setTimer: () => 1,
    clearTimer: () => {},
    showToast: text => { toasts.push(text) },
    getRootExitWarningText: () => 'A0194:PressBackAgainToExit',
    playCancelSfx: () => {},
    closeMapPreview: () => {},
  })
  warInput.setRuntimeAdapterForTest({
    playShortSfx: code => { sfxCalls.push(code) },
  })

  try {
    back.install({ enableBrowserBackSentinel: true })
    warInput.install()

    const makeEscapeEvent = () => {
      let prevented = false
      let stopped = false
      return {
        key: 'Escape',
        defaultPrevented: false,
        isComposing: false,
        preventDefault() { prevented = true },
        stopPropagation() { stopped = true },
        get prevented() { return prevented },
        get stopped() { return stopped },
      }
    }

    // Ordinary war: non-Idle cancels on Escape / popstate / apkBack
    let cancelCount = 0
    const spwWar = {
      isRunning: true,
      isEnded: false,
      isExecuting: false,
      planner: {
        stateId: StateId.ChoosingUnitMovePath,
        isRequesting: false,
        getStateId() { return this.stateId },
        checkIsStateRequesting() { return this.isRequesting },
        cancelCurrentState() {
          ++cancelCount
          this.stateId = StateId.Idle
        },
      },
      getIsRunning() { return this.isRunning },
      getIsEnded() { return this.isEnded },
      getIsExecutingAction() { return this.isExecuting },
      getActionPlanner() { return this.planner },
    }
    nav.resetRoute({ type: 'SinglePlayerWar', slotIndex: 0 }, { force: true })
    activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war: spwWar })

    const esc1 = makeEscapeEvent()
    assert.equal(back.handleDomEscape(esc1), 'consumed')
    assert.equal(esc1.prevented, true)
    assert.equal(esc1.stopped, true)
    assert.equal(cancelCount, 1)

    // Idle war yields Escape and falls through to rootWarning on popstate
    const esc2 = makeEscapeEvent()
    assert.equal(back.handleDomEscape(esc2), 'yieldToWar')
    assert.equal(esc2.prevented, false)
    assert.equal(back.requestBack('apkBack'), 'exitAllowed')
    popStateHandler?.()
    assert.equal(back.getSentinelState(), 'awaitingSecondExit')
    assert.deepEqual(toasts, ['A0194:PressBackAgainToExit'])

    // Executing / requesting war blocks Escape and falls through on apkBack
    spwWar.planner.stateId = StateId.ChoosingUnitMovePath
    spwWar.isExecuting = true
    const esc3 = makeEscapeEvent()
    assert.equal(back.handleDomEscape(esc3), 'blocked')
    assert.equal(esc3.prevented, true)
    assert.equal(esc3.stopped, true)
    assert.equal(back.handleNativeBack(), false)

    spwWar.isExecuting = false
    spwWar.planner.isRequesting = true
    const esc4 = makeEscapeEvent()
    assert.equal(back.handleDomEscape(esc4), 'blocked')
    assert.equal(esc4.prevented, true)
    assert.equal(esc4.stopped, true)
    assert.equal(back.handleNativeBack(), false)

    // MapEditorWar: non-Preview sets Preview + plays cancel SFX across all 3 sources
    const editorWar = {
      isRunning: true,
      isEnded: false,
      drawer: {
        mode: DrawerMode.DrawTileBase,
        getMode() { return this.mode },
        setModePreview() { this.mode = DrawerMode.Preview },
      },
      getIsRunning() { return this.isRunning },
      getIsEnded() { return this.isEnded },
      getDrawer() { return this.drawer },
    }
    nav.resetRoute({ type: 'MapEditorWar', slotIndex: 1, isReview: false }, { force: true })
    activeWarStore.setActiveWar({ kind: 'MapEditorWar', war: editorWar })

    const esc5 = makeEscapeEvent()
    assert.equal(back.handleDomEscape(esc5), 'consumed')
    assert.equal(editorWar.drawer.mode, DrawerMode.Preview)
    assert.equal(sfxCalls.length, 1)

    editorWar.drawer.mode = DrawerMode.DrawUnit
    assert.equal(back.handleNativeBack(), true)
    assert.equal(editorWar.drawer.mode, DrawerMode.Preview)
    assert.equal(sfxCalls.length, 2)

    // Preview mode yields Escape and triggers rootWarning on popstate after sentinel is re-armed
    back.resetForTest()
    back.install({ enableBrowserBackSentinel: true })
    warInput.resetForTest()
    warInput.setRuntimeAdapterForTest({
      playShortSfx: code => { sfxCalls.push(code) },
    })
    warInput.install()
    const esc6 = makeEscapeEvent()
    assert.equal(back.handleDomEscape(esc6), 'yieldToWar')
    assert.equal(back.requestBack('browserPopState'), 'rootWarning')
  } finally {
    warInput.resetForTest()
    activeWarStore.reset()
    back.resetForTest()
    nav.resetForTest()
    surface.resetForTest()
  }
})

test('NavigationBackController lets Priority 0a (Top error) penetrate Priority 0b (Block) and respects non-error layer 0', async () => {
  const env = await createBackControllerEnv()
  try {
    let legacyBackCalls = 0
    let legacyBackReply = 'consumed'
    env.back.setLegacyModalBackHandler(() => {
      ++legacyBackCalls
      return legacyBackReply
    })

    const releaseBlock = env.blockStore.acquireBlock({ title: 'Busy', content: 'Wait' })

    // Non-error React overlay with default layer 0 (Top) must NOT penetrate Block.
    env.nav.pushOverlay({
      overlayId: 'regularTopLayer',
      panelId: 'RegularModal',
      layer: env.DisplayLayerId.Top,
      blocking: true,
      dismissibleByEscape: true,
    })
    for (const source of ['escape', 'browserPopState', 'apkBack', 'ui']) {
      assert.equal(env.back.requestBack(source), 'blocked')
    }
    assert.equal(env.nav.getOverlayStack().length, 1)
    assert.equal(legacyBackCalls, 0)

    // Legacy CommonErrorPanel (Top) penetrates Block.
    const legacyErrSeq = env.surface.allocateModalOrderSeq()
    env.surface.setActiveLegacyPanelState({
      foregroundPanelIds: ['CommonErrorPanel'],
      modalPanelIds: ['CommonErrorPanel'],
      topErrorOrderSeq: legacyErrSeq,
    })
    assert.equal(env.back.requestBack('escape'), 'yieldToLegacy')
    assert.equal(legacyBackCalls, 0)

    for (const source of ['browserPopState', 'apkBack', 'ui']) {
      legacyBackReply = 'consumed'
      assert.equal(env.back.requestBack(source), 'consumed')
      legacyBackReply = 'blocked'
      assert.equal(env.back.requestBack(source), 'blocked')
    }
    assert.equal(legacyBackCalls, 6)

    // React CommonErrorPanel (Top) with higher orderSeq penetrates both Legacy error and Block.
    const dismissed = []
    env.nav.pushOverlay({
      overlayId: 'errEscape',
      panelId: 'CommonErrorPanel',
      source: 'override',
      layer: env.DisplayLayerId.Top,
      blocking: true,
      dismissibleByEscape: true,
      onDismiss: r => dismissed.push(['errEscape', r]),
    })
    assert.equal(env.back.requestBack('escape'), 'consumed')
    assert.deepEqual(dismissed, [['errEscape', 'escape']])

    for (const source of ['browserPopState', 'apkBack', 'ui']) {
      env.nav.pushOverlay({
        overlayId: `err-${source}`,
        panelId: 'CommonErrorPanel',
        source: 'override',
        layer: env.DisplayLayerId.Top,
        blocking: true,
        dismissibleByEscape: true,
        onDismiss: r => dismissed.push([source, r]),
      })
      assert.equal(env.back.requestBack(source), 'consumed')
    }
    assert.deepEqual(dismissed, [
      ['errEscape', 'escape'],
      ['browserPopState', 'back'],
      ['apkBack', 'back'],
      ['ui', 'back'],
    ])

    // Non-dismissible React CommonErrorPanel blocks all 4 sources without closing.
    env.nav.pushOverlay({
      overlayId: 'errLocked',
      panelId: 'CommonErrorPanel',
      source: 'override',
      layer: env.DisplayLayerId.Top,
      blocking: true,
      dismissibleByEscape: false,
    })
    for (const source of ['escape', 'browserPopState', 'apkBack', 'ui']) {
      assert.equal(env.back.requestBack(source), 'blocked')
    }
    assert.equal(env.nav.getOverlayStack().some(e => e.overlayId === 'errLocked'), true)

    // Newer Legacy CommonErrorPanel with higher orderSeq wins back over React CommonErrorPanel.
    const newerLegacyErrSeq = env.surface.allocateModalOrderSeq()
    env.surface.setActiveLegacyPanelState({
      foregroundPanelIds: ['CommonErrorPanel'],
      modalPanelIds: ['CommonErrorPanel'],
      topErrorOrderSeq: newerLegacyErrSeq,
    })
    assert.equal(env.back.requestBack('escape'), 'yieldToLegacy')
    legacyBackReply = 'consumed'
    assert.equal(env.back.requestBack('apkBack'), 'consumed')

    env.surface.setActiveLegacyPanelState({
      foregroundPanelIds: [],
      modalPanelIds: [],
      topErrorOrderSeq: 0,
    })
    releaseBlock()
  } finally {
    env.cleanup()
  }
})

test('NavigationBackController Priority 0b (Block) blocks all 4 back sources and re-arms 2s exit sentinel', async () => {
  const env = await createBackControllerEnv()
  try {
    let legacyBackCalls = 0
    env.back.setLegacyModalBackHandler(() => {
      ++legacyBackCalls
      return 'consumed'
    })

    env.nav.resetStack([{ type: 'Lobby' }, { type: 'LobbyMenu', menu: 'Mcr' }])
    env.nav.pushOverlay({ overlayId: 'ov', panelId: 'Modal', dismissibleByEscape: true })
    env.surface.setMapPreviewActive(true)
    const legacySeq = env.surface.allocateModalOrderSeq()
    env.surface.setActiveLegacyPanelState({
      foregroundPanelIds: ['LegacyModal'],
      modalPanelIds: ['LegacyModal'],
      modalMaxOrderSeq: legacySeq,
    })
    const releaseBlock = env.blockStore.acquireBlock({ title: 'Loading', content: 'Wait' })

    for (const source of ['escape', 'browserPopState', 'apkBack', 'ui']) {
      assert.equal(env.back.requestBack(source), 'blocked')
    }
    assert.equal(env.back.handleNativeBack(), true)
    let prevented = false
    let stopped = false
    const escRes = env.back.handleDomEscape({
      key: 'Escape',
      defaultPrevented: false,
      isComposing: false,
      preventDefault() { prevented = true },
      stopPropagation() { stopped = true },
    })
    assert.equal(escRes, 'blocked')
    assert.equal(prevented, true)
    assert.equal(stopped, true)
    assert.equal(legacyBackCalls, 0)
    assert.equal(env.events.filter(e => e[0] === 'closeMapPreview').length, 0)
    assert.equal(env.nav.getOverlayStack().length, 1)
    assert.equal(env.nav.getCurrentRoute().type, 'LobbyMenu')

    // Re-arming 2s root exit sentinel when Block or Legacy Top error opens.
    releaseBlock()
    env.nav.clearOverlays()
    env.surface.setMapPreviewActive(false)
    env.surface.setActiveLegacyPanelState({
      foregroundPanelIds: [],
      modalPanelIds: [],
      modalMaxOrderSeq: 0,
    })
    env.nav.resetRoute({ type: 'Lobby' }, { force: true })

    env.back.installBrowserBackSentinel()
    env.firePopState()
    assert.equal(env.back.getSentinelState(), 'awaitingSecondExit')
    env.events.length = 0
    const releaseSentinelBlock = env.blockStore.acquireBlock({ title: 'Hold', content: 'Wait' })
    assert.equal(env.back.getSentinelState(), 'armed')
    assert.equal(env.timers.size, 0)
    assert.equal(env.events.filter(e => e[0] === 'clearTimer').length, 1)
    assert.equal(env.events.filter(e => e[0] === 'pushSentinel').length, 1)
    releaseSentinelBlock()

    env.firePopState()
    assert.equal(env.back.getSentinelState(), 'awaitingSecondExit')
    env.events.length = 0
    env.surface.setActiveLegacyPanelState({
      foregroundPanelIds: ['CommonErrorPanel'],
      modalPanelIds: ['CommonErrorPanel'],
      topErrorOrderSeq: env.surface.allocateModalOrderSeq(),
    })
    assert.equal(env.back.getSentinelState(), 'armed')
    assert.equal(env.timers.size, 0)
    assert.equal(env.events.filter(e => e[0] === 'clearTimer').length, 1)
    assert.equal(env.events.filter(e => e[0] === 'pushSentinel').length, 1)
  } finally {
    env.cleanup()
  }
})

test('NavigationBackController unwinds React -> Legacy -> React and interleaved MapPreview by unified orderSeq', async () => {
  const env = await createBackControllerEnv()
  try {
    let legacyBackCalls = 0
    env.back.setLegacyModalBackHandler(() => {
      ++legacyBackCalls
      return 'consumed'
    })

    // React R1 (seq=1) -> Legacy Modal (seq=2) -> React R2 (seq=3)
    const dismissed = []
    env.nav.pushOverlay({
      overlayId: 'r1',
      panelId: 'R1',
      dismissibleByEscape: true,
      onDismiss: r => dismissed.push(['r1', r]),
    })
    env.surface.setActiveLegacyPanelState({
      foregroundPanelIds: ['LegacyM'],
      modalPanelIds: ['LegacyM'],
      modalMaxOrderSeq: env.surface.allocateModalOrderSeq(),
    })
    env.nav.pushOverlay({
      overlayId: 'r2',
      panelId: 'R2',
      dismissibleByEscape: true,
      onDismiss: r => dismissed.push(['r2', r]),
    })

    assert.equal(env.back.requestBack('browserPopState'), 'consumed')
    assert.deepEqual(dismissed, [['r2', 'back']])
    assert.equal(legacyBackCalls, 0)

    assert.equal(env.back.requestBack('escape'), 'yieldToLegacy')
    assert.equal(env.back.requestBack('apkBack'), 'consumed')
    assert.equal(legacyBackCalls, 1)
    assert.deepEqual(dismissed, [['r2', 'back']])

    env.surface.setActiveLegacyPanelState({
      foregroundPanelIds: [],
      modalPanelIds: [],
      modalMaxOrderSeq: 0,
    })
    assert.equal(env.back.requestBack('escape'), 'consumed')
    assert.deepEqual(dismissed, [['r2', 'back'], ['r1', 'escape']])

    // MapPreview(1) -> React(2, dismissible) -> first back closes React, second closes MapPreview.
    dismissed.length = 0
    env.events.length = 0
    env.surface.setMapPreviewActive(true)
    env.nav.pushOverlay({
      overlayId: 'overPreview',
      panelId: 'OverPreview',
      dismissibleByEscape: true,
      onDismiss: r => dismissed.push(['overPreview', r]),
    })
    assert.equal(env.back.requestBack('escape'), 'consumed')
    assert.deepEqual(dismissed, [['overPreview', 'escape']])
    assert.equal(env.events.filter(e => e[0] === 'closeMapPreview').length, 0)

    assert.equal(env.back.requestBack('escape'), 'consumed')
    assert.equal(env.events.filter(e => e[0] === 'closeMapPreview').length, 1)
    env.surface.setMapPreviewActive(false)

    // Legacy(1) -> MapPreview(2) -> first back closes MapPreview, second hits Legacy.
    env.events.length = 0
    legacyBackCalls = 0
    env.surface.setActiveLegacyPanelState({
      foregroundPanelIds: ['Legacy1'],
      modalPanelIds: ['Legacy1'],
      modalMaxOrderSeq: env.surface.allocateModalOrderSeq(),
    })
    env.surface.setMapPreviewActive(true)
    assert.equal(env.back.requestBack('ui'), 'consumed')
    assert.equal(env.events.filter(e => e[0] === 'closeMapPreview').length, 1)
    assert.equal(legacyBackCalls, 0)
    env.surface.setMapPreviewActive(false)
    assert.equal(env.back.requestBack('ui'), 'consumed')
    assert.equal(legacyBackCalls, 1)
    env.surface.setActiveLegacyPanelState({
      foregroundPanelIds: [],
      modalPanelIds: [],
      modalMaxOrderSeq: 0,
    })

    // MapPreview(1) -> Legacy(2) -> first back hits Legacy, second closes MapPreview.
    env.events.length = 0
    legacyBackCalls = 0
    env.surface.setMapPreviewActive(true)
    env.surface.setActiveLegacyPanelState({
      foregroundPanelIds: ['Legacy2'],
      modalPanelIds: ['Legacy2'],
      modalMaxOrderSeq: env.surface.allocateModalOrderSeq(),
    })
    assert.equal(env.back.requestBack('apkBack'), 'consumed')
    assert.equal(legacyBackCalls, 1)
    assert.equal(env.events.filter(e => e[0] === 'closeMapPreview').length, 0)
    env.surface.setActiveLegacyPanelState({
      foregroundPanelIds: [],
      modalPanelIds: [],
      modalMaxOrderSeq: 0,
    })
    assert.equal(env.back.requestBack('apkBack'), 'consumed')
    assert.equal(env.events.filter(e => e[0] === 'closeMapPreview').length, 1)
    env.surface.setMapPreviewActive(false)

    // React(1, blocking, !dismissible) -> MapPreview(2) -> canDismissMapPreview is false -> blocked.
    env.events.length = 0
    env.nav.pushOverlay({
      overlayId: 'hardBlock',
      panelId: 'HardBlock',
      blocking: true,
      dismissibleByEscape: false,
    })
    env.surface.setMapPreviewActive(true)
    assert.equal(env.back.requestBack('escape'), 'blocked')
    assert.equal(env.back.requestBack('browserPopState'), 'blocked')
    assert.equal(env.events.filter(e => e[0] === 'closeMapPreview').length, 0)
  } finally {
    env.cleanup()
  }
})

test('NavigationBackController.handleDomEscape ignores Ctrl/Alt/Meta Escape combinations', async () => {
  const env = await createBackControllerEnv()
  const makeEvent = (overrides = {}) => {
    let prevented = false
    let stopped = false
    return {
      key: 'Escape',
      defaultPrevented: false,
      isComposing: false,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      preventDefault() { prevented = true },
      stopPropagation() { stopped = true },
      get prevented() { return prevented },
      get stopped() { return stopped },
      ...overrides,
    }
  }

  try {
    const modifierCases = [
      { ctrlKey: true },
      { altKey: true },
      { metaKey: true },
      { ctrlKey: true, altKey: true },
      { ctrlKey: true, metaKey: true },
      { altKey: true, metaKey: true },
      { ctrlKey: true, altKey: true, metaKey: true },
    ]

    // Dismissible overlay stays open and events are untouched.
    env.nav.pushOverlay({ overlayId: 'd1', panelId: 'Dismissible', dismissibleByEscape: true })
    for (const mods of modifierCases) {
      const ev = makeEvent(mods)
      assert.equal(env.back.handleDomEscape(ev), 'noop', JSON.stringify(mods))
      assert.equal(ev.prevented, false)
      assert.equal(ev.stopped, false)
      assert.equal(env.nav.getOverlayStack().length, 1)
    }

    // Blocking non-dismissible overlay / active BlockStore also ignores modified Escape.
    const releaseBlock = env.blockStore.acquireBlock({ title: 'Busy', content: 'Wait' })
    for (const mods of modifierCases) {
      const ev = makeEvent(mods)
      assert.equal(env.back.handleDomEscape(ev), 'noop', `blocked:${JSON.stringify(mods)}`)
      assert.equal(ev.prevented, false)
      assert.equal(ev.stopped, false)
    }
    releaseBlock()

    // Plain Escape still closes dismissible overlay and stops propagation.
    const plain = makeEvent()
    assert.equal(env.back.handleDomEscape(plain), 'consumed')
    assert.equal(plain.prevented, true)
    assert.equal(plain.stopped, true)
    assert.equal(env.nav.getOverlayStack().length, 0)
  } finally {
    env.cleanup()
  }
})

function makeElementTarget({ tagName = 'DIV', matchedSelectors = [], scrollWidth = 100, clientWidth = 100, scrollLeft = 0, parentElement = null } = {}) {
  const matchSet = new Set(matchedSelectors)
  return {
    tagName,
    scrollWidth,
    clientWidth,
    scrollLeft,
    parentElement,
    closest(selector) {
      const parts = selector.split(',').map(s => s.trim())
      for (const part of parts) {
        if (matchSet.has(part)) {
          return this
        }
      }
      return parentElement?.closest?.(selector) ?? null
    },
  }
}

test('NavigationBackController swipe guard prevents left-edge touchstart and horizontal right touchmove while preserving controls and scrolling', async () => {
  const env = await createBackControllerEnv()
  try {
    env.back.installBrowserBackSentinel()

    const divTarget = makeElementTarget({ tagName: 'DIV' })
    const canvasTarget = makeElementTarget({ tagName: 'CANVAS' })
    const buttonTarget = makeElementTarget({ tagName: 'BUTTON', matchedSelectors: ['button'] })
    const textInsideButton = { parentElement: buttonTarget }
    const inputTarget = makeElementTarget({ tagName: 'INPUT', matchedSelectors: ['input'] })
    const tabTarget = makeElementTarget({ tagName: 'BUTTON', matchedSelectors: ['button', '[role="tab"]'] })
    const sliderControl = makeElementTarget({ tagName: 'DIV', matchedSelectors: ['[role="slider"]', '[data-tw-allow-horizontal-drag="true"]'] })
    const scrolledParent = makeElementTarget({
      tagName: 'DIV',
      scrollWidth: 400,
      clientWidth: 200,
      scrollLeft: 40,
    })
    const childInScrolledParent = makeElementTarget({ tagName: 'DIV', parentElement: scrolledParent })
    const unscrolledParent = makeElementTarget({
      tagName: 'DIV',
      scrollWidth: 400,
      clientWidth: 200,
      scrollLeft: 0,
    })
    const childInUnscrolledParent = makeElementTarget({ tagName: 'DIV', parentElement: unscrolledParent })

    // Left-edge touchstart (<= 24px) prevents default on plain div and canvas.
    assert.equal(env.fireTouchStart([{ identifier: 1, clientX: 10, clientY: 200 }], { target: divTarget }).prevented, true)
    env.fireTouchEnd()
    assert.equal(env.fireTouchStart([{ identifier: 1, clientX: 24, clientY: 200 }], { target: canvasTarget }).prevented, true)
    env.fireTouchEnd()

    // Left-edge touchstart does NOT prevent default on interactive controls, text inside button, clientX > 24, or multi-touch.
    for (const target of [buttonTarget, textInsideButton, inputTarget, tabTarget, sliderControl, childInScrolledParent]) {
      assert.equal(env.fireTouchStart([{ identifier: 1, clientX: 10, clientY: 200 }], { target }).prevented, false)
      env.fireTouchEnd()
    }
    assert.equal(env.fireTouchStart([{ identifier: 1, clientX: 25, clientY: 200 }], { target: divTarget }).prevented, false)
    env.fireTouchEnd()
    assert.equal(
      env.fireTouchStart([
        { identifier: 1, clientX: 10, clientY: 200 },
        { identifier: 2, clientX: 15, clientY: 240 },
      ], { target: divTarget }).prevented,
      false,
    )
    env.fireTouchEnd()

    // Rightward touchmove prevents default on non-exempt targets (including scrollLeft === 0).
    env.fireTouchStart([{ identifier: 1, clientX: 120, clientY: 200 }], { target: divTarget })
    assert.equal(env.fireTouchMove([{ identifier: 1, clientX: 130, clientY: 202 }], { target: divTarget }).prevented, true)
    env.fireTouchEnd()

    env.fireTouchStart([{ identifier: 1, clientX: 120, clientY: 200 }], { target: childInUnscrolledParent })
    assert.equal(env.fireTouchMove([{ identifier: 1, clientX: 132, clientY: 201 }], { target: childInUnscrolledParent }).prevented, true)
    env.fireTouchEnd()

    // Vertical scroll is NOT prevented.
    env.fireTouchStart([{ identifier: 1, clientX: 120, clientY: 200 }], { target: divTarget })
    assert.equal(env.fireTouchMove([{ identifier: 1, clientX: 122, clientY: 215 }], { target: divTarget }).prevented, false)
    assert.equal(env.fireTouchMove([{ identifier: 1, clientX: 160, clientY: 215 }], { target: divTarget }).prevented, false)
    env.fireTouchEnd()

    // Leftward swipe is NOT prevented.
    env.fireTouchStart([{ identifier: 1, clientX: 200, clientY: 200 }], { target: divTarget })
    assert.equal(env.fireTouchMove([{ identifier: 1, clientX: 185, clientY: 200 }], { target: divTarget }).prevented, false)
    env.fireTouchEnd()

    // Exempt controls & horizontally scrolled ancestor (scrollLeft > 0) are NOT prevented.
    for (const target of [inputTarget, sliderControl, childInScrolledParent]) {
      env.fireTouchStart([{ identifier: 1, clientX: 120, clientY: 200 }], { target })
      assert.equal(env.fireTouchMove([{ identifier: 1, clientX: 150, clientY: 200 }], { target }).prevented, false)
      env.fireTouchEnd()
    }
  } finally {
    env.cleanup()
  }
})

test('NavigationBackController swipe guard suppresses swipe-correlated popstate and apkBack while preserving system Back button', async () => {
  const env = await createBackControllerEnv()
  try {
    const divTarget = makeElementTarget({ tagName: 'DIV' })
    const canvasTarget = makeElementTarget({ tagName: 'CANVAS' })
    const uninstall = env.back.installBrowserBackSentinel()

    // 1. Non-root right swipe + popstate within 350ms is silently suppressed and re-pushes sentinel.
    env.nav.resetStack([{ type: 'Lobby' }, { type: 'LobbyMenu', menu: 'Mcr' }])
    env.events.length = 0
    env.fireTouchStart([{ identifier: 1, clientX: 100, clientY: 200 }], { target: divTarget })
    env.fireTouchMove([{ identifier: 1, clientX: 140, clientY: 202 }], { target: divTarget })
    env.fireTouchEnd()
    env.advanceNow(200)
    env.firePopState()
    assert.equal(env.nav.getCurrentRoute().type, 'LobbyMenu')
    assert.equal(env.back.getSentinelState(), 'armed')
    assert.equal(env.timers.size, 0)
    assert.deepEqual(env.events, [['pushSentinel', env.back.SENTINEL_STATE]])

    // Immediately after suppression is cleared, system Back button pops LobbyMenu -> Lobby.
    env.events.length = 0
    env.firePopState()
    assert.equal(env.nav.getCurrentRoute().type, 'Lobby')
    assert.equal(env.back.getSentinelState(), 'armed')
    assert.equal(env.events.filter(e => e[0] === 'playCancelSfx').length, 1)

    // 2. Left-edge touchstart (<= 40px) -> touchcancel (without touchmove) suppresses popstate within 800ms on root and non-root.
    env.nav.resetStack([{ type: 'Lobby' }, { type: 'LobbyMenu', menu: 'Mcr' }])
    env.events.length = 0
    env.fireTouchStart([{ identifier: 1, clientX: 32, clientY: 200 }], { target: divTarget })
    env.fireTouchCancel()
    env.advanceNow(600)
    env.firePopState()
    assert.equal(env.nav.getCurrentRoute().type, 'LobbyMenu')
    assert.equal(env.back.getSentinelState(), 'armed')
    assert.deepEqual(env.events, [['pushSentinel', env.back.SENTINEL_STATE]])

    env.nav.resetRoute({ type: 'Lobby' })
    env.events.length = 0
    env.fireTouchStart([{ identifier: 1, clientX: 16, clientY: 200 }], { target: divTarget })
    env.fireTouchCancel()
    env.advanceNow(799)
    env.firePopState()
    assert.equal(env.back.getSentinelState(), 'armed')
    assert.equal(env.timers.size, 0)
    assert.deepEqual(env.events, [['pushSentinel', env.back.SENTINEL_STATE]])

    // After suppress window expires (> 800ms), system Back button at root triggers A0194 toast + 2s exit window.
    env.fireTouchStart([{ identifier: 1, clientX: 16, clientY: 200 }], { target: divTarget })
    env.fireTouchCancel()
    env.advanceNow(900)
    env.events.length = 0
    env.firePopState()
    assert.equal(env.back.getSentinelState(), 'awaitingSecondExit')
    assert.equal(env.events[0][0], 'showToast')
    assert.equal(env.events[0][1], 'A0194:PressBackAgainToExit')
    env.fireNextTimer()

    // Also verify end suppress window expires after 350ms.
    env.nav.resetStack([{ type: 'Lobby' }, { type: 'LobbyMenu', menu: 'Mcr' }])
    env.fireTouchStart([{ identifier: 1, clientX: 100, clientY: 200 }], { target: divTarget })
    env.fireTouchMove([{ identifier: 1, clientX: 140, clientY: 200 }], { target: divTarget })
    env.fireTouchEnd()
    env.advanceNow(400)
    env.firePopState()
    assert.equal(env.nav.getCurrentRoute().type, 'Lobby')

    // 3. Mid-screen canvas pan: touchmove prevents default, clean touchend does NOT suppress immediate system Back;
    // touchcancel after rightward canvas drag DOES suppress popstate.
    env.nav.resetStack([{ type: 'Lobby' }, { type: 'LobbyMenu', menu: 'Mcr' }])
    env.fireTouchStart([{ identifier: 1, clientX: 200, clientY: 200 }], { target: canvasTarget })
    assert.equal(env.fireTouchMove([{ identifier: 1, clientX: 260, clientY: 200 }], { target: canvasTarget }).prevented, true)
    env.fireTouchEnd()
    env.firePopState()
    assert.equal(env.nav.getCurrentRoute().type, 'Lobby')

    env.nav.resetStack([{ type: 'Lobby' }, { type: 'LobbyMenu', menu: 'Mcr' }])
    env.events.length = 0
    env.fireTouchStart([{ identifier: 1, clientX: 200, clientY: 200 }], { target: canvasTarget })
    env.fireTouchMove([{ identifier: 1, clientX: 260, clientY: 200 }], { target: canvasTarget })
    env.fireTouchCancel()
    env.advanceNow(100)
    env.firePopState()
    assert.equal(env.nav.getCurrentRoute().type, 'LobbyMenu')
    assert.deepEqual(env.events, [['pushSentinel', env.back.SENTINEL_STATE]])

    // 4. handleNativeBack() suppresses right-swipe touchcancel (returns true without popping),
    // while normal system Back press pops non-root (true) and allows root exit (false).
    env.fireTouchStart([{ identifier: 1, clientX: 12, clientY: 200 }], { target: divTarget })
    env.fireTouchCancel()
    assert.equal(env.back.handleNativeBack(), true)
    assert.equal(env.nav.getCurrentRoute().type, 'LobbyMenu')

    assert.equal(env.back.handleNativeBack(), true)
    assert.equal(env.nav.getCurrentRoute().type, 'Lobby')
    assert.equal(env.back.handleNativeBack(), false)

    // 5. Uninstall removes swipe guard listeners and clears suppression state.
    env.fireTouchStart([{ identifier: 1, clientX: 12, clientY: 200 }], { target: divTarget })
    env.fireTouchCancel()
    uninstall()
    assert.equal(env.getSwipeGuardListenerCount(), 0)
    assert.equal(env.getPopStateListenerCount(), 0)
    assert.equal(env.back.handleNativeBack(), false)
  } finally {
    env.cleanup()
  }
})
