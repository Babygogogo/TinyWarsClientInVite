import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'
import { readGameConfigBytes } from './helpers/load-game-config.mjs'

const runtime = (async () => {
  const module = await loadModules(fileURLToPath(new URL('../src/proto/schema/CommonProto/WarSerialization/SerialPlayer.ts', import.meta.url)))
  const proto = {}
  for (const name of [
    'WarSerialization/SerialPlayer',
    'WarSerialization/PlayerAttributeBonus',
    'WarSerialization/WsUnitStatistics',
    'WarOperation/WoContainer',
    'WarOperation/WoPlayerUseCoSkill',
    'WarOperation/WoUnitUseCoSkill',
    'Structure/DataForUseCoSkill',
    'Config/CoBasicCfg',
    'Config/FullConfig',
    'Config/CoSkillCfg',
    'Config/CoSkillCfg/Persistent/SelfUnitCommonAttributes',
    'Structure/GridIndex',
  ]) {
    Object.assign(proto, await module(fileURLToPath(new URL(`../src/proto/schema/CommonProto/${name}.ts`, import.meta.url))))
  }

  const sfxLog = []
  const internal = {
    Users_Model: { getSelfUserId: () => 42 },
    Notifications_Dispatcher: { dispatch() {} },
    Helpers_Collection: {
      checkIsSameList: (a, b) => a.length === b.length && a.every((v, i) => v === b[i]),
      checkIsSameSet: (a, b) => a.size === b.size && [...a].every(v => b.has(v)),
      pickRandomElement: arr => arr[0],
      createRange: (start, stopBefore, step) => {
        const res = []
        for (let v = start; v < stopBefore; v += step) res.push(v)
        return res
      },
    },
    GridMarks_Utils: {},
    CoSkills_Utils_Persistent_SelfUnitPermanentAttributes_Cost: { getTotalMultiplier: () => 1, getTotalOffset: () => 0 },
    Tiles_Utils_Common: { checkCanCoBoard: () => true },
    HalfwayReplayWar_Model_HrwWar: { HrwWar: class {} },
    MapEditor_Models_MeWar: { MeWar: class {} },
    MultiPlayerWar_Model_MpwWar: { MpwWar: class {} },
    ReplayWar_Model_RwWar: { RwWar: class {} },
    ReplayWar_Model_RwWarBase: { RwWarBase: class {} },
    SinglePlayerWars_War: { War: class {} },
    TestWar_Model_TwWar: { TwWar: class {} },
    ActionPlanners_States_Idle: { Idle: { getInstance: () => ({ apply() {} }) } },
    Sounds_Constants: {
      ShortSfxCode: {
        CursorMove01: 'CursorMove01',
        CursorConfirm01: 'CursorConfirm01',
        ButtonCancel01: 'ButtonCancel01',
      },
    },
    Sounds_SoundPlayer: { playShortSfx: code => sfxLog.push(code) },
    AuxiliaryTypes_ChangedThingsForWarOperation: {
      ChangedThingsForWarOperation: class {
        units = []
        players = []
        addUnit(u) { this.units.push(u); return this }
        addPlayer(p) { this.players.push(p); return this }
        mergeFrom(other) {
          if (other) {
            this.units.push(...other.units)
            this.players.push(...other.players)
          }
          return this
        }
      },
    },
    Destructions_Utils: { destroyUnitOnMap: () => new internal.AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation() },
    Helpers_Team: { encodeTeamIndex: v => v },
    Visibilities_Utils: { getObserverTeamIndexListForUnitOnMap: () => null },
    CoSkills_Utils_DataGeneratorForUseCoSkill: {
      generate: ({ skillIndex }) => proto.DataForUseCoSkill.fromJson({ skillIndex }),
    },
    AuxiliaryTypes_MovePath: {
      MovePath: {
        getRevisedPath: () => ({
          getNodes: () => [{ gridIndex: new internal.AuxiliaryTypes_GridIndex.GridIndex(0, 0) }],
          getIsBlocked: () => false,
          getFuelConsumption: () => 0,
          toProtoMovePath: () => ({ toJson: () => ({ nodes: [{ x: 0, y: 0 }], fuelConsumption: 0, isBlocked: false }) }),
        }),
      },
    },
    AuxiliaryTypes_ThingsForMovePath: {
      ThingsForMovePath: class {},
    },
    WarOperations_Revisers_Utils_Common: {
      checkIsPathDestinationOccupiedByOtherVisibleUnit: () => false,
    },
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
    CoSkills_Constants: 'coSkills/Constants',
    CoSkills_Utils_Common: 'coSkills/utils/Common',
    Geometries_Constants: 'geometries/Constants',
    Players_Constants: 'players/Constants',
    Players_Utils_Common: 'players/utils/Common',
    Turns_Constants: 'turns/Constants',
    Units_Constants: 'units/Constants',
    AuxiliaryTypes_MapSize: 'auxiliaryTypes/MapSize',
    AuxiliaryTypes_GridIndex: 'auxiliaryTypes/GridIndex',
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_Conditions: 'coSkills/utils/persistent/selfUnitCommonAttributes/Conditions',
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_CoBoardingPermissions: 'coSkills/utils/persistent/selfUnitCommonAttributes/CoBoardingPermissions',
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_CoBoardingCosts: 'coSkills/utils/persistent/selfUnitCommonAttributes/CoBoardingCosts',
    Players_Player: 'players/Player',
    Units_Unit: 'units/Unit',
    ActionPlanners_Constants: 'actionPlanners/Constants',
    ActionPlanners_States_ChoosingCoActiveSkillTarget: 'actionPlanners/states/ChoosingCoActiveSkillTarget',
    WarOperations_Revisers_Result: 'warOperations/revisers/Result',
    WarOperations_Revisers_Utils_PlayerUseCoSkill: 'warOperations/revisers/utils/PlayerUseCoSkill',
    WarOperations_Revisers_Utils_UnitUseCoSkill: 'warOperations/revisers/utils/UnitUseCoSkill',
    CoSkills_Utils_InstantManual_FixedAreaDamage: 'coSkills/utils/instantManual/FixedAreaDamage',
  })) {
    internal[name] = loadSource(filename)
  }

  for (const stubName of [
    'CoSkills_Utils_InstantManual_SelfFund',
    'CoSkills_Utils_InstantManual_EnemyEnergy',
    'CoSkills_Utils_InstantManual_SelfAddUnit',
    'CoSkills_Utils_InstantManual_UnitAttributes_SelfHp',
    'CoSkills_Utils_InstantManual_UnitAttributes_EnemyHp',
    'CoSkills_Utils_InstantManual_UnitAttributes_SelfFuel',
    'CoSkills_Utils_InstantManual_UnitAttributes_EnemyFuel',
    'CoSkills_Utils_InstantManual_UnitAttributes_SelfMaterial',
    'CoSkills_Utils_InstantManual_UnitAttributes_EnemyMaterial',
    'CoSkills_Utils_InstantManual_UnitAttributes_SelfPrimaryAmmo',
    'CoSkills_Utils_InstantManual_UnitAttributes_EnemyPrimaryAmmo',
    'CoSkills_Utils_InstantManual_UnitAttributes_SelfAddBuff',
    'CoSkills_Utils_InstantManual_UnitAttributes_EnemyAddBuff',
    'CoSkills_Utils_InstantManual_UnitAttributes_SelfPromotion',
    'CoSkills_Utils_InstantManual_UnitAttributes_SelfActionState',
    'CoSkills_Utils_InstantManual_UnitAttributes_SelfFlareAmmo',
    'CoSkills_Utils_InstantManual_ChangeWeather',
    'CoSkills_Utils_InstantManual_UnitAttributes_SelfCoOnboard',
  ]) {
    internal[stubName] = {
      executeAsOuterWar() {},
      executeAsLocalWar: () => new internal.AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation(),
    }
  }
  internal.CoSkills_Utils_Executor = loadSource('coSkills/utils/Executor')
  internal.WarOperations_Executors_Types = {}
  internal.WarOperations_Executors_Utils_Common = {
    handleCommonExtraData() {},
    handlePostOperationPlunder: () => new internal.AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation(),
    postProcessInnerWarOperation: ({ createMessage }) => createMessage({}),
  }
  internal.WarOperations_Executors_Utils_PlayerUseCoSkill = loadSource('warOperations/executors/utils/PlayerUseCoSkill')
  internal.WarOperations_Executors_Utils_UnitUseCoSkill = loadSource('warOperations/executors/utils/UnitUseCoSkill')

  return { ...proto, internal, sfxLog }
})()

