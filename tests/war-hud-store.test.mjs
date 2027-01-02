import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

function toPlain(value) {
  return JSON.parse(JSON.stringify(value))
}

function loadTsModule(relPath, deps) {
  const source = readFileSync(new URL(`../src/${relPath}`, import.meta.url), 'utf8')
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS },
  }).outputText
  const ctx = {
    exports: {},
    Math,
    Set,
    Map,
    Object,
    Array,
    Number,
    require(specifier) {
      if (/\/proto\//.test(specifier)) {
        return { MapRawData: {}, SerialWar: {}, SpmWarSaveSlotExtraData: class {}, WoContainer: { fromJson: () => ({}) } }
      }
      assert.match(specifier, /\/internal(?:\.ts)?$/)
      return deps
    },
  }
  vm.runInNewContext(compiled, ctx)
  return ctx.exports
}

function createGridIndex(x, y) {
  return {
    getX: () => x,
    getY: () => y,
    checkIsEqual: other => other != null && other.getX() === x && other.getY() === y,
    checkIsInsideMap: size => x >= 0 && y >= 0 && x < size.w && y < size.h,
  }
}

function createEnvironment() {
  class BaseWar {
    constructor() {
      this._damagePreviewSettings = { isEnabled: false, settings: [] }
    }
  }
  class SpwWar extends BaseWar {}
  class SingleRankedWar extends SpwWar {}
  class CampaignWar extends SpwWar {}
  class RogueLikeWar extends SpwWar {}
  class MpwWar extends BaseWar {}
  class RwWarBase extends BaseWar {}
  class RwWar extends RwWarBase {}
  class HrwWar extends RwWarBase {}

  const StateId = {
    Idle: 0,
    ExecutingAction: 1,
    ChoosingUnitAction: 2,
    ChoosingUnitMovePath: 3,
    ChoosingUnitAttackTarget: 4,
    ChoosingTileProductionTarget: 5,
    PreviewingUnitAttackableArea: 6,
    PreviewingUnitMovableArea: 7,
  }

  let selfUserId = 100
  let replayPauseTime = 500
  let damagePreviewCalcResult = null
  let mainObjectives = []
  let subObjectives = []

  const rawInternal = {
    ActionPlanners_Constants: { StateId },
    Cos_Constants: { EnergyTypeId: { Dor: 1, Trilogy: 2 } },
    CoSkills_Constants: { SkillTypeId: { Passive: 1, Power: 2, SuperPower: 3 } },
    Players_Constants: { AliveStateId: { Alive: 0, Dying: 1, Dead: 2 }, PlayerIndex: { Neutral: 0, First: 1 } },
    Teams_Constants: { TeamIndex: { Neutral: 0 } },
    Turns_Constants: { PhaseCode: { WaitBeginTurn: 0, Main: 1 } },
    Units_Constants: { ActionStateId: { Idle: 0, Acted: 1 }, DisplayLayerId: { Sea: 1, Ground: 2, Air: 3 } },
    ForceSkins_Utils: { getFinalSkinId: (_war, playerIndex) => playerIndex + 10 },
    LocalData_Storage: { getReplayPauseTime: () => replayPauseTime },
    Users_Model: { getSelfUserId: () => selfUserId },
    SingleRankedWars_War: { War: SingleRankedWar },
    Campaigns_Wars_War: { War: CampaignWar },
    RogueLike_War: { War: RogueLikeWar },
    BaseWar_Model_BwHudHelpers: {
      getVisibleUnitsOnGrid: (war, grid) => war._unitsByGrid.get(`${grid.getX()},${grid.getY()}`) ?? [],
      calculateUnitCombatBonuses: unit => ({ totalAttackBonus: unit._atkBonus ?? 0, totalDefenseBonus: unit._defBonus ?? 0 }),
      calculateDamagePreview: () => damagePreviewCalcResult,
      getVisibleTaskObjectives: (_war, isMain) => (isMain ? mainObjectives : subObjectives),
      extractPersistentTextLines: war => Object.freeze([...(war?._persistentTextLines ?? [])]),
    },
    Helpers_Collection: {
      deleteElementFromList: (arr, val) => {
        const idx = arr.indexOf(val)
        if (idx >= 0) arr.splice(idx, 1)
      },
    },
    Helpers_Misc: {
      getExisted: v => v,
    },
  }

  rawInternal.AuxiliaryTypes_ExternalStore = loadTsModule('auxiliaryTypes/ExternalStore.ts', rawInternal)
  rawInternal.Notifications_Dispatcher = loadTsModule('notifications/Dispatcher.ts', rawInternal)
  rawInternal.AppSessions_ActiveWarStore = loadTsModule('appSessions/ActiveWarStore.ts', rawInternal)
  rawInternal.AppSessions_WarHudStore = loadTsModule('appSessions/WarHudStore.ts', rawInternal)

  const makeMockWar = (WarClass, opts = {}) => {
    const state = {
      turnIndex: opts.turnIndex ?? 1,
      phaseCode: opts.phaseCode ?? 1,
      playerIndexInTurn: opts.playerIndexInTurn ?? 1,
      userId: opts.userId === undefined ? 100 : opts.userId,
      teamIndex: opts.teamIndex ?? 1,
      coId: opts.coId ?? 1,
      fund: opts.fund ?? 5000,
      income: opts.income ?? 2000,
      hasFog: opts.hasFog ?? false,
      watcherTeams: opts.watcherTeams ?? new Set([1]),
      coEnergy: opts.coEnergy ?? 100,
      coMaxEnergy: opts.coMaxEnergy ?? 300,
      coPowerEnergy: opts.coPowerEnergy ?? 100,
      coSuperPowerEnergy: opts.coSuperPowerEnergy ?? 200,
      coZoneList: opts.coZoneList ?? [150, 250],
      coUsingSkillType: opts.coUsingSkillType ?? 1,
      weatherTypeId: opts.weatherTypeId ?? 1,
      bootRestTime: opts.bootRestTime ?? 120,
      visionTeamIndex: opts.visionTeamIndex ?? null,
      canTickVision: opts.canTickVision ?? false,
      isAiPaused: opts.isAiPaused ?? false,
      score: opts.score ?? 50000,
      executedOperationsCount: opts.executedOperationsCount ?? 0,
      nextOpId: opts.nextOpId ?? 0,
      totalOps: opts.totalOps ?? 10,
      isAutoReplay: opts.isAutoReplay ?? false,
      isShowAllUnits: opts.isShowAllUnits ?? true,
      isAtBeginning: opts.isAtBeginning ?? true,
      isAtEnd: opts.isAtEnd ?? false,
      isRunning: opts.isRunning ?? true,
      isExecutingAction: opts.isExecutingAction ?? false,
      plannerStateId: opts.plannerStateId ?? StateId.Idle,
      isRequesting: opts.isRequesting ?? false,
      isIgnoreAlly: false,
      isIgnoreEnemyAttack: false,
      isIgnoreEnemyMove: false,
      prodGrid: opts.prodGrid ?? null,
      unitActionsData: opts.unitActionsData ?? { war: null, destination: createGridIndex(0, 0), actionList: [] },
      cursorGrid: opts.cursorGrid ?? createGridIndex(1, 1),
      canRetract: opts.canRetract ?? false,
      nextRetractId: opts.nextRetractId ?? 0,
      retractStates: opts.retractStates ?? new Map(),
      activeTalentDraw: opts.activeTalentDraw ?? null,
      pendingTickets: opts.pendingTickets ?? [],
      damagePreviewSettings: opts.damagePreviewSettings ?? { isEnabled: false, settings: [] },
      idleUnitGrid: opts.idleUnitGrid ?? null,
      idleBuildingGrid: opts.idleBuildingGrid ?? null,
      allUnitsOnMap: opts.allUnitsOnMap ?? [],
      playerIndexLoggedIn: opts.playerIndexLoggedIn ?? 1,
      allPlayers: opts.allPlayers ?? [{ getTeamIndex: () => 1 }, { getTeamIndex: () => 2 }],
    }

    const cursor = {
      getGridIndex: () => state.cursorGrid,
    }
    const player = {
      getUserId: () => state.userId,
      getTeamIndex: () => state.teamIndex,
      getCoId: () => state.coId,
      getAliveState: () => 0,
      getFund: () => state.fund,
      getCoCurrentEnergy: () => state.coEnergy,
      getCoMaxEnergy: () => state.coMaxEnergy,
      getCoPowerEnergy: () => state.coPowerEnergy,
      getCoSuperPowerEnergy: () => state.coSuperPowerEnergy,
      getCoZoneExpansionEnergyList: () => state.coZoneList,
      getCoUsingSkillType: () => state.coUsingSkillType,
      getCoEnergyType: () => 2,
      getCoSkills: () => [1],
      checkCanUseCoSkill: type => (type === 2 ? state.coEnergy >= state.coPowerEnergy : state.coEnergy >= state.coSuperPowerEnergy),
      checkIsNeutral: () => false,
      getActiveTalentDraw: () => state.activeTalentDraw,
      getPendingTalentDrawTicketArray: () => state.pendingTickets,
    }
    const actionPlanner = {
      getStateId: () => state.plannerStateId,
      checkIsStateRequesting: () => state.isRequesting,
      getIsIgnoreAllyForPreviewingAttackableArea: () => state.isIgnoreAlly,
      getIsIgnoreEnemyForPreviewingAttackableArea: () => state.isIgnoreEnemyAttack,
      getIsIgnoreEnemyForPreviewingMovableArea: () => state.isIgnoreEnemyMove,
      getTileProductionGridIndex: () => state.prodGrid,
      getDataForUnitActionsPanel: () => state.unitActionsData,
    }
    const retractManager = {
      getCanRetract: () => state.canRetract,
      getNextRetractId: () => state.nextRetractId,
      getRetractState: id => state.retractStates.get(id) ?? null,
    }
    const war = Object.assign(new WarClass(), {
      _state: state,
      _unitsByGrid: new Map(),
      _persistentTextLines: opts.persistentTextLines ?? [],
      getIsRunning: () => state.isRunning,
      getIsExecutingAction: () => state.isExecutingAction,
      getTurnManager: () => ({
        getTurnIndex: () => state.turnIndex,
        getPhaseCode: () => state.phaseCode,
        getPlayerIndexInTurn: () => state.playerIndexInTurn,
      }),
      getPlayerIndexInTurn: () => state.playerIndexInTurn,
      getPlayerInTurn: () => player,
      getPlayerManager: () => ({
        getWatcherTeamIndexesForSelf: () => state.watcherTeams,
        getAllPlayers: () => state.allPlayers,
      }),
      getFogMap: () => ({ checkHasFogCurrently: () => state.hasFog }),
      getTileMap: () => ({
        getMapSize: () => ({ w: 10, h: 10 }),
        getTotalIncomeForPlayer: () => state.income,
        getTile: () => ({
          getTileTypeId: () => 1,
          getCustomName: () => null,
          getDefenseAmount: () => 30,
          getCurrentHp: () => 0,
          getMaxHp: () => null,
          getCurrentCapturePoint: () => 15,
          getMaxCapturePoint: () => 20,
          getCurrentBuildPoint: () => 0,
          getMaxBuildPoint: () => null,
          getLocationIdList: () => [2, 5],
        }),
      }),
      getUnitMap: () => ({
        getAllUnitsOnMap: () => state.allUnitsOnMap,
        getUnitOnMap: g => war._unitsByGrid.get(`${g.getX()},${g.getY()}`)?.[0] ?? null,
      }),
      getWeatherManager: () => ({ getCurrentWeatherType: () => state.weatherTypeId }),
      getCursor: () => cursor,
      getActionPlanner: () => actionPlanner,
      getDamagePreviewSettings: () => state.damagePreviewSettings,
      getIdleUnitGridIndex: () => state.idleUnitGrid,
      getIdleBuildingGridIndex: () => state.idleBuildingGrid,
      getBootRestTime: () => state.bootRestTime,
      getVisionTeamIndex: () => state.visionTeamIndex,
      checkCanTickVisionTeamIndex: () => state.canTickVision,
      getPlayerIndexLoggedIn: () => state.playerIndexLoggedIn,
      checkIsHumanInTurn: () => state.userId != null,
      getIsAiPaused: () => state.isAiPaused,
      getRetractManager: () => retractManager,
      calculateTotalScore: () => state.score,
      getExecutedOperationManager: () => ({
        getExecutedOperationsCount: () => state.executedOperationsCount,
      }),
      getNextOperationId: () => state.nextOpId,
      getTotalOperationsCount: () => state.totalOps,
      getIsAutoReplay: () => state.isAutoReplay,
      getIsShowAllUnits: () => state.isShowAllUnits,
      checkIsInBeginning: () => state.isAtBeginning,
      checkIsInEnd: () => state.isAtEnd,
    })
    return war
  }

  return {
    rawInternal,
    StateId,
    store: rawInternal.AppSessions_WarHudStore,
    activeWarStore: rawInternal.AppSessions_ActiveWarStore,
    dispatcher: rawInternal.Notifications_Dispatcher,
    classes: { BaseWar, SpwWar, SingleRankedWar, CampaignWar, RogueLikeWar, MpwWar, RwWarBase, RwWar, HrwWar },
    makeMockWar,
    setReplayPauseTime: v => { replayPauseTime = v },
    setDamagePreviewCalcResult: v => { damagePreviewCalcResult = v },
    setMainObjectives: v => { mainObjectives = v },
    setSubObjectives: v => { subObjectives = v },
  }
}

