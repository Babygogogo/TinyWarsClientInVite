import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadBoardInternalModules } from './helpers/load-modules.mjs'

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

function createManualClock(initialNow = 100) {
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
    getPendingCount() {
      return queue.size
    },
    stepFrame(deltaMs = 16) {
      now += deltaMs
      const entries = [...queue.entries()]
      assert.equal(entries.length, 1, `Expected exactly 1 scheduled frame, found ${entries.length}`)
      const [id, cb] = entries[0]
      queue.delete(id)
      cb(now)
    },
  }
}

function createWebRunEgretGlobals() {
  const rafCalls = []
  const timeoutCalls = []
  const createCanvas = () => ({
    width: 0,
    height: 0,
    style: {},
    getContext: () => ({
      backingStorePixelRatio: 1,
      clearRect() {},
      save() {},
      restore() {},
      setTransform() {},
      translate() {},
      scale() {},
      rotate() {},
    }),
  })
  const windowObj = {
    URL,
    Number,
    devicePixelRatio: 1,
    requestAnimationFrame: cb => {
      rafCalls.push(cb)
      return rafCalls.length
    },
    setTimeout: (cb, delay) => {
      timeoutCalls.push({ cb, delay })
      return timeoutCalls.length
    },
    clearTimeout() {},
    addEventListener() {},
  }
  const documentObj = {
    createElement(tag) {
      if (tag === 'canvas') return createCanvas()
      if (tag === 'div') return { style: {} }
      if (tag === 'video' || tag === 'source') {
        return { setAttribute() {}, appendChild() {}, addEventListener() {} }
      }
      throw new Error(`Unexpected DOM initialization: ${tag}`)
    },
    querySelectorAll: () => [],
  }
  return {
    rafCalls,
    timeoutCalls,
    globals: {
      window: windowObj,
      document: documentObj,
      navigator: { userAgent: '', language: 'en-US' },
      requestAnimationFrame: windowObj.requestAnimationFrame,
      setTimeout: windowObj.setTimeout,
      clearTimeout: windowObj.clearTimeout,
    },
  }
}

async function loadM3Modules(globals = {}) {
  const load = await loadBoardInternalModules(globals)
  const [
    egret,
    egretWeb,
    frameScheduler,
    resManager,
    egretHost,
    logger,
    appUiBridge,
  ] = await Promise.all([
    load(path.join(srcDir, 'egret', 'Egret.ts')),
    load(path.join(srcDir, 'egret', 'Web.ts')),
    load(path.join(srcDir, 'helpers', 'FrameScheduler.ts')),
    load(path.join(srcDir, 'ResManager.ts')),
    load(path.join(srcDir, 'stages', 'EgretHost.ts')),
    load(path.join(srcDir, 'Logger.ts')),
    load(path.join(srcDir, 'uiBridges', 'AppUiBridge.ts')),
  ])
  return {
    egret,
    egretWeb,
    frameScheduler,
    resManager,
    egretHost,
    logger,
    appUiBridge,
  }
}

function attachFakeStageOnEntryClass(egret, entryClass, stage) {
  const rootInstance = new entryClass()
  assert.equal(rootInstance instanceof egret.DisplayObjectContainer, true)
  rootInstance.$stage = stage
  rootInstance.dispatchEventWith(egret.Event.ADDED_TO_STAGE)
  return rootInstance
}

test('Egret_Web.runEgret skips startTicker when externalTicker is true and starts it by default', async () => {
  // Case 1: externalTicker: true -> zero rAF / setTimeout self-ticks
  {
    const env = createWebRunEgretGlobals()
    const { egret, egretWeb } = await loadM3Modules(env.globals)
    egretWeb.runEgret({
      renderMode: 'canvas',
      audioType: 0,
      externalTicker: true,
      entryClass: egret.DisplayObjectContainer,
    })
    assert.equal(egretWeb.WebMiscHelper.isRunning, true)
    assert.equal(env.rafCalls.length, 0)
    assert.equal(env.timeoutCalls.length, 0)
  }

  // Case 2: externalTicker omitted -> starts internal rAF ticker once
  {
    const env = createWebRunEgretGlobals()
    const { egret, egretWeb } = await loadM3Modules(env.globals)
    egretWeb.runEgret({
      renderMode: 'canvas',
      audioType: 0,
      entryClass: egret.DisplayObjectContainer,
    })
    assert.equal(egretWeb.WebMiscHelper.isRunning, true)
    assert.equal(env.rafCalls.length, 1)
    assert.equal(env.timeoutCalls.length, 0)
  }
})

test('Egret_Web.runEgret wires ResizeObserver for .egret-player without self-ticks and cleans up on resetForTest', async () => {
  const observed = []
  let disconnected = 0
  class FakeResizeObserver {
    constructor(cb) {
      this.cb = cb
    }
    observe(target) {
      observed.push(target)
    }
    disconnect() {
      ++disconnected
    }
  }
  const env = createWebRunEgretGlobals()
  const canvasEl = {
    width: 0,
    height: 0,
    style: {},
    addEventListener() {},
    removeEventListener() {},
    getBoundingClientRect: () => ({ width: 960, height: 540, top: 0, left: 0 }),
    getContext: () => ({
      backingStorePixelRatio: 1,
      clearRect() {},
      save() {},
      restore() {},
      setTransform() {},
      translate() {},
      scale() {},
      rotate() {},
    }),
  }
  const container = {
    style: { position: 'fixed' },
    children: [],
    getAttribute(name) {
      if (name === 'data-content-width') return '960'
      if (name === 'data-content-height') return '540'
      if (name === 'data-scale-mode') return 'noScale'
      return null
    },
    appendChild(child) {
      this.children.push(child)
    },
    getBoundingClientRect: () => ({ width: 960, height: 540, top: 0, left: 0 }),
  }
  env.globals.window.ResizeObserver = FakeResizeObserver
  env.globals.window.getComputedStyle = () => ({ position: 'fixed' })
  env.globals.ResizeObserver = FakeResizeObserver
  env.globals.document.createElement = tag => {
    if (tag === 'canvas') return { ...canvasEl, style: {} }
    if (tag === 'div') return { style: {} }
    if (tag === 'video' || tag === 'source') {
      return { setAttribute() {}, appendChild() {}, addEventListener() {} }
    }
    throw new Error(`Unexpected DOM initialization: ${tag}`)
  }
  env.globals.document.querySelectorAll = selector => (selector === '.egret-player' ? [container] : [])

  const { egret, egretWeb } = await loadM3Modules(env.globals)
  try {
    egretWeb.runEgret({
      renderMode: 'canvas',
      audioType: 0,
      externalTicker: true,
      entryClass: egret.DisplayObjectContainer,
    })
    assert.deepEqual(observed, [container])
    assert.equal(disconnected, 0)
    assert.equal(env.rafCalls.length, 0)
    assert.equal(env.timeoutCalls.length, 0)
    assert.equal(container.style.position, 'fixed')
  } finally {
    egretWeb.WebMiscHelper.resetForTest()
  }
  assert.equal(disconnected, 1)
})

test('ResManager splits config, legacy skins, and legacy main group with dedup, retryability, and no toast coupling', async () => {
  const consoleErrors = []
  const vcsCalls = []
  const loadConfigCalls = []
  const getResByUrlCalls = []
  const loadGroupCalls = []
  let configBehavior = () => { throw new Error('sync config failure') }
  let skinsBehavior = () => Promise.reject(new Error('skins failure'))
  let mainBehavior = () => Promise.reject(new Error('main failure'))

  const testErrorModule = await loadM3Modules({
    window: {
      URL,
      Number,
      CLIENT_VERSION: 'DEVELOP',
      console: {
        ...console,
        error: (...args) => consoleErrors.push(args),
      },
    },
  })
  const rm = testErrorModule.resManager
  const toastCalls = []
  testErrorModule.appUiBridge.setHandler({
    showToast: msg => toastCalls.push(msg),
    showConfirm: () => {},
  })

  rm.setRuntimeAdapterForTest({
    registerVersionController: vcs => vcsCalls.push(vcs),
    loadConfig: (url, rootPath) => {
      loadConfigCalls.push([url, rootPath])
      return configBehavior()
    },
    getResByUrl: url => {
      getResByUrlCalls.push(url)
      return skinsBehavior()
    },
    loadGroup: name => {
      loadGroupCalls.push(name)
      return mainBehavior()
    },
  })

  try {
    assert.equal(rm.checkIsConfigLoaded(), false)
    assert.equal(rm.checkIsLegacySkinsLoaded(), false)
    assert.equal(rm.checkIsLoadedMainResource(), false)

    // 1. ensureConfigLoaded: sync throw clears in-flight slot; VCS registered only once
    await assert.rejects(() => rm.ensureConfigLoaded(), /sync config failure/)
    assert.equal(vcsCalls.length, 1)
    assert.equal(loadConfigCalls.length, 1)
    assert.deepEqual([...loadConfigCalls[0]], ['default.res.json', 'resource/'])
    assert.equal(rm.checkIsConfigLoaded(), false)

    // Async rejection also clears in-flight slot and deduplicates concurrent callers
    const configFailReason = new Error('async config failure')
    const configDeferred1 = createDeferred()
    configBehavior = () => configDeferred1.promise
    const c1 = rm.ensureConfigLoaded()
    const c2 = rm.ensureConfigLoaded()
    assert.equal(loadConfigCalls.length, 2)
    assert.equal(vcsCalls.length, 1)
    configDeferred1.reject(configFailReason)
    const [cr1, cr2] = await Promise.allSettled([c1, c2])
    assert.equal(cr1.status, 'rejected')
    assert.equal(cr1.reason, configFailReason)
    assert.equal(cr2.status, 'rejected')
    assert.equal(cr2.reason, configFailReason)
    assert.equal(rm.checkIsConfigLoaded(), false)

    // Retry succeeds and is idempotent
    const configDeferred2 = createDeferred()
    configBehavior = () => configDeferred2.promise
    const c3 = rm.ensureConfigLoaded()
    const c4 = rm.ensureConfigLoaded()
    assert.equal(loadConfigCalls.length, 3)
    assert.equal(vcsCalls.length, 1)
    configDeferred2.resolve()
    await Promise.all([c3, c4])
    assert.equal(rm.checkIsConfigLoaded(), true)
    assert.equal(rm.checkIsLegacySkinsLoaded(), false)
    assert.equal(rm.checkIsLoadedMainResource(), false)
    await rm.ensureConfigLoaded()
    assert.equal(loadConfigCalls.length, 3)

    // 2. ensureLegacySkinsLoaded: failure does not pollute config; retry populates key & selfSkinName
    const skinsDeferredFail = createDeferred()
    skinsBehavior = () => skinsDeferredFail.promise
    const s1 = rm.ensureLegacySkinsLoaded()
    const s2 = rm.ensureLegacySkinsLoaded()
    await Promise.resolve()
    assert.equal(getResByUrlCalls.length, 1)
    assert.equal(getResByUrlCalls[0], 'resource/AllSkins.json')
    const skinsError = new Error('skins network failure')
    skinsDeferredFail.reject(skinsError)
    const [sr1, sr2] = await Promise.allSettled([s1, s2])
    assert.equal(sr1.status, 'rejected')
    assert.equal(sr1.reason, skinsError)
    assert.equal(sr2.status, 'rejected')
    assert.equal(sr2.reason, skinsError)
    assert.equal(rm.checkIsConfigLoaded(), true)
    assert.equal(rm.checkIsLegacySkinsLoaded(), false)

    const sampleSkin = { selfSkinName: 'SampleSelfSkin', className: 'Group' }
    skinsBehavior = async () => ({ SampleKey: sampleSkin })
    await rm.ensureLegacySkinsLoaded()
    assert.equal(rm.checkIsLegacySkinsLoaded(), true)
    assert.equal(rm.getSkin('SampleKey'), sampleSkin)
    assert.equal(rm.getSkin('SampleSelfSkin'), sampleSkin)
    assert.equal(getResByUrlCalls.length, 2)
    await rm.ensureLegacySkinsLoaded()
    assert.equal(getResByUrlCalls.length, 2)

    // 3. ensureLegacyMainGroupLoaded: failure logs error, rejects original reason, never calls showToast
    const mainError = new Error('bg_002 load failed')
    const mainDeferredFail = createDeferred()
    mainBehavior = () => mainDeferredFail.promise
    const m1 = rm.ensureLegacyMainGroupLoaded()
    const m2 = rm.ensureLegacyMainGroupLoaded()
    await Promise.resolve()
    assert.equal(loadGroupCalls.length, 1)
    assert.equal(loadGroupCalls[0], 'main')
    mainDeferredFail.reject(mainError)
    const [mr1, mr2] = await Promise.allSettled([m1, m2])
    assert.equal(mr1.status, 'rejected')
    assert.equal(mr1.reason, mainError)
    assert.equal(mr2.status, 'rejected')
    assert.equal(mr2.reason, mainError)
    assert.equal(toastCalls.length, 0)
    assert.equal(consoleErrors.some(args => args.includes(mainError)), true)
    assert.equal(rm.checkIsConfigLoaded(), true)
    assert.equal(rm.checkIsLegacySkinsLoaded(), true)
    assert.equal(rm.checkIsLoadedMainResource(), false)

    mainBehavior = async () => undefined
    await rm.ensureLegacyMainGroupLoaded()
    assert.equal(rm.checkIsLoadedMainResource(), true)
    assert.equal(loadGroupCalls.length, 2)
    await rm.ensureLegacyMainGroupLoaded()
    assert.equal(loadGroupCalls.length, 2)
  } finally {
    testErrorModule.appUiBridge.resetHandler()
    rm.resetForTest()
  }
})

