import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'

function loadModule(filename, dependencies, proto = {}) {
  const source = readFileSync(new URL(`../src/${filename}`, import.meta.url), 'utf8')
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS },
  }).outputText
  const ctx = {
    exports: {},
    require(specifier) {
      if (/\/internal(?:Legacy)?(?:\.ts)?$/.test(specifier)) return dependencies
      assert.match(specifier, /\/proto\//)
      return proto
    },
  }
  vm.runInNewContext(compiled, ctx)
  return ctx.exports
}

function createDispatcher() {
  const listeners = new Map()
  return {
    addEventListener(type, callback) {
      let list = listeners.get(type)
      if (!list) {
        list = []
        listeners.set(type, list)
      }
      list.push(callback)
      return () => {
        const idx = list.indexOf(callback)
        if (idx >= 0) list.splice(idx, 1)
      }
    },
    addEventListeners(listenerArray) {
      const unsubscribers = listenerArray.map(({ type, callback }) => this.addEventListener(type, callback))
      return () => {
        for (const unsubscribe of unsubscribers) {
          unsubscribe()
        }
      }
    },
    dispatch(type, data) {
      for (const cb of (listeners.get(type) ?? []).slice()) {
        cb(data)
      }
    },
    listenerCount(type) {
      return (listeners.get(type) ?? []).length
    },
  }
}

const StateId = {
  Idle: 0,
  ChoosingUnitMovePath: 1,
  ChoosingUnitAction: 2,
  ChoosingUnitAttackTarget: 3,
  ChoosingTileProductionTarget: 4,
  ChoosingUnitDropDestination: 5,
  PreviewingTileAttackableArea: 6,
  PreviewingUnitAttackableArea: 7,
  PreviewingUnitMovableArea: 8,
  PreviewingUnitVisibleArea: 9,
}

function createCoordinatorFixture() {
  class HrwWar {}
  class MpwWar {}
  class RwWar {}
  class SpwWar {}
  class MeWar {}
  class TwWar {}

  const calls = []
  const panelDict = {
    BwUnitActionsPanel: 'BwUnitActionsPanel',
    BwDamagePreviewPanel: 'BwDamagePreviewPanel',
    BwProduceUnitPanel: 'BwProduceUnitPanel',
  }
  const dispatcher = createDispatcher()
  const deps = {
    ActionPlanners_Constants: { StateId },
    GamePanels_Dict: { getDict: () => panelDict },
    GamePanels_Manager: {
      openPanel: (panel, data) => calls.push(['open', panel, data]),
      closePanel: panel => calls.push(['close', panel]),
    },
    HalfwayReplayWar_Model_HrwWar: { HrwWar },
    MultiPlayerWar_Model_MpwWar: { MpwWar },
    Notifications_Dispatcher: dispatcher,
    ReplayWar_Model_RwWar: { RwWar },
    SinglePlayerWars_War: { War: SpwWar },
  }
  const coordinator = loadModule('baseWar/view/BwWarHudCoordinator.ts', deps)
  return {
    coordinator,
    dispatcher,
    calls,
    classes: { HrwWar, MpwWar, RwWar, SpwWar, MeWar, TwWar },
  }
}

function assertCallList(actual, expected) {
  assert.equal(actual.length, expected.length)
  for (let i = 0; i < expected.length; ++i) {
    assert.equal(actual[i][0], expected[i][0])
    assert.equal(actual[i][1], expected[i][1])
    if (expected[i].length > 2) {
      assert.equal(actual[i].length, 3)
      for (const [key, value] of Object.entries(expected[i][2])) {
        assert.equal(actual[i][2][key], value)
      }
      assert.deepEqual(Object.keys(actual[i][2]), Object.keys(expected[i][2]))
    } else {
      assert.equal(actual[i].length, 2)
    }
  }
}

