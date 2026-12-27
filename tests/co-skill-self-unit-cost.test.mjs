import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'

const runtime = (async () => {
  const loader = await loadModules(fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/FullConfig.ts', import.meta.url)))
  const proto = {}
  for (const name of [
    'Config/FullConfig',
    'Config/CoBasicCfg',
    'Config/CoSkillCfg',
    'Config/CoSkillCfg/Persistent',
    'Config/CoSkillCfg/Persistent/SelfUnitPermanentAttributes',
    'Config/CoSkillCfg/Persistent/SelfUnitPermanentAttributes/Conditions',
    'Config/CoSkillCfg/Persistent/SelfUnitPermanentAttributes/Cost',
    'Config/CoSkillCfg/Persistent/SelfTileCommonAttributes/UnitProductionPermissions',
    'Config/UnitTemplateCfg',
    'Config/UnitCategoryCfg',
    'Structure/GridIndex',
    'Structure/TileBuff',
    'WarOperation/WoContainer',
    'WarOperation/WoPlayerProduceUnit',
    'WarSerialization/SerialPlayer',
    'WarSerialization/SerialUnit',
    'WarSerialization/WsUnitStatistics',
  ]) {
    Object.assign(proto, await loader(fileURLToPath(new URL(`../src/proto/schema/CommonProto/${name}.ts`, import.meta.url))))
  }

  const internal = {
    Users_Model: { getSelfUserId: () => 42 },
    Notifications_Dispatcher: { dispatch() {} },
    Helpers_Team: { encodeTeamIndex: () => 0 },
    GridMarks_Utils: {},
    Sounds_Constants: { ShortSfxCode: { UnitProduction: 1 } },
    Sounds_SoundPlayer: { playShortSfx() {} },
    Lang_Utils: { getText: () => '', getUnitName: () => '' },
    HalfwayReplayWar_Model_HrwWar: { HrwWar: class {} },
    MapEditor_Models_MeWar: { MeWar: class {} },
    MultiPlayerWar_Model_MpwWar: { MpwWar: class {} },
    ReplayWar_Model_RwWar: { RwWar: class {} },
    SinglePlayerWars_War: { War: class {} },
    TestWar_Model_TwWar: { TwWar: class {} },
    Visibilities_Utils: { getObserverTeamIndexListForUnitOnMap: () => null },
    Units_UnitViewData: { UnitViewData: { generateFromSerialUnit: () => ({}) } },
    UiBridges_BoardViewFactory: {
      requireFactory: () => ({
        acquireUnitView: () => ({
          dispose() {},
          loadViewData() { return false },
          loadViewDataFromUnit() { return false },
          refreshAllViews() {},
          setIsVisible() {},
          moveAlongPath: async () => {},
          moveAlongExtraPath: async () => {},
        }),
        releaseUnitView(view) { view.dispose() },
      }),
    },
    Units_UnitViewPool: {
      UnitViewPool: {
        getInstance: () => ({
          acquire: () => ({
            loadViewData() {},
            loadViewDataFromUnit() {},
            refreshAllViews() {},
            setPositionByGridIndex() {},
          }),
          release() {},
        }),
      },
    },
    AuxiliaryTypes_ChangedThingsForWarOperation: {
      ChangedThingsForWarOperation: class {
        addUnit() {}
        addPlayer() {}
        addTile() {}
        mergeFrom() { return this }
      },
    },
    WarOperations_Executors_Utils_Common: {
      postProcessInnerWarOperation: () => {},
      handleCommonExtraData: () => {},
    },
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_PromotionOffsetsWhenProduced: {
      getTotalOffset: () => 0,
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
        if (/\/internal(?:\.ts)?$/.test(specifier)) return internal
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
    Helpers_Collection: 'helpers/Collection',
    Numbers_Constants: 'numbers/Constants',
    Numbers_Utils: 'numbers/Utils',
    Geometries_Constants: 'geometries/Constants',
    AuxiliaryTypes_GridIndex: 'auxiliaryTypes/GridIndex',
    Cos_Constants: 'cos/Constants',
    Cos_Utils: 'cos/Utils',
    CoSkills_Constants: 'coSkills/Constants',
    CoSkills_Types: 'coSkills/Types',
    CoSkills_Utils_Common: 'coSkills/utils/Common',
    Turns_Constants: 'turns/Constants',
    TileBuffs_Constants: 'tileBuffs/Constants',
    Tiles_Constants_Common: 'tiles/constants/Common',
    Tiles_Utils_Common: 'tiles/utils/Common',
    Units_Constants: 'units/Constants',
    Units_Utils_Common: 'units/utils/Common',
    Units_Utils_Serialization: 'units/utils/Serialization',
    Players_Constants: 'players/Constants',
    Players_Utils_Common: 'players/utils/Common',
    CoSkills_Utils_Persistent_SelfCoEnergy: 'coSkills/utils/persistent/SelfCoEnergy',
    CoSkills_Utils_Persistent_SelfUnitPermanentAttributes_Conditions: 'coSkills/utils/persistent/selfUnitPermanentAttributes/Conditions',
    CoSkills_Utils_Persistent_SelfUnitPermanentAttributes_Cost: 'coSkills/utils/persistent/selfUnitPermanentAttributes/Cost',
    Players_Player: 'players/Player',
    Units_Unit: 'units/Unit',
    WarOperations_Revisers_Result: 'warOperations/revisers/Result',
    WarOperations_Revisers_Utils_PlayerProduceUnit: 'warOperations/revisers/utils/PlayerProduceUnit',
    WarOperations_Executors_Utils_PlayerProduceUnit: 'warOperations/executors/utils/PlayerProduceUnit',
  })) {
    internal[name] = loadSource(filename)
  }

  return { ...proto, internal }
})()