test('EgretHost boot & staged readiness decouple board chain from legacy skins/main and recover on errors', async () => {
  const { egret, egretHost, resManager } = await loadM3Modules()
  const events = []
  const fakeStage = { name: 'stage' }
  const fakePlayer = { canvas: {}, webTouchHandler: {} }
  let capturedOptions = null
  let runEgretImpl = () => { throw new Error('runEgret boom') }
  let configImpl = async () => { events.push('loadConfig') }
  let skinsImpl = async () => { events.push('loadSkins') }
  let mainImpl = async () => { events.push('loadMain') }

  resManager.setRuntimeAdapterForTest({
    registerVersionController: () => events.push('registerVcs'),
    loadConfig: () => configImpl(),
    getResByUrl: async () => {
      await skinsImpl()
      return { SkinA: { selfSkinName: 'SkinASelf' } }
    },
    loadGroup: () => mainImpl(),
  })

  egretHost.setRuntimeAdapterForTest({
    runEgret: options => {
      capturedOptions = options
      return runEgretImpl(options)
    },
    queryWebPlayer: () => {
      events.push('queryWebPlayer')
      return fakePlayer
    },
    initStageManager: stage => {
      events.push(['initStageManager', stage])
      assert.equal(egretHost.getWebPlayer(), fakePlayer)
    },
    getDevicePixelRatio: () => 2,
  })

  try {
    assert.equal(egretHost.isBooted(), false)
    assert.deepEqual({ ...egretHost.getSnapshot() }, {
      isBooted: false,
      isConfigLoaded: false,
      isLegacySkinsLoaded: false,
      isLegacyMainLoaded: false,
      activeRenderLeaseCount: 0,
      isRenderLoopAttached: false,
      webglContextState: 'ok',
      contextLostCount: 0,
      contextRestoredCount: 0,
      revision: 0,
    })

    // Sync throw in runEgret clears in-flight state
    await assert.rejects(() => egretHost.boot(), /runEgret boom/)
    assert.equal(egretHost.isBooted(), false)

    // Missing ADDED_TO_STAGE rejects and clears in-flight state
    runEgretImpl = () => undefined
    await assert.rejects(() => egretHost.boot(), /stage was not attached/)
    assert.equal(egretHost.isBooted(), false)

    // Concurrent boot calls deduplicate via in-flight promise
    const bootDeferred = createDeferred()
    let runCount = 0
    runEgretImpl = async options => {
      ++runCount
      await bootDeferred.promise
      attachFakeStageOnEntryClass(egret, options.entryClass, fakeStage)
    }
    const b1 = egretHost.boot()
    const b2 = egretHost.boot()
    assert.equal(runCount, 1)
    bootDeferred.resolve()
    const [stage1, stage2] = await Promise.all([b1, b2])
    assert.equal(stage1, fakeStage)
    assert.equal(stage2, fakeStage)
    assert.equal(egretHost.isBooted(), true)
    assert.equal(capturedOptions.renderMode, 'webgl')
    assert.equal(capturedOptions.audioType, 0)
    assert.equal(capturedOptions.externalTicker, true)
    assert.equal(capturedOptions.calculateCanvasScaleFactor({ backingStorePixelRatio: 2 }), 1)
    assert.equal(capturedOptions.calculateCanvasScaleFactor({ webkitBackingStorePixelRatio: 1 }), 2)
    assert.deepEqual(events.slice(0, 2), ['queryWebPlayer', ['initStageManager', fakeStage]])

    // ensureBoardReady deduplicates concurrent callers and loads default.res.json ONLY (no skins, no main)
    const boardDeferred = createDeferred()
    configImpl = async () => {
      events.push('loadConfig')
      await boardDeferred.promise
    }
    const board1 = egretHost.ensureBoardReady()
    const board2 = egretHost.ensureBoardReady()
    assert.equal(board1, board2)
    boardDeferred.resolve()
    await Promise.all([board1, board2])
    assert.equal(egretHost.getSnapshot().isBooted, true)
    assert.equal(egretHost.getSnapshot().isConfigLoaded, true)
    assert.equal(egretHost.getSnapshot().isLegacySkinsLoaded, false)
    assert.equal(egretHost.getSnapshot().isLegacyMainLoaded, false)
    assert.deepEqual(events.slice(2), ['registerVcs', 'loadConfig'])

    // ensureLegacyUiReady deduplicates concurrent callers; failure keeps board ready; retry only retries skins
    events.length = 0
    const skinsFailDeferred = createDeferred()
    skinsImpl = async () => {
      events.push('loadSkinsFail')
      await skinsFailDeferred.promise
      throw new Error('skins oops')
    }
    const ui1 = egretHost.ensureLegacyUiReady()
    const ui2 = egretHost.ensureLegacyUiReady()
    assert.equal(ui1, ui2)
    skinsFailDeferred.reject(new Error('skins oops'))
    const [uiRes1, uiRes2] = await Promise.allSettled([ui1, ui2])
    assert.equal(uiRes1.status, 'rejected')
    assert.match(String(uiRes1.reason), /skins oops/)
    assert.equal(uiRes2.status, 'rejected')
    assert.match(String(uiRes2.reason), /skins oops/)
    assert.equal(egretHost.getSnapshot().isBooted, true)
    assert.equal(egretHost.getSnapshot().isConfigLoaded, true)
    assert.equal(egretHost.getSnapshot().isLegacySkinsLoaded, false)
    assert.equal(egretHost.getSnapshot().isLegacyMainLoaded, false)
    assert.deepEqual(events, ['loadSkinsFail'])

    events.length = 0
    skinsImpl = async () => { events.push('loadSkinsOk') }
    await egretHost.ensureLegacyUiReady()
    assert.equal(egretHost.getSnapshot().isLegacySkinsLoaded, true)
    assert.equal(egretHost.getSnapshot().isLegacyMainLoaded, false)
    assert.deepEqual(events, ['loadSkinsOk'])

    // ensureLegacyMainResourcesReady deduplicates concurrent callers; failure keeps board + skins ready; retry succeeds
    events.length = 0
    const mainFailDeferred = createDeferred()
    mainImpl = async () => {
      events.push('loadMainFail')
      await mainFailDeferred.promise
      throw new Error('main oops')
    }
    const main1 = egretHost.ensureLegacyMainResourcesReady()
    const main2 = egretHost.ensureLegacyMainResourcesReady()
    assert.equal(main1, main2)
    mainFailDeferred.reject(new Error('main oops'))
    const [mainRes1, mainRes2] = await Promise.allSettled([main1, main2])
    assert.equal(mainRes1.status, 'rejected')
    assert.match(String(mainRes1.reason), /main oops/)
    assert.equal(mainRes2.status, 'rejected')
    assert.match(String(mainRes2.reason), /main oops/)
    assert.equal(egretHost.getSnapshot().isBooted, true)
    assert.equal(egretHost.getSnapshot().isConfigLoaded, true)
    assert.equal(egretHost.getSnapshot().isLegacySkinsLoaded, true)
    assert.equal(egretHost.getSnapshot().isLegacyMainLoaded, false)

    mainImpl = async () => { events.push('loadMainOk') }
    await egretHost.ensureLegacyMainResourcesReady()
    assert.equal(egretHost.getSnapshot().isLegacyMainLoaded, true)
    assert.deepEqual(events, ['loadMainFail', 'loadMainOk'])

    // Fast-path refreshes snapshot if ResManager was warmed directly outside EgretHost
    egretHost.resetForTest()
    resManager.resetForTest()
    resManager.setRuntimeAdapterForTest({
      registerVersionController: () => {},
      loadConfig: async () => {},
      getResByUrl: async () => ({}),
      loadGroup: async () => {},
    })
    egretHost.setRuntimeAdapterForTest({
      runEgret: options => {
        attachFakeStageOnEntryClass(egret, options.entryClass, fakeStage)
      },
      queryWebPlayer: () => fakePlayer,
      initStageManager: () => {},
    })
    await egretHost.boot()
    assert.equal(egretHost.getSnapshot().isConfigLoaded, false)
    await resManager.ensureConfigLoaded()
    assert.equal(resManager.checkIsConfigLoaded(), true)
    assert.equal(egretHost.getSnapshot().isConfigLoaded, false)
    await egretHost.ensureBoardReady()
    assert.equal(egretHost.getSnapshot().isConfigLoaded, true)
  } finally {
    egretHost.resetForTest()
    resManager.resetForTest()
  }
})

test('EgretHost render leases attach/detach FrameScheduler render phase, preserve phase order, and handle pre-boot leases', async () => {
  const { egret, frameScheduler, egretHost, resManager } = await loadM3Modules()
  const clock = createManualClock(100)
  frameScheduler.setClockAdapterForTest(clock.adapter)

  const order = []
  let tickCount = 0
  const fakeStage = { name: 'stage' }

  egretHost.setRuntimeAdapterForTest({
    runEgret: options => {
      attachFakeStageOnEntryClass(egret, options.entryClass, fakeStage)
    },
    queryWebPlayer: () => null,
    initStageManager: () => {},
    tickEgret: () => {
      ++tickCount
      order.push('render:egret')
    },
  })

  const hUpdate = frameScheduler.startFrameLoop(() => order.push('update'), { phase: 'update' })
  const hPreRender = frameScheduler.startFrameLoop(() => order.push('preRender'), { phase: 'preRender' })

  try {
    // Pre-boot lease: tracked in count, NOT attached until booted
    const releasePreBoot = egretHost.acquireRenderLease('pre-boot')
    assert.equal(egretHost.getSnapshot().activeRenderLeaseCount, 1)
    assert.equal(egretHost.getSnapshot().isRenderLoopAttached, false)
    assert.deepEqual([...egretHost.getActiveRenderLeaseOwners()], ['pre-boot'])

    // Step frame before boot: tickEgret must NOT run
    clock.stepFrame()
    assert.deepEqual(order, ['update', 'preRender'])
    assert.equal(tickCount, 0)

    // Boot attaches the render loop immediately because lease count > 0
    order.length = 0
    await egretHost.boot()
    assert.equal(egretHost.getSnapshot().isBooted, true)
    assert.equal(egretHost.getSnapshot().isRenderLoopAttached, true)
    clock.stepFrame()
    assert.deepEqual(order, ['update', 'preRender', 'render:egret'])
    assert.equal(tickCount, 1)

    // Multiple leases (including duplicate owner names) run tickEgret once per frame
    const releaseA = egretHost.acquireRenderLease('board')
    const releaseB = egretHost.acquireRenderLease('board')
    assert.equal(egretHost.getSnapshot().activeRenderLeaseCount, 3)
    assert.deepEqual([...egretHost.getActiveRenderLeaseOwners()], ['pre-boot', 'board', 'board'])
    order.length = 0
    clock.stepFrame()
    assert.deepEqual(order, ['update', 'preRender', 'render:egret'])
    assert.equal(tickCount, 2)

    // Releasing duplicate owner removes only one lease
    releaseA()
    assert.equal(egretHost.getSnapshot().activeRenderLeaseCount, 2)
    assert.equal(egretHost.getSnapshot().isRenderLoopAttached, true)
    const revBeforeDupRelease = egretHost.getSnapshot().revision
    releaseA() // idempotent
    assert.equal(egretHost.getSnapshot().activeRenderLeaseCount, 2)
    assert.equal(egretHost.getSnapshot().revision, revBeforeDupRelease)

    // Release remaining leases -> detaches render loop immediately
    releasePreBoot()
    releaseB()
    assert.equal(egretHost.getSnapshot().activeRenderLeaseCount, 0)
    assert.equal(egretHost.getSnapshot().isRenderLoopAttached, false)
    assert.deepEqual([...egretHost.getActiveRenderLeaseOwners()], [])
    order.length = 0
    clock.stepFrame()
    assert.deepEqual(order, ['update', 'preRender'])
    assert.equal(tickCount, 2)

    // Re-acquiring after 0 re-attaches cleanly
    const releaseC = egretHost.acquireRenderLease('map-preview')
    assert.equal(egretHost.getSnapshot().isRenderLoopAttached, true)
    order.length = 0
    clock.stepFrame()
    assert.deepEqual(order, ['update', 'preRender', 'render:egret'])
    assert.equal(tickCount, 3)

    // Release last lease and cancel all FrameScheduler loops -> 0 pending frames
    releaseC()
    hUpdate.cancel()
    hPreRender.cancel()
    assert.equal(clock.getPendingCount(), 0)
  } finally {
    hUpdate.cancel()
    hPreRender.cancel()
    egretHost.resetForTest()
    resManager.resetForTest()
    frameScheduler.resetForTest()
  }
})

