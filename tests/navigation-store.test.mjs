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

test('NavigationStore initializes with frozen Boot snapshot and supports all 23 MainRoute types (24 branches)', async () => {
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

  const joinDraftId = drafts.putDraft({ filter: { coId: 1 } }, { prefix: 'join' })
  const mapDraftId = drafts.putDraft({ usePreviousFilter: false }, { prefix: 'map' })
  const createDraftId = drafts.putDraft({ creator: 'mfr' }, { prefix: 'create' })
  const watchDraftId = drafts.putDraft({ filter: { warId: 3 } }, { prefix: 'watch' })
  const rwDraftId = drafts.putDraft({ filter: { coId: 7 } }, { prefix: 'rw' })

  const routes = [
    { type: 'Boot' },
    { type: 'Login' },
    { type: 'Lobby' },
    { type: 'LobbyMenu', menu: 'Mcr' },
    { type: 'LobbyMenu', menu: 'Ccr' },
    { type: 'LobbyMenu', menu: 'Mfr' },
    { type: 'LobbyMenu', menu: 'Mmr' },
    { type: 'LobbyMenu', menu: 'Mrr' },
    { type: 'LobbyMenu', menu: 'Atr' },
    { type: 'LobbyMenu', menu: 'Spm' },
    { type: 'LobbyMenu', menu: 'Ww' },
    { type: 'MultiPlayerWar', warId: 11 },
    { type: 'MultiPlayerWar' },
    { type: 'SinglePlayerWar', slotIndex: 2 },
    { type: 'SinglePlayerWar', slotIndex: null },
    { type: 'ReplayWar', replayId: 33 },
    { type: 'HalfwayReplayWar', warId: 44 },
    { type: 'MapEditorWar', slotIndex: 5, isReview: true },
    { type: 'MpwMyWarList' },
    { type: 'MpwJoinRoomList', preferredRoomType: 'Mcr' },
    { type: 'MpwJoinRoomList', preferredRoomType: 'Ccr', draftId: joinDraftId },
    { type: 'MpwMyRoomList' },
    { type: 'RoomInfo', roomType: 'Mcr', roomId: 101 },
    { type: 'RoomInfo', roomType: 'Ccr', roomId: 102 },
    { type: 'RoomInfo', roomType: 'Mfr', roomId: 103 },
    { type: 'RoomInfo', roomType: 'Mmr', roomId: 104 },
    { type: 'RoomInfo', roomType: 'Mrr', roomId: 105 },
    { type: 'RoomInfo', roomType: 'Atr', roomId: 106 },
    { type: 'CreateMapList', mode: 'Mcr' },
    { type: 'CreateMapList', mode: 'Ccr', draftId: mapDraftId },
    { type: 'CreateMapList', mode: 'Scr', draftId: null },
    { type: 'CreateMapList', mode: 'Srr' },
    { type: 'CreateSettings', mode: 'Mcr', draftId: createDraftId },
    { type: 'CreateSettings', mode: 'Ccr', draftId: createDraftId },
    { type: 'CreateSettings', mode: 'Mfr', draftId: createDraftId },
    { type: 'CreateSettings', mode: 'Scr', draftId: createDraftId },
    { type: 'CreateSettings', mode: 'Srr', draftId: createDraftId },
    { type: 'PreviewMapList', mode: 'Mrr', hasFog: true },
    { type: 'PreviewMapList', mode: 'Mmr', hasFog: false },
    { type: 'PreviewMapList', mode: 'Atr', tourneyId: 88 },
    { type: 'WatchWar', tab: 'Ongoing' },
    { type: 'WatchWar', tab: 'MakeRequest', draftId: watchDraftId },
    { type: 'WatchWar', tab: 'HandleRequest' },
    { type: 'WatchWar', tab: 'DeleteWatcher' },
    { type: 'RwReplayList', draftId: rwDraftId },
    { type: 'SpmWarList' },
    { type: 'CampaignCreateCampaigns' },
    { type: 'CampaignCreateMaps', campaignId: 9 },
    { type: 'RlwCampaignList' },
    { type: 'RlwCamp' },
  ]

  assert.equal(new Set(routes.map(r => r.type)).size, 23)
  for (const route of routes) {
    const snap = nav.pushRoute(route)
    assert.equal(Object.isFrozen(snap.currentRoute), true)
    assert.deepEqual({ ...snap.currentRoute }, route)
  }

  // Optional omitted vs explicit null preserved without losing equality semantics.
  const omitted = nav.pushRoute({ type: 'MpwJoinRoomList', preferredRoomType: 'Mfr' })
  assert.equal(Object.prototype.hasOwnProperty.call(omitted.currentRoute, 'draftId'), false)
  assert.equal(nav.replaceRoute({ type: 'MpwJoinRoomList', preferredRoomType: 'Mfr', draftId: null }), omitted)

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

  const s2 = nav.pushRoute({ type: 'RoomInfo', roomType: 'Mcr', roomId: 10 })
  assert.equal(s2.mainStack.length, 3)
  assert.equal(s2.currentRoute.roomType, 'Mcr')
  assert.equal(s2.currentRoute.roomId, 10)
  // Same roomType + roomId is idempotent; different roomType or roomId replaces.
  assert.equal(nav.replaceRoute({ type: 'RoomInfo', roomType: 'Mcr', roomId: 10 }), s2)
  const s2b = nav.replaceRoute({ type: 'RoomInfo', roomType: 'Mrr', roomId: 10 })
  assert.notEqual(s2b, s2)
  assert.equal(s2b.currentRoute.roomType, 'Mrr')

  // PreviewMapList distinguishes mode and tourneyId vs hasFog.
  const p1 = nav.replaceRoute({ type: 'PreviewMapList', mode: 'Mrr', hasFog: false })
  assert.equal(nav.replaceRoute({ type: 'PreviewMapList', mode: 'Mrr', hasFog: false }), p1)
  const p2 = nav.replaceRoute({ type: 'PreviewMapList', mode: 'Mrr', hasFog: true })
  assert.notEqual(p2, p1)
  const p3 = nav.replaceRoute({ type: 'PreviewMapList', mode: 'Mmr', hasFog: true })
  assert.notEqual(p3, p2)
  const p4 = nav.replaceRoute({ type: 'PreviewMapList', mode: 'Atr', tourneyId: 5 })
  assert.notEqual(p4, p3)
  assert.equal(nav.replaceRoute({ type: 'PreviewMapList', mode: 'Atr', tourneyId: 5 }), p4)
  assert.notEqual(nav.replaceRoute({ type: 'PreviewMapList', mode: 'Atr', tourneyId: 6 }), p4)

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
  nav.pushRoute({ type: 'CreateSettings', mode: 'Mfr', draftId: routeDraft })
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

  // Popping CreateSettings auto-GCs routeDraft and route overlay's reentrantDraft.
  nav.popRoute()
  assert.equal(drafts.hasDraft(routeDraft), false)
  assert.equal(drafts.hasDraft(reentrantDraft), false)

  // All 5 draft-bearing route types stay alive while in mainStack and GC when popped/reset.
  const dJoin = drafts.putDraft({ kind: 'join' }, { prefix: 'join' })
  const dMap = drafts.putDraft({ kind: 'map' }, { prefix: 'map' })
  const dCreate = drafts.putDraft({ kind: 'create' }, { prefix: 'create' })
  const dWatch = drafts.putDraft({ kind: 'watch' }, { prefix: 'watch' })
  const dRw = drafts.putDraft({ kind: 'rw' }, { prefix: 'rw' })
  nav.resetStack([
    { type: 'Lobby' },
    { type: 'MpwJoinRoomList', preferredRoomType: 'Mcr', draftId: dJoin },
    { type: 'CreateMapList', mode: 'Mcr', draftId: dMap },
    { type: 'CreateSettings', mode: 'Mcr', draftId: dCreate },
    { type: 'WatchWar', tab: 'MakeRequest', draftId: dWatch },
    { type: 'RwReplayList', draftId: dRw },
  ])
  for (const id of [dJoin, dMap, dCreate, dWatch, dRw]) {
    assert.equal(drafts.hasDraft(id), true, `Expected active stack draft ${id} to survive GC`)
  }
  nav.popRoute()
  assert.equal(drafts.hasDraft(dRw), false)
  for (const id of [dJoin, dMap, dCreate, dWatch]) {
    assert.equal(drafts.hasDraft(id), true)
  }
  nav.resetRoute({ type: 'Lobby' })
  for (const id of [dJoin, dMap, dCreate, dWatch]) {
    assert.equal(drafts.hasDraft(id), false, `Expected draft ${id} to be GC'd after resetRoute`)
  }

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

test('NavigationStore supports resetStack, route semantics helpers, buildCanonicalStack, popOrFallback, and OverlayCloseReason "back"', async () => {
  const { nav, drafts } = await loadStores()

  // resetStack rejects empty stacks.
  assert.throws(() => nav.resetStack([]), /at least one route/)

  // resetStack commits frozen multi-route stack and is idempotent unless forced or overlays removed.
  const s1 = nav.resetStack([
    { type: 'Lobby' },
    { type: 'LobbyMenu', menu: 'Mcr' },
    { type: 'MpwMyRoomList' },
    { type: 'RoomInfo', roomType: 'Mcr', roomId: 42 },
  ])
  assert.equal(Object.isFrozen(s1.mainStack), true)
  assert.equal(s1.mainStack.length, 4)
  assert.deepEqual({ ...s1.currentRoute }, { type: 'RoomInfo', roomType: 'Mcr', roomId: 42 })
  assert.equal(nav.resetStack([
    { type: 'Lobby' },
    { type: 'LobbyMenu', menu: 'Mcr' },
    { type: 'MpwMyRoomList' },
    { type: 'RoomInfo', roomType: 'Mcr', roomId: 42 },
  ]), s1)

  const s1Forced = nav.resetStack([
    { type: 'Lobby' },
    { type: 'LobbyMenu', menu: 'Mcr' },
    { type: 'MpwMyRoomList' },
    { type: 'RoomInfo', roomType: 'Mcr', roomId: 42 },
  ], { force: true })
  assert.notEqual(s1Forced, s1)
  assert.notEqual(s1Forced.mainStack, s1.mainStack)
  assert.equal(s1Forced.revision, s1.revision + 1)

  // isLoginReset clears non-preserved global overlays with "loginReset" while keeping preserveOnLoginReset entries.
  const resetEvents = []
  nav.pushOverlay({ overlayId: 'g1', panelId: 'G1', scope: 'global', onDismiss: r => resetEvents.push(['g1', r]) })
  nav.pushOverlay({ overlayId: 'err1', panelId: 'Err1', scope: 'global', preserveOnLoginReset: true, onDismiss: r => resetEvents.push(['err1', r]) })
  const loginSnap = nav.resetStack([{ type: 'Login' }], { isLoginReset: true })
  assert.equal(loginSnap.currentRoute.type, 'Login')
  assert.deepEqual(Array.from(loginSnap.overlayStack, e => e.overlayId), ['err1'])
  assert.deepEqual(resetEvents, [['g1', 'loginReset']])

  // OverlayCloseReason "back" accepted by closeOverlay and closeTopDismissibleOverlay.
  const backReasons = []
  nav.pushOverlay({ overlayId: 'ov-back-1', panelId: 'B1', onDismiss: r => backReasons.push(['b1', r]) })
  nav.pushOverlay({ overlayId: 'ov-back-2', panelId: 'B2', onDismiss: r => backReasons.push(['b2', r]) })
  assert.equal(nav.closeTopDismissibleOverlay('back'), true)
  assert.equal(nav.closeOverlay('ov-back-1', 'back'), true)
  assert.deepEqual(backReasons, [['b2', 'back'], ['b1', 'back']])

  // isWarRoute, isRootRoute, and isLobbyFullChromeRoute.
  const warRoutes = [
    { type: 'MultiPlayerWar', warId: 1 },
    { type: 'SinglePlayerWar', slotIndex: 0 },
    { type: 'ReplayWar', replayId: 2 },
    { type: 'HalfwayReplayWar', warId: 3 },
    { type: 'MapEditorWar', slotIndex: 4, isReview: false },
  ]
  for (const r of warRoutes) {
    assert.equal(nav.isWarRoute(r), true)
    assert.equal(nav.isRootRoute(r), true)
    assert.equal(nav.isLobbyFullChromeRoute(r), false)
    assert.equal(nav.getFallbackParentRoute(r), null)
  }
  for (const r of [{ type: 'Boot' }, { type: 'Login' }, { type: 'Lobby' }]) {
    assert.equal(nav.isWarRoute(r), false)
    assert.equal(nav.isRootRoute(r), true)
    assert.equal(nav.isLobbyFullChromeRoute(r), r.type === 'Lobby')
    assert.equal(nav.getFallbackParentRoute(r), null)
  }
  for (const menu of ['Mcr', 'Ccr', 'Mfr', 'Mmr', 'Mrr', 'Atr', 'Spm', 'Ww']) {
    const r = { type: 'LobbyMenu', menu }
    assert.equal(nav.isWarRoute(r), false)
    assert.equal(nav.isRootRoute(r), false, `LobbyMenu{${menu}} must not be a root route`)
    assert.equal(nav.isLobbyFullChromeRoute(r), true, `LobbyMenu{${menu}} must use full lobby chrome`)
  }

  // getFallbackParentRoute covers all non-root routes.
  assert.deepEqual({ ...nav.getFallbackParentRoute({ type: 'LobbyMenu', menu: 'Ww' }) }, { type: 'LobbyMenu', menu: 'Mcr' })
  for (const menu of ['Mcr', 'Ccr', 'Mfr', 'Mmr', 'Mrr', 'Atr', 'Spm']) {
    assert.deepEqual({ ...nav.getFallbackParentRoute({ type: 'LobbyMenu', menu }) }, { type: 'Lobby' })
  }
  assert.deepEqual({ ...nav.getFallbackParentRoute({ type: 'MpwMyWarList' }) }, { type: 'LobbyMenu', menu: 'Mcr' })
  assert.deepEqual({ ...nav.getFallbackParentRoute({ type: 'MpwMyRoomList' }) }, { type: 'LobbyMenu', menu: 'Mcr' })
  assert.deepEqual({ ...nav.getFallbackParentRoute({ type: 'RwReplayList' }) }, { type: 'LobbyMenu', menu: 'Mcr' })
  assert.deepEqual({ ...nav.getFallbackParentRoute({ type: 'MpwJoinRoomList', preferredRoomType: 'Ccr' }) }, { type: 'LobbyMenu', menu: 'Ccr' })
  assert.deepEqual({ ...nav.getFallbackParentRoute({ type: 'RoomInfo', roomType: 'Atr', roomId: 9 }) }, { type: 'MpwMyRoomList' })
  assert.deepEqual({ ...nav.getFallbackParentRoute({ type: 'CreateMapList', mode: 'Mcr' }) }, { type: 'LobbyMenu', menu: 'Mcr' })
  assert.deepEqual({ ...nav.getFallbackParentRoute({ type: 'CreateMapList', mode: 'Ccr' }) }, { type: 'LobbyMenu', menu: 'Ccr' })
  assert.deepEqual({ ...nav.getFallbackParentRoute({ type: 'CreateMapList', mode: 'Scr' }) }, { type: 'LobbyMenu', menu: 'Spm' })
  assert.deepEqual({ ...nav.getFallbackParentRoute({ type: 'CreateMapList', mode: 'Srr' }) }, { type: 'LobbyMenu', menu: 'Spm' })
  assert.deepEqual({ ...nav.getFallbackParentRoute({ type: 'CreateSettings', mode: 'Mfr', draftId: 'd' }) }, { type: 'LobbyMenu', menu: 'Mfr' })
  for (const mode of ['Mcr', 'Ccr', 'Scr', 'Srr']) {
    assert.deepEqual({ ...nav.getFallbackParentRoute({ type: 'CreateSettings', mode, draftId: 'd' }) }, { type: 'CreateMapList', mode })
  }
  assert.deepEqual({ ...nav.getFallbackParentRoute({ type: 'PreviewMapList', mode: 'Mrr', hasFog: false }) }, { type: 'LobbyMenu', menu: 'Mrr' })
  assert.deepEqual({ ...nav.getFallbackParentRoute({ type: 'PreviewMapList', mode: 'Mmr', hasFog: true }) }, { type: 'LobbyMenu', menu: 'Mmr' })
  assert.deepEqual({ ...nav.getFallbackParentRoute({ type: 'PreviewMapList', mode: 'Atr', tourneyId: 1 }) }, { type: 'LobbyMenu', menu: 'Atr' })
  assert.deepEqual({ ...nav.getFallbackParentRoute({ type: 'WatchWar', tab: 'HandleRequest' }) }, { type: 'LobbyMenu', menu: 'Ww' })
  assert.deepEqual({ ...nav.getFallbackParentRoute({ type: 'SpmWarList' }) }, { type: 'LobbyMenu', menu: 'Spm' })
  assert.deepEqual({ ...nav.getFallbackParentRoute({ type: 'CampaignCreateCampaigns' }) }, { type: 'LobbyMenu', menu: 'Spm' })
  assert.deepEqual({ ...nav.getFallbackParentRoute({ type: 'RlwCampaignList' }) }, { type: 'LobbyMenu', menu: 'Spm' })
  assert.deepEqual({ ...nav.getFallbackParentRoute({ type: 'CampaignCreateMaps', campaignId: 3 }) }, { type: 'CampaignCreateCampaigns' })
  assert.deepEqual({ ...nav.getFallbackParentRoute({ type: 'RlwCamp' }) }, { type: 'RlwCampaignList' })

  // buildCanonicalStack handles root, LobbyMenu{Ww} (two LobbyMenu frames), and deep chains.
  const wwStack = nav.buildCanonicalStack({ type: 'LobbyMenu', menu: 'Ww' })
  assert.equal(Object.isFrozen(wwStack), true)
  assert.deepEqual(Array.from(wwStack, r => ({ ...r })), [
    { type: 'Lobby' },
    { type: 'LobbyMenu', menu: 'Mcr' },
    { type: 'LobbyMenu', menu: 'Ww' },
  ])
  const watchStack = nav.buildCanonicalStack({ type: 'WatchWar', tab: 'Ongoing' })
  assert.deepEqual(Array.from(watchStack, r => ({ ...r })), [
    { type: 'Lobby' },
    { type: 'LobbyMenu', menu: 'Mcr' },
    { type: 'LobbyMenu', menu: 'Ww' },
    { type: 'WatchWar', tab: 'Ongoing' },
  ])
  assert.deepEqual(Array.from(nav.buildCanonicalStack({ type: 'Lobby' }), r => ({ ...r })), [{ type: 'Lobby' }])
  assert.deepEqual(
    Array.from(nav.buildCanonicalStack({ type: 'RoomInfo', roomType: 'Mmr', roomId: 7 }), r => ({ ...r })),
    [
      { type: 'Lobby' },
      { type: 'LobbyMenu', menu: 'Mcr' },
      { type: 'MpwMyRoomList' },
      { type: 'RoomInfo', roomType: 'Mmr', roomId: 7 },
    ],
  )

  // popOrFallback pops multi-entry stack first, then walks fallback chain via replaceRoute, stopping at root.
  nav.resetStack([{ type: 'Lobby' }, { type: 'RlwCamp' }])
  const pf1 = nav.popOrFallback()
  assert.equal(pf1.moved, true)
  assert.deepEqual({ ...pf1.snapshot.currentRoute }, { type: 'Lobby' })
  assert.equal(pf1.snapshot.mainStack.length, 1)

  const pfRoot = nav.popOrFallback()
  assert.equal(pfRoot.moved, false)
  assert.equal(pfRoot.snapshot, pf1.snapshot)

  nav.resetRoute({ type: 'RlwCamp' })
  const pf2 = nav.popOrFallback()
  assert.equal(pf2.moved, true)
  assert.deepEqual({ ...pf2.snapshot.currentRoute }, { type: 'RlwCampaignList' })
  const pf3 = nav.popOrFallback()
  assert.equal(pf3.moved, true)
  assert.deepEqual({ ...pf3.snapshot.currentRoute }, { type: 'LobbyMenu', menu: 'Spm' })
  const pf4 = nav.popOrFallback()
  assert.equal(pf4.moved, true)
  assert.deepEqual({ ...pf4.snapshot.currentRoute }, { type: 'Lobby' })
  const pf5 = nav.popOrFallback()
  assert.equal(pf5.moved, false)
  assert.equal(pf5.snapshot, pf4.snapshot)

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
    MultiPlayerRooms_Constants: {
      MultiPlayerRoomType: {
        Atr: 0,
        Ccr: 1,
        Mcr: 2,
        Mfr: 3,
        Mmr: 4,
        Mrr: 5,
      },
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
    ['UiBridges_CanvasSurfaceBridge', 'uiBridges/CanvasSurfaceBridge'],
    ['AppSessions_BlockStore', 'appSessions/BlockStore'],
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
    blockStore: internal.AppSessions_BlockStore,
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

  // CreateSettings with valid draftId opens panel across all 5 modes; missing draftId logs warn and falls back safely.
  for (const [mode, panelName, propName] of [
    ['Mcr', 'McrCreateSettingsPanel', 'roomCreator'],
    ['Ccr', 'CcrCreateSettingsPanel', 'roomCreator'],
    ['Mfr', 'MfrCreateSettingsPanel', 'roomCreator'],
    ['Scr', 'ScrCreateSettingsPanel', 'warCreator'],
    ['Srr', 'SrrCreateSettingsPanel', 'warCreator'],
  ]) {
    calls.length = 0
    const creator = { id: `${mode}-creator` }
    const creatorDraftId = drafts.putDraft(creator, { prefix: `${mode.toLowerCase()}-create` })
    nav.resetRoute({ type: 'CreateSettings', mode, draftId: creatorDraftId }, { force: true })
    assert.deepEqual(calls.at(-1), ['open', panelName, { [propName]: creator }])
  }
  assert.equal(warnings.length, 0)

  // Missing draft on CreateSettings{Mfr} falls back to LobbyMenu{Mfr}.
  calls.length = 0
  nav.resetRoute({ type: 'CreateSettings', mode: 'Mfr', draftId: 'missing-mfr-draft' }, { force: true })
  assert.deepEqual({ ...nav.getCurrentRoute() }, { type: 'LobbyMenu', menu: 'Mfr' })
  assert.deepEqual(calls.at(-1), ['open', 'MfrMainMenuPanel', undefined])
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /missing-mfr-draft/)

  // Missing draft on CreateSettings{Mcr} replaces with CreateMapList{Mcr} when stack has no matching parent.
  calls.length = 0
  nav.resetRoute({ type: 'CreateSettings', mode: 'Mcr', draftId: 'missing-mcr-draft' }, { force: true })
  assert.deepEqual({ ...nav.getCurrentRoute() }, { type: 'CreateMapList', mode: 'Mcr' })
  assert.deepEqual(calls.at(-1), ['open', 'McrCreateMapListPanel', {
    mapFilter: null,
    mapSorter: null,
    usePreviousFilter: true,
    usePreviousPageIndex: true,
  }])
  assert.equal(warnings.length, 2)
  assert.match(warnings[1], /missing-mcr-draft/)

  // Missing draft on CreateSettings{Mcr} pops cleanly when CreateMapList{Mcr} is already right beneath it.
  nav.resetStack([
    { type: 'Lobby' },
    { type: 'LobbyMenu', menu: 'Mcr' },
    { type: 'CreateMapList', mode: 'Mcr' },
  ])
  calls.length = 0
  nav.pushRoute({ type: 'CreateSettings', mode: 'Mcr', draftId: 'missing-mcr-pop-draft' })
  assert.deepEqual(Array.from(nav.getMainStack(), r => ({ ...r })), [
    { type: 'Lobby' },
    { type: 'LobbyMenu', menu: 'Mcr' },
    { type: 'CreateMapList', mode: 'Mcr' },
  ])
  assert.deepEqual(calls.at(-1), ['open', 'McrCreateMapListPanel', {
    mapFilter: null,
    mapSorter: null,
    usePreviousFilter: true,
    usePreviousPageIndex: true,
  }])
  assert.equal(warnings.length, 3)
  assert.match(warnings[2], /missing-mcr-pop-draft/)

  // MpwJoinRoomList, CreateMapList, and WatchWar MakeRequest resolve optional drafts or fall back to defaults.
  calls.length = 0
  const roomFilter = { roomId: 12 }
  const joinDraftId = drafts.putDraft(roomFilter, { prefix: 'join' })
  nav.resetRoute({ type: 'MpwJoinRoomList', preferredRoomType: 'Ccr', draftId: joinDraftId }, { force: true })
  assert.deepEqual(calls.at(-1), ['open', 'MpwJoinRoomListPanel', { preferredRoomType: 1, filter: roomFilter }])
  calls.length = 0
  nav.resetRoute({ type: 'MpwJoinRoomList', preferredRoomType: 'Mfr' }, { force: true })
  assert.deepEqual(calls.at(-1), ['open', 'MpwJoinRoomListPanel', { preferredRoomType: 3, filter: null }])

  calls.length = 0
  const mapDraft = { mapFilter: { mapId: 9 }, mapSorter: null, usePreviousFilter: false, usePreviousPageIndex: false }
  const mapDraftId = drafts.putDraft(mapDraft, { prefix: 'map' })
  nav.resetRoute({ type: 'CreateMapList', mode: 'Mcr', draftId: mapDraftId }, { force: true })
  assert.deepEqual(calls.at(-1), ['open', 'McrCreateMapListPanel', mapDraft])

  calls.length = 0
  const warFilter = { warId: 34 }
  const watchDraftId = drafts.putDraft(warFilter, { prefix: 'watch' })
  nav.resetRoute({ type: 'WatchWar', tab: 'MakeRequest', draftId: watchDraftId }, { force: true })
  assert.deepEqual(calls.at(-1), ['open', 'WwMakeRequestWarsPanel', { filter: warFilter }])
  calls.length = 0
  nav.resetRoute({ type: 'WatchWar', tab: 'MakeRequest' }, { force: true })
  assert.deepEqual(calls.at(-1), ['open', 'WwMakeRequestWarsPanel', { filter: null }])

  // Unsubscribe stops further syncs.
  calls.length = 0
  unsub1()
  nav.resetRoute({ type: 'Lobby' }, { force: true })
  assert.deepEqual(calls, [])

  nav.resetForTest()
  activeWar.reset()
  drafts.resetForTest()
})

test('LegacyScenePanelSync maps all 23 MainRoute types (24 branches) to exact GamePanels_Manager calls and supports re-install', () => {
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
  const fullChrome = target => [
    ['closeExcept', ['BroadcastPanel', 'LobbyBackgroundPanel', 'LobbyBottomPanel', 'LobbyTopPanel', 'LobbyTopRightPanel', target]],
    ['open', 'BroadcastPanel', undefined],
    ['open', 'LobbyBackgroundPanel', undefined],
    ['open', 'LobbyBottomPanel', undefined],
    ['open', 'LobbyTopPanel', undefined],
    ['open', 'LobbyTopRightPanel', undefined],
    ['open', target, undefined],
  ]

  const commonChrome = (target, openData) => [
    ['closeExcept', [...lobbyCommon, target]],
    ['open', 'BroadcastPanel', undefined],
    ['open', 'LobbyBackgroundPanel', undefined],
    ['open', 'LobbyTopRightPanel', undefined],
    ['open', target, openData],
  ]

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
      expected: fullChrome('LobbyPanel'),
    },
    { route: { type: 'LobbyMenu', menu: 'Mcr' }, expected: fullChrome('McrMainMenuPanel') },
    { route: { type: 'LobbyMenu', menu: 'Ccr' }, expected: fullChrome('CcrMainMenuPanel') },
    { route: { type: 'LobbyMenu', menu: 'Mfr' }, expected: fullChrome('MfrMainMenuPanel') },
    { route: { type: 'LobbyMenu', menu: 'Mmr' }, expected: fullChrome('MmrMainMenuPanel') },
    { route: { type: 'LobbyMenu', menu: 'Mrr' }, expected: fullChrome('MrrMainMenuPanel') },
    { route: { type: 'LobbyMenu', menu: 'Atr' }, expected: fullChrome('AtrMainMenuPanel') },
    { route: { type: 'LobbyMenu', menu: 'Spm' }, expected: fullChrome('SpmMainMenuPanel') },
    { route: { type: 'LobbyMenu', menu: 'Ww' }, expected: fullChrome('WwMainMenuPanel') },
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
      expected: commonChrome('MpwMyWarListPanel', undefined),
    },
    {
      route: { type: 'MpwJoinRoomList', preferredRoomType: 'Mcr' },
      expected: commonChrome('MpwJoinRoomListPanel', { preferredRoomType: 2, filter: null }),
    },
    {
      route: { type: 'MpwMyRoomList' },
      expected: commonChrome('MpwMyRoomListPanel', undefined),
    },
    {
      route: { type: 'RoomInfo', roomType: 'Mcr', roomId: 101 },
      expected: commonChrome('McrRoomInfoPanel', { roomId: 101 }),
    },
    {
      route: { type: 'RoomInfo', roomType: 'Ccr', roomId: 202 },
      expected: commonChrome('CcrRoomInfoPanel', { roomId: 202 }),
    },
    {
      route: { type: 'RoomInfo', roomType: 'Mfr', roomId: 303 },
      expected: commonChrome('MfrRoomInfoPanel', { roomId: 303 }),
    },
    {
      route: { type: 'RoomInfo', roomType: 'Mmr', roomId: 404 },
      expected: commonChrome('MmrRoomInfoPanel', { roomId: 404 }),
    },
    {
      route: { type: 'RoomInfo', roomType: 'Mrr', roomId: 505 },
      expected: commonChrome('MrrRoomInfoPanel', { roomId: 505 }),
    },
    {
      route: { type: 'RoomInfo', roomType: 'Atr', roomId: 606 },
      expected: commonChrome('AtrRoomInfoPanel', { roomId: 606 }),
    },
    {
      route: { type: 'CreateMapList', mode: 'Mcr' },
      expected: commonChrome('McrCreateMapListPanel', {
        mapFilter: null,
        mapSorter: null,
        usePreviousFilter: true,
        usePreviousPageIndex: true,
      }),
    },
    {
      route: { type: 'CreateMapList', mode: 'Ccr' },
      expected: commonChrome('CcrCreateMapListPanel', {
        mapFilter: null,
        mapSorter: null,
        usePreviousFilter: true,
        usePreviousPageIndex: true,
      }),
    },
    {
      route: { type: 'CreateMapList', mode: 'Scr' },
      expected: commonChrome('ScrCreateMapListPanel', {
        mapFilter: null,
        mapSorter: null,
        usePreviousFilter: true,
        usePreviousPageIndex: true,
      }),
    },
    {
      route: { type: 'CreateMapList', mode: 'Srr' },
      expected: commonChrome('SrrCreateMapListPanel', {
        mapFilter: null,
        mapSorter: null,
        usePreviousFilter: true,
        usePreviousPageIndex: true,
      }),
    },
    {
      route: { type: 'CreateSettings', mode: 'Mcr', draftId: creatorDraftId },
      expected: commonChrome('McrCreateSettingsPanel', { roomCreator: fakeCreator }),
    },
    {
      route: { type: 'CreateSettings', mode: 'Ccr', draftId: creatorDraftId },
      expected: commonChrome('CcrCreateSettingsPanel', { roomCreator: fakeCreator }),
    },
    {
      route: { type: 'CreateSettings', mode: 'Mfr', draftId: creatorDraftId },
      expected: commonChrome('MfrCreateSettingsPanel', { roomCreator: fakeCreator }),
    },
    {
      route: { type: 'CreateSettings', mode: 'Scr', draftId: creatorDraftId },
      expected: commonChrome('ScrCreateSettingsPanel', { warCreator: fakeCreator }),
    },
    {
      route: { type: 'CreateSettings', mode: 'Srr', draftId: creatorDraftId },
      expected: commonChrome('SrrCreateSettingsPanel', { warCreator: fakeCreator }),
    },
    {
      route: { type: 'PreviewMapList', mode: 'Mrr', hasFog: true },
      expected: commonChrome('MrrPreviewMapListPanel', { hasFog: true }),
    },
    {
      route: { type: 'PreviewMapList', mode: 'Mmr', hasFog: false },
      expected: commonChrome('MmrPreviewMapListPanel', { hasFog: false }),
    },
    {
      route: { type: 'PreviewMapList', mode: 'Atr', tourneyId: 77 },
      expected: commonChrome('AtrPreviewMapListPanel', { tourneyId: 77 }),
    },
    {
      route: { type: 'WatchWar', tab: 'Ongoing' },
      expected: commonChrome('WwOngoingWarsPanel', undefined),
    },
    {
      route: { type: 'WatchWar', tab: 'MakeRequest' },
      expected: commonChrome('WwMakeRequestWarsPanel', { filter: null }),
    },
    {
      route: { type: 'WatchWar', tab: 'HandleRequest' },
      expected: commonChrome('WwHandleRequestWarsPanel', undefined),
    },
    {
      route: { type: 'WatchWar', tab: 'DeleteWatcher' },
      expected: commonChrome('WwDeleteWatcherWarsPanel', undefined),
    },
    {
      route: { type: 'RwReplayList', draftId: replayDraftId },
      expected: commonChrome('RwReplayListPanel', replayOpenData),
    },
    {
      route: { type: 'SpmWarList' },
      expected: commonChrome('SpmWarListPanel', undefined),
    },
    {
      route: { type: 'CampaignCreateCampaigns' },
      expected: commonChrome('CampaignCreateCampaignsPanel', undefined),
    },
    {
      route: { type: 'CampaignCreateMaps', campaignId: 42 },
      expected: commonChrome('CampaignCreateMapsPanel', { campaignId: 42 }),
    },
    {
      route: { type: 'RlwCampaignList' },
      expected: commonChrome('RlwCampaignListPanel', undefined),
    },
    {
      route: { type: 'RlwCamp' },
      expected: commonChrome('RlwCampPanel', undefined),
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

test('LegacyScenePanelSync dispatches closeAllPanelsExcept synchronously before subsequent openPanel calls on repeated forced routes', () => {
  const { calls, drafts, activeWar, nav, sync, panelManager } = createIsolatedLegacyScenePanelSync()
  const unsub = sync.install()

  nav.resetRoute({ type: 'CampaignCreateCampaigns' }, { force: true })
  panelManager.openPanel('CustomSubPanelA', undefined)
  nav.resetRoute({ type: 'SpmWarList' }, { force: true })
  panelManager.openPanel('CustomSubPanelB', undefined)

  assert.deepEqual(calls, [
    ['closeExcept', ['BroadcastPanel', 'LobbyBackgroundPanel', 'LobbyTopRightPanel', 'CampaignCreateCampaignsPanel']],
    ['open', 'BroadcastPanel', undefined],
    ['open', 'LobbyBackgroundPanel', undefined],
    ['open', 'LobbyTopRightPanel', undefined],
    ['open', 'CampaignCreateCampaignsPanel', undefined],
    ['open', 'CustomSubPanelA', undefined],
    ['closeExcept', ['BroadcastPanel', 'LobbyBackgroundPanel', 'LobbyTopRightPanel', 'SpmWarListPanel']],
    ['open', 'BroadcastPanel', undefined],
    ['open', 'LobbyBackgroundPanel', undefined],
    ['open', 'LobbyTopRightPanel', undefined],
    ['open', 'SpmWarListPanel', undefined],
    ['open', 'CustomSubPanelB', undefined],
  ])

  unsub()
  nav.resetForTest()
  activeWar.reset()
  drafts.resetForTest()
})

test('LegacyScenePanelSync exempts CommonBlockPanel while BlockStore is active and respects login reset clearing', () => {
  const { calls, drafts, activeWar, blockStore, nav, sync } = createIsolatedLegacyScenePanelSync()
  const unsub = sync.install()

  try {
    // Without an active block, CommonBlockPanel is not exempted.
    nav.resetRoute({ type: 'Lobby' }, { force: true })
    assert.equal(calls[0][0], 'closeExcept')
    assert.equal(calls[0][1].includes('CommonBlockPanel'), false)

    // With an active normal block, normal route transitions preserve CommonBlockPanel.
    calls.length = 0
    const releaseNormal = blockStore.acquireBlock({ title: 'Loading', content: 'Wait' })
    nav.resetRoute({ type: 'SpmWarList' }, { force: true })
    assert.equal(calls[0][0], 'closeExcept')
    assert.equal(calls[0][1].includes('CommonBlockPanel'), true)

    // Login reset clears normal block before notifying LegacyScenePanelSync.
    calls.length = 0
    nav.resetRoute({ type: 'Login' }, { isLoginReset: true, force: true })
    assert.equal(blockStore.hasActiveBlock(), false)
    assert.equal(calls[0][0], 'closeExcept')
    assert.equal(calls[0][1].includes('CommonBlockPanel'), false)
    releaseNormal()

    // Login reset preserves entries marked preserveOnLoginReset: true.
    calls.length = 0
    const releasePreserved = blockStore.acquireBlock({
      title: 'Critical',
      content: 'Hold',
      preserveOnLoginReset: true,
    })
    nav.resetRoute({ type: 'Login' }, { isLoginReset: true, force: true })
    assert.equal(blockStore.hasActiveBlock(), true)
    assert.equal(calls[0][0], 'closeExcept')
    assert.equal(calls[0][1].includes('CommonBlockPanel'), true)
    releasePreserved()
  } finally {
    unsub()
    blockStore.resetForTest()
    nav.resetForTest()
    activeWar.reset()
    drafts.resetForTest()
  }
})

function createIsolatedGameFlow() {
  const backCalls = []
  const bgmCalls = []
  const noop = () => {}

  const internal = {
    AppSessions_ActiveWarStore: { clearActiveWar: noop, setActiveWar: noop, getWarInstance: () => null },
    AppSessions_AppCore: { markEnteredLobby: noop },
    AppSessions_NavigationBackController: {
      requestBack: source => {
        backCalls.push(source)
        return 'consumed'
      },
    },
    MultiPlayerWar_Model_MpwModel: { unloadWar: noop, getWar: () => null },
    ReplayWar_Model_RwModel: { unloadWar: noop, getWar: () => null },
    HalfwayReplayWar_Model_HrwModel: { unloadWar: noop, getWar: () => null },
    SinglePlayerWars_ProviderForUnifiedWar: { unloadWar: noop, getWar: () => null },
    SinglePlayerWars_ProviderForDualWars: { unloadWar: noop, getWar: () => null, getOuterWar: () => null },
    MapEditor_Models_MeModel: { unloadWar: noop, getWar: () => null },
    Sounds_SoundPlayer: { playBgm: code => bgmCalls.push(code) },
    Users_Model: { getSelfSettingsBgmCodeForLobby: () => 42 },
  }

  const modules = [
    ['AuxiliaryTypes_ExternalStore', 'auxiliaryTypes/ExternalStore'],
    ['UiBridges_CanvasSurfaceBridge', 'uiBridges/CanvasSurfaceBridge'],
    ['AppSessions_BlockStore', 'appSessions/BlockStore'],
    ['AppSessions_SessionDraftStore', 'appSessions/SessionDraftStore'],
    ['AppSessions_NavigationStore', 'appSessions/NavigationStore'],
    ['Helpers_GameFlow', 'helpers/GameFlow'],
  ]
  for (const [name, filename] of modules) {
    const compiled = ts.transpileModule(
      readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const ctx = {
      exports: {},
      require(specifier) {
        if (/\/internal(?:\.ts)?$/.test(specifier)) {
          return internal
        }
        return { SpmWarSaveSlotExtraData: { fromJson: v => v } }
      },
    }
    vm.runInNewContext(compiled, ctx)
    internal[name] = ctx.exports
  }

  return {
    backCalls,
    bgmCalls,
    drafts: internal.AppSessions_SessionDraftStore,
    nav: internal.AppSessions_NavigationStore,
    gameFlow: internal.Helpers_GameFlow,
  }
}

test('Helpers_GameFlow Phase 3 APIs enforce push/replace/canonical-reset/leaveRoom/goBack semantics', () => {
  const { backCalls, bgmCalls, drafts, nav, gameFlow } = createIsolatedGameFlow()

  // open* pushes onto mainStack (including Mcr -> Ww).
  gameFlow.gotoLobby()
  gameFlow.openLobbyMenu('Mcr')
  gameFlow.openLobbyMenu('Ww')
  assert.deepEqual(Array.from(nav.getMainStack(), r => ({ ...r })), [
    { type: 'Lobby' },
    { type: 'LobbyMenu', menu: 'Mcr' },
    { type: 'LobbyMenu', menu: 'Ww' },
  ])

  // Switching from LobbyMenu{Ww} to Mrr/Spm resets canonical stack to [Lobby, LobbyMenu{Mrr|Spm}].
  gameFlow.replaceLobbyMenu('Mrr')
  assert.deepEqual(Array.from(nav.getMainStack(), r => ({ ...r })), [
    { type: 'Lobby' },
    { type: 'LobbyMenu', menu: 'Mrr' },
  ])
  gameFlow.replaceLobbyMenu('Mcr')
  gameFlow.openLobbyMenu('Ww')
  gameFlow.replaceLobbyMenu('Spm')
  assert.deepEqual(Array.from(nav.getMainStack(), r => ({ ...r })), [
    { type: 'Lobby' },
    { type: 'LobbyMenu', menu: 'Spm' },
  ])

  // openCreateSettings stores creator drafts across all 5 modes.
  for (const mode of ['Mcr', 'Ccr', 'Mfr', 'Scr', 'Srr']) {
    const creator = { kind: mode }
    gameFlow.openCreateSettings(mode, creator)
    const current = nav.getCurrentRoute()
    assert.equal(current.type, 'CreateSettings')
    assert.equal(current.mode, mode)
    assert.equal(drafts.getDraft(current.draftId), creator)
    nav.popRoute()
  }

  // goto* resets to canonical stack.
  gameFlow.gotoRoomInfo('Mcr', 88)
  assert.deepEqual(Array.from(nav.getMainStack(), r => ({ ...r })), [
    { type: 'Lobby' },
    { type: 'LobbyMenu', menu: 'Mcr' },
    { type: 'MpwMyRoomList' },
    { type: 'RoomInfo', roomType: 'Mcr', roomId: 88 },
  ])
  gameFlow.gotoWatchWar('MakeRequest', { warId: 5 })
  assert.deepEqual(Array.from(nav.getMainStack(), r => ({ ...r })).map(r => r.type), [
    'Lobby',
    'LobbyMenu',
    'LobbyMenu',
    'WatchWar',
  ])
  assert.equal(nav.getMainStack()[1].menu, 'Mcr')
  assert.equal(nav.getMainStack()[2].menu, 'Ww')
  assert.deepEqual(drafts.getDraft(nav.getCurrentRoute().draftId), { warId: 5 })
  gameFlow.gotoRlwCampPanel()
  assert.deepEqual(Array.from(nav.getMainStack(), r => ({ ...r })), [
    { type: 'Lobby' },
    { type: 'LobbyMenu', menu: 'Spm' },
    { type: 'RlwCampaignList' },
    { type: 'RlwCamp' },
  ])
  assert.ok(bgmCalls.includes(42))

  // leaveRoomInfoToMyRoomList pops when MpwMyRoomList is underneath (preserving LobbyMenu{Ccr}).
  nav.resetStack([
    { type: 'Lobby' },
    { type: 'LobbyMenu', menu: 'Ccr' },
    { type: 'MpwMyRoomList' },
    { type: 'RoomInfo', roomType: 'Ccr', roomId: 12 },
  ])
  gameFlow.leaveRoomInfoToMyRoomList()
  assert.deepEqual(Array.from(nav.getMainStack(), r => ({ ...r })), [
    { type: 'Lobby' },
    { type: 'LobbyMenu', menu: 'Ccr' },
    { type: 'MpwMyRoomList' },
  ])

  // leaveRoomInfoToMyRoomList replaces when stack has length 1.
  nav.resetRoute({ type: 'RoomInfo', roomType: 'Mmr', roomId: 9 })
  gameFlow.leaveRoomInfoToMyRoomList()
  assert.deepEqual(Array.from(nav.getMainStack(), r => ({ ...r })), [
    { type: 'MpwMyRoomList' },
  ])

  // goBack delegates to NavigationBackController.requestBack("ui").
  assert.equal(gameFlow.goBack(), 'consumed')
  assert.deepEqual(backCalls, ['ui'])

  nav.resetForTest()
  drafts.resetForTest()
})

test('NavigationStore fails fast on unknown MainRoute types without mutating snapshot', async () => {
  const { nav, drafts } = await loadStores()
  const baseSnapshot = nav.pushRoute({ type: 'Lobby' })
  const invalidRoute = { type: 'UnknownRoute' }

  assert.throws(() => nav.pushRoute(invalidRoute), /NavigationStore: unknown MainRoute type/)
  assert.equal(nav.getSnapshot(), baseSnapshot)
  assert.equal(nav.getSnapshot().revision, baseSnapshot.revision)

  assert.throws(() => nav.replaceRoute(invalidRoute), /NavigationStore: unknown MainRoute type/)
  assert.equal(nav.getSnapshot(), baseSnapshot)
  assert.equal(nav.getSnapshot().revision, baseSnapshot.revision)

  assert.throws(() => nav.resetStack([invalidRoute]), /NavigationStore: unknown MainRoute type/)
  assert.equal(nav.getSnapshot(), baseSnapshot)
  assert.equal(nav.getSnapshot().revision, baseSnapshot.revision)

  assert.throws(() => nav.buildCanonicalStack(invalidRoute), /NavigationStore: unknown MainRoute type/)
  assert.equal(nav.getSnapshot(), baseSnapshot)
  assert.equal(nav.getSnapshot().revision, baseSnapshot.revision)

  nav.resetForTest()
  drafts.resetForTest()
})
