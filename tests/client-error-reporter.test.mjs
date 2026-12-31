import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import ts from 'typescript'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

function collectTsFiles(dir) {
  const results = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (full === path.join(srcDir, 'proto')) {
        continue
      }
      results.push(...collectTsFiles(full))
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
      results.push(full)
    }
  }
  return results
}

function hasLoneSurrogate(str) {
  for (let i = 0; i < str.length; ++i) {
    const code = str.charCodeAt(i)
    if (code >= 0xD800 && code <= 0xDBFF) {
      const next = i + 1 < str.length ? str.charCodeAt(i + 1) : 0
      if (next < 0xDC00 || next > 0xDFFF) {
        return true
      }
      ++i
    } else if (code >= 0xDC00 && code <= 0xDFFF) {
      return true
    }
  }
  return false
}

test('ClientErrorReporter.deriveEndpointUrl maps ws/wss/http/https cleanly and rejects empty or invalid URLs', async () => {
  const load = await loadInternalModules({ URL })
  const reporter = await load(path.join(srcDir, 'appSessions', 'ClientErrorReporter.ts'))

  assert.equal(
    reporter.deriveEndpointUrl('wss://ws_legacy.tinywars.online'),
    'https://ws_legacy.tinywars.online/api/client-error',
  )
  assert.equal(
    reporter.deriveEndpointUrl('ws://localhost:4000/'),
    'http://localhost:4000/api/client-error',
  )
  assert.equal(
    reporter.deriveEndpointUrl('http://127.0.0.1:4000'),
    'http://127.0.0.1:4000/api/client-error',
  )
  assert.equal(
    reporter.deriveEndpointUrl('  https://example.com:8443/prefix///?token=secret#hash  '),
    'https://example.com:8443/prefix/api/client-error',
  )

  for (const invalid of ['', '   ', null, undefined, 'ftp://example.com/ws', 'not-a-url', 'javascript:alert(1)']) {
    assert.equal(reporter.deriveEndpointUrl(invalid), null, `Expected null for ${String(invalid)}`)
  }
})

