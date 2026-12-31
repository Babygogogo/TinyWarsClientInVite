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

function createIsolatedAppCore(options = {}) {
  const events = []
  const compatInitCalls = []
  let compatDisableBackCalls = 0
  let warSessionInstallCalls = 0
  let warSessionUninstallCalls = 0
  let warSessionResetCalls = 0
  let warInputInstallCalls = 0
  let warInputUninstallCalls = 0
  let warInputResetCalls = 0
  let warHudStoreInstallCalls = 0
  let warHudStoreUninstallCalls = 0
  let warHudStoreResetCalls = 0
  let meEditorStoreInstallCalls = 0
  let meEditorStoreUninstallCalls = 0
  let meEditorStoreResetCalls = 0
  let meEditorSnapshot = options.initialMeEditorSnapshot ?? { isActive: false, isMapModified: false }
  let spriteManifestInitCalls = 0
  let spriteManifestInitImpl = options.spriteManifestInit ?? (async () => true)
  let overlayCoordinatorInstallCalls = 0
  let overlayCoordinatorUninstallCalls = 0
  let overlayCoordinatorResetCalls = 0
  let backControllerInstallCalls = 0
  let backControllerUninstallCalls = 0
  let backControllerResetCalls = 0
  let crossTabSyncInstallCalls = 0
  let crossTabSyncUninstallCalls = 0
  let crossTabSyncResetCalls = 0
  const backControllerInstallOptions = []
  let networkStoreResetCalls = 0
  const networkStorePatches = []
  const cleanupReasons = []
  let networkStatus = options.networkStatus ?? 'connected'
  let langStoreResetCalls = 0
  let authUserStoreResetCalls = 0
  let localSettingsStoreResetCalls = 0
  let localSettingsControllerResetCalls = 0
  let userSettingsControllerResetCalls = 0
  const panelOverrideDisabledSlicesHistory = []
  let lobbyBadgeGatewayResetCalls = 0
  let lobbyBadgeControllerResetCalls = 0
  let chatGatewayResetCalls = 0
  let commonModelResetCalls = 0
  let timerModelResetCalls = 0
  let gameConfigsResetCalls = 0
  let bootstrapFetchCalls = 0
  const bootstrapFetchOptions = []
  const ensureLoadedVersions = []
  let fetchHttpBootstrapImpl = options.fetchHttpBootstrap ?? (async () => null)
  let evaluateBootstrapCompatibilityImpl = options.evaluateBootstrapCompatibility ?? ((info, clientVersion) => {
    if (info == null) {
      return {
        status: 'ok',
        reason: 'none',
        requiredMinClientVersion: null,
        serverProtocolVersion: null,
      }
    }
    const reqMin = typeof info.minClientVersion === 'string' && info.minClientVersion.length > 0 ? info.minClientVersion : null
    const serverProto = typeof info.protocolVersion === 'number' ? info.protocolVersion : null
    if (serverProto != null && serverProto !== 1) {
      return {
        status: 'updateRecommended',
        reason: 'protocolVersionMismatch',
        requiredMinClientVersion: reqMin,
        serverProtocolVersion: serverProto,
      }
    }
    if (clientVersion !== 'DEVELOP' && reqMin != null && clientVersion < reqMin) {
      return {
        status: 'updateRecommended',
        reason: 'minClientVersion',
        requiredMinClientVersion: reqMin,
        serverProtocolVersion: serverProto,
      }
    }
    return {
      status: 'ok',
      reason: 'none',
      requiredMinClientVersion: reqMin,
      serverProtocolVersion: serverProto,
    }
  })
  let storageInitImpl = options.storageInit ?? (async () => {})
  const chatMessages = []
  const consoleWarns = []
  let registryDisconnectCalls = 0
  let registryLogoutCalls = 0
  let registryResetCalls = 0
  let isLoggedIn = false
  let activeMpwWar = null
  let netListeners = []
  let audioUnlockImpl = options.unlockFromUserGesture ?? (async () => true)
  let audioSupportedImpl = options.isAudioSupported ?? (() => true)
  let idbHealthSnapshot = options.initialIdbHealthSnapshot ?? {
    connectionState: 'idle',
    isDegraded: false,
    needsRefresh: false,
    lastErrorName: null,
    revision: 0,
  }
  const idbHealthListeners = new Set()
  let idbHealthUnsubscribeCalls = 0

  const rawInternal = {
    Logger: {
      warn: (...args) => consoleWarns.push(args),
    },
    VisualAssets_SpriteManifest: {
      ensureInitialized: () => {
        ++spriteManifestInitCalls
        events.push('VisualAssets_SpriteManifest.ensureInitialized')
        return spriteManifestInitImpl()
      },
    },
    Helpers_GameFlow: {
      gotoLogin: () => {
        events.push('gotoLogin')
        rawInternal.AppSessions_ActiveWarStore.clearActiveWar()
        rawInternal.AppSessions_NavigationStore.resetRoute({ type: 'Login' }, { isLoginReset: true, force: true })
      },
      gotoLobby: () => {
        events.push('gotoLobby')
        rawInternal.AppSessions_ActiveWarStore.clearActiveWar()
        rawInternal.AppSessions_NavigationStore.resetRoute({ type: 'Lobby' }, { force: true })
      },
    },
    Lang_CommonText: {
      init: async () => { events.push('Lang_CommonText.init') },
    },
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
        A1084: 1084,
        A1085: 1085,
        B1570: 2670,
        B1571: 2671,
        B1572: 2672,
        B1573: 2673,
      },
    },
    Lang_Utils: {
      init: () => { events.push('Lang_Utils.init') },
      getText: options.langGetText ?? (code => `text:${code}`),
      getErrorText: code => `err:${code}`,
    },
    Networks_MessageCodes: {
      MessageCodes: { MsgCommonServerDisconnect: 999 },
    },
    Networks_Manager: {
      checkAndOverrideGameVersion: () => { events.push('Networks_Manager.checkAndOverrideGameVersion') },
      getServerUrl: () => options.serverUrl ?? 'wss://ws_legacy.tinywars.online',
      addPushListeners: listeners => {
        netListeners = listeners.slice()
        return () => { netListeners = [] }
      },
      setFeedbackHandler: () => { events.push('Networks_Manager.setFeedbackHandler') },
      init: () => { events.push('Networks_Manager.init') },
      manualReconnect: () => true,
    },
    Keyboard_KbManager: {
      init: () => { events.push('Keyboard_KbManager.init') },
    },
    Helpers_Compatibility: {
      init: compatOptions => {
        compatInitCalls.push(compatOptions)
        events.push('Helpers_Compatibility.init')
      },
      disablePreventBrowserBack: () => {
        ++compatDisableBackCalls
        events.push('Helpers_Compatibility.disablePreventBrowserBack')
      },
      getIsGameHidden: () => false,
    },
    Sounds_SoundPlayer: {
      unlockFromUserGesture: () => {
        events.push('Sounds_SoundPlayer.unlockFromUserGesture')
        return audioUnlockImpl()
      },
      isAudioSupported: () => audioSupportedImpl(),
    },
    LocalData_IndexedDbAccessor: {
      getHealthSnapshot: () => idbHealthSnapshot,
      subscribeHealth: listener => {
        idbHealthListeners.add(listener)
        return () => {
          ++idbHealthUnsubscribeCalls
          idbHealthListeners.delete(listener)
        }
      },
    },
    LocalData_Storage: {
      init: async () => {
        events.push('LocalData_Storage.init')
        await storageInitImpl()
        events.push('LocalData_Storage.init:done')
      },
      purgeLegacyPassword: () => { events.push('LocalData_Storage.purgeLegacyPassword') },
      syncGlobalSettingsToStore: () => { events.push('LocalData_Storage.syncGlobalSettingsToStore') },
      getScreenOrientation: () => 0,
      getAccount: () => '',
    },
    LocalData_DeprecatedStorage: {
      init: async () => { events.push('LocalData_DeprecatedStorage.init') },
    },
    GameConfigs_Gateway: { init: () => { events.push('GameConfigs_Gateway.init') } },
    GameConfigs_Provider: {
      init: () => { events.push('GameConfigs_Provider.init') },
      fetchHttpBootstrap: fetchOpts => {
        ++bootstrapFetchCalls
        bootstrapFetchOptions.push(fetchOpts)
        events.push('GameConfigs_Provider.fetchHttpBootstrap')
        return fetchHttpBootstrapImpl(fetchOpts)
      },
      evaluateBootstrapCompatibility: (info, clientVersion) => evaluateBootstrapCompatibilityImpl(info, clientVersion),
      resetForTest: () => {
        ++gameConfigsResetCalls
        events.push('GameConfigs_Provider.resetForTest')
      },
      GameConfigResource: {
        ensureLoaded: version => {
          ensureLoadedVersions.push(version)
          events.push(`GameConfigs_Provider.GameConfigResource.ensureLoaded:${version}`)
        },
      },
    },
    Chat_Gateway: {
      init: () => { events.push('Chat_Gateway.init') },
      reqChatAddMessage: (content, toCategory, toTarget) => {
        chatMessages.push({ content, toCategory, toTarget })
        events.push('Chat_Gateway.reqChatAddMessage')
      },
      reqGetAllMessages: async () => ({ ok: true }),
      reqGetAllReadProgressList: async () => ({ ok: true }),
      resetForTest: () => {
        ++chatGatewayResetCalls
        events.push('Chat_Gateway.resetForTest')
      },
    },
    Chat_Store: {
      getSnapshot: () => ({ hasSyncedMessages: false }),
    },
    Chat_Provider: {
      resetRefreshCooldown: () => {
        events.push('Chat_Provider.resetRefreshCooldown')
      },
    },
    Users_Model: {
      init: () => { events.push('Users_Model.init') },
      getIsLoggedIn: () => isLoggedIn,
      getSelfAccount: () => null,
      getSelfSilentLoginToken: () => null,
      updateOnMsgUserLogout: () => {
        isLoggedIn = false
        events.push('Users_Model.updateOnMsgUserLogout')
      },
      cleanupLocalTokensForLogoutReason: reason => {
        cleanupReasons.push(reason)
      },
    },
    AppSessions_AuthController: {
      init: () => { events.push('AppSessions_AuthController.init') },
      handleUserLogout: () => { events.push('AppSessions_AuthController.handleUserLogout') },
      resetForTest: () => { events.push('AppSessions_AuthController.resetForTest') },
      attemptAutoRelogin: async () => {
        events.push('AppSessions_AuthController.attemptAutoRelogin')
        return 'skipped'
      },
    },
    Users_Proxy: {
      init: () => { events.push('Users_Proxy.init') },
      reqLogin: () => { events.push('Users_Proxy.reqLogin') },
      reqLoginBySessionToken: () => { events.push('Users_Proxy.reqLoginBySessionToken') },
      reqUserSilentLogin: () => { events.push('Users_Proxy.reqUserSilentLogin') },
    },
    MultiCustomRoom_Model_McrModel: {
      RoomPlayerInfoResource: { load: async () => null },
      JoinableRoomIdArrayResource: { load: async () => null },
      JoinedRoomIdArrayResource: { load: async () => null },
    },
    CoopCustomRoom_Model_CcrModel: {
      RoomPlayerInfoResource: { load: async () => null },
      JoinableRoomIdArrayResource: { load: async () => null },
      JoinedRoomIdArrayResource: { load: async () => null },
    },
    MultiFreeRoom_Model_MfrModel: {
      RoomPlayerInfoResource: { load: async () => null },
      JoinableRoomIdArrayResource: { load: async () => null },
      JoinedRoomIdArrayResource: { load: async () => null },
    },
    MultiRankRoom_Model_MrrModel: {
      RoomInfoResource: { load: async () => null },
      JoinedRoomIdArrayResource: { load: async () => null },
    },
    MultiMatchRoom_Model_MmrModel: {
      RoomInfoResource: { load: async () => null },
      JoinedRoomIdArrayResource: { load: async () => null },
    },
    AutoTourneys_Mains_Provider: {
      TourneyInfoResource: { load: async () => null },
      FullMapInfoResource: { load: async () => null },
    },
    AutoTourneys_Rooms_Provider: {
      RoomInfoResource: { load: async () => null },
      JoinedRoomIdArrayResource: { load: async () => null },
    },
    Campaigns_Mains_Provider: {
      EnabledCampaignIdArrayResource: { load: async () => null },
      CampaignInfoResource: { load: async () => null },
      CampaignMapTimestampDictResource: { load: async () => null },
    },
    WatchWar_Model_WwModel: {
      WatchIncomingInfoResource: { invalidateAll: () => {} },
      WatchOutgoingInfoResource: { invalidateAll: () => {} },
    },
    Lobby_BadgeGateway: {
      init: () => { events.push('Lobby_BadgeGateway.init') },
      resetForTest: () => {
        ++lobbyBadgeGatewayResetCalls
        events.push('Lobby_BadgeGateway.resetForTest')
      },
    },
    Lobby_BadgeController: {
      init: () => { events.push('Lobby_BadgeController.init') },
      resetForTest: () => {
        ++lobbyBadgeControllerResetCalls
        events.push('Lobby_BadgeController.resetForTest')
      },
    },
    MultiPlayerWar_Model_MpwProxy: {
      init: () => { events.push('MultiPlayerWar_Model_MpwProxy.init') },
      reqMpwCommonSyncWar: (war, typeId) => { events.push(`reqMpwCommonSyncWar:${war.id}:${typeId}`) },
    },
    MultiPlayerWar_Model_MpwModel: {
      init: () => { events.push('MultiPlayerWar_Model_MpwModel.init') },
      getWar: () => activeMpwWar,
      JoinedMpwIdArrayResource: { load: async () => null },
    },
    SinglePlayerMode_Model_SpmModel: {
      init: () => { events.push('SinglePlayerMode_Model_SpmModel.init') },
      AllSlotTimestampsResource: { load: async () => null },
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
        ExeUserLoginBySessionToken_0001: 1005,
        Common_RequestTooFrequent_0000: 1006,
        Common_RequestTooFrequent_0001: 1007,
        ExeUserSilentLogin_0000: 1000,
      },
    },
    AppSessions_WarSessionController: {
      install: () => {
        ++warSessionInstallCalls
        events.push('AppSessions_WarSessionController.install')
        let unsubscribed = false
        return () => {
          if (unsubscribed) return
          unsubscribed = true
          ++warSessionUninstallCalls
          events.push('AppSessions_WarSessionController.uninstall')
        }
      },
      resetForTest: () => {
        ++warSessionResetCalls
        events.push('AppSessions_WarSessionController.resetForTest')
      },
    },
    AppSessions_WarInputController: {
      install: () => {
        ++warInputInstallCalls
        events.push('AppSessions_WarInputController.install')
        let unsubscribed = false
        return () => {
          if (unsubscribed) return
          unsubscribed = true
          ++warInputUninstallCalls
          events.push('AppSessions_WarInputController.uninstall')
        }
      },
      resetForTest: () => {
        ++warInputResetCalls
        events.push('AppSessions_WarInputController.resetForTest')
      },
    },
    AppSessions_WarHudStore: {
      install: () => {
        ++warHudStoreInstallCalls
        events.push('AppSessions_WarHudStore.install')
        let unsubscribed = false
        return () => {
          if (unsubscribed) return
          unsubscribed = true
          ++warHudStoreUninstallCalls
          events.push('AppSessions_WarHudStore.uninstall')
        }
      },
      resetForTest: () => {
        ++warHudStoreResetCalls
        events.push('AppSessions_WarHudStore.resetForTest')
      },
    },
    AppSessions_MeEditorStore: {
      getSnapshot: () => meEditorSnapshot,
      install: () => {
        ++meEditorStoreInstallCalls
        events.push('AppSessions_MeEditorStore.install')
        let unsubscribed = false
        return () => {
          if (unsubscribed) return
          unsubscribed = true
          ++meEditorStoreUninstallCalls
          events.push('AppSessions_MeEditorStore.uninstall')
        }
      },
      resetForTest: () => {
        ++meEditorStoreResetCalls
        events.push('AppSessions_MeEditorStore.resetForTest')
      },
    },
    AppSessions_NavigationOverlayCoordinator: {
      install: () => {
        ++overlayCoordinatorInstallCalls
        events.push('AppSessions_NavigationOverlayCoordinator.install')
        let unsubscribed = false
        return () => {
          if (unsubscribed) return
          unsubscribed = true
          ++overlayCoordinatorUninstallCalls
          events.push('AppSessions_NavigationOverlayCoordinator.uninstall')
        }
      },
      resetForTest: () => {
        ++overlayCoordinatorResetCalls
        events.push('AppSessions_NavigationOverlayCoordinator.resetForTest')
      },
    },
    AppSessions_NavigationBackController: {
      install: opts => {
        ++backControllerInstallCalls
        backControllerInstallOptions.push(opts)
        events.push('AppSessions_NavigationBackController.install')
        let unsubscribed = false
        return () => {
          if (unsubscribed) return
          unsubscribed = true
          ++backControllerUninstallCalls
          events.push('AppSessions_NavigationBackController.uninstall')
        }
      },
      resetForTest: () => {
        ++backControllerResetCalls
        events.push('AppSessions_NavigationBackController.resetForTest')
      },
    },
    AppSessions_CrossTabSync: {
      install: () => {
        ++crossTabSyncInstallCalls
        events.push('AppSessions_CrossTabSync.install')
        let unsubscribed = false
        return () => {
          if (unsubscribed) return
          unsubscribed = true
          ++crossTabSyncUninstallCalls
          events.push('AppSessions_CrossTabSync.uninstall')
        }
      },
      resetForTest: () => {
        ++crossTabSyncResetCalls
        events.push('AppSessions_CrossTabSync.resetForTest')
      },
    },
    AppSessions_NetworkStore: {
      getSnapshot: () => ({ status: networkStatus }),
      updateState: patch => {
        networkStorePatches.push(patch)
      },
      reset: () => {
        ++networkStoreResetCalls
        events.push('AppSessions_NetworkStore.reset')
      },
    },
    Lang_Constants: {
      LanguageType: { Chinese: 0, English: 1, Spanish: 2 },
    },
    AppSessions_LangStore: {
      getSnapshot: () => ({ languageType: 0, isTextLoaded: true, revision: 0 }),
      reset: () => {
        ++langStoreResetCalls
        events.push('AppSessions_LangStore.reset')
      },
    },
    AppSessions_AuthUserStore: {
      getSnapshot: () => ({
        auth: {
          isLoggedIn,
          userId: isLoggedIn ? 1001 : null,
          account: null,
          isSilentAccount: false,
        },
      }),
      reset: () => {
        ++authUserStoreResetCalls
        events.push('AppSessions_AuthUserStore.reset')
      },
    },
    AppSessions_LocalSettingsStore: {
      reset: () => {
        ++localSettingsStoreResetCalls
        events.push('AppSessions_LocalSettingsStore.reset')
      },
    },
    AppSessions_LocalSettingsController: {
      resetForTest: () => {
        ++localSettingsControllerResetCalls
        events.push('AppSessions_LocalSettingsController.resetForTest')
      },
    },
    AppSessions_UserSettingsController: {
      handleNetworkDisconnected: () => {
        events.push('AppSessions_UserSettingsController.handleNetworkDisconnected')
      },
      handleUserLogout: () => {
        events.push('AppSessions_UserSettingsController.handleUserLogout')
      },
      resetForTest: () => {
        ++userSettingsControllerResetCalls
        events.push('AppSessions_UserSettingsController.resetForTest')
      },
    },
    UiBridges_PanelOverrideRegistry: {
      setDisabledSlices: slices => {
        panelOverrideDisabledSlicesHistory.push(Array.from(slices))
        events.push('UiBridges_PanelOverrideRegistry.setDisabledSlices')
        return true
      },
    },
    AppSessions_DomainReadModelRegistry: {
      handleNetworkDisconnected: () => {
        ++registryDisconnectCalls
        events.push('AppSessions_DomainReadModelRegistry.handleNetworkDisconnected')
      },
      handleReconnected: () => {
        events.push('AppSessions_DomainReadModelRegistry.handleReconnected')
      },
      handleUserLogout: () => {
        ++registryLogoutCalls
        events.push('AppSessions_DomainReadModelRegistry.handleUserLogout')
      },
      resetAllForTest: () => {
        ++registryResetCalls
        events.push('AppSessions_DomainReadModelRegistry.resetAllForTest')
      },
    },
  }

  for (const name of [
    'Timer_TimerProxy',
    'NormalMap_Model_NormalMapProxy',
    'NormalMap_Model_NormalMapModel',
    'MultiCustomRoom_Model_McrProxy',
    'MultiRankRoom_Model_MrrProxy',
    'MultiMatchRoom_Model_MmrProxy',
    'MultiFreeRoom_Model_MfrProxy',
    'CoopCustomRoom_Model_CcrProxy',
    'WatchWar_Model_WwProxy',
    'ReplayWar_Model_RwProxy',
    'HalfwayReplayWar_Model_HrwModel',
    'SinglePlayerMode_Model_SpmProxy',
    'SinglePlayerWars_ProviderForUnifiedWar',
    'SinglePlayerWars_ProviderForDualWars',
    'MapEditor_Models_MeProxy',
    'MapEditor_Models_MeModel',
    'Common_Model_CommonProxy',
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

  rawInternal.ReplayWar_Model_RwModel = {
    init: () => { events.push('ReplayWar_Model_RwModel.init') },
    ReplayIdSetResource: { load: async () => null },
  }

  rawInternal.Common_Model_CommonModel = {
    init: () => { events.push('Common_Model_CommonModel.init') },
    resetForTest: () => {
      ++commonModelResetCalls
      events.push('Common_Model_CommonModel.resetForTest')
    },
  }

  rawInternal.Timer_TimerModel = {
    init: () => { events.push('Timer_TimerModel.init') },
    resetForTest: () => {
      ++timerModelResetCalls
      events.push('Timer_TimerModel.resetForTest')
    },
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
    ['AuxiliaryTypes_ExternalStore', 'auxiliaryTypes/ExternalStore'],
    ['Helpers_AppEnv', 'helpers/AppEnv'],
    ['UiBridges_CanvasSurfaceBridge', 'uiBridges/CanvasSurfaceBridge'],
    ['AppSessions_BlockStore', 'appSessions/BlockStore'],
    ['AppSessions_SessionDraftStore', 'appSessions/SessionDraftStore'],
    ['AppSessions_ActiveWarStore', 'appSessions/ActiveWarStore'],
    ['AppSessions_NavigationStore', 'appSessions/NavigationStore'],
    ['Notifications_Dispatcher', 'notifications/Dispatcher'],
    ['UiBridges_AppUiBridge', 'uiBridges/AppUiBridge'],
    ['Urls_Utils', 'urls/Utils'],
    ['AppSessions_ClientErrorReporter', 'appSessions/ClientErrorReporter'],
    ['AppSessions_UnloadGuard', 'appSessions/UnloadGuard'],
  ]
  if (options.useRealHybridSync) {
    rawInternal.UiBridges_WarUiBridge = {
      getBaseHandlerToken: () => 0,
      setBaseHandler: () => {},
      clearBaseHandler: () => {},
    }
    moduleList.push(
      ['UiBridges_PanelOverrideRegistry', 'uiBridges/PanelOverrideRegistry'],
      ['UiBridges_LegacyRuntime', 'uiBridges/LegacyRuntime'],
    )
  }
  moduleList.push(['AppSessions_AppCore', 'appSessions/AppCore'])
  let realPanelOverrideRegistry = null
  for (const [name, filename] of moduleList) {
    const compiled = ts.transpileModule(
      readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const ctx = {
      console: options.console ?? {
        ...console,
        warn: (...args) => consoleWarns.push(args),
      },
      exports: {},
      document: options.document,
      window: options.window,
      Date: options.Date ?? Date,
      URL,
      TextEncoder,
      Blob,
      Map,
      Set,
      WeakSet,
      Array,
      Object,
      Boolean,
      Promise,
      Error,
      String,
      navigator: options.navigator,
      fetch: options.fetch,
      setTimeout: options.setTimeout ?? setTimeout,
      clearTimeout: options.clearTimeout ?? clearTimeout,
      AbortController: options.AbortController ?? AbortController,
      require(specifier) {
        assert.match(specifier, /\/internal(?:\.ts)?$/)
        return guardedInternal
      },
    }
    vm.runInNewContext(compiled, ctx)
    if (options.useRealHybridSync && name === 'UiBridges_PanelOverrideRegistry') {
      realPanelOverrideRegistry = ctx.exports
      rawInternal[name] = {
        ...ctx.exports,
        setDisabledSlices: slices => {
          const changed = ctx.exports.setDisabledSlices(slices)
          panelOverrideDisabledSlicesHistory.push(Array.from(ctx.exports.getDisabledSlices()))
          events.push('UiBridges_PanelOverrideRegistry.setDisabledSlices')
          return changed
        },
      }
    } else {
      rawInternal[name] = ctx.exports
    }
  }

  return {
    events,
    compatInitCalls,
    getCompatDisableBackCalls() { return compatDisableBackCalls },
    getWarSessionInstallCalls() { return warSessionInstallCalls },
    getWarSessionUninstallCalls() { return warSessionUninstallCalls },
    getWarSessionResetCalls() { return warSessionResetCalls },
    getWarInputInstallCalls() { return warInputInstallCalls },
    getWarInputUninstallCalls() { return warInputUninstallCalls },
    getWarInputResetCalls() { return warInputResetCalls },
    getWarHudStoreInstallCalls() { return warHudStoreInstallCalls },
    getWarHudStoreUninstallCalls() { return warHudStoreUninstallCalls },
    getWarHudStoreResetCalls() { return warHudStoreResetCalls },
    getMeEditorStoreInstallCalls() { return meEditorStoreInstallCalls },
    getMeEditorStoreUninstallCalls() { return meEditorStoreUninstallCalls },
    getMeEditorStoreResetCalls() { return meEditorStoreResetCalls },
    setMeEditorSnapshot(next) { meEditorSnapshot = next },
    getSpriteManifestInitCalls() { return spriteManifestInitCalls },
    setSpriteManifestInitImpl(fn) { spriteManifestInitImpl = fn },
    unloadGuard: rawInternal.AppSessions_UnloadGuard,
    getOverlayCoordinatorInstallCalls() { return overlayCoordinatorInstallCalls },
    getOverlayCoordinatorUninstallCalls() { return overlayCoordinatorUninstallCalls },
    getOverlayCoordinatorResetCalls() { return overlayCoordinatorResetCalls },
    getBackControllerInstallCalls() { return backControllerInstallCalls },
    getBackControllerUninstallCalls() { return backControllerUninstallCalls },
    getBackControllerResetCalls() { return backControllerResetCalls },
    getCrossTabSyncInstallCalls() { return crossTabSyncInstallCalls },
    getCrossTabSyncUninstallCalls() { return crossTabSyncUninstallCalls },
    getCrossTabSyncResetCalls() { return crossTabSyncResetCalls },
    backControllerInstallOptions,
    chatMessages,
    consoleWarns,
    setNetworkStatus(v) { networkStatus = v },
    appEnv: rawInternal.Helpers_AppEnv,
    uiBridge: rawInternal.UiBridges_AppUiBridge,
    getNetworkStoreResetCalls() { return networkStoreResetCalls },
    networkStorePatches,
    cleanupReasons,
    getNetListeners() { return netListeners.slice() },
    getLangStoreResetCalls() { return langStoreResetCalls },
    getAuthUserStoreResetCalls() { return authUserStoreResetCalls },
    getLocalSettingsStoreResetCalls() { return localSettingsStoreResetCalls },
    getLocalSettingsControllerResetCalls() { return localSettingsControllerResetCalls },
    getUserSettingsControllerResetCalls() { return userSettingsControllerResetCalls },
    panelOverrideDisabledSlicesHistory,
    getLobbyBadgeGatewayResetCalls() { return lobbyBadgeGatewayResetCalls },
    getLobbyBadgeControllerResetCalls() { return lobbyBadgeControllerResetCalls },
    getChatGatewayResetCalls() { return chatGatewayResetCalls },
    getCommonModelResetCalls() { return commonModelResetCalls },
    getTimerModelResetCalls() { return timerModelResetCalls },
    getGameConfigsResetCalls() { return gameConfigsResetCalls },
    getBootstrapFetchCalls() { return bootstrapFetchCalls },
    bootstrapFetchOptions,
    ensureLoadedVersions,
    setFetchHttpBootstrapImpl(fn) { fetchHttpBootstrapImpl = fn },
    setStorageInitImpl(fn) { storageInitImpl = fn },
    getRegistryDisconnectCalls() { return registryDisconnectCalls },
    getRegistryLogoutCalls() { return registryLogoutCalls },
    getRegistryResetCalls() { return registryResetCalls },
    core: rawInternal.AppSessions_AppCore,
    panelOverrideRegistry: realPanelOverrideRegistry,
    legacyRuntime: options.useRealHybridSync ? rawInternal.UiBridges_LegacyRuntime : null,
    clientErrorReporter: rawInternal.AppSessions_ClientErrorReporter,
    canvasSurfaceBridge: rawInternal.UiBridges_CanvasSurfaceBridge,
    blockStore: rawInternal.AppSessions_BlockStore,
    store: rawInternal.AppSessions_NavigationStore,
    activeWarStore: rawInternal.AppSessions_ActiveWarStore,
    draftStore: rawInternal.AppSessions_SessionDraftStore,
    dispatcher: rawInternal.Notifications_Dispatcher,
    setLoggedIn(v) { isLoggedIn = v },
    setActiveMpwWar(war) { activeMpwWar = war },
    setAudioUnlockImpl(fn) { audioUnlockImpl = fn },
    setAudioSupportedImpl(fn) { audioSupportedImpl = fn },
    getNetListenerCount() { return netListeners.length },
    emitIdbHealth(snapshot) {
      idbHealthSnapshot = snapshot
      for (const listener of Array.from(idbHealthListeners)) {
        listener(snapshot)
      }
    },
    getIdbHealthListenerCount() { return idbHealthListeners.size },
    getIdbHealthUnsubscribeCalls() { return idbHealthUnsubscribeCalls },
  }
}

test('AppCore.bootstrap() defaults requireUiReadyForLobby to false and enters Lobby immediately on login without setUiReady', async () => {
  const env = createIsolatedAppCore()
  const { events, core, store, activeWarStore, draftStore, dispatcher } = env

  assert.equal('setRendererReady' in core, false)
  assert.equal('getIsRendererReady' in core, false)

  await core.bootstrap({
    autoConnectNetwork: false,
    installGlobalErrorHandlers: false,
    applyScreenOrientation: false,
    onBeforeFirstLoginScene: () => { events.push('onBeforeFirstLoginScene') },
  })

  assert.equal(core.getIsUiReady(), false)
  assert.equal(store.getCurrentRoute().type, 'Login')
  assert.equal(env.getNetListenerCount(), 1)
  assert.deepEqual(
    env.compatInitCalls.map(c => ({ preventBrowserBack: c?.preventBrowserBack })),
    [{ preventBrowserBack: false }],
  )
  assert.ok(events.includes('LocalData_Storage.init'))
  assert.ok(events.includes('LocalData_Storage.purgeLegacyPassword'))
  assert.ok(events.includes('LocalData_Storage.syncGlobalSettingsToStore'))
  assert.ok(events.includes('LocalData_DeprecatedStorage.init'))
  assert.ok(events.indexOf('LocalData_Storage.init') < events.indexOf('LocalData_Storage.purgeLegacyPassword'))
  assert.ok(events.indexOf('LocalData_Storage.purgeLegacyPassword') < events.indexOf('LocalData_Storage.syncGlobalSettingsToStore'))
  assert.ok(events.indexOf('LocalData_Storage.syncGlobalSettingsToStore') < events.indexOf('gotoLogin'))
  assert.ok(events.includes('AppSessions_AuthController.init'))
  assert.ok(events.indexOf('Users_Model.init') < events.indexOf('AppSessions_AuthController.init'))
  assert.ok(events.includes('Lobby_BadgeGateway.init'))
  assert.ok(events.includes('Lobby_BadgeController.init'))
  assert.ok(events.indexOf('Users_Model.init') < events.indexOf('Lobby_BadgeGateway.init'))
  assert.ok(events.indexOf('WatchWar_Model_WwProxy.init') < events.indexOf('Lobby_BadgeGateway.init'))
  assert.ok(events.indexOf('Lobby_BadgeGateway.init') < events.indexOf('Lobby_BadgeController.init'))
  assert.ok(events.includes('Gm_Model_GmProxy.init'))
  assert.ok(events.includes('AppSessions_WarSessionController.install'))
  assert.equal(env.getWarSessionInstallCalls(), 1)
  assert.ok(events.includes('AppSessions_WarInputController.install'))
  assert.equal(env.getWarInputInstallCalls(), 1)
  assert.ok(events.includes('AppSessions_WarHudStore.install'))
  assert.equal(env.getWarHudStoreInstallCalls(), 1)
  assert.ok(events.includes('AppSessions_MeEditorStore.install'))
  assert.equal(env.getMeEditorStoreInstallCalls(), 1)
  assert.ok(events.includes('AppSessions_NavigationOverlayCoordinator.install'))
  assert.equal(env.getOverlayCoordinatorInstallCalls(), 1)
  assert.ok(events.includes('AppSessions_NavigationBackController.install'))
  assert.equal(env.getBackControllerInstallCalls(), 1)
  assert.ok(events.includes('AppSessions_CrossTabSync.install'))
  assert.equal(env.getCrossTabSyncInstallCalls(), 1)
  assert.ok(events.indexOf('LocalData_Storage.syncGlobalSettingsToStore') < events.indexOf('AppSessions_CrossTabSync.install'))
  assert.ok(events.indexOf('Lang_Utils.init') < events.indexOf('AppSessions_CrossTabSync.install'))
  assert.ok(events.indexOf('AppSessions_AuthController.init') < events.indexOf('AppSessions_CrossTabSync.install'))
  assert.ok(events.indexOf('AppSessions_CrossTabSync.install') < events.indexOf('onBeforeFirstLoginScene'))
  assert.deepEqual(
    env.backControllerInstallOptions.map(c => ({ enableBrowserBackSentinel: c?.enableBrowserBackSentinel })),
    [{ enableBrowserBackSentinel: true }],
  )
  assert.ok(events.indexOf('onBeforeFirstLoginScene') < events.indexOf('gotoLogin'))
  assert.ok(events.indexOf('AppSessions_WarSessionController.install') < events.indexOf('onBeforeFirstLoginScene'))
  assert.ok(events.indexOf('AppSessions_WarInputController.install') < events.indexOf('onBeforeFirstLoginScene'))
  assert.ok(events.indexOf('AppSessions_WarInputController.install') < events.indexOf('AppSessions_WarHudStore.install'))
  assert.ok(events.indexOf('AppSessions_WarHudStore.install') < events.indexOf('AppSessions_MeEditorStore.install'))
  assert.ok(events.indexOf('AppSessions_MeEditorStore.install') < events.indexOf('onBeforeFirstLoginScene'))
  assert.ok(events.indexOf('AppSessions_NavigationOverlayCoordinator.install') < events.indexOf('onBeforeFirstLoginScene'))
  assert.ok(events.indexOf('AppSessions_NavigationBackController.install') < events.indexOf('onBeforeFirstLoginScene'))
  assert.equal(events.includes('Networks_Manager.init'), false)

  // Login succeeds without setUiReady(true) -> immediately enters Lobby once.
  events.length = 0
  env.setLoggedIn(true)
  dispatcher.dispatch('MsgUserLogin')
  assert.equal(store.getCurrentRoute().type, 'Lobby')
  assert.equal(events.filter(e => e === 'gotoLobby').length, 1)

  // Repeated triggers must NOT enter Lobby a second time.
  core.setUiReady(true)
  dispatcher.dispatch('MsgCommonLatestConfigVersion')
  assert.equal(events.filter(e => e === 'gotoLobby').length, 1)

  core.resetForTest()
  assert.equal(store.getCurrentRoute().type, 'Boot')
  assert.equal(activeWarStore.getActiveWar(), null)
  assert.equal(draftStore.getSize(), 0)
  store.resetForTest()
  assert.equal(env.getNetListenerCount(), 0)
  assert.equal(env.getCompatDisableBackCalls(), 1)
  assert.equal(env.getWarSessionUninstallCalls(), 1)
  assert.equal(env.getWarSessionResetCalls(), 1)
  assert.equal(env.getWarInputUninstallCalls(), 1)
  assert.equal(env.getWarInputResetCalls(), 1)
  assert.equal(env.getWarHudStoreUninstallCalls(), 1)
  assert.equal(env.getWarHudStoreResetCalls(), 1)
  assert.equal(env.getMeEditorStoreUninstallCalls(), 1)
  assert.equal(env.getMeEditorStoreResetCalls(), 1)
  assert.equal(env.getOverlayCoordinatorUninstallCalls(), 1)
  assert.equal(env.getOverlayCoordinatorResetCalls(), 1)
  assert.equal(env.getBackControllerUninstallCalls(), 1)
  assert.equal(env.getBackControllerResetCalls(), 1)
  assert.equal(env.getCrossTabSyncUninstallCalls(), 1)
  assert.equal(env.getCrossTabSyncResetCalls(), 1)
  assert.equal(env.getNetworkStoreResetCalls(), 1)
  assert.equal(env.getLangStoreResetCalls(), 1)
  assert.equal(env.getAuthUserStoreResetCalls(), 1)
  assert.equal(env.getLocalSettingsStoreResetCalls(), 1)
  assert.equal(env.getLocalSettingsControllerResetCalls(), 1)
  assert.equal(env.getLobbyBadgeControllerResetCalls(), 1)
  assert.equal(env.getLobbyBadgeGatewayResetCalls(), 1)
  assert.equal(env.getChatGatewayResetCalls(), 1)
  assert.equal(env.getCommonModelResetCalls(), 1)
  assert.equal(env.getTimerModelResetCalls(), 1)
  assert.equal(env.getRegistryResetCalls(), 1)

  // Explicit preventBrowserBack: true passes through to Helpers_Compatibility.init and disables back sentinel to avoid double popstate.
  await core.bootstrap({
    preventBrowserBack: true,
    requireUiReadyForLobby: false,
    autoConnectNetwork: false,
    installGlobalErrorHandlers: false,
    applyScreenOrientation: false,
  })
  assert.deepEqual(
    env.compatInitCalls.map(c => ({ preventBrowserBack: c?.preventBrowserBack })),
    [
      { preventBrowserBack: false },
      { preventBrowserBack: true },
    ],
  )
  assert.deepEqual(
    env.backControllerInstallOptions.map(c => ({ enableBrowserBackSentinel: c?.enableBrowserBackSentinel })),
    [
      { enableBrowserBackSentinel: true },
      { enableBrowserBackSentinel: false },
    ],
  )
  core.setUiReady(false)
  assert.equal(core.getIsUiReady(), false)
  events.length = 0
  env.setLoggedIn(true)
  dispatcher.dispatch('MsgUserLogin')
  assert.equal(store.getCurrentRoute().type, 'Lobby')
  assert.equal(events.filter(e => e === 'gotoLobby').length, 1)

  // Reconnect login syncs MPW war, recovers roguelike, and invalidates volatile read models without re-entering Lobby.
  events.length = 0
  env.setActiveMpwWar({ id: 77 })
  dispatcher.dispatch('MsgUserLogin')
  assert.equal(events.includes('gotoLobby'), false)
  assert.ok(events.includes('reqMpwCommonSyncWar:77:7'))
  assert.ok(events.includes('RogueLike_Mains_Provider.recoverOnReconnect'))
  assert.ok(events.includes('AppSessions_DomainReadModelRegistry.handleReconnected'))

  // NetworkDisconnected aborts pending domain read models via registry and resets settings controller.
  events.length = 0
  dispatcher.dispatch('NetworkDisconnected')
  assert.deepEqual(events, [
    'AppSessions_DomainReadModelRegistry.handleNetworkDisconnected',
    'AppSessions_UserSettingsController.handleNetworkDisconnected',
  ])
  assert.equal(env.getRegistryDisconnectCalls(), 1)

  // Logout resets to Login.
  const pinnedDraftId = env.draftStore.putDraft({ keep: true }, { prefix: 'pin', pinned: true })
  const normalDraftId = env.draftStore.putDraft({ temp: true })
  events.length = 0
  dispatcher.dispatch('MsgUserLogout')
  assert.equal(store.getCurrentRoute().type, 'Login')
  assert.equal(env.draftStore.hasDraft(pinnedDraftId), false)
  assert.equal(env.draftStore.hasDraft(normalDraftId), false)
  assert.equal(env.draftStore.getSize(), 0)
  assert.deepEqual(events, [
    'Users_Model.updateOnMsgUserLogout',
    'AppSessions_DomainReadModelRegistry.handleUserLogout',
    'AppSessions_UserSettingsController.handleUserLogout',
    'RogueLike_Mains_Provider.resetUserSaveCache',
    'Chat_Provider.resetRefreshCooldown',
    'AppSessions_AuthController.handleUserLogout',
    'gotoLogin',
  ])
  assert.equal(env.getRegistryLogoutCalls(), 1)

  core.resetForTest()
  store.resetForTest()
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
  assert.equal(store.getCurrentRoute().type, 'Login')
  assert.equal(env.getNetListenerCount(), 1)
  assert.ok(events.indexOf('onBeforeFirstLoginScene') < events.indexOf('gotoLogin'))

  // Login succeeds while UI is NOT ready -> must stay on Login.
  events.length = 0
  env.setLoggedIn(true)
  dispatcher.dispatch('MsgUserLogin')
  dispatcher.dispatch('MsgCommonLatestConfigVersion')
  assert.equal(store.getCurrentRoute().type, 'Login')
  assert.equal(events.includes('gotoLobby'), false)

  // UI becomes ready -> enters Lobby exactly once.
  core.setUiReady(true)
  assert.equal(core.getIsUiReady(), true)
  assert.equal(store.getCurrentRoute().type, 'Lobby')
  assert.equal(events.filter(e => e === 'gotoLobby').length, 1)

  // Repeated triggers must NOT enter Lobby a second time.
  core.setUiReady(true)
  dispatcher.dispatch('MsgCommonLatestConfigVersion')
  assert.equal(events.filter(e => e === 'gotoLobby').length, 1)

  core.resetForTest()
  store.resetForTest()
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
  assert.equal(store.getCurrentRoute().type, 'Login')
  assert.equal(events.includes('gotoLobby'), false)

  // Silent login arrives -> enters Lobby exactly once.
  env.setLoggedIn(true)
  dispatcher.dispatch('MsgUserSilentLogin')
  assert.equal(store.getCurrentRoute().type, 'Lobby')
  assert.equal(events.filter(e => e === 'gotoLobby').length, 1)

  // Reconnect login with active MPW war -> syncs war & recovers roguelike, does NOT re-enter Lobby.
  events.length = 0
  env.setActiveMpwWar({ id: 55 })
  dispatcher.dispatch('MsgUserLogin')
  assert.equal(events.includes('gotoLobby'), false)
  assert.ok(events.includes('reqMpwCommonSyncWar:55:7'))
  assert.ok(events.includes('RogueLike_Mains_Provider.recoverOnReconnect'))

  // Logout resets to Login and clears login/cache state (including pinned drafts).
  const pinnedDraftId = env.draftStore.putDraft({ keep: true }, { prefix: 'pin', pinned: true })
  const normalDraftId = env.draftStore.putDraft({ temp: true })
  events.length = 0
  dispatcher.dispatch('MsgUserLogout')
  assert.equal(store.getCurrentRoute().type, 'Login')
  assert.equal(env.draftStore.hasDraft(pinnedDraftId), false)
  assert.equal(env.draftStore.hasDraft(normalDraftId), false)
  assert.equal(env.draftStore.getSize(), 0)
  assert.deepEqual(events, [
    'Users_Model.updateOnMsgUserLogout',
    'AppSessions_DomainReadModelRegistry.handleUserLogout',
    'AppSessions_UserSettingsController.handleUserLogout',
    'RogueLike_Mains_Provider.resetUserSaveCache',
    'Chat_Provider.resetRefreshCooldown',
    'AppSessions_AuthController.handleUserLogout',
    'gotoLogin',
  ])

  // Subsequent login while UI is still ready enters Lobby once again.
  events.length = 0
  env.setLoggedIn(true)
  dispatcher.dispatch('MsgUserLogin')
  assert.equal(store.getCurrentRoute().type, 'Lobby')
  assert.equal(events.filter(e => e === 'gotoLobby').length, 1)

  core.resetForTest()
  store.resetForTest()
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
  assert.equal(store.getCurrentRoute().type, 'Lobby')
  assert.equal(events.filter(e => e === 'gotoLobby').length, 1)

  core.resetForTest()
  store.resetForTest()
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
  assert.equal(store.getCurrentRoute().type, 'Lobby')
  assert.equal(events.filter(e => e === 'gotoLobby').length, 1)

  core.resetForTest()
  store.resetForTest()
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
  assert.equal(store.getCurrentRoute().type, 'Boot')
  assert.equal(env.getNetListenerCount(), 0)

  core.resetForTest()
  store.resetForTest()
})

test('AppCore.bootstrap() manages capture/passive audio gesture unlock listeners with re-entrancy guard and cleanup', async () => {
  const docListeners = new Map()
  const addOptions = []
  const doc = {
    addEventListener(type, fn, opts) {
      addOptions.push([type, { capture: Boolean(opts?.capture), passive: Boolean(opts?.passive) }])
      let list = docListeners.get(type)
      if (!list) {
        list = []
        docListeners.set(type, list)
      }
      list.push(fn)
    },
    removeEventListener(type, fn) {
      const list = docListeners.get(type)
      if (!list) return
      const idx = list.indexOf(fn)
      if (idx >= 0) list.splice(idx, 1)
    },
  }
  const listenerCount = () => {
    let total = 0
    for (const list of docListeners.values()) total += list.length
    return total
  }
  const emitDoc = type => {
    for (const fn of (docListeners.get(type) ?? []).slice()) fn({})
  }
  const flush = () => new Promise(resolve => setImmediate(resolve))

  const env = createIsolatedAppCore({ document: doc })
  const { core, events } = env

  // installAudioGestureUnlock: false skips registration.
  await core.bootstrap({
    autoConnectNetwork: false,
    installGlobalErrorHandlers: false,
    applyScreenOrientation: false,
    installAudioGestureUnlock: false,
  })
  assert.equal(listenerCount(), 0)
  core.resetForTest()

  // Default installs pointerdown/keydown/touchend with { capture: true, passive: true }.
  let resolveFirst
  let isSupported = true
  let unlockCount = 0
  env.setAudioSupportedImpl(() => isSupported)
  env.setAudioUnlockImpl(() => {
    ++unlockCount
    return new Promise(resolve => { resolveFirst = resolve })
  })
  await core.bootstrap({
    autoConnectNetwork: false,
    installGlobalErrorHandlers: false,
    applyScreenOrientation: false,
  })
  assert.equal(listenerCount(), 3)
  assert.deepEqual(addOptions, [
    ['pointerdown', { capture: true, passive: true }],
    ['keydown', { capture: true, passive: true }],
    ['touchend', { capture: true, passive: true }],
  ])

  // Re-entrant gesture while unlocking is skipped; returning false keeps listeners active.
  emitDoc('keydown')
  emitDoc('pointerdown')
  assert.equal(unlockCount, 1)
  resolveFirst(false)
  await flush()
  assert.equal(listenerCount(), 3)

  // Resolving true removes all listeners.
  env.setAudioUnlockImpl(async () => {
    ++unlockCount
    return true
  })
  emitDoc('pointerdown')
  await flush()
  assert.equal(unlockCount, 2)
  assert.equal(listenerCount(), 0)

  // Returning false when unsupported removes all listeners.
  isSupported = false
  env.setAudioUnlockImpl(async () => false)
  await core.bootstrap({
    autoConnectNetwork: false,
    installGlobalErrorHandlers: false,
    applyScreenOrientation: false,
  })
  assert.equal(listenerCount(), 3)
  emitDoc('touchend')
  await flush()
  assert.equal(listenerCount(), 0)

  // resetForTest removes listeners even if never unlocked.
  isSupported = true
  await core.bootstrap({
    autoConnectNetwork: false,
    installGlobalErrorHandlers: false,
    applyScreenOrientation: false,
  })
  assert.equal(listenerCount(), 3)
  core.resetForTest()
  assert.equal(listenerCount(), 0)
  assert.ok(events.includes('Sounds_SoundPlayer.unlockFromUserGesture'))
})

test('AppCore.bootstrap() runs against real internal.ts module graph in headless Node VM without Egret/Stage/ResManager', async () => {
  const intervalIds = new Set()
  const timeoutIds = new Set()
  const pushStateCalls = []
  const winListeners = new Map()
  const origSetInterval = globalThis.setInterval
  const origClearInterval = globalThis.clearInterval
  const origSetTimeout = globalThis.setTimeout
  const origClearTimeout = globalThis.clearTimeout
  const storageMap = new Map([
    ['TinyWarsStorage_Test_StageScale', '135'],
    ['TinyWarsStorage_Test_ShowUnitAnimation', '0'],
    ['TinyWarsStorage_Test_SoundMainVolume', '0.45'],
  ])
  const mockLocalStorage = {
    getItem: key => (storageMap.has(key) ? storageMap.get(key) : null),
    setItem: (key, value) => { storageMap.set(key, String(value)) },
    removeItem: key => { storageMap.delete(key) },
  }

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
      localStorage: mockLocalStorage,
      location: { href: 'https://tinywars.example/' },
      history: {
        pushState(state, title, url) {
          pushStateCalls.push({ state, title, url })
        },
      },
      addEventListener(type, fn) {
        let list = winListeners.get(type)
        if (!list) {
          list = []
          winListeners.set(type, list)
        }
        list.push(fn)
      },
      removeEventListener(type, fn) {
        const list = winListeners.get(type)
        if (!list) return
        const idx = list.indexOf(fn)
        if (idx >= 0) list.splice(idx, 1)
      },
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
  const store = internal.AppSessions_NavigationStore
  const activeWarStore = internal.AppSessions_ActiveWarStore
  const draftStore = internal.AppSessions_SessionDraftStore
  const overlayCoordinator = internal.AppSessions_NavigationOverlayCoordinator
  const dispatcher = internal.Notifications_Dispatcher
  const usersModel = internal.Users_Model
  const networkStore = internal.AppSessions_NetworkStore
  const langStore = internal.AppSessions_LangStore
  const authUserStore = internal.AppSessions_AuthUserStore
  const localSettingsStore = internal.AppSessions_LocalSettingsStore
  const lobbyBadgeStore = internal.Lobby_BadgeStore
  const domainRegistry = internal.AppSessions_DomainReadModelRegistry
  const pubCtrl = internal.AuxiliaryTypes_ReadResource.createMemoryReadResource({
    accessor: new internal.AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor({ fetchData: () => new Promise(() => {}) }),
  })
  const userCtrl = internal.AuxiliaryTypes_ReadResource.createMemoryReadResource({
    accessor: new internal.AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor({ fetchData: () => new Promise(() => {}) }),
  })
  const unregPub = domainRegistry.registerReadResource('test.bootstrap.pub', 'public', pubCtrl)
  const unregUser = domainRegistry.registerReadResource('test.bootstrap.user', 'user', userCtrl)

  try {
    store.resetForTest()
    activeWarStore.reset()
    draftStore.resetForTest()
    overlayCoordinator.resetForTest()
    core.resetForTest()
    assert.equal('ResManager' in internal, false)
    assert.equal('Stages_EgretHost' in internal, false)
    assert.equal('Egret_Egret' in internal, false)
    assert.equal('Stages_BoardRuntime' in internal, false)

    // Default mode (requireUiReadyForLobby omitted -> false): enters Lobby immediately on login.
    let stageScaleDuringStorageReady = null
    let showUnitAnimationDuringStorageReady = null
    await core.bootstrap({
      initLangText: async () => {
        internal.Lang_CommonText.CommonText[internal.Lang_TextType.TextType.A0014] = ['offline', 'offline', 'offline']
      },
      onStorageReady: () => {
        const snap = localSettingsStore.getSnapshot()
        stageScaleDuringStorageReady = snap.display.stageScale
        showUnitAnimationDuringStorageReady = snap.graphics.showUnitAnimation
      },
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
    })

    assert.equal(stageScaleDuringStorageReady, 135)
    assert.equal(showUnitAnimationDuringStorageReady, false)
    assert.equal(localSettingsStore.getSnapshot().audio.mainVolume, 0.45)
    assert.equal(localSettingsStore.getSnapshot().display.stageScale, 135)
    assert.equal(localSettingsStore.getSnapshot().graphics.showUnitAnimation, false)

    assert.equal(store.getCurrentRoute().type, 'Login')
    assert.equal(core.getIsUiReady(), false)
    assert.equal(internal.Helpers_Compatibility.isPreventBrowserBackEnabled(), false)
    assert.equal(internal.AppSessions_NavigationBackController.isBrowserBackSentinelInstalled(), true)
    assert.equal(internal.AppSessions_WarInputController.isInstalled(), true)
    assert.equal(internal.AppSessions_CrossTabSync.isInstalled(), true)
    assert.equal(internal.AppSessions_UnloadGuard.isInstalled(), true)
    assert.equal(winListeners.get('beforeunload')?.length ?? 0, 1)
    assert.equal(internal.AppSessions_NavigationBackController.getSentinelState(), 'armed')
    assert.equal(typeof trackedGlobals.window.TW_HANDLE_BACK_BUTTON, 'function')
    assert.equal(pushStateCalls.length, 1)
    assert.deepEqual({ ...pushStateCalls[0].state }, { __twBackSentinel: true })
    assert.equal(winListeners.get('popstate')?.length ?? 0, 1)
    assert.equal('ResManager' in internal, false)
    assert.equal('Stages_EgretHost' in internal, false)
    assert.equal('Egret_Egret' in internal, false)
    assert.equal('Stages_BoardRuntime' in internal, false)

    // Verify NavigationOverlayCoordinator is installed and active after bootstrap.
    const probeOverlayId = store.pushOverlay({ panelId: 'TestBlockingModal', blocking: true })
    assert.equal(overlayCoordinator.isModalBlockerHeld(), true)
    store.closeOverlay(probeOverlayId)
    assert.equal(overlayCoordinator.isModalBlockerHeld(), false)

    usersModel.updateOnMsgUserLogin({ getUserSelfInfo: () => null })
    dispatcher.dispatch('MsgUserLogin')
    assert.equal(store.getCurrentRoute().type, 'Lobby')
    assert.equal(core.getIsUiReady(), false)
    assert.equal('ResManager' in internal, false)
    assert.equal('Stages_EgretHost' in internal, false)
    assert.equal('Egret_Egret' in internal, false)
    assert.equal('Stages_BoardRuntime' in internal, false)

    const realNormalDraft = draftStore.putDraft({ temp: true })
    const realPinnedDraft = draftStore.putDraft({ keep: true }, { prefix: 'pin', pinned: true })
    internal.Chat_Provider.setTimestampForNextReqAllMessages(999999)
    assert.equal(draftStore.getSize(), 2)
    assert.equal(internal.Chat_Provider.getTimestampForNextReqAllMessages(), 999999)

    dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => 0 } })
    assert.equal(store.getCurrentRoute().type, 'Login')
    assert.equal(usersModel.getIsLoggedIn(), false)
    assert.equal(draftStore.hasDraft(realNormalDraft), false)
    assert.equal(draftStore.hasDraft(realPinnedDraft), false)
    assert.equal(draftStore.getSize(), 0)
    assert.equal(internal.Chat_Provider.getTimestampForNextReqAllMessages(), 0)

    // Gated mode (requireUiReadyForLobby: true) with explicit enableBrowserBackSentinel: false skips sentinel while keeping legacy opt-in.
    core.resetForTest()
    store.resetForTest()
    assert.equal(internal.AppSessions_NavigationBackController.isBrowserBackSentinelInstalled(), false)
    assert.equal(internal.AppSessions_WarInputController.isInstalled(), false)
    assert.equal(internal.AppSessions_UnloadGuard.isInstalled(), false)
    assert.equal(winListeners.get('beforeunload')?.length ?? 0, 0)
    assert.equal(winListeners.get('popstate')?.length ?? 0, 0)
    pushStateCalls.length = 0

    await core.bootstrap({
      requireUiReadyForLobby: true,
      preventBrowserBack: true,
      initLangText: async () => {
        internal.Lang_CommonText.CommonText[internal.Lang_TextType.TextType.A0014] = ['offline', 'offline', 'offline']
      },
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
    })

    assert.equal(store.getCurrentRoute().type, 'Login')
    assert.equal(core.getIsUiReady(), false)
    assert.equal(internal.Helpers_Compatibility.isPreventBrowserBackEnabled(), true)
    assert.equal(internal.AppSessions_NavigationBackController.isBrowserBackSentinelInstalled(), false)
    assert.equal(internal.AppSessions_WarInputController.isInstalled(), true)
    assert.equal(pushStateCalls.length, 1)
    assert.equal(winListeners.get('popstate')?.length ?? 0, 1)

    usersModel.updateOnMsgUserLogin({ getUserSelfInfo: () => null })
    dispatcher.dispatch('MsgUserLogin')
    assert.equal(store.getCurrentRoute().type, 'Login')

    core.setUiReady(true)
    assert.equal(store.getCurrentRoute().type, 'Lobby')
    assert.equal('ResManager' in internal, false)
    assert.equal('Stages_EgretHost' in internal, false)
    assert.equal('Egret_Egret' in internal, false)
    assert.equal('Stages_BoardRuntime' in internal, false)

    dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => 0 } })
    assert.equal(store.getCurrentRoute().type, 'Login')
    assert.equal(usersModel.getIsLoggedIn(), false)

    // Verify DomainReadModelRegistry lifecycle end-to-end (disconnect, logout, resetForTest).
    pubCtrl.setData('k', 'pub-val')
    userCtrl.setData('k', 'user-val')
    const pubPending = pubCtrl.resource.load('k', true)
    const userPending = userCtrl.resource.load('k', true)
    dispatcher.dispatch('NetworkDisconnected')
    assert.equal(await pubPending, null)
    assert.equal(await userPending, null)
    assert.equal(pubCtrl.resource.getSnapshot('k').data, 'pub-val')
    assert.equal(userCtrl.resource.getSnapshot('k').data, 'user-val')

    dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => 0 } })
    assert.equal(pubCtrl.resource.getSnapshot('k').data, 'pub-val')
    assert.equal(userCtrl.resource.getSnapshot('k').status, 'idle')
    assert.equal(userCtrl.resource.getSnapshot('k').hasData, false)

    userCtrl.setData('k', 'user-val-before-reset')

    // Dirty base & navigation stores and attach subscribers; resetForTest() must reset snapshots and clear listeners.
    let networkCalled = false
    let langCalled = false
    let authCalled = false
    let localSettingsCalled = false
    let navCalled = false
    let activeWarCalled = false
    let draftCalled = false
    let lobbyBadgeCalled = false
    networkStore.subscribe(() => { networkCalled = true })
    langStore.subscribe(() => { langCalled = true })
    authUserStore.subscribe(() => { authCalled = true })
    localSettingsStore.subscribe(() => { localSettingsCalled = true })
    lobbyBadgeStore.subscribe(() => { lobbyBadgeCalled = true })
    store.subscribe(() => { navCalled = true })
    activeWarStore.subscribe(() => { activeWarCalled = true })
    draftStore.subscribe(() => { draftCalled = true })
    networkStore.updateState({ status: 'connected', isConnected: true, hasEverConnected: true })
    langStore.setLanguageType(internal.Lang_Constants.LanguageType.English)
    langStore.setTextLoaded(true)
    usersModel.setSelfAccount('dirty-account')
    localSettingsStore.updateSlices({ display: { stageScale: 180 } })
    lobbyBadgeStore.applyServerSummary({
      myTurnWarArray: [{ warId: 1, warType: 1 }],
      mcrActionableRoomIdArray: [],
      ccrActionableRoomIdArray: [],
      mfrActionableRoomIdArray: [],
      mrrActionableRoomIdArray: [],
      mmrActionableRoomIdArray: [],
      atrActionableRoomIdArray: [],
      watchRequestedWarIdArray: [],
      registrationTourneyIdArray: [],
      reviewingMapCount: 0,
    }, 1000)
    store.pushOverlay({ panelId: 'DirtyBlockingModal', blocking: true })
    activeWarStore.setActiveWar({
      kind: 'MultiPlayerWar',
      war: {
        id: 'dirty-war',
        getIsRunning: () => false,
        getIsExecutingAction: () => false,
        getTurnManager: () => ({ getTurnIndex: () => 1, getPhaseCode: () => 0, getPlayerIndexInTurn: () => 1 }),
        getPlayerIndexInTurn: () => 1,
        getPlayer: () => ({ getUnitAndTileSkinId: () => 1 }),
        getInstanceWarRule: () => ({ getTaskObjectiveFullData: () => null }),
        getTaskObjectiveManager: () => ({ getStateArray: () => [] }),
        getPlayerInTurn: () => ({
          getUserId: () => null,
          getTeamIndex: () => 1,
          getCoId: () => 0,
          getAliveState: () => 0,
          getFund: () => 0,
          getCoCurrentEnergy: () => 0,
          getCoMaxEnergy: () => 0,
          getCoPowerEnergy: () => null,
          getCoSuperPowerEnergy: () => null,
          getCoZoneExpansionEnergyList: () => null,
          getCoUsingSkillType: () => 0,
          getCoEnergyType: () => 0,
          getCoSkills: () => [],
          checkCanUseCoSkill: () => false,
          checkIsNeutral: () => false,
          getActiveTalentDraw: () => null,
          getPendingTalentDrawTicketArray: () => [],
        }),
        getPlayerManager: () => ({ getWatcherTeamIndexesForSelf: () => new Set([1]), getAllPlayers: () => [] }),
        getFogMap: () => ({ checkHasFogCurrently: () => false }),
        getTileMap: () => ({ getMapSize: () => ({ width: 0, height: 0 }), getTotalIncomeForPlayer: () => 0 }),
        getUnitMap: () => ({ getAllUnitsOnMap: () => [], getUnitOnMap: () => null }),
        getWeatherManager: () => ({ getCurrentWeatherType: () => null }),
        getCursor: () => null,
        getActionPlanner: () => null,
        getDamagePreviewSettings: () => ({ isEnabled: false, settings: [] }),
        getIdleUnitGridIndex: () => null,
        getIdleBuildingGridIndex: () => null,
        getBootRestTime: () => null,
        getVisionTeamIndex: () => null,
        checkCanTickVisionTeamIndex: () => false,
        getPlayerIndexLoggedIn: () => null,
      },
    })
    draftStore.putDraft({ dirty: true }, { prefix: 'dirty' })
    assert.equal(overlayCoordinator.isModalBlockerHeld(), true)
    assert.ok(networkStore.getSnapshot().revision > 0)
    assert.ok(langStore.getSnapshot().revision > 0)
    assert.ok(authUserStore.getSnapshot().revision > 0)
    assert.ok(localSettingsStore.getSnapshot().revision > 0)
    assert.ok(lobbyBadgeStore.getSnapshot().revision > 0)
    assert.ok(store.getSnapshot().revision > 0)
    assert.ok(activeWarStore.getSnapshot().revision > 0)
    assert.ok(draftStore.getSnapshot().revision > 0)

    networkCalled = false
    langCalled = false
    authCalled = false
    localSettingsCalled = false
    lobbyBadgeCalled = false
    navCalled = false
    activeWarCalled = false
    draftCalled = false
    core.resetForTest()
    assert.equal(internal.AppSessions_CrossTabSync.isInstalled(), false)
    assert.equal(winListeners.get('storage')?.length ?? 0, 0)
    assert.equal(pubCtrl.resource.getSnapshot('k').status, 'idle')
    assert.equal(userCtrl.resource.getSnapshot('k').status, 'idle')
    assert.equal(overlayCoordinator.isModalBlockerHeld(), false)
    assert.equal(networkStore.getSnapshot().revision, 0)
    assert.equal(networkStore.getSnapshot().status, 'idle')
    assert.equal(langStore.getSnapshot().revision, 0)
    assert.equal(langStore.getSnapshot().isTextLoaded, false)
    assert.equal(authUserStore.getSnapshot().revision, 0)
    assert.equal(authUserStore.getSnapshot().auth.account, null)
    assert.equal(localSettingsStore.getSnapshot().revision, 0)
    assert.equal(localSettingsStore.getSnapshot().display.stageScale, 100)
    assert.equal(lobbyBadgeStore.getSnapshot().revision, 0)
    assert.equal(lobbyBadgeStore.getSnapshot().isHydrated, false)
    assert.equal(store.getSnapshot().revision, 0)
    assert.equal(store.getCurrentRoute().type, 'Boot')
    assert.equal(store.getOverlayStack().length, 0)
    assert.equal(activeWarStore.getSnapshot().revision, 0)
    assert.equal(activeWarStore.getActiveWar(), null)
    assert.equal(draftStore.getSnapshot().revision, 0)
    assert.equal(draftStore.getSize(), 0)
    assert.equal(networkCalled, false)
    assert.equal(langCalled, false)
    assert.equal(authCalled, false)
    assert.equal(localSettingsCalled, false)
    assert.equal(lobbyBadgeCalled, false)
    assert.equal(navCalled, false)
    assert.equal(activeWarCalled, false)
    assert.equal(draftCalled, false)
    networkStore.updateState({ status: 'connecting' })
    langStore.setTextLoaded(true)
    authUserStore.applyProjection({ ...authUserStore.getSnapshot(), forceBumpRevision: true })
    localSettingsStore.updateSlices({ display: { stageScale: 120 } })
    lobbyBadgeStore.applyServerSummary({
      myTurnWarArray: [{ warId: 2, warType: 1 }],
      mcrActionableRoomIdArray: [],
      ccrActionableRoomIdArray: [],
      mfrActionableRoomIdArray: [],
      mrrActionableRoomIdArray: [],
      mmrActionableRoomIdArray: [],
      atrActionableRoomIdArray: [],
      watchRequestedWarIdArray: [],
      registrationTourneyIdArray: [],
      reviewingMapCount: 0,
    }, 2000)
    store.pushRoute({ type: 'Lobby' })
    activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war: { id: 'post-reset' } })
    draftStore.putDraft({ postReset: true })
    assert.equal(networkCalled, false)
    assert.equal(langCalled, false)
    assert.equal(authCalled, false)
    assert.equal(localSettingsCalled, false)
    assert.equal(lobbyBadgeCalled, false)
    assert.equal(navCalled, false)
    assert.equal(activeWarCalled, false)
    assert.equal(draftCalled, false)
  } finally {
    unregPub()
    unregUser()
    core.resetForTest()
    assert.equal(internal.Helpers_Compatibility.isPreventBrowserBackEnabled(), false)
    assert.equal(winListeners.get('popstate')?.length ?? 0, 0)
    internal.Helpers_Compatibility.resetForTest()
    overlayCoordinator.resetForTest()
    store.resetForTest()
    activeWarStore.reset()
    draftStore.resetForTest()
    for (const id of intervalIds) origClearInterval(id)
    for (const id of timeoutIds) origClearTimeout(id)
  }
})

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function createLegacyShellHarness(overrides = {}) {
  const calls = []
  const consoleErrors = []
  const loggerWarnings = []
  const createdButtons = []
  let reloadCount = 0
  let outLoadingRemoved = false

  const loadingText = {
    id: 'loadingTxt',
    children: [],
    replaceChildren(...items) {
      this.children = items
      calls.push({ type: 'loadingTxt.replaceChildren', items })
    },
    getRetryButton() {
      return this.children.find(item => item && typeof item === 'object' && item.tagName === 'BUTTON') ?? null
    },
    getText() {
      return this.children
        .map(item => (typeof item === 'string' ? item : item?.textContent ?? ''))
        .join('')
    },
  }

  const body = {
    removeChild(node) {
      if (node === outLoadingLayer) {
        outLoadingRemoved = true
        node.parentNode = null
        calls.push('removeLoadingDom')
      }
    },
  }

  const outLoadingLayer = {
    id: 'outLoadingLayer',
    parentNode: body,
  }

  const documentObj = {
    body,
    getElementById(id) {
      if (id === 'loadingTxt') return loadingText
      if (id === 'outLoadingLayer') return outLoadingRemoved ? null : outLoadingLayer
      return null
    },
    createElement(tag) {
      const el = {
        tagName: tag.toUpperCase(),
        textContent: '',
        disabled: false,
        onclick: null,
      }
      if (tag === 'button') createdButtons.push(el)
      return el
    },
  }

  const windowObj = {
    document: documentObj,
    location: {
      reload() {
        ++reloadCount
        calls.push('window.location.reload')
      },
    },
  }

  const internal = {}
  const appUiBridgeCompiled = ts.transpileModule(
    readFileSync(new URL('../src/uiBridges/AppUiBridge.ts', import.meta.url), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const bridgeCtx = {
    exports: {},
    require(specifier) {
      assert.match(specifier, /\/internal(?:\.ts)?$/)
      return internal
    },
  }
  vm.runInNewContext(appUiBridgeCompiled, bridgeCtx)

  const domHostUnsubscribeCount = []
  const leaseReleaseCount = []
  const sceneSyncUnsubscribeCount = []
  const legacyModalBackReleaseCount = []
  let registeredLegacyModalBackHandler = null
  const exemptPanelIdHistory = []
  let registeredStageScaleApplier = null
  const stageScaleApplierHistory = []
  let isBooted = false

  const domHostDeps = {
    UiBridges_MapPreviewBridge: {
      getSnapshot: () => ({
        isOpen: false,
        isReady: false,
        transformId: 0,
        safeAreaStage: { left: 0, right: 0, top: 0, bottom: 0 },
        backdropEnabled: false,
        revision: 0,
      }),
      subscribe: () => () => {},
    },
    UiBridges_CanvasSurfaceBridge: {
      getSnapshot: () => ({
        isCanvasActive: false,
        isBoardActive: false,
        isMapPreviewActive: false,
        activeLegacyForegroundPanelIds: [],
        activeLegacyModalPanelIds: [],
        shouldYieldOpaquePage: false,
        shouldYieldOverlayInput: false,
        revision: 0,
      }),
      subscribe: () => () => {},
      setCanvasActive: () => {},
      setMapPreviewActive: () => {},
    },
    UiBridges_PanelOverrideRegistry: {
      hasOverride: () => false,
    },
  }
  const domHostCompiled = ts.transpileModule(
    readFileSync(new URL('../src/stages/DomHost.ts', import.meta.url), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const domHostCtx = {
    exports: {},
    document: documentObj,
    window: windowObj,
    Object,
    Boolean,
    Promise,
    require(specifier) {
      assert.match(specifier, /\/internal(?:\.ts)?$/)
      return domHostDeps
    },
  }
  vm.runInNewContext(domHostCompiled, domHostCtx)
  const domHost = domHostCtx.exports

  const bootstrapErrors = []
  Object.assign(internal, {
    UiBridges_AppUiBridge: bridgeCtx.exports,
    AppSessions_ClientErrorReporter: {
      reportBootstrapError: (stage, error, extra) => {
        bootstrapErrors.push({ stage, error, extra })
        return true
      },
    },
    GamePanels_Manager: {
      setYieldExemptPanelIds: panelIds => {
        const copy = Array.from(panelIds)
        exemptPanelIdHistory.push(copy)
        calls.push({ type: 'GamePanels_Manager.setYieldExemptPanelIds', panelIds: copy })
      },
      setModalExemptPanelIds: panelIds => {
        const copy = Array.from(panelIds)
        calls.push({ type: 'GamePanels_Manager.setModalExemptPanelIds', panelIds: copy })
      },
      clearLegacyForegroundPanelReport: () => {
        calls.push('GamePanels_Manager.clearLegacyForegroundPanelReport')
      },
      triggerTopLegacyModalBack: () => {
        calls.push('GamePanels_Manager.triggerTopLegacyModalBack')
        return 'none'
      },
      getActiveLegacyPanelCount: () => 0,
      subscribeActiveLegacyPanelCount: () => () => {},
    },
    AppSessions_NavigationBackController: {
      setLegacyModalBackHandler: handler => {
        registeredLegacyModalBackHandler = handler
        calls.push('NavigationBackController.setLegacyModalBackHandler:fn')
        const idx = legacyModalBackReleaseCount.length
        legacyModalBackReleaseCount.push(0)
        return () => {
          ++legacyModalBackReleaseCount[idx]
          if (registeredLegacyModalBackHandler === handler) {
            registeredLegacyModalBackHandler = null
          }
          calls.push('NavigationBackController.releaseLegacyModalBackHandler')
        }
      },
    },
    Stages_DomHost: {
      ...domHost,
      install: () => {
        calls.push('Stages_DomHost.install')
        const idx = domHostUnsubscribeCount.length
        domHostUnsubscribeCount.push(0)
        const unsub = domHost.install()
        return () => {
          ++domHostUnsubscribeCount[idx]
          calls.push('Stages_DomHost.unsubscribe')
          unsub()
        }
      },
    },
    UiBridges_LegacyUiBridgeAdapter: {
      install: () => calls.push('LegacyUiBridgeAdapter.install'),
      uninstallForTest: () => calls.push('LegacyUiBridgeAdapter.uninstallForTest'),
    },
    UiBridges_LegacyScenePanelSync: {
      install: () => {
        calls.push('LegacyScenePanelSync.install')
        const idx = sceneSyncUnsubscribeCount.length
        sceneSyncUnsubscribeCount.push(0)
        return () => {
          ++sceneSyncUnsubscribeCount[idx]
          calls.push('LegacyScenePanelSync.unsubscribe')
        }
      },
    },
    AppSessions_LocalSettingsController: {
      setStageScaleApplier: applier => {
        registeredStageScaleApplier = applier
        stageScaleApplierHistory.push(applier)
        calls.push(applier ? 'LocalSettingsController.setStageScaleApplier:fn' : 'LocalSettingsController.setStageScaleApplier:null')
      },
    },
    BaseWar_View_BwWarHudCoordinator: {
      init: () => calls.push('BwWarHudCoordinator.init'),
      uninstallForTest: () => calls.push('BwWarHudCoordinator.uninstallForTest'),
    },
    Stages_StageManager: {
      getScreenAdapterMode: () => overrides.screenAdapterMode ?? 'legacyScaled',
    },
    Stages_BoardHost: {
      captureCameraSnapshot: () => null,
      restoreCameraSnapshot: () => false,
    },
    Stages_EgretHost: {
      acquireRenderLease: owner => {
        calls.push(`Stages_EgretHost.acquireRenderLease:${owner}`)
        const idx = leaseReleaseCount.length
        leaseReleaseCount.push(0)
        return () => {
          ++leaseReleaseCount[idx]
          calls.push(`Stages_EgretHost.releaseRenderLease:${owner}`)
        }
      },
      isBooted: () => (overrides.isBooted ? overrides.isBooted() : isBooted),
      boot: async () => {
        calls.push('Stages_EgretHost.boot')
        const stage = overrides.boot ? await overrides.boot() : {}
        isBooted = true
        return stage
      },
      ensureLegacyUiReady: () => {
        calls.push('Stages_EgretHost.ensureLegacyUiReady')
        return overrides.ensureLegacyUiReady ? overrides.ensureLegacyUiReady() : Promise.resolve({})
      },
      ensureLegacyMainResourcesReady: async () => {
        calls.push('Stages_EgretHost.ensureLegacyMainResourcesReady')
        return overrides.ensureLegacyMainResourcesReady ? overrides.ensureLegacyMainResourcesReady() : undefined
      },
      setScreenAdapterMode: mode => {
        calls.push(`Stages_EgretHost.setScreenAdapterMode:${mode}`)
        overrides.setScreenAdapterMode?.(mode)
      },
      applyStageScale: scale => {
        calls.push(`Stages_EgretHost.applyStageScale:${scale}`)
        overrides.applyStageScale?.(scale)
      },
    },
    LocalData_Storage: {
      getStageScale: () => overrides.stageScale ?? 1.5,
    },
    ResManager: {
      setLegacySkinsUrl: () => {},
    },
    Helpers_InputGate: {
      subscribePointerBlocked: () => () => {},
      isPointerBlocked: () => false,
    },
    Ui_Components_UiTextInput: {
      blurActiveInput: () => false,
    },
    Logger: {
      warn: (...args) => loggerWarnings.push(args),
      error: (...args) => consoleErrors.push(args),
    },
    AppSessions_AppCore: {
      bootstrap: async options => {
        calls.push({
          type: 'AppCore.bootstrap',
          requireUiReadyForLobby: options.requireUiReadyForLobby,
          preventBrowserBack: options.preventBrowserBack,
          enableBrowserBackSentinel: options.enableBrowserBackSentinel,
        })
        if (overrides.bootstrap) {
          return overrides.bootstrap(options, calls)
        }
        await options.onStorageReady?.()
        await options.onBeforeFirstLoginScene?.()
        calls.push('gotoLogin')
      },
      setUiReady: isReady => {
        calls.push(`AppCore.setUiReady:${isReady}`)
        overrides.setUiReady?.(isReady)
      },
    },
  })

  const shellCompiled = ts.transpileModule(
    readFileSync(new URL('../src/uiBridges/LegacyUiShell.ts', import.meta.url), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const shellCtx = {
    exports: {},
    document: documentObj,
    window: windowObj,
    console: {
      ...console,
      error: (...args) => consoleErrors.push(args),
      warn: (...args) => loggerWarnings.push(args),
    },
    require(specifier) {
      if (specifier === '../assets/resource/AllSkins.json?url&no-inline') {
        return { default: '/assets/AllSkins-mock.json' }
      }
      assert.match(specifier, /\/internalLegacy(?:\.ts)?$/)
      return internal
    },
  }
  vm.runInNewContext(shellCompiled, shellCtx)

  return {
    shell: shellCtx.exports,
    appUiBridge: bridgeCtx.exports,
    calls,
    bootstrapErrors,
    consoleErrors,
    loggerWarnings,
    loadingText,
    createdButtons,
    domHostUnsubscribeCount,
    leaseReleaseCount,
    sceneSyncUnsubscribeCount,
    legacyModalBackReleaseCount,
    getRegisteredLegacyModalBackHandler: () => registeredLegacyModalBackHandler,
    exemptPanelIdHistory,
    getRegisteredStageScaleApplier: () => registeredStageScaleApplier,
    stageScaleApplierHistory,
    isOutLoadingRemoved: () => outLoadingRemoved,
    getReloadCount: () => reloadCount,
  }
}

test('LegacyUiShell.install() runs initializers + acquires legacy-ui-shell render lease in order, is idempotent, and uninstallForTest releases cleanly', () => {
  const h = createLegacyShellHarness()

  assert.equal(h.shell.getInstalledMode(), null)
  h.shell.install()
  h.shell.install()
  assert.equal(h.shell.getInstalledMode(), 'full')

  assert.deepEqual(h.calls, [
    'Stages_DomHost.install',
    { type: 'GamePanels_Manager.setYieldExemptPanelIds', panelIds: ['BroadcastPanel'] },
    {
      type: 'GamePanels_Manager.setModalExemptPanelIds',
      panelIds: [
        'MpwTopPanel',
        'MpwSidePanel',
        'SpwTopPanel',
        'SpwSidePanel',
        'RwTopPanel',
        'HrwTopPanel',
        'MeTopPanel',
        'ActionPlannerPanel',
        'BwTileBriefPanel',
        'BwUnitBriefPanel',
        'BwDamagePreviewPanel',
        'LobbyTopPanel',
        'LobbyBottomPanel',
        'LobbyTopRightPanel',
        'BroadcastPanel',
        'UserLoginPanel',
      ],
    },
    'LegacyUiBridgeAdapter.install',
    'LegacyScenePanelSync.install',
    'NavigationBackController.setLegacyModalBackHandler:fn',
    'LocalSettingsController.setStageScaleApplier:fn',
    'BwWarHudCoordinator.init',
    'Stages_EgretHost.acquireRenderLease:legacy-ui-shell',
  ])
  assert.deepEqual(h.domHostUnsubscribeCount, [0])
  assert.deepEqual(h.leaseReleaseCount, [0])
  assert.deepEqual(h.sceneSyncUnsubscribeCount, [0])
  assert.deepEqual(h.legacyModalBackReleaseCount, [0])
  assert.equal(typeof h.getRegisteredLegacyModalBackHandler(), 'function')
  assert.equal(h.getRegisteredLegacyModalBackHandler()(), 'none')
  assert.equal(typeof h.getRegisteredStageScaleApplier(), 'function')

  h.getRegisteredStageScaleApplier()(175)
  assert.equal(h.calls.includes('Stages_EgretHost.applyStageScale:175'), true)

  h.shell.uninstallForTest()
  h.shell.uninstallForTest()
  assert.equal(h.shell.getInstalledMode(), null)
  assert.deepEqual(h.domHostUnsubscribeCount, [1])
  assert.deepEqual(h.leaseReleaseCount, [1])
  assert.deepEqual(h.sceneSyncUnsubscribeCount, [1])
  assert.deepEqual(h.legacyModalBackReleaseCount, [1])
  assert.equal(h.getRegisteredLegacyModalBackHandler(), null)
  assert.deepEqual(h.exemptPanelIdHistory, [['BroadcastPanel'], []])
  assert.equal(h.getRegisteredStageScaleApplier(), null)
  assert.equal(h.stageScaleApplierHistory.length, 2)
  assert.equal(h.calls.filter(c => c === 'BwWarHudCoordinator.uninstallForTest').length, 1)
  const releaseLeaseIdx = h.calls.indexOf('Stages_EgretHost.releaseRenderLease:legacy-ui-shell')
  const uninstallCoordinatorIdx = h.calls.indexOf('BwWarHudCoordinator.uninstallForTest')
  const clearStageScaleIdx = h.calls.indexOf('LocalSettingsController.setStageScaleApplier:null')
  assert.ok(releaseLeaseIdx >= 0 && uninstallCoordinatorIdx > releaseLeaseIdx && uninstallCoordinatorIdx < clearStageScaleIdx)
  assert.ok(h.calls.indexOf('GamePanels_Manager.clearLegacyForegroundPanelReport') >= 0)
  assert.ok(h.calls.indexOf('LegacyUiBridgeAdapter.uninstallForTest') > h.calls.indexOf('LegacyScenePanelSync.unsubscribe'))
  assert.ok(h.calls.indexOf('LegacyUiBridgeAdapter.uninstallForTest') < h.calls.indexOf('GamePanels_Manager.clearLegacyForegroundPanelReport'))
  assert.equal(h.calls.filter(c => c === 'LegacyUiBridgeAdapter.uninstallForTest').length, 1)
  assert.ok(h.calls.indexOf('Stages_DomHost.unsubscribe') > h.calls.indexOf('GamePanels_Manager.clearLegacyForegroundPanelReport'))
  const clearModalExemptIdx = h.calls.findIndex(c => c && typeof c === 'object' && c.type === 'GamePanels_Manager.setModalExemptPanelIds' && c.panelIds.length === 0)
  const clearExemptIdx = h.calls.findIndex(c => c && typeof c === 'object' && c.type === 'GamePanels_Manager.setYieldExemptPanelIds' && c.panelIds.length === 0)
  assert.ok(clearModalExemptIdx >= 0 && clearModalExemptIdx < h.calls.indexOf('GamePanels_Manager.clearLegacyForegroundPanelReport'))
  assert.ok(clearExemptIdx >= 0 && clearExemptIdx < h.calls.indexOf('GamePanels_Manager.clearLegacyForegroundPanelReport'))

  h.shell.install()
  assert.equal(h.shell.getInstalledMode(), 'full')
  assert.deepEqual(h.domHostUnsubscribeCount, [1, 0])
  assert.deepEqual(h.leaseReleaseCount, [1, 0])
  assert.deepEqual(h.sceneSyncUnsubscribeCount, [1, 0])
  assert.equal(typeof h.getRegisteredStageScaleApplier(), 'function')
})

test('LegacyUiShell.startLegacyApp() runs happy path with non-blocking bg_002 download after gotoLogin', async () => {
  const mainDeferred = createDeferred()
  const h = createLegacyShellHarness({
    stageScale: 1.25,
    ensureLegacyMainResourcesReady: () => mainDeferred.promise,
  })

  const startPromise = h.shell.startLegacyApp()
  await new Promise(resolve => setImmediate(resolve))

  assert.equal(h.isOutLoadingRemoved(), true)
  const installIdx = h.calls.indexOf('Stages_EgretHost.acquireRenderLease:legacy-ui-shell')
  const uiReadyIdx = h.calls.indexOf('Stages_EgretHost.ensureLegacyUiReady')
  const bootstrapIdx = h.calls.findIndex(c => c && typeof c === 'object' && c.type === 'AppCore.bootstrap')
  const bootIdx = h.calls.indexOf('Stages_EgretHost.boot')
  const scaleIdx = h.calls.indexOf('Stages_EgretHost.applyStageScale:1.25')
  const removeDomIdx = h.calls.indexOf('removeLoadingDom')
  const gotoLoginIdx = h.calls.indexOf('gotoLogin')
  const mainLoadIdx = h.calls.indexOf('Stages_EgretHost.ensureLegacyMainResourcesReady')

  assert.ok(installIdx >= 0 && installIdx < uiReadyIdx)
  assert.ok(installIdx < bootstrapIdx)
  assert.equal(h.calls[bootstrapIdx].requireUiReadyForLobby, true)
  assert.equal(h.calls[bootstrapIdx].preventBrowserBack, undefined)
  assert.equal(h.calls[bootstrapIdx].enableBrowserBackSentinel, undefined)
  assert.ok(bootIdx < scaleIdx)
  assert.ok(removeDomIdx < gotoLoginIdx)
  assert.ok(gotoLoginIdx < mainLoadIdx)
  assert.equal(h.calls.includes('AppCore.setUiReady:true'), false)

  mainDeferred.resolve()
  await startPromise
  assert.equal(h.calls.includes('AppCore.setUiReady:true'), true)
  assert.equal(h.getReloadCount(), 0)
})

test('LegacyUiShell.startLegacyApp() retries ensureLegacyUiReady() in-place after boot/ui failures without page reload', async () => {
  let bootAttempts = 0
  let uiAttempts = 0
  const h = createLegacyShellHarness({
    stageScale: 2,
    boot: async () => {
      ++bootAttempts
      if (bootAttempts === 1) throw new Error('boot failed once')
      return {}
    },
    ensureLegacyUiReady: async () => {
      ++uiAttempts
      if (uiAttempts === 1) throw new Error('boot failed once')
      if (uiAttempts === 2) throw new Error('skins failed twice')
      return {}
    },
  })

  const startPromise = h.shell.startLegacyApp()
  await new Promise(resolve => setImmediate(resolve))

  assert.equal(uiAttempts, 1)
  assert.equal(h.isOutLoadingRemoved(), false)
  assert.equal(h.calls.includes('gotoLogin'), false)
  assert.equal(h.calls.includes('Stages_EgretHost.applyStageScale:2'), false)
  const retry1 = h.loadingText.getRetryButton()
  assert.ok(retry1)
  assert.match(h.loadingText.getText(), /Failed to load UI resources/)

  retry1.onclick()
  assert.equal(retry1.disabled, true)
  assert.match(h.loadingText.getText(), /Retrying/)
  await new Promise(resolve => setImmediate(resolve))

  assert.equal(uiAttempts, 2)
  assert.equal(h.isOutLoadingRemoved(), false)
  assert.equal(h.calls.includes('gotoLogin'), false)
  const retry2 = h.loadingText.getRetryButton()
  assert.ok(retry2)
  assert.notEqual(retry2, retry1)

  retry2.onclick()
  await startPromise

  assert.equal(uiAttempts, 3)
  assert.equal(h.getReloadCount(), 0)
  assert.deepEqual(h.bootstrapErrors.map(e => e.stage), ['legacyUiResources', 'legacyUiResources'])
  assert.equal(h.calls.includes('Stages_EgretHost.applyStageScale:2'), true)
  assert.equal(h.isOutLoadingRemoved(), true)
  assert.equal(h.calls.includes('gotoLogin'), true)
  assert.equal(h.calls.includes('AppCore.setUiReady:true'), true)
})

test('LegacyUiShell.startLegacyApp() skips redundant boot in onStorageReady when initial ensureLegacyUiReady fails before boot, and still applies scale if already booted', async () => {
  // Case 1: initial ensureLegacyUiReady() fails while not booted -> onStorageReady skips duplicate boot
  {
    let uiAttempts = 0
    let booted = false
    let bootCalls = 0
    const h = createLegacyShellHarness({
      stageScale: 1.75,
      isBooted: () => booted,
      boot: async () => {
        ++bootCalls
        booted = true
        return {}
      },
      ensureLegacyUiReady: async () => {
        ++uiAttempts
        if (uiAttempts === 1) {
          throw new Error('initial boot failure')
        }
        booted = true
        return {}
      },
      bootstrap: async options => {
        await Promise.resolve()
        await Promise.resolve()
        await options.onStorageReady?.()
        await options.onBeforeFirstLoginScene?.()
        h.calls.push('gotoLogin')
      },
    })

    const startPromise = h.shell.startLegacyApp()
    await new Promise(resolve => setImmediate(resolve))

    assert.equal(uiAttempts, 1)
    assert.equal(bootCalls, 0)
    assert.equal(h.calls.includes('Stages_EgretHost.applyStageScale:1.75'), false)
    assert.equal(h.isOutLoadingRemoved(), false)

    const retryBtn = h.loadingText.getRetryButton()
    assert.ok(retryBtn)
    retryBtn.onclick()
    await startPromise

    assert.equal(uiAttempts, 2)
    assert.equal(bootCalls, 0)
    assert.equal(h.calls.filter(c => c === 'Stages_EgretHost.applyStageScale:1.75').length, 1)
    assert.equal(h.isOutLoadingRemoved(), true)
    assert.equal(h.calls.includes('gotoLogin'), true)
    assert.equal(h.calls.includes('AppCore.setUiReady:true'), true)
  }

  // Case 2: boot already succeeded, skins/config failed before onStorageReady -> onStorageReady still applies scale once
  {
    let uiAttempts = 0
    let booted = true
    let bootCalls = 0
    const h = createLegacyShellHarness({
      stageScale: 1.5,
      isBooted: () => booted,
      boot: async () => {
        ++bootCalls
        booted = true
        return {}
      },
      ensureLegacyUiReady: async () => {
        ++uiAttempts
        if (uiAttempts === 1) {
          throw new Error('skins failure after boot')
        }
        return {}
      },
      bootstrap: async options => {
        await Promise.resolve()
        await Promise.resolve()
        await options.onStorageReady?.()
        await options.onBeforeFirstLoginScene?.()
        h.calls.push('gotoLogin')
      },
    })

    const startPromise = h.shell.startLegacyApp()
    await new Promise(resolve => setImmediate(resolve))

    assert.equal(uiAttempts, 1)
    assert.equal(bootCalls, 1)
    assert.equal(h.calls.filter(c => c === 'Stages_EgretHost.applyStageScale:1.5').length, 1)
    assert.equal(h.isOutLoadingRemoved(), false)

    const retryBtn = h.loadingText.getRetryButton()
    assert.ok(retryBtn)
    retryBtn.onclick()
    await startPromise

    assert.equal(uiAttempts, 2)
    assert.equal(bootCalls, 1)
    assert.equal(h.calls.filter(c => c === 'Stages_EgretHost.applyStageScale:1.5').length, 1)
    assert.equal(h.isOutLoadingRemoved(), true)
    assert.equal(h.calls.includes('gotoLogin'), true)
    assert.equal(h.calls.includes('AppCore.setUiReady:true'), true)
  }
})

test('LegacyUiShell.startLegacyApp() prevents unhandledrejection when CommonText fails concurrently with ensureLegacyUiReady rejection', async () => {
  const uiDeferred = createDeferred()
  const unhandled = []
  const onUnhandled = reason => unhandled.push(reason)
  process.on('unhandledRejection', onUnhandled)

  try {
    const h = createLegacyShellHarness({
      ensureLegacyUiReady: () => uiDeferred.promise,
      bootstrap: async options => {
        options.onLangTextError?.(new Error('lang failed'))
      },
    })

    const startPromise = h.shell.startLegacyApp()
    uiDeferred.reject(new Error('concurrent legacy ui failure'))
    await startPromise
    await new Promise(resolve => setTimeout(resolve, 20))

    assert.deepEqual(unhandled, [])
    assert.deepEqual(h.bootstrapErrors, [])
    assert.equal(h.calls.includes('Stages_EgretHost.ensureLegacyMainResourcesReady'), false)
    assert.equal(h.calls.includes('AppCore.setUiReady:true'), false)
    assert.match(h.loadingText.getText(), /Failed to load language resources/)
    const langRetryBtn = h.loadingText.getRetryButton()
    assert.ok(langRetryBtn)
    langRetryBtn.onclick()
    assert.equal(h.getReloadCount(), 1)
  } finally {
    process.off('unhandledRejection', onUnhandled)
  }
})

test('LegacyUiShell.loadLegacyMainResourcesWithRetry() prompts via AppUiBridge confirmAsync on failure and recovers or cancels cleanly', async () => {
  // Case 1: fail once -> confirm retry -> succeed -> setUiReady(true)
  {
    let attempts = 0
    let confirmCalls = 0
    let enteredLobby = false
    const h = createLegacyShellHarness({
      ensureLegacyMainResourcesReady: async () => {
        ++attempts
        if (attempts === 1) throw new Error('bg_002 network error')
      },
      setUiReady: isReady => {
        if (isReady) enteredLobby = true
      },
    })
    h.appUiBridge.setHandler({
      showConfirm: options => {
        ++confirmCalls
        assert.match(options.getContent(), /Failed to load main resources/)
        assert.equal(options.getTextForConfirm(), 'Retry')
        options.callback()
      },
    })

    const result = await h.shell.loadLegacyMainResourcesWithRetry()
    assert.equal(result, true)
    assert.equal(attempts, 2)
    assert.equal(confirmCalls, 1)
    assert.equal(enteredLobby, true)
    assert.equal(h.loggerWarnings.length, 1)
    assert.deepEqual(h.bootstrapErrors.map(e => e.stage), ['legacyMainResources'])
  }

  // Case 2: fail -> user cancels -> returns false without setUiReady(true)
  {
    let attempts = 0
    let uiReadySet = false
    const h = createLegacyShellHarness({
      ensureLegacyMainResourcesReady: async () => {
        ++attempts
        throw new Error('bg_002 offline')
      },
      setUiReady: () => {
        uiReadySet = true
      },
    })
    h.appUiBridge.setHandler({
      showConfirm: options => {
        options.callbackOnCancel?.()
      },
    })

    const result = await h.shell.loadLegacyMainResourcesWithRetry()
    assert.equal(result, false)
    assert.equal(attempts, 1)
    assert.equal(uiReadySet, false)
    assert.equal(h.loggerWarnings.length, 2)
    assert.deepEqual(h.bootstrapErrors.map(e => e.stage), ['legacyMainResources'])
  }
})

test('Main.ts is decoupled from Egret DisplayObjectContainer/runEgret and removed EgretHost wrappers', () => {
  const mainSource = readFileSync(new URL('../src/Main.ts', import.meta.url), 'utf8')
  for (const forbidden of [
    'DisplayObjectContainer',
    'runEgret',
    'installFrameDriver',
    'initStage',
    'loadMainResources',
    'initWebPlayer',
  ]) {
    assert.equal(mainSource.includes(forbidden), false, `Main.ts must not reference ${forbidden}`)
  }
  for (const required of [
    'import("./internal.ts")',
    'import("./internalBoard.ts")',
    'import("./internalLegacy.ts")',
    'registerBoardLoader',
    'registerLegacyLoader',
    'ensureLegacyLoaded',
    'legacy.startLegacyApp()',
  ]) {
    assert.equal(mainSource.includes(required), true, `Main.ts must reference ${required}`)
  }
})

test('Main.ts runs two-stage Core-First bootstrap with staged retry, deduped error reporting, and lazy loader registration', async () => {
  const mainSource = readFileSync(new URL('../src/Main.ts', import.meta.url), 'utf8')
  const ast = ts.createSourceFile('Main.ts', mainSource, ts.ScriptTarget.Latest, true)
  for (const stmt of ast.statements) {
    if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) {
      assert.equal(
        stmt.moduleSpecifier.text.includes('internal'),
        false,
        `Main.ts must not statically import ${stmt.moduleSpecifier.text}`,
      )
    }
  }

  const transpiled = ts.transpileModule(mainSource, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2023,
      module: ts.ModuleKind.ESNext,
    },
  }).outputText

  const logoStyle = {}
  const loadingChildrenHistory = []
  let latestRetryButton = null
  const consoleErrors = []
  const bootstrapReports = []
  const stage2WaitMessages = []
  let pendingStage2Resolve = null
  let coreImportAttempts = 0
  let boardImportAttempts = 0
  let boardInstallCount = 0
  let legacyImportAttempts = 0
  let startLegacyAttempts = 0
  let registerBoardLoaderCalls = 0
  let registerLegacyLoaderCalls = 0
  let registeredBoardLoader = null

  const loadingText = {
    replaceChildren(...items) {
      loadingChildrenHistory.push(items)
    },
  }
  const doc = {
    getElementById(id) {
      if (id === 'logoCon') return { style: logoStyle }
      if (id === 'loadingTxt') return loadingText
      return null
    },
    createElement(tag) {
      assert.equal(tag, 'button')
      const btn = { textContent: '', disabled: false, onclick: null }
      latestRetryButton = btn
      return btn
    },
  }

  const legacyRuntimeInternal = {
    AppSessions_ClientErrorReporter: {
      reportBootstrapError(stage, error) {
        bootstrapReports.push({ stage, error })
        return true
      },
    },
  }
  const legacyRuntimeCompiled = ts.transpileModule(
    readFileSync(new URL('../src/uiBridges/LegacyRuntime.ts', import.meta.url), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const legacyRuntimeCtx = {
    exports: {},
    console: { ...console, error() {}, warn() {} },
    Error,
    Object,
    Promise,
    Set,
    WeakSet,
    Array,
    String,
    require(specifier) {
      assert.match(specifier, /\/internal(?:\.ts)?$/)
      return legacyRuntimeInternal
    },
  }
  vm.runInNewContext(legacyRuntimeCompiled, legacyRuntimeCtx)
  const legacyRuntime = legacyRuntimeCtx.exports
  const origRegisterLegacyLoader = legacyRuntime.registerLegacyLoader
  legacyRuntime.registerLegacyLoader = loader => {
    ++registerLegacyLoaderCalls
    return origRegisterLegacyLoader(loader)
  }

  const context = vm.createContext({
    document: doc,
    console: {
      ...console,
      error: (...args) => consoleErrors.push(args),
    },
  })

  const iconModule = new vm.SyntheticModule(['default'], function () {
    this.setExport('default', 'mock://loading-icon.png')
  }, { context, identifier: 'loadingIcon.png' })

  const coreModule = new vm.SyntheticModule([
    'UiBridges_BoardViewFactory',
    'UiBridges_LegacyRuntime',
    'Stages_DomHost',
    'AppSessions_ClientErrorReporter',
  ], function () {
    this.setExport('UiBridges_BoardViewFactory', {
      registerBoardLoader(loader) {
        ++registerBoardLoaderCalls
        registeredBoardLoader = loader
      },
    })
    this.setExport('UiBridges_LegacyRuntime', legacyRuntime)
    this.setExport('Stages_DomHost', {
      waitForLoadingRetry(message) {
        stage2WaitMessages.push(message)
        return new Promise(resolve => {
          pendingStage2Resolve = () => resolve(true)
        })
      },
    })
    this.setExport('AppSessions_ClientErrorReporter', legacyRuntimeInternal.AppSessions_ClientErrorReporter)
  }, { context, identifier: './internal.ts' })

  const boardModule = new vm.SyntheticModule(['Stages_BoardRuntime'], function () {
    this.setExport('Stages_BoardRuntime', {
      install() {
        ++boardInstallCount
      },
    })
  }, { context, identifier: './internalBoard.ts' })

  const legacyModule = new vm.SyntheticModule(['UiBridges_LegacyUiShell'], function () {
    this.setExport('UiBridges_LegacyUiShell', {
      createLegacyRuntimeHandle() {
        return Object.freeze({
          async startLegacyApp() {
            ++startLegacyAttempts
            if (startLegacyAttempts === 1) {
              throw new Error('shell start boom')
            }
          },
          install() {},
          uninstallForTest() {},
          getInstalledMode: () => null,
          ensureLegacyEmbeddedReady: async () => {},
        })
      },
    })
  }, { context, identifier: './internalLegacy.ts' })

  const ensureEvaluated = async mod => {
    if (mod.status === 'unlinked') {
      await mod.link(() => {
        throw new Error(`Unexpected link inside mock module ${mod.identifier}`)
      })
    }
    if (mod.status === 'linked') {
      await mod.evaluate()
    }
    return mod
  }

  const flush = async (turns = 6) => {
    for (let i = 0; i < turns; ++i) {
      await new Promise(resolve => setImmediate(resolve))
    }
  }

  const mainModule = new vm.SourceTextModule(transpiled, {
    context,
    identifier: 'Main.ts',
    importModuleDynamically: async specifier => {
      if (specifier === './internal.ts') {
        ++coreImportAttempts
        if (coreImportAttempts === 1) {
          throw new Error('core chunk 404')
        }
        return ensureEvaluated(coreModule)
      }
      if (specifier === './internalBoard.ts') {
        ++boardImportAttempts
        return ensureEvaluated(boardModule)
      }
      if (specifier === './internalLegacy.ts') {
        ++legacyImportAttempts
        if (legacyImportAttempts === 1) {
          throw new Error('legacy chunk 404')
        }
        return ensureEvaluated(legacyModule)
      }
      throw new Error(`Unexpected dynamic import from Main.ts: ${specifier}`)
    },
  })

  await mainModule.link(specifier => {
    if (specifier.includes('loadingIcon.png')) return iconModule
    throw new Error(`Unexpected static import from Main.ts: ${specifier}`)
  })
  await mainModule.evaluate()

  // Logo background is set synchronously before dynamic import settles.
  assert.equal(logoStyle.backgroundImage, 'url(mock://loading-icon.png)')

  // Stage 1: core import failure renders inline Retry button and does not report telemetry yet.
  await flush()
  assert.equal(coreImportAttempts, 1)
  assert.equal(registerBoardLoaderCalls, 0)
  assert.equal(registerLegacyLoaderCalls, 0)
  assert.equal(legacyImportAttempts, 0)
  assert.equal(bootstrapReports.length, 0)
  assert.ok(latestRetryButton)
  assert.equal(latestRetryButton.textContent, 'Retry')
  assert.match(String(loadingChildrenHistory[0][0]), /Failed to load application/)
  assert.equal(loadingChildrenHistory[0][1], ' ')
  assert.equal(loadingChildrenHistory[0][2], latestRetryButton)

  // Retry Stage 1 -> core loads, loaders register once, Stage 2 legacy chunk fails once & reports only "legacyChunk".
  latestRetryButton.onclick()
  assert.equal(latestRetryButton.disabled, true)
  assert.deepEqual(loadingChildrenHistory[1], ['Retrying...'])
  await flush()

  assert.equal(coreImportAttempts, 2)
  assert.equal(boardImportAttempts, 0)
  assert.equal(registerBoardLoaderCalls, 1)
  assert.equal(registerLegacyLoaderCalls, 1)
  assert.equal(legacyImportAttempts, 1)
  assert.equal(startLegacyAttempts, 0)
  assert.deepEqual(bootstrapReports.map(r => r.stage), ['legacyChunk'])
  assert.equal(stage2WaitMessages.length, 1)
  assert.ok(pendingStage2Resolve)

  // Retry Stage 2 after legacyChunk failure -> does NOT re-import core or re-register loaders;
  // legacy chunk loads, startLegacyApp fails once & reports "legacyShellStart".
  const resolveLegacyChunkRetry = pendingStage2Resolve
  pendingStage2Resolve = null
  resolveLegacyChunkRetry()
  await flush()

  assert.equal(coreImportAttempts, 2)
  assert.equal(registerBoardLoaderCalls, 1)
  assert.equal(registerLegacyLoaderCalls, 1)
  assert.equal(legacyImportAttempts, 2)
  assert.equal(startLegacyAttempts, 1)
  assert.deepEqual(bootstrapReports.map(r => r.stage), ['legacyChunk', 'legacyShellStart'])
  assert.equal(stage2WaitMessages.length, 2)
  assert.ok(pendingStage2Resolve)

  // Retry Stage 2 after startLegacyApp failure -> reuses cached legacy handle without re-importing legacy chunk.
  const resolveShellStartRetry = pendingStage2Resolve
  pendingStage2Resolve = null
  resolveShellStartRetry()
  await flush()

  assert.equal(pendingStage2Resolve, null)
  assert.equal(coreImportAttempts, 2)
  assert.equal(legacyImportAttempts, 2)
  assert.equal(startLegacyAttempts, 2)
  assert.equal(boardImportAttempts, 0)
  assert.equal(boardInstallCount, 0)
  assert.equal(consoleErrors.length, 3)

  // Registered boardLoader dynamically imports internalBoard.ts and installs Stages_BoardRuntime.
  assert.equal(typeof registeredBoardLoader, 'function')
  await registeredBoardLoader()
  assert.equal(boardImportAttempts, 1)
  assert.equal(boardInstallCount, 1)
})

test('Main.ts Stage 2 falls back to inline Retry when waitForLoadingRetry returns false and survives telemetry throw', async () => {
  const mainSource = readFileSync(new URL('../src/Main.ts', import.meta.url), 'utf8')
  const transpiled = ts.transpileModule(mainSource, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2023,
      module: ts.ModuleKind.ESNext,
    },
  }).outputText

  const runScenario = async hasLoadingTxt => {
    let coreAttempts = 0
    let registerBoardCalls = 0
    let registerLegacyCalls = 0
    let startLegacyAttempts = 0
    let latestRetryButton = null
    const loadingChildren = []
    const loadingText = {
      replaceChildren(...items) {
        loadingChildren.push(items)
      },
    }
    const doc = {
      getElementById(id) {
        if (id === 'logoCon') return { style: {} }
        if (id === 'loadingTxt') return hasLoadingTxt ? loadingText : null
        return null
      },
      createElement() {
        const btn = { textContent: '', disabled: false, onclick: null }
        latestRetryButton = btn
        return btn
      },
    }
    const context = vm.createContext({
      document: doc,
      console: { ...console, error() {} },
    })
    const iconModule = new vm.SyntheticModule(['default'], function () {
      this.setExport('default', 'mock://icon.png')
    }, { context, identifier: 'loadingIcon.png' })
    const coreModule = new vm.SyntheticModule([
      'UiBridges_BoardViewFactory',
      'UiBridges_LegacyRuntime',
      'Stages_DomHost',
      'AppSessions_ClientErrorReporter',
    ], function () {
      let loader = null
      this.setExport('UiBridges_BoardViewFactory', {
        registerBoardLoader() {
          ++registerBoardCalls
        },
      })
      this.setExport('UiBridges_LegacyRuntime', {
        registerLegacyLoader(fn) {
          ++registerLegacyCalls
          loader = fn
        },
        ensureLegacyLoaded: () => loader(),
        isReportedLegacyChunkError: () => false,
      })
      this.setExport('Stages_DomHost', {
        waitForLoadingRetry: async () => false,
      })
      this.setExport('AppSessions_ClientErrorReporter', {
        reportBootstrapError() {
          throw new Error('telemetry offline')
        },
      })
    }, { context, identifier: './internal.ts' })
    const legacyModule = new vm.SyntheticModule(['UiBridges_LegacyUiShell'], function () {
      this.setExport('UiBridges_LegacyUiShell', {
        createLegacyRuntimeHandle: () => ({
          startLegacyApp: async () => {
            ++startLegacyAttempts
            if (startLegacyAttempts === 1) {
              throw new Error('shell start boom')
            }
          },
          install() {},
          uninstallForTest() {},
          getInstalledMode: () => null,
          ensureLegacyEmbeddedReady: async () => {},
        }),
      })
    }, { context, identifier: './internalLegacy.ts' })

    const ensureEvaluated = async mod => {
      if (mod.status === 'unlinked') {
        await mod.link(() => {
          throw new Error(`Unexpected link inside ${mod.identifier}`)
        })
      }
      if (mod.status === 'linked') {
        await mod.evaluate()
      }
      return mod
    }
    const flush = async (turns = 6) => {
      for (let i = 0; i < turns; ++i) {
        await new Promise(resolve => setImmediate(resolve))
      }
    }

    const mainModule = new vm.SourceTextModule(transpiled, {
      context,
      identifier: 'Main.ts',
      importModuleDynamically: async specifier => {
        if (specifier === './internal.ts') {
          ++coreAttempts
          return ensureEvaluated(coreModule)
        }
        if (specifier === './internalLegacy.ts') {
          return ensureEvaluated(legacyModule)
        }
        throw new Error(`Unexpected dynamic import: ${specifier}`)
      },
    })
    await mainModule.link(specifier => {
      if (specifier.includes('loadingIcon.png')) return iconModule
      throw new Error(`Unexpected static import: ${specifier}`)
    })
    await mainModule.evaluate()
    await flush()
    return {
      getCoreAttempts: () => coreAttempts,
      getRegisterBoardCalls: () => registerBoardCalls,
      getRegisterLegacyCalls: () => registerLegacyCalls,
      getStartLegacyAttempts: () => startLegacyAttempts,
      getRetryButton: () => latestRetryButton,
      loadingChildren,
      flush,
    }
  }

  // Case 1: waitForLoadingRetry returns false + telemetry throws -> fallback inline Retry retries Stage 2 only.
  const withDom = await runScenario(true)
  assert.equal(withDom.getCoreAttempts(), 1)
  assert.equal(withDom.getRegisterBoardCalls(), 1)
  assert.equal(withDom.getRegisterLegacyCalls(), 1)
  assert.equal(withDom.getStartLegacyAttempts(), 1)
  assert.ok(withDom.getRetryButton())
  withDom.getRetryButton().onclick()
  await withDom.flush()
  assert.equal(withDom.getCoreAttempts(), 1)
  assert.equal(withDom.getRegisterBoardCalls(), 1)
  assert.equal(withDom.getRegisterLegacyCalls(), 1)
  assert.equal(withDom.getStartLegacyAttempts(), 2)
  assert.deepEqual(withDom.loadingChildren[1], ['Retrying...'])

  // Case 2: waitForLoadingRetry returns false AND #loadingTxt is absent -> terminates cleanly without hanging.
  const withoutDom = await runScenario(false)
  assert.equal(withoutDom.getCoreAttempts(), 1)
  assert.equal(withoutDom.getStartLegacyAttempts(), 1)
  assert.equal(withoutDom.getRetryButton(), null)
})

test('AppCore delegates errors to ClientErrorReporter, reports langText & WebGL unrecoverable transitions, and never sends admin chat', async () => {
  let fakeNow = 1000
  const rejectionListeners = []
  const fakeWin = {
    onerror: null,
    addEventListener(type, fn) {
      if (type === 'unhandledrejection') rejectionListeners.push(fn)
    },
    removeEventListener(type, fn) {
      if (type === 'unhandledrejection') {
        const idx = rejectionListeners.indexOf(fn)
        if (idx >= 0) rejectionListeners.splice(idx, 1)
      }
    },
  }
  const shownErrors = []
  const reportedPayloads = []
  const env = createIsolatedAppCore({
    window: fakeWin,
    Date: { now: () => fakeNow },
    serverUrl: 'wss://ws_legacy.tinywars.online',
    navigator: {
      userAgent: 'BootstrapTestUA',
      sendBeacon(url, blob) {
        assert.equal(url, 'https://ws_legacy.tinywars.online/api/client-error')
        assert.equal(blob instanceof Blob, true)
        assert.equal(blob.type.toLowerCase(), 'text/plain;charset=utf-8')
        return false
      },
    },
    fetch(url, init) {
      reportedPayloads.push({ url, payload: JSON.parse(init.body) })
      return Promise.resolve({ ok: true, status: 204 })
    },
  })
  env.uiBridge.setHandler({
    showError: text => shownErrors.push(text),
  })

  try {
    // 1. enableClientErrorReporting: false skips reporting while still warning + showing error UI.
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: true,
      applyScreenOrientation: false,
      enableClientErrorReporting: false,
    })
    env.appEnv.setEnvForTest({ clientVersion: 'PROD', gameVersion: 'Legacy' })
    env.setLoggedIn(true)
    env.setNetworkStatus('connected')
    fakeWin.onerror('Boom Disabled', 'a.js', 1, 2, new Error('Boom Disabled'))
    assert.equal(shownErrors.length, 1)
    assert.equal(env.consoleWarns.length, 1)
    assert.equal(reportedPayloads.length, 0)
    assert.equal(env.chatMessages.length, 0)

    // 2. DEVELOP skips by default; allowErrorReportingInDevelop: true enables reporting.
    env.core.resetForTest()
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: true,
      applyScreenOrientation: false,
      enableClientErrorReporting: true,
      allowErrorReportingInDevelop: false,
    })
    env.appEnv.setEnvForTest({ clientVersion: 'DEVELOP', gameVersion: 'Legacy' })
    fakeWin.onerror('Boom Dev Skip', 'a.js', 1, 2, new Error('Boom Dev Skip'))
    assert.equal(shownErrors.length, 2)
    assert.equal(reportedPayloads.length, 0)

    env.core.resetForTest()
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: true,
      applyScreenOrientation: false,
      enableClientErrorReporting: true,
      allowErrorReportingInDevelop: true,
    })
    fakeWin.onerror('Boom Dev Allow', 'a.js', 1, 2, new Error('Boom Dev Allow'))
    assert.equal(shownErrors.length, 3)
    assert.equal(reportedPayloads.length, 1)
    assert.equal(reportedPayloads[0].payload.kind, 'windowError')
    assert.equal(env.chatMessages.length, 0)

    // 3. Logged out + disconnected STILL reports via HTTP channel (unlike removed admin chat).
    env.core.resetForTest()
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: true,
      applyScreenOrientation: false,
    })
    env.appEnv.setEnvForTest({ clientVersion: 'PROD', gameVersion: 'Legacy' })
    env.setLoggedIn(false)
    env.setNetworkStatus('disconnected')
    fakeWin.onerror('Boom Offline', 'a.js', 1, 2, new Error('Boom Offline'))
    assert.equal(reportedPayloads.length, 2)
    assert.equal(reportedPayloads[1].payload.reportedUserId, null)
    assert.equal(reportedPayloads[1].payload.networkStatus, 'disconnected')
    assert.equal(env.chatMessages.length, 0)

    // 4. Connected + logged-in reports structured payload, dedupes normalized :line:col within 60s, re-reports after 60s.
    env.setLoggedIn(true)
    env.setNetworkStatus('connected')
    const err1 = Object.assign(new Error('Crash'), { stack: 'Error: Crash\n  at foo (app.js:12:34)' })
    const err2 = Object.assign(new Error('Crash'), { stack: 'Error: Crash\n  at foo (app.js:99:88)' })
    fakeWin.onerror('Crash', 'app.js', 12, 34, err1)
    assert.equal(reportedPayloads.length, 3)
    assert.equal(reportedPayloads[2].payload.reportedUserId, 1001)
    assert.equal(env.chatMessages.length, 0)

    fakeNow += 30_000
    fakeWin.onerror('Crash', 'app.js', 99, 88, err2)
    assert.equal(reportedPayloads.length, 3)

    fakeNow += 31_000
    fakeWin.onerror('Crash', 'app.js', 99, 88, err2)
    assert.equal(reportedPayloads.length, 4)

    // 5. unhandledrejection both displays error UI and reports structured payload.
    assert.equal(rejectionListeners.length, 1)
    rejectionListeners[0]({ reason: new Error('Async Boom') })
    assert.equal(reportedPayloads.length, 5)
    assert.equal(reportedPayloads[4].payload.kind, 'unhandledRejection')
    assert.equal(reportedPayloads[4].payload.message, 'Async Boom')
    assert.equal(env.chatMessages.length, 0)

    // 6. WebGL ok -> lost -> unrecoverable transition reports ONCE without calling showError, and unrelated updates do not re-report.
    const shownCountBeforeWebGl = shownErrors.length
    env.canvasSurfaceBridge.reportWebGlContextLost()
    assert.equal(reportedPayloads.length, 5)
    env.canvasSurfaceBridge.reportWebGlContextUnrecoverable()
    assert.equal(reportedPayloads.length, 6)
    assert.equal(reportedPayloads[5].payload.kind, 'webglUnrecoverable')
    assert.equal(shownErrors.length, shownCountBeforeWebGl)
    env.canvasSurfaceBridge.setBoardActive(true)
    env.canvasSurfaceBridge.reportWebGlContextUnrecoverable()
    assert.equal(reportedPayloads.length, 6)

    // 7. resetForTest clears cooldown cache so repeating immediately reports again, and langText failure reports bootstrap("langText").
    env.core.resetForTest()
    env.canvasSurfaceBridge.resetForTest()
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: true,
      applyScreenOrientation: false,
    })
    fakeWin.onerror('Crash', 'app.js', 12, 34, err1)
    assert.equal(reportedPayloads.length, 7)

    env.core.resetForTest()
    let langErrSeen = null
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      initLangText: async () => { throw new Error('lang fetch failed') },
      onLangTextError: err => { langErrSeen = err },
    })
    assert.ok(langErrSeen instanceof Error)
    assert.equal(reportedPayloads.length, 8)
    assert.equal(reportedPayloads[7].payload.kind, 'bootstrap')
    assert.equal(reportedPayloads[7].payload.message, '[langText] lang fetch failed')

    env.core.resetForTest()
    await assert.rejects(
      () => env.core.bootstrap({
        autoConnectNetwork: false,
        installGlobalErrorHandlers: false,
        applyScreenOrientation: false,
        initLangText: async () => { throw new Error('lang fatal') },
      }),
      /lang fatal/,
    )
    assert.equal(reportedPayloads.length, 9)
    assert.equal(reportedPayloads[8].payload.kind, 'bootstrap')
    assert.equal(reportedPayloads[8].payload.message, '[langText] lang fatal')
    assert.equal(env.chatMessages.length, 0)
  } finally {
    env.appEnv.resetForTest()
    env.canvasSurfaceBridge.resetForTest()
    env.core.resetForTest()
  }
})

