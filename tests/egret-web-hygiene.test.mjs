import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadBoardInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

function createMockCanvas({ width = 0, height = 0, rect = { width: 960, height: 540, top: 0, left: 0 } } = {}) {
  const listeners = []
  const widthWrites = []
  const heightWrites = []
  let currentWidth = width
  let currentHeight = height
  const context = {
    backingStorePixelRatio: 1,
    clearRect() {},
    save() {},
    restore() {},
    setTransform() {},
    translate() {},
    scale() {},
    rotate() {},
    measureText: text => ({ width: String(text).length * 8 }),
  }
  const canvas = {
    style: {},
    userTyping: false,
    listeners,
    widthWrites,
    heightWrites,
    addEventListener(type, listener, options) {
      listeners.push({ type, listener, options })
    },
    removeEventListener(type, listener) {
      const idx = listeners.findIndex(item => item.type === type && item.listener === listener)
      if (idx >= 0) listeners.splice(idx, 1)
    },
    getBoundingClientRect: () => ({ ...rect }),
    getContext: () => context,
  }
  Object.defineProperty(canvas, 'width', {
    get: () => currentWidth,
    set: value => {
      widthWrites.push(value)
      currentWidth = value
    },
    enumerable: true,
    configurable: true,
  })
  Object.defineProperty(canvas, 'height', {
    get: () => currentHeight,
    set: value => {
      heightWrites.push(value)
      currentHeight = value
    },
    enumerable: true,
    configurable: true,
  })
  return canvas
}

function createMockContainer({
  attrs = {},
  inlinePosition = '',
  computedPosition = 'static',
  rect = { width: 960, height: 540, top: 0, left: 0 },
} = {}) {
  const children = []
  return {
    style: inlinePosition ? { position: inlinePosition } : {},
    children,
    _computedPosition: computedPosition,
    _rect: rect,
    getAttribute(name) {
      return name in attrs ? attrs[name] : null
    },
    appendChild(child) {
      children.push(child)
    },
    getBoundingClientRect() {
      return { ...this._rect }
    },
  }
}