test('ClientErrorReporter builds sanitized schema-v1 payloads for all 6 kinds without leaking draft/id fields', async () => {
  const load = await loadInternalModules({ URL, TextEncoder })
  const reporter = await load(path.join(srcDir, 'appSessions', 'ClientErrorReporter.ts'))
  const appEnv = await load(path.join(srcDir, 'helpers', 'AppEnv.ts'))
  const navStore = await load(path.join(srcDir, 'appSessions', 'NavigationStore.ts'))
  const netStore = await load(path.join(srcDir, 'appSessions', 'NetworkStore.ts'))
  const authStore = await load(path.join(srcDir, 'appSessions', 'AuthUserStore.ts'))
  const langStore = await load(path.join(srcDir, 'appSessions', 'LangStore.ts'))
  const langConst = await load(path.join(srcDir, 'lang', 'Constants.ts'))
  const surfaceBridge = await load(path.join(srcDir, 'uiBridges', 'CanvasSurfaceBridge.ts'))

  const sent = []
  let fakeNow = 1_700_000_000_000

  try {
    appEnv.setEnvForTest({
      clientVersion: '2026.12.29',
      gameVersion: 'Legacy',
      apkBridge: { getScreenOrientation: () => 0, setScreenOrientation: () => {} },
    })
    netStore.updateState({ status: 'connected', isConnected: true })
    langStore.setLanguageType(langConst.LanguageType.English)
    surfaceBridge.reportWebGlContextLost()
    authStore.applyProjection({
      auth: { isLoggedIn: true, userId: 4242, account: 'tester', isSilentAccount: false },
      profile: {
        nickname: 'Tester',
        avatarId: 1,
        emailAddress: null,
        unverifiedEmailAddress: null,
        emailVerificationEndTimestamp: null,
        showMedalIdArray: [],
        discordInfo: null,
      },
      privileges: {
        isAdmin: false,
        isMapCommittee: false,
        isChangeLogEditor: false,
        isChatManager: false,
        isAutoTourneyCommittee: false,
        isCampaignManager: false,
        isRogueLikeManager: false,
      },
      settings: {
        textureVersion: 0,
        isSetPathMode: false,
        isShowGridBorder: false,
        isAutoScrollMap: false,
        isUnitFlickeringOnFullEnergy: true,
        isReplayResultVisible: true,
        canAcceptNotFollowingMessages: false,
        unitMoveAniSpeedMultiplierPct: 100,
        isScreenVibrationEnabled: true,
        lobbyBgmCode: 10000,
        mapEditorBgmCode: 10100,
        mapEditorAutoSaveTime: null,
        opacitySettings: null,
      },
    })
    navStore.resetRoute({ type: 'RoomInfo', roomType: 'Mcr', roomId: 987654 }, { force: true })

    assert.equal(reporter.formatRouteSummary({ type: 'Lobby' }), 'Lobby')
    assert.equal(reporter.formatRouteSummary({ type: 'LobbyMenu', menu: 'Mcr' }), 'LobbyMenu:Mcr')
    assert.equal(reporter.formatRouteSummary({ type: 'RoomInfo', roomType: 'Mcr', roomId: 987654 }), 'RoomInfo:Mcr')
    assert.equal(
      reporter.formatRouteSummary({ type: 'CreateSettings', mode: 'Scr', draftId: 'secret-draft-token' }),
      'CreateSettings:Scr',
    )
    assert.equal(
      reporter.formatRouteSummary({ type: 'CreateMapList', mode: 'Mcr', draftId: 'secret-draft-2' }),
      'CreateMapList:Mcr',
    )
    assert.equal(
      reporter.formatRouteSummary({ type: 'MpwJoinRoomList', preferredRoomType: 'Ccr', draftId: 'secret-draft-3' }),
      'MpwJoinRoomList:Ccr',
    )
    assert.equal(
      reporter.formatRouteSummary({ type: 'PreviewMapList', mode: 'Atr', tourneyId: 77 }),
      'PreviewMapList:Atr',
    )
    assert.equal(
      reporter.formatRouteSummary({ type: 'WatchWar', tab: 'Ongoing', draftId: 'secret-draft-4' }),
      'WatchWar:Ongoing',
    )
    assert.equal(reporter.formatRouteSummary({ type: 'CampaignCreateMaps', campaignId: 55 }), 'CampaignCreateMaps')
    assert.equal(reporter.formatRouteSummary({ type: 'ReplayWar', replayId: 333 }), 'ReplayWar')
    assert.equal(reporter.formatRouteSummary({ type: 'MultiPlayerWar', warId: 444 }), 'MultiPlayerWar')
    assert.equal(reporter.formatRouteSummary({ type: 'SinglePlayerWar', slotIndex: 2 }), 'SinglePlayerWar')
    assert.equal(reporter.formatRouteSummary({ type: 'HalfwayReplayWar', warId: 555 }), 'HalfwayReplayWar')
    assert.equal(reporter.formatRouteSummary({ type: 'MapEditorWar', slotIndex: 1, isReview: true }), 'MapEditorWar')

    reporter.configure({ enabled: true, allowInDevelop: false, getServerUrl: () => 'wss://ws_legacy.tinywars.online' })
    reporter.setRuntimeAdapterForTest({
      now: () => fakeNow,
      getUserAgent: () => 'UnitTestAgent/1.0\u0000\u0007',
      sendBeacon: (url, body) => {
        sent.push({ url, payload: JSON.parse(body) })
        return true
      },
    })

    const errWithCode = Object.assign(new TypeError('Boom\u0000Window'), {
      stack: 'TypeError: Boom\n    at fn (https://classic.tinywars.online/app.js?token=abc:12:34)',
      errorCode: 10042,
    })
    assert.equal(reporter.reportWindowError({ message: 'Boom Window', err: errWithCode }), true)
    assert.equal(reporter.reportUnhandledRejection('string-rejection'), true)
    assert.equal(
      reporter.reportReactError(new Error('Render failed'), '\n    in BrokenComponent\n    in App', {
        errorCode: '  REACT_ERR_1  ',
        routeHint: 'CreateSettings:Scr',
      }),
      true,
    )
    assert.equal(reporter.reportBootstrapError('legacyUiResources', new Error('skin load failed')), true)
    surfaceBridge.reportWebGlContextUnrecoverable()
    assert.equal(reporter.reportWebGlUnrecoverable(), true)
    assert.equal(reporter.reportManualError({ message: 'Manual report', errorCode: NaN }), true)

    assert.equal(sent.length, 6)
    for (const item of sent) {
      assert.equal(item.url, 'https://ws_legacy.tinywars.online/api/client-error')
      assert.equal(item.payload.schemaVersion, 1)
      assert.equal(item.payload.clientVersion, '2026.12.29')
      assert.equal(item.payload.gameVersion, 'Legacy')
      assert.equal(item.payload.networkStatus, 'connected')
      assert.equal(item.payload.reportedUserId, 4242)
      assert.equal(item.payload.language, 'en')
      assert.equal(item.payload.isApk, true)
      assert.equal(item.payload.userAgent, 'UnitTestAgent/1.0')
      assert.equal(item.payload.timestampMs, fakeNow)
      assert.equal(JSON.stringify(item.payload).includes('987654'), false)
    }

    assert.deepEqual(
      sent.map(s => s.payload.kind),
      ['windowError', 'unhandledRejection', 'reactErrorBoundary', 'bootstrap', 'webglUnrecoverable', 'manual'],
    )
    assert.equal(sent[0].payload.errorCode, 10042)
    assert.equal(sent[0].payload.route, 'RoomInfo:Mcr')
    assert.equal(sent[0].payload.webglState, 'lost')
    assert.equal(sent[2].payload.componentStack.includes('BrokenComponent'), true)
    assert.equal(sent[2].payload.errorCode, 'REACT_ERR_1')
    assert.equal(sent[2].payload.route, 'CreateSettings:Scr')
    assert.equal(sent[3].payload.message, '[legacyUiResources] skin load failed')
    assert.equal(sent[4].payload.webglState, 'unrecoverable')
    assert.equal(sent[4].payload.name, 'WebGlContextUnrecoverable')
    assert.equal(sent[5].payload.errorCode, null)
    assert.equal(sent[5].payload.message, 'Manual report')

    // Language mapping check for Spanish and Chinese.
    langStore.setLanguageType(langConst.LanguageType.Spanish)
    assert.equal(reporter.reportManualError(new Error('es check')), true)
    assert.equal(sent[6].payload.language, 'es')

    langStore.setLanguageType(langConst.LanguageType.Chinese)
    assert.equal(reporter.reportManualError(new Error('zh check')), true)
    assert.equal(sent[7].payload.language, 'zh')
  } finally {
    reporter.resetForTest()
    appEnv.resetForTest()
    navStore.resetForTest()
    netStore.reset()
    authStore.reset()
    langStore.reset()
    surfaceBridge.resetForTest()
  }
})

