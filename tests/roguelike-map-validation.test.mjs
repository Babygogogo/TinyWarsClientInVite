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

  // Non-consecutive subsets of 1, 2, and 3 distinct difficulties and [0, 0, 0, 0, 0] weights are valid
  for (const subset of [[2], [1, 4], [2, 3, 4]]) {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    const rulesById = new Map(m.getRogueLikeMapData().getDifficultyRuleArray().map(r => [r.getDifficultyId(), r]))
    m.getRogueLikeMapData().setDifficultyRuleArray(subset.map(id => rulesById.get(id)))
    assert.equal(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m), 0, `Subset [${subset.join(',')}] should be valid`)
  }

  {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m.getRogueLikeMapData().getDifficultyRuleArray()[0].setRewardRarityWeightMultipliers([0, 0, 0, 0, 0])
    m.getRogueLikeMapData().getDifficultyRuleArray()[0].setShopRarityWeightMultipliers([0, 0, 0, 0, 0])
    assert.equal(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m), 0)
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
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m), 0)
  }

  // More than 4 difficulty rules (> 4)
  {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    const extra = m.getRogueLikeMapData().getDifficultyRuleArray()[0].clone()
    extra.setDifficultyId(4)
    m.getRogueLikeMapData().getDifficultyRuleArray().push(extra)
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m), 0)
  }

  // Duplicate difficulty (both 4 rules and 2 rules)
  {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m.getRogueLikeMapData().getDifficultyRuleArray()[3].setDifficultyId(1)
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m), 0)

    const m2 = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    const rules2 = m2.getRogueLikeMapData().getDifficultyRuleArray().slice(0, 2)
    rules2[1].setDifficultyId(1)
    m2.getRogueLikeMapData().setDifficultyRuleArray(rules2)
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m2), 0)
  }

  // Out-of-range difficultyId (0 or 5)
  for (const badId of [0, 5]) {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    const first = m.getRogueLikeMapData().getDifficultyRuleArray()[0]
    first.setDifficultyId(badId)
    m.getRogueLikeMapData().setDifficultyRuleArray([first])
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m), 0)
  }

  // Out-of-range rlwCampaignId (<= 0) and levelId (<= 0)
  for (const badCampaignId of [0, -1]) {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m.getRogueLikeMapData().setRlwCampaignId(badCampaignId)
    assert.equal(
      internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m),
      internal.Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_01,
    )
  }
  for (const badLevelId of [0, -1]) {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m.getRogueLikeMapData().setLevelId(badLevelId)
    assert.equal(
      internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m),
      internal.Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_02,
    )
  }

  // Missing or duplicate templateWarRuleId
  {
    const m = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m.getRogueLikeMapData().getDifficultyRuleArray()[0].setTemplateWarRuleId(99)
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m), 0)

    const mDup = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    mDup.getRogueLikeMapData().getDifficultyRuleArray()[1].setTemplateWarRuleId(0)
    assert.equal(
      internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(mDup),
      internal.Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_07,
    )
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

  // Empty, bad length, or negative rarity multipliers
  {
    const mEmptyReward = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    mEmptyReward.getRogueLikeMapData().getDifficultyRuleArray()[0].setRewardRarityWeightMultipliers([])
    assert.equal(
      internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(mEmptyReward),
      internal.Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_12,
    )

    const mEmptyShop = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    mEmptyShop.getRogueLikeMapData().getDifficultyRuleArray()[0].setShopRarityWeightMultipliers([])
    assert.equal(
      internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(mEmptyShop),
      internal.Utils_ClientErrorCode.ClientErrorCode.RogueLike_Utils_GetErrorCodeForRogueLikeMapData_14,
    )

    const m1 = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m1.getRogueLikeMapData().getDifficultyRuleArray()[0].setRewardRarityWeightMultipliers([10, 20, 30, 40])
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m1), 0)

    const m2 = makeValidRlwMapData({ internal, MapRawData, TemplateWarRule, LanguageText, gcData, aiCoId })
    m2.getRogueLikeMapData().getDifficultyRuleArray()[0].setShopRarityWeightMultipliers([10, -5, 20, 30, 40])
    assert.notEqual(internal.RogueLike_Utils.getErrorCodeForRogueLikeMapData(m2), 0)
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
  }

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
