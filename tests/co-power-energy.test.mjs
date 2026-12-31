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
    'Config/CoBasicCfg',
    'Config/FullConfig',
    'Config/CoSkillCfg',
    'Config/CoSkillCfg/Persistent/SelfUnitCommonAttributes',
    'Structure/GridIndex',
  ]) {
    Object.assign(proto, await module(fileURLToPath(new URL(`../src/proto/schema/CommonProto/${name}.ts`, import.meta.url))))
  }

  const internal = {
    Users_Model: { getSelfUserId: () => 42 },
    Notifications_Dispatcher: { dispatch() {} },
    Helpers_Collection: {
      checkIsSameList: (a, b) => a.length === b.length && a.every((v, i) => v == b[i]),
      checkIsSameSet: (a, b) => a.size === b.size && [...a].every(v => b.has(v)),
      pickRandomElement: arr => arr[0],
    },
    GridMarks_Utils: {},
    CoSkills_Utils_Persistent_SelfUnitPermanentAttributes_Cost: { getTotalMultiplier: () => 1, getTotalOffset: () => 0 },
    Tiles_Utils_Common: { checkCanCoBoard: () => true },
  }

  function loadSource(filename) {
    const compiled = ts.transpileModule(readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } }).outputText
    const context = {
      exports: {},
      require(specifier) {
        if (specifier.endsWith('/internal.ts')) return internal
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
    AuxiliaryTypes_GridIndex: 'auxiliaryTypes/GridIndex',
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_Conditions: 'coSkills/utils/persistent/selfUnitCommonAttributes/Conditions',
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_CoBoardingPermissions: 'coSkills/utils/persistent/selfUnitCommonAttributes/CoBoardingPermissions',
    CoSkills_Utils_Persistent_SelfUnitCommonAttributes_CoBoardingCosts: 'coSkills/utils/persistent/selfUnitCommonAttributes/CoBoardingCosts',
    Players_Player: 'players/Player',
  })) {
    internal[name] = loadSource(filename)
  }

  return { ...proto, internal }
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
    coCurrentEnergy: 0,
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