function createDomEnv({
  userAgent = 'Mozilla/5.0',
  devicePixelRatio = 1,
  containers = [],
  withResizeObserver = true,
  withRaf = true,
  withMatchMedia = true,
  legacyMatchMedia = false,
  documentWriteSpy,
  initialBrowser,
} = {}) {
  const windowListeners = []
  const documentListeners = []
  const createdElements = []
  const createdCanvases = []
  const rafQueue = new Map()
  const timeoutQueue = new Map()
  const cancelledRafIds = []
  const cancelledTimeoutIds = []
  const resizeObservers = []
  const mediaQueries = []
  let nextRafId = 1
  let nextTimeoutId = 1

  const windowObj = {
    URL,
    Number,
    devicePixelRatio,
    pageXOffset: 0,
    pageYOffset: 0,
    browser: initialBrowser,
    addEventListener(type, listener, options) {
      windowListeners.push({ type, listener, options })
    },
    removeEventListener(type, listener) {
      const idx = windowListeners.findIndex(item => item.type === type && item.listener === listener)
      if (idx >= 0) windowListeners.splice(idx, 1)
    },
    getComputedStyle(el) {
      return { position: el?._computedPosition ?? 'static' }
    },
    setTimeout(cb, delay) {
      const id = nextTimeoutId++
      timeoutQueue.set(id, { cb, delay })
      return id
    },
    clearTimeout(id) {
      cancelledTimeoutIds.push(id)
      timeoutQueue.delete(id)
    },
  }

  if (withRaf) {
    windowObj.requestAnimationFrame = cb => {
      const id = nextRafId++
      rafQueue.set(id, cb)
      return id
    }
    windowObj.cancelAnimationFrame = id => {
      cancelledRafIds.push(id)
      rafQueue.delete(id)
    }
  }

  if (withResizeObserver) {
    class FakeResizeObserver {
      constructor(cb) {
        this.cb = cb
        this.observed = []
        this.disconnected = 0
        resizeObservers.push(this)
      }
      observe(target) {
        this.observed.push(target)
      }
      disconnect() {
        ++this.disconnected
      }
      trigger() {
        this.cb([])
      }
    }
    windowObj.ResizeObserver = FakeResizeObserver
  }

  if (withMatchMedia) {
    windowObj.matchMedia = query => {
      const listeners = []
      const removed = []
      const mql = {
        media: query,
        matches: true,
        listeners,
        removed,
        trigger() {
          for (const cb of [...listeners]) cb({ media: query, matches: false })
        },
      }
      if (legacyMatchMedia) {
        mql.addListener = cb => listeners.push(cb)
        mql.removeListener = cb => {
          removed.push(cb)
          const idx = listeners.indexOf(cb)
          if (idx >= 0) listeners.splice(idx, 1)
        }
      } else {
        mql.addEventListener = (type, cb) => {
          if (type === 'change') listeners.push(cb)
        }
        mql.removeEventListener = (type, cb) => {
          if (type === 'change') {
            removed.push(cb)
            const idx = listeners.indexOf(cb)
            if (idx >= 0) listeners.splice(idx, 1)
          }
        }
      }
      mediaQueries.push(mql)
      return mql
    }
  }

  const documentObj = {
    hidden: false,
    documentElement: { clientLeft: 0, clientTop: 0 },
    addEventListener(type, listener, options) {
      documentListeners.push({ type, listener, options })
    },
    removeEventListener(type, listener) {
      const idx = documentListeners.findIndex(item => item.type === type && item.listener === listener)
      if (idx >= 0) documentListeners.splice(idx, 1)
    },
    createElement(tag) {
      createdElements.push(tag)
      if (tag === 'canvas') {
        const canvas = createMockCanvas()
        createdCanvases.push(canvas)
        return canvas
      }
      if (tag === 'div') return { style: {}, appendChild() {}, id: '' }
      if (tag === 'textarea' || tag === 'input') {
        return { style: {}, setAttribute() {}, id: '', type: '', oninput: null }
      }
      if (tag === 'video' || tag === 'source') {
        return { setAttribute() {}, appendChild() {}, addEventListener() {} }
      }
      throw new Error(`Unexpected DOM element: ${tag}`)
    },
    querySelectorAll(selector) {
      return selector === '.egret-player' ? containers : []
    },
    write(content) {
      documentWriteSpy?.(content)
    },
  }

  const globals = {
    window: windowObj,
    document: documentObj,
    navigator: { userAgent, language: 'en-US' },
    setTimeout: windowObj.setTimeout,
    clearTimeout: windowObj.clearTimeout,
  }
  if (withRaf) {
    globals.requestAnimationFrame = windowObj.requestAnimationFrame
    globals.cancelAnimationFrame = windowObj.cancelAnimationFrame
  }
  if (withResizeObserver) {
    globals.ResizeObserver = windowObj.ResizeObserver
  }

  return {
    windowObj,
    documentObj,
    windowListeners,
    documentListeners,
    createdElements,
    createdCanvases,
    rafQueue,
    timeoutQueue,
    cancelledRafIds,
    cancelledTimeoutIds,
    resizeObservers,
    mediaQueries,
    globals,
    flushRaf() {
      const entries = [...rafQueue.entries()]
      rafQueue.clear()
      for (const [, cb] of entries) cb(16)
    },
    flushTimeouts() {
      const entries = [...timeoutQueue.entries()]
      timeoutQueue.clear()
      for (const [, entry] of entries) entry.cb()
    },
  }
}

async function loadWebModules(globals) {
  const load = await loadBoardInternalModules(globals)
  const [egret, sys, web] = await Promise.all([
    load(path.join(srcDir, 'egret', 'Egret.ts')),
    load(path.join(srcDir, 'egret', 'Sys.ts')),
    load(path.join(srcDir, 'egret', 'Web.ts')),
  ])
  return { egret, sys, web }
}

