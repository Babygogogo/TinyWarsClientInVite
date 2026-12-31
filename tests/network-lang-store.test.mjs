import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import ts from 'typescript'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

function createMockWebSocketClass(options = {}) {
  const instances = []
  class MockWebSocket {
    static CONNECTING = 0
    static OPEN = 1
    static CLOSING = 2
    static CLOSED = 3

    constructor(url, protocols) {
      if (options.throwOnConstruct?.(url, instances.length)) {
        throw new Error('WebSocket construct failed')
      }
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

test('AppSessions_NetworkStore maintains frozen snapshots, skips no-op updates, clears nullable fields, and resets cleanly', async () => {
  const load = await loadInternalModules()
  const store = await load(path.join(srcDir, 'appSessions', 'NetworkStore.ts'))

  store.reset()
  const s0 = store.getSnapshot()
  assert.equal(Object.isFrozen(s0), true)
  assert.equal(Object.isFrozen(s0.disabledReactSlices), true)
  assert.deepEqual(
    {
      status: s0.status,
      isConnected: s0.isConnected,
      canAutoReconnect: s0.canAutoReconnect,
      reconnectAttemptCount: s0.reconnectAttemptCount,
      nextRetryDelayMs: s0.nextRetryDelayMs,
      hasEverConnected: s0.hasEverConnected,
      disconnectReason: s0.disconnectReason,
      healthProbeStatus: s0.healthProbeStatus,
      nextHealthProbeDelayMs: s0.nextHealthProbeDelayMs,
      clientCompatibilityStatus: s0.clientCompatibilityStatus,
      clientCompatibilityReason: s0.clientCompatibilityReason,
      requiredMinClientVersion: s0.requiredMinClientVersion,
      serverProtocolVersion: s0.serverProtocolVersion,
      disabledReactSlices: Array.from(s0.disabledReactSlices),
      maintenanceNotice: s0.maintenanceNotice,
      revision: s0.revision,
    },
    {
      status: 'idle',
      isConnected: false,
      canAutoReconnect: true,
      reconnectAttemptCount: 0,
      nextRetryDelayMs: null,
      hasEverConnected: false,
      disconnectReason: 'none',
      healthProbeStatus: 'idle',
      nextHealthProbeDelayMs: null,
      clientCompatibilityStatus: 'ok',
      clientCompatibilityReason: 'none',
      requiredMinClientVersion: null,
      serverProtocolVersion: null,
      disabledReactSlices: [],
      maintenanceNotice: null,
      revision: 0,
    },
  )
  assert.equal(store.getSnapshot(), s0)

  const seen = []
  const unsub = store.subscribe(snap => seen.push(snap))

  // No-op patch (including explicit null matching existing null) must not bump revision or notify.
  const same0 = store.updateState({})
  const same1 = store.updateState({
    status: 'idle',
    nextRetryDelayMs: null,
    disconnectReason: 'none',
    healthProbeStatus: 'idle',
    nextHealthProbeDelayMs: null,
  })
  assert.equal(same0, s0)
  assert.equal(same1, s0)
  assert.equal(seen.length, 0)

  const s1 = store.updateState({
    status: 'reconnecting',
    reconnectAttemptCount: 2,
    nextRetryDelayMs: 2000,
  })
  assert.equal(Object.isFrozen(s1), true)
  assert.equal(s1.revision, 1)
  assert.equal(s1.nextRetryDelayMs, 2000)
  assert.equal(s1.reconnectAttemptCount, 2)
  assert.equal(seen.length, 1)
  assert.equal(seen[0], s1)

  // Same values again -> no notification.
  const same2 = store.updateState({
    status: 'reconnecting',
    reconnectAttemptCount: 2,
    nextRetryDelayMs: 2000,
  })
  assert.equal(same2, s1)
  assert.equal(seen.length, 1)

  // Explicit null must overwrite numeric nextRetryDelayMs (not treated as undefined/??).
  const s2 = store.updateState({ nextRetryDelayMs: null })
  assert.equal(s2.revision, 2)
  assert.equal(s2.nextRetryDelayMs, null)
  assert.equal(s2.status, 'reconnecting')
  assert.equal(seen.length, 2)
  assert.equal(seen[1], s2)

  // New disconnectReason / healthProbeStatus / nextHealthProbeDelayMs fields participate in dedupe and explicit null clearing.
  const sProbe = store.updateState({
    disconnectReason: 'serverMaintenance',
    healthProbeStatus: 'probing',
    nextHealthProbeDelayMs: 5000,
  })
  assert.equal(sProbe.revision, 3)
  assert.equal(sProbe.disconnectReason, 'serverMaintenance')
  assert.equal(sProbe.healthProbeStatus, 'probing')
  assert.equal(sProbe.nextHealthProbeDelayMs, 5000)
  assert.equal(
    store.updateState({
      disconnectReason: 'serverMaintenance',
      healthProbeStatus: 'probing',
      nextHealthProbeDelayMs: 5000,
    }),
    sProbe,
  )
  const sProbeCleared = store.updateState({ nextHealthProbeDelayMs: null })
  assert.equal(sProbeCleared.revision, 4)
  assert.equal(sProbeCleared.nextHealthProbeDelayMs, null)
  assert.equal(sProbeCleared.healthProbeStatus, 'probing')
  assert.equal(seen.length, 4)

  // Client compatibility fields participate in dedupe and explicit null clearing.
  const sCompat = store.updateState({
    clientCompatibilityStatus: 'updateRecommended',
    clientCompatibilityReason: 'minClientVersion',
    requiredMinClientVersion: '26.1230.0001',
    serverProtocolVersion: 2,
  })
  assert.equal(sCompat.revision, 5)
  assert.equal(sCompat.clientCompatibilityStatus, 'updateRecommended')
  assert.equal(sCompat.clientCompatibilityReason, 'minClientVersion')
  assert.equal(sCompat.requiredMinClientVersion, '26.1230.0001')
  assert.equal(sCompat.serverProtocolVersion, 2)
  assert.equal(
    store.updateState({
      clientCompatibilityStatus: 'updateRecommended',
      clientCompatibilityReason: 'minClientVersion',
      requiredMinClientVersion: '26.1230.0001',
      serverProtocolVersion: 2,
    }),
    sCompat,
  )
  const sCompatCleared = store.updateState({
    requiredMinClientVersion: null,
    serverProtocolVersion: null,
  })
  assert.equal(sCompatCleared.revision, 6)
  assert.equal(sCompatCleared.requiredMinClientVersion, null)
  assert.equal(sCompatCleared.serverProtocolVersion, null)
  assert.equal(seen.length, 6)

  // disabledReactSlices deduplicates equal arrays (no revision bump), freezes copies, and clears to empty.
  assert.equal(store.updateState({ disabledReactSlices: [] }), sCompatCleared)
  const sDisabled = store.updateState({ disabledReactSlices: ['lobby', 'settings'] })
  assert.equal(sDisabled.revision, 7)
  assert.equal(Object.isFrozen(sDisabled.disabledReactSlices), true)
  assert.deepEqual(Array.from(sDisabled.disabledReactSlices), ['lobby', 'settings'])
  assert.equal(store.updateState({ disabledReactSlices: ['lobby', 'settings'] }), sDisabled)
  const sDisabledCleared = store.updateState({ disabledReactSlices: [] })
  assert.equal(sDisabledCleared.revision, 8)
  assert.deepEqual(Array.from(sDisabledCleared.disabledReactSlices), [])
  assert.equal(seen.length, 8)

  // maintenanceNotice freezes nested copy, deduplicates equal values (no revision bump), updates on change, and clears explicitly to null.
  assert.equal(store.updateState({ maintenanceNotice: null }), sDisabledCleared)
  const notice1 = {
    messageZh: '维护通知',
    messageEn: 'Maintenance notice',
    messageEs: 'Aviso de mantenimiento',
    estimatedEndTimestamp: 1_700_003_600,
  }
  const sNotice = store.updateState({ maintenanceNotice: notice1 })
  assert.equal(sNotice.revision, 9)
  assert.equal(Object.isFrozen(sNotice.maintenanceNotice), true)
  assert.notEqual(sNotice.maintenanceNotice, notice1)
  assert.deepEqual({ ...sNotice.maintenanceNotice }, notice1)
  assert.equal(store.updateState({ maintenanceNotice: { ...notice1 } }), sNotice)
  const sNoticeUpdated = store.updateState({
    maintenanceNotice: { ...notice1, estimatedEndTimestamp: null },
  })
  assert.equal(sNoticeUpdated.revision, 10)
  assert.equal(sNoticeUpdated.maintenanceNotice.estimatedEndTimestamp, null)
  const sNoticeCleared = store.updateState({ maintenanceNotice: null })
  assert.equal(sNoticeCleared.revision, 11)
  assert.equal(sNoticeCleared.maintenanceNotice, null)
  assert.equal(seen.length, 11)

  // Idempotent unsubscribe.
  unsub()
  unsub()
  const s3 = store.updateState({ status: 'connected', isConnected: true, hasEverConnected: true })
  assert.equal(s3.revision, 12)
  assert.equal(seen.length, 11)

  // reset() restores initial snapshot and clears listeners.
  let calledAfterReset = false
  store.subscribe(() => { calledAfterReset = true })
  const resetSnap = store.reset()
  assert.equal(resetSnap, s0)
  assert.equal(store.getSnapshot(), s0)
  assert.equal(store.getSnapshot().maintenanceNotice, null)
  store.updateState({ status: 'connecting' })
  assert.equal(calledAfterReset, false)
  store.reset()
})

test('AppSessions_NetworkStore.selectMaintenanceNoticeText applies trilingual fallback order and skips blank text', async () => {
  const load = await loadInternalModules()
  const store = await load(path.join(srcDir, 'appSessions', 'NetworkStore.ts'))
  const langConstants = await load(path.join(srcDir, 'lang', 'Constants.ts'))

  store.reset()
  assert.equal(store.selectMaintenanceNoticeText(store.getSnapshot(), langConstants.LanguageType.Chinese), null)
  assert.equal(store.selectMaintenanceNoticeText(store.getSnapshot(), langConstants.LanguageType.English), null)
  assert.equal(store.selectMaintenanceNoticeText(store.getSnapshot(), langConstants.LanguageType.Spanish), null)

  // All three languages present.
  store.updateState({
    maintenanceNotice: {
      messageZh: '  中文公告  ',
      messageEn: '  English notice  ',
      messageEs: '  Aviso español  ',
      estimatedEndTimestamp: null,
    },
  })
  assert.equal(store.selectMaintenanceNoticeText(store.getSnapshot(), langConstants.LanguageType.Chinese), '中文公告')
  assert.equal(store.selectMaintenanceNoticeText(store.getSnapshot(), langConstants.LanguageType.English), 'English notice')
  assert.equal(store.selectMaintenanceNoticeText(store.getSnapshot(), langConstants.LanguageType.Spanish), 'Aviso español')

  // Chinese fallback: zh -> en -> es.
  store.updateState({
    maintenanceNotice: {
      messageZh: '   ',
      messageEn: '  EN fallback  ',
      messageEs: '  ES fallback  ',
      estimatedEndTimestamp: null,
    },
  })
  assert.equal(store.selectMaintenanceNoticeText(store.getSnapshot(), langConstants.LanguageType.Chinese), 'EN fallback')
  assert.equal(store.selectMaintenanceNoticeText(store.getSnapshot(), langConstants.LanguageType.Spanish), 'ES fallback')

  store.updateState({
    maintenanceNotice: {
      messageZh: '',
      messageEn: ' ',
      messageEs: '  ES only  ',
      estimatedEndTimestamp: null,
    },
  })
  assert.equal(store.selectMaintenanceNoticeText(store.getSnapshot(), langConstants.LanguageType.Chinese), 'ES only')
  assert.equal(store.selectMaintenanceNoticeText(store.getSnapshot(), langConstants.LanguageType.English), 'ES only')
  assert.equal(store.selectMaintenanceNoticeText(store.getSnapshot(), langConstants.LanguageType.Spanish), 'ES only')

  // English fallback: en -> zh -> es; Spanish fallback: es -> en -> zh.
  store.updateState({
    maintenanceNotice: {
      messageZh: '  ZH only  ',
      messageEn: '',
      messageEs: '   ',
      estimatedEndTimestamp: null,
    },
  })
  assert.equal(store.selectMaintenanceNoticeText(store.getSnapshot(), langConstants.LanguageType.English), 'ZH only')
  assert.equal(store.selectMaintenanceNoticeText(store.getSnapshot(), langConstants.LanguageType.Spanish), 'ZH only')

  // All blank returns null.
  store.updateState({
    maintenanceNotice: {
      messageZh: '   ',
      messageEn: '',
      messageEs: '\t\n',
      estimatedEndTimestamp: 1_700_003_600,
    },
  })
  assert.equal(store.selectMaintenanceNoticeText(store.getSnapshot(), langConstants.LanguageType.Chinese), null)
  assert.equal(store.selectMaintenanceNoticeText(store.getSnapshot(), langConstants.LanguageType.English), null)
  assert.equal(store.selectMaintenanceNoticeText(store.getSnapshot(), langConstants.LanguageType.Spanish), null)
  store.reset()
})

test('Networks_Manager syncs idle -> connecting -> reconnecting (exponential backoff) -> connected -> disconnected into NetworkStore', async () => {
  const { MockWebSocket, instances } = createMockWebSocketClass()
  let nextTimerId = 0
  const scheduled = new Map()
  const load = await loadInternalModules({
    WebSocket: MockWebSocket,
    Uint8Array: globalThis.Uint8Array,
    ArrayBuffer: globalThis.ArrayBuffer,
    window: { URL, Number, GAME_VERSION: 'Test' },
    setTimeout: (fn, delay) => {
      const id = ++nextTimerId
      scheduled.set(id, { fn, delay })
      return id
    },
    clearTimeout: id => {
      scheduled.delete(id)
    },
  })

  const manager = await load(path.join(srcDir, 'networks', 'Manager.ts'))
  const networkStore = await load(path.join(srcDir, 'appSessions', 'NetworkStore.ts'))
  const dispatcher = await load(path.join(srcDir, 'notifications', 'Dispatcher.ts'))
  const { MessageContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MessageContainer.ts'))

  const history = []
  const unsubStore = networkStore.subscribe(snap => {
    history.push({
      status: snap.status,
      isConnected: snap.isConnected,
      canAutoReconnect: snap.canAutoReconnect,
      reconnectAttemptCount: snap.reconnectAttemptCount,
      nextRetryDelayMs: snap.nextRetryDelayMs,
      hasEverConnected: snap.hasEverConnected,
      revision: snap.revision,
    })
  })

  const connectedSnapshots = []
  const disconnectedSnapshots = []
  const onConnected = () => connectedSnapshots.push(networkStore.getSnapshot())
  const onDisconnected = () => disconnectedSnapshots.push(networkStore.getSnapshot())
  dispatcher.addEventListener('NetworkConnected', onConnected)
  dispatcher.addEventListener('NetworkDisconnected', onDisconnected)

  try {
    manager.setReconnectRandomForTest(() => 0.5)
    assert.equal(networkStore.getSnapshot().status, 'idle')
    assert.equal(networkStore.getSnapshot().revision, 0)

    manager.init()
    const sConnecting = networkStore.getSnapshot()
    assert.equal(sConnecting.status, 'connecting')
    assert.equal(sConnecting.isConnected, false)
    assert.equal(sConnecting.canAutoReconnect, true)
    assert.equal(sConnecting.reconnectAttemptCount, 0)
    assert.equal(sConnecting.nextRetryDelayMs, null)
    assert.equal(sConnecting.hasEverConnected, false)
    assert.equal(sConnecting.revision, 1)

    // Repeated initial errors trigger exponential backoff 1000, 2000, 4000, 8000, 8000.
    const expectedDelays = [1000, 2000, 4000, 8000, 8000]
    for (let i = 0; i < expectedDelays.length; ++i) {
      const ws = instances[instances.length - 1]
      ws.emit('error')

      const waitingSnap = networkStore.getSnapshot()
      assert.equal(waitingSnap.status, 'reconnecting')
      assert.equal(waitingSnap.isConnected, false)
      assert.equal(waitingSnap.canAutoReconnect, true)
      assert.equal(waitingSnap.reconnectAttemptCount, i + 1)
      assert.equal(waitingSnap.nextRetryDelayMs, expectedDelays[i])
      assert.equal(waitingSnap.hasEverConnected, false)

      assert.equal(scheduled.size, 1)
      const [id, entry] = [...scheduled.entries()][0]
      assert.equal(entry.delay, expectedDelays[i])
      scheduled.delete(id)
      entry.fn()

      const retryingSnap = networkStore.getSnapshot()
      assert.equal(retryingSnap.status, 'reconnecting')
      assert.equal(retryingSnap.isConnected, false)
      assert.equal(retryingSnap.reconnectAttemptCount, i + 1)
      assert.equal(retryingSnap.nextRetryDelayMs, null)
    }

    // Opening connection resets attempt count and marks hasEverConnected.
    const openWs = instances[instances.length - 1]
    openWs.readyState = MockWebSocket.OPEN
    openWs.emit('open')

    const sConnected = networkStore.getSnapshot()
    assert.equal(sConnected.status, 'connected')
    assert.equal(sConnected.isConnected, true)
    assert.equal(sConnected.canAutoReconnect, true)
    assert.equal(sConnected.reconnectAttemptCount, 0)
    assert.equal(sConnected.nextRetryDelayMs, null)
    assert.equal(sConnected.hasEverConnected, true)
    assert.equal(connectedSnapshots.length, 1)
    assert.equal(connectedSnapshots[0].isConnected, true)

    // Unexpected close while canAutoReconnect is true transitions directly to reconnecting before NetworkDisconnected.
    openWs.emit('close')
    const sReconnectingAfterClose = networkStore.getSnapshot()
    assert.equal(sReconnectingAfterClose.status, 'reconnecting')
    assert.equal(sReconnectingAfterClose.isConnected, false)
    assert.equal(sReconnectingAfterClose.canAutoReconnect, true)
    assert.equal(sReconnectingAfterClose.reconnectAttemptCount, 1)
    assert.equal(sReconnectingAfterClose.nextRetryDelayMs, 1000)
    assert.equal(sReconnectingAfterClose.hasEverConnected, true)
    assert.equal(disconnectedSnapshots.length, 1)
    assert.equal(disconnectedSnapshots[0].isConnected, false)
    assert.equal(disconnectedSnapshots[0].status, 'reconnecting')

    // Trigger retry timer and connect again.
    const [retryId, retryEntry] = [...scheduled.entries()][0]
    scheduled.delete(retryId)
    retryEntry.fn()
    const reconnectWs = instances[instances.length - 1]
    assert.equal(networkStore.getSnapshot().status, 'reconnecting')
    assert.equal(networkStore.getSnapshot().nextRetryDelayMs, null)

    reconnectWs.readyState = MockWebSocket.OPEN
    reconnectWs.emit('open')
    assert.equal(networkStore.getSnapshot().status, 'connected')

    // MsgCommonServerDisconnect disables auto-reconnect while connection is still open.
    const disconnectBytes = MessageContainer.fromJson({ MsgCommonServerDisconnect: { s: {} } }).encode()
    const disconnectFrame = new Uint8Array(4 + disconnectBytes.byteLength)
    new DataView(disconnectFrame.buffer).setUint32(0, 0, true)
    disconnectFrame.set(disconnectBytes, 4)
    reconnectWs.emit('message', { data: disconnectFrame.buffer })
    const sServerDisconnect = networkStore.getSnapshot()
    assert.equal(sServerDisconnect.status, 'connected')
    assert.equal(sServerDisconnect.isConnected, true)
    assert.equal(sServerDisconnect.canAutoReconnect, false)
    assert.equal(sServerDisconnect.nextRetryDelayMs, null)
    assert.equal(sServerDisconnect.disconnectReason, 'serverMaintenance')

    // Subsequent close transitions to terminal disconnected without scheduling reconnect.
    reconnectWs.emit('close')
    const sDisconnected = networkStore.getSnapshot()
    assert.equal(sDisconnected.status, 'disconnected')
    assert.equal(sDisconnected.isConnected, false)
    assert.equal(sDisconnected.canAutoReconnect, false)
    assert.equal(sDisconnected.nextRetryDelayMs, null)
    assert.equal(sDisconnected.hasEverConnected, true)
    assert.equal(sDisconnected.disconnectReason, 'serverMaintenance')
    assert.equal(scheduled.size, 0)
    assert.equal(disconnectedSnapshots.length, 2)
    assert.equal(disconnectedSnapshots[1].status, 'disconnected')
    assert.equal(disconnectedSnapshots[1].isConnected, false)

    // Simulate active health probe state before manualReconnect() succeeds and verify open resets all 3 fields.
    networkStore.updateState({ healthProbeStatus: 'ready', nextHealthProbeDelayMs: 10000 })
    assert.equal(manager.manualReconnect(), true)
    const manualWs = instances[instances.length - 1]
    assert.equal(networkStore.getSnapshot().status, 'reconnecting')
    assert.equal(networkStore.getSnapshot().canAutoReconnect, true)
    manualWs.readyState = MockWebSocket.OPEN
    manualWs.emit('open')
    const sRecovered = networkStore.getSnapshot()
    assert.equal(sRecovered.status, 'connected')
    assert.equal(sRecovered.disconnectReason, 'none')
    assert.equal(sRecovered.healthProbeStatus, 'idle')
    assert.equal(sRecovered.nextHealthProbeDelayMs, null)

    // Verify revisions are strictly monotonic across all emitted snapshots.
    assert.ok(history.length > 0)
    for (let i = 1; i < history.length; ++i) {
      assert.equal(history[i].revision, history[i - 1].revision + 1)
    }
  } finally {
    manager.setReconnectRandomForTest(null)
    unsubStore()
    dispatcher.removeEventListener('NetworkConnected', onConnected)
    dispatcher.removeEventListener('NetworkDisconnected', onDisconnected)
  }
})

test('Networks_Manager transitions to disconnected on error when auto-reconnect is disabled and handles synchronous WebSocket construct throw', async () => {
  // Case A: error after MsgCommonServerDisconnect transitions to disconnected.
  {
    const { MockWebSocket, instances } = createMockWebSocketClass()
    const load = await loadInternalModules({
      WebSocket: MockWebSocket,
      Uint8Array: globalThis.Uint8Array,
      ArrayBuffer: globalThis.ArrayBuffer,
      window: { URL, Number, GAME_VERSION: 'Test' },
      setTimeout: () => 1,
      clearTimeout: () => {},
    })
    const manager = await load(path.join(srcDir, 'networks', 'Manager.ts'))
    const networkStore = await load(path.join(srcDir, 'appSessions', 'NetworkStore.ts'))
    const { MessageContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MessageContainer.ts'))

    manager.init()
    const ws = instances[0]
    ws.readyState = MockWebSocket.OPEN
    ws.emit('open')

    const disconnectBytes = MessageContainer.fromJson({ MsgCommonServerDisconnect: { s: {} } }).encode()
    const disconnectFrame = new Uint8Array(4 + disconnectBytes.byteLength)
    new DataView(disconnectFrame.buffer).setUint32(0, 0, true)
    disconnectFrame.set(disconnectBytes, 4)
    ws.emit('message', { data: disconnectFrame.buffer })
    assert.equal(networkStore.getSnapshot().canAutoReconnect, false)

    ws.emit('error')
    const snap = networkStore.getSnapshot()
    assert.equal(snap.status, 'disconnected')
    assert.equal(snap.isConnected, false)
    assert.equal(snap.canAutoReconnect, false)
    assert.equal(snap.nextRetryDelayMs, null)
  }

  // Case B: synchronous throw in new WebSocket() transitions connecting -> reconnecting (not overwritten back to connecting).
  {
    const { MockWebSocket } = createMockWebSocketClass({
      throwOnConstruct: () => true,
    })
    const scheduled = []
    const load = await loadInternalModules({
      WebSocket: MockWebSocket,
      Uint8Array: globalThis.Uint8Array,
      ArrayBuffer: globalThis.ArrayBuffer,
      window: { URL, Number, GAME_VERSION: 'Test' },
      setTimeout: (fn, delay) => {
        scheduled.push({ fn, delay })
        return scheduled.length
      },
      clearTimeout: () => {},
    })
    const manager = await load(path.join(srcDir, 'networks', 'Manager.ts'))
    const networkStore = await load(path.join(srcDir, 'appSessions', 'NetworkStore.ts'))

    const states = []
    const unsub = networkStore.subscribe(snap => states.push(snap.status))
    try {
      manager.setReconnectRandomForTest(() => 0.5)
      manager.init()
      assert.deepEqual(states, ['connecting', 'reconnecting'])
      const snap = networkStore.getSnapshot()
      assert.equal(snap.status, 'reconnecting')
      assert.equal(snap.isConnected, false)
      assert.equal(snap.reconnectAttemptCount, 1)
      assert.equal(snap.nextRetryDelayMs, 1000)
      assert.equal(scheduled.length, 1)
      assert.equal(scheduled[0].delay, 1000)
    } finally {
      manager.setReconnectRandomForTest(null)
      unsub()
    }
  }
})

test('Networks_Manager applies +/-15% jitter to reconnect backoff, clamps random bounds, and handles non-finite values', async () => {
  const { MockWebSocket, instances } = createMockWebSocketClass()
  const scheduled = new Map()
  let nextTimerId = 0

  const load = await loadInternalModules({
    WebSocket: MockWebSocket,
    Uint8Array: globalThis.Uint8Array,
    ArrayBuffer: globalThis.ArrayBuffer,
    window: { URL, Number, GAME_VERSION: 'Test' },
    setTimeout: (fn, delay) => {
      const id = ++nextTimerId
      scheduled.set(id, { fn, delay })
      return id
    },
    clearTimeout: id => {
      scheduled.delete(id)
    },
  })

  const manager = await load(path.join(srcDir, 'networks', 'Manager.ts'))
  const networkStore = await load(path.join(srcDir, 'appSessions', 'NetworkStore.ts'))

  const triggerBackoffSequence = (randomValue, count) => {
    manager.setReconnectRandomForTest(() => randomValue)
    const delays = []
    for (let i = 0; i < count; ++i) {
      const ws = instances[instances.length - 1]
      ws.emit('error')
      const [id, entry] = [...scheduled.entries()][0]
      assert.equal(networkStore.getSnapshot().nextRetryDelayMs, entry.delay)
      assert.ok(entry.delay >= 100, `expected delay >= 100ms, got ${entry.delay}`)
      delays.push(entry.delay)
      scheduled.delete(id)
      entry.fn()
    }
    return delays
  }

  try {
    // random = 0 => 0.85x
    manager.init()
    assert.deepEqual(triggerBackoffSequence(0, 5), [850, 1700, 3400, 6800, 6800])

    // random = 1 => 1.15x
    assert.equal(manager.manualReconnect(), true)
    assert.deepEqual(triggerBackoffSequence(1, 5), [1150, 2300, 4600, 9200, 9200])

    // Out-of-range values clamp to [0, 1].
    assert.equal(manager.manualReconnect(), true)
    assert.deepEqual(triggerBackoffSequence(-2, 1), [850])
    assert.equal(manager.manualReconnect(), true)
    assert.deepEqual(triggerBackoffSequence(5, 1), [1150])

    // Non-finite values fall back to 0.5 (1.0x).
    for (const nonFinite of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      assert.equal(manager.manualReconnect(), true)
      assert.deepEqual(triggerBackoffSequence(nonFinite, 1), [1000])
    }

    // Default Math.random() path across 20 trials produces integer delays in [850, 1150] and >= 100.
    manager.setReconnectRandomForTest(null)
    for (let i = 0; i < 20; ++i) {
      assert.equal(manager.manualReconnect(), true)
      const ws = instances[instances.length - 1]
      ws.emit('error')
      const defaultDelay = networkStore.getSnapshot().nextRetryDelayMs
      assert.equal(Number.isInteger(defaultDelay), true)
      assert.ok(defaultDelay >= 850 && defaultDelay <= 1150, `trial ${i}: expected defaultDelay in [850, 1150], got ${defaultDelay}`)
      assert.ok(defaultDelay >= 100)
    }
  } finally {
    manager.setReconnectRandomForTest(null)
  }
})

test('AST guard: Networks_Manager._computeReconnectDelayMs defines 100ms lower clamp and +/-15% jitter factor', () => {
  const source = readFileSync(path.join(srcDir, 'networks', 'Manager.ts'), 'utf8')
  const sf = ts.createSourceFile('Manager.ts', source, ts.ScriptTarget.Latest, true)

  const constants = new Map()
  let computeFn = null
  for (const stmt of sf.statements) {
    if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name) && decl.initializer && ts.isNumericLiteral(decl.initializer)) {
          constants.set(decl.name.text, Number(decl.initializer.text))
        }
      }
    } else if (ts.isFunctionDeclaration(stmt) && stmt.name?.text === '_computeReconnectDelayMs') {
      computeFn = stmt
    }
  }

  assert.equal(constants.get('RECONNECT_MIN_DELAY_MS'), 100)
  assert.equal(constants.get('RECONNECT_JITTER_FACTOR'), 0.15)
  assert.ok(computeFn, 'Expected _computeReconnectDelayMs function declaration')

  let hasMinClamp = false
  const visit = node => {
    if (
      ts.isCallExpression(node)
      && ts.isPropertyAccessExpression(node.expression)
      && ts.isIdentifier(node.expression.expression)
      && node.expression.expression.text === 'Math'
      && node.expression.name.text === 'max'
      && node.arguments.length >= 2
      && ts.isIdentifier(node.arguments[0])
      && node.arguments[0].text === 'RECONNECT_MIN_DELAY_MS'
    ) {
      hasMinClamp = true
    }
    ts.forEachChild(node, visit)
  }
  visit(computeFn)
  assert.equal(hasMinClamp, true, 'Expected Math.max(RECONNECT_MIN_DELAY_MS, ...) inside _computeReconnectDelayMs')
})

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function flushMicrotasks(count = 6) {
  let p = Promise.resolve()
  for (let i = 0; i < count; ++i) {
    p = p.then(() => undefined)
  }
  return p
}

test('AppSessions_LangStore maintains frozen snapshots, skips no-op writes, and resets cleanly', async () => {
  const load = await loadInternalModules()
  const langStore = await load(path.join(srcDir, 'appSessions', 'LangStore.ts'))
  const langConstants = await load(path.join(srcDir, 'lang', 'Constants.ts'))

  langStore.reset()
  const s0 = langStore.getSnapshot()
  assert.equal(Object.isFrozen(s0), true)
  assert.equal(Object.isFrozen(s0.loadedLanguages), true)
  assert.equal(s0.languageType, langConstants.LanguageType.Chinese)
  assert.equal(s0.isTextLoaded, false)
  assert.deepEqual(Array.from(s0.loadedLanguages), [])
  assert.equal(s0.loadingLanguageType, null)
  assert.equal(s0.revision, 0)

  const seen = []
  const unsub = langStore.subscribe(snap => seen.push(snap))

  assert.equal(langStore.setLanguageType(langConstants.LanguageType.Chinese), s0)
  assert.equal(langStore.setTextLoaded(false), s0)
  assert.equal(langStore.setLoadingLanguageType(null), s0)
  assert.equal(seen.length, 0)

  const s1 = langStore.setLanguageType(langConstants.LanguageType.English)
  assert.equal(Object.isFrozen(s1), true)
  assert.equal(s1.languageType, langConstants.LanguageType.English)
  assert.equal(s1.isTextLoaded, false)
  assert.deepEqual(Array.from(s1.loadedLanguages), [])
  assert.equal(s1.loadingLanguageType, null)
  assert.equal(s1.revision, 1)
  assert.equal(seen.length, 1)

  assert.equal(langStore.setLanguageType(langConstants.LanguageType.English), s1)
  assert.equal(seen.length, 1)

  const s2 = langStore.setLoadingLanguageType(langConstants.LanguageType.Spanish)
  assert.equal(s2.loadingLanguageType, langConstants.LanguageType.Spanish)
  assert.equal(s2.revision, 2)
  assert.equal(seen.length, 2)
  assert.equal(langStore.setLoadingLanguageType(langConstants.LanguageType.Spanish), s2)
  assert.equal(seen.length, 2)

  const s3 = langStore.markLanguageLoaded(langConstants.LanguageType.English)
  assert.equal(s3.isTextLoaded, true)
  assert.equal(Object.isFrozen(s3.loadedLanguages), true)
  assert.deepEqual(Array.from(s3.loadedLanguages), [langConstants.LanguageType.English])
  assert.equal(s3.loadingLanguageType, langConstants.LanguageType.Spanish)
  assert.equal(s3.revision, 3)
  assert.equal(seen.length, 3)
  assert.equal(langStore.markLanguageLoaded(langConstants.LanguageType.English), s3)
  assert.equal(langStore.setTextLoaded(true), s3)
  assert.equal(seen.length, 3)

  const s4 = langStore.markLanguageLoaded(langConstants.LanguageType.Chinese)
  assert.equal(Object.isFrozen(s4.loadedLanguages), true)
  assert.deepEqual(Array.from(s4.loadedLanguages), [langConstants.LanguageType.Chinese, langConstants.LanguageType.English])
  assert.equal(s4.revision, 4)
  assert.equal(seen.length, 4)

  const s5 = langStore.setLoadingLanguageType(null)
  assert.equal(s5.loadingLanguageType, null)
  assert.equal(s5.revision, 5)
  assert.equal(seen.length, 5)

  unsub()
  unsub()
  const s6 = langStore.setLanguageType(langConstants.LanguageType.Spanish)
  assert.equal(s6.revision, 6)
  assert.equal(seen.length, 5)

  let calledAfterReset = false
  langStore.subscribe(() => { calledAfterReset = true })
  const resetSnap = langStore.reset()
  assert.equal(resetSnap, s0)
  langStore.setTextLoaded(true)
  assert.equal(calledAfterReset, false)
  langStore.reset()
})

test('Lang_CommonText.init() sets LangStore.isTextLoaded only after successful fetch, allows retry on failure, and prefetches secondary locale', async () => {
  let shouldFail = true
  const fetchedUrls = []
  const secondaryDeferred = createDeferred()
  const localePayloads = {
    0: { '0': '中文' },
    1: { '0': 'English' },
    2: { '0': 'Español' },
  }
  const load = await loadInternalModules({
    fetch: async url => {
      const urlStr = String(url)
      fetchedUrls.push(urlStr)
      const match = /CommonText\.([012])\.json/.exec(urlStr)
      if (!match) {
        return { ok: false, status: 404, json: async () => ({}) }
      }
      const lang = Number(match[1])
      if (shouldFail) {
        return { ok: false, status: 500, json: async () => ({}) }
      }
      if (lang === 1) {
        await secondaryDeferred.promise
      }
      return {
        ok: true,
        status: 200,
        json: async () => localePayloads[lang],
      }
    },
  })

  const langCommonText = await load(path.join(srcDir, 'lang', 'CommonText.ts'))
  const langStore = await load(path.join(srcDir, 'appSessions', 'LangStore.ts'))
  const langConstants = await load(path.join(srcDir, 'lang', 'Constants.ts'))

  const seen = []
  const unsub = langStore.subscribe(snap => seen.push({ isTextLoaded: snap.isTextLoaded, loadedLanguages: Array.from(snap.loadedLanguages) }))

  try {
    await assert.rejects(() => langCommonText.init(langConstants.LanguageType.Chinese), /HTTP 500/)
    assert.equal(langStore.getSnapshot().isTextLoaded, false)
    assert.deepEqual(Array.from(langStore.getSnapshot().loadedLanguages), [])
    assert.equal(langStore.getSnapshot().revision, 0)
    assert.deepEqual(seen, [])

    shouldFail = false
    await langCommonText.init(langConstants.LanguageType.Chinese)
    assert.equal(langStore.getSnapshot().isTextLoaded, true)
    assert.deepEqual(Array.from(langStore.getSnapshot().loadedLanguages), [0])
    assert.equal(langStore.getSnapshot().revision, 1)
    assert.equal(langCommonText.CommonText[0][0], '中文')
    assert.equal(langCommonText.isLanguageLoaded(0), true)
    assert.equal(langCommonText.isLanguageLoaded(1), false)
    assert.deepEqual(seen, [{ isTextLoaded: true, loadedLanguages: [0] }])

    // Cached primary language does not re-fetch or re-trigger notification while secondary is pending.
    const fetchesBeforeRepeat = fetchedUrls.length
    await langCommonText.init(langConstants.LanguageType.Chinese)
    assert.equal(fetchedUrls.length, fetchesBeforeRepeat)
    assert.equal(langStore.getSnapshot().revision, 1)
    assert.deepEqual(seen, [{ isTextLoaded: true, loadedLanguages: [0] }])

    secondaryDeferred.resolve()
    await flushMicrotasks()
    assert.deepEqual(Array.from(langStore.getSnapshot().loadedLanguages), [0, 1])
    assert.equal(langCommonText.CommonText[0][1], 'English')
    assert.equal(langCommonText.isLanguageLoaded(1), true)
    assert.equal(langStore.getSnapshot().revision, 2)
    assert.deepEqual(seen, [
      { isTextLoaded: true, loadedLanguages: [0] },
      { isTextLoaded: true, loadedLanguages: [0, 1] },
    ])
  } finally {
    unsub()
  }
})

test('Lang_Utils.init(), setCurrentLanguageType(), and changeLanguageType() synchronize LangStore, storage, and LanguageChanged event', async () => {
  const { map, storage } = createMemoryStorage()
  const localePayloads = {
    0: { '0': '中文' },
    1: { '0': 'English' },
    2: { '0': 'Español' },
  }
  const fetchedLangs = []
  const load = await loadInternalModules({
    window: { URL, Number, GAME_VERSION: 'Test', localStorage: storage },
    localStorage: undefined,
    fetch: async url => {
      const match = /CommonText\.([012])\.json/.exec(String(url))
      if (!match) {
        return { ok: false, status: 404, json: async () => ({}) }
      }
      const lang = Number(match[1])
      fetchedLangs.push(lang)
      return {
        ok: true,
        status: 200,
        json: async () => localePayloads[lang],
      }
    },
  })

  const langCommonText = await load(path.join(srcDir, 'lang', 'CommonText.ts'))
  const langUtils = await load(path.join(srcDir, 'lang', 'Utils.ts'))
  const langStore = await load(path.join(srcDir, 'appSessions', 'LangStore.ts'))
  const langConstants = await load(path.join(srcDir, 'lang', 'Constants.ts'))
  const localStorageModule = await load(path.join(srcDir, 'localData', 'Storage.ts'))
  const dispatcher = await load(path.join(srcDir, 'notifications', 'Dispatcher.ts'))

  // Pre-load Chinese and English so Lang_Utils.init() (persisted Spanish -> secondary English) has no background fetch race.
  await langCommonText.ensureLanguageLoaded(langConstants.LanguageType.Chinese)
  await langCommonText.ensureLanguageLoaded(langConstants.LanguageType.English)
  const revAfterPreload = langStore.getSnapshot().revision
  assert.deepEqual(Array.from(langStore.getSnapshot().loadedLanguages), [0, 1])

  // Seed persisted language before Lang_Utils.init().
  localStorageModule.setLanguageType(langConstants.LanguageType.Spanish)
  langUtils.init()
  assert.equal(langUtils.getCurrentLanguageType(), langConstants.LanguageType.Spanish)
  assert.equal(langStore.getSnapshot().languageType, langConstants.LanguageType.Spanish)
  assert.equal(langStore.getSnapshot().revision, revAfterPreload + 1)

  const storeEvents = []
  const notifySnapshots = []
  const unsubStore = langStore.subscribe(snap => storeEvents.push(snap))
  const onLanguageChanged = () => notifySnapshots.push(langStore.getSnapshot())
  dispatcher.addEventListener('LanguageChanged', onLanguageChanged)

  try {
    // setCurrentLanguageType updates LangStore directly.
    langUtils.setCurrentLanguageType(langConstants.LanguageType.Chinese)
    assert.equal(langUtils.getCurrentLanguageType(), langConstants.LanguageType.Chinese)
    assert.equal(langStore.getSnapshot().languageType, langConstants.LanguageType.Chinese)
    assert.equal(langStore.getSnapshot().revision, revAfterPreload + 2)
    assert.equal(storeEvents.length, 1)
    assert.equal(notifySnapshots.length, 0)

    // changeLanguageType with same language short-circuits (no store bump, no storage write, no dispatch).
    const storageBefore = map.get('TinyWarsStorage_Test_LanguageType')
    assert.equal(await langUtils.changeLanguageType(langConstants.LanguageType.Chinese), true)
    assert.equal(langStore.getSnapshot().revision, revAfterPreload + 2)
    assert.equal(map.get('TinyWarsStorage_Test_LanguageType'), storageBefore)
    assert.equal(storeEvents.length, 1)
    assert.equal(notifySnapshots.length, 0)

    // changeLanguageType with already-loaded language updates memory, LangStore, storage, and dispatches once.
    assert.equal(await langUtils.changeLanguageType(langConstants.LanguageType.English), true)
    assert.equal(langUtils.getCurrentLanguageType(), langConstants.LanguageType.English)
    assert.equal(localStorageModule.getLanguageType(), langConstants.LanguageType.English)
    assert.equal(langStore.getSnapshot().languageType, langConstants.LanguageType.English)
    assert.equal(langStore.getSnapshot().revision, revAfterPreload + 3)
    assert.equal(storeEvents.length, 2)
    assert.equal(notifySnapshots.length, 1)
    assert.equal(notifySnapshots[0].languageType, langConstants.LanguageType.English)
    assert.equal(notifySnapshots[0].revision, revAfterPreload + 3)

    // changeLanguageType with unloaded Spanish fetches CommonText.2.json, transitions loadingLanguageType, and commits atomically.
    const eventsBeforeSpanish = storeEvents.length
    const dispatchesBeforeSpanish = notifySnapshots.length
    const fetchesBeforeSpanish = fetchedLangs.length
    assert.equal(await langUtils.changeLanguageType(langConstants.LanguageType.Spanish), true)
    assert.deepEqual(fetchedLangs.slice(fetchesBeforeSpanish), [2])
    assert.equal(langUtils.getCurrentLanguageType(), langConstants.LanguageType.Spanish)
    assert.equal(localStorageModule.getLanguageType(), langConstants.LanguageType.Spanish)
    assert.equal(langStore.getSnapshot().languageType, langConstants.LanguageType.Spanish)
    assert.equal(langStore.getSnapshot().loadingLanguageType, null)
    assert.deepEqual(Array.from(langStore.getSnapshot().loadedLanguages), [0, 1, 2])
    assert.deepEqual(
      storeEvents.slice(eventsBeforeSpanish).map(s => s.loadingLanguageType),
      [langConstants.LanguageType.Spanish, langConstants.LanguageType.Spanish, null, null],
    )
    assert.equal(notifySnapshots.length, dispatchesBeforeSpanish + 1)
    assert.equal(notifySnapshots[notifySnapshots.length - 1].languageType, langConstants.LanguageType.Spanish)
  } finally {
    unsubStore()
    dispatcher.removeEventListener('LanguageChanged', onLanguageChanged)
  }
})

test('UserLoginBackgroundPanel and UserMiscSettingsPanel delegate language changes to Lang_Utils.changeLanguageType', () => {
  const loginBgPanel = readFileSync(path.join(srcDir, 'users', 'views', 'UserLoginBackgroundPanel.ts'), 'utf8')
  const miscSettingsPanel = readFileSync(path.join(srcDir, 'users', 'views', 'UserMiscSettingsPanel.ts'), 'utf8')

  for (const [name, source] of [
    ['UserLoginBackgroundPanel.ts', loginBgPanel],
    ['UserMiscSettingsPanel.ts', miscSettingsPanel],
  ]) {
    assert.match(source, /Lang_Utils\.changeLanguageType\(/, `${name} should call Lang_Utils.changeLanguageType`)
    assert.doesNotMatch(source, /Lang_Utils\.setCurrentLanguageType\(/, `${name} should not call setCurrentLanguageType directly`)
    assert.doesNotMatch(source, /LocalData_Storage\.setLanguageType\(/, `${name} should not call LocalData_Storage.setLanguageType directly`)
    assert.doesNotMatch(source, /Notifications_Dispatcher\.dispatch\("LanguageChanged"\)/, `${name} should not dispatch LanguageChanged directly`)
  }
})