function makeBaseCoBasicCfg(CoBasicCfg, overrides = {}) {
  return CoBasicCfg.fromJson({
    coId: 1,
    coEnergyTypeId: 2,
    maxBoardCount: 0,
    boardCostPercentage: 100,
    coCategoryId: 1,
    zoneExpansionEnergyList: [],
    coEnergyRequirementParams: [0, 0],
    passiveSkillIds: [],
    powerSkillIds: [],
    superPowerSkillIds: [],
    aiBoardUnitTypeAndScore: [],
    ...overrides,
  })
}

function makeSerialPlayer(SerialPlayer, overrides = {}) {
  return SerialPlayer.fromJson({
    playerIndex: 1,
    fund: 500,
    hasVotedForDraw: false,
    aliveState: 0,
    restTimeToBoot: 0,
    userId: 10,
    unitAndTileSkinId: 1,
    coId: 1,
    coCurrentEnergy: 100,
    coUsingSkillType: 0,
    coIsDestroyedInTurn: false,
    coPowerActivatedCount: 0,
    watchOngoingSrcUserIdArray: [],
    watchRequestSrcUserIdArray: [],
    markedGridArray: [],
    hiddenGridMarkTypeIdArray: [],
    deprecatedMarkedGridIdArray: [],
    isSkipTurn: false,
    ...overrides,
  })
}

function makeFakeWar(coMap, skillMap, gridsCount = 100) {
  return {
    getGcData: () => ({
      getCoBasicCfg: id => coMap.get(id) ?? null,
      getCoSkillCfg: id => skillMap.get(id) ?? null,
    }),
    getTileMap: () => ({
      getMapSize: () => ({
        getGridsCount: () => gridsCount,
      }),
    }),
    getWarEventManager: () => ({
      checkOpaCanActivateCoSkill: () => null,
    }),
    getCommonSettingManager: () => ({
      getPlayerRule: () => ({
        getCanActivateCoSkill: () => true,
      }),
    }),
  }
}

