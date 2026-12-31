import assert from 'node:assert/strict'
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

function createMemoryLocalStorage() {
  const data = new Map()
  return {
    data,
    getItem(key) {
      return data.has(key) ? data.get(key) : null
    },
    setItem(key, value) {
      data.set(key, String(value))
    },
    removeItem(key) {
      data.delete(key)
    },
  }
}

function createMemoryStore2() {
  const map = new Map()
  const writes = []
  const singleWrites = []
  const batchWrites = []
  const keyOf = (k1, k2) => `${k1}:${k2}`

  return {
    map,
    writes,
    singleWrites,
    batchWrites,
    clearCounters() {
      writes.length = 0
      singleWrites.length = 0
      batchWrites.length = 0
    },
    clearAll() {
      map.clear()
      this.clearCounters()
    },
    async getData(k1, k2) {
      await Promise.resolve()
      return map.get(keyOf(k1, k2)) ?? null
    },
    async setData(k1, k2, value) {
      singleWrites.push([k1, k2, value])
      writes.push([k1, k2, value])
      const key = keyOf(k1, k2)
      if (value == null) map.delete(key)
      else map.set(key, value)
    },
    async setDataBatch(entries) {
      batchWrites.push(entries.map(([k1, k2, value]) => [k1, k2, value]))
      for (const [k1, k2, value] of entries) {
        writes.push([k1, k2, value])
        const key = keyOf(k1, k2)
        if (value == null) map.delete(key)
        else map.set(key, value)
      }
    },
    async getAllDataDictForKey1(k1) {
      await Promise.resolve()
      const prefix = `${k1}:`
      const out = new Map()
      for (const [key, value] of map) {
        if (key.startsWith(prefix)) {
          out.set(Number(key.slice(prefix.length)), value)
        }
      }
      return out
    },
  }
}

async function flushMicrotasks(count = 64) {
  for (let i = 0; i < count; ++i) {
    await Promise.resolve()
  }
}

function hookStore2(store, mem) {
  const saved = {
    getData: store.getData,
    setData: store.setData,
    setDataBatch: store.setDataBatch,
    getAllDataDictForKey1: store.getAllDataDictForKey1,
  }
  store.getData = mem.getData.bind(mem)
  store.setData = mem.setData.bind(mem)
  store.setDataBatch = mem.setDataBatch.bind(mem)
  store.getAllDataDictForKey1 = mem.getAllDataDictForKey1.bind(mem)
  return () => {
    store.getData = saved.getData
    store.setData = saved.setData
    store.setDataBatch = saved.setDataBatch
    store.getAllDataDictForKey1 = saved.getAllDataDictForKey1
  }
}

function assertReadOnlyProgressStore(store, label) {
  assert.equal(Object.isFrozen(store), true, `${label} must be frozen`)
  assert.equal(typeof store.getSnapshot, 'function', `${label} missing getSnapshot`)
  assert.equal(typeof store.subscribe, 'function', `${label} missing subscribe`)
  for (const forbidden of ['setState', 'update', 'reset', 'abort']) {
    assert.equal(forbidden in store, false, `${label} must not expose ${forbidden}`)
  }
}

async function createEnv() {
  const sockets = []
  const timers = new Map()
  let nextTimerId = 1
  const localStorage = createMemoryLocalStorage()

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
    localStorage,
    window: { URL, Number, GAME_VERSION: 'Test', localStorage },
    document: {
      title: '',
      createElement(tag) {
        if (!['video', 'source'].includes(tag)) {
          throw new Error(`Unexpected DOM initialization: ${tag}`)
        }
        return {
          setAttribute() {},
          appendChild() {},
          addEventListener() {},
        }
      },
    },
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
  const { S: UserLoginResponse } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgUserLogin', 'S.ts'))
  const { MapEditorData } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Map', 'MapEditorData.ts'))
  const { MapRawData } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Map', 'MapRawData.ts'))
  const { S: MeAllTimestampsRes } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgMeGetAllMapDataTimestamps', 'S.ts'))
  const { S: SpmAllTimestampsRes } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgSpmGetAllWarSaveSlotTimestamps', 'S.ts'))
  const { SpmWarSaveSlotExtraData } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'SinglePlayerMode', 'SpmWarSaveSlotExtraData.ts'))
  const { SpmWarSaveSlotFullData } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'SinglePlayerMode', 'SpmWarSaveSlotFullData.ts'))
  const { SerialWar } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'WarSerialization', 'SerialWar.ts'))
  const { S: CampaignAllTimestampsRes } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgCampaignGetAllMapTimestampArray', 'S.ts'))
  const { S: RlwAllTimestampsRes } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgRlwGetAllMapTimestampArray', 'S.ts'))

  internal.Networks_Manager.init()
  const ws = sockets.at(-1)
  ws.readyState = MockWebSocket.OPEN
  ws.emit('open')

  const meStore = createMemoryStore2()
  const spmStore = createMemoryStore2()
  const campaignStore = createMemoryStore2()
  const rlwStore = createMemoryStore2()

  const restoreStores = [
    hookStore2(internal.LocalData_Storage.StoreMeFullData, meStore),
    hookStore2(internal.LocalData_Storage.StoreSpmWarSaveSlotFullData, spmStore),
    hookStore2(internal.LocalData_Storage.StoreCampaignMapRawData, campaignStore),
    hookStore2(internal.LocalData_Storage.StoreRlwMapRawData, rlwStore),
  ]

  function loginUser(userId) {
    internal.Users_Model.updateOnMsgUserLogin(UserLoginResponse.fromJson({
      userSelfInfo: {
        userId,
        nickname: `Tester${userId}`,
      },
    }))
    ws.sent.length = 0
  }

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

  function makeMeProto({ slotIndex, dataTimestamp = 100, comment = `slot-${slotIndex}` }) {
    return MapEditorData.fromJson({
      slotIndex,
      dataTimestamp,
      reviewStatus: 0,
      reviewComment: comment,
      encodedMapRawData: MapRawData.fromJson({
        mapWidth: 10,
        mapHeight: 10,
        modifiedTime: dataTimestamp,
      }).encode(),
    })
  }

  function makeSpmSlotProto({ slotIndex, timestamp = 100, warId = slotIndex + 1000, corrupt = false }) {
    return SpmWarSaveSlotFullData.fromJson({
      slotIndex,
      encodedExtraData: SpmWarSaveSlotExtraData.fromJson({
        timestamp,
        slotComment: `spm-${slotIndex}`,
      }).encode(),
      compressedWarData: corrupt
        ? new Uint8Array([0xff, 0x00, 0xab])
        : internal.Helpers_Gzip.compress(SerialWar.fromJson({ warId }).encode()),
    })
  }

  function makeCampaignMapRawProto({ campaignId, campaignMapId, modifiedTime = 100 }) {
    return MapRawData.fromJson({
      mapWidth: 10,
      mapHeight: 10,
      modifiedTime,
      campaignMapData: {
        campaignId,
        campaignMapId,
      },
    })
  }

  function makeRlwMapRawProto({ rlwCampaignId, levelId, modifiedTime = 100 }) {
    return MapRawData.fromJson({
      mapWidth: 10,
      mapHeight: 10,
      modifiedTime,
      rogueLikeMapData: {
        rlwCampaignId,
        levelId,
        difficultyRuleArray: [],
      },
    })
  }

  return {
    internal,
    ws,
    timers,
    localStorage,
    meStore,
    spmStore,
    campaignStore,
    rlwStore,
    MeAllTimestampsRes,
    SpmAllTimestampsRes,
    CampaignAllTimestampsRes,
    RlwAllTimestampsRes,
    loginUser,
    decodeSent,
    respond,
    fireTimersByDelay,
    makeMeProto,
    makeSpmSlotProto,
    makeCampaignMapRawProto,
    makeRlwMapRawProto,
    cleanup() {
      for (const restore of restoreStores) restore()
      timers.clear()
      internal.AppSessions_AppCore.resetForTest()
    },
  }
}

