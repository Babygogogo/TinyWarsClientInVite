import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

function createManualClock(initialNow = 0) {
  let now = initialNow
  let nextId = 0
  const queue = new Map()
  const delays = []

  const adapter = {
    now: () => now,
    scheduleFrame: (callback, fallbackDelayMs) => {
      const id = ++nextId
      queue.set(id, callback)
      delays.push(fallbackDelayMs)
      return () => {
        queue.delete(id)
      }
    },
  }

  return {
    adapter,
    queue,
    delays,
    setNow(value) {
      now = value
    },
    getPendingCount() {
      return queue.size
    },
    stepFrame(argTimestamp = -999999) {
      const entries = [...queue.entries()]
      assert.equal(entries.length, 1, `Expected exactly 1 scheduled frame, found ${entries.length}`)
      const [id, cb] = entries[0]
      queue.delete(id)
      cb(argTimestamp)
    },
  }
}

async function loadScheduler(globals = {}) {
  const load = await loadInternalModules(globals)
  return load(path.join(srcDir, 'helpers', 'FrameScheduler.ts'))
}

test('FrameScheduler removes ExternalFrameDriver API and exposes M1 contract', async () => {
  const scheduler = await loadScheduler()
  assert.equal('setExternalFrameDriver' in scheduler, false)
  assert.equal(typeof scheduler.getNow, 'function')
  assert.equal(typeof scheduler.scheduleNextFrame, 'function')
  assert.equal(typeof scheduler.startFrameLoop, 'function')
  assert.equal(typeof scheduler.setClockAdapterForTest, 'function')
  assert.equal(typeof scheduler.resetForTest, 'function')
})

test('FrameScheduler runs phases strictly as update -> preRender -> render with descending priority and FIFO ties', async () => {
  const scheduler = await loadScheduler()
  const clock = createManualClock(100)
  scheduler.setClockAdapterForTest(clock.adapter)

  const order = []
  const handles = [
    scheduler.startFrameLoop(() => order.push('render:0:a'), { phase: 'render' }),
    scheduler.startFrameLoop(() => order.push('preRender:-1'), { phase: 'preRender', priority: -1 }),
    scheduler.startFrameLoop(() => order.push('update:default:a')),
    scheduler.startFrameLoop(() => order.push('render:10'), { phase: 'render', priority: 10 }),
    scheduler.startFrameLoop(() => order.push('preRender:0:a'), { phase: 'preRender', priority: 0 }),
    scheduler.startFrameLoop(() => order.push('update:5:a'), { phase: 'update', priority: 5 }),
    scheduler.startFrameLoop(() => order.push('preRender:0:b'), { phase: 'preRender', priority: 0 }),
    scheduler.startFrameLoop(() => order.push('update:default:b'), { phase: 'update', priority: 0 }),
    scheduler.startFrameLoop(() => order.push('render:0:b'), { phase: 'render', priority: 0 }),
    scheduler.startFrameLoop(() => order.push('update:5:b'), { phase: 'update', priority: 5 }),
    scheduler.startFrameLoop(() => order.push('update:-2'), { phase: 'update', priority: -2 }),
  ]

  try {
    clock.stepFrame()
    assert.deepEqual(order, [
      'update:5:a',
      'update:5:b',
      'update:default:a',
      'update:default:b',
      'update:-2',
      'preRender:0:a',
      'preRender:0:b',
      'preRender:-1',
      'render:10',
      'render:0:a',
      'render:0:b',
    ])
  } finally {
    for (const h of handles) h.cancel()
    scheduler.resetForTest()
  }
})

test('FrameScheduler broadcasts a single monotonic timestamp across all phases and clamps backwards clocks', async () => {
  const scheduler = await loadScheduler()
  const clock = createManualClock(200)
  scheduler.setClockAdapterForTest(clock.adapter)

  const seen = []
  const h1 = scheduler.startFrameLoop(ts => {
    seen.push(['update', ts])
    // Advance clock mid-frame; subsequent phases must still see the same frame timestamp.
    clock.setNow(250)
  }, { phase: 'update' })
  const h2 = scheduler.startFrameLoop(ts => seen.push(['preRender', ts]), { phase: 'preRender' })
  const h3 = scheduler.startFrameLoop(ts => seen.push(['render', ts]), { phase: 'render' })

  try {
    // Pass a wildly different rAF timestamp arg; scheduler must normalize using clock.now().
    clock.stepFrame(99999)
    assert.deepEqual(seen, [
      ['update', 200],
      ['preRender', 200],
      ['render', 200],
    ])

    // Observe 250 via getNow(), then drop clock backwards to 150 -> must remain clamped at 250.
    seen.length = 0
    assert.equal(scheduler.getNow(), 250)
    clock.setNow(150)
    assert.equal(scheduler.getNow(), 250)
    clock.stepFrame(10)
    assert.deepEqual(seen, [
      ['update', 250],
      ['preRender', 250],
      ['render', 250],
    ])

    // Once clock advances past 250 -> 260, timestamp resumes advancing.
    seen.length = 0
    clock.setNow(260)
    clock.stepFrame(260)
    assert.deepEqual(seen, [
      ['update', 260],
      ['preRender', 260],
      ['render', 260],
    ])
  } finally {
    h1.cancel()
    h2.cancel()
    h3.cancel()
    scheduler.resetForTest()
  }
})

