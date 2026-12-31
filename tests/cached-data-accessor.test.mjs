import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const timerApi = {
  setTimeout: (...args) => globalThis.setTimeout(...args),
  clearTimeout: id => globalThis.clearTimeout(id),
}
const sockets = []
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
    this.listeners = new Map()
    sockets.push(this)
  }
  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set())
    this.listeners.get(type).add(listener)
  }
  removeEventListener(type, listener) {
    this.listeners.get(type)?.delete(listener)
  }
  send() {}
  close() {
    this.readyState = MockWebSocket.CLOSED
  }
  emit(type, event = {}) {
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
      listener(event)
    }
  }
}

const load = await loadInternalModules({
  WebSocket: MockWebSocket,
  Uint8Array: globalThis.Uint8Array,
  ArrayBuffer: globalThis.ArrayBuffer,
  window: { URL, Number, GAME_VERSION: 'Test' },
  setTimeout: (...args) => timerApi.setTimeout(...args),
  clearTimeout: id => timerApi.clearTimeout(id),
})
const { CachedDataAccessor } = await load(path.join(root, 'src', 'auxiliaryTypes', 'CachedDataAccessor.ts'))
const manager = await load(path.join(root, 'src', 'networks', 'Manager.ts'))
const { ServerErrorCode } = await load(path.join(root, 'src', 'utils', 'ServerErrorCode.ts'))

function ensureConnected() {
  manager.init()
  const ws = sockets.at(-1)
  ws.readyState = MockWebSocket.OPEN
  ws.emit('open')
  return ws
}

function rateLimitErr() {
  return {
    ok: false,
    reason: 'serverError',
    errorCode: ServerErrorCode.Common_RequestTooFrequent_0001,
  }
}

async function flushMicrotasks(count = 6) {
  for (let i = 0; i < count; i++) {
    await Promise.resolve()
  }
}

function mockRetryTimers(t, expectedDelay = 1000) {
  let nextId = 0
  const timers = new Map()
  t.mock.method(timerApi, 'setTimeout', (listener, delay, ...args) => {
    assert.equal(delay, expectedDelay)
    const id = ++nextId
    timers.set(id, () => listener(...args))
    return id
  })
  t.mock.method(timerApi, 'clearTimeout', id => timers.delete(id))
  return {
    timers,
    fire() {
      for (const [id, callback] of [...timers]) {
        timers.delete(id)
        callback()
      }
    },
  }
}

test('successful data receipt cancels a pending retry and resolves all waiting callers', async t => {
  ensureConnected()
  const { timers, fire } = mockRetryTimers(t)
  const requests = []
  const accessor = new CachedDataAccessor({
    fetchData: async key => {
      requests.push(key)
      return rateLimitErr()
    },
  })
  const first = accessor.getData('key')
  const second = accessor.getData('key')
  await flushMicrotasks()
  assert.equal(timers.size, 1)

  accessor.setData('key', 'value')
  assert.equal(timers.size, 0)
  assert.equal(await first, 'value')
  assert.equal(await second, 'value')
  fire()
  assert.deepEqual(requests, ['key'])
  assert.equal(await accessor.getData('key'), 'value')
  assert.deepEqual(requests, ['key'])
})

test('completing one key with missing data does not cancel another key retry', async t => {
  ensureConnected()
  const { timers, fire } = mockRetryTimers(t)
  const requests = []
  const accessor = new CachedDataAccessor({
    fetchData: async key => {
      requests.push(key)
      return rateLimitErr()
    },
  })
  const first = accessor.getData('first')
  const second = accessor.getData('second')
  await flushMicrotasks()
  assert.equal(timers.size, 2)

  accessor.setData('first', null)
  assert.equal(await first, null)
  assert.equal(timers.size, 1)
  fire()
  await flushMicrotasks()
  assert.deepEqual(requests, ['first', 'second', 'second'])
  accessor.setData('second', 'value')
  assert.equal(await second, 'value')
  assert.equal(timers.size, 0)
})