test('ClientErrorReporter enforces UTF-8 <= 7500 byte budget safely with multibyte CJK and emoji surrogates', async () => {
  const load = await loadInternalModules({ URL, TextEncoder })
  const reporter = await load(path.join(srcDir, 'appSessions', 'ClientErrorReporter.ts'))
  const appEnv = await load(path.join(srcDir, 'helpers', 'AppEnv.ts'))

  const rawBodies = []
  try {
    appEnv.setEnvForTest({ clientVersion: 'PROD', gameVersion: 'Legacy' })
    reporter.configure({ enabled: true, getServerUrl: () => 'wss://ws_legacy.tinywars.online' })
    reporter.setRuntimeAdapterForTest({
      now: () => 1_700_000_000_000,
      getUserAgent: () => '测试UA🚀'.repeat(80),
      sendBeacon: (_url, body) => {
        rawBodies.push(body)
        return true
      },
    })

    const hugeErr = Object.assign(new Error('异常🚀"引号"\n'.repeat(200)), {
      stack: 'at 游戏函数 (https://example.com/a.js:1:1) 🔥\n'.repeat(200),
    })
    assert.equal(
      reporter.reportReactError(hugeErr, '组件栈🌟\n'.repeat(500), {
        reactSlice: 'lobby-settings-slice',
        uiMode: 'hybrid',
      }),
      true,
    )
    assert.equal(rawBodies.length, 1)

    const body = rawBodies[0]
    const utf8Bytes = Buffer.byteLength(body, 'utf8')
    assert.ok(utf8Bytes <= 7500, `Expected UTF-8 bytes <= 7500, got ${utf8Bytes}`)
    assert.equal(hasLoneSurrogate(body), false, 'Serialized JSON must not contain lone UTF-16 surrogates')

    const parsed = JSON.parse(body)
    assert.equal(parsed.schemaVersion, 1)
    assert.equal(parsed.reactSlice, 'lobby-settings-slice')
    assert.equal(parsed.uiMode, 'hybrid')
    assert.ok(parsed.message.trim().length > 0)
    assert.equal(hasLoneSurrogate(parsed.message), false)
    assert.equal(hasLoneSurrogate(parsed.stack), false)
    assert.equal(hasLoneSurrogate(parsed.componentStack), false)
  } finally {
    reporter.resetForTest()
    appEnv.resetForTest()
  }
})

