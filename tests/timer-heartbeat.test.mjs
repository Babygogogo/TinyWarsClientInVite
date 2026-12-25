import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

const HEARTBEAT_INTERVAL_MS = 10 * 1000
const TOAST_RECONNECTING = 'reconnecting-cn'
const TOAST_RELOGIN = 'relogin-cn'

function createMockWebSocketClass() {
  const instances = []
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

function toArrayBuffer(bytes, requestId = 0) {
  const frame = new Uint8Array(4 + bytes.byteLength)
  new DataView(frame.buffer, frame.byteOffset, 4).setUint32(0, requestId, true)
  frame.set(bytes, 4)
  return frame.buffer
}

function readRequestId(frame) {
  return new DataView(frame.buffer, frame.byteOffset, 4).getUint32(0, true)
}

async function flushMicrotasks(count = 6) {
  for (let i = 0; i < count; ++i) {
    await Promise.resolve()
  }
}

function createIntervalMock() {
  let nextId = 0
  const intervals = new Map()
  return {
    intervals,
    setInterval(cb, delay) {
      const id = ++nextId
      intervals.set(id, { cb, delay })
      return id
    },
    clearInterval(id) {
      intervals.delete(id)
    },
    getHeartbeatIntervals() {
      return [...intervals.values()].filter(entry => entry.delay === HEARTBEAT_INTERVAL_MS)
    },
    fireHeartbeatTick() {
      const entries = [...intervals.values()].filter(entry => entry.delay === HEARTBEAT_INTERVAL_MS)
      assert.equal(entries.length, 1, 'Expected exactly one active 10s heartbeat interval')
      entries[0].cb()
    },
  }
}

async function createHeartbeatEnv() {
  const { MockWebSocket, instances } = createMockWebSocketClass()
  const intervalMock = createIntervalMock()
  let nextTimeoutId = 0
  const timeouts = new Map()

  const load = await loadInternalModules({
    WebSocket: MockWebSocket,
    Uint8Array: globalThis.Uint8Array,
    ArrayBuffer: globalThis.ArrayBuffer,
    window: { URL, Number, GAME_VERSION: 'Test' },
    setInterval: intervalMock.setInterval,
    clearInterval: intervalMock.clearInterval,
    setTimeout: (cb, delay) => {
      const id = ++nextTimeoutId
      timeouts.set(id, { cb, delay })
      return id
    },
    clearTimeout: id => {
      timeouts.delete(id)
    },
  })

  const manager = await load(path.join(srcDir, 'networks', 'Manager.ts'))
  const timerProxy = await load(path.join(srcDir, 'timer', 'TimerProxy.ts'))
  const timerModel = await load(path.join(srcDir, 'timer', 'TimerModel.ts'))
  const usersModel = await load(path.join(srcDir, 'users', 'Model.ts'))
  const networkStore = await load(path.join(srcDir, 'appSessions', 'NetworkStore.ts'))
  const dispatcher = await load(path.join(srcDir, 'notifications', 'Dispatcher.ts'))
  const uiBridge = await load(path.join(srcDir, 'uiBridges', 'AppUiBridge.ts'))
  const langCommonText = await load(path.join(srcDir, 'lang', 'CommonText.ts'))
  const langTextType = await load(path.join(srcDir, 'lang', 'TextType.ts'))
  const { MessageContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MessageContainer.ts'))

  langCommonText.CommonText[langTextType.TextType.A0008] = [TOAST_RECONNECTING, 'reconnecting-en', 'reconnecting-es']
  langCommonText.CommonText[langTextType.TextType.A0013] = [TOAST_RELOGIN, 'relogin-en', 'relogin-es']

  const toasts = []
  uiBridge.setHandler({
    showToast: text => toasts.push(text),
  })

  function decodeSentHeartbeat(frame) {
    const requestId = readRequestId(frame)
    const container = MessageContainer.decode(frame.subarray(4))
    const msg = container.getMsgCommonHeartbeat()
    assert.ok(msg, 'Expected outgoing MsgCommonHeartbeat')
    return { requestId, counter: msg.getC()?.getCounter() }
  }

  function decodeSentHeartbeatCounter(frame) {
    return decodeSentHeartbeat(frame).counter
  }

  function emitServerHeartbeat(ws, counter, timestamp, requestId) {
    const resolvedReqId = requestId ?? readRequestId(ws.sent.at(-1))
    const bytes = MessageContainer.fromJson({
      MsgCommonHeartbeat: { s: { counter, timestamp } },
    }).encode()
    ws.emit('message', { data: toArrayBuffer(bytes, resolvedReqId) })
  }

  return {
    MockWebSocket,
    instances,
    intervalMock,
    timeouts,
    toasts,
    manager,
    timerProxy,
    timerModel,
    usersModel,
    networkStore,
    dispatcher,
    uiBridge,
    MessageContainer,
    decodeSentHeartbeatCounter,
    emitServerHeartbeat,
  }
}

test('Timer_TimerModel sends heartbeat on connect, marks answered only on matching counter, and ignores stale/mismatched responses', async () => {
  const env = await createHeartbeatEnv()
  const {
    MockWebSocket,
    instances,
    intervalMock,
    toasts,
    manager,
    timerProxy,
    timerModel,
    uiBridge,
    decodeSentHeartbeatCounter,
    emitServerHeartbeat,
  } = env

  try {
    timerProxy.init()
    timerModel.init()
    manager.init()

    assert.equal(instances.length, 1)
    const ws1 = instances[0]
    ws1.readyState = MockWebSocket.OPEN
    ws1.emit('open')

    assert.equal(ws1.sent.length, 1)
    assert.equal(decodeSentHeartbeatCounter(ws1.sent[0]), 0)
    assert.equal(intervalMock.getHeartbeatIntervals().length, 1)

    emitServerHeartbeat(ws1, 0, 1700000000)
    await flushMicrotasks()
    assert.equal(timerModel.getServerTimestamp(), 1700000000)

    // Tick after matching answer sends counter=1 with no reconnect or toast.
    intervalMock.fireHeartbeatTick()
    assert.deepEqual(toasts, [])
    assert.equal(instances.length, 1)
    assert.equal(ws1.sent.length, 2)
    assert.equal(decodeSentHeartbeatCounter(ws1.sent[1]), 1)

    // Mismatched counters (stale 0 and future 2) must not mark answered or change timestamp.
    emitServerHeartbeat(ws1, 0, 1700000999)
    await flushMicrotasks()
    emitServerHeartbeat(ws1, 2, 1700000999)
    await flushMicrotasks()
    assert.equal(timerModel.getServerTimestamp(), 1700000000)

    // Next tick sees counter=1 still unanswered -> triggers reconnect and does not send another heartbeat.
    intervalMock.fireHeartbeatTick()
    assert.deepEqual(toasts, [TOAST_RECONNECTING])
    assert.equal(instances.length, 2)
    assert.equal(ws1.sent.length, 2)
    assert.equal(instances[1].sent.length, 0)
  } finally {
    uiBridge.resetHandler()
  }
})

test('Timer_TimerModel heartbeat timeout with auto-reconnect enabled dispatches NetworkDisconnected, clears login state, avoids sending on connecting socket, and resumes fresh counter=0 on reconnect', async () => {
  const env = await createHeartbeatEnv()
  const {
    MockWebSocket,
    instances,
    intervalMock,
    toasts,
    manager,
    timerProxy,
    timerModel,
    usersModel,
    networkStore,
    dispatcher,
    uiBridge,
    decodeSentHeartbeatCounter,
    emitServerHeartbeat,
  } = env

  const disconnectedSnapshots = []
  const onDisconnected = () => disconnectedSnapshots.push(networkStore.getSnapshot())
  dispatcher.addEventListener('NetworkDisconnected', onDisconnected)

  try {
    timerProxy.init()
    timerModel.init()
    usersModel.init()
    manager.init()

    const ws1 = instances[0]
    ws1.readyState = MockWebSocket.OPEN
    ws1.emit('open')

    assert.equal(ws1.sent.length, 1)
    assert.equal(decodeSentHeartbeatCounter(ws1.sent[0]), 0)

    usersModel.updateOnMsgUserLogin({ getUserSelfInfo: () => null })
    assert.equal(usersModel.getIsLoggedIn(), true)
    const sentCountBeforeTimeout = ws1.sent.length

    // Leave counter=0 unanswered and fire heartbeat timeout tick.
    intervalMock.fireHeartbeatTick()

    assert.deepEqual(toasts, [TOAST_RECONNECTING])
    assert.equal(ws1.closeCalls, 1)
    assert.equal(instances.length, 2)
    const ws2 = instances[1]
    assert.equal(ws1.sent.length, sentCountBeforeTimeout)
    assert.equal(ws2.sent.length, 0)

    assert.equal(disconnectedSnapshots.length, 1)
    assert.equal(disconnectedSnapshots[0].status, 'reconnecting')
    assert.equal(disconnectedSnapshots[0].isConnected, false)
    assert.equal(disconnectedSnapshots[0].canAutoReconnect, true)
    assert.equal(usersModel.getIsLoggedIn(), false)
    assert.equal(intervalMock.getHeartbeatIntervals().length, 0)

    // Only the 1s server-time interval remains while disconnected.
    assert.equal(intervalMock.intervals.size, 1)
    assert.equal([...intervalMock.intervals.values()][0].delay, 1000)

    // Reconnecting re-registers heartbeat interval and restarts counter at 0.
    ws2.readyState = MockWebSocket.OPEN
    ws2.emit('open')
    assert.equal(intervalMock.getHeartbeatIntervals().length, 1)
    assert.equal(ws2.sent.length, 1)
    assert.equal(decodeSentHeartbeatCounter(ws2.sent[0]), 0)

    emitServerHeartbeat(ws2, 0, 1700000500)
    await flushMicrotasks()
    intervalMock.fireHeartbeatTick()
    assert.equal(ws2.sent.length, 2)
    assert.equal(decodeSentHeartbeatCounter(ws2.sent[1]), 1)
    assert.equal(instances.length, 2)
    assert.deepEqual(toasts, [TOAST_RECONNECTING])
  } finally {
    dispatcher.removeEventListener('NetworkDisconnected', onDisconnected)
    uiBridge.resetHandler()
  }
})

test('Timer_TimerModel heartbeat timeout with auto-reconnect disabled shows A0013, does not reconnect, stops interval, and does not send another heartbeat', async () => {
  const env = await createHeartbeatEnv()
  const {
    MockWebSocket,
    instances,
    intervalMock,
    toasts,
    manager,
    timerProxy,
    timerModel,
    uiBridge,
    MessageContainer,
  } = env

  try {
    timerProxy.init()
    timerModel.init()
    manager.init()

    const ws1 = instances[0]
    ws1.readyState = MockWebSocket.OPEN
    ws1.emit('open')
    assert.equal(ws1.sent.length, 1)

    // Server disconnect message disables auto-reconnect while socket is still open.
    const disconnectBytes = MessageContainer.fromJson({ MsgCommonServerDisconnect: { s: {} } }).encode()
    ws1.emit('message', { data: toArrayBuffer(disconnectBytes) })
    assert.equal(manager.checkCanAutoReconnect(), false)

    // Heartbeat timeout tick shows A0013, skips reconnect, clears interval, and sends no heartbeat.
    intervalMock.fireHeartbeatTick()
    assert.deepEqual(toasts, [TOAST_RELOGIN])
    assert.equal(instances.length, 1)
    assert.equal(ws1.sent.length, 1)
    assert.equal(intervalMock.getHeartbeatIntervals().length, 0)
  } finally {
    uiBridge.resetHandler()
  }
})

test('WebsocketConnection logs exact rawBytes.byteLength without +4 offset and Networks_Manager has no SignalR remnants', async () => {
  const { MockWebSocket, instances } = createMockWebSocketClass()
  const logCalls = []
  const mockConsole = {
    trace: () => {},
    debug: () => {},
    log: (...args) => logCalls.push(args),
    info: () => {},
    warn: () => {},
    error: () => {},
    assert: () => {},
  }

  const load = await loadInternalModules({
    WebSocket: MockWebSocket,
    Uint8Array: globalThis.Uint8Array,
    ArrayBuffer: globalThis.ArrayBuffer,
    navigator: {
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      language: 'en-US',
      platform: 'Win32',
      maxTouchPoints: 0,
    },
    window: {
      URL,
      Number,
      CLIENT_VERSION: 'DEVELOP',
      console: mockConsole,
    },
  })

  const { WebsocketConnection } = await load(path.join(srcDir, 'networks', 'WebsocketConnection.ts'))
  const { MessageContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MessageContainer.ts'))

  const conn = new WebsocketConnection({
    callbackOnConnectionOpened: () => {},
    callbackOnConnectionClosed: () => {},
    callbackOnConnectionErrored: () => {},
    callbackOnConnectionData: () => {},
  })
  conn.connect('ws://example.test/ws')
  const ws = instances[0]
  ws.readyState = MockWebSocket.OPEN
  ws.emit('open')

  const payload = MessageContainer.fromJson({
    MsgCommonHeartbeat: { s: { counter: 1, timestamp: 1700000123 } },
  }).encode()
  ws.emit('message', { data: toArrayBuffer(payload, 0) })

  const receiveLog = logCalls.find(args => args[0] === '%cNetManager receive: ')
  assert.ok(receiveLog, 'Expected NetManager receive log entry')
  const lengthLabelIndex = receiveLog.indexOf(', length: ')
  assert.ok(lengthLabelIndex >= 0, 'Expected length label in receive log')
  assert.equal(receiveLog[lengthLabelIndex + 1], payload.byteLength)

  const managerSource = readFileSync(path.join(srcDir, 'networks', 'Manager.ts'), 'utf8')
  assert.doesNotMatch(managerSource, /USE_SIGNALR/i)
  assert.doesNotMatch(managerSource, /signalr/i)
})

test('Timer_TimerModel uses 9s RPC timeout and ignores stale heartbeat replies across reconnect generations', async () => {
  const env = await createHeartbeatEnv()
  const {
    MockWebSocket,
    instances,
    intervalMock,
    timeouts,
    manager,
    timerProxy,
    timerModel,
    uiBridge,
    emitServerHeartbeat,
  } = env

  try {
    timerProxy.init()
    timerModel.init()
    manager.init()

    const ws1 = instances[0]
    ws1.readyState = MockWebSocket.OPEN
    ws1.emit('open')
    assert.equal(ws1.sent.length, 1)

    // Verify outgoing heartbeat RPC scheduled a 9_000ms timeout (< 10_000ms interval).
    const heartbeatTimeouts = [...timeouts.values()].filter(t => t.delay === 9000)
    assert.equal(heartbeatTimeouts.length, 1)

    // Trigger reconnect before ws1 heartbeat settles -> generation increments.
    const oldReqId = readRequestId(ws1.sent[0])
    intervalMock.fireHeartbeatTick()
    assert.equal(instances.length, 2)
    const ws2 = instances[1]
    ws2.readyState = MockWebSocket.OPEN
    ws2.emit('open')
    assert.equal(ws2.sent.length, 1)

    // Even if a stale response somehow arrives via updateOnMsgCommonHeartbeat with old generation, it is ignored.
    timerModel.updateOnMsgCommonHeartbeat({
      getCounter: () => 0,
      getTimestamp: () => 1999999999,
    }, 0)
    assert.equal(timerModel.getServerTimestamp(), 0)

    // Matching response on ws2 updates timestamp normally.
    const ws1OldResponseCheck = oldReqId
    assert.ok(ws1OldResponseCheck >= 1)
    emitServerHeartbeat(ws2, 0, 1700001234)
    await flushMicrotasks()
    assert.equal(timerModel.getServerTimestamp(), 1700001234)
  } finally {
    uiBridge.resetHandler()
  }
})
