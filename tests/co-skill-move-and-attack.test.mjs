import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'

const runtime = (async () => {
  const filename = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/CoSkillCfg/Persistent/SelfUnitCommonAttributes.ts', import.meta.url))
  const module = await loadModules(filename)
  const { SelfUnitCommonAttributes } = await module(filename)
  const internal = {
    Helpers_Misc: {
      getExisted(value) {
        if (value == null) {
          throw new Error('Empty value')
        }
        return value
      },
      createLazyFunc: fn => {
        let value
        return () => value ??= fn()
      },
    },
  }
  const load = name => {
    const code = ts.transpileModule(readFileSync(new URL(`../src/${name}.ts`, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } }).outputText
    const context = {
      exports: {},
      require: specifier => {
        if (specifier.endsWith('/internal.ts')) return internal
        assert.match(specifier, /\/proto\//)
        return {}
      },
    }
    vm.runInNewContext(code, context)
    return context.exports
  }
  internal.CoSkills_Utils_Persistent_SelfUnitCommonAttributes_Conditions =
    load('coSkills/utils/persistent/selfUnitCommonAttributes/Conditions')
  internal.CoSkills_Utils_Persistent_SelfUnitCommonAttributes_MoveAndAttack =
    load('coSkills/utils/persistent/selfUnitCommonAttributes/MoveAndAttack')
  return {
    SelfUnitCommonAttributes,
    moveAndAttack: internal.CoSkills_Utils_Persistent_SelfUnitCommonAttributes_MoveAndAttack,
    Unit: load('units/Unit').Unit,
  }
})()

const gameConfig = {
  checkIsUnitTypeInCategory: (type, category) => category === 1 || type === category,
  checkIsTileTypeInCategory: (type, category) => category === 1 || type === category,
  checkIsWeatherTypeInCategory: (type, category) => category === 1 || type === category,
}
const conditions = { coSkillAreaTypeId: 2, unitCategoryId: 11, tileCategoryId: 21, weatherCategoryId: 31 }

test('MoveAndAttack.isAble distinguishes unset, false, and true in protobuf round trips', async () => {
  const { SelfUnitCommonAttributes } = await runtime

  const withFalse = SelfUnitCommonAttributes.fromJson({ conditions, moveAndAttack: { isAble: false } }).clone()
  assert.equal(withFalse.getMoveAndAttack().checkHasIsAble(), true)
  assert.equal(withFalse.getMoveAndAttack().getIsAble(), false)

  const withTrue = SelfUnitCommonAttributes.fromJson({ conditions, moveAndAttack: { isAble: true } }).clone()
  assert.equal(withTrue.getMoveAndAttack().checkHasIsAble(), true)
  assert.equal(withTrue.getMoveAndAttack().getIsAble(), true)

  const unset = SelfUnitCommonAttributes.fromJson({ conditions, moveAndAttack: {} }).clone()
  assert.equal(unset.getMoveAndAttack().checkHasIsAble(), false)
  assert.equal(unset.getMoveAndAttack().getIsAble(), undefined)
})

test('MoveAndAttack helper evaluates shared conditions, CO-onboard exemptions, and missing fields', async () => {
  const { SelfUnitCommonAttributes, moveAndAttack } = await runtime

  for (const expected of [true, false]) {
    const cfg = SelfUnitCommonAttributes.fromJson({ conditions, moveAndAttack: { isAble: expected } })
    for (const unitTypeId of [11, 12]) {
      for (const tileTypeId of [21, 22]) {
        for (const weatherTypeId of [31, 32]) {
          for (const isCoOnboard of [false, true]) {
            for (const inside of [false, true]) {
              const gridIndex = {
                checkIsInsideCoSkillArea: args => {
                  assert.equal(args.coSkillAreaType, 2)
                  assert.equal(args.coZoneRadius, 3)
                  return inside
                },
              }
              const categoriesMatch = unitTypeId === 11 && tileTypeId === 21 && weatherTypeId === 31
              assert.equal(
                moveAndAttack.checkIsAble({
                  cfg,
                  gameConfig,
                  unitTypeId,
                  tileTypeId,
                  weatherTypeId,
                  isCoOnboard,
                  gridIndex,
                  coZoneRadius: 3,
                  getCoGridIndexArrayOnMap: () => [],
                }),
                categoriesMatch && (inside || isCoOnboard) ? expected : null,
              )
            }
          }
        }
      }
    }
  }

  const onboardOnlyCfg = SelfUnitCommonAttributes.fromJson({
    conditions: { ...conditions, isCoOnboard: true },
    moveAndAttack: { isAble: true },
  })
  const gridIndex = { checkIsInsideCoSkillArea: () => true }
  const baseArgs = {
    gameConfig,
    unitTypeId: 11,
    tileTypeId: 21,
    weatherTypeId: 31,
    gridIndex,
    coZoneRadius: 3,
    getCoGridIndexArrayOnMap: () => [],
  }
  assert.equal(moveAndAttack.checkIsAble({ ...baseArgs, cfg: onboardOnlyCfg, isCoOnboard: false }), null)
  assert.equal(moveAndAttack.checkIsAble({ ...baseArgs, cfg: onboardOnlyCfg, isCoOnboard: true }), true)

  for (const absent of [
    null,
    SelfUnitCommonAttributes.fromJson({ conditions }),
    SelfUnitCommonAttributes.fromJson({ moveAndAttack: { isAble: true } }),
  ]) {
    assert.equal(moveAndAttack.checkIsAble({ ...baseArgs, cfg: absent, isCoOnboard: true }), null)
  }

  const missingIsAble = SelfUnitCommonAttributes.fromJson({ conditions, moveAndAttack: {} })
  assert.throws(() => moveAndAttack.checkIsAble({ ...baseArgs, cfg: missingIsAble, isCoOnboard: true }))
})

test('Unit.getFinalCanAttackAfterMoving follows OPA > first matching CO skill > template default using pre-move grid', async () => {
  const { SelfUnitCommonAttributes, Unit } = await runtime

  const skills = new Map([
    [1, SelfUnitCommonAttributes.fromJson({ conditions, moveAndAttack: { isAble: true } })],
    [2, SelfUnitCommonAttributes.fromJson({ conditions, moveAndAttack: { isAble: false } })],
    [3, SelfUnitCommonAttributes.fromJson({
      conditions: { ...conditions, unitCategoryId: 99 },
      moveAndAttack: { isAble: false },
    })],
    [4, SelfUnitCommonAttributes.fromJson({ conditions })],
  ])
  const config = {
    ...gameConfig,
    getCoSkillCfg: id => ({
      getPersistent: () => ({ getSelfUnitCommonAttributes: () => skills.get(id) ?? null }),
    }),
  }

  let currentSkills = []
  let opaCanAttackAfterMoving = null
  let templateCanAttackAfterMove = false
  let weatherTypeId = 31
  let isCoOnboard = false
  let startInside = true
  let startTileTypeId = 21

  const startGrid = {
    checkIsInsideCoSkillArea: () => startInside,
    getDistance: () => 2,
  }
  const destGrid = {
    checkIsInsideCoSkillArea: () => { throw new Error('Must evaluate at pre-move gridIndex, not destination') },
    getDistance: () => 2,
  }
  const targetGrid = {
    checkIsInsideCoSkillArea: () => false,
    getDistance: () => 2,
  }

  const targetUnit = {
    getTeamIndex: () => 2,
    getArmorType: () => 1,
    getIsDiving: () => false,
  }
  const unit = Object.assign(Object.create(Unit.prototype), {
    getPlayer: () => ({
      getCoZoneRadius: () => 3,
      getCoCurrentSkills: () => currentSkills,
      getCoGridIndexListOnMap: () => [],
    }),
    getGcData: () => config,
    getUnitTypeId: () => 11,
    getTeamIndex: () => 1,
    getIsCoOnboard: () => isCoOnboard,
    getGridIndex: () => startGrid,
    getLoaderUnitId: () => null,
    getPrimaryWeaponCurrentAmmo: () => 5,
    checkHasSecondaryWeapon: () => false,
    getBaseDamage: () => 55,
    getMinAttackRange: () => 1,
    getFinalMaxAttackRange: () => 3,
    getTemplateCfg: () => ({ getCanAttackAfterMove: () => templateCanAttackAfterMove }),
    getWar: () => ({
      getWarEventManager: () => ({ getOpaCanAttackAfterMoving: () => opaCanAttackAfterMoving }),
      getTileMap: () => ({
        getTile: grid => {
          if (grid === startGrid) return { getTileTypeId: () => startTileTypeId }
          if (grid === targetGrid) return { getTileTypeId: () => 22, getTeamIndex: () => 2, getArmorType: () => 1 }
          throw new Error('Unexpected tile lookup for MoveAndAttack evaluation')
        },
      }),
      getWeatherManager: () => ({ getCurrentWeatherType: () => weatherTypeId }),
      getUnitMap: () => ({
        getVisibleUnitOnMap: grid => (grid === targetGrid ? targetUnit : null),
      }),
    }),
  })

  // Fallback to template default when no OPA and no CO skills
  assert.equal(unit.getFinalCanAttackAfterMoving(), false)
  assert.equal(unit.checkCanAttackUnitAfterMovePath([startGrid, destGrid], targetGrid), false)
  templateCanAttackAfterMove = true
  assert.equal(unit.getFinalCanAttackAfterMoving(), true)
  assert.equal(unit.checkCanAttackUnitAfterMovePath([startGrid, destGrid], targetGrid), true)

  // CO skill overrides template default in both directions
  templateCanAttackAfterMove = false
  currentSkills = [1]
  assert.equal(unit.getFinalCanAttackAfterMoving(), true)
  assert.equal(unit.checkCanAttackTargetAfterMovePath([startGrid, destGrid], targetGrid), true)
  assert.equal(unit.checkCanAttackUnitAfterMovePath([startGrid, destGrid], targetGrid), true)

  templateCanAttackAfterMove = true
  currentSkills = [2]
  assert.equal(unit.getFinalCanAttackAfterMoving(), false)
  assert.equal(unit.checkCanAttackTargetAfterMovePath([startGrid, destGrid], targetGrid), false)

  // Multiple CO skills: first matching skill in coCurrentSkills order wins
  currentSkills = [1, 2]
  assert.equal(unit.getFinalCanAttackAfterMoving(), true)
  currentSkills = [2, 1]
  assert.equal(unit.getFinalCanAttackAfterMoving(), false)
  // Non-matching or effect-less skills are skipped before the first matching skill
  templateCanAttackAfterMove = false
  currentSkills = [3, 4, 1, 2]
  assert.equal(unit.getFinalCanAttackAfterMoving(), true)

  // OPA takes priority over CO skill
  opaCanAttackAfterMoving = false
  currentSkills = [1]
  assert.equal(unit.getFinalCanAttackAfterMoving(), false)
  opaCanAttackAfterMoving = true
  currentSkills = [2]
  assert.equal(unit.getFinalCanAttackAfterMoving(), true)
  opaCanAttackAfterMoving = null

  // Pre-move tile/area conditions control whether the CO skill applies
  templateCanAttackAfterMove = false
  currentSkills = [1]
  startInside = false
  assert.equal(unit.getFinalCanAttackAfterMoving(), false)
  isCoOnboard = true
  assert.equal(unit.getFinalCanAttackAfterMoving(), true)
  startTileTypeId = 22
  assert.equal(unit.getFinalCanAttackAfterMoving(), false)
  startTileTypeId = 21
  weatherTypeId = 32
  assert.equal(unit.getFinalCanAttackAfterMoving(), false)
})
