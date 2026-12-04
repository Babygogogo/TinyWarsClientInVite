import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'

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
      checkIsSameSet: (a, b) => a.size === b.size && [...a].every(v => b.has(v)),
      pickRandomElement: arr => arr[0],
    },
    GridMarks_Utils: {},
    CoSkills_Utils_Persistent_SelfUnitCost: { getTotalMultiplier: () => 1 },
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

test('CoSkills_Utils_Common.getPowerSkillTargetsCount and getPowerSkillTargetsRadius resolve across skill groups', async () => {
  const { CoBasicCfg, CoSkillCfg, internal } = await runtime
  const { getPowerSkillTargetsCount, getPowerSkillTargetsRadius } = internal.CoSkills_Utils_Common
  const { SkillTypeId } = internal.CoSkills_Constants

  const skillMap = new Map([
    [59000101, CoSkillCfg.fromJson({ skillId: 59000101 })],
    [59000201, CoSkillCfg.fromJson({ skillId: 59000201, targetsCount: 1, targetRadius: 2 })],
    [59000202, CoSkillCfg.fromJson({ skillId: 59000202 })],
    [59000203, CoSkillCfg.fromJson({ skillId: 59000203 })],
    [70000101, CoSkillCfg.fromJson({ skillId: 70000101, targetsCount: 0, targetRadius: 5 })],
  ])
  const gameConfig = { getCoSkillCfg: id => skillMap.get(id) ?? null }

  const cyrus = makeBaseCoBasicCfg(CoBasicCfg, {
    coId: 59000,
    powerSkillIds: [59000101],
    superPowerSkillIds: [59000201, 59000202, 59000203],
  })
  assert.equal(getPowerSkillTargetsCount(gameConfig, cyrus, SkillTypeId.Power), 0)
  assert.equal(getPowerSkillTargetsRadius(gameConfig, cyrus, SkillTypeId.Power), 0)
  assert.equal(getPowerSkillTargetsCount(gameConfig, cyrus, SkillTypeId.SuperPower), 1)
  assert.equal(getPowerSkillTargetsRadius(gameConfig, cyrus, SkillTypeId.SuperPower), 2)

  // Radius is ignored when targetsCount <= 0
  const zeroTargetCo = makeBaseCoBasicCfg(CoBasicCfg, {
    coId: 70000,
    powerSkillIds: [70000101],
  })
  assert.equal(getPowerSkillTargetsCount(gameConfig, zeroTargetCo, SkillTypeId.Power), 0)
  assert.equal(getPowerSkillTargetsRadius(gameConfig, zeroTargetCo, SkillTypeId.Power), 0)

  assert.throws(() => getPowerSkillTargetsCount(gameConfig, cyrus, SkillTypeId.Passive))
  assert.throws(() => getPowerSkillTargetsRadius(gameConfig, cyrus, SkillTypeId.Passive))
})

test('Player.checkCanUseCoSkill enforces targetsCount <= map gridsCount', async () => {
  const { CoBasicCfg, CoSkillCfg, SerialPlayer, internal } = await runtime
  const { Player } = internal.Players_Player
  const { SkillTypeId } = internal.CoSkills_Constants

  const skillMap = new Map([
    [101, CoSkillCfg.fromJson({ skillId: 101, targetsCount: 3, targetRadius: 1 })],
  ])
  const coMap = new Map([
    [1, makeBaseCoBasicCfg(CoBasicCfg, {
      coId: 1,
      powerEnergy: 10,
      powerSkillIds: [101],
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
})

test('All generated FullConfig*.bin files preserve migrated targetsCount/targetRadius invariants', async () => {
  const { FullConfig, internal } = await runtime
  const { getPowerSkillTargetsCount, getPowerSkillTargetsRadius } = internal.CoSkills_Utils_Common
  const { SkillTypeId } = internal.CoSkills_Constants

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
    const bytes = readFileSync(new URL(`../src/assets/resource/config/${file}`, import.meta.url))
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
      for (const [label, ids] of [['power', co.getPowerSkillIds()], ['superPower', co.getSuperPowerSkillIds()]]) {
        const withTargets = ids.filter(sid => (skillById.get(sid)?.getTargetsCount() ?? 0) > 0)
        assert.ok(withTargets.length <= 1, `${file} coId=${co.getCoId()} ${label} has ${withTargets.length} skills with targetsCount > 0`)
      }

      if (co.getCoId() === 59000) {
        assert.equal(getPowerSkillTargetsCount(gameConfig, co, SkillTypeId.Power), 0, `${file} Cyrus power count`)
        assert.equal(getPowerSkillTargetsRadius(gameConfig, co, SkillTypeId.Power), 0, `${file} Cyrus power radius`)
        assert.equal(getPowerSkillTargetsCount(gameConfig, co, SkillTypeId.SuperPower), 1, `${file} Cyrus superPower count`)
        assert.equal(getPowerSkillTargetsRadius(gameConfig, co, SkillTypeId.SuperPower), 2, `${file} Cyrus superPower radius`)
        const sk59000201 = skillById.get(59000201)
        assert.equal(sk59000201?.getTargetsCount(), 1)
        assert.equal(sk59000201?.getTargetRadius(), 2)
      } else {
        assert.equal(getPowerSkillTargetsCount(gameConfig, co, SkillTypeId.Power), 0, `${file} coId=${co.getCoId()} power count`)
        assert.equal(getPowerSkillTargetsRadius(gameConfig, co, SkillTypeId.Power), 0, `${file} coId=${co.getCoId()} power radius`)
        assert.equal(getPowerSkillTargetsCount(gameConfig, co, SkillTypeId.SuperPower), 0, `${file} coId=${co.getCoId()} superPower count`)
        assert.equal(getPowerSkillTargetsRadius(gameConfig, co, SkillTypeId.SuperPower), 0, `${file} coId=${co.getCoId()} superPower radius`)
      }
    }
  }
})