test('EgretHost snapshots are frozen, revisions increment monotonically, and subscribe/unsubscribe is safe and idempotent', async () => {
  const { egret, frameScheduler, egretHost, resManager } = await loadM3Modules()
  const clock = createManualClock(0)
  frameScheduler.setClockAdapterForTest(clock.adapter)

  const seen = []
  let unsubSelf = () => {}
  const unsub1 = egretHost.subscribe(snapshot => {
    seen.push(snapshot)
    if (snapshot.revision === 1) {
      unsubSelf()
      unsubSelf()
    }
  })
  unsubSelf = egretHost.subscribe(snapshot => {
    seen.push({ fromSecond: snapshot.revision })
  })

  resManager.setRuntimeAdapterForTest({
    registerVersionController: () => {},
    loadConfig: async () => {},
    getResByUrl: async () => ({}),
    loadGroup: async () => {},
  })
  egretHost.setRuntimeAdapterForTest({
    runEgret: options => {
      attachFakeStageOnEntryClass(egret, options.entryClass, { name: 'stage' })
    },
    queryWebPlayer: () => null,
    initStageManager: () => {},
  })

  try {
    const s0 = egretHost.getSnapshot()
    assert.equal(Object.isFrozen(s0), true)
    assert.equal(s0.revision, 0)

    await egretHost.boot()
    await egretHost.boot() // idempotent, no extra notification

    const release = egretHost.acquireRenderLease('war-board')
    release()
    release() // idempotent, no extra notification

    // Unsubscribing before final state change stops delivery
    unsub1()
    await egretHost.ensureBoardReady()

    const revisions = seen
      .filter(item => typeof item.revision === 'number')
      .map(item => item.revision)
    assert.deepEqual(revisions, [1, 2, 3])
    assert.equal(seen.every(item => (typeof item.revision !== 'number') || Object.isFrozen(item)), true)
    // Second listener unsubscribed during revision 1 before being notified for revision 1 or later
    assert.deepEqual(
      seen.filter(item => 'fromSecond' in item),
      [],
    )
    assert.equal(egretHost.getSnapshot().revision, 4)
    assert.equal(egretHost.getSnapshot().isConfigLoaded, true)
    assert.equal(clock.getPendingCount(), 0)
  } finally {
    unsub1()
    unsubSelf()
    egretHost.resetForTest()
    resManager.resetForTest()
    frameScheduler.resetForTest()
  }
})

test('EgretHost forwards boot screenAdapterMode options, coalesces concurrent boot mode, and forwards setScreenAdapterMode', async () => {
  const load = await loadBoardInternalModules()
  const [egret, egretHost, stageManager] = await Promise.all([
    load(path.join(srcDir, 'egret', 'Egret.ts')),
    load(path.join(srcDir, 'stages', 'EgretHost.ts')),
    load(path.join(srcDir, 'stages', 'StageManager.ts')),
  ])

  const fakeStage = { name: 'stage' }
  const initCalls = []
  const modeCalls = []
  let runCount = 0

  try {
    // 1. Default adapter forwards setScreenAdapterMode to Stages_StageManager
    stageManager.resetForTest()
    assert.equal(stageManager.getScreenAdapterMode(), 'legacyScaled')
    egretHost.setScreenAdapterMode('viewport')
    assert.equal(stageManager.getScreenAdapterMode(), 'viewport')
    egretHost.setScreenAdapterMode('legacyScaled')
    assert.equal(stageManager.getScreenAdapterMode(), 'legacyScaled')

    // 2. boot() with no options passes undefined to initStageManager
    egretHost.setRuntimeAdapterForTest({
      runEgret: options => {
        ++runCount
        attachFakeStageOnEntryClass(egret, options.entryClass, fakeStage)
      },
      queryWebPlayer: () => null,
      initStageManager: (stage, options) => initCalls.push({ stage, options }),
      setScreenAdapterMode: mode => modeCalls.push(mode),
    })

    await egretHost.boot()
    assert.equal(runCount, 1)
    assert.equal(initCalls.length, 1)
    assert.equal(initCalls[0].stage, fakeStage)
    assert.equal(initCalls[0].options, undefined)
    assert.deepEqual(modeCalls, [])

    // 3. Already-booted boot() is a no-op; boot({ screenAdapterMode }) calls setScreenAdapterMode without re-running runEgret
    await egretHost.boot()
    assert.equal(runCount, 1)
    assert.deepEqual(modeCalls, [])

    await egretHost.boot({ screenAdapterMode: 'viewport' })
    assert.equal(runCount, 1)
    assert.deepEqual(modeCalls, ['viewport'])

    // 4. Direct setScreenAdapterMode forwards to runtime adapter
    egretHost.setScreenAdapterMode('legacyScaled')
    assert.deepEqual(modeCalls, ['viewport', 'legacyScaled'])

    // 5. boot({ screenAdapterMode: 'viewport' }) forwards options on fresh boot
    egretHost.resetForTest()
    initCalls.length = 0
    modeCalls.length = 0
    runCount = 0
    egretHost.setRuntimeAdapterForTest({
      runEgret: options => {
        ++runCount
        attachFakeStageOnEntryClass(egret, options.entryClass, fakeStage)
      },
      queryWebPlayer: () => null,
      initStageManager: (stage, options) => initCalls.push({ stage, options }),
      setScreenAdapterMode: mode => modeCalls.push(mode),
    })

    await egretHost.boot({ screenAdapterMode: 'viewport' })
    assert.equal(runCount, 1)
    assert.equal(initCalls.length, 1)
    assert.deepEqual({ ...initCalls[0].options }, { screenAdapterMode: 'viewport' })
    assert.deepEqual(modeCalls, [])

    // 6. Concurrent boot() + boot({ screenAdapterMode: 'viewport' }) coalesces and passes viewport
    egretHost.resetForTest()
    initCalls.length = 0
    modeCalls.length = 0
    runCount = 0
    const bootDeferred = createDeferred()
    egretHost.setRuntimeAdapterForTest({
      runEgret: async options => {
        ++runCount
        await bootDeferred.promise
        attachFakeStageOnEntryClass(egret, options.entryClass, fakeStage)
      },
      queryWebPlayer: () => null,
      initStageManager: (stage, options) => initCalls.push({ stage, options }),
      setScreenAdapterMode: mode => modeCalls.push(mode),
    })

    const p1 = egretHost.boot()
    const p2 = egretHost.boot({ screenAdapterMode: 'viewport' })
    assert.equal(p1, p2)
    assert.equal(runCount, 1)
    bootDeferred.resolve()
    await Promise.all([p1, p2])
    assert.equal(initCalls.length, 1)
    assert.deepEqual({ ...initCalls[0].options }, { screenAdapterMode: 'viewport' })
    assert.deepEqual(modeCalls, [])

    // 7. Calling setScreenAdapterMode while boot({ screenAdapterMode }) is in-flight overrides pending boot mode
    egretHost.resetForTest()
    initCalls.length = 0
    modeCalls.length = 0
    runCount = 0
    const bootDeferred2 = createDeferred()
    egretHost.setRuntimeAdapterForTest({
      runEgret: async options => {
        ++runCount
        await bootDeferred2.promise
        attachFakeStageOnEntryClass(egret, options.entryClass, fakeStage)
      },
      queryWebPlayer: () => null,
      initStageManager: (stage, options) => initCalls.push({ stage, options }),
      setScreenAdapterMode: mode => modeCalls.push(mode),
    })

    const p3 = egretHost.boot({ screenAdapterMode: 'legacyScaled' })
    egretHost.setScreenAdapterMode('viewport')
    assert.deepEqual(modeCalls, ['viewport'])
    bootDeferred2.resolve()
    await p3
    assert.equal(runCount, 1)
    assert.equal(initCalls.length, 1)
    assert.deepEqual({ ...initCalls[0].options }, { screenAdapterMode: 'viewport' })
  } finally {
    egretHost.resetForTest()
    stageManager.resetForTest()
  }
})

test('EgretHost writes isCanvasActive directly to CanvasSurfaceBridge on lease transitions and resetForTest', async () => {
  const load = await loadBoardInternalModules()
  const [egretHost, surfaceBridge] = await Promise.all([
    load(path.join(srcDir, 'stages', 'EgretHost.ts')),
    load(path.join(srcDir, 'uiBridges', 'CanvasSurfaceBridge.ts')),
  ])

  egretHost.resetForTest()
  surfaceBridge.resetForTest()

  try {
    assert.equal(surfaceBridge.getSnapshot().isCanvasActive, false)

    // First lease activates CanvasSurfaceBridge without DomHost installed.
    const releaseA = egretHost.acquireRenderLease('board')
    assert.equal(surfaceBridge.getSnapshot().isCanvasActive, true)

    // Second lease keeps it active; releasing first keeps it active.
    const releaseB = egretHost.acquireRenderLease('map-preview')
    assert.equal(surfaceBridge.getSnapshot().isCanvasActive, true)
    releaseA()
    assert.equal(surfaceBridge.getSnapshot().isCanvasActive, true)

    // Releasing final lease deactivates it.
    releaseB()
    assert.equal(surfaceBridge.getSnapshot().isCanvasActive, false)

    // resetForTest() clears active lease state on CanvasSurfaceBridge even if unreleased.
    egretHost.acquireRenderLease('unreleased')
    assert.equal(surfaceBridge.getSnapshot().isCanvasActive, true)
    egretHost.resetForTest()
    assert.equal(surfaceBridge.getSnapshot().isCanvasActive, false)

    // Custom setCanvasActive hook receives only edge transitions plus false on resetForTest().
    const calls = []
    egretHost.setRuntimeAdapterForTest({
      setCanvasActive: isActive => calls.push(isActive),
    })
    const release1 = egretHost.acquireRenderLease('one')
    const release2 = egretHost.acquireRenderLease('two')
    release1()
    release2()
    assert.deepEqual(calls, [true, false])

    egretHost.acquireRenderLease('three')
    egretHost.resetForTest()
    assert.deepEqual(calls, [true, false, true, false])
  } finally {
    egretHost.resetForTest()
    surfaceBridge.resetForTest()
  }
})

