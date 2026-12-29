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

function createMockMapRawData(modifiedTime, opts = {}) {
  let mapExtraText = opts.mapExtraText ?? ''
  let mapNameArray = opts.mapNameArray ?? []
  const warEventActions = []
  return {
    getModifiedTime: () => modifiedTime,
    getCampaignMapData: () => ({
      getCampaignId: () => opts.campaignId ?? 0,
      getCampaignMapId: () => opts.campaignMapId ?? 0,
    }),
    getRogueLikeMapData: () => ({
      getRlwCampaignId: () => opts.rlwCampaignId ?? 0,
      getLevelId: () => opts.levelId ?? 0,
    }),
    getMapExtraText: () => mapExtraText,
    setMapExtraText: (v) => { mapExtraText = v },
    getMapNameArray: () => mapNameArray,
    setMapNameArray: (v) => { mapNameArray = v },
    createIfNotExistsWarEventFullData: () => ({
      getActionArray: () => warEventActions,
    }),
  }
}

function createMockLangText(text) {
  return {
    text,
    clone() {
      return createMockLangText(this.text)
    },
  }
}

function createMockCampaignInfo(campaignId, opts = {}) {
  let isEnabled = opts.isEnabled ?? true
  let nameArray = opts.nameArray ?? []
  let descArray = opts.descArray ?? []
  let extraLink = opts.extraLink ?? ''
  let designerUserIdArray = [...(opts.designerUserIdArray ?? [])]
  let allMapIds = [...(opts.allMapIds ?? [])]
  let enabledMapIds = [...(opts.enabledMapIds ?? [])]
  let nextMapId = opts.nextMapId ?? 1
  return {
    getCampaignId: () => campaignId,
    getIsEnabled: () => isEnabled,
    setIsEnabled: (v) => { isEnabled = v },
    getNameArray: () => nameArray,
    setNameArray: (v) => { nameArray = v },
    getDescArray: () => descArray,
    setDescArray: (v) => { descArray = v },
    getExtraLink: () => extraLink,
    setExtraLink: (v) => { extraLink = v },
    getDesignerUserIdArray: () => designerUserIdArray,
    setDesignerUserIdArray: (v) => { designerUserIdArray = v },
    getAllCampaignMapIdArray: () => allMapIds,
    getEnabledCampaignMapIdArray: () => enabledMapIds,
    getNextCampaignMapId: () => nextMapId,
    setNextCampaignMapId: (v) => { nextMapId = v },
    clone: () => createMockCampaignInfo(campaignId, {
      isEnabled,
      nameArray: nameArray.map(v => v?.clone ? v.clone() : v),
      descArray: descArray.map(v => v?.clone ? v.clone() : v),
      extraLink,
      designerUserIdArray: [...designerUserIdArray],
      allMapIds: [...allMapIds],
      enabledMapIds: [...enabledMapIds],
      nextMapId,
    }),
  }
}

