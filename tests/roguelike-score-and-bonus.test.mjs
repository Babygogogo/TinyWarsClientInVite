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
    'Config/RogueLikeTalentCfg',
    'Config/RogueLikeGlobalCfg',
    'Config/TileCategoryCfg',
    'Config/UnitCategoryCfg',
    'Config/WeatherCategoryCfg',
    'WarSerialization/PlayerAttributeBonus',
    'WarSerialization/SerialPlayer',
  ]) {
    Object.assign(proto, await module(fileURLToPath(new URL(`../src/proto/schema/CommonProto/${name}.ts`, import.meta.url))))
  }

  const internal = {
    Helpers_Misc: {
      getExisted(value) {
        if (value == null) throw new Error('Missing value')
        return value
      },
      newError: (message, code) => Object.assign(new Error(message), { errorCode: code }),
      createLazyFunc: fn => { let v; return () => v ??= fn() },
    },
    Lang_TextType: { TextType: {} },
    Notifications_Dispatcher: { dispatch() {} },
    Users_Model: { getUserNickname: async () => 'Tester' },
    GridMarks_Utils: {},
    CoSkills_Types: {},
    CoSkills_Utils_Persistent_SelfUnitCost: {},
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_AbleToDoCounterAttacks: {},
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_ArmorPenetrations: {},
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_AttackRangeOffsets: {},
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_CaptureAmounts: {},
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_CoBoardingCosts: {},
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_CoBoardingPermissions: {},
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_DefensePercentOffsets: {},
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_FuelConsumptions: {},
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_ImmuneToCounterAttacks: {},
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_ImmuneToWeathers: {},
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_Invisibilities: {},
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_LuckRangeOffsets: {},
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_MoveRangeOffsets: {},
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_OffensePercentOffsets: {},
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_RepairAmounts: {},
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_RepairCosts: {},
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_Visions: {},
    AuxiliaryTypes_AttackableArea: {},
    AuxiliaryTypes_MovableArea: {},
    AuxiliaryTypes_UnitVisionInfo: {},
    Lang_Utils: {},
    Locations_Utils: {},
    Tiles_Utils_Common: {},
    UnitBuffs_Constants: {},
    UnitBuffs_Utils_Common: {},
    Units_UnitView: {},
    Units_UnitViewData: {},
    Units_UnitViewPool: {},
    Utils_ClientErrorCode: {
      ClientErrorCode: new Proxy({ NoError: 0 }, { get: (target, key) => target[key] ?? key }),
    },
  }

  const files = [
    ['Numbers_Constants', 'numbers/Constants'],
    ['Numbers_Utils', 'numbers/Utils'],
    ['Helpers_Collection', 'helpers/Collection'],
    ['Lang_Constants', 'lang/Constants'],
    ['WarTypes_Constants', 'warTypes/Constants'],
    ['WarTypes_Utils', 'warTypes/Utils'],
    ['GameModes_Constants', 'gameModes/Constants'],
    ['Tiles_Constants_Common', 'tiles/constants/Common'],
    ['Units_Constants', 'units/Constants'],
    ['Weathers_Constants', 'weathers/Constants'],
    ['Cos_Constants', 'cos/Constants'],
    ['Cos_Utils', 'cos/Utils'],
    ['CoSkills_Constants', 'coSkills/Constants'],
    ['CoSkills_Utils_Common', 'coSkills/utils/Common'],
    ['Players_Constants', 'players/Constants'],
    ['Players_Utils_Common', 'players/utils/Common'],
    ['GameConfigs_GameConfig', 'gameConfigs/GameConfig'],
    ['RogueLike_Constants', 'rogueLike/Constants'],
    ['RogueLike_Utils', 'rogueLike/Utils'],
    ['Players_Player', 'players/Player'],
    ['Units_Unit', 'units/Unit'],
  ]

  for (const [name, filename] of files) {
    const compiled = ts.transpileModule(
      readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const context = {
      exports: {},
      require(specifier) {
        if (/\/internal(?:\.ts)?$/.test(specifier)) return internal
        assert.match(specifier, /\/proto\//)
        return proto
      },
    }
    vm.runInNewContext(compiled, context)
    internal[name] = context.exports
  }

  return { internal, ...proto }
})()

function loadGameConfig(internal, FullConfig, version) {
  const bytes = readFileSync(new URL(`../src/assets/resource/config/FullConfig${version}.bin`, import.meta.url))
  return new internal.GameConfigs_GameConfig.GameConfig(version, FullConfig.decode(bytes))
}