function makeGameConfig(proto, { skills = [], unitTemplates = [], unitCategories = [] } = {}) {
  const skillMap = new Map(skills.map(([id, json]) => [id, proto.CoSkillCfg.fromJson({ skillId: id, showZone: false, ...json })]))
  const templateMap = new Map(unitTemplates.map(([id, json]) => [id, proto.UnitTemplateCfg.fromJson({
    unitTypeId: id,
    maxHp: 100,
    moveTypeId: 0,
    moveRange: 3,
    maxFuel: 99,
    fuelConsumptionPerTurn: 0,
    visionRange: 2,
    attackRangeMin: 1,
    attackRangeMax: 1,
    productionCost: 1000,
    energyPerNormalizedHp: 0,
    ...json,
  })]))
  const categoryMap = new Map(unitCategories.map(([id, unitTypeIds]) => [id, proto.UnitCategoryCfg.fromJson({
    unitCategoryId: id,
    unitTypeIds,
  })]))

  return {
    getCoSkillCfg: id => skillMap.get(id) ?? null,
    getCoBasicCfg: () => proto.CoBasicCfg.fromJson({
      coId: 1,
      coEnergyTypeId: 0,
      maxBoardCount: 0,
      coCategoryId: 0,
      zoneExpansionEnergyList: [],
      coEnergyRequirementParams: [0, 0],
      passiveSkillIds: [],
      powerSkillIds: [],
      superPowerSkillIds: [],
      aiBoardUnitTypeAndScore: [],
    }),
    getUnitTemplateCfg: id => templateMap.get(id) ?? null,
    getUnitCategoryCfg: id => categoryMap.get(id) ?? null,
    getUnitMaxPromotion: () => 3,
    checkIsUnitTypeInCategory: (unitTypeId, categoryId) => {
      if (categoryId === 1) return true
      if (categoryId === 0) return false
      const ids = categoryMap.get(categoryId)?.getUnitTypeIds() ?? []
      return ids.includes(unitTypeId)
    },
  }
}

