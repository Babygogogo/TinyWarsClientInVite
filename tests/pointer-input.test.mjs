import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadBoardInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

function createEventTarget() {
  const listeners = new Map()
  const addRecords = []
  const removeRecords = []
  return {
    addRecords,
    removeRecords,
    addEventListener(type, fn, options) {
      addRecords.push({ type, fn, options })
      let list = listeners.get(type)
      if (!list) {
        list = []
        listeners.set(type, list)
      }
      list.push(fn)
    },
    removeEventListener(type, fn, options) {
      removeRecords.push({ type, fn, options })
      const list = listeners.get(type)
      if (!list) return
      const idx = list.indexOf(fn)
      if (idx >= 0) list.splice(idx, 1)
    },
    emit(type, event = {}) {
      const list = listeners.get(type)
      if (!list) return
      for (const fn of list.slice()) {
        fn(event)
      }
    },
    getListenerCount(type) {
      return listeners.get(type)?.length ?? 0
    },
    getTotalListenerCount() {
      let total = 0
      for (const list of listeners.values()) {
        total += list.length
      }
      return total
    },
  }
}

async function createPointerHarness({ isPc = true, capture = null } = {}) {
  const load = await loadBoardInternalModules()
  const [egret, pointerInput, inputGate, dispatcher, kbManager] = await Promise.all([
    load(path.join(srcDir, 'egret', 'Egret.ts')),
    load(path.join(srcDir, 'helpers', 'PointerInput.ts')),
    load(path.join(srcDir, 'helpers', 'InputGate.ts')),
    load(path.join(srcDir, 'notifications', 'Dispatcher.ts')),
    load(path.join(srcDir, 'keyboard', 'KbManager.ts')),
  ])

  const canvasTarget = createEventTarget()
  const canvas = {
    style: { touchAction: '', cursor: 'crosshair' },
    addEventListener: canvasTarget.addEventListener.bind(canvasTarget),
    removeEventListener: canvasTarget.removeEventListener.bind(canvasTarget),
  }

  let captureTracker = null
  if (capture) {
    const opts = capture === true ? {} : capture
    const activeCaptures = new Set()
    const calls = []
    captureTracker = { activeCaptures, calls }

    if (opts.hasSet !== false) {
      canvas.setPointerCapture = pointerId => {
        calls.push({ method: 'set', pointerId })
        if (opts.onSet) {
          opts.onSet(pointerId, activeCaptures)
          return
        }
        activeCaptures.add(pointerId)
      }
    }
    if (opts.hasRelease !== false) {
      canvas.releasePointerCapture = pointerId => {
        calls.push({ method: 'release', pointerId })
        if (opts.onRelease) {
          opts.onRelease(pointerId, activeCaptures)
          return
        }
        activeCaptures.delete(pointerId)
      }
    }
    if (opts.hasCheck !== false) {
      canvas.hasPointerCapture = pointerId => {
        calls.push({ method: 'has', pointerId })
        if (opts.onHas) {
          return opts.onHas(pointerId, activeCaptures)
        }
        return activeCaptures.has(pointerId)
      }
    }
  }

  const winTarget = createEventTarget()
  const win = {
    addEventListener: winTarget.addEventListener.bind(winTarget),
    removeEventListener: winTarget.removeEventListener.bind(winTarget),
  }

  const stage = new egret.DisplayObjectContainer()
  const targetA = new egret.DisplayObjectContainer()
  targetA.touchEnabled = true
  stage.addChild(targetA)

  let hitTarget = targetA
  let locationImpl = e => ({ x: e.clientX ?? 10, y: e.clientY ?? 20 })
  const tickStarts = []
  const tickStops = []

  pointerInput.setRuntimeAdapterForTest({
    getStage: () => stage,
    getWebPlayer: () => ({
      canvas,
      webTouchHandler: {
        getLocation: e => locationImpl(e),
      },
    }),
    getWindow: () => win,
    isPc: () => isPc,
    hitTestTarget: () => hitTarget,
    startTick: (callback, thisObject) => {
      tickStarts.push({ callback, thisObject })
    },
    stopTick: (callback, thisObject) => {
      tickStops.push({ callback, thisObject })
    },
  })

  function cleanup() {
    pointerInput.resetForTest()
    inputGate.resetForTest()
  }

  return {
    egret,
    pointerInput,
    inputGate,
    dispatcher,
    kbManager,
    canvas,
    canvasTarget,
    win,
    winTarget,
    stage,
    targetA,
    captureTracker,
    setHitTarget(obj) { hitTarget = obj },
    setLocationImpl(fn) { locationImpl = fn },
    tickStarts,
    tickStops,
    runCursorTick(times = 2) {
      assert.ok(tickStarts.length > 0, 'Expected startTick to be called')
      const { callback, thisObject } = tickStarts[tickStarts.length - 1]
      for (let i = 0; i < times; ++i) {
        callback.call(thisObject, i)
      }
    },
    cleanup,
  }
}

test('PointerInput respects InputGate blocker pushed before enable() and resumes on release', async () => {
  const h = await createPointerHarness()
  const rightClicks = []
  const wheels = []
  const presses = []
  const unsubRight = h.dispatcher.addEventListener('MouseRightButtonClicked', e => rightClicks.push(e))
  const unsubWheel = h.dispatcher.addEventListener('MouseWheel', e => wheels.push(e))
  h.targetA.addEventListener('PointerPress', e => presses.push(e.data), null)

  try {
    const release = h.inputGate.pushPointerBlocker()
    h.pointerInput.enable()

    assert.equal(h.canvas.style.touchAction, 'none')
    assert.equal(h.canvas.style.cursor, 'auto')

    let touchPrevented = false
    h.canvasTarget.emit('touchend', { cancelable: true, preventDefault() { touchPrevented = true } })
    h.canvasTarget.emit('pointerdown', { pointerId: 1, button: 0, clientX: 5, clientY: 6 })
    h.canvasTarget.emit('pointerdown', { pointerId: 2, button: 2, clientX: 5, clientY: 6 })
    h.canvasTarget.emit('wheel', { deltaX: 0, deltaY: 120, clientX: 5, clientY: 6 })

    assert.equal(touchPrevented, false)
    assert.equal(presses.length, 0)
    assert.equal(rightClicks.length, 0)
    assert.equal(wheels.length, 0)

    release()

    h.canvasTarget.emit('touchend', { cancelable: true, preventDefault() { touchPrevented = true } })
    h.canvasTarget.emit('pointerdown', { pointerId: 1, button: 0, clientX: 5, clientY: 6 })
    h.canvasTarget.emit('pointerdown', { pointerId: 2, button: 2, clientX: 5, clientY: 6 })
    h.canvasTarget.emit('wheel', { deltaX: 0, deltaY: 120, clientX: 5, clientY: 6 })

    assert.equal(touchPrevented, true)
    assert.equal(presses.length, 1)
    assert.equal(rightClicks.length, 1)
    assert.equal(wheels.length, 1)
  } finally {
    unsubRight()
    unsubWheel()
    h.cleanup()
  }
})