test('MeModel: 25-slot serial chunk sync [10, 10, 5], orphan cleanup, 12-slot fetchBatch [10, 2] + onDataFetched, and cross-account isolation', async () => {
  const env = await createEnv()
  const { internal } = env
  const me = internal.MapEditor_Models_MeModel
  const proxyEvents = []
  const unsubs = [
    internal.Notifications_Dispatcher.addEventListener('MsgMeGetMapDataArray', () => proxyEvents.push('me')),
  ]

  try {
    assertReadOnlyProgressStore(me.SlotSyncProgressStore, 'MeModel.SlotSyncProgressStore')
    const progressLog = []
    unsubs.push(me.SlotSyncProgressStore.subscribe(s => {
      progressLog.push([s.status, s.completedCount, s.currentBatch, s.totalBatches])
    }))

    env.loginUser(101)

    // 1. 25-slot serial cold sync [10, 10, 5] with 3 setDataBatch calls
    const slotIds = Array.from({ length: 25 }, (_, i) => i)
    const syncP = me.updateOnMsgMeGetAllMapDataTimestamps(
      env.MeAllTimestampsRes.fromJson({
        infoArray: slotIds.map(slotIndex => ({ slotIndex, dataTimestamp: 100 })),
      }),
    )
    await flushMicrotasks()

    let sent = env.decodeSent().filter(f => f.name === 'MsgMeGetMapDataArray')
    assert.equal(sent.length, 1, 'batch 1 must be dispatched strictly serially')
    assert.deepEqual(Array.from(sent[0].c.getSlotIndexArray()), slotIds.slice(0, 10))
    assert.equal(me.SlotSyncProgressStore.getSnapshot().status, 'syncing')
    assert.equal(me.SlotSyncProgressStore.getSnapshot().totalCount, 25)
    assert.equal(me.SlotSyncProgressStore.getSnapshot().totalBatches, 3)

    env.respond(sent[0].requestId, {
      MsgMeGetMapDataArray: {
        s: { dataArray: slotIds.slice(0, 10).map(slotIndex => env.makeMeProto({ slotIndex }).toJson()) },
      },
    })
    await flushMicrotasks()

    assert.equal(env.meStore.batchWrites.length, 1)
    assert.equal(env.meStore.batchWrites[0].length, 10)
    assert.equal(env.meStore.singleWrites.length, 0)
    sent = env.decodeSent().filter(f => f.name === 'MsgMeGetMapDataArray')
    assert.equal(sent.length, 2)
    assert.deepEqual(Array.from(sent[1].c.getSlotIndexArray()), slotIds.slice(10, 20))

    env.respond(sent[1].requestId, {
      MsgMeGetMapDataArray: {
        s: { dataArray: slotIds.slice(10, 20).map(slotIndex => env.makeMeProto({ slotIndex }).toJson()) },
      },
    })
    await flushMicrotasks()

    assert.equal(env.meStore.batchWrites.length, 2)
    assert.equal(env.meStore.batchWrites[1].length, 10)
    sent = env.decodeSent().filter(f => f.name === 'MsgMeGetMapDataArray')
    assert.equal(sent.length, 3)
    assert.deepEqual(Array.from(sent[2].c.getSlotIndexArray()), slotIds.slice(20, 25))

    env.respond(sent[2].requestId, {
      MsgMeGetMapDataArray: {
        s: { dataArray: slotIds.slice(20, 25).map(slotIndex => env.makeMeProto({ slotIndex }).toJson()) },
      },
    })
    assert.equal((await syncP).ok, true)
    assert.equal(env.meStore.batchWrites.length, 3)
    assert.deepEqual(env.meStore.batchWrites.map(b => b.length), [10, 10, 5])
    assert.equal(env.meStore.singleWrites.length, 0)
    assert.equal(me.AllDataTimestampsResource.getSnapshot(null).data.size, 25)
    assert.deepEqual(progressLog, [
      ['syncing', 0, 0, 3],
      ['syncing', 10, 1, 3],
      ['syncing', 20, 2, 3],
      ['ready', 25, 3, 3],
    ])

    // 2. Orphan cleanup removes slots 1..24 in a single setDataBatch while keeping slot 0
    env.meStore.clearCounters()
    env.ws.sent.length = 0
    const orphanRes = await me.updateOnMsgMeGetAllMapDataTimestamps(
      env.MeAllTimestampsRes.fromJson({
        infoArray: [{ slotIndex: 0, dataTimestamp: 100 }],
      }),
    )
    assert.equal(orphanRes.ok, true)
    assert.equal(env.decodeSent().filter(f => f.name === 'MsgMeGetMapDataArray').length, 0)
    assert.equal(env.meStore.batchWrites.length, 1)
    assert.equal(env.meStore.batchWrites[0].length, 24)
    assert.equal(env.meStore.batchWrites[0].every(([u, , v]) => u === 101 && v === null), true)
    assert.equal(env.meStore.map.has('101:0'), true)
    assert.equal(env.meStore.map.has('101:1'), false)
    assert.equal(env.meStore.map.has('101:24'), false)
    assert.notEqual(me.MapEditorDataResource.getSnapshot(0).data, null)
    assert.equal(me.MapEditorDataResource.getSnapshot(1).data, null)
    assert.equal(me.MapEditorDataResource.getSnapshot(24).data, null)

    // 3. Concurrent 12-slot MapEditorDataResource.load() coalesces into fetchBatch [10, 2] + onDataFetched
    internal.AppSessions_DomainReadModelRegistry.handleUserLogout()
    assert.equal(me.SlotSyncProgressStore.getSnapshot().status, 'idle')
    env.loginUser(101)
    env.meStore.clearAll()

    const twelveIds = Array.from({ length: 12 }, (_, i) => i)
    const seedP = me.updateOnMsgMeGetAllMapDataTimestamps(
      env.MeAllTimestampsRes.fromJson({
        infoArray: twelveIds.map(slotIndex => ({ slotIndex, dataTimestamp: 200 })),
      }),
    )
    await flushMicrotasks()
    const seedReq1 = env.decodeSent().filter(f => f.name === 'MsgMeGetMapDataArray').at(-1)
    env.respond(seedReq1.requestId, { MsgMeGetMapDataArray: { s: { dataArray: [] } } })
    await flushMicrotasks()
    const seedReq2 = env.decodeSent().filter(f => f.name === 'MsgMeGetMapDataArray').at(-1)
    env.respond(seedReq2.requestId, { MsgMeGetMapDataArray: { s: { dataArray: [] } } })
    assert.equal((await seedP).ok, true)

    env.meStore.clearCounters()
    env.ws.sent.length = 0

    const loads = twelveIds.map(i => me.MapEditorDataResource.load(i))
    await flushMicrotasks()

    let batchReqs = env.decodeSent().filter(f => f.name === 'MsgMeGetMapDataArray')
    assert.equal(batchReqs.length, 1, 'first 10 keys must flush immediately at maxBatchSize=10')
    assert.deepEqual(Array.from(batchReqs[0].c.getSlotIndexArray()), twelveIds.slice(0, 10))
    assert.equal(env.fireTimersByDelay(12), 1)
    await flushMicrotasks()

    batchReqs = env.decodeSent().filter(f => f.name === 'MsgMeGetMapDataArray')
    assert.equal(batchReqs.length, 2)
    assert.deepEqual(Array.from(batchReqs[1].c.getSlotIndexArray()), [10, 11])
    assert.equal(env.decodeSent().filter(f => f.name === 'MsgMeGetMapData').length, 0)

    env.respond(batchReqs[0].requestId, {
      MsgMeGetMapDataArray: {
        s: { dataArray: twelveIds.slice(0, 10).map(slotIndex => env.makeMeProto({ slotIndex, dataTimestamp: 200 }).toJson()) },
      },
    })
    // Omit slot 11 to verify nullable onDataFetched writes [101, 11, null]
    env.respond(batchReqs[1].requestId, {
      MsgMeGetMapDataArray: {
        s: { dataArray: [env.makeMeProto({ slotIndex: 10, dataTimestamp: 200 }).toJson()] },
      },
    })

    const loadResults = await Promise.all(loads)
    await flushMicrotasks()
    for (let i = 0; i <= 10; ++i) {
      assert.equal(loadResults[i].slotIndex, i)
      assert.equal(env.meStore.map.has(`101:${i}`), true)
    }
    assert.equal(loadResults[11], null)
    assert.equal(env.meStore.map.has('101:11'), false)
    assert.equal(env.meStore.singleWrites.some(([u, s, v]) => u === 101 && s === 11 && v === null), true)

    // 4. Cross-account switch during pending RPC prevents polluting user 202 or user 101
    env.ws.sent.length = 0
    const crossAccountP = me.updateOnMsgMeGetAllMapDataTimestamps(
      env.MeAllTimestampsRes.fromJson({
        infoArray: [{ slotIndex: 30, dataTimestamp: 500 }],
      }),
    )
    await flushMicrotasks()
    const inFlightReq = env.decodeSent().filter(f => f.name === 'MsgMeGetMapDataArray').at(-1)
    assert.deepEqual(Array.from(inFlightReq.c.getSlotIndexArray()), [30])

    env.loginUser(202)
    env.respond(inFlightReq.requestId, {
      MsgMeGetMapDataArray: {
        s: { dataArray: [env.makeMeProto({ slotIndex: 30, dataTimestamp: 500 }).toJson()] },
      },
    })
    const crossRes = await crossAccountP
    assert.equal(crossRes.ok, false)
    assert.equal(crossRes.reason, 'disconnected')
    assert.equal(env.meStore.map.has('101:30'), false)
    assert.equal(env.meStore.map.has('202:30'), false)
    assert.equal(me.AllDataTimestampsResource.getSnapshot(null).data?.has(30) ?? false, false)

    internal.AppSessions_DomainReadModelRegistry.handleUserLogout()
    assert.equal(me.SlotSyncProgressStore.getSnapshot().status, 'idle')
    assert.deepEqual(proxyEvents, [])
  } finally {
    for (const u of unsubs) u()
    env.cleanup()
  }
})