test('CoSkillCfg encode/decode round-trip preserves targetsCount and targetRadius', async () => {
  const { CoSkillCfg } = await runtime

  const defaultCfg = CoSkillCfg.fromJson({ skillId: 100 })
  const decDefault = CoSkillCfg.decode(defaultCfg.encode())
  assert.equal(decDefault.checkHasTargetsCount(), false)
  assert.equal(decDefault.getTargetsCount(), 0)
  assert.equal(decDefault.checkHasTargetRadius(), false)
  assert.equal(decDefault.getTargetRadius(), 0)

  const customCfg = CoSkillCfg.fromJson({ skillId: 59000201, targetsCount: 1, targetRadius: 2 })
  const decCustom = CoSkillCfg.decode(customCfg.encode())
  assert.equal(decCustom.checkHasTargetsCount(), true)
  assert.equal(decCustom.getTargetsCount(), 1)
  assert.equal(decCustom.checkHasTargetRadius(), true)
  assert.equal(decCustom.getTargetRadius(), 2)
})

test('CoSkills_Utils_Common resolves total count, max single count, count list, per-index radius, range, and slices across skill groups', async () => {
  const { CoBasicCfg, CoSkillCfg, internal } = await runtime
  const {
    getPowerSkillTargetsCountBySkillIds,
    getMaxSinglePowerSkillTargetsCountBySkillIds,
    getPowerSkillTargetsCountListBySkillIds,
    getPowerSkillTargetRadiusBySkillIds,
    getPowerSkillTargetRangeBySkillIds,
    sliceTargetGridIndexesBySkillIds,
  } = internal.CoSkills_Utils_Common

  const skillMap = new Map([
    [100, CoSkillCfg.fromJson({ skillId: 100 })],
    [101, CoSkillCfg.fromJson({ skillId: 101, targetsCount: 1, targetRadius: 2 })],
    [102, CoSkillCfg.fromJson({ skillId: 102 })],
    [103, CoSkillCfg.fromJson({ skillId: 103, targetsCount: 2, targetRadius: 4 })],
    [104, CoSkillCfg.fromJson({ skillId: 104, targetsCount: 0, targetRadius: 5 })],
  ])
  const gameConfig = { getCoSkillCfg: id => skillMap.get(id) ?? null }

  const group = [100, 101, 102, 103]
  assert.equal(getPowerSkillTargetsCountBySkillIds(gameConfig, group), 3)
  assert.equal(getMaxSinglePowerSkillTargetsCountBySkillIds(gameConfig, group), 2)
  assert.deepEqual(Array.from(getPowerSkillTargetsCountListBySkillIds(gameConfig, group)), [1, 2])

  assert.equal(getPowerSkillTargetRadiusBySkillIds(gameConfig, group, 0), 2)
  assert.equal(getPowerSkillTargetRadiusBySkillIds(gameConfig, group, 1), 4)
  assert.equal(getPowerSkillTargetRadiusBySkillIds(gameConfig, group, 2), 4)
  // Clamps to last targeted skill's radius once all targets are chosen
  assert.equal(getPowerSkillTargetRadiusBySkillIds(gameConfig, group, 3), 4)

  assert.deepEqual({ ...getPowerSkillTargetRangeBySkillIds(gameConfig, group, 0) }, { startIndex: 0, targetsCount: 1, targetRadius: 2 })
  assert.deepEqual({ ...getPowerSkillTargetRangeBySkillIds(gameConfig, group, 1) }, { startIndex: 1, targetsCount: 2, targetRadius: 4 })
  assert.deepEqual({ ...getPowerSkillTargetRangeBySkillIds(gameConfig, group, 2) }, { startIndex: 1, targetsCount: 2, targetRadius: 4 })
  assert.equal(getPowerSkillTargetRangeBySkillIds(gameConfig, group, 3), null)
  assert.equal(getPowerSkillTargetRangeBySkillIds(gameConfig, group, -1), null)

  assert.deepEqual(
    Array.from(sliceTargetGridIndexesBySkillIds(gameConfig, group, ['a', 'b', 'c']), s => Array.from(s)),
    [[], ['a'], [], ['b', 'c']],
  )
  assert.deepEqual(
    Array.from(sliceTargetGridIndexesBySkillIds(gameConfig, group, null), s => Array.from(s)),
    [[], [], [], []],
  )

  // Radius is ignored when targetsCount <= 0
  assert.equal(getPowerSkillTargetsCountBySkillIds(gameConfig, [104]), 0)
  assert.equal(getMaxSinglePowerSkillTargetsCountBySkillIds(gameConfig, [104]), 0)
  assert.deepEqual(Array.from(getPowerSkillTargetsCountListBySkillIds(gameConfig, [104])), [])
  assert.equal(getPowerSkillTargetRadiusBySkillIds(gameConfig, [104]), 0)
  assert.equal(getPowerSkillTargetRangeBySkillIds(gameConfig, [104], 0), null)

  const cyrus = makeBaseCoBasicCfg(CoBasicCfg, {
    coId: 59000,
    powerSkillIds: [100],
    superPowerSkillIds: [101, 102],
  })
  assert.equal(getPowerSkillTargetsCountBySkillIds(gameConfig, cyrus.getPowerSkillIds()), 0)
  assert.equal(getPowerSkillTargetsCountBySkillIds(gameConfig, cyrus.getSuperPowerSkillIds()), 1)
  assert.equal(getPowerSkillTargetRadiusBySkillIds(gameConfig, cyrus.getSuperPowerSkillIds()), 2)
})