test('PointerInput intercepts canvas contextmenu (even when blocked) and honors cancelable touchend', async () => {
  const h = await createPointerHarness()
  try {
    h.pointerInput.enable()
    const release = h.inputGate.pushPointerBlocker()

    let preventedBtn2 = false
    h.canvasTarget.emit('contextmenu', { button: 2, preventDefault() { preventedBtn2 = true } })
    assert.equal(preventedBtn2, true)

    let preventedBtnNeg = false
    h.canvasTarget.emit('contextmenu', { button: -1, preventDefault() { preventedBtnNeg = true } })
    assert.equal(preventedBtnNeg, false)

    release()

    let preventedNonCancelable = false
    h.canvasTarget.emit('touchend', { cancelable: false, preventDefault() { preventedNonCancelable = true } })
    assert.equal(preventedNonCancelable, false)

    let preventedCancelable = false
    h.canvasTarget.emit('touchend', { cancelable: true, preventDefault() { preventedCancelable = true } })
    assert.equal(preventedCancelable, true)
  } finally {
    h.cleanup()
  }
})

test('PointerInput pointerleave clears hover/cursor without dropping press, and window pointerup/pointercancel releases off-canvas press once', async () => {
  const h = await createPointerHarness()
  const events = []

  h.pointerInput.setMouseExpectedStyleType(h.targetA, 2 /* Pointer */)
  h.targetA.addEventListener('PointerHoverIn', e => events.push({ type: 'HoverIn', data: e.data }), null)
  h.targetA.addEventListener('PointerHoverOut', e => events.push({ type: 'HoverOut', data: e.data }), null)
  h.targetA.addEventListener('PointerPress', e => events.push({ type: 'Press', data: e.data }), null)
  h.targetA.addEventListener('PointerReleaseIn', e => events.push({ type: 'ReleaseIn', data: e.data }), null)
  h.targetA.addEventListener('PointerTap', e => events.push({ type: 'Tap', data: e.data }), null)
  h.targetA.addEventListener('PointerReleaseOut', e => {
    events.push({
      type: 'ReleaseOut',
      data: e.data,
      pressDuringCallback: h.pointerInput.getPointerPressObject(e.data.pointerId),
      statusDuringCallback: h.pointerInput.getPointerPressStatus(e.data.pointerId),
    })
  }, null)

  try {
    h.pointerInput.enable()

    // Hover and update cursor to "pointer"
    h.canvasTarget.emit('pointermove', { pointerId: 1, button: 0, clientX: 30, clientY: 40 })
    h.runCursorTick(2)
    assert.equal(h.canvas.style.cursor, 'pointer')
    assert.equal(h.pointerInput.getPointerHoverObject(1), h.targetA)

    // Press targetA
    h.canvasTarget.emit('pointerdown', { pointerId: 1, button: 0, clientX: 30, clientY: 40 })
    assert.equal(h.pointerInput.getPointerPressObject(1), h.targetA)
    assert.ok(h.pointerInput.getPointerPressStatus(1))

    // Leave canvas: HoverOut dispatched, cursor reset, mouse coords cleared, press PRESERVED
    h.canvasTarget.emit('pointerleave', { pointerId: 1, button: 0, clientX: 31, clientY: 41 })
    assert.equal(h.pointerInput.getPointerHoverObject(1), undefined)
    assert.equal(h.pointerInput.getMouseX(), undefined)
    assert.equal(h.pointerInput.getMouseY(), undefined)
    assert.equal(h.canvas.style.cursor, 'auto')
    assert.equal(h.pointerInput.getPointerPressObject(1), h.targetA)
    assert.ok(h.pointerInput.getPointerPressStatus(1))
    assert.deepEqual(events.map(e => e.type), ['HoverIn', 'Press', 'HoverOut'])

    // Window pointerup targeting canvas or right button must be ignored
    h.winTarget.emit('pointerup', { pointerId: 1, button: 0, target: h.canvas, clientX: 50, clientY: 60 })
    h.winTarget.emit('pointerup', { pointerId: 1, button: 2, target: {}, clientX: 50, clientY: 60 })
    assert.equal(h.pointerInput.getPointerPressObject(1), h.targetA)

    // Window pointerup outside canvas clears press/status BEFORE dispatching ReleaseOut
    h.winTarget.emit('pointerup', { pointerId: 1, button: 0, target: {}, clientX: 50, clientY: 60 })
    const releaseOut = events.filter(e => e.type === 'ReleaseOut')
    assert.equal(releaseOut.length, 1)
    assert.equal(releaseOut[0].pressDuringCallback, undefined)
    assert.equal(releaseOut[0].statusDuringCallback, undefined)
    assert.equal(releaseOut[0].data.stageX, 50)
    assert.equal(releaseOut[0].data.stageY, 60)

    // Duplicate window pointerup is a no-op
    h.winTarget.emit('pointerup', { pointerId: 1, button: 0, target: {}, clientX: 50, clientY: 60 })
    assert.equal(events.filter(e => e.type === 'ReleaseOut').length, 1)

    // Window pointercancel with throwing getLocation falls back to last known mouse coords
    h.canvasTarget.emit('pointerdown', { pointerId: 2, button: 0, clientX: 77, clientY: 88 })
    h.setLocationImpl(() => { throw new Error('outside viewport') })
    h.winTarget.emit('pointercancel', { pointerId: 2, button: 0, target: {} })
    const cancelOut = events.filter(e => e.type === 'ReleaseOut')
    assert.equal(cancelOut.length, 2)
    assert.equal(cancelOut[1].data.pointerId, 2)
    assert.equal(cancelOut[1].data.stageX, 77)
    assert.equal(cancelOut[1].data.stageY, 88)

    // On-canvas pointerdown -> pointerup + bubbled window pointerup dispatches ReleaseIn + Tap once, zero extra ReleaseOut
    events.length = 0
    h.setLocationImpl(e => ({ x: e.clientX, y: e.clientY }))
    h.canvasTarget.emit('pointerdown', { pointerId: 3, button: 0, clientX: 12, clientY: 14 })
    h.canvasTarget.emit('pointerup', { pointerId: 3, button: 0, clientX: 12, clientY: 14 })
    h.winTarget.emit('pointerup', { pointerId: 3, button: 0, target: h.canvas, clientX: 12, clientY: 14 })
    assert.deepEqual(events.map(e => e.type), ['Press', 'ReleaseIn', 'Tap'])
  } finally {
    h.cleanup()
  }
})