test('WebPlayer.attachCanvas preserves non-static positioning and only falls back to relative for static/empty', async () => {
  const env = createDomEnv()
  const { web } = await loadWebModules(env.globals)
  const player = new web.WebPlayer()

  for (const [inlinePosition, computedPosition, expectedPosition] of [
    ['', 'fixed', ''],
    ['fixed', 'fixed', 'fixed'],
    ['', 'absolute', ''],
    ['sticky', 'sticky', 'sticky'],
    ['relative', 'relative', 'relative'],
    ['', 'static', 'relative'],
    ['static', 'static', 'relative'],
    ['', '', 'relative'],
  ]) {
    const container = createMockContainer({ inlinePosition, computedPosition })
    const canvas = createMockCanvas()
    player.attachCanvas(container, canvas)
    assert.equal(container.style.overflow, 'hidden')
    assert.equal(container.style.position ?? '', expectedPosition)
    assert.equal(container.children[0], canvas)
  }

  // getComputedStyle throwing falls back cleanly to inline style
  env.windowObj.getComputedStyle = () => { throw new Error('style error') }
  const fallbackContainer = createMockContainer({ inlinePosition: '' })
  player.attachCanvas(fallbackContainer, createMockCanvas())
  assert.equal(fallbackContainer.style.position, 'relative')
})

test('WebPlayer.init skips WebLifeCycleHandler, initOrientation, and HTMLInput DOM injection; HTMLInput.$updateSize is null-safe', async () => {
  const container = createMockContainer({
    attrs: {
      'data-content-width': '960',
      'data-content-height': '540',
      'data-scale-mode': 'fixedWidth',
    },
    computedPosition: 'fixed',
  })
  const originalX5Handler = () => 'keep-me'
  const env = createDomEnv({
    userAgent: 'Mozilla/5.0 (Linux; Android 12) MQQBrowser/10.0',
    containers: [container],
    initialBrowser: {
      execWebFn: { postX5GamePlayerMessage: originalX5Handler },
    },
  })
  const { egret, web } = await loadWebModules(env.globals)
  try {
    web.runEgret({
      renderMode: 'canvas',
      audioType: 0,
      externalTicker: true,
      entryClass: egret.DisplayObjectContainer,
    })

    const forbiddenEvents = new Set(['focus', 'blur', 'pageshow', 'pagehide', 'visibilitychange', 'orientationchange'])
    assert.deepEqual(env.windowListeners.filter(l => forbiddenEvents.has(l.type)), [])
    assert.deepEqual(env.documentListeners.filter(l => forbiddenEvents.has(l.type)), [])
    assert.equal(env.windowObj.browser.execWebFn.postX5GamePlayerMessage, originalX5Handler)

    // No #StageDelegateDiv / #egretTextarea / #egretInput DOM created
    assert.equal(env.createdElements.includes('textarea'), false)
    assert.equal(env.createdElements.includes('input'), false)
    assert.equal(container.children.length, 1)
    assert.equal(container.children[0], env.createdCanvases[1])

    const player = container['egret-player']
    assert.equal(player.canvas.listeners.filter(l => l.type === 'click').length, 0)
    assert.equal(player.webInput.StageDelegateDiv, undefined)
    assert.equal(player.webInput.canvas, undefined)
    assert.doesNotThrow(() => player.webInput.$updateSize())
    // Even with canvas attached but without StageDelegateDiv, $updateSize must remain a no-op
    player.webInput.canvas = player.canvas
    assert.doesNotThrow(() => player.webInput.$updateSize())

    // Direct initOrientation call is a no-op
    const beforeListeners = env.windowListeners.length
    const beforeTimeouts = env.timeoutQueue.size
    player.initOrientation()
    assert.equal(env.windowListeners.length, beforeListeners)
    assert.equal(env.timeoutQueue.size, beforeTimeouts)
  } finally {
    web.WebMiscHelper.resetForTest()
  }
})