test('success received synchronously during a retry resets its retry count', async t => {
  ensureConnected()
  const { timers, fire } = mockRetryTimers(t)
  let requests = 0
  const accessor = new CachedDataAccessor({
    fetchData: key => {
      if (++requests === 2) {
        accessor.setData(key, 'value')
        return Promise.resolve({ ok: true, data: 'late-ignored' })
      }
      return Promise.resolve(rateLimitErr())
    },
  })
  const pending = accessor.getData('key')
  await flushMicrotasks()
  assert.equal(timers.size, 1)
  fire()

  assert.equal(await pending, 'value')
  assert.equal(requests, 2)
  assert.equal(timers.size, 0)
  assert.equal(accessor._requestRetryCountDict.get('key'), 0)
  assert.equal(accessor._requestRetryTimeoutDict.has('key'), false)
})

test('untouched keys share one frozen idle snapshot without mutating internal maps', () => {
  const accessor = new CachedDataAccessor({ fetchData: () => new Promise(() => {}) })
  const a = accessor.getEntrySnapshot('missing-a')
  const b = accessor.getEntrySnapshot('missing-b')

  assert.equal(Object.is(a, b), true)
  assert.equal(Object.isFrozen(a), true)
  assert.deepEqual({ ...a }, {
    status: 'idle',
    data: null,
    hasData: false,
    isFetching: false,
    isStale: false,
    error: null,
    updatedAt: null,
    revision: 0,
  })
  assert.equal(accessor.getHasKey('missing-a'), false)
  assert.equal(accessor._entrySnapshotDict.size, 0)
})

test('setData with null marks hasData true, freezes snapshot, and keeps reference stable on cache hits', async () => {
  const requests = []
  const notifications = []
  const accessor = new CachedDataAccessor({
    fetchData: key => {
      requests.push(key)
      return new Promise(() => {})
    },
  })
  accessor.subscribe('k', () => notifications.push(accessor.getEntrySnapshot('k')))

  accessor.setData('k', null)
  const snap1 = accessor.getEntrySnapshot('k')
  const snap2 = accessor.getEntrySnapshot('k')

  assert.equal(Object.is(snap1, snap2), true)
  assert.equal(Object.isFrozen(snap1), true)
  assert.equal(accessor.getHasKey('k'), true)
  assert.equal(snap1.status, 'ready')
  assert.equal(snap1.data, null)
  assert.equal(snap1.hasData, true)
  assert.equal(snap1.isFetching, false)
  assert.equal(snap1.isStale, false)
  assert.equal(snap1.error, null)
  assert.equal(typeof snap1.updatedAt, 'number')
  assert.equal(snap1.revision, 1)
  assert.equal(notifications.length, 1)

  assert.equal(await accessor.getData('k'), null)
  assert.deepEqual(requests, [])
  assert.equal(notifications.length, 1)
  assert.equal(Object.is(accessor.getEntrySnapshot('k'), snap1), true)
})

test('forceNew refresh preserves ready status and old data while fetching (SWR)', async () => {
  const requests = []
  const states = []
  const accessor = new CachedDataAccessor({
    fetchData: key => {
      requests.push(key)
      return new Promise(() => {})
    },
  })
  accessor.setData('k', 'old')

  accessor.subscribe('k', () => {
    const s = accessor.getEntrySnapshot('k')
    states.push({ status: s.status, data: s.data, hasData: s.hasData, isFetching: s.isFetching, revision: s.revision })
  })

  const first = accessor.getData('k', true)
  const second = accessor.getData('k', true)
  assert.deepEqual(requests, ['k'])
  assert.deepEqual(states, [
    { status: 'ready', data: 'old', hasData: true, isFetching: true, revision: 2 },
  ])

  accessor.setData('k', 'new')
  assert.equal(await first, 'new')
  assert.equal(await second, 'new')
  assert.deepEqual(states, [
    { status: 'ready', data: 'old', hasData: true, isFetching: true, revision: 2 },
    { status: 'ready', data: 'new', hasData: true, isFetching: false, revision: 3 },
  ])
})

