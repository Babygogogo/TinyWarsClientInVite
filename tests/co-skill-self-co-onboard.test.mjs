import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'
import { readGameConfigBytes } from './helpers/load-game-config.mjs'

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
  return load('SelfCoOnboard')
}

function createUnit({
  owner = 1,
  unitType = 1,
  inArea = true,
  tile = 2,
  loaded = false,
  isCoOnboard = false,
} = {}) {
  return {
    isCoOnboard,
    flushCount: 0,
    getPlayerIndex: () => owner,
    getUnitTypeId: () => unitType,
    getGridIndex: () => ({ tile, checkIsInsideCoSkillArea: () => inArea }),
    checkIsMeetLoadedState: state => state === 0 || (state === 1 && !loaded) || (state === 2 && loaded),
    getIsCoOnboard() { return this.isCoOnboard },
    setIsCoOnboard(value) { this.isCoOnboard = value },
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

test('manual self CO onboard uses shared conditions, respects actIsCoOnboard, bypasses area when already onboard, and handles fast execute', async () => {
  const { executeAsLocalWar } = loadExecutor()
  const schema = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/CoSkillCfg.ts', import.meta.url))
  const { CoSkillCfg } = await (await loadModules(schema))(schema)

  const conditions = { coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 2, weatherCategoryId: 3, unitLoadedStateId: 1 }

  for (const [actIsCoOnboard, weather, isFastExecute] of [
    [false, 3, false],
    [false, 3, true],
    [true, 3, false],
    [true, 3, true],
    [false, 1, false],
  ]) {
    const nonOnboardInArea = createUnit({ isCoOnboard: false, inArea: true })
    const onboardOutOfArea = createUnit({ isCoOnboard: true, inArea: false })
    const excluded = [
      createUnit({ owner: 2, isCoOnboard: !actIsCoOnboard }),
      createUnit({ unitType: 2, isCoOnboard: !actIsCoOnboard }),
      createUnit({ inArea: false, isCoOnboard: false }),
      createUnit({ tile: 1, isCoOnboard: !actIsCoOnboard }),
      createUnit({ loaded: true, isCoOnboard: !actIsCoOnboard }),
    ]
    const war = createWar({ units: [nonOnboardInArea, onboardOutOfArea, ...excluded], weather })
    const skillCfg = CoSkillCfg.fromJson({
      instantManual: {
        unitAttributes: {
          conditions,
          selfCoOnboard: { actIsCoOnboard },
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

    const expectedChanged = weather === 3
      ? (actIsCoOnboard ? [nonOnboardInArea] : [onboardOutOfArea])
      : []

    assert.deepEqual(result.units, expectedChanged)
    assert.equal(nonOnboardInArea.getIsCoOnboard(), weather === 3 && actIsCoOnboard ? true : false)
    assert.equal(onboardOutOfArea.getIsCoOnboard(), weather === 3 && !actIsCoOnboard ? false : true)
    assert.equal(nonOnboardInArea.flushCount, expectedChanged.includes(nonOnboardInArea) && !isFastExecute ? 1 : 0)
    assert.equal(onboardOutOfArea.flushCount, expectedChanged.includes(onboardOutOfArea) && !isFastExecute ? 1 : 0)

    for (const unit of excluded) {
      assert.equal(unit.flushCount, 0)
    }
    assert.equal(excluded[0].getIsCoOnboard(), !actIsCoOnboard)
    assert.equal(excluded[1].getIsCoOnboard(), !actIsCoOnboard)
    assert.equal(excluded[2].getIsCoOnboard(), false)
    assert.equal(excluded[3].getIsCoOnboard(), !actIsCoOnboard)
    assert.equal(excluded[4].getIsCoOnboard(), !actIsCoOnboard)
  }

  // LoadedStateId.AnyState (0) and LoadedStateId.Loaded (2), plus missing fields skip execution
  {
    const unloadedUnit = createUnit({ loaded: false, isCoOnboard: true })
    const loadedUnit = createUnit({ loaded: true, isCoOnboard: true })
    const war = createWar({ units: [unloadedUnit, loadedUnit], weather: 3 })
    const resLoadedOnly = executeAsLocalWar({
      skillCfg: CoSkillCfg.fromJson({
        instantManual: {
          unitAttributes: {
            conditions: { ...conditions, unitLoadedStateId: 2 },
            selfCoOnboard: { actIsCoOnboard: false },
          },
        },
      }),
      player: { getPlayerIndex: () => 1, getWar: () => war },
      skillUserCoGridIndexList: [],
      skillUserCoZoneRadius: 2,
      isFastExecute: false,
    })
    assert.deepEqual(resLoadedOnly.units, [loadedUnit])
    assert.equal(unloadedUnit.getIsCoOnboard(), true)
    assert.equal(loadedUnit.getIsCoOnboard(), false)

    loadedUnit.setIsCoOnboard(true)
    const resAny = executeAsLocalWar({
      skillCfg: CoSkillCfg.fromJson({
        instantManual: {
          unitAttributes: {
            conditions: { ...conditions, unitLoadedStateId: 0 },
            selfCoOnboard: { actIsCoOnboard: false },
          },
        },
      }),
      player: { getPlayerIndex: () => 1, getWar: () => war },
      skillUserCoGridIndexList: [],
      skillUserCoZoneRadius: 2,
      isFastExecute: false,
    })
    assert.deepEqual(resAny.units, [unloadedUnit, loadedUnit])
    assert.equal(unloadedUnit.getIsCoOnboard(), false)
    assert.equal(loadedUnit.getIsCoOnboard(), false)

    for (const cfgJson of [
      { instantManual: { unitAttributes: { conditions } } },
      { instantManual: { unitAttributes: { conditions, selfCoOnboard: {} } } },
      { instantManual: { unitAttributes: { selfCoOnboard: { actIsCoOnboard: false } } } },
    ]) {
      const unit = createUnit({ isCoOnboard: true })
      const res = executeAsLocalWar({
        skillCfg: CoSkillCfg.fromJson(cfgJson),
        player: { getPlayerIndex: () => 1, getWar: () => createWar({ units: [unit] }) },
        skillUserCoGridIndexList: [],
        skillUserCoZoneRadius: 2,
        isFastExecute: true,
      })
      assert.equal(unit.getIsCoOnboard(), true)
      assert.deepEqual(res.units, [])
    }
  }
})

test('all generated configurations migrate selfCoOnboard into unitAttributes with wire-preserved actIsCoOnboard', async () => {
  const fullConfigSchema = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/FullConfig.ts', import.meta.url))
  const coSkillSchema = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/CoSkillCfg.ts', import.meta.url))
  const load = await loadModules(fullConfigSchema)
  const { FullConfig } = await load(fullConfigSchema)
  const { CoSkillCfg } = await load(coSkillSchema)

  const expectedByVersion = {
    A0000000: [59000202],
    B0000000: [4000202, 11000202, 14000102, 59000202, 66000202],
    B0000001: [4000202, 11000202, 14000102, 59000202, 66000202],
    B0000002: [4000202, 11000202, 14000102, 59000202, 66000202],
    B0000003: [4000202, 11000202, 14000102, 59000202, 66000202],
    C0000000: [59000202],
    D0000000: [59000202],
  }

  for (const [version, expectedSkillIds] of Object.entries(expectedByVersion)) {
    const config = FullConfig.decode(readGameConfigBytes(version))
    const effects = config.getCoSkill().filter(skill => skill.getInstantManual()?.getUnitAttributes()?.getSelfCoOnboard())
    assert.deepEqual(Array.from(effects, e => e.getSkillId()), expectedSkillIds)
    for (const rawSkill of effects) {
      const skill = CoSkillCfg.decode(rawSkill.encode())
      const attributes = skill.getInstantManual().getUnitAttributes()
      assert.deepEqual(JSON.parse(JSON.stringify(attributes.getConditions().toJson())), {
        coSkillAreaTypeId: 2,
        unitCategoryId: 1,
        tileCategoryId: 1,
        weatherCategoryId: 1,
        unitLoadedStateId: 0,
      })
      const selfCoOnboard = attributes.getSelfCoOnboard()
      assert.equal(selfCoOnboard.checkHasActIsCoOnboard(), true)
      assert.equal(selfCoOnboard.getActIsCoOnboard(), false)
    }
  }
})
