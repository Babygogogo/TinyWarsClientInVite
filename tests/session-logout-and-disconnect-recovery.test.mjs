import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')
const internalPath = path.join(srcDir, 'internal.ts')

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

function createFakeTimers() {
  let nextId = 0
  const timers = new Map()
  return {
    timers,
    cleared: [],
    setTimeout: (cb, delay) => {
      const id = ++nextId
      timers.set(id, { cb, delay })
      return id
    },
    clearTimeout: id => {
      timers.delete(id)
    },
    clearTimeoutTracked(id) {
      this.cleared.push(id)
      timers.delete(id)
    },
    shiftNext() {
      const first = timers.entries().next()
      if (first.done) return null
      const [id, entry] = first.value
      timers.delete(id)
      return { id, ...entry }
    },
    fireAll() {
      const fired = []
      for (const [id, entry] of [...timers.entries()]) {
        timers.delete(id)
        fired.push({ id, ...entry })
        entry.cb()
      }
      return fired
    },
  }
}

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function flushMicrotasks(count = 10) {
  for (let i = 0; i < count; ++i) {
    await Promise.resolve()
  }
}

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

async function createCoreTestEnv(options = {}) {
  const { map: storageMap, storage: mockLocalStorage } = createMemoryStorage()
  const { MockWebSocket, instances } = createMockWebSocketClass()
  const wsTimers = createFakeTimers()
  const winListeners = new Map()
  const docListeners = new Map()
  const doc = {
    hidden: false,
    addEventListener(type, fn) {
      let list = docListeners.get(type)
      if (!list) {
        list = []
        docListeners.set(type, list)
      }
      list.push(fn)
    },
    removeEventListener(type, fn) {
      const list = docListeners.get(type)
      if (!list) return
      const idx = list.indexOf(fn)
      if (idx >= 0) list.splice(idx, 1)
    },
  }
  const win = {
    URL,
    Number,
    GAME_VERSION: 'Test',
    CLIENT_VERSION: 'TEST',
    localStorage: mockLocalStorage,
    document: doc,
    location: { href: 'https://tinywars.example/' },
    history: { pushState() {} },
    addEventListener(type, fn) {
      let list = winListeners.get(type)
      if (!list) {
        list = []
        winListeners.set(type, list)
      }
      list.push(fn)
    },
    removeEventListener(type, fn) {
      const list = winListeners.get(type)
      if (!list) return
      const idx = list.indexOf(fn)
      if (idx >= 0) list.splice(idx, 1)
    },
    indexedDB: {
      open: () => {
        const request = {
          result: { onclose: null },
          onsuccess: null,
          onerror: null,
          onupgradeneeded: null,
        }
        queueMicrotask(() => request.onsuccess?.())
        return request
      },
    },
  }

  const load = await loadInternalModules({
    console: { ...console, warn: () => {} },
    WebSocket: MockWebSocket,
    Uint8Array: globalThis.Uint8Array,
    ArrayBuffer: globalThis.ArrayBuffer,
    AbortController: globalThis.AbortController,
    window: win,
    document: doc,
    setTimeout: wsTimers.setTimeout,
    clearTimeout: wsTimers.clearTimeout,
  })
  const internal = await load(internalPath)
  const { MessageContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MessageContainer.ts'))

  const toasts = []
  const toastLangs = []
  const confirms = []
  const alerts = []
  internal.UiBridges_AppUiBridge.setHandler({
    showToast: text => toasts.push(text),
    showToastLang: textType => toastLangs.push(textType),
    showConfirm: opts => confirms.push(opts),
    showAlert: opts => alerts.push(opts),
  })

  const langText = internal.Lang_CommonText.CommonText
  const T = internal.Lang_TextType.TextType
  for (const [key, value] of [
    ['A0005', 'logout-self'],
    ['A0006', 'logout-collision'],
    ['A0007', 'net-connected'],
    ['A0008', 'net-reconnecting'],
    ['A0013', 'logout-network'],
    ['A0014', 'net-offline'],
    ['A0020', 'legacy-disconnect'],
    ['A1075', 'logout-banned'],
    ['A1076', 'logout-password'],
    ['A1077', 'logout-completed'],
    ['A1078', 'logout-revoked'],
    ['A1079', 'maintenance-confirm-body'],
    ['A1080', 'maintenance-still-down'],
    ['A1081', 'maintenance-recovered'],
    ['B0025', 'maintenance-title'],
    ['B1570', 'btn-reconnect'],
    ['B1571', 'btn-wait'],
  ]) {
    langText[T[key]] = [value, value, value]
  }

  await internal.AppSessions_AppCore.bootstrap({
    initLangText: async () => {},
    autoConnectNetwork: options.autoConnectNetwork === true,
    installGlobalErrorHandlers: false,
    applyScreenOrientation: false,
    installAudioGestureUnlock: false,
    prefetchHttpBootstrap: false,
  })

  return {
    internal,
    MessageContainer,
    MockWebSocket,
    instances,
    wsTimers,
    storageMap,
    toasts,
    toastLangs,
    confirms,
    alerts,
    T,
    core: internal.AppSessions_AppCore,
    usersModel: internal.Users_Model,
    usersConstants: internal.Users_Constants,
    authCtrl: internal.AppSessions_AuthController,
    storage: internal.LocalData_Storage,
    networkStore: internal.AppSessions_NetworkStore,
    netMgr: internal.Networks_Manager,
    navStore: internal.AppSessions_NavigationStore,
    dispatcher: internal.Notifications_Dispatcher,
    emitWindowEvent(type, event) {
      for (const fn of [...(winListeners.get(type) ?? [])]) {
        fn(event)
      }
    },
    getWindowListenerCount(type) {
      return (winListeners.get(type) ?? []).length
    },
    cleanup() {
      internal.AppSessions_AppCore.resetForTest()
      internal.UiBridges_AppUiBridge.resetHandler()
      internal.Helpers_Compatibility.resetForTest()
    },
  }
}

test('LogoutTypeId defines explicit 0..6 values and maps all 7 reasons to exact Toast TextTypes', async () => {
  const env = await createCoreTestEnv()
  try {
    const L = env.usersConstants.LogoutTypeId
    assert.deepEqual(
      {
        SelfRequest: L.SelfRequest,
        LoginCollision: L.LoginCollision,
        NetworkFailure: L.NetworkFailure,
        AccountBanned: L.AccountBanned,
        PasswordChanged: L.PasswordChanged,
        AccountCompleted: L.AccountCompleted,
        SessionRevoked: L.SessionRevoked,
      },
      {
        SelfRequest: 0,
        LoginCollision: 1,
        NetworkFailure: 2,
        AccountBanned: 3,
        PasswordChanged: 4,
        AccountCompleted: 5,
        SessionRevoked: 6,
      },
    )

    const cases = [
      [L.SelfRequest, env.T.A0005],
      [L.LoginCollision, env.T.A0006],
      [L.NetworkFailure, env.T.A0013],
      [L.AccountBanned, env.T.A1075],
      [L.PasswordChanged, env.T.A1076],
      [L.AccountCompleted, env.T.A1077],
      [L.SessionRevoked, env.T.A1078],
    ]
    for (const [reason, expectedTextType] of cases) {
      env.toastLangs.length = 0
      env.dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => reason } })
      assert.deepEqual(env.toastLangs, [expectedTextType], `reason=${reason}`)
    }

    // Unknown reason produces no toast and still resets cleanly to Login.
    env.toastLangs.length = 0
    env.dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => 999 } })
    assert.deepEqual(env.toastLangs, [])
    assert.equal(env.navStore.getCurrentRoute().type, 'Login')

    // Queued non-preserved confirm is dropped & settled (false) on MsgUserLogout, while preserveOnLoginReset survives.
    env.confirms.length = 0
    const activeWarConfirm = env.internal.UiBridges_AppUiBridge.confirmAsync({ getContent: () => 'active' })
    const queuedWarConfirm = env.internal.UiBridges_AppUiBridge.confirmAsync({ getContent: () => 'queued-war' })
    let preservedConfirmed = 0
    env.internal.UiBridges_AppUiBridge.showConfirm({
      getContent: () => 'queued-system',
      preserveOnLoginReset: true,
      callback: () => { ++preservedConfirmed },
    })
    env.dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => L.SelfRequest } })
    assert.equal(await queuedWarConfirm, false)
    assert.equal(env.confirms.length, 1)
    env.confirms[0].callbackOnCancel()
    assert.equal(await activeWarConfirm, false)
    assert.equal(env.confirms.length, 2)
    assert.equal(env.confirms[1].getContent(), 'queued-system')
    env.confirms[1].callback()
    assert.equal(preservedConfirmed, 1)
  } finally {
    env.cleanup()
  }
})

