import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import ts from 'typescript'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const srcDir = path.join(root, 'src')

const DIRECT_SCENE_PANEL_ALLOWLIST = new Set([
  'src/uiBridges/LegacyScenePanelSync.ts',
  'src/gamePanels/Dict.ts',
  'src/uiBridges/LegacyUiShell.ts',
  'src/internalLegacy.ts',
])

const ACTIVE_SCENE_PANEL_FILES = [
  'src/lobby/view/LobbyPanel.ts',
  'src/multiCustomRoom/view/McrMainMenuPanel.ts',
  'src/coopCustomRoom/view/CcrMainMenuPanel.ts',
  'src/multiFreeRoom/view/MfrMainMenuPanel.ts',
  'src/multiMatchRoom/view/MmrMainMenuPanel.ts',
  'src/multiRankRoom/view/MrrMainMenuPanel.ts',
  'src/autoTourneys/rooms/views/AtrMainMenuPanel.ts',
  'src/singlePlayerMode/view/SpmMainMenuPanel.ts',
  'src/watchWar/view/WwMainMenuPanel.ts',
  'src/multiPlayerWar/view/MpwMyWarListPanel.ts',
  'src/multiPlayerWar/view/MpwJoinRoomListPanel.ts',
  'src/multiPlayerWar/view/MpwMyRoomListPanel.ts',
  'src/multiCustomRoom/view/McrRoomInfoPanel.ts',
  'src/coopCustomRoom/view/CcrRoomInfoPanel.ts',
  'src/multiFreeRoom/view/MfrRoomInfoPanel.ts',
  'src/multiMatchRoom/view/MmrRoomInfoPanel.ts',
  'src/multiRankRoom/view/MrrRoomInfoPanel.ts',
  'src/autoTourneys/rooms/views/AtrRoomInfoPanel.ts',
  'src/multiCustomRoom/view/McrCreateMapListPanel.ts',
  'src/coopCustomRoom/view/CcrCreateMapListPanel.ts',
  'src/singleCustomRoom/view/ScrCreateMapListPanel.ts',
  'src/singleRankRoom/view/SrrCreateMapListPanel.ts',
  'src/multiCustomRoom/view/McrCreateSettingsPanel.ts',
  'src/coopCustomRoom/view/CcrCreateSettingsPanel.ts',
  'src/multiFreeRoom/view/MfrCreateSettingsPanel.ts',
  'src/singleCustomRoom/view/ScrCreateSettingsPanel.ts',
  'src/singleRankRoom/view/SrrCreateSettingsPanel.ts',
  'src/multiRankRoom/view/MrrPreviewMapListPanel.ts',
  'src/multiMatchRoom/view/MmrPreviewMapListPanel.ts',
  'src/autoTourneys/rooms/views/AtrPreviewMapListPanel.ts',
  'src/watchWar/view/WwOngoingWarsPanel.ts',
  'src/watchWar/view/WwMakeRequestWarsPanel.ts',
  'src/watchWar/view/WwHandleRequestWarsPanel.ts',
  'src/watchWar/view/WwDeleteWatcherWarsPanel.ts',
  'src/replayWar/view/RwReplayListPanel.ts',
  'src/singlePlayerMode/view/SpmWarListPanel.ts',
  'src/campaigns/views/CampaignCreateCampaignsPanel.ts',
  'src/campaigns/views/CampaignCreateMapsPanel.ts',
  'src/rogueLike/views/RlwCampaignListPanel.ts',
  'src/rogueLike/views/RlwCampPanel.ts',
]

function collectTsFiles(dir) {
  const files = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(fullPath))
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      files.push(fullPath)
    }
  }
  return files
}

function toPosixRelative(filePath) {
  return path.relative(root, filePath).split(path.sep).join('/')
}

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, match => match.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, match => ' '.repeat(match.length))
}

function getActiveScenePanelNames() {
  const dictSource = readFileSync(path.join(srcDir, 'gamePanels', 'Dict.ts'), 'utf8')
  const matches = [...dictSource.matchAll(/(\w+)\s*:\s*\{[^}]*DisplayLayerId\.Scene[^}]*\}/g)]
  const active = matches.map(m => m[1]).sort()
  assert.equal(active.length, 40, `Expected 40 active Scene panels in Dict.ts, got ${active.length}`)
  assert.equal(active.includes('BwWarPanel'), false, 'Deprecated BwWarPanel must not remain in Dict.ts')
  return active
}