test('ClientErrorReporter infers reactSlice and uiMode across all 4 branches and honors explicit overrides', async () => {
  const load = await loadInternalModules({ URL, TextEncoder })
  const reporter = await load(path.join(srcDir, 'appSessions', 'ClientErrorReporter.ts'))
  const appEnv = await load(path.join(srcDir, 'helpers', 'AppEnv.ts'))
  const navStore = await load(path.join(srcDir, 'appSessions', 'NavigationStore.ts'))
  const panelOverrideRegistry = await load(path.join(srcDir, 'uiBridges', 'PanelOverrideRegistry.ts'))
  const legacyRuntime = await load(path.join(srcDir, 'uiBridges', 'LegacyRuntime.ts'))

  const sent = []
  let seq = 0
  let unregRoute = null
  let unregPanel = null
  let unregHandle = null
  let unsubHybrid = null

  const resetReporterAndDeps = () => {
    unsubHybrid?.()
    unsubHybrid = null
    unregHandle?.()
    unregHandle = null
    unregRoute?.()
    unregRoute = null
    unregPanel?.()
    unregPanel = null
    legacyRuntime.resetForTest()
    panelOverrideRegistry.resetForTest()
    navStore.resetForTest()
    reporter.resetForTest()
    appEnv.setEnvForTest({ clientVersion: 'PROD', gameVersion: 'Legacy' })
    reporter.configure({ enabled: true, getServerUrl: () => 'wss://ws_legacy.tinywars.online' })
    reporter.setRuntimeAdapterForTest({
      now: () => 1_700_000_000_000,
      sendBeacon: (_url, body) => {
        sent.push(JSON.parse(body))
        return true
      },
    })
  }

  const nextErr = label => new Error(`${label}-${++seq}`)
  const makeStubHandle = () => ({
    startLegacyApp: async () => {},
    install: () => {},
    uninstallForTest: () => {},
    getInstalledMode: () => 'hybrid',
    ensureLegacyEmbeddedReady: async () => {},
    openPanelById: async () => true,
    closePanelById: async () => true,
    checkIsPanelOpenById: () => false,
    syncHybridSceneRoute: async () => true,
    clearHybridScene: async () => {},
  })

  try {
    // Branch 4: Early boot (Boot route, no legacy handle, no React registrations) -> reactSlice="", uiMode="legacy".
    resetReporterAndDeps()
    assert.equal(navStore.getCurrentRoute().type, 'Boot')
    assert.equal(reporter.reportBootstrapError('earlyBoot', nextErr('boot')), true)
    assert.equal(sent.at(-1).reactSlice, '')
    assert.equal(sent.at(-1).uiMode, 'legacy')

    // With React registrations present during early boot (no legacy handle, route not React-owned) -> uiMode="".
    unregRoute = panelOverrideRegistry.registerReactRoute('Lobby', { sliceId: 'lobby' })
    assert.equal(reporter.reportBootstrapError('earlyBootWithReact', nextErr('boot-react')), true)
    assert.equal(sent.at(-1).reactSlice, '')
    assert.equal(sent.at(-1).uiMode, '')

    // Branch 1: Route owned by React (explicit sliceId) with no legacy handle -> reactSlice="lobby", uiMode="react".
    navStore.resetRoute({ type: 'Lobby' }, { force: true })
    assert.equal(reporter.reportManualError(nextErr('react-route-only')), true)
    assert.equal(sent.at(-1).reactSlice, 'lobby')
    assert.equal(sent.at(-1).uiMode, 'react')

    // Default sliceId falls back to route.type when registerReactRoute omits sliceId.
    unregRoute()
    unregRoute = panelOverrideRegistry.registerReactRoute('Login')
    navStore.resetRoute({ type: 'Login' }, { force: true })
    assert.equal(reporter.reportManualError(nextErr('react-route-default-slice')), true)
    assert.equal(sent.at(-1).reactSlice, 'Login')
    assert.equal(sent.at(-1).uiMode, 'react')

    // Same React-owned route with LegacyRuntime handle registered -> uiMode="hybrid".
    unregHandle = legacyRuntime.registerHandle(makeStubHandle())
    assert.equal(reporter.reportManualError(nextErr('react-route-with-legacy')), true)
    assert.equal(sent.at(-1).reactSlice, 'Login')
    assert.equal(sent.at(-1).uiMode, 'hybrid')

    // Disabling the React slice via kill-switch clears reactSlice and falls back to legacy (no remaining active React registrations).
    panelOverrideRegistry.setDisabledSlices(['Login'])
    assert.equal(reporter.reportManualError(nextErr('disabled-slice')), true)
    assert.equal(sent.at(-1).reactSlice, '')
    assert.equal(sent.at(-1).uiMode, 'legacy')

    // Branch 2: reactErrorBoundary on a non-React route -> reactSlice="", uiMode="react" without handle, "hybrid" with handle.
    resetReporterAndDeps()
    navStore.resetRoute({ type: 'Login' }, { force: true })
    assert.equal(reporter.reportReactError(nextErr('boundary-no-legacy'), 'in Modal'), true)
    assert.equal(sent.at(-1).reactSlice, '')
    assert.equal(sent.at(-1).uiMode, 'react')

    unregHandle = legacyRuntime.registerHandle(makeStubHandle())
    assert.equal(reporter.reportReactError(nextErr('boundary-with-legacy'), 'in Modal'), true)
    assert.equal(sent.at(-1).reactSlice, '')
    assert.equal(sent.at(-1).uiMode, 'hybrid')

    // Branch 3: Legacy handle active on non-React route -> "hybrid" with React panel/route active, "legacy" when none or all disabled.
    assert.equal(reporter.reportWindowError({ message: 'legacy-only', err: nextErr('legacy-only') }), true)
    assert.equal(sent.at(-1).reactSlice, '')
    assert.equal(sent.at(-1).uiMode, 'legacy')

    unregPanel = panelOverrideRegistry.registerOverride('CommonAlertPanel', { open: () => {}, close: () => {} })
    assert.equal(reporter.reportManualError(nextErr('legacy-plus-panel-override')), true)
    assert.equal(sent.at(-1).reactSlice, '')
    assert.equal(sent.at(-1).uiMode, 'hybrid')

    panelOverrideRegistry.setDisabledSlices(['*'])
    assert.equal(reporter.reportManualError(nextErr('legacy-all-disabled')), true)
    assert.equal(sent.at(-1).reactSlice, '')
    assert.equal(sent.at(-1).uiMode, 'legacy')

    // Explicit overrides across reportReactError, reportBootstrapError, reportWebGlUnrecoverable, reportManualError (including sanitize + 64-char UTF-16 safe truncation).
    resetReporterAndDeps()
    unregRoute = panelOverrideRegistry.registerReactRoute('Lobby', { sliceId: 'lobby' })
    navStore.resetRoute({ type: 'Lobby' }, { force: true })

    const longSlice = `  ${'a'.repeat(63)}🚀tail  `
    assert.equal(reporter.reportReactError(nextErr('override-react'), 'in X', { reactSlice: longSlice, uiMode: 'hybrid' }), true)
    assert.equal(sent.at(-1).reactSlice.length, 63)
    assert.equal(hasLoneSurrogate(sent.at(-1).reactSlice), false)
    assert.equal(sent.at(-1).uiMode, 'hybrid')

    assert.equal(reporter.reportBootstrapError('stage', nextErr('override-boot'), { reactSlice: '  boot\nSlice\u0000 ', uiMode: 'react' }), true)
    assert.equal(sent.at(-1).reactSlice, 'boot Slice')
    assert.equal(sent.at(-1).uiMode, 'react')

    assert.equal(reporter.reportWebGlUnrecoverable({ reactSlice: 'board-webgl', uiMode: 'legacy' }), true)
    assert.equal(sent.at(-1).reactSlice, 'board-webgl')
    assert.equal(sent.at(-1).uiMode, 'legacy')

    // Invalid runtime uiMode falls back to auto-inference; blank explicit reactSlice falls back to route sliceId.
    assert.equal(reporter.reportManualError(nextErr('invalid-override'), { reactSlice: '   ', uiMode: 'invalid' }), true)
    assert.equal(sent.at(-1).reactSlice, 'lobby')
    assert.equal(sent.at(-1).uiMode, 'react')

    // Hybrid scene status active triggers "hybrid" on React-owned route.
    resetReporterAndDeps()
    navStore.resetRoute({ type: 'Login' }, { force: true })
    legacyRuntime.registerLegacyLoader(async () => makeStubHandle())
    unsubHybrid = legacyRuntime.installHybridSceneSync()
    for (let i = 0; i < 40; ++i) {
      await Promise.resolve()
    }
    assert.equal(legacyRuntime.getSnapshot().hybridSceneStatus, 'active')
    unregRoute = panelOverrideRegistry.registerReactRoute('Lobby', { sliceId: 'lobby' })
    assert.equal(reporter.reportManualError(nextErr('hybrid-legacy-route')), true)
    assert.equal(sent.at(-1).reactSlice, '')
    assert.equal(sent.at(-1).uiMode, 'hybrid')
  } finally {
    unsubHybrid?.()
    unregHandle?.()
    unregRoute?.()
    unregPanel?.()
    legacyRuntime.resetForTest()
    panelOverrideRegistry.resetForTest()
    navStore.resetForTest()
    reporter.resetForTest()
    appEnv.resetForTest()
  }
})

