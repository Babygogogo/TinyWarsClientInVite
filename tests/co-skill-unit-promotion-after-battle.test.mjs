import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'
import { readGameConfigBytes } from './helpers/load-game-config.mjs'

const runtime = (async () => {
  const filename = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/CoSkillCfg.ts', import.meta.url))
  const module = await loadModules(filename)
  const proto = {}
  for (const name of [
    'Config/CoSkillCfg',
    'Config/FullConfig',
    'Config/CoSkillCfg/InstantMisc',
    'Config/CoSkillCfg/InstantMisc/AfterBattle',
    'Config/CoSkillCfg/InstantMisc/AfterBattle/Conditions',
    'Config/CoSkillCfg/InstantMisc/AfterBattle/UnitPromotion',
    'Structure/BattleDamageInfo',
    'WarSerialization/SerialPlayer',
    'WarSerialization/TalentDrawTicket',
    'WarSerialization/WsUnitStatistics',
  ]) {
    Object.assign(proto, await module(fileURLToPath(new URL(`../src/proto/schema/CommonProto/${name}.ts`, import.meta.url))))
  }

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

  const internal = {
    Utils_ClientErrorCode: {
      ClientErrorCode: {
        Helpers_GetValueInRange_00: 1,
      },
    },
    Helpers_Misc: {
      getExisted: value => {
        if (value == null) throw new Error('Expected existed value')
        return value
      },
      newError: message => new Error(message),
    },
    Helpers_Collection: {},
    Helpers_Team: { encodeTeamIndex: () => 0 },
    GridMarks_Utils: {},
    Notifications_Dispatcher: { dispatch() {} },
    Users_Model: {},
    Players_Utils_Common: {},
    CoSkills_Utils_Common: {},
    CoSkills_Utils_Persistent_SelfUnitPermanentAttributes_Cost: { getTotalMultiplier: () => 1, getTotalOffset: () => 0 },
    CoSkills_Utils_InstantMisc_AfterBattle_SelfFund: { getTotalOffset: () => 0 },
    CoSkills_Utils_InstantMisc_AfterBattle_UnitCoOnboard: { checkCanCoOnboard: () => false },
    AuxiliaryTypes_ChangedThingsForWarOperation: {
      ChangedThingsForWarOperation: class {
        addUnit() {}
        addPlayer() {}
        addTile() {}
      },
    },
    AuxiliaryTypes_GridIndex: {
      GridIndex: {
        convertGridIndex: raw => raw ?? null,
      },
    },
    Destructions_Utils: { destroyUnitOnMapForWarDamageCalculator() {} },
    Visibilities_Utils: { getObserverTeamIndexListForUnitOnMap: () => null },
    Units_Constants: {
      Hp: { Normalizer: 10 },
      WeaponTypeId: { Primary: 0, Secondary: 1 },
    },
  }

  function loadSource(relativePath) {
    const code = ts.transpileModule(
      readFileSync(new URL(relativePath, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const context = {
      exports: {},
      require: specifier => {
        if (specifier.endsWith('/internal.ts')) return internal
        assert.match(specifier, /\/proto\//)
        return proto
      },
    }
    vm.runInNewContext(code, context)
    return context.exports
  }

  for (const [name, filename] of Object.entries({
    Numbers_Constants: '../src/numbers/Constants.ts',
    Numbers_Utils: '../src/numbers/Utils.ts',
    Cos_Constants: '../src/cos/Constants.ts',
    Cos_Utils: '../src/cos/Utils.ts',
    CoSkills_Constants: '../src/coSkills/Constants.ts',
    CoSkills_Types: '../src/coSkills/Types.ts',
    CoSkills_Utils_Persistent_SelfCoEnergy: '../src/coSkills/utils/persistent/SelfCoEnergy.ts',
    CoSkills_Utils_InstantMisc_AfterBattle_Conditions: '../src/coSkills/utils/instantMisc/afterBattle/Conditions.ts',
    CoSkills_Utils_InstantMisc_AfterBattle_UnitPromotion: '../src/coSkills/utils/instantMisc/afterBattle/UnitPromotion.ts',
    DamageCalculators_Constants: '../src/damageCalculators/Constants.ts',
    Players_Constants: '../src/players/Constants.ts',
    Players_Player: '../src/players/Player.ts',
    Units_Utils_Common: '../src/units/utils/Common.ts',
    AuxiliaryTypes_BattleInfo: '../src/auxiliaryTypes/BattleInfo.ts',
    DamageCalculators_Utils: '../src/damageCalculators/Utils.ts',
  })) {
    internal[name] = loadSource(filename)
  }

  return {
    proto,
    internal,
    CoSkillCfg: proto.CoSkillCfg,
    FullConfig: proto.FullConfig,
    AreaTypeId,
    makeGridIndex,
    unitPromotionHelper: internal.CoSkills_Utils_InstantMisc_AfterBattle_UnitPromotion,
  }
})()

test('InstantMisc.AfterBattle.UnitPromotion replaces SelfUnitPromotionAfterBattle and round trips fields', async () => {
  const { CoSkillCfg } = await runtime

  const instantMisc = CoSkillCfg.fromJson({
    skillId: 1,
    instantMisc: {
      afterBattle: {
        conditions: {
          coSkillAreaTypeId: 2,
          unitCategoryId: 1,
        },
        unitPromotion: {
          offsetFromDamageDealt: [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2],
          offsetFromKill: 1,
        },
      },
    },
  }).clone().getInstantMisc()

  assert.equal('getSelfUnitPromotionAfterBattle' in instantMisc, false)
  assert.equal('checkHasSelfUnitPromotionAfterBattle' in instantMisc, false)
  assert.equal('setSelfUnitPromotionAfterBattle' in instantMisc, false)

  const cfg = instantMisc.getAfterBattle()
  assert.equal(cfg.getConditions().getCoSkillAreaTypeId(), 2)
  assert.equal(cfg.getConditions().getUnitCategoryId(), 1)
  assert.deepEqual(Array.from(cfg.getUnitPromotion().getOffsetFromDamageDealt()), [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2])
  assert.equal(cfg.getUnitPromotion().getOffsetFromKill(), 1)
  assert.equal(cfg.getUnitPromotion().checkHasOffsetFromKill(), true)
  assert.deepEqual(JSON.parse(JSON.stringify(cfg.toJson())), {
    conditions: {
      coSkillAreaTypeId: 2,
      unitCategoryId: 1,
    },
    unitPromotion: {
      offsetFromDamageDealt: [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2],
      offsetFromKill: 1,
    },
  })

  const defaultCfg = CoSkillCfg.fromJson({
    skillId: 2,
    instantMisc: {
      afterBattle: {
        conditions: {
          coSkillAreaTypeId: 0,
        },
        unitPromotion: {
          offsetFromDamageDealt: [0, 1],
        },
      },
    },
  }).clone().getInstantMisc().getAfterBattle()

  assert.equal(defaultCfg.getConditions().checkHasUnitCategoryId(), false)
  assert.equal(defaultCfg.getConditions().getUnitCategoryId(), 0)
  assert.equal(defaultCfg.getUnitPromotion().checkHasOffsetFromKill(), false)
  assert.equal(defaultCfg.getUnitPromotion().getOffsetFromKill(), 0)
})

test('AfterBattle.UnitPromotion.getTotalOffset handles conditions, clamping, kill offset, and stacking', async () => {
  const { CoSkillCfg, AreaTypeId, makeGridIndex, unitPromotionHelper } = await runtime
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
        unitPromotion: {
          offsetFromDamageDealt: [0, 0, 1, 2],
          offsetFromKill: 1,
        },
      },
    },
  }).getInstantMisc().getAfterBattle()

  // Inside COZ, matching category: indexed damage + kill
  assert.equal(unitPromotionHelper.getTotalOffset({
    cfg: zoneCfg,
    gameConfig,
    unitTypeId: 101,
    isCoOnboard: false,
    gridIndex: insideCozGrid,
    coZoneRadius: 2,
    getCoGridIndexArrayOnMap: () => [coGrid],
    targetLostNormalizedHp: 2,
    isTargetKilled: false,
  }), 1)

  // Clamps to last element when targetLostNormalizedHp >= arr.length, adds kill when killed
  assert.equal(unitPromotionHelper.getTotalOffset({
    cfg: zoneCfg,
    gameConfig,
    unitTypeId: 101,
    isCoOnboard: false,
    gridIndex: insideCozGrid,
    coZoneRadius: 2,
    getCoGridIndexArrayOnMap: () => [coGrid],
    targetLostNormalizedHp: 10,
    isTargetKilled: true,
  }), 3)

  // Outside COZ without CO onboard -> 0
  assert.equal(unitPromotionHelper.getTotalOffset({
    cfg: zoneCfg,
    gameConfig,
    unitTypeId: 101,
    isCoOnboard: false,
    gridIndex: outsideCozGrid,
    coZoneRadius: 2,
    getCoGridIndexArrayOnMap: () => [coGrid],
    targetLostNormalizedHp: 10,
    isTargetKilled: true,
  }), 0)

  // CO onboard exemption -> passes outside COZ with empty CO grid list
  assert.equal(unitPromotionHelper.getTotalOffset({
    cfg: zoneCfg,
    gameConfig,
    unitTypeId: 101,
    isCoOnboard: true,
    gridIndex: outsideCozGrid,
    coZoneRadius: 0,
    getCoGridIndexArrayOnMap: () => [],
    targetLostNormalizedHp: 3,
    isTargetKilled: true,
  }), 3)

  // Non-matching unitCategoryId -> 0 even when CO onboard
  assert.equal(unitPromotionHelper.getTotalOffset({
    cfg: zoneCfg,
    gameConfig,
    unitTypeId: 202,
    isCoOnboard: true,
    gridIndex: insideCozGrid,
    coZoneRadius: 2,
    getCoGridIndexArrayOnMap: () => [coGrid],
    targetLostNormalizedHp: 3,
    isTargetKilled: true,
  }), 0)

  // OnMap: passes when CO on map, fails when CO absent
  const onMapCfg = CoSkillCfg.fromJson({
    skillId: 2,
    instantMisc: {
      afterBattle: {
        conditions: {
          coSkillAreaTypeId: AreaTypeId.OnMap,
          unitCategoryId: 1,
        },
        unitPromotion: {
          offsetFromKill: 2,
        },
      },
    },
  }).getInstantMisc().getAfterBattle()

  assert.equal(unitPromotionHelper.getTotalOffset({
    cfg: onMapCfg,
    gameConfig,
    unitTypeId: 202,
    isCoOnboard: false,
    gridIndex: outsideCozGrid,
    coZoneRadius: 0,
    getCoGridIndexArrayOnMap: () => [coGrid],
    targetLostNormalizedHp: 10,
    isTargetKilled: true,
  }), 2)

  assert.equal(unitPromotionHelper.getTotalOffset({
    cfg: onMapCfg,
    gameConfig,
    unitTypeId: 202,
    isCoOnboard: false,
    gridIndex: outsideCozGrid,
    coZoneRadius: 0,
    getCoGridIndexArrayOnMap: () => [],
    targetLostNormalizedHp: 10,
    isTargetKilled: true,
  }), 0)

  assert.equal(unitPromotionHelper.getTotalOffset({
    cfg: onMapCfg,
    gameConfig,
    unitTypeId: 202,
    isCoOnboard: false,
    gridIndex: outsideCozGrid,
    coZoneRadius: 0,
    getCoGridIndexArrayOnMap: () => [coGrid],
    targetLostNormalizedHp: 10,
    isTargetKilled: false,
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
        unitPromotion: {
          offsetFromKill: -1,
        },
      },
    },
  }).getInstantMisc().getAfterBattle()

  assert.equal(
    unitPromotionHelper.getTotalOffset({
      cfg: zoneCfg,
      gameConfig,
      unitTypeId: 101,
      isCoOnboard: false,
      gridIndex: insideCozGrid,
      coZoneRadius: 2,
      getCoGridIndexArrayOnMap: () => [coGrid],
      targetLostNormalizedHp: 3,
      isTargetKilled: true,
    }) + unitPromotionHelper.getTotalOffset({
      cfg: haloNegCfg,
      gameConfig,
      unitTypeId: 101,
      isCoOnboard: false,
      gridIndex: insideCozGrid,
      coZoneRadius: 2,
      getCoGridIndexArrayOnMap: () => [coGrid],
      targetLostNormalizedHp: 3,
      isTargetKilled: true,
    }),
    2,
  )

  // Omitted unitCategoryId -> 0, missing conditions -> 0, selfFund-only (no unitPromotion) -> 0, null cfg -> 0
  for (const badCfg of [
    CoSkillCfg.fromJson({
      skillId: 4,
      instantMisc: {
        afterBattle: {
          conditions: { coSkillAreaTypeId: AreaTypeId.Halo },
          unitPromotion: { offsetFromKill: 1 },
        },
      },
    }).getInstantMisc().getAfterBattle(),
    CoSkillCfg.fromJson({
      skillId: 5,
      instantMisc: {
        afterBattle: {
          unitPromotion: { offsetFromKill: 1 },
        },
      },
    }).getInstantMisc().getAfterBattle(),
    CoSkillCfg.fromJson({
      skillId: 6,
      instantMisc: {
        afterBattle: {
          conditions: { coSkillAreaTypeId: AreaTypeId.Halo, unitCategoryId: 1 },
          selfFund: { conversionPctFromDamageDealt: 30 },
        },
      },
    }).getInstantMisc().getAfterBattle(),
    null,
  ]) {
    assert.equal(unitPromotionHelper.getTotalOffset({
      cfg: badCfg,
      gameConfig,
      unitTypeId: 101,
      isCoOnboard: true,
      gridIndex: insideCozGrid,
      coZoneRadius: 2,
      getCoGridIndexArrayOnMap: () => [coGrid],
      targetLostNormalizedHp: 5,
      isTargetKilled: true,
    }), 0)
  }
})