test('WarHudStore lifecycle, idempotent install, pre-existing active war pickup, and MapEditorWar ignore', () => {
  const env = createEnvironment()
  const spw = env.makeMockWar(env.classes.SpwWar)
  env.activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war: spw })

  assert.equal(env.store.isInstalled(), false)
  const uninstall1 = env.store.install()
  const uninstall2 = env.store.install()
  assert.equal(uninstall1, uninstall2)
  assert.equal(env.store.isInstalled(), true)

  const snap = env.store.getSnapshot()
  assert.equal(snap.activeWarKind, 'SinglePlayerWar')
  assert.ok(snap.header != null)
  assert.equal(Object.isFrozen(snap), true)
  assert.equal(Object.isFrozen(snap.header), true)

  env.activeWarStore.setActiveWar({ kind: 'MapEditorWar', war: {} })
  const emptySnap = env.store.getSnapshot()
  assert.equal(emptySnap.activeWarKind, null)
  assert.equal(emptySnap.header, null)
  assert.equal(emptySnap.sideActions, null)
  assert.equal(emptySnap.cursorBrief, null)
  assert.equal(emptySnap.actionPlanner, null)

  // Direct switch SPW -> MPW updates activeWarKind and slices
  env.activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war: spw })
  assert.equal(env.store.getSnapshot().activeWarKind, 'SinglePlayerWar')
  const mpw = env.makeMockWar(env.classes.MpwWar, { bootRestTime: 77 })
  env.activeWarStore.setActiveWar({ kind: 'MultiPlayerWar', war: mpw })
  const mpwSnap = env.store.getSnapshot()
  assert.equal(mpwSnap.activeWarKind, 'MultiPlayerWar')
  assert.equal(mpwSnap.header.bootRestTime, 77)

  // clearActiveWar resets to empty snapshot while staying installed
  env.activeWarStore.clearActiveWar()
  const clearedSnap = env.store.getSnapshot()
  assert.equal(env.store.isInstalled(), true)
  assert.equal(clearedSnap.activeWarKind, null)
  assert.equal(clearedSnap.header, null)
  assert.equal(clearedSnap.sideActions, null)
  assert.equal(clearedSnap.cursorBrief, null)
  assert.equal(clearedSnap.actionPlanner, null)
  assert.deepEqual(toPlain(clearedSnap.overlays), {
    unitActions: null,
    damagePreview: null,
    produceUnit: null,
  })

  env.store.resetForTest()
  assert.equal(env.store.isInstalled(), false)
  assert.equal(env.store.getSnapshot().activeWarKind, null)
})

