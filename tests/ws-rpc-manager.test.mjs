import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

const desktopNavigator = {
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
  language: 'en-US',
  platform: 'Win32',
  maxTouchPoints: 0,
}

function createMockConsole() {
  const calls = { log: [], warn: [], error: [], info: [], debug: [], trace: [], assert: [] }
  return {
    calls,
    mockConsole: {
      trace: (...a) => calls.trace.push(a),
      debug: (...a) => calls.debug.push(a),
      log: (...a) => calls.log.push(a),
      info: (...a) => calls.info.push(a),
      warn: (...a) => calls.warn.push(a),
      error: (...a) => calls.error.push(a),
      assert: (...a) => calls.assert.push(a),
    },
  }
}

function createMockWebSocketClass(options = {}) {
  const instances = []
  class MockWebSocket {
    static CONNECTING = 0
    static OPEN = 1
    static CLOSING = 2
    static CLOSED = 3

    constructor(url, protocols) {
      this.url = url
      this.protocols = protocols
      this.protocol = options.protocol !== undefined
        ? options.protocol
        : (Array.isArray(protocols) ? (protocols[0] ?? '') : (protocols ?? ''))
      this.binaryType = ''
      this.readyState = MockWebSocket.CONNECTING
      this.sent = []
      this.closeCalls = 0
      this.listeners = new Map()
      instances.push(this)
    }
    addEventListener(type, listener) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set())
      this.listeners.get(type).add(listener)
    }
    removeEventListener(type, listener) {
      this.listeners.get(type)?.delete(listener)
    }
    send(data) {
      if (options.onSend) options.onSend(data, this)
      this.sent.push(data)
    }
    close() {
      ++this.closeCalls
      this.readyState = MockWebSocket.CLOSED
    }
    emit(type, event = {}) {
      for (const listener of [...(this.listeners.get(type) ?? [])]) {
        listener(event)
      }
    }
  }
  return { MockWebSocket, instances }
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

function createManualTimers() {
  let nextId = 0
  const timeouts = new Map()
  return {
    timeouts,
    setTimeout: (cb, delay) => {
      const id = ++nextId
      timeouts.set(id, { cb, delay })
      return id
    },
    clearTimeout: id => {
      timeouts.delete(id)
    },
    fireByDelay(delay) {
      const fired = []
      for (const [id, entry] of [...timeouts.entries()]) {
        if (entry.delay === delay) {
          timeouts.delete(id)
          fired.push(entry)
          entry.cb()
        }
      }
      return fired.length
    },
  }
}

