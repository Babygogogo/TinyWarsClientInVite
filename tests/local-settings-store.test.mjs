import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

const toPlain = value => JSON.parse(JSON.stringify(value))

function createMemoryStorage() {
  const map = new Map()
  return {
    map,
    storage: {
      getItem: key => (map.has(key) ? map.get(key) : null),
      setItem: (key, value) => { map.set(key, String(value)) },
      removeItem: key => { map.delete(key) },
      clear: () => { map.clear() },
    },
  }
}

function createFakeAudioContextClass() {
  const gains = []
  class FakeGainNode {
    constructor() {
      this.gain = {
        value: 1,
        calls: [],
        setValueAtTime: (val, time) => {
          this.gain.value = val
          this.gain.calls.push({ val, time })
        },
        cancelScheduledValues: () => {},
        exponentialRampToValueAtTime: () => {},
      }
    }
    connect() {}
  }
  class FakeAudioContext {
    constructor() {
      this.currentTime = 0
      this.destination = {}
    }
    createGain() {
      const node = new FakeGainNode()
      gains.push(node)
      return node
    }
    resume() {}
    suspend() {}
  }
  return { FakeAudioContext, gains }
}

test('LocalSettingsStore exposes frozen defaults matching LocalData_Storage and keeps stable references', async () => {
  const { storage } = createMemoryStorage()
  const load = await loadInternalModules({
    window: { URL, Number, GAME_VERSION: 'Test', localStorage: storage },
    localStorage: undefined,
  })
  const store = await load(path.join(srcDir, 'appSessions', 'LocalSettingsStore.ts'))
  const localDataStorage = await load(path.join(srcDir, 'localData', 'Storage.ts'))

  store.reset()
  const s0 = store.getSnapshot()
  assert.equal(Object.isFrozen(s0), true)
  assert.equal(Object.isFrozen(s0.audio), true)
  assert.equal(Object.isFrozen(s0.graphics), true)
  assert.equal(Object.isFrozen(s0.replay), true)
  assert.equal(Object.isFrozen(s0.mapEditor), true)
  assert.equal(Object.isFrozen(s0.display), true)
  assert.equal(s0.revision, 0)
  assert.equal(store.getSnapshot(), s0)

  assert.deepEqual(toPlain({
    audio: s0.audio,
    graphics: s0.graphics,
    replay: s0.replay,
    mapEditor: s0.mapEditor,
    display: s0.display,
  }), {
    audio: {
      isMainMute: localDataStorage.getIsSoundMainMute(),
      mainVolume: localDataStorage.getSoundMainVolume(),
      isBgmMute: localDataStorage.getIsSoundBgmMute(),
      bgmVolume: localDataStorage.getSoundBgmVolume(),
      isEffectMute: localDataStorage.getIsSoundEffectMute(),
      effectVolume: localDataStorage.getSoundEffectVolume(),
    },
    graphics: {
      showTileAnimation: localDataStorage.getShowTileAnimation(),
      showUnitAnimation: localDataStorage.getShowUnitAnimation(),
      showWeatherAnimation: localDataStorage.getShowWeatherAnimation(),
    },
    replay: {
      pauseTime: localDataStorage.getReplayPauseTime(),
      isShowTurnStartPopup: localDataStorage.getIsShowReplayTurnStartPopup(),
    },
    mapEditor: {
      showAutoAdjustToggle: localDataStorage.getShowMapEditorAutoAdjustToggle(),
      showExportMapCachePopup: localDataStorage.getShowExportMapCachePopup(),
    },
    display: {
      screenOrientation: localDataStorage.getScreenOrientation(),
      stageScale: localDataStorage.getStageScale(),
    },
  })
})