test('Player.checkCanUseCoSkill and Unit.checkCanUseCoSkill enforce max single-skill targetsCount <= map gridsCount', async () => {
  const { CoBasicCfg, CoSkillCfg, SerialPlayer, internal } = await runtime
  const { Player } = internal.Players_Player
  const { Unit } = internal.Units_Unit
  const { SkillTypeId } = internal.CoSkills_Constants

  const skillMap = new Map([
    [101, CoSkillCfg.fromJson({ skillId: 101, targetsCount: 3, targetRadius: 1 })],
    [102, CoSkillCfg.fromJson({ skillId: 102, targetsCount: 2, targetRadius: 1 })],
    [103, CoSkillCfg.fromJson({ skillId: 103, targetsCount: 2, targetRadius: 2 })],
  ])
  const coMap = new Map([
    [1, makeBaseCoBasicCfg(CoBasicCfg, {
      coId: 1,
      coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Trilogy,
      powerEnergy: 10,
      powerSkillIds: [101],
    })],
    [2, makeBaseCoBasicCfg(CoBasicCfg, {
      coId: 2,
      coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Trilogy,
      powerEnergy: 10,
      powerSkillIds: [102, 103], // sum = 4, max single = 2
    })],
    [3, makeBaseCoBasicCfg(CoBasicCfg, {
      coId: 3,
      coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Dor,
      powerEnergy: 10,
      powerSkillIds: [102, 103], // sum = 4, max single = 2
    })],
  ])

  const pTooSmall = new Player()
  const warTooSmall = makeFakeWar(coMap, skillMap, 2)
  pTooSmall.init(makeSerialPlayer(SerialPlayer, { coId: 1, coCurrentEnergy: 10 }), warTooSmall.getGcData(), false)
  pTooSmall.startRunning(warTooSmall)
  assert.equal(pTooSmall.checkCanUseCoSkill(SkillTypeId.Power), false)

  const pExact = new Player()
  const warExact = makeFakeWar(coMap, skillMap, 3)
  pExact.init(makeSerialPlayer(SerialPlayer, { coId: 1, coCurrentEnergy: 10 }), warExact.getGcData(), false)
  pExact.startRunning(warExact)
  assert.equal(pExact.checkCanUseCoSkill(SkillTypeId.Power), true)

  // Two 2-target skills (sum = 4 > 3 grids, max = 2 <= 3 grids) must be allowed on a 3-grid map
  const pMulti = new Player()
  pMulti.init(makeSerialPlayer(SerialPlayer, { coId: 2, coCurrentEnergy: 10 }), warExact.getGcData(), false)
  pMulti.startRunning(warExact)
  assert.equal(pMulti.getPowerSkillTargetsCount(SkillTypeId.Power), 4)
  assert.equal(pMulti.getMaxSinglePowerSkillTargetsCount(SkillTypeId.Power), 2)
  assert.equal(pMulti.checkCanUseCoSkill(SkillTypeId.Power), true)

  // Unit.checkCanUseCoSkill (DoR) follows the same max-single-skill rule
  const pDor = new Player()
  pDor.init(makeSerialPlayer(SerialPlayer, { coId: 3, coCurrentEnergy: 10 }), warExact.getGcData(), false)
  pDor.startRunning(warExact)
  const unitDor = Object.assign(Object.create(Unit.prototype), {
    getIsCoOnboard: () => true,
    getPlayer: () => pDor,
    getWar: () => warExact,
    getPlayerIndex: () => 1,
  })
  assert.equal(unitDor.checkCanUseCoSkill(SkillTypeId.Power), true)
  const warOneGrid = makeFakeWar(coMap, skillMap, 1)
  const pDorSmall = new Player()
  pDorSmall.init(makeSerialPlayer(SerialPlayer, { coId: 3, coCurrentEnergy: 10 }), warOneGrid.getGcData(), false)
  pDorSmall.startRunning(warOneGrid)
  const unitDorSmall = Object.assign(Object.create(Unit.prototype), {
    getIsCoOnboard: () => true,
    getPlayer: () => pDorSmall,
    getWar: () => warOneGrid,
    getPlayerIndex: () => 1,
  })
  assert.equal(unitDorSmall.checkCanUseCoSkill(SkillTypeId.Power), false)
})

