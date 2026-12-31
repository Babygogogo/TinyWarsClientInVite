import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'
import { readGameConfigBytes } from './helpers/load-game-config.mjs'

const runtime = (async () => {
  const loader = await loadModules(fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/FullConfig.ts', import.meta.url)))
  const schema = name => loader(fileURLToPath(new URL(`../src/proto/schema/CommonProto/${name}.ts`, import.meta.url)))
  const proto = {}
  for (const name of [
    'Config/FullConfig',
    'Config/CoSkillCfg',
    'Config/CoSkillCfg/Persistent/SelfUnitCommonAttributes',
    'Config/CoSkillCfg/Persistent/SelfTileCommonAttributes',
    'Structure/GridIndex',
  ]) {
    Object.assign(proto, await schema(name))
  }

  const internal = {
    Helpers_Misc: {
      getExisted(value) {
        assert.notEqual(value, undefined)
        assert.notEqual(value, null)
        return value
      },
      createLazyFunc: fn => {
        let value
        return () => value ??= fn()
      },
    },
  }

  function loadSource(filename) {
    const source = readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), 'utf8')
    const compiled = ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS },
    }).outputText
    const context = {
      exports: {},
      require(specifier) {
        if (/\/internal(?:\.ts)?$/.test(specifier)) return internal
        assert.match(specifier, /\/proto\//)
        return proto
      },
    }
    vm.runInNewContext(compiled, context)
    return context.exports
  }

  for (const [name, filename] of Object.entries({
    Helpers_Collection: 'helpers/Collection',
    CoSkills_Constants: 'coSkills/Constants',
    Geometries_Constants: 'geometries/Constants',
    Units_Constants: 'units/Constants',
    Weathers_Constants: 'weathers/Constants',
    Tiles_Constants_Common: 'tiles/constants/Common',
    Numbers_Constants: 'numbers/Constants',
    Cos_Constants: 'cos/Constants',
    Numbers_Utils: 'numbers/Utils',
    AuxiliaryTypes_GridIndex: 'auxiliaryTypes/GridIndex',
    GameConfigs_GameConfig: 'gameConfigs/GameConfig',
    CoSkills_Utils_Persistent_SelfTileCommonAttributes_Conditions: 'coSkills/utils/persistent/selfTileCommonAttributes/Conditions',
    CoSkills_Utils_Persistent_SelfTileCommonAttributes_RepairAmounts: 'coSkills/utils/persistent/selfTileCommonAttributes/RepairAmounts',
    CoSkills_Utils_Persistent_SelfTileCommonAttributes_RepairCosts: 'coSkills/utils/persistent/selfTileCommonAttributes/RepairCosts',
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_Conditions: 'coSkills/utils/persistent/selfUnitCommonAttributes/Conditions',
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_RepairAmounts: 'coSkills/utils/persistent/selfUnitCommonAttributes/RepairAmounts',
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_RepairCosts: 'coSkills/utils/persistent/selfUnitCommonAttributes/RepairCosts',
    Units_Utils_Common: 'units/utils/Common',
    Locations_Utils: 'locations/Utils',
    Tiles_Utils_Common: 'tiles/utils/Common',
    Units_Unit: 'units/Unit',
    Tiles_Tile: 'tiles/Tile',
  })) {
    internal[name] = loadSource(filename)
  }

  const { FullConfig, CoSkillCfg, SelfUnitCommonAttributes, SelfTileCommonAttributes } = proto
  const raw = FullConfig.decode(readGameConfigBytes('D0000000'))
  const gameConfig = new internal.GameConfigs_GameConfig.GameConfig('D0000000', raw)
  return { internal, gameConfig, raw, FullConfig, CoSkillCfg, SelfUnitCommonAttributes, SelfTileCommonAttributes }
})()

function categoryFixture(categories, types, getId, matches) {
  for (const category of categories) {
    const id = getId(category)
    const included = types.find(type => matches(type, id))
    const excluded = types.find(type => !matches(type, id))
    if (included != null && excluded != null) return { id, included, excluded }
  }
  throw new Error('Could not find a non-trivial category')
}