test('BwWarHudCoordinator toggles HUD panels across transitions including same-state re-entry', () => {
  const { coordinator, dispatcher, calls, classes } = createCoordinatorFixture()
  coordinator.init()
  coordinator.init() // idempotent
  assert.equal(dispatcher.listenerCount('ActionPlannerStateSet'), 1)

  const gridA = { x: 2, y: 3 }
  const gridB = { x: 5, y: 6 }
  let productionGrid = null
  const unitActionData = { actionList: [{ actionType: 1 }] }
  const war = Object.assign(new classes.SpwWar(), {
    getActionPlanner: () => ({
      getDataForUnitActionsPanel: () => unitActionData,
      getTileProductionGridIndex: () => productionGrid,
    }),
  })

  // MovePath -> opens DamagePreview, closes UnitActions & ProduceUnit
  calls.length = 0
  dispatcher.dispatch('ActionPlannerStateSet', { war, prevStateId: StateId.Idle, stateId: StateId.ChoosingUnitMovePath })
  assertCallList(calls, [
    ['close', 'BwUnitActionsPanel'],
    ['open', 'BwDamagePreviewPanel', { war }],
    ['close', 'BwProduceUnitPanel'],
  ])

  // AttackTarget -> keeps DamagePreview open
  calls.length = 0
  dispatcher.dispatch('ActionPlannerStateSet', { war, prevStateId: StateId.ChoosingUnitMovePath, stateId: StateId.ChoosingUnitAttackTarget })
  assertCallList(calls, [
    ['close', 'BwUnitActionsPanel'],
    ['open', 'BwDamagePreviewPanel', { war }],
    ['close', 'BwProduceUnitPanel'],
  ])

  // UnitAction (and same-state re-entry) -> opens UnitActions with domain data
  calls.length = 0
  dispatcher.dispatch('ActionPlannerStateSet', { war, prevStateId: StateId.ChoosingUnitAction, stateId: StateId.ChoosingUnitAction })
  assertCallList(calls, [
    ['open', 'BwUnitActionsPanel', unitActionData],
    ['close', 'BwDamagePreviewPanel'],
    ['close', 'BwProduceUnitPanel'],
  ])

  // TileProductionTarget with gridA then re-entry with gridB
  productionGrid = gridA
  calls.length = 0
  dispatcher.dispatch('ActionPlannerStateSet', { war, prevStateId: StateId.Idle, stateId: StateId.ChoosingTileProductionTarget })
  assertCallList(calls, [
    ['close', 'BwUnitActionsPanel'],
    ['close', 'BwDamagePreviewPanel'],
    ['open', 'BwProduceUnitPanel', { gridIndex: gridA, war }],
  ])

  productionGrid = gridB
  calls.length = 0
  dispatcher.dispatch('ActionPlannerStateSet', { war, prevStateId: StateId.ChoosingTileProductionTarget, stateId: StateId.ChoosingTileProductionTarget })
  assertCallList(calls, [
    ['close', 'BwUnitActionsPanel'],
    ['close', 'BwDamagePreviewPanel'],
    ['open', 'BwProduceUnitPanel', { gridIndex: gridB, war }],
  ])

  // TileProductionTarget with null gridIndex closes panel instead of opening with undefined
  productionGrid = null
  calls.length = 0
  dispatcher.dispatch('ActionPlannerStateSet', { war, prevStateId: StateId.ChoosingTileProductionTarget, stateId: StateId.ChoosingTileProductionTarget })
  assertCallList(calls, [
    ['close', 'BwUnitActionsPanel'],
    ['close', 'BwDamagePreviewPanel'],
    ['close', 'BwProduceUnitPanel'],
  ])

  // Leaving to Idle closes all 3 panels
  calls.length = 0
  dispatcher.dispatch('ActionPlannerStateSet', { war, prevStateId: StateId.ChoosingTileProductionTarget, stateId: StateId.Idle })
  assertCallList(calls, [
    ['close', 'BwUnitActionsPanel'],
    ['close', 'BwDamagePreviewPanel'],
    ['close', 'BwProduceUnitPanel'],
  ])

  // All other supported war classes also work
  for (const WarCls of [classes.HrwWar, classes.MpwWar, classes.RwWar]) {
    const supportedWar = Object.assign(new WarCls(), {
      getActionPlanner: () => ({
        getDataForUnitActionsPanel: () => unitActionData,
        getTileProductionGridIndex: () => null,
      }),
    })
    calls.length = 0
    dispatcher.dispatch('ActionPlannerStateSet', { war: supportedWar, prevStateId: StateId.Idle, stateId: StateId.ChoosingUnitAction })
    assertCallList([calls[0]], [['open', 'BwUnitActionsPanel', unitActionData]])
  }
})

