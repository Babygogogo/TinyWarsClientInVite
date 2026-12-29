import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function flushMicrotasks(count = 16) {
  for (let i = 0; i < count; ++i) {
    await Promise.resolve()
  }
}

async function createEnv() {
  const timers = new Map()
  let nextTimerId = 1

  const load = await loadInternalModules({
    Uint8Array: globalThis.Uint8Array,
    ArrayBuffer: globalThis.ArrayBuffer,
    window: { URL, Number, GAME_VERSION: 'Test' },
    setTimeout: (cb, delay) => {
      const id = nextTimerId++
      timers.set(id, { cb, delay })
      return id
    },
    clearTimeout: id => {
      timers.delete(id)
    },
  })

  const internal = await load(path.join(srcDir, 'internal.ts'))

  function fireTimersByDelay(delay) {
    let count = 0
    for (const [id, entry] of [...timers]) {
      if (entry.delay === delay) {
        timers.delete(id)
        ++count
        entry.cb()
      }
    }
    return count
  }

  return {
    internal,
    chunkSync: internal.AuxiliaryTypes_ChunkSync,
    errCode: internal.Utils_ServerErrorCode.ServerErrorCode,
    timers,
    fireTimersByDelay,
    cleanup() {
      timers.clear()
      internal.AppSessions_AppCore.resetForTest()
    },
  }
}

function assertReadOnlyProgressStore(store, label) {
  assert.equal(Object.isFrozen(store), true, `${label} must be frozen`)
  assert.equal(typeof store.getSnapshot, 'function', `${label} missing getSnapshot`)
  assert.equal(typeof store.subscribe, 'function', `${label} missing subscribe`)
  for (const forbidden of ['setState', 'update', 'reset', 'abort']) {
    assert.equal(forbidden in store, false, `${label} must not expose ${forbidden}`)
  }
}

const INITIAL_SNAPSHOT = {
  status: 'idle',
  totalCount: 0,
  completedCount: 0,
  currentBatch: 0,
  totalBatches: 0,
  retryCount: 0,
  lastErrorCode: null,
  generation: 0,
}

test('Validation, toFailureRpcResult, and frozen read-only progressStore facades', async () => {
  const env = await createEnv()
  const { chunkSync, errCode } = env

  try {
    for (const badSize of [0, -1, 1.5, Number.NaN]) {
      assert.throws(() => chunkSync.createChunkSyncRunner({ batchSize: badSize }))
      assert.throws(() => chunkSync.createKeyedChunkSyncRunner({ batchSize: badSize }))
    }

    const runner = chunkSync.createChunkSyncRunner({ batchSize: 4 })
    const keyedRunner = chunkSync.createKeyedChunkSyncRunner({ batchSize: 4 })
    assertReadOnlyProgressStore(runner.progressStore, 'ChunkSyncRunner.progressStore')
    assertReadOnlyProgressStore(keyedRunner.progressStore, 'KeyedChunkSyncRunner.progressStore')

    assert.deepEqual(
      { ...chunkSync.toFailureRpcResult({ ok: false, reason: 'serverError', errorCode: errCode.Common_RequestTooFrequent_0001 }) },
      { ok: false, reason: 'serverError', errorCode: errCode.Common_RequestTooFrequent_0001 },
    )
    for (const reason of ['disconnected', 'timeout', 'protocolError']) {
      const failure = chunkSync.toFailureRpcResult({ ok: false, reason, aborted: true })
      assert.deepEqual({ ...failure }, { ok: false, reason })
      assert.equal('errorCode' in failure, false)
    }
  } finally {
    env.cleanup()
  }
})

