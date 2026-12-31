import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

function toPlain(value) {
  return JSON.parse(JSON.stringify(value))
}

function loadTsModule(relPath, deps) {
  const source = readFileSync(new URL(`../src/${relPath}`, import.meta.url), 'utf8')
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS },
  }).outputText
  const ctx = {
    exports: {},
    Math,
    Set,
    Map,
    Object,
    Array,
    Number,
    require(specifier) {
      assert.match(specifier, /\/internal(?:\.ts)?$/)
      return deps
    },
  }
  vm.runInNewContext(compiled, ctx)
  return ctx.exports
}

function createGridIndex(x, y, extra = {}) {
  return {
    getX: () => x,
    getY: () => y,
    toProto: () => ({ x, y }),
    checkIsEqual: other => other != null && other.getX() === x && other.getY() === y,
    getMinDistance: list => {
      if (!list || list.length === 0) return null
      return Math.min(...list.map(g => Math.abs(g.getX() - x) + Math.abs(g.getY() - y)))
    },
    ...extra,
  }
}

function createFixture(overrides = {}) {
  const dispatched = []
  const destroyed = []
  const createdUnits = []
  const visibilityUpdates = []
  const unitMapStorage = new Map()
  const keyOf = g => `${g.getX()},${g.getY()}`

  class SpwWar {}
  class DamageCalculatorPlayerData {
    constructor(obj = {}) {
      Object.assign(this, obj)
    }
  }
  class FakeUnit {
    constructor(needView) {
      this._needView = needView
      this._started = false
      this._flushed = false
      createdUnits.push(this)
    }
    init(data, gc) {
      this._data = data
      this._gc = gc
      this._gridIndex = createGridIndex(data._gridIndex.x, data._gridIndex.y)
      this._unitId = data._unitId
    }
    startRunning(war) {
      this._started = true
      this._war = war
    }
    flushDataToView() {
      this._flushed = true
    }
    getGridIndex() { return this._gridIndex }
    getUnitId() { return this._unitId }
  }

  const StateId = {
    Idle: 0,
    ChoosingUnitMovePath: 1,
    ChoosingUnitAttackTarget: 2,
    ChoosingUnitAction: 3,
  }

  let checkVisibleImpl = () => true
  let estimateBattleImpl = () => ({ damageInfoArray: [] })
  let attackAndCounterImpl = () => ({ attackDamage: 45, counterDamage: 12 })

  const deps = {
    ActionPlanners_Constants: { StateId },
    AuxiliaryTypes_DamageCalculatorPlayerData: { DamageCalculatorPlayerData },
    CoSkills_Constants: { SkillTypeId: { Passive: 1, Power: 2, SuperPower: 3 } },
    DamageCalculators_Utils: {
      getEstimatedBattleInfo: args => estimateBattleImpl(args),
      getAttackAndCounterDamage: args => attackAndCounterImpl(args),
    },
    Destructions_Utils: {
      destroyUnitOnMap: (war, gridIndex, showEffect) => {
        destroyed.push({ war, gridIndex, showEffect })
        unitMapStorage.delete(keyOf(gridIndex))
      },
    },
    Helpers_Misc: {
      getExisted: v => {
        if (v == null) throw new Error('Expected non-null value')
        return v
      },
      createLazyFunc: fn => {
        let called = false
        let val
        return () => {
          if (!called) {
            called = true
            val = fn()
          }
          return val
        }
      },
    },
    Lang_Constants: { UndefinedError: 'ERR' },
    Lang_Utils: {
      getLanguageText: ({ textArray }) => textArray?.[0]?.text ?? null,
    },
    Notifications_Dispatcher: {
      dispatch: (type, data) => dispatched.push({ type, data }),
    },
    SinglePlayerWars_War: { War: SpwWar },
    Tiles_Constants_Common: { TileTypeId: { Plain: 0, City: 1, CommandTower: 2 } },
    Units_Constants: { WeaponTypeId: { Primary: 1, Secondary: 2 } },
    Units_Unit: { Unit: FakeUnit },
    Visibilities_Utils: {
      checkIsUnitOnMapVisibleToTeams: args => checkVisibleImpl(args),
    },
    ...overrides,
  }

  const helpers = loadTsModule('baseWar/model/BwHudHelpers.ts', deps)
  return {
    helpers,
    SpwWar,
    StateId,
    dispatched,
    destroyed,
    createdUnits,
    visibilityUpdates,
    unitMapStorage,
    keyOf,
    setCheckVisible(fn) { checkVisibleImpl = fn },
    setEstimateBattle(fn) { estimateBattleImpl = fn },
    setAttackAndCounter(fn) { attackAndCounterImpl = fn },
  }
}

