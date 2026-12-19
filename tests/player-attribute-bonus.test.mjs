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

  const dispatchedEvents = []
  const internal = {
    Users_Model: { getSelfUserId: () => 42 },
    Notifications_Dispatcher: { dispatch(type, data) { dispatchedEvents.push({ type, data }) } },
    Helpers_Collection: {
      checkIsSameList: (a, b) => a.length === b.length && a.every((v, i) => v === b[i]),
      checkIsSameSet: (a, b) => a.size === b.size && [...a].every(v => b.has(v)),
      pickRandomElement: arr => arr[0],
    },
    GridMarks_Utils: {},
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
    CoSkills_Utils_Common: 'coSkills/utils/Common',
    Geometries_Constants: 'geometries/Constants',
    Players_Constants: 'players/Constants',
    Players_Utils_Common: 'players/utils/Common',
    AuxiliaryTypes_GridIndex: 'auxiliaryTypes/GridIndex',
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_Conditions: 'coSkills/utils/persistent/selfUnitCommonAttributes/Conditions',
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_AbleToDoCounterAttacks: 'coSkills/utils/persistent/selfUnitCommonAttributes/AbleToDoCounterAttacks',
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_CoBoardingPermissions: 'coSkills/utils/persistent/selfUnitCommonAttributes/CoBoardingPermissions',
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_CoBoardingCosts: 'coSkills/utils/persistent/selfUnitCommonAttributes/CoBoardingCosts',
    CoSkills_Utils_Persistent_SelfUnitPermanentAttributes_Conditions: 'coSkills/utils/persistent/selfUnitPermanentAttributes/Conditions',
    CoSkills_Utils_Persistent_SelfUnitPermanentAttributes_Cost: 'coSkills/utils/persistent/selfUnitPermanentAttributes/Cost',
    Players_Player: 'players/Player',
    Units_Unit: 'units/Unit',
  })) {
    internal[name] = loadSource(filename)
  }

  return { ...proto, internal, dispatchedEvents, GridIndex: internal.AuxiliaryTypes_GridIndex.GridIndex }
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

function makeGcData(CoBasicCfg, coMap, skillMap = new Map()) {
  return {
    getCoBasicCfg: id => coMap.get(id) ?? null,
    getCoSkillCfg: id => skillMap.get(id) ?? null,
    checkIsUnitTypeInCategory: (unitTypeId, categoryId) => categoryId === 1 || unitTypeId === categoryId,
    checkIsTileTypeInCategory: (tileTypeId, categoryId) => categoryId === 1 || tileTypeId === categoryId,
    checkIsWeatherTypeInCategory: (weatherTypeId, categoryId) => categoryId === 1 || weatherTypeId === categoryId,
  }
}

