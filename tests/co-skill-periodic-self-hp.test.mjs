import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'
import { readGameConfigBytes } from './helpers/load-game-config.mjs'

function loadRuntime() {
  const internal = {
    Helpers_Misc: {
      getExisted: value => value,
      createLazyFunc: fn => {
        let called = false
        let cached
        return () => {
          if (!called) {
            called = true
            cached = fn()
          }
          return cached
        }
      },
    },
    Helpers_Team: {
      encodeTeamIndex: teams => teams.reduce((acc, t) => acc | (1 << t), 0),
    },
    Players_Utils_Common: {
      getValidFund: fund => Math.max(0, fund),
    },
    ReplayWar_Model_RwWarBase: {
      RwWarBase: class {},
    },
    Units_Constants: {
      Hp: { Normalizer: 10 },
    },
    Visibilities_Utils: {
      getAllUnitsOnMapVisibleToTeams: (_war, _teams) => new Set(),
      getObserverTeamIndexListForUnitOnMap: () => [1],
    },
    AuxiliaryTypes_ChangedThingsForWarOperation: {
      ChangedThingsForWarOperation: class {
        units = []
        players = []
        addUnit(unit) { this.units.push(unit) }
        addPlayer(player) { this.players.push(player) }
      },
    },
  }

  const internalProxy = new Proxy(internal, {
    get(target, prop) {
      if (prop in target) return target[prop]
      return new Proxy({}, { get: () => () => undefined })
    },
  })

  function load(relPath) {
    const source = readFileSync(new URL(relPath, import.meta.url), 'utf8')
    const compiled = ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS },
    }).outputText
    const exports = {}
    const req = id => {
      if (id.includes('WsUnitStatistics')) {
        return { WsUnitStatistics: { fromJson: x => x } }
      }
      return internalProxy
    }
    vm.runInNewContext(compiled, { exports, require: req })
    return exports
  }

  internal.Turns_Phases_Utils_SortRepairUnits = load('../src/turns/phases/utils/SortRepairUnits.ts')
  internal.CoSkills_Utils_InstantPeriodic_Conditions = load('../src/coSkills/utils/instantPeriodic/Conditions.ts')
  return {
    conditionsHelper: internal.CoSkills_Utils_InstantPeriodic_Conditions,
    recoverUnitByCo: load('../src/turns/phases/utils/RecoverUnitByCo.ts'),
  }
}

function createUnit({
  unitId = 1,
  owner = 1,
  unitType = 1,
  inArea = true,
  tileOwner = 1,
  tileType = 7,
  loaded = false,
  isCoOnboard = false,
  actionState = 0,
  currentHp = 50,
  maxHp = 100,
  productionCost = 10000,
} = {}) {
  return {
    unitId,
    currentHp,
    getUnitId: () => unitId,
    getPlayerIndex: () => owner,
    getUnitTypeId: () => unitType,
    getGridIndex: () => ({
      tileOwner,
      tileType,
      checkIsInsideCoSkillArea: () => inArea,
    }),
    getIsCoOnboard: () => isCoOnboard,
    checkIsMeetLoadedState: state => state === 0 || (state === 1 && !loaded) || (state === 2 && loaded),
    getActionState: () => actionState,
    getMaxHp: () => maxHp,
    getNormalizedMaxHp: () => Math.ceil(maxHp / 10),
    getCurrentHp() { return this.currentHp },
    getNormalizedCurrentHp() { return Math.ceil(this.currentHp / 10) },
    addCurrentHp(delta) { this.currentHp += delta },
    getProductionFinalCost: () => productionCost,
  }
}