test('AppCore MsgUserLogout cleans local tokens strictly before updateOnMsgUserLogout (even after double bootstrap) and syncs AuthControllerSnapshot', async () => {
  const env = await createCoreTestEnv()
  try {
    // Re-bootstrap without resetForTest to verify priority=1 keeps AppCore ahead of Users_Model and AuthController.
    await env.core.bootstrap({
      initLangText: async () => {},
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
      prefetchHttpBootstrap: false,
    })

    const L = env.usersConstants.LogoutTypeId
    const seed = ({ activeToken, savedToken, savedAccount, silentToken }) => {
      env.usersModel.updateOnMsgUserLogin({ getUserSelfInfo: () => null }, false)
      if (activeToken != null) {
        env.usersModel.setActiveSession(activeToken, 99999, true)
      } else {
        env.usersModel.clearActiveSession()
      }
      if (savedToken != null) env.storage.setSavedSessionToken(savedToken)
      else env.storage.clearSavedSessionToken()
      if (savedAccount != null) env.storage.setSavedSessionAccount(savedAccount)
      else env.storage.clearSavedSessionAccount()
      if (silentToken != null) env.storage.setSilentLoginToken(silentToken)
      else env.storage.clearSilentLoginToken()
      env.authCtrl.init()
      env.core.markEnteredLobby()
    }

    // 1. AccountBanned unconditionally clears SavedSessionToken + SavedSessionAccount even when activeToken is null or differs.
    seed({ activeToken: null, savedToken: 'tok-saved', savedAccount: 'alice01', silentToken: '$g:1' })
    env.dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => L.AccountBanned } })
    assert.equal(env.storage.getSavedSessionToken(), null)
    assert.equal(env.storage.getSavedSessionAccount(), null)
    assert.equal(env.storage.getSilentLoginToken(), '$g:1')
    assert.equal(env.authCtrl.getSnapshot().hasSavedSession, false)
    assert.equal(env.authCtrl.getSnapshot().savedAccount, null)
    assert.equal(env.authCtrl.getSnapshot().phase, 'idle')

    seed({ activeToken: 'tok-other', savedToken: 'tok-saved', savedAccount: 'alice01', silentToken: '$g:1' })
    env.dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => L.AccountBanned } })
    assert.equal(env.storage.getSavedSessionToken(), null)
    assert.equal(env.storage.getSavedSessionAccount(), null)
    assert.equal(env.authCtrl.getSnapshot().hasSavedSession, false)

    // 2. PasswordChanged / AccountCompleted / SessionRevoked clear matching token and preserve newer token.
    for (const reason of [L.PasswordChanged, L.AccountCompleted, L.SessionRevoked]) {
      // Matching activeToken -> cleared + AuthControllerSnapshot immediately updated.
      seed({ activeToken: 'tok-match', savedToken: 'tok-match', savedAccount: 'alice01', silentToken: '$g:2' })
      env.dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => reason } })
      assert.equal(env.storage.getSavedSessionToken(), null, `matching saved token cleared for reason=${reason}`)
      assert.equal(env.storage.getSavedSessionAccount(), null, `matching saved account cleared for reason=${reason}`)
      assert.equal(env.authCtrl.getSnapshot().hasSavedSession, false, `snapshot cleared for reason=${reason}`)
      assert.equal(env.authCtrl.getSnapshot().savedAccount, null)
      assert.equal(env.authCtrl.getSnapshot().phase, 'idle')
      assert.equal(env.navStore.getCurrentRoute().type, 'Login')
      assert.equal(
        env.storage.getSilentLoginToken(),
        reason === L.AccountCompleted ? null : '$g:2',
        `silent token handling for reason=${reason}`,
      )

      // Different (newer) savedToken -> preserved (anti-clobber guard).
      seed({ activeToken: 'tok-old', savedToken: 'tok-newer', savedAccount: 'alice01', silentToken: '$g:3' })
      env.dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => reason } })
      assert.equal(env.storage.getSavedSessionToken(), 'tok-newer', `newer token preserved for reason=${reason}`)
      assert.equal(env.storage.getSavedSessionAccount(), 'alice01', `newer account preserved for reason=${reason}`)
      assert.equal(env.authCtrl.getSnapshot().hasSavedSession, true, `snapshot keeps newer token for reason=${reason}`)
      assert.equal(env.authCtrl.getSnapshot().savedAccount, 'alice01')
      assert.equal(
        env.storage.getSilentLoginToken(),
        reason === L.AccountCompleted ? null : '$g:3',
        `AccountCompleted clears SilentLoginToken unconditionally even when SavedSessionToken differs`,
      )

      // Null activeToken -> SavedSessionToken preserved.
      seed({ activeToken: null, savedToken: 'tok-newer', savedAccount: 'alice01', silentToken: '$g:4' })
      env.dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => reason } })
      assert.equal(env.storage.getSavedSessionToken(), 'tok-newer')
      assert.equal(env.storage.getSavedSessionAccount(), 'alice01')
    }

    // 3. SelfRequest / LoginCollision / NetworkFailure push branches preserve all local tokens.
    for (const reason of [L.SelfRequest, L.LoginCollision, L.NetworkFailure]) {
      seed({ activeToken: 'tok-same', savedToken: 'tok-same', savedAccount: 'alice01', silentToken: '$g:5' })
      env.dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => reason } })
      assert.equal(env.storage.getSavedSessionToken(), 'tok-same', `preserve saved token for reason=${reason}`)
      assert.equal(env.storage.getSavedSessionAccount(), 'alice01', `preserve saved account for reason=${reason}`)
      assert.equal(env.storage.getSilentLoginToken(), '$g:5', `preserve silent token for reason=${reason}`)
      assert.equal(env.authCtrl.getSnapshot().hasSavedSession, true)
    }
  } finally {
    env.cleanup()
  }
})