test('AppCore.resetForTest clears BlockStore and login reset preserves only preserveOnLoginReset entries', () => {
  const env = createIsolatedAppCore()
  try {
    env.core.resetForTest()
    env.store.resetForTest()
    env.blockStore.resetForTest()

    // resetForTest clears all active BlockStore entries (including preserveOnLoginReset).
    env.blockStore.acquireBlock({ title: 'Normal', content: 'A' })
    env.blockStore.acquireBlock({ title: 'Preserved', content: 'B', preserveOnLoginReset: true })
    assert.equal(env.blockStore.getSnapshot().entries.length, 2)
    env.core.resetForTest()
    assert.equal(env.blockStore.hasActiveBlock(), false)
    assert.equal(env.blockStore.getSnapshot().revision, 0)

    // Login reset (isLoginReset: true) clears normal entries while preserving preserveOnLoginReset: true entries.
    env.blockStore.acquireBlock({ title: 'NormalLogin', content: 'Drop' })
    env.blockStore.acquireBlock({ title: 'PreservedLogin', content: 'Keep', preserveOnLoginReset: true })
    env.store.resetRoute({ type: 'Login' }, { isLoginReset: true, force: true })
    assert.deepEqual(Array.from(env.blockStore.getSnapshot().entries, e => e.title), ['PreservedLogin'])
  } finally {
    env.core.resetForTest()
    env.blockStore.resetForTest()
    env.store.resetForTest()
  }
})