test('WarHudStore enforces structural sharing for TimeTick, fund change, cursor move, and planner filter changes', () => {
  const env = createEnvironment()
  env.store.install()

  // Non-MPW TimeTick -> zero notification
  const spw = env.makeMockWar(env.classes.SpwWar)
  env.activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war: spw })
  let notifyCount = 0
  env.store.subscribe(() => { ++notifyCount })
  env.dispatcher.dispatch('TimeTick')
  assert.equal(notifyCount, 0)

  // MPW TimeTick with unchanged bootRestTime -> zero notification
  const mpw = env.makeMockWar(env.classes.MpwWar, { bootRestTime: 100 })
  env.activeWarStore.setActiveWar({ kind: 'MultiPlayerWar', war: mpw })
  const beforeTick = env.store.getSnapshot()
  notifyCount = 0
  env.dispatcher.dispatch('TimeTick')
  assert.equal(notifyCount, 0)
  assert.equal(env.store.getSnapshot(), beforeTick)

  // MPW TimeTick with changed bootRestTime -> ONLY header slice changes
  mpw._state.bootRestTime = 99
  env.dispatcher.dispatch('TimeTick')
  const afterTick = env.store.getSnapshot()
  assert.equal(notifyCount, 1)
  assert.notEqual(afterTick.header, beforeTick.header)
  assert.equal(afterTick.header.bootRestTime, 99)
  assert.equal(afterTick.sideActions, beforeTick.sideActions)
  assert.equal(afterTick.cursorBrief, beforeTick.cursorBrief)
  assert.equal(afterTick.actionPlanner, beforeTick.actionPlanner)
  assert.equal(afterTick.overlays, beforeTick.overlays)

  // Fund change -> ONLY header changes
  mpw._state.fund = 8888
  env.dispatcher.dispatch('BwPlayerFundChanged', { player: mpw.getPlayerInTurn() })
  const afterFund = env.store.getSnapshot()
  assert.notEqual(afterFund.header, afterTick.header)
  assert.equal(afterFund.header.fund, 8888)
  assert.equal(afterFund.sideActions, afterTick.sideActions)
  assert.equal(afterFund.cursorBrief, afterTick.cursorBrief)
  assert.equal(afterFund.actionPlanner, afterTick.actionPlanner)
  assert.equal(afterFund.overlays, afterTick.overlays)

  // Cursor move -> ONLY cursorBrief & actionPlanner change
  mpw._state.cursorGrid = createGridIndex(4, 2)
  env.setDamagePreviewCalcResult({ attackDamage: 30, counterDamage: 5, attackerHp: 100, targetHp: 100, isTargetUnit: true })
  env.dispatcher.dispatch('BwCursorGridIndexChanged', { cursor: mpw.getCursor() })
  const afterCursor = env.store.getSnapshot()
  assert.equal(afterCursor.header, afterFund.header)
  assert.equal(afterCursor.sideActions, afterFund.sideActions)
  assert.notEqual(afterCursor.cursorBrief, afterFund.cursorBrief)
  assert.notEqual(afterCursor.actionPlanner, afterFund.actionPlanner)
  assert.equal(afterCursor.overlays, afterFund.overlays)

  // Preview filter change -> ONLY actionPlanner changes
  mpw._state.plannerStateId = env.StateId.PreviewingUnitAttackableArea
  mpw._state.isIgnoreAlly = true
  env.dispatcher.dispatch('ActionPlannerPreviewFilterChanged', { war: mpw })
  const afterFilter = env.store.getSnapshot()
  assert.equal(afterFilter.header, afterCursor.header)
  assert.equal(afterFilter.sideActions, afterCursor.sideActions)
  assert.equal(afterFilter.cursorBrief, afterCursor.cursorBrief)
  assert.notEqual(afterFilter.actionPlanner, afterCursor.actionPlanner)
  assert.equal(afterFilter.actionPlanner.isIgnoreAlly, true)
  assert.equal(afterFilter.overlays, afterCursor.overlays)

  // Damage preview settings change: foreign war ignored, active war updates ONLY actionPlanner
  const targetUnit = { getPlayerIndex: () => 2 }
  mpw._unitsByGrid.set('4,2', [targetUnit])
  const foreignWar = env.makeMockWar(env.classes.MpwWar)
  mpw._state.damagePreviewSettings = {
    isEnabled: true,
    settings: [{ playerIndex: 2, isForcedInCoZone: true, extraCommandTowerCount: 3 }],
  }
  env.dispatcher.dispatch('BwDamagePreviewSettingsChanged', { war: foreignWar })
  assert.equal(env.store.getSnapshot(), afterFilter)

  env.dispatcher.dispatch('BwDamagePreviewSettingsChanged', { war: mpw })
  const afterDamageSettings = env.store.getSnapshot()
  assert.equal(afterDamageSettings.header, afterFilter.header)
  assert.equal(afterDamageSettings.sideActions, afterFilter.sideActions)
  assert.equal(afterDamageSettings.cursorBrief, afterFilter.cursorBrief)
  assert.notEqual(afterDamageSettings.actionPlanner, afterFilter.actionPlanner)
  assert.equal(afterDamageSettings.actionPlanner.damagePreviewSettingsEnabled, true)
  assert.equal(afterDamageSettings.actionPlanner.targetForcedInCoZone, true)
  assert.equal(afterDamageSettings.actionPlanner.targetExtraCommandTowerCount, 3)
  assert.equal(afterDamageSettings.overlays, afterFilter.overlays)
})

test('WarHudStore increments overlay revisions on same-state re-entry and ignores foreign war ActionPlannerStateSet', () => {
  const env = createEnvironment()
  env.store.install()
  const spw = env.makeMockWar(env.classes.SpwWar)
  const foreignWar = env.makeMockWar(env.classes.SpwWar)
  env.activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war: spw })

  const overlayEvents = []
  env.store.subscribeSelector(snap => snap.overlays, next => overlayEvents.push(next))

  // Foreign war ignored
  env.dispatcher.dispatch('ActionPlannerStateSet', {
    war: foreignWar,
    prevStateId: env.StateId.Idle,
    stateId: env.StateId.ChoosingUnitAction,
  })
  assert.equal(overlayEvents.length, 0)

  // ChoosingTileProductionTarget gridA -> gridB (same-state re-entry)
  const gridA = createGridIndex(1, 1)
  const gridB = createGridIndex(2, 2)
  spw._state.plannerStateId = env.StateId.ChoosingTileProductionTarget
  spw._state.prodGrid = gridA
  const snapBefore = env.store.getSnapshot()
  env.dispatcher.dispatch('ActionPlannerStateSet', {
    war: spw,
    prevStateId: env.StateId.Idle,
    stateId: env.StateId.ChoosingTileProductionTarget,
  })
  const firstProd = env.store.getSnapshot().overlays.produceUnit
  assert.equal(firstProd.openData.gridIndex, gridA)
  assert.equal(firstProd.revision, 1)
  assert.equal(env.store.getSnapshot().header, snapBefore.header)
  assert.equal(env.store.getSnapshot().cursorBrief, snapBefore.cursorBrief)

  spw._state.prodGrid = gridB
  env.dispatcher.dispatch('ActionPlannerStateSet', {
    war: spw,
    prevStateId: env.StateId.ChoosingTileProductionTarget,
    stateId: env.StateId.ChoosingTileProductionTarget,
  })
  const secondProd = env.store.getSnapshot().overlays.produceUnit
  assert.equal(secondProd.openData.gridIndex, gridB)
  assert.equal(secondProd.revision, 2)
  assert.notEqual(secondProd, firstProd)

  // ChoosingUnitAction re-entry
  spw._state.plannerStateId = env.StateId.ChoosingUnitAction
  spw._state.unitActionsData = { war: spw, destination: gridA, actionList: [] }
  env.dispatcher.dispatch('ActionPlannerStateSet', {
    war: spw,
    prevStateId: env.StateId.ChoosingTileProductionTarget,
    stateId: env.StateId.ChoosingUnitAction,
  })
  const act1 = env.store.getSnapshot().overlays.unitActions
  assert.equal(env.store.getSnapshot().overlays.produceUnit, null)
  assert.equal(act1.revision, 1)

  env.dispatcher.dispatch('ActionPlannerStateSet', {
    war: spw,
    prevStateId: env.StateId.ChoosingUnitAction,
    stateId: env.StateId.ChoosingUnitAction,
  })
  const act2 = env.store.getSnapshot().overlays.unitActions
  assert.equal(act2.revision, 2)
  assert.notEqual(act2, act1)

  // Damage preview opens on ChoosingUnitMovePath and ChoosingUnitAttackTarget
  spw._state.plannerStateId = env.StateId.ChoosingUnitMovePath
  env.dispatcher.dispatch('ActionPlannerStateSet', {
    war: spw,
    prevStateId: env.StateId.ChoosingUnitAction,
    stateId: env.StateId.ChoosingUnitMovePath,
  })
  assert.equal(env.store.getSnapshot().overlays.unitActions, null)
  assert.equal(env.store.getSnapshot().overlays.damagePreview.revision, 1)
})