test('ChoosingCoActiveSkillTarget supports sequential multi-skill selection, cross-skill overlap, dynamic radius, and pop-on-cancel', async () => {
  const { CoBasicCfg, CoSkillCfg, SerialPlayer, internal, sfxLog } = await runtime
  const { Player } = internal.Players_Player
  const { GridIndex } = internal.AuxiliaryTypes_GridIndex
  const { SkillTypeId } = internal.CoSkills_Constants
  const { StateId } = internal.ActionPlanners_Constants
  const { ChoosingCoActiveSkillTarget } = internal.ActionPlanners_States_ChoosingCoActiveSkillTarget

  // Base skills [101, 102] are reversed by Player._mergeCoSkills -> [102, 101]
  // So skill 102 (targetsCount=1, targetRadius=2) comes first, then skill 101 (targetsCount=2, targetRadius=1).
  const skillMap = new Map([
    [101, CoSkillCfg.fromJson({ skillId: 101, targetsCount: 2, targetRadius: 1 })],
    [102, CoSkillCfg.fromJson({ skillId: 102, targetsCount: 1, targetRadius: 2 })],
  ])
  const coMap = new Map([
    [1, makeBaseCoBasicCfg(CoBasicCfg, {
      coId: 1,
      coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Trilogy,
      powerEnergy: 10,
      powerSkillIds: [101, 102],
      superPowerSkillIds: [101],
    })],
  ])

  const war = Object.assign(new internal.SinglePlayerWars_War.War(), makeFakeWar(coMap, skillMap, 100))
  const player = new Player()
  player.init(makeSerialPlayer(SerialPlayer, { coId: 1, coCurrentEnergy: 10 }), war.getGcData(), false)
  player.startRunning(war)

  let cursorRadius = -1
  let previousGridIndex = null
  war.getPlayerInTurn = () => player
  war.getCursor = () => ({
    getPreviousGridIndex: () => previousGridIndex,
    setGridIndex: () => {},
    getView: () => ({
      setTargetAreaRadius: r => { cursorRadius = r },
    }),
  })

  let stateId = StateId.Idle
  let skillTypeId = null
  const targets = []
  let updateViewCalls = 0
  const actionPlanner = {
    getWar: () => war,
    getFocusUnitOnMap: () => null,
    getStateId: () => stateId,
    setStateId: s => { stateId = s },
    getCoActiveSkillTypeId: () => skillTypeId,
    setCoActiveSkillSkillType: t => { skillTypeId = t },
    clearCoActiveSkillSkillType: () => { skillTypeId = null },
    getMaxCoActiveSkillTargetsCount: () => skillTypeId == null ? null : player.getPowerSkillTargetsCount(skillTypeId),
    getCurrentCoActiveSkillTargetRange: () => skillTypeId == null ? null : player.getPowerSkillTargetRange(skillTypeId, targets.length),
    getCoActiveSkillTargetGridIndexArray: () => targets,
    checkHasCoActiveSkillTargetGridIndex: g => targets.some(v => v.checkIsEqual(g)),
    addCoActiveSkillTargetGridIndex: g => { targets.push(g) },
    popCoActiveSkillTargetGridIndex: () => { targets.pop() },
    clearCoActiveSkillTargetGridIndexArray: () => { targets.length = 0 },
    updateView: () => { updateViewCalls++ },
  }

  const state = ChoosingCoActiveSkillTarget.getInstance()
  // Seed stale target to verify doApplyOnTouchButton clears previous targets
  targets.push(new GridIndex(9, 9))
  state.doApplyOnTouchButton(actionPlanner, SkillTypeId.Power)
  assert.equal(stateId, StateId.ChoosingCoActiveSkillTarget)
  assert.equal(targets.length, 0)
  assert.equal(cursorRadius, 2)

  // Target 0 for skill 102: (1, 1) -> cursor radius transitions to skill 101's radius (1)
  const g11 = new GridIndex(1, 1)
  const g22 = new GridIndex(2, 2)
  assert.equal(state.getNextStateIdOnTap(actionPlanner, g11), StateId.ChoosingCoActiveSkillTarget)
  state.doApplyOnTap(actionPlanner, g11)
  assert.equal(targets.length, 1)
  assert.equal(cursorRadius, 1)

  // Target 1 for skill 101: cross-skill overlap on (1, 1) must be allowed!
  sfxLog.length = 0
  assert.equal(state.getNextStateIdOnTap(actionPlanner, g11), StateId.ChoosingCoActiveSkillTarget)
  state.doApplyOnTap(actionPlanner, g11)
  assert.equal(targets.length, 2)
  assert.equal(sfxLog.at(-1), 'CursorConfirm01')
  assert.equal(cursorRadius, 1)

  // Target 2 for skill 101: within-skill duplicate on (1, 1) must be rejected!
  sfxLog.length = 0
  state.doApplyOnTap(actionPlanner, g11)
  assert.equal(targets.length, 2)
  assert.equal(sfxLog.at(-1), 'CursorMove01')

  // Cancel pops only the second (1, 1), preserving skill 102's (1, 1)
  state.cancel(actionPlanner)
  assert.equal(targets.length, 1)
  assert.equal(targets[0].checkIsEqual(g11), true)
  assert.equal(cursorRadius, 1)

  // Cancel again pops (1, 1) and restores skill 102's radius (2)
  state.cancel(actionPlanner)
  assert.equal(targets.length, 0)
  assert.equal(cursorRadius, 2)

  // Complete all 3 targets: (1, 1), (1, 1), (2, 2)
  state.doApplyOnTap(actionPlanner, g11)
  state.doApplyOnTap(actionPlanner, g11)
  state.doApplyOnTap(actionPlanner, g22)
  assert.equal(targets.length, 3)
  assert.equal(cursorRadius, 1)

  // Drag keeps radius consistent
  state.doApplyOnDrag(actionPlanner)
  assert.equal(cursorRadius, 1)

  // Confirmation tap on any selected grid transitions to RequestingPlayerUseCoActiveSkill
  previousGridIndex = g22
  assert.equal(state.getNextStateIdOnTap(actionPlanner, g22), StateId.RequestingPlayerUseCoActiveSkill)
  assert.ok(updateViewCalls > 0)
})