function makePlayer(proto, internal, gcData, skillIds, fund = 20000) {
  const player = new internal.Players_Player.Player()
  const war = {
    getGcData: () => gcData,
    getPlayer: () => player,
    getPlayerManager: () => ({ getPlayer: () => player }),
    getUnitMap: () => ({ getAllUnits: () => [] }),
    getCommonSettingManager: () => ({
      getSettingsInitialCoEnergy: () => 0,
      getSettingsCoEnergyGrowthRate: () => 100,
      getSettingsIncomeMultiplier: () => 100,
    }),
    getWarEventManager: () => ({
      getOpaInitialCoEnergy: () => 0,
    }),
    getWeatherManager: () => ({ getCurrentWeatherType: () => 1 }),
  }
  player.init(proto.SerialPlayer.fromJson({
    playerIndex: 1,
    fund,
    hasVotedForDraw: false,
    aliveState: internal.Players_Constants.AliveStateId.Alive,
    restTimeToBoot: 0,
    userId: 10,
    unitAndTileSkinId: 1,
    coId: 1,
    coCurrentEnergy: 0,
    coUsingSkillType: internal.CoSkills_Constants.SkillTypeId.Passive,
    coIsDestroyedInTurn: false,
    coPowerActivatedCount: 0,
    watchOngoingSrcUserIdArray: [],
    watchRequestSrcUserIdArray: [],
    markedGridArray: [],
    hiddenGridMarkTypeIdArray: [],
    deprecatedMarkedGridIdArray: [],
    isSkipTurn: false,
    playerAttributeBonus: {
      additionalPassiveSkillIdList: skillIds,
    },
  }), gcData, false)
  player.startRunning(war)
  return { player, war }
}