test('calculateLevelScore handles positive floor rounding, zero/negative delta clamping, task score and 1:1 gold', async () => {
  const { internal } = await runtime
  const { calculateLevelScore, calculateGoldEarned } = internal.RogueLike_Utils

  // rawDelta = (10 - 8)*100 + 50 - 30 + 15 = 235; bonus = floor(235 * 125 / 100) = 293; + 500 = 793
  const s1 = calculateLevelScore({
    standardTurns: 10,
    standardOperationsCount: 50,
    turns: 8,
    executedOperationsCount: 30,
    taskObjectiveScore: 15,
    scoreMultiplierPct: 125,
    guaranteedScore: 500,
  })
  assert.equal(s1, 793)
  assert.equal(calculateGoldEarned(s1), 793)

  // rawDelta == 0 -> guaranteedScore
  assert.equal(calculateLevelScore({
    standardTurns: 10,
    standardOperationsCount: 20,
    turns: 10,
    executedOperationsCount: 20,
    taskObjectiveScore: 0,
    scoreMultiplierPct: 200,
    guaranteedScore: 300,
  }), 300)

  // rawDelta < 0 -> clamped to guaranteedScore (no penalty below guaranteed)
  assert.equal(calculateLevelScore({
    standardTurns: 5,
    standardOperationsCount: 10,
    turns: 12,
    executedOperationsCount: 99,
    taskObjectiveScore: 0,
    scoreMultiplierPct: 150,
    guaranteedScore: 250,
  }), 250)

  // scoreMultiplierPct == 0 -> guaranteedScore even with positive rawDelta
  assert.equal(calculateLevelScore({
    standardTurns: 10,
    standardOperationsCount: 50,
    turns: 1,
    executedOperationsCount: 1,
    taskObjectiveScore: 500,
    scoreMultiplierPct: 0,
    guaranteedScore: 100,
  }), 100)
})

test('shop pricing, diff deduction, direct upgrade and reroll escalation satisfy anti-arbitrage', async () => {
  const { internal, RogueLikeTalentCfg, RogueLikeGlobalCfg } = await runtime
  const { calculateShopBuyPrice, calculateDirectUpgradePrice, calculateShopRerollPrice } = internal.RogueLike_Utils

  const lv1 = RogueLikeTalentCfg.fromJson({ talentId: 1, buyPrice: 100, sellPrice: 50 })
  const lv2 = RogueLikeTalentCfg.fromJson({ talentId: 2, buyPrice: 220, sellPrice: 110 })
  const lv3 = RogueLikeTalentCfg.fromJson({ talentId: 3, buyPrice: 400, sellPrice: 200 })

  // Unowned full price
  assert.equal(calculateShopBuyPrice(lv1, null), 100)
  // Owned Lv1 buying Lv2 in shop deducts Lv1.buyPrice (100% credit)
  const payShop1to2 = calculateShopBuyPrice(lv2, lv1)
  assert.equal(payShop1to2, 120)
  // Cross-tier Lv1 buying Lv3 in shop
  assert.equal(calculateShopBuyPrice(lv3, lv1), 300)
  // Direct upgrade from owned Lv1 to Lv2 deducts sellPrice
  const payDirect1to2 = calculateDirectUpgradePrice(lv1, lv2)
  assert.equal(payDirect1to2, 170)
  assert.ok(payShop1to2 < payDirect1to2)
  // Anti-arbitrage: buying + direct upgrading - selling never profits
  assert.ok(lv1.getBuyPrice() + payDirect1to2 - lv2.getSellPrice() > 0)

  const globalCfg = RogueLikeGlobalCfg.fromJson({
    rerollBasePrice: 50,
    rerollPriceIncrement: 25,
    easyRewardRarityWeightMultipliers: [100, 100, 100, 100],
    normalRewardRarityWeightMultipliers: [100, 100, 100, 100],
    hardRewardRarityWeightMultipliers: [100, 100, 100, 100],
    nightmareRewardRarityWeightMultipliers: [100, 100, 100, 100],
    easyShopRarityWeightMultipliers: [100, 100, 100, 100],
    normalShopRarityWeightMultipliers: [100, 100, 100, 100],
    hardShopRarityWeightMultipliers: [100, 100, 100, 100],
    nightmareShopRarityWeightMultipliers: [100, 100, 100, 100],
  })
  assert.equal(calculateShopRerollPrice(globalCfg, 0), 50)
  assert.equal(calculateShopRerollPrice(globalCfg, 1), 75)
  assert.equal(calculateShopRerollPrice(globalCfg, 4), 150)
})