test('getVisibleUnitsOnGrid returns [] when hidden and main + loaded units when visible', () => {
  const f = createFixture()
  const grid = createGridIndex(2, 3)
  const loaded1 = { id: 'loaded1' }
  const loaded2 = { id: 'loaded2' }
  const mainUnit = {
    getUnitTypeId: () => 5,
    getIsDiving: () => false,
    checkIsInvisible: () => false,
    getPlayerIndex: () => 1,
  }
  const war = {
    getUnitMap: () => ({
      getUnitOnMap: g => (g.checkIsEqual(grid) ? mainUnit : null),
      getUnitsLoadedByLoader: () => [loaded1, loaded2],
    }),
    getPlayerManager: () => ({ getWatcherTeamIndexesForSelf: () => new Set([1]) }),
  }

  f.setCheckVisible(() => false)
  assert.deepEqual(toPlain(f.helpers.getVisibleUnitsOnGrid(war, grid)), [])

  let receivedObserverTeams = null
  f.setCheckVisible(args => {
    receivedObserverTeams = args.observerTeamIndexes
    return true
  })
  assert.deepEqual(Array.from(f.helpers.getVisibleUnitsOnGrid(war, grid)), [mainUnit, loaded1, loaded2])
  assert.deepEqual([...receivedObserverTeams], [1])
  assert.deepEqual(toPlain(f.helpers.getVisibleUnitsOnGrid(war, createGridIndex(9, 9))), [])
})

test('getObserverTeamIndexSetForUnitBonus and calculateUnitCombatBonuses sum 6 attack + 6 defense terms with floor', () => {
  const f = createFixture()

  const humanSpw = Object.assign(new f.SpwWar(), {
    getPlayerInTurn: () => ({ getUserId: () => 42, getTeamIndex: () => 2 }),
  })
  assert.deepEqual([...f.helpers.getObserverTeamIndexSetForUnitBonus(humanSpw)], [2])

  const aiSpw = Object.assign(new f.SpwWar(), {
    getPlayerInTurn: () => ({ getUserId: () => null, getTeamIndex: () => 3 }),
  })
  const aiSet = f.helpers.getObserverTeamIndexSetForUnitBonus(aiSpw)
  assert.ok(aiSet instanceof Set)
  assert.equal(aiSet.size, 0)

  const nonSpw = { getPlayerInTurn: () => ({ getUserId: () => 42, getTeamIndex: () => 2 }) }
  assert.equal(f.helpers.getObserverTeamIndexSetForUnitBonus(nonSpw), null)

  let seenAttackObserver = 'unset'
  let seenDefenseObserver = 'unset'
  const grid = createGridIndex(1, 1)
  const war = Object.assign(new f.SpwWar(), {
    getPlayerInTurn: () => ({ getUserId: () => 10, getTeamIndex: () => 1 }),
    getCommonSettingManager: () => ({
      getPlayerRule: () => ({
        getAttackPowerModifier: () => 10.4,
        getDefenseModifier: () => 5.3,
      }),
    }),
    getTileMap: () => ({
      getTotalGlobalAttackBonus: (_p, obs, usePreview) => {
        assert.equal(usePreview, false)
        seenAttackObserver = obs
        return 10.2
      },
      getTotalGlobalDefenseBonus: (_p, obs, usePreview) => {
        assert.equal(usePreview, false)
        seenDefenseObserver = obs
        return 7.4
      },
      getTile: () => ({
        getDefenseAmountForUnit: () => 20.1,
      }),
    }),
    getWarEventManager: () => ({
      getOpaAttackPowerModifier: () => 3.1,
      getOpaDefenseModifier: () => 2.2,
    }),
  })
  const unit = {
    getWar: () => war,
    getPlayerIndex: () => 1,
    getGridIndex: () => grid,
    getPromotionAttackBonus: () => 5.1,
    getPromotionDefenseBonus: () => 4.2,
    getAttackModifierByWeather: () => -2.2,
    getAttackModifierByCo: () => 15.3,
    getDefenseModifierByCo: () => 8.7,
  }

  const bonuses = f.helpers.calculateUnitCombatBonuses(unit)
  assert.deepEqual([...seenAttackObserver], [1])
  assert.deepEqual([...seenDefenseObserver], [1])
  // Attack: 10.4 + 10.2 + 5.1 + 3.1 + (-2.2) + 15.3 = 41.9 -> floor = 41
  // Defense: 20.1 + 4.2 + 5.3 + 2.2 + 7.4 + 8.7 = 47.9 -> floor = 47
  assert.equal(bonuses.totalAttackBonus, 41)
  assert.equal(bonuses.totalDefenseBonus, 47)
  assert.equal(Object.isFrozen(bonuses), true)
})