test('FrameScheduler handles immediate cancel, idempotent cancel, next-frame registration, and cancel+restart in same frame', async () => {
  const scheduler = await loadScheduler()
  const clock = createManualClock(50)
  scheduler.setClockAdapterForTest(clock.adapter)

  const seen = []
  let lateAddedUpdate = null
  let lateAddedRender = null
  let hSamePhaseVictim = null
  let hRenderVictim = null
  let hSelfCancel = null

  try {
    hSelfCancel = scheduler.startFrameLoop(() => {
      seen.push('update:driver')
      hSamePhaseVictim.cancel()
      hRenderVictim.cancel()
      hRenderVictim.cancel()
      // Register both earlier and later phase callbacks during frame 1 -> must NOT run until frame 2.
      lateAddedUpdate = scheduler.startFrameLoop(() => seen.push('update:late'), { phase: 'update', priority: 100 })
      lateAddedRender = scheduler.startFrameLoop(() => seen.push('render:late'), { phase: 'render', priority: 100 })
      hSelfCancel.cancel()
      hSelfCancel.cancel()
    }, { phase: 'update', priority: 10 })

    hSamePhaseVictim = scheduler.startFrameLoop(() => seen.push('update:victim'), { phase: 'update', priority: 0 })
    hRenderVictim = scheduler.startFrameLoop(() => seen.push('render:victim'), { phase: 'render', priority: 0 })

    // Frame 1: victims cancelled immediately, newly added callbacks deferred to frame 2.
    clock.stepFrame()
    assert.deepEqual(seen, ['update:driver'])
    assert.equal(clock.getPendingCount(), 1)

    // Frame 2: only the newly added callbacks execute in phase order.
    seen.length = 0
    clock.stepFrame()
    assert.deepEqual(seen, ['update:late', 'render:late'])

    lateAddedUpdate.cancel()
    lateAddedRender.cancel()
    assert.equal(clock.getPendingCount(), 0)

    // Cancel the last active loop and immediately start a new loop inside the same frame callback -> exactly 1 pending frame.
    let hOnly = null
    let hReplacement = null
    hOnly = scheduler.startFrameLoop(() => {
      seen.push('only')
      hOnly.cancel()
      hReplacement = scheduler.startFrameLoop(() => seen.push('replacement'))
    })

    seen.length = 0
    clock.stepFrame()
    assert.deepEqual(seen, ['only'])
    assert.equal(clock.getPendingCount(), 1)

    seen.length = 0
    clock.stepFrame()
    assert.deepEqual(seen, ['replacement'])
    hReplacement.cancel()
    assert.equal(clock.getPendingCount(), 0)
  } finally {
    hSelfCancel?.cancel()
    hSamePhaseVictim?.cancel()
    hRenderVictim?.cancel()
    lateAddedUpdate?.cancel()
    lateAddedRender?.cancel()
    scheduler.resetForTest()
  }
})

test('FrameScheduler isolates throwing callbacks across phases and keeps pumping subsequent frames', async () => {
  const errors = []
  const scheduler = await loadScheduler({
    console: {
      ...console,
      error: (...args) => errors.push(args),
    },
  })
  const clock = createManualClock(10)
  scheduler.setClockAdapterForTest(clock.adapter)

  const seen = []
  const boom1 = new Error('update boom')
  const boom2 = new Error('preRender boom')
  const h1 = scheduler.startFrameLoop(() => {
    seen.push('update:bad')
    throw boom1
  }, { phase: 'update', priority: 10 })
  const h2 = scheduler.startFrameLoop(() => seen.push('update:good'), { phase: 'update', priority: 0 })
  const h3 = scheduler.startFrameLoop(() => {
    seen.push('preRender:bad')
    throw boom2
  }, { phase: 'preRender', priority: 10 })
  const h4 = scheduler.startFrameLoop(() => seen.push('render:good'), { phase: 'render' })

  try {
    clock.stepFrame()
    assert.deepEqual(seen, ['update:bad', 'update:good', 'preRender:bad', 'render:good'])
    assert.equal(errors.length, 2)
    assert.equal(errors[0][1], boom1)
    assert.equal(errors[1][1], boom2)
    assert.equal(clock.getPendingCount(), 1)

    // Pump must still run frame 2.
    seen.length = 0
    clock.stepFrame()
    assert.deepEqual(seen, ['update:bad', 'update:good', 'preRender:bad', 'render:good'])
    assert.equal(errors.length, 4)
  } finally {
    h1.cancel()
    h2.cancel()
    h3.cancel()
    h4.cancel()
    scheduler.resetForTest()
  }
})

