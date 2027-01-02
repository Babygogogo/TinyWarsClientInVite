import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'

function transpile(relativePath) {
  return ts.transpileModule(
    readFileSync(new URL(`../src/${relativePath}`, import.meta.url), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
}

function createMemoryStorage() {
  const map = new Map()
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)) },
    removeItem: key => { map.delete(key) },
    clear: () => { map.clear() },
  }
}

function createFakeAudioContextController(options = {}) {
  const createdContexts = []
  const startedSources = []
  let resumeCalls = 0
  let suspendCalls = 0
  let closeCalls = 0
  let shouldConstructThrow = options.shouldConstructThrow ?? false
  let resumeHandler = options.resumeHandler ?? (async ctx => { ctx.state = 'running' })
  let suspendHandler = options.suspendHandler ?? (async ctx => { ctx.state = 'suspended' })
  let closeHandler = options.closeHandler ?? (async ctx => { ctx.state = 'closed' })
  let createGainHandler = options.createGainHandler ?? null
  const omitClose = options.omitClose ?? false

  class FakeGainNode {
    constructor() {
      this.gain = {
        value: 1,
        setValueAtTime: val => { this.gain.value = val },
        cancelScheduledValues: () => {},
        exponentialRampToValueAtTime: () => {},
      }
    }
    connect() {}
  }

  class FakeBufferSourceNode {
    constructor() {
      this.buffer = null
      this.loop = false
      this.loopStart = 0
      this.loopEnd = 0
      this.started = false
      this.stopped = false
      this.disconnected = false
    }
    connect() {}
    start() {
      this.started = true
      startedSources.push(this)
    }
    stop() {
      this.stopped = true
    }
    disconnect() {
      this.disconnected = true
    }
  }

  class FakeAudioContext {
    constructor() {
      if (shouldConstructThrow) {
        throw new Error('AudioContext unsupported')
      }
      this.currentTime = 0
      this.destination = {}
      this.state = options.initialState ?? 'suspended'
      if (!omitClose) {
        this.close = () => {
          ++closeCalls
          return closeHandler(this)
        }
      }
      createdContexts.push(this)
    }
    createGain() {
      if (createGainHandler != null) {
        return createGainHandler(this, () => new FakeGainNode())
      }
      return new FakeGainNode()
    }
    createBufferSource() {
      return new FakeBufferSourceNode()
    }
    resume() {
      ++resumeCalls
      return resumeHandler(this)
    }
    suspend() {
      ++suspendCalls
      return suspendHandler(this)
    }
    async decodeAudioData() {
      return { decoded: true }
    }
  }

  return {
    FakeAudioContext,
    createdContexts,
    startedSources,
    getResumeCalls: () => resumeCalls,
    getSuspendCalls: () => suspendCalls,
    getCloseCalls: () => closeCalls,
    setConstructThrow: value => { shouldConstructThrow = value },
    setResumeHandler: fn => { resumeHandler = fn },
    setSuspendHandler: fn => { suspendHandler = fn },
    setCloseHandler: fn => { closeHandler = fn },
    setCreateGainHandler: fn => { createGainHandler = fn },
  }
}