test('WarHudStore derives SPW score/retract/talent/idle counts/objectives and ReplayWar progress', () => {
  const env = createEnvironment()
  env.store.install()
  env.setMainObjectives([{ objectiveId: 1, isMain: true, currentProgress: 1, maxProgress: 2, isCompleted: false }])
  env.setSubObjectives([{ objectiveId: 2, isMain: false, currentProgress: 2, maxProgress: 2, isCompleted: true }])

  const ranked = env.makeMockWar(env.classes.SingleRankedWar, {
    score: 98000,
    executedOperationsCount: 7,
    canRetract: true,
    nextRetractId: 2,
    retractStates: new Map([[0, new Uint8Array()], [2, new Uint8Array()]]),
    activeTalentDraw: { id: 1 },
    idleUnitGrid: createGridIndex(0, 0),
    allUnitsOnMap: [
      { getActionState: () => 0, getPlayerIndex: () => 1, getTemplateCfg: () => ({ getLayer: () => 2 }) },
      { getActionState: () => 0, getPlayerIndex: () => 1, getTemplateCfg: () => ({ getLayer: () => 3 }) },
      { getActionState: () => 0, getPlayerIndex: () => 1, getTemplateCfg: () => ({ getLayer: () => 1 }) },
      { getActionState: () => 1, getPlayerIndex: () => 1, getTemplateCfg: () => ({ getLayer: () => 2 }) },
    ],
  })
  env.activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war: ranked })
  const spwSnap = env.store.getSnapshot()
  assert.equal(spwSnap.header.singlePlayerScore, 98000)
  assert.equal(spwSnap.header.executedOperationsCount, 7)
  assert.equal(spwSnap.sideActions.showRetractButtons, true)
  assert.equal(spwSnap.sideActions.canUndo, true)
  assert.equal(spwSnap.sideActions.canRedo, true)
  assert.equal(spwSnap.sideActions.showTalentDraw, true)
  assert.equal(spwSnap.sideActions.hasPendingTalentDraw, true)
  assert.equal(spwSnap.sideActions.hasIdleUnit, true)
  assert.deepEqual(toPlain(spwSnap.sideActions.idleUnitCounts), { ground: 1, air: 1, naval: 1 })
  assert.equal(spwSnap.sideActions.mainTaskObjectives.length, 1)
  assert.equal(spwSnap.sideActions.subTaskObjectives.length, 1)

  // SPW executedOperationsCount updates on WarOperationNormalExecuted & SpwRetractStateLoaded, and preserves ref when unchanged
  const headerBeforeSameOp = env.store.getSnapshot().header
  env.dispatcher.dispatch('WarOperationNormalExecuted')
  assert.equal(env.store.getSnapshot().header, headerBeforeSameOp)
  ranked._state.executedOperationsCount = 8
  env.dispatcher.dispatch('WarOperationNormalExecuted')
  assert.equal(env.store.getSnapshot().header.executedOperationsCount, 8)
  ranked._state.executedOperationsCount = 6
  env.dispatcher.dispatch('SpwRetractStateLoaded')
  assert.equal(env.store.getSnapshot().header.executedOperationsCount, 6)

  // SPW AI paused notification
  ranked._state.isAiPaused = true
  env.dispatcher.dispatch('SpwAiPausedChanged', { war: ranked, isPaused: true })
  assert.equal(env.store.getSnapshot().header.isAiPaused, true)

  // ReplayWar progress & visibility toggles
  env.setReplayPauseTime(250)
  const rw = env.makeMockWar(env.classes.RwWar, {
    hasFog: true,
    watcherTeams: new Set(),
    executedOperationsCount: 99,
    nextOpId: 3,
    totalOps: 12,
    isAutoReplay: true,
    isShowAllUnits: false,
    isAtBeginning: false,
    isAtEnd: false,
  })
  env.activeWarStore.setActiveWar({ kind: 'ReplayWar', war: rw })
  const rwSnap = env.store.getSnapshot()
  assert.equal(rwSnap.header.isFundHiddenByFog, false)
  assert.equal(rwSnap.header.executedOperationsCount, 3)
  assert.deepEqual(toPlain(rwSnap.header.replayProgress), {
    nextOperationId: 3,
    totalOperationsCount: 12,
    isAutoReplay: true,
    pauseTimeMs: 250,
    isShowAllUnits: false,
    isAtBeginning: false,
    isAtEnd: false,
  })

  rw._state.nextOpId = 4
  env.dispatcher.dispatch('RwNextOperationIdChanged')
  assert.equal(env.store.getSnapshot().header.executedOperationsCount, 4)

  rw._state.nextOpId = 5
  env.dispatcher.dispatch('ReplayTick')
  assert.equal(env.store.getSnapshot().header.executedOperationsCount, 5)

  rw._state.isShowAllUnits = true
  env.dispatcher.dispatch('RwShowAllUnitsChanged', { war: rw, isShowAllUnits: true })
  assert.equal(env.store.getSnapshot().header.replayProgress.isShowAllUnits, true)

  rw._state.visionTeamIndex = 2
  env.dispatcher.dispatch('BwVisionTeamIndexChanged', { war: rw, visionTeamIndex: 2 })
  assert.equal(env.store.getSnapshot().header.visionTeamIndex, 2)

  // HalfwayReplayWar progress, fogged fund, vision toggle & structural sharing
  const hrw = env.makeMockWar(env.classes.HrwWar, {
    hasFog: true,
    watcherTeams: new Set([2]),
    teamIndex: 1,
    nextOpId: 5,
    totalOps: 20,
    isAutoReplay: false,
    isAtBeginning: false,
    isAtEnd: false,
  })
  const foreignHrw = env.makeMockWar(env.classes.HrwWar)
  env.activeWarStore.setActiveWar({ kind: 'HalfwayReplayWar', war: hrw })
  const hrwSnap = env.store.getSnapshot()
  assert.equal(hrwSnap.header.isFundHiddenByFog, true)
  assert.equal(hrwSnap.header.fund, null)
  assert.equal(hrwSnap.header.income, null)
  assert.equal(hrwSnap.header.canTickVisionTeamIndex, true)
  assert.deepEqual(toPlain(hrwSnap.header.replayProgress), {
    nextOperationId: 5,
    totalOperationsCount: 20,
    isAutoReplay: false,
    pauseTimeMs: 250,
    isShowAllUnits: false,
    isAtBeginning: false,
    isAtEnd: false,
  })

  hrw._state.visionTeamIndex = 2
  env.dispatcher.dispatch('BwVisionTeamIndexChanged', { war: foreignHrw, visionTeamIndex: 2 })
  assert.equal(env.store.getSnapshot(), hrwSnap)

  env.dispatcher.dispatch('BwVisionTeamIndexChanged', { war: hrw, visionTeamIndex: 2 })
  const afterHrwVision = env.store.getSnapshot()
  assert.notEqual(afterHrwVision.header, hrwSnap.header)
  assert.equal(afterHrwVision.header.visionTeamIndex, 2)
  assert.equal(afterHrwVision.sideActions, hrwSnap.sideActions)
  assert.equal(afterHrwVision.actionPlanner, hrwSnap.actionPlanner)
  assert.equal(afterHrwVision.overlays, hrwSnap.overlays)

  // cursorBrief.units and sideActions COP/SCOP/nextTile/endTurn/cancel assertions
  const spwFull = env.makeMockWar(env.classes.SpwWar, {
    coEnergy: 250,
    coPowerEnergy: 100,
    coSuperPowerEnergy: 200,
    idleBuildingGrid: createGridIndex(3, 3),
    plannerStateId: env.StateId.Idle,
    cursorGrid: createGridIndex(2, 1),
  })
  spwFull._unitsByGrid.set('2,1', [{
    getUnitId: () => 42,
    getUnitTypeId: () => 7,
    getPlayerIndex: () => 1,
    getCustomName: () => 'Vanguard',
    getCurrentHp: () => 85,
    getCurrentFuel: () => 40,
    getMaxBuildMaterial: () => null,
    getMaxProduceMaterial: () => null,
    getFlareMaxAmmo: () => null,
    getPrimaryWeaponMaxAmmo: () => 6,
    getPrimaryWeaponCurrentAmmo: () => 4,
    _atkBonus: 25,
    _defBonus: 15,
  }])
  env.activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war: spwFull })
  const fullSnap = env.store.getSnapshot()
  assert.deepEqual(toPlain(fullSnap.cursorBrief.units), [{
    unitId: 42,
    unitTypeId: 7,
    playerIndex: 1,
    customName: 'Vanguard',
    hp: 85,
    fuel: 40,
    secondaryKind: 'primaryAmmo',
    secondaryValue: 4,
    totalAttackBonus: 25,
    totalDefenseBonus: 15,
  }])
  assert.equal(fullSnap.sideActions.showCop, true)
  assert.equal(fullSnap.sideActions.canUseCop, true)
  assert.equal(fullSnap.sideActions.showScop, true)
  assert.equal(fullSnap.sideActions.canUseScop, true)
  assert.equal(fullSnap.sideActions.showNextTile, true)
  assert.equal(fullSnap.sideActions.hasIdleTile, true)
  assert.equal(fullSnap.sideActions.showEndTurn, true)
  assert.equal(fullSnap.sideActions.showCancel, false)

  spwFull._state.plannerStateId = env.StateId.ChoosingUnitMovePath
  spwFull._state.isRequesting = false
  env.dispatcher.dispatch('ActionPlannerStateSet', {
    war: spwFull,
    prevStateId: env.StateId.Idle,
    stateId: env.StateId.ChoosingUnitMovePath,
  })
  assert.equal(env.store.getSnapshot().sideActions.showCancel, true)
})