test('SelfUnitPermanentAttributes.Cost & Conditions helpers handle null/missing, None/All/specific categories, offset-only, multiplierPct-only, and combined', async () => {
  const { SelfUnitPermanentAttributes, Conditions, Cost, internal } = await runtime
  const condHelper = internal.CoSkills_Utils_Persistent_SelfUnitPermanentAttributes_Conditions
  const costHelper = internal.CoSkills_Utils_Persistent_SelfUnitPermanentAttributes_Cost
  const gameConfig = makeGameConfig(await runtime, {
    unitCategories: [[10, [1]], [20, [2]]],
  })

  // Conditions helper
  assert.equal(condHelper.checkIsMeet({ conditions: null, gameConfig, unitTypeId: 1 }), false)
  assert.equal(condHelper.checkIsMeet({ conditions: Conditions.fromJson({}), gameConfig, unitTypeId: 1 }), false)
  assert.equal(condHelper.checkIsMeet({ conditions: Conditions.fromJson({ unitCategoryId: 0 }), gameConfig, unitTypeId: 1 }), false)
  assert.equal(condHelper.checkIsMeet({ conditions: Conditions.fromJson({ unitCategoryId: 1 }), gameConfig, unitTypeId: 99 }), true)
  assert.equal(condHelper.checkIsMeet({ conditions: Conditions.fromJson({ unitCategoryId: 10 }), gameConfig, unitTypeId: 1 }), true)
  assert.equal(condHelper.checkIsMeet({ conditions: Conditions.fromJson({ unitCategoryId: 10 }), gameConfig, unitTypeId: 2 }), false)

  // Null cfg & missing conditions / missing cost
  assert.equal(costHelper.getTotalMultiplier({ cfg: null, gameConfig, unitTypeId: 1 }), 1)
  assert.equal(costHelper.getTotalOffset({ cfg: null, gameConfig, unitTypeId: 1 }), 0)

  const noConditions = SelfUnitPermanentAttributes.fromJson({ cost: { multiplierPct: 50, offset: -500 } })
  assert.equal(costHelper.getTotalMultiplier({ cfg: noConditions, gameConfig, unitTypeId: 1 }), 1)
  assert.equal(costHelper.getTotalOffset({ cfg: noConditions, gameConfig, unitTypeId: 1 }), 0)

  const noneCategory = SelfUnitPermanentAttributes.fromJson({ conditions: { unitCategoryId: 0 }, cost: { multiplierPct: 50, offset: -500 } })
  assert.equal(costHelper.getTotalMultiplier({ cfg: noneCategory, gameConfig, unitTypeId: 1 }), 1)
  assert.equal(costHelper.getTotalOffset({ cfg: noneCategory, gameConfig, unitTypeId: 1 }), 0)

  const noCost = SelfUnitPermanentAttributes.fromJson({ conditions: { unitCategoryId: 1 } })
  assert.equal(costHelper.getTotalMultiplier({ cfg: noCost, gameConfig, unitTypeId: 1 }), 1)
  assert.equal(costHelper.getTotalOffset({ cfg: noCost, gameConfig, unitTypeId: 1 }), 0)

  // Offset-only cfg (multiplierPct unset -> must return 1, not 0)
  const offsetOnly = SelfUnitPermanentAttributes.fromJson({
    conditions: { unitCategoryId: 10 },
    cost: { offset: -1000 },
  })
  assert.equal(offsetOnly.getCost().checkHasMultiplierPct(), false)
  assert.equal(costHelper.getTotalMultiplier({ cfg: offsetOnly, gameConfig, unitTypeId: 1 }), 1)
  assert.equal(costHelper.getTotalOffset({ cfg: offsetOnly, gameConfig, unitTypeId: 1 }), -1000)
  assert.equal(costHelper.getTotalOffset({ cfg: offsetOnly, gameConfig, unitTypeId: 2 }), 0)

  // Multiplier-only cfg (offset unset -> must return 0)
  const multOnly = SelfUnitPermanentAttributes.fromJson({
    conditions: { unitCategoryId: 10 },
    cost: { multiplierPct: 80 },
  })
  assert.equal(costHelper.getTotalMultiplier({ cfg: multOnly, gameConfig, unitTypeId: 1 }), 0.8)
  assert.equal(costHelper.getTotalMultiplier({ cfg: multOnly, gameConfig, unitTypeId: 2 }), 1)
  assert.equal(costHelper.getTotalOffset({ cfg: multOnly, gameConfig, unitTypeId: 1 }), 0)

  // Combined cfg with unitCategoryId = 1 (All -> applies to all units)
  const combinedAll = SelfUnitPermanentAttributes.fromJson({
    conditions: { unitCategoryId: 1 },
    cost: { multiplierPct: 120, offset: 500 },
  })
  assert.equal(costHelper.getTotalMultiplier({ cfg: combinedAll, gameConfig, unitTypeId: 2 }), 1.2)
  assert.equal(costHelper.getTotalOffset({ cfg: combinedAll, gameConfig, unitTypeId: 2 }), 500)
  assert.equal(Cost.fromJson({}).checkHasMultiplierPct(), false)
})