test('AppCore /healthz probe enforces backoff, jitter, URL/fetch options, failure resilience, single-flight, manual toast, and visibility gating', async () => {
  const env = await createCoreTestEnv()
  try {
    const probeTimers = createFakeTimers()
    const fetchCalls = []
    let randomValue = 0.5
    let isHidden = false
    let serverUrl = 'wss://ws_legacy.tinywars.online'
    let fetchImpl = async () => ({ ok: false, status: 503, json: async () => ({ status: 'unavailable' }) })

    env.core.setHealthProbeRuntimeForTest({
      fetchImpl: (url, init) => {
        fetchCalls.push({ url, init })
        return fetchImpl(url, init)
      },
      random: () => randomValue,
      isGameHidden: () => isHidden,
      setTimeout: probeTimers.setTimeout,
      clearTimeout: id => probeTimers.clearTimeoutTracked(id),
      getServerUrl: () => serverUrl,
    })

    // Trigger MsgCommonServerDisconnect push.
    const msgCode = env.internal.Networks_MessageCodes.MessageCodes.MsgCommonServerDisconnect
    const disconnectMsg = env.MessageContainer.fromJson({ MsgCommonServerDisconnect: { s: {} } }).encode()
    env.netMgr.init()
    const ws1 = env.instances.at(-1)
    ws1.readyState = env.MockWebSocket.OPEN
    ws1.emit('open')
    env.toasts.length = 0
    ws1.emit('message', { data: makeFrame(0, disconnectMsg) })
    ws1.emit('close')

    assert.equal(msgCode, 3)
    assert.equal(env.confirms.length, 1)
    assert.equal(env.confirms[0].getTitle(), 'maintenance-title')
    assert.equal(env.confirms[0].getContent(), 'maintenance-confirm-body')
    assert.equal(env.confirms[0].getTextForConfirm(), 'btn-reconnect')
    assert.equal(env.confirms[0].getTextForCancel(), 'btn-wait')
    assert.equal(env.confirms[0].showButtonClose, true)
    assert.equal(env.confirms[0].preserveOnLoginReset, true)

    // Backoff schedule at random=0.5: 5000, 10000, 15000, 30000, 30000.
    const expectedDelays = [5000, 10000, 15000, 30000, 30000]
    const failureModes = [
      async () => ({ ok: false, status: 503, json: async () => ({ status: 'unavailable' }) }),
      async () => { throw new Error('ECONNREFUSED') },
      async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('bad json') } }),
      async () => ({ ok: true, status: 200, json: async () => ({ status: 'starting' }) }),
      // 5th mode: hangs until 5000ms timeout aborts it.
      (_url, init) => new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => {
          const err = new Error('aborted')
          err.name = 'AbortError'
          reject(err)
        })
      }),
    ]

    for (let i = 0; i < expectedDelays.length; ++i) {
      fetchImpl = failureModes[i]
      const scheduled = probeTimers.shiftNext()
      assert.ok(scheduled, `expected backoff timer #${i}`)
      assert.equal(scheduled.delay, expectedDelays[i])
      assert.equal(env.networkStore.getSnapshot().healthProbeStatus, 'probing')
      assert.equal(env.networkStore.getSnapshot().nextHealthProbeDelayMs, expectedDelays[i])

      scheduled.cb()
      await flushMicrotasks()

      if (i === 4) {
        // Timeout timer of 5000ms should be pending while fetch hangs.
        const timeoutTimer = probeTimers.shiftNext()
        assert.ok(timeoutTimer)
        assert.equal(timeoutTimer.delay, 5000)
        assert.equal(fetchCalls.at(-1).init.signal.aborted, false)
        timeoutTimer.cb()
        await flushMicrotasks()
        assert.equal(fetchCalls.at(-1).init.signal.aborted, true)
      }
      assert.equal(env.toasts.includes('maintenance-still-down'), false, 'background failures must not toast A1080')
    }

    // Verify URL derivation and fetch options.
    assert.equal(fetchCalls[0].url, 'https://ws_legacy.tinywars.online/healthz')
    assert.equal(fetchCalls[0].init.method, 'GET')
    assert.equal(fetchCalls[0].init.credentials, 'omit')
    assert.equal(fetchCalls[0].init.cache, 'no-store')
    assert.ok(fetchCalls[0].init.signal)

    // Verify single-flight coalescing + manual failure toast A1080 + no extra confirm dialog.
    const inflight = createDeferred()
    let callsBeforeManual = fetchCalls.length
    fetchImpl = () => inflight.promise
    const p1 = env.core.triggerServerHealthProbeNow()
    const p2 = env.core.triggerServerHealthProbeNow()
    assert.equal(fetchCalls.length, callsBeforeManual + 1)
    assert.equal(p1, p2)

    inflight.resolve({ ok: false, status: 503, json: async () => ({ status: 'unavailable' }) })
    assert.equal(await p1, false)
    assert.deepEqual(env.toasts, ['maintenance-still-down'])
    assert.equal(env.confirms.length, 1)

    // Verify GameHidden pauses timer without aborting in-flight probe; GameShown probes immediately once.
    isHidden = true
    env.dispatcher.dispatch('GameHidden')
    assert.equal(env.networkStore.getSnapshot().healthProbeStatus, 'pausedHidden')
    assert.equal(env.networkStore.getSnapshot().nextHealthProbeDelayMs, null)
    assert.equal(probeTimers.timers.size, 0)

    const shownDeferred = createDeferred()
    callsBeforeManual = fetchCalls.length
    fetchImpl = () => shownDeferred.promise
    isHidden = false
    env.dispatcher.dispatch('GameShown')
    assert.equal(fetchCalls.length, callsBeforeManual + 1)
    // Calling GameShown again while still in-flight must not launch duplicate fetch.
    env.dispatcher.dispatch('GameShown')
    assert.equal(fetchCalls.length, callsBeforeManual + 1)
    // GameHidden while in-flight must NOT abort it.
    isHidden = true
    env.dispatcher.dispatch('GameHidden')
    assert.equal(fetchCalls.at(-1).init.signal.aborted, false)
    shownDeferred.resolve({ ok: false, status: 503, json: async () => ({ status: 'unavailable' }) })
    await flushMicrotasks()
    assert.equal(env.networkStore.getSnapshot().healthProbeStatus, 'pausedHidden')
    assert.equal(probeTimers.timers.size, 0)

    // Verify ws:// URL derivation and ±15% jitter bounds (random=0 -> 4250ms, random=1 -> 5750ms).
    env.core.resetForTest()
    for (const [rand, expectedFirstDelay] of [[0, 4250], [1, 5750]]) {
      const jt = createFakeTimers()
      serverUrl = 'ws://127.0.0.1:4000'
      randomValue = rand
      isHidden = false
      fetchImpl = async () => ({ ok: false, status: 503, json: async () => ({ status: 'unavailable' }) })
      await env.core.bootstrap({
        initLangText: async () => {},
        autoConnectNetwork: false,
        installGlobalErrorHandlers: false,
        applyScreenOrientation: false,
        installAudioGestureUnlock: false,
        prefetchHttpBootstrap: false,
      })
      env.core.setHealthProbeRuntimeForTest({
        fetchImpl: (url, init) => {
          fetchCalls.push({ url, init })
          return fetchImpl(url, init)
        },
        random: () => randomValue,
        isGameHidden: () => isHidden,
        setTimeout: jt.setTimeout,
        clearTimeout: id => jt.clearTimeoutTracked(id),
        getServerUrl: () => serverUrl,
      })
      env.netMgr.init()
      const ws = env.instances.at(-1)
      ws.readyState = env.MockWebSocket.OPEN
      ws.emit('open')
      ws.emit('message', { data: makeFrame(0, disconnectMsg) })
      const firstTimer = jt.shiftNext()
      assert.equal(firstTimer.delay, expectedFirstDelay)
      firstTimer.cb()
      await flushMicrotasks()
      assert.equal(fetchCalls.at(-1).url, 'http://127.0.0.1:4000/healthz')
      env.core.resetForTest()
    }

    // Disconnect while already hidden starts in pausedHidden with 0 timers.
    const ht = createFakeTimers()
    isHidden = true
    await env.core.bootstrap({
      initLangText: async () => {},
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
      prefetchHttpBootstrap: false,
    })
    env.core.setHealthProbeRuntimeForTest({
      fetchImpl: (url, init) => fetchImpl(url, init),
      random: () => 0.5,
      isGameHidden: () => isHidden,
      setTimeout: ht.setTimeout,
      clearTimeout: id => ht.clearTimeoutTracked(id),
      getServerUrl: () => 'ws://127.0.0.1:4000',
    })
    env.netMgr.init()
    const wsHidden = env.instances.at(-1)
    wsHidden.readyState = env.MockWebSocket.OPEN
    wsHidden.emit('open')
    wsHidden.emit('message', { data: makeFrame(0, disconnectMsg) })
    assert.equal(env.networkStore.getSnapshot().healthProbeStatus, 'pausedHidden')
    assert.equal(ht.timers.size, 0)
  } finally {
    env.cleanup()
  }
})