test('BwWarHudCoordinator ignores MeWar and TwWar so HUD panels are never opened', () => {
  const { coordinator, dispatcher, calls, classes } = createCoordinatorFixture()
  coordinator.init()

  for (const WarCls of [classes.MeWar, classes.TwWar]) {
    const war = Object.assign(new WarCls(), {
      getActionPlanner: () => { throw new Error('Should not query action planner for MeWar/TwWar') },
    })
    for (const stateId of [StateId.ChoosingUnitAction, StateId.ChoosingUnitMovePath, StateId.ChoosingUnitAttackTarget, StateId.ChoosingTileProductionTarget]) {
      dispatcher.dispatch('ActionPlannerStateSet', { war, prevStateId: StateId.Idle, stateId })
    }
  }

  assert.deepEqual(calls, [])
})

test('ChoosingTileProductionTarget sets production gridIndex before setStateId and ChoosingUnitAction.cancel transitions state', () => {
  const events = []
  const grid = { x: 4, y: 7 }
  const planner = {
    clearAllDataForStates: () => events.push('clear'),
    setTileProductionGridIndex: g => events.push(['setGrid', g]),
    setStateId: s => events.push(['setState', s]),
    updateView: () => events.push('updateView'),
    getChosenUnitsForDrop: () => [],
  }

  const stateDeps = {
    ActionPlanners_Constants: { StateId },
    ActionPlanners_States_Idle: { Idle: { getInstance: () => ({ apply() {} }) } },
    Helpers_Misc: { newError: msg => new Error(msg) },
    MapEditor_Models_MeWar: { MeWar: class {} },
    TestWar_Model_TwWar: { TwWar: class {} },
    Sounds_Constants: { ShortSfxCode: { CursorConfirm01: 'confirm', ButtonCancel01: 'cancel' } },
    Sounds_SoundPlayer: { playShortSfx: code => events.push(['sfx', code]) },
    Turns_Constants: { PhaseCode: { Main: 1 } },
    Units_Constants: { ActionStateId: { Idle: 0 } },
    Users_Model: {},
  }

  const prodState = loadModule('actionPlanners/states/ChoosingTileProductionTarget.ts', stateDeps).ChoosingTileProductionTarget.getInstance()
  prodState.doApplyOnTap(planner, grid)
  assert.deepEqual(events, [
    'clear',
    ['setGrid', grid],
    ['setState', StateId.ChoosingTileProductionTarget],
    'updateView',
    ['sfx', 'confirm'],
  ])

  events.length = 0
  const unitActionState = loadModule('actionPlanners/states/ChoosingUnitAction.ts', stateDeps).ChoosingUnitAction.getInstance()
  unitActionState.cancel(planner)
  assert.deepEqual(events, [
    ['setState', StateId.ChoosingUnitMovePath],
    'updateView',
    ['sfx', 'cancel'],
  ])
})