test('invalidate supports stale-while-revalidate, clearData, refetch, and invalidateAll', async () => {
  const requests = []
  const accessor = new CachedDataAccessor({
    fetchData: key => {
      requests.push(key)
      return new Promise(() => {})
    },
  })

  // Untouched key without refetch is a no-op
  let untouchedNotified = 0
  accessor.subscribe('untouched', () => { untouchedNotified++ })
  accessor.invalidate('untouched')
  assert.equal(untouchedNotified, 0)
  assert.equal(accessor._entrySnapshotDict.has('untouched'), false)

  accessor.setData('a', 'v1')
  accessor.setData('b', 'b1')

  let aNotifications = 0
  accessor.subscribe('a', () => { aNotifications++ })
  accessor.invalidate('a')
  const staleSnap = accessor.getEntrySnapshot('a')
  assert.equal(staleSnap.status, 'ready')
  assert.equal(staleSnap.data, 'v1')
  assert.equal(staleSnap.hasData, true)
  assert.equal(staleSnap.isStale, true)
  assert.equal(accessor.getHasKey('a'), true)
  assert.equal(aNotifications, 1)

  // Repeated invalidate when already stale is idempotent
  accessor.invalidate('a')
  assert.equal(aNotifications, 1)
  assert.equal(Object.is(accessor.getEntrySnapshot('a'), staleSnap), true)

  // Next getData refetches stale data
  const refetchPromise = accessor.getData('a')
  assert.deepEqual(requests, ['a'])
  assert.equal(accessor.getEntrySnapshot('a').isFetching, true)
  assert.equal(accessor.getEntrySnapshot('a').data, 'v1')

  // clearData while fetching transitions status to loading and drops cached value
  accessor.invalidate('a', { clearData: true })
  const clearedWhileFetching = accessor.getEntrySnapshot('a')
  assert.equal(clearedWhileFetching.status, 'loading')
  assert.equal(clearedWhileFetching.data, null)
  assert.equal(clearedWhileFetching.hasData, false)
  assert.equal(clearedWhileFetching.isFetching, true)
  assert.equal(clearedWhileFetching.isStale, false)
  assert.equal(clearedWhileFetching.updatedAt, null)
  assert.equal(accessor.getHasKey('a'), false)

  // refetch while already in-flight does not trigger duplicate request
  accessor.invalidate('a', { refetch: true })
  assert.deepEqual(requests, ['a'])

  accessor.setData('a', 'v2')
  assert.equal(await refetchPromise, 'v2')
  assert.equal(accessor.getEntrySnapshot('a').data, 'v2')

  // invalidateAll marks all known keys stale
  accessor.invalidateAll()
  assert.equal(accessor.getEntrySnapshot('a').isStale, true)
  assert.equal(accessor.getEntrySnapshot('b').isStale, true)

  // invalidateAll with clearData clears all known keys
  accessor.invalidateAll({ clearData: true })
  assert.equal(accessor.getEntrySnapshot('a').status, 'idle')
  assert.equal(accessor.getEntrySnapshot('a').hasData, false)
  assert.equal(accessor.getEntrySnapshot('b').status, 'idle')
  assert.equal(accessor.getEntrySnapshot('b').hasData, false)

  // invalidate with refetch triggers immediate fetch on non-fetching key
  accessor.invalidate('b', { refetch: true })
  assert.deepEqual(requests, ['a', 'b'])
  assert.equal(accessor.getEntrySnapshot('b').status, 'loading')
  assert.equal(accessor.getEntrySnapshot('b').isFetching, true)
  accessor.setData('b', 'b2')
})