test('createChunkSyncRunner: empty ids fast-ready and strict serial chunking with progress snapshots', async () => {
  const env = await createEnv()
  const { chunkSync } = env

  try {
    const emptyRunner = chunkSync.createChunkSyncRunner({ batchSize: 3 })
    let emptyFetchCalls = 0
    let emptyApplyCalls = 0
    let emptyCompleteCalls = 0
    const emptyRes = await emptyRunner.run({
      ids: [],
      fetchChunk: async () => {
        ++emptyFetchCalls
        return { ok: true, data: [] }
      },
      applyChunk: async () => {
        ++emptyApplyCalls
      },
      onComplete: () => {
        ++emptyCompleteCalls
      },
    })
    assert.deepEqual({ ...emptyRes }, { ok: true })
    assert.equal(emptyFetchCalls, 0)
    assert.equal(emptyApplyCalls, 0)
    assert.equal(emptyCompleteCalls, 1)
    assert.deepEqual({ ...emptyRunner.progressStore.getSnapshot() }, {
      status: 'ready',
      totalCount: 0,
      completedCount: 0,
      currentBatch: 0,
      totalBatches: 0,
      retryCount: 0,
      lastErrorCode: null,
      generation: 1,
    })

    const runner = chunkSync.createChunkSyncRunner({ batchSize: 3 })
    const progressLog = []
    const unsub = runner.progressStore.subscribe(s => {
      progressLog.push([s.status, s.completedCount, s.currentBatch, s.totalBatches, s.retryCount, s.lastErrorCode])
    })

    const chunks = []
    const applyGate1 = createDeferred()
    const eventOrder = []
    const runPromise = runner.run({
      ids: [1, 2, 3, 4, 5, 6, 7],
      fetchChunk: async chunk => {
        chunks.push([...chunk])
        eventOrder.push(`fetch:${chunk.join(',')}`)
        return { ok: true, data: [...chunk] }
      },
      applyChunk: async (data, _isCurrent, chunk) => {
        eventOrder.push(`applyStart:${chunk.join(',')}`)
        if (chunk[0] === 1) {
          await applyGate1.promise
        }
        assert.deepEqual(data, [...chunk])
        eventOrder.push(`applyEnd:${chunk.join(',')}`)
      },
      onComplete: () => {
        eventOrder.push('onComplete')
        assert.equal(runner.progressStore.getSnapshot().status, 'syncing')
      },
    })

    await flushMicrotasks()
    assert.deepEqual(chunks, [[1, 2, 3]], 'batch 2 must wait until batch 1 applyChunk resolves')
    applyGate1.resolve()

    const res = await runPromise
    unsub()
    assert.deepEqual({ ...res }, { ok: true })
    assert.deepEqual(chunks, [[1, 2, 3], [4, 5, 6], [7]])
    assert.deepEqual(eventOrder, [
      'fetch:1,2,3',
      'applyStart:1,2,3',
      'applyEnd:1,2,3',
      'fetch:4,5,6',
      'applyStart:4,5,6',
      'applyEnd:4,5,6',
      'fetch:7',
      'applyStart:7',
      'applyEnd:7',
      'onComplete',
    ])
    assert.deepEqual(progressLog, [
      ['syncing', 0, 0, 3, 0, null],
      ['syncing', 3, 1, 3, 0, null],
      ['syncing', 6, 2, 3, 0, null],
      ['ready', 7, 3, 3, 0, null],
    ])
  } finally {
    env.cleanup()
  }
})