test('ClientErrorReporter enforces 60s signature cooldown, LRU-64 eviction, 30-report session cap, and resetForTest', async () => {
  const load = await loadInternalModules({ URL, TextEncoder })
  const reporter = await load(path.join(srcDir, 'appSessions', 'ClientErrorReporter.ts'))
  const appEnv = await load(path.join(srcDir, 'helpers', 'AppEnv.ts'))

  const sent = []
  let fakeNow = 10_000
  try {
    appEnv.setEnvForTest({ clientVersion: 'PROD', gameVersion: 'Legacy' })
    reporter.configure({ enabled: true, getServerUrl: () => 'wss://ws_legacy.tinywars.online' })
    reporter.setRuntimeAdapterForTest({
      now: () => fakeNow,
      sendBeacon: (_url, body) => {
        sent.push(JSON.parse(body))
        return true
      },
    })

    // 1. Normalized :line:col and ?query dedupe within 60s, re-report after 60s.
    const err1 = Object.assign(new Error('Crash'), { stack: 'Error: Crash\n  at foo (https://a.example/app.js?v=1:12:34)' })
    const err2 = Object.assign(new Error('Crash'), { stack: 'Error: Crash\n  at foo (https://a.example/app.js?v=2:99:88)' })
    assert.equal(reporter.reportWindowError({ message: 'Crash', err: err1 }), true)
    assert.equal(sent.length, 1)

    fakeNow += 59_999
    assert.equal(reporter.reportWindowError({ message: 'Crash', err: err2 }), false)
    assert.equal(sent.length, 1)

    fakeNow += 1
    assert.equal(reporter.reportWindowError({ message: 'Crash', err: err2 }), true)
    assert.equal(sent.length, 2)

    // 2. Default session cap is strictly 30 reports.
    for (let i = 0; i < 40; ++i) {
      reporter.reportManualError(new Error(`Cap error ${i}`))
    }
    assert.equal(sent.length, 30)
    assert.equal(reporter.reportManualError(new Error('After cap')), false)
    assert.equal(sent.length, 30)

    // 3. resetForTest clears cooldown and session counter.
    reporter.resetForTest()
    appEnv.setEnvForTest({ clientVersion: 'PROD', gameVersion: 'Legacy' })
    reporter.configure({ enabled: true, getServerUrl: () => 'wss://ws_legacy.tinywars.online' })
    reporter.setRuntimeAdapterForTest({
      now: () => fakeNow,
      sessionReportLimit: 100,
      sendBeacon: (_url, body) => {
        sent.push(JSON.parse(body))
        return true
      },
    })

    const beforeLru = sent.length
    assert.equal(reporter.reportWindowError({ message: 'Anchor', err: new Error('Anchor') }), true)
    assert.equal(reporter.reportWindowError({ message: 'Anchor', err: new Error('Anchor') }), false)

    // 63 more distinct entries keep Anchor inside cache of 64; 64th evicts Anchor.
    for (let i = 0; i < 63; ++i) {
      assert.equal(reporter.reportManualError(new Error(`LRU item ${i}`)), true)
    }
    assert.equal(reporter.reportWindowError({ message: 'Anchor', err: new Error('Anchor') }), false)

    assert.equal(reporter.reportManualError(new Error('LRU item 63')), true)
    assert.equal(reporter.reportWindowError({ message: 'Anchor', err: new Error('Anchor') }), true)
    assert.equal(sent.length, beforeLru + 66)
  } finally {
    reporter.resetForTest()
    appEnv.resetForTest()
  }
})