test('AppCore _resetToLogin clears queued non-preserved dialogs while preserving system confirms, and resetForTest clears active and pending dialogs silently', async () => {
  const env = createIsolatedAppCore()
  const shownModals = []
  const shownErrors = []
  try {
    env.uiBridge.setHandler({
      showConfirm: opts => shownModals.push(opts),
      showError: (content, onClose) => shownErrors.push({ content, onClose }),
    })
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
      prefetchHttpBootstrap: false,
    })

    // 1. MsgUserLogout (_resetToLogin) drops queued war confirm (resolving false, never calling callback)
    //    and keeps queued preserveOnLoginReset: true system confirm.
    const activeConfirm = env.uiBridge.confirmAsync({ getContent: () => 'active-confirm' })
    const queuedWarConfirm = env.uiBridge.confirmAsync({ getContent: () => 'queued-war' })
    let directWarOk = 0
    let directWarCancel = 0
    env.uiBridge.showConfirm({
      getContent: () => 'direct-war',
      callback: () => { ++directWarOk },
      callbackOnCancel: () => { ++directWarCancel },
    })
    let sysKeepOk = 0
    env.uiBridge.showConfirm({
      getContent: () => 'sys-keep',
      preserveOnLoginReset: true,
      callback: () => { ++sysKeepOk },
    })
    assert.equal(env.uiBridge.getDialogQueueSnapshot().pendingModalCount, 3)

    env.dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => 0 } })
    assert.equal(await queuedWarConfirm, false)
    assert.equal(directWarOk, 0)
    assert.equal(directWarCancel, 1)
    assert.equal(env.uiBridge.getDialogQueueSnapshot().activeModalKind, 'confirm')
    assert.equal(env.uiBridge.getDialogQueueSnapshot().pendingModalCount, 1)

    shownModals[0].callbackOnCancel()
    assert.equal(await activeConfirm, false)
    assert.equal(shownModals.length, 2)
    assert.equal(shownModals[1].getContent(), 'sys-keep')
    shownModals[1].callback()
    assert.equal(sysKeepOk, 1)

    // 2. resetForTest clears active + pending modals and errors silently (settleDropped: false).
    let silentCb = 0
    env.uiBridge.showConfirm({
      getContent: () => 'silent-active',
      preserveOnLoginReset: true,
      callbackOnClose: () => { ++silentCb },
    })
    env.uiBridge.showConfirm({
      getContent: () => 'silent-pending',
      preserveOnLoginReset: true,
      callbackOnClose: () => { ++silentCb },
    })
    env.uiBridge.showError('silent-err', () => { ++silentCb })
    env.core.resetForTest()
    assert.equal(silentCb, 0)
    assert.deepEqual({ ...env.uiBridge.getDialogQueueSnapshot() }, {
      activeModalKind: null,
      pendingModalCount: 0,
      hasActiveError: false,
      pendingErrorCount: 0,
    })
  } finally {
    env.core.resetForTest()
    env.uiBridge.resetHandler()
  }
})

