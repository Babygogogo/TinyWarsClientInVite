import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'

const runtime = (async () => {
  const module = await loadModules(fileURLToPath(new URL('../src/proto/schema/CommonProto/WarSerialization/SerialWar.ts', import.meta.url)))
  const proto = {}
  for (const name of [
    'WarSerialization/SerialWar',
    'WarSerialization/SerialDrawVoteManager',
    'WarSerialization/SerialExecutedOperationManager',
    'WarSerialization/SerialPlayerManager',
    'WarSerialization/SerialPlayer',
    'WarSerialization/ActiveTalentDraw',
    'WarSerialization/TalentDrawTicket',
    'WarSettings/SettingsForRlw',
    'WarSettings/SettingsForCommon',
    'SinglePlayerMode/SpmWarSaveSlotExtraData',
  ]) {
    Object.assign(proto, await module(fileURLToPath(new URL(`../src/proto/schema/CommonProto/${name}.ts`, import.meta.url))))
  }

  let baseVisibilityUpdateCount = 0
  class BaseWarStub {
    constructor(isNeedView) {
      this._isNeedView = isNeedView
    }
    _baseInit(data, gameConfig, warType) {
      this._data = data
      this._gcData = gameConfig
      this._warType = warType
      this._turnIndex = 3
      this._executedOperationManager = new internal.WarOperations_ExecutedWarOpManager.ExecutedWarOpManager()
      this._executedOperationManager.init(data.getExecutedOperationManager())
      this._taskScore = 40
      this._players = (data.getPlayerManager()?.getPlayers() ?? []).map(p => ({
        getPlayerIndex: () => p.getPlayerIndex(),
        getUserId: () => p.getUserId(),
        getPendingTalentDrawTicketArray: () => p.getPendingTalentDrawTicketArray(),
        getActiveTalentDraw: () => {
          const active = p.getActiveTalentDraw()
          return (active != null && active.getOfferArray().length > 0) ? active : null
        },
        getSkippedTalentDrawScore: () => p.getSkippedTalentDrawScore(),
      }))
    }
    _initView() {}
    getWarType() { return this._warType }
    getWarId() { return 1 }
    getIsEnded() { return false }
    getIsNeedView() { return this._isNeedView }
    getGcData() { return this._gcData }
    getCommonSettingManager() {
      return { getSettingsForCommon: () => this._data.getSettingsForCommon() }
    }
    getRandomNumberManager() {
      const seed = { i: 1, j: 2, s: [0, 1, 2] }
      return {
        getSeedRandomInitialState: () => ({ toJson: () => seed }),
        getSeedRandomCurrentStateJson: () => seed,
      }
    }
    getDrawVoteManager() { return { getRemainingVotes: () => null, getDrawVoteData: () => null } }
    getWeatherManager() {
      return {
        serialize: () => ({ toJson: () => this._data.getPlayerManager()?.toJson() ?? {} }),
        serializeForTeamIndexes: () => ({ toJson: () => this._data.getPlayerManager()?.toJson() ?? {} }),
      }
    }
    getPlayerManager() {
      return {
        getAllPlayers: (includeNeutral = true) => this._players.filter(p => includeNeutral || p.getPlayerIndex() !== 0),
        getWatcherTeamIndexesForSelf: () => new Set([1]),
        serialize: () => ({ toJson: () => this._data.getPlayerManager()?.toJson() ?? {} }),
        serializeForTeamIndexes: () => ({ toJson: () => this._data.getPlayerManager()?.toJson() ?? {} }),
      }
    }
    getTurnManager() {
      return {
        getTurnIndex: () => this._turnIndex,
        serialize: () => ({ toJson: () => this._data.getPlayerManager()?.toJson() ?? {} }),
        serializeForTeamIndexes: () => ({ toJson: () => this._data.getPlayerManager()?.toJson() ?? {} }),
      }
    }
    getField() {
      return {
        serialize: () => ({ toJson: () => this._data.getPlayerManager()?.toJson() ?? {} }),
        serializeForTeamIndexes: () => ({ toJson: () => this._data.getPlayerManager()?.toJson() ?? {} }),
      }
    }
    getExecutedOperationManager() { return this._executedOperationManager }
    getWarStatisticsManager() {
      return {
        serialize: () => ({ toJson: () => this._data.getPlayerManager()?.toJson() ?? {} }),
        serializeForTeamIndexes: () => ({ toJson: () => this._data.getPlayerManager()?.toJson() ?? {} }),
      }
    }
    getTaskObjectiveManager() {
      return {
        getScore: () => this._taskScore,
        serialize: () => ({ toJson: () => this._data.getPlayerManager()?.toJson() ?? {} }),
        serializeForTeamIndexes: () => ({ toJson: () => this._data.getPlayerManager()?.toJson() ?? {} }),
      }
    }
    startRunning() { this._isRunning = true; return this }
    startRunningView() { assert.equal(this._isNeedView, true); return this }
    dispose() { this._disposed = true; this._isRunning = false }
  }

  const internal = {
    Helpers_Misc: {
      getExisted(value, code) {
        if (value == null) throw Object.assign(new Error('Missing value'), { errorCode: code })
        return value
      },
      newError: (message, code) => Object.assign(new Error(message), { errorCode: code }),
    },
    Utils_ClientErrorCode: {
      ClientErrorCode: new Proxy({ NoError: 0 }, { get: (target, key) => target[key] ?? key }),
    },
    BaseWar_Model_War: { War: BaseWarStub },
    WarEvents_Manager: {
      Manager: class {
        serialize() { return { toJson: () => ({}) } }
        serializeForTeamIndexes() { return { toJson: () => ({}) } }
      },
    },
    SinglePlayerWars_Constants: {
      PlayerScore: { MinScore: 0, MaxScore: 999999, BaseScore: 30000 },
    },
    Visibilities_Utils: {
      updateTilesAndUnitsAsOuterWar: () => { baseVisibilityUpdateCount++ },
    },
    GameConfigs_Provider: {
      getGameConfig: async version => ({ version }),
    },
    Campaigns_Wars_War: { War: class {} },
    SingleRankedWars_War: { War: class {} },
    Players_Utils_Common: {},
  }

  const files = [
    ['BootTimers_Constants', 'bootTimers/Constants'],
    ['Numbers_Constants', 'numbers/Constants'],
    ['Numbers_Utils', 'numbers/Utils'],
    ['WarTypes_Constants', 'warTypes/Constants'],
    ['WarTypes_Utils', 'warTypes/Utils'],
    ['GameModes_Constants', 'gameModes/Constants'],
    ['GameModes_Utils', 'gameModes/Utils'],
    ['Helpers_ProtoSchema_WarSerialization_SerialWar', 'helpers/protoSchema/warSerialization/SerialWar'],
    ['Retracts_RetractManager', 'retracts/RetractManager'],
    ['WarOperations_ExecutedWarOpManager', 'warOperations/ExecutedWarOpManager'],
    ['RogueLike_Constants', 'rogueLike/Constants'],
    ['RogueLike_Utils', 'rogueLike/Utils'],
    ['SinglePlayerWars_War', 'singlePlayerWars/War'],
    ['RogueLike_War', 'rogueLike/War'],
    ['SinglePlayerWars_ProviderForDualWars', 'singlePlayerWars/ProviderForDualWars'],
  ]

  for (const [name, filename] of files) {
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
    internal[name] = context.exports
  }

  return { internal, proto, getVisibilityUpdateCount: () => baseVisibilityUpdateCount }
})()