test('SpmModel: 10-slot serial chunk sync [4, 4, 2], corrupt slot resilience, orphan + view transform cleanup, and 6-slot fetchBatch [4, 2]', async () => {
  const env = await createEnv()
  const { internal } = env
  const spm = internal.SinglePlayerMode_Model_SpmModel
  const transformIds = internal.Geometries_Constants.BoardViewTransformId
  const proxyEvents = []
  const unsubs = [
    internal.Notifications_Dispatcher.addEventListener('MsgSpmGetWarSaveSlotFullDataArray', () => proxyEvents.push('spm')),
  ]

  try {
    assertReadOnlyProgressStore(spm.SlotSyncProgressStore, 'SpmModel.SlotSyncProgressStore')
    env.loginUser(201)

    // 1. 10-slot serial cold sync [4, 4, 2] with corrupt slot 2 skipped safely
    const slotIds = Array.from({ length: 10 }, (_, i) => i)
    const syncP = spm.updateOnMsgSpmGetAllWarSaveSlotTimestamps(
      env.SpmAllTimestampsRes.fromJson({
        infoArray: slotIds.map(slotIndex => ({ slotIndex, timestamp: 100 })),
      }),
    )
    await flushMicrotasks()

    let sent = env.decodeSent().filter(f => f.name === 'MsgSpmGetWarSaveSlotFullDataArray')
    assert.equal(sent.length, 1)
    assert.deepEqual(Array.from(sent[0].c.getSlotIndexArray()), [0, 1, 2, 3])

    env.respond(sent[0].requestId, {
      MsgSpmGetWarSaveSlotFullDataArray: {
        s: {
          slotDataArray: [0, 1, 2, 3].map(slotIndex => env.makeSpmSlotProto({ slotIndex, corrupt: slotIndex === 2 }).toJson()),
        },
      },
    })
    await flushMicrotasks()

    assert.equal(env.spmStore.batchWrites.length, 1)
    assert.equal(env.spmStore.batchWrites[0].length, 3, 'corrupt slot 2 must be skipped without aborting batch 1')
    assert.equal(env.spmStore.singleWrites.length, 0)
    assert.equal(spm.WarSaveSlotFullDataResource.getSnapshot(0).hasData, true)
    assert.equal(spm.WarSaveSlotFullDataResource.getSnapshot(1).hasData, true)
    assert.equal(spm.WarSaveSlotFullDataResource.getSnapshot(2).hasData, false)
    assert.equal(spm.WarSaveSlotFullDataResource.getSnapshot(3).hasData, true)

    sent = env.decodeSent().filter(f => f.name === 'MsgSpmGetWarSaveSlotFullDataArray')
    assert.equal(sent.length, 2)
    assert.deepEqual(Array.from(sent[1].c.getSlotIndexArray()), [4, 5, 6, 7])

    env.respond(sent[1].requestId, {
      MsgSpmGetWarSaveSlotFullDataArray: {
        s: { slotDataArray: [4, 5, 6, 7].map(slotIndex => env.makeSpmSlotProto({ slotIndex }).toJson()) },
      },
    })
    await flushMicrotasks()

    sent = env.decodeSent().filter(f => f.name === 'MsgSpmGetWarSaveSlotFullDataArray')
    assert.equal(sent.length, 3)
    assert.deepEqual(Array.from(sent[2].c.getSlotIndexArray()), [8, 9])

    env.respond(sent[2].requestId, {
      MsgSpmGetWarSaveSlotFullDataArray: {
        s: { slotDataArray: [8, 9].map(slotIndex => env.makeSpmSlotProto({ slotIndex }).toJson()) },
      },
    })
    assert.equal((await syncP).ok, true)
    assert.equal(env.spmStore.batchWrites.length, 3)
    assert.deepEqual(env.spmStore.batchWrites.map(b => b.length), [3, 4, 2])
    assert.equal(env.spmStore.singleWrites.length, 0)
    assert.deepEqual({ ...spm.SlotSyncProgressStore.getSnapshot() }, {
      status: 'ready',
      totalCount: 10,
      completedCount: 10,
      currentBatch: 3,
      totalBatches: 3,
      retryCount: 0,
      lastErrorCode: null,
      generation: 1,
    })

    // 2. Orphan cleanup removes slots 1,3..9 in a single setDataBatch and clears orphan SpwBoardViewTransformId
    internal.LocalData_Storage.setSpwBoardViewTransformId(201, 0, transformIds.Rotate180)
    internal.LocalData_Storage.setSpwBoardViewTransformId(201, 7, transformIds.Rotate90)
    assert.equal(internal.LocalData_Storage.getSpwBoardViewTransformId(201, 0), transformIds.Rotate180)
    assert.equal(internal.LocalData_Storage.getSpwBoardViewTransformId(201, 7), transformIds.Rotate90)

    env.spmStore.clearCounters()
    env.ws.sent.length = 0
    const orphanRes = await spm.updateOnMsgSpmGetAllWarSaveSlotTimestamps(
      env.SpmAllTimestampsRes.fromJson({
        infoArray: [{ slotIndex: 0, timestamp: 100 }],
      }),
    )
    assert.equal(orphanRes.ok, true)
    assert.equal(env.decodeSent().filter(f => f.name === 'MsgSpmGetWarSaveSlotFullDataArray').length, 0)
    assert.equal(env.spmStore.batchWrites.length, 1)
    assert.deepEqual(
      Array.from(env.spmStore.batchWrites[0].map(([, slot]) => slot).sort((a, b) => a - b)),
      [1, 3, 4, 5, 6, 7, 8, 9],
    )
    assert.equal(env.spmStore.batchWrites[0].every(([u, , v]) => u === 201 && v === null), true)
    assert.equal(spm.WarSaveSlotFullDataResource.getSnapshot(7).data, null)
    assert.equal(internal.LocalData_Storage.getSpwBoardViewTransformId(201, 7), transformIds.Identity)
    assert.equal(internal.LocalData_Storage.getSpwBoardViewTransformId(201, 0), transformIds.Rotate180)

    // 3. Concurrent 6-slot WarSaveSlotFullDataResource.load() -> fetchBatch [4, 2] + missing slot clears transform
    internal.AppSessions_DomainReadModelRegistry.handleUserLogout()
    assert.equal(spm.SlotSyncProgressStore.getSnapshot().status, 'idle')
    env.loginUser(201)
    env.spmStore.clearAll()

    const sixIds = [0, 1, 2, 3, 4, 5]
    const seedP = spm.updateOnMsgSpmGetAllWarSaveSlotTimestamps(
      env.SpmAllTimestampsRes.fromJson({
        infoArray: sixIds.map(slotIndex => ({ slotIndex, timestamp: 300 })),
      }),
    )
    await flushMicrotasks()
    const seedReq1 = env.decodeSent().filter(f => f.name === 'MsgSpmGetWarSaveSlotFullDataArray').at(-1)
    env.respond(seedReq1.requestId, { MsgSpmGetWarSaveSlotFullDataArray: { s: { slotDataArray: [] } } })
    await flushMicrotasks()
    const seedReq2 = env.decodeSent().filter(f => f.name === 'MsgSpmGetWarSaveSlotFullDataArray').at(-1)
    env.respond(seedReq2.requestId, { MsgSpmGetWarSaveSlotFullDataArray: { s: { slotDataArray: [] } } })
    assert.equal((await seedP).ok, true)

    internal.LocalData_Storage.setSpwBoardViewTransformId(201, 5, transformIds.Rotate90)
    env.spmStore.clearCounters()
    env.ws.sent.length = 0

    const loads = sixIds.map(i => spm.WarSaveSlotFullDataResource.load(i))
    await flushMicrotasks()
    let batchReqs = env.decodeSent().filter(f => f.name === 'MsgSpmGetWarSaveSlotFullDataArray')
    assert.equal(batchReqs.length, 1)
    assert.deepEqual(Array.from(batchReqs[0].c.getSlotIndexArray()), [0, 1, 2, 3])
    assert.equal(env.fireTimersByDelay(12), 1)
    await flushMicrotasks()

    batchReqs = env.decodeSent().filter(f => f.name === 'MsgSpmGetWarSaveSlotFullDataArray')
    assert.equal(batchReqs.length, 2)
    assert.deepEqual(Array.from(batchReqs[1].c.getSlotIndexArray()), [4, 5])
    assert.equal(env.decodeSent().filter(f => f.name === 'MsgSpmGetWarSaveSlotFullData').length, 0)

    env.respond(batchReqs[0].requestId, {
      MsgSpmGetWarSaveSlotFullDataArray: {
        s: { slotDataArray: [0, 1, 2, 3].map(slotIndex => env.makeSpmSlotProto({ slotIndex, timestamp: 300 }).toJson()) },
      },
    })
    // Omit slot 5 to verify onDataFetched clears SpwBoardViewTransformId and stores null
    env.respond(batchReqs[1].requestId, {
      MsgSpmGetWarSaveSlotFullDataArray: {
        s: { slotDataArray: [env.makeSpmSlotProto({ slotIndex: 4, timestamp: 300 }).toJson()] },
      },
    })

    const results = await Promise.all(loads)
    await flushMicrotasks()
    for (let i = 0; i <= 4; ++i) {
      assert.equal(results[i].slotIndex, i)
      assert.equal(env.spmStore.map.has(`201:${i}`), true)
    }
    assert.equal(results[5], null)
    assert.equal(env.spmStore.map.has('201:5'), false)
    assert.equal(internal.LocalData_Storage.getSpwBoardViewTransformId(201, 5), transformIds.Identity)

    internal.AppSessions_DomainReadModelRegistry.handleUserLogout()
    assert.equal(spm.SlotSyncProgressStore.getSnapshot().status, 'idle')
    assert.deepEqual(proxyEvents, [])
  } finally {
    for (const u of unsubs) u()
    env.cleanup()
  }
})

