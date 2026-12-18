import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

function createMockWebSocketClass() {
  const instances = []
  class MockWebSocket {
    static CONNECTING = 0
    static OPEN = 1
    static CLOSING = 2
    static CLOSED = 3

    constructor(url) {
      this.url = url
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

test('WebsocketConnection wraps native WebSocket, decodes ArrayBuffer, deduplicates error+close, and cleans up on destroy', async () => {
  const { MockWebSocket, instances } = createMockWebSocketClass()
  const load = await loadInternalModules({
    WebSocket: MockWebSocket,
    Uint8Array: globalThis.Uint8Array,
    ArrayBuffer: globalThis.ArrayBuffer,
  })
  const { WebsocketConnection } = await load(path.join(srcDir, 'networks', 'WebsocketConnection.ts'))
  const { MessageContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MessageContainer.ts'))

  const events = []
  const conn = new WebsocketConnection({
    callbackOnConnectionOpened: () => events.push('open'),
    callbackOnConnectionClosed: () => events.push('close'),
    callbackOnConnectionErrored: () => events.push('error'),
    callbackOnConnectionData: (_c, container) => events.push(['data', container.getMessageData()?.getSchemaName()]),
  })

  assert.equal(conn.isConnected, false)
  conn.connect('ws://example.test/ws')
  assert.equal(instances.length, 1)
  const ws = instances[0]
  assert.equal(ws.binaryType, 'arraybuffer')

  ws.readyState = MockWebSocket.OPEN
  ws.emit('open')
  assert.equal(conn.isConnected, true)
  assert.equal(conn.hasOpened, true)

  const outBytes = new Uint8Array([1, 2, 3])
  conn.sendBytes(outBytes)
  assert.equal(ws.sent.length, 1)
  assert.deepEqual(Array.from(ws.sent[0]), [1, 2, 3])

  const payload = MessageContainer.fromJson({ MsgCommonHeartbeat: { s: { counter: 1, timestamp: 123 } } }).encode()
  const arrayBuffer = payload.buffer.slice(payload.byteOffset, payload.byteOffset + payload.byteLength)
  ws.emit('message', { data: arrayBuffer })

  // Native WebSocket often fires error followed by close; only the first termination event fires upstream.
  ws.emit('error')
  ws.emit('close')
  assert.equal(conn.isConnected, false)
  assert.equal(ws.closeCalls, 1)
  assert.deepEqual(events, ['open', ['data', 'MsgCommonHeartbeat'], 'error'])

  // Destroyed connection ignores any further events or sends.
  const conn2 = new WebsocketConnection({
    callbackOnConnectionOpened: () => events.push('open2'),
    callbackOnConnectionClosed: () => events.push('close2'),
    callbackOnConnectionErrored: () => events.push('error2'),
    callbackOnConnectionData: () => events.push('data2'),
  })
  conn2.connect('ws://example.test/ws2')
  const ws2 = instances[1]
  ws2.readyState = MockWebSocket.OPEN
  conn2.destroy()
  assert.equal(ws2.closeCalls, 1)
  conn2.sendBytes(new Uint8Array([9]))
  assert.equal(ws2.sent.length, 0)
  ws2.emit('open')
  ws2.emit('close')
  assert.deepEqual(events, ['open', ['data', 'MsgCommonHeartbeat'], 'error'])
})

test('Networks_Manager dispatches feedback callbacks, backs off reconnects, resets on open, and cancels timer on disconnect message', async () => {
  const { MockWebSocket, instances } = createMockWebSocketClass()
  let nextTimerId = 0
  const scheduled = new Map()
  const timerMocks = {
    setTimeout: (fn, delay) => {
      const id = ++nextTimerId
      scheduled.set(id, { fn, delay })
      return id
    },
    clearTimeout: id => {
      scheduled.delete(id)
    },
  }

  const load = await loadInternalModules({
    WebSocket: MockWebSocket,
    Uint8Array: globalThis.Uint8Array,
    ArrayBuffer: globalThis.ArrayBuffer,
    window: { URL, Number, GAME_VERSION: 'Test' },
    setTimeout: timerMocks.setTimeout,
    clearTimeout: timerMocks.clearTimeout,
  })
  const manager = await load(path.join(srcDir, 'networks', 'Manager.ts'))
  const { MessageContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MessageContainer.ts'))
  const { ServerErrorCode } = await load(path.join(srcDir, 'utils', 'ServerErrorCode.ts'))

  const feedbackCalls = []
  manager.setFeedbackHandler({
    onSendWhileDisconnected: () => feedbackCalls.push(['disconnectedSend']),
    onConnected: () => feedbackCalls.push(['connected']),
    onReconnecting: () => feedbackCalls.push(['reconnecting']),
    onServerError: code => feedbackCalls.push(['serverError', code]),
  })

  // 1. Send while disconnected triggers onSendWhileDisconnected.
  manager.send({ MsgCommonHeartbeat: { c: { counter: 0 } } })
  assert.deepEqual(feedbackCalls, [['disconnectedSend']])

  // 2. Init connects, then simulate error -> backoff 1000ms -> 2000ms -> 4000ms -> 8000ms -> 8000ms.
  manager.init()
  assert.equal(instances.length, 1)

  const expectedDelays = [1000, 2000, 4000, 8000, 8000]
  for (const expectedDelay of expectedDelays) {
    const currentWs = instances[instances.length - 1]
    currentWs.emit('error')
    assert.equal(scheduled.size, 1)
    const [timerId, entry] = [...scheduled.entries()][0]
    assert.equal(entry.delay, expectedDelay)
    scheduled.delete(timerId)
    entry.fn()
  }
  assert.equal(instances.length, 6)

  // 3. Opening connection resets backoff counter and triggers onConnected.
  const openWs = instances[instances.length - 1]
  openWs.readyState = MockWebSocket.OPEN
  openWs.emit('open')
  assert.ok(feedbackCalls.some(entry => entry[0] === 'connected'))

  // Sending while connected sends raw Uint8Array bytes.
  manager.send({ MsgCommonHeartbeat: { c: { counter: 1 } } })
  assert.equal(openWs.sent.length, 1)
  assert.ok(openWs.sent[0] instanceof Uint8Array || typeof openWs.sent[0].byteLength === 'number')

  // 4. Server error callback filtering: normal error triggers onServerError, RequestTooFrequent & HandleBoot do not.
  const errBytes = MessageContainer.fromJson({
    MsgUserLogin: { s: { errorCode: ServerErrorCode.ExeUserLogin_DoExecute_0001 } },
  }).encode()
  openWs.emit('message', { data: errBytes.buffer.slice(errBytes.byteOffset, errBytes.byteOffset + errBytes.byteLength) })

  const freqBytes = MessageContainer.fromJson({
    MsgUserLogin: { s: { errorCode: ServerErrorCode.Common_RequestTooFrequent_0001 } },
  }).encode()
  openWs.emit('message', { data: freqBytes.buffer.slice(freqBytes.byteOffset, freqBytes.byteOffset + freqBytes.byteLength) })

  const bootBytes = MessageContainer.fromJson({
    MsgMpwCommonHandleBoot: { s: { errorCode: ServerErrorCode.ExeUserLogin_DoExecute_0001 } },
  }).encode()
  openWs.emit('message', { data: bootBytes.buffer.slice(bootBytes.byteOffset, bootBytes.byteOffset + bootBytes.byteLength) })

  assert.deepEqual(
    feedbackCalls.filter(entry => entry[0] === 'serverError'),
    [['serverError', ServerErrorCode.ExeUserLogin_DoExecute_0001]],
  )

  // 5. Closing an opened connection triggers onReconnecting and schedules at 1000ms (reset!).
  openWs.emit('close')
  assert.ok(feedbackCalls.some(entry => entry[0] === 'reconnecting'))
  assert.equal(scheduled.size, 1)
  const [resetId, resetEntry] = [...scheduled.entries()][0]
  assert.equal(resetEntry.delay, 1000)
  scheduled.delete(resetId)
  resetEntry.fn()

  // 6. Receiving MsgCommonServerDisconnect disables auto-reconnect and cancels any pending timer on close.
  const kickedWs = instances[instances.length - 1]
  kickedWs.readyState = MockWebSocket.OPEN
  kickedWs.emit('open')
  const disconnectBytes = MessageContainer.fromJson({ MsgCommonServerDisconnect: { s: {} } }).encode()
  kickedWs.emit('message', { data: disconnectBytes.buffer.slice(disconnectBytes.byteOffset, disconnectBytes.byteOffset + disconnectBytes.byteLength) })
  assert.equal(manager.checkCanAutoReconnect(), false)
  kickedWs.emit('close')
  assert.equal(scheduled.size, 0)
  manager.setFeedbackHandler(null)
})

test('Helpers_FrameScheduler uses rAF when available, falls back to setTimeout, and cancels idempotently', async () => {
  // Path A: requestAnimationFrame available
  {
    let nextId = 0
    const rafQueue = new Map()
    const load = await loadInternalModules({
      requestAnimationFrame: cb => {
        const id = ++nextId
        rafQueue.set(id, cb)
        return id
      },
      cancelAnimationFrame: id => {
        rafQueue.delete(id)
      },
    })
    const scheduler = await load(path.join(srcDir, 'helpers', 'FrameScheduler.ts'))

    const seen = []
    const handle = scheduler.startFrameLoop(ts => {
      seen.push(ts)
      if (seen.length === 2) {
        handle.cancel()
        handle.cancel()
      }
    })
    assert.equal(rafQueue.size, 1)
    const [id1, cb1] = [...rafQueue.entries()][0]
    rafQueue.delete(id1)
    cb1(100)
    assert.equal(rafQueue.size, 1)
    const [id2, cb2] = [...rafQueue.entries()][0]
    rafQueue.delete(id2)
    cb2(116)
    // Cancelled inside callback -> must not schedule frame 3
    assert.equal(rafQueue.size, 0)
    assert.deepEqual(seen, [100, 116])
  }

  // Path B: setTimeout fallback when rAF is absent
  {
    let nextId = 0
    const timeoutQueue = new Map()
    const load = await loadInternalModules({
      setTimeout: (cb, delay) => {
        const id = ++nextId
        timeoutQueue.set(id, { cb, delay })
        return id
      },
      clearTimeout: id => {
        timeoutQueue.delete(id)
      },
      performance: { now: () => 250 },
    })
    const scheduler = await load(path.join(srcDir, 'helpers', 'FrameScheduler.ts'))

    const stamps = []
    const cancel = scheduler.scheduleNextFrame(ts => stamps.push(ts), 0)
    assert.equal(timeoutQueue.size, 1)
    assert.equal([...timeoutQueue.values()][0].delay, 0)
    cancel()
    assert.equal(timeoutQueue.size, 0)

    scheduler.scheduleNextFrame(ts => stamps.push(ts))
    assert.equal([...timeoutQueue.values()][0].delay, 16)
    const [id, entry] = [...timeoutQueue.entries()][0]
    timeoutQueue.delete(id)
    entry.cb()
    assert.deepEqual(stamps, [250])
  }
})

test('Helpers_FrameScheduler.setExternalFrameDriver switches pumps cleanly, runs callbacks in order, and falls back to rAF', async () => {
  let nextRafId = 0
  const rafQueue = new Map()
  const load = await loadInternalModules({
    requestAnimationFrame: cb => {
      const id = ++nextRafId
      rafQueue.set(id, cb)
      return id
    },
    cancelAnimationFrame: id => {
      rafQueue.delete(id)
    },
  })
  const scheduler = await load(path.join(srcDir, 'helpers', 'FrameScheduler.ts'))

  const callOrder = []
  const handle1 = scheduler.startFrameLoop(ts => callOrder.push(['first', ts]))
  const handle2 = scheduler.startFrameLoop(ts => {
    callOrder.push(['second', ts])
    if (ts === 200) handle2.cancel()
  })
  assert.equal(rafQueue.size, 1)

  let externalCallback = null
  let teardownCount = 0
  scheduler.setExternalFrameDriver(onFrame => {
    externalCallback = onFrame
    return () => {
      ++teardownCount
      externalCallback = null
    }
  })
  assert.equal(rafQueue.size, 0, 'Switching to external driver must cancel pending native rAF')
  assert.equal(typeof externalCallback, 'function')

  externalCallback(100)
  externalCallback(200)
  assert.deepEqual(callOrder, [
    ['first', 100],
    ['second', 100],
    ['first', 200],
    ['second', 200],
  ])
  assert.equal(teardownCount, 0)

  // Cancelling remaining handle tears down the external driver; clearing driver restores native rAF on next loop.
  handle1.cancel()
  assert.equal(teardownCount, 1)
  assert.equal(externalCallback, null)

  scheduler.setExternalFrameDriver(null)
  const handle3 = scheduler.startFrameLoop(ts => callOrder.push(['third', ts]))
  assert.equal(rafQueue.size, 1)
  const [rafId, rafCb] = [...rafQueue.entries()][0]
  rafQueue.delete(rafId)
  rafCb(300)
  assert.deepEqual(callOrder.slice(-1), [['third', 300]])
  handle3.cancel()
  assert.equal(rafQueue.size, 0)
})

test('CommonModel startUnitAnimationTick and stopUnitAnimationTick are idempotent and dispatch ticks cleanly', async () => {
  let nextId = 0
  const rafQueue = new Map()
  const load = await loadInternalModules({
    requestAnimationFrame: cb => {
      const id = ++nextId
      rafQueue.set(id, cb)
      return id
    },
    cancelAnimationFrame: id => {
      rafQueue.delete(id)
    },
  })
  const commonModel = await load(path.join(srcDir, 'common', 'model', 'CommonModel.ts'))
  const dispatcher = await load(path.join(srcDir, 'notifications', 'Dispatcher.ts'))

  let unitTicks = 0
  let flashTicks = 0
  const onUnit = () => { ++unitTicks }
  const onFlash = () => { ++flashTicks }
  dispatcher.addEventListener('UnitAnimationTick', onUnit)
  dispatcher.addEventListener('UnitFlashTick', onFlash)

  try {
    commonModel.startUnitAnimationTick()
    commonModel.startUnitAnimationTick()
    assert.equal(commonModel.getIsUnitAnimationTicking(), true)
    assert.equal(rafQueue.size, 1)

    const [id1, cb1] = [...rafQueue.entries()][0]
    rafQueue.delete(id1)
    cb1(120)
    assert.equal(unitTicks, 1)
    assert.equal(flashTicks, 1)
    assert.equal(rafQueue.size, 1)

    commonModel.stopUnitAnimationTick()
    commonModel.stopUnitAnimationTick()
    assert.equal(commonModel.getIsUnitAnimationTicking(), false)
    assert.equal(rafQueue.size, 0)
  } finally {
    commonModel.stopUnitAnimationTick()
    dispatcher.removeEventListener('UnitAnimationTick', onUnit)
    dispatcher.removeEventListener('UnitFlashTick', onFlash)
  }
})

test('Helpers_AssetLoader resolves virtual paths, safely handles empty glob, HTTP failures, and ArrayBuffer responses', async () => {
  const fetchCalls = []
  let mockResponse = { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([7, 8]).buffer }
  const load = await loadInternalModules({
    fetch: async url => {
      fetchCalls.push(url)
      return mockResponse
    },
  })
  const assetLoader = await load(path.join(srcDir, 'helpers', 'AssetLoader.ts'))

  // In Node VM, meta.glob returns {} -> getAssetUrl safely returns '' and fetchBinary returns null without calling fetch.
  assert.equal(assetLoader.getAssetUrl('resource/config/FullConfigB0000000.bin'), '')
  assert.equal(await assetLoader.fetchBinary('resource/config/FullConfigB0000000.bin'), null)
  assert.equal(fetchCalls.length, 0)

  // Verify exact Vite glob key resolution ('../assets/' + normalized virtualPath) and fetch handling.
  const compiled = ts.transpileModule(readFileSync(path.join(srcDir, 'helpers', 'AssetLoader.ts'), 'utf8'), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2023,
      module: ts.ModuleKind.ESNext,
      verbatimModuleSyntax: true,
    },
  }).outputText
  const warnings = []
  const errors = []
  const context = vm.createContext({
    fetch: async url => {
      fetchCalls.push(url)
      return mockResponse
    },
  })
  const mod = new vm.SourceTextModule(compiled, {
    context,
    identifier: path.join(srcDir, 'helpers', 'AssetLoader.ts'),
    initializeImportMeta(meta) {
      meta.glob = () => ({
        '../assets/resource/config/FullConfigB0000000.bin': { default: '/assets/FullConfigB0000000-hash.bin' },
        '../assets/resource/assets/sound/effect/attack.m4a': { default: '/assets/attack-hash.m4a' },
      })
    },
  })
  const internalStub = new vm.SyntheticModule(['Logger'], function () {
    this.setExport('Logger', {
      warn: (...args) => warnings.push(args),
      error: (...args) => errors.push(args),
    })
  }, { context })
  await mod.link(() => internalStub)
  await mod.evaluate()

  assert.equal(mod.namespace.getAssetUrl('resource/config/FullConfigB0000000.bin'), '/assets/FullConfigB0000000-hash.bin')
  assert.equal(mod.namespace.getAssetUrl('/resource/assets/sound/effect/attack.m4a'), '/assets/attack-hash.m4a')

  const okBuf = await mod.namespace.fetchBinary('resource/config/FullConfigB0000000.bin')
  assert.deepEqual(Array.from(new Uint8Array(okBuf)), [7, 8])

  mockResponse = { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) }
  assert.equal(await mod.namespace.fetchBinary('resource/config/FullConfigB0000000.bin'), null)
  assert.equal(errors.length, 1)

  mockResponse = Promise.reject(new Error('network down'))
  const loadErr = await mod.namespace.fetchBinary('resource/assets/sound/effect/attack.m4a')
  assert.equal(loadErr, null)
  assert.equal(errors.length, 2)
  assert.deepEqual(fetchCalls, [
    '/assets/FullConfigB0000000-hash.bin',
    '/assets/FullConfigB0000000-hash.bin',
    '/assets/attack-hash.m4a',
  ])
})

test('Helpers_Misc.checkIsMobile detects desktop, mobile UA, and iPadOS touch devices without Egret', async () => {
  const compiled = ts.transpileModule(readFileSync(path.join(srcDir, 'helpers', 'Misc.ts'), 'utf8'), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2023,
      module: ts.ModuleKind.ESNext,
      verbatimModuleSyntax: true,
    },
  }).outputText

  const cases = [
    { navigator: undefined, expected: false },
    { navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', platform: 'Win32', maxTouchPoints: 0 }, expected: false },
    { navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)', platform: 'Linux armv8l', maxTouchPoints: 5 }, expected: true },
    { navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', platform: 'iPhone', maxTouchPoints: 5 }, expected: true },
    { navigator: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 }, expected: true },
  ]

  for (const c of cases) {
    const context = vm.createContext({ navigator: c.navigator })
    const mod = new vm.SourceTextModule(compiled, {
      context,
      identifier: path.join(srcDir, 'helpers', 'Misc.ts'),
    })
    const emptyStub = new vm.SyntheticModule([], function () {}, { context })
    await mod.link(() => emptyStub)
    await mod.evaluate()
    assert.equal(mod.namespace.checkIsMobile(), c.expected)
  }
})
