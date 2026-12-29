import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

class MockWebSocket {
  static CONNECTING = 0
  static OPEN = 1
  static CLOSING = 2
  static CLOSED = 3

  constructor(url, protocols) {
    this.url = url
    this.protocols = protocols
    this.protocol = Array.isArray(protocols) ? (protocols[0] ?? '') : (protocols ?? '')
    this.binaryType = ''
    this.readyState = MockWebSocket.CONNECTING
    this.sent = []
    this.listeners = new Map()
  }
  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set())
    this.listeners.get(type).add(listener)
  }
  removeEventListener(type, listener) {
    this.listeners.get(type)?.delete(listener)
  }
  send(data) {
    this.sent.push(data)
  }
  close() {
    this.readyState = MockWebSocket.CLOSED
  }
  emit(type, event = {}) {
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
      listener(event)
    }
  }
}

function makeFrame(requestId, payload) {
  const frame = new Uint8Array(4 + payload.byteLength)
  new DataView(frame.buffer, frame.byteOffset, 4).setUint32(0, requestId, true)
  frame.set(payload, 4)
  return frame.buffer
}

function readFrame(frame) {
  return {
    requestId: new DataView(frame.buffer, frame.byteOffset, 4).getUint32(0, true),
    payload: frame.subarray(4),
  }
}

function createMemoryStore1() {
  const map = new Map()
  const writes = []
  const singleWrites = []
  const batchWrites = []
  return {
    map,
    writes,
    singleWrites,
    batchWrites,
    async getData(key) {
      await Promise.resolve()
      return map.get(key) ?? null
    },
    async setData(key, value) {
      singleWrites.push([key, value])
      writes.push([key, value])
      if (value == null) map.delete(key)
      else map.set(key, value)
    },
    async setDataBatch(entries) {
      batchWrites.push(entries.map(([key, value]) => [key, value]))
      for (const [key, value] of entries) {
        writes.push([key, value])
        if (value == null) map.delete(key)
        else map.set(key, value)
      }
    },
    async getAllDataDict() {
      await Promise.resolve()
      return new Map(map)
    },
  }
}

async function flushMicrotasks(count = 16) {
  for (let i = 0; i < count; ++i) {
    await Promise.resolve()
  }
}

