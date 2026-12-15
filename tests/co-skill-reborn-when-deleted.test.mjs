import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const runtime = loadInternalModules().then(async module => {
  const internal = await module(fileURLToPath(new URL('../src/internal.ts', import.meta.url)))
  const schema = async filename => module(fileURLToPath(new URL(`../src/proto/schema/CommonProto/${filename}.ts`, import.meta.url)))
  return {
    internal,
    FullConfig: (await schema('Config/FullConfig')).FullConfig,
    CoSkillCfg: (await schema('Config/CoSkillCfg')).CoSkillCfg,
    SelfUnitCommonAttributes: (await schema('Config/CoSkillCfg/Persistent/SelfUnitCommonAttributes')).SelfUnitCommonAttributes,
    SerialWar: (await schema('WarSerialization/SerialWar')).SerialWar,
    WoContainer: (await schema('WarOperation/WoContainer')).WoContainer,
  }
})

function buildConfigWithRebornSkill({ FullConfig, CoSkillCfg, GameConfig, version = 'C0000000', skillId, coId, rebornNewUnitTypeId, unitCategoryId = 1 }) {
  const rawFullConfig = FullConfig.decode(
    readFileSync(new URL(`../src/assets/resource/config/FullConfig${version}.bin`, import.meta.url)),
  )
  rawFullConfig.getCoSkill().push(CoSkillCfg.fromJson({
    skillId,
    nameArray: [{ languageType: 1, text: 'RebornTest' }],
    descArray: [{ languageType: 1, text: 'RebornTest' }],
    persistent: {
      selfUnitCommonAttributes: {
        conditions: {
          coSkillAreaTypeId: 2,
          unitCategoryId,
          tileCategoryId: 1,
          weatherCategoryId: 1,
        },
        rebornWhenDeleted: {
          newUnitTypeId: rebornNewUnitTypeId,
        },
      },
    },
  }))
  const coBasicCfg = rawFullConfig.getCoBasic().find(v => v.getCoId() === coId)
  assert.ok(coBasicCfg, `Missing CO ${coId}`)
  coBasicCfg.setPassiveSkillIds([...(coBasicCfg.getPassiveSkillIds() ?? []), skillId])
  coBasicCfg.setPowerSkillIds([...(coBasicCfg.getPowerSkillIds() ?? []), skillId])
  return new GameConfig(version, rawFullConfig)
}

