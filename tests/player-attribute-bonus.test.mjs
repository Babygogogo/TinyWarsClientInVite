import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'

const runtime = (async () => {
  const module = await loadModules(fileURLToPath(new URL('../src/proto/schema/CommonProto/WarSerialization/SerialPlayer.ts', import.meta.url)))
  const proto = {}
  for (const name of [
    'WarSerialization/SerialPlayer',
    'WarSerialization/PlayerAttributeBonus',
    'Config/CoBasicCfg',
    'Config/CoSkillCfg',
    'Config/CoSkillCfg/Persistent/SelfUnitCommonAttributes',
    'Structure/GridIndex',
  ]) {
    Object.assign(proto, await module(fileURLToPath(new URL(`../src/proto/schema/CommonProto/${name}.ts`, import.meta.url))))
  }

  const internal = {
    Users_Model: { getSelfUserId: () => 42 },
    Notifications_Dispatcher: { dispatch() {} },
    Helpers_Collection: { checkIsSameSet: (a, b) => a.size === b.size && [...a].every(v => b.has(v)) },
    GridMarks_Utils: {},
    CoSkills_Utils_Common: {},
    CoSkills_Utils_Persistent_SelfUnitCost: { getTotalMultiplier: () => 1 },
    Tiles_Utils_Common: { checkCanCoBoard: () => true },
  }

  function loadSource(filename) {
    const compiled = ts.transpileModule(readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } }).outputText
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
    Utils_ClientErrorCode: 'utils/ClientErrorCode',
    Helpers_Misc: 'helpers/Misc',
    Numbers_Constants: 'numbers/Constants',
    Numbers_Utils: 'numbers/Utils',
    Cos_Constants: 'cos/Constants',
    Cos_Utils: 'cos/Utils',
    CoSkills_Constants: 'coSkills/Constants',
    Geometries_Constants: 'geometries/Constants',
    Players_Constants: 'players/Constants',
    Players_Utils_Common: 'players/utils/Common',
    AuxiliaryTypes_GridIndex: 'auxiliaryTypes/GridIndex',
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_Conditions: 'coSkills/utils/persistent/selfUnitCommonAttributes/Conditions',
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_CoBoardingPermissions: 'coSkills/utils/persistent/selfUnitCommonAttributes/CoBoardingPermissions',
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_CoBoardingCosts: 'coSkills/utils/persistent/selfUnitCommonAttributes/CoBoardingCosts',
    Players_Player: 'players/Player',
    Units_Unit: 'units/Unit',
  })) {
    internal[name] = loadSource(filename)
  }

  return { ...proto, internal, GridIndex: internal.AuxiliaryTypes_GridIndex.GridIndex }
})()

function makeBaseSerialPlayer(SerialPlayer, coId = 1, bonus = undefined) {
  return SerialPlayer.fromJson({
    playerIndex: 1,
    fund: 500,
    hasVotedForDraw: false,
    aliveState: 0,
    restTimeToBoot: 0,
    userId: 10,
    unitAndTileSkinId: 1,
    coId,
    coCurrentEnergy: 0,
    coUsingSkillType: 0,
    coIsDestroyedInTurn: false,
    coPowerActivatedCount: 0,
    watchOngoingSrcUserIdArray: [],
    watchRequestSrcUserIdArray: [],
    markedGridArray: [],
    hiddenGridMarkTypeIdArray: [],
    deprecatedMarkedGridIdArray: [],
    isSkipTurn: false,
    ...(bonus !== undefined ? { playerAttributeBonus: bonus } : {}),
  })
}

function makeGcData(CoBasicCfg, coMap) {
  return {
    getCoBasicCfg: id => coMap.get(id) ?? null,
    getCoSkillCfg: () => null,
  }
}

