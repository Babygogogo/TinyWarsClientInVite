import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'

const runtime = (async () => {
  const module = await loadModules(fileURLToPath(new URL('../src/proto/schema/CommonProto/Map/MapRawData.ts', import.meta.url)))
  const proto = {}
  for (const name of [
    'Config/FullConfig',
    'Map/MapRawData',
    'Map/RogueLikeMapData',
    'Map/RlwDifficultyRuleData',
    'WarRule/TemplateWarRule',
    'WarRule/WarRuleCommonData',
    'WarRule/PlayerRule',
    'WarRule/RuleAvailability',
    'Structure/LanguageText',
  ]) {
    Object.assign(proto, await module(fileURLToPath(new URL(`../src/proto/schema/CommonProto/${name}.ts`, import.meta.url))))
  }

  const internal = {
    Helpers_Misc: {
      getExisted(value) {
        if (value == null) throw new Error('Missing value')
        return value
      },
      newError: (message, code) => Object.assign(new Error(message), { errorCode: code }),
      createLazyFunc: fn => { let v; return () => v ??= fn() },
    },
    Lang_TextType: { TextType: { RlwDifficultyEasy: 2598, RlwDifficultyNormal: 2599, RlwDifficultyHard: 2600, RlwDifficultyNightmare: 2601 } },
    Lang_Utils: {
      checkIsValidLanguageTextArray: ({ list }) => Array.isArray(list) && list.length > 0,
    },
    ForceSkins_Utils: {
      checkIsValidSkinId: () => true,
    },
    WarRules_Utils_Availability: {
      checkIsValid: () => true,
    },
    WarRules_Utils_CommonData: {
      getErrorCode: () => 0,
      checkIsSame: () => false,
    },
  }

  const files = [
    ['Utils_ClientErrorCode', 'utils/ClientErrorCode'],
    ['Lang_Constants', 'lang/Constants'],
    ['Numbers_Constants', 'numbers/Constants'],
    ['Numbers_Utils', 'numbers/Utils'],
    ['Urls_Utils', 'urls/Utils'],
    ['Helpers_Collection', 'helpers/Collection'],
    ['WarTypes_Constants', 'warTypes/Constants'],
    ['WarTypes_Utils', 'warTypes/Utils'],
    ['GameModes_Constants', 'gameModes/Constants'],
    ['Tiles_Constants_Common', 'tiles/constants/Common'],
    ['Units_Constants', 'units/Constants'],
    ['Weathers_Constants', 'weathers/Constants'],
    ['Cos_Constants', 'cos/Constants'],
    ['Cos_Utils', 'cos/Utils'],
    ['Players_Constants', 'players/Constants'],
    ['Players_Utils_Common', 'players/utils/Common'],
    ['Teams_Constants', 'teams/Constants'],
    ['WarRules_Constants', 'warRules/Constants'],
    ['PlayerRules_Constants', 'playerRules/Constants'],
    ['PlayerRules_Utils', 'playerRules/Utils'],
    ['WarRules_Utils_Template', 'warRules/utils/Template'],
    ['GameConfigs_GameConfig', 'gameConfigs/GameConfig'],
    ['RogueLike_Constants', 'rogueLike/Constants'],
    ['RogueLike_Utils', 'rogueLike/Utils'],
  ]

  for (const [name, filename] of files) {
    const compiled = ts.transpileModule(
      readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const context = {
      exports: {},
      URL,
      require(specifier) {
        if (/\/internal(?:\.ts)?$/.test(specifier)) return internal
        assert.match(specifier, /\/proto\//)
        return proto
      },
    }
    vm.runInNewContext(compiled, context)
    internal[name] = context.exports
  }

  return { internal, ...proto }
})()

function loadGameConfig(internal, FullConfig, version = 'C0000000') {
  const bytes = readFileSync(new URL(`../src/assets/resource/config/FullConfig${version}.bin`, import.meta.url))
  return new internal.GameConfigs_GameConfig.GameConfig(version, FullConfig.decode(bytes))
}

function makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId }) {
  const rule0 = internal.WarRules_Utils_Template.createDefault(0, 2, gcData)
  rule0.setRuleNameArray([LanguageText.fromJson({ languageType: 1, text: 'Rule 0' })])
  const p2 = rule0.getWarRuleCommonData().getPlayerRuleList()[1]
  p2.setRlwAiCoId(aiCoId)

  const rule1 = internal.WarRules_Utils_Template.createDefault(1, 2, gcData)
  rule1.setRuleNameArray([LanguageText.fromJson({ languageType: 1, text: 'Rule 1' })])
  rule1.getWarRuleCommonData().getPlayerRuleList()[1].setRlwAiCoId(aiCoId)

  const mapRawData = MapRawData.fromJson({
    playersCountUnneutral: 2,
    tileDataArray: [],
    unitDataArray: [],
    templateWarRuleArray: [rule0.toJson(), rule1.toJson()],
    mapNameArray: [{ languageType: 1, text: 'RLW Level 1' }],
    mapSimpleDialogueArray: [],
    tileCustomNameArray: [],
    unitCustomNameArray: [],
    rogueLikeMapData: {
      rlwCampaignId: 1,
      levelId: 0,
      revision: 0,
      difficultyRuleArray: [
        {
          difficultyId: 1,
          templateWarRuleId: 0,
          standardTurns: 10,
          standardOperationsCount: 50,
          scoreMultiplierPct: 100,
          guaranteedScore: 1000,
          rewardRarityWeightMultiplierOverride: [],
          shopRarityWeightMultiplierOverride: [],
        },
        {
          difficultyId: 2,
          templateWarRuleId: 0,
          standardTurns: 10,
          standardOperationsCount: 50,
          scoreMultiplierPct: 120,
          guaranteedScore: 1500,
          rewardRarityWeightMultiplierOverride: [10, 20, 30, 40],
          shopRarityWeightMultiplierOverride: [],
        },
        {
          difficultyId: 3,
          templateWarRuleId: 1,
          standardTurns: 8,
          standardOperationsCount: 40,
          scoreMultiplierPct: 150,
          guaranteedScore: 2000,
          rewardRarityWeightMultiplierOverride: [],
          shopRarityWeightMultiplierOverride: [0, 0, 50, 50],
        },
        {
          difficultyId: 4,
          templateWarRuleId: 1,
          standardTurns: 8,
          standardOperationsCount: 40,
          scoreMultiplierPct: 200,
          guaranteedScore: 3000,
          rewardRarityWeightMultiplierOverride: [0, 0, 0, 100],
          shopRarityWeightMultiplierOverride: [0, 0, 0, 100],
        },
      ],
    },
  })
  return mapRawData
}