test('Real War damage preview mutators and model setters dispatch only on actual value change', () => {
  const dispatched = []
  const deps = {
    AuxiliaryTypes_ChangedThingsForWarOperation: {},
    AuxiliaryTypes_GridIndex: {},
    AuxiliaryTypes_MapSize: {},
    AuxiliaryTypes_VisibleThings: {},
    BaseWar_Model_BwCommonSettingManager: {},
    BaseWar_Model_BwDrawVoteManager: {},
    BaseWar_Model_BwWarStatisticsManager: {},
    BaseWar_Model_War: { War: class {} },
    BootTimers_Constants: {},
    Campaigns_Wars_War: {},
    Destructions_Utils: {},
    Fields_Field: {},
    FogMaps_FogMap: {},
    HalfwayReplayWar_Model_HrwWar: {},
    Helpers_Collection: {
      deleteElementFromList: (arr, val) => {
        const i = arr.indexOf(val)
        if (i >= 0) arr.splice(i, 1)
      },
    },
    Helpers_Misc: {},
    Lang_Constants: {},
    Lang_TextType: {},
    Lang_Utils: {},
    LocalData_Storage: {},
    MapEditor_Models_MeWar: {},
    MultiPlayerWar_Model_MpwWar: {},
    NormalMap_Model_NormalMapModel: {},
    Notifications_Dispatcher: { dispatch: (type, data) => dispatched.push({ type, data }) },
    Numbers_Utils: {},
    Players_Constants: {},
    Players_Player: {},
    Players_PlayerManager: {},
    Players_Utils_Common: {},
    RandomNumbers_Manager: {},
    ReplayWar_Model_RwWar: {},
    ReplayWar_Model_RwWarBase: { RwWarBase: class { _setVisionTeamIndex(v) { this._v = v } getVisionTeamIndex() { return this._v ?? null } } },
    Retracts_RetractManager: {},
    RogueLike_War: {},
    SingleCustomWars_War: {},
    SingleFreeWars_War: {},
    SinglePlayerWars_Constants: {},
    SinglePlayerWars_War: {},
    SingleRankedWars_War: {},
    Sounds_SoundPlayer: {},
    TaskObjectives_Manager: {},
    Teams_Constants: { TeamIndex: { Neutral: 0 } },
    TestWar_Model_TwWar: {},
    Timer_TimerModel: {},
    Turns_Manager: {},
    UiBridges_AppUiBridge: {},
    UiBridges_BoardViewFactory: {},
    Units_Constants: {},
    Units_Unit: {},
    Units_Utils_Common: {},
    Users_Model: {},
    Users_Utils: {},
    Utils_ClientErrorCode: {},
    Visibilities_Constants: {},
    Visibilities_Utils: {},
    WarEvents_Manager: {},
    WarOperations_ExecutedWarOpManager: {},
    WarOperations_Executors_Executor: {},
    WarTypes_Constants: {},
    Weathers_Manager: {},
  }

  const warMod = loadTsModule('baseWar/model/War.ts', deps)
  const fakeWar = Object.assign(Object.create(warMod.War.prototype), {
    _damagePreviewSettings: { isEnabled: false, settings: [] },
  })
  fakeWar.setDamagePreviewEnabled(false)
  assert.equal(dispatched.length, 0)
  fakeWar.setDamagePreviewEnabled(true)
  assert.equal(dispatched.length, 1)
  assert.equal(dispatched[0].type, 'BwDamagePreviewSettingsChanged')

  fakeWar.toggleDamagePreviewForcedInCoZone(2)
  assert.equal(dispatched.length, 2)
  assert.equal(fakeWar.getDamagePreviewSettings().settings[0].isForcedInCoZone, true)

  fakeWar.adjustDamagePreviewExtraCommandTowerCount(2, -1)
  assert.equal(dispatched.length, 2) // clamped at 0 -> no dispatch
  fakeWar.adjustDamagePreviewExtraCommandTowerCount(2, 2)
  assert.equal(dispatched.length, 3)
  assert.equal(fakeWar.getDamagePreviewSettings().settings[0].extraCommandTowerCount, 2)

  fakeWar.resetDamagePreviewSettings()
  assert.equal(dispatched.length, 4)
  fakeWar.resetDamagePreviewSettings()
  assert.equal(dispatched.length, 4)

  // Real RwWarBase.getTotalOperationsCount()
  const rwBaseMod = loadTsModule('replayWar/model/RwWarBase.ts', deps)
  const fakeRwBase = Object.assign(Object.create(rwBaseMod.RwWarBase.prototype), {
    _srcExecutedOperationArray: [{ getOperationId: () => 0 }, { getOperationId: () => 4 }],
  })
  assert.equal(fakeRwBase.getTotalOperationsCount(), 5)
  fakeRwBase._srcExecutedOperationArray = []
  assert.equal(fakeRwBase.getTotalOperationsCount(), 0)

  // Real SinglePlayerWars_War.War.setIsAiPaused
  const spwMod = loadTsModule('singlePlayerWars/War.ts', deps)
  const fakeSpw = Object.assign(Object.create(spwMod.War.prototype), { _isAiPaused: false })
  dispatched.length = 0
  fakeSpw.setIsAiPaused(false)
  assert.equal(dispatched.length, 0)
  fakeSpw.setIsAiPaused(true)
  assert.equal(dispatched.length, 1)
  assert.equal(dispatched[0].type, 'SpwAiPausedChanged')
  assert.equal(dispatched[0].data.war, fakeSpw)
  assert.equal(dispatched[0].data.isPaused, true)

  // Real MpwWar.tickVisionTeamIndex
  const mpwMod = loadTsModule('multiPlayerWar/model/MpwWar.ts', deps)
  let mpwWatchers = new Set()
  const fakeMpw = Object.assign(Object.create(mpwMod.MpwWar.prototype), {
    _visionTeamIndex: null,
    getPlayerManager: () => ({ getWatcherTeamIndexesForSelf: () => mpwWatchers }),
  })
  dispatched.length = 0
  assert.equal(fakeMpw.tickVisionTeamIndex(), null)
  assert.equal(dispatched.length, 0)
  mpwWatchers = new Set([1, 2])
  assert.equal(fakeMpw.tickVisionTeamIndex(), 1)
  assert.equal(fakeMpw.tickVisionTeamIndex(), 2)
  assert.equal(fakeMpw.tickVisionTeamIndex(), null)
  assert.deepEqual(dispatched.map(e => [e.type, e.data.visionTeamIndex]), [
    ['BwVisionTeamIndexChanged', 1],
    ['BwVisionTeamIndexChanged', 2],
    ['BwVisionTeamIndexChanged', null],
  ])

  // Real RwWar.tickVisionTeamIndex and setIsShowAllUnits
  const rwMod = loadTsModule('replayWar/model/RwWar.ts', deps)
  const fakeRw = Object.assign(Object.create(rwMod.RwWar.prototype), {
    _v: null,
    _isShowAllUnits: true,
    getPlayerManager: () => ({ getAllPlayers: () => [{ getTeamIndex: () => 1 }, { getTeamIndex: () => 2 }] }),
  })
  dispatched.length = 0
  assert.equal(fakeRw.tickVisionTeamIndex(), 1)
  assert.equal(fakeRw.tickVisionTeamIndex(), 2)
  assert.equal(fakeRw.tickVisionTeamIndex(), null)
  assert.deepEqual(dispatched.map(e => [e.type, e.data.visionTeamIndex]), [
    ['BwVisionTeamIndexChanged', 1],
    ['BwVisionTeamIndexChanged', 2],
    ['BwVisionTeamIndexChanged', null],
  ])
  dispatched.length = 0
  fakeRw.setIsShowAllUnits(true)
  assert.equal(dispatched.length, 0)
  fakeRw.setIsShowAllUnits(false)
  assert.equal(dispatched.length, 1)
  assert.equal(dispatched[0].type, 'RwShowAllUnitsChanged')
  assert.equal(dispatched[0].data.war, fakeRw)
  assert.equal(dispatched[0].data.isShowAllUnits, false)

  // Real HrwWar.tickVisionTeamIndex
  const hrwMod = loadTsModule('halfwayReplayWar/model/HrwWar.ts', deps)
  const fakeHrw = Object.assign(Object.create(hrwMod.HrwWar.prototype), {
    _v: null,
    getPlayerManager: () => ({ getWatcherTeamIndexesForSelf: () => new Set([1, 2]) }),
  })
  dispatched.length = 0
  assert.equal(fakeHrw.tickVisionTeamIndex(), 1)
  assert.equal(fakeHrw.tickVisionTeamIndex(), 2)
  assert.equal(fakeHrw.tickVisionTeamIndex(), null)
  assert.deepEqual(dispatched.map(e => [e.type, e.data.visionTeamIndex]), [
    ['BwVisionTeamIndexChanged', 1],
    ['BwVisionTeamIndexChanged', 2],
    ['BwVisionTeamIndexChanged', null],
  ])

  // Real ActionPlanner preview filter setters
  const apDeps = new Proxy({
    ActionPlanners_Constants: {
      StateId: {
        Idle: 0,
        PreviewingUnitAttackableArea: 6,
        PreviewingUnitMovableArea: 7,
      },
    },
    Helpers_Misc: { getExisted: v => v },
    Utils_ClientErrorCode: { ClientErrorCode: {} },
    Notifications_Dispatcher: { dispatch: (type, data) => dispatched.push({ type, data }) },
  }, {
    get(target, prop) {
      return prop in target ? target[prop] : {}
    },
  })
  const apMod = loadTsModule('actionPlanners/ActionPlanner.ts', apDeps)
  const apWar = { id: 'ap-war' }
  const fakeAp = Object.assign(Object.create(apMod.ActionPlanner.prototype), {
    _war: apWar,
    _isIgnoreAllyForPreviewAttack: false,
    _isIgnoreEnemyForPreviewAttack: false,
    _isIgnoreEnemyForPreviewMove: false,
    getStateId: () => 0,
  })
  dispatched.length = 0
  fakeAp.setIsIgnoreAllyForPreviewingAttackableArea(false)
  fakeAp.setIsIgnoreEnemyForPreviewingAttackableArea(false)
  fakeAp.setIsIgnoreEnemyForPreviewingMovableArea(false)
  assert.equal(dispatched.length, 0)

  fakeAp.setIsIgnoreAllyForPreviewingAttackableArea(true)
  fakeAp.setIsIgnoreEnemyForPreviewingAttackableArea(true)
  fakeAp.setIsIgnoreEnemyForPreviewingMovableArea(true)
  assert.equal(dispatched.length, 3)
  assert.deepEqual(dispatched.map(e => e.type), [
    'ActionPlannerPreviewFilterChanged',
    'ActionPlannerPreviewFilterChanged',
    'ActionPlannerPreviewFilterChanged',
  ])
  for (const e of dispatched) {
    assert.equal(e.data.war, apWar)
  }

  dispatched.length = 0
  fakeAp.setMovePath([])
  assert.equal(dispatched.length, 1)
  assert.equal(dispatched[0].type, 'ActionPlannerMovePathChanged')
  assert.equal(dispatched[0].data.war, apWar)
})

