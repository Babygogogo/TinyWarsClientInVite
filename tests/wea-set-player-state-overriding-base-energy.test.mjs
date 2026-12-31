import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadCommonTextTriple } from './helpers/load-common-text.mjs'
import { loadModules } from './helpers/load-modules.mjs'

const runtime = (async () => {
  const module = await loadModules(fileURLToPath(new URL('../src/proto/schema/CommonProto/WarEvent/WeaSetPlayerStateExpr.ts', import.meta.url)))
  const proto = {}
  for (const name of [
    'WarEvent/WeaSetPlayerStateExpr',
    'WarEvent/WeaSetPlayerStateSimple',
    'Structure/MultiplierAndOffset',
    'WarSerialization/SerialPlayer',
    'WarSerialization/PlayerAttributeBonus',
    'Config/CoBasicCfg',
  ]) {
    Object.assign(proto, await module(fileURLToPath(new URL(`../src/proto/schema/CommonProto/${name}.ts`, import.meta.url))))
  }

  const commonText = loadCommonTextTriple()
  const langTextType = await module(fileURLToPath(new URL('../src/lang/TextType.ts', import.meta.url)))
  const allSkins = JSON.parse(readFileSync(new URL('../src/assets/resource/AllSkins.json', import.meta.url), 'utf8'))

  const dispatchedEvents = []
  const internal = {
    Lang_TextType: langTextType,
    Lang_Constants: { UndefinedError: 'UndefinedError' },
    Lang_Utils: {
      getText: id => commonText[String(id)]?.[1] ?? `TEXT_${id}`,
      getFormattedText: (id, ...args) => {
        let idx = 0
        return (commonText[String(id)]?.[1] ?? `FMT_${id}`).replace(/%s/g, () => String(args[idx++] ?? ''))
      },
      getExpressionParserResultTypeName: t => `ResultType_${t}`,
      getPlayerAliveStateName: v => `Alive_${v}`,
      getCoSkillTypeName: v => `Skill_${v}`,
      getTextForYesOrNo: v => (v ? 'Yes' : 'No'),
    },
    Users_Model: { getSelfUserId: () => 42 },
    Notifications_Dispatcher: { dispatch(type, data) { dispatchedEvents.push({ type, data }) } },
    Helpers_Collection: { checkIsSameList: (a, b) => a.length === b.length && a.every((v, i) => v == b[i]), checkIsSameSet: (a, b) => a.size === b.size && [...a].every(v => b.has(v)) },
    GridMarks_Utils: {},
    CoSkills_Utils_Common: { checkIsValidSkillTypeId: id => id === 0 || id === 1 || id === 2 },
    CoSkills_Constants: { SkillTypeId: { Passive: 0, Power: 1, SuperPower: 2 } },
    CoSkills_Utils_Executor: {},
    CoSkills_Utils_DataGeneratorForUseCoSkill: {},
    SinglePlayerWars_War: { War: class FakeSinglePlayerWar {} },
    Visibilities_Utils: {},
    Players_Utils_Filter: { checkIsValid: () => true, checkIsMeet: () => true, getDescForEmbed: () => 'Filter' },
    Tiles_Utils_Filter: { checkIsValid: () => true, checkIsMeet: () => true },
    Units_Utils_Filter: { checkIsValid: () => true, checkIsMeet: () => true },
    ValueAndComparators_Utils: { checkIsMeet: () => true, getDesc: () => 'Cmp' },
  }

  function loadSource(filename) {
    const compiled = ts.transpileModule(readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } }).outputText
    const context = {
      exports: {},
      require(specifier) {
        if (specifier.endsWith('/internal.ts') || specifier.endsWith('/internal')) return internal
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
    WarEvents_Constants: 'warEvents/Constants',
    Players_Constants: 'players/Constants',
    Players_Utils_Common: 'players/utils/Common',
    MultiplierAndOffsets_Utils: 'multiplierAndOffsets/Utils',
    Players_Player: 'players/Player',
    AuxiliaryTypes_ChangedThingsForWarOperation: 'auxiliaryTypes/ChangedThingsForWarOperation',
    AuxiliaryTypes_PlayerDataForWeaSetPlayerState: 'auxiliaryTypes/PlayerDataForWeaSetPlayerState',
    ExpressionParsers_Enums: 'expressionParsers/Enums',
    ExpressionParsers_FunctionInfo: 'expressionParsers/FunctionInfo',
    ExpressionParsers_TextReader: 'expressionParsers/TextReader',
    ExpressionParsers_Tokenizer: 'expressionParsers/Tokenizer',
    ExpressionParsers_Utils: 'expressionParsers/Utils',
    ExpressionParsers_Results_Base: 'expressionParsers/results/Base',
    ExpressionParsers_Results_Num: 'expressionParsers/results/Num',
    ExpressionParsers_Results_NumArray: 'expressionParsers/results/NumArray',
    ExpressionParsers_Results_War: 'expressionParsers/results/War',
    ExpressionParsers_Nodes_Base: 'expressionParsers/nodes/Base',
    ExpressionParsers_Nodes_Num: 'expressionParsers/nodes/Num',
    ExpressionParsers_Nodes_Variable: 'expressionParsers/nodes/Variable',
    ExpressionParsers_Nodes_Assignment: 'expressionParsers/nodes/Assignment',
    ExpressionParsers_Nodes_Collection: 'expressionParsers/nodes/Collection',
    ExpressionParsers_Nodes_FunctionCall: 'expressionParsers/nodes/FunctionCall',
    ExpressionParsers_Nodes_Lambda: 'expressionParsers/nodes/Lambda',
    ExpressionParsers_Nodes_MemberFunctionCall: 'expressionParsers/nodes/MemberFunctionCall',
    ExpressionParsers_Nodes_MemberVariable: 'expressionParsers/nodes/MemberVariable',
    ExpressionParsers_Nodes_OperatorAdd: 'expressionParsers/nodes/OperatorAdd',
    ExpressionParsers_Nodes_OperatorSubtract: 'expressionParsers/nodes/OperatorSubtract',
    ExpressionParsers_Nodes_OperatorMultiply: 'expressionParsers/nodes/OperatorMultiply',
    ExpressionParsers_Nodes_OperatorDivide: 'expressionParsers/nodes/OperatorDivide',
    ExpressionParsers_Nodes_OperatorMod: 'expressionParsers/nodes/OperatorMod',
    ExpressionParsers_Nodes_OperatorNegate: 'expressionParsers/nodes/OperatorNegate',
    ExpressionParsers_Nodes_OperatorNot: 'expressionParsers/nodes/OperatorNot',
    ExpressionParsers_Nodes_OperatorEqual: 'expressionParsers/nodes/OperatorEqual',
    ExpressionParsers_Nodes_OperatorUnequal: 'expressionParsers/nodes/OperatorUnequal',
    ExpressionParsers_Nodes_OperatorGreater: 'expressionParsers/nodes/OperatorGreater',
    ExpressionParsers_Nodes_OperatorGreaterEqual: 'expressionParsers/nodes/OperatorGreaterEqual',
    ExpressionParsers_Nodes_OperatorLess: 'expressionParsers/nodes/OperatorLess',
    ExpressionParsers_Nodes_OperatorLessEqual: 'expressionParsers/nodes/OperatorLessEqual',
    ExpressionParsers_Nodes_OperatorLogicalAnd: 'expressionParsers/nodes/OperatorLogicalAnd',
    ExpressionParsers_Nodes_OperatorLogicalOr: 'expressionParsers/nodes/OperatorLogicalOr',
    ExpressionParsers_Nodes_OperatorTernary: 'expressionParsers/nodes/OperatorTernary',
    ExpressionParsers_Contexts_Base: 'expressionParsers/contexts/Base',
    ExpressionParsers_Contexts_War: 'expressionParsers/contexts/War',
    ExpressionParsers_Contexts_Player: 'expressionParsers/contexts/Player',
    ExpressionParsers_Parser: 'expressionParsers/Parser',
    WarEvents_Actions_Constants_SetPlayerStateExpr: 'warEvents/actions/constants/SetPlayerStateExpr',
    WarEvents_Actions_Utils_SetPlayerStateExpr: 'warEvents/actions/utils/SetPlayerStateExpr',
    WarEvents_Actions_Utils_SetPlayerStateSimple: 'warEvents/actions/utils/SetPlayerStateSimple',
  })) {
    internal[name] = loadSource(filename)
  }

  return { ...proto, internal, commonText, allSkins, dispatchedEvents }
})()