function makeFakeWar(gcData, { hasFog = true, teamIndex = 1, watcherTeams = new Set([1]), allCoUnits = [] } = {}) {
  return {
    getGcData: () => gcData,
    getView: () => null,
    getShouldSerializeFullInfoForFreeModeGames: () => false,
    getFogMap: () => ({ checkHasFogCurrently: () => hasFog }),
    getPlayerManager: () => ({ getWatcherTeamIndexesForSelf: () => watcherTeams }),
    getCommonSettingManager: () => ({
      getPlayerRule: () => ({
        getTeamIndex: () => teamIndex,
        getCanCoBoard: () => true,
      }),
    }),
    getTileMap: () => ({ getTile: () => ({ getPlayerIndex: () => 1, getTileTypeId: () => 1, getTemplateCfg: () => null, getCustomBuildingData: () => null }) }),
    getWeatherManager: () => ({ getCurrentWeatherType: () => 1 }),
    getWarEventManager: () => ({ getOpaCoZoneRadiusModifier: () => 0 }),
    getUnitMap: () => ({ getAllCoUnits: () => allCoUnits, getCoGridIndexListOnMap: () => [] }),
  }
}

test('SerialPlayer protobuf and JSON round-trip preserve playerAttributeBonus.coMaxBoardCountOffset', async () => {
  const { SerialPlayer } = await runtime
  for (const offset of [-1000, -3, 2, 1000]) {
    const encoded = makeBaseSerialPlayer(SerialPlayer, 1, { coMaxBoardCountOffset: offset }).encode()
    const decoded = SerialPlayer.decode(encoded)
    assert.equal(decoded.getPlayerAttributeBonus()?.getCoMaxBoardCountOffset(), offset)
    const jsonRoundTrip = SerialPlayer.fromJson(decoded.toJson())
    assert.equal(jsonRoundTrip.getPlayerAttributeBonus()?.getCoMaxBoardCountOffset(), offset)
  }

  const zeroDecoded = SerialPlayer.decode(makeBaseSerialPlayer(SerialPlayer, 1, { coMaxBoardCountOffset: 0 }).encode())
  assert.equal(zeroDecoded.getPlayerAttributeBonus()?.getCoMaxBoardCountOffset() ?? 0, 0)

  const absentDecoded = SerialPlayer.decode(makeBaseSerialPlayer(SerialPlayer, 1).encode())
  assert.equal(absentDecoded.getPlayerAttributeBonus(), undefined)
})

test('SerialPlayer protobuf and JSON round-trip preserve playerAttributeBonus.coBoardCostPercentageOffset', async () => {
  const { SerialPlayer } = await runtime
  for (const offset of [-1000, -150, 25, 1000]) {
    const encoded = makeBaseSerialPlayer(SerialPlayer, 1, { coBoardCostPercentageOffset: offset }).encode()
    const decoded = SerialPlayer.decode(encoded)
    assert.equal(decoded.getPlayerAttributeBonus()?.getCoBoardCostPercentageOffset(), offset)
    const jsonRoundTrip = SerialPlayer.fromJson(decoded.toJson())
    assert.equal(jsonRoundTrip.getPlayerAttributeBonus()?.getCoBoardCostPercentageOffset(), offset)
  }

  const zeroDecoded = SerialPlayer.decode(makeBaseSerialPlayer(SerialPlayer, 1, { coBoardCostPercentageOffset: 0 }).encode())
  assert.equal(zeroDecoded.getPlayerAttributeBonus()?.getCoBoardCostPercentageOffset() ?? 0, 0)

  const combinedEncoded = makeBaseSerialPlayer(SerialPlayer, 1, {
    coMaxBoardCountOffset: -2,
    coBoardCostPercentageOffset: 75,
  }).encode()
  const combinedDecoded = SerialPlayer.decode(combinedEncoded)
  assert.equal(combinedDecoded.getPlayerAttributeBonus()?.getCoMaxBoardCountOffset(), -2)
  assert.equal(combinedDecoded.getPlayerAttributeBonus()?.getCoBoardCostPercentageOffset(), 75)
  const combinedJson = SerialPlayer.fromJson(combinedDecoded.toJson())
  assert.equal(combinedJson.getPlayerAttributeBonus()?.getCoMaxBoardCountOffset(), -2)
  assert.equal(combinedJson.getPlayerAttributeBonus()?.getCoBoardCostPercentageOffset(), 75)
})