test('calculateDamagePreview handles guards, removes/restores unitOnDestination, and restores in finally on throw', () => {
  const f = createFixture()
  const origin = createGridIndex(0, 0)
  const dest = createGridIndex(1, 0)
  const targetGrid = createGridIndex(2, 0)
  const unitOnDest = { id: 'blocking', getGridIndex: () => dest }
  const targetUnit = { id: 'enemy', getCurrentHp: () => 80 }
  const units = new Map([
    ['1,0', unitOnDest],
    ['2,0', targetUnit],
  ])
  const deleteLog = []
  const setLog = []

  let canAttack = true
  let plannerState = f.StateId.ChoosingUnitMovePath
  const attackerUnit = {
    getUnitId: () => 99,
    getLoaderUnitId: () => null,
    getPlayerIndex: () => 1,
    getCurrentHp: () => 100,
    checkCanAttackTargetAfterMovePath: () => canAttack,
  }
  const war = {
    getActionPlanner: () => ({
      getStateId: () => plannerState,
      getFocusUnit: () => attackerUnit,
      getMovePath: () => [
        { getGridIndex: () => origin, getTotalMoveCost: () => 0 },
        { getGridIndex: () => dest, getTotalMoveCost: () => 1 },
      ],
    }),
    getUnitMap: () => ({
      getUnitOnMap: g => units.get(f.keyOf(g)) ?? null,
      getVisibleUnitOnMap: g => units.get(f.keyOf(g)) ?? null,
      deleteUnitOnMap: g => {
        deleteLog.push(f.keyOf(g))
        units.delete(f.keyOf(g))
      },
      setUnitOnMap: u => {
        setLog.push(f.keyOf(u.getGridIndex()))
        units.set(f.keyOf(u.getGridIndex()), u)
      },
    }),
    getTileMap: () => ({ getTile: () => ({ getCurrentHp: () => 50 }) }),
    getPlayerManager: () => ({ getTeamIndexSet: () => new Set([1]) }),
  }

  // State guard
  plannerState = f.StateId.Idle
  assert.equal(f.helpers.calculateDamagePreview(war, targetGrid), null)

  // Cannot-attack guard
  plannerState = f.StateId.ChoosingUnitAttackTarget
  canAttack = false
  assert.equal(f.helpers.calculateDamagePreview(war, targetGrid), null)

  // Happy path removes unitOnDest during estimation and restores it afterwards
  canAttack = true
  f.setEstimateBattle(() => {
    assert.equal(units.get('1,0'), undefined)
    return { damageInfoArray: [] }
  })
  const result = f.helpers.calculateDamagePreview(war, targetGrid)
  assert.deepEqual(toPlain(result), {
    attackDamage: 45,
    counterDamage: 12,
    attackerHp: 100,
    targetHp: 80,
    isTargetUnit: true,
  })
  assert.equal(Object.isFrozen(result), true)
  assert.equal(units.get('1,0'), unitOnDest)
  assert.deepEqual(deleteLog, ['1,0'])
  assert.deepEqual(setLog, ['1,0'])

  // Exception path: finally MUST restore unitOnDestination
  deleteLog.length = 0
  setLog.length = 0
  f.setEstimateBattle(() => {
    assert.equal(units.get('1,0'), undefined)
    throw new Error('boom during estimate')
  })
  assert.throws(() => f.helpers.calculateDamagePreview(war, targetGrid), /boom during estimate/)
  assert.equal(units.get('1,0'), unitOnDest)
  assert.deepEqual(deleteLog, ['1,0'])
  assert.deepEqual(setLog, ['1,0'])

  // Tile target (no unit on targetGrid) returns isTargetUnit: false and tile HP
  const tileTargetGrid = createGridIndex(3, 0)
  f.setEstimateBattle(() => ({ damageInfoArray: [] }))
  const tileResult = f.helpers.calculateDamagePreview(war, tileTargetGrid)
  assert.equal(tileResult.isTargetUnit, false)
  assert.equal(tileResult.targetHp, 50)

  // 1-node movePath with unit on origin must NOT remove or restore unit on origin
  const originUnit = { id: 'self', getGridIndex: () => origin }
  units.set('0,0', originUnit)
  deleteLog.length = 0
  setLog.length = 0
  const oneNodeWar = {
    ...war,
    getActionPlanner: () => ({
      getStateId: () => plannerState,
      getFocusUnit: () => attackerUnit,
      getMovePath: () => [{ getGridIndex: () => origin, getTotalMoveCost: () => 0 }],
    }),
  }
  const oneNodeResult = f.helpers.calculateDamagePreview(oneNodeWar, targetGrid)
  assert.equal(oneNodeResult.isTargetUnit, true)
  assert.deepEqual(deleteLog, [])
  assert.deepEqual(setLog, [])
  assert.equal(units.get('0,0'), originUnit)
})