function makeFakeWar(coMap) {
  return {
    getGcData: () => ({
      getCoBasicCfg: id => coMap.get(id) ?? null,
      getCoSkillCfg: () => null,
    }),
    getTileMap: () => ({
      getMapSize: () => ({
        getGridsCount: () => 100,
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

test('CoBasicCfg encode/decode round-trip preserves explicit zero vs absent powerEnergy/superPowerEnergy', async () => {
  const { CoBasicCfg } = await runtime

  const zeroBoth = makeBaseCoBasicCfg(CoBasicCfg, { powerEnergy: 0, superPowerEnergy: 0 })
  const decZeroBoth = CoBasicCfg.decode(zeroBoth.encode())
  assert.equal(decZeroBoth.checkHasPowerEnergy(), true)
  assert.equal(decZeroBoth.getPowerEnergy(), 0)
  assert.equal(decZeroBoth.checkHasSuperPowerEnergy(), true)
  assert.equal(decZeroBoth.getSuperPowerEnergy(), 0)

  const zeroAndPositive = makeBaseCoBasicCfg(CoBasicCfg, { powerEnergy: 0, superPowerEnergy: 120 })
  const decZeroPos = CoBasicCfg.decode(zeroAndPositive.encode())
  assert.equal(decZeroPos.checkHasPowerEnergy(), true)
  assert.equal(decZeroPos.getPowerEnergy(), 0)
  assert.equal(decZeroPos.checkHasSuperPowerEnergy(), true)
  assert.equal(decZeroPos.getSuperPowerEnergy(), 120)

  const absentAndZero = makeBaseCoBasicCfg(CoBasicCfg, { superPowerEnergy: 0 })
  const decAbsZero = CoBasicCfg.decode(absentAndZero.encode())
  assert.equal(decAbsZero.checkHasPowerEnergy(), false)
  assert.equal(decAbsZero.getPowerEnergy(), undefined)
  assert.equal(decAbsZero.checkHasSuperPowerEnergy(), true)
  assert.equal(decAbsZero.getSuperPowerEnergy(), 0)

  const bothAbsent = makeBaseCoBasicCfg(CoBasicCfg)
  const decBothAbsent = CoBasicCfg.decode(bothAbsent.encode())
  assert.equal(decBothAbsent.checkHasPowerEnergy(), false)
  assert.equal(decBothAbsent.getPowerEnergy(), undefined)
  assert.equal(decBothAbsent.checkHasSuperPowerEnergy(), false)
  assert.equal(decBothAbsent.getSuperPowerEnergy(), undefined)
})

test('Cos_Utils.getCoMaxEnergy computes max across zoneExpansionEnergyList, powerEnergy, and superPowerEnergy', async () => {
  const { CoBasicCfg, internal } = await runtime
  const { getCoMaxEnergy } = internal.Cos_Utils

  assert.equal(getCoMaxEnergy(makeBaseCoBasicCfg(CoBasicCfg)), 0)
  assert.equal(getCoMaxEnergy(makeBaseCoBasicCfg(CoBasicCfg, { zoneExpansionEnergyList: [30, 60] })), 60)
  assert.equal(getCoMaxEnergy(makeBaseCoBasicCfg(CoBasicCfg, { powerEnergy: 50 })), 50)
  assert.equal(getCoMaxEnergy(makeBaseCoBasicCfg(CoBasicCfg, { superPowerEnergy: 100 })), 100)
  assert.equal(getCoMaxEnergy(makeBaseCoBasicCfg(CoBasicCfg, { powerEnergy: 0, superPowerEnergy: 0 })), 0)
  assert.equal(getCoMaxEnergy(makeBaseCoBasicCfg(CoBasicCfg, { powerEnergy: 50, superPowerEnergy: 100 })), 100)
  assert.equal(getCoMaxEnergy(makeBaseCoBasicCfg(CoBasicCfg, { zoneExpansionEnergyList: [30, 80], powerEnergy: 40, superPowerEnergy: 60 })), 80)
})

test('Player energy getters, scaling, and checkCanUseCoSkill handle 0, absent, negative, and scaled energy', async () => {
  const { CoBasicCfg, SerialPlayer, internal } = await runtime
  const { Player } = internal.Players_Player
  const { SkillTypeId } = internal.CoSkills_Constants

  const coMap = new Map([
    [1, makeBaseCoBasicCfg(CoBasicCfg, {
      coId: 1,
      powerEnergy: 0,
      superPowerEnergy: 120,
      coEnergyRequirementParams: [20, 2],
      powerSkillIds: [101],
      superPowerSkillIds: [201],
    })],
    [2, makeBaseCoBasicCfg(CoBasicCfg, {
      coId: 2,
      superPowerEnergy: 0,
      powerSkillIds: [],
      superPowerSkillIds: [202],
    })],
    [3, makeBaseCoBasicCfg(CoBasicCfg, {
      coId: 3,
      powerEnergy: 30000,
      superPowerEnergy: 60000,
      coEnergyRequirementParams: [20, 2],
      powerSkillIds: [103],
      superPowerSkillIds: [203],
    })],
    [4, makeBaseCoBasicCfg(CoBasicCfg, {
      coId: 4,
      powerEnergy: -1,
      superPowerEnergy: -5,
    })],
  ])
  const war = makeFakeWar(coMap)
  const gcData = war.getGcData()

  // CO 1: powerEnergy = 0 is activatable at 0 current energy
  const p1 = new Player()
  p1.init(makeSerialPlayer(SerialPlayer, { coId: 1, coCurrentEnergy: 0, coPowerActivatedCount: 1 }), gcData, false)
  p1.startRunning(war)
  assert.equal(p1.getCoPowerEnergy(), 0)
  assert.equal(p1.getCoSuperPowerEnergy(), 144)
  assert.equal(p1.getCoMaxEnergy(), 144)
  assert.equal(p1.checkCanUseCoSkill(SkillTypeId.Power), true)
  assert.equal(p1.checkCanUseCoSkill(SkillTypeId.SuperPower), false)

  // CO 2: powerEnergy absent -> null and not usable; superPowerEnergy = 0 -> 0 and usable
  const p2 = new Player()
  p2.init(makeSerialPlayer(SerialPlayer, { coId: 2, coCurrentEnergy: 0 }), gcData, false)
  p2.startRunning(war)
  assert.equal(p2.getCoPowerEnergy(), null)
  assert.equal(p2.getCoSuperPowerEnergy(), 0)
  assert.equal(p2.checkCanUseCoSkill(SkillTypeId.Power), false)
  assert.equal(p2.checkCanUseCoSkill(SkillTypeId.SuperPower), true)

  // CO 3: scaling with coPowerActivatedCount capped by coEnergyRequirementParams[1]
  const p3 = new Player()
  p3.init(makeSerialPlayer(SerialPlayer, { coId: 3, coCurrentEnergy: 42000, coPowerActivatedCount: 3 }), gcData, false)
  p3.startRunning(war)
  assert.equal(p3.getCoPowerEnergy(), 42000)
  assert.equal(p3.getCoSuperPowerEnergy(), 84000)
  assert.equal(p3.getCoMaxEnergy(), 84000)
  assert.equal(p3.checkCanUseCoSkill(SkillTypeId.Power), true)
  assert.equal(p3.checkCanUseCoSkill(SkillTypeId.SuperPower), false)

  // CO 4: defensive negative guard returns null
  const p4 = new Player()
  p4.init(makeSerialPlayer(SerialPlayer, { coId: 4, coCurrentEnergy: 100 }), gcData, false)
  p4.startRunning(war)
  assert.equal(p4.getCoPowerEnergy(), null)
  assert.equal(p4.getCoSuperPowerEnergy(), null)
  assert.equal(p4.checkCanUseCoSkill(SkillTypeId.Power), false)
  assert.equal(p4.checkCanUseCoSkill(SkillTypeId.SuperPower), false)
})

test('Generated FullConfig*.bin files satisfy powerEnergy/superPowerEnergy invariants and spot checks', async () => {
  const { FullConfig } = await runtime

  const configFiles = [
    'FullConfigA0000000.bin',
    'FullConfigB0000000.bin',
    'FullConfigB0000001.bin',
    'FullConfigB0000002.bin',
    'FullConfigB0000003.bin',
    'FullConfigC0000000.bin',
    'FullConfigD0000000.bin',
  ]

  const decodedByFile = new Map()
  for (const file of configFiles) {
    const bytes = readGameConfigBytes(file)
    const cfg = FullConfig.decode(bytes)
    const coById = new Map()
    for (const co of cfg.getCoBasic()) {
      const pe = co.getPowerEnergy()
      const spe = co.getSuperPowerEnergy()
      if (pe != null) {
        assert.ok(pe >= 0, `${file} coId=${co.getCoId()} negative powerEnergy: ${pe}`)
      }
      if (spe != null) {
        assert.ok(spe >= 0, `${file} coId=${co.getCoId()} negative superPowerEnergy: ${spe}`)
      }
      if (pe != null && spe != null) {
        assert.ok(pe <= spe, `${file} coId=${co.getCoId()} powerEnergy (${pe}) > superPowerEnergy (${spe})`)
      }
      if (co.getPowerSkillIds().length > 0) {
        assert.ok(pe != null && pe >= 0, `${file} coId=${co.getCoId()} has powerSkillIds without powerEnergy`)
      }
      if (co.getSuperPowerSkillIds().length > 0) {
        assert.ok(spe != null && spe >= 0, `${file} coId=${co.getCoId()} has superPowerSkillIds without superPowerEnergy`)
      }
      coById.set(co.getCoId(), co)
    }
    decodedByFile.set(file, coById)
  }

  // Spot checks across Legacy, Test, and Trilogy
  const aNoCo = decodedByFile.get('FullConfigA0000000.bin').get(0)
  assert.equal(aNoCo.getPowerEnergy(), undefined)
  assert.equal(aNoCo.getSuperPowerEnergy(), undefined)

  const bWill = decodedByFile.get('FullConfigB0000000.bin').get(1000)
  assert.equal(bWill.getPowerEnergy(), 0)
  assert.equal(bWill.getSuperPowerEnergy(), 120)

  const bForsythe = decodedByFile.get('FullConfigB0000000.bin').get(4000)
  assert.equal(bForsythe.getPowerEnergy(), undefined)
  assert.equal(bForsythe.getSuperPowerEnergy(), 0)

  const dSturm = decodedByFile.get('FullConfigD0000000.bin').get(43000)
  assert.equal(dSturm.getPowerEnergy(), undefined)
  assert.equal(dSturm.getSuperPowerEnergy(), 100000)
})
