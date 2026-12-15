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
  return load('SelfPromotion')
}

function createUnit({
  owner = 1,
  unitType = 1,
  inArea = true,
  tile = 2,
  loaded = false,
  isCoOnboard = false,
  promotion = 1,
} = {}) {
  return {
    promotion,
    flushCount: 0,
    getPlayerIndex: () => owner,
    getUnitTypeId: () => unitType,
    getGridIndex: () => ({ tile, checkIsInsideCoSkillArea: () => inArea }),
    getIsCoOnboard: () => isCoOnboard,
    checkIsMeetLoadedState: state => state === 0 || (state === 1 && !loaded) || (state === 2 && loaded),
    getCurrentPromotion() { return this.promotion },
    setCurrentPromotion(value) { this.promotion = value },
    flushDataToView() { this.flushCount += 1 },
  }
}

function createWar({ units, weather = 3, maxPromotion = 3 }) {
  return {
    getGcData: () => ({
      getUnitMaxPromotion: () => maxPromotion,
      checkIsUnitTypeInCategory: (type, category) => type === category,
      checkIsTileTypeInCategory: (type, category) => type === category,
      checkIsWeatherTypeInCategory: (type, category) => type === category,
    }),
    getTileMap: () => ({ getTile: grid => ({ getTileTypeId: () => grid.tile }) }),
    getWeatherManager: () => ({ getCurrentWeatherType: () => weather }),
    getUnitMap: () => ({ getAllUnits: () => units }),
  }
}

test('manual self promotion uses shared conditions, respects conIsCoOnboard, clamps actOffset, and handles fast execute', async () => {
  const { executeAsLocalWar } = loadExecutor()
  const schema = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/CoSkillCfg.ts', import.meta.url))
  const { CoSkillCfg } = await (await loadModules(schema))(schema)

  const conditions = { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 2, weatherCategoryId: 3, unitLoadedStateId: 1 }

  for (const [conIsCoOnboard, actOffset, weather, isFastExecute, expectedNonOnboard, expectedOnboard] of [
    [undefined, 5, 3, false, 3, 3],
    [true, -3, 3, true, 1, 0],
    [false, 1, 3, false, 2, 1],
    [undefined, 2, 1, false, 1, 1],
  ]) {
    const nonOnboardTarget = createUnit({ promotion: 1, isCoOnboard: false })
    const onboardTarget = createUnit({ promotion: 1, inArea: false, isCoOnboard: true })
    const excluded = [
      createUnit({ owner: 2, promotion: 1 }),
      createUnit({ unitType: 2, promotion: 1 }),
      createUnit({ inArea: false, isCoOnboard: false, promotion: 1 }),
      createUnit({ tile: 1, promotion: 1 }),
      createUnit({ loaded: true, promotion: 1 }),
    ]
    const war = createWar({ units: [nonOnboardTarget, onboardTarget, ...excluded], weather, maxPromotion: 3 })
    const selfPromotion = conIsCoOnboard === undefined ? { actOffset } : { conIsCoOnboard, actOffset }
    const skillCfg = CoSkillCfg.fromJson({
      instantManual: {
        unitAttributes: {
          conditions,
          selfPromotion,
        },
      },
    })

    const result = executeAsLocalWar({
      skillCfg,
      player: { getPlayerIndex: () => 1, getWar: () => war },
      skillUserCoGridIndexList: [],
      skillUserCoZoneRadius: 2,
      isFastExecute,
    })

    assert.equal(nonOnboardTarget.getCurrentPromotion(), expectedNonOnboard)
    assert.equal(onboardTarget.getCurrentPromotion(), expectedOnboard)

    const expectedUnits = []
    if (weather === 3) {
      if (conIsCoOnboard !== true) expectedUnits.push(nonOnboardTarget)
      if (conIsCoOnboard !== false) expectedUnits.push(onboardTarget)
    }
    assert.deepEqual(result.units, expectedUnits)
    for (const unit of expectedUnits) {
      assert.equal(unit.flushCount, isFastExecute ? 0 : 1)
    }
    for (const unit of excluded) {
      assert.equal(unit.getCurrentPromotion(), 1)
      assert.equal(unit.flushCount, 0)
    }
  }

  // LoadedStateId.AnyState (0) affects both unloaded and loaded self units, and missing selfPromotion / actOffset / conditions skips execution
  {
    const unloadedUnit = createUnit({ loaded: false, promotion: 0 })
    const loadedUnit = createUnit({ loaded: true, promotion: 2 })
    const war = createWar({ units: [unloadedUnit, loadedUnit], weather: 3, maxPromotion: 3 })
    const result = executeAsLocalWar({
      skillCfg: CoSkillCfg.fromJson({
        instantManual: {
          unitAttributes: {
            conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 2, weatherCategoryId: 3, unitLoadedStateId: 0 },
            selfPromotion: { actOffset: 2 },
          },
        },
      }),
      player: { getPlayerIndex: () => 1, getWar: () => war },
      skillUserCoGridIndexList: [],
      skillUserCoZoneRadius: 2,
      isFastExecute: false,
    })
    assert.equal(unloadedUnit.getCurrentPromotion(), 2)
    assert.equal(loadedUnit.getCurrentPromotion(), 3)
    assert.deepEqual(result.units, [unloadedUnit, loadedUnit])

    for (const cfgJson of [
      { instantManual: { unitAttributes: { conditions } } },
      { instantManual: { unitAttributes: { conditions, selfPromotion: { conIsCoOnboard: true } } } },
      { instantManual: { unitAttributes: { selfPromotion: { actOffset: 2 } } } },
    ]) {
      const unit = createUnit({ promotion: 1 })
      const res = executeAsLocalWar({
        skillCfg: CoSkillCfg.fromJson(cfgJson),
        player: { getPlayerIndex: () => 1, getWar: () => createWar({ units: [unit] }) },
        skillUserCoGridIndexList: [],
        skillUserCoZoneRadius: 2,
        isFastExecute: true,
      })
      assert.equal(unit.getCurrentPromotion(), 1)
      assert.deepEqual(res.units, [])
    }
  }
})