test('ClientErrorReporter respects enabled, DEVELOP policy, offline/logged-out sending, and empty Awbw serverUrl', async () => {
  const load = await loadInternalModules({ URL, TextEncoder })
  const reporter = await load(path.join(srcDir, 'appSessions', 'ClientErrorReporter.ts'))
  const appEnv = await load(path.join(srcDir, 'helpers', 'AppEnv.ts'))
  const netStore = await load(path.join(srcDir, 'appSessions', 'NetworkStore.ts'))
  const authStore = await load(path.join(srcDir, 'appSessions', 'AuthUserStore.ts'))

  const sent = []
  try {
    reporter.setRuntimeAdapterForTest({
      now: () => 5000,
      sendBeacon: (url, body) => {
        sent.push({ url, payload: JSON.parse(body) })
        return true
      },
    })

    // 1. enabled: false skips sending even in prod.
    appEnv.setEnvForTest({ clientVersion: 'PROD', gameVersion: 'Legacy' })
    reporter.configure({ enabled: false, getServerUrl: () => 'wss://ws_legacy.tinywars.online' })
    assert.equal(reporter.reportManualError(new Error('disabled')), false)
    assert.equal(sent.length, 0)

    // 2. DEVELOP skips by default.
    appEnv.setEnvForTest({ clientVersion: 'DEVELOP', gameVersion: 'Legacy' })
    reporter.configure({ enabled: true, allowInDevelop: false, getServerUrl: () => 'ws://localhost:4000' })
    assert.equal(reporter.reportManualError(new Error('dev skipped')), false)
    assert.equal(sent.length, 0)

    // 3. DEVELOP + allowInDevelop: true sends even while logged out and disconnected.
    authStore.reset()
    netStore.updateState({ status: 'disconnected', isConnected: false })
    reporter.configure({ enabled: true, allowInDevelop: true, getServerUrl: () => 'ws://localhost:4000' })
    assert.equal(reporter.reportManualError(new Error('dev allowed')), true)
    assert.equal(sent.length, 1)
    assert.equal(sent[0].url, 'http://localhost:4000/api/client-error')
    assert.equal(sent[0].payload.reportedUserId, null)
    assert.equal(sent[0].payload.networkStatus, 'disconnected')

    // 4. Empty serverUrl (Awbw) safely skips.
    reporter.configure({ enabled: true, allowInDevelop: true, getServerUrl: () => '' })
    assert.equal(reporter.reportManualError(new Error('awbw skip')), false)
    assert.equal(sent.length, 1)
  } finally {
    reporter.resetForTest()
    appEnv.resetForTest()
    netStore.reset()
    authStore.reset()
  }
})