test('DamageCalculators_Utils.runBattleForAttackUnit applies stacked AfterBattle.UnitPromotion offsets', async () => {
  const { proto, internal, AreaTypeId, makeGridIndex } = await runtime
  const { DamageCalculators_Constants, DamageCalculators_Utils, Cos_Constants } = internal

  const skillMap = new Map([
    [1, proto.CoSkillCfg.fromJson({
      skillId: 1,
      instantMisc: {
        afterBattle: {
          conditions: { coSkillAreaTypeId: AreaTypeId.Zone, unitCategoryId: 1 },
          unitPromotion: { offsetFromDamageDealt: [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2] },
        },
      },
    })],
    [2, proto.CoSkillCfg.fromJson({
      skillId: 2,
      instantMisc: {
        afterBattle: {
          conditions: { coSkillAreaTypeId: AreaTypeId.Halo, unitCategoryId: 1 },
          unitPromotion: { offsetFromKill: 2 },
        },
      },
    })],
    [3, proto.CoSkillCfg.fromJson({
      skillId: 3,
      instantMisc: {
        afterBattle: {
          conditions: { coSkillAreaTypeId: AreaTypeId.Halo, unitCategoryId: 1 },
          unitPromotion: { offsetFromKill: -1 },
        },
      },
    })],
    [4, proto.CoSkillCfg.fromJson({
      skillId: 4,
      instantMisc: {
        afterBattle: {
          conditions: { coSkillAreaTypeId: AreaTypeId.Halo, unitCategoryId: 1 },
          selfFund: { conversionPctFromDamageDealt: 30 },
        },
      },
    })],
  ])

  const gcData = {
    getSystemCfg: () => ({
      getDamageFormulaTypeId: () => DamageCalculators_Constants.DamageFormulaTypeId.Dor,
      getCanUnitGetPromotionAfterDestroyingUnit: () => false,
    }),
    getCoSkillCfg: skillId => skillMap.get(skillId) ?? null,
    checkIsUnitTypeInCategory: (_unitType, categoryId) => categoryId === 1,
    getDorEnergyGainRateForAttacker: () => 2,
    getDorEnergyGainRateForDefender: () => 2,
    getTrilogyEnergyGainRateForAttacker: () => 50,
    getTrilogyEnergyGainRateForDefender: () => 100,
  }

  function runWithTargetHp({ targetHp, baseDamage, skillIds }) {
    const grid1 = makeGridIndex(1, 1)
    const grid2 = makeGridIndex(2, 1)
    const coGrid = makeGridIndex(1, 1)
    const attackerPlayer = {
      getPlayerIndex: () => 1,
      getCoCurrentSkills: () => skillIds,
      getCoZoneRadius: () => 2,
      getCoGridIndexListOnMap: () => [coGrid],
      checkIsInCoZone: () => true,
      getCoEnergyType: () => Cos_Constants.CoEnergyType.Dor,
      checkCanGetEnergyWithBattle: () => false,
      checkIsNeutral: () => false,
      getAliveState: () => 0,
      addAndValidateCoCurrentEnergy() {},
    }
    const defenderPlayer = {
      getPlayerIndex: () => 2,
      getCoCurrentSkills: () => [],
      getCoZoneRadius: () => 2,
      getCoGridIndexListOnMap: () => [],
      checkIsInCoZone: () => false,
      getCoEnergyType: () => Cos_Constants.CoEnergyType.Dor,
      checkCanGetEnergyWithBattle: () => false,
      checkIsNeutral: () => false,
      getAliveState: () => 0,
      setAliveState() {},
      addAndValidateCoCurrentEnergy() {},
    }
    let promotion = 0
    const unit1 = {
      getUnitId: () => 1,
      getPlayer: () => attackerPlayer,
      getPlayerIndex: () => 1,
      getTeamIndex: () => 1,
      getUnitTypeId: () => 1,
      getGridIndex: () => grid1,
      getCurrentHp: () => 100,
      getNormalizedMaxHp: () => 10,
      getProductionFinalCost: () => 1000,
      getArmorType: () => 1,
      getBaseDamage: () => baseDamage,
      getCfgBaseDamage: () => null,
      getPrimaryWeaponCurrentAmmo: () => null,
      getMinAttackRange: () => 1,
      getIsDiving: () => false,
      getIsCoOnboard: () => false,
      checkCanCounterAttackByCo: () => false,
      checkCanBeCounterAttackedByCo: () => true,
      getPromotionAttackBonus: () => 0,
      getPromotionDefenseBonus: () => 0,
      getAttackModifierByWeather: () => 0,
      getAttackModifierByCo: () => 0,
      getDefenseModifierByCo: () => 0,
      getEffectiveOffensePierce: () => [0, 0, 0, 0, 0, 0],
      getLuckLimitModifierByCo: () => ({ lower: 0, upper: 0 }),
      checkIsArmorAffectByLuck: () => false,
      getCurrentPromotion: () => promotion,
      addAndReviseCurrentPromotion(offset) { promotion += offset },
      getTemplateCfg: () => ({ getEnergyPerNormalizedHp: () => 0, getDiveCfg: () => null }),
      getGcData: () => gcData,
    }
    let hp2 = targetHp
    const unit2 = {
      ...unit1,
      getUnitId: () => 2,
      getPlayer: () => defenderPlayer,
      getPlayerIndex: () => 2,
      getTeamIndex: () => 2,
      getGridIndex: () => grid2,
      getCurrentHp: () => hp2,
      setCurrentHp(v) { hp2 = v },
    }
    const war = {
      getGcData: () => gcData,
      getUnitMap: () => ({
        getUnit: (g, lid) => (g === grid1 && lid == null ? unit1 : null),
        getUnitOnMap: g => (g === grid2 ? unit2 : g === grid1 ? unit1 : null),
        getAllCoUnits: () => [],
        checkHasUnitForPlayer: () => true,
      }),
      getTileMap: () => ({
        getTile: () => ({ getDefenseAmountForUnit: () => 0 }),
        getTotalGlobalAttackBonus: () => 0,
        getTotalGlobalDefenseBonus: () => 0,
      }),
      getCommonSettingManager: () => ({
        getPlayerRule: () => ({
          getLuckLowerLimit: () => 0,
          getLuckUpperLimit: () => 0,
          getAttackPowerModifier: () => 0,
          getDefenseModifier: () => 0,
        }),
      }),
      getWarEventManager: () => ({
        getOpaLuckLowerLimitModifier: () => 0,
        getOpaLuckUpperLimitModifier: () => 0,
        getOpaAttackPowerModifier: () => 0,
        getOpaDefenseModifier: () => 0,
      }),
      getRandomNumberManager: () => ({ getAndTickNextNumber: () => 0 }),
      getWarStatisticsManager: () => ({ addUnitStatistics() {} }),
    }
    DamageCalculators_Utils.runBattleForAttackUnit({
      war,
      movePath1: [grid1],
      launchUnitId1: null,
      maxAttackRange1: 1,
      canAttackAfterMoving1: true,
      gridIndex2: grid2,
      maxAttackRange2: 1,
      canAttackAfterMoving2: true,
    })
    return promotion
  }

  // Non-kill 60 damage (6 normalized HP lost): skill 1 gives +1, kill skills 2/3 do not fire, selfFund skill 4 gives 0
  assert.equal(runWithTargetHp({ targetHp: 100, baseDamage: 60, skillIds: [1, 2, 3, 4] }), 1)
  // Kill 100 damage (10 normalized HP lost): skill 1 (+2) + skill 2 (+2) + skill 3 (-1) + skill 4 (0) = 3
  assert.equal(runWithTargetHp({ targetHp: 100, baseDamage: 100, skillIds: [1, 2, 3, 4] }), 3)
})