test('LocalSettingsStore preserves structural sharing, skips no-ops, normalizes numbers, and guards immutability', async () => {
  const load = await loadInternalModules()
  const store = await load(path.join(srcDir, 'appSessions', 'LocalSettingsStore.ts'))

  store.reset()
  const s0 = store.getSnapshot()
  const seen = []
  const unsub = store.subscribe(snap => seen.push(snap))

  // Empty patch, undefined fields, and identical values must be strict no-ops.
  assert.equal(store.updateSlices({}), s0)
  assert.equal(store.updateSlices({ audio: { mainVolume: undefined } }), s0)
  assert.equal(store.updateSlices({
    audio: { ...s0.audio },
    graphics: { ...s0.graphics },
    replay: { ...s0.replay },
    mapEditor: { ...s0.mapEditor },
    display: { ...s0.display },
  }), s0)
  assert.equal(seen.length, 0)

  // Updating only audio preserves the other 4 slice references.
  const audioPatch = { mainVolume: 0.6 }
  const s1 = store.updateSlices({ audio: audioPatch })
  audioPatch.mainVolume = 0
  assert.equal(s1.revision, 1)
  assert.equal(seen.length, 1)
  assert.equal(seen[0], s1)
  assert.equal(s1.audio.mainVolume, 0.6)
  assert.notEqual(s1.audio, s0.audio)
  assert.equal(s1.graphics, s0.graphics)
  assert.equal(s1.replay, s0.replay)
  assert.equal(s1.mapEditor, s0.mapEditor)
  assert.equal(s1.display, s0.display)

  // Volume clamping, -0 normalization, and non-finite fallback.
  const s2 = store.updateSlices({
    audio: { mainVolume: 2.5, bgmVolume: -0.5, effectVolume: NaN },
  })
  assert.equal(s2.revision, 2)
  assert.equal(s2.audio.mainVolume, 1)
  assert.equal(Object.is(s2.audio.bgmVolume, 0), true)
  assert.equal(s2.audio.effectVolume, 1)

  const s2b = store.updateSlices({
    audio: { mainVolume: Infinity, bgmVolume: -Infinity, effectVolume: -0 },
  })
  assert.equal(s2b.revision, 3)
  assert.equal(s2b.audio.mainVolume, 1)
  assert.equal(Object.is(s2b.audio.bgmVolume, 0), true)
  assert.equal(Object.is(s2b.audio.effectVolume, 0), true)

  // Non-finite numeric fields fall back to previous value; -0 normalizes to 0.
  const s3 = store.updateSlices({
    replay: { pauseTime: NaN },
    display: { screenOrientation: -0, stageScale: Infinity },
  })
  assert.equal(s3, s2b)
  assert.equal(s3.revision, 3)

  const s4 = store.updateSlices({
    replay: { pauseTime: 1200 },
    display: { screenOrientation: 1, stageScale: 150 },
  })
  assert.equal(s4.revision, 4)
  assert.equal(s4.audio, s2b.audio)
  assert.equal(s4.graphics, s2b.graphics)
  assert.equal(s4.mapEditor, s2b.mapEditor)
  assert.equal(s4.replay.pauseTime, 1200)
  assert.equal(s4.display.screenOrientation, 1)
  assert.equal(s4.display.stageScale, 150)

  const s4b = store.updateSlices({
    replay: { pauseTime: Infinity },
    display: { screenOrientation: NaN, stageScale: -Infinity },
  })
  assert.equal(s4b, s4)

  // hydrate updates atomically and is a no-op when equal.
  const hydrated = store.hydrate({
    audio: { isMainMute: true, mainVolume: 0.4, isBgmMute: false, bgmVolume: 0.8, isEffectMute: true, effectVolume: 0.3 },
    graphics: { showTileAnimation: false, showUnitAnimation: false, showWeatherAnimation: false },
    replay: { pauseTime: 250, isShowTurnStartPopup: false },
    mapEditor: { showAutoAdjustToggle: false, showExportMapCachePopup: false },
    display: { screenOrientation: 2, stageScale: 125 },
  })
  assert.equal(hydrated.revision, 5)
  assert.equal(store.hydrate({
    audio: { ...hydrated.audio },
    graphics: { ...hydrated.graphics },
    replay: { ...hydrated.replay },
    mapEditor: { ...hydrated.mapEditor },
    display: { ...hydrated.display },
  }), hydrated)

  // Idempotent and re-entrant unsubscribe.
  unsub()
  unsub()
  let unsubB = () => {}
  let bCalls = 0
  const unsubA = store.subscribe(() => { unsubB() })
  unsubB = store.subscribe(() => { ++bCalls })
  store.updateSlices({ graphics: { showTileAnimation: true } })
  assert.equal(bCalls, 0)
  unsubA()

  // reset clears snapshot and listeners.
  let afterReset = false
  store.subscribe(() => { afterReset = true })
  const resetSnap = store.reset()
  assert.equal(resetSnap, s0)
  assert.equal(store.getSnapshot(), s0)
  store.updateSlices({ display: { stageScale: 200 } })
  assert.equal(afterReset, false)
  store.reset()
})

