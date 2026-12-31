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
    fireServerTimeTick() {
      const entries = [...intervals.values()].filter(entry => entry.delay === 1000)
      assert.equal(entries.length, 1, 'Expected exactly one active 1s server-time interval')
      entries[0].cb()
    },
  }
}

async function createHeartbeatEnv(extraGlobals = {}) {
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
    ...extraGlobals,
  })

  const manager = await load(path.join(srcDir, 'networks', 'Manager.ts'))
  const timerProxy = await load(path.join(srcDir, 'timer', 'TimerProxy.ts'))
  const timerModel = await load(path.join(srcDir, 'timer', 'TimerModel.ts'))
  const compatibility = await load(path.join(srcDir, 'helpers', 'Compatibility.ts'))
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
    compatibility,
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

test('Timer_TimerModel pauses heartbeat on GameHidden and discards in-flight timeout and late replies without disconnecting', async () => {
  const env = await createHeartbeatEnv()
  const {
    MockWebSocket,
    instances,
    intervalMock,
    timeouts,
    toasts,
    manager,
    timerProxy,
    timerModel,
    dispatcher,
    uiBridge,
    decodeSentHeartbeatCounter,
    emitServerHeartbeat,
  } = env

  try {
    timerProxy.init()
    timerModel.init()
    manager.init()

    const ws1 = instances[0]
    ws1.readyState = MockWebSocket.OPEN
    ws1.emit('open')
    emitServerHeartbeat(ws1, 0, 1700000000)
    await flushMicrotasks()
    assert.equal(timerModel.getServerTimestamp(), 1700000000)

    // Send counter=1 in-flight (schedules 9s timeout).
    intervalMock.fireHeartbeatTick()
    assert.equal(ws1.sent.length, 2)
    assert.equal(decodeSentHeartbeatCounter(ws1.sent[1]), 1)
    const inFlightReqId = readRequestId(ws1.sent[1])
    const inFlightTimeout = [...timeouts.entries()].find(([, entry]) => entry.delay === 9000)
    assert.ok(inFlightTimeout, 'Expected 9s timeout for in-flight heartbeat')

    // Entering background clears heartbeat interval (duplicate GameHidden is a safe no-op).
    dispatcher.dispatch('GameHidden')
    dispatcher.dispatch('GameHidden')
    assert.equal(intervalMock.getHeartbeatIntervals().length, 0)

    // Late reply arriving while hidden must be ignored because generation incremented.
    emitServerHeartbeat(ws1, 1, 1700000999, inFlightReqId)
    await flushMicrotasks()
    assert.equal(timerModel.getServerTimestamp(), 1700000000)

    // Firing the old 9s timeout callback while hidden must not disconnect or show any toast.
    inFlightTimeout[1].cb()
    await flushMicrotasks()
    assert.deepEqual(toasts, [])
    assert.equal(instances.length, 1)
    assert.equal(ws1.closeCalls, 0)
  } finally {
    timerModel.resetForTest()
    uiBridge.resetHandler()
  }
})

test('Timer_TimerModel keeps heartbeat counter continuous on GameShown, probes immediately, catches up timestamp, and ignores duplicate GameShown', async () => {
  const env = await createHeartbeatEnv()
  const {
    MockWebSocket,
    instances,
    intervalMock,
    toasts,
    manager,
    timerProxy,
    timerModel,
    dispatcher,
    uiBridge,
    decodeSentHeartbeatCounter,
    emitServerHeartbeat,
  } = env

  try {
    timerProxy.init()
    timerModel.init()
    manager.init()

    const ws1 = instances[0]
    ws1.readyState = MockWebSocket.OPEN
    ws1.emit('open')
    emitServerHeartbeat(ws1, 0, 1700000000)
    await flushMicrotasks()
    assert.equal(timerModel.getServerTimestamp(), 1700000000)

    // Case 1: Hide when idle (counter=1 next), then show -> immediately sends counter=1.
    dispatcher.dispatch('GameHidden')
    assert.equal(intervalMock.getHeartbeatIntervals().length, 0)

    dispatcher.dispatch('GameShown')
    assert.equal(intervalMock.getHeartbeatIntervals().length, 1)
    assert.equal(ws1.sent.length, 2)
    assert.equal(decodeSentHeartbeatCounter(ws1.sent[1]), 1)

    // Duplicate GameShown must not send a duplicate probe or abort the in-flight heartbeat.
    dispatcher.dispatch('GameShown')
    assert.equal(ws1.sent.length, 2)
    assert.equal(intervalMock.getHeartbeatIntervals().length, 1)

    emitServerHeartbeat(ws1, 1, 1700000600)
    await flushMicrotasks()
    assert.equal(timerModel.getServerTimestamp(), 1700000600)

    // Case 2: Tick sends counter=2 in-flight, hide interrupts it, show resends counter=2 with new generation.
    intervalMock.fireHeartbeatTick()
    assert.equal(ws1.sent.length, 3)
    assert.equal(decodeSentHeartbeatCounter(ws1.sent[2]), 2)

    dispatcher.dispatch('GameHidden')
    assert.equal(intervalMock.getHeartbeatIntervals().length, 0)

    dispatcher.dispatch('GameShown')
    assert.equal(intervalMock.getHeartbeatIntervals().length, 1)
    assert.equal(ws1.sent.length, 4)
    assert.equal(decodeSentHeartbeatCounter(ws1.sent[3]), 2)

    emitServerHeartbeat(ws1, 2, 1700001200)
    await flushMicrotasks()
    assert.equal(timerModel.getServerTimestamp(), 1700001200)

    intervalMock.fireHeartbeatTick()
    assert.equal(ws1.sent.length, 5)
    assert.equal(decodeSentHeartbeatCounter(ws1.sent[4]), 3)
    assert.deepEqual(toasts, [])
    assert.equal(instances.length, 1)
  } finally {
    timerModel.resetForTest()
    uiBridge.resetHandler()
  }
})