test('Egret_Res.ResourceConfig dynamic subkey fallback guards empty config, skips explicit #, and is wired/cleared by ResManager', async () => {
  const load = await loadBoardInternalModules()
  const [egretRes, resManager] = await Promise.all([
    load(path.join(srcDir, 'egret', 'Res.ts')),
    load(path.join(srcDir, 'ResManager.ts')),
  ])
  const config = egretRes.getConfig()
  const unitKey = 'unit_res01_ver01_type00_state00_act00_skin01_frame00'
  const tileBuffKey = 'tileBuff_res02_ver00_type0001_state00'
  const tileDecoKey = 'tileDecoration_res02_ver00_theme00_type00_state00_shape00_skin00_frame00'
  const legacyKey = 'v01_c03_t99_s02_f01'
  const unregisteredKey = 'tileBase_res99_ver99_theme00_type00_state00_shape00_skin00_frame00'

  const unitRes = { name: 'unit_res01_ver01_json', type: 'sheet', url: 'assets/texture/unit/unit_res01_ver01.json', root: 'resource/' }
  const tileObjRes = { name: 'tileObject_res02_ver00_json', type: 'sheet', url: 'assets/texture/tileObject/tileObject_res02_ver00.json', root: 'resource/' }
  const tileDecoRes = { name: 'tileDecoration_res02_ver00_json', type: 'sheet', url: 'assets/texture/tileDecoration/tileDecoration_res02_ver00.json', root: 'resource/' }
  const fsMap = {
    unit_res01_ver01_json: unitRes,
    tileObject_res02_ver00_json: tileObjRes,
    tileDecoration_res02_ver00_json: tileDecoRes,
  }
  const populateConfig = () => {
    config.config = {
      alias: {
        [legacyKey]: `unit_res01_ver01_json#${legacyKey}`,
      },
      groups: {},
      resourceRoot: 'resource/',
      mergeSelector: null,
      fileSystem: {
        getFile: filename => fsMap[filename],
        addFile: () => {},
        removeFile: () => {},
        profile: () => {},
      },
      loadGroup: [],
    }
  }

  try {
    // 1. Null-config guard before loadConfig (both config undefined and fileSystem null)
    config.config = undefined
    assert.equal(egretRes.hasRes(unitKey), false)
    assert.equal(config.getResourceWithSubkey(unitKey), null)
    config.config = {
      alias: {},
      groups: {},
      resourceRoot: 'resource/',
      mergeSelector: null,
      fileSystem: null,
      loadGroup: [],
    }
    assert.equal(egretRes.hasRes(unitKey), false)
    assert.equal(config.getResourceWithSubkey(unitKey), null)

    // 2. setDynamicSubkeyResolver / getDynamicSubkeyResolver round-trip
    const dummyResolver = () => null
    config.setDynamicSubkeyResolver(dummyResolver)
    assert.equal(config.getDynamicSubkeyResolver(), dummyResolver)
    config.setDynamicSubkeyResolver(null)
    assert.equal(config.getDynamicSubkeyResolver(), null)

    // 3. Failed ensureConfigLoaded() must not register the dynamic resolver
    resManager.setRuntimeAdapterForTest({
      registerVersionController: () => {},
      loadConfig: async () => {
        throw new Error('config failed')
      },
    })
    await assert.rejects(() => resManager.ensureConfigLoaded(), /config failed/)
    assert.equal(config.getDynamicSubkeyResolver(), null)

    // 4. Successful ensureConfigLoaded() wires VisualAssets_SpriteManifest.resolveBoardSheetName into Egret_Res
    resManager.resetForTest()
    resManager.setRuntimeAdapterForTest({
      registerVersionController: () => {},
      loadConfig: async () => {
        populateConfig()
      },
    })
    await resManager.ensureConfigLoaded()
    assert.equal(typeof config.getDynamicSubkeyResolver(), 'function')

    assert.equal(egretRes.hasRes(unitKey), true)
    assert.deepEqual({ ...config.getResourceWithSubkey(unitKey) }, {
      r: unitRes,
      key: 'unit_res01_ver01_json',
      subkey: unitKey,
    })
    assert.deepEqual({ ...config.getResourceWithSubkey(tileBuffKey) }, {
      r: tileObjRes,
      key: 'tileObject_res02_ver00_json',
      subkey: tileBuffKey,
    })
    assert.deepEqual({ ...config.getResourceWithSubkey(tileDecoKey) }, {
      r: tileDecoRes,
      key: 'tileDecoration_res02_ver00_json',
      subkey: tileDecoKey,
    })
    assert.deepEqual({ ...config.getResourceWithSubkey(legacyKey) }, {
      r: unitRes,
      key: 'unit_res01_ver01_json',
      subkey: legacyKey,
    })
    assert.equal(egretRes.hasRes(unregisteredKey), false)

    // Explicit '#' syntax resolves directly when sheet exists, and skips dynamic resolver when missing
    const originalResolver = config.getDynamicSubkeyResolver()
    let dynamicResolverCalls = 0
    config.setDynamicSubkeyResolver(key => {
      ++dynamicResolverCalls
      return originalResolver ? originalResolver(key) : null
    })
    try {
      assert.deepEqual({ ...config.getResourceWithSubkey(`unit_res01_ver01_json#${unitKey}`) }, {
        r: unitRes,
        key: 'unit_res01_ver01_json',
        subkey: unitKey,
      })
      assert.equal(egretRes.hasRes(`missing_sheet#${unitKey}`), false)
      assert.equal(config.getResourceWithSubkey(`missing_sheet#${unitKey}`), null)
      assert.equal(dynamicResolverCalls, 0)
    } finally {
      config.setDynamicSubkeyResolver(originalResolver)
    }

    // getRes delegates subkey lookup through SheetProcessor.getData using dynamic resolution
    const fakeTexture = { id: 'tex-unit-0' }
    const requestedSubkeys = []
    egretRes.getHost().save(unitRes, {
      getTexture: subkey => {
        requestedSubkeys.push(subkey)
        return fakeTexture
      },
    })
    assert.equal(egretRes.getRes(unitKey), fakeTexture)
    assert.deepEqual(requestedSubkeys, [unitKey])

    // 5. resetForTest() clears the registered resolver
    resManager.resetForTest()
    assert.equal(config.getDynamicSubkeyResolver(), null)
    assert.equal(egretRes.hasRes(unitKey), false)

    // 6. Stale in-flight ensureConfigLoaded() interrupted by resetForTest() never re-registers resolver
    const resolverCalls = []
    const loadDeferred = createDeferred()
    resManager.setRuntimeAdapterForTest({
      registerVersionController: () => {},
      loadConfig: () => loadDeferred.promise,
      setDynamicSubkeyResolver: resolver => resolverCalls.push(resolver),
    })
    const staleLoad = resManager.ensureConfigLoaded()
    resManager.resetForTest()
    assert.deepEqual(resolverCalls, [null])
    loadDeferred.resolve()
    await staleLoad
    assert.deepEqual(resolverCalls, [null])
  } finally {
    resManager.resetForTest()
    config.setDynamicSubkeyResolver(null)
    egretRes.getHost().remove(unitRes)
    config.config = undefined
  }
})

test('Egret_Res + ResManager parse real slim default.res.json via LegacyResourceConfigProcessor and resolve board, distinct res02_ver00, and AllSkins static keys', async () => {
  const load = await loadBoardInternalModules()
  const [egretRes, egretProcessor, resManager] = await Promise.all([
    load(path.join(srcDir, 'egret', 'Res.ts')),
    load(path.join(srcDir, 'egret', 'Processor.ts')),
    load(path.join(srcDir, 'ResManager.ts')),
  ])
  const config = egretRes.getConfig()
  const realDefaultResData = JSON.parse(
    readFileSync(path.join(srcDir, 'assets', 'resource', 'default.res.json'), 'utf8'),
  )

  resManager.setRuntimeAdapterForTest({
    registerVersionController: () => {},
    loadConfig: async () => {
      config.config = {
        alias: {},
        groups: {},
        resourceRoot: 'resource/',
        mergeSelector: null,
        fileSystem: null,
        loadGroup: [],
      }
      await egretProcessor.ResProcessorHelper.getLegacyResourceConfigProcessor().onLoadStart(
        {
          load: async () => realDefaultResData,
          save: () => {},
        },
        {
          name: 'default.res.json',
          url: 'default.res.json',
          type: 'legacyResourceConfig',
          root: 'resource/',
        },
      )
    },
  })

  try {
    await resManager.ensureConfigLoaded()
    assert.equal(typeof config.getDynamicSubkeyResolver(), 'function')

    assert.equal(
      config.config.fileSystem.getFile('tileObject_res02_ver00_json')?.url,
      'assets/texture/tileObject/tileObject_res02_ver00.json',
    )
    assert.equal(
      config.config.fileSystem.getFile('tileDecoration_res02_ver00_json')?.url,
      'assets/texture/tileDecoration/tileDecoration_res02_ver00.json',
    )

    const expectedCases = [
      // All 10 standard board prefixes across res01/res02 x ver00/ver01 (including distinct res02_ver00 sheets)
      ['tileBase_res01_ver00_theme00_type01_state00_shape00_skin00_frame00', 'tileBase_res01_ver00_json'],
      ['tileDecoration_res02_ver00_theme00_type01_state00_shape01_skin00_frame00', 'tileDecoration_res02_ver00_json'],
      ['tileObject_res02_ver00_theme00_type15_state00_shape00_skin01_frame00', 'tileObject_res02_ver00_json'],
      ['tileBuff_res02_ver00_type0001_state00', 'tileObject_res02_ver00_json'],
      ['unit_res01_ver01_type00_state00_act00_skin01_frame00', 'unit_res01_ver01_json'],
      ['unitBuff_res02_ver01_type01_state00', 'unit_res02_ver01_json'],
      ['unitHp_res01_ver00_type05_state00', 'unit_res01_ver00_json'],
      ['unitYellowHp_res02_ver01_type05_state00', 'unit_res02_ver01_json'],
      ['unitPromotion_res01_ver01_type02_state00_skin01', 'unit_res01_ver01_json'],
      ['unitState_res02_ver00_type01_state00_skin01', 'unit_res02_ver00_json'],
      // AllSkins.json cross-version & legacy static references
      ['v01_c03_t99_s02_f01', 'unit_res01_ver01_json'],
      ['v01_c03_t99_s02_f02', 'unit_res01_ver01_json'],
      ['v01_c03_t99_s02_f03', 'unit_res01_ver01_json'],
      ['tileObject_res01_ver00_theme00_type17_state00_shape00_skin00_frame00', 'tileObject_res01_ver00_json'],
      ['unit_res01_ver00_type01_state00_act00_skin01_frame01', 'unit_res01_ver00_json'],
      ['unit_res01_ver01_type06_state00_act00_skin01_frame00', 'unit_res01_ver01_json'],
      ['tileObject_res01_ver01_theme00_type16_state00_shape00_skin01_frame01', 'tileObject_res01_ver01_json'],
      // Legacy v00_* and non-board UI assets
      ['v00_c03_t99_s02_f01', 'unit_res01_ver00_json'],
      ['c04_t03_s01_f01', 'common_json'],
      ['coHead0000', 'coHead_json'],
      ['bg_002', 'bg_002'],
    ]

    for (const [key, expectedResourceKey] of expectedCases) {
      assert.equal(egretRes.hasRes(key), true, `Expected Egret_Res.hasRes(${key}) to be true`)
      const resolved = config.getResourceWithSubkey(key)
      assert.ok(resolved, `Expected getResourceWithSubkey(${key}) to resolve`)
      assert.equal(resolved.key, expectedResourceKey, `Unexpected resource key for ${key}`)
      assert.equal(resolved.subkey, expectedResourceKey === key ? '' : key, `Unexpected subkey for ${key}`)
    }

    resManager.resetForTest()
    assert.equal(config.getDynamicSubkeyResolver(), null)
    assert.equal(egretRes.hasRes('tileObject_res02_ver00_theme00_type15_state00_shape00_skin01_frame00'), false)
    assert.equal(egretRes.hasRes('tileDecoration_res02_ver00_theme00_type01_state00_shape01_skin00_frame00'), false)
  } finally {
    resManager.resetForTest()
    config.setDynamicSubkeyResolver(null)
    config.config = undefined
  }
})

function createManualTimers() {
  let nextId = 0
  const timers = new Map()
  return {
    setTimeout(callback, delayMs) {
      const id = ++nextId
      timers.set(id, { callback, delayMs })
      return id
    },
    clearTimeout(id) {
      timers.delete(id)
    },
    getPendingCount() {
      return timers.size
    },
    getPending() {
      return [...timers.entries()].map(([id, entry]) => ({ id, delayMs: entry.delayMs }))
    },
    fireNext() {
      const first = timers.entries().next()
      assert.equal(first.done, false, 'Expected at least one pending timer')
      const [id, entry] = first.value
      timers.delete(id)
      entry.callback()
    },
  }
}

