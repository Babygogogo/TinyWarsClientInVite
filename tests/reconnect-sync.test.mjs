import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

test('DomainReadModelRegistry.handleReconnected marks volatile resources stale (SWR) without clearing data or touching none policies', async () => {
  const load = await loadInternalModules()
  const registry = await load(path.join(srcDir, 'appSessions', 'DomainReadModelRegistry.ts'))
  const { CachedDataAccessor } = await load(path.join(srcDir, 'auxiliaryTypes', 'CachedDataAccessor.ts'))
  const { createMemoryReadResource } = await load(path.join(srcDir, 'auxiliaryTypes', 'ReadResource.ts'))

  registry.clearRegistryForTest()
  try {
    const volatileCtrl = createMemoryReadResource({
      accessor: new CachedDataAccessor({ fetchData: () => new Promise(() => {}) }),
    })
    const staticCtrl = createMemoryReadResource({
      accessor: new CachedDataAccessor({ fetchData: () => new Promise(() => {}) }),
    })

    registry.registerReadResource('test.volatile', 'public', volatileCtrl, { reconnectPolicy: 'invalidate' })
    registry.registerReadResource('test.static', 'public', staticCtrl, { reconnectPolicy: 'none' })

    volatileCtrl.setData(1, 'room-players-v1')
    staticCtrl.setData(1, 'room-static-v1')

    registry.handleReconnected()

    const vSnap = volatileCtrl.resource.getSnapshot(1)
    assert.equal(vSnap.hasData, true)
    assert.equal(vSnap.data, 'room-players-v1')
    assert.equal(vSnap.isStale, true)

    const sSnap = staticCtrl.resource.getSnapshot(1)
    assert.equal(sSnap.hasData, true)
    assert.equal(sSnap.data, 'room-static-v1')
    assert.equal(sSnap.isStale, false)
  } finally {
    registry.clearRegistryForTest()
  }
})