test('Timer_TimerModel does not probe on GameShown when disconnected while hidden, and resumes cleanly after reconnect', async () => {
  const env = await createHeartbeatEnv()
  const {
    MockWebSocket,
    instances,
    intervalMock,
    timeouts,
    toasts,
    manager,
    timerProxy,
    timerModel,
    dispatcher,
    uiBridge,
    decodeSentHeartbeatCounter,
    emitServerHeartbeat,
  } = env

  try {
    manager.setReconnectRandomForTest(() => 0.5)
    timerProxy.init()
    timerModel.init()
    manager.init()

    const ws1 = instances[0]
    ws1.readyState = MockWebSocket.OPEN
    ws1.emit('open')
    emitServerHeartbeat(ws1, 0, 1700000000)
    await flushMicrotasks()

    dispatcher.dispatch('GameHidden')
    assert.equal(intervalMock.getHeartbeatIntervals().length, 0)

    // Disconnect while hidden.
    const sentCountBeforeDisconnect = ws1.sent.length
    const toastsBeforeDisconnect = toasts.length
    ws1.readyState = MockWebSocket.CLOSED
    ws1.emit('close')
    assert.equal(manager.isConnected(), false)

    // Returning to foreground while disconnected must not start interval or send heartbeat.
    dispatcher.dispatch('GameShown')
    assert.equal(intervalMock.getHeartbeatIntervals().length, 0)
    assert.equal(ws1.sent.length, sentCountBeforeDisconnect)
    assert.equal(toasts.length, toastsBeforeDisconnect)

    // Trigger scheduled reconnect timer (1000ms initial backoff).
    const reconnectTimeout = [...timeouts.entries()].find(([, entry]) => entry.delay === 1000)
    assert.ok(reconnectTimeout, 'Expected reconnect timeout after close')
    reconnectTimeout[1].cb()
    assert.equal(instances.length, 2)

    const ws2 = instances[1]
    ws2.readyState = MockWebSocket.OPEN
    ws2.emit('open')
    assert.equal(intervalMock.getHeartbeatIntervals().length, 1)
    assert.equal(ws2.sent.length, 1)
    assert.equal(decodeSentHeartbeatCounter(ws2.sent[0]), 0)
  } finally {
    manager.setReconnectRandomForTest(null)
    timerModel.resetForTest()
    uiBridge.resetHandler()
  }
})

