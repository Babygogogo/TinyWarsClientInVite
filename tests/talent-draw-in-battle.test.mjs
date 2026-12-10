import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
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
  activeTalentDrawOfferArray = [],
  activeTalentDrawUnusedScore = 0,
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
    activeTalentDrawOfferArray,
    activeTalentDrawUnusedScore,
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
    getTileMap: () => ({ generateAllTileAppearanceInfos: () => [] }),
    getVisibleThingsForEachTeam: () => new Map(),
    getUnitMap: () => ({ getAllUnitsOnMap: () => [] }),
    updateTilesAndUnitsOnVisibilityChanged: () => { visibilityUpdated += 1 },
    getVisibilityUpdatedCount: () => visibilityUpdated,
  })
  return base
}

test('WeaAddPlayerTalentDrawSimple validates required fields, grants tickets to all players when unfiltered, and respects conPlayerFilter', async () => {
  const { internal, SerialPlayer, WeaAddPlayerTalentDrawSimple, baseGcData } = await runtime
  const utils = internal.WarEvents_Actions_Utils_AddPlayerTalentDrawSimple
  const { AliveStateId } = internal.Players_Constants

  const valid = utils.createDefault()
  assert.equal(valid.getActUnusedDrawScore(), internal.Players_Constants.TalentDraw.DefaultUnusedDrawScore)
  assert.equal(utils.checkIsValid(valid, baseGcData, 4), true)
  assert.equal(utils.getErrorTip(valid, 4, baseGcData), null)

  assert.equal(utils.checkIsValid(WeaAddPlayerTalentDrawSimple.fromJson({
    actChoiceCount: 3,
    actDrawCount: 1,
    actRarityWeightMultipliers: [80, 70, 50, 25, 10],
    actUnusedDrawScore: 0,
  }), baseGcData, 4), true)

  assert.equal(utils.checkIsValid(WeaAddPlayerTalentDrawSimple.fromJson({
    actChoiceCount: 3,
    actDrawCount: 1,
    actRarityWeightMultipliers: [80, 70, 50, 25, 10],
    actUnusedDrawScore: -1,
  }), baseGcData, 4), false)

  assert.equal(utils.checkIsValid(WeaAddPlayerTalentDrawSimple.fromJson({
    actChoiceCount: 3,
    actDrawCount: 1,
    actRarityWeightMultipliers: [80, 70, 50, 25, 10],
    actUnusedDrawScore: internal.Players_Constants.TalentDraw.MaxUnusedDrawScore + 1,
  }), baseGcData, 4), false)

  assert.equal(utils.checkIsValid(WeaAddPlayerTalentDrawSimple.fromJson({
    actChoiceCount: 0,
    actDrawCount: 1,
    actRarityWeightMultipliers: [80, 70, 50, 25, 10],
  }), baseGcData, 4), false)

  assert.equal(utils.checkIsValid(WeaAddPlayerTalentDrawSimple.fromJson({
    actChoiceCount: 3,
    actDrawCount: 11,
    actRarityWeightMultipliers: [80, 70, 50, 25, 10],
  }), baseGcData, 4), false)

  assert.equal(utils.checkIsValid(WeaAddPlayerTalentDrawSimple.fromJson({
    actChoiceCount: 3,
    actDrawCount: 1,
    actRarityWeightMultipliers: [0, 0, 0, 0, 0],
  }), baseGcData, 4), false)

  assert.equal(utils.checkIsValid(WeaAddPlayerTalentDrawSimple.fromJson({
    actChoiceCount: 3,
    actDrawCount: 1,
    actRarityWeightMultipliers: [80, 70, 50, 25],
  }), baseGcData, 4), false)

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
  assert.equal(utils.checkIsValid(filteredAction, baseGcData, 4), true)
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
  const offers = p1.getActiveTalentDrawOfferArray()
  assert.equal(offers.length, 3)
  assert.equal(p1.getActiveTalentDrawUnusedScore(), 420)
  assert.equal(p1.getPendingTalentDrawTicketArray().length, 1)

  // Duplicate Open while active offer exists is rejected
  assert.notEqual(openReviser.revise(war, WoPlayerOpenTalentDraw.fromJson({ recordedOfferedTalentIdArray: [] }), 1001).errorCode, 0)

  // Claim non-offered talent rejected
  assert.notEqual(claimReviser.revise(war, WoPlayerClaimTalentDraw.fromJson({ talentId: 999999 }), 1001).errorCode, 0)

  // Claim offered[0] clears active offer and applies talent
  const chosenId = offers[0]
  assert.equal(claimReviser.revise(war, WoPlayerClaimTalentDraw.fromJson({ talentId: chosenId }), 1001).errorCode, 0)
  await claimExec.executeAsUnifiedWar(war, WoPlayerClaimTalentDraw.fromJson({ talentId: chosenId }), true)
  assert.equal(p1.getActiveTalentDrawOfferArray().length, 0)
  assert.equal(p1.getActiveTalentDrawUnusedScore(), 0)
  assert.equal(p1.getOwnedTalentArray().find(v => v.getTalentId() === chosenId)?.getCount(), 1)

  // Second ticket: Open then Skip (talentId = 0)
  assert.equal(openReviser.revise(war, WoPlayerOpenTalentDraw.fromJson({ recordedOfferedTalentIdArray: [] }), 1001).errorCode, 0)
  await openExec.executeAsUnifiedWar(war, WoPlayerOpenTalentDraw.fromJson({ recordedOfferedTalentIdArray: [] }), true)
  assert.equal(p1.getActiveTalentDrawOfferArray().length, 2)
  assert.equal(p1.getActiveTalentDrawUnusedScore(), 210)
  assert.equal(claimReviser.revise(war, WoPlayerClaimTalentDraw.fromJson({ talentId: 0 }), 1001).errorCode, 0)
  await claimExec.executeAsUnifiedWar(war, WoPlayerClaimTalentDraw.fromJson({ talentId: 0 }), true)
  assert.equal(p1.getActiveTalentDrawOfferArray().length, 0)
  assert.equal(p1.getActiveTalentDrawUnusedScore(), 0)
  assert.equal(p1.getOwnedTalentArray().length, 1)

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

test('serializeForTeamIndexes, serializeForCreateSfw, and serializeForCreateMfr expose activeTalentDrawOfferArray across teams', async () => {
  const { internal, SerialPlayer, baseGcData } = await runtime
  const pEnemy = makePlayer(internal, SerialPlayer, baseGcData, {
    playerIndex: 2,
    teamIndex: 2,
    activeTalentDrawOfferArray: [1, 2, 3],
    activeTalentDrawUnusedScore: 350,
    fullFreeInfo: false,
  })
  const pAlly = makePlayer(internal, SerialPlayer, baseGcData, {
    playerIndex: 1,
    teamIndex: 1,
    activeTalentDrawOfferArray: [4, 5],
    activeTalentDrawUnusedScore: 275,
  })

  const serializedForTeam1 = pEnemy.serializeForTeamIndexes(new Set([1]))
  assert.deepEqual([...serializedForTeam1.getActiveTalentDrawOfferArray()], [1, 2, 3])
  assert.equal(serializedForTeam1.getActiveTalentDrawUnusedScore(), 350)

  const serializedForTeam2 = pEnemy.serializeForTeamIndexes(new Set([2]))
  assert.deepEqual([...serializedForTeam2.getActiveTalentDrawOfferArray()], [1, 2, 3])
  assert.equal(serializedForTeam2.getActiveTalentDrawUnusedScore(), 350)

  const allyTeam1 = pAlly.serializeForTeamIndexes(new Set([1]))
  assert.deepEqual([...allyTeam1.getActiveTalentDrawOfferArray()], [4, 5])
  assert.equal(allyTeam1.getActiveTalentDrawUnusedScore(), 275)

  const sfwEnemy = pEnemy.serializeForCreateSfw()
  assert.deepEqual([...sfwEnemy.getActiveTalentDrawOfferArray()], [1, 2, 3])
  assert.equal(sfwEnemy.getActiveTalentDrawUnusedScore(), 350)

  const mfrEnemy = pEnemy.serializeForCreateMfr()
  assert.deepEqual([...mfrEnemy.getActiveTalentDrawOfferArray()], [1, 2, 3])
  assert.equal(mfrEnemy.getActiveTalentDrawUnusedScore(), 350)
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

  assert.deepEqual([...p1.getActiveTalentDrawOfferArray()], recordedOffers)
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
    activeTalentDrawOfferArray: [9902],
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