function createSoundPlayerHarness(options = {}) {
  const audio = createFakeAudioContextController(options)
  const toasts = []
  const storeUpdates = []
  const events = []
  const warnings = []
  const errors = []
  const fetchCalls = []
  const scheduledTimers = []
  const clearedTimers = []
  const trackedMaps = []
  const deletedMapKeys = []
  const listeners = new Map()
  let fetchBinaryHandler = options.fetchBinaryHandler ?? (async () => new ArrayBuffer(8))
  const storage = {
    isMainMute: false,
    mainVolume: 0.25,
    isBgmMute: false,
    bgmVolume: 1,
    isEffectMute: false,
    effectVolume: 1,
  }
  const bgmCfgs = new Map([
    [1001, { code: 1001, filename: 'lobby.mp3', loopStart: 0, loopEnd: 10000 }],
    [1002, { code: 1002, filename: 'war01.mp3', loopStart: 0, loopEnd: 10000 }],
  ])

  class TrackedMap extends Map {
    constructor(entries) {
      super(entries)
      trackedMaps.push(this)
    }
    delete(key) {
      deletedMapKeys.push(key)
      return super.delete(key)
    }
  }

  const wrappedSetTimeout = (fn, ms, ...args) => {
    const id = globalThis.setTimeout(fn, ms, ...args)
    id?.unref?.()
    scheduledTimers.push({ id, ms })
    return id
  }
  const wrappedClearTimeout = id => {
    clearedTimers.push(id)
    globalThis.clearTimeout(id)
  }

  const internal = {
    AppSessions_LocalSettingsStore: {
      updateSlices: patch => storeUpdates.push(patch),
    },
    Notifications_Dispatcher: {
      dispatch: type => events.push(type),
      addEventListeners: entries => {
        for (const entry of entries) {
          if (!listeners.has(entry.type)) {
            listeners.set(entry.type, new Set())
          }
          listeners.get(entry.type).add(entry.callback)
        }
        return () => {
          for (const entry of entries) {
            listeners.get(entry.type)?.delete(entry.callback)
          }
        }
      },
    },
    Sounds_Constants: {
      BgmSfxCode: { None: 0, Lobby: 1001, War01: 1002 },
      ShortSfxCode: { None: 0, ButtonConfirm01: 1 },
      SoundTypeId: { Bgm: 1, Sfx: 2 },
    },
    Utils_ClientErrorCode: {
      ClientErrorCode: {
        SoundManager_PlayBgmForNormal_00: 1,
        SoundManager_PlayShortSfx_00: 2,
        SoundManager_GetResourcePath_00: 3,
      },
    },
    Logger: {
      log() {},
      warn: (...args) => warnings.push(args),
      error: (...args) => errors.push(args),
    },
    Sounds_Utils: { getBgmSfxCfg: code => bgmCfgs.get(code) ?? null },
    Helpers_AssetLoader: {
      fetchBinary: path => {
        fetchCalls.push(path)
        return fetchBinaryHandler(path)
      },
    },
    Helpers_Misc: {
      checkIsMobile: () => false,
      getExisted: v => {
        if (v == null) throw new Error('Expected value')
        return v
      },
      newError: msg => new Error(msg),
    },
    LocalData_Storage: {
      getIsSoundMainMute: () => storage.isMainMute,
      getSoundMainVolume: () => storage.mainVolume,
      getIsSoundBgmMute: () => storage.isBgmMute,
      getSoundBgmVolume: () => storage.bgmVolume,
      getIsSoundEffectMute: () => storage.isEffectMute,
      getSoundEffectVolume: () => storage.effectVolume,
      setIsSoundMainMute: v => { storage.isMainMute = v },
      setSoundMainVolume: v => { storage.mainVolume = v },
      setIsSoundBgmMute: v => { storage.isBgmMute = v },
      setSoundBgmVolume: v => { storage.bgmVolume = v },
      setIsSoundEffectMute: v => { storage.isEffectMute = v },
      setSoundEffectVolume: v => { storage.effectVolume = v },
    },
    Lang_Utils: { getText: code => `text-${code}` },
    Lang_Constants: {},
    Lang_TextType: { TextType: { A0196: 196 } },
    UiBridges_AppUiBridge: { showToast: msg => toasts.push(msg) },
    CoSkills_Constants: { SkillTypeId: { Power: 1, SuperPower: 2 } },
  }

  for (const [name, filename] of [
    ['AuxiliaryTypes_ExternalStore', 'auxiliaryTypes/ExternalStore.ts'],
    ['Sounds_SoundPlayer', 'sounds/SoundPlayer.ts'],
  ]) {
    const ctx = {
      exports: {},
      console,
      Error,
      Map: filename === 'sounds/SoundPlayer.ts' ? TrackedMap : Map,
      Set,
      Array,
      Object,
      Boolean,
      Math,
      Date,
      Promise,
      AudioContext: audio.FakeAudioContext,
      setTimeout: wrappedSetTimeout,
      clearTimeout: wrappedClearTimeout,
      require(specifier) {
        assert.match(specifier, /\/internal(?:\.ts)?$/)
        return internal
      },
    }
    vm.runInNewContext(transpile(filename), ctx)
    internal[name] = ctx.exports
  }

  return {
    soundPlayer: internal.Sounds_SoundPlayer,
    audio,
    toasts,
    storeUpdates,
    events,
    warnings,
    errors,
    fetchCalls,
    scheduledTimers,
    clearedTimers,
    trackedMaps,
    deletedMapKeys,
    setFetchBinaryHandler: fn => { fetchBinaryHandler = fn },
    dispatch(type) {
      for (const fn of Array.from(listeners.get(type) ?? [])) {
        fn()
      }
    },
    getListenerCount(type) {
      return listeners.get(type)?.size ?? 0
    },
  }
}

