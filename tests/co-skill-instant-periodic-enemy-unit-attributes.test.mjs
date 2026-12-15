import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'

const runtime = (async () => {
  const module = await loadModules(fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/FullConfig.ts', import.meta.url)))
  const proto = {}
  for (const name of [
    'Config/FullConfig',
    'Config/CoSkillCfg',
    'Config/CoSkillCfg/InstantPeriodic',
    'Config/CoSkillCfg/InstantPeriodic/EnemyUnitAttributes',
    'Config/CoSkillCfg/InstantPeriodic/EnemyUnitAttributes/Conditions',
    'Config/CoSkillCfg/InstantPeriodic/EnemyUnitAttributes/Hp',
    'WarSerialization/WsUnitStatistics',
  ]) {
    Object.assign(proto, await module(fileURLToPath(new URL(`../src/proto/schema/CommonProto/${name}.ts`, import.meta.url))))
  }
  const internal = {
    Helpers_Misc: {
      getExisted(value) { assert.notEqual(value, null); assert.notEqual(value, undefined); return value },
      createLazyFunc: fn => { let value; return () => value ??= fn() },
      newError: (msg, code) => new Error(`${code ?? ''}:${msg}`),
    },
    Helpers_Collection: {
      createRange: (start, end, step = 1) => {
        const arr = []
        for (let i = start; i < end; i += step) arr.push(i)
        return arr
      },
    },
    Helpers_Team: {
      encodeTeamIndex: list => list.reduce((acc, idx) => acc | (1 << idx), 0),
    },
    ReplayWar_Model_RwWarBase: {
      RwWarBase: class RwWarBase {},
    },
    Visibilities_Utils: {
      getAllUnitsOnMapVisibleToTeams: (war) => war._visibleUnits ?? new Set(),
      getObserverTeamIndexListForUnitOnMap: ({ war, gridIndex }) => war._observerTeams?.(gridIndex) ?? [1, 2],
    },
  }
  for (const [name, filename] of Object.entries({
    CoSkills_Constants: 'coSkills/Constants',
    Geometries_Constants: 'geometries/Constants',
    Numbers_Constants: 'numbers/Constants',
    Numbers_Utils: 'numbers/Utils',
    AuxiliaryTypes_GridIndex: 'auxiliaryTypes/GridIndex',
    AuxiliaryTypes_ChangedThingsForWarOperation: 'auxiliaryTypes/ChangedThingsForWarOperation',
    Units_Constants: 'units/Constants',
    CoSkills_Utils_InstantPeriodic_Conditions: 'coSkills/utils/instantPeriodic/Conditions',
    Turns_Phases_Utils_SortRepairUnits: 'turns/phases/utils/SortRepairUnits',
    Turns_Phases_Utils_RecoverUnitByCo: 'turns/phases/utils/RecoverUnitByCo',
  })) {
    const compiled = ts.transpileModule(readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } }).outputText
    const context = {
      exports: {},
      require(specifier) {
        if (specifier.endsWith('/internal.ts') || specifier.endsWith('/internal')) return internal
        assert.match(specifier, /\/proto\//)
        return proto
      },
    }
    vm.runInNewContext(compiled, context)
    internal[name] = context.exports
  }
  return { internal, ...proto }
})()

const matches = (type, category) => category === 1 || (category === 2 && type === 10)
const configBase = {
  checkIsUnitTypeInCategory: matches,
  checkIsTileTypeInCategory: matches,
}