function findLineNumber(text, index) {
  let line = 1
  for (let i = 0; i < index; ++i) {
    if (text.charCodeAt(i) === 10) {
      ++line
    }
  }
  return line
}

test('No module outside allowlist directly opens/closes active Scene or LobbyTop/Bottom panels', () => {
  const activeScenePanels = getActiveScenePanelNames()
  const protectedPanels = [...activeScenePanels, 'LobbyTopPanel', 'LobbyBottomPanel']
  const panelAlt = protectedPanels.join('|')
  const directCallRegex = new RegExp(
    `GamePanels_Manager\\.(?:openPanel|closePanel)\\s*\\(\\s*GamePanels_Dict\\.getDict\\(\\)\\.(${panelAlt})\\b`,
    'g',
  )
  const dictAliasRegex = new RegExp(
    `GamePanels_Manager\\.(?:openPanel|closePanel)\\s*\\(\\s*dict\\.(${panelAlt})\\b`,
    'g',
  )

  const violations = []
  for (const filePath of collectTsFiles(srcDir)) {
    const rel = toPosixRelative(filePath)
    if (DIRECT_SCENE_PANEL_ALLOWLIST.has(rel)) {
      continue
    }
    const stripped = stripComments(readFileSync(filePath, 'utf8'))
    for (const regex of [directCallRegex, dictAliasRegex]) {
      regex.lastIndex = 0
      for (const match of stripped.matchAll(regex)) {
        const line = findLineNumber(stripped, match.index ?? 0)
        violations.push(`${rel}:${line} directly manipulates ${match[1]}`)
      }
    }
  }

  assert.deepEqual(violations, [], `Unexpected direct Scene/Lobby chrome panel calls:\n${violations.join('\n')}`)
})

