import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'
import { loadLegacyInternalModules } from './helpers/load-modules.mjs'

const internalLegacyPath = new URL('../src/internalLegacy.ts', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function flushMicrotasks(count = 6) {
  for (let i = 0; i < count; i++) {
    await Promise.resolve()
  }
}

function createIsolatedHarness() {
  const stageCalls = []
  const logs = []
  const createdPanels = []
  const layers = new Map()

  function getLayer(layerId) {
    if (!layers.has(layerId)) {
      const children = new Set()
      layers.set(layerId, {
        children,
        addUiChild(child) {
          children.add(child)
          stageCalls.push(['add', layerId, child.id])
        },
        removeUiChild(child) {
          children.delete(child)
          stageCalls.push(['remove', layerId, child.id])
        },
      })
    }
    return layers.get(layerId)
  }

  let nextPanelInstanceId = 0

  function createFakePanelClass(options = {}) {
    return class FakeLegacyPanel {
      constructor() {
        this.id = ++nextPanelInstanceId
        this.panelConfig = null
        this.openData = undefined
        this.openCount = 0
        this.applyCount = 0
        this.closeCount = 0
        this.events = []
        createdPanels.push(this)
      }

      setPanelConfig(config) {
        this.panelConfig = config
      }

      setOpenData(data) {
        this.openData = data
        this.events.push(['setOpenData', data])
      }

      async open() {
        this.openCount++
        this.events.push(['open'])
        if (options.onOpen) {
          await options.onOpen(this)
        }
      }

      async applyOpenData() {
        this.applyCount++
        this.events.push(['applyOpenData', this.openData])
      }

      async close() {
        this.closeCount++
        this.events.push(['close'])
        if (options.onClose) {
          await options.onClose(this)
        }
      }
    }
  }

  const internal = {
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
      getExisted(value, code) {
        if (value == null) {
          throw new Error(`Expected value (code ${code})`)
        }
        return value
      },
      newError(message, code) {
        const err = new Error(message)
        err.code = code
        return err
      },
    },
    Stages_StageManager: {
      getLayer,
    },
    ResManager: {
      getSkin: skinName => ({ skinName }),
    },
    Ui_Utils_UiSkinHelpers: {
      loadSkin() {},
    },
    Logger: {
      warn: msg => logs.push(msg),
    },
    Graphics_Constants: {
      DisplayLayerId: {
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
      },
    },
  }

  const files = [
    ['AuxiliaryTypes_ExternalStore', 'auxiliaryTypes/ExternalStore'],
    ['UiBridges_CanvasSurfaceBridge', 'uiBridges/CanvasSurfaceBridge'],
    ['AppSessions_BlockStore', 'appSessions/BlockStore'],
    ['UiBridges_PanelOverrideRegistry', 'uiBridges/PanelOverrideRegistry'],
    ['GamePanels_Manager', 'gamePanels/Manager'],
  ]
  for (const [name, filename] of files) {
    const compiled = ts.transpileModule(
      readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), 'utf8'),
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

  return {
    registry: internal.UiBridges_PanelOverrideRegistry,
    manager: internal.GamePanels_Manager,
    surfaceBridge: internal.UiBridges_CanvasSurfaceBridge,
    stageCalls,
    logs,
    createdPanels,
    getLayer,
    createFakePanelClass,
  }
}

test('PanelOverrideRegistry enforces duplicate rejection, token-guarded unregister, safe dispatch, and resetForTest preserves listeners', () => {
  const { registry } = createIsolatedHarness()
  const events = []

  const unsub1 = registry.subscribeChange(event => {
    events.push(['l1', event.type, event.panelId ?? null])
    if (event.type === 'registered' && event.panelId === 'PanelA') {
      // Unsubscribing self and adding a new listener during dispatch must not break iteration.
      unsub1()
      registry.subscribeChange(inner => {
        events.push(['l2', inner.type, inner.panelId ?? null])
      })
    }
  })

  const h1 = { open: () => {}, close: () => {} }
  const h2 = { open: () => {}, close: () => {} }

  assert.equal(registry.hasOverride('PanelA'), false)
  assert.equal(registry.getOverride('PanelA'), null)
  assert.deepEqual(Array.from(registry.getRegisteredPanelIds()), [])

  const unregister1 = registry.registerOverride('PanelA', h1)
  assert.equal(registry.hasOverride('PanelA'), true)
  assert.equal(registry.getOverride('PanelA'), h1)
  assert.deepEqual(Array.from(registry.getRegisteredPanelIds()), ['PanelA'])

  // Duplicate registration throws explicitly.
  assert.throws(
    () => registry.registerOverride('PanelA', h2),
    /duplicate override for panelId: PanelA/,
  )
  assert.equal(registry.getOverride('PanelA'), h1)

  // Unregister via token is idempotent.
  unregister1()
  unregister1()
  assert.equal(registry.hasOverride('PanelA'), false)
  assert.equal(registry.getOverride('PanelA'), null)
  assert.equal(registry.unregisterOverride('PanelA'), false)

  // Stale token must NOT delete a newer handler registered for the same panelId.
  const unregister2 = registry.registerOverride('PanelA', h2)
  unregister1()
  assert.equal(registry.getOverride('PanelA'), h2)

  // unregisterOverride returns true when removing an active entry.
  assert.equal(registry.unregisterOverride('PanelA'), true)
  unregister2()
  assert.equal(registry.hasOverride('PanelA'), false)

  // resetForTest clears overrides and emits reset without removing listeners.
  registry.registerOverride('PanelB', h1)
  registry.resetForTest()
  assert.deepEqual(Array.from(registry.getRegisteredPanelIds()), [])
  registry.registerOverride('PanelC', h2)
  assert.equal(registry.hasOverride('PanelC'), true)

  // Verify l1 unsubscribed after first PanelA register, while l2 kept receiving reset + subsequent events.
  assert.deepEqual(events[0], ['l1', 'registered', 'PanelA'])
  assert.equal(events.filter(e => e[0] === 'l1').length, 1)
  assert.ok(events.some(e => e[0] === 'l2' && e[1] === 'reset'))
  assert.ok(events.some(e => e[0] === 'l2' && e[1] === 'registered' && e[2] === 'PanelC'))
})

