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
  class FakeAudioContext {
    constructor() {
      this.currentTime = 0
      this.destination = {}
    }
    createGain() {
      return new FakeGainNode()
    }
    resume() {}
    suspend() {}
  }
  return FakeAudioContext
}

function createTrackingTimers() {
  const intervals = new Set()
  const timeouts = new Set()
  const origSetInterval = globalThis.setInterval
  const origClearInterval = globalThis.clearInterval
  const origSetTimeout = globalThis.setTimeout
  const origClearTimeout = globalThis.clearTimeout
  return {
    globals: {
      setInterval: (fn, ms, ...args) => {
        const id = origSetInterval(fn, ms, ...args)
        intervals.add(id)
        return id
      },
      clearInterval: id => {
        intervals.delete(id)
        return origClearInterval(id)
      },
      setTimeout: (fn, ms, ...args) => {
        const id = origSetTimeout(fn, ms, ...args)
        timeouts.add(id)
        return id
      },
      clearTimeout: id => {
        timeouts.delete(id)
        return origClearTimeout(id)
      },
    },
    cleanup() {
      for (const id of intervals) origClearInterval(id)
      for (const id of timeouts) origClearTimeout(id)
      intervals.clear()
      timeouts.clear()
    },
  }
}

test('LocalSettingsController graphics, audio, replay, mapEditor, and display commands delegate cleanly through runtime adapter', async () => {
  const load = await loadInternalModules()
  const ctrl = await load(path.join(srcDir, 'appSessions', 'LocalSettingsController.ts'))

  const calls = []
  let confirmedScale = 120
  let shouldApkThrow = false
  const appliedScales = []

  ctrl.resetForTest()
  ctrl.setStageScaleApplier(scale => appliedScales.push(scale))
  ctrl.setRuntimeAdapterForTest({
    setShowTileAnimationStore: show => calls.push(['setShowTileAnimationStore', show]),
    setShowUnitAnimationStore: show => calls.push(['setShowUnitAnimationStore', show]),
    setShowWeatherAnimationStore: show => calls.push(['setShowWeatherAnimationStore', show]),
    startTileAnimationTick: () => calls.push(['startTileAnimationTick']),
    stopTileAnimationTick: () => calls.push(['stopTileAnimationTick']),
    startUnitAnimationTick: () => calls.push(['startUnitAnimationTick']),
    stopUnitAnimationTick: () => calls.push(['stopUnitAnimationTick']),
    dispatchWeatherAnimationChanged: () => calls.push(['dispatchWeatherAnimationChanged']),
    setMainMute: v => calls.push(['setMainMute', v]),
    setMainVolume: v => calls.push(['setMainVolume', v]),
    setBgmMute: v => calls.push(['setBgmMute', v]),
    setBgmVolume: v => calls.push(['setBgmVolume', v]),
    setEffectMute: v => calls.push(['setEffectMute', v]),
    setEffectVolume: v => calls.push(['setEffectVolume', v]),
    persistMainMute: () => calls.push(['persistMainMute']),
    persistMainVolume: () => calls.push(['persistMainVolume']),
    persistBgmMute: () => calls.push(['persistBgmMute']),
    persistBgmVolume: () => calls.push(['persistBgmVolume']),
    persistEffectMute: () => calls.push(['persistEffectMute']),
    persistEffectVolume: () => calls.push(['persistEffectVolume']),
    setReplayPauseTimeStore: v => calls.push(['setReplayPauseTimeStore', v]),
    setShowReplayTurnStartPopupStore: v => calls.push(['setShowReplayTurnStartPopupStore', v]),
    setShowAutoAdjustToggleStore: v => calls.push(['setShowAutoAdjustToggleStore', v]),
    dispatchAutoAdjustToggleChanged: () => calls.push(['dispatchAutoAdjustToggleChanged']),
    setShowExportMapCachePopupStore: v => calls.push(['setShowExportMapCachePopupStore', v]),
    setScreenOrientationStore: v => calls.push(['setScreenOrientationStore', v]),
    applyApkScreenOrientation: v => {
      calls.push(['applyApkScreenOrientation', v])
      if (shouldApkThrow) {
        throw new Error('apk error')
      }
    },
    setStageScaleStore: v => {
      confirmedScale = v
      calls.push(['setStageScaleStore', v])
    },
    getConfirmedStageScale: () => confirmedScale,
  })

  try {
    // Graphics
    ctrl.setShowTileAnimation(false)
    ctrl.setShowTileAnimation(true)
    ctrl.setShowUnitAnimation(false)
    ctrl.setShowUnitAnimation(true)
    ctrl.setShowWeatherAnimation(false)
    assert.deepEqual(calls, [
      ['setShowTileAnimationStore', false],
      ['stopTileAnimationTick'],
      ['setShowTileAnimationStore', true],
      ['startTileAnimationTick'],
      ['setShowUnitAnimationStore', false],
      ['stopUnitAnimationTick'],
      ['setShowUnitAnimationStore', true],
      ['startUnitAnimationTick'],
      ['setShowWeatherAnimationStore', false],
      ['dispatchWeatherAnimationChanged'],
    ])

    // Audio: persist: false skips persist*, default / persist: true calls persist*
    calls.length = 0
    ctrl.setMainVolume(0.4, { persist: false })
    ctrl.setIsMainMute(true, { persist: false })
    ctrl.setBgmVolume(0.6, { persist: false })
    ctrl.setIsBgmMute(true, { persist: false })
    ctrl.setEffectVolume(0.2, { persist: false })
    ctrl.setIsEffectMute(true, { persist: false })
    assert.deepEqual(calls, [
      ['setMainVolume', 0.4],
      ['setMainMute', true],
      ['setBgmVolume', 0.6],
      ['setBgmMute', true],
      ['setEffectVolume', 0.2],
      ['setEffectMute', true],
    ])

    calls.length = 0
    ctrl.setMainVolume(0.5)
    ctrl.setIsMainMute(false, { persist: true })
    ctrl.setBgmVolume(0.7)
    ctrl.setIsBgmMute(false, { persist: true })
    ctrl.setEffectVolume(0.8)
    ctrl.setIsEffectMute(false, { persist: true })
    assert.deepEqual(calls, [
      ['setMainVolume', 0.5],
      ['persistMainVolume'],
      ['setMainMute', false],
      ['persistMainMute'],
      ['setBgmVolume', 0.7],
      ['persistBgmVolume'],
      ['setBgmMute', false],
      ['persistBgmMute'],
      ['setEffectVolume', 0.8],
      ['persistEffectVolume'],
      ['setEffectMute', false],
      ['persistEffectMute'],
    ])

    calls.length = 0
    ctrl.persistAudioSettings()
    assert.deepEqual(calls, [
      ['persistMainMute'],
      ['persistMainVolume'],
      ['persistBgmMute'],
      ['persistBgmVolume'],
      ['persistEffectMute'],
      ['persistEffectVolume'],
    ])

    // Replay & MapEditor
    calls.length = 0
    ctrl.setReplayPauseTime(900)
    ctrl.setIsShowReplayTurnStartPopup(false)
    ctrl.setShowMapEditorAutoAdjustToggle(false)
    ctrl.setShowExportMapCachePopup(false)
    assert.deepEqual(calls, [
      ['setReplayPauseTimeStore', 900],
      ['setShowReplayTurnStartPopupStore', false],
      ['setShowAutoAdjustToggleStore', false],
      ['dispatchAutoAdjustToggleChanged'],
      ['setShowExportMapCachePopupStore', false],
    ])

    // Display: screen orientation success vs APK error
    calls.length = 0
    assert.equal(ctrl.setScreenOrientation(2), true)
    assert.deepEqual(calls, [
      ['applyApkScreenOrientation', 2],
      ['setScreenOrientationStore', 2],
    ])

    calls.length = 0
    shouldApkThrow = true
    assert.equal(ctrl.setScreenOrientation(3), false)
    assert.deepEqual(calls, [
      ['applyApkScreenOrientation', 3],
    ])

    // Display: stageScale preview / commit / revert
    calls.length = 0
    appliedScales.length = 0
    ctrl.previewStageScale(180)
    assert.deepEqual(calls, [])
    assert.deepEqual(appliedScales, [180])

    ctrl.revertStageScale()
    assert.deepEqual(appliedScales, [180, 120])

    ctrl.commitStageScale(150)
    assert.deepEqual(calls, [['setStageScaleStore', 150]])
    assert.deepEqual(appliedScales, [180, 120, 150])

    ctrl.previewStageScale(220)
    ctrl.revertStageScale()
    assert.deepEqual(appliedScales, [180, 120, 150, 220, 150])

    // resetForTest clears stageScale applier and restores default adapter
    appliedScales.length = 0
    ctrl.resetForTest()
    ctrl.previewStageScale(250)
    assert.deepEqual(appliedScales, [])
  } finally {
    ctrl.resetForTest()
  }
})

