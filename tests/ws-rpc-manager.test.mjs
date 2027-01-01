import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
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
    env.manager.setReconnectRandomForTest(() => 0.5)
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
    env.manager.setReconnectRandomForTest(null)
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

function collectFilesRecursive(dir, predicate, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      collectFilesRecursive(full, predicate, out)
    } else if (predicate(full)) {
      out.push(full)
    }
  }
  return out
}

test('Static zeroing guard: client src has zero legacy net/barrier/failed APIs and zero toJson() in network Proxies/Gateways', () => {
  const tsFiles = collectFilesRecursive(
    srcDir,
    f => f.endsWith('.ts') && !f.includes(`${path.sep}proto${path.sep}`),
  )
  const forbiddenPatterns = [
    /Networks_Manager\.send\(/,
    /Networks_Manager\.addListeners\(/,
    /Networks_Manager\.removeListeners\(/,
    /\bregisterBarrierAccessor\b/,
    /\bupdateOnFailed\w*/,
    /\bupdateOnRequestFailed\b/,
    /instanceof\s+MsgMpwCommonHandleBoot\b/,
    /\bBarrierAccessor\b/,
  ]
  const violations = []
  for (const file of tsFiles) {
    const content = readFileSync(file, 'utf8')
    const rel = path.relative(root, file).split(path.sep).join('/')
    for (const pattern of forbiddenPatterns) {
      if (pattern.test(content)) {
        violations.push(`${rel} matched ${pattern}`)
      }
    }
    if (/(?:Proxy|Gateway)\.ts$/.test(rel) && rel !== 'src/singlePlayerWars/LocalGateway.ts') {
      if (/\.toJson\(/.test(content)) {
        violations.push(`${rel} contains forbidden .toJson( call`)
      }
    }
  }
  assert.deepEqual(violations, [])
})

test('RPC explicit timeout overrides and silentErrorToast match Section 4.2 spec', () => {
  const assertHasTimeout = (relPath, fnName, timeoutLiteral) => {
    const source = readFileSync(path.join(root, relPath), 'utf8')
    const declMatch = source.match(new RegExp(`export\\s+(?:async\\s+)?function\\s+${fnName}\\(`))
    assert.ok(declMatch?.index != null, `Missing ${fnName} in ${relPath}`)
    const idx = declMatch.index
    const nextIdx = source.indexOf('\nexport ', idx + 1)
    const body = source.slice(idx, nextIdx >= 0 ? nextIdx : source.length)
    const matchesDirect = body.includes(`timeoutMs : ${timeoutLiteral}`) || body.includes(`timeoutMs: ${timeoutLiteral}`)
    const constMatch = body.match(/timeoutMs\s*:\s*([A-Z0-9_]+)/)
    const matchesConst = constMatch != null
      && new RegExp(`const\\s+${constMatch[1]}\\s*=\\s*${timeoutLiteral}\\b`).test(source)
    assert.ok(
      matchesDirect || matchesConst,
      `Expected ${fnName} in ${relPath} to specify timeoutMs: ${timeoutLiteral}`,
    )
  }

  assertHasTimeout('src/timer/TimerProxy.ts', 'reqCommonHeartbeat', '9_000')
  assertHasTimeout('src/gm/model/GmProxy.ts', 'reqGmUpdateReplayInfo', '120_000')
  assertHasTimeout('src/users/Proxy.ts', 'reqUserRequestEmailVerificationCode', '60_000')
  assertHasTimeout('src/users/Proxy.ts', 'reqUserRequestPasswordVerificationCode', '60_000')
  assertHasTimeout('src/users/Proxy.ts', 'reqUserGetPublicInfoArray', '60_000')
  assertHasTimeout('src/common/model/CommonProxy.ts', 'reqCommonGetCoStatistics', '60_000')
  assertHasTimeout('src/normalMap/model/NormalMapProxy.ts', 'reqNormalMapGetBriefDataArray', '60_000')
  assertHasTimeout('src/normalMap/model/NormalMapProxy.ts', 'reqNormalMapGetAllEnabledBriefDataVersions', '60_000')
  assertHasTimeout('src/replayWar/model/RwProxy.ts', 'reqReplayGetReplayInfoArray', '60_000')
  assertHasTimeout('src/replayWar/model/RwProxy.ts', 'reqReplayGetAllInfoVersions', '60_000')
  assertHasTimeout('src/singlePlayerMode/model/SpmProxy.ts', 'reqSpmGetWarSaveSlotFullDataArray', '60_000')
  assertHasTimeout('src/campaigns/mains/Gateway.ts', 'reqCampaignGetMapRawDataArray', '60_000')
  assertHasTimeout('src/rogueLike/mains/Gateway.ts', 'reqRlwGetMapRawDataArray', '60_000')
  assertHasTimeout('src/mapEditors/models/MeProxy.ts', 'reqMeGetMapDataArray', '60_000')
  assertHasTimeout('src/chat/Gateway.ts', 'reqGetAllMessages', '60_000')
  assertHasTimeout('src/multiPlayerWar/model/MpwProxy.ts', 'reqMpwCommonSyncWar', '60_000')

  const mpwSrc = readFileSync(path.join(root, 'src/multiPlayerWar/model/MpwProxy.ts'), 'utf8')
  const bootIdx = mpwSrc.indexOf('export async function reqMpwCommonHandleBoot(')
  assert.ok(bootIdx >= 0, 'Missing reqMpwCommonHandleBoot in MpwProxy.ts')
  const bootBody = mpwSrc.slice(bootIdx, mpwSrc.indexOf('\nexport async function ', bootIdx + 1))
  assert.match(bootBody, /silentErrorToast\s*:\s*true/)
})

test('Client registers exact 97 unique push listeners matching server push/broadcast/replyAnd/replyOrPush messages and server has zero legacy send()', () => {
  const tsFiles = collectFilesRecursive(
    srcDir,
    f => f.endsWith('.ts') && !f.includes(`${path.sep}proto${path.sep}`),
  )
  const clientPushFiles = new Set()
  const clientPushMessages = []
  for (const file of tsFiles) {
    const content = readFileSync(file, 'utf8')
    if (!content.includes('addPushListeners(')) continue
    const rel = path.relative(root, file).split(path.sep).join('/')
    const matches = [...content.matchAll(/msgCode\s*:\s*Networks_MessageCodes\.MessageCodes\.(Msg\w+)/g)]
    if (matches.length > 0) {
      clientPushFiles.add(rel)
      for (const m of matches) {
        clientPushMessages.push({ file: rel, msg: m[1] })
      }
    }
  }

  const clientPushSet = new Set(clientPushMessages.map(x => x.msg))
  assert.equal(clientPushFiles.size, 23, 'Expected push listeners across exactly 23 client files')
  assert.equal(clientPushMessages.length, 97, 'Expected zero duplicate push message registrations')
  assert.equal(clientPushSet.size, 97, 'Expected exact 97 unique push messages')

  // Key pure pushes and all 9 login pushes
  for (const required of [
    'MsgCommonServerDisconnect',
    'MsgAtrDeleteRoomByServer',
    'MsgCampaignGetScore',
    'MsgMailGetAllMailArray',
    'MsgMailGetMail',
    'MsgMmrDeleteRoomByServer',
    'MsgMpwCommonBroadcastGameStart',
    'MsgMrrDeleteRoomByServer',
    'MsgRlwLevelClearValidated',
    'MsgMmrGetMaxConcurrentCount',
    'MsgMmrGetBannedNormalMapIdArray',
    'MsgMmrGetBootTimerDaysRange',
    'MsgMrrGetMaxConcurrentCount',
    'MsgMrrGetBannedNormalMapIdArray',
    'MsgMrrGetBootTimerDaysRange',
    'MsgBroadcastGetAllMessageIdArray',
    'MsgLobbyGetBadgeSummary',
  ]) {
    assert.ok(clientPushSet.has(required), `Missing required push listener: ${required}`)
  }

  const serverRoot = path.resolve(root, '..', 'TinyWarsGameServerCs')
  if (existsSync(serverRoot)) {
    const csFiles = collectFilesRecursive(
      serverRoot,
      f => f.endsWith('.cs')
        && !f.includes(`${path.sep}bin${path.sep}`)
        && !f.includes(`${path.sep}obj${path.sep}`)
        && !f.includes(`${path.sep}Twgs.MainServer.Tests${path.sep}`),
    )
    const oldSendHits = []
    const serverPushSet = new Set()
    const unknownSites = []
    const pushCallRegex = /(?:this\._netService|netService|_netService)\.(push|broadcast|replyAndPushToOtherUserConnections|replyAndPushToOtherUsers|replyAndBroadcastToOthers|replyOrPush)\(/
    const msgExtractRegex = /(?:createIfNotExists|_encoded|_generateEncoded|\.)(Msg[A-Z]\w+)/g

    for (const file of csFiles) {
      const lines = readFileSync(file, 'utf8').split(/\r?\n/)
      const rel = path.relative(serverRoot, file).split(path.sep).join('/')
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
        if (/^\s*\/\//.test(line)) continue
        if (/\b(?:netService|_netService)\.send\(/.test(line)) {
          oldSendHits.push(`${rel}:${i + 1}`)
        }
        if (!pushCallRegex.test(line)) continue

        const lineHits = [...line.matchAll(msgExtractRegex)].map(m => m[1])
        let msg = lineHits.at(-1) ?? null
        if (!msg) {
          for (let j = i; j >= Math.max(0, i - 45); j--) {
            if (/^\s*\/\//.test(lines[j])) continue
            const hits = [...lines[j].matchAll(msgExtractRegex)].map(m => m[1]).filter(x => x !== 'MsgCommonError')
            if (hits.length > 0) {
              msg = hits.at(-1)
              break
            }
          }
        }
        if (msg) serverPushSet.add(msg)
        else unknownSites.push(`${rel}:${i + 1}`)
      }
    }

    const netServiceSrc = readFileSync(path.join(serverRoot, 'Twgs.MainServer', 'src', 'Net', 'NetService.cs'), 'utf8')
    if (netServiceSrc.includes('MsgCommonServerDisconnect')) {
      serverPushSet.add('MsgCommonServerDisconnect')
    }

    assert.deepEqual(oldSendHits, [], 'Server must have zero active legacy netService.send() calls')
    assert.deepEqual(unknownSites, [], 'Unable to infer Msg* for server push call sites')
    const missingInClient = [...serverPushSet].filter(m => !clientPushSet.has(m)).sort()
    const extraInClient = [...clientPushSet].filter(m => !serverPushSet.has(m)).sort()
    assert.deepEqual(missingInClient, [], `Server pushes missing in client addPushListeners: ${missingInClient.join(', ')}`)
    assert.deepEqual(extraInClient, [], `Client push listeners not emitted by server: ${extraInClient.join(', ')}`)
    assert.equal(serverPushSet.size, 97)
  }
})

test('Networks_Manager.manualReconnect() respects connected guard, restores auto-reconnect after MsgCommonServerDisconnect, and resets NetworkStore fields on open', async () => {
  const timers = createManualTimers()
  const env = await createRpcEnv({ timers })
  const networkStore = await env.load(path.join(srcDir, 'appSessions', 'NetworkStore.ts'))

  const ws1 = env.openSocket()
  assert.equal(env.manager.manualReconnect(), false)
  assert.equal(env.instances.length, 1)

  ws1.emit('message', {
    data: makeFrame(0, env.MessageContainer.fromJson({ MsgCommonServerDisconnect: { s: {} } }).encode()),
  })
  assert.equal(env.manager.checkCanAutoReconnect(), false)
  assert.equal(networkStore.getSnapshot().disconnectReason, 'serverMaintenance')

  ws1.emit('close')
  assert.equal(networkStore.getSnapshot().status, 'disconnected')
  assert.equal(networkStore.getSnapshot().disconnectReason, 'serverMaintenance')
  assert.equal(timers.timeouts.size, 0)

  networkStore.updateState({ healthProbeStatus: 'ready', nextHealthProbeDelayMs: 5000 })
  assert.equal(env.manager.manualReconnect(), true)
  assert.equal(env.instances.length, 2)
  assert.equal(env.manager.checkCanAutoReconnect(), true)
  assert.equal(networkStore.getSnapshot().reconnectAttemptCount, 0)

  const ws2 = env.instances[1]
  ws2.readyState = env.MockWebSocket.OPEN
  ws2.emit('open')
  const snap = networkStore.getSnapshot()
  assert.equal(snap.status, 'connected')
  assert.equal(snap.isConnected, true)
  assert.equal(snap.canAutoReconnect, true)
  assert.equal(snap.disconnectReason, 'none')
  assert.equal(snap.healthProbeStatus, 'idle')
  assert.equal(snap.nextHealthProbeDelayMs, null)
})

function createTrackedAbortSignal() {
  let aborted = false
  let addCalls = 0
  let removeCalls = 0
  const listeners = new Set()
  const signal = {
    get aborted() {
      return aborted
    },
    addEventListener(type, listener) {
      if (type !== 'abort') return
      ++addCalls
      listeners.add(listener)
    },
    removeEventListener(type, listener) {
      if (type !== 'abort') return
      ++removeCalls
      listeners.delete(listener)
    },
  }
  return {
    signal,
    abort() {
      if (aborted) return
      aborted = true
      for (const listener of [...listeners]) {
        listeners.delete(listener)
        listener({})
      }
    },
    getStats: () => ({ addCalls, removeCalls, activeListeners: listeners.size }),
  }
}

test('request() supports AbortSignal pre-abort, in-flight abort, late response suppression, and symmetric listener cleanup', async () => {
  const timers = createManualTimers()
  const env = await createRpcEnv({ timers })
  const toasts = []
  const pushes = []
  env.manager.setFeedbackHandler({
    onSendWhileDisconnected: () => toasts.push('offline'),
    onServerError: code => toasts.push(code),
  })
  const unsub = env.manager.addPushListeners([
    { msgCode: env.MessageCodes.MsgCommonHeartbeat, callback: data => pushes.push(data.getCounter()) },
  ])

  try {
    // 1. Pre-aborted while disconnected: zero toast, zero timer, zero listeners.
    const preOffline = createTrackedAbortSignal()
    preOffline.abort()
    const rPreOffline = await env.manager.request('MsgCommonHeartbeat', c => c.setCounter(1), { signal: preOffline.signal })
    assert.deepEqual({ ...rPreOffline }, { ok: false, reason: 'aborted' })
    assert.deepEqual(toasts, [])
    assert.equal(timers.timeouts.size, 0)
    assert.deepEqual(preOffline.getStats(), { addCalls: 0, removeCalls: 0, activeListeners: 0 })

    // 2. Pre-aborted while connected: zero sent frame, zero timer, zero listeners.
    const ws = env.openSocket()
    const preOnline = createTrackedAbortSignal()
    preOnline.abort()
    const rPreOnline = await env.manager.request('MsgCommonHeartbeat', c => c.setCounter(2), { signal: preOnline.signal })
    assert.deepEqual({ ...rPreOnline }, { ok: false, reason: 'aborted' })
    assert.equal(ws.sent.length, 0)
    assert.equal(timers.timeouts.size, 0)
    assert.deepEqual(preOnline.getStats(), { addCalls: 0, removeCalls: 0, activeListeners: 0 })

    // 3. In-flight abort: clears timeout timer, cleans up listener, ignores late MsgCommonError & normal response.
    const inFlight = createTrackedAbortSignal()
    const pAbort = env.manager.request('MsgCommonHeartbeat', c => c.setCounter(3), { timeoutMs: 2500, signal: inFlight.signal })
    const abortReqId = readFrame(ws.sent.at(-1)).requestId
    assert.equal(timers.timeouts.size, 1)
    assert.deepEqual(inFlight.getStats(), { addCalls: 1, removeCalls: 0, activeListeners: 1 })
    inFlight.abort()
    assert.deepEqual({ ...(await pAbort) }, { ok: false, reason: 'aborted' })
    assert.equal(timers.timeouts.size, 0)
    assert.deepEqual(inFlight.getStats(), { addCalls: 1, removeCalls: 1, activeListeners: 0 })

    ws.emit('message', { data: makeFrame(abortReqId, env.MessageContainer.fromJson({ MsgCommonError: { s: { errorCode: env.ServerErrorCode.NetService_Dispatch_0000 } } }).encode()) })
    ws.emit('message', { data: makeFrame(abortReqId, env.MessageContainer.fromJson({ MsgCommonHeartbeat: { s: { counter: 3, timestamp: 123 } } }).encode()) })
    assert.deepEqual(toasts, [])
    assert.deepEqual(pushes, [])

    // 4. Normal resolve cleans up abort listener symmetrically.
    const normalSig = createTrackedAbortSignal()
    const pNormal = env.manager.request('MsgCommonHeartbeat', c => c.setCounter(4), { timeoutMs: 3000, signal: normalSig.signal })
    const normalReqId = readFrame(ws.sent.at(-1)).requestId
    ws.emit('message', { data: makeFrame(normalReqId, env.MessageContainer.fromJson({ MsgCommonHeartbeat: { s: { counter: 4, timestamp: 456 } } }).encode()) })
    assert.equal((await pNormal).ok, true)
    assert.deepEqual(normalSig.getStats(), { addCalls: 1, removeCalls: 1, activeListeners: 0 })

    // 5. Timeout cleans up abort listener symmetrically.
    const timeoutSig = createTrackedAbortSignal()
    const pTimeout = env.manager.request('MsgCommonHeartbeat', c => c.setCounter(5), { timeoutMs: 4000, signal: timeoutSig.signal })
    assert.equal(timers.fireByDelay(4000), 1)
    assert.deepEqual({ ...(await pTimeout) }, { ok: false, reason: 'timeout' })
    assert.deepEqual(timeoutSig.getStats(), { addCalls: 1, removeCalls: 1, activeListeners: 0 })

    // 6. Disconnect (init() reset) cleans up abort listener symmetrically.
    const disconnectSig = createTrackedAbortSignal()
    const pDisconnect = env.manager.request('MsgCommonHeartbeat', c => c.setCounter(6), { timeoutMs: 5000, signal: disconnectSig.signal })
    env.manager.init()
    assert.deepEqual({ ...(await pDisconnect) }, { ok: false, reason: 'disconnected' })
    assert.deepEqual(disconnectSig.getStats(), { addCalls: 1, removeCalls: 1, activeListeners: 0 })

    // 7. sendFrame throw cleans up abort listener symmetrically.
    const throwEnv = await createRpcEnv({
      timers,
      wsOptions: {
        onSend: () => { throw new Error('send boom') },
      },
    })
    throwEnv.openSocket()
    const throwSig = createTrackedAbortSignal()
    const rThrow = await throwEnv.manager.request('MsgCommonHeartbeat', c => c.setCounter(7), { timeoutMs: 6000, signal: throwSig.signal })
    assert.deepEqual({ ...rThrow }, { ok: false, reason: 'disconnected' })
    assert.deepEqual(throwSig.getStats(), { addCalls: 1, removeCalls: 1, activeListeners: 0 })
    assert.equal(timers.timeouts.size, 0)
  } finally {
    unsub()
  }
})

test('mergeRpcRequestOptions() preserves defaults reference when overrides is omitted and overrides strictly by !== undefined', async () => {
  const env = await createRpcEnv()
  const { mergeRpcRequestOptions } = env.manager

  const defaults = { timeoutMs: 60_000 }
  assert.equal(mergeRpcRequestOptions(defaults), defaults)
  assert.equal(mergeRpcRequestOptions(defaults, undefined), defaults)
  assert.equal(mergeRpcRequestOptions(defaults, null), defaults)

  assert.deepEqual(
    { ...mergeRpcRequestOptions({ timeoutMs: 60_000 }, { silentErrorToast: true }) },
    { timeoutMs: 60_000, silentErrorToast: true, signal: undefined },
  )

  assert.deepEqual(
    { ...mergeRpcRequestOptions({ silentErrorToast: true }, { silentErrorToast: false }) },
    { timeoutMs: undefined, silentErrorToast: false, signal: undefined },
  )

  const sig = createTrackedAbortSignal().signal
  const merged = mergeRpcRequestOptions(
    { timeoutMs: 60_000, silentErrorToast: true },
    { timeoutMs: 10_000, signal: sig },
  )
  assert.equal(merged.timeoutMs, 10_000)
  assert.equal(merged.silentErrorToast, true)
  assert.equal(merged.signal, sig)

  assert.deepEqual(
    { ...mergeRpcRequestOptions(
      { timeoutMs: 60_000, silentErrorToast: true, signal: sig },
      { timeoutMs: undefined, silentErrorToast: undefined, signal: undefined },
    ) },
    { timeoutMs: 60_000, silentErrorToast: true, signal: sig },
  )
})

test('classifyRpcFailure() classifies all 7 RPC failure categories and handles localizedMessage fallback', async () => {
  const env = await createRpcEnv()
  const { classifyRpcFailure } = env.manager
  const { ServerErrorCode } = env

  // 1. aborted
  assert.deepEqual({ ...classifyRpcFailure({ reason: 'aborted' }) }, {
    category: 'aborted',
    reason: 'aborted',
    errorCode: null,
    isRetryable: false,
    shouldIgnoreSilently: true,
    localizedMessage: '',
  })

  // 2. networkTransient
  for (const reason of ['notConnected', 'disconnected', 'timeout']) {
    assert.deepEqual({ ...classifyRpcFailure({ reason }) }, {
      category: 'networkTransient',
      reason,
      errorCode: null,
      isRetryable: true,
      shouldIgnoreSilently: false,
      localizedMessage: '',
    })
  }

  // 3. protocolError
  assert.deepEqual({ ...classifyRpcFailure({ reason: 'protocolError' }) }, {
    category: 'protocolError',
    reason: 'protocolError',
    errorCode: null,
    isRetryable: false,
    shouldIgnoreSilently: false,
    localizedMessage: '',
  })

  // 4. rateLimited (0000..0009) — without CommonText loaded, localizedMessage falls back to "".
  for (let i = 0; i <= 9; ++i) {
    const code = ServerErrorCode[`Common_RequestTooFrequent_000${i}`]
    const res = classifyRpcFailure({ reason: 'serverError', errorCode: code })
    assert.equal(Object.isFrozen(res), true)
    assert.equal(res.category, 'rateLimited')
    assert.equal(res.isRetryable, true)
    assert.equal(res.shouldIgnoreSilently, false)
    assert.equal(res.errorCode, code)
    assert.equal(res.localizedMessage, '')
  }

  // 5. authRequired
  const authCodes = [
    ...Array.from({ length: 10 }, (_, i) => ServerErrorCode[`Common_UserNotLoggedIn_000${i}`]),
    ServerErrorCode.ExeUserLoginBySessionToken_0000,
    ServerErrorCode.ExeUserLoginBySessionToken_0002,
    ServerErrorCode.GrainUser_ExeUserLoginBySessionToken_0000,
    ServerErrorCode.ExeUserSilentLogin_0001,
    ServerErrorCode.ExeUserSilentLogin_0002,
    ServerErrorCode.ExeUserSilentLogin_0003,
    ServerErrorCode.GrainUser_ExeUserSilentLogin_0000,
    ServerErrorCode.GrainUser_ExeUserLogin_0001,
  ]
  for (const code of authCodes) {
    const res = classifyRpcFailure({ reason: 'serverError', errorCode: code })
    assert.equal(res.category, 'authRequired')
    assert.equal(res.isRetryable, false)
    assert.equal(res.errorCode, code)
  }

  // 6. guestPrivilege (0000..0009)
  for (let i = 0; i <= 9; ++i) {
    const code = ServerErrorCode[`UserGuestPrivilege_000${i}`]
    const res = classifyRpcFailure({ reason: 'serverError', errorCode: code })
    assert.equal(res.category, 'guestPrivilege')
    assert.equal(res.isRetryable, false)
    assert.equal(res.errorCode, code)
  }

  // 7. serverRejected fallback when CommonText is unavailable
  const otherRes = classifyRpcFailure({
    reason: 'serverError',
    errorCode: ServerErrorCode.MsgUserSetSettings0000,
  })
  assert.deepEqual({ ...otherRes }, {
    category: 'serverRejected',
    reason: 'serverError',
    errorCode: ServerErrorCode.MsgUserSetSettings0000,
    isRetryable: false,
    shouldIgnoreSilently: false,
    localizedMessage: '',
  })

  // 8. When CommonText is initialized, localizedMessage matches Lang_Utils.getErrorText(code).
  const loadWithLang = await loadInternalModules({
    fetch: async () => ({
      ok: true,
      status: 200,
      json: async () => ({}),
    }),
  })
  const managerWithLang = await loadWithLang(path.join(srcDir, 'networks', 'Manager.ts'))
  const langCommonText = await loadWithLang(path.join(srcDir, 'lang', 'CommonText.ts'))
  const langUtils = await loadWithLang(path.join(srcDir, 'lang', 'Utils.ts'))
  const { TextType } = await loadWithLang(path.join(srcDir, 'lang', 'TextType.ts'))
  const { ServerErrorCode: SrvCodes } = await loadWithLang(path.join(srcDir, 'utils', 'ServerErrorCode.ts'))
  langCommonText.CommonText[TextType.A0153] = ['Unknown Error', 'Unknown Error', 'Error']
  langCommonText.CommonText[TextType.B0452] = ['Error', 'Error', 'Error']
  langUtils.setCurrentLanguageType(0)
  const expectedMsg = langUtils.getErrorText(SrvCodes.Common_RequestTooFrequent_0000)
  assert.ok(expectedMsg.length > 0)
  assert.equal(
    managerWithLang.classifyRpcFailure({
      reason: 'serverError',
      errorCode: SrvCodes.Common_RequestTooFrequent_0000,
    }).localizedMessage,
    expectedMsg,
  )
})

test('getServerUrl() applies VITE_DEV_SERVER_URL only when isViteDev && isDevelopClient() and URL is ws(s)://', async () => {
  const env = await createRpcEnv({ devLog: false })
  const appEnv = await env.load(path.join(srcDir, 'helpers', 'AppEnv.ts'))
  const gameVersionsUtils = await env.load(path.join(srcDir, 'gameVersions', 'Utils.ts'))
  const defaultUrl = gameVersionsUtils.getCurrentGameEssentialConfig().serverUrl

  try {
    // Non-develop client ignores override even when isViteDev=true.
    env.manager.setDevServerUrlOverrideForTest({ isViteDev: true, url: 'ws://localhost:4000' })
    assert.equal(env.manager.getServerUrl(), defaultUrl)

    // Develop client with isViteDev=false ignores override.
    appEnv.setEnvForTest({ clientVersion: 'DEVELOP' })
    env.manager.setDevServerUrlOverrideForTest({ isViteDev: false, url: 'ws://localhost:4000' })
    assert.equal(env.manager.getServerUrl(), defaultUrl)

    // Develop client with isViteDev=true accepts valid ws:// and wss:// URLs (trimmed).
    env.manager.setDevServerUrlOverrideForTest({ isViteDev: true, url: '  ws://127.0.0.1:4000  ' })
    assert.equal(env.manager.getServerUrl(), 'ws://127.0.0.1:4000')
    env.manager.setDevServerUrlOverrideForTest({ isViteDev: true, url: 'wss://dev.example.com/ws' })
    assert.equal(env.manager.getServerUrl(), 'wss://dev.example.com/ws')

    // Invalid URLs fall back to default serverUrl.
    for (const invalid of ['', '   ', 'http://localhost:4000', 'ftp://localhost:4000', 'ws://has space', null]) {
      env.manager.setDevServerUrlOverrideForTest({ isViteDev: true, url: invalid })
      assert.equal(env.manager.getServerUrl(), defaultUrl, `Expected fallback for ${String(invalid)}`)
    }
  } finally {
    env.manager.setDevServerUrlOverrideForTest(null)
    appEnv.resetForTest()
  }
})

test('getServerUrl() resolves relative VITE_DEV_SERVER_URL against pageLocation only in dev mode', async () => {
  const env = await createRpcEnv({ devLog: false })
  const appEnv = await env.load(path.join(srcDir, 'helpers', 'AppEnv.ts'))
  const gameVersionsUtils = await env.load(path.join(srcDir, 'gameVersions', 'Utils.ts'))
  const urlsUtils = await env.load(path.join(srcDir, 'urls', 'Utils.ts'))
  const defaultUrl = gameVersionsUtils.getCurrentGameEssentialConfig().serverUrl

  try {
    // Non-develop client ignores relative path even when isViteDev=true.
    env.manager.setDevServerUrlOverrideForTest({
      isViteDev: true,
      url: '/__prod_ws',
      pageLocation: { protocol: 'http:', host: '192.168.31.148:5173' },
    })
    assert.equal(env.manager.getServerUrl(), defaultUrl)

    // Develop client with isViteDev=false ignores relative path.
    appEnv.setEnvForTest({ clientVersion: 'DEVELOP' })
    env.manager.setDevServerUrlOverrideForTest({
      isViteDev: false,
      url: '/__prod_ws',
      pageLocation: { protocol: 'http:', host: '192.168.31.148:5173' },
    })
    assert.equal(env.manager.getServerUrl(), defaultUrl)

    // HTTP page resolves to ws:// and preserves prefix for derived HTTP URLs.
    env.manager.setDevServerUrlOverrideForTest({
      isViteDev: true,
      url: '  /__prod_ws  ',
      pageLocation: { protocol: 'http:', host: '192.168.31.148:5173' },
    })
    assert.equal(env.manager.getServerUrl(), 'ws://192.168.31.148:5173/__prod_ws')
    assert.equal(
      urlsUtils.deriveServerHttpUrl(env.manager.getServerUrl(), '/api/bootstrap'),
      'http://192.168.31.148:5173/__prod_ws/api/bootstrap',
    )

    // HTTPS page resolves to wss://.
    env.manager.setDevServerUrlOverrideForTest({
      isViteDev: true,
      url: '/__prod_ws/test',
      pageLocation: { protocol: 'https:', host: 'dev.example.com' },
    })
    assert.equal(env.manager.getServerUrl(), 'wss://dev.example.com/__prod_ws/test')

    // Invalid page locations fall back to defaultUrl.
    for (const badLocation of [
      null,
      { protocol: 'file:', host: 'localhost:5173' },
      { protocol: 'http:', host: '' },
      { protocol: 'http:', host: '   ' },
    ]) {
      env.manager.setDevServerUrlOverrideForTest({
        isViteDev: true,
        url: '/__prod_ws',
        pageLocation: badLocation,
      })
      assert.equal(env.manager.getServerUrl(), defaultUrl, `Expected fallback for location ${JSON.stringify(badLocation)}`)
    }

    // Protocol-relative or whitespace-containing paths fall back to defaultUrl.
    for (const invalidPath of ['//evil.example/ws', '/__prod ws']) {
      env.manager.setDevServerUrlOverrideForTest({
        isViteDev: true,
        url: invalidPath,
        pageLocation: { protocol: 'http:', host: '192.168.31.148:5173' },
      })
      assert.equal(env.manager.getServerUrl(), defaultUrl, `Expected fallback for path ${JSON.stringify(invalidPath)}`)
    }
  } finally {
    env.manager.setDevServerUrlOverrideForTest(null)
    appEnv.resetForTest()
  }
})