test('PlayerUseCoSkill and UnitUseCoSkill revisers allow cross-skill overlap and reject within-skill duplicates', async () => {
  const { CoBasicCfg, CoSkillCfg, SerialPlayer, WoPlayerUseCoSkill, WoUnitUseCoSkill, internal } = await runtime
  const { Player } = internal.Players_Player
  const { Unit } = internal.Units_Unit
  const { SkillTypeId } = internal.CoSkills_Constants
  const { ClientErrorCode } = internal.Utils_ClientErrorCode
  const { MapSize } = internal.AuxiliaryTypes_MapSize
  const playerReviser = internal.WarOperations_Revisers_Utils_PlayerUseCoSkill
  const unitReviser = internal.WarOperations_Revisers_Utils_UnitUseCoSkill

  const skillMap = new Map([
    [101, CoSkillCfg.fromJson({ skillId: 101, targetsCount: 2, targetRadius: 1 })],
    [102, CoSkillCfg.fromJson({ skillId: 102, targetsCount: 1, targetRadius: 2 })],
  ])
  const coMap = new Map([
    [1, makeBaseCoBasicCfg(CoBasicCfg, {
      coId: 1,
      coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Trilogy,
      powerEnergy: 10,
      powerSkillIds: [101, 102], // getCoSkills -> [102 (1), 101 (2)]
    })],
    [2, makeBaseCoBasicCfg(CoBasicCfg, {
      coId: 2,
      coEnergyTypeId: internal.Cos_Constants.EnergyTypeId.Dor,
      powerEnergy: 10,
      powerSkillIds: [101, 102],
    })],
  ])

  const mapSize = new MapSize(5, 5)
  const makeReviserWar = (coId) => {
    const war = makeFakeWar(coMap, skillMap, 25)
    war.getTurnPhaseCode = () => internal.Turns_Constants.PhaseCode.Main
    war.getTileMap = () => ({ getMapSize: () => mapSize })
    const player = new Player()
    player.init(makeSerialPlayer(SerialPlayer, { playerIndex: 1, userId: 42, coId, coCurrentEnergy: 10 }), war.getGcData(), false)
    player.startRunning(war)
    war.getPlayerInTurn = () => player
    const unit = Object.assign(Object.create(Unit.prototype), {
      getIsCoOnboard: () => true,
      getPlayer: () => player,
      getWar: () => war,
      getPlayerIndex: () => 1,
    })
    war.getUnitMap = () => ({ getUnit: () => unit })
    return war
  }

  const playerWar = makeReviserWar(1)
  // Valid: skill 102 gets [(1,1)], skill 101 gets [(1,1), (2,2)]
  const validPlayerRes = playerReviser.revise(playerWar, WoPlayerUseCoSkill.fromJson({
    skillType: SkillTypeId.Power,
    targetGridIndexArray: [{ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 2 }],
  }), 42)
  assert.equal(validPlayerRes.errorCode, ClientErrorCode.NoError)
  assert.equal(validPlayerRes.operation?.getWoPlayerUseCoSkill()?.getTargetGridIndexArray().length, 3)

  // Invalid: duplicate within skill 101's slice [(2,2), (2,2)]
  const dupWithinPlayerRes = playerReviser.revise(playerWar, WoPlayerUseCoSkill.fromJson({
    skillType: SkillTypeId.Power,
    targetGridIndexArray: [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 2, y: 2 }],
  }), 42)
  assert.equal(dupWithinPlayerRes.errorCode, ClientErrorCode.WarOperationReviser_RevisePlayerUseCoSkill_04)

  // Invalid: wrong total count
  const badCountPlayerRes = playerReviser.revise(playerWar, WoPlayerUseCoSkill.fromJson({
    skillType: SkillTypeId.Power,
    targetGridIndexArray: [{ x: 1, y: 1 }, { x: 2, y: 2 }],
  }), 42)
  assert.equal(badCountPlayerRes.errorCode, ClientErrorCode.WarOperationReviser_RevisePlayerUseCoSkill_03)

  // Invalid: out of bounds
  const oobPlayerRes = playerReviser.revise(playerWar, WoPlayerUseCoSkill.fromJson({
    skillType: SkillTypeId.Power,
    targetGridIndexArray: [{ x: 9, y: 9 }, { x: 1, y: 1 }, { x: 2, y: 2 }],
  }), 42)
  assert.equal(oobPlayerRes.errorCode, ClientErrorCode.WarOperationReviser_RevisePlayerUseCoSkill_04)

  const unitWar = makeReviserWar(2)
  const validUnitRes = unitReviser.revise(unitWar, WoUnitUseCoSkill.fromJson({
    skillType: SkillTypeId.Power,
    targetGridIndexArray: [{ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 2 }],
  }), 42)
  assert.equal(validUnitRes.errorCode, ClientErrorCode.NoError)

  const dupWithinUnitRes = unitReviser.revise(unitWar, WoUnitUseCoSkill.fromJson({
    skillType: SkillTypeId.Power,
    targetGridIndexArray: [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 2, y: 2 }],
  }), 42)
  assert.equal(dupWithinUnitRes.errorCode, ClientErrorCode.WarOperationReviser_ReviseUnitUseCoSkill_08)

  const oobUnitRes = unitReviser.revise(unitWar, WoUnitUseCoSkill.fromJson({
    skillType: SkillTypeId.Power,
    targetGridIndexArray: [{ x: 1, y: 1 }, { x: 9, y: 9 }, { x: 2, y: 2 }],
  }), 42)
  assert.equal(oobUnitRes.errorCode, ClientErrorCode.WarOperationReviser_ReviseUnitUseCoSkill_07)
})