async function createRpcEnv({ wsOptions = {}, devLog = false, timers = createManualTimers() } = {}) {
  const { MockWebSocket, instances } = createMockWebSocketClass(wsOptions)
  const { mockConsole, calls } = createMockConsole()
  const win = {
    URL,
    Number,
    GAME_VERSION: 'Test',
    console: mockConsole,
    ...(devLog ? { CLIENT_VERSION: 'DEVELOP' } : {}),
  }
  const load = await loadInternalModules({
    WebSocket: MockWebSocket,
    Uint8Array: globalThis.Uint8Array,
    ArrayBuffer: globalThis.ArrayBuffer,
    navigator: desktopNavigator,
    console: mockConsole,
    window: win,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
  })
  const manager = await load(path.join(srcDir, 'networks', 'Manager.ts'))
  const wsMod = await load(path.join(srcDir, 'networks', 'WebsocketConnection.ts'))
  const { MessageCodes } = await load(path.join(srcDir, 'networks', 'MessageCodes.ts'))
  const { ServerErrorCode } = await load(path.join(srcDir, 'utils', 'ServerErrorCode.ts'))
  const { MessageContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MessageContainer.ts'))
  const dispatcher = await load(path.join(srcDir, 'notifications', 'Dispatcher.ts'))
  const commonProxy = await load(path.join(srcDir, 'common', 'model', 'CommonProxy.ts'))
  const commonModel = await load(path.join(srcDir, 'common', 'model', 'CommonModel.ts'))
  const gameConfigsGateway = await load(path.join(srcDir, 'gameConfigs', 'Gateway.ts'))
  const gameConfigsProvider = await load(path.join(srcDir, 'gameConfigs', 'Provider.ts'))
  const { CachedDataAccessor } = await load(path.join(srcDir, 'auxiliaryTypes', 'CachedDataAccessor.ts'))
  const { createLayeredReadResource } = await load(path.join(srcDir, 'auxiliaryTypes', 'ReadResource.ts'))

  function openSocket() {
    manager.init()
    const ws = instances.at(-1)
    ws.readyState = MockWebSocket.OPEN
    ws.emit('open')
    return ws
  }

  return {
    MockWebSocket,
    instances,
    calls,
    timers,
    manager,
    wsMod,
    MessageCodes,
    ServerErrorCode,
    MessageContainer,
    dispatcher,
    commonProxy,
    commonModel,
    gameConfigsGateway,
    gameConfigsProvider,
    CachedDataAccessor,
    createLayeredReadResource,
    openSocket,
    load,
  }
}

test('WebsocketConnection negotiates tw-rpc-v1 subprotocol and rejects mismatched protocol without marking hasOpened', async () => {
  const timers = createManualTimers()
  const env = await createRpcEnv({
    wsOptions: { protocol: 'legacy-proto' },
    devLog: true,
    timers,
  })
  const networkEvents = []
  const unsub = env.dispatcher.addEventListener('NetworkConnected', () => networkEvents.push('connected'))
  try {
    assert.equal(env.wsMod.RPC_SUBPROTOCOL, 'tw-rpc-v1')
    assert.equal(env.wsMod.FRAME_HEADER_BYTES, 4)

    env.manager.init()
    const ws = env.instances[0]
    assert.deepEqual(Array.from(ws.protocols), ['tw-rpc-v1'])
    ws.readyState = env.MockWebSocket.OPEN
    ws.emit('open')

    assert.equal(ws.closeCalls, 1)
    assert.equal(env.manager.isConnected(), false)
    assert.deepEqual(networkEvents, [])
    assert.equal(env.timers.timeouts.size, 1)
    assert.equal([...env.timers.timeouts.values()][0].delay, 1000)
    assert.equal(env.calls.error.some(args => String(args[0]).includes('subprotocol mismatch')), true)
  } finally {
    unsub()
  }
})

test('WebsocketConnection closes connection and settles pending RPCs as disconnected on truncated frames (<4B) or corrupt protobuf', async () => {
  for (const badPayload of [
    new ArrayBuffer(0),
    new Uint8Array([1]).buffer,
    new Uint8Array([1, 2, 3]).buffer,
    makeFrame(1, new Uint8Array([0xFF, 0xFF, 0xFF, 0xFF])),
  ]) {
    const env = await createRpcEnv()
    const ws = env.openSocket()
    const p = env.manager.request('MsgCommonHeartbeat', c => c.setCounter(1))
    assert.equal(ws.sent.length, 1)

    ws.emit('message', { data: badPayload })
    const res = await p
    assert.deepEqual({ ...res }, { ok: false, reason: 'disconnected' })
    assert.equal(ws.closeCalls, 1)
    assert.equal(env.manager.isConnected(), false)
  }
})

test('requestId encodes 4B LE and wraps 0xFFFFFFFF -> 1 skipping 0', async () => {
  const env = await createRpcEnv()
  const ws = env.openSocket()

  env.manager.setNextRequestIdForTest(0xFFFFFFFE)
  const p1 = env.manager.request('MsgCommonHeartbeat', c => c.setCounter(1))
  const p2 = env.manager.request('MsgCommonHeartbeat', c => c.setCounter(2))
  const p3 = env.manager.request('MsgCommonHeartbeat', c => c.setCounter(3))

  const ids = ws.sent.map(f => readFrame(f).requestId)
  assert.deepEqual(ids, [0xFFFFFFFE, 0xFFFFFFFF, 1])

  // Reply out of order and verify exact correlation.
  ws.emit('message', { data: makeFrame(1, env.MessageContainer.fromJson({ MsgCommonHeartbeat: { s: { counter: 3, timestamp: 30 } } }).encode()) })
  ws.emit('message', { data: makeFrame(0xFFFFFFFE, env.MessageContainer.fromJson({ MsgCommonHeartbeat: { s: { counter: 1, timestamp: 10 } } }).encode()) })
  ws.emit('message', { data: makeFrame(0xFFFFFFFF, env.MessageContainer.fromJson({ MsgCommonHeartbeat: { s: { counter: 2, timestamp: 20 } } }).encode()) })

  const [r1, r2, r3] = await Promise.all([p1, p2, p3])
  assert.equal(r1.ok && r1.data.getTimestamp(), 10)
  assert.equal(r2.ok && r2.data.getTimestamp(), 20)
  assert.equal(r3.ok && r3.data.getTimestamp(), 30)
})

test('RPC responses (requestId > 0) and push frames (requestId === 0) are strictly isolated, and late responses after timeout are ignored', async () => {
  const timers = createManualTimers()
  const env = await createRpcEnv({ timers })
  const ws = env.openSocket()

  const pushes = []
  const unsub = env.manager.addPushListeners([
    { msgCode: env.MessageCodes.MsgCommonHeartbeat, callback: data => pushes.push(data.getCounter()) },
  ])

  try {
    // Normal RPC response must never trigger push listener.
    const p1 = env.manager.request('MsgCommonHeartbeat', c => c.setCounter(11))
    const req1 = readFrame(ws.sent.at(-1)).requestId
    ws.emit('message', { data: makeFrame(req1, env.MessageContainer.fromJson({ MsgCommonHeartbeat: { s: { counter: 11, timestamp: 1 } } }).encode()) })
    const r1 = await p1
    assert.equal(r1.ok, true)
    assert.deepEqual(pushes, [])

    // Timeout resolves timeout; late response with same requestId is ignored and never hits push listener.
    const p2 = env.manager.request('MsgCommonHeartbeat', c => c.setCounter(22), { timeoutMs: 500 })
    const req2 = readFrame(ws.sent.at(-1)).requestId
    assert.equal(timers.fireByDelay(500), 1)
    assert.deepEqual({ ...(await p2) }, { ok: false, reason: 'timeout' })

    ws.emit('message', { data: makeFrame(req2, env.MessageContainer.fromJson({ MsgCommonHeartbeat: { s: { counter: 22, timestamp: 2 } } }).encode()) })
    assert.deepEqual(pushes, [])

    // Push frame (requestId === 0) triggers push listener.
    ws.emit('message', { data: makeFrame(0, env.MessageContainer.fromJson({ MsgCommonHeartbeat: { s: { counter: 99, timestamp: 3 } } }).encode()) })
    assert.deepEqual(pushes, [99])
  } finally {
    unsub()
  }
})

test('request() never rejects across serverError, MsgCommonError, protocolError, disconnected, reset, and unwrapRpc throws RpcError', async () => {
  const unhandled = []
  const onUnhandled = r => unhandled.push(r)
  process.on('unhandledRejection', onUnhandled)

  try {
    const env = await createRpcEnv()
    const toasts = []
    env.manager.setFeedbackHandler({
      onSendWhileDisconnected: () => toasts.push('offline'),
      onServerError: code => toasts.push(code),
    })

    // notConnected
    const rOffline = await env.manager.request('MsgCommonHeartbeat', c => c.setCounter(0))
    assert.deepEqual({ ...rOffline }, { ok: false, reason: 'notConnected' })
    assert.throws(() => env.manager.unwrapRpc(rOffline), err => err instanceof env.manager.RpcError && err.reason === 'notConnected')

    const ws = env.openSocket()

    // MsgCommonError with real code -> serverError + toast
    const pErr = env.manager.request('MsgCommonHeartbeat', c => c.setCounter(1))
    const reqErr = readFrame(ws.sent.at(-1)).requestId
    ws.emit('message', { data: makeFrame(reqErr, env.MessageContainer.fromJson({ MsgCommonError: { s: { errorCode: env.ServerErrorCode.NetService_Dispatch_0000 } } }).encode()) })
    const rErr = await pErr
    assert.deepEqual({ ...rErr }, { ok: false, reason: 'serverError', errorCode: env.ServerErrorCode.NetService_Dispatch_0000 })
    assert.throws(() => env.manager.unwrapRpc(rErr), err => err instanceof env.manager.RpcError && err.errorCode === env.ServerErrorCode.NetService_Dispatch_0000)

    // MsgCommonError with silentErrorToast -> no toast
    const pSilent = env.manager.request('MsgCommonHeartbeat', c => c.setCounter(2), { silentErrorToast: true })
    const reqSilent = readFrame(ws.sent.at(-1)).requestId
    ws.emit('message', { data: makeFrame(reqSilent, env.MessageContainer.fromJson({ MsgCommonError: { s: { errorCode: env.ServerErrorCode.NetService_Dispatch_0002 } } }).encode()) })
    assert.deepEqual({ ...(await pSilent) }, { ok: false, reason: 'serverError', errorCode: env.ServerErrorCode.NetService_Dispatch_0002 })

    // Common_RequestTooFrequent_0001 -> suppressed toast
    const pFreq = env.manager.request('MsgCommonHeartbeat', c => c.setCounter(3))
    const reqFreq = readFrame(ws.sent.at(-1)).requestId
    ws.emit('message', { data: makeFrame(reqFreq, env.MessageContainer.fromJson({ MsgCommonError: { s: { errorCode: env.ServerErrorCode.Common_RequestTooFrequent_0001 } } }).encode()) })
    assert.equal((await pFreq).reason, 'serverError')

    // Protocol errors: schema mismatch, empty S, empty container, MsgCommonError with 0, buildC throw
    const cases = [
      env.MessageContainer.fromJson({ MsgCommonLatestConfigVersion: { s: { version: 'V1' } } }).encode(),
      env.MessageContainer.fromJson({ MsgCommonHeartbeat: {} }).encode(),
      env.MessageContainer.fromJson({}).encode(),
      env.MessageContainer.fromJson({ MsgCommonError: { s: { errorCode: 0 } } }).encode(),
    ]
    for (const bytes of cases) {
      const p = env.manager.request('MsgCommonHeartbeat', c => c.setCounter(4))
      const reqId = readFrame(ws.sent.at(-1)).requestId
      ws.emit('message', { data: makeFrame(reqId, bytes) })
      assert.deepEqual({ ...(await p) }, { ok: false, reason: 'protocolError' })
    }

    const rBuildThrow = await env.manager.request('MsgCommonHeartbeat', () => { throw new Error('buildC boom') })
    assert.deepEqual({ ...rBuildThrow }, { ok: false, reason: 'protocolError' })

    // init() reset settles all pending RPCs as disconnected
    const pReset = env.manager.request('MsgCommonHeartbeat', c => c.setCounter(5))
    env.manager.init()
    assert.deepEqual({ ...(await pReset) }, { ok: false, reason: 'disconnected' })

    assert.deepEqual(toasts, ['offline', env.ServerErrorCode.NetService_Dispatch_0000])
    assert.deepEqual(unhandled, [])
  } finally {
    process.off('unhandledRejection', onUnhandled)
  }
})

test('request() send and receive perform zero toJson() calls when LOG_LEVEL is Off', async () => {
  const env = await createRpcEnv({ devLog: false })
  const { MsgCommonHeartbeat } = await env.load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgCommonHeartbeat.ts'))
  const { C: MsgCommonHeartbeatC } = await env.load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgCommonHeartbeat', 'C.ts'))
  const { S: MsgCommonHeartbeatS } = await env.load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgCommonHeartbeat', 'S.ts'))

  let toJsonCount = 0
  const patches = [MsgCommonHeartbeat, MsgCommonHeartbeatC, MsgCommonHeartbeatS].map(Cls => {
    const orig = Cls.prototype.toJson
    Cls.prototype.toJson = function (...args) {
      ++toJsonCount
      return orig.apply(this, args)
    }
    return () => { Cls.prototype.toJson = orig }
  })

  try {
    const ws = env.openSocket()
    const p = env.manager.request('MsgCommonHeartbeat', c => c.setCounter(7))
    const reqId = readFrame(ws.sent.at(-1)).requestId
    ws.emit('message', { data: makeFrame(reqId, env.MessageContainer.fromJson({ MsgCommonHeartbeat: { s: { counter: 7, timestamp: 123 } } }).encode()) })
    const res = await p
    assert.equal(res.ok, true)
    assert.equal(env.manager.unwrapRpc(res).getTimestamp(), 123)
    assert.equal(toJsonCount, 0)
  } finally {
    for (const restore of patches) restore()
  }
})

test('CommonProxy and GameConfigs_Gateway/Provider operate via RPC with single-write ownership and 60s timeout for CoStatistics', async () => {
  const timers = createManualTimers()
  const env = await createRpcEnv({ timers })
  const ws = env.openSocket()

  const events = []
  const unsubs = [
    env.dispatcher.addEventListener('MsgCommonGetServerStatus', () => events.push('status')),
    env.dispatcher.addEventListener('MsgCommonGetRankList', () => events.push('rank')),
    env.dispatcher.addEventListener('MsgCommonGetCoStatistics', () => events.push('coStats')),
    env.dispatcher.addEventListener('MsgCommonLatestConfigVersion', () => events.push('latestVer')),
  ]

  try {
    // 1. CommonProxy.reqCommonGetServerStatus
    const pStatus = env.commonProxy.reqCommonGetServerStatus()
    ws.emit('message', { data: makeFrame(readFrame(ws.sent.at(-1)).requestId, env.MessageContainer.fromJson({ MsgCommonGetServerStatus: { s: {} } }).encode()) })
    assert.equal((await pStatus).ok, true)

    // 2. CommonProxy.reqGetRankList updates CommonModel before dispatching notification
    const pRank = env.commonProxy.reqGetRankList()
    ws.emit('message', { data: makeFrame(readFrame(ws.sent.at(-1)).requestId, env.MessageContainer.fromJson({ MsgCommonGetRankList: { s: { mrwRankDataArray: [] } } }).encode()) })
    assert.equal((await pRank).ok, true)
    assert.deepEqual(Array.from(env.commonModel.getMrwRankList()), [])

    // 3. CommonModel.getCoStatistics uses 60_000ms timeout and writes snapshot once (Active Fetch Token)
    let coNotifies = 0
    const unsubCo = env.commonModel.CoStatisticsResource.subscribe(null, () => { ++coNotifies })
    const pCo = env.commonModel.getCoStatistics()
    assert.equal([...timers.timeouts.values()].some(t => t.delay === 60_000), true)
    ws.emit('message', { data: makeFrame(readFrame(ws.sent.at(-1)).requestId, env.MessageContainer.fromJson({ MsgCommonGetCoStatistics: { s: {} } }).encode()) })
    assert.ok(await pCo)
    unsubCo()
    // loading -> ready (exactly 1 ready write, no duplicate write when fetchData resolves)
    assert.equal(coNotifies, 2)
    assert.equal(env.commonModel.CoStatisticsResource.getSnapshot(null).revision, 2)

    // 4. GameConfigs_Provider.getLatestConfigVersion uses RPC and writes snapshot once
    let verNotifies = 0
    const unsubVer = env.gameConfigsProvider.LatestVersionResource.subscribe(null, () => { ++verNotifies })
    const pVer = env.gameConfigsProvider.getLatestConfigVersion()
    ws.emit('message', { data: makeFrame(readFrame(ws.sent.at(-1)).requestId, env.MessageContainer.fromJson({ MsgCommonLatestConfigVersion: { s: { version: 'V0000123' } } }).encode()) })
    assert.equal(await pVer, 'V0000123')
    unsubVer()
    assert.equal(verNotifies, 2)
    assert.equal(env.gameConfigsProvider.LatestVersionResource.getSnapshot(null).revision, 2)

    assert.deepEqual(events, ['status', 'rank', 'coStats', 'latestVer'])
  } finally {
    for (const u of unsubs) u()
  }
})

test('request() accepts a pre-built C message instance and mapRpcResult() preserves ok/error shapes', async () => {
  const timers = createManualTimers()
  const env = await createRpcEnv({ timers })
  const ws = env.openSocket()

  const prebuiltC = env.MessageContainer.fromJson({ MsgCommonHeartbeat: { c: { counter: 42 } } }).getMsgCommonHeartbeat().getC()
  let toJsonCount = 0
  const origContainerToJson = env.MessageContainer.prototype.toJson
  env.MessageContainer.prototype.toJson = function (...args) {
    ++toJsonCount
    return origContainerToJson.apply(this, args)
  }

  try {
    const p = env.manager.request('MsgCommonHeartbeat', prebuiltC)
    assert.equal(ws.sent.length, 1)
    const { requestId, payload } = readFrame(ws.sent[0])
    const decoded = env.MessageContainer.decode(payload)
    assert.equal(decoded.getMsgCommonHeartbeat().getC().getCounter(), 42)
    ws.emit('message', { data: makeFrame(requestId, env.MessageContainer.fromJson({ MsgCommonHeartbeat: { s: { counter: 42, timestamp: 999 } } }).encode()) })

    const res = await p
    assert.equal(res.ok, true)
    assert.equal(toJsonCount, 0)

    const mappedOk = env.manager.mapRpcResult(res, data => data.getTimestamp())
    assert.deepEqual({ ...mappedOk }, { ok: true, data: 999 })

    const mappedServerErr = env.manager.mapRpcResult({ ok: false, reason: 'serverError', errorCode: 123, data: { extra: true } }, () => 1)
    assert.deepEqual({ ...mappedServerErr }, { ok: false, reason: 'serverError', errorCode: 123 })

    const mappedDisconnect = env.manager.mapRpcResult({ ok: false, reason: 'disconnected' }, () => 1)
    assert.deepEqual({ ...mappedDisconnect }, { ok: false, reason: 'disconnected' })
  } finally {
    env.MessageContainer.prototype.toJson = origContainerToJson
  }
})