test('Campaigns_Mains_Provider: 25-map sync [10, 10, 5], dual-campaign isolation, orphan cleanup, grouped fetchBatch, and 0001 backoff', async () => {
  const env = await createEnv()
  const { internal } = env
  const campaigns = internal.Campaigns_Mains_Provider
  const err0001 = internal.Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0001
  const proxyEvents = []
  const unsubs = [
    internal.Notifications_Dispatcher.addEventListener('MsgCampaignGetMapRawDataArray', () => proxyEvents.push('campaign')),
  ]

  try {
    assertReadOnlyProgressStore(campaigns.MapSyncProgressStore, 'Campaigns_Mains_Provider.MapSyncProgressStore')

    // 1. 25-map cold sync [10, 10, 5] with 3 setDataBatch calls
    const mapIds = Array.from({ length: 25 }, (_, i) => i + 1)
    const syncP = campaigns.updateOnMsgCampaignGetAllMapTimestampArray(
      env.CampaignAllTimestampsRes.fromJson({
        campaignId: 1,
        infoArray: mapIds.map(campaignMapId => ({ campaignMapId, timestamp: 100 })),
      }),
    )
    await flushMicrotasks()

    let sent = env.decodeSent().filter(f => f.name === 'MsgCampaignGetMapRawDataArray')
    assert.equal(sent.length, 1)
    assert.equal(sent[0].c.getCampaignId(), 1)
    assert.deepEqual(Array.from(sent[0].c.getCampaignMapIdArray()), mapIds.slice(0, 10))
    assert.equal(campaigns.MapSyncProgressStore.getSnapshot(1).status, 'syncing')
    assert.equal(campaigns.MapSyncProgressStore.getSnapshot(1).totalBatches, 3)

    env.respond(sent[0].requestId, {
      MsgCampaignGetMapRawDataArray: {
        s: {
          campaignId: 1,
          mapRawDataArray: mapIds.slice(0, 10).map(campaignMapId => env.makeCampaignMapRawProto({ campaignId: 1, campaignMapId }).toJson()),
        },
      },
    })
    await flushMicrotasks()

    assert.equal(env.campaignStore.batchWrites.length, 1)
    assert.equal(env.campaignStore.batchWrites[0].length, 10)
    sent = env.decodeSent().filter(f => f.name === 'MsgCampaignGetMapRawDataArray')
    assert.equal(sent.length, 2)
    assert.deepEqual(Array.from(sent[1].c.getCampaignMapIdArray()), mapIds.slice(10, 20))

    env.respond(sent[1].requestId, {
      MsgCampaignGetMapRawDataArray: {
        s: {
          campaignId: 1,
          mapRawDataArray: mapIds.slice(10, 20).map(campaignMapId => env.makeCampaignMapRawProto({ campaignId: 1, campaignMapId }).toJson()),
        },
      },
    })
    await flushMicrotasks()

    assert.equal(env.campaignStore.batchWrites.length, 2)
    assert.equal(env.campaignStore.batchWrites[1].length, 10)
    sent = env.decodeSent().filter(f => f.name === 'MsgCampaignGetMapRawDataArray')
    assert.equal(sent.length, 3)
    assert.deepEqual(Array.from(sent[2].c.getCampaignMapIdArray()), mapIds.slice(20, 25))

    env.respond(sent[2].requestId, {
      MsgCampaignGetMapRawDataArray: {
        s: {
          campaignId: 1,
          mapRawDataArray: mapIds.slice(20, 25).map(campaignMapId => env.makeCampaignMapRawProto({ campaignId: 1, campaignMapId }).toJson()),
        },
      },
    })
    assert.equal((await syncP).ok, true)
    assert.equal(env.campaignStore.batchWrites.length, 3)
    assert.deepEqual(env.campaignStore.batchWrites.map(b => b.length), [10, 10, 5])
    assert.equal(env.campaignStore.singleWrites.length, 0)
    assert.equal(campaigns.MapSyncProgressStore.getSnapshot(1).status, 'ready')
    assert.equal(campaigns.MapSyncProgressStore.getSnapshot(1).completedCount, 25)

    // 2. Dual-campaign concurrency & generation isolation (10 vs 20)
    env.ws.sent.length = 0
    const c10Ids = Array.from({ length: 12 }, (_, i) => i + 1)
    const c20Ids = [1, 2, 3, 4, 5]
    const c10OldP = campaigns.updateOnMsgCampaignGetAllMapTimestampArray(
      env.CampaignAllTimestampsRes.fromJson({
        campaignId: 10,
        infoArray: c10Ids.map(campaignMapId => ({ campaignMapId, timestamp: 1 })),
      }),
    )
    const c20P = campaigns.updateOnMsgCampaignGetAllMapTimestampArray(
      env.CampaignAllTimestampsRes.fromJson({
        campaignId: 20,
        infoArray: c20Ids.map(campaignMapId => ({ campaignMapId, timestamp: 1 })),
      }),
    )
    await flushMicrotasks()
    const dualReqs = env.decodeSent().filter(f => f.name === 'MsgCampaignGetMapRawDataArray')
    const c10OldReq = dualReqs.find(f => f.c.getCampaignId() === 10)
    const c20Req = dualReqs.find(f => f.c.getCampaignId() === 20)
    assert.ok(c10OldReq && c20Req)

    env.respond(c20Req.requestId, {
      MsgCampaignGetMapRawDataArray: {
        s: {
          campaignId: 20,
          mapRawDataArray: c20Ids.map(campaignMapId => env.makeCampaignMapRawProto({ campaignId: 20, campaignMapId, modifiedTime: 1 }).toJson()),
        },
      },
    })
    assert.equal((await c20P).ok, true)
    assert.equal(campaigns.MapSyncProgressStore.getSnapshot(20).status, 'ready')
    assert.equal(campaigns.MapSyncProgressStore.getSnapshot(10).status, 'syncing')

    // Supersede campaign 10 -> campaign 20 stays ready
    const c10NewP = campaigns.updateOnMsgCampaignGetAllMapTimestampArray(
      env.CampaignAllTimestampsRes.fromJson({
        campaignId: 10,
        infoArray: [{ campaignMapId: 99, timestamp: 2 }],
      }),
    )
    await flushMicrotasks()
    const c10NewReq = env.decodeSent().filter(f => f.name === 'MsgCampaignGetMapRawDataArray').at(-1)
    assert.equal(c10NewReq.c.getCampaignId(), 10)
    assert.deepEqual(Array.from(c10NewReq.c.getCampaignMapIdArray()), [99])

    env.respond(c10OldReq.requestId, {
      MsgCampaignGetMapRawDataArray: { s: { campaignId: 10, mapRawDataArray: [] } },
    })
    assert.equal((await c10OldP).ok, false)

    env.respond(c10NewReq.requestId, {
      MsgCampaignGetMapRawDataArray: {
        s: { campaignId: 10, mapRawDataArray: [env.makeCampaignMapRawProto({ campaignId: 10, campaignMapId: 99, modifiedTime: 2 }).toJson()] },
      },
    })
    assert.equal((await c10NewP).ok, true)
    assert.equal(campaigns.MapSyncProgressStore.getSnapshot(10).status, 'ready')
    assert.equal(campaigns.MapSyncProgressStore.getSnapshot(20).status, 'ready')

    // 3. Orphan cleanup on campaign 1 removes 98 and 99 in a single setDataBatch
    await env.campaignStore.setData(1, 98, env.makeCampaignMapRawProto({ campaignId: 1, campaignMapId: 98, modifiedTime: 5 }))
    await env.campaignStore.setData(1, 99, env.makeCampaignMapRawProto({ campaignId: 1, campaignMapId: 99, modifiedTime: 5 }))
    await campaigns.updateOnMsgCampaignGetMapRawData({
      getCampaignId: () => 1,
      getCampaignMapId: () => 98,
      getMapRawData: () => env.makeCampaignMapRawProto({ campaignId: 1, campaignMapId: 98, modifiedTime: 5 }),
    })
    await campaigns.updateOnMsgCampaignGetMapRawData({
      getCampaignId: () => 1,
      getCampaignMapId: () => 99,
      getMapRawData: () => env.makeCampaignMapRawProto({ campaignId: 1, campaignMapId: 99, modifiedTime: 5 }),
    })
    env.campaignStore.clearCounters()
    env.ws.sent.length = 0

    const orphanRes = await campaigns.updateOnMsgCampaignGetAllMapTimestampArray(
      env.CampaignAllTimestampsRes.fromJson({
        campaignId: 1,
        infoArray: [{ campaignMapId: 1, timestamp: 100 }],
      }),
    )
    assert.equal(orphanRes.ok, true)
    assert.equal(env.decodeSent().filter(f => f.name === 'MsgCampaignGetMapRawDataArray').length, 0)
    assert.equal(env.campaignStore.batchWrites.length, 1)
    assert.equal(env.campaignStore.batchWrites[0].length, 26)
    assert.equal(env.campaignStore.map.has('1:2'), false)
    assert.equal(env.campaignStore.map.has('1:25'), false)
    assert.equal(env.campaignStore.map.has('1:98'), false)
    assert.equal(env.campaignStore.map.has('1:99'), false)
    assert.equal(campaigns.CampaignMapRawDataResource.getSnapshot({ campaignId: 1, campaignMapId: 98 }).data, null)
    assert.equal(campaigns.CampaignMapRawDataResource.getSnapshot({ campaignId: 1, campaignMapId: 99 }).data, null)
    assert.equal(env.campaignStore.map.has('1:1'), true)

    // 4. Cross-campaign fetchBatch grouping (1:1, 1:2, 2:5) + onDataFetched skips null
    internal.AppSessions_DomainReadModelRegistry.resetAllForTest()
    env.campaignStore.clearAll()

    const seedC1 = campaigns.updateOnMsgCampaignGetAllMapTimestampArray(
      env.CampaignAllTimestampsRes.fromJson({
        campaignId: 1,
        infoArray: [
          { campaignMapId: 1, timestamp: 10 },
          { campaignMapId: 2, timestamp: 10 },
        ],
      }),
    )
    const seedC2 = campaigns.updateOnMsgCampaignGetAllMapTimestampArray(
      env.CampaignAllTimestampsRes.fromJson({
        campaignId: 2,
        infoArray: [{ campaignMapId: 5, timestamp: 10 }],
      }),
    )
    await flushMicrotasks()
    for (const req of env.decodeSent().filter(f => f.name === 'MsgCampaignGetMapRawDataArray')) {
      env.respond(req.requestId, {
        MsgCampaignGetMapRawDataArray: { s: { campaignId: req.c.getCampaignId(), mapRawDataArray: [] } },
      })
    }
    assert.equal((await seedC1).ok, true)
    assert.equal((await seedC2).ok, true)

    env.campaignStore.clearCounters()
    env.ws.sent.length = 0

    const loadPromises = [
      campaigns.CampaignMapRawDataResource.load({ campaignId: 1, campaignMapId: 1 }),
      campaigns.CampaignMapRawDataResource.load({ campaignId: 1, campaignMapId: 2 }),
      campaigns.CampaignMapRawDataResource.load({ campaignId: 2, campaignMapId: 5 }),
    ]
    await flushMicrotasks()
    assert.equal(env.decodeSent().filter(f => f.name === 'MsgCampaignGetMapRawDataArray').length, 0)
    assert.equal(env.fireTimersByDelay(12), 1)
    await flushMicrotasks()

    let groupedReqs = env.decodeSent().filter(f => f.name === 'MsgCampaignGetMapRawDataArray')
    assert.equal(groupedReqs.length, 1, 'fetchBatch groups and requests campaigns serially')
    assert.equal(groupedReqs[0].c.getCampaignId(), 1)
    assert.deepEqual(Array.from(groupedReqs[0].c.getCampaignMapIdArray()), [1, 2])

    // Omit (1, 2) to verify onDataFetched skips writing null
    env.respond(groupedReqs[0].requestId, {
      MsgCampaignGetMapRawDataArray: {
        s: {
          campaignId: 1,
          mapRawDataArray: [env.makeCampaignMapRawProto({ campaignId: 1, campaignMapId: 1, modifiedTime: 10 }).toJson()],
        },
      },
    })
    await flushMicrotasks()

    groupedReqs = env.decodeSent().filter(f => f.name === 'MsgCampaignGetMapRawDataArray')
    assert.equal(groupedReqs.length, 2)
    assert.equal(groupedReqs[1].c.getCampaignId(), 2)
    assert.deepEqual(Array.from(groupedReqs[1].c.getCampaignMapIdArray()), [5])

    env.respond(groupedReqs[1].requestId, {
      MsgCampaignGetMapRawDataArray: {
        s: {
          campaignId: 2,
          mapRawDataArray: [env.makeCampaignMapRawProto({ campaignId: 2, campaignMapId: 5, modifiedTime: 10 }).toJson()],
        },
      },
    })

    const [m11, m12, m25] = await Promise.all(loadPromises)
    await flushMicrotasks()
    assert.equal(m11.getCampaignMapData().getCampaignMapId(), 1)
    assert.equal(m12, null)
    assert.equal(m25.getCampaignMapData().getCampaignMapId(), 5)
    assert.equal(env.decodeSent().filter(f => f.name === 'MsgCampaignGetMapRawData').length, 0)
    assert.deepEqual(
      env.campaignStore.singleWrites.map(([cid, mid]) => [cid, mid]),
      [[1, 1], [2, 5]],
    )
    assert.equal(env.campaignStore.map.has('1:2'), false)

    // 5. 0001 backoff retry + public lifecycle
    env.ws.sent.length = 0
    const retryP = campaigns.updateOnMsgCampaignGetAllMapTimestampArray(
      env.CampaignAllTimestampsRes.fromJson({
        campaignId: 30,
        infoArray: [{ campaignMapId: 1, timestamp: 1 }],
      }),
    )
    await flushMicrotasks()
    const retryReq1 = env.decodeSent().filter(f => f.name === 'MsgCampaignGetMapRawDataArray').at(-1)
    env.respond(retryReq1.requestId, { MsgCommonError: { s: { errorCode: err0001 } } })
    await flushMicrotasks()
    assert.equal(campaigns.MapSyncProgressStore.getSnapshot(30).retryCount, 1)
    assert.equal(campaigns.MapSyncProgressStore.getSnapshot(30).lastErrorCode, err0001)
    assert.equal(env.fireTimersByDelay(1000), 1)
    await flushMicrotasks()
    const retryReq2 = env.decodeSent().filter(f => f.name === 'MsgCampaignGetMapRawDataArray').at(-1)
    env.respond(retryReq2.requestId, {
      MsgCampaignGetMapRawDataArray: {
        s: { campaignId: 30, mapRawDataArray: [env.makeCampaignMapRawProto({ campaignId: 30, campaignMapId: 1, modifiedTime: 1 }).toJson()] },
      },
    })
    assert.equal((await retryP).ok, true)
    assert.equal(campaigns.MapSyncProgressStore.getSnapshot(30).status, 'ready')

    internal.AppSessions_DomainReadModelRegistry.handleUserLogout()
    assert.equal(campaigns.MapSyncProgressStore.getSnapshot(30).status, 'ready')
    internal.AppSessions_DomainReadModelRegistry.resetAllForTest()
    assert.equal(campaigns.MapSyncProgressStore.getSnapshot(30).status, 'idle')
    assert.deepEqual(proxyEvents, [])
  } finally {
    for (const u of unsubs) u()
    env.cleanup()
  }
})

