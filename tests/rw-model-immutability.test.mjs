import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')
const toPlain = value => JSON.parse(JSON.stringify(value))

async function createRwModelHarness({ normalMapRawData = null } = {}) {
  const load = await loadInternalModules()
  const internalPath = path.join(srcDir, 'internal.ts')
  const internal = await load(internalPath)

  const { SerialWar } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'WarSerialization', 'SerialWar.ts'))
  const { SerialTileMap } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'WarSerialization', 'SerialTileMap.ts'))
  const { SerialUnitMap } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'WarSerialization', 'SerialUnitMap.ts'))
  const { MapRawData } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Map', 'MapRawData.ts'))
  const { ReplayInfo } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Replay', 'ReplayInfo.ts'))

  const capturedWars = []
  let disposeCount = 0

  class FakeRwWar {
    constructor(isReview) {
      this.isReview = isReview
      this.replayId = null
      this.warData = null
      this.gameConfig = null
      this.started = false
      this.startedView = false
      this.disposed = false
    }
    setReplayId(id) {
      this.replayId = id
    }
    init(warData, gameConfig) {
      this.warData = warData
      this.gameConfig = gameConfig
      capturedWars.push(this)
    }
    startRunning() {
      this.started = true
      return this
    }
    startRunningView() {
      this.startedView = true
      return this
    }
    dispose() {
      this.disposed = true
      ++disposeCount
    }
  }

  const noopResource = () => ({
    resource: { load: async () => null },
    abortPending: () => {},
    clearMemory: () => {},
  })

  const internalMock = {
    AppSessions_DomainReadModelRegistry: {
      registerReadResource: () => {},
    },
    AuxiliaryTypes_CachedDataAccessor: {
      CachedDataAccessor: class {},
    },
    AuxiliaryTypes_ChunkSync: {
      createChunkSyncRunner: () => ({ progressStore: {} }),
    },
    AuxiliaryTypes_ReadResource: {
      createMemoryReadResource: noopResource,
      createLayeredReadResource: noopResource,
    },
    GameConfigs_Provider: {
      getGameConfig: async version => ({ version }),
    },
    Helpers_Misc: {
      getExisted: value => {
        if (value == null) {
          throw new Error('Expected non-null value')
        }
        return value
      },
    },
    Helpers_ProtoSchema_WarSerialization_SerialWar: internal.Helpers_ProtoSchema_WarSerialization_SerialWar,
    LocalData_Storage: {
      StoreMpmFullReplayInfo: { getData: async () => null, setData: async () => {} },
      StoreMpmFullReplayData: { getData: async () => null, setData: async () => {} },
    },
    Logger: {
      warn: () => {},
    },
    Networks_Manager: {
      mapRpcResult: (res, fn) => fn(res),
    },
    NormalMap_Model_NormalMapModel: {
      getRawData: async () => normalMapRawData,
    },
    ReplayWar_Model_RwProxy: {},
    ReplayWar_Model_RwWar: {
      RwWar: FakeRwWar,
    },
  }

  const rwModelSource = readFileSync(path.join(srcDir, 'replayWar', 'model', 'RwModel.ts'), 'utf8')
  const compiled = ts.transpileModule(rwModelSource, {
    compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS },
  }).outputText

  const ctx = {
    exports: {},
    Map,
    Set,
    Array,
    Object,
    Promise,
    Error,
    Number,
    String,
    Boolean,
    console,
    require(specifier) {
      if (specifier.includes('internal.ts')) return internalMock
      if (specifier.endsWith('ReplayInfo.ts')) return { ReplayInfo }
      if (specifier.endsWith('SerialTileMap.ts')) return { SerialTileMap }
      if (specifier.endsWith('SerialUnitMap.ts')) return { SerialUnitMap }
      if (specifier.endsWith('SerialWar.ts')) return { SerialWar }
      throw new Error(`Unexpected require: ${specifier}`)
    },
  }
  vm.runInNewContext(compiled, ctx)

  return {
    rwModel: ctx.exports,
    SerialWar,
    MapRawData,
    capturedWars,
    getDisposeCount: () => disposeCount,
  }
}