test('PointerInput atomically cancels active pointers on InputGate block, window.blur, and GameHidden', async () => {
  const triggers = [
    { name: 'pushPointerBlocker', trigger: h => h.inputGate.pushPointerBlocker() },
    { name: 'pushModalBlocker', trigger: h => h.inputGate.pushModalBlocker() },
    { name: 'window.blur', trigger: h => { h.winTarget.emit('blur', {}); return () => {} } },
    { name: 'GameHidden', trigger: h => { h.dispatcher.dispatch('GameHidden'); return () => {} } },
  ]

  for (const { name, trigger } of triggers) {
    const h = await createPointerHarness()
    const events = []
    h.pointerInput.setMouseExpectedStyleType(h.targetA, 2 /* Pointer */)
    h.targetA.addEventListener('PointerReleaseOut', e => {
      events.push({
        type: 'ReleaseOut',
        rawEvent: e.data.rawEvent,
        pressState: h.pointerInput.getPointerPressObject(1),
        hoverState: h.pointerInput.getPointerHoverObject(1),
        statusState: h.pointerInput.getPointerPressStatus(1),
        mouseX: h.pointerInput.getMouseX(),
        mouseY: h.pointerInput.getMouseY(),
        cursor: h.canvas.style.cursor,
      })
    }, null)
    h.targetA.addEventListener('PointerHoverOut', e => {
      events.push({
        type: 'HoverOut',
        rawEvent: e.data.rawEvent,
        pressState: h.pointerInput.getPointerPressObject(1),
        hoverState: h.pointerInput.getPointerHoverObject(1),
        statusState: h.pointerInput.getPointerPressStatus(1),
        mouseX: h.pointerInput.getMouseX(),
        mouseY: h.pointerInput.getMouseY(),
        cursor: h.canvas.style.cursor,
      })
    }, null)

    try {
      h.pointerInput.enable()
      h.canvasTarget.emit('pointermove', { pointerId: 1, button: 0, clientX: 25, clientY: 35 })
      h.runCursorTick(2)
      assert.equal(h.canvas.style.cursor, 'pointer', name)
      h.canvasTarget.emit('pointerdown', { pointerId: 1, button: 0, clientX: 25, clientY: 35 })

      const release = trigger(h)
      assert.deepEqual(events.map(e => e.type), ['ReleaseOut', 'HoverOut'], name)
      for (const evt of events) {
        assert.equal(evt.rawEvent, undefined, `${name}: rawEvent should be undefined`)
        assert.equal(evt.pressState, undefined, `${name}: press should be cleared before dispatch`)
        assert.equal(evt.hoverState, undefined, `${name}: hover should be cleared before dispatch`)
        assert.equal(evt.statusState, undefined, `${name}: status should be cleared before dispatch`)
        assert.equal(evt.mouseX, undefined, `${name}: mouseX should be cleared before dispatch`)
        assert.equal(evt.mouseY, undefined, `${name}: mouseY should be cleared before dispatch`)
        assert.equal(evt.cursor, 'auto', `${name}: cursor should be reset before dispatch`)
      }
      release()
    } finally {
      h.cleanup()
    }
  }
})

test('PointerInput suppresses wheel, right-click, pointermove, pointerup, pointercancel, and cursor updates while blocked', async () => {
  const h = await createPointerHarness()
  const globalMoves = []
  const rightClicks = []
  const wheels = []
  const targetEvents = []

  const unsubMove = h.dispatcher.addEventListener('PointerGlobalMove', e => globalMoves.push(e))
  const unsubRight = h.dispatcher.addEventListener('MouseRightButtonClicked', e => rightClicks.push(e))
  const unsubWheel = h.dispatcher.addEventListener('MouseWheel', e => wheels.push(e))

  h.pointerInput.setMouseExpectedStyleType(h.targetA, 2 /* Pointer */)
  for (const type of ['PointerHoverIn', 'PointerPress', 'PointerReleaseIn', 'PointerReleaseOut', 'PointerWheel']) {
    h.targetA.addEventListener(type, () => targetEvents.push(type), null)
  }

  try {
    h.pointerInput.enable()
    // Seed mouse coordinates while unblocked, then reset cursor manually to detect unwanted updates.
    h.canvasTarget.emit('pointermove', { pointerId: 1, button: 0, clientX: 10, clientY: 20 })
    h.canvas.style.cursor = 'auto'
    globalMoves.length = 0
    targetEvents.length = 0

    const release = h.inputGate.pushPointerBlocker()
    targetEvents.length = 0 // ignore HoverOut from blocking transition

    h.canvasTarget.emit('pointerdown', { pointerId: 1, button: 0, clientX: 10, clientY: 20 })
    h.canvasTarget.emit('pointerdown', { pointerId: 2, button: 2, clientX: 10, clientY: 20 })
    h.canvasTarget.emit('wheel', { deltaX: 0, deltaY: -100, clientX: 10, clientY: 20 })
    h.canvasTarget.emit('pointermove', { pointerId: 1, button: 0, clientX: 15, clientY: 25 })
    h.canvasTarget.emit('pointerup', { pointerId: 1, button: 0, clientX: 15, clientY: 25 })
    h.canvasTarget.emit('pointercancel', { pointerId: 1, button: 0, clientX: 15, clientY: 25 })
    h.runCursorTick(2)

    assert.equal(globalMoves.length, 0)
    assert.equal(rightClicks.length, 0)
    assert.equal(wheels.length, 0)
    assert.deepEqual(targetEvents, [])
    assert.equal(h.canvas.style.cursor, 'auto')

    release()

    h.canvasTarget.emit('pointermove', { pointerId: 1, button: 0, clientX: 15, clientY: 25 })
    h.canvasTarget.emit('pointerdown', { pointerId: 2, button: 2, clientX: 15, clientY: 25 })
    h.canvasTarget.emit('wheel', { deltaX: 0, deltaY: -100, clientX: 15, clientY: 25 })
    h.runCursorTick(2)

    assert.equal(globalMoves.length, 1)
    assert.equal(rightClicks.length, 1)
    assert.equal(wheels.length, 1)
    assert.deepEqual(targetEvents, ['PointerHoverIn', 'PointerWheel'])
    assert.equal(h.canvas.style.cursor, 'pointer')
  } finally {
    unsubMove()
    unsubRight()
    unsubWheel()
    h.cleanup()
  }
})

