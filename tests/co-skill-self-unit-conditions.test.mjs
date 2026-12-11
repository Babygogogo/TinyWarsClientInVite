import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'

const runtime = (async () => {
  const schemaFile = fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/CoSkillCfg.ts', import.meta.url))
  const module = await loadModules(schemaFile)
  const { CoSkillCfg } = await module(schemaFile)
  const { SelfUnitCommonAttributes } = await module(fileURLToPath(new URL(
    '../src/proto/schema/CommonProto/Config/CoSkillCfg/Persistent/SelfUnitCommonAttributes.ts', import.meta.url)))
  const { Conditions } = await module(fileURLToPath(new URL(
    '../src/proto/schema/CommonProto/Config/CoSkillCfg/Persistent/SelfUnitCommonAttributes/Conditions.ts', import.meta.url)))

  const internal = {
    Helpers_Misc: {
      getExisted: value => { assert.notEqual(value, undefined); assert.notEqual(value, null); return value },
      createLazyFunc: fn => { let value; return () => value ??= fn() },
      createLazyFunc2: fn => { let value; return () => value ??= fn() },
    },
    Cos_Constants: { CoId: { Empty: 0 } },
    Tiles_Utils_Common: {
      checkCanDefendUnit: () => true,
      getDefenseAmount: () => 30,
    },
  }

  function loadSource(filename, functions) {
    let source = readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), 'utf8')
    if (functions) {
      const ast = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true)
      source = ast.statements.filter(node => ts.isFunctionDeclaration(node) && functions.includes(node.name?.text))
        .map(node => node.getText(ast)).join('\n')
      source += `\nexport { ${functions.join(', ')} };`
    }
    const compiled = ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS },
    }).outputText
    const context = { ...internal, exports: {}, require: specifier => {
      if (specifier.endsWith('/internal.ts')) return internal
      assert.match(specifier, /\/proto\//)
      return {}
    } }
    vm.runInNewContext(compiled, context)
    return context.exports
  }

  internal.Helpers_Collection = loadSource('helpers/Collection')
  internal.CoSkills_Constants = loadSource('coSkills/Constants')
  internal.Units_Constants = loadSource('units/Constants')
  internal.Units_Utils_Common = loadSource('units/utils/Common')
  internal.CoSkills_Utils_Persistent_SelfUnitCommonAttributes_Conditions =
    loadSource('coSkills/utils/persistent/selfUnitCommonAttributes/Conditions')
  internal.CoSkills_Utils_Persistent_SelfUnitCommonAttributes_OffensePercentOffsets =
    loadSource('coSkills/utils/persistent/selfUnitCommonAttributes/OffensePercentOffsets')
  internal.CoSkills_Utils_Persistent_SelfUnitCommonAttributes_DefensePercentOffsets =
    loadSource('coSkills/utils/persistent/selfUnitCommonAttributes/DefensePercentOffsets')
  internal.CoSkills_Utils_Persistent_SelfUnitCommonAttributes_LuckRangeOffsets =
    loadSource('coSkills/utils/persistent/selfUnitCommonAttributes/LuckRangeOffsets')
  internal.CoSkills_Utils_Persistent_SelfUnitCommonAttributes_ImmuneToWeathers =
    loadSource('coSkills/utils/persistent/selfUnitCommonAttributes/ImmuneToWeathers')

  const calculator = loadSource('common/view/CommonDamageCalculatorPanel', [
    'getCoSkillIdArray',
    'getLuckLimitModifierByCo',
    'getTileDefenseAmountForUnit',
    'getAttackModifierByCo',
    'getAttackModifierByWeather',
    'getAttackerOffensePierce',
    'getDefenseModifierByCo',
  ])

  return { CoSkillCfg, SelfUnitCommonAttributes, Conditions, calculator, internal }
})()

const gameConfig = {
  checkIsUnitTypeInCategory: (type, category) => category === 1 || type === category,
  checkIsTileTypeInCategory: (type, category) => category === 1 || type === category,
  checkIsWeatherTypeInCategory: (type, category) => category === 1 || type === category,
}

test('SelfUnitCommonAttributes.Conditions.isCoOnboard distinguishes unset, false, and true in protobuf round trips', async () => {
  const { Conditions } = await runtime
  for (const isCoOnboard of [undefined, false, true]) {
    const encoded = Conditions.fromJson({
      coSkillAreaTypeId: 2, unitCategoryId: 1, tileCategoryId: 1, weatherCategoryId: 1, isCoOnboard,
    }).encode()
    const decoded = Conditions.decode(encoded)
    assert.equal(decoded.checkHasIsCoOnboard(), isCoOnboard != null)
    assert.equal(decoded.getIsCoOnboard(), isCoOnboard)
    assert.equal(decoded.toJson().isCoOnboard, isCoOnboard)
  }
})

