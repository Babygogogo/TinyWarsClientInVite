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
    'RogueLike/OwnedTalentData',
    'Leaderboard/LbRlwCampaign',
    'SinglePlayerMode/SpmWarSaveSlotExtraData',
    'WarSerialization/SerialWar',
    'Map/MapRawData',
    'Map/RogueLikeMapData',
    'Map/RlwDifficultyRuleData',
  ]) {
    Object.assign(proto, await module(fileURLToPath(new URL(`../src/proto/schema/CommonProto/${name}.ts`, import.meta.url))))
  }
  const msgSchemas = {
    MsgRlwGetCampaignInfoS: 'NetMessage/MsgRlwGetCampaignInfo/S',
    MsgRmCreateLevelS: 'NetMessage/MsgRmCreateLevel/S',
    MsgRmSetLevelStageIndexS: 'NetMessage/MsgRmSetLevelStageIndex/S',
  }
  for (const [alias, name] of Object.entries(msgSchemas)) {
    const mod = await module(fileURLToPath(new URL(`../src/proto/schema/CommonProto/${name}.ts`, import.meta.url)))
    proto[alias] = mod.S
  }

  const noop = () => {}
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
  const openedPanels = []
  const closedPanels = []
  const storedUserSaves = new Map()
  const panelDict = {
    CommonAlertPanel: 'CommonAlertPanel',
    CommonBlockPanel: 'CommonBlockPanel',
    CommonConfirmPanel: 'CommonConfirmPanel',
    CommonCoInfoPanel: 'CommonCoInfoPanel',
    RlwAllTalentListPanel: 'RlwAllTalentListPanel',
    RlwCampaignListPanel: 'RlwCampaignListPanel',
    RlwOwnedTalentListPanel: 'RlwOwnedTalentListPanel',
    RlwPostBattleConfirmPanel: 'RlwPostBattleConfirmPanel',
    RlwTalentRewardPanel: 'RlwTalentRewardPanel',
    RlwRunSummaryPanel: 'RlwRunSummaryPanel',
  }

  class MockUiPanel {
    _panelConfig = null
    _isOpened = false
    _uiListeners = []
    _notifyListeners = []
    setPanelConfig(cfg) { this._panelConfig = cfg }
    _getIsOpened() { return this._isOpened }
    _setUiListenerArray(list) { this._uiListeners = list }
    _setNotifyListenerArray(list) { this._notifyListeners = list }
    _enableKeyEscapeToClosePanel() {}
    _setIsTouchMaskEnabled() {}
    _setIsCloseOnTouchedMask() {}
    _enableDefaultOpenAndCloseAnimation() {}
    async open() {
      this._isOpened = true
      await this._doApplyOpenData()
    }
    async closePanel() {
      this._isOpened = false
      await this._onClosed()
    }
    async _doApplyOpenData() {}
    async _onClosed() {}
  }

  class MockUiListItemRenderer {
    _openData = null
    _uiListeners = []
    _notifyListeners = []
    _alpha = 1
    _setUiListenerArray(list) { this._uiListeners = list }
    _setNotifyListenerArray(list) { this._notifyListeners = list }
    _applySettingsForWholeTouch() {}
    getOpenData() { return this._openData }
    setOpenData(data) {
      this._openData = data
      this._doApplyOpenData()
    }
    _doApplyOpenData() {}
    setAlpha(a) { this._alpha = a }
    updateOnLoadedSkin() {}
    onItemTapEvent() {}
  }

  const fakeGameConfig = {
    getCoBasicCfg: id => ({ getName: () => `CO#${id}`, getCoEnergyTypeId: () => 1 }),
    getRogueLikeTalentCfg: () => null,
    getRogueLikeGlobalCfg: () => ({ getRerollBasePrice: () => 100, getRerollPriceIncrement: () => 50 }),
    getDefaultWeatherType: () => 1,
  }

  const internal = {
    Egret_Egret: { setTimeout: () => 0, clearTimeout: noop },
    Timer_TimerModel: { getServerTimestamp: () => 1000, wait: async () => {} },
    Tween_Executor: { Executor: { reset: noop } },
    FloatText: { showLang: noop },
    Sounds_Constants: { ShortSfxCode: { ButtonCancel01: 1, ButtonNeutral01: 2 } },
    Sounds_SoundPlayer: { playShortSfx: noop },
    Helpers_ImageSource: { getCoHead: () => '', getCoHeadFrame: () => '' },
    Helpers_Misc: {
      getExisted(value, code) {
        if (value == null) throw Object.assign(new Error('Missing value'), { errorCode: code })
        return value
      },
      newError: (message, code) => Object.assign(new Error(message), { errorCode: code }),
      createLazyFunc: fn => { let v; return () => v ??= fn() },
    },
    Helpers_Gzip: { compress: b => b, decompress: b => b },
    Helpers_GameFlow: { gotoRlwCampPanel: noop, gotoRlwCampaignListPanel: noop, gotoSinglePlayerWar: noop },
    GameConfigs_Provider: {
      getGameConfig: async () => fakeGameConfig,
      getLatestGameConfig: async () => fakeGameConfig,
    },
    GamePanels_Dict: { getDict: () => panelDict },
    GamePanels_Manager: {
      openPanel(panel, data) { openedPanels.push({ panel, data }) },
      closePanel(panel) { closedPanels.push(panel) },
      checkIsPanelOpen: () => false,
    },
    Lang_Constants: { UndefinedError: 'ERR' },
    Lang_TextType: { TextType: new Proxy({}, { get: (_t, key) => String(key) }) },
    Lang_Utils: {
      getText: key => String(key),
      getErrorText: code => `ERR:${code}`,
      getLanguageText: ({ textArray } = {}) => textArray?.[0]?.getText?.() ?? textArray?.[0]?.text ?? null,
      getCoEnergyTypeName: () => 'DoR',
      getWeatherName: () => 'Clear',
      getTextForYesOrNo: v => (v ? 'Yes' : 'No'),
      getPlayerForceName: i => `P${i}`,
      getPlayerTeamName: i => `T${i}`,
    },
    TaskObjectives_Utils: { trimAndClone: () => null },
    WarRules_Utils_CommonData: { getPlayerRule: () => ({ getTeamIndex: () => 1, getRlwAiCoId: () => null }) },
    Ui_Components_UiPanel: { UiPanel: MockUiPanel },
    Ui_Components_UiListItemRenderer: { UiListItemRenderer: MockUiListItemRenderer },
    Ui_Types_UiVerticalAlign: { UiVerticalAlign: { Top: 0, Middle: 1, Bottom: 2 } },
    Users_Model: { getSelfUserId: () => 2000101 },
    Logger: { warn: () => {}, log: () => {}, error: () => {} },
    SinglePlayerWars_ProviderForDualWars: { getInnerWarForOuterWar: () => null },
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
      mapRpcResult: (res, map) => {
        if (res.ok) return { ok: true, data: map(res.data) }
        if (res.reason === 'serverError') return { ok: false, reason: 'serverError', errorCode: res.errorCode }
        return res
      },
      addPushListeners(list) {
        for (const item of list) registeredListeners.set(item.msgCode, item.callback)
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
        return { ok: false, reason: 'disconnected' }
      },
    },
    Notifications_Dispatcher: {
      addEventListeners(list, thisObj) { notifyListeners.push(...list.map(l => ({ ...l, thisObj }))) },
      dispatch(type, payload) {
        dispatched.push({ type, payload })
        for (const l of notifyListeners) {
          if (l.type === type) l.callback.call(l.thisObj, payload)
        }
      },
    },
    Urls_Utils: { checkIsValidHttp: () => true },
    Utils_ClientErrorCode: { ClientErrorCode: { NoError: 0 } },
  }

  const files = [
    ['Numbers_Constants', 'numbers/Constants'],
    ['Numbers_Utils', 'numbers/Utils'],
    ['Helpers_Collection', 'helpers/Collection'],
    ['ForceSkins_Constants', 'forceSkins/Constants'],
    ['Cos_Constants', 'cos/Constants'],
    ['Players_Constants', 'players/Constants'],
    ['Players_Utils_Common', 'players/utils/Common'],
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
    ['RogueLike_Managements_Gateway', 'rogueLike/managements/Gateway'],
    ['RogueLike_Managements_Provider', 'rogueLike/managements/Provider'],
    ['RogueLike_Views_RlwCampPanel', 'rogueLike/views/RlwCampPanel'],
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
  internal.RogueLike_Managements_Gateway.init()

  return {
    proto,
    internal,
    sentMessages,
    registeredListeners,
    rpcResponders,
    dispatched,
    openedPanels,
    closedPanels,
    resetEvents() {
      sentMessages.length = 0
      dispatched.length = 0
      openedPanels.length = 0
      closedPanels.length = 0
    },
  }
})()