test('LocalData_Storage passively syncs all 15 global setters, ignores excluded keys, and hydrates pre-seeded storage', async () => {
  const { map, storage } = createMemoryStorage()
  const prefix = 'TinyWarsStorage_Test_'
  map.set(`${prefix}SoundMainMute`, '1')
  map.set(`${prefix}SoundMainVolume`, '0.5')
  map.set(`${prefix}SoundBgmMute`, '1')
  map.set(`${prefix}SoundBgmVolume`, '0.7')
  map.set(`${prefix}SoundEffectMute`, '1')
  map.set(`${prefix}SoundEffectVolume`, '0.3')
  map.set(`${prefix}ShowTileAnimation`, '0')
  map.set(`${prefix}ShowUnitAnimation`, '0')
  map.set(`${prefix}ShowWeatherAnimation`, '0')
  map.set(`${prefix}ReplayPauseTime`, '800')
  map.set(`${prefix}ShowReplayTurnStartPopup`, '0')
  map.set(`${prefix}ShowMapEditorAutoAdjustToggle`, '0')
  map.set(`${prefix}ShowExportMapCachePopup`, '0')
  map.set(`${prefix}ScreenOrientation`, '2')
  map.set(`${prefix}StageScale`, '140')

  const load = await loadInternalModules({
    window: { URL, Number, GAME_VERSION: 'Test', localStorage: storage },
    localStorage: undefined,
  })
  const store = await load(path.join(srcDir, 'appSessions', 'LocalSettingsStore.ts'))
  const localDataStorage = await load(path.join(srcDir, 'localData', 'Storage.ts'))

  store.reset()
  assert.equal(store.getSnapshot().revision, 0)

  localDataStorage.syncGlobalSettingsToStore()
  assert.deepEqual(toPlain(store.getSnapshot()), {
    audio: {
      isMainMute: true,
      mainVolume: 0.5,
      isBgmMute: true,
      bgmVolume: 0.7,
      isEffectMute: true,
      effectVolume: 0.3,
    },
    graphics: {
      showTileAnimation: false,
      showUnitAnimation: false,
      showWeatherAnimation: false,
    },
    replay: {
      pauseTime: 800,
      isShowTurnStartPopup: false,
    },
    mapEditor: {
      showAutoAdjustToggle: false,
      showExportMapCachePopup: false,
    },
    display: {
      screenOrientation: 2,
      stageScale: 140,
    },
    revision: 1,
  })

  // Reset to defaults and verify each of the 15 setters individually syncs.
  store.reset()
  localDataStorage.setIsSoundMainMute(true)
  localDataStorage.setSoundMainVolume(0.4)
  localDataStorage.setIsSoundBgmMute(true)
  localDataStorage.setSoundBgmVolume(0.6)
  localDataStorage.setIsSoundEffectMute(true)
  localDataStorage.setSoundEffectVolume(0.2)
  localDataStorage.setShowTileAnimation(false)
  localDataStorage.setShowUnitAnimation(false)
  localDataStorage.setShowWeatherAnimation(false)
  localDataStorage.setReplayPauseTime(950)
  localDataStorage.setIsShowReplayTurnStartPopup(false)
  localDataStorage.setShowMapEditorAutoAdjustToggle(false)
  localDataStorage.setShowExportMapCachePopup(false)
  localDataStorage.setScreenRotation(3)
  localDataStorage.setStageScale(160)

  assert.deepEqual(toPlain(store.getSnapshot()), {
    audio: {
      isMainMute: true,
      mainVolume: 0.4,
      isBgmMute: true,
      bgmVolume: 0.6,
      isEffectMute: true,
      effectVolume: 0.2,
    },
    graphics: {
      showTileAnimation: false,
      showUnitAnimation: false,
      showWeatherAnimation: false,
    },
    replay: {
      pauseTime: 950,
      isShowTurnStartPopup: false,
    },
    mapEditor: {
      showAutoAdjustToggle: false,
      showExportMapCachePopup: false,
    },
    display: {
      screenOrientation: 3,
      stageScale: 160,
    },
    revision: 15,
  })

  // Excluded setters must not mutate LocalSettingsStore or bump revision.
  const beforeExcluded = store.getSnapshot()
  localDataStorage.setAccount('alice')
  localDataStorage.setSavedSessionToken('session-tok')
  localDataStorage.setSavedSessionAccount('alice')
  localDataStorage.setIsRememberSession(false)
  localDataStorage.clearSavedSessionToken()
  localDataStorage.clearSavedSessionAccount()
  localDataStorage.purgeLegacyPassword()
  localDataStorage.setSilentLoginToken('tok')
  localDataStorage.clearSilentLoginToken()
  localDataStorage.setLanguageType(1)
  localDataStorage.setIsAutoTourneyNotified(9, true)
  localDataStorage.setMpwOverridingSkinIdArray(10, [1, 2])
  localDataStorage.setRwOverridingSkinIdArray(20, [3])
  localDataStorage.setMpwBoardViewTransformId(10, 1)
  localDataStorage.setRwBoardViewTransformId(20, 2)
  localDataStorage.setSpwBoardViewTransformId(1, 0, 3)
  assert.equal(store.getSnapshot(), beforeExcluded)
})