function createTurnManager({ units, skills, skillCfgs, fund = 100000 }) {
  const repairedEffects = []
  const unitStats = []
  const player = {
    fund,
    getCoId: () => 11,
    getCoZoneRadius: () => 2,
    getCoCurrentSkills: () => skills,
    getCoGridIndexListOnMap: () => [],
    getFund() { return this.fund },
    setFund(value) { this.fund = value },
    addAndValidateFund(offset) { this.fund += offset },
  }
  const war = {
    getPlayer: () => player,
    getGcData: () => ({
      getCoSkillCfg: id => skillCfgs.get(id),
      checkIsUnitTypeInCategory: (type, category) => category === 1 || type === category,
      checkIsTileTypeInCategory: (type, category) => category === 1 || type === category,
    }),
    getUnitMap: () => ({ getAllUnits: () => units }),
    getTileMap: () => ({
      getTile: grid => ({
        getPlayerIndex: () => grid.tileOwner,
        getTileTypeId: () => grid.tileType,
      }),
    }),
    getGridVisualEffect: () => ({
      showEffectRepair: grid => repairedEffects.push(grid),
    }),
    getWarStatisticsManager: () => ({
      addUnitStatistics: stat => unitStats.push(stat),
    }),
    getPlayerManager: () => ({
      getWatcherTeamIndexesForSelf: () => [1],
    }),
  }
  return {
    player,
    repairedEffects,
    unitStats,
    turnManager: {
      getPlayerIndexInTurn: () => 1,
      getWar: () => war,
    },
  }
}

