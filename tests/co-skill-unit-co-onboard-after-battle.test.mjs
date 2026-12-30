import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'
import { readGameConfigBytes } from './helpers/load-game-config.mjs'

const runtime = (async () => {
  const filename = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/CoSkillCfg.ts', import.meta.url))
  const module = await loadModules(filename)
  const proto = {}
  for (const name of [
    'Config/CoSkillCfg',
    'Config/FullConfig',
    'Config/CoSkillCfg/InstantMisc',
    'Config/CoSkillCfg/InstantMisc/AfterBattle',
    'Config/CoSkillCfg/InstantMisc/AfterBattle/Conditions',
    'Config/CoSkillCfg/InstantMisc/AfterBattle/UnitCoOnboard',
    'Config/CoSkillCfg/InstantMisc/AfterBattle/UnitPromotion',
    'Structure/BattleDamageInfo',
    'WarSerialization/SerialPlayer',
    'WarSerialization/TalentDrawTicket',
    'WarSerialization/WsUnitStatistics',
  ]) {
    Object.assign(proto, await module(fileURLToPath(new URL(`../src/proto/schema/CommonProto/${name}.ts`, import.meta.url))))
  }

  const AreaTypeId = {
    Zone: 0,
    OnMap: 1,
    Halo: 2,
  }

  function makeGridIndex(x, y) {
    return {
      getX: () => x,
      getY: () => y,
      getGridId: mapSize => y * mapSize.width + x,
      getDistance(other) {
        return Math.abs(x - other.getX()) + Math.abs(y - other.getY())
      },
      getMinDistance(list) {
        let minDistance = Number.MAX_SAFE_INTEGER
        for (const other of list) {
          const distance = this.getDistance(other)
          if (distance < minDistance) minDistance = distance
        }
        return minDistance
      },
      checkIsInsideCoSkillArea({ coSkillAreaType, getCoGridIndexArrayOnMap, coZoneRadius }) {
        if (coSkillAreaType === AreaTypeId.Halo) {
          return true
        }
        if (coSkillAreaType === AreaTypeId.OnMap) {
          return getCoGridIndexArrayOnMap().length > 0
        }
        if (coSkillAreaType === AreaTypeId.Zone) {
          return this.getMinDistance(getCoGridIndexArrayOnMap()) <= coZoneRadius
        }
        throw new Error(`Invalid coSkillAreaType: ${coSkillAreaType}`)
      },
    }
  }

  const internal = {
    Utils_ClientErrorCode: {
      ClientErrorCode: {
        Helpers_GetValueInRange_00: 1,
      },
    },
    Helpers_Misc: {
      getExisted: value => {
        if (value == null) throw new Error('Expected existed value')
        return value
      },
      newError: message => new Error(message),
    },
    Helpers_Collection: {},
    Helpers_Team: { encodeTeamIndex: () => 0 },
    GridMarks_Utils: {},
    Notifications_Dispatcher: { dispatch() {} },
    Users_Model: {},
    Players_Utils_Common: {},
    CoSkills_Utils_Common: {},
    CoSkills_Utils_Persistent_SelfUnitPermanentAttributes_Cost: { getTotalMultiplier: () => 1, getTotalOffset: () => 0 },
    CoSkills_Utils_InstantMisc_AfterBattle_SelfFund: { getTotalOffset: () => 0 },
    AuxiliaryTypes_ChangedThingsForWarOperation: {
      ChangedThingsForWarOperation: class {
        units = new Set()
        addUnit(unit) { this.units.add(unit) }
        addPlayer() {}
        addTile() {}
      },
    },
    AuxiliaryTypes_GridIndex: {
      GridIndex: {
        convertGridIndex: raw => raw ?? null,
      },
    },
    Destructions_Utils: { destroyUnitOnMapForWarDamageCalculator() {} },
    Visibilities_Utils: { getObserverTeamIndexListForUnitOnMap: () => null },
    Units_Constants: {
      Hp: { Normalizer: 10 },
      WeaponTypeId: { Primary: 0, Secondary: 1 },
    },
  }

  function loadSource(relativePath) {
    const code = ts.transpileModule(
      readFileSync(new URL(relativePath, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const context = {
      exports: {},
      require: specifier => {
        if (specifier.endsWith('/internal.ts')) return internal
        assert.match(specifier, /\/proto\//)
        return proto
      },
    }
    vm.runInNewContext(code, context)
    return context.exports
  }

  for (const [name, filename] of Object.entries({
    Numbers_Constants: '../src/numbers/Constants.ts',
    Numbers_Utils: '../src/numbers/Utils.ts',
    Cos_Constants: '../src/cos/Constants.ts',
    Cos_Utils: '../src/cos/Utils.ts',
    CoSkills_Constants: '../src/coSkills/Constants.ts',
    CoSkills_Types: '../src/coSkills/Types.ts',
    CoSkills_Utils_Persistent_SelfCoEnergy: '../src/coSkills/utils/persistent/SelfCoEnergy.ts',
    CoSkills_Utils_InstantMisc_AfterBattle_Conditions: '../src/coSkills/utils/instantMisc/afterBattle/Conditions.ts',
    CoSkills_Utils_InstantMisc_AfterBattle_UnitPromotion: '../src/coSkills/utils/instantMisc/afterBattle/UnitPromotion.ts',
    CoSkills_Utils_InstantMisc_AfterBattle_UnitCoOnboard: '../src/coSkills/utils/instantMisc/afterBattle/UnitCoOnboard.ts',
    DamageCalculators_Constants: '../src/damageCalculators/Constants.ts',
    Players_Constants: '../src/players/Constants.ts',
    Players_Player: '../src/players/Player.ts',
    Units_Utils_Common: '../src/units/utils/Common.ts',
    AuxiliaryTypes_BattleInfo: '../src/auxiliaryTypes/BattleInfo.ts',
    DamageCalculators_Utils: '../src/damageCalculators/Utils.ts',
  })) {
    internal[name] = loadSource(filename)
  }

  return {
    proto,
    internal,
    CoSkillCfg: proto.CoSkillCfg,
    FullConfig: proto.FullConfig,
    AreaTypeId,
    makeGridIndex,
    unitCoOnboardHelper: internal.CoSkills_Utils_InstantMisc_AfterBattle_UnitCoOnboard,
  }
})()

test('InstantMisc.AfterBattle.UnitCoOnboard round trips explicit 0, positive value, and unset', async () => {
  const { CoSkillCfg } = await runtime

  const zeroCfg = CoSkillCfg.fromJson({
    skillId: 1,
    instantMisc: {
      afterBattle: {
        conditions: {
          coSkillAreaTypeId: 2,
          unitCategoryId: 1,
        },
        unitCoOnboard: {
          conMinPromotionOnKill: 0,
        },
      },
    },
  }).clone().getInstantMisc().getAfterBattle()

  assert.equal(zeroCfg.getUnitCoOnboard().checkHasConMinPromotionOnKill(), true)
  assert.equal(zeroCfg.getUnitCoOnboard().getConMinPromotionOnKill(), 0)
  assert.deepEqual(JSON.parse(JSON.stringify(zeroCfg.toJson())), {
    conditions: {
      coSkillAreaTypeId: 2,
      unitCategoryId: 1,
    },
    unitCoOnboard: {
      conMinPromotionOnKill: 0,
    },
  })

  const threeCfg = CoSkillCfg.fromJson({
    skillId: 2,
    instantMisc: {
      afterBattle: {
        conditions: { coSkillAreaTypeId: 0, unitCategoryId: 1 },
        unitCoOnboard: { conMinPromotionOnKill: 3 },
      },
    },
  }).clone().getInstantMisc().getAfterBattle()

  assert.equal(threeCfg.getUnitCoOnboard().checkHasConMinPromotionOnKill(), true)
  assert.equal(threeCfg.getUnitCoOnboard().getConMinPromotionOnKill(), 3)

  const emptyCfg = CoSkillCfg.fromJson({
    skillId: 3,
    instantMisc: {
      afterBattle: {
        conditions: { coSkillAreaTypeId: 2, unitCategoryId: 1 },
        unitCoOnboard: {},
      },
    },
  }).clone().getInstantMisc().getAfterBattle()

  assert.equal(emptyCfg.getUnitCoOnboard().checkHasConMinPromotionOnKill(), false)
  assert.equal(emptyCfg.getUnitCoOnboard().getConMinPromotionOnKill(), undefined)
})

test('AfterBattle.UnitCoOnboard.checkCanCoOnboard validates promotion threshold, kill flag, area, category, and missing fields', async () => {
  const { CoSkillCfg, AreaTypeId, makeGridIndex, unitCoOnboardHelper } = await runtime
  const gameConfig = {
    checkIsUnitTypeInCategory: (unitTypeId, categoryId) => {
      if (categoryId === 1) return true
      if (categoryId === 0) return false
      return categoryId === 7 && unitTypeId === 101
    },
  }
  const coGrid = makeGridIndex(0, 0)
  const insideCozGrid = makeGridIndex(1, 1)
  const outsideCozGrid = makeGridIndex(5, 5)

  const zoneCfg = CoSkillCfg.fromJson({
    skillId: 1,
    instantMisc: {
      afterBattle: {
        conditions: {
          coSkillAreaTypeId: AreaTypeId.Zone,
          unitCategoryId: 7,
        },
        unitCoOnboard: {
          conMinPromotionOnKill: 2,
        },
      },
    },
  }).getInstantMisc().getAfterBattle()

  assert.equal(unitCoOnboardHelper.checkCanCoOnboard({
    cfg: zoneCfg,
    gameConfig,
    unitTypeId: 101,
    unitPromotion: 1,
    isCoOnboard: false,
    gridIndex: insideCozGrid,
    coZoneRadius: 2,
    getCoGridIndexArrayOnMap: () => [coGrid],
    isTargetKilled: true,
  }), false)

  assert.equal(unitCoOnboardHelper.checkCanCoOnboard({
    cfg: zoneCfg,
    gameConfig,
    unitTypeId: 101,
    unitPromotion: 2,
    isCoOnboard: false,
    gridIndex: insideCozGrid,
    coZoneRadius: 2,
    getCoGridIndexArrayOnMap: () => [coGrid],
    isTargetKilled: true,
  }), true)

  assert.equal(unitCoOnboardHelper.checkCanCoOnboard({
    cfg: zoneCfg,
    gameConfig,
    unitTypeId: 101,
    unitPromotion: 3,
    isCoOnboard: false,
    gridIndex: insideCozGrid,
    coZoneRadius: 2,
    getCoGridIndexArrayOnMap: () => [coGrid],
    isTargetKilled: false,
  }), false)

  assert.equal(unitCoOnboardHelper.checkCanCoOnboard({
    cfg: zoneCfg,
    gameConfig,
    unitTypeId: 101,
    unitPromotion: 3,
    isCoOnboard: false,
    gridIndex: outsideCozGrid,
    coZoneRadius: 2,
    getCoGridIndexArrayOnMap: () => [coGrid],
    isTargetKilled: true,
  }), false)

  assert.equal(unitCoOnboardHelper.checkCanCoOnboard({
    cfg: zoneCfg,
    gameConfig,
    unitTypeId: 202,
    unitPromotion: 3,
    isCoOnboard: false,
    gridIndex: insideCozGrid,
    coZoneRadius: 2,
    getCoGridIndexArrayOnMap: () => [coGrid],
    isTargetKilled: true,
  }), false)

  const zeroHaloCfg = CoSkillCfg.fromJson({
    skillId: 2,
    instantMisc: {
      afterBattle: {
        conditions: { coSkillAreaTypeId: AreaTypeId.Halo, unitCategoryId: 1 },
        unitCoOnboard: { conMinPromotionOnKill: 0 },
      },
    },
  }).getInstantMisc().getAfterBattle()

  assert.equal(unitCoOnboardHelper.checkCanCoOnboard({
    cfg: zeroHaloCfg,
    gameConfig,
    unitTypeId: 202,
    unitPromotion: 0,
    isCoOnboard: false,
    gridIndex: outsideCozGrid,
    coZoneRadius: 0,
    getCoGridIndexArrayOnMap: () => [],
    isTargetKilled: true,
  }), true)

  const onMapCfg = CoSkillCfg.fromJson({
    skillId: 3,
    instantMisc: {
      afterBattle: {
        conditions: { coSkillAreaTypeId: AreaTypeId.OnMap, unitCategoryId: 1 },
        unitCoOnboard: { conMinPromotionOnKill: 0 },
      },
    },
  }).getInstantMisc().getAfterBattle()

  assert.equal(unitCoOnboardHelper.checkCanCoOnboard({
    cfg: onMapCfg,
    gameConfig,
    unitTypeId: 202,
    unitPromotion: 0,
    isCoOnboard: false,
    gridIndex: outsideCozGrid,
    coZoneRadius: 0,
    getCoGridIndexArrayOnMap: () => [],
    isTargetKilled: true,
  }), false)

  assert.equal(unitCoOnboardHelper.checkCanCoOnboard({
    cfg: onMapCfg,
    gameConfig,
    unitTypeId: 202,
    unitPromotion: 0,
    isCoOnboard: false,
    gridIndex: outsideCozGrid,
    coZoneRadius: 0,
    getCoGridIndexArrayOnMap: () => [coGrid],
    isTargetKilled: true,
  }), true)

  for (const badCfg of [
    null,
    CoSkillCfg.fromJson({
      skillId: 4,
      instantMisc: {
        afterBattle: {
          conditions: { coSkillAreaTypeId: AreaTypeId.Halo, unitCategoryId: 1 },
        },
      },
    }).getInstantMisc().getAfterBattle(),
    CoSkillCfg.fromJson({
      skillId: 5,
      instantMisc: {
        afterBattle: {
          conditions: { coSkillAreaTypeId: AreaTypeId.Halo, unitCategoryId: 1 },
          unitCoOnboard: {},
        },
      },
    }).getInstantMisc().getAfterBattle(),
    CoSkillCfg.fromJson({
      skillId: 6,
      instantMisc: {
        afterBattle: {
          unitCoOnboard: { conMinPromotionOnKill: 0 },
        },
      },
    }).getInstantMisc().getAfterBattle(),
  ]) {
    assert.equal(unitCoOnboardHelper.checkCanCoOnboard({
      cfg: badCfg,
      gameConfig,
      unitTypeId: 101,
      unitPromotion: 3,
      isCoOnboard: false,
      gridIndex: insideCozGrid,
      coZoneRadius: 2,
      getCoGridIndexArrayOnMap: () => [coGrid],
      isTargetKilled: true,
    }), false)
  }
})

test('DamageCalculators_Utils handles pre-battle promotion check, kill/non-kill, no normal-boarding side effects, counter-attack, and preview restoration', async () => {
  const { proto, internal, AreaTypeId, makeGridIndex } = await runtime
  const { DamageCalculators_Constants, DamageCalculators_Utils, Cos_Constants } = internal

  const skillMap = new Map([
    [1, proto.CoSkillCfg.fromJson({
      skillId: 1,
      instantMisc: {
        afterBattle: {
          conditions: { coSkillAreaTypeId: AreaTypeId.Halo, unitCategoryId: 1 },
          unitCoOnboard: { conMinPromotionOnKill: 3 },
        },
      },
    })],
    [2, proto.CoSkillCfg.fromJson({
      skillId: 2,
      instantMisc: {
        afterBattle: {
          conditions: { coSkillAreaTypeId: AreaTypeId.Halo, unitCategoryId: 1 },
          unitPromotion: { offsetFromKill: 1 },
        },
      },
    })],
  ])

  const gcData = {
    getSystemCfg: () => ({
      getDamageFormulaTypeId: () => DamageCalculators_Constants.DamageFormulaTypeId.Dor,
      getCanUnitGetPromotionAfterDestroyingUnit: () => true,
    }),
    getCoSkillCfg: skillId => skillMap.get(skillId) ?? null,
    checkIsUnitTypeInCategory: (_unitType, categoryId) => categoryId === 1,
    getDorEnergyGainRateForAttacker: () => 2,
    getDorEnergyGainRateForDefender: () => 2,
    getTrilogyEnergyGainRateForAttacker: () => 50,
    getTrilogyEnergyGainRateForDefender: () => 100,
  }

  function createHarness({
    attackerPromotion = 0,
    attackerIsCoOnboard = false,
    attackerBaseDamage = 100,
    attackerSkills = [1],
    attackerHp = 100,
    defenderPromotion = 0,
    defenderIsCoOnboard = false,
    defenderBaseDamage = 100,
    defenderSkills = [],
    defenderHp = 100,
    existingCoUnits = [101, 102],
  }) {
    const grid1 = makeGridIndex(1, 1)
    const grid2 = makeGridIndex(2, 1)
    const sideEffects = {
      fundCalls: 0,
      energyCalls: 0,
      maxBoardChecks: 0,
    }

    const makePlayer = (playerIndex, skills) => ({
      getPlayerIndex: () => playerIndex,
      getCoCurrentSkills: () => skills,
      getCoZoneRadius: () => 2,
      getCoGridIndexListOnMap: () => [],
      checkIsInCoZone: () => false,
      getCoEnergyType: () => Cos_Constants.CoEnergyType.Dor,
      checkCanGetEnergyWithBattle: () => false,
      checkIsNeutral: () => false,
      getAliveState: () => 0,
      setAliveState() {},
      getCoMaxBoardCount: () => { sideEffects.maxBoardChecks++; return 0 },
      addAndValidateFund() { sideEffects.fundCalls++ },
      addAndValidateCoCurrentEnergy() { sideEffects.energyCalls++ },
      init() {},
      serialize: () => ({ playerIndex }),
    })

    const attackerPlayer = makePlayer(1, attackerSkills)
    const defenderPlayer = makePlayer(2, defenderSkills)

    const makeUnit = ({ unitId, player, playerIndex, grid, hp, promotion, isCoOnboard, baseDamage }) => {
      const unit = {
        _hp: hp,
        _promotion: promotion,
        _isCoOnboard: isCoOnboard,
        getUnitId: () => unitId,
        getPlayer: () => player,
        getPlayerIndex: () => playerIndex,
        getTeamIndex: () => playerIndex,
        getUnitTypeId: () => 1,
        getGridIndex: () => grid,
        setGridIndex() {},
        getLoaderUnitId: () => null,
        setLoaderUnitId() {},
        getCurrentHp() { return this._hp },
        setCurrentHp(v) { this._hp = v },
        getNormalizedMaxHp: () => 10,
        getProductionFinalCost: () => 1000,
        getArmorType: () => 1,
        getBaseDamage: () => baseDamage,
        getCfgBaseDamage: () => null,
        getPrimaryWeaponCurrentAmmo: () => null,
        getMinAttackRange: () => 1,
        getFinalMaxAttackRange: () => 1,
        getFinalCanAttackAfterMoving: () => true,
        getIsDiving: () => false,
        getIsCoOnboard() { return this._isCoOnboard },
        setIsCoOnboard(v) { this._isCoOnboard = v },
        checkCanCounterAttackByCo: () => true,
        checkCanBeCounterAttackedByCo: () => true,
        getPromotionAttackBonus: () => 0,
        getPromotionDefenseBonus: () => 0,
        getAttackModifierByWeather: () => 0,
        getAttackModifierByCo: () => 0,
        getDefenseModifierByCo: () => 0,
        getEffectiveOffensePierce: () => [0, 0, 0, 0, 0, 0],
        getLuckLimitModifierByCo: () => ({ lower: 0, upper: 0 }),
        checkIsArmorAffectByLuck: () => false,
        getCurrentPromotion() { return this._promotion },
        addAndReviseCurrentPromotion(offset) { this._promotion = Math.min(3, Math.max(0, this._promotion + offset)) },
        getTemplateCfg: () => ({ getEnergyPerNormalizedHp: () => 0, getDiveCfg: () => null }),
        getGcData: () => gcData,
        serialize() { return { hp: this._hp, promotion: this._promotion, isCoOnboard: this._isCoOnboard } },
        init(data) {
          this._hp = data.hp
          this._promotion = data.promotion
          this._isCoOnboard = data.isCoOnboard
        },
        flushDataToView() {},
      }
      return unit
    }

    const unit1 = makeUnit({
      unitId: 1,
      player: attackerPlayer,
      playerIndex: 1,
      grid: grid1,
      hp: attackerHp,
      promotion: attackerPromotion,
      isCoOnboard: attackerIsCoOnboard,
      baseDamage: attackerBaseDamage,
    })
    const unit2 = makeUnit({
      unitId: 2,
      player: defenderPlayer,
      playerIndex: 2,
      grid: grid2,
      hp: defenderHp,
      promotion: defenderPromotion,
      isCoOnboard: defenderIsCoOnboard,
      baseDamage: defenderBaseDamage,
    })

    const unitMap = {
      getUnit: (g, lid) => (g === grid1 && lid == null ? unit1 : null),
      getUnitById: id => (id === 1 ? unit1 : id === 2 ? unit2 : null),
      getUnitOnMap: g => (g === grid2 ? unit2 : g === grid1 ? unit1 : null),
      setUnitOnMap() {},
      deleteUnitOnMap() {},
      getAllCoUnits: () => existingCoUnits,
      checkHasUnitForPlayer: () => true,
    }

    const war = {
      getGcData: () => gcData,
      getUnitMap: () => unitMap,
      getPlayerManager: () => ({
        getPlayer: idx => (idx === 1 ? attackerPlayer : defenderPlayer),
      }),
      getTileMap: () => ({
        getMapSize: () => ({ width: 10, height: 10 }),
        getTile: () => ({ getDefenseAmountForUnit: () => 0 }),
        getTotalGlobalAttackBonus: () => 0,
        getTotalGlobalDefenseBonus: () => 0,
      }),
      getCommonSettingManager: () => ({
        getPlayerRule: () => ({
          getLuckLowerLimit: () => 0,
          getLuckUpperLimit: () => 0,
          getAttackPowerModifier: () => 0,
          getDefenseModifier: () => 0,
        }),
      }),
      getWarEventManager: () => ({
        getOpaLuckLowerLimitModifier: () => 0,
        getOpaLuckUpperLimitModifier: () => 0,
        getOpaAttackPowerModifier: () => 0,
        getOpaDefenseModifier: () => 0,
      }),
      getRandomNumberManager: () => ({ getAndTickNextNumber: () => 0 }),
      getWarStatisticsManager: () => ({ addUnitStatistics() {} }),
    }

    return { war, grid1, grid2, unit1, unit2, sideEffects }
  }

  // 1. Pre-battle promotion 2 + kill (even though kill raises promotion to 3) -> does NOT become CO onboard
  {
    const { war, grid1, grid2, unit1, sideEffects } = createHarness({
      attackerPromotion: 2,
      attackerSkills: [1, 2],
    })
    const battleInfo = DamageCalculators_Utils.runBattleForAttackUnit({
      war,
      movePath1: [grid1],
      launchUnitId1: null,
      maxAttackRange1: 1,
      canAttackAfterMoving1: true,
      gridIndex2: grid2,
      maxAttackRange2: 1,
      canAttackAfterMoving2: true,
    })
    assert.equal(unit1.getCurrentPromotion(), 3)
    assert.equal(unit1.getIsCoOnboard(), false)
    assert.equal(battleInfo.changedThings.units.has(unit1), true) // from promotion
    assert.equal(sideEffects.fundCalls, 0)
    assert.equal(sideEffects.energyCalls, 0)
    assert.equal(sideEffects.maxBoardChecks, 0)
  }

  // 2. Pre-battle promotion 3 + kill -> becomes CO onboard without fund/energy/maxBoardCount checks
  {
    const { war, grid1, grid2, unit1, sideEffects } = createHarness({
      attackerPromotion: 3,
      attackerSkills: [1],
    })
    const battleInfo = DamageCalculators_Utils.runBattleForAttackUnit({
      war,
      movePath1: [grid1],
      launchUnitId1: null,
      maxAttackRange1: 1,
      canAttackAfterMoving1: true,
      gridIndex2: grid2,
      maxAttackRange2: 1,
      canAttackAfterMoving2: true,
    })
    assert.equal(unit1.getIsCoOnboard(), true)
    assert.equal(battleInfo.changedThings.units.has(unit1), true)
    assert.equal(sideEffects.fundCalls, 0)
    assert.equal(sideEffects.energyCalls, 0)
    assert.equal(sideEffects.maxBoardChecks, 0)
  }

  // 3. Pre-battle promotion 3 + non-kill -> does NOT become CO onboard
  {
    const { war, grid1, grid2, unit1 } = createHarness({
      attackerPromotion: 3,
      attackerBaseDamage: 50,
      defenderBaseDamage: 0,
      attackerSkills: [1],
    })
    const battleInfo = DamageCalculators_Utils.runBattleForAttackUnit({
      war,
      movePath1: [grid1],
      launchUnitId1: null,
      maxAttackRange1: 1,
      canAttackAfterMoving1: true,
      gridIndex2: grid2,
      maxAttackRange2: 1,
      canAttackAfterMoving2: true,
    })
    assert.equal(unit1.getIsCoOnboard(), false)
    assert.equal(battleInfo.changedThings.units.has(unit1), false)
  }

  // 4. Already CO onboard + kill -> remains CO onboard, no extra onboarding change needed
  {
    const { war, grid1, grid2, unit1 } = createHarness({
      attackerPromotion: 3,
      attackerIsCoOnboard: true,
      attackerSkills: [1],
    })
    DamageCalculators_Utils.runBattleForAttackUnit({
      war,
      movePath1: [grid1],
      launchUnitId1: null,
      maxAttackRange1: 1,
      canAttackAfterMoving1: true,
      gridIndex2: grid2,
      maxAttackRange2: 1,
      canAttackAfterMoving2: true,
    })
    assert.equal(unit1.getIsCoOnboard(), true)
  }

  // 5. Counter-attack kill by defender -> defender becomes CO onboard
  {
    const { war, grid1, grid2, unit1, unit2 } = createHarness({
      attackerPromotion: 0,
      attackerBaseDamage: 50,
      attackerHp: 50,
      defenderPromotion: 3,
      defenderBaseDamage: 100,
      defenderHp: 100,
      defenderSkills: [1],
    })
    const battleInfo = DamageCalculators_Utils.runBattleForAttackUnit({
      war,
      movePath1: [grid1],
      launchUnitId1: null,
      maxAttackRange1: 1,
      canAttackAfterMoving1: true,
      gridIndex2: grid2,
      maxAttackRange2: 1,
      canAttackAfterMoving2: true,
    })
    assert.equal(unit1.getCurrentHp(), 0)
    assert.equal(unit2.getIsCoOnboard(), true)
    assert.equal(battleInfo.changedThings.units.has(unit2), true)
  }

  // 6. Estimated damage preview -> restores unit1 via oldUnits, isCoOnboard stays false
  {
    const { war, grid1, grid2, unit1 } = createHarness({
      attackerPromotion: 3,
      attackerSkills: [1],
    })
    DamageCalculators_Utils.getEstimatedBattleInfo({
      war,
      movePath1: [grid1],
      launchUnitId1: null,
      gridIndex2: grid2,
      fuelConsumption: 0,
      observerTeamIndexSet: null,
      useDamagePreviewSettings: false,
      isAttackUnit: true,
    })
    assert.equal(unit1.getIsCoOnboard(), false)
  }
})

test('All 7 generated FullConfig*.bin files decode cleanly with new UnitCoOnboard schema', async () => {
  const { FullConfig } = await runtime
  for (const name of [
    'FullConfigA0000000',
    'FullConfigB0000000',
    'FullConfigB0000001',
    'FullConfigB0000002',
    'FullConfigB0000003',
    'FullConfigC0000000',
    'FullConfigD0000000',
  ]) {
    const buf = readGameConfigBytes(`${name}.bin`)
    const cfg = FullConfig.decode(buf)
    assert.ok(cfg.getCoSkill().length > 0, `${name} should decode CoSkill rows`)
  }
})