test('PointerInput enable()/disable() lifecycle is idempotent and cleanly removes all listeners and ticks', async () => {
  const h = await createPointerHarness()
  const releaseOuts = []
  h.targetA.addEventListener('PointerReleaseOut', e => releaseOuts.push(e.data), null)

  try {
    h.pointerInput.enable()
    h.pointerInput.enable()

    assert.equal(h.tickStarts.length, 1)
    assert.equal(h.tickStops.length, 0)
    assert.equal(h.canvasTarget.getTotalListenerCount(), 8)
    assert.equal(h.winTarget.getTotalListenerCount(), 3)

    h.canvasTarget.emit('pointerdown', { pointerId: 9, button: 0, clientX: 5, clientY: 5 })
    assert.equal(h.pointerInput.getPointerPressObject(9), h.targetA)

    h.pointerInput.disable()
    h.pointerInput.disable()

    assert.equal(releaseOuts.length, 1)
    assert.equal(h.canvasTarget.getTotalListenerCount(), 0)
    assert.equal(h.winTarget.getTotalListenerCount(), 0)
    assert.equal(h.tickStops.length, 1)
    assert.equal(h.tickStops[0].callback, h.tickStarts[0].callback)
    assert.equal(h.tickStops[0].thisObject, h.tickStarts[0].thisObject)
    assert.equal(h.canvas.style.cursor, 'auto')

    // Re-enabling after disable works cleanly.
    h.pointerInput.enable()
    assert.equal(h.tickStarts.length, 2)
    assert.equal(h.canvasTarget.getTotalListenerCount(), 8)
    assert.equal(h.winTarget.getTotalListenerCount(), 3)

    // InputGate / GameHidden notifications after disable do not double-trigger old teardown.
    h.pointerInput.disable()
    h.dispatcher.dispatch('GameHidden')
    const release = h.inputGate.pushPointerBlocker()
    release()
    assert.equal(releaseOuts.length, 1)

    // resetForTest clears MouseExpectedStyleArray
    h.pointerInput.setMouseExpectedStyleType(h.targetA, 2 /* Pointer */)
    assert.equal(h.pointerInput.getMouseExpectedStyleType(h.targetA), 2)
    h.pointerInput.resetForTest()
    assert.equal(h.pointerInput.getMouseExpectedStyleType(h.targetA), undefined)
  } finally {
    h.cleanup()
  }
})

test('PointerInput.enable() remains retryable when adapter lookup throws', async () => {
  const h = await createPointerHarness()
  const presses = []
  let attempts = 0

  h.pointerInput.setRuntimeAdapterForTest({
    getStage: () => h.stage,
    getWebPlayer: () => {
      ++attempts
      if (attempts === 1) {
        throw new Error('webPlayer not ready')
      }
      return {
        canvas: h.canvas,
        webTouchHandler: {
          getLocation: e => ({ x: e.clientX ?? 10, y: e.clientY ?? 20 }),
        },
      }
    },
    getWindow: () => h.win,
    isPc: () => true,
    hitTestTarget: () => h.targetA,
    startTick: (callback, thisObject) => {
      h.tickStarts.push({ callback, thisObject })
    },
    stopTick: (callback, thisObject) => {
      h.tickStops.push({ callback, thisObject })
    },
  })
  h.targetA.addEventListener('PointerPress', e => presses.push(e.data), null)

  try {
    assert.throws(() => h.pointerInput.enable(), /webPlayer not ready/)
    assert.equal(h.canvasTarget.getTotalListenerCount(), 0)
    assert.equal(h.winTarget.getTotalListenerCount(), 0)
    assert.equal(h.tickStarts.length, 0)

    h.pointerInput.enable()
    assert.equal(h.canvasTarget.getTotalListenerCount(), 8)
    assert.equal(h.winTarget.getTotalListenerCount(), 3)
    assert.equal(h.tickStarts.length, 1)

    h.canvasTarget.emit('pointerdown', { pointerId: 1, button: 0, clientX: 15, clientY: 25 })
    assert.equal(presses.length, 1)
    assert.equal(presses[0].stageX, 15)
    assert.equal(presses[0].stageY, 25)
  } finally {
    h.cleanup()
  }
})

test('PointerInput.disable() resets cursor before callbacks and preserves re-entrant enable()', async () => {
  const h = await createPointerHarness()
  const presses = []
  let cursorDuringReleaseOut
  let didReEnable = false

  h.pointerInput.setMouseExpectedStyleType(h.targetA, 2 /* Pointer */)
  h.targetA.addEventListener('PointerPress', e => presses.push(e.data), null)
  h.targetA.addEventListener('PointerReleaseOut', () => {
    cursorDuringReleaseOut = h.canvas.style.cursor
    if (!didReEnable) {
      didReEnable = true
      h.pointerInput.enable()
    }
  }, null)

  try {
    h.pointerInput.enable()
    h.canvasTarget.emit('pointermove', { pointerId: 1, button: 0, clientX: 20, clientY: 30 })
    h.runCursorTick(2)
    assert.equal(h.canvas.style.cursor, 'pointer')

    h.canvasTarget.emit('pointerdown', { pointerId: 1, button: 0, clientX: 20, clientY: 30 })
    assert.equal(presses.length, 1)

    h.pointerInput.disable()

    assert.equal(didReEnable, true)
    assert.equal(cursorDuringReleaseOut, 'auto')
    assert.equal(h.canvasTarget.getTotalListenerCount(), 8)
    assert.equal(h.winTarget.getTotalListenerCount(), 3)
    assert.equal(h.tickStarts.length, 2)
    assert.equal(h.tickStops.length, 1)

    // Verify internal handles (_stage, _webTouchHandler, _canvas) remain intact after re-entrant enable().
    h.canvasTarget.emit('pointerdown', { pointerId: 2, button: 0, clientX: 40, clientY: 50 })
    assert.equal(presses.length, 2)
    assert.equal(presses[1].stageX, 40)
    assert.equal(presses[1].stageY, 50)
  } finally {
    h.cleanup()
  }
})