test('FrameScheduler auto-stops at zero consumers, restarts cleanly, falls back to setTimeout, and resets via resetForTest()', async () => {
  // Path A: auto-stop, restart, and resetForTest()
  {
    let defaultPerfNow = 1000
    let nextRafId = 0
    const rafQueue = new Map()
    const scheduler = await loadScheduler({
      performance: { now: () => defaultPerfNow },
      requestAnimationFrame: cb => {
        const id = ++nextRafId
        rafQueue.set(id, cb)
        return id
      },
      cancelAnimationFrame: id => {
        rafQueue.delete(id)
      },
    })

    const clock = createManualClock(500)
    scheduler.setClockAdapterForTest(clock.adapter)

    const seen = []
    const h1 = scheduler.startFrameLoop(ts => seen.push(ts))
    assert.equal(clock.getPendingCount(), 1)
    h1.cancel()
    assert.equal(clock.getPendingCount(), 0)

    // Restart cleanly after reaching 0 consumers
    const h2 = scheduler.startFrameLoop(ts => seen.push(ts))
    assert.equal(clock.getPendingCount(), 1)
    clock.stepFrame()
    assert.deepEqual(seen, [500])

    // scheduleNextFrame is idempotent on cancel and ignores late firing
    let nextFired = 0
    const cancelOneShot = scheduler.scheduleNextFrame(() => { ++nextFired })
    assert.equal(clock.getPendingCount(), 2)
    cancelOneShot()
    cancelOneShot()
    assert.equal(clock.getPendingCount(), 1)

    // resetForTest() cancels pending frames, clears loops, restores default clock adapter, and resets timestamp baseline
    scheduler.resetForTest()
    assert.equal(clock.getPendingCount(), 0)
    assert.equal(rafQueue.size, 0)
    assert.equal(scheduler.getNow(), 1000)

    // Ensure cleared loop h2 is not revived when a new loop starts on default adapter
    seen.length = 0
    const seenDefault = []
    const h3 = scheduler.startFrameLoop(ts => seenDefault.push(ts))
    assert.equal(rafQueue.size, 1)
    defaultPerfNow = 1016
    const [id, cb] = [...rafQueue.entries()][0]
    rafQueue.delete(id)
    cb(9999)
    assert.deepEqual(seen, [])
    assert.deepEqual(seenDefault, [1016])
    h3.cancel()
    assert.equal(rafQueue.size, 0)
    void h2
  }

  // Path B: setTimeout fallback when rAF is absent (both startFrameLoop and scheduleNextFrame)
  {
    let fakeNow = 300
    let nextTimeoutId = 0
    const timeoutQueue = new Map()
    const scheduler = await loadScheduler({
      performance: { now: () => fakeNow },
      setTimeout: (cb, delay) => {
        const id = ++nextTimeoutId
        timeoutQueue.set(id, { cb, delay })
        return id
      },
      clearTimeout: id => {
        timeoutQueue.delete(id)
      },
    })

    const oneShotStamps = []
    const cancelCustom = scheduler.scheduleNextFrame(ts => oneShotStamps.push(ts), 0)
    assert.equal(timeoutQueue.size, 1)
    assert.equal([...timeoutQueue.values()][0].delay, 0)
    cancelCustom()
    cancelCustom()
    assert.equal(timeoutQueue.size, 0)

    scheduler.scheduleNextFrame(ts => oneShotStamps.push(ts))
    assert.equal(timeoutQueue.size, 1)
    assert.equal([...timeoutQueue.values()][0].delay, 16)
    const [id1, entry1] = [...timeoutQueue.entries()][0]
    timeoutQueue.delete(id1)
    entry1.cb()
    assert.deepEqual(oneShotStamps, [300])

    const loopStamps = []
    const handle = scheduler.startFrameLoop(ts => {
      loopStamps.push(ts)
      if (loopStamps.length === 2) {
        handle.cancel()
        handle.cancel()
      }
    })
    assert.equal(timeoutQueue.size, 1)
    assert.equal([...timeoutQueue.values()][0].delay, 16)

    fakeNow = 316
    const [id2, entry2] = [...timeoutQueue.entries()][0]
    timeoutQueue.delete(id2)
    entry2.cb()
    assert.equal(timeoutQueue.size, 1)

    fakeNow = 332
    const [id3, entry3] = [...timeoutQueue.entries()][0]
    timeoutQueue.delete(id3)
    entry3.cb()
    assert.equal(timeoutQueue.size, 0)
    assert.deepEqual(loopStamps, [316, 332])
  }
})
