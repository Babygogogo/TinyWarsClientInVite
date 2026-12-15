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
    UnitBuffs_Utils_Common: {
      create: ({ buffTypeId, expiringTurnIndex, expiringPlayerIndex, extraParams }) => ({
        buffTypeId,
        expiringTurnIndex,
        expiringPlayerIndex,
        extraParams,
      }),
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
  return load('EnemyAddBuff')
}

function createUnit({
  owner = 2,
  teamIndex = 2,
  unitType = 1,
  inArea = true,
  tile = 2,
  loaded = false,
  isCoOnboard = false,
} = {}) {
  return {
    buffHistory: [],
    getPlayerIndex: () => owner,
    getTeamIndex: () => teamIndex,
    getUnitTypeId: () => unitType,
    getGridIndex: () => ({ tile, checkIsInsideCoSkillArea: () => inArea }),
    getIsCoOnboard: () => isCoOnboard,
    checkIsMeetLoadedState: state => state === 0 || (state === 1 && !loaded) || (state === 2 && loaded),
    addBuff(buff, flushView) { this.buffHistory.push({ buff, flushView }) },
  }
}

function createWar({ units, weather = 3, turnIndex = 5 }) {
  return {
    getTurnManager: () => ({ getTurnIndex: () => turnIndex }),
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

test('manual enemy add buff uses shared conditions, filters by teamIndex, skips CO onboard exemption, handles positive/negative turns, and requires unitBuffTypeId', async () => {
  const { executeAsLocalWar } = loadExecutor()
  const schema = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/CoSkillCfg.ts', import.meta.url))
  const { CoSkillCfg } = await (await loadModules(schema))(schema)

  const conditions = { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 2, weatherCategoryId: 3, unitLoadedStateId: 1 }

  for (const [turns, weather, isFastExecute, expectedExpiringTurn, expectedExpiringPlayer] of [
    [2, 3, true, 7, 1],
    [-1, 3, false, null, null],
    [2, 1, true, undefined, undefined],
    [undefined, 3, true, undefined, undefined],
  ]) {
    const targetEnemy = createUnit({ owner: 2, teamIndex: 2 })
    const excluded = [
      createUnit({ owner: 1, teamIndex: 1 }),
      createUnit({ owner: 3, teamIndex: 1 }),
      createUnit({ owner: 2, teamIndex: 2, inArea: false, isCoOnboard: true }),
      createUnit({ owner: 2, teamIndex: 2, unitType: 2 }),
      createUnit({ owner: 2, teamIndex: 2, inArea: false, isCoOnboard: false }),
      createUnit({ owner: 2, teamIndex: 2, tile: 1 }),
      createUnit({ owner: 2, teamIndex: 2, loaded: true }),
    ]
    const war = createWar({ units: [targetEnemy, ...excluded], weather, turnIndex: 5 })
    const skillCfg = CoSkillCfg.fromJson(
      turns === undefined
        ? { instantManual: { unitAttributes: { conditions } } }
        : { instantManual: { unitAttributes: { conditions, enemyAddBuff: { unitBuffTypeId: 8, turns } } } },
    )
    const result = executeAsLocalWar({
      skillCfg,
      player: { getPlayerIndex: () => 1, getTeamIndex: () => 1, getWar: () => war },
      skillUserCoGridIndexList: [],
      skillUserCoZoneRadius: 2,
      isFastExecute,
    })

    if (expectedExpiringTurn !== undefined) {
      const expectedEntry = [{
        buff: {
          buffTypeId: 8,
          expiringTurnIndex: expectedExpiringTurn,
          expiringPlayerIndex: expectedExpiringPlayer,
          extraParams: null,
        },
        flushView: !isFastExecute,
      }]
      assert.deepEqual(targetEnemy.buffHistory, expectedEntry)
      assert.deepEqual(result.units, [targetEnemy])
    } else {
      assert.deepEqual(targetEnemy.buffHistory, [])
      assert.deepEqual(result.units, [])
    }

    for (const unit of excluded) {
      assert.deepEqual(unit.buffHistory, [])
    }
  }

  // LoadedStateId.AnyState (0) affects both unloaded and loaded enemy units, and missing unitBuffTypeId or conditions skips execution
  {
    const unloadedEnemy = createUnit({ owner: 2, teamIndex: 2, loaded: false })
    const loadedEnemy = createUnit({ owner: 2, teamIndex: 2, loaded: true })
    const war = createWar({ units: [unloadedEnemy, loadedEnemy], weather: 3, turnIndex: 10 })
    const result = executeAsLocalWar({
      skillCfg: CoSkillCfg.fromJson({
        instantManual: {
          unitAttributes: {
            conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 2, weatherCategoryId: 3, unitLoadedStateId: 0 },
            enemyAddBuff: { unitBuffTypeId: 8, turns: 3 },
          },
        },
      }),
      player: { getPlayerIndex: () => 1, getTeamIndex: () => 1, getWar: () => war },
      skillUserCoGridIndexList: [],
      skillUserCoZoneRadius: 2,
      isFastExecute: false,
    })
    assert.deepEqual(unloadedEnemy.buffHistory, [{
      buff: { buffTypeId: 8, expiringTurnIndex: 13, expiringPlayerIndex: 1, extraParams: null },
      flushView: true,
    }])
    assert.deepEqual(loadedEnemy.buffHistory, [{
      buff: { buffTypeId: 8, expiringTurnIndex: 13, expiringPlayerIndex: 1, extraParams: null },
      flushView: true,
    }])
    assert.deepEqual(result.units, [unloadedEnemy, loadedEnemy])

    const missingBuffTypeEnemy = createUnit({ owner: 2, teamIndex: 2 })
    const missingBuffTypeResult = executeAsLocalWar({
      skillCfg: CoSkillCfg.fromJson({
        instantManual: {
          unitAttributes: {
            conditions,
            enemyAddBuff: { turns: 2 },
          },
        },
      }),
      player: { getPlayerIndex: () => 1, getTeamIndex: () => 1, getWar: () => createWar({ units: [missingBuffTypeEnemy] }) },
      skillUserCoGridIndexList: [],
      skillUserCoZoneRadius: 2,
      isFastExecute: true,
    })
    assert.deepEqual(missingBuffTypeEnemy.buffHistory, [])
    assert.deepEqual(missingBuffTypeResult.units, [])

    const noCondEnemy = createUnit({ owner: 2, teamIndex: 2 })
    const noCondResult = executeAsLocalWar({
      skillCfg: CoSkillCfg.fromJson({
        instantManual: {
          unitAttributes: {
            enemyAddBuff: { unitBuffTypeId: 8, turns: 3 },
          },
        },
      }),
      player: { getPlayerIndex: () => 1, getTeamIndex: () => 1, getWar: () => createWar({ units: [noCondEnemy] }) },
      skillUserCoGridIndexList: [],
      skillUserCoZoneRadius: 2,
      isFastExecute: true,
    })
    assert.deepEqual(noCondEnemy.buffHistory, [])
    assert.deepEqual(noCondResult.units, [])
  }
})