test('default maxRetryCount is 5 and exceeding retry limit clears pending requests with error snapshot', async t => {
  ensureConnected()
  const { timers, fire } = mockRetryTimers(t, 1000)
  const requests = []
  const accessor = new CachedDataAccessor({
    fetchData: async key => {
      requests.push(key)
      return rateLimitErr()
    },
  })

  const p1 = accessor.getData('k')
  const p2 = accessor.getData('k')
  for (let i = 1; i <= 5; i++) {
    await flushMicrotasks()
    const snap = accessor.getEntrySnapshot('k')
    assert.equal(snap.status, 'loading')
    assert.equal(snap.isFetching, true)
    assert.equal(timers.size, 1)
    fire()
  }
  await flushMicrotasks()
  assert.equal(requests.length, 6)

  assert.equal(timers.size, 0)
  assert.equal(accessor._requestDict.has('k'), false)
  const errSnap = accessor.getEntrySnapshot('k')
  assert.equal(errSnap.status, 'error')
  assert.equal(errSnap.isFetching, false)
  assert.equal(errSnap.error?.name, 'RpcError')
  assert.equal(errSnap.error?.reason, 'serverError')
  assert.equal(errSnap.error?.errorCode, ServerErrorCode.Common_RequestTooFrequent_0001)

  assert.equal(await p1, null)
  assert.equal(await p2, null)
})

test('custom maxRetryCount and retryDelayMs handle SWR refetch failure without rejecting or losing old data', async t => {
  ensureConnected()
  const { timers, fire } = mockRetryTimers(t, 250)
  const requests = []
  let shouldRecover = false
  const accessor = new CachedDataAccessor({
    maxRetryCount: 2,
    retryDelayMs: 250,
    fetchData: async key => {
      requests.push(key)
      return shouldRecover ? { ok: true, data: 'fresh' } : rateLimitErr()
    },
  })

  accessor.setData('k', 'cached')
  const pending = accessor.getData('k', true)

  await flushMicrotasks()
  assert.equal(accessor.getEntrySnapshot('k').status, 'ready')
  assert.equal(accessor.getEntrySnapshot('k').data, 'cached')
  assert.equal(accessor.getEntrySnapshot('k').error?.errorCode, ServerErrorCode.Common_RequestTooFrequent_0001)
  assert.equal(timers.size, 1)
  fire()

  await flushMicrotasks()
  assert.equal(accessor.getEntrySnapshot('k').error?.errorCode, ServerErrorCode.Common_RequestTooFrequent_0001)
  assert.equal(timers.size, 1)
  fire()

  await flushMicrotasks()
  assert.equal(timers.size, 0)
  assert.equal(accessor._requestDict.has('k'), false)
  const errSnap = accessor.getEntrySnapshot('k')
  assert.equal(errSnap.status, 'error')
  assert.equal(errSnap.hasData, true)
  assert.equal(errSnap.data, 'cached')
  assert.equal(errSnap.isFetching, false)
  assert.equal(errSnap.error?.name, 'RpcError')
  assert.equal(errSnap.error?.errorCode, ServerErrorCode.Common_RequestTooFrequent_0001)
  // Pending SWR refetch callers resolve to null (never reject, never return stale data)
  assert.equal(await pending, null)

  // Retry after error keeps existing cached data and returns to ready + isFetching
  shouldRecover = true
  const retryPromise = accessor.getData('k')
  const retryingSnap = accessor.getEntrySnapshot('k')
  assert.equal(retryingSnap.status, 'ready')
  assert.equal(retryingSnap.data, 'cached')
  assert.equal(retryingSnap.isFetching, true)
  assert.equal(retryingSnap.error, null)
  assert.equal(await retryPromise, 'fresh')
  assert.equal(requests.length, 4)
})