test('WarHudStore scopes ActionPlannerMovePathChanged to active war and guards non-running/out-of-bounds cursor reads', () => {
  const env = createEnvironment()
  env.store.install()

  const spw = env.makeMockWar(env.classes.SpwWar)
  const foreignWar = env.makeMockWar(env.classes.SpwWar)
  env.activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war: spw })

  const snap1 = env.store.getSnapshot()

  // Foreign war ActionPlannerMovePathChanged is ignored.
  env.setDamagePreviewCalcResult({ attackDamage: 40, counterDamage: 10, attackerHp: 100, targetHp: 100, isTargetUnit: true })
  env.dispatcher.dispatch('ActionPlannerMovePathChanged', { war: foreignWar })
  assert.equal(env.store.getSnapshot(), snap1)

  // Active war ActionPlannerMovePathChanged updates only actionPlanner slice.
  env.dispatcher.dispatch('ActionPlannerMovePathChanged', { war: spw })
  const snap2 = env.store.getSnapshot()
  assert.notEqual(snap2.actionPlanner, snap1.actionPlanner)
  assert.equal(snap2.actionPlanner.damagePreview.attackDamage, 40)
  assert.equal(snap2.header, snap1.header)
  assert.equal(snap2.sideActions, snap1.sideActions)
  assert.equal(snap2.cursorBrief, snap1.cursorBrief)
  assert.equal(snap2.overlays, snap1.overlays)

  // Non-running war (simulating disposed UnitMap where getUnitOnMap throws TypeError) must not throw.
  let getUnitOnMapCalls = 0
  spw._state.isRunning = false
  spw.getUnitMap = () => ({
    getAllUnitsOnMap: () => [],
    getUnitOnMap: () => {
      ++getUnitOnMapCalls
      throw new TypeError("Cannot read properties of undefined (reading '0')")
    },
  })
  assert.doesNotThrow(() => {
    env.dispatcher.dispatch('ActionPlannerMovePathChanged', { war: spw })
  })
  assert.equal(getUnitOnMapCalls, 0)
  assert.equal(env.store.getSnapshot().actionPlanner.damagePreview, null)

  // Running war with cursor outside mapSize must not read UnitMap.getUnitOnMap or calculateDamagePreview.
  spw._state.isRunning = true
  spw._state.cursorGrid = createGridIndex(99, 99)
  assert.doesNotThrow(() => {
    env.dispatcher.dispatch('ActionPlannerMovePathChanged', { war: spw })
  })
  assert.equal(getUnitOnMapCalls, 0)
  assert.equal(env.store.getSnapshot().actionPlanner.damagePreview, null)

  env.store.resetForTest()
})

test('WarHudStore tracks persistentTextLines across active war lifecycle, BwPersistentTextChanged, LanguageChanged, foreign events, and equal-value ref reuse', () => {
  const env = createEnvironment()
  env.store.install()

  const initSnap = env.store.getSnapshot()
  assert.deepEqual([...initSnap.persistentTextLines], [])
  assert.equal(Object.isFrozen(initSnap.persistentTextLines), true)

  const warA = env.makeMockWar(env.classes.SpwWar, { persistentTextLines: ['Objective A'] })
  const warB = env.makeMockWar(env.classes.SpwWar, { persistentTextLines: ['Objective B'] })
  env.activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war: warA })

  const snap1 = env.store.getSnapshot()
  assert.deepEqual([...snap1.persistentTextLines], ['Objective A'])
  assert.equal(Object.isFrozen(snap1.persistentTextLines), true)

  // Foreign war event is ignored.
  warA._persistentTextLines = ['Should Not Read Yet']
  env.dispatcher.dispatch('BwPersistentTextChanged', { war: warB })
  assert.equal(env.store.getSnapshot(), snap1)

  // Matching war event updates persistentTextLines.
  env.dispatcher.dispatch('BwPersistentTextChanged', { war: warA })
  const snap2 = env.store.getSnapshot()
  assert.deepEqual([...snap2.persistentTextLines], ['Should Not Read Yet'])

  // Equal values reuse existing array reference and do not bump revision.
  warA._persistentTextLines = ['Should Not Read Yet']
  env.dispatcher.dispatch('BwPersistentTextChanged', { war: warA })
  assert.equal(env.store.getSnapshot(), snap2)
  assert.equal(Object.is(env.store.getSnapshot().persistentTextLines, snap2.persistentTextLines), true)

  // LanguageChanged recomputes persistentTextLines for the active war.
  warA._persistentTextLines = ['目标 A']
  env.dispatcher.dispatch('LanguageChanged')
  const snap3 = env.store.getSnapshot()
  assert.deepEqual([...snap3.persistentTextLines], ['目标 A'])

  // LanguageChanged resolving to equal text lines reuses array reference and does not bump revision.
  warA._persistentTextLines = ['目标 A']
  env.dispatcher.dispatch('LanguageChanged')
  assert.equal(env.store.getSnapshot(), snap3)
  assert.equal(Object.is(env.store.getSnapshot().persistentTextLines, snap3.persistentTextLines), true)

  // Clearing active war resets persistentTextLines to frozen empty array.
  env.activeWarStore.clearActiveWar()
  const clearedSnap = env.store.getSnapshot()
  assert.deepEqual([...clearedSnap.persistentTextLines], [])
  assert.equal(Object.isFrozen(clearedSnap.persistentTextLines), true)
  assert.equal(Object.is(clearedSnap.persistentTextLines, initSnap.persistentTextLines), true)

  // LanguageChanged while no active war is mounted is a no-op.
  env.dispatcher.dispatch('LanguageChanged')
  assert.equal(env.store.getSnapshot(), clearedSnap)
  assert.equal(env.store.getSnapshot().revision, clearedSnap.revision)
  assert.equal(Object.is(env.store.getSnapshot().persistentTextLines, initSnap.persistentTextLines), true)

  env.store.resetForTest()
})

