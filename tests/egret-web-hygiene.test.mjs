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
  platform = '',
  maxTouchPoints = 0,
  twApkInject,
  activeElement = null,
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
    ...(twApkInject !== undefined ? { TW_APK_INJECT: twApkInject } : {}),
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
    activeElement,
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
    navigator: { userAgent, platform, maxTouchPoints, language: 'en-US' },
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
    dispatchDocumentFocusOut(event = {}) {
      for (const entry of [...documentListeners]) {
        if (entry.type === 'focusout') {
          entry.listener(event)
        }
      }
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

async function flushMicrotasks(count = 3) {
  for (let i = 0; i < count; i++) {
    await Promise.resolve()
  }
}

async function setupSoftKeyboardTest({
  userAgent = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36',
  platform = 'Linux armv8l',
  maxTouchPoints = 5,
  twApkInject,
  initialRect = { width: 390, height: 844, top: 0, left: 0 },
  withResizeObserver = true,
  withRaf = true,
  withMatchMedia = true,
  devicePixelRatio = 1,
} = {}) {
  const container = createMockContainer({
    attrs: { 'data-content-width': '390', 'data-content-height': '844', 'data-scale-mode': 'noScale' },
    rect: { ...initialRect },
  })
  const env = createDomEnv({
    userAgent,
    platform,
    maxTouchPoints,
    twApkInject,
    containers: [container],
    withResizeObserver,
    withRaf,
    withMatchMedia,
    devicePixelRatio,
  })
  const { egret, sys, web } = await loadWebModules(env.globals)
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
  let stageSizeUpdateCount = 0
  const origUpdateStageSize = player.player.updateStageSize.bind(player.player)
  player.player.updateStageSize = (w, h) => {
    ++stageSizeUpdateCount
    return origUpdateStageSize(w, h)
  }
  const triggerResize = (width, height) => {
    container._rect = { width, height, top: 0, left: 0 }
    if (withResizeObserver) {
      env.resizeObservers[0].trigger()
    } else {
      const resizeListener = env.windowListeners.find(l => l.type === 'resize')
      resizeListener.listener()
    }
    if (withRaf) {
      env.flushRaf()
    } else {
      env.flushTimeouts()
    }
  }
  return {
    container,
    env,
    egret,
    sys,
    web,
    player,
    getStageSizeUpdateCount: () => stageSizeUpdateCount,
    triggerResize,
  }
}

test('Soft-keyboard viewport guard defers observer height shrink across mobile, APK, iPadOS, and editable elements including Shadow DOM', async () => {
  const environments = [
    { name: 'Android mobile UA', opts: { userAgent: 'Mozilla/5.0 (Linux; Android 14) Mobile Safari/537.36' } },
    { name: 'iPhone mobile UA', opts: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148' } },
    { name: 'TW_APK_INJECT desktop-like UA', opts: { userAgent: 'Mozilla/5.0 (Windows NT 10.0)', platform: 'Win32', maxTouchPoints: 0, twApkInject: {} } },
    { name: 'iPadOS Macintosh UA + maxTouchPoints > 1', opts: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: '', maxTouchPoints: 5 } },
    { name: 'iPadOS MacIntel platform + maxTouchPoints > 1', opts: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', platform: 'MacIntel', maxTouchPoints: 5 } },
    { name: 'window.resize fallback mobile', opts: { withResizeObserver: false, withRaf: false } },
  ]
  const editableElements = [
    { name: 'input type=text', el: { tagName: 'INPUT', type: 'text' } },
    { name: 'input default (no type)', el: { tagName: 'INPUT' } },
    { name: 'input getAttribute(type)=search', el: { tagName: 'INPUT', type: 'button', getAttribute: n => (n === 'type' ? 'search' : null) } },
    { name: 'textarea', el: { tagName: 'TEXTAREA' } },
    { name: 'contenteditable=true attr', el: { tagName: 'DIV', getAttribute: n => (n === 'contenteditable' ? 'true' : null) } },
    { name: 'contenteditable empty attr', el: { tagName: 'DIV', getAttribute: n => (n === 'contenteditable' ? '' : null) } },
    { name: 'contenteditable=plaintext-only prop', el: { tagName: 'DIV', contentEditable: 'plaintext-only' } },
    { name: 'isContentEditable=true', el: { tagName: 'DIV', isContentEditable: true } },
    { name: 'role=textbox', el: { tagName: 'DIV', getAttribute: n => (n === 'role' ? 'textbox' : null) } },
    { name: 'role=searchbox', el: { tagName: 'DIV', role: 'searchbox' } },
    { name: 'role=combobox', el: { tagName: 'DIV', role: 'COMBOBOX' } },
    { name: 'role=spinbutton', el: { tagName: 'DIV', role: 'spinbutton' } },
    { name: 'shadow DOM activeElement', el: { tagName: 'MY-HOST', shadowRoot: { activeElement: { tagName: 'INPUT', type: 'text' } } } },
  ]

  for (const envCase of environments) {
    const ctx = await setupSoftKeyboardTest(envCase.opts)
    try {
      ctx.env.documentObj.activeElement = { tagName: 'INPUT', type: 'text' }
      ctx.triggerResize(390, 480)
      assert.equal(ctx.getStageSizeUpdateCount(), 0, `${envCase.name} must defer observer height shrink`)
      assert.equal(ctx.player.canvas.width, 390, `${envCase.name} canvas width unchanged`)
      assert.equal(ctx.player.canvas.height, 844, `${envCase.name} canvas height unchanged`)
      assert.equal(ctx.egret.Capabilities.boundingClientWidth, 390)
      assert.equal(ctx.egret.Capabilities.boundingClientHeight, 844)
      // 1px width jitter still defers
      ctx.triggerResize(391, 480)
      assert.equal(ctx.getStageSizeUpdateCount(), 0, `${envCase.name} must defer within +-1px width jitter`)
    } finally {
      ctx.web.WebMiscHelper.resetForTest()
    }
  }

  for (const editableCase of editableElements) {
    const ctx = await setupSoftKeyboardTest()
    try {
      ctx.env.documentObj.activeElement = editableCase.el
      ctx.triggerResize(390, 480)
      assert.equal(ctx.getStageSizeUpdateCount(), 0, `Expected defer for ${editableCase.name}`)
      assert.equal(ctx.player.canvas.height, 844, `Expected unchanged canvas height for ${editableCase.name}`)
    } finally {
      ctx.web.WebMiscHelper.resetForTest()
    }
  }
})

test('Soft-keyboard viewport guard does not defer non-text inputs, disabled/readOnly controls, non-editable roles, or PC environments', async () => {
  const nonTextTypes = ['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit']
  const nonEditableElements = [
    ...nonTextTypes.map(type => ({ name: `input type=${type}`, el: { tagName: 'INPUT', type } })),
    { name: 'disabled input', el: { tagName: 'INPUT', type: 'text', disabled: true } },
    { name: 'readOnly input', el: { tagName: 'INPUT', type: 'text', readOnly: true } },
    { name: 'disabled textarea', el: { tagName: 'TEXTAREA', disabled: true } },
    { name: 'readOnly textarea', el: { tagName: 'TEXTAREA', readOnly: true } },
    { name: 'contenteditable=false', el: { tagName: 'DIV', contentEditable: 'false', getAttribute: n => (n === 'contenteditable' ? 'false' : null) } },
    { name: 'role=button', el: { tagName: 'DIV', role: 'button' } },
    { name: 'plain div', el: { tagName: 'DIV' } },
    { name: 'null activeElement', el: null },
  ]

  for (const item of nonEditableElements) {
    const ctx = await setupSoftKeyboardTest()
    try {
      ctx.env.documentObj.activeElement = item.el
      ctx.triggerResize(390, 480)
      assert.equal(ctx.getStageSizeUpdateCount(), 1, `Expected immediate resize for ${item.name}`)
      assert.equal(ctx.player.canvas.height, 480, `Expected updated canvas height for ${item.name}`)
    } finally {
      ctx.web.WebMiscHelper.resetForTest()
    }
  }

  // PC environment never defers even with <input type="text"> focused
  const pcCtx = await setupSoftKeyboardTest({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36',
    platform: 'Win32',
    maxTouchPoints: 0,
  })
  try {
    pcCtx.env.documentObj.activeElement = { tagName: 'INPUT', type: 'text' }
    pcCtx.triggerResize(390, 480)
    assert.equal(pcCtx.getStageSizeUpdateCount(), 1)
    assert.equal(pcCtx.player.canvas.height, 480)
  } finally {
    pcCtx.web.WebMiscHelper.resetForTest()
  }
})

test('Soft-keyboard viewport guard allows rotation, height rebound, explicit updates, DPR changes, and upgrades coalesced rAF priority', async () => {
  // 1. Rotation (|dw| > 1) updates immediately even while focused
  {
    const ctx = await setupSoftKeyboardTest()
    try {
      ctx.env.documentObj.activeElement = { tagName: 'INPUT', type: 'text' }
      ctx.triggerResize(390, 480)
      assert.equal(ctx.getStageSizeUpdateCount(), 0)

      ctx.triggerResize(844, 390)
      assert.equal(ctx.getStageSizeUpdateCount(), 1)
      assert.equal(ctx.player.canvas.width, 844)
      assert.equal(ctx.player.canvas.height, 390)
    } finally {
      ctx.web.WebMiscHelper.resetForTest()
    }
  }

  // 2. Height rebound to original size clears deferred flag even when layoutSignature matches
  {
    const ctx = await setupSoftKeyboardTest()
    try {
      ctx.env.documentObj.activeElement = { tagName: 'INPUT', type: 'text' }
      ctx.triggerResize(390, 480)
      assert.equal(ctx.getStageSizeUpdateCount(), 0)

      // Rebound back to 390x844 (same layoutSignature) clears deferred flag before signature dedup
      ctx.triggerResize(390, 844)
      assert.equal(ctx.getStageSizeUpdateCount(), 0)

      // Subsequent focusout must NOT schedule a redundant flush because deferred flag was cleared
      ctx.env.documentObj.activeElement = { tagName: 'BODY' }
      ctx.env.dispatchDocumentFocusOut({ relatedTarget: { tagName: 'BODY' } })
      await flushMicrotasks()
      assert.equal(ctx.env.rafQueue.size, 0)
    } finally {
      ctx.web.WebMiscHelper.resetForTest()
    }
  }

  // 3. Explicit updateAllScreens(), player.updateScreenSize(), player.setContentSize(), and DPR change bypass defer
  {
    const ctx = await setupSoftKeyboardTest({ devicePixelRatio: 1 })
    try {
      ctx.env.documentObj.activeElement = { tagName: 'INPUT', type: 'text' }
      ctx.container._rect = { width: 390, height: 480, top: 0, left: 0 }

      ctx.web.updateAllScreens()
      assert.equal(ctx.getStageSizeUpdateCount(), 1)
      assert.equal(ctx.player.canvas.height, 480)

      ctx.container._rect = { width: 390, height: 420, top: 0, left: 0 }
      ctx.player.updateScreenSize()
      assert.equal(ctx.getStageSizeUpdateCount(), 2)
      assert.equal(ctx.player.canvas.height, 420)

      ctx.container._rect = { width: 390, height: 380, top: 0, left: 0 }
      ctx.player.setContentSize(390, 380)
      assert.equal(ctx.getStageSizeUpdateCount(), 3)
      assert.equal(ctx.player.canvas.height, 380)

      // DPR change bypasses defer
      ctx.container._rect = { width: 390, height: 320, top: 0, left: 0 }
      ctx.env.windowObj.devicePixelRatio = 2
      ctx.env.mediaQueries.at(-1).trigger()
      assert.equal(ctx.env.rafQueue.size, 1)
      ctx.env.flushRaf()
      assert.equal(ctx.getStageSizeUpdateCount(), 4)
      assert.equal(ctx.player.canvas.width, 780)
      assert.equal(ctx.player.canvas.height, 640)
    } finally {
      ctx.web.WebMiscHelper.resetForTest()
    }
  }

  // 4. Coalesced rAF AND upgrade: observer -> explicit upgrades; explicit -> observer stays explicit
  {
    const ctx = await setupSoftKeyboardTest({ devicePixelRatio: 1 })
    try {
      ctx.env.documentObj.activeElement = { tagName: 'INPUT', type: 'text' }
      ctx.container._rect = { width: 390, height: 480, top: 0, left: 0 }

      // Observer first, then explicit DPR request before rAF flushes -> upgrades to explicit (not deferred)
      ctx.env.resizeObservers[0].trigger()
      assert.equal(ctx.env.rafQueue.size, 1)
      ctx.env.windowObj.devicePixelRatio = 1.5
      ctx.env.mediaQueries.at(-1).trigger()
      assert.equal(ctx.env.rafQueue.size, 1)
      ctx.env.flushRaf()
      assert.equal(ctx.getStageSizeUpdateCount(), 1)
      assert.equal(ctx.player.canvas.width, 585)
      assert.equal(ctx.player.canvas.height, 720)

      // Explicit first, then observer before rAF flushes -> stays explicit (not downgraded)
      ctx.container._rect = { width: 390, height: 400, top: 0, left: 0 }
      ctx.web.WebMiscHelper.scheduleUpdateAllScreens(false)
      assert.equal(ctx.env.rafQueue.size, 1)
      ctx.env.resizeObservers[0].trigger()
      assert.equal(ctx.env.rafQueue.size, 1)
      ctx.env.flushRaf()
      assert.equal(ctx.getStageSizeUpdateCount(), 2)
      assert.equal(ctx.player.canvas.width, 585)
      assert.equal(ctx.player.canvas.height, 600)
    } finally {
      ctx.web.WebMiscHelper.resetForTest()
    }
  }
})

test('Soft-keyboard focusout listener ignores editable handoffs, flushes once on blur, and cleans up on stopScreenWatchers/resetForTest', async () => {
  const ctx = await setupSoftKeyboardTest()
  try {
    const focusOutListeners = ctx.env.documentListeners.filter(l => l.type === 'focusout')
    assert.equal(focusOutListeners.length, 1)
    assert.equal(focusOutListeners[0].options, true)

    // Defer resize while input A is focused
    const inputA = { tagName: 'INPUT', type: 'text' }
    const inputB = { tagName: 'TEXTAREA' }
    ctx.env.documentObj.activeElement = inputA
    ctx.triggerResize(390, 480)
    assert.equal(ctx.getStageSizeUpdateCount(), 0)

    // Handoff to editable relatedTarget -> ignored, stays deferred
    ctx.env.documentObj.activeElement = inputB
    ctx.env.dispatchDocumentFocusOut({ relatedTarget: inputB })
    await flushMicrotasks()
    assert.equal(ctx.env.rafQueue.size, 0)
    assert.equal(ctx.getStageSizeUpdateCount(), 0)

    // Empty relatedTarget, but activeElement becomes editable before microtask -> ignored
    ctx.env.documentObj.activeElement = inputA
    ctx.env.dispatchDocumentFocusOut({ relatedTarget: null })
    await flushMicrotasks()
    assert.equal(ctx.env.rafQueue.size, 0)
    assert.equal(ctx.getStageSizeUpdateCount(), 0)

    // Blur to non-editable element; rapid duplicate focusout flushes only once
    ctx.env.documentObj.activeElement = { tagName: 'BODY' }
    ctx.env.dispatchDocumentFocusOut({ relatedTarget: { tagName: 'BODY' } })
    ctx.env.dispatchDocumentFocusOut({ relatedTarget: null })
    await flushMicrotasks()
    assert.equal(ctx.env.rafQueue.size, 1)
    ctx.env.flushRaf()
    assert.equal(ctx.getStageSizeUpdateCount(), 1)
    assert.equal(ctx.player.canvas.height, 480)

    // Defer again, then stopScreenWatchers detaches listener and cancels pending microtask
    ctx.env.documentObj.activeElement = inputA
    ctx.triggerResize(390, 320)
    assert.equal(ctx.getStageSizeUpdateCount(), 1)
    ctx.env.documentObj.activeElement = { tagName: 'BODY' }
    ctx.env.dispatchDocumentFocusOut({ relatedTarget: null })
    ctx.web.WebMiscHelper.stopScreenWatchers()
    assert.equal(ctx.env.documentListeners.filter(l => l.type === 'focusout').length, 0)
    await flushMicrotasks()
    assert.equal(ctx.env.rafQueue.size, 0)
    assert.equal(ctx.getStageSizeUpdateCount(), 1)
  } finally {
    ctx.web.WebMiscHelper.resetForTest()
  }
})

test('Soft-keyboard viewport guard enforces exact +-1px bounds, height growth, hasDeferredSoftKeyboardResize state, desktop macOS non-defer, and nested/cyclic Shadow DOM', async () => {
  // 1. Width jitter boundary: -1px and +1px defer; +2px updates immediately
  {
    const ctx = await setupSoftKeyboardTest()
    try {
      assert.equal(ctx.player.hasDeferredSoftKeyboardResize, false)
      ctx.env.documentObj.activeElement = { tagName: 'INPUT', type: 'text' }

      ctx.triggerResize(389, 480)
      assert.equal(ctx.getStageSizeUpdateCount(), 0)
      assert.equal(ctx.player.hasDeferredSoftKeyboardResize, true)

      ctx.triggerResize(391, 480)
      assert.equal(ctx.getStageSizeUpdateCount(), 0)
      assert.equal(ctx.player.hasDeferredSoftKeyboardResize, true)

      ctx.triggerResize(392, 480)
      assert.equal(ctx.getStageSizeUpdateCount(), 1)
      assert.equal(ctx.player.hasDeferredSoftKeyboardResize, false)
      assert.equal(ctx.player.canvas.width, 392)
      assert.equal(ctx.player.canvas.height, 480)
    } finally {
      ctx.web.WebMiscHelper.resetForTest()
    }
  }

  // 2. Width jitter boundary: -2px updates immediately
  {
    const ctx = await setupSoftKeyboardTest()
    try {
      ctx.env.documentObj.activeElement = { tagName: 'INPUT', type: 'text' }
      ctx.triggerResize(388, 480)
      assert.equal(ctx.getStageSizeUpdateCount(), 1)
      assert.equal(ctx.player.hasDeferredSoftKeyboardResize, false)
      assert.equal(ctx.player.canvas.width, 388)
      assert.equal(ctx.player.canvas.height, 480)
    } finally {
      ctx.web.WebMiscHelper.resetForTest()
    }
  }

  // 3. Height boundary: -1px does not defer; h < lastH - 1 defers; rebound clears deferred flag
  {
    const ctx = await setupSoftKeyboardTest()
    try {
      ctx.env.documentObj.activeElement = { tagName: 'INPUT', type: 'text' }

      ctx.triggerResize(390, 843)
      assert.equal(ctx.getStageSizeUpdateCount(), 1)
      assert.equal(ctx.player.canvas.height, 843)
      assert.equal(ctx.player.hasDeferredSoftKeyboardResize, false)

      ctx.triggerResize(390, 841)
      assert.equal(ctx.getStageSizeUpdateCount(), 1)
      assert.equal(ctx.player.canvas.height, 843)
      assert.equal(ctx.player.hasDeferredSoftKeyboardResize, true)

      ctx.triggerResize(390, 843)
      assert.equal(ctx.getStageSizeUpdateCount(), 1)
      assert.equal(ctx.player.hasDeferredSoftKeyboardResize, false)
    } finally {
      ctx.web.WebMiscHelper.resetForTest()
    }
  }

  // 4. Height growth updates immediately while focused; subsequent shrink defers
  {
    const ctx = await setupSoftKeyboardTest()
    try {
      ctx.env.documentObj.activeElement = { tagName: 'INPUT', type: 'text' }

      ctx.triggerResize(390, 920)
      assert.equal(ctx.getStageSizeUpdateCount(), 1)
      assert.equal(ctx.player.canvas.height, 920)
      assert.equal(ctx.player.hasDeferredSoftKeyboardResize, false)

      ctx.triggerResize(390, 500)
      assert.equal(ctx.getStageSizeUpdateCount(), 1)
      assert.equal(ctx.player.canvas.height, 920)
      assert.equal(ctx.player.hasDeferredSoftKeyboardResize, true)
    } finally {
      ctx.web.WebMiscHelper.resetForTest()
    }
  }

  // 5. Desktop macOS negative cases never defer
  const macDesktopCases = [
    { name: 'macOS UA + MacIntel + maxTouchPoints=0', opts: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 } },
    { name: 'macOS UA + MacIntel + maxTouchPoints=1', opts: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 1 } },
    { name: 'Linux UA + MacIntel + maxTouchPoints=1', opts: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', platform: 'MacIntel', maxTouchPoints: 1 } },
  ]
  for (const macCase of macDesktopCases) {
    const ctx = await setupSoftKeyboardTest(macCase.opts)
    try {
      ctx.env.documentObj.activeElement = { tagName: 'INPUT', type: 'text' }
      ctx.triggerResize(390, 480)
      assert.equal(ctx.getStageSizeUpdateCount(), 1, `${macCase.name} must not defer`)
      assert.equal(ctx.player.canvas.height, 480, `${macCase.name} must update canvas height`)
      assert.equal(ctx.player.hasDeferredSoftKeyboardResize, false, `${macCase.name} must stay not deferred`)
    } finally {
      ctx.web.WebMiscHelper.resetForTest()
    }
  }

  // 6. Nested multi-level Shadow DOM defers; self-referential cyclic Shadow DOM terminates and does not defer
  {
    const ctx = await setupSoftKeyboardTest()
    try {
      ctx.env.documentObj.activeElement = {
        tagName: 'OUTER-HOST',
        shadowRoot: {
          activeElement: {
            tagName: 'INNER-HOST',
            shadowRoot: {
              activeElement: { tagName: 'INPUT', type: 'text' },
            },
          },
        },
      }
      ctx.triggerResize(390, 480)
      assert.equal(ctx.getStageSizeUpdateCount(), 0)
      assert.equal(ctx.player.hasDeferredSoftKeyboardResize, true)
    } finally {
      ctx.web.WebMiscHelper.resetForTest()
    }
  }
  {
    const ctx = await setupSoftKeyboardTest()
    try {
      const cyclic = { tagName: 'DIV' }
      cyclic.shadowRoot = { activeElement: cyclic }
      ctx.env.documentObj.activeElement = cyclic
      ctx.triggerResize(390, 480)
      assert.equal(ctx.getStageSizeUpdateCount(), 1)
      assert.equal(ctx.player.canvas.height, 480)
      assert.equal(ctx.player.hasDeferredSoftKeyboardResize, false)
    } finally {
      ctx.web.WebMiscHelper.resetForTest()
    }
  }
})

test('Soft-keyboard fallback timeout upgrades coalesced priority, Egret_Egret.updateAllScreens() bypasses defer, and multi-container deferred aggregation + resetForTest microtask cancellation work', async () => {
  // 1. Fallback window.resize + 16ms timeout AND upgrade in both directions
  {
    const ctx = await setupSoftKeyboardTest({ withResizeObserver: false, withRaf: false })
    try {
      const resizeListener = ctx.env.windowListeners.find(l => l.type === 'resize')
      ctx.env.documentObj.activeElement = { tagName: 'INPUT', type: 'text' }

      // Observer first, then explicit before timeout flushes -> upgrades to explicit
      ctx.container._rect = { width: 390, height: 480, top: 0, left: 0 }
      resizeListener.listener()
      assert.equal(ctx.env.timeoutQueue.size, 1)
      ctx.web.WebMiscHelper.scheduleUpdateAllScreens(false)
      assert.equal(ctx.env.timeoutQueue.size, 1)
      ctx.env.flushTimeouts()
      assert.equal(ctx.getStageSizeUpdateCount(), 1)
      assert.equal(ctx.player.canvas.height, 480)
      assert.equal(ctx.player.hasDeferredSoftKeyboardResize, false)

      // Explicit first, then observer before timeout flushes -> stays explicit
      ctx.container._rect = { width: 390, height: 400, top: 0, left: 0 }
      ctx.web.WebMiscHelper.scheduleUpdateAllScreens(false)
      assert.equal(ctx.env.timeoutQueue.size, 1)
      resizeListener.listener()
      assert.equal(ctx.env.timeoutQueue.size, 1)
      ctx.env.flushTimeouts()
      assert.equal(ctx.getStageSizeUpdateCount(), 2)
      assert.equal(ctx.player.canvas.height, 400)
      assert.equal(ctx.player.hasDeferredSoftKeyboardResize, false)
    } finally {
      ctx.web.WebMiscHelper.resetForTest()
    }
  }

  // 2. Explicit egret.updateAllScreens() bypasses defer and clears flag
  {
    const ctx = await setupSoftKeyboardTest()
    try {
      ctx.env.documentObj.activeElement = { tagName: 'INPUT', type: 'text' }
      ctx.triggerResize(390, 480)
      assert.equal(ctx.getStageSizeUpdateCount(), 0)
      assert.equal(ctx.player.hasDeferredSoftKeyboardResize, true)

      ctx.egret.updateAllScreens()
      assert.equal(ctx.getStageSizeUpdateCount(), 1)
      assert.equal(ctx.player.canvas.height, 480)
      assert.equal(ctx.player.hasDeferredSoftKeyboardResize, false)
    } finally {
      ctx.web.WebMiscHelper.resetForTest()
    }
  }

  // 3. Multi-container .egret-player deferred aggregation and focusout flush
  {
    const containerA = createMockContainer({
      attrs: { 'data-content-width': '390', 'data-content-height': '844', 'data-scale-mode': 'noScale' },
      rect: { width: 390, height: 844, top: 0, left: 0 },
    })
    const containerB = createMockContainer({
      attrs: { 'data-content-width': '390', 'data-content-height': '844', 'data-scale-mode': 'noScale' },
      rect: { width: 390, height: 844, top: 0, left: 0 },
    })
    const env = createDomEnv({
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36',
      platform: 'Linux armv8l',
      maxTouchPoints: 5,
      containers: [containerA, containerB],
      withResizeObserver: true,
      withRaf: true,
      withMatchMedia: true,
      devicePixelRatio: 1,
    })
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
      egret.Capabilities.renderMode = 'webgl'
      const playerA = containerA['egret-player']
      const playerB = containerB['egret-player']

      env.documentObj.activeElement = { tagName: 'INPUT', type: 'text' }
      containerA._rect = { width: 390, height: 480, top: 0, left: 0 }
      containerB._rect = { width: 844, height: 390, top: 0, left: 0 }
      env.resizeObservers[0].trigger()
      env.flushRaf()

      assert.equal(playerA.hasDeferredSoftKeyboardResize, true)
      assert.equal(playerA.canvas.height, 844)
      assert.equal(playerB.hasDeferredSoftKeyboardResize, false)
      assert.equal(playerB.canvas.width, 844)
      assert.equal(playerB.canvas.height, 390)

      env.documentObj.activeElement = { tagName: 'BODY' }
      env.dispatchDocumentFocusOut({ relatedTarget: { tagName: 'BODY' } })
      await flushMicrotasks()
      assert.equal(env.rafQueue.size, 1)
      env.flushRaf()
      assert.equal(playerA.canvas.height, 480)
      assert.equal(playerA.hasDeferredSoftKeyboardResize, false)
    } finally {
      web.WebMiscHelper.resetForTest()
    }
  }

  // 4. resetForTest() cancels pending focusout microtask
  {
    const ctx = await setupSoftKeyboardTest()
    try {
      ctx.env.documentObj.activeElement = { tagName: 'INPUT', type: 'text' }
      ctx.triggerResize(390, 480)
      assert.equal(ctx.player.hasDeferredSoftKeyboardResize, true)

      ctx.env.documentObj.activeElement = { tagName: 'BODY' }
      ctx.env.dispatchDocumentFocusOut({ relatedTarget: null })
      ctx.web.WebMiscHelper.resetForTest()
      await flushMicrotasks()
      assert.equal(ctx.env.rafQueue.size, 0)
      assert.equal(ctx.getStageSizeUpdateCount(), 0)
    } finally {
      ctx.web.WebMiscHelper.resetForTest()
    }
  }
})
