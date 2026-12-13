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
    'Config/CoBasicCfg',
    'Config/RogueLikeTalentCfg',
    'Config/CoSkillCfg',
    'Map/MapRawData',
    'Map/RogueLikeMapData',
    'Map/RlwDifficultyRuleData',
    'Map/RlwDifficultyPlayerTalentData',
    'RogueLike/OwnedTalentData',
    'WarRule/TemplateWarRule',
    'WarRule/InstanceWarRule',
    'WarRule/WarRuleCommonData',
    'WarRule/PlayerRule',
    'WarRule/RuleAvailability',
    'WarSettings/SettingsForCommon',
    'WarSerialization/SerialWar',
    'WarSerialization/SerialPlayerManager',
    'WarSerialization/SerialPlayer',
    'WarSerialization/PlayerAttributeBonus',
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
      getCurrentLanguageType: () => 0,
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
      getPlayerRule: (commonData, playerIndex) => commonData.getPlayerRuleList().find(v => v.getPlayerIndex() === playerIndex),
    },
    WarRules_Utils_Instance: {
      create: ({ templateWarRule }) => proto.InstanceWarRule.fromJson({
        templateWarRuleId: templateWarRule.getRuleId(),
        warRuleCommonData: templateWarRule.getWarRuleCommonData().toJson(),
      }),
      createDefault: (playersCount, gameConfig) => {
        const tmpl = internal.WarRules_Utils_Template.createDefault(0, playersCount, gameConfig)
        return proto.InstanceWarRule.fromJson({
          templateWarRuleId: null,
          warRuleCommonData: tmpl.getWarRuleCommonData().toJson(),
        })
      },
    },
    GameConfigs_Provider: {
      _mockConfig: null,
      getGameConfig: async () => internal.GameConfigs_Provider._mockConfig,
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
    ['MapEditor_Models_MeSimModel', 'mapEditors/models/MeSimModel'],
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
  const rules = [0, 1, 2, 3].map(ruleId => {
    const rule = internal.WarRules_Utils_Template.createDefault(ruleId, 2, gcData)
    rule.setRuleNameArray([LanguageText.fromJson({ languageType: 1, text: `Rule ${ruleId}` })])
    rule.getWarRuleCommonData().getPlayerRuleList()[1].setRlwAiCoId(aiCoId)
    return rule.toJson()
  })

  const mapRawData = MapRawData.fromJson({
    playersCountUnneutral: 2,
    tileDataArray: [],
    unitDataArray: [],
    templateWarRuleArray: rules,
    mapNameArray: [{ languageType: 1, text: 'RLW Level 1' }],
    mapSimpleDialogueArray: [],
    tileCustomNameArray: [],
    unitCustomNameArray: [],
    rogueLikeMapData: {
      rlwCampaignId: 1,
      levelId: 1,
      revision: 0,
      difficultyRuleArray: [
        {
          difficultyId: 1,
          templateWarRuleId: 0,
          standardTurns: 10,
          standardOperationsCount: 50,
          scoreMultiplierPct: 100,
          guaranteedScore: 1000,
          rewardRarityWeightMultipliers: [100, 75, 45, 15, 5],
          shopRarityWeightMultipliers: [100, 75, 45, 15, 5],
        },
        {
          difficultyId: 2,
          templateWarRuleId: 1,
          standardTurns: 10,
          standardOperationsCount: 50,
          scoreMultiplierPct: 120,
          guaranteedScore: 1500,
          rewardRarityWeightMultipliers: [10, 20, 30, 40, 50],
          shopRarityWeightMultipliers: [80, 70, 50, 25, 10],
        },
        {
          difficultyId: 3,
          templateWarRuleId: 2,
          standardTurns: 8,
          standardOperationsCount: 40,
          scoreMultiplierPct: 150,
          guaranteedScore: 2000,
          rewardRarityWeightMultipliers: [60, 65, 55, 35, 20],
          shopRarityWeightMultipliers: [0, 0, 0, 50, 50],
        },
        {
          difficultyId: 4,
          templateWarRuleId: 3,
          standardTurns: 8,
          standardOperationsCount: 40,
          scoreMultiplierPct: 200,
          guaranteedScore: 3000,
          rewardRarityWeightMultipliers: [0, 0, 0, 0, 100],
          shopRarityWeightMultipliers: [0, 0, 0, 0, 100],
        },
      ],
    },
  })
  return mapRawData
}

test('RLW map validation accepts 1-4 distinct difficulty rules and multi-rule TemplateWarRuleArray', async () => {
  const { internal, FullConfig, MapRawData, TemplateWarRule, LanguageText } = await runtime
  const gcData = loadGameConfig(internal, FullConfig)
  const aiCoId = gcData.getEnabledCoArrayForAi().find(v => v.getCoCategoryId() !== internal.Cos_Constants.CategoryId.Random).getCoId()
  const mapRawData = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })

  assert.equal(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(mapRawData, gcData), 0)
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

  // Non-consecutive subsets of 1, 2, and 3 distinct difficulties and [0, 0, 0, 0, 0] weights are valid
  for (const subset of [[2], [1, 4], [2, 3, 4]]) {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    const rulesById = new Map(m.getRogueLikeMapData().getDifficultyRuleArray().map(r => [r.getDifficultyId(), r]))
    m.getRogueLikeMapData().setDifficultyRuleArray(subset.map(id => rulesById.get(id)))
    assert.equal(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), 0, `Subset [${subset.join(',')}] should be valid`)
  }

  {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m.getRogueLikeMapData().getDifficultyRuleArray()[0].setRewardRarityWeightMultipliers([0, 0, 0, 0, 0])
    m.getRogueLikeMapData().getDifficultyRuleArray()[0].setShopRarityWeightMultipliers([0, 0, 0, 0, 0])
    assert.equal(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), 0)
  }
})