test('PointerInput captures valid presses, preserves capture across pointerleave, and releases before callbacks on all end paths', async () => {
  const h = await createPointerHarness({ capture: true })
  const log = []
  const record = name => e => {
    log.push({
      event: name,
      pointerId: e.data.pointerId,
      isCaptured: h.captureTracker.activeCaptures.has(e.data.pointerId),
    })
  }

  h.targetA.addEventListener('PointerPress', record('Press'), null)
  h.targetA.addEventListener('PointerReleaseIn', record('ReleaseIn'), null)
  h.targetA.addEventListener('PointerTap', record('Tap'), null)
  h.targetA.addEventListener('PointerReleaseOut', record('ReleaseOut'), null)

  try {
    h.pointerInput.enable()

    // Right-click, blocked InputGate, and null hitTarget must not capture.
    h.canvasTarget.emit('pointerdown', { pointerId: 10, button: 2, clientX: 1, clientY: 2 })
    const releaseBlocker = h.inputGate.pushPointerBlocker()
    h.canvasTarget.emit('pointerdown', { pointerId: 11, button: 0, clientX: 1, clientY: 2 })
    releaseBlocker()
    h.setHitTarget(undefined)
    h.canvasTarget.emit('pointerdown', { pointerId: 12, button: 0, clientX: 1, clientY: 2 })
    assert.deepEqual(h.captureTracker.calls, [])
    assert.equal(h.captureTracker.activeCaptures.size, 0)

    // Valid press captures before Press callback; pointerleave keeps capture; pointerup releases before ReleaseIn/Tap.
    h.setHitTarget(h.targetA)
    h.canvasTarget.emit('pointerdown', { pointerId: 1, button: 0, clientX: 10, clientY: 20 })
    assert.equal(h.captureTracker.activeCaptures.has(1), true)
    assert.deepEqual(log, [{ event: 'Press', pointerId: 1, isCaptured: true }])

    h.canvasTarget.emit('pointerleave', { pointerId: 1, button: 0, clientX: 10, clientY: 20 })
    assert.equal(h.captureTracker.activeCaptures.has(1), true)

    h.canvasTarget.emit('pointerup', { pointerId: 1, button: 0, clientX: 10, clientY: 20 })
    h.winTarget.emit('pointerup', { pointerId: 1, button: 0, target: h.canvas, clientX: 10, clientY: 20 })
    assert.equal(h.captureTracker.activeCaptures.size, 0)
    assert.deepEqual(log.slice(1), [
      { event: 'ReleaseIn', pointerId: 1, isCaptured: false },
      { event: 'Tap', pointerId: 1, isCaptured: false },
    ])
    assert.deepEqual(
      h.captureTracker.calls.filter(c => c.method !== 'has'),
      [
        { method: 'set', pointerId: 1 },
        { method: 'release', pointerId: 1 },
      ],
    )

    // pointercancel releases before ReleaseOut.
    log.length = 0
    h.captureTracker.calls.length = 0
    h.canvasTarget.emit('pointerdown', { pointerId: 2, button: 0, clientX: 10, clientY: 20 })
    h.canvasTarget.emit('pointercancel', { pointerId: 2, button: 0, clientX: 10, clientY: 20 })
    assert.equal(h.captureTracker.activeCaptures.size, 0)
    assert.deepEqual(log, [
      { event: 'Press', pointerId: 2, isCaptured: true },
      { event: 'ReleaseOut', pointerId: 2, isCaptured: false },
    ])
    assert.deepEqual(
      h.captureTracker.calls.filter(c => c.method !== 'has'),
      [
        { method: 'set', pointerId: 2 },
        { method: 'release', pointerId: 2 },
      ],
    )

    // Off-canvas window pointerup and pointercancel release once before ReleaseOut.
    log.length = 0
    h.captureTracker.calls.length = 0
    h.canvasTarget.emit('pointerdown', { pointerId: 3, button: 0, clientX: 10, clientY: 20 })
    h.winTarget.emit('pointerup', { pointerId: 3, button: 0, target: {}, clientX: 50, clientY: 60 })
    h.winTarget.emit('pointerup', { pointerId: 3, button: 0, target: {}, clientX: 50, clientY: 60 })
    assert.equal(h.captureTracker.activeCaptures.size, 0)
    assert.deepEqual(log, [
      { event: 'Press', pointerId: 3, isCaptured: true },
      { event: 'ReleaseOut', pointerId: 3, isCaptured: false },
    ])
    assert.deepEqual(
      h.captureTracker.calls.filter(c => c.method !== 'has'),
      [
        { method: 'set', pointerId: 3 },
        { method: 'release', pointerId: 3 },
      ],
    )

    log.length = 0
    h.captureTracker.calls.length = 0
    h.canvasTarget.emit('pointerdown', { pointerId: 4, button: 0, clientX: 10, clientY: 20 })
    h.winTarget.emit('pointercancel', { pointerId: 4, button: 0, target: {} })
    h.winTarget.emit('pointercancel', { pointerId: 4, button: 0, target: {} })
    assert.equal(h.captureTracker.activeCaptures.size, 0)
    assert.deepEqual(log, [
      { event: 'Press', pointerId: 4, isCaptured: true },
      { event: 'ReleaseOut', pointerId: 4, isCaptured: false },
    ])
    assert.deepEqual(
      h.captureTracker.calls.filter(c => c.method !== 'has'),
      [
        { method: 'set', pointerId: 4 },
        { method: 'release', pointerId: 4 },
      ],
    )

    // Stale captured pointer replaced by pointerdown hitting undefined releases prior capture.
    log.length = 0
    h.captureTracker.calls.length = 0
    h.canvasTarget.emit('pointerdown', { pointerId: 5, button: 0, clientX: 10, clientY: 20 })
    assert.equal(h.captureTracker.activeCaptures.has(5), true)
    h.setHitTarget(undefined)
    h.canvasTarget.emit('pointerdown', { pointerId: 5, button: 0, clientX: 10, clientY: 20 })
    assert.equal(h.captureTracker.activeCaptures.size, 0)
    assert.deepEqual(log, [
      { event: 'Press', pointerId: 5, isCaptured: true },
      { event: 'ReleaseOut', pointerId: 5, isCaptured: false },
    ])
    assert.deepEqual(
      h.captureTracker.calls.filter(c => c.method !== 'has'),
      [
        { method: 'set', pointerId: 5 },
        { method: 'release', pointerId: 5 },
      ],
    )
  } finally {
    h.cleanup()
  }
})

