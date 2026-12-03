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