function createWarFixture({
  internal,
  SerialWar,
  config,
  WarClass,
  settings,
  coId,
  coEnergy = 0,
  coUsingSkillType,
  player1Fund = 1000,
  tileBaseTypeId,
  units,
  nextUnitId,
  hasFogByDefault = false,
  energyLossPctOnCoDie = 100,
}) {
  const GridIndex = internal.AuxiliaryTypes_GridIndex.GridIndex
  const grid = (x, y = 0) => new GridIndex(x, y)
  const rules = internal.PlayerRules_Utils.createDefaultPlayerRuleList(2, config)
  rules[0].setCampaignHumanCoIdArray([coId])
  rules[0].setCampaignSkinId(1)
  rules[0].setEnergyLossPctOnCoDie(energyLossPctOnCoDie)
  rules[1].setCampaignAiCoId(internal.Cos_Constants.CoId.Empty)
  rules[1].setCampaignSkinId(2)
  rules[1].setSrwAiCoId(internal.Cos_Constants.CoId.Empty)

  const players = [0, 1, 2].map(index => {
    const player = internal.MapEditor_Models_MeHelpers.createDefaultISerialPlayer(index)
    player.setUserId(index === 1 ? 123 : null)
    player.setFund(index === 1 ? player1Fund : 1000)
    if (index === 1) {
      player.setCoId(coId)
      player.setCoCurrentEnergy(coEnergy)
      if (coUsingSkillType != null) {
        player.setCoUsingSkillType(coUsingSkillType)
      }
    }
    return player.toJson()
  })

  const tiles = Array.from({ length: 20 }, (_, index) => internal.Tiles_Utils_Serialization.createDefault({
    tileBaseTypeId,
    tileObjectTypeId: 0,
    gridIndex: grid(index % 5, Math.floor(index / 5)).toProto().toJson(),
    gcData: config,
  }).toJson())

  const state = { i: 0, j: 0, S: Array.from({ length: 256 }, (_, index) => index) }
  const war = new WarClass(false)
  war.init(SerialWar.fromJson({
    ...settings,
    settingsForCommon: {
      configVersion: config.getVersion(),
      turnsLimit: internal.Turns_Constants.TurnIndex.DefaultLimit,
      warOperationsLimit: internal.WarOperations_Constants.Common.DefaultLimit,
      instanceWarRule: {
        ruleNameArray: [{ languageType: 1, text: 'Reborn test' }],
        warRuleCommonData: {
          hasFogByDefault,
          playerRuleList: rules.map(rule => rule.toJson()),
        },
        warEventFullData: {},
      },
    },
    seedRandomInitialState: state,
    seedRandomCurrentState: state,
    playerManager: { players },
    turnManager: { turnIndex: 1, playerIndex: 1, turnPhaseCode: internal.Turns_Constants.PhaseCode.Main },
    field: {
      tileMap: { tiles },
      unitMap: { nextUnitId, units },
      fogMap: { forceFogCode: internal.FogMaps_Constants.ForcedFogCode.None },
    },
  }), config)
  war.startRunning()
  return war
}

test('RebornWhenDeleted.newUnitTypeId preserves unset, 0, and positive ids across protobuf round trips', async () => {
  const { SelfUnitCommonAttributes } = await runtime
  const conditions = { coSkillAreaTypeId: 0, unitCategoryId: 1, tileCategoryId: 1, weatherCategoryId: 1 }

  const withZero = SelfUnitCommonAttributes.fromJson({ conditions, rebornWhenDeleted: { newUnitTypeId: 0 } }).clone()
  assert.equal(withZero.getRebornWhenDeleted().checkHasNewUnitTypeId(), true)
  assert.equal(withZero.getRebornWhenDeleted().getNewUnitTypeId(), 0)

  const withPositive = SelfUnitCommonAttributes.fromJson({ conditions, rebornWhenDeleted: { newUnitTypeId: 7 } }).clone()
  assert.equal(withPositive.getRebornWhenDeleted().checkHasNewUnitTypeId(), true)
  assert.equal(withPositive.getRebornWhenDeleted().getNewUnitTypeId(), 7)

  const unset = SelfUnitCommonAttributes.fromJson({ conditions, rebornWhenDeleted: {} }).clone()
  assert.equal(unset.getRebornWhenDeleted().checkHasNewUnitTypeId(), false)
  assert.equal(unset.getRebornWhenDeleted().getNewUnitTypeId(), undefined)
})

