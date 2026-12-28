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
  const inputGate = internal.Helpers_InputGate
  const kbManager = internal.Keyboard_KbManager

  coordinator.resetForTest()
  nav.resetForTest()
  drafts.resetForTest()
  surface.resetForTest()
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
    inputGate.resetForTest()
  }

  return {
    coordinator,
    nav,
    drafts,
    surface,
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