test('RLW map validation rejects invalid difficulty rules, overrides, and RLW player rules', async () => {
  const { internal, FullConfig, MapRawData, TemplateWarRule, LanguageText } = await runtime
  const gcData = loadGameConfig(internal, FullConfig)
  const aiCoId = gcData.getEnabledCoArrayForAi().find(v => v.getCoCategoryId() !== internal.Cos_Constants.CategoryId.Random).getCoId()

  // Empty difficultyRuleArray (0 difficulties)
  {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m.getRogueLikeMapData().setDifficultyRuleArray([])
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), 0)
  }

  // More than 4 difficulty rules (> 4)
  {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    const extra = m.getRogueLikeMapData().getDifficultyRuleArray()[0].clone()
    extra.setDifficultyId(4)
    m.getRogueLikeMapData().getDifficultyRuleArray().push(extra)
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), 0)
  }

  // Duplicate difficulty (both 4 rules and 2 rules)
  {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m.getRogueLikeMapData().getDifficultyRuleArray()[3].setDifficultyId(1)
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), 0)

    const m2 = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    const rules2 = m2.getRogueLikeMapData().getDifficultyRuleArray().slice(0, 2)
    rules2[1].setDifficultyId(1)
    m2.getRogueLikeMapData().setDifficultyRuleArray(rules2)
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m2, gcData), 0)
  }

  // Out-of-range difficultyId (0 or 5)
  for (const badId of [0, 5]) {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    const first = m.getRogueLikeMapData().getDifficultyRuleArray()[0]
    first.setDifficultyId(badId)
    m.getRogueLikeMapData().setDifficultyRuleArray([first])
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), 0)
  }

  // Out-of-range rlwCampaignId (<= 0) and levelId (<= 0)
  for (const badCampaignId of [0, -1]) {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m.getRogueLikeMapData().setRlwCampaignId(badCampaignId)
    assert.equal(
      internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData),
      internal.Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_01,
    )
  }
  for (const badLevelId of [0, -1]) {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m.getRogueLikeMapData().setLevelId(badLevelId)
    assert.equal(
      internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData),
      internal.Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_02,
    )
  }

  // Missing or duplicate templateWarRuleId
  {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m.getRogueLikeMapData().getDifficultyRuleArray()[0].setTemplateWarRuleId(99)
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), 0)

    const mDup = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    mDup.getRogueLikeMapData().getDifficultyRuleArray()[1].setTemplateWarRuleId(0)
    assert.equal(
      internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(mDup, gcData),
      internal.Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_07,
    )
  }

  // standardTurns < 1
  {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m.getRogueLikeMapData().getDifficultyRuleArray()[0].setStandardTurns(0)
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), 0)
  }

  // Negative score multiplier
  {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m.getRogueLikeMapData().getDifficultyRuleArray()[1].setScoreMultiplierPct(-1)
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), 0)
  }

  // Empty, bad length, or negative rarity multipliers
  {
    const mEmptyReward = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    mEmptyReward.getRogueLikeMapData().getDifficultyRuleArray()[0].setRewardRarityWeightMultipliers([])
    assert.equal(
      internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(mEmptyReward, gcData),
      internal.Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_12,
    )

    const mEmptyShop = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    mEmptyShop.getRogueLikeMapData().getDifficultyRuleArray()[0].setShopRarityWeightMultipliers([])
    assert.equal(
      internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(mEmptyShop, gcData),
      internal.Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_14,
    )

    const m1 = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m1.getRogueLikeMapData().getDifficultyRuleArray()[0].setRewardRarityWeightMultipliers([10, 20, 30, 40])
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m1, gcData), 0)

    const m2 = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m2.getRogueLikeMapData().getDifficultyRuleArray()[0].setShopRarityWeightMultipliers([10, -5, 20, 30, 40])
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m2, gcData), 0)
  }

  // PlayerRuleList: missing AI, missing human, multi-human, same-team AI ally, or invalid rlwAiCoId
  {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    const pList = m.getTemplateWarRuleArray()[0].getWarRuleCommonData().getPlayerRuleList()

    // Both human (no AI)
    pList[1].setRlwAiCoId(null)
    assert.equal(internal.PlayerRules_Utils.getErrorCodeForPlayerRuleList({
      playerRuleList: pList,
      gameConfig: gcData,
      playersCountUnneutral: 2,
      ruleAvailability: null,
      isCampaignMap: false,
      isRogueLikeMap: true,
    }), internal.Utils_ClientErrorCode.ClientErrorCode.PhWrRuleForPlayers_GetErrorCode_29)

    // Both AI (no human)
    pList[0].setRlwAiCoId(aiCoId)
    pList[1].setRlwAiCoId(aiCoId)
    assert.equal(internal.PlayerRules_Utils.getErrorCodeForPlayerRuleList({
      playerRuleList: pList,
      gameConfig: gcData,
      playersCountUnneutral: 2,
      ruleAvailability: null,
      isCampaignMap: false,
      isRogueLikeMap: true,
    }), internal.Utils_ClientErrorCode.ClientErrorCode.PhWrRuleForPlayers_GetErrorCode_30)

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

    // 3-player cases:
    const rule3 = internal.WarRules_Utils_Template.createDefault(1, 3, gcData)
    const pList3 = rule3.getWarRuleCommonData().getPlayerRuleList()

    // 2 human forces on the same team + 1 enemy AI -> rejected (exactly 1 human force required)
    pList3[0].setTeamIndex(1)
    pList3[0].setRlwAiCoId(null)
    pList3[1].setTeamIndex(1)
    pList3[1].setRlwAiCoId(null)
    pList3[2].setTeamIndex(2)
    pList3[2].setRlwAiCoId(aiCoId)
    assert.equal(internal.PlayerRules_Utils.getErrorCodeForPlayerRuleList({
      playerRuleList: pList3,
      gameConfig: gcData,
      playersCountUnneutral: 3,
      ruleAvailability: null,
      isCampaignMap: false,
      isRogueLikeMap: true,
    }), internal.Utils_ClientErrorCode.ClientErrorCode.PhWrRuleForPlayers_GetErrorCode_30)

    // 2 human forces on different teams + 1 enemy AI -> rejected
    pList3[1].setTeamIndex(2)
    pList3[2].setTeamIndex(3)
    assert.equal(internal.PlayerRules_Utils.getErrorCodeForPlayerRuleList({
      playerRuleList: pList3,
      gameConfig: gcData,
      playersCountUnneutral: 3,
      ruleAvailability: null,
      isCampaignMap: false,
      isRogueLikeMap: true,
    }), internal.Utils_ClientErrorCode.ClientErrorCode.PhWrRuleForPlayers_GetErrorCode_30)

    // 1 human force + 1 same-team AI ally + 1 enemy AI -> valid
    pList3[0].setTeamIndex(1)
    pList3[0].setRlwAiCoId(null)
    pList3[1].setTeamIndex(1)
    pList3[1].setRlwAiCoId(aiCoId)
    pList3[2].setTeamIndex(2)
    pList3[2].setRlwAiCoId(aiCoId)
    assert.equal(internal.PlayerRules_Utils.getErrorCodeForPlayerRuleList({
      playerRuleList: pList3,
      gameConfig: gcData,
      playersCountUnneutral: 3,
      ruleAvailability: null,
      isCampaignMap: false,
      isRogueLikeMap: true,
    }), 0)
  }
})