test('PanelOverrideRegistry exposes sorted frozen snapshot, keeps subscribeChange consistent, handles safe dispatch, and avoids empty reset bumps', () => {
  const { registry } = createIsolatedHarness()
  const h1 = { open: () => {}, close: () => {} }
  const h2 = { open: () => {}, close: () => {} }
  const h3 = { open: () => {}, close: () => {} }

  const toPlain = value => JSON.parse(JSON.stringify(value))
  const initial = registry.getSnapshot()
  assert.equal(Object.isFrozen(initial), true)
  assert.equal(Object.isFrozen(initial.registeredPanelIds), true)
  assert.deepEqual(toPlain(initial), {
    registeredPanelIds: [],
    registeredRouteTypes: [],
    disabledSlices: [],
    revision: 0,
  })

  const snapEvents = []
  const changeEvents = []

  const unsubSelf = registry.subscribe(snap => {
    snapEvents.push(['self', snap.revision, [...snap.registeredPanelIds]])
    if (snap.revision === 1) {
      // Self-unsubscribing and adding a new listener during dispatch must be safe.
      unsubSelf()
      unsubSelf()
      registry.subscribe(inner => {
        snapEvents.push(['inner', inner.revision, [...inner.registeredPanelIds]])
      })
    }
  })
  const unsubChange = registry.subscribeChange(event => {
    const snap = registry.getSnapshot()
    changeEvents.push([event.type, event.panelId ?? null, snap.revision, [...snap.registeredPanelIds]])
  })

  // Out-of-order registrations produce lexicographically sorted frozen snapshots.
  const unregZ = registry.registerOverride('PanelZ', h1)
  const unregA1 = registry.registerOverride('PanelA', h2)
  registry.registerOverride('PanelM', h3)

  const sortedSnap = registry.getSnapshot()
  assert.equal(Object.isFrozen(sortedSnap), true)
  assert.equal(Object.isFrozen(sortedSnap.registeredPanelIds), true)
  assert.deepEqual(toPlain(sortedSnap), {
    registeredPanelIds: ['PanelA', 'PanelM', 'PanelZ'],
    registeredRouteTypes: [],
    disabledSlices: [],
    revision: 3,
  })

  // Duplicate registration throws with zero snapshot bump or notification.
  const snapCountBeforeDup = snapEvents.length
  const changeCountBeforeDup = changeEvents.length
  assert.throws(
    () => registry.registerOverride('PanelA', h3),
    /duplicate override for panelId: PanelA/,
  )
  assert.equal(Object.is(registry.getSnapshot(), sortedSnap), true)
  assert.equal(snapEvents.length, snapCountBeforeDup)
  assert.equal(changeEvents.length, changeCountBeforeDup)

  // Missing unregisterOverride produces zero notifications or bump.
  assert.equal(registry.unregisterOverride('MissingPanel'), false)
  assert.equal(Object.is(registry.getSnapshot(), sortedSnap), true)
  assert.equal(snapEvents.length, snapCountBeforeDup)

  // Token unregister updates snapshot; repeated token call is a no-op.
  unregA1()
  unregA1()
  assert.deepEqual(toPlain(registry.getSnapshot()), {
    registeredPanelIds: ['PanelM', 'PanelZ'],
    registeredRouteTypes: [],
    disabledSlices: [],
    revision: 4,
  })

  // Stale token must NOT unregister a newer registration or bump snapshot.
  const unregA2 = registry.registerOverride('PanelA', h1)
  const snapAfterReadd = registry.getSnapshot()
  assert.deepEqual(toPlain(snapAfterReadd), {
    registeredPanelIds: ['PanelA', 'PanelM', 'PanelZ'],
    registeredRouteTypes: [],
    disabledSlices: [],
    revision: 5,
  })
  const snapCountBeforeStale = snapEvents.length
  unregA1()
  assert.equal(Object.is(registry.getSnapshot(), snapAfterReadd), true)
  assert.equal(snapEvents.length, snapCountBeforeStale)

  // unregisterOverride updates snapshot and removes PanelM.
  assert.equal(registry.unregisterOverride('PanelM'), true)
  assert.deepEqual(toPlain(registry.getSnapshot()), {
    registeredPanelIds: ['PanelA', 'PanelZ'],
    registeredRouteTypes: [],
    disabledSlices: [],
    revision: 6,
  })

  // Non-empty resetForTest empties snapshot, bumps revision, notifies snapshot listeners, and preserves them.
  registry.resetForTest()
  const afterResetNonEmpty = registry.getSnapshot()
  assert.equal(Object.isFrozen(afterResetNonEmpty), true)
  assert.equal(Object.isFrozen(afterResetNonEmpty.registeredPanelIds), true)
  assert.equal(Object.isFrozen(afterResetNonEmpty.registeredRouteTypes), true)
  assert.equal(Object.isFrozen(afterResetNonEmpty.disabledSlices), true)
  assert.deepEqual(toPlain(afterResetNonEmpty), {
    registeredPanelIds: [],
    registeredRouteTypes: [],
    disabledSlices: [],
    revision: 7,
  })

  // Empty resetForTest does NOT bump revision or notify snapshot listeners, but still emits reset change event.
  const snapCountBeforeEmptyReset = snapEvents.length
  const changeCountBeforeEmptyReset = changeEvents.length
  registry.resetForTest()
  assert.equal(Object.is(registry.getSnapshot(), afterResetNonEmpty), true)
  assert.equal(snapEvents.length, snapCountBeforeEmptyReset)
  assert.equal(changeEvents.length, changeCountBeforeEmptyReset + 1)
  assert.deepEqual(changeEvents.at(-1), ['reset', null, 7, []])

  // Snapshot listener added before resetForTest continues receiving updates afterward.
  const unregAfterReset = registry.registerOverride('PanelB', h2)
  assert.deepEqual(toPlain(registry.getSnapshot()), {
    registeredPanelIds: ['PanelB'],
    registeredRouteTypes: [],
    disabledSlices: [],
    revision: 8,
  })
  assert.deepEqual(snapEvents.at(-1), ['inner', 8, ['PanelB']])

  // Clean up remaining tokens and verify subscribeChange saw updated snapshots at every step.
  unregZ()
  unregA2()
  unregAfterReset()
  unsubChange()

  assert.deepEqual(snapEvents[0], ['self', 1, ['PanelZ']])
  assert.equal(snapEvents.filter(e => e[0] === 'self').length, 1)
  assert.deepEqual(changeEvents, [
    ['registered', 'PanelZ', 1, ['PanelZ']],
    ['registered', 'PanelA', 2, ['PanelA', 'PanelZ']],
    ['registered', 'PanelM', 3, ['PanelA', 'PanelM', 'PanelZ']],
    ['unregistered', 'PanelA', 4, ['PanelM', 'PanelZ']],
    ['registered', 'PanelA', 5, ['PanelA', 'PanelM', 'PanelZ']],
    ['unregistered', 'PanelM', 6, ['PanelA', 'PanelZ']],
    ['reset', null, 7, []],
    ['reset', null, 7, []],
    ['registered', 'PanelB', 8, ['PanelB']],
    ['unregistered', 'PanelB', 9, []],
  ])
})

test('GamePanels_Manager supports legacy open/reopen/cache/close lifecycle alongside override lifecycle', async () => {
  const { registry, manager, stageCalls, createdPanels, createFakePanelClass } = createIsolatedHarness()

  const legacyCfg = {
    panelId: 'LegacyPanel',
    cls: createFakePanelClass(),
    skinName: 'LegacyPanel.exml',
    layer: 5,
    needCache: true,
  }

  const p1 = await manager.openPanel(legacyCfg, { step: 1 })
  assert.ok(p1 != null)
  assert.equal(manager.checkIsPanelOpen(legacyCfg), true)
  assert.equal(manager.getRunningPanel(legacyCfg), p1)
  assert.equal(p1.openCount, 1)
  assert.equal(p1.applyCount, 1)

  const p2 = await manager.openPanel(legacyCfg, { step: 2 })
  assert.equal(p2, p1)
  assert.equal(p1.openCount, 1)
  assert.equal(p1.applyCount, 2)

  await manager.closePanel(legacyCfg)
  assert.equal(manager.checkIsPanelOpen(legacyCfg), false)
  assert.equal(manager.getRunningPanel(legacyCfg), null)
  assert.equal(p1.closeCount, 1)

  // Reopen uses cached instance.
  const p3 = await manager.openPanel(legacyCfg, { step: 3 })
  assert.equal(p3, p1)
  assert.equal(createdPanels.length, 1)
  assert.equal(p1.openCount, 2)
  assert.equal(p1.applyCount, 3)

  await manager.closePanel(legacyCfg)

  // Override lifecycle.
  const overrideEvents = []
  let activeNotifyClosed = null
  const overrideCfg = {
    panelId: 'OverridePanel',
    cls: createFakePanelClass(),
    skinName: 'OverridePanel.exml',
    layer: 7,
  }

  const unregister = registry.registerOverride('OverridePanel', {
    open(data, ctx) {
      overrideEvents.push(['open', data, ctx.panelId, ctx.layer])
      activeNotifyClosed = ctx.notifyClosed
      // Must already be marked open during handler.open.
      assert.equal(manager.checkIsPanelOpen(overrideCfg), true)
      assert.equal(manager.getRunningPanel(overrideCfg), null)
    },
    close() {
      overrideEvents.push(['close'])
      // Re-entrant notifyClosed during close must be harmless.
      activeNotifyClosed?.()
    },
  })

  const stageCountBefore = stageCalls.length
  const openRes = await manager.openPanel(overrideCfg, { msg: 'hello' })
  assert.equal(openRes, null)
  assert.equal(manager.checkIsPanelOpen(overrideCfg), true)
  assert.equal(manager.getRunningPanel(overrideCfg), null)
  assert.equal(stageCalls.length, stageCountBefore)

  // Re-opening same override handler calls open again without closing.
  const firstNotify = activeNotifyClosed
  await manager.openPanel(overrideCfg, { msg: 'updated' })
  assert.deepEqual(overrideEvents, [
    ['open', { msg: 'hello' }, 'OverridePanel', 7],
    ['open', { msg: 'updated' }, 'OverridePanel', 7],
  ])

  await manager.closePanel(overrideCfg)
  assert.equal(manager.checkIsPanelOpen(overrideCfg), false)
  assert.deepEqual(overrideEvents.at(-1), ['close'])
  assert.equal(createdPanels.length, 1)

  // Calling notifyClosed synchronously inside open leaves checkIsPanelOpen === false.
  unregister()
  registry.registerOverride('OverridePanel', {
    open(_data, ctx) {
      ctx.notifyClosed()
      assert.equal(manager.checkIsPanelOpen(overrideCfg), false)
    },
    close() {
      overrideEvents.push(['unexpected-close'])
    },
  })
  await manager.openPanel(overrideCfg, { msg: 'sync-close' })
  assert.equal(manager.checkIsPanelOpen(overrideCfg), false)
  await manager.closePanel(overrideCfg)
  assert.equal(overrideEvents.some(e => e[0] === 'unexpected-close'), false)
  // Stale notifyClosed from earlier round is a no-op.
  firstNotify()
})