test('AppCore resets unclosed window.onerror active error across resetForTest and preserves preserveOnLoginReset alerts on _resetToLogin', async () => {
  const errorListeners = []
  const rejectionListeners = []
  const fakeWin = {
    onerror: null,
    onunhandledrejection: null,
    addEventListener: (type, fn) => {
      if (type === 'error') errorListeners.push(fn)
      if (type === 'unhandledrejection') rejectionListeners.push(fn)
    },
    removeEventListener: (type, fn) => {
      const list = type === 'error' ? errorListeners : rejectionListeners
      const idx = list.indexOf(fn)
      if (idx >= 0) list.splice(idx, 1)
    },
  }
  const shownErrors = []
  const shownModals = []
  const env = createIsolatedAppCore({ window: fakeWin })

  try {
    env.uiBridge.setHandler({
      showAlert: opts => shownModals.push({ kind: 'alert', opts }),
      showConfirm: opts => shownModals.push({ kind: 'confirm', opts }),
      showError: (content, onClose) => shownErrors.push({ content, onClose }),
    })

    // 1. Consecutive window.onerror runs across resetForTest must not stay stuck behind previous active error.
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: true,
      applyScreenOrientation: false,
      enableClientErrorReporting: false,
    })
    fakeWin.onerror('First error', 'a.js', 1, 1, new Error('First error'))
    assert.equal(shownErrors.length, 1)
    assert.equal(env.uiBridge.getDialogQueueSnapshot().hasActiveError, true)

    env.core.resetForTest()
    assert.equal(env.uiBridge.getDialogQueueSnapshot().hasActiveError, false)

    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: true,
      applyScreenOrientation: false,
      enableClientErrorReporting: false,
    })
    fakeWin.onerror('Second error', 'b.js', 2, 2, new Error('Second error'))
    assert.equal(shownErrors.length, 2)
    assert.match(shownErrors[1].content, /Second error/)

    // 2. Non-preserved alertAsync resolves undefined on _resetToLogin; preserveOnLoginReset alert survives.
    env.uiBridge.showConfirm({
      getContent: () => 'active-confirm',
      callback: () => {},
    })
    const droppedAlert = env.uiBridge.alertAsync({
      getTitle: () => 'drop-alert',
      getContent: () => 'drop',
    })
    let preservedAlertClosed = 0
    env.uiBridge.showAlert({
      getTitle: () => 'keep-alert',
      getContent: () => 'keep',
      preserveOnLoginReset: true,
      callbackOnClose: () => { ++preservedAlertClosed },
    })
    env.dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => 0 } })
    assert.equal(await droppedAlert, undefined)
    assert.equal(env.uiBridge.getDialogQueueSnapshot().pendingModalCount, 1)

    shownModals[0].opts.callbackOnCancel()
    assert.equal(shownModals.length, 2)
    assert.equal(shownModals[1].kind, 'alert')
    assert.equal(shownModals[1].opts.getTitle(), 'keep-alert')
    shownModals[1].opts.callbackOnClose()
    assert.equal(preservedAlertClosed, 1)
  } finally {
    env.core.resetForTest()
    env.uiBridge.resetHandler()
  }
})

