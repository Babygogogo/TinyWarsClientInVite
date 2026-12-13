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

  const AreaTypeId = {
    Zone: 0,
    OnMap: 1,
    Halo: 2,
  }

  function makeGridIndex(x, y) {
    return {
      getX: () => x,
      getY: () => y,
      getDistance(other) {
        return Math.abs(x - other.getX()) + Math.abs(y - other.getY())
      },
      getMinDistance(list) {
        let minDistance = Number.MAX_SAFE_INTEGER
        for (const other of list) {
          const distance = this.getDistance(other)
          if (distance < minDistance) minDistance = distance
        }
        return minDistance
      },
      checkIsInsideCoSkillArea({ coSkillAreaType, getCoGridIndexArrayOnMap, coZoneRadius }) {
        if (coSkillAreaType === AreaTypeId.Halo) {
          return true
        }
        if (coSkillAreaType === AreaTypeId.OnMap) {
          return getCoGridIndexArrayOnMap().length > 0
        }
        if (coSkillAreaType === AreaTypeId.Zone) {
          return this.getMinDistance(getCoGridIndexArrayOnMap()) <= coZoneRadius
        }
        throw new Error(`Invalid coSkillAreaType: ${coSkillAreaType}`)
      },
    }
  }

  function loadTsHelper(relativePath, internal) {
    const code = ts.transpileModule(
      readFileSync(new URL(relativePath, import.meta.url), 'utf8'),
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
    return context.exports
  }

  const internal = {
    CoSkills_Constants: {
      AreaTypeId,
    },
  }
  const conditionsHelper = loadTsHelper('../src/coSkills/utils/instantMisc/afterBattle/Conditions.ts', internal)
  internal.CoSkills_Utils_InstantMisc_AfterBattle_Conditions = conditionsHelper
  const selfFundHelper = loadTsHelper('../src/coSkills/utils/instantMisc/afterBattle/SelfFund.ts', internal)

  return {
    CoSkillCfg,
    AreaTypeId,
    makeGridIndex,
    conditionsHelper,
    selfFundHelper,
  }
})()

test('InstantMisc.AfterBattle replaces SelfFundAfterBattle and round trips fields', async () => {
  const { CoSkillCfg } = await runtime

  const instantMisc = CoSkillCfg.fromJson({
    skillId: 1,
    instantMisc: {
      afterBattle: {
        conditions: {
          coSkillAreaTypeId: 2,
          unitCategoryId: 7,
        },
        selfFund: {
          conversionPctFromDamageDealt: 30,
        },
      },
    },
  }).clone().getInstantMisc()

  assert.equal('getSelfFundAfterBattle' in instantMisc, false)
  assert.equal('checkHasSelfFundAfterBattle' in instantMisc, false)
  assert.equal('setSelfFundAfterBattle' in instantMisc, false)

  const cfg = instantMisc.getAfterBattle()
  assert.equal(cfg.getConditions().getCoSkillAreaTypeId(), 2)
  assert.equal(cfg.getConditions().getUnitCategoryId(), 7)
  assert.equal(cfg.getConditions().checkHasUnitCategoryId(), true)
  assert.equal(cfg.getSelfFund().getConversionPctFromDamageDealt(), 30)
  assert.deepEqual(JSON.parse(JSON.stringify(cfg.toJson())), {
    conditions: {
      coSkillAreaTypeId: 2,
      unitCategoryId: 7,
    },
    selfFund: {
      conversionPctFromDamageDealt: 30,
    },
  })

  const defaultCfg = CoSkillCfg.fromJson({
    skillId: 2,
    instantMisc: {
      afterBattle: {
        conditions: {
          coSkillAreaTypeId: 2,
        },
        selfFund: {
          conversionPctFromDamageDealt: 30,
        },
      },
    },
  }).clone().getInstantMisc().getAfterBattle()

  assert.equal(defaultCfg.getConditions().checkHasUnitCategoryId(), false)
  assert.equal(defaultCfg.getConditions().getUnitCategoryId(), 0)
})