test('WebTouchHandler attaches zero touchmove listeners while preserving getLocation, updateScaleMode, and $updateMaxTouches', async () => {
  const env = createDomEnv()
  const { egret, web } = await loadWebModules(env.globals)
  const stage = new egret.Stage()
  stage.$maxTouches = 4
  const canvas = createMockCanvas({ rect: { width: 400, height: 200, top: 10, left: 20 } })
  const handler = new web.WebTouchHandler(stage, canvas)
  assert.equal(canvas.listeners.filter(l => l.type === 'touchmove').length, 0)

  handler.addTouchListener()
  assert.equal(canvas.listeners.filter(l => l.type === 'touchmove').length, 0)

  handler.updateScaleMode(2, 4, 0)
  let point = handler.getLocation({ pageX: 60, pageY: 50 })
  assert.deepEqual([point.x, point.y], [20, 10])

  handler.updateScaleMode(2, 2, 90)
  point = handler.getLocation({ pageX: 60, pageY: 50 })
  assert.deepEqual([point.x, point.y], [20, 180])

  handler.updateScaleMode(2, 2, -90)
  point = handler.getLocation({ pageX: 60, pageY: 50 })
  assert.deepEqual([point.x, point.y], [80, 20])

  assert.doesNotThrow(() => handler.$updateMaxTouches())
})

test('WebCapability.injectUIntFixOnIE9 is a no-op and never invokes document.write', async () => {
  const writes = []
  const env = createDomEnv({
    userAgent: 'Mozilla/5.0 (compatible; MSIE 9.0; Windows NT 6.1)',
    documentWriteSpy: content => writes.push(content),
  })
  const { web } = await loadWebModules(env.globals)
  web.WebCapability.detect()
  web.WebCapability.injectUIntFixOnIE9()
  assert.deepEqual(writes, [])
  assert.equal(env.windowObj.convertResponseBodyToText, undefined)
})

