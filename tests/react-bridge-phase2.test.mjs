import assert from 'node:assert/strict'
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

test('ReactBridge tracks Egret panel stacking and evaluates isReactPanelBelowTopEgret across layers and open order', async () => {
  const { load } = createMockRuntime()
  const loadModule = await load()
  const internal = await loadModule(internalPath)
  const bridge = internal.GamePanels_ReactBridge
  const manager = internal.GamePanels_Manager
  const dict = internal.GamePanels_Dict.getDict()

  // Register representative Phase 2 panels
  bridge.registerPanel(dict.LobbyBackgroundPanel, 'LobbyBackgroundPanel') // Bottom (9)
  bridge.registerPanel(dict.LobbyTopPanel, 'LobbyTopPanel')               // Hud0 (7)
  bridge.registerPanel(dict.LobbyPanel, 'LobbyPanel')                     // Scene (8)
  bridge.registerPanel(dict.UserSettingsPanel, 'UserSettingsPanel')       // Hud0 (7)
  bridge.registerPanel(dict.CommonConfirmPanel, 'CommonConfirmPanel')     // Notify1 (2)

  await manager.openPanel(dict.LobbyBackgroundPanel, void 0)
  await manager.openPanel(dict.LobbyPanel, void 0)
  await manager.openPanel(dict.LobbyTopPanel, void 0)

  const snap1 = bridge.getSnapshot()
  const bgEntry = snap1.find(e => e.componentKey === 'LobbyBackgroundPanel')
  const lobbyEntry = snap1.find(e => e.componentKey === 'LobbyPanel')
  const topEntry = snap1.find(e => e.componentKey === 'LobbyTopPanel')

  // No Egret panel open -> nothing is below Egret
  assert.equal(bridge.getTopEgretPanel(), null)
  assert.equal(bridge.isReactPanelBelowTopEgret(bgEntry), false)
  assert.equal(bridge.isReactPanelBelowTopEgret(lobbyEntry), false)
  assert.equal(bridge.isReactPanelBelowTopEgret(topEntry), false)

  // Simulate an Egret Scene panel opening (e.g. McrMainMenuPanel at Scene = 8)
  bridge.notifyEgretPanelOpened(dict.McrMainMenuPanel)
  assert.equal(bridge.getTopEgretPanel()?.config, dict.McrMainMenuPanel)

  // Bottom (9 > 8) and earlier Scene (8 === 8 && older order) drop below Egret; Hud0 (7 < 8) stays above Egret
  assert.equal(bridge.isReactPanelBelowTopEgret(bgEntry), true)
  assert.equal(bridge.isReactPanelBelowTopEgret(lobbyEntry), true)
  assert.equal(bridge.isReactPanelBelowTopEgret(topEntry), false)

  // Simulate opening an Egret Hud0 panel (e.g. CommonGameChartPanel at Hud0 = 7) after LobbyTopPanel
  bridge.notifyEgretPanelOpened(dict.CommonGameChartPanel)
  assert.equal(bridge.getTopEgretPanel()?.config, dict.CommonGameChartPanel)
  assert.equal(bridge.isReactPanelBelowTopEgret(topEntry), true)

  // Open a React Hud0 panel (UserSettingsPanel) AFTER CommonGameChartPanel -> newer order stays above Egret!
  await manager.openPanel(dict.UserSettingsPanel, void 0)
  const settingsEntry = bridge.getSnapshot().find(e => e.componentKey === 'UserSettingsPanel')
  assert.equal(bridge.isReactPanelBelowTopEgret(settingsEntry), false)

  // Re-opening LobbyTopPanel bumps its order above CommonGameChartPanel
  await manager.openPanel(dict.LobbyTopPanel, void 0)
  const topReopened = bridge.getSnapshot().find(e => e.componentKey === 'LobbyTopPanel')
  assert.equal(bridge.isReactPanelBelowTopEgret(topReopened), false)

  // React Notify1 (layer 2 < 7) is always above Egret Hud0
  await manager.openPanel(dict.CommonConfirmPanel, { getContent: () => 'Confirm', callback: () => {} })
  const confirmEntry = bridge.getSnapshot().find(e => e.componentKey === 'CommonConfirmPanel')
  assert.equal(bridge.isReactPanelBelowTopEgret(confirmEntry), false)

  // Closing CommonGameChartPanel restores McrMainMenuPanel as top Egret panel
  bridge.notifyEgretPanelClosed(dict.CommonGameChartPanel)
  assert.equal(bridge.getTopEgretPanel()?.config, dict.McrMainMenuPanel)

  // Closing McrMainMenuPanel clears top Egret panel
  bridge.notifyEgretPanelClosed(dict.McrMainMenuPanel)
  assert.equal(bridge.getTopEgretPanel(), null)
  assert.equal(bridge.isReactPanelBelowTopEgret(bgEntry), false)

  await manager.closePanel(dict.CommonConfirmPanel)
  await manager.closePanel(dict.UserSettingsPanel)
  await manager.closePanel(dict.LobbyTopPanel)
  await manager.closePanel(dict.LobbyPanel)
  await manager.closePanel(dict.LobbyBackgroundPanel)
  assert.equal(bridge.getSnapshot().length, 0)
})

test('Phase 2 panels open and close cleanly through GamePanels_Manager', async () => {
  const { load } = createMockRuntime()
  const loadModule = await load()
  const internal = await loadModule(internalPath)
  const bridge = internal.GamePanels_ReactBridge
  const manager = internal.GamePanels_Manager
  const dict = internal.GamePanels_Dict.getDict()

  const phase2Keys = [
    'UserLoginBackgroundPanel',
    'UserLoginPanel',
    'UserGraphicSettingsPanel',
    'ChatPanel',
    'MailPanel',
    'CommonServerStatusPanel',
  ]
  for (const key of phase2Keys) {
    bridge.registerPanel(dict[key], key)
  }

  await manager.openPanel(dict.UserLoginBackgroundPanel, void 0)
  await manager.openPanel(dict.UserLoginPanel, void 0)
  await manager.openPanel(dict.UserGraphicSettingsPanel, void 0)
  await manager.openPanel(dict.MailPanel, void 0)
  await manager.openPanel(dict.CommonServerStatusPanel, void 0)
  assert.equal(bridge.getSnapshot().length, 5)

  for (const key of ['CommonServerStatusPanel', 'MailPanel', 'UserGraphicSettingsPanel', 'UserLoginPanel', 'UserLoginBackgroundPanel']) {
    await manager.closePanel(dict[key])
  }
  assert.equal(bridge.getSnapshot().length, 0)
})