function createFakeUnit({
  internal,
  unitId,
  playerIndex,
  teamIndex,
  unitTypeId = 10,
  x = 0,
  y = 0,
  currentHp = 100,
  maxHp = 100,
  productionCost = 1000,
  isLoaded = false,
  isCoOnboard = false,
}) {
  const GridIndex = internal.AuxiliaryTypes_GridIndex.GridIndex
  let hp = currentHp
  let flushed = 0
  return {
    getUnitId: () => unitId,
    getPlayerIndex: () => playerIndex,
    getTeamIndex: () => teamIndex,
    getUnitTypeId: () => unitTypeId,
    getGridIndex: () => new GridIndex(x, y),
    getCurrentHp: () => hp,
    setCurrentHp: v => { hp = v },
    addCurrentHp: delta => { hp += delta },
    getMaxHp: () => maxHp,
    getNormalizedMaxHp: () => Math.ceil(maxHp / 10),
    getNormalizedCurrentHp: () => Math.ceil(hp / 10),
    getProductionFinalCost: () => productionCost,
    checkIsMeetLoadedState: stateId => stateId === 0 || (stateId === 1 ? !isLoaded : isLoaded),
    getIsCoOnboard: () => isCoOnboard,
    flushDataToView: () => { flushed++ },
    getFlushedCount: () => flushed,
  }
}

function runEnemySkillScenario({ internal, CoSkillCfg, skillJson, initialFund = 1000, units, coGridIndexList = [[0, 0]], coZoneRadius = 1, timing = 1, isFastExecute = false, visibleUnits = null }) {
  const GridIndex = internal.AuxiliaryTypes_GridIndex.GridIndex
  const skillCfg = CoSkillCfg.fromJson({ instantPeriodic: { enemyUnitAttributes: skillJson } })
  let fund = initialFund
  const fundDeltas = []
  const player = {
    getTeamIndex: () => 1,
    getCoCurrentSkills: () => [9001],
    getCoZoneRadius: () => coZoneRadius,
    getCoGridIndexListOnMap: () => coGridIndexList.map(([x, y]) => new GridIndex(x, y)),
    getFund: () => fund,
    addAndValidateFund: (offset) => { fund += offset; fundDeltas.push(offset) },
  }
  const tileMap = {
    getTile: gridIndex => ({ getTileTypeId: () => (gridIndex.getX() === 9 ? 20 : 10) }),
  }
  const stats = []
  const repairEffects = []
  const damageEffects = []
  const war = {
    _visibleUnits: visibleUnits ?? new Set(units),
    getPlayer: () => player,
    getGcData: () => ({ ...configBase, getCoSkillCfg: id => (id === 9001 ? skillCfg : null) }),
    getUnitMap: () => ({ getAllUnits: () => units }),
    getTileMap: () => tileMap,
    getGridVisualEffect: () => ({
      showEffectRepair: g => repairEffects.push([g.getX(), g.getY()]),
      showEffectDamage: g => damageEffects.push([g.getX(), g.getY()]),
    }),
    getWarStatisticsManager: () => ({ addUnitStatistics: s => stats.push(s) }),
    getPlayerManager: () => ({ getWatcherTeamIndexesForSelf: () => [1] }),
  }
  const turnManager = {
    getPlayerIndexInTurn: () => 1,
    getWar: () => war,
  }
  const changedThings = internal.Turns_Phases_Utils_RecoverUnitByCo.runAsLocalWar(turnManager, timing, isFastExecute)
  return { changedThings, finalFund: fund, fundDeltas, stats, repairEffects, damageEffects, player }
}