test('Player validates coMaxBoardCountOffset in [-1000, 1000], clamps safely, and serializes across fog/SFW/MFR', async () => {
  const { SerialPlayer, CoBasicCfg, internal } = await runtime
  const gcData = makeGcData(CoBasicCfg, new Map([
    [1, CoBasicCfg.fromJson({ coId: 1, coEnergyTypeId: 1, maxBoardCount: 1, coCategoryId: 1, powerEnergyList: [], zoneExpansionEnergyList: [], coEnergyRequirementParams: [0, 0], passiveSkillIds: [], powerSkillIds: [], superPowerSkillIds: [], aiBoardUnitTypeAndScore: [] })],
  ]))

  const player = new internal.Players_Player.Player()
  player.init(makeBaseSerialPlayer(SerialPlayer, 1, { coMaxBoardCountOffset: 3 }), gcData, false)
  player.startRunning(makeFakeWar(gcData, { hasFog: true, teamIndex: 1, watcherTeams: new Set([1]) }))
  assert.equal(player.getCoMaxBoardCountOffset(), 3)

  // Boundary values
  player.setCoMaxBoardCountOffset(-1000)
  assert.equal(player.getCoMaxBoardCountOffset(), -1000)
  player.setCoMaxBoardCountOffset(1000)
  assert.equal(player.getCoMaxBoardCountOffset(), 1000)

  // Reject out-of-range and non-integer
  for (const bad of [-1001, 1001, 1.5, NaN]) {
    assert.throws(
      () => player.setCoMaxBoardCountOffset(bad),
      err => err.errorCode === internal.Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_12,
    )
    assert.throws(
      () => player.init(makeBaseSerialPlayer(SerialPlayer, 1, { coMaxBoardCountOffset: bad }), gcData, false),
      err => err.errorCode === internal.Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_12,
    )
  }

  // Clamping and delta addition
  player.setAndValidateCoMaxBoardCountOffset(1500.9)
  assert.equal(player.getCoMaxBoardCountOffset(), 1000)
  player.addCoMaxBoardCountOffset(50)
  assert.equal(player.getCoMaxBoardCountOffset(), 1000)
  player.setAndValidateCoMaxBoardCountOffset(-1500.2)
  assert.equal(player.getCoMaxBoardCountOffset(), -1000)
  player.addCoMaxBoardCountOffset(-5)
  assert.equal(player.getCoMaxBoardCountOffset(), -1000)
  player.setCoMaxBoardCountOffset(2)
  player.addCoMaxBoardCountOffset(-5)
  assert.equal(player.getCoMaxBoardCountOffset(), -3)

  // Serialization preserves non-zero offset (including under fog for enemy team)
  for (const serial of [
    player.serialize(),
    player.serializeForTeamIndexes(new Set([2])), // enemy team under fog still sees bonus
    player.serializeForCreateSfw(),
    player.serializeForCreateMfr(),
  ]) {
    assert.equal(serial.getPlayerAttributeBonus()?.getCoMaxBoardCountOffset(), -3)
  }
  assert.equal(player.serializeForTeamIndexes(new Set([2])).getFund(), 0)

  // Zero offset omits playerAttributeBonus
  player.setCoMaxBoardCountOffset(0)
  for (const serial of [
    player.serialize(),
    player.serializeForTeamIndexes(new Set([1])),
    player.serializeForCreateSfw(),
    player.serializeForCreateMfr(),
  ]) {
    assert.equal(serial.getPlayerAttributeBonus(), null)
  }
})

