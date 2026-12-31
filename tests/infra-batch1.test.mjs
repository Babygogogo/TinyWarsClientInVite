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

function frameBytes(requestId, payload) {
  const frame = new Uint8Array(4 + payload.byteLength)
  new DataView(frame.buffer, frame.byteOffset, 4).setUint32(0, requestId, true)
  frame.set(payload, 4)
  return frame.buffer
}

function readFrameRequestId(frame) {
  return new DataView(frame.buffer, frame.byteOffset, 4).getUint32(0, true)
}

test('WebsocketConnection wraps native WebSocket with tw-rpc-v1 framing, deduplicates error+close, and cleans up on destroy', async () => {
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
    callbackOnConnectionData: (_c, requestId, container) => events.push(['data', requestId, container.getMessageData()?.getSchemaName()]),
  })

  assert.equal(conn.isConnected, false)
  conn.connect('ws://example.test/ws')
  assert.equal(instances.length, 1)
  const ws = instances[0]
  assert.equal(ws.binaryType, 'arraybuffer')
  assert.deepEqual(Array.from(ws.protocols), ['tw-rpc-v1'])

  ws.readyState = MockWebSocket.OPEN
  ws.emit('open')
  assert.equal(conn.isConnected, true)
  assert.equal(conn.hasOpened, true)

  const outBytes = new Uint8Array([1, 2, 3])
  conn.sendFrame(42, outBytes)
  assert.equal(ws.sent.length, 1)
  assert.deepEqual(Array.from(ws.sent[0]), [42, 0, 0, 0, 1, 2, 3])

  const payload = MessageContainer.fromJson({ MsgCommonHeartbeat: { s: { counter: 1, timestamp: 123 } } }).encode()
  ws.emit('message', { data: frameBytes(42, payload) })

  // Native WebSocket often fires error followed by close; only the first termination event fires upstream.
  ws.emit('error')
  ws.emit('close')
  assert.equal(conn.isConnected, false)
  assert.equal(ws.closeCalls, 1)
  assert.deepEqual(events, ['open', ['data', 42, 'MsgCommonHeartbeat'], 'error'])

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
  conn2.sendFrame(1, new Uint8Array([9]))
  assert.equal(ws2.sent.length, 0)
  ws2.emit('open')
  ws2.emit('close')
  assert.deepEqual(events, ['open', ['data', 42, 'MsgCommonHeartbeat'], 'error'])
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

  try {
    manager.setReconnectRandomForTest(() => 0.5)
    const feedbackCalls = []
    manager.setFeedbackHandler({
      onSendWhileDisconnected: () => feedbackCalls.push(['disconnectedSend']),
      onConnected: () => feedbackCalls.push(['connected']),
      onReconnecting: () => feedbackCalls.push(['reconnecting']),
      onServerError: code => feedbackCalls.push(['serverError', code]),
    })

    // 1. Request while disconnected triggers onSendWhileDisconnected and resolves notConnected.
    const offlineRes = await manager.request('MsgCommonHeartbeat', c => c.setCounter(0))
    assert.deepEqual({ ...offlineRes }, { ok: false, reason: 'notConnected' })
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

    // 4. Server error callback filtering: normal error triggers onServerError, RequestTooFrequent & silentErrorToast do not.
    const pNormal = manager.request('MsgUserLogin', () => {})
    const normalReqId = readFrameRequestId(openWs.sent.at(-1))
    openWs.emit('message', {
      data: frameBytes(normalReqId, MessageContainer.fromJson({
        MsgUserLogin: { s: { errorCode: ServerErrorCode.ExeUserLogin_DoExecute_0001 } },
      }).encode()),
    })
    const rNormal = await pNormal
    assert.equal(rNormal.ok, false)
    assert.equal(rNormal.reason, 'serverError')
    assert.equal(rNormal.errorCode, ServerErrorCode.ExeUserLogin_DoExecute_0001)

    const pFreq = manager.request('MsgUserLogin', () => {})
    const freqReqId = readFrameRequestId(openWs.sent.at(-1))
    openWs.emit('message', {
      data: frameBytes(freqReqId, MessageContainer.fromJson({
        MsgUserLogin: { s: { errorCode: ServerErrorCode.Common_RequestTooFrequent_0001 } },
      }).encode()),
    })
    await pFreq

    const pSilent = manager.request('MsgMpwCommonHandleBoot', () => {}, { silentErrorToast: true })
    const silentReqId = readFrameRequestId(openWs.sent.at(-1))
    openWs.emit('message', {
      data: frameBytes(silentReqId, MessageContainer.fromJson({
        MsgMpwCommonHandleBoot: { s: { errorCode: ServerErrorCode.ExeUserLogin_DoExecute_0001 } },
      }).encode()),
    })
    await pSilent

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

    // 6. Receiving MsgCommonServerDisconnect (requestId=0) disables auto-reconnect and cancels any pending timer on close.
    const kickedWs = instances[instances.length - 1]
    kickedWs.readyState = MockWebSocket.OPEN
    kickedWs.emit('open')
    const disconnectBytes = MessageContainer.fromJson({ MsgCommonServerDisconnect: { s: {} } }).encode()
    kickedWs.emit('message', { data: frameBytes(0, disconnectBytes) })
    assert.equal(manager.checkCanAutoReconnect(), false)
    kickedWs.emit('close')
    assert.equal(scheduled.size, 0)
  } finally {
    manager.setReconnectRandomForTest(null)
    manager.setFeedbackHandler(null)
  }
})

