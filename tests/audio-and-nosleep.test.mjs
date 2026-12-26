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
  let shouldConstructThrow = options.shouldConstructThrow ?? false
  let resumeHandler = options.resumeHandler ?? (async ctx => { ctx.state = 'running' })
  let suspendHandler = options.suspendHandler ?? (async ctx => { ctx.state = 'suspended' })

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
      createdContexts.push(this)
    }
    createGain() {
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
    setConstructThrow: value => { shouldConstructThrow = value },
    setResumeHandler: fn => { resumeHandler = fn },
    setSuspendHandler: fn => { suspendHandler = fn },
  }
}

function createSoundPlayerHarness(options = {}) {
  const audio = createFakeAudioContextController(options)
  const toasts = []
  const storeUpdates = []
  const events = []
  const listeners = new Map()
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
  ])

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
      BgmSfxCode: { None: 0, Lobby: 1001 },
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
    Logger: { log() {}, warn() {}, error() {} },
    Sounds_Utils: { getBgmSfxCfg: code => bgmCfgs.get(code) ?? null },
    Helpers_AssetLoader: { fetchBinary: async () => new ArrayBuffer(8) },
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
      Map,
      Set,
      Array,
      Object,
      Boolean,
      Math,
      Date,
      Promise,
      AudioContext: audio.FakeAudioContext,
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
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