function makeRlwSerialWar(SerialWar, hasFog, extraRlwSettings = {}, players = undefined) {
  return SerialWar.fromJson({
    settingsForCommon: {
      configVersion: 'D0000000',
      instanceWarRule: {
        warRuleCommonData: {
          hasFogByDefault: hasFog,
        },
      },
    },
    settingsForRlw: {
      rlwCampaignId: 1,
      levelId: 2,
      levelRevision: 5,
      difficultyId: 3,
      templateWarRuleId: 2,
      attemptIndex: 1,
      warSignature: 'sig-123',
      standardTurns: 8,
      standardOperationsCount: 30,
      scoreMultiplierPct: 120,
      guaranteedScore: 400,
      ...extraRlwSettings,
    },
    playerManager: players ? { players } : undefined,
    executedOperationManager: {
      executedOperationsCount: 12,
      executedOperationArray: [{ operationId: 0, WoSystemBeginTurn: {} }],
    },
  })
}

test('WarTypeId, ModeId and SerialWar helpers recognize RlwStd and RlwFog correctly', async () => {
  const { internal, proto } = await runtime
  const { WarTypeId } = internal.WarTypes_Constants
  const { ModeId } = internal.GameModes_Constants

  assert.equal(WarTypeId.RlwStd, 23)
  assert.equal(WarTypeId.RlwFog, 24)
  assert.equal(ModeId.SingleRogueLike, 11)
  assert.equal(internal.WarTypes_Utils.checkHasFog(WarTypeId.RlwStd), false)
  assert.equal(internal.WarTypes_Utils.checkHasFog(WarTypeId.RlwFog), true)
  assert.equal(internal.GameModes_Utils.getEnum(WarTypeId.RlwStd), ModeId.SingleRogueLike)
  assert.equal(internal.GameModes_Utils.getEnum(WarTypeId.RlwFog), ModeId.SingleRogueLike)

  const stdData = makeRlwSerialWar(proto.SerialWar, false)
  const fogData = makeRlwSerialWar(proto.SerialWar, true)
  assert.equal(internal.Helpers_ProtoSchema_WarSerialization_SerialWar.getWarTypeId(stdData), WarTypeId.RlwStd)
  assert.equal(internal.Helpers_ProtoSchema_WarSerialization_SerialWar.getWarTypeId(fogData), WarTypeId.RlwFog)
  assert.equal(internal.GameModes_Utils.getGameModeIdByWarData(stdData), ModeId.SingleRogueLike)
})