test('RebornWhenDeleted helper respects shared conditions, CO-onboard exemptions, and missing fields', async () => {
  const { internal, SelfUnitCommonAttributes } = await runtime
  const helper = internal.CoSkills_Utils_Persistent_SelfUnitCommonAttributes_RebornWhenDeleted
  const gameConfig = {
    checkIsUnitTypeInCategory: (type, category) => category === 1 || type === category,
    checkIsTileTypeInCategory: (type, category) => category === 1 || type === category,
    checkIsWeatherTypeInCategory: (type, category) => category === 1 || type === category,
  }
  const conditions = { coSkillAreaTypeId: 2, unitCategoryId: 11, tileCategoryId: 21, weatherCategoryId: 31 }
  const cfg = SelfUnitCommonAttributes.fromJson({ conditions, rebornWhenDeleted: { newUnitTypeId: 0 } })

  for (const unitTypeId of [11, 12]) {
    for (const tileTypeId of [21, 22]) {
      for (const weatherTypeId of [31, 32]) {
        for (const isCoOnboard of [false, true]) {
          for (const inside of [false, true]) {
            const gridIndex = {
              checkIsInsideCoSkillArea: args => {
                assert.equal(args.coSkillAreaType, 2)
                assert.equal(args.coZoneRadius, 3)
                return inside
              },
            }
            const categoriesMatch = unitTypeId === 11 && tileTypeId === 21 && weatherTypeId === 31
            assert.equal(
              helper.getNewUnitTypeId({
                cfg,
                gameConfig,
                unitTypeId,
                tileTypeId,
                weatherTypeId,
                isCoOnboard,
                gridIndex,
                coZoneRadius: 3,
                getCoGridIndexArrayOnMap: () => [],
              }),
              categoriesMatch && (inside || isCoOnboard) ? 0 : null,
            )
          }
        }
      }
    }
  }

  const missingFieldCfg = SelfUnitCommonAttributes.fromJson({ conditions, rebornWhenDeleted: {} })
  assert.throws(() => helper.getNewUnitTypeId({
    cfg: missingFieldCfg,
    gameConfig,
    unitTypeId: 11,
    tileTypeId: 21,
    weatherTypeId: 31,
    isCoOnboard: true,
    gridIndex: { checkIsInsideCoSkillArea: () => true },
    coZoneRadius: 3,
    getCoGridIndexArrayOnMap: () => [],
  }))
})