test('getCoMaxBoardCount and Unit.checkCanCoBoardAfterMovePath enforce DoR, Empty CO, and Trilogy CO rules', async () => {
  const { SerialPlayer, CoBasicCfg, GridIndex, internal } = await runtime
  const emptyCoId = internal.Cos_Constants.CoId.Empty
  const dorCoId = 101
  const trilogyCoId = 201
  const gcData = makeGcData(CoBasicCfg, new Map([
    [emptyCoId, CoBasicCfg.fromJson({ coId: emptyCoId, coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Dor, maxBoardCount: 0, boardCostPercentage: 100, coCategoryId: 0, powerEnergyList: [], zoneExpansionEnergyList: [], coEnergyRequirementParams: [0, 0], passiveSkillIds: [], powerSkillIds: [], superPowerSkillIds: [], aiBoardUnitTypeAndScore: [] })],
    [dorCoId, CoBasicCfg.fromJson({ coId: dorCoId, coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Dor, maxBoardCount: 1, boardCostPercentage: 100, coCategoryId: 1, powerEnergyList: [], zoneExpansionEnergyList: [], coEnergyRequirementParams: [0, 0], passiveSkillIds: [], powerSkillIds: [], superPowerSkillIds: [], aiBoardUnitTypeAndScore: [] })],
    [trilogyCoId, CoBasicCfg.fromJson({ coId: trilogyCoId, coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Trilogy, maxBoardCount: 0, boardCostPercentage: 100, coCategoryId: 2, powerEnergyList: [], zoneExpansionEnergyList: [], coEnergyRequirementParams: [0, 0], passiveSkillIds: [], powerSkillIds: [], superPowerSkillIds: [], aiBoardUnitTypeAndScore: [] })],
  ]))

  const coUnits = []
  const player = new internal.Players_Player.Player()
  const war = makeFakeWar(gcData, { allCoUnits: coUnits })
  war.getPlayer = () => player
  const destination = new GridIndex(0, 0)
  const unit = Object.assign(Object.create(internal.Units_Unit.Unit.prototype), {
    getWar: () => war,
    getPlayerIndex: () => 1,
    getLoaderUnitId: () => null,
    getIsCoOnboard: () => false,
    getCoBoardingCost: () => 0,
    getGcData: () => gcData,
    getUnitTypeId: () => 1,
  })

  // 1. DoR CO with base 1
  player.init(makeBaseSerialPlayer(SerialPlayer, dorCoId, { coMaxBoardCountOffset: 2 }), gcData, false)
  player.startRunning(war)
  assert.equal(player.getCoMaxBoardCount(), 3)
  assert.equal(unit.checkCanCoBoardAfterMovePath([destination]), true)
  coUnits.push({}, {})
  assert.equal(unit.checkCanCoBoardAfterMovePath([destination]), true)
  coUnits.push({})
  assert.equal(unit.checkCanCoBoardAfterMovePath([destination]), false)

  // Negative offset clamps at 0
  coUnits.length = 0
  player.setCoMaxBoardCountOffset(-2)
  assert.equal(player.getCoMaxBoardCount(), 0)
  assert.equal(unit.checkCanCoBoardAfterMovePath([destination]), false)

  // 2. Empty CO (coId = 0, Dor) is allowed when offset makes maxBoardCount > 0
  player.init(makeBaseSerialPlayer(SerialPlayer, emptyCoId), gcData, false)
  player.startRunning(war)
  assert.equal(player.getCoMaxBoardCount(), 0)
  assert.equal(unit.checkCanCoBoardAfterMovePath([destination]), false)
  player.setCoMaxBoardCountOffset(1)
  assert.equal(player.getCoMaxBoardCount(), 1)
  assert.equal(unit.checkCanCoBoardAfterMovePath([destination]), true)
  coUnits.push({})
  assert.equal(unit.checkCanCoBoardAfterMovePath([destination]), false)

  // 3. Trilogy CO is always blocked even when offset > 0
  coUnits.length = 0
  player.init(makeBaseSerialPlayer(SerialPlayer, trilogyCoId, { coMaxBoardCountOffset: 2 }), gcData, false)
  player.startRunning(war)
  assert.equal(player.getCoMaxBoardCount(), 0)
  assert.equal(unit.checkCanCoBoardAfterMovePath([destination]), false)
})