test('ClientErrorReporter prefers sendBeacon with text/plain Blob, falls back to fetch keepalive, and swallows all errors', async () => {
  const beaconCalls = []
  const fetchCalls = []
  let beaconBehavior = 'true'
  let fetchBehavior = 'resolve'

  const load = await loadInternalModules({
    URL,
    TextEncoder,
    Blob,
    navigator: {
      userAgent: 'TestBrowser',
      sendBeacon(url, data) {
        beaconCalls.push({ url, data })
        if (beaconBehavior === 'throw') {
          throw new Error('beacon threw')
        }
        return beaconBehavior === 'true'
      },
    },
    fetch(url, init) {
      fetchCalls.push({ url, init })
      if (fetchBehavior === 'throw') {
        throw new Error('sync fetch error')
      }
      if (fetchBehavior === 'reject') {
        return Promise.reject(new Error('async fetch rejection'))
      }
      return Promise.resolve({ ok: true, status: 204 })
    },
  })

  const reporter = await load(path.join(srcDir, 'appSessions', 'ClientErrorReporter.ts'))
  const appEnv = await load(path.join(srcDir, 'helpers', 'AppEnv.ts'))

  const unhandled = []
  const onUnhandled = reason => unhandled.push(reason)
  process.on('unhandledRejection', onUnhandled)

  try {
    appEnv.setEnvForTest({ clientVersion: 'PROD', gameVersion: 'Legacy' })
    reporter.configure({ enabled: true, getServerUrl: () => 'wss://ws_legacy.tinywars.online' })

    // 1. sendBeacon returning true does not call fetch, uses text/plain Blob.
    beaconBehavior = 'true'
    assert.equal(reporter.reportManualError(new Error('via beacon')), true)
    assert.equal(beaconCalls.length, 1)
    assert.equal(fetchCalls.length, 0)
    assert.equal(beaconCalls[0].data instanceof Blob, true)
    assert.equal(beaconCalls[0].data.type.toLowerCase(), 'text/plain;charset=utf-8')

    // 2. sendBeacon returning false falls back to fetch with keepalive + text/plain.
    beaconBehavior = 'false'
    assert.equal(reporter.reportManualError(new Error('fallback false')), true)
    assert.equal(beaconCalls.length, 2)
    assert.equal(fetchCalls.length, 1)
    assert.equal(fetchCalls[0].url, 'https://ws_legacy.tinywars.online/api/client-error')
    assert.deepEqual(
      {
        method: fetchCalls[0].init.method,
        mode: fetchCalls[0].init.mode,
        credentials: fetchCalls[0].init.credentials,
        keepalive: fetchCalls[0].init.keepalive,
        contentType: fetchCalls[0].init.headers['Content-Type'],
      },
      {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        keepalive: true,
        contentType: 'text/plain;charset=UTF-8',
      },
    )

    // 3. sendBeacon throwing falls back to fetch, and rejected fetch produces zero unhandledrejection.
    beaconBehavior = 'throw'
    fetchBehavior = 'reject'
    assert.equal(reporter.reportManualError(new Error('fallback throw reject')), true)
    assert.equal(fetchCalls.length, 2)
    await new Promise(resolve => setTimeout(resolve, 20))
    assert.deepEqual(unhandled, [])

    // 4. Synchronous throw from fetch is swallowed and returns false.
    fetchBehavior = 'throw'
    assert.equal(reporter.reportManualError(new Error('sync throw')), false)
    assert.equal(fetchCalls.length, 3)
  } finally {
    process.off('unhandledRejection', onUnhandled)
    reporter.resetForTest()
    appEnv.resetForTest()
  }
})