test('GamePanels_Manager ignores stale notifyClosed callbacks after reopen with new token', async () => {
  const { registry, manager, createFakePanelClass } = createIsolatedHarness()
  const notifyCallbacks = []
  let closeCount = 0

  const cfg = {
    panelId: 'TokenPanel',
    cls: createFakePanelClass(),
    skinName: 'TokenPanel.exml',
    layer: 3,
  }

  registry.registerOverride('TokenPanel', {
    open(_data, ctx) {
      notifyCallbacks.push(ctx.notifyClosed)
    },
    close() {
      closeCount++
    },
  })

  await manager.openPanel(cfg, { round: 1 })
  await manager.closePanel(cfg)
  assert.equal(closeCount, 1)
  assert.equal(manager.checkIsPanelOpen(cfg), false)

  await manager.openPanel(cfg, { round: 2 })
  assert.equal(manager.checkIsPanelOpen(cfg), true)
  assert.equal(notifyCallbacks.length, 2)

  // Stale round-1 callback must NOT close round-2.
  notifyCallbacks[0]()
  assert.equal(manager.checkIsPanelOpen(cfg), true)

  // Current round-2 callback DOES close round-2.
  notifyCallbacks[1]()
  assert.equal(manager.checkIsPanelOpen(cfg), false)
})

test('GamePanels_Manager auto-closes on live register/unregister/reset and mid-flight async open switches', async () => {
  const { registry, manager, stageCalls, createdPanels, createFakePanelClass } = createIsolatedHarness()

  // 1. Legacy open -> registerOverride auto-closes legacy panel -> next openPanel opens override.
  const cfg = {
    panelId: 'SwitchPanel',
    cls: createFakePanelClass(),
    skinName: 'SwitchPanel.exml',
    layer: 4,
  }

  const legacyPanel = await manager.openPanel(cfg, { mode: 'legacy' })
  assert.equal(manager.checkIsPanelOpen(cfg), true)

  const h1Events = []
  const unregisterH1 = registry.registerOverride('SwitchPanel', {
    open: data => { h1Events.push(['open', data]) },
    close: () => { h1Events.push(['close']) },
  })
  await flushMicrotasks()

  assert.equal(legacyPanel.closeCount, 1)
  assert.equal(manager.checkIsPanelOpen(cfg), false)
  assert.ok(stageCalls.some(c => c[0] === 'remove' && c[2] === legacyPanel.id))

  await manager.openPanel(cfg, { mode: 'h1' })
  assert.equal(manager.checkIsPanelOpen(cfg), true)
  assert.equal(manager.getRunningPanel(cfg), null)
  assert.deepEqual(h1Events, [['open', { mode: 'h1' }]])

  // 2. Override h1 open -> unregister auto-closes via h1.close -> register h2 -> openPanel opens h2.
  unregisterH1()
  await flushMicrotasks()
  assert.deepEqual(h1Events, [['open', { mode: 'h1' }], ['close']])
  assert.equal(manager.checkIsPanelOpen(cfg), false)

  const h2Events = []
  const unregisterH2 = registry.registerOverride('SwitchPanel', {
    open: data => { h2Events.push(['open', data]) },
    close: () => { h2Events.push(['close']) },
  })
  await manager.openPanel(cfg, { mode: 'h2' })
  assert.deepEqual(h2Events, [['open', { mode: 'h2' }]])

  // 3. Direct replacement between h2 and h3 while queued/running cleanly closes h2 before opening h3.
  unregisterH2()
  const h3Events = []
  registry.registerOverride('SwitchPanel', {
    open: data => { h3Events.push(['open', data]) },
    close: () => { h3Events.push(['close']) },
  })
  await manager.openPanel(cfg, { mode: 'h3' })
  assert.deepEqual(h2Events, [['open', { mode: 'h2' }], ['close']])
  assert.deepEqual(h3Events, [['open', { mode: 'h3' }]])

  // 4. resetForTest auto-closes open override panels while keeping open legacy panels intact,
  // and leaves Manager subscribed for subsequent overrides.
  const otherLegacyCfg = {
    panelId: 'StayLegacyPanel',
    cls: createFakePanelClass(),
    skinName: 'StayLegacyPanel.exml',
    layer: 4,
  }
  const stayLegacy = await manager.openPanel(otherLegacyCfg, { stay: true })
  registry.resetForTest()
  await flushMicrotasks()

  assert.equal(manager.checkIsPanelOpen(cfg), false)
  assert.deepEqual(h3Events, [['open', { mode: 'h3' }], ['close']])
  assert.equal(manager.checkIsPanelOpen(otherLegacyCfg), true)
  assert.equal(stayLegacy.closeCount, 0)

  // Manager is still subscribed after resetForTest.
  registry.registerOverride('StayLegacyPanel', {
    open: () => {},
    close: () => {},
  })
  await flushMicrotasks()
  assert.equal(stayLegacy.closeCount, 1)
  assert.equal(manager.checkIsPanelOpen(otherLegacyCfg), false)

  // 5. Mid-flight async open interrupted by registerOverride auto-closes after open resolves.
  const gate = createDeferred()
  const asyncLegacyCfg = {
    panelId: 'MidFlightPanel',
    cls: createFakePanelClass({ onOpen: () => gate.promise }),
    skinName: 'MidFlightPanel.exml',
    layer: 2,
  }
  const openPromise = manager.openPanel(asyncLegacyCfg, { inflight: true })
  await flushMicrotasks()
  const inflightPanel = createdPanels.at(-1)
  assert.equal(inflightPanel.closeCount, 0)

  registry.registerOverride('MidFlightPanel', {
    open: () => {},
    close: () => {},
  })
  gate.resolve()
  await openPromise
  await flushMicrotasks()
  assert.equal(inflightPanel.closeCount, 1)
  assert.equal(manager.checkIsPanelOpen(asyncLegacyCfg), false)
})