test('Full disconnect recovery VM flow: MsgCommonServerDisconnect -> /healthz 503 then 200 ok -> manualReconnect -> auto-relogin', async () => {
  const env = await createCoreTestEnv()
  try {
    const probeTimers = createFakeTimers()
    let probeStep = 0
    env.core.setHealthProbeRuntimeForTest({
      fetchImpl: async () => {
        ++probeStep
        if (probeStep === 1) {
          return { ok: false, status: 503, json: async () => ({ status: 'unavailable' }) }
        }
        return { ok: true, status: 200, json: async () => ({ status: 'ok' }) }
      },
      random: () => 0.5,
      isGameHidden: () => false,
      setTimeout: probeTimers.setTimeout,
      clearTimeout: id => probeTimers.clearTimeoutTracked(id),
      getServerUrl: () => 'ws://127.0.0.1:4000',
    })

    // 1. Connect and simulate logged-in user with persistent active session token.
    env.netMgr.init()
    const ws1 = env.instances.at(-1)
    ws1.readyState = env.MockWebSocket.OPEN
    ws1.emit('open')
    env.toasts.length = 0

    env.usersModel.updateOnMsgUserLogin({
      getUserSelfInfo: () => null,
      getSessionToken: () => 'persist-tok-99',
      getSessionExpireTime: () => 999999,
    }, true)
    env.core.markEnteredLobby()
    assert.equal(env.usersModel.getIsLoggedIn(), true)
    assert.equal(env.usersModel.getActiveSessionToken(), 'persist-tok-99')

    // 2. Server sends MsgCommonServerDisconnect and closes WS.
    const disconnectBytes = env.MessageContainer.fromJson({ MsgCommonServerDisconnect: { s: {} } }).encode()
    ws1.emit('message', { data: makeFrame(0, disconnectBytes) })
    ws1.emit('close')

    assert.equal(env.networkStore.getSnapshot().status, 'disconnected')
    assert.equal(env.networkStore.getSnapshot().disconnectReason, 'serverMaintenance')
    assert.equal(env.usersModel.getIsLoggedIn(), false)
    assert.equal(env.usersModel.getActiveSessionToken(), 'persist-tok-99')

    // 3. Click confirm "Reconnect" while server is still 503 -> toast A1080, stays probing.
    assert.equal(env.confirms.length, 1)
    env.confirms[0].callback()
    await flushMicrotasks()
    assert.deepEqual(env.toasts, ['maintenance-still-down'])
    assert.equal(env.networkStore.getSnapshot().healthProbeStatus, 'probing')

    // 4. Next backoff timer fires, /healthz returns 200 ok -> toast A1081, manualReconnect opens ws2.
    const nextTimer = probeTimers.shiftNext()
    assert.ok(nextTimer)
    const instancesBefore = env.instances.length
    nextTimer.cb()
    await flushMicrotasks()

    assert.equal(env.toasts.at(-1), 'maintenance-recovered')
    assert.equal(env.instances.length, instancesBefore + 1)

    // 5. ws2 opens -> NetworkStore resets disconnectReason/healthProbeStatus/nextHealthProbeDelayMs -> attemptAutoRelogin sends MsgUserLoginBySessionToken.
    const ws2 = env.instances.at(-1)
    ws2.readyState = env.MockWebSocket.OPEN
    ws2.emit('open')
    await flushMicrotasks()

    const recoveredNet = env.networkStore.getSnapshot()
    assert.equal(recoveredNet.status, 'connected')
    assert.equal(recoveredNet.disconnectReason, 'none')
    assert.equal(recoveredNet.healthProbeStatus, 'idle')
    assert.equal(recoveredNet.nextHealthProbeDelayMs, null)
    assert.equal(env.authCtrl.getSnapshot().phase, 'reconnecting')
    const loginFrameEntry = ws2.sent
      .map(frame => {
        const { requestId, payload } = readFrame(frame)
        return { requestId, decoded: env.MessageContainer.decode(payload) }
      })
      .find(entry => entry.decoded.getMsgUserLoginBySessionToken() != null)
    assert.ok(loginFrameEntry, 'expected MsgUserLoginBySessionToken request to be sent on reconnect')
    const { requestId, decoded } = loginFrameEntry
    assert.equal(decoded.getMsgUserLoginBySessionToken().getC().getSessionToken(), 'persist-tok-99')
    assert.equal(decoded.getMsgUserLoginBySessionToken().getC().getIsAutoRelogin(), true)

    // 6. Server replies OK to auto-relogin -> logged in & authenticated.
    const loginReply = env.MessageContainer.fromJson({
      MsgUserLoginBySessionToken: {
        s: {
          errorCode: 0,
          isAutoRelogin: true,
          sessionExpireTime: 999999,
        },
      },
    }).encode()
    ws2.emit('message', { data: makeFrame(requestId, loginReply) })
    await flushMicrotasks()

    assert.equal(env.usersModel.getIsLoggedIn(), true)
    assert.equal(env.authCtrl.getSnapshot().phase, 'authenticated')
    assert.equal(probeTimers.timers.size, 0)
  } finally {
    env.cleanup()
  }
})