test('EgretHost coordinates WebGL context lifecycle, foreground 8s timeout, background pause, late restore, and redraw/backoff resets', async () => {
  const consoleErrors = []
  const load = await loadBoardInternalModules({
    window: {
      URL,
      Number,
      CLIENT_VERSION: 'DEVELOP',
      console: {
        ...console,
        error: (...args) => consoleErrors.push(args),
      },
    },
  })
  const [egret, egretHost, surfaceBridge, frameScheduler] = await Promise.all([
    load(path.join(srcDir, 'egret', 'Egret.ts')),
    load(path.join(srcDir, 'stages', 'EgretHost.ts')),
    load(path.join(srcDir, 'uiBridges', 'CanvasSurfaceBridge.ts')),
    load(path.join(srcDir, 'helpers', 'FrameScheduler.ts')),
  ])

  const clock = createManualClock(0)
  frameScheduler.setClockAdapterForTest(clock.adapter)
  const timers = createManualTimers()
  const fakeStage = { name: 'stage' }
  let isHidden = false
  let attachCount = 0
  let detachCount = 0
  let visAttachCount = 0
  let visDetachCount = 0
  let netAttachCount = 0
  let netDetachCount = 0
  let redrawCount = 0
  let resetFailuresCount = 0
  let tickCount = 0
  let webGlListener = null
  let visHandlers = null
  let netHandler = null
  const observedOrder = []

  egretHost.resetForTest()
  surfaceBridge.resetForTest()
  const unsubSurface = surfaceBridge.subscribe(snap => {
    observedOrder.push({
      source: 'surface',
      state: snap.webglContextState,
      hostState: egretHost.getSnapshot().webglContextState,
    })
  })
  const unsubHost = egretHost.subscribe(snap => {
    observedOrder.push({
      source: 'host',
      state: snap.webglContextState,
      surfaceState: surfaceBridge.getSnapshot().webglContextState,
    })
  })

  egretHost.setRuntimeAdapterForTest({
    runEgret: options => attachFakeStageOnEntryClass(egret, options.entryClass, fakeStage),
    queryWebPlayer: () => null,
    initStageManager: () => {},
    tickEgret: () => { ++tickCount },
    attachWebGlContextListeners: listener => {
      ++attachCount
      webGlListener = listener
      return () => {
        ++detachCount
        webGlListener = null
      }
    },
    addVisibilityListeners: handlers => {
      ++visAttachCount
      visHandlers = handlers
      return () => {
        ++visDetachCount
        visHandlers = null
      }
    },
    addNetworkConnectedListener: handler => {
      ++netAttachCount
      netHandler = handler
      return () => {
        ++netDetachCount
        netHandler = null
      }
    },
    isGameHidden: () => isHidden,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    requestWebGlRedraw: () => { ++redrawCount },
    resetTextureReloadFailures: () => { ++resetFailuresCount },
  })

  try {
    const releaseLease = egretHost.acquireRenderLease('board')
    await egretHost.boot()
    await egretHost.boot()
    assert.equal(attachCount, 1)
    assert.equal(visAttachCount, 1)
    assert.equal(netAttachCount, 1)
    assert.equal(surfaceBridge.getSnapshot().isCanvasActive, true)
    assert.equal(egretHost.getSnapshot().isRenderLoopAttached, true)
    assert.equal(egretHost.getSnapshot().webglContextState, 'ok')
    observedOrder.length = 0

    // Cycle 1: foreground lost -> starts 8000ms timer, keeps render lease / SystemTicker / isCanvasActive intact.
    webGlListener.onContextLost()
    assert.equal(egretHost.getSnapshot().webglContextState, 'lost')
    assert.equal(egretHost.getSnapshot().contextLostCount, 1)
    assert.equal(egretHost.getSnapshot().contextRestoredCount, 0)
    assert.equal(surfaceBridge.getSnapshot().webglContextState, 'lost')
    assert.equal(surfaceBridge.getSnapshot().contextLostCount, 1)
    assert.equal(surfaceBridge.getSnapshot().isCanvasActive, true)
    assert.equal(egretHost.getSnapshot().activeRenderLeaseCount, 1)
    assert.equal(egretHost.getSnapshot().isRenderLoopAttached, true)
    assert.deepEqual(timers.getPending().map(t => t.delayMs), [8000])
    assert.deepEqual(observedOrder, [
      { source: 'surface', state: 'lost', hostState: 'lost' },
      { source: 'host', state: 'lost', surfaceState: 'lost' },
    ])

    // Render loop continues ticking while lost.
    clock.stepFrame()
    assert.equal(tickCount, 1)

    // Duplicate lost is idempotent (no second timer or count bump).
    const revAfterLost1 = egretHost.getSnapshot().revision
    webGlListener.onContextLost()
    assert.equal(egretHost.getSnapshot().revision, revAfterLost1)
    assert.equal(egretHost.getSnapshot().contextLostCount, 1)
    assert.equal(timers.getPendingCount(), 1)

    // Texture reload / network reconnect while lost must NOT trigger redraw, though network resets backoff.
    webGlListener.onTextureReloaded()
    netHandler()
    assert.equal(redrawCount, 0)
    assert.equal(resetFailuresCount, 1)

    // Backgrounding cancels timer; returning to foreground resets backoff and restarts 8000ms timer.
    isHidden = true
    visHandlers.onHidden()
    assert.equal(timers.getPendingCount(), 0)
    isHidden = false
    visHandlers.onShown()
    assert.equal(resetFailuresCount, 2)
    assert.deepEqual(timers.getPending().map(t => t.delayMs), [8000])
    assert.equal(redrawCount, 0)

    // Normal restore cancels timer, bumps restored count, updates CanvasSurfaceBridge, and triggers redraw.
    webGlListener.onContextRestored()
    assert.equal(timers.getPendingCount(), 0)
    assert.equal(egretHost.getSnapshot().webglContextState, 'ok')
    assert.equal(egretHost.getSnapshot().contextLostCount, 1)
    assert.equal(egretHost.getSnapshot().contextRestoredCount, 1)
    assert.equal(surfaceBridge.getSnapshot().webglContextState, 'ok')
    assert.equal(surfaceBridge.getSnapshot().contextRestoredCount, 1)
    assert.equal(redrawCount, 1)

    // Duplicate restored is a no-op.
    webGlListener.onContextRestored()
    assert.equal(egretHost.getSnapshot().contextRestoredCount, 1)
    assert.equal(redrawCount, 1)

    // While ok, onTextureReloaded / GameShown / NetworkConnected trigger redraw (and reset backoff where appropriate).
    webGlListener.onTextureReloaded()
    assert.equal(redrawCount, 2)
    visHandlers.onShown()
    assert.equal(resetFailuresCount, 3)
    assert.equal(redrawCount, 3)
    netHandler()
    assert.equal(resetFailuresCount, 4)
    assert.equal(redrawCount, 4)

    // Cycle 2: lost while hidden starts NO timer until GameShown; 8000ms foreground timeout marks unrecoverable.
    isHidden = true
    webGlListener.onContextLost()
    assert.equal(egretHost.getSnapshot().webglContextState, 'lost')
    assert.equal(egretHost.getSnapshot().contextLostCount, 2)
    assert.equal(timers.getPendingCount(), 0)

    isHidden = false
    visHandlers.onShown()
    assert.equal(resetFailuresCount, 5)
    assert.deepEqual(timers.getPending().map(t => t.delayMs), [8000])

    timers.fireNext()
    assert.equal(egretHost.getSnapshot().webglContextState, 'unrecoverable')
    assert.equal(surfaceBridge.getSnapshot().webglContextState, 'unrecoverable')
    assert.equal(surfaceBridge.getSnapshot().isCanvasActive, true)
    assert.equal(egretHost.getSnapshot().activeRenderLeaseCount, 1)
    assert.equal(consoleErrors.length, 1)

    // While unrecoverable, duplicate restoreFailed / lost / textureReloaded do not regress state or redraw.
    const revUnrec = egretHost.getSnapshot().revision
    webGlListener.onContextRestoreFailed(new Error('still dead'))
    webGlListener.onContextLost()
    webGlListener.onTextureReloaded()
    assert.equal(egretHost.getSnapshot().revision, revUnrec)
    assert.equal(redrawCount, 4)

    // GameShown and NetworkConnected while unrecoverable reset backoff without starting a timer or redrawing.
    const resetFailuresBeforeUnrec = resetFailuresCount
    visHandlers.onShown()
    netHandler()
    assert.equal(resetFailuresCount, resetFailuresBeforeUnrec + 2)
    assert.equal(timers.getPendingCount(), 0)
    assert.equal(redrawCount, 4)

    // Late restore recovers unrecoverable -> ok and triggers redraw.
    webGlListener.onContextRestored()
    assert.equal(egretHost.getSnapshot().webglContextState, 'ok')
    assert.equal(egretHost.getSnapshot().contextLostCount, 2)
    assert.equal(egretHost.getSnapshot().contextRestoredCount, 2)
    assert.equal(surfaceBridge.getSnapshot().webglContextState, 'ok')
    assert.equal(surfaceBridge.getSnapshot().contextRestoredCount, 2)
    assert.equal(redrawCount, 5)

    // Cycle 3: onContextRestoreFailed immediately cancels timer, logs error, sets unrecoverable, and supports late restore.
    webGlListener.onContextLost()
    assert.equal(timers.getPendingCount(), 1)
    const restoreErr = new Error('getContext returned null')
    webGlListener.onContextRestoreFailed(restoreErr)
    assert.equal(timers.getPendingCount(), 0)
    assert.equal(egretHost.getSnapshot().webglContextState, 'unrecoverable')
    assert.equal(surfaceBridge.getSnapshot().webglContextState, 'unrecoverable')
    assert.equal(consoleErrors.some(args => args.includes(restoreErr)), true)
    webGlListener.onContextRestored()
    assert.equal(egretHost.getSnapshot().webglContextState, 'ok')
    assert.equal(egretHost.getSnapshot().contextLostCount, 3)
    assert.equal(egretHost.getSnapshot().contextRestoredCount, 3)
    assert.equal(redrawCount, 6)

    // Cycle 4: timer firing after isGameHidden() flipped to true does NOT mark unrecoverable.
    isHidden = false
    webGlListener.onContextLost()
    assert.equal(timers.getPendingCount(), 1)
    isHidden = true
    timers.fireNext()
    assert.equal(egretHost.getSnapshot().webglContextState, 'lost')
    assert.equal(surfaceBridge.getSnapshot().webglContextState, 'lost')
    webGlListener.onContextRestored()
    assert.equal(egretHost.getSnapshot().webglContextState, 'ok')
    assert.equal(redrawCount, 7)

    // Direct onContextRestoreFailed while ok transitions to unrecoverable without bumping contextLostCount.
    const directLostCount = egretHost.getSnapshot().contextLostCount
    webGlListener.onContextRestoreFailed(new Error('direct-fail'))
    assert.equal(egretHost.getSnapshot().webglContextState, 'unrecoverable')
    assert.equal(egretHost.getSnapshot().contextLostCount, directLostCount)
    webGlListener.onContextRestored()
    assert.equal(egretHost.getSnapshot().webglContextState, 'ok')
    assert.equal(redrawCount, 8)

    // resetForTest clears timers, detaches listeners, ignores stale callbacks, and resets state.
    isHidden = false
    webGlListener.onContextLost()
    assert.equal(timers.getPendingCount(), 1)
    const staleListener = webGlListener
    const staleVisHandlers = visHandlers
    const staleNetHandler = netHandler
    egretHost.resetForTest()
    assert.equal(detachCount, 1)
    assert.equal(visDetachCount, 1)
    assert.equal(netDetachCount, 1)
    assert.equal(timers.getPendingCount(), 0)
    assert.equal(egretHost.getSnapshot().webglContextState, 'ok')
    assert.equal(egretHost.getSnapshot().contextLostCount, 0)
    assert.equal(egretHost.getSnapshot().contextRestoredCount, 0)

    staleListener.onContextLost()
    staleListener.onContextRestored()
    staleListener.onContextRestoreFailed(new Error('stale'))
    staleVisHandlers.onShown()
    staleNetHandler()
    assert.equal(egretHost.getSnapshot().webglContextState, 'ok')
    assert.equal(egretHost.getSnapshot().contextLostCount, 0)
    assert.equal(redrawCount, 8)
    releaseLease()
  } finally {
    unsubSurface()
    unsubHost()
    egretHost.resetForTest()
    surfaceBridge.resetForTest()
    frameScheduler.resetForTest()
  }
})