test('Timer_TimerModel skips background heartbeat timer when connecting while hidden and probes immediately on GameShown', async () => {
  // Sub-case A: GameHidden dispatched before WebSocket opens.
  {
    const env = await createHeartbeatEnv()
    const {
      MockWebSocket,
      instances,
      intervalMock,
      manager,
      timerProxy,
      timerModel,
      dispatcher,
      uiBridge,
      decodeSentHeartbeatCounter,
      emitServerHeartbeat,
    } = env

    try {
      timerProxy.init()
      timerModel.init()
      manager.init()

      dispatcher.dispatch('GameHidden')
      const ws1 = instances[0]
      ws1.readyState = MockWebSocket.OPEN
      ws1.emit('open')

      assert.equal(ws1.sent.length, 0)
      assert.equal(intervalMock.getHeartbeatIntervals().length, 0)

      dispatcher.dispatch('GameShown')
      assert.equal(intervalMock.getHeartbeatIntervals().length, 1)
      assert.equal(ws1.sent.length, 1)
      assert.equal(decodeSentHeartbeatCounter(ws1.sent[0]), 0)

      emitServerHeartbeat(ws1, 0, 1700002000)
      await flushMicrotasks()
      assert.equal(timerModel.getServerTimestamp(), 1700002000)
    } finally {
      timerModel.resetForTest()
      uiBridge.resetHandler()
    }
  }

  // Sub-case B: Helpers_Compatibility already reports hidden before Timer_TimerModel.init().
  {
    const docListeners = new Map()
    const winListeners = new Map()
    const mockDocument = {
      hidden: true,
      addEventListener(type, cb) {
        if (!docListeners.has(type)) docListeners.set(type, new Set())
        docListeners.get(type).add(cb)
      },
      removeEventListener(type, cb) {
        docListeners.get(type)?.delete(cb)
      },
    }
    const mockWindow = {
      URL,
      Number,
      GAME_VERSION: 'Test',
      document: mockDocument,
      addEventListener(type, cb) {
        if (!winListeners.has(type)) winListeners.set(type, new Set())
        winListeners.get(type).add(cb)
      },
      removeEventListener(type, cb) {
        winListeners.get(type)?.delete(cb)
      },
    }
    const env = await createHeartbeatEnv({ window: mockWindow, document: mockDocument })
    const {
      MockWebSocket,
      instances,
      intervalMock,
      manager,
      timerProxy,
      timerModel,
      compatibility,
      uiBridge,
      decodeSentHeartbeatCounter,
    } = env

    try {
      compatibility.init()
      for (const cb of [...(docListeners.get('visibilitychange') ?? [])]) {
        cb({ hidden: true })
      }
      assert.equal(compatibility.getIsGameHidden(), true)

      timerProxy.init()
      timerModel.init()
      manager.init()

      const ws1 = instances[0]
      ws1.readyState = MockWebSocket.OPEN
      ws1.emit('open')
      assert.equal(ws1.sent.length, 0)
      assert.equal(intervalMock.getHeartbeatIntervals().length, 0)

      mockDocument.hidden = false
      for (const cb of [...(docListeners.get('visibilitychange') ?? [])]) {
        cb({ hidden: false })
      }
      assert.equal(intervalMock.getHeartbeatIntervals().length, 1)
      assert.equal(ws1.sent.length, 1)
      assert.equal(decodeSentHeartbeatCounter(ws1.sent[0]), 0)
    } finally {
      timerModel.resetForTest()
      compatibility.resetForTest()
      uiBridge.resetHandler()
    }
  }
})

test('Timer_TimerModel.init() is idempotent and resetForTest() cleans up intervals and notification listeners', async () => {
  const env = await createHeartbeatEnv()
  const {
    MockWebSocket,
    instances,
    intervalMock,
    manager,
    timerProxy,
    timerModel,
    dispatcher,
    uiBridge,
    decodeSentHeartbeatCounter,
    emitServerHeartbeat,
  } = env

  try {
    timerProxy.init()
    timerModel.init()
    timerModel.init()

    assert.equal(intervalMock.intervals.size, 1)
    assert.equal([...intervalMock.intervals.values()][0].delay, 1000)

    manager.init()
    const ws1 = instances[0]
    ws1.readyState = MockWebSocket.OPEN
    ws1.emit('open')
    assert.equal(intervalMock.intervals.size, 2)
    emitServerHeartbeat(ws1, 0, 1700003000)
    await flushMicrotasks()
    assert.equal(timerModel.getServerTimestamp(), 1700003000)

    timerModel.resetForTest()
    assert.equal(intervalMock.intervals.size, 0)
    assert.equal(timerModel.getServerTimestamp(), 0)

    // Dispatched lifecycle events after reset must have no effect.
    const sentBefore = ws1.sent.length
    dispatcher.dispatch('NetworkConnected')
    dispatcher.dispatch('GameHidden')
    dispatcher.dispatch('GameShown')
    assert.equal(intervalMock.intervals.size, 0)
    assert.equal(ws1.sent.length, sentBefore)

    // Re-initializing after reset restores normal heartbeat behavior.
    timerModel.init()
    assert.equal(intervalMock.intervals.size, 1)
    assert.equal([...intervalMock.intervals.values()][0].delay, 1000)

    // Simulate a fresh connection after re-init (ws1 was already open when init() ran).
    dispatcher.dispatch('NetworkConnected')
    assert.equal(intervalMock.getHeartbeatIntervals().length, 1)
    assert.equal(ws1.sent.length, sentBefore + 1)
    assert.equal(decodeSentHeartbeatCounter(ws1.sent.at(-1)), 0)
  } finally {
    timerModel.resetForTest()
    uiBridge.resetHandler()
  }
})