test('parseRarityWeightMultipliers, createDefaultRlwDifficultyRuleData, checkIsValidExtraLink, and getNeededLevelIdsForTimestampSync work as expected', async () => {
  const { internal } = await runtime

  assert.equal(internal.RogueLike_Utils.parseRarityWeightMultipliers(''), null)
  assert.equal(internal.RogueLike_Utils.parseRarityWeightMultipliers('  '), null)
  assert.deepEqual([...internal.RogueLike_Utils.parseRarityWeightMultipliers('0, 0, 0, 0, 100')], [0, 0, 0, 0, 100])
  assert.deepEqual([...internal.RogueLike_Utils.parseRarityWeightMultipliers('80,70,50,25,10')], [80, 70, 50, 25, 10])
  assert.equal(internal.RogueLike_Utils.parseRarityWeightMultipliers('10,20,30,40'), null)
  assert.equal(internal.RogueLike_Utils.parseRarityWeightMultipliers('10,-1,30,40,50'), null)
  assert.equal(internal.RogueLike_Utils.parseRarityWeightMultipliers('10,abc,30,40,50'), null)

  const expectedDefaults = [
    [1, [100, 75, 45, 15, 5]],
    [2, [80, 70, 50, 25, 10]],
    [3, [60, 65, 55, 35, 20]],
    [4, [40, 55, 60, 50, 35]],
  ]
  for (const [difficultyId, expected] of expectedDefaults) {
    const rule = internal.RogueLike_Utils.createDefaultRlwDifficultyRuleData(difficultyId, difficultyId - 1)
    assert.deepEqual([...rule.getRewardRarityWeightMultipliers()], expected)
    assert.deepEqual([...rule.getShopRarityWeightMultipliers()], expected)
    assert.equal(rule.getPostBattleTalentDrawCount() ?? null, null)
    assert.equal(rule.getPostBattleTalentChoiceCount() ?? null, null)
    assert.equal(rule.getPostBattleSkipRewardGold(), 100)
    assert.equal(rule.getShopTalentSlotCount() ?? null, null)
  }

  assert.deepEqual({ ...internal.RogueLike_Utils.parseOptionalIntegerInRange('', 0, 10) }, { isValid: true, value: null })
  assert.deepEqual({ ...internal.RogueLike_Utils.parseOptionalIntegerInRange('  ', 1, 10) }, { isValid: true, value: null })
  assert.deepEqual({ ...internal.RogueLike_Utils.parseOptionalIntegerInRange('0', 0, 10) }, { isValid: true, value: 0 })
  assert.deepEqual({ ...internal.RogueLike_Utils.parseOptionalIntegerInRange('10', 0, 10) }, { isValid: true, value: 10 })
  assert.deepEqual({ ...internal.RogueLike_Utils.parseOptionalIntegerInRange('11', 0, 10) }, { isValid: false, value: null })
  assert.deepEqual({ ...internal.RogueLike_Utils.parseOptionalIntegerInRange('-1', 0, 10) }, { isValid: false, value: null })
  assert.deepEqual({ ...internal.RogueLike_Utils.parseOptionalIntegerInRange('abc', 0, 10) }, { isValid: false, value: null })

  assert.equal(internal.RogueLike_Utils.checkIsValidExtraLink('https://example.com/rlw'), true)
  assert.equal(internal.RogueLike_Utils.checkIsValidExtraLink('  https://example.com'), false)
  assert.equal(internal.RogueLike_Utils.checkIsValidExtraLink('ftp://example.com'), false)

  const needed = internal.RogueLike_Utils.getNeededLevelIdsForTimestampSync(
    [
      { levelId: 1, timestamp: 100 },
      { levelId: 2, timestamp: 200 },
      { levelId: 3, timestamp: 300 },
    ],
    new Map([
      [1, 100],
      [2, 150],
    ]),
  )
  assert.deepEqual([...needed], [2, 3])
})

test('RLW difficulty rule helpers resolve, initialize, and toggle 1-4 rules cleanly', async () => {
  const { internal, FullConfig, MapRawData, TemplateWarRule, LanguageText, RogueLikeMapData, RlwDifficultyRuleData } = await runtime
  const gcData = loadGameConfig(internal, FullConfig)
  const aiCoId = gcData.getEnabledCoArrayForAi().find(v => v.getCoCategoryId() !== internal.Cos_Constants.CategoryId.Random).getCoId()
  const mapRawData = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })

  const rlwData = mapRawData.getRogueLikeMapData()
  rlwData.setDifficultyRuleArray([
    rlwData.getDifficultyRuleArray()[3],
    rlwData.getDifficultyRuleArray()[0],
  ])
  assert.deepEqual([...internal.RogueLike_Utils.getAvailableDifficultyIdArray(mapRawData)], [1, 4])

  assert.equal(internal.RogueLike_Utils.resolveSelectedDifficultyId({
    availableDifficultyIdArray: [1, 4],
    preferredDifficultyId: 2,
    fallbackDifficultyId: 4,
  }), 4)
  assert.equal(internal.RogueLike_Utils.resolveSelectedDifficultyId({
    availableDifficultyIdArray: [1, 2, 4],
    preferredDifficultyId: 3,
    fallbackDifficultyId: 3,
  }), 2)
  assert.equal(internal.RogueLike_Utils.resolveSelectedDifficultyId({
    availableDifficultyIdArray: [3, 4],
    preferredDifficultyId: 1,
    fallbackDifficultyId: 2,
  }), 3)
  assert.equal(internal.RogueLike_Utils.resolveSelectedDifficultyId({
    availableDifficultyIdArray: [],
    preferredDifficultyId: 1,
  }), null)

  // ensureAtLeastOneDifficultyRule initializes [Normal] when empty and leaves [Hard] untouched
  const emptyRlw = RogueLikeMapData.fromJson({ rlwCampaignId: 1, levelId: 1, revision: 0, difficultyRuleArray: [] })
  assert.equal(internal.RogueLike_Utils.ensureAtLeastOneDifficultyRule(emptyRlw, 0), true)
  assert.deepEqual(Array.from(emptyRlw.getDifficultyRuleArray(), r => r.getDifficultyId()), [2])
  assert.equal(internal.RogueLike_Utils.ensureAtLeastOneDifficultyRule(emptyRlw, 0), false)

  const hardOnly = RogueLikeMapData.fromJson({
    rlwCampaignId: 1,
    levelId: 1,
    revision: 0,
    difficultyRuleArray: [internal.RogueLike_Utils.createDefaultRlwDifficultyRuleData(3, 0).toJson()],
  })
  assert.equal(internal.RogueLike_Utils.ensureAtLeastOneDifficultyRule(hardOnly, 0), false)
  assert.deepEqual(Array.from(hardOnly.getDifficultyRuleArray(), r => r.getDifficultyId()), [3])

  // Cannot disable the last remaining rule
  assert.equal(internal.RogueLike_Utils.setDifficultyRuleEnabled({
    rogueLikeMapData: hardOnly,
    difficultyId: 3,
    isEnabled: false,
    defaultTemplateWarRuleId: 0,
  }), false)

  // Adding Easy places rules in canonical [1, 3] order
  assert.equal(internal.RogueLike_Utils.setDifficultyRuleEnabled({
    rogueLikeMapData: hardOnly,
    difficultyId: 1,
    isEnabled: true,
    defaultTemplateWarRuleId: 0,
  }), true)
  assert.deepEqual(Array.from(hardOnly.getDifficultyRuleArray(), r => r.getDifficultyId()), [1, 3])

  // Disabling Hard leaves [Easy], and re-enabling with cachedRule restores its fields
  const cachedHard = RlwDifficultyRuleData.fromJson({
    difficultyId: 3,
    templateWarRuleId: 1,
    standardTurns: 12,
    standardOperationsCount: 60,
    scoreMultiplierPct: 175,
    guaranteedScore: 2500,
    rewardRarityWeightMultipliers: [60, 65, 55, 35, 20],
    shopRarityWeightMultipliers: [60, 65, 55, 35, 20],
  })
  assert.equal(internal.RogueLike_Utils.setDifficultyRuleEnabled({
    rogueLikeMapData: hardOnly,
    difficultyId: 3,
    isEnabled: false,
    defaultTemplateWarRuleId: 0,
  }), true)
  assert.deepEqual(Array.from(hardOnly.getDifficultyRuleArray(), r => r.getDifficultyId()), [1])

  assert.equal(internal.RogueLike_Utils.setDifficultyRuleEnabled({
    rogueLikeMapData: hardOnly,
    difficultyId: 3,
    isEnabled: true,
    defaultTemplateWarRuleId: 0,
    cachedRule: cachedHard,
  }), true)
  assert.deepEqual(Array.from(hardOnly.getDifficultyRuleArray(), r => r.getDifficultyId()), [1, 3])
  assert.equal(hardOnly.getDifficultyRuleArray()[1].getGuaranteedScore(), 2500)
})

