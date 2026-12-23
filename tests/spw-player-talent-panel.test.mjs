import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadLegacyInternalModules, loadModules } from './helpers/load-modules.mjs'

const sourceDirectory = fileURLToPath(new URL('../src/', import.meta.url))
const internalLegacyFile = path.join(sourceDirectory, 'internalLegacy.ts')

const runtime = (async () => {
  const loadInternal = await loadLegacyInternalModules({
    window: { URL, Number, GAME_VERSION: 'Test' },
  })
  const internal = await loadInternal(internalLegacyFile)
  const loadProto = await loadModules(path.join(sourceDirectory, 'proto/schema/CommonProto/WarSerialization/SerialPlayer.ts'))
  const proto = {}
  for (const name of [
    'WarSerialization/SerialPlayer',
    'Config/CoBasicCfg',
    'Config/CoSkillCfg',
    'Config/RogueLikeTalentCfg',
    'RogueLike/OwnedTalentData',
  ]) {
    Object.assign(proto, await loadProto(path.join(sourceDirectory, `proto/schema/CommonProto/${name}.ts`)))
  }
  return { internal, proto }
})()

function makeMockGcData(proto, { coMap, skillMap, talentMap }) {
  return {
    getCoBasicCfg: id => coMap.get(id) ?? null,
    getCoSkillCfg: id => skillMap.get(id) ?? null,
    getRogueLikeTalentCfg: id => talentMap.get(id) ?? null,
    getAllRogueLikeTalentCfgArray: () => [...talentMap.values()],
  }
}