function makeFakeWar(gcData, { hasFog = true, teamIndex = 1, watcherTeams = new Set([1]), allCoUnits = [], view = null, opaCoZoneRadiusModifier = () => 0 } = {}) {
  return {
    getGcData: () => gcData,
    getView: () => view,
    getShouldSerializeFullInfoForFreeModeGames: () => false,
    getFogMap: () => ({ checkHasFogCurrently: () => hasFog }),
    getPlayerManager: () => ({ getWatcherTeamIndexesForSelf: () => watcherTeams }),
    getCommonSettingManager: () => ({
      getPlayerRule: () => ({
        getTeamIndex: () => teamIndex,
        getCanCoBoard: () => true,
        getCanActivateCoSkill: () => true,
      }),
    }),
    getTileMap: () => ({
      getTile: () => ({ getPlayerIndex: () => 1, getTileTypeId: () => 1, getTemplateCfg: () => null, getCustomBuildingData: () => null }),
      getMapSize: () => ({ getGridsCount: () => 100 }),
    }),
    getWeatherManager: () => ({ getCurrentWeatherType: () => 1 }),
    getWarEventManager: () => ({
      getOpaCoZoneRadiusModifier: opaCoZoneRadiusModifier,
      checkOpaCanActivateCoSkill: () => null,
    }),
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
    [1, CoBasicCfg.fromJson({ coId: 1, coEnergyTypeId: 1, maxBoardCount: 1, coCategoryId: 1, zoneExpansionEnergyList: [], coEnergyRequirementParams: [0, 0], passiveSkillIds: [], powerSkillIds: [], superPowerSkillIds: [], aiBoardUnitTypeAndScore: [] })],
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
    [emptyCoId, CoBasicCfg.fromJson({ coId: emptyCoId, coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Dor, maxBoardCount: 0, boardCostPercentage: 100, coCategoryId: 0, zoneExpansionEnergyList: [], coEnergyRequirementParams: [0, 0], passiveSkillIds: [], powerSkillIds: [], superPowerSkillIds: [], aiBoardUnitTypeAndScore: [] })],
    [dorCoId, CoBasicCfg.fromJson({ coId: dorCoId, coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Dor, maxBoardCount: 1, boardCostPercentage: 100, coCategoryId: 1, zoneExpansionEnergyList: [], coEnergyRequirementParams: [0, 0], passiveSkillIds: [], powerSkillIds: [], superPowerSkillIds: [], aiBoardUnitTypeAndScore: [] })],
    [trilogyCoId, CoBasicCfg.fromJson({ coId: trilogyCoId, coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Trilogy, maxBoardCount: 0, boardCostPercentage: 100, coCategoryId: 2, zoneExpansionEnergyList: [], coEnergyRequirementParams: [0, 0], passiveSkillIds: [], powerSkillIds: [], superPowerSkillIds: [], aiBoardUnitTypeAndScore: [] })],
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

test('SerialPlayer protobuf and JSON round-trip preserve playerAttributeBonus.coZoneRadiusOffset', async () => {
  const { SerialPlayer } = await runtime

  for (const offset of [-1000, -3, 2, 1000]) {
    const encoded = makeBaseSerialPlayer(SerialPlayer, 1, { coZoneRadiusOffset: offset }).encode()
    const decoded = SerialPlayer.decode(encoded)
    const bonus = decoded.getPlayerAttributeBonus()
    assert.equal(bonus?.checkHasCoZoneRadiusOffset(), true)
    assert.equal(bonus?.getCoZoneRadiusOffset(), offset)

    const jsonRoundTrip = SerialPlayer.fromJson(decoded.toJson())
    const jsonBonus = jsonRoundTrip.getPlayerAttributeBonus()
    assert.equal(jsonBonus?.checkHasCoZoneRadiusOffset(), true)
    assert.equal(jsonBonus?.getCoZoneRadiusOffset(), offset)
  }

  const zeroDecoded = SerialPlayer.decode(makeBaseSerialPlayer(SerialPlayer, 1, { coZoneRadiusOffset: 0 }).encode())
  assert.equal(zeroDecoded.getPlayerAttributeBonus()?.checkHasCoZoneRadiusOffset() ?? false, false)
  assert.equal(zeroDecoded.getPlayerAttributeBonus()?.getCoZoneRadiusOffset() ?? 0, 0)

  const absentDecoded = SerialPlayer.decode(makeBaseSerialPlayer(SerialPlayer, 1).encode())
  assert.equal(absentDecoded.getPlayerAttributeBonus(), undefined)

  const combinedEncoded = makeBaseSerialPlayer(SerialPlayer, 1, {
    coMaxBoardCountOffset: 2,
    coBoardCostPercentageOffset: -50,
    copOverridingBaseEnergy: 0,
    scopOverridingBaseEnergy: 40000,
    coZoneRadiusOffset: -3,
  }).encode()
  const combinedDecoded = SerialPlayer.decode(combinedEncoded)
  const combinedBonus = combinedDecoded.getPlayerAttributeBonus()
  assert.equal(combinedBonus?.getCoMaxBoardCountOffset(), 2)
  assert.equal(combinedBonus?.getCoBoardCostPercentageOffset(), -50)
  assert.equal(combinedBonus?.getCopOverridingBaseEnergy(), 0)
  assert.equal(combinedBonus?.getScopOverridingBaseEnergy(), 40000)
  assert.equal(combinedBonus?.getCoZoneRadiusOffset(), -3)

  const combinedJson = SerialPlayer.fromJson(combinedDecoded.toJson()).getPlayerAttributeBonus()
  assert.equal(combinedJson?.getCoMaxBoardCountOffset(), 2)
  assert.equal(combinedJson?.getCoBoardCostPercentageOffset(), -50)
  assert.equal(combinedJson?.getCopOverridingBaseEnergy(), 0)
  assert.equal(combinedJson?.getScopOverridingBaseEnergy(), 40000)
  assert.equal(combinedJson?.getCoZoneRadiusOffset(), -3)
})

test('Player validates coZoneRadiusOffset in [-1000, 1000], clamps safely, and serializes across fog/SFW/MFR', async () => {
  const { SerialPlayer, CoBasicCfg, internal } = await runtime
  const gcData = makeGcData(CoBasicCfg, new Map([
    [1, CoBasicCfg.fromJson({ coId: 1, coEnergyTypeId: 1, maxBoardCount: 1, coCategoryId: 1, zoneRadius: 2, zoneExpansionEnergyList: [], coEnergyRequirementParams: [0, 0], passiveSkillIds: [], powerSkillIds: [], superPowerSkillIds: [], aiBoardUnitTypeAndScore: [] })],
  ]))

  const player = new internal.Players_Player.Player()
  player.init(makeBaseSerialPlayer(SerialPlayer, 1, { coZoneRadiusOffset: 3 }), gcData, false)
  player.startRunning(makeFakeWar(gcData, { hasFog: true, teamIndex: 1, watcherTeams: new Set([1]) }))
  assert.equal(player.getCoZoneRadiusOffset(), 3)

  // Boundary values
  player.setCoZoneRadiusOffset(-1000)
  assert.equal(player.getCoZoneRadiusOffset(), -1000)
  player.setCoZoneRadiusOffset(1000)
  assert.equal(player.getCoZoneRadiusOffset(), 1000)

  // Reject out-of-range and non-integer
  for (const bad of [-1001, 1001, 1.5, NaN]) {
    assert.throws(
      () => player.setCoZoneRadiusOffset(bad),
      err => err.errorCode === internal.Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_16,
    )
    assert.throws(
      () => player.init(makeBaseSerialPlayer(SerialPlayer, 1, { coZoneRadiusOffset: bad }), gcData, false),
      err => err.errorCode === internal.Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_16,
    )
  }

  // Clamping and delta addition
  player.setAndValidateCoZoneRadiusOffset(1500.9)
  assert.equal(player.getCoZoneRadiusOffset(), 1000)
  player.addCoZoneRadiusOffset(50)
  assert.equal(player.getCoZoneRadiusOffset(), 1000)
  player.setAndValidateCoZoneRadiusOffset(-1500.2)
  assert.equal(player.getCoZoneRadiusOffset(), -1000)
  player.addCoZoneRadiusOffset(-5)
  assert.equal(player.getCoZoneRadiusOffset(), -1000)
  player.setCoZoneRadiusOffset(2)
  player.addCoZoneRadiusOffset(-5)
  assert.equal(player.getCoZoneRadiusOffset(), -3)

  // Serialization preserves non-zero offset (including under fog for enemy team)
  for (const serial of [
    player.serialize(),
    player.serializeForTeamIndexes(new Set([2])),
    player.serializeForCreateSfw(),
    player.serializeForCreateMfr(),
  ]) {
    const bonus = serial.getPlayerAttributeBonus()
    assert.equal(bonus?.checkHasCoZoneRadiusOffset(), true)
    assert.equal(bonus?.getCoZoneRadiusOffset(), -3)
  }

  // Zero offset omits playerAttributeBonus
  player.setCoZoneRadiusOffset(0)
  for (const serial of [
    player.serialize(),
    player.serializeForTeamIndexes(new Set([1])),
    player.serializeForCreateSfw(),
    player.serializeForCreateMfr(),
  ]) {
    assert.equal(serial.getPlayerAttributeBonus(), null)
  }
})

test('getCoZoneRadius and checkIsInCoZone combine zoneRadius, energy expansion, coZoneRadiusOffset, and OPA modifier', async () => {
  const { SerialPlayer, CoBasicCfg, GridIndex, internal } = await runtime
  const gcData = makeGcData(CoBasicCfg, new Map([
    [1, CoBasicCfg.fromJson({
      coId: 1,
      coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Dor,
      maxBoardCount: 1,
      coCategoryId: 1,
      zoneRadius: 1,
      zoneExpansionEnergyList: [30, 80],
      coEnergyRequirementParams: [0, 0],
      passiveSkillIds: [],
      powerSkillIds: [],
      superPowerSkillIds: [],
      aiBoardUnitTypeAndScore: [],
    })],
  ]))

  let opaModifier = 0
  const war = makeFakeWar(gcData, { opaCoZoneRadiusModifier: () => opaModifier })
  const player = new internal.Players_Player.Player()
  player.init(makeBaseSerialPlayer(SerialPlayer, 1), gcData, false)
  player.startRunning(war)

  const coLocations = [new GridIndex(2, 2)]
  assert.equal(player.getCoZoneRadius(), 1)
  assert.equal(player.checkIsInCoZone(new GridIndex(2, 3), coLocations), true)
  assert.equal(player.checkIsInCoZone(new GridIndex(2, 4), coLocations), false)

  // Energy expansion (+1 at energy 30) + positive offset (+2) -> radius 4
  player._setCoCurrentEnergy(30, false)
  player.setCoZoneRadiusOffset(2)
  assert.equal(player.getCoZoneRadius(), 4)
  assert.equal(player.checkIsInCoZone(new GridIndex(2, 6), coLocations), true)
  assert.equal(player.checkIsInCoZone(new GridIndex(2, 7), coLocations), false)

  // Additive combination before clamping: base 1 + expansion 1 + offset -3 + opa +2 === 1
  player.setCoZoneRadiusOffset(-3)
  opaModifier = 2
  assert.equal(player.getCoZoneRadius(), 1)
  assert.equal(player.checkIsInCoZone(new GridIndex(2, 3), coLocations), true)
  assert.equal(player.checkIsInCoZone(new GridIndex(2, 4), coLocations), false)

  // Fractional OPA modifier floors combined sum: 1 + 1 + 1 + 0.9 = 3.9 -> 3; 1 + 1 - 1 - 0.1 = 0.9 -> 0
  player.setCoZoneRadiusOffset(1)
  opaModifier = 0.9
  assert.equal(player.getCoZoneRadius(), 3)
  player.setCoZoneRadiusOffset(-1)
  opaModifier = -0.1
  assert.equal(player.getCoZoneRadius(), 0)
  assert.equal(player.checkIsInCoZone(new GridIndex(2, 2), coLocations), true)
  assert.equal(player.checkIsInCoZone(new GridIndex(2, 3), coLocations), false)

  // Negative combined sum clamps to 0
  player.setCoZoneRadiusOffset(-10)
  opaModifier = -5
  assert.equal(player.getCoZoneRadius(), 0)
  assert.equal(player.checkIsInCoZone(new GridIndex(2, 2), coLocations), true)
  assert.equal(player.checkIsInCoZone(new GridIndex(2, 3), coLocations), false)
})

test('Player validates coBoardCostPercentageOffset in [-1000, 1000], clamps safely, and serializes across fog/SFW/MFR', async () => {
  const { SerialPlayer, CoBasicCfg, internal } = await runtime
  const gcData = makeGcData(CoBasicCfg, new Map([
    [1, CoBasicCfg.fromJson({ coId: 1, coEnergyTypeId: 1, maxBoardCount: 1, boardCostPercentage: 50, coCategoryId: 1, zoneExpansionEnergyList: [], coEnergyRequirementParams: [0, 0], passiveSkillIds: [], powerSkillIds: [], superPowerSkillIds: [], aiBoardUnitTypeAndScore: [] })],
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
      ? CoBasicCfg.fromJson({ coId: 1, coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Dor, maxBoardCount: 1, boardCostPercentage: 50, coCategoryId: 1, zoneExpansionEnergyList: [], coEnergyRequirementParams: [0, 0], passiveSkillIds: [], powerSkillIds: [], superPowerSkillIds: [], aiBoardUnitTypeAndScore: [] })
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
  player.setAndValidateFund(700, false)
  assert.equal(unit.checkCanCoBoardAfterMovePath([destination]), false)
  player.setAndValidateFund(800, false)
  assert.equal(unit.checkCanCoBoardAfterMovePath([destination]), true)

  // Offset reducing cost to 0%: 50 + (-50) = 0% -> cost 0
  player.setCoBoardCostPercentageOffset(-50)
  assert.equal(player.getCoBoardCostPercentage(), 0)
  assert.equal(unit.getCoBoardingCost(destination), 0)
  player.setAndValidateFund(0, false)
  assert.equal(unit.checkCanCoBoardAfterMovePath([destination]), true)

  // Negative percentage and negative cost allowed: 50 + (-100) = -50% -> cost -500
  player.setCoBoardCostPercentageOffset(-100)
  assert.equal(player.getCoBoardCostPercentage(), -50)
  assert.equal(unit.getCoBoardingCost(destination), -500)
  player.setAndValidateFund(0, false)
  assert.equal(unit.checkCanCoBoardAfterMovePath([destination]), true)
  player.setAndValidateFund(-300, false)
  assert.equal(unit.checkCanCoBoardAfterMovePath([destination]), true)
  player.setAndValidateFund(-600, false)
  assert.equal(unit.checkCanCoBoardAfterMovePath([destination]), false)

  // Multiplicative stacking with CO skills: -50% * 150% = -75% -> cost -750
  activeSkills = [1]
  assert.equal(unit.getCoBoardingCost(destination), -750)

  // 0% skill multiplier still yields 0 even with positive or negative offset
  skills.get(1).getPersistent().getSelfUnitCommonAttributes().getCoBoardingCosts().setMultiplierPct(0)
  assert.ok(unit.getCoBoardingCost(destination) === 0)
  player.setCoBoardCostPercentageOffset(50)
  assert.equal(unit.getCoBoardingCost(destination), 0)

  // Fund clamping when negative boarding cost adds funds near MaxFund
  activeSkills = []
  player.setCoBoardCostPercentageOffset(-100)
  const maxFund = internal.Players_Constants.Fund.MaxFund
  assert.equal(internal.Players_Utils_Common.getValidFund(maxFund - unit.getCoBoardingCost(destination)), maxFund)
})

test('SerialPlayer protobuf and JSON round-trip preserve copOverridingBaseEnergy and scopOverridingBaseEnergy including 0 and -1', async () => {
  const { SerialPlayer } = await runtime

  for (const val of [-1, 0, 1, 50000, 1000000]) {
    const encoded = makeBaseSerialPlayer(SerialPlayer, 1, {
      copOverridingBaseEnergy: val,
      scopOverridingBaseEnergy: val,
    }).encode()
    const decoded = SerialPlayer.decode(encoded)
    const bonus = decoded.getPlayerAttributeBonus()
    assert.equal(bonus?.checkHasCopOverridingBaseEnergy(), true)
    assert.equal(bonus?.getCopOverridingBaseEnergy(), val)
    assert.equal(bonus?.checkHasScopOverridingBaseEnergy(), true)
    assert.equal(bonus?.getScopOverridingBaseEnergy(), val)

    const jsonRoundTrip = SerialPlayer.fromJson(decoded.toJson())
    const jsonBonus = jsonRoundTrip.getPlayerAttributeBonus()
    assert.equal(jsonBonus?.checkHasCopOverridingBaseEnergy(), true)
    assert.equal(jsonBonus?.getCopOverridingBaseEnergy(), val)
    assert.equal(jsonBonus?.checkHasScopOverridingBaseEnergy(), true)
    assert.equal(jsonBonus?.getScopOverridingBaseEnergy(), val)
  }

  // Absent overrides stay absent even when another field is present
  const onlyCopEncoded = makeBaseSerialPlayer(SerialPlayer, 1, {
    coMaxBoardCountOffset: 1,
    copOverridingBaseEnergy: 0,
  }).encode()
  const onlyCopDecoded = SerialPlayer.decode(onlyCopEncoded)
  assert.equal(onlyCopDecoded.getPlayerAttributeBonus()?.getCoMaxBoardCountOffset(), 1)
  assert.equal(onlyCopDecoded.getPlayerAttributeBonus()?.checkHasCopOverridingBaseEnergy(), true)
  assert.equal(onlyCopDecoded.getPlayerAttributeBonus()?.getCopOverridingBaseEnergy(), 0)
  assert.equal(onlyCopDecoded.getPlayerAttributeBonus()?.checkHasScopOverridingBaseEnergy(), false)
  assert.equal(onlyCopDecoded.getPlayerAttributeBonus()?.getScopOverridingBaseEnergy(), undefined)
})

test('Player validates cop/scopOverridingBaseEnergy in [-1, 1000000] + null, clamps safely, dispatches BwCoEnergyChanged, and serializes across fog/SFW/MFR', async () => {
  const { SerialPlayer, CoBasicCfg, internal, dispatchedEvents } = await runtime
  const gcData = makeGcData(CoBasicCfg, new Map([
    [1, CoBasicCfg.fromJson({ coId: 1, coEnergyTypeId: 2, maxBoardCount: 0, coCategoryId: 1, zoneExpansionEnergyList: [], coEnergyRequirementParams: [0, 0], passiveSkillIds: [], powerSkillIds: [1], superPowerSkillIds: [2], powerEnergy: 30000, superPowerEnergy: 60000, aiBoardUnitTypeAndScore: [] })],
  ]))

  const player = new internal.Players_Player.Player()
  player.init(makeBaseSerialPlayer(SerialPlayer, 1, { copOverridingBaseEnergy: 0, scopOverridingBaseEnergy: -1 }), gcData, false)
  player.startRunning(makeFakeWar(gcData, { hasFog: true, teamIndex: 1, watcherTeams: new Set([1]), view: {} }))
  assert.equal(player.getCopOverridingBaseEnergy(), 0)
  assert.equal(player.getScopOverridingBaseEnergy(), -1)

  // Boundary values & null
  player.setCopOverridingBaseEnergy(-1, false)
  assert.equal(player.getCopOverridingBaseEnergy(), -1)
  player.setCopOverridingBaseEnergy(1000000, false)
  assert.equal(player.getCopOverridingBaseEnergy(), 1000000)
  player.setCopOverridingBaseEnergy(null, false)
  assert.equal(player.getCopOverridingBaseEnergy(), null)

  player.setScopOverridingBaseEnergy(-1, false)
  assert.equal(player.getScopOverridingBaseEnergy(), -1)
  player.setScopOverridingBaseEnergy(1000000, false)
  assert.equal(player.getScopOverridingBaseEnergy(), 1000000)
  player.setScopOverridingBaseEnergy(null, false)
  assert.equal(player.getScopOverridingBaseEnergy(), null)

  // Reject out-of-range and non-integer
  for (const bad of [-2, -100, 1000001, 1.5, NaN]) {
    assert.throws(
      () => player.setCopOverridingBaseEnergy(bad, false),
      err => err.errorCode === internal.Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_14,
    )
    assert.throws(
      () => player.init(makeBaseSerialPlayer(SerialPlayer, 1, { copOverridingBaseEnergy: bad }), gcData, false),
      err => err.errorCode === internal.Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_14,
    )
    assert.throws(
      () => player.setScopOverridingBaseEnergy(bad, false),
      err => err.errorCode === internal.Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_15,
    )
    assert.throws(
      () => player.init(makeBaseSerialPlayer(SerialPlayer, 1, { scopOverridingBaseEnergy: bad }), gcData, false),
      err => err.errorCode === internal.Utils_ClientErrorCode.ClientErrorCode.BwPlayer_Init_15,
    )
  }

  // Clamping via setAndValidate
  player.setAndValidateCopOverridingBaseEnergy(-5.2, false)
  assert.equal(player.getCopOverridingBaseEnergy(), -1)
  player.setAndValidateCopOverridingBaseEnergy(1500000.9, false)
  assert.equal(player.getCopOverridingBaseEnergy(), 1000000)
  player.setAndValidateCopOverridingBaseEnergy(null, false)
  assert.equal(player.getCopOverridingBaseEnergy(), null)

  player.setAndValidateScopOverridingBaseEnergy(-5.2, false)
  assert.equal(player.getScopOverridingBaseEnergy(), -1)
  player.setAndValidateScopOverridingBaseEnergy(1500000.9, false)
  assert.equal(player.getScopOverridingBaseEnergy(), 1000000)
  player.setAndValidateScopOverridingBaseEnergy(null, false)
  assert.equal(player.getScopOverridingBaseEnergy(), null)

  // Notification dispatch
  dispatchedEvents.length = 0
  player.setCopOverridingBaseEnergy(123, false)
  assert.equal(dispatchedEvents.length, 0)
  player.setCopOverridingBaseEnergy(123, true) // unchanged -> no dispatch
  assert.equal(dispatchedEvents.length, 0)
  player.setCopOverridingBaseEnergy(456, true)
  assert.equal(dispatchedEvents.filter(e => e.type === 'BwCoEnergyChanged').length, 1)
  player.setScopOverridingBaseEnergy(0, true)
  assert.equal(dispatchedEvents.filter(e => e.type === 'BwCoEnergyChanged').length, 2)

  // Serialization preserves explicit 0 and -1 across all 4 serialization modes (including fog)
  player.setCopOverridingBaseEnergy(0, false)
  player.setScopOverridingBaseEnergy(-1, false)
  for (const serial of [
    player.serialize(),
    player.serializeForTeamIndexes(new Set([2])),
    player.serializeForCreateSfw(),
    player.serializeForCreateMfr(),
  ]) {
    const bonus = serial.getPlayerAttributeBonus()
    assert.equal(bonus?.checkHasCopOverridingBaseEnergy(), true)
    assert.equal(bonus?.getCopOverridingBaseEnergy(), 0)
    assert.equal(bonus?.checkHasScopOverridingBaseEnergy(), true)
    assert.equal(bonus?.getScopOverridingBaseEnergy(), -1)
  }

  // Null overrides omit playerAttributeBonus when offsets are 0
  player.setCopOverridingBaseEnergy(null, false)
  player.setScopOverridingBaseEnergy(null, false)
  for (const serial of [
    player.serialize(),
    player.serializeForTeamIndexes(new Set([1])),
    player.serializeForCreateSfw(),
    player.serializeForCreateMfr(),
  ]) {
    assert.equal(serial.getPlayerAttributeBonus(), null)
  }
})

test('copOverridingBaseEnergy and scopOverridingBaseEnergy override CoBasicCfg energy, scaling, max energy, and skill checks across Trilogy and DoR', async () => {
  const { SerialPlayer, CoBasicCfg, GridIndex, internal } = await runtime
  const { SkillTypeId } = internal.CoSkills_Constants
  const { EnergyTypeId } = internal.Cos_Constants

  const trilogyCoId = 1
  const dorCoId = 2
  const noSkillCoId = 3
  const gcData = makeGcData(CoBasicCfg, new Map([
    [trilogyCoId, CoBasicCfg.fromJson({
      coId: trilogyCoId,
      coEnergyTypeId: EnergyTypeId.Trilogy,
      maxBoardCount: 0,
      coCategoryId: 1,
      zoneExpansionEnergyList: [],
      coEnergyRequirementParams: [20, 2],
      passiveSkillIds: [],
      powerSkillIds: [101],
      superPowerSkillIds: [201],
      powerEnergy: 30000,
      superPowerEnergy: 60000,
      aiBoardUnitTypeAndScore: [],
    })],
    [dorCoId, CoBasicCfg.fromJson({
      coId: dorCoId,
      coEnergyTypeId: EnergyTypeId.Dor,
      maxBoardCount: 1,
      coCategoryId: 2,
      zoneExpansionEnergyList: [30, 80],
      coEnergyRequirementParams: [0, 0],
      passiveSkillIds: [],
      powerSkillIds: [102],
      superPowerSkillIds: [202],
      powerEnergy: 40,
      superPowerEnergy: 100,
      aiBoardUnitTypeAndScore: [],
    })],
    [noSkillCoId, CoBasicCfg.fromJson({
      coId: noSkillCoId,
      coEnergyTypeId: EnergyTypeId.Trilogy,
      maxBoardCount: 0,
      coCategoryId: 3,
      zoneExpansionEnergyList: [],
      coEnergyRequirementParams: [0, 0],
      passiveSkillIds: [],
      powerSkillIds: [],
      superPowerSkillIds: [],
      aiBoardUnitTypeAndScore: [],
    })],
  ]))

  const war = makeFakeWar(gcData)
  const player = new internal.Players_Player.Player()
  war.getPlayer = () => player

  // 1. Trilogy CO with coPowerActivatedCount = 1 (multiplier = 1.2x)
  player.init(makeBaseSerialPlayer(SerialPlayer, trilogyCoId), gcData, false)
  player.startRunning(war)
  player._setCoPowerActivatedCount(1)
  assert.equal(player.getCoPowerEnergy(), 36000)
  assert.equal(player.getCoSuperPowerEnergy(), 72000)
  assert.equal(player.getCoMaxEnergy(), 72000)

  // Override COP to 10000, SCOP stays from config -> 12000 / 72000
  player.setCopOverridingBaseEnergy(10000, false)
  assert.equal(player.getCoPowerEnergy(), 12000)
  assert.equal(player.getCoSuperPowerEnergy(), 72000)
  assert.equal(player.getCoMaxEnergy(), 72000)

  // Override SCOP higher than config (90000 -> 108000): getCoMaxEnergy and addAndValidateCoCurrentEnergy reflect raised max
  player.setScopOverridingBaseEnergy(90000, false)
  assert.equal(player.getCoSuperPowerEnergy(), 108000)
  assert.equal(player.getCoMaxEnergy(), 108000)
  player.addAndValidateCoCurrentEnergy(200000, false)
  assert.equal(player.getCoCurrentEnergy(), 108000)

  // updateOnUseCoSkill deducts overridden revised energy (12000)
  player.updateOnUseCoSkill(SkillTypeId.Power, false)
  assert.equal(player.getCoCurrentEnergy(), 96000)
  player.setCoUsingSkillType(SkillTypeId.Passive, false)

  // Override COP to 0 -> usable even at 0 current energy
  player._setCoCurrentEnergy(0, false)
  player.setCopOverridingBaseEnergy(0, false)
  assert.equal(player.getCoPowerEnergy(), 0)
  assert.equal(player.checkCanUseCoSkill(SkillTypeId.Power), true)

  // Override SCOP to -1 -> SCOP disabled (null, unusable) and max energy falls back to COP (0), NOT config 60000
  player.setScopOverridingBaseEnergy(-1, false)
  assert.equal(player.getCoSuperPowerEnergy(), null)
  assert.equal(player.getCoMaxEnergy(), 0)
  assert.equal(player.checkCanUseCoSkill(SkillTypeId.SuperPower), false)

  // Override COP to -1 as well -> both disabled, max energy 0
  player.setCopOverridingBaseEnergy(-1, false)
  assert.equal(player.getCoPowerEnergy(), null)
  assert.equal(player.getCoMaxEnergy(), 0)
  assert.equal(player.checkCanUseCoSkill(SkillTypeId.Power), false)

  // 2. DoR CO with zoneExpansionEnergyList [30, 80] and Unit.checkCanUseCoSkill
  player.init(makeBaseSerialPlayer(SerialPlayer, dorCoId), gcData, false)
  player.startRunning(war)
  const unit = Object.assign(Object.create(internal.Units_Unit.Unit.prototype), {
    getWar: () => war,
    getPlayer: () => player,
    getPlayerIndex: () => 1,
    getIsCoOnboard: () => true,
  })
  assert.equal(player.getCoMaxEnergy(), 100)
  player.setScopOverridingBaseEnergy(-1, false) // SCOP disabled -> max is max(80, 40, 0) = 80
  assert.equal(player.getCoSuperPowerEnergy(), null)
  assert.equal(player.getCoMaxEnergy(), 80)
  assert.equal(unit.checkCanUseCoSkill(SkillTypeId.SuperPower), false)

  player.setCopOverridingBaseEnergy(20, false)
  player._setCoCurrentEnergy(20, false)
  assert.equal(player.getCoPowerEnergy(), 20)
  assert.equal(unit.checkCanUseCoSkill(SkillTypeId.Power), true)
  player.setCopOverridingBaseEnergy(25, false)
  assert.equal(unit.checkCanUseCoSkill(SkillTypeId.Power), false)

  // 3. CO with no skill IDs cannot use skill even if overriding base energy >= 0
  player.init(makeBaseSerialPlayer(SerialPlayer, noSkillCoId, { copOverridingBaseEnergy: 0, scopOverridingBaseEnergy: 0 }), gcData, false)
  player.startRunning(war)
  assert.equal(player.getCoPowerEnergy(), 0)
  assert.equal(player.getCoSuperPowerEnergy(), 0)
  assert.equal(player.checkCanUseCoSkill(SkillTypeId.Power), false)
  assert.equal(player.checkCanUseCoSkill(SkillTypeId.SuperPower), false)
  assert.equal(unit.checkCanUseCoSkill(SkillTypeId.Power), false)
  assert.equal(unit.checkCanUseCoSkill(SkillTypeId.SuperPower), false)
})

test('SerialPlayer protobuf and JSON round-trip preserve additional skill ID lists (including duplicates)', async () => {
  const { SerialPlayer } = await runtime
  const bonus = {
    additionalPassiveSkillIdList: [10, 10, 20],
    additionalCopSkillIdList: [30],
    additionalScopSkillIdList: [40, 50, 40],
  }
  const encoded = makeBaseSerialPlayer(SerialPlayer, 1, bonus).encode()
  const decoded = SerialPlayer.decode(encoded)
  assert.deepEqual(Array.from(decoded.getPlayerAttributeBonus()?.getAdditionalPassiveSkillIdList()), [10, 10, 20])
  assert.deepEqual(Array.from(decoded.getPlayerAttributeBonus()?.getAdditionalCopSkillIdList()), [30])
  assert.deepEqual(Array.from(decoded.getPlayerAttributeBonus()?.getAdditionalScopSkillIdList()), [40, 50, 40])

  const jsonRoundTrip = SerialPlayer.fromJson(decoded.toJson())
  assert.deepEqual(Array.from(jsonRoundTrip.getPlayerAttributeBonus()?.getAdditionalPassiveSkillIdList()), [10, 10, 20])
  assert.deepEqual(Array.from(jsonRoundTrip.getPlayerAttributeBonus()?.getAdditionalCopSkillIdList()), [30])
  assert.deepEqual(Array.from(jsonRoundTrip.getPlayerAttributeBonus()?.getAdditionalScopSkillIdList()), [40, 50, 40])
})

test('Player validates, copies, serializes, and dispatches notifications for additional skill ID lists', async () => {
  const { SerialPlayer, CoBasicCfg, CoSkillCfg, dispatchedEvents, internal } = await runtime
  const { ClientErrorCode } = internal.Utils_ClientErrorCode
  const maxCount = internal.Players_Constants.AdditionalCoSkillIdList.MaxCount

  const skillMap = new Map([
    [10, CoSkillCfg.fromJson({ skillId: 10 })],
    [20, CoSkillCfg.fromJson({ skillId: 20 })],
    [30, CoSkillCfg.fromJson({ skillId: 30 })],
  ])
  const gcData = makeGcData(CoBasicCfg, new Map([
    [1, CoBasicCfg.fromJson({
      coId: 1,
      coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Trilogy,
      maxBoardCount: 0,
      coCategoryId: 1,
      zoneExpansionEnergyList: [],
      coEnergyRequirementParams: [0, 0],
      passiveSkillIds: [],
      powerSkillIds: [],
      superPowerSkillIds: [],
      aiBoardUnitTypeAndScore: [],
    })],
  ]), skillMap)

  const player = new internal.Players_Player.Player()
  const war = makeFakeWar(gcData, { hasFog: true, teamIndex: 1, watcherTeams: new Set([1]), view: {} })
  player.init(makeBaseSerialPlayer(SerialPlayer, 1, {
    additionalPassiveSkillIdList: [10, 10],
    additionalCopSkillIdList: [20],
    additionalScopSkillIdList: [30, 10],
  }), gcData, false)
  player.startRunning(war)

  // Getters return defensive copies
  const passiveCopy = Array.from(player.getAdditionalPassiveSkillIdList())
  assert.deepEqual(passiveCopy, [10, 10])
  passiveCopy.push(999)
  assert.deepEqual(Array.from(player.getAdditionalPassiveSkillIdList()), [10, 10])

  const copCopy = Array.from(player.getAdditionalCopSkillIdList())
  assert.deepEqual(copCopy, [20])
  copCopy.push(999)
  assert.deepEqual(Array.from(player.getAdditionalCopSkillIdList()), [20])

  const scopCopy = Array.from(player.getAdditionalScopSkillIdList())
  assert.deepEqual(scopCopy, [30, 10])
  scopCopy.push(999)
  assert.deepEqual(Array.from(player.getAdditionalScopSkillIdList()), [30, 10])

  // Validation rejects unknown skill ID, non-integer ID, and exceeding MaxCount (both init and setter)
  const overLimit = Array.from({ length: maxCount + 1 }, () => 10)
  for (const [setter, field, errCode] of [
    [(list, g) => player.setAdditionalPassiveSkillIdList(list, g), 'additionalPassiveSkillIdList', ClientErrorCode.BwPlayer_Init_17],
    [(list, g) => player.setAdditionalCopSkillIdList(list, false, g), 'additionalCopSkillIdList', ClientErrorCode.BwPlayer_Init_18],
    [(list, g) => player.setAdditionalScopSkillIdList(list, false, g), 'additionalScopSkillIdList', ClientErrorCode.BwPlayer_Init_19],
  ]) {
    for (const badList of [[99999], [10.5], [NaN], overLimit]) {
      assert.throws(() => setter(badList), err => err.errorCode === errCode)
      assert.throws(
        () => player.init(makeBaseSerialPlayer(SerialPlayer, 1, { [field]: badList }), gcData, false),
        err => err.errorCode === errCode,
      )
    }
  }

  // Re-init back to clean state
  player.init(makeBaseSerialPlayer(SerialPlayer, 1), gcData, false)
  player.startRunning(war)

  // setAndValidate* filters invalid/non-integer items and truncates to MaxCount
  const validAtLimit = Array.from({ length: maxCount + 5 }, () => 10)
  player.setAndValidateAdditionalPassiveSkillIdList([999, 10, 10.5, 20, 10])
  assert.deepEqual(Array.from(player.getAdditionalPassiveSkillIdList()), [10, 20, 10])
  player.setAndValidateAdditionalPassiveSkillIdList(validAtLimit)
  assert.equal(player.getAdditionalPassiveSkillIdList().length, maxCount)

  // Notification dispatch for COP and SCOP
  dispatchedEvents.length = 0
  player.setAdditionalCopSkillIdList([20], false)
  assert.equal(dispatchedEvents.length, 0)
  player.setAdditionalCopSkillIdList([20], true) // unchanged -> no dispatch
  assert.equal(dispatchedEvents.length, 0)
  player.setAdditionalCopSkillIdList([20, 30], true)
  assert.equal(dispatchedEvents.filter(e => e.type === 'BwCoEnergyChanged').length, 1)

  player.setAdditionalScopSkillIdList([30], false)
  assert.equal(dispatchedEvents.filter(e => e.type === 'BwCoEnergyChanged').length, 1)
  player.setAdditionalScopSkillIdList([30], true) // unchanged -> no dispatch
  assert.equal(dispatchedEvents.filter(e => e.type === 'BwCoEnergyChanged').length, 1)
  player.setAndValidateAdditionalScopSkillIdList([999, 30, 10], true)
  assert.equal(dispatchedEvents.filter(e => e.type === 'BwCoEnergyChanged').length, 2)
  assert.deepEqual(Array.from(player.getAdditionalScopSkillIdList()), [30, 10])

  // No dispatch when war.getView() is null
  const warNoView = makeFakeWar(gcData, { view: null })
  player.startRunning(warNoView)
  dispatchedEvents.length = 0
  player.setAdditionalCopSkillIdList([10], true)
  assert.equal(dispatchedEvents.length, 0)

  // Serialization preserves non-empty lists across all 4 modes (including under fog)
  player.setAdditionalPassiveSkillIdList([10, 10])
  player.setAdditionalCopSkillIdList([20], false)
  player.setAdditionalScopSkillIdList([], false)
  for (const serial of [
    player.serialize(),
    player.serializeForTeamIndexes(new Set([2])),
    player.serializeForCreateSfw(),
    player.serializeForCreateMfr(),
  ]) {
    const bonus = serial.getPlayerAttributeBonus()
    assert.deepEqual(Array.from(bonus?.getAdditionalPassiveSkillIdList()), [10, 10])
    assert.deepEqual(Array.from(bonus?.getAdditionalCopSkillIdList()), [20])
    assert.deepEqual(Array.from(bonus?.getAdditionalScopSkillIdList()), [])
  }

  // Clearing all lists omits playerAttributeBonus when scalar offsets/overrides are absent
  player.setAdditionalPassiveSkillIdList([])
  player.setAdditionalCopSkillIdList([], false)
  player.setAdditionalScopSkillIdList([], false)
  for (const serial of [
    player.serialize(),
    player.serializeForTeamIndexes(new Set([1])),
    player.serializeForCreateSfw(),
    player.serializeForCreateMfr(),
  ]) {
    assert.equal(serial.getPlayerAttributeBonus(), null)
  }
})

test('Additional skill lists concatenate with base skills, affect zone/targets/radius/activation, and work with CoId.Empty', async () => {
  const { SerialPlayer, CoBasicCfg, CoSkillCfg, GridIndex, internal } = await runtime
  const { SkillTypeId } = internal.CoSkills_Constants
  const emptyCoId = internal.Cos_Constants.CoId.Empty
  const customCoId = 10
  const noSkillCoId = 11

  const skillMap = new Map([
    // Base passive: 80% unit cost
    [1, CoSkillCfg.fromJson({ skillId: 1, showZone: false, persistent: { selfUnitPermanentAttributes: { conditions: { unitCategoryId: 1 }, cost: { multiplierPct: 80 } } } })],
    // Additional passive: 50% unit cost + showZone + disable counterattack
    [2, CoSkillCfg.fromJson({
      skillId: 2,
      showZone: true,
      persistent: {
        selfUnitPermanentAttributes: {
          conditions: { unitCategoryId: 1 },
          cost: { multiplierPct: 50 },
        },
        selfUnitCommonAttributes: {
          conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, weatherCategoryId: 1 },
          ableToDoCounterAttacks: { isAble: false },
        },
      },
    })],
    // Base COP: 1 target, radius 1
    [3, CoSkillCfg.fromJson({ skillId: 3, showZone: false, targetsCount: 1, targetRadius: 1 })],
    // Additional COP: 2 targets, radius 3
    [4, CoSkillCfg.fromJson({ skillId: 4, showZone: true, targetsCount: 2, targetRadius: 3 })],
    // Additional SCOP: 500 targets (exceeds 100-grid map)
    [5, CoSkillCfg.fromJson({ skillId: 5, showZone: false, targetsCount: 500, targetRadius: 2 })],
  ])

  const gcData = makeGcData(CoBasicCfg, new Map([
    [emptyCoId, CoBasicCfg.fromJson({
      coId: emptyCoId,
      coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Dor,
      maxBoardCount: 0,
      coCategoryId: 0,
      zoneExpansionEnergyList: [],
      coEnergyRequirementParams: [0, 0],
      passiveSkillIds: [],
      powerSkillIds: [],
      superPowerSkillIds: [],
      aiBoardUnitTypeAndScore: [],
    })],
    [customCoId, CoBasicCfg.fromJson({
      coId: customCoId,
      coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Trilogy,
      maxBoardCount: 0,
      coCategoryId: 1,
      zoneExpansionEnergyList: [],
      coEnergyRequirementParams: [0, 0],
      passiveSkillIds: [1],
      powerSkillIds: [3],
      superPowerSkillIds: [],
      powerEnergy: 10000,
      superPowerEnergy: 20000,
      aiBoardUnitTypeAndScore: [],
    })],
    [noSkillCoId, CoBasicCfg.fromJson({
      coId: noSkillCoId,
      coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Trilogy,
      maxBoardCount: 0,
      coCategoryId: 2,
      zoneExpansionEnergyList: [],
      coEnergyRequirementParams: [0, 0],
      passiveSkillIds: [],
      powerSkillIds: [],
      superPowerSkillIds: [],
      powerEnergy: 0,
      superPowerEnergy: 0,
      aiBoardUnitTypeAndScore: [],
    })],
  ]), skillMap)

  const war = makeFakeWar(gcData)
  const player = new internal.Players_Player.Player()
  war.getPlayer = () => player

  // 1. Concatenation, duplicates stacking, showZone, targetsCount/targetRadius
  player.init(makeBaseSerialPlayer(SerialPlayer, customCoId, {
    additionalPassiveSkillIdList: [2, 2],
    additionalCopSkillIdList: [4],
    additionalScopSkillIdList: [],
  }), gcData, false)
  player.startRunning(war)

  assert.deepEqual(Array.from(player.getCoSkills(SkillTypeId.Passive)), [2, 2, 1])
  assert.deepEqual(Array.from(player.getCoCurrentSkills()), [2, 2, 1])
  assert.deepEqual(Array.from(player.getCoSkills(SkillTypeId.Power)), [4, 3])
  assert.equal(player.checkHasZoneSkillForCurrentSkills(), true)
  // 0.8 * 0.5 * 0.5 = 0.2 (base + two duplicate additional skills stack)
  assert.ok(Math.abs(player.getUnitCostModifier(1) - 0.2) < 1e-9)

  assert.equal(player.getPowerSkillTargetsCount(SkillTypeId.Power), 3)
  assert.equal(player.getPowerSkillTargetRadius(SkillTypeId.Power, 0), 3)
  assert.equal(player.getPowerSkillTargetRadius(SkillTypeId.Power, 1), 3)
  assert.equal(player.getPowerSkillTargetRadius(SkillTypeId.Power, 2), 1)
  assert.equal(player.getPowerSkillTargetsCount(SkillTypeId.SuperPower), 0)
  assert.equal(player.getPowerSkillTargetRadius(SkillTypeId.SuperPower), 0)

  // checkHasZoneSkillForCurrentSkills flips to false when switching to SCOP? Empty SCOP returns true; with skillId 1 (showZone: false) returns false
  player.setAdditionalScopSkillIdList([1], false)
  player.setCoUsingSkillType(SkillTypeId.SuperPower, false)
  assert.equal(player.checkHasZoneSkillForCurrentSkills(), false)
  player.setAdditionalScopSkillIdList([1, 4], false)
  assert.equal(player.checkHasZoneSkillForCurrentSkills(), true)

  // 2. Enabling active skill on CO with empty base skills, and blocking when targetsCount > gridsCount
  player.init(makeBaseSerialPlayer(SerialPlayer, noSkillCoId), gcData, false)
  player.startRunning(war)
  assert.equal(player.checkCanUseCoSkill(SkillTypeId.Power), false)
  player.setAdditionalCopSkillIdList([3], false)
  assert.equal(player.checkCanUseCoSkill(SkillTypeId.Power), true)
  player.setAdditionalScopSkillIdList([5], false) // targetsCount = 500 > 100 grids
  assert.equal(player.checkCanUseCoSkill(SkillTypeId.SuperPower), false)

  // 3. CoId.Empty executes additional passive & active skills
  player.init(makeBaseSerialPlayer(SerialPlayer, emptyCoId, {
    additionalPassiveSkillIdList: [2],
    additionalCopSkillIdList: [1],
  }), gcData, false)
  player.startRunning(war)

  const unit = Object.assign(Object.create(internal.Units_Unit.Unit.prototype), {
    getWar: () => war,
    getGcData: () => gcData,
    getPlayer: () => player,
    getPlayerIndex: () => 1,
    getUnitTypeId: () => 1,
    getIsCoOnboard: () => true,
  })

  // Passive skill 2 disables counterattack and has 0.5 cost multiplier even for CoId.Empty
  assert.ok(Math.abs(player.getUnitCostModifier(1) - 0.5) < 1e-9)
  assert.equal(unit.checkCanCounterAttackByCo(new GridIndex(0, 0)), false)

  // Switch to COP (skill 1: 0.8 cost multiplier, no counterattack restriction)
  player.setCoUsingSkillType(SkillTypeId.Power, false)
  assert.ok(Math.abs(player.getUnitCostModifier(1) - 0.8) < 1e-9)
  assert.equal(unit.checkCanCounterAttackByCo(new GridIndex(0, 0)), true)
})