test('AppCore.bootstrap() prefetches HTTP bootstrap in parallel non-blockingly, warms latest config after IDB init, supports opt-out, ignores failure, and cancels stale warmup on resetForTest', async () => {
  const flush = async (count = 10) => {
    for (let i = 0; i < count; ++i) {
      await Promise.resolve()
    }
  }

  // 1. Parallel non-blocking prefetch: starts before storage finishes, does NOT block gotoLogin,
  //    and invokes ensureLoaded only after storage init completes.
  {
    const storageDeferred = createDeferred()
    const bootstrapDeferred = createDeferred()
    const env = createIsolatedAppCore({
      storageInit: () => storageDeferred.promise,
      fetchHttpBootstrap: () => bootstrapDeferred.promise,
    })
    const bootPromise = env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
    })
    await flush()
    assert.equal(env.getBootstrapFetchCalls(), 1)
    assert.ok(env.events.includes('LocalData_Storage.init'))
    assert.equal(env.events.includes('LocalData_Storage.init:done'), false)
    assert.equal(env.ensureLoadedVersions.length, 0)

    storageDeferred.resolve()
    await bootPromise
    assert.equal(env.store.getCurrentRoute().type, 'Login')
    assert.equal(env.ensureLoadedVersions.length, 0)

    bootstrapDeferred.resolve({ latestConfigVersion: 'D0000000' })
    await flush()
    assert.deepEqual(env.ensureLoadedVersions, ['D0000000'])
    assert.ok(
      env.events.indexOf('LocalData_Storage.init:done')
      < env.events.indexOf('GameConfigs_Provider.GameConfigResource.ensureLoaded:D0000000'),
    )
    env.core.resetForTest()
    assert.equal(env.getGameConfigsResetCalls(), 1)
  }

  // 2. prefetchHttpBootstrap: false skips bootstrap fetch and ensureLoaded.
  {
    const env = createIsolatedAppCore({
      fetchHttpBootstrap: async () => ({ latestConfigVersion: 'D0000000' }),
    })
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      prefetchHttpBootstrap: false,
    })
    await flush()
    assert.equal(env.getBootstrapFetchCalls(), 0)
    assert.equal(env.ensureLoadedVersions.length, 0)
    env.core.resetForTest()
  }

  // 3. Returning null or rejecting does not block gotoLogin and triggers zero error UI / toasts.
  for (const mode of ['null', 'reject']) {
    const shownErrors = []
    const shownToasts = []
    const env = createIsolatedAppCore({
      fetchHttpBootstrap: mode === 'null'
        ? async () => null
        : async () => { throw new Error('bootstrap boom') },
    })
    env.uiBridge.setHandler({
      showError: text => shownErrors.push(text),
      showToast: text => shownToasts.push(text),
    })
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
    })
    await flush()
    assert.equal(env.store.getCurrentRoute().type, 'Login')
    assert.deepEqual(shownErrors, [])
    assert.deepEqual(shownToasts, [])
    assert.equal(env.ensureLoadedVersions.length, 0)
    env.core.resetForTest()
  }

  // 4. resetForTest() invalidates in-flight bootstrap promise so late resolution skips ensureLoaded.
  {
    const staleDeferred = createDeferred()
    const env = createIsolatedAppCore({
      fetchHttpBootstrap: () => staleDeferred.promise,
    })
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
    })
    assert.equal(env.getBootstrapFetchCalls(), 1)
    env.core.resetForTest()
    staleDeferred.resolve({ latestConfigVersion: 'D0000001' })
    await flush()
    assert.equal(env.ensureLoadedVersions.length, 0)
  }
})