test('Player & Unit apply summed offsets before multipliers and clamp base cost >= 0', async () => {
  const proto = await runtime
  const { internal } = proto
  const gameConfig = makeGameConfig(proto, {
    unitCategories: [[10, [1, 2, 3]], [2, [2]]],
    unitTemplates: [
      [1, { productionCost: 7000 }],
      [2, { productionCost: 1000 }],
      [3, { productionCost: 10000, produceUnitTypeId: 1 }],
    ],
    skills: [
      [101, { persistent: { selfUnitPermanentAttributes: { conditions: { unitCategoryId: 10 }, cost: { offset: -1000 } } } }],
      [102, { persistent: { selfUnitPermanentAttributes: { conditions: { unitCategoryId: 10 }, cost: { multiplierPct: 80 } } } }],
      [103, { persistent: { selfUnitPermanentAttributes: { conditions: { unitCategoryId: 2 }, cost: { offset: -500 } } } }],
      [104, { persistent: { selfUnitPermanentAttributes: { conditions: { unitCategoryId: 1 }, cost: { offset: 500, multiplierPct: 50 } } } }],
    ],
  })

  // Case 1: cfgCost = 7000, offset = -1000, multiplierPct = 80 -> max(0, 7000 - 1000) * 0.8 = 4800 (not 7000*0.8 - 1000 = 4600)
  {
    const { player, war } = makePlayer(proto, internal, gameConfig, [101, 102])
    assert.equal(player.getUnitCostOffset(1), -1000)
    assert.ok(Math.abs(player.getUnitCostModifier(1) - 0.8) < 1e-9)

    const unit = new internal.Units_Unit.Unit(false)
    unit.init(proto.SerialUnit.fromJson({ unitType: 1, unitId: 1, playerIndex: 1, gridIndex: { x: 0, y: 0 }, currentHp: 100 }), gameConfig)
    unit.startRunning(war)
    assert.equal(unit.getProductionFinalCost(), 4800)
    assert.equal(unit.getProductionFinalCost(0.5), 2400)

    const carrier = new internal.Units_Unit.Unit(false)
    carrier.init(proto.SerialUnit.fromJson({ unitType: 3, unitId: 2, playerIndex: 1, gridIndex: { x: 0, y: 1 }, currentHp: 100 }), gameConfig)
    carrier.startRunning(war)
    assert.equal(carrier.getProduceUnitCost(), 4800)
  }

  // Case 2: cfgCost = 1000, offset = -1000 + -500 = -1500 -> clamped to 0, * 0.8 = 0
  {
    const { player, war } = makePlayer(proto, internal, gameConfig, [101, 102, 103])
    assert.equal(player.getUnitCostOffset(2), -1500)
    const unit = new internal.Units_Unit.Unit(false)
    unit.init(proto.SerialUnit.fromJson({ unitType: 2, unitId: 1, playerIndex: 1, gridIndex: { x: 0, y: 0 }, currentHp: 100 }), gameConfig)
    unit.startRunning(war)
    assert.equal(unit.getProductionFinalCost(), 0)
  }

  // Case 3: cfgCost = 1000, positive offset = +500, multiplierPct = 50 -> (1000 + 500) * 0.5 = 750
  {
    const { player, war } = makePlayer(proto, internal, gameConfig, [104])
    assert.equal(player.getUnitCostOffset(2), 500)
    assert.ok(Math.abs(player.getUnitCostModifier(2) - 0.5) < 1e-9)
    const unit = new internal.Units_Unit.Unit(false)
    unit.init(proto.SerialUnit.fromJson({ unitType: 2, unitId: 1, playerIndex: 1, gridIndex: { x: 0, y: 0 }, currentHp: 100 }), gameConfig)
    unit.startRunning(war)
    assert.equal(unit.getProductionFinalCost(), 750)
  }
})