test('checkIsMeetForEnemyUnitAttributes checks owner skill area and target unit/tile/loaded filters without CO-onboard bypass', async () => {
  const { internal, Conditions } = await runtime
  const GridIndex = internal.AuxiliaryTypes_GridIndex.GridIndex
  const check = internal.CoSkills_Utils_InstantPeriodic_Conditions.checkIsMeetForEnemyUnitAttributes

  for (const area of [0, 1, 2]) {
    const cond = Conditions.fromJson({
      coSkillAreaTypeId: area,
      unitCategoryId: 2,
      tileCategoryId: 2,
      unitLoadedStateId: 1,
      timing: 1,
    })
    const getCo = () => [new GridIndex(0, 0)]
    const unitOk = createFakeUnit({ internal, unitId: 1, playerIndex: 2, teamIndex: 2, unitTypeId: 10, x: 1, y: 0, isCoOnboard: true })
    const unitFar = createFakeUnit({ internal, unitId: 2, playerIndex: 2, teamIndex: 2, unitTypeId: 10, x: 5, y: 0, isCoOnboard: true })
    const unitWrongType = createFakeUnit({ internal, unitId: 3, playerIndex: 2, teamIndex: 2, unitTypeId: 20, x: 0, y: 0 })
    const unitLoaded = createFakeUnit({ internal, unitId: 4, playerIndex: 2, teamIndex: 2, unitTypeId: 10, x: 0, y: 0, isLoaded: true })
    const unitWrongTile = createFakeUnit({ internal, unitId: 5, playerIndex: 2, teamIndex: 2, unitTypeId: 10, x: 9, y: 0 })
    const tileMap = {
      getTile: g => ({ getTileTypeId: () => (g.getX() === 9 ? 20 : 10) }),
    }
    const tileMapAllOk = { getTile: () => ({ getTileTypeId: () => 10 }) }

    assert.equal(check({ conditions: cond, timing: 1, unit: unitOk, tileMap, gameConfig: configBase, getSkillUserCoGridIndexList: getCo, skillUserCoZoneRadius: 1 }), true)
    assert.equal(check({ conditions: cond, timing: 0, unit: unitOk, tileMap, gameConfig: configBase, getSkillUserCoGridIndexList: getCo, skillUserCoZoneRadius: 1 }), false)
    // Enemy CO-onboard must NOT bypass Zone check
    assert.equal(check({ conditions: cond, timing: 1, unit: unitFar, tileMap: tileMapAllOk, gameConfig: configBase, getSkillUserCoGridIndexList: getCo, skillUserCoZoneRadius: 1 }), area !== 0)
    // If owner has no CO on map, OnMap (area === 1) must be false even if enemy has CO on unit
    assert.equal(check({ conditions: cond, timing: 1, unit: unitOk, tileMap, gameConfig: configBase, getSkillUserCoGridIndexList: () => [], skillUserCoZoneRadius: 1 }), area === 2)
    assert.equal(check({ conditions: cond, timing: 1, unit: unitWrongType, tileMap, gameConfig: configBase, getSkillUserCoGridIndexList: getCo, skillUserCoZoneRadius: 1 }), false)
    assert.equal(check({ conditions: cond, timing: 1, unit: unitLoaded, tileMap, gameConfig: configBase, getSkillUserCoGridIndexList: getCo, skillUserCoZoneRadius: 1 }), false)
    assert.equal(check({ conditions: cond, timing: 1, unit: unitWrongTile, tileMap, gameConfig: configBase, getSkillUserCoGridIndexList: getCo, skillUserCoZoneRadius: 1 }), false)
  }
})