test('Timer_TimerModel exposes frozen TimerSnapshot, deduplicates <=3s drift, syncs before TimeTick, and clears listeners on resetForTest()', async () => {
  const env = await createHeartbeatEnv()
  const {
    MockWebSocket,
    instances,
    intervalMock,
    manager,
    timerProxy,
    timerModel,
    dispatcher,
    uiBridge,
    emitServerHeartbeat,
  } = env

  const snapshots = []
  const timeTickObservedTimestamps = []
  const toPlain = value => JSON.parse(JSON.stringify(value))
  const onTimeTick = () => {
    timeTickObservedTimestamps.push(timerModel.getSnapshot().serverTimestamp)
  }
  dispatcher.addEventListener('TimeTick', onTimeTick)

  try {
    const initial = timerModel.getSnapshot()
    assert.equal(Object.isFrozen(initial), true)
    assert.deepEqual(toPlain(initial), {
      serverTimestamp: 0,
      isSynced: false,
      revision: 0,
    })

    const unsub1 = timerModel.subscribe(snap => snapshots.push(['l1', snap]))
    const unsub2 = timerModel.subscribe(snap => snapshots.push(['l2', snap]))

    timerProxy.init()
    timerModel.init()
    manager.init()

    // 1s tick before first sync must not notify or bump revision.
    intervalMock.fireServerTimeTick()
    assert.equal(snapshots.length, 0)
    assert.equal(Object.is(timerModel.getSnapshot(), initial), true)

    const ws1 = instances[0]
    ws1.readyState = MockWebSocket.OPEN
    ws1.emit('open')

    // First heartbeat sync updates snapshot and notifies subscribers.
    emitServerHeartbeat(ws1, 0, 1700000000)
    await flushMicrotasks()
    const afterFirstSync = timerModel.getSnapshot()
    assert.equal(Object.isFrozen(afterFirstSync), true)
    assert.deepEqual(toPlain(afterFirstSync), {
      serverTimestamp: 1700000000,
      isSynced: true,
      revision: 1,
    })
    assert.equal(snapshots.length, 2)
    assert.equal(Object.is(snapshots[0][1], afterFirstSync), true)
    assert.equal(Object.is(snapshots[1][1], afterFirstSync), true)

    // 1s tick updates snapshot BEFORE TimeTick dispatch.
    intervalMock.fireServerTimeTick()
    const afterTick = timerModel.getSnapshot()
    assert.deepEqual(toPlain(afterTick), {
      serverTimestamp: 1700000001,
      isSynced: true,
      revision: 2,
    })
    assert.deepEqual(timeTickObservedTimestamps, [1700000001])
    assert.equal(snapshots.length, 4)

    // Drift <= 3s (+3 and -3) produces zero notifications and keeps identical snapshot ref.
    intervalMock.fireHeartbeatTick()
    emitServerHeartbeat(ws1, 1, 1700000004)
    await flushMicrotasks()
    assert.equal(Object.is(timerModel.getSnapshot(), afterTick), true)
    assert.equal(snapshots.length, 4)

    intervalMock.fireHeartbeatTick()
    emitServerHeartbeat(ws1, 2, 1699999998)
    await flushMicrotasks()
    assert.equal(Object.is(timerModel.getSnapshot(), afterTick), true)
    assert.equal(snapshots.length, 4)

    // Unsubscribe is idempotent and stops further notifications for l1 only.
    unsub1()
    unsub1()

    // Drift > 3s (+10) corrects timestamp and notifies remaining subscriber l2.
    intervalMock.fireHeartbeatTick()
    emitServerHeartbeat(ws1, 3, 1700000011)
    await flushMicrotasks()
    const afterCorrection = timerModel.getSnapshot()
    assert.deepEqual(toPlain(afterCorrection), {
      serverTimestamp: 1700000011,
      isSynced: true,
      revision: 3,
    })
    assert.equal(snapshots.length, 5)
    assert.equal(snapshots[4][0], 'l2')
    assert.equal(Object.is(snapshots[4][1], afterCorrection), true)

    // resetForTest() resets snapshot and clears all listeners.
    timerModel.resetForTest()
    const afterReset = timerModel.getSnapshot()
    assert.deepEqual(toPlain(afterReset), {
      serverTimestamp: 0,
      isSynced: false,
      revision: 0,
    })
    assert.equal(Object.is(afterReset, initial), true)

    const postResetSnapshots = []
    const unsub3 = timerModel.subscribe(snap => postResetSnapshots.push(snap))

    timerModel.init()
    dispatcher.dispatch('NetworkConnected')
    emitServerHeartbeat(ws1, 0, 1700005000)
    await flushMicrotasks()
    // Pre-reset listener l2 must NOT fire after resetForTest().
    assert.equal(snapshots.length, 5)
    assert.equal(postResetSnapshots.length, 1)
    assert.deepEqual(toPlain(postResetSnapshots[0]), {
      serverTimestamp: 1700005000,
      isSynced: true,
      revision: 1,
    })

    unsub2()
    unsub3()
  } finally {
    dispatcher.removeEventListener('TimeTick', onTimeTick)
    timerModel.resetForTest()
    uiBridge.resetHandler()
  }
})