test('CommonCoListPanel routes talent button to SpwPlayerTalentPanel only for SingleCustomWar and SingleFreeWar', async () => {
  const { internal } = await runtime
  const dict = internal.GamePanels_Dict.getDict()
  const opened = []
  const fakeInternal = {
    ...internal,
    GamePanels_Manager: {
      openPanel(config, openData) {
        opened.push({ config, openData })
      },
    },
  }
  const compiled = ts.transpileModule(
    readFileSync(path.join(sourceDirectory, 'common/view/CommonCoListPanel.ts'), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const context = {
    exports: {},
    require(specifier) {
      if (/\/internal(?:Legacy)?(?:\.ts)?$/.test(specifier)) return fakeInternal
      throw new Error(`Unexpected require: ${specifier}`)
    },
  }
  vm.runInNewContext(compiled, context)
  const CommonCoListPanelCls = context.exports.Panel

  const fakeGcData = { id: 'gc' }
  const makeWar = (Ctor) => Object.assign(new Ctor(false), { getGcData: () => fakeGcData })
  const scwWar = makeWar(internal.SingleCustomWars_War.War)
  const sfwWar = makeWar(internal.SingleFreeWars_War.War)
  const rlwWar = makeWar(internal.RogueLike_War.War)
  const cmwWar = makeWar(internal.Campaigns_Wars_War.War)
  const srwWar = makeWar(internal.SingleRankedWars_War.War)

  const triggerTalentBtn = (war, previewingPlayerIndex) => {
    opened.length = 0
    const panel = Object.create(CommonCoListPanelCls.prototype)
    panel.getOpenData = () => ({ war })
    panel._getPreviewingPlayerIndex = () => previewingPlayerIndex
    panel._onTouchedBtnTalent()
    return opened[0] ?? null
  }

  const scwOpen = triggerTalentBtn(scwWar, 2)
  assert.equal(scwOpen?.config, dict.SpwPlayerTalentPanel)
  assert.equal(scwOpen?.openData.war, scwWar)
  assert.equal(scwOpen?.openData.initialPlayerIndex, 2)

  const sfwOpen = triggerTalentBtn(sfwWar, 1)
  assert.equal(sfwOpen?.config, dict.SpwPlayerTalentPanel)
  assert.equal(sfwOpen?.openData.war, sfwWar)
  assert.equal(sfwOpen?.openData.initialPlayerIndex, 1)

  for (const war of [rlwWar, cmwWar, srwWar]) {
    const otherOpen = triggerTalentBtn(war, 1)
    assert.equal(otherOpen?.config, dict.RlwOwnedTalentListPanel)
    assert.equal(otherOpen?.openData.gameConfig, fakeGcData)
    assert.equal(otherOpen?.openData.war, war)
    assert.equal(otherOpen?.openData.initialPlayerIndex, 1)
  }

  const { checkCanEditWarTalents } = internal.SinglePlayerWar_View_SpwPlayerTalentPanel
  assert.equal(checkCanEditWarTalents(scwWar), true)
  assert.equal(checkCanEditWarTalents(sfwWar), true)
  assert.equal(checkCanEditWarTalents(rlwWar), false)
  assert.equal(checkCanEditWarTalents(cmwWar), false)
  assert.equal(checkCanEditWarTalents(srwWar), false)
  assert.equal(checkCanEditWarTalents(null), false)
})

test('Player.setOwnedTalentArrayAndRecalculateBonus recalculates all attribute bonuses and refreshes views', async () => {
  const { internal, proto } = await runtime
  const { SerialPlayer, CoBasicCfg, CoSkillCfg, RogueLikeTalentCfg, OwnedTalentData } = proto

  const coMap = new Map([
    [1, CoBasicCfg.fromJson({ coId: 1, coEnergyTypeId: 1, maxBoardCount: 1, boardCostPercentage: 100, zoneRadius: 2, zoneExpansionEnergyList: [], passiveSkillIds: [], powerSkillIds: [], superPowerSkillIds: [], coEnergyRequirementParams: [0, 0] })],
  ])
  const skillMap = new Map([
    [101, CoSkillCfg.fromJson({ id: 101 })],
    [201, CoSkillCfg.fromJson({ id: 201 })],
    [301, CoSkillCfg.fromJson({ id: 301 })],
  ])
  const talentMap = new Map([
    [10, RogueLikeTalentCfg.fromJson({
      talentId: 10,
      isEnabled: true,
      baseWeight: 10,
      maxStackCount: 3,
      coMaxBoardCountOffset: 1,
      coBoardCostPercentageOffset: -15,
      coZoneRadiusOffset: 1,
      copOverridingBaseEnergy: 20000,
      scopOverridingBaseEnergy: 45000,
      additionalPassiveSkillIdList: [101],
      additionalCopSkillIdList: [201],
      additionalScopSkillIdList: [],
    })],
    [20, RogueLikeTalentCfg.fromJson({
      talentId: 20,
      isEnabled: true,
      baseWeight: 10,
      maxStackCount: 2,
      copOverridingBaseEnergy: 15000,
      additionalPassiveSkillIdList: [],
      additionalCopSkillIdList: [],
      additionalScopSkillIdList: [301],
    })],
  ])
  const gcData = makeMockGcData(proto, { coMap, skillMap, talentMap })

  let coZoneUpdateCount = 0
  let p1UnitFlushCount = 0
  let p2UnitFlushCount = 0
  const fakeWar = {
    getGcData: () => gcData,
    getView: () => ({}),
    getTileMap: () => ({ getView: () => ({ updateCoZone: () => { ++coZoneUpdateCount } }) }),
    getUnitMap: () => ({
      getAllUnitsOnMap: () => [
        { getPlayerIndex: () => 1, flushDataToView: () => { ++p1UnitFlushCount } },
        { getPlayerIndex: () => 2, flushDataToView: () => { ++p2UnitFlushCount } },
      ],
    }),
  }

  const player = new internal.Players_Player.Player()
  player.init(SerialPlayer.fromJson({
    playerIndex: 1,
    fund: 1000,
    hasVotedForDraw: false,
    aliveState: internal.Players_Constants.AliveStateId.Alive,
    restTimeToBoot: 0,
    userId: 1,
    unitAndTileSkinId: 1,
    coId: 1,
    coCurrentEnergy: 0,
    coUsingSkillType: internal.CoSkills_Constants.SkillTypeId.Passive,
    coIsDestroyedInTurn: false,
    coPowerActivatedCount: 0,
    isSkipTurn: false,
    watchOngoingSrcUserIdArray: [],
    watchRequestSrcUserIdArray: [],
    markedGridArray: [],
    hiddenGridMarkTypeIdArray: [],
    deprecatedMarkedGridIdArray: [],
    ownedTalentArray: [],
    pendingTalentDrawTicketArray: [],
  }), gcData, false)
  player.startRunning(fakeWar)

  // Apply 2 stacks of talent 10 + 1 stack of talent 20
  player.setOwnedTalentArrayAndRecalculateBonus([
    OwnedTalentData.fromJson({ talentId: 10, count: 2 }),
    OwnedTalentData.fromJson({ talentId: 20, count: 1 }),
  ], gcData, true)

  assert.equal(player.getCoMaxBoardCountOffset(), 2)
  assert.equal(player.getCoBoardCostPercentageOffset(), -30)
  assert.equal(player.getCoZoneRadiusOffset(), 2)
  assert.equal(player.getCopOverridingBaseEnergy(), 15000)
  assert.equal(player.getScopOverridingBaseEnergy(), 45000)
  assert.deepEqual(Array.from(player.getAdditionalPassiveSkillIdList()), [101, 101])
  assert.deepEqual(Array.from(player.getAdditionalCopSkillIdList()), [201, 201])
  assert.deepEqual(Array.from(player.getAdditionalScopSkillIdList()), [301])
  assert.equal(coZoneUpdateCount, 1)
  assert.equal(p1UnitFlushCount, 1)
  assert.equal(p2UnitFlushCount, 0)

  // Remove talent 20 and reduce talent 10 to 1 stack
  player.setOwnedTalentArrayAndRecalculateBonus([
    OwnedTalentData.fromJson({ talentId: 10, count: 1 }),
  ], gcData, true)

  assert.equal(player.getCoMaxBoardCountOffset(), 1)
  assert.equal(player.getCoBoardCostPercentageOffset(), -15)
  assert.equal(player.getCoZoneRadiusOffset(), 1)
  assert.equal(player.getCopOverridingBaseEnergy(), 20000)
  assert.equal(player.getScopOverridingBaseEnergy(), 45000)
  assert.deepEqual(Array.from(player.getAdditionalPassiveSkillIdList()), [101])
  assert.deepEqual(Array.from(player.getAdditionalCopSkillIdList()), [201])
  assert.deepEqual(Array.from(player.getAdditionalScopSkillIdList()), [])

  // Clear all talents -> resets every attribute bonus back to baseline
  player.setOwnedTalentArrayAndRecalculateBonus([], gcData, true)

  assert.equal(player.getCoMaxBoardCountOffset(), 0)
  assert.equal(player.getCoBoardCostPercentageOffset(), 0)
  assert.equal(player.getCoZoneRadiusOffset(), 0)
  assert.equal(player.getCopOverridingBaseEnergy(), null)
  assert.equal(player.getScopOverridingBaseEnergy(), null)
  assert.deepEqual(Array.from(player.getAdditionalPassiveSkillIdList()), [])
  assert.deepEqual(Array.from(player.getAdditionalCopSkillIdList()), [])
  assert.deepEqual(Array.from(player.getAdditionalScopSkillIdList()), [])
})

test('setOwnedTalentCount, validation, and pruning handle incompatible, disabled, mutex, and over-stacked talents', async () => {
  const { internal, proto } = await runtime
  const { CoBasicCfg, CoSkillCfg, RogueLikeTalentCfg, OwnedTalentData } = proto
  const {
    setOwnedTalentCount,
    getErrorCodeForPlayerOwnedTalentArray,
    pruneInvalidOwnedTalentArray,
  } = internal.RogueLike_Utils
  const { ClientErrorCode } = internal.Utils_ClientErrorCode

  const coMap = new Map([
    [1, CoBasicCfg.fromJson({ coId: 1, coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Dor, zoneRadius: 2 })],
  ])
  const skillMap = new Map([[101, CoSkillCfg.fromJson({ id: 101 })]])
  const talentMap = new Map([
    [1, RogueLikeTalentCfg.fromJson({ talentId: 1, isEnabled: true, baseWeight: 10, maxStackCount: 2, mutexGroupId: 5, coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Dor, additionalPassiveSkillIdList: [101], additionalCopSkillIdList: [], additionalScopSkillIdList: [] })],
    [2, RogueLikeTalentCfg.fromJson({ talentId: 2, isEnabled: true, baseWeight: 10, maxStackCount: 2, mutexGroupId: 5, coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Dor, additionalPassiveSkillIdList: [], additionalCopSkillIdList: [], additionalScopSkillIdList: [] })],
    [3, RogueLikeTalentCfg.fromJson({ talentId: 3, isEnabled: false, baseWeight: 10, maxStackCount: 2, coEnergyTypeId: 0, additionalPassiveSkillIdList: [], additionalCopSkillIdList: [], additionalScopSkillIdList: [] })],
    [4, RogueLikeTalentCfg.fromJson({ talentId: 4, isEnabled: true, baseWeight: 10, maxStackCount: 2, coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Trilogy, additionalPassiveSkillIdList: [], additionalCopSkillIdList: [], additionalScopSkillIdList: [] })],
  ])
  const gcData = makeMockGcData(proto, { coMap, skillMap, talentMap })

  const added = setOwnedTalentCount([], 1, 2)
  assert.deepEqual(Array.from(added, v => [v.getTalentId(), v.getCount()]), [[1, 2]])
  assert.equal(setOwnedTalentCount(added, 1, 2), null)

  const removed = setOwnedTalentCount(added, 1, 0)
  assert.deepEqual(Array.from(removed), [])
  assert.equal(setOwnedTalentCount([], 1, 0), null)

  // Valid list
  assert.equal(
    getErrorCodeForPlayerOwnedTalentArray({ ownedTalentArray: added, coId: 1, gameConfig: gcData }),
    ClientErrorCode.NoError,
  )

  // Dirty list with over-stacked valid talent (1:5 -> clamped to 2), mutex conflict (2:1), disabled (3:1), wrong CO energy type (4:1)
  const dirty = [
    OwnedTalentData.fromJson({ talentId: 1, count: 5 }),
    OwnedTalentData.fromJson({ talentId: 2, count: 1 }),
    OwnedTalentData.fromJson({ talentId: 3, count: 1 }),
    OwnedTalentData.fromJson({ talentId: 4, count: 1 }),
  ]
  assert.notEqual(
    getErrorCodeForPlayerOwnedTalentArray({ ownedTalentArray: dirty, coId: 1, gameConfig: gcData }),
    ClientErrorCode.NoError,
  )

  const { changed, prunedTalents } = pruneInvalidOwnedTalentArray({
    ownedTalentArray: dirty,
    coId: 1,
    gameConfig: gcData,
  })
  assert.equal(changed, true)
  assert.deepEqual(Array.from(prunedTalents, v => [v.getTalentId(), v.getCount()]), [[1, 2]])
  assert.equal(
    getErrorCodeForPlayerOwnedTalentArray({ ownedTalentArray: prunedTalents, coId: 1, gameConfig: gcData }),
    ClientErrorCode.NoError,
  )
})

test('SpwPlayerTalentPanel skin is registered in AllSkins.json with required components', () => {
  const skins = JSON.parse(readFileSync(path.join(sourceDirectory, 'assets/resource/AllSkins.json'), 'utf8'))
  const skinJson = JSON.stringify(skins['singlePlayerWar/SpwPlayerTalentPanel.exml'])
  assert.ok(skinJson, 'singlePlayerWar/SpwPlayerTalentPanel.exml must exist in AllSkins.json')
  for (const id of [
    '_imgMask',
    '_group',
    '_labelTitle',
    '_groupPlayerSwitch',
    '_imgCoHead',
    '_labelPlayer',
    '_btnPreviousPlayer',
    '_btnNextPlayer',
    '_btnClose',
    '_listSelectedTalent',
    '_listSelectedTalentBrief',
    '_btnClearForce',
    '_btnClearInvalid',
    '_listAvailableTalent',
    '_labelStatus',
  ]) {
    assert.ok(skinJson.includes(id), `SpwPlayerTalentPanel.exml must contain ${id}`)
  }
})
