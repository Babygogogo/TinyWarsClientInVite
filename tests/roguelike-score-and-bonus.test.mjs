import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'
import { readGameConfigBytes } from './helpers/load-game-config.mjs'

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
    'RogueLike/OwnedTalentData',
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
    CoSkills_Utils_Persistent_SelfUnitPermanentAttributes_Cost: {},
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
  const bytes = readGameConfigBytes(version)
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
    unusedTalentDrawScore: 900,
    scoreMultiplierPct: 0,
    guaranteedScore: 100,
  }), 100)

  // positive rawDelta + unusedTalentDrawScore, multiplied and floored
  // rawDelta = (10 - 8)*100 + 50 - 30 + 15 + 600 = 835; bonus = floor(835 * 125 / 100) = 1043; + 500 = 1543
  assert.equal(calculateLevelScore({
    standardTurns: 10,
    standardOperationsCount: 50,
    turns: 8,
    executedOperationsCount: 30,
    taskObjectiveScore: 15,
    unusedTalentDrawScore: 600,
    scoreMultiplierPct: 125,
    guaranteedScore: 500,
  }), 1543)

  // negative turn/op delta rescued to positive by unused draws -> multiplied bonus + guaranteed
  // rawDelta = (5 - 7)*100 + 10 - 30 + 0 + 600 = -220 + 600 = 380; bonus = floor(380 * 150 / 100) = 570; + 250 = 820
  assert.equal(calculateLevelScore({
    standardTurns: 5,
    standardOperationsCount: 10,
    turns: 7,
    executedOperationsCount: 30,
    taskObjectiveScore: 0,
    unusedTalentDrawScore: 600,
    scoreMultiplierPct: 150,
    guaranteedScore: 250,
  }), 820)

  // negative turn/op delta remains <= 0 even after adding unused draws -> clamped to guaranteedScore
  // rawDelta = (5 - 12)*100 + 10 - 99 + 0 + 300 = -489 <= 0 -> 250
  assert.equal(calculateLevelScore({
    standardTurns: 5,
    standardOperationsCount: 10,
    turns: 12,
    executedOperationsCount: 99,
    taskObjectiveScore: 0,
    unusedTalentDrawScore: 300,
    scoreMultiplierPct: 150,
    guaranteedScore: 250,
  }), 250)

  // negative unusedTalentDrawScore clamped to 0
  assert.equal(calculateLevelScore({
    standardTurns: 10,
    standardOperationsCount: 20,
    turns: 10,
    executedOperationsCount: 20,
    taskObjectiveScore: 0,
    unusedTalentDrawScore: -100,
    scoreMultiplierPct: 200,
    guaranteedScore: 300,
  }), 300)
})

test('talent buy pricing with buyPriceIncrement, buyOwnedPriceMultiplierPct, sellPrice anti-arbitrage, and reroll escalation', async () => {
  const { internal, RogueLikeTalentCfg, RogueLikeGlobalCfg } = await runtime
  const { calculateTalentBuyPrice, calculateTalentBuyOwnedPrice, calculateShopRerollPrice } = internal.RogueLike_Utils

  const flatTalent = RogueLikeTalentCfg.fromJson({ talentId: 1, buyPrice: 100, buyPriceIncrement: 0, buyOwnedPriceMultiplierPct: 150, sellPrice: 50 })
  assert.equal(typeof flatTalent.getBuyOwnedPriceMultiplierPct, 'function')
  assert.equal(flatTalent.getMinLevelOrder, undefined)
  assert.equal(flatTalent.getMaxLevelOrder, undefined)
  assert.equal(calculateTalentBuyPrice(flatTalent, 0), 100)
  assert.equal(calculateTalentBuyPrice(flatTalent, 3), 100)
  assert.equal(calculateTalentBuyOwnedPrice(flatTalent, 1), 150)

  const scalingTalent = RogueLikeTalentCfg.fromJson({ talentId: 2, buyPrice: 100, buyPriceIncrement: 75, buyOwnedPriceMultiplierPct: 150, sellPrice: 50 })
  assert.equal(calculateTalentBuyPrice(scalingTalent, 0), 100)
  assert.equal(calculateTalentBuyPrice(scalingTalent, 1), 175)
  assert.equal(calculateTalentBuyPrice(scalingTalent, 2), 250)
  assert.equal(calculateTalentBuyOwnedPrice(scalingTalent, 1), 262) // floor(175 * 150 / 100)
  assert.equal(calculateTalentBuyOwnedPrice(scalingTalent, 2), 375)
  // Anti-arbitrage: buying any stack and selling 1 stack never profits
  assert.ok(calculateTalentBuyPrice(scalingTalent, 0) - scalingTalent.getSellPrice() > 0)
  assert.ok(calculateTalentBuyPrice(scalingTalent, 2) - scalingTalent.getSellPrice() > 0)
  assert.ok(calculateTalentBuyOwnedPrice(scalingTalent, 1) - scalingTalent.getSellPrice() > 0)

  const mult100Talent = RogueLikeTalentCfg.fromJson({ talentId: 3, buyPrice: 100, buyPriceIncrement: 50, buyOwnedPriceMultiplierPct: 100, sellPrice: 40 })
  assert.equal(calculateTalentBuyOwnedPrice(mult100Talent, 1), 150)

  const mult200Talent = RogueLikeTalentCfg.fromJson({ talentId: 4, buyPrice: 100, buyPriceIncrement: 50, buyOwnedPriceMultiplierPct: 200, sellPrice: 40 })
  assert.equal(calculateTalentBuyOwnedPrice(mult200Talent, 1), 300)

  const overflowTalent = RogueLikeTalentCfg.fromJson({ talentId: 5, buyPrice: 2000000000, buyPriceIncrement: 0, buyOwnedPriceMultiplierPct: 200, sellPrice: 100 })
  assert.equal(calculateTalentBuyOwnedPrice(overflowTalent, 1), 2147483647)

  const noDirectBuyTalent = RogueLikeTalentCfg.fromJson({ talentId: 6, buyPrice: 100, buyPriceIncrement: 50, sellPrice: 40 })
  assert.equal(noDirectBuyTalent.checkHasBuyOwnedPriceMultiplierPct(), false)
  assert.equal(noDirectBuyTalent.getBuyOwnedPriceMultiplierPct(), undefined)
  assert.equal(calculateTalentBuyOwnedPrice(noDirectBuyTalent, 1), null)
  const decodedNoDirectBuy = RogueLikeTalentCfg.decode(noDirectBuyTalent.encode())
  assert.equal(decodedNoDirectBuy.checkHasBuyOwnedPriceMultiplierPct(), false)
  assert.equal(decodedNoDirectBuy.getBuyOwnedPriceMultiplierPct(), undefined)
  assert.equal(calculateTalentBuyOwnedPrice(decodedNoDirectBuy, 1), null)

  const zeroMultiplierTalent = RogueLikeTalentCfg.fromJson({ talentId: 7, buyPrice: 100, buyPriceIncrement: 50, buyOwnedPriceMultiplierPct: 0, sellPrice: 40 })
  assert.equal(zeroMultiplierTalent.checkHasBuyOwnedPriceMultiplierPct(), true)
  assert.equal(zeroMultiplierTalent.getBuyOwnedPriceMultiplierPct(), 0)
  assert.equal(calculateTalentBuyOwnedPrice(zeroMultiplierTalent, 1), null)
  const decodedZeroMultiplier = RogueLikeTalentCfg.decode(zeroMultiplierTalent.encode())
  assert.equal(decodedZeroMultiplier.checkHasBuyOwnedPriceMultiplierPct(), true)
  assert.equal(decodedZeroMultiplier.getBuyOwnedPriceMultiplierPct(), 0)
  assert.equal(calculateTalentBuyOwnedPrice(decodedZeroMultiplier, 1), null)

  const globalCfg = RogueLikeGlobalCfg.fromJson({
    rerollBasePrice: 50,
    rerollPriceIncrement: 25,
  })
  assert.equal(calculateShopRerollPrice(globalCfg, 0), 50)
  assert.equal(calculateShopRerollPrice(globalCfg, 1), 75)
  assert.equal(calculateShopRerollPrice(globalCfg, 4), 150)
})