test('AppCore.bootstrap() prefetches SpriteManifest in parallel non-blockingly and manages UnloadGuard meEditor predicate lifecycle', async () => {
  const flush = async (count = 10) => {
    for (let i = 0; i < count; ++i) {
      await Promise.resolve()
    }
  }

  // 1. Default prefetchSpriteManifest runs in parallel before storage finishes; rejection/throw is swallowed.
  {
    const storageDeferred = createDeferred()
    const spriteDeferred = createDeferred()
    const env = createIsolatedAppCore({
      storageInit: () => storageDeferred.promise,
      spriteManifestInit: () => spriteDeferred.promise,
    })
    const bootPromise = env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      prefetchHttpBootstrap: false,
    })
    await flush()
    assert.equal(env.getSpriteManifestInitCalls(), 1)
    assert.equal(env.events.includes('LocalData_Storage.init:done'), false)

    storageDeferred.resolve()
    await bootPromise
    assert.equal(env.store.getCurrentRoute().type, 'Login')
    spriteDeferred.resolve(false)
    await flush()
    env.core.resetForTest()
  }

  for (const mode of ['reject', 'throw']) {
    const env = createIsolatedAppCore({
      spriteManifestInit: mode === 'reject'
        ? () => Promise.reject(new Error('manifest reject'))
        : () => { throw new Error('manifest throw') },
    })
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      prefetchHttpBootstrap: false,
    })
    await flush()
    assert.equal(env.getSpriteManifestInitCalls(), 1)
    assert.equal(env.store.getCurrentRoute().type, 'Login')
    env.core.resetForTest()
  }

  // 2. prefetchSpriteManifest: false skips SpriteManifest.ensureInitialized().
  {
    const env = createIsolatedAppCore()
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      prefetchHttpBootstrap: false,
      prefetchSpriteManifest: false,
    })
    assert.equal(env.getSpriteManifestInitCalls(), 0)
    env.core.resetForTest()
  }

  // 3. enableUnloadGuard installs listener & registers "meEditor" checking isActive && isMapModified; double bootstrap replaces cleanly.
  {
    let registeredListener = null
    let addCalls = 0
    let removeCalls = 0
    const env = createIsolatedAppCore()
    env.unloadGuard.setRuntimeAdapterForTest({
      addBeforeUnloadListener(listener) {
        ++addCalls
        registeredListener = listener
        return () => {
          ++removeCalls
          if (registeredListener === listener) {
            registeredListener = null
          }
        }
      },
    })
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      prefetchHttpBootstrap: false,
    })
    assert.equal(env.unloadGuard.isInstalled(), true)
    assert.equal(env.unloadGuard.getRegisteredGuardCount(), 1)
    assert.equal(addCalls, 1)

    for (const [isActive, isMapModified, expectedDirty] of [
      [false, false, false],
      [true, false, false],
      [false, true, false],
      [true, true, true],
    ]) {
      env.setMeEditorSnapshot({ isActive, isMapModified })
      assert.equal(env.unloadGuard.hasDirtyGuard(), expectedDirty)
      let prevented = 0
      const ev = { preventDefault() { ++prevented } }
      registeredListener(ev)
      assert.equal(prevented, expectedDirty ? 1 : 0)
      assert.equal(
        Object.prototype.hasOwnProperty.call(ev, 'returnValue'),
        expectedDirty,
      )
    }

    // Double bootstrap without resetForTest replaces cleanly without duplicate error.
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      prefetchHttpBootstrap: false,
    })
    assert.equal(env.unloadGuard.isInstalled(), true)
    assert.equal(env.unloadGuard.getRegisteredGuardCount(), 1)
    assert.equal(removeCalls, 1)
    assert.equal(addCalls, 2)

    // enableUnloadGuard: false cleans up prior installation and skips reinstalling.
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      prefetchHttpBootstrap: false,
      enableUnloadGuard: false,
    })
    assert.equal(env.unloadGuard.isInstalled(), false)
    assert.equal(env.unloadGuard.getRegisteredGuardCount(), 0)
    assert.equal(removeCalls, 2)

    // Re-enable then verify resetForTest() symmetrically cleans up.
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      prefetchHttpBootstrap: false,
    })
    assert.equal(env.unloadGuard.isInstalled(), true)
    assert.equal(env.unloadGuard.getRegisteredGuardCount(), 1)
    env.core.resetForTest()
    assert.equal(env.unloadGuard.isInstalled(), false)
    assert.equal(env.unloadGuard.getRegisteredGuardCount(), 0)
    assert.equal(removeCalls, 3)
  }
})