test('WebMiscHelper coalesces ResizeObserver/window.resize callbacks into rAF (or 16ms timeout) and updates dynamic DPR via matchMedia', async () => {
  // Case 1: ResizeObserver + rAF coalescing + no 300ms setTimeout + cleanup
  {
    const container = createMockContainer({
      attrs: { 'data-content-width': '960', 'data-content-height': '540', 'data-scale-mode': 'noScale' },
      rect: { width: 960, height: 540, top: 0, left: 0 },
    })
    const env = createDomEnv({ containers: [container], withResizeObserver: true, withRaf: true })
    const { egret, web } = await loadWebModules(env.globals)
    try {
      web.runEgret({
        renderMode: 'canvas',
        audioType: 0,
        externalTicker: true,
        entryClass: egret.DisplayObjectContainer,
        screenAdapter: {
          calculateStageSize: (_m, w, h) => ({ stageWidth: w, stageHeight: h, displayWidth: w, displayHeight: h }),
        },
      })
      const player = container['egret-player']
      let updateCalls = 0
      const origUpdate = player.updateScreenSize.bind(player)
      player.updateScreenSize = () => {
        ++updateCalls
        origUpdate()
      }

      assert.equal(env.resizeObservers.length, 1)
      assert.deepEqual(env.resizeObservers[0].observed, [container])
      assert.equal(env.windowListeners.filter(l => l.type === 'resize').length, 0)

      // Multiple ResizeObserver notifications coalesce into one rAF
      env.resizeObservers[0].trigger()
      env.resizeObservers[0].trigger()
      env.resizeObservers[0].trigger()
      assert.equal(env.rafQueue.size, 1)
      assert.equal(env.timeoutQueue.size, 0)
      assert.equal(updateCalls, 0)

      env.flushRaf()
      assert.equal(updateCalls, 1)

      // Cleanup cancels pending rAF and disconnects observer
      env.resizeObservers[0].trigger()
      assert.equal(env.rafQueue.size, 1)
      web.WebMiscHelper.stopScreenWatchers()
      assert.equal(env.resizeObservers[0].disconnected, 1)
      assert.equal(env.cancelledRafIds.length, 1)
      assert.equal(env.rafQueue.size, 0)
    } finally {
      web.WebMiscHelper.resetForTest()
    }
  }

  // Case 2: No ResizeObserver + no rAF -> window.resize fallback + 16ms timeout coalescing + cleanup
  {
    const container = createMockContainer({
      attrs: { 'data-content-width': '960', 'data-content-height': '540', 'data-scale-mode': 'noScale' },
    })
    const env = createDomEnv({ containers: [container], withResizeObserver: false, withRaf: false })
    const { egret, web } = await loadWebModules(env.globals)
    try {
      web.runEgret({
        renderMode: 'canvas',
        audioType: 0,
        externalTicker: true,
        entryClass: egret.DisplayObjectContainer,
      })
      const resizeListeners = env.windowListeners.filter(l => l.type === 'resize')
      assert.equal(resizeListeners.length, 1)

      resizeListeners[0].listener()
      resizeListeners[0].listener()
      assert.equal(env.timeoutQueue.size, 1)
      const [pending] = [...env.timeoutQueue.values()]
      assert.equal(pending.delay, 16)

      web.WebMiscHelper.stopScreenWatchers()
      assert.equal(env.windowListeners.filter(l => l.type === 'resize').length, 0)
      assert.equal(env.cancelledTimeoutIds.length, 1)
      assert.equal(env.timeoutQueue.size, 0)
    } finally {
      web.WebMiscHelper.resetForTest()
    }
  }

  // Case 3: Continuous matchMedia DPR transitions 1x -> 1.5x -> 2x -> 1x (plus legacy addListener/removeListener)
  for (const legacyMatchMedia of [false, true]) {
    const container = createMockContainer({
      attrs: { 'data-content-width': '960', 'data-content-height': '540', 'data-scale-mode': 'noScale' },
      rect: { width: 960, height: 540, top: 0, left: 0 },
    })
    const env = createDomEnv({
      containers: [container],
      devicePixelRatio: 1,
      withMatchMedia: true,
      legacyMatchMedia,
    })
    const { egret, sys, web } = await loadWebModules(env.globals)
    try {
      web.runEgret({
        renderMode: 'canvas',
        audioType: 0,
        externalTicker: true,
        entryClass: egret.DisplayObjectContainer,
        screenAdapter: {
          calculateStageSize: (_m, w, h) => ({ stageWidth: w, stageHeight: h, displayWidth: w, displayHeight: h }),
        },
      })
      // Switch renderMode to webgl so fractional DPR (1.5x) is not ceiled like canvas 2d mode
      egret.Capabilities.renderMode = 'webgl'
      const player = container['egret-player']
      assert.equal(sys.DisplayList.$canvasScaleFactor, 1)
      assert.equal(env.mediaQueries.length, 1)
      assert.equal(env.mediaQueries[0].media, '(resolution: 1dppx)')

      for (const nextDpr of [1.5, 2, 1]) {
        const prevMql = env.mediaQueries.at(-1)
        env.windowObj.devicePixelRatio = nextDpr
        prevMql.trigger()
        assert.equal(prevMql.removed.length, 1)
        const currentMql = env.mediaQueries.at(-1)
        assert.equal(currentMql.media, `(resolution: ${nextDpr}dppx)`)
        assert.equal(env.rafQueue.size, 1)

        env.flushRaf()
        assert.equal(sys.DisplayList.$canvasScaleFactor, nextDpr)
        assert.equal(player.canvas.width, Math.round(960 * nextDpr))
        assert.equal(player.canvas.height, Math.round(540 * nextDpr))
      }

      const activeMql = env.mediaQueries.at(-1)
      web.WebMiscHelper.resetForTest()
      assert.equal(activeMql.removed.length, 1)
      activeMql.trigger()
      assert.equal(env.rafQueue.size, 0)
    } finally {
      web.WebMiscHelper.resetForTest()
    }
  }
})