test('EgretHost default adapter integrates Notifications_Dispatcher, Helpers_Compatibility, CanvasSurfaceBridge, and guarded requestWebGlRedraw', async () => {
  const load = await loadBoardInternalModules()
  const [
    egret,
    egretSys,
    egretWeb,
    egretHost,
    surfaceBridge,
    notifications,
    compatibility,
    frameScheduler,
  ] = await Promise.all([
    load(path.join(srcDir, 'egret', 'Egret.ts')),
    load(path.join(srcDir, 'egret', 'Sys.ts')),
    load(path.join(srcDir, 'egret', 'Web.ts')),
    load(path.join(srcDir, 'stages', 'EgretHost.ts')),
    load(path.join(srcDir, 'uiBridges', 'CanvasSurfaceBridge.ts')),
    load(path.join(srcDir, 'notifications', 'Dispatcher.ts')),
    load(path.join(srcDir, 'helpers', 'Compatibility.ts')),
    load(path.join(srcDir, 'helpers', 'FrameScheduler.ts')),
  ])

  const clock = createManualClock(0)
  frameScheduler.setClockAdapterForTest(clock.adapter)
  const timers = createManualTimers()
  const fakeStage = { name: 'stage' }
  const lifecycleListeners = new Set()
  const previousContextInstance = egretWeb.WebGLRenderContext.instance
  let resetFailuresCount = 0
  let tickCount = 0

  egretWeb.WebGLRenderContext.instance = {
    addContextLifecycleListener(listener) {
      lifecycleListeners.add(listener)
      return () => { lifecycleListeners.delete(listener) }
    },
    resetTextureReloadFailures() {
      ++resetFailuresCount
    },
  }
  egretHost.resetForTest()
  surfaceBridge.resetForTest()
  egretHost.setRuntimeAdapterForTest({
    runEgret: options => attachFakeStageOnEntryClass(egret, options.entryClass, fakeStage),
    queryWebPlayer: () => null,
    initStageManager: () => {},
    tickEgret: () => {
      ++tickCount
      // Re-entrant redraw while already inside tickEgret must not infinite-loop.
      for (const listener of lifecycleListeners) {
        listener.onTextureReloaded?.()
      }
    },
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
  })

  try {
    egretSys.RenderHelper.$requestRenderingFlag = false
    await egretHost.boot()
    assert.equal(lifecycleListeners.size, 1)

    // Without active render lease, GameShown sets $requestRenderingFlag without ticking Egret.
    notifications.dispatch('GameShown')
    assert.equal(resetFailuresCount, 1)
    assert.equal(egretSys.RenderHelper.$requestRenderingFlag, true)
    assert.equal(tickCount, 0)

    // With active render lease, NetworkConnected resets failures and calls tickEgret once (re-entrancy guarded).
    const releaseLease = egretHost.acquireRenderLease('board')
    egretSys.RenderHelper.$requestRenderingFlag = false
    notifications.dispatch('NetworkConnected')
    assert.equal(resetFailuresCount, 2)
    assert.equal(egretSys.RenderHelper.$requestRenderingFlag, true)
    assert.equal(tickCount, 1)

    // Context lost/hidden/shown work via real Notifications_Dispatcher & Helpers_Compatibility.
    const [listener] = lifecycleListeners
    listener.onContextLost()
    assert.equal(surfaceBridge.getSnapshot().webglContextState, 'lost')
    assert.equal(timers.getPendingCount(), 1)
    notifications.dispatch('GameHidden')
    assert.equal(timers.getPendingCount(), 0)
    notifications.dispatch('GameShown')
    assert.equal(timers.getPendingCount(), 1)
    assert.equal(resetFailuresCount, 3)

    // Restore notifies CanvasSurfaceBridge and triggers redraw tick.
    listener.onContextRestored()
    assert.equal(surfaceBridge.getSnapshot().webglContextState, 'ok')
    assert.equal(surfaceBridge.getSnapshot().contextRestoredCount, 1)
    assert.equal(tickCount, 2)

    assert.equal(compatibility.getIsGameHidden(), false)
    releaseLease()
  } finally {
    egretHost.resetForTest()
    surfaceBridge.resetForTest()
    frameScheduler.resetForTest()
    egretWeb.WebGLRenderContext.instance = previousContextInstance
    egretSys.RenderHelper.$requestRenderingFlag = false
  }
})

test('real WebGLRenderContext -> EgretHost -> CanvasSurfaceBridge -> DomHost end-to-end integration across loss, restore, 8s timeout, and late restore', async () => {
  const createFakeElement = tagName => ({
    tagName,
    attributes: {},
    children: [],
    parentNode: null,
    textContent: '',
    type: '',
    onclick: null,
    style: { cssText: '', visibility: '', pointerEvents: '' },
    setAttribute(name, value) {
      this.attributes[name] = value
    },
    appendChild(child) {
      child.parentNode = this
      this.children.push(child)
      return child
    },
    removeChild(child) {
      const idx = this.children.indexOf(child)
      if (idx >= 0) {
        this.children.splice(idx, 1)
        child.parentNode = null
      }
      return child
    },
  })

  const modalRoot = createFakeElement('div')
  modalRoot.id = 'tw-modal-root'
  const egretContainer = createFakeElement('div')
  let seq = 1
  const fakeGl = {
    TEXTURE_2D: 3553,
    RGBA: 6408,
    UNSIGNED_BYTE: 5121,
    DEPTH_TEST: 2929,
    CULL_FACE: 2884,
    BLEND: 3042,
    TEXTURE0: 33984,
    ARRAY_BUFFER: 34962,
    ELEMENT_ARRAY_BUFFER: 34963,
    FRAMEBUFFER: 36160,
    MAX_TEXTURE_SIZE: 3379,
    isContextLost: () => false,
    getParameter: pname => (pname === 3379 ? 4096 : 0),
    getExtension: () => null,
    createBuffer: () => ({ id: `buf-${seq++}` }),
    bindBuffer() {},
    bindFramebuffer() {},
    viewport() {},
    disable() {},
    enable() {},
    colorMask() {},
    activeTexture() {},
  }
  const createFakeCanvas = () => {
    const listeners = new Map()
    return {
      width: 128,
      height: 128,
      style: {},
      addEventListener(type, fn) {
        let list = listeners.get(type)
        if (!list) {
          list = []
          listeners.set(type, list)
        }
        list.push(fn)
      },
      removeEventListener(type, fn) {
        const list = listeners.get(type)
        if (!list) return
        const idx = list.indexOf(fn)
        if (idx >= 0) list.splice(idx, 1)
      },
      dispatchEvent(event) {
        const list = listeners.get(event.type)
        if (!list) return
        for (const fn of list.slice()) fn(event)
      },
      getListenerCount: type => listeners.get(type)?.length ?? 0,
      getContext: type => (type === 'webgl' || type === 'experimental-webgl' ? fakeGl : null),
    }
  }

  const fakeDocument = {
    body: createFakeElement('body'),
    createElement: tag => (tag === 'canvas' ? createFakeCanvas() : createFakeElement(tag)),
    getElementById: id => (id === 'tw-modal-root' ? modalRoot : null),
    querySelector: selector => (selector === '.egret-player' ? egretContainer : null),
    querySelectorAll: () => [],
  }

  const load = await loadBoardInternalModules({
    document: fakeDocument,
    window: {
      URL,
      Number,
      CLIENT_VERSION: 'DEVELOP',
      console: { ...console, error: () => {} },
    },
  })
  const [egret, egretWeb, egretHost, surfaceBridge, domHost, frameScheduler] = await Promise.all([
    load(path.join(srcDir, 'egret', 'Egret.ts')),
    load(path.join(srcDir, 'egret', 'Web.ts')),
    load(path.join(srcDir, 'stages', 'EgretHost.ts')),
    load(path.join(srcDir, 'uiBridges', 'CanvasSurfaceBridge.ts')),
    load(path.join(srcDir, 'stages', 'DomHost.ts')),
    load(path.join(srcDir, 'helpers', 'FrameScheduler.ts')),
  ])

  const clock = createManualClock(0)
  frameScheduler.setClockAdapterForTest(clock.adapter)
  const timers = createManualTimers()
  const fakeStage = { name: 'stage' }
  let tickCount = 0
  const rootBuffer = new egretWeb.WebGLRenderBuffer(128, 128, true)
  const glContext = rootBuffer.context
  const canvas = glContext.surface

  egretHost.resetForTest()
  domHost.resetForTest()
  surfaceBridge.resetForTest()
  egretHost.setRuntimeAdapterForTest({
    runEgret: options => attachFakeStageOnEntryClass(egret, options.entryClass, fakeStage),
    queryWebPlayer: () => null,
    initStageManager: () => {},
    tickEgret: () => { ++tickCount },
    isGameHidden: () => false,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
  })

  try {
    domHost.install()
    const releaseLease = egretHost.acquireRenderLease('board')
    await egretHost.boot()
    assert.equal(surfaceBridge.getSnapshot().isCanvasActive, true)
    assert.equal(egretContainer.style.visibility, 'visible')
    assert.equal(canvas.getListenerCount('webglcontextlost'), 1)
    assert.equal(canvas.getListenerCount('webglcontextrestored'), 1)

    // Cycle 1: real canvas events -> lost (preventDefault, canvas stays active, FrameScheduler keeps ticking) -> restored.
    let prevented1 = 0
    canvas.dispatchEvent({ type: 'webglcontextlost', preventDefault: () => { ++prevented1 } })
    assert.equal(prevented1, 1)
    assert.equal(glContext.contextLost, true)
    assert.equal(surfaceBridge.getSnapshot().webglContextState, 'lost')
    assert.equal(surfaceBridge.getSnapshot().contextLostCount, 1)
    assert.equal(surfaceBridge.getSnapshot().isCanvasActive, true)
    assert.equal(egretContainer.style.visibility, 'visible')
    assert.equal(modalRoot.children.length, 0)
    assert.deepEqual(timers.getPending().map(t => t.delayMs), [8000])

    clock.stepFrame()
    assert.equal(tickCount, 1)

    canvas.dispatchEvent({ type: 'webglcontextrestored' })
    assert.equal(glContext.contextLost, false)
    assert.equal(timers.getPendingCount(), 0)
    assert.equal(surfaceBridge.getSnapshot().webglContextState, 'ok')
    assert.equal(surfaceBridge.getSnapshot().contextLostCount, 1)
    assert.equal(surfaceBridge.getSnapshot().contextRestoredCount, 1)
    assert.equal(tickCount, 2)
    assert.equal(canvas.getListenerCount('webglcontextlost'), 1)
    assert.equal(canvas.getListenerCount('webglcontextrestored'), 1)

    // Cycle 2: lost -> foreground 8000ms timer fires -> #tw-modal-root mounts fallback overlay -> late restore unmounts it.
    let prevented2 = 0
    canvas.dispatchEvent({ type: 'webglcontextlost', preventDefault: () => { ++prevented2 } })
    assert.equal(prevented2, 1)
    assert.equal(surfaceBridge.getSnapshot().contextLostCount, 2)
    timers.fireNext()
    assert.equal(surfaceBridge.getSnapshot().webglContextState, 'unrecoverable')
    assert.equal(surfaceBridge.getSnapshot().isCanvasActive, true)
    assert.equal(modalRoot.children.length, 1)
    assert.equal(modalRoot.children[0].attributes['data-tw-webgl-fallback'], 'true')

    canvas.dispatchEvent({ type: 'webglcontextrestored' })
    assert.equal(surfaceBridge.getSnapshot().webglContextState, 'ok')
    assert.equal(surfaceBridge.getSnapshot().contextLostCount, 2)
    assert.equal(surfaceBridge.getSnapshot().contextRestoredCount, 2)
    assert.equal(surfaceBridge.getSnapshot().isCanvasActive, true)
    assert.equal(modalRoot.children.length, 0)
    assert.equal(tickCount, 3)

    releaseLease()
  } finally {
    glContext.destroy()
    domHost.resetForTest()
    egretHost.resetForTest()
    surfaceBridge.resetForTest()
    frameScheduler.resetForTest()
  }
})