function createNoSleepHarness(options = {}) {
  let isGameHidden = false
  const listeners = new Map()
  const internal = {
    Helpers_Compatibility: {
      getIsGameHidden: () => isGameHidden,
    },
    Notifications_Dispatcher: {
      addEventListener: (type, callback) => {
        if (!listeners.has(type)) {
          listeners.set(type, new Set())
        }
        listeners.get(type).add(callback)
        return () => {
          listeners.get(type)?.delete(callback)
        }
      },
    },
  }

  const ctx = {
    exports: {},
    console,
    Promise,
    navigator: options.navigator,
    document: options.document,
    window: options.window,
    require(specifier) {
      assert.match(specifier, /\/internal(?:\.ts)?$/)
      return internal
    },
  }
  vm.runInNewContext(transpile('helpers/NoSleep.ts'), ctx)

  return {
    noSleep: ctx.exports,
    setGameHidden(value) { isGameHidden = value },
    dispatch(type) {
      for (const fn of Array.from(listeners.get(type) ?? [])) {
        fn()
      }
    },
    getListenerCount(type) {
      return listeners.get(type)?.size ?? 0
    },
  }
}

async function flushAsync() {
  await Promise.resolve()
  await new Promise(resolve => setImmediate(resolve))
}

test('Sounds_SoundPlayer records desiredBgmCode before init, resumes after unlockFromUserGesture, and exposes frozen playback store', async () => {
  const h = createSoundPlayerHarness({ initialState: 'suspended' })
  const { soundPlayer, audio, events } = h
  const snapshots = []
  const unsubscribe = soundPlayer.subscribePlayback(s => snapshots.push(s))

  const s0 = soundPlayer.getPlaybackSnapshot()
  assert.equal(Object.isFrozen(s0), true)
  assert.equal(s0.isInitialized, false)
  assert.equal(s0.isUnlocked, false)
  assert.equal(s0.playingBgmCode, 0)
  assert.equal(s0.desiredBgmCode, 0)

  // playBgm before init() records desiredBgmCode without throwing or creating AudioContext.
  soundPlayer.playBgm(1001)
  const sDesired = soundPlayer.getPlaybackSnapshot()
  assert.equal(sDesired.desiredBgmCode, 1001)
  assert.equal(sDesired.playingBgmCode, 0)
  assert.equal(audio.createdContexts.length, 0)

  // First unlock attempt fails (autoplay blocked) -> stays suspended, no unhandled rejection.
  audio.setResumeHandler(async () => {
    throw new Error('NotAllowedError')
  })
  const firstUnlock = await soundPlayer.unlockFromUserGesture()
  assert.equal(firstUnlock, false)
  assert.equal(audio.createdContexts.length, 1)
  assert.equal(soundPlayer.getPlaybackSnapshot().isInitialized, true)
  assert.equal(soundPlayer.getPlaybackSnapshot().isUnlocked, false)
  assert.equal(soundPlayer.getPlaybackSnapshot().desiredBgmCode, 1001)
  assert.equal(audio.startedSources.length, 0)
  assert.equal(h.getListenerCount('GameShown'), 1)
  assert.equal(h.getListenerCount('GameHidden'), 1)

  // Second unlock attempt succeeds -> resumes context and auto-plays desired BGM.
  audio.setResumeHandler(async ctx => {
    ctx.state = 'running'
  })
  const secondUnlock = await soundPlayer.unlockFromUserGesture()
  await flushAsync()
  assert.equal(secondUnlock, true)
  assert.equal(soundPlayer.getPlaybackSnapshot().isUnlocked, true)
  assert.equal(soundPlayer.getPlaybackSnapshot().playingBgmCode, 1001)
  assert.equal(audio.startedSources.length, 1)
  assert.equal(audio.startedSources[0].started, true)
  assert.ok(events.includes('SoundManagerPlayingBgmCodeChanged'))

  // playBgm(0) stops active BGM and clears desiredBgmCode.
  soundPlayer.playBgm(0)
  assert.equal(soundPlayer.getPlaybackSnapshot().desiredBgmCode, 0)
  assert.equal(soundPlayer.getPlaybackSnapshot().playingBgmCode, 0)
  assert.equal(audio.startedSources[0].stopped, true)

  // Calling resume/pause with rejecting promises never throws or causes unhandled rejection.
  audio.setResumeHandler(async () => { throw new Error('resume-fail') })
  audio.setSuspendHandler(async () => { throw new Error('suspend-fail') })
  assert.doesNotThrow(() => soundPlayer.pause())
  assert.doesNotThrow(() => soundPlayer.resume())
  await flushAsync()

  unsubscribe()
  assert.ok(snapshots.length >= 3)

  soundPlayer.resetForTest()
  assert.equal(h.getListenerCount('GameShown'), 0)
  assert.equal(h.getListenerCount('GameHidden'), 0)
  assert.equal(soundPlayer.getPlaybackSnapshot().revision, 0)
})