test('RLW map validation accepts valid 4-difficulty RogueLikeMapData and multi-rule TemplateWarRuleArray', async () => {
  const { internal, FullConfig, MapRawData, TemplateWarRule, LanguageText } = await runtime
  const gcData = loadGameConfig(internal, FullConfig)
  const aiCoId = gcData.getEnabledCoArrayForAi().find(v => v.getCoCategoryId() !== internal.Cos_Constants.CategoryId.Random).getCoId()
  const mapRawData = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })

  assert.equal(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(mapRawData), 0)
  assert.equal(internal.WarRules_Utils_Template.getErrorCodeForTemplateWarRuleArray({
    templateWarRuleArray: mapRawData.getTemplateWarRuleArray(),
    playersCountUnneutral: 2,
    allWarEventIdArray: [],
    gameConfig: gcData,
    allMapSimpleDialogueIdArray: [],
    isCampaignMap: false,
    allTaskObjectiveIdSet: new Set(),
    isRogueLikeMap: true,
  }), 0)
})

test('RLW map validation rejects invalid difficulty rules, overrides, and RLW player rules', async () => {
  const { internal, FullConfig, MapRawData, TemplateWarRule, LanguageText } = await runtime
  const gcData = loadGameConfig(internal, FullConfig)
  const aiCoId = gcData.getEnabledCoArrayForAi().find(v => v.getCoCategoryId() !== internal.Cos_Constants.CategoryId.Random).getCoId()

  // Missing difficulty
  {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m.getRogueLikeMapData().getDifficultyRuleArray().pop()
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m), 0)
  }

  // Duplicate difficulty
  {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m.getRogueLikeMapData().getDifficultyRuleArray()[3].setDifficultyId(1)
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m), 0)
  }

  // Missing templateWarRuleId
  {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m.getRogueLikeMapData().getDifficultyRuleArray()[0].setTemplateWarRuleId(99)
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m), 0)
  }

  // standardTurns < 1
  {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m.getRogueLikeMapData().getDifficultyRuleArray()[0].setStandardTurns(0)
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m), 0)
  }

  // Negative score multiplier
  {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m.getRogueLikeMapData().getDifficultyRuleArray()[1].setScoreMultiplierPct(-1)
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m), 0)
  }

  // Bad override length / negative entry
  {
    const m1 = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m1.getRogueLikeMapData().getDifficultyRuleArray()[0].setRewardRarityWeightMultiplierOverride([10, 20])
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m1), 0)

    const m2 = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m2.getRogueLikeMapData().getDifficultyRuleArray()[0].setShopRarityWeightMultiplierOverride([10, -5, 20, 30])
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m2), 0)
  }

  // PlayerRuleList: missing AI, missing human, or invalid rlwAiCoId
  {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    const pList = m.getTemplateWarRuleArray()[0].getWarRuleCommonData().getPlayerRuleList()

    // Both human (no AI)
    pList[1].setRlwAiCoId(null)
    assert.notEqual(internal.PlayerRules_Utils.getErrorCodeForPlayerRuleList({
      playerRuleList: pList,
      gameConfig: gcData,
      playersCountUnneutral: 2,
      ruleAvailability: null,
      isCampaignMap: false,
      isRogueLikeMap: true,
    }), 0)

    // Both AI (no human)
    pList[0].setRlwAiCoId(aiCoId)
    pList[1].setRlwAiCoId(aiCoId)
    assert.notEqual(internal.PlayerRules_Utils.getErrorCodeForPlayerRuleList({
      playerRuleList: pList,
      gameConfig: gcData,
      playersCountUnneutral: 2,
      ruleAvailability: null,
      isCampaignMap: false,
      isRogueLikeMap: true,
    }), 0)

    // Nonexistent rlwAiCoId
    pList[0].setRlwAiCoId(null)
    pList[1].setRlwAiCoId(999999)
    assert.notEqual(internal.PlayerRules_Utils.getErrorCodeForPlayerRuleList({
      playerRuleList: pList,
      gameConfig: gcData,
      playersCountUnneutral: 2,
      ruleAvailability: null,
      isCampaignMap: false,
      isRogueLikeMap: true,
    }), 0)
  }
})