function createReconnectAppCoreHarness() {
  const calls = []
  let isLoggedIn = false
  let chatHasSyncedMessages = false
  let reloginResult = 'succeeded'
  let reloginImpl = null

  const internal = {
    Helpers_GameFlow: {
      gotoLogin: () => {
        calls.push('gotoLogin')
        internal.AppSessions_NavigationStore.resetRoute({ type: 'Login' }, { isLoginReset: true, force: true })
      },
      gotoLobby: () => {
        calls.push('gotoLobby')
        internal.AppSessions_NavigationStore.resetRoute({ type: 'Lobby' }, { force: true })
      },
    },
    Lang_CommonText: { init: async () => {} },
    Lang_TextType: {
      TextType: {
        A0007: 1,
        A0008: 2,
        A0014: 3,
        A0020: 4,
        B0025: 5,
        A1079: 1079,
        A1080: 1080,
        A1081: 1081,
        A1082: 1082,
        A1083: 1083,
        B1570: 2670,
        B1571: 2671,
      },
    },
    Lang_Utils: { init: () => {}, getText: c => `${c}`, getErrorText: c => `${c}` },
    Urls_Utils: { deriveServerHttpUrl: () => null },
    Networks_MessageCodes: { MessageCodes: { MsgCommonServerDisconnect: 999 } },
    Networks_Manager: {
      checkAndOverrideGameVersion: () => {},
      getServerUrl: () => 'wss://ws_legacy.tinywars.online',
      addPushListeners: () => () => {},
      setFeedbackHandler: () => {},
      init: () => {},
      manualReconnect: () => true,
    },
    Keyboard_KbManager: { init: () => {} },
    Helpers_Compatibility: { init: () => {}, disablePreventBrowserBack: () => {}, getIsGameHidden: () => false },
    Sounds_SoundPlayer: { unlockFromUserGesture: async () => true, isAudioSupported: () => true },
    LocalData_IndexedDbAccessor: {
      getHealthSnapshot: () => ({
        connectionState: 'open',
        isDegraded: false,
        needsRefresh: false,
        lastErrorName: null,
        revision: 0,
      }),
      subscribeHealth: () => () => {},
    },
    LocalData_Storage: {
      init: async () => {},
      purgeLegacyPassword: () => {},
      syncGlobalSettingsToStore: () => {},
      getScreenOrientation: () => 0,
    },
    LocalData_DeprecatedStorage: { init: async () => {} },
    GameConfigs_Gateway: { init: () => {} },
    GameConfigs_Provider: { init: () => {} },
    Chat_Gateway: {
      init: () => {},
      reqChatAddMessage: () => {},
      reqGetAllMessages: async (_options, rpcOptions) => {
        calls.push(`Chat.reqGetAllMessages:${rpcOptions?.silentErrorToast === true}`)
        return { ok: true }
      },
      reqGetAllReadProgressList: async (rpcOptions) => {
        calls.push(`Chat.reqGetAllReadProgressList:${rpcOptions?.silentErrorToast === true}`)
        return { ok: true }
      },
      resetForTest: () => {},
    },
    Chat_Store: {
      getSnapshot: () => ({ hasSyncedMessages: chatHasSyncedMessages }),
    },
    Chat_Provider: { resetRefreshCooldown: () => { calls.push('Chat_Provider.resetRefreshCooldown') } },
    Users_Model: {
      init: () => {},
      getIsLoggedIn: () => isLoggedIn,
      updateOnMsgUserLogout: () => {
        isLoggedIn = false
        calls.push('Users_Model.updateOnMsgUserLogout')
      },
      cleanupLocalTokensForLogoutReason: () => {},
    },
    AppSessions_AuthController: {
      init: () => {},
      handleUserLogout: () => { calls.push('AuthController.handleUserLogout') },
      resetForTest: () => {},
      attemptAutoRelogin: () => {
        calls.push('AuthController.attemptAutoRelogin')
        if (reloginImpl) {
          return reloginImpl()
        }
        return Promise.resolve(reloginResult)
      },
    },
    Users_Proxy: { init: () => {} },
    MultiPlayerWar_Model_MpwProxy: {
      init: () => {},
      reqMpwCommonSyncWar: (war, typeId) => { calls.push(`reqMpwCommonSyncWar:${war.id}:${typeId}`) },
    },
    MultiPlayerWar_Model_MpwModel: {
      init: () => {},
      getWar: () => null,
      JoinedMpwIdArrayResource: {
        load: async (key, force) => { calls.push(`Mpw.JoinedMpwIdArray.load:${key}:${force}`) },
      },
    },
    MultiCustomRoom_Model_McrModel: {
      RoomPlayerInfoResource: {
        load: async (key, force) => { calls.push(`Mcr.RoomPlayerInfo.load:${key}:${force}`) },
      },
      JoinableRoomIdArrayResource: {
        load: async (key, force) => { calls.push(`Mcr.JoinableRoomIdArray.load:${key}:${force}`) },
      },
      JoinedRoomIdArrayResource: {
        load: async (key, force) => { calls.push(`Mcr.JoinedRoomIdArray.load:${key}:${force}`) },
      },
    },
    CoopCustomRoom_Model_CcrModel: {
      RoomPlayerInfoResource: {
        load: async (key, force) => { calls.push(`Ccr.RoomPlayerInfo.load:${key}:${force}`) },
      },
      JoinableRoomIdArrayResource: {
        load: async (key, force) => { calls.push(`Ccr.JoinableRoomIdArray.load:${key}:${force}`) },
      },
      JoinedRoomIdArrayResource: {
        load: async (key, force) => { calls.push(`Ccr.JoinedRoomIdArray.load:${key}:${force}`) },
      },
    },
    MultiFreeRoom_Model_MfrModel: {
      RoomPlayerInfoResource: {
        load: async (key, force) => { calls.push(`Mfr.RoomPlayerInfo.load:${key}:${force}`) },
      },
      JoinableRoomIdArrayResource: {
        load: async (key, force) => { calls.push(`Mfr.JoinableRoomIdArray.load:${key}:${force}`) },
      },
      JoinedRoomIdArrayResource: {
        load: async (key, force) => { calls.push(`Mfr.JoinedRoomIdArray.load:${key}:${force}`) },
      },
    },
    MultiRankRoom_Model_MrrModel: {
      RoomInfoResource: {
        load: async (key, force) => { calls.push(`Mrr.RoomInfo.load:${key}:${force}`) },
      },
      JoinedRoomIdArrayResource: {
        load: async (key, force) => { calls.push(`Mrr.JoinedRoomIdArray.load:${key}:${force}`) },
      },
    },
    MultiMatchRoom_Model_MmrModel: {
      RoomInfoResource: {
        load: async (key, force) => { calls.push(`Mmr.RoomInfo.load:${key}:${force}`) },
      },
      JoinedRoomIdArrayResource: {
        load: async (key, force) => { calls.push(`Mmr.JoinedRoomIdArray.load:${key}:${force}`) },
      },
    },
    AutoTourneys_Mains_Provider: {
      TourneyInfoResource: {
        load: async (key, force) => { calls.push(`Atr.TourneyInfo.load:${key}:${force}`) },
      },
      FullMapInfoResource: {
        load: async (key, force) => { calls.push(`Atr.FullMapInfo.load:${key}:${force}`) },
      },
    },
    AutoTourneys_Rooms_Provider: {
      RoomInfoResource: {
        load: async (key, force) => { calls.push(`Atr.RoomInfo.load:${key}:${force}`) },
      },
      JoinedRoomIdArrayResource: {
        load: async (key, force) => { calls.push(`Atr.JoinedRoomIdArray.load:${key}:${force}`) },
      },
    },
    Campaigns_Mains_Provider: {
      EnabledCampaignIdArrayResource: {
        load: async (key, force) => { calls.push(`Campaign.EnabledCampaignIdArray.load:${key}:${force}`) },
      },
      CampaignInfoResource: {
        load: async (key, force) => { calls.push(`Campaign.CampaignInfo.load:${key}:${force}`) },
      },
      CampaignMapTimestampDictResource: {
        load: async (key, force) => { calls.push(`Campaign.CampaignMapTimestampDict.load:${key}:${force}`) },
      },
    },
    ReplayWar_Model_RwModel: {
      init: () => {},
      ReplayIdSetResource: {
        load: async (key, force) => { calls.push(`Rw.ReplayIdSet.load:${key}:${force}`) },
      },
    },
    WatchWar_Model_WwModel: {
      WatchIncomingInfoResource: {
        invalidateAll: opts => { calls.push(`Ww.Incoming.invalidateAll:${opts.clearData}:${opts.refetch}`) },
      },
      WatchOutgoingInfoResource: {
        invalidateAll: opts => { calls.push(`Ww.Outgoing.invalidateAll:${opts.clearData}:${opts.refetch}`) },
      },
    },
    WatchWar_Model_WwProxy: {
      init: () => {},
      reqMpwWatchGetOngoingWarIdArray: async () => { calls.push('WwProxy.reqMpwWatchGetOngoingWarIdArray') },
    },
    Lobby_BadgeGateway: {
      init: () => {},
      resetForTest: () => {},
    },
    Lobby_BadgeController: {
      init: () => {},
      resetForTest: () => {},
    },
    SinglePlayerMode_Model_SpmModel: {
      init: () => {},
      AllSlotTimestampsResource: {
        load: async (key, force) => { calls.push(`Spm.AllSlotTimestamps.load:${key}:${force}`) },
      },
    },
    RogueLike_Mains_Provider: {
      init: () => {},
      recoverOnReconnect: async () => { calls.push('Rlw.recoverOnReconnect') },
      resetUserSaveCache: () => { calls.push('Rlw.resetUserSaveCache') },
    },
    Wars_Constants: { SyncRequestTypeId: { ReconnectionRequest: 7 } },
    Utils_ServerErrorCode: {
      ServerErrorCode: {
        ExeUserLogin_DoExecute_0004: 1004,
        ExeUserLoginBySessionToken_0001: 1005,
        Common_RequestTooFrequent_0000: 1006,
        Common_RequestTooFrequent_0001: 1007,
        ExeUserSilentLogin_0000: 1000,
      },
    },
    AppSessions_WarSessionController: { install: () => () => {}, resetForTest: () => {} },
    AppSessions_ClientErrorReporter: {
      configure: () => {},
      reportBootstrapError: () => false,
      reportWindowError: () => false,
      reportUnhandledRejection: () => false,
      reportWebGlUnrecoverable: () => false,
      resetForTest: () => {},
    },
    AppSessions_WarInputController: { install: () => () => {}, resetForTest: () => {} },
    AppSessions_WarHudStore: { install: () => () => {}, resetForTest: () => {} },
    AppSessions_MeEditorStore: {
      install: () => () => {},
      resetForTest: () => {},
      getSnapshot: () => ({ isActive: false, isMapModified: false }),
    },
    AppSessions_UnloadGuard: {
      install: () => () => {},
      registerGuard: () => () => {},
      resetForTest: () => {},
    },
    VisualAssets_SpriteManifest: {
      ensureInitialized: () => Promise.resolve(false),
    },
    AppSessions_NavigationOverlayCoordinator: { install: () => () => {}, resetForTest: () => {} },
    AppSessions_NavigationBackController: { install: () => () => {}, resetForTest: () => {} },
    AppSessions_CrossTabSync: { install: () => () => {}, resetForTest: () => {} },
    AppSessions_NetworkStore: { getSnapshot: () => ({ status: 'disconnected' }), updateState: () => {}, reset: () => {} },
    AppSessions_LangStore: { reset: () => {} },
    AppSessions_AuthUserStore: { reset: () => {} },
    AppSessions_LocalSettingsStore: { reset: () => {} },
    AppSessions_LocalSettingsController: { resetForTest: () => {} },
    AppSessions_UserSettingsController: {
      handleNetworkDisconnected: () => {},
      handleUserLogout: () => {},
      resetForTest: () => {},
    },
    UiBridges_PanelOverrideRegistry: {
      setDisabledSlices: () => false,
    },
    AppSessions_DomainReadModelRegistry: {
      handleNetworkDisconnected: () => { calls.push('Registry.handleNetworkDisconnected') },
      handleReconnected: () => { calls.push('Registry.handleReconnected') },
      handleUserLogout: () => { calls.push('Registry.handleUserLogout') },
      resetAllForTest: () => {},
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
    'ReplayWar_Model_RwProxy',
    'HalfwayReplayWar_Model_HrwModel',
    'SinglePlayerMode_Model_SpmProxy',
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
    internal[name] = { init: () => {} }
  }

  for (const [name, filename] of [
    ['AuxiliaryTypes_ExternalStore', 'auxiliaryTypes/ExternalStore'],
    ['UiBridges_CanvasSurfaceBridge', 'uiBridges/CanvasSurfaceBridge'],
    ['AppSessions_BlockStore', 'appSessions/BlockStore'],
    ['Helpers_AppEnv', 'helpers/AppEnv'],
    ['AppSessions_SessionDraftStore', 'appSessions/SessionDraftStore'],
    ['AppSessions_ActiveWarStore', 'appSessions/ActiveWarStore'],
    ['AppSessions_NavigationStore', 'appSessions/NavigationStore'],
    ['Notifications_Dispatcher', 'notifications/Dispatcher'],
    ['UiBridges_AppUiBridge', 'uiBridges/AppUiBridge'],
    ['AppSessions_AppCore', 'appSessions/AppCore'],
  ]) {
    const compiled = ts.transpileModule(
      readFileSync(path.join(srcDir, `${filename}.ts`), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const ctx = {
      console,
      exports: {},
      require: () => internal,
    }
    vm.runInNewContext(compiled, ctx)
    internal[name] = ctx.exports
  }

  return {
    calls,
    core: internal.AppSessions_AppCore,
    nav: internal.AppSessions_NavigationStore,
    dispatcher: internal.Notifications_Dispatcher,
    uiBridge: internal.UiBridges_AppUiBridge,
    setLoggedIn: v => { isLoggedIn = v },
    setChatHasSyncedMessages: v => { chatHasSyncedMessages = v },
    setReloginResult: r => { reloginResult = r },
    setReloginImpl: fn => { reloginImpl = fn },
  }
}

test('AppCore NetworkConnected uses single-track attemptAutoRelogin and only resets on invalidToken', async () => {
  const h = createReconnectAppCoreHarness()
  await h.core.bootstrap({
    autoConnectNetwork: false,
    installGlobalErrorHandlers: false,
    applyScreenOrientation: false,
    installAudioGestureUnlock: false,
  })
  h.core.markEnteredLobby()
  h.setLoggedIn(false)

  // transientFailure does NOT reset to login
  h.calls.length = 0
  h.setReloginResult('transientFailure')
  h.dispatcher.dispatch('NetworkConnected')
  await Promise.resolve()
  await Promise.resolve()
  assert.deepEqual(h.calls, ['AuthController.attemptAutoRelogin'])

  // skipped does NOT reset to login
  h.calls.length = 0
  h.setReloginResult('skipped')
  h.dispatcher.dispatch('NetworkConnected')
  await Promise.resolve()
  await Promise.resolve()
  assert.deepEqual(h.calls, ['AuthController.attemptAutoRelogin'])

  // Auto-relogin MsgUserLoginFailed does NOT reset (attemptAutoRelogin owns it)
  h.calls.length = 0
  h.dispatcher.dispatch('MsgUserLoginFailed', {
    msg: { getIsAutoRelogin: () => true, getErrorCode: () => 99999 },
  })
  assert.deepEqual(h.calls, [])

  // invalidToken DOES reset to login
  h.calls.length = 0
  h.setReloginResult('invalidToken')
  h.dispatcher.dispatch('NetworkConnected')
  await Promise.resolve()
  await Promise.resolve()
  assert.deepEqual(h.calls, [
    'AuthController.attemptAutoRelogin',
    'Users_Model.updateOnMsgUserLogout',
    'Registry.handleUserLogout',
    'Rlw.resetUserSaveCache',
    'Chat_Provider.resetRefreshCooldown',
    'AuthController.handleUserLogout',
    'gotoLogin',
  ])

  h.core.resetForTest()
})

test('AppCore reconnect MsgUserLogin calls handleReconnected and refreshes active-route hot resources', async () => {
  const h = createReconnectAppCoreHarness()
  await h.core.bootstrap({
    autoConnectNetwork: false,
    installGlobalErrorHandlers: false,
    applyScreenOrientation: false,
    installAudioGestureUnlock: false,
  })
  h.core.markEnteredLobby()
  h.setLoggedIn(true)

  const cases = [
    {
      route: { type: 'MpwMyWarList' },
      expected: ['Rlw.recoverOnReconnect', 'Registry.handleReconnected', 'Mpw.JoinedMpwIdArray.load:null:true'],
    },
    {
      route: { type: 'MpwJoinRoomList', preferredRoomType: 'Mcr' },
      expected: [
        'Rlw.recoverOnReconnect',
        'Registry.handleReconnected',
        'Mcr.JoinableRoomIdArray.load:null:true',
        'Ccr.JoinableRoomIdArray.load:null:true',
        'Mfr.JoinableRoomIdArray.load:null:true',
      ],
    },
    {
      route: { type: 'MpwMyRoomList' },
      expected: [
        'Rlw.recoverOnReconnect',
        'Registry.handleReconnected',
        'Mcr.JoinedRoomIdArray.load:null:true',
        'Ccr.JoinedRoomIdArray.load:null:true',
        'Mfr.JoinedRoomIdArray.load:null:true',
        'Mrr.JoinedRoomIdArray.load:null:true',
        'Mmr.JoinedRoomIdArray.load:null:true',
        'Atr.JoinedRoomIdArray.load:null:true',
      ],
    },
    {
      route: { type: 'RoomInfo', roomType: 'Mcr', roomId: 11 },
      expected: ['Rlw.recoverOnReconnect', 'Registry.handleReconnected', 'Mcr.RoomPlayerInfo.load:11:true'],
    },
    {
      route: { type: 'RoomInfo', roomType: 'Ccr', roomId: 22 },
      expected: ['Rlw.recoverOnReconnect', 'Registry.handleReconnected', 'Ccr.RoomPlayerInfo.load:22:true'],
    },
    {
      route: { type: 'RoomInfo', roomType: 'Mfr', roomId: 33 },
      expected: ['Rlw.recoverOnReconnect', 'Registry.handleReconnected', 'Mfr.RoomPlayerInfo.load:33:true'],
    },
    {
      route: { type: 'RoomInfo', roomType: 'Mrr', roomId: 44 },
      expected: ['Rlw.recoverOnReconnect', 'Registry.handleReconnected', 'Mrr.RoomInfo.load:44:true'],
    },
    {
      route: { type: 'RoomInfo', roomType: 'Mmr', roomId: 55 },
      expected: ['Rlw.recoverOnReconnect', 'Registry.handleReconnected', 'Mmr.RoomInfo.load:55:true'],
    },
    {
      route: { type: 'RoomInfo', roomType: 'Atr', roomId: 66 },
      expected: ['Rlw.recoverOnReconnect', 'Registry.handleReconnected', 'Atr.RoomInfo.load:66:true'],
    },
    {
      route: { type: 'WatchWar', tab: 'Ongoing' },
      expected: [
        'Rlw.recoverOnReconnect',
        'Registry.handleReconnected',
        'Ww.Incoming.invalidateAll:false:true',
        'Ww.Outgoing.invalidateAll:false:true',
        'WwProxy.reqMpwWatchGetOngoingWarIdArray',
      ],
    },
    {
      route: { type: 'SpmWarList' },
      expected: ['Rlw.recoverOnReconnect', 'Registry.handleReconnected', 'Spm.AllSlotTimestamps.load:null:true'],
    },
    {
      route: { type: 'RwReplayList' },
      expected: ['Rlw.recoverOnReconnect', 'Registry.handleReconnected', 'Rw.ReplayIdSet.load:null:true'],
    },
    {
      route: { type: 'CampaignCreateCampaigns' },
      expected: ['Rlw.recoverOnReconnect', 'Registry.handleReconnected', 'Campaign.EnabledCampaignIdArray.load:null:true'],
    },
    {
      route: { type: 'CampaignCreateMaps', campaignId: 77 },
      expected: [
        'Rlw.recoverOnReconnect',
        'Registry.handleReconnected',
        'Campaign.CampaignInfo.load:77:true',
        'Campaign.CampaignMapTimestampDict.load:77:true',
      ],
    },
    {
      route: { type: 'PreviewMapList', mode: 'Atr', tourneyId: 88 },
      expected: [
        'Rlw.recoverOnReconnect',
        'Registry.handleReconnected',
        'Atr.TourneyInfo.load:88:true',
        'Atr.FullMapInfo.load:88:true',
      ],
    },
    {
      route: { type: 'PreviewMapList', mode: 'Mrr', hasFog: false },
      expected: ['Rlw.recoverOnReconnect', 'Registry.handleReconnected'],
    },
    {
      route: { type: 'PreviewMapList', mode: 'Mmr', hasFog: true },
      expected: ['Rlw.recoverOnReconnect', 'Registry.handleReconnected'],
    },
    {
      route: { type: 'Lobby' },
      expected: ['Rlw.recoverOnReconnect', 'Registry.handleReconnected'],
    },
  ]

  for (const c of cases) {
    h.nav.resetRoute(c.route, { force: true })
    h.calls.length = 0
    h.dispatcher.dispatch('MsgUserLogin')
    assert.deepEqual(h.calls, c.expected, `Route mismatch for ${c.route.type}`)
  }

  h.core.resetForTest()
})

test('AppCore reconnect silently syncs incremental chat only when hasSyncedMessages or chat panel is open', async () => {
  const h = createReconnectAppCoreHarness()
  try {
    await h.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
    })
    h.core.markEnteredLobby()
    h.setLoggedIn(true)
    h.nav.resetRoute({ type: 'Lobby' }, { force: true })

    // Neither synced nor open: skip silent chat requests.
    h.setChatHasSyncedMessages(false)
    h.uiBridge.setHandler({ isChatPanelOpen: () => false })
    h.calls.length = 0
    h.dispatcher.dispatch('MsgUserLogin')
    assert.deepEqual(h.calls, ['Rlw.recoverOnReconnect', 'Registry.handleReconnected'])

    h.calls.length = 0
    h.dispatcher.dispatch('MsgUserSilentLogin')
    assert.deepEqual(h.calls, ['Rlw.recoverOnReconnect', 'Registry.handleReconnected'])

    // hasSyncedMessages === true: silently sync messages and read progress.
    h.setChatHasSyncedMessages(true)
    h.uiBridge.setHandler({ isChatPanelOpen: () => false })
    h.calls.length = 0
    h.dispatcher.dispatch('MsgUserLogin')
    assert.deepEqual(h.calls, [
      'Rlw.recoverOnReconnect',
      'Registry.handleReconnected',
      'Chat.reqGetAllMessages:true',
      'Chat.reqGetAllReadProgressList:true',
    ])

    // isChatPanelOpen() === true (even before first sync): silently sync messages and read progress.
    h.setChatHasSyncedMessages(false)
    h.uiBridge.setHandler({ isChatPanelOpen: () => true })
    h.calls.length = 0
    h.dispatcher.dispatch('MsgUserLogin')
    assert.deepEqual(h.calls, [
      'Rlw.recoverOnReconnect',
      'Registry.handleReconnected',
      'Chat.reqGetAllMessages:true',
      'Chat.reqGetAllReadProgressList:true',
    ])

    // MsgUserSilentLogin reconnect with hasSyncedMessages, chat open, or both calls each chat RPC strictly once.
    for (const [synced, open] of [[true, false], [false, true], [true, true]]) {
      h.setChatHasSyncedMessages(synced)
      h.uiBridge.setHandler({ isChatPanelOpen: () => open })
      h.calls.length = 0
      h.dispatcher.dispatch('MsgUserSilentLogin')
      assert.deepEqual(h.calls, [
        'Rlw.recoverOnReconnect',
        'Registry.handleReconnected',
        'Chat.reqGetAllMessages:true',
        'Chat.reqGetAllReadProgressList:true',
      ], `MsgUserSilentLogin synced=${synced} open=${open}`)
    }

    // Combined reconnect on RwReplayList with hasSyncedMessages === true refreshes both chat and replay list.
    h.nav.resetRoute({ type: 'RwReplayList' }, { force: true })
    h.setChatHasSyncedMessages(true)
    h.uiBridge.setHandler({ isChatPanelOpen: () => false })
    h.calls.length = 0
    h.dispatcher.dispatch('MsgUserLogin')
    assert.deepEqual(h.calls, [
      'Rlw.recoverOnReconnect',
      'Registry.handleReconnected',
      'Chat.reqGetAllMessages:true',
      'Chat.reqGetAllReadProgressList:true',
      'Rw.ReplayIdSet.load:null:true',
    ])
  } finally {
    h.uiBridge.resetHandler()
    h.core.resetForTest()
  }
})

test('AppCore initial pre-lobby MsgUserLogin skips reconnect chat sync and hot-route refresh', async () => {
  const h = createReconnectAppCoreHarness()
  try {
    await h.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
    })
    // Do NOT call markEnteredLobby(); first login must go through _tryFirstGoToLobby().
    h.setLoggedIn(true)
    h.nav.resetRoute({ type: 'RwReplayList' }, { force: true })
    h.setChatHasSyncedMessages(true)
    h.uiBridge.setHandler({ isChatPanelOpen: () => true })
    h.calls.length = 0
    h.dispatcher.dispatch('MsgUserLogin')
    assert.deepEqual(h.calls, ['gotoLobby'])
  } finally {
    h.uiBridge.resetHandler()
    h.core.resetForTest()
  }
})