test('LocalSettingsController integrates with LocalSettingsStore, LocalData_Storage, SoundPlayer, CommonModel, Notifications, and TW_APK_INJECT', async () => {
  const { map, storage } = createMemoryStorage()
  const prefix = 'TinyWarsStorage_Test_'
  const timers = createTrackingTimers()
  const apkCalls = []
  let apkShouldThrow = false
  const win = {
    URL,
    Number,
    GAME_VERSION: 'Test',
    localStorage: storage,
    TW_APK_INJECT: {
      setScreenOrientation: orientation => {
        apkCalls.push(orientation)
        if (apkShouldThrow) {
          throw new Error('orientation failed')
        }
      },
    },
  }

  const load = await loadInternalModules({
    ...timers.globals,
    AudioContext: createFakeAudioContextClass(),
    window: win,
    localStorage: undefined,
  })
  const ctrl = await load(path.join(srcDir, 'appSessions', 'LocalSettingsController.ts'))
  const store = await load(path.join(srcDir, 'appSessions', 'LocalSettingsStore.ts'))
  const soundPlayer = await load(path.join(srcDir, 'sounds', 'SoundPlayer.ts'))
  const commonModel = await load(path.join(srcDir, 'common', 'model', 'CommonModel.ts'))
  const dispatcher = await load(path.join(srcDir, 'notifications', 'Dispatcher.ts'))

  const notified = []
  const unsubWeather = dispatcher.addEventListener('UserSettingsIsShowWeatherAnimationChanged', () => {
    notified.push('weather')
  })
  const unsubAutoAdjust = dispatcher.addEventListener('MeAutoAdjustToggleVisibilityChanged', () => {
    notified.push('autoAdjust')
  })

  try {
    ctrl.resetForTest()
    store.reset()
    await soundPlayer.init()

    // Graphics integration: ticks and notifications
    ctrl.setShowTileAnimation(true)
    assert.equal(commonModel.checkIsTileAnimationTicking(), true)
    assert.equal(store.getSnapshot().graphics.showTileAnimation, true)
    assert.equal(map.get(`${prefix}ShowTileAnimation`), '1')

    ctrl.setShowTileAnimation(false)
    assert.equal(commonModel.checkIsTileAnimationTicking(), false)
    assert.equal(store.getSnapshot().graphics.showTileAnimation, false)
    assert.equal(map.get(`${prefix}ShowTileAnimation`), '0')

    ctrl.setShowUnitAnimation(true)
    assert.equal(commonModel.getIsUnitAnimationTicking(), true)
    assert.equal(store.getSnapshot().graphics.showUnitAnimation, true)
    assert.equal(map.get(`${prefix}ShowUnitAnimation`), '1')

    ctrl.setShowUnitAnimation(false)
    assert.equal(commonModel.getIsUnitAnimationTicking(), false)
    assert.equal(store.getSnapshot().graphics.showUnitAnimation, false)
    assert.equal(map.get(`${prefix}ShowUnitAnimation`), '0')

    ctrl.setShowWeatherAnimation(false)
    assert.equal(store.getSnapshot().graphics.showWeatherAnimation, false)
    assert.equal(map.get(`${prefix}ShowWeatherAnimation`), '0')
    assert.deepEqual(notified, ['weather'])

    // Audio integration: persist: false updates Store/memory only; persistAudioSettings flushes all 6 keys
    const storageKeysBeforeAudio = map.size
    ctrl.setMainVolume(0.33, { persist: false })
    ctrl.setIsMainMute(true, { persist: false })
    ctrl.setBgmVolume(0.44, { persist: false })
    ctrl.setIsBgmMute(true, { persist: false })
    ctrl.setEffectVolume(0.55, { persist: false })
    ctrl.setIsEffectMute(true, { persist: false })

    assert.equal(map.size, storageKeysBeforeAudio)
    assert.deepEqual(toPlain(store.getSnapshot().audio), {
      isMainMute: true,
      mainVolume: 0.33,
      isBgmMute: true,
      bgmVolume: 0.44,
      isEffectMute: true,
      effectVolume: 0.55,
    })

    ctrl.persistAudioSettings()
    assert.equal(map.get(`${prefix}SoundMainMute`), '1')
    assert.equal(map.get(`${prefix}SoundMainVolume`), '0.33')
    assert.equal(map.get(`${prefix}SoundBgmMute`), '1')
    assert.equal(map.get(`${prefix}SoundBgmVolume`), '0.44')
    assert.equal(map.get(`${prefix}SoundEffectMute`), '1')
    assert.equal(map.get(`${prefix}SoundEffectVolume`), '0.55')

    // Replay & MapEditor integration
    ctrl.setReplayPauseTime(1234)
    ctrl.setIsShowReplayTurnStartPopup(false)
    ctrl.setShowMapEditorAutoAdjustToggle(false)
    ctrl.setShowExportMapCachePopup(false)
    assert.equal(map.get(`${prefix}ReplayPauseTime`), '1234')
    assert.equal(map.get(`${prefix}ShowReplayTurnStartPopup`), '0')
    assert.equal(map.get(`${prefix}ShowMapEditorAutoAdjustToggle`), '0')
    assert.equal(map.get(`${prefix}ShowExportMapCachePopup`), '0')
    assert.equal(store.getSnapshot().replay.pauseTime, 1234)
    assert.equal(store.getSnapshot().replay.isShowTurnStartPopup, false)
    assert.equal(store.getSnapshot().mapEditor.showAutoAdjustToggle, false)
    assert.equal(store.getSnapshot().mapEditor.showExportMapCachePopup, false)
    assert.deepEqual(notified, ['weather', 'autoAdjust'])

    // StageScale preview / commit / revert integration
    const applied = []
    ctrl.previewStageScale(160) // safe no-op without applier
    assert.equal(store.getSnapshot().display.stageScale, 100)
    assert.equal(map.has(`${prefix}StageScale`), false)

    ctrl.setStageScaleApplier(scale => applied.push(scale))
    ctrl.previewStageScale(175)
    assert.deepEqual(applied, [175])
    assert.equal(store.getSnapshot().display.stageScale, 100)
    assert.equal(map.has(`${prefix}StageScale`), false)

    ctrl.revertStageScale()
    assert.deepEqual(applied, [175, 100])

    ctrl.commitStageScale(145)
    assert.deepEqual(applied, [175, 100, 145])
    assert.equal(store.getSnapshot().display.stageScale, 145)
    assert.equal(map.get(`${prefix}StageScale`), '145')

    ctrl.previewStageScale(210)
    ctrl.revertStageScale()
    assert.deepEqual(applied, [175, 100, 145, 210, 145])

    // Screen orientation with TW_APK_INJECT present (ok -> throw) and absent
    assert.equal(ctrl.setScreenOrientation(1), true)
    assert.deepEqual(apkCalls, [1])
    assert.equal(store.getSnapshot().display.screenOrientation, 1)
    assert.equal(map.get(`${prefix}ScreenOrientation`), '1')

    apkShouldThrow = true
    assert.equal(ctrl.setScreenOrientation(2), false)
    assert.deepEqual(apkCalls, [1, 2])
    assert.equal(store.getSnapshot().display.screenOrientation, 1)
    assert.equal(map.get(`${prefix}ScreenOrientation`), '1')

    delete win.TW_APK_INJECT
    assert.equal(ctrl.setScreenOrientation(3), true)
    assert.equal(store.getSnapshot().display.screenOrientation, 3)
    assert.equal(map.get(`${prefix}ScreenOrientation`), '3')
  } finally {
    unsubWeather()
    unsubAutoAdjust()
    commonModel.stopTileAnimationTick()
    commonModel.stopUnitAnimationTick()
    timers.cleanup()
    ctrl.resetForTest()
    store.reset()
  }
})