test('GamePanels_Manager enforces isExclusive and closeAllPanelsExcept across both channels', async () => {
  const { registry, manager, createFakePanelClass } = createIsolatedHarness()
  const events = []

  const legacySameLayer = {
    panelId: 'LegacySame',
    cls: createFakePanelClass({
      onClose: () => events.push(['close', 'LegacySame']),
    }),
    skinName: 'LegacySame.exml',
    layer: 10,
  }
  const overrideSameLayer = {
    panelId: 'OverrideSame',
    cls: createFakePanelClass(),
    skinName: 'OverrideSame.exml',
    layer: 10,
  }
  const overrideOtherLayer = {
    panelId: 'OverrideOther',
    cls: createFakePanelClass(),
    skinName: 'OverrideOther.exml',
    layer: 20,
  }
  const exclusiveOverride = {
    panelId: 'ExclusiveOverride',
    cls: createFakePanelClass(),
    skinName: 'ExclusiveOverride.exml',
    layer: 10,
    isExclusive: true,
  }
  const exclusiveLegacy = {
    panelId: 'ExclusiveLegacy',
    cls: createFakePanelClass({
      onClose: () => events.push(['close', 'ExclusiveLegacy']),
    }),
    skinName: 'ExclusiveLegacy.exml',
    layer: 10,
    isExclusive: true,
  }

  registry.registerOverride('OverrideSame', {
    open: () => events.push(['open', 'OverrideSame']),
    close: () => events.push(['close', 'OverrideSame']),
  })
  registry.registerOverride('OverrideOther', {
    open: () => events.push(['open', 'OverrideOther']),
    close: () => events.push(['close', 'OverrideOther']),
  })
  registry.registerOverride('ExclusiveOverride', {
    open: () => events.push(['open', 'ExclusiveOverride']),
    close: () => events.push(['close', 'ExclusiveOverride']),
  })

  await manager.openPanel(legacySameLayer, undefined)
  await manager.openPanel(overrideSameLayer, undefined)
  await manager.openPanel(overrideOtherLayer, undefined)

  // Opening isExclusive override closes legacy & override in layer 10, leaves layer 20 open.
  await manager.openPanel(exclusiveOverride, undefined)
  await flushMicrotasks()
  assert.equal(manager.checkIsPanelOpen(legacySameLayer), false)
  assert.equal(manager.checkIsPanelOpen(overrideSameLayer), false)
  assert.equal(manager.checkIsPanelOpen(exclusiveOverride), true)
  assert.equal(manager.checkIsPanelOpen(overrideOtherLayer), true)

  // Opening isExclusive legacy closes override in layer 10, leaves layer 20 open.
  await manager.openPanel(exclusiveLegacy, undefined)
  await flushMicrotasks()
  assert.equal(manager.checkIsPanelOpen(exclusiveOverride), false)
  assert.equal(manager.checkIsPanelOpen(exclusiveLegacy), true)
  assert.equal(manager.checkIsPanelOpen(overrideOtherLayer), true)

  // Reopen overrideSameLayer, then closeAllPanelsExcept([overrideOtherLayer]).
  await manager.openPanel(overrideSameLayer, undefined)
  await manager.closeAllPanelsExcept([overrideOtherLayer])
  assert.equal(manager.checkIsPanelOpen(exclusiveLegacy), false)
  assert.equal(manager.checkIsPanelOpen(overrideSameLayer), false)
  assert.equal(manager.checkIsPanelOpen(overrideOtherLayer), true)
})

test('GamePanels_Manager rolls back state and keeps queue healthy when override open throws or rejects', async () => {
  const { registry, manager, createFakePanelClass } = createIsolatedHarness()
  const cfg = {
    panelId: 'FailingPanel',
    cls: createFakePanelClass(),
    skinName: 'FailingPanel.exml',
    layer: 1,
  }

  let attempt = 0
  registry.registerOverride('FailingPanel', {
    open(data) {
      attempt++
      if (attempt === 1) {
        throw new Error('sync open failure')
      }
      if (attempt === 2) {
        return Promise.reject(new Error('async open failure'))
      }
      assert.deepEqual(data, { ok: true })
    },
    close() {},
  })

  await assert.rejects(
    () => manager.openPanel(cfg, { ok: false }),
    /sync open failure/,
  )
  assert.equal(manager.checkIsPanelOpen(cfg), false)

  await assert.rejects(
    () => manager.openPanel(cfg, { ok: false }),
    /async open failure/,
  )
  assert.equal(manager.checkIsPanelOpen(cfg), false)

  // Queue must remain unblocked for subsequent opens.
  await manager.openPanel(cfg, { ok: true })
  assert.equal(manager.checkIsPanelOpen(cfg), true)
})

test('src/internalLegacy.ts exports UiBridges_PanelOverrideRegistry and GamePanels_Dict injects panelId for every entry', async () => {
  const load = await loadLegacyInternalModules({
    window: {
      URL,
      Number,
      GAME_VERSION: 'Dor',
    },
  })
  const internal = await load(internalLegacyPath)

  assert.ok(internal.UiBridges_PanelOverrideRegistry)
  const dict = internal.GamePanels_Dict.getDict()
  const keys = Object.keys(dict)
  assert.ok(keys.length > 300, `Expected >300 panels in dict, got ${keys.length}`)

  for (const key of keys) {
    assert.equal(dict[key].panelId, key, `Expected panelId to match dict key for ${key}`)
  }

  const registry = internal.UiBridges_PanelOverrideRegistry
  registry.resetForTest()
  const unregister = internal.GamePanels_Dict.registerPanelOverride('CommonAlertPanel', {
    open() {},
    close() {},
  })
  assert.equal(registry.hasOverride('CommonAlertPanel'), true)
  unregister()
  assert.equal(registry.hasOverride('CommonAlertPanel'), false)
})

test('no src file outside src/gamePanels/Manager.ts references getRunningPanel', () => {
  const srcRoot = fileURLToPath(new URL('../src', import.meta.url))
  const allowedFile = path.normalize(path.join(srcRoot, 'gamePanels', 'Manager.ts'))
  const offenders = []

  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(fullPath)
      } else if (entry.isFile() && entry.name.endsWith('.ts')) {
        if (path.normalize(fullPath) === allowedFile) {
          continue
        }
        const source = readFileSync(fullPath, 'utf8')
        if (source.includes('getRunningPanel')) {
          offenders.push(path.relative(srcRoot, fullPath))
        }
      }
    }
  }

  walk(srcRoot)
  assert.deepEqual(offenders, [])
})

test('WeEventNameListPanel dispatches WeSelectEvent and WeMainPanel handles it without getRunningPanel', async () => {
  const listeners = []
  const dispatched = []
  let closeCalled = false

  class MockUiPanel {
    _setUiListenerArray() {}
    _setNotifyListenerArray(arr) {
      for (const item of arr) {
        listeners.push({ ...item, thisObj: this })
      }
    }
    _setIsTouchMaskEnabled() {}
    _setIsCloseOnTouchedMask() {}
    _enableKeyEscapeToClosePanel() {}
    _enableDefaultOpenAndCloseAnimation() {}
    async _onClosed() {}
  }

  class MockUiListItemRenderer {
    constructor(openData) {
      this._openData = openData
    }
    getOpenData() {
      return this._openData
    }
    _setUiListenerArray() {}
    _setNotifyListenerArray() {}
  }

  const noopProxy = new Proxy({}, { get: () => () => {} })
  const internal = {
    WarEvents_Actions_Utils_Common: noopProxy,
    WarEvents_Conditions_Utils_Common: noopProxy,
    WarEvents_Events_Utils: noopProxy,
    WarEvents_FullDatas_Utils: noopProxy,
    Graphics_Constants: {},
    WarEvents_ConditionNodes_Utils: noopProxy,
    Helpers_Collection: noopProxy,
    WarEvents_Constants: {},
    Notifications_Dispatcher: {
      dispatch(type, payload) {
        dispatched.push({ type, payload })
        for (const l of listeners) {
          if (l.type === type) {
            return l.callback.call(l.thisObj, payload)
          }
        }
      },
    },
    GamePanels_Dict: { getDict: () => ({}) },
    Helpers_Misc: noopProxy,
    Lang_Utils: noopProxy,
    GamePanels_Manager: {
      openPanel() {},
      closePanel() {},
      checkIsPanelOpen: () => false,
      getRunningPanel() {
        throw new Error('getRunningPanel must not be called by WeEventNameListPanel or WeMainPanel')
      },
    },
    Helpers_Text: noopProxy,
    FloatText: noopProxy,
    Lang_Constants: {},
    Lang_TextType: { TextType: {} },
    Ui_Components_UiListItemRenderer: { UiListItemRenderer: MockUiListItemRenderer },
    Ui_Components_UiPanel: { UiPanel: MockUiPanel },
  }

  function loadPanelModule(relPath) {
    const source = readFileSync(new URL(`../src/${relPath}.ts`, import.meta.url), 'utf8')
    const compiled = ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS },
    }).outputText
    const ctx = {
      exports: {},
      require(specifier) {
        assert.match(specifier, /\/internal(?:Legacy)?(?:\.ts)?$/)
        return internal
      },
    }
    vm.runInNewContext(compiled, ctx)
    return ctx.exports
  }

  const weMainMod = loadPanelModule('warEvent/view/WeMainPanel')
  const weMain = new weMainMod.Panel()
  weMain._btnDeleteRedundancy = {}
  weMain._btnAddEvent = {}
  weMain._btnDeleteEvent = {}
  weMain._btnEventList = {}
  weMain._btnShowDetail = {}
  weMain._btnShowBrief = {}
  weMain._btnHelp = {}
  weMain._btnClose = {}
  weMain._imgMask = {}
  weMain._group = {}
  weMain._listWarEventId = { setItemRendererClass() {} }
  weMain._listWarEventDetail = { setItemRendererClass() {} }
  const selectedCalls = []
  weMain.setAndReviseSelectedEventId = async (eventId, needScroll) => {
    selectedCalls.push({ eventId, needScroll })
  }
  weMain.updateOnLoadedSkin()

  const listMod = loadPanelModule('warEvent/view/WeEventNameListPanel')
  const listPanel = new listMod.Panel()
  listPanel._btnClose = {}
  listPanel._btnDeleteAll = {}
  listPanel._btnDeleteRedundancy = {}
  listPanel._imgMask = {}
  listPanel._group = {}
  let RendererClass = null
  listPanel._listEvent = {
    setItemRendererClass(cls) {
      RendererClass = cls
    },
  }
  listPanel.updateOnLoadedSkin()
  assert.ok(RendererClass)

  const renderer = new RendererClass({
    eventId: 42,
    panel: {
      closePanel() {
        closeCalled = true
      },
    },
  })
  renderer._onTouchedBtnSelect()

  assert.deepEqual(
    JSON.parse(JSON.stringify(dispatched)),
    [{ type: 'WeSelectEvent', payload: { eventId: 42, needScroll: true } }],
  )
  assert.deepEqual(
    JSON.parse(JSON.stringify(selectedCalls)),
    [{ eventId: 42, needScroll: true }],
  )
  assert.equal(closeCalled, true)
})