test('RogueLike_Mains_Provider: 25-level sync [10, 10, 5], dual-campaign isolation, orphan cleanup, grouped fetchBatch, 0001 backoff, and Registry=84', async () => {
  const env = await createEnv()
  const { internal } = env
  const rlw = internal.RogueLike_Mains_Provider
  const err0001 = internal.Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0001
  const proxyEvents = []
  const unsubs = [
    internal.Notifications_Dispatcher.addEventListener('MsgRlwGetMapRawDataArray', () => proxyEvents.push('rlw')),
  ]

  try {
    assert.equal(internal.AppSessions_DomainReadModelRegistry.getRegisteredEntries().length, 84)
    assertReadOnlyProgressStore(rlw.MapSyncProgressStore, 'RogueLike_Mains_Provider.MapSyncProgressStore')

    // 1. 25-level cold sync [10, 10, 5] with 3 setDataBatch calls
    const levelIds = Array.from({ length: 25 }, (_, i) => i + 1)
    const syncP = rlw.updateOnMsgRlwGetAllMapTimestampArray(
      env.RlwAllTimestampsRes.fromJson({
        rlwCampaignId: 1,
        infoArray: levelIds.map(levelId => ({ levelId, timestamp: 100 })),
      }),
    )
    await flushMicrotasks()

    let sent = env.decodeSent().filter(f => f.name === 'MsgRlwGetMapRawDataArray')
    assert.equal(sent.length, 1)
    assert.equal(sent[0].c.getRlwCampaignId(), 1)
    assert.deepEqual(Array.from(sent[0].c.getLevelIdArray()), levelIds.slice(0, 10))
    assert.equal(rlw.MapSyncProgressStore.getSnapshot(1).status, 'syncing')
    assert.equal(rlw.MapSyncProgressStore.getSnapshot(1).totalBatches, 3)

    env.respond(sent[0].requestId, {
      MsgRlwGetMapRawDataArray: {
        s: {
          rlwCampaignId: 1,
          mapRawDataArray: levelIds.slice(0, 10).map(levelId => env.makeRlwMapRawProto({ rlwCampaignId: 1, levelId }).toJson()),
        },
      },
    })
    await flushMicrotasks()

    assert.equal(env.rlwStore.batchWrites.length, 1)
    assert.equal(env.rlwStore.batchWrites[0].length, 10)
    sent = env.decodeSent().filter(f => f.name === 'MsgRlwGetMapRawDataArray')
    assert.equal(sent.length, 2)
    assert.deepEqual(Array.from(sent[1].c.getLevelIdArray()), levelIds.slice(10, 20))

    env.respond(sent[1].requestId, {
      MsgRlwGetMapRawDataArray: {
        s: {
          rlwCampaignId: 1,
          mapRawDataArray: levelIds.slice(10, 20).map(levelId => env.makeRlwMapRawProto({ rlwCampaignId: 1, levelId }).toJson()),
        },
      },
    })
    await flushMicrotasks()

    assert.equal(env.rlwStore.batchWrites.length, 2)
    assert.equal(env.rlwStore.batchWrites[1].length, 10)
    sent = env.decodeSent().filter(f => f.name === 'MsgRlwGetMapRawDataArray')
    assert.equal(sent.length, 3)
    assert.deepEqual(Array.from(sent[2].c.getLevelIdArray()), levelIds.slice(20, 25))

    env.respond(sent[2].requestId, {
      MsgRlwGetMapRawDataArray: {
        s: {
          rlwCampaignId: 1,
          mapRawDataArray: levelIds.slice(20, 25).map(levelId => env.makeRlwMapRawProto({ rlwCampaignId: 1, levelId }).toJson()),
        },
      },
    })
    assert.equal((await syncP).ok, true)
    assert.equal(env.rlwStore.batchWrites.length, 3)
    assert.deepEqual(env.rlwStore.batchWrites.map(b => b.length), [10, 10, 5])
    assert.equal(env.rlwStore.singleWrites.length, 0)
    assert.equal(rlw.MapSyncProgressStore.getSnapshot(1).status, 'ready')
    assert.equal(rlw.MapSyncProgressStore.getSnapshot(1).completedCount, 25)

    // 2. Dual-campaign concurrent sync isolation (30 vs 40)
    env.ws.sent.length = 0
    const r30OldP = rlw.updateOnMsgRlwGetAllMapTimestampArray(
      env.RlwAllTimestampsRes.fromJson({
        rlwCampaignId: 30,
        infoArray: Array.from({ length: 12 }, (_, i) => ({ levelId: i + 1, timestamp: 1 })),
      }),
    )
    const r40P = rlw.updateOnMsgRlwGetAllMapTimestampArray(
      env.RlwAllTimestampsRes.fromJson({
        rlwCampaignId: 40,
        infoArray: [1, 2, 3].map(levelId => ({ levelId, timestamp: 1 })),
      }),
    )
    await flushMicrotasks()
    const dualReqs = env.decodeSent().filter(f => f.name === 'MsgRlwGetMapRawDataArray')
    const r30OldReq = dualReqs.find(f => f.c.getRlwCampaignId() === 30)
    const r40Req = dualReqs.find(f => f.c.getRlwCampaignId() === 40)
    assert.ok(r30OldReq && r40Req)

    env.respond(r40Req.requestId, {
      MsgRlwGetMapRawDataArray: {
        s: {
          rlwCampaignId: 40,
          mapRawDataArray: [1, 2, 3].map(levelId => env.makeRlwMapRawProto({ rlwCampaignId: 40, levelId, modifiedTime: 1 }).toJson()),
        },
      },
    })
    assert.equal((await r40P).ok, true)
    assert.equal(rlw.MapSyncProgressStore.getSnapshot(40).status, 'ready')
    assert.equal(rlw.MapSyncProgressStore.getSnapshot(30).status, 'syncing')

    const r30NewP = rlw.updateOnMsgRlwGetAllMapTimestampArray(
      env.RlwAllTimestampsRes.fromJson({
        rlwCampaignId: 30,
        infoArray: [{ levelId: 77, timestamp: 2 }],
      }),
    )
    await flushMicrotasks()
    const r30NewReq = env.decodeSent().filter(f => f.name === 'MsgRlwGetMapRawDataArray').at(-1)
    env.respond(r30OldReq.requestId, {
      MsgRlwGetMapRawDataArray: { s: { rlwCampaignId: 30, mapRawDataArray: [] } },
    })
    assert.equal((await r30OldP).ok, false)

    env.respond(r30NewReq.requestId, {
      MsgRlwGetMapRawDataArray: {
        s: { rlwCampaignId: 30, mapRawDataArray: [env.makeRlwMapRawProto({ rlwCampaignId: 30, levelId: 77, modifiedTime: 2 }).toJson()] },
      },
    })
    assert.equal((await r30NewP).ok, true)
    assert.equal(rlw.MapSyncProgressStore.getSnapshot(30).status, 'ready')
    assert.equal(rlw.MapSyncProgressStore.getSnapshot(40).status, 'ready')

    // 3. Orphan level cleanup removes 98 and 99 in a single setDataBatch
    await env.rlwStore.setData(1, 98, env.makeRlwMapRawProto({ rlwCampaignId: 1, levelId: 98, modifiedTime: 5 }))
    await env.rlwStore.setData(1, 99, env.makeRlwMapRawProto({ rlwCampaignId: 1, levelId: 99, modifiedTime: 5 }))
    await rlw.updateOnMsgRlwGetMapRawData({
      getRlwCampaignId: () => 1,
      getLevelId: () => 98,
      getMapRawData: () => env.makeRlwMapRawProto({ rlwCampaignId: 1, levelId: 98, modifiedTime: 5 }),
    })
    await rlw.updateOnMsgRlwGetMapRawData({
      getRlwCampaignId: () => 1,
      getLevelId: () => 99,
      getMapRawData: () => env.makeRlwMapRawProto({ rlwCampaignId: 1, levelId: 99, modifiedTime: 5 }),
    })
    env.rlwStore.clearCounters()
    env.ws.sent.length = 0

    const orphanRes = await rlw.updateOnMsgRlwGetAllMapTimestampArray(
      env.RlwAllTimestampsRes.fromJson({
        rlwCampaignId: 1,
        infoArray: [{ levelId: 1, timestamp: 100 }],
      }),
    )
    assert.equal(orphanRes.ok, true)
    assert.equal(env.decodeSent().filter(f => f.name === 'MsgRlwGetMapRawDataArray').length, 0)
    assert.equal(env.rlwStore.batchWrites.length, 1)
    assert.equal(env.rlwStore.batchWrites[0].length, 26)
    assert.equal(env.rlwStore.map.has('1:2'), false)
    assert.equal(env.rlwStore.map.has('1:25'), false)
    assert.equal(env.rlwStore.map.has('1:98'), false)
    assert.equal(env.rlwStore.map.has('1:99'), false)
    assert.equal(rlw.LevelMapRawDataResource.getSnapshot({ rlwCampaignId: 1, levelId: 98 }).data, null)
    assert.equal(rlw.LevelMapRawDataResource.getSnapshot({ rlwCampaignId: 1, levelId: 99 }).data, null)
    assert.equal(env.rlwStore.map.has('1:1'), true)

    // 4. Cross-campaign fetchBatch grouping (1:1, 1:2, 2:5) + onDataFetched skips null
    internal.AppSessions_DomainReadModelRegistry.resetAllForTest()
    env.rlwStore.clearAll()

    const seedR1 = rlw.updateOnMsgRlwGetAllMapTimestampArray(
      env.RlwAllTimestampsRes.fromJson({
        rlwCampaignId: 1,
        infoArray: [
          { levelId: 1, timestamp: 10 },
          { levelId: 2, timestamp: 10 },
        ],
      }),
    )
    const seedR2 = rlw.updateOnMsgRlwGetAllMapTimestampArray(
      env.RlwAllTimestampsRes.fromJson({
        rlwCampaignId: 2,
        infoArray: [{ levelId: 5, timestamp: 10 }],
      }),
    )
    await flushMicrotasks()
    for (const req of env.decodeSent().filter(f => f.name === 'MsgRlwGetMapRawDataArray')) {
      env.respond(req.requestId, {
        MsgRlwGetMapRawDataArray: { s: { rlwCampaignId: req.c.getRlwCampaignId(), mapRawDataArray: [] } },
      })
    }
    assert.equal((await seedR1).ok, true)
    assert.equal((await seedR2).ok, true)

    env.rlwStore.clearCounters()
    env.ws.sent.length = 0

    const loadPromises = [
      rlw.LevelMapRawDataResource.load({ rlwCampaignId: 1, levelId: 1 }),
      rlw.LevelMapRawDataResource.load({ rlwCampaignId: 1, levelId: 2 }),
      rlw.LevelMapRawDataResource.load({ rlwCampaignId: 2, levelId: 5 }),
    ]
    await flushMicrotasks()
    assert.equal(env.decodeSent().filter(f => f.name === 'MsgRlwGetMapRawDataArray').length, 0)
    assert.equal(env.fireTimersByDelay(12), 1)
    await flushMicrotasks()

    let groupedReqs = env.decodeSent().filter(f => f.name === 'MsgRlwGetMapRawDataArray')
    assert.equal(groupedReqs.length, 1)
    assert.equal(groupedReqs[0].c.getRlwCampaignId(), 1)
    assert.deepEqual(Array.from(groupedReqs[0].c.getLevelIdArray()), [1, 2])

    env.respond(groupedReqs[0].requestId, {
      MsgRlwGetMapRawDataArray: {
        s: {
          rlwCampaignId: 1,
          mapRawDataArray: [env.makeRlwMapRawProto({ rlwCampaignId: 1, levelId: 1, modifiedTime: 10 }).toJson()],
        },
      },
    })
    await flushMicrotasks()

    groupedReqs = env.decodeSent().filter(f => f.name === 'MsgRlwGetMapRawDataArray')
    assert.equal(groupedReqs.length, 2)
    assert.equal(groupedReqs[1].c.getRlwCampaignId(), 2)
    assert.deepEqual(Array.from(groupedReqs[1].c.getLevelIdArray()), [5])

    env.respond(groupedReqs[1].requestId, {
      MsgRlwGetMapRawDataArray: {
        s: {
          rlwCampaignId: 2,
          mapRawDataArray: [env.makeRlwMapRawProto({ rlwCampaignId: 2, levelId: 5, modifiedTime: 10 }).toJson()],
        },
      },
    })

    const [l11, l12, l25] = await Promise.all(loadPromises)
    await flushMicrotasks()
    assert.equal(l11.getRogueLikeMapData().getLevelId(), 1)
    assert.equal(l12, null)
    assert.equal(l25.getRogueLikeMapData().getLevelId(), 5)
    assert.equal(env.decodeSent().filter(f => f.name === 'MsgRlwGetMapRawData').length, 0)
    assert.deepEqual(
      env.rlwStore.singleWrites.map(([cid, lid]) => [cid, lid]),
      [[1, 1], [2, 5]],
    )
    assert.equal(env.rlwStore.map.has('1:2'), false)

    // 5. 0001 exponential backoff (1000ms, 2000ms) + public lifecycle
    env.ws.sent.length = 0
    const retryP = rlw.updateOnMsgRlwGetAllMapTimestampArray(
      env.RlwAllTimestampsRes.fromJson({
        rlwCampaignId: 50,
        infoArray: [{ levelId: 1, timestamp: 1 }],
      }),
    )
    await flushMicrotasks()
    const retryReq1 = env.decodeSent().filter(f => f.name === 'MsgRlwGetMapRawDataArray').at(-1)
    env.respond(retryReq1.requestId, { MsgCommonError: { s: { errorCode: err0001 } } })
    await flushMicrotasks()
    assert.equal(rlw.MapSyncProgressStore.getSnapshot(50).retryCount, 1)
    assert.equal(rlw.MapSyncProgressStore.getSnapshot(50).lastErrorCode, err0001)
    assert.equal(env.fireTimersByDelay(1000), 1)
    await flushMicrotasks()

    const retryReq2 = env.decodeSent().filter(f => f.name === 'MsgRlwGetMapRawDataArray').at(-1)
    env.respond(retryReq2.requestId, { MsgCommonError: { s: { errorCode: err0001 } } })
    await flushMicrotasks()
    assert.equal(rlw.MapSyncProgressStore.getSnapshot(50).retryCount, 2)
    assert.equal(env.fireTimersByDelay(2000), 1)
    await flushMicrotasks()

    const retryReq3 = env.decodeSent().filter(f => f.name === 'MsgRlwGetMapRawDataArray').at(-1)
    env.respond(retryReq3.requestId, {
      MsgRlwGetMapRawDataArray: {
        s: { rlwCampaignId: 50, mapRawDataArray: [env.makeRlwMapRawProto({ rlwCampaignId: 50, levelId: 1, modifiedTime: 1 }).toJson()] },
      },
    })
    assert.equal((await retryP).ok, true)
    assert.equal(rlw.MapSyncProgressStore.getSnapshot(50).status, 'ready')

    internal.AppSessions_DomainReadModelRegistry.handleUserLogout()
    assert.equal(rlw.MapSyncProgressStore.getSnapshot(50).status, 'ready')
    internal.AppSessions_DomainReadModelRegistry.resetAllForTest()
    assert.equal(rlw.MapSyncProgressStore.getSnapshot(50).status, 'idle')
    assert.deepEqual(proxyEvents, [])
  } finally {
    for (const u of unsubs) u()
    env.cleanup()
  }
})