function createMockRlwCampaignInfo(rlwCampaignId, opts = {}) {
  let isEnabled = opts.isEnabled ?? true
  let nameArray = opts.nameArray ?? []
  let descArray = opts.descArray ?? []
  let extraLink = opts.extraLink ?? ''
  let designerUserIdArray = [...(opts.designerUserIdArray ?? [])]
  let allLevelIds = [...(opts.allLevelIds ?? [])]
  let enabledLevelIds = [...(opts.enabledLevelIds ?? [])]
  let levelStageArray = [...(opts.levelStageArray ?? [])]
  let nextLevelId = opts.nextLevelId ?? 1
  let cfg = opts.cfg ?? null
  return {
    getRlwCampaignId: () => rlwCampaignId,
    getIsEnabled: () => isEnabled,
    setIsEnabled: (v) => { isEnabled = v },
    getNameArray: () => nameArray,
    setNameArray: (v) => { nameArray = v },
    getDescArray: () => descArray,
    setDescArray: (v) => { descArray = v },
    getExtraLink: () => extraLink,
    setExtraLink: (v) => { extraLink = v },
    getDesignerUserIdArray: () => designerUserIdArray,
    setDesignerUserIdArray: (v) => { designerUserIdArray = v },
    getAllLevelIdArray: () => allLevelIds,
    getEnabledLevelIdArray: () => enabledLevelIds,
    setEnabledLevelIdArray: (v) => { enabledLevelIds = v },
    getLevelStageArray: () => levelStageArray,
    getNextLevelId: () => nextLevelId,
    setNextLevelId: (v) => { nextLevelId = v },
    setRlwCampaignCfg: (v) => { cfg = v },
    getRlwCampaignCfg: () => cfg,
    clone: () => createMockRlwCampaignInfo(rlwCampaignId, {
      isEnabled,
      nameArray: nameArray.map(v => v?.clone ? v.clone() : v),
      descArray: descArray.map(v => v?.clone ? v.clone() : v),
      extraLink,
      designerUserIdArray: [...designerUserIdArray],
      allLevelIds: [...allLevelIds],
      enabledLevelIds: [...enabledLevelIds],
      levelStageArray: [...levelStageArray],
      nextLevelId,
      cfg: cfg?.clone ? cfg.clone() : cfg,
    }),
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

function createBaseInternal(serverTimeRef) {
  class MockRpcError extends Error {
    constructor(reason, errorCode) {
      super(errorCode != null ? `RPC failed: ${reason} (${errorCode})` : `RPC failed: ${reason}`)
      this.name = 'RpcError'
      this.reason = reason
      this.errorCode = errorCode
    }
  }
  const internal = {
    Networks_Manager: {
      isConnected: () => true,
      RpcError: MockRpcError,
      mapRpcResult: (res, map) => {
        if (res.ok) return { ok: true, data: map(res.data) }
        if (res.reason === 'serverError') return { ok: false, reason: 'serverError', errorCode: res.errorCode }
        return res
      },
    },
    Egret_Egret: {
      setTimeout: () => 0,
      clearTimeout: () => {},
    },
    Timer_TimerModel: {
      getServerTimestamp: () => serverTimeRef.value,
    },
    Logger: {
      warn: () => {},
      log: () => {},
      error: () => {},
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
      compress: b => b,
      decompress: b => b,
    },
    Helpers_GameFlow: {
      gotoRlwCampPanel: () => {},
      gotoRlwCampaignListPanel: () => {},
    },
    UiBridges_AppUiBridge: {
      openBlock: () => {},
      closeBlock: () => {},
      acquireBlock: () => () => {},
      releaseBlockByKey: () => false,
      withBlock: async (_opts, task) => await task(),
      showAlert: () => {},
      openRlwPostBattleConfirm: () => {},
      openRlwTalentReward: () => {},
      openRlwRunSummary: () => {},
    },
    Lang_TextType: {
      TextType: new Proxy({}, { get: (_t, key) => String(key) }),
    },
    Lang_Utils: {
      getText: key => String(key),
      getErrorText: code => `ERR:${code}`,
    },
    Utils_ServerErrorCode: {
      ServerErrorCode: {
        Common_RequestTooFrequent_0001: 3,
        NmhRlw_0024: 24,
        RlwValidator_0022: 22,
        GrainUser_Rlw_0047: 47,
      },
    },
    Notifications_Dispatcher: {
      addEventListeners: () => {},
      dispatch: () => {},
    },
  }
  return internal
}

test('Real internal.ts registers all 27 M5 entries with exact scopes and exposes 27 read-only ReadResources', async () => {
  const load = await loadInternalModules()
  const internal = await load(path.join(srcDir, 'internal.ts'))
  const registry = internal.AppSessions_DomainReadModelRegistry

  try {
    const expectedEntries = [
      // Campaigns_Mains_Provider (6)
      ['Campaigns_Mains_Provider.CampaignInfoResource', 'public'],
      ['Campaigns_Mains_Provider.EnabledCampaignIdArrayResource', 'public'],
      ['Campaigns_Mains_Provider.CampaignLeaderboardResource', 'public'],
      ['Campaigns_Mains_Provider.CampaignMapLeaderboardResource', 'public'],
      ['Campaigns_Mains_Provider.CampaignMapTimestampDictResource', 'public'],
      ['Campaigns_Mains_Provider.CampaignMapRawDataResource', 'public'],
      // Campaigns_Managements_Provider (2)
      ['Campaigns_Managements_Provider.AllCampaignIdArrayResource', 'public'],
      ['Campaigns_Managements_Provider.DesigningCampaignIdArrayResource', 'user'],
      // RogueLike_Mains_Provider (6)
      ['RogueLike_Mains_Provider.CampaignInfoResource', 'public'],
      ['RogueLike_Mains_Provider.EnabledCampaignIdArrayResource', 'public'],
      ['RogueLike_Mains_Provider.LeaderboardResource', 'public'],
      ['RogueLike_Mains_Provider.LevelMapTimestampDictResource', 'public'],
      ['RogueLike_Mains_Provider.LevelMapRawDataResource', 'public'],
      ['RogueLike_Mains_Provider.UserSaveResource', 'user'],
      // RogueLike_Managements_Provider (2)
      ['RogueLike_Managements_Provider.AllCampaignIdArrayResource', 'public'],
      ['RogueLike_Managements_Provider.DesigningCampaignIdArrayResource', 'user'],
      // AutoTourneys_Mains_Provider (7)
      ['AutoTourneys_Mains_Provider.GlobalSettingsResource', 'public'],
      ['AutoTourneys_Mains_Provider.PhaseInfoResource', 'public'],
      ['AutoTourneys_Mains_Provider.RegistrationInfoResource', 'user'],
      ['AutoTourneys_Mains_Provider.TourneyInfoResource', 'public'],
      ['AutoTourneys_Mains_Provider.FullMapInfoResource', 'public'],
      ['AutoTourneys_Mains_Provider.FullBracketInfoResource', 'public'],
      ['AutoTourneys_Mains_Provider.UserArrayResource', 'public'],
      // Leaderboard_Model_LeaderboardModel (4)
      ['Leaderboard_Model_LeaderboardModel.SpmOverallTopDataArrayResource', 'public'],
      ['Leaderboard_Model_LeaderboardModel.SpmOverallRankInfoResource', 'public'],
      ['Leaderboard_Model_LeaderboardModel.MrwStdRankIndexResource', 'public'],
      ['Leaderboard_Model_LeaderboardModel.MrwFogRankIndexResource', 'public'],
    ]

    assert.equal(expectedEntries.length, 27)
    const entryMap = new Map(registry.getRegisteredEntries().map(e => [e.id, e.scope]))
    assert.equal(entryMap.has('Campaigns_Mains_Provider._campaignMapRawDataArrayAccessor'), false)
    assert.equal(entryMap.has('RogueLike_Mains_Provider._levelMapRawDataArrayAccessor'), false)
    assert.equal(entryMap.has('RogueLike_Mains_Provider._userSaveFullDataBarrierAccessor'), false)
    for (const [id, scope] of expectedEntries) {
      assert.equal(entryMap.get(id), scope, `Registry scope mismatch for ${id}`)
    }

    const exportedResources = [
      ['Campaigns_Mains_Provider', 'CampaignInfoResource'],
      ['Campaigns_Mains_Provider', 'EnabledCampaignIdArrayResource'],
      ['Campaigns_Mains_Provider', 'CampaignLeaderboardResource'],
      ['Campaigns_Mains_Provider', 'CampaignMapLeaderboardResource'],
      ['Campaigns_Mains_Provider', 'CampaignMapTimestampDictResource'],
      ['Campaigns_Mains_Provider', 'CampaignMapRawDataResource'],
      ['Campaigns_Managements_Provider', 'AllCampaignIdArrayResource'],
      ['Campaigns_Managements_Provider', 'DesigningCampaignIdArrayResource'],
      ['RogueLike_Mains_Provider', 'CampaignInfoResource'],
      ['RogueLike_Mains_Provider', 'EnabledCampaignIdArrayResource'],
      ['RogueLike_Mains_Provider', 'LeaderboardResource'],
      ['RogueLike_Mains_Provider', 'LevelMapTimestampDictResource'],
      ['RogueLike_Mains_Provider', 'LevelMapRawDataResource'],
      ['RogueLike_Mains_Provider', 'UserSaveResource'],
      ['RogueLike_Managements_Provider', 'AllCampaignIdArrayResource'],
      ['RogueLike_Managements_Provider', 'DesigningCampaignIdArrayResource'],
      ['AutoTourneys_Mains_Provider', 'GlobalSettingsResource'],
      ['AutoTourneys_Mains_Provider', 'PhaseInfoResource'],
      ['AutoTourneys_Mains_Provider', 'RegistrationInfoResource'],
      ['AutoTourneys_Mains_Provider', 'TourneyInfoResource'],
      ['AutoTourneys_Mains_Provider', 'FullMapInfoResource'],
      ['AutoTourneys_Mains_Provider', 'FullBracketInfoResource'],
      ['AutoTourneys_Mains_Provider', 'UserArrayResource'],
      ['Leaderboard_Model_LeaderboardModel', 'SpmOverallTopDataArrayResource'],
      ['Leaderboard_Model_LeaderboardModel', 'SpmOverallRankInfoResource'],
      ['Leaderboard_Model_LeaderboardModel', 'MrwStdRankIndexResource'],
      ['Leaderboard_Model_LeaderboardModel', 'MrwFogRankIndexResource'],
    ]

    assert.equal(exportedResources.length, 27)
    for (const [modName, exportName] of exportedResources) {
      assertReadOnlyResource(internal[modName]?.[exportName], `${modName}.${exportName}`)
    }
  } finally {
    registry.clearRegistryForTest()
  }
})

test('Campaigns_Mains_Provider converges composite keys, supports layered IDB SWR, batch hydration, and immutable updates', async () => {
  const serverTime = { value: 1000 }
  const storeRaw = createMemoryStore2()
  const requests = []
  const rawArrDeferreds = []
  const internal = createBaseInternal(serverTime)
  internal.Users_Model = { getSelfUserId: () => 42 }
  internal.LocalData_Storage = { StoreCampaignMapRawData: storeRaw }
  internal.Campaigns_Mains_Gateway = {
    reqCampaignGetCampaignInfo: id => { requests.push(['info', id]); return new Promise(() => {}) },
    reqCampaignGetCampaignInfoArray: ids => { requests.push(['infoArray', ids]); return new Promise(() => {}) },
    reqCampaignGetEnabledCampaignIdArray: () => { requests.push(['enabled']); return new Promise(() => {}) },
    reqCampaignGetCampaignLeaderboard: id => { requests.push(['lb', id]); return new Promise(() => {}) },
    reqCampaignGetCampaignMapLeaderboard: (cid, mid) => { requests.push(['mapLb', cid, mid]); return new Promise(() => {}) },
    reqCampaignGetAllMapTimestampArray: cid => {
      requests.push(['ts', cid])
      if (cid === 77) return Promise.resolve({ ok: false, reason: 'serverError', errorCode: 500 })
      return new Promise(() => {})
    },
    reqCampaignGetMapRawData: (cid, mid) => { requests.push(['raw', cid, mid]); return new Promise(() => {}) },
    reqCampaignGetMapRawDataArray: (cid, mids) => {
      requests.push(['rawArr', cid, mids])
      const d = createDeferred()
      rawArrDeferreds.push(d)
      return d.promise
    },
  }

  const run = createVmRunner(internal, {
    '../../proto/schema/CommonProto/Map/MapRawData.ts': {
      MapRawData: class { constructor() { this.t = 0 } getModifiedTime() { return this.t } },
    },
  })
  internal.AuxiliaryTypes_CachedDataAccessor = run('auxiliaryTypes/CachedDataAccessor.ts')
  internal.AuxiliaryTypes_ExternalStore = run('auxiliaryTypes/ExternalStore.ts')
  internal.AuxiliaryTypes_ChunkSync = run('auxiliaryTypes/ChunkSync.ts')
  internal.AppSessions_DomainReadModelRegistry = run('appSessions/DomainReadModelRegistry.ts')
  internal.AuxiliaryTypes_ReadResource = run('auxiliaryTypes/ReadResource.ts')
  const campaigns = run('campaigns/mains/Provider.ts')

  // 1. Collision-free composite key encoding & independent per-key subscriptions for CampaignMapLeaderboardResource
  const keyA = { campaignId: 1, campaignMapId: 23 }
  const keyB = { campaignId: 12, campaignMapId: 3 }
  const keyNeg = { campaignId: 0, campaignMapId: -5 }
  let notifyA = 0
  let notifyB = 0
  let notifyNeg = 0
  campaigns.CampaignMapLeaderboardResource.subscribe(keyA, () => ++notifyA)
  campaigns.CampaignMapLeaderboardResource.subscribe(keyB, () => ++notifyB)
  campaigns.CampaignMapLeaderboardResource.subscribe(keyNeg, () => ++notifyNeg)

  const lbPromiseA = campaigns.getCampaignMapLeaderboard(1, 23)
  const lbPromiseB = campaigns.getCampaignMapLeaderboard(12, 3)
  const lbPromiseNeg = campaigns.getCampaignMapLeaderboard(0, -5)
  assert.deepEqual(requests, [
    ['mapLb', 1, 23],
    ['mapLb', 12, 3],
    ['mapLb', 0, -5],
  ])

  const entryA = [{ id: 'a' }]
  campaigns.updateOnMsgCampaignGetCampaignMapLeaderboard({
    getCampaignId: () => 1,
    getCampaignMapId: () => 23,
    getDataArray: () => entryA,
  })
  assert.deepEqual(toPlain(await lbPromiseA), entryA)
  assert.ok(Object.isFrozen(campaigns.CampaignMapLeaderboardResource.getSnapshot(keyA).data))
  assert.equal(campaigns.CampaignMapLeaderboardResource.getSnapshot(keyB).status, 'loading')
  assert.equal(notifyA > 0, true)
  const prevNotifyB = notifyB
  const prevNotifyNeg = notifyNeg

  campaigns.updateOnMsgCampaignGetCampaignMapLeaderboard({
    getCampaignId: () => 12,
    getCampaignMapId: () => 3,
    getDataArray: () => [{ id: 'b' }],
  })
  campaigns.updateOnMsgCampaignGetCampaignMapLeaderboard({
    getCampaignId: () => 0,
    getCampaignMapId: () => -5,
    getDataArray: () => [{ id: 'neg' }],
  })
  assert.equal((await lbPromiseB)[0].id, 'b')
  assert.equal((await lbPromiseNeg)[0].id, 'neg')
  assert.equal(notifyB > prevNotifyB, true)
  assert.equal(notifyNeg > prevNotifyNeg, true)

  // 2. Layered IDB fresh hit (0 network, skips empty batch request) & missing timestamp -> null
  requests.length = 0
  const freshMap = createMockMapRawData(100, { campaignId: 1, campaignMapId: 2 })
  await storeRaw.setData(1, 2, freshMap)
  await campaigns.updateOnMsgCampaignGetAllMapTimestampArray({
    getCampaignId: () => 1,
    getInfoArray: () => [{ getCampaignMapId: () => 2, getTimestamp: () => 100 }],
  })
  assert.deepEqual(toPlain(requests), [])
  // Already hydrated from batch sync!
  assert.equal(campaigns.CampaignMapRawDataResource.getSnapshot({ campaignId: 1, campaignMapId: 2 }).data, freshMap)

  // Reset memory only, keep IDB -> fresh IDB hit with 0 network
  internal.AppSessions_DomainReadModelRegistry.resetAllForTest()
  requests.length = 0
  const tsLoad = campaigns.getAllMapTimestampDict(1)
  await campaigns.updateOnMsgCampaignGetAllMapTimestampArray({
    getCampaignId: () => 1,
    getInfoArray: () => [{ getCampaignMapId: () => 2, getTimestamp: () => 100 }],
  })
  await tsLoad
  assert.equal(await campaigns.getCampaignMapRawData(1, 2), freshMap)
  assert.equal(requests.some(r => r[0] === 'raw'), false)
  // Missing timestamp returns null
  assert.equal(await campaigns.getCampaignMapRawData(1, 999), null)
  assert.equal(requests.some(r => r[0] === 'raw'), false)

  // 3. Stale IDB SWR hydration (hydrateStaleLocal: true)
  const staleMap = createMockMapRawData(50, { campaignId: 2, campaignMapId: 7 })
  const newMap = createMockMapRawData(200, { campaignId: 2, campaignMapId: 7 })
  await storeRaw.setData(2, 7, staleMap)
  const ts2Promise = campaigns.getAllMapTimestampDict(2)
  const p2 = campaigns.updateOnMsgCampaignGetAllMapTimestampArray({
    getCampaignId: () => 2,
    getInfoArray: () => [{ getCampaignMapId: () => 7, getTimestamp: () => 200 }],
  })
  await flushMicrotasks()
  // Resolve empty batch result without hydrating map 7 so getCampaignMapRawData exercises stale SWR + fetchBatch
  rawArrDeferreds.shift().resolve({ ok: true, data: { getCampaignId: () => 2, getMapRawDataArray: () => [] } })
  await p2
  await ts2Promise
  requests.length = 0
  const sawStaleSwr = []
  campaigns.CampaignMapRawDataResource.subscribe({ campaignId: 2, campaignMapId: 7 }, () => {
    const snap = campaigns.CampaignMapRawDataResource.getSnapshot({ campaignId: 2, campaignMapId: 7 })
    if (snap.data === staleMap && snap.isStale && snap.isFetching) {
      sawStaleSwr.push(true)
    }
  })
  const rawLoad = campaigns.getCampaignMapRawData(2, 7)
  await waitFor(() => rawArrDeferreds.length > 0)
  assert.deepEqual(sawStaleSwr, [true], 'Expected stale SWR snapshot hydration')
  assert.deepEqual(toPlain(requests), [['rawArr', 2, [7]]])
  rawArrDeferreds.shift().resolve({ ok: true, data: { getCampaignId: () => 2, getMapRawDataArray: () => [newMap] } })
  assert.equal(await rawLoad, newMap)
  assert.equal(campaigns.CampaignMapRawDataResource.getSnapshot({ campaignId: 2, campaignMapId: 7 }).isStale, false)

  // 4. Sub-request failure prevents committing timestamp dict
  const abortedTsPromise = campaigns.updateOnMsgCampaignGetAllMapTimestampArray({
    getCampaignId: () => 5,
    getInfoArray: () => [{ getCampaignMapId: () => 1, getTimestamp: () => 10 }],
  })
  await flushMicrotasks()
  rawArrDeferreds.shift().resolve({ ok: false, reason: 'disconnected' })
  const abortedTsRes = await abortedTsPromise
  assert.equal(abortedTsRes.ok, false)
  assert.equal(campaigns.CampaignMapTimestampDictResource.getSnapshot(5).hasData, false)

  // 5. Timestamp RPC failure fails timestamp resource directly without retry
  assert.equal(await campaigns.getAllMapTimestampDict(77), null)
  assert.equal(campaigns.CampaignMapTimestampDictResource.getSnapshot(77).status, 'error')
  assert.equal(campaigns.CampaignMapTimestampDictResource.getSnapshot(77).error?.errorCode, 500)

  // 6. Immutable replacement on timestamp single update & enabled campaign toggle & CampaignInfo revision bump
  const prevTsMap = campaigns.CampaignMapTimestampDictResource.getSnapshot(1).data
  let tsNotified = 0
  campaigns.CampaignMapTimestampDictResource.subscribe(1, () => ++tsNotified)
  await campaigns.updateOnMsgCampaignGetMapTimestamp({
    getCampaignId: () => 1,
    getCampaignMapId: () => 9,
    getTimestamp: () => 300,
  })
  const nextTsMap = campaigns.CampaignMapTimestampDictResource.getSnapshot(1).data
  assert.notEqual(nextTsMap, prevTsMap)
  assert.equal(prevTsMap.has(9), false)
  assert.equal(nextTsMap.get(9), 300)
  assert.ok(tsNotified > 0)

  const infoObj = createMockCampaignInfo(1, { isEnabled: false, nameArray: [createMockLangText('old')] })
  campaigns.updateOnMsgCampaignGetCampaignInfo({ getCampaignId: () => 1, getCampaignInfo: () => infoObj })
  campaigns.updateOnMsgCampaignGetEnabledCampaignIdArray({ getCampaignIdArray: () => [3, 2] })
  const prevEnabled = campaigns.EnabledCampaignIdArrayResource.getSnapshot(null).data
  assert.deepEqual([...prevEnabled], [2, 3])
  assert.ok(Object.isFrozen(prevEnabled))
  const prevInfoRev = campaigns.CampaignInfoResource.getSnapshot(1).revision
  const prevInfoData = campaigns.CampaignInfoResource.getSnapshot(1).data

  await campaigns.updateOnMsgCmSetCampaignEnabled({ getCampaignId: () => 1, getIsEnabled: () => true })
  const nextEnabled = campaigns.EnabledCampaignIdArrayResource.getSnapshot(null).data
  assert.notEqual(nextEnabled, prevEnabled)
  assert.deepEqual([...nextEnabled], [1, 2, 3])
  assert.ok(campaigns.CampaignInfoResource.getSnapshot(1).revision > prevInfoRev)
  const infoAfterEnable = campaigns.CampaignInfoResource.getSnapshot(1).data
  assert.notEqual(infoAfterEnable, prevInfoData)
  assert.equal(prevInfoData.getIsEnabled(), false)
  assert.equal(infoAfterEnable.getIsEnabled(), true)

  const revBeforeName = campaigns.CampaignInfoResource.getSnapshot(1).revision
  await campaigns.updateOnMsgCmSetCampaignName({ getCampaignId: () => 1, getNameArray: () => [createMockLangText('new')] })
  assert.ok(campaigns.CampaignInfoResource.getSnapshot(1).revision > revBeforeName)
  const infoAfterName = campaigns.CampaignInfoResource.getSnapshot(1).data
  assert.notEqual(infoAfterName, infoAfterEnable)
  assert.equal(infoAfterEnable.getNameArray()[0].text, 'old')
  assert.equal(infoAfterName.getNameArray()[0].text, 'new')
})

test('Campaigns_Managements_Provider isolates user vs public on logout and replaces array immutably', async () => {
  const serverTime = { value: 1000 }
  const internal = createBaseInternal(serverTime)
  internal.Campaigns_Managements_Gateway = {
    reqCmGetAllCampaignIdArray: () => {},
    reqCmGetDesigningCampaignIdArray: () => {},
  }
  const run = createVmRunner(internal)
  internal.AuxiliaryTypes_CachedDataAccessor = run('auxiliaryTypes/CachedDataAccessor.ts')
  internal.AppSessions_DomainReadModelRegistry = run('appSessions/DomainReadModelRegistry.ts')
  internal.AuxiliaryTypes_ReadResource = run('auxiliaryTypes/ReadResource.ts')
  const mgmt = run('campaigns/managements/Provider.ts')

  mgmt.updateOnMsgCmGetAllCampaignIdArray({ getCampaignIdArray: () => [1, 2] })
  mgmt.updateOnMsgCmGetDesigningCampaignIdArray({ getCampaignIdArray: () => [1] })

  const prevAll = mgmt.AllCampaignIdArrayResource.getSnapshot(null).data
  assert.ok(Object.isFrozen(prevAll))
  await mgmt.updateOnMsgCmCreateCampaign({ getCampaignId: () => 5 })
  const nextAll = mgmt.AllCampaignIdArrayResource.getSnapshot(null).data
  assert.notEqual(nextAll, prevAll)
  assert.deepEqual([...prevAll], [1, 2])
  assert.deepEqual([...nextAll], [1, 2, 5])

  // Logout clears user resource and preserves public resource
  internal.AppSessions_DomainReadModelRegistry.handleUserLogout()
  assert.deepEqual([...mgmt.AllCampaignIdArrayResource.getSnapshot(null).data], [1, 2, 5])
  assert.equal(mgmt.DesigningCampaignIdArrayResource.getSnapshot(null).status, 'idle')

  // Reset clears both
  internal.AppSessions_DomainReadModelRegistry.resetAllForTest()
  assert.equal(mgmt.AllCampaignIdArrayResource.getSnapshot(null).status, 'idle')
})

test('RogueLike_Mains_Provider supports composite level map keys, UserSaveResource hydrateStaleLocal:false, reconnect preservation, and logout isolation', async () => {
  const serverTime = { value: 1000 }
  let selfUserId = 1001
  const storeRaw = createMemoryStore2()
  const storeSave = createMemoryStore1()
  const requests = []
  const internal = createBaseInternal(serverTime)
  internal.Users_Model = { getSelfUserId: () => selfUserId }
  internal.LocalData_Storage = {
    StoreRlwMapRawData: storeRaw,
    StoreRlwUserSave: storeSave,
  }
  const fullSaveDeferreds = []
  internal.RogueLike_Mains_Gateway = {
    reqRlwGetCampaignInfo: id => { requests.push(['info', id]); return new Promise(() => {}) },
    reqRlwGetCampaignInfoArray: ids => { requests.push(['infoArray', ids]); return new Promise(() => {}) },
    reqRlwGetEnabledCampaignIdArray: () => { requests.push(['enabled']); return new Promise(() => {}) },
    reqRlwGetLeaderboard: id => { requests.push(['lb', id]); return new Promise(() => {}) },
    reqRlwGetAllMapTimestampArray: id => { requests.push(['ts', id]); return new Promise(() => {}) },
    reqRlwGetMapRawData: (cid, lid) => { requests.push(['raw', cid, lid]); return new Promise(() => {}) },
    reqRlwGetMapRawDataArray: (cid, lids) => { requests.push(['rawArr', cid, lids]); return new Promise(() => {}) },
    reqRlwGetUserSaveTimestamps: () => { requests.push(['saveTs']); return new Promise(() => {}) },
    reqRlwGetUserSaveFullData: (w, war) => {
      requests.push(['saveFull', w, war])
      const d = createDeferred()
      fullSaveDeferreds.push(d)
      return d.promise
    },
  }

  class MockWorldSave {
    constructor(ts, sig = '') { this.ts = ts; this.sig = sig; this.phase = 1 }
    getTimestamp() { return this.ts }
    getActiveWarSignature() { return this.sig }
    getPhase() { return this.phase }
    getPendingLevelClear() { return null }
    getRlwCampaignId() { return 9 }
  }
  class MockWarSave {
    constructor(ts, sig = '', extraData = null) { this.ts = ts; this.sig = sig; this.extraData = extraData }
    getTimestamp() { return this.ts }
    setTimestamp(v) { this.ts = v }
    getWarSignature() { return this.sig }
    setExtraData(v) { this.extraData = v }
    clone() { return new MockWarSave(this.ts, this.sig, this.extraData) }
    static fromJson(j) { return new MockWarSave(j.timestamp, j.warSignature) }
  }

  const run = createVmRunner(internal, {
    '../proto/schema/CommonProto/Map/RlwDifficultyPlayerTalentData.ts': {
      RlwDifficultyPlayerTalentData: class {},
    },
    '../proto/schema/CommonProto/Map/RlwDifficultyRuleData.ts': {
      RlwDifficultyRuleData: class {},
    },
    '../proto/schema/CommonProto/RogueLike/OwnedTalentData.ts': {
      OwnedTalentData: class {},
    },
    '../proto/schema/CommonProto/WarSerialization/PlayerAttributeBonus.ts': {
      PlayerAttributeBonus: class {},
    },
    '../../proto/schema/CommonProto/Map/MapRawData.ts': {
      MapRawData: class { constructor() { this.t = 0 } getModifiedTime() { return this.t } },
    },
    '../../proto/schema/CommonProto/RogueLike/RlwLevelStageData.ts': {
      RlwLevelStageData: class { setLevelId() {} setStageIndex() {} },
    },
    '../../proto/schema/CommonProto/RogueLike/WarSave.ts': { WarSave: MockWarSave },
    '../../proto/schema/CommonProto/WarSerialization/SerialWar.ts': { SerialWar: { decode: x => x } },
  })
  internal.AuxiliaryTypes_CachedDataAccessor = run('auxiliaryTypes/CachedDataAccessor.ts')
  internal.AuxiliaryTypes_ExternalStore = run('auxiliaryTypes/ExternalStore.ts')
  internal.AuxiliaryTypes_ChunkSync = run('auxiliaryTypes/ChunkSync.ts')
  internal.AppSessions_DomainReadModelRegistry = run('appSessions/DomainReadModelRegistry.ts')
  internal.AuxiliaryTypes_ReadResource = run('auxiliaryTypes/ReadResource.ts')
  internal.RogueLike_Constants = run('rogueLike/Constants.ts')
  internal.RogueLike_Utils = run('rogueLike/Utils.ts')
  const rlw = run('rogueLike/mains/Provider.ts')

  // 1. Composite key isolation & batch hydration
  const freshLevel = createMockMapRawData(55, { rlwCampaignId: 1, levelId: 23 })
  await storeRaw.setData(1, 23, freshLevel)
  const batchPromise = rlw.updateOnMsgRlwGetAllMapTimestampArray({
    getRlwCampaignId: () => 1,
    getInfoArray: () => [{ getLevelId: () => 23, getTimestamp: () => 55 }],
  })
  await batchPromise
  assert.equal(rlw.LevelMapRawDataResource.getSnapshot({ rlwCampaignId: 1, levelId: 23 }).data, freshLevel)
  assert.equal(rlw.LevelMapRawDataResource.getSnapshot({ rlwCampaignId: 12, levelId: 3 }).status, 'idle')

  // Immutable timestamp single update
  const prevTs = rlw.LevelMapTimestampDictResource.getSnapshot(1).data
  await rlw.updateOnMsgRlwGetMapTimestamp({
    getRlwCampaignId: () => 1,
    getLevelId: () => 24,
    getTimestamp: () => 99,
  })
  const nextTs = rlw.LevelMapTimestampDictResource.getSnapshot(1).data
  assert.notEqual(nextTs, prevTs)
  assert.equal(nextTs.get(24), 99)

  // Immutable campaign enabled toggle & campaign info revision bump
  const cInfo = createMockRlwCampaignInfo(1, { isEnabled: false })
  rlw.updateOnMsgRlwGetCampaignInfo({ getRlwCampaignId: () => 1, getCampaignInfo: () => cInfo })
  rlw.updateOnMsgRlwGetEnabledCampaignIdArray({ getRlwCampaignIdArray: () => [2] })
  const prevEnabled = rlw.EnabledCampaignIdArrayResource.getSnapshot(null).data
  const prevCInfo = rlw.CampaignInfoResource.getSnapshot(1).data
  await rlw.updateOnMsgRmSetCampaignEnabled({ getRlwCampaignId: () => 1, getIsEnabled: () => true })
  const nextEnabled = rlw.EnabledCampaignIdArrayResource.getSnapshot(null).data
  const nextCInfo = rlw.CampaignInfoResource.getSnapshot(1).data
  assert.notEqual(nextEnabled, prevEnabled)
  assert.deepEqual([...nextEnabled], [1, 2])
  assert.notEqual(nextCInfo, prevCInfo)
  assert.equal(prevCInfo.getIsEnabled(), false)
  assert.equal(nextCInfo.getIsEnabled(), true)

  // 2. UserSaveResource hydrateStaleLocal: false + multi-stage timestamp merge + warm hit
  const staleSave = { worldSave: new MockWorldSave(10, 'sig1'), warSave: null }
  await storeSave.setData(1001, staleSave)
  requests.length = 0
  const sawStaleSaveFlash = []
  rlw.UserSaveResource.subscribe(null, () => {
    const snap = rlw.UserSaveResource.getSnapshot(null)
    if (snap.data?.worldSave?.getTimestamp() === 10) {
      sawStaleSaveFlash.push(true)
    }
  })

  const saveLoadPromise = rlw.getUserSave()
  await flushMicrotasks()
  assert.deepEqual(sawStaleSaveFlash, [], 'UserSaveResource must NOT flash stale IDB data')
  assert.deepEqual(requests, [['saveTs']])

  const serverWorld = new MockWorldSave(20, 'sig1')
  const tsSyncPromise = rlw.updateOnMsgRlwGetUserSaveTimestamps({
    getWorldSaveTimestamp: () => 20,
    getWarSaveTimestamp: () => 0,
  })
  await flushMicrotasks()
  assert.deepEqual(requests, [['saveTs'], ['saveFull', true, false]])

  await rlw.updateOnMsgRlwGetUserSaveFullData({
    getWorldSave: () => serverWorld,
    getWarSave: () => null,
  })
  fullSaveDeferreds.shift().resolve({ ok: true, data: {} })
  await tsSyncPromise
  const loadedSave = await saveLoadPromise
  assert.equal(loadedSave.worldSave, serverWorld)
  assert.equal(rlw.UserSaveResource.getSnapshot(null).data.worldSave, serverWorld)

  // Matching timestamps do NOT trigger saveFull or redundant IDB write (Phase 5 fix)
  requests.length = 0
  const writesBeforeMatch = storeSave.writeCalls
  const matchRes = await rlw.updateOnMsgRlwGetUserSaveTimestamps({
    getWorldSaveTimestamp: () => 20,
    getWarSaveTimestamp: () => 0,
  })
  assert.equal(matchRes.ok, true)
  assert.deepEqual(requests, [])
  assert.equal(storeSave.writeCalls, writesBeforeMatch)

  // Sub-request error propagates cleanly and preserves previous cached save
  const errSyncPromise = rlw.updateOnMsgRlwGetUserSaveTimestamps({
    getWorldSaveTimestamp: () => 25,
    getWarSaveTimestamp: () => 0,
  })
  await flushMicrotasks()
  fullSaveDeferreds.shift().resolve({ ok: false, reason: 'serverError', errorCode: 500 })
  const errSyncRes = await errSyncPromise
  assert.deepEqual({ ...errSyncRes }, { ok: false, reason: 'serverError', errorCode: 500 })
  assert.equal(rlw.getCachedWorldSave(), serverWorld)

  // Warm hit: 0 network
  requests.length = 0
  assert.equal((await rlw.getUserSave()).worldSave, serverWorld)
  assert.deepEqual(requests, [])

  // Force refresh sends saveTs
  const forcePromise = rlw.getUserSave(true)
  assert.deepEqual(requests, [['saveTs']])
  // Disconnect aborts pending WITHOUT clearing _isAwaitingValidation or _cachedUserSave
  rlw.setIsAwaitingValidation(true)
  internal.AppSessions_DomainReadModelRegistry.handleNetworkDisconnected()
  assert.equal(await forcePromise, null)
  assert.equal(rlw.getIsAwaitingValidation(), true)
  assert.equal(rlw.getCachedWorldSave(), serverWorld)

  // Account switch forces reload for new user
  selfUserId = 2002
  assert.equal(rlw.getCachedWorldSave(), null)

  // Logout clears UserSaveResource and cached save while keeping public CampaignInfoResource
  internal.AppSessions_DomainReadModelRegistry.handleUserLogout()
  assert.equal(rlw.getIsAwaitingValidation(), false)
  assert.equal(rlw.UserSaveResource.getSnapshot(null).status, 'idle')
  assert.equal(rlw.CampaignInfoResource.getSnapshot(1).data, nextCInfo)

  // Logged-out getUserSave() returns null without sending network requests
  selfUserId = null
  requests.length = 0
  assert.equal(await rlw.getUserSave(), null)
  assert.deepEqual(requests, [])

  // _userSaveResetEpoch discards an in-flight updateOnMsgRlwGetUserSaveTimestamps across resetUserSaveCache()
  selfUserId = 1001
  const origStoreGetData = storeSave.getData.bind(storeSave)
  const deferredSaveRead = createDeferred()
  storeSave.getData = () => deferredSaveRead.promise
  try {
    requests.length = 0
    const staleInFlight = rlw.updateOnMsgRlwGetUserSaveTimestamps({
      getWorldSaveTimestamp: () => 30,
      getWarSaveTimestamp: () => 0,
    })
    await flushMicrotasks()
    rlw.resetUserSaveCache()
    deferredSaveRead.resolve({ worldSave: new MockWorldSave(30, 'sig-stale'), warSave: null })
    await staleInFlight
    assert.deepEqual(requests, [])
    assert.equal(rlw.getCachedWorldSave(), null)
    assert.equal(rlw.UserSaveResource.getSnapshot(null).status, 'idle')
  } finally {
    storeSave.getData = origStoreGetData
  }
})

test('RogueLike_Managements_Provider isolates user vs public and replaces array immutably', async () => {
  const serverTime = { value: 1000 }
  const internal = createBaseInternal(serverTime)
  internal.RogueLike_Managements_Gateway = {
    reqRmGetAllCampaignIdArray: () => {},
    reqRmGetDesigningCampaignIdArray: () => {},
  }
  const run = createVmRunner(internal)
  internal.AuxiliaryTypes_CachedDataAccessor = run('auxiliaryTypes/CachedDataAccessor.ts')
  internal.AppSessions_DomainReadModelRegistry = run('appSessions/DomainReadModelRegistry.ts')
  internal.AuxiliaryTypes_ReadResource = run('auxiliaryTypes/ReadResource.ts')
  const mgmt = run('rogueLike/managements/Provider.ts')

  mgmt.updateOnMsgRmGetAllCampaignIdArray({ getRlwCampaignIdArray: () => [10] })
  mgmt.updateOnMsgRmGetDesigningCampaignIdArray({ getRlwCampaignIdArray: () => [10] })

  const prev = mgmt.AllCampaignIdArrayResource.getSnapshot(null).data
  assert.ok(Object.isFrozen(prev))
  await mgmt.updateOnMsgRmCreateCampaign({ getRlwCampaignId: () => 20 })
  const next = mgmt.AllCampaignIdArrayResource.getSnapshot(null).data
  assert.notEqual(next, prev)
  assert.deepEqual([...next], [10, 20])

  internal.AppSessions_DomainReadModelRegistry.handleUserLogout()
  assert.deepEqual([...mgmt.AllCampaignIdArrayResource.getSnapshot(null).data], [10, 20])
  assert.equal(mgmt.DesigningCampaignIdArrayResource.getSnapshot(null).status, 'idle')
})

test('AutoTourneys_Mains_Provider freezes snapshots, expires UserArray after 30s, bumps TourneyInfo revision, and handles lifecycle', async () => {
  const serverTime = { value: 1000 }
  const requests = []
  const internal = createBaseInternal(serverTime)
  internal.LocalData_Storage = {
    getIsAutoTourneyNotified: () => false,
    setIsAutoTourneyNotified: () => {},
  }
  internal.AutoTourneys_Mains_Gateway = {
    reqAtGetGlobalSettings: () => { requests.push(['global']); return new Promise(() => {}) },
    reqAtGetPhaseInfo: () => { requests.push(['phase']); return new Promise(() => {}) },
    reqAtGetRegistrationInfo: id => { requests.push(['reg', id]); return new Promise(() => {}) },
    reqAtGetTourneyInfo: id => { requests.push(['info', id]); return new Promise(() => {}) },
    reqAtGetFullMapInfo: id => { requests.push(['map', id]); return new Promise(() => {}) },
    reqAtGetFullBracketInfo: id => { requests.push(['bracket', id]); return new Promise(() => {}) },
    reqAtGetUserArray: id => { requests.push(['users', id]); return new Promise(() => {}) },
  }
  const run = createVmRunner(internal)
  internal.AuxiliaryTypes_CachedDataAccessor = run('auxiliaryTypes/CachedDataAccessor.ts')
  internal.AppSessions_DomainReadModelRegistry = run('appSessions/DomainReadModelRegistry.ts')
  internal.AuxiliaryTypes_ReadResource = run('auxiliaryTypes/ReadResource.ts')
  internal.AutoTourneys_Constants = { PhaseId: { Registration: 1, Adjustment: 2, Battle: 3, End: 4 } }
  const at = run('autoTourneys/mains/Provider.ts')

  at.updateOnMsgAtGetGlobalSettings({
    getGlobalSettings: () => ({ getIsEnabled: () => true, getInterval: () => 3600 }),
    getLastCreateTimestamp: () => 123,
  })
  assert.ok(Object.isFrozen(at.GlobalSettingsResource.getSnapshot(null).data))

  at.updateOnMsgAtGetPhaseInfo({ getSinglePhaseInfoArray: () => [{ getTourneyId: () => 5, getPhase: () => 1 }] })
  const phaseData = at.PhaseInfoResource.getSnapshot(null).data
  assert.ok(Object.isFrozen(phaseData))
  assert.ok(Object.isFrozen(phaseData.infoArray))

  at.updateOnMsgAtGetRegistrationInfo({
    getTourneyId: () => 5,
    getIsRegistered: () => true,
    getPlayersCount: () => 8,
    getEndTimestamp: () => 999,
  })
  assert.ok(Object.isFrozen(at.RegistrationInfoResource.getSnapshot(5).data))

  // UserArray 30s expiration & mutable copy in legacy getter
  at.setAtUserArray(5, [1, 2, 3])
  const frozenUsers = at.UserArrayResource.getSnapshot(5).data
  assert.ok(Object.isFrozen(frozenUsers))
  const copyUsers = await at.getAtUserArray(5)
  copyUsers.push(999)
  assert.deepEqual([...at.UserArrayResource.getSnapshot(5).data], [1, 2, 3])
  assert.deepEqual(requests, [])

  serverTime.value += 31
  const reloadPromise = at.getAtUserArray(5)
  assert.deepEqual(requests, [['users', 5]])
  at.setAtUserArray(5, [1, 2, 3, 4])
  assert.deepEqual(toPlain(await reloadPromise), [1, 2, 3, 4])

  // TourneyInfo revision bump & immutable clone on updateOnMsgAtSetName & updateOnMsgAtSetBootTimer
  const createMockTourneyInfo = (name = [], timer = []) => ({
    name,
    timer,
    setNameArray(v) { this.name = v },
    setBootTimerParams(v) { this.timer = v },
    clone() {
      return createMockTourneyInfo(
        this.name.map(v => v?.clone ? v.clone() : v),
        this.timer.concat(),
      )
    },
  })
  const tourneyInfo = createMockTourneyInfo()
  at.setAtTourneyInfo(5, tourneyInfo)
  const rev0 = at.TourneyInfoResource.getSnapshot(5).revision
  await at.updateOnMsgAtSetName({ getTourneyId: () => 5, getNameArray: () => [createMockLangText('Cup')] })
  const rev1 = at.TourneyInfoResource.getSnapshot(5).revision
  const tourneyAfterName = at.TourneyInfoResource.getSnapshot(5).data
  assert.ok(rev1 > rev0)
  assert.notEqual(tourneyAfterName, tourneyInfo)
  assert.deepEqual(tourneyInfo.name, [])
  assert.equal(tourneyAfterName.name[0].text, 'Cup')
  await at.updateOnMsgAtSetBootTimer({ getTourneyId: () => 5, getBootTimerParams: () => [1, 60] })
  const tourneyAfterTimer = at.TourneyInfoResource.getSnapshot(5).data
  assert.ok(at.TourneyInfoResource.getSnapshot(5).revision > rev1)
  assert.notEqual(tourneyAfterTimer, tourneyAfterName)
  assert.deepEqual(tourneyAfterName.timer, [])
  assert.deepEqual(tourneyAfterTimer.timer, [1, 60])

  // User-scoped RegistrationInfoResource is cleared on logout while public TourneyInfoResource survives
  internal.AppSessions_DomainReadModelRegistry.handleUserLogout()
  assert.equal(at.RegistrationInfoResource.getSnapshot(5).status, 'idle')
  assert.equal(at.TourneyInfoResource.getSnapshot(5).data, tourneyAfterTimer)
  internal.AppSessions_DomainReadModelRegistry.resetAllForTest()
  assert.equal(at.TourneyInfoResource.getSnapshot(5).status, 'idle')
})

test('LeaderboardModel routes MrwStd/MrwFog, freezes SpmOverallRankInfo, forwards errors, and handles lifecycle', async () => {
  const serverTime = { value: 1000 }
  const requests = []
  const internal = createBaseInternal(serverTime)
  internal.WarTypes_Constants = { WarTypeId: { MrwStd: 1, MrwFog: 2 } }
  internal.Leaderboard_Model_LeaderboardProxy = {
    reqLbSpmOverallGetTopDataArray: v => { requests.push(['top', v]); return new Promise(() => {}) },
    reqLbSpmOverallGetRankInfo: u => {
      requests.push(['spmRank', u])
      if (u === 99) return Promise.resolve({ ok: false, reason: 'serverError', errorCode: 404 })
      return new Promise(() => {})
    },
    reqLbSpmOverallGetRankInfoArray: us => {
      requests.push(['spmRankArray', us])
      if (us.includes(99)) return Promise.resolve({ ok: false, reason: 'serverError', errorCode: 404 })
      return new Promise(() => {})
    },
    reqLbMrwGetRankIndex: (wt, pc, u) => { requests.push(['mrw', wt, pc, u]); return new Promise(() => {}) },
    reqLbMrwGetRankIndexArray: (wt, pc, us) => { requests.push(['mrw', wt, pc, ...us]); return new Promise(() => {}) },
  }
  const run = createVmRunner(internal)
  internal.AuxiliaryTypes_CachedDataAccessor = run('auxiliaryTypes/CachedDataAccessor.ts')
  internal.AppSessions_DomainReadModelRegistry = run('appSessions/DomainReadModelRegistry.ts')
  internal.AuxiliaryTypes_ReadResource = run('auxiliaryTypes/ReadResource.ts')
  const lb = run('leaderboard/model/LeaderboardModel.ts')

  // MrwStd vs MrwFog routing & invalid warType throw
  const stdP = lb.getMrwRankIndex(1, 10)
  const fogP = lb.getMrwRankIndex(2, 10)
  assert.throws(() => lb.getMrwRankIndex(99, 10))
  await flushMicrotasks()
  assert.deepEqual(requests, [
    ['mrw', 1, 2, 10],
    ['mrw', 2, 2, 10],
  ])
  lb.updateOnMsgLbMrwGetRankIndex({ getUserId: () => 10, getWarType: () => 1, getRankIndex: () => 3 })
  lb.updateOnMsgLbMrwGetRankIndex({ getUserId: () => 10, getWarType: () => 2, getRankIndex: () => 7 })
  assert.equal(await stdP, 3)
  assert.equal(await fogP, 7)

  // Frozen SpmOverallRankInfo
  lb.updateOnMsgLbSpmOverallGetRankInfo({ getUserId: () => 10, getRankIndex: () => 2, getScore: () => 500 })
  const rankInfo = lb.SpmOverallRankInfoResource.getSnapshot(10).data
  assert.ok(Object.isFrozen(rankInfo))
  assert.deepEqual(toPlain(rankInfo), { rankIndex: 2, score: 500 })

  // Failure forwards RPC errorCode directly without retry
  assert.equal(await lb.getSpmOverallRankInfo(99), null)
  assert.equal(lb.SpmOverallRankInfoResource.getSnapshot(99).status, 'error')
  assert.equal(lb.SpmOverallRankInfoResource.getSnapshot(99).error?.errorCode, 404)

  // Public scope survives logout, cleared on resetAllForTest
  internal.AppSessions_DomainReadModelRegistry.handleUserLogout()
  assert.equal(lb.MrwStdRankIndexResource.getSnapshot(10).data, 3)
  internal.AppSessions_DomainReadModelRegistry.resetAllForTest()
  assert.equal(lb.MrwStdRankIndexResource.getSnapshot(10).status, 'idle')
})