test('PanelOverrideRegistry integrates end-to-end with NavigationOverlayCoordinator.createOverlayBackedOverride', async () => {
  const logs = []
  let blockerCount = 0
  let keydownHandler = null
  const internal = {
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
      getExisted(value, code) {
        if (value == null) throw new Error(`Expected value (code ${code})`)
        return value
      },
      newError(message, code) {
        const err = new Error(message)
        err.code = code
        return err
      },
    },
    Stages_StageManager: {
      getLayer: () => ({ addUiChild() {}, removeUiChild() {} }),
    },
    ResManager: {
      getSkin: skinName => ({ skinName }),
    },
    Ui_Utils_UiSkinHelpers: {
      loadSkin() {},
    },
    Logger: {
      warn: (...args) => logs.push(args.join(' ')),
    },
    Graphics_Constants: {
      DisplayLayerId: {
        Top: 0, FloatText: 1, Notify1: 2, Notify0: 3,
        Hud3: 4, Hud2: 5, Hud1: 6, Hud0: 7, Scene: 8, Bottom: 9,
      },
    },
    Helpers_InputGate: {
      pushModalBlocker() {
        ++blockerCount
        let released = false
        return () => {
          if (released) return
          released = true
          --blockerCount
        }
      },
    },
    UiBridges_MapPreviewBridge: {
      close() {},
    },
    UiBridges_AppUiBridge: {
      showToast() {},
    },
    Lang_TextType: {
      TextType: { A0194: 194 },
    },
    Lang_Utils: {
      getText: () => 'Press back again to exit',
    },
    Sounds_Constants: {
      ShortSfxCode: { ButtonCancel01: 100008 },
    },
    Sounds_SoundPlayer: {
      playShortSfx() {},
    },
  }

  const files = [
    ['AuxiliaryTypes_ExternalStore', 'auxiliaryTypes/ExternalStore'],
    ['UiBridges_CanvasSurfaceBridge', 'uiBridges/CanvasSurfaceBridge'],
    ['AppSessions_BlockStore', 'appSessions/BlockStore'],
    ['UiBridges_PanelOverrideRegistry', 'uiBridges/PanelOverrideRegistry'],
    ['AppSessions_SessionDraftStore', 'appSessions/SessionDraftStore'],
    ['AppSessions_NavigationStore', 'appSessions/NavigationStore'],
    ['AppSessions_NavigationBackController', 'appSessions/NavigationBackController'],
    ['AppSessions_NavigationOverlayCoordinator', 'appSessions/NavigationOverlayCoordinator'],
    ['GamePanels_Manager', 'gamePanels/Manager'],
  ]
  for (const [name, filename] of files) {
    const compiled = ts.transpileModule(
      readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), 'utf8'),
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

  const registry = internal.UiBridges_PanelOverrideRegistry
  const manager = internal.GamePanels_Manager
  const surfaceBridge = internal.UiBridges_CanvasSurfaceBridge
  const drafts = internal.AppSessions_SessionDraftStore
  const nav = internal.AppSessions_NavigationStore
  const coordinator = internal.AppSessions_NavigationOverlayCoordinator

  coordinator.setRuntimeAdapterForTest({
    addDomKeydownListener(listener) {
      keydownHandler = listener
      return () => {
        if (keydownHandler === listener) keydownHandler = null
      }
    },
  })
  const uninstall = coordinator.install()

  try {
    const cfg = {
      panelId: 'OverlayBackedPanel',
      cls: class DummyPanel {},
      skinName: 'OverlayBackedPanel.exml',
      layer: 7,
    }
    const events = []
    let failOpen = false

    registry.registerOverride('OverlayBackedPanel', coordinator.createOverlayBackedOverride({
      blocking: true,
      dismissibleByEscape: true,
      scope: 'route',
      onOpen: (data, overlayId) => {
        events.push(['open', data, overlayId])
        if (failOpen) {
          throw new Error('override open failed')
        }
      },
      onClose: reason => {
        events.push(['close', reason])
      },
    }))

    // 1. Open pushes overlay with draft and reports no legacy foreground panel.
    const data1 = { step: 1 }
    await manager.openPanel(cfg, data1)
    assert.equal(manager.checkIsPanelOpen(cfg), true)
    assert.equal(nav.getOverlayStack().length, 1)
    const entry1 = nav.getOverlayStack()[0]
    assert.equal(entry1.source, 'override')
    assert.equal(entry1.panelId, 'OverlayBackedPanel')
    assert.equal(entry1.layer, 7)
    assert.ok(entry1.orderSeq > 0)
    assert.equal(drafts.getDraft(entry1.draftId), data1)
    assert.equal(surfaceBridge.getSnapshot().activeLegacyForegroundPanelIds.length, 0)
    assert.equal(blockerCount, 1)

    // 2. Re-open reuses overlayId, bumps orderSeq via bringToFront, and GCs previous draft.
    const data2 = { step: 2 }
    await manager.openPanel(cfg, data2)
    assert.equal(nav.getOverlayStack().length, 1)
    const entry2 = nav.getOverlayStack()[0]
    assert.equal(entry2.overlayId, entry1.overlayId)
    assert.ok(entry2.orderSeq > entry1.orderSeq)
    assert.equal(drafts.hasDraft(entry1.draftId), false)
    assert.equal(drafts.getDraft(entry2.draftId), data2)

    // 3. External Escape close calls notifyClosed(), GCs draft, releases blocker.
    keydownHandler?.({
      key: 'Escape',
      isComposing: false,
      defaultPrevented: false,
      preventDefault() {},
      stopPropagation() {},
    })
    assert.equal(nav.getOverlayStack().length, 0)
    assert.equal(manager.checkIsPanelOpen(cfg), false)
    assert.equal(drafts.hasDraft(entry2.draftId), false)
    assert.equal(blockerCount, 0)
    assert.deepEqual(events.at(-1), ['close', 'escape'])

    // 4. Route transition also cleans up route-scoped override and calls notifyClosed().
    const data3 = { step: 3 }
    await manager.openPanel(cfg, data3)
    const entry3 = nav.getOverlayStack()[0]
    assert.equal(manager.checkIsPanelOpen(cfg), true)
    nav.pushRoute({ type: 'Lobby' })
    assert.equal(nav.getOverlayStack().length, 0)
    assert.equal(manager.checkIsPanelOpen(cfg), false)
    assert.equal(drafts.hasDraft(entry3.draftId), false)
    assert.deepEqual(events.at(-1), ['close', 'routeChanged'])

    // 5. Manager close removes overlay and GCs draft.
    const data4 = { step: 4 }
    await manager.openPanel(cfg, data4)
    const entry4 = nav.getOverlayStack()[0]
    await manager.closePanel(cfg)
    assert.equal(nav.getOverlayStack().length, 0)
    assert.equal(manager.checkIsPanelOpen(cfg), false)
    assert.equal(drafts.hasDraft(entry4.draftId), false)
    assert.deepEqual(events.at(-1), ['close', 'close'])

    // 6. onOpen throw rolls back overlay, GCs draft, marks closed, and keeps manager queue healthy.
    failOpen = true
    await assert.rejects(() => manager.openPanel(cfg, { step: 5 }), /override open failed/)
    assert.equal(nav.getOverlayStack().length, 0)
    assert.equal(manager.checkIsPanelOpen(cfg), false)
    assert.equal(drafts.getSize(), 0)
    assert.equal(blockerCount, 0)

    failOpen = false
    await manager.openPanel(cfg, { step: 6 })
    assert.equal(manager.checkIsPanelOpen(cfg), true)
    assert.equal(nav.getOverlayStack().length, 1)
    await manager.closePanel(cfg)
  } finally {
    uninstall()
    coordinator.resetForTest()
    nav.resetForTest()
    drafts.resetForTest()
    registry.resetForTest()
    surfaceBridge.resetForTest()
    internal.AppSessions_BlockStore.resetForTest()
  }
})