test('SelfTileCommonAttributes.RepairCosts.percentageOffset stacks additively including free and unclamped negative costs', async () => {
  const { internal, gameConfig, raw, CoSkillCfg } = await runtime
  const tile = categoryFixture(raw.getTileCategory(), raw.getTileTemplate().map(c => c.getTileTypeId()),
    c => c.getTileCategoryId(), (type, id) => gameConfig.checkIsTileTypeInCategory(type, id))
  const weather = categoryFixture(raw.getWeatherCategory(), raw.getWeather().map(c => c.getWeatherTypeId()),
    c => c.getWeatherCategoryId(), (type, id) => gameConfig.checkIsWeatherTypeInCategory(type, id))
  const conditions = {
    coSkillAreaTypeId: internal.CoSkills_Constants.AreaTypeId.Zone,
    tileCategoryId: tile.id,
    weatherCategoryId: weather.id,
  }
  const skills = [
    { repairAmounts: { offset: 3 } },
    { repairAmounts: { offset: -1 }, repairCosts: { percentageOffset: -50 } },
    { repairCosts: { percentageOffset: -20 } },
    { repairCosts: { percentageOffset: -30 } },
    { repairCosts: { percentageOffset: -50 } },
    { repairCosts: { percentageOffset: 25 } },
  ].map(effect => CoSkillCfg.decode(CoSkillCfg.fromJson({
    persistent: { selfTileCommonAttributes: { conditions, ...effect } },
  }).encode()))
  const config = Object.assign(Object.create(gameConfig), { getCoSkillCfg: id => skills[id] })
  const GridIndex = internal.AuxiliaryTypes_GridIndex.GridIndex
  const origin = new GridIndex(0, 0)
  let tileTypeId = tile.included
  let weatherTypeId = weather.included
  let gridIndex = new GridIndex(1, 0)
  let fund = 10000
  let ids = [0, 1, 2, 99]
  const player = {
    getCoCurrentSkills: () => ids,
    getCoZoneRadius: () => 1,
    getCoGridIndexListOnMap: () => [origin],
    getFund: () => fund,
  }
  const repairingTile = Object.assign(Object.create(internal.Tiles_Tile.Tile.prototype), {
    getPlayer: () => player,
    getGameConfig: () => config,
    getGridIndex: () => gridIndex,
    getTileTypeId: () => tileTypeId,
    getTeamIndex: () => 1,
    getRepairNormalizedHp: () => 2,
    checkCanRepairOrSupplyUnitType: () => true,
    getWar: () => ({ getWeatherManager: () => ({ getCurrentWeatherType: () => weatherTypeId }) }),
  })
  const unit = {
    getTeamIndex: () => 1,
    getUnitTypeId: () => 1,
    getNormalizedMaxHp: () => 10,
    getCurrentHp: () => 10,
    getProductionFinalCost: () => 10000,
    getPlayer: () => player,
  }

  const checkModifier = (amountModifier, costMultiplierPct) => {
    const actual = repairingTile.getNormalizedRepairAmountAndCostModifier()
    assert.equal(actual.amountModifier, amountModifier)
    assert.equal(actual.costMultiplierPct, costMultiplierPct)
  }
  const checkRepair = (hp, cost) => {
    const actual = repairingTile.getRepairHpAndCostForUnit(unit)
    assert.equal(actual.hp, hp)
    assert.equal(actual.cost, cost)
  }

  // 100 + (-50) + (-20) = 30% -> 4 HP costs 1200
  checkModifier(2, 30)
  checkRepair(40, 1200)

  // Non-matching tile, weather, and outside CO zone fall back to 100%
  tileTypeId = tile.excluded
  checkRepair(20, 2000)
  tileTypeId = tile.included
  weatherTypeId = weather.excluded
  checkRepair(20, 2000)
  weatherTypeId = weather.included
  gridIndex = new GridIndex(2, 0)
  checkRepair(20, 2000)
  gridIndex = origin

  // Positive + negative stacking: 100 - 50 - 20 + 25 = 55% -> 4 HP costs 2200
  ids = [0, 1, 2, 5]
  checkModifier(2, 55)
  checkRepair(40, 2200)

  // Exact -100% -> free repair even with 0 fund
  fund = 0
  ids = [0, 1, 2, 3]
  checkModifier(2, 0)
  checkRepair(40, 0)

  // Below -100% -> unclamped negative cost (gains funds) even with 0 fund
  ids = [0, 1, 2, 3, 4]
  checkModifier(2, -50)
  checkRepair(40, -2000)

  // Helper checks (null / empty / 0 / non-zero / unmatched)
  const { getPercentageOffset } = internal.CoSkills_Utils_Persistent_SelfTileCommonAttributes_RepairCosts
  const args = {
    gameConfig,
    tileTypeId,
    weatherTypeId,
    gridIndex,
    coZoneRadius: 1,
    getCoGridIndexArrayOnMap: () => [origin],
  }
  const cfg = i => skills[i].getPersistent().getSelfTileCommonAttributes()
  assert.equal(getPercentageOffset({ ...args, cfg: null }), null)
  assert.equal(getPercentageOffset({ ...args, cfg: cfg(0) }), null)
  assert.equal(getPercentageOffset({ ...args, cfg: cfg(3) }), -30)
  assert.equal(getPercentageOffset({ ...args, cfg: cfg(5) }), 25)
  assert.equal(getPercentageOffset({ ...args, cfg: cfg(3), tileTypeId: tile.excluded }), null)
  for (const repairCosts of [{}, { percentageOffset: 0 }]) {
    const empty = CoSkillCfg.fromJson({
      persistent: { selfTileCommonAttributes: { conditions, repairCosts } },
    }).getPersistent().getSelfTileCommonAttributes()
    assert.equal(getPercentageOffset({ ...args, cfg: empty }), null)
  }
})