test('AppCore.resetForTest cancels active probe timer and in-flight timeout via injected adapter and restores default adapter', async () => {
  const env = await createCoreTestEnv()
  try {
    const fakeTimers = createFakeTimers()
    let abortObserved = false
    env.core.setHealthProbeRuntimeForTest({
      fetchImpl: (_url, init) => new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => {
          abortObserved = true
          const err = new Error('aborted')
          err.name = 'AbortError'
          reject(err)
        })
      }),
      random: () => 0.5,
      isGameHidden: () => false,
      setTimeout: fakeTimers.setTimeout,
      clearTimeout: id => fakeTimers.clearTimeoutTracked(id),
      getServerUrl: () => 'ws://127.0.0.1:4000',
    })

    const p = env.core.triggerServerHealthProbeNow()
    assert.equal(fakeTimers.timers.size, 1)
    env.core.resetForTest()
    await p

    assert.equal(abortObserved, true)
    assert.equal(fakeTimers.timers.size, 0)
    assert.ok(fakeTimers.cleared.length >= 1)

    // After resetForTest, default adapter is restored (fakeTimers must NOT receive new timers).
    await env.core.bootstrap({
      initLangText: async () => {},
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
      prefetchHttpBootstrap: false,
    })
    env.netMgr.init()
    const ws = env.instances.at(-1)
    ws.readyState = env.MockWebSocket.OPEN
    ws.emit('open')
    ws.emit('message', {
      data: makeFrame(0, env.MessageContainer.fromJson({ MsgCommonServerDisconnect: { s: {} } }).encode()),
    })
    assert.equal(fakeTimers.timers.size, 0)
  } finally {
    env.cleanup()
  }
})

test('Users_Model guards rotated SavedSessionToken against cross-tab TOCTOU storage wipes without overriding real updates', async () => {
  const env = await createCoreTestEnv()
  try {
    const tokenKey = env.storage.getSavedSessionTokenStorageKey()
    const accountKey = env.storage.getSavedSessionAccountStorageKey()
    const baseStorageListeners = env.getWindowListenerCount('storage')
    assert.equal(baseStorageListeners, 1)

    const loginMsg = env.MessageContainer.fromJson({
      MsgUserLogin: {
        s: {
          sessionToken: 'token-before',
          sessionExpireTime: 999999,
          userSelfInfo: { userId: 42, nickname: 'tester' },
        },
      },
    }).getMsgUserLogin().getS()
    env.usersModel.setSelfAccount('tester01')
    env.storage.setIsRememberSession(true)
    env.usersModel.updateOnMsgUserLogin(loginMsg, true)
    env.storage.setSavedSessionToken('token-before')
    env.storage.setSavedSessionAccount('tester01')

    const pwdMsg = env.MessageContainer.fromJson({
      MsgUserSetPassword: {
        s: {
          sessionToken: 'token-after',
          sessionExpireTime: 1999999,
        },
      },
    }).getMsgUserSetPassword().getS()
    env.usersModel.updateOnMsgUserSetPassword(pwdMsg)

    assert.equal(env.storage.getSavedSessionToken(), 'token-after')
    assert.equal(env.storage.getSavedSessionAccount(), 'tester01')
    assert.equal(env.getWindowListenerCount('storage'), baseStorageListeners + 1)

    // Simulate sibling tab's stale TOCTOU removeItem arriving right after our write.
    env.storage.clearSavedSessionToken()
    env.storage.clearSavedSessionAccount()
    env.emitWindowEvent('storage', { key: tokenKey, oldValue: 'token-after', newValue: null })
    assert.equal(env.storage.getSavedSessionToken(), 'token-after')
    assert.equal(env.storage.getSavedSessionAccount(), 'tester01')
    await flushMicrotasks()
    assert.equal(env.authCtrl.getSnapshot().hasSavedSession, true)
    assert.equal(env.authCtrl.getSnapshot().savedAccount, 'tester01')

    // Simulate account-only wipe while token still matches rotated token.
    env.storage.clearSavedSessionAccount()
    env.emitWindowEvent('storage', { key: accountKey, oldValue: 'tester01', newValue: null })
    assert.equal(env.storage.getSavedSessionAccount(), 'tester01')

    // Must NOT overwrite a non-empty token written by another legitimate login.
    env.storage.setSavedSessionToken('token-other-login')
    env.emitWindowEvent('storage', { key: tokenKey, oldValue: 'token-after', newValue: 'token-other-login' })
    assert.equal(env.storage.getSavedSessionToken(), 'token-other-login')

    // Must NOT restore when Remember Session was turned off, and disarms listener cleanly.
    env.storage.setIsRememberSession(false)
    env.storage.clearSavedSessionToken()
    env.emitWindowEvent('storage', { key: tokenKey, oldValue: 'token-after', newValue: null })
    assert.equal(env.storage.getSavedSessionToken(), null)
    assert.equal(env.getWindowListenerCount('storage'), baseStorageListeners)

    // Also verifies clearActiveSession disarms an active guard listener.
    env.storage.setIsRememberSession(true)
    env.usersModel.updateOnMsgUserLogin(loginMsg, true)
    env.usersModel.updateOnMsgUserSetPassword(pwdMsg)
    assert.equal(env.getWindowListenerCount('storage'), baseStorageListeners + 1)
    env.usersModel.clearActiveSession()
    assert.equal(env.getWindowListenerCount('storage'), baseStorageListeners)
    env.storage.clearSavedSessionToken()
    env.emitWindowEvent('storage', { key: tokenKey, oldValue: 'token-after', newValue: null })
    assert.equal(env.storage.getSavedSessionToken(), null)

    // Also verifies updateOnMsgUserLogout disarms an active guard listener.
    env.usersModel.updateOnMsgUserLogin(loginMsg, true)
    env.usersModel.updateOnMsgUserSetPassword(pwdMsg)
    assert.equal(env.getWindowListenerCount('storage'), baseStorageListeners + 1)
    env.usersModel.updateOnMsgUserLogout()
    assert.equal(env.getWindowListenerCount('storage'), baseStorageListeners)
  } finally {
    env.cleanup()
  }
  assert.equal(env.getWindowListenerCount('storage'), 0)
})