test('WebPlayer.updateScreenSize guards zero sizes, avoids double buffer resize, deduplicates layout signature, and sets $requestRenderingFlag', async () => {
  const env = createDomEnv()
  const { egret, sys, web } = await loadWebModules(env.globals)
  egret.Capabilities.renderMode = 'webgl'

  // Standalone WebPlayer without runEgret() keeps manual $canvasScaleFactor intact
  sys.DisplayList.$canvasScaleFactor = 2
  assert.equal(web.WebMiscHelper.resolveCanvasScaleFactor(), null)

  let stageSize = { stageWidth: 960, stageHeight: 540, displayWidth: 960, displayHeight: 540 }
  sys.ScreenAdapterHelper.screenAdapter = {
    calculateStageSize: () => stageSize,
  }

  const canvas = createMockCanvas()
  const rect = { width: 960, height: 540, top: 0, left: 0 }
  let updateStageSizeCalls = 0
  const stage = {
    $orientation: egret.OrientationMode.AUTO,
    $scaleMode: 'fixedWidth',
    stageWidth: 960,
    stageHeight: 540,
  }
  const player = new web.WebPlayer()
  player.stage = stage
  player.canvas = canvas
  player.container = { getBoundingClientRect: () => rect }
  player.playerOption = { contentWidth: 960, contentHeight: 540 }
  player.webTouchHandler = { updateScaleMode() {} }
  player.webInput = { $updateSize() {} }
  player.player = {
    updateStageSize(width, height) {
      ++updateStageSizeCalls
      // Simulate real DisplayList.setClipRect single buffer resize
      canvas.width = Math.max(1, Math.round(width * sys.DisplayList.$canvasScaleX))
      canvas.height = Math.max(1, Math.round(height * sys.DisplayList.$canvasScaleY))
    },
  }

  // Zero / negative / NaN container rect or top-cropped height <= 0 return early
  for (const badRect of [
    { width: 0, height: 540, top: 0 },
    { width: 960, height: 0, top: 0 },
    { width: -10, height: 540, top: 0 },
    { width: Number.NaN, height: 540, top: 0 },
    { width: 960, height: 100, top: -100 },
  ]) {
    Object.assign(rect, badRect)
    player.updateScreenSize()
    assert.equal(updateStageSizeCalls, 0)
  }

  // Invalid calculated stageSize returns early
  Object.assign(rect, { width: 960, height: 540, top: 0 })
  for (const badStageSize of [
    { stageWidth: 0, stageHeight: 540, displayWidth: 960, displayHeight: 540 },
    { stageWidth: 960, stageHeight: -1, displayWidth: 960, displayHeight: 540 },
    { stageWidth: 960, stageHeight: 540, displayWidth: Number.NaN, displayHeight: 540 },
    { stageWidth: 960, stageHeight: 540, displayWidth: 960, displayHeight: 0 },
  ]) {
    stageSize = badStageSize
    player.updateScreenSize()
    assert.equal(updateStageSizeCalls, 0)
  }

  // Valid update: single backing-buffer write at DPR=2 (no pre-assign to 960x540), sets $requestRenderingFlag
  stageSize = { stageWidth: 960, stageHeight: 540, displayWidth: 960, displayHeight: 540 }
  sys.RenderHelper.$requestRenderingFlag = false
  player.updateScreenSize()
  assert.equal(sys.DisplayList.$canvasScaleFactor, 2)
  assert.equal(updateStageSizeCalls, 1)
  assert.deepEqual(canvas.widthWrites, [1920])
  assert.deepEqual(canvas.heightWrites, [1080])
  assert.equal(sys.RenderHelper.$requestRenderingFlag, true)

  // Identical layout signature skips redundant updateStageSize
  sys.RenderHelper.$requestRenderingFlag = false
  player.updateScreenSize()
  assert.equal(updateStageSizeCalls, 1)
  assert.equal(sys.RenderHelper.$requestRenderingFlag, false)

  // Externally zeroed canvas dimensions force re-applying the same layout
  canvas.width = 0
  player.updateScreenSize()
  assert.equal(updateStageSizeCalls, 2)
  assert.equal(sys.RenderHelper.$requestRenderingFlag, true)
})

