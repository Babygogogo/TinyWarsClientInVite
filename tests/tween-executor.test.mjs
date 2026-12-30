import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadBoardInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

function createManualClock(initialNow = 1000) {
  let now = initialNow
  let nextId = 0
  const queue = new Map()

  const adapter = {
    now: () => now,
    scheduleFrame: callback => {
      const id = ++nextId
      queue.set(id, callback)
      return () => {
        queue.delete(id)
      }
    },
  }

  return {
    adapter,
    queue,
    setNow(value) {
      now = value
    },
    advance(deltaMs) {
      now += deltaMs
    },
    getPendingCount() {
      return queue.size
    },
    stepFrame(deltaMs = 0) {
      now += deltaMs
      const entries = [...queue.entries()]
      assert.equal(entries.length, 1, `Expected exactly 1 scheduled frame, found ${entries.length}`)
      const [id, cb] = entries[0]
      queue.delete(id)
      cb(now)
    },
  }
}

async function loadM2Modules(globals = {}) {
  const load = await loadBoardInternalModules(globals)
  const [
    frameScheduler,
    timerModel,
    tweenExecutor,
    commonModel,
    dispatcher,
    sizerHelpers,
  ] = await Promise.all([
    load(path.join(srcDir, 'helpers', 'FrameScheduler.ts')),
    load(path.join(srcDir, 'timer', 'TimerModel.ts')),
    load(path.join(srcDir, 'tween', 'Executor.ts')),
    load(path.join(srcDir, 'common', 'model', 'CommonModel.ts')),
    load(path.join(srcDir, 'notifications', 'Dispatcher.ts')),
    load(path.join(srcDir, 'ui', 'utils', 'UiSizerHelpers.ts')),
  ])
  return {
    frameScheduler,
    timerModel,
    tweenExecutor,
    commonModel,
    dispatcher,
    sizerHelpers,
  }
}

test('Tween_Executor is de-Egretized and drives to/wait/call/toPromise/reset via FrameScheduler', async () => {
  const { frameScheduler, tweenExecutor } = await loadM2Modules()
  const { Executor } = tweenExecutor
  const clock = createManualClock(1000)
  frameScheduler.setClockAdapterForTest(clock.adapter)

  try {
    const target = { x: 0 }
    const tween = Executor.get(target)
    assert.equal('addEventListener' in tween, false)
    assert.equal('dispatchEventWith' in tween, false)

    let called = false
    const promise = tween
      .wait(50)
      .to({ x: 100 }, 100)
      .call(() => { called = true })
      .toPromise()

    assert.equal(clock.getPendingCount(), 1)
    clock.stepFrame(50)
    assert.equal(target.x, 0)
    assert.equal(called, false)

    clock.stepFrame(50)
    assert.equal(target.x, 50)
    assert.equal(called, false)

    clock.stepFrame(50)
    await promise
    assert.equal(target.x, 100)
    assert.equal(called, true)
    assert.equal(clock.getPendingCount(), 0)

    let resetDone = false
    Executor.reset({
      obj: target,
      beginProps: { x: 10 },
      waitTime: 20,
      endProps: { x: 60 },
      tweenTime: 100,
      callback: () => { resetDone = true },
    })
    assert.equal(clock.getPendingCount(), 1)
    clock.stepFrame(20)
    assert.equal(target.x, 10)
    clock.stepFrame(100)
    assert.equal(target.x, 60)
    assert.equal(resetDone, true)
    assert.equal(clock.getPendingCount(), 0)
  } finally {
    Executor.removeAllTweens()
    frameScheduler.resetForTest()
  }
})

test('Tween_Executor resets baseline after empty/idle periods both when FrameScheduler stops and while another TimerModel callback stays active', async () => {
  const { frameScheduler, timerModel, tweenExecutor } = await loadM2Modules()
  const { Executor } = tweenExecutor
  const clock = createManualClock(1000)
  frameScheduler.setClockAdapterForTest(clock.adapter)
  const keepAlive = () => {}

  try {
    // Tween 1 completes -> AllTweens empty -> FrameScheduler stops at 0 pending frames.
    const t1 = { x: 0 }
    Executor.get(t1).to({ x: 100 }, 100)
    assert.equal(clock.getPendingCount(), 1)
    clock.stepFrame(100)
    assert.equal(t1.x, 100)
    assert.equal(clock.getPendingCount(), 0)

    // Jump clock by +60_000 ms while completely idle, then start Tween 2.
    clock.advance(60_000)
    const t2 = { x: 0 }
    let t2Done = false
    Executor.get(t2)
      .to({ x: 100 }, 200)
      .call(() => { t2Done = true })
    assert.equal(clock.getPendingCount(), 1)

    clock.stepFrame(16)
    assert.equal(t2.x, 8)
    assert.equal(t2Done, false)

    clock.stepFrame(184)
    assert.equal(t2.x, 100)
    assert.equal(t2Done, true)
    assert.equal(clock.getPendingCount(), 0)

    // Repeat idle jump while another Timer_TimerModel callback keeps TimerModel attached.
    timerModel.addTickCallback(keepAlive, -1)
    clock.advance(60_000)
    const t3 = { x: 0 }
    Executor.get(t3).to({ x: 100 }, 200)
    assert.equal(clock.getPendingCount(), 1)

    clock.stepFrame(16)
    assert.equal(t3.x, 8)
  } finally {
    timerModel.removeTickCallback(keepAlive)
    Executor.removeAllTweens()
    frameScheduler.resetForTest()
  }
})