test('CrossTabSync BroadcastChannel + window.storage coexist with rotated SavedSessionToken 2s guard and converge passive observer tab', async () => {
  const sharedMap = new Map()
  const channels = new Set()
  const posted = []

  class FakeBroadcastChannel {
    constructor(name) {
      this.name = name
      this.onmessage = null
      this.closed = false
      channels.add(this)
    }
    postMessage(msg) {
      const cloned = structuredClone(msg)
      posted.push(cloned)
      queueMicrotask(() => {
        for (const peer of Array.from(channels)) {
          if (peer === this || peer.closed || peer.name !== this.name) continue
          peer.onmessage?.({ data: structuredClone(cloned) })
        }
      })
    }
    close() {
      this.closed = true
      channels.delete(this)
    }
  }

  async function createCoexistTab() {
    const winListeners = new Map()
    const storage = {
      getItem: key => (sharedMap.has(key) ? sharedMap.get(key) : null),
      setItem: (key, value) => { sharedMap.set(key, String(value)) },
      removeItem: key => { sharedMap.delete(key) },
    }
    const win = {
      URL,
      Number,
      GAME_VERSION: 'Test',
      CLIENT_VERSION: 'TEST',
      localStorage: storage,
      BroadcastChannel: FakeBroadcastChannel,
      location: { href: 'https://tinywars.example/' },
      history: { pushState() {} },
      addEventListener(type, fn) {
        let list = winListeners.get(type)
        if (!list) {
          list = []
          winListeners.set(type, list)
        }
        list.push(fn)
      },
      removeEventListener(type, fn) {
        const list = winListeners.get(type)
        if (!list) return
        const idx = list.indexOf(fn)
        if (idx >= 0) list.splice(idx, 1)
      },
      indexedDB: {
        open: () => {
          const req = {
            result: { onclose: null },
            onsuccess: null,
            onerror: null,
            onupgradeneeded: null,
          }
          queueMicrotask(() => req.onsuccess?.())
          return req
        },
      },
    }
    const load = await loadInternalModules({
      console: { ...console, warn: () => {} },
      Uint8Array: globalThis.Uint8Array,
      ArrayBuffer: globalThis.ArrayBuffer,
      BroadcastChannel: FakeBroadcastChannel,
      window: win,
    })
    const internal = await load(internalPath)
    const { MessageContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MessageContainer.ts'))
    internal.Lang_CommonText.CommonText[internal.Lang_TextType.TextType.A0014] = ['net-offline', 'net-offline', 'net-offline']
    internal.UiBridges_AppUiBridge.setHandler({
      showToast: () => {},
      showToastLang: () => {},
      showConfirm: () => {},
      showAlert: () => {},
    })
    await internal.AppSessions_AppCore.bootstrap({
      initLangText: async () => {},
      autoConnectNetwork: false,
      installGlobalErrorHandlers: false,
      applyScreenOrientation: false,
      installAudioGestureUnlock: false,
      prefetchHttpBootstrap: false,
    })
    return {
      internal,
      MessageContainer,
      emitStorage: event => {
        for (const fn of Array.from(winListeners.get('storage') ?? [])) {
          fn(event)
        }
      },
      cleanup() {
        internal.AppSessions_AppCore.resetForTest()
        internal.UiBridges_AppUiBridge.resetHandler()
        internal.Helpers_Compatibility.resetForTest()
      },
    }
  }

  const tabA = await createCoexistTab()
  const tabB = await createCoexistTab()
  try {
    const tokenKey = tabA.internal.LocalData_Storage.getSavedSessionTokenStorageKey()
    const accountKey = tabA.internal.LocalData_Storage.getSavedSessionAccountStorageKey()

    const loginMsg = tabA.MessageContainer.fromJson({
      MsgUserLogin: {
        s: {
          sessionToken: 'token-before',
          sessionExpireTime: 999999,
          userSelfInfo: { userId: 42, nickname: 'tester' },
        },
      },
    }).getMsgUserLogin().getS()
    const pwdMsg = tabA.MessageContainer.fromJson({
      MsgUserSetPassword: {
        s: {
          sessionToken: 'token-after',
          sessionExpireTime: 1999999,
        },
      },
    }).getMsgUserSetPassword().getS()

    tabA.internal.Users_Model.setSelfAccount('tester01')
    tabA.internal.LocalData_Storage.setIsRememberSession(true)
    tabA.internal.Users_Model.updateOnMsgUserLogin(loginMsg, true)
    tabA.internal.LocalData_Storage.setSavedSessionToken('token-before')
    tabA.internal.LocalData_Storage.setSavedSessionAccount('tester01')
    await flushMicrotasks()

    // Rotate password on Tab A -> arms 2s guard and writes token-after
    posted.length = 0
    tabA.internal.Users_Model.updateOnMsgUserSetPassword(pwdMsg)
    assert.equal(tabA.internal.LocalData_Storage.getSavedSessionToken(), 'token-after')
    assert.equal(tabA.internal.LocalData_Storage.getSavedSessionAccount(), 'tester01')

    // Simulate stale sibling wiping both keys + firing storage & remote BroadcastChannel sessionChanged
    sharedMap.delete(tokenKey)
    sharedMap.delete(accountKey)
    tabA.emitStorage({ key: tokenKey, oldValue: 'token-after', newValue: null })
    for (const ch of channels) {
      ch.onmessage?.({
        data: {
          v: 1,
          senderId: 'stale-sibling-tab',
          seq: 1,
          payload: { kind: 'sessionChanged' },
        },
      })
    }
    await flushMicrotasks()

    // Guard restores token-after & tester01; Tab A stays logged in; Tab B converges cleanly; zero plaintext tokens on bus
    assert.equal(sharedMap.get(tokenKey), 'token-after')
    assert.equal(sharedMap.get(accountKey), 'tester01')
    assert.equal(tabA.internal.Users_Model.getIsLoggedIn(), true)
    assert.equal(tabA.internal.AppSessions_AuthController.getSnapshot().hasSavedSession, true)
    assert.equal(tabA.internal.AppSessions_AuthController.getSnapshot().savedAccount, 'tester01')
    assert.equal(tabB.internal.AppSessions_AuthController.getSnapshot().hasSavedSession, true)
    assert.equal(tabB.internal.AppSessions_AuthController.getSnapshot().savedAccount, 'tester01')
    assert.equal(JSON.stringify(posted).includes('token-after'), false)
    assert.equal(JSON.stringify(posted).includes('token-before'), false)
  } finally {
    tabA.cleanup()
    tabB.cleanup()
  }
})

test('Guest auto-relogin VM flow: missing/invalid sessionToken falls back to MsgUserSilentLogin(isAutoRelogin=true), transient failure preserves token, invalid/banned resets to Login', async () => {
  const env = await createCoreTestEnv()
  try {
    env.netMgr.setReconnectRandomForTest(() => 0.5)
    const { ServerErrorCode } = env.internal.Utils_ServerErrorCode
    env.netMgr.init()
    const ws1 = env.instances.at(-1)
    ws1.readyState = env.MockWebSocket.OPEN
    ws1.emit('open')
    await flushMicrotasks()

    const seedGuestInLobby = (sessionToken) => {
      env.storage.setSilentLoginToken('$guest123:secret')
      env.usersModel.updateOnMsgUserSilentLogin({
        getSilentToken: () => '$guest123:secret',
        getSessionToken: () => sessionToken ?? undefined,
        getSessionExpireTime: () => 99999,
        getUserSelfInfo: () => null,
      })
      if (!sessionToken) {
        env.usersModel.clearActiveSession()
      }
      env.core.markEnteredLobby()
      env.navStore.resetRoute({ type: 'Lobby' }, { force: true })
    }

    const fireReconnectTimer = () => {
      const before = env.instances.length
      for (const [id, entry] of [...env.wsTimers.timers.entries()]) {
        if (entry.delay === 1000) {
          env.wsTimers.timers.delete(id)
          entry.cb()
          if (env.instances.length > before) {
            return env.instances.at(-1)
          }
        }
      }
      throw new Error(`Expected reconnect timer to create a new WebSocket (timers=${JSON.stringify([...env.wsTimers.timers.values()].map(v => v.delay))})`)
    }

    // 1. Missing sessionToken on reconnect -> MsgUserSilentLogin(isAutoRelogin=true) succeeds seamlessly.
    seedGuestInLobby(null)
    ws1.emit('close')
    const ws2 = fireReconnectTimer()
    ws2.readyState = env.MockWebSocket.OPEN
    ws2.emit('open')
    await flushMicrotasks()

    const silentFrame1 = ws2.sent
      .map(frame => {
        const { requestId, payload } = readFrame(frame)
        return { requestId, decoded: env.MessageContainer.decode(payload) }
      })
      .find(entry => entry.decoded.getMsgUserSilentLogin() != null)
    assert.ok(silentFrame1, 'expected MsgUserSilentLogin on reconnect when guest sessionToken is missing')
    assert.equal(silentFrame1.decoded.getMsgUserSilentLogin().getC().getSilentToken(), '$guest123:secret')
    assert.equal(silentFrame1.decoded.getMsgUserSilentLogin().getC().getIsAutoRelogin(), true)

    ws2.emit('message', {
      data: makeFrame(
        silentFrame1.requestId,
        env.MessageContainer.fromJson({
          MsgUserSilentLogin: {
            s: {
              errorCode: 0,
              silentToken: '$guest123:secret',
              sessionToken: 'guest-sess-2',
              sessionExpireTime: 99999,
              isAutoRelogin: true,
            },
          },
        }).encode(),
      ),
    })
    await flushMicrotasks()
    assert.equal(env.usersModel.getIsLoggedIn(), true)
    assert.equal(env.usersModel.getActiveSessionToken(), 'guest-sess-2')
    assert.equal(env.navStore.getCurrentRoute().type, 'Lobby')

    // 2. Transient failure (Common_RequestTooFrequent_0000) preserves SilentLoginToken and does NOT reset to Login.
    seedGuestInLobby(null)
    ws2.emit('close')
    const ws3 = fireReconnectTimer()
    ws3.readyState = env.MockWebSocket.OPEN
    ws3.emit('open')
    await flushMicrotasks()
    const silentFrame2 = ws3.sent
      .map(frame => {
        const { requestId, payload } = readFrame(frame)
        return { requestId, decoded: env.MessageContainer.decode(payload) }
      })
      .find(entry => entry.decoded.getMsgUserSilentLogin() != null)
    assert.ok(silentFrame2)
    ws3.emit('message', {
      data: makeFrame(
        silentFrame2.requestId,
        env.MessageContainer.fromJson({
          MsgUserSilentLogin: {
            s: {
              errorCode: ServerErrorCode.Common_RequestTooFrequent_0000,
              isAutoRelogin: true,
            },
          },
        }).encode(),
      ),
    })
    await flushMicrotasks()
    assert.equal(env.storage.getSilentLoginToken(), '$guest123:secret')
    assert.equal(env.usersModel.getSelfSilentLoginToken(), '$guest123:secret')
    assert.equal(env.navStore.getCurrentRoute().type, 'Lobby')

    // 3. Invalid/banned SilentLogin error (GrainUser_ExeUserSilentLogin_0001) clears token and triggers AppCore._resetToLogin().
    seedGuestInLobby('guest-expired-sess')
    ws3.emit('close')
    const ws4 = fireReconnectTimer()
    ws4.readyState = env.MockWebSocket.OPEN
    ws4.emit('open')
    await flushMicrotasks()

    const sessFrame = ws4.sent
      .map(frame => {
        const { requestId, payload } = readFrame(frame)
        return { requestId, decoded: env.MessageContainer.decode(payload) }
      })
      .find(entry => entry.decoded.getMsgUserLoginBySessionToken() != null)
    assert.ok(sessFrame)
    ws4.emit('message', {
      data: makeFrame(
        sessFrame.requestId,
        env.MessageContainer.fromJson({
          MsgUserLoginBySessionToken: {
            s: {
              errorCode: ServerErrorCode.ExeUserLoginBySessionToken_0002,
              isAutoRelogin: true,
            },
          },
        }).encode(),
      ),
    })
    await flushMicrotasks()

    const silentFrame3 = ws4.sent
      .map(frame => {
        const { requestId, payload } = readFrame(frame)
        return { requestId, decoded: env.MessageContainer.decode(payload) }
      })
      .find(entry => entry.decoded.getMsgUserSilentLogin() != null)
    assert.ok(silentFrame3)
    ws4.emit('message', {
      data: makeFrame(
        silentFrame3.requestId,
        env.MessageContainer.fromJson({
          MsgUserSilentLogin: {
            s: {
              errorCode: ServerErrorCode.GrainUser_ExeUserSilentLogin_0001,
              isAutoRelogin: true,
            },
          },
        }).encode(),
      ),
    })
    await flushMicrotasks()
    assert.equal(env.storage.getSilentLoginToken(), null)
    assert.equal(env.usersModel.getSelfSilentLoginToken(), null)
    assert.equal(env.navStore.getCurrentRoute().type, 'Login')
  } finally {
    env.netMgr.setReconnectRandomForTest(null)
    env.cleanup()
  }
})

test('Real MsgCommonServerDisconnect A1079 confirm survives MsgUserLogout while queued non-preserved war confirm settles false', async () => {
  const env = await createCoreTestEnv()
  try {
    const L = env.internal.Users_Constants.LogoutTypeId
    const disconnectMsg = env.MessageContainer.fromJson({ MsgCommonServerDisconnect: { s: {} } }).encode()
    env.core.setHealthProbeRuntimeForTest({
      fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({ status: 'unavailable' }) }),
      random: () => 0.5,
      isGameHidden: () => false,
      setTimeout: () => 1,
      clearTimeout: () => {},
      getServerUrl: () => 'wss://ws_legacy.tinywars.online',
    })
    env.netMgr.init()
    const ws = env.instances.at(-1)
    ws.readyState = env.MockWebSocket.OPEN
    ws.emit('open')

    env.confirms.length = 0
    let activeWarOk = 0
    const activeWarConfirm = env.internal.UiBridges_AppUiBridge.confirmAsync({ getContent: () => 'active-war' })
    const queuedWarConfirm = env.internal.UiBridges_AppUiBridge.confirmAsync({ getContent: () => 'queued-war' })
    env.internal.UiBridges_AppUiBridge.showConfirm({
      getContent: () => 'queued-war-direct',
      callback: () => { ++activeWarOk },
    })

    // Dispatch real MsgCommonServerDisconnect push -> enqueues A1079 with preserveOnLoginReset: true.
    ws.emit('message', { data: makeFrame(0, disconnectMsg) })
    assert.equal(env.internal.UiBridges_AppUiBridge.getDialogQueueSnapshot().pendingModalCount, 3)

    // Logout resets to Login, drops queued non-preserved war confirms (settling false, never callback), and keeps A1079.
    env.dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => L.SelfRequest } })
    assert.equal(await queuedWarConfirm, false)
    assert.equal(activeWarOk, 0)
    assert.equal(env.confirms.length, 1)
    assert.equal(env.internal.UiBridges_AppUiBridge.getDialogQueueSnapshot().pendingModalCount, 1)

    env.confirms[0].callbackOnCancel()
    assert.equal(await activeWarConfirm, false)
    assert.equal(env.confirms.length, 2)
    assert.equal(env.confirms[1].getContent(), 'maintenance-confirm-body')
    assert.equal(env.confirms[1].preserveOnLoginReset, true)
  } finally {
    env.cleanup()
  }
})