test('abortPending releases single, null, and all pending requests with appropriate fallback status', async t => {
  ensureConnected()
  const { timers } = mockRetryTimers(t, 1000)
  const accessor = new CachedDataAccessor({
    fetchData: async key => {
      if (key === 'loading-1') {
        return rateLimitErr()
      }
      return new Promise(() => {})
    },
  })

  // No-op on untouched key
  accessor.abortPending('untouched')
  assert.equal(accessor._entrySnapshotDict.has('untouched'), false)

  // No-op on ready non-fetching key
  accessor.setData('ready', 'ok')
  const readySnap = accessor.getEntrySnapshot('ready')
  accessor.abortPending('ready')
  assert.equal(Object.is(accessor.getEntrySnapshot('ready'), readySnap), true)

  // Abort loading key without reason -> idle
  const loadingNoReason = accessor.getData('loading-1')
  await flushMicrotasks()
  assert.equal(timers.size, 1)
  accessor.abortPending('loading-1')
  assert.equal(timers.size, 0)
  assert.equal(await loadingNoReason, null)
  assert.equal(accessor.getEntrySnapshot('loading-1').status, 'idle')
  assert.equal(accessor.getEntrySnapshot('loading-1').isFetching, false)
  assert.equal(accessor.getEntrySnapshot('loading-1').error, null)

  // Abort loading key with reason -> error
  const reason = new Error('disconnected')
  const loadingWithReason = accessor.getData('loading-2')
  accessor.abortPending('loading-2', reason)
  assert.equal(await loadingWithReason, null)
  assert.equal(accessor.getEntrySnapshot('loading-2').status, 'error')
  assert.equal(accessor.getEntrySnapshot('loading-2').isFetching, false)
  assert.equal(accessor.getEntrySnapshot('loading-2').error, reason)

  // Abort SWR refetch -> stays ready with old data, pending promise resolves to null
  const swrRefetch = accessor.getData('ready', true)
  assert.equal(accessor.getEntrySnapshot('ready').isFetching, true)
  accessor.abortPending('ready')
  assert.equal(await swrRefetch, null)
  assert.equal(accessor.getEntrySnapshot('ready').status, 'ready')
  assert.equal(accessor.getEntrySnapshot('ready').data, 'ok')
  assert.equal(accessor.getEntrySnapshot('ready').isFetching, false)

  // Abort all pending keys when called without arguments
  const allA = accessor.getData('all-a')
  const allB = accessor.getData('all-b')
  accessor.abortPending(undefined, 'logout')
  assert.equal(await allA, null)
  assert.equal(await allB, null)
  assert.equal(accessor.getEntrySnapshot('all-a').status, 'error')
  assert.equal(accessor.getEntrySnapshot('all-a').error, 'logout')
  assert.equal(accessor.getEntrySnapshot('all-b').status, 'error')
  assert.equal(accessor.getEntrySnapshot('all-b').error, 'logout')

  // Null is treated as a real key, not "abort all"
  const nullAccessor = new CachedDataAccessor({ fetchData: () => new Promise(() => {}) })
  const nullPending = nullAccessor.getData(null)
  const otherPending = nullAccessor.getData('other')
  nullAccessor.abortPending(null)
  assert.equal(await nullPending, null)
  assert.equal(nullAccessor.getEntrySnapshot(null).status, 'idle')
  assert.equal(nullAccessor.getEntrySnapshot('other').status, 'loading')
  assert.equal(nullAccessor.getEntrySnapshot('other').isFetching, true)
  nullAccessor.setData('other', 'done')
  assert.equal(await otherPending, 'done')
})

test('subscribe and subscribeAll enforce key isolation, idempotent unsubscribe, and reentrancy safety', () => {
  const accessor = new CachedDataAccessor({ fetchData: () => new Promise(() => {}) })
  const calls = []

  let unsubB = () => {}
  let unsubA = () => {}
  let unsubAddedDuringNotify = () => {}
  const unsubA1 = accessor.subscribe('k', () => {
    calls.push('a1')
    unsubA1()
    unsubA1() // idempotent
    unsubB()
    unsubAddedDuringNotify = accessor.subscribe('k', () => calls.push('late'))
  })
  unsubB = accessor.subscribe('k', () => calls.push('b'))
  unsubA = accessor.subscribe('other', () => calls.push('other'))

  const allKeys = []
  let unsubAll2 = () => {}
  const unsubAll1 = accessor.subscribeAll(key => {
    allKeys.push(`all1:${key}`)
    unsubAll1()
    unsubAll1() // idempotent
    unsubAll2()
  })
  unsubAll2 = accessor.subscribeAll(key => allKeys.push(`all2:${key}`))

  accessor.setData('k', 'v1')
  assert.deepEqual(calls, ['a1'])
  assert.deepEqual(allKeys, ['all1:k'])

  // Next update triggers listener added during previous notification, not unsubscribed ones
  accessor.setData('k', 'v2')
  assert.deepEqual(calls, ['a1', 'late'])
  assert.deepEqual(allKeys, ['all1:k'])

  // Cleanup leaves no lingering listener sets
  unsubAddedDuringNotify()
  unsubA()
  assert.equal(accessor._keyListenerDict.size, 0)
  assert.equal(accessor._allListeners.size, 0)
})