test('SelfUnitCommonAttributes.RepairCosts.percentageOffset stacks additively with conditions, CO onboard exemption, and negative costs', async () => {
  const { internal, gameConfig, raw, CoSkillCfg, SelfUnitCommonAttributes } = await runtime
  const unitCategory = categoryFixture(raw.getUnitCategory(), raw.getUnitTemplate().map(c => c.getUnitTypeId()),
    c => c.getUnitCategoryId(), (type, id) => gameConfig.checkIsUnitTypeInCategory(type, id))
  const tileCategory = categoryFixture(raw.getTileCategory(), raw.getTileTemplate().map(c => c.getTileTypeId()),
    c => c.getTileCategoryId(), (type, id) => gameConfig.checkIsTileTypeInCategory(type, id))
  const weather = categoryFixture(raw.getWeatherCategory(), raw.getWeather().map(c => c.getWeatherTypeId()),
    c => c.getWeatherCategoryId(), (type, id) => gameConfig.checkIsWeatherTypeInCategory(type, id))
  const conditions = {
    coSkillAreaTypeId: internal.CoSkills_Constants.AreaTypeId.Zone,
    unitCategoryId: unitCategory.id,
    tileCategoryId: tileCategory.id,
    weatherCategoryId: weather.id,
  }
  const origin = new internal.AuxiliaryTypes_GridIndex.GridIndex(0, 0)
  const effects = [
    { repairAmounts: { offset: 3 } },
    { repairAmounts: { offset: -1 }, repairCosts: { percentageOffset: -50 } },
    { repairCosts: { percentageOffset: -20 } },
    { repairCosts: { percentageOffset: -60 } },
    { repairCosts: { percentageOffset: 40 } },
  ]
  const skills = effects.map(effect => CoSkillCfg.decode(CoSkillCfg.fromJson({
    persistent: {
      selfUnitCommonAttributes: { conditions, ...effect },
      selfTileCommonAttributes: {
        conditions: { coSkillAreaTypeId: 2, tileCategoryId: 1, weatherCategoryId: 1 },
        repairAmounts: { offset: 9 },
        repairCosts: { percentageOffset: -75 },
      },
    },
  }).encode()))
  const config = Object.assign(Object.create(gameConfig), { getCoSkillCfg: id => skills[id] })
  let skillIds = [0, 1, 2, 99]
  let fund = 10000
  const player = {
    getCoCurrentSkills: () => skillIds,
    getCoZoneRadius: () => 1,
    getCoGridIndexListOnMap: () => [origin],
    getFund: () => fund,
  }
  const loadedUnit = {
    getLoaderUnitId: () => 10,
    checkIsFullHp: () => false,
    getNormalizedMaxHp: () => 10,
    getNormalizedCurrentHp: () => 1,
    getCurrentHp: () => 10,
    getProductionFinalCost: () => 10000,
    getPlayer: () => player,
    getUnitTypeId: () => unitCategory.excluded,
  }

  let args, repairingUnit
  for (const unitTypeId of [unitCategory.excluded, unitCategory.included]) {
    for (const tileTypeId of [tileCategory.excluded, tileCategory.included]) {
      for (const weatherTypeId of [weather.excluded, weather.included]) {
        for (const isCoOnboard of [false, true]) {
          for (const distance of [0, 1, 2]) {
            const gridIndex = new internal.AuxiliaryTypes_GridIndex.GridIndex(distance, 0)
            args = {
              gameConfig: config,
              unitTypeId,
              tileTypeId,
              weatherTypeId,
              isCoOnboard,
              gridIndex,
              coZoneRadius: 1,
              getCoGridIndexArrayOnMap: () => [origin],
            }
            repairingUnit = Object.assign(Object.create(internal.Units_Unit.Unit.prototype), {
              getPlayer: () => player,
              getGcData: () => config,
              getGridIndex: () => gridIndex,
              getUnitTypeId: () => unitTypeId,
              getIsCoOnboard: () => isCoOnboard,
              getUnitId: () => 10,
              getNormalizedRepairHpForLoadedUnit: () => 2,
              getWar: () => ({
                getTileMap: () => ({ getTile: actual => {
                  assert.equal(actual, gridIndex)
                  return { getTileTypeId: () => tileTypeId }
                } }),
                getWeatherManager: () => ({ getCurrentWeatherType: () => weatherTypeId }),
              }),
            })
            const matches = unitTypeId === unitCategory.included
              && tileTypeId === tileCategory.included
              && weatherTypeId === weather.included
              && (isCoOnboard || distance <= 1)
            const result = repairingUnit.getNormalizedRepairAmountAndCostModifier()
            assert.equal(result.amountModifier, matches ? 2 : 0)
            assert.equal(result.costMultiplierPct, matches ? 30 : 100)
            const repair = repairingUnit.getRepairHpAndCostForLoadedUnit(loadedUnit)
            assert.equal(repair.hp, matches ? 40 : 20)
            assert.equal(repair.cost, matches ? 1200 : 2000)
          }
        }
      }
    }
  }

  const checkUnitRepair = (hp, cost) => {
    const actual = repairingUnit.getRepairHpAndCostForLoadedUnit(loadedUnit)
    assert.equal(actual.hp, hp)
    assert.equal(actual.cost, cost)
  }

  // Positive + negative stacking: 100 - 50 - 20 + 40 = 70%
  skillIds = [0, 1, 2, 4]
  assert.equal(repairingUnit.getNormalizedRepairAmountAndCostModifier().costMultiplierPct, 70)
  checkUnitRepair(40, 2800)

  // Below -100% -> unclamped negative cost even with 0 fund: 100 - 50 - 20 - 60 = -30%
  fund = 0
  skillIds = [0, 1, 2, 3]
  assert.equal(repairingUnit.getNormalizedRepairAmountAndCostModifier().costMultiplierPct, -30)
  checkUnitRepair(40, -1200)

  // Exact -100% -> free repair even with 0 fund: 100 - 50 - 50 = 0%, amount = 2 + 3 - 1 - 1 = 3
  skillIds = [0, 1, 1]
  assert.equal(repairingUnit.getNormalizedRepairAmountAndCostModifier().costMultiplierPct, 0)
  checkUnitRepair(30, 0)

  const { getPercentageOffset } = internal.CoSkills_Utils_Persistent_SelfUnitCommonAttributes_RepairCosts
  for (const cfg of [
    null,
    undefined,
    SelfUnitCommonAttributes.fromJson({ conditions }),
    SelfUnitCommonAttributes.fromJson({ conditions, repairCosts: {} }),
    SelfUnitCommonAttributes.fromJson({ conditions, repairCosts: { percentageOffset: 0 } }),
    SelfUnitCommonAttributes.fromJson({ repairCosts: { percentageOffset: -50 } }),
  ]) {
    assert.equal(getPercentageOffset({ ...args, cfg }), null)
  }
  for (const offset of [undefined, 0, -150, -50, 50]) {
    const cfg = SelfUnitCommonAttributes.decode(SelfUnitCommonAttributes.fromJson({
      conditions,
      repairCosts: { percentageOffset: offset },
    }).encode())
    assert.equal(getPercentageOffset({ ...args, cfg }), (offset == null || offset === 0) ? null : offset)
    assert.equal(getPercentageOffset({ ...args, cfg, tileTypeId: tileCategory.excluded }), null)
  }
})
