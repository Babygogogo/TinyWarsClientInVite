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
    Notifications_Dispatcher: { dispatch() {} },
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

  return { ...proto, internal, commonText, allSkins }
})()

function makeBaseSerialPlayer(SerialPlayer, { playerIndex = 1, coId = 1, coBoardCostPercentageOffset = 0 } = {}) {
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
    ...(coBoardCostPercentageOffset !== 0 ? { playerAttributeBonus: { coBoardCostPercentageOffset } } : {}),
  })
}

function makeFakeWar(Player, SerialPlayer, CoBasicCfg, initialOffsets = [0, 0]) {
  const coMap = new Map([
    [1, CoBasicCfg.fromJson({
      coId: 1,
      coEnergyTypeId: 1,
      maxBoardCount: 1,
      boardCostPercentage: 50,
      coCategoryId: 1,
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
    getView: () => null,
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

  initialOffsets.forEach((offset, i) => {
    const idx = i + 1
    const p = new Player()
    p.init(makeBaseSerialPlayer(SerialPlayer, { playerIndex: idx, coId: 1, coBoardCostPercentageOffset: offset }), gcData, false)
    p.startRunning(war)
    players.set(idx, p)
  })

  return { war, gcData, players }
}

test('WeaSetPlayerStateExpr and WeaSetPlayerStateSimple protobuf round-trip preserve actCoBoardCostPercentageOffset', async () => {
  const { WeaSetPlayerStateExpr, WeaSetPlayerStateSimple } = await runtime

  const expr = WeaSetPlayerStateExpr.fromJson({
    conPlayerFilter: 'playerIndex == 1',
    actCoBoardCostPercentageOffset: 'coBoardCostPercentageOffset - 10',
  })
  const exprDecoded = WeaSetPlayerStateExpr.decode(expr.encode())
  assert.equal(exprDecoded.getActCoBoardCostPercentageOffset(), 'coBoardCostPercentageOffset - 10')

  const simple = WeaSetPlayerStateSimple.fromJson({
    actCoBoardCostPercentageOffset: { multiplierPct: 100, offset: -20 },
  })
  const simpleDecoded = WeaSetPlayerStateSimple.decode(simple.encode())
  assert.equal(simpleDecoded.getActCoBoardCostPercentageOffset()?.getMultiplierPct(), 100)
  assert.equal(simpleDecoded.getActCoBoardCostPercentageOffset()?.getOffset(), -20)
})

test('ExpressionParsers_Contexts_Player exposes coBoardCostPercentageOffset and resolves player offset', async () => {
  const { SerialPlayer, CoBasicCfg, internal } = await runtime
  const { Player } = internal.Players_Player
  const PlayerContext = internal.ExpressionParsers_Contexts_Player.Player

  assert.equal(PlayerContext.Variables.has('coBoardCostPercentageOffset'), true)
  const varInfo = PlayerContext.Variables.get('coBoardCostPercentageOffset')
  assert.equal(varInfo.resultType, internal.ExpressionParsers_Enums.ResultType.Number)
  assert.equal(varInfo.desc, internal.Lang_TextType.TextType.A1006)

  const { players } = makeFakeWar(Player, SerialPlayer, CoBasicCfg, [15, -30])
  const ctx1 = new PlayerContext(players.get(1))
  const ctx2 = new PlayerContext(players.get(2))
  assert.equal(ctx1.resolveVariable('coBoardCostPercentageOffset', false).num, 15)
  assert.equal(ctx2.resolveVariable('coBoardCostPercentageOffset', false).num, -30)
})

test('SetPlayerStateSimple validates, describes, and applies actCoBoardCostPercentageOffset with clamping', async () => {
  const { WeaSetPlayerStateSimple, SerialPlayer, CoBasicCfg, internal } = await runtime
  const SimpleUtils = internal.WarEvents_Actions_Utils_SetPlayerStateSimple
  const { Player } = internal.Players_Player
  const { war, gcData, players } = makeFakeWar(Player, SerialPlayer, CoBasicCfg, [20, 995])
  const mapSize = { width: 5, height: 5 }

  // All null -> invalid
  assert.equal(SimpleUtils.checkIsValid(WeaSetPlayerStateSimple.fromJson({}), gcData, mapSize, 2), false)

  // Default multiplierPct=100, offset=0 -> invalid
  const defaultAct = WeaSetPlayerStateSimple.fromJson({
    actCoBoardCostPercentageOffset: { multiplierPct: 100, offset: 0 },
  })
  assert.equal(SimpleUtils.checkIsValid(defaultAct, gcData, mapSize, 2), false)
  assert.notEqual(SimpleUtils.getErrorTip(defaultAct, mapSize, 2, gcData), null)

  // Valid actCoBoardCostPercentageOffset alone
  const addTen = WeaSetPlayerStateSimple.fromJson({
    actCoBoardCostPercentageOffset: { multiplierPct: 100, offset: 10 },
  })
  assert.equal(SimpleUtils.checkIsValid(addTen, gcData, mapSize, 2), true)
  assert.equal(SimpleUtils.getErrorTip(addTen, mapSize, 2, gcData), null)
  assert.match(SimpleUtils.getBriefDesc(addTen) ?? '', /CO Board Cost Offset %/)
  assert.match(SimpleUtils.getDetailDesc(addTen) ?? '', /CO Board Cost Offset %/)

  const changed = await SimpleUtils.executeAsLocalWar(addTen, war, true)
  assert.equal(changed.getPlayers()?.has(players.get(1)), true)
  assert.equal(changed.getPlayers()?.has(players.get(2)), true)
  assert.equal(players.get(1).getCoBoardCostPercentageOffset(), 30)
  assert.equal(players.get(1).getCoBoardCostPercentage(), 80)
  assert.equal(players.get(2).getCoBoardCostPercentageOffset(), 1000)
  assert.equal(players.get(2).getCoBoardCostPercentage(), 1050)

  // Negative clamping
  const subLarge = WeaSetPlayerStateSimple.fromJson({
    actCoBoardCostPercentageOffset: { multiplierPct: 100, offset: -5000 },
  })
  await SimpleUtils.executeAsLocalWar(subLarge, war, true)
  assert.equal(players.get(1).getCoBoardCostPercentageOffset(), -1000)
  assert.equal(players.get(1).getCoBoardCostPercentage(), -950)
})

test('SetPlayerStateExpr validates, describes, and applies actCoBoardCostPercentageOffset with floor and clamping', async () => {
  const { WeaSetPlayerStateExpr, SerialPlayer, CoBasicCfg, internal } = await runtime
  const ExprUtils = internal.WarEvents_Actions_Utils_SetPlayerStateExpr
  const { Player } = internal.Players_Player
  const { war, players } = makeFakeWar(Player, SerialPlayer, CoBasicCfg, [10, 0])

  const validExpr = WeaSetPlayerStateExpr.fromJson({
    conPlayerFilter: 'playerIndex == 1',
    actCoBoardCostPercentageOffset: 'coBoardCostPercentageOffset - 25',
  })
  assert.equal(ExprUtils.checkIsValid(validExpr, new Set()), true)
  assert.equal(ExprUtils.getErrorTip(validExpr, new Set()), null)
  assert.match(ExprUtils.getDetailDesc(validExpr) ?? '', /CO Board Cost Offset %: coBoardCostPercentageOffset - 25/)

  const invalidExpr = WeaSetPlayerStateExpr.fromJson({
    conPlayerFilter: 'playerIndex == 1',
    actCoBoardCostPercentageOffset: 'unknownVar + 1',
  })
  assert.equal(ExprUtils.checkIsValid(invalidExpr, new Set()), false)
  assert.notEqual(ExprUtils.getErrorTip(invalidExpr, new Set()), null)

  // Execute validExpr on player 1 only
  const changed1 = await ExprUtils.executeAsLocalWar(validExpr, war, true)
  assert.equal(changed1.getPlayers()?.has(players.get(1)), true)
  assert.equal(changed1.getPlayers()?.has(players.get(2)), false)
  assert.equal(players.get(1).getCoBoardCostPercentageOffset(), -15)
  assert.equal(players.get(1).getCoBoardCostPercentage(), 35)
  assert.equal(players.get(2).getCoBoardCostPercentageOffset(), 0)

  // Negative fractional rounding: -1.2 -> floor -> -2
  const negFraction = WeaSetPlayerStateExpr.fromJson({
    conPlayerFilter: 'playerIndex == 2',
    actCoBoardCostPercentageOffset: '-1.2',
  })
  await ExprUtils.executeAsLocalWar(negFraction, war, true)
  assert.equal(players.get(2).getCoBoardCostPercentageOffset(), -2)
  assert.equal(players.get(2).getCoBoardCostPercentage(), 48)

  // Clamping: 5000 -> 1000, -5000 -> -1000
  await ExprUtils.executeAsLocalWar(WeaSetPlayerStateExpr.fromJson({
    conPlayerFilter: 'playerIndex == 1',
    actCoBoardCostPercentageOffset: '5000',
  }), war, true)
  assert.equal(players.get(1).getCoBoardCostPercentageOffset(), 1000)

  await ExprUtils.executeAsLocalWar(WeaSetPlayerStateExpr.fromJson({
    conPlayerFilter: 'playerIndex == 2',
    actCoBoardCostPercentageOffset: '-5000',
  }), war, true)
  assert.equal(players.get(2).getCoBoardCostPercentageOffset(), -1000)
})

test('AllSkins.json contains actCoBoardCostPercentageOffset controls in both WeaSetPlayerState skins', async () => {
  const { allSkins } = await runtime
  const exprSkinStr = JSON.stringify(allSkins['warEvent/WeaSetPlayerStateExprPanel.exml'])
  const simpleSkinStr = JSON.stringify(allSkins['warEvent/WeaSetPlayerStateSimplePanel.exml'])

  for (const id of [
    '_groupActCoBoardCostPercentageOffset',
    '_btnActCoBoardCostPercentageOffset',
    '_groupModifyActCoBoardCostPercentageOffset',
    '_labelActCoBoardCostPercentageOffset',
  ]) {
    assert.equal(exprSkinStr.includes(`"id":"${id}"`), true, `Expr skin missing ${id}`)
  }

  for (const id of [
    '_btnActCoBoardCostPercentageOffset',
    '_labelActCoBoardCostPercentageOffset',
  ]) {
    assert.equal(simpleSkinStr.includes(`"id":"${id}"`), true, `Simple skin missing ${id}`)
  }
})