test('ProviderForDualWars loads RogueLike_War pair, disables retract, computes score and serializes for validation', async () => {
  const { internal, proto, getVisibilityUpdateCount } = await runtime
  const provider = internal.SinglePlayerWars_ProviderForDualWars
  const RlwWar = internal.RogueLike_War.War

  const source = makeRlwSerialWar(proto.SerialWar, true)
  const outer = await provider.loadWar({ warData: source, slotIndex: null, slotExtraData: null })
  const inner = provider.getInnerWar()

  assert.ok(outer instanceof RlwWar)
  assert.ok(inner instanceof RlwWar)
  assert.notEqual(outer, inner)
  assert.equal(outer.getIsNeedView(), true)
  assert.equal(inner.getIsNeedView(), false)
  assert.equal(outer.getWarType(), internal.WarTypes_Constants.WarTypeId.RlwFog)
  assert.equal(inner.getWarType(), internal.WarTypes_Constants.WarTypeId.RlwFog)

  // Retract is disabled on both wars
  assert.equal(outer.getRetractManager().getCanRetract(), false)
  assert.equal(inner.getRetractManager().getCanRetract(), false)
  assert.equal(outer.getCanCheat(), false)
  assert.equal(outer.getNormalMapId(), null)

  // Score calculation:
  // standardTurns=8, turns=3 => (8-3)*100 = 500; standardOps=30, ops=12 => +18; taskScore=40 => rawDelta=558
  // bonus = floor(558 * 120 / 100) = 669; + guaranteedScore 400 = 1069
  assert.equal(inner.calculateTotalScore(), 1069)

  // serializeForValidation populates totalScore and preserves executedOperationArray
  const validationData = inner.serializeForValidation()
  assert.equal(validationData.getSettingsForRlw().getTotalScore(), 1069)
  assert.equal(validationData.getSettingsForRlw().getWarSignature(), 'sig-123')
  assert.equal(validationData.getExecutedOperationManager().getExecutedOperationArray().length, 1)

  // Visibility update delegates to Visibilities_Utils.updateTilesAndUnitsAsOuterWar
  outer.updateTilesAndUnitsOnVisibilityChanged(true)
  assert.equal(getVisibilityUpdateCount(), 1)

  provider.unloadWar()
  assert.equal(provider.getOuterWar(), undefined)
  assert.equal(provider.getInnerWar(), undefined)
})

