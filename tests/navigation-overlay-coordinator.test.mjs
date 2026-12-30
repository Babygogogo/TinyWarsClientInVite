import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const internalPath = new URL('../src/internal.ts', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')

async function createEnv() {
  const load = await loadInternalModules()
  const internal = await load(internalPath)
  const coordinator = internal.AppSessions_NavigationOverlayCoordinator
  const nav = internal.AppSessions_NavigationStore
  const drafts = internal.AppSessions_SessionDraftStore
  const surface = internal.UiBridges_CanvasSurfaceBridge
  const blockStore = internal.AppSessions_BlockStore
  const DisplayLayerId = internal.Graphics_Constants.DisplayLayerId
  const inputGate = internal.Helpers_InputGate
  const kbManager = internal.Keyboard_KbManager

  coordinator.resetForTest()
  nav.resetForTest()
  drafts.resetForTest()
  surface.resetForTest()
  blockStore.resetForTest()
  inputGate.resetForTest()

  let keydownHandler = null
  let domListenerCount = 0
  let mapPreviewCloseCount = 0

  coordinator.setRuntimeAdapterForTest({
    closeMapPreview: () => { ++mapPreviewCloseCount },
    addDomKeydownListener: listener => {
      keydownHandler = listener
      ++domListenerCount
      return () => {
        if (keydownHandler === listener) {
          keydownHandler = null
        }
        --domListenerCount
      }
    },
  })

  function dispatchKeydown(overrides = {}) {
    let prevented = false
    let stopped = false
    const event = {
      key: 'Escape',
      isComposing: false,
      defaultPrevented: false,
      target: null,
      preventDefault() { prevented = true },
      stopPropagation() { stopped = true },
      ...overrides,
    }
    keydownHandler?.(event)
    return { prevented, stopped }
  }

  function cleanup() {
    coordinator.resetForTest()
    nav.resetForTest()
    drafts.resetForTest()
    surface.resetForTest()
    blockStore.resetForTest()
    inputGate.resetForTest()
  }

  return {
    coordinator,
    nav,
    drafts,
    surface,
    blockStore,
    DisplayLayerId,
    inputGate,
    kbManager,
    dispatchKeydown,
    getDomListenerCount: () => domListenerCount,
    getMapPreviewCloseCount: () => mapPreviewCloseCount,
    cleanup,
  }
}

test('NavigationOverlayCoordinator.install is idempotent and enforces InputGate yield/restore matrix', async () => {
  const env = await createEnv()
  try {
    const u1 = env.coordinator.install()
    const u2 = env.coordinator.install()
    assert.equal(u1, u2)
    assert.equal(env.getDomListenerCount(), 1)
    assert.equal(env.coordinator.isModalBlockerHeld(), false)
    assert.equal(env.inputGate.getPointerBlockerCount(), 0)
    assert.equal(env.kbManager.isBlocked(), false)

    // Non-blocking overlay does NOT acquire InputGate lock.
    env.nav.pushOverlay({ overlayId: 'non-block', panelId: 'Toast', blocking: false })
    assert.equal(env.coordinator.isModalBlockerHeld(), false)
    assert.equal(env.inputGate.getPointerBlockerCount(), 0)

    // First blocking overlay acquires exactly ONE lock; second blocking overlay keeps count at 1.
    env.nav.pushOverlay({ overlayId: 'b1', panelId: 'Modal1', blocking: true })
    assert.equal(env.coordinator.isModalBlockerHeld(), true)
    assert.equal(env.inputGate.getPointerBlockerCount(), 1)
    assert.equal(env.kbManager.isBlocked(), true)

    env.nav.pushOverlay({ overlayId: 'b2', panelId: 'Modal2', blocking: true })
    assert.equal(env.inputGate.getPointerBlockerCount(), 1)

    // Legacy persistent HUD panel triggers foreground yield ONLY (not modal yield).
    env.surface.setActiveLegacyForegroundPanelIds(['MpwTopPanel'])
    assert.equal(env.coordinator.isModalBlockerHeld(), true)
    assert.equal(env.inputGate.getPointerBlockerCount(), 1)
    assert.equal(env.kbManager.isBlocked(), true)

    // Legacy modal panel triggers yield -> lock released immediately.
    env.surface.setActiveLegacyModalPanelIds(['CommonConfirmPanel'])
    assert.equal(env.coordinator.isModalBlockerHeld(), false)
    assert.equal(env.inputGate.getPointerBlockerCount(), 0)
    assert.equal(env.kbManager.isBlocked(), false)

    // Legacy modal panel closes (persistent HUD stays open) -> lock automatically restored.
    env.surface.setActiveLegacyModalPanelIds([])
    assert.equal(env.coordinator.isModalBlockerHeld(), true)
    assert.equal(env.inputGate.getPointerBlockerCount(), 1)
    assert.equal(env.kbManager.isBlocked(), true)

    // MapPreview active triggers yield -> lock released; closing restores it.
    env.surface.setMapPreviewActive(true)
    assert.equal(env.coordinator.isModalBlockerHeld(), false)
    assert.equal(env.inputGate.getPointerBlockerCount(), 0)

    env.surface.setMapPreviewActive(false)
    assert.equal(env.coordinator.isModalBlockerHeld(), true)
    assert.equal(env.inputGate.getPointerBlockerCount(), 1)

    env.surface.setActiveLegacyForegroundPanelIds([])

    // Uninstall cleans up DOM listener and releases held lock.
    u1()
    u1()
    assert.equal(env.getDomListenerCount(), 0)
    assert.equal(env.coordinator.isModalBlockerHeld(), false)
    assert.equal(env.inputGate.getPointerBlockerCount(), 0)
    assert.equal(env.kbManager.isBlocked(), false)
  } finally {
    env.cleanup()
  }
})

test('NavigationOverlayCoordinator arbitrates Escape across IME, input focus, legacy yield, map preview, and overlay stack', async () => {
  const env = await createEnv()
  const dismissed = []
  try {
    env.coordinator.install()

    // Empty stack -> passthrough.
    assert.deepEqual(env.dispatchKeydown(), { prevented: false, stopped: false })

    // Push dismissible overlay; non-Escape, defaultPrevented, and IME events are ignored.
    env.nav.pushOverlay({
      overlayId: 'm1',
      panelId: 'Modal1',
      onDismiss: r => dismissed.push(['m1', r]),
    })
    assert.deepEqual(env.dispatchKeydown({ key: 'Enter' }), { prevented: false, stopped: false })
    assert.deepEqual(env.dispatchKeydown({ defaultPrevented: true }), { prevented: false, stopped: false })
    assert.deepEqual(env.dispatchKeydown({ isComposing: true }), { prevented: false, stopped: false })
    assert.deepEqual(env.dispatchKeydown({ key: 'Process' }), { prevented: false, stopped: false })
    assert.equal(env.nav.getOverlayStack().length, 1)

    // Escape closes top overlay even when focus is inside an <input>.
    const inputEsc = env.dispatchKeydown({ target: { tagName: 'INPUT' } })
    assert.deepEqual(inputEsc, { prevented: true, stopped: true })
    assert.equal(env.nav.getOverlayStack().length, 0)
    assert.deepEqual(dismissed, [['m1', 'escape']])

    // Blocking non-dismissible overlay swallows Escape and prevents bypassing to lower overlay.
    env.nav.pushOverlay({
      overlayId: 'lower',
      panelId: 'Lower',
      onDismiss: r => dismissed.push(['lower', r]),
    })
    env.nav.pushOverlay({
      overlayId: 'block',
      panelId: 'CommonBlockPanel',
      blocking: true,
      dismissibleByEscape: false,
    })
    assert.deepEqual(env.dispatchKeydown(), { prevented: true, stopped: true })
    assert.deepEqual(Array.from(env.nav.getOverlayStack(), e => e.overlayId), ['lower', 'block'])

    // MapPreview + blocking non-dismissible top overlay swallows Escape without closing MapPreview.
    env.surface.setMapPreviewActive(true)
    assert.deepEqual(env.dispatchKeydown(), { prevented: true, stopped: true })
    assert.equal(env.getMapPreviewCloseCount(), 0)

    // MapPreview + dismissible top overlay closes MapPreview instead of overlay.
    env.nav.closeOverlay('block')
    assert.deepEqual(env.dispatchKeydown(), { prevented: true, stopped: true })
    assert.equal(env.getMapPreviewCloseCount(), 1)
    assert.deepEqual(Array.from(env.nav.getOverlayStack(), e => e.overlayId), ['lower'])

    // Persistent legacy HUD alone does NOT yield Escape; MapPreview still handles Escape.
    env.surface.setActiveLegacyForegroundPanelIds(['MpwTopPanel'])
    assert.deepEqual(env.dispatchKeydown(), { prevented: true, stopped: true })
    assert.equal(env.getMapPreviewCloseCount(), 2)
    assert.deepEqual(Array.from(env.nav.getOverlayStack(), e => e.overlayId), ['lower'])

    // Persistent legacy HUD without MapPreview still allows Escape to close React overlay.
    env.surface.setMapPreviewActive(false)
    assert.deepEqual(env.dispatchKeydown(), { prevented: true, stopped: true })
    assert.equal(env.nav.getOverlayStack().length, 0)
    assert.deepEqual(dismissed, [['m1', 'escape'], ['lower', 'escape']])

    // Legacy modal panel yields Escape completely (does not close MapPreview or overlay).
    env.nav.pushOverlay({
      overlayId: 'lower2',
      panelId: 'Lower2',
      onDismiss: r => dismissed.push(['lower2', r]),
    })
    env.surface.setMapPreviewActive(true)
    env.surface.setActiveLegacyModalPanelIds(['BwUnitActionsPanel'])
    assert.deepEqual(env.dispatchKeydown(), { prevented: false, stopped: false })
    assert.equal(env.getMapPreviewCloseCount(), 2)
    assert.deepEqual(Array.from(env.nav.getOverlayStack(), e => e.overlayId), ['lower2'])

    // Clear yield flags; non-blocking non-dismissible overlay skips down to dismissible lower.
    env.surface.setActiveLegacyForegroundPanelIds([])
    env.surface.setActiveLegacyModalPanelIds([])
    env.surface.setMapPreviewActive(false)
    env.nav.pushOverlay({
      overlayId: 'float',
      panelId: 'NonBlockingFloat',
      blocking: false,
      dismissibleByEscape: false,
    })
    assert.deepEqual(env.dispatchKeydown(), { prevented: true, stopped: true })
    assert.deepEqual(Array.from(env.nav.getOverlayStack(), e => e.overlayId), ['float'])
    assert.deepEqual(dismissed, [['m1', 'escape'], ['lower', 'escape'], ['lower2', 'escape']])

    // Only non-blocking non-dismissible left -> passthrough.
    assert.deepEqual(env.dispatchKeydown(), { prevented: false, stopped: false })

    // Single delegated Escape listener also pops non-root route via NavigationBackController.
    assert.equal(env.getDomListenerCount(), 1)
    env.nav.clearOverlays()
    env.nav.resetStack([{ type: 'Lobby' }, { type: 'LobbyMenu', menu: 'Mcr' }])
    assert.deepEqual(env.dispatchKeydown(), { prevented: true, stopped: true })
    assert.equal(env.nav.getCurrentRoute().type, 'Lobby')
  } finally {
    env.cleanup()
  }
})

test('createOverlayBackedOverride pairs draftId, overlayStack, notifyClosed, manager close, and onOpen rollback', async () => {
  const env = await createEnv()
  try {
    env.coordinator.install()
    const events = []
    let notifyCount = 0
    const context = {
      panelId: 'TestPanel',
      layer: 7,
      notifyClosed: () => {
        ++notifyCount
        events.push(['notifyClosed'])
      },
    }

    const handler = env.coordinator.createOverlayBackedOverride({
      blocking: true,
      dismissibleByEscape: true,
      scope: 'route',
      onOpen: (data, overlayId) => {
        events.push(['onOpen', data, overlayId])
      },
      onClose: reason => {
        events.push(['onClose', reason])
      },
    })

    // 1. Open pushes overlay with source: "override" and stores openData draft.
    const data1 = { step: 1 }
    await handler.open(data1, context)
    assert.equal(env.nav.getOverlayStack().length, 1)
    const entry1 = env.nav.getOverlayStack()[0]
    assert.equal(entry1.panelId, 'TestPanel')
    assert.equal(entry1.source, 'override')
    assert.equal(entry1.layer, 7)
    assert.equal(env.drafts.getDraft(entry1.draftId), data1)

    // 2. Re-open reuses overlayId and GCs previous draft.
    const data2 = { step: 2 }
    await handler.open(data2, context)
    assert.equal(env.nav.getOverlayStack().length, 1)
    const entry2 = env.nav.getOverlayStack()[0]
    assert.equal(entry2.overlayId, entry1.overlayId)
    assert.equal(env.drafts.hasDraft(entry1.draftId), false)
    assert.equal(env.drafts.getDraft(entry2.draftId), data2)

    // 3. Manager close removes overlay, awaits onClose("close"), and does NOT call notifyClosed.
    await handler.close()
    assert.equal(env.nav.getOverlayStack().length, 0)
    assert.equal(env.drafts.hasDraft(entry2.draftId), false)
    assert.equal(notifyCount, 0)
    assert.deepEqual(events.at(-1), ['onClose', 'close'])

    // 4. External close (Escape) calls notifyClosed() + onClose("escape") once; later close() is a no-op.
    events.length = 0
    await handler.open({ step: 3 }, context)
    env.dispatchKeydown()
    assert.equal(env.nav.getOverlayStack().length, 0)
    assert.equal(notifyCount, 1)
    assert.deepEqual(events, [
      ['onOpen', { step: 3 }, env.nav.getSnapshot().revision ? 'overlay-2' : ''],
      ['notifyClosed'],
      ['onClose', 'escape'],
    ])
    await handler.close()
    assert.equal(notifyCount, 1)
    assert.equal(events.length, 3)

    // 5. onOpen throwing (sync & async) rolls back overlay, GCs draft, calls notifyClosed, skips onClose, and rethrows.
    let failMode = 'sync'
    let failNotifyCount = 0
    const failCloseReasons = []
    const failingHandler = env.coordinator.createOverlayBackedOverride({
      onOpen: () => {
        if (failMode === 'sync') {
          throw new Error('sync boom')
        }
        return Promise.reject(new Error('async boom'))
      },
      onClose: reason => failCloseReasons.push(reason),
    })

    await assert.rejects(
      () => failingHandler.open({ bad: 1 }, {
        panelId: 'FailPanel',
        layer: 3,
        notifyClosed: () => { ++failNotifyCount },
      }),
      /sync boom/,
    )
    assert.equal(env.nav.getOverlayStack().length, 0)
    assert.equal(env.drafts.getSize(), 0)
    assert.equal(failNotifyCount, 1)
    assert.deepEqual(failCloseReasons, [])

    failMode = 'async'
    await assert.rejects(
      () => failingHandler.open({ bad: 2 }, {
        panelId: 'FailPanel',
        layer: 3,
        notifyClosed: () => { ++failNotifyCount },
      }),
      /async boom/,
    )
    assert.equal(env.nav.getOverlayStack().length, 0)
    assert.equal(env.drafts.getSize(), 0)
    assert.equal(failNotifyCount, 2)
    assert.deepEqual(failCloseReasons, [])
  } finally {
    env.cleanup()
  }
})

test('NavigationOverlayCoordinator supports React -> Legacy -> React nesting with unified orderSeq and InputGate handoff', async () => {
  const env = await createEnv()
  try {
    env.coordinator.install()

    env.nav.pushOverlay({ overlayId: 'r1', panelId: 'ReactModal1', blocking: true, dismissibleByEscape: true })
    assert.equal(env.coordinator.isModalBlockerHeld(), true)
    assert.equal(env.coordinator.isOverlayYielded('r1'), false)
    assert.equal(env.coordinator.getCrossStackModalState().activeTopTarget.kind, 'reactOverlay')

    const legacySeq = env.surface.allocateModalOrderSeq()
    env.surface.setActiveLegacyPanelState({
      foregroundPanelIds: ['LegacyM'],
      modalPanelIds: ['LegacyM'],
      modalMaxOrderSeq: legacySeq,
    })
    assert.equal(env.coordinator.isModalBlockerHeld(), false)
    assert.equal(env.coordinator.isOverlayYielded('r1'), true)
    assert.equal(env.coordinator.getCrossStackModalState().activeTopTarget.kind, 'legacyModal')

    env.nav.pushOverlay({ overlayId: 'r2', panelId: 'ReactModal2', blocking: true, dismissibleByEscape: true })
    assert.equal(env.coordinator.isModalBlockerHeld(), true)
    assert.equal(env.coordinator.isOverlayYielded('r1'), true)
    assert.equal(env.coordinator.isOverlayYielded('r2'), false)
    const topR2 = env.coordinator.getCrossStackModalState().activeTopTarget
    assert.equal(topR2.kind, 'reactOverlay')
    assert.equal(topR2.overlayId, 'r2')

    // First Escape closes r2 and releases InputGate for Legacy modal.
    assert.deepEqual(env.dispatchKeydown(), { prevented: true, stopped: true })
    assert.deepEqual(Array.from(env.nav.getOverlayStack(), e => e.overlayId), ['r1'])
    assert.equal(env.coordinator.isModalBlockerHeld(), false)

    // Second Escape yields to Legacy without closing r1.
    assert.deepEqual(env.dispatchKeydown(), { prevented: false, stopped: false })
    assert.deepEqual(Array.from(env.nav.getOverlayStack(), e => e.overlayId), ['r1'])

    // Clearing Legacy modal restores r1 visibility and InputGate.
    env.surface.setActiveLegacyPanelState({
      foregroundPanelIds: [],
      modalPanelIds: [],
      modalMaxOrderSeq: 0,
    })
    assert.equal(env.coordinator.isOverlayYielded('r1'), false)
    assert.equal(env.coordinator.isModalBlockerHeld(), true)

    assert.deepEqual(env.dispatchKeydown(), { prevented: true, stopped: true })
    assert.equal(env.nav.getOverlayStack().length, 0)
    assert.equal(env.coordinator.isModalBlockerHeld(), false)
  } finally {
    env.cleanup()
  }
})

test('NavigationOverlayCoordinator arbitrates BlockStore (Priority 0b) and Top CommonErrorPanel (Priority 0a > 0b)', async () => {
  const env = await createEnv()
  try {
    env.coordinator.install()

    // Empty React overlay stack: BlockStore alone holds InputGate while legacyBlockOrderSeq === 0.
    assert.equal(env.coordinator.isModalBlockerHeld(), false)
    assert.equal(env.inputGate.getPointerBlockerCount(), 0)
    assert.equal(env.kbManager.isBlocked(), false)
    const releaseStandaloneBlock = env.blockStore.acquireBlock({ title: 'Loading', content: 'Wait' })
    assert.equal(env.coordinator.isModalBlockerHeld(), true)
    assert.equal(env.inputGate.getPointerBlockerCount(), 1)
    assert.equal(env.kbManager.isBlocked(), true)
    assert.equal(env.coordinator.getCrossStackModalState().activeTopTarget.kind, 'block')

    // Pending legacy overlay alone (legacyBlockOrderSeq still 0) keeps InputGate locked.
    env.surface.setPendingLegacyOverlay(true)
    assert.equal(env.coordinator.isModalBlockerHeld(), true)
    assert.equal(env.inputGate.getPointerBlockerCount(), 1)
    assert.equal(env.kbManager.isBlocked(), true)

    // Mounting legacy CommonBlockPanel (blockOrderSeq > 0) releases InputGate for its inner scroll container.
    const standaloneBlockSeq = env.surface.allocateModalOrderSeq()
    env.surface.setActiveLegacyPanelState({
      foregroundPanelIds: ['CommonBlockPanel'],
      modalPanelIds: [],
      blockOrderSeq: standaloneBlockSeq,
      hasPendingLegacyOverlay: false,
    })
    assert.equal(env.coordinator.isModalBlockerHeld(), false)
    assert.equal(env.inputGate.getPointerBlockerCount(), 0)
    assert.equal(env.kbManager.isBlocked(), false)

    // Clearing legacyBlockOrderSeq while BlockStore remains active re-acquires InputGate.
    env.surface.setActiveLegacyPanelState({
      foregroundPanelIds: [],
      modalPanelIds: [],
      blockOrderSeq: 0,
    })
    assert.equal(env.coordinator.isModalBlockerHeld(), true)
    assert.equal(env.inputGate.getPointerBlockerCount(), 1)
    assert.equal(env.kbManager.isBlocked(), true)

    releaseStandaloneBlock()
    assert.equal(env.coordinator.isModalBlockerHeld(), false)
    assert.equal(env.inputGate.getPointerBlockerCount(), 0)
    assert.equal(env.kbManager.isBlocked(), false)

    env.nav.pushOverlay({ overlayId: 'r1', panelId: 'ReactModal1', blocking: true, dismissibleByEscape: true })
    assert.equal(env.coordinator.isModalBlockerHeld(), true)

    // Active Block with legacyBlockOrderSeq === 0 holds InputGate, claims activeTopTarget, and swallows Escape.
    const releaseBlock = env.blockStore.acquireBlock({ title: 'Loading', content: 'Wait' })
    assert.equal(env.coordinator.isModalBlockerHeld(), true)
    assert.equal(env.coordinator.getCrossStackModalState().activeTopTarget.kind, 'block')
    assert.deepEqual(env.dispatchKeydown(), { prevented: true, stopped: true })
    assert.deepEqual(Array.from(env.nav.getOverlayStack(), e => e.overlayId), ['r1'])

    // With legacyBlockOrderSeq > 0 (mounted legacy block panel), InputGate releases and normal React overlays yield even if pushed after the block.
    const blockSeq = env.surface.allocateModalOrderSeq()
    env.surface.setActiveLegacyPanelState({
      foregroundPanelIds: ['CommonBlockPanel'],
      modalPanelIds: [],
      blockOrderSeq: blockSeq,
    })
    assert.equal(env.coordinator.isModalBlockerHeld(), false)
    env.nav.pushOverlay({ overlayId: 'afterBlock', panelId: 'NormalModal', blocking: true, dismissibleByEscape: true })
    assert.equal(env.coordinator.isOverlayYielded('afterBlock'), true)

    // Pitfall #1: non-error overlay with default layer 0 (Top) must NOT bypass Block.
    env.nav.pushOverlay({
      overlayId: 'notError',
      panelId: 'NotError',
      layer: env.DisplayLayerId.Top,
      blocking: true,
      dismissibleByEscape: true,
    })
    assert.equal(env.coordinator.getCrossStackModalState().activeTopTarget.kind, 'block')
    assert.equal(env.coordinator.isModalBlockerHeld(), false)
    assert.equal(env.coordinator.isOverlayYielded('notError'), true)

    // Legacy CommonErrorPanel (Top) supersedes Block, releases InputGate, yields Escape.
    const legacyErrSeq = env.surface.allocateModalOrderSeq()
    env.surface.setActiveLegacyPanelState({
      foregroundPanelIds: ['CommonBlockPanel', 'CommonErrorPanel'],
      modalPanelIds: ['CommonErrorPanel'],
      blockOrderSeq: blockSeq,
      topErrorOrderSeq: legacyErrSeq,
    })
    assert.equal(env.coordinator.getCrossStackModalState().activeTopTarget.kind, 'topErrorLegacy')
    assert.equal(env.coordinator.isModalBlockerHeld(), false)
    assert.equal(env.coordinator.isOverlayYielded('afterBlock'), true)
    assert.deepEqual(env.dispatchKeydown(), { prevented: false, stopped: false })

    // React override CommonErrorPanel with higher orderSeq supersedes both Legacy error and Block, holding InputGate.
    env.nav.pushOverlay({
      overlayId: 'reactErr',
      panelId: 'CommonErrorPanel',
      source: 'override',
      layer: env.DisplayLayerId.Top,
      blocking: true,
      dismissibleByEscape: true,
    })
    const stateWithReactErr = env.coordinator.getCrossStackModalState()
    assert.equal(stateWithReactErr.activeTopTarget.kind, 'topErrorReact')
    assert.equal(stateWithReactErr.activeTopTarget.overlayId, 'reactErr')
    assert.equal(env.coordinator.isModalBlockerHeld(), true)
    assert.equal(env.coordinator.isOverlayYielded('reactErr'), false)

    // Legacy error opened later with an even higher orderSeq wins back over React error.
    const newerLegacyErrSeq = env.surface.allocateModalOrderSeq()
    env.surface.setActiveLegacyPanelState({
      foregroundPanelIds: ['CommonBlockPanel', 'CommonErrorPanel'],
      modalPanelIds: ['CommonErrorPanel'],
      blockOrderSeq: blockSeq,
      topErrorOrderSeq: newerLegacyErrSeq,
    })
    assert.equal(env.coordinator.getCrossStackModalState().activeTopTarget.kind, 'topErrorLegacy')
    assert.equal(env.coordinator.isModalBlockerHeld(), false)
    assert.equal(env.coordinator.isOverlayYielded('reactErr'), true)

    // Clear Legacy error -> React error wins again; Escape closes it and falls back to Block.
    env.surface.setActiveLegacyPanelState({
      foregroundPanelIds: ['CommonBlockPanel'],
      modalPanelIds: [],
      blockOrderSeq: blockSeq,
      topErrorOrderSeq: 0,
    })
    assert.equal(env.coordinator.getCrossStackModalState().activeTopTarget.kind, 'topErrorReact')
    assert.equal(env.coordinator.isModalBlockerHeld(), true)
    assert.deepEqual(env.dispatchKeydown(), { prevented: true, stopped: true })
    assert.equal(env.coordinator.getCrossStackModalState().activeTopTarget.kind, 'block')
    assert.equal(env.coordinator.isModalBlockerHeld(), false)

    // Releasing Block restores InputGate for remaining blocking React overlays.
    env.surface.setActiveLegacyPanelState({
      foregroundPanelIds: [],
      modalPanelIds: [],
      blockOrderSeq: 0,
      topErrorOrderSeq: 0,
    })
    releaseBlock()
    assert.equal(env.coordinator.isModalBlockerHeld(), true)
    assert.equal(env.coordinator.getCrossStackModalState().activeTopTarget.kind, 'reactOverlay')
  } finally {
    env.cleanup()
  }
})

test('createOverlayBackedOverride brings reopened overlay to front above Legacy modal and newer overlays', async () => {
  const env = await createEnv()
  try {
    env.coordinator.install()
    const context = {
      panelId: 'ReusableOverride',
      layer: env.DisplayLayerId.Hud1,
      notifyClosed: () => {},
    }
    const handler = env.coordinator.createOverlayBackedOverride({
      blocking: true,
      dismissibleByEscape: true,
    })

    await handler.open({ round: 1 }, context)
    const o1 = env.nav.getOverlayStack()[0]
    const initialSeq = o1.orderSeq

    // Push another overlay and open a Legacy modal on top of o1.
    env.nav.pushOverlay({ overlayId: 'other', panelId: 'OtherPanel', blocking: true, dismissibleByEscape: true })
    const legacySeq = env.surface.allocateModalOrderSeq()
    env.surface.setActiveLegacyPanelState({
      foregroundPanelIds: ['LegacyModal'],
      modalPanelIds: ['LegacyModal'],
      modalMaxOrderSeq: legacySeq,
    })
    assert.equal(env.coordinator.isOverlayYielded(o1.overlayId), true)
    assert.equal(env.coordinator.isModalBlockerHeld(), false)

    // Re-open o1 -> bringToFront bumps orderSeq above LegacyModal and moves o1 to end of overlayStack.
    await handler.open({ round: 2 }, context)
    const stackAfter = env.nav.getOverlayStack()
    assert.deepEqual(Array.from(stackAfter, e => e.overlayId), ['other', o1.overlayId])
    const reopened = stackAfter[1]
    assert.ok(reopened.orderSeq > initialSeq)
    assert.ok(reopened.orderSeq > legacySeq)
    assert.equal(env.coordinator.isOverlayYielded(o1.overlayId), false)
    assert.equal(env.coordinator.isModalBlockerHeld(), true)

    // Escape closes o1 directly.
    assert.deepEqual(env.dispatchKeydown(), { prevented: true, stopped: true })
    assert.deepEqual(Array.from(env.nav.getOverlayStack(), e => e.overlayId), ['other'])
  } finally {
    env.cleanup()
  }
})

test('NavigationOverlayCoordinator uses document bubble phase for 3-layer Escape yielding with KbManager', async () => {
  const docCalls = []
  const winCalls = []
  const docListeners = new Map()
  const winListeners = new Map()

  const addEntry = (map, calls, type, fn, options) => {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture)
    calls.push({ op: 'add', type, fn, capture })
    const list = map.get(type) ?? []
    list.push({ fn, capture })
    map.set(type, list)
  }
  const removeEntry = (map, calls, type, fn, options) => {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture)
    calls.push({ op: 'remove', type, fn, capture })
    const list = map.get(type)
    if (!list) return
    const idx = list.findIndex(item => item.fn === fn && item.capture === capture)
    if (idx >= 0) list.splice(idx, 1)
  }

  const mockDoc = {
    activeElement: null,
    createElement(tag) {
      if (!['video', 'source'].includes(tag)) throw new Error(`Unexpected DOM initialization: ${tag}`)
      return { setAttribute() {}, appendChild() {}, addEventListener() {} }
    },
    addEventListener(type, fn, options) { addEntry(docListeners, docCalls, type, fn, options) },
    removeEventListener(type, fn, options) { removeEntry(docListeners, docCalls, type, fn, options) },
  }
  const mockWin = {
    URL,
    Number,
    addEventListener(type, fn, options) { addEntry(winListeners, winCalls, type, fn, options) },
    removeEventListener(type, fn, options) { removeEntry(winListeners, winCalls, type, fn, options) },
  }

  const load = await loadInternalModules({ document: mockDoc, window: mockWin })
  const internal = await load(internalPath)
  const coordinator = internal.AppSessions_NavigationOverlayCoordinator
  const nav = internal.AppSessions_NavigationStore
  const drafts = internal.AppSessions_SessionDraftStore
  const surface = internal.UiBridges_CanvasSurfaceBridge
  const blockStore = internal.AppSessions_BlockStore
  const inputGate = internal.Helpers_InputGate
  const kbManager = internal.Keyboard_KbManager
  const KeyCode = internal.Keyboard_KbTypes.KeyCode

  coordinator.resetForTest()
  kbManager.resetForTest()
  nav.resetForTest()
  drafts.resetForTest()
  surface.resetForTest()
  blockStore.resetForTest()
  inputGate.resetForTest()

  const kbEvents = []
  function dispatchThreeLayerEscape({ innerHandler = null, overrides = {} } = {}) {
    let defaultPrevented = false
    let propagationStopped = false
    const event = {
      key: 'Escape',
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      metaKey: false,
      isComposing: false,
      repeat: false,
      target: null,
      get defaultPrevented() { return defaultPrevented },
      preventDefault() { defaultPrevented = true },
      stopPropagation() { propagationStopped = true },
      ...overrides,
    }

    // Layer 1: React root (#tw-modal-root / #tw-ui-root) bubble
    innerHandler?.(event)
    if (propagationStopped) {
      return { defaultPrevented, propagationStopped }
    }

    // Layer 2: document bubble (NavigationOverlayCoordinator)
    for (const entry of (docListeners.get('keydown') ?? []).slice()) {
      if (!entry.capture) {
        entry.fn(event)
        if (propagationStopped) {
          return { defaultPrevented, propagationStopped }
        }
      }
    }

    // Layer 3: window bubble (KbManager)
    for (const entry of (winListeners.get('keydown') ?? []).slice()) {
      if (!entry.capture) {
        entry.fn(event)
        if (propagationStopped) {
          return { defaultPrevented, propagationStopped }
        }
      }
    }

    return { defaultPrevented, propagationStopped }
  }

  try {
    kbManager.init()
    kbManager.addListener(data => { kbEvents.push(data) }, null)
    const uninstall = coordinator.install()

    assert.equal(docCalls.length, 1)
    assert.equal(docCalls[0].op, 'add')
    assert.equal(docCalls[0].type, 'keydown')
    assert.equal(docCalls[0].capture, false)
    assert.equal((winListeners.get('keydown') ?? []).filter(e => !e.capture).length, 1)

    nav.pushOverlay({ overlayId: 'outer', panelId: 'OuterModal', dismissibleByEscape: true })

    // 1. Inner React widget calls stopPropagation(): outer overlay stays open and KbManager does not fire.
    const rStop = dispatchThreeLayerEscape({
      innerHandler: event => { event.stopPropagation() },
    })
    assert.deepEqual(rStop, { defaultPrevented: false, propagationStopped: true })
    assert.equal(nav.getOverlayStack().length, 1)
    assert.equal(kbEvents.length, 0)

    // 2. Inner React widget calls preventDefault(): outer overlay stays open and KbManager does not fire.
    const rPrevent = dispatchThreeLayerEscape({
      innerHandler: event => { event.preventDefault() },
    })
    assert.deepEqual(rPrevent, { defaultPrevented: true, propagationStopped: false })
    assert.equal(nav.getOverlayStack().length, 1)
    assert.equal(kbEvents.length, 0)

    // 3. Unhandled Escape bubbles to document, closes outer overlay, stops propagation before KbManager.
    const rClose = dispatchThreeLayerEscape()
    assert.deepEqual(rClose, { defaultPrevented: true, propagationStopped: true })
    assert.equal(nav.getOverlayStack().length, 0)
    assert.equal(kbEvents.length, 0)

    // 4. With no overlay active, Escape bubbles past document to window (KbManager).
    const rPass = dispatchThreeLayerEscape()
    assert.deepEqual(rPass, { defaultPrevented: false, propagationStopped: false })
    assert.equal(kbEvents.length, 1)
    assert.equal(kbEvents[0].newKeys.has(KeyCode.Escape), true)

    // Uninstall removes document bubble listener idempotently.
    uninstall()
    uninstall()
    assert.equal((docListeners.get('keydown') ?? []).length, 0)
    const removeCalls = docCalls.filter(c => c.op === 'remove')
    assert.equal(removeCalls.length, 1)
    assert.equal(removeCalls[0].type, 'keydown')
    assert.equal(removeCalls[0].capture, false)
  } finally {
    coordinator.resetForTest()
    kbManager.resetForTest()
    nav.resetForTest()
    drafts.resetForTest()
    surface.resetForTest()
    blockStore.resetForTest()
    inputGate.resetForTest()
  }
})