test('PointerInput tracks and releases multi-touch pointer captures independently', async () => {
  const h = await createPointerHarness({ capture: true })
  try {
    h.pointerInput.enable()

    h.canvasTarget.emit('pointerdown', { pointerId: 1, button: 0, clientX: 10, clientY: 20 })
    h.canvasTarget.emit('pointerdown', { pointerId: 2, button: 0, clientX: 30, clientY: 40 })
    assert.deepEqual([...h.captureTracker.activeCaptures].sort(), [1, 2])

    h.canvasTarget.emit('pointerup', { pointerId: 1, button: 0, clientX: 10, clientY: 20 })
    assert.deepEqual([...h.captureTracker.activeCaptures], [2])
    assert.equal(h.pointerInput.getPointerPressObject(1), undefined)
    assert.equal(h.pointerInput.getPointerPressObject(2), h.targetA)

    h.canvasTarget.emit('pointercancel', { pointerId: 2, button: 0, clientX: 30, clientY: 40 })
    assert.equal(h.captureTracker.activeCaptures.size, 0)
    assert.deepEqual(
      h.captureTracker.calls.filter(c => c.method !== 'has'),
      [
        { method: 'set', pointerId: 1 },
        { method: 'set', pointerId: 2 },
        { method: 'release', pointerId: 1 },
        { method: 'release', pointerId: 2 },
      ],
    )
  } finally {
    h.cleanup()
  }
})

test('PointerInput atomically releases all captured pointers before callbacks on block, blur, GameHidden, and disable (with re-entrant enable)', async () => {
  const triggers = [
    { name: 'pushPointerBlocker', trigger: h => h.inputGate.pushPointerBlocker() },
    { name: 'pushModalBlocker', trigger: h => h.inputGate.pushModalBlocker() },
    { name: 'window.blur', trigger: h => { h.winTarget.emit('blur', {}); return () => {} } },
    { name: 'GameHidden', trigger: h => { h.dispatcher.dispatch('GameHidden'); return () => {} } },
    { name: 'disable', trigger: h => { h.pointerInput.disable(); return () => {} } },
  ]

  for (const { name, trigger } of triggers) {
    const h = await createPointerHarness({ capture: true })
    const releaseStates = []
    let didReEnable = false

    h.targetA.addEventListener('PointerReleaseOut', e => {
      releaseStates.push({
        pointerId: e.data.pointerId,
        activeCount: h.captureTracker.activeCaptures.size,
      })
      if (name === 'disable' && !didReEnable) {
        didReEnable = true
        h.pointerInput.enable()
      }
    }, null)

    try {
      h.pointerInput.enable()
      h.canvasTarget.emit('pointerdown', { pointerId: 1, button: 0, clientX: 10, clientY: 20 })
      h.canvasTarget.emit('pointerdown', { pointerId: 2, button: 0, clientX: 30, clientY: 40 })
      assert.deepEqual([...h.captureTracker.activeCaptures].sort(), [1, 2], name)

      const release = trigger(h)
      assert.equal(h.captureTracker.activeCaptures.size, 0, name)
      assert.deepEqual(releaseStates, [
        { pointerId: 1, activeCount: 0 },
        { pointerId: 2, activeCount: 0 },
      ], name)
      assert.deepEqual(
        h.captureTracker.calls.filter(c => c.method === 'release').map(c => c.pointerId).sort(),
        [1, 2],
        name,
      )
      if (name === 'disable') {
        assert.equal(didReEnable, true)
        assert.equal(h.canvasTarget.getTotalListenerCount(), 8)
      }
      release()
    } finally {
      h.cleanup()
    }
  }
})

test('PointerInput handles missing pointer-capture APIs and thrown capture errors gracefully', async () => {
  // 1. No setPointerCapture / releasePointerCapture at all.
  {
    const h = await createPointerHarness()
    const events = []
    for (const type of ['PointerPress', 'PointerReleaseIn', 'PointerTap']) {
      h.targetA.addEventListener(type, () => events.push(type), null)
    }
    try {
      h.pointerInput.enable()
      h.canvasTarget.emit('pointerdown', { pointerId: 1, button: 0, clientX: 10, clientY: 20 })
      h.canvasTarget.emit('pointerup', { pointerId: 1, button: 0, clientX: 10, clientY: 20 })
      assert.deepEqual(events, ['PointerPress', 'PointerReleaseIn', 'PointerTap'])
    } finally {
      h.cleanup()
    }
  }

  // 2. setPointerCapture + releasePointerCapture without hasPointerCapture.
  {
    const h = await createPointerHarness({ capture: { hasCheck: false } })
    try {
      h.pointerInput.enable()
      h.canvasTarget.emit('pointerdown', { pointerId: 7, button: 0, clientX: 10, clientY: 20 })
      h.canvasTarget.emit('pointerup', { pointerId: 7, button: 0, clientX: 10, clientY: 20 })
      h.canvasTarget.emit('pointerup', { pointerId: 7, button: 0, clientX: 10, clientY: 20 })
      h.canvasTarget.emit('pointercancel', { pointerId: 99, button: 0, clientX: 10, clientY: 20 })
      assert.deepEqual(h.captureTracker.calls, [
        { method: 'set', pointerId: 7 },
        { method: 'release', pointerId: 7 },
      ])
    } finally {
      h.cleanup()
    }
  }

  // 3. hasPointerCapture returns false (browser already implicitly released).
  {
    const h = await createPointerHarness({ capture: { onHas: () => false } })
    const events = []
    h.targetA.addEventListener('PointerReleaseIn', () => events.push('ReleaseIn'), null)
    h.targetA.addEventListener('PointerTap', () => events.push('Tap'), null)
    try {
      h.pointerInput.enable()
      h.canvasTarget.emit('pointerdown', { pointerId: 8, button: 0, clientX: 10, clientY: 20 })
      h.canvasTarget.emit('pointerup', { pointerId: 8, button: 0, clientX: 10, clientY: 20 })
      assert.deepEqual(events, ['ReleaseIn', 'Tap'])
      assert.deepEqual(h.captureTracker.calls.filter(c => c.method === 'release'), [])
    } finally {
      h.cleanup()
    }
  }

  // 4. setPointerCapture throws -> press still dispatches and pointerup does not call releasePointerCapture.
  {
    const h = await createPointerHarness({
      capture: {
        onSet: () => { throw new Error('capture rejected') },
      },
    })
    const events = []
    for (const type of ['PointerPress', 'PointerReleaseIn', 'PointerTap']) {
      h.targetA.addEventListener(type, () => events.push(type), null)
    }
    try {
      h.pointerInput.enable()
      h.canvasTarget.emit('pointerdown', { pointerId: 9, button: 0, clientX: 10, clientY: 20 })
      h.canvasTarget.emit('pointerup', { pointerId: 9, button: 0, clientX: 10, clientY: 20 })
      assert.deepEqual(events, ['PointerPress', 'PointerReleaseIn', 'PointerTap'])
      assert.deepEqual(h.captureTracker.calls.filter(c => c.method === 'release'), [])
    } finally {
      h.cleanup()
    }
  }

  // 5. releasePointerCapture and hasPointerCapture throw -> events still dispatch and disable() does not retry.
  {
    for (const failingMethod of ['release', 'has']) {
      const h = await createPointerHarness({
        capture: {
          onRelease: failingMethod === 'release' ? () => { throw new Error('release failed') } : undefined,
          onHas: failingMethod === 'has' ? () => { throw new Error('has failed') } : undefined,
        },
      })
      const events = []
      for (const type of ['PointerPress', 'PointerReleaseIn', 'PointerTap']) {
        h.targetA.addEventListener(type, () => events.push(type), null)
      }
      try {
        h.pointerInput.enable()
        h.canvasTarget.emit('pointerdown', { pointerId: 10, button: 0, clientX: 10, clientY: 20 })
        h.canvasTarget.emit('pointerup', { pointerId: 10, button: 0, clientX: 10, clientY: 20 })
        assert.deepEqual(events, ['PointerPress', 'PointerReleaseIn', 'PointerTap'], failingMethod)
        const countAfterUp = h.captureTracker.calls.length
        h.pointerInput.disable()
        assert.equal(h.captureTracker.calls.length, countAfterUp, failingMethod)
      } finally {
        h.cleanup()
      }
    }
  }
})