test('RwModel.loadWar clones SerialWar in normalMapId branch without mutating caller cached object', async () => {
  const { load } = { load: await loadInternalModules() }
  const { MapRawData } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Map', 'MapRawData.ts'))

  const mapRawData = MapRawData.fromJson({
    normalMapId: 101,
    mapNameArray: [],
    tileDataArray: [
      { gridIndex: { x: 0, y: 0 }, baseType: 1, objectType: 2, playerIndex: 1 },
    ],
    unitDataArray: [
      { unitId: 7, unitType: 3, playerIndex: 1, gridIndex: { x: 0, y: 0 }, currentHp: 10 },
    ],
    templateWarRuleArray: [],
    tileCustomNameArray: [],
    unitCustomNameArray: [],
    mapTag: { fog: false },
  })

  const h = await createRwModelHarness({ normalMapRawData: mapRawData })
  const cachedWarData = h.SerialWar.fromJson({
    settingsForCommon: { configVersion: 'D0000000' },
    settingsForMcw: { normalMapId: 101, bootTimerParams: [1, 600] },
    seedRandomInitialState: { i: 1, j: 2, S: [10, 20, 30] },
    seedRandomCurrentState: { i: 9, j: 8, S: [99, 88, 77] },
    field: {
      tileMap: { tiles: [], tileCustomNameArray: [] },
      unitMap: { units: [], nextUnitId: 0, unitCustomNameArray: [] },
    },
  })
  const beforeJson = JSON.stringify(cachedWarData.toJson())

  const war1 = await h.rwModel.loadWar(cachedWarData, 501)
  assert.equal(JSON.stringify(cachedWarData.toJson()), beforeJson)
  assert.notEqual(war1.warData, cachedWarData)
  assert.deepEqual(toPlain(war1.warData.getSeedRandomCurrentState().toJson()), toPlain(cachedWarData.getSeedRandomInitialState().toJson()))
  assert.equal(war1.warData.getField().getTileMap().getTiles().length, 1)
  assert.equal(war1.warData.getField().getUnitMap().getUnits().length, 1)
  assert.equal(war1.warData.getField().getUnitMap().getNextUnitId(), 1)
  assert.equal(cachedWarData.getField().getTileMap().getTiles().length, 0)
  assert.equal(cachedWarData.getField().getUnitMap().getUnits().length, 0)

  const initializedJson1 = JSON.stringify(war1.warData.toJson())
  const war2 = await h.rwModel.loadWar(cachedWarData, 501)
  assert.equal(h.getDisposeCount(), 1)
  assert.equal(JSON.stringify(cachedWarData.toJson()), beforeJson)
  assert.equal(JSON.stringify(war2.warData.toJson()), initializedJson1)
})