test('PanelOverrideRegistry disabledSlices transparently hides sliceId/panelId/wildcard overrides, hot-restores without re-registering, and closes running override in GamePanels_Manager', async () => {
  const { registry, manager, createFakePanelClass } = createIsolatedHarness()
  const changeEvents = []
  const unsub = registry.subscribeChange(event => changeEvents.push([event.type, event.panelId ?? null]))

  const settingsHandler = { open: async () => {}, close: async () => {} }
  const lobbyHandler = { open: async () => {}, close: async () => {} }
  const settingsCfg = {
    panelId: 'SettingsPanel',
    cls: createFakePanelClass(),
    skinName: 'SettingsPanel.exml',
    layer: 5,
    needCache: false,
  }

  try {
    const unregSettings = registry.registerOverride('SettingsPanel', settingsHandler, { sliceId: 'settings' })
    registry.registerOverride('LobbyPanel', lobbyHandler, { sliceId: 'lobby' })
    assert.deepEqual(Array.from(registry.getRegisteredPanelIds()).sort(), ['LobbyPanel', 'SettingsPanel'])

    // Open overridden panel first.
    await manager.openPanel(settingsCfg, {})
    assert.equal(manager.checkIsPanelOpen(settingsCfg), true)

    // No-op empty setDisabledSlices returns false.
    assert.equal(registry.setDisabledSlices([]), false)

    // Disabling "settings" hides SettingsPanel transparently, emits unregistered, and closes running override.
    changeEvents.length = 0
    assert.equal(registry.setDisabledSlices(['  settings  ', 'settings', '']), true)
    await flushMicrotasks()
    assert.deepEqual(Array.from(registry.getDisabledSlices()), ['settings'])
    assert.equal(registry.isSliceDisabled('settings'), true)
    assert.equal(registry.isSliceDisabled('lobby'), false)
    assert.equal(registry.isPanelOverrideDisabled('SettingsPanel'), true)
    assert.equal(registry.isPanelOverrideDisabled('LobbyPanel'), false)
    assert.equal(registry.hasOverride('SettingsPanel'), false)
    assert.equal(registry.getOverride('SettingsPanel'), null)
    assert.deepEqual(Array.from(registry.getRegisteredPanelIds()), ['LobbyPanel'])
    assert.deepEqual(Array.from(registry.getSnapshot().disabledSlices), ['settings'])
    assert.deepEqual(changeEvents, [['unregistered', 'SettingsPanel']])
    assert.equal(manager.checkIsPanelOpen(settingsCfg), false)

    // Duplicate registration still rejects even while hidden.
    assert.throws(
      () => registry.registerOverride('SettingsPanel', settingsHandler, { sliceId: 'settings' }),
      /duplicate override for panelId: SettingsPanel/,
    )

    // Equivalent list is a no-op.
    assert.equal(registry.setDisabledSlices(['settings']), false)

    // Disabling by panelId hides LobbyPanel.
    changeEvents.length = 0
    assert.equal(registry.setDisabledSlices(['LobbyPanel', 'settings']), true)
    assert.equal(registry.hasOverride('LobbyPanel'), false)
    assert.deepEqual(Array.from(registry.getRegisteredPanelIds()), [])
    assert.deepEqual(changeEvents, [['unregistered', 'LobbyPanel']])

    // Wildcard "*" disables everything including newly registered entries.
    changeEvents.length = 0
    assert.equal(registry.setDisabledSlices(['*']), true)
    assert.equal(registry.isSliceDisabled('anything'), true)
    assert.equal(registry.isPanelOverrideDisabled('UnknownPanel'), true)
    assert.equal(changeEvents.length, 0)
    const unregExtra = registry.registerOverride('ExtraPanel', lobbyHandler, { sliceId: 'extra' })
    assert.equal(registry.hasOverride('ExtraPanel'), false)
    assert.equal(changeEvents.length, 0)

    // Clearing disabled slices hot-restores all retained entries without re-registering.
    changeEvents.length = 0
    assert.equal(registry.setDisabledSlices([]), true)
    assert.deepEqual(Array.from(registry.getRegisteredPanelIds()).sort(), ['ExtraPanel', 'LobbyPanel', 'SettingsPanel'])
    assert.equal(registry.getOverride('SettingsPanel'), settingsHandler)
    assert.deepEqual(changeEvents, [
      ['registered', 'ExtraPanel'],
      ['registered', 'LobbyPanel'],
      ['registered', 'SettingsPanel'],
    ])

    // Unregistering while disabled deletes entry silently.
    assert.equal(registry.setDisabledSlices(['settings']), true)
    changeEvents.length = 0
    unregSettings()
    assert.equal(changeEvents.length, 0)
    assert.equal(registry.setDisabledSlices([]), true)
    assert.deepEqual(Array.from(registry.getRegisteredPanelIds()).sort(), ['ExtraPanel', 'LobbyPanel'])

    unregExtra()
    registry.setDisabledSlices(['settings'])
    const revBeforeReset = registry.getSnapshot().revision
    registry.resetForTest()
    assert.deepEqual(Array.from(registry.getDisabledSlices()), [])
    assert.equal(registry.getSnapshot().revision, revBeforeReset + 1)
  } finally {
    unsub()
    registry.resetForTest()
  }
})