test('PlayerProduceUnit reviser and executors apply offset before multiplierPct, tile production multiplier, and HP ratio', async () => {
  const proto = await runtime
  const { internal, UnitProductionPermissions, WoPlayerProduceUnit } = proto
  const gameConfig = makeGameConfig(proto, {
    unitCategories: [[1, [1]]],
    unitTemplates: [[1, { productionCost: 7000 }]],
    skills: [
      [101, { persistent: { selfUnitPermanentAttributes: { conditions: { unitCategoryId: 1 }, cost: { offset: -1000 } } } }],
      [102, { persistent: { selfUnitPermanentAttributes: { conditions: { unitCategoryId: 1 }, cost: { multiplierPct: 80 } } } }],
    ],
  })

  // cfgCost = 7000, offset = -1000 -> base = 6000
  // selfUnitPermanentAttributes.cost multiplierPct = 80%, tile skill costMultiplierPct = 50%, unitHp = 50 (norm = 5 / 10)
  // Expected finalCost = floor(6000 * 50 * 5 * 0.8 / 100 / 10) = 1200
  const prodSkillCfg = UnitProductionPermissions.fromJson({
    unitCategoryId: 1,
    hpLowerLimit: 10,
    hpUpperLimit: 100,
    costMultiplierPct: 50,
    unitActionStateId: internal.Units_Constants.ActionStateId.Acted,
  })

  function buildScenario(initialFund) {
    const { player } = makePlayer(proto, internal, gameConfig, [101, 102], initialFund)
    const units = []
    let nextUnitId = 1
    const tile = {
      getPlayerIndex: () => 1,
      getTileTypeId: () => 1,
      getUnfixedBuffList: () => [],
      getEffectiveSelfUnitProductionSkillCfg: () => prodSkillCfg,
      getRegularProducibleUnitTypeArray: () => [1],
    }
    const war = {
      getTurnPhaseCode: () => internal.Turns_Constants.PhaseCode.Main,
      getGcData: () => gameConfig,
      getPlayer: () => player,
      getPlayerInTurn: () => player,
      getWeatherManager: () => ({ getCurrentWeatherType: () => 1 }),
      getTileMap: () => ({
        getTile: () => tile,
        generateAllTileAppearanceInfos: () => [],
      }),
      getUnitMap: () => ({
        getMapSize: () => ({ getWidth: () => 10, getHeight: () => 10 }),
        getUnitOnMap: () => null,
        getAllUnits: () => units,
        countAllUnitsForPlayer: () => units.length,
        getNextUnitId: () => nextUnitId,
        setNextUnitId: id => { nextUnitId = id },
        setUnitOnMap: u => units.push(u),
      }),
      getWarEventManager: () => ({
        checkOpaCanProduceUnit: () => null,
        getOpaCoZoneRadiusModifier: () => 0,
      }),
      getCommonSettingManager: () => ({
        getPlayerRule: () => ({ getBannedUnitTypeArray: () => [] }),
        getInstanceWarRule: () => ({ getWarRuleCommonData: () => ({ getPlayerRuleList: () => [] }) }),
      }),
      getTurnManager: () => ({ getTurnIndex: () => 1 }),
      getVisibleThingsForEachTeam: () => [],
      getWarStatisticsManager: () => ({ addUnitStatistics() {} }),
      updateTilesAndUnitsOnVisibilityChanged() {},
    }
    player._war = war
    return { player, war, units }
  }

  const rawOp = WoPlayerProduceUnit.fromJson({
    gridIndex: { x: 2, y: 3 },
    unitType: 1,
    unitHp: 50,
  })

  // Reviser rejects fund 1199, accepts fund 1200
  {
    const { war } = buildScenario(1199)
    const res = internal.WarOperations_Revisers_Utils_PlayerProduceUnit.revise(war, rawOp, 10)
    assert.equal(res.errorCode, internal.Utils_ClientErrorCode.ClientErrorCode.WarOperationReviser_RevisePlayerProduceUnit_15)
  }
  {
    const { war } = buildScenario(1200)
    const res = internal.WarOperations_Revisers_Utils_PlayerProduceUnit.revise(war, rawOp, 10)
    assert.equal(res.errorCode, internal.Utils_ClientErrorCode.ClientErrorCode.NoError)
    assert.ok(res.operation != null)
  }

  // Executor executeAsInnerWar deducts 1200
  {
    const { player, war, units } = buildScenario(2000)
    internal.WarOperations_Executors_Utils_PlayerProduceUnit.executeAsInnerWar(war, rawOp)
    assert.equal(player.getFund(), 800)
    assert.equal(units.length, 1)
  }

  // Executor executeAsOuterWar / executeAsUnifiedWar deducts 1200
  {
    const { player, war, units } = buildScenario(2000)
    await internal.WarOperations_Executors_Utils_PlayerProduceUnit.executeAsUnifiedWar(war, rawOp, true)
    assert.equal(player.getFund(), 800)
    assert.equal(units.length, 1)
  }
})
