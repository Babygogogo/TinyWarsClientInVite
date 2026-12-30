import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'
import { readGameConfigBytes } from './helpers/load-game-config.mjs'

const CLIENT_ERR_INVALID_ACTION_STATE = 1003720

function loadExecutors() {
  const internal = {
    Helpers_Misc: {
      getExisted: value => value,
      newError: (message, code) => Object.assign(new Error(message), { code }),
    },
    Units_Constants: {
      ActionStateId: { Idle: 0, Acted: 1 },
    },
    Utils_ClientErrorCode: {
      ClientErrorCode: {
        WarCoSkillHelpers_ExeSelfUnitActionState_00: CLIENT_ERR_INVALID_ACTION_STATE,
      },
    },
    AuxiliaryTypes_ChangedThingsForWarOperation: {
      ChangedThingsForWarOperation: class {
        units = []
        addUnit(unit) { this.units.push(unit) }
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
    vm.runInNewContext(compiled, { exports, require: () => internalProxy })
    return exports
  }
  internal.CoSkills_Utils_InstantManual_UnitAttributes_Conditions = load('../src/coSkills/utils/instantManual/unitAttributes/Conditions.ts')
  return {
    selfActionState: load('../src/coSkills/utils/instantManual/unitAttributes/SelfActionState.ts'),
    botsUtils: load('../src/bots/Utils.ts'),
  }
}

function createUnit({
  owner = 1,
  unitType = 1,
  inArea = true,
  tile = 2,
  loaded = false,
  isCoOnboard = false,
  actionState = 1,
} = {}) {
  return {
    actionState,
    flushCount: 0,
    getPlayerIndex: () => owner,
    getUnitTypeId: () => unitType,
    getGridIndex: () => ({ tile, checkIsInsideCoSkillArea: () => inArea }),
    getIsCoOnboard: () => isCoOnboard,
    checkIsMeetLoadedState: state => state === 0 || (state === 1 && !loaded) || (state === 2 && loaded),
    getActionState() { return this.actionState },
    setActionState(value) { this.actionState = value },
    flushDataToView() { this.flushCount += 1 },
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

test('manual self action state uses shared conditions, respects conIsCoOnboard, validates actionState, and handles fast execute', async () => {
  const { selfActionState: { executeAsLocalWar } } = loadExecutors()
  const schema = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/CoSkillCfg.ts', import.meta.url))
  const { CoSkillCfg } = await (await loadModules(schema))(schema)

  const conditions = { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 2, weatherCategoryId: 3, unitLoadedStateId: 1 }

  for (const [conIsCoOnboard, actUnitActionStateId, initialState, weather, isFastExecute, expectedNonOnboard, expectedOnboard] of [
    [undefined, 0, 1, 3, false, 0, 0],
    [true, 1, 0, 3, true, 0, 1],
    [false, 0, 1, 3, false, 0, 1],
    [undefined, 0, 1, 1, false, 1, 1],
  ]) {
    const nonOnboardTarget = createUnit({ actionState: initialState, isCoOnboard: false })
    const onboardTarget = createUnit({ actionState: initialState, inArea: false, isCoOnboard: true })
    const excluded = [
      createUnit({ owner: 2, actionState: initialState }),
      createUnit({ unitType: 2, actionState: initialState }),
      createUnit({ inArea: false, isCoOnboard: false, actionState: initialState }),
      createUnit({ tile: 1, actionState: initialState }),
      createUnit({ loaded: true, actionState: initialState }),
    ]
    const war = createWar({ units: [nonOnboardTarget, onboardTarget, ...excluded], weather })
    const selfActionState = conIsCoOnboard === undefined
      ? { actUnitActionStateId }
      : { conIsCoOnboard, actUnitActionStateId }
    const skillCfg = CoSkillCfg.fromJson({
      instantManual: {
        unitAttributes: {
          conditions,
          selfActionState,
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

    assert.equal(nonOnboardTarget.getActionState(), expectedNonOnboard)
    assert.equal(onboardTarget.getActionState(), expectedOnboard)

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
      assert.equal(unit.getActionState(), initialState)
      assert.equal(unit.flushCount, 0)
    }
  }

  // LoadedStateId.AnyState (0) and LoadedStateId.Loaded (2)
  {
    const unloadedUnit = createUnit({ loaded: false, actionState: 1 })
    const loadedUnit = createUnit({ loaded: true, actionState: 1 })
    const war = createWar({ units: [unloadedUnit, loadedUnit], weather: 3 })
    const resAny = executeAsLocalWar({
      skillCfg: CoSkillCfg.fromJson({
        instantManual: {
          unitAttributes: {
            conditions: { ...conditions, unitLoadedStateId: 0 },
            selfActionState: { actUnitActionStateId: 0 },
          },
        },
      }),
      player: { getPlayerIndex: () => 1, getWar: () => war },
      skillUserCoGridIndexList: [],
      skillUserCoZoneRadius: 2,
      isFastExecute: false,
    })
    assert.deepEqual(resAny.units, [unloadedUnit, loadedUnit])
    assert.equal(unloadedUnit.getActionState(), 0)
    assert.equal(loadedUnit.getActionState(), 0)

    const resLoadedOnly = executeAsLocalWar({
      skillCfg: CoSkillCfg.fromJson({
        instantManual: {
          unitAttributes: {
            conditions: { ...conditions, unitLoadedStateId: 2 },
            selfActionState: { actUnitActionStateId: 1 },
          },
        },
      }),
      player: { getPlayerIndex: () => 1, getWar: () => war },
      skillUserCoGridIndexList: [],
      skillUserCoZoneRadius: 2,
      isFastExecute: true,
    })
    assert.deepEqual(resLoadedOnly.units, [loadedUnit])
    assert.equal(unloadedUnit.getActionState(), 0)
    assert.equal(loadedUnit.getActionState(), 1)
  }

  // Invalid actUnitActionStateId throws, and missing selfActionState / actUnitActionStateId / conditions are no-ops
  assert.throws(
    () => executeAsLocalWar({
      skillCfg: CoSkillCfg.fromJson({
        instantManual: {
          unitAttributes: {
            conditions,
            selfActionState: { actUnitActionStateId: 2 },
          },
        },
      }),
      player: { getPlayerIndex: () => 1, getWar: () => createWar({ units: [] }) },
      skillUserCoGridIndexList: [],
      skillUserCoZoneRadius: 2,
      isFastExecute: true,
    }),
    err => err.code === CLIENT_ERR_INVALID_ACTION_STATE,
  )

  for (const cfgJson of [
    { instantManual: { unitAttributes: { conditions } } },
    { instantManual: { unitAttributes: { conditions, selfActionState: { conIsCoOnboard: true } } } },
    { instantManual: { unitAttributes: { selfActionState: { actUnitActionStateId: 0 } } } },
  ]) {
    const unit = createUnit({ actionState: 1 })
    const res = executeAsLocalWar({
      skillCfg: CoSkillCfg.fromJson(cfgJson),
      player: { getPlayerIndex: () => 1, getWar: () => createWar({ units: [unit] }) },
      skillUserCoGridIndexList: [],
      skillUserCoZoneRadius: 2,
      isFastExecute: true,
    })
    assert.equal(unit.getActionState(), 1)
    assert.deepEqual(res.units, [])
  }
})

test('Bots_Utils.getUnitTypeSetForCoSkillSetUnitIdle reads unitAttributes.selfActionState and conditions.unitCategoryId', async () => {
  const { botsUtils: { getUnitTypeSetForCoSkillSetUnitIdle } } = loadExecutors()
  const schema = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/CoSkillCfg.ts', import.meta.url))
  const { CoSkillCfg } = await (await loadModules(schema))(schema)

  const skills = new Map([
    [1, CoSkillCfg.fromJson({
      skillId: 1,
      instantManual: {
        unitAttributes: {
          conditions: { coSkillAreaTypeId: 2, unitCategoryId: 8, tileCategoryId: 1, weatherCategoryId: 1, unitLoadedStateId: 0 },
          selfActionState: { actUnitActionStateId: 0 },
        },
      },
    })],
    [2, CoSkillCfg.fromJson({
      skillId: 2,
      instantManual: {
        unitAttributes: {
          conditions: { coSkillAreaTypeId: 2, unitCategoryId: 4, tileCategoryId: 1, weatherCategoryId: 1, unitLoadedStateId: 0 },
          selfActionState: { actUnitActionStateId: 1 },
        },
      },
    })],
    [3, CoSkillCfg.fromJson({
      skillId: 3,
      instantManual: {
        unitAttributes: {
          selfActionState: { actUnitActionStateId: 0 },
        },
      },
    })],
  ])

  const unitTypes = getUnitTypeSetForCoSkillSetUnitIdle(
    { getCoSkills: () => [1, 2, 3] },
    1,
    {
      getCoSkillCfg: id => skills.get(id),
      getUnitTypesByCategory: cat => (cat === 8 ? [9, 10] : cat === 4 ? [14, 15] : []),
    },
  )
  assert.deepEqual([...unitTypes], [9, 10])
})

test('all generated configurations migrate selfUnitActionState into unitAttributes.selfActionState with explicit actUnitActionStateId', async () => {
  const fullConfigSchema = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/FullConfig.ts', import.meta.url))
  const coSkillSchema = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/CoSkillCfg.ts', import.meta.url))
  const load = await loadModules(fullConfigSchema)
  const { FullConfig } = await load(fullConfigSchema)
  const { CoSkillCfg } = await load(coSkillSchema)

  const expectedByVersion = {
    A0000000: {
      54001201: { unitCategoryId: 1, conIsCoOnboard: true, actUnitActionStateId: 0 },
    },
    B0000000: {
      5000202: { unitCategoryId: 8, conIsCoOnboard: null, actUnitActionStateId: 0 },
      5001202: { unitCategoryId: 8, conIsCoOnboard: null, actUnitActionStateId: 0 },
      6000202: { unitCategoryId: 4, conIsCoOnboard: null, actUnitActionStateId: 0 },
      32000101: { unitCategoryId: 17, conIsCoOnboard: null, actUnitActionStateId: 0 },
      32000201: { unitCategoryId: 25, conIsCoOnboard: null, actUnitActionStateId: 0 },
    },
    B0000001: {
      5000202: { unitCategoryId: 8, conIsCoOnboard: null, actUnitActionStateId: 0 },
      5001202: { unitCategoryId: 8, conIsCoOnboard: null, actUnitActionStateId: 0 },
      6000202: { unitCategoryId: 4, conIsCoOnboard: null, actUnitActionStateId: 0 },
      32000101: { unitCategoryId: 17, conIsCoOnboard: null, actUnitActionStateId: 0 },
      32000201: { unitCategoryId: 25, conIsCoOnboard: null, actUnitActionStateId: 0 },
      32001101: { unitCategoryId: 25, conIsCoOnboard: null, actUnitActionStateId: 0 },
      32001201: { unitCategoryId: 25, conIsCoOnboard: null, actUnitActionStateId: 0 },
    },
    B0000002: {
      5000202: { unitCategoryId: 8, conIsCoOnboard: null, actUnitActionStateId: 0 },
      5001202: { unitCategoryId: 8, conIsCoOnboard: null, actUnitActionStateId: 0 },
      6000202: { unitCategoryId: 4, conIsCoOnboard: null, actUnitActionStateId: 0 },
      32000101: { unitCategoryId: 17, conIsCoOnboard: null, actUnitActionStateId: 0 },
      32000201: { unitCategoryId: 25, conIsCoOnboard: null, actUnitActionStateId: 0 },
      32001101: { unitCategoryId: 25, conIsCoOnboard: null, actUnitActionStateId: 0 },
      32001201: { unitCategoryId: 25, conIsCoOnboard: null, actUnitActionStateId: 0 },
    },
    B0000003: {
      5000202: { unitCategoryId: 8, conIsCoOnboard: null, actUnitActionStateId: 0 },
      5001202: { unitCategoryId: 8, conIsCoOnboard: null, actUnitActionStateId: 0 },
      6000202: { unitCategoryId: 4, conIsCoOnboard: null, actUnitActionStateId: 0 },
      32000101: { unitCategoryId: 17, conIsCoOnboard: null, actUnitActionStateId: 0 },
      32000201: { unitCategoryId: 25, conIsCoOnboard: null, actUnitActionStateId: 0 },
      32001101: { unitCategoryId: 25, conIsCoOnboard: null, actUnitActionStateId: 0 },
      32001201: { unitCategoryId: 25, conIsCoOnboard: null, actUnitActionStateId: 0 },
    },
    C0000000: {},
    D0000000: {
      32000101: { unitCategoryId: 36, conIsCoOnboard: null, actUnitActionStateId: 0 },
      32000201: { unitCategoryId: 36, conIsCoOnboard: null, actUnitActionStateId: 0 },
    },
  }

  for (const [version, expectedSkills] of Object.entries(expectedByVersion)) {
    const config = FullConfig.decode(readGameConfigBytes(version))
    const effects = config.getCoSkill().filter(skill => skill.getInstantManual()?.getUnitAttributes()?.getSelfActionState())
    assert.deepEqual(
      Array.from(effects, e => e.getSkillId()),
      Object.keys(expectedSkills).map(Number),
    )

    for (const rawSkill of effects) {
      const skill = CoSkillCfg.decode(rawSkill.encode())
      const expected = expectedSkills[skill.getSkillId()]
      const attributes = skill.getInstantManual().getUnitAttributes()
      assert.deepEqual(JSON.parse(JSON.stringify(attributes.getConditions().toJson())), {
        coSkillAreaTypeId: 2,
        unitCategoryId: expected.unitCategoryId,
        tileCategoryId: 1,
        weatherCategoryId: 1,
        unitLoadedStateId: 0,
      })
      const selfActionState = attributes.getSelfActionState()
      assert.equal(selfActionState.checkHasConIsCoOnboard(), expected.conIsCoOnboard !== null)
      assert.equal(selfActionState.getConIsCoOnboard() ?? null, expected.conIsCoOnboard)
      assert.equal(selfActionState.checkHasActUnitActionStateId(), true)
      assert.equal(selfActionState.getActUnitActionStateId(), expected.actUnitActionStateId)
    }
  }
})
