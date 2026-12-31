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

const toPlain = (value) => JSON.parse(JSON.stringify(value))

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function flushMicrotasks(count = 12) {
  for (let i = 0; i < count; ++i) {
    await Promise.resolve()
  }
}

async function waitFor(predicate, timeoutMs = 500) {
  const deadline = Date.now() + timeoutMs
  while (!predicate()) {
    if (Date.now() > deadline) {
      throw new Error(`waitFor timed out after ${timeoutMs}ms`)
    }
    await new Promise(resolve => globalThis.setTimeout(resolve, 5))
  }
}

function createMemoryStore1() {
  const map = new Map()
  return {
    map,
    readCalls: 0,
    writeCalls: 0,
    async getData(key) {
      ++this.readCalls
      return map.has(key) ? map.get(key) : null
    },
    async setData(key, value) {
      ++this.writeCalls
      if (value == null) {
        map.delete(key)
      } else {
        map.set(key, value)
      }
    },
    async getAllDataDict() {
      return new Map(map)
    },
  }
}

function createMemoryStore2() {
  const map = new Map()
  const keyOf = (k1, k2) => `${k1}:${k2}`
  return {
    map,
    readCalls: 0,
    writeCalls: 0,
    async getData(k1, k2) {
      ++this.readCalls
      const key = keyOf(k1, k2)
      return map.has(key) ? map.get(key) : null
    },
    async setData(k1, k2, value) {
      ++this.writeCalls
      const key = keyOf(k1, k2)
      if (value == null) {
        map.delete(key)
      } else {
        map.set(key, value)
      }
    },
    async setDataBatch(entries) {
      if (entries.length === 0) {
        return
      }
      ++this.writeCalls
      for (const [k1, k2, value] of entries) {
        const key = keyOf(k1, k2)
        if (value == null) {
          map.delete(key)
        } else {
          map.set(key, value)
        }
      }
    },
    async getAllDataDictForKey1(k1) {
      const prefix = `${k1}:`
      const out = new Map()
      for (const [compoundKey, val] of map) {
        if (compoundKey.startsWith(prefix)) {
          out.set(Number(compoundKey.slice(prefix.length)), val)
        }
      }
      return out
    },
  }
}

function createMockRpcEnv() {
  class MockRpcError extends Error {
    constructor(reason, errorCode) {
      super(errorCode != null ? `RPC failed: ${reason} (${errorCode})` : `RPC failed: ${reason}`)
      this.name = 'RpcError'
      this.reason = reason
      this.errorCode = errorCode
    }
  }
  return {
    Networks_Manager: {
      isConnected: () => true,
      RpcError: MockRpcError,
      mapRpcResult: (res, map) => {
        if (res.ok) return { ok: true, data: map(res.data) }
        if (res.reason === 'serverError') return { ok: false, reason: 'serverError', errorCode: res.errorCode }
        return res
      },
    },
    Utils_ServerErrorCode: {
      ServerErrorCode: { Common_RequestTooFrequent_0001: 3 },
    },
  }
}