function makeCustomTalentGameConfig({ internal, FullConfig, CoBasicCfg, CoSkillCfg, RogueLikeTalentCfg }) {
  const { EnergyTypeId } = internal.Cos_Constants
  const { RarityId } = internal.RogueLike_Constants
  const bytes = readFileSync(new URL('../src/assets/resource/config/FullConfigC0000000.bin', import.meta.url))
  const fullConfig = FullConfig.decode(bytes)
  fullConfig.setCoBasic([
    CoBasicCfg.fromJson({ coId: 0, coCategoryId: 0, name: '(No CO)', coEnergyTypeId: EnergyTypeId.Dor, zoneRadius: 0, maxBoardCount: 0, isEnabled: true, isEnabledForRlw: true }),
    CoBasicCfg.fromJson({ coId: 101, coCategoryId: 101, name: 'DorZone2', coEnergyTypeId: EnergyTypeId.Dor, zoneRadius: 2, maxBoardCount: 1, isEnabled: true, isEnabledForRlw: true }),
    CoBasicCfg.fromJson({ coId: 201, coCategoryId: 201, name: 'TrilogyCo', coEnergyTypeId: EnergyTypeId.Trilogy, zoneRadius: 0, maxBoardCount: 0, isEnabled: true, isEnabledForRlw: true }),
  ])
  fullConfig.setCoSkill([
    CoSkillCfg.fromJson({ skillId: 1001 }),
    CoSkillCfg.fromJson({ skillId: 1002 }),
  ])
  fullConfig.setRogueLikeTalent([
    // Universal, unlimited stack, 2 passive skills per stack
    RogueLikeTalentCfg.fromJson({ talentId: 1, isEnabled: true, coEnergyTypeId: 0, rarity: RarityId.Common, baseWeight: 10, maxStackCount: 0, buyPrice: 100, sellPrice: 50, coZoneRadiusOffset: 0, additionalPassiveSkillIdList: [1001, 1002] }),
    // DoR only, maxStack 2, no zone restriction (compatible with CoId.Empty & DorZone2)
    RogueLikeTalentCfg.fromJson({ talentId: 2, isEnabled: true, coEnergyTypeId: EnergyTypeId.Dor, rarity: RarityId.Uncommon, baseWeight: 10, maxStackCount: 2, buyPrice: 150, sellPrice: 75, coZoneRadiusOffset: 1 }),
    // DoR with conMinCoZoneRadius = 2 (compatible with DorZone2, incompatible with CoId.Empty)
    RogueLikeTalentCfg.fromJson({ talentId: 3, isEnabled: true, coEnergyTypeId: EnergyTypeId.Dor, conMinCoZoneRadius: 2, rarity: RarityId.Rare, baseWeight: 10, maxStackCount: 1, buyPrice: 200, sellPrice: 100, coZoneRadiusOffset: 1 }),
    // Trilogy only
    RogueLikeTalentCfg.fromJson({ talentId: 4, isEnabled: true, coEnergyTypeId: EnergyTypeId.Trilogy, rarity: RarityId.Epic, baseWeight: 10, maxStackCount: 1, buyPrice: 300, sellPrice: 150, copOverridingBaseEnergy: 20000 }),
    // Mutex group 7 pair
    RogueLikeTalentCfg.fromJson({ talentId: 5, isEnabled: true, mutexGroupId: 7, coEnergyTypeId: 0, rarity: RarityId.Common, baseWeight: 10, maxStackCount: 0, buyPrice: 100, sellPrice: 50 }),
    RogueLikeTalentCfg.fromJson({ talentId: 6, isEnabled: true, mutexGroupId: 7, coEnergyTypeId: 0, rarity: RarityId.Common, baseWeight: 10, maxStackCount: 0, buyPrice: 100, sellPrice: 50 }),
    // Disabled talent
    RogueLikeTalentCfg.fromJson({ talentId: 7, isEnabled: false, coEnergyTypeId: 0, rarity: RarityId.Common, baseWeight: 10, maxStackCount: 0, buyPrice: 100, sellPrice: 50 }),
    // Enabled but baseWeight = 0
    RogueLikeTalentCfg.fromJson({ talentId: 8, isEnabled: true, coEnergyTypeId: 0, rarity: RarityId.Common, baseWeight: 0, maxStackCount: 0, buyPrice: 100, sellPrice: 50 }),
  ])
  return new internal.GameConfigs_GameConfig.GameConfig('TEST', fullConfig)
}

function make3PlayerRlwMap({ MapRawData, RlwDifficultyPlayerTalentData, playerTalentArray = [], p2CoId = 0, p3CoId = 101 }) {
  return MapRawData.fromJson({
    playersCountUnneutral: 3,
    tileDataArray: [],
    unitDataArray: [],
    templateWarRuleArray: [
      {
        ruleId: 0,
        ruleNameArray: [{ languageType: 1, text: 'Easy Rule' }],
        warRuleCommonData: {
          hasFogByDefault: false,
          playerRuleList: [
            { playerIndex: 1, teamIndex: 1, rlwAiCoId: null },
            { playerIndex: 2, teamIndex: 1, rlwAiCoId: p2CoId }, // same-team AI ally
            { playerIndex: 3, teamIndex: 2, rlwAiCoId: p3CoId }, // enemy AI
          ],
        },
      },
      {
        ruleId: 1,
        ruleNameArray: [{ languageType: 1, text: 'Hard Rule' }],
        warRuleCommonData: {
          hasFogByDefault: false,
          playerRuleList: [
            { playerIndex: 1, teamIndex: 1, rlwAiCoId: null },
            { playerIndex: 2, teamIndex: 1, rlwAiCoId: 201 },
            { playerIndex: 3, teamIndex: 2, rlwAiCoId: 201 },
          ],
        },
      },
    ],
    mapNameArray: [{ languageType: 1, text: 'RLW AI Talents Test' }],
    mapSimpleDialogueArray: [],
    tileCustomNameArray: [],
    unitCustomNameArray: [],
    rogueLikeMapData: {
      rlwCampaignId: 1,
      levelId: 1,
      revision: 0,
      difficultyRuleArray: [
        {
          difficultyId: 1,
          templateWarRuleId: 0,
          standardTurns: 10,
          standardOperationsCount: 50,
          scoreMultiplierPct: 100,
          guaranteedScore: 1000,
          rewardRarityWeightMultipliers: [100, 75, 45, 15, 5],
          shopRarityWeightMultipliers: [100, 75, 45, 15, 5],
          playerTalentArray: playerTalentArray.map(e => RlwDifficultyPlayerTalentData.fromJson(e).toJson()),
        },
        {
          difficultyId: 3,
          templateWarRuleId: 1,
          standardTurns: 8,
          standardOperationsCount: 40,
          scoreMultiplierPct: 150,
          guaranteedScore: 2000,
          rewardRarityWeightMultipliers: [60, 65, 55, 35, 20],
          shopRarityWeightMultipliers: [60, 65, 55, 35, 20],
          playerTalentArray: [
            { playerIndex: 3, ownedTalentArray: [{ talentId: 4, count: 1 }] },
          ],
        },
      ],
    },
  })
}