test('AppCore.resetForTest clears health-probe timers/adapter and repeated bootstrap does not leak GameHidden/GameShown listeners', async () => {
  const env = createIsolatedAppCore()
  let nextTimerId = 0
  const timers = new Map()
  const clearedIds = []
  let fetchCalls = 0
  let isHidden = false

  const adapter = {
    fetchImpl: async () => {
      ++fetchCalls
      return { ok: false, status: 503, json: async () => ({ status: 'unavailable' }) }
    },
    random: () => 0.5,
    isGameHidden: () => isHidden,
    setTimeout: (cb, delay) => {
      const id = ++nextTimerId
      timers.set(id, { cb, delay })
      return id
    },
    clearTimeout: id => {
      clearedIds.push(id)
      timers.delete(id)
    },
    getServerUrl: () => 'wss://ws_legacy.tinywars.online',
  }

  try {
    // Repeat bootstrap() twice without resetForTest() -> still only 1 GameShown/GameHidden listener pair.
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
      prefetchHttpBootstrap: false,
    })
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
      prefetchHttpBootstrap: false,
    })
    env.core.setHealthProbeRuntimeForTest(adapter)

    const confirms = []
    env.uiBridge.setHandler({ showConfirm: opts => confirms.push(opts) })
    const netListeners = env.getNetListeners()
    assert.equal(netListeners.length, 1)
    netListeners[0].callback()
    assert.equal(confirms.length, 1)
    assert.equal(confirms[0].preserveOnLoginReset, true)
    assert.equal(timers.size, 1)

    // Dispatching GameHidden then GameShown must trigger exactly 1 fetch (no duplicate listener leak).
    env.dispatcher.dispatch('GameHidden')
    assert.equal(timers.size, 0)
    env.dispatcher.dispatch('GameShown')
    assert.equal(fetchCalls, 1)
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()

    // resetForTest() clears active probe timers and restores default adapter.
    env.core.resetForTest()
    assert.equal(timers.size, 0)
    assert.ok(clearedIds.length >= 1)

    // After resetForTest(), GameShown does nothing and MsgCommonServerDisconnect does not use old fake timers.
    const callsBefore = fetchCalls
    env.dispatcher.dispatch('GameShown')
    assert.equal(fetchCalls, callsBefore)
  } finally {
    env.core.resetForTest()
  }
})

test('AppCore IDB health prompts show A1082 confirm once, A1083 toast once, ignore blocked, defer startup prompts until after onBeforeFirstLoginScene, and clean up on resetForTest', async () => {
  const mkSnap = (connectionState, lastErrorName = null, revision = 1) => ({
    connectionState,
    isDegraded: connectionState === 'degraded',
    needsRefresh: connectionState === 'closedByVersionChange' || connectionState === 'versionError',
    lastErrorName,
    revision,
  })

  // 1. closedByVersionChange -> single A1082 confirm; confirm invokes reloadPage; subsequent versionError suppressed
  {
    const env = createIsolatedAppCore()
    const confirms = []
    const toasts = []
    let reloads = 0
    env.uiBridge.setHandler({
      showConfirm: opts => confirms.push(opts),
      showToast: text => toasts.push(text),
    })
    env.core.setIdbHealthRuntimeForTest({ reloadPage: () => { ++reloads } })

    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
      prefetchHttpBootstrap: false,
    })
    assert.equal(env.getIdbHealthListenerCount(), 1)

    // Transient blocked does not prompt
    env.emitIdbHealth(mkSnap('blocked', null, 1))
    assert.equal(confirms.length, 0)
    assert.equal(toasts.length, 0)

    env.emitIdbHealth(mkSnap('closedByVersionChange', null, 2))
    assert.equal(confirms.length, 1)
    assert.equal(confirms[0].getTitle(), `text:${5}`)
    assert.equal(confirms[0].getContent(), `text:${1082}`)
    assert.equal(confirms[0].showButtonClose, true)
    assert.equal(confirms[0].preserveOnLoginReset, true)
    assert.equal(toasts.length, 0)

    // Subsequent versionError does not pop a second confirm
    env.emitIdbHealth(mkSnap('versionError', 'VersionError', 3))
    assert.equal(confirms.length, 1)

    // Confirm triggers reloadPage
    confirms[0].callback()
    assert.equal(reloads, 1)

    // Degraded triggers A1083 toast once
    env.emitIdbHealth(mkSnap('degraded', 'QuotaExceededError', 4))
    env.emitIdbHealth(mkSnap('degraded', 'UnknownError', 5))
    assert.deepEqual(toasts, [`text:${1083}`])

    // resetForTest unsubscribes, resets dedup flags, and restores default reload adapter
    env.core.resetForTest()
    assert.equal(env.getIdbHealthListenerCount(), 0)
    assert.equal(env.getIdbHealthUnsubscribeCalls(), 1)

    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
      prefetchHttpBootstrap: false,
    })
    env.emitIdbHealth(mkSnap('versionError', 'VersionError', 6))
    assert.equal(confirms.length, 2)
    assert.equal(confirms[1].getContent(), `text:${1082}`)
    confirms[1].callback()
    assert.equal(reloads, 1, 'resetForTest must restore default reload adapter')

    // Re-bootstrap without resetForTest must not leak duplicate listeners
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
      prefetchHttpBootstrap: false,
    })
    assert.equal(env.getIdbHealthListenerCount(), 1)
    env.core.resetForTest()
  }

  // 2. Startup-time degraded/versionError fires strictly AFTER onBeforeFirstLoginScene and Login route transition
  for (const state of ['degraded', 'versionError']) {
    const order = []
    const env = createIsolatedAppCore({
      storageInit: async () => {
        order.push('storageInit')
      },
    })
    env.store.subscribe(snapshot => {
      if (snapshot.currentRoute.type === 'Login') {
        order.push('route:Login')
      }
    })
    env.uiBridge.setHandler({
      showConfirm: opts => order.push(`confirm:${opts.getContent()}`),
      showToast: text => order.push(`toast:${text}`),
    })
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
      prefetchHttpBootstrap: false,
      onBeforeFirstLoginScene: () => {
        order.push('onBeforeFirstLoginScene')
        env.emitIdbHealth(mkSnap(state, state === 'versionError' ? 'VersionError' : 'Unavailable', 2))
        assert.equal(order.some(e => e.startsWith('confirm:') || e.startsWith('toast:')), false, 'must not prompt before onBeforeFirstLoginScene finishes')
      },
    })
    const expected = state === 'versionError' ? `confirm:text:${1082}` : `toast:text:${1083}`
    assert.deepEqual(order.slice(-3), ['onBeforeFirstLoginScene', 'route:Login', expected])
    env.core.resetForTest()
  }
})

test('AppCore ignores DeprecatedIndexedDbAccessor health transitions on real internal.ts graph', async () => {
  const openedByName = new Map()
  const load = await loadInternalModules({
    console: { ...console, warn: () => {} },
    window: {
      URL,
      Number,
      GAME_VERSION: 'Test',
      CLIENT_VERSION: 'TEST',
      localStorage: {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
      },
      location: { href: 'https://tinywars.example/' },
      history: { pushState() {} },
      addEventListener() {},
      removeEventListener() {},
      indexedDB: {
        open(name) {
          const db = {
            objectStoreNames: { contains: () => true },
            createObjectStore() {},
            close() {},
            onversionchange: null,
            onclose: null,
          }
          openedByName.set(String(name), db)
          const req = { result: db, onsuccess: null, onerror: null, onupgradeneeded: null }
          queueMicrotask(() => req.onsuccess?.())
          return req
        },
      },
    },
  })
  const internal = await load(internalPath)
  const T = internal.Lang_TextType.TextType
  const CT = internal.Lang_CommonText.CommonText
  CT[T.B0025] = ['title', 'title', 'title']
  CT[T.A1082] = ['refresh-needed', 'refresh-needed', 'refresh-needed']
  CT[T.A1083] = ['degraded-mode', 'degraded-mode', 'degraded-mode']

  const confirms = []
  const toasts = []
  internal.UiBridges_AppUiBridge.setHandler({
    showConfirm: opts => confirms.push(opts),
    showToast: text => toasts.push(text),
  })

  try {
    await internal.AppSessions_AppCore.bootstrap({
      initLangText: async () => {},
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
      prefetchHttpBootstrap: false,
    })

    const oldDbName = internal.LocalData_Utils.getOldDatabaseName()
    const newDbName = internal.LocalData_Utils.getNewDatabaseName()
    const deprecatedDb = openedByName.get(oldDbName)
    const mainDb = openedByName.get(newDbName)
    assert.ok(deprecatedDb != null)
    assert.ok(mainDb != null)

    // Deprecated DB version change must NOT prompt
    deprecatedDb.onversionchange?.()
    assert.equal(internal.LocalData_DeprecatedIndexedDbAccessor.getConnectionState(), 'closedByVersionChange')
    assert.equal(confirms.length, 0)
    assert.equal(toasts.length, 0)

    // Sanity check: main DB version change DOES prompt A1082 once
    mainDb.onversionchange?.()
    assert.equal(internal.LocalData_IndexedDbAccessor.getHealthSnapshot().connectionState, 'closedByVersionChange')
    assert.equal(confirms.length, 1)
    assert.equal(confirms[0].getContent(), 'refresh-needed')
  } finally {
    internal.AppSessions_AppCore.resetForTest()
    internal.UiBridges_AppUiBridge.resetHandler()
  }

  // Deprecated DB open failure (degraded) while main DB opens cleanly must NOT prompt A1083
  {
    const load2 = await loadInternalModules({
      console: { ...console, warn: () => {} },
      window: {
        URL,
        Number,
        GAME_VERSION: 'Test',
        CLIENT_VERSION: 'TEST',
        localStorage: {
          getItem: () => null,
          setItem: () => {},
          removeItem: () => {},
        },
        location: { href: 'https://tinywars.example/' },
        history: { pushState() {} },
        addEventListener() {},
        removeEventListener() {},
        indexedDB: {
          open(name) {
            const nameStr = String(name)
            const isOld = nameStr === 'TinyWarsDb_Test'
            const req = {
              result: isOld ? null : {
                objectStoreNames: { contains: () => true },
                createObjectStore() {},
                close() {},
                onversionchange: null,
                onclose: null,
              },
              error: isOld ? new Error('deprecated db open failed') : null,
              onsuccess: null,
              onerror: null,
              onupgradeneeded: null,
            }
            queueMicrotask(() => {
              if (isOld) req.onerror?.()
              else req.onsuccess?.()
            })
            return req
          },
        },
      },
    })
    const internal2 = await load2(internalPath)
    const T2 = internal2.Lang_TextType.TextType
    const CT2 = internal2.Lang_CommonText.CommonText
    CT2[T2.B0025] = ['title', 'title', 'title']
    CT2[T2.A1082] = ['refresh-needed', 'refresh-needed', 'refresh-needed']
    CT2[T2.A1083] = ['degraded-mode', 'degraded-mode', 'degraded-mode']
    const confirms2 = []
    const toasts2 = []
    internal2.UiBridges_AppUiBridge.setHandler({
      showConfirm: opts => confirms2.push(opts),
      showToast: text => toasts2.push(text),
    })
    try {
      await internal2.AppSessions_AppCore.bootstrap({
        initLangText: async () => {},
        autoConnectNetwork: false,
        installGlobalErrorHandlers: false,
        applyScreenOrientation: false,
        installAudioGestureUnlock: false,
        prefetchHttpBootstrap: false,
      })
      assert.equal(internal2.LocalData_IndexedDbAccessor.getHealthSnapshot().connectionState, 'open')
      assert.equal(internal2.LocalData_DeprecatedIndexedDbAccessor.getConnectionState(), 'degraded')
      assert.equal(confirms2.length, 0)
      assert.equal(toasts2.length, 0)
    } finally {
      internal2.AppSessions_AppCore.resetForTest()
      internal2.UiBridges_AppUiBridge.resetHandler()
    }
  }
})

test('Main.ts handles vite:preloadError in startup phase with 30s cooldown and in runtime phase without preventDefault', async () => {
  const mainSource = readFileSync(new URL('../src/Main.ts', import.meta.url), 'utf8')
  const transpiled = ts.transpileModule(mainSource, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2023,
      module: ts.ModuleKind.ESNext,
    },
  }).outputText

  const createMainPreloadEnv = async ({
    initialStartupLayer = true,
    deferCore = false,
    sessionStorageImpl = null,
    initialNowMs = 100_000,
  } = {}) => {
    let nowMs = initialNowMs
    let isStartupLayerPresent = initialStartupLayer
    let reloadCalls = 0
    const confirms = []
    const listeners = new Map()
    const storageMap = new Map()
    const coreDeferred = createDeferred()

    const defaultStorage = {
      getItem: key => (storageMap.has(key) ? storageMap.get(key) : null),
      setItem: (key, value) => { storageMap.set(key, value) },
    }
    const windowObj = {
      sessionStorage: sessionStorageImpl === 'missing' ? undefined : (sessionStorageImpl ?? defaultStorage),
      location: {
        reload: () => { ++reloadCalls },
      },
      addEventListener: (type, handler) => {
        if (!listeners.has(type)) {
          listeners.set(type, new Set())
        }
        listeners.get(type).add(handler)
      },
    }
    const doc = {
      getElementById: id => {
        if (id === 'logoCon') return { style: {} }
        if (id === 'outLoadingLayer') return isStartupLayerPresent ? {} : null
        return null
      },
      createElement: () => ({ textContent: '', disabled: false, onclick: null }),
    }
    class FakeDate {
      static now() {
        return nowMs
      }
    }
    const context = vm.createContext({
      document: doc,
      window: windowObj,
      Date: FakeDate,
      console: { ...console, error() {} },
    })
    const iconModule = new vm.SyntheticModule(['default'], function () {
      this.setExport('default', 'mock://icon.png')
    }, { context, identifier: 'loadingIcon.png' })
    const coreModule = new vm.SyntheticModule([
      'UiBridges_BoardViewFactory',
      'UiBridges_LegacyRuntime',
      'Stages_DomHost',
      'AppSessions_ClientErrorReporter',
      'UiBridges_AppUiBridge',
    ], function () {
      this.setExport('UiBridges_BoardViewFactory', { registerBoardLoader() {} })
      this.setExport('UiBridges_LegacyRuntime', {
        registerLegacyLoader() {},
        ensureLegacyLoaded: () => new Promise(() => {}),
        isReportedLegacyChunkError: () => false,
      })
      this.setExport('Stages_DomHost', { waitForLoadingRetry: async () => false })
      this.setExport('AppSessions_ClientErrorReporter', { reportBootstrapError: () => false })
      this.setExport('UiBridges_AppUiBridge', {
        showConfirm: opts => confirms.push(opts),
      })
    }, { context, identifier: './internal.ts' })

    const ensureEvaluated = async mod => {
      if (mod.status === 'unlinked') {
        await mod.link(() => {
          throw new Error(`Unexpected link inside ${mod.identifier}`)
        })
      }
      if (mod.status === 'linked') {
        await mod.evaluate()
      }
      return mod
    }

    const mainModule = new vm.SourceTextModule(transpiled, {
      context,
      identifier: 'Main.ts',
      importModuleDynamically: async specifier => {
        if (specifier === './internal.ts') {
          if (deferCore) {
            await coreDeferred.promise
          }
          return ensureEvaluated(coreModule)
        }
        throw new Error(`Unexpected dynamic import: ${specifier}`)
      },
    })
    await mainModule.link(specifier => {
      if (specifier.includes('loadingIcon.png')) return iconModule
      throw new Error(`Unexpected static import: ${specifier}`)
    })
    await mainModule.evaluate()
    await new Promise(resolve => setImmediate(resolve))

    const dispatchPreloadError = () => {
      let prevented = false
      const event = {
        preventDefault: () => { prevented = true },
      }
      for (const listener of listeners.get('vite:preloadError') ?? []) {
        listener(event)
      }
      return { prevented }
    }

    return {
      dispatchPreloadError,
      setStartupLayerPresent: v => { isStartupLayerPresent = v },
      setNowMs: v => { nowMs = v },
      getReloadCalls: () => reloadCalls,
      confirms,
      storageMap,
      coreDeferred,
      listenerCount: () => (listeners.get('vite:preloadError')?.size ?? 0),
    }
  }

  // 1. Startup phase: first error records cooldown key, prevents default, and reloads.
  {
    const env = await createMainPreloadEnv({ initialStartupLayer: true, initialNowMs: 100_000 })
    assert.equal(env.listenerCount(), 1)
    assert.equal(env.dispatchPreloadError().prevented, true)
    assert.equal(env.getReloadCalls(), 1)
    assert.equal(env.storageMap.get('tw:vite-preload-reload-ts'), '100000')

    // Within 30s cooldown: does NOT preventDefault or reload.
    env.setNowMs(129_999)
    assert.equal(env.dispatchPreloadError().prevented, false)
    assert.equal(env.getReloadCalls(), 1)

    // After 30s cooldown: updates timestamp, prevents default, and reloads again.
    env.setNowMs(130_000)
    assert.equal(env.dispatchPreloadError().prevented, true)
    assert.equal(env.getReloadCalls(), 2)
    assert.equal(env.storageMap.get('tw:vite-preload-reload-ts'), '130000')
  }

  // 2. Startup phase with throwing or missing sessionStorage: never reloads (anti-loop guard).
  {
    const throwingEnv = await createMainPreloadEnv({
      initialStartupLayer: true,
      sessionStorageImpl: {
        getItem: () => null,
        setItem: () => { throw new Error('QuotaExceededError') },
      },
    })
    assert.equal(throwingEnv.dispatchPreloadError().prevented, false)
    assert.equal(throwingEnv.getReloadCalls(), 0)

    const missingEnv = await createMainPreloadEnv({
      initialStartupLayer: true,
      sessionStorageImpl: 'missing',
    })
    assert.equal(missingEnv.dispatchPreloadError().prevented, false)
    assert.equal(missingEnv.getReloadCalls(), 0)
  }

  // 3. Runtime phase before Core loaded: safe no-op without preventDefault or reload.
  {
    const earlyRuntimeEnv = await createMainPreloadEnv({
      initialStartupLayer: false,
      deferCore: true,
    })
    assert.equal(earlyRuntimeEnv.dispatchPreloadError().prevented, false)
    assert.equal(earlyRuntimeEnv.getReloadCalls(), 0)
    assert.equal(earlyRuntimeEnv.confirms.length, 0)
  }

  // 4. Runtime phase after Core loaded: never prevents default, never auto-reloads, deduped bilingual confirm.
  {
    const runtimeEnv = await createMainPreloadEnv({ initialStartupLayer: false })
    assert.equal(runtimeEnv.dispatchPreloadError().prevented, false)
    assert.equal(runtimeEnv.getReloadCalls(), 0)
    assert.equal(runtimeEnv.confirms.length, 1)
    assert.equal(runtimeEnv.confirms[0].showButtonClose, true)
    assert.equal(runtimeEnv.confirms[0].preserveOnLoginReset, true)
    assert.match(runtimeEnv.confirms[0].getTitle(), /Update Available/)
    assert.match(runtimeEnv.confirms[0].getTitle(), /发现新版本/)
    assert.match(runtimeEnv.confirms[0].getContent(), /Refresh this page/)
    assert.match(runtimeEnv.confirms[0].getContent(), /刷新页面/)

    // Second runtime preload error is deduplicated.
    assert.equal(runtimeEnv.dispatchPreloadError().prevented, false)
    assert.equal(runtimeEnv.confirms.length, 1)

    // User confirming triggers reload.
    runtimeEnv.confirms[0].callback()
    assert.equal(runtimeEnv.getReloadCalls(), 1)
  }
})