test('No src module retains legacy LobbyShell or unloadAllWarsAndOpenCommonPanels references', () => {
  const forbiddenRegex = /["']LobbyShell["']|\bunloadAllWarsAndOpenCommonPanels\b/g
  const violations = []
  for (const filePath of collectTsFiles(srcDir)) {
    const rel = toPosixRelative(filePath)
    const stripped = stripComments(readFileSync(filePath, 'utf8'))
    for (const match of stripped.matchAll(forbiddenRegex)) {
      const line = findLineNumber(stripped, match.index ?? 0)
      violations.push(`${rel}:${line} references ${match[0]}`)
    }
  }

  assert.deepEqual(violations, [], `Unexpected legacy navigation symbols:\n${violations.join('\n')}`)
})

test('No active Scene panel retains duplicate _enableKeyEscapeToClosePanel registration', () => {
  assert.equal(ACTIVE_SCENE_PANEL_FILES.length, 40)
  const violations = []
  for (const rel of ACTIVE_SCENE_PANEL_FILES) {
    const fullPath = path.join(root, rel)
    const stripped = stripComments(readFileSync(fullPath, 'utf8'))
    for (const match of stripped.matchAll(/\b_enableKeyEscapeToClosePanel\b/g)) {
      const line = findLineNumber(stripped, match.index ?? 0)
      violations.push(`${rel}:${line} retains _enableKeyEscapeToClosePanel`)
    }
  }

  assert.deepEqual(violations, [], `Active Scene panels must rely on NavigationBackController:\n${violations.join('\n')}`)
})

test('LegacyScenePanelSync.syncRoute and clearScene enforce return semantics and preserve only active CommonBlockPanel and open CommonErrorPanel', async () => {
  const calls = []
  const warnings = []
  const openPanels = new Set()
  let closeExceptDeferred = null
  const panelDict = new Proxy({}, { get: (_t, key) => String(key) })

  const internal = {
    Logger: {
      warn: (...args) => warnings.push(args.join(' ')),
    },
    MultiPlayerRooms_Constants: {
      MultiPlayerRoomType: { Atr: 0, Ccr: 1, Mcr: 2, Mfr: 3, Mmr: 4, Mrr: 5 },
    },
    GamePanels_Dict: {
      getDict: () => panelDict,
    },
    GamePanels_Manager: {
      checkIsPanelOpen: panel => openPanels.has(panel),
      closeAllPanelsExcept: exceptions => {
        calls.push(['closeExcept', Array.from(exceptions)])
        return closeExceptDeferred ? closeExceptDeferred.promise : Promise.resolve()
      },
      openPanel: (panel, openData) => {
        calls.push(['open', panel, openData])
      },
    },
  }

  for (const [name, filename] of [
    ['AuxiliaryTypes_ExternalStore', 'auxiliaryTypes/ExternalStore'],
    ['UiBridges_CanvasSurfaceBridge', 'uiBridges/CanvasSurfaceBridge'],
    ['AppSessions_BlockStore', 'appSessions/BlockStore'],
    ['AppSessions_SessionDraftStore', 'appSessions/SessionDraftStore'],
    ['AppSessions_ActiveWarStore', 'appSessions/ActiveWarStore'],
    ['AppSessions_NavigationStore', 'appSessions/NavigationStore'],
    ['UiBridges_LegacyScenePanelSync', 'uiBridges/LegacyScenePanelSync'],
  ]) {
    const compiled = ts.transpileModule(
      readFileSync(path.join(srcDir, `${filename}.ts`), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const ctx = {
      exports: {},
      Promise,
      Array,
      Set,
      Map,
      Object,
      require(specifier) {
        assert.match(specifier, /\/internal(?:Legacy)?(?:\.ts)?$/)
        return internal
      },
    }
    vm.runInNewContext(compiled, ctx)
    internal[name] = ctx.exports
  }

  const sync = internal.UiBridges_LegacyScenePanelSync
  const blockStore = internal.AppSessions_BlockStore
  const activeWar = internal.AppSessions_ActiveWarStore
  const nav = internal.AppSessions_NavigationStore

  // 1. syncRoute returns false on Boot and war routes without matching active war.
  assert.equal(sync.syncRoute({ type: 'Boot' }), false)
  for (const warRoute of [
    { type: 'MultiPlayerWar', warId: 1 },
    { type: 'SinglePlayerWar', slotIndex: 0 },
    { type: 'ReplayWar', replayId: 2 },
    { type: 'HalfwayReplayWar', warId: 3 },
    { type: 'MapEditorWar', slotIndex: 0, isReview: false },
  ]) {
    assert.equal(sync.syncRoute(warRoute), false)
  }
  assert.equal(calls.length, 0)

  // 2. syncRoute returns false and falls back cleanly on CreateSettings with missing draft.
  nav.resetRoute({ type: 'CreateSettings', mode: 'Mcr', draftId: 'missing-draft' }, { force: true })
  assert.equal(sync.syncRoute(nav.getCurrentRoute()), false)
  assert.equal(nav.getCurrentRoute().type, 'CreateMapList')
  assert.equal(warnings.length, 1)

  // 3. syncRoute returns true for standard routes and matching active war without breaking install() dedupe.
  assert.equal(sync.syncRoute({ type: 'Login' }), true)
  assert.equal(sync.syncRoute({ type: 'Lobby' }), true)
  assert.equal(sync.syncRoute({ type: 'MpwMyWarList' }), true)
  activeWar.setActiveWar({ kind: 'SinglePlayerWar', war: { id: 'spw-1' } })
  assert.equal(sync.syncRoute({ type: 'SinglePlayerWar', slotIndex: 0 }), true)

  const unsub = sync.install()
  calls.length = 0
  nav.resetRoute({ type: 'Lobby' }, { force: true })
  assert.ok(calls.some(entry => entry[0] === 'open' && entry[1] === 'LobbyPanel'))
  calls.length = 0
  assert.equal(sync.syncRoute({ type: 'Lobby' }), true)
  assert.ok(calls.some(entry => entry[0] === 'open' && entry[1] === 'LobbyPanel'))
  unsub()

  // 4. clearScene awaits closeAllPanelsExcept and preserves ONLY active CommonBlockPanel and open CommonErrorPanel.
  openPanels.add('BroadcastPanel')
  openPanels.add('LobbyBackgroundPanel')

  calls.length = 0
  await sync.clearScene()
  assert.deepEqual(calls, [['closeExcept', []]])

  const releaseBlock = blockStore.acquireBlock({ title: 'Loading', content: 'Wait' })
  calls.length = 0
  await sync.clearScene()
  assert.deepEqual(calls, [['closeExcept', ['CommonBlockPanel']]])
  releaseBlock()

  openPanels.add('CommonErrorPanel')
  calls.length = 0
  await sync.clearScene()
  assert.deepEqual(calls, [['closeExcept', ['CommonErrorPanel']]])

  const releaseBoth = blockStore.acquireBlock({ title: 'Busy', content: 'Still busy' })
  let resolveClose
  closeExceptDeferred = { promise: new Promise(resolve => { resolveClose = resolve }) }
  calls.length = 0
  let clearFinished = false
  const clearPromise = sync.clearScene().then(() => { clearFinished = true })
  await Promise.resolve()
  assert.equal(clearFinished, false)
  assert.deepEqual(calls, [['closeExcept', ['CommonBlockPanel', 'CommonErrorPanel']]])
  resolveClose()
  await clearPromise
  assert.equal(clearFinished, true)
  releaseBoth()
})

test('LegacyScenePanelSync.syncRoute exhaustively dispatches all 23 MainRoute types and variants', () => {
  const calls = []
  const panelDict = new Proxy({}, { get: (_t, key) => String(key) })

  const internal = {
    Logger: {
      warn: () => {},
    },
    MultiPlayerRooms_Constants: {
      MultiPlayerRoomType: { Atr: 0, Ccr: 1, Mcr: 2, Mfr: 3, Mmr: 4, Mrr: 5 },
    },
    GamePanels_Dict: {
      getDict: () => panelDict,
    },
    GamePanels_Manager: {
      checkIsPanelOpen: () => false,
      closeAllPanelsExcept: () => Promise.resolve(),
      openPanel: (panel, openData) => {
        calls.push([panel, openData])
      },
    },
  }

  for (const [name, filename] of [
    ['AuxiliaryTypes_ExternalStore', 'auxiliaryTypes/ExternalStore'],
    ['UiBridges_CanvasSurfaceBridge', 'uiBridges/CanvasSurfaceBridge'],
    ['AppSessions_BlockStore', 'appSessions/BlockStore'],
    ['AppSessions_SessionDraftStore', 'appSessions/SessionDraftStore'],
    ['AppSessions_ActiveWarStore', 'appSessions/ActiveWarStore'],
    ['AppSessions_NavigationStore', 'appSessions/NavigationStore'],
    ['UiBridges_LegacyScenePanelSync', 'uiBridges/LegacyScenePanelSync'],
  ]) {
    const compiled = ts.transpileModule(
      readFileSync(path.join(srcDir, `${filename}.ts`), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const ctx = {
      exports: {},
      Promise,
      Array,
      Set,
      Map,
      Object,
      require(specifier) {
        assert.match(specifier, /\/internal(?:Legacy)?(?:\.ts)?$/)
        return internal
      },
    }
    vm.runInNewContext(compiled, ctx)
    internal[name] = ctx.exports
  }

  const sync = internal.UiBridges_LegacyScenePanelSync
  const drafts = internal.AppSessions_SessionDraftStore
  const activeWar = internal.AppSessions_ActiveWarStore

  const toPlain = value => JSON.parse(JSON.stringify(value))
  const assertRouteOpens = (route, expectedPanel, assertOpenData) => {
    calls.length = 0
    assert.equal(sync.syncRoute(route), true, `Expected syncRoute to return true for ${JSON.stringify(route)}`)
    const match = calls.find(([panel]) => panel === expectedPanel)
    assert.ok(match != null, `Expected ${expectedPanel} to open for ${JSON.stringify(route)}; got ${JSON.stringify(calls.map(c => c[0]))}`)
    if (assertOpenData) {
      assertOpenData(match[1])
    }
  }

  // Boot returns false with zero calls.
  calls.length = 0
  assert.equal(sync.syncRoute({ type: 'Boot' }), false)
  assert.equal(calls.length, 0)

  // Login & Lobby.
  assertRouteOpens({ type: 'Login' }, 'UserLoginPanel')
  assertRouteOpens({ type: 'Lobby' }, 'LobbyPanel')

  // All 8 LobbyMenu variants.
  for (const menu of ['Mcr', 'Ccr', 'Mfr', 'Mmr', 'Mrr', 'Atr', 'Spm', 'Ww']) {
    assertRouteOpens({ type: 'LobbyMenu', menu }, `${menu}MainMenuPanel`)
  }

  // Mismatched active war kind returns false with zero calls.
  activeWar.setActiveWar({ kind: 'SinglePlayerWar', war: { id: 'spw-mismatch' } })
  calls.length = 0
  assert.equal(sync.syncRoute({ type: 'MultiPlayerWar', warId: 1 }), false)
  assert.equal(calls.length, 0)

  // All 5 matching war routes.
  for (const [route, expectedTop] of [
    [{ type: 'MultiPlayerWar', warId: 1 }, 'MpwTopPanel'],
    [{ type: 'SinglePlayerWar', slotIndex: 0 }, 'SpwTopPanel'],
    [{ type: 'ReplayWar', replayId: 2 }, 'RwTopPanel'],
    [{ type: 'HalfwayReplayWar', warId: 3 }, 'HrwTopPanel'],
    [{ type: 'MapEditorWar', slotIndex: 0, isReview: false }, 'MeTopPanel'],
  ]) {
    const war = { id: route.type }
    activeWar.setActiveWar({ kind: route.type, war })
    assertRouteOpens(route, expectedTop, openData => {
      if (route.type === 'MapEditorWar') {
        assert.equal(openData, undefined)
      } else {
        assert.equal(openData.war, war)
      }
    })
  }
  activeWar.clearActiveWar()

  // MpwMyWarList, MpwMyRoomList, MpwJoinRoomList (with draft filter).
  assertRouteOpens({ type: 'MpwMyWarList' }, 'MpwMyWarListPanel')
  assertRouteOpens({ type: 'MpwMyRoomList' }, 'MpwMyRoomListPanel')
  const roomFilter = { tag: 'join-filter' }
  const roomFilterDraftId = drafts.putDraft(roomFilter, { prefix: 'join-filter' })
  for (const [preferredRoomType, expectedEnum] of [['Mcr', 2], ['Ccr', 1], ['Mfr', 3]]) {
    assertRouteOpens(
      { type: 'MpwJoinRoomList', preferredRoomType, draftId: roomFilterDraftId },
      'MpwJoinRoomListPanel',
      openData => {
        assert.equal(openData.preferredRoomType, expectedEnum)
        assert.equal(openData.filter, roomFilter)
      },
    )
  }

  // All 6 RoomInfo variants.
  for (const roomType of ['Mcr', 'Ccr', 'Mfr', 'Mmr', 'Mrr', 'Atr']) {
    assertRouteOpens(
      { type: 'RoomInfo', roomType, roomId: 42 },
      `${roomType}RoomInfoPanel`,
      openData => assert.deepEqual(toPlain(openData), { roomId: 42 }),
    )
  }

  // All 4 CreateMapList variants (default & draft openData).
  const mapListDraft = {
    mapFilter: { tag: 'mf' },
    mapSorter: null,
    usePreviousFilter: false,
    usePreviousPageIndex: false,
  }
  const mapListDraftId = drafts.putDraft(mapListDraft, { prefix: 'map-list' })
  for (const mode of ['Mcr', 'Ccr', 'Scr', 'Srr']) {
    assertRouteOpens(
      { type: 'CreateMapList', mode },
      `${mode}CreateMapListPanel`,
      openData => assert.deepEqual(toPlain(openData), {
        mapFilter: null,
        mapSorter: null,
        usePreviousFilter: true,
        usePreviousPageIndex: true,
      }),
    )
    assertRouteOpens(
      { type: 'CreateMapList', mode, draftId: mapListDraftId },
      `${mode}CreateMapListPanel`,
      openData => assert.equal(openData, mapListDraft),
    )
  }

  // All 5 CreateSettings variants with valid drafts.
  for (const [mode, field] of [
    ['Mcr', 'roomCreator'],
    ['Ccr', 'roomCreator'],
    ['Mfr', 'roomCreator'],
    ['Scr', 'warCreator'],
    ['Srr', 'warCreator'],
  ]) {
    const creator = { mode }
    const draftId = drafts.putDraft(creator, { prefix: `cs-${mode}` })
    assertRouteOpens(
      { type: 'CreateSettings', mode, draftId },
      `${mode}CreateSettingsPanel`,
      openData => assert.equal(openData[field], creator),
    )
  }

  // All 3 PreviewMapList variants.
  assertRouteOpens(
    { type: 'PreviewMapList', mode: 'Atr', tourneyId: 7 },
    'AtrPreviewMapListPanel',
    openData => assert.deepEqual(toPlain(openData), { tourneyId: 7 }),
  )
  assertRouteOpens(
    { type: 'PreviewMapList', mode: 'Mrr', hasFog: true },
    'MrrPreviewMapListPanel',
    openData => assert.deepEqual(toPlain(openData), { hasFog: true }),
  )
  assertRouteOpens(
    { type: 'PreviewMapList', mode: 'Mmr', hasFog: false },
    'MmrPreviewMapListPanel',
    openData => assert.deepEqual(toPlain(openData), { hasFog: false }),
  )

  // All 4 WatchWar tabs.
  const warFilter = { tag: 'wf' }
  const warFilterDraftId = drafts.putDraft(warFilter, { prefix: 'ww-filter' })
  assertRouteOpens({ type: 'WatchWar', tab: 'Ongoing' }, 'WwOngoingWarsPanel')
  assertRouteOpens(
    { type: 'WatchWar', tab: 'MakeRequest', draftId: warFilterDraftId },
    'WwMakeRequestWarsPanel',
    openData => assert.equal(openData.filter, warFilter),
  )
  assertRouteOpens({ type: 'WatchWar', tab: 'HandleRequest' }, 'WwHandleRequestWarsPanel')
  assertRouteOpens({ type: 'WatchWar', tab: 'DeleteWatcher' }, 'WwDeleteWatcherWarsPanel')

  // Remaining list/campaign/roguelike routes.
  assertRouteOpens({ type: 'SpmWarList' }, 'SpmWarListPanel')
  assertRouteOpens(
    { type: 'RwReplayList' },
    'RwReplayListPanel',
    openData => assert.deepEqual(toPlain(openData), {
      filter: null,
      usePreviousFilter: true,
      usePreviousPageIndex: true,
    }),
  )
  assertRouteOpens({ type: 'CampaignCreateCampaigns' }, 'CampaignCreateCampaignsPanel')
  assertRouteOpens(
    { type: 'CampaignCreateMaps', campaignId: 9 },
    'CampaignCreateMapsPanel',
    openData => assert.deepEqual(toPlain(openData), { campaignId: 9 }),
  )
  assertRouteOpens({ type: 'RlwCampaignList' }, 'RlwCampaignListPanel')
  assertRouteOpens({ type: 'RlwCamp' }, 'RlwCampPanel')
})

test('LegacyScenePanelSync.clearScene integrates with real GamePanels_Manager to close scene/bottom/broadcast while preserving active CommonBlockPanel and CommonErrorPanel', async () => {
  const DisplayLayerId = {
    Top: 0,
    FloatText: 1,
    Notify1: 2,
    Notify0: 3,
    Hud3: 4,
    Hud2: 5,
    Hud1: 6,
    Hud0: 7,
    Scene: 8,
    Bottom: 9,
  }
  const layers = new Map()
  const getLayer = layerId => {
    if (!layers.has(layerId)) {
      const children = new Set()
      layers.set(layerId, {
        children,
        addUiChild: child => children.add(child),
        removeUiChild: child => children.delete(child),
      })
    }
    return layers.get(layerId)
  }

  class FakePanel {
    setPanelConfig(config) { this.panelConfig = config }
    setOpenData(data) { this.openData = data }
    async open() {}
    async applyOpenData() {}
    async close() {}
  }

  const dict = {
    LobbyBackgroundPanel: { panelId: 'LobbyBackgroundPanel', cls: FakePanel, skinName: 'bg.exml', layer: DisplayLayerId.Bottom },
    LobbyPanel: { panelId: 'LobbyPanel', cls: FakePanel, skinName: 'lobby.exml', layer: DisplayLayerId.Scene },
    BroadcastPanel: { panelId: 'BroadcastPanel', cls: FakePanel, skinName: 'bc.exml', layer: DisplayLayerId.Notify0 },
    CommonBlockPanel: { panelId: 'CommonBlockPanel', cls: FakePanel, skinName: 'block.exml', layer: DisplayLayerId.Notify1 },
    CommonErrorPanel: { panelId: 'CommonErrorPanel', cls: FakePanel, skinName: 'err.exml', layer: DisplayLayerId.Top },
  }

  const internal = {
    Graphics_Constants: { DisplayLayerId },
    Utils_ClientErrorCode: {
      ClientErrorCode: {
        PanelManager_OpenViaRunningPanel_00: 1,
        PanelManager_OpenViaCachedPanel_00: 2,
        PanelManager_AddToQueue_00: 3,
        PanelManager_AddToQueue_01: 4,
        PanelManager_AddToQueue_02: 5,
      },
    },
    Helpers_Misc: {
      getExisted: value => value,
      newError: (message, code) => Object.assign(new Error(message), { code }),
    },
    Stages_StageManager: { getLayer },
    ResManager: { getSkin: skinName => ({ skinName }) },
    Ui_Utils_UiSkinHelpers: { loadSkin: () => {} },
    Logger: { warn: () => {}, error: () => {} },
    MultiPlayerRooms_Constants: { MultiPlayerRoomType: { Atr: 0, Ccr: 1, Mcr: 2, Mfr: 3, Mmr: 4, Mrr: 5 } },
    GamePanels_Dict: { getDict: () => dict },
  }

  for (const [name, filename] of [
    ['AuxiliaryTypes_ExternalStore', 'auxiliaryTypes/ExternalStore'],
    ['UiBridges_CanvasSurfaceBridge', 'uiBridges/CanvasSurfaceBridge'],
    ['AppSessions_BlockStore', 'appSessions/BlockStore'],
    ['AppSessions_SessionDraftStore', 'appSessions/SessionDraftStore'],
    ['AppSessions_ActiveWarStore', 'appSessions/ActiveWarStore'],
    ['AppSessions_NavigationStore', 'appSessions/NavigationStore'],
    ['UiBridges_PanelOverrideRegistry', 'uiBridges/PanelOverrideRegistry'],
    ['GamePanels_Manager', 'gamePanels/Manager'],
    ['UiBridges_LegacyScenePanelSync', 'uiBridges/LegacyScenePanelSync'],
  ]) {
    const compiled = ts.transpileModule(
      readFileSync(path.join(srcDir, `${filename}.ts`), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const ctx = {
      exports: {},
      console,
      Error,
      Map,
      Set,
      Array,
      Object,
      Boolean,
      Promise,
      require(specifier) {
        assert.match(specifier, /\/internal(?:Legacy)?(?:\.ts)?$/)
        return internal
      },
    }
    vm.runInNewContext(compiled, ctx)
    internal[name] = ctx.exports
  }

  const manager = internal.GamePanels_Manager
  const blockStore = internal.AppSessions_BlockStore
  const sync = internal.UiBridges_LegacyScenePanelSync

  const releaseBlock = blockStore.acquireBlock({ title: 'Busy', content: 'Wait' })
  await Promise.all([
    manager.openPanel(dict.LobbyBackgroundPanel, {}),
    manager.openPanel(dict.LobbyPanel, {}),
    manager.openPanel(dict.BroadcastPanel, {}),
    manager.openPanel(dict.CommonBlockPanel, {}),
    manager.openPanel(dict.CommonErrorPanel, {}),
  ])

  await sync.clearScene()
  assert.equal(manager.checkIsPanelOpen(dict.LobbyBackgroundPanel), false)
  assert.equal(manager.checkIsPanelOpen(dict.LobbyPanel), false)
  assert.equal(manager.checkIsPanelOpen(dict.BroadcastPanel), false)
  assert.equal(manager.checkIsPanelOpen(dict.CommonBlockPanel), true)
  assert.equal(manager.checkIsPanelOpen(dict.CommonErrorPanel), true)

  // Once BlockStore is released, clearScene closes CommonBlockPanel while keeping CommonErrorPanel open.
  releaseBlock()
  await sync.clearScene()
  assert.equal(manager.checkIsPanelOpen(dict.CommonBlockPanel), false)
  assert.equal(manager.checkIsPanelOpen(dict.CommonErrorPanel), true)
})