test('RwModel.loadWar clones SerialWar in settingsForMfw branch across all 10 overwritten fields without mutating caller cached object', async () => {
  const h = await createRwModelHarness()
  const initialWarDataJson = {
    remainingVotesForDraw: 3,
    drawVoteManager: { isProposedInCurrentTurn: false, agreedPlayerIndexArray: [1] },
    weatherManager: { forceWeatherType: 2, expireTurnIndex: 4, expirePlayerIndex: 1 },
    warEventManager: { calledCountList: [], customCounterArray: [], ongoingPersistentActionIdArray: [11] },
    playerManager: { players: [{ playerIndex: 1, fund: 1000 }] },
    turnManager: { turnIndex: 1, playerIndex: 1, turnPhaseCode: 1, enterTurnTime: 10 },
    field: {
      tileMap: { tiles: [{ gridIndex: { x: 1, y: 1 }, baseType: 2 }], tileCustomNameArray: [] },
      unitMap: { units: [{ unitId: 1, unitType: 1, playerIndex: 1, gridIndex: { x: 1, y: 1 } }], nextUnitId: 2, unitCustomNameArray: [] },
    },
    seedRandomInitialState: { i: 3, j: 4, S: [1, 2, 3] },
    seedRandomCurrentState: { i: 3, j: 4, S: [1, 2, 3] },
    taskObjectiveManager: { stateArray: [] },
  }
  const cachedWarData = h.SerialWar.fromJson({
    settingsForCommon: { configVersion: 'D0000000' },
    settingsForMfw: { initialWarData: initialWarDataJson, bootTimerParams: [1, 600] },
    remainingVotesForDraw: 9,
    drawVoteManager: { isProposedInCurrentTurn: true, agreedPlayerIndexArray: [2, 3] },
    weatherManager: { forceWeatherType: 5, expireTurnIndex: 9, expirePlayerIndex: 2 },
    warEventManager: { calledCountList: [], customCounterArray: [], ongoingPersistentActionIdArray: [99] },
    playerManager: { players: [{ playerIndex: 2, fund: 9999 }] },
    turnManager: { turnIndex: 7, playerIndex: 2, turnPhaseCode: 2, enterTurnTime: 77 },
    field: {
      tileMap: { tiles: [], tileCustomNameArray: [] },
      unitMap: { units: [], nextUnitId: 99, unitCustomNameArray: [] },
    },
    seedRandomInitialState: { i: 9, j: 9, S: [9, 9, 9] },
    seedRandomCurrentState: { i: 8, j: 8, S: [8, 8, 8] },
    taskObjectiveManager: { stateArray: [] },
  })
  const beforeJson = JSON.stringify(cachedWarData.toJson())

  const war1 = await h.rwModel.loadWar(cachedWarData, 777)
  assert.equal(JSON.stringify(cachedWarData.toJson()), beforeJson)
  assert.notEqual(war1.warData, cachedWarData)

  // Verify all 10 fields on the initialized clone match initialWarData rather than cached top-level fields.
  const expectedInitial = cachedWarData.getSettingsForMfw().getInitialWarData()
  assert.equal(war1.warData.getRemainingVotesForDraw(), 3)
  assert.deepEqual(toPlain(war1.warData.getDrawVoteManager().toJson()), toPlain(expectedInitial.getDrawVoteManager().toJson()))
  assert.deepEqual(toPlain(war1.warData.getWeatherManager().toJson()), toPlain(expectedInitial.getWeatherManager().toJson()))
  assert.deepEqual(toPlain(war1.warData.getWarEventManager().toJson()), toPlain(expectedInitial.getWarEventManager().toJson()))
  assert.deepEqual(toPlain(war1.warData.getPlayerManager().toJson()), toPlain(expectedInitial.getPlayerManager().toJson()))
  assert.deepEqual(toPlain(war1.warData.getTurnManager().toJson()), toPlain(expectedInitial.getTurnManager().toJson()))
  assert.deepEqual(toPlain(war1.warData.getField().toJson()), toPlain(expectedInitial.getField().toJson()))
  assert.deepEqual(toPlain(war1.warData.getSeedRandomInitialState().toJson()), toPlain(expectedInitial.getSeedRandomInitialState().toJson()))
  assert.deepEqual(toPlain(war1.warData.getSeedRandomCurrentState().toJson()), toPlain(expectedInitial.getSeedRandomInitialState().toJson()))
  assert.deepEqual(toPlain(war1.warData.getTaskObjectiveManager().toJson()), toPlain(expectedInitial.getTaskObjectiveManager().toJson()))

  // Verify caller's original object was never mutated.
  assert.equal(cachedWarData.getRemainingVotesForDraw(), 9)
  assert.equal(cachedWarData.getTurnManager().getTurnIndex(), 7)
  assert.equal(cachedWarData.getWeatherManager().getForceWeatherType(), 5)
  assert.equal(cachedWarData.getField().getTileMap().getTiles().length, 0)

  const initializedJson1 = JSON.stringify(war1.warData.toJson())
  const war2 = await h.rwModel.loadWar(cachedWarData, 777)
  assert.equal(h.getDisposeCount(), 1)
  assert.equal(JSON.stringify(cachedWarData.toJson()), beforeJson)
  assert.equal(JSON.stringify(war2.warData.toJson()), initializedJson1)
})