test('getData skips fetchData when a subscriber synchronously aborts or satisfies the request', async () => {
  const requests = []
  const accessor = new CachedDataAccessor({
    fetchData: key => {
      requests.push(key)
      return new Promise(() => {})
    },
  })

  const unsubAbort = accessor.subscribe('abort-key', () => {
    if (accessor.getEntrySnapshot('abort-key').isFetching) {
      accessor.abortPending('abort-key')
    }
  })
  const aborted = accessor.getData('abort-key')
  unsubAbort()
  assert.equal(await aborted, null)
  assert.deepEqual(requests, [])
  assert.equal(accessor.getEntrySnapshot('abort-key').status, 'idle')
  assert.equal(accessor._requestDict.has('abort-key'), false)
  assert.equal(accessor._activeFetchTokenDict.has('abort-key'), false)

  const unsubSet = accessor.subscribe('set-key', () => {
    if (accessor.getEntrySnapshot('set-key').isFetching) {
      accessor.setData('set-key', 'sync-value')
    }
  })
  const resolved = accessor.getData('set-key')
  unsubSet()
  assert.equal(await resolved, 'sync-value')
  assert.deepEqual(requests, [])
  assert.equal(accessor.getEntrySnapshot('set-key').status, 'ready')
  assert.equal(accessor.getEntrySnapshot('set-key').data, 'sync-value')
  assert.equal(accessor._requestDict.has('set-key'), false)
  assert.equal(accessor._activeFetchTokenDict.has('set-key'), false)
})

test('late fetchData completions are ignored after abortPending, setData, or exhaustion, and disconnect cancels pending retry', async t => {
  const ws = ensureConnected()
  const { timers, fire } = mockRetryTimers(t, 1000)
  manager.setReconnectRandomForTest(() => 0.5)

  try {
    // 1. Late resolution after abortPending / setData is ignored (Active Fetch Token)
    const resolvers = new Map()
    const accessor = new CachedDataAccessor({
      maxRetryCount: 1,
      retryDelayMs: 1000,
      fetchData: key => new Promise(resolve => { resolvers.set(key, resolve) }),
    })

    const pAborted = accessor.getData('aborted')
    accessor.abortPending('aborted')
    assert.equal(await pAborted, null)
    const abortedSnap = accessor.getEntrySnapshot('aborted')
    let abortedNotified = 0
    accessor.subscribe('aborted', () => { abortedNotified++ })
    resolvers.get('aborted')({ ok: true, data: 'late-ok' })
    await flushMicrotasks()
    assert.equal(abortedNotified, 0)
    assert.equal(Object.is(accessor.getEntrySnapshot('aborted'), abortedSnap), true)

    const pSet = accessor.getData('settled')
    accessor.setData('settled', 'winner')
    assert.equal(await pSet, 'winner')
    const settledSnap = accessor.getEntrySnapshot('settled')
    let settledNotified = 0
    accessor.subscribe('settled', () => { settledNotified++ })
    resolvers.get('settled')(rateLimitErr())
    await flushMicrotasks()
    assert.equal(settledNotified, 0)
    assert.equal(timers.size, 0)
    assert.equal(Object.is(accessor.getEntrySnapshot('settled'), settledSnap), true)

    // 2. Disconnecting while a 0001 retry timer is pending fails immediately without re-invoking fetchData
    let disconnectCalls = 0
    const retryAccessor = new CachedDataAccessor({
      maxRetryCount: 3,
      retryDelayMs: 1000,
      fetchData: async () => {
        ++disconnectCalls
        return rateLimitErr()
      },
    })
    const pDisc = retryAccessor.getData('disc')
    await flushMicrotasks()
    assert.equal(disconnectCalls, 1)
    assert.equal(timers.size, 1)

    ws.emit('close')
    assert.equal(manager.isConnected(), false)
    fire()
    assert.equal(await pDisc, null)
    assert.equal(disconnectCalls, 1)
    assert.equal(retryAccessor.getEntrySnapshot('disc').status, 'error')
    assert.equal(retryAccessor.getEntrySnapshot('disc').error?.name, 'RpcError')
    assert.equal(retryAccessor.getEntrySnapshot('disc').error?.reason, 'disconnected')
  } finally {
    manager.setReconnectRandomForTest(null)
  }
})