const makeUiStub = () => ({
  visible: true,
  alpha: 1,
  text: '',
  textColor: 0xFFFFFF,
  setLangText(v) { this.text = String(v) },
  setText(v) { this.text = String(v) },
  setIsVisible(v) { this.visible = v },
  setIsTouchEnabled() {},
  setAlpha(a) { this.alpha = a },
  setTextColor(c) { this.textColor = c },
  loadSource() {},
  arrangeItems() {},
  removeAllItems() {},
  addItem() {},
  scrollTop() {},
  clearMap() {},
  showMapByMapData() {},
  setItemRendererClass(cls) { this.rendererClass = cls },
  async bindData(arr) { this.items = arr },
})

const makeTrackedList = () => {
  const list = {
    visible: true,
    rendererClass: null,
    items: [],
    setIsVisible(v) { this.visible = v },
    setItemRendererClass(cls) { this.rendererClass = cls },
    async bindData(arr) { this.items = arr },
    async removeAllItems() { this.items = [] },
  }
  return list
}

const makeMapRawData = (proto, levelId, name, diffIds = [1, 2]) => proto.MapRawData.fromJson({
  playersCountUnneutral: 2,
  mapNameArray: [{ languageType: 1, text: name }],
  templateWarRuleArray: diffIds.map((d, i) => ({
    ruleId: i,
    warRuleCommonData: { hasFogByDefault: false, defaultWeatherType: 1 },
  })),
  rogueLikeMapData: {
    rlwCampaignId: 1,
    levelId,
    revision: 1,
    difficultyRuleArray: diffIds.map((d, i) => ({
      difficultyId: d,
      templateWarRuleId: i,
      standardTurns: 10,
      standardOperationsCount: 50,
      scoreMultiplierPct: 100,
      guaranteedScore: 1000,
    })),
  },
})