test('WarView reuses BwHudHelpers.extractPersistentTextLines (AST guard) and real WarHudStore matches core helper output', async () => {
  // 1. AST single-source-of-truth guard on src/baseWar/view/WarView.ts
  const warViewPath = path.join(srcDir, 'baseWar', 'view', 'WarView.ts')
  const warViewSource = ts.createSourceFile(warViewPath, readFileSync(warViewPath, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  let hasLocalExtractFn = false
  const forbiddenImports = []
  let hasSharedHelperCall = false

  function scan(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'extractPersistentTextLines') {
      hasLocalExtractFn = true
    }
    if (ts.isImportSpecifier(node)) {
      const importedName = (node.propertyName ?? node.name).text
      if (importedName === 'Lang_Constants' || importedName === 'Lang_Utils') {
        forbiddenImports.push(importedName)
      }
    }
    if (
      ts.isPropertyAccessExpression(node)
      && ts.isIdentifier(node.expression)
      && node.expression.text === 'BaseWar_Model_BwHudHelpers'
      && node.name.text === 'extractPersistentTextLines'
    ) {
      hasSharedHelperCall = true
    }
    ts.forEachChild(node, scan)
  }
  scan(warViewSource)
  assert.equal(hasLocalExtractFn, false, 'WarView.ts must not keep a local extractPersistentTextLines function')
  assert.deepEqual(forbiddenImports, [], 'WarView.ts must not import Lang_Constants or Lang_Utils')
  assert.equal(hasSharedHelperCall, true, 'WarView.ts must call BaseWar_Model_BwHudHelpers.extractPersistentTextLines')

  // 2. Real internal.ts integration: WarHudStore.persistentTextLines matches BaseWar_Model_BwHudHelpers.extractPersistentTextLines(war)
  const load = await loadInternalModules()
  const internal = await load(path.join(srcDir, 'internal.ts'))
  const bwHudHelpers = internal.BaseWar_Model_BwHudHelpers
  const warHudStore = internal.AppSessions_WarHudStore
  const activeWarStore = internal.AppSessions_ActiveWarStore
  const dispatcher = internal.Notifications_Dispatcher
  const langCommonText = internal.Lang_CommonText
  const langUtils = internal.Lang_Utils
  const { LanguageType } = internal.Lang_Constants

  warHudStore.resetForTest()
  activeWarStore.reset()
  langUtils.resetForTest()
  langCommonText.resetForTest()
  warHudStore.install()

  try {
    const makeAction = (id) => ({
      getWeaPersistentShowText: () => ({
        getTextArray: () => [
          { getLanguageType: () => LanguageType.English, getText: () => `${id}:Hold the bridge` },
          { getLanguageType: () => LanguageType.Chinese, getText: () => `${id}:守住大桥` },
        ],
      }),
    })
    const actionIds = [1]
    const fakePlayer = {
      getUserId: () => 1,
      getTeamIndex: () => 1,
      getFund: () => 0,
      getCoId: () => null,
      getCoCurrentEnergy: () => null,
      getCoMaxEnergy: () => null,
      getCoPowerEnergy: () => null,
      getCoSuperPowerEnergy: () => null,
      getCoZoneExpansionEnergyList: () => null,
      getCoUsingSkillType: () => 0,
      getCoEnergyType: () => 0,
      getCoSkills: () => [],
      checkCanUseCoSkill: () => false,
      getActiveTalentDraw: () => null,
      getPendingTalentDrawTicketArray: () => [],
      getAliveState: () => 0,
      getUnitAndTileSkinId: () => 1,
    }
    const fakeWar = Object.assign(new internal.SinglePlayerWars_War.War(), {
      getIsRunning: () => true,
      getIsExecutingAction: () => false,
      getIsAiPaused: () => false,
      checkIsHumanInTurn: () => false,
      getPlayerIndexInTurn: () => 1,
      getTurnManager: () => ({
        getTurnIndex: () => 1,
        getPhaseCode: () => 1,
        getPlayerIndexInTurn: () => 1,
      }),
      getPlayerInTurn: () => fakePlayer,
      getPlayer: () => fakePlayer,
      getPlayerManager: () => ({
        getPlayer: () => fakePlayer,
        getAllPlayers: () => [fakePlayer],
        getAllPlayersDict: () => new Map([[1, fakePlayer]]),
        getWatcherTeamIndexesForSelf: () => new Set([1]),
      }),
      getCommonSettingManager: () => ({
        getSettingsUnitAndTileSkinId: () => 1,
        getInstanceWarRule: () => ({
          getTaskObjectiveFullData: () => null,
        }),
      }),
      getFogMap: () => ({ checkHasFogCurrently: () => false }),
      getTileMap: () => ({
        getTotalIncomeForPlayer: () => 0,
        getTile: () => null,
      }),
      getUnitMap: () => ({
        getAllUnitsOnMap: () => [],
        getUnitOnMap: () => null,
      }),
      getWeatherManager: () => ({ getCurrentWeatherType: () => 0 }),
      getActionPlanner: () => null,
      getCursor: () => null,
      getField: () => null,
      getDamagePreviewSettings: () => ({ isEnabled: false, settings: [] }),
      getWarEventManager: () => ({
        getOpaIdArray: () => actionIds,
        getWarEventAction: id => makeAction(id),
        handleEscapeText: text => text,
      }),
      getTaskObjectiveManager: () => ({ getStateArray: () => [] }),
      getReplayPauseTime: () => 500,
    })

    langUtils.setCurrentLanguageType(LanguageType.English)
    activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war: fakeWar })
    const expected1 = bwHudHelpers.extractPersistentTextLines(fakeWar)
    assert.deepEqual([...warHudStore.getSnapshot().persistentTextLines], [...expected1])

    // BwPersistentTextChanged updates from the real helper
    actionIds.push(2)
    dispatcher.dispatch('BwPersistentTextChanged', { war: fakeWar })
    const expected2 = bwHudHelpers.extractPersistentTextLines(fakeWar)
    assert.equal(expected2.length, 2)
    assert.deepEqual([...warHudStore.getSnapshot().persistentTextLines], [...expected2])

    // LanguageChanged updates from the real helper
    langUtils.setCurrentLanguageType(LanguageType.Chinese)
    dispatcher.dispatch('LanguageChanged')
    const expected3 = bwHudHelpers.extractPersistentTextLines(fakeWar)
    assert.deepEqual([...warHudStore.getSnapshot().persistentTextLines], [...expected3])
    assert.match(expected3[0], /守住大桥/)
  } finally {
    warHudStore.resetForTest()
    activeWarStore.reset()
    langUtils.resetForTest()
    langCommonText.resetForTest()
  }
})

test('War.fastLoadState, RwWarBase action steps, and SystemCallWarEvent dispatch BwPersistentTextChanged', async () => {
  const dispatched = []
  const deps = {
    ActionPlanners_ActionPlanner: {},
    AuxiliaryTypes_ChangedThingsForWarOperation: {},
    AuxiliaryTypes_GridIndex: {},
    AuxiliaryTypes_MapSize: {},
    AuxiliaryTypes_VisibleThings: {},
    BaseWar_Model_BwCommonSettingManager: {},
    BaseWar_Model_BwDrawVoteManager: {},
    BaseWar_Model_BwWarStatisticsManager: {},
    BootTimers_Constants: {},
    Campaigns_Wars_War: {},
    Fields_Field: {},
    FogMaps_FogMap: {},
    HalfwayReplayWar_Model_HrwWar: {},
    Helpers_Misc: { getExisted: v => v },
    Helpers_ProtoSchema_WarSerialization_SerialWar: {},
    Lang_Constants: {},
    Lang_TextType: { TextType: { B0451: 1 } },
    Lang_Utils: { getText: () => 'evt' },
    LocalData_Storage: {},
    MapEditor_Models_MeWar: {},
    MultiPlayerWar_Model_MpwWar: {},
    NormalMap_Model_NormalMapModel: {},
    Notifications_Dispatcher: { dispatch: (type, data) => dispatched.push({ type, data }) },
    Players_Constants: {},
    Players_Player: {},
    Players_PlayerManager: {},
    Players_Utils_Common: {},
    RandomNumbers_Manager: {},
    ReplayWar_Model_RwWar: {},
    RogueLike_War: {},
    SingleCustomWars_War: {},
    SingleFreeWars_War: {},
    SinglePlayerWars_War: { War: class {} },
    SingleRankedWars_War: {},
    Sounds_SoundPlayer: { playCoBgmWithWar: () => {} },
    TaskObjectives_Manager: {},
    TestWar_Model_TwWar: {},
    Timer_TimerModel: {},
    Turns_Manager: {},
    UiBridges_AppUiBridge: { showToast: () => {} },
    UiBridges_BoardViewFactory: {},
    Units_Constants: {},
    Units_Unit: {},
    Units_Utils_Common: {},
    Users_Model: { getSelfSettingsCoBgmCodeArray: () => [] },
    Users_Utils: {},
    Utils_ClientErrorCode: {},
    Visibilities_Constants: {},
    Visibilities_Utils: {},
    WarEvents_Manager: {},
    WarOperations_ExecutedWarOpManager: {},
    WarOperations_Executors_Executor: {},
    WarOperations_Executors_Types: {},
    WarOperations_Executors_Utils_Common: {},
    WarTypes_Constants: {},
    Weathers_Manager: {},
  }

  // 1. War.fastLoadState
  const warMod = loadTsModule('baseWar/model/War.ts', deps)
  const noopFastInit = { fastInit: () => {} }
  const warViewStub = { fastInit: () => {}, updatePersistentText: () => {} }
  const fakeWar = Object.assign(Object.create(warMod.War.prototype), {
    stopRunning: () => {},
    getGcData: () => ({}),
    getPlayerManager: () => ({ ...noopFastInit, getTotalPlayersCount: () => 2 }),
    getWeatherManager: () => noopFastInit,
    getTurnManager: () => noopFastInit,
    getWarEventManager: () => noopFastInit,
    getField: () => noopFastInit,
    getDrawVoteManager: () => noopFastInit,
    getRandomNumberManager: () => ({ init: () => {} }),
    getWarStatisticsManager: () => noopFastInit,
    getTaskObjectiveManager: () => noopFastInit,
    getExecutedOperationManager: () => noopFastInit,
    setIsEnded: () => {},
    getView: () => warViewStub,
    startRunning: () => ({ startRunningView: () => {} }),
    updateTilesAndUnitsOnVisibilityChanged: () => {},
    getPlayerInTurn: () => ({ getCoCategoryId: () => 1 }),
  })
  const warData = {
    getWeatherManager: () => null,
    getPlayerManager: () => ({}),
    getTurnManager: () => ({}),
    getWarEventManager: () => ({}),
    getField: () => ({}),
    getRemainingVotesForDraw: () => 0,
    getDrawVoteManager: () => null,
    getSeedRandomInitialState: () => null,
    getSeedRandomCurrentState: () => null,
    getWarStatisticsManager: () => null,
    getTaskObjectiveManager: () => null,
    getExecutedOperationManager: () => null,
    getIsEnded: () => false,
  }
  dispatched.length = 0
  fakeWar.fastLoadState(warData)
  assert.equal(dispatched.length, 1)
  assert.equal(dispatched[0].type, 'BwPersistentTextChanged')
  assert.equal(dispatched[0].data.war, fakeWar)

  // 2. RwWarBase.loadPreviousAction & loadNextAction
  deps.BaseWar_Model_War = warMod
  const rwBaseMod = loadTsModule('replayWar/model/RwWarBase.ts', deps)
  const fakeRwBase = Object.assign(Object.create(rwBaseMod.RwWarBase.prototype), {
    checkIsInBeginning: () => false,
    checkIsInEnd: () => false,
    getIsExecutingAction: () => false,
    getIsRunning: () => true,
    getIsTickingReplay: () => false,
    _setIsTickingReplay: () => {},
    getNextOperationId: () => 1,
    _doLoadPreviousCheckpoint: async () => {},
    setIsBatchExecuteAction: () => {},
    _executeNextAction: async () => {},
    _fastInitView: () => {},
    startRunning: () => ({ startRunningView: () => {} }),
    updateTilesAndUnitsOnVisibilityChanged: () => {},
    getView: () => warViewStub,
    getPlayerInTurn: () => ({ getCoCategoryId: () => 1 }),
  })
  dispatched.length = 0
  await fakeRwBase.loadPreviousAction()
  assert.deepEqual(dispatched.map(e => e.type), ['BwPersistentTextChanged', 'ReplayTick'])
  assert.equal(dispatched[0].data.war, fakeRwBase)

  dispatched.length = 0
  await fakeRwBase.loadNextAction()
  assert.deepEqual(dispatched.map(e => e.type), ['BwPersistentTextChanged', 'ReplayTick'])
  assert.equal(dispatched[0].data.war, fakeRwBase)

  // 3. SystemCallWarEvent.executeAsOuterWar & executeAsUnifiedWar
  const evtMod = loadTsModule('warOperations/executors/utils/SystemCallWarEvent.ts', deps)
  const evtWar = {
    getWarEventManager: () => ({
      updateWarEventCalledCountOnCall: () => {},
      callWarEventAsOuterWar: async () => {},
      callWarEventAsUnifiedWar: async () => {},
    }),
    updateTilesAndUnitsOnVisibilityChanged: () => {},
    getView: () => warViewStub,
  }
  const evtAction = { getWarEventId: () => 7, getNodeAndActionsIndex: () => 0 }

  dispatched.length = 0
  await evtMod.executeAsOuterWar(evtWar, evtAction, true)
  assert.equal(dispatched.length, 0)
  await evtMod.executeAsOuterWar(evtWar, evtAction, false)
  assert.equal(dispatched.length, 1)
  assert.equal(dispatched[0].type, 'BwPersistentTextChanged')
  assert.equal(dispatched[0].data.war, evtWar)

  dispatched.length = 0
  await evtMod.executeAsUnifiedWar(evtWar, evtAction, true)
  assert.equal(dispatched.length, 0)
  await evtMod.executeAsUnifiedWar(evtWar, evtAction, false)
  assert.equal(dispatched.length, 1)
  assert.equal(dispatched[0].type, 'BwPersistentTextChanged')
  assert.equal(dispatched[0].data.war, evtWar)
})