test('abortPending treats null reason as no reason and cleans _activeFetchTokenDict on all resolutions', async t => {
  ensureConnected()
  const { timers, fire } = mockRetryTimers(t, 1000)
  const accessor = new CachedDataAccessor({
    maxRetryCount: 0,
    fetchData: async key => {
      if (key === 'fail-data') {
        return rateLimitErr()
      }
      return new Promise(() => {})
    },
  })

  // null reason falls back to idle with error: null
  const nullReasonPending = accessor.getData('null-reason')
  accessor.abortPending('null-reason', null)
  assert.equal(await nullReasonPending, null)
  assert.equal(accessor.getEntrySnapshot('null-reason').status, 'idle')
  assert.equal(accessor.getEntrySnapshot('null-reason').error, null)
  assert.equal(accessor._activeFetchTokenDict.has('null-reason'), false)

  // setData cleans _activeFetchTokenDict
  const setDataPending = accessor.getData('set-data')
  accessor.setData('set-data', 'value')
  assert.equal(await setDataPending, 'value')
  assert.equal(accessor._activeFetchTokenDict.has('set-data'), false)

  // retry exhaustion cleans _activeFetchTokenDict
  const failPending = accessor.getData('fail-data')
  await flushMicrotasks()
  assert.equal(await failPending, null)
  assert.equal(accessor._activeFetchTokenDict.has('fail-data'), false)
  assert.equal(timers.size, 0)
  fire()
})