test('Conditions.checkIsMeet enforces isCoOnboard alongside categories, preview settings, and skill area', async () => {
  const { Conditions, internal } = await runtime
  const { checkIsMeet } = internal.CoSkills_Utils_Persistent_SelfUnitCommonAttributes_Conditions
  for (const conIsCoOnboard of [undefined, false, true]) {
    const conditions = Conditions.fromJson({
      coSkillAreaTypeId: 2, unitCategoryId: 11, tileCategoryId: 21, weatherCategoryId: 31,
      isCoOnboard: conIsCoOnboard,
    })
    for (const isCoOnboard of [false, true]) {
      for (const inside of [false, true]) {
        for (const isInCozByPreviewSettings of [false, true]) {
          const matchesOnboard = conIsCoOnboard == null || conIsCoOnboard === isCoOnboard
          const matchesArea = isCoOnboard || isInCozByPreviewSettings || inside
          assert.equal(checkIsMeet({
            conditions,
            gameConfig,
            unitTypeId: 11,
            tileTypeId: 21,
            weatherTypeId: 31,
            isCoOnboard,
            isInCozByPreviewSettings,
            gridIndex: { checkIsInsideCoSkillArea: () => inside },
            coZoneRadius: 1,
            getCoGridIndexArrayOnMap: () => [],
          }), matchesOnboard && matchesArea)
        }
      }
    }
    assert.equal(checkIsMeet({
      conditions,
      gameConfig,
      unitTypeId: 12,
      tileTypeId: 21,
      weatherTypeId: 31,
      isCoOnboard: true,
      isInCozByPreviewSettings: true,
      gridIndex: { checkIsInsideCoSkillArea: () => true },
      coZoneRadius: 1,
      getCoGridIndexArrayOnMap: () => [],
    }), false)
  }
})

test('CommonDamageCalculatorPanel honors Conditions.isCoOnboard across all SelfUnitCommonAttributes effects', async () => {
  const { CoSkillCfg, calculator, internal } = await runtime
  const { SkillTypeId } = internal.CoSkills_Constants
  for (const conIsCoOnboard of [undefined, false, true]) {
    const skill = CoSkillCfg.fromJson({
      persistent: {
        selfUnitCommonAttributes: {
          conditions: {
            coSkillAreaTypeId: 2, unitCategoryId: 11, tileCategoryId: 21, weatherCategoryId: 31,
            isCoOnboard: conIsCoOnboard,
          },
          offensePercentOffsets: { offsetPct: 25 },
          defensePercentOffsets: { offsetPct: 15 },
          luckRangeOffsets: { lowerOffset: -4, upperOffset: 9 },
          immuneToWeathers: { isImmune: true },
          armorPenetrations: { pierceTilePct: 30 },
          receiveFullTileDefenseWhenDamaged: { isEnabled: true },
        },
      },
    })
    const config = {
      ...gameConfig,
      getCoBasicCfg: () => ({ getPassiveSkillIds: () => [1] }),
      getCoSkillCfg: id => (id === 1 ? skill : null),
      getTileTemplateCfg: () => ({}),
      getWeatherCfg: () => ({ getOffenseBonus: () => [1, 1, -20] }),
    }
    for (const coOnboard of [false, true]) {
      const expected = conIsCoOnboard == null || conIsCoOnboard === coOnboard
      const unitData = {
        coId: 1,
        coSkillType: SkillTypeId.Passive,
        unitType: 11,
        tileType: 21,
        fund: 0,
        unitHp: 50,
        unitPromotion: 0,
        tileCustomBuildingData: null,
        coOnboard,
        citiesCount: 0,
        towersCount: 0,
      }
      const calculatorData = {
        gameConfig: config,
        weatherType: 31,
        attackerData: unitData,
        defenderData: unitData,
      }
      assert.equal(calculator.getAttackModifierByCo({ isCounter: false, calculatorData }), expected ? 25 : 0)
      assert.equal(calculator.getDefenseModifierByCo(calculatorData), expected ? 15 : 0)
      assert.deepEqual({ ...calculator.getLuckLimitModifierByCo(calculatorData) },
        expected ? { lower: -4, upper: 9 } : { lower: 0, upper: 0 })
      assert.equal(calculator.getAttackModifierByWeather(calculatorData), expected ? 0 : -20)
      assert.deepEqual(Array.from(calculator.getAttackerOffensePierce(calculatorData)),
        expected ? [30, 0, 0, 0, 0, 0] : [0, 0, 0, 0, 0, 0])
      assert.equal(calculator.getTileDefenseAmountForUnit({
        gameConfig: config,
        unitType: 11,
        unitHp: 50,
        tileType: 21,
        weatherType: 31,
        tileCustomBuildingData: null,
        coId: 1,
        coSkillType: SkillTypeId.Passive,
        isCoOnboard: coOnboard,
      }), expected ? 30 : 15)
    }
  }
})