test('Helpers_FrameScheduler uses rAF when available, falls back to setTimeout, and cancels idempotently', async () => {
  // Path A: requestAnimationFrame available
  {
    let perfNow = 100
    let nextId = 0
    const rafQueue = new Map()
    const load = await loadInternalModules({
      performance: { now: () => perfNow },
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
    perfNow = 116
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

test('CommonModel startUnitAnimationTick and stopUnitAnimationTick are idempotent and dispatch ticks cleanly', async () => {
  let now = 1440
  let nextId = 0
  const rafQueue = new Map()
  const load = await loadInternalModules({
    performance: { now: () => now },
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
    cb1(1440)
    assert.equal(unitTicks, 1)
    assert.equal(flashTicks, 1)
    assert.equal(commonModel.getIsUnitFlashVisible(), true)
    assert.equal(rafQueue.size, 1)

    // Second frame with unchanged visibility does not re-fire UnitFlashTick
    const [id2, cb2] = [...rafQueue.entries()][0]
    rafQueue.delete(id2)
    cb2(1440)
    assert.equal(unitTicks, 1)
    assert.equal(flashTicks, 1)

    // stopUnitAnimationTick resets flash visibility and emits UnitFlashTick
    commonModel.stopUnitAnimationTick()
    assert.equal(commonModel.getIsUnitFlashVisible(), false)
    assert.equal(flashTicks, 2)
    commonModel.stopUnitAnimationTick()
    assert.equal(flashTicks, 2)
    assert.equal(commonModel.getIsUnitAnimationTicking(), false)
    assert.equal(rafQueue.size, 0)
  } finally {
    commonModel.stopUnitAnimationTick()
    dispatcher.removeEventListener('UnitAnimationTick', onUnit)
    dispatcher.removeEventListener('UnitFlashTick', onFlash)
  }
})

test('Helpers_AssetLoader excludes bundled config bins via negative glob, resolves virtual paths, safely handles empty glob, HTTP failures, and ArrayBuffer responses', async () => {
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
  assert.equal(assetLoader.getAssetUrl('resource/assets/sound/effect/attack.m4a'), '')
  assert.equal(await assetLoader.fetchBinary('resource/assets/sound/effect/attack.m4a'), null)
  assert.equal(fetchCalls.length, 0)

  // Verify exact Vite glob patterns (including negative config/*.bin exclusion) and fetch handling.
  const compiled = ts.transpileModule(readFileSync(path.join(srcDir, 'helpers', 'AssetLoader.ts'), 'utf8'), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2023,
      module: ts.ModuleKind.ESNext,
      verbatimModuleSyntax: true,
    },
  }).outputText
  const warnings = []
  const errors = []
  const globCalls = []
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
      meta.glob = (patterns, opts) => {
        globCalls.push({ patterns, opts })
        return {
          '../assets/resource/assets/sound/effect/attack.m4a': { default: '/assets/attack-hash.m4a' },
          '../assets/resource/assets/ui/sample.png': { default: '/assets/sample-hash.png' },
        }
      }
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

  assert.equal(globCalls.length, 1)
  assert.deepEqual(Array.from(globCalls[0].patterns), [
    '../assets/**/*.*',
    '!../assets/resource/config/*.bin',
    '!../assets/resource/AllSkins.json',
  ])
  assert.deepEqual({ ...globCalls[0].opts }, {
    query: '?url',
    eager: true,
  })
  assert.equal(mod.namespace.getAssetUrl('resource/config/FullConfigB0000000.bin'), '')
  assert.equal(mod.namespace.getAssetUrl('resource/AllSkins.json'), '')
  assert.equal(mod.namespace.getAssetUrl('resource/assets/ui/sample.png'), '/assets/sample-hash.png')
  assert.equal(mod.namespace.getAssetUrl('/resource/assets/sound/effect/attack.m4a'), '/assets/attack-hash.m4a')

  const okBuf = await mod.namespace.fetchBinary('resource/assets/ui/sample.png')
  assert.deepEqual(Array.from(new Uint8Array(okBuf)), [7, 8])

  mockResponse = { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) }
  assert.equal(await mod.namespace.fetchBinary('resource/assets/ui/sample.png'), null)
  assert.equal(errors.length, 1)

  mockResponse = Promise.reject(new Error('network down'))
  const loadErr = await mod.namespace.fetchBinary('resource/assets/sound/effect/attack.m4a')
  assert.equal(loadErr, null)
  assert.equal(errors.length, 2)
  assert.deepEqual(fetchCalls, [
    '/assets/sample-hash.png',
    '/assets/sample-hash.png',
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

function createMemoryStorage() {
  const map = new Map()
  return {
    map,
    storage: {
      getItem: key => (map.has(key) ? map.get(key) : null),
      setItem: (key, value) => { map.set(key, String(value)) },
      removeItem: key => { map.delete(key) },
    },
  }
}

async function withMockHostCookieDocument(fn) {
  const jar = new Map()
  const hadOwn = Object.prototype.hasOwnProperty.call(globalThis, 'document')
  const prevDescriptor = hadOwn ? Object.getOwnPropertyDescriptor(globalThis, 'document') : undefined
  const mockDocument = {
    get cookie() {
      return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
    },
    set cookie(raw) {
      const parts = String(raw).split(';')
      const firstEq = parts[0].indexOf('=')
      if (firstEq < 0) return
      const name = parts[0].slice(0, firstEq).trim()
      const value = parts[0].slice(firstEq + 1).trim()
      let expired = false
      for (const attr of parts.slice(1)) {
        const attrEq = attr.indexOf('=')
        if (attrEq < 0) continue
        const attrName = attr.slice(0, attrEq).trim().toLowerCase()
        const attrValue = attr.slice(attrEq + 1).trim()
        if (attrName === 'expires') {
          const parsed = Date.parse(attrValue)
          if (!Number.isNaN(parsed) && parsed <= Date.now()) {
            expired = true
          }
        }
      }
      if (expired) {
        jar.delete(name)
      } else {
        jar.set(name, value)
      }
    },
  }

  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    writable: true,
    value: mockDocument,
  })
  try {
    await fn(jar)
  } finally {
    if (hadOwn && prevDescriptor) {
      Object.defineProperty(globalThis, 'document', prevDescriptor)
    } else {
      delete globalThis.document
    }
  }
}

test('LocalData_Storage uses native localStorage and falls back to Helpers_Cookies when unavailable or throwing', async () => {
  await withMockHostCookieDocument(async jar => {
    // Path 1: window.localStorage
    {
      const { map, storage } = createMemoryStorage()
      const load = await loadInternalModules({
        window: { URL, Number, GAME_VERSION: 'Test', localStorage: storage },
        localStorage: undefined,
      })
      const localStorageModule = await load(path.join(srcDir, 'localData', 'Storage.ts'))

      localStorageModule.setSilentLoginToken('tok-1')
      assert.equal(map.get('TinyWarsStorage_Test_SilentLoginToken'), 'tok-1')
      assert.equal(localStorageModule.getSilentLoginToken(), 'tok-1')
      localStorageModule.clearSilentLoginToken()
      assert.equal(localStorageModule.getSilentLoginToken(), null)

      // Session token storage & legacy password purge
      assert.equal('setPassword' in localStorageModule, false)
      assert.equal('getPassword' in localStorageModule, false)
      assert.equal('setIsRememberPassword' in localStorageModule, false)
      assert.equal('getIsRememberPassword' in localStorageModule, false)
      assert.equal(localStorageModule.getIsRememberSession(), true)
      localStorageModule.setIsRememberSession(false)
      assert.equal(localStorageModule.getIsRememberSession(), false)
      localStorageModule.setSavedSessionToken('sess-abc')
      localStorageModule.setSavedSessionAccount('alice1')
      assert.equal(localStorageModule.getSavedSessionToken(), 'sess-abc')
      assert.equal(localStorageModule.getSavedSessionAccount(), 'alice1')
      localStorageModule.clearSavedSessionToken()
      localStorageModule.clearSavedSessionAccount()
      assert.equal(localStorageModule.getSavedSessionToken(), null)
      assert.equal(localStorageModule.getSavedSessionAccount(), null)
      map.set('TinyWarsStorage_Test_Password', 'legacy-plain')
      map.set('TinyWarsStorage_Test_RememberPassword', '1')
      localStorageModule.purgeLegacyPassword()
      assert.equal(map.has('TinyWarsStorage_Test_Password'), false)
      assert.equal(map.has('TinyWarsStorage_Test_RememberPassword'), false)

      localStorageModule.setScreenRotation(2)
      assert.equal(localStorageModule.getScreenOrientation(), 2)

      localStorageModule.setSoundMainVolume(0.75)
      assert.equal(localStorageModule.getSoundMainVolume(), 0.75)

      assert.equal(jar.size, 0)
    }

    // Path 2: globalThis.localStorage fallback when window.localStorage is absent
    {
      const { map, storage } = createMemoryStorage()
      const load = await loadInternalModules({
        window: { URL, Number, GAME_VERSION: 'Test' },
        localStorage: storage,
      })
      const localStorageModule = await load(path.join(srcDir, 'localData', 'Storage.ts'))

      localStorageModule.setSilentLoginToken('global-tok')
      assert.equal(map.get('TinyWarsStorage_Test_SilentLoginToken'), 'global-tok')
      assert.equal(localStorageModule.getSilentLoginToken(), 'global-tok')
      assert.equal(jar.size, 0)
    }

    // Path 3: missing localStorage -> Helpers_Cookies fallback
    {
      jar.clear()
      const load = await loadInternalModules({
        window: { URL, Number, GAME_VERSION: 'Test' },
        localStorage: undefined,
      })
      const localStorageModule = await load(path.join(srcDir, 'localData', 'Storage.ts'))

      localStorageModule.setSilentLoginToken('cookie-tok')
      assert.equal(jar.get('TinyWarsStorage_Test_SilentLoginToken'), 'cookie-tok')
      assert.equal(localStorageModule.getSilentLoginToken(), 'cookie-tok')
      localStorageModule.clearSilentLoginToken()
      assert.equal(localStorageModule.getSilentLoginToken(), null)

      localStorageModule.setScreenRotation(3)
      assert.equal(localStorageModule.getScreenOrientation(), 3)

      localStorageModule.setSoundMainVolume(0.5)
      assert.equal(localStorageModule.getSoundMainVolume(), 0.5)
    }

    // Path 4a: throwing localStorage methods -> Helpers_Cookies fallback
    {
      jar.clear()
      const throwingStorage = {
        getItem: () => { throw new Error('QuotaExceededError') },
        setItem: () => { throw new Error('QuotaExceededError') },
        removeItem: () => { throw new Error('QuotaExceededError') },
      }
      const load = await loadInternalModules({
        window: { URL, Number, GAME_VERSION: 'Test', localStorage: throwingStorage },
        localStorage: undefined,
      })
      const localStorageModule = await load(path.join(srcDir, 'localData', 'Storage.ts'))

      localStorageModule.setSilentLoginToken('throw-tok')
      assert.equal(localStorageModule.getSilentLoginToken(), 'throw-tok')
      localStorageModule.clearSilentLoginToken()
      assert.equal(localStorageModule.getSilentLoginToken(), null)

      localStorageModule.setScreenRotation(1)
      assert.equal(localStorageModule.getScreenOrientation(), 1)

      localStorageModule.setSoundMainVolume(0.6)
      assert.equal(localStorageModule.getSoundMainVolume(), 0.6)
    }

    // Path 4b: throwing window.localStorage getter -> Helpers_Cookies fallback
    {
      jar.clear()
      const throwingWindow = { URL, Number, GAME_VERSION: 'Test' }
      Object.defineProperty(throwingWindow, 'localStorage', {
        configurable: true,
        get() {
          throw new Error('SecurityError')
        },
      })
      const load = await loadInternalModules({
        window: throwingWindow,
        localStorage: undefined,
      })
      const localStorageModule = await load(path.join(srcDir, 'localData', 'Storage.ts'))

      localStorageModule.setSilentLoginToken('sec-tok')
      assert.equal(localStorageModule.getSilentLoginToken(), 'sec-tok')
      localStorageModule.clearSilentLoginToken()
      assert.equal(localStorageModule.getSilentLoginToken(), null)
    }
  })
})

test('Timer_TimerModel orders tick callbacks by priority, yields in checkAndCallLater, waits via setTimeout, and manages heartbeat interval lifecycle', async () => {
  // Context A: rAF available
  {
    let fakeNow = 1000
    class MockDate extends globalThis.Date {
      static now() {
        return fakeNow
      }
    }

    let nextRafId = 0
    const rafQueue = new Map()
    let nextTimeoutId = 0
    const timeoutQueue = new Map()
    let nextIntervalId = 0
    const intervalQueue = new Map()

    const load = await loadInternalModules({
      Date: MockDate,
      performance: { now: () => 500 },
      requestAnimationFrame: cb => {
        const id = ++nextRafId
        rafQueue.set(id, cb)
        return id
      },
      cancelAnimationFrame: id => {
        rafQueue.delete(id)
      },
      setTimeout: (cb, delay) => {
        const id = ++nextTimeoutId
        timeoutQueue.set(id, { cb, delay })
        return id
      },
      clearTimeout: id => {
        timeoutQueue.delete(id)
      },
      setInterval: (cb, delay) => {
        const id = ++nextIntervalId
        intervalQueue.set(id, { cb, delay })
        return id
      },
      clearInterval: id => {
        intervalQueue.delete(id)
      },
    })
    const timerModel = await load(path.join(srcDir, 'timer', 'TimerModel.ts'))
    const dispatcher = await load(path.join(srcDir, 'notifications', 'Dispatcher.ts'))

    // 1. checkAndCallLater with rAF
    let p1Settled = false
    const p1 = timerModel.checkAndCallLater(13).then(() => { p1Settled = true })
    assert.equal(p1Settled, false)
    assert.equal(rafQueue.size, 1)
    fakeNow = 1020
    const [rafId1, rafCb1] = [...rafQueue.entries()][0]
    rafQueue.delete(rafId1)
    rafCb1(fakeNow)
    await p1
    assert.equal(p1Settled, true)

    fakeNow = 1025
    await timerModel.checkAndCallLater(13)
    assert.equal(rafQueue.size, 0)

    fakeNow = 1040
    const p2 = timerModel.checkAndCallLater(13)
    assert.equal(rafQueue.size, 1)
    const [rafId2, rafCb2] = [...rafQueue.entries()][0]
    rafQueue.delete(rafId2)
    rafCb2(fakeNow)
    await p2

    // 2. addTickCallback priority ordering & deduplication
    const tickCalls = []
    const cbLow = ts => tickCalls.push(`low:${ts}`)
    const cbHigh = ts => tickCalls.push(`high:${ts}`)
    const cbMid = ts => tickCalls.push(`mid:${ts}`)
    timerModel.addTickCallback(cbLow, -1)
    timerModel.addTickCallback(cbHigh, 10)
    timerModel.addTickCallback(cbMid, 0)
    timerModel.addTickCallback(cbLow, 20)
    assert.equal(rafQueue.size, 1)

    const [loopRafId, loopRafCb] = [...rafQueue.entries()][0]
    rafQueue.delete(loopRafId)
    loopRafCb(500)
    assert.deepEqual(tickCalls, ['low:500', 'high:500', 'mid:500'])

    // 3. wait via setTimeout
    let waitSettled = false
    const pw = timerModel.wait(250).then(() => { waitSettled = true })
    assert.equal(waitSettled, false)
    assert.equal(timeoutQueue.size, 1)
    const [waitId, waitEntry] = [...timeoutQueue.entries()][0]
    assert.equal(waitEntry.delay, 250)
    timeoutQueue.delete(waitId)
    waitEntry.cb()
    await pw
    assert.equal(waitSettled, true)

    // 4. Heartbeat interval lifecycle
    timerModel.init()
    assert.equal(intervalQueue.size, 1)
    assert.equal([...intervalQueue.values()][0].delay, 1000)

    dispatcher.dispatch('NetworkConnected')
    assert.equal(intervalQueue.size, 2)
    assert.deepEqual([...intervalQueue.values()].map(v => v.delay), [1000, 10000])

    dispatcher.dispatch('NetworkConnected')
    assert.equal(intervalQueue.size, 2)
    assert.deepEqual([...intervalQueue.values()].map(v => v.delay), [1000, 10000])

    dispatcher.dispatch('NetworkDisconnected')
    assert.equal(intervalQueue.size, 1)
    assert.deepEqual([...intervalQueue.values()].map(v => v.delay), [1000])
  }

  // Context B: checkAndCallLater setTimeout(0) fallback when rAF is absent
  {
    let fakeNow = 1000
    class MockDate extends globalThis.Date {
      static now() {
        return fakeNow
      }
    }

    let nextTimeoutId = 0
    const timeoutQueue = new Map()
    const load = await loadInternalModules({
      Date: MockDate,
      setTimeout: (cb, delay) => {
        const id = ++nextTimeoutId
        timeoutQueue.set(id, { cb, delay })
        return id
      },
      clearTimeout: id => {
        timeoutQueue.delete(id)
      },
    })
    const timerModel = await load(path.join(srcDir, 'timer', 'TimerModel.ts'))

    const p1 = timerModel.checkAndCallLater(13)
    assert.equal(timeoutQueue.size, 1)
    const [tId, tEntry] = [...timeoutQueue.entries()][0]
    assert.equal(tEntry.delay, 0)
    fakeNow = 1020
    timeoutQueue.delete(tId)
    tEntry.cb()
    await p1

    fakeNow = 1025
    await timerModel.checkAndCallLater(13)
    assert.equal(timeoutQueue.size, 0)
  }
})
