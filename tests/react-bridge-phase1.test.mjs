import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const internalPath = fileURLToPath(new URL('../src/internal.ts', import.meta.url))

function createMockRuntime() {
  const store = new Map()
  const localStorage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, val) => { store.set(key, String(val)) },
    removeItem: key => { store.delete(key) },
    clear: () => { store.clear() },
  }
  return {
    store,
    load: () => loadInternalModules({
      localStorage,
      window: {
        URL,
        Number,
        GAME_VERSION: 'Legacy',
        localStorage,
      },
    }),
  }
}

test('LocalData_Storage persists UiTheme and falls back to tactical-dark on invalid values', async () => {
  const { store, load } = createMockRuntime()
  const loadModule = await load()
  const internal = await loadModule(internalPath)
  const Storage = internal.LocalData_Storage

  assert.equal(Storage.getUiTheme(), 'tactical-dark')

  Storage.setUiTheme('warroom-light')
  assert.equal(Storage.getUiTheme(), 'warroom-light')

  Storage.setUiTheme('command-glass')
  assert.equal(Storage.getUiTheme(), 'command-glass')

  // Corrupt stored value should safely fall back to tactical-dark
  for (const key of store.keys()) {
    if (key.endsWith('UiTheme')) {
      store.set(key, 'invalid-theme-id')
    }
  }
  assert.equal(Storage.getUiTheme(), 'tactical-dark')
})

test('GamePanels_ReactBridge manages panel registration, monotonic stacking order, and GamePanels_Manager routing', async () => {
  const { load } = createMockRuntime()
  const loadModule = await load()
  const internal = await loadModule(internalPath)
  const bridge = internal.GamePanels_ReactBridge
  const manager = internal.GamePanels_Manager
  const dict = internal.GamePanels_Dict.getDict()

  assert.equal(bridge.getIsEnabled(), true)

  bridge.registerPanel(dict.CommonConfirmPanel, 'CommonConfirmPanel')
  bridge.registerPanel(dict.CommonAlertPanel, 'CommonAlertPanel')
  assert.equal(bridge.shouldHandlePanel(dict.CommonConfirmPanel), true)

  let notifications = 0
  const unsub = bridge.subscribe(() => { ++notifications })

  const openData1 = {
    getContent: () => 'Confirm one',
    callback: () => {},
  }
  const adapter1 = await manager.openPanel(dict.CommonConfirmPanel, openData1)
  assert.equal(bridge.isManagedAdapter(adapter1), true)
  assert.equal(manager.getRunningPanel(dict.CommonConfirmPanel), adapter1)

  const openData2 = {
    getTitle: () => 'Alert title',
    getContent: () => 'Alert body',
  }
  const adapter2 = await manager.openPanel(dict.CommonAlertPanel, openData2)
  assert.equal(bridge.isManagedAdapter(adapter2), true)

  const snap = bridge.getSnapshot()
  assert.equal(snap.length, 2)
  assert.equal(snap[0].componentKey, 'CommonConfirmPanel')
  assert.equal(snap[1].componentKey, 'CommonAlertPanel')
  assert.ok(snap[1].order > snap[0].order)

  // Re-opening CommonConfirmPanel updates openData and bumps its stacking order
  const openData1Updated = {
    getContent: () => 'Confirm updated',
    callback: () => {},
  }
  const adapter1Again = await manager.openPanel(dict.CommonConfirmPanel, openData1Updated)
  assert.equal(adapter1Again, adapter1)
  assert.equal(adapter1Again.getOpenData(), openData1Updated)

  const snapAfterReopen = bridge.getSnapshot()
  const confirmEntry = snapAfterReopen.find(e => e.componentKey === 'CommonConfirmPanel')
  const alertEntry = snapAfterReopen.find(e => e.componentKey === 'CommonAlertPanel')
  assert.ok(confirmEntry.order > alertEntry.order)

  await manager.closePanel(dict.CommonConfirmPanel)
  assert.equal(manager.getRunningPanel(dict.CommonConfirmPanel), null)
  assert.equal(bridge.getSnapshot().length, 1)

  await manager.closePanel(dict.CommonAlertPanel)
  assert.equal(bridge.getSnapshot().length, 0)
  assert.ok(notifications >= 4)

  unsub()
})

test('FloatText.show routes through ReactBridge when host is active and caps stack at 6', async () => {
  const { load } = createMockRuntime()
  const loadModule = await load()
  const internal = await loadModule(internalPath)
  const bridge = internal.GamePanels_ReactBridge
  const floatText = internal.FloatText

  assert.equal(bridge.shouldHandleFloatText(), false)
  bridge.setHasFloatTextHost(true)
  assert.equal(bridge.shouldHandleFloatText(), true)

  for (let i = 1; i <= 8; ++i) {
    floatText.show(`Toast ${i}`)
  }

  const snap = bridge.getFloatTextSnapshot()
  assert.equal(snap.length, 6)
  assert.equal(snap[0].text, 'Toast 3')
  assert.equal(snap[5].text, 'Toast 8')

  bridge.dismissFloatText(snap[0].id)
  assert.equal(bridge.getFloatTextSnapshot().length, 5)
  assert.equal(bridge.getFloatTextSnapshot()[0].text, 'Toast 4')

  bridge.clearFloatTexts()
  assert.equal(bridge.getFloatTextSnapshot().length, 0)
  bridge.setHasFloatTextHost(false)
})
