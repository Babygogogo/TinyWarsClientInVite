import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'
import { loadInternalModules } from './helpers/load-modules.mjs'

const internalPath = new URL('../src/internal.ts', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')

function toHostRealm(value) {
  if (Array.isArray(value)) {
    return Array.from(value, toHostRealm)
  }
  if (value !== null && typeof value === 'object') {
    const out = {}
    for (const key of Object.keys(value)) {
      out[key] = toHostRealm(value[key])
    }
    return out
  }
  return value
}

function createIsolatedSceneSync() {
  const calls = []
  const panelDict = new Proxy({}, { get: (_t, key) => String(key) })

  const internal = {
    GamePanels_Dict: {
      getDict: () => panelDict,
    },
    GamePanels_Manager: {
      closeAllPanelsExcept: exceptions => calls.push(['closeExcept', exceptions]),
      openPanel: (panel, openData) => calls.push(['open', panel, openData]),
    },
  }

  const files = [
    ['AppSessions_SceneStore', 'appSessions/SceneStore'],
    ['UiBridges_LegacyScenePanelSync', 'uiBridges/LegacyScenePanelSync'],
  ]
  for (const [name, filename] of files) {
    const compiled = ts.transpileModule(
      readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const ctx = {
      exports: {},
      require(specifier) {
        assert.match(specifier, /\/internal(?:\.ts)?$/)
        return internal
      },
    }
    vm.runInNewContext(compiled, ctx)
    internal[name] = ctx.exports
  }

  return {
    calls,
    store: internal.AppSessions_SceneStore,
    sync: internal.UiBridges_LegacyScenePanelSync,
    panelManager: internal.GamePanels_Manager,
  }
}

test('AppSceneStore initializes with frozen Boot snapshot, increments revision on same-type setScene, notifies synchronously, supports unsubscribe and reset', async () => {
  const load = await loadInternalModules()
  const internal = await load(internalPath)
  const store = internal.AppSessions_SceneStore

  store.reset()

  const initial = store.getSnapshot()
  assert.equal(initial.revision, 0)
  assert.equal(initial.scene.type, 'Boot')
  assert.equal(store.getCurrentScene(), initial.scene)
  assert.equal(Object.isFrozen(initial), true)
  assert.equal(Object.isFrozen(initial.scene), true)

  const received = []
  const unsubscribe = store.subscribe(snapshot => {
    received.push(snapshot)
  })

  const s1 = store.setScene({ type: 'Lobby' })
  assert.equal(received.length, 1)
  assert.equal(received[0], s1)
  assert.equal(s1.revision, 1)
  assert.equal(s1.scene.type, 'Lobby')
  assert.equal(Object.isFrozen(s1), true)
  assert.equal(Object.isFrozen(s1.scene), true)

  // Same scene.type must NOT be deduplicated and must notify synchronously.
  const s2 = store.setScene({ type: 'Lobby' })
  assert.equal(received.length, 2)
  assert.equal(received[1], s2)
  assert.notEqual(s2, s1)
  assert.equal(s2.revision, 2)
  assert.equal(s2.scene.type, 'Lobby')
  assert.equal(store.getSnapshot(), s2)
  assert.equal(store.getCurrentScene(), s2.scene)

  // Unsubscribe is idempotent and stops notifications.
  unsubscribe()
  unsubscribe()
  const s3 = store.setScene({ type: 'Login' })
  assert.equal(received.length, 2)
  assert.equal(s3.revision, 3)
  assert.equal(s3.scene.type, 'Login')

  // reset() restores Boot@0 and clears subscribers.
  let calledAfterReset = false
  store.subscribe(() => { calledAfterReset = true })
  store.reset()
  assert.equal(store.getSnapshot().revision, 0)
  assert.equal(store.getSnapshot().scene.type, 'Boot')
  store.setScene({ type: 'LobbyShell' })
  assert.equal(calledAfterReset, false)

  store.reset()
})

test('LegacyScenePanelSync.install() is idempotent and maps every AppScene to exact GamePanels_Manager calls', () => {
  const { calls, store, sync } = createIsolatedSceneSync()

  const unsub1 = sync.install()
  const unsub2 = sync.install()
  assert.equal(unsub1, unsub2)

  const fakeWar = { id: 'war-1' }
  const fakeCreator = { id: 'creator-1' }
  const replayOpenData = { filter: { coId: 1 }, usePreviousFilter: false, usePreviousPageIndex: false }
  const lobbyCommon = ['BroadcastPanel', 'LobbyBackgroundPanel', 'LobbyTopRightPanel']

  const cases = [
    {
      scene: { type: 'Boot' },
      expected: [],
    },
    {
      scene: { type: 'Login' },
      expected: [
        ['closeExcept', ['UserLoginBackgroundPanel', 'UserLoginPanel', 'BroadcastPanel']],
        ['open', 'UserLoginBackgroundPanel', undefined],
        ['open', 'UserLoginPanel', undefined],
        ['open', 'BroadcastPanel', undefined],
      ],
    },
    {
      scene: { type: 'Lobby' },
      expected: [
        ['closeExcept', ['BroadcastPanel', 'LobbyBackgroundPanel', 'LobbyBottomPanel', 'LobbyTopPanel', 'LobbyTopRightPanel', 'LobbyPanel']],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyBottomPanel', undefined],
        ['open', 'LobbyTopPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'LobbyPanel', undefined],
      ],
    },
    {
      scene: { type: 'LobbyShell' },
      expected: [
        ['closeExcept', lobbyCommon],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
      ],
    },
    {
      scene: { type: 'MultiPlayerWar', war: fakeWar },
      expected: [
        ['closeExcept', ['BwBackgroundPanel', 'BroadcastPanel']],
        ['open', 'BwBackgroundPanel', undefined],
        ['open', 'MpwTopPanel', { war: fakeWar }],
        ['open', 'MpwSidePanel', { war: fakeWar }],
        ['open', 'BwWarPanel', { war: fakeWar }],
        ['open', 'ActionPlannerPanel', { war: fakeWar }],
        ['open', 'BwTileBriefPanel', { war: fakeWar }],
        ['open', 'BwUnitBriefPanel', { war: fakeWar }],
        ['open', 'BroadcastPanel', undefined],
      ],
    },
    {
      scene: { type: 'SinglePlayerWar', war: fakeWar },
      expected: [
        ['closeExcept', ['BwBackgroundPanel', 'BroadcastPanel']],
        ['open', 'BwBackgroundPanel', undefined],
        ['open', 'SpwTopPanel', { war: fakeWar }],
        ['open', 'SpwSidePanel', { war: fakeWar }],
        ['open', 'BwWarPanel', { war: fakeWar }],
        ['open', 'ActionPlannerPanel', { war: fakeWar }],
        ['open', 'BwTileBriefPanel', { war: fakeWar }],
        ['open', 'BwUnitBriefPanel', { war: fakeWar }],
        ['open', 'BroadcastPanel', undefined],
      ],
    },
    {
      scene: { type: 'ReplayWar', war: fakeWar },
      expected: [
        ['closeExcept', ['BwBackgroundPanel', 'BroadcastPanel']],
        ['open', 'BwBackgroundPanel', undefined],
        ['open', 'RwTopPanel', { war: fakeWar }],
        ['open', 'BwWarPanel', { war: fakeWar }],
        ['open', 'ActionPlannerPanel', { war: fakeWar }],
        ['open', 'BwTileBriefPanel', { war: fakeWar }],
        ['open', 'BwUnitBriefPanel', { war: fakeWar }],
        ['open', 'BroadcastPanel', undefined],
      ],
    },
    {
      scene: { type: 'HalfwayReplayWar', war: fakeWar },
      expected: [
        ['closeExcept', ['BwBackgroundPanel', 'BroadcastPanel']],
        ['open', 'BwBackgroundPanel', undefined],
        ['open', 'HrwTopPanel', { war: fakeWar }],
        ['open', 'BwWarPanel', { war: fakeWar }],
        ['open', 'ActionPlannerPanel', { war: fakeWar }],
        ['open', 'BwTileBriefPanel', { war: fakeWar }],
        ['open', 'BwUnitBriefPanel', { war: fakeWar }],
        ['open', 'BroadcastPanel', undefined],
      ],
    },
    {
      scene: { type: 'MapEditorWar', war: fakeWar },
      expected: [
        ['closeExcept', ['BwBackgroundPanel', 'BroadcastPanel']],
        ['open', 'BwBackgroundPanel', undefined],
        ['open', 'MeTopPanel', undefined],
        ['open', 'BwWarPanel', { war: fakeWar }],
        ['open', 'ActionPlannerPanel', { war: fakeWar }],
        ['open', 'BwTileBriefPanel', { war: fakeWar }],
        ['open', 'BwUnitBriefPanel', { war: fakeWar }],
        ['open', 'BroadcastPanel', undefined],
      ],
    },
    {
      scene: { type: 'MpwMyWarList' },
      expected: [
        ['closeExcept', lobbyCommon],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'MpwMyWarListPanel', undefined],
      ],
    },
    {
      scene: { type: 'SpmWarList' },
      expected: [
        ['closeExcept', lobbyCommon],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'SpmWarListPanel', undefined],
      ],
    },
    {
      scene: { type: 'RwReplayList', openData: replayOpenData },
      expected: [
        ['closeExcept', lobbyCommon],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'RwReplayListPanel', replayOpenData],
      ],
    },
    {
      scene: { type: 'WatchWarList' },
      expected: [
        ['closeExcept', lobbyCommon],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'WwOngoingWarsPanel', undefined],
      ],
    },
    {
      scene: { type: 'McrRoomInfo', roomId: 101 },
      expected: [
        ['closeExcept', lobbyCommon],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'McrRoomInfoPanel', { roomId: 101 }],
      ],
    },
    {
      scene: { type: 'CcrRoomInfo', roomId: 202 },
      expected: [
        ['closeExcept', lobbyCommon],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'CcrRoomInfoPanel', { roomId: 202 }],
      ],
    },
    {
      scene: { type: 'MfrRoomInfo', roomId: 303 },
      expected: [
        ['closeExcept', lobbyCommon],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'MfrRoomInfoPanel', { roomId: 303 }],
      ],
    },
    {
      scene: { type: 'MfrCreateSettings', roomCreator: fakeCreator },
      expected: [
        ['closeExcept', lobbyCommon],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'MfrCreateSettingsPanel', { roomCreator: fakeCreator }],
      ],
    },
    {
      scene: { type: 'SrrCreateMapList' },
      expected: [
        ['closeExcept', lobbyCommon],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'SrrCreateMapListPanel', {
          mapFilter: null,
          mapSorter: null,
          usePreviousFilter: true,
          usePreviousPageIndex: true,
        }],
      ],
    },
    {
      scene: { type: 'CampaignCreateMaps', campaignId: 42 },
      expected: [
        ['closeExcept', lobbyCommon],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'CampaignCreateMapsPanel', { campaignId: 42 }],
      ],
    },
    {
      scene: { type: 'RlwCampaignList' },
      expected: [
        ['closeExcept', [...lobbyCommon, 'RlwCampaignListPanel']],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'RlwCampaignListPanel', undefined],
      ],
    },
    {
      scene: { type: 'RlwCamp' },
      expected: [
        ['closeExcept', [...lobbyCommon, 'RlwCampPanel']],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'RlwCampPanel', undefined],
      ],
    },
  ]

  for (const { scene, expected } of cases) {
    calls.length = 0
    store.setScene(scene)
    assert.deepEqual(toHostRealm(calls), expected, `Unexpected panel calls for scene "${scene.type}"`)
  }

  // Unsubscribe stops syncing and allows re-install.
  unsub1()
  calls.length = 0
  store.setScene({ type: 'Login' })
  assert.deepEqual(toHostRealm(calls), [])

  const unsub3 = sync.install()
  assert.notEqual(unsub3, unsub1)
  store.setScene({ type: 'Login' })
  assert.equal(calls.length, 4)
  unsub3()
})