test('DisplayList.setClipRect rounds backing pixels for fractional DPR and clamps invalid sizes to 1', async () => {
  const env = createDomEnv()
  const { egret, sys } = await loadWebModules(env.globals)
  const displayList = new sys.DisplayList(new egret.Stage())
  const resizes = []
  displayList.renderBuffer = {
    resize(width, height) {
      resizes.push([width, height])
    },
  }

  sys.DisplayList.$setCanvasScale(1.25, 1.25)
  displayList.setClipRect(961, 541)
  assert.deepEqual(resizes.at(-1), [1201, 676])

  sys.DisplayList.$setCanvasScale(1.5, 1.5)
  displayList.setClipRect(1281, 721)
  assert.deepEqual(resizes.at(-1), [1922, 1082])

  displayList.setClipRect(0, -10)
  assert.deepEqual(resizes.at(-1), [1, 1])

  displayList.setClipRect(Number.NaN, Number.POSITIVE_INFINITY)
  assert.deepEqual(resizes.at(-1), [1, 1])
})

test('updateAllScreens self-heals WebMiscHelper matchMedia DPR watcher when DPR changes without firing change', async () => {
  const container = createMockContainer({
    attrs: { 'data-content-width': '960', 'data-content-height': '540', 'data-scale-mode': 'noScale' },
    rect: { width: 960, height: 540, top: 0, left: 0 },
  })
  const env = createDomEnv({
    containers: [container],
    devicePixelRatio: 1,
    withMatchMedia: true,
  })
  const { egret, sys, web } = await loadWebModules(env.globals)
  try {
    web.runEgret({
      renderMode: 'canvas',
      audioType: 0,
      externalTicker: true,
      entryClass: egret.DisplayObjectContainer,
      screenAdapter: {
        calculateStageSize: (_m, w, h) => ({ stageWidth: w, stageHeight: h, displayWidth: w, displayHeight: h }),
      },
    })
    egret.Capabilities.renderMode = 'webgl'
    const player = container['egret-player']

    assert.equal(env.mediaQueries.length, 1)
    assert.equal(env.mediaQueries[0].media, '(resolution: 1dppx)')

    // Unchanged DPR stays a no-op (no duplicate matchMedia registration)
    web.updateAllScreens()
    assert.equal(env.mediaQueries.length, 1)
    assert.equal(env.mediaQueries[0].removed.length, 0)

    // Simulate DPR changing 1 -> 2 without matchMedia firing change (e.g. alongside a resize)
    env.windowObj.devicePixelRatio = 2
    web.updateAllScreens()
    assert.equal(env.mediaQueries[0].removed.length, 1)
    assert.equal(env.mediaQueries.length, 2)
    assert.equal(env.mediaQueries[1].media, '(resolution: 2dppx)')
    assert.equal(sys.DisplayList.$canvasScaleFactor, 2)
    assert.equal(player.canvas.width, 1920)
    assert.equal(player.canvas.height, 1080)

    // Subsequent native change event on the re-synced (resolution: 2dppx) watcher scales back to 1x
    env.windowObj.devicePixelRatio = 1
    env.mediaQueries[1].trigger()
    assert.equal(env.mediaQueries[1].removed.length, 1)
    assert.equal(env.mediaQueries.at(-1).media, '(resolution: 1dppx)')
    assert.equal(env.rafQueue.size, 1)
    env.flushRaf()
    assert.equal(sys.DisplayList.$canvasScaleFactor, 1)
    assert.equal(player.canvas.width, 960)
    assert.equal(player.canvas.height, 540)
  } finally {
    web.WebMiscHelper.resetForTest()
  }
})