test('RLW difficulty playerTalentArray strict validation covers all rules including CoId.Empty and ally AI', async () => {
  const { internal, FullConfig, CoBasicCfg, CoSkillCfg, RogueLikeTalentCfg, MapRawData, RlwDifficultyPlayerTalentData } = await runtime
  const gcData = makeCustomTalentGameConfig({ internal, FullConfig, CoBasicCfg, CoSkillCfg, RogueLikeTalentCfg })
  const EC = internal.Utils_ClientErrorCode.ClientErrorCode

  // Valid: ally AI with CoId.Empty gets DoR talent without zone restriction (#2), enemy AI gets DoR zone>=2 (#3) + universal (#1)
  {
    const m = make3PlayerRlwMap({
      MapRawData,
      RlwDifficultyPlayerTalentData,
      p2CoId: 0,
      p3CoId: 101,
      playerTalentArray: [
        { playerIndex: 2, ownedTalentArray: [{ talentId: 2, count: 2 }] },
        { playerIndex: 3, ownedTalentArray: [{ talentId: 1, count: 50 }, { talentId: 3, count: 1 }] },
      ],
    })
    assert.equal(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), EC.NoError)
  }

  // CoId.Empty rejected for DoR talent requiring conMinCoZoneRadius >= 2 (#3)
  {
    const m = make3PlayerRlwMap({
      MapRawData,
      RlwDifficultyPlayerTalentData,
      p2CoId: 0,
      playerTalentArray: [{ playerIndex: 2, ownedTalentArray: [{ talentId: 3, count: 1 }] }],
    })
    assert.equal(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), EC.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_22)
  }

  // Out-of-range or duplicate playerIndex -> _16
  for (const entries of [
    [{ playerIndex: 0, ownedTalentArray: [{ talentId: 1, count: 1 }] }],
    [{ playerIndex: 4, ownedTalentArray: [{ talentId: 1, count: 1 }] }],
    [{ playerIndex: 2, ownedTalentArray: [{ talentId: 1, count: 1 }] }, { playerIndex: 2, ownedTalentArray: [{ talentId: 2, count: 1 }] }],
  ]) {
    const m = make3PlayerRlwMap({ MapRawData, RlwDifficultyPlayerTalentData, playerTalentArray: entries })
    assert.equal(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), EC.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_16)
  }

  // Human player (P1) forbidden -> _17
  {
    const m = make3PlayerRlwMap({
      MapRawData,
      RlwDifficultyPlayerTalentData,
      playerTalentArray: [{ playerIndex: 1, ownedTalentArray: [{ talentId: 1, count: 1 }] }],
    })
    assert.equal(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), EC.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_17)
  }

  // Empty ownedTalentArray -> _18
  {
    const m = make3PlayerRlwMap({
      MapRawData,
      RlwDifficultyPlayerTalentData,
      playerTalentArray: [{ playerIndex: 2, ownedTalentArray: [] }],
    })
    assert.equal(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), EC.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_18)
  }

  // Unknown or duplicate talentId -> _19
  for (const ownedTalentArray of [
    [{ talentId: 999, count: 1 }],
    [{ talentId: 1, count: 1 }, { talentId: 1, count: 2 }],
  ]) {
    const m = make3PlayerRlwMap({
      MapRawData,
      RlwDifficultyPlayerTalentData,
      playerTalentArray: [{ playerIndex: 2, ownedTalentArray }],
    })
    assert.equal(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), EC.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_19)
  }

  // Disabled (#7) or baseWeight <= 0 (#8) -> _20
  for (const talentId of [7, 8]) {
    const m = make3PlayerRlwMap({
      MapRawData,
      RlwDifficultyPlayerTalentData,
      playerTalentArray: [{ playerIndex: 2, ownedTalentArray: [{ talentId, count: 1 }] }],
    })
    assert.equal(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), EC.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_20)
  }

  // Invalid count (< 1, > maxStackCount, or > hard cap 100) -> _21
  for (const [talentId, count] of [[5, 0], [5, 101], [2, 3]]) {
    const m = make3PlayerRlwMap({
      MapRawData,
      RlwDifficultyPlayerTalentData,
      playerTalentArray: [{ playerIndex: 2, ownedTalentArray: [{ talentId, count }] }],
    })
    assert.equal(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), EC.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_21)
  }

  // Trilogy talent on DoR AI -> _22
  {
    const m = make3PlayerRlwMap({
      MapRawData,
      RlwDifficultyPlayerTalentData,
      p3CoId: 101,
      playerTalentArray: [{ playerIndex: 3, ownedTalentArray: [{ talentId: 4, count: 1 }] }],
    })
    assert.equal(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), EC.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_22)
  }

  // Mutex group conflict (#5 & #6) -> _23
  {
    const m = make3PlayerRlwMap({
      MapRawData,
      RlwDifficultyPlayerTalentData,
      playerTalentArray: [{ playerIndex: 3, ownedTalentArray: [{ talentId: 5, count: 1 }, { talentId: 6, count: 1 }] }],
    })
    assert.equal(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), EC.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_23)
  }

  // Additional skills > 100 (#1 has 2 passive skills per stack, 51 stacks = 102 > 100) -> _24
  {
    const m = make3PlayerRlwMap({
      MapRawData,
      RlwDifficultyPlayerTalentData,
      playerTalentArray: [{ playerIndex: 3, ownedTalentArray: [{ talentId: 1, count: 51 }] }],
    })
    assert.equal(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), EC.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_24)
  }
})