test('ChoosingUnitMovePath and Previewing* states clear tileProductionGridIndex before setStateId', () => {
  const grid = { x: 4, y: 7 }
  const unit = { id: 1 }
  const tile = { id: 2 }

  const stateDeps = {
    ActionPlanners_Constants: { StateId },
    ActionPlanners_States_Idle: { Idle: { getInstance: () => ({ apply() {} }) } },
    HalfwayReplayWar_Model_HrwWar: { HrwWar: class {} },
    Helpers_Misc: {
      getExisted: v => {
        if (v == null) throw new Error('expected value')
        return v
      },
      newError: msg => new Error(msg),
    },
    MapEditor_Models_MeWar: { MeWar: class {} },
    MultiPlayerWar_Model_MpwWar: { MpwWar: class {} },
    ReplayWar_Model_RwWar: { RwWar: class {} },
    SinglePlayerWars_War: { War: class {} },
    Sounds_Constants: { ShortSfxCode: { CursorConfirm01: 'confirm', ButtonCancel01: 'cancel' } },
    Sounds_SoundPlayer: { playShortSfx: () => {} },
    TestWar_Model_TwWar: { TwWar: class {} },
    Turns_Constants: { PhaseCode: { Main: 1 } },
    Units_Constants: { ActionStateId: { Idle: 0 } },
    Users_Model: {},
  }

  function createPlanner(currState) {
    const events = []
    const planner = {
      getStateId: () => currState,
      getWar: () => ({
        getUnitMap: () => ({ getUnitOnMap: () => unit }),
        getTileMap: () => ({ getTile: () => tile }),
      }),
      setFocusUnitOnMap: () => {},
      resetMovableArea: () => {},
      resetAttackableArea: () => {},
      resetMovePathAsShortest: () => {},
      clearFocusUnitOnMap: () => {},
      clearFocusUnitLoaded: () => {},
      clearChoosingUnitForDrop: () => {},
      clearChosenUnitsForDrop: () => {},
      clearAvailableDropDestinations: () => {},
      clearTileProductionGridIndex: () => events.push('clearTileProductionGridIndex'),
      clearCoActiveSkillSkillType: () => events.push('clearCoActiveSkillSkillType'),
      clearCoActiveSkillTargetGridIndexArray: () => {},
      clearDataForPreviewingAttackableArea: () => {},
      clearDataForPreviewingMovableArea: () => {},
      clearDataForPreviewingVisibleArea: () => {},
      addTileForPreviewAttackableArea: () => {},
      addUnitForPreviewAttackableArea: () => {},
      updateAreaForPreviewingAttackableArea: () => {},
      setUnitForPreviewingMovableArea: () => {},
      resetAreaForPreviewingMovableArea: () => {},
      setUnitForPreviewingVisibleArea: () => {},
      setStateId: s => events.push(['setState', s]),
      updateView: () => {},
    }
    return { planner, events }
  }

  // ChoosingUnitMovePath from ChoosingTileProductionTarget
  {
    const { planner, events } = createPlanner(StateId.ChoosingTileProductionTarget)
    const state = loadModule('actionPlanners/states/ChoosingUnitMovePath.ts', stateDeps).ChoosingUnitMovePath.getInstance()
    state.doApplyOnTap(planner, grid)
    assert.deepEqual(events, [
      'clearTileProductionGridIndex',
      ['setState', StateId.ChoosingUnitMovePath],
    ])
  }

  // All four Previewing* states
  const previewCases = [
    ['actionPlanners/states/PreviewingTileAttackableArea.ts', 'PreviewingTileAttackableArea', StateId.PreviewingTileAttackableArea],
    ['actionPlanners/states/PreviewingUnitAttackableArea.ts', 'PreviewingUnitAttackableArea', StateId.PreviewingUnitAttackableArea],
    ['actionPlanners/states/PreviewingUnitMovableArea.ts', 'PreviewingUnitMovableArea', StateId.PreviewingUnitMovableArea],
    ['actionPlanners/states/PreviewingUnitVisibleArea.ts', 'PreviewingUnitVisibleArea', StateId.PreviewingUnitVisibleArea],
  ]
  for (const [file, className, targetStateId] of previewCases) {
    const { planner, events } = createPlanner(StateId.ChoosingTileProductionTarget)
    const state = loadModule(file, stateDeps)[className].getInstance()
    state.doApplyOnTap(planner, grid)
    assert.deepEqual(events, [
      'clearTileProductionGridIndex',
      'clearCoActiveSkillSkillType',
      ['setState', targetStateId],
    ])
  }
})