test('createChunkSyncRunner: 0001 exponential backoff recovery resets retryCount and exhausts after 5 retries', async () => {
  const env = await createEnv()
  const { chunkSync, errCode } = env
  const err0001 = errCode.Common_RequestTooFrequent_0001

  try {
    // (a) Mid-retry recovery resets retryCount & lastErrorCode
    const recoveryRunner = chunkSync.createChunkSyncRunner({
      batchSize: 2,
      isConnected: () => true,
    })
    let batch2Attempts = 0
    const seen = []
    const unsub = recoveryRunner.progressStore.subscribe(s => {
      seen.push([s.status, s.completedCount, s.currentBatch, s.retryCount, s.lastErrorCode])
    })

    const recoveryPromise = recoveryRunner.run({
      ids: [1, 2, 3, 4, 5],
      fetchChunk: async chunk => {
        if (chunk[0] === 3) {
          ++batch2Attempts
          if (batch2Attempts <= 2) {
            return { ok: false, reason: 'serverError', errorCode: err0001 }
          }
        }
        return { ok: true, data: [...chunk] }
      },
      applyChunk: async () => {},
    })

    await flushMicrotasks()
    assert.equal(recoveryRunner.progressStore.getSnapshot().status, 'syncing')
    assert.equal(recoveryRunner.progressStore.getSnapshot().retryCount, 1)
    assert.equal(recoveryRunner.progressStore.getSnapshot().lastErrorCode, err0001)
    assert.equal(env.fireTimersByDelay(1000), 1)

    await flushMicrotasks()
    assert.equal(recoveryRunner.progressStore.getSnapshot().retryCount, 2)
    assert.equal(recoveryRunner.progressStore.getSnapshot().lastErrorCode, err0001)
    assert.equal(env.fireTimersByDelay(2000), 1)

    const recoveryRes = await recoveryPromise
    unsub()
    assert.deepEqual({ ...recoveryRes }, { ok: true })
    assert.equal(batch2Attempts, 3)
    assert.equal(env.timers.size, 0)
    assert.deepEqual(seen, [
      ['syncing', 0, 0, 0, null],
      ['syncing', 2, 1, 0, null],
      ['syncing', 2, 2, 1, err0001],
      ['syncing', 2, 2, 2, err0001],
      ['syncing', 4, 2, 0, null],
      ['ready', 5, 3, 0, null],
    ])

    // (b) 6 consecutive 0001 failures exhaust 5 retries [1000, 2000, 4000, 8000, 8000]
    const exhaustRunner = chunkSync.createChunkSyncRunner({
      batchSize: 2,
      isConnected: () => true,
    })
    let exhaustCompleteCalls = 0
    let exhaustAttempts = 0
    const exhaustPromise = exhaustRunner.run({
      ids: [1, 2],
      fetchChunk: async () => {
        ++exhaustAttempts
        return { ok: false, reason: 'serverError', errorCode: err0001 }
      },
      applyChunk: async () => {},
      onComplete: () => {
        ++exhaustCompleteCalls
      },
    })

    const expectedDelays = [1000, 2000, 4000, 8000, 8000]
    for (let i = 0; i < expectedDelays.length; ++i) {
      await flushMicrotasks()
      assert.equal(exhaustRunner.progressStore.getSnapshot().retryCount, i + 1)
      assert.equal(exhaustRunner.progressStore.getSnapshot().lastErrorCode, err0001)
      assert.equal(env.fireTimersByDelay(expectedDelays[i]), 1, `expected delay ${expectedDelays[i]}ms on retry ${i + 1}`)
    }

    const exhaustRes = await exhaustPromise
    assert.deepEqual({ ...exhaustRes }, { ok: false, reason: 'serverError', errorCode: err0001 })
    assert.equal(exhaustAttempts, 6)
    assert.equal(exhaustCompleteCalls, 0)
    assert.equal(env.timers.size, 0)
    assert.deepEqual({ ...exhaustRunner.progressStore.getSnapshot() }, {
      status: 'error',
      totalCount: 2,
      completedCount: 0,
      currentBatch: 1,
      totalBatches: 1,
      retryCount: 5,
      lastErrorCode: err0001,
      generation: 1,
    })
  } finally {
    env.cleanup()
  }
})