test('RLW difficulty player talent helpers edit, prune, and MeSimModel resets AI CO and talents on rule switch', async () => {
  const { internal, FullConfig, CoBasicCfg, CoSkillCfg, RogueLikeTalentCfg, MapRawData, RlwDifficultyPlayerTalentData, SerialWar } = await runtime
  const gcData = makeCustomTalentGameConfig({ internal, FullConfig, CoBasicCfg, CoSkillCfg, RogueLikeTalentCfg })
  const m = make3PlayerRlwMap({
    MapRawData,
    RlwDifficultyPlayerTalentData,
    p2CoId: 0,
    p3CoId: 101,
    playerTalentArray: [
      { playerIndex: 1, ownedTalentArray: [{ talentId: 1, count: 1 }] }, // invalid human
      { playerIndex: 2, ownedTalentArray: [{ talentId: 2, count: 5 }, { talentId: 7, count: 1 }] }, // over maxStack + disabled
      { playerIndex: 3, ownedTalentArray: [{ talentId: 5, count: 1 }, { talentId: 6, count: 1 }, { talentId: 1, count: 55 }] }, // mutex + over skill limit
      { playerIndex: 4, ownedTalentArray: [{ talentId: 1, count: 1 }] }, // out of range
    ],
  })

  const diff0 = m.getRogueLikeMapData().getDifficultyRuleArray()[0]
  const rule0 = m.getTemplateWarRuleArray()[0]
  assert.equal(internal.RogueLike_Utils.pruneInvalidDifficultyPlayerTalents({
    difficultyRule: diff0,
    templateWarRule: rule0,
    playersCountUnneutral: 3,
    gameConfig: gcData,
  }), true)
  assert.equal(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), 0)
  assert.deepEqual(
    Array.from(internal.RogueLike_Utils.getDifficultyPlayerOwnedTalentArray(diff0, 2), v => [v.getTalentId(), v.getCount()]),
    [[2, 2]],
  )
  assert.deepEqual(
    Array.from(internal.RogueLike_Utils.getDifficultyPlayerOwnedTalentArray(diff0, 3), v => [v.getTalentId(), v.getCount()]),
    [[1, 50], [5, 1]],
  )

  // MeSimModel switches between rule 0 (Easy) -> rule 1 (Hard) -> null (Custom)
  internal.GameConfigs_Provider._mockConfig = gcData
  const warData = SerialWar.fromJson({
    settingsForCommon: { configVersion: 'TEST', instanceWarRule: { templateWarRuleId: 0, warRuleCommonData: rule0.getWarRuleCommonData().toJson() } },
    playerManager: {
      players: [
        { playerIndex: 0, coId: 0 },
        { playerIndex: 1, coId: 101 },
        { playerIndex: 2, coId: 0 },
        { playerIndex: 3, coId: 0 },
      ],
    },
  })
  await internal.MapEditor_Models_MeSimModel.resetData(m, warData)

  // Rule 0: P2 gets CoId.Empty + talent #2 x2 (coZoneRadiusOffset=2), P3 gets CO 101 + #1 x50 + #5 x1
  await internal.MapEditor_Models_MeSimModel.resetDataByTemplateWarRuleId(0)
  let simPlayers = internal.MapEditor_Models_MeSimModel.getWarData().getPlayerManager().getPlayers()
  assert.equal(simPlayers[2].getCoId(), 0)
  assert.deepEqual(Array.from(simPlayers[2].getOwnedTalentArray(), v => [v.getTalentId(), v.getCount()]), [[2, 2]])
  assert.equal(simPlayers[2].getPlayerAttributeBonus().getCoZoneRadiusOffset(), 2)
  assert.equal(simPlayers[3].getCoId(), 101)
  assert.equal(simPlayers[3].getPlayerAttributeBonus().getAdditionalPassiveSkillIdList().length, 100)
  assert.equal(simPlayers[1].getOwnedTalentArray().length, 0)

  // Rule 1 (Hard): P2 & P3 become CO 201, P2 talents cleared, P3 gets talent #4 (copOverridingBaseEnergy=20000)
  await internal.MapEditor_Models_MeSimModel.resetDataByTemplateWarRuleId(1)
  simPlayers = internal.MapEditor_Models_MeSimModel.getWarData().getPlayerManager().getPlayers()
  assert.equal(simPlayers[2].getCoId(), 201)
  assert.equal(simPlayers[2].getOwnedTalentArray().length, 0)
  assert.equal(simPlayers[2].getPlayerAttributeBonus(), null)
  assert.equal(simPlayers[3].getCoId(), 201)
  assert.deepEqual(Array.from(simPlayers[3].getOwnedTalentArray(), v => [v.getTalentId(), v.getCount()]), [[4, 1]])
  assert.equal(simPlayers[3].getPlayerAttributeBonus().getCopOverridingBaseEnergy(), 20000)

  // Custom rule (null): all preset talents & bonuses cleared
  await internal.MapEditor_Models_MeSimModel.resetDataByTemplateWarRuleId(null)
  simPlayers = internal.MapEditor_Models_MeSimModel.getWarData().getPlayerManager().getPlayers()
  assert.equal(simPlayers[3].getOwnedTalentArray().length, 0)
  assert.equal(simPlayers[3].getPlayerAttributeBonus(), null)
})

