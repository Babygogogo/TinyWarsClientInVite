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

function createWarHudStoreMock(initialOverlays) {
  let snapshot = {
    overlays: initialOverlays ?? {
      unitActions: null,
      damagePreview: null,
      produceUnit: null,
    },
    revision: 0,
  }
  const subscribers = new Set()

  return {
    getSnapshot: () => snapshot,
    subscribeSelector(selector, listener) {
      let lastSelected = selector(snapshot)
      const entry = () => {
        const nextSelected = selector(snapshot)
        if (!Object.is(lastSelected, nextSelected)) {
          lastSelected = nextSelected
          listener(nextSelected)
        }
      }
      subscribers.add(entry)
      return () => {
        subscribers.delete(entry)
      }
    },
    setSnapshot(nextSnapshot) {
      snapshot = nextSnapshot
      for (const entry of Array.from(subscribers)) {
        entry()
      }
    },
    setOverlays(nextOverlays) {
      this.setSnapshot({
        overlays: nextOverlays,
        revision: snapshot.revision + 1,
      })
    },
    subscriberCount: () => subscribers.size,
  }
}

function createCoordinatorFixture(initialOverlays) {
  const calls = []
  const panelDict = {
    BwUnitActionsPanel: 'BwUnitActionsPanel',
    BwDamagePreviewPanel: 'BwDamagePreviewPanel',
    BwProduceUnitPanel: 'BwProduceUnitPanel',
  }
  const store = createWarHudStoreMock(initialOverlays)
  const deps = {
    AppSessions_WarHudStore: store,
    GamePanels_Dict: { getDict: () => panelDict },
    GamePanels_Manager: {
      openPanel: (panel, data) => calls.push(['open', panel, data]),
      closePanel: panel => calls.push(['close', panel]),
    },
  }
  const coordinator = loadModule('baseWar/view/BwWarHudCoordinator.ts', deps)
  return {
    coordinator,
    store,
    calls,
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

test('BwWarHudCoordinator subscribes to WarHudStore.overlays, diffs per entry, and handles same-state re-entry via revision', () => {
  const { coordinator, store, calls } = createCoordinatorFixture()
  coordinator.init()
  coordinator.init() // idempotent
  assert.equal(store.subscriberCount(), 1)
  assert.deepEqual(calls, [])

  const war = { id: 'spw-1' }
  const unitActionData = { war, destination: { x: 1, y: 2 }, actionList: [{ actionType: 1 }] }
  const unitActionData2 = { war, destination: { x: 1, y: 2 }, actionList: [{ actionType: 2 }] }
  const damagePreviewData = { war }
  const gridA = { x: 2, y: 3 }
  const gridB = { x: 5, y: 6 }
  const produceDataA = { gridIndex: gridA, war }
  const produceDataB = { gridIndex: gridB, war }

  // Open damagePreview only
  const damageEntry1 = { openData: damagePreviewData, revision: 1 }
  store.setOverlays({
    unitActions: null,
    damagePreview: damageEntry1,
    produceUnit: null,
  })
  assertCallList(calls, [
    ['open', 'BwDamagePreviewPanel', damagePreviewData],
  ])

  // Unrelated snapshot update reusing the exact same overlays reference -> zero calls
  calls.length = 0
  store.setSnapshot({
    overlays: store.getSnapshot().overlays,
    revision: 99,
  })
  assert.deepEqual(calls, [])

  // Same-state re-entry on damagePreview (new entry ref / incremented revision) -> reopens damagePreview only
  calls.length = 0
  const damageEntry2 = { openData: damagePreviewData, revision: 2 }
  store.setOverlays({
    unitActions: null,
    damagePreview: damageEntry2,
    produceUnit: null,
  })
  assertCallList(calls, [
    ['open', 'BwDamagePreviewPanel', damagePreviewData],
  ])

  // Transition to unitActions -> opens unitActions and closes damagePreview; produceUnit stays untouched
  calls.length = 0
  const unitActionsEntry1 = { openData: unitActionData, revision: 1 }
  store.setOverlays({
    unitActions: unitActionsEntry1,
    damagePreview: null,
    produceUnit: null,
  })
  assertCallList(calls, [
    ['open', 'BwUnitActionsPanel', unitActionData],
    ['close', 'BwDamagePreviewPanel'],
  ])

  // Same-state re-entry on unitActions (new entry ref / incremented revision)
  calls.length = 0
  store.setOverlays({
    unitActions: { openData: unitActionData2, revision: 2 },
    damagePreview: null,
    produceUnit: null,
  })
  assertCallList(calls, [
    ['open', 'BwUnitActionsPanel', unitActionData2],
  ])

  // Transition to produceUnit gridA -> closes unitActions, opens produceUnit
  calls.length = 0
  store.setOverlays({
    unitActions: null,
    damagePreview: null,
    produceUnit: { openData: produceDataA, revision: 1 },
  })
  assertCallList(calls, [
    ['close', 'BwUnitActionsPanel'],
    ['open', 'BwProduceUnitPanel', produceDataA],
  ])

  // Same-state re-entry on produceUnit gridA -> gridB
  calls.length = 0
  store.setOverlays({
    unitActions: null,
    damagePreview: null,
    produceUnit: { openData: produceDataB, revision: 2 },
  })
  assertCallList(calls, [
    ['open', 'BwProduceUnitPanel', produceDataB],
  ])

  // Closing produceUnit -> closes only produceUnit
  calls.length = 0
  store.setOverlays({
    unitActions: null,
    damagePreview: null,
    produceUnit: null,
  })
  assertCallList(calls, [
    ['close', 'BwProduceUnitPanel'],
  ])
})

test('BwWarHudCoordinator syncs pre-existing overlays on init, unsubscribes cleanly on uninstallForTest, and resets cached refs', () => {
  const war = { id: 'mpw-1' }
  const initialDamageData = { war }
  const initialProduceData = { gridIndex: { x: 3, y: 4 }, war }
  const initialOverlays = {
    unitActions: null,
    damagePreview: { openData: initialDamageData, revision: 1 },
    produceUnit: { openData: initialProduceData, revision: 1 },
  }
  const { coordinator, store, calls } = createCoordinatorFixture(initialOverlays)

  // Immediate sync on init() for pre-existing non-null overlays
  coordinator.init()
  assert.equal(store.subscriberCount(), 1)
  assertCallList(calls, [
    ['open', 'BwDamagePreviewPanel', initialDamageData],
    ['open', 'BwProduceUnitPanel', initialProduceData],
  ])

  // uninstallForTest() unsubscribes and is idempotent
  calls.length = 0
  coordinator.uninstallForTest()
  coordinator.uninstallForTest()
  assert.equal(store.subscriberCount(), 0)

  // Updates while uninstalled are ignored
  store.setOverlays({
    unitActions: null,
    damagePreview: null,
    produceUnit: null,
  })
  store.setOverlays(initialOverlays)
  assert.deepEqual(calls, [])

  // Re-init after uninstallForTest() re-opens panels because cached refs were cleared
  coordinator.init()
  assert.equal(store.subscriberCount(), 1)
  assertCallList(calls, [
    ['open', 'BwDamagePreviewPanel', initialDamageData],
    ['open', 'BwProduceUnitPanel', initialProduceData],
  ])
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
      withBlock: async (opts, task) => {
        events.push(['openBlock', opts.title, opts.content])
        try {
          return await task()
        } finally {
          events.push('closeBlock')
        }
      },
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