test('Sounds_SoundPlayer playBgm(0) before init prevents unlock auto-start, and unsupported AudioContext toasts A0196 once', async () => {
  const h = createSoundPlayerHarness({ shouldConstructThrow: true })
  const { soundPlayer, toasts, storeUpdates } = h

  soundPlayer.playBgm(1001)
  soundPlayer.playBgm(0)
  assert.equal(soundPlayer.getPlaybackSnapshot().desiredBgmCode, 0)

  assert.equal(await soundPlayer.unlockFromUserGesture(), false)
  assert.equal(await soundPlayer.unlockFromUserGesture(), false)
  assert.equal(soundPlayer.isAudioSupported(), false)
  assert.deepEqual(toasts, ['text-196'])
  assert.deepEqual({ ...storeUpdates.at(-1)?.audio }, {
    isMainMute: false,
    mainVolume: 0.25,
    isBgmMute: false,
    bgmVolume: 1,
    isEffectMute: false,
    effectVolume: 1,
  })

  assert.doesNotThrow(() => soundPlayer.playBgm(1001))
  assert.doesNotThrow(() => soundPlayer.resume())
  assert.doesNotThrow(() => soundPlayer.pause())
  assert.deepEqual(toasts, ['text-196'])
})

test('Helpers_NoSleep uses Screen Wake Lock API, silently degrades on errors, re-acquires on GameShown, and handles disable races', async () => {
  function createFakeSentinel() {
    const listeners = new Set()
    let released = false
    let releaseCalls = 0
    return {
      get released() { return released },
      get releaseCalls() { return releaseCalls },
      addEventListener(type, fn) {
        if (type === 'release') listeners.add(fn)
      },
      removeEventListener(type, fn) {
        if (type === 'release') listeners.delete(fn)
      },
      async release() {
        ++releaseCalls
        if (!released) {
          released = true
          for (const fn of Array.from(listeners)) {
            fn()
          }
        }
      },
      emitRelease() {
        released = true
        for (const fn of Array.from(listeners)) {
          fn()
        }
      },
    }
  }

  // 1. Missing navigator.wakeLock silently degrades.
  {
    const h = createNoSleepHarness({ navigator: { userAgent: '', language: 'en-US' } })
    assert.doesNotThrow(() => h.noSleep.enable())
    await flushAsync()
    assert.equal(h.noSleep.isEnabled(), true)
    assert.equal(h.noSleep.isActive(), false)
    assert.doesNotThrow(() => h.noSleep.disable())
    assert.equal(h.getListenerCount('GameShown'), 0)
  }

  // 2. NotAllowedError, release + GameShown re-acquire, hidden defer, and disable race.
  const sentinels = []
  let nextRequest = async () => {
    const s = createFakeSentinel()
    sentinels.push(s)
    return s
  }
  const h = createNoSleepHarness({
    navigator: {
      userAgent: '',
      language: 'en-US',
      wakeLock: {
        request: type => {
          assert.equal(type, 'screen')
          return nextRequest()
        },
      },
    },
  })

  // Rejected request does not throw or trigger unhandledrejection.
  nextRequest = async () => { throw new Error('NotAllowedError') }
  h.noSleep.enable()
  await flushAsync()
  assert.equal(h.noSleep.isEnabled(), true)
  assert.equal(h.noSleep.isActive(), false)

  // GameShown re-acquires successfully.
  nextRequest = async () => {
    const s = createFakeSentinel()
    sentinels.push(s)
    return s
  }
  h.dispatch('GameShown')
  await flushAsync()
  assert.equal(sentinels.length, 1)
  assert.equal(h.noSleep.isActive(), true)

  // External release marks inactive; next GameShown acquires a new sentinel.
  sentinels[0].emitRelease()
  assert.equal(h.noSleep.isActive(), false)
  h.dispatch('GameShown')
  await flushAsync()
  assert.equal(sentinels.length, 2)
  assert.equal(h.noSleep.isActive(), true)

  // disable() releases active sentinel and unsubscribes GameShown.
  h.noSleep.disable()
  await flushAsync()
  assert.equal(sentinels[1].releaseCalls, 1)
  assert.equal(h.noSleep.isEnabled(), false)
  assert.equal(h.noSleep.isActive(), false)
  assert.equal(h.getListenerCount('GameShown'), 0)
  h.dispatch('GameShown')
  await flushAsync()
  assert.equal(sentinels.length, 2)

  // Defer request while hidden; acquire on GameShown.
  h.setGameHidden(true)
  h.noSleep.enable()
  await flushAsync()
  assert.equal(sentinels.length, 2)
  h.setGameHidden(false)
  h.dispatch('GameShown')
  await flushAsync()
  assert.equal(sentinels.length, 3)
  assert.equal(h.noSleep.isActive(), true)
  h.noSleep.disable()
  await flushAsync()

  // disable() while request() is in flight immediately releases the late sentinel.
  let resolvePending
  nextRequest = () => new Promise(resolve => { resolvePending = resolve })
  h.noSleep.enable()
  h.noSleep.disable()
  const lateSentinel = createFakeSentinel()
  sentinels.push(lateSentinel)
  resolvePending(lateSentinel)
  await flushAsync()
  assert.equal(lateSentinel.releaseCalls, 1)
  assert.equal(h.noSleep.isActive(), false)
  assert.equal(h.getListenerCount('GameShown'), 0)
})