test('Player validates coBoardCostPercentageOffset in [-1000, 1000], clamps safely, and serializes across fog/SFW/MFR', async () => {
  const { SerialPlayer, CoBasicCfg, internal } = await runtime
  const gcData = makeGcData(CoBasicCfg, new Map([
    [1, CoBasicCfg.fromJson({ coId: 1, coEnergyTypeId: 1, maxBoardCount: 1, boardCostPercentage: 50, coCategoryId: 1, powerEnergyList: [], zoneExpansionEnergyList: [], coEnergyRequirementParams: [0, 0], passiveSkillIds: [], powerSkillIds: [], superPowerSkillIds: [], aiBoardUnitTypeAndScore: [] })],
  ]))

  const player = new internal.Players_Player.Player()
  player.init(makeBaseSerialPlayer(SerialPlayer, 1, { coBoardCostPercentageOffset: 25 }), gcData, false)
  player.startRunning(makeFakeWar(gcData, { hasFog: true, teamIndex: 1, watcherTeams: new Set([1]) }))
  assert.equal(player.getCoBoardCostPercentageOffset(), 25)

  // Boundary values
  player.setCoBoardCostPercentageOffset(-1000)
  assert.equal(player.getCoBoardCostPercentageOffset(), -1000)
  player.setCoBoardCostPercentageOffset(1000)
  assert.equal(player.getCoBoardCostPercentageOffset(), 1000)

  // Reject out-of-range and non-integer
  for (const bad of [-1001, 1001, 1.5, NaN]) {
    assert.throws(
      () => player.setCoBoardCostPercentageOffset(bad),
      err => err.errorCode === internal.Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_13,
    )
    assert.throws(
      () => player.init(makeBaseSerialPlayer(SerialPlayer, 1, { coBoardCostPercentageOffset: bad }), gcData, false),
      err => err.errorCode === internal.Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_13,
    )
  }

  // Clamping and delta addition
  player.setAndValidateCoBoardCostPercentageOffset(1500.9)
  assert.equal(player.getCoBoardCostPercentageOffset(), 1000)
  player.addCoBoardCostPercentageOffset(50)
  assert.equal(player.getCoBoardCostPercentageOffset(), 1000)
  player.setAndValidateCoBoardCostPercentageOffset(-1500.2)
  assert.equal(player.getCoBoardCostPercentageOffset(), -1000)
  player.addCoBoardCostPercentageOffset(-5)
  assert.equal(player.getCoBoardCostPercentageOffset(), -1000)
  player.setCoBoardCostPercentageOffset(20)
  player.addCoBoardCostPercentageOffset(-70)
  assert.equal(player.getCoBoardCostPercentageOffset(), -50)

  // Serialization preserves only non-zero fields (including under fog for enemy team)
  for (const serial of [
    player.serialize(),
    player.serializeForTeamIndexes(new Set([2])),
    player.serializeForCreateSfw(),
    player.serializeForCreateMfr(),
  ]) {
    const bonus = serial.getPlayerAttributeBonus()
    assert.equal(bonus?.getCoBoardCostPercentageOffset(), -50)
    assert.equal(bonus?.checkHasCoMaxBoardCountOffset(), false)
    assert.equal(bonus?.getCoMaxBoardCountOffset(), 0)
  }

  // Both offsets non-zero preserves both fields
  player.setCoMaxBoardCountOffset(2)
  for (const serial of [
    player.serialize(),
    player.serializeForTeamIndexes(new Set([2])),
    player.serializeForCreateSfw(),
    player.serializeForCreateMfr(),
  ]) {
    const bonus = serial.getPlayerAttributeBonus()
    assert.equal(bonus?.getCoMaxBoardCountOffset(), 2)
    assert.equal(bonus?.getCoBoardCostPercentageOffset(), -50)
  }

  // Zero offsets omit playerAttributeBonus
  player.setCoMaxBoardCountOffset(0)
  player.setCoBoardCostPercentageOffset(0)
  for (const serial of [
    player.serialize(),
    player.serializeForTeamIndexes(new Set([1])),
    player.serializeForCreateSfw(),
    player.serializeForCreateMfr(),
  ]) {
    assert.equal(serial.getPlayerAttributeBonus(), null)
  }
})