test('buildDamageCalculatorData hides fogged fund/cities, swaps luck bounds, and selects weapons', () => {
  const f = createFixture()
  const attackerGrid = createGridIndex(0, 0)
  const defenderGrid = createGridIndex(1, 0)
  const coGrid = createGridIndex(0, 0)

  const tiles = [
    { getTileTypeId: () => 1, getPlayerIndex: () => 1, getCustomBuildingData: () => null },
    { getTileTypeId: () => 1, getPlayerIndex: () => 2, getCustomBuildingData: () => null },
    { getTileTypeId: () => 1, getPlayerIndex: () => 2, getCustomBuildingData: () => null },
    { getTileTypeId: () => 2, getPlayerIndex: () => 1, getCustomBuildingData: () => null },
  ]
  const attackerPlayer = {
    getTeamIndex: () => 1,
    getCoId: () => 10,
    getCoUsingSkillType: () => 2,
    checkCoIsUsingActiveSkill: () => true,
    getCoGridIndexListOnMap: () => [coGrid],
    getCoZoneRadius: () => 2,
    getFund: () => 9000,
  }
  const defenderPlayer = {
    getTeamIndex: () => 2,
    getCoId: () => 20,
    getCoUsingSkillType: () => 1,
    checkCoIsUsingActiveSkill: () => false,
    getCoGridIndexListOnMap: () => [createGridIndex(10, 10)],
    getCoZoneRadius: () => 1,
    getFund: () => 7777,
  }
  const attackerUnit = {
    getPlayer: () => attackerPlayer,
    getPlayerIndex: () => 1,
    getArmorType: () => 1,
    getUnitTypeId: () => 11,
    getCurrentHp: () => 90,
    getPrimaryWeaponBaseDamage: () => 50,
    getSecondaryWeaponBaseDamage: () => 20,
    getCurrentPromotion: () => 1,
    getPrimaryWeaponCurrentAmmo: () => 3,
    getIsCoOnboard: () => false,
  }
  const defenderUnit = {
    getPlayer: () => defenderPlayer,
    getPlayerIndex: () => 2,
    getArmorType: () => 2,
    getUnitTypeId: () => 12,
    getCurrentHp: () => 70,
    getPrimaryWeaponBaseDamage: () => null,
    getSecondaryWeaponBaseDamage: () => 35,
    getCurrentPromotion: () => 0,
    getPrimaryWeaponCurrentAmmo: () => 0,
    getIsCoOnboard: () => false,
  }

  const war = {
    getActionPlanner: () => ({
      getFocusUnit: () => attackerUnit,
      getMovePathDestination: () => ({ getGridIndex: () => attackerGrid }),
    }),
    getUnitMap: () => ({
      getUnitOnMap: g => (g.checkIsEqual(defenderGrid) ? defenderUnit : null),
    }),
    getTileMap: () => ({
      getAllTiles: () => tiles,
      getTile: g => (g.checkIsEqual(attackerGrid) ? tiles[0] : tiles[1]),
    }),
    getCommonSettingManager: () => ({
      getPlayerRule: p => (p === 1
        ? { getLuckUpperLimit: () => 2, getLuckLowerLimit: () => 10, getAttackPowerModifier: () => 15, getDefenseModifier: () => 5 }
        : { getLuckUpperLimit: () => 9, getLuckLowerLimit: () => 0, getAttackPowerModifier: () => 0, getDefenseModifier: () => 10 }),
    }),
    getGcData: () => ({
      getCoBasicCfg: () => ({ getMaxBoardCount: () => 1 }),
    }),
    getFogMap: () => ({ checkHasFogCurrently: () => true }),
    getPlayerManager: () => ({ getWatcherTeamIndexesForSelf: () => new Set([1]) }),
    getWarEventManager: () => ({
      getOpaLuckUpperLimitModifier: () => 0,
      getOpaLuckLowerLimitModifier: () => 0,
      getOpaAttackPowerModifier: () => 3,
      getOpaDefenseModifier: () => 4,
    }),
    getWeatherManager: () => ({ getCurrentWeatherType: () => 1 }),
  }

  assert.equal(f.helpers.buildDamageCalculatorData(war, createGridIndex(5, 5)), null)

  const calc = f.helpers.buildDamageCalculatorData(war, defenderGrid)
  assert.equal(calc.weatherType, 1)
  assert.equal(calc.attackerData.coSkillType, 2)
  assert.equal(calc.attackerData.unitWeaponType, 1)
  assert.equal(calc.attackerData.fund, 9000)
  assert.equal(calc.attackerData.citiesCount, 1)
  assert.equal(calc.attackerData.towersCount, 1)
  assert.equal(calc.attackerData.upperLuck, 10)
  assert.equal(calc.attackerData.lowerLuck, 2)
  assert.equal(calc.attackerData.offenseBonus, 18)
  assert.equal(calc.attackerData.defenseBonus, 9)

  assert.equal(calc.defenderData.coSkillType, null)
  assert.equal(calc.defenderData.unitWeaponType, 2)
  assert.equal(calc.defenderData.fund, 0)
  assert.equal(calc.defenderData.citiesCount, 0)
  assert.equal(calc.defenderData.towersCount, 0)
  assert.equal(calc.defenderData.hasPrimaryAmmo, false)
})

