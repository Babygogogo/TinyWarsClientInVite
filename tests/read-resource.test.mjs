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
const { createMemoryReadResource, createLayeredReadResource } = await load(path.join(root, 'src', 'auxiliaryTypes', 'ReadResource.ts'))
const manager = await load(path.join(root, 'src', 'networks', 'Manager.ts'))
const { ServerErrorCode } = await load(path.join(root, 'src', 'utils', 'ServerErrorCode.ts'))

function ensureConnected() {
  manager.init()
  const ws = sockets.at(-1)
  ws.readyState = MockWebSocket.OPEN
  ws.emit('open')
  return ws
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

async function flushMicrotasks(count = 4) {
  for (let i = 0; i < count; i++) {
    await Promise.resolve()
  }
}

test('memory ReadResource shares frozen idle snapshot, deduplicates load, and forwards composite normalizeKey + normalizeData', async () => {
  const requests = []
  const accessor = new CachedDataAccessor({
    fetchData: key => {
      requests.push(key)
      return new Promise(() => {})
    },
  })
  const controller = createMemoryReadResource({
    accessor,
    normalizeKey: k => `${k.campaignId}:${k.mapId}`,
    normalizeData: data => (Array.isArray(data) ? Object.freeze([...data]) : data),
  })
  const res = controller.resource

  const idleA = res.getSnapshot({ campaignId: 1, mapId: 10 })
  const idleB = res.getSnapshot({ campaignId: 2, mapId: 20 })
  assert.equal(Object.is(idleA, idleB), true)
  assert.equal(Object.isFrozen(idleA), true)
  assert.equal(idleA.status, 'idle')

  const keyEvents = []
  const allEvents = []
  res.subscribe({ campaignId: 1, mapId: 10 }, () => keyEvents.push(res.getSnapshot({ campaignId: 1, mapId: 10 })))
  res.subscribeAll(cacheKey => allEvents.push(cacheKey))

  const p1 = res.load({ campaignId: 1, mapId: 10 })
  const p2 = res.load({ campaignId: 1, mapId: 10 })
  assert.deepEqual(requests, ['1:10'])
  assert.equal(res.getSnapshot({ campaignId: 1, mapId: 10 }).status, 'loading')
  assert.equal(res.getSnapshot({ campaignId: 1, mapId: 10 }).isFetching, true)

  const input = [1, 2, 3]
  controller.setData({ campaignId: 1, mapId: 10 }, input)
  input.push(4)

  const loaded = await p1
  assert.equal(await p2, loaded)
  assert.deepEqual(loaded, [1, 2, 3])
  assert.equal(Object.isFrozen(loaded), true)
  assert.equal(controller.hasKey({ campaignId: 1, mapId: 10 }), true)
  assert.equal(controller.getCachedAccessor(), accessor)
  assert.deepEqual(allEvents, ['1:10', '1:10'])
  assert.equal(keyEvents.length, 2)

  // Key isolation
  assert.equal(res.getSnapshot({ campaignId: 1, mapId: 11 }).status, 'idle')

  // Fresh cache hit does not trigger new request
  assert.equal(await res.load({ campaignId: 1, mapId: 10 }), loaded)
  assert.deepEqual(requests, ['1:10'])
})

test('memory ReadResource handles retry exhaustion, abortPending (single/null/all), clearMemory notification control, and ensureLoaded', async t => {
  ensureConnected()
  const { timers, fire } = mockRetryTimers(t, 100)
  warnMessages.length = 0
  const unhandled = []
  const onUnhandled = reason => unhandled.push(reason)
  process.on('unhandledRejection', onUnhandled)

  try {
    const requests = []
    const accessor = new CachedDataAccessor({
      maxRetryCount: 1,
      retryDelayMs: 100,
      fetchData: key => {
        requests.push(key)
        if (key === 'fail-key') {
          return Promise.resolve({
            ok: false,
            reason: 'serverError',
            errorCode: ServerErrorCode.Common_RequestTooFrequent_0001,
          })
        }
        return new Promise(() => {})
      },
    })
    const controller = createMemoryReadResource({ accessor })
    const res = controller.resource

    // Retry exhaustion resolves null (never rejects)
    const failing = res.load('fail-key')
    await flushMicrotasks()
    assert.equal(timers.size, 1)
    fire()
    assert.equal(await failing, null)
    assert.equal(res.getSnapshot('fail-key').status, 'error')
    assert.equal(res.getSnapshot('fail-key').error?.errorCode, ServerErrorCode.Common_RequestTooFrequent_0001)

    // abortPending with null key only aborts null key
    const pNull = res.load(null)
    const pOther = res.load('other')
    controller.abortPending(null)
    assert.equal(await pNull, null)
    assert.equal(res.getSnapshot(null).status, 'idle')
    assert.equal(res.getSnapshot('other').isFetching, true)

    // clearMemory notifies affected keys exactly once (no double SWR notify)
    controller.setData('cached', 'val')
    const pRefetch = res.load('cached', true)
    let notifyCount = 0
    const unsub = res.subscribe('cached', () => { ++notifyCount })
    controller.clearMemory()
    assert.equal(await pRefetch, null)
    assert.equal(await pOther, null)
    assert.equal(notifyCount, 1)
    assert.equal(res.getSnapshot('cached').status, 'idle')
    assert.equal(res.getSnapshot('cached').hasData, false)
    assert.equal(controller.hasKey('cached'), false)
    unsub()

    // clearMemory({ notify: false }) suppresses notifications
    controller.setData('silent', 'v1')
    let silentNotify = 0
    res.subscribe('silent', () => { ++silentNotify })
    controller.clearMemory({ notify: false })
    assert.equal(silentNotify, 0)
    assert.equal(res.getSnapshot('silent').status, 'idle')

    // ensureLoaded skips when already fetching or fresh, triggers when idle/stale/error
    const reqCountBefore = requests.length
    res.ensureLoaded('ensure-k')
    assert.equal(requests.length, reqCountBefore + 1)
    res.ensureLoaded('ensure-k')
    assert.equal(requests.length, reqCountBefore + 1)
    controller.setData('ensure-k', 'ok')
    res.ensureLoaded('ensure-k')
    assert.equal(requests.length, reqCountBefore + 1)
    res.invalidate('ensure-k')
    res.ensureLoaded('ensure-k')
    assert.equal(requests.length, reqCountBefore + 2)
    controller.abortPending(undefined, 'reset')

    // Synchronous throw in fetchData does not reject load() or cause unhandledRejection
    const throwingController = createMemoryReadResource({
      accessor: new CachedDataAccessor({
        fetchData: () => { throw new Error('sync boom') },
      }),
    })
    assert.equal(await throwingController.resource.load('boom'), null)
    assert.equal(throwingController.resource.getSnapshot('boom').status, 'error')
    assert.equal(throwingController.resource.getSnapshot('boom').error?.message, 'sync boom')
    throwingController.resource.ensureLoaded('boom')
    await flushMicrotasks()
    assert.deepEqual(unhandled, [])
  } finally {
    process.off('unhandledRejection', onUnhandled)
  }
})

test('layered ReadResource: fresh memory hit, missing version short-circuit, and immutable/versioned IDB fresh hits', async () => {
  // Case 1: versioned resource
  let versionCalls = 0
  let readLocalCalls = 0
  let writeLocalCalls = 0
  let netCalls = 0
  let nextVersion = 2
  const localStore = new Map([[1, { v: 2, name: 'v2-local' }]])
  const accessor = new CachedDataAccessor({
    fetchData: key => {
      ++netCalls
      queueMicrotask(() => controller.setData(key, { v: nextVersion, name: `net-${key}` }))
      return new Promise(() => {})
    },
  })
  const controller = createLayeredReadResource({
    accessor,
    getVersion: async () => {
      ++versionCalls
      return nextVersion
    },
    isLocalFresh: (data, version) => data.v >= version,
    readLocal: async key => {
      ++readLocalCalls
      return localStore.get(key) ?? null
    },
    writeLocal: async (key, data) => {
      ++writeLocalCalls
      localStore.set(key, data)
    },
  })
  const res = controller.resource

  // Fresh IDB hit: zero network, zero writeLocal
  const hit = await res.load(1)
  assert.deepEqual(hit, { v: 2, name: 'v2-local' })
  assert.equal(versionCalls, 1)
  assert.equal(readLocalCalls, 1)
  assert.equal(netCalls, 0)
  assert.equal(writeLocalCalls, 0)
  assert.equal(res.getSnapshot(1).status, 'ready')
  assert.equal(res.getSnapshot(1).isStale, false)

  // Versioned fresh memory hit: re-checks getVersion + isLocalFresh, zero readLocal, zero network, zero snapshot notify
  const revBeforeMemHit = res.getSnapshot(1).revision
  let memHitNotified = 0
  const unsubMemHit = res.subscribe(1, () => { ++memHitNotified })
  const memHit = await res.load(1)
  unsubMemHit()
  assert.equal(memHit, hit)
  assert.equal(versionCalls, 2)
  assert.equal(readLocalCalls, 1)
  assert.equal(netCalls, 0)
  assert.equal(memHitNotified, 0)
  assert.equal(res.getSnapshot(1).revision, revBeforeMemHit)

  // Missing version with default returnNullOnMissingVersion: true short-circuits
  nextVersion = null
  const missingResult = await res.load(99)
  assert.equal(missingResult, null)
  assert.equal(versionCalls, 3)
  assert.equal(readLocalCalls, 1)
  assert.equal(netCalls, 0)
  assert.equal(res.getSnapshot(99).status, 'idle')
  assert.equal(res.getSnapshot(99).isFetching, false)

  // Missing version on previously ready stale key keeps old data and clears isFetching
  res.invalidate(1)
  assert.equal(await res.load(1), null)
  assert.equal(res.getSnapshot(1).status, 'ready')
  assert.equal(res.getSnapshot(1).data, hit)
  assert.equal(res.getSnapshot(1).isFetching, false)

  // returnNullOnMissingVersion: false falls through to network
  let fallthroughNet = 0
  let fallthroughRead = 0
  const fallthroughCtrl = createLayeredReadResource({
    accessor: new CachedDataAccessor({
      fetchData: key => {
        ++fallthroughNet
        queueMicrotask(() => fallthroughCtrl.setData(key, 'from-net'))
        return new Promise(() => {})
      },
    }),
    returnNullOnMissingVersion: false,
    getVersion: async () => null,
    isLocalFresh: () => true,
    readLocal: async () => {
      ++fallthroughRead
      return 'stale-local'
    },
    writeLocal: async () => {},
  })
  assert.equal(await fallthroughCtrl.resource.load('k'), 'from-net')
  assert.equal(fallthroughRead, 1)
  assert.equal(fallthroughNet, 1)

  // Immutable write-once resource (no getVersion) treats non-null readLocal as fresh
  let immNet = 0
  let immWrite = 0
  const immCtrl = createLayeredReadResource({
    accessor: new CachedDataAccessor({
      fetchData: key => {
        ++immNet
        queueMicrotask(() => immCtrl.setData(key, 'imm-net'))
        return new Promise(() => {})
      },
    }),
    readLocal: async key => (key === 10 ? 'imm-local' : null),
    writeLocal: async () => { ++immWrite },
  })
  assert.equal(await immCtrl.resource.load(10), 'imm-local')
  assert.equal(immNet, 0)
  assert.equal(immWrite, 0)
  assert.equal(immCtrl.resource.getSnapshot(10).status, 'ready')
})

test('layered ReadResource: hydrateStaleLocal true vs false, SWR abort keeps old data, and load() resolves fresh data', async () => {
  // Case A: hydrateStaleLocal: true (default)
  {
    const netDeferred = createDeferred()
    const netRequested = createDeferred()
    const history = []
    const persisted = []
    const accessor = new CachedDataAccessor({
      fetchData: key => {
        netRequested.resolve()
        void netDeferred.promise.then(val => controller.setData(key, val))
        return new Promise(() => {})
      },
    })
    const controller = createLayeredReadResource({
      accessor,
      getVersion: async () => 2,
      isLocalFresh: (data, v) => data.v >= v,
      readLocal: async () => ({ v: 1, label: 'stale' }),
      writeLocal: async (key, data) => { persisted.push({ key, data }) },
    })
    const res = controller.resource
    res.subscribe(1, () => {
      const s = res.getSnapshot(1)
      history.push({ status: s.status, data: s.data, hasData: s.hasData, isFetching: s.isFetching, isStale: s.isStale })
    })

    const loadPromise = res.load(1)
    await netRequested.promise

    assert.deepEqual(history, [
      { status: 'loading', data: null, hasData: false, isFetching: true, isStale: false },
      { status: 'ready', data: { v: 1, label: 'stale' }, hasData: true, isFetching: true, isStale: true },
    ])

    netDeferred.resolve({ v: 2, label: 'fresh' })
    const result = await loadPromise
    assert.deepEqual(result, { v: 2, label: 'fresh' })
    assert.deepEqual(history.at(-1), {
      status: 'ready',
      data: { v: 2, label: 'fresh' },
      hasData: true,
      isFetching: false,
      isStale: false,
    })
    assert.deepEqual(persisted, [{ key: 1, data: { v: 2, label: 'fresh' } }])

    // SWR refetch abort keeps old ready data while load() resolves null
    res.invalidate(1)
    const refetch = res.load(1)
    await flushMicrotasks()
    controller.abortPending(1)
    assert.equal(await refetch, null)
    assert.equal(res.getSnapshot(1).status, 'ready')
    assert.deepEqual(res.getSnapshot(1).data, { v: 2, label: 'fresh' })
    assert.equal(res.getSnapshot(1).isFetching, false)
  }

  // Case B: hydrateStaleLocal: false (never flashes stale local data)
  {
    const netDeferred = createDeferred()
    const netRequested = createDeferred()
    const history = []
    const accessor = new CachedDataAccessor({
      fetchData: key => {
        netRequested.resolve()
        void netDeferred.promise.then(val => controller.setData(key, val))
        return new Promise(() => {})
      },
    })
    const controller = createLayeredReadResource({
      accessor,
      hydrateStaleLocal: false,
      getVersion: async () => 2,
      isLocalFresh: (data, v) => data.v >= v,
      readLocal: async () => ({ v: 1, label: 'stale-hidden' }),
      writeLocal: async () => {},
    })
    const res = controller.resource
    res.subscribe(5, () => {
      const s = res.getSnapshot(5)
      history.push({ status: s.status, data: s.data, hasData: s.hasData, isFetching: s.isFetching, isStale: s.isStale })
    })

    const loadPromise = res.load(5)
    await netRequested.promise
    assert.deepEqual(history, [
      { status: 'loading', data: null, hasData: false, isFetching: true, isStale: false },
    ])
    assert.equal(res.getSnapshot(5).data, null)

    netDeferred.resolve({ v: 2, label: 'fresh-only' })
    assert.deepEqual(await loadPromise, { v: 2, label: 'fresh-only' })
    assert.deepEqual(history, [
      { status: 'loading', data: null, hasData: false, isFetching: true, isStale: false },
      { status: 'ready', data: { v: 2, label: 'fresh-only' }, hasData: true, isFetching: false, isStale: false },
    ])
  }
})

test('layered ReadResource: concurrent dedup, forceNew upgrade, and standalone forceNew bypasses IDB', async () => {
  let versionCalls = 0
  let readLocalCalls = 0
  let netCalls = 0
  const versionDeferred = createDeferred()
  const accessor = new CachedDataAccessor({
    fetchData: key => {
      ++netCalls
      queueMicrotask(() => controller.setData(key, { v: 2, src: 'net' }))
      return new Promise(() => {})
    },
  })
  const controller = createLayeredReadResource({
    accessor,
    getVersion: () => {
      ++versionCalls
      return versionDeferred.promise
    },
    isLocalFresh: (data, v) => data.v >= v,
    readLocal: async () => {
      ++readLocalCalls
      return { v: 2, src: 'local' }
    },
    writeLocal: async () => {},
  })
  const res = controller.resource

  // Concurrent load(k) + load(k, true) share 1 pipeline, upgrade to force network, and skip readLocal
  const p1 = res.load(7)
  const p2 = res.load(7)
  const pForce = res.load(7, true)
  assert.equal(versionCalls, 1)

  versionDeferred.resolve(2)
  const [r1, r2, r3] = await Promise.all([p1, p2, pForce])
  assert.deepEqual(r1, { v: 2, src: 'net' })
  assert.deepEqual(r2, { v: 2, src: 'net' })
  assert.deepEqual(r3, { v: 2, src: 'net' })
  assert.equal(readLocalCalls, 0)
  assert.equal(netCalls, 1)

  // Standalone forceNew bypasses getVersion & readLocal completely
  const forced = await res.load(7, true)
  assert.deepEqual(forced, { v: 2, src: 'net' })
  assert.equal(versionCalls, 1)
  assert.equal(readLocalCalls, 0)
  assert.equal(netCalls, 2)
})

test('layered ReadResource: version bump on ready memory (hydrateStaleLocal true/false), SWR abort without reason, invalidate refetch upgrade, and sync reqData throw', async () => {
  // 1. Version bump on ready memory with hydrateStaleLocal: true vs false
  for (const hydrateStaleLocal of [true, false]) {
    let version = 1
    const netDeferred = createDeferred()
    const netRequested = createDeferred()
    const history = []
    const controller = createLayeredReadResource({
      accessor: new CachedDataAccessor({
        fetchData: key => {
          netRequested.resolve()
          void netDeferred.promise.then(val => controller.setData(key, val))
          return new Promise(() => {})
        },
      }),
      hydrateStaleLocal,
      getVersion: async () => version,
      isLocalFresh: (data, v) => data.v >= v,
      readLocal: async () => ({ v: 1, label: 'old-local' }),
      writeLocal: async () => {},
    })
    const res = controller.resource
    controller.setData(1, { v: 1, label: 'old-mem' })
    res.subscribe(1, () => {
      const s = res.getSnapshot(1)
      history.push({ status: s.status, data: s.data, hasData: s.hasData, isFetching: s.isFetching, isStale: s.isStale })
    })

    version = 2
    const p = res.load(1)
    await netRequested.promise
    if (hydrateStaleLocal) {
      assert.deepEqual(history, [
        { status: 'ready', data: { v: 1, label: 'old-mem' }, hasData: true, isFetching: true, isStale: true },
      ])
    } else {
      assert.deepEqual(history, [
        { status: 'loading', data: null, hasData: false, isFetching: true, isStale: false },
      ])
    }

    netDeferred.resolve({ v: 2, label: 'new-net' })
    assert.deepEqual(await p, { v: 2, label: 'new-net' })
  }

  // 2. Direct accessor.abortPending(key) without reason during SWR load(key, true) resolves null (never stale data)
  {
    const netRequested = createDeferred()
    const accessor = new CachedDataAccessor({
      fetchData: () => {
        netRequested.resolve()
        return new Promise(() => {})
      },
    })
    const controller = createLayeredReadResource({
      accessor,
      getVersion: async () => 1,
      isLocalFresh: () => true,
      readLocal: async () => null,
      writeLocal: async () => {},
    })
    const res = controller.resource
    controller.setData(1, { v: 1, label: 'cached' })
    const refetchPromise = res.load(1, true)
    await netRequested.promise
    accessor.abortPending(1)
    assert.equal(await refetchPromise, null)
    assert.equal(res.getSnapshot(1).status, 'ready')
    assert.deepEqual(res.getSnapshot(1).data, { v: 1, label: 'cached' })
    assert.equal(res.getSnapshot(1).isFetching, false)
  }

  // 3. invalidate(key, { refetch: true }) during isMemoryReadyFresh getVersion flips isFetching immediately and forces network
  {
    const versionDeferred = createDeferred()
    let readCalls = 0
    let netCalls = 0
    const controller = createLayeredReadResource({
      accessor: new CachedDataAccessor({
        fetchData: key => {
          ++netCalls
          queueMicrotask(() => controller.setData(key, { v: 1, src: 'net' }))
          return new Promise(() => {})
        },
      }),
      getVersion: () => versionDeferred.promise,
      isLocalFresh: (data, v) => data.v >= v,
      readLocal: async () => {
        ++readCalls
        return { v: 1, src: 'local' }
      },
      writeLocal: async () => {},
    })
    const res = controller.resource
    controller.setData(1, { v: 1, src: 'mem' })
    const loadPromise = res.load(1)
    assert.equal(res.getSnapshot(1).isFetching, false)

    res.invalidate(1, { refetch: true })
    assert.equal(res.getSnapshot(1).isFetching, true)
    assert.equal(res.getSnapshot(1).isStale, true)

    versionDeferred.resolve(1)
    assert.deepEqual(await loadPromise, { v: 1, src: 'net' })
    assert.equal(readCalls, 0)
    assert.equal(netCalls, 1)
  }

  // 4. Synchronous fetchData throw transitions snapshot to error + isFetching: false and allows subsequent retry
  {
    let shouldThrow = true
    const controller = createLayeredReadResource({
      accessor: new CachedDataAccessor({
        fetchData: key => {
          if (shouldThrow) throw new Error('sync req boom')
          queueMicrotask(() => controller.setData(key, 'recovered'))
          return new Promise(() => {})
        },
      }),
      readLocal: async () => null,
      writeLocal: async () => {},
    })
    const res = controller.resource
    assert.equal(await res.load(1), null)
    assert.equal(res.getSnapshot(1).status, 'error')
    assert.equal(res.getSnapshot(1).isFetching, false)

    shouldThrow = false
    assert.equal(await res.load(1), 'recovered')
    assert.equal(res.getSnapshot(1).status, 'ready')
    assert.equal(res.getSnapshot(1).isFetching, false)
  }
})

test('layered ReadResource: generation guard discards late getVersion/readLocal on setData, abortPending, and clearMemory', async () => {
  // setData during pending readLocal
  {
    const readDeferred = createDeferred()
    let netCalls = 0
    const controller = createLayeredReadResource({
      accessor: new CachedDataAccessor({ fetchData: () => { ++netCalls; return new Promise(() => {}) } }),
      getVersion: async () => 1,
      isLocalFresh: () => true,
      readLocal: () => readDeferred.promise,
      writeLocal: async () => {},
    })
    const res = controller.resource

    const p = res.load(1)
    await flushMicrotasks()
    controller.setData(1, 'pushed-fresh')
    assert.equal(await p, 'pushed-fresh')

    readDeferred.resolve('late-stale-local')
    await flushMicrotasks()
    assert.equal(res.getSnapshot(1).data, 'pushed-fresh')
    assert.equal(res.getSnapshot(1).status, 'ready')
    assert.equal(netCalls, 0)
  }

  // abortPending during pending getVersion
  {
    const versionDeferred = createDeferred()
    let readCalls = 0
    let netCalls = 0
    const controller = createLayeredReadResource({
      accessor: new CachedDataAccessor({ fetchData: () => { ++netCalls; return new Promise(() => {}) } }),
      getVersion: () => versionDeferred.promise,
      isLocalFresh: () => true,
      readLocal: async () => {
        ++readCalls
        return 'local'
      },
      writeLocal: async () => {},
    })
    const res = controller.resource

    const p = res.load(2)
    controller.abortPending(2)
    assert.equal(await p, null)
    assert.equal(res.getSnapshot(2).status, 'idle')
    assert.equal(res.getSnapshot(2).isFetching, false)

    versionDeferred.resolve(1)
    await flushMicrotasks()
    assert.equal(readCalls, 0)
    assert.equal(netCalls, 0)
    assert.equal(res.getSnapshot(2).status, 'idle')
  }

  // clearMemory during pending readLocal
  {
    const readDeferred = createDeferred()
    let netCalls = 0
    const controller = createLayeredReadResource({
      accessor: new CachedDataAccessor({ fetchData: () => { ++netCalls; return new Promise(() => {}) } }),
      readLocal: () => readDeferred.promise,
      writeLocal: async () => {},
    })
    const res = controller.resource

    const p = res.load(3)
    controller.clearMemory()
    assert.equal(await p, null)
    assert.equal(res.getSnapshot(3).status, 'idle')

    readDeferred.resolve('ghost-after-clear')
    await flushMicrotasks()
    assert.equal(res.getSnapshot(3).status, 'idle')
    assert.equal(res.getSnapshot(3).data, null)
    assert.equal(netCalls, 0)
  }
})

test('layered ReadResource: exception degradation, setDataAndPersist, composite invalidate refetch, and ensureLoaded safety', async () => {
  warnMessages.length = 0
  const unhandled = []
  const onUnhandled = reason => unhandled.push(reason)
  process.on('unhandledRejection', onUnhandled)

  try {
    const netRequests = []
    const writeDeferred = createDeferred()
    let shouldFailRead = true
    let shouldFailWrite = true
    let shouldFailVersion = false

    const controller = createLayeredReadResource({
      accessor: new CachedDataAccessor({
        fetchData: key => {
          netRequests.push(key)
          queueMicrotask(() => {
            const [c, m] = key.split(':')
            controller.setData({ campaignId: Number(c), mapId: Number(m) }, `net-${key}`)
          })
          return new Promise(() => {})
        },
      }),
      normalizeKey: k => `${k.campaignId}:${k.mapId}`,
      getVersion: async () => {
        if (shouldFailVersion) throw new Error('version boom')
        return 1
      },
      isLocalFresh: () => true,
      readLocal: async () => {
        if (shouldFailRead) throw new Error('idb read denied')
        return null
      },
      writeLocal: async () => {
        if (shouldFailWrite) throw new Error('idb quota exceeded')
        await writeDeferred.promise
      },
    })
    const res = controller.resource
    const key = { campaignId: 3, mapId: 9 }

    // readLocal & writeLocal failures degrade gracefully without losing memory snapshot
    assert.equal(await res.load(key), 'net-3:9')
    assert.equal(res.getSnapshot(key).data, 'net-3:9')
    await flushMicrotasks()
    assert.deepEqual(unhandled, [])

    // setDataAndPersist updates memory synchronously and awaits writeLocal
    shouldFailWrite = false
    const persistPromise = controller.setDataAndPersist(key, 'persisted-val')
    assert.equal(res.getSnapshot(key).data, 'persisted-val')
    let persistDone = false
    void persistPromise.then(() => { persistDone = true })
    await flushMicrotasks()
    assert.equal(persistDone, false)
    writeDeferred.resolve()
    await persistPromise
    assert.equal(persistDone, true)

    // invalidate(key, { refetch: true }) and invalidateAll({ refetch: true }) work with composite keys
    shouldFailRead = false
    res.invalidate(key, { refetch: true })
    await flushMicrotasks()
    assert.deepEqual(netRequests, ['3:9', '3:9'])
    assert.equal(res.getSnapshot(key).data, 'net-3:9')

    res.invalidateAll({ refetch: true })
    await flushMicrotasks()
    assert.deepEqual(netRequests, ['3:9', '3:9', '3:9'])

    // getVersion rejection resolves null safely
    shouldFailVersion = true
    const key2 = { campaignId: 4, mapId: 1 }
    assert.equal(await res.load(key2), null)
    res.ensureLoaded(key2)
    await flushMicrotasks()
    assert.deepEqual(unhandled, [])
    assert.ok(warnMessages.length >= 3)
  } finally {
    process.off('unhandledRejection', onUnhandled)
  }
})

test('layered ReadResource: setData({ persist: false }) settles in-flight load, guards late readLocal, and skips writeLocal', async () => {
  const readDeferred = createDeferred()
  let writeLocalCalls = 0
  let netCalls = 0

  const controller = createLayeredReadResource({
    accessor: new CachedDataAccessor({
      fetchData: () => {
        ++netCalls
        return new Promise(() => {})
      },
    }),
    getVersion: async () => 1,
    isLocalFresh: () => true,
    readLocal: () => readDeferred.promise,
    writeLocal: async () => { ++writeLocalCalls },
  })
  const res = controller.resource

  const loadPromise = res.load(42)
  await flushMicrotasks()
  assert.equal(res.getSnapshot(42).isFetching, true)

  controller.setData(42, 'hydrated-no-persist', { persist: false })
  assert.equal(await loadPromise, 'hydrated-no-persist')
  assert.equal(res.getSnapshot(42).status, 'ready')
  assert.equal(res.getSnapshot(42).isFetching, false)
  assert.equal(res.getSnapshot(42).data, 'hydrated-no-persist')
  assert.equal(writeLocalCalls, 0)
  assert.equal(netCalls, 0)

  // Late readLocal must be discarded by generation guard and must not trigger network or writeLocal
  readDeferred.resolve('late-stale-read')
  await flushMicrotasks()
  assert.equal(res.getSnapshot(42).data, 'hydrated-no-persist')
  assert.equal(writeLocalCalls, 0)
  assert.equal(netCalls, 0)

  // Explicit persist: true (default) still calls writeLocal
  controller.setData(42, 'persisted-explicit', { persist: true })
  await flushMicrotasks()
  assert.equal(writeLocalCalls, 1)
})

test('layered ReadResource + fetchData Active Fetch Token guarantees single memory revision bump and single writeLocal', async () => {
  let writeLocalCalls = 0
  let notifyCount = 0
  const controller = createLayeredReadResource({
    accessor: new CachedDataAccessor({
      fetchData: async key => {
        const value = `rpc-${key}`
        controller.setData(key, value)
        return { ok: true, data: value }
      },
    }),
    getVersion: async () => 1,
    isLocalFresh: () => false,
    readLocal: async () => null,
    writeLocal: async () => { ++writeLocalCalls },
  })
  const res = controller.resource
  res.subscribe(7, () => { ++notifyCount })

  const loaded = await res.load(7)
  await flushMicrotasks()

  assert.equal(loaded, 'rpc-7')
  assert.equal(res.getSnapshot(7).data, 'rpc-7')
  assert.equal(res.getSnapshot(7).status, 'ready')
  assert.equal(writeLocalCalls, 1)
  // loading -> ready (exactly one ready notification, no duplicate setData after fetchData returns)
  assert.equal(notifyCount, 2)
  assert.equal(res.getSnapshot(7).revision, 2)
})
