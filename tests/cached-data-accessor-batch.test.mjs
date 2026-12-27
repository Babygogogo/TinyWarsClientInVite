import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const warnMessages = []
const mockConsole = {
  ...console,
  warn: (...args) => warnMessages.push(args),
}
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
  console: mockConsole,
  window: { URL, Number, GAME_VERSION: 'Test', CLIENT_VERSION: 'DEVELOP', console: mockConsole },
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

async function flushMicrotasks(count = 8) {
  for (let i = 0; i < count; i++) {
    await Promise.resolve()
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

function mockTimers(t, { startId = 1 } = {}) {
  let nextId = startId
  const timers = new Map()
  const clearedIds = []
  t.mock.method(timerApi, 'setTimeout', (listener, delay, ...args) => {
    const id = nextId++
    timers.set(id, { delay, callback: () => listener(...args) })
    return id
  })
  t.mock.method(timerApi, 'clearTimeout', id => {
    clearedIds.push(id)
    timers.delete(id)
  })
  return {
    timers,
    clearedIds,
    fireAll() {
      for (const [id, entry] of [...timers]) {
        timers.delete(id)
        entry.callback()
      }
    },
    fireByDelay(delay) {
      let fired = 0
      for (const [id, entry] of [...timers]) {
        if (entry.delay === delay) {
          timers.delete(id)
          ++fired
          entry.callback()
        }
      }
      return fired
    },
  }
}

test('constructor validates fetchData/fetchBatch presence and maxBatchSize', () => {
  assert.throws(() => new CachedDataAccessor({}), /fetchData or fetchBatch/)
  assert.throws(() => new CachedDataAccessor({ fetchBatch: async () => ({ ok: true, data: new Map() }), maxBatchSize: 0 }), /maxBatchSize/)
  assert.throws(() => new CachedDataAccessor({ fetchBatch: async () => ({ ok: true, data: new Map() }), maxBatchSize: -3 }), /maxBatchSize/)
  assert.throws(() => new CachedDataAccessor({ fetchBatch: async () => ({ ok: true, data: new Map() }), maxBatchSize: 1.5 }), /maxBatchSize/)
})

test('single-track fetchBatch handles N=1 and coalesces same-microtask keys with dedup', async () => {
  const batches = []
  let singleCalled = false
  const accessor = new CachedDataAccessor({
    fetchData: async () => {
      singleCalled = true
      return { ok: true, data: 'wrong-track' }
    },
    fetchBatch: async keys => {
      batches.push([...keys])
      const map = new Map()
      for (const k of keys) {
        map.set(k, `val:${k}`)
      }
      return { ok: true, data: map }
    },
  })

  // N = 1 still goes through fetchBatch
  assert.equal(await accessor.getData(1), 'val:1')
  assert.equal(singleCalled, false)
  assert.deepEqual(batches, [[1]])

  // Same-tick requests (including duplicates) coalesce into one batch
  const p2 = accessor.getData(2)
  const p3 = accessor.getData(3)
  const p2Dup = accessor.getData(2)
  const p4 = accessor.getData(4)
  assert.equal(batches.length, 1)

  const results = await Promise.all([p2, p3, p2Dup, p4])
  assert.deepEqual(results, ['val:2', 'val:3', 'val:2', 'val:4'])
  assert.deepEqual(batches, [[1], [2, 3, 4]])
})

test('12ms batchWindowMs coalesces cross-macrotask keys and handles timer id 0 safely', async t => {
  const { timers, clearedIds, fireByDelay } = mockTimers(t, { startId: 0 })
  const batches = []
  const accessor = new CachedDataAccessor({
    batchWindowMs: 12,
    maxBatchSize: 64,
    fetchBatch: async keys => {
      batches.push([...keys])
      const map = new Map()
      for (const k of keys) map.set(k, k * 10)
      return { ok: true, data: map }
    },
  })

  const p1 = accessor.getData(1)
  assert.equal(timers.size, 1)
  assert.equal(timers.has(0), true) // verify timer id === 0 is tracked via != null, not truthiness
  assert.equal([...timers.values()][0].delay, 12)

  // Second key added while timer id 0 is active must NOT schedule a second timer
  const p2 = accessor.getData(2)
  assert.equal(timers.size, 1)
  assert.deepEqual(batches, [])

  // Preempting all pending keys cancels timer id 0 cleanly
  accessor.abortPending(1)
  accessor.abortPending(2)
  assert.equal(timers.size, 0)
  assert.deepEqual(clearedIds, [0])
  assert.deepEqual(await Promise.all([p1, p2]), [null, null])

  // New keys coalesce across the 12ms window and flush on expiry
  const p3 = accessor.getData(3)
  const p4 = accessor.getData(4)
  assert.equal(timers.size, 1)
  assert.equal(fireByDelay(12), 1)
  assert.deepEqual(await Promise.all([p3, p4]), [30, 40])
  assert.deepEqual(batches, [[3, 4]])
})

test('reaching maxBatchSize flushes immediately and cancels pending window timer; overflow auto-chunks', async t => {
  const { timers, clearedIds } = mockTimers(t, { startId: 10 })
  const batches = []
  const accessor = new CachedDataAccessor({
    batchWindowMs: 12,
    maxBatchSize: 3,
    fetchBatch: async keys => {
      batches.push([...keys])
      const map = new Map()
      for (const k of keys) map.set(k, `v${k}`)
      return { ok: true, data: map }
    },
  })

  const p1 = accessor.getData(1)
  const p2 = accessor.getData(2)
  assert.equal(timers.size, 1)
  assert.equal(batches.length, 0)

  // Third key hits maxBatchSize = 3 -> immediate flush + timer cancelled
  const p3 = accessor.getData(3)
  assert.equal(timers.size, 0)
  assert.equal(clearedIds.length, 1)
  assert.deepEqual(batches, [[1, 2, 3]])
  assert.deepEqual(await Promise.all([p1, p2, p3]), ['v1', 'v2', 'v3'])

  // Heavy chunking test: 20 keys with maxBatchSize = 16 -> [16, 4]
  const heavyBatches = []
  const heavyAccessor = new CachedDataAccessor({
    maxBatchSize: 16,
    batchWindowMs: 0,
    fetchBatch: async keys => {
      heavyBatches.push([...keys])
      const map = new Map()
      for (const k of keys) map.set(k, k)
      return { ok: true, data: map }
    },
  })
  const all = await Promise.all(Array.from({ length: 20 }, (_, i) => heavyAccessor.getData(i + 1)))
  assert.equal(all.length, 20)
  assert.equal(heavyBatches.length, 2)
  assert.equal(heavyBatches[0].length, 16)
  assert.equal(heavyBatches[1].length, 4)
})

test('absent keys in successful batch resolve to null with status ready and cache hits prevent re-fetch', async () => {
  const batches = []
  const fetchedEvents = []
  const accessor = new CachedDataAccessor({
    fetchBatch: async keys => {
      batches.push([...keys])
      const map = new Map([[1, 'one']])
      return { ok: true, data: map }
    },
    onDataFetched: (key, value) => {
      fetchedEvents.push([key, value])
    },
  })

  const [r1, r2] = await Promise.all([accessor.getData(1), accessor.getData(2)])
  assert.equal(r1, 'one')
  assert.equal(r2, null)
  assert.equal(accessor.getEntrySnapshot(2).status, 'ready')
  assert.equal(accessor.getEntrySnapshot(2).hasData, true)
  assert.equal(accessor.getEntrySnapshot(2).isFetching, false)
  assert.equal(accessor.getEntrySnapshot(2).data, null)
  assert.deepEqual(fetchedEvents, [[1, 'one'], [2, null]])

  // Cached null prevents repeated RPC calls
  assert.equal(await accessor.getData(2), null)
  assert.equal(batches.length, 1)
})

test('shared batch retry timer handles Common_RequestTooFrequent_0001, partial exhaustion, preemption pruning, and disconnect', async t => {
  const ws = ensureConnected()
  const { timers, fireAll } = mockTimers(t, { startId: 1 })
  const batches = []
  let attempt = 0
  const accessor = new CachedDataAccessor({
    maxRetryCount: 2,
    retryDelayMs: 500,
    fetchBatch: async keys => {
      batches.push([...keys])
      ++attempt
      if (attempt <= 2) {
        return rateLimitErr()
      }
      const map = new Map()
      for (const k of keys) map.set(k, `ok:${k}`)
      return { ok: true, data: map }
    },
  })

  const pA = accessor.getData('a')
  const pB = accessor.getData('b')
  const pC = accessor.getData('c')
  await flushMicrotasks()

  assert.deepEqual(batches, [['a', 'b', 'c']])
  assert.equal(timers.size, 1) // exactly ONE shared retry timer
  assert.equal([...timers.values()][0].delay, 500)

  // Preempt 'b' before retry fires -> pruned from retry batch, timer remains for 'a' and 'c'
  accessor.setData('b', 'pushed-b')
  assert.equal(await pB, 'pushed-b')
  assert.equal(timers.size, 1)

  fireAll()
  await flushMicrotasks()
  assert.deepEqual(batches, [['a', 'b', 'c'], ['a', 'c']])
  assert.equal(timers.size, 1)

  // Abort 'c' before second retry fires -> only 'a' retried
  accessor.abortPending('c')
  assert.equal(await pC, null)
  assert.equal(timers.size, 1)

  fireAll()
  await flushMicrotasks()
  assert.deepEqual(batches, [['a', 'b', 'c'], ['a', 'c'], ['a']])
  assert.equal(await pA, 'ok:a')
  assert.equal(timers.size, 0)

  // Disconnect while shared retry timer is pending fails all surviving keys without re-invoking fetchBatch
  let discCalls = 0
  const discAccessor = new CachedDataAccessor({
    maxRetryCount: 3,
    retryDelayMs: 250,
    fetchBatch: async () => {
      ++discCalls
      return rateLimitErr()
    },
  })
  const d1 = discAccessor.getData(1)
  const d2 = discAccessor.getData(2)
  await flushMicrotasks()
  assert.equal(discCalls, 1)
  assert.equal(timers.size, 1)
  ws.emit('close')
  fireAll()
  assert.deepEqual(await Promise.all([d1, d2]), [null, null])
  assert.equal(discCalls, 1)
  assert.equal(discAccessor.getEntrySnapshot(1).error?.reason, 'disconnected')
  assert.equal(discAccessor.getEntrySnapshot(2).error?.reason, 'disconnected')

  // Connected partial exhaustion: key 'hot' already retried once, 'fresh' has 0 prior retries
  ensureConnected()
  const partialBatches = []
  let pStep = 0
  const partialAccessor = new CachedDataAccessor({
    maxRetryCount: 1,
    retryDelayMs: 100,
    fetchBatch: async keys => {
      partialBatches.push([...keys])
      ++pStep
      if (pStep === 1) return rateLimitErr()
      const map = new Map()
      for (const k of keys) map.set(k, `res:${k}`)
      return { ok: true, data: map }
    },
  })
  const pHot = partialAccessor.getData('hot')
  const pFresh = partialAccessor.getData('fresh')
  partialAccessor._requestRetryCountDict.set('hot', 1)
  await flushMicrotasks()
  assert.equal(await pHot, null)
  assert.equal(partialAccessor.getEntrySnapshot('hot').status, 'error')
  assert.equal(timers.size, 1)
  fireAll()
  assert.equal(await pFresh, 'res:fresh')
  assert.deepEqual(partialBatches, [['hot', 'fresh'], ['fresh']])
})

test('late batch resolution ignores preempted keys, handles listener reentrancy, and abortPending clears all timers', async t => {
  ensureConnected()
  const { timers } = mockTimers(t, { startId: 1 })
  const deferred = createDeferred()
  const fetched = []
  const accessor = new CachedDataAccessor({
    fetchBatch: () => deferred.promise,
    onDataFetched: (k, v) => { fetched.push([k, v]) },
  })

  const p1 = accessor.getData(1)
  const p2 = accessor.getData(2)
  const p3 = accessor.getData(3)
  await flushMicrotasks()

  // Preempt key 1 before batch resolves
  accessor.setData(1, 'winner-1')
  assert.equal(await p1, 'winner-1')

  // Synchronous listener on key 2 aborts key 3 mid-loop
  const unsub = accessor.subscribe(2, () => {
    if (accessor.getEntrySnapshot(2).status === 'ready') {
      accessor.abortPending(3)
    }
  })

  deferred.resolve({
    ok: true,
    data: new Map([[1, 'late-1'], [2, 'val-2'], [3, 'aborted-3']]),
  })
  const [, r2, r3] = await Promise.all([p1, p2, p3])
  unsub()
  assert.equal(accessor.getEntrySnapshot(1).data, 'winner-1')
  assert.equal(r2, 'val-2')
  assert.equal(r3, null)
  assert.deepEqual(fetched, [[2, 'val-2']]) // neither preempted 1 nor mid-loop aborted 3 persists

  // Parameterless abortPending clears both flush timer and shared retry timer
  const retryAccessor = new CachedDataAccessor({
    batchWindowMs: 12,
    retryDelayMs: 500,
    maxRetryCount: 3,
    fetchBatch: async () => rateLimitErr(),
  })
  const rA = retryAccessor.getData('a')
  retryAccessor._flushPendingBatch()
  await flushMicrotasks()
  assert.equal(timers.size, 1) // retry timer
  const rB = retryAccessor.getData('b')
  assert.equal(timers.size, 2) // retry timer + 12ms flush timer

  retryAccessor.abortPending(undefined, 'logout')
  assert.equal(timers.size, 0)
  assert.deepEqual(await Promise.all([rA, rB]), [null, null])
  assert.equal(retryAccessor.getEntrySnapshot('a').error, 'logout')
  assert.equal(retryAccessor.getEntrySnapshot('b').error, 'logout')
})

test('onDataFetched skips failures and swallows sync throws / async rejections without unhandledRejection', async () => {
  warnMessages.length = 0
  const unhandled = []
  const onUnhandled = reason => unhandled.push(reason)
  process.on('unhandledRejection', onUnhandled)

  try {
    const called = []
    let mode = 'err'
    const accessor = new CachedDataAccessor({
      fetchBatch: async keys => {
        if (mode === 'err') return { ok: false, reason: 'serverError', errorCode: 999 }
        if (mode === 'throw') throw new Error('batch boom')
        const map = new Map()
        for (const k of keys) map.set(k, k)
        return { ok: true, data: map }
      },
      onDataFetched: key => {
        called.push(key)
        if (key === 'sync-throw') throw new Error('persist sync boom')
        if (key === 'async-reject') return Promise.reject(new Error('persist async boom'))
      },
    })

    assert.equal(await accessor.getData('err-k'), null)
    assert.deepEqual(called, [])

    mode = 'throw'
    assert.equal(await accessor.getData('throw-k'), null)
    assert.equal(accessor.getEntrySnapshot('throw-k').error?.message, 'batch boom')
    assert.deepEqual(called, [])

    mode = 'ok'
    assert.deepEqual(
      await Promise.all([accessor.getData('sync-throw'), accessor.getData('async-reject')]),
      ['sync-throw', 'async-reject'],
    )
    await flushMicrotasks()
    assert.deepEqual(called, ['sync-throw', 'async-reject'])
    assert.deepEqual(unhandled, [])
    assert.equal(warnMessages.length >= 2, true)
  } finally {
    process.off('unhandledRejection', onUnhandled)
  }
})