test('RogueLike_Utils stage helpers handle legacy linear campaigns, custom branching, and empty stage skipping', async () => {
  const { proto, internal } = await runtime
  const Utils = internal.RogueLike_Utils

  // Legacy campaign without levelStageArray falls back to 1..N in allLevelIdArray order
  const legacyCampaign = proto.RlwCampaignInfo.fromJson({
    rlwCampaignId: 1,
    allLevelIdArray: [10, 20, 30],
    enabledLevelIdArray: [10, 30],
  })
  assert.equal(Utils.getLevelStageIndex(legacyCampaign, 10), 1)
  assert.equal(Utils.getLevelStageIndex(legacyCampaign, 20), 2)
  assert.equal(Utils.getLevelStageIndex(legacyCampaign, 30), 3)
  assert.equal(Utils.getMaxStageIndex(legacyCampaign), 3)
  assert.deepEqual(
    JSON.parse(JSON.stringify(Utils.getActiveStages(legacyCampaign).map(s => ({ stageIndex: s.stageIndex, levelIdArray: s.levelIdArray })))),
    [
      { stageIndex: 1, levelIdArray: [10] },
      { stageIndex: 3, levelIdArray: [30] },
    ],
  )

  // Branching campaign with gaps & disabled stage 2
  const branchCampaign = proto.RlwCampaignInfo.fromJson({
    rlwCampaignId: 2,
    allLevelIdArray: [1, 2, 3, 4, 5],
    enabledLevelIdArray: [1, 3, 4, 5],
    levelStageArray: [
      { levelId: 1, stageIndex: 1 },
      { levelId: 2, stageIndex: 2 },
      { levelId: 3, stageIndex: 3 },
      { levelId: 4, stageIndex: 3 },
      { levelId: 5, stageIndex: 5 },
    ],
  })
  assert.deepEqual(
    JSON.parse(JSON.stringify(Utils.getActiveStages(branchCampaign).map(s => ({ stageIndex: s.stageIndex, levelIdArray: s.levelIdArray })))),
    [
      { stageIndex: 1, levelIdArray: [1] },
      { stageIndex: 3, levelIdArray: [3, 4] },
      { stageIndex: 5, levelIdArray: [5] },
    ],
  )

  // Sorting in management panel: (stageIndex ASC, levelId ASC)
  const unsortedCampaign = proto.RlwCampaignInfo.fromJson({
    rlwCampaignId: 3,
    allLevelIdArray: [1, 2, 3, 4],
    levelStageArray: [
      { levelId: 1, stageIndex: 3 },
      { levelId: 2, stageIndex: 1 },
      { levelId: 3, stageIndex: 2 },
      { levelId: 4, stageIndex: 1 },
    ],
  })
  assert.deepEqual(Array.from(Utils.getSortedAllLevelIdArray(unsortedCampaign)), [2, 4, 3, 1])

  // WorldSave stage resolution (explicit & legacy fallback) & progress
  const wsExplicit = proto.WorldSave.fromJson({
    rlwCampaignId: 2,
    phase: internal.RogueLike_Constants.RunPhase.LevelReady,
    currentStageIndex: 3,
    currentLevelId: 3,
    clearedLevelRecordArray: [{ levelId: 1, levelRevision: 1, difficultyId: 1, score: 1000 }],
  })
  assert.equal(Utils.resolveCurrentStageIndex(branchCampaign, wsExplicit), 3)
  assert.deepEqual(Array.from(Utils.getCandidateLevelIdArrayForCurrentStage(branchCampaign, wsExplicit)), [3, 4])
  assert.deepEqual(JSON.parse(JSON.stringify(Utils.getStageProgress(branchCampaign, wsExplicit))), { currentStageOrder: 2, totalStages: 3 })

  const wsLegacy = proto.WorldSave.fromJson({
    rlwCampaignId: 2,
    phase: internal.RogueLike_Constants.RunPhase.LevelReady,
    currentLevelId: 4,
  })
  assert.equal(Utils.resolveCurrentStageIndex(branchCampaign, wsLegacy), 3)
  assert.deepEqual(Array.from(Utils.getCandidateLevelIdArrayForCurrentStage(branchCampaign, wsLegacy)), [3, 4])
})

