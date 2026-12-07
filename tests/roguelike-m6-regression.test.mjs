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
    'RogueLike/PendingLevelClear',
    'Leaderboard/LbRlwCampaign',
    'SinglePlayerMode/SpmWarSaveSlotExtraData',
    'WarSerialization/SerialWar',
    'Map/MapRawData',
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
  ]) {
    Object.assign(proto, await module(fileURLToPath(new URL(`../src/proto/schema/CommonProto/${name}.ts`, import.meta.url))))
  }

  let selfUserId = 2000101
  const sentMessages = []
  const registeredListeners = new Map()
  const notifyListeners = []
  const dispatched = []
  const storedUserSaves = new Map()
  const openedPanels = []
  const closedPanels = []
  const flowEvents = []
  let serverWorldSaveForPoll = null
  let serverWarSaveForPoll = null

  const panelDict = {
    CommonBlockPanel: 'CommonBlockPanel',
    CommonAlertPanel: 'CommonAlertPanel',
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
      unloadAllWarsAndOpenCommonPanels: () => flowEvents.push('unloadAllWarsAndOpenCommonPanels'),
    },
    GamePanels_Dict: {
      getDict: () => panelDict,
    },
    GamePanels_Manager: {
      openPanel(panel, data) {
        openedPanels.push({ panel, data })
      },
      closePanel(panel) {
        closedPanels.push(panel)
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
    SinglePlayerWars_ProviderForDualWars: {
      getInnerWarForOuterWar: () => null,
    },
    LocalData_Storage: {
      StoreRlwMapRawData: {
        getData: async () => null,
        setData: async () => {},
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
      addListeners(list) {
        for (const item of list) {
          registeredListeners.set(item.msgCode, item.callback)
        }
      },
      send(msg) {
        sentMessages.push(msg)
        if (msg.MsgRlwGetUserSaveTimestamps != null) {
          queueMicrotask(() => {
            const wsTs = serverWorldSaveForPoll?.getTimestamp() ?? 0
            const warTs = serverWarSaveForPoll?.getTimestamp() ?? 0
            registeredListeners.get(internal.Networks_MessageCodes.MessageCodes.MsgRlwGetUserSaveTimestamps)?.({
              data: {
                getErrorCode: () => 0,
                getWorldSaveTimestamp: () => wsTs,
                getWarSaveTimestamp: () => warTs,
              },
            })
          })
        } else if (msg.MsgRlwGetUserSaveFullData != null) {
          queueMicrotask(() => {
            registeredListeners.get(internal.Networks_MessageCodes.MessageCodes.MsgRlwGetUserSaveFullData)?.({
              data: {
                getErrorCode: () => 0,
                getWorldSave: () => serverWorldSaveForPoll,
                getWarSave: () => serverWarSaveForPoll,
              },
            })
          })
        }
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
            l.callback.call(l.thisObj, { data: payload })
          }
        }
      },
    },
  }

  const files = [
    ['Utils_ServerErrorCode', 'utils/ServerErrorCode'],
    ['Networks_MessageCodes', 'networks/MessageCodes'],
    ['AuxiliaryTypes_CachedDataAccessor', 'auxiliaryTypes/CachedDataAccessor'],
    ['RogueLike_Constants', 'rogueLike/Constants'],
    ['RogueLike_Utils', 'rogueLike/Utils'],
    ['RogueLike_Mains_Gateway', 'rogueLike/mains/Gateway'],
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
        if (/\/internal(?:\.ts)?$/.test(specifier)) return internal
        assert.match(specifier, /\/proto\//)
        return proto
      },
    }
    vm.runInNewContext(compiled, context)
    internal[name] = context.exports
  }

  internal.RogueLike_Mains_Gateway.init()
  internal.RogueLike_Mains_Provider.init()

  return {
    internal,
    proto,
    sentMessages,
    registeredListeners,
    dispatched,
    storedUserSaves,
    openedPanels,
    closedPanels,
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
      flowEvents.length = 0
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
    currentLevelId: 0,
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
      levelId: 0,
      levelRevision: 1,
      difficultyId: 2,
      score: 500,
      warSignature: 'sig-1',
      turns: 4,
      operationsCount: 15,
    },
  })
  setServerSaveForPoll(wsWithPending, null)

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
    currentLevelId: 0,
    currentLevelRevision: 1,
    activeWarSignature: 'sig-2',
  })
  setServerSaveForPoll(wsInWar, null)

  provider.setIsAwaitingValidation(true)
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
    pendingLevelClear: { levelId: 0, levelRevision: 1, difficultyId: 2, score: 600, warSignature: 'sig-new' },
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

test('RlwCampPanel handles levelId === 0 and GameFlow triggers reconnect recovery', () => {
  const campSrc = readFileSync(new URL('../src/rogueLike/views/RlwCampPanel.ts', import.meta.url), 'utf8')
  const gameFlowSrc = readFileSync(new URL('../src/helpers/GameFlow.ts', import.meta.url), 'utf8')
  const allSkinsSrc = readFileSync(new URL('../src/assets/resource/AllSkins.json', import.meta.url), 'utf8')

  assert.ok(campSrc.includes('levelId >= 0 ? RogueLike_Mains_Provider.getLevelMapRawData'), 'RlwCampPanel must accept levelId === 0')
  assert.equal(campSrc.includes('levelId > 0 ? RogueLike_Mains_Provider.getLevelMapRawData'), false)
  assert.ok(campSrc.includes('isRevisionMatch'), 'RlwCampPanel must check map revision consistency for WarSave')
  assert.ok(campSrc.includes('hasMutexConflict'), 'RlwCampPanel must reflect mutex/prerequisite shop eligibility')
  assert.ok(campSrc.includes('A1042'), 'RlwCampPanel must confirm with A1042 before mutating talents when a WarSave is active')
  assert.equal(campSrc.includes('_btnLeaveCamp'), false)
  assert.equal(campSrc.includes('MsgRlwLeaveCamp'), false)
  assert.equal(campSrc.includes('CampShop'), false)
  assert.equal(allSkinsSrc.includes('_btnLeaveCamp'), false)
  assert.ok(gameFlowSrc.includes('RogueLike_Mains_Provider.recoverOnReconnect()'), 'GameFlow must call recoverOnReconnect on reconnect login')
})
