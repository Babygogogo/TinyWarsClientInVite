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
    'RogueLike/OwnedTalentData',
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
    'NetMessage/MsgRlwConfirmLevelClear/S',
    'NetMessage/MsgRlwDiscardPendingLevelClear/S',
    'NetMessage/MsgRlwLevelClearValidated/S',
  ]) {
    Object.assign(proto, await module(fileURLToPath(new URL(`../src/proto/schema/CommonProto/${name}.ts`, import.meta.url))))
  }

  let selfUserId = 2000101
  let serverTime = 1000
  const sentMessages = []
  const registeredListeners = new Map()
  const rpcResponders = new Map()
  const dispatched = []
  const storedUserSaves = new Map()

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

  const internal = {
    Egret_Egret: {
      setTimeout: () => 0,
      clearTimeout: () => {},
    },
    Timer_TimerModel: {
      getServerTimestamp: () => serverTime,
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
    Utils_ServerErrorCode: {
      ServerErrorCode: { Common_RequestTooFrequent_0001: 3 },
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
        const responder = rpcResponders.get(msgName)
        if (responder) {
          return await responder(c, options)
        }
        return { ok: false, reason: 'disconnected' }
      },
    },
    Notifications_Dispatcher: {
      dispatch(type, payload) {
        dispatched.push({ type, payload })
      },
    },
  }

  const files = [
    ['Networks_MessageCodes', 'networks/MessageCodes'],
    ['Helpers_AppEnv', 'helpers/AppEnv'],
    ['LocalData_Utils', 'localData/Utils'],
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

  return {
    internal,
    proto,
    sentMessages,
    registeredListeners,
    rpcResponders,
    dispatched,
    storedUserSaves,
    setSelfUserId: id => { selfUserId = id },
    setServerTime: t => { serverTime = t },
  }
})()

test('LocalData_Utils returns IndexedDB version 10 and Gateway registers only the 2 MsgRlw push listeners', async () => {
  const { internal, registeredListeners } = await runtime
  assert.equal(internal.LocalData_Utils.getNewDatabaseVersion(), 10)

  registeredListeners.clear()
  internal.RogueLike_Mains_Gateway.init()
  const codes = internal.Networks_MessageCodes.MessageCodes
  assert.equal(registeredListeners.size, 2)
  for (const name of ['MsgRlwGetMapTimestamp', 'MsgRlwLevelClearValidated']) {
    assert.ok(registeredListeners.has(codes[name]), `Missing push listener for ${name}`)
  }
})