function createVmRunner(internal, extraModules = {}) {
  return (relPath) => {
    const compiled = ts.transpileModule(
      readFileSync(path.join(srcDir, relPath), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const exportsObj = {}
    const ctx = {
      console,
      Uint8Array,
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      exports: exportsObj,
      require(specifier) {
        if (specifier === '../internal.ts' || specifier === '../../internal.ts') {
          return internal
        }
        if (Object.prototype.hasOwnProperty.call(extraModules, specifier)) {
          return extraModules[specifier]
        }
        throw new Error(`Unexpected require in ${relPath}: ${specifier}`)
      },
    }
    vm.runInNewContext(compiled, ctx)
    return exportsObj
  }
}

function assertReadOnlyResource(resource, label) {
  assert.equal(typeof resource?.getSnapshot, 'function', `${label} missing getSnapshot`)
  assert.equal(typeof resource?.subscribe, 'function', `${label} missing subscribe`)
  assert.equal(typeof resource?.subscribeAll, 'function', `${label} missing subscribeAll`)
  assert.equal(typeof resource?.load, 'function', `${label} missing load`)
  assert.equal(typeof resource?.ensureLoaded, 'function', `${label} missing ensureLoaded`)
  assert.equal(typeof resource?.invalidate, 'function', `${label} missing invalidate`)
  assert.equal(typeof resource?.invalidateAll, 'function', `${label} missing invalidateAll`)
  assert.equal('setData' in resource, false, `${label} must not expose setData`)
  assert.equal('setDataAndPersist' in resource, false, `${label} must not expose setDataAndPersist`)
  assert.equal('clearMemory' in resource, false, `${label} must not expose clearMemory`)
  assert.equal('abortPending' in resource, false, `${label} must not expose abortPending`)
}

test('Real internal.ts registers all 24 M4 entries with exact scopes and exposes 24 read-only ReadResources', async () => {
  const load = await loadInternalModules()
  const internal = await load(path.join(srcDir, 'internal.ts'))
  const registry = internal.AppSessions_DomainReadModelRegistry

  try {
    const expectedEntries = [
      // McrModel (4)
      ['MultiCustomRoom_Model_McrModel.RoomStaticInfoResource', 'public'],
      ['MultiCustomRoom_Model_McrModel.RoomPlayerInfoResource', 'public'],
      ['MultiCustomRoom_Model_McrModel.JoinableRoomIdArrayResource', 'public'],
      ['MultiCustomRoom_Model_McrModel.JoinedRoomIdArrayResource', 'user'],
      // CcrModel (4)
      ['CoopCustomRoom_Model_CcrModel.RoomStaticInfoResource', 'public'],
      ['CoopCustomRoom_Model_CcrModel.RoomPlayerInfoResource', 'public'],
      ['CoopCustomRoom_Model_CcrModel.JoinableRoomIdArrayResource', 'public'],
      ['CoopCustomRoom_Model_CcrModel.JoinedRoomIdArrayResource', 'user'],
      // MfrModel (4)
      ['MultiFreeRoom_Model_MfrModel.RoomStaticInfoResource', 'public'],
      ['MultiFreeRoom_Model_MfrModel.RoomPlayerInfoResource', 'public'],
      ['MultiFreeRoom_Model_MfrModel.JoinableRoomIdArrayResource', 'public'],
      ['MultiFreeRoom_Model_MfrModel.JoinedRoomIdArrayResource', 'user'],
      // MmrModel (2)
      ['MultiMatchRoom_Model_MmrModel.RoomInfoResource', 'public'],
      ['MultiMatchRoom_Model_MmrModel.JoinedRoomIdArrayResource', 'user'],
      // MrrModel (2)
      ['MultiRankRoom_Model_MrrModel.RoomInfoResource', 'public'],
      ['MultiRankRoom_Model_MrrModel.JoinedRoomIdArrayResource', 'user'],
      // AutoTourneys_Rooms_Provider (2)
      ['AutoTourneys_Rooms_Provider.RoomInfoResource', 'public'],
      ['AutoTourneys_Rooms_Provider.JoinedRoomIdArrayResource', 'user'],
      // SpmModel (4)
      ['SinglePlayerMode_Model_SpmModel.AllSlotTimestampsResource', 'user'],
      ['SinglePlayerMode_Model_SpmModel.WarSaveSlotFullDataResource', 'user'],
      ['SinglePlayerMode_Model_SpmModel.RankDataResource', 'public'],
      ['SinglePlayerMode_Model_SpmModel.ReplayDataResource', 'public'],
      // MeModel (2)
      ['MapEditor_Models_MeModel.AllDataTimestampsResource', 'user'],
      ['MapEditor_Models_MeModel.MapEditorDataResource', 'user'],
    ]

    assert.equal(expectedEntries.length, 24)
    const entryMap = new Map(registry.getRegisteredEntries().map(e => [e.id, e.scope]))
    assert.equal(entryMap.has('SinglePlayerMode_Model_SpmModel._dataArrayAccessor'), false)
    assert.equal(entryMap.has('MapEditor_Models_MeModel._dataArrayAccessor'), false)
    for (const [id, scope] of expectedEntries) {
      assert.equal(entryMap.get(id), scope, `Registry scope mismatch for ${id}`)
    }

    const exportedResources = [
      ['MultiCustomRoom_Model_McrModel', 'RoomStaticInfoResource'],
      ['MultiCustomRoom_Model_McrModel', 'RoomPlayerInfoResource'],
      ['MultiCustomRoom_Model_McrModel', 'JoinableRoomIdArrayResource'],
      ['MultiCustomRoom_Model_McrModel', 'JoinedRoomIdArrayResource'],
      ['CoopCustomRoom_Model_CcrModel', 'RoomStaticInfoResource'],
      ['CoopCustomRoom_Model_CcrModel', 'RoomPlayerInfoResource'],
      ['CoopCustomRoom_Model_CcrModel', 'JoinableRoomIdArrayResource'],
      ['CoopCustomRoom_Model_CcrModel', 'JoinedRoomIdArrayResource'],
      ['MultiFreeRoom_Model_MfrModel', 'RoomStaticInfoResource'],
      ['MultiFreeRoom_Model_MfrModel', 'RoomPlayerInfoResource'],
      ['MultiFreeRoom_Model_MfrModel', 'JoinableRoomIdArrayResource'],
      ['MultiFreeRoom_Model_MfrModel', 'JoinedRoomIdArrayResource'],
      ['MultiMatchRoom_Model_MmrModel', 'RoomInfoResource'],
      ['MultiMatchRoom_Model_MmrModel', 'JoinedRoomIdArrayResource'],
      ['MultiRankRoom_Model_MrrModel', 'RoomInfoResource'],
      ['MultiRankRoom_Model_MrrModel', 'JoinedRoomIdArrayResource'],
      ['AutoTourneys_Rooms_Provider', 'RoomInfoResource'],
      ['AutoTourneys_Rooms_Provider', 'JoinedRoomIdArrayResource'],
      ['SinglePlayerMode_Model_SpmModel', 'AllSlotTimestampsResource'],
      ['SinglePlayerMode_Model_SpmModel', 'WarSaveSlotFullDataResource'],
      ['SinglePlayerMode_Model_SpmModel', 'RankDataResource'],
      ['SinglePlayerMode_Model_SpmModel', 'ReplayDataResource'],
      ['MapEditor_Models_MeModel', 'AllDataTimestampsResource'],
      ['MapEditor_Models_MeModel', 'MapEditorDataResource'],
    ]

    assert.equal(exportedResources.length, 24)
    for (const [alias, name] of exportedResources) {
      assertReadOnlyResource(internal[alias]?.[name], `${alias}.${name}`)
    }
  } finally {
    registry.clearRegistryForTest()
  }
})

for (const cfg of [
  {
    name: 'McrModel',
    relPath: 'multiCustomRoom/model/McrModel.ts',
    proxyAlias: 'MultiCustomRoom_Model_McrProxy',
    storeName: 'StoreMcrRoomStaticInfo',
    reqStatic: 'reqMcrGetRoomStaticInfoArray',
    reqPlayer: 'reqMcrGetRoomPlayerInfoArray',
    reqJoinable: 'reqMcrGetJoinableRoomIdArray',
    reqJoined: 'reqMcrGetJoinedRoomIdArray',
    onStatic: 'updateOnMsgMcrGetRoomStaticInfo',
    onStaticFail: 'updateOnFailedMsgMcrGetRoomStaticInfo',
    onPlayer: 'updateOnMsgMcrGetRoomPlayerInfo',
    onPlayerFail: 'updateOnFailedMsgMcrGetRoomPlayerInfo',
  },
  {
    name: 'CcrModel',
    relPath: 'coopCustomRoom/model/CcrModel.ts',
    proxyAlias: 'CoopCustomRoom_Model_CcrProxy',
    storeName: 'StoreCcrRoomStaticInfo',
    reqStatic: 'reqCcrGetRoomStaticInfoArray',
    reqPlayer: 'reqCcrGetRoomPlayerInfoArray',
    reqJoinable: 'reqCcrGetJoinableRoomIdArray',
    reqJoined: 'reqCcrGetJoinedRoomIdArray',
    onStatic: 'updateOnMsgCcrGetRoomStaticInfo',
    onStaticFail: 'updateOnFailedMsgCcrGetRoomStaticInfo',
    onPlayer: 'updateOnMsgCcrGetRoomPlayerInfo',
    onPlayerFail: 'updateOnFailedMsgCcrGetRoomPlayerInfo',
  },
  {
    name: 'MfrModel',
    relPath: 'multiFreeRoom/model/MfrModel.ts',
    proxyAlias: 'MultiFreeRoom_Model_MfrProxy',
    storeName: 'StoreMfrRoomStaticInfo',
    reqStatic: 'reqMfrGetRoomStaticInfoArray',
    reqPlayer: 'reqMfrGetRoomPlayerInfoArray',
    reqJoinable: 'reqMfrGetJoinableRoomIdArray',
    reqJoined: 'reqMfrGetJoinedRoomIdArray',
    onStatic: 'updateOnMsgMfrGetRoomStaticInfo',
    onStaticFail: 'updateOnFailedMsgMfrGetRoomStaticInfo',
    onPlayer: 'updateOnMsgMfrGetRoomPlayerInfo',
    onPlayerFail: 'updateOnFailedMsgMfrGetRoomPlayerInfo',
  },
]) {
  test(`${cfg.name}: immutable IDB static info, frozen id arrays, error forwarding, and public/user lifecycle`, async () => {
    const load = await loadInternalModules()
    const helpersMisc = await load(path.join(srcDir, 'helpers/Misc.ts'))
    const registry = await load(path.join(srcDir, 'appSessions/DomainReadModelRegistry.ts'))
    registry.clearRegistryForTest()

    const cachedAccessorMod = await load(path.join(srcDir, 'auxiliaryTypes/CachedDataAccessor.ts'))
    const readResourceMod = await load(path.join(srcDir, 'auxiliaryTypes/ReadResource.ts'))

    const store = createMemoryStore1()
    const calls = { static: [], player: [], joinable: 0, joined: 0 }
    const modelRef = { current: null }

    const internal = {
      ...createMockRpcEnv(),
      AppSessions_DomainReadModelRegistry: registry,
      AuxiliaryTypes_CachedDataAccessor: cachedAccessorMod,
      AuxiliaryTypes_ReadResource: readResourceMod,
      Helpers_Misc: helpersMisc,
      Timer_TimerModel: { getServerTimestamp: () => 1000 },
      Logger: { warn: () => {}, error: () => {}, assert: () => {} },
      LocalData_Storage: { [cfg.storeName]: store },
      [cfg.proxyAlias]: {
        [cfg.reqStatic]: (roomIds) => {
          calls.static.push(...roomIds)
          if (roomIds.includes(30)) return Promise.resolve({ ok: false, reason: 'serverError', errorCode: 777 })
          return new Promise(() => {})
        },
        [cfg.reqPlayer]: (roomIds) => {
          calls.player.push(...roomIds)
          if (roomIds.includes(31)) return Promise.resolve({ ok: false, reason: 'serverError', errorCode: 888 })
          return new Promise(() => {})
        },
        [cfg.reqJoinable]: () => { ++calls.joinable; return new Promise(() => {}) },
        [cfg.reqJoined]: () => { ++calls.joined; return new Promise(() => {}) },
      },
      Wars_Constants: {},
      Users_Utils: {},
      Cos_Constants: {},
      ForceSkins_Utils: {},
      PlayerRules_Utils: {},
      GameConfigs_Provider: {},
      Helpers_Collection: {},
      WarRules_Utils_CommonData: {},
      NormalMap_Model_NormalMapModel: {},
      Users_Model: { getSelfUserId: () => 1 },
      GameModes_Constants: {},
      Players_Constants: {},
      ForceSkins_Constants: {},
      BootTimers_Constants: {},
      UiBridges_AppUiBridge: {},
    }

    const model = createVmRunner(internal)(cfg.relPath)
    modelRef.current = model

    // 1. RoomStaticInfo IDB hit hydrates memory with 0 network; 2nd load hits memory with 0 IDB & 0 net
    const idbStatic = { id: 'static-10' }
    store.map.set(10, idbStatic)
    assert.equal(await model.getRoomStaticInfo(10), idbStatic)
    assert.equal(store.readCalls, 1)
    assert.equal(calls.static.length, 0)
    assert.equal(await model.getRoomStaticInfo(10), idbStatic)
    assert.equal(store.readCalls, 1)
    assert.equal(calls.static.length, 0)

    // 2. Network miss persists to IDB
    const netStatic = { id: 'static-20' }
    const staticPromise = model.getRoomStaticInfo(20)
    await new Promise(resolve => setTimeout(resolve, 25))
    assert.deepEqual(calls.static, [20])
    await model[cfg.onStatic]({ getRoomId: () => 20, getRoomStaticInfo: () => netStatic })
    assert.equal(await staticPromise, netStatic)
    assert.equal(store.map.get(20), netStatic)
    assert.equal(store.writeCalls, 1)

    // 3. RPC error result forwards errorCode immediately without retry
    assert.equal(await model.getRoomStaticInfo(30), null)
    assert.equal(model.RoomStaticInfoResource.getSnapshot(30).status, 'error')
    assert.equal(model.RoomStaticInfoResource.getSnapshot(30).error?.errorCode, 777)
    assert.equal(await model.getRoomPlayerInfo(31), null)
    assert.equal(model.RoomPlayerInfoResource.getSnapshot(31).status, 'error')
    assert.equal(model.RoomPlayerInfoResource.getSnapshot(31).error?.errorCode, 888)

    // 4. Frozen arrays + shallow copies + public vs user logout isolation
    const playerInfo = { id: 'player-10' }
    model[cfg.onPlayer]({ getRoomId: () => 10, getRoomPlayerInfo: () => playerInfo })
    model.setJoinableRoomIdArray([1, 2])
    model.setJoinedRoomIdArray([3, 4])

    const joinableSnap = model.JoinableRoomIdArrayResource.getSnapshot(null)
    const joinedSnap = model.JoinedRoomIdArrayResource.getSnapshot(null)
    assert.equal(Object.isFrozen(joinableSnap.data), true)
    assert.equal(Object.isFrozen(joinedSnap.data), true)

    const joinableCopy = await model.getJoinableRoomIdArray(false)
    const joinedCopy = await model.getJoinedRoomIdArray(false)
    assert.notEqual(joinableCopy, joinableSnap.data)
    assert.notEqual(joinedCopy, joinedSnap.data)
    joinableCopy.push(99)
    joinedCopy.push(99)
    assert.deepEqual(toPlain(model.JoinableRoomIdArrayResource.getSnapshot(null).data), [1, 2])
    assert.deepEqual(toPlain(model.JoinedRoomIdArrayResource.getSnapshot(null).data), [3, 4])

    // Disconnect aborts pending loads
    const pendingJoinable = model.getJoinableRoomIdArray(true)
    const pendingJoined = model.getJoinedRoomIdArray(true)
    registry.handleNetworkDisconnected()
    assert.equal(await pendingJoinable, null)
    assert.equal(await pendingJoined, null)

    // Logout clears user-scoped JoinedRoomIdArrayResource, keeps public resources
    registry.handleUserLogout()
    assert.equal(model.JoinedRoomIdArrayResource.getSnapshot(null).status, 'idle')
    assert.equal(model.JoinedRoomIdArrayResource.getSnapshot(null).data, null)
    assert.deepEqual(toPlain(model.JoinableRoomIdArrayResource.getSnapshot(null).data), [1, 2])
    assert.equal(model.RoomStaticInfoResource.getSnapshot(10).data, idbStatic)
    assert.equal(model.RoomPlayerInfoResource.getSnapshot(10).data, playerInfo)

    // resetAllForTest clears everything
    registry.resetAllForTest()
    assert.equal(model.JoinableRoomIdArrayResource.getSnapshot(null).status, 'idle')
    assert.equal(model.RoomStaticInfoResource.getSnapshot(10).status, 'idle')
    assert.equal(model.RoomPlayerInfoResource.getSnapshot(10).status, 'idle')

    registry.clearRegistryForTest()
  })
}

for (const cfg of [
  {
    name: 'MmrModel',
    relPath: 'multiMatchRoom/model/MmrModel.ts',
    proxyAlias: 'MultiMatchRoom_Model_MmrProxy',
    settingsField: 'getSettingsForMmw',
    constantsAlias: 'MultiMatchWars_Constants',
    reqRoom: 'reqMmrGetRoomPublicInfoArray',
    reqJoined: 'reqMmrGetJoinedRoomIdArray',
    onRoom: 'updateOnMsgMmrGetRoomPublicInfo',
    onRoomFail: 'updateOnFailedMsgMmrGetRoomPublicInfo',
    onBan: 'updateOnMsgMmrSetBannedCoIdArray',
    onSelf: 'updateOnMsgMmrSetSelfSettings',
    onDelete: 'updateOnMsgMmrDeleteRoomByServer',
    hasMatchPrefs: true,
    onBannedMaps: 'updateOnMsgMmrGetBannedNormalMapIdArray',
    onBootRange: 'updateOnMsgMmrGetBootTimerDaysRange',
  },
  {
    name: 'MrrModel',
    relPath: 'multiRankRoom/model/MrrModel.ts',
    proxyAlias: 'MultiRankRoom_Model_MrrProxy',
    settingsField: 'getSettingsForMrw',
    constantsAlias: 'MultiRankedWars_Constants',
    reqRoom: 'reqMrrGetRoomPublicInfoArray',
    reqJoined: 'reqMrrGetJoinedRoomIdArray',
    onRoom: 'updateOnMsgMrrGetRoomPublicInfo',
    onRoomFail: 'updateOnFailedMsgMrrGetRoomPublicInfo',
    onBan: 'updateOnMsgMrrSetBannedCoIdArray',
    onSelf: 'updateOnMsgMrrSetSelfSettings',
    onDelete: 'updateOnMsgMrrDeleteRoomByServer',
    hasMatchPrefs: true,
    onBannedMaps: 'updateOnMsgMrrGetBannedNormalMapIdArray',
    onBootRange: 'updateOnMsgMrrGetBootTimerDaysRange',
  },
  {
    name: 'AutoTourneys_Rooms_Provider',
    relPath: 'autoTourneys/rooms/Provider.ts',
    proxyAlias: 'AutoTourneys_Rooms_Gateway',
    settingsField: 'getSettingsForAtw',
    constantsAlias: null,
    reqRoom: 'reqAtrGetRoomPublicInfoArray',
    reqJoined: 'reqAtrGetJoinedRoomIdArray',
    onRoom: 'updateOnMsgAtrGetRoomPublicInfo',
    onRoomFail: 'updateOnFailedMsgAtrGetRoomPublicInfo',
    onBan: 'updateOnMsgAtrSetBannedCoIdArray',
    onSelf: 'updateOnMsgAtrSetSelfSettings',
    onDelete: 'updateOnMsgAtrDeleteRoomByServer',
    hasMatchPrefs: false,
  },
]) {
  test(`${cfg.name}: RoomInfo mutations notify subscribers, delete clears selfSettings, logout clears user state`, async () => {
    const load = await loadInternalModules()
    const helpersMisc = await load(path.join(srcDir, 'helpers/Misc.ts'))
    const registry = await load(path.join(srcDir, 'appSessions/DomainReadModelRegistry.ts'))
    registry.clearRegistryForTest()

    const cachedAccessorMod = await load(path.join(srcDir, 'auxiliaryTypes/CachedDataAccessor.ts'))
    const readResourceMod = await load(path.join(srcDir, 'auxiliaryTypes/ReadResource.ts'))

    let selfSettingsCreated = 0
    class FakeSelfSettings {
      constructor() {
        ++selfSettingsCreated
      }
      resetData() {}
    }

    const internal = {
      ...createMockRpcEnv(),
      AppSessions_DomainReadModelRegistry: registry,
      AuxiliaryTypes_CachedDataAccessor: cachedAccessorMod,
      AuxiliaryTypes_ReadResource: readResourceMod,
      Helpers_Misc: helpersMisc,
      Timer_TimerModel: { getServerTimestamp: () => 1000 },
      Logger: { warn: () => {}, error: () => {}, assert: () => {} },
      Wars_Constants: {},
      Utils_ClientErrorCode: { ClientErrorCode: {} },
      GameConfigs_Provider: { getGameConfig: async () => ({}) },
      WarRules_Utils_CommonData: {},
      NormalMap_Model_NormalMapModel: {},
      Users_Model: { getSelfUserId: () => 1 },
      GameModes_Constants: {},
      MultiPlayerRooms_SelfSettings: { SelfSettings: FakeSelfSettings },
      BootTimers_Constants: {},
      [cfg.proxyAlias]: {
        [cfg.reqRoom]: (roomIds) => {
          if (roomIds.includes(99)) return Promise.resolve({ ok: false, reason: 'serverError', errorCode: 555 })
          return new Promise(() => {})
        },
        [cfg.reqJoined]: () => new Promise(() => {}),
      },
    }
    if (cfg.constantsAlias) {
      internal[cfg.constantsAlias] = { BootTimer: { DefaultDays: 3 } }
    }

    const extraModules = {
      '../../proto/schema/CommonProto/Structure/DataForPlayerBanCo.ts': {
        DataForPlayerBanCo: { fromJson: (x) => ({ ...x, setBannedCoIdArray(a) { this.bannedCoIdArray = a } }) },
      },
      '../../proto/schema/CommonProto/Structure/DataForPlayerInRoom.ts': {
        DataForPlayerInRoom: { fromJson: (x) => ({ ...x }) },
      },
    }
    const model = createVmRunner(internal, extraModules)(cfg.relPath)

    const makeBanEntry = (srcPlayerIndex, bannedCoIdArray) => ({
      srcPlayerIndex,
      bannedCoIdArray: [...bannedCoIdArray],
      getSrcPlayerIndex() { return this.srcPlayerIndex },
      getBannedCoIdArray() { return this.bannedCoIdArray },
      setBannedCoIdArray(a) { this.bannedCoIdArray = [...a] },
    })
    const makePlayerData = (playerIndex, coId, isReady, skinId) => ({
      playerIndex,
      coId,
      isReady,
      skinId,
      getPlayerIndex() { return this.playerIndex },
      getCoId() { return this.coId },
      getIsReady() { return this.isReady },
      getUnitAndTileSkinId() { return this.skinId },
      setCoId(v) { this.coId = v },
      setIsReady(v) { this.isReady = v },
      setUnitAndTileSkinId(v) { this.skinId = v },
    })
    const makeRoomInfo = (banList, playerList) => ({
      getSettingsForCommon: () => ({ getConfigVersion: () => 'v1' }),
      [cfg.settingsField]: () => ({ getDataArrayForBanCo: () => banList }),
      getPlayerDataList: () => playerList,
      clone: () => makeRoomInfo(
        banList.map(b => makeBanEntry(b.srcPlayerIndex, b.bannedCoIdArray)),
        playerList.map(p => makePlayerData(p.playerIndex, p.coId, p.isReady, p.skinId)),
      ),
    })

    const banArray = []
    const playerData = makePlayerData(1, 1, false, 1)
    const roomInfo = makeRoomInfo(banArray, [playerData])

    let notifyCount = 0
    const unsub = model.RoomInfoResource.subscribe(42, () => { ++notifyCount })

    await model[cfg.onRoom]({ getRoomId: () => 42, getRoomInfo: () => roomInfo })
    assert.equal(selfSettingsCreated, 1)
    assert.equal(await model.getSelfSettings(42) != null, true)
    assert.equal(selfSettingsCreated, 1)
    const revAfterLoad = model.RoomInfoResource.getSnapshot(42).revision
    assert.equal(notifyCount, 1)

    await model[cfg.onBan]({ getRoomId: () => 42, getPlayerIndex: () => 1, getBannedCoIdArray: () => [7, 8] })
    const afterBanData = model.RoomInfoResource.getSnapshot(42).data
    const revAfterBan = model.RoomInfoResource.getSnapshot(42).revision
    assert.ok(revAfterBan > revAfterLoad, 'SetBannedCoIdArray should bump RoomInfoResource revision')
    assert.notEqual(afterBanData, roomInfo, 'SetBannedCoIdArray should clone roomInfo')
    assert.equal(banArray.length, 0, 'Original roomInfo ban array must remain untouched')
    assert.equal(afterBanData[cfg.settingsField]().getDataArrayForBanCo().length, 1)
    assert.equal(notifyCount, 2)

    await model[cfg.onSelf]({ getRoomId: () => 42, getPlayerIndex: () => 1, getCoId: () => 9, getUnitAndTileSkinId: () => 2 })
    const afterSelfData = model.RoomInfoResource.getSnapshot(42).data
    const revAfterSelf = model.RoomInfoResource.getSnapshot(42).revision
    assert.ok(revAfterSelf > revAfterBan, 'SetSelfSettings should bump RoomInfoResource revision')
    assert.notEqual(afterSelfData, afterBanData, 'SetSelfSettings should clone roomInfo')
    assert.equal(afterBanData.getPlayerDataList()[0].getIsReady(), false, 'Previous roomInfo snapshot must remain untouched')
    assert.equal(afterSelfData.getPlayerDataList()[0].getCoId(), 9)
    assert.equal(afterSelfData.getPlayerDataList()[0].getIsReady(), true)
    assert.equal(afterSelfData.getPlayerDataList()[0].getUnitAndTileSkinId(), 2)
    assert.equal(notifyCount, 3)

    // JoinedRoomIdArray frozen + shallow copy
    model.setJoinedRoomIdArray([42, 43])
    assert.equal(Object.isFrozen(model.JoinedRoomIdArrayResource.getSnapshot(null).data), true)
    const joinedCopy = await model.getJoinedRoomIdArray()
    joinedCopy.push(99)
    assert.deepEqual(toPlain(model.JoinedRoomIdArrayResource.getSnapshot(null).data), [42, 43])

    if (cfg.hasMatchPrefs) {
      model.setMaxConcurrentCount(false, 4)
      model.setMaxConcurrentCount(true, 5)
      if (model.setAdditionalMaxDifferenceInScore) {
        model.setAdditionalMaxDifferenceInScore(false, 120)
        model.setAdditionalMaxDifferenceInScore(true, 150)
      }
      model[cfg.onBannedMaps]({
        getBannedNormalMapIdArrayForStd: () => [10],
        getBannedNormalMapIdArrayForFog: () => [20],
      })
      model[cfg.onBootRange]({
        getRangeForStd: () => [1, 7],
        getRangeForFog: () => [2, 9],
      })
    }

    // Logout clears JoinedRoomIdArrayResource + _selfSettingsDict (+ prefs) while preserving RoomInfoResource
    registry.handleUserLogout()
    assert.equal(model.JoinedRoomIdArrayResource.getSnapshot(null).status, 'idle')
    assert.equal(model.RoomInfoResource.getSnapshot(42).data, afterSelfData)
    if (cfg.hasMatchPrefs) {
      assert.equal(model.getMaxConcurrentCount(false), 0)
      assert.equal(model.getMaxConcurrentCount(true), 0)
      if (model.getAdditionalMaxDifferenceInScore) {
        assert.equal(model.getAdditionalMaxDifferenceInScore(false), 0)
        assert.equal(model.getAdditionalMaxDifferenceInScore(true), 0)
      }
      assert.deepEqual(toPlain(model.getBannedNormalMapIdArray(false)), [])
      assert.deepEqual(toPlain(model.getBannedNormalMapIdArray(true)), [])
      assert.deepEqual(toPlain(model.getBootTimerDaysRange(false)), [3, 3])
      assert.deepEqual(toPlain(model.getBootTimerDaysRange(true)), [3, 3])
    }
    // Re-calling getSelfSettings creates a fresh instance since _selfSettingsDict was cleared
    await model.getSelfSettings(42)
    assert.equal(selfSettingsCreated, 2)

    // DeleteRoomByServer clears roomInfo and _selfSettingsDict entry
    model[cfg.onDelete]({ getRoomId: () => 42 })
    assert.equal(model.RoomInfoResource.getSnapshot(42).data, null)
    assert.equal(await model.getSelfSettings(42), null)

    // Failure forwarding via RPC error result
    assert.equal(await model.getRoomInfo(99), null)
    assert.equal(model.RoomInfoResource.getSnapshot(99).status, 'error')
    assert.equal(model.RoomInfoResource.getSnapshot(99).error?.errorCode, 555)

    unsub()
    registry.resetAllForTest()
    assert.equal(model.RoomInfoResource.getSnapshot(42).status, 'idle')
    registry.clearRegistryForTest()
  })
}

test('SpmModel: immutable Map replacement, hydrateStaleLocal=false, userId=null guard, batch sync barrier, and public/user scopes', async () => {
  const load = await loadInternalModules()
  const helpersMisc = await load(path.join(srcDir, 'helpers/Misc.ts'))
  const registry = await load(path.join(srcDir, 'appSessions/DomainReadModelRegistry.ts'))
  registry.clearRegistryForTest()

  const cachedAccessorMod = await load(path.join(srcDir, 'auxiliaryTypes/CachedDataAccessor.ts'))
  const readResourceMod = await load(path.join(srcDir, 'auxiliaryTypes/ReadResource.ts'))

  const slotStore = createMemoryStore2()
  const replayStore = createMemoryStore1()
  let selfUserId = 7
  const calls = { timestamps: 0, slotBatch: [], slot: [], rank: [], replay: [] }

  const batchDeferreds = []
  const internal = {
    ...createMockRpcEnv(),
    AppSessions_DomainReadModelRegistry: registry,
    AuxiliaryTypes_CachedDataAccessor: cachedAccessorMod,
    AuxiliaryTypes_ReadResource: readResourceMod,
    Helpers_Misc: helpersMisc,
    Helpers_Gzip: { decompress: (x) => x },
    Timer_TimerModel: { getServerTimestamp: () => 1000 },
    Logger: { warn: () => {}, error: () => {}, assert: () => {} },
    Notifications_Dispatcher: { addEventListeners: () => {} },
    WarRules_Utils_Instance: {},
    FogMaps_Constants: {},
    Campaigns_Mains_Provider: {},
    Lang_Utils: {},
    NormalMap_Model_NormalMapModel: {},
    Helpers_ProtoSchema_WarSerialization_SerialWar: {},
    Users_Model: { getSelfUserId: () => selfUserId },
    Turns_Constants: {},
    Players_Constants: {},
    SinglePlayerMode_Model_SpmProxy: {
      reqSpmGetAllWarSaveSlotTimestamps: () => { ++calls.timestamps; return new Promise(() => {}) },
      reqSpmGetWarSaveSlotFullDataArray: (ids) => {
        calls.slotBatch.push(ids)
        const d = createDeferred()
        batchDeferreds.push(d)
        return d.promise
      },
      reqSpmGetWarSaveSlotFullData: (slotIndex) => { calls.slot.push(slotIndex); return new Promise(() => {}) },
      reqSpmGetRankList: (mapId) => { calls.rank.push(mapId); return new Promise(() => {}) },
      reqSpmGetReplayData: (rankId) => { calls.replay.push(rankId); return new Promise(() => {}) },
    },
    SinglePlayerWars_Constants: {},
    UiBridges_AppUiBridge: {},
    LocalData_Storage: {
      StoreSpmWarSaveSlotFullData: slotStore,
      StoreSpmReplayData: replayStore,
      setSpwBoardViewTransformId: () => {},
    },
    Lang_Constants: {},
    Lang_TextType: { TextType: {} },
    SingleRankedWars_Constants: { ValidateStatusId: {} },
  }
  const extraModules = {
    '../../proto/schema/CommonProto/SinglePlayerMode/SpmWarSaveSlotExtraData.ts': {
      SpmWarSaveSlotExtraData: { decode: (x) => x },
    },
    '../../proto/schema/CommonProto/WarSerialization/SerialWar.ts': {
      SerialWar: { decode: (x) => x },
    },
  }
  const runner = createVmRunner(internal, extraModules)
  internal.AuxiliaryTypes_ExternalStore = runner('auxiliaryTypes/ExternalStore.ts')
  internal.AuxiliaryTypes_ChunkSync = runner('auxiliaryTypes/ChunkSync.ts')
  const model = runner('singlePlayerMode/model/SpmModel.ts')

  const makeSlot = (slotIndex, tsVal, tag) => ({
    slotIndex,
    extraData: { getTimestamp: () => tsVal },
    warData: { tag },
  })

  // 1. Batch sync hydrates fresh IDB slot into memory without rewriting IDB, fetches stale/missing
  const freshSlot0 = makeSlot(0, 100, 'fresh-0')
  const staleSlot1 = makeSlot(1, 50, 'stale-1')
  slotStore.map.set('7:0', freshSlot0)
  slotStore.map.set('7:1', staleSlot1)

  const syncPromise = model.updateOnMsgSpmGetAllWarSaveSlotTimestamps({
    getInfoArray: () => [
      { getSlotIndex: () => 0, getTimestamp: () => 100 },
      { getSlotIndex: () => 1, getTimestamp: () => 200 },
    ],
  })
  await flushMicrotasks()
  assert.deepEqual(toPlain(calls.slotBatch), [[1]])
  assert.equal(model.WarSaveSlotFullDataResource.getSnapshot(0).data, freshSlot0)
  assert.equal(slotStore.writeCalls, 0)
  assert.equal(model.AllSlotTimestampsResource.getSnapshot(null).hasData, false)

  const freshSlot1 = makeSlot(1, 200, 'fresh-1')
  batchDeferreds.shift().resolve({
    ok: true,
    data: {
      getSlotDataArray: () => [
        { getSlotIndex: () => 1, getCompressedWarData: () => freshSlot1.warData, getEncodedExtraData: () => freshSlot1.extraData },
      ],
    },
  })
  await syncPromise
  assert.equal(slotStore.writeCalls, 1)

  const mapV1 = model.AllSlotTimestampsResource.getSnapshot(null).data
  assert.equal(mapV1.get(0), 100)
  assert.equal(mapV1.get(1), 200)

  // Defensive copy from getAllSlotTimestamps
  const copyMap = await model.getAllSlotTimestamps()
  copyMap.set(99, 999)
  assert.equal(model.AllSlotTimestampsResource.getSnapshot(null).data.has(99), false)

  // 2. Immutable Map replacement on Create/Save/Delete
  let tsNotify = 0
  const unsubTs = model.AllSlotTimestampsResource.subscribe(null, () => { ++tsNotify })

  await model.updateOnMsgSpmCreateScw({
    getSlotIndex: () => 2,
    getExtraData: () => ({ getTimestamp: () => 300 }),
    getWarData: () => ({ tag: 'created-2' }),
  })
  const mapV2 = model.AllSlotTimestampsResource.getSnapshot(null).data
  assert.notEqual(mapV2, mapV1)
  assert.equal(mapV1.has(2), false)
  assert.equal(mapV2.get(2), 300)
  assert.equal(tsNotify, 1)

  await model.updateOnMsgSpmSaveScw({
    getSlotIndex: () => 2,
    getSlotExtraData: () => ({ getTimestamp: () => 350 }),
    getCompressedWarData: () => ({ tag: 'saved-2' }),
  })
  const mapV3 = model.AllSlotTimestampsResource.getSnapshot(null).data
  assert.notEqual(mapV3, mapV2)
  assert.equal(mapV2.get(2), 300)
  assert.equal(mapV3.get(2), 350)
  assert.equal(tsNotify, 2)

  await model.updateOnMsgSpmDeleteWarSaveSlot(2)
  const mapV4 = model.AllSlotTimestampsResource.getSnapshot(null).data
  assert.notEqual(mapV4, mapV3)
  assert.equal(mapV3.has(2), true)
  assert.equal(mapV4.has(2), false)
  assert.equal(tsNotify, 3)
  unsubTs()

  // 3. Missing timestamp short-circuits to null (0 IDB, 0 net)
  const readBeforeMissing = slotStore.readCalls
  assert.equal(await model.getSlotFullData(9), null)
  assert.equal(slotStore.readCalls, readBeforeMissing)
  assert.equal(calls.slot.length, 0)

  // 4. Barrier abort prevents committing stale AllSlotTimestampsResource + userId=null guard
  registry.handleUserLogout()
  assert.equal(model.AllSlotTimestampsResource.getSnapshot(null).status, 'idle')
  assert.equal(model.WarSaveSlotFullDataResource.getSnapshot(0).status, 'idle')

  const sync2 = model.updateOnMsgSpmGetAllWarSaveSlotTimestamps({
    getInfoArray: () => [{ getSlotIndex: () => 5, getTimestamp: () => 99 }],
  })
  await flushMicrotasks()
  batchDeferreds.shift().resolve({ ok: false, reason: 'disconnected' })
  const sync2Res = await sync2
  assert.equal(sync2Res.ok, false)
  assert.equal(model.AllSlotTimestampsResource.getSnapshot(null).hasData, false)

  selfUserId = null
  const writesBeforeNullUser = slotStore.writeCalls
  const readsBeforeNullUser = slotStore.readCalls
  await model.updateOnMsgSpmGetWarSaveSlotFullData({
    getSlotIndex: () => 6,
    getSlotData: () => ({ getCompressedWarData: () => ({ tag: 'u-null' }), getEncodedExtraData: () => ({ getTimestamp: () => 123 }) }),
  })
  assert.equal(slotStore.writeCalls, writesBeforeNullUser)
  assert.equal(slotStore.readCalls, readsBeforeNullUser)

  // Public RankDataResource & ReplayDataResource survive logout, reset on resetAllForTest
  selfUserId = 7
  const rankArr = [{ getRuleId: () => 1, getInfoArray: () => [] }]
  model.updateOnMsgSpmGetRankList({ getNormalMapId: () => 101, getInfoArray: () => rankArr })
  assert.equal(Object.isFrozen(model.RankDataResource.getSnapshot(101).data), true)
  const rankCopy = await model.getRankData(101)
  rankCopy.push({ extra: true })
  assert.equal(model.RankDataResource.getSnapshot(101).data.length, 1)

  const idbReplay = { id: 'replay-1' }
  replayStore.map.set(55, idbReplay)
  assert.equal(await model.getReplayData(55), idbReplay)
  assert.equal(calls.replay.length, 0)

  registry.handleUserLogout()
  assert.equal(model.RankDataResource.getSnapshot(101).data.length, 1)
  assert.equal(model.ReplayDataResource.getSnapshot(55).data, idbReplay)

  registry.resetAllForTest()
  assert.equal(model.RankDataResource.getSnapshot(101).status, 'idle')
  assert.equal(model.ReplayDataResource.getSnapshot(55).status, 'idle')

  registry.clearRegistryForTest()
})

test('SpmModel: WarSaveSlotFullDataResource hydrateStaleLocal=false hides stale IDB snapshot while fetching', async () => {
  const load = await loadInternalModules()
  const helpersMisc = await load(path.join(srcDir, 'helpers/Misc.ts'))
  const registry = await load(path.join(srcDir, 'appSessions/DomainReadModelRegistry.ts'))
  registry.clearRegistryForTest()

  const cachedAccessorMod = await load(path.join(srcDir, 'auxiliaryTypes/CachedDataAccessor.ts'))
  const readResourceMod = await load(path.join(srcDir, 'auxiliaryTypes/ReadResource.ts'))

  const slotStore = createMemoryStore2()
  const readDeferred = createDeferred()
  const origGetData = slotStore.getData.bind(slotStore)
  slotStore.getData = async (u, s) => {
    if (s === 5) {
      await readDeferred.promise
    }
    return origGetData(u, s)
  }

  const slotCalls = []
  const slotBatchCalls = []
  const batchDeferreds = []
  const internal = {
    ...createMockRpcEnv(),
    AppSessions_DomainReadModelRegistry: registry,
    AuxiliaryTypes_CachedDataAccessor: cachedAccessorMod,
    AuxiliaryTypes_ReadResource: readResourceMod,
    Helpers_Misc: helpersMisc,
    Helpers_Gzip: { decompress: (x) => x },
    Timer_TimerModel: { getServerTimestamp: () => 1000 },
    Logger: { warn: () => {}, error: () => {}, assert: () => {} },
    Notifications_Dispatcher: { addEventListeners: () => {} },
    WarRules_Utils_Instance: {},
    FogMaps_Constants: {},
    Campaigns_Mains_Provider: {},
    Lang_Utils: {},
    NormalMap_Model_NormalMapModel: {},
    Helpers_ProtoSchema_WarSerialization_SerialWar: {},
    Users_Model: { getSelfUserId: () => 7 },
    Turns_Constants: {},
    Players_Constants: {},
    SinglePlayerMode_Model_SpmProxy: {
      reqSpmGetAllWarSaveSlotTimestamps: () => new Promise(() => {}),
      reqSpmGetWarSaveSlotFullDataArray: (ids) => {
        slotBatchCalls.push(ids)
        const d = createDeferred()
        batchDeferreds.push(d)
        return d.promise
      },
      reqSpmGetWarSaveSlotFullData: (slotIndex) => { slotCalls.push(slotIndex); return new Promise(() => {}) },
      reqSpmGetRankList: () => new Promise(() => {}),
      reqSpmGetReplayData: () => new Promise(() => {}),
    },
    SinglePlayerWars_Constants: {},
    UiBridges_AppUiBridge: {},
    LocalData_Storage: {
      StoreSpmWarSaveSlotFullData: slotStore,
      StoreSpmReplayData: createMemoryStore1(),
      setSpwBoardViewTransformId: () => {},
    },
    Lang_Constants: {},
    Lang_TextType: { TextType: {} },
    SingleRankedWars_Constants: { ValidateStatusId: {} },
  }
  const extraModules = {
    '../../proto/schema/CommonProto/SinglePlayerMode/SpmWarSaveSlotExtraData.ts': {
      SpmWarSaveSlotExtraData: { decode: (x) => x },
    },
    '../../proto/schema/CommonProto/WarSerialization/SerialWar.ts': {
      SerialWar: { decode: (x) => x },
    },
  }
  const runner = createVmRunner(internal, extraModules)
  internal.AuxiliaryTypes_ExternalStore = runner('auxiliaryTypes/ExternalStore.ts')
  internal.AuxiliaryTypes_ChunkSync = runner('auxiliaryTypes/ChunkSync.ts')
  const model = runner('singlePlayerMode/model/SpmModel.ts')

  // Seed AllSlotTimestampsResource to {5: 99} with empty batch
  const syncPromise = model.updateOnMsgSpmGetAllWarSaveSlotTimestamps({
    getInfoArray: () => [{ getSlotIndex: () => 5, getTimestamp: () => 99 }],
  })
  await flushMicrotasks()
  batchDeferreds.shift().resolve({ ok: true, data: { getSlotDataArray: () => [] } })
  await syncPromise
  slotBatchCalls.length = 0

  // IDB has stale ts=10 for slot 5
  slotStore.map.set('7:5', { slotIndex: 5, extraData: { getTimestamp: () => 10 }, warData: { tag: 'stale' } })

  const loadPromise = model.getSlotFullData(5)
  await flushMicrotasks()
  readDeferred.resolve()
  await waitFor(() => batchDeferreds.length > 0)

  assert.deepEqual(toPlain(slotBatchCalls), [[5]])
  assert.deepEqual(slotCalls, [])
  const snap = model.WarSaveSlotFullDataResource.getSnapshot(5)
  assert.equal(snap.status, 'loading')
  assert.equal(snap.data, null)
  assert.equal(snap.hasData, false)
  assert.equal(snap.isFetching, true)
  assert.equal(snap.isStale, false)

  batchDeferreds.shift().resolve({
    ok: true,
    data: {
      getSlotDataArray: () => [
        { getSlotIndex: () => 5, getCompressedWarData: () => ({ tag: 'fresh' }), getEncodedExtraData: () => ({ getTimestamp: () => 99 }) },
      ],
    },
  })
  const loaded = await loadPromise
  assert.equal(loaded.warData.tag, 'fresh')
  assert.equal(model.WarSaveSlotFullDataResource.getSnapshot(5).status, 'ready')

  registry.clearRegistryForTest()
})

test('MeModel: immutable Map replacement, hydrateStaleLocal=false, delete-then-recreate, batch sync barrier, and logout', async () => {
  const load = await loadInternalModules()
  const helpersMisc = await load(path.join(srcDir, 'helpers/Misc.ts'))
  const registry = await load(path.join(srcDir, 'appSessions/DomainReadModelRegistry.ts'))
  registry.clearRegistryForTest()

  const cachedAccessorMod = await load(path.join(srcDir, 'auxiliaryTypes/CachedDataAccessor.ts'))
  const readResourceMod = await load(path.join(srcDir, 'auxiliaryTypes/ReadResource.ts'))

  const meStore = createMemoryStore2()
  const calls = { timestamps: 0, batch: [], mapData: [] }
  const batchDeferreds = []

  const internal = {
    ...createMockRpcEnv(),
    AppSessions_DomainReadModelRegistry: registry,
    AuxiliaryTypes_CachedDataAccessor: cachedAccessorMod,
    AuxiliaryTypes_ReadResource: readResourceMod,
    Helpers_Misc: helpersMisc,
    Timer_TimerModel: { getServerTimestamp: () => 1000 },
    Logger: { warn: () => {}, error: () => {}, assert: () => {} },
    GameConfigs_Provider: {},
    LocalData_Storage: { StoreMeFullData: meStore },
    MapEditor_Models_MeHelpers: {},
    MapEditor_Models_MeProxy: {
      reqMeGetAllMapDataTimestamps: () => { ++calls.timestamps; return new Promise(() => {}) },
      reqMeGetMapDataArray: (ids) => {
        calls.batch.push(ids)
        const d = createDeferred()
        batchDeferreds.push(d)
        return d.promise
      },
      reqMeGetMapData: (slotIndex) => { calls.mapData.push(slotIndex); return new Promise(() => {}) },
    },
    MapEditor_Models_MeWar: {},
    MapEditors_Constants: {},
    Maps_Constants: {},
    NormalMap_Model_NormalMapModel: {},
    Users_Model: { getSelfUserId: () => 9 },
  }
  const extraModules = {
    '../../proto/schema/CommonProto/Map/MapRawData.ts': {
      MapRawData: {
        decode: () => ({
          getMapWidth: () => 10,
        }),
      },
    },
    '../../proto/schema/CommonProto/WarEvent/WarEventFullData.ts': {
      WarEventFullData: class {},
    },
  }
  const runner = createVmRunner(internal, extraModules)
  internal.AuxiliaryTypes_ExternalStore = runner('auxiliaryTypes/ExternalStore.ts')
  internal.AuxiliaryTypes_ChunkSync = runner('auxiliaryTypes/ChunkSync.ts')
  const model = runner('mapEditors/models/MeModel.ts')

  const makeMsgData = (slotIndex, tsVal, comment) => ({
    getEncodedMapRawData: () => new Uint8Array([1]),
    getReviewStatus: () => 0,
    getSrcNormalMapIdForAddEvent: () => null,
    getSlotIndex: () => slotIndex,
    getReviewComment: () => comment,
    getDataTimestamp: () => tsVal,
    getGridMarkData: () => null,
  })

  // 1. Batch sync hydrates fresh IDB entry without rewriting IDB, fetches stale/missing
  const freshSlot0 = { slotIndex: 0, reviewStatus: 0, reviewComment: 'fresh-0', dataTimestamp: 100, mapRawData: {}, srcNormalMapIdForAddEvent: null, gridMarkData: null }
  const staleSlot1 = { slotIndex: 1, reviewStatus: 0, reviewComment: 'stale-1', dataTimestamp: 50, mapRawData: {}, srcNormalMapIdForAddEvent: null, gridMarkData: null }
  meStore.map.set('9:0', freshSlot0)
  meStore.map.set('9:1', staleSlot1)

  const syncPromise = model.updateOnMsgMeGetAllMapDataTimestamps({
    getInfoArray: () => [
      { getSlotIndex: () => 0, getDataTimestamp: () => 100 },
      { getSlotIndex: () => 1, getDataTimestamp: () => 200 },
    ],
  })
  await flushMicrotasks()
  assert.deepEqual(toPlain(calls.batch), [[1]])
  assert.equal(model.MapEditorDataResource.getSnapshot(0).data, freshSlot0)
  assert.equal(meStore.writeCalls, 0)

  batchDeferreds.shift().resolve({
    ok: true,
    data: { getDataArray: () => [makeMsgData(1, 200, 'fresh-1')] },
  })
  await syncPromise
  assert.equal(meStore.writeCalls, 1)

  const mapV1 = model.AllDataTimestampsResource.getSnapshot(null).data
  assert.equal(mapV1.get(0), 100)
  assert.equal(mapV1.get(1), 200)

  // 2. Delete-then-recreate regression: slot 0 deleted (cached null), then recreated with ts=200
  let tsNotify = 0
  const unsubTs = model.AllDataTimestampsResource.subscribe(null, () => { ++tsNotify })

  await model.updateOnMsgMeDeleteSlot({ getSlotIndex: () => 0 })
  const mapV2 = model.AllDataTimestampsResource.getSnapshot(null).data
  assert.notEqual(mapV2, mapV1)
  assert.equal(mapV1.has(0), true)
  assert.equal(mapV2.has(0), false)
  assert.equal(tsNotify, 1)
  assert.equal(model.MapEditorDataResource.getSnapshot(0).data, null)

  // Null timestamp short-circuits to null with 0 IDB / 0 net
  const readsBeforeMissing = meStore.readCalls
  assert.equal(await model.getMapEditorData(0), null)
  assert.equal(meStore.readCalls, readsBeforeMissing)
  assert.equal(calls.mapData.length, 0)

  // Recreate slot 0 with ts=200 -> must fetch from network, not return cached null
  calls.batch.length = 0
  await model.updateOnMsgMeGetMapDataTimestamp({ getSlotIndex: () => 0, getDataTimestamp: () => 200 })
  const mapV3 = model.AllDataTimestampsResource.getSnapshot(null).data
  assert.notEqual(mapV3, mapV2)
  assert.equal(mapV3.get(0), 200)
  assert.equal(tsNotify, 2)

  const recreatePromise = model.getMapEditorData(0)
  await waitFor(() => batchDeferreds.length > 0)
  assert.deepEqual(toPlain(calls.batch), [[0]])
  assert.deepEqual(toPlain(calls.mapData), [])
  batchDeferreds.shift().resolve({
    ok: true,
    data: { getDataArray: () => [makeMsgData(0, 200, 'recreated-0')] },
  })
  const recreated = await recreatePromise
  assert.equal(recreated.reviewComment, 'recreated-0')

  // Null timestamp value update replaces Map immutably
  await model.updateOnMsgMeGetMapDataTimestamp({ getSlotIndex: () => 0, getDataTimestamp: () => null })
  const mapV4 = model.AllDataTimestampsResource.getSnapshot(null).data
  assert.notEqual(mapV4, mapV3)
  assert.equal(mapV4.get(0), null)
  assert.equal(await model.getMapEditorData(0), null)
  unsubTs()

  // 3. Stale IDB draft does NOT hydrate into snapshot (hydrateStaleLocal: false)
  calls.batch.length = 0
  meStore.map.set('9:2', { slotIndex: 2, reviewStatus: 0, reviewComment: 'stale-2', dataTimestamp: 10, mapRawData: {}, srcNormalMapIdForAddEvent: null, gridMarkData: null })
  await model.updateOnMsgMeGetMapDataTimestamp({ getSlotIndex: () => 2, getDataTimestamp: () => 99 })
  const slot2Promise = model.getMapEditorData(2)
  await waitFor(() => batchDeferreds.length > 0)
  assert.deepEqual(toPlain(calls.batch), [[2]])
  const slot2Snap = model.MapEditorDataResource.getSnapshot(2)
  assert.equal(slot2Snap.status, 'loading')
  assert.equal(slot2Snap.data, null)
  assert.equal(slot2Snap.hasData, false)
  assert.equal(slot2Snap.isFetching, true)
  assert.equal(slot2Snap.isStale, false)
  batchDeferreds.shift().resolve({
    ok: true,
    data: { getDataArray: () => [makeMsgData(2, 99, 'fresh-2')] },
  })
  assert.equal((await slot2Promise).reviewComment, 'fresh-2')

  // 4. Logout clears all 2 user-scoped entries and aborts pending batch RPC
  const syncAbort = model.updateOnMsgMeGetAllMapDataTimestamps({
    getInfoArray: () => [{ getSlotIndex: () => 3, getDataTimestamp: () => 500 }],
  })
  await flushMicrotasks()
  registry.handleUserLogout()
  batchDeferreds.shift().resolve({ ok: false, reason: 'disconnected' })
  await syncAbort
  assert.equal(model.AllDataTimestampsResource.getSnapshot(null).status, 'idle')
  assert.equal(model.MapEditorDataResource.getSnapshot(0).status, 'idle')
  assert.equal(model.MapEditorDataResource.getSnapshot(2).status, 'idle')

  registry.clearRegistryForTest()
})

test('SpmModel: async cross-account and null-user guards prevent stale state writes', async () => {
  const load = await loadInternalModules()
  const helpersMisc = await load(path.join(srcDir, 'helpers/Misc.ts'))
  const registry = await load(path.join(srcDir, 'appSessions/DomainReadModelRegistry.ts'))
  registry.clearRegistryForTest()

  const cachedAccessorMod = await load(path.join(srcDir, 'auxiliaryTypes/CachedDataAccessor.ts'))
  const readResourceMod = await load(path.join(srcDir, 'auxiliaryTypes/ReadResource.ts'))

  const slotStore = createMemoryStore2()
  let selfUserId = null
  const batchCalls = []
  const batchDeferreds = []
  let readAllDeferred = null
  const origGetAll = slotStore.getAllDataDictForKey1.bind(slotStore)
  slotStore.getAllDataDictForKey1 = async (k1) => {
    if (readAllDeferred != null) {
      await readAllDeferred.promise
    }
    return origGetAll(k1)
  }

  const internal = {
    ...createMockRpcEnv(),
    AppSessions_DomainReadModelRegistry: registry,
    AuxiliaryTypes_CachedDataAccessor: cachedAccessorMod,
    AuxiliaryTypes_ReadResource: readResourceMod,
    Helpers_Misc: helpersMisc,
    Helpers_Gzip: { decompress: (x) => x },
    Timer_TimerModel: { getServerTimestamp: () => 1000 },
    Logger: { warn: () => {}, error: () => {}, assert: () => {} },
    Notifications_Dispatcher: { addEventListeners: () => {} },
    WarRules_Utils_Instance: {},
    FogMaps_Constants: {},
    Campaigns_Mains_Provider: {},
    Lang_Utils: {},
    NormalMap_Model_NormalMapModel: {},
    Helpers_ProtoSchema_WarSerialization_SerialWar: {},
    Users_Model: { getSelfUserId: () => selfUserId },
    Turns_Constants: {},
    Players_Constants: {},
    SinglePlayerMode_Model_SpmProxy: {
      reqSpmGetAllWarSaveSlotTimestamps: () => new Promise(() => {}),
      reqSpmGetWarSaveSlotFullDataArray: (ids) => {
        batchCalls.push(ids)
        const d = createDeferred()
        batchDeferreds.push(d)
        return d.promise
      },
      reqSpmGetWarSaveSlotFullData: () => new Promise(() => {}),
      reqSpmGetRankList: () => new Promise(() => {}),
      reqSpmGetReplayData: () => new Promise(() => {}),
    },
    SinglePlayerWars_Constants: {},
    UiBridges_AppUiBridge: {},
    LocalData_Storage: {
      StoreSpmWarSaveSlotFullData: slotStore,
      StoreSpmReplayData: createMemoryStore1(),
      setSpwBoardViewTransformId: () => {},
    },
    Lang_Constants: {},
    Lang_TextType: { TextType: {} },
    SingleRankedWars_Constants: { ValidateStatusId: {} },
  }
  const extraModules = {
    '../../proto/schema/CommonProto/SinglePlayerMode/SpmWarSaveSlotExtraData.ts': {
      SpmWarSaveSlotExtraData: { decode: (x) => x },
    },
    '../../proto/schema/CommonProto/WarSerialization/SerialWar.ts': {
      SerialWar: { decode: (x) => x },
    },
  }
  const runner = createVmRunner(internal, extraModules)
  internal.AuxiliaryTypes_ExternalStore = runner('auxiliaryTypes/ExternalStore.ts')
  internal.AuxiliaryTypes_ChunkSync = runner('auxiliaryTypes/ChunkSync.ts')
  const model = runner('singlePlayerMode/model/SpmModel.ts')

  // 1. selfUserId == null returns immediately with 0 batch request and 0 timestamps written
  await model.updateOnMsgSpmGetAllWarSaveSlotTimestamps({
    getInfoArray: () => [{ getSlotIndex: () => 0, getTimestamp: () => 100 }],
  })
  assert.equal(batchCalls.length, 0)
  assert.equal(model.AllSlotTimestampsResource.getSnapshot(null).hasData, false)

  // 2. Switching userId (7 -> 8) during getAllDataDictForKey1 aborts hydration, batch request, and timestamps commit
  selfUserId = 7
  slotStore.map.set('7:0', { slotIndex: 0, extraData: { getTimestamp: () => 100 }, warData: { tag: 'u7-slot0' } })
  readAllDeferred = createDeferred()
  const switchDuringIdb = model.updateOnMsgSpmGetAllWarSaveSlotTimestamps({
    getInfoArray: () => [{ getSlotIndex: () => 0, getTimestamp: () => 100 }],
  })
  await flushMicrotasks()
  selfUserId = 8
  readAllDeferred.resolve()
  readAllDeferred = null
  await switchDuringIdb
  assert.equal(batchCalls.length, 0)
  assert.equal(model.WarSaveSlotFullDataResource.getSnapshot(0).hasData, false)
  assert.equal(model.AllSlotTimestampsResource.getSnapshot(null).hasData, false)

  // 3. Switching userId (7 -> 8) while batch RPC is pending prevents timestamps commit
  selfUserId = 7
  const switchDuringBarrier = model.updateOnMsgSpmGetAllWarSaveSlotTimestamps({
    getInfoArray: () => [{ getSlotIndex: () => 1, getTimestamp: () => 200 }],
  })
  await flushMicrotasks()
  assert.deepEqual(toPlain(batchCalls), [[1]])
  selfUserId = 8
  await model.updateOnMsgSpmGetWarSaveSlotFullDataArray({ getSlotDataArray: () => [] })
  batchDeferreds.shift().resolve({ ok: true, data: {} })
  assert.deepEqual({ ...(await switchDuringBarrier) }, { ok: false, reason: 'disconnected' })
  assert.equal(model.AllSlotTimestampsResource.getSnapshot(null).hasData, false)

  registry.clearRegistryForTest()
})

test('MeModel: async cross-account and null-user guards prevent stale state writes', async () => {
  const load = await loadInternalModules()
  const helpersMisc = await load(path.join(srcDir, 'helpers/Misc.ts'))
  const registry = await load(path.join(srcDir, 'appSessions/DomainReadModelRegistry.ts'))
  registry.clearRegistryForTest()

  const cachedAccessorMod = await load(path.join(srcDir, 'auxiliaryTypes/CachedDataAccessor.ts'))
  const readResourceMod = await load(path.join(srcDir, 'auxiliaryTypes/ReadResource.ts'))

  const meStore = createMemoryStore2()
  let selfUserId = null
  const batchCalls = []
  const batchDeferreds = []
  let readAllDeferred = null
  let rawDataDeferred = null
  const origGetAll = meStore.getAllDataDictForKey1.bind(meStore)
  meStore.getAllDataDictForKey1 = async (k1) => {
    if (readAllDeferred != null) {
      await readAllDeferred.promise
    }
    return origGetAll(k1)
  }

  const fakeSrcMap = {
    clone: () => ({
      setDesignerName() {},
      setDesignerUserId() {},
      setMapExtraText() {},
      setMapHeight() {},
      setNormalMapId() {},
      setMapNameArray() {},
      setMapTagIdFlags() {},
      setMapWidth() {},
      setModifiedTime() {},
      setPlayersCountUnneutral() {},
      setTileDataArray() {},
      setUnitDataArray() {},
      setTileCustomNameArray() {},
      setUnitCustomNameArray() {},
      getTemplateWarRuleArray: () => [],
      setTemplateWarRuleArray() {},
      getWarEventFullData: () => null,
      setWarEventFullData() {},
      getDesignerName: () => '',
      getDesignerUserId: () => 0,
      getMapExtraText: () => '',
      getMapHeight: () => 1,
      getNormalMapId: () => 1,
      getMapNameArray: () => [],
      getMapTagIdFlags: () => 0,
      getMapWidth: () => 1,
      getModifiedTime: () => 0,
      getPlayersCountUnneutral: () => 2,
      getTileDataArray: () => [],
      getUnitDataArray: () => [],
      getTileCustomNameArray: () => [],
      getUnitCustomNameArray: () => [],
    }),
  }

  const internal = {
    ...createMockRpcEnv(),
    AppSessions_DomainReadModelRegistry: registry,
    AuxiliaryTypes_CachedDataAccessor: cachedAccessorMod,
    AuxiliaryTypes_ReadResource: readResourceMod,
    Helpers_Misc: helpersMisc,
    Timer_TimerModel: { getServerTimestamp: () => 1000 },
    Logger: { warn: () => {}, error: () => {}, assert: () => {} },
    GameConfigs_Provider: {},
    LocalData_Storage: { StoreMeFullData: meStore },
    MapEditor_Models_MeHelpers: {},
    MapEditor_Models_MeProxy: {
      reqMeGetAllMapDataTimestamps: () => new Promise(() => {}),
      reqMeGetMapDataArray: (ids) => {
        batchCalls.push(ids)
        const d = createDeferred()
        batchDeferreds.push(d)
        return d.promise
      },
      reqMeGetMapData: () => new Promise(() => {}),
    },
    MapEditor_Models_MeWar: {},
    MapEditors_Constants: {},
    Maps_Constants: {},
    NormalMap_Model_NormalMapModel: {
      getRawData: async () => {
        if (rawDataDeferred != null) {
          await rawDataDeferred.promise
        }
        return fakeSrcMap
      },
    },
    Users_Model: { getSelfUserId: () => selfUserId },
  }
  const extraModules = {
    '../../proto/schema/CommonProto/Map/MapRawData.ts': {
      MapRawData: {
        decode: () => ({
          getMapWidth: () => 10,
          setDesignerName() {},
          setDesignerUserId() {},
          setMapExtraText() {},
          setMapHeight() {},
          setNormalMapId() {},
          setMapNameArray() {},
          setMapTagIdFlags() {},
          setMapWidth() {},
          setModifiedTime() {},
          setPlayersCountUnneutral() {},
          setTileDataArray() {},
          setUnitDataArray() {},
          setTileCustomNameArray() {},
          setUnitCustomNameArray() {},
          getTemplateWarRuleArray: () => [],
          setTemplateWarRuleArray() {},
          getWarEventFullData: () => null,
          setWarEventFullData() {},
        }),
      },
    },
    '../../proto/schema/CommonProto/WarEvent/WarEventFullData.ts': {
      WarEventFullData: class {},
    },
  }
  const runner = createVmRunner(internal, extraModules)
  internal.AuxiliaryTypes_ExternalStore = runner('auxiliaryTypes/ExternalStore.ts')
  internal.AuxiliaryTypes_ChunkSync = runner('auxiliaryTypes/ChunkSync.ts')
  const model = runner('mapEditors/models/MeModel.ts')

  const makeAddEventMsgData = (slotIndex, tsVal, comment) => ({
    getEncodedMapRawData: () => new Uint8Array([1]),
    getReviewStatus: () => 0,
    getSrcNormalMapIdForAddEvent: () => 123,
    getSlotIndex: () => slotIndex,
    getReviewComment: () => comment,
    getDataTimestamp: () => tsVal,
    getGridMarkData: () => null,
  })

  // 1. selfUserId == null returns immediately with 0 batch request and 0 timestamps written
  await model.updateOnMsgMeGetAllMapDataTimestamps({
    getInfoArray: () => [{ getSlotIndex: () => 0, getDataTimestamp: () => 100 }],
  })
  assert.equal(batchCalls.length, 0)
  assert.equal(model.AllDataTimestampsResource.getSnapshot(null).hasData, false)

  // 2. Switching userId (9 -> 10) during getAllDataDictForKey1 aborts hydration, batch request, and timestamps commit
  selfUserId = 9
  meStore.map.set('9:0', { slotIndex: 0, reviewStatus: 0, reviewComment: 'u9', dataTimestamp: 100, mapRawData: {}, srcNormalMapIdForAddEvent: null, gridMarkData: null })
  readAllDeferred = createDeferred()
  const switchDuringIdb = model.updateOnMsgMeGetAllMapDataTimestamps({
    getInfoArray: () => [{ getSlotIndex: () => 0, getDataTimestamp: () => 100 }],
  })
  await flushMicrotasks()
  selfUserId = 10
  readAllDeferred.resolve()
  readAllDeferred = null
  await switchDuringIdb
  assert.equal(batchCalls.length, 0)
  assert.equal(model.MapEditorDataResource.getSnapshot(0).hasData, false)
  assert.equal(model.AllDataTimestampsResource.getSnapshot(null).hasData, false)

  // 3. Switching userId (9 -> 10) while batch RPC is pending prevents timestamps commit
  selfUserId = 9
  const switchDuringBarrier = model.updateOnMsgMeGetAllMapDataTimestamps({
    getInfoArray: () => [{ getSlotIndex: () => 1, getDataTimestamp: () => 200 }],
  })
  await flushMicrotasks()
  assert.deepEqual(toPlain(batchCalls), [[1]])
  selfUserId = 10
  await model.updateOnMsgMeGetMapDataArray({ getDataArray: () => [] })
  batchDeferreds.shift().resolve({ ok: true, data: {} })
  assert.deepEqual({ ...(await switchDuringBarrier) }, { ok: false, reason: 'disconnected' })
  assert.equal(model.AllDataTimestampsResource.getSnapshot(null).hasData, false)

  // 4. Switching userId during convertMapEditorData in updateOnMsgMeGetMapData prevents memory & IDB write
  selfUserId = 9
  const writesBeforeSingle = meStore.writeCalls
  rawDataDeferred = createDeferred()
  const singleSwitch = model.updateOnMsgMeGetMapData({
    getSlotIndex: () => 2,
    getData: () => makeAddEventMsgData(2, 300, 'stale-single'),
  })
  await flushMicrotasks()
  selfUserId = 10
  rawDataDeferred.resolve()
  rawDataDeferred = null
  await singleSwitch
  assert.equal(meStore.writeCalls, writesBeforeSingle)
  assert.equal(model.MapEditorDataResource.getSnapshot(2).hasData, false)

  // 5. Switching userId during convertMapEditorData in updateOnMsgMeGetMapDataArray prevents memory, IDB write, and barrier resolution
  selfUserId = 9
  const writesBeforeArray = meStore.writeCalls
  const pendingTimestamps = model.updateOnMsgMeGetAllMapDataTimestamps({
    getInfoArray: () => [{ getSlotIndex: () => 3, getDataTimestamp: () => 400 }],
  })
  await flushMicrotasks()
  rawDataDeferred = createDeferred()
  const arraySwitch = model.updateOnMsgMeGetMapDataArray({
    getDataArray: () => [makeAddEventMsgData(3, 400, 'stale-batch')],
  })
  await flushMicrotasks()
  selfUserId = 10
  rawDataDeferred.resolve()
  rawDataDeferred = null
  await arraySwitch
  assert.equal(meStore.writeCalls, writesBeforeArray)
  assert.equal(model.MapEditorDataResource.getSnapshot(3).hasData, false)
  batchDeferreds.shift().resolve({ ok: false, reason: 'disconnected' })
  assert.deepEqual({ ...(await pendingTimestamps) }, { ok: false, reason: 'disconnected' })
  assert.equal(model.AllDataTimestampsResource.getSnapshot(null).hasData, false)

  registry.clearRegistryForTest()
})