test('RwModel.loadWar isolates caller cached SerialWar and MFW initialWarData from post-load deep mutations across all 3 branches', async () => {
  const load = await loadInternalModules()
  const { MapRawData } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Map', 'MapRawData.ts'))

  const mapRawData = MapRawData.fromJson({
    normalMapId: 202,
    mapNameArray: [],
    tileDataArray: [{ gridIndex: { x: 0, y: 0 }, baseType: 1, objectType: 2, playerIndex: 1 }],
    unitDataArray: [{ unitId: 1, unitType: 1, playerIndex: 1, gridIndex: { x: 0, y: 0 }, currentHp: 10 }],
    templateWarRuleArray: [],
    tileCustomNameArray: [],
    unitCustomNameArray: [],
    mapTag: { fog: false },
  })
  const h = await createRwModelHarness({ normalMapRawData: mapRawData })

  const mutateLoadedWar = warData => {
    warData.setRemainingVotesForDraw(0)
    warData.getTurnManager()?.setTurnIndex(42)
    warData.getWeatherManager()?.setForceWeatherType(3)
    warData.getPlayerManager()?.getPlayers()?.[0]?.setFund(123456)
    warData.getSeedRandomCurrentState()?.setI(77)
    warData.getField()?.getTileMap()?.getTiles()?.[0]?.setBaseType(9)
    warData.getField()?.getUnitMap()?.getUnits()?.[0]?.setCurrentHp(1)
  }

  // 1. normalMapId branch
  const normalCached = h.SerialWar.fromJson({
    settingsForCommon: { configVersion: 'D0000000' },
    settingsForMcw: { normalMapId: 202, bootTimerParams: [1, 600] },
    remainingVotesForDraw: 5,
    weatherManager: { forceWeatherType: 1 },
    playerManager: { players: [{ playerIndex: 1, fund: 500 }] },
    turnManager: { turnIndex: 1, playerIndex: 1 },
    seedRandomInitialState: { i: 1, j: 2, S: [1, 2, 3] },
    seedRandomCurrentState: { i: 1, j: 2, S: [1, 2, 3] },
    field: {
      tileMap: { tiles: [{ gridIndex: { x: 0, y: 0 }, baseType: 4 }], tileCustomNameArray: [] },
      unitMap: { units: [{ unitId: 5, unitType: 2, playerIndex: 1, gridIndex: { x: 0, y: 0 }, currentHp: 8 }], nextUnitId: 6, unitCustomNameArray: [] },
    },
  })
  const normalBefore = JSON.stringify(normalCached.toJson())
  const normalWar = await h.rwModel.loadWar(normalCached, 1)
  mutateLoadedWar(normalWar.warData)
  assert.equal(JSON.stringify(normalCached.toJson()), normalBefore)

  // 2. settingsForMfw branch (both top-level cached and nested initialWarData stay untouched)
  const mfwCached = h.SerialWar.fromJson({
    settingsForCommon: { configVersion: 'D0000000' },
    settingsForMfw: {
      bootTimerParams: [1, 600],
      initialWarData: {
        remainingVotesForDraw: 2,
        weatherManager: { forceWeatherType: 2 },
        playerManager: { players: [{ playerIndex: 1, fund: 200 }] },
        turnManager: { turnIndex: 2, playerIndex: 1 },
        seedRandomInitialState: { i: 4, j: 5, S: [4, 5, 6] },
        seedRandomCurrentState: { i: 4, j: 5, S: [4, 5, 6] },
        field: {
          tileMap: { tiles: [{ gridIndex: { x: 0, y: 0 }, baseType: 3 }], tileCustomNameArray: [] },
          unitMap: { units: [{ unitId: 2, unitType: 1, playerIndex: 1, gridIndex: { x: 0, y: 0 }, currentHp: 9 }], nextUnitId: 3, unitCustomNameArray: [] },
        },
      },
    },
    remainingVotesForDraw: 8,
    weatherManager: { forceWeatherType: 6 },
    playerManager: { players: [{ playerIndex: 1, fund: 800 }] },
    turnManager: { turnIndex: 8, playerIndex: 1 },
    seedRandomInitialState: { i: 8, j: 8, S: [8] },
    seedRandomCurrentState: { i: 7, j: 7, S: [7] },
    field: {
      tileMap: { tiles: [], tileCustomNameArray: [] },
      unitMap: { units: [], nextUnitId: 0, unitCustomNameArray: [] },
    },
  })
  const mfwBefore = JSON.stringify(mfwCached.toJson())
  const mfwInitialBefore = JSON.stringify(mfwCached.getSettingsForMfw().getInitialWarData().toJson())
  const mfwWar = await h.rwModel.loadWar(mfwCached, 2)
  mutateLoadedWar(mfwWar.warData)
  assert.equal(JSON.stringify(mfwCached.toJson()), mfwBefore)
  assert.equal(JSON.stringify(mfwCached.getSettingsForMfw().getInitialWarData().toJson()), mfwInitialBefore)

  // 3. plain branch (neither normalMapId nor settingsForMfw)
  const plainCached = h.SerialWar.fromJson({
    settingsForCommon: { configVersion: 'D0000000' },
    remainingVotesForDraw: 4,
    weatherManager: { forceWeatherType: 1 },
    playerManager: { players: [{ playerIndex: 1, fund: 300 }] },
    turnManager: { turnIndex: 3, playerIndex: 1 },
    seedRandomCurrentState: { i: 2, j: 3, S: [2, 3] },
    field: {
      tileMap: { tiles: [{ gridIndex: { x: 0, y: 0 }, baseType: 2 }], tileCustomNameArray: [] },
      unitMap: { units: [{ unitId: 3, unitType: 1, playerIndex: 1, gridIndex: { x: 0, y: 0 }, currentHp: 7 }], nextUnitId: 4, unitCustomNameArray: [] },
    },
  })
  const plainBefore = JSON.stringify(plainCached.toJson())
  const plainWar = await h.rwModel.loadWar(plainCached, 3)
  mutateLoadedWar(plainWar.warData)
  assert.equal(JSON.stringify(plainCached.toJson()), plainBefore)
})

