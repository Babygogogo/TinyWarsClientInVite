import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'

const runtime = (async () => {
  const filename = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/CoSkillCfg.ts', import.meta.url))
  const module = await loadModules(filename)
  const { CoSkillCfg } = await module(filename)

  const internal = {
    CoSkills_Constants: {
      AreaTypeId: {
        Zone: 0,
        Halo: 2,
      },
    },
  }

  const code = ts.transpileModule(
    readFileSync(new URL('../src/coSkills/utils/instantMisc/SelfFundAfterBattle.ts', import.meta.url), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const context = {
    exports: {},
    require: specifier => {
      if (specifier.endsWith('/internal.ts')) return internal
      assert.match(specifier, /\/proto\//)
      return {}
    },
  }
  vm.runInNewContext(code, context)

  return {
    CoSkillCfg,
    selfFundAfterBattle: context.exports,
  }
})()

test('InstantMisc.SelfFundAfterBattle uses unitCategoryId with default 0 and round trips fields', async () => {
  const { CoSkillCfg } = await runtime

  const cfg = CoSkillCfg.fromJson({
    skillId: 1,
    instantMisc: {
      selfFundAfterBattle: {
        coSkillAreaTypeId: 2,
        unitCategoryId: 7,
        conversionPctFromDamageDealt: 30,
      },
    },
  }).clone().getInstantMisc().getSelfFundAfterBattle()

  assert.equal(cfg.getCoSkillAreaTypeId(), 2)
  assert.equal(cfg.getUnitCategoryId(), 7)
  assert.equal(cfg.checkHasUnitCategoryId(), true)
  assert.equal(cfg.getConversionPctFromDamageDealt(), 30)
  assert.equal('getSelfUnitCategoryId' in cfg, false)
  assert.equal('checkHasSelfUnitCategoryId' in cfg, false)
  assert.equal('setSelfUnitCategoryId' in cfg, false)
  assert.equal('getEnemyUnitCategoryId' in cfg, false)
  assert.equal('checkHasEnemyUnitCategoryId' in cfg, false)
  assert.equal('setEnemyUnitCategoryId' in cfg, false)
  assert.deepEqual({ ...cfg.toJson() }, {
    coSkillAreaTypeId: 2,
    unitCategoryId: 7,
    conversionPctFromDamageDealt: 30,
  })

  const defaultCfg = CoSkillCfg.fromJson({
    skillId: 2,
    instantMisc: {
      selfFundAfterBattle: {
        coSkillAreaTypeId: 2,
        conversionPctFromDamageDealt: 30,
      },
    },
  }).clone().getInstantMisc().getSelfFundAfterBattle()

  assert.equal(defaultCfg.checkHasUnitCategoryId(), false)
  assert.equal(defaultCfg.getUnitCategoryId(), 0)
})

test('SelfFundAfterBattle.getTotalOffset filters by area and unitCategoryId', async () => {
  const { CoSkillCfg, selfFundAfterBattle } = await runtime
  const gameConfig = {
    checkIsUnitTypeInCategory: (unitTypeId, categoryId) => {
      if (categoryId === 1) return true
      if (categoryId === 0) return false
      return categoryId === 7 && unitTypeId === 101
    },
  }

  const zoneCfg = CoSkillCfg.fromJson({
    skillId: 1,
    instantMisc: {
      selfFundAfterBattle: {
        coSkillAreaTypeId: 0,
        unitCategoryId: 7,
        conversionPctFromDamageDealt: 30,
      },
    },
  }).getInstantMisc().getSelfFundAfterBattle()

  assert.equal(selfFundAfterBattle.getTotalOffset({
    cfg: zoneCfg,
    gameConfig,
    selfUnitTypeId: 101,
    isSelfInCoZone: true,
    enemyNormalizedMaxHp: 10,
    enemyNormalizedLostHp: 5,
    enemyFinalProductionCost: 10000,
  }), 1500)

  assert.equal(selfFundAfterBattle.getTotalOffset({
    cfg: zoneCfg,
    gameConfig,
    selfUnitTypeId: 101,
    isSelfInCoZone: false,
    enemyNormalizedMaxHp: 10,
    enemyNormalizedLostHp: 5,
    enemyFinalProductionCost: 10000,
  }), 0)

  assert.equal(selfFundAfterBattle.getTotalOffset({
    cfg: zoneCfg,
    gameConfig,
    selfUnitTypeId: 202,
    isSelfInCoZone: true,
    enemyNormalizedMaxHp: 10,
    enemyNormalizedLostHp: 5,
    enemyFinalProductionCost: 10000,
  }), 0)

  assert.equal(selfFundAfterBattle.getTotalOffset({
    cfg: zoneCfg,
    gameConfig,
    selfUnitTypeId: 101,
    isSelfInCoZone: true,
    enemyNormalizedMaxHp: 10,
    enemyNormalizedLostHp: 0,
    enemyFinalProductionCost: 10000,
  }), 0)

  assert.equal(selfFundAfterBattle.getTotalOffset({
    cfg: zoneCfg,
    gameConfig,
    selfUnitTypeId: 101,
    isSelfInCoZone: true,
    enemyNormalizedMaxHp: 10,
    enemyNormalizedLostHp: 5,
    enemyFinalProductionCost: 0,
  }), 0)

  const haloAllCfg = CoSkillCfg.fromJson({
    skillId: 2,
    instantMisc: {
      selfFundAfterBattle: {
        coSkillAreaTypeId: 2,
        unitCategoryId: 1,
        conversionPctFromDamageDealt: -25,
      },
    },
  }).getInstantMisc().getSelfFundAfterBattle()

  assert.equal(selfFundAfterBattle.getTotalOffset({
    cfg: haloAllCfg,
    gameConfig,
    selfUnitTypeId: 202,
    isSelfInCoZone: false,
    enemyNormalizedMaxHp: 10,
    enemyNormalizedLostHp: 4,
    enemyFinalProductionCost: 8000,
  }), -800)

  const omittedCategoryCfg = CoSkillCfg.fromJson({
    skillId: 3,
    instantMisc: {
      selfFundAfterBattle: {
        coSkillAreaTypeId: 2,
        conversionPctFromDamageDealt: 30,
      },
    },
  }).getInstantMisc().getSelfFundAfterBattle()

  assert.equal(selfFundAfterBattle.getTotalOffset({
    cfg: omittedCategoryCfg,
    gameConfig,
    selfUnitTypeId: 101,
    isSelfInCoZone: true,
    enemyNormalizedMaxHp: 10,
    enemyNormalizedLostHp: 5,
    enemyFinalProductionCost: 10000,
  }), 0)

  assert.equal(selfFundAfterBattle.getTotalOffset({
    cfg: null,
    gameConfig,
    selfUnitTypeId: 101,
    isSelfInCoZone: true,
    enemyNormalizedMaxHp: 10,
    enemyNormalizedLostHp: 5,
    enemyFinalProductionCost: 10000,
  }), 0)
})