test('PlayerUseCoSkill and UnitUseCoSkill executors route each skill its own sliced targetGridIndexes', async () => {
  const { CoSkillCfg, WoPlayerUseCoSkill, WoUnitUseCoSkill, internal } = await runtime
  const { SkillTypeId, FixedAreaDamageTargetTypeId } = internal.CoSkills_Constants
  const { MapSize } = internal.AuxiliaryTypes_MapSize
  const { GridIndex } = internal.AuxiliaryTypes_GridIndex
  const playerExecutor = internal.WarOperations_Executors_Utils_PlayerUseCoSkill
  const unitExecutor = internal.WarOperations_Executors_Utils_UnitUseCoSkill

  // Skill 201: 1 target, damage 4; Skill 202: 2 targets, damage 2
  const skillMap = new Map([
    [201, CoSkillCfg.fromJson({
      skillId: 201,
      targetsCount: 1,
      targetRadius: 0,
      instantManual: { fixedAreaDamage: { targetTypeId: FixedAreaDamageTargetTypeId.Appointed, radius: 0, damage: 4, isIndiscriminate: false, changeUnitActionStateId: -1, canDestroy: false } },
    })],
    [202, CoSkillCfg.fromJson({
      skillId: 202,
      targetsCount: 2,
      targetRadius: 0,
      instantManual: { fixedAreaDamage: { targetTypeId: FixedAreaDamageTargetTypeId.Appointed, radius: 0, damage: 2, isIndiscriminate: false, changeUnitActionStateId: -1, canDestroy: false } },
    })],
  ])
  const mapSize = new MapSize(5, 1)

  const runExecutorCase = async (mode) => {
    const hps = [100, 100, 100, 100]
    const makeFakeUnit = (idx, playerIndex, teamIndex) => ({
      getPlayerIndex: () => playerIndex,
      getTeamIndex: () => teamIndex,
      getUnitTypeId: () => 0,
      getCurrentHp: () => hps[idx],
      getNormalizedCurrentHp: () => Math.ceil(hps[idx] / 10),
      getMaxHp: () => 100,
      setCurrentHp: v => { hps[idx] = v },
      setActionState: () => {},
      flushDataToView: () => {},
      checkAndUpdateAiMode: () => false,
      serialize: () => ({}),
      getPlayer: () => player,
    })

    let player
    const units = [
      makeFakeUnit(0, 1, 1),
      makeFakeUnit(1, 2, 2),
      makeFakeUnit(2, 2, 2),
      makeFakeUnit(3, 2, 2),
    ]
    const unitMap = {
      getMapSize: () => mapSize,
      getUnitOnMap: g => units[g.getX()] ?? null,
      getUnit: g => units[g.getX()] ?? null,
      setUnitOnMap: () => {},
      getAllUnits: () => units,
      getAllUnitsOnMap: () => units,
      checkHasUnitForPlayer: p => p === 1 || p === 2,
      getUnitGridIdArrayForEachTeam: () => [],
    }
    const war = {
      getGcData: () => ({ getCoSkillCfg: id => skillMap.get(id) ?? null }),
      getUnitMap: () => unitMap,
      getTileMap: () => ({ getMapSize: () => mapSize, generateAllTileAppearanceInfos: () => [] }),
      getFogMap: () => ({ getVisibilityArrayFromPaths: () => [] }),
      getVisibleThingsForEachTeam: () => [],
      getPlayerInTurn: () => player,
      getPlayerIndexInTurn: () => 1,
      getPlayerManager: () => ({
        getTotalPlayersCount: () => 2,
        getPlayer: idx => ({ getAliveState: () => 0, setAliveState: () => {} }),
      }),
      getWarStatisticsManager: () => ({ addUnitStatistics: () => {} }),
      getGridVisualEffect: () => null,
      moveUnit: () => new internal.AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation(),
      updateTilesAndUnitsOnVisibilityChanged: () => {},
    }
    player = {
      getWar: () => war,
      getPlayerIndex: () => 1,
      getTeamIndex: () => 1,
      getUserId: () => 42,
      getCoSkills: () => [201, 202],
      getCoCurrentSkills: () => [201, 202],
      getCoGridIndexListOnMap: () => [],
      getCoZoneRadius: () => 0,
      updateOnUseCoSkill: () => {},
    }

    const targets = [{ x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }]
    if (mode === 'playerInner') {
      const post = playerExecutor.executeAsInnerWar(war, WoPlayerUseCoSkill.fromJson({
        skillType: SkillTypeId.Power,
        targetGridIndexArray: targets,
      }))
      const out = post(new internal.AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation(), 1)
      assert.equal(out.getWoPlayerUseCoSkill()?.getTargetGridIndexArray().length, 3)
    } else if (mode === 'playerUnified') {
      await playerExecutor.executeAsUnifiedWar(war, WoPlayerUseCoSkill.fromJson({
        skillType: SkillTypeId.Power,
        targetGridIndexArray: targets,
      }), true)
    } else if (mode === 'unitInner') {
      const revisedPath = {
        getNodes: () => [{ gridIndex: new GridIndex(0, 0) }],
        getLaunchUnitId: () => null,
        getIsBlocked: () => false,
        getFuelConsumption: () => 0,
      }
      const post = unitExecutor.executeAsInnerWar(war, WoUnitUseCoSkill.fromJson({
        skillType: SkillTypeId.Power,
        targetGridIndexArray: targets,
      }), revisedPath)
      const out = post(new internal.AuxiliaryTypes_ChangedThingsForWarOperation.ChangedThingsForWarOperation(), 1)
      assert.equal(out.getWoUnitUseCoSkill()?.getTargetGridIndexArray().length, 3)
    } else if (mode === 'unitUnified') {
      await unitExecutor.executeAsUnifiedWar(war, WoUnitUseCoSkill.fromJson({
        skillType: SkillTypeId.Power,
        path: { nodes: [{ x: 0, y: 0 }] },
        targetGridIndexArray: targets,
      }), true)
    }

    // Target 0 (x=1) receives ONLY skill 201's 40 HP damage -> 60 HP
    // Targets 1, 2 (x=2, x=3) receive ONLY skill 202's 20 HP damage -> 80 HP
    assert.deepEqual(hps, [100, 60, 80, 80], `failed for mode=${mode}`)
  }

  for (const mode of ['playerInner', 'playerUnified', 'unitInner', 'unitUnified']) {
    await runExecutorCase(mode)
  }
})

