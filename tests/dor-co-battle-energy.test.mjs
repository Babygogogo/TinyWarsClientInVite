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
    'Structure/BattleDamageInfo',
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
    CoSkills_Utils_InstantMisc_AfterBattle_SelfFund: { getTotalOffset: () => 0 },
    CoSkills_Utils_InstantMisc_AfterBattle_UnitPromotion: { getTotalOffset: () => 0 },
    CoSkills_Utils_InstantMisc_AfterBattle_UnitCoOnboard: { checkCanCoOnboard: () => false },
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
    DamageCalculators_Constants: 'damageCalculators/Constants',
    Players_Constants: 'players/Constants',
    Units_Utils_Common: 'units/utils/Common',
    AuxiliaryTypes_BattleInfo: 'auxiliaryTypes/BattleInfo',
    DamageCalculators_Utils: 'damageCalculators/Utils',
  })) {
    internal[name] = loadSource(filename)
  }

  return { internal }
})()

function makeGrid(x, y) {
  return {
    getX: () => x,
    getY: () => y,
    getDistance: other => Math.abs(x - other.getX()) + Math.abs(y - other.getY()),
  }
}

function createPlayer({
  playerIndex,
  coId = 1,
  coEnergyType,
  coCurrentEnergy = 0,
  coMaxEnergy = 1000,
  energyGrowthMultiplier = 100,
  opaEnergyGrowthMultiplierModifier = 0,
  canGetEnergyWithBattle = true,
  Cos_Utils,
  Numbers_Utils,
}) {
  let energy = coCurrentEnergy
  const energyOffsets = []
  return {
    energyOffsets,
    energyGrowthMultiplier,
    opaEnergyGrowthMultiplierModifier,
    getPlayerIndex: () => playerIndex,
    getCoId: () => coId,
    getCoEnergyType: () => coEnergyType,
    getCoCurrentEnergy: () => energy,
    getCoMaxEnergy: () => coMaxEnergy,
    getCoCurrentSkills: () => [],
    getCoEnergyGrowthPercentageOffsetByCo: () => 0,
    getCoZoneRadius: () => 2,
    getCoGridIndexListOnMap: () => [],
    checkIsInCoZone: () => true,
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
}

function createUnit({
  unitId,
  player,
  teamIndex,
  gridIndex,
  hp = 100,
  baseDamage = 60,
  energyPerNormalizedHp = 50,
  isCoOnboard = false,
  inCoZone = true,
  canCounter = true,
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
    getIsCoOnboard: () => isCoOnboard,
    getIsInCoZone: () => inCoZone,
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

function runScenario({
  attackerCoEnergyType,
  defenderCoEnergyType,
  attackerCoUnitsCount,
  defenderCoUnitsCount,
  dorAttackerRate = 1,
  dorDefenderRate = 1,
  trilogyAttackerRate = 50,
  trilogyDefenderRate = 100,
  attackerBaseDamage = 60,
  defenderBaseDamage = 50,
  attackerHp = 100,
  defenderHp = 100,
  attackerGrowthMultiplier = 100,
  defenderGrowthMultiplier = 100,
  canCounter = true,
  attackerInCoZone = true,
  defenderInCoZone = true,
  internal,
}) {
  const { Cos_Utils, DamageCalculators_Constants, DamageCalculators_Utils, Numbers_Utils } = internal
  const attackerPlayer = createPlayer({
    playerIndex: 1,
    coEnergyType: attackerCoEnergyType,
    energyGrowthMultiplier: attackerGrowthMultiplier,
    Cos_Utils,
    Numbers_Utils,
  })
  const defenderPlayer = createPlayer({
    playerIndex: 2,
    coEnergyType: defenderCoEnergyType,
    energyGrowthMultiplier: defenderGrowthMultiplier,
    Cos_Utils,
    Numbers_Utils,
  })

  // Reflect real checkIsInCoZone per player
  attackerPlayer.checkIsInCoZone = () => attackerInCoZone
  defenderPlayer.checkIsInCoZone = () => defenderInCoZone

  const grid1 = makeGrid(1, 1)
  const grid2 = makeGrid(2, 1) // distance 1
  const unit1 = createUnit({
    unitId: 1,
    player: attackerPlayer,
    teamIndex: 1,
    gridIndex: grid1,
    hp: attackerHp,
    baseDamage: attackerBaseDamage,
    isCoOnboard: false,
  })
  const unit2 = createUnit({
    unitId: 2,
    player: defenderPlayer,
    teamIndex: 2,
    gridIndex: grid2,
    hp: defenderHp,
    baseDamage: defenderBaseDamage,
    isCoOnboard: false,
    canCounter,
  })

  const gcData = {
    getSystemCfg: () => ({
      getDamageFormulaTypeId: () => DamageCalculators_Constants.DamageFormulaTypeId.Dor,
      getCanUnitGetPromotionAfterDestroyingUnit: () => false,
    }),
    getDorEnergyGainRateForAttacker: () => dorAttackerRate,
    getDorEnergyGainRateForDefender: () => dorDefenderRate,
    getTrilogyEnergyGainRateForAttacker: () => trilogyAttackerRate,
    getTrilogyEnergyGainRateForDefender: () => trilogyDefenderRate,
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
        getEnergyGrowthMultiplier: () => (playerIndex === 1 ? attackerGrowthMultiplier : defenderGrowthMultiplier),
      }),
    }),
    getWarEventManager: () => ({
      getOpaLuckLowerLimitModifier: () => 0,
      getOpaLuckUpperLimitModifier: () => 0,
      getOpaAttackPowerModifier: () => 0,
      getOpaDefenseModifier: () => 0,
      getOpaEnergyGrowthMultiplierModifier: () => 0,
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

  return { attackerPlayer, defenderPlayer, unit1, unit2 }
}

test('DoR CO battle energy is unchanged when COU count <= 1', async () => {
  const { internal } = await runtime
  const { EnergyTypeId } = internal.Cos_Constants

  // Attacker deals 60 damage (6 normalized HP) -> base energy: 6 * 100 * 1 / 100 = 6
  // Defender takes 6 normalized HP -> defender base energy: 6 * 100 * 1 / 100 = 6
  // Counterattack disabled -> single hit
  const oneCou = runScenario({
    attackerCoEnergyType: EnergyTypeId.Dor,
    defenderCoEnergyType: EnergyTypeId.Dor,
    attackerCoUnitsCount: 1,
    defenderCoUnitsCount: 1,
    canCounter: false,
    internal,
  })
  assert.equal(oneCou.attackerPlayer.getCoCurrentEnergy(), 6)
  assert.equal(oneCou.defenderPlayer.getCoCurrentEnergy(), 6)

  // Defensive check: if COU count is 0, gain matches <= 1
  const zeroCou = runScenario({
    attackerCoEnergyType: EnergyTypeId.Dor,
    defenderCoEnergyType: EnergyTypeId.Dor,
    attackerCoUnitsCount: 0,
    defenderCoUnitsCount: 0,
    canCounter: false,
    internal,
  })
  assert.equal(zeroCou.attackerPlayer.getCoCurrentEnergy(), 6)
  assert.equal(zeroCou.defenderPlayer.getCoCurrentEnergy(), 6)
})

test('DoR CO battle energy scales by 1 / COU count when COU count > 1 (both attack and counter)', async () => {
  const { internal } = await runtime
  const { EnergyTypeId } = internal.Cos_Constants

  // Single hit (no counter):
  // Attacker deals 60 dmg (6 norm HP), multiplier 100, dorAttackerRate 1, 2 COUs -> 6 * 100 * 1 / 100 / 2 = 3
  // Defender takes 60 dmg (6 norm HP), multiplier 100, dorDefenderRate 1, 3 COUs -> 6 * 100 * 1 / 100 / 3 = 2
  const noCounter = runScenario({
    attackerCoEnergyType: EnergyTypeId.Dor,
    defenderCoEnergyType: EnergyTypeId.Dor,
    attackerCoUnitsCount: 2,
    defenderCoUnitsCount: 3,
    canCounter: false,
    internal,
  })
  assert.deepEqual(noCounter.attackerPlayer.energyOffsets, [3])
  assert.equal(noCounter.attackerPlayer.getCoCurrentEnergy(), 3)
  assert.deepEqual(noCounter.defenderPlayer.energyOffsets, [2])
  assert.equal(noCounter.defenderPlayer.getCoCurrentEnergy(), 2)

  // With counterattack:
  // Attack: attacker deals 60 dmg (6 norm HP); defender HP drops from 100 to 40 (4 norm HP).
  //   - attacker gets 6 * 100 * 1 / 100 / 2 = 3
  //   - defender gets 6 * 100 * 1 / 100 / 3 = 2
  // Counter: defender (4 norm HP) deals floor(50 * 4/10) = 20 dmg (2 norm HP) to attacker (100 -> 80).
  //   - defender (as counter-attacker) gets 2 * 100 * 1 / 100 / 3 = 2 / 3
  //   - attacker (as counter-target) gets 2 * 100 * 1 / 100 / 2 = 1
  const withCounter = runScenario({
    attackerCoEnergyType: EnergyTypeId.Dor,
    defenderCoEnergyType: EnergyTypeId.Dor,
    attackerCoUnitsCount: 2,
    defenderCoUnitsCount: 3,
    canCounter: true,
    internal,
  })
  // After attack: floor(0 + 3) = 3; after counter: floor(3 + 1) = 4
  assert.equal(withCounter.attackerPlayer.energyOffsets.length, 2)
  assert.equal(withCounter.attackerPlayer.energyOffsets[0], 3)
  assert.equal(withCounter.attackerPlayer.energyOffsets[1], 1)
  assert.equal(withCounter.attackerPlayer.getCoCurrentEnergy(), 4)

  // After attack: floor(0 + 2) = 2; after counter: floor(2 + 2/3) = 2
  assert.equal(withCounter.defenderPlayer.energyOffsets.length, 2)
  assert.equal(withCounter.defenderPlayer.energyOffsets[0], 2)
  assert.ok(Math.abs(withCounter.defenderPlayer.energyOffsets[1] - 2 / 3) < 1e-12)
  assert.equal(withCounter.defenderPlayer.getCoCurrentEnergy(), 2)
})

test('DoR CO battle energy gain respects non-100 growth multiplier and integer flooring when divided by COU count', async () => {
  const { internal } = await runtime
  const { EnergyTypeId } = internal.Cos_Constants

  const res = runScenario({
    attackerCoEnergyType: EnergyTypeId.Dor,
    defenderCoEnergyType: EnergyTypeId.Dor,
    attackerCoUnitsCount: 4,
    defenderCoUnitsCount: 2,
    dorAttackerRate: 1,
    dorDefenderRate: 1,
    attackerBaseDamage: 70,
    attackerGrowthMultiplier: 100,
    defenderGrowthMultiplier: 150,
    canCounter: false,
    internal,
  })
  // Attacker: 7 * 100 * 1 / 100 / 4 = 1.75 -> 1
  assert.equal(res.attackerPlayer.energyOffsets[0], 1.75)
  assert.equal(res.attackerPlayer.getCoCurrentEnergy(), 1)
  // Defender: 7 * 150 * 1 / 100 / 2 = 5.25 -> 5
  assert.equal(res.defenderPlayer.energyOffsets[0], 5.25)
  assert.equal(res.defenderPlayer.getCoCurrentEnergy(), 5)
})

test('Trilogy CO battle energy is unaffected by COU count', async () => {
  const { internal } = await runtime
  const { EnergyTypeId } = internal.Cos_Constants

  // Trilogy: lostNormHp (6) * energyPerNormHp (50) * multiplier (100) * rate (50 or 100) / 100 / 100
  // Attacker: 6 * 50 * 100 * 50 / 100 / 100 = 150
  // Defender: 6 * 50 * 100 * 100 / 100 / 100 = 300
  const oneCou = runScenario({
    attackerCoEnergyType: EnergyTypeId.Trilogy,
    defenderCoEnergyType: EnergyTypeId.Trilogy,
    attackerCoUnitsCount: 1,
    defenderCoUnitsCount: 1,
    canCounter: false,
    internal,
  })
  const threeCou = runScenario({
    attackerCoEnergyType: EnergyTypeId.Trilogy,
    defenderCoEnergyType: EnergyTypeId.Trilogy,
    attackerCoUnitsCount: 3,
    defenderCoUnitsCount: 4,
    canCounter: false,
    internal,
  })

  assert.equal(oneCou.attackerPlayer.getCoCurrentEnergy(), 150)
  assert.equal(oneCou.defenderPlayer.getCoCurrentEnergy(), 300)
  assert.equal(threeCou.attackerPlayer.getCoCurrentEnergy(), 150)
  assert.equal(threeCou.defenderPlayer.getCoCurrentEnergy(), 300)
})
