import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'

const runtime = (async () => {
  const filename = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/CoSkillCfg.ts', import.meta.url))
  const module = await loadModules(filename)
  const { CoSkillCfg } = await module(filename)

  class ChangedThingsForWarOperation {
    constructor({ players } = {}) {
      this.players = players ? [...players] : []
    }
  }

  const MIN_FUND = -1000000000
  const MAX_FUND = 1000000000
  const getValidFund = fund => Math.min(MAX_FUND, Math.max(MIN_FUND, Math.floor(fund)))

  const internal = {
    AuxiliaryTypes_ChangedThingsForWarOperation: {
      ChangedThingsForWarOperation,
    },
    Helpers_Misc: {
      getExisted(value) {
        if (value == null) {
          throw new Error('Empty value')
        }
        return value
      },
    },
    Players_Constants: {
      PlayerIndex: {
        Neutral: 0,
      },
      Fund: {
        MinFund: MIN_FUND,
        MaxFund: MAX_FUND,
      },
    },
    Players_Utils_Common: {
      getValidFund,
    },
    Turns_Constants: {
      TurnIndex: {
        FirstIndex: 1,
      },
    },
  }

  const load = name => {
    const code = ts.transpileModule(readFileSync(new URL(`../src/${name}.ts`, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } }).outputText
    const context = {
      exports: {},
      require: specifier => {
        if (specifier.endsWith('/internal.ts')) return internal
        assert.match(specifier, /\/proto\//)
        return {}
      },
    }
    vm.runInNewContext(code, context)
    return context.exports
  }

  internal.CoSkills_Utils_InstantPeriodic_Fund = load('coSkills/utils/instantPeriodic/Fund')
  const getFund = load('turns/phases/utils/GetFund')

  return {
    CoSkillCfg,
    fund: internal.CoSkills_Utils_InstantPeriodic_Fund,
    getFund,
    getValidFund,
    MAX_FUND,
    MIN_FUND,
  }
})()

test('InstantPeriodic.Fund protobuf round trips default, specific turn, offset, and percentageOffset', async () => {
  const { CoSkillCfg } = await runtime

  const everyTurn = CoSkillCfg.fromJson({
    skillId: 1,
    instantPeriodic: { fund: { offset: 1500 } },
  }).clone()
  assert.equal(everyTurn.getInstantPeriodic().checkHasFund(), true)
  assert.equal(everyTurn.getInstantPeriodic().getFund().getConTurnIndex(), 0)
  assert.equal(everyTurn.getInstantPeriodic().getFund().getOffset(), 1500)
  assert.equal(everyTurn.getInstantPeriodic().getFund().getPercentageOffset(), 0)
  assert.equal(everyTurn.getInstantPeriodic().getFund().checkHasPercentageOffset(), false)

  const specificTurn = CoSkillCfg.fromJson({
    skillId: 2,
    instantPeriodic: { fund: { conTurnIndex: 3, offset: -750, percentageOffset: 15 } },
  }).clone()
  assert.equal(specificTurn.getInstantPeriodic().getFund().getConTurnIndex(), 3)
  assert.equal(specificTurn.getInstantPeriodic().getFund().getOffset(), -750)
  assert.equal(specificTurn.getInstantPeriodic().getFund().getPercentageOffset(), 15)
  assert.equal(specificTurn.getInstantPeriodic().getFund().checkHasPercentageOffset(), true)

  const percentageOnly = CoSkillCfg.fromJson({
    skillId: 3,
    instantPeriodic: { fund: { percentageOffset: -20 } },
  }).clone()
  assert.equal(percentageOnly.getInstantPeriodic().checkHasFund(), true)
  assert.equal(percentageOnly.getInstantPeriodic().getFund().getConTurnIndex(), 0)
  assert.equal(percentageOnly.getInstantPeriodic().getFund().getOffset(), 0)
  assert.equal(percentageOnly.getInstantPeriodic().getFund().getPercentageOffset(), -20)
})

test('CoSkills_Utils_InstantPeriodic_Fund.getTotalOffset and getTotalPercentageOffset match conTurnIndex === 0 or exact turnIndex', async () => {
  const { CoSkillCfg, fund } = await runtime

  assert.equal(fund.getTotalOffset({ cfg: null, turnIndex: 1 }), 0)
  assert.equal(fund.getTotalOffset({ cfg: undefined, turnIndex: 1 }), 0)
  assert.equal(fund.getTotalPercentageOffset({ cfg: null, turnIndex: 1 }), 0)
  assert.equal(fund.getTotalPercentageOffset({ cfg: undefined, turnIndex: 1 }), 0)

  const everyTurnCfg = CoSkillCfg.fromJson({
    skillId: 1,
    instantPeriodic: { fund: { conTurnIndex: 0, offset: 1000, percentageOffset: 12 } },
  }).getInstantPeriodic().getFund()
  assert.equal(fund.getTotalOffset({ cfg: everyTurnCfg, turnIndex: 1 }), 1000)
  assert.equal(fund.getTotalOffset({ cfg: everyTurnCfg, turnIndex: 5 }), 1000)
  assert.equal(fund.getTotalPercentageOffset({ cfg: everyTurnCfg, turnIndex: 1 }), 12)
  assert.equal(fund.getTotalPercentageOffset({ cfg: everyTurnCfg, turnIndex: 5 }), 12)

  const turn3Cfg = CoSkillCfg.fromJson({
    skillId: 2,
    instantPeriodic: { fund: { conTurnIndex: 3, offset: -500, percentageOffset: -25 } },
  }).getInstantPeriodic().getFund()
  assert.equal(fund.getTotalOffset({ cfg: turn3Cfg, turnIndex: 1 }), 0)
  assert.equal(fund.getTotalOffset({ cfg: turn3Cfg, turnIndex: 2 }), 0)
  assert.equal(fund.getTotalOffset({ cfg: turn3Cfg, turnIndex: 3 }), -500)
  assert.equal(fund.getTotalOffset({ cfg: turn3Cfg, turnIndex: 4 }), 0)
  assert.equal(fund.getTotalPercentageOffset({ cfg: turn3Cfg, turnIndex: 1 }), 0)
  assert.equal(fund.getTotalPercentageOffset({ cfg: turn3Cfg, turnIndex: 2 }), 0)
  assert.equal(fund.getTotalPercentageOffset({ cfg: turn3Cfg, turnIndex: 3 }), -25)
  assert.equal(fund.getTotalPercentageOffset({ cfg: turn3Cfg, turnIndex: 4 }), 0)

  const invalidNegativeTurnCfg = CoSkillCfg.fromJson({
    skillId: 3,
    instantPeriodic: { fund: { conTurnIndex: -1, offset: 500, percentageOffset: 10 } },
  }).getInstantPeriodic().getFund()
  assert.equal(fund.getTotalOffset({ cfg: invalidNegativeTurnCfg, turnIndex: 1 }), 0)
  assert.equal(fund.getTotalPercentageOffset({ cfg: invalidNegativeTurnCfg, turnIndex: 1 }), 0)
})

test('GetFund.runAsLocalWar applies offset income first and then percentageOffset on positive current fund', async () => {
  const { CoSkillCfg, getFund, getValidFund, MAX_FUND } = await runtime

  const skillMap = new Map([
    [101, CoSkillCfg.fromJson({ skillId: 101, instantPeriodic: { fund: { conTurnIndex: 0, offset: 1000 } } })],
    [102, CoSkillCfg.fromJson({ skillId: 102, instantPeriodic: { fund: { conTurnIndex: 1, offset: 5000 } } })],
    [103, CoSkillCfg.fromJson({ skillId: 103, instantPeriodic: { fund: { conTurnIndex: 2, offset: -2500 } } })],
    [104, CoSkillCfg.fromJson({ skillId: 104, instantPeriodic: { fund: { conTurnIndex: 0, offset: -300 } } })],
    [105, CoSkillCfg.fromJson({ skillId: 105, persistent: { selfCoEnergy: { growthPercentageOffset: 20 } } })],
    [201, CoSkillCfg.fromJson({ skillId: 201, instantPeriodic: { fund: { conTurnIndex: 0, percentageOffset: 10 } } })],
    [202, CoSkillCfg.fromJson({ skillId: 202, instantPeriodic: { fund: { conTurnIndex: 1, offset: 500, percentageOffset: 20 } } })],
    [203, CoSkillCfg.fromJson({ skillId: 203, instantPeriodic: { fund: { conTurnIndex: 2, percentageOffset: -10 } } })],
    [204, CoSkillCfg.fromJson({ skillId: 204, instantPeriodic: { fund: { conTurnIndex: 0, percentageOffset: -15 } } })],
  ])

  const makeTurnManager = ({ playerIndex, turnIndex, existingFund = 0, tileIncome, initialFund, currentSkills }) => {
    const calls = []
    let currentFund = existingFund
    const player = {
      getFund: () => currentFund,
      getCoCurrentSkills: () => currentSkills,
      setAndValidateFund: (rawFund, needUpdateView) => {
        currentFund = getValidFund(rawFund)
        calls.push({ fund: currentFund, rawFund, needUpdateView })
      },
    }
    const war = {
      getPlayer: index => {
        assert.equal(index, playerIndex)
        return player
      },
      getTileMap: () => ({
        getTotalIncomeForPlayer: index => {
          assert.equal(index, playerIndex)
          return tileIncome
        },
      }),
      getCommonSettingManager: () => ({
        getPlayerRule: index => {
          assert.equal(index, playerIndex)
          return { getInitialFund: () => initialFund }
        },
      }),
      getGcData: () => ({
        getCoSkillCfg: skillId => skillMap.get(skillId) ?? null,
      }),
    }
    const turnManager = {
      getPlayerIndexInTurn: () => playerIndex,
      getTurnIndex: () => turnIndex,
      getWar: () => war,
    }
    return { turnManager, player, calls }
  }

  // Neutral player does nothing
  {
    const { turnManager, calls } = makeTurnManager({
      playerIndex: 0,
      turnIndex: 1,
      existingFund: 1000,
      tileIncome: 2000,
      initialFund: 3000,
      currentSkills: [101, 201],
    })
    const changed = getFund.runAsLocalWar(turnManager, false)
    assert.deepEqual(changed.players, [])
    assert.deepEqual(calls, [])
  }

  // Turn 1 without percentageOffset: existing (0) + tile (2000) + initial (3000) + 101 (+1000) + 102 (+5000) + 104 (-300) = 10700
  {
    const { turnManager, player, calls } = makeTurnManager({
      playerIndex: 1,
      turnIndex: 1,
      existingFund: 0,
      tileIncome: 2000,
      initialFund: 3000,
      currentSkills: [101, 102, 103, 104, 105, 999],
    })
    const changed = getFund.runAsLocalWar(turnManager, false)
    assert.deepEqual(changed.players, [player])
    assert.equal(player.getFund(), 10700)
    assert.deepEqual(calls, [{ fund: 10700, rawFund: 10700, needUpdateView: true }])
  }

  // Turn 1 with stacking percentageOffset:
  // existing (1000) + tile (2000) + initial (3000) + 101 (+1000) + 202 (+500) = 7500
  // totalPercentageOffset = 201 (+10) + 202 (+20) = +30% => +2250 => 9750
  {
    const { turnManager, player, calls } = makeTurnManager({
      playerIndex: 1,
      turnIndex: 1,
      existingFund: 1000,
      tileIncome: 2000,
      initialFund: 3000,
      currentSkills: [101, 201, 202, 203],
    })
    const changed = getFund.runAsLocalWar(turnManager, false)
    assert.deepEqual(changed.players, [player])
    assert.equal(player.getFund(), 9750)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].needUpdateView, true)
  }

  // Turn 2 with mixed positive & negative percentageOffset + fractional floor rounding:
  // existing (55) + tile (0) = 55; totalPercentageOffset = 201 (+10) => 55 + 5.5 = 60.5 => floor 60
  {
    const { turnManager, player, calls } = makeTurnManager({
      playerIndex: 1,
      turnIndex: 2,
      existingFund: 55,
      tileIncome: 0,
      initialFund: 9999,
      currentSkills: [201],
    })
    getFund.runAsLocalWar(turnManager, true)
    assert.equal(player.getFund(), 60)
    assert.equal(calls[0].needUpdateView, false)
  }

  // Negative percentageOffset with fractional floor rounding:
  // existing (55) + tile (0) = 55; totalPercentageOffset = 203 (-10) => 55 - 5.5 = 49.5 => floor 49
  {
    const { turnManager, player } = makeTurnManager({
      playerIndex: 1,
      turnIndex: 2,
      existingFund: 55,
      tileIncome: 0,
      initialFund: 9999,
      currentSkills: [203],
    })
    getFund.runAsLocalWar(turnManager, false)
    assert.equal(player.getFund(), 49)
  }

  // Positive + negative percentageOffset stacking: +10% (201) + -15% (204) = -5% on 1000 => 950
  {
    const { turnManager, player } = makeTurnManager({
      playerIndex: 1,
      turnIndex: 3,
      existingFund: 1000,
      tileIncome: 0,
      initialFund: 0,
      currentSkills: [201, 204],
    })
    getFund.runAsLocalWar(turnManager, false)
    assert.equal(player.getFund(), 950)
  }

  // Negative fund after base income does NOT apply positive or negative percentageOffset
  {
    const { turnManager, player } = makeTurnManager({
      playerIndex: 2,
      turnIndex: 2,
      existingFund: -5000,
      tileIncome: 2000,
      initialFund: 0,
      currentSkills: [201],
    })
    getFund.runAsLocalWar(turnManager, false)
    assert.equal(player.getFund(), -3000)
  }
  {
    const { turnManager, player } = makeTurnManager({
      playerIndex: 2,
      turnIndex: 2,
      existingFund: -5000,
      tileIncome: 2000,
      initialFund: 0,
      currentSkills: [203],
    })
    getFund.runAsLocalWar(turnManager, false)
    assert.equal(player.getFund(), -3000)
  }

  // Negative starting fund that becomes positive after base + offset income DOES apply percentageOffset:
  // -2000 + 4000 (tile) + 1000 (101) = 3000; +10% (201) => 3300
  {
    const { turnManager, player } = makeTurnManager({
      playerIndex: 2,
      turnIndex: 2,
      existingFund: -2000,
      tileIncome: 4000,
      initialFund: 0,
      currentSkills: [101, 201],
    })
    getFund.runAsLocalWar(turnManager, false)
    assert.equal(player.getFund(), 3300)
  }

  // Clamping at MaxFund after base income before applying negative percentageOffset:
  // existing (MaxFund - 1000) + tile (5000) => clamped to MaxFund (1e9); -10% (203) => 900000000
  {
    const { turnManager, player } = makeTurnManager({
      playerIndex: 1,
      turnIndex: 2,
      existingFund: MAX_FUND - 1000,
      tileIncome: 5000,
      initialFund: 0,
      currentSkills: [203],
    })
    getFund.runAsLocalWar(turnManager, false)
    assert.equal(player.getFund(), 900000000)
  }
})
