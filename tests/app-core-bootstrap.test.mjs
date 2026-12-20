import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'
import { loadInternalModules } from './helpers/load-modules.mjs'

const internalPath = new URL('../src/internal.ts', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')

function isForbiddenHeadlessNamespace(name) {
  return name.startsWith('Egret_')
    || name.startsWith('Stages_')
    || name === 'ResManager'
    || name.startsWith('GamePanels_')
    || name.startsWith('Ui_')
    || name === 'FloatText'
}

function createIsolatedAppCore() {
  const events = []
  let isLoggedIn = false
  let activeMpwWar = null
  let netListeners = []

  const rawInternal = {
    Helpers_GameFlow: {
      gotoLogin: () => {
        events.push('gotoLogin')
        rawInternal.AppSessions_SceneStore.setScene({ type: 'Login' })
      },
      gotoLobby: () => {
        events.push('gotoLobby')
        rawInternal.AppSessions_SceneStore.setScene({ type: 'Lobby' })
      },
    },
    Lang_CommonText: {
      init: async () => { events.push('Lang_CommonText.init') },
    },
    Lang_TextType: {
      TextType: { A0007: 1, A0008: 2, A0014: 3, A0020: 4, B0025: 5 },
    },
    Lang_Utils: {
      init: () => { events.push('Lang_Utils.init') },
      getText: code => `text:${code}`,
      getErrorText: code => `err:${code}`,
    },
    Networks_MessageCodes: {
      MessageCodes: { MsgCommonServerDisconnect: 999 },
    },
    Networks_Manager: {
      checkAndOverrideGameVersion: () => { events.push('Networks_Manager.checkAndOverrideGameVersion') },
      addListeners: listeners => {
        netListeners = listeners.slice()
        return () => { netListeners = [] }
      },
      setFeedbackHandler: () => { events.push('Networks_Manager.setFeedbackHandler') },
      init: () => { events.push('Networks_Manager.init') },
    },
    Keyboard_KbManager: {
      init: () => { events.push('Keyboard_KbManager.init') },
    },
    Helpers_Compatibility: {
      init: () => { events.push('Helpers_Compatibility.init') },
    },
    LocalData_Storage: {
      init: async () => { events.push('LocalData_Storage.init') },
      getScreenOrientation: () => 0,
      getAccount: () => '',
      getPassword: () => '',
    },
    LocalData_DeprecatedStorage: {
      init: async () => { events.push('LocalData_DeprecatedStorage.init') },
    },
    GameConfigs_Gateway: { init: () => { events.push('GameConfigs_Gateway.init') } },
    GameConfigs_Provider: { init: () => { events.push('GameConfigs_Provider.init') } },
    Chat_Constants: {
      Common: { MaxErrorLength: 1000 },
      ToCategoryId: { Private: 1 },
    },
    Chat_Gateway: {
      init: () => { events.push('Chat_Gateway.init') },
      reqChatAddMessage: () => {},
    },
    Users_Constants: { Common: { AdminUserId: 1 } },
    Users_Model: {
      init: () => { events.push('Users_Model.init') },
      getIsLoggedIn: () => isLoggedIn,
      getSelfAccount: () => null,
      getSelfPassword: () => null,
      getSelfSilentLoginToken: () => null,
      setSelfPassword: () => {},
      updateOnMsgUserLogout: () => {
        isLoggedIn = false
        events.push('Users_Model.updateOnMsgUserLogout')
      },
    },
    Users_Proxy: {
      init: () => { events.push('Users_Proxy.init') },
      reqLogin: () => { events.push('Users_Proxy.reqLogin') },
      reqUserSilentLogin: () => { events.push('Users_Proxy.reqUserSilentLogin') },
    },
    MultiPlayerWar_Model_MpwProxy: {
      init: () => { events.push('MultiPlayerWar_Model_MpwProxy.init') },
      reqMpwCommonSyncWar: (war, typeId) => { events.push(`reqMpwCommonSyncWar:${war.id}:${typeId}`) },
    },
    MultiPlayerWar_Model_MpwModel: {
      init: () => { events.push('MultiPlayerWar_Model_MpwModel.init') },
      getWar: () => activeMpwWar,
    },
    RogueLike_Mains_Provider: {
      init: () => { events.push('RogueLike_Mains_Provider.init') },
      recoverOnReconnect: async () => { events.push('RogueLike_Mains_Provider.recoverOnReconnect') },
      resetUserSaveCache: () => { events.push('RogueLike_Mains_Provider.resetUserSaveCache') },
    },
    Wars_Constants: {
      SyncRequestTypeId: { ReconnectionRequest: 7 },
    },
    Utils_ServerErrorCode: {
      ServerErrorCode: {
        ExeUserLogin_DoExecute_0004: 1004,
        ExeUserSilentLogin_0000: 1000,
      },
    },
  }

  for (const name of [
    'Timer_TimerProxy',
    'Timer_TimerModel',
    'NormalMap_Model_NormalMapProxy',
    'NormalMap_Model_NormalMapModel',
    'MultiCustomRoom_Model_McrProxy',
    'MultiRankRoom_Model_MrrProxy',
    'MultiMatchRoom_Model_MmrProxy',
    'MultiFreeRoom_Model_MfrProxy',
    'CoopCustomRoom_Model_CcrProxy',
    'WatchWar_Model_WwProxy',
    'ReplayWar_Model_RwProxy',
    'ReplayWar_Model_RwModel',
    'HalfwayReplayWar_Model_HrwModel',
    'SinglePlayerMode_Model_SpmProxy',
    'SinglePlayerMode_Model_SpmModel',
    'SinglePlayerWars_ProviderForUnifiedWar',
    'SinglePlayerWars_ProviderForDualWars',
    'MapEditor_Models_MeProxy',
    'MapEditor_Models_MeModel',
    'Common_Model_CommonProxy',
    'Common_Model_CommonModel',
    'Broadcasts_Gateway',
    'ChangeLogs_Gateway',
    'Mail_Model_MailProxy',
    'Leaderboard_Model_LeaderboardProxy',
    'AutoTourneys_Mains_Gateway',
    'AutoTourneys_Rooms_Gateway',
    'Campaigns_Mains_Gateway',
    'Campaigns_Managements_Gateway',
    'RogueLike_Mains_Gateway',
    'RogueLike_Managements_Gateway',
    'Gm_Model_GmProxy',
  ]) {
    rawInternal[name] = {
      init: () => { events.push(`${name}.init`) },
    }
  }

  const guardedInternal = new Proxy(rawInternal, {
    get(target, prop) {
      if (typeof prop === 'string' && isForbiddenHeadlessNamespace(prop)) {
        throw new Error(`AppCore accessed forbidden namespace: ${prop}`)
      }
      return target[prop]
    },
  })

  const moduleList = [
    ['AppSessions_SceneStore', 'appSessions/SceneStore'],
    ['Notifications_Dispatcher', 'notifications/Dispatcher'],
    ['UiBridges_AppUiBridge', 'uiBridges/AppUiBridge'],
    ['AppSessions_AppCore', 'appSessions/AppCore'],
  ]
  for (const [name, filename] of moduleList) {
    const compiled = ts.transpileModule(
      readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const ctx = {
      console,
      exports: {},
      require(specifier) {
        assert.match(specifier, /\/internal(?:\.ts)?$/)
        return guardedInternal
      },
    }
    vm.runInNewContext(compiled, ctx)
    rawInternal[name] = ctx.exports
  }

  return {
    events,
    core: rawInternal.AppSessions_AppCore,
    store: rawInternal.AppSessions_SceneStore,
    dispatcher: rawInternal.Notifications_Dispatcher,
    setLoggedIn(v) { isLoggedIn = v },
    setActiveMpwWar(war) { activeMpwWar = war },
    getNetListenerCount() { return netListeners.length },
  }
}

test('AppCore.bootstrap() defaults requireUiReadyForLobby to false and enters Lobby immediately on login without setUiReady', async () => {
  const env = createIsolatedAppCore()
  const { events, core, store, dispatcher } = env

  assert.equal('setRendererReady' in core, false)
  assert.equal('getIsRendererReady' in core, false)

  await core.bootstrap({
    autoConnectNetwork: false,
    installGlobalErrorHandlers: false,
    applyScreenOrientation: false,
    onBeforeFirstLoginScene: () => { events.push('onBeforeFirstLoginScene') },
  })

  assert.equal(core.getIsUiReady(), false)
  assert.equal(store.getCurrentScene().type, 'Login')
  assert.equal(env.getNetListenerCount(), 1)
  assert.ok(events.includes('LocalData_Storage.init'))
  assert.ok(events.includes('LocalData_DeprecatedStorage.init'))
  assert.ok(events.includes('Gm_Model_GmProxy.init'))
  assert.ok(events.indexOf('onBeforeFirstLoginScene') < events.indexOf('gotoLogin'))
  assert.equal(events.includes('Networks_Manager.init'), false)

  // Login succeeds without setUiReady(true) -> immediately enters Lobby once.
  events.length = 0
  env.setLoggedIn(true)
  dispatcher.dispatch('MsgUserLogin')
  assert.equal(store.getCurrentScene().type, 'Lobby')
  assert.equal(events.filter(e => e === 'gotoLobby').length, 1)

  // Repeated triggers must NOT enter Lobby a second time.
  core.setUiReady(true)
  dispatcher.dispatch('MsgCommonLatestConfigVersion')
  assert.equal(events.filter(e => e === 'gotoLobby').length, 1)

  core.resetForTest()
  store.reset()
  assert.equal(env.getNetListenerCount(), 0)

  // Explicit requireUiReadyForLobby: false with setUiReady(false) also enters Lobby immediately.
  await core.bootstrap({
    requireUiReadyForLobby: false,
    autoConnectNetwork: false,
    installGlobalErrorHandlers: false,
    applyScreenOrientation: false,
  })
  core.setUiReady(false)
  assert.equal(core.getIsUiReady(), false)
  events.length = 0
  env.setLoggedIn(true)
  dispatcher.dispatch('MsgUserLogin')
  assert.equal(store.getCurrentScene().type, 'Lobby')
  assert.equal(events.filter(e => e === 'gotoLobby').length, 1)

  // Reconnect login syncs MPW war & recovers roguelike without re-entering Lobby.
  events.length = 0
  env.setActiveMpwWar({ id: 77 })
  dispatcher.dispatch('MsgUserLogin')
  assert.equal(events.includes('gotoLobby'), false)
  assert.ok(events.includes('reqMpwCommonSyncWar:77:7'))
  assert.ok(events.includes('RogueLike_Mains_Provider.recoverOnReconnect'))

  // Logout resets to Login.
  events.length = 0
  dispatcher.dispatch('MsgUserLogout')
  assert.equal(store.getCurrentScene().type, 'Login')
  assert.deepEqual(events, [
    'Users_Model.updateOnMsgUserLogout',
    'RogueLike_Mains_Provider.resetUserSaveCache',
    'gotoLogin',
  ])

  core.resetForTest()
  store.reset()
})

test('AppCore.bootstrap() with requireUiReadyForLobby: true enforces login + uiReady gate (login first)', async () => {
  const env = createIsolatedAppCore()
  const { events, core, store, dispatcher } = env

  await core.bootstrap({
    requireUiReadyForLobby: true,
    autoConnectNetwork: false,
    installGlobalErrorHandlers: false,
    applyScreenOrientation: false,
    onBeforeFirstLoginScene: () => { events.push('onBeforeFirstLoginScene') },
  })

  assert.equal(core.getIsUiReady(), false)
  assert.equal(store.getCurrentScene().type, 'Login')
  assert.equal(env.getNetListenerCount(), 1)
  assert.ok(events.indexOf('onBeforeFirstLoginScene') < events.indexOf('gotoLogin'))

  // Login succeeds while UI is NOT ready -> must stay on Login.
  events.length = 0
  env.setLoggedIn(true)
  dispatcher.dispatch('MsgUserLogin')
  dispatcher.dispatch('MsgCommonLatestConfigVersion')
  assert.equal(store.getCurrentScene().type, 'Login')
  assert.equal(events.includes('gotoLobby'), false)

  // UI becomes ready -> enters Lobby exactly once.
  core.setUiReady(true)
  assert.equal(core.getIsUiReady(), true)
  assert.equal(store.getCurrentScene().type, 'Lobby')
  assert.equal(events.filter(e => e === 'gotoLobby').length, 1)

  // Repeated triggers must NOT enter Lobby a second time.
  core.setUiReady(true)
  dispatcher.dispatch('MsgCommonLatestConfigVersion')
  assert.equal(events.filter(e => e === 'gotoLobby').length, 1)

  core.resetForTest()
  store.reset()
  assert.equal(env.getNetListenerCount(), 0)
})

test('AppCore with requireUiReadyForLobby: true enters Lobby once when uiReady arrives before silent login, and reconnect login syncs war instead of re-entering Lobby', async () => {
  const env = createIsolatedAppCore()
  const { events, core, store, dispatcher } = env

  await core.bootstrap({
    requireUiReadyForLobby: true,
    autoConnectNetwork: false,
    installGlobalErrorHandlers: false,
    applyScreenOrientation: false,
  })

  // UI becomes ready before login -> must stay on Login.
  events.length = 0
  core.setUiReady(true)
  assert.equal(store.getCurrentScene().type, 'Login')
  assert.equal(events.includes('gotoLobby'), false)

  // Silent login arrives -> enters Lobby exactly once.
  env.setLoggedIn(true)
  dispatcher.dispatch('MsgUserSilentLogin')
  assert.equal(store.getCurrentScene().type, 'Lobby')
  assert.equal(events.filter(e => e === 'gotoLobby').length, 1)

  // Reconnect login with active MPW war -> syncs war & recovers roguelike, does NOT re-enter Lobby.
  events.length = 0
  env.setActiveMpwWar({ id: 55 })
  dispatcher.dispatch('MsgUserLogin')
  assert.equal(events.includes('gotoLobby'), false)
  assert.ok(events.includes('reqMpwCommonSyncWar:55:7'))
  assert.ok(events.includes('RogueLike_Mains_Provider.recoverOnReconnect'))

  // Logout resets to Login and clears login/cache state.
  events.length = 0
  dispatcher.dispatch('MsgUserLogout')
  assert.equal(store.getCurrentScene().type, 'Login')
  assert.deepEqual(events, [
    'Users_Model.updateOnMsgUserLogout',
    'RogueLike_Mains_Provider.resetUserSaveCache',
    'gotoLogin',
  ])

  // Subsequent login while UI is still ready enters Lobby once again.
  events.length = 0
  env.setLoggedIn(true)
  dispatcher.dispatch('MsgUserLogin')
  assert.equal(store.getCurrentScene().type, 'Lobby')
  assert.equal(events.filter(e => e === 'gotoLobby').length, 1)

  core.resetForTest()
  store.reset()
})

test('AppCore preserves pre-bootstrap setUiReady(true) and resetForTest() clears uiReady gate state', async () => {
  const env = createIsolatedAppCore()
  const { events, core, store, dispatcher } = env

  core.setUiReady(true)
  assert.equal(core.getIsUiReady(), true)

  await core.bootstrap({
    requireUiReadyForLobby: true,
    autoConnectNetwork: false,
    installGlobalErrorHandlers: false,
    applyScreenOrientation: false,
  })
  assert.equal(core.getIsUiReady(), true)

  events.length = 0
  env.setLoggedIn(true)
  dispatcher.dispatch('MsgUserLogin')
  assert.equal(store.getCurrentScene().type, 'Lobby')
  assert.equal(events.filter(e => e === 'gotoLobby').length, 1)

  core.resetForTest()
  store.reset()
  env.setLoggedIn(false)
  assert.equal(core.getIsUiReady(), false)

  // Subsequent default bootstrap must not retain requireUiReadyForLobby: true.
  await core.bootstrap({
    autoConnectNetwork: false,
    installGlobalErrorHandlers: false,
    applyScreenOrientation: false,
  })
  events.length = 0
  env.setLoggedIn(true)
  dispatcher.dispatch('MsgUserLogin')
  assert.equal(store.getCurrentScene().type, 'Lobby')
  assert.equal(events.filter(e => e === 'gotoLobby').length, 1)

  core.resetForTest()
  store.reset()
})

test('AppCore.bootstrap() invokes onLangTextError and aborts before storage/model/scene init when initLangText fails', async () => {
  const env = createIsolatedAppCore()
  const { events, core, store } = env
  const boom = new Error('lang fetch failed')
  let capturedError = null

  await core.bootstrap({
    initLangText: async () => { throw boom },
    onLangTextError: err => { capturedError = err },
    onBeforeFirstLoginScene: () => { events.push('onBeforeFirstLoginScene') },
    autoConnectNetwork: false,
    installGlobalErrorHandlers: false,
    applyScreenOrientation: false,
  })

  assert.equal(capturedError, boom)
  assert.deepEqual(events, [])
  assert.equal(store.getCurrentScene().type, 'Boot')
  assert.equal(env.getNetListenerCount(), 0)

  core.resetForTest()
  store.reset()
})

test('AppCore.bootstrap() runs against real internal.ts module graph in headless Node VM without Egret/Stage/ResManager', async () => {
  const intervalIds = new Set()
  const timeoutIds = new Set()
  const origSetInterval = globalThis.setInterval
  const origClearInterval = globalThis.clearInterval
  const origSetTimeout = globalThis.setTimeout
  const origClearTimeout = globalThis.clearTimeout

  const trackedGlobals = {
    console: { ...console, warn: () => {} },
    setInterval: (fn, ms, ...args) => {
      const id = origSetInterval(fn, ms, ...args)
      intervalIds.add(id)
      return id
    },
    clearInterval: id => {
      intervalIds.delete(id)
      return origClearInterval(id)
    },
    setTimeout: (fn, ms, ...args) => {
      const id = origSetTimeout(fn, ms, ...args)
      timeoutIds.add(id)
      return id
    },
    clearTimeout: id => {
      timeoutIds.delete(id)
      return origClearTimeout(id)
    },
    window: {
      URL,
      Number,
      GAME_VERSION: 'Test',
      CLIENT_VERSION: 'TEST',
      indexedDB: {
        open: () => {
          const request = {
            result: { onclose: null },
            onsuccess: null,
            onerror: null,
            onupgradeneeded: null,
          }
          queueMicrotask(() => request.onsuccess?.())
          return request
        },
      },
    },
  }

  const load = await loadInternalModules(trackedGlobals)
  const internal = await load(internalPath)
  const core = internal.AppSessions_AppCore
  const store = internal.AppSessions_SceneStore
  const dispatcher = internal.Notifications_Dispatcher
  const usersModel = internal.Users_Model
  const resManager = internal.ResManager
  const egretHost = internal.Stages_EgretHost

  try {
    store.reset()
    core.resetForTest()
    assert.equal(egretHost.isBooted(), false)
    assert.equal(resManager.checkIsConfigLoaded(), false)
    assert.equal(resManager.checkIsLegacySkinsLoaded(), false)
    assert.equal(resManager.checkIsLoadedMainResource(), false)

    // Default mode (requireUiReadyForLobby omitted -> false): enters Lobby immediately on login.
    await core.bootstrap({
      initLangText: async () => {
        internal.Lang_CommonText.CommonText[internal.Lang_TextType.TextType.A0014] = ['offline', 'offline', 'offline']
      },
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
    })

    assert.equal(store.getCurrentScene().type, 'Login')
    assert.equal(core.getIsUiReady(), false)
    assert.equal(egretHost.isBooted(), false)
    assert.equal(resManager.checkIsConfigLoaded(), false)
    assert.equal(resManager.checkIsLegacySkinsLoaded(), false)
    assert.equal(resManager.checkIsLoadedMainResource(), false)

    usersModel.updateOnMsgUserLogin({ getUserSelfInfo: () => null })
    dispatcher.dispatch('MsgUserLogin')
    assert.equal(store.getCurrentScene().type, 'Lobby')
    assert.equal(core.getIsUiReady(), false)
    assert.equal(egretHost.isBooted(), false)
    assert.equal(resManager.checkIsConfigLoaded(), false)
    assert.equal(resManager.checkIsLegacySkinsLoaded(), false)
    assert.equal(resManager.checkIsLoadedMainResource(), false)

    dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => 0 } })
    assert.equal(store.getCurrentScene().type, 'Login')
    assert.equal(usersModel.getIsLoggedIn(), false)

    // Gated mode (requireUiReadyForLobby: true): waits for setUiReady(true).
    core.resetForTest()
    store.reset()

    await core.bootstrap({
      requireUiReadyForLobby: true,
      initLangText: async () => {
        internal.Lang_CommonText.CommonText[internal.Lang_TextType.TextType.A0014] = ['offline', 'offline', 'offline']
      },
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
    })

    assert.equal(store.getCurrentScene().type, 'Login')
    assert.equal(core.getIsUiReady(), false)

    usersModel.updateOnMsgUserLogin({ getUserSelfInfo: () => null })
    dispatcher.dispatch('MsgUserLogin')
    assert.equal(store.getCurrentScene().type, 'Login')

    core.setUiReady(true)
    assert.equal(store.getCurrentScene().type, 'Lobby')
    assert.equal(egretHost.isBooted(), false)
    assert.equal(resManager.checkIsConfigLoaded(), false)
    assert.equal(resManager.checkIsLegacySkinsLoaded(), false)
    assert.equal(resManager.checkIsLoadedMainResource(), false)

    dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => 0 } })
    assert.equal(store.getCurrentScene().type, 'Login')
    assert.equal(usersModel.getIsLoggedIn(), false)
  } finally {
    core.resetForTest()
    store.reset()
    for (const id of intervalIds) origClearInterval(id)
    for (const id of timeoutIds) origClearTimeout(id)
  }
})

test('LegacyUiShell.install() runs bridge/sync/hud/sizer initializers in order and is idempotent', () => {
  const calls = []
  const internal = {
    UiBridges_LegacyUiBridgeAdapter: { install: () => calls.push('LegacyUiBridgeAdapter.install') },
    UiBridges_LegacyScenePanelSync: { install: () => calls.push('LegacyScenePanelSync.install') },
    BaseWar_View_BwWarHudCoordinator: { init: () => calls.push('BwWarHudCoordinator.init') },
    Ui_Utils_UiSizerHelpers: { init: () => calls.push('UiSizerHelpers.init') },
  }

  const compiled = ts.transpileModule(
    readFileSync(new URL('../src/uiBridges/LegacyUiShell.ts', import.meta.url), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const ctx = {
    exports: {},
    require(specifier) {
      assert.match(specifier, /\/internal(?:\.ts)?$/)
      return internal
    },
  }
  vm.runInNewContext(compiled, ctx)

  ctx.exports.install()
  ctx.exports.install()

  assert.deepEqual(calls, [
    'LegacyUiBridgeAdapter.install',
    'LegacyScenePanelSync.install',
    'BwWarHudCoordinator.init',
    'UiSizerHelpers.init',
  ])
})