test('RogueLike_War.calculateTotalScore sums single human skipped, pending ticket, and active offer unusedScore while ignoring neutral, AI, and empty active offers', async () => {
  const { internal, proto } = await runtime
  const provider = internal.SinglePlayerWars_ProviderForDualWars

  const source = makeRlwSerialWar(
    proto.SerialWar,
    false,
    {},
    [
      {
        playerIndex: 0,
        userId: null,
        pendingTalentDrawTicketArray: [{ choiceCount: 3, rarityWeightMultipliers: [1, 1, 1, 1, 1], unusedScore: 500 }],
        activeTalentDraw: { offerArray: [101], unusedScore: 500 },
        skippedTalentDrawScore: 500,
      },
      {
        playerIndex: 1,
        userId: 1001,
        pendingTalentDrawTicketArray: [
          { choiceCount: 3, rarityWeightMultipliers: [1, 1, 1, 1, 1], unusedScore: 100 },
          { choiceCount: 3, rarityWeightMultipliers: [1, 1, 1, 1, 1], unusedScore: 250 },
        ],
        activeTalentDraw: { offerArray: [201, 202, 203], unusedScore: 150 },
        skippedTalentDrawScore: 200,
      },
      {
        playerIndex: 2,
        userId: null,
        pendingTalentDrawTicketArray: [
          { choiceCount: 3, rarityWeightMultipliers: [1, 1, 1, 1, 1], unusedScore: 300 },
        ],
        activeTalentDraw: { offerArray: [301], unusedScore: 300 },
        skippedTalentDrawScore: 300,
      },
    ],
  )

  const outer = await provider.loadWar({ warData: source, slotIndex: null, slotExtraData: null })
  const inner = provider.getInnerWar()

  // Human unused score = skipped(200) + pending(100 + 250) + active(150) = 700; neutral & AI scores ignored
  assert.equal(internal.RogueLike_Utils.getUnusedTalentDrawScoreForWar(inner), 700)
  // rawDelta = 558 + 700 = 1258; bonus = floor(1258 * 120 / 100) = 1509; + 400 = 1909
  assert.equal(inner.calculateTotalScore(), 1909)
  assert.equal(outer.calculateTotalScore(), 1909)

  // Skip gain compares skip vs claim at nextOperationsCount (ops 2 -> 3):
  // rawDeltaIfClaim = 557 + 550 = 1107 -> floor(1107 * 120 / 100) = 1328
  // rawDeltaIfSkip  = 557 + 700 = 1257 -> floor(1257 * 120 / 100) = 1508
  // gain = 1508 - 1328 = 180
  assert.equal(internal.RogueLike_Utils.calculateSkipActiveTalentDrawScoreGainForWar(outer), 180)

  const validationData = inner.serializeForValidation()
  assert.equal(validationData.getSettingsForRlw().getTotalScore(), 1909)

  provider.unloadWar()

  // Verify empty activeTalentDraw.offerArray ignores unusedScore while preserving skippedTalentDrawScore
  const sourceEmptyOffers = makeRlwSerialWar(
    proto.SerialWar,
    false,
    {},
    [
      {
        playerIndex: 0,
        userId: null,
      },
      {
        playerIndex: 1,
        userId: 1001,
        pendingTalentDrawTicketArray: [{ choiceCount: 3, rarityWeightMultipliers: [1, 1, 1, 1, 1], unusedScore: 100 }],
        activeTalentDraw: { offerArray: [], unusedScore: 999 },
        skippedTalentDrawScore: 120,
      },
      {
        playerIndex: 2,
        userId: null,
      },
    ],
  )

  const outerEmptyOffers = await provider.loadWar({ warData: sourceEmptyOffers, slotIndex: null, slotExtraData: null })
  const innerEmptyOffers = provider.getInnerWar()
  assert.equal(internal.RogueLike_Utils.getUnusedTalentDrawScoreForWar(innerEmptyOffers), 220)
  assert.equal(internal.RogueLike_Utils.calculateSkipActiveTalentDrawScoreGainForWar(outerEmptyOffers), 0)
  provider.unloadWar()

  // Verify negative rawDelta rescued by skip vs clamped to guaranteedScore
  const sourceRescued = makeRlwSerialWar(
    proto.SerialWar,
    false,
    { standardTurns: 1, standardOperationsCount: 20, scoreMultiplierPct: 120, guaranteedScore: 400 },
    [
      { playerIndex: 0, userId: null },
      {
        playerIndex: 1,
        userId: 1001,
        activeTalentDraw: { offerArray: [201], unusedScore: 250 },
      },
      { playerIndex: 2, userId: null },
    ],
  )
  // turns=3, ops=12 -> nextOps=13, taskScore=40 => rawDeltaIfClaim = (1-3)*100 + (20-13) + 40 = -153 (clamped -> 400)
  // rawDeltaIfSkip = -153 + 250 = 97 => floor(97 * 120 / 100) = 116 => gain = 116
  const outerRescued = await provider.loadWar({ warData: sourceRescued, slotIndex: null, slotExtraData: null })
  assert.equal(internal.RogueLike_Utils.calculateSkipActiveTalentDrawScoreGainForWar(outerRescued), 116)
  provider.unloadWar()

  const sourceClamped = makeRlwSerialWar(
    proto.SerialWar,
    false,
    { standardTurns: 1, standardOperationsCount: 20, scoreMultiplierPct: 120, guaranteedScore: 400 },
    [
      { playerIndex: 0, userId: null },
      {
        playerIndex: 1,
        userId: 1001,
        activeTalentDraw: { offerArray: [201], unusedScore: 100 },
      },
      { playerIndex: 2, userId: null },
    ],
  )
  // rawDeltaIfSkip = -143 + 100 = -43 <= 0 => still guaranteedScore => gain = 0
  const outerClamped = await provider.loadWar({ warData: sourceClamped, slotIndex: null, slotExtraData: null })
  assert.equal(internal.RogueLike_Utils.calculateSkipActiveTalentDrawScoreGainForWar(outerClamped), 0)
  provider.unloadWar()
})
