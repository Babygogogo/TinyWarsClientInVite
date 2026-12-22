import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'
import { loadInternalModules } from './helpers/load-modules.mjs'

const internalPath = new URL('../src/internal.ts', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')

async function loadStores() {
  const load = await loadInternalModules()
  const internal = await load(internalPath)
  const nav = internal.AppSessions_NavigationStore
  const drafts = internal.AppSessions_SessionDraftStore
  nav.resetForTest()
  drafts.resetForTest()
  return { nav, drafts }
}

test('NavigationStore initializes with frozen Boot snapshot and supports all 21 pure-value routes', async () => {
  const { nav, drafts } = await loadStores()

  const s0 = nav.getSnapshot()
  assert.equal(Object.isFrozen(s0), true)
  assert.equal(Object.isFrozen(s0.mainStack), true)
  assert.equal(Object.isFrozen(s0.currentRoute), true)
  assert.equal(Object.isFrozen(s0.overlayStack), true)
  assert.equal(s0.revision, 0)
  assert.equal(s0.mainStack.length, 1)
  assert.deepEqual({ ...s0.currentRoute }, { type: 'Boot' })
  assert.equal(s0.overlayStack.length, 0)
  assert.equal(nav.getCurrentRoute(), s0.currentRoute)
  assert.equal(nav.getMainStack(), s0.mainStack)
  assert.equal(nav.getOverlayStack(), s0.overlayStack)
  assert.equal(nav.hasBlockingOverlay(), false)

  const rwDraftId = drafts.putDraft({ filter: { coId: 7 } }, { prefix: 'rw' })
  const mfrDraftId = drafts.putDraft({ creator: 'mfr' }, { prefix: 'mfr' })

  const routes = [
    { type: 'Boot' },
    { type: 'Login' },
    { type: 'Lobby' },
    { type: 'LobbyShell' },
    { type: 'MultiPlayerWar', warId: 11 },
    { type: 'MultiPlayerWar' },
    { type: 'SinglePlayerWar', slotIndex: 2 },
    { type: 'SinglePlayerWar', slotIndex: null },
    { type: 'ReplayWar', replayId: 33 },
    { type: 'HalfwayReplayWar', warId: 44 },
    { type: 'MapEditorWar', slotIndex: 5, isReview: true },
    { type: 'MpwMyWarList' },
    { type: 'SpmWarList' },
    { type: 'RwReplayList', draftId: rwDraftId },
    { type: 'WatchWarList' },
    { type: 'McrRoomInfo', roomId: 101 },
    { type: 'CcrRoomInfo', roomId: 102 },
    { type: 'MfrRoomInfo', roomId: 103 },
    { type: 'MfrCreateSettings', draftId: mfrDraftId },
    { type: 'SrrCreateMapList' },
    { type: 'CampaignCreateMaps', campaignId: 9 },
    { type: 'RlwCampaignList' },
    { type: 'RlwCamp' },
  ]

  for (const route of routes) {
    const snap = nav.pushRoute(route)
    assert.equal(Object.isFrozen(snap.currentRoute), true)
    assert.deepEqual({ ...snap.currentRoute }, route)
  }

  nav.resetForTest()
  drafts.resetForTest()
})

test('NavigationStore handles push/replace/pop/reset, stack-bottom protection, and same-route idempotency', async () => {
  const { nav, drafts } = await loadStores()
  const seen = []
  const unsub = nav.subscribe(snap => seen.push(snap))

  // popRoute at stack bottom is a no-op.
  const s0 = nav.getSnapshot()
  assert.equal(nav.popRoute(), s0)
  assert.equal(seen.length, 0)

  // replaceRoute / resetRoute with identical Boot route and no overlays is a no-op.
  assert.equal(nav.replaceRoute({ type: 'Boot' }), s0)
  assert.equal(nav.resetRoute({ type: 'Boot' }), s0)
  assert.equal(seen.length, 0)

  // pushRoute builds stack; popRoute unwinds.
  const s1 = nav.pushRoute({ type: 'Lobby' })
  assert.equal(s1.mainStack.length, 2)
  assert.equal(s1.currentRoute.type, 'Lobby')
  assert.equal(s1.revision, 1)

  const s2 = nav.pushRoute({ type: 'McrRoomInfo', roomId: 10 })
  assert.equal(s2.mainStack.length, 3)
  assert.equal(s2.currentRoute.roomId, 10)

  // replaceRoute with same optional-null equivalence is a no-op.
  const s3 = nav.replaceRoute({ type: 'MultiPlayerWar' })
  assert.equal(s3.mainStack.length, 3)
  assert.equal(nav.replaceRoute({ type: 'MultiPlayerWar', warId: null }), s3)

  // replaceRoute with changed warId updates top.
  const s4 = nav.replaceRoute({ type: 'MultiPlayerWar', warId: 55 })
  assert.equal(s4.mainStack.length, 3)
  assert.equal(s4.currentRoute.warId, 55)

  // popRoute returns to Lobby.
  const s5 = nav.popRoute()
  assert.equal(s5.mainStack.length, 2)
  assert.equal(s5.currentRoute.type, 'Lobby')

  // resetRoute collapses stack to single entry; repeating is idempotent.
  const s6 = nav.resetRoute({ type: 'Login' })
  assert.equal(s6.mainStack.length, 1)
  assert.equal(s6.currentRoute.type, 'Login')
  assert.equal(nav.resetRoute({ type: 'Login' }), s6)

  // resetRoute({ force: true }) mints fresh frozen mainStack & currentRoute references and notifies synchronously.
  const seenBeforeForce = seen.length
  const s7 = nav.resetRoute({ type: 'Login' }, { force: true })
  assert.notEqual(s7, s6)
  assert.equal(s7.revision, s6.revision + 1)
  assert.equal(Object.isFrozen(s7), true)
  assert.equal(Object.isFrozen(s7.mainStack), true)
  assert.equal(Object.isFrozen(s7.currentRoute), true)
  assert.notEqual(s7.mainStack, s6.mainStack)
  assert.notEqual(s7.currentRoute, s6.currentRoute)
  assert.deepEqual({ ...s7.currentRoute }, { type: 'Login' })
  assert.equal(seen.length, seenBeforeForce + 1)
  assert.equal(seen.at(-1), s7)

  // Without force, clearing a route overlay bumps revision while keeping mainStack/currentRoute references stable.
  nav.pushOverlay({ panelId: 'RouteModal', scope: 'route' })
  const s8 = nav.resetRoute({ type: 'Login' })
  assert.equal(s8.overlayStack.length, 0)
  assert.equal(s8.revision, s7.revision + 2)
  assert.equal(Object.is(s8.mainStack, s7.mainStack), true)
  assert.equal(Object.is(s8.currentRoute, s7.currentRoute), true)

  // With force: true, clearing a route overlay also allocates fresh mainStack/currentRoute references.
  nav.pushOverlay({ panelId: 'RouteModal2', scope: 'route' })
  const s9 = nav.resetRoute({ type: 'Login' }, { force: true })
  assert.equal(s9.overlayStack.length, 0)
  assert.equal(s9.revision, s8.revision + 2)
  assert.notEqual(s9.mainStack, s8.mainStack)
  assert.notEqual(s9.currentRoute, s8.currentRoute)

  unsub()
  nav.resetForTest()
  drafts.resetForTest()
})

test('NavigationStore manages overlay defaults, replacement, updateOverlay, and closeTopDismissibleOverlay', async () => {
  const { nav, drafts } = await loadStores()
  const events = []

  const d1 = drafts.putDraft({ round: 1 }, { prefix: 'ov' })
  const ovId1 = nav.pushOverlay({
    panelId: 'DialogA',
    draftId: d1,
    onDismiss: reason => events.push(['d1', reason]),
  })
  assert.equal(ovId1, 'overlay-1')
  const entry1 = nav.getOverlayStack()[0]
  assert.equal(entry1.source, 'react')
  assert.equal(entry1.blocking, true)
  assert.equal(entry1.dismissibleByEscape, true)
  assert.equal(entry1.scope, 'route')
  assert.equal(entry1.preserveOnLoginReset, false)
  assert.equal(entry1.layer, 0)
  assert.equal(entry1.draftId, d1)
  assert.equal(entry1.revision, 1)
  assert.equal(nav.hasBlockingOverlay(), true)

  // Push non-blocking overlay on top, then replace ovId1 (promotes to top, settles old with "replaced", GCs old draft).
  const ovId2 = nav.pushOverlay({
    panelId: 'ToastB',
    blocking: false,
    dismissibleByEscape: false,
    onDismiss: reason => events.push(['d2', reason]),
  })
  assert.equal(nav.getOverlayStack().map(e => e.overlayId).join(','), `${ovId1},${ovId2}`)

  const d1New = drafts.putDraft({ round: 2 }, { prefix: 'ov' })
  nav.pushOverlay({
    overlayId: ovId1,
    panelId: 'DialogA',
    draftId: d1New,
    onDismiss: reason => events.push(['d1-new', reason]),
  })
  assert.equal(nav.getOverlayStack().map(e => e.overlayId).join(','), `${ovId2},${ovId1}`)
  assert.equal(nav.getOverlayStack()[1].revision, 2)
  assert.equal(drafts.hasDraft(d1), false)
  assert.equal(drafts.hasDraft(d1New), true)
  assert.deepEqual(events, [['d1', 'replaced']])

  // updateOverlay no-op keeps snapshot reference stable; missing returns false.
  assert.equal(nav.updateOverlay('missing', { blocking: false }), false)
  const snapBeforeNoop = nav.getSnapshot()
  assert.equal(nav.updateOverlay(ovId1, { blocking: true, draftId: d1New }), true)
  assert.equal(nav.getSnapshot(), snapBeforeNoop)

  // Changing ovId1 to non-dismissible blocking prevents closeTopDismissibleOverlay from bypassing it.
  assert.equal(nav.updateOverlay(ovId1, { dismissibleByEscape: false }), true)
  assert.equal(nav.getOverlayStack()[1].revision, 3)
  assert.equal(nav.closeTopDismissibleOverlay('escape'), false)
  assert.equal(nav.getOverlayStack().length, 2)

  // Making ovId1 non-blocking & non-dismissible allows skipping down; here ovId2 is also non-dismissible non-blocking.
  assert.equal(nav.updateOverlay(ovId1, { blocking: false }), true)
  assert.equal(nav.closeTopDismissibleOverlay('escape'), false)

  // If ovId2 becomes dismissible while ovId1 is non-blocking non-dismissible, Escape closes ovId2.
  assert.equal(nav.updateOverlay(ovId2, { dismissibleByEscape: true }), true)
  assert.equal(nav.closeTopDismissibleOverlay('escape'), true)
  assert.deepEqual(events, [['d1', 'replaced'], ['d2', 'escape']])
  assert.equal(nav.getOverlayStack().length, 1)

  // closeTopOverlay closes remaining ovId1; missing returns false.
  assert.equal(nav.closeOverlay('missing'), false)
  assert.equal(nav.closeTopOverlay('close'), true)
  assert.equal(nav.closeTopOverlay('close'), false)
  assert.deepEqual(events, [['d1', 'replaced'], ['d2', 'escape'], ['d1-new', 'close']])
  assert.equal(drafts.hasDraft(d1New), false)

  nav.resetForTest()
  drafts.resetForTest()
})

test('NavigationStore clears route/global overlays on transitions and preserves preserveOnLoginReset', async () => {
  const { nav, drafts } = await loadStores()
  const dismissed = []

  nav.pushOverlay({
    overlayId: 'route-ov',
    panelId: 'RouteModal',
    scope: 'route',
    onDismiss: reason => dismissed.push(['route-ov', reason]),
  })
  nav.pushOverlay({
    overlayId: 'global-ov',
    panelId: 'GlobalModal',
    scope: 'global',
    onDismiss: reason => dismissed.push(['global-ov', reason]),
  })
  nav.pushOverlay({
    overlayId: 'error-ov',
    panelId: 'CommonErrorPanel',
    scope: 'global',
    preserveOnLoginReset: true,
    onDismiss: reason => dismissed.push(['error-ov', reason]),
  })

  // pushRoute clears route overlay only.
  nav.pushRoute({ type: 'Lobby' })
  assert.deepEqual(Array.from(nav.getOverlayStack(), e => e.overlayId), ['global-ov', 'error-ov'])
  assert.deepEqual(dismissed, [['route-ov', 'routeChanged']])

  // replaceRoute to same route still clears newly pushed route overlay.
  nav.pushOverlay({
    overlayId: 'route-ov-2',
    panelId: 'RouteModal2',
    scope: 'route',
    onDismiss: reason => dismissed.push(['route-ov-2', reason]),
  })
  nav.replaceRoute({ type: 'Lobby' })
  assert.deepEqual(Array.from(nav.getOverlayStack(), e => e.overlayId), ['global-ov', 'error-ov'])
  assert.deepEqual(dismissed, [['route-ov', 'routeChanged'], ['route-ov-2', 'routeChanged']])

  // isLoginReset clears global-ov but keeps error-ov (preserveOnLoginReset: true).
  nav.resetRoute({ type: 'Login' }, { isLoginReset: true })
  assert.deepEqual(Array.from(nav.getOverlayStack(), e => e.overlayId), ['error-ov'])
  assert.deepEqual(dismissed, [
    ['route-ov', 'routeChanged'],
    ['route-ov-2', 'routeChanged'],
    ['global-ov', 'loginReset'],
  ])

  // clearOverlays with includeGlobal: false leaves error-ov; default clears all unless preserveLoginResetEntries.
  nav.pushOverlay({ overlayId: 'r3', panelId: 'R3', scope: 'route' })
  assert.equal(nav.clearOverlays({ includeGlobal: false, reason: 'close' }), 1)
  assert.deepEqual(Array.from(nav.getOverlayStack(), e => e.overlayId), ['error-ov'])
  assert.equal(nav.clearOverlays({ includeGlobal: true, preserveLoginResetEntries: true }), 0)
  assert.equal(nav.clearOverlays({ includeGlobal: true, reason: 'close' }), 1)
  assert.equal(nav.getOverlayStack().length, 0)
  assert.deepEqual(dismissed.at(-1), ['error-ov', 'close'])

  nav.resetForTest()
  drafts.resetForTest()
})

test('NavigationStore commits snapshot & GCs drafts before onDismiss, handles re-entrancy & thrown errors, and GCs mainStack drafts', async () => {
  const { nav, drafts } = await loadStores()
  const trace = []

  const routeDraft = drafts.putDraft({ creator: 'room-creator' }, { prefix: 'mfr' })
  nav.pushRoute({ type: 'MfrCreateSettings', draftId: routeDraft })
  assert.equal(drafts.hasDraft(routeDraft), true)

  const overlayDraft = drafts.putDraft({ modal: true }, { prefix: 'ov' })
  let reentrantDraft = null
  let dismissCalls = 0
  nav.pushOverlay({
    overlayId: 'throwing-reentrant',
    panelId: 'Modal',
    draftId: overlayDraft,
    onDismiss: reason => {
      ++dismissCalls
      trace.push(['dismiss', reason, nav.getOverlayStack().length, drafts.hasDraft(overlayDraft)])
      // Re-entrant close must not double-fire; re-entrant push with new draft must survive GC.
      assert.equal(nav.closeOverlay('throwing-reentrant'), false)
      reentrantDraft = drafts.putDraft({ next: true }, { prefix: 're' })
      nav.pushOverlay({ overlayId: 'followup', panelId: 'Followup', draftId: reentrantDraft })
      throw new Error('dismiss boom')
    },
  })

  // Closing overlay should not throw despite onDismiss throwing.
  assert.equal(nav.closeOverlay('throwing-reentrant', 'close'), true)
  assert.equal(dismissCalls, 1)
  assert.deepEqual(trace, [['dismiss', 'close', 0, false]])
  assert.equal(drafts.hasDraft(overlayDraft), false)
  assert.equal(drafts.hasDraft(reentrantDraft), true)
  assert.deepEqual(Array.from(nav.getOverlayStack(), e => e.overlayId), ['followup'])

  // Popping MfrCreateSettings auto-GCs routeDraft and route overlay's reentrantDraft.
  nav.popRoute()
  assert.equal(drafts.hasDraft(routeDraft), false)
  assert.equal(drafts.hasDraft(reentrantDraft), false)

  // resetForTest settles pending dismissals with "reset", clears subscribers, and resets sequence.
  const resetReasons = []
  let calledAfterReset = false
  nav.subscribe(() => { calledAfterReset = true })
  nav.pushOverlay({
    panelId: 'PendingReset',
    onDismiss: reason => resetReasons.push(reason),
  })
  resetReasons.length = 0
  calledAfterReset = false
  nav.resetForTest()
  assert.deepEqual(resetReasons, ['reset'])
  assert.equal(nav.getSnapshot().revision, 0)
  assert.equal(nav.getCurrentRoute().type, 'Boot')
  assert.equal(nav.pushOverlay({ panelId: 'AfterReset' }), 'overlay-1')
  assert.equal(calledAfterReset, false)

  nav.resetForTest()
  drafts.resetForTest()
})

function createIsolatedLegacyScenePanelSync() {
  const calls = []
  const warnings = []
  const panelDict = new Proxy({}, { get: (_t, key) => String(key) })

  const internal = {
    Logger: {
      warn: (...args) => warnings.push(args.join(' ')),
    },
    GamePanels_Dict: {
      getDict: () => panelDict,
    },
    GamePanels_Manager: {
      closeAllPanelsExcept: exceptions => calls.push(['closeExcept', Array.from(exceptions)]),
      openPanel: (panel, openData) => {
        const normalized = (openData != null && typeof openData === 'object' && Object.getPrototypeOf(openData) !== Object.prototype)
          ? { ...openData }
          : openData
        calls.push(['open', panel, normalized])
      },
    },
  }

  const modules = [
    ['AuxiliaryTypes_ExternalStore', 'auxiliaryTypes/ExternalStore'],
    ['AppSessions_SessionDraftStore', 'appSessions/SessionDraftStore'],
    ['AppSessions_ActiveWarStore', 'appSessions/ActiveWarStore'],
    ['AppSessions_NavigationStore', 'appSessions/NavigationStore'],
    ['UiBridges_LegacyScenePanelSync', 'uiBridges/LegacyScenePanelSync'],
  ]
  for (const [name, filename] of modules) {
    const compiled = ts.transpileModule(
      readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const ctx = {
      exports: {},
      require(specifier) {
        assert.match(specifier, /\/internal(?:Legacy)?(?:\.ts)?$/)
        return internal
      },
    }
    vm.runInNewContext(compiled, ctx)
    internal[name] = ctx.exports
  }

  return {
    calls,
    warnings,
    drafts: internal.AppSessions_SessionDraftStore,
    activeWar: internal.AppSessions_ActiveWarStore,
    nav: internal.AppSessions_NavigationStore,
    sync: internal.UiBridges_LegacyScenePanelSync,
    panelManager: internal.GamePanels_Manager,
  }
}

test('LegacyScenePanelSync ignores overlay-only updates, re-syncs on force: true, handles war reloads, and resolves drafts safely', () => {
  const { calls, warnings, drafts, activeWar, nav, sync } = createIsolatedLegacyScenePanelSync()

  const unsub1 = sync.install()
  const unsub2 = sync.install()
  assert.equal(unsub1, unsub2)

  // Initial Lobby transition opens Lobby panels.
  nav.resetRoute({ type: 'Lobby' }, { force: true })
  const lobbyCalls = calls.slice()
  assert.deepEqual(lobbyCalls, [
    ['closeExcept', ['BroadcastPanel', 'LobbyBackgroundPanel', 'LobbyBottomPanel', 'LobbyTopPanel', 'LobbyTopRightPanel', 'LobbyPanel']],
    ['open', 'BroadcastPanel', undefined],
    ['open', 'LobbyBackgroundPanel', undefined],
    ['open', 'LobbyBottomPanel', undefined],
    ['open', 'LobbyTopPanel', undefined],
    ['open', 'LobbyTopRightPanel', undefined],
    ['open', 'LobbyPanel', undefined],
  ])

  // Overlay-only updates and non-forced same-route resetRoute clearing route overlays must NOT re-sync panels.
  calls.length = 0
  const ovId = nav.pushOverlay({ panelId: 'ReactModal', scope: 'route' })
  nav.closeOverlay(ovId)
  nav.pushOverlay({ panelId: 'ReactModal2', scope: 'route' })
  nav.resetRoute({ type: 'Lobby' })
  assert.deepEqual(calls, [])

  // resetRoute({ type: 'Lobby' }, { force: true }) re-syncs Lobby panels even though route type is unchanged.
  nav.resetRoute({ type: 'Lobby' }, { force: true })
  assert.deepEqual(calls, lobbyCalls)

  // Same-route war reload with force: true reopens war panels with the new war instance.
  calls.length = 0
  const war1 = { id: 'war-1' }
  const war2 = { id: 'war-2' }
  activeWar.setActiveWar({ kind: 'MultiPlayerWar', war: war1 })
  nav.resetRoute({ type: 'MultiPlayerWar', warId: 10 }, { force: true })
  assert.deepEqual(calls, [
    ['closeExcept', ['BwBackgroundPanel', 'BroadcastPanel']],
    ['open', 'BwBackgroundPanel', undefined],
    ['open', 'MpwTopPanel', { war: war1 }],
    ['open', 'MpwSidePanel', { war: war1 }],
    ['open', 'ActionPlannerPanel', { war: war1 }],
    ['open', 'BwTileBriefPanel', { war: war1 }],
    ['open', 'BwUnitBriefPanel', { war: war1 }],
    ['open', 'BroadcastPanel', undefined],
  ])

  calls.length = 0
  activeWar.setActiveWar({ kind: 'MultiPlayerWar', war: war2 })
  nav.resetRoute({ type: 'MultiPlayerWar', warId: 10 }, { force: true })
  assert.deepEqual(calls, [
    ['closeExcept', ['BwBackgroundPanel', 'BroadcastPanel']],
    ['open', 'BwBackgroundPanel', undefined],
    ['open', 'MpwTopPanel', { war: war2 }],
    ['open', 'MpwSidePanel', { war: war2 }],
    ['open', 'ActionPlannerPanel', { war: war2 }],
    ['open', 'BwTileBriefPanel', { war: war2 }],
    ['open', 'BwUnitBriefPanel', { war: war2 }],
    ['open', 'BroadcastPanel', undefined],
  ])

  // Empty or mismatched ActiveWarStore safely skips without modifying panels.
  calls.length = 0
  activeWar.clearActiveWar()
  nav.resetRoute({ type: 'MultiPlayerWar', warId: 10 }, { force: true })
  activeWar.setActiveWar({ kind: 'SinglePlayerWar', war: war1 })
  nav.resetRoute({ type: 'MultiPlayerWar', warId: 10 }, { force: true })
  assert.deepEqual(calls, [])

  // RwReplayList with draftId vs without draftId.
  calls.length = 0
  const replayOpenData = { filter: { coId: 7 }, usePreviousFilter: false, usePreviousPageIndex: false }
  const replayDraftId = drafts.putDraft(replayOpenData, { prefix: 'rw-replay-list' })
  nav.resetRoute({ type: 'RwReplayList', draftId: replayDraftId }, { force: true })
  assert.deepEqual(calls.at(-1), ['open', 'RwReplayListPanel', replayOpenData])

  calls.length = 0
  nav.resetRoute({ type: 'RwReplayList', draftId: null }, { force: true })
  assert.deepEqual(calls.at(-1), ['open', 'RwReplayListPanel', {
    filter: null,
    usePreviousFilter: true,
    usePreviousPageIndex: true,
  }])

  // MfrCreateSettings with valid draftId opens panel; missing draftId logs warn and skips.
  calls.length = 0
  const creator = { id: 'mfr-creator' }
  const creatorDraftId = drafts.putDraft(creator, { prefix: 'mfr-create' })
  nav.resetRoute({ type: 'MfrCreateSettings', draftId: creatorDraftId }, { force: true })
  assert.deepEqual(calls.at(-1), ['open', 'MfrCreateSettingsPanel', { roomCreator: creator }])
  assert.equal(warnings.length, 0)

  calls.length = 0
  nav.resetRoute({ type: 'MfrCreateSettings', draftId: 'missing-draft' }, { force: true })
  assert.deepEqual(calls, [])
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /missing-draft/)

  // Unsubscribe stops further syncs.
  calls.length = 0
  unsub1()
  nav.resetRoute({ type: 'Lobby' }, { force: true })
  assert.deepEqual(calls, [])

  nav.resetForTest()
  activeWar.reset()
  drafts.resetForTest()
})

test('LegacyScenePanelSync maps all 21 MainRoute variants to exact GamePanels_Manager calls and supports re-install', () => {
  const { calls, drafts, activeWar, nav, sync } = createIsolatedLegacyScenePanelSync()

  const unsub1 = sync.install()
  const unsub2 = sync.install()
  assert.equal(unsub1, unsub2)

  const fakeWar = { id: 'war-1' }
  const fakeCreator = { id: 'creator-1' }
  const replayOpenData = { filter: { coId: 1 }, usePreviousFilter: false, usePreviousPageIndex: false }
  const replayDraftId = drafts.putDraft(replayOpenData, { prefix: 'rw-replay-list', pinned: true })
  const creatorDraftId = drafts.putDraft(fakeCreator, { prefix: 'mfr-create', pinned: true })
  const lobbyCommon = ['BroadcastPanel', 'LobbyBackgroundPanel', 'LobbyTopRightPanel']

  const cases = [
    {
      route: { type: 'Boot' },
      expected: [],
    },
    {
      route: { type: 'Login' },
      expected: [
        ['closeExcept', ['UserLoginBackgroundPanel', 'UserLoginPanel', 'BroadcastPanel']],
        ['open', 'UserLoginBackgroundPanel', undefined],
        ['open', 'UserLoginPanel', undefined],
        ['open', 'BroadcastPanel', undefined],
      ],
    },
    {
      route: { type: 'Lobby' },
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
      route: { type: 'LobbyShell' },
      expected: [
        ['closeExcept', lobbyCommon],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
      ],
    },
    {
      route: { type: 'MultiPlayerWar', warId: 1 },
      activeWarKind: 'MultiPlayerWar',
      expected: [
        ['closeExcept', ['BwBackgroundPanel', 'BroadcastPanel']],
        ['open', 'BwBackgroundPanel', undefined],
        ['open', 'MpwTopPanel', { war: fakeWar }],
        ['open', 'MpwSidePanel', { war: fakeWar }],
        ['open', 'ActionPlannerPanel', { war: fakeWar }],
        ['open', 'BwTileBriefPanel', { war: fakeWar }],
        ['open', 'BwUnitBriefPanel', { war: fakeWar }],
        ['open', 'BroadcastPanel', undefined],
      ],
    },
    {
      route: { type: 'SinglePlayerWar', slotIndex: 2 },
      activeWarKind: 'SinglePlayerWar',
      expected: [
        ['closeExcept', ['BwBackgroundPanel', 'BroadcastPanel']],
        ['open', 'BwBackgroundPanel', undefined],
        ['open', 'SpwTopPanel', { war: fakeWar }],
        ['open', 'SpwSidePanel', { war: fakeWar }],
        ['open', 'ActionPlannerPanel', { war: fakeWar }],
        ['open', 'BwTileBriefPanel', { war: fakeWar }],
        ['open', 'BwUnitBriefPanel', { war: fakeWar }],
        ['open', 'BroadcastPanel', undefined],
      ],
    },
    {
      route: { type: 'ReplayWar', replayId: 3 },
      activeWarKind: 'ReplayWar',
      expected: [
        ['closeExcept', ['BwBackgroundPanel', 'BroadcastPanel']],
        ['open', 'BwBackgroundPanel', undefined],
        ['open', 'RwTopPanel', { war: fakeWar }],
        ['open', 'ActionPlannerPanel', { war: fakeWar }],
        ['open', 'BwTileBriefPanel', { war: fakeWar }],
        ['open', 'BwUnitBriefPanel', { war: fakeWar }],
        ['open', 'BroadcastPanel', undefined],
      ],
    },
    {
      route: { type: 'HalfwayReplayWar', warId: 4 },
      activeWarKind: 'HalfwayReplayWar',
      expected: [
        ['closeExcept', ['BwBackgroundPanel', 'BroadcastPanel']],
        ['open', 'BwBackgroundPanel', undefined],
        ['open', 'HrwTopPanel', { war: fakeWar }],
        ['open', 'ActionPlannerPanel', { war: fakeWar }],
        ['open', 'BwTileBriefPanel', { war: fakeWar }],
        ['open', 'BwUnitBriefPanel', { war: fakeWar }],
        ['open', 'BroadcastPanel', undefined],
      ],
    },
    {
      route: { type: 'MapEditorWar', slotIndex: 5, isReview: false },
      activeWarKind: 'MapEditorWar',
      expected: [
        ['closeExcept', ['BwBackgroundPanel', 'BroadcastPanel']],
        ['open', 'BwBackgroundPanel', undefined],
        ['open', 'MeTopPanel', undefined],
        ['open', 'ActionPlannerPanel', { war: fakeWar }],
        ['open', 'BwTileBriefPanel', { war: fakeWar }],
        ['open', 'BwUnitBriefPanel', { war: fakeWar }],
        ['open', 'BroadcastPanel', undefined],
      ],
    },
    {
      route: { type: 'MpwMyWarList' },
      expected: [
        ['closeExcept', lobbyCommon],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'MpwMyWarListPanel', undefined],
      ],
    },
    {
      route: { type: 'SpmWarList' },
      expected: [
        ['closeExcept', lobbyCommon],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'SpmWarListPanel', undefined],
      ],
    },
    {
      route: { type: 'RwReplayList', draftId: replayDraftId },
      expected: [
        ['closeExcept', lobbyCommon],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'RwReplayListPanel', replayOpenData],
      ],
    },
    {
      route: { type: 'WatchWarList' },
      expected: [
        ['closeExcept', lobbyCommon],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'WwOngoingWarsPanel', undefined],
      ],
    },
    {
      route: { type: 'McrRoomInfo', roomId: 101 },
      expected: [
        ['closeExcept', lobbyCommon],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'McrRoomInfoPanel', { roomId: 101 }],
      ],
    },
    {
      route: { type: 'CcrRoomInfo', roomId: 202 },
      expected: [
        ['closeExcept', lobbyCommon],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'CcrRoomInfoPanel', { roomId: 202 }],
      ],
    },
    {
      route: { type: 'MfrRoomInfo', roomId: 303 },
      expected: [
        ['closeExcept', lobbyCommon],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'MfrRoomInfoPanel', { roomId: 303 }],
      ],
    },
    {
      route: { type: 'MfrCreateSettings', draftId: creatorDraftId },
      expected: [
        ['closeExcept', lobbyCommon],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'MfrCreateSettingsPanel', { roomCreator: fakeCreator }],
      ],
    },
    {
      route: { type: 'SrrCreateMapList' },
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
      route: { type: 'CampaignCreateMaps', campaignId: 42 },
      expected: [
        ['closeExcept', lobbyCommon],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'CampaignCreateMapsPanel', { campaignId: 42 }],
      ],
    },
    {
      route: { type: 'RlwCampaignList' },
      expected: [
        ['closeExcept', [...lobbyCommon, 'RlwCampaignListPanel']],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'RlwCampaignListPanel', undefined],
      ],
    },
    {
      route: { type: 'RlwCamp' },
      expected: [
        ['closeExcept', [...lobbyCommon, 'RlwCampPanel']],
        ['open', 'BroadcastPanel', undefined],
        ['open', 'LobbyBackgroundPanel', undefined],
        ['open', 'LobbyTopRightPanel', undefined],
        ['open', 'RlwCampPanel', undefined],
      ],
    },
  ]

  for (const { route, activeWarKind, expected } of cases) {
    calls.length = 0
    if (activeWarKind) {
      activeWar.setActiveWar({ kind: activeWarKind, war: fakeWar })
    } else {
      activeWar.clearActiveWar()
    }
    nav.resetRoute(route, { force: true })
    assert.deepEqual(JSON.parse(JSON.stringify(calls)), JSON.parse(JSON.stringify(expected)), `Unexpected panel calls for route "${route.type}"`)
  }

  // Unsubscribe stops syncing and re-install returns a new unsubscribe function.
  unsub1()
  calls.length = 0
  nav.resetRoute({ type: 'Login' }, { force: true })
  assert.deepEqual(calls, [])

  const unsub3 = sync.install()
  assert.notEqual(unsub3, unsub1)
  nav.resetRoute({ type: 'Login' }, { force: true })
  assert.equal(calls.length, 4)
  unsub3()

  drafts.unpinDraft(replayDraftId)
  drafts.unpinDraft(creatorDraftId)
  nav.resetForTest()
  activeWar.reset()
  drafts.resetForTest()
})

test('LegacyScenePanelSync dispatches closeAllPanelsExcept synchronously before subsequent openPanel calls on repeated LobbyShell', () => {
  const { calls, drafts, activeWar, nav, sync, panelManager } = createIsolatedLegacyScenePanelSync()
  const unsub = sync.install()

  nav.resetRoute({ type: 'LobbyShell' }, { force: true })
  panelManager.openPanel('CampaignCreateCampaignsPanel', undefined)
  nav.resetRoute({ type: 'LobbyShell' }, { force: true })
  panelManager.openPanel('SpmWarListPanel', undefined)

  assert.deepEqual(calls, [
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
  nav.resetForTest()
  activeWar.reset()
  drafts.resetForTest()
})