test('EnemyUnitAttributes.Hp negative actOffset + positive actCostMultiplierPct damages enemy and spends player fund with priority and min-1 clamp', async () => {
  const { internal, CoSkillCfg } = await runtime
  const ally = createFakeUnit({ internal, unitId: 1, playerIndex: 1, teamIndex: 1, currentHp: 100, productionCost: 10000 })
  const enemyExpensive = createFakeUnit({ internal, unitId: 2, playerIndex: 2, teamIndex: 2, x: 0, y: 0, currentHp: 15, productionCost: 2000 }) // 200/step; fund=400 allows 2 steps -> clamps 15->1, loses 1 norm hp -> costs 200
  const enemyCheap = createFakeUnit({ internal, unitId: 3, playerIndex: 2, teamIndex: 2, x: 1, y: 0, currentHp: 80, productionCost: 1000 })     // 100/step; fund left=200? wait: set cost 1500 -> 150/step, fund left=200 allows 1 step -> 80->70, costs 150
  const enemyCheap2 = createFakeUnit({ internal, unitId: 4, playerIndex: 2, teamIndex: 2, x: 1, y: 0, currentHp: 80, productionCost: 1500 })
  const enemyAtOne = createFakeUnit({ internal, unitId: 5, playerIndex: 2, teamIndex: 2, x: 0, y: 1, currentHp: 1, productionCost: 500 })

  const { changedThings, finalFund, stats, damageEffects, repairEffects, player } = runEnemySkillScenario({
    internal,
    CoSkillCfg,
    initialFund: 400,
    units: [ally, enemyCheap2, enemyExpensive, enemyAtOne],
    skillJson: {
      conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 0, timing: 1 },
      hp: { actOffset: -2, actCostMultiplierPct: 100 },
    },
  })

  assert.equal(ally.getCurrentHp(), 100)
  assert.equal(enemyExpensive.getCurrentHp(), 1)
  assert.equal(enemyCheap2.getCurrentHp(), 70)
  assert.equal(enemyAtOne.getCurrentHp(), 1)
  assert.equal(finalFund, 50) // 400 - 200 - 150
  assert.equal(changedThings.getUnits()?.has(enemyExpensive), true)
  assert.equal(changedThings.getUnits()?.has(enemyCheap2), true)
  assert.equal(changedThings.getUnits()?.has(enemyAtOne), false)
  assert.equal(changedThings.getUnits()?.has(ally), false)
  assert.equal(changedThings.getPlayers()?.has(player), true)
  assert.equal(enemyExpensive.getFlushedCount(), 1)
  assert.equal(enemyCheap2.getFlushedCount(), 1)
  assert.deepEqual(damageEffects, [[0, 0], [1, 0]])
  assert.deepEqual(repairEffects, [])
  assert.equal(stats.length, 2)
  assert.equal(stats[0].getDstPlayerIndex(), 2)
  assert.equal(stats[0].getNormalizedHpLoss(), 1)
  assert.equal(stats[1].getDstPlayerIndex(), 2)
  assert.equal(stats[1].getNormalizedHpLoss(), 1)
  assert.equal(enemyCheap.getCurrentHp(), 80)
})

test('EnemyUnitAttributes.Hp sign rule handles all positive/negative/zero combinations for actOffset and actCostMultiplierPct', async () => {
  const { internal, CoSkillCfg } = await runtime
  const cond = { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 0, timing: 1 }

  // 1. (-2, -100): neither positive -> GAINS fund, no fund cap even when fund <= 0
  {
    const enemy = createFakeUnit({ internal, unitId: 1, playerIndex: 2, teamIndex: 2, currentHp: 50, productionCost: 1000 })
    const res = runEnemySkillScenario({
      internal, CoSkillCfg, initialFund: -50, units: [enemy],
      skillJson: { conditions: cond, hp: { actOffset: -2, actCostMultiplierPct: -100 } },
    })
    assert.equal(enemy.getCurrentHp(), 30)
    assert.equal(res.finalFund, 150) // -50 + 200
  }

  // 2. (-2, 0): 0 fund change
  {
    const enemy = createFakeUnit({ internal, unitId: 1, playerIndex: 2, teamIndex: 2, currentHp: 50, productionCost: 1000 })
    const res = runEnemySkillScenario({
      internal, CoSkillCfg, initialFund: 0, units: [enemy],
      skillJson: { conditions: cond, hp: { actOffset: -2, actCostMultiplierPct: 0 } },
    })
    assert.equal(enemy.getCurrentHp(), 30)
    assert.equal(res.finalFund, 0)
    assert.equal(res.changedThings.getPlayers()?.has(res.player) ?? false, false)
  }

  // 3. (+2, -100): only actOffset positive -> SPENDS fund, capped by affordability and maxHp
  {
    const enemy = createFakeUnit({ internal, unitId: 1, playerIndex: 2, teamIndex: 2, currentHp: 50, productionCost: 1000 })
    const res = runEnemySkillScenario({
      internal, CoSkillCfg, initialFund: 150, units: [enemy],
      skillJson: { conditions: cond, hp: { actOffset: 2, actCostMultiplierPct: -100 } },
    })
    assert.equal(enemy.getCurrentHp(), 60)
    assert.equal(res.finalFund, 50)
    assert.deepEqual(res.repairEffects, [[0, 0]])
    assert.equal(res.stats[0].getDstPlayerIndex(), 2)
    assert.equal(res.stats[0].getNormalizedHpGain(), 1)
  }

  // 4. (+2, +100): both positive -> GAINS fund, no fund cap, capped at maxHp
  {
    const enemy = createFakeUnit({ internal, unitId: 1, playerIndex: 2, teamIndex: 2, currentHp: 85, productionCost: 1000 })
    const res = runEnemySkillScenario({
      internal, CoSkillCfg, initialFund: 0, units: [enemy],
      skillJson: { conditions: cond, hp: { actOffset: 2, actCostMultiplierPct: 100 } },
    })
    assert.equal(enemy.getCurrentHp(), 100) // normalized 9 -> 10 (+1 normalized hp)
    assert.equal(res.finalFund, 100)
  }

  // 5. (+2, 0): 0 fund change
  {
    const enemy = createFakeUnit({ internal, unitId: 1, playerIndex: 2, teamIndex: 2, currentHp: 70, productionCost: 1000 })
    const res = runEnemySkillScenario({
      internal, CoSkillCfg, initialFund: 0, units: [enemy],
      skillJson: { conditions: cond, hp: { actOffset: 2, actCostMultiplierPct: 0 } },
    })
    assert.equal(enemy.getCurrentHp(), 90)
    assert.equal(res.finalFund, 0)
  }

  // 6. (0, +100) and (0, -100): rounds fractional HP up with 0 fund change
  for (const pct of [100, -100]) {
    const enemy = createFakeUnit({ internal, unitId: 1, playerIndex: 2, teamIndex: 2, currentHp: 85, productionCost: 1000 })
    const res = runEnemySkillScenario({
      internal, CoSkillCfg, initialFund: 0, units: [enemy],
      skillJson: { conditions: cond, hp: { actOffset: 0, actCostMultiplierPct: pct } },
    })
    assert.equal(enemy.getCurrentHp(), 90)
    assert.equal(res.finalFund, 0)
    assert.equal(res.changedThings.getUnits()?.has(enemy), true)
    assert.equal(res.changedThings.getPlayers()?.has(res.player) ?? false, false)
  }
})