test('periodic selfHp applies Conditions (timing, category, loadedState, area + CO-onboard exemption), SelfHp filters, sorting, cost, and actOffset=0 rounding', async () => {
  const { recoverUnitByCo: { runAsLocalWar } } = loadRuntime()
  const schema = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/CoSkillCfg.ts', import.meta.url))
  const { CoSkillCfg } = await (await loadModules(schema))(schema)

  // 1. Conditions + SelfHp filters + CO-onboard exemption + repair sorting & fund cap
  const skill1 = CoSkillCfg.fromJson({
    skillId: 1,
    instantPeriodic: {
      unitAttributes: {
        conditions: {
          coSkillAreaTypeId: 2,
          unitCategoryId: 2,
          tileCategoryId: 7,
          unitLoadedStateId: 1,
          timing: 1,
        },
        selfHp: {
          conNeedOwnTile: true,
          conUnitActionStateId: 0,
          actOffset: 3,
          actCostMultiplierPct: 100,
        },
      },
    },
  })

  // Expensive unit (unitId 2, cost 10000) should be repaired before cheaper unit (unitId 1, cost 5000).
  // Fund = 3500: expensive unit repairs 3 HP -> costs 3000 (fund becomes 500);
  // cheaper unit can afford floor(500 * 10 / 5000) = 1 HP -> costs 500 (fund becomes 0).
  const cheapTarget = createUnit({ unitId: 1, unitType: 2, currentHp: 50, productionCost: 5000 })
  const expensiveTarget = createUnit({ unitId: 2, unitType: 2, currentHp: 50, productionCost: 10000 })
  const onboardOutsideArea = createUnit({ unitId: 3, unitType: 2, currentHp: 80, productionCost: 10000, inArea: false, isCoOnboard: true })
  const excluded = [
    createUnit({ unitId: 4, owner: 2, unitType: 2 }),
    createUnit({ unitId: 5, unitType: 3 }),
    createUnit({ unitId: 6, unitType: 2, loaded: true }),
    createUnit({ unitId: 7, unitType: 2, inArea: false, isCoOnboard: false }),
    createUnit({ unitId: 8, unitType: 2, tileType: 8 }),
    createUnit({ unitId: 9, unitType: 2, tileOwner: 0 }),
    createUnit({ unitId: 10, unitType: 2, actionState: 1 }),
  ]

  const run1 = createTurnManager({
    units: [cheapTarget, expensiveTarget, onboardOutsideArea, ...excluded],
    skills: [1],
    skillCfgs: new Map([[1, skill1]]),
    fund: 3500,
  })
  const changed1 = runAsLocalWar(run1.turnManager, 1, false)
  assert.equal(expensiveTarget.getCurrentHp(), 80)
  assert.equal(cheapTarget.getCurrentHp(), 60)
  assert.equal(onboardOutsideArea.getCurrentHp(), 80) // fund exhausted after cheapTarget
  assert.equal(run1.player.getFund(), 0)
  assert.deepEqual(changed1.units.map(u => u.getUnitId()), [2, 1])
  for (const unit of excluded) {
    assert.equal(unit.getCurrentHp(), 50)
  }

  // Verify CO-onboard unit outside skill area recovers when funds are sufficient and non-matching timing is ignored
  const onboardUnit = createUnit({ unitId: 11, unitType: 2, currentHp: 70, inArea: false, isCoOnboard: true })
  const nonOnboardOutside = createUnit({ unitId: 12, unitType: 2, currentHp: 70, inArea: false, isCoOnboard: false })
  const runTimingMismatch = createTurnManager({
    units: [onboardUnit, nonOnboardOutside],
    skills: [1],
    skillCfgs: new Map([[1, skill1]]),
    fund: 10000,
  })
  runAsLocalWar(runTimingMismatch.turnManager, 0, true)
  assert.equal(onboardUnit.getCurrentHp(), 70)

  const runOnboard = createTurnManager({
    units: [onboardUnit, nonOnboardOutside],
    skills: [1],
    skillCfgs: new Map([[1, skill1]]),
    fund: 10000,
  })
  runAsLocalWar(runOnboard.turnManager, 1, true)
  assert.equal(onboardUnit.getCurrentHp(), 100)
  assert.equal(nonOnboardOutside.getCurrentHp(), 70)
  assert.equal(runOnboard.player.getFund(), 7000)

  // 2. actOffset = 0 rounds partial HP up to integer HP at zero cost; full integer HP is untouched
  const skillRoundUp = CoSkillCfg.fromJson({
    skillId: 2,
    instantPeriodic: {
      unitAttributes: {
        conditions: {
          coSkillAreaTypeId: 0,
          unitCategoryId: 1,
          tileCategoryId: 1,
          unitLoadedStateId: 0,
          timing: 0,
        },
        selfHp: {
          actOffset: 0,
          actCostMultiplierPct: 100,
        },
      },
    },
  })
  const partialHpUnit = createUnit({ unitId: 21, currentHp: 85 })
  const integerHpUnit = createUnit({ unitId: 22, currentHp: 80 })
  const runRound = createTurnManager({
    units: [partialHpUnit, integerHpUnit],
    skills: [2],
    skillCfgs: new Map([[2, skillRoundUp]]),
    fund: 1000,
  })
  const changedRound = runAsLocalWar(runRound.turnManager, 0, true)
  assert.equal(partialHpUnit.getCurrentHp(), 90)
  assert.equal(integerHpUnit.getCurrentHp(), 80)
  assert.equal(runRound.player.getFund(), 1000)
  assert.deepEqual(changedRound.units.map(u => u.getUnitId()), [21])

  // 3. Absent actOffset or absent conditions does not recover
  const missingActOffset = CoSkillCfg.fromJson({
    skillId: 3,
    instantPeriodic: {
      unitAttributes: {
        conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 0, timing: 0 },
        selfHp: { actCostMultiplierPct: 0 },
      },
    },
  })
  const missingConditions = CoSkillCfg.fromJson({
    skillId: 4,
    instantPeriodic: {
      unitAttributes: {
        selfHp: { actOffset: 5, actCostMultiplierPct: 0 },
      },
    },
  })
  const untouchedUnit = createUnit({ unitId: 31, currentHp: 50 })
  const runMissing = createTurnManager({
    units: [untouchedUnit],
    skills: [3, 4],
    skillCfgs: new Map([[3, missingActOffset], [4, missingConditions]]),
  })
  runAsLocalWar(runMissing.turnManager, 0, true)
  assert.equal(untouchedUnit.getCurrentHp(), 50)
})