test('Static AST guard confirms admin-chat error reporting and MaxErrorLength are completely removed and barrel order is valid', () => {
  const files = collectTsFiles(srcDir)
  const violations = []

  for (const file of files) {
    const rel = path.relative(root, file).split(path.sep).join('/')
    const sourceText = readFileSync(file, 'utf8')
    const ast = ts.createSourceFile(file, sourceText, ts.ScriptTarget.Latest, true)

    function visit(node) {
      if (ts.isIdentifier(node)) {
        if (node.text === 'MaxErrorLength') {
          const { line } = ast.getLineAndCharacterOfPosition(node.getStart(ast))
          violations.push(`${rel}:${line + 1} references removed MaxErrorLength`)
        }
        if (node.text === 'reportErrorsToAdmin') {
          const { line } = ast.getLineAndCharacterOfPosition(node.getStart(ast))
          violations.push(`${rel}:${line + 1} references removed reportErrorsToAdmin`)
        }
      }

      if (ts.isCallExpression(node)) {
        const exprText = node.expression.getText(ast)
        if (exprText.includes('reqChatAddMessage')) {
          const { line } = ast.getLineAndCharacterOfPosition(node.getStart(ast))
          if (rel.startsWith('src/appSessions/')) {
            violations.push(`${rel}:${line + 1} calls reqChatAddMessage inside src/appSessions/`)
          }
          if (node.getText(ast).includes('AdminUserId')) {
            violations.push(`${rel}:${line + 1} calls reqChatAddMessage referencing AdminUserId`)
          }
        }
      }
      ts.forEachChild(node, visit)
    }

    visit(ast)
  }

  assert.deepEqual(violations, [], `Unexpected regression violations:\n${violations.join('\n')}`)

  const internalText = readFileSync(path.join(srcDir, 'internal.ts'), 'utf8')
  const warSessionIdx = internalText.indexOf('export * as AppSessions_WarSessionController from "./appSessions/WarSessionController.ts";')
  const reporterIdx = internalText.indexOf('export * as AppSessions_ClientErrorReporter from "./appSessions/ClientErrorReporter.ts";')
  const appCoreIdx = internalText.indexOf('export * as AppSessions_AppCore from "./appSessions/AppCore.ts";')
  assert.ok(warSessionIdx >= 0, 'Missing AppSessions_WarSessionController export in internal.ts')
  assert.ok(reporterIdx > warSessionIdx, 'AppSessions_ClientErrorReporter must be exported after AppSessions_WarSessionController')
  assert.ok(appCoreIdx > reporterIdx, 'AppSessions_AppCore must be exported after AppSessions_ClientErrorReporter')
})