test('getCoBoardCostPercentage, Unit.getCoBoardingCost, boarding checks, skills, and fund clamping handle positive and negative offsets', async () => {
  const { SerialPlayer, CoBasicCfg, CoSkillCfg, GridIndex, internal } = await runtime
  const matches = () => true
  const skills = new Map([
    [1, CoSkillCfg.fromJson({
      skillId: 1,
      persistent: {
        selfUnitCommonAttributes: {
          conditions: { coSkillAreaTypeId: 1, unitCategoryId: 1, tileCategoryId: 1, weatherCategoryId: 1 },
          coBoardingCosts: { multiplierPct: 150 },
        },
      },
    })],
  ])
  let activeSkills = []
  const gcData = {
    getCoBasicCfg: id => id === 1
      ? CoBasicCfg.fromJson({ coId: 1, coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Dor, maxBoardCount: 1, boardCostPercentage: 50, coCategoryId: 1, powerEnergyList: [], zoneExpansionEnergyList: [], coEnergyRequirementParams: [0, 0], passiveSkillIds: [], powerSkillIds: [], superPowerSkillIds: [], aiBoardUnitTypeAndScore: [] })
      : null,
    getCoSkillCfg: id => skills.get(id) ?? null,
    checkIsUnitTypeInCategory: matches,
    checkIsTileTypeInCategory: matches,
    checkIsWeatherTypeInCategory: matches,
  }

  const player = new internal.Players_Player.Player()
  player.init(makeBaseSerialPlayer(SerialPlayer, 1), gcData, false)
  const war = makeFakeWar(gcData)
  war.getPlayer = () => player
  player.startRunning(war)
  player.getCoCurrentSkills = () => activeSkills
  player.getCoZoneRadius = () => 1
  player.getCoGridIndexListOnMap = () => [new GridIndex(0, 0)]

  const destination = new GridIndex(0, 0)
  const unit = Object.assign(Object.create(internal.Units_Unit.Unit.prototype), {
    getWar: () => war,
    getPlayer: () => player,
    getPlayerIndex: () => 1,
    getLoaderUnitId: () => null,
    getIsCoOnboard: () => false,
    getGcData: () => gcData,
    getUnitTypeId: () => 1,
    getProductionCfgCost: () => 1000,
  })

  // Base 50% -> cost 500
  assert.equal(player.getCoBoardCostPercentage(), 50)
  assert.equal(unit.getCoBoardingCost(destination), 500)

  // Positive offset: 50 + 30 = 80% -> cost 800, blocked if fund = 700, allowed if fund = 800
  player.setCoBoardCostPercentageOffset(30)
  assert.equal(player.getCoBoardCostPercentage(), 80)
  assert.equal(unit.getCoBoardingCost(destination), 800)
  player.setFund(700, false)
  assert.equal(unit.checkCanCoBoardAfterMovePath([destination]), false)
  player.setFund(800, false)
  assert.equal(unit.checkCanCoBoardAfterMovePath([destination]), true)

  // Offset reducing cost to 0%: 50 + (-50) = 0% -> cost 0
  player.setCoBoardCostPercentageOffset(-50)
  assert.equal(player.getCoBoardCostPercentage(), 0)
  assert.equal(unit.getCoBoardingCost(destination), 0)
  player.setFund(0, false)
  assert.equal(unit.checkCanCoBoardAfterMovePath([destination]), true)

  // Negative percentage and negative cost allowed: 50 + (-100) = -50% -> cost -500
  player.setCoBoardCostPercentageOffset(-100)
  assert.equal(player.getCoBoardCostPercentage(), -50)
  assert.equal(unit.getCoBoardingCost(destination), -500)
  player.setFund(0, false)
  assert.equal(unit.checkCanCoBoardAfterMovePath([destination]), true)
  player.setFund(-300, false)
  assert.equal(unit.checkCanCoBoardAfterMovePath([destination]), true)
  player.setFund(-600, false)
  assert.equal(unit.checkCanCoBoardAfterMovePath([destination]), false)

  // Multiplicative stacking with CO skills: -50% * 150% = -75% -> cost -750
  activeSkills = [1]
  assert.equal(unit.getCoBoardingCost(destination), -750)

  // 0% skill multiplier still yields 0 even with positive or negative offset
  skills.get(1).getPersistent().getSelfUnitCommonAttributes().getCoBoardingCosts().setMultiplierPct(0)
  assert.equal(unit.getCoBoardingCost(destination), 0)
  player.setCoBoardCostPercentageOffset(50)
  assert.equal(unit.getCoBoardingCost(destination), 0)

  // Fund clamping when negative boarding cost adds funds near MaxFund
  activeSkills = []
  player.setCoBoardCostPercentageOffset(-100)
  const maxFund = internal.Players_Constants.Fund.MaxFund
  assert.equal(internal.Players_Utils_Common.getValidFund(maxFund - unit.getCoBoardingCost(destination)), maxFund)
})