test('createChunkSyncRunner: disconnect stops retries, non-0001 errors fail immediately, and thrown applyChunk marks error', async () => {
  const env = await createEnv()
  const { chunkSync, errCode } = env
  const err0001 = errCode.Common_RequestTooFrequent_0001
  const errFatal = errCode.Common_BatchRequestInvalid_0000

  try {
    // 1. Disconnected on 0001 skips retry timer immediately
    const offlineRunner = chunkSync.createChunkSyncRunner({
      batchSize: 2,
      isConnected: () => false,
    })
    const offlineRes = await offlineRunner.run({
      ids: [1],
      fetchChunk: async () => ({ ok: false, reason: 'serverError', errorCode: err0001 }),
      applyChunk: async () => {},
    })
    assert.deepEqual({ ...offlineRes }, { ok: false, reason: 'serverError', errorCode: err0001 })
    assert.equal(env.timers.size, 0)
    assert.equal(offlineRunner.progressStore.getSnapshot().status, 'error')
    assert.equal(offlineRunner.progressStore.getSnapshot().lastErrorCode, err0001)

    // 2. Disconnect during retry wait prevents re-calling fetchChunk
    let connected = true
    let dropAttempts = 0
    const dropRunner = chunkSync.createChunkSyncRunner({
      batchSize: 2,
      isConnected: () => connected,
    })
    const dropPromise = dropRunner.run({
      ids: [1],
      fetchChunk: async () => {
        ++dropAttempts
        return { ok: false, reason: 'serverError', errorCode: err0001 }
      },
      applyChunk: async () => {},
    })
    await flushMicrotasks()
    assert.equal(dropAttempts, 1)
    assert.equal(env.timers.size, 1)
    connected = false
    assert.equal(env.fireTimersByDelay(1000), 1)
    const dropRes = await dropPromise
    assert.deepEqual({ ...dropRes }, { ok: false, reason: 'disconnected' })
    assert.equal(dropAttempts, 1)
    assert.equal(dropRunner.progressStore.getSnapshot().status, 'error')
    assert.equal(dropRunner.progressStore.getSnapshot().lastErrorCode, null)

    // 3. Non-0001 serverError fails immediately
    const fatalRunner = chunkSync.createChunkSyncRunner({ batchSize: 2, isConnected: () => true })
    const fatalRes = await fatalRunner.run({
      ids: [1],
      fetchChunk: async () => ({ ok: false, reason: 'serverError', errorCode: errFatal }),
      applyChunk: async () => {},
    })
    assert.deepEqual({ ...fatalRes }, { ok: false, reason: 'serverError', errorCode: errFatal })
    assert.equal(env.timers.size, 0)
    assert.equal(fatalRunner.progressStore.getSnapshot().status, 'error')
    assert.equal(fatalRunner.progressStore.getSnapshot().lastErrorCode, errFatal)

    // 4. Non-serverError (timeout) fails immediately with lastErrorCode=null
    const timeoutRunner = chunkSync.createChunkSyncRunner({ batchSize: 2, isConnected: () => true })
    const timeoutRes = await timeoutRunner.run({
      ids: [1],
      fetchChunk: async () => ({ ok: false, reason: 'timeout' }),
      applyChunk: async () => {},
    })
    assert.deepEqual({ ...timeoutRes }, { ok: false, reason: 'timeout' })
    assert.equal(env.timers.size, 0)
    assert.equal(timeoutRunner.progressStore.getSnapshot().status, 'error')
    assert.equal(timeoutRunner.progressStore.getSnapshot().lastErrorCode, null)

    // 5. Exception thrown in applyChunk transitions syncing -> error and rethrows
    const throwRunner = chunkSync.createChunkSyncRunner({ batchSize: 2, isConnected: () => true })
    const boom = new Error('applyChunk exploded')
    await assert.rejects(
      () => throwRunner.run({
        ids: [1],
        fetchChunk: async () => ({ ok: true, data: [1] }),
        applyChunk: async () => {
          throw boom
        },
      }),
      err => err === boom,
    )
    assert.equal(throwRunner.progressStore.getSnapshot().status, 'error')
    assert.equal(throwRunner.progressStore.getSnapshot().lastErrorCode, null)
  } finally {
    env.cleanup()
  }
})

