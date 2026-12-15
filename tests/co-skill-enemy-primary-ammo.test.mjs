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
  return load('EnemyPrimaryAmmo')
}

test('manual enemy primary ammo uses shared conditions, keeps the two percentage bases, and ignores enemy CO onboard', async () => {
  const { executeAsLocalWar } = loadExecutor()
  const schema = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/CoSkillCfg.ts', import.meta.url))
  const { CoSkillCfg } = await (await loadModules(schema))(schema)

  function createUnit({ owner = 2, unitType = 1, inArea = true, tile = 2, loaded = false, maxAmmo = 8, isCoOnboard = false } = {}) {
    return {
      offsets: [],
      getPlayerIndex: () => owner,
      getUnitTypeId: () => unitType,
      getGridIndex: () => ({ tile, checkIsInsideCoSkillArea: () => inArea }),
      getIsCoOnboard: () => isCoOnboard,
      checkIsMeetLoadedState: state => state === 0 || (state === 1 && !loaded) || (state === 2 && loaded),
      getPrimaryWeaponMaxAmmo: () => maxAmmo,
      getPrimaryWeaponCurrentAmmo: () => 4,
      addAndValidatePrimaryWeaponCurrentAmmo(offset) { this.offsets.push(offset) },
    }
  }

  const conditions = { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 2, weatherCategoryId: 3, unitLoadedStateId: 1 }
  for (const [offsetPct, weather, expected] of [[50, 3, [4]], [-50, 3, [-2]], [-100, 3, [-4]], [50, 1, []], [undefined, 3, []]]) {
    const target = createUnit()
    const excluded = [
      createUnit({ owner: 1 }),
      createUnit({ unitType: 2 }),
      createUnit({ inArea: false }),
      createUnit({ inArea: false, isCoOnboard: true }),
      createUnit({ tile: 1 }),
      createUnit({ loaded: true }),
      createUnit({ maxAmmo: null }),
    ]
    const war = {
      getGcData: () => ({
        checkIsUnitTypeInCategory: (type, category) => type === category,
        checkIsTileTypeInCategory: (type, category) => type === category,
        checkIsWeatherTypeInCategory: (type, category) => type === category,
      }),
      getTileMap: () => ({ getTile: grid => ({ getTileTypeId: () => grid.tile }) }),
      getWeatherManager: () => ({ getCurrentWeatherType: () => weather }),
      getUnitMap: () => ({ getAllUnits: () => [target, ...excluded] }),
    }
    const result = executeAsLocalWar({
      skillCfg: CoSkillCfg.fromJson({ instantManual: { unitAttributes: { conditions, enemyPrimaryAmmo: { offsetPct } } } }),
      player: { getPlayerIndex: () => 1, getWar: () => war },
      skillUserCoGridIndexList: [],
      skillUserCoZoneRadius: 2,
      isFastExecute: true,
    })
    assert.deepEqual(target.offsets, expected)
    assert.deepEqual(result.units, expected.length ? [target] : [])
    for (const unit of excluded) assert.deepEqual(unit.offsets, [])
  }

  // LoadedStateId.AnyState (0) affects both unloaded and loaded enemy units
  {
    const unloadedEnemy = createUnit({ loaded: false })
    const loadedEnemy = createUnit({ loaded: true })
    const war = {
      getGcData: () => ({
        checkIsUnitTypeInCategory: () => true,
        checkIsTileTypeInCategory: () => true,
        checkIsWeatherTypeInCategory: () => true,
      }),
      getTileMap: () => ({ getTile: () => ({ getTileTypeId: () => 1 }) }),
      getWeatherManager: () => ({ getCurrentWeatherType: () => 1 }),
      getUnitMap: () => ({ getAllUnits: () => [unloadedEnemy, loadedEnemy] }),
    }
    const result = executeAsLocalWar({
      skillCfg: CoSkillCfg.fromJson({
        instantManual: {
          unitAttributes: {
            conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 1, weatherCategoryId: 1, unitLoadedStateId: 0 },
            enemyPrimaryAmmo: { offsetPct: -100 },
          },
        },
      }),
      player: { getPlayerIndex: () => 1, getWar: () => war },
      skillUserCoGridIndexList: [],
      skillUserCoZoneRadius: 2,
      isFastExecute: true,
    })
    assert.deepEqual(unloadedEnemy.offsets, [-4])
    assert.deepEqual(loadedEnemy.offsets, [-4])
    assert.deepEqual(result.units, [unloadedEnemy, loadedEnemy])
  }
})