test('PointerInput addMousePositionClearedListener fires once when tracked mouse position clears across all exit paths', async () => {
  // 1. pointerleave fires when PC mouse was tracked (and state is already cleared inside callback)
  {
    const h = await createPointerHarness({ isPc: true })
    const snapshots = []
    const unsub = h.pointerInput.addMousePositionClearedListener(() => {
      snapshots.push({
        mouseX: h.pointerInput.getMouseX(),
        mouseY: h.pointerInput.getMouseY(),
        cursor: h.canvas.style.cursor,
      })
    })

    try {
      h.pointerInput.enable()

      // Initial pointerleave without tracked mouse position does not fire
      h.canvasTarget.emit('pointerleave', { pointerId: 1, button: 0, clientX: 10, clientY: 20 })
      assert.equal(snapshots.length, 0)

      // Move -> leave fires once with cleared state
      h.canvasTarget.emit('pointermove', { pointerId: 1, button: 0, clientX: 30, clientY: 40 })
      h.canvasTarget.emit('pointerleave', { pointerId: 1, button: 0, clientX: 30, clientY: 40 })
      assert.deepEqual(snapshots, [{ mouseX: undefined, mouseY: undefined, cursor: 'auto' }])

      // Repeated pointerleave does not re-fire
      h.canvasTarget.emit('pointerleave', { pointerId: 1, button: 0, clientX: 30, clientY: 40 })
      assert.equal(snapshots.length, 1)
    } finally {
      unsub()
      h.cleanup()
    }
  }

  // 2. Non-PC never records mouse position so pointerleave / cancel do not fire cleared listener
  {
    const h = await createPointerHarness({ isPc: false })
    let calls = 0
    const unsub = h.pointerInput.addMousePositionClearedListener(() => { ++calls })

    try {
      h.pointerInput.enable()
      h.canvasTarget.emit('pointermove', { pointerId: 1, button: 0, clientX: 30, clientY: 40 })
      h.canvasTarget.emit('pointerleave', { pointerId: 1, button: 0, clientX: 30, clientY: 40 })
      h.winTarget.emit('blur', {})
      assert.equal(calls, 0)
    } finally {
      unsub()
      h.cleanup()
    }
  }

  // 3. window.blur, GameHidden, InputGate blockers, and disable fire once when tracked and not again when already cleared
  const triggers = [
    { name: 'window.blur', trigger: h => { h.winTarget.emit('blur', {}); return () => {} } },
    { name: 'GameHidden', trigger: h => { h.dispatcher.dispatch('GameHidden'); return () => {} } },
    { name: 'pushPointerBlocker', trigger: h => h.inputGate.pushPointerBlocker() },
    { name: 'pushModalBlocker', trigger: h => h.inputGate.pushModalBlocker() },
    { name: 'disable', trigger: h => { h.pointerInput.disable(); return () => {} } },
  ]
  for (const { name, trigger } of triggers) {
    const h = await createPointerHarness({ isPc: true })
    let calls = 0
    const unsub = h.pointerInput.addMousePositionClearedListener(() => { ++calls })

    try {
      h.pointerInput.enable()
      h.canvasTarget.emit('pointermove', { pointerId: 1, button: 0, clientX: 25, clientY: 35 })
      const release = trigger(h)
      assert.equal(calls, 1, name)
      h.pointerInput.cancelAllActivePointers()
      assert.equal(calls, 1, `${name}: duplicate clear must not re-fire`)
      release()
    } finally {
      unsub()
      h.cleanup()
    }
  }

  // 4. Re-entrant and idempotent unsubscribe; resetForTest clears listeners without firing stale callbacks
  {
    const h = await createPointerHarness({ isPc: true })
    let aCalls = 0
    let bCalls = 0
    let unsubB = () => {}
    const unsubA = h.pointerInput.addMousePositionClearedListener(() => {
      ++aCalls
      unsubB()
    })
    unsubB = h.pointerInput.addMousePositionClearedListener(() => {
      ++bCalls
    })

    try {
      h.pointerInput.enable()
      h.canvasTarget.emit('pointermove', { pointerId: 1, button: 0, clientX: 12, clientY: 34 })
      h.canvasTarget.emit('pointerleave', { pointerId: 1, button: 0, clientX: 12, clientY: 34 })
      assert.equal(aCalls, 1)
      assert.equal(bCalls, 0)

      unsubA()
      unsubA()
      h.canvasTarget.emit('pointermove', { pointerId: 1, button: 0, clientX: 12, clientY: 34 })
      h.canvasTarget.emit('pointerleave', { pointerId: 1, button: 0, clientX: 12, clientY: 34 })
      assert.equal(aCalls, 1)

      let staleCalls = 0
      h.pointerInput.addMousePositionClearedListener(() => { ++staleCalls })
      h.canvasTarget.emit('pointermove', { pointerId: 1, button: 0, clientX: 12, clientY: 34 })
      h.pointerInput.resetForTest()
      assert.equal(staleCalls, 0)
      h.pointerInput.setRuntimeAdapterForTest({
        getStage: () => h.stage,
        getWebPlayer: () => ({
          canvas: h.canvas,
          webTouchHandler: { getLocation: e => ({ x: e.clientX ?? 10, y: e.clientY ?? 20 }) },
        }),
        getWindow: () => h.win,
        isPc: () => true,
        hitTestTarget: () => h.targetA,
        startTick: () => {},
        stopTick: () => {},
      })
      h.pointerInput.enable()
      h.canvasTarget.emit('pointermove', { pointerId: 1, button: 0, clientX: 12, clientY: 34 })
      h.canvasTarget.emit('pointerleave', { pointerId: 1, button: 0, clientX: 12, clientY: 34 })
      assert.equal(staleCalls, 0)
    } finally {
      h.cleanup()
    }
  }
})