test('createChunkSyncRunner: beginGeneration preemption, isOuterValid guards, and abort vs reset preserving subscribers', async () => {
  const env = await createEnv()
  const { chunkSync, errCode } = env
  const err0001 = errCode.Common_RequestTooFrequent_0001

  try {
    const runner = chunkSync.createChunkSyncRunner({ batchSize: 2, isConnected: () => true })
    const statuses = []
    const unsub = runner.progressStore.subscribe(s => statuses.push({ ...s }))

    // 1. Pre-superseded token short-circuits with 0 fetchChunk calls
    const staleToken = runner.beginGeneration()
    const freshToken = runner.beginGeneration()
    let preSupersededCalls = 0
    const preSupersededRes = await runner.run({
      ids: [1],
      fetchChunk: async () => {
        ++preSupersededCalls
        return { ok: true, data: [1] }
      },
      applyChunk: async () => {},
    }, staleToken)
    assert.deepEqual({ ...preSupersededRes }, { ok: false, reason: 'disconnected', aborted: true })
    assert.equal(preSupersededCalls, 0)

    // 2. beginGeneration preempts in-flight fetchChunk and active retry timer
    const fetch1Deferred = createDeferred()
    let apply1Calls = 0
    let complete1Calls = 0
    const run1P = runner.run({
      ids: [1],
      fetchChunk: () => fetch1Deferred.promise,
      applyChunk: async () => { ++apply1Calls },
      onComplete: () => { ++complete1Calls },
    }, freshToken)
    await flushMicrotasks()

    let complete2Calls = 0
    const run2P = runner.run({
      ids: [2],
      fetchChunk: async () => ({ ok: false, reason: 'serverError', errorCode: err0001 }),
      applyChunk: async () => {},
      onComplete: () => { ++complete2Calls },
    })
    await flushMicrotasks()
    assert.equal(env.timers.size, 1)

    fetch1Deferred.resolve({ ok: true, data: [1] })
    const res1 = await run1P
    assert.deepEqual({ ...res1 }, { ok: false, reason: 'disconnected', aborted: true })
    assert.equal(apply1Calls, 0)
    assert.equal(complete1Calls, 0)

    const token3 = runner.beginGeneration()
    assert.equal(env.timers.size, 0, 'beginGeneration must cancel active retry timer immediately')
    const res2 = await run2P
    assert.deepEqual({ ...res2 }, { ok: false, reason: 'disconnected', aborted: true })
    assert.equal(complete2Calls, 0)

    // 3. abort() while syncing clears timer, moves syncing -> idle keeping totalCount & generation
    const abortP = runner.run({
      ids: [1, 2, 3],
      fetchChunk: async () => ({ ok: false, reason: 'serverError', errorCode: err0001 }),
      applyChunk: async () => {},
    }, token3)
    await flushMicrotasks()
    assert.equal(env.timers.size, 1)
    const snapBeforeAbort = runner.progressStore.getSnapshot()
    assert.equal(snapBeforeAbort.status, 'syncing')
    assert.equal(snapBeforeAbort.retryCount, 1)

    runner.abort()
    assert.equal(env.timers.size, 0)
    assert.deepEqual({ ...(await abortP) }, { ok: false, reason: 'disconnected', aborted: true })
    const snapAfterAbort = runner.progressStore.getSnapshot()
    assert.equal(snapAfterAbort.status, 'idle')
    assert.equal(snapAfterAbort.retryCount, 0)
    assert.equal(snapAfterAbort.totalCount, snapBeforeAbort.totalCount)
    assert.equal(snapAfterAbort.generation, snapBeforeAbort.generation)

    // 4. isOuterValid false before start / during fetch / during apply / during retry wait
    let outerValid = false
    let outerCalls = 0
    assert.deepEqual({
      ...(await runner.run({
        ids: [1],
        isOuterValid: () => outerValid,
        fetchChunk: async () => { ++outerCalls; return { ok: true, data: [1] } },
        applyChunk: async () => {},
      })),
    }, { ok: false, reason: 'disconnected', aborted: true })
    assert.equal(outerCalls, 0)

    outerValid = true
    const outerFetchDef = createDeferred()
    let outerApplyDuringFetch = 0
    const outerFetchP = runner.run({
      ids: [1],
      isOuterValid: () => outerValid,
      fetchChunk: () => outerFetchDef.promise,
      applyChunk: async () => { ++outerApplyDuringFetch },
    })
    await flushMicrotasks()
    outerValid = false
    outerFetchDef.resolve({ ok: true, data: [1] })
    assert.deepEqual({ ...(await outerFetchP) }, { ok: false, reason: 'disconnected', aborted: true })
    assert.equal(outerApplyDuringFetch, 0)

    outerValid = true
    let outerCompleteDuringApply = 0
    const outerApplyDef = createDeferred()
    const outerApplyP = runner.run({
      ids: [1],
      isOuterValid: () => outerValid,
      fetchChunk: async () => ({ ok: true, data: [1] }),
      applyChunk: async () => {
        outerValid = false
        await outerApplyDef.promise
      },
      onComplete: () => { ++outerCompleteDuringApply },
    })
    await flushMicrotasks()
    outerApplyDef.resolve()
    assert.deepEqual({ ...(await outerApplyP) }, { ok: false, reason: 'disconnected', aborted: true })
    assert.equal(outerCompleteDuringApply, 0)

    outerValid = true
    let outerRetryFetches = 0
    const outerRetryP = runner.run({
      ids: [1],
      isOuterValid: () => outerValid,
      fetchChunk: async () => {
        ++outerRetryFetches
        return { ok: false, reason: 'serverError', errorCode: err0001 }
      },
      applyChunk: async () => {},
    })
    await flushMicrotasks()
    assert.equal(outerRetryFetches, 1)
    outerValid = false
    assert.equal(env.fireTimersByDelay(1000), 1)
    assert.deepEqual({ ...(await outerRetryP) }, { ok: false, reason: 'disconnected', aborted: true })
    assert.equal(outerRetryFetches, 1)

    // 5. abort() on ready leaves snapshot untouched; reset() clears back to INITIAL_SNAPSHOT and keeps subscribers
    const readyRes = await runner.run({
      ids: [9],
      fetchChunk: async () => ({ ok: true, data: [9] }),
      applyChunk: async () => {},
    })
    assert.deepEqual({ ...readyRes }, { ok: true })
    const readySnap = runner.progressStore.getSnapshot()
    assert.equal(readySnap.status, 'ready')
    runner.abort()
    assert.deepEqual({ ...runner.progressStore.getSnapshot() }, { ...readySnap })

    runner.reset()
    assert.deepEqual({ ...runner.progressStore.getSnapshot() }, INITIAL_SNAPSHOT)

    const statusCountBeforeFollowUp = statuses.length
    const followUpRes = await runner.run({
      ids: [42],
      fetchChunk: async () => ({ ok: true, data: [42] }),
      applyChunk: async () => {},
    })
    assert.deepEqual({ ...followUpRes }, { ok: true })
    assert.equal(statuses.length > statusCountBeforeFollowUp, true, 'reset() must keep existing subscribers')
    assert.equal(statuses.at(-1).status, 'ready')
    assert.equal(statuses.at(-1).totalCount, 1)

    unsub()
  } finally {
    env.cleanup()
  }
})