test('AutoWarOpManager SFW return-to-MPW confirm flow and cancel rollback are preserved via AppUiBridge', async () => {
  class SingleFreeWar {}
  const events = []
  let confirmOptions = null
  let mpwWarData = { id: 99 }

  const player = {
    hasVoted: true,
    aliveState: 0,
    setHasVotedForDraw(v) { this.hasVoted = v },
    setAliveState(v) { this.aliveState = v },
  }
  const war = Object.assign(new SingleFreeWar(), {
    ended: true,
    getIsEnded() { return this.ended },
    setIsEnded(v) { this.ended = v; events.push(['setIsEnded', v]) },
    getIsExecutingAction: () => false,
    getIsRunning: () => true,
    getSaveSlotExtraData: () => ({ getMpwWarId: () => 99 }),
    getDrawVoteManager: () => ({ clearAllVotes: () => events.push('clearAllVotes') }),
    getPlayerManager: () => ({ getAllPlayersDict: () => new Map([[1, player]]) }),
  })

  const auto = loadModule('warOperations/AutoWarOpManager.ts', {
    SinglePlayerWars_ProviderForDualWars: { getInnerWarForOuterWar: () => undefined },
    SingleFreeWars_War: { War: SingleFreeWar },
    RogueLike_War: { War: class {} },
    SingleRankedWars_War: { War: class {} },
    Campaigns_Wars_War: { War: class {} },
    Players_Constants: { AliveStateId: { Alive: 1, Dead: 0 } },
    Lang_TextType: { TextType: new Proxy({}, { get: (_t, key) => String(key) }) },
    Lang_Utils: { getText: key => String(key) },
    MultiPlayerWar_Model_MpwModel: { getOngoingWarData: async () => mpwWarData },
    Helpers_GameFlow: { gotoMultiPlayerWar: data => events.push(['gotoMpw', data]) },
    UiBridges_AppUiBridge: {
      showConfirm: opts => { confirmOptions = opts; events.push('showConfirm') },
      openBlock: opts => events.push(['openBlock', opts.title, opts.content]),
      closeBlock: () => events.push('closeBlock'),
      showToastLang: lang => events.push(['toastLang', lang]),
    },
  })

  await auto.generateAndRunAutoOps(war)
  assert.deepEqual(events, ['showConfirm'])
  assert.ok(confirmOptions)

  // Confirm with valid warData -> openBlock -> gotoMultiPlayerWar -> closeBlock
  events.length = 0
  await confirmOptions.callback()
  assert.deepEqual(events, [
    ['openBlock', 'B0088', 'A0040'],
    ['gotoMpw', mpwWarData],
    'closeBlock',
  ])

  // Confirm when warData is null -> openBlock -> showToastLang -> closeBlock
  mpwWarData = null
  events.length = 0
  await confirmOptions.callback()
  assert.deepEqual(events, [
    ['openBlock', 'B0088', 'A0040'],
    ['toastLang', 'YouCanNotDoThisRightNow'],
    'closeBlock',
  ])

  // Cancel -> rollback war ended, clear votes, reset player voted & Alive state
  events.length = 0
  confirmOptions.callbackOnCancel()
  assert.deepEqual(events, [['setIsEnded', false], 'clearAllVotes'])
  assert.equal(war.ended, false)
  assert.equal(player.hasVoted, false)
  assert.equal(player.aliveState, 1)
})

test('BigDialogueSimple and SmallDialogueSimple delegate to WarUiBridge and skip in fast mode', async () => {
  const calls = []
  const deps = {
    AuxiliaryTypes_ChangedThingsForWarOperation: {
      ChangedThingsForWarOperation: class {},
    },
    UiBridges_WarUiBridge: {
      showBigDialogue: async opts => { calls.push(['big', opts.war, opts.actionData]) },
      showSmallDialogue: async opts => { calls.push(['small', opts.war, opts.actionData]) },
    },
  }
  const big = loadModule('warEvents/actions/utils/BigDialogueSimple.ts', deps)
  const small = loadModule('warEvents/actions/utils/SmallDialogueSimple.ts', deps)

  const war = {}
  const action = { id: 1 }

  await big.executeAsLocalWar(action, war, true)
  await small.executeAsLocalWar(action, war, true)
  assert.deepEqual(calls, [])

  await big.executeAsOuterWar(action, false, war)
  await small.executeAsOuterWar(action, false, war)
  assert.deepEqual(calls, [
    ['big', war, action],
    ['small', war, action],
  ])
})