test('PointerInput registers non-passive wheel listener and prevents default only for unblocked cancelable ctrl+wheel pinch gestures', async () => {
  const h = await createPointerHarness()
  const wheels = []
  const pointerWheels = []
  const unsubWheel = h.dispatcher.addEventListener('MouseWheel', e => wheels.push(e))
  h.targetA.addEventListener('PointerWheel', e => pointerWheels.push(e.data), null)

  try {
    h.pointerInput.enable()

    // Wheel listener must be registered with { passive: false }
    const wheelAdd = h.canvasTarget.addRecords.find(r => r.type === 'wheel')
    assert.ok(wheelAdd, 'Expected wheel listener to be registered')
    assert.deepEqual({ ...wheelAdd.options }, { passive: false })

    // 1. Unblocked + ctrlKey + cancelable + deltaY != 0 -> prevents default AND dispatches wheel events
    let prevented = 0
    h.canvasTarget.emit('wheel', {
      ctrlKey: true,
      cancelable: true,
      deltaX: 0,
      deltaY: 50,
      clientX: 10,
      clientY: 20,
      preventDefault() { ++prevented },
    })
    assert.equal(prevented, 1)
    assert.equal(wheels.length, 1)
    assert.equal(pointerWheels.length, 1)

    // 2. Unblocked + ctrlKey + cancelable + deltaX + deltaY === 0 -> still prevents default without dispatching wheel
    h.canvasTarget.emit('wheel', {
      ctrlKey: true,
      cancelable: true,
      deltaX: 0,
      deltaY: 0,
      clientX: 10,
      clientY: 20,
      preventDefault() { ++prevented },
    })
    assert.equal(prevented, 2)
    assert.equal(wheels.length, 1)
    assert.equal(pointerWheels.length, 1)

    // 3. Unblocked + ctrlKey + cancelable: false -> does NOT call preventDefault
    h.canvasTarget.emit('wheel', {
      ctrlKey: true,
      cancelable: false,
      deltaX: 0,
      deltaY: 50,
      clientX: 10,
      clientY: 20,
      preventDefault() { ++prevented },
    })
    assert.equal(prevented, 2)
    assert.equal(wheels.length, 2)
    assert.equal(pointerWheels.length, 2)

    // 4. Unblocked + ctrlKey: false + cancelable: true -> does NOT call preventDefault, dispatches wheel events
    h.canvasTarget.emit('wheel', {
      ctrlKey: false,
      cancelable: true,
      deltaX: 0,
      deltaY: -50,
      clientX: 10,
      clientY: 20,
      preventDefault() { ++prevented },
    })
    assert.equal(prevented, 2)
    assert.equal(wheels.length, 3)
    assert.equal(pointerWheels.length, 3)

    // 4b. Unblocked + metaKey: true + ctrlKey: false + cancelable: true -> does NOT call preventDefault, dispatches wheel events
    h.canvasTarget.emit('wheel', {
      ctrlKey: false,
      metaKey: true,
      cancelable: true,
      deltaX: 0,
      deltaY: -50,
      clientX: 10,
      clientY: 20,
      preventDefault() { ++prevented },
    })
    assert.equal(prevented, 2)
    assert.equal(wheels.length, 4)
    assert.equal(pointerWheels.length, 4)

    // 4c. Unblocked + ctrlKey: true + cancelable: true + horizontal deltaX != 0, deltaY === 0 -> prevents default AND dispatches wheel events
    h.canvasTarget.emit('wheel', {
      ctrlKey: true,
      cancelable: true,
      deltaX: 30,
      deltaY: 0,
      clientX: 10,
      clientY: 20,
      preventDefault() { ++prevented },
    })
    assert.equal(prevented, 3)
    assert.equal(wheels.length, 5)
    assert.equal(pointerWheels.length, 5)

    // 5. InputGate blocked + ctrlKey: true + cancelable: true -> returns early without preventDefault or wheel events
    const release = h.inputGate.pushPointerBlocker()
    h.canvasTarget.emit('wheel', {
      ctrlKey: true,
      cancelable: true,
      deltaX: 0,
      deltaY: 50,
      clientX: 10,
      clientY: 20,
      preventDefault() { ++prevented },
    })
    release()
    assert.equal(prevented, 3)
    assert.equal(wheels.length, 5)
    assert.equal(pointerWheels.length, 5)

    // 6. disable() removes exact wheel listener with capture flag false
    h.pointerInput.disable()
    const wheelRemove = h.canvasTarget.removeRecords.find(r => r.type === 'wheel')
    assert.ok(wheelRemove, 'Expected wheel listener to be removed on disable')
    assert.equal(wheelRemove.fn, wheelAdd.fn)
    assert.equal(wheelRemove.options, false)
  } finally {
    unsubWheel()
    h.cleanup()
  }
})