test('Helpers_NoSleep handles DOM visibility/focus recovery, stale sentinels, mid-flight hide, and gesture retries', async () => {
  function createFakeSentinel() {
    const listeners = new Set()
    let released = false
    let releaseCalls = 0
    return {
      get released() { return released },
      get releaseCalls() { return releaseCalls },
      addEventListener(type, fn) {
        if (type === 'release') listeners.add(fn)
      },
      removeEventListener(type, fn) {
        if (type === 'release') listeners.delete(fn)
      },
      async release() {
        ++releaseCalls
        if (!released) {
          released = true
          for (const fn of Array.from(listeners)) {
            fn()
          }
        }
      },
      markReleasedWithoutEvent() {
        released = true
      },
      emitRelease() {
        released = true
        for (const fn of Array.from(listeners)) {
          fn()
        }
      },
    }
  }

  function createFakeEventTarget() {
    const map = new Map()
    return {
      addEventListener(type, fn) {
        if (!map.has(type)) {
          map.set(type, new Set())
        }
        map.get(type).add(fn)
      },
      removeEventListener(type, fn) {
        map.get(type)?.delete(fn)
      },
      dispatch(type) {
        for (const fn of Array.from(map.get(type) ?? [])) {
          fn()
        }
      },
      listenerCount(type) {
        return map.get(type)?.size ?? 0
      },
      totalListenerCount() {
        let total = 0
        for (const set of map.values()) {
          total += set.size
        }
        return total
      },
    }
  }

  const docTarget = createFakeEventTarget()
  const winTarget = createFakeEventTarget()
  const fakeDocument = {
    visibilityState: 'visible',
    hidden: false,
    addEventListener: docTarget.addEventListener,
    removeEventListener: docTarget.removeEventListener,
  }
  const fakeWindow = {
    addEventListener: winTarget.addEventListener,
    removeEventListener: winTarget.removeEventListener,
  }

  const sentinels = []
  let requestCalls = 0
  let nextRequest = async () => {
    const s = createFakeSentinel()
    sentinels.push(s)
    return s
  }
  const h = createNoSleepHarness({
    document: fakeDocument,
    window: fakeWindow,
    navigator: {
      userAgent: '',
      language: 'en-US',
      wakeLock: {
        request: type => {
          assert.equal(type, 'screen')
          ++requestCalls
          return nextRequest()
        },
      },
    },
  })

  // 1. Rejected initial request arms gesture retry listeners; gesture acquires & clears them.
  nextRequest = async () => { throw new Error('NotAllowedError') }
  h.noSleep.enable()
  await flushAsync()
  assert.equal(requestCalls, 1)
  assert.equal(h.noSleep.isActive(), false)
  assert.equal(docTarget.listenerCount('visibilitychange'), 1)
  assert.equal(winTarget.listenerCount('focus'), 1)
  for (const gesture of ['pointerdown', 'touchend', 'click', 'keydown']) {
    assert.equal(docTarget.listenerCount(gesture), 1)
  }

  nextRequest = async () => {
    const s = createFakeSentinel()
    sentinels.push(s)
    return s
  }
  docTarget.dispatch('pointerdown')
  await flushAsync()
  assert.equal(requestCalls, 2)
  assert.equal(sentinels.length, 1)
  assert.equal(h.noSleep.isActive(), true)
  for (const gesture of ['pointerdown', 'touchend', 'click', 'keydown']) {
    assert.equal(docTarget.listenerCount(gesture), 0)
  }

  // 2. External release while visible re-arms gesture retry listeners; click re-acquires.
  sentinels[0].emitRelease()
  assert.equal(h.noSleep.isActive(), false)
  for (const gesture of ['pointerdown', 'touchend', 'click', 'keydown']) {
    assert.equal(docTarget.listenerCount(gesture), 1)
  }
  docTarget.dispatch('click')
  await flushAsync()
  assert.equal(requestCalls, 3)
  assert.equal(sentinels.length, 2)
  assert.equal(h.noSleep.isActive(), true)
  for (const gesture of ['pointerdown', 'touchend', 'click', 'keydown']) {
    assert.equal(docTarget.listenerCount(gesture), 0)
  }

  // 3. Stale sentinel (released === true without release event) does not block visibilitychange / focus recovery.
  sentinels[1].markReleasedWithoutEvent()
  docTarget.dispatch('visibilitychange')
  await flushAsync()
  assert.equal(requestCalls, 4)
  assert.equal(sentinels.length, 3)
  assert.equal(h.noSleep.isActive(), true)

  sentinels[2].markReleasedWithoutEvent()
  winTarget.dispatch('focus')
  await flushAsync()
  assert.equal(requestCalls, 5)
  assert.equal(sentinels.length, 4)
  assert.equal(h.noSleep.isActive(), true)

  // 4. document.visibilityState === 'hidden' defers acquisition without GameHidden.
  h.noSleep.disable()
  await flushAsync()
  assert.equal(sentinels[3].releaseCalls, 1)
  assert.equal(docTarget.totalListenerCount(), 0)
  assert.equal(winTarget.totalListenerCount(), 0)
  assert.equal(h.getListenerCount('GameShown'), 0)

  fakeDocument.visibilityState = 'hidden'
  fakeDocument.hidden = true
  h.noSleep.enable()
  await flushAsync()
  assert.equal(requestCalls, 5)
  docTarget.dispatch('visibilitychange')
  winTarget.dispatch('focus')
  await flushAsync()
  assert.equal(requestCalls, 5)

  // Visible again triggers direct visibilitychange recovery even without GameShown.
  fakeDocument.visibilityState = 'visible'
  fakeDocument.hidden = false
  docTarget.dispatch('visibilitychange')
  await flushAsync()
  assert.equal(requestCalls, 6)
  assert.equal(sentinels.length, 5)
  assert.equal(h.noSleep.isActive(), true)

  // 5. Transitioning to hidden mid-flight releases the newly acquired sentinel immediately.
  h.noSleep.disable()
  await flushAsync()
  let resolveMidFlight
  nextRequest = () => new Promise(resolve => { resolveMidFlight = resolve })
  h.noSleep.enable()
  fakeDocument.visibilityState = 'hidden'
  fakeDocument.hidden = true
  const midFlightSentinel = createFakeSentinel()
  sentinels.push(midFlightSentinel)
  resolveMidFlight(midFlightSentinel)
  await flushAsync()
  assert.equal(midFlightSentinel.releaseCalls, 1)
  assert.equal(h.noSleep.isActive(), false)

  // 6. disable() cleans up every listener cleanly.
  h.noSleep.disable()
  assert.equal(docTarget.totalListenerCount(), 0)
  assert.equal(winTarget.totalListenerCount(), 0)
  assert.equal(h.getListenerCount('GameShown'), 0)
})