test('fetchData enforces Active Fetch Token single-write ownership and retries only on Common_RequestTooFrequent_0001 while connected', async t => {
  const sockets = []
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
      this.listeners = new Map()
      sockets.push(this)
    }
    addEventListener(type, listener) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set())
      this.listeners.get(type).add(listener)
    }
    removeEventListener(type, listener) {
      this.listeners.get(type)?.delete(listener)
    }
    send() {}
    close() {
      this.readyState = MockWebSocket.CLOSED
    }
    emit(type, event = {}) {
      for (const listener of [...(this.listeners.get(type) ?? [])]) {
        listener(event)
      }
    }
  }

  let nextRetryId = 0
  const timers = new Map()
  const fire = () => {
    for (const [id, callback] of [...timers]) {
      timers.delete(id)
      callback()
    }
  }

  const localLoad = await loadInternalModules({
    WebSocket: MockWebSocket,
    Uint8Array: globalThis.Uint8Array,
    ArrayBuffer: globalThis.ArrayBuffer,
    window: { URL, Number, GAME_VERSION: 'Test' },
    setTimeout: (listener, delay, ...args) => {
      const id = ++nextRetryId
      timers.set(id, () => listener(...args))
      assert.equal(typeof delay, 'number')
      return id
    },
    clearTimeout: id => timers.delete(id),
  })
  const { CachedDataAccessor: LocalAccessor } = await localLoad(path.join(root, 'src', 'auxiliaryTypes', 'CachedDataAccessor.ts'))
  const { ServerErrorCode } = await localLoad(path.join(root, 'src', 'utils', 'ServerErrorCode.ts'))
  const manager = await localLoad(path.join(root, 'src', 'networks', 'Manager.ts'))

  const connect = () => {
    manager.init()
    const ws = sockets.at(-1)
    ws.readyState = MockWebSocket.OPEN
    ws.emit('open')
    return ws
  }

  const ws = connect()
  assert.equal(manager.isConnected(), true)
  assert.ok(t)

  // 1. Active Fetch Token: if Proxy already calls setData before fetchData resolves, no second write or revision bump occurs.
  let resolveFetch
  const singleWriteAccessor = new LocalAccessor({
    fetchData: () => new Promise(resolve => { resolveFetch = resolve }),
  })
  let notifications = 0
  singleWriteAccessor.subscribe('k', () => { ++notifications })
  const pSingle = singleWriteAccessor.getData('k')
  assert.equal(singleWriteAccessor._activeFetchTokenDict.has('k'), true)
  assert.equal(notifications, 1) // loading

  singleWriteAccessor.setData('k', 'proxy-value')
  assert.equal(singleWriteAccessor._activeFetchTokenDict.has('k'), false)
  assert.equal(await pSingle, 'proxy-value')
  const revAfterProxyWrite = singleWriteAccessor.getEntrySnapshot('k').revision
  assert.equal(notifications, 2)

  resolveFetch({ ok: true, data: 'late-fetch-value' })
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(singleWriteAccessor.getEntrySnapshot('k').data, 'proxy-value')
  assert.equal(singleWriteAccessor.getEntrySnapshot('k').revision, revAfterProxyWrite)
  assert.equal(notifications, 2)

  // 2. Retry only on Common_RequestTooFrequent_0001 while connected.
  const attempts = []
  const responses = [
    { ok: false, reason: 'serverError', errorCode: ServerErrorCode.Common_RequestTooFrequent_0001 },
    { ok: false, reason: 'serverError', errorCode: ServerErrorCode.Common_RequestTooFrequent_0001 },
    { ok: true, data: 'recovered' },
  ]
  const retryAccessor = new LocalAccessor({
    maxRetryCount: 2,
    retryDelayMs: 50,
    fetchData: async key => {
      attempts.push(key)
      return responses.shift()
    },
  })
  const pRetry = retryAccessor.getData('rate')
  for (let i = 0; i < 6; ++i) await Promise.resolve()
  assert.equal(timers.size, 1)
  assert.equal(retryAccessor.getEntrySnapshot('rate').isFetching, true)
  fire()
  for (let i = 0; i < 6; ++i) await Promise.resolve()
  assert.equal(timers.size, 1)
  fire()
  assert.equal(await pRetry, 'recovered')
  assert.deepEqual(attempts, ['rate', 'rate', 'rate'])

  // 3. Offline 0001 fails immediately without retry.
  ws.emit('close')
  assert.equal(manager.isConnected(), false)
  timers.clear()
  let offlineCalls = 0
  const offlineAccessor = new LocalAccessor({
    maxRetryCount: 3,
    retryDelayMs: 50,
    fetchData: async () => {
      ++offlineCalls
      return { ok: false, reason: 'serverError', errorCode: ServerErrorCode.Common_RequestTooFrequent_0001 }
    },
  })
  assert.equal(await offlineAccessor.getData('offline'), null)
  assert.equal(offlineCalls, 1)
  assert.equal(timers.size, 0)
  assert.equal(offlineAccessor.getEntrySnapshot('offline').status, 'error')
  assert.equal(offlineAccessor.getEntrySnapshot('offline').error.errorCode, ServerErrorCode.Common_RequestTooFrequent_0001)

  // 4. Non-0001 errors fail immediately without retry even while connected.
  connect()
  assert.equal(manager.isConnected(), true)
  timers.clear()
  for (const failure of [
    { ok: false, reason: 'serverError', errorCode: ServerErrorCode.ExeUserLogin_DoExecute_0001 },
    { ok: false, reason: 'timeout' },
    { ok: false, reason: 'disconnected' },
    { ok: false, reason: 'notConnected' },
    { ok: false, reason: 'protocolError' },
  ]) {
    let calls = 0
    const acc = new LocalAccessor({
      maxRetryCount: 3,
      retryDelayMs: 50,
      fetchData: async () => {
        ++calls
        return failure
      },
    })
    assert.equal(await acc.getData('err'), null)
    assert.equal(calls, 1)
    assert.equal(timers.size, 0)
    assert.equal(acc.getEntrySnapshot('err').status, 'error')
    assert.equal(acc.getEntrySnapshot('err').error.reason, failure.reason)
  }
})