test('AfterBattle.SelfFund.getTotalOffset matches Persistent.SelfUnitCommonAttributes semantics', async () => {
  const { CoSkillCfg, AreaTypeId, makeGridIndex, selfFundHelper } = await runtime
  const gameConfig = {
    checkIsUnitTypeInCategory: (unitTypeId, categoryId) => {
      if (categoryId === 1) return true
      if (categoryId === 0) return false
      return categoryId === 7 && unitTypeId === 101
    },
  }
  const coGrid = makeGridIndex(0, 0)
  const insideCozGrid = makeGridIndex(1, 1)
  const outsideCozGrid = makeGridIndex(5, 5)

  const zoneCfg = CoSkillCfg.fromJson({
    skillId: 1,
    instantMisc: {
      afterBattle: {
        conditions: {
          coSkillAreaTypeId: AreaTypeId.Zone,
          unitCategoryId: 7,
        },
        selfFund: {
          conversionPctFromDamageDealt: 30,
        },
      },
    },
  }).getInstantMisc().getAfterBattle()

  // Inside COZ, matching category
  assert.equal(selfFundHelper.getTotalOffset({
    cfg: zoneCfg,
    gameConfig,
    selfUnitTypeId: 101,
    isCoOnboard: false,
    gridIndex: insideCozGrid,
    coZoneRadius: 2,
    getCoGridIndexArrayOnMap: () => [coGrid],
    enemyNormalizedMaxHp: 10,
    enemyNormalizedLostHp: 5,
    enemyFinalProductionCost: 10000,
  }), 1500)

  // Outside COZ without CO onboard -> 0
  assert.equal(selfFundHelper.getTotalOffset({
    cfg: zoneCfg,
    gameConfig,
    selfUnitTypeId: 101,
    isCoOnboard: false,
    gridIndex: outsideCozGrid,
    coZoneRadius: 2,
    getCoGridIndexArrayOnMap: () => [coGrid],
    enemyNormalizedMaxHp: 10,
    enemyNormalizedLostHp: 5,
    enemyFinalProductionCost: 10000,
  }), 0)

  // CO onboard exemption -> passes even outside COZ and with empty CO grid list
  assert.equal(selfFundHelper.getTotalOffset({
    cfg: zoneCfg,
    gameConfig,
    selfUnitTypeId: 101,
    isCoOnboard: true,
    gridIndex: outsideCozGrid,
    coZoneRadius: 0,
    getCoGridIndexArrayOnMap: () => [],
    enemyNormalizedMaxHp: 10,
    enemyNormalizedLostHp: 5,
    enemyFinalProductionCost: 10000,
  }), 1500)

  // Non-matching unit category -> 0 even when CO onboard
  assert.equal(selfFundHelper.getTotalOffset({
    cfg: zoneCfg,
    gameConfig,
    selfUnitTypeId: 202,
    isCoOnboard: true,
    gridIndex: insideCozGrid,
    coZoneRadius: 2,
    getCoGridIndexArrayOnMap: () => [coGrid],
    enemyNormalizedMaxHp: 10,
    enemyNormalizedLostHp: 5,
    enemyFinalProductionCost: 10000,
  }), 0)

  // Zero lost HP or zero cost -> 0
  assert.equal(selfFundHelper.getTotalOffset({
    cfg: zoneCfg,
    gameConfig,
    selfUnitTypeId: 101,
    isCoOnboard: true,
    gridIndex: insideCozGrid,
    coZoneRadius: 2,
    getCoGridIndexArrayOnMap: () => [coGrid],
    enemyNormalizedMaxHp: 10,
    enemyNormalizedLostHp: 0,
    enemyFinalProductionCost: 10000,
  }), 0)

  assert.equal(selfFundHelper.getTotalOffset({
    cfg: zoneCfg,
    gameConfig,
    selfUnitTypeId: 101,
    isCoOnboard: true,
    gridIndex: insideCozGrid,
    coZoneRadius: 2,
    getCoGridIndexArrayOnMap: () => [coGrid],
    enemyNormalizedMaxHp: 10,
    enemyNormalizedLostHp: 5,
    enemyFinalProductionCost: 0,
  }), 0)

  // OnMap: passes outside COZ if CO is on map, fails if CO is not on map
  const onMapCfg = CoSkillCfg.fromJson({
    skillId: 2,
    instantMisc: {
      afterBattle: {
        conditions: {
          coSkillAreaTypeId: AreaTypeId.OnMap,
          unitCategoryId: 1,
        },
        selfFund: {
          conversionPctFromDamageDealt: 20,
        },
      },
    },
  }).getInstantMisc().getAfterBattle()

  assert.equal(selfFundHelper.getTotalOffset({
    cfg: onMapCfg,
    gameConfig,
    selfUnitTypeId: 202,
    isCoOnboard: false,
    gridIndex: outsideCozGrid,
    coZoneRadius: 0,
    getCoGridIndexArrayOnMap: () => [coGrid],
    enemyNormalizedMaxHp: 10,
    enemyNormalizedLostHp: 5,
    enemyFinalProductionCost: 10000,
  }), 1000)

  assert.equal(selfFundHelper.getTotalOffset({
    cfg: onMapCfg,
    gameConfig,
    selfUnitTypeId: 202,
    isCoOnboard: false,
    gridIndex: outsideCozGrid,
    coZoneRadius: 0,
    getCoGridIndexArrayOnMap: () => [],
    enemyNormalizedMaxHp: 10,
    enemyNormalizedLostHp: 5,
    enemyFinalProductionCost: 10000,
  }), 0)

  // Halo + negative offset + stacking
  const haloNegCfg = CoSkillCfg.fromJson({
    skillId: 3,
    instantMisc: {
      afterBattle: {
        conditions: {
          coSkillAreaTypeId: AreaTypeId.Halo,
          unitCategoryId: 1,
        },
        selfFund: {
          conversionPctFromDamageDealt: -25,
        },
      },
    },
  }).getInstantMisc().getAfterBattle()

  assert.equal(selfFundHelper.getTotalOffset({
    cfg: haloNegCfg,
    gameConfig,
    selfUnitTypeId: 202,
    isCoOnboard: false,
    gridIndex: outsideCozGrid,
    coZoneRadius: 0,
    getCoGridIndexArrayOnMap: () => [],
    enemyNormalizedMaxHp: 10,
    enemyNormalizedLostHp: 4,
    enemyFinalProductionCost: 8000,
  }), -800)

  assert.equal(
    selfFundHelper.getTotalOffset({
      cfg: zoneCfg,
      gameConfig,
      selfUnitTypeId: 101,
      isCoOnboard: false,
      gridIndex: insideCozGrid,
      coZoneRadius: 2,
      getCoGridIndexArrayOnMap: () => [coGrid],
      enemyNormalizedMaxHp: 10,
      enemyNormalizedLostHp: 4,
      enemyFinalProductionCost: 8000,
    }) + selfFundHelper.getTotalOffset({
      cfg: haloNegCfg,
      gameConfig,
      selfUnitTypeId: 101,
      isCoOnboard: false,
      gridIndex: insideCozGrid,
      coZoneRadius: 2,
      getCoGridIndexArrayOnMap: () => [coGrid],
      enemyNormalizedMaxHp: 10,
      enemyNormalizedLostHp: 4,
      enemyFinalProductionCost: 8000,
    }),
    160,
  )

  // Omitted unitCategoryId -> defaults to 0 (None) -> 0
  const omittedCategoryCfg = CoSkillCfg.fromJson({
    skillId: 4,
    instantMisc: {
      afterBattle: {
        conditions: {
          coSkillAreaTypeId: AreaTypeId.Halo,
        },
        selfFund: {
          conversionPctFromDamageDealt: 30,
        },
      },
    },
  }).getInstantMisc().getAfterBattle()

  assert.equal(selfFundHelper.getTotalOffset({
    cfg: omittedCategoryCfg,
    gameConfig,
    selfUnitTypeId: 101,
    isCoOnboard: true,
    gridIndex: insideCozGrid,
    coZoneRadius: 2,
    getCoGridIndexArrayOnMap: () => [coGrid],
    enemyNormalizedMaxHp: 10,
    enemyNormalizedLostHp: 5,
    enemyFinalProductionCost: 10000,
  }), 0)

  // Missing conditions or missing selfFund or null cfg -> 0
  const missingConditionsCfg = CoSkillCfg.fromJson({
    skillId: 5,
    instantMisc: {
      afterBattle: {
        selfFund: {
          conversionPctFromDamageDealt: 30,
        },
      },
    },
  }).getInstantMisc().getAfterBattle()

  assert.equal(selfFundHelper.getTotalOffset({
    cfg: missingConditionsCfg,
    gameConfig,
    selfUnitTypeId: 101,
    isCoOnboard: true,
    gridIndex: insideCozGrid,
    coZoneRadius: 2,
    getCoGridIndexArrayOnMap: () => [coGrid],
    enemyNormalizedMaxHp: 10,
    enemyNormalizedLostHp: 5,
    enemyFinalProductionCost: 10000,
  }), 0)

  const missingSelfFundCfg = CoSkillCfg.fromJson({
    skillId: 6,
    instantMisc: {
      afterBattle: {
        conditions: {
          coSkillAreaTypeId: AreaTypeId.Halo,
          unitCategoryId: 1,
        },
      },
    },
  }).getInstantMisc().getAfterBattle()

  assert.equal(selfFundHelper.getTotalOffset({
    cfg: missingSelfFundCfg,
    gameConfig,
    selfUnitTypeId: 101,
    isCoOnboard: true,
    gridIndex: insideCozGrid,
    coZoneRadius: 2,
    getCoGridIndexArrayOnMap: () => [coGrid],
    enemyNormalizedMaxHp: 10,
    enemyNormalizedLostHp: 5,
    enemyFinalProductionCost: 10000,
  }), 0)

  assert.equal(selfFundHelper.getTotalOffset({
    cfg: null,
    gameConfig,
    selfUnitTypeId: 101,
    isCoOnboard: true,
    gridIndex: insideCozGrid,
    coZoneRadius: 2,
    getCoGridIndexArrayOnMap: () => [coGrid],
    enemyNormalizedMaxHp: 10,
    enemyNormalizedLostHp: 5,
    enemyFinalProductionCost: 10000,
  }), 0)
})
