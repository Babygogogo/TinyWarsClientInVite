import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const internalPath = fileURLToPath(new URL('../src/internal.ts', import.meta.url))

const PHASE3_PANEL_KEYS = [
  // Group 1 — Generic Inputs (8)
  'CommonInputPanel',
  'CommonInputIntegerPanel',
  'CommonInputNullableIntegerPanel',
  'CommonInputDurationPanel',
  'CommonInputLanguageTextPanel',
  'CommonInputShortLangTextPanel',
  'CommonInputExpressionPanel',
  'CommonDoubleSliderPanel',

  // Group 2 — Number, Enum & Slot Selectors (10)
  'CommonChooseSingleNumberPanel',
  'CommonChooseMultiIntegerPanel',
  'CommonChooseMultiNumberPanel',
  'CommonChooseGridIndexPanel',
  'CommonChooseSingleGridMarkPanel',
  'CommonChooseSfxPanel',
  'CommonExpressionTypeIdPanel',
  'CommonChooseMapSorterPanel',
  'CommonChooseSingleMapEditorSlotPanel',
  'CommonChooseSingleSpmSaveSlotPanel',

  // Group 3 — CO, Skin, Unit, Tile & Filter Selectors (26)
  'CommonCoListPanel',
  'CommonCoInfoPanel',
  'CommonCoStatisticsPanel',
  'CommonCoStatisticsFilterPanel',
  'CommonChooseSingleCoIdPanel',
  'CommonChooseMultiCoIdPanel',
  'CommonChooseSingleCoCategoryIdPanel',
  'CommonChooseMultiCoCategoryIdPanel',
  'CommonChooseCoAndColorPanel',
  'CommonChooseSingleSkinIdPanel',
  'CommonChooseOverridingSkinIdPanel',
  'CommonChooseSingleUnitTypePanel',
  'CommonChooseMultiUnitTypePanel',
  'CommonChooseUnitAndPlayerIndexPanel',
  'CommonChooseUnitAttrPanel',
  'CommonChooseUnitTagPanel',
  'CommonChooseSingleTileTypePanel',
  'CommonChooseMultiTileTypePanel',
  'CommonChooseTileTypePanel',
  'CommonChooseTileBasePanel',
  'CommonChooseTileDecorationPanel',
  'CommonChooseTileObjectPanel',
  'CommonChooseTileInfoPanel',
  'CommonChooseSingleNormalMapIdPanel',
  'CommonMapFilterPanel',
  'CommonRoomFilterPanel',

  // Group 4 — Display, Charts & Utilities (18)
  'CommonShowMapPanel',
  'CommonShowMapTagIdPanel',
  'CommonShowCoIdPanel',
  'CommonShowCoCategoryIdPanel',
  'CommonShowSelectedCoCategoryIdPanel',
  'CommonShowGameModePanel',
  'CommonShowLangTextPanel',
  'CommonShowPlayerListPanel',
  'CommonShowUnitTypePanel',
  'CommonApiPanel',
  'CommonGameChartPanel',
  'CommonDamageChartPanel',
  'CommonTileChartPanel',
  'CommonDamageCalculatorPanel',
  'CommonMapWarStatisticsPanel',
  'CommonSearchSingleUserPanel',
  'CommonSearchMultiUserPanel',
  'CommonWarEventListPanel',
]

function createMockRuntime() {
  const store = new Map()
  const localStorage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, val) => { store.set(key, String(val)) },
    removeItem: key => { store.delete(key) },
    clear: () => { store.clear() },
  }
  return {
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

test('All 62 Phase 3 panels exist in GamePanels_Dict and register with ReactBridge', async () => {
  assert.equal(PHASE3_PANEL_KEYS.length, 62)

  const { load } = createMockRuntime()
  const loadModule = await load()
  const internal = await loadModule(internalPath)
  const bridge = internal.GamePanels_ReactBridge
  const dict = internal.GamePanels_Dict.getDict()

  for (const key of PHASE3_PANEL_KEYS) {
    const config = dict[key]
    assert.ok(config, `Expected ${key} in GamePanels_Dict`)
    assert.ok(config.skinName, `Expected ${key}.skinName to be defined`)
    bridge.registerPanel(config, key)
    assert.equal(bridge.hasRegisteredPanel(config), true, `Expected ${key} to be registered`)
  }
})

test('Phase 3 panels open, stack across layers, and close cleanly via GamePanels_Manager', async () => {
  const { load } = createMockRuntime()
  const loadModule = await load()
  const internal = await loadModule(internalPath)
  const bridge = internal.GamePanels_ReactBridge
  const manager = internal.GamePanels_Manager
  const dict = internal.GamePanels_Dict.getDict()

  for (const key of PHASE3_PANEL_KEYS) {
    bridge.registerPanel(dict[key], key)
  }

  // Representative panels spanning Hud0, Hud1, Notify0 across Groups 1-4
  await manager.openPanel(dict.CommonGameChartPanel, {})
  await manager.openPanel(dict.CommonCoListPanel, void 0)
  await manager.openPanel(dict.CommonShowMapPanel, { mapId : 1 })
  await manager.openPanel(dict.CommonChooseSingleCoIdPanel, void 0)
  await manager.openPanel(dict.CommonInputIntegerPanel, {
    getTitle     : () => 'HP',
    currentValue : 10,
    minValue     : 1,
    maxValue     : 100,
    callback     : () => {},
  })

  const snap = bridge.getSnapshot()
  assert.equal(snap.length, 5)
  assert.deepEqual(
    Array.from(snap, e => e.componentKey),
    [
      'CommonGameChartPanel',
      'CommonCoListPanel',
      'CommonShowMapPanel',
      'CommonChooseSingleCoIdPanel',
      'CommonInputIntegerPanel',
    ],
  )

  // Closing removes entries cleanly in any order
  for (const key of [
    'CommonInputIntegerPanel',
    'CommonChooseSingleCoIdPanel',
    'CommonShowMapPanel',
    'CommonCoListPanel',
    'CommonGameChartPanel',
  ]) {
    await manager.closePanel(dict[key])
  }
  assert.equal(bridge.getSnapshot().length, 0)
})