test('Provider & Gateway update RlwCampaignInfo.levelStageArray on MsgRmCreateLevel and MsgRmSetLevelStageIndex', async () => {
  const { proto, internal, rpcResponders, sentMessages, dispatched, resetEvents } = await runtime
  resetEvents()

  const campaignInfo = proto.RlwCampaignInfo.fromJson({
    rlwCampaignId: 9,
    allLevelIdArray: [1, 2],
    enabledLevelIdArray: [1, 2],
    nextLevelId: 3,
    levelStageArray: [
      { levelId: 1, stageIndex: 1 },
      { levelId: 2, stageIndex: 1 },
    ],
  })
  internal.RogueLike_Mains_Provider.updateOnMsgRlwGetCampaignInfo(
    proto.MsgRlwGetCampaignInfoS.fromJson({
      errorCode: 0,
      rlwCampaignId: 9,
      campaignInfo: campaignInfo.toJson(),
    }),
  )

  // MsgRmCreateLevel RPC updates levelStageArray with stageIndex
  rpcResponders.set('MsgRmCreateLevel', () => ({
    ok: true,
    data: proto.MsgRmCreateLevelS.fromJson({
      errorCode: 0,
      rlwCampaignId: 9,
      levelId: 3,
      stageIndex: 2,
    }),
  }))
  await internal.RogueLike_Managements_Gateway.reqRmCreateLevel(9)
  const cachedAfterCreate = await internal.RogueLike_Mains_Provider.getCampaignInfo(9)
  assert.equal(internal.RogueLike_Utils.getLevelStageIndex(cachedAfterCreate, 3), 2)

  // reqRmSetLevelStageIndex RPC updates stageIndex
  rpcResponders.set('MsgRmSetLevelStageIndex', () => ({
    ok: true,
    data: proto.MsgRmSetLevelStageIndexS.fromJson({
      errorCode: 0,
      rlwCampaignId: 9,
      levelId: 3,
      stageIndex: 5,
    }),
  }))
  await internal.RogueLike_Managements_Gateway.reqRmSetLevelStageIndex(9, 3, 5)
  assert.equal(sentMessages.at(-1).MsgRmSetLevelStageIndex.c.stageIndex, 5)
  const cachedAfterSet = await internal.RogueLike_Mains_Provider.getCampaignInfo(9)
  assert.equal(internal.RogueLike_Utils.getLevelStageIndex(cachedAfterSet, 3), 5)
  assert.ok(dispatched.some(e => e.type === 'MsgRmSetLevelStageIndex'))
})