async function flushMicrotasks(count = 6) {
  for (let i = 0; i < count; ++i) {
    await Promise.resolve()
  }
}

test('AppCore auto-relogin generation guard ignores stale invalidToken, preserves overlapping in-flight reset, and swallows rejections', async () => {
  const bootstrapOptions = {
    autoConnectNetwork: false,
    installGlobalErrorHandlers: false,
    applyScreenOrientation: false,
    installAudioGestureUnlock: false,
  }
  const createDeferred = () => {
    let resolve
    let reject
    const promise = new Promise((res, rej) => {
      resolve = res
      reject = rej
    })
    return { promise, resolve, reject }
  }

  // 1. Stale invalidToken after MsgUserLogin, MsgUserSilentLogin, MsgUserLogout, resetForTest, and bootstrap must NOT reset.
  const staleScenarios = [
    {
      name: 'MsgUserLogin',
      invalidate: async h => {
        h.setLoggedIn(true)
        h.dispatcher.dispatch('MsgUserLogin')
        // Simulate a subsequent disconnect so _hasOnceWentToLobby && !isLoggedIn is true again.
        h.setLoggedIn(false)
      },
    },
    {
      name: 'MsgUserSilentLogin',
      invalidate: async h => {
        h.setLoggedIn(true)
        h.dispatcher.dispatch('MsgUserSilentLogin')
        h.setLoggedIn(false)
      },
    },
    {
      name: 'MsgUserLogout',
      invalidate: async h => {
        h.dispatcher.dispatch('MsgUserLogout')
        // Re-enter lobby and disconnect again so _hasOnceWentToLobby && !isLoggedIn is true again.
        h.core.markEnteredLobby()
        h.setLoggedIn(false)
      },
    },
    {
      name: 'resetForTest',
      invalidate: async h => {
        h.core.resetForTest()
        await h.core.bootstrap(bootstrapOptions)
        h.core.markEnteredLobby()
        h.setLoggedIn(false)
      },
    },
    {
      name: 'bootstrap',
      invalidate: async h => {
        await h.core.bootstrap(bootstrapOptions)
        h.core.markEnteredLobby()
        h.setLoggedIn(false)
      },
    },
  ]

  for (const scenario of staleScenarios) {
    const h = createReconnectAppCoreHarness()
    await h.core.bootstrap(bootstrapOptions)
    h.core.markEnteredLobby()
    h.setLoggedIn(false)

    const d = createDeferred()
    h.setReloginImpl(() => d.promise)
    h.calls.length = 0
    h.dispatcher.dispatch('NetworkConnected')
    assert.deepEqual(h.calls, ['AuthController.attemptAutoRelogin'], scenario.name)

    await scenario.invalidate(h)
    h.calls.length = 0
    d.resolve('invalidToken')
    await flushMicrotasks()
    assert.equal(h.calls.includes('gotoLogin'), false, `stale invalidToken must not reset after ${scenario.name}`)
    assert.equal(h.calls.includes('Users_Model.updateOnMsgUserLogout'), false, `stale invalidToken must not logout after ${scenario.name}`)
    h.core.resetForTest()
  }

  // 2. Overlapping NetworkConnected returning "skipped" must NOT invalidate the in-flight attempt's invalidToken reset.
  {
    const h = createReconnectAppCoreHarness()
    await h.core.bootstrap(bootstrapOptions)
    h.core.markEnteredLobby()
    h.setLoggedIn(false)

    const first = createDeferred()
    let attempt = 0
    h.setReloginImpl(() => (++attempt === 1 ? first.promise : Promise.resolve('skipped')))

    h.calls.length = 0
    h.dispatcher.dispatch('NetworkConnected')
    h.dispatcher.dispatch('NetworkConnected')
    assert.deepEqual(h.calls, ['AuthController.attemptAutoRelogin', 'AuthController.attemptAutoRelogin'])

    await flushMicrotasks()
    assert.equal(h.calls.includes('gotoLogin'), false)

    h.calls.length = 0
    first.resolve('invalidToken')
    await flushMicrotasks()
    assert.deepEqual(h.calls, [
      'Users_Model.updateOnMsgUserLogout',
      'Registry.handleUserLogout',
      'Rlw.resetUserSaveCache',
      'Chat_Provider.resetRefreshCooldown',
      'AuthController.handleUserLogout',
      'gotoLogin',
    ])
    h.core.resetForTest()
  }

  // 3. Two hypothetical concurrent invalidToken resolutions must only reset once.
  {
    const h = createReconnectAppCoreHarness()
    await h.core.bootstrap(bootstrapOptions)
    h.core.markEnteredLobby()
    h.setLoggedIn(false)

    const first = createDeferred()
    const second = createDeferred()
    let attempt = 0
    h.setReloginImpl(() => (++attempt === 1 ? first.promise : second.promise))

    h.dispatcher.dispatch('NetworkConnected')
    h.dispatcher.dispatch('NetworkConnected')

    h.calls.length = 0
    first.resolve('invalidToken')
    await flushMicrotasks()
    assert.equal(h.calls.filter(c => c === 'gotoLogin').length, 1)

    h.calls.length = 0
    second.resolve('invalidToken')
    await flushMicrotasks()
    assert.deepEqual(h.calls, [])
    h.core.resetForTest()
  }

  // 4. Unexpected rejection from attemptAutoRelogin is swallowed without resetting to login.
  {
    const h = createReconnectAppCoreHarness()
    await h.core.bootstrap(bootstrapOptions)
    h.core.markEnteredLobby()
    h.setLoggedIn(false)

    const d = createDeferred()
    h.setReloginImpl(() => d.promise)

    h.calls.length = 0
    h.dispatcher.dispatch('NetworkConnected')
    h.calls.length = 0
    d.reject(new Error('unexpected auto-relogin failure'))
    await flushMicrotasks()
    assert.deepEqual(h.calls, [])
    h.core.resetForTest()
  }
})