async function createEnv() {
  const sockets = []
  const timers = new Map()
  let nextTimerId = 1

  class TrackingSocket extends MockWebSocket {
    constructor(url, protocols) {
      super(url, protocols)
      sockets.push(this)
    }
  }

  const load = await loadInternalModules({
    WebSocket: TrackingSocket,
    Uint8Array: globalThis.Uint8Array,
    ArrayBuffer: globalThis.ArrayBuffer,
    window: { URL, Number, GAME_VERSION: 'Test' },
    setTimeout: (cb, delay) => {
      const id = nextTimerId++
      timers.set(id, { cb, delay })
      return id
    },
    clearTimeout: id => {
      timers.delete(id)
    },
  })

  const internal = await load(path.join(srcDir, 'internal.ts'))
  const { MessageContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MessageContainer.ts'))
  const { NormalMapBriefData } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Map', 'NormalMapBriefData.ts'))
  const { S: NormalMapAllVersionsRes } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgNormalMapGetAllEnabledBriefDataVersions', 'S.ts'))
  const { ReplayInfo } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Replay', 'ReplayInfo.ts'))
  const { S: ReplayAllVersionsRes } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgReplayGetAllInfoVersions', 'S.ts'))

  internal.Networks_Manager.init()
  const ws = sockets.at(-1)
  ws.readyState = MockWebSocket.OPEN
  ws.emit('open')

  const origBriefStore = internal.LocalData_Storage.StoreNormalMapBriefData
  const origReplayStore = internal.LocalData_Storage.StoreMpmFullReplayInfo
  const briefStore = createMemoryStore1()
  const replayStore = createMemoryStore1()

  const savedBrief = {
    getData: origBriefStore.getData,
    setData: origBriefStore.setData,
    setDataBatch: origBriefStore.setDataBatch,
    getAllDataDict: origBriefStore.getAllDataDict,
  }
  const savedReplay = {
    getData: origReplayStore.getData,
    setData: origReplayStore.setData,
    setDataBatch: origReplayStore.setDataBatch,
    getAllDataDict: origReplayStore.getAllDataDict,
  }
  origBriefStore.getData = briefStore.getData.bind(briefStore)
  origBriefStore.setData = briefStore.setData.bind(briefStore)
  origBriefStore.setDataBatch = briefStore.setDataBatch.bind(briefStore)
  origBriefStore.getAllDataDict = briefStore.getAllDataDict.bind(briefStore)
  origReplayStore.getData = replayStore.getData.bind(replayStore)
  origReplayStore.setData = replayStore.setData.bind(replayStore)
  origReplayStore.setDataBatch = replayStore.setDataBatch.bind(replayStore)
  origReplayStore.getAllDataDict = replayStore.getAllDataDict.bind(replayStore)

  function decodeSent() {
    return ws.sent.map(frame => {
      const { requestId, payload } = readFrame(frame)
      const container = MessageContainer.decode(payload)
      const msgData = container.getMessageData()
      return { requestId, name: msgData.getSchemaName(), c: msgData.getC() }
    })
  }

  function respond(requestId, json) {
    ws.emit('message', { data: makeFrame(requestId, MessageContainer.fromJson(json).encode()) })
  }

  function getTimersExcludingRpcTimeout() {
    return [...timers.entries()].filter(([, entry]) => entry.delay !== 60_000 && entry.delay !== 15_000)
  }

  function fireTimersByDelay(delay) {
    let count = 0
    for (const [id, entry] of [...timers]) {
      if (entry.delay === delay) {
        timers.delete(id)
        ++count
        entry.cb()
      }
    }
    return count
  }

  function makeBriefProto({ id, dataVersion = 1, schemaVersion = 1, designerName = `Author${id}`, isEnabled = true, canMrw = true, hasFog = false, canSrw = false }) {
    return NormalMapBriefData.fromJson({
      normalMapExtraData: {
        normalMapId: id,
        isEnabled,
      },
      dataVersion,
      schemaVersion,
      designerName,
      mapNameArray: [{ languageType: 1, text: `Map ${id}` }],
      ruleAvailability: {
        canMrw,
        canSrw,
      },
      briefWarRuleArray: [
        {
          ruleId: 0,
          ruleNameArray: [{ languageType: 1, text: `Rule 0 for ${id}` }],
          hasFogByDefault: hasFog,
          ruleAvailability: {
            canMrw,
            canSrw,
          },
        },
      ],
    })
  }

  function makeReplayProto({ id, infoVersion = 1 }) {
    return ReplayInfo.fromJson({
      replayId: id,
      infoVersion,
      bannedCoIdArray: [],
      playerInfoList: [],
    })
  }

  return {
    internal,
    ws,
    timers,
    briefStore,
    replayStore,
    NormalMapBriefData,
    NormalMapAllVersionsRes,
    ReplayInfo,
    ReplayAllVersionsRes,
    makeBriefProto,
    makeReplayProto,
    decodeSent,
    respond,
    getTimersExcludingRpcTimeout,
    fireTimersByDelay,
    cleanup() {
      origBriefStore.getData = savedBrief.getData
      origBriefStore.setData = savedBrief.setData
      origBriefStore.setDataBatch = savedBrief.setDataBatch
      origBriefStore.getAllDataDict = savedBrief.getAllDataDict
      origReplayStore.getData = savedReplay.getData
      origReplayStore.setData = savedReplay.setData
      origReplayStore.setDataBatch = savedReplay.setDataBatch
      origReplayStore.getAllDataDict = savedReplay.getAllDataDict
      internal.AppSessions_AppCore.resetForTest()
    },
  }
}

function assertReadOnlyProgressStore(store, label) {
  assert.equal(Object.isFrozen(store), true, `${label} must be frozen`)
  assert.equal(typeof store.getSnapshot, 'function', `${label} missing getSnapshot`)
  assert.equal(typeof store.subscribe, 'function', `${label} missing subscribe`)
  assert.equal('setState' in store, false, `${label} must not expose setState`)
  assert.equal('update' in store, false, `${label} must not expose update`)
  assert.equal('reset' in store, false, `${label} must not expose reset`)
}

test('450-item serial catalog chunk sync [200, 200, 50], immediate IDB persistence, missing ID tolerance, progress store, and zero proxy events', async () => {
  const env = await createEnv()
  const { internal } = env
  const nm = internal.NormalMap_Model_NormalMapModel
  const rw = internal.ReplayWar_Model_RwModel
  const proxyEvents = []
  const unsubs = [
    internal.Notifications_Dispatcher.addEventListener('MsgNormalMapGetBriefDataArray', () => proxyEvents.push('map')),
    internal.Notifications_Dispatcher.addEventListener('MsgReplayGetReplayInfoArray', () => proxyEvents.push('replay')),
  ]

  try {
    assertReadOnlyProgressStore(nm.CatalogSyncProgressStore, 'NormalMapModel.CatalogSyncProgressStore')
    assertReadOnlyProgressStore(rw.CatalogSyncProgressStore, 'RwModel.CatalogSyncProgressStore')

    const mapProgressLog = []
    unsubs.push(nm.CatalogSyncProgressStore.subscribe(s => mapProgressLog.push(s)))

    const mapIds = Array.from({ length: 450 }, (_, i) => i + 1)
    const mapSyncPromise = nm.updateOnMsgNormalMapGetAllEnabledBriefDataVersions(
      env.NormalMapAllVersionsRes.fromJson({
        infoArray: mapIds.map(id => ({ normalMapId: id, dataVersion: 1 })),
      }),
    )
    await flushMicrotasks()

    let sentMaps = env.decodeSent().filter(f => f.name === 'MsgNormalMapGetBriefDataArray')
    assert.equal(sentMaps.length, 1, 'batch 1 must be dispatched strictly serially')
    assert.equal(sentMaps[0].c.getNormalMapIdArray().length, 200)
    assert.equal(nm.CatalogSyncProgressStore.getSnapshot().status, 'syncing')
    assert.equal(nm.CatalogSyncProgressStore.getSnapshot().totalCount, 450)
    assert.equal(nm.CatalogSyncProgressStore.getSnapshot().completedCount, 0)
    assert.equal(nm.CatalogSyncProgressStore.getSnapshot().totalBatches, 3)

    // Respond batch 1 with map 200 omitted (server silent missing-ID filter)
    env.respond(sentMaps[0].requestId, {
      MsgNormalMapGetBriefDataArray: {
        s: {
          encodedBriefDataArray: mapIds.slice(0, 199).map(id => env.makeBriefProto({ id }).encode()),
        },
      },
    })
    await flushMicrotasks()

    assert.equal(env.briefStore.writes.length, 199, 'batch 1 must persist immediately before batch 2')
    assert.equal(env.briefStore.batchWrites.length, 1, 'batch 1 must use a single setDataBatch call')
    assert.equal(env.briefStore.batchWrites[0].length, 199)
    assert.equal(env.briefStore.singleWrites.length, 0)
    sentMaps = env.decodeSent().filter(f => f.name === 'MsgNormalMapGetBriefDataArray')
    assert.equal(sentMaps.length, 2)
    assert.equal(sentMaps[1].c.getNormalMapIdArray().length, 200)
    assert.equal(nm.CatalogSyncProgressStore.getSnapshot().completedCount, 200)
    assert.equal(nm.CatalogSyncProgressStore.getSnapshot().currentBatch, 1)

    env.respond(sentMaps[1].requestId, {
      MsgNormalMapGetBriefDataArray: {
        s: {
          encodedBriefDataArray: mapIds.slice(200, 400).map(id => env.makeBriefProto({ id }).encode()),
        },
      },
    })
    await flushMicrotasks()

    assert.equal(env.briefStore.writes.length, 399, 'batch 2 must persist immediately before batch 3')
    assert.equal(env.briefStore.batchWrites.length, 2, 'batch 2 must use a single setDataBatch call')
    assert.equal(env.briefStore.batchWrites[1].length, 200)
    sentMaps = env.decodeSent().filter(f => f.name === 'MsgNormalMapGetBriefDataArray')
    assert.equal(sentMaps.length, 3)
    assert.equal(sentMaps[2].c.getNormalMapIdArray().length, 50)
    assert.equal(nm.CatalogSyncProgressStore.getSnapshot().completedCount, 400)
    assert.equal(nm.CatalogSyncProgressStore.getSnapshot().currentBatch, 2)

    env.respond(sentMaps[2].requestId, {
      MsgNormalMapGetBriefDataArray: {
        s: {
          encodedBriefDataArray: mapIds.slice(400, 450).map(id => env.makeBriefProto({ id }).encode()),
        },
      },
    })
    const mapRes = await mapSyncPromise
    assert.equal(mapRes.ok, true)
    assert.equal(env.briefStore.writes.length, 449)
    assert.equal(env.briefStore.batchWrites.length, 3, '3 batches must trigger exactly 3 setDataBatch calls')
    assert.deepEqual(env.briefStore.batchWrites.map(b => b.length), [199, 200, 50])
    assert.equal(env.briefStore.singleWrites.length, 0)
    assert.equal(nm.EnabledNormalMapIdSetResource.getSnapshot(null).data.size, 450)
    assert.deepEqual(
      mapProgressLog.map(s => [s.status, s.completedCount, s.currentBatch, s.totalBatches]),
      [
        ['syncing', 0, 0, 3],
        ['syncing', 200, 1, 3],
        ['syncing', 400, 2, 3],
        ['ready', 450, 3, 3],
      ],
    )

    // Symmetric 450-item serial replay sync
    const replayProgressLog = []
    unsubs.push(rw.CatalogSyncProgressStore.subscribe(s => replayProgressLog.push(s)))
    const replayIds = Array.from({ length: 450 }, (_, i) => i + 1)
    const replaySyncPromise = rw.updateOnMsgReplayGetAllInfoVersions(
      env.ReplayAllVersionsRes.fromJson({
        infoArray: replayIds.map(id => ({ replayId: id, infoVersion: 1 })),
      }),
    )
    await flushMicrotasks()

    let sentReplays = env.decodeSent().filter(f => f.name === 'MsgReplayGetReplayInfoArray')
    assert.equal(sentReplays.length, 1)
    assert.equal(sentReplays[0].c.getReplayIdArray().length, 200)

    env.respond(sentReplays[0].requestId, {
      MsgReplayGetReplayInfoArray: {
        s: {
          encodedReplayInfoArray: replayIds.slice(0, 198).map(id => env.makeReplayProto({ id }).encode()),
        },
      },
    })
    await flushMicrotasks()

    assert.equal(env.replayStore.writes.length, 198)
    assert.equal(env.replayStore.batchWrites.length, 1, 'replay batch 1 must use a single setDataBatch call')
    assert.equal(env.replayStore.batchWrites[0].length, 198)
    assert.equal(env.replayStore.singleWrites.length, 0)
    sentReplays = env.decodeSent().filter(f => f.name === 'MsgReplayGetReplayInfoArray')
    assert.equal(sentReplays.length, 2)
    assert.equal(sentReplays[1].c.getReplayIdArray().length, 200)

    env.respond(sentReplays[1].requestId, {
      MsgReplayGetReplayInfoArray: {
        s: {
          encodedReplayInfoArray: replayIds.slice(200, 400).map(id => env.makeReplayProto({ id }).encode()),
        },
      },
    })
    await flushMicrotasks()

    assert.equal(env.replayStore.writes.length, 398)
    assert.equal(env.replayStore.batchWrites.length, 2, 'replay batch 2 must use a single setDataBatch call')
    assert.equal(env.replayStore.batchWrites[1].length, 200)
    sentReplays = env.decodeSent().filter(f => f.name === 'MsgReplayGetReplayInfoArray')
    assert.equal(sentReplays.length, 3)
    assert.equal(sentReplays[2].c.getReplayIdArray().length, 50)

    env.respond(sentReplays[2].requestId, {
      MsgReplayGetReplayInfoArray: {
        s: {
          encodedReplayInfoArray: replayIds.slice(400, 450).map(id => env.makeReplayProto({ id }).encode()),
        },
      },
    })
    const replayRes = await replaySyncPromise
    assert.equal(replayRes.ok, true)
    assert.equal(env.replayStore.writes.length, 448)
    assert.equal(env.replayStore.batchWrites.length, 3, '3 replay batches must trigger exactly 3 setDataBatch calls')
    assert.deepEqual(env.replayStore.batchWrites.map(b => b.length), [198, 200, 50])
    assert.equal(env.replayStore.singleWrites.length, 0)
    assert.equal(rw.ReplayIdSetResource.getSnapshot(null).data.size, 450)
    assert.deepEqual(
      replayProgressLog.map(s => [s.status, s.completedCount, s.currentBatch, s.totalBatches]),
      [
        ['syncing', 0, 0, 3],
        ['syncing', 200, 1, 3],
        ['syncing', 400, 2, 3],
        ['ready', 450, 3, 3],
      ],
    )
    assert.deepEqual(proxyEvents, [])
  } finally {
    for (const u of unsubs) u()
    env.cleanup()
  }
})

test('0001 rate-limit exponential backoff retries only batch 2 without re-fetching batch 1 (NormalMapModel & RwModel)', async () => {
  const env = await createEnv()
  const { internal } = env
  const err0001 = internal.Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0001
  const nm = internal.NormalMap_Model_NormalMapModel
  const rw = internal.ReplayWar_Model_RwModel

  try {
    // NormalMapModel
    const mapIds = Array.from({ length: 450 }, (_, i) => i + 1)
    const mapP = nm.updateOnMsgNormalMapGetAllEnabledBriefDataVersions(
      env.NormalMapAllVersionsRes.fromJson({
        infoArray: mapIds.map(id => ({ normalMapId: id, dataVersion: 1 })),
      }),
    )
    await flushMicrotasks()

    let sentMaps = env.decodeSent().filter(f => f.name === 'MsgNormalMapGetBriefDataArray')
    const batch1Ids = Array.from(sentMaps[0].c.getNormalMapIdArray())
    env.respond(sentMaps[0].requestId, {
      MsgNormalMapGetBriefDataArray: {
        s: { encodedBriefDataArray: batch1Ids.map(id => env.makeBriefProto({ id }).encode()) },
      },
    })
    await flushMicrotasks()

    // Batch 2 hits 0001 twice (backoff 1000ms, then 2000ms)
    sentMaps = env.decodeSent().filter(f => f.name === 'MsgNormalMapGetBriefDataArray')
    const batch2Ids = Array.from(sentMaps[1].c.getNormalMapIdArray())
    env.respond(sentMaps[1].requestId, {
      MsgCommonError: { s: { errorCode: err0001 } },
    })
    await flushMicrotasks()

    assert.equal(nm.CatalogSyncProgressStore.getSnapshot().status, 'syncing')
    assert.equal(nm.CatalogSyncProgressStore.getSnapshot().retryCount, 1)
    assert.equal(nm.CatalogSyncProgressStore.getSnapshot().lastErrorCode, err0001)
    assert.equal(env.getTimersExcludingRpcTimeout().some(([, t]) => t.delay === 1000), true)

    assert.equal(env.fireTimersByDelay(1000), 1)
    await flushMicrotasks()
    sentMaps = env.decodeSent().filter(f => f.name === 'MsgNormalMapGetBriefDataArray')
    assert.equal(sentMaps.length, 3)
    assert.deepEqual(Array.from(sentMaps[2].c.getNormalMapIdArray()), batch2Ids)

    env.respond(sentMaps[2].requestId, {
      MsgCommonError: { s: { errorCode: err0001 } },
    })
    await flushMicrotasks()
    assert.equal(nm.CatalogSyncProgressStore.getSnapshot().retryCount, 2)
    assert.equal(env.getTimersExcludingRpcTimeout().some(([, t]) => t.delay === 2000), true)

    assert.equal(env.fireTimersByDelay(2000), 1)
    await flushMicrotasks()
    sentMaps = env.decodeSent().filter(f => f.name === 'MsgNormalMapGetBriefDataArray')
    assert.equal(sentMaps.length, 4)
    assert.deepEqual(Array.from(sentMaps[3].c.getNormalMapIdArray()), batch2Ids)

    env.respond(sentMaps[3].requestId, {
      MsgNormalMapGetBriefDataArray: {
        s: { encodedBriefDataArray: batch2Ids.map(id => env.makeBriefProto({ id }).encode()) },
      },
    })
    await flushMicrotasks()
    sentMaps = env.decodeSent().filter(f => f.name === 'MsgNormalMapGetBriefDataArray')
    assert.equal(sentMaps.length, 5)
    assert.equal(sentMaps[4].c.getNormalMapIdArray().length, 50)
    assert.equal(nm.CatalogSyncProgressStore.getSnapshot().retryCount, 0)
    assert.equal(nm.CatalogSyncProgressStore.getSnapshot().lastErrorCode, null)

    env.respond(sentMaps[4].requestId, {
      MsgNormalMapGetBriefDataArray: {
        s: { encodedBriefDataArray: Array.from(sentMaps[4].c.getNormalMapIdArray()).map(id => env.makeBriefProto({ id }).encode()) },
      },
    })
    assert.equal((await mapP).ok, true)
    assert.equal(nm.CatalogSyncProgressStore.getSnapshot().status, 'ready')

    // RwModel
    const replayIds = Array.from({ length: 450 }, (_, i) => i + 1)
    const replayP = rw.updateOnMsgReplayGetAllInfoVersions(
      env.ReplayAllVersionsRes.fromJson({
        infoArray: replayIds.map(id => ({ replayId: id, infoVersion: 1 })),
      }),
    )
    await flushMicrotasks()

    let sentReplays = env.decodeSent().filter(f => f.name === 'MsgReplayGetReplayInfoArray')
    env.respond(sentReplays[0].requestId, {
      MsgReplayGetReplayInfoArray: {
        s: { encodedReplayInfoArray: Array.from(sentReplays[0].c.getReplayIdArray()).map(id => env.makeReplayProto({ id }).encode()) },
      },
    })
    await flushMicrotasks()

    sentReplays = env.decodeSent().filter(f => f.name === 'MsgReplayGetReplayInfoArray')
    const replayBatch2Ids = Array.from(sentReplays[1].c.getReplayIdArray())
    env.respond(sentReplays[1].requestId, { MsgCommonError: { s: { errorCode: err0001 } } })
    await flushMicrotasks()
    assert.equal(rw.CatalogSyncProgressStore.getSnapshot().retryCount, 1)
    assert.equal(rw.CatalogSyncProgressStore.getSnapshot().lastErrorCode, err0001)
    assert.equal(env.fireTimersByDelay(1000), 1)
    await flushMicrotasks()

    sentReplays = env.decodeSent().filter(f => f.name === 'MsgReplayGetReplayInfoArray')
    assert.deepEqual(Array.from(sentReplays[2].c.getReplayIdArray()), replayBatch2Ids)
    env.respond(sentReplays[2].requestId, {
      MsgReplayGetReplayInfoArray: {
        s: { encodedReplayInfoArray: replayBatch2Ids.map(id => env.makeReplayProto({ id }).encode()) },
      },
    })
    await flushMicrotasks()

    sentReplays = env.decodeSent().filter(f => f.name === 'MsgReplayGetReplayInfoArray')
    env.respond(sentReplays[3].requestId, {
      MsgReplayGetReplayInfoArray: {
        s: { encodedReplayInfoArray: Array.from(sentReplays[3].c.getReplayIdArray()).map(id => env.makeReplayProto({ id }).encode()) },
      },
    })
    assert.equal((await replayP).ok, true)
    assert.equal(rw.CatalogSyncProgressStore.getSnapshot().status, 'ready')
  } finally {
    env.cleanup()
  }
})

test('Non-retryable error fails immediately and 0001 retry exhaustion (5 retries: 1s/2s/4s/8s/8s) leaves ID sets unset', async () => {
  const env = await createEnv()
  const { internal } = env
  const err0001 = internal.Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0001
  const errFatal = internal.Utils_ServerErrorCode.ServerErrorCode.Common_BatchRequestInvalid_0000
  const nm = internal.NormalMap_Model_NormalMapModel
  const rw = internal.ReplayWar_Model_RwModel

  try {
    // Non-retryable error fails immediately with zero backoff timers
    const fatalP = nm.updateOnMsgNormalMapGetAllEnabledBriefDataVersions(
      env.NormalMapAllVersionsRes.fromJson({ infoArray: [{ normalMapId: 1, dataVersion: 1 }] }),
    )
    await flushMicrotasks()
    const fatalReq = env.decodeSent().filter(f => f.name === 'MsgNormalMapGetBriefDataArray').at(-1)
    env.respond(fatalReq.requestId, { MsgCommonError: { s: { errorCode: errFatal } } })
    const fatalRes = await fatalP
    assert.equal(fatalRes.ok, false)
    assert.equal(fatalRes.errorCode, errFatal)
    assert.equal(env.getTimersExcludingRpcTimeout().length, 0)
    assert.equal(nm.CatalogSyncProgressStore.getSnapshot().status, 'error')
    assert.equal(nm.CatalogSyncProgressStore.getSnapshot().lastErrorCode, errFatal)
    assert.equal(nm.EnabledNormalMapIdSetResource.getSnapshot(null).hasData, false)

    // 6 consecutive 0001 failures exhaust 5 retries with exact backoff sequence
    const exhaustP = rw.updateOnMsgReplayGetAllInfoVersions(
      env.ReplayAllVersionsRes.fromJson({ infoArray: [{ replayId: 1, infoVersion: 1 }] }),
    )
    await flushMicrotasks()

    const expectedDelays = [1000, 2000, 4000, 8000, 8000]
    for (let i = 0; i < expectedDelays.length; ++i) {
      const req = env.decodeSent().filter(f => f.name === 'MsgReplayGetReplayInfoArray').at(-1)
      env.respond(req.requestId, { MsgCommonError: { s: { errorCode: err0001 } } })
      await flushMicrotasks()
      assert.equal(rw.CatalogSyncProgressStore.getSnapshot().retryCount, i + 1)
      assert.equal(env.fireTimersByDelay(expectedDelays[i]), 1, `expected backoff delay ${expectedDelays[i]}ms on retry ${i + 1}`)
      await flushMicrotasks()
    }

    const lastReq = env.decodeSent().filter(f => f.name === 'MsgReplayGetReplayInfoArray').at(-1)
    env.respond(lastReq.requestId, { MsgCommonError: { s: { errorCode: err0001 } } })
    const exhaustRes = await exhaustP
    assert.equal(exhaustRes.ok, false)
    assert.equal(exhaustRes.errorCode, err0001)
    assert.equal(rw.CatalogSyncProgressStore.getSnapshot().status, 'error')
    assert.equal(rw.CatalogSyncProgressStore.getSnapshot().retryCount, 5)
    assert.equal(rw.CatalogSyncProgressStore.getSnapshot().lastErrorCode, err0001)
    assert.equal(rw.ReplayIdSetResource.getSnapshot(null).hasData, false)
  } finally {
    env.cleanup()
  }
})

test('_syncGeneration discards superseded responses and abortPending cancels active backoff timer cleanly', async () => {
  const env = await createEnv()
  const { internal } = env
  const err0001 = internal.Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0001
  const nm = internal.NormalMap_Model_NormalMapModel

  try {
    // (a) Superseding sync cancels older in-flight sync
    const sync1P = nm.updateOnMsgNormalMapGetAllEnabledBriefDataVersions(
      env.NormalMapAllVersionsRes.fromJson({ infoArray: [{ normalMapId: 10, dataVersion: 1 }] }),
    )
    await flushMicrotasks()
    const req1 = env.decodeSent().filter(f => f.name === 'MsgNormalMapGetBriefDataArray').at(-1)

    const sync2P = nm.updateOnMsgNormalMapGetAllEnabledBriefDataVersions(
      env.NormalMapAllVersionsRes.fromJson({ infoArray: [{ normalMapId: 20, dataVersion: 2 }] }),
    )
    await flushMicrotasks()
    const req2 = env.decodeSent().filter(f => f.name === 'MsgNormalMapGetBriefDataArray').at(-1)

    // Late response for sync1 must be silently ignored
    env.respond(req1.requestId, {
      MsgNormalMapGetBriefDataArray: {
        s: { encodedBriefDataArray: [env.makeBriefProto({ id: 10, dataVersion: 1 }).encode()] },
      },
    })
    const res1 = await sync1P
    assert.equal(res1.ok, false)
    assert.equal(res1.reason, 'disconnected')
    assert.equal(env.briefStore.map.has(10), false)
    assert.equal(nm.EnabledNormalMapIdSetResource.getSnapshot(null).hasData, false)

    env.respond(req2.requestId, {
      MsgNormalMapGetBriefDataArray: {
        s: { encodedBriefDataArray: [env.makeBriefProto({ id: 20, dataVersion: 2 }).encode()] },
      },
    })
    const res2 = await sync2P
    assert.equal(res2.ok, true)
    assert.equal(env.briefStore.map.has(20), true)
    assert.deepEqual([...nm.EnabledNormalMapIdSetResource.getSnapshot(null).data], [20])
    assert.equal(nm.CatalogSyncProgressStore.getSnapshot().status, 'ready')

    // (b) NetworkDisconnected during 0001 backoff clears timer, settles promise, keeps subscriber, sets idle
    const seen = []
    const unsub = nm.CatalogSyncProgressStore.subscribe(s => seen.push(s.status))
    const sync3P = nm.updateOnMsgNormalMapGetAllEnabledBriefDataVersions(
      env.NormalMapAllVersionsRes.fromJson({ infoArray: [{ normalMapId: 30, dataVersion: 1 }] }),
    )
    await flushMicrotasks()
    const req3 = env.decodeSent().filter(f => f.name === 'MsgNormalMapGetBriefDataArray').at(-1)
    env.respond(req3.requestId, { MsgCommonError: { s: { errorCode: err0001 } } })
    await flushMicrotasks()
    assert.equal(env.getTimersExcludingRpcTimeout().some(([, t]) => t.delay === 1000), true)

    internal.AppSessions_DomainReadModelRegistry.handleNetworkDisconnected()
    const res3 = await sync3P
    assert.equal(res3.ok, false)
    assert.equal(res3.reason, 'disconnected')
    assert.equal(env.getTimersExcludingRpcTimeout().length, 0)
    assert.equal(nm.CatalogSyncProgressStore.getSnapshot().status, 'idle')
    assert.equal(nm.CatalogSyncProgressStore.getSnapshot().retryCount, 0)
    assert.equal(seen.at(-1), 'idle')
    unsub()
  } finally {
    env.cleanup()
  }
})

test('Legacy schemaVersion=0 cached briefs are treated as stale and upgraded to schemaVersion=1 without IDB wipe', async () => {
  const env = await createEnv()
  const { internal } = env
  const nm = internal.NormalMap_Model_NormalMapModel

  try {
    const legacyBrief1 = env.makeBriefProto({ id: 1, dataVersion: 5, schemaVersion: 0 })
    const currentBrief2 = env.makeBriefProto({ id: 2, dataVersion: 7, schemaVersion: 1 })
    await env.briefStore.setData(1, legacyBrief1)
    await env.briefStore.setData(2, currentBrief2)
    env.briefStore.writes.length = 0

    // Catalog sync must only refetch map 1 (schemaVersion=0) even though dataVersion matches 5
    const syncP = nm.updateOnMsgNormalMapGetAllEnabledBriefDataVersions(
      env.NormalMapAllVersionsRes.fromJson({
        infoArray: [
          { normalMapId: 1, dataVersion: 5 },
          { normalMapId: 2, dataVersion: 7 },
        ],
      }),
    )
    await flushMicrotasks()
    const sent = env.decodeSent().filter(f => f.name === 'MsgNormalMapGetBriefDataArray')
    assert.equal(sent.length, 1)
    assert.deepEqual(Array.from(sent[0].c.getNormalMapIdArray()), [1])

    // Map 2 hydrated from IDB with zero redundant write
    assert.equal(nm.BriefDataResource.getSnapshot(2).status, 'ready')
    assert.equal(env.briefStore.writes.length, 0)

    env.respond(sent[0].requestId, {
      MsgNormalMapGetBriefDataArray: {
        s: { encodedBriefDataArray: [env.makeBriefProto({ id: 1, dataVersion: 5, schemaVersion: 1, hasFog: true }).encode()] },
      },
    })
    assert.equal((await syncP).ok, true)
    assert.equal(env.briefStore.map.get(1).getSchemaVersion(), 1)
    assert.equal(env.briefStore.map.get(1).getBriefWarRuleArray().length, 1)
    assert.equal(env.briefStore.map.get(1).getBriefWarRuleArray()[0].getHasFogByDefault(), true)

    // Direct BriefDataResource.load(3) SWR-hydrates schemaVersion=0 then upgrades via fetchBatch
    const legacyBrief3 = env.makeBriefProto({ id: 3, dataVersion: 9, schemaVersion: 0 })
    await env.briefStore.setData(3, legacyBrief3)
    env.briefStore.writes.length = 0
    const nextEnabled = new Set([1, 2, 3])
    const enabledP = nm.updateOnMsgNormalMapGetBriefDataVersion({
      getNormalMapId: () => 3,
      getDataVersion: () => 9,
      getIsEnabled: () => true,
    })
    await enabledP
    assert.equal(nm.EnabledNormalMapIdSetResource.getSnapshot(null).data.size, nextEnabled.size)

    const swrHistory = []
    const unsub = nm.BriefDataResource.subscribe(3, () => {
      const s = nm.BriefDataResource.getSnapshot(3)
      swrHistory.push({ status: s.status, isStale: s.isStale, isFetching: s.isFetching, schemaVersion: s.data?.getSchemaVersion() ?? null })
    })
    const load3P = nm.BriefDataResource.load(3)
    await flushMicrotasks()
    env.fireTimersByDelay(12)
    await flushMicrotasks()
    assert.ok(swrHistory.some(h => h.status === 'ready' && h.isStale && h.isFetching && h.schemaVersion === 0))

    const sentBatch = env.decodeSent().filter(f => f.name === 'MsgNormalMapGetBriefDataArray').at(-1)
    assert.deepEqual(Array.from(sentBatch.c.getNormalMapIdArray()), [3])
    env.respond(sentBatch.requestId, {
      MsgNormalMapGetBriefDataArray: {
        s: { encodedBriefDataArray: [env.makeBriefProto({ id: 3, dataVersion: 9, schemaVersion: 1 }).encode()] },
      },
    })
    const upgraded3 = await load3P
    assert.equal(upgraded3.getSchemaVersion(), 1)
    assert.equal(env.briefStore.map.get(3).getSchemaVersion(), 1)
    unsub()
  } finally {
    env.cleanup()
  }
})

test('BriefDataResource and ReplayInfoResource coalesce concurrent loads into 12ms fetchBatch and skip IDB writes for missing IDs', async () => {
  const env = await createEnv()
  const { internal } = env
  const nm = internal.NormalMap_Model_NormalMapModel
  const rw = internal.ReplayWar_Model_RwModel

  try {
    // Seed empty catalogs + versions
    await nm.updateOnMsgNormalMapGetAllEnabledBriefDataVersions(env.NormalMapAllVersionsRes.fromJson({ infoArray: [] }))
    await rw.updateOnMsgReplayGetAllInfoVersions(env.ReplayAllVersionsRes.fromJson({ infoArray: [] }))
    for (const id of [101, 102, 103]) {
      await nm.updateOnMsgNormalMapGetBriefDataVersion({ getNormalMapId: () => id, getDataVersion: () => 1, getIsEnabled: () => true })
      await rw.updateOnMsgReplayGetInfoVersion({ getReplayId: () => id, getInfoVersion: () => 1 })
    }
    env.briefStore.writes.length = 0
    env.replayStore.writes.length = 0

    const mapPs = [101, 102, 103].map(id => nm.BriefDataResource.load(id))
    const replayPs = [101, 102, 103].map(id => rw.ReplayInfoResource.load(id))
    await flushMicrotasks()
    assert.equal(env.decodeSent().filter(f => f.name === 'MsgNormalMapGetBriefDataArray').length, 0)
    assert.equal(env.decodeSent().filter(f => f.name === 'MsgReplayGetReplayInfoArray').length, 0)

    assert.equal(env.fireTimersByDelay(12), 2)
    await flushMicrotasks()

    const mapReq = env.decodeSent().filter(f => f.name === 'MsgNormalMapGetBriefDataArray')
    const replayReq = env.decodeSent().filter(f => f.name === 'MsgReplayGetReplayInfoArray')
    assert.equal(mapReq.length, 1)
    assert.equal(replayReq.length, 1)
    assert.deepEqual(Array.from(mapReq[0].c.getNormalMapIdArray()), [101, 102, 103])
    assert.deepEqual(Array.from(replayReq[0].c.getReplayIdArray()), [101, 102, 103])

    // Both batches omit 102 (missing ID) -> resolves null with zero IDB write for 102
    env.respond(mapReq[0].requestId, {
      MsgNormalMapGetBriefDataArray: {
        s: { encodedBriefDataArray: [env.makeBriefProto({ id: 101 }).encode(), env.makeBriefProto({ id: 103 }).encode()] },
      },
    })
    env.respond(replayReq[0].requestId, {
      MsgReplayGetReplayInfoArray: {
        s: { encodedReplayInfoArray: [env.makeReplayProto({ id: 101 }).encode(), env.makeReplayProto({ id: 103 }).encode()] },
      },
    })

    const mapResults = await Promise.all(mapPs)
    const replayResults = await Promise.all(replayPs)
    await flushMicrotasks()

    assert.equal(mapResults[0].getNormalMapExtraData().getNormalMapId(), 101)
    assert.equal(mapResults[1], null)
    assert.equal(mapResults[2].getNormalMapExtraData().getNormalMapId(), 103)
    assert.equal(replayResults[0].getReplayId(), 101)
    assert.equal(replayResults[1], null)
    assert.equal(replayResults[2].getReplayId(), 103)

    assert.deepEqual(env.briefStore.writes.map(([k]) => k).sort(), [101, 103])
    assert.deepEqual(env.replayStore.writes.map(([k]) => k).sort(), [101, 103])
  } finally {
    env.cleanup()
  }
})

test('Registry stays at 84 entries, progress stores follow public logout/reset lifecycle, ranked helpers avoid getRawData, and panels contain zero list-level getRawData', async () => {
  const env = await createEnv()
  const { internal } = env
  const nm = internal.NormalMap_Model_NormalMapModel
  const rw = internal.ReplayWar_Model_RwModel

  try {
    assert.equal(internal.AppSessions_DomainReadModelRegistry.getRegisteredEntries().length, 84)

    await env.briefStore.setData(1, env.makeBriefProto({ id: 1, dataVersion: 1, schemaVersion: 1, designerName: 'Alice', hasFog: false, canMrw: true }))
    await env.briefStore.setData(2, env.makeBriefProto({ id: 2, dataVersion: 1, schemaVersion: 1, designerName: 'Bob', hasFog: true, canMrw: true }))
    await env.briefStore.setData(3, env.makeBriefProto({ id: 3, dataVersion: 1, schemaVersion: 1, designerName: 'Eve', hasFog: false, canMrw: false }))
    await nm.updateOnMsgNormalMapGetAllEnabledBriefDataVersions(
      env.NormalMapAllVersionsRes.fromJson({
        infoArray: [
          { normalMapId: 1, dataVersion: 1 },
          { normalMapId: 2, dataVersion: 1 },
          { normalMapId: 3, dataVersion: 1 },
        ],
      }),
    )
    await rw.updateOnMsgReplayGetAllInfoVersions(env.ReplayAllVersionsRes.fromJson({ infoArray: [] }))

    assert.deepEqual([...(await nm.getNormalMapIdArrayForRankedMatch(false))].sort(), [1])
    assert.deepEqual([...(await nm.getNormalMapIdArrayForRankedMatch(true))].sort(), [2])
    assert.equal(await nm.getDesignerName(1), 'Alice')
    assert.equal(env.decodeSent().filter(f => f.name === 'MsgMapGetRawData').length, 0)

    // Logout preserves public progress snapshots
    internal.AppSessions_DomainReadModelRegistry.handleUserLogout()
    assert.equal(nm.CatalogSyncProgressStore.getSnapshot().status, 'ready')
    assert.equal(rw.CatalogSyncProgressStore.getSnapshot().status, 'ready')

    // resetAllForTest resets both progress stores to idle initial state
    internal.AppSessions_DomainReadModelRegistry.resetAllForTest()
    assert.deepEqual({ ...nm.CatalogSyncProgressStore.getSnapshot() }, {
      status: 'idle',
      totalCount: 0,
      completedCount: 0,
      currentBatch: 0,
      totalBatches: 0,
      retryCount: 0,
      lastErrorCode: null,
      generation: 0,
    })
    assert.deepEqual({ ...rw.CatalogSyncProgressStore.getSnapshot() }, {
      status: 'idle',
      totalCount: 0,
      completedCount: 0,
      currentBatch: 0,
      totalBatches: 0,
      retryCount: 0,
      lastErrorCode: null,
      generation: 0,
    })

    // Static guards on the 5 eliminated list-level getRawData() sites
    const nmSrc = readFileSync(path.join(srcDir, 'normalMap/model/NormalMapModel.ts'), 'utf8')
    const rankedFnStart = nmSrc.indexOf('export async function getNormalMapIdArrayForRankedMatch(')
    const rankedFnBody = nmSrc.slice(rankedFnStart, nmSrc.indexOf('\nexport ', rankedFnStart + 1))
    assert.doesNotMatch(rankedFnBody, /getRawData\(/)

    const designerFnStart = nmSrc.indexOf('export async function getDesignerName(')
    const designerFnBody = nmSrc.slice(designerFnStart, nmSrc.indexOf('\nexport ', designerFnStart + 1))
    assert.doesNotMatch(designerFnBody, /getRawData\(/)

    for (const rel of ['multiRankRoom/view/MrrPreviewMapListPanel.ts', 'multiMatchRoom/view/MmrPreviewMapListPanel.ts']) {
      const src = readFileSync(path.join(srcDir, rel), 'utf8')
      const fnStart = src.indexOf('private async _createDataForListMap(')
      const fnBody = src.slice(fnStart, src.indexOf('\n    private async _createDataForCommonMapInfoPage(', fnStart))
      assert.doesNotMatch(fnBody, /getRawData\(/, `${rel} _createDataForListMap must not call getRawData`)
    }

    const spmSrc = readFileSync(path.join(srcDir, 'singlePlayerMode/view/SpmMyWarRoomRecordPanel.ts'), 'utf8')
    assert.doesNotMatch(spmSrc, /getRawData\(/, 'SpmMyWarRoomRecordPanel must not call getRawData')

    const statSrc = readFileSync(path.join(srcDir, 'common/view/CommonMapWarStatisticsPanel.ts'), 'utf8')
    assert.doesNotMatch(statSrc, /getRawData\(/, 'CommonMapWarStatisticsPanel must not call getRawData')
  } finally {
    env.cleanup()
  }
})

test('Empty catalog array responses skip setDataBatch and batch persistence errors still hydrate memory synchronously', async () => {
  const env = await createEnv()
  const { internal } = env
  const nm = internal.NormalMap_Model_NormalMapModel
  const rw = internal.ReplayWar_Model_RwModel

  try {
    // Empty chunk sync responses trigger 0 setDataBatch and 0 setData calls
    const mapEmptyRes = await nm.updateOnMsgNormalMapGetAllEnabledBriefDataVersions(
      env.NormalMapAllVersionsRes.fromJson({ infoArray: [] }),
    )
    const replayEmptyRes = await rw.updateOnMsgReplayGetAllInfoVersions(
      env.ReplayAllVersionsRes.fromJson({ infoArray: [] }),
    )
    assert.equal(mapEmptyRes.ok, true)
    assert.equal(replayEmptyRes.ok, true)

    await nm.updateOnMsgNormalMapGetBriefDataArray({ getEncodedBriefDataArray: () => [] })
    await rw.updateOnMsgReplayGetReplayInfoArray({ getEncodedReplayInfoArray: () => [] })
    assert.equal(env.briefStore.batchWrites.length, 0)
    assert.equal(env.briefStore.singleWrites.length, 0)
    assert.equal(env.replayStore.batchWrites.length, 0)
    assert.equal(env.replayStore.singleWrites.length, 0)

    // Chunk sync batch response returning empty encoded array also triggers 0 setDataBatch calls
    const mapSyncP = nm.updateOnMsgNormalMapGetAllEnabledBriefDataVersions(
      env.NormalMapAllVersionsRes.fromJson({ infoArray: [{ normalMapId: 901, dataVersion: 1 }] }),
    )
    const replaySyncP = rw.updateOnMsgReplayGetAllInfoVersions(
      env.ReplayAllVersionsRes.fromJson({ infoArray: [{ replayId: 902, infoVersion: 1 }] }),
    )
    await flushMicrotasks()
    const mapReq = env.decodeSent().filter(f => f.name === 'MsgNormalMapGetBriefDataArray').at(-1)
    const replayReq = env.decodeSent().filter(f => f.name === 'MsgReplayGetReplayInfoArray').at(-1)
    env.respond(mapReq.requestId, { MsgNormalMapGetBriefDataArray: { s: { encodedBriefDataArray: [] } } })
    env.respond(replayReq.requestId, { MsgReplayGetReplayInfoArray: { s: { encodedReplayInfoArray: [] } } })
    assert.equal((await mapSyncP).ok, true)
    assert.equal((await replaySyncP).ok, true)
    assert.equal(env.briefStore.batchWrites.length, 0)
    assert.equal(env.briefStore.singleWrites.length, 0)
    assert.equal(env.replayStore.batchWrites.length, 0)
    assert.equal(env.replayStore.singleWrites.length, 0)

    // Unexpected setDataBatch rejection resolves cleanly and still hydrates memory synchronously
    const origBriefBatch = internal.LocalData_Storage.StoreNormalMapBriefData.setDataBatch
    const origReplayBatch = internal.LocalData_Storage.StoreMpmFullReplayInfo.setDataBatch
    internal.LocalData_Storage.StoreNormalMapBriefData.setDataBatch = async () => {
      throw new Error('brief batch persist failed')
    }
    internal.LocalData_Storage.StoreMpmFullReplayInfo.setDataBatch = async () => {
      throw new Error('replay batch persist failed')
    }
    try {
      const mapPersistP = nm.updateOnMsgNormalMapGetBriefDataArray({
        getEncodedBriefDataArray: () => [env.makeBriefProto({ id: 903, dataVersion: 2 }).encode()],
      })
      assert.equal(nm.BriefDataResource.getSnapshot(903).status, 'ready')
      assert.equal(nm.BriefDataResource.getSnapshot(903).data.getDataVersion(), 2)
      await mapPersistP

      const replayPersistP = rw.updateOnMsgReplayGetReplayInfoArray({
        getEncodedReplayInfoArray: () => [env.makeReplayProto({ id: 904, infoVersion: 3 }).encode()],
      })
      assert.equal(rw.ReplayInfoResource.getSnapshot(904).status, 'ready')
      assert.equal(rw.ReplayInfoResource.getSnapshot(904).data.getInfoVersion(), 3)
      await replayPersistP
    } finally {
      internal.LocalData_Storage.StoreNormalMapBriefData.setDataBatch = origBriefBatch
      internal.LocalData_Storage.StoreMpmFullReplayInfo.setDataBatch = origReplayBatch
    }
  } finally {
    env.cleanup()
  }
})