function createMoveSfxCfg(code = 2001, filename = 'tankMove.mp3') {
  return { code, filename, loopStart: 0, loopEnd: 10000 }
}

test('Sounds_SoundPlayer guards short and long SFX when suspended and across async pause races', async () => {
  const h = createSoundPlayerHarness({ initialState: 'suspended' })
  const { soundPlayer, audio, fetchCalls } = h
  const moveCfg = createMoveSfxCfg()

  await soundPlayer.init()
  await soundPlayer.playShortSfx(1)
  await soundPlayer.playShortSfx(1)
  await soundPlayer.playLongSfxForMoveUnit(moveCfg)
  await flushAsync()

  assert.equal(fetchCalls.length, 0)
  assert.equal(audio.startedSources.length, 0)

  // Unlocking starts zero queued SFX.
  assert.equal(await soundPlayer.unlockFromUserGesture(), true)
  await flushAsync()
  assert.equal(audio.startedSources.length, 0)

  // Short SFX async pause race: caches buffer but does not start while suspended.
  let resolveShortFetch
  h.setFetchBinaryHandler(() => new Promise(resolve => { resolveShortFetch = resolve }))
  const pendingShort = soundPlayer.playShortSfx(1)
  await flushAsync()
  assert.equal(fetchCalls.length, 1)
  soundPlayer.pause()
  await flushAsync()
  resolveShortFetch(new ArrayBuffer(8))
  await pendingShort
  await flushAsync()
  assert.equal(audio.startedSources.length, 0)

  // Resume and replay short SFX -> plays from cache without another fetch.
  soundPlayer.resume()
  await flushAsync()
  await soundPlayer.playShortSfx(1)
  assert.equal(fetchCalls.length, 1)
  assert.equal(audio.startedSources.length, 1)

  // Long SFX async pause race: resolves after pause -> zero source nodes started.
  let resolveLongFetch
  h.setFetchBinaryHandler(() => new Promise(resolve => { resolveLongFetch = resolve }))
  const pendingLong = soundPlayer.playLongSfxForMoveUnit(moveCfg)
  await flushAsync()
  assert.equal(fetchCalls.length, 2)
  soundPlayer.pause()
  await flushAsync()
  resolveLongFetch(new ArrayBuffer(8))
  await pendingLong
  await flushAsync()
  assert.equal(audio.startedSources.length, 1)

  // No ongoing long SFX entry was created, so fadeout safely no-ops.
  const ongoingMap = h.trackedMaps[2]
  assert.equal(ongoingMap.size, 0)
  soundPlayer.fadeoutLongSfxForMoveUnit(moveCfg)
  await flushAsync()
  assert.equal(h.scheduledTimers.length, 0)

  soundPlayer.resetForTest()
})

