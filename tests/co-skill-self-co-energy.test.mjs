import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'

const runtime = (async () => {
  const loader = await loadModules(fileURLToPath(new URL('../src/proto/schema/CommonProto/Structure/BattleDamageInfo.ts', import.meta.url)))
  const proto = {}
  for (const name of [
    'Config/CoSkillCfg',
    'Config/CoSkillCfg/Persistent',
    'Config/CoSkillCfg/Persistent/SelfCoEnergy',
    'RogueLike/OwnedTalentData',
    'Structure/BattleDamageInfo',
    'WarSerialization/SerialPlayer',
    'WarSerialization/TalentDrawTicket',
    'WarSerialization/WsUnitStatistics',
  ]) {
    Object.assign(proto, await loader(fileURLToPath(new URL(`../src/proto/schema/CommonProto/${name}.ts`, import.meta.url))))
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
    CoSkills_Utils_InstantMisc_AfterBattle_UnitPromotion: { getTotalOffset: () => 0 },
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

  function loadSource(filename) {
    const compiled = ts.transpileModule(
      readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const context = {
      exports: {},
      require(specifier) {
        if (specifier.endsWith('/internal.ts')) return internal
        assert.match(specifier, /\/proto\//)
        return proto
      },
    }
    vm.runInNewContext(compiled, context)
    return context.exports
  }

  for (const [name, filename] of Object.entries({
    Numbers_Constants: 'numbers/Constants',
    Numbers_Utils: 'numbers/Utils',
    Cos_Constants: 'cos/Constants',
    Cos_Utils: 'cos/Utils',
    CoSkills_Constants: 'coSkills/Constants',
    CoSkills_Types: 'coSkills/Types',
    CoSkills_Utils_Persistent_SelfCoEnergy: 'coSkills/utils/persistent/SelfCoEnergy',
    DamageCalculators_Constants: 'damageCalculators/Constants',
    Players_Constants: 'players/Constants',
    Players_Player: 'players/Player',
    Units_Utils_Common: 'units/utils/Common',
    AuxiliaryTypes_BattleInfo: 'auxiliaryTypes/BattleInfo',
    DamageCalculators_Utils: 'damageCalculators/Utils',
  })) {
    internal[name] = loadSource(filename)
  }

  return { internal, proto }
})()

function makeGrid(x, y) {
  return {
    getX: () => x,
    getY: () => y,
    getDistance: other => Math.abs(x - other.getX()) + Math.abs(y - other.getY()),
  }
}

function makeSkillMap(proto, entries) {
  const map = new Map()
  for (const [skillId, json] of entries) {
    map.set(skillId, proto.CoSkillCfg.fromJson({ skillId, ...json }))
  }
  return map
}

function createPlayer({
  playerIndex,
  coEnergyType,
  coCurrentEnergy = 0,
  coMaxEnergy = 1000,
  skillIds = [],
  skillMap,
  canGetEnergyWithBattle = true,
  inCoZone = true,
  internal,
}) {
  const { Cos_Utils, Numbers_Utils, Players_Player } = internal
  let energy = coCurrentEnergy
  const energyOffsets = []
  const gcData = {
    getCoSkillCfg: skillId => skillMap.get(skillId) ?? null,
  }
  const warStub = {
    getGcData: () => gcData,
  }

  const player = {
    energyOffsets,
    getWar: () => warStub,
    getPlayerIndex: () => playerIndex,
    getCoId: () => 1,
    getCoEnergyType: () => coEnergyType,
    getCoCurrentEnergy: () => energy,
    getCoMaxEnergy: () => coMaxEnergy,
    getCoCurrentSkills: () => skillIds,
    getCoZoneRadius: () => 2,
    getCoGridIndexListOnMap: () => [],
    checkIsInCoZone: () => inCoZone,
    checkCanGetEnergyWithBattle: () => canGetEnergyWithBattle,
    checkIsNeutral: () => false,
    getAliveState: () => 0,
    setAliveState() {},
    serialize: () => ({}),
    addAndValidateCoCurrentEnergy(offset) {
      energyOffsets.push(offset)
      if (offset === 0) return
      const next = Numbers_Utils.getValueInRange({
        minValue: 0,
        maxValue: coMaxEnergy,
        rawValue: energy + offset,
      })
      energy = Cos_Utils.getValidEnergy(next)
    },
  }
  player.getCoEnergyGrowthPercentageOffsetByCo =
    Players_Player.Player.prototype.getCoEnergyGrowthPercentageOffsetByCo.bind(player)
  return player
}

function createUnit({
  unitId,
  player,
  teamIndex,
  gridIndex,
  hp = 100,
  baseDamage = 60,
  energyPerNormalizedHp = 50,
  canCounter = false,
}) {
  let currentHp = hp
  return {
    getUnitId: () => unitId,
    getPlayer: () => player,
    getPlayerIndex: () => player.getPlayerIndex(),
    getTeamIndex: () => teamIndex,
    getUnitTypeId: () => 1,
    getGridIndex: () => gridIndex,
    getCurrentHp: () => currentHp,
    setCurrentHp(v) { currentHp = v },
    getNormalizedMaxHp: () => 10,
    getProductionFinalCost: () => 1000,
    getArmorType: () => 1,
    getBaseDamage: () => baseDamage,
    getCfgBaseDamage: () => null,
    getPrimaryWeaponCurrentAmmo: () => null,
    getMinAttackRange: () => 1,
    getIsDiving: () => false,
    getIsCoOnboard: () => false,
    checkCanCounterAttackByCo: () => canCounter,
    checkCanBeCounterAttackedByCo: () => true,
    getCurrentPromotion: () => 0,
    getPromotionAttackBonus: () => 0,
    getPromotionDefenseBonus: () => 0,
    getAttackModifierByWeather: () => 0,
    getAttackModifierByCo: () => 0,
    getDefenseModifierByCo: () => 0,
    getEffectiveOffensePierce: () => [0, 0, 0, 0, 0, 0],
    getLuckLimitModifierByCo: () => ({ lower: 0, upper: 0 }),
    checkIsArmorAffectByLuck: () => false,
    getTemplateCfg: () => ({
      getEnergyPerNormalizedHp: () => energyPerNormalizedHp,
      getDiveCfg: () => null,
    }),
    getGcData: () => null,
  }
}

function runBattle({
  internal,
  skillMap,
  attackerCoEnergyType,
  defenderCoEnergyType,
  attackerSkillIds = [],
  defenderSkillIds = [],
  attackerRuleMultiplier = 100,
  defenderRuleMultiplier = 100,
  attackerOpaModifier = 0,
  defenderOpaModifier = 0,
  attackerCoUnitsCount = 1,
  defenderCoUnitsCount = 1,
  attackerInitialEnergy = 0,
  defenderInitialEnergy = 0,
  attackerInCoZone = true,
  defenderInCoZone = true,
}) {
  const { DamageCalculators_Constants, DamageCalculators_Utils } = internal
  const attackerPlayer = createPlayer({
    playerIndex: 1,
    coEnergyType: attackerCoEnergyType,
    coCurrentEnergy: attackerInitialEnergy,
    skillIds: attackerSkillIds,
    skillMap,
    inCoZone: attackerInCoZone,
    internal,
  })
  const defenderPlayer = createPlayer({
    playerIndex: 2,
    coEnergyType: defenderCoEnergyType,
    coCurrentEnergy: defenderInitialEnergy,
    skillIds: defenderSkillIds,
    skillMap,
    inCoZone: defenderInCoZone,
    internal,
  })

  const grid1 = makeGrid(1, 1)
  const grid2 = makeGrid(2, 1)
  const unit1 = createUnit({ unitId: 1, player: attackerPlayer, teamIndex: 1, gridIndex: grid1 })
  const unit2 = createUnit({ unitId: 2, player: defenderPlayer, teamIndex: 2, gridIndex: grid2 })

  const gcData = {
    getSystemCfg: () => ({
      getDamageFormulaTypeId: () => DamageCalculators_Constants.DamageFormulaTypeId.Dor,
      getCanUnitGetPromotionAfterDestroyingUnit: () => false,
    }),
    getCoSkillCfg: skillId => skillMap.get(skillId) ?? null,
    getDorEnergyGainRateForAttacker: () => 2,
    getDorEnergyGainRateForDefender: () => 2,
    getTrilogyEnergyGainRateForAttacker: () => 50,
    getTrilogyEnergyGainRateForDefender: () => 100,
  }

  const coUnitsByPlayer = new Map([
    [1, Array.from({ length: attackerCoUnitsCount }, (_, i) => ({ id: i + 1 }))],
    [2, Array.from({ length: defenderCoUnitsCount }, (_, i) => ({ id: i + 1 }))],
  ])

  const war = {
    getGcData: () => gcData,
    getUnitMap: () => ({
      getUnit: (gridIndex, launchUnitId) => (gridIndex === grid1 && launchUnitId == null ? unit1 : null),
      getUnitOnMap: gridIndex => (gridIndex === grid2 ? unit2 : gridIndex === grid1 ? unit1 : null),
      getAllCoUnits: playerIndex => coUnitsByPlayer.get(playerIndex) ?? [],
      checkHasUnitForPlayer: () => true,
    }),
    getTileMap: () => ({
      getTile: () => ({ getDefenseAmountForUnit: () => 0 }),
      getTotalGlobalAttackBonus: () => 0,
      getTotalGlobalDefenseBonus: () => 0,
    }),
    getCommonSettingManager: () => ({
      getPlayerRule: playerIndex => ({
        getLuckLowerLimit: () => 0,
        getLuckUpperLimit: () => 0,
        getAttackPowerModifier: () => 0,
        getDefenseModifier: () => 0,
        getEnergyGrowthMultiplier: () => (playerIndex === 1 ? attackerRuleMultiplier : defenderRuleMultiplier),
      }),
    }),
    getWarEventManager: () => ({
      getOpaLuckLowerLimitModifier: () => 0,
      getOpaLuckUpperLimitModifier: () => 0,
      getOpaAttackPowerModifier: () => 0,
      getOpaDefenseModifier: () => 0,
      getOpaEnergyGrowthMultiplierModifier: playerIndex => (playerIndex === 1 ? attackerOpaModifier : defenderOpaModifier),
    }),
    getRandomNumberManager: () => ({ getAndTickNextNumber: () => 0 }),
    getWarStatisticsManager: () => ({ addUnitStatistics() {} }),
  }

  unit1.getGcData = () => gcData
  unit2.getGcData = () => gcData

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

  return { attackerPlayer, defenderPlayer }
}

test('SelfCoEnergy helper and Player.getCoEnergyGrowthPercentageOffsetByCo stack additive offsets and ignore absent skills', async () => {
  const { internal, proto } = await runtime
  const { CoSkills_Utils_Persistent_SelfCoEnergy } = internal

  assert.equal(CoSkills_Utils_Persistent_SelfCoEnergy.getTotalGrowthPercentageOffset(null), 0)
  assert.equal(CoSkills_Utils_Persistent_SelfCoEnergy.getTotalGrowthPercentageOffset(undefined), 0)
  assert.equal(
    CoSkills_Utils_Persistent_SelfCoEnergy.getTotalGrowthPercentageOffset(proto.SelfCoEnergy.fromJson({ growthPercentageOffset: 40 })),
    40,
  )
  assert.equal(
    CoSkills_Utils_Persistent_SelfCoEnergy.getTotalGrowthPercentageOffset(proto.SelfCoEnergy.fromJson({ growthPercentageOffset: -25 })),
    -25,
  )

  const skillMap = makeSkillMap(proto, [
    [101, { persistent: { selfCoEnergy: { growthPercentageOffset: 50 } } }],
    [102, { persistent: { selfCoEnergy: { growthPercentageOffset: -20 } } }],
    [103, { persistent: { selfUnitPermanentAttributes: { conditions: { unitCategoryId: 1 }, cost: { multiplierPct: 80 } } } }],
  ])

  const noSkillPlayer = createPlayer({
    playerIndex: 1,
    coEnergyType: internal.Cos_Constants.EnergyTypeId.Trilogy,
    skillIds: [],
    skillMap,
    internal,
  })
  assert.equal(noSkillPlayer.getCoEnergyGrowthPercentageOffsetByCo(), 0)

  const stackedPlayer = createPlayer({
    playerIndex: 1,
    coEnergyType: internal.Cos_Constants.EnergyTypeId.Trilogy,
    skillIds: [101, 102, 103, 999],
    skillMap,
    internal,
  })
  assert.equal(stackedPlayer.getCoEnergyGrowthPercentageOffsetByCo(), 30)
})

test('Persistent.SelfCoEnergy.growthPercentageOffset adds with player rule and OPA in Trilogy battles', async () => {
  const { internal, proto } = await runtime
  const { EnergyTypeId } = internal.Cos_Constants
  const skillMap = makeSkillMap(proto, [
    [1, { persistent: { selfCoEnergy: { growthPercentageOffset: 50 } } }],
    [2, { persistent: { selfCoEnergy: { growthPercentageOffset: -30 } } }],
    [3, { persistent: { selfCoEnergy: { growthPercentageOffset: 20 } } }],
  ])

  // Target loses 6 normalized HP, energyPerNormalizedHp = 50:
  // Attacker: multiplier = 100 (rule) + 20 (opa) + (50 + 20) (skills) = 190 -> 6 * 50 * 190 * 50 / 100 / 100 = 285
  // Defender: multiplier = 100 (rule) + 10 (opa) + (-30) (skill) = 80 -> 6 * 50 * 80 * 100 / 100 / 100 = 240
  const { attackerPlayer, defenderPlayer } = runBattle({
    internal,
    skillMap,
    attackerCoEnergyType: EnergyTypeId.Trilogy,
    defenderCoEnergyType: EnergyTypeId.Trilogy,
    attackerSkillIds: [1, 3],
    defenderSkillIds: [2],
    attackerRuleMultiplier: 100,
    defenderRuleMultiplier: 100,
    attackerOpaModifier: 20,
    defenderOpaModifier: 10,
  })

  assert.equal(attackerPlayer.getCoCurrentEnergy(), 285)
  assert.equal(defenderPlayer.getCoCurrentEnergy(), 240)
})

test('Persistent.SelfCoEnergy.growthPercentageOffset adds with player rule and OPA in DoR battles and respects CO zone', async () => {
  const { internal, proto } = await runtime
  const { EnergyTypeId } = internal.Cos_Constants
  const skillMap = makeSkillMap(proto, [
    [1, { persistent: { selfCoEnergy: { growthPercentageOffset: 50 } } }],
    [2, { persistent: { selfCoEnergy: { growthPercentageOffset: 100 } } }],
  ])

  // Target loses 6 normalized HP, dorRate = 2:
  // Attacker (in CO zone, 2 COUs): multiplier = 100 + 50 (skill) = 150 -> 6 * 150 * 2 / 100 / 2 = 9
  // Defender (in CO zone, 1 COU): multiplier = 100 + (-25 opa) + 100 (skill) = 175 -> 6 * 175 * 2 / 100 / 1 = 21
  const inZone = runBattle({
    internal,
    skillMap,
    attackerCoEnergyType: EnergyTypeId.Dor,
    defenderCoEnergyType: EnergyTypeId.Dor,
    attackerSkillIds: [1],
    defenderSkillIds: [2],
    defenderOpaModifier: -25,
    attackerCoUnitsCount: 2,
    defenderCoUnitsCount: 1,
    attackerInCoZone: true,
    defenderInCoZone: true,
  })
  assert.equal(inZone.attackerPlayer.getCoCurrentEnergy(), 9)
  assert.equal(inZone.defenderPlayer.getCoCurrentEnergy(), 21)

  // Outside CO zone in DoR still gains 0 regardless of skill offset
  const outZone = runBattle({
    internal,
    skillMap,
    attackerCoEnergyType: EnergyTypeId.Dor,
    defenderCoEnergyType: EnergyTypeId.Dor,
    attackerSkillIds: [1],
    defenderSkillIds: [2],
    attackerInCoZone: false,
    defenderInCoZone: false,
  })
  assert.equal(outZone.attackerPlayer.getCoCurrentEnergy(), 0)
  assert.equal(outZone.defenderPlayer.getCoCurrentEnergy(), 0)
})

test('Negative total energy growth multiplier remains unclamped and deducts energy down to 0 floor', async () => {
  const { internal, proto } = await runtime
  const { EnergyTypeId } = internal.Cos_Constants
  const skillMap = makeSkillMap(proto, [
    [1, { persistent: { selfCoEnergy: { growthPercentageOffset: -150 } } }],
    [2, { persistent: { selfCoEnergy: { growthPercentageOffset: -300 } } }],
  ])

  // Attacker: multiplier = 100 + (-150) = -50 -> 6 * 50 * (-50) * 50 / 100 / 100 = -75; 100 - 75 = 25
  // Defender: multiplier = 100 + (-300) = -200 -> 6 * 50 * (-200) * 100 / 100 / 100 = -600; max(0, 100 - 600) = 0
  const { attackerPlayer, defenderPlayer } = runBattle({
    internal,
    skillMap,
    attackerCoEnergyType: EnergyTypeId.Trilogy,
    defenderCoEnergyType: EnergyTypeId.Trilogy,
    attackerSkillIds: [1],
    defenderSkillIds: [2],
    attackerInitialEnergy: 100,
    defenderInitialEnergy: 100,
  })

  assert.equal(attackerPlayer.energyOffsets[0], -75)
  assert.equal(attackerPlayer.getCoCurrentEnergy(), 25)
  assert.equal(defenderPlayer.energyOffsets[0], -600)
  assert.equal(defenderPlayer.getCoCurrentEnergy(), 0)
})