test('WarHudStore updates only sideActions on SpwRetractStateAdded, ignores foreign wars, and preserves ref on no-op', () => {
  const env = createEnvironment()
  env.store.install()

  const spw = env.makeMockWar(env.classes.SpwWar, {
    canRetract: true,
    nextRetractId: 0,
    retractStates: new Map(),
  })
  const foreignWar = env.makeMockWar(env.classes.SpwWar, {
    canRetract: true,
    nextRetractId: 2,
    retractStates: new Map([[0, new Uint8Array()], [1, new Uint8Array()]]),
  })
  env.activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war: spw })

  const snap0 = env.store.getSnapshot()
  assert.equal(snap0.sideActions.canUndo, false)
  assert.equal(snap0.sideActions.canRedo, false)

  // Initial snapshot recorded (nextRetractId: 0 -> 1): canUndo/canRedo remain false -> same snapshot ref
  spw._state.retractStates.set(0, new Uint8Array([0]))
  spw._state.nextRetractId = 1
  env.dispatcher.dispatch('SpwRetractStateAdded', { war: spw })
  assert.equal(env.store.getSnapshot(), snap0)

  // First action snapshot recorded (nextRetractId: 1 -> 2): foreign war event is ignored
  spw._state.retractStates.set(1, new Uint8Array([1]))
  spw._state.nextRetractId = 2
  env.dispatcher.dispatch('SpwRetractStateAdded', { war: foreignWar })
  assert.equal(env.store.getSnapshot(), snap0)

  // Active war event updates ONLY sideActions (structural sharing preserved)
  env.dispatcher.dispatch('SpwRetractStateAdded', { war: spw })
  const snap1 = env.store.getSnapshot()
  assert.notEqual(snap1.sideActions, snap0.sideActions)
  assert.equal(snap1.sideActions.canUndo, true)
  assert.equal(snap1.sideActions.canRedo, false)
  assert.equal(snap1.header, snap0.header)
  assert.equal(snap1.cursorBrief, snap0.cursorBrief)
  assert.equal(snap1.actionPlanner, snap0.actionPlanner)
  assert.equal(snap1.overlays, snap0.overlays)
  assert.equal(snap1.persistentTextLines, snap0.persistentTextLines)

  // Undo to state 0 (canUndo: false, canRedo: true), then branch-record state 1 (canUndo: true, canRedo: false)
  spw._state.nextRetractId = 1
  env.dispatcher.dispatch('SpwRetractStateLoaded')
  const snapAfterUndo = env.store.getSnapshot()
  assert.equal(snapAfterUndo.sideActions.canUndo, false)
  assert.equal(snapAfterUndo.sideActions.canRedo, true)

  spw._state.retractStates.set(1, new Uint8Array([9]))
  spw._state.retractStates.delete(2)
  spw._state.nextRetractId = 2
  env.dispatcher.dispatch('SpwRetractStateAdded', { war: spw })
  const snapAfterBranch = env.store.getSnapshot()
  assert.notEqual(snapAfterBranch.sideActions, snapAfterUndo.sideActions)
  assert.equal(snapAfterBranch.sideActions.canUndo, true)
  assert.equal(snapAfterBranch.sideActions.canRedo, false)
  assert.equal(snapAfterBranch.header, snapAfterUndo.header)
  assert.equal(snapAfterBranch.cursorBrief, snapAfterUndo.cursorBrief)
  assert.equal(snapAfterBranch.actionPlanner, snapAfterUndo.actionPlanner)
  assert.equal(snapAfterBranch.overlays, snapAfterUndo.overlays)
  assert.equal(snapAfterBranch.persistentTextLines, snapAfterUndo.persistentTextLines)

  env.store.resetForTest()
})

test('Real AutoWarOpManager + RetractManager + WarHudStore enables canUndo immediately and clears canRedo on branch', async () => {
  const env = createEnvironment()
  env.store.install()

  const retractMod = loadTsModule('retracts/RetractManager.ts', {
    Helpers_Misc: {
      newError: msg => new Error(msg),
    },
  })
  const autoDeps = {
    ...env.rawInternal,
    SinglePlayerWars_ProviderForDualWars: { getInnerWarForOuterWar: () => undefined },
    Users_Utils: { checkIsDummy: () => false },
    Helpers_Misc: {
      ...env.rawInternal.Helpers_Misc,
      newError: msg => new Error(msg),
    },
  }
  const autoMod = loadTsModule('warOperations/AutoWarOpManager.ts', autoDeps)

  const retractManager = new retractMod.RetractManager()
  retractManager.setCanRetract(true)
  retractManager.addRetractState(new Uint8Array([0]))

  const spw = env.makeMockWar(env.classes.SpwWar, {
    canRetract: true,
  })
  const basePlayerManager = spw.getPlayerManager()
  Object.assign(spw, {
    getRetractManager: () => retractManager,
    getIsEnded: () => false,
    getIsViewingWarInfo: () => false,
    getTurnPhaseCode: () => env.rawInternal.Turns_Constants.PhaseCode.Main,
    checkIsExceedTurnsOrWarOperationsLimit: () => false,
    getWarEventManager: () => ({ getCallableWarEventIdAndDataIndex: () => null }),
    checkCanEnd: () => false,
    checkIsBoot: () => false,
    getDrawVoteManager: () => ({ checkHasOngoingVote: () => false }),
    getPlayerManager: () => ({
      ...basePlayerManager,
      getPlayerInTurn: () => ({
        getPlayerIndex: () => 1,
        getAliveState: () => env.rawInternal.Players_Constants.AliveStateId.Alive,
        checkIsNeutral: () => false,
        getIsSkipTurn: () => false,
        getUserId: () => 100,
      }),
      getPlayerIndexArray: () => [],
    }),
    serialize: () => ({ encode: () => new Uint8Array([retractManager.getNextRetractId()]) }),
  })

  env.activeWarStore.setActiveWar({ kind: 'SinglePlayerWar', war: spw })
  assert.equal(retractManager.getNextRetractId(), 1)
  assert.equal(env.store.getSnapshot().sideActions.canUndo, false)
  assert.equal(env.store.getSnapshot().sideActions.canRedo, false)

  // First human action completes -> AutoWarOpManager records retract state and dispatches SpwRetractStateAdded
  await autoMod.generateAndRunAutoOps(spw)
  assert.equal(retractManager.getNextRetractId(), 2)
  assert.equal(env.store.getSnapshot().sideActions.canUndo, true)
  assert.equal(env.store.getSnapshot().sideActions.canRedo, false)

  // Undo to state 0 (canUndo: false, canRedo: true), then execute a branching action
  retractManager.setNextRetractId(1)
  env.dispatcher.dispatch('SpwRetractStateLoaded')
  assert.equal(env.store.getSnapshot().sideActions.canUndo, false)
  assert.equal(env.store.getSnapshot().sideActions.canRedo, true)

  await autoMod.generateAndRunAutoOps(spw)
  assert.equal(retractManager.getNextRetractId(), 2)
  assert.equal(env.store.getSnapshot().sideActions.canUndo, true)
  assert.equal(env.store.getSnapshot().sideActions.canRedo, false)

  env.store.resetForTest()
})