test('parseRarityWeightMultiplierOverride, checkIsValidExtraLink, and getNeededLevelIdsForTimestampSync work as expected', async () => {
  const { internal } = await runtime

  assert.deepEqual([...internal.RogueLike_Utils.parseRarityWeightMultiplierOverride('')], [])
  assert.deepEqual([...internal.RogueLike_Utils.parseRarityWeightMultiplierOverride('  ')], [])
  assert.deepEqual([...internal.RogueLike_Utils.parseRarityWeightMultiplierOverride('0, 0, 0, 100')], [0, 0, 0, 100])
  assert.equal(internal.RogueLike_Utils.parseRarityWeightMultiplierOverride('10,20,30'), null)
  assert.equal(internal.RogueLike_Utils.parseRarityWeightMultiplierOverride('10,-1,30,40'), null)
  assert.equal(internal.RogueLike_Utils.parseRarityWeightMultiplierOverride('10,abc,30,40'), null)

  assert.equal(internal.RogueLike_Utils.checkIsValidExtraLink('https://example.com/rlw'), true)
  assert.equal(internal.RogueLike_Utils.checkIsValidExtraLink('  https://example.com'), false)
  assert.equal(internal.RogueLike_Utils.checkIsValidExtraLink('ftp://example.com'), false)

  const needed = internal.RogueLike_Utils.getNeededLevelIdsForTimestampSync(
    [
      { levelId: 0, timestamp: 100 },
      { levelId: 1, timestamp: 200 },
      { levelId: 2, timestamp: 300 },
    ],
    new Map([
      [0, 100],
      [1, 150],
    ]),
  )
  assert.deepEqual([...needed], [1, 2])
})