test('WoPlayerDeleteUnit reborns unit with Idle state, inherited HP/CO/promotion, full resources, non-diving, and HP-scaled cost diff (negative fund allowed) in both dual and unified wars', async () => {
  const { internal, FullConfig, CoSkillCfg, SerialWar, WoContainer } = await runtime
  const GridIndex = internal.AuxiliaryTypes_GridIndex.GridIndex
  const grid = (x, y = 0) => new GridIndex(x, y)

  const baseRaw = FullConfig.decode(readFileSync(new URL('../src/assets/resource/config/FullConfigC0000000.bin', import.meta.url)))
  const baseConfig = new internal.GameConfigs_GameConfig.GameConfig('C0000000', baseRaw)
  const unitTemplates = baseConfig.getAllUnitTypeArray().map(id => baseConfig.getUnitTemplateCfg(id))
  const cheapCfg = unitTemplates.find(v => v.getProductionCost() > 0 && v.getPrimaryWeaponMaxAmmo() != null)
  const expensiveCfg = unitTemplates.find(v => v.getUnitTypeId() !== cheapCfg.getUnitTypeId() && v.getProductionCost() > cheapCfg.getProductionCost() && v.getPrimaryWeaponMaxAmmo() != null)
  const diverCfg = unitTemplates.find(v => v.getDiveCfg() != null && v.getUnitTypeId() !== cheapCfg.getUnitTypeId())
  assert.ok(cheapCfg && expensiveCfg && diverCfg)

  const dorCo = baseConfig.getEnabledCoArray().find(v =>
    v.getCoEnergyTypeId() === internal.Cos_Constants.EnergyTypeId.Dor &&
    v.getCoId() !== internal.Cos_Constants.CoId.Empty &&
    v.getCoCategoryId() !== internal.Cos_Constants.CategoryId.Random,
  )
  assert.ok(dorCo)
  const coId = dorCo.getCoId()
  const baseType = internal.TileBases_Utils.getDefaultTileBaseType()
  const seaBaseType = internal.TileBases_Utils.getAllEnabledTileBaseCfgArray().find(v => v.tileBaseTypeId !== baseType)?.tileBaseTypeId ?? baseType

  // Scenario 1: Cheap -> Expensive (deduct fund to negative, inherit HP/CO/promotion, full fuel/ammo, Idle, impassable tile ok)
  const configUpgrade = buildConfigWithRebornSkill({
    FullConfig,
    CoSkillCfg,
    GameConfig: internal.GameConfigs_GameConfig.GameConfig,
    skillId: 999901,
    coId,
    rebornNewUnitTypeId: expensiveCfg.getUnitTypeId(),
  })

  const hp = 45
  const normalizedHp = internal.Units_Utils_Common.getNormalizedHp(hp) // 5
  const expectedUpgradeOffset = Math.floor((cheapCfg.getProductionCost() - expensiveCfg.getProductionCost()) * normalizedHp / internal.Units_Constants.Hp.MaxNormalizedHp)
  assert.ok(expectedUpgradeOffset < 0)

  const startingFund = 500
  const makeUnits = () => [
    {
      unitId: 1,
      playerIndex: 1,
      unitType: cheapCfg.getUnitTypeId(),
      gridIndex: grid(1, 1).toProto().toJson(),
      currentHp: hp,
      currentFuel: 1,
      primaryWeaponCurrentAmmo: 0,
      currentPromotion: 2,
      isCoOnboard: true,
      actionState: internal.Units_Constants.ActionStateId.Idle,
    },
    {
      unitId: 2,
      playerIndex: 1,
      unitType: cheapCfg.getUnitTypeId(),
      gridIndex: grid(0, 0).toProto().toJson(),
      currentHp: cheapCfg.getMaxHp(),
      currentFuel: cheapCfg.getMaxFuel(),
      primaryWeaponCurrentAmmo: cheapCfg.getPrimaryWeaponMaxAmmo() ?? 0,
      actionState: internal.Units_Constants.ActionStateId.Idle,
    },
    {
      unitId: 3,
      playerIndex: 2,
      unitType: cheapCfg.getUnitTypeId(),
      gridIndex: grid(4, 0).toProto().toJson(),
      currentHp: cheapCfg.getMaxHp(),
      currentFuel: cheapCfg.getMaxFuel(),
      primaryWeaponCurrentAmmo: cheapCfg.getPrimaryWeaponMaxAmmo() ?? 0,
      actionState: internal.Units_Constants.ActionStateId.Idle,
    },
  ]

  // Dual war (innerWar -> outerWar)
  {
    const inner = createWarFixture({
      internal,
      SerialWar,
      config: configUpgrade,
      WarClass: internal.SingleRankedWars_War.War,
      settings: { settingsForSrw: { normalMapId: 1 } },
      coId,
      coEnergy: 100,
      coUsingSkillType: internal.CoSkills_Constants.SkillTypeId.Power,
      player1Fund: startingFund,
      tileBaseTypeId: seaBaseType,
      units: makeUnits(),
      nextUnitId: 4,
    })
    const outer = new internal.SingleRankedWars_War.War(false)
    outer.init(inner.serializeForTeamIndexes(new Set([1])), configUpgrade)
    outer.startRunning()

    const action = WoContainer.fromJson({
      operationId: 0,
      WoPlayerDeleteUnit: { gridIndex: grid(1, 1).toProto().toJson() },
    })
    const revised = internal.WarOperations_Revisers_Reviser.revise(inner, action, 123)
    assert.equal(revised.errorCode, 0)
    const outerOp = await internal.WarOperations_Executors_Executor.checkAndExecuteAsInnerWar(inner, revised)
    await internal.WarOperations_Executors_Executor.checkAndExecuteAsOuterWar(outer, outerOp, true)

    for (const war of [inner, outer]) {
      const rebornUnit = war.getUnitMap().getUnitOnMap(grid(1, 1))
      assert.ok(rebornUnit)
      assert.equal(rebornUnit.getUnitId(), 4)
      assert.equal(rebornUnit.getUnitTypeId(), expensiveCfg.getUnitTypeId())
      assert.equal(rebornUnit.getActionState(), internal.Units_Constants.ActionStateId.Idle)
      assert.equal(rebornUnit.getCurrentHp(), hp)
      assert.equal(rebornUnit.getCurrentPromotion(), 2)
      assert.equal(rebornUnit.getIsCoOnboard(), true)
      assert.equal(rebornUnit.getIsDiving(), false)
      assert.equal(rebornUnit.getCurrentFuel(), expensiveCfg.getMaxFuel())
      assert.equal(rebornUnit.getPrimaryWeaponCurrentAmmo(), expensiveCfg.getPrimaryWeaponMaxAmmo() ?? 0)
      assert.equal(war.getUnitMap().getNextUnitId(), 5)
      assert.equal(war.getUnitMap().getUnitById(1), null)

      const player1 = war.getPlayer(1)
      assert.equal(player1.getFund(), startingFund + expectedUpgradeOffset)
      assert.ok(player1.getFund() < 0)
      assert.equal(player1.getCoCurrentEnergy(), 100)
      assert.equal(player1.getCoIsDestroyedInTurn(), false)
      assert.equal(player1.getCoUsingSkillType(), internal.CoSkills_Constants.SkillTypeId.Power)
    }

    outer.dispose()
    inner.dispose()
  }

  // Unified war
  {
    const unified = createWarFixture({
      internal,
      SerialWar,
      config: configUpgrade,
      WarClass: internal.SingleFreeWars_War.War,
      settings: { settingsForSfw: {} },
      coId,
      coEnergy: 100,
      coUsingSkillType: internal.CoSkills_Constants.SkillTypeId.Power,
      player1Fund: startingFund,
      tileBaseTypeId: seaBaseType,
      units: makeUnits(),
      nextUnitId: 4,
    })

    const action = WoContainer.fromJson({
      operationId: 0,
      WoPlayerDeleteUnit: { gridIndex: grid(1, 1).toProto().toJson() },
    })
    const revised = internal.WarOperations_Revisers_Reviser.revise(unified, action, 123)
    assert.equal(revised.errorCode, 0)
    await internal.WarOperations_Executors_Executor.checkAndExecuteAsUnifiedWar(unified, revised.operation, true)

    const rebornUnit = unified.getUnitMap().getUnitOnMap(grid(1, 1))
    assert.ok(rebornUnit)
    assert.equal(rebornUnit.getUnitId(), 4)
    assert.equal(rebornUnit.getUnitTypeId(), expensiveCfg.getUnitTypeId())
    assert.equal(rebornUnit.getActionState(), internal.Units_Constants.ActionStateId.Idle)
    assert.equal(rebornUnit.getCurrentHp(), hp)
    assert.equal(rebornUnit.getCurrentPromotion(), 2)
    assert.equal(rebornUnit.getIsCoOnboard(), true)
    assert.equal(rebornUnit.getIsDiving(), false)
    assert.equal(rebornUnit.getCurrentFuel(), expensiveCfg.getMaxFuel())
    assert.equal(rebornUnit.getPrimaryWeaponCurrentAmmo(), expensiveCfg.getPrimaryWeaponMaxAmmo() ?? 0)
    assert.equal(unified.getPlayer(1).getFund(), startingFund + expectedUpgradeOffset)
    assert.equal(unified.getPlayer(1).getCoCurrentEnergy(), 100)
    assert.equal(unified.getPlayer(1).getCoIsDestroyedInTurn(), false)

    unified.dispose()
  }

  // Scenario 2: Expensive -> Cheap refunds fund; same type skips reborn; diver reborn is not diving
  {
    const configRefund = buildConfigWithRebornSkill({
      FullConfig,
      CoSkillCfg,
      GameConfig: internal.GameConfigs_GameConfig.GameConfig,
      skillId: 999902,
      coId,
      rebornNewUnitTypeId: cheapCfg.getUnitTypeId(),
    })
    const refundHp = 71
    const refundNormHp = internal.Units_Utils_Common.getNormalizedHp(refundHp) // 8
    const expectedRefundOffset = Math.floor((expensiveCfg.getProductionCost() - cheapCfg.getProductionCost()) * refundNormHp / internal.Units_Constants.Hp.MaxNormalizedHp)
    assert.ok(expectedRefundOffset > 0)

    const war = createWarFixture({
      internal,
      SerialWar,
      config: configRefund,
      WarClass: internal.SingleFreeWars_War.War,
      settings: { settingsForSfw: {} },
      coId,
      player1Fund: 1000,
      tileBaseTypeId: baseType,
      units: [
        {
          unitId: 1,
          playerIndex: 1,
          unitType: expensiveCfg.getUnitTypeId(),
          gridIndex: grid(1, 0).toProto().toJson(),
          currentHp: refundHp,
          currentFuel: expensiveCfg.getMaxFuel(),
          primaryWeaponCurrentAmmo: expensiveCfg.getPrimaryWeaponMaxAmmo() ?? 0,
          actionState: internal.Units_Constants.ActionStateId.Idle,
        },
        {
          unitId: 2,
          playerIndex: 1,
          unitType: cheapCfg.getUnitTypeId(),
          gridIndex: grid(2, 0).toProto().toJson(),
          currentHp: 60,
          currentFuel: cheapCfg.getMaxFuel(),
          primaryWeaponCurrentAmmo: cheapCfg.getPrimaryWeaponMaxAmmo() ?? 0,
          actionState: internal.Units_Constants.ActionStateId.Idle,
        },
        {
          unitId: 3,
          playerIndex: 1,
          unitType: cheapCfg.getUnitTypeId(),
          gridIndex: grid(0, 0).toProto().toJson(),
          currentHp: cheapCfg.getMaxHp(),
          currentFuel: cheapCfg.getMaxFuel(),
          primaryWeaponCurrentAmmo: cheapCfg.getPrimaryWeaponMaxAmmo() ?? 0,
          actionState: internal.Units_Constants.ActionStateId.Idle,
        },
        {
          unitId: 4,
          playerIndex: 2,
          unitType: cheapCfg.getUnitTypeId(),
          gridIndex: grid(4, 0).toProto().toJson(),
          currentHp: cheapCfg.getMaxHp(),
          currentFuel: cheapCfg.getMaxFuel(),
          primaryWeaponCurrentAmmo: cheapCfg.getPrimaryWeaponMaxAmmo() ?? 0,
          actionState: internal.Units_Constants.ActionStateId.Idle,
        },
      ],
      nextUnitId: 5,
    })

    // Delete expensive -> reborn cheap + refund
    const op1 = internal.WarOperations_Revisers_Reviser.revise(war, WoContainer.fromJson({
      operationId: 0,
      WoPlayerDeleteUnit: { gridIndex: grid(1, 0).toProto().toJson() },
    }), 123)
    assert.equal(op1.errorCode, 0)
    await internal.WarOperations_Executors_Executor.checkAndExecuteAsUnifiedWar(war, op1.operation, true)
    assert.equal(war.getUnitMap().getUnitOnMap(grid(1, 0)).getUnitTypeId(), cheapCfg.getUnitTypeId())
    assert.equal(war.getUnitMap().getUnitOnMap(grid(1, 0)).getCurrentHp(), refundHp)
    assert.equal(war.getPlayer(1).getFund(), 1000 + expectedRefundOffset)

    // Delete same type (cheap -> cheap) -> must NOT reborn, fund and nextUnitId unchanged
    const fundBeforeSameType = war.getPlayer(1).getFund()
    const nextIdBeforeSameType = war.getUnitMap().getNextUnitId()
    assert.equal(war.getUnitMap().getUnitOnMap(grid(2, 0)).getRebornUnitTypeIdWhenDeleted(), null)
    const op2 = internal.WarOperations_Revisers_Reviser.revise(war, WoContainer.fromJson({
      operationId: 1,
      WoPlayerDeleteUnit: { gridIndex: grid(2, 0).toProto().toJson() },
    }), 123)
    assert.equal(op2.errorCode, 0)
    await internal.WarOperations_Executors_Executor.checkAndExecuteAsUnifiedWar(war, op2.operation, true)
    assert.equal(war.getUnitMap().getUnitOnMap(grid(2, 0)), null)
    assert.equal(war.getPlayer(1).getFund(), fundBeforeSameType)
    assert.equal(war.getUnitMap().getNextUnitId(), nextIdBeforeSameType)
    war.dispose()
  }

  // Scenario 3: Reborn into a diver unit (even with diveCfg) must have isDiving === false
  {
    const configToDiver = buildConfigWithRebornSkill({
      FullConfig,
      CoSkillCfg,
      GameConfig: internal.GameConfigs_GameConfig.GameConfig,
      skillId: 999903,
      coId,
      rebornNewUnitTypeId: diverCfg.getUnitTypeId(),
    })
    const war = createWarFixture({
      internal,
      SerialWar,
      config: configToDiver,
      WarClass: internal.SingleFreeWars_War.War,
      settings: { settingsForSfw: {} },
      coId,
      player1Fund: 0,
      tileBaseTypeId: baseType,
      units: [
        {
          unitId: 1,
          playerIndex: 1,
          unitType: cheapCfg.getUnitTypeId(),
          gridIndex: grid(1, 0).toProto().toJson(),
          currentHp: 100,
          currentFuel: cheapCfg.getMaxFuel(),
          primaryWeaponCurrentAmmo: cheapCfg.getPrimaryWeaponMaxAmmo() ?? 0,
          actionState: internal.Units_Constants.ActionStateId.Idle,
        },
        {
          unitId: 2,
          playerIndex: 1,
          unitType: cheapCfg.getUnitTypeId(),
          gridIndex: grid(0, 0).toProto().toJson(),
          currentHp: 100,
          currentFuel: cheapCfg.getMaxFuel(),
          primaryWeaponCurrentAmmo: cheapCfg.getPrimaryWeaponMaxAmmo() ?? 0,
          actionState: internal.Units_Constants.ActionStateId.Idle,
        },
        {
          unitId: 3,
          playerIndex: 2,
          unitType: cheapCfg.getUnitTypeId(),
          gridIndex: grid(4, 0).toProto().toJson(),
          currentHp: 100,
          currentFuel: cheapCfg.getMaxFuel(),
          primaryWeaponCurrentAmmo: cheapCfg.getPrimaryWeaponMaxAmmo() ?? 0,
          actionState: internal.Units_Constants.ActionStateId.Idle,
        },
      ],
      nextUnitId: 4,
    })

    const op = internal.WarOperations_Revisers_Reviser.revise(war, WoContainer.fromJson({
      operationId: 0,
      WoPlayerDeleteUnit: { gridIndex: grid(1, 0).toProto().toJson() },
    }), 123)
    assert.equal(op.errorCode, 0)
    await internal.WarOperations_Executors_Executor.checkAndExecuteAsUnifiedWar(war, op.operation, true)
    const reborn = war.getUnitMap().getUnitOnMap(grid(1, 0))
    assert.equal(reborn.getUnitTypeId(), diverCfg.getUnitTypeId())
    assert.equal(reborn.getIsDiving(), false)
    war.dispose()
  }

  // Scenario 4: Deleting a CO-onboard transport carrying a CO-onboard loaded unit preserves DoR CO power & halves energy loss
  {
    const loaderCfg = unitTemplates.find(v => (v.getMaxLoadUnitsCount() ?? 0) > 0 && v.getLoadUnitCategoryId() != null)
    assert.ok(loaderCfg)
    const passengerCfg = unitTemplates.find(v => baseConfig.checkIsUnitTypeInCategory(v.getUnitTypeId(), loaderCfg.getLoadUnitCategoryId()))
    assert.ok(passengerCfg)
    const targetCfg = unitTemplates.find(v => v.getUnitTypeId() !== loaderCfg.getUnitTypeId())
    assert.ok(targetCfg)

    const configTransport = buildConfigWithRebornSkill({
      FullConfig,
      CoSkillCfg,
      GameConfig: internal.GameConfigs_GameConfig.GameConfig,
      skillId: 999904,
      coId,
      rebornNewUnitTypeId: targetCfg.getUnitTypeId(),
    })
    const war = createWarFixture({
      internal,
      SerialWar,
      config: configTransport,
      WarClass: internal.SingleFreeWars_War.War,
      settings: { settingsForSfw: {} },
      coId,
      coEnergy: 100,
      coUsingSkillType: internal.CoSkills_Constants.SkillTypeId.Power,
      player1Fund: 1000,
      tileBaseTypeId: baseType,
      units: [
        {
          unitId: 1,
          playerIndex: 1,
          unitType: loaderCfg.getUnitTypeId(),
          gridIndex: grid(1, 0).toProto().toJson(),
          currentHp: 100,
          currentFuel: loaderCfg.getMaxFuel(),
          primaryWeaponCurrentAmmo: loaderCfg.getPrimaryWeaponMaxAmmo() ?? 0,
          isCoOnboard: true,
          actionState: internal.Units_Constants.ActionStateId.Idle,
        },
        {
          unitId: 2,
          playerIndex: 1,
          unitType: passengerCfg.getUnitTypeId(),
          gridIndex: grid(1, 0).toProto().toJson(),
          loaderUnitId: 1,
          currentHp: 100,
          currentFuel: passengerCfg.getMaxFuel(),
          primaryWeaponCurrentAmmo: passengerCfg.getPrimaryWeaponMaxAmmo() ?? 0,
          isCoOnboard: true,
          actionState: internal.Units_Constants.ActionStateId.Idle,
        },
        {
          unitId: 3,
          playerIndex: 1,
          unitType: cheapCfg.getUnitTypeId(),
          gridIndex: grid(0, 0).toProto().toJson(),
          currentHp: 100,
          currentFuel: cheapCfg.getMaxFuel(),
          primaryWeaponCurrentAmmo: cheapCfg.getPrimaryWeaponMaxAmmo() ?? 0,
          actionState: internal.Units_Constants.ActionStateId.Idle,
        },
        {
          unitId: 4,
          playerIndex: 2,
          unitType: cheapCfg.getUnitTypeId(),
          gridIndex: grid(4, 0).toProto().toJson(),
          currentHp: 100,
          currentFuel: cheapCfg.getMaxFuel(),
          primaryWeaponCurrentAmmo: cheapCfg.getPrimaryWeaponMaxAmmo() ?? 0,
          actionState: internal.Units_Constants.ActionStateId.Idle,
        },
      ],
      nextUnitId: 5,
    })

    const op = internal.WarOperations_Revisers_Reviser.revise(war, WoContainer.fromJson({
      operationId: 0,
      WoPlayerDeleteUnit: { gridIndex: grid(1, 0).toProto().toJson() },
    }), 123)
    assert.equal(op.errorCode, 0)
    await internal.WarOperations_Executors_Executor.checkAndExecuteAsUnifiedWar(war, op.operation, true)

    const reborn = war.getUnitMap().getUnitOnMap(grid(1, 0))
    assert.ok(reborn)
    assert.equal(reborn.getUnitTypeId(), targetCfg.getUnitTypeId())
    assert.equal(reborn.getIsCoOnboard(), true)
    assert.equal(war.getUnitMap().getUnitById(2), null)
    // 1 CO destroyed (loaded unit), 1 CO survives (reborn unit) -> energy drops by 50%, DoR power stays active
    assert.equal(war.getPlayer(1).getCoCurrentEnergy(), 50)
    assert.equal(war.getPlayer(1).getCoUsingSkillType(), internal.CoSkills_Constants.SkillTypeId.Power)
    war.dispose()
  }
})