test('Provider synchronizes single-slot WorldSave/WarSave with IndexedDB, handles push/confirm/abandon and isolates accounts', async () => {
  const { internal, proto, sentMessages, rpcResponders, dispatched, storedUserSaves, setSelfUserId } = await runtime
  const provider = internal.RogueLike_Mains_Provider
  const gateway = internal.RogueLike_Mains_Gateway

  setSelfUserId(2000101)
  provider.resetUserSaveCache()
  storedUserSaves.clear()
  sentMessages.length = 0
  dispatched.length = 0

  // 1. StartRun stores WorldSave and clears WarSave
  const ws1 = proto.WorldSave.fromJson({
    rlwCampaignId: 7,
    configVersion: 'B0000003',
    phase: 1,
    timestamp: 500,
    coId: 10001,
    lockedCoEnergyTypeId: 1,
    currentLevelId: 1,
    currentLevelRevision: 1,
  })
  await provider.updateOnMsgRlwStartRun({ getWorldSave: () => ws1 })
  assert.equal(provider.getCachedWorldSave()?.getRlwCampaignId(), 7)
  assert.equal(provider.getCachedWarSave(), null)
  assert.equal(storedUserSaves.get(2000101)?.worldSave?.getTimestamp(), 500)

  // 2. StartLevel updates WorldSave and stores WarSave
  const ws2 = proto.WorldSave.fromJson({
    ...ws1.toJson(),
    phase: 2,
    timestamp: 510,
    activeWarSignature: 'sig-abc',
  })
  const warSave1 = proto.WarSave.fromJson({
    timestamp: 510,
    warSignature: 'sig-abc',
    compressedWarData: new Uint8Array([1, 2, 3]),
  })
  await provider.updateOnMsgRlwStartLevel({
    getWorldSave: () => ws2,
    getWarSave: () => warSave1,
  })
  assert.equal(provider.getCachedWarSave()?.getWarSignature(), 'sig-abc')
  assert.equal(storedUserSaves.get(2000101)?.warSave?.getTimestamp(), 510)

  // 3. SaveWar uses pending payload to update WarSave timestamp in cache & IndexedDB
  provider.setPendingSaveWarPayload(new Uint8Array([9, 8, 7]))
  await provider.updateOnMsgRlwSaveWar({
    getWarSaveTimestamp: () => 520,
    getExtraData: () => proto.SpmWarSaveSlotExtraData.fromJson({ timestamp: 520, slotComment: 'chk' }),
  })
  assert.equal(provider.getCachedWarSave()?.getTimestamp(), 520)
  assert.equal(provider.getCachedWarSave()?.getExtraData()?.getSlotComment(), 'chk')

  // 4. Timestamp sync hits cache when timestamps match (no MsgRlwGetUserSaveFullData sent)
  sentMessages.length = 0
  await provider.updateOnMsgRlwGetUserSaveTimestamps({
    getWorldSaveTimestamp: () => 510,
    getWarSaveTimestamp: () => 520,
  })
  assert.equal(sentMessages.length, 0)

  // 4b. WorldSave update in InWar keeps WarSave when signature still matches (e.g. reroll), and clears WarSave when signature is cleared (e.g. buy/buy-owned/sell)
  const wsRerollInWar = proto.WorldSave.fromJson({
    ...ws2.toJson(),
    timestamp: 525,
    shopRerollCount: 1,
  })
  await provider.updateOnMsgRlwWorldSaveUpdated(wsRerollInWar)
  assert.equal(provider.getCachedWarSave()?.getWarSignature(), 'sig-abc')
  assert.equal(storedUserSaves.get(2000101)?.warSave?.getWarSignature(), 'sig-abc')

  const wsMutatedTalent = proto.WorldSave.fromJson({
    ...wsRerollInWar.toJson(),
    phase: 1,
    timestamp: 530,
    activeWarSignature: '',
    ownedTalentArray: [{ talentId: 101, count: 1 }],
  })
  await provider.updateOnMsgRlwWorldSaveUpdated(wsMutatedTalent)
  assert.equal(provider.getCachedWarSave(), null)
  assert.equal(storedUserSaves.get(2000101)?.warSave ?? null, null)

  // 5. ConfirmLevelClear clears WarSave and refreshes leaderboard when eligible
  const wsCompleted = proto.WorldSave.fromJson({
    ...ws2.toJson(),
    phase: 5,
    timestamp: 600,
    totalScore: 4200,
  })
  sentMessages.length = 0
  await provider.updateOnMsgRlwConfirmLevelClear({
    getWorldSave: () => wsCompleted,
    getIsLeaderboardEligible: () => true,
  })
  assert.equal(provider.getCachedWarSave(), null)
  assert.equal(provider.getCachedWorldSave()?.getPhase(), 5)
  assert.ok(sentMessages.some(m => m.MsgRlwGetLeaderboard?.c?.rlwCampaignId === 7))

  // 6. Account switch isolates cached save
  setSelfUserId(2000202)
  assert.equal(provider.getCachedWorldSave(), null)
  assert.equal(provider.getCachedWarSave(), null)

  // 7. AbandonRun wipes both cache and IndexedDB for current user, and refreshes leaderboard iff eligible
  setSelfUserId(2000101)
  await provider.updateOnMsgRlwStartRun({ getWorldSave: () => ws1 })
  sentMessages.length = 0
  await provider.updateOnMsgRlwAbandonRun({ getIsLeaderboardEligible: () => true })
  assert.equal(provider.getCachedWorldSave(), null)
  assert.equal(storedUserSaves.has(2000101), false)
  assert.ok(sentMessages.some(m => m.MsgRlwGetLeaderboard?.c?.rlwCampaignId === 7))

  await provider.updateOnMsgRlwStartRun({ getWorldSave: () => ws1 })
  sentMessages.length = 0
  await provider.updateOnMsgRlwAbandonRun({ getIsLeaderboardEligible: () => false })
  assert.equal(provider.getCachedWorldSave(), null)
  assert.equal(storedUserSaves.has(2000101), false)
  assert.equal(sentMessages.some(m => m.MsgRlwGetLeaderboard != null), false)

  // 8. Gateway RPC helper sanity check
  sentMessages.length = 0
  await gateway.reqRlwShopReroll()
  assert.ok(sentMessages.some(m => m.MsgRlwShopReroll != null))

  sentMessages.length = 0
  await gateway.reqRlwShopBuyUnitAltTalent(301)
  assert.equal(sentMessages.length, 1)
  assert.equal(sentMessages[0].MsgRlwShopBuyUnitAltTalent?.c?.talentId, 301)

  const wsBeforeUnitAlt = proto.WorldSave.fromJson({
    ...ws2.toJson(),
    timestamp: 700,
    activeWarSignature: 'sig-unit-alt',
    gold: 500,
  })
  await provider.updateOnMsgRlwStartLevel({
    getWorldSave: () => wsBeforeUnitAlt,
    getWarSave: () => proto.WarSave.fromJson({
      timestamp: 701,
      warSignature: 'sig-unit-alt',
      compressedWarData: new Uint8Array([1, 2, 3]),
    }),
  })
  assert.equal(provider.getCachedWarSave()?.getWarSignature(), 'sig-unit-alt')

  const wsAfterUnitAlt = proto.WorldSave.fromJson({
    ...wsBeforeUnitAlt.toJson(),
    phase: 1,
    timestamp: 710,
    activeWarSignature: '',
    gold: 300,
    ownedTalentArray: [{ talentId: 301, count: 1 }],
  })
  dispatched.length = 0
  gateway.init()
  rpcResponders.set('MsgRlwShopBuyUnitAltTalent', () => ({
    ok: true,
    data: {
      getErrorCode: () => 0,
      getWorldSave: () => wsAfterUnitAlt,
    },
  }))
  const unitAltRes = await gateway.reqRlwShopBuyUnitAltTalent(301)
  assert.equal(unitAltRes.ok, true)
  assert.equal(provider.getCachedWorldSave()?.getGold(), 300)
  assert.equal(provider.getCachedWarSave(), null)
  assert.ok(dispatched.some(d => d.type === 'MsgRlwShopBuyUnitAltTalent'))
})