test('ResManager.VersionController serves injected legacy skins URL, errors when missing, resets cleanly, and auto-registers from LegacyUiShell', async () => {
  const errorLogs = []
  const load = await loadBoardInternalModules({
    window: {
      URL,
      Number,
      CLIENT_VERSION: 'DEVELOP',
      console: {
        ...console,
        error: (...args) => errorLogs.push(args),
      },
    },
  })
  const resManager = await load(path.join(srcDir, 'ResManager.ts'))

  let registeredVcs = null
  resManager.setRuntimeAdapterForTest({
    registerVersionController: vcs => {
      registeredVcs = vcs
    },
    loadConfig: async () => {},
  })

  try {
    assert.equal(resManager.getLegacySkinsUrl(), null)
    await resManager.ensureConfigLoaded()
    assert.ok(registeredVcs != null, 'Expected VersionController to be registered')

    // When unregistered, must log an error and return "" (never fall back to Core AssetLoader).
    assert.equal(registeredVcs.getVirtualUrl('resource/AllSkins.json'), '')
    assert.equal(registeredVcs.getVirtualUrl('/resource/AllSkins.json'), '')
    assert.equal(errorLogs.length, 2)
    assert.match(String(errorLogs[0][0]), /legacy skins URL is not registered/i)

    // Non-empty string registers and resolves both leading-slash and bare paths.
    resManager.setLegacySkinsUrl('/assets/AllSkins-abc.json')
    assert.equal(resManager.getLegacySkinsUrl(), '/assets/AllSkins-abc.json')
    assert.equal(registeredVcs.getVirtualUrl('resource/AllSkins.json'), '/assets/AllSkins-abc.json')
    assert.equal(registeredVcs.getVirtualUrl('/resource/AllSkins.json'), '/assets/AllSkins-abc.json')

    // Empty string and null clear the registered URL.
    resManager.setLegacySkinsUrl('')
    assert.equal(resManager.getLegacySkinsUrl(), null)
    resManager.setLegacySkinsUrl('/assets/AllSkins-def.json')
    assert.equal(resManager.getLegacySkinsUrl(), '/assets/AllSkins-def.json')
    resManager.setLegacySkinsUrl(null)
    assert.equal(resManager.getLegacySkinsUrl(), null)

    // resetForTest clears the registered URL.
    resManager.setLegacySkinsUrl('/assets/AllSkins-reset.json')
    resManager.resetForTest()
    assert.equal(resManager.getLegacySkinsUrl(), null)
  } finally {
    resManager.resetForTest()
  }

  // Loading internalLegacy.ts automatically registers the real AllSkins.json URL into ResManager.
  const { loadLegacyInternalModules } = await import('./helpers/load-modules.mjs')
  const loadLegacy = await loadLegacyInternalModules({
    window: {
      URL,
      Number,
      GAME_VERSION: 'Legacy',
    },
  })
  const legacyResManager = await loadLegacy(path.join(srcDir, 'ResManager.ts'))
  const legacyUiShell = await loadLegacy(path.join(srcDir, 'uiBridges', 'LegacyUiShell.ts'))
  const legacyEgretHost = await loadLegacy(path.join(srcDir, 'stages', 'EgretHost.ts'))
  const legacyDomHost = await loadLegacy(path.join(srcDir, 'stages', 'DomHost.ts'))
  const legacyEgret = await loadLegacy(path.join(srcDir, 'egret', 'Egret.ts'))
  try {
    const initialUrl = legacyResManager.getLegacySkinsUrl()
    assert.equal(typeof initialUrl, 'string')
    assert.match(initialUrl, /AllSkins\.json$/)

    // Re-registers after ResManager.resetForTest() on install().
    legacyResManager.resetForTest()
    assert.equal(legacyResManager.getLegacySkinsUrl(), null)
    legacyDomHost.setRuntimeAdapterForTest({
      getEgretContainer: () => null,
    })
    legacyUiShell.install({ mode: 'hybrid', installDomHost: false })
    assert.equal(legacyResManager.getLegacySkinsUrl(), initialUrl)

    // Re-registers after ResManager.resetForTest() on ensureLegacyEmbeddedReady().
    legacyUiShell.uninstallForTest()
    legacyResManager.resetForTest()
    assert.equal(legacyResManager.getLegacySkinsUrl(), null)
    legacyResManager.setRuntimeAdapterForTest({
      registerVersionController: () => {},
      loadConfig: async () => {},
      getResByUrl: async () => ({}),
    })
    const fakeStage = { stageWidth: 960, stageHeight: 540 }
    legacyEgretHost.setRuntimeAdapterForTest({
      runEgret: options => {
        attachFakeStageOnEntryClass(legacyEgret, options.entryClass, fakeStage)
      },
      queryWebPlayer: () => null,
      initStageManager: () => {},
      ensureConfigLoaded: async () => {},
      ensureLegacySkinsLoaded: async () => {},
      addWebGlContextListener: () => () => {},
      addVisibilityListener: () => () => {},
      addNetworkConnectedListener: () => () => {},
    })
    await legacyUiShell.ensureLegacyEmbeddedReady({ installDomHost: false })
    assert.equal(legacyResManager.getLegacySkinsUrl(), initialUrl)

    // Re-registers after ResManager.resetForTest() on openPanelById().
    legacyUiShell.uninstallForTest()
    legacyResManager.resetForTest()
    assert.equal(legacyResManager.getLegacySkinsUrl(), null)
    assert.equal(await legacyUiShell.openPanelById('DoesNotExist', undefined), false)
    assert.equal(legacyResManager.getLegacySkinsUrl(), initialUrl)
  } finally {
    legacyUiShell.uninstallForTest()
    legacyDomHost.resetForTest()
    legacyEgretHost.resetForTest()
    legacyResManager.resetForTest()
  }
})

test('EgretHost resolves BoardViewFactory preferredScreenAdapterMode across board-first, legacy-first, explicit override, retry, and reset', async () => {
  const load = await loadBoardInternalModules()
  const [egret, egretHost, resManager, bvf] = await Promise.all([
    load(path.join(srcDir, 'egret', 'Egret.ts')),
    load(path.join(srcDir, 'stages', 'EgretHost.ts')),
    load(path.join(srcDir, 'ResManager.ts')),
    load(path.join(srcDir, 'uiBridges', 'BoardViewFactory.ts')),
  ])

  const fakeStage = { name: 'stage' }
  const initCalls = []
  const modeCalls = []

  const bindAdapters = (runEgretOverride) => {
    resManager.setRuntimeAdapterForTest({
      registerVersionController: () => {},
      loadConfig: async () => {},
      getResByUrl: async () => ({}),
      loadGroup: async () => {},
    })
    egretHost.setRuntimeAdapterForTest({
      runEgret: runEgretOverride ?? (options => {
        attachFakeStageOnEntryClass(egret, options.entryClass, fakeStage)
      }),
      queryWebPlayer: () => null,
      initStageManager: (stage, options) => initCalls.push({ stage, options }),
      setScreenAdapterMode: mode => modeCalls.push(mode),
    })
  }

  try {
    // 1. Default legacyScaled keeps initOptions undefined.
    bvf.resetForTest()
    egretHost.resetForTest()
    initCalls.length = 0
    modeCalls.length = 0
    bindAdapters()
    await egretHost.boot()
    assert.equal(initCalls.length, 1)
    assert.equal(initCalls[0].options, undefined)

    // 2. Preferred "viewport": parameterless boot(), ensureBoardReady(), and ensureLegacyUiReady() all pass viewport.
    for (const startFn of [
      () => egretHost.boot(),
      () => egretHost.ensureBoardReady(),
      () => egretHost.ensureLegacyUiReady(),
    ]) {
      egretHost.resetForTest()
      resManager.resetForTest()
      bvf.resetForTest()
      initCalls.length = 0
      modeCalls.length = 0
      bindAdapters()
      bvf.setPreferredScreenAdapterMode('viewport')
      await startFn()
      assert.equal(initCalls.length, 1)
      assert.deepEqual({ ...initCalls[0].options }, { screenAdapterMode: 'viewport' })
    }

    // 3. Explicit boot({ screenAdapterMode: 'legacyScaled' }) overrides preferred 'viewport'.
    egretHost.resetForTest()
    resManager.resetForTest()
    initCalls.length = 0
    modeCalls.length = 0
    bindAdapters()
    bvf.setPreferredScreenAdapterMode('viewport')
    await egretHost.boot({ screenAdapterMode: 'legacyScaled' })
    assert.equal(initCalls.length, 1)
    assert.deepEqual({ ...initCalls[0].options }, { screenAdapterMode: 'legacyScaled' })

    // 4. In-flight boot() + concurrent boot({ screenAdapterMode: 'legacyScaled' }) overrides preferred 'viewport'.
    egretHost.resetForTest()
    resManager.resetForTest()
    initCalls.length = 0
    modeCalls.length = 0
    const d1 = createDeferred()
    bindAdapters(async options => {
      await d1.promise
      attachFakeStageOnEntryClass(egret, options.entryClass, fakeStage)
    })
    bvf.setPreferredScreenAdapterMode('viewport')
    const p1 = egretHost.boot()
    const p2 = egretHost.boot({ screenAdapterMode: 'legacyScaled' })
    d1.resolve()
    await Promise.all([p1, p2])
    assert.equal(initCalls.length, 1)
    assert.deepEqual({ ...initCalls[0].options }, { screenAdapterMode: 'legacyScaled' })

    // 5. In-flight boot() + setScreenAdapterMode('legacyScaled') overrides preferred 'viewport'.
    egretHost.resetForTest()
    resManager.resetForTest()
    initCalls.length = 0
    modeCalls.length = 0
    const d2 = createDeferred()
    bindAdapters(async options => {
      await d2.promise
      attachFakeStageOnEntryClass(egret, options.entryClass, fakeStage)
    })
    bvf.setPreferredScreenAdapterMode('viewport')
    const p3 = egretHost.boot()
    egretHost.setScreenAdapterMode('legacyScaled')
    d2.resolve()
    await p3
    assert.equal(initCalls.length, 1)
    assert.deepEqual({ ...initCalls[0].options }, { screenAdapterMode: 'legacyScaled' })
    assert.deepEqual(modeCalls, ['legacyScaled'])

    // 6. Failed boot() retry still honors preferred 'viewport'.
    egretHost.resetForTest()
    resManager.resetForTest()
    initCalls.length = 0
    let attempts = 0
    bindAdapters(options => {
      ++attempts
      if (attempts === 1) {
        throw new Error('transient boot failure')
      }
      attachFakeStageOnEntryClass(egret, options.entryClass, fakeStage)
    })
    bvf.setPreferredScreenAdapterMode('viewport')
    await assert.rejects(() => egretHost.boot(), /transient boot failure/)
    await egretHost.boot()
    assert.equal(attempts, 2)
    assert.equal(initCalls.length, 1)
    assert.deepEqual({ ...initCalls[0].options }, { screenAdapterMode: 'viewport' })

    // 7. BoardViewFactory.resetForTest() restores default legacyScaled (initOptions === undefined).
    egretHost.resetForTest()
    resManager.resetForTest()
    bvf.resetForTest()
    initCalls.length = 0
    bindAdapters()
    await egretHost.boot()
    assert.equal(initCalls.length, 1)
    assert.equal(initCalls[0].options, undefined)
  } finally {
    egretHost.resetForTest()
    resManager.resetForTest()
    bvf.resetForTest()
  }
})

test('LegacyUiShell hybrid legacy-modal-first startup honors preferred viewport mode and restores it on close', async () => {
  const { loadLegacyInternalModules } = await import('./helpers/load-modules.mjs')
  const loadLegacy = await loadLegacyInternalModules({
    window: {
      URL,
      Number,
      GAME_VERSION: 'Legacy',
      devicePixelRatio: 1,
      addEventListener() {},
      removeEventListener() {},
    },
  })
  const [
    legacyEgret,
    legacyEgretHost,
    legacyResManager,
    legacyStageManager,
    legacyBvf,
    legacyUiShell,
    legacyDomHost,
    legacyPanelManager,
    legacyUiPanel,
    legacyUiComponentType,
    legacyGraphicsConstants,
    legacyPointerInput,
  ] = await Promise.all([
    loadLegacy(path.join(srcDir, 'egret', 'Egret.ts')),
    loadLegacy(path.join(srcDir, 'stages', 'EgretHost.ts')),
    loadLegacy(path.join(srcDir, 'ResManager.ts')),
    loadLegacy(path.join(srcDir, 'stages', 'StageManager.ts')),
    loadLegacy(path.join(srcDir, 'uiBridges', 'BoardViewFactory.ts')),
    loadLegacy(path.join(srcDir, 'uiBridges', 'LegacyUiShell.ts')),
    loadLegacy(path.join(srcDir, 'stages', 'DomHost.ts')),
    loadLegacy(path.join(srcDir, 'gamePanels', 'Manager.ts')),
    loadLegacy(path.join(srcDir, 'ui', 'components', 'UiPanel.ts')),
    loadLegacy(path.join(srcDir, 'ui', 'types', 'UiComponentType.ts')),
    loadLegacy(path.join(srcDir, 'graphics', 'Constants.ts')),
    loadLegacy(path.join(srcDir, 'helpers', 'PointerInput.ts')),
  ])

  const initOptionsSeen = []
  const modeCalls = []
  const fakeStage = {
    stageWidth: 960,
    stageHeight: 540,
    orientation: 'auto',
    setContentSize(width, height) {
      this.stageWidth = width
      this.stageHeight = height
    },
    addEventListener() {},
    removeEventListener() {},
    addChild() {},
  }
  const fakeCanvas = {
    style: {},
    addEventListener() {},
    removeEventListener() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540 }),
  }

  class TestHybridPanel extends legacyUiPanel.UiPanel {
    async open() {}
    async applyOpenData() {}
    async close() {}
  }

  const testPanelConfig = {
    panelId: 'TestHybridViewportPanel',
    cls: TestHybridPanel,
    skinName: 'TestHybridViewportPanelSkin',
    layer: legacyGraphicsConstants.DisplayLayerId.Hud1,
  }

  try {
    legacyUiShell.uninstallForTest()
    legacyDomHost.resetForTest()
    legacyEgretHost.resetForTest()
    legacyResManager.resetForTest()
    legacyStageManager.resetForTest()
    legacyPointerInput.resetForTest()
    legacyBvf.resetForTest()

    legacyDomHost.setRuntimeAdapterForTest({
      getEgretContainer: () => null,
    })
    legacyPointerInput.setRuntimeAdapterForTest({
      getStage: () => fakeStage,
      getWebPlayer: () => ({ canvas: fakeCanvas, webTouchHandler: {} }),
      getWindow: () => undefined,
      isPc: () => true,
      hitTestTarget: () => undefined,
      startTick: () => {},
      stopTick: () => {},
    })
    legacyResManager.setRuntimeAdapterForTest({
      registerVersionController: () => {},
      loadConfig: async () => {},
      getResByUrl: async () => ({
        TestHybridViewportPanelSkin: {
          uiType: legacyUiComponentType.UiComponentType.Group,
          selfSkinName: 'TestHybridViewportPanelSkin',
        },
      }),
    })
    legacyEgretHost.setRuntimeAdapterForTest({
      runEgret: options => {
        attachFakeStageOnEntryClass(legacyEgret, options.entryClass, fakeStage)
      },
      queryWebPlayer: () => ({ canvas: fakeCanvas, webTouchHandler: {} }),
      initStageManager: (stage, options) => {
        initOptionsSeen.push(options)
        legacyStageManager.init(stage, options)
      },
      setScreenAdapterMode: mode => {
        modeCalls.push(mode)
        legacyStageManager.setScreenAdapterMode(mode)
      },
      setStageScale: () => {},
      addWebGlContextListener: () => () => {},
      addVisibilityListener: () => () => {},
      addNetworkConnectedListener: () => () => {},
    })

    legacyBvf.setPreferredScreenAdapterMode('viewport')
    await legacyUiShell.ensureLegacyEmbeddedReady({ installDomHost: false })
    assert.equal(initOptionsSeen.length, 1)
    assert.deepEqual({ ...initOptionsSeen[0] }, { screenAdapterMode: 'viewport' })
    assert.equal(legacyStageManager.getScreenAdapterMode(), 'viewport')

    // Opening a legacy panel switches viewport -> legacyScaled; closing restores viewport.
    await legacyPanelManager.openPanel(testPanelConfig, undefined)
    assert.equal(legacyStageManager.getScreenAdapterMode(), 'legacyScaled')
    assert.deepEqual(modeCalls, ['legacyScaled'])

    await legacyPanelManager.closePanel(testPanelConfig)
    assert.equal(legacyStageManager.getScreenAdapterMode(), 'viewport')
    assert.deepEqual(modeCalls, ['legacyScaled', 'viewport'])
  } finally {
    legacyUiShell.uninstallForTest()
    legacyDomHost.resetForTest()
    legacyEgretHost.resetForTest()
    legacyResManager.resetForTest()
    legacyStageManager.resetForTest()
    legacyPointerInput.resetForTest()
    legacyBvf.resetForTest()
  }
})