test('buildPlayerAttributeBonusFromTalents aggregates offsets, min overrides, skills, and applies cleanly to DoR and Trilogy COs', async () => {
  const { internal, FullConfig, RogueLikeTalentCfg, SerialPlayer } = await runtime
  const { buildPlayerAttributeBonusFromTalents } = internal.RogueLike_Utils
  const { SkillTypeId } = internal.CoSkills_Constants
  const { EnergyTypeId } = internal.Cos_Constants

  // Test Trilogy (D0000000): pick a Trilogy CO without COP/SCOP or check adding COP/SCOP + overriding energy
  const trilogyConfig = loadGameConfig(internal, FullConfig, 'D0000000')
  const anySkillId = [...trilogyConfig.getCoSkillCfg(trilogyConfig.getAllEnabledCoArray()[0].getPassiveSkillIds()[0] ?? 1) ? [trilogyConfig.getAllEnabledCoArray()[0].getPassiveSkillIds()[0]] : []][0]
    ?? [...trilogyConfig.getRawConfig().getCoSkill()][0].getSkillId()
  const skillId1 = trilogyConfig.getRawConfig().getCoSkill()[0].getSkillId()
  const skillId2 = trilogyConfig.getRawConfig().getCoSkill()[1]?.getSkillId() ?? skillId1

  const t1 = RogueLikeTalentCfg.fromJson({
    talentId: 9001,
    coMaxBoardCountOffset: 2,
    coBoardCostPercentageOffset: -20,
    coZoneRadiusOffset: 1,
    copOverridingBaseEnergy: 30000,
    scopOverridingBaseEnergy: 60000,
    additionalPassiveSkillIdList: [skillId1],
    additionalCopSkillIdList: [skillId1],
    additionalScopSkillIdList: [],
  })
  const t2 = RogueLikeTalentCfg.fromJson({
    talentId: 9002,
    coMaxBoardCountOffset: 1,
    coBoardCostPercentageOffset: -10,
    coZoneRadiusOffset: 2,
    copOverridingBaseEnergy: 15000,
    scopOverridingBaseEnergy: 0,
    additionalPassiveSkillIdList: [skillId2],
    additionalCopSkillIdList: [skillId2],
    additionalScopSkillIdList: [skillId2],
  })
  trilogyConfig._rogueLikeTalentCfgDict.set(9001, t1)
  trilogyConfig._rogueLikeTalentCfgDict.set(9002, t2)

  const bonus = buildPlayerAttributeBonusFromTalents(trilogyConfig, [9001, 9002])
  assert.equal(bonus.getCoMaxBoardCountOffset(), 3)
  assert.equal(bonus.getCoBoardCostPercentageOffset(), -30)
  assert.equal(bonus.getCoZoneRadiusOffset(), 3)
  assert.equal(bonus.getCopOverridingBaseEnergy(), 15000)
  assert.equal(bonus.getScopOverridingBaseEnergy(), 0)
  assert.deepEqual([...bonus.getAdditionalPassiveSkillIdList()], [skillId1, skillId2])
  assert.deepEqual([...bonus.getAdditionalCopSkillIdList()], [skillId1, skillId2])
  assert.deepEqual([...bonus.getAdditionalScopSkillIdList()], [skillId2])

  const trilogyCo = trilogyConfig.getAllEnabledCoArray().find(c =>
    c.getCoEnergyTypeId() === EnergyTypeId.Trilogy && c.getPowerSkillIds().length === 0
  ) ?? trilogyConfig.getAllEnabledCoArray().find(c => c.getCoEnergyTypeId() === EnergyTypeId.Trilogy)
  assert.ok(trilogyCo)

  const trilogyPlayer = new internal.Players_Player.Player()
  trilogyPlayer.init(SerialPlayer.fromJson({
    playerIndex: 1,
    fund: 1000,
    hasVotedForDraw: false,
    aliveState: internal.Players_Constants.AliveStateId.Alive,
    restTimeToBoot: 0,
    userId: 100,
    unitAndTileSkinId: 1,
    coId: trilogyCo.getCoId(),
    coCurrentEnergy: 15000,
    coUsingSkillType: SkillTypeId.Passive,
    coIsDestroyedInTurn: false,
    coPowerActivatedCount: 0,
    playerAttributeBonus: bonus.toJson(),
  }), trilogyConfig, false)

  trilogyPlayer._war = {
    getGcData: () => trilogyConfig,
    getTileMap: () => ({ getMapSize: () => ({ getGridsCount: () => 100 }) }),
    getWarEventManager: () => ({ checkOpaCanActivateCoSkill: () => null, getOpaCoZoneRadiusModifier: () => 0 }),
    getCommonSettingManager: () => ({ getPlayerRule: () => ({ getCanActivateCoSkill: () => true }) }),
  }
  assert.equal(trilogyPlayer.getCoMaxBoardCount(), 0) // Trilogy always 0
  assert.equal(trilogyPlayer.getCoPowerEnergy(), 15000)
  assert.equal(trilogyPlayer.getCoSuperPowerEnergy(), 0)
  assert.ok(trilogyPlayer.getCoSkills(SkillTypeId.Power).includes(skillId1))
  assert.ok(trilogyPlayer.getCoSkills(SkillTypeId.SuperPower).includes(skillId2))
  assert.equal(trilogyPlayer.checkCanUseCoSkill(SkillTypeId.Power), true)
  assert.equal(trilogyPlayer.checkCanUseCoSkill(SkillTypeId.SuperPower), true)

  // Test DoR (C0000000): verify DoR offsets + onboard unit.checkCanUseCoSkill
  const dorConfig = loadGameConfig(internal, FullConfig, 'C0000000')
  const dorSkillId = dorConfig.getRawConfig().getCoSkill()[0].getSkillId()
  const dorTalent = RogueLikeTalentCfg.fromJson({
    talentId: 9101,
    coMaxBoardCountOffset: 2,
    coBoardCostPercentageOffset: -25,
    coZoneRadiusOffset: 2,
    copOverridingBaseEnergy: 12000,
    scopOverridingBaseEnergy: 24000,
    additionalCopSkillIdList: [dorSkillId],
    additionalScopSkillIdList: [dorSkillId],
  })
  dorConfig._rogueLikeTalentCfgDict.set(9101, dorTalent)
  const dorBonus = buildPlayerAttributeBonusFromTalents(dorConfig, [9101])
  const dorCo = dorConfig.getAllEnabledCoArray().find(c => c.getCoEnergyTypeId() === EnergyTypeId.Dor)
  assert.ok(dorCo)

  const dorPlayer = new internal.Players_Player.Player()
  dorPlayer.init(SerialPlayer.fromJson({
    playerIndex: 1,
    fund: 1000,
    hasVotedForDraw: false,
    aliveState: internal.Players_Constants.AliveStateId.Alive,
    restTimeToBoot: 0,
    userId: 100,
    unitAndTileSkinId: 1,
    coId: dorCo.getCoId(),
    coCurrentEnergy: 12000,
    coUsingSkillType: SkillTypeId.Passive,
    coIsDestroyedInTurn: false,
    coPowerActivatedCount: 0,
    playerAttributeBonus: dorBonus.toJson(),
  }), dorConfig, false)
  dorPlayer._war = {
    getGcData: () => dorConfig,
    getTileMap: () => ({ getMapSize: () => ({ getGridsCount: () => 100 }) }),
    getWarEventManager: () => ({ checkOpaCanActivateCoSkill: () => null, getOpaCoZoneRadiusModifier: () => 0 }),
    getCommonSettingManager: () => ({ getPlayerRule: () => ({ getCanActivateCoSkill: () => true }) }),
  }

  assert.equal(dorPlayer.getCoMaxBoardCount(), Math.max(0, dorCo.getMaxBoardCount() + 2))
  assert.equal(dorPlayer.getCoBoardCostPercentage(), dorCo.getBoardCostPercentage() - 25)
  assert.ok(dorPlayer.getCoZoneRadius() >= dorCo.getZoneRadius() + 2)
  assert.equal(dorPlayer.getCoPowerEnergy(), 12000)
  assert.equal(dorPlayer.getCoSuperPowerEnergy(), 24000)

  const dorUnit = Object.assign(Object.create(internal.Units_Unit.Unit.prototype), {
    getPlayer: () => dorPlayer,
    getWar: () => dorPlayer._war,
    getPlayerIndex: () => 1,
    getIsCoOnboard: () => true,
  })
  assert.equal(dorUnit.checkCanUseCoSkill(SkillTypeId.Power), true)
  assert.equal(dorUnit.checkCanUseCoSkill(SkillTypeId.SuperPower), false)
  dorPlayer.setAndValidateCoCurrentEnergy(24000, false)
  assert.equal(dorUnit.checkCanUseCoSkill(SkillTypeId.SuperPower), true)
})
