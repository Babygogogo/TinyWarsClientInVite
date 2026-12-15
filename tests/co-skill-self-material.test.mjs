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
  return load('SelfMaterial')
}

function createUnit({
  owner = 1,
  unitType = 1,
  inArea = true,
  tile = 2,
  loaded = false,
  isCoOnboard = false,
  maxBuildMaterial = null,
  currentBuildMaterial = 0,
  maxProduceMaterial = null,
  currentProduceMaterial = 0,
} = {}) {
  return {
    buildMaterialHistory: [],
    produceOffsetHistory: [],
    flushCount: 0,
    getPlayerIndex: () => owner,
    getUnitTypeId: () => unitType,
    getGridIndex: () => ({ tile, checkIsInsideCoSkillArea: () => inArea }),
    getIsCoOnboard: () => isCoOnboard,
    checkIsMeetLoadedState: state => state === 0 || (state === 1 && !loaded) || (state === 2 && loaded),
    getMaxBuildMaterial: () => maxBuildMaterial,
    getCurrentBuildMaterial: () => currentBuildMaterial,
    setCurrentBuildMaterial(material) { this.buildMaterialHistory.push(material) },
    getMaxProduceMaterial: () => maxProduceMaterial,
    getCurrentProduceMaterial: () => currentProduceMaterial,
    addAndValidateCurrentProduceMaterial(offset) { this.produceOffsetHistory.push(offset) },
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

test('manual self material uses shared conditions, updates build and produce materials, and respects CO onboard exemption', async () => {
  const { executeAsLocalWar } = loadExecutor()
  const schema = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/CoSkillCfg.ts', import.meta.url))
  const { CoSkillCfg } = await (await loadModules(schema))(schema)

  const conditions = { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 2, weatherCategoryId: 3, unitLoadedStateId: 1 }

  // Build material:
  // Positive uses maxBuildMaterial base and clamps to maxBuildMaterial (1 + floor(5*50/100) = 3; 1 + 5 clamped to 5)
  // Negative uses currentBuildMaterial base and clamps to 0 (floor(2*(100-50)/100) = 1; floor(2*(100-120)/100) clamped to 0)
  // Produce material:
  // Positive passes maxProduceMaterial * offsetPct / 100
  // Negative passes currentProduceMaterial * offsetPct / 100
  for (const [offsetPct, weather, expectedBuild, expectedProduceOffset] of [
    [50, 3, [3], [2.5]],
    [100, 3, [5], [5]],
    [-50, 3, [1], [-1]],
    [-120, 3, [0], [-2.4]],
    [50, 1, [], []],
    [undefined, 3, [], []],
  ]) {
    const buildTarget = createUnit({ maxBuildMaterial: 5, currentBuildMaterial: offsetPct != null && offsetPct < 0 ? 2 : 1 })
    const produceTarget = createUnit({ maxProduceMaterial: 5, currentProduceMaterial: 2 })
    const bothTarget = createUnit({
      maxBuildMaterial: 5,
      currentBuildMaterial: offsetPct != null && offsetPct < 0 ? 2 : 1,
      maxProduceMaterial: 5,
      currentProduceMaterial: 2,
    })
    const onboardOutsideArea = createUnit({ inArea: false, isCoOnboard: true, maxBuildMaterial: 5, currentBuildMaterial: offsetPct != null && offsetPct < 0 ? 2 : 1 })
    const excluded = [
      createUnit({ owner: 2, maxBuildMaterial: 5, currentBuildMaterial: 1 }),
      createUnit({ unitType: 2, maxBuildMaterial: 5, currentBuildMaterial: 1 }),
      createUnit({ inArea: false, isCoOnboard: false, maxBuildMaterial: 5, currentBuildMaterial: 1 }),
      createUnit({ tile: 1, maxBuildMaterial: 5, currentBuildMaterial: 1 }),
      createUnit({ loaded: true, maxBuildMaterial: 5, currentBuildMaterial: 1 }),
      createUnit({ maxBuildMaterial: null, maxProduceMaterial: null }),
    ]
    const war = createWar({ units: [buildTarget, produceTarget, bothTarget, onboardOutsideArea, ...excluded], weather })
    const skillCfg = CoSkillCfg.fromJson(
      offsetPct === undefined
        ? { instantManual: { unitAttributes: { conditions } } }
        : { instantManual: { unitAttributes: { conditions, selfMaterial: { offsetPct } } } },
    )
    const result = executeAsLocalWar({
      skillCfg,
      player: { getPlayerIndex: () => 1, getWar: () => war },
      skillUserCoGridIndexList: [],
      skillUserCoZoneRadius: 2,
      isFastExecute: true,
    })
    assert.deepEqual(buildTarget.buildMaterialHistory, expectedBuild)
    assert.deepEqual(buildTarget.produceOffsetHistory, [])
    assert.deepEqual(produceTarget.buildMaterialHistory, [])
    assert.deepEqual(produceTarget.produceOffsetHistory, expectedProduceOffset)
    assert.deepEqual(bothTarget.buildMaterialHistory, expectedBuild)
    assert.deepEqual(bothTarget.produceOffsetHistory, expectedProduceOffset)
    assert.deepEqual(onboardOutsideArea.buildMaterialHistory, expectedBuild)
    assert.deepEqual(result.units, expectedBuild.length ? [buildTarget, produceTarget, bothTarget, bothTarget, onboardOutsideArea] : [])
    assert.equal(buildTarget.flushCount, 0)
    assert.equal(produceTarget.flushCount, 0)
    assert.equal(bothTarget.flushCount, 0)
    for (const unit of excluded) {
      assert.deepEqual(unit.buildMaterialHistory, [])
      assert.deepEqual(unit.produceOffsetHistory, [])
    }
  }

  // LoadedStateId.AnyState (0) affects both unloaded and loaded self units, and isFastExecute=false flushes view
  {
    const unloadedUnit = createUnit({ loaded: false, maxBuildMaterial: 5, currentBuildMaterial: 1 })
    const loadedUnit = createUnit({ loaded: true, maxProduceMaterial: 4, currentProduceMaterial: 1 })
    const war = createWar({ units: [unloadedUnit, loadedUnit], weather: 3 })
    const result = executeAsLocalWar({
      skillCfg: CoSkillCfg.fromJson({
        instantManual: {
          unitAttributes: {
            conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 2, weatherCategoryId: 3, unitLoadedStateId: 0 },
            selfMaterial: { offsetPct: 100 },
          },
        },
      }),
      player: { getPlayerIndex: () => 1, getWar: () => war },
      skillUserCoGridIndexList: [],
      skillUserCoZoneRadius: 2,
      isFastExecute: false,
    })
    assert.deepEqual(unloadedUnit.buildMaterialHistory, [5])
    assert.deepEqual(loadedUnit.produceOffsetHistory, [4])
    assert.equal(unloadedUnit.flushCount, 1)
    assert.equal(loadedUnit.flushCount, 1)
    assert.deepEqual(result.units, [unloadedUnit, loadedUnit])
  }
})