test('EgretHost explicit boot option overrides pending mode, parameterless boot preserves pending mode, and hybrid board-first restores viewport', async () => {
  const load = await loadBoardInternalModules()
  const [egret, egretHost, resManager, bvf] = await Promise.all([
    load(path.join(srcDir, 'egret', 'Egret.ts')),
    load(path.join(srcDir, 'stages', 'EgretHost.ts')),
    load(path.join(srcDir, 'ResManager.ts')),
    load(path.join(srcDir, 'uiBridges', 'BoardViewFactory.ts')),
  ])

  const fakeStage = { name: 'stage' }
  const initCalls = []
  const modeCalls = []

  const bindAdapters = (runEgretOverride) => {
    resManager.setRuntimeAdapterForTest({
      registerVersionController: () => {},
      loadConfig: async () => {},
      getResByUrl: async () => ({}),
      loadGroup: async () => {},
    })
    egretHost.setRuntimeAdapterForTest({
      runEgret: runEgretOverride ?? (options => {
        attachFakeStageOnEntryClass(egret, options.entryClass, fakeStage)
      }),
      queryWebPlayer: () => null,
      initStageManager: (stage, options) => initCalls.push({ stage, options }),
      setScreenAdapterMode: mode => modeCalls.push(mode),
    })
  }

  try {
    // 1. In-flight boot({ screenAdapterMode: 'legacyScaled' }) + concurrent parameterless boot() preserves legacyScaled.
    egretHost.resetForTest()
    resManager.resetForTest()
    bvf.resetForTest()
    initCalls.length = 0
    modeCalls.length = 0
    const d1 = createDeferred()
    bindAdapters(async options => {
      await d1.promise
      attachFakeStageOnEntryClass(egret, options.entryClass, fakeStage)
    })
    bvf.setPreferredScreenAdapterMode('viewport')
    const p1 = egretHost.boot({ screenAdapterMode: 'legacyScaled' })
    const p2 = egretHost.boot()
    d1.resolve()
    await Promise.all([p1, p2])
    assert.equal(initCalls.length, 1)
    assert.deepEqual({ ...initCalls[0].options }, { screenAdapterMode: 'legacyScaled' })

    // 2. In-flight boot({ screenAdapterMode: 'legacyScaled' }) + concurrent boot({ screenAdapterMode: 'viewport' }) overrides pending mode.
    egretHost.resetForTest()
    resManager.resetForTest()
    initCalls.length = 0
    modeCalls.length = 0
    const d2 = createDeferred()
    bindAdapters(async options => {
      await d2.promise
      attachFakeStageOnEntryClass(egret, options.entryClass, fakeStage)
    })
    bvf.setPreferredScreenAdapterMode('viewport')
    const p3 = egretHost.boot({ screenAdapterMode: 'legacyScaled' })
    const p4 = egretHost.boot({ screenAdapterMode: 'viewport' })
    d2.resolve()
    await Promise.all([p3, p4])
    assert.equal(initCalls.length, 1)
    assert.deepEqual({ ...initCalls[0].options }, { screenAdapterMode: 'viewport' })

    // 3. In-flight boot() -> setScreenAdapterMode('legacyScaled') -> concurrent boot({ screenAdapterMode: 'viewport' }) overrides pending mode.
    egretHost.resetForTest()
    resManager.resetForTest()
    initCalls.length = 0
    modeCalls.length = 0
    const d3 = createDeferred()
    bindAdapters(async options => {
      await d3.promise
      attachFakeStageOnEntryClass(egret, options.entryClass, fakeStage)
    })
    bvf.setPreferredScreenAdapterMode('viewport')
    const p5 = egretHost.boot()
    egretHost.setScreenAdapterMode('legacyScaled')
    const p6 = egretHost.boot({ screenAdapterMode: 'viewport' })
    d3.resolve()
    await Promise.all([p5, p6])
    assert.equal(initCalls.length, 1)
    assert.deepEqual({ ...initCalls[0].options }, { screenAdapterMode: 'viewport' })
    assert.deepEqual(modeCalls, ['legacyScaled'])
  } finally {
    egretHost.resetForTest()
    resManager.resetForTest()
    bvf.resetForTest()
  }

  // 4. Hybrid board-first startup: ensureBoardReady() boots in viewport, then ensureLegacyEmbeddedReady() reuses boot and restores viewport on close.
  const { loadLegacyInternalModules } = await import('./helpers/load-modules.mjs')
  const loadLegacy = await loadLegacyInternalModules({
    window: {
      URL,
      Number,
      GAME_VERSION: 'Legacy',
      devicePixelRatio: 1,
      addEventListener() {},
      removeEventListener() {},
    },
  })
  const [
    legacyEgret,
    legacyEgretHost,
    legacyResManager,
    legacyStageManager,
    legacyBvf,
    legacyUiShell,
    legacyDomHost,
    legacyPanelManager,
    legacyUiPanel,
    legacyUiComponentType,
    legacyGraphicsConstants,
    legacyPointerInput,
  ] = await Promise.all([
    loadLegacy(path.join(srcDir, 'egret', 'Egret.ts')),
    loadLegacy(path.join(srcDir, 'stages', 'EgretHost.ts')),
    loadLegacy(path.join(srcDir, 'ResManager.ts')),
    loadLegacy(path.join(srcDir, 'stages', 'StageManager.ts')),
    loadLegacy(path.join(srcDir, 'uiBridges', 'BoardViewFactory.ts')),
    loadLegacy(path.join(srcDir, 'uiBridges', 'LegacyUiShell.ts')),
    loadLegacy(path.join(srcDir, 'stages', 'DomHost.ts')),
    loadLegacy(path.join(srcDir, 'gamePanels', 'Manager.ts')),
    loadLegacy(path.join(srcDir, 'ui', 'components', 'UiPanel.ts')),
    loadLegacy(path.join(srcDir, 'ui', 'types', 'UiComponentType.ts')),
    loadLegacy(path.join(srcDir, 'graphics', 'Constants.ts')),
    loadLegacy(path.join(srcDir, 'helpers', 'PointerInput.ts')),
  ])

  const initOptionsSeen = []
  const legacyModeCalls = []
  const legacyFakeStage = {
    stageWidth: 960,
    stageHeight: 540,
    orientation: 'auto',
    setContentSize(width, height) {
      this.stageWidth = width
      this.stageHeight = height
    },
    addEventListener() {},
    removeEventListener() {},
    addChild() {},
  }
  const legacyFakeCanvas = {
    style: {},
    addEventListener() {},
    removeEventListener() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540 }),
  }
  class TestBoardFirstHybridPanel extends legacyUiPanel.UiPanel {
    async open() {}
    async applyOpenData() {}
    async close() {}
  }
  const testPanelConfig = {
    panelId: 'TestBoardFirstHybridPanel',
    cls: TestBoardFirstHybridPanel,
    skinName: 'TestBoardFirstHybridPanelSkin',
    layer: legacyGraphicsConstants.DisplayLayerId.Hud1,
  }

  try {
    legacyUiShell.uninstallForTest()
    legacyDomHost.resetForTest()
    legacyEgretHost.resetForTest()
    legacyResManager.resetForTest()
    legacyStageManager.resetForTest()
    legacyPointerInput.resetForTest()
    legacyBvf.resetForTest()

    legacyDomHost.setRuntimeAdapterForTest({
      getEgretContainer: () => null,
    })
    legacyPointerInput.setRuntimeAdapterForTest({
      getStage: () => legacyFakeStage,
      getWebPlayer: () => ({ canvas: legacyFakeCanvas, webTouchHandler: {} }),
      getWindow: () => undefined,
      isPc: () => true,
      hitTestTarget: () => undefined,
      startTick: () => {},
      stopTick: () => {},
    })
    legacyResManager.setRuntimeAdapterForTest({
      registerVersionController: () => {},
      loadConfig: async () => {},
      getResByUrl: async () => ({
        TestBoardFirstHybridPanelSkin: {
          uiType: legacyUiComponentType.UiComponentType.Group,
          selfSkinName: 'TestBoardFirstHybridPanelSkin',
        },
      }),
    })
    legacyEgretHost.setRuntimeAdapterForTest({
      runEgret: options => {
        attachFakeStageOnEntryClass(legacyEgret, options.entryClass, legacyFakeStage)
      },
      queryWebPlayer: () => ({ canvas: legacyFakeCanvas, webTouchHandler: {} }),
      initStageManager: (stage, options) => {
        initOptionsSeen.push(options)
        legacyStageManager.init(stage, options)
      },
      setScreenAdapterMode: mode => {
        legacyModeCalls.push(mode)
        legacyStageManager.setScreenAdapterMode(mode)
      },
      setStageScale: () => {},
      addWebGlContextListener: () => () => {},
      addVisibilityListener: () => () => {},
      addNetworkConnectedListener: () => () => {},
    })

    legacyBvf.setPreferredScreenAdapterMode('viewport')
    await legacyEgretHost.ensureBoardReady()
    assert.equal(initOptionsSeen.length, 1)
    assert.deepEqual({ ...initOptionsSeen[0] }, { screenAdapterMode: 'viewport' })
    assert.equal(legacyStageManager.getScreenAdapterMode(), 'viewport')

    await legacyUiShell.ensureLegacyEmbeddedReady({ installDomHost: false })
    assert.equal(initOptionsSeen.length, 1)
    assert.equal(legacyStageManager.getScreenAdapterMode(), 'viewport')

    await legacyPanelManager.openPanel(testPanelConfig, undefined)
    assert.equal(legacyStageManager.getScreenAdapterMode(), 'legacyScaled')
    assert.deepEqual(legacyModeCalls, ['legacyScaled'])

    await legacyPanelManager.closePanel(testPanelConfig)
    assert.equal(legacyStageManager.getScreenAdapterMode(), 'viewport')
    assert.deepEqual(legacyModeCalls, ['legacyScaled', 'viewport'])
  } finally {
    legacyUiShell.uninstallForTest()
    legacyDomHost.resetForTest()
    legacyEgretHost.resetForTest()
    legacyResManager.resetForTest()
    legacyStageManager.resetForTest()
    legacyPointerInput.resetForTest()
    legacyBvf.resetForTest()
  }
})
