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

async function flushMicrotasks(count = 6) {
  for (let i = 0; i < count; ++i) {
    await Promise.resolve()
  }
}

function createMemoryStore1() {
  const map = new Map()
  return {
    map,
    readCalls: 0,
    writeCalls: 0,
    batchWriteCalls: 0,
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
    async setDataBatch(entries) {
      if (entries.length === 0) {
        return
      }
      ++this.writeCalls
      ++this.batchWriteCalls
      for (const [key, value] of entries) {
        if (value == null) {
          map.delete(key)
        } else {
          map.set(key, value)
        }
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
      URL,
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

test('Real internal.ts registers all 27 M3 entries with exact scopes and exposes 27 read-only ReadResources', async () => {
  const load = await loadInternalModules()
  const internal = await load(path.join(srcDir, 'internal.ts'))
  const registry = internal.AppSessions_DomainReadModelRegistry

  try {
    const expectedEntries = [
      // Users_Model (3)
      ['Users_Model.UserPublicInfoResource', 'public'],
      ['Users_Model.UserBriefInfoResource', 'public'],
      ['Users_Model.UserOnlineStateResource', 'public'],
      // GameConfigs_Provider (2)
      ['GameConfigs_Provider.LatestVersionResource', 'public'],
      ['GameConfigs_Provider.GameConfigResource', 'public'],
      // Common_Model_CommonModel (1)
      ['Common_Model_CommonModel.CoStatisticsResource', 'public'],
      // NormalMap_Model_NormalMapModel (6)
      ['NormalMap_Model_NormalMapModel.MapTagResource', 'public'],
      ['NormalMap_Model_NormalMapModel.ReviewingMapsResource', 'user'],
      ['NormalMap_Model_NormalMapModel.EnabledNormalMapIdSetResource', 'public'],
      ['NormalMap_Model_NormalMapModel.BriefDataVersionResource', 'public'],
      ['NormalMap_Model_NormalMapModel.BriefDataResource', 'public'],
      ['NormalMap_Model_NormalMapModel.RawDataResource', 'public'],
      // MultiPlayerWar_Model_MpwModel (7)
      ['MultiPlayerWar_Model_MpwModel.JoinedMpwIdArrayResource', 'user'],
      ['MultiPlayerWar_Model_MpwModel.WarTimestampResource', 'public'],
      ['MultiPlayerWar_Model_MpwModel.WarProgressInfoResource', 'public'],
      ['MultiPlayerWar_Model_MpwModel.OngoingWarDataResource', 'user'],
      ['MultiPlayerWar_Model_MpwModel.HalfwayReplayDataResource', 'user'],
      ['MultiPlayerWar_Model_MpwModel.UnitStatisticsResource', 'user'],
      ['MultiPlayerWar_Model_MpwModel.WarSettingsResource', 'public'],
      // WatchWar_Model_WwModel (3)
      ['WatchWar_Model_WwModel.WatchWarDataResource', 'user'],
      ['WatchWar_Model_WwModel.WatchIncomingInfoResource', 'user'],
      ['WatchWar_Model_WwModel.WatchOutgoingInfoResource', 'user'],
      // ReplayWar_Model_RwModel (5)
      ['ReplayWar_Model_RwModel.ReplaySelfRatingResource', 'user'],
      ['ReplayWar_Model_RwModel.ReplayIdSetResource', 'public'],
      ['ReplayWar_Model_RwModel.InfoVersionResource', 'public'],
      ['ReplayWar_Model_RwModel.ReplayInfoResource', 'public'],
      ['ReplayWar_Model_RwModel.ReplayDataResource', 'public'],
    ]

    assert.equal(expectedEntries.length, 27)
    const entryMap = new Map(registry.getRegisteredEntries().map(e => [e.id, e.scope]))
    assert.equal(entryMap.has('NormalMap_Model_NormalMapModel._briefDataArrayAccessor'), false)
    assert.equal(entryMap.has('ReplayWar_Model_RwModel._replayInfoArrayAccessor'), false)
    for (const [id, scope] of expectedEntries) {
      assert.equal(entryMap.get(id), scope, `Registry scope mismatch for ${id}`)
    }

    const exportedResources = [
      ['Users_Model', 'UserPublicInfoResource'],
      ['Users_Model', 'UserBriefInfoResource'],
      ['Users_Model', 'UserOnlineStateResource'],
      ['GameConfigs_Provider', 'LatestVersionResource'],
      ['GameConfigs_Provider', 'GameConfigResource'],
      ['Common_Model_CommonModel', 'CoStatisticsResource'],
      ['NormalMap_Model_NormalMapModel', 'MapTagResource'],
      ['NormalMap_Model_NormalMapModel', 'ReviewingMapsResource'],
      ['NormalMap_Model_NormalMapModel', 'EnabledNormalMapIdSetResource'],
      ['NormalMap_Model_NormalMapModel', 'BriefDataVersionResource'],
      ['NormalMap_Model_NormalMapModel', 'BriefDataResource'],
      ['NormalMap_Model_NormalMapModel', 'RawDataResource'],
      ['MultiPlayerWar_Model_MpwModel', 'JoinedMpwIdArrayResource'],
      ['MultiPlayerWar_Model_MpwModel', 'WarTimestampResource'],
      ['MultiPlayerWar_Model_MpwModel', 'WarProgressInfoResource'],
      ['MultiPlayerWar_Model_MpwModel', 'OngoingWarDataResource'],
      ['MultiPlayerWar_Model_MpwModel', 'HalfwayReplayDataResource'],
      ['MultiPlayerWar_Model_MpwModel', 'UnitStatisticsResource'],
      ['MultiPlayerWar_Model_MpwModel', 'WarSettingsResource'],
      ['WatchWar_Model_WwModel', 'WatchWarDataResource'],
      ['WatchWar_Model_WwModel', 'WatchIncomingInfoResource'],
      ['WatchWar_Model_WwModel', 'WatchOutgoingInfoResource'],
      ['ReplayWar_Model_RwModel', 'ReplaySelfRatingResource'],
      ['ReplayWar_Model_RwModel', 'ReplayIdSetResource'],
      ['ReplayWar_Model_RwModel', 'InfoVersionResource'],
      ['ReplayWar_Model_RwModel', 'ReplayInfoResource'],
      ['ReplayWar_Model_RwModel', 'ReplayDataResource'],
    ]

    assert.equal(exportedResources.length, 27)
    for (const [ns, exportName] of exportedResources) {
      assertReadOnlyResource(internal[ns][exportName], `${ns}.${exportName}`)
    }
  } finally {
    registry.resetAllForTest()
  }
})

test('GameConfigs_Provider and Common_Model_CommonModel obey public ReadResource lifecycle and guard async binary loads', async () => {
  const versionDeferreds = []
  const coStatDeferreds = []
  const fetchDeferredMap = new Map()
  const serverTime = 100

  class FakeGameConfig {
    constructor(version, raw) {
      this.version = version
      this.raw = raw
    }
  }

  class FakeRpcError extends Error {
    constructor(reason, errorCode) {
      super(`RPC failed: ${reason}`)
      this.reason = reason
      this.errorCode = errorCode
    }
  }

  const internal = {
    Logger: { warn: () => {} },
    Timer_TimerModel: {
      getServerTimestamp: () => serverTime,
      checkAndUpdateServerTimestamp: () => {},
    },
    Networks_Manager: {
      isConnected: () => true,
      getServerUrl: () => 'wss://ws_test.tinywars.online',
      RpcError: FakeRpcError,
    },
    Utils_ServerErrorCode: {
      ServerErrorCode: {
        Common_RequestTooFrequent_0001: 3,
      },
    },
    GameConfigs_Gateway: {
      reqCommonLatestConfigVersion: () => {
        const d = createDeferred()
        versionDeferreds.push(d)
        return d.promise
      },
    },
    GameConfigs_GameConfig: {
      GameConfig: FakeGameConfig,
    },
    Helpers_Text: {
      getNumText: (n, len) => String(n).padStart(len, '0'),
    },
    Common_Model_CommonProxy: {
      reqCommonGetCoStatistics: () => {
        const d = createDeferred()
        coStatDeferreds.push(d)
        return d.promise
      },
    },
    LocalData_Storage: {
      getShowTileAnimation: () => false,
      getShowUnitAnimation: () => false,
      StoreGameConfig: {
        getData: async () => null,
        setData: async () => {},
      },
    },
    Helpers_FrameScheduler: { startFrameLoop: () => ({ cancel: () => {} }) },
    Helpers_ImageSource: {},
  }
  const extraModules = {
    '../proto/schema/CommonProto/Config/FullConfig.ts': {
      FullConfig: {
        decode: (bytes) => ({ bytesLen: bytes.length }),
      },
    },
  }

  const run = createVmRunner(internal, extraModules)
  internal.Helpers_Misc = run('helpers/Misc.ts')
  internal.Urls_Utils = run('urls/Utils.ts')
  internal.AuxiliaryTypes_CachedDataAccessor = run('auxiliaryTypes/CachedDataAccessor.ts')
  internal.AuxiliaryTypes_ReadResource = run('auxiliaryTypes/ReadResource.ts')
  internal.AppSessions_DomainReadModelRegistry = run('appSessions/DomainReadModelRegistry.ts')
  internal.GameConfigs_Provider = run('gameConfigs/Provider.ts')
  internal.AuxiliaryTypes_ExternalStore = run('auxiliaryTypes/ExternalStore.ts')
  internal.Common_Model_CommonModel = run('common/model/CommonModel.ts')

  const registry = internal.AppSessions_DomainReadModelRegistry
  const gc = internal.GameConfigs_Provider
  const cm = internal.Common_Model_CommonModel

  const makeOkBinResponse = (bytes) => ({
    ok: true,
    status: 200,
    headers: { get: () => null },
    arrayBuffer: async () => new Uint8Array(bytes).buffer,
  })
  gc.setRuntimeAdapterForTest({
    fetch: (url) => {
      const d = createDeferred()
      fetchDeferredMap.set(url, d)
      return d.promise
    },
  })

  // LatestVersionResource happy path, single-write Active Fetch Token, & public logout preservation
  const pVer = gc.getLatestConfigVersion()
  assert.equal(versionDeferreds.length, 1)
  gc.setLatestConfigVersion('V0000042')
  const verRevAfterSet = gc.LatestVersionResource.getSnapshot(null).revision
  versionDeferreds[0].resolve({ ok: true, data: { getVersion: () => 'V0000042' } })
  assert.equal(await pVer, 'V0000042')
  await flushMicrotasks()
  assert.equal(gc.LatestVersionResource.getSnapshot(null).data, 'V0000042')
  assert.equal(gc.LatestVersionResource.getSnapshot(null).revision, verRevAfterSet)

  // GameConfigResource happy path
  const pCfg1 = gc.getGameConfig('V0000042')
  await flushMicrotasks(16)
  const d1 = fetchDeferredMap.get('https://ws_test.tinywars.online/api/config/V0000042.bin')
  assert.ok(d1)
  d1.resolve(makeOkBinResponse([1, 2, 3]))
  const cfg1 = await pCfg1
  assert.equal(cfg1.version, 'V0000042')
  assert.deepEqual(cfg1.raw, { bytesLen: 3 })

  // GameConfigResource abort mid-fetch discards late completion
  const pCfg2 = gc.GameConfigResource.load('V0000043')
  await flushMicrotasks(16)
  const d2 = fetchDeferredMap.get('https://ws_test.tinywars.online/api/config/V0000043.bin')
  assert.ok(d2)
  registry.handleNetworkDisconnected()
  assert.equal(await pCfg2, null)
  d2.resolve(makeOkBinResponse([4, 5]))
  await flushMicrotasks(16)
  assert.equal(gc.GameConfigResource.getSnapshot('V0000043').status, 'idle')
  assert.equal(gc.GameConfigResource.getSnapshot('V0000043').data, null)

  // GameConfigResource fetch rejection resolves null & records error state
  const pCfgErr = gc.GameConfigResource.load('V0000044')
  await flushMicrotasks(16)
  const dErr = fetchDeferredMap.get('https://ws_test.tinywars.online/api/config/V0000044.bin')
  assert.ok(dErr)
  const fetchErr = new Error('network down')
  dErr.reject(fetchErr)
  assert.equal(await pCfgErr, null)
  assert.equal(gc.GameConfigResource.getSnapshot('V0000044').status, 'error')
  assert.equal(gc.GameConfigResource.getSnapshot('V0000044').error, fetchErr)

  // GameConfigResource ABA race: request #1 aborted, request #2 started, late #1 reject/resolve cannot affect #2
  const pAba1 = gc.GameConfigResource.load('V0000045')
  await flushMicrotasks(16)
  const dAba1 = fetchDeferredMap.get('https://ws_test.tinywars.online/api/config/V0000045.bin')
  assert.ok(dAba1)
  registry.handleNetworkDisconnected()
  assert.equal(await pAba1, null)

  const pAba2 = gc.GameConfigResource.load('V0000045')
  await flushMicrotasks(16)
  const dAba2 = fetchDeferredMap.get('https://ws_test.tinywars.online/api/config/V0000045.bin')
  assert.notEqual(dAba2, dAba1)
  assert.equal(gc.GameConfigResource.getSnapshot('V0000045').isFetching, true)

  dAba1.reject(new Error('stale req #1 error'))
  await flushMicrotasks(16)
  assert.equal(gc.GameConfigResource.getSnapshot('V0000045').isFetching, true)
  assert.equal(gc.GameConfigResource.getSnapshot('V0000045').status, 'loading')

  dAba2.resolve(makeOkBinResponse([9, 8, 7]))
  const cfgAba2 = await pAba2
  assert.equal(cfgAba2.version, 'V0000045')
  assert.deepEqual(toPlain(cfgAba2.raw), { bytesLen: 3 })

  // Late resolve of an earlier aborted request cannot overwrite newer ready data
  const pAba3 = gc.GameConfigResource.load('V0000046')
  await flushMicrotasks(16)
  const dAba3 = fetchDeferredMap.get('https://ws_test.tinywars.online/api/config/V0000046.bin')
  assert.ok(dAba3)
  registry.handleNetworkDisconnected()
  assert.equal(await pAba3, null)
  const pAba4 = gc.GameConfigResource.load('V0000046')
  await flushMicrotasks(16)
  const dAba4 = fetchDeferredMap.get('https://ws_test.tinywars.online/api/config/V0000046.bin')
  dAba4.resolve(makeOkBinResponse([1]))
  assert.deepEqual(toPlain((await pAba4).raw), { bytesLen: 1 })
  dAba3.resolve(makeOkBinResponse([1, 2, 3, 4]))
  await flushMicrotasks(16)
  assert.deepEqual(toPlain(gc.GameConfigResource.getSnapshot('V0000046').data.raw), { bytesLen: 1 })

  // CoStatisticsResource happy path & single-write Active Fetch Token
  const pCo = cm.getCoStatistics()
  assert.equal(coStatDeferreds.length, 1)
  const fakeStats = { tag: 'stats' }
  cm.setCoStatistics(fakeStats)
  const coRevAfterSet = cm.CoStatisticsResource.getSnapshot(null).revision
  coStatDeferreds[0].resolve({ ok: true, data: fakeStats })
  assert.equal(await pCo, fakeStats)
  await flushMicrotasks()
  assert.equal(cm.CoStatisticsResource.getSnapshot(null).revision, coRevAfterSet)

  // Logout preserves public data, resetAllForTest clears it
  registry.handleUserLogout()
  assert.equal(gc.LatestVersionResource.getSnapshot(null).status, 'ready')
  assert.equal(gc.GameConfigResource.getSnapshot('V0000042').status, 'ready')
  assert.equal(cm.CoStatisticsResource.getSnapshot(null).status, 'ready')

  registry.resetAllForTest()
  assert.equal(gc.LatestVersionResource.getSnapshot(null).status, 'idle')
  assert.equal(gc.GameConfigResource.getSnapshot('V0000042').status, 'idle')
  assert.equal(cm.CoStatisticsResource.getSnapshot(null).status, 'idle')
})

test('NormalMapModel: immutable Set updates, layered IDB SWR/fresh hits, batch hydration, barrier abort, and user-scoped ReviewingMapsResource', async () => {
  const briefStore = createMemoryStore1()
  const rawStore = createMemoryStore1()
  const requested = {
    reviewing: 0,
    enabledVersions: 0,
    briefArray: [],
    briefs: [],
    raws: [],
    versions: [],
  }
  let isCommittee = false
  let model = null

  const makeBrief = (id, dataVersion, modifiedTime, schemaVersion = 1) => ({
    getNormalMapExtraData: () => ({ getNormalMapId: () => id, getIsEnabled: () => true }),
    getDataVersion: () => dataVersion,
    getMapModifiedTime: () => modifiedTime,
    getSchemaVersion: () => schemaVersion,
  })
  const makeRaw = (id, modifiedTime) => ({
    id,
    getModifiedTime: () => modifiedTime,
  })

  const briefArrayDeferreds = []
  const warnings = []
  const internal = {
    ...createMockRpcEnv(),
    Logger: { warn: (...args) => warnings.push(args) },
    Timer_TimerModel: { getServerTimestamp: () => 200 },
    Utils_ClientErrorCode: { ClientErrorCode: {} },
    Users_Model: { getIsSelfMapCommittee: () => isCommittee },
    Lang_Utils: {},
    Maps_Constants: { SortType: {} },
    LocalData_Storage: {
      StoreNormalMapBriefData: briefStore,
      StoreNormalMapRawData: rawStore,
    },
    NormalMap_Model_NormalMapProxy: {
      reqMapGetMapTag: () => new Promise(() => {}),
      reqMmGetReviewingMaps: () => { ++requested.reviewing; return new Promise(() => {}) },
      reqNormalMapGetAllEnabledBriefDataVersions: () => { ++requested.enabledVersions; return new Promise(() => {}) },
      reqNormalMapGetBriefDataVersion: (id) => {
        requested.versions.push(id)
        if (id === 50) return Promise.resolve({ ok: false, reason: 'serverError', errorCode: 501 })
        return new Promise(() => {})
      },
      reqNormalMapGetBriefDataArray: (ids) => {
        requested.briefArray.push(ids)
        const d = createDeferred()
        briefArrayDeferreds.push(d)
        return d.promise
      },
      reqNormalMapGetBriefData: (id) => { requested.briefs.push(id); return new Promise(() => {}) },
      reqGetMapRawData: (id) => { requested.raws.push(id); return new Promise(() => {}) },
    },
  }
  const extraModules = {
    '../../proto/schema/CommonProto/Map/NormalMapBriefData.ts': {
      NormalMapBriefData: {
        decode: (encoded) => makeBrief(encoded.id, encoded.dataVersion, encoded.modifiedTime, encoded.schemaVersion ?? 1),
      },
    },
  }

  const run = createVmRunner(internal, extraModules)
  internal.Helpers_Misc = run('helpers/Misc.ts')
  internal.AuxiliaryTypes_CachedDataAccessor = run('auxiliaryTypes/CachedDataAccessor.ts')
  internal.AuxiliaryTypes_ExternalStore = run('auxiliaryTypes/ExternalStore.ts')
  internal.AuxiliaryTypes_ChunkSync = run('auxiliaryTypes/ChunkSync.ts')
  internal.AuxiliaryTypes_ReadResource = run('auxiliaryTypes/ReadResource.ts')
  internal.AppSessions_DomainReadModelRegistry = run('appSessions/DomainReadModelRegistry.ts')
  model = run('normalMap/model/NormalMapModel.ts')

  const registry = internal.AppSessions_DomainReadModelRegistry

  // ReviewingMapsResource: non-committee returns [] without requesting
  assert.deepEqual(toPlain(await model.getMmReviewingMaps()), [])
  assert.equal(requested.reviewing, 0)

  // Committee loads reviewing maps; snapshot is frozen; logout clears user-scoped ReviewingMapsResource
  isCommittee = true
  const pRev = model.getMmReviewingMaps()
  assert.equal(requested.reviewing, 1)
  const callerMaps = [{ id: 'm1' }]
  model.updateOnMsgMmGetReviewingMaps(callerMaps)
  callerMaps.push({ id: 'm2' })
  const revList = await pRev
  assert.deepEqual(toPlain(revList), [{ id: 'm1' }])
  assert.equal(Object.isFrozen(model.ReviewingMapsResource.getSnapshot(null).data), true)
  revList.push({ id: 'mutated' })
  assert.equal(model.ReviewingMapsResource.getSnapshot(null).data.length, 1)

  // Seed fresh IDB entry for map 1, stale IDB entry for map 2
  const freshBrief1 = makeBrief(1, 10, 1000)
  const staleBrief2 = makeBrief(2, 5, 500)
  await briefStore.setData(1, freshBrief1)
  await briefStore.setData(2, staleBrief2)
  briefStore.writeCalls = 0
  briefStore.readCalls = 0

  // Start an in-flight load for map 1 before batch hydration arrives; setData({ persist: false }) must settle it
  const pInFlightBrief1 = model.BriefDataResource.load(1)
  assert.equal(model.BriefDataResource.getSnapshot(1).isFetching, true)

  // Batch hydration: map 1 hydrates memory directly (0 redundant IDB write); map 2 requests network array
  const batchPromise = model.updateOnMsgNormalMapGetAllEnabledBriefDataVersions({
    getInfoArray: () => [
      { getNormalMapId: () => 1, getDataVersion: () => 10 },
      { getNormalMapId: () => 2, getDataVersion: () => 6 },
    ],
  })
  await flushMicrotasks()
  assert.equal(await pInFlightBrief1, freshBrief1)
  assert.equal(model.BriefDataResource.getSnapshot(1).isFetching, false)
  assert.deepEqual(toPlain(requested.briefArray), [[2]])
  assert.equal(model.BriefDataResource.getSnapshot(1).status, 'ready')
  assert.equal(model.BriefDataResource.getSnapshot(1).data, freshBrief1)
  assert.equal(briefStore.writeCalls, 0)
  // Still awaiting batch barrier; EnabledNormalMapIdSetResource is loading (triggered by pInFlightBrief1) and not yet populated.
  assert.equal(model.EnabledNormalMapIdSetResource.getSnapshot(null).status, 'loading')
  assert.equal(model.EnabledNormalMapIdSetResource.getSnapshot(null).data, null)

  briefArrayDeferreds.shift().resolve({
    ok: true,
    data: {
      getEncodedBriefDataArray: () => [{ id: 2, dataVersion: 6, modifiedTime: 600, schemaVersion: 1 }],
    },
  })
  await batchPromise
  assert.equal(model.BriefDataResource.getSnapshot(2).status, 'ready')
  assert.equal(model.BriefDataResource.getSnapshot(2).data.getDataVersion(), 6)
  // Catalog batch persistence writes the entire chunk in a single setDataBatch call.
  assert.equal(briefStore.writeCalls, 1)
  assert.equal(briefStore.batchWriteCalls, 1)
  assert.deepEqual([...model.EnabledNormalMapIdSetResource.getSnapshot(null).data], [1, 2])

  // Empty batch triggers zero additional batch writes; setDataBatch rejection logs warning and still hydrates memory.
  await model.updateOnMsgNormalMapGetBriefDataArray({ getEncodedBriefDataArray: () => [] })
  assert.equal(briefStore.batchWriteCalls, 1)
  const origBriefSetDataBatch = briefStore.setDataBatch
  const briefBatchErr = new Error('brief setDataBatch boom')
  briefStore.setDataBatch = async () => { throw briefBatchErr }
  try {
    await model.updateOnMsgNormalMapGetBriefDataArray({
      getEncodedBriefDataArray: () => [{ id: 78, dataVersion: 4, modifiedTime: 400, schemaVersion: 1 }],
    })
    assert.equal(model.BriefDataResource.getSnapshot(78).status, 'ready')
    assert.equal(model.BriefDataResource.getSnapshot(78).data.getDataVersion(), 4)
    assert.equal(warnings.length, 1)
    assert.match(warnings[0][0], /updateOnMsgNormalMapGetBriefDataArray/)
    assert.equal(warnings[0][1], briefBatchErr)
  } finally {
    briefStore.setDataBatch = origBriefSetDataBatch
  }

  // Copy isolation on getEnabledNormalMapIdSet
  const setCopy = await model.getEnabledNormalMapIdSet()
  setCopy.add(999)
  assert.equal(model.EnabledNormalMapIdSetResource.getSnapshot(null).data.has(999), false)

  // updateOnMsgNormalMapGetBriefDataVersion replaces Set reference & notifies; no-op when unchanged
  const prevSetRef = model.EnabledNormalMapIdSetResource.getSnapshot(null).data
  const enabledNotifications = []
  const unsubEnabled = model.EnabledNormalMapIdSetResource.subscribe(null, () => {
    enabledNotifications.push(model.EnabledNormalMapIdSetResource.getSnapshot(null).data)
  })
  await model.updateOnMsgNormalMapGetBriefDataVersion({
    getNormalMapId: () => 3,
    getDataVersion: () => 1,
    getIsEnabled: () => true,
  })
  assert.equal(enabledNotifications.length, 1)
  assert.notEqual(enabledNotifications[0], prevSetRef)
  assert.equal(enabledNotifications[0].has(3), true)
  assert.equal(prevSetRef.has(3), false)

  // No-op when already enabled
  await model.updateOnMsgNormalMapGetBriefDataVersion({
    getNormalMapId: () => 3,
    getDataVersion: () => 2,
    getIsEnabled: () => true,
  })
  assert.equal(enabledNotifications.length, 1)
  unsubEnabled()

  // RawDataResource: stale IDB hydrates SWR (hydrateStaleLocal: true) while awaiting network
  const staleRaw2 = makeRaw(2, 500)
  await rawStore.setData(2, staleRaw2)
  const rawHistory = []
  model.RawDataResource.subscribe(2, () => {
    const s = model.RawDataResource.getSnapshot(2)
    rawHistory.push({ status: s.status, data: s.data, isFetching: s.isFetching, isStale: s.isStale })
  })
  const pRaw2 = model.getRawData(2)
  await flushMicrotasks(24)
  assert.deepEqual(requested.raws, [2])
  assert.ok(rawHistory.some(h => h.status === 'ready' && h.data === staleRaw2 && h.isFetching && h.isStale))
  const freshRaw2 = makeRaw(2, 600)
  await model.updateOnMsgMapGetRawData({ getNormalMapId: () => 2, getMapRawData: () => freshRaw2 })
  assert.equal(await pRaw2, freshRaw2)
  assert.equal(model.RawDataResource.getSnapshot(2).isStale, false)

  // Sub-request failure prevents repopulating EnabledNormalMapIdSetResource
  const batchPromise2 = model.updateOnMsgNormalMapGetAllEnabledBriefDataVersions({
    getInfoArray: () => [{ getNormalMapId: () => 99, getDataVersion: () => 1 }],
  })
  await flushMicrotasks()
  briefArrayDeferreds.shift().resolve({ ok: false, reason: 'disconnected' })
  const batchRes2 = await batchPromise2
  assert.equal(batchRes2.ok, false)
  assert.equal(model.EnabledNormalMapIdSetResource.getSnapshot(null).data.has(99), false)

  // RPC error result forwards errorCode directly without retry
  const pBriefErr = model.getBriefData(50)
  assert.equal(await pBriefErr, null)
  assert.equal(model.BriefDataVersionResource.getSnapshot(50).status, 'error')
  assert.equal(model.BriefDataVersionResource.getSnapshot(50).error?.errorCode, 501)

  // Logout clears user-scoped ReviewingMapsResource while preserving public resources
  model.setMapTag({ tag: 't' })
  registry.handleUserLogout()
  assert.equal(model.ReviewingMapsResource.getSnapshot(null).status, 'idle')
  assert.equal(model.MapTagResource.getSnapshot(null).status, 'ready')
  assert.equal(model.EnabledNormalMapIdSetResource.getSnapshot(null).status, 'ready')
  assert.equal(model.BriefDataResource.getSnapshot(1).status, 'ready')
  assert.equal(model.RawDataResource.getSnapshot(2).status, 'ready')

  registry.resetAllForTest()
  assert.equal(model.MapTagResource.getSnapshot(null).status, 'idle')
  assert.equal(model.EnabledNormalMapIdSetResource.getSnapshot(null).status, 'idle')
})

test('MpwModel: hydrateStaleLocal false on ongoing/halfway wars, UnitStatistics fail bugfix, immutable IDB WarSettings, and user/public scopes', async () => {
  const progressStore = createMemoryStore1()
  const settingsStore = createMemoryStore1()
  const ongoingStore = createMemoryStore2()
  const halfwayStore = createMemoryStore2()
  const unitStatsStore = createMemoryStore2()
  let selfUserId = 100
  const reqs = {
    joined: 0,
    timestamps: [],
    progress: [],
    ongoing: [],
    halfway: [],
    unitStats: [],
    settings: [],
  }

  const makeSerial = (modifiedTime, label) => ({
    label,
    getModifiedTime: () => modifiedTime,
    clone() { return makeSerial(modifiedTime, label) },
    getExecutedOperationManager: () => ({ setExecutedOperationArray: () => {} }),
  })

  const internal = {
    ...createMockRpcEnv(),
    Logger: { warn: () => {} },
    Timer_TimerModel: { getServerTimestamp: () => 500 },
    Users_Model: { getSelfUserId: () => selfUserId },
    LocalData_Storage: {
      StoreMpwWarProgressInfo: progressStore,
      StoreMpwOngoingWarData: ongoingStore,
      StoreMpwHalfwayReplayData: halfwayStore,
      StoreMpwUnitStatistics: unitStatsStore,
      StoreMpwWarSettings: settingsStore,
    },
    HalfwayReplayWar_Model_HrwModel: { generateExecutedActions: () => [] },
    MultiPlayerWar_Model_MpwProxy: {
      reqMpwCommonGetJoinedMpwIdArray: () => { ++reqs.joined; return new Promise(() => {}) },
      reqMpwCommonGetWarTimestamp: (id) => { reqs.timestamps.push(id); return new Promise(() => {}) },
      reqMpwCommonGetWarTimestampArray: (ids) => { reqs.timestamps.push(...ids); return new Promise(() => {}) },
      reqMpwCommonGetWarProgressInfo: (id) => { reqs.progress.push(id); return new Promise(() => {}) },
      reqMpwCommonGetWarProgressInfoArray: (ids) => { reqs.progress.push(...ids); return new Promise(() => {}) },
      reqMpwCommonContinueWar: (id) => { reqs.ongoing.push(id); return new Promise(() => {}) },
      reqMpwCommonGetHalfwayReplayData: (id) => { reqs.halfway.push(id); return new Promise(() => {}) },
      reqMpwCommonGetUnitStatistics: (id) => {
        reqs.unitStats.push(id)
        if (id === 12) return Promise.resolve({ ok: false, reason: 'serverError', errorCode: 777 })
        return new Promise(() => {})
      },
      reqMpwCommonGetWarSettings: (id) => { reqs.settings.push(id); return new Promise(() => {}) },
      reqMpwCommonGetWarSettingsArray: (ids) => { reqs.settings.push(...ids); return new Promise(() => {}) },
    },
    CoopCustomWar_Model_CcwWar: {},
    BootTimers_Constants: {},
    GameConfigs_Provider: {},
    MultiCustomWar_Model_McwWar: {},
    MultiFreeWar_Model_MfwWar: {},
    MultiMatchWar_Model_MmwWar: {},
    MultiRankWar_Model_MrwWar: {},
    AutoTourneys_Wars_War: {},
    Players_Constants: {},
    Wars_Constants: {},
    WarOperations_Executors_Executor: {},
    Lang_Utils: {},
    GameModes_Utils: {},
    NormalMap_Model_NormalMapModel: {},
    WarRules_Utils_CommonData: {},
    WarSettings_Utils_MpwWarSettings: {},
    Helpers_GameFlow: {},
    MultiPlayerWar_Model_MpwModel: {},
    Lang_Constants: {},
    Lang_TextType: {},
    UiBridges_AppUiBridge: {},
    WarTypes_Constants: {},
  }

  const run = createVmRunner(internal)
  internal.Helpers_Misc = run('helpers/Misc.ts')
  internal.AuxiliaryTypes_CachedDataAccessor = run('auxiliaryTypes/CachedDataAccessor.ts')
  internal.AuxiliaryTypes_ReadResource = run('auxiliaryTypes/ReadResource.ts')
  internal.AppSessions_DomainReadModelRegistry = run('appSessions/DomainReadModelRegistry.ts')
  internal.Notifications_Dispatcher = run('notifications/Dispatcher.ts')
  const mpw = run('multiPlayerWar/model/MpwModel.ts')
  internal.MultiPlayerWar_Model_MpwModel = mpw
  const registry = internal.AppSessions_DomainReadModelRegistry

  // JoinedMpwIdArrayResource: frozen snapshot, returns copy, cleared on logout
  const pJoined = mpw.getJoinedMpwIdArray()
  const rawJoined = [1, 2]
  mpw.updateOnMsgMpwCommonGetJoinedMpwIdArray({ getWarIdArray: () => rawJoined })
  rawJoined.push(999)
  const joinedCopy = await pJoined
  assert.deepEqual(toPlain(joinedCopy), [1, 2])
  assert.equal(Object.isFrozen(mpw.JoinedMpwIdArrayResource.getSnapshot(null).data), true)
  joinedCopy.push(888)
  assert.deepEqual([...mpw.JoinedMpwIdArrayResource.getSnapshot(null).data], [1, 2])

  // Seed timestamp = 200 for war 10
  mpw.updateOnMsgMpwCommonGetWarTimestamp({ getWarId: () => 10, getTimestamp: () => 200 })

  // OngoingWarDataResource & HalfwayReplayDataResource: stale IDB (100 < 200) must NOT flash
  await ongoingStore.setData(100, 10, makeSerial(100, 'stale-ongoing'))
  await halfwayStore.setData(100, 10, makeSerial(100, 'stale-halfway'))
  const ongoingHistory = []
  const halfwayHistory = []
  mpw.OngoingWarDataResource.subscribe(10, () => ongoingHistory.push(mpw.OngoingWarDataResource.getSnapshot(10)))
  mpw.HalfwayReplayDataResource.subscribe(10, () => halfwayHistory.push(mpw.HalfwayReplayDataResource.getSnapshot(10)))

  const pOngoing = mpw.getOngoingWarData(10)
  const pHalfway = mpw.getHalfwayReplayData(10)
  await flushMicrotasks()
  assert.deepEqual(reqs.ongoing, [10])
  assert.deepEqual(reqs.halfway, [10])
  assert.equal(ongoingHistory.some(s => s.data?.label === 'stale-ongoing'), false)
  assert.equal(halfwayHistory.some(s => s.data?.label === 'stale-halfway'), false)

  const freshOngoing = makeSerial(200, 'fresh-ongoing')
  const freshHalfway = makeSerial(200, 'fresh-halfway')
  await mpw.updateOnMsgMpwCommonContinueWar({ getWarId: () => 10, getWar: () => freshOngoing })
  await mpw.updateOnMsgMpwCommonGetHalfwayReplayData({ getWarId: () => 10, getWarData: () => freshHalfway })
  assert.equal(await pOngoing, freshOngoing)
  assert.equal((await pHalfway).label, 'fresh-halfway')

  // userId == null skips IDB safely for user-scoped layered resources
  selfUserId = null
  ongoingStore.readCalls = 0
  const pOngoingAnon = mpw.getOngoingWarData(11)
  mpw.updateOnMsgMpwCommonGetWarTimestamp({ getWarId: () => 11, getTimestamp: () => 50 })
  await flushMicrotasks()
  assert.equal(ongoingStore.readCalls, 0)
  registry.handleNetworkDisconnected()
  assert.equal(await pOngoingAnon, null)
  selfUserId = 100

  // Bugfix check: UnitStatistics RPC failure targets UnitStatisticsResource (NOT HalfwayReplayDataResource)
  mpw.updateOnMsgMpwCommonGetWarTimestamp({ getWarId: () => 12, getTimestamp: () => 50 })
  const pUnitErr = mpw.getUnitStatistics(12)
  assert.equal(await pUnitErr, null)
  assert.equal(mpw.UnitStatisticsResource.getSnapshot(12).status, 'error')
  assert.equal(mpw.UnitStatisticsResource.getSnapshot(12).error?.errorCode, 777)
  assert.equal(mpw.HalfwayReplayDataResource.getSnapshot(12).status, 'idle')

  // WarSettingsResource: immutable IDB hit (0 network) & public lifecycle
  const cachedSettings = { warId: 10, settings: true }
  await settingsStore.setData(10, cachedSettings)
  assert.equal(await mpw.getWarSettings(10), cachedSettings)
  assert.deepEqual(reqs.settings, [])

  // WarProgressInfoResource: public lifecycle
  const progress = { getModifiedTime: () => 250 }
  await mpw.updateOnMsgMpwCommonGetWarProgressInfo({ getWarId: () => 10, getWarProgressInfo: () => progress })

  // Logout clears user resources (including HalfwayReplayDataResource!) and preserves public resources
  registry.handleUserLogout()
  assert.equal(mpw.JoinedMpwIdArrayResource.getSnapshot(null).status, 'idle')
  assert.equal(mpw.OngoingWarDataResource.getSnapshot(10).status, 'idle')
  assert.equal(mpw.HalfwayReplayDataResource.getSnapshot(10).status, 'idle')
  assert.equal(mpw.UnitStatisticsResource.getSnapshot(12).status, 'idle')
  assert.equal(mpw.WarTimestampResource.getSnapshot(10).status, 'ready')
  assert.equal(mpw.WarProgressInfoResource.getSnapshot(10).status, 'ready')
  assert.equal(mpw.WarSettingsResource.getSnapshot(10).status, 'ready')

  registry.resetAllForTest()
  assert.equal(mpw.WarTimestampResource.getSnapshot(10).status, 'idle')
  assert.equal(mpw.WarProgressInfoResource.getSnapshot(10).status, 'idle')
  assert.equal(mpw.WarSettingsResource.getSnapshot(10).status, 'idle')
})

test('WwModel: hydrateStaleLocal false on WatchWarDataResource and legacy war ID arrays cleared on logout/reset', async () => {
  const watchStore = createMemoryStore2()
  const reqs = { watch: [], incoming: [], outgoing: [] }

  const internal = {
    ...createMockRpcEnv(),
    Logger: { warn: () => {} },
    Timer_TimerModel: { getServerTimestamp: () => 500 },
    Users_Model: { getSelfUserId: () => 200 },
    MultiPlayerWar_Model_MpwModel: {
      getWarTimestamp: async () => 300,
    },
    LocalData_Storage: {
      StoreMpwWatchWarData: watchStore,
    },
    WatchWar_Model_WwProxy: {
      reqWatchContinueWar: (id) => { reqs.watch.push(id); return new Promise(() => {}) },
      reqMpwWatchGetIncomingInfo: (id) => { reqs.incoming.push(id); return new Promise(() => {}) },
      reqMpwWatchGetIncomingInfoArray: (ids) => { reqs.incoming.push(...ids); return new Promise(() => {}) },
      reqMpwWatchGetOutgoingInfo: (id) => { reqs.outgoing.push(id); return new Promise(() => {}) },
      reqMpwWatchGetOutgoingInfoArray: (ids) => { reqs.outgoing.push(...ids); return new Promise(() => {}) },
    },
    Wars_Constants: {},
    Utils_ClientErrorCode: { ClientErrorCode: {} },
    BootTimers_Constants: {},
    GameConfigs_Provider: {},
    GameModes_Utils: {},
    WarSettings_Utils_MpwWarSettings: {},
    WarRules_Utils_CommonData: {},
    NormalMap_Model_NormalMapModel: {},
    Players_Constants: {},
  }

  const run = createVmRunner(internal)
  internal.Helpers_Misc = run('helpers/Misc.ts')
  internal.AuxiliaryTypes_CachedDataAccessor = run('auxiliaryTypes/CachedDataAccessor.ts')
  internal.AuxiliaryTypes_ReadResource = run('auxiliaryTypes/ReadResource.ts')
  internal.AppSessions_DomainReadModelRegistry = run('appSessions/DomainReadModelRegistry.ts')
  const ww = run('watchWar/model/WwModel.ts')
  const registry = internal.AppSessions_DomainReadModelRegistry

  // Populate legacy arrays & incoming/outgoing
  ww.setRequestableWarIdArray([1])
  ww.setOngoingWarIdArray([2])
  ww.setRequestedWarIdArray([3])
  ww.setWatchedWarIdArray([4])
  ww.updateOnMsgMpwWatchGetIncomingInfo({ getWarId: () => 5, getIncomingInfo: () => ({ inc: true }) })
  ww.updateOnMsgMpwWatchGetOutgoingInfo({ getWarId: () => 5, getOutgoingInfo: () => ({ out: true }) })

  // WatchWarDataResource: stale IDB (100 < 300) must NOT flash
  await watchStore.setData(200, 5, { label: 'stale-watch', getModifiedTime: () => 100 })
  const history = []
  ww.WatchWarDataResource.subscribe(5, () => history.push(ww.WatchWarDataResource.getSnapshot(5)))
  const pWatch = ww.getWatchWarData(5)
  await flushMicrotasks()
  assert.deepEqual(reqs.watch, [5])
  assert.equal(history.some(s => s.data?.label === 'stale-watch'), false)
  const freshWatch = { label: 'fresh-watch', getModifiedTime: () => 300 }
  await ww.updateOnMsgMpwWatchContinueWar({ getWarId: () => 5, getWar: () => freshWatch })
  assert.equal(await pWatch, freshWatch)

  // Disconnect preserves legacy arrays
  registry.handleNetworkDisconnected()
  assert.deepEqual(toPlain(ww.getRequestableWarIdArray()), [1])
  assert.deepEqual(toPlain(ww.getOngoingWarIdArray()), [2])
  assert.deepEqual(toPlain(ww.getRequestedWarIdArray()), [3])
  assert.deepEqual(toPlain(ww.getWatchedWarIdArray()), [4])

  // Logout clears all 3 user resources AND all 4 legacy arrays
  registry.handleUserLogout()
  assert.equal(ww.WatchWarDataResource.getSnapshot(5).status, 'idle')
  assert.equal(ww.WatchIncomingInfoResource.getSnapshot(5).status, 'idle')
  assert.equal(ww.WatchOutgoingInfoResource.getSnapshot(5).status, 'idle')
  assert.equal(ww.getRequestableWarIdArray(), null)
  assert.equal(ww.getOngoingWarIdArray(), null)
  assert.equal(ww.getRequestedWarIdArray(), null)
  assert.equal(ww.getWatchedWarIdArray(), null)

  // resetAllForTest also clears legacy arrays
  ww.setRequestableWarIdArray([9])
  registry.resetAllForTest()
  assert.equal(ww.getRequestableWarIdArray(), null)
})

test('RwModel: addReplayId immutability fix, batch hydration, barrier abort, immutable ReplayData IDB, and user/public scopes', async () => {
  const infoStore = createMemoryStore1()
  const dataStore = createMemoryStore1()
  const reqs = {
    rating: [],
    allVersions: 0,
    infoVersion: [],
    infoArray: [],
    info: [],
    data: [],
  }

  const makeInfo = (id, version) => ({
    getReplayId: () => id,
    getInfoVersion: () => version,
  })

  const replayInfoArrayDeferreds = []
  const warnings = []
  const internal = {
    ...createMockRpcEnv(),
    Logger: { warn: (...args) => warnings.push(args) },
    Timer_TimerModel: { getServerTimestamp: () => 500 },
    GameConfigs_Provider: {},
    Helpers_ProtoSchema_WarSerialization_SerialWar: {},
    LocalData_Storage: {
      StoreMpmFullReplayInfo: infoStore,
      StoreMpmFullReplayData: dataStore,
    },
    NormalMap_Model_NormalMapModel: {},
    ReplayWar_Model_RwProxy: {
      reqReplayGetSelfRating: (id) => { reqs.rating.push(id); return new Promise(() => {}) },
      reqReplayGetSelfRatingArray: (ids) => { reqs.rating.push(...ids); return new Promise(() => {}) },
      reqReplayGetAllInfoVersions: () => { ++reqs.allVersions; return new Promise(() => {}) },
      reqMsgReplayGetInfoVersion: (id) => { reqs.infoVersion.push(id); return new Promise(() => {}) },
      reqReplayGetReplayInfoArray: (ids) => {
        reqs.infoArray.push(ids)
        const d = createDeferred()
        replayInfoArrayDeferreds.push(d)
        return d.promise
      },
      reqReplayGetReplayInfo: (id) => { reqs.info.push(id); return new Promise(() => {}) },
      reqReplayGetData: (id) => { reqs.data.push(id); return new Promise(() => {}) },
    },
    ReplayWar_Model_RwWar: {},
  }
  const extraModules = {
    '../../proto/schema/CommonProto/Replay/ReplayInfo.ts': {
      ReplayInfo: { decode: (e) => makeInfo(e.id, e.version) },
    },
    '../../proto/schema/CommonProto/WarSerialization/SerialTileMap.ts': { SerialTileMap: {} },
    '../../proto/schema/CommonProto/WarSerialization/SerialUnitMap.ts': { SerialUnitMap: {} },
    '../../proto/schema/CommonProto/WarSerialization/SerialWar.ts': {
      SerialWar: { decode: (e) => ({ encoded: e }) },
    },
  }

  const run = createVmRunner(internal, extraModules)
  internal.Helpers_Misc = run('helpers/Misc.ts')
  internal.AuxiliaryTypes_CachedDataAccessor = run('auxiliaryTypes/CachedDataAccessor.ts')
  internal.AuxiliaryTypes_ExternalStore = run('auxiliaryTypes/ExternalStore.ts')
  internal.AuxiliaryTypes_ChunkSync = run('auxiliaryTypes/ChunkSync.ts')
  internal.AuxiliaryTypes_ReadResource = run('auxiliaryTypes/ReadResource.ts')
  internal.AppSessions_DomainReadModelRegistry = run('appSessions/DomainReadModelRegistry.ts')
  const rw = run('replayWar/model/RwModel.ts')
  const registry = internal.AppSessions_DomainReadModelRegistry

  // Seed fresh IDB info for replay 1, stale for replay 2
  const freshInfo1 = makeInfo(1, 3)
  await infoStore.setData(1, freshInfo1)
  await infoStore.setData(2, makeInfo(2, 1))
  infoStore.writeCalls = 0

  // Start an in-flight load for replay 1 before batch hydration arrives; setData({ persist: false }) must settle it
  const pInFlightInfo1 = rw.ReplayInfoResource.load(1)
  assert.equal(rw.ReplayInfoResource.getSnapshot(1).isFetching, true)

  const batchPromise = rw.updateOnMsgReplayGetAllInfoVersions({
    getInfoArray: () => [
      { getReplayId: () => 1, getInfoVersion: () => 3 },
      { getReplayId: () => 2, getInfoVersion: () => 2 },
    ],
  })
  await flushMicrotasks()
  assert.equal(await pInFlightInfo1, freshInfo1)
  assert.equal(rw.ReplayInfoResource.getSnapshot(1).isFetching, false)
  assert.deepEqual(toPlain(reqs.infoArray), [[2]])
  assert.equal(rw.ReplayInfoResource.getSnapshot(1).status, 'ready')
  assert.equal(rw.ReplayInfoResource.getSnapshot(1).data, freshInfo1)
  assert.equal(infoStore.writeCalls, 0)

  replayInfoArrayDeferreds.shift().resolve({
    ok: true,
    data: {
      getEncodedReplayInfoArray: () => [{ id: 2, version: 2 }],
    },
  })
  await batchPromise
  assert.equal(rw.ReplayInfoResource.getSnapshot(2).status, 'ready')
  assert.equal(rw.ReplayInfoResource.getSnapshot(2).data.getInfoVersion(), 2)
  // Catalog batch persistence writes the entire chunk in a single setDataBatch call.
  assert.equal(infoStore.writeCalls, 1)
  assert.equal(infoStore.batchWriteCalls, 1)

  // Empty batch triggers zero additional batch writes; setDataBatch rejection logs warning and still hydrates memory.
  await rw.updateOnMsgReplayGetReplayInfoArray({ getEncodedReplayInfoArray: () => [] })
  assert.equal(infoStore.batchWriteCalls, 1)
  const origInfoSetDataBatch = infoStore.setDataBatch
  const infoBatchErr = new Error('replay setDataBatch boom')
  infoStore.setDataBatch = async () => { throw infoBatchErr }
  try {
    await rw.updateOnMsgReplayGetReplayInfoArray({
      getEncodedReplayInfoArray: () => [{ id: 78, version: 4 }],
    })
    assert.equal(rw.ReplayInfoResource.getSnapshot(78).status, 'ready')
    assert.equal(rw.ReplayInfoResource.getSnapshot(78).data.getInfoVersion(), 4)
    assert.equal(warnings.length, 1)
    assert.match(warnings[0][0], /updateOnMsgReplayGetReplayInfoArray/)
    assert.equal(warnings[0][1], infoBatchErr)
  } finally {
    infoStore.setDataBatch = origInfoSetDataBatch
  }

  // addReplayId immutability fix via updateOnMsgReplayGetInfoVersion
  const prevSet = rw.ReplayIdSetResource.getSnapshot(null).data
  assert.deepEqual([...prevSet], [1, 2])
  const notifiedSets = []
  const unsub = rw.ReplayIdSetResource.subscribe(null, () => {
    notifiedSets.push(rw.ReplayIdSetResource.getSnapshot(null).data)
  })
  await rw.updateOnMsgReplayGetInfoVersion({ getReplayId: () => 3, getInfoVersion: () => 1 })
  assert.equal(notifiedSets.length, 1)
  assert.notEqual(notifiedSets[0], prevSet)
  assert.equal(prevSet.has(3), false)
  assert.equal(notifiedSets[0].has(3), true)

  // Duplicate addReplayId is a no-op
  await rw.updateOnMsgReplayGetInfoVersion({ getReplayId: () => 3, getInfoVersion: () => 2 })
  assert.equal(notifiedSets.length, 1)
  unsub()

  // Copy isolation on getReplayIdSet
  const setCopy = await rw.getReplayIdSet()
  setCopy.add(999)
  assert.equal(rw.ReplayIdSetResource.getSnapshot(null).data.has(999), false)

  // ReplayDataResource immutable IDB hit (0 network)
  const cachedReplay = { war: 'cached' }
  await dataStore.setData(7, cachedReplay)
  assert.equal(await rw.getReplayData(7), cachedReplay)
  assert.deepEqual(reqs.data, [])

  // ReplaySelfRatingResource is user-scoped
  rw.updateOnMsgReplayGetSelfRating({ getReplayId: () => 1, getRating: () => 9 })
  assert.equal(rw.ReplaySelfRatingResource.getSnapshot(1).data, 9)

  // Sub-request failure prevents repopulating ReplayIdSetResource
  const batchPromise2 = rw.updateOnMsgReplayGetAllInfoVersions({
    getInfoArray: () => [{ getReplayId: () => 77, getInfoVersion: () => 1 }],
  })
  await flushMicrotasks()
  replayInfoArrayDeferreds.shift().resolve({ ok: false, reason: 'disconnected' })
  const batchRes2 = await batchPromise2
  assert.equal(batchRes2.ok, false)
  assert.equal(rw.ReplayIdSetResource.getSnapshot(null).data.has(77), false)

  // Logout clears ReplaySelfRatingResource and preserves public resources
  registry.handleUserLogout()
  assert.equal(rw.ReplaySelfRatingResource.getSnapshot(1).status, 'idle')
  assert.equal(rw.ReplayIdSetResource.getSnapshot(null).status, 'ready')
  assert.equal(rw.ReplayInfoResource.getSnapshot(1).status, 'ready')
  assert.equal(rw.ReplayDataResource.getSnapshot(7).status, 'ready')

  registry.resetAllForTest()
  assert.equal(rw.ReplayIdSetResource.getSnapshot(null).status, 'idle')
  assert.equal(rw.ReplayInfoResource.getSnapshot(1).status, 'idle')
  assert.equal(rw.ReplayDataResource.getSnapshot(7).status, 'idle')
})

test('NormalMapModel all 7 updateOnMsgMm* methods clone cached protos immutably, notify subscribers, persist to IDB, and skip redundant writes on missing ruleId', async () => {
  const load = await loadInternalModules({
    window: { URL, Number, CLIENT_VERSION: 'DEVELOP', console },
  })
  const internal = await load(path.join(srcDir, 'internal.ts'))
  const { NormalMapBriefData } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Map', 'NormalMapBriefData.ts'))
  const { MapRawData } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Map', 'MapRawData.ts'))
  const { LanguageText } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Structure', 'LanguageText.ts'))
  const { TemplateWarRule } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'WarRule', 'TemplateWarRule.ts'))
  const { RuleAvailability } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'WarRule', 'RuleAvailability.ts'))

  const briefStore = createMemoryStore1()
  const rawStore = createMemoryStore1()
  const mockRpc = createMockRpcEnv()
  const mockProxy = {
    reqMapGetMapTag: () => new Promise(() => {}),
    reqMmGetReviewingMaps: () => new Promise(() => {}),
    reqNormalMapGetAllEnabledBriefDataVersions: () => new Promise(() => {}),
    reqNormalMapGetBriefDataVersion: () => new Promise(() => {}),
    reqNormalMapGetBriefDataArray: () => new Promise(() => {}),
    reqNormalMapGetBriefData: () => new Promise(() => {}),
    reqGetMapRawData: () => new Promise(() => {}),
  }
  let registry = null
  const stubInternal = new Proxy(internal, {
    get(target, prop) {
      if (prop === 'AppSessions_DomainReadModelRegistry' && registry != null) {
        return registry
      }
      if (prop === 'Networks_Manager') {
        return mockRpc.Networks_Manager
      }
      if (prop === 'NormalMap_Model_NormalMapProxy') {
        return mockProxy
      }
      if (prop === 'LocalData_Storage') {
        return new Proxy(target.LocalData_Storage, {
          get(storageTarget, storageProp) {
            if (storageProp === 'StoreNormalMapBriefData') return briefStore
            if (storageProp === 'StoreNormalMapRawData') return rawStore
            return storageTarget[storageProp]
          },
        })
      }
      return target[prop]
    },
  })
  const run = createVmRunner(stubInternal, {
    '../../proto/schema/CommonProto/Map/NormalMapBriefData.ts': {
      NormalMapBriefData,
    },
  })
  registry = run('appSessions/DomainReadModelRegistry.ts')
  const model = run('normalMap/model/NormalMapModel.ts')

  try {
    registry.resetAllForTest()
    const mapId = 42
    const initialBrief = NormalMapBriefData.fromJson({
      normalMapExtraData: { normalMapId: mapId, isEnabled: true },
      dataVersion: 1,
      mapModifiedTime: 100,
      schemaVersion: 1,
      mapNameArray: [{ languageType: 0, text: 'OldBrief' }],
      briefWarRuleArray: [],
    })
    const initialRaw = MapRawData.fromJson({
      normalMapId: mapId,
      modifiedTime: 100,
      mapTagIdFlags: 1,
      mapNameArray: [{ languageType: 0, text: 'OldRaw' }],
      templateWarRuleArray: [
        {
          ruleId: 1,
          ruleNameArray: [{ languageType: 0, text: 'Rule1' }],
          ruleAvailability: { canMcw: true, canMrw: false, canSrw: false, canCcw: false },
          warRuleCommonData: { fixedTileTheme: 1 },
          warEventIdArray: [],
          mapSimpleDialogueIdArray: [],
          taskObjectiveIdArray: [],
        },
      ],
      tileDataArray: [],
      unitDataArray: [],
      warEventFullData: null,
      dialogueDataArray: [],
      taskObjectiveDataArray: [],
    })

    await briefStore.setData(mapId, initialBrief)
    await model.updateOnMsgNormalMapGetAllEnabledBriefDataVersions({
      getInfoArray: () => [{ getNormalMapId: () => mapId, getDataVersion: () => 1 }],
    })
    await model.updateOnMsgMapGetRawData({
      getNormalMapId: () => mapId,
      getMapRawData: () => initialRaw,
    })
    assert.equal(await model.getBriefData(mapId), initialBrief)
    assert.equal(await model.getRawData(mapId), initialRaw)
    briefStore.writeCalls = 0
    rawStore.writeCalls = 0

    let briefNotifies = 0
    let rawNotifies = 0
    const unsubBrief = model.BriefDataResource.subscribe(mapId, () => { ++briefNotifies })
    const unsubRaw = model.RawDataResource.subscribe(mapId, () => { ++rawNotifies })

    try {
      // 1. updateOnMsgMmSetMapName
      const briefBefore = model.BriefDataResource.getSnapshot(mapId).data
      const rawBefore1 = model.RawDataResource.getSnapshot(mapId).data
      await model.updateOnMsgMmSetMapName({
        getNormalMapId: () => mapId,
        getMapNameArray: () => [LanguageText.fromJson({ languageType: 0, text: 'NewMap' })],
      })
      const briefAfter = model.BriefDataResource.getSnapshot(mapId).data
      const rawAfter1 = model.RawDataResource.getSnapshot(mapId).data
      assert.notEqual(briefAfter, briefBefore)
      assert.notEqual(rawAfter1, rawBefore1)
      assert.equal(briefBefore.getMapNameArray()[0].getText(), 'OldBrief')
      assert.equal(rawBefore1.getMapNameArray()[0].getText(), 'OldRaw')
      assert.equal(briefAfter.getMapNameArray()[0].getText(), 'NewMap')
      assert.equal(rawAfter1.getMapNameArray()[0].getText(), 'NewMap')
      assert.equal(briefNotifies, 1)
      assert.equal(rawNotifies, 1)
      assert.equal(briefStore.writeCalls, 1)
      assert.equal(rawStore.writeCalls, 1)
      assert.equal(briefStore.map.get(mapId), briefAfter)
      assert.equal(rawStore.map.get(mapId), rawAfter1)

      // 2. updateOnMsgMmAddWarRule
      const rawBefore2 = rawAfter1
      const addedRule = TemplateWarRule.fromJson({
        ruleId: 2,
        ruleNameArray: [{ languageType: 0, text: 'Rule2' }],
        warEventIdArray: [],
        mapSimpleDialogueIdArray: [],
        taskObjectiveIdArray: [],
      })
      await model.updateOnMsgMmAddWarRule({
        getNormalMapId: () => mapId,
        getTemplateWarRule: () => addedRule,
      })
      const rawAfter2 = model.RawDataResource.getSnapshot(mapId).data
      assert.notEqual(rawAfter2, rawBefore2)
      assert.equal(rawBefore2.getTemplateWarRuleArray().length, 1)
      assert.equal(rawAfter2.getTemplateWarRuleArray().length, 2)
      assert.notEqual(rawAfter2.getTemplateWarRuleArray()[1], addedRule)
      assert.equal(rawNotifies, 2)
      assert.equal(rawStore.writeCalls, 2)

      // 3. updateOnMsgMmDeleteWarRule (missing ruleId -> 0 clone/write/notify; existing -> clones & persists)
      await model.updateOnMsgMmDeleteWarRule({
        getNormalMapId: () => mapId,
        getRuleId: () => 999,
      })
      assert.equal(model.RawDataResource.getSnapshot(mapId).data, rawAfter2)
      assert.equal(rawNotifies, 2)
      assert.equal(rawStore.writeCalls, 2)

      await model.updateOnMsgMmDeleteWarRule({
        getNormalMapId: () => mapId,
        getRuleId: () => 2,
      })
      const rawAfter3 = model.RawDataResource.getSnapshot(mapId).data
      assert.notEqual(rawAfter3, rawAfter2)
      assert.equal(rawAfter2.getTemplateWarRuleArray().length, 2)
      assert.equal(rawAfter3.getTemplateWarRuleArray().length, 1)
      assert.equal(rawNotifies, 3)
      assert.equal(rawStore.writeCalls, 3)

      // 4. updateOnMsgMmSetWarRuleName (missing ruleId -> no-op; existing -> clones & persists)
      await model.updateOnMsgMmSetWarRuleName({
        getNormalMapId: () => mapId,
        getRuleId: () => 999,
        getRuleNameArray: () => [LanguageText.fromJson({ languageType: 0, text: 'Ghost' })],
      })
      assert.equal(model.RawDataResource.getSnapshot(mapId).data, rawAfter3)
      assert.equal(rawNotifies, 3)
      assert.equal(rawStore.writeCalls, 3)

      await model.updateOnMsgMmSetWarRuleName({
        getNormalMapId: () => mapId,
        getRuleId: () => 1,
        getRuleNameArray: () => [LanguageText.fromJson({ languageType: 0, text: 'Rule1Renamed' })],
      })
      const rawAfter4 = model.RawDataResource.getSnapshot(mapId).data
      assert.notEqual(rawAfter4, rawAfter3)
      assert.equal(rawAfter3.getTemplateWarRuleArray()[0].getRuleNameArray()[0].getText(), 'Rule1')
      assert.equal(rawAfter4.getTemplateWarRuleArray()[0].getRuleNameArray()[0].getText(), 'Rule1Renamed')
      assert.equal(rawNotifies, 4)
      assert.equal(rawStore.writeCalls, 4)

      // 5. updateOnMsgMmSetWarRuleFixedTileTheme (missing ruleId -> no-op; existing -> clones & persists)
      await model.updateOnMsgMmSetWarRuleFixedTileTheme({
        getNormalMapId: () => mapId,
        getRuleId: () => 999,
        getTileTheme: () => 5,
      })
      assert.equal(model.RawDataResource.getSnapshot(mapId).data, rawAfter4)
      assert.equal(rawNotifies, 4)
      assert.equal(rawStore.writeCalls, 4)

      await model.updateOnMsgMmSetWarRuleFixedTileTheme({
        getNormalMapId: () => mapId,
        getRuleId: () => 1,
        getTileTheme: () => 7,
      })
      const rawAfter5 = model.RawDataResource.getSnapshot(mapId).data
      assert.notEqual(rawAfter5, rawAfter4)
      assert.equal(rawAfter4.getTemplateWarRuleArray()[0].getWarRuleCommonData().getFixedTileTheme(), 1)
      assert.equal(rawAfter5.getTemplateWarRuleArray()[0].getWarRuleCommonData().getFixedTileTheme(), 7)
      assert.equal(rawNotifies, 5)
      assert.equal(rawStore.writeCalls, 5)

      // 6. updateOnMsgMmSetWarRuleAvailability (missing ruleId throws without write; existing -> clones & persists)
      await assert.rejects(() => model.updateOnMsgMmSetWarRuleAvailability({
        getNormalMapId: () => mapId,
        getRuleId: () => 999,
        getAvailability: () => RuleAvailability.fromJson({ canMcw: false, canMrw: true, canSrw: false, canCcw: false }),
      }))
      assert.equal(model.RawDataResource.getSnapshot(mapId).data, rawAfter5)
      assert.equal(rawNotifies, 5)
      assert.equal(rawStore.writeCalls, 5)

      await model.updateOnMsgMmSetWarRuleAvailability({
        getNormalMapId: () => mapId,
        getRuleId: () => 1,
        getAvailability: () => RuleAvailability.fromJson({ canMcw: false, canMrw: true, canSrw: false, canCcw: false }),
      })
      const rawAfter6 = model.RawDataResource.getSnapshot(mapId).data
      assert.notEqual(rawAfter6, rawAfter5)
      assert.equal(rawAfter5.getTemplateWarRuleArray()[0].getRuleAvailability().getCanMrw(), false)
      assert.equal(rawAfter6.getTemplateWarRuleArray()[0].getRuleAvailability().getCanMrw(), true)
      assert.equal(rawNotifies, 6)
      assert.equal(rawStore.writeCalls, 6)

      // 7. updateOnMsgMmSetMapTagIdFlags
      await model.updateOnMsgMmSetMapTagIdFlags({
        getNormalMapId: () => mapId,
        getMapTagIdFlags: () => 12,
      })
      const rawAfter7 = model.RawDataResource.getSnapshot(mapId).data
      assert.notEqual(rawAfter7, rawAfter6)
      assert.equal(rawAfter6.getMapTagIdFlags(), 1)
      assert.equal(rawAfter7.getMapTagIdFlags(), 12)
      assert.equal(rawNotifies, 7)
      assert.equal(rawStore.writeCalls, 7)
      assert.equal(rawStore.map.get(mapId), rawAfter7)
    } finally {
      unsubBrief()
      unsubRaw()
    }
  } finally {
    registry.resetAllForTest()
  }
})