test('LegacyScenePanelSync dispatches closeAllPanelsExcept synchronously before subsequent openPanel calls on repeated LobbyShell', () => {
  const { calls, store, sync, panelManager } = createIsolatedSceneSync()
  const unsub = sync.install()

  store.setScene({ type: 'LobbyShell' })
  panelManager.openPanel('CampaignCreateCampaignsPanel', undefined)
  store.setScene({ type: 'LobbyShell' })
  panelManager.openPanel('SpmWarListPanel', undefined)

  assert.deepEqual(toHostRealm(calls), [
    ['closeExcept', ['BroadcastPanel', 'LobbyBackgroundPanel', 'LobbyTopRightPanel']],
    ['open', 'BroadcastPanel', undefined],
    ['open', 'LobbyBackgroundPanel', undefined],
    ['open', 'LobbyTopRightPanel', undefined],
    ['open', 'CampaignCreateCampaignsPanel', undefined],
    ['closeExcept', ['BroadcastPanel', 'LobbyBackgroundPanel', 'LobbyTopRightPanel']],
    ['open', 'BroadcastPanel', undefined],
    ['open', 'LobbyBackgroundPanel', undefined],
    ['open', 'LobbyTopRightPanel', undefined],
    ['open', 'SpmWarListPanel', undefined],
  ])

  unsub()
})