test('RlwCampPanel displays stage branches, switches previews, confirms overwriting sibling war save, and sends levelId', async () => {
  const { proto, internal, sentMessages, openedPanels, resetEvents } = await runtime
  resetEvents()

  const provider = internal.RogueLike_Mains_Provider
  const origGetUserSave = provider.getUserSave
  const origGetCampaignInfo = provider.getCampaignInfo
  const origGetLevelMapRawData = provider.getLevelMapRawData

  const campaignInfo = proto.RlwCampaignInfo.fromJson({
    rlwCampaignId: 1,
    allLevelIdArray: [1, 2, 3, 4],
    enabledLevelIdArray: [1, 2, 3, 4],
    levelStageArray: [
      { levelId: 1, stageIndex: 1 },
      { levelId: 2, stageIndex: 2 },
      { levelId: 3, stageIndex: 2 },
      { levelId: 4, stageIndex: 3 },
    ],
  })
  const map1 = makeMapRawData(proto, 1, 'Stage 1 Map', [1])
  const map2 = makeMapRawData(proto, 2, 'Branch Alpha', [1, 2])
  const map3 = makeMapRawData(proto, 3, 'Branch Beta', [3, 4])
  const mapMap = new Map([[1, map1], [2, map2], [3, map3]])

  let currentWorldSave = proto.WorldSave.fromJson({
    rlwCampaignId: 1,
    configVersion: 'D0000000',
    phase: internal.RogueLike_Constants.RunPhase.InWar,
    timestamp: 1000,
    coId: 10001,
    lockedCoEnergyTypeId: 1,
    currentStageIndex: 2,
    currentLevelId: 2,
    currentLevelRevision: 1,
    currentDifficultyId: 2,
    activeWarSignature: 'sig-branch-2',
    clearedLevelRecordArray: [{ levelId: 1, levelRevision: 1, difficultyId: 1, score: 1000 }],
  })
  let currentWarSave = proto.WarSave.fromJson({
    timestamp: 1000,
    warSignature: 'sig-branch-2',
    compressedWarData: new Uint8Array([1, 2, 3]),
  })

  provider.getUserSave = async () => ({ worldSave: currentWorldSave, warSave: currentWarSave })
  provider.getCampaignInfo = async () => campaignInfo
  provider.getLevelMapRawData = async (_cid, lid) => mapMap.get(lid) ?? null

  const campPanel = new internal.RogueLike_Views_RlwCampPanel.Panel()
  campPanel.setPanelConfig('RlwCampPanel')
  for (const key of [
    '_btnBack', '_groupNavigator', '_labelSinglePlayer', '_labelRogueLike', '_labelCamp', '_btnAllTalents',
    '_labelProgress', '_groupCo', '_imgCoHead', '_labelCoName', '_labelGold', '_labelTotalScore',
    '_groupTalent', '_labelOwnedTitle', '_btnToggleOwnedListMode', '_labelNoOwned', '_listOwnedTalent', '_listOwnedTalentBrief',
    '_groupMain', '_labelRightTitle', '_btnToggleRightMode', '_groupShop', '_labelNoShopItems',
    '_listShopTalent', '_listUnitAltTalent', '_groupShopActions', '_btnReroll', '_btnToggleUnitAltShop',
    '_groupNextLevel', '_groupLevelDetail', '_zoomMap', '_labelLevelName', '_groupDifficultyButtons',
    '_btnDiff1', '_btnDiff2', '_btnDiff3', '_btnDiff4', '_labelRuleMetrics', '_labelLevelIntel',
    '_labelForcesTitle', '_listForce', '_groupBattleActions', '_btnStartLevel', '_btnLoadWarSave',
    '_btnRestartLevel', '_btnAbandonRun',
  ]) {
    campPanel[key] = makeUiStub()
  }
  campPanel._listStageLevel = makeTrackedList()
  campPanel._btnStartLevel = makeUiStub()
  campPanel._btnLoadWarSave = makeUiStub()
  campPanel._btnRestartLevel = makeUiStub()
  const battleActions = []
  campPanel._groupBattleActions = {
    removeAllItems() { battleActions.length = 0 },
    addItem(item) { battleActions.push(item) },
    arrangeItems() {},
  }
  const detailSizerAdds = []
  campPanel._groupLevelDetail = {
    checkAndInitSizerInfo: () => ({ addSizerOptions(opts) { detailSizerAdds.push(opts) } }),
  }

  try {
    campPanel.updateOnLoadedSkin()
    await campPanel.open()

    // Multi-branch stage 2 shows 2 candidates with active-war mark on level 2
    assert.equal(campPanel._listStageLevel.visible, true)
    assert.equal(campPanel._listStageLevel.items.length, 2)
    assert.deepEqual(
      JSON.parse(JSON.stringify(campPanel._listStageLevel.items.map(i => ({
        levelId: i.levelId,
        isSelected: i.isSelected,
        hasActiveWarSave: i.hasActiveWarSave,
      })))),
      [
        { levelId: 2, isSelected: true, hasActiveWarSave: true },
        { levelId: 3, isSelected: false, hasActiveWarSave: false },
      ],
    )
    assert.equal(detailSizerAdds.at(-1).verticalAlign.offset, 32)
    assert.ok(battleActions.includes(campPanel._btnLoadWarSave))
    assert.ok(battleActions.includes(campPanel._btnRestartLevel))

    // StageLevelRenderer renders active war marker on branch 2
    const Renderer = campPanel._listStageLevel.rendererClass
    const renderer = new Renderer()
    renderer._imgBg = makeUiStub()
    renderer._labelName = makeUiStub()
    renderer.setOpenData(campPanel._listStageLevel.items[0])
    assert.equal(renderer._labelName.text, '▶ Branch Alpha')

    // Switch preview to branch 3 (no war save on branch 3 -> shows Start Level)
    await campPanel.selectStageLevel(3)
    assert.equal(campPanel._listStageLevel.items[0].isSelected, false)
    assert.equal(campPanel._listStageLevel.items[1].isSelected, true)
    assert.ok(battleActions.includes(campPanel._btnStartLevel))
    assert.equal(battleActions.includes(campPanel._btnLoadWarSave), false)
    assert.equal(campPanel._btnDiff1.visible, false)
    assert.equal(campPanel._btnDiff3.visible, true)

    // Clicking Start Level on branch 3 prompts RlwConfirmSwitchBranch because branch 2 has active war save
    const startListener = campPanel._uiListeners.find(v => v.ui === campPanel._btnStartLevel)
    startListener.callback.call(campPanel)
    assert.equal(openedPanels.length, 1)
    assert.equal(openedPanels[0].panel, 'CommonConfirmPanel')
    assert.equal(openedPanels[0].data.getContent(), 'RlwConfirmSwitchBranch')

    // Confirming overwrite sends MsgRlwStartLevel with levelId = 3
    openedPanels[0].data.callback()
    const startReq = sentMessages.at(-1).MsgRlwStartLevel.c
    assert.equal(startReq.levelId, 3)
    assert.equal(startReq.difficultyId, 3)

    // Single-level stage 1 hides _listStageLevel and sets offset 0
    currentWorldSave = proto.WorldSave.fromJson({
      rlwCampaignId: 1,
      configVersion: 'D0000000',
      phase: internal.RogueLike_Constants.RunPhase.LevelReady,
      timestamp: 1001,
      coId: 10001,
      lockedCoEnergyTypeId: 1,
      currentStageIndex: 1,
      currentLevelId: 1,
    })
    currentWarSave = null
    await campPanel.open()
    assert.equal(campPanel._listStageLevel.visible, false)
    assert.equal(campPanel._listStageLevel.items.length, 0)
    assert.equal(detailSizerAdds.at(-1).verticalAlign.offset, 0)
  } finally {
    await campPanel.closePanel()
    provider.getUserSave = origGetUserSave
    provider.getCampaignInfo = origGetCampaignInfo
    provider.getLevelMapRawData = origGetLevelMapRawData
  }
})