test('getVisibleTaskObjectives filters main/sub, hides hidden objectives, and computes completion', () => {
  const f = createFixture()
  const obj1 = { getObjectiveId: () => 1, getIsMain: () => true, getMaxProgress: () => 3 }
  const obj2 = { getObjectiveId: () => 2, getIsMain: () => true, getMaxProgress: () => 5 }
  const obj3 = { getObjectiveId: () => 3, getIsMain: () => false, getMaxProgress: () => null }
  const obj4 = { getObjectiveId: () => 4, getIsMain: () => false, getMaxProgress: () => 2 }
  const war = {
    getInstanceWarRule: () => ({
      getTaskObjectiveFullData: () => ({
        getTaskObjectiveArray: () => [obj1, obj2, obj3, obj4],
      }),
    }),
    getTaskObjectiveManager: () => ({
      getStateArray: () => [
        { getObjectiveId: () => 1, getIsHidden: () => false, getCurrentProgress: () => 3 },
        { getObjectiveId: () => 2, getIsHidden: () => true, getCurrentProgress: () => 5 },
        { getObjectiveId: () => 3, getIsHidden: () => false, getCurrentProgress: () => 1 },
        { getObjectiveId: () => 4, getIsHidden: () => false, getCurrentProgress: () => 1 },
      ],
    }),
  }

  const main = f.helpers.getVisibleTaskObjectives(war, true)
  assert.equal(main.length, 1)
  assert.equal(main[0].objectiveId, 1)
  assert.equal(main[0].isCompleted, true)
  assert.equal(main[0].currentProgress, 3)
  assert.equal(main[0].maxProgress, 3)

  const sub = f.helpers.getVisibleTaskObjectives(war, false)
  assert.equal(sub.length, 2)
  assert.equal(sub[0].objectiveId, 3)
  assert.equal(sub[0].maxProgress, null)
  assert.equal(sub[0].isCompleted, false)
  assert.equal(sub[1].objectiveId, 4)
  assert.equal(sub[1].isCompleted, false)
})