test('createKeyedChunkSyncRunner: pre-subscription, multi-scope concurrency, targeted vs global abort/reset, and cleanup', async () => {
  const env = await createEnv()
  const { chunkSync, errCode } = env
  const err0001 = errCode.Common_RequestTooFrequent_0001

  try {
    const keyed = chunkSync.createKeyedChunkSyncRunner({ batchSize: 2, isConnected: () => true })
    assert.deepEqual({ ...keyed.progressStore.getSnapshot(999) }, INITIAL_SNAPSHOT)
    assert.equal(Object.isFrozen(keyed.progressStore.getSnapshot(999)), true)

    // Pre-subscribe before first run on scopeKey 10
    const log10 = []
    const unsub10 = keyed.progressStore.subscribe(10, s => log10.push(s.status))
    const run10Res = await keyed.run(10, {
      ids: [1],
      fetchChunk: async () => ({ ok: true, data: [1] }),
      applyChunk: async () => {},
    })
    assert.deepEqual({ ...run10Res }, { ok: true })
    assert.deepEqual(log10, ['syncing', 'ready'])

    // Concurrent scope 1 (in 0001 backoff) and scope 2 (completes independently)
    const run1Def = createDeferred()
    const run1P = keyed.run(1, {
      ids: [1, 2, 3],
      fetchChunk: async chunk => {
        if (chunk[0] === 1) {
          return { ok: false, reason: 'serverError', errorCode: err0001 }
        }
        return run1Def.promise
      },
      applyChunk: async () => {},
    })
    const run2Res = await keyed.run(2, {
      ids: [10, 20, 30],
      fetchChunk: async chunk => ({ ok: true, data: [...chunk] }),
      applyChunk: async () => {},
    })
    await flushMicrotasks()
    assert.deepEqual({ ...run2Res }, { ok: true })
    assert.equal(keyed.progressStore.getSnapshot(2).status, 'ready')
    assert.equal(keyed.progressStore.getSnapshot(1).status, 'syncing')
    assert.equal(keyed.progressStore.getSnapshot(1).retryCount, 1)
    assert.equal(env.timers.size, 1)

    // Targeted abort(1) stops only scope 1
    keyed.abort(1)
    assert.equal(env.timers.size, 0)
    assert.deepEqual({ ...(await run1P) }, { ok: false, reason: 'disconnected', aborted: true })
    assert.equal(keyed.progressStore.getSnapshot(1).status, 'idle')
    assert.equal(keyed.progressStore.getSnapshot(2).status, 'ready')

    // Targeted reset(1) resets only scope 1
    keyed.reset(1)
    assert.deepEqual({ ...keyed.progressStore.getSnapshot(1) }, INITIAL_SNAPSHOT)
    assert.equal(keyed.progressStore.getSnapshot(2).status, 'ready')

    // Global abort() stops all active scopes
    const global3P = keyed.run(3, {
      ids: [1],
      fetchChunk: async () => ({ ok: false, reason: 'serverError', errorCode: err0001 }),
      applyChunk: async () => {},
    })
    const global4P = keyed.run(4, {
      ids: [1],
      fetchChunk: async () => ({ ok: false, reason: 'serverError', errorCode: err0001 }),
      applyChunk: async () => {},
    })
    await flushMicrotasks()
    assert.equal(env.timers.size, 2)
    keyed.abort()
    assert.equal(env.timers.size, 0)
    assert.deepEqual({ ...(await global3P) }, { ok: false, reason: 'disconnected', aborted: true })
    assert.deepEqual({ ...(await global4P) }, { ok: false, reason: 'disconnected', aborted: true })
    assert.equal(keyed.progressStore.getSnapshot(3).status, 'idle')
    assert.equal(keyed.progressStore.getSnapshot(4).status, 'idle')

    // Global reset() keeps subscribed scope 10 listener alive and resets unsubscribed scopes
    keyed.reset()
    assert.deepEqual({ ...keyed.progressStore.getSnapshot(2) }, INITIAL_SNAPSHOT)
    assert.deepEqual({ ...keyed.progressStore.getSnapshot(10) }, INITIAL_SNAPSHOT)
    assert.equal(log10.at(-1), 'idle')

    const followUp10Res = await keyed.run(10, {
      ids: [2],
      fetchChunk: async () => ({ ok: true, data: [2] }),
      applyChunk: async () => {},
    })
    assert.deepEqual({ ...followUp10Res }, { ok: true })
    assert.deepEqual(log10, ['syncing', 'ready', 'idle', 'syncing', 'ready'])

    // Unsubscribe is idempotent
    unsub10()
    unsub10()
    keyed.reset()
    assert.deepEqual(log10, ['syncing', 'ready', 'idle', 'syncing', 'ready'])
  } finally {
    env.cleanup()
  }
})