test('Sounds_SoundPlayer recovers long-SFX queue after async and sync exceptions and deletes empty queue keys', async () => {
  const h = createSoundPlayerHarness({ initialState: 'running' })
  const { soundPlayer, audio, warnings, deletedMapKeys } = h
  const moveCfg = createMoveSfxCfg()
  const queueMap = h.trackedMaps[3]

  await soundPlayer.init()

  // Async path: first queued item awaits fetch then throws inside createGain; second item still runs.
  let resolveFetch
  h.setFetchBinaryHandler(() => new Promise(resolve => { resolveFetch = resolve }))
  let throwOnce = true
  audio.setCreateGainHandler((_ctx, createDefault) => {
    if (throwOnce) {
      throwOnce = false
      throw new Error('async-gain-fail')
    }
    return createDefault()
  })

  const first = soundPlayer.playLongSfxForMoveUnit(moveCfg)
  const second = soundPlayer.playLongSfxForMoveUnit(moveCfg)
  await flushAsync()
  assert.equal(queueMap.get(moveCfg)?.length, 2)

  resolveFetch(new ArrayBuffer(8))
  await Promise.all([first, second])
  await flushAsync()

  assert.equal(warnings.length, 1)
  assert.equal(audio.startedSources.length, 1)
  assert.equal(queueMap.size, 0)
  assert.ok(deletedMapKeys.includes(moveCfg))

  // Reset ongoing state via pause while keeping buffer cached, then test sync throw path.
  soundPlayer.pause()
  await flushAsync()
  soundPlayer.resume()
  await flushAsync()

  throwOnce = true
  const syncFail = soundPlayer.playLongSfxForMoveUnit(moveCfg)
  const syncFollowUp = soundPlayer.playLongSfxForMoveUnit(moveCfg)
  await Promise.all([syncFail, syncFollowUp])
  await flushAsync()

  assert.equal(warnings.length, 2)
  assert.equal(audio.startedSources.length, 2)
  assert.equal(queueMap.size, 0)

  soundPlayer.resetForTest()
})

test('Sounds_SoundPlayer pause stops active long SFX and clears pending fadeout timer', async () => {
  const h = createSoundPlayerHarness({ initialState: 'running' })
  const { soundPlayer, audio, scheduledTimers, clearedTimers } = h
  const moveCfg = createMoveSfxCfg()
  const ongoingMap = h.trackedMaps[2]

  await soundPlayer.init()
  await soundPlayer.playLongSfxForMoveUnit(moveCfg)
  await flushAsync()

  assert.equal(audio.startedSources.length, 1)
  assert.equal(ongoingMap.size, 1)

  soundPlayer.pause()
  await flushAsync()
  assert.equal(audio.startedSources[0].stopped, true)
  assert.equal(audio.startedSources[0].disconnected, true)
  assert.equal(ongoingMap.size, 0)

  // Subsequent fadeout safely no-ops.
  soundPlayer.fadeoutLongSfxForMoveUnit(moveCfg)
  await flushAsync()
  assert.equal(scheduledTimers.length, 0)

  // Resume, start long SFX, schedule fadeout timer, then pause -> clears timer and stops source.
  soundPlayer.resume()
  await flushAsync()
  await soundPlayer.playLongSfxForMoveUnit(moveCfg)
  await flushAsync()
  assert.equal(audio.startedSources.length, 2)

  soundPlayer.fadeoutLongSfxForMoveUnit(moveCfg)
  await flushAsync()
  assert.equal(scheduledTimers.length, 1)

  soundPlayer.pause()
  assert.ok(clearedTimers.includes(scheduledTimers[0].id))
  assert.equal(audio.startedSources[1].stopped, true)
  assert.equal(audio.startedSources[1].disconnected, true)
  assert.equal(ongoingMap.size, 0)

  soundPlayer.resetForTest()
})