test('AST guard: RwModel.loadWar references parameter warData strictly once as warData.clone()', () => {
  const source = readFileSync(path.join(srcDir, 'replayWar', 'model', 'RwModel.ts'), 'utf8')
  const sf = ts.createSourceFile('RwModel.ts', source, ts.ScriptTarget.Latest, true)

  const loadWarFn = sf.statements.find(
    stmt => ts.isFunctionDeclaration(stmt) && stmt.name?.text === 'loadWar',
  )
  assert.ok(loadWarFn && loadWarFn.body, 'Expected exported loadWar function declaration')

  const param = loadWarFn.parameters[0]
  assert.ok(param && ts.isIdentifier(param.name) && param.name.text === 'warData', 'Expected first param named warData')

  const refs = []
  const visit = node => {
    if (ts.isIdentifier(node) && node.text === 'warData') {
      const parent = node.parent
      const isParamDecl = (node === param.name)
      const isPropertyName = ts.isPropertyAccessExpression(parent) && parent.name === node
      if (!isParamDecl && !isPropertyName) {
        refs.push(node)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(loadWarFn.body)

  assert.equal(refs.length, 1, `Expected strictly 1 reference to warData inside loadWar, got ${refs.length}`)
  const onlyRef = refs[0]
  assert.equal(ts.isPropertyAccessExpression(onlyRef.parent), true)
  assert.equal(onlyRef.parent.expression, onlyRef)
  assert.equal(onlyRef.parent.name.text, 'clone')
  assert.equal(ts.isCallExpression(onlyRef.parent.parent), true)
})