test('EnemyUnitAttributes.Hp skips negative-fund spending, respects isFastExecute, and skips non-visible visual effects', async () => {
  const { internal, CoSkillCfg } = await runtime
  const cond = { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 0, timing: 1 }

  const enemy1 = createFakeUnit({ internal, unitId: 1, playerIndex: 2, teamIndex: 2, currentHp: 50, productionCost: 1000 })
  const resInsufficient = runEnemySkillScenario({
    internal, CoSkillCfg, initialFund: -100, units: [enemy1],
    skillJson: { conditions: cond, hp: { actOffset: -2, actCostMultiplierPct: 100 } },
  })
  assert.equal(enemy1.getCurrentHp(), 50)
  assert.equal(resInsufficient.finalFund, -100)

  const enemy2 = createFakeUnit({ internal, unitId: 2, playerIndex: 2, teamIndex: 2, currentHp: 50, productionCost: 1000 })
  const resFast = runEnemySkillScenario({
    internal, CoSkillCfg, initialFund: 500, units: [enemy2], isFastExecute: true,
    skillJson: { conditions: cond, hp: { actOffset: -2, actCostMultiplierPct: 100 } },
  })
  assert.equal(enemy2.getCurrentHp(), 30)
  assert.equal(enemy2.getFlushedCount(), 0)
  assert.deepEqual(resFast.damageEffects, [])

  const enemy3 = createFakeUnit({ internal, unitId: 3, playerIndex: 2, teamIndex: 2, currentHp: 50, productionCost: 1000 })
  const resHidden = runEnemySkillScenario({
    internal, CoSkillCfg, initialFund: 500, units: [enemy3], isFastExecute: false, visibleUnits: new Set(),
    skillJson: { conditions: cond, hp: { actOffset: -2, actCostMultiplierPct: 100 } },
  })
  assert.equal(enemy3.getCurrentHp(), 30)
  assert.equal(enemy3.getFlushedCount(), 1)
  assert.deepEqual(resHidden.damageEffects, [])
})