test('PanelOverrideRegistry manages React route ownership, conflict checks, matcher error isolation, disabledSlices hot-toggle, and resetForTest', () => {
  const { registry, logs } = createIsolatedHarness()
  const snapEvents = []
  const changeEvents = []
  const unsubSnap = registry.subscribe(snap => snapEvents.push(snap))
  const unsubChange = registry.subscribeChange(event => changeEvents.push(event))

  try {
    // Illegal "Boot" route registration throws even if forced past TS.
    assert.throws(
      () => registry.registerReactRoute('Boot'),
      /Boot/,
    )
    assert.equal(registry.isRouteOwnedByReact({ type: 'Boot' }), false)
    assert.equal(registry.getMatchedReactRouteSliceId({ type: 'Boot' }), null)
    assert.equal(snapEvents.length, 0)
    assert.equal(changeEvents.length, 0)

    // Whole-route registrations produce frozen, sorted registeredRouteTypes with zero panel change events.
    const unregLobby = registry.registerReactRoute('Lobby', { sliceId: 'lobby' })
    const unregLogin = registry.registerReactRoute('Login', { sliceId: '   ' })
    assert.equal(registry.isRouteOwnedByReact({ type: 'Lobby' }), true)
    assert.equal(registry.isRouteOwnedByReact({ type: 'Login' }), true)
    assert.equal(registry.isRouteOwnedByReact({ type: 'MpwMyWarList' }), false)
    assert.equal(registry.getMatchedReactRouteSliceId({ type: 'Lobby' }), 'lobby')
    // Blank sliceId normalizes to null so routeType is used.
    assert.equal(registry.getMatchedReactRouteSliceId({ type: 'Login' }), 'Login')
    assert.equal(registry.getMatchedReactRouteSliceId({ type: 'MpwMyWarList' }), null)

    const snapAfterWhole = registry.getSnapshot()
    assert.equal(Object.isFrozen(snapAfterWhole.registeredRouteTypes), true)
    assert.deepEqual(Array.from(snapAfterWhole.registeredRouteTypes), ['Lobby', 'Login'])
    assert.equal(changeEvents.length, 0)

    // Duplicate whole-route and mixing whole-route with matcher fail fast.
    assert.throws(
      () => registry.registerReactRoute('Lobby'),
      /duplicate route registration for routeType: Lobby/,
    )
    assert.throws(
      () => registry.registerReactRoute('Lobby', { match: () => true }),
      /duplicate route registration for routeType: Lobby/,
    )

    // Multi-variant matcher registration: ordered evaluation, deduplicated registeredRouteTypes.
    const unregMenuThrowing = registry.registerReactRoute('LobbyMenu', {
      sliceId: 'lobby-menu-boom',
      match: route => {
        if (route.menu === 'Mcr') {
          throw new Error('matcher boom')
        }
        return false
      },
    })
    const unregMenuMcr = registry.registerReactRoute('LobbyMenu', {
      sliceId: 'lobby-menu-mcr',
      match: route => route.menu === 'Mcr',
    })
    const unregMenuSpm = registry.registerReactRoute('LobbyMenu', {
      sliceId: 'lobby-menu-spm',
      match: route => route.menu === 'Spm',
    })
    const unregPreview = registry.registerReactRoute('PreviewMapList', {
      sliceId: 'preview-atr',
      match: route => route.mode === 'Atr',
    })

    // Cannot mix matcher and whole-route on the same routeType.
    assert.throws(
      () => registry.registerReactRoute('LobbyMenu'),
      /cannot mix whole-route and matcher registrations for routeType: LobbyMenu/,
    )

    assert.deepEqual(
      Array.from(registry.getSnapshot().registeredRouteTypes),
      ['Lobby', 'LobbyMenu', 'Login', 'PreviewMapList'],
    )

    // Throwing matcher is caught, logged via Logger.warn, and falls through to later matchers.
    assert.equal(registry.isRouteOwnedByReact({ type: 'LobbyMenu', menu: 'Mcr' }), true)
    assert.equal(logs.length > 0, true)
    assert.equal(registry.getMatchedReactRouteSliceId({ type: 'LobbyMenu', menu: 'Mcr' }), 'lobby-menu-mcr')
    assert.equal(registry.isRouteOwnedByReact({ type: 'LobbyMenu', menu: 'Spm' }), true)
    assert.equal(registry.getMatchedReactRouteSliceId({ type: 'LobbyMenu', menu: 'Spm' }), 'lobby-menu-spm')
    assert.equal(registry.isRouteOwnedByReact({ type: 'LobbyMenu', menu: 'Ccr' }), false)
    assert.equal(registry.getMatchedReactRouteSliceId({ type: 'LobbyMenu', menu: 'Ccr' }), null)
    assert.equal(registry.isRouteOwnedByReact({ type: 'PreviewMapList', mode: 'Atr', tourneyId: 1 }), true)
    assert.equal(registry.isRouteOwnedByReact({ type: 'PreviewMapList', mode: 'Mrr', hasFog: false }), false)
    assert.equal(changeEvents.length, 0)

    // First-match precedence wins when two matchers overlap.
    const unregMenuFirst = registry.registerReactRoute('LobbyMenu', {
      sliceId: 'lobby-menu-late',
      match: route => route.menu === 'Spm',
    })
    assert.equal(registry.getMatchedReactRouteSliceId({ type: 'LobbyMenu', menu: 'Spm' }), 'lobby-menu-spm')
    unregMenuFirst()

    // Partial variant disable under LobbyMenu MUST still bump revision and notify subscribe()
    // even though registeredRouteTypes still contains 'LobbyMenu'.
    const revBeforePartial = registry.getSnapshot().revision
    const snapCountBeforePartial = snapEvents.length
    assert.equal(registry.setDisabledSlices(['lobby-menu-spm']), true)
    assert.equal(registry.getSnapshot().revision, revBeforePartial + 1)
    assert.equal(snapEvents.length, snapCountBeforePartial + 1)
    assert.deepEqual(
      Array.from(registry.getSnapshot().registeredRouteTypes),
      ['Lobby', 'LobbyMenu', 'Login', 'PreviewMapList'],
    )
    assert.equal(registry.isRouteOwnedByReact({ type: 'LobbyMenu', menu: 'Spm' }), false)
    // Logical sliceId is still reported while disabled for diagnostics/telemetry.
    assert.equal(registry.getMatchedReactRouteSliceId({ type: 'LobbyMenu', menu: 'Spm' }), 'lobby-menu-spm')
    assert.equal(registry.isRouteOwnedByReact({ type: 'LobbyMenu', menu: 'Mcr' }), true)
    assert.equal(changeEvents.length, 0)

    // Disabling by route.type hides the entire routeType (all variants).
    assert.equal(registry.setDisabledSlices(['LobbyMenu']), true)
    assert.equal(registry.isRouteOwnedByReact({ type: 'LobbyMenu', menu: 'Mcr' }), false)
    assert.equal(registry.isRouteOwnedByReact({ type: 'LobbyMenu', menu: 'Spm' }), false)
    assert.deepEqual(
      Array.from(registry.getSnapshot().registeredRouteTypes),
      ['Lobby', 'Login', 'PreviewMapList'],
    )

    // Wildcard '*' disables every route and suppresses snapshot bumps on newly registered disabled routes.
    assert.equal(registry.setDisabledSlices(['*']), true)
    assert.deepEqual(Array.from(registry.getSnapshot().registeredRouteTypes), [])
    assert.equal(registry.isRouteOwnedByReact({ type: 'Lobby' }), false)
    const revDuringWildcard = registry.getSnapshot().revision
    const unregWhileDisabled = registry.registerReactRoute('RlwCamp', { sliceId: 'roguelike' })
    assert.equal(registry.getSnapshot().revision, revDuringWildcard)
    assert.equal(registry.isRouteOwnedByReact({ type: 'RlwCamp' }), false)
    unregWhileDisabled()
    assert.equal(registry.getSnapshot().revision, revDuringWildcard)

    // Clearing disabledSlices hot-restores all retained routes without re-registering.
    assert.equal(registry.setDisabledSlices([]), true)
    assert.equal(registry.isRouteOwnedByReact({ type: 'Lobby' }), true)
    assert.equal(registry.isRouteOwnedByReact({ type: 'LobbyMenu', menu: 'Spm' }), true)
    assert.deepEqual(
      Array.from(registry.getSnapshot().registeredRouteTypes),
      ['Lobby', 'LobbyMenu', 'Login', 'PreviewMapList'],
    )

    // Token-guarded idempotent unregister and stale-token safety on re-registration.
    unregLogin()
    unregLogin()
    assert.equal(registry.isRouteOwnedByReact({ type: 'Login' }), false)
    const unregLogin2 = registry.registerReactRoute('Login', { sliceId: 'login-v2' })
    unregLogin()
    assert.equal(registry.isRouteOwnedByReact({ type: 'Login' }), true)
    assert.equal(registry.getMatchedReactRouteSliceId({ type: 'Login' }), 'login-v2')

    // Clean up all other entries, leaving only Login, then verify resetForTest clears routes and bumps revision.
    unregLobby()
    unregMenuThrowing()
    unregMenuMcr()
    unregMenuSpm()
    unregPreview()
    assert.deepEqual(Array.from(registry.getSnapshot().registeredRouteTypes), ['Login'])
    assert.deepEqual(Array.from(registry.getSnapshot().registeredPanelIds), [])
    assert.deepEqual(Array.from(registry.getSnapshot().disabledSlices), [])

    const revBeforeReset = registry.getSnapshot().revision
    registry.resetForTest()
    assert.deepEqual(Array.from(registry.getSnapshot().registeredRouteTypes), [])
    assert.equal(registry.getSnapshot().revision, revBeforeReset + 1)
    assert.equal(registry.isRouteOwnedByReact({ type: 'Login' }), false)
    assert.equal(registry.getMatchedReactRouteSliceId({ type: 'Login' }), null)
    // Only resetForTest emitted a PanelOverrideChangeEvent.
    assert.deepEqual(changeEvents.map(e => e.type), ['reset'])

    // Second empty resetForTest does not bump revision.
    const revAfterReset = registry.getSnapshot().revision
    registry.resetForTest()
    assert.equal(registry.getSnapshot().revision, revAfterReset)
    unregLogin2()
  } finally {
    unsubSnap()
    unsubChange()
    registry.resetForTest()
  }
})