test('Generated FullConfig*.bin files decode migrated promotion skills under InstantMisc.AfterBattle.UnitPromotion', async () => {
  const { FullConfig } = await runtime
  const expectedByVersion = {
    FullConfigA0000000: [21000002, 21000202, 55000001, 55000201, 55001001, 55001201],
    FullConfigB0000000: [21000002, 21000202, 55000001, 55000101, 55000201, 55001001, 55001101, 55001201],
    FullConfigB0000001: [21000002, 21000202, 55000001, 55000101, 55000201, 55001001, 55001101, 55001201],
    FullConfigB0000002: [21000002, 21000202, 55000001, 55000101, 55000201, 55001001, 55001101, 55001201],
    FullConfigB0000003: [21000002, 21000202, 55000001, 55000101, 55000201, 55001001, 55001101, 55001201],
    FullConfigC0000000: [21000002, 21000202, 55000001, 55000201],
    FullConfigD0000000: [21000002, 21000202, 55000001, 55000201],
  }

  for (const [name, expectedIds] of Object.entries(expectedByVersion)) {
    const buf = readGameConfigBytes(`${name}.bin`)
    const cfg = FullConfig.decode(buf)
    const skills = cfg.getCoSkill()
    const actualPromoIds = []

    for (const s of skills) {
      const ab = s.getInstantMisc()?.getAfterBattle()
      const up = ab?.getUnitPromotion()
      if (up != null) {
        actualPromoIds.push(s.getSkillId())
        assert.equal(ab.getConditions().getUnitCategoryId(), 1, `${name} skill ${s.getSkillId()} unitCategoryId`)
        if (s.getSkillId() === 21000002 || s.getSkillId() === 21000202) {
          assert.deepEqual(Array.from(up.getOffsetFromDamageDealt()), [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2])
          assert.equal(up.getOffsetFromKill(), 0)
        } else {
          assert.deepEqual(Array.from(up.getOffsetFromDamageDealt()), [])
          assert.equal(up.getOffsetFromKill(), 1)
        }
      }
    }

    assert.deepEqual(actualPromoIds.sort((a, b) => a - b), expectedIds.sort((a, b) => a - b), `${name} promo skill ids`)
  }
})