test('Sounds_SoundPlayer resume self-heals desired BGM without duplicating active sources and supports sync resume', async () => {
  const h = createSoundPlayerHarness({ initialState: 'running' })
  const { soundPlayer, audio } = h

  await soundPlayer.init()

  // Deferred BGM fetch finishes while paused -> buffer cached, zero sources started; resume self-heals.
  let resolveBgm1
  h.setFetchBinaryHandler(() => new Promise(resolve => { resolveBgm1 = resolve }))
  soundPlayer.playBgm(1001)
  await flushAsync()
  soundPlayer.pause()
  await flushAsync()
  resolveBgm1(new ArrayBuffer(8))
  await flushAsync()
  assert.equal(audio.startedSources.length, 0)

  soundPlayer.resume()
  await flushAsync()
  assert.equal(audio.startedSources.length, 1)
  assert.equal(soundPlayer.getPlaybackSnapshot().playingBgmCode, 1001)

  // Normal pause -> resume with active BGM does not duplicate source nodes.
  soundPlayer.pause()
  await flushAsync()
  soundPlayer.resume()
  await flushAsync()
  assert.equal(audio.startedSources.length, 1)

  // Switching desired BGM while paused -> resume stops old source and starts new BGM.
  h.setFetchBinaryHandler(async () => new ArrayBuffer(8))
  soundPlayer.pause()
  await flushAsync()
  soundPlayer.playBgm(1002)
  assert.equal(audio.startedSources.length, 1)

  soundPlayer.resume()
  await flushAsync()
  assert.equal(audio.startedSources.length, 2)
  assert.equal(audio.startedSources[0].stopped, true)
  assert.equal(soundPlayer.getPlaybackSnapshot().playingBgmCode, 1002)

  // Synchronous ctx.resume() (returns undefined) also syncs store and self-heals BGM.
  soundPlayer.pause()
  await flushAsync()
  soundPlayer.playBgm(1001)
  audio.setResumeHandler(ctx => {
    ctx.state = 'running'
    return undefined
  })
  soundPlayer.resume()
  await flushAsync()
  assert.equal(soundPlayer.getPlaybackSnapshot().isUnlocked, true)
  assert.equal(soundPlayer.getPlaybackSnapshot().playingBgmCode, 1001)
  assert.equal(audio.startedSources.length, 3)
  assert.equal(audio.startedSources[1].stopped, true)

  soundPlayer.resetForTest()
})

test('Sounds_SoundPlayer dispose clears caches, ongoing long SFX, timers, and queues; resetForTest closes AudioContext safely', async () => {
  const h = createSoundPlayerHarness({ initialState: 'running' })
  const { soundPlayer, audio, fetchCalls, scheduledTimers, clearedTimers } = h
  const moveCfg = createMoveSfxCfg()
  const [bgmCache, ongoingMap, queueMap, longCache, shortCache] = h.trackedMaps.slice(1)

  await soundPlayer.init()
  soundPlayer.playBgm(1001)
  await soundPlayer.playShortSfx(1)
  await soundPlayer.playLongSfxForMoveUnit(moveCfg)
  await flushAsync()
  soundPlayer.fadeoutLongSfxForMoveUnit(moveCfg)
  await flushAsync()

  assert.equal(bgmCache.size, 1)
  assert.equal(shortCache.size, 1)
  assert.equal(longCache.size, 1)
  assert.equal(ongoingMap.size, 1)
  assert.equal(scheduledTimers.length, 1)
  const fetchCountBeforeDispose = fetchCalls.length

  soundPlayer.dispose()
  assert.equal(bgmCache.size, 0)
  assert.equal(shortCache.size, 0)
  assert.equal(longCache.size, 0)
  assert.equal(ongoingMap.size, 0)
  assert.equal(queueMap.size, 0)
  assert.equal(audio.startedSources[0].stopped, true)
  assert.equal(audio.startedSources[2].stopped, true)
  assert.ok(clearedTimers.includes(scheduledTimers[0].id))

  // AudioContext remains reusable after dispose(), and cleared long-SFX cache forces a fresh fetch.
  await soundPlayer.playLongSfxForMoveUnit(moveCfg)
  await flushAsync()
  assert.equal(fetchCalls.length, fetchCountBeforeDispose + 1)

  // Normal resetForTest() calls close() once.
  soundPlayer.resetForTest()
  assert.equal(audio.getCloseCalls(), 1)

  // Rejecting async close() is swallowed without unhandled rejection.
  audio.setCloseHandler(async () => { throw new Error('close-reject') })
  await soundPlayer.init()
  assert.doesNotThrow(() => soundPlayer.resetForTest())
  await flushAsync()
  assert.equal(audio.getCloseCalls(), 2)

  // Synchronously throwing close() is swallowed.
  audio.setCloseHandler(() => { throw new Error('close-sync-throw') })
  await soundPlayer.init()
  assert.doesNotThrow(() => soundPlayer.resetForTest())
  assert.equal(audio.getCloseCalls(), 3)

  // Missing close() is tolerated without throwing.
  const hNoClose = createSoundPlayerHarness({ initialState: 'running', omitClose: true })
  await hNoClose.soundPlayer.init()
  assert.doesNotThrow(() => hNoClose.soundPlayer.resetForTest())
  assert.equal(hNoClose.audio.getCloseCalls(), 0)
})