test('Sounds_SoundPlayer passively syncs audio slice on init() and all 6 memory setters without writing localStorage', async () => {
  const { map, storage } = createMemoryStorage()
  const { FakeAudioContext } = createFakeAudioContextClass()
  const load = await loadInternalModules({
    AudioContext: FakeAudioContext,
    window: { URL, Number, GAME_VERSION: 'Test', localStorage: storage },
    localStorage: undefined,
  })
  const store = await load(path.join(srcDir, 'appSessions', 'LocalSettingsStore.ts'))
  const soundPlayer = await load(path.join(srcDir, 'sounds', 'SoundPlayer.ts'))

  // Drift the store away from storage defaults before init(); init() must realign audio slice.
  store.reset()
  store.updateSlices({
    audio: {
      isMainMute: true,
      mainVolume: 0.9,
      isBgmMute: true,
      bgmVolume: 0.1,
      isEffectMute: true,
      effectVolume: 0.2,
    },
  })

  await soundPlayer.init()
  const afterInit = store.getSnapshot()
  assert.deepEqual(toPlain(afterInit.audio), {
    isMainMute: false,
    mainVolume: 0.25,
    isBgmMute: false,
    bgmVolume: 1,
    isEffectMute: false,
    effectVolume: 1,
  })

  const nonAudioBefore = {
    graphics: afterInit.graphics,
    replay: afterInit.replay,
    mapEditor: afterInit.mapEditor,
    display: afterInit.display,
  }
  const storageSizeBefore = map.size

  soundPlayer.setIsMainMute(true)
  soundPlayer.setMainVolume(0.55)
  soundPlayer.setIsBgmMute(true)
  soundPlayer.setBgmVolume(0.65)
  soundPlayer.setIsEffectMute(true)
  soundPlayer.setEffectVolume(0.35)

  const afterSetters = store.getSnapshot()
  assert.deepEqual(toPlain(afterSetters.audio), {
    isMainMute: true,
    mainVolume: 0.55,
    isBgmMute: true,
    bgmVolume: 0.65,
    isEffectMute: true,
    effectVolume: 0.35,
  })
  assert.equal(afterSetters.graphics, nonAudioBefore.graphics)
  assert.equal(afterSetters.replay, nonAudioBefore.replay)
  assert.equal(afterSetters.mapEditor, nonAudioBefore.mapEditor)
  assert.equal(afterSetters.display, nonAudioBefore.display)
  assert.equal(map.size, storageSizeBefore)

  // isForce = true path also syncs even when value matches existing in-memory state.
  store.updateSlices({ audio: { isMainMute: false, mainVolume: 0.1 } })
  soundPlayer.setIsMainMute(true, true)
  soundPlayer.setMainVolume(0.55, true)
  assert.equal(store.getSnapshot().audio.isMainMute, true)
  assert.equal(store.getSnapshot().audio.mainVolume, 0.55)
})
