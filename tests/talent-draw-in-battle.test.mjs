import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadInternalModules, loadModules } from './helpers/load-modules.mjs'

const runtime = (async () => {
  const internalModule = await loadInternalModules()
  const internal = await internalModule(fileURLToPath(new URL('../src/internal.ts', import.meta.url)))

  const protoLoader = await loadModules(fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/FullConfig.ts', import.meta.url)))
  const proto = {}
  for (const name of [
    'Config/FullConfig',
    'Config/RogueLikeTalentCfg',
    'Structure/SeedRandomState',
    'WarEvent/WarEventAction',
    'WarEvent/WarEventFullData',
    'WarEvent/WeaAddPlayerTalentDrawExpr',
    'WarEvent/WeaAddPlayerTalentDrawSimple',
    'WarOperation/WoPlayerOpenTalentDraw',
    'WarOperation/WoPlayerClaimTalentDraw',
    'WarSerialization/PlayerAttributeBonus',
    'WarSerialization/SerialPlayer',
  ]) {
    Object.assign(proto, await protoLoader(fileURLToPath(new URL(`../src/proto/schema/CommonProto/${name}.ts`, import.meta.url))))
  }

  const bytes = readFileSync(new URL('../src/assets/resource/config/FullConfigD0000000.bin', import.meta.url))
  const baseGcData = new internal.GameConfigs_GameConfig.GameConfig('D0000000', proto.FullConfig.decode(bytes))
  const commonTextJson = JSON.parse(readFileSync(new URL('../src/lang/CommonText.json', import.meta.url), 'utf8'))
  Object.assign(internal.Lang_CommonText.CommonText, commonTextJson)
  return { internal, ...proto, baseGcData }
})()

function makePlayer(internal, SerialPlayer, gcData, {
  playerIndex = 1,
  teamIndex = 1,
  aliveState = internal.Players_Constants.AliveStateId.Alive,
  userId = 1001,
  coId = 0,
  coCurrentEnergy = 0,
  bonus = undefined,
  ownedTalentArray = [],
  pendingTalentDrawTicketArray = [],
  activeTalentDraw = null,
  fogActive = false,
  fullFreeInfo = false,
  warOverride = null,
} = {}) {
  const player = new internal.Players_Player.Player()
  player.init(SerialPlayer.fromJson({
    playerIndex,
    fund: 1000,
    hasVotedForDraw: false,
    aliveState,
    restTimeToBoot: 0,
    coUsingSkillType: internal.CoSkills_Constants.SkillTypeId.Passive,
    coIsDestroyedInTurn: false,
    unitAndTileSkinId: playerIndex,
    userId,
    coId,
    coCurrentEnergy,
    coPowerActivatedCount: 0,
    watchRequestSrcUserIdArray: [],
    watchOngoingSrcUserIdArray: [],
    markedGridArray: [],
    hiddenGridMarkTypeIdArray: [],
    isSkipTurn: false,
    deprecatedMarkedGridIdArray: [],
    playerAttributeBonus: bonus,
    ownedTalentArray,
    pendingTalentDrawTicketArray,
    activeTalentDraw,
  }), gcData, false)
  player.getTeamIndex = () => teamIndex
  const warStub = warOverride ?? {
    getFogMap: () => ({ checkHasFogCurrently: () => fogActive }),
    getPlayerManager: () => ({ getWatcherTeamIndexesForSelf: () => new Set([1]) }),
    getShouldSerializeFullInfoForFreeModeGames: () => fullFreeInfo,
    getGcData: () => gcData,
    getView: () => null,
  }
  player.startRunning(warStub)
  return player
}

function makeRng(internal, SeedRandomState, seedText = 'seed-in-battle-draw') {
  const stateJson = new internal.RandomNumbers_SeedRandom.Generator(seedText).state()
  const state = SeedRandomState.fromJson(stateJson)
  const mgr = new internal.RandomNumbers_Manager.Manager()
  mgr.init({ initialState: state, currentState: state })
  return mgr
}

function makeUnifiedWar(internal, gcData, {
  players,
  tiles = [],
  units = [],
  playerInTurnIndex = 1,
  turnPhaseCode = internal.Turns_Constants.PhaseCode.Main,
  warType = internal.WarTypes_Constants.WarTypeId.McwStd,
  rng = null,
  asReplay = false,
} = {}) {
  let visibilityUpdated = 0
  const base = asReplay ? Object.create(internal.ReplayWar_Model_RwWar.RwWar.prototype) : {}
  Object.assign(base, {
    getGcData: () => gcData,
    getWarType: () => warType,
    getTurnPhaseCode: () => turnPhaseCode,
    getRandomNumberManager: () => rng,
    getPlayer: idx => players.find(p => p.getPlayerIndex() === idx) ?? null,
    getPlayerInTurn: () => players.find(p => p.getPlayerIndex() === playerInTurnIndex) ?? null,
    getPlayerManager: () => ({
      getAllPlayers: (includeNeutral = true) =>
        includeNeutral ? players : players.filter(p => !p.checkIsNeutral()),
    }),
    getTileMap: () => ({
      generateAllTileAppearanceInfos: () => [],
      getAllTiles: () => tiles,
    }),
    getVisibleThingsForEachTeam: () => new Map(),
    getUnitMap: () => ({
      getAllUnitsOnMap: () => units,
      getAllUnits: () => units,
    }),
    updateTilesAndUnitsOnVisibilityChanged: () => { visibilityUpdated += 1 },
    getVisibilityUpdatedCount: () => visibilityUpdated,
  })
  return base
}

test('WeaAddPlayerTalentDrawSimple validates required fields, grants tickets to all players when unfiltered, and respects conPlayerFilter', async () => {
  const { internal, SerialPlayer, WeaAddPlayerTalentDrawSimple, baseGcData } = await runtime
  const utils = internal.WarEvents_Actions_Utils_AddPlayerTalentDrawSimple
  const { AliveStateId } = internal.Players_Constants
  const mapSize = { width: 10, height: 10 }

  const valid = utils.createDefault()
  assert.equal(internal.Players_Constants.TalentDraw.DefaultUnusedDrawScore, 100)
  assert.equal(valid.getActUnusedDrawScore(), 100)
  assert.equal(valid.getActUnusedDrawScore(), internal.Players_Constants.TalentDraw.DefaultUnusedDrawScore)
  assert.equal(utils.checkIsValid(valid, baseGcData, mapSize, 4), true)
  assert.equal(utils.getErrorTip(valid, mapSize, 4, baseGcData), null)

  assert.equal(utils.checkIsValid(WeaAddPlayerTalentDrawSimple.fromJson({
    actChoiceCount: 3,
    actDrawCount: 1,
    actRarityWeightMultipliers: [80, 70, 50, 25, 10],
    actUnusedDrawScore: 0,
  }), baseGcData, mapSize, 4), true)

  assert.equal(utils.checkIsValid(WeaAddPlayerTalentDrawSimple.fromJson({
    actChoiceCount: 3,
    actDrawCount: 1,
    actRarityWeightMultipliers: [80, 70, 50, 25, 10],
    actUnusedDrawScore: -1,
  }), baseGcData, mapSize, 4), false)

  assert.equal(utils.checkIsValid(WeaAddPlayerTalentDrawSimple.fromJson({
    actChoiceCount: 3,
    actDrawCount: 1,
    actRarityWeightMultipliers: [80, 70, 50, 25, 10],
    actUnusedDrawScore: internal.Players_Constants.TalentDraw.MaxUnusedDrawScore + 1,
  }), baseGcData, mapSize, 4), false)

  assert.equal(utils.checkIsValid(WeaAddPlayerTalentDrawSimple.fromJson({
    actChoiceCount: 0,
    actDrawCount: 1,
    actRarityWeightMultipliers: [80, 70, 50, 25, 10],
  }), baseGcData, mapSize, 4), false)

  assert.equal(utils.checkIsValid(WeaAddPlayerTalentDrawSimple.fromJson({
    actChoiceCount: 3,
    actDrawCount: 11,
    actRarityWeightMultipliers: [80, 70, 50, 25, 10],
  }), baseGcData, mapSize, 4), false)

  assert.equal(utils.checkIsValid(WeaAddPlayerTalentDrawSimple.fromJson({
    actChoiceCount: 3,
    actDrawCount: 1,
    actRarityWeightMultipliers: [0, 0, 0, 0, 0],
  }), baseGcData, mapSize, 4), false)

  assert.equal(utils.checkIsValid(WeaAddPlayerTalentDrawSimple.fromJson({
    actChoiceCount: 3,
    actDrawCount: 1,
    actRarityWeightMultipliers: [80, 70, 50, 25],
  }), baseGcData, mapSize, 4), false)

  const p0Neutral = makePlayer(internal, SerialPlayer, baseGcData, { playerIndex: 0, userId: null })
  const p1Human = makePlayer(internal, SerialPlayer, baseGcData, { playerIndex: 1, userId: 1001, coId: 0 })
  const p2AiNoCo = makePlayer(internal, SerialPlayer, baseGcData, { playerIndex: 2, userId: null, coId: 0 })
  const p3Dead = makePlayer(internal, SerialPlayer, baseGcData, { playerIndex: 3, userId: 1003, aliveState: AliveStateId.Dead })
  const war = makeUnifiedWar(internal, baseGcData, { players: [p0Neutral, p1Human, p2AiNoCo, p3Dead] })

  await utils.executeAsLocalWar(WeaAddPlayerTalentDrawSimple.fromJson({
    actChoiceCount: 4,
    actDrawCount: 2,
    actRarityWeightMultipliers: [100, 75, 45, 15, 5],
    actUnusedDrawScore: 450,
  }), war, false)

  assert.equal(p0Neutral.getPendingTalentDrawTicketArray().length, 2)
  assert.equal(p3Dead.getPendingTalentDrawTicketArray().length, 2)
  assert.equal(p1Human.getPendingTalentDrawTicketArray().length, 2)
  assert.equal(p2AiNoCo.getPendingTalentDrawTicketArray().length, 2)
  assert.equal(p1Human.getPendingTalentDrawTicketArray()[0].getChoiceCount(), 4)
  assert.equal(p1Human.getPendingTalentDrawTicketArray()[0].getUnusedScore(), 450)
  assert.equal(p1Human.getPendingTalentDrawTicketArray()[1].getUnusedScore(), 450)
  assert.deepEqual([...p1Human.getPendingTalentDrawTicketArray()[0].getRarityWeightMultipliers()], [100, 75, 45, 15, 5])

  // Respect conPlayerFilter when specified
  const filteredAction = WeaAddPlayerTalentDrawSimple.fromJson({
    conPlayerFilter: {
      conPlayerIndex: { valueArray: [0], isOneOf: false },
      conAliveState: { valueArray: [AliveStateId.Alive], isOneOf: true },
    },
    actChoiceCount: 3,
    actDrawCount: 1,
    actRarityWeightMultipliers: [80, 70, 50, 25, 10],
    actUnusedDrawScore: 300,
  })
  assert.equal(utils.checkIsValid(filteredAction, baseGcData, mapSize, 4), true)
  await utils.executeAsLocalWar(filteredAction, war, false)
  assert.equal(p0Neutral.getPendingTalentDrawTicketArray().length, 2)
  assert.equal(p3Dead.getPendingTalentDrawTicketArray().length, 2)
  assert.equal(p1Human.getPendingTalentDrawTicketArray().length, 3)
  assert.equal(p2AiNoCo.getPendingTalentDrawTicketArray().length, 3)

  // Enforce FIFO cap = 50
  for (let i = 0; i < 6; ++i) {
    p1Human.enqueueTalentDrawTickets(3, [80, 70, 50, 25, 10], 10, 300, false)
  }
  assert.equal(p1Human.getPendingTalentDrawTicketArray().length, internal.Players_Constants.TalentDraw.MaxPendingTicketsCount)
})

test('WeaAddPlayerTalentDrawSimple validates and applies conUnitFilter, conUnitComparator, conTileFilter, and conTileComparator', async () => {
  const { internal, SerialPlayer, WeaAddPlayerTalentDrawSimple, baseGcData } = await runtime
  const utils = internal.WarEvents_Actions_Utils_AddPlayerTalentDrawSimple
  const { ComparatorId } = internal.ValueAndComparators_Constants
  const mapSize = { width: 10, height: 10 }
  const allUnitTypes = baseGcData.getAllUnitTypeArray()
  const unitTypeA = allUnitTypes[0]
  const unitTypeB = allUnitTypes[1]
  const allTileTypes = baseGcData.getAllTileTypeArray()
  const tileTypeA = allTileTypes[0]
  const tileTypeB = allTileTypes[1]
  const baseAct = {
    actChoiceCount: 3,
    actDrawCount: 1,
    actRarityWeightMultipliers: [80, 70, 50, 25, 10],
    actUnusedDrawScore: 300,
  }

  // Filter without comparator is invalid
  assert.equal(utils.checkIsValid(WeaAddPlayerTalentDrawSimple.fromJson({
    ...baseAct,
    conUnitFilter: { conUnitType: { valueArray: [unitTypeA], isOneOf: true } },
  }), baseGcData, mapSize, 4), false)
  assert.equal(utils.checkIsValid(WeaAddPlayerTalentDrawSimple.fromJson({
    ...baseAct,
    conTileFilter: { conTileType: { valueArray: [tileTypeA], isOneOf: true } },
  }), baseGcData, mapSize, 4), false)

  // Invalid comparator ID is rejected
  assert.equal(utils.checkIsValid(WeaAddPlayerTalentDrawSimple.fromJson({
    ...baseAct,
    conUnitComparator: { comparator: 9999, value: 1 },
  }), baseGcData, mapSize, 4), false)
  assert.equal(utils.checkIsValid(WeaAddPlayerTalentDrawSimple.fromJson({
    ...baseAct,
    conTileComparator: { comparator: 9999, value: 1 },
  }), baseGcData, mapSize, 4), false)

  // Comparator without filter is valid
  const unitCompOnly = WeaAddPlayerTalentDrawSimple.fromJson({
    ...baseAct,
    conUnitComparator: { comparator: ComparatorId.NotLessThan, value: 2 },
  })
  assert.equal(utils.checkIsValid(unitCompOnly, baseGcData, mapSize, 4), true)
  const descUnitOnly = utils.getDetailDesc(unitCompOnly)
  assert.ok(descUnitOnly && !descUnitOnly.includes(internal.Lang_Utils.getText(internal.Lang_TextType.TextType.A0944)))
  assert.ok(descUnitOnly.includes(internal.Lang_Utils.getText(internal.Lang_TextType.TextType.B1404)))

  // Comparator with filter is valid
  const tileCompWithFilter = WeaAddPlayerTalentDrawSimple.fromJson({
    ...baseAct,
    conTileFilter: { conTileType: { valueArray: [tileTypeA], isOneOf: true } },
    conTileComparator: { comparator: ComparatorId.EqualTo, value: 1 },
  })
  assert.equal(utils.checkIsValid(tileCompWithFilter, baseGcData, mapSize, 4), true)
  const descTileWithFilter = utils.getDetailDesc(tileCompWithFilter)
  assert.ok(descTileWithFilter && descTileWithFilter.includes(internal.Lang_Utils.getText(internal.Lang_TextType.TextType.B1407)))

  // Proto encode/decode round-trip preserves all 4 new condition fields
  const roundTrip = WeaAddPlayerTalentDrawSimple.decode(WeaAddPlayerTalentDrawSimple.fromJson({
    ...baseAct,
    conUnitFilter: { conUnitType: { valueArray: [unitTypeA], isOneOf: true } },
    conUnitComparator: { comparator: ComparatorId.NotLessThan, value: 2 },
    conTileFilter: { conTileType: { valueArray: [tileTypeA], isOneOf: true } },
    conTileComparator: { comparator: ComparatorId.EqualTo, value: 1 },
  }).encode())
  assert.equal(utils.checkIsValid(roundTrip, baseGcData, mapSize, 4), true)
  assert.equal(roundTrip.getConUnitComparator()?.getValue(), 2)
  assert.equal(roundTrip.getConTileComparator()?.getValue(), 1)
  assert.deepEqual([...(roundTrip.getConUnitFilter()?.getConUnitType()?.getValueArray() ?? [])], [unitTypeA])
  assert.deepEqual([...(roundTrip.getConTileFilter()?.getConTileType()?.getValueArray() ?? [])], [tileTypeA])

  // Execution filtering by owned units and owned tiles
  const p1 = makePlayer(internal, SerialPlayer, baseGcData, { playerIndex: 1, userId: 1001 })
  const p2 = makePlayer(internal, SerialPlayer, baseGcData, { playerIndex: 2, userId: 1002 })
  const p3 = makePlayer(internal, SerialPlayer, baseGcData, { playerIndex: 3, userId: 1003 })
  const units = [
    { getPlayerIndex: () => 1, getUnitTypeId: () => unitTypeA },
    { getPlayerIndex: () => 1, getUnitTypeId: () => unitTypeB },
    { getPlayerIndex: () => 2, getUnitTypeId: () => unitTypeA },
    { getPlayerIndex: () => 2, getUnitTypeId: () => unitTypeA },
    { getPlayerIndex: () => 3, getUnitTypeId: () => unitTypeB },
  ]
  const tiles = [
    { getPlayerIndex: () => 1, getTileTypeId: () => tileTypeA },
    { getPlayerIndex: () => 1, getTileTypeId: () => tileTypeB },
    { getPlayerIndex: () => 2, getTileTypeId: () => tileTypeB },
    { getPlayerIndex: () => 3, getTileTypeId: () => tileTypeA },
  ]
  const war = makeUnifiedWar(internal, baseGcData, { players: [p1, p2, p3], units, tiles })

  // All owned units >= 2 -> matches p1 (2) and p2 (2), excludes p3 (1)
  await utils.executeAsLocalWar(unitCompOnly, war, false)
  assert.equal(p1.getPendingTalentDrawTicketArray().length, 1)
  assert.equal(p2.getPendingTalentDrawTicketArray().length, 1)
  assert.equal(p3.getPendingTalentDrawTicketArray().length, 0)

  // Filtered units (unitTypeA) >= 2 -> matches only p2 (2), excludes p1 (1) and p3 (0)
  await utils.executeAsLocalWar(WeaAddPlayerTalentDrawSimple.fromJson({
    ...baseAct,
    conUnitFilter: { conUnitType: { valueArray: [unitTypeA], isOneOf: true } },
    conUnitComparator: { comparator: ComparatorId.NotLessThan, value: 2 },
  }), war, false)
  assert.equal(p1.getPendingTalentDrawTicketArray().length, 1)
  assert.equal(p2.getPendingTalentDrawTicketArray().length, 2)
  assert.equal(p3.getPendingTalentDrawTicketArray().length, 0)

  // Filtered tiles (tileTypeA) == 1 -> matches p1 (1) and p3 (1), excludes p2 (0)
  await utils.executeAsLocalWar(tileCompWithFilter, war, false)
  assert.equal(p1.getPendingTalentDrawTicketArray().length, 2)
  assert.equal(p2.getPendingTalentDrawTicketArray().length, 2)
  assert.equal(p3.getPendingTalentDrawTicketArray().length, 1)

  // Combined: all owned tiles >= 2 AND conPlayerFilter (playerIndex != 2) -> matches only p1
  await utils.executeAsLocalWar(WeaAddPlayerTalentDrawSimple.fromJson({
    ...baseAct,
    conPlayerFilter: { conPlayerIndex: { valueArray: [2], isOneOf: false } },
    conTileComparator: { comparator: ComparatorId.NotLessThan, value: 2 },
  }), war, false)
  assert.equal(p1.getPendingTalentDrawTicketArray().length, 3)
  assert.equal(p2.getPendingTalentDrawTicketArray().length, 2)
  assert.equal(p3.getPendingTalentDrawTicketArray().length, 1)
})

test('Plan B Open/Claim flow, reviser guards, and empty eligible pool protection', async () => {
  const { internal, SerialPlayer, SeedRandomState, WoPlayerOpenTalentDraw, WoPlayerClaimTalentDraw, RogueLikeTalentCfg, baseGcData } = await runtime
  // Check whether D0000000 has enabled talents; if fewer than 3 universal talents exist, seed deterministic talents for unit test
  const universalCount = baseGcData.getAllRogueLikeTalentCfgArray().filter(t => t.getIsEnabled() && t.getBaseWeight() > 0 && t.getCoEnergyTypeId() === 0 && t.getConMinCoZoneRadius() == null && t.getConMaxCoZoneRadius() == null).length
  if (universalCount < 3) {
    for (let id = 8801; id <= 8805; ++id) {
      baseGcData._rogueLikeTalentCfgDict.set(id, RogueLikeTalentCfg.fromJson({
        talentId: id,
        rarity: 1,
        baseWeight: 100,
        isEnabled: true,
        coMaxBoardCountOffset: 1,
      }))
    }
  }
  const openReviser = internal.WarOperations_Revisers_Utils_PlayerOpenTalentDraw
  const claimReviser = internal.WarOperations_Revisers_Utils_PlayerClaimTalentDraw
  const openExec = internal.WarOperations_Executors_Utils_PlayerOpenTalentDraw
  const claimExec = internal.WarOperations_Executors_Utils_PlayerClaimTalentDraw

  const p1 = makePlayer(internal, SerialPlayer, baseGcData, {
    playerIndex: 1,
    userId: 1001,
    pendingTalentDrawTicketArray: [
      { choiceCount: 3, rarityWeightMultipliers: [80, 70, 50, 25, 10], unusedScore: 420 },
      { choiceCount: 2, rarityWeightMultipliers: [100, 75, 45, 15, 5], unusedScore: 210 },
    ],
  })
  const rng = makeRng(internal, SeedRandomState, 'plan-b-seed')
  const war = makeUnifiedWar(internal, baseGcData, { players: [p1], rng })

  // Wrong phase rejected
  war.getTurnPhaseCode = () => internal.Turns_Constants.PhaseCode.WaitBeginTurn
  assert.notEqual(openReviser.revise(war, WoPlayerOpenTalentDraw.fromJson({ recordedOfferedTalentIdArray: [] }), 1001).errorCode, 0)
  war.getTurnPhaseCode = () => internal.Turns_Constants.PhaseCode.Main

  // Wrong userId rejected
  assert.notEqual(openReviser.revise(war, WoPlayerOpenTalentDraw.fromJson({ recordedOfferedTalentIdArray: [] }), 9999).errorCode, 0)

  // Valid Open pops first FIFO ticket, writes active offers
  assert.equal(openReviser.revise(war, WoPlayerOpenTalentDraw.fromJson({ recordedOfferedTalentIdArray: [] }), 1001).errorCode, 0)
  await openExec.executeAsUnifiedWar(war, WoPlayerOpenTalentDraw.fromJson({ recordedOfferedTalentIdArray: [] }), true)
  const offers = p1.getActiveTalentDraw()?.getOfferArray() ?? []
  assert.equal(offers.length, 3)
  assert.equal(p1.getActiveTalentDraw()?.getUnusedScore(), 420)
  assert.equal(p1.getPendingTalentDrawTicketArray().length, 1)

  // Duplicate Open while active offer exists is rejected
  assert.notEqual(openReviser.revise(war, WoPlayerOpenTalentDraw.fromJson({ recordedOfferedTalentIdArray: [] }), 1001).errorCode, 0)

  // Claim non-offered talent rejected
  assert.notEqual(claimReviser.revise(war, WoPlayerClaimTalentDraw.fromJson({ talentId: 999999 }), 1001).errorCode, 0)

  // Claim offered[0] clears active offer and applies talent
  const chosenId = offers[0]
  assert.equal(claimReviser.revise(war, WoPlayerClaimTalentDraw.fromJson({ talentId: chosenId }), 1001).errorCode, 0)
  await claimExec.executeAsUnifiedWar(war, WoPlayerClaimTalentDraw.fromJson({ talentId: chosenId }), true)
  assert.equal(p1.getActiveTalentDraw(), null)
  assert.equal(p1.getSkippedTalentDrawScore(), 0)
  assert.equal(p1.getOwnedTalentArray().find(v => v.getTalentId() === chosenId)?.getCount(), 1)

  // Second ticket: Open then Skip (talentId = 0) accumulates skippedTalentDrawScore
  assert.equal(openReviser.revise(war, WoPlayerOpenTalentDraw.fromJson({ recordedOfferedTalentIdArray: [] }), 1001).errorCode, 0)
  await openExec.executeAsUnifiedWar(war, WoPlayerOpenTalentDraw.fromJson({ recordedOfferedTalentIdArray: [] }), true)
  assert.equal(p1.getActiveTalentDraw()?.getOfferArray().length, 2)
  assert.equal(p1.getActiveTalentDraw()?.getUnusedScore(), 210)
  assert.equal(claimReviser.revise(war, WoPlayerClaimTalentDraw.fromJson({ talentId: 0 }), 1001).errorCode, 0)
  await claimExec.executeAsUnifiedWar(war, WoPlayerClaimTalentDraw.fromJson({ talentId: 0 }), true)
  assert.equal(p1.getActiveTalentDraw(), null)
  assert.equal(p1.getSkippedTalentDrawScore(), 210)
  assert.equal(p1.getOwnedTalentArray().length, 1)

  // Another skip accumulates onto skippedTalentDrawScore and round-trips through SerialPlayer serialization
  p1.enqueueTalentDrawTickets(2, [80, 70, 50, 25, 10], 1, 150, false)
  await openExec.executeAsUnifiedWar(war, WoPlayerOpenTalentDraw.fromJson({ recordedOfferedTalentIdArray: [] }), true)
  await claimExec.executeAsUnifiedWar(war, WoPlayerClaimTalentDraw.fromJson({ talentId: 0 }), true)
  assert.equal(p1.getSkippedTalentDrawScore(), 360)
  assert.equal(SerialPlayer.decode(p1.serialize().encode()).getSkippedTalentDrawScore(), 360)
  assert.equal(p1.serializeForTeamIndexes(new Set([1])).getSkippedTalentDrawScore(), 360)
  assert.equal(p1.serializeForCreateSfw().getSkippedTalentDrawScore(), 360)
  assert.equal(p1.serializeForCreateMfr().getSkippedTalentDrawScore(), 360)

  // Queue empty -> Open rejected
  assert.notEqual(openReviser.revise(war, WoPlayerOpenTalentDraw.fromJson({ recordedOfferedTalentIdArray: [] }), 1001).errorCode, 0)

  // Empty eligible pool -> rejected without consuming ticket
  p1.enqueueTalentDrawTickets(3, [0, 0, 0, 0, 0], 1, 300, false)
  assert.notEqual(openReviser.revise(war, WoPlayerOpenTalentDraw.fromJson({ recordedOfferedTalentIdArray: [] }), 1001).errorCode, 0)
  assert.equal(p1.getPendingTalentDrawTicketArray().length, 1)
})

test('Incremental PlayerAttributeBonus preserves event bonuses, enforces AdditionalCoSkillIdList limit, and does not clamp energy', async () => {
  const { internal, SerialPlayer, RogueLikeTalentCfg, baseGcData } = await runtime
  const skillId = baseGcData.getRawConfig().getCoSkill()[0].getSkillId()
  const coId = baseGcData.getRawConfig().getCoBasic().find(c => c.getCoEnergyTypeId() === internal.Cos_Constants.EnergyTypeId.Trilogy)?.getCoId() ?? 1

  const tEnergyAndBoard = RogueLikeTalentCfg.fromJson({
    talentId: 9901,
    isEnabled: true,
    baseWeight: 100,
    coMaxBoardCountOffset: 2,
    copOverridingBaseEnergy: 10000,
    additionalPassiveSkillIdList: [skillId],
  })
  baseGcData._rogueLikeTalentCfgDict.set(9901, tEnergyAndBoard)

  const preExistingSkills = new Array(99).fill(skillId)
  const p1 = makePlayer(internal, SerialPlayer, baseGcData, {
    playerIndex: 1,
    coId,
    coCurrentEnergy: 95000,
    bonus: {
      coMaxBoardCountOffset: 5,
      coBoardCostPercentageOffset: 0,
      coZoneRadiusOffset: 1,
      additionalPassiveSkillIdList: preExistingSkills,
      additionalCopSkillIdList: [],
      additionalScopSkillIdList: [],
    },
  })

  // Before claim: 99 passive skills => adding 1 more (total 100) allowed!
  assert.equal(internal.RogueLike_Utils.checkWouldExceedAdditionalCoSkillLimitByCounts(
    p1.getAdditionalPassiveSkillIdList().length,
    0,
    0,
    tEnergyAndBoard,
  ), false)

  p1.addOwnedTalentAndApplyBonus(9901, baseGcData, false)

  // Event bonuses preserved + talent offset added
  assert.equal(p1.getCoMaxBoardCountOffset(), 7)
  assert.equal(p1.getCoZoneRadiusOffset(), 1)
  assert.equal(p1.getAdditionalPassiveSkillIdList().length, 100)
  // Energy is NOT clamped even if overriding energy dropped max energy
  assert.equal(p1.getCoCurrentEnergy(), 95000)

  // Now at 100 passive skills => adding another passive skill talent must be rejected
  assert.equal(internal.RogueLike_Utils.checkWouldExceedAdditionalCoSkillLimitByCounts(
    p1.getAdditionalPassiveSkillIdList().length,
    0,
    0,
    tEnergyAndBoard,
  ), true)
})

test('serializeForTeamIndexes, serializeForCreateSfw, and serializeForCreateMfr expose activeTalentDraw across teams', async () => {
  const { internal, SerialPlayer, baseGcData } = await runtime
  const pEnemy = makePlayer(internal, SerialPlayer, baseGcData, {
    playerIndex: 2,
    teamIndex: 2,
    activeTalentDraw: { offerArray: [1, 2, 3], unusedScore: 350 },
    fullFreeInfo: false,
  })
  const pAlly = makePlayer(internal, SerialPlayer, baseGcData, {
    playerIndex: 1,
    teamIndex: 1,
    activeTalentDraw: { offerArray: [4, 5], unusedScore: 275 },
  })

  const serializedForTeam1 = pEnemy.serializeForTeamIndexes(new Set([1]))
  assert.deepEqual([...(serializedForTeam1.getActiveTalentDraw()?.getOfferArray() ?? [])], [1, 2, 3])
  assert.equal(serializedForTeam1.getActiveTalentDraw()?.getUnusedScore(), 350)

  const serializedForTeam2 = pEnemy.serializeForTeamIndexes(new Set([2]))
  assert.deepEqual([...(serializedForTeam2.getActiveTalentDraw()?.getOfferArray() ?? [])], [1, 2, 3])
  assert.equal(serializedForTeam2.getActiveTalentDraw()?.getUnusedScore(), 350)

  const allyTeam1 = pAlly.serializeForTeamIndexes(new Set([1]))
  assert.deepEqual([...(allyTeam1.getActiveTalentDraw()?.getOfferArray() ?? [])], [4, 5])
  assert.equal(allyTeam1.getActiveTalentDraw()?.getUnusedScore(), 275)

  const sfwEnemy = pEnemy.serializeForCreateSfw()
  assert.deepEqual([...(sfwEnemy.getActiveTalentDraw()?.getOfferArray() ?? [])], [1, 2, 3])
  assert.equal(sfwEnemy.getActiveTalentDraw()?.getUnusedScore(), 350)

  const mfrEnemy = pEnemy.serializeForCreateMfr()
  assert.deepEqual([...(mfrEnemy.getActiveTalentDraw()?.getOfferArray() ?? [])], [1, 2, 3])
  assert.equal(mfrEnemy.getActiveTalentDraw()?.getUnusedScore(), 350)

  // Empty offerArray in ActiveTalentDraw is normalized to null on init and serialization
  const pEmptyActive = makePlayer(internal, SerialPlayer, baseGcData, {
    playerIndex: 3,
    teamIndex: 1,
    activeTalentDraw: { offerArray: [], unusedScore: 999 },
  })
  assert.equal(pEmptyActive.getActiveTalentDraw(), null)
  assert.equal(pEmptyActive.serialize().getActiveTalentDraw(), null)
})

test('RwWar replay immunity uses recordedOfferedTalentIdArray even when config pool changes, and advances RNG once', async () => {
  const { internal, SerialPlayer, SeedRandomState, WoPlayerOpenTalentDraw, baseGcData } = await runtime
  const openExec = internal.WarOperations_Executors_Utils_PlayerOpenTalentDraw

  const baselineRng = makeRng(internal, SeedRandomState, 'replay-immunity-seed')
  baselineRng.getAndTickNextNumber()
  const expectedStateAfterOneTick = baselineRng.getSeedRandomCurrentStateJson()

  const replayRng = makeRng(internal, SeedRandomState, 'replay-immunity-seed')
  const recordedOffers = [999111, 999222, 999333] // IDs not in current config
  const p1 = makePlayer(internal, SerialPlayer, baseGcData, {
    playerIndex: 1,
    pendingTalentDrawTicketArray: [
      { choiceCount: 3, rarityWeightMultipliers: [80, 70, 50, 25, 10] },
    ],
  })
  const replayWar = makeUnifiedWar(internal, baseGcData, {
    players: [p1],
    rng: replayRng,
    asReplay: true,
  })

  await openExec.executeAsUnifiedWar(
    replayWar,
    WoPlayerOpenTalentDraw.fromJson({ recordedOfferedTalentIdArray: recordedOffers }),
    true,
  )

  assert.deepEqual([...(p1.getActiveTalentDraw()?.getOfferArray() ?? [])], recordedOffers)
  assert.deepEqual(
    JSON.parse(JSON.stringify(replayRng.getSeedRandomCurrentStateJson())),
    JSON.parse(JSON.stringify(expectedStateAfterOneTick)),
  )
})

test('RLW claim in-battle talent applies only to playerInTurn and does not modify other players', async () => {
  const { internal, SerialPlayer, WoPlayerClaimTalentDraw, RogueLikeTalentCfg, baseGcData } = await runtime
  const claimExec = internal.WarOperations_Executors_Utils_PlayerClaimTalentDraw

  baseGcData._rogueLikeTalentCfgDict.set(9902, RogueLikeTalentCfg.fromJson({
    talentId: 9902,
    isEnabled: true,
    baseWeight: 100,
    coZoneRadiusOffset: 1,
  }))

  const p1 = makePlayer(internal, SerialPlayer, baseGcData, {
    playerIndex: 1,
    userId: 5001,
    activeTalentDraw: { offerArray: [9902], unusedScore: 0 },
  })
  const p2Other = makePlayer(internal, SerialPlayer, baseGcData, {
    playerIndex: 2,
    userId: 5001,
  })
  const p3Ai = makePlayer(internal, SerialPlayer, baseGcData, {
    playerIndex: 3,
    userId: null,
  })
  const war = makeUnifiedWar(internal, baseGcData, {
    players: [p1, p2Other, p3Ai],
    warType: internal.WarTypes_Constants.WarTypeId.RlwStd,
  })

  await claimExec.executeAsUnifiedWar(war, WoPlayerClaimTalentDraw.fromJson({ talentId: 9902 }), true)

  assert.equal(p1.getOwnedTalentArray().find(v => v.getTalentId() === 9902)?.getCount(), 1)
  assert.equal(p1.getCoZoneRadiusOffset(), 1)
  assert.equal(p2Other.getOwnedTalentArray().length, 0)
  assert.equal(p2Other.getCoZoneRadiusOffset(), 0)
  assert.equal(p3Ai.getOwnedTalentArray().length, 0)
})

test('WeaAddPlayerTalentDrawExpr validates expressions, custom counters, and integrates with WarEvents_Actions_Utils_Common', async () => {
  const { internal, WarEventAction, WarEventFullData, WeaAddPlayerTalentDrawExpr, baseGcData } = await runtime
  const exprUtils = internal.WarEvents_Actions_Utils_AddPlayerTalentDrawExpr
  const commonUtils = internal.WarEvents_Actions_Utils_Common
  const { ActionTypeId } = internal.WarEvents_Actions_Constants_Common
  const customCounterNameSet = new Set(['bonusDraws'])

  assert.equal(exprUtils.checkIsValid(null, customCounterNameSet), false)
  assert.equal(exprUtils.checkIsValid(WeaAddPlayerTalentDrawExpr.fromJson({}), customCounterNameSet), false)

  const minimalValid = WeaAddPlayerTalentDrawExpr.fromJson({ conPlayerFilter: '1' })
  assert.equal(exprUtils.checkIsValid(minimalValid, customCounterNameSet), true)
  assert.equal(exprUtils.getErrorTip(minimalValid, customCounterNameSet), null)
  assert.equal(exprUtils.getBriefDesc(minimalValid)?.includes('1'), true)
  assert.equal(exprUtils.getDetailDesc(minimalValid)?.includes('\n'), false)

  const withCustomCounter = WeaAddPlayerTalentDrawExpr.fromJson({
    conPlayerFilter: 'playerIndex == 1',
    actChoiceCount: '3',
    actDrawCount: 'cc_bonusDraws',
    actRarityWeightMultipliers: 'array(80, 70, 50, 25, 10)',
    actUnusedDrawScore: '300',
  })
  assert.equal(exprUtils.checkIsValid(withCustomCounter, customCounterNameSet), true)
  assert.equal(exprUtils.getErrorTip(withCustomCounter, customCounterNameSet), null)
  assert.equal(exprUtils.checkIsValid(withCustomCounter, new Set()), false)
  assert.equal(exprUtils.getDetailDesc(withCustomCounter)?.includes('\n'), true)

  // Type mismatch: NumberArray field given a Number, and Number field given a NumberArray
  assert.equal(exprUtils.checkIsValid(WeaAddPlayerTalentDrawExpr.fromJson({
    conPlayerFilter: '1',
    actRarityWeightMultipliers: '80',
  }), customCounterNameSet), false)
  assert.equal(exprUtils.checkIsValid(WeaAddPlayerTalentDrawExpr.fromJson({
    conPlayerFilter: '1',
    actChoiceCount: 'array(1, 2, 3)',
  }), customCounterNameSet), false)
  assert.equal(exprUtils.checkIsValid(WeaAddPlayerTalentDrawExpr.fromJson({
    conPlayerFilter: '1 +',
  }), customCounterNameSet), false)

  const action = WarEventAction.fromJson({ WeaCommonData: { actionId: 1 } })
  commonUtils.resetAction(action, ActionTypeId.AddPlayerTalentDrawExpr, baseGcData)
  assert.equal(commonUtils.getActionTypeId(action), ActionTypeId.AddPlayerTalentDrawExpr)
  assert.equal(commonUtils.checkIsValidWarEventAction({
    action,
    mapSize: { width: 10, height: 10 },
    gameConfig: baseGcData,
    playersCountUnneutral: 2,
    customCounterNameSet,
  }), false)

  action.setWeaAddPlayerTalentDrawExpr(withCustomCounter)
  assert.equal(commonUtils.checkIsValidWarEventAction({
    action,
    mapSize: { width: 10, height: 10 },
    gameConfig: baseGcData,
    playersCountUnneutral: 2,
    customCounterNameSet,
  }), true)
  assert.equal(
    commonUtils.getErrorTipForAction(
      WarEventFullData.fromJson({ customCounterNameArray: [{ id: 1, name: 'bonusDraws' }] }),
      action,
      {
        getGcData: () => baseGcData,
        getTileMap: () => ({ getMapSize: () => ({ width: 10, height: 10 }) }),
        getPlayersCountUnneutral: () => 2,
      },
    ),
    null,
  )
  assert.equal(typeof commonUtils.getBriefDescForAction(action, baseGcData), 'string')
  assert.equal(typeof commonUtils.getDetailDescForAction(action, baseGcData), 'string')
})

test('WeaAddPlayerTalentDrawExpr executeAsLocalWar evaluates per-player expressions, defaults, clamping, and skips invalid runtime results', async () => {
  const { internal, SerialPlayer, WeaAddPlayerTalentDrawExpr, baseGcData } = await runtime
  const exprUtils = internal.WarEvents_Actions_Utils_AddPlayerTalentDrawExpr
  const { TalentDraw } = internal.Players_Constants

  const p0Neutral = makePlayer(internal, SerialPlayer, baseGcData, { playerIndex: 0, userId: null })
  const p1 = makePlayer(internal, SerialPlayer, baseGcData, { playerIndex: 1, userId: 1001 })
  const p2 = makePlayer(internal, SerialPlayer, baseGcData, { playerIndex: 2, userId: 1002 })
  const p3 = makePlayer(internal, SerialPlayer, baseGcData, { playerIndex: 3, userId: 1003 })
  const war = makeUnifiedWar(internal, baseGcData, { players: [p0Neutral, p1, p2, p3] })
  for (const p of [p0Neutral, p1, p2, p3]) {
    p.startRunning(war)
  }

  // Defaults when optional fields omitted
  const changedDefaults = await exprUtils.executeAsLocalWar(WeaAddPlayerTalentDrawExpr.fromJson({
    conPlayerFilter: 'playerIndex == 0',
  }), war, true)
  assert.equal(changedDefaults.getPlayers()?.size ?? 0, 1)
  assert.equal(p0Neutral.getPendingTalentDrawTicketArray().length, TalentDraw.DefaultDrawCount)
  assert.equal(p0Neutral.getPendingTalentDrawTicketArray()[0].getChoiceCount(), TalentDraw.DefaultChoiceCount)
  assert.equal(p0Neutral.getPendingTalentDrawTicketArray()[0].getUnusedScore(), 100)
  assert.equal(p0Neutral.getPendingTalentDrawTicketArray()[0].getUnusedScore(), TalentDraw.DefaultUnusedDrawScore)
  assert.deepEqual(
    [...p0Neutral.getPendingTalentDrawTicketArray()[0].getRarityWeightMultipliers()],
    [...internal.Players_Constants.DefaultTalentDrawRarityWeightMultipliers],
  )
  assert.equal(p1.getPendingTalentDrawTicketArray().length, 0)

  // Dynamic per-player expressions
  const changedDynamic = await exprUtils.executeAsLocalWar(WeaAddPlayerTalentDrawExpr.fromJson({
    conPlayerFilter: 'playerIndex >= 1',
    actChoiceCount: 'playerIndex + 2',
    actDrawCount: 'playerIndex',
    actRarityWeightMultipliers: 'array(100, playerIndex * 20, 30, 10, 5)',
    actUnusedDrawScore: 'playerIndex * 100',
  }), war, true)
  assert.equal(changedDynamic.getPlayers()?.size ?? 0, 3)
  assert.equal(p1.getPendingTalentDrawTicketArray().length, 1)
  assert.equal(p1.getPendingTalentDrawTicketArray()[0].getChoiceCount(), 3)
  assert.equal(p1.getPendingTalentDrawTicketArray()[0].getUnusedScore(), 100)
  assert.deepEqual([...p1.getPendingTalentDrawTicketArray()[0].getRarityWeightMultipliers()], [100, 20, 30, 10, 5])

  assert.equal(p2.getPendingTalentDrawTicketArray().length, 2)
  assert.equal(p2.getPendingTalentDrawTicketArray()[0].getChoiceCount(), 4)
  assert.equal(p2.getPendingTalentDrawTicketArray()[1].getUnusedScore(), 200)
  assert.deepEqual([...p2.getPendingTalentDrawTicketArray()[0].getRarityWeightMultipliers()], [100, 40, 30, 10, 5])

  assert.equal(p3.getPendingTalentDrawTicketArray().length, 3)
  assert.equal(p3.getPendingTalentDrawTicketArray()[0].getChoiceCount(), 5)
  assert.equal(p3.getPendingTalentDrawTicketArray()[2].getUnusedScore(), 300)
  assert.deepEqual([...p3.getPendingTalentDrawTicketArray()[0].getRarityWeightMultipliers()], [100, 60, 30, 10, 5])

  // Flooring & clamping + drawCount <= 0 skip
  const pClamp = makePlayer(internal, SerialPlayer, baseGcData, { playerIndex: 1, userId: 2001 })
  const pSkipDraw0 = makePlayer(internal, SerialPlayer, baseGcData, { playerIndex: 2, userId: 2002 })
  const warClamp = makeUnifiedWar(internal, baseGcData, { players: [pClamp, pSkipDraw0] })
  pClamp.startRunning(warClamp)
  pSkipDraw0.startRunning(warClamp)

  const changedClamp = await exprUtils.executeAsLocalWar(WeaAddPlayerTalentDrawExpr.fromJson({
    conPlayerFilter: '1',
    actChoiceCount: 'playerIndex == 1 ? 99.8 : 0.2',
    actDrawCount: 'playerIndex == 1 ? 15.9 : 0.9',
    actRarityWeightMultipliers: 'array(10.9, 0, 0, 0, 0)',
    actUnusedDrawScore: 'playerIndex == 1 ? -50.2 : 2000000',
  }), warClamp, true)
  assert.equal(changedClamp.getPlayers()?.size ?? 0, 1)
  assert.equal(pClamp.getPendingTalentDrawTicketArray().length, TalentDraw.MaxDrawCount)
  assert.equal(pClamp.getPendingTalentDrawTicketArray()[0].getChoiceCount(), TalentDraw.MaxChoiceCount)
  assert.equal(pClamp.getPendingTalentDrawTicketArray()[0].getUnusedScore(), TalentDraw.MinUnusedDrawScore)
  assert.deepEqual([...pClamp.getPendingTalentDrawTicketArray()[0].getRarityWeightMultipliers()], [10, 0, 0, 0, 0])
  assert.equal(pSkipDraw0.getPendingTalentDrawTicketArray().length, 0)

  // Clamping min choiceCount and max unusedDrawScore
  const pMinMax = makePlayer(internal, SerialPlayer, baseGcData, { playerIndex: 1, userId: 2003 })
  const warMinMax = makeUnifiedWar(internal, baseGcData, { players: [pMinMax] })
  pMinMax.startRunning(warMinMax)
  await exprUtils.executeAsLocalWar(WeaAddPlayerTalentDrawExpr.fromJson({
    conPlayerFilter: '1',
    actChoiceCount: '-3.7',
    actDrawCount: '1',
    actUnusedDrawScore: '9999999',
  }), warMinMax, true)
  assert.equal(pMinMax.getPendingTalentDrawTicketArray()[0].getChoiceCount(), TalentDraw.MinChoiceCount)
  assert.equal(pMinMax.getPendingTalentDrawTicketArray()[0].getUnusedScore(), TalentDraw.MaxUnusedDrawScore)

  // Invalid runtime results skip granting cleanly
  const invalidCases = [
    { conPlayerFilter: '1', actRarityWeightMultipliers: 'array(80, 70, 50, 25)' },
    { conPlayerFilter: '1', actRarityWeightMultipliers: 'array(80, -1, 50, 25, 10)' },
    { conPlayerFilter: '1', actRarityWeightMultipliers: 'array(0, 0, 0, 0, 0)' },
    { conPlayerFilter: '1', actRarityWeightMultipliers: 'array(80, 1 / 0, 50, 25, 10)' },
    { conPlayerFilter: '1', actChoiceCount: '1 / 0' },
    { conPlayerFilter: '1', actDrawCount: '1 / 0' },
    { conPlayerFilter: '1', actUnusedDrawScore: '1 / 0' },
  ]
  for (const rawCase of invalidCases) {
    const pTest = makePlayer(internal, SerialPlayer, baseGcData, { playerIndex: 1, userId: 3001 })
    const warTest = makeUnifiedWar(internal, baseGcData, { players: [pTest] })
    pTest.startRunning(warTest)
    const changed = await exprUtils.executeAsLocalWar(WeaAddPlayerTalentDrawExpr.fromJson(rawCase), warTest, true)
    assert.equal(changed.getPlayers()?.size ?? 0, 0)
    assert.equal(pTest.getPendingTalentDrawTicketArray().length, 0)
  }
})

test('BwTalentDrawPanel displays updated RogueLike description and shows expected skip bonus score in confirm dialog', async () => {
  const { internal, SerialPlayer, baseGcData } = await runtime
  const { TextType } = internal.Lang_TextType
  const openedPanels = []

  const compiledPanel = ts.transpileModule(
    readFileSync(new URL('../src/baseWar/view/BwTalentDrawPanel.ts', import.meta.url), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const mockInternal = {
    ...internal,
    GamePanels_Dict: { getDict: () => ({ CommonConfirmPanel: 'CommonConfirmPanel', RlwOwnedTalentListPanel: 'RlwOwnedTalentListPanel' }) },
    GamePanels_Manager: {
      openPanel(config, data) { openedPanels.push({ config, data }) },
      closePanel() {},
    },
    Ui_Components_UiPanel: { UiPanel: class {} },
    Ui_Components_UiListItemRenderer: { UiListItemRenderer: class {} },
  }
  const panelContext = {
    exports: {},
    require(specifier) {
      if (/\/internal(?:\.ts)?$/.test(specifier)) return mockInternal
      return { WoContainer: { fromJson: v => v } }
    },
  }
  vm.runInNewContext(compiledPanel, panelContext)
  const { Panel } = panelContext.exports

  const descText = internal.Lang_Utils.getText(TextType.HelpInBattleTalentDraw)
  assert.ok(descText.includes('永久生效') || descText.toLowerCase().includes('permanently'))
  assert.ok(descText.includes('跳过') || descText.toLowerCase().includes('skip'))

  const p1 = makePlayer(internal, SerialPlayer, baseGcData, {
    playerIndex: 1,
    userId: 1001,
    activeTalentDraw: { offerArray: [1, 2], unusedScore: 300 },
  })

  // 1. RogueLike war: confirm dialog must explicitly show the expected final bonus score (300 * 150% = 450)
  const rlwWar = Object.create(internal.RogueLike_War.War.prototype)
  Object.assign(rlwWar, {
    getIsRunning: () => true,
    getGcData: () => baseGcData,
    getPlayerInTurn: () => p1,
    getPlayerManager: () => ({ getAllPlayers: () => [p1] }),
    getSettingsForRlw: () => ({
      getStandardTurns: () => 10,
      getStandardOperationsCount: () => 50,
      getScoreMultiplierPct: () => 150,
      getGuaranteedScore: () => 500,
    }),
    getTurnManager: () => ({ getTurnIndex: () => 8 }),
    getExecutedOperationManager: () => ({ getExecutedOperationsCount: () => 30 }),
    getTaskObjectiveManager: () => ({ getScore: () => 0 }),
  })

  const panel = new Panel()
  const claimed = []
  panel.getOpenData = () => ({ war: rlwWar })
  panel.closePanel = () => {}
  panel.claimTalent = async id => { claimed.push(id) }

  panel._onTouchedBtnSkip()
  assert.equal(openedPanels.length, 1)
  assert.equal(openedPanels[0].config, 'CommonConfirmPanel')
  const rlwContent = openedPanels[0].data.getContent()
  assert.equal(
    rlwContent,
    internal.Lang_Utils.getFormattedText(TextType.FormatConfirmSkipInBattleTalentDrawWithScore, 450),
  )
  assert.ok(rlwContent.includes('450'))
  openedPanels[0].data.callback()
  assert.deepEqual(claimed, [0])

  // 2. Non-RogueLike war: confirm dialog uses generic skip confirmation without bonus score
  const normalWar = {
    getIsRunning: () => true,
    getPlayerInTurn: () => p1,
  }
  panel.getOpenData = () => ({ war: normalWar })
  panel._onTouchedBtnSkip()
  assert.equal(openedPanels.length, 2)
  assert.equal(
    openedPanels[1].data.getContent(),
    internal.Lang_Utils.getText(TextType.ConfirmSkipInBattleTalentDraw),
  )
})