test('checkWouldExceedAdditionalCoSkillLimit enforces AdditionalCoSkillIdList.MaxCount = 100', async () => {
  const { internal, FullConfig, RogueLikeTalentCfg, OwnedTalentData } = await runtime
  const { checkWouldExceedAdditionalCoSkillLimit } = internal.RogueLike_Utils

  const cfg = loadGameConfig(internal, FullConfig, 'D0000000')
  const skillId = cfg.getRawConfig().getCoSkill()[0].getSkillId()
  const tTwoPassives = RogueLikeTalentCfg.fromJson({
    talentId: 9201,
    additionalPassiveSkillIdList: [skillId, skillId],
  })
  const tOnePassive = RogueLikeTalentCfg.fromJson({
    talentId: 9202,
    additionalPassiveSkillIdList: [skillId],
  })
  const tNoSkills = RogueLikeTalentCfg.fromJson({
    talentId: 9203,
    coZoneRadiusOffset: 1,
  })
  cfg._rogueLikeTalentCfgDict.set(9201, tTwoPassives)
  cfg._rogueLikeTalentCfgDict.set(9202, tOnePassive)
  cfg._rogueLikeTalentCfgDict.set(9203, tNoSkills)

  const owned99 = [OwnedTalentData.fromJson({ talentId: 9202, count: 99 })]
  assert.equal(checkWouldExceedAdditionalCoSkillLimit(cfg, owned99, tOnePassive), false)
  assert.equal(checkWouldExceedAdditionalCoSkillLimit(cfg, owned99, tTwoPassives), true)

  const owned100 = [OwnedTalentData.fromJson({ talentId: 9202, count: 100 })]
  assert.equal(checkWouldExceedAdditionalCoSkillLimit(cfg, owned100, tOnePassive), true)
  assert.equal(checkWouldExceedAdditionalCoSkillLimit(cfg, owned100, tNoSkills), false)
})

test('buildPlayerAttributeBonusFromTalents aggregates stacked offsets, min overrides, skills, and applies cleanly to DoR and Trilogy COs', async () => {
  const { internal, FullConfig, RogueLikeTalentCfg, OwnedTalentData, SerialPlayer } = await runtime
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

  const bonus = buildPlayerAttributeBonusFromTalents(trilogyConfig, [
    OwnedTalentData.fromJson({ talentId: 9001, count: 2 }),
    OwnedTalentData.fromJson({ talentId: 9002, count: 1 }),
  ])
  assert.equal(bonus.getCoMaxBoardCountOffset(), 5)
  assert.equal(bonus.getCoBoardCostPercentageOffset(), -50)
  assert.equal(bonus.getCoZoneRadiusOffset(), 4)
  assert.equal(bonus.getCopOverridingBaseEnergy(), 15000)
  assert.equal(bonus.getScopOverridingBaseEnergy(), 0)
  assert.deepEqual([...bonus.getAdditionalPassiveSkillIdList()], [skillId1, skillId1, skillId2])
  assert.deepEqual([...bonus.getAdditionalCopSkillIdList()], [skillId1, skillId1, skillId2])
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
  const dorBonus = buildPlayerAttributeBonusFromTalents(dorConfig, [OwnedTalentData.fromJson({ talentId: 9101, count: 1 })])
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