test('All generated FullConfig*.bin files preserve migrated targetsCount/targetRadius invariants', async () => {
  const { FullConfig, internal } = await runtime
  const { getPowerSkillTargetsCountBySkillIds, getPowerSkillTargetRadiusBySkillIds } = internal.CoSkills_Utils_Common

  const configFiles = [
    'FullConfigA0000000.bin',
    'FullConfigB0000000.bin',
    'FullConfigB0000001.bin',
    'FullConfigB0000002.bin',
    'FullConfigB0000003.bin',
    'FullConfigC0000000.bin',
    'FullConfigD0000000.bin',
  ]

  for (const file of configFiles) {
    const bytes = readGameConfigBytes(file)
    const cfg = FullConfig.decode(bytes)
    const skillById = new Map(cfg.getCoSkill().map(s => [s.getSkillId(), s]))
    const gameConfig = { getCoSkillCfg: id => skillById.get(id) ?? null }

    for (const skill of cfg.getCoSkill()) {
      const tc = skill.getTargetsCount()
      const tr = skill.getTargetRadius()
      assert.ok(tc >= 0, `${file} skill ${skill.getSkillId()} negative targetsCount: ${tc}`)
      assert.ok(tr >= 0, `${file} skill ${skill.getSkillId()} negative targetRadius: ${tr}`)
      if (tc <= 0) {
        assert.equal(tr, 0, `${file} skill ${skill.getSkillId()} targetRadius must be 0 when targetsCount <= 0`)
      }
    }

    for (const co of cfg.getCoBasic()) {
      for (const sid of co.getPassiveSkillIds()) {
        const sk = skillById.get(sid)
        assert.ok(sk != null, `${file} coId=${co.getCoId()} missing passive skill ${sid}`)
        assert.equal(sk.getTargetsCount(), 0, `${file} coId=${co.getCoId()} passive skill ${sid} has targetsCount > 0`)
        assert.equal(sk.getTargetRadius(), 0, `${file} coId=${co.getCoId()} passive skill ${sid} has targetRadius > 0`)
      }

      if (co.getCoId() === 59000) {
        assert.equal(getPowerSkillTargetsCountBySkillIds(gameConfig, co.getPowerSkillIds()), 0, `${file} Cyrus power count`)
        assert.equal(getPowerSkillTargetRadiusBySkillIds(gameConfig, co.getPowerSkillIds()), 0, `${file} Cyrus power radius`)
        assert.equal(getPowerSkillTargetsCountBySkillIds(gameConfig, co.getSuperPowerSkillIds()), 1, `${file} Cyrus superPower count`)
        assert.equal(getPowerSkillTargetRadiusBySkillIds(gameConfig, co.getSuperPowerSkillIds()), 2, `${file} Cyrus superPower radius`)
        const sk59000201 = skillById.get(59000201)
        assert.equal(sk59000201?.getTargetsCount(), 1)
        assert.equal(sk59000201?.getTargetRadius(), 2)
      } else {
        assert.equal(getPowerSkillTargetsCountBySkillIds(gameConfig, co.getPowerSkillIds()), 0, `${file} coId=${co.getCoId()} power count`)
        assert.equal(getPowerSkillTargetRadiusBySkillIds(gameConfig, co.getPowerSkillIds()), 0, `${file} coId=${co.getCoId()} power radius`)
        assert.equal(getPowerSkillTargetsCountBySkillIds(gameConfig, co.getSuperPowerSkillIds()), 0, `${file} coId=${co.getCoId()} superPower count`)
        assert.equal(getPowerSkillTargetRadiusBySkillIds(gameConfig, co.getSuperPowerSkillIds()), 0, `${file} coId=${co.getCoId()} superPower radius`)
      }
    }
  }
})