test('cheatAddUnitOnMap destroys existing unit, increments nextUnitId, refreshes visibility, and dispatches BwUnitChanged', () => {
  const f = createFixture()
  const grid = createGridIndex(4, 5)
  const existing = { id: 'old' }
  f.unitMapStorage.set(f.keyOf(grid), existing)
  let nextUnitId = 10

  const war = {
    getView: () => ({}),
    getGcData: () => ({ id: 'gc' }),
    getUnitMap: () => ({
      getUnitOnMap: g => f.unitMapStorage.get(f.keyOf(g)) ?? null,
      getNextUnitId: () => nextUnitId,
      setNextUnitId: id => { nextUnitId = id },
      setUnitOnMap: u => f.unitMapStorage.set(f.keyOf(u.getGridIndex()), u),
    }),
    updateTilesAndUnitsOnVisibilityChanged: fast => f.visibilityUpdates.push(fast),
  }
  const unitData = {
    setUnitId(id) { this._unitId = id },
    setGridIndex(g) { this._gridIndex = g },
  }

  const created = f.helpers.cheatAddUnitOnMap(war, grid, unitData)
  assert.equal(f.destroyed.length, 1)
  assert.equal(f.destroyed[0].showEffect, false)
  assert.equal(created.getUnitId(), 10)
  assert.equal(created._needView, true)
  assert.equal(created._started, true)
  assert.equal(created._flushed, true)
  assert.equal(nextUnitId, 11)
  assert.equal(f.unitMapStorage.get(f.keyOf(grid)), created)
  assert.deepEqual(f.visibilityUpdates, [false])
  assert.equal(f.dispatched.length, 1)
  assert.equal(f.dispatched[0].type, 'BwUnitChanged')
  assert.equal(f.dispatched[0].data.gridIndex, grid)
})

test('extractPersistentTextLines handles null/stopped wars, filters persistent actions, falls back to UndefinedError, and escapes text', () => {
  const f = createFixture()

  assert.equal(f.helpers.extractPersistentTextLines(null).length, 0)
  assert.equal(Object.isFrozen(f.helpers.extractPersistentTextLines(null)), true)
  assert.equal(Object.is(f.helpers.extractPersistentTextLines(null), f.helpers.extractPersistentTextLines(undefined)), true)

  const stoppedWar = { getIsRunning: () => false }
  assert.equal(Object.is(f.helpers.extractPersistentTextLines(stoppedWar), f.helpers.extractPersistentTextLines(null)), true)

  const noPersistentWar = {
    getIsRunning: () => true,
    getWarEventManager: () => ({
      getOpaIdArray: () => [1],
      getWarEventAction: () => ({ getWeaPersistentShowText: () => null }),
      handleEscapeText: t => t,
    }),
  }
  assert.equal(Object.is(f.helpers.extractPersistentTextLines(noPersistentWar), f.helpers.extractPersistentTextLines(null)), true)

  const actions = new Map([
    [1, { getWeaPersistentShowText: () => ({ getTextArray: () => [{ text: 'Line 1' }] }) }],
    [2, { getWeaPersistentShowText: () => null }],
    [3, { getWeaPersistentShowText: () => ({ getTextArray: () => [] }) }],
  ])
  const activeWar = {
    getIsRunning: () => true,
    getWarEventManager: () => ({
      getOpaIdArray: () => [1, 2, 3],
      getWarEventAction: id => actions.get(id),
      handleEscapeText: t => `[${t}]`,
    }),
  }
  const lines = f.helpers.extractPersistentTextLines(activeWar)
  assert.equal(Object.isFrozen(lines), true)
  assert.deepEqual([...lines], ['[Line 1]', '[ERR]'])
})
