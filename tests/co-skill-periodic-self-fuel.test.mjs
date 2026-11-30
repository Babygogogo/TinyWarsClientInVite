import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'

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
      getAllUnitsOnMapVisibleToTeams: (war, _teams) => new Set(war.getUnitMap().getAllUnits().filter(u => u.visible)),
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
  visible = true,
  currentFuel = 20,
  maxFuel = 99,
  currentAmmo = 2,
  maxAmmo = 9,
  currentHp = 50,
  maxHp = 100,
  productionCost = 10000,
} = {}) {
  return {
    unitId,
    visible,
    currentFuel,
    currentAmmo,
    currentHp,
    getUnitId: () => unitId,
    getPlayerIndex: () => owner,
    getUnitTypeId: () => unitType,
    getGridIndex: () => ({
      unitId,
      tileOwner,
      tileType,
      checkIsInsideCoSkillArea: () => inArea,
    }),
    getIsCoOnboard: () => isCoOnboard,
    checkIsMeetLoadedState: state => state === 0 || (state === 1 && !loaded) || (state === 2 && loaded),
    getActionState: () => 0,
    getMaxFuel: () => maxFuel,
    getCurrentFuel() { return this.currentFuel },
    setCurrentFuel(fuel) {
      if (fuel < 0 || fuel > maxFuel) {
        throw new Error(`Invalid fuel: ${fuel}`)
      }
      this.currentFuel = fuel
    },
    addCurrentFuel(delta) {
      this.setCurrentFuel(this.getCurrentFuel() + delta)
    },
    getPrimaryWeaponMaxAmmo: () => maxAmmo,
    getPrimaryWeaponCurrentAmmo() { return this.currentAmmo },
    addAndValidatePrimaryWeaponCurrentAmmo(delta) {
      if (delta === 0 || this.getPrimaryWeaponMaxAmmo() == null) return
      const next = Math.max(0, Math.min(maxAmmo, this.currentAmmo + delta))
      this.currentAmmo = next
    },
    getMaxHp: () => maxHp,
    getNormalizedMaxHp: () => Math.ceil(maxHp / 10),
    getCurrentHp() { return this.currentHp },
    getNormalizedCurrentHp() { return Math.ceil(this.currentHp / 10) },
    addCurrentHp(delta) { this.currentHp += delta },
    getProductionFinalCost: () => productionCost,
  }
}

function createTurnManager({ units, skills, skillCfgs, fund = 100000 }) {
  const supplyEffects = []
  const repairEffects = []
  const player = {
    fund,
    getCoId: () => 22,
    getCoZoneRadius: () => 2,
    getCoCurrentSkills: () => skills,
    getCoGridIndexListOnMap: () => [],
    getFund() { return this.fund },
    setFund(value) { this.fund = value },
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
      showEffectSupply: grid => supplyEffects.push(grid.unitId),
      showEffectRepair: grid => repairEffects.push(grid.unitId),
    }),
    getWarStatisticsManager: () => ({
      addUnitStatistics: () => {},
    }),
    getPlayerManager: () => ({
      getWatcherTeamIndexesForSelf: () => [1],
    }),
  }
  return {
    supplyEffects,
    repairEffects,
    turnManager: {
      getPlayerIndexInTurn: () => 1,
      getWar: () => war,
    },
  }
}