test('Tween_Executor resets baseline on pauseTweens/resumeTweens idle recovery and cleans up via removeTweens/removeAllTweens/override', async () => {
  const { frameScheduler, tweenExecutor } = await loadM2Modules()
  const { Executor } = tweenExecutor
  const clock = createManualClock(2000)
  frameScheduler.setClockAdapterForTest(clock.adapter)

  try {
    const target = { x: 0 }
    Executor.get(target).to({ x: 100 }, 200)
    assert.equal(clock.getPendingCount(), 1)
    Executor.pauseTweens(target)
    assert.equal(clock.getPendingCount(), 0)

    // With only a paused tween in AllTweens, jumping +60_000 ms and starting a new tween must not jump delta.
    clock.advance(60_000)
    const other = { x: 0 }
    Executor.get(other).to({ x: 100 }, 200)
    assert.equal(clock.getPendingCount(), 1)
    clock.stepFrame(16)
    assert.equal(other.x, 8)
    assert.equal(target.x, 0)
    Executor.removeTweens(other)
    assert.equal(other.tween_count, 0)
    assert.equal(clock.getPendingCount(), 0)

    // Advance clock +60_000 ms with no frames stepped, then resume.
    clock.advance(60_000)
    Executor.resumeTweens(target)
    assert.equal(clock.getPendingCount(), 1)
    clock.stepFrame(16)
    assert.equal(target.x, 8)

    // override: true replaces previous tween cleanly.
    const tOverride = { x: 0 }
    Executor.get(tOverride).to({ x: 100 }, 200)
    Executor.get(tOverride, { override: true }).to({ x: 50 }, 100)
    clock.stepFrame(50)
    assert.equal(tOverride.x, 25)

    // removeTweens clears target's tween; removeAllTweens stops frame pump at 0 consumers.
    Executor.removeTweens(tOverride)
    assert.equal(tOverride.tween_count, 0)
    assert.equal(clock.getPendingCount(), 1)

    Executor.removeAllTweens()
    assert.equal(target.tween_count, 0)
    assert.equal(clock.getPendingCount(), 0)
  } finally {
    Executor.removeAllTweens()
    frameScheduler.resetForTest()
  }
})

test('Chained tween in .call() avoids double-ticking, keeps lower-priority TimerModel callbacks firing, and removeTickCallback cancels immediately', async () => {
  const { frameScheduler, timerModel, tweenExecutor } = await loadM2Modules()
  const { Executor } = tweenExecutor
  const clock = createManualClock(3000)
  frameScheduler.setClockAdapterForTest(clock.adapter)

  const events = []
  let lowPriorityCb = null
  let removerCb = null
  let victimCb = null

  try {
    lowPriorityCb = () => events.push('timer:low')
    timerModel.addTickCallback(lowPriorityCb, -1)

    const t1 = { x: 0 }
    const t2 = { x: 0 }
    Executor.get(t1)
      .to({ x: 100 }, 100)
      .call(() => {
        events.push('t1:done')
        Executor.get(t2).to({ x: 100 }, 200)
      })

    assert.equal(clock.getPendingCount(), 1)
    clock.stepFrame(100)
    assert.deepEqual(events, ['t1:done', 'timer:low'])
    assert.equal(t1.x, 100)
    // t2 must NOT have been ticked on the frame it was created.
    assert.equal(t2.x, 0)
    assert.equal(clock.getPendingCount(), 1)

    events.length = 0
    clock.stepFrame(16)
    assert.equal(t2.x, 8)
    assert.deepEqual(events, ['timer:low'])

    Executor.removeAllTweens()
    timerModel.removeTickCallback(lowPriorityCb)
    assert.equal(clock.getPendingCount(), 0)

    // Mid-tick removeTickCallback cancels victim immediately on the same tick and stops pump when empty.
    events.length = 0
    victimCb = () => events.push('victim')
    removerCb = () => {
      events.push('remover')
      timerModel.removeTickCallback(victimCb)
      timerModel.removeTickCallback(removerCb)
    }
    timerModel.addTickCallback(removerCb, 10)
    timerModel.addTickCallback(victimCb, 0)
    assert.equal(clock.getPendingCount(), 1)

    clock.stepFrame(16)
    assert.deepEqual(events, ['remover'])
    assert.equal(clock.getPendingCount(), 0)
  } finally {
    if (lowPriorityCb) timerModel.removeTickCallback(lowPriorityCb)
    if (removerCb) timerModel.removeTickCallback(removerCb)
    if (victimCb) timerModel.removeTickCallback(victimCb)
    Executor.removeAllTweens()
    frameScheduler.resetForTest()
  }
})

