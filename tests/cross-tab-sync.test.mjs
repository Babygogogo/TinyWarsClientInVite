import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')
const internalPath = path.join(srcDir, 'internal.ts')
const mapRawDataPath = path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Map', 'MapRawData.ts')

const toPlain = value => JSON.parse(JSON.stringify(value))

async function flushMicrotasks(count = 20) {
  for (let i = 0; i < count; ++i) {
    await Promise.resolve()
  }
}

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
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

function createFakeKeyRangeCtor() {
  return class FakeKeyRange {
    constructor(lower, upper, lowerOpen = false, upperOpen = false) {
      this.__isFakeKeyRange = true
      this.lower = lower
      this.upper = upper
      this.lowerOpen = lowerOpen
      this.upperOpen = upperOpen
    }
    static bound(lower, upper, lowerOpen = false, upperOpen = false) {
      return new FakeKeyRange(lower, upper, lowerOpen, upperOpen)
    }
  }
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

function createBroadcastChannelHub() {
  const channelsByName = new Map()
  const posted = []
  const createdNames = []

  class FakeBroadcastChannel {
    constructor(name) {
      this.name = String(name)
      this.onmessage = null
      this.closed = false
      this.closeCalls = 0
      createdNames.push(this.name)
      let set = channelsByName.get(this.name)
      if (!set) {
        set = new Set()
        channelsByName.set(this.name, set)
      }
      set.add(this)
    }
    postMessage(message) {
      if (this.closed) {
        throw new Error('Channel is closed')
      }
      const cloned = structuredClone(message)
      posted.push({
        channelName: this.name,
        data: cloned,
        senderChannel: this,
      })
      const peers = Array.from(channelsByName.get(this.name) ?? [])
      queueMicrotask(() => {
        for (const peer of peers) {
          if (peer === this || peer.closed) continue
          const delivery = { data: structuredClone(cloned) }
          peer.onmessage?.(delivery)
        }
      })
    }
    close() {
      ++this.closeCalls
      this.closed = true
      channelsByName.get(this.name)?.delete(this)
    }
  }

  return {
    BroadcastChannel: FakeBroadcastChannel,
    channelsByName,
    posted,
    createdNames,
  }
}

function createSharedBackingStorage() {
  const map = new Map()
  const emitters = new Map()

  function registerEmitter(tabId, emit) {
    emitters.set(tabId, emit)
    return () => {
      if (emitters.get(tabId) === emit) {
        emitters.delete(tabId)
      }
    }
  }

  function broadcastStorageEvent(senderTabId, event) {
    for (const [id, emit] of Array.from(emitters.entries())) {
      if (id === senderTabId) continue
      emit(event)
    }
  }

  function createTabStorage({ tabId, emitStorageEvents = false }) {
    const writes = []
    return {
      writes,
      storage: {
        getItem: key => (map.has(key) ? map.get(key) : null),
        setItem: (key, value) => {
          const strKey = String(key)
          const strValue = String(value)
          const oldValue = map.has(strKey) ? map.get(strKey) : null
          map.set(strKey, strValue)
          writes.push(['set', strKey, strValue])
          if (emitStorageEvents) {
            broadcastStorageEvent(tabId, { key: strKey, oldValue, newValue: strValue })
          }
        },
        removeItem: key => {
          const strKey = String(key)
          const oldValue = map.has(strKey) ? map.get(strKey) : null
          map.delete(strKey)
          writes.push(['remove', strKey, null])
          if (emitStorageEvents) {
            broadcastStorageEvent(tabId, { key: strKey, oldValue, newValue: null })
          }
        },
        clear: () => {
          map.clear()
          writes.push(['clear', null, null])
          if (emitStorageEvents) {
            broadcastStorageEvent(tabId, { key: null, oldValue: null, newValue: null })
          }
        },
      },
    }
  }

  return {
    map,
    registerEmitter,
    broadcastStorageEvent,
    createTabStorage,
  }
}

function serializeIdbKey(key) {
  return JSON.stringify(key)
}

function matchesKeyRange(key, range) {
  if (range == null) return true
  if (Array.isArray(key) && Array.isArray(range.lower) && Array.isArray(range.upper)) {
    const [k1, k2] = key
    const [l1, l2] = range.lower
    const [u1, u2] = range.upper
    const geLower = k1 > l1 || (k1 === l1 && (range.lowerOpen ? k2 > l2 : k2 >= l2))
    const leUpper = k1 < u1 || (k1 === u1 && (range.upperOpen ? k2 < u2 : k2 <= u2))
    return geLower && leUpper
  }
  return true
}

function cloneIdbRecord(record) {
  if (record == null) return record
  return structuredClone(record)
}

function createSharedIdbBackend() {
  const storesByDb = new Map()

  function getDbMap(dbName) {
    let dbMap = storesByDb.get(dbName)
    if (!dbMap) {
      dbMap = new Map()
      storesByDb.set(dbName, dbMap)
    }
    return dbMap
  }

  function getStoreMap(dbName, storeName) {
    const dbMap = getDbMap(dbName)
    let storeMap = dbMap.get(storeName)
    if (!storeMap) {
      storeMap = new Map()
      dbMap.set(storeName, storeMap)
    }
    return storeMap
  }

  function createTabIndexedDb() {
    let readCount = 0

    function makeTx(dbName, storeName) {
      const storeMap = getStoreMap(dbName, storeName)
      const tx = {
        error: null,
        oncomplete: null,
        onerror: null,
        onabort: null,
        _pending: 0,
        _scheduled: false,
        _abort() {
          queueMicrotask(() => tx.onabort?.())
        },
        _scheduleComplete() {
          if (tx._scheduled) return
          tx._scheduled = true
          queueMicrotask(() => {
            if (tx._pending === 0) {
              tx.oncomplete?.()
            } else {
              tx._scheduled = false
            }
          })
        },
        objectStore() {
          const trackRequest = run => {
            const req = { result: undefined, error: null, onsuccess: null, onerror: null }
            ++tx._pending
            queueMicrotask(() => {
              try {
                req.result = run()
                req.onsuccess?.()
              } catch (err) {
                req.error = err
                tx.error = err
                req.onerror?.()
              } finally {
                --tx._pending
                if (tx._pending === 0) {
                  tx._scheduleComplete()
                }
              }
            })
            return req
          }
          return {
            get(key) {
              ++readCount
              return trackRequest(() => {
                const entry = storeMap.get(serializeIdbKey(key))
                return entry ? cloneIdbRecord(entry.record) : undefined
              })
            },
            getAll(range) {
              ++readCount
              return trackRequest(() => {
                const results = []
                for (const entry of storeMap.values()) {
                  if (matchesKeyRange(entry.key, range)) {
                    results.push(cloneIdbRecord(entry.record))
                  }
                }
                return results
              })
            },
            getAllKeys(range) {
              ++readCount
              return trackRequest(() => {
                const keys = []
                for (const entry of storeMap.values()) {
                  if (matchesKeyRange(entry.key, range)) {
                    keys.push(structuredClone(entry.key))
                  }
                }
                return keys
              })
            },
            put(record) {
              return trackRequest(() => {
                const key = ('key1' in record && 'key2' in record)
                  ? [record.key1, record.key2]
                  : record.key
                storeMap.set(serializeIdbKey(key), {
                  key: structuredClone(key),
                  record: cloneIdbRecord(record),
                })
                return key
              })
            },
            delete(keyOrRange) {
              return trackRequest(() => {
                if (keyOrRange && keyOrRange.__isFakeKeyRange) {
                  for (const [serialized, entry] of Array.from(storeMap.entries())) {
                    if (matchesKeyRange(entry.key, keyOrRange)) {
                      storeMap.delete(serialized)
                    }
                  }
                } else {
                  storeMap.delete(serializeIdbKey(keyOrRange))
                }
                return undefined
              })
            },
            clear() {
              return trackRequest(() => {
                storeMap.clear()
                return undefined
              })
            },
          }
        },
      }
      return tx
    }

    return {
      indexedDB: {
        open(name) {
          const dbName = String(name)
          const db = {
            version: 1,
            objectStoreNames: {
              contains: storeName => getDbMap(dbName).has(storeName),
            },
            createObjectStore(storeName) {
              getStoreMap(dbName, storeName)
              return {}
            },
            transaction(storeName) {
              return makeTx(dbName, storeName)
            },
            close() {},
            onversionchange: null,
            onclose: null,
          }
          const req = { result: db, onsuccess: null, onerror: null, onupgradeneeded: null }
          queueMicrotask(() => req.onsuccess?.())
          return req
        },
      },
      getReadCount: () => readCount,
    }
  }

  return {
    storesByDb,
    createTabIndexedDb,
  }
}

async function createSimulatedTab({
  tabId,
  gameVersion = 'Test',
  hub = null,
  backingStorage,
  emitStorageEvents = false,
  idbBackend = null,
  broadcastChannelCtor = undefined,
  fetchImpl = undefined,
  webSocketCtor = undefined,
  initIdb = false,
  initSound = false,
  installSync = true,
  randomUUID = undefined,
} = {}) {
  const timers = createTrackingTimers()
  const warns = []
  const apkCalls = []
  const toasts = []
  const winListeners = new Map()
  const { storage, writes: storageWrites } = backingStorage.createTabStorage({
    tabId,
    emitStorageEvents,
  })
  const tabIdb = idbBackend ? idbBackend.createTabIndexedDb() : null

  const emitWindowEvent = (type, event) => {
    for (const fn of Array.from(winListeners.get(type) ?? [])) {
      fn(event)
    }
  }

  const unregisterStorageEmitter = backingStorage.registerEmitter(tabId, event => {
    emitWindowEvent('storage', event)
  })

  const mockConsole = {
    ...console,
    warn: (...args) => warns.push(args),
  }

  const win = {
    URL,
    Number,
    GAME_VERSION: gameVersion,
    CLIENT_VERSION: 'DEVELOP',
    console: mockConsole,
    localStorage: storage,
    indexedDB: tabIdb?.indexedDB,
    TW_APK_INJECT: {
      setScreenOrientation: orientation => apkCalls.push(orientation),
    },
    addEventListener(type, fn) {
      let list = winListeners.get(type)
      if (!list) {
        list = []
        winListeners.set(type, list)
      }
      list.push(fn)
    },
    removeEventListener(type, fn) {
      const list = winListeners.get(type)
      if (!list) return
      const idx = list.indexOf(fn)
      if (idx >= 0) list.splice(idx, 1)
    },
  }

  const effectiveBroadcastChannel = broadcastChannelCtor !== undefined
    ? broadcastChannelCtor
    : (hub ? hub.BroadcastChannel : undefined)
  if (effectiveBroadcastChannel !== undefined) {
    win.BroadcastChannel = effectiveBroadcastChannel
  }

  const load = await loadInternalModules({
    ...timers.globals,
    console: mockConsole,
    Uint8Array: globalThis.Uint8Array,
    AudioContext: createFakeAudioContextClass(),
    IDBKeyRange: createFakeKeyRangeCtor(),
    BroadcastChannel: effectiveBroadcastChannel,
    crypto: randomUUID ? { randomUUID } : globalThis.crypto,
    fetch: fetchImpl,
    WebSocket: webSocketCtor,
    window: win,
    localStorage: undefined,
  })

  const internal = await load(internalPath)
  const { MapRawData } = await load(mapRawDataPath)

  const unpatchUi = internal.UiBridges_AppUiBridge.patchHandler({
    showToast: text => toasts.push(text),
    showToastLang: textType => toasts.push(`lang:${textType}`),
  })

  if (initIdb) {
    await internal.LocalData_Storage.init()
    await internal.LocalData_DeprecatedStorage.init()
  }
  internal.LocalData_Storage.syncGlobalSettingsToStore()
  internal.AppSessions_AuthController.init()
  if (initSound) {
    await internal.Sounds_SoundPlayer.init()
  }
  if (installSync) {
    internal.AppSessions_CrossTabSync.install()
  }

  return {
    internal,
    MapRawData,
    crossTabSync: internal.AppSessions_CrossTabSync,
    storage: internal.LocalData_Storage,
    deprecatedStorage: internal.LocalData_DeprecatedStorage,
    idb: internal.LocalData_IndexedDbAccessor,
    langUtils: internal.Lang_Utils,
    langCommonText: internal.Lang_CommonText,
    langStore: internal.AppSessions_LangStore,
    langConstants: internal.Lang_Constants,
    textType: internal.Lang_TextType.TextType,
    settingsCtrl: internal.AppSessions_LocalSettingsController,
    settingsStore: internal.AppSessions_LocalSettingsStore,
    authCtrl: internal.AppSessions_AuthController,
    usersModel: internal.Users_Model,
    commonModel: internal.Common_Model_CommonModel,
    soundPlayer: internal.Sounds_SoundPlayer,
    dispatcher: internal.Notifications_Dispatcher,
    uiBridge: internal.UiBridges_AppUiBridge,
    storageWrites,
    apkCalls,
    toasts,
    warns,
    getIdbReadCount: () => tabIdb?.getReadCount() ?? 0,
    emitStorageEvent: event => emitWindowEvent('storage', event),
    getStorageListenerCount: () => (winListeners.get('storage')?.length ?? 0),
    cleanup() {
      unregisterStorageEmitter()
      internal.AppSessions_CrossTabSync.resetForTest()
      internal.Common_Model_CommonModel.stopTileAnimationTick()
      internal.Common_Model_CommonModel.stopUnitAnimationTick()
      internal.AppSessions_LocalSettingsController.resetForTest()
      internal.AppSessions_LocalSettingsStore.reset()
      internal.AppSessions_AuthController.resetForTest()
      internal.Lang_CommonText.resetForTest()
      internal.Lang_Utils.resetForTest()
      internal.LocalData_IndexedDbAccessor.resetForTest()
      internal.LocalData_DeprecatedIndexedDbAccessor.resetForTest()
      internal.LocalData_Storage.resetLocalKeyWriteListenersForTest()
      unpatchUi()
      timers.cleanup()
    },
  }
}

function makeSampleMapRawData(MapRawData, width) {
  return MapRawData.fromJson({
    mapWidth: width,
    mapHeight: 8,
    playersCountUnneutral: 2,
    mapNameArray: [],
    tileDataArray: [],
    unitDataArray: [],
    templateWarRuleArray: [],
    mapSimpleDialogueArray: [],
    tileCustomNameArray: [],
    unitCustomNameArray: [],
  })
}

function parseLocaleFromUrl(url) {
  const match = /CommonText\.([012])\.json/.exec(String(url))
  return match ? Number(match[1]) : null
}

test('Two tabs sync language via BroadcastChannel (loaded & async unloaded) with zero writeback and echo, and applyRemoteLanguageType handles edge cases', async () => {
  const hub = createBroadcastChannelHub()
  const backingStorage = createSharedBackingStorage()
  let spanishDeferred = createDeferred()
  let spanishMode = 'ok'
  const fetchCountsB = { 0: 0, 1: 0, 2: 0 }

  const makeFetch = counter => async url => {
    const lang = parseLocaleFromUrl(url)
    if (counter) counter[lang] = (counter[lang] ?? 0) + 1
    if (lang === 0) return { ok: true, status: 200, json: async () => ({ 14: '网络错误' }) }
    if (lang === 1) return { ok: true, status: 200, json: async () => ({ 14: 'Network error' }) }
    if (lang === 2) {
      if (spanishMode === 'deferred') return spanishDeferred.promise
      if (spanishMode === 'fail') return { ok: false, status: 503, json: async () => ({}) }
      return { ok: true, status: 200, json: async () => ({ 14: 'Error de red' }) }
    }
    return { ok: false, status: 404, json: async () => ({}) }
  }

  const tabA = await createSimulatedTab({ tabId: 'tab-A', hub, backingStorage, fetchImpl: makeFetch(null) })
  const tabB = await createSimulatedTab({ tabId: 'tab-B', hub, backingStorage, fetchImpl: makeFetch(fetchCountsB) })

  const langChangedB = []
  const onLangB = () => langChangedB.push(tabB.langUtils.getCurrentLanguageType())
  tabB.dispatcher.addEventListener('LanguageChanged', onLangB)

  try {
    const L = tabA.langConstants.LanguageType
    await tabA.langCommonText.ensureLanguageLoaded(L.Chinese)
    await tabA.langCommonText.ensureLanguageLoaded(L.English)
    await tabB.langCommonText.ensureLanguageLoaded(L.Chinese)
    await tabB.langCommonText.ensureLanguageLoaded(L.English)
    tabA.langUtils.setCurrentLanguageType(L.Chinese)
    tabB.langUtils.setCurrentLanguageType(L.Chinese)
    tabA.storageWrites.length = 0
    tabB.storageWrites.length = 0
    hub.posted.length = 0

    // Loaded language switch: Tab A -> Tab B
    assert.equal(await tabA.langUtils.changeLanguageType(L.English), true)
    await flushMicrotasks()
    assert.equal(tabB.langUtils.getCurrentLanguageType(), L.English)
    assert.equal(tabB.langStore.getSnapshot().languageType, L.English)
    assert.deepEqual(langChangedB, [L.English])
    assert.equal(tabB.storageWrites.length, 0)
    assert.equal(hub.posted.length, 1)
    assert.equal(hub.posted[0].data.payload.kind, 'languageChanged')
    assert.equal(hub.posted[0].data.payload.language, L.English)

    // Unloaded async language (Spanish): Tab A -> Tab B fetches and applies silently
    langChangedB.length = 0
    hub.posted.length = 0
    assert.equal(await tabA.langUtils.changeLanguageType(L.Spanish), true)
    await flushMicrotasks(30)
    assert.equal(fetchCountsB[2], 1)
    assert.equal(tabB.langUtils.getCurrentLanguageType(), L.Spanish)
    assert.equal(tabB.langStore.getSnapshot().languageType, L.Spanish)
    assert.deepEqual(langChangedB, [L.Spanish])
    assert.equal(tabB.storageWrites.length, 0)
    assert.equal(tabB.toasts.length, 0)
    assert.equal(hub.posted.length, 1)

    // Direct applyRemoteLanguageType edge cases on a fresh tab with unloaded Spanish
    const tabC = await createSimulatedTab({ tabId: 'tab-C', hub: null, backingStorage, fetchImpl: makeFetch(null), installSync: false })
    try {
      await tabC.langCommonText.ensureLanguageLoaded(L.Chinese)
      await tabC.langCommonText.ensureLanguageLoaded(L.English)
      tabC.langUtils.setCurrentLanguageType(L.Chinese)
      tabC.storageWrites.length = 0
      const langChangedC = []
      const unsubC = tabC.dispatcher.addEventListener('LanguageChanged', () => langChangedC.push(tabC.langUtils.getCurrentLanguageType()))

      try {
        // Invalid language
        assert.equal(await tabC.langUtils.applyRemoteLanguageType(99), false)
        assert.equal(tabC.langUtils.getCurrentLanguageType(), L.Chinese)
        assert.equal(langChangedC.length, 0)

        // Same language clears loadingLanguageType without dispatching
        tabC.langStore.setLoadingLanguageType(L.Spanish)
        assert.equal(await tabC.langUtils.applyRemoteLanguageType(L.Chinese), true)
        assert.equal(tabC.langStore.getSnapshot().loadingLanguageType, null)
        assert.equal(langChangedC.length, 0)

        // Failed async fetch: warns, zero toast, zero storage write, clears loadingLanguageType
        spanishMode = 'fail'
        assert.equal(await tabC.langUtils.applyRemoteLanguageType(L.Spanish), false)
        assert.equal(tabC.langStore.getSnapshot().loadingLanguageType, null)
        assert.equal(tabC.langUtils.getCurrentLanguageType(), L.Chinese)
        assert.equal(tabC.toasts.length, 0)
        assert.equal(tabC.storageWrites.length, 0)
        assert.equal(tabC.warns.some(([msg]) => String(msg).includes('Failed to apply remote language')), true)

        // Latest-wins generation race: superseded slow fetch does not clobber newer language
        spanishMode = 'deferred'
        spanishDeferred = createDeferred()
        const slowRemote = tabC.langUtils.applyRemoteLanguageType(L.Spanish)
        assert.equal(tabC.langStore.getSnapshot().loadingLanguageType, L.Spanish)
        assert.equal(await tabC.langUtils.applyRemoteLanguageType(L.English), true)
        assert.equal(tabC.langStore.getSnapshot().loadingLanguageType, null)
        spanishDeferred.resolve({ ok: true, status: 200, json: async () => ({ 14: 'Error de red' }) })
        assert.equal(await slowRemote, false)
        assert.equal(tabC.langUtils.getCurrentLanguageType(), L.English)
        assert.deepEqual(langChangedC, [L.English])
        assert.equal(tabC.storageWrites.length, 0)
      } finally {
        unsubC?.()
      }
    } finally {
      tabC.cleanup()
    }
  } finally {
    tabB.dispatcher.removeEventListener('LanguageChanged', onLangB)
    tabA.cleanup()
    tabB.cleanup()
  }
})

test('Two tabs hot-sync all 5 local settings slices via BroadcastChannel with zero writeback, zero echo, and zero APK calls', async () => {
  const hub = createBroadcastChannelHub()
  const backingStorage = createSharedBackingStorage()
  const makeSimpleLangFetch = () => async url => {
    const lang = parseLocaleFromUrl(url)
    if (lang === 0) return { ok: true, status: 200, json: async () => ({ 14: '网络错误' }) }
    if (lang === 1) return { ok: true, status: 200, json: async () => ({ 14: 'Network error' }) }
    if (lang === 2) return { ok: true, status: 200, json: async () => ({ 14: 'Error de red' }) }
    return { ok: false, status: 404, json: async () => ({}) }
  }
  const tabA = await createSimulatedTab({ tabId: 'tab-A', hub, backingStorage, fetchImpl: makeSimpleLangFetch(), initSound: true })
  const tabB = await createSimulatedTab({ tabId: 'tab-B', hub, backingStorage, fetchImpl: makeSimpleLangFetch(), initSound: true })

  const appliedScalesB = []
  const notifiedB = []
  const unsubWeather = tabB.dispatcher.addEventListener('UserSettingsIsShowWeatherAnimationChanged', () => notifiedB.push('weather'))
  const unsubAutoAdjust = tabB.dispatcher.addEventListener('MeAutoAdjustToggleVisibilityChanged', () => notifiedB.push('autoAdjust'))

  try {
    tabB.settingsCtrl.setStageScaleApplier(scale => appliedScalesB.push(scale))
    // Start animation ticks on Tab B so we verify remote false stops them.
    tabB.commonModel.startTileAnimationTick()
    tabB.commonModel.startUnitAnimationTick()
    assert.equal(tabB.commonModel.checkIsTileAnimationTicking(), true)
    assert.equal(tabB.commonModel.getIsUnitAnimationTicking(), true)

    tabB.storageWrites.length = 0
    tabB.apkCalls.length = 0
    hub.posted.length = 0

    // Tab A mutates all 5 slices in one turn.
    tabA.settingsCtrl.setMainVolume(0.42, { persist: false })
    tabA.settingsCtrl.setIsMainMute(true, { persist: false })
    tabA.settingsCtrl.setBgmVolume(0.63, { persist: false })
    tabA.settingsCtrl.setIsBgmMute(true, { persist: false })
    tabA.settingsCtrl.setEffectVolume(0.24, { persist: false })
    tabA.settingsCtrl.setIsEffectMute(true, { persist: false })
    tabA.settingsCtrl.persistAudioSettings()

    tabA.settingsCtrl.setShowTileAnimation(false)
    tabA.settingsCtrl.setShowUnitAnimation(false)
    tabA.settingsCtrl.setShowWeatherAnimation(false)
    tabA.settingsCtrl.setReplayPauseTime(900)
    tabA.settingsCtrl.setIsShowReplayTurnStartPopup(false)
    tabA.settingsCtrl.setShowMapEditorAutoAdjustToggle(false)
    tabA.settingsCtrl.setShowExportMapCachePopup(false)
    tabA.settingsCtrl.commitStageScale(155)
    tabA.settingsCtrl.setScreenOrientation(2)

    await flushMicrotasks()

    const snapB = toPlain(tabB.settingsStore.getSnapshot())
    assert.deepEqual(snapB.audio, {
      isMainMute: true,
      mainVolume: 0.42,
      isBgmMute: true,
      bgmVolume: 0.63,
      isEffectMute: true,
      effectVolume: 0.24,
    })
    assert.deepEqual(snapB.graphics, {
      showTileAnimation: false,
      showUnitAnimation: false,
      showWeatherAnimation: false,
    })
    assert.deepEqual(snapB.replay, {
      pauseTime: 900,
      isShowTurnStartPopup: false,
    })
    assert.deepEqual(snapB.mapEditor, {
      showAutoAdjustToggle: false,
      showExportMapCachePopup: false,
    })
    assert.deepEqual(snapB.display, {
      screenOrientation: 2,
      stageScale: 155,
    })

    // SoundPlayer memory state updated on Tab B
    assert.equal(tabB.soundPlayer.getIsMainMute(), true)
    assert.equal(tabB.soundPlayer.getMainVolume(), 0.42)
    assert.equal(tabB.soundPlayer.getIsBgmMute(), true)
    assert.equal(tabB.soundPlayer.getBgmVolume(), 0.63)
    assert.equal(tabB.soundPlayer.getIsEffectMute(), true)
    assert.equal(tabB.soundPlayer.getEffectVolume(), 0.24)

    // Animation ticks stopped, notifications fired, stageScale applied, zero APK calls
    assert.equal(tabB.commonModel.checkIsTileAnimationTicking(), false)
    assert.equal(tabB.commonModel.getIsUnitAnimationTicking(), false)
    assert.deepEqual(notifiedB, ['weather', 'autoAdjust'])
    assert.deepEqual(appliedScalesB, [155])
    assert.deepEqual(tabB.apkCalls, [])

    // Zero writeback and zero echo broadcast (all 15 writes coalesced into 1 message)
    assert.equal(tabB.storageWrites.length, 0)
    assert.equal(hub.posted.length, 1)
    assert.equal(hub.posted[0].data.payload.kind, 'settingsChanged')
  } finally {
    unsubWeather()
    unsubAutoAdjust()
    tabA.cleanup()
    tabB.cleanup()
  }
})

test('Two tabs sync session snapshot without plaintext tokens, never kick logged-in sibling, preserve submitting phase, and ignore non-sync keys', async () => {
  const hub = createBroadcastChannelHub()
  const backingStorage = createSharedBackingStorage()
  const tabA = await createSimulatedTab({ tabId: 'tab-A', hub, backingStorage })
  const tabB = await createSimulatedTab({ tabId: 'tab-B', hub, backingStorage })

  try {
    hub.posted.length = 0
    tabA.storage.setSavedSessionToken('secret-tok-xyz')
    tabA.storage.setSavedSessionAccount('alice01')
    tabA.storage.setIsRememberSession(true)
    tabA.storage.setSilentLoginToken('$g:secret-999')
    await flushMicrotasks()

    assert.equal(hub.posted.length, 1)
    assert.equal(hub.posted[0].data.payload.kind, 'sessionChanged')
    assert.equal(JSON.stringify(hub.posted).includes('secret-tok-xyz'), false)
    assert.equal(JSON.stringify(hub.posted).includes('$g:secret-999'), false)

    assert.equal(tabB.authCtrl.getSnapshot().hasSavedSession, true)
    assert.equal(tabB.authCtrl.getSnapshot().savedAccount, 'alice01')
    assert.equal(tabB.authCtrl.getSnapshot().rememberSession, true)

    // Log Tab B in; clearing saved session on Tab A must NOT log Tab B out
    tabB.usersModel.updateOnMsgUserLogin({ getUserSelfInfo: () => null }, false)
    tabB.authCtrl.syncFromStorage()
    assert.equal(tabB.usersModel.getIsLoggedIn(), true)
    assert.equal(tabB.authCtrl.getSnapshot().phase, 'authenticated')

    hub.posted.length = 0
    tabA.storage.clearSavedSessionToken()
    tabA.storage.clearSavedSessionAccount()
    await flushMicrotasks()

    assert.equal(hub.posted.length, 1)
    assert.equal(hub.posted[0].data.payload.kind, 'sessionChanged')
    assert.equal(tabB.authCtrl.getSnapshot().hasSavedSession, false)
    assert.equal(tabB.authCtrl.getSnapshot().savedAccount, null)
    assert.equal(tabB.usersModel.getIsLoggedIn(), true)
    assert.equal(tabB.authCtrl.getSnapshot().phase, 'authenticated')

    // Non-sync keys must produce zero BroadcastChannel messages
    hub.posted.length = 0
    tabA.storage.setAccount('remembered-input-only')
    tabA.storage.setMpwOverridingSkinIdArray(7, [1, 2])
    tabA.storage.setMpwBoardViewTransformId(7, 1)
    await flushMicrotasks()
    assert.equal(hub.posted.length, 0)

    // Verify syncFromStorage preserves phase === "submitting" during in-flight login
    const pendingSockets = []
    class PendingWebSocket {
      static CONNECTING = 0
      static OPEN = 1
      static CLOSING = 2
      static CLOSED = 3
      constructor(url, protocols) {
        this.url = url
        this.protocol = Array.isArray(protocols) ? (protocols[0] ?? '') : (protocols ?? '')
        this.binaryType = ''
        this.readyState = PendingWebSocket.CONNECTING
        this.listeners = new Map()
        pendingSockets.push(this)
      }
      addEventListener(type, fn) {
        if (!this.listeners.has(type)) this.listeners.set(type, new Set())
        this.listeners.get(type).add(fn)
      }
      removeEventListener(type, fn) {
        this.listeners.get(type)?.delete(fn)
      }
      send() {}
      close() { this.readyState = PendingWebSocket.CLOSED }
      emit(type, event = {}) {
        for (const fn of Array.from(this.listeners.get(type) ?? [])) fn(event)
      }
    }
    const tabC = await createSimulatedTab({
      tabId: 'tab-C',
      hub: null,
      backingStorage,
      webSocketCtor: PendingWebSocket,
      installSync: false,
    })
    try {
      const T = tabC.textType
      tabC.langCommonText.CommonText[T.A0001] = ['bad-account', 'bad-account', 'bad-account']
      tabC.langCommonText.CommonText[T.A0003] = ['bad-pwd', 'bad-pwd', 'bad-pwd']
      tabC.langCommonText.CommonText[T.A0014] = ['offline', 'offline', 'offline']
      tabC.internal.Networks_Manager.init()
      const ws = pendingSockets.at(-1)
      ws.readyState = PendingWebSocket.OPEN
      ws.emit('open')
      void tabC.authCtrl.loginWithPassword('alice01', 'pass1234', true)
      assert.equal(tabC.authCtrl.getSnapshot().phase, 'submitting')
      tabC.storage.setSavedSessionAccount('bob02')
      tabC.authCtrl.syncFromStorage()
      assert.equal(tabC.authCtrl.getSnapshot().phase, 'submitting')
    } finally {
      tabC.internal.Networks_Manager.resetForTest?.()
      tabC.cleanup()
    }
  } finally {
    tabA.cleanup()
    tabB.cleanup()
  }
})

test('Two tabs route granular Store1/Store2 IDB cache invalidations, fold >128 batch keys to all, and isolate DeprecatedStorage', async () => {
  const hub = createBroadcastChannelHub()
  const backingStorage = createSharedBackingStorage()
  const idbBackend = createSharedIdbBackend()

  const tabA = await createSimulatedTab({ tabId: 'tab-A', hub, backingStorage, idbBackend, initIdb: true })
  const tabB = await createSimulatedTab({ tabId: 'tab-B', hub, backingStorage, idbBackend, initIdb: true })

  try {
    const bytes = new Uint8Array([1, 2, 3, 4])
    // Seed shared IDB via Tab A before checking Tab B cache priming
    await tabA.storage.StoreGameConfig.setData('V1', { sha256: 'sha-v1', rawBytes: bytes })
    await tabA.storage.StoreGameConfig.setData('V2', { sha256: 'sha-v2', rawBytes: bytes })
    await tabA.storage.StoreCampaignMapRawData.setData(1, 10, makeSampleMapRawData(tabA.MapRawData, 10))
    await tabA.storage.StoreCampaignMapRawData.setData(1, 20, makeSampleMapRawData(tabA.MapRawData, 20))
    await tabA.storage.StoreCampaignMapRawData.setData(2, 10, makeSampleMapRawData(tabA.MapRawData, 30))
    await flushMicrotasks()

    // Prime Tab B caches and enumerate all
    assert.equal((await tabB.storage.StoreGameConfig.getAllDataDict()).size, 2)
    assert.equal((await tabB.storage.StoreCampaignMapRawData.getAllDataDict()).size, 2)
    const readsAfterPrime = tabB.getIdbReadCount()

    // 1. Store1 op: "keys" — updates V1 and adds V3
    hub.posted.length = 0
    await tabA.storage.StoreGameConfig.setData('V1', { sha256: 'sha-v1-new', rawBytes: bytes })
    await tabA.storage.StoreGameConfig.setData('V3', { sha256: 'sha-v3', rawBytes: bytes })
    await flushMicrotasks()

    assert.equal(hub.posted.length, 2)
    assert.deepEqual(toPlain(hub.posted[0].data.payload), {
      kind: 'idbMutated',
      event: { storeKind: 'store1', storeName: 'GameConfig', op: 'keys', keys: ['V1'] },
    })
    assert.equal((await tabB.storage.StoreGameConfig.getData('V2')).sha256, 'sha-v2')
    assert.equal(tabB.getIdbReadCount(), readsAfterPrime, 'untouched V2 must still hit Tab B memory cache')
    assert.equal((await tabB.storage.StoreGameConfig.getData('V1')).sha256, 'sha-v1-new')
    assert.equal(tabB.getIdbReadCount(), readsAfterPrime + 1)
    const allCfgAfter = await tabB.storage.StoreGameConfig.getAllDataDict()
    assert.equal(allCfgAfter.size, 3, '_hasCalledGetAllData must be reset so getAllDataDict sees V3')
    assert.equal(tabB.getIdbReadCount(), readsAfterPrime + 2)

    // 2. Store2 op: "keyPairs" — updates (1, 10)
    const readsBeforePair = tabB.getIdbReadCount()
    hub.posted.length = 0
    await tabA.storage.StoreCampaignMapRawData.setData(1, 10, makeSampleMapRawData(tabA.MapRawData, 11))
    await flushMicrotasks()
    assert.deepEqual(toPlain(hub.posted[0].data.payload), {
      kind: 'idbMutated',
      event: { storeKind: 'store2', storeName: 'CampaignMapRawData', op: 'keyPairs', keyPairs: [[1, 10]] },
    })
    assert.equal((await tabB.storage.StoreCampaignMapRawData.getData(1, 20)).getMapWidth(), 20)
    assert.equal((await tabB.storage.StoreCampaignMapRawData.getData(2, 10)).getMapWidth(), 30)
    assert.equal(tabB.getIdbReadCount(), readsBeforePair)
    assert.equal((await tabB.storage.StoreCampaignMapRawData.getData(1, 10)).getMapWidth(), 11)
    assert.equal(tabB.getIdbReadCount(), readsBeforePair + 1)

    // 3. Store2 op: "key1" — deleteForKey1(1)
    const readsBeforeKey1 = tabB.getIdbReadCount()
    hub.posted.length = 0
    await tabA.storage.StoreCampaignMapRawData.deleteForKey1(1)
    await flushMicrotasks()
    assert.deepEqual(toPlain(hub.posted[0].data.payload), {
      kind: 'idbMutated',
      event: { storeKind: 'store2', storeName: 'CampaignMapRawData', op: 'key1', key1: 1 },
    })
    assert.equal((await tabB.storage.StoreCampaignMapRawData.getData(2, 10)).getMapWidth(), 30)
    assert.equal(tabB.getIdbReadCount(), readsBeforeKey1)
    assert.equal(await tabB.storage.StoreCampaignMapRawData.getData(1, 20), null)
    assert.equal(tabB.getIdbReadCount(), readsBeforeKey1 + 1)

    // 4. Store1 >128 batch folds to op: "all" and evicts untouched V2
    const readsBeforeFold = tabB.getIdbReadCount()
    hub.posted.length = 0
    const batch129 = Array.from({ length: 129 }, (_, i) => [`B${i}`, { sha256: `s${i}`, rawBytes: bytes }])
    await tabA.storage.StoreGameConfig.setDataBatch(batch129)
    await flushMicrotasks()
    assert.equal(hub.posted.length, 1)
    assert.deepEqual(toPlain(hub.posted[0].data.payload), {
      kind: 'idbMutated',
      event: { storeKind: 'store1', storeName: 'GameConfig', op: 'all' },
    })
    assert.equal((await tabB.storage.StoreGameConfig.getData('V2')).sha256, 'sha-v2')
    assert.equal(tabB.getIdbReadCount(), readsBeforeFold + 1)

    // 5. Store2 clearStore emits op: "all" and evicts (2, 10)
    const readsBeforeClear = tabB.getIdbReadCount()
    hub.posted.length = 0
    await tabA.storage.StoreCampaignMapRawData.clearStore()
    await flushMicrotasks()
    assert.deepEqual(toPlain(hub.posted[0].data.payload), {
      kind: 'idbMutated',
      event: { storeKind: 'store2', storeName: 'CampaignMapRawData', op: 'all' },
    })
    assert.equal(await tabB.storage.StoreCampaignMapRawData.getData(2, 10), null)
    assert.equal(tabB.getIdbReadCount(), readsBeforeClear + 1)

    // 6. DeprecatedStorage writes emit zero CrossTabSync messages
    hub.posted.length = 0
    await tabA.deprecatedStorage.StoreNormalMapRawData.setData(1, makeSampleMapRawData(tabA.MapRawData, 9))
    await flushMicrotasks()
    assert.equal(hub.posted.length, 0)
  } finally {
    tabA.cleanup()
    tabB.cleanup()
  }
})

test('BroadcastChannel isolates channels by gameVersion', async () => {
  const hub = createBroadcastChannelHub()
  const backingLegacy = createSharedBackingStorage()
  const backingDor = createSharedBackingStorage()
  const idbBackend = createSharedIdbBackend()

  const makeSimpleLangFetch = () => async url => {
    const lang = parseLocaleFromUrl(url)
    if (lang === 0) return { ok: true, status: 200, json: async () => ({ 14: '网络错误' }) }
    if (lang === 1) return { ok: true, status: 200, json: async () => ({ 14: 'Network error' }) }
    if (lang === 2) return { ok: true, status: 200, json: async () => ({ 14: 'Error de red' }) }
    return { ok: false, status: 404, json: async () => ({}) }
  }

  const tabLegacy = await createSimulatedTab({
    tabId: 'tab-legacy',
    gameVersion: 'Legacy',
    hub,
    backingStorage: backingLegacy,
    idbBackend,
    fetchImpl: makeSimpleLangFetch(),
    initIdb: true,
  })
  const tabDor = await createSimulatedTab({
    tabId: 'tab-dor',
    gameVersion: 'Dor',
    hub,
    backingStorage: backingDor,
    idbBackend,
    fetchImpl: makeSimpleLangFetch(),
    initIdb: true,
  })

  try {
    assert.deepEqual(hub.createdNames, ['tw-cross-tab-sync:Legacy', 'tw-cross-tab-sync:Dor'])
    const L = tabLegacy.langConstants.LanguageType
    await tabLegacy.langCommonText.ensureLanguageLoaded(L.Chinese)
    await tabLegacy.langCommonText.ensureLanguageLoaded(L.English)
    await tabDor.langCommonText.ensureLanguageLoaded(L.Chinese)
    await tabDor.langCommonText.ensureLanguageLoaded(L.English)
    tabLegacy.langUtils.setCurrentLanguageType(L.Chinese)
    tabDor.langUtils.setCurrentLanguageType(L.Chinese)

    const bytes = new Uint8Array([9, 8, 7])
    await tabDor.storage.StoreGameConfig.setData('V1', { sha256: 'dor-v1', rawBytes: bytes })
    const readsDorBefore = tabDor.getIdbReadCount()

    await tabLegacy.langUtils.changeLanguageType(L.English)
    tabLegacy.settingsCtrl.setReplayPauseTime(1234)
    tabLegacy.storage.setSavedSessionToken('legacy-tok')
    tabLegacy.storage.setSavedSessionAccount('legacy-user')
    await tabLegacy.storage.StoreGameConfig.setData('V1', { sha256: 'legacy-v1', rawBytes: bytes })
    await flushMicrotasks()

    assert.equal(tabDor.langUtils.getCurrentLanguageType(), L.Chinese)
    assert.equal(tabDor.settingsStore.getSnapshot().replay.pauseTime, 500)
    assert.equal(tabDor.authCtrl.getSnapshot().hasSavedSession, false)
    assert.equal((await tabDor.storage.StoreGameConfig.getData('V1')).sha256, 'dor-v1')
    assert.equal(tabDor.getIdbReadCount(), readsDorBefore)
  } finally {
    tabLegacy.cleanup()
    tabDor.cleanup()
  }
})

test('Microtask coalescing merges burst writes, resetForTest cancels pending flush, and anti-loop blocks self-echo and re-entrant writes', async () => {
  const hub = createBroadcastChannelHub()
  const backingStorage = createSharedBackingStorage()
  const makeSimpleLangFetch = () => async url => {
    const lang = parseLocaleFromUrl(url)
    if (lang === 0) return { ok: true, status: 200, json: async () => ({ 14: '网络错误' }) }
    if (lang === 1) return { ok: true, status: 200, json: async () => ({ 14: 'Network error' }) }
    if (lang === 2) return { ok: true, status: 200, json: async () => ({ 14: 'Error de red' }) }
    return { ok: false, status: 404, json: async () => ({}) }
  }
  const tabA = await createSimulatedTab({ tabId: 'tab-A', hub, backingStorage, fetchImpl: makeSimpleLangFetch(), initSound: true })
  const tabB = await createSimulatedTab({ tabId: 'tab-B', hub, backingStorage, fetchImpl: makeSimpleLangFetch(), initSound: true })

  try {
    const L = tabA.langConstants.LanguageType
    await tabA.langCommonText.ensureLanguageLoaded(L.Chinese)
    await tabA.langCommonText.ensureLanguageLoaded(L.English)
    await tabB.langCommonText.ensureLanguageLoaded(L.Chinese)
    await tabB.langCommonText.ensureLanguageLoaded(L.English)

    // 1. Six audio writes coalesce into 1 settingsChanged message
    hub.posted.length = 0
    tabA.settingsCtrl.persistAudioSettings()
    await flushMicrotasks()
    assert.equal(hub.posted.length, 1)
    assert.equal(hub.posted[0].data.payload.kind, 'settingsChanged')
    assert.equal(Object.keys(hub.posted[0].data.payload.patch.audio).length, 6)

    // 2. Four session writes coalesce into 1 sessionChanged message
    hub.posted.length = 0
    tabA.storage.setSavedSessionToken('tok')
    tabA.storage.setSavedSessionAccount('acc')
    tabA.storage.setIsRememberSession(false)
    tabA.storage.setSilentLoginToken('$g:1')
    await flushMicrotasks()
    assert.equal(hub.posted.length, 1)
    assert.equal(hub.posted[0].data.payload.kind, 'sessionChanged')

    // 3. Multiple language writes keep only the last language
    hub.posted.length = 0
    tabA.storage.setLanguageType(L.Chinese)
    tabA.storage.setLanguageType(L.Spanish)
    tabA.storage.setLanguageType(L.English)
    await flushMicrotasks()
    assert.equal(hub.posted.length, 1)
    assert.deepEqual(toPlain(hub.posted[0].data.payload), { kind: 'languageChanged', language: L.English })

    // 4. Cross-slice settings coalesce into 1 merged settingsChanged message
    hub.posted.length = 0
    tabA.settingsCtrl.setShowTileAnimation(false)
    tabA.settingsCtrl.setReplayPauseTime(888)
    tabA.settingsCtrl.commitStageScale(140)
    await flushMicrotasks()
    assert.equal(hub.posted.length, 1)
    assert.deepEqual(toPlain(hub.posted[0].data.payload.patch), {
      graphics: { showTileAnimation: false },
      replay: { pauseTime: 888 },
      display: { stageScale: 140 },
    })

    // 5. Self-echo dropped
    const selfChannel = Array.from(hub.channelsByName.get('tw-cross-tab-sync:Test'))[0]
    selfChannel.onmessage({
      data: {
        v: 1,
        senderId: tabA.crossTabSync.getTabId(),
        seq: 999,
        payload: { kind: 'settingsChanged', patch: { replay: { pauseTime: 777 } } },
      },
    })
    assert.equal(tabA.settingsStore.getSnapshot().replay.pauseTime, 888)

    // 6. Re-entrancy guard blocks writes emitted synchronously during remote apply
    hub.posted.length = 0
    const unsubReentrant = tabB.settingsStore.subscribe(snap => {
      if (snap.replay.pauseTime === 1111) {
        tabB.storage.setShowExportMapCachePopup(false)
      }
    })
    try {
      tabA.settingsCtrl.setReplayPauseTime(1111)
      await flushMicrotasks()
      assert.equal(tabB.settingsStore.getSnapshot().replay.pauseTime, 1111)
      assert.equal(hub.posted.length, 1, 're-entrant write during remote apply must not broadcast back')
    } finally {
      unsubReentrant()
    }

    // 7. resetForTest cancels pending microtask before flush
    hub.posted.length = 0
    tabA.settingsCtrl.setReplayPauseTime(2222)
    tabA.crossTabSync.resetForTest()
    await flushMicrotasks()
    assert.equal(hub.posted.length, 0)
  } finally {
    tabA.cleanup()
    tabB.cleanup()
  }
})

test('window.storage fallback syncs without BroadcastChannel, writes zero ping keys, ignores foreign prefixes, handles key===null, and is idempotent alongside BroadcastChannel', async () => {
  // Part A: No BroadcastChannel (both undefined and createChannel => null)
  const backingStorage = createSharedBackingStorage()
  const idbBackend = createSharedIdbBackend()
  const makeSimpleLangFetch = () => async url => {
    const lang = parseLocaleFromUrl(url)
    if (lang === 0) return { ok: true, status: 200, json: async () => ({ 14: '网络错误' }) }
    if (lang === 1) return { ok: true, status: 200, json: async () => ({ 14: 'Network error' }) }
    if (lang === 2) return { ok: true, status: 200, json: async () => ({ 14: 'Error de red' }) }
    return { ok: false, status: 404, json: async () => ({}) }
  }
  const tabA = await createSimulatedTab({
    tabId: 'tab-A',
    backingStorage,
    emitStorageEvents: true,
    idbBackend,
    broadcastChannelCtor: null,
    fetchImpl: makeSimpleLangFetch(),
    initIdb: true,
    initSound: true,
  })
  const tabB = await createSimulatedTab({
    tabId: 'tab-B',
    backingStorage,
    emitStorageEvents: true,
    idbBackend,
    broadcastChannelCtor: null,
    fetchImpl: makeSimpleLangFetch(),
    initIdb: true,
    initSound: true,
  })

  try {
    // Zero ping keys written on install
    assert.equal(backingStorage.map.size, 0)

    const L = tabA.langConstants.LanguageType
    await tabA.langCommonText.ensureLanguageLoaded(L.Chinese)
    await tabA.langCommonText.ensureLanguageLoaded(L.English)
    await tabB.langCommonText.ensureLanguageLoaded(L.Chinese)
    await tabB.langCommonText.ensureLanguageLoaded(L.English)
    tabB.langUtils.setCurrentLanguageType(L.Chinese)
    tabB.storageWrites.length = 0

    // Write language, settings across all 5 slices, and session keys
    tabA.storage.setLanguageType(L.English)
    tabA.storage.setSoundMainVolume(0.6)
    tabA.storage.setShowWeatherAnimation(false)
    tabA.storage.setReplayPauseTime(750)
    tabA.storage.setShowExportMapCachePopup(false)
    tabA.storage.setStageScale(125)
    tabA.storage.setSavedSessionToken('fallback-tok')
    tabA.storage.setSavedSessionAccount('fallback-user')
    await flushMicrotasks()

    assert.equal(tabB.langUtils.getCurrentLanguageType(), L.English)
    assert.equal(tabB.settingsStore.getSnapshot().audio.mainVolume, 0.6)
    assert.equal(tabB.settingsStore.getSnapshot().graphics.showWeatherAnimation, false)
    assert.equal(tabB.settingsStore.getSnapshot().replay.pauseTime, 750)
    assert.equal(tabB.settingsStore.getSnapshot().mapEditor.showExportMapCachePopup, false)
    assert.equal(tabB.settingsStore.getSnapshot().display.stageScale, 125)
    assert.equal(tabB.authCtrl.getSnapshot().hasSavedSession, true)
    assert.equal(tabB.authCtrl.getSnapshot().savedAccount, 'fallback-user')
    assert.equal(tabB.storageWrites.length, 0)

    // Verify no ping keys in backing storage
    for (const key of backingStorage.map.keys()) {
      assert.equal(key.startsWith('TinyWarsStorage_Test_'), true, `unexpected storage key: ${key}`)
      assert.equal(key.includes('cross-tab'), false)
      assert.equal(key.includes('ping'), false)
    }

    // Foreign prefix & unrelated keys are ignored
    tabB.emitStorageEvent({ key: 'TinyWarsStorage_Dor_Language', oldValue: '1', newValue: '0' })
    tabB.emitStorageEvent({ key: 'some_third_party_key', oldValue: null, newValue: 'x' })
    await flushMicrotasks()
    assert.equal(tabB.langUtils.getCurrentLanguageType(), L.English)

    // IDB write degrades silently without BroadcastChannel
    await tabA.storage.StoreGameConfig.setData('V1', { sha256: 'abc', rawBytes: new Uint8Array([1]) })
    await flushMicrotasks()

    // event.key === null (localStorage.clear()) converges auth, lang (default English), and all 5 settings slices
    backingStorage.map.clear()
    tabB.emitStorageEvent({ key: null, oldValue: null, newValue: null })
    await flushMicrotasks()
    assert.equal(tabB.authCtrl.getSnapshot().hasSavedSession, false)
    assert.equal(tabB.authCtrl.getSnapshot().savedAccount, null)
    assert.equal(tabB.authCtrl.getSnapshot().rememberSession, true)
    assert.equal(tabB.langUtils.getCurrentLanguageType(), L.English)
    assert.equal(tabB.settingsStore.getSnapshot().audio.mainVolume, 0.25)
    assert.equal(tabB.settingsStore.getSnapshot().graphics.showWeatherAnimation, true)
    assert.equal(tabB.settingsStore.getSnapshot().replay.pauseTime, 500)
    assert.equal(tabB.settingsStore.getSnapshot().mapEditor.showExportMapCachePopup, true)
    assert.equal(tabB.settingsStore.getSnapshot().display.stageScale, 100)
  } finally {
    tabA.cleanup()
    tabB.cleanup()
  }

  // Part B: Dual-channel (BroadcastChannel + window.storage) is idempotent
  const hub = createBroadcastChannelHub()
  const dualStorage = createSharedBackingStorage()
  const dualA = await createSimulatedTab({ tabId: 'dual-A', hub, backingStorage: dualStorage, emitStorageEvents: true, fetchImpl: makeSimpleLangFetch() })
  const dualB = await createSimulatedTab({ tabId: 'dual-B', hub, backingStorage: dualStorage, emitStorageEvents: true, fetchImpl: makeSimpleLangFetch() })
  const langEvents = []
  const weatherEvents = []
  const unsubLang = dualB.dispatcher.addEventListener('LanguageChanged', () => langEvents.push(dualB.langUtils.getCurrentLanguageType()))
  const unsubWeather = dualB.dispatcher.addEventListener('UserSettingsIsShowWeatherAnimationChanged', () => weatherEvents.push(true))
  try {
    const L = dualA.langConstants.LanguageType
    await dualA.langCommonText.ensureLanguageLoaded(L.Chinese)
    await dualA.langCommonText.ensureLanguageLoaded(L.English)
    await dualB.langCommonText.ensureLanguageLoaded(L.Chinese)
    await dualB.langCommonText.ensureLanguageLoaded(L.English)
    dualA.langUtils.setCurrentLanguageType(L.Chinese)
    dualB.langUtils.setCurrentLanguageType(L.Chinese)
    dualB.storageWrites.length = 0
    hub.posted.length = 0

    await dualA.langUtils.changeLanguageType(L.English)
    dualA.settingsCtrl.setShowWeatherAnimation(false)
    await flushMicrotasks()

    assert.deepEqual(langEvents, [L.English])
    assert.equal(weatherEvents.length, 1)
    assert.equal(dualB.storageWrites.length, 0)
    assert.equal(hub.posted.length, 2)
  } finally {
    unsubLang()
    unsubWeather()
    dualA.cleanup()
    dualB.cleanup()
  }
})

test('Malformed messages, transport errors, install idempotency, and resetForTest cleanup behave safely', async () => {
  const backingStorage = createSharedBackingStorage()
  const tab = await createSimulatedTab({ tabId: 'tab-err', backingStorage, installSync: false })

  try {
    let createdCount = 0
    let closedCount = 0
    let shouldThrowPost = false
    let shouldThrowClose = false
    let activeFakeChannel = null
    let addedStorageListeners = 0
    let removedStorageListeners = 0

    tab.crossTabSync.setRuntimeAdapterForTest({
      getGameVersion: () => 'Test',
      getStorageKeyPrefix: () => 'TinyWarsStorage_Test_',
      createTabId: () => 'fixed-tab-id',
      createChannel: () => {
        ++createdCount
        activeFakeChannel = {
          onmessage: null,
          postMessage() {
            if (shouldThrowPost) throw new Error('post boom')
          },
          close() {
            ++closedCount
            if (shouldThrowClose) throw new Error('close boom')
          },
        }
        return activeFakeChannel
      },
      addStorageListener: () => {
        ++addedStorageListeners
        let removed = false
        return () => {
          if (removed) return
          removed = true
          ++removedStorageListeners
        }
      },
    })

    // 1. install() is idempotent
    const uninstall1 = tab.crossTabSync.install()
    const uninstall2 = tab.crossTabSync.install()
    assert.equal(uninstall1, uninstall2)
    assert.equal(tab.crossTabSync.isInstalled(), true)
    assert.equal(createdCount, 1)
    assert.equal(addedStorageListeners, 1)

    // 2. Malformed envelopes are ignored with Logger.warn and zero state changes
    const badMessages = [
      null,
      42,
      { v: 2, senderId: 'x', seq: 1, payload: { kind: 'sessionChanged' } },
      { v: 1, senderId: '', seq: 1, payload: { kind: 'sessionChanged' } },
      { v: 1, senderId: 'x', seq: NaN, payload: { kind: 'sessionChanged' } },
      { v: 1, senderId: 'x', seq: 1, payload: { kind: 'unknownKind' } },
      { v: 1, senderId: 'x', seq: 1, payload: { kind: 'languageChanged', language: 99 } },
      { v: 1, senderId: 'x', seq: 1, payload: { kind: 'settingsChanged', patch: {} } },
      { v: 1, senderId: 'x', seq: 1, payload: { kind: 'settingsChanged', patch: { audio: { mainVolume: 'loud' } } } },
      { v: 1, senderId: 'x', seq: 1, payload: { kind: 'idbMutated', event: { storeKind: 'store3', storeName: 'GameConfig', op: 'all' } } },
      { v: 1, senderId: 'x', seq: 1, payload: { kind: 'idbMutated', event: { storeKind: 'store1', storeName: '', op: 'all' } } },
      { v: 1, senderId: 'x', seq: 1, payload: { kind: 'idbMutated', event: { storeKind: 'store1', storeName: 'GameConfig', op: 'key1', key1: 1 } } },
      { v: 1, senderId: 'x', seq: 1, payload: { kind: 'idbMutated', event: { storeKind: 'store2', storeName: 'CampaignMapRawData', op: 'keys', keys: [1] } } },
      { v: 1, senderId: 'x', seq: 1, payload: { kind: 'idbMutated', event: { storeKind: 'store2', storeName: 'CampaignMapRawData', op: 'keyPairs', keyPairs: [[1, 'bad']] } } },
      { v: 1, senderId: 'x', seq: 1, payload: { kind: 'idbMutated', event: { storeKind: 'store1', storeName: 'GameConfig', op: 'keys', keys: [{}] } } },
    ]
    const warnsBeforeBad = tab.warns.length
    for (const msg of badMessages) {
      activeFakeChannel.onmessage({ data: msg })
    }
    assert.equal(tab.warns.length - warnsBeforeBad, badMessages.length)
    assert.equal(tab.settingsStore.getSnapshot().revision, 0)

    // 3. postMessage throw is caught safely
    shouldThrowPost = true
    const warnsBeforePost = tab.warns.length
    tab.storage.setReplayPauseTime(600)
    await flushMicrotasks()
    assert.equal(tab.warns.length, warnsBeforePost + 1)

    // 4. close throw during uninstall still cleans up completely
    shouldThrowClose = true
    const warnsBeforeClose = tab.warns.length
    const chRef = activeFakeChannel
    uninstall1()
    assert.equal(tab.crossTabSync.isInstalled(), false)
    assert.equal(closedCount, 1)
    assert.equal(chRef.onmessage, null)
    assert.equal(removedStorageListeners, 1)
    assert.equal(tab.warns.length, warnsBeforeClose + 1)

    // 5. BroadcastChannel constructor throw is caught safely by default adapter and still installs storage listener
    const throwBcTab = await createSimulatedTab({
      tabId: 'tab-throw-bc',
      backingStorage,
      broadcastChannelCtor: class ThrowingBroadcastChannel {
        constructor() {
          throw new Error('create boom')
        }
      },
      installSync: false,
    })
    try {
      const warnsBeforeCreate = throwBcTab.warns.length
      throwBcTab.crossTabSync.install()
      assert.equal(throwBcTab.crossTabSync.isInstalled(), true)
      assert.equal(throwBcTab.getStorageListenerCount(), 1)
      assert.equal(throwBcTab.warns.length, warnsBeforeCreate + 1)
      assert.equal(throwBcTab.warns.some(([msg]) => String(msg).includes('Failed to create BroadcastChannel')), true)
    } finally {
      throwBcTab.cleanup()
    }

    // 6. resetForTest clears state, unsubscribes listeners, and restores default adapter
    tab.crossTabSync.install()
    assert.equal(addedStorageListeners, 2)
    tab.crossTabSync.resetForTest()
    assert.equal(tab.crossTabSync.isInstalled(), false)
    assert.equal(removedStorageListeners, 2)
    const countBeforeReinstall = addedStorageListeners
    tab.crossTabSync.install()
    assert.equal(addedStorageListeners, countBeforeReinstall, 'resetForTest must restore default runtime adapter')
    assert.equal(tab.getStorageListenerCount(), 1)
    assert.notEqual(tab.crossTabSync.getTabId(), 'fixed-tab-id')
    tab.crossTabSync.resetForTest()
    assert.equal(tab.getStorageListenerCount(), 0)
  } finally {
    tab.cleanup()
  }
})

test('CrossTabSync syncs IsAutoTourneyNotified via v=1 BroadcastChannel coalescing and window.storage fallback', async () => {
  // Part A: BroadcastChannel coalescing + no loopback
  const hub = createBroadcastChannelHub()
  const backingStorage = createSharedBackingStorage()
  const tabA = await createSimulatedTab({ tabId: 'at-A', hub, backingStorage })
  const tabB = await createSimulatedTab({ tabId: 'at-B', hub, backingStorage })
  const tabAEvents = []
  const tabBEvents = []
  const unsubA = tabA.dispatcher.addEventListener('AutoTourneyRegistrationNotifiedChanged', () => tabAEvents.push(true))
  const unsubB = tabB.dispatcher.addEventListener('AutoTourneyRegistrationNotifiedChanged', () => tabBEvents.push(true))

  try {
    hub.posted.length = 0
    tabB.storageWrites.length = 0
    tabA.storage.setIsAutoTourneyNotified(10, true)
    tabA.storage.setIsAutoTourneyNotified(11, true)
    await flushMicrotasks()

    assert.equal(hub.posted.length, 1)
    assert.equal(hub.posted[0].data.v, 1)
    assert.deepEqual(hub.posted[0].data.payload, { kind: 'autoTourneyNotifiedChanged' })
    assert.equal(tabAEvents.length, 0)
    assert.equal(tabBEvents.length, 1)
    assert.equal(tabB.storageWrites.length, 0)
  } finally {
    unsubA()
    unsubB()
    tabA.cleanup()
    tabB.cleanup()
  }

  // Part B: window.storage fallback without BroadcastChannel (prefix key + key === null + unrelated key ignored)
  const fallbackStorage = createSharedBackingStorage()
  const fbA = await createSimulatedTab({ tabId: 'fb-A', backingStorage: fallbackStorage, emitStorageEvents: true, broadcastChannelCtor: null })
  const fbB = await createSimulatedTab({ tabId: 'fb-B', backingStorage: fallbackStorage, emitStorageEvents: true, broadcastChannelCtor: null })
  const fbBEvents = []
  const unsubFbB = fbB.dispatcher.addEventListener('AutoTourneyRegistrationNotifiedChanged', () => fbBEvents.push(true))

  try {
    fbA.storage.setIsAutoTourneyNotified(12, true)
    await flushMicrotasks()
    assert.equal(fbBEvents.length, 1)
    assert.equal(fbB.storage.getIsAutoTourneyNotified(12), true)

    // Unrelated storage key must not trigger AutoTourneyRegistrationNotifiedChanged.
    fbA.storage.setAccount('unrelated-account')
    await flushMicrotasks()
    assert.equal(fbBEvents.length, 1)

    fallbackStorage.map.clear()
    fbB.emitStorageEvent({ key: null, oldValue: null, newValue: null })
    await flushMicrotasks()
    assert.equal(fbBEvents.length, 2)
  } finally {
    unsubFbB()
    fbA.cleanup()
    fbB.cleanup()
  }

  // Part C: Cross-tab Lobby_BadgeStore reactive integration + uninstall cancels pending flush
  const hubC = createBroadcastChannelHub()
  const storageC = createSharedBackingStorage()
  const tabCA = await createSimulatedTab({ tabId: 'atc-A', hub: hubC, backingStorage: storageC })
  const tabCB = await createSimulatedTab({ tabId: 'atc-B', hub: hubC, backingStorage: storageC })
  tabCB.internal.Lobby_BadgeController.init()
  try {
    tabCB.internal.Lobby_BadgeStore.applyServerSummary({
      myTurnWarArray: [],
      mcrActionableRoomIdArray: [],
      ccrActionableRoomIdArray: [],
      mfrActionableRoomIdArray: [],
      mrrActionableRoomIdArray: [],
      mmrActionableRoomIdArray: [],
      atrActionableRoomIdArray: [],
      watchRequestedWarIdArray: [],
      registrationTourneyIdArray: [42],
      reviewingMapCount: 0,
    }, 1000)
    assert.equal(tabCB.internal.Lobby_BadgeStore.getSnapshot().hasAutoTourneyRegistrationRed, true)
    assert.deepEqual([...tabCB.internal.Lobby_BadgeStore.getSnapshot().unnotifiedRegistrationTourneyIds], [42])

    hubC.posted.length = 0
    tabCA.storage.setIsAutoTourneyNotified(42, true)
    await flushMicrotasks()
    assert.equal(hubC.posted.length, 1)
    assert.equal(tabCB.internal.Lobby_BadgeStore.getSnapshot().hasAutoTourneyRegistrationRed, false)
    assert.deepEqual([...tabCB.internal.Lobby_BadgeStore.getSnapshot().unnotifiedRegistrationTourneyIds], [])

    // Uninstall before microtask flush cancels pending autoTourneyNotifiedChanged broadcast
    hubC.posted.length = 0
    const uninstallTabCA = tabCA.crossTabSync.install()
    tabCA.storage.setIsAutoTourneyNotified(55, true)
    uninstallTabCA()
    await flushMicrotasks()
    assert.equal(hubC.posted.length, 0)
  } finally {
    tabCB.internal.Lobby_BadgeController.resetForTest()
    tabCA.cleanup()
    tabCB.cleanup()
  }
})