test('periodic selfFuel applies Conditions, positive/negative offsetPct, missing fields, and co-existing effects', async () => {
  const { recoverUnitByCo: { runAsLocalWar } } = loadRuntime()
  const schema = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/CoSkillCfg.ts', import.meta.url))
  const { CoSkillCfg } = await (await loadModules(schema))(schema)

  // 1. Conditions + positive offsetPct + CO-onboard exemption + supply visual effect
  const skillGain = CoSkillCfg.fromJson({
    skillId: 1,
    instantPeriodic: {
      unitAttributes: {
        conditions: {
          coSkillAreaTypeId: 2,
          unitCategoryId: 22,
          tileCategoryId: 7,
          unitLoadedStateId: 1,
          timing: 1,
        },
        selfFuel: {
          offsetPct: 50,
        },
      },
    },
  })

  // maxFuel=99, offsetPct=50 => floor(99 * 50 / 100) = 49
  const visibleDamagedFuel = createUnit({ unitId: 1, unitType: 22, currentFuel: 20, maxFuel: 99, visible: true })
  const hiddenDamagedFuel = createUnit({ unitId: 2, unitType: 22, currentFuel: 80, maxFuel: 99, visible: false })
  const onboardOutsideArea = createUnit({ unitId: 3, unitType: 22, currentFuel: 10, maxFuel: 99, inArea: false, isCoOnboard: true })
  const fullFuel = createUnit({ unitId: 4, unitType: 22, currentFuel: 99, maxFuel: 99 })
  const excluded = [
    createUnit({ unitId: 6, owner: 2, unitType: 22 }),
    createUnit({ unitId: 7, unitType: 3 }),
    createUnit({ unitId: 8, unitType: 22, loaded: true }),
    createUnit({ unitId: 9, unitType: 22, inArea: false, isCoOnboard: false }),
    createUnit({ unitId: 10, unitType: 22, tileType: 8 }),
  ]

  const run1 = createTurnManager({
    units: [visibleDamagedFuel, hiddenDamagedFuel, onboardOutsideArea, fullFuel, ...excluded],
    skills: [1],
    skillCfgs: new Map([[1, skillGain]]),
  })
  const changed1 = runAsLocalWar(run1.turnManager, 1, false)
  assert.equal(visibleDamagedFuel.getCurrentFuel(), 69)
  assert.equal(hiddenDamagedFuel.getCurrentFuel(), 99)
  assert.equal(onboardOutsideArea.getCurrentFuel(), 59)
  assert.equal(fullFuel.getCurrentFuel(), 99)
  assert.deepEqual(changed1.units.map(u => u.getUnitId()), [1, 2, 3])
  assert.deepEqual(run1.supplyEffects, [1, 3])
  for (const unit of excluded) {
    assert.equal(unit.getCurrentFuel(), 20)
  }

  // Non-matching timing is ignored
  const timingMismatchUnit = createUnit({ unitId: 11, unitType: 22, currentFuel: 10, maxFuel: 99 })
  const runMismatch = createTurnManager({
    units: [timingMismatchUnit],
    skills: [1],
    skillCfgs: new Map([[1, skillGain]]),
  })
  runAsLocalWar(runMismatch.turnManager, 0, false)
  assert.equal(timingMismatchUnit.getCurrentFuel(), 10)

  // 2. Negative offsetPct clamps at 0 without throwing, avoids empty-change tracking, and does not show supply effect
  const skillLoss = CoSkillCfg.fromJson({
    skillId: 2,
    instantPeriodic: {
      unitAttributes: {
        conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 0, timing: 0 },
        selfFuel: { offsetPct: -50 },
      },
    },
  })
  const unitWithFuel = createUnit({ unitId: 21, currentFuel: 30, maxFuel: 99 })
  const unitAtZero = createUnit({ unitId: 22, currentFuel: 0, maxFuel: 99 })
  const runLoss = createTurnManager({
    units: [unitWithFuel, unitAtZero],
    skills: [2],
    skillCfgs: new Map([[2, skillLoss]]),
  })
  const changedLoss = runAsLocalWar(runLoss.turnManager, 0, false)
  assert.equal(unitWithFuel.getCurrentFuel(), 0)
  assert.equal(unitAtZero.getCurrentFuel(), 0)
  assert.deepEqual(changedLoss.units.map(u => u.getUnitId()), [21])
  assert.deepEqual(runLoss.supplyEffects, [])

  // 3. Absent offsetPct or absent conditions does nothing
  const missingOffset = CoSkillCfg.fromJson({
    skillId: 3,
    instantPeriodic: {
      unitAttributes: {
        conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 0, timing: 0 },
        selfFuel: {},
      },
    },
  })
  const missingConditions = CoSkillCfg.fromJson({
    skillId: 4,
    instantPeriodic: {
      unitAttributes: {
        selfFuel: { offsetPct: 100 },
      },
    },
  })
  const untouched = createUnit({ unitId: 31, currentFuel: 10, maxFuel: 99 })
  const runMissing = createTurnManager({
    units: [untouched],
    skills: [3, 4],
    skillCfgs: new Map([[3, missingOffset], [4, missingConditions]]),
  })
  runAsLocalWar(runMissing.turnManager, 0, true)
  assert.equal(untouched.getCurrentFuel(), 10)

  // 4. Combined skill with selfHp, selfPrimaryAmmo, and selfFuel under unitAttributes executes all three
  const combined = CoSkillCfg.fromJson({
    skillId: 5,
    instantPeriodic: {
      unitAttributes: {
        conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 0 },
        selfHp: { actOffset: 1, actCostMultiplierPct: 0 },
        selfPrimaryAmmo: { offsetPct: 100 },
        selfFuel: { offsetPct: 100 },
      },
    },
  })
  const comboUnit = createUnit({ unitId: 41, currentHp: 50, currentAmmo: 1, maxAmmo: 9, currentFuel: 15, maxFuel: 99 })
  const runCombo = createTurnManager({
    units: [comboUnit],
    skills: [5],
    skillCfgs: new Map([[5, combined]]),
  })
  runAsLocalWar(runCombo.turnManager, 0, false)
  assert.equal(comboUnit.getCurrentHp(), 60)
  assert.equal(comboUnit.getPrimaryWeaponCurrentAmmo(), 9)
  assert.equal(comboUnit.getCurrentFuel(), 99)
  assert.deepEqual(runCombo.repairEffects, [41])
  assert.deepEqual(runCombo.supplyEffects, [41, 41])
})

test('all generated configurations migrate selfFuelRecovery into instantPeriodic.unitAttributes.{conditions,selfFuel}', async () => {
  const fullConfigSchema = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/FullConfig.ts', import.meta.url))
  const coSkillSchema = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/CoSkillCfg.ts', import.meta.url))
  const load = await loadModules(fullConfigSchema)
  const { FullConfig } = await load(fullConfigSchema)
  const { CoSkillCfg } = await load(coSkillSchema)

  const commonOther = {
    22000002: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 22, tileCategoryId: 1, unitLoadedStateId: 0, timing: 1 }, offsetPct: 100 },
    65000001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 0 }, offsetPct: 100 },
  }
  const expectedByVersion = {
    A0000000: {
      ...commonOther,
      65001001: { conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, unitLoadedStateId: 1, timing: 0 }, offsetPct: 100 },
    },
    B0000000: commonOther,
    B0000001: commonOther,
    B0000002: commonOther,
    B0000003: commonOther,
    C0000000: commonOther,
    D0000000: commonOther,
  }

  for (const [version, expectedSkills] of Object.entries(expectedByVersion)) {
    const config = FullConfig.decode(readFileSync(new URL(`../src/assets/resource/config/FullConfig${version}.bin`, import.meta.url)))
    const effects = config.getCoSkill().filter(skill => skill.getInstantPeriodic()?.getUnitAttributes()?.getSelfFuel())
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

      const selfFuel = attributes.getSelfFuel()
      assert.equal(selfFuel.checkHasOffsetPct(), true)
      assert.equal(selfFuel.getOffsetPct(), expected.offsetPct)
    }
  }
})