test('LocalSettingsController.applyRemoteSettings updates all slices without storage writes, APK calls, or redundant notifications', async () => {
  const load = await loadInternalModules()
  const ctrl = await load(path.join(srcDir, 'appSessions', 'LocalSettingsController.ts'))
  const store = await load(path.join(srcDir, 'appSessions', 'LocalSettingsStore.ts'))

  const calls = []
  const appliedScales = []

  ctrl.resetForTest()
  store.reset()
  ctrl.setStageScaleApplier(scale => appliedScales.push(scale))
  ctrl.setRuntimeAdapterForTest({
    setShowTileAnimationStore: show => calls.push(['setShowTileAnimationStore', show]),
    setShowUnitAnimationStore: show => calls.push(['setShowUnitAnimationStore', show]),
    setShowWeatherAnimationStore: show => calls.push(['setShowWeatherAnimationStore', show]),
    startTileAnimationTick: () => calls.push(['startTileAnimationTick']),
    stopTileAnimationTick: () => calls.push(['stopTileAnimationTick']),
    startUnitAnimationTick: () => calls.push(['startUnitAnimationTick']),
    stopUnitAnimationTick: () => calls.push(['stopUnitAnimationTick']),
    dispatchWeatherAnimationChanged: () => calls.push(['dispatchWeatherAnimationChanged']),
    setMainMute: v => calls.push(['setMainMute', v]),
    setMainVolume: v => calls.push(['setMainVolume', v]),
    setBgmMute: v => calls.push(['setBgmMute', v]),
    setBgmVolume: v => calls.push(['setBgmVolume', v]),
    setEffectMute: v => calls.push(['setEffectMute', v]),
    setEffectVolume: v => calls.push(['setEffectVolume', v]),
    persistMainMute: () => calls.push(['persistMainMute']),
    persistMainVolume: () => calls.push(['persistMainVolume']),
    persistBgmMute: () => calls.push(['persistBgmMute']),
    persistBgmVolume: () => calls.push(['persistBgmVolume']),
    persistEffectMute: () => calls.push(['persistEffectMute']),
    persistEffectVolume: () => calls.push(['persistEffectVolume']),
    setReplayPauseTimeStore: v => calls.push(['setReplayPauseTimeStore', v]),
    setShowReplayTurnStartPopupStore: v => calls.push(['setShowReplayTurnStartPopupStore', v]),
    setShowAutoAdjustToggleStore: v => calls.push(['setShowAutoAdjustToggleStore', v]),
    dispatchAutoAdjustToggleChanged: () => calls.push(['dispatchAutoAdjustToggleChanged']),
    setShowExportMapCachePopupStore: v => calls.push(['setShowExportMapCachePopupStore', v]),
    setScreenOrientationStore: v => calls.push(['setScreenOrientationStore', v]),
    applyApkScreenOrientation: v => calls.push(['applyApkScreenOrientation', v]),
    setStageScaleStore: v => calls.push(['setStageScaleStore', v]),
    getConfirmedStageScale: () => 100,
  })

  try {
    const patch = {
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
        pauseTime: 900,
        isShowTurnStartPopup: false,
      },
      mapEditor: {
        showAutoAdjustToggle: false,
        showExportMapCachePopup: false,
      },
      display: {
        screenOrientation: 2,
        stageScale: 155,
      },
    }

    ctrl.applyRemoteSettings(patch)
    assert.deepEqual(calls, [
      ['setMainMute', true],
      ['setMainVolume', 0.4],
      ['setBgmMute', true],
      ['setBgmVolume', 0.6],
      ['setEffectMute', true],
      ['setEffectVolume', 0.2],
      ['stopTileAnimationTick'],
      ['stopUnitAnimationTick'],
      ['dispatchWeatherAnimationChanged'],
      ['dispatchAutoAdjustToggleChanged'],
    ])
    assert.deepEqual(appliedScales, [155])
    assert.deepEqual(toPlain(store.getSnapshot()), {
      ...patch,
      revision: 1,
    })

    // Re-applying unchanged patch produces zero side-effect calls and zero revision bump
    calls.length = 0
    appliedScales.length = 0
    ctrl.applyRemoteSettings(patch)
    assert.deepEqual(calls, [])
    assert.deepEqual(appliedScales, [])
    assert.equal(store.getSnapshot().revision, 1)

    // Partial patch turning graphics back on triggers only changed fields
    ctrl.applyRemoteSettings({
      graphics: { showTileAnimation: true, showUnitAnimation: true, showWeatherAnimation: false },
      display: { screenOrientation: 2, stageScale: 155 },
    })
    assert.deepEqual(calls, [
      ['startTileAnimationTick'],
      ['startUnitAnimationTick'],
    ])
    assert.deepEqual(appliedScales, [])
  } finally {
    ctrl.resetForTest()
    store.reset()
  }
})