test('MeRlwDifficultyPlayerTalentPanel splits selected/clear on left and available/rarity-filter on right', async () => {
  const { internal, FullConfig, CoBasicCfg, CoSkillCfg, RogueLikeTalentCfg, MapRawData, RlwDifficultyPlayerTalentData } = await runtime

  // Verify generated skin structure in AllSkins.json
  const allSkins = JSON.parse(readFileSync(new URL('../src/assets/resource/AllSkins.json', import.meta.url), 'utf8'))
  const skin = allSkins['mapEditors/views/MeRlwDifficultyPlayerTalentPanel.exml']
  assert.ok(skin, 'MeRlwDifficultyPlayerTalentPanel.exml must exist in AllSkins.json')
  const findById = (node, id) => {
    if (!node || typeof node !== 'object') return null
    if (node.id === id) return node
    for (const v of Object.values(node)) {
      if (Array.isArray(v)) {
        for (const item of v) {
          const found = findById(item, id)
          if (found) return found
        }
      } else {
        const found = findById(v, id)
        if (found) return found
      }
    }
    return null
  }
  const collectIds = (node, out = new Set()) => {
    if (!node || typeof node !== 'object') return out
    if (node.id) out.add(node.id)
    for (const v of Object.values(node)) {
      if (Array.isArray(v)) v.forEach(item => collectIds(item, out))
      else collectIds(v, out)
    }
    return out
  }
  const leftGroup = findById(skin, '_groupLeft')
  const rightGroup = findById(skin, '_groupRight')
  assert.ok(leftGroup, '_groupLeft must exist in skin')
  assert.ok(rightGroup, '_groupRight must exist in skin')
  const leftIds = collectIds(leftGroup)
  const rightIds = collectIds(rightGroup)
  for (const id of [
    '_labelSelectedTitle', '_btnToggleSelectedListMode', '_labelNoSelectedTalent',
    '_listSelectedTalent', '_listSelectedTalentBrief', '_btnClearForce', '_btnClearInvalid',
  ]) {
    assert.ok(leftIds.has(id), `_groupLeft must contain ${id}`)
  }
  const briefListNode = findById(leftGroup, '_listSelectedTalentBrief')
  assert.ok(findById(briefListNode, '_labelName'), '_listSelectedTalentBrief item skin must contain _labelName')
  assert.ok(findById(briefListNode, '_labelOwnedCount'), '_listSelectedTalentBrief item skin must contain _labelOwnedCount')
  for (const id of [
    '_labelAvailableTitle', '_labelNoAvailableTalent', '_listAvailableTalent',
    '_btnRarityAll', '_btnRarityCommon', '_btnRarityUncommon', '_btnRarityRare', '_btnRarityEpic', '_btnRarityLegendary',
  ]) {
    assert.ok(rightIds.has(id), `_groupRight must contain ${id}`)
  }
  assert.equal(findById(skin, '_btnToggleOnlySelected'), null)

  // Load MeRlwDifficultyPlayerTalentPanel in VM with lightweight UI mocks
  class FakeUiPanel {
    constructor() {
      this._openData = null
      this._uiListeners = []
    }
    getOpenData() { return this._openData }
    closePanel() {}
    _setNotifyListenerArray() {}
    _setUiListenerArray(arr) { this._uiListeners = arr }
    _setIsTouchMaskEnabled() {}
    _setIsCloseOnTouchedMask() {}
    _enableKeyEscapeToClosePanel() {}
    _enableDefaultOpenAndCloseAnimation() {}
    async _onClosed() {}
  }
  class FakeUiListItemRenderer {
    constructor() { this._openData = null }
    getOpenData() { return this._openData }
  }

  const panelInternal = {
    ...internal,
    FloatText: { show() {} },
    GamePanels_Dict: { getDict: () => ({ CommonInputIntegerPanel: {} }) },
    GamePanels_Manager: { openPanel() {} },
    Graphics_Constants: { ColorValue: { Yellow: 0xffff00, White: 0xffffff, Green: 0x00ff00, Red: 0xff0000, Dark: 0x888888 } },
    Helpers_ImageSource: { getCoHead: () => '' },
    Lang_TextType: { TextType: new Proxy({}, { get: (_, prop) => String(prop) }) },
    Lang_Utils: {
      getText: k => String(k),
      getFormattedText: (k, ...args) => `${String(k)}:${args.join(',')}`,
      getErrorText: code => `ERR_${code}`,
      getPlayerForceName: idx => `P${idx}`,
    },
    Sounds_Constants: { ShortSfxCode: { ButtonNeutral01: 1, ButtonCancel01: 2 } },
    Sounds_SoundPlayer: { playShortSfx() {} },
    Ui_Components_UiPanel: { UiPanel: FakeUiPanel },
    Ui_Components_UiListItemRenderer: { UiListItemRenderer: FakeUiListItemRenderer },
  }
  const compiled = ts.transpileModule(
    readFileSync(new URL('../src/mapEditors/views/MeRlwDifficultyPlayerTalentPanel.ts', import.meta.url), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const context = {
    exports: {},
    require(specifier) {
      if (specifier.endsWith('/internal.ts') || specifier.endsWith('/internal')) return panelInternal
      throw new Error(`Unexpected import ${specifier}`)
    },
  }
  vm.runInNewContext(compiled, context)
  const { Panel } = context.exports

  const createLabel = () => ({
    text: '',
    langText: '',
    visible: true,
    color: 0,
    setText(v) { this.text = v },
    setLangText(v) { this.langText = v },
    setTextColor(v) { this.color = v },
    setIsVisible(v) { this.visible = v },
  })
  const createButton = () => ({
    langText: '',
    visible: true,
    bold: false,
    color: 0,
    setLangText(v) { this.langText = v },
    setIsVisible(v) { this.visible = v },
    setTextBold(v) { this.bold = v },
    setTextColor(v) { this.color = v },
  })
  const createScrollList = () => ({
    rendererClass: null,
    data: [],
    visible: true,
    lastResetPosition: null,
    setItemRendererClass(cls) { this.rendererClass = cls },
    setIsVisible(v) { this.visible = v },
    async bindData(arr, resetPosition = false) {
      this.data = [...arr]
      this.lastResetPosition = resetPosition
    },
    async removeAllItems() { this.data = [] },
  })

  const panel = new Panel()
  panel._imgMask = {}
  panel._group = {}
  panel._labelTitle = createLabel()
  panel._groupPlayerSwitch = { visible: true, setIsVisible(v) { this.visible = v } }
  panel._imgCoHead = { source: '', loadSource(v) { this.source = v } }
  panel._labelPlayer = createLabel()
  panel._btnPreviousPlayer = createButton()
  panel._btnNextPlayer = createButton()
  panel._btnClose = createButton()
  panel._labelSelectedTitle = createLabel()
  panel._btnToggleSelectedListMode = createButton()
  panel._labelNoSelectedTalent = createLabel()
  panel._listSelectedTalent = createScrollList()
  panel._listSelectedTalentBrief = createScrollList()
  panel._btnClearForce = createButton()
  panel._btnClearInvalid = createButton()
  panel._labelAvailableTitle = createLabel()
  panel._btnRarityAll = createButton()
  panel._btnRarityCommon = createButton()
  panel._btnRarityUncommon = createButton()
  panel._btnRarityRare = createButton()
  panel._btnRarityEpic = createButton()
  panel._btnRarityLegendary = createButton()
  panel._labelNoAvailableTalent = createLabel()
  panel._listAvailableTalent = createScrollList()
  panel._labelStatus = createLabel()
  panel.updateOnLoadedSkin()

  const click = async (btn) => {
    const listener = panel._uiListeners.find(v => v.ui === btn)
    assert.ok(listener, 'Expected listener for button')
    await listener.callback.call(panel)
    await new Promise(resolve => setImmediate(resolve))
  }

  const gcData = makeCustomTalentGameConfig({ internal, FullConfig, CoBasicCfg, CoSkillCfg, RogueLikeTalentCfg })
  const m = make3PlayerRlwMap({
    MapRawData,
    RlwDifficultyPlayerTalentData,
    p2CoId: 0,
    p3CoId: 101,
    playerTalentArray: [
      { playerIndex: 2, ownedTalentArray: [{ talentId: 2, count: 1 }, { talentId: 7, count: 1 }] }, // valid Uncommon + disabled invalid
      { playerIndex: 3, ownedTalentArray: [{ talentId: 3, count: 1 }] },
    ],
  })
  const diff0 = m.getRogueLikeMapData().getDifficultyRuleArray()[0]
  let isReviewing = false
  let modifiedCount = 0
  const fakeWar = {
    getTemplateWarRuleArray: () => m.getTemplateWarRuleArray(),
    getPlayersCountUnneutral: () => 3,
    getGcData: () => gcData,
    getIsReviewingMap: () => isReviewing,
    setIsMapModified() {},
  }

  panel._openData = { war: fakeWar, difficultyRule: diff0, onModified: () => { ++modifiedCount } }
  await panel._doApplyOpenData()

  // Default mode is brief list: brief list visible & populated, regular list hidden & cleared, toggle button shows B1187 (Detailed)
  assert.equal(panel._listSelectedTalentBrief.visible, true)
  assert.equal(panel._listSelectedTalent.visible, false)
  assert.equal(panel._btnToggleSelectedListMode.langText, 'B1187')
  assert.deepEqual(panel._listSelectedTalentBrief.data.map(v => v.talentId), [7, 2])
  assert.deepEqual(panel._listSelectedTalent.data, [])
  assert.deepEqual(panel._listAvailableTalent.data.map(v => v.talentId), [1, 5, 6, 2])
  assert.equal(panel._btnClearForce.visible, true)
  assert.equal(panel._btnClearInvalid.visible, true)

  // Verify brief renderer formatting for both valid and missing-config talents
  const briefRenderer = new panel._listSelectedTalentBrief.rendererClass()
  briefRenderer._labelName = createLabel()
  briefRenderer._labelOwnedCount = createLabel()
  briefRenderer._openData = panel._listSelectedTalentBrief.data.find(v => v.talentId === 2)
  briefRenderer._doApplyOpenData()
  assert.equal(briefRenderer._labelOwnedCount.text, 'x 1/2')
  assert.equal(briefRenderer._labelOwnedCount.color, 0x69F0AE)
  briefRenderer._openData = { talentId: 9999, cfg: null, count: 3, maxAllowed: 0, gameConfig: gcData }
  briefRenderer._doApplyOpenData()
  assert.equal(briefRenderer._labelName.text, '#9999')
  assert.equal(briefRenderer._labelName.color, 0xff0000)
  assert.equal(briefRenderer._labelOwnedCount.text, 'x 3')
  assert.equal(briefRenderer._labelOwnedCount.color, 0xff0000)

  // Toggle to regular list: regular list visible & populated, brief list hidden & cleared, toggle button shows B1186 (Brief)
  await click(panel._btnToggleSelectedListMode)
  assert.equal(panel._listSelectedTalent.visible, true)
  assert.equal(panel._listSelectedTalentBrief.visible, false)
  assert.equal(panel._btnToggleSelectedListMode.langText, 'B1186')
  assert.deepEqual(panel._listSelectedTalent.data.map(v => v.talentId), [7, 2])
  assert.deepEqual(panel._listSelectedTalentBrief.data, [])
  assert.equal(panel._listSelectedTalent.lastResetPosition, true)

  // Rarity filter (Common) filters only the right list; left list keeps showing all selected talents for P2
  await click(panel._btnRarityCommon)
  assert.deepEqual(panel._listSelectedTalent.data.map(v => v.talentId), [7, 2])
  assert.deepEqual(panel._listAvailableTalent.data.map(v => v.talentId), [1, 5, 6])
  assert.equal(panel._listAvailableTalent.lastResetPosition, true)
  assert.equal(panel._listSelectedTalent.lastResetPosition, false)

  // Selecting talent #5 updates left list and keeps right list order stable
  panel.setTalentCountForSelectedPlayer(5, 1)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(panel._listSelectedTalent.data.map(v => [v.talentId, v.count]), [[5, 1], [7, 1], [2, 1]])
  assert.deepEqual(panel._listAvailableTalent.data.map(v => [v.talentId, v.count]), [[1, 0], [5, 1], [6, 0]])
  assert.equal(modifiedCount, 1)

  // Toggle back to brief list: reflects updated selected talents
  await click(panel._btnToggleSelectedListMode)
  assert.equal(panel._listSelectedTalentBrief.visible, true)
  assert.equal(panel._listSelectedTalent.visible, false)
  assert.equal(panel._btnToggleSelectedListMode.langText, 'B1187')
  assert.deepEqual(panel._listSelectedTalentBrief.data.map(v => [v.talentId, v.count]), [[5, 1], [7, 1], [2, 1]])
  assert.deepEqual(panel._listSelectedTalent.data, [])

  // Clear invalid removes disabled #7 while preserving valid #5 and #2
  await click(panel._btnClearInvalid)
  assert.deepEqual(panel._listSelectedTalentBrief.data.map(v => [v.talentId, v.count]), [[5, 1], [2, 1]])

  // Clear force clears P2 only
  await click(panel._btnClearForce)
  assert.deepEqual(panel._listSelectedTalentBrief.data, [])
  assert.equal(panel._labelNoSelectedTalent.visible, true)

  // Switch to P3 (DorZone2): left shows P3's selected #3 even while right filter is Common
  await click(panel._btnNextPlayer)
  assert.deepEqual(panel._listSelectedTalentBrief.data.map(v => [v.talentId, v.count]), [[3, 1]])
  assert.deepEqual(panel._listAvailableTalent.data.map(v => v.talentId), [1, 5, 6])

  // Switch right filter back to All: P3 sees compatible Rare #3 as well
  await click(panel._btnRarityAll)
  assert.deepEqual(panel._listAvailableTalent.data.map(v => v.talentId), [1, 5, 6, 2, 3])

  // Toggle to regular mode, then re-open in reviewing mode: resets back to default brief mode and hides both clear buttons
  await click(panel._btnToggleSelectedListMode)
  assert.equal(panel._listSelectedTalent.visible, true)
  isReviewing = true
  await panel._doApplyOpenData()
  assert.equal(panel._listSelectedTalentBrief.visible, true)
  assert.equal(panel._listSelectedTalent.visible, false)
  assert.equal(panel._btnToggleSelectedListMode.langText, 'B1187')
  assert.equal(panel._btnClearForce.visible, false)
  assert.equal(panel._btnClearInvalid.visible, false)

  // Closing clears all lists
  await panel._onClosed()
  assert.deepEqual(panel._listSelectedTalent.data, [])
  assert.deepEqual(panel._listSelectedTalentBrief.data, [])
  assert.deepEqual(panel._listAvailableTalent.data, [])
})

test('RLW map validation validates postBattleTalentDrawCount, postBattleTalentChoiceCount, postBattleSkipRewardGold, and shopTalentSlotCount', async () => {
  const { internal, FullConfig, MapRawData, TemplateWarRule, LanguageText } = await runtime
  const gcData = loadGameConfig(internal, FullConfig)
  const aiCoId = gcData.getEnabledCoArrayForAi().find(v => v.getCoCategoryId() !== internal.Cos_Constants.CategoryId.Random).getCoId()
  const { ClientErrorCode } = internal.Utils_ClientErrorCode

  // Boundary valid values: drawCount=0..10, choiceCount=1..10, skipGold=0..max, slotCount=0..20
  {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    const rule = m.getRogueLikeMapData().getDifficultyRuleArray()[0]
    rule.setPostBattleTalentDrawCount(0)
    rule.setPostBattleTalentChoiceCount(1)
    rule.setPostBattleSkipRewardGold(0)
    rule.setShopTalentSlotCount(0)
    assert.equal(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), ClientErrorCode.NoError)

    rule.setPostBattleTalentDrawCount(10)
    rule.setPostBattleTalentChoiceCount(10)
    rule.setPostBattleSkipRewardGold(250)
    rule.setShopTalentSlotCount(20)
    assert.equal(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData), ClientErrorCode.NoError)
  }

  // Invalid drawCount (< 0 or > 10) -> error 26
  for (const bad of [-1, 11]) {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m.getRogueLikeMapData().getDifficultyRuleArray()[0].setPostBattleTalentDrawCount(bad)
    assert.equal(
      internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData),
      ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_26,
    )
  }

  // Invalid choiceCount (< 1 or > 10) -> error 27
  for (const bad of [0, 11]) {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m.getRogueLikeMapData().getDifficultyRuleArray()[0].setPostBattleTalentChoiceCount(bad)
    assert.equal(
      internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData),
      ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_27,
    )
  }

  // Invalid skipRewardGold (< 0) -> error 28
  {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m.getRogueLikeMapData().getDifficultyRuleArray()[0].setPostBattleSkipRewardGold(-1)
    assert.equal(
      internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData),
      ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_28,
    )
  }

  // Invalid shopTalentSlotCount (< 0 or > 20) -> error 29
  for (const bad of [-1, 21]) {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m.getRogueLikeMapData().getDifficultyRuleArray()[0].setShopTalentSlotCount(bad)
    assert.equal(
      internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m, gcData),
      ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_29,
    )
  }
})