test('PanelOverrideRegistry keeps disabledSlices atomic across overrides and routes, enforces conflicts while disabled, bumps on partial matcher unregister, and isolates sole throwing matcher', () => {
  const { registry, logs } = createIsolatedHarness()
  const snapEvents = []
  const changeEvents = []
  const unsubSnap = registry.subscribe(snap => snapEvents.push(snap))
  const unsubChange = registry.subscribeChange(event => changeEvents.push(event))

  try {
    const lobbyHandler = { open: () => {}, close: () => {} }
    registry.registerOverride('LobbyPanel', lobbyHandler, { sliceId: 'lobby' })
    registry.registerReactRoute('Lobby', { sliceId: 'lobby' })

    // 1. Disabling shared sliceId atomically hides panel override and React route in a single revision bump.
    snapEvents.length = 0
    changeEvents.length = 0
    const revBeforeDisable = registry.getSnapshot().revision
    assert.equal(registry.setDisabledSlices(['lobby']), true)
    assert.equal(snapEvents.length, 1)
    assert.equal(registry.getSnapshot().revision, revBeforeDisable + 1)
    assert.deepEqual(Array.from(registry.getSnapshot().registeredPanelIds), [])
    assert.deepEqual(Array.from(registry.getSnapshot().registeredRouteTypes), [])
    assert.deepEqual(Array.from(registry.getSnapshot().disabledSlices), ['lobby'])
    assert.equal(registry.hasOverride('LobbyPanel'), false)
    assert.equal(registry.isRouteOwnedByReact({ type: 'Lobby' }), false)
    assert.deepEqual(JSON.parse(JSON.stringify(changeEvents)), [{ type: 'unregistered', panelId: 'LobbyPanel' }])

    // 2. Conflict fail-fast remains active while the route is disabled by sliceId and by wildcard '*'.
    assert.throws(
      () => registry.registerReactRoute('Lobby'),
      /duplicate route registration for routeType: Lobby/,
    )
    assert.throws(
      () => registry.registerReactRoute('Lobby', { match: () => true }),
      /duplicate route registration for routeType: Lobby/,
    )

    // Restoring shared sliceId atomically restores both in a single revision bump.
    snapEvents.length = 0
    changeEvents.length = 0
    const revBeforeRestore = registry.getSnapshot().revision
    assert.equal(registry.setDisabledSlices([]), true)
    assert.equal(snapEvents.length, 1)
    assert.equal(registry.getSnapshot().revision, revBeforeRestore + 1)
    assert.deepEqual(Array.from(registry.getSnapshot().registeredPanelIds), ['LobbyPanel'])
    assert.deepEqual(Array.from(registry.getSnapshot().registeredRouteTypes), ['Lobby'])
    assert.deepEqual(Array.from(registry.getSnapshot().disabledSlices), [])
    assert.equal(registry.hasOverride('LobbyPanel'), true)
    assert.equal(registry.isRouteOwnedByReact({ type: 'Lobby' }), true)
    assert.deepEqual(JSON.parse(JSON.stringify(changeEvents)), [{ type: 'registered', panelId: 'LobbyPanel' }])

    // Wildcard '*' also enforces conflict fail-fast.
    assert.equal(registry.setDisabledSlices(['*']), true)
    assert.throws(
      () => registry.registerReactRoute('Lobby'),
      /duplicate route registration for routeType: Lobby/,
    )
    assert.throws(
      () => registry.registerReactRoute('Lobby', { match: () => true }),
      /duplicate route registration for routeType: Lobby/,
    )
    assert.equal(registry.setDisabledSlices([]), true)

    // Mixing matcher + whole-route still fails fast while routeType is disabled.
    const unregMenuMcr = registry.registerReactRoute('LobbyMenu', {
      sliceId: 'lobby-menu-mcr',
      match: route => route.menu === 'Mcr',
    })
    assert.equal(registry.setDisabledSlices(['LobbyMenu']), true)
    assert.throws(
      () => registry.registerReactRoute('LobbyMenu'),
      /cannot mix whole-route and matcher registrations for routeType: LobbyMenu/,
    )
    assert.equal(registry.setDisabledSlices([]), true)

    // 3. Registering a route whose specific sliceId is disabled does not bump revision; clearing restores it.
    assert.equal(registry.setDisabledSlices(['lobby-menu-disabled']), true)
    const revBeforeDisabledReg = registry.getSnapshot().revision
    const unregMenuWw = registry.registerReactRoute('LobbyMenu', {
      sliceId: 'lobby-menu-disabled',
      match: route => route.menu === 'Ww',
    })
    assert.equal(registry.getSnapshot().revision, revBeforeDisabledReg)
    assert.equal(registry.isRouteOwnedByReact({ type: 'LobbyMenu', menu: 'Ww' }), false)
    assert.equal(registry.setDisabledSlices([]), true)
    assert.equal(registry.isRouteOwnedByReact({ type: 'LobbyMenu', menu: 'Ww' }), true)
    unregMenuWw()

    // 4. Unregistering one of two active matchers still bumps revision and notifies subscribe().
    const unregMenuSpm = registry.registerReactRoute('LobbyMenu', {
      sliceId: 'lobby-menu-spm',
      match: route => route.menu === 'Spm',
    })
    snapEvents.length = 0
    const revBeforePartialUnreg = registry.getSnapshot().revision
    unregMenuSpm()
    assert.equal(registry.getSnapshot().revision, revBeforePartialUnreg + 1)
    assert.equal(snapEvents.length, 1)
    assert.deepEqual(Array.from(registry.getSnapshot().registeredRouteTypes), ['Lobby', 'LobbyMenu'])
    assert.equal(registry.isRouteOwnedByReact({ type: 'LobbyMenu', menu: 'Spm' }), false)
    assert.equal(registry.isRouteOwnedByReact({ type: 'LobbyMenu', menu: 'Mcr' }), true)
    unregMenuMcr()

    // 5. Sole throwing matcher on a routeType is caught, logged, and treated as unowned without throwing.
    const logsBefore = logs.length
    const unregRoomThrow = registry.registerReactRoute('RoomInfo', {
      sliceId: 'room-info-boom',
      match: () => {
        throw new Error('only-matcher-boom')
      },
    })
    assert.equal(registry.isRouteOwnedByReact({ type: 'RoomInfo', roomType: 'Mcr', roomId: 1 }), false)
    assert.equal(logs.length, logsBefore + 1)
    assert.equal(registry.getMatchedReactRouteSliceId({ type: 'RoomInfo', roomType: 'Mcr', roomId: 1 }), null)
    assert.equal(logs.length, logsBefore + 2)
    unregRoomThrow()
  } finally {
    unsubSnap()
    unsubChange()
    registry.resetForTest()
  }
})