test('LocalSettingsController.applyRemoteSettings integrates with real Store, SoundPlayer, CommonModel, Notifications, and skips storage/APK', async () => {
  const { map, storage } = createMemoryStorage()
  const timers = createTrackingTimers()
  const apkCalls = []
  const win = {
    URL,
    Number,
    GAME_VERSION: 'Test',
    localStorage: storage,
    TW_APK_INJECT: {
      setScreenOrientation: orientation => apkCalls.push(orientation),
    },
  }

  const load = await loadInternalModules({
    ...timers.globals,
    AudioContext: createFakeAudioContextClass(),
    window: win,
    localStorage: undefined,
  })
  const ctrl = await load(path.join(srcDir, 'appSessions', 'LocalSettingsController.ts'))
  const store = await load(path.join(srcDir, 'appSessions', 'LocalSettingsStore.ts'))
  const soundPlayer = await load(path.join(srcDir, 'sounds', 'SoundPlayer.ts'))
  const commonModel = await load(path.join(srcDir, 'common', 'model', 'CommonModel.ts'))
  const dispatcher = await load(path.join(srcDir, 'notifications', 'Dispatcher.ts'))

  const notified = []
  const appliedScales = []
  const unsubWeather = dispatcher.addEventListener('UserSettingsIsShowWeatherAnimationChanged', () => {
    notified.push('weather')
  })
  const unsubAutoAdjust = dispatcher.addEventListener('MeAutoAdjustToggleVisibilityChanged', () => {
    notified.push('autoAdjust')
  })

  try {
    ctrl.resetForTest()
    store.reset()
    await soundPlayer.init()
    commonModel.startTileAnimationTick()
    commonModel.startUnitAnimationTick()
    ctrl.setStageScaleApplier(scale => appliedScales.push(scale))

    const keysBefore = map.size
    const patch = {
      audio: {
        isMainMute: true,
        mainVolume: 0.35,
        isBgmMute: true,
        bgmVolume: 0.5,
        isEffectMute: true,
        effectVolume: 0.45,
      },
      graphics: {
        showTileAnimation: false,
        showUnitAnimation: false,
        showWeatherAnimation: false,
      },
      replay: {
        pauseTime: 1100,
        isShowTurnStartPopup: false,
      },
      mapEditor: {
        showAutoAdjustToggle: false,
        showExportMapCachePopup: false,
      },
      display: {
        screenOrientation: 1,
        stageScale: 135,
      },
    }

    ctrl.applyRemoteSettings(patch)
    assert.equal(map.size, keysBefore)
    assert.deepEqual(apkCalls, [])
    assert.equal(soundPlayer.getIsMainMute(), true)
    assert.equal(soundPlayer.getMainVolume(), 0.35)
    assert.equal(soundPlayer.getIsBgmMute(), true)
    assert.equal(soundPlayer.getBgmVolume(), 0.5)
    assert.equal(soundPlayer.getIsEffectMute(), true)
    assert.equal(soundPlayer.getEffectVolume(), 0.45)
    assert.equal(commonModel.checkIsTileAnimationTicking(), false)
    assert.equal(commonModel.getIsUnitAnimationTicking(), false)
    assert.deepEqual(notified, ['weather', 'autoAdjust'])
    assert.deepEqual(appliedScales, [135])

    const revAfterFirst = store.getSnapshot().revision
    ctrl.applyRemoteSettings(patch)
    assert.equal(store.getSnapshot().revision, revAfterFirst)
    assert.deepEqual(notified, ['weather', 'autoAdjust'])
    assert.deepEqual(appliedScales, [135])
    assert.equal(map.size, keysBefore)
    assert.deepEqual(apkCalls, [])
  } finally {
    unsubWeather()
    unsubAutoAdjust()
    commonModel.stopTileAnimationTick()
    commonModel.stopUnitAnimationTick()
    timers.cleanup()
    ctrl.resetForTest()
    store.reset()
  }
})