function makeBaseSerialPlayer(SerialPlayer, { playerIndex = 1, coId = 1, bonus = undefined } = {}) {
  return SerialPlayer.fromJson({
    playerIndex,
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

function makeFakeWar(Player, SerialPlayer, CoBasicCfg, playerConfigs = [{ coId: 1 }, { coId: 2 }]) {
  const coMap = new Map([
    [1, CoBasicCfg.fromJson({
      coId: 1,
      coEnergyTypeId: 2,
      maxBoardCount: 0,
      boardCostPercentage: 50,
      coCategoryId: 1,
      zoneExpansionEnergyList: [],
      coEnergyRequirementParams: [0, 0],
      passiveSkillIds: [],
      powerSkillIds: [1],
      superPowerSkillIds: [2],
      powerEnergy: 30000,
      superPowerEnergy: 60000,
      aiBoardUnitTypeAndScore: [],
    })],
    [2, CoBasicCfg.fromJson({
      coId: 2,
      coEnergyTypeId: 1,
      maxBoardCount: 0,
      boardCostPercentage: 50,
      coCategoryId: 2,
      zoneExpansionEnergyList: [],
      coEnergyRequirementParams: [0, 0],
      passiveSkillIds: [],
      powerSkillIds: [],
      superPowerSkillIds: [],
      aiBoardUnitTypeAndScore: [],
    })],
  ])
  const gcData = {
    getCoBasicCfg: id => coMap.get(id) ?? null,
    getCoSkillCfg: () => null,
  }
  const players = new Map()
  const war = {
    getGcData: () => gcData,
    getView: () => ({}),
    getFogMap: () => ({ checkHasFogCurrently: () => false }),
    getPlayerManager: () => ({
      getAllPlayers: () => [...players.values()],
      getAllPlayersDict: () => players,
    }),
    getPlayer: idx => players.get(idx),
    getTileMap: () => ({ getAllTiles: () => [], getMapSize: () => ({ width: 5, height: 5 }) }),
    getUnitMap: () => ({ getAllUnits: () => [] }),
    getWarEventManager: () => ({}),
  }

  playerConfigs.forEach((cfg, i) => {
    const idx = i + 1
    const p = new Player()
    p.init(makeBaseSerialPlayer(SerialPlayer, { playerIndex: idx, coId: cfg.coId ?? 1, bonus: cfg.bonus }), gcData, false)
    p.startRunning(war)
    players.set(idx, p)
  })

  return { war, gcData, players }
}

test('WeaSetPlayerStateExpr and WeaSetPlayerStateSimple protobuf round-trip preserve actCopOverridingBaseEnergy and actScopOverridingBaseEnergy', async () => {
  const { WeaSetPlayerStateExpr, WeaSetPlayerStateSimple } = await runtime

  const expr = WeaSetPlayerStateExpr.fromJson({
    conPlayerFilter: 'playerIndex == 1',
    actCopOverridingBaseEnergy: 'copOverridingBaseEnergy + 5000',
    actScopOverridingBaseEnergy: '-2',
  })
  const exprDecoded = WeaSetPlayerStateExpr.decode(expr.encode())
  assert.equal(exprDecoded.getActCopOverridingBaseEnergy(), 'copOverridingBaseEnergy + 5000')
  assert.equal(exprDecoded.getActScopOverridingBaseEnergy(), '-2')

  const simple = WeaSetPlayerStateSimple.fromJson({
    actCopOverridingBaseEnergy: { multiplierPct: 100, offset: -5000 },
    actScopOverridingBaseEnergy: { multiplierPct: 200, offset: 10000 },
  })
  const simpleDecoded = WeaSetPlayerStateSimple.decode(simple.encode())
  assert.equal(simpleDecoded.getActCopOverridingBaseEnergy()?.getMultiplierPct(), 100)
  assert.equal(simpleDecoded.getActCopOverridingBaseEnergy()?.getOffset(), -5000)
  assert.equal(simpleDecoded.getActScopOverridingBaseEnergy()?.getMultiplierPct(), 200)
  assert.equal(simpleDecoded.getActScopOverridingBaseEnergy()?.getOffset(), 10000)
})

test('ExpressionParsers_Contexts_Player exposes copOverridingBaseEnergy and scopOverridingBaseEnergy', async () => {
  const { SerialPlayer, CoBasicCfg, internal } = await runtime
  const { Player } = internal.Players_Player
  const PlayerContext = internal.ExpressionParsers_Contexts_Player.Player

  const copVar = PlayerContext.Variables.get('copOverridingBaseEnergy')
  assert.equal(copVar?.resultType, internal.ExpressionParsers_Enums.ResultType.Number)
  assert.equal(copVar?.desc, internal.Lang_TextType.TextType.A1023)

  const scopVar = PlayerContext.Variables.get('scopOverridingBaseEnergy')
  assert.equal(scopVar?.resultType, internal.ExpressionParsers_Enums.ResultType.Number)
  assert.equal(scopVar?.desc, internal.Lang_TextType.TextType.A1024)

  const { players } = makeFakeWar(Player, SerialPlayer, CoBasicCfg, [
    { coId: 1 },
    { coId: 1, bonus: { copOverridingBaseEnergy: -1, scopOverridingBaseEnergy: 0 } },
    { coId: 1, bonus: { copOverridingBaseEnergy: 25000, scopOverridingBaseEnergy: 75000 } },
  ])
  const ctx1 = new PlayerContext(players.get(1))
  const ctx2 = new PlayerContext(players.get(2))
  const ctx3 = new PlayerContext(players.get(3))

  assert.equal(ctx1.resolveVariable('copOverridingBaseEnergy', false).num, -2)
  assert.equal(ctx1.resolveVariable('scopOverridingBaseEnergy', false).num, -2)
  assert.equal(ctx2.resolveVariable('copOverridingBaseEnergy', false).num, -1)
  assert.equal(ctx2.resolveVariable('scopOverridingBaseEnergy', false).num, 0)
  assert.equal(ctx3.resolveVariable('copOverridingBaseEnergy', false).num, 25000)
  assert.equal(ctx3.resolveVariable('scopOverridingBaseEnergy', false).num, 75000)
})

test('SetPlayerStateSimple validates, describes, and applies overridingBaseEnergy with fallback, clamping, and deletion', async () => {
  const { WeaSetPlayerStateSimple, SerialPlayer, CoBasicCfg, internal, dispatchedEvents } = await runtime
  const SimpleUtils = internal.WarEvents_Actions_Utils_SetPlayerStateSimple
  const { Player } = internal.Players_Player
  const { war, gcData, players } = makeFakeWar(Player, SerialPlayer, CoBasicCfg, [
    { coId: 1 }, // powerEnergy=30000, superPowerEnergy=60000
    { coId: 2 }, // powerEnergy=null, superPowerEnergy=null -> fallback -1
  ])
  const mapSize = { width: 5, height: 5 }

  // Default 100%/+0 -> invalid
  const defaultCop = WeaSetPlayerStateSimple.fromJson({
    actCopOverridingBaseEnergy: { multiplierPct: 100, offset: 0 },
  })
  assert.equal(SimpleUtils.checkIsValid(defaultCop, gcData, mapSize, 2), false)
  assert.notEqual(SimpleUtils.getErrorTip(defaultCop, mapSize, 2, gcData), null)

  // Valid actCopOverridingBaseEnergy alone & actScopOverridingBaseEnergy alone
  const addCop = WeaSetPlayerStateSimple.fromJson({
    actCopOverridingBaseEnergy: { multiplierPct: 100, offset: 5000 },
  })
  assert.equal(SimpleUtils.checkIsValid(addCop, gcData, mapSize, 2), true)
  assert.equal(SimpleUtils.getErrorTip(addCop, mapSize, 2, gcData), null)
  assert.match(SimpleUtils.getBriefDesc(addCop) ?? '', /COP Base Energy Override/)
  assert.match(SimpleUtils.getDetailDesc(addCop) ?? '', /COP Base Energy Override/)

  const onlyScop = WeaSetPlayerStateSimple.fromJson({
    actScopOverridingBaseEnergy: { multiplierPct: 0, offset: 0 },
  })
  assert.equal(SimpleUtils.checkIsValid(onlyScop, gcData, mapSize, 2), true)
  assert.match(SimpleUtils.getBriefDesc(onlyScop) ?? '', /SCOP Base Energy Override/)

  // Execute addCop (non-fast -> dispatches BwCoEnergyChanged)
  // P1: null -> fallback 30000 + 5000 = 35000; P2: null -> fallback -1 + 5000 = 4999
  dispatchedEvents.length = 0
  const changed1 = await SimpleUtils.executeAsLocalWar(addCop, war, false)
  assert.equal(changed1.getPlayers()?.has(players.get(1)), true)
  assert.equal(changed1.getPlayers()?.has(players.get(2)), true)
  assert.equal(players.get(1).getCopOverridingBaseEnergy(), 35000)
  assert.equal(players.get(1).getCoPowerEnergy(), 35000)
  assert.equal(players.get(1).getScopOverridingBaseEnergy(), null)
  assert.equal(players.get(2).getCopOverridingBaseEnergy(), 4999)
  assert.equal(dispatchedEvents.filter(e => e.type === 'BwCoEnergyChanged').length, 2)

  // Setting to 0 and -1 preserves explicit values (does not delete -1)
  await SimpleUtils.executeAsLocalWar(WeaSetPlayerStateSimple.fromJson({
    actCopOverridingBaseEnergy: { multiplierPct: 0, offset: 0 },
    actScopOverridingBaseEnergy: { multiplierPct: 0, offset: -1 },
  }), war, true)
  assert.equal(players.get(1).getCopOverridingBaseEnergy(), 0)
  assert.equal(players.get(1).getCoPowerEnergy(), 0)
  assert.equal(players.get(1).getScopOverridingBaseEnergy(), -1)
  assert.equal(players.get(1).getCoSuperPowerEnergy(), null)

  // Upper clamping: > 1000000 -> 1000000
  await SimpleUtils.executeAsLocalWar(WeaSetPlayerStateSimple.fromJson({
    actCopOverridingBaseEnergy: { multiplierPct: 0, offset: 2000000 },
    actScopOverridingBaseEnergy: { multiplierPct: 0, offset: 1500000 },
  }), war, true)
  assert.equal(players.get(1).getCopOverridingBaseEnergy(), 1000000)
  assert.equal(players.get(1).getScopOverridingBaseEnergy(), 1000000)

  // Lower bound deletion: < -1 -> deletes override (null), reverting to CO config
  dispatchedEvents.length = 0
  await SimpleUtils.executeAsLocalWar(WeaSetPlayerStateSimple.fromJson({
    actCopOverridingBaseEnergy: { multiplierPct: 0, offset: -2 },
    actScopOverridingBaseEnergy: { multiplierPct: 100, offset: -1000002 },
  }), war, false)
  assert.equal(players.get(1).getCopOverridingBaseEnergy(), null)
  assert.equal(players.get(1).getCoPowerEnergy(), 30000)
  assert.equal(players.get(1).getScopOverridingBaseEnergy(), null)
  assert.equal(players.get(1).getCoSuperPowerEnergy(), 60000)
  assert.equal(players.get(2).getCopOverridingBaseEnergy(), null)
  assert.equal(players.get(2).getCoPowerEnergy(), null)
  assert.equal(dispatchedEvents.filter(e => e.type === 'BwCoEnergyChanged').length, 4)

  // P2 with fallback -1 and offset -1 -> -2 -> deleted (stays null)
  await SimpleUtils.executeAsLocalWar(WeaSetPlayerStateSimple.fromJson({
    actCopOverridingBaseEnergy: { multiplierPct: 100, offset: -1 },
  }), war, true)
  assert.equal(players.get(2).getCopOverridingBaseEnergy(), null)
  // P1 with fallback 30000 and offset -1 -> 29999
  assert.equal(players.get(1).getCopOverridingBaseEnergy(), 29999)
})

test('SetPlayerStateExpr validates, describes, and applies overridingBaseEnergy with floor, clamping, and deletion', async () => {
  const { WeaSetPlayerStateExpr, SerialPlayer, CoBasicCfg, internal, dispatchedEvents } = await runtime
  const ExprUtils = internal.WarEvents_Actions_Utils_SetPlayerStateExpr
  const { Player } = internal.Players_Player
  const { war, players } = makeFakeWar(Player, SerialPlayer, CoBasicCfg, [
    { coId: 1, bonus: { copOverridingBaseEnergy: 10000 } },
    { coId: 1 },
  ])

  const validExpr = WeaSetPlayerStateExpr.fromJson({
    conPlayerFilter: 'playerIndex == 1',
    actCopOverridingBaseEnergy: 'copOverridingBaseEnergy + 5000.9',
    actScopOverridingBaseEnergy: '0',
  })
  assert.equal(ExprUtils.checkIsValid(validExpr, new Set()), true)
  assert.equal(ExprUtils.getErrorTip(validExpr, new Set()), null)
  assert.match(ExprUtils.getDetailDesc(validExpr) ?? '', /COP Base Energy Override: copOverridingBaseEnergy \+ 5000\.9/)
  assert.match(ExprUtils.getDetailDesc(validExpr) ?? '', /SCOP Base Energy Override: 0/)

  const invalidExpr = WeaSetPlayerStateExpr.fromJson({
    conPlayerFilter: 'playerIndex == 1',
    actScopOverridingBaseEnergy: 'badVar + 1',
  })
  assert.equal(ExprUtils.checkIsValid(invalidExpr, new Set()), false)
  assert.notEqual(ExprUtils.getErrorTip(invalidExpr, new Set()), null)

  // Floor & filter & empty string leaving untouched
  await ExprUtils.executeAsLocalWar(validExpr, war, true)
  assert.equal(players.get(1).getCopOverridingBaseEnergy(), 15000)
  assert.equal(players.get(1).getScopOverridingBaseEnergy(), 0)
  assert.equal(players.get(2).getCopOverridingBaseEnergy(), null)
  assert.equal(players.get(2).getScopOverridingBaseEnergy(), null)

  // -0.1 floors to -1 (disables, does NOT delete)
  await ExprUtils.executeAsLocalWar(WeaSetPlayerStateExpr.fromJson({
    conPlayerFilter: 'playerIndex == 1',
    actCopOverridingBaseEnergy: '-0.1',
  }), war, true)
  assert.equal(players.get(1).getCopOverridingBaseEnergy(), -1)
  assert.equal(players.get(1).getCoPowerEnergy(), null)

  // -1.1 floors to -2 (< -1) -> deletes override (null); SCOP empty string leaves SCOP = 0 untouched
  dispatchedEvents.length = 0
  await ExprUtils.executeAsLocalWar(WeaSetPlayerStateExpr.fromJson({
    conPlayerFilter: 'playerIndex == 1',
    actCopOverridingBaseEnergy: '-1.1',
    actScopOverridingBaseEnergy: '',
  }), war, false)
  assert.equal(players.get(1).getCopOverridingBaseEnergy(), null)
  assert.equal(players.get(1).getCoPowerEnergy(), 30000)
  assert.equal(players.get(1).getScopOverridingBaseEnergy(), 0)
  assert.equal(dispatchedEvents.filter(e => e.type === 'BwCoEnergyChanged').length, 1)

  // Upper clamping: 1000000.9, 1000001, 1e20 -> 1000000
  for (const expr of ['1000000.9', '1000001', '1e20']) {
    await ExprUtils.executeAsLocalWar(WeaSetPlayerStateExpr.fromJson({
      conPlayerFilter: 'playerIndex == 2',
      actCopOverridingBaseEnergy: expr,
    }), war, true)
    assert.equal(players.get(2).getCopOverridingBaseEnergy(), 1000000)
  }

  // Unset player referencing copOverridingBaseEnergy (-2) -> deletes / remains null; runtime eval error (1/0) leaves untouched
  await ExprUtils.executeAsLocalWar(WeaSetPlayerStateExpr.fromJson({
    conPlayerFilter: 'playerIndex == 1',
    actCopOverridingBaseEnergy: 'copOverridingBaseEnergy',
    actScopOverridingBaseEnergy: '1 / 0',
  }), war, true)
  assert.equal(players.get(1).getCopOverridingBaseEnergy(), null)
  assert.equal(players.get(1).getScopOverridingBaseEnergy(), 0)
})

test('AllSkins.json and CommonText.{0,1,2}.json include overridingBaseEnergy UI controls and help texts', async () => {
  const { allSkins, commonText, internal } = await runtime
  const { TextType } = internal.Lang_TextType

  const exprSkinStr = JSON.stringify(allSkins['warEvent/WeaSetPlayerStateExprPanel.exml'])
  const simpleSkinStr = JSON.stringify(allSkins['warEvent/WeaSetPlayerStateSimplePanel.exml'])

  for (const id of [
    '_groupActCopOverridingBaseEnergy',
    '_btnActCopOverridingBaseEnergy',
    '_groupModifyActCopOverridingBaseEnergy',
    '_labelActCopOverridingBaseEnergy',
    '_groupActScopOverridingBaseEnergy',
    '_btnActScopOverridingBaseEnergy',
    '_groupModifyActScopOverridingBaseEnergy',
    '_labelActScopOverridingBaseEnergy',
  ]) {
    assert.equal(exprSkinStr.includes(`"id":"${id}"`), true, `Expr skin missing ${id}`)
  }

  for (const id of [
    '_btnActCopOverridingBaseEnergy',
    '_groupModifyActCopOverridingBaseEnergy',
    '_labelActCopOverridingBaseEnergy',
    '_btnActScopOverridingBaseEnergy',
    '_groupModifyActScopOverridingBaseEnergy',
    '_labelActScopOverridingBaseEnergy',
  ]) {
    assert.equal(simpleSkinStr.includes(`"id":"${id}"`), true, `Simple skin missing ${id}`)
  }

  for (const key of [
    TextType.A1021,
    TextType.A1022,
    TextType.A1023,
    TextType.A1024,
    TextType.A1025,
    TextType.A1026,
    TextType.B1491,
    TextType.B1492,
  ]) {
    const entry = commonText[String(key)]
    assert.equal(Array.isArray(entry) && entry.length === 3, true, `Missing 3-language entry for ${key}`)
    for (const langText of entry) {
      assert.equal(typeof langText === 'string' && langText.trim().length > 0, true)
    }
  }

  for (const helpKey of [TextType.A1021, TextType.A1022, TextType.A1025, TextType.A1026]) {
    for (const langText of commonText[String(helpKey)]) {
      assert.match(langText, /1000000/)
      assert.match(langText, /-1/)
    }
  }
})