test('all generated configurations migrate selfHpRecovery into instantPeriodic.unitAttributes.{conditions,selfHp}', async () => {
  const fullConfigSchema = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/FullConfig.ts', import.meta.url))
  const coSkillSchema = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/CoSkillCfg.ts', import.meta.url))
  const load = await loadModules(fullConfigSchema)
  const { FullConfig } = await load(fullConfigSchema)
  const { CoSkillCfg } = await load(coSkillSchema)

  const expectedByVersion = {
    A0000000: {
      11000001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 0, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 5, actCostMultiplierPct: 100 } },
      19000002: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 21, tileCategoryId: 1, unitLoadedStateId: 0, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 2, actCostMultiplierPct: 100 } },
      65000001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 0 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 1, actCostMultiplierPct: 0 } },
      65001001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 0 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 1, actCostMultiplierPct: 100 } },
      68000001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 2, actCostMultiplierPct: 100 } },
      68001001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 2, actCostMultiplierPct: 100 } },
      99990027: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 0, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 1, actCostMultiplierPct: 100 } },
    },
    B0000000: {
      11000001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 2, actCostMultiplierPct: 100 } },
      19000002: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 21, tileCategoryId: 1, unitLoadedStateId: 0, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 2, actCostMultiplierPct: 100 } },
      25000001: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 2 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: 0, actOffset: 1, actCostMultiplierPct: 0 } },
      25000101: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 2 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: 0, actOffset: 1, actCostMultiplierPct: 0 } },
      25000201: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 2 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: 0, actOffset: 1, actCostMultiplierPct: 0 } },
      47000001: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 7, unitLoadedStateId: 1, timing: 0 }, selfHp: { conNeedOwnTile: true, conUnitActionStateId: null, actOffset: 1, actCostMultiplierPct: 0 } },
      47000101: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 7, unitLoadedStateId: 1, timing: 0 }, selfHp: { conNeedOwnTile: true, conUnitActionStateId: null, actOffset: 1, actCostMultiplierPct: 0 } },
      47000201: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 7, unitLoadedStateId: 1, timing: 0 }, selfHp: { conNeedOwnTile: true, conUnitActionStateId: null, actOffset: 1, actCostMultiplierPct: 0 } },
      65000001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 0 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 1, actCostMultiplierPct: 0 } },
    },
    B0000001: {
      11000001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 2, actCostMultiplierPct: 100 } },
      11001001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 2, actCostMultiplierPct: 100 } },
      19000002: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 21, tileCategoryId: 1, unitLoadedStateId: 0, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 2, actCostMultiplierPct: 100 } },
      25000001: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 2 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: 0, actOffset: 1, actCostMultiplierPct: 0 } },
      25000101: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 2 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: 0, actOffset: 1, actCostMultiplierPct: 0 } },
      25000201: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 2 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: 0, actOffset: 1, actCostMultiplierPct: 0 } },
      47000001: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 7, unitLoadedStateId: 1, timing: 0 }, selfHp: { conNeedOwnTile: true, conUnitActionStateId: null, actOffset: 1, actCostMultiplierPct: 0 } },
      47000101: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 7, unitLoadedStateId: 1, timing: 0 }, selfHp: { conNeedOwnTile: true, conUnitActionStateId: null, actOffset: 1, actCostMultiplierPct: 0 } },
      47000201: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 7, unitLoadedStateId: 1, timing: 0 }, selfHp: { conNeedOwnTile: true, conUnitActionStateId: null, actOffset: 1, actCostMultiplierPct: 0 } },
      65000001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 0 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 1, actCostMultiplierPct: 0 } },
    },
    B0000002: {
      11000001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 2, actCostMultiplierPct: 100 } },
      11001001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 2, actCostMultiplierPct: 100 } },
      19000002: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 21, tileCategoryId: 1, unitLoadedStateId: 0, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 2, actCostMultiplierPct: 100 } },
      25000001: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 2 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: 0, actOffset: 1, actCostMultiplierPct: 0 } },
      25000101: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 2 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: 0, actOffset: 1, actCostMultiplierPct: 0 } },
      25000201: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 2 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: 0, actOffset: 1, actCostMultiplierPct: 0 } },
      47000001: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 7, unitLoadedStateId: 1, timing: 0 }, selfHp: { conNeedOwnTile: true, conUnitActionStateId: null, actOffset: 1, actCostMultiplierPct: 0 } },
      47000101: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 7, unitLoadedStateId: 1, timing: 0 }, selfHp: { conNeedOwnTile: true, conUnitActionStateId: null, actOffset: 1, actCostMultiplierPct: 0 } },
      47000201: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 7, unitLoadedStateId: 1, timing: 0 }, selfHp: { conNeedOwnTile: true, conUnitActionStateId: null, actOffset: 1, actCostMultiplierPct: 0 } },
      65000001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 0 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 1, actCostMultiplierPct: 0 } },
    },
    B0000003: {
      11000001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 2, actCostMultiplierPct: 100 } },
      11001001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 2, actCostMultiplierPct: 100 } },
      11002001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 2, actCostMultiplierPct: 100 } },
      19000002: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 21, tileCategoryId: 1, unitLoadedStateId: 0, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 2, actCostMultiplierPct: 100 } },
      25000001: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 2 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: 0, actOffset: 1, actCostMultiplierPct: 0 } },
      25000101: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 2 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: 0, actOffset: 1, actCostMultiplierPct: 0 } },
      25000201: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 2 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: 0, actOffset: 1, actCostMultiplierPct: 0 } },
      47000001: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 7, unitLoadedStateId: 1, timing: 0 }, selfHp: { conNeedOwnTile: true, conUnitActionStateId: null, actOffset: 1, actCostMultiplierPct: 0 } },
      47000101: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 7, unitLoadedStateId: 1, timing: 0 }, selfHp: { conNeedOwnTile: true, conUnitActionStateId: null, actOffset: 1, actCostMultiplierPct: 0 } },
      47000201: { conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 7, unitLoadedStateId: 1, timing: 0 }, selfHp: { conNeedOwnTile: true, conUnitActionStateId: null, actOffset: 1, actCostMultiplierPct: 0 } },
      65000001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 0 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 1, actCostMultiplierPct: 0 } },
    },
    C0000000: {
      11000001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 0, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 5, actCostMultiplierPct: 100 } },
      19000002: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 21, tileCategoryId: 1, unitLoadedStateId: 0, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 2, actCostMultiplierPct: 100 } },
      65000001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 0 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 1, actCostMultiplierPct: 0 } },
      68000001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 2, actCostMultiplierPct: 100 } },
    },
    D0000000: {
      11000001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 0, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 5, actCostMultiplierPct: 100 } },
      19000002: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 21, tileCategoryId: 1, unitLoadedStateId: 0, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 2, actCostMultiplierPct: 100 } },
      65000001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 0 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 1, actCostMultiplierPct: 0 } },
      68000001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 1 }, selfHp: { conNeedOwnTile: null, conUnitActionStateId: null, actOffset: 2, actCostMultiplierPct: 100 } },
    },
  }

  for (const [version, expectedSkills] of Object.entries(expectedByVersion)) {
    const config = FullConfig.decode(readGameConfigBytes(version))
    const effects = config.getCoSkill().filter(skill => skill.getInstantPeriodic()?.getUnitAttributes()?.getSelfHp())
    assert.deepEqual(
      Array.from(effects, e => e.getSkillId()),
      Object.keys(expectedSkills).map(Number),
    )

    for (const rawSkill of effects) {
      const skill = CoSkillCfg.decode(rawSkill.encode())
      const expected = expectedSkills[skill.getSkillId()]
      const attributes = skill.getInstantPeriodic().getUnitAttributes()
      const cond = attributes.getConditions()
      assert.equal(cond.getCoSkillAreaTypeId(), expected.conditions.coSkillAreaTypeId)
      assert.equal(cond.getUnitCategoryId(), expected.conditions.unitCategoryId)
      assert.equal(cond.getTileCategoryId(), expected.conditions.tileCategoryId)
      assert.equal(cond.getUnitLoadedStateId(), expected.conditions.unitLoadedStateId)
      assert.equal(cond.getTiming(), expected.conditions.timing)

      const selfHp = attributes.getSelfHp()
      assert.equal(selfHp.getConNeedOwnTile() ?? null, expected.selfHp.conNeedOwnTile)
      assert.equal(selfHp.getConUnitActionStateId() ?? null, expected.selfHp.conUnitActionStateId)
      assert.equal(selfHp.checkHasActOffset(), true)
      assert.equal(selfHp.getActOffset(), expected.selfHp.actOffset)
      assert.equal(selfHp.getActCostMultiplierPct(), expected.selfHp.actCostMultiplierPct)
    }
  }
})
