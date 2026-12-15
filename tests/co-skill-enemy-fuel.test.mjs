import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'

function loadExecutor() {
  const internal = {
    Helpers_Misc: { getExisted: value => value },
    AuxiliaryTypes_ChangedThingsForWarOperation: {
      ChangedThingsForWarOperation: class {
        units = []
        addUnit(unit) { this.units.push(unit) }
      },
    },
  }
  function load(name) {
    const source = readFileSync(new URL(`../src/coSkills/utils/instantManual/unitAttributes/${name}.ts`, import.meta.url), 'utf8')
    const compiled = ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS },
    }).outputText
    const exports = {}
    vm.runInNewContext(compiled, { exports, require: () => internal })
    return exports
  }
  internal.CoSkills_Utils_InstantManual_UnitAttributes_Conditions = load('Conditions')
  return load('EnemyFuel')
}

function createUnit({
  team = 2,
  owner = 2,
  unitType = 1,
  inArea = true,
  tile = 2,
  loaded = false,
  isCoOnboard = false,
  maxFuel = 99,
  currentFuel = 40,
} = {}) {
  return {
    fuelHistory: [],
    flushCount: 0,
    getTeamIndex: () => team,
    getPlayerIndex: () => owner,
    getUnitTypeId: () => unitType,
    getGridIndex: () => ({ tile, checkIsInsideCoSkillArea: () => inArea }),
    getIsCoOnboard: () => isCoOnboard,
    checkIsMeetLoadedState: state => state === 0 || (state === 1 && !loaded) || (state === 2 && loaded),
    getMaxFuel: () => maxFuel,
    getCurrentFuel: () => currentFuel,
    setCurrentFuel(fuel) { this.fuelHistory.push(fuel) },
    flushDataToView() { this.flushCount++ },
  }
}

function createWar({ units, weather = 3 }) {
  return {
    getGcData: () => ({
      checkIsUnitTypeInCategory: (type, category) => type === category,
      checkIsTileTypeInCategory: (type, category) => type === category,
      checkIsWeatherTypeInCategory: (type, category) => type === category,
    }),
    getTileMap: () => ({ getTile: grid => ({ getTileTypeId: () => grid.tile }) }),
    getWeatherManager: () => ({ getCurrentWeatherType: () => weather }),
    getUnitMap: () => ({ getAllUnits: () => units }),
  }
}

test('manual enemy fuel uses shared conditions, team filtering, positive/negative bases and clamps, and no CO onboard exemption', async () => {
  const { executeAsLocalWar } = loadExecutor()
  const schema = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/CoSkillCfg.ts', import.meta.url))
  const { CoSkillCfg } = await (await loadModules(schema))(schema)

  const conditions = { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 2, weatherCategoryId: 3, unitLoadedStateId: 1 }
  // Positive uses maxFuel base and clamps to maxFuel (40 + floor(99*50/100) = 89; 40 + 99 clamped to 99)
  // Negative uses currentFuel base and clamps to 0 (floor(40*(100-50)/100) = 20; floor(40*(100-120)/100) clamped to 0)
  for (const [offsetPct, weather, expected] of [
    [50, 3, [89]],
    [100, 3, [99]],
    [-50, 3, [20]],
    [-120, 3, [0]],
    [50, 1, []],
    [undefined, 3, []],
  ]) {
    const target = createUnit()
    const excluded = [
      createUnit({ team: 1, owner: 1 }),
      createUnit({ team: 1, owner: 3 }),
      createUnit({ unitType: 2 }),
      createUnit({ inArea: false, isCoOnboard: false }),
      createUnit({ inArea: false, isCoOnboard: true }),
      createUnit({ tile: 1 }),
      createUnit({ loaded: true }),
    ]
    const war = createWar({ units: [target, ...excluded], weather })
    const result = executeAsLocalWar({
      skillCfg: CoSkillCfg.fromJson({ instantManual: { unitAttributes: { conditions, enemyFuel: { offsetPct } } } }),
      player: { getTeamIndex: () => 1, getPlayerIndex: () => 1, getWar: () => war },
      skillUserCoGridIndexList: [],
      skillUserCoZoneRadius: 2,
      isFastExecute: true,
    })
    assert.deepEqual(target.fuelHistory, expected)
    assert.deepEqual(result.units, expected.length ? [target] : [])
    assert.equal(target.flushCount, 0)
    for (const unit of excluded) assert.deepEqual(unit.fuelHistory, [])
  }

  // Missing conditions -> no-op
  {
    const target = createUnit()
    const war = createWar({ units: [target], weather: 3 })
    const result = executeAsLocalWar({
      skillCfg: CoSkillCfg.fromJson({ instantManual: { unitAttributes: { enemyFuel: { offsetPct: -50 } } } }),
      player: { getTeamIndex: () => 1, getPlayerIndex: () => 1, getWar: () => war },
      skillUserCoGridIndexList: [],
      skillUserCoZoneRadius: 2,
      isFastExecute: true,
    })
    assert.deepEqual(target.fuelHistory, [])
    assert.deepEqual(result.units, [])
  }

  // LoadedStateId.AnyState (0) affects both unloaded and loaded enemy units, and isFastExecute=false flushes view
  {
    const unloadedUnit = createUnit({ loaded: false })
    const loadedUnit = createUnit({ loaded: true })
    const war = createWar({ units: [unloadedUnit, loadedUnit], weather: 3 })
    const result = executeAsLocalWar({
      skillCfg: CoSkillCfg.fromJson({
        instantManual: {
          unitAttributes: {
            conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 2, weatherCategoryId: 3, unitLoadedStateId: 0 },
            enemyFuel: { offsetPct: -50 },
          },
        },
      }),
      player: { getTeamIndex: () => 1, getPlayerIndex: () => 1, getWar: () => war },
      skillUserCoGridIndexList: [],
      skillUserCoZoneRadius: 2,
      isFastExecute: false,
    })
    assert.deepEqual(unloadedUnit.fuelHistory, [20])
    assert.deepEqual(loadedUnit.fuelHistory, [20])
    assert.equal(unloadedUnit.flushCount, 1)
    assert.equal(loadedUnit.flushCount, 1)
    assert.deepEqual(result.units, [unloadedUnit, loadedUnit])
  }
})
