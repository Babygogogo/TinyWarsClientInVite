import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'

const runtime = (async () => {
  const module = await loadModules(fileURLToPath(new URL('../src/proto/schema/CommonProto/RogueLike/WorldSave.ts', import.meta.url)))
  const proto = {}
  for (const name of [
    'RogueLike/WorldSave',
    'RogueLike/WarSave',
    'RogueLike/ClearedLevelRecord',
    'RogueLike/PendingLevelClear',
    'RogueLike/RlwCampaignCfg',
    'RogueLike/RlwCampaignInfo',
    'RogueLike/RlwLevelStageData',
    'Leaderboard/LbRlwCampaign',
    'Leaderboard/LbRlwCampaign/SingleData',
    'SinglePlayerMode/SpmWarSaveSlotExtraData',
    'WarSerialization/SerialWar',
    'Map/MapRawData',
    'Map/RogueLikeMapData',
    'Map/RlwDifficultyRuleData',
    'NetMessage/MsgRlwGetLeaderboard/S',
    'NetMessage/MsgRlwGetUserSaveTimestamps/S',
    'NetMessage/MsgRlwGetUserSaveFullData/S',
    'NetMessage/MsgRlwStartRun/S',
    'NetMessage/MsgRlwAbandonRun/S',
    'NetMessage/MsgRlwStartLevel/S',
    'NetMessage/MsgRlwSaveWar/S',
    'NetMessage/MsgRlwSubmitLevelClear/S',
    'NetMessage/MsgRlwConfirmLevelClear/S',
    'NetMessage/MsgRlwDiscardPendingLevelClear/S',
    'NetMessage/MsgRlwLevelClearValidated/S',
    'NetMessage/MsgRmSetCampaignCfg/S',
    'NetMessage/MsgRmSetLevelStageIndex/S',
  ]) {
    Object.assign(proto, await module(fileURLToPath(new URL(`../src/proto/schema/CommonProto/${name}.ts`, import.meta.url))))
  }

  let selfUserId = 2000101
  const sentMessages = []
  const registeredListeners = new Map()
  const rpcResponders = new Map()
  const notifyListeners = []
  const dispatched = []

  class MockRpcError extends Error {
    constructor(reason, errorCode) {
      super(errorCode != null ? `RPC failed: ${reason} (${errorCode})` : `RPC failed: ${reason}`)
      this.name = 'RpcError'
      this.reason = reason
      this.errorCode = errorCode
    }
  }
  function createSetterRecorder() {
    const data = {}
    const proxy = new Proxy(data, {
      get(target, prop) {
        if (typeof prop === 'string' && prop.startsWith('set') && prop.length > 3) {
          const field = prop[3].toLowerCase() + prop.slice(4)
          return value => { target[field] = value }
        }
        return target[prop]
      },
    })
    return { data, proxy }
  }
  const storedUserSaves = new Map()
  const openedPanels = []
  const closedPanels = []
  const runningPanels = new Set()
  const flowEvents = []
  let serverWorldSaveForPoll = null
  let serverWarSaveForPoll = null

  const panelDict = {
    CommonBlockPanel: 'CommonBlockPanel',
    CommonAlertPanel: 'CommonAlertPanel',
    CommonConfirmPanel: 'CommonConfirmPanel',
    CommonHelpPanel: 'CommonHelpPanel',
    CommonInputPanel: 'CommonInputPanel',
    CommonInputIntegerPanel: 'CommonInputIntegerPanel',
    MeRlwDifficultyPlayerTalentPanel: 'MeRlwDifficultyPlayerTalentPanel',
    RlwCampaignListPanel: 'RlwCampaignListPanel',
    RlwOwnedTalentListPanel: 'RlwOwnedTalentListPanel',
    RlwPostBattleConfirmPanel: 'RlwPostBattleConfirmPanel',
    RlwTalentRewardPanel: 'RlwTalentRewardPanel',
    RlwRunSummaryPanel: 'RlwRunSummaryPanel',
  }

  const internal = {
    Egret_Egret: {
      setTimeout: () => 0,
      clearTimeout: () => {},
    },
    Timer_TimerModel: {
      getServerTimestamp: () => 1000,
    },
    Helpers_Misc: {
      getExisted(value, code) {
        if (value == null) throw Object.assign(new Error('Missing value'), { errorCode: code })
        return value
      },
      newError: (message, code) => Object.assign(new Error(message), { errorCode: code }),
    },
    Helpers_Collection: {
      deleteElementFromList(list, el) {
        const idx = list.indexOf(el)
        if (idx >= 0) list.splice(idx, 1)
      },
    },
    Helpers_Gzip: {
      compress: bytes => bytes,
      decompress: bytes => bytes,
    },
    Helpers_GameFlow: {
      gotoRlwCampPanel: () => flowEvents.push('gotoRlwCampPanel'),
      gotoRlwCampaignListPanel: () => flowEvents.push('gotoRlwCampaignListPanel'),
    },
    GamePanels_Dict: {
      getDict: () => panelDict,
    },
    GamePanels_Manager: {
      openPanel(panel, data) {
        openedPanels.push({ panel, data })
        runningPanels.add(panel)
      },
      closePanel(panel) {
        closedPanels.push(panel)
        runningPanels.delete(panel)
      },
      checkIsPanelOpen(panel) {
        return runningPanels.has(panel)
      },
    },
    Lang_TextType: {
      TextType: new Proxy({}, { get: (_t, key) => String(key) }),
    },
    Lang_Utils: {
      getText: key => String(key),
      getErrorText: code => `ERR:${code}`,
    },
    Users_Model: {
      getSelfUserId: () => selfUserId,
    },
    Logger: {
      warn: () => {},
      log: () => {},
      error: () => {},
    },
    SinglePlayerWars_ProviderForDualWars: {
      getInnerWarForOuterWar: () => null,
    },
    LocalData_Storage: {
      StoreRlwMapRawData: {
        getData: async () => null,
        setData: async () => {},
        setDataBatch: async () => {},
        getAllDataDictForKey1: async () => new Map(),
      },
      StoreRlwUserSave: {
        getData: async userId => storedUserSaves.get(userId) ?? null,
        setData: async (userId, data) => {
          if (data == null) storedUserSaves.delete(userId)
          else storedUserSaves.set(userId, data)
        },
      },
    },
    Networks_Manager: {
      isConnected: () => true,
      RpcError: MockRpcError,
      mergeRpcRequestOptions: (defaults, overrides) => overrides == null
        ? defaults
        : {
          timeoutMs: overrides.timeoutMs !== undefined ? overrides.timeoutMs : defaults.timeoutMs,
          silentErrorToast: overrides.silentErrorToast !== undefined ? overrides.silentErrorToast : defaults.silentErrorToast,
          signal: overrides.signal !== undefined ? overrides.signal : defaults.signal,
        },
      mapRpcResult: (res, map) => {
        if (res.ok) return { ok: true, data: map(res.data) }
        if (res.reason === 'serverError') return { ok: false, reason: 'serverError', errorCode: res.errorCode }
        return res
      },
      addPushListeners(list) {
        for (const item of list) {
          registeredListeners.set(item.msgCode, item.callback)
        }
        return () => {
          for (const item of list) {
            if (registeredListeners.get(item.msgCode) === item.callback) {
              registeredListeners.delete(item.msgCode)
            }
          }
        }
      },
      removePushListeners(list) {
        for (const item of list) {
          if (registeredListeners.get(item.msgCode) === item.callback) {
            registeredListeners.delete(item.msgCode)
          }
        }
      },
      async request(msgName, buildC, options) {
        let c
        if (typeof buildC === 'function') {
          const rec = createSetterRecorder()
          buildC(rec.proxy)
          c = rec.data
        } else {
          c = buildC
        }
        sentMessages.push({ [msgName]: { c }, msgName, c, options })
        const custom = rpcResponders.get(msgName)
        if (custom) {
          return await custom(c, options)
        }
        if (msgName === 'MsgRlwGetUserSaveTimestamps') {
          const wsTs = serverWorldSaveForPoll?.getTimestamp() ?? 0
          const warTs = serverWarSaveForPoll?.getTimestamp() ?? 0
          return {
            ok: true,
            data: {
              getErrorCode: () => 0,
              getWorldSaveTimestamp: () => wsTs,
              getWarSaveTimestamp: () => warTs,
            },
          }
        }
        if (msgName === 'MsgRlwGetUserSaveFullData') {
          return {
            ok: true,
            data: {
              getErrorCode: () => 0,
              getWorldSave: () => serverWorldSaveForPoll,
              getWarSave: () => serverWarSaveForPoll,
            },
          }
        }
        return { ok: false, reason: 'disconnected' }
      },
    },
    Notifications_Dispatcher: {
      addEventListeners(list, thisObj) {
        for (const item of list) {
          notifyListeners.push({ ...item, thisObj })
        }
      },
      dispatch(type, payload) {
        dispatched.push({ type, payload })
        for (const l of notifyListeners) {
          if (l.type === type) {
            l.callback.call(l.thisObj, payload)
          }
        }
      },
    },
  }

  const files = [
    ['Utils_ServerErrorCode', 'utils/ServerErrorCode'],
    ['Networks_MessageCodes', 'networks/MessageCodes'],
    ['AuxiliaryTypes_CachedDataAccessor', 'auxiliaryTypes/CachedDataAccessor'],
    ['AuxiliaryTypes_ExternalStore', 'auxiliaryTypes/ExternalStore'],
    ['UiBridges_CanvasSurfaceBridge', 'uiBridges/CanvasSurfaceBridge'],
    ['AppSessions_BlockStore', 'appSessions/BlockStore'],
    ['AuxiliaryTypes_ChunkSync', 'auxiliaryTypes/ChunkSync'],
    ['AppSessions_DomainReadModelRegistry', 'appSessions/DomainReadModelRegistry'],
    ['AuxiliaryTypes_ReadResource', 'auxiliaryTypes/ReadResource'],
    ['RogueLike_Constants', 'rogueLike/Constants'],
    ['RogueLike_Utils', 'rogueLike/Utils'],
    ['RogueLike_Mains_Gateway', 'rogueLike/mains/Gateway'],
    ['UiBridges_AppUiBridge', 'uiBridges/AppUiBridge'],
    ['UiBridges_WarUiBridge', 'uiBridges/WarUiBridge'],
    ['UiBridges_LegacyUiBridgeAdapter', 'uiBridges/LegacyUiBridgeAdapter'],
    ['RogueLike_Mains_Provider', 'rogueLike/mains/Provider'],
  ]

  for (const [name, filename] of files) {
    const compiled = ts.transpileModule(
      readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const context = {
      exports: {},
      require(specifier) {
        if (/\/internal(?:Legacy)?(?:\.ts)?$/.test(specifier)) return internal
        assert.match(specifier, /\/proto\//)
        return proto
      },
    }
    vm.runInNewContext(compiled, context)
    internal[name] = context.exports
  }

  internal.UiBridges_LegacyUiBridgeAdapter.install()
  internal.RogueLike_Mains_Gateway.init()
  internal.RogueLike_Mains_Provider.init()

  return {
    internal,
    proto,
    sentMessages,
    registeredListeners,
    rpcResponders,
    dispatched,
    storedUserSaves,
    openedPanels,
    closedPanels,
    runningPanels,
    flowEvents,
    setServerSaveForPoll: (ws, warSave) => {
      serverWorldSaveForPoll = ws
      serverWarSaveForPoll = warSave
    },
    resetEvents: () => {
      sentMessages.length = 0
      dispatched.length = 0
      openedPanels.length = 0
      closedPanels.length = 0
      runningPanels.clear()
      flowEvents.length = 0
      internal.UiBridges_AppUiBridge.clearPendingDialogs({
        preserveLoginReset: false,
        clearActive: true,
        settleDropped: false,
      })
    },
  }
})()

test('Reconnect recovery restores PendingLevelClear after disconnect during validation', async () => {
  const { internal, proto, openedPanels, closedPanels, flowEvents, setServerSaveForPoll, resetEvents } = await runtime
  const provider = internal.RogueLike_Mains_Provider
  const gateway = internal.RogueLike_Mains_Gateway

  provider.resetUserSaveCache()
  resetEvents()

  // Initial WorldSave in InWar at timestamp 100
  const wsInWar = proto.WorldSave.fromJson({
    rlwCampaignId: 1,
    configVersion: 'D0000000',
    phase: 2,
    timestamp: 100,
    coId: 10001,
    lockedCoEnergyTypeId: 1,
    currentLevelId: 1,
    currentLevelRevision: 1,
    activeWarSignature: 'sig-1',
  })
  await provider.updateOnMsgRlwStartLevel({
    getWorldSave: () => wsInWar,
    getWarSave: () => proto.WarSave.fromJson({ timestamp: 100, warSignature: 'sig-1', compressedWarData: new Uint8Array([1]) }),
  })

  // Client submits level clear -> sets awaiting flag
  gateway.reqRlwSubmitLevelClear({
    serializeForValidation: () => ({ toJson: () => ({ settingsForRlw: { warSignature: 'sig-1', totalScore: 500 } }) }),
  })
  assert.equal(provider.getIsAwaitingValidation(), true)

  // Suppose server finishes validation while client was disconnected (WorldSave now has PendingLevelClear, monotonic ts=101)
  const wsWithPending = proto.WorldSave.fromJson({
    ...wsInWar.toJson(),
    timestamp: 101,
    pendingLevelClear: {
      levelId: 1,
      levelRevision: 1,
      difficultyId: 2,
      score: 500,
      warSignature: 'sig-1',
      turns: 4,
      operationsCount: 15,
    },
  })
  setServerSaveForPoll(wsWithPending, null)

  provider.acquireValidationBlock()
  await provider.recoverOnReconnect()

  assert.equal(provider.getIsAwaitingValidation(), false)
  assert.ok(closedPanels.includes('CommonBlockPanel'))
  assert.ok(flowEvents.includes('gotoRlwCampPanel'))
  assert.ok(openedPanels.some(p => p.panel === 'RlwPostBattleConfirmPanel'))
})

test('Reconnect recovery unblocks CommonBlockPanel if offline validation failed', async () => {
  const { internal, proto, openedPanels, closedPanels, flowEvents, setServerSaveForPoll, resetEvents } = await runtime
  const provider = internal.RogueLike_Mains_Provider

  provider.resetUserSaveCache()
  resetEvents()

  const wsInWar = proto.WorldSave.fromJson({
    rlwCampaignId: 1,
    configVersion: 'D0000000',
    phase: 2,
    timestamp: 200,
    coId: 10001,
    lockedCoEnergyTypeId: 1,
    currentLevelId: 1,
    currentLevelRevision: 1,
    activeWarSignature: 'sig-2',
  })
  setServerSaveForPoll(wsInWar, null)

  provider.setIsAwaitingValidation(true)
  provider.acquireValidationBlock()
  await provider.recoverOnReconnect()

  assert.equal(provider.getIsAwaitingValidation(), false)
  assert.ok(closedPanels.includes('CommonBlockPanel'))
  assert.ok(flowEvents.includes('gotoRlwCampPanel'))
  assert.equal(openedPanels.some(p => p.panel === 'RlwPostBattleConfirmPanel'), false)
})

test('Map update/disable error codes (SaveWar/Submit/Validated) show A1036 guidance and clear block state', async () => {
  const { internal, openedPanels, closedPanels, flowEvents, resetEvents } = await runtime
  const provider = internal.RogueLike_Mains_Provider
  const errCodes = internal.Utils_ServerErrorCode.ServerErrorCode

  // 1. MsgRlwSaveWarFailed with GrainUser_Rlw_0047
  resetEvents()
  internal.Notifications_Dispatcher.dispatch('MsgRlwSaveWarFailed', {
    msg: { getErrorCode: () => errCodes.GrainUser_Rlw_0047 },
  })
  assert.equal(openedPanels.length, 1)
  assert.equal(openedPanels[0].panel, 'CommonAlertPanel')
  assert.equal(openedPanels[0].data.getContent(), 'A1036')
  openedPanels[0].data.callback()
  assert.ok(flowEvents.includes('gotoRlwCampPanel'))

  // 2. MsgRlwSubmitLevelClearFailed with NmhRlw_0024
  provider.acquireValidationBlock()
  resetEvents()
  provider.setIsAwaitingValidation(true)
  internal.Notifications_Dispatcher.dispatch('MsgRlwSubmitLevelClearFailed', {
    msg: { getErrorCode: () => errCodes.NmhRlw_0024 },
  })
  assert.equal(provider.getIsAwaitingValidation(), false)
  assert.ok(closedPanels.includes('CommonBlockPanel'))
  assert.equal(openedPanels[0].panel, 'CommonAlertPanel')
  assert.equal(openedPanels[0].data.getContent(), 'A1036')

  // 3. MsgRlwLevelClearValidatedFailed with RlwValidator_0022
  provider.acquireValidationBlock()
  resetEvents()
  provider.setIsAwaitingValidation(true)
  internal.Notifications_Dispatcher.dispatch('MsgRlwLevelClearValidatedFailed', {
    msg: { getErrorCode: () => errCodes.RlwValidator_0022 },
  })
  assert.equal(provider.getIsAwaitingValidation(), false)
  assert.ok(closedPanels.includes('CommonBlockPanel'))
  assert.equal(openedPanels[0].panel, 'CommonAlertPanel')
  assert.equal(openedPanels[0].data.getContent(), 'A1036')
})

test('checkHasValidWarSave rejects mismatched or stale signatures and openRlwFlowForWorldSave restores PendingLevelClear', async () => {
  const { internal, proto, openedPanels, flowEvents, resetEvents } = await runtime
  const provider = internal.RogueLike_Mains_Provider

  const ws = proto.WorldSave.fromJson({
    rlwCampaignId: 1,
    phase: 2,
    timestamp: 300,
    activeWarSignature: 'sig-new',
    pendingLevelClear: { levelId: 1, levelRevision: 1, difficultyId: 2, score: 600, warSignature: 'sig-new' },
  })
  const staleWarSave = proto.WarSave.fromJson({ timestamp: 250, warSignature: 'sig-old' })
  const freshWarSave = proto.WarSave.fromJson({ timestamp: 300, warSignature: 'sig-new' })

  assert.equal(provider.checkHasValidWarSave(ws, staleWarSave), false)
  assert.equal(provider.checkHasValidWarSave(ws, freshWarSave), true)
  assert.equal(provider.checkHasValidWarSave(ws, null), false)

  resetEvents()
  provider.openRlwFlowForWorldSave(ws)
  assert.ok(flowEvents.includes('gotoRlwCampPanel'))
  assert.ok(openedPanels.some(p => p.panel === 'RlwPostBattleConfirmPanel'))
})

test('RlwCampPanel uses 1-based levelId > 0 and AppCore triggers reconnect recovery', () => {
  const campSrc = readFileSync(new URL('../src/rogueLike/views/RlwCampPanel.ts', import.meta.url), 'utf8')
  const appCoreSrc = readFileSync(new URL('../src/appSessions/AppCore.ts', import.meta.url), 'utf8')
  const allSkinsSrc = readFileSync(new URL('../src/assets/resource/AllSkins.json', import.meta.url), 'utf8')

  assert.ok(campSrc.includes('levelId > 0 ? RogueLike_Mains_Provider.getLevelMapRawData'), 'RlwCampPanel must require 1-based levelId > 0')
  assert.equal(campSrc.includes('levelId >= 0 ? RogueLike_Mains_Provider.getLevelMapRawData'), false)
  assert.ok(campSrc.includes('isRevisionMatch'), 'RlwCampPanel must check map revision consistency for WarSave')
  assert.ok(campSrc.includes('hasMutexConflict'), 'RlwCampPanel must reflect mutex/prerequisite shop eligibility')
  assert.ok(campSrc.includes('A1042'), 'RlwCampPanel must confirm with A1042 before mutating talents when a WarSave is active')
  assert.equal(campSrc.includes('_btnLeaveCamp'), false)
  assert.equal(campSrc.includes('MsgRlwLeaveCamp'), false)
  assert.equal(campSrc.includes('CampShop'), false)
  assert.equal(allSkinsSrc.includes('_btnLeaveCamp'), false)
  assert.ok(appCoreSrc.includes('RogueLike_Mains_Provider.recoverOnReconnect()'), 'AppCore must call recoverOnReconnect on reconnect login')
  assert.equal(campSrc.includes('MsgRlwConfirmLevelClear'), false, 'RlwCampPanel must not subscribe to MsgRlwConfirmLevelClear')
  assert.equal(campSrc.includes('MsgRlwDiscardPendingLevelClear'), false, 'RlwCampPanel must not subscribe to MsgRlwDiscardPendingLevelClear')
  const rewardSrc = readFileSync(new URL('../src/rogueLike/views/RlwTalentRewardPanel.ts', import.meta.url), 'utf8')
  assert.ok(rewardSrc.includes('await this._updateView()'), 'RlwTalentRewardPanel._doApplyOpenData must await _updateView')
})

test('Confirming level clear in RlwPostBattleConfirmPanel opens reward or summary panel exactly once even when RlwCampPanel is open', async () => {
  const { internal, proto, rpcResponders, openedPanels, closedPanels, runningPanels, flowEvents, setServerSaveForPoll, resetEvents } = await runtime
  const provider = internal.RogueLike_Mains_Provider

  const msgLoader = await loadModules(fileURLToPath(new URL('../src/proto/schema/CommonProto/NetMessage/MsgRlwConfirmLevelClear/S.ts', import.meta.url)))
  const { S: MsgRlwConfirmLevelClearS } = await msgLoader(fileURLToPath(new URL('../src/proto/schema/CommonProto/NetMessage/MsgRlwConfirmLevelClear/S.ts', import.meta.url)))

  const noop = () => {}
  const makeUiStub = () => ({
    setLangText: noop,
    setText: noop,
    setTextColor: noop,
    setAlpha: noop,
    setIsVisible: noop,
    setIsTouchEnabled: noop,
    loadSource: noop,
    clearMap: noop,
    showMapByMapData: noop,
    setItemRendererClass: noop,
    addItem: noop,
    arrangeItems: noop,
    bindData: async () => {},
    removeAllItems: async () => {},
  })

  class MockUiPanel {
    constructor() {
      this._isOpened = false
      this._notifyListeners = []
      this._panelConfig = null
    }
    setPanelConfig(cfg) { this._panelConfig = cfg }
    getPanelConfig() { return this._panelConfig }
    _setUiListenerArray() {}
    _setNotifyListenerArray(arr) { this._notifyListeners = arr }
    _setIsTouchMaskEnabled() {}
    _enableDefaultOpenAndCloseAnimation() {}
    _enableKeyEscapeToClosePanel(cb) { this._escapeCallback = cb }
    _getIsOpened() { return this._isOpened }
    open() {
      this._isOpened = true
      for (const l of this._notifyListeners) {
        notifyStubs.push({ ...l, thisObj: this })
      }
      return this._doApplyOpenData()
    }
    async _doApplyOpenData() {}
    async _onClosed() {}
    closePanel() {
      internal.GamePanels_Manager.closePanel(this.getPanelConfig())
      this.close()
    }
    async close() {
      for (let i = notifyStubs.length - 1; i >= 0; --i) {
        if (notifyStubs[i].thisObj === this) {
          notifyStubs.splice(i, 1)
        }
      }
      await this._onClosed()
      this._isOpened = false
    }
  }
  class MockUiListItemRenderer {}

  const notifyStubs = []
  const origAddListeners = internal.Notifications_Dispatcher.addEventListeners
  const origDispatch = internal.Notifications_Dispatcher.dispatch
  internal.Notifications_Dispatcher.dispatch = (type, payload) => {
    origDispatch(type, payload)
    for (const l of notifyStubs.slice()) {
      if (l.type === type) {
        l.callback.call(l.thisObj, payload)
      }
    }
  }

  Object.assign(internal, {
    FloatText: { showLang: noop },
    GameConfigs_Provider: {
      getGameConfig: async () => ({
        getCoBasicCfg: () => ({ getName: () => 'TestCO' }),
        getRogueLikeTalentCfg: () => null,
        getRogueLikeGlobalCfg: () => ({}),
      }),
      getLatestGameConfig: async () => ({
        getCoBasicCfg: () => ({ getName: () => 'TestCO' }),
        getRogueLikeTalentCfg: () => null,
        getRogueLikeGlobalCfg: () => ({}),
      }),
    },
    Helpers_ImageSource: { getCoHead: () => '', getCoHeadFrame: () => '' },
    Lang_Constants: { UndefinedError: 'ERR' },
    Sounds_Constants: { ShortSfxCode: { ButtonCancel01: 1, ButtonNeutral01: 2 } },
    Sounds_SoundPlayer: { playShortSfx: noop },
    TaskObjectives_Utils: { trimAndClone: () => null },
    Ui_Components_UiListItemRenderer: { UiListItemRenderer: MockUiListItemRenderer },
    Ui_Components_UiPanel: { UiPanel: MockUiPanel },
    WarRules_Utils_CommonData: { getPlayerRule: () => ({ getTeamIndex: () => 1, getRlwAiCoId: () => null }) },
  })
  internal.Lang_Utils.getLanguageText = () => 'TestMap'
  internal.Lang_Utils.getCoEnergyTypeName = () => 'Normal'
  internal.Lang_Utils.getTextForYesOrNo = v => (v ? 'Yes' : 'No')
  internal.Lang_Utils.getPlayerForceName = i => `P${i}`
  internal.Lang_Utils.getPlayerTeamName = i => `T${i}`
  internal.RogueLike_Utils.getDifficultyNameTextType = () => 'Normal'

  const loadPanel = filename => {
    const compiled = ts.transpileModule(
      readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const context = {
      exports: {},
      require(specifier) {
        if (/\/internal(?:Legacy)?(?:\.ts)?$/.test(specifier)) return internal
        assert.match(specifier, /\/proto\//)
        return proto
      },
    }
    vm.runInNewContext(compiled, context)
    return context.exports
  }

  const RlwCampPanelMod = loadPanel('rogueLike/views/RlwCampPanel')
  const RlwPostBattleConfirmPanelMod = loadPanel('rogueLike/views/RlwPostBattleConfirmPanel')

  try {
    const campPanel = new RlwCampPanelMod.Panel()
    campPanel.setPanelConfig('RlwCampPanel')
    for (const key of [
      '_btnBack', '_groupNavigator', '_labelSinglePlayer', '_labelRogueLike', '_labelCamp', '_btnAllTalents',
      '_labelProgress', '_groupCo', '_imgCoHead', '_labelCoName', '_labelCoEnergyType',
      '_labelGold', '_labelTotalScore', '_btnAbandonRun', '_groupTalent', '_labelOwnedTitle', '_labelBonusSummary',
      '_labelNoOwned', '_listOwnedTalent', '_btnToggleOwnedListMode', '_listOwnedTalentBrief',
      '_groupMain', '_labelRightTitle', '_btnToggleRightMode', '_groupShop',
      '_labelNoShopItems', '_listShopTalent', '_listUnitAltTalent', '_groupShopActions', '_btnReroll', '_btnToggleUnitAltShop', '_groupNextLevel', '_listStageLevel', '_groupLevelDetail', '_zoomMap',
      '_labelLevelName', '_groupDifficultyButtons', '_btnDiff1', '_btnDiff2', '_btnDiff3', '_btnDiff4', '_labelRuleMetrics',
      '_labelLevelIntel', '_labelForcesTitle', '_listForce', '_groupBattleActions', '_btnStartLevel',
      '_btnLoadWarSave', '_btnRestartLevel',
    ]) {
      campPanel[key] = makeUiStub()
    }
    campPanel.updateOnLoadedSkin()

    const confirmPanel = new RlwPostBattleConfirmPanelMod.Panel()
    confirmPanel.setPanelConfig('RlwPostBattleConfirmPanel')
    for (const key of [
      '_imgMask', '_group', '_labelTitle', '_labelSubtitle', '_labelDetails', '_btnConfirmClear', '_btnDiscardClear',
    ]) {
      confirmPanel[key] = makeUiStub()
    }
    confirmPanel.updateOnLoadedSkin()

    // Case 1: PostBattleReward phase -> RlwTalentRewardPanel opened exactly once
    provider.resetUserSaveCache()
    resetEvents()
    const wsPending = proto.WorldSave.fromJson({
      rlwCampaignId: 1,
      configVersion: 'D0000000',
      phase: internal.RogueLike_Constants.RunPhase.InWar,
      timestamp: 400,
      coId: 10001,
      lockedCoEnergyTypeId: 1,
      currentLevelId: 1,
      pendingLevelClear: {
        levelId: 1,
        levelRevision: 1,
        difficultyId: 2,
        score: 500,
        warSignature: 'sig-confirm-1',
        turns: 3,
        operationsCount: 10,
      },
    })
    await provider.updateOnMsgRlwGetCampaignInfo({ getRlwCampaignId: () => 1, getCampaignInfo: () => null })
    await provider.updateOnMsgRlwGetAllMapTimestampArray({ getRlwCampaignId: () => 1, getInfoArray: () => [] })
    setServerSaveForPoll(wsPending, null)
    await provider.updateOnMsgRlwWorldSaveUpdated(wsPending)
    await campPanel.open()
    await confirmPanel.open()
    assert.ok(confirmPanel._getIsOpened(), 'RlwPostBattleConfirmPanel must remain open before confirm')
    resetEvents()

    const wsReward = proto.WorldSave.fromJson({
      rlwCampaignId: 1,
      configVersion: 'D0000000',
      phase: internal.RogueLike_Constants.RunPhase.PostBattleReward,
      timestamp: 401,
      coId: 10001,
      lockedCoEnergyTypeId: 1,
      currentLevelId: 2,
      postBattleTalentOfferArray: [101, 102, 103],
    })
    rpcResponders.set('MsgRlwConfirmLevelClear', () => ({
      ok: true,
      data: MsgRlwConfirmLevelClearS.fromJson({
        errorCode: 0,
        worldSave: wsReward.toJson(),
        isLeaderboardEligible: true,
      }),
    }))
    await internal.RogueLike_Mains_Gateway.reqRlwConfirmLevelClear()
    await new Promise(resolve => setTimeout(resolve, 0))

    assert.equal(
      openedPanels.filter(p => p.panel === 'RlwTalentRewardPanel').length,
      1,
      'RlwTalentRewardPanel must be opened exactly once after confirming level clear',
    )
    assert.equal(
      flowEvents.filter(e => e === 'gotoRlwCampPanel').length,
      1,
      'gotoRlwCampPanel must be called exactly once after confirming level clear',
    )
    assert.ok(closedPanels.includes('RlwPostBattleConfirmPanel'))
    assert.equal(campPanel._getIsOpened(), true, 'RlwCampPanel must remain open during PostBattleReward')

    // Verify RlwCampPanel no longer registers its own Escape handler and RlwTalentRewardPanel intercepts Esc
    assert.equal(campPanel._escapeCallback, undefined, 'RlwCampPanel must not register a duplicate Esc handler')
    const RlwTalentRewardPanelMod = loadPanel('rogueLike/views/RlwTalentRewardPanel')
    const rewardPanel = new RlwTalentRewardPanelMod.Panel()
    rewardPanel.setPanelConfig('RlwTalentRewardPanel')
    for (const key of ['_imgMask', '_group', '_labelTitle', '_labelStatus', '_listOffer', '_btnOwnedTalents', '_btnSkip']) {
      rewardPanel[key] = makeUiStub()
    }
    rewardPanel.updateOnLoadedSkin()
    assert.equal(typeof rewardPanel._escapeCallback, 'function', 'RlwTalentRewardPanel must register an Esc handler')
    resetEvents()
    rewardPanel._escapeCallback()
    assert.equal(closedPanels.length, 0, 'RlwTalentRewardPanel Esc handler must not close the panel')
    assert.equal(flowEvents.length, 0, 'RlwTalentRewardPanel Esc handler must not navigate away')

    await campPanel.close()

    // Case 2: Completed phase -> RlwRunSummaryPanel opened exactly once with isLeaderboardEligible preserved
    resetEvents()
    await provider.updateOnMsgRlwGetCampaignInfo({ getRlwCampaignId: () => 1, getCampaignInfo: () => null })
    await provider.updateOnMsgRlwGetAllMapTimestampArray({ getRlwCampaignId: () => 1, getInfoArray: () => [] })
    setServerSaveForPoll(wsPending, null)
    await provider.updateOnMsgRlwWorldSaveUpdated(wsPending)
    await campPanel.open()
    await confirmPanel.open()
    assert.ok(confirmPanel._getIsOpened(), 'RlwPostBattleConfirmPanel must remain open before confirm')
    resetEvents()

    const wsCompleted = proto.WorldSave.fromJson({
      rlwCampaignId: 1,
      configVersion: 'D0000000',
      phase: internal.RogueLike_Constants.RunPhase.Completed,
      timestamp: 402,
      coId: 10001,
      lockedCoEnergyTypeId: 1,
      currentLevelId: 2,
    })
    rpcResponders.set('MsgRlwConfirmLevelClear', () => ({
      ok: true,
      data: MsgRlwConfirmLevelClearS.fromJson({
        errorCode: 0,
        worldSave: wsCompleted.toJson(),
        isLeaderboardEligible: false,
      }),
    }))
    await internal.RogueLike_Mains_Gateway.reqRlwConfirmLevelClear()
    await new Promise(resolve => setTimeout(resolve, 0))

    const summaryOpens = openedPanels.filter(p => p.panel === 'RlwRunSummaryPanel')
    assert.equal(summaryOpens.length, 1, 'RlwRunSummaryPanel must be opened exactly once after final level clear')
    assert.equal(summaryOpens[0].data.isLeaderboardEligible, false)
    assert.equal(
      flowEvents.filter(e => e === 'gotoRlwCampaignListPanel').length,
      1,
      'gotoRlwCampaignListPanel must be called once so RlwCampaignListPanel stays beneath RlwRunSummaryPanel',
    )

    await campPanel.close()
  } finally {
    internal.Notifications_Dispatcher.addEventListeners = origAddListeners
    internal.Notifications_Dispatcher.dispatch = origDispatch
  }
})

test('RlwTalentRewardPanel and RlwPostBattleConfirmPanel use Hud0, gotoRlwCampPanel preserves RlwCampPanel, and RlwTalentRewardPanel intercepts Esc', () => {
  const dictSrc = readFileSync(new URL('../src/gamePanels/Dict.ts', import.meta.url), 'utf8')
  const gameFlowSrc = readFileSync(new URL('../src/helpers/GameFlow.ts', import.meta.url), 'utf8')
  const sceneSyncSrc = readFileSync(new URL('../src/uiBridges/LegacyScenePanelSync.ts', import.meta.url), 'utf8')
  const rewardSrc = readFileSync(new URL('../src/rogueLike/views/RlwTalentRewardPanel.ts', import.meta.url), 'utf8')

  const rewardMatch = dictSrc.match(/RlwTalentRewardPanel\s*:\s*\{[\s\S]*?\}/)
  assert.ok(rewardMatch, 'RlwTalentRewardPanel entry must exist in Dict.ts')
  assert.ok(
    rewardMatch[0].includes('Graphics_Constants.DisplayLayerId.Hud0'),
    'RlwTalentRewardPanel must use DisplayLayerId.Hud0',
  )

  const confirmMatch = dictSrc.match(/RlwPostBattleConfirmPanel\s*:\s*\{[\s\S]*?\}/)
  assert.ok(confirmMatch, 'RlwPostBattleConfirmPanel entry must exist in Dict.ts')
  assert.ok(
    confirmMatch[0].includes('Graphics_Constants.DisplayLayerId.Hud0'),
    'RlwPostBattleConfirmPanel must use DisplayLayerId.Hud0',
  )

  const gotoCampMatch = gameFlowSrc.match(/export function gotoRlwCampPanel\(\): void \{[\s\S]*?\}/)
  assert.ok(gotoCampMatch, 'gotoRlwCampPanel must exist in GameFlow.ts')
  assert.ok(
    gotoCampMatch[0].includes('"RlwCamp"'),
    'gotoRlwCampPanel must transition NavigationStore to "RlwCamp"',
  )

  const campCaseMatch = sceneSyncSrc.match(/case "RlwCamp": \{[\s\S]*?\}/)
  assert.ok(campCaseMatch, 'case "RlwCamp" must exist in LegacyScenePanelSync.ts')
  assert.ok(
    campCaseMatch[0].includes('_syncLobbyCommonChromeScene(dict.RlwCampPanel, void 0)'),
    'LegacyScenePanelSync must sync RlwCampPanel via _syncLobbyCommonChromeScene',
  )
  assert.ok(
    sceneSyncSrc.includes('function _syncLobbyCommonChromeScene<T>')
      && /dict\.LobbyTopRightPanel,\r?\n\s*targetPanel,/.test(sceneSyncSrc),
    '_syncLobbyCommonChromeScene must keep targetPanel in closeAllPanelsExcept',
  )

  assert.ok(
    rewardSrc.includes('this._enableKeyEscapeToClosePanel('),
    'RlwTalentRewardPanel must register _enableKeyEscapeToClosePanel to intercept Escape',
  )
  assert.ok(
    gameFlowSrc.includes('AppSessions_NavigationStore.resetStack(')
      && gameFlowSrc.includes('AppSessions_NavigationStore.buildCanonicalStack(route)'),
    '_enterLobbySubScene must route through AppSessions_NavigationStore.resetStack(buildCanonicalStack(route))',
  )
  assert.ok(
    gameFlowSrc.includes('AppSessions_ActiveWarStore.clearActiveWar()'),
    '_unloadAllWars must clear AppSessions_ActiveWarStore',
  )
})

test('RlwRunSummaryPanel keeps RlwCampaignListPanel open on review and handles Esc/Back cleanly', () => {
  const gameFlowSrc = readFileSync(new URL('../src/helpers/GameFlow.ts', import.meta.url), 'utf8')
  const sceneSyncSrc = readFileSync(new URL('../src/uiBridges/LegacyScenePanelSync.ts', import.meta.url), 'utf8')
  const campaignListSrc = readFileSync(new URL('../src/rogueLike/views/RlwCampaignListPanel.ts', import.meta.url), 'utf8')

  const gotoCampaignListMatch = gameFlowSrc.match(/export function gotoRlwCampaignListPanel\(\): void \{[\s\S]*?\}/)
  assert.ok(gotoCampaignListMatch, 'gotoRlwCampaignListPanel must exist in GameFlow.ts')
  assert.ok(
    gotoCampaignListMatch[0].includes('"RlwCampaignList"'),
    'gotoRlwCampaignListPanel must transition NavigationStore to "RlwCampaignList"',
  )

  const campaignListCaseMatch = sceneSyncSrc.match(/case "RlwCampaignList": \{[\s\S]*?\}/)
  assert.ok(campaignListCaseMatch, 'case "RlwCampaignList" must exist in LegacyScenePanelSync.ts')
  assert.ok(
    campaignListCaseMatch[0].includes('_syncLobbyCommonChromeScene(dict.RlwCampaignListPanel, void 0)'),
    'LegacyScenePanelSync must sync RlwCampaignListPanel via _syncLobbyCommonChromeScene',
  )

  const onReviewMatch = campaignListSrc.match(/private _onTouchedBtnReview\(\): void \{[\s\S]*?\n    \}/)
  assert.ok(onReviewMatch, '_onTouchedBtnReview must exist in RlwCampaignListPanel.ts')
  assert.ok(
    !onReviewMatch[0].includes('this.closePanel()'),
    '_onTouchedBtnReview must not close RlwCampaignListPanel',
  )
  assert.ok(
    onReviewMatch[0].includes('RlwRunSummaryPanel'),
    '_onTouchedBtnReview must open RlwRunSummaryPanel directly',
  )
})

test('RlwRunSummaryPanel acts as read-only popup using default Esc/mask/back close without flow navigation', async () => {
  const { internal, proto, closedPanels, runningPanels, flowEvents, resetEvents } = await runtime

  const noop = () => {}
  class MockUiPanel {
    constructor() { this._panelConfig = null }
    setPanelConfig(cfg) { this._panelConfig = cfg }
    getPanelConfig() { return this._panelConfig }
    _setUiListenerArray(list) { this._uiListeners = list }
    _setNotifyListenerArray() {}
    _setIsTouchMaskEnabled() {}
    _setIsCloseOnTouchedMask() { this._closeOnTouchedMask = true }
    _enableDefaultOpenAndCloseAnimation() {}
    _enableKeyEscapeToClosePanel(cb) {
      this._escapeEnabled = true
      this._escapeCallback = cb
    }
    closePanel() { internal.GamePanels_Manager.closePanel(this.getPanelConfig()) }
    async _onClosed() {}
  }
  class MockUiListItemRenderer {}

  Object.assign(internal, {
    Ui_Components_UiListItemRenderer: { UiListItemRenderer: MockUiListItemRenderer },
    Ui_Components_UiPanel: { UiPanel: MockUiPanel },
  })

  const src = readFileSync(new URL('../src/rogueLike/views/RlwRunSummaryPanel.ts', import.meta.url), 'utf8')
  assert.ok(!src.includes('Helpers_GameFlow'), 'RlwRunSummaryPanel must not import or use Helpers_GameFlow')
  assert.ok(!src.includes('gotoRlwCampaignListPanel'), 'RlwRunSummaryPanel must not navigate with gotoRlwCampaignListPanel')

  const compiled = ts.transpileModule(
    src,
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const context = {
    exports: {},
    require(specifier) {
      if (/\/internal(?:Legacy)?(?:\.ts)?$/.test(specifier)) return internal
      assert.match(specifier, /\/proto\//)
      return proto
    },
  }
  vm.runInNewContext(compiled, context)

  const summaryPanel = new context.exports.Panel()
  summaryPanel.setPanelConfig('RlwRunSummaryPanel')
  summaryPanel._btnBack = { id: 'btnBack' }
  summaryPanel._btnLeaderboard = { id: 'btnLeaderboard' }
  summaryPanel._listTalent = { setItemRendererClass: noop }
  summaryPanel._listLevel = { setItemRendererClass: noop }
  summaryPanel.updateOnLoadedSkin()

  assert.equal(summaryPanel._escapeEnabled, true, 'RlwRunSummaryPanel must enable Esc close')
  assert.equal(summaryPanel._escapeCallback, undefined, 'RlwRunSummaryPanel must use default UiPanel Esc handler')
  assert.equal(summaryPanel._closeOnTouchedMask, true, 'RlwRunSummaryPanel must enable close on touched mask')

  const backListener = summaryPanel._uiListeners.find(v => v.ui === summaryPanel._btnBack)
  assert.ok(backListener, 'RlwRunSummaryPanel must register _btnBack listener')
  assert.equal(backListener.callback, summaryPanel.closePanel, '_btnBack must call closePanel directly')

  resetEvents()
  runningPanels.clear()
  runningPanels.add('RlwRunSummaryPanel')
  backListener.callback.call(summaryPanel)
  assert.ok(closedPanels.includes('RlwRunSummaryPanel'))
  assert.equal(flowEvents.length, 0, 'Closing RlwRunSummaryPanel must not trigger flow navigation')
})

test('RlwCampPanel only exposes configured stage difficulties and sends selected available difficulty', async () => {
  const { internal, proto, sentMessages } = await runtime
  const provider = internal.RogueLike_Mains_Provider

  const noop = () => {}
  const makeTrackedBtn = () => ({
    visible: true,
    color: 0,
    alpha: 1,
    setLangText: noop,
    setText: noop,
    setTextColor(c) { this.color = c },
    setAlpha(a) { this.alpha = a },
    setIsVisible(v) { this.visible = v },
    setIsTouchEnabled: noop,
  })
  const layoutItems = []
  let arrangeCount = 0
  const makeUiStub = () => ({
    setLangText: noop,
    setText: noop,
    setTextColor: noop,
    setAlpha: noop,
    setIsVisible: noop,
    setIsTouchEnabled: noop,
    loadSource: noop,
    clearMap: noop,
    showMapByMapData: noop,
    setItemRendererClass: noop,
    addItem: noop,
    arrangeItems: noop,
    bindData: async () => {},
    removeAllItems: async () => {},
  })

  class MockUiPanel {
    constructor() {
      this._isOpened = false
      this._notifyListeners = []
      this._panelConfig = null
    }
    setPanelConfig(cfg) { this._panelConfig = cfg }
    getPanelConfig() { return this._panelConfig }
    _setUiListenerArray() {}
    _setNotifyListenerArray(arr) { this._notifyListeners = arr }
    _setIsTouchMaskEnabled() {}
    _enableDefaultOpenAndCloseAnimation() {}
    _enableKeyEscapeToClosePanel() {}
    _getIsOpened() { return this._isOpened }
    open() {
      this._isOpened = true
      return this._doApplyOpenData()
    }
    async _doApplyOpenData() {}
    async _onClosed() {}
    closePanel() { this.close() }
    async close() {
      await this._onClosed()
      this._isOpened = false
    }
  }
  class MockUiListItemRenderer {}

  const mapRawData = proto.MapRawData.fromJson({
    playersCountUnneutral: 2,
    mapNameArray: [{ languageType: 1, text: 'Two Diff Level' }],
    templateWarRuleArray: [
      {
        ruleId: 0,
        ruleNameArray: [{ languageType: 1, text: 'Rule 0' }],
        warRuleCommonData: {
          hasFogByDefault: false,
          defaultWeatherType: 1,
          playerRuleList: [
            { playerIndex: 1, teamIndex: 1 },
            { playerIndex: 2, teamIndex: 2, rlwAiCoId: 10002 },
          ],
        },
        taskObjectiveIdArray: [],
      },
      {
        ruleId: 1,
        ruleNameArray: [{ languageType: 1, text: 'Rule 1' }],
        warRuleCommonData: {
          hasFogByDefault: false,
          defaultWeatherType: 1,
          playerRuleList: [
            { playerIndex: 1, teamIndex: 1 },
            { playerIndex: 2, teamIndex: 2, rlwAiCoId: 10002 },
          ],
        },
        taskObjectiveIdArray: [],
      },
    ],
    rogueLikeMapData: {
      rlwCampaignId: 1,
      levelId: 1,
      revision: 1,
      difficultyRuleArray: [
        { difficultyId: 3, templateWarRuleId: 0, standardTurns: 9, standardOperationsCount: 40, scoreMultiplierPct: 150, guaranteedScore: 2000, rewardRarityWeightMultipliers: [60, 55, 25], shopRarityWeightMultipliers: [60, 55, 25] },
        { difficultyId: 4, templateWarRuleId: 1, standardTurns: 7, standardOperationsCount: 30, scoreMultiplierPct: 200, guaranteedScore: 3000, rewardRarityWeightMultipliers: [40, 60, 40], shopRarityWeightMultipliers: [40, 60, 40] },
      ],
    },
  })

  const origGetLevelMapRawData = provider.getLevelMapRawData
  const origGetCampaignInfo = provider.getCampaignInfo
  const origGetUserSave = provider.getUserSave
  Object.assign(internal, {
    FloatText: { showLang: noop },
    GameConfigs_Provider: {
      getGameConfig: async () => ({
        getCoBasicCfg: () => ({ getName: () => 'TestCO' }),
        getRogueLikeTalentCfg: () => null,
        getRogueLikeGlobalCfg: () => ({}),
        getDefaultWeatherType: () => 1,
      }),
      getLatestGameConfig: async () => ({
        getCoBasicCfg: () => ({ getName: () => 'TestCO' }),
        getRogueLikeTalentCfg: () => null,
        getRogueLikeGlobalCfg: () => ({}),
        getDefaultWeatherType: () => 1,
      }),
    },
    Helpers_ImageSource: { getCoHead: () => '', getCoHeadFrame: () => '' },
    Lang_Constants: { UndefinedError: 'ERR' },
    Sounds_Constants: { ShortSfxCode: { ButtonCancel01: 1, ButtonNeutral01: 2 } },
    Sounds_SoundPlayer: { playShortSfx: noop },
    TaskObjectives_Utils: { trimAndClone: () => null },
    Ui_Components_UiListItemRenderer: { UiListItemRenderer: MockUiListItemRenderer },
    Ui_Components_UiPanel: { UiPanel: MockUiPanel },
    WarRules_Utils_CommonData: { getPlayerRule: () => ({ getTeamIndex: () => 1, getRlwAiCoId: () => null }) },
  })
  internal.Lang_Utils.getLanguageText = () => 'TestMap'
  internal.Lang_Utils.getCoEnergyTypeName = () => 'Normal'
  internal.Lang_Utils.getWeatherName = () => 'Clear'
  internal.Lang_Utils.getTextForYesOrNo = v => (v ? 'Yes' : 'No')
  internal.Lang_Utils.getPlayerForceName = i => `P${i}`
  internal.Lang_Utils.getPlayerTeamName = i => `T${i}`
  internal.RogueLike_Utils.createDefaultSkinIdArray = (n) => Array.from({ length: n }, (_, i) => i + 1)

  const wsReady = proto.WorldSave.fromJson({
    rlwCampaignId: 1,
    configVersion: 'D0000000',
    phase: internal.RogueLike_Constants.RunPhase.LevelReady,
    timestamp: 500,
    coId: 10001,
    lockedCoEnergyTypeId: 1,
    currentLevelId: 1,
    currentDifficultyId: 0,
  })
  provider.getUserSave = async () => ({ worldSave: wsReady, warSave: null })
  provider.getCampaignInfo = async () => ({
    getNameArray: () => [],
    getEnabledLevelIdArray: () => [1],
  })
  provider.getLevelMapRawData = async () => mapRawData

  const compiled = ts.transpileModule(
    readFileSync(new URL('../src/rogueLike/views/RlwCampPanel.ts', import.meta.url), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const context = {
    exports: {},
    require(specifier) {
      if (/\/internal(?:Legacy)?(?:\.ts)?$/.test(specifier)) return internal
      assert.match(specifier, /\/proto\//)
      return proto
    },
  }
  vm.runInNewContext(compiled, context)
  const campPanel = new context.exports.Panel()
  campPanel.setPanelConfig('RlwCampPanel')
  for (const key of [
    '_btnBack', '_groupNavigator', '_labelSinglePlayer', '_labelRogueLike', '_labelCamp', '_btnAllTalents',
    '_labelProgress', '_groupCo', '_imgCoHead', '_labelCoName', '_labelCoEnergyType',
    '_labelGold', '_labelTotalScore', '_btnAbandonRun', '_groupTalent', '_labelOwnedTitle', '_labelBonusSummary',
    '_labelNoOwned', '_listOwnedTalent', '_btnToggleOwnedListMode', '_listOwnedTalentBrief',
    '_groupMain', '_labelRightTitle', '_btnToggleRightMode', '_groupShop',
    '_labelNoShopItems', '_listShopTalent', '_listUnitAltTalent', '_groupShopActions', '_btnReroll', '_btnToggleUnitAltShop', '_groupNextLevel', '_listStageLevel', '_groupLevelDetail', '_zoomMap',
    '_labelLevelName', '_labelRuleMetrics', '_labelLevelIntel', '_labelForcesTitle', '_listForce',
    '_groupBattleActions', '_btnStartLevel', '_btnLoadWarSave', '_btnRestartLevel',
  ]) {
    campPanel[key] = makeUiStub()
  }
  campPanel._btnDiff1 = makeTrackedBtn()
  campPanel._btnDiff2 = makeTrackedBtn()
  campPanel._btnDiff3 = makeTrackedBtn()
  campPanel._btnDiff4 = makeTrackedBtn()
  campPanel._groupDifficultyButtons = {
    removeAllItems: () => { layoutItems.length = 0 },
    addItem: (item) => { layoutItems.push(item) },
    arrangeItems: () => { ++arrangeCount },
  }

  try {
    campPanel.updateOnLoadedSkin()
    await campPanel.open()

    assert.equal(campPanel._btnDiff1.visible, false)
    assert.equal(campPanel._btnDiff2.visible, false)
    assert.equal(campPanel._btnDiff3.visible, true)
    assert.equal(campPanel._btnDiff4.visible, true)
    assert.deepEqual(layoutItems, [campPanel._btnDiff3, campPanel._btnDiff4])
    assert.ok(arrangeCount >= 1)
    assert.equal(campPanel._selectedDifficultyId, 3)

    // Selecting an unavailable difficulty is ignored
    campPanel._selectDifficulty(1)
    assert.equal(campPanel._selectedDifficultyId, 3)

    // Starting level sends Hard (3), then selecting Nightmare (4) sends 4
    sentMessages.length = 0
    campPanel._onTouchedBtnStartLevel()
    assert.equal(sentMessages.at(-1).MsgRlwStartLevel.c.difficultyId, 3)

    campPanel._selectDifficulty(4)
    assert.equal(campPanel._selectedDifficultyId, 4)
    campPanel._onTouchedBtnStartLevel()
    assert.equal(sentMessages.at(-1).MsgRlwStartLevel.c.difficultyId, 4)

    await campPanel.close()
  } finally {
    provider.getLevelMapRawData = origGetLevelMapRawData
    provider.getCampaignInfo = origGetCampaignInfo
    provider.getUserSave = origGetUserSave
  }
})

test('RlwCampPanel defaults to detailed owned-talent list and toggles brief list via _btnToggleOwnedListMode', async () => {
  const { internal, proto } = await runtime
  const provider = internal.RogueLike_Mains_Provider

  const noop = () => {}
  const makeTrackedBtn = () => ({
    visible: null,
    langText: null,
    text: null,
    alpha: 1,
    setLangText(t) { this.langText = t },
    setText(t) { this.text = t },
    setTextColor: noop,
    setAlpha(a) { this.alpha = a },
    setIsVisible(v) { this.visible = v },
    setIsTouchEnabled: noop,
  })
  const makeTrackedList = () => ({
    visible: null,
    rendererClass: null,
    boundData: null,
    removeAllCalls: 0,
    setItemRendererClass(cls) { this.rendererClass = cls },
    setIsVisible(v) { this.visible = v },
    async bindData(data) { this.boundData = data },
    async removeAllItems() {
      ++this.removeAllCalls
      this.boundData = []
    },
  })
  const makeTrackedLabel = () => ({
    visible: null,
    text: null,
    color: null,
    langText: null,
    setLangText(t) { this.langText = t },
    setText(t) { this.text = t },
    setTextColor(c) { this.color = c },
    setIsVisible(v) { this.visible = v },
  })
  const makeUiStub = () => ({
    setLangText: noop,
    setText: noop,
    setTextColor: noop,
    setAlpha: noop,
    setIsVisible: noop,
    setIsTouchEnabled: noop,
    loadSource: noop,
    clearMap: noop,
    showMapByMapData: noop,
    setItemRendererClass: noop,
    addItem: noop,
    arrangeItems: noop,
    bindData: async () => {},
    removeAllItems: async () => {},
  })

  class MockUiPanel {
    constructor() {
      this._isOpened = false
      this._notifyListeners = []
      this._uiListeners = []
      this._panelConfig = null
    }
    setPanelConfig(cfg) { this._panelConfig = cfg }
    getPanelConfig() { return this._panelConfig }
    _setUiListenerArray(arr) { this._uiListeners = arr }
    _setNotifyListenerArray(arr) { this._notifyListeners = arr }
    _setIsTouchMaskEnabled() {}
    _enableDefaultOpenAndCloseAnimation() {}
    _enableKeyEscapeToClosePanel() {}
    _getIsOpened() { return this._isOpened }
    open() {
      this._isOpened = true
      return this._doApplyOpenData()
    }
    async _doApplyOpenData() {}
    async _onClosed() {}
    closePanel() { this.close() }
    async close() {
      await this._onClosed()
      this._isOpened = false
    }
  }
  class MockUiListItemRenderer {
    constructor() { this._openData = null }
    setOpenData(d) { this._openData = d }
    getOpenData() { return this._openData }
    _doApplyOpenData() {}
  }

  const talentCfg = {
    getTalentId: () => 11,
    getRarity: () => internal.RogueLike_Constants.RarityId.Rare,
    getMaxStackCount: () => 3,
    getNameTextId: () => 1001,
    getDescTextId: () => 1002,
    getIsEnabled: () => true,
    getSellPrice: () => 50,
    getCoEnergyTypeId: () => 0,
    getConMinCoZoneRadius: () => null,
    getConMaxCoZoneRadius: () => null,
  }
  const fakeGameConfig = {
    getCoBasicCfg: () => ({ getName: () => 'TestCO' }),
    getRogueLikeTalentCfg: id => (id === 11 ? talentCfg : null),
    getRogueLikeGlobalCfg: () => ({ getRerollBasePrice: () => 100, getRerollPriceIncrement: () => 50 }),
    getDefaultWeatherType: () => 1,
    getTextArray: id => (id === 1001 ? ['Test Talent'] : ['Test Desc']),
  }

  const origGetLevelMapRawData = provider.getLevelMapRawData
  const origGetCampaignInfo = provider.getCampaignInfo
  const origGetUserSave = provider.getUserSave
  Object.assign(internal, {
    FloatText: { showLang: noop },
    GameConfigs_Provider: {
      getGameConfig: async () => fakeGameConfig,
      getLatestGameConfig: async () => fakeGameConfig,
    },
    Helpers_ImageSource: { getCoHead: () => '', getCoHeadFrame: () => '' },
    Lang_Constants: { UndefinedError: 'ERR' },
    Sounds_Constants: { ShortSfxCode: { ButtonCancel01: 1, ButtonNeutral01: 2 } },
    Sounds_SoundPlayer: { playShortSfx: noop },
    TaskObjectives_Utils: { trimAndClone: () => null },
    Ui_Components_UiListItemRenderer: { UiListItemRenderer: MockUiListItemRenderer },
    Ui_Components_UiPanel: { UiPanel: MockUiPanel },
    WarRules_Utils_CommonData: { getPlayerRule: () => ({ getTeamIndex: () => 1, getRlwAiCoId: () => null }) },
  })
  internal.Lang_TextType.TextType.B1186 = 'B1186'
  internal.Lang_TextType.TextType.B1187 = 'B1187'
  internal.Lang_TextType.TextType.RlwOwnedTalents = 'RlwOwnedTalents'
  internal.Lang_TextType.TextType.RlwGold = 'RlwGold'
  internal.Lang_TextType.TextType.B1114 = 'B1114'
  internal.Lang_TextType.TextType.RlwLevel = 'RlwLevel'
  internal.Lang_TextType.TextType.RlwTalentShop = 'RlwTalentShop'
  internal.Lang_TextType.TextType.RlwStartLevel = 'RlwStartLevel'
  internal.Lang_TextType.TextType.RlwLoadWarSave = 'RlwLoadWarSave'
  internal.Lang_TextType.TextType.RlwRestartLevel = 'RlwRestartLevel'
  internal.Lang_TextType.TextType.RlwAbandonRun = 'RlwAbandonRun'
  internal.Lang_TextType.TextType.RlwForceColors = 'RlwForceColors'
  internal.Lang_TextType.TextType.RlwDifficultyEasy = 'RlwDifficultyEasy'
  internal.Lang_TextType.TextType.RlwDifficultyNormal = 'RlwDifficultyNormal'
  internal.Lang_TextType.TextType.RlwDifficultyHard = 'RlwDifficultyHard'
  internal.Lang_TextType.TextType.RlwDifficultyNightmare = 'RlwDifficultyNightmare'
  internal.Lang_Utils.getLanguageText = () => 'TestMap'
  internal.Lang_Utils.getCurrentLanguageType = () => 1
  internal.RogueLike_Utils.getTalentName = () => 'Test Talent'
  internal.RogueLike_Utils.getTalentDesc = () => 'Test Desc'
  internal.RogueLike_Utils.formatOwnedTalentCountText = (count, max) => `Owned x ${count}/${max}`
  internal.RogueLike_Utils.getRarityColor = () => 0x4FC3F7
  internal.RogueLike_Utils.checkIsCoCompatibleWithTalent = () => true
  internal.RogueLike_Utils.createDefaultSkinIdArray = n => Array.from({ length: n }, (_, i) => i + 1)

  const wsWithTalents = proto.WorldSave.fromJson({
    rlwCampaignId: 1,
    configVersion: 'D0000000',
    phase: internal.RogueLike_Constants.RunPhase.LevelReady,
    timestamp: 600,
    coId: 10001,
    lockedCoEnergyTypeId: 1,
    currentLevelId: 1,
    currentDifficultyId: 0,
    ownedTalentArray: [{ talentId: 11, count: 2 }],
  })
  provider.getUserSave = async () => ({ worldSave: wsWithTalents, warSave: null })
  provider.getCampaignInfo = async () => ({
    getNameArray: () => [],
    getEnabledLevelIdArray: () => [1],
  })
  provider.getLevelMapRawData = async () => null

  const compiled = ts.transpileModule(
    readFileSync(new URL('../src/rogueLike/views/RlwCampPanel.ts', import.meta.url), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const context = {
    exports: {},
    require(specifier) {
      if (/\/internal(?:Legacy)?(?:\.ts)?$/.test(specifier)) return internal
      assert.match(specifier, /\/proto\//)
      return proto
    },
  }
  vm.runInNewContext(compiled, context)
  const campPanel = new context.exports.Panel()
  campPanel.setPanelConfig('RlwCampPanel')
  for (const key of [
    '_btnBack', '_groupNavigator', '_labelSinglePlayer', '_labelRogueLike', '_labelCamp', '_btnAllTalents',
    '_labelProgress', '_groupCo', '_imgCoHead', '_labelCoName', '_labelGold', '_labelTotalScore',
    '_btnAbandonRun', '_groupTalent', '_labelOwnedTitle', '_labelNoOwned', '_groupMain', '_labelRightTitle', '_btnToggleRightMode',
    '_groupShop', '_labelNoShopItems', '_listShopTalent', '_listUnitAltTalent', '_groupShopActions', '_btnReroll', '_btnToggleUnitAltShop', '_groupNextLevel', '_listStageLevel', '_groupLevelDetail', '_zoomMap',
    '_labelLevelName', '_groupDifficultyButtons', '_btnDiff1', '_btnDiff2', '_btnDiff3', '_btnDiff4',
    '_labelRuleMetrics', '_labelLevelIntel', '_labelForcesTitle', '_listForce', '_groupBattleActions',
    '_btnStartLevel', '_btnLoadWarSave', '_btnRestartLevel',
  ]) {
    campPanel[key] = makeUiStub()
  }
  campPanel._btnToggleOwnedListMode = makeTrackedBtn()
  campPanel._listOwnedTalent = makeTrackedList()
  campPanel._listOwnedTalentBrief = makeTrackedList()

  try {
    campPanel.updateOnLoadedSkin()
    const toggleListener = campPanel._uiListeners.find(v => v.ui === campPanel._btnToggleOwnedListMode)
    assert.ok(toggleListener, '_btnToggleOwnedListMode click listener must be registered')
    assert.ok(campPanel._listOwnedTalentBrief.rendererClass, 'Brief renderer class must be registered')

    // Default on open: detailed list
    await campPanel.open()
    assert.equal(campPanel._listOwnedTalent.visible, true)
    assert.equal(campPanel._listOwnedTalentBrief.visible, false)
    assert.equal(campPanel._listOwnedTalent.boundData.length, 1)
    assert.equal(campPanel._listOwnedTalentBrief.boundData.length, 0)
    assert.equal(campPanel._btnToggleOwnedListMode.langText, 'B1186')

    // Toggle to brief list
    await campPanel._onTouchedBtnToggleOwnedListMode()
    assert.equal(campPanel._listOwnedTalent.visible, false)
    assert.equal(campPanel._listOwnedTalentBrief.visible, true)
    assert.equal(campPanel._listOwnedTalent.boundData.length, 0)
    assert.equal(campPanel._listOwnedTalentBrief.boundData.length, 1)
    assert.equal(campPanel._btnToggleOwnedListMode.langText, 'B1187')
    assert.deepEqual(Object.keys(campPanel._listOwnedTalentBrief.boundData[0]).sort(), ['count', 'gameConfig', 'talentId'])

    // Verify brief renderer populates only name + count without desc/buy/sell
    const BriefRendererCls = campPanel._listOwnedTalentBrief.rendererClass
    const briefRenderer = new BriefRendererCls()
    briefRenderer._labelName = makeTrackedLabel()
    briefRenderer._labelOwnedCount = makeTrackedLabel()
    briefRenderer.setOpenData(campPanel._listOwnedTalentBrief.boundData[0])
    briefRenderer._doApplyOpenData()
    assert.equal(briefRenderer._labelName.text, 'Test Talent')
    assert.equal(briefRenderer._labelName.color, 0x4FC3F7)
    assert.equal(briefRenderer._labelOwnedCount.text, 'x 2/3')

    // Toggle back to detailed list
    await campPanel._onTouchedBtnToggleOwnedListMode()
    assert.equal(campPanel._listOwnedTalent.visible, true)
    assert.equal(campPanel._listOwnedTalentBrief.visible, false)
    assert.equal(campPanel._listOwnedTalent.boundData.length, 1)
    assert.equal(campPanel._btnToggleOwnedListMode.langText, 'B1186')

    // Switch back to brief, then close & reopen -> resets to detailed list
    await campPanel._onTouchedBtnToggleOwnedListMode()
    assert.equal(campPanel._listOwnedTalentBrief.visible, true)
    await campPanel.close()
    await campPanel.open()
    assert.equal(campPanel._listOwnedTalent.visible, true)
    assert.equal(campPanel._listOwnedTalentBrief.visible, false)
    assert.equal(campPanel._btnToggleOwnedListMode.langText, 'B1186')

    await campPanel.close()
  } finally {
    provider.getLevelMapRawData = origGetLevelMapRawData
    provider.getCampaignInfo = origGetCampaignInfo
    provider.getUserSave = origGetUserSave
  }
})

test('RlwTalentRewardPanel opens RlwOwnedTalentListPanel with owned talents and RlwOwnedTalentListPanel renders read-only talent items', async () => {
  const { internal, proto, openedPanels, closedPanels, resetEvents } = await runtime
  const provider = internal.RogueLike_Mains_Provider

  const dictSrc = readFileSync(new URL('../src/gamePanels/Dict.ts', import.meta.url), 'utf8')
  const ownedDictMatch = dictSrc.match(/RlwOwnedTalentListPanel\s*:\s*\{[\s\S]*?\}/)
  assert.ok(ownedDictMatch, 'RlwOwnedTalentListPanel entry must exist in Dict.ts')
  assert.ok(
    ownedDictMatch[0].includes('Graphics_Constants.DisplayLayerId.Hud0'),
    'RlwOwnedTalentListPanel must use DisplayLayerId.Hud0',
  )

  const noop = () => {}
  const makeTrackedBtn = () => ({
    langText: null,
    setLangText(t) { this.langText = t },
    setText: noop,
    setIsVisible: noop,
  })
  const makeTrackedLabel = () => ({
    visible: null,
    text: null,
    color: null,
    langText: null,
    setLangText(t) { this.langText = t },
    setText(t) { this.text = t },
    setTextColor(c) { this.color = c },
    setIsVisible(v) { this.visible = v },
  })
  const makeTrackedList = () => ({
    visible: null,
    rendererClass: null,
    boundData: null,
    removeAllCalls: 0,
    setItemRendererClass(cls) { this.rendererClass = cls },
    setIsVisible(v) { this.visible = v },
    async bindData(data) { this.boundData = data },
    async removeAllItems() {
      ++this.removeAllCalls
      this.boundData = []
    },
  })
  const makeTrackedContainer = () => ({
    visible: null,
    setIsVisible(v) { this.visible = v },
    arrangeItems: noop,
  })

  class MockUiPanel {
    constructor() {
      this._isOpened = false
      this._notifyListeners = []
      this._uiListeners = []
      this._panelConfig = null
      this._openData = null
      this._closeOnTouchedMask = false
      this._escapeEnabled = false
      this._escapeCallback = undefined
    }
    setPanelConfig(cfg) { this._panelConfig = cfg }
    getPanelConfig() { return this._panelConfig }
    setOpenData(d) { this._openData = d }
    getOpenData() { return this._openData }
    _setUiListenerArray(arr) { this._uiListeners = arr }
    _setNotifyListenerArray(arr) { this._notifyListeners = arr }
    _setIsTouchMaskEnabled() {}
    _setIsCloseOnTouchedMask() { this._closeOnTouchedMask = true }
    _enableDefaultOpenAndCloseAnimation() {}
    _enableKeyEscapeToClosePanel(cb) {
      this._escapeEnabled = true
      this._escapeCallback = cb
    }
    _getIsOpened() { return this._isOpened }
    open() {
      this._isOpened = true
      return this._doApplyOpenData()
    }
    async _doApplyOpenData() {}
    async _onClosed() {}
    closePanel() {
      internal.GamePanels_Manager.closePanel(this.getPanelConfig())
      this.close()
    }
    async close() {
      await this._onClosed()
      this._isOpened = false
    }
  }
  class MockUiListItemRenderer {
    constructor() { this._openData = null }
    setOpenData(d) { this._openData = d }
    getOpenData() { return this._openData }
    _doApplyOpenData() {}
  }

  const talentCfg = {
    getTalentId: () => 11,
    getRarity: () => internal.RogueLike_Constants.RarityId.Rare,
    getMaxStackCount: () => 3,
    getNameTextId: () => 1001,
    getDescTextId: () => 1002,
  }
  const fakeGameConfig = {
    getRogueLikeTalentCfg: id => (id === 11 ? talentCfg : null),
  }

  const origGetWorldSave = provider.getWorldSave
  const origGameConfigsProvider = internal.GameConfigs_Provider
  const origUiPanel = internal.Ui_Components_UiPanel
  const origUiListItemRenderer = internal.Ui_Components_UiListItemRenderer
  const origGetTalentName = internal.RogueLike_Utils.getTalentName
  const origGetTalentDesc = internal.RogueLike_Utils.getTalentDesc
  const origFormatTalentCountText = internal.RogueLike_Utils.formatTalentCountText
  const origGetRarityColor = internal.RogueLike_Utils.getRarityColor

  Object.assign(internal, {
    GameConfigs_Provider: {
      getGameConfig: async () => fakeGameConfig,
      getLatestGameConfig: async () => fakeGameConfig,
    },
    Ui_Components_UiPanel: { UiPanel: MockUiPanel },
    Ui_Components_UiListItemRenderer: { UiListItemRenderer: MockUiListItemRenderer },
  })
  internal.RogueLike_Utils.getTalentName = () => 'Test Talent'
  internal.RogueLike_Utils.getTalentDesc = () => 'Test Desc'
  internal.RogueLike_Utils.formatTalentCountText = (count, max) => (max > 0 ? `${count}/${max}` : `${count}`)
  internal.RogueLike_Utils.getRarityColor = () => 0x4FC3F7

  const loadPanel = filename => {
    const compiled = ts.transpileModule(
      readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const context = {
      exports: {},
      require(specifier) {
        if (/\/internal(?:Legacy)?(?:\.ts)?$/.test(specifier)) return internal
        assert.match(specifier, /\/proto\//)
        return proto
      },
    }
    vm.runInNewContext(compiled, context)
    return context.exports
  }

  try {
    const wsReward = proto.WorldSave.fromJson({
      rlwCampaignId: 1,
      configVersion: 'D0000000',
      phase: internal.RogueLike_Constants.RunPhase.PostBattleReward,
      timestamp: 700,
      gold: 150,
      coId: 10001,
      lockedCoEnergyTypeId: 1,
      currentLevelId: 2,
      ownedTalentArray: [
        { talentId: 11, count: 2 },
        { talentId: 12, count: 0 },
        { talentId: 999, count: 1 },
      ],
      postBattleTalentOfferArray: [11],
    })
    provider.getWorldSave = async () => wsReward

    const RlwTalentRewardPanelMod = loadPanel('rogueLike/views/RlwTalentRewardPanel')
    const rewardPanel = new RlwTalentRewardPanelMod.Panel()
    rewardPanel.setPanelConfig('RlwTalentRewardPanel')
    rewardPanel._imgMask = {}
    rewardPanel._group = {}
    rewardPanel._labelTitle = makeTrackedLabel()
    rewardPanel._labelStatus = makeTrackedLabel()
    rewardPanel._listOffer = makeTrackedList()
    rewardPanel._btnOwnedTalents = makeTrackedBtn()
    rewardPanel._btnSkip = makeTrackedBtn()
    rewardPanel.updateOnLoadedSkin()

    resetEvents()
    await rewardPanel.open()
    assert.equal(rewardPanel._btnOwnedTalents.langText, 'RlwOwnedTalents')

    const ownedBtnListener = rewardPanel._uiListeners.find(v => v.ui === rewardPanel._btnOwnedTalents)
    assert.ok(ownedBtnListener, '_btnOwnedTalents click listener must be registered')
    ownedBtnListener.callback.call(rewardPanel)

    assert.equal(openedPanels.length, 1)
    assert.equal(openedPanels[0].panel, 'RlwOwnedTalentListPanel')
    assert.equal(openedPanels[0].data.gameConfig, fakeGameConfig)
    assert.equal(openedPanels[0].data.ownedTalentArray.length, 3)

    const RlwOwnedTalentListPanelMod = loadPanel('rogueLike/views/RlwOwnedTalentListPanel')
    const ownedListPanel = new RlwOwnedTalentListPanelMod.Panel()
    ownedListPanel.setPanelConfig('RlwOwnedTalentListPanel')
    ownedListPanel._imgMask = {}
    ownedListPanel._group = {}
    ownedListPanel._labelTitle = makeTrackedLabel()
    ownedListPanel._groupPlayerSwitch = makeTrackedContainer()
    ownedListPanel._groupPlayer = makeTrackedContainer()
    ownedListPanel._labelPlayerName = makeTrackedLabel()
    ownedListPanel._labelPlayer = makeTrackedLabel()
    ownedListPanel._btnPreviousPlayer = makeTrackedBtn()
    ownedListPanel._btnNextPlayer = makeTrackedBtn()
    ownedListPanel._btnToggleOwnedListMode = makeTrackedBtn()
    ownedListPanel._btnAllTalents = makeTrackedBtn()
    ownedListPanel._btnClose = {}
    ownedListPanel._labelNoOwned = makeTrackedLabel()
    ownedListPanel._listOwnedTalent = makeTrackedList()
    ownedListPanel._listOwnedTalentBrief = makeTrackedList()
    ownedListPanel.updateOnLoadedSkin()

    assert.equal(ownedListPanel._escapeEnabled, true, 'RlwOwnedTalentListPanel must enable Esc close')
    assert.equal(ownedListPanel._escapeCallback, undefined, 'RlwOwnedTalentListPanel must use default Esc close')
    assert.equal(ownedListPanel._closeOnTouchedMask, true, 'RlwOwnedTalentListPanel must enable close on touched mask')
    assert.ok(ownedListPanel._listOwnedTalent.rendererClass, 'RlwOwnedTalentListPanel must register OwnedTalentRenderer')
    assert.ok(ownedListPanel._listOwnedTalentBrief.rendererClass, 'RlwOwnedTalentListPanel must register OwnedTalentBriefRenderer')

    ownedListPanel.setOpenData(openedPanels[0].data)
    await ownedListPanel.open()
    assert.equal(ownedListPanel._labelTitle.langText, 'RlwOwnedTalents')
    assert.equal(ownedListPanel._labelNoOwned.langText, 'None')
    assert.equal(ownedListPanel._labelNoOwned.visible, false)
    assert.equal(ownedListPanel._groupPlayerSwitch.visible, false)
    assert.equal(ownedListPanel._listOwnedTalentBrief.visible, true)
    assert.equal(ownedListPanel._listOwnedTalent.visible, false)
    assert.equal(ownedListPanel._listOwnedTalentBrief.boundData.length, 1)
    assert.equal(ownedListPanel._listOwnedTalentBrief.boundData[0].talentId, 11)
    assert.equal(ownedListPanel._listOwnedTalentBrief.boundData[0].count, 2)
    assert.equal(ownedListPanel._listOwnedTalentBrief.boundData[0].gameConfig, fakeGameConfig)

    const toggleListener = ownedListPanel._uiListeners.find(v => v.ui === ownedListPanel._btnToggleOwnedListMode)
    assert.ok(toggleListener, 'RlwOwnedTalentListPanel must register _btnToggleOwnedListMode listener')
    await toggleListener.callback.call(ownedListPanel)
    assert.equal(ownedListPanel._listOwnedTalent.visible, true)
    assert.equal(ownedListPanel._listOwnedTalentBrief.visible, false)
    assert.equal(ownedListPanel._listOwnedTalent.boundData.length, 1)

    const RendererCls = ownedListPanel._listOwnedTalent.rendererClass
    const renderer = new RendererCls()
    renderer._labelName = makeTrackedLabel()
    renderer._labelOwnedCount = makeTrackedLabel()
    renderer._labelDesc = makeTrackedLabel()
    renderer.setOpenData(ownedListPanel._listOwnedTalent.boundData[0])
    renderer._doApplyOpenData()
    assert.equal(renderer._labelName.text, 'Test Talent')
    assert.equal(renderer._labelName.color, 0x4FC3F7)
    assert.equal(renderer._labelOwnedCount.text, 'x 2/3')
    assert.equal(renderer._labelDesc.text, 'Test Desc')

    // Empty owned talents shows _labelNoOwned
    ownedListPanel.setOpenData({ gameConfig: fakeGameConfig, ownedTalentArray: [] })
    await ownedListPanel._doApplyOpenData()
    assert.equal(ownedListPanel._groupPlayerSwitch.visible, false)
    assert.equal(ownedListPanel._labelNoOwned.visible, true)
    assert.equal(ownedListPanel._listOwnedTalentBrief.boundData.length, 0)
    assert.equal(ownedListPanel._listOwnedTalent.boundData.length, 0)

    await ownedListPanel.close()
    assert.ok(ownedListPanel._listOwnedTalent.removeAllCalls >= 1)
    assert.ok(ownedListPanel._listOwnedTalentBrief.removeAllCalls >= 1)

    // Closing RlwTalentRewardPanel closes RlwOwnedTalentListPanel
    resetEvents()
    await rewardPanel.close()
    assert.ok(closedPanels.includes('RlwOwnedTalentListPanel'))
  } finally {
    provider.getWorldSave = origGetWorldSave
    internal.GameConfigs_Provider = origGameConfigsProvider
    internal.Ui_Components_UiPanel = origUiPanel
    internal.Ui_Components_UiListItemRenderer = origUiListItemRenderer
    internal.RogueLike_Utils.getTalentName = origGetTalentName
    internal.RogueLike_Utils.getTalentDesc = origGetTalentDesc
    internal.RogueLike_Utils.formatTalentCountText = origFormatTalentCountText
    internal.RogueLike_Utils.getRarityColor = origGetRarityColor
  }
})

test('RlwCampPanel enables shop before Level 1 clear, defaults to shop when initialGold > 0 and level when initialGold === 0', async () => {
  const { internal, proto } = await runtime
  const provider = internal.RogueLike_Mains_Provider

  const noop = () => {}
  const makeTrackedBtn = () => ({
    visible: null,
    langText: null,
    text: null,
    alpha: 1,
    touchEnabled: true,
    setLangText(t) { this.langText = t },
    setText(t) { this.text = t },
    setTextColor: noop,
    setAlpha(a) { this.alpha = a },
    setIsVisible(v) { this.visible = v },
    setIsTouchEnabled(v) { this.touchEnabled = v },
  })
  const makeTrackedContainer = () => ({
    visible: null,
    setIsVisible(v) { this.visible = v },
  })
  const makeUiStub = () => ({
    setLangText: noop,
    setText: noop,
    setTextColor: noop,
    setAlpha: noop,
    setIsVisible: noop,
    setIsTouchEnabled: noop,
    loadSource: noop,
    clearMap: noop,
    showMapByMapData: noop,
    setItemRendererClass: noop,
    addItem: noop,
    removeAllItems: async () => {},
    arrangeItems: noop,
    bindData: async () => {},
  })

  class MockUiPanel {
    constructor() {
      this._isOpened = false
      this._notifyListeners = []
      this._uiListeners = []
      this._panelConfig = null
    }
    setPanelConfig(cfg) { this._panelConfig = cfg }
    getPanelConfig() { return this._panelConfig }
    _setUiListenerArray(arr) { this._uiListeners = arr }
    _setNotifyListenerArray(arr) { this._notifyListeners = arr }
    _setIsTouchMaskEnabled() {}
    _enableDefaultOpenAndCloseAnimation() {}
    _enableKeyEscapeToClosePanel() {}
    _getIsOpened() { return this._isOpened }
    open() {
      this._isOpened = true
      return this._doApplyOpenData()
    }
    async _doApplyOpenData() {}
    async _onClosed() {}
    closePanel() { this.close() }
    async close() {
      await this._onClosed()
      this._isOpened = false
    }
  }
  class MockUiListItemRenderer {}

  const talentCfg = {
    getTalentId: () => 11,
    getRarity: () => internal.RogueLike_Constants.RarityId.Common,
    getMaxStackCount: () => 3,
    getMutexGroupId: () => 0,
    getNameTextId: () => 1001,
    getDescTextId: () => 1002,
    getIsEnabled: () => true,
    getSellPrice: () => 50,
    getCoEnergyTypeId: () => 0,
    getConMinCoZoneRadius: () => null,
    getConMaxCoZoneRadius: () => null,
  }
  const fakeGameConfig = {
    getCoBasicCfg: () => ({ getName: () => 'TestCO' }),
    getRogueLikeTalentCfg: id => (id === 11 ? talentCfg : null),
    getRogueLikeGlobalCfg: () => ({ getRerollBasePrice: () => 100, getRerollPriceIncrement: () => 50 }),
    getDefaultWeatherType: () => 1,
  }

  const origGetLevelMapRawData = provider.getLevelMapRawData
  const origGetCampaignInfo = provider.getCampaignInfo
  const origGetUserSave = provider.getUserSave
  const origUiPanel = internal.Ui_Components_UiPanel
  const origUiListItemRenderer = internal.Ui_Components_UiListItemRenderer
  const origGameConfigsProvider = internal.GameConfigs_Provider
  const origCalcReroll = internal.RogueLike_Utils.calculateShopRerollPrice
  Object.assign(internal, {
    FloatText: { showLang: noop },
    GameConfigs_Provider: {
      getGameConfig: async () => fakeGameConfig,
      getLatestGameConfig: async () => fakeGameConfig,
    },
    Helpers_ImageSource: { getCoHead: () => '', getCoHeadFrame: () => '' },
    Lang_Constants: { UndefinedError: 'ERR' },
    Sounds_Constants: { ShortSfxCode: { ButtonCancel01: 1, ButtonNeutral01: 2 } },
    Sounds_SoundPlayer: { playShortSfx: noop },
    TaskObjectives_Utils: { trimAndClone: () => null },
    Ui_Components_UiListItemRenderer: { UiListItemRenderer: MockUiListItemRenderer },
    Ui_Components_UiPanel: { UiPanel: MockUiPanel },
    WarRules_Utils_CommonData: { getPlayerRule: () => ({ getTeamIndex: () => 1, getRlwAiCoId: () => null }) },
  })
  internal.Lang_Utils.getLanguageText = () => 'TestMap'
  internal.RogueLike_Utils.createDefaultSkinIdArray = n => Array.from({ length: n }, (_, i) => i + 1)
  internal.RogueLike_Utils.calculateShopRerollPrice = (_g, count) => 100 + count * 50

  const compiled = ts.transpileModule(
    readFileSync(new URL('../src/rogueLike/views/RlwCampPanel.ts', import.meta.url), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const context = {
    exports: {},
    require(specifier) {
      if (/\/internal(?:Legacy)?(?:\.ts)?$/.test(specifier)) return internal
      assert.match(specifier, /\/proto\//)
      return proto
    },
  }
  vm.runInNewContext(compiled, context)

  const makeCampPanel = () => {
    const p = new context.exports.Panel()
    p.setPanelConfig('RlwCampPanel')
    for (const key of [
      '_btnBack', '_groupNavigator', '_labelSinglePlayer', '_labelRogueLike', '_labelCamp',
      '_btnAllTalents', '_labelProgress', '_groupCo', '_imgCoHead', '_labelCoName', '_labelGold', '_labelTotalScore',
      '_groupTalent', '_labelOwnedTitle', '_btnToggleOwnedListMode', '_labelNoOwned', '_listOwnedTalent', '_listOwnedTalentBrief',
      '_groupMain', '_labelRightTitle', '_labelNoShopItems', '_listShopTalent', '_listUnitAltTalent', '_listStageLevel', '_groupLevelDetail', '_zoomMap',
      '_labelLevelName', '_groupDifficultyButtons', '_btnDiff1', '_btnDiff2', '_btnDiff3', '_btnDiff4',
      '_labelRuleMetrics', '_labelLevelIntel', '_labelForcesTitle', '_listForce', '_groupBattleActions',
      '_btnStartLevel', '_btnLoadWarSave', '_btnRestartLevel', '_btnAbandonRun',
    ]) {
      p[key] = makeUiStub()
    }
    p._btnToggleRightMode = makeTrackedBtn()
    p._groupShop = makeTrackedContainer()
    p._groupNextLevel = makeTrackedContainer()
    p._groupShopActions = makeUiStub()
    p._btnReroll = makeTrackedBtn()
    p._btnToggleUnitAltShop = makeTrackedBtn()
    p.updateOnLoadedSkin()
    return p
  }

  try {
    // Case 1: initialGold > 0 before Level 1 clear -> defaults to Shop view, reroll enabled
    const wsRich = proto.WorldSave.fromJson({
      rlwCampaignId: 1,
      configVersion: 'D0000000',
      phase: internal.RogueLike_Constants.RunPhase.LevelReady,
      timestamp: 800,
      coId: 10001,
      lockedCoEnergyTypeId: 1,
      gold: 300,
      currentLevelId: 1,
      lastClearedDifficultyId: 0,
      shopTalentItemArray: [{ talentId: 11, isSold: false }],
    })
    provider.getUserSave = async () => ({ worldSave: wsRich, warSave: null })
    provider.getCampaignInfo = async () => proto.RlwCampaignInfo.fromJson({
      rlwCampaignId: 1,
      enabledLevelIdArray: [1],
      rlwCampaignCfg: { initialGold: 300, initialShopRarityWeightMultipliers: [] },
    })
    provider.getLevelMapRawData = async () => null

    const camp1 = makeCampPanel()
    await camp1.open()
    assert.equal(camp1._btnToggleRightMode.visible, true)
    assert.equal(camp1._groupShop.visible, true)
    assert.equal(camp1._groupNextLevel.visible, false)
    assert.equal(camp1._btnReroll.touchEnabled, true)

    camp1._onTouchedBtnToggleRightMode()
    await new Promise(resolve => setTimeout(resolve, 0))
    assert.equal(camp1._groupShop.visible, false)
    assert.equal(camp1._groupNextLevel.visible, true)
    await camp1.close()

    // Case 2: initialGold === 0 (gold === 0) before Level 1 clear -> defaults to Level 1 view, toggleable to Shop
    const wsPoor = proto.WorldSave.fromJson({
      rlwCampaignId: 1,
      configVersion: 'D0000000',
      phase: internal.RogueLike_Constants.RunPhase.LevelReady,
      timestamp: 801,
      coId: 10001,
      lockedCoEnergyTypeId: 1,
      gold: 0,
      currentLevelId: 1,
      lastClearedDifficultyId: 0,
      shopTalentItemArray: [{ talentId: 11, isSold: false }],
    })
    provider.getUserSave = async () => ({ worldSave: wsPoor, warSave: null })
    provider.getCampaignInfo = async () => proto.RlwCampaignInfo.fromJson({
      rlwCampaignId: 1,
      enabledLevelIdArray: [1],
      rlwCampaignCfg: { initialGold: 0, initialShopRarityWeightMultipliers: [] },
    })

    const camp2 = makeCampPanel()
    await camp2.open()
    assert.equal(camp2._btnToggleRightMode.visible, true)
    assert.equal(camp2._groupShop.visible, false)
    assert.equal(camp2._groupNextLevel.visible, true)

    camp2._onTouchedBtnToggleRightMode()
    await new Promise(resolve => setTimeout(resolve, 0))
    assert.equal(camp2._groupShop.visible, true)
    assert.equal(camp2._groupNextLevel.visible, false)
    assert.equal(camp2._btnReroll.touchEnabled, false)
    await camp2.close()
  } finally {
    provider.getLevelMapRawData = origGetLevelMapRawData
    provider.getCampaignInfo = origGetCampaignInfo
    provider.getUserSave = origGetUserSave
    internal.Ui_Components_UiPanel = origUiPanel
    internal.Ui_Components_UiListItemRenderer = origUiListItemRenderer
    internal.GameConfigs_Provider = origGameConfigsProvider
    internal.RogueLike_Utils.calculateShopRerollPrice = origCalcReroll
  }
})

test('RlwCampaignListPanel displays initialGold and RmCampaignCfgPanel sends MsgRmSetCampaignCfg with validation', async () => {
  const { internal, proto, sentMessages, openedPanels, resetEvents } = await runtime
  const provider = internal.RogueLike_Mains_Provider
  const mgmtGatewayCompiled = ts.transpileModule(
    readFileSync(new URL('../src/rogueLike/managements/Gateway.ts', import.meta.url), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const mgmtCtx = {
    exports: {},
    require(specifier) {
      if (/\/internal(?:Legacy)?(?:\.ts)?$/.test(specifier)) return internal
      assert.match(specifier, /\/proto\//)
      return proto
    },
  }
  vm.runInNewContext(mgmtGatewayCompiled, mgmtCtx)
  internal.RogueLike_Managements_Gateway = mgmtCtx.exports
  internal.Numbers_Constants = { MaxInt32: 2147483647 }
  internal.RogueLike_Utils.getDefaultShopRarityWeightMultipliers = () => [100, 40, 10]
  internal.RogueLike_Utils.parseRarityWeightMultipliers = raw => {
    const parts = raw.trim().split(',').map(v => v.trim())
    if (parts.length !== 3 || parts.some(p => !/^\d+$/.test(p))) return null
    return parts.map(Number)
  }

  const noop = () => {}
  const makeTrackedLabel = () => ({
    text: '',
    langText: null,
    setText(v) { this.text = v },
    setLangText(v) { this.langText = v },
    setIsVisible: noop,
  })
  const makeUiStub = () => ({
    setLangText: noop,
    setText: noop,
    setIsVisible: noop,
    setItemRendererClass: noop,
    getFirstSelectedData: () => ({ rlwCampaignId: 1 }),
    getRevisedFirstIndex: () => 0,
    setSelectedItemIndex: noop,
    removeAllItems: async () => {},
    bindData: async () => {},
    addItem: noop,
    arrangeItems: noop,
  })

  class MockUiPanel {
    constructor() {
      this._openData = null
      this._uiListeners = []
      this._notifyListeners = []
      this._panelConfig = null
    }
    setPanelConfig(cfg) { this._panelConfig = cfg }
    getPanelConfig() { return this._panelConfig }
    setOpenData(d) { this._openData = d }
    getOpenData() { return this._openData }
    _setUiListenerArray(arr) { this._uiListeners = arr }
    _setNotifyListenerArray(arr) { this._notifyListeners = arr }
    _setIsTouchMaskEnabled() {}
    _setIsCloseOnTouchedMask() {}
    _enableKeyEscapeToClosePanel() {}
    _enableDefaultOpenAndCloseAnimation() {}
    closePanel() {}
    async _onClosed() {}
  }
  class MockUiListItemRenderer {}

  const floatErrors = []
  const origGetCampaignInfo = provider.getCampaignInfo
  const origUiPanel = internal.Ui_Components_UiPanel
  const origUiListItemRenderer = internal.Ui_Components_UiListItemRenderer
  const origFloatText = internal.FloatText
  Object.assign(internal, {
    FloatText: { showLang: lang => floatErrors.push(lang) },
    Sounds_Constants: { ShortSfxCode: { ButtonCancel01: 1, ButtonNeutral01: 2 } },
    Sounds_SoundPlayer: { playShortSfx: noop },
    Ui_Components_UiPanel: { UiPanel: MockUiPanel },
    Ui_Components_UiListItemRenderer: { UiListItemRenderer: MockUiListItemRenderer },
  })
  internal.Lang_Utils.getLanguageText = () => 'Test Campaign'

  const campaignInfo = proto.RlwCampaignInfo.fromJson({
    rlwCampaignId: 1,
    designerUserIdArray: [2000101],
    enabledLevelIdArray: [1, 2, 3],
    rlwCampaignCfg: { initialGold: 250, initialShopRarityWeightMultipliers: [10, 20, 30] },
  })
  provider.getCampaignInfo = async () => campaignInfo

  try {
    // 1. Verify RlwCampaignListPanel shows initialGold
    const listCompiled = ts.transpileModule(
      readFileSync(new URL('../src/rogueLike/views/RlwCampaignListPanel.ts', import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const listCtx = {
      exports: {},
      require(specifier) {
        if (/\/internal(?:Legacy)?(?:\.ts)?$/.test(specifier)) return internal
        assert.match(specifier, /\/proto\//)
        return proto
      },
    }
    vm.runInNewContext(listCompiled, listCtx)
    const listPanel = new listCtx.exports.Panel()
    for (const key of [
      '_btnBack', '_groupNavigator', '_labelSinglePlayer', '_labelRogueLike', '_btnAllTalents',
      '_groupCampaignList', '_listCampaign', '_labelNoCampaign', '_groupRight', '_labelCampaignName',
      '_btnExtraLink', '_btnLeaderboard', '_labelCampaignDesc', '_labelSlotTitle', '_labelSlotInfo',
      '_groupRun', '_btnNewRun', '_btnContinueRun', '_btnAbandonRun', '_btnReview',
    ]) {
      listPanel[key] = makeUiStub()
    }
    listPanel._labelLevelCount = makeTrackedLabel()
    await listPanel._updateSelectedCampaignInfo()
    assert.ok(listPanel._labelLevelCount.text.includes('3'), 'Level count must include 3')
    assert.ok(listPanel._labelLevelCount.text.includes('250'), 'Level count label must display initialGold 250')

    // 2. Verify RmCampaignCfgPanel loads, edits initialGold & multipliers, and rejects invalid multipliers
    const cfgCompiled = ts.transpileModule(
      readFileSync(new URL('../src/rogueLike/managements/views/RmCampaignCfgPanel.ts', import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const cfgCtx = {
      exports: {},
      require(specifier) {
        if (/\/internal(?:Legacy)?(?:\.ts)?$/.test(specifier)) return internal
        assert.match(specifier, /\/proto\//)
        return proto
      },
    }
    vm.runInNewContext(cfgCompiled, cfgCtx)
    const cfgPanel = new cfgCtx.exports.Panel()
    cfgPanel._imgMask = {}
    cfgPanel._group = {}
    cfgPanel._labelTitle = makeTrackedLabel()
    cfgPanel._btnClose = {}
    cfgPanel._groupHelpInitialGold = {}
    cfgPanel._labelInitialGoldTitle = makeTrackedLabel()
    cfgPanel._groupModifyInitialGold = {}
    cfgPanel._labelInitialGold = makeTrackedLabel()
    cfgPanel._groupHelpInitialShopRarityMultipliers = {}
    cfgPanel._labelInitialShopRarityMultipliersTitle = makeTrackedLabel()
    cfgPanel._groupModifyInitialShopRarityMultipliers = {}
    cfgPanel._labelInitialShopRarityMultipliers = makeTrackedLabel()
    cfgPanel.updateOnLoadedSkin()
    cfgPanel.setOpenData({ rlwCampaignId: 1 })
    await cfgPanel._doApplyOpenData()

    assert.equal(cfgPanel._labelInitialGold.text, '250')
    assert.equal(cfgPanel._labelInitialShopRarityMultipliers.text, '10,20,30')

    // Edit initialGold -> sends MsgRmSetCampaignCfg with preserved multipliers
    resetEvents()
    sentMessages.length = 0
    await cfgPanel._onTouchedModifyInitialGold()
    assert.equal(openedPanels.at(-1).panel, 'CommonInputIntegerPanel')
    openedPanels.at(-1).data.callback(500)
    assert.equal(sentMessages.at(-1).MsgRmSetCampaignCfg.c.rlwCampaignId, 1)
    assert.equal(sentMessages.at(-1).MsgRmSetCampaignCfg.c.rlwCampaignCfg.getInitialGold(), 500)
    assert.deepEqual(Array.from(sentMessages.at(-1).MsgRmSetCampaignCfg.c.rlwCampaignCfg.getInitialShopRarityWeightMultipliers()), [10, 20, 30])

    // Edit multipliers: invalid text shows A0098 without sending, empty resets to []
    await cfgPanel._onTouchedModifyInitialShopRarityMultipliers()
    const inputCfg = openedPanels.at(-1).data
    let closedInput = false
    const countBefore = sentMessages.length
    inputCfg.callback('1,2', () => { closedInput = true })
    assert.equal(floatErrors.includes('A0098'), true)
    assert.equal(closedInput, false)
    assert.equal(sentMessages.length, countBefore)

    inputCfg.callback('   ', () => { closedInput = true })
    assert.equal(closedInput, true)
    assert.deepEqual(Array.from(sentMessages.at(-1).MsgRmSetCampaignCfg.c.rlwCampaignCfg.getInitialShopRarityWeightMultipliers()), [])
  } finally {
    provider.getCampaignInfo = origGetCampaignInfo
    internal.Ui_Components_UiPanel = origUiPanel
    internal.Ui_Components_UiListItemRenderer = origUiListItemRenderer
    internal.FloatText = origFloatText
  }
})

test('RlwLeaderboardPanel, RlwRunSummaryPanel, and RlwPostBattleConfirmPanel format initialGold + score', async () => {
  const { internal, proto } = await runtime
  const provider = internal.RogueLike_Mains_Provider

  const noop = () => {}
  const makeTrackedLabel = () => ({
    text: '',
    langText: null,
    setText(v) { this.text = v },
    setLangText(v) { this.langText = v },
    setTextColor: noop,
    setIsVisible: noop,
  })
  const makeTrackedList = () => {
    const list = {
      rendererCls: null,
      boundData: [],
      setItemRendererClass(cls) { this.rendererCls = cls },
      setSelectedItemIndex: noop,
      getBoundDataArray() { return this.boundData },
      removeAllItems: async () => { list.boundData = [] },
      bindData: async arr => { list.boundData = arr },
    }
    return list
  }
  const makeUiStub = () => ({
    setLangText: noop,
    setText: noop,
    setIsVisible: noop,
    loadSource: noop,
    setItemRendererClass: noop,
    removeAllItems: async () => {},
    bindData: async () => {},
  })

  class MockUiPanel {
    constructor() {
      this._openData = null
      this._panelConfig = null
    }
    setPanelConfig(cfg) { this._panelConfig = cfg }
    getPanelConfig() { return this._panelConfig }
    setOpenData(d) { this._openData = d }
    getOpenData() { return this._openData }
    _setUiListenerArray() {}
    _setNotifyListenerArray() {}
    _setIsTouchMaskEnabled() {}
    _setIsCloseOnTouchedMask() {}
    _enableKeyEscapeToClosePanel() {}
    _enableDefaultOpenAndCloseAnimation() {}
    closePanel() {}
    async _onClosed() {}
  }
  class MockUiListItemRenderer {
    constructor() { this._openData = null }
    setOpenData(d) { this._openData = d }
    getOpenData() { return this._openData }
    _applySettingsForWholeTouch() {}
  }

  const origUiPanel = internal.Ui_Components_UiPanel
  const origUiListItemRenderer = internal.Ui_Components_UiListItemRenderer
  const origGameConfigsProvider = internal.GameConfigs_Provider
  const origGetCampaignInfo = provider.getCampaignInfo
  const origGetLeaderboard = provider.getLeaderboard
  const origGetLevelMapRawData = provider.getLevelMapRawData
  const origGetWorldSave = provider.getWorldSave
  const origGetUserNickname = internal.Users_Model.getUserNickname
  const origHelpersText = internal.Helpers_Text
  const origHelpersImageSource = internal.Helpers_ImageSource
  const origLangConstants = internal.Lang_Constants
  const origLangUtils = { ...internal.Lang_Utils }
  const origGetDiffText = internal.RogueLike_Utils.getDifficultyNameTextType

  const fakeConfig = {
    getCoBasicCfg: () => ({ getName: () => 'TestCO' }),
    getRogueLikeTalentCfg: () => null,
    getRogueLikeGlobalCfg: () => ({}),
  }
  Object.assign(internal, {
    Ui_Components_UiPanel: { UiPanel: MockUiPanel },
    Ui_Components_UiListItemRenderer: { UiListItemRenderer: MockUiListItemRenderer },
    GameConfigs_Provider: {
      getGameConfig: async () => fakeConfig,
      getLatestGameConfig: async () => fakeConfig,
    },
    Helpers_Text: { getSuffixForRankIndex: () => 'st' },
    Helpers_ImageSource: { getCoHead: () => 'coHead0001' },
    Lang_Constants: { UndefinedError: 'ERR' },
  })
  internal.Users_Model.getUserNickname = async () => 'Tester'
  internal.Lang_Utils.getLanguageText = () => 'LevelName'
  internal.Lang_Utils.getTimestampShortText = () => '2026-12-13'
  internal.Lang_Utils.getCoEnergyTypeName = () => 'Trilogy'
  internal.RogueLike_Utils.getDifficultyNameTextType = () => 'Normal'

  provider.getCampaignInfo = async () => proto.RlwCampaignInfo.fromJson({ rlwCampaignId: 1 })
  provider.getLevelMapRawData = async (_cid, levelId) => proto.MapRawData.fromJson({ mapNameArray: [{ languageType: 1, text: `Map${levelId}` }] })

  const loadPanel = filename => {
    const compiled = ts.transpileModule(
      readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const context = {
      exports: {},
      require(specifier) {
        if (/\/internal(?:Legacy)?(?:\.ts)?$/.test(specifier)) return internal
        assert.match(specifier, /\/proto\//)
        return proto
      },
    }
    vm.runInNewContext(compiled, context)
    return context.exports
  }

  try {
    // 1. RlwLeaderboardPanel DetailLevelRenderer renders "a + b" (and "0 + b" for legacy records without initialGold)
    const lbEntry = proto.SingleData.fromJson({
      score: 1850,
      userId: 2000101,
      coId: 10001,
      completedTimestamp: 1000,
      ownedTalentArray: [],
      clearedLevelRecordArray: [
        { levelId: 1, levelRevision: 1, difficultyId: 2, score: 500, initialGold: 250 },
        { levelId: 2, levelRevision: 1, difficultyId: 3, score: 700 },
      ],
    })
    provider.getLeaderboard = async () => proto.LbRlwCampaign.fromJson({
      configVersion: 'D0000000',
      rlwCampaignId: 1,
      dataArray: [lbEntry.toJson()],
    })

    const lbMod = loadPanel('rogueLike/views/RlwLeaderboardPanel')
    const lbPanel = new lbMod.Panel()
    for (const key of ['_imgMask', '_group', '_labelTitle', '_labelVersion', '_btnClose', '_labelNoData', '_imgDetailCoHead', '_labelDetailHeader', '_btnDetailUser', '_btnDetailCo', '_labelDetailTalentsTitle', '_labelDetailLevelsTitle']) {
      lbPanel[key] = makeUiStub()
    }
    lbPanel._listRank = makeTrackedList()
    lbPanel._listDetailTalent = makeTrackedList()
    lbPanel._listDetailLevel = makeTrackedList()
    lbPanel.updateOnLoadedSkin()
    lbPanel.setOpenData({ rlwCampaignId: 1 })
    await lbPanel._doApplyOpenData()

    assert.equal(lbPanel._listDetailLevel.boundData.length, 2)
    for (const [idx, expectedScoreText] of [[0, '250 + 500'], [1, '0 + 700']]) {
      const renderer = new lbPanel._listDetailLevel.rendererCls()
      renderer._labelLevelInfo = makeTrackedLabel()
      renderer._labelScore = makeTrackedLabel()
      renderer.setOpenData(lbPanel._listDetailLevel.boundData[idx])
      await renderer._doApplyOpenData()
      assert.equal(renderer._labelScore.text, expectedScoreText)
    }

    // 2. RlwRunSummaryPanel LevelRenderer renders "a + b"
    const summaryMod = loadPanel('rogueLike/views/RlwRunSummaryPanel')
    const summaryPanel = new summaryMod.Panel()
    for (const key of ['_imgMask', '_group', '_labelTitle', '_imgCoHead', '_labelHeaderInfo', '_labelLeaderboardNotice', '_labelTalentsTitle', '_labelLevelsTitle', '_btnLeaderboard', '_btnBack']) {
      summaryPanel[key] = makeUiStub()
    }
    summaryPanel._listTalent = makeTrackedList()
    summaryPanel._listLevel = makeTrackedList()
    summaryPanel.updateOnLoadedSkin()
    summaryPanel.setOpenData({
      worldSave: proto.WorldSave.fromJson({
        rlwCampaignId: 1,
        configVersion: 'D0000000',
        coId: 10001,
        lockedCoEnergyTypeId: 2,
        totalScore: 750,
        ownedTalentArray: [],
        clearedLevelRecordArray: [
          { levelId: 1, levelRevision: 1, difficultyId: 2, score: 500, initialGold: 250 },
        ],
      }),
    })
    await summaryPanel._doApplyOpenData()

    assert.equal(summaryPanel._listLevel.boundData.length, 1)
    const summaryLevelRenderer = new summaryPanel._listLevel.rendererCls()
    summaryLevelRenderer._labelLevelInfo = makeTrackedLabel()
    summaryLevelRenderer._labelScore = makeTrackedLabel()
    summaryLevelRenderer.setOpenData(summaryPanel._listLevel.boundData[0])
    await summaryLevelRenderer._doApplyOpenData()
    assert.equal(summaryLevelRenderer._labelScore.text, '250 + 500')

    // 3. RlwPostBattleConfirmPanel handles currentLevelInitialGold=0 (distinguished from gold=350) and legacy unset fallback
    const confirmMod = loadPanel('rogueLike/views/RlwPostBattleConfirmPanel')
    const confirmPanel = new confirmMod.Panel()
    for (const key of ['_imgMask', '_group', '_labelTitle', '_labelSubtitle', '_btnConfirmClear', '_btnDiscardClear']) {
      confirmPanel[key] = makeUiStub()
    }
    confirmPanel._labelDetails = makeTrackedLabel()
    confirmPanel.updateOnLoadedSkin()

    provider.getWorldSave = async () => proto.WorldSave.fromJson({
      rlwCampaignId: 1,
      gold: 350,
      totalScore: 100,
      currentLevelInitialGold: 0,
      pendingLevelClear: { levelId: 1, levelRevision: 1, difficultyId: 2, score: 400, turns: 3, operationsCount: 10 },
    })
    await confirmPanel._doApplyOpenData()
    assert.ok(confirmPanel._labelDetails.text.includes('0 + 400'), 'Must display currentLevelInitialGold=0 instead of gold=350')
    assert.ok(confirmPanel._labelDetails.text.includes('100 -> 500'), 'Must preview 100 + 0 + 400 = 500')

    provider.getWorldSave = async () => proto.WorldSave.fromJson({
      rlwCampaignId: 1,
      gold: 350,
      totalScore: 100,
      pendingLevelClear: { levelId: 1, levelRevision: 1, difficultyId: 2, score: 400, turns: 3, operationsCount: 10 },
    })
    await confirmPanel._doApplyOpenData()
    assert.ok(confirmPanel._labelDetails.text.includes('350 + 400'), 'Legacy save without currentLevelInitialGold must fall back to gold=350')
    assert.ok(confirmPanel._labelDetails.text.includes('100 -> 850'), 'Legacy fallback must preview 100 + 350 + 400 = 850')
  } finally {
    internal.Ui_Components_UiPanel = origUiPanel
    internal.Ui_Components_UiListItemRenderer = origUiListItemRenderer
    internal.GameConfigs_Provider = origGameConfigsProvider
    provider.getCampaignInfo = origGetCampaignInfo
    provider.getLeaderboard = origGetLeaderboard
    provider.getLevelMapRawData = origGetLevelMapRawData
    provider.getWorldSave = origGetWorldSave
    internal.Users_Model.getUserNickname = origGetUserNickname
    internal.Helpers_Text = origHelpersText
    internal.Helpers_ImageSource = origHelpersImageSource
    internal.Lang_Constants = origLangConstants
    Object.assign(internal.Lang_Utils, origLangUtils)
    internal.RogueLike_Utils.getDifficultyNameTextType = origGetDiffText
  }
})

test('RlwTalentRewardPanel supports multi-draw continuation and skip gold UI', async () => {
  const { internal, proto, openedPanels, flowEvents, resetEvents } = await runtime
  const provider = internal.RogueLike_Mains_Provider

  const noop = () => {}
  const makeTrackedLabel = () => ({
    text: '',
    langText: null,
    setText(v) { this.text = v },
    setLangText(v) { this.langText = v },
    setTextColor: noop,
    setIsVisible: noop,
  })
  const makeTrackedBtn = () => ({
    text: '',
    langText: null,
    setText(v) { this.text = v },
    setLangText(v) { this.langText = v },
  })
  const makeTrackedList = () => {
    const list = {
      rendererCls: null,
      boundData: [],
      setItemRendererClass(cls) { list.rendererCls = cls },
      removeAllItems: async () => { list.boundData = [] },
      bindData: async arr => { list.boundData = arr },
    }
    return list
  }
  class MockUiPanel {
    constructor() {
      this._openData = null
      this._panelConfig = null
      this._uiListeners = []
      this._notifyListeners = []
      this._isClosed = false
    }
    setPanelConfig(cfg) { this._panelConfig = cfg }
    getPanelConfig() { return this._panelConfig }
    setOpenData(d) { this._openData = d }
    getOpenData() { return this._openData }
    _setUiListenerArray(list) { this._uiListeners = list }
    _setNotifyListenerArray(list) { this._notifyListeners = list }
    _setIsTouchMaskEnabled() {}
    _enableKeyEscapeToClosePanel() {}
    _enableDefaultOpenAndCloseAnimation() {}
    closePanel() { this._isClosed = true }
    async _onClosed() {}
  }
  class MockUiListItemRenderer {
    constructor() { this._openData = null }
    setOpenData(d) { this._openData = d }
    getOpenData() { return this._openData }
  }

  const origUiPanel = internal.Ui_Components_UiPanel
  const origUiListItemRenderer = internal.Ui_Components_UiListItemRenderer
  const origGameConfigsProvider = internal.GameConfigs_Provider
  const origGetWorldSave = provider.getWorldSave
  const origLangUtils = { ...internal.Lang_Utils }
  const fakeConfig = { getRogueLikeTalentCfg: id => (id === 11 ? { getRarity: () => 1 } : null) }

  Object.assign(internal, {
    Ui_Components_UiPanel: { UiPanel: MockUiPanel },
    Ui_Components_UiListItemRenderer: { UiListItemRenderer: MockUiListItemRenderer },
    GameConfigs_Provider: {
      getGameConfig: async () => fakeConfig,
      getLatestGameConfig: async () => fakeConfig,
    },
  })
  internal.Lang_Utils.getFormattedText = (key, ...args) => `${key}:${args.join(',')}`

  const loadPanel = filename => {
    const compiled = ts.transpileModule(
      readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const context = {
      exports: {},
      require(specifier) {
        if (/\/internal(?:Legacy)?(?:\.ts)?$/.test(specifier)) return internal
        assert.match(specifier, /\/proto\//)
        return proto
      },
    }
    vm.runInNewContext(compiled, context)
    return context.exports
  }

  try {
    const RlwTalentRewardPanelMod = loadPanel('rogueLike/views/RlwTalentRewardPanel')
    const panel = new RlwTalentRewardPanelMod.Panel()
    panel._imgMask = {}
    panel._group = {}
    panel._labelTitle = makeTrackedLabel()
    panel._labelStatus = makeTrackedLabel()
    panel._listOffer = makeTrackedList()
    panel._btnOwnedTalents = makeTrackedBtn()
    panel._btnSkip = makeTrackedBtn()
    panel.updateOnLoadedSkin()

    // Case 1: Multi-draw with skipRewardGold = 100 and remaining draws = 1 (total 2 left including current)
    const wsMulti = proto.WorldSave.fromJson({
      rlwCampaignId: 1,
      configVersion: 'D0000000',
      phase: internal.RogueLike_Constants.RunPhase.PostBattleReward,
      gold: 50,
      coId: 10001,
      ownedTalentArray: [],
      postBattleTalentOfferArray: [11],
      postBattleRemainingDrawCount: 1,
      postBattleSkipRewardGold: 100,
    })
    provider.getWorldSave = async () => wsMulti
    await panel._doApplyOpenData()

    assert.equal(panel._btnSkip.text, 'RlwSkip (+100)')
    assert.ok(panel._labelStatus.text.includes('RlwFormatPostBattleRemainingDraws:2'))

    resetEvents()
    panel._uiListeners.find(v => v.ui === panel._btnSkip).callback.call(panel)
    assert.equal(openedPanels[0].panel, 'CommonConfirmPanel')
    assert.equal(openedPanels[0].data.getContent(), 'RlwFormatConfirmSkipPostBattleRewardWithGold:100')

    // When MsgRlwClaimTalentReward returns a WorldSave still in PostBattleReward, panel stays open and updates
    const wsNextDraw = proto.WorldSave.fromJson({
      rlwCampaignId: 1,
      configVersion: 'D0000000',
      phase: internal.RogueLike_Constants.RunPhase.PostBattleReward,
      gold: 150,
      coId: 10001,
      ownedTalentArray: [],
      postBattleTalentOfferArray: [11],
      postBattleRemainingDrawCount: 0,
      postBattleSkipRewardGold: 100,
    })
    provider.getWorldSave = async () => wsNextDraw
    resetEvents()
    panel._notifyListeners.find(v => v.type === 'MsgRlwClaimTalentReward').callback.call(panel, {
      msg: { getWorldSave: () => wsNextDraw },
    })
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(panel._isClosed, false)
    assert.equal(flowEvents.length, 0)
    assert.equal(panel._labelStatus.text.includes('RlwFormatPostBattleRemainingDraws'), false)

    // Case 2: Skip reward gold = 0 uses A1039 and plain RlwSkip
    const wsZeroGold = proto.WorldSave.fromJson({
      rlwCampaignId: 1,
      configVersion: 'D0000000',
      phase: internal.RogueLike_Constants.RunPhase.PostBattleReward,
      gold: 150,
      coId: 10001,
      ownedTalentArray: [],
      postBattleTalentOfferArray: [11],
      postBattleRemainingDrawCount: 0,
      postBattleSkipRewardGold: 0,
    })
    provider.getWorldSave = async () => wsZeroGold
    await panel._doApplyOpenData()
    assert.equal(panel._btnSkip.langText, 'RlwSkip')
    resetEvents()
    panel._uiListeners.find(v => v.ui === panel._btnSkip).callback.call(panel)
    assert.equal(openedPanels[0].data.getContent(), 'A1039')

    // Transitioning to LevelReady closes panel and navigates to camp
    const wsDone = proto.WorldSave.fromJson({
      rlwCampaignId: 1,
      phase: internal.RogueLike_Constants.RunPhase.LevelReady,
    })
    resetEvents()
    panel._notifyListeners.find(v => v.type === 'MsgRlwClaimTalentReward').callback.call(panel, {
      msg: { getWorldSave: () => wsDone },
    })
    assert.equal(panel._isClosed, true)
    assert.deepEqual(flowEvents, ['gotoRlwCampPanel'])
  } finally {
    internal.Ui_Components_UiPanel = origUiPanel
    internal.Ui_Components_UiListItemRenderer = origUiListItemRenderer
    internal.GameConfigs_Provider = origGameConfigsProvider
    provider.getWorldSave = origGetWorldSave
    Object.assign(internal.Lang_Utils, origLangUtils)
  }
})

test('MeRlwMapDataPanel displays defaults and configures postBattleTalentDrawCount, postBattleTalentChoiceCount, postBattleSkipRewardGold, and shopTalentSlotCount', async () => {
  const { internal, proto, openedPanels, resetEvents } = await runtime

  const noop = () => {}
  const makeTrackedLabel = () => ({
    text: '',
    langText: null,
    color: 0,
    setText(v) { this.text = v },
    setLangText(v) { this.langText = v },
    setTextColor(c) { this.color = c },
  })
  const makeTrackedBtn = () => ({
    alpha: 1,
    bold: false,
    color: 0,
    langText: null,
    setAlpha(a) { this.alpha = a },
    setTextBold(b) { this.bold = b },
    setTextColor(c) { this.color = c },
    setLangText(v) { this.langText = v },
  })
  class MockUiPanel {
    constructor() {
      this._openData = null
      this._uiListeners = []
      this._notifyListeners = []
    }
    setOpenData(d) { this._openData = d }
    getOpenData() { return this._openData }
    _setUiListenerArray(list) { this._uiListeners = list }
    _setNotifyListenerArray(list) { this._notifyListeners = list }
    _setIsTouchMaskEnabled() {}
    _setIsCloseOnTouchedMask() {}
    _enableKeyEscapeToClosePanel() {}
    _enableDefaultOpenAndCloseAnimation() {}
    closePanel() {}
    async _onClosed() {}
  }

  const origUiPanel = internal.Ui_Components_UiPanel
  const origSoundsPlayer = internal.Sounds_SoundPlayer
  const origSoundsConstants = internal.Sounds_Constants
  const origFloatText = internal.FloatText
  const origGraphicsConstants = internal.Graphics_Constants
  const origNumbersConstants = internal.Numbers_Constants
  const origClientErrorCode = internal.Utils_ClientErrorCode
  const origLangUtils = { ...internal.Lang_Utils }
  const origGetDiffTalentsSummary = internal.RogueLike_Utils.getDifficultyPlayerTalentCountSummary
  const origGetErrDiffTalents = internal.RogueLike_Utils.getErrorCodeForDifficultyPlayerTalentArray
  const origGetErrRlwMap = internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData

  const floatTexts = []
  Object.assign(internal, {
    Ui_Components_UiPanel: { UiPanel: MockUiPanel },
    Sounds_SoundPlayer: { playShortSfx: noop },
    Sounds_Constants: { ShortSfxCode: { ButtonNeutral01: 1, ButtonCancel01: 2 } },
    FloatText: { showLang: code => floatTexts.push(code) },
    Graphics_Constants: { ColorValue: { White: 0xFFFFFF, Red: 0xFF0000, Green: 0x00FF00, Yellow: 0xFFFF00, Dark: 0x808080 } },
    Numbers_Constants: { MaxInt32: 2147483647 },
    Utils_ClientErrorCode: { ClientErrorCode: { NoError: 0, RogueLike_Utils_GetErrorCodeForRogueLikeMapData_06: 6 } },
  })
  internal.Lang_Utils.getLanguageText = () => 'Rule0'
  internal.RogueLike_Utils.getDifficultyPlayerTalentCountSummary = () => ({ forcesCount: 0, totalStacks: 0 })
  internal.RogueLike_Utils.getErrorCodeForDifficultyPlayerTalentArray = () => 0
  internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData = () => 0

  const compiled = ts.transpileModule(
    readFileSync(new URL('../src/mapEditors/views/MeRlwMapDataPanel.ts', import.meta.url), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const context = {
    exports: {},
    require(specifier) {
      if (/\/internal(?:Legacy)?(?:\.ts)?$/.test(specifier)) return internal
      assert.match(specifier, /\/proto\//)
      return proto
    },
  }
  vm.runInNewContext(compiled, context)

  try {
    const rule = proto.RlwDifficultyRuleData.fromJson({
      difficultyId: 2,
      templateWarRuleId: 0,
      standardTurns: 10,
      standardOperationsCount: 50,
      scoreMultiplierPct: 100,
      guaranteedScore: 1000,
      postBattleSkipRewardGold: 100,
      rewardRarityWeightMultipliers: [80, 50, 15],
      shopRarityWeightMultipliers: [80, 50, 15],
      playerTalentArray: [],
    })
    const rlwData = proto.RogueLikeMapData.fromJson({
      rlwCampaignId: 1,
      levelId: 1,
      revision: 0,
      difficultyRuleArray: [],
    })
    rlwData.setDifficultyRuleArray([rule])

    let isMapModified = false
    const fakeWar = {
      getIsReviewingMap: () => false,
      getRogueLikeMapData: () => rlwData,
      getTemplateWarRuleArray: () => [{ getRuleId: () => 0, getRuleNameArray: () => [] }],
      getPlayersCountUnneutral: () => 2,
      getGcData: () => ({
        getRogueLikeGlobalCfg: () => ({
          getPostBattleTalentChoiceCount: () => 3,
          getShopTalentSlotCount: () => 4,
        }),
      }),
      setIsMapModified: v => { isMapModified = v },
      serializeForMap: async () => proto.MapRawData.fromJson({ playersCountUnneutral: 2, rogueLikeMapData: rlwData.toJson() }),
    }

    const panel = new context.exports.Panel()
    panel._imgMask = {}
    panel._group = {}
    panel._btnClose = {}
    panel._groupTitle = { arrangeItems: noop }
    for (const k of [
      '_btnEasy', '_btnNormal', '_btnHard', '_btnNightmare',
    ]) {
      panel[k] = makeTrackedBtn()
    }
    for (const k of [
      '_groupHelpEnableDifficulty', '_groupToggleDifficulty',
      '_groupHelpTemplateWarRule', '_groupModifyTemplateWarRule',
      '_groupHelpStandardTurns', '_groupModifyStandardTurns',
      '_groupHelpStandardOps', '_groupModifyStandardOps',
      '_groupHelpScoreMultiplierPct', '_groupModifyScoreMultiplierPct',
      '_groupHelpGuaranteedScore', '_groupModifyGuaranteedScore',
      '_groupHelpPostBattleTalentDrawCount', '_groupModifyPostBattleTalentDrawCount',
      '_groupHelpPostBattleTalentChoiceCount', '_groupModifyPostBattleTalentChoiceCount',
      '_groupHelpPostBattleSkipRewardGold', '_groupModifyPostBattleSkipRewardGold',
      '_groupHelpRewardRarityMultipliers', '_groupModifyRewardRarityMultipliers',
      '_groupHelpShopTalentSlotCount', '_groupModifyShopTalentSlotCount',
      '_groupHelpShopRarityMultipliers', '_groupModifyShopRarityMultipliers',
      '_groupHelpPlayerTalents', '_groupModifyPlayerTalents',
    ]) {
      panel[k] = {}
    }
    for (const k of [
      '_labelTitle', '_labelMapInfo',
      '_labelEnableDifficultyTitle', '_labelEnableDifficulty',
      '_labelTemplateWarRuleTitle', '_labelTemplateWarRule',
      '_labelStandardTurnsTitle', '_labelStandardTurns',
      '_labelStandardOpsTitle', '_labelStandardOps',
      '_labelScoreMultiplierPctTitle', '_labelScoreMultiplierPct',
      '_labelGuaranteedScoreTitle', '_labelGuaranteedScore',
      '_labelPostBattleTalentDrawCountTitle', '_labelPostBattleTalentDrawCount',
      '_labelPostBattleTalentChoiceCountTitle', '_labelPostBattleTalentChoiceCount',
      '_labelPostBattleSkipRewardGoldTitle', '_labelPostBattleSkipRewardGold',
      '_labelRewardRarityMultipliersTitle', '_labelRewardRarityMultipliers',
      '_labelShopTalentSlotCountTitle', '_labelShopTalentSlotCount',
      '_labelShopRarityMultipliersTitle', '_labelShopRarityMultipliers',
      '_labelPlayerTalentsTitle', '_labelPlayerTalents',
      '_labelStatus',
    ]) {
      panel[k] = makeTrackedLabel()
    }

    panel.updateOnLoadedSkin()
    panel.setOpenData({ war: fakeWar })
    await panel._doApplyOpenData()

    assert.equal(panel._labelPostBattleTalentDrawCount.text, 'B0543 (1)')
    assert.equal(panel._labelPostBattleTalentChoiceCount.text, 'B0543 (3)')
    assert.equal(panel._labelPostBattleSkipRewardGold.text, '100')
    assert.equal(panel._labelShopTalentSlotCount.text, 'B0543 (4)')

    // Edit postBattleTalentDrawCount -> invalid rejected, valid 2 applied, empty clears back to null
    resetEvents()
    panel._uiListeners.find(v => v.ui === panel._groupModifyPostBattleTalentDrawCount).callback.call(panel)
    assert.equal(openedPanels[0].panel, 'CommonInputPanel')
    openedPanels[0].data.callback('99', noop)
    assert.equal(floatTexts.at(-1), 'A0098')
    assert.equal(rule.getPostBattleTalentDrawCount() ?? null, null)
    openedPanels[0].data.callback('2', noop)
    assert.equal(rule.getPostBattleTalentDrawCount(), 2)
    assert.equal(panel._labelPostBattleTalentDrawCount.text, '2')
    assert.equal(isMapModified, true)

    openedPanels[0].data.callback('', noop)
    assert.equal(rule.getPostBattleTalentDrawCount(), null)
    assert.equal(panel._labelPostBattleTalentDrawCount.text, 'B0543 (1)')

    // Edit postBattleTalentChoiceCount -> 5
    resetEvents()
    panel._uiListeners.find(v => v.ui === panel._groupModifyPostBattleTalentChoiceCount).callback.call(panel)
    openedPanels[0].data.callback('5', noop)
    assert.equal(rule.getPostBattleTalentChoiceCount(), 5)
    assert.equal(panel._labelPostBattleTalentChoiceCount.text, '5')

    // Edit postBattleSkipRewardGold -> 250 via CommonInputIntegerPanel
    resetEvents()
    panel._uiListeners.find(v => v.ui === panel._groupModifyPostBattleSkipRewardGold).callback.call(panel)
    assert.equal(openedPanels[0].panel, 'CommonInputIntegerPanel')
    assert.equal(openedPanels[0].data.currentValue, 100)
    openedPanels[0].data.callback(250)
    assert.equal(rule.getPostBattleSkipRewardGold(), 250)
    assert.equal(panel._labelPostBattleSkipRewardGold.text, '250')

    // Edit shopTalentSlotCount -> 0
    resetEvents()
    panel._uiListeners.find(v => v.ui === panel._groupModifyShopTalentSlotCount).callback.call(panel)
    openedPanels[0].data.callback('0', noop)
    assert.equal(rule.getShopTalentSlotCount(), 0)
    assert.equal(panel._labelShopTalentSlotCount.text, '0')
    await new Promise(resolve => setImmediate(resolve))
  } finally {
    internal.Ui_Components_UiPanel = origUiPanel
    internal.Sounds_SoundPlayer = origSoundsPlayer
    internal.Sounds_Constants = origSoundsConstants
    internal.FloatText = origFloatText
    internal.Graphics_Constants = origGraphicsConstants
    internal.Numbers_Constants = origNumbersConstants
    internal.Utils_ClientErrorCode = origClientErrorCode
    Object.assign(internal.Lang_Utils, origLangUtils)
    internal.RogueLike_Utils.getDifficultyPlayerTalentCountSummary = origGetDiffTalentsSummary
    internal.RogueLike_Utils.getErrorCodeForDifficultyPlayerTalentArray = origGetErrDiffTalents
    internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData = origGetErrRlwMap
  }
})

test('RlwCampPanel toggles unit-alt shop section beside reroll, binds all eligible unit-alt talents, and buys via MsgRlwShopBuyUnitAltTalent', async () => {
  const { internal, proto, sentMessages, openedPanels, resetEvents } = await runtime
  const provider = internal.RogueLike_Mains_Provider
  const noop = () => {}

  const makeTrackedBtn = () => ({
    visible: null,
    langText: null,
    text: null,
    alpha: 1,
    touchEnabled: true,
    setLangText(t) { this.langText = t; this.text = t },
    setText(t) { this.text = t },
    setTextColor: noop,
    setAlpha(a) { this.alpha = a },
    setIsVisible(v) { this.visible = v },
    setIsTouchEnabled(v) { this.touchEnabled = v },
  })
  const makeTrackedLabel = () => ({
    visible: null,
    langText: null,
    text: '',
    setLangText(t) { this.langText = t; this.text = t },
    setText(t) { this.text = t },
    setTextColor: noop,
    setIsVisible(v) { this.visible = v },
  })
  const makeTrackedList = () => ({
    visible: null,
    rendererCls: null,
    data: [],
    setIsVisible(v) { this.visible = v },
    setItemRendererClass(cls) { this.rendererCls = cls },
    async removeAllItems() { this.data = [] },
    async bindData(arr) { this.data = arr.slice() },
  })
  const makeTrackedLayout = () => ({
    items: [],
    arrangeCount: 0,
    removeAllItems() { this.items = [] },
    addItem(item) { this.items.push(item) },
    arrangeItems() { ++this.arrangeCount },
  })
  const makeUiStub = () => ({
    setLangText: noop,
    setText: noop,
    setTextColor: noop,
    setAlpha: noop,
    setIsVisible: noop,
    setIsTouchEnabled: noop,
    loadSource: noop,
    clearMap: noop,
    showMapByMapData: noop,
    setItemRendererClass: noop,
    addItem: noop,
    removeAllItems: async () => {},
    arrangeItems: noop,
    bindData: async () => {},
  })

  class MockUiPanel {
    constructor() {
      this._isOpened = false
      this._notifyListeners = []
      this._uiListeners = []
      this._panelConfig = null
    }
    setPanelConfig(cfg) { this._panelConfig = cfg }
    getPanelConfig() { return this._panelConfig }
    _setUiListenerArray(arr) { this._uiListeners = arr }
    _setNotifyListenerArray(arr) { this._notifyListeners = arr }
    _setIsTouchMaskEnabled() {}
    _enableDefaultOpenAndCloseAnimation() {}
    _enableKeyEscapeToClosePanel() {}
    _getIsOpened() { return this._isOpened }
    open() {
      this._isOpened = true
      return this._doApplyOpenData()
    }
    async _doApplyOpenData() {}
    async _onClosed() {}
    closePanel() { this.close() }
    async close() {
      await this._onClosed()
      this._isOpened = false
    }
  }
  class MockUiListItemRenderer {
    constructor() {
      this._openData = null
      this._uiListeners = []
    }
    getOpenData() { return this._openData }
    _setUiListenerArray(arr) { this._uiListeners = arr }
  }

  const talentRegular = {
    getTalentId: () => 11,
    getRarity: () => 1,
    getIsEnabled: () => true,
    getIsUnitAlt: () => false,
    getBaseWeight: () => 10,
    getMaxStackCount: () => 1,
    getMutexGroupId: () => 0,
    getBuyPrice: () => 100,
    getBuyPriceIncrement: () => 0,
    getSellPrice: () => 50,
    getCoEnergyTypeId: () => 0,
    getConMinCoZoneRadius: () => null,
    getConMaxCoZoneRadius: () => null,
    getAdditionalPassiveSkillIdList: () => [],
    getAdditionalCopSkillIdList: () => [],
    getAdditionalScopSkillIdList: () => [],
  }
  const talentUnitAlt1 = {
    getTalentId: () => 201,
    getRarity: () => 2,
    getIsEnabled: () => true,
    getIsUnitAlt: () => true,
    getBaseWeight: () => 0,
    getMaxStackCount: () => 2,
    getMutexGroupId: () => 0,
    getBuyPrice: () => 150,
    getBuyPriceIncrement: () => 50,
    getSellPrice: () => 50,
    getCoEnergyTypeId: () => 0,
    getConMinCoZoneRadius: () => null,
    getConMaxCoZoneRadius: () => null,
    getAdditionalPassiveSkillIdList: () => [],
    getAdditionalCopSkillIdList: () => [],
    getAdditionalScopSkillIdList: () => [],
  }
  const talentUnitAlt2 = {
    getTalentId: () => 202,
    getRarity: () => 1,
    getIsEnabled: () => true,
    getIsUnitAlt: () => true,
    getBaseWeight: () => 0,
    getMaxStackCount: () => 1,
    getMutexGroupId: () => 88,
    getBuyPrice: () => 300,
    getBuyPriceIncrement: () => 0,
    getSellPrice: () => 100,
    getCoEnergyTypeId: () => 1,
    getConMinCoZoneRadius: () => null,
    getConMaxCoZoneRadius: () => null,
    getAdditionalPassiveSkillIdList: () => [],
    getAdditionalCopSkillIdList: () => [],
    getAdditionalScopSkillIdList: () => [],
  }
  const talentMutexOwner = {
    ...talentRegular,
    getTalentId: () => 12,
    getMutexGroupId: () => 88,
  }
  const talentWrongCo = {
    ...talentUnitAlt2,
    getTalentId: () => 203,
    getMutexGroupId: () => 0,
    getCoEnergyTypeId: () => 2,
  }
  const talentDisabled = {
    ...talentUnitAlt2,
    getTalentId: () => 204,
    getMutexGroupId: () => 0,
    getIsEnabled: () => false,
    getCoEnergyTypeId: () => 0,
  }
  const allTalents = [talentRegular, talentUnitAlt1, talentUnitAlt2, talentMutexOwner, talentWrongCo, talentDisabled]
  const talentMap = new Map(allTalents.map(t => [t.getTalentId(), t]))
  const fakeGameConfig = {
    getCoBasicCfg: () => ({ getName: () => 'TestCO', getCoEnergyTypeId: () => 1, getZoneRadius: () => 2 }),
    getRogueLikeTalentCfg: id => talentMap.get(id) ?? null,
    getAllRogueLikeTalentCfgArray: () => allTalents,
    getRogueLikeGlobalCfg: () => ({ getRerollBasePrice: () => 100, getRerollPriceIncrement: () => 50 }),
    getDefaultWeatherType: () => 1,
  }

  const origGetLevelMapRawData = provider.getLevelMapRawData
  const origGetCampaignInfo = provider.getCampaignInfo
  const origGetUserSave = provider.getUserSave
  const origUiPanel = internal.Ui_Components_UiPanel
  const origUiListItemRenderer = internal.Ui_Components_UiListItemRenderer
  const origGameConfigsProvider = internal.GameConfigs_Provider
  const origCosConstants = internal.Cos_Constants
  const origNumbersConstants = internal.Numbers_Constants
  const origNumbersUtils = internal.Numbers_Utils
  const origPlayersConstants = internal.Players_Constants
  const origGetShopUnitAlt = internal.RogueLike_Utils.getShopUnitAltTalentCfgArray
  const origCheckCoCompat = internal.RogueLike_Utils.checkIsCoCompatibleWithTalent
  const origCalcBuyPrice = internal.RogueLike_Utils.calculateTalentBuyPrice
  const origCheckSkillLimit = internal.RogueLike_Utils.checkWouldExceedAdditionalCoSkillLimit
  const origGetTalentName = internal.RogueLike_Utils.getTalentName
  const origGetTalentDesc = internal.RogueLike_Utils.getTalentDesc
  const origGetRarityName = internal.RogueLike_Utils.getRarityNameTextType
  const origGetRarityColor = internal.RogueLike_Utils.getRarityColor
  const origFormatOwned = internal.RogueLike_Utils.formatOwnedTalentCountText
  const origCalcReroll = internal.RogueLike_Utils.calculateShopRerollPrice
  const origCreateSkins = internal.RogueLike_Utils.createDefaultSkinIdArray

  Object.assign(internal, {
    Cos_Constants: { EnergyTypeId: { Dor: 1, Trilogy: 2 } },
    Numbers_Constants: { MaxInt32: 2147483647 },
    Numbers_Utils: { getValueInRange: ({ minValue, maxValue, rawValue }) => Math.max(minValue, Math.min(maxValue, rawValue)) },
    Players_Constants: { AdditionalCoSkillIdList: { MaxCount: 100 } },
    FloatText: { showLang: noop },
    GameConfigs_Provider: {
      getGameConfig: async () => fakeGameConfig,
      getLatestGameConfig: async () => fakeGameConfig,
    },
    Helpers_ImageSource: { getCoHead: () => '', getCoHeadFrame: () => '' },
    Lang_Constants: { UndefinedError: 'ERR' },
    Sounds_Constants: { ShortSfxCode: { ButtonCancel01: 1, ButtonNeutral01: 2 } },
    Sounds_SoundPlayer: { playShortSfx: noop },
    TaskObjectives_Utils: { trimAndClone: () => null },
    Ui_Components_UiListItemRenderer: { UiListItemRenderer: MockUiListItemRenderer },
    Ui_Components_UiPanel: { UiPanel: MockUiPanel },
    WarRules_Utils_CommonData: { getPlayerRule: () => ({ getTeamIndex: () => 1, getRlwAiCoId: () => null }) },
  })
  internal.Lang_Utils.getLanguageText = () => 'TestMap'
  internal.RogueLike_Utils.getTalentName = (_gc, cfg) => `T${cfg.getTalentId()}`
  internal.RogueLike_Utils.getTalentDesc = (_gc, cfg) => `D${cfg.getTalentId()}`
  internal.RogueLike_Utils.getRarityNameTextType = r => `R${r}`
  internal.RogueLike_Utils.getRarityColor = () => 0xFFFFFF
  internal.RogueLike_Utils.formatOwnedTalentCountText = (c, m) => `${c}/${m}`
  internal.RogueLike_Utils.calculateShopRerollPrice = (_g, count) => 100 + count * 50
  internal.RogueLike_Utils.createDefaultSkinIdArray = n => Array.from({ length: n }, (_, i) => i + 1)

  const compiled = ts.transpileModule(
    readFileSync(new URL('../src/rogueLike/views/RlwCampPanel.ts', import.meta.url), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const context = {
    exports: {},
    require(specifier) {
      if (/\/internal(?:Legacy)?(?:\.ts)?$/.test(specifier)) return internal
      assert.match(specifier, /\/proto\//)
      return proto
    },
  }
  vm.runInNewContext(compiled, context)

  const campPanel = new context.exports.Panel()
  campPanel.setPanelConfig('RlwCampPanel')
  for (const key of [
    '_btnBack', '_groupNavigator', '_labelSinglePlayer', '_labelRogueLike', '_labelCamp',
    '_btnAllTalents', '_labelProgress', '_groupCo', '_imgCoHead', '_labelCoName', '_labelGold', '_labelTotalScore',
    '_groupTalent', '_labelOwnedTitle', '_btnToggleOwnedListMode', '_labelNoOwned', '_listOwnedTalent', '_listOwnedTalentBrief',
    '_groupMain', '_btnToggleRightMode', '_groupNextLevel', '_listStageLevel', '_groupLevelDetail', '_zoomMap',
    '_labelLevelName', '_groupDifficultyButtons', '_btnDiff1', '_btnDiff2', '_btnDiff3', '_btnDiff4',
    '_labelRuleMetrics', '_labelLevelIntel', '_labelForcesTitle', '_listForce', '_groupBattleActions',
    '_btnStartLevel', '_btnLoadWarSave', '_btnRestartLevel', '_btnAbandonRun',
  ]) {
    campPanel[key] = makeUiStub()
  }
  campPanel._labelRightTitle = makeTrackedLabel()
  campPanel._groupShop = { visible: null, setIsVisible(v) { this.visible = v } }
  campPanel._labelNoShopItems = makeTrackedLabel()
  campPanel._listShopTalent = makeTrackedList()
  campPanel._listUnitAltTalent = makeTrackedList()
  campPanel._groupShopActions = makeTrackedLayout()
  campPanel._btnReroll = makeTrackedBtn()
  campPanel._btnToggleUnitAltShop = makeTrackedBtn()
  campPanel.updateOnLoadedSkin()

  try {
    const ws = proto.WorldSave.fromJson({
      rlwCampaignId: 1,
      configVersion: 'D0000000',
      phase: internal.RogueLike_Constants.RunPhase.InWar,
      timestamp: 900,
      coId: 101,
      lockedCoEnergyTypeId: 1,
      gold: 500,
      currentLevelId: 1,
      activeWarSignature: 'sig-war-1',
      lastClearedDifficultyId: 1,
      ownedTalentArray: [
        { talentId: 201, count: 1 },
        { talentId: 12, count: 1 },
      ],
      shopTalentItemArray: [{ talentId: 11, isSold: false }],
    })
    const warSave = proto.WarSave.fromJson({
      timestamp: 901,
      warSignature: 'sig-war-1',
      compressedWarData: new Uint8Array([1]),
    })
    provider.getUserSave = async () => ({ worldSave: ws, warSave })
    provider.getCampaignInfo = async () => proto.RlwCampaignInfo.fromJson({
      rlwCampaignId: 1,
      enabledLevelIdArray: [1],
    })
    provider.getLevelMapRawData = async () => null

    await campPanel.open()
    // InWar opens in Level view; switch to Shop view via _btnToggleRightMode
    assert.equal(campPanel._labelRightTitle.langText, 'RlwLevel')
    campPanel._onTouchedBtnToggleRightMode()
    await new Promise(resolve => setTimeout(resolve, 0))

    // In regular Shop view: reroll + unit-alt toggle side-by-side
    assert.equal(campPanel._labelRightTitle.langText, 'RlwTalentShop')
    assert.equal(campPanel._listShopTalent.visible, true)
    assert.equal(campPanel._listUnitAltTalent.visible, false)
    assert.equal(campPanel._btnReroll.visible, true)
    assert.equal(campPanel._btnToggleUnitAltShop.langText, 'RlwUnitAltShop')
    assert.deepEqual(campPanel._groupShopActions.items, [campPanel._btnReroll, campPanel._btnToggleUnitAltShop])

    // Click Unit Alt entry button beside reroll -> switches to 部队改造专区
    const toggleListener = campPanel._uiListeners.find(v => v.ui === campPanel._btnToggleUnitAltShop)
    assert.ok(toggleListener, '_btnToggleUnitAltShop listener must be registered')
    toggleListener.callback.call(campPanel)
    await new Promise(resolve => setTimeout(resolve, 0))

    assert.equal(campPanel._labelRightTitle.langText, 'RlwUnitAltShop')
    assert.equal(campPanel._listShopTalent.visible, false)
    assert.equal(campPanel._listUnitAltTalent.visible, true)
    assert.equal(campPanel._btnReroll.visible, false)
    assert.equal(campPanel._btnToggleUnitAltShop.langText, 'RlwTalentShop')
    assert.deepEqual(campPanel._groupShopActions.items, [campPanel._btnToggleUnitAltShop])

    // Verify sorted order (rarity 1 id 202 before rarity 2 id 201; 203 wrong CO and 204 disabled excluded)
    assert.deepEqual(Array.from(campPanel._listUnitAltTalent.data, d => d.talentId), [202, 201])
    assert.equal(campPanel._listUnitAltTalent.data[0].hasMutexConflict, true)
    assert.equal(campPanel._listUnitAltTalent.data[1].hasMutexConflict, false)
    assert.equal(campPanel._listUnitAltTalent.data[1].ownedCount, 1)

    // Render card for talent 202 (mutex conflict -> disabled) and 201 (owned 1, price = 150 + 50 = 200 <= 500 -> enabled)
    const UnitAltRenderer = campPanel._listUnitAltTalent.rendererCls
    const rConflict = new UnitAltRenderer()
    rConflict._labelRarity = makeTrackedLabel()
    rConflict._labelName = makeTrackedLabel()
    rConflict._labelOwnedCount = makeTrackedLabel()
    rConflict._labelDesc = makeTrackedLabel()
    rConflict._btnBuy = makeTrackedBtn()
    rConflict.updateOnLoadedSkin()
    rConflict._openData = campPanel._listUnitAltTalent.data[0]
    rConflict._doApplyOpenData()
    assert.equal(rConflict._btnBuy.touchEnabled, false)

    const rBuyable = new UnitAltRenderer()
    rBuyable._labelRarity = makeTrackedLabel()
    rBuyable._labelName = makeTrackedLabel()
    rBuyable._labelOwnedCount = makeTrackedLabel()
    rBuyable._labelDesc = makeTrackedLabel()
    rBuyable._btnBuy = makeTrackedBtn()
    rBuyable.updateOnLoadedSkin()
    rBuyable._openData = campPanel._listUnitAltTalent.data[1]
    rBuyable._doApplyOpenData()
    assert.equal(rBuyable._btnBuy.touchEnabled, true)
    assert.equal(rBuyable._btnBuy.text, 'RlwBuy (200)')

    // Clicking buy while WarSave is active prompts A1042 confirmation, then sends MsgRlwShopBuyUnitAltTalent(201)
    resetEvents()
    rBuyable._uiListeners.find(v => v.ui === rBuyable._btnBuy).callback.call(rBuyable)
    assert.equal(openedPanels.length, 1)
    assert.equal(openedPanels[0].panel, 'CommonConfirmPanel')
    assert.equal(openedPanels[0].data.getContent(), 'A1042')
    openedPanels[0].data.callback()
    assert.ok(sentMessages.some(m => m.MsgRlwShopBuyUnitAltTalent?.c?.talentId === 201))

    // Toggling back returns to regular Shop view
    toggleListener.callback.call(campPanel)
    await new Promise(resolve => setTimeout(resolve, 0))
    assert.equal(campPanel._labelRightTitle.langText, 'RlwTalentShop')
    assert.equal(campPanel._listShopTalent.visible, true)
    assert.equal(campPanel._btnReroll.visible, true)
    assert.deepEqual(campPanel._groupShopActions.items, [campPanel._btnReroll, campPanel._btnToggleUnitAltShop])

    await campPanel.close()
  } finally {
    provider.getLevelMapRawData = origGetLevelMapRawData
    provider.getCampaignInfo = origGetCampaignInfo
    provider.getUserSave = origGetUserSave
    internal.Ui_Components_UiPanel = origUiPanel
    internal.Ui_Components_UiListItemRenderer = origUiListItemRenderer
    internal.GameConfigs_Provider = origGameConfigsProvider
    internal.Cos_Constants = origCosConstants
    internal.Numbers_Constants = origNumbersConstants
    internal.Numbers_Utils = origNumbersUtils
    internal.Players_Constants = origPlayersConstants
    internal.RogueLike_Utils.getShopUnitAltTalentCfgArray = origGetShopUnitAlt
    internal.RogueLike_Utils.checkIsCoCompatibleWithTalent = origCheckCoCompat
    internal.RogueLike_Utils.calculateTalentBuyPrice = origCalcBuyPrice
    internal.RogueLike_Utils.checkWouldExceedAdditionalCoSkillLimit = origCheckSkillLimit
    internal.RogueLike_Utils.getTalentName = origGetTalentName
    internal.RogueLike_Utils.getTalentDesc = origGetTalentDesc
    internal.RogueLike_Utils.getRarityNameTextType = origGetRarityName
    internal.RogueLike_Utils.getRarityColor = origGetRarityColor
    internal.RogueLike_Utils.formatOwnedTalentCountText = origFormatOwned
    internal.RogueLike_Utils.calculateShopRerollPrice = origCalcReroll
    internal.RogueLike_Utils.createDefaultSkinIdArray = origCreateSkins
  }
})