test('Timer_TimerModel.mainTick isolates throwing high-priority callbacks and keeps running lower-priority callbacks', async () => {
  const errors = []
  const { frameScheduler, timerModel } = await loadM2Modules({
    console: {
      ...console,
      error: (...args) => errors.push(args),
    },
  })
  const clock = createManualClock(4000)
  frameScheduler.setClockAdapterForTest(clock.adapter)

  const events = []
  const boom = new Error('high priority boom')
  const highCb = () => {
    events.push('high')
    throw boom
  }
  const lowCb = () => {
    events.push('low')
  }

  try {
    timerModel.addTickCallback(highCb, 10)
    timerModel.addTickCallback(lowCb, -1)
    assert.equal(clock.getPendingCount(), 1)

    clock.stepFrame(16)
    assert.deepEqual(events, ['high', 'low'])
    assert.equal(errors.length, 1)
    assert.equal(errors[0][1], boom)
    assert.equal(clock.getPendingCount(), 1)

    events.length = 0
    clock.stepFrame(16)
    assert.deepEqual(events, ['high', 'low'])
    assert.equal(errors.length, 2)
    assert.equal(errors[1][1], boom)
  } finally {
    timerModel.removeTickCallback(highCb)
    timerModel.removeTickCallback(lowCb)
    frameScheduler.resetForTest()
  }
})

test('Active wait(4000) tween preserves elapsed progress across long jumps and zero delta does not go negative', async () => {
  const { frameScheduler, tweenExecutor } = await loadM2Modules()
  const { Executor } = tweenExecutor
  const clock = createManualClock(5000)
  frameScheduler.setClockAdapterForTest(clock.adapter)

  try {
    const target = { x: 0 }
    let done = false
    Executor.get(target)
      .wait(4000)
      .to({ x: 100 }, 100)
      .call(() => { done = true })

    // First frame at exact creation timestamp (delta = 0).
    clock.stepFrame(0)
    assert.equal(target.x, 0)
    assert.equal(done, false)

    // Active tween jumping 5000 ms completes wait(4000) + to(100).
    clock.stepFrame(5000)
    assert.equal(target.x, 100)
    assert.equal(done, true)
    assert.equal(clock.getPendingCount(), 0)
  } finally {
    Executor.removeAllTweens()
    frameScheduler.resetForTest()
  }
})

test('Real end-to-end phase order: CommonModel(update) -> Tween_Executor(preRender, 0) -> UiSizerHelpers(preRender, -1) -> render', async () => {
  const {
    frameScheduler,
    commonModel,
    dispatcher,
    tweenExecutor,
    sizerHelpers,
  } = await loadM2Modules()
  const { Executor } = tweenExecutor
  const clock = createManualClock(1000)
  frameScheduler.setClockAdapterForTest(clock.adapter)

  const order = []
  let renderHandle = null
  const onUnitAnimationTick = () => {
    order.push('commonModel:update')
  }
  const fakeSizerInfo = {
    getSizer: () => ({ getParent: () => null }),
    getHasEverApplied: () => false,
    getIsEnabled: () => false,
    getSizerOptions: () => {
      order.push('uiSizerHelpers:preRender:-1')
      return null
    },
  }

  try {
    // Register in scrambled/reverse order to verify phase + priority ordering is independent of registration order.
    renderHandle = frameScheduler.startFrameLoop(() => order.push('render'), { phase: 'render' })

    sizerHelpers.init()
    sizerHelpers.addAutoSizerInfo(fakeSizerInfo, false)

    const target = { _x: 0 }
    Object.defineProperty(target, 'x', {
      configurable: true,
      get() {
        return this._x
      },
      set(value) {
        this._x = value
        order.push('tweenExecutor:preRender:0')
      },
    })
    Executor.get(target).to({ x: 100 }, 200)

    dispatcher.addEventListener('UnitAnimationTick', onUnitAnimationTick)
    commonModel.startUnitAnimationTick()

    clock.stepFrame(16)
    assert.deepEqual(order, [
      'commonModel:update',
      'tweenExecutor:preRender:0',
      'uiSizerHelpers:preRender:-1',
      'render',
    ])
  } finally {
    renderHandle?.cancel()
    commonModel.stopUnitAnimationTick()
    dispatcher.removeEventListener('UnitAnimationTick', onUnitAnimationTick)
    Executor.removeAllTweens()
    sizerHelpers.deleteAutoSizerInfo(fakeSizerInfo)
    frameScheduler.resetForTest()
  }
})