test('Persistent logout preserves saved session, skips auto-relogin on reconnect, and allows passwordless relogin', async () => {
  const env = await createCoreTestEnv()
  try {
    env.netMgr.setReconnectRandomForTest(() => 0.5)
    env.netMgr.init()
    const ws1 = env.instances.at(-1)
    ws1.readyState = env.MockWebSocket.OPEN
    ws1.emit('open')
    await flushMicrotasks()

    const findLastFrame = (ws, getter) => ws.sent
      .map(frame => {
        const { requestId, payload } = readFrame(frame)
        return { requestId, decoded: env.MessageContainer.decode(payload) }
      })
      .findLast(entry => getter(entry.decoded) != null)

    // 1. Login with rememberSession=true -> persistent token saved.
    const loginPromise = env.authCtrl.loginWithPassword('alice01', 'secret123', true)
    await flushMicrotasks()
    const loginReq = findLastFrame(ws1, m => m.getMsgUserLogin())
    assert.ok(loginReq, 'expected MsgUserLogin request')
    assert.equal(loginReq.decoded.getMsgUserLogin().getC().getIsPersistentSession(), true)

    ws1.emit('message', {
      data: makeFrame(
        loginReq.requestId,
        env.MessageContainer.fromJson({
          MsgUserLogin: {
            s: {
              sessionToken: 'persist-logout-tok',
              sessionExpireTime: 999999,
              userSelfInfo: { userId: 42, nickname: 'alice01' },
            },
          },
        }).encode(),
      ),
    })
    assert.deepEqual({ ...(await loginPromise) }, { ok: true })
    env.core.markEnteredLobby()
    assert.equal(env.navStore.getCurrentRoute().type, 'Lobby')
    assert.equal(env.usersModel.getIsLoggedIn(), true)
    assert.equal(env.storage.getSavedSessionToken(), 'persist-logout-tok')
    assert.equal(env.storage.getSavedSessionAccount(), 'alice01')

    // 2. Logout sends MsgUserLogout, resets to Login, clears active session, keeps saved session.
    const logoutPromise = env.authCtrl.logout()
    await flushMicrotasks()
    const logoutReq = findLastFrame(ws1, m => m.getMsgUserLogout())
    assert.ok(logoutReq, 'expected MsgUserLogout request')

    ws1.emit('message', {
      data: makeFrame(
        logoutReq.requestId,
        env.MessageContainer.fromJson({
          MsgUserLogout: {
            s: {
              reason: env.usersConstants.LogoutTypeId.SelfRequest,
            },
          },
        }).encode(),
      ),
    })
    assert.deepEqual({ ...(await logoutPromise) }, { ok: true })
    assert.equal(env.navStore.getCurrentRoute().type, 'Login')
    assert.equal(env.usersModel.getIsLoggedIn(), false)
    assert.equal(env.usersModel.getActiveSessionToken(), null)
    assert.equal(env.storage.getSavedSessionToken(), 'persist-logout-tok')
    assert.equal(env.storage.getSavedSessionAccount(), 'alice01')
    assert.equal(env.authCtrl.getSnapshot().hasSavedSession, true)
    assert.equal(env.authCtrl.getSnapshot().savedAccount, 'alice01')
    assert.equal(env.authCtrl.getSnapshot().phase, 'idle')

    // 3. Disconnect & reconnect while on Login must NOT auto-relogin.
    const instancesBefore = env.instances.length
    ws1.emit('close')
    let ws2 = null
    for (let i = 0; i < 5 && env.instances.length === instancesBefore; ++i) {
      env.wsTimers.fireAll()
      await flushMicrotasks()
    }
    ws2 = env.instances.length > instancesBefore ? env.instances.at(-1) : ws1
    if (ws2 !== ws1) {
      ws2.readyState = env.MockWebSocket.OPEN
      ws2.emit('open')
      await flushMicrotasks()
    }
    assert.equal(
      findLastFrame(ws2, m => m.getMsgUserLoginBySessionToken()),
      undefined,
      'must not auto-relogin on reconnect after logout',
    )
    assert.equal(env.usersModel.getIsLoggedIn(), false)
    assert.equal(env.navStore.getCurrentRoute().type, 'Login')

    // 4. Explicit loginWithSavedSession uses preserved token with isAutoRelogin=false.
    const reloginPromise = env.authCtrl.loginWithSavedSession()
    await flushMicrotasks()
    const reloginReq = findLastFrame(ws2, m => m.getMsgUserLoginBySessionToken())
    assert.ok(reloginReq, 'expected MsgUserLoginBySessionToken request')
    assert.equal(reloginReq.decoded.getMsgUserLoginBySessionToken().getC().getSessionToken(), 'persist-logout-tok')
    assert.equal(reloginReq.decoded.getMsgUserLoginBySessionToken().getC().getIsAutoRelogin(), false)

    ws2.emit('message', {
      data: makeFrame(
        reloginReq.requestId,
        env.MessageContainer.fromJson({
          MsgUserLoginBySessionToken: {
            s: {
              sessionExpireTime: 999999,
              isAutoRelogin: false,
              userSelfInfo: { userId: 42, nickname: 'alice01' },
            },
          },
        }).encode(),
      ),
    })
    assert.deepEqual({ ...(await reloginPromise) }, { ok: true })
    assert.equal(env.usersModel.getIsLoggedIn(), true)
    assert.equal(env.authCtrl.getSnapshot().phase, 'authenticated')
  } finally {
    env.netMgr.setReconnectRandomForTest(null)
    env.cleanup()
  }
})