test('AppCore applies bootstrap compatibility to NetworkStore, refreshes on NetworkConnected with 15s cooldown, defers & deduplicates A1084/A1085 confirms, and handles fallbacks', async () => {
  const flush = async (count = 10) => {
    for (let i = 0; i < count; ++i) {
      await Promise.resolve()
    }
  }

  // 1. Startup minClientVersion mismatch defers confirm until after gotoLogin, dedupes across reconnect, and triggers reload.
  {
    const confirms = []
    let reloads = 0
    const order = []
    const env = createIsolatedAppCore({
      fetchHttpBootstrap: async () => ({
        latestConfigVersion: 'D0000000',
        minClientVersion: '26.1230.0001',
        protocolVersion: 1,
      }),
    })
    env.appEnv.setEnvForTest({ clientVersion: '26.1229.1000' })
    env.core.setIdbHealthRuntimeForTest({ reloadPage: () => { ++reloads } })
    env.store.subscribe(snapshot => {
      if (snapshot.currentRoute.type === 'Login') {
        order.push('route:Login')
      }
    })
    env.uiBridge.setHandler({
      showConfirm: opts => {
        order.push('confirm')
        confirms.push(opts)
      },
    })

    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
      onBeforeFirstLoginScene: () => {
        order.push('onBeforeFirstLoginScene')
        assert.equal(confirms.length, 0)
      },
    })
    await flush()

    assert.deepEqual(order.slice(-3), ['onBeforeFirstLoginScene', 'route:Login', 'confirm'])
    assert.equal(confirms.length, 1)
    assert.equal(confirms[0].getTitle(), 'text:5')
    assert.equal(confirms[0].getContent(), 'text:1084')
    assert.equal(confirms[0].getTextForConfirm(), 'text:2672')
    assert.equal(confirms[0].getTextForCancel(), 'text:2673')
    assert.equal(confirms[0].showButtonClose, true)
    assert.equal(confirms[0].preserveOnLoginReset, true)
    assert.deepEqual({
      ...env.networkStorePatches.at(-1),
      disabledReactSlices: Array.from(env.networkStorePatches.at(-1).disabledReactSlices),
    }, {
      clientCompatibilityStatus: 'updateRecommended',
      clientCompatibilityReason: 'minClientVersion',
      requiredMinClientVersion: '26.1230.0001',
      serverProtocolVersion: 1,
      disabledReactSlices: [],
      maintenanceNotice: null,
    })

    // Reconnect refreshes with 15_000ms cooldown, ensures latest config, and does NOT show duplicate confirm.
    env.setFetchHttpBootstrapImpl(async () => ({
      latestConfigVersion: 'D0000001',
      minClientVersion: '26.1230.0001',
      protocolVersion: 2,
    }))
    env.dispatcher.dispatch('NetworkConnected')
    await flush()
    assert.equal(env.getBootstrapFetchCalls(), 2)
    assert.deepEqual({ ...env.bootstrapFetchOptions[1] }, { minIntervalMs: 15_000 })
    assert.deepEqual(env.ensureLoadedVersions, ['D0000000', 'D0000001'])
    assert.equal(confirms.length, 1)
    assert.equal(env.networkStorePatches.at(-1).clientCompatibilityReason, 'protocolVersionMismatch')

    confirms[0].callback()
    assert.equal(reloads, 1)

    // resetForTest clears dedup flag so next bootstrap can prompt again with A1085 + CommonText fallback.
    env.core.resetForTest()
    env.appEnv.resetForTest()
  }

  // 2. protocolVersionMismatch shows A1085 even on DEVELOP and falls back when CommonText throws.
  {
    const confirms = []
    const env = createIsolatedAppCore({
      langGetText: () => { throw new Error('CommonText unavailable') },
      fetchHttpBootstrap: async () => ({
        latestConfigVersion: 'D0000000',
        minClientVersion: '26.1230.0001',
        protocolVersion: 2,
      }),
    })
    env.appEnv.setEnvForTest({ clientVersion: 'DEVELOP' })
    env.uiBridge.setHandler({ showConfirm: opts => confirms.push(opts) })

    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
    })
    await flush()

    assert.equal(confirms.length, 1)
    assert.equal(confirms[0].preserveOnLoginReset, true)
    assert.match(confirms[0].getTitle(), /Update Available/)
    assert.match(confirms[0].getContent(), /protocol version/i)
    assert.match(confirms[0].getTextForConfirm(), /Refresh/)
    assert.match(confirms[0].getTextForCancel(), /Later/)

    env.core.resetForTest()
    env.appEnv.resetForTest()
  }

  // 3. DEVELOP skips minClientVersion prompt when protocolVersion matches.
  {
    const confirms = []
    const env = createIsolatedAppCore({
      fetchHttpBootstrap: async () => ({
        latestConfigVersion: 'D0000000',
        minClientVersion: '29.1231.2359',
        protocolVersion: 1,
      }),
    })
    env.appEnv.setEnvForTest({ clientVersion: 'DEVELOP' })
    env.uiBridge.setHandler({ showConfirm: opts => confirms.push(opts) })

    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
    })
    await flush()

    assert.equal(confirms.length, 0)
    assert.equal(env.networkStorePatches.at(-1).clientCompatibilityStatus, 'ok')
    assert.equal(env.networkStorePatches.at(-1).clientCompatibilityReason, 'none')
    env.core.resetForTest()
    env.appEnv.resetForTest()
  }
})

test('AppCore syncs disabledReactSlices on bootstrap and reconnect, wires UserSettingsController lifecycle, and clears kill-switch on resetForTest', async () => {
  const flush = async (count = 10) => {
    for (let i = 0; i < count; ++i) {
      await Promise.resolve()
    }
  }

  const env = createIsolatedAppCore({
    fetchHttpBootstrap: async () => ({
      latestConfigVersion: 'D0000000',
      minClientVersion: '',
      protocolVersion: 1,
      disabledReactSlices: ['settings'],
    }),
  })
  await env.core.bootstrap({
    autoConnectNetwork: false,
    installGlobalErrorHandlers: false,
    applyScreenOrientation: false,
    installAudioGestureUnlock: false,
  })
  await flush()

  assert.deepEqual(env.panelOverrideDisabledSlicesHistory, [['settings']])
  assert.deepEqual(env.networkStorePatches.at(-1).disabledReactSlices, ['settings'])

  // Reconnect updates disabledReactSlices to [].
  env.setFetchHttpBootstrapImpl(async () => ({
    latestConfigVersion: 'D0000000',
    minClientVersion: '',
    protocolVersion: 1,
    disabledReactSlices: [],
  }))
  env.dispatcher.dispatch('NetworkConnected')
  await flush()

  assert.deepEqual(env.panelOverrideDisabledSlicesHistory, [['settings'], []])
  assert.deepEqual(env.networkStorePatches.at(-1).disabledReactSlices, [])

  env.core.resetForTest()
  assert.equal(env.getUserSettingsControllerResetCalls(), 1)
  assert.deepEqual(env.panelOverrideDisabledSlicesHistory.at(-1), [])
})

test('AppCore syncs maintenanceNotice on bootstrap and reconnect (including null compatibility branch), preserves across logout, and resets on resetForTest', async () => {
  const flush = async (count = 10) => {
    for (let i = 0; i < count; ++i) {
      await Promise.resolve()
    }
  }

  const initialNotice = {
    messageZh: '服务器维护',
    messageEn: 'Server maintenance',
    messageEs: 'Mantenimiento del servidor',
    estimatedEndTimestamp: 1_700_003_600,
  }
  const updatedNotice = {
    messageZh: '维护即将结束',
    messageEn: 'Maintenance ending soon',
    messageEs: '',
    estimatedEndTimestamp: null,
  }

  // 1. Normal compatibility branch: initial sync, reconnect update, logout preserves, reconnect clear, resetForTest resets.
  {
    const env = createIsolatedAppCore({
      fetchHttpBootstrap: async () => ({
        latestConfigVersion: 'D0000000',
        minClientVersion: '',
        protocolVersion: 1,
        disabledReactSlices: [],
        maintenanceNotice: initialNotice,
      }),
    })
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
    })
    await flush()

    assert.deepEqual(env.networkStorePatches.at(-1).maintenanceNotice, initialNotice)

    // User logout must NOT reset server-level NetworkStore / maintenanceNotice.
    const resetsBeforeLogout = env.getNetworkStoreResetCalls()
    env.dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => 0 } })
    assert.equal(env.getNetworkStoreResetCalls(), resetsBeforeLogout)

    // Reconnect updates maintenanceNotice.
    env.setFetchHttpBootstrapImpl(async () => ({
      latestConfigVersion: 'D0000000',
      minClientVersion: '',
      protocolVersion: 1,
      disabledReactSlices: [],
      maintenanceNotice: updatedNotice,
    }))
    env.dispatcher.dispatch('NetworkConnected')
    await flush()
    assert.deepEqual(env.networkStorePatches.at(-1).maintenanceNotice, updatedNotice)

    // Reconnect clears maintenanceNotice to null when absent.
    env.setFetchHttpBootstrapImpl(async () => ({
      latestConfigVersion: 'D0000000',
      minClientVersion: '',
      protocolVersion: 1,
      disabledReactSlices: [],
    }))
    env.dispatcher.dispatch('NetworkConnected')
    await flush()
    assert.equal(env.networkStorePatches.at(-1).maintenanceNotice, null)

    env.core.resetForTest()
    assert.equal(env.getNetworkStoreResetCalls(), resetsBeforeLogout + 1)
  }

  // 2. compatibility == null branch still syncs maintenanceNotice.
  {
    const env = createIsolatedAppCore({
      evaluateBootstrapCompatibility: () => null,
      fetchHttpBootstrap: async () => ({
        latestConfigVersion: 'D0000000',
        disabledReactSlices: ['lobby'],
        maintenanceNotice: initialNotice,
      }),
    })
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
    })
    await flush()

    assert.deepEqual(
      {
        disabledReactSlices: Array.from(env.networkStorePatches.at(-1).disabledReactSlices),
        maintenanceNotice: { ...env.networkStorePatches.at(-1).maintenanceNotice },
      },
      {
        disabledReactSlices: ['lobby'],
        maintenanceNotice: initialNotice,
      },
    )
    env.core.resetForTest()
  }
})

test('AppCore.bootstrap() supports bounded awaitHttpBootstrapTimeoutMs without blocking, leaking timers, or applying stale responses', async () => {
  const flush = async (count = 12) => {
    for (let i = 0; i < count; ++i) {
      await Promise.resolve()
    }
  }

  const createTrackedTimers = () => {
    let nextId = 1
    const active = new Map()
    const scheduled = []
    const cleared = []
    return {
      scheduled,
      cleared,
      active,
      setTimeoutImpl: (cb, ms) => {
        const id = nextId++
        scheduled.push({ id, ms })
        active.set(id, cb)
        return id
      },
      clearTimeoutImpl: id => {
        cleared.push(id)
        active.delete(id)
      },
      fireAll: () => {
        for (const [id, cb] of Array.from(active.entries())) {
          active.delete(id)
          cb()
        }
      },
    }
  }

  // 1. Default / 0 / negative / NaN / Infinity / prefetchHttpBootstrap: false -> zero wait & zero timers.
  for (const opts of [
    {},
    { awaitHttpBootstrapTimeoutMs: 0 },
    { awaitHttpBootstrapTimeoutMs: 0.5 },
    { awaitHttpBootstrapTimeoutMs: -10 },
    { awaitHttpBootstrapTimeoutMs: Number.NaN },
    { awaitHttpBootstrapTimeoutMs: Number.POSITIVE_INFINITY },
    { prefetchHttpBootstrap: false, awaitHttpBootstrapTimeoutMs: 800 },
  ]) {
    const timers = createTrackedTimers()
    const d = createDeferred()
    const env = createIsolatedAppCore({
      fetchHttpBootstrap: () => d.promise,
      setTimeout: timers.setTimeoutImpl,
      clearTimeout: timers.clearTimeoutImpl,
    })
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
      ...opts,
    })
    assert.equal(env.store.getCurrentRoute().type, 'Login')
    assert.equal(timers.scheduled.length, 0)
    assert.equal(env.panelOverrideDisabledSlicesHistory.length, 0)
    d.resolve(null)
    await flush()
    env.core.resetForTest()
  }

  // 2. Positive timeout & early response -> disabledReactSlices applied BEFORE onBeforeFirstLoginScene / gotoLogin, and timer cleared.
  {
    const timers = createTrackedTimers()
    const d = createDeferred()
    const order = []
    const env = createIsolatedAppCore({
      fetchHttpBootstrap: () => d.promise,
      setTimeout: timers.setTimeoutImpl,
      clearTimeout: timers.clearTimeoutImpl,
    })
    env.store.subscribe(snapshot => {
      if (snapshot.currentRoute.type === 'Login') {
        order.push('route:Login')
      }
    })
    const bootPromise = env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
      awaitHttpBootstrapTimeoutMs: 800.9,
      onBeforeFirstLoginScene: () => {
        order.push(`onBeforeFirstLoginScene:${JSON.stringify(env.panelOverrideDisabledSlicesHistory)}`)
      },
    })
    await flush()
    assert.equal(timers.scheduled.length, 1)
    assert.equal(timers.scheduled[0].ms, 800)

    d.resolve({
      latestConfigVersion: 'D0000001',
      minClientVersion: '',
      protocolVersion: 1,
      disabledReactSlices: ['login'],
    })
    await bootPromise

    assert.deepEqual(timers.cleared, [timers.scheduled[0].id])
    assert.equal(timers.active.size, 0)
    assert.deepEqual(order, [
      'onBeforeFirstLoginScene:[["login"]]',
      'route:Login',
    ])
    env.core.resetForTest()
  }

  // 3. Slow response exceeds timeout -> proceeds without blocking, clears timer, late response still hot-applies.
  {
    const timers = createTrackedTimers()
    const d = createDeferred()
    const env = createIsolatedAppCore({
      fetchHttpBootstrap: () => d.promise,
      setTimeout: timers.setTimeoutImpl,
      clearTimeout: timers.clearTimeoutImpl,
    })
    let finished = false
    const bootPromise = env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
      awaitHttpBootstrapTimeoutMs: 25,
    }).then(() => { finished = true })
    await flush()
    assert.equal(finished, false)
    assert.equal(timers.scheduled.length, 1)
    assert.equal(timers.scheduled[0].ms, 25)

    timers.fireAll()
    await bootPromise
    assert.equal(finished, true)
    assert.equal(env.store.getCurrentRoute().type, 'Login')
    assert.deepEqual(timers.cleared, [timers.scheduled[0].id])
    assert.deepEqual(env.panelOverrideDisabledSlicesHistory, [])

    // Late arrival still applies disabledReactSlices and latestConfigVersion.
    d.resolve({
      latestConfigVersion: 'D0000009',
      minClientVersion: '',
      protocolVersion: 1,
      disabledReactSlices: ['*'],
    })
    await flush()
    assert.deepEqual(env.panelOverrideDisabledSlicesHistory, [['*']])
    assert.deepEqual(env.ensureLoadedVersions, ['D0000009'])
    env.core.resetForTest()
  }

  // 4. Stale response after resetForTest() or second bootstrap() is ignored by _bootstrapGeneration.
  {
    const timers = createTrackedTimers()
    const firstDeferred = createDeferred()
    const env = createIsolatedAppCore({
      fetchHttpBootstrap: () => firstDeferred.promise,
      setTimeout: timers.setTimeoutImpl,
      clearTimeout: timers.clearTimeoutImpl,
    })
    const boot1 = env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
      awaitHttpBootstrapTimeoutMs: 50,
    })
    await flush()
    timers.fireAll()
    await boot1

    const secondDeferred = createDeferred()
    env.setFetchHttpBootstrapImpl(() => secondDeferred.promise)
    const boot2 = env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
      awaitHttpBootstrapTimeoutMs: 50,
    })
    await flush()
    timers.fireAll()
    await boot2

    firstDeferred.resolve({
      latestConfigVersion: 'STALE_VER',
      minClientVersion: '',
      protocolVersion: 1,
      disabledReactSlices: ['stale'],
    })
    await flush()
    assert.deepEqual(env.panelOverrideDisabledSlicesHistory, [])
    assert.deepEqual(env.ensureLoadedVersions, [])

    env.core.resetForTest()
    secondDeferred.resolve({
      latestConfigVersion: 'AFTER_RESET',
      minClientVersion: '',
      protocolVersion: 1,
      disabledReactSlices: ['after-reset'],
    })
    await flush()
    assert.deepEqual(env.panelOverrideDisabledSlicesHistory, [[]])
    assert.deepEqual(env.ensureLoadedVersions, [])
  }

  // 5. Rejected fetchHttpBootstrap or throwing apply path is swallowed and never rejects bootstrap().
  {
    const timers = createTrackedTimers()
    const env = createIsolatedAppCore({
      fetchHttpBootstrap: () => Promise.reject(new Error('network-down')),
      setTimeout: timers.setTimeoutImpl,
      clearTimeout: timers.clearTimeoutImpl,
    })
    await env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
      awaitHttpBootstrapTimeoutMs: 100,
    })
    assert.equal(env.store.getCurrentRoute().type, 'Login')
    assert.equal(timers.cleared.length, 1)
    env.core.resetForTest()

    const timers2 = createTrackedTimers()
    const env2 = createIsolatedAppCore({
      fetchHttpBootstrap: async () => ({
        latestConfigVersion: 'D0000001',
        minClientVersion: '',
        protocolVersion: 1,
        disabledReactSlices: ['settings'],
      }),
      evaluateBootstrapCompatibility: () => { throw new Error('compat-boom') },
      setTimeout: timers2.setTimeoutImpl,
      clearTimeout: timers2.clearTimeoutImpl,
    })
    await env2.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
      awaitHttpBootstrapTimeoutMs: 100,
    })
    assert.equal(env2.store.getCurrentRoute().type, 'Login')
    assert.equal(timers2.cleared.length, 1)
    assert.ok(env2.consoleWarns.length >= 1)
    env2.core.resetForTest()
  }
})

test('AppCore.bootstrap() integrates with real PanelOverrideRegistry and LegacyRuntime.installHybridSceneSync() for early kill-switch and late hot-fallback', async () => {
  const flush = async (count = 16) => {
    for (let i = 0; i < count; ++i) {
      await Promise.resolve()
    }
  }

  const createTrackedTimers = () => {
    let nextId = 1
    const active = new Map()
    const scheduled = []
    const cleared = []
    return {
      scheduled,
      cleared,
      active,
      setTimeoutImpl: (cb, ms) => {
        const id = nextId++
        scheduled.push({ id, ms })
        active.set(id, cb)
        return id
      },
      clearTimeoutImpl: id => {
        cleared.push(id)
        active.delete(id)
      },
      fireAll: () => {
        for (const [id, cb] of Array.from(active.entries())) {
          active.delete(id)
          cb()
        }
      },
    }
  }

  // Branch 1: /api/bootstrap arrives within awaitHttpBootstrapTimeoutMs (800ms).
  // Login is already handed to Legacy BEFORE onBeforeFirstLoginScene and gotoLogin().
  {
    const timers = createTrackedTimers()
    const d = createDeferred()
    const syncedRoutes = []
    const observations = []
    let loaderCalls = 0
    const env = createIsolatedAppCore({
      useRealHybridSync: true,
      fetchHttpBootstrap: () => d.promise,
      setTimeout: timers.setTimeoutImpl,
      clearTimeout: timers.clearTimeoutImpl,
    })
    const registry = env.panelOverrideRegistry
    const lr = env.legacyRuntime
    const unregLogin = registry.registerReactRoute('Login', { sliceId: 'login' })
    lr.registerLegacyLoader(async () => {
      ++loaderCalls
      return {
        startLegacyApp: async () => {},
        install: () => {},
        uninstallForTest: () => {},
        getInstalledMode: () => 'hybrid',
        ensureLegacyEmbeddedReady: async () => {},
        openPanelById: async () => true,
        closePanelById: async () => true,
        checkIsPanelOpenById: () => false,
        syncHybridSceneRoute: async route => {
          syncedRoutes.push(route.type)
          return true
        },
        clearHybridScene: async () => {},
      }
    })
    const unsubHybrid = lr.installHybridSceneSync()
    env.store.subscribe(snapshot => {
      if (snapshot.currentRoute.type === 'Login') {
        observations.push(`gotoLogin:ownedByReact=${registry.isRouteOwnedByReact(snapshot.currentRoute)}`)
      }
    })

    const bootPromise = env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
      requireUiReadyForLobby: false,
      awaitHttpBootstrapTimeoutMs: 800,
      onBeforeFirstLoginScene: () => {
        observations.push(`beforeLogin:ownedByReact=${registry.isRouteOwnedByReact({ type: 'Login' })}`)
      },
    })
    await flush()
    assert.equal(timers.scheduled.length, 1)
    assert.equal(timers.scheduled[0].ms, 800)

    d.resolve({
      latestConfigVersion: 'D0000001',
      minClientVersion: '',
      protocolVersion: 1,
      disabledReactSlices: ['login'],
    })
    await bootPromise
    await flush()

    assert.deepEqual(observations, [
      'beforeLogin:ownedByReact=false',
      'gotoLogin:ownedByReact=false',
    ])
    assert.equal(timers.active.size, 0)
    assert.equal(loaderCalls, 1)
    assert.deepEqual(syncedRoutes, ['Login'])
    assert.equal(lr.getSnapshot().hybridSceneStatus, 'active')
    unsubHybrid()
    unregLogin()
    lr.resetForTest()
    registry.resetForTest()
    env.core.resetForTest()
  }

  // Branch 2: /api/bootstrap times out at 25ms, then arrives late -> hot-falls back to Legacy Login.
  {
    const timers = createTrackedTimers()
    const d = createDeferred()
    const syncedRoutes = []
    let loaderCalls = 0
    const env = createIsolatedAppCore({
      useRealHybridSync: true,
      fetchHttpBootstrap: () => d.promise,
      setTimeout: timers.setTimeoutImpl,
      clearTimeout: timers.clearTimeoutImpl,
    })
    const registry = env.panelOverrideRegistry
    const lr = env.legacyRuntime
    const unregLogin = registry.registerReactRoute('Login', { sliceId: 'login' })
    lr.registerLegacyLoader(async () => {
      ++loaderCalls
      return {
        startLegacyApp: async () => {},
        install: () => {},
        uninstallForTest: () => {},
        getInstalledMode: () => 'hybrid',
        ensureLegacyEmbeddedReady: async () => {},
        openPanelById: async () => true,
        closePanelById: async () => true,
        checkIsPanelOpenById: () => false,
        syncHybridSceneRoute: async route => {
          syncedRoutes.push(route.type)
          return true
        },
        clearHybridScene: async () => {},
      }
    })
    const unsubHybrid = lr.installHybridSceneSync()

    const bootPromise = env.core.bootstrap({
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
      requireUiReadyForLobby: false,
      awaitHttpBootstrapTimeoutMs: 25,
    })
    await flush()
    timers.fireAll()
    await bootPromise
    await flush()

    assert.equal(env.store.getCurrentRoute().type, 'Login')
    assert.equal(registry.isRouteOwnedByReact({ type: 'Login' }), true)
    assert.equal(loaderCalls, 0)
    assert.equal(lr.getSnapshot().hybridSceneStatus, 'idle')
    assert.equal(timers.active.size, 0)

    d.resolve({
      latestConfigVersion: 'D0000002',
      minClientVersion: '',
      protocolVersion: 1,
      disabledReactSlices: ['login'],
    })
    await flush()

    assert.equal(registry.isRouteOwnedByReact({ type: 'Login' }), false)
    assert.equal(loaderCalls, 1)
    assert.deepEqual(syncedRoutes, ['Login'])
    assert.equal(lr.getSnapshot().hybridSceneStatus, 'active')
    unsubHybrid()
    unregLogin()
    lr.resetForTest()
    registry.resetForTest()
    env.core.resetForTest()
  }
})
