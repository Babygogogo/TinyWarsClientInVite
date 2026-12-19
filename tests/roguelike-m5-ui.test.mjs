import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadModules } from './helpers/load-modules.mjs'

const runtime = (async () => {
  const module = await loadModules(fileURLToPath(new URL('../src/proto/schema/CommonProto/Config/FullConfig.ts', import.meta.url)))
  const proto = {}
  for (const name of [
    'Config/FullConfig',
    'Config/RogueLikeTalentCfg',
    'Config/RogueLikeGlobalCfg',
    'RogueLike/OwnedTalentData',
    'Config/TileCategoryCfg',
    'Config/UnitCategoryCfg',
    'Config/WeatherCategoryCfg',
    'WarSerialization/PlayerAttributeBonus',
  ]) {
    Object.assign(proto, await module(fileURLToPath(new URL(`../src/proto/schema/CommonProto/${name}.ts`, import.meta.url))))
  }

  const textMap = {
    RlwRarityCommon: 'Common',
    RlwRarityRare: 'Rare',
    RlwRarityLegendary: 'Legendary',
    B1489: 'CO Max Board Count Offset',
    CoBoardCostPercentageOffset: 'CO Board Cost Offset',
    CoZoneRadiusOffset: 'CO Zone Radius Offset',
    CopOverridingBaseEnergy: 'COP Base Energy',
    ScopOverridingBaseEnergy: 'SCOP Base Energy',
    B0576: 'Passive',
    B0577: 'COP',
    B0578: 'SCOP',
    None: 'None',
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
    Lang_TextType: {
      TextType: Object.fromEntries(Object.keys(textMap).map(k => [k, k])),
    },
    Lang_Utils: {
      getText: key => textMap[key] ?? String(key),
      getCurrentLanguageType: () => 1,
    },
    Urls_Utils: {
      checkIsValidHttp: () => true,
    },
    Utils_ClientErrorCode: {
      ClientErrorCode: { NoError: 0 },
    },
  }

  const files = [
    ['Numbers_Constants', 'numbers/Constants'],
    ['Numbers_Utils', 'numbers/Utils'],
    ['Helpers_Collection', 'helpers/Collection'],
    ['ForceSkins_Constants', 'forceSkins/Constants'],
    ['Lang_Constants', 'lang/Constants'],
    ['WarTypes_Constants', 'warTypes/Constants'],
    ['GameModes_Constants', 'gameModes/Constants'],
    ['Tiles_Constants_Common', 'tiles/constants/Common'],
    ['Units_Constants', 'units/Constants'],
    ['Weathers_Constants', 'weathers/Constants'],
    ['Cos_Constants', 'cos/Constants'],
    ['CoSkills_Constants', 'coSkills/Constants'],
    ['Players_Constants', 'players/Constants'],
    ['Players_Utils_Common', 'players/utils/Common'],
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
      require(specifier) {
        if (specifier.endsWith('/internal.ts') || specifier.endsWith('/internal')) return internal
        if (specifier.includes('/proto/schema/CommonProto/')) {
          return proto
        }
        throw new Error(`Unexpected import ${specifier} in ${filename}`)
      },
    }
    vm.runInNewContext(compiled, context)
    internal[name] = context.exports
  }

  return { proto, internal }
})()

test('createDefaultSkinIdArray preserves valid distinct skins and falls back to [1..N]', async () => {
  const { internal } = await runtime
  const { createDefaultSkinIdArray } = internal.RogueLike_Utils

  assert.deepEqual(Array.from(createDefaultSkinIdArray(4, null)), [1, 2, 3, 4])
  assert.deepEqual(Array.from(createDefaultSkinIdArray(3, [5, 2, 8])), [5, 2, 8])
  assert.deepEqual(Array.from(createDefaultSkinIdArray(3, [1, 1, 2])), [1, 2, 3])
  assert.deepEqual(Array.from(createDefaultSkinIdArray(3, [0, 2, 3])), [1, 2, 3])
  assert.deepEqual(Array.from(createDefaultSkinIdArray(3, [1, 9, 3])), [1, 2, 3])
  assert.deepEqual(Array.from(createDefaultSkinIdArray(3, [4, 5])), [1, 2, 3])
  assert.deepEqual(Array.from(createDefaultSkinIdArray(0, [1])), [])
})

test('tickDistinctSkinId cycles 1..8 and swaps to keep all force skins mutually distinct', async () => {
  const { internal } = await runtime
  const { tickDistinctSkinId } = internal.RogueLike_Utils

  // Cycling slot 1 from 1 -> 2 swaps with slot 2 (which held 2)
  assert.deepEqual(Array.from(tickDistinctSkinId([1, 2, 3], 1)), [2, 1, 3])
  // Cycling slot 3 from 8 -> 1 wraps cleanly
  assert.deepEqual(Array.from(tickDistinctSkinId([2, 3, 8], 3)), [2, 3, 1])
  // Cycling into a slot held by another player swaps them
  assert.deepEqual(Array.from(tickDistinctSkinId([2, 3, 8], 2)), [2, 4, 8])
  assert.deepEqual(Array.from(tickDistinctSkinId([2, 4, 8], 1)), [3, 4, 8])
  // Out-of-bounds playerIndex leaves array intact
  assert.deepEqual(Array.from(tickDistinctSkinId([1, 2], 0)), [1, 2])
  assert.deepEqual(Array.from(tickDistinctSkinId([1, 2], 3)), [1, 2])

  // Verify invariant over 20 cycles
  let skins = [1, 2, 3, 4]
  for (let i = 0; i < 20; ++i) {
    skins = tickDistinctSkinId(skins, (i % 4) + 1)
    assert.equal(new Set(skins).size, 4)
    assert.ok(skins.every(s => s >= 1 && s <= 8))
  }
})

test('getRarityNameTextType and getRarityColor cover all rarities', async () => {
  const { internal } = await runtime
  const { getRarityNameTextType, getRarityColor } = internal.RogueLike_Utils
  const { RarityId } = internal.RogueLike_Constants

  assert.equal(RarityId.Common, 1)
  assert.equal(RarityId.Rare, 2)
  assert.equal(RarityId.Legendary, 3)

  assert.equal(getRarityNameTextType(1), 'RlwRarityCommon')
  assert.equal(getRarityNameTextType(2), 'RlwRarityRare')
  assert.equal(getRarityNameTextType(3), 'RlwRarityLegendary')
  assert.throws(() => getRarityNameTextType(0))
  assert.throws(() => getRarityNameTextType(4))

  const colors = [1, 2, 3].map(r => getRarityColor(r))
  assert.equal(new Set(colors).size, 3)
})

test('checkIsCoCompatibleWithTalent enforces coEnergyTypeId, conMinCoZoneRadius, and conMaxCoZoneRadius', async () => {
  const { proto, internal } = await runtime
  const { checkIsCoCompatibleWithTalent } = internal.RogueLike_Utils
  const { EnergyTypeId } = internal.Cos_Constants
  const { GameConfig } = internal.GameConfigs_GameConfig

  const rawConfig = proto.FullConfig.fromJson({
    System: [{}],
    CoBasic: [
      { coId: 101, coEnergyTypeId: EnergyTypeId.Dor, zoneRadius: 0, isEnabled: true, isEnabledForRlw: true },
      { coId: 102, coEnergyTypeId: EnergyTypeId.Dor, zoneRadius: 1, isEnabled: true, isEnabledForRlw: true },
      { coId: 103, coEnergyTypeId: EnergyTypeId.Dor, zoneRadius: 2, isEnabled: true, isEnabledForRlw: true },
      { coId: 104, coEnergyTypeId: EnergyTypeId.Dor, zoneRadius: 3, isEnabled: true, isEnabledForRlw: true },
      { coId: 201, coEnergyTypeId: EnergyTypeId.Trilogy, zoneRadius: 0, isEnabled: true, isEnabledForRlw: true },
    ],
    RogueLikeGlobal: [{
      postBattleTalentChoiceCount: 3,
      shopTalentSlotCount: 4,
      rerollBasePrice: 100,
      rerollPriceIncrement: 50,
    }],
    RogueLikeTalent: [
      { talentId: 1, isEnabled: true, coEnergyTypeId: 0, rarity: 1, baseWeight: 10, maxStackCount: 0, buyPrice: 100, buyPriceIncrement: 0, sellPrice: 50 },
      { talentId: 2, isEnabled: true, coEnergyTypeId: 0, conMinCoZoneRadius: 0, rarity: 2, baseWeight: 10, maxStackCount: 0, buyPrice: 100, buyPriceIncrement: 0, sellPrice: 50 },
      { talentId: 3, isEnabled: true, coEnergyTypeId: EnergyTypeId.Dor, conMinCoZoneRadius: 2, rarity: 3, baseWeight: 10, maxStackCount: 0, buyPrice: 100, buyPriceIncrement: 0, sellPrice: 50 },
      { talentId: 4, isEnabled: true, coEnergyTypeId: 0, conMaxCoZoneRadius: 0, rarity: 2, baseWeight: 10, maxStackCount: 0, buyPrice: 100, buyPriceIncrement: 0, sellPrice: 50 },
      { talentId: 5, isEnabled: true, coEnergyTypeId: EnergyTypeId.Dor, conMaxCoZoneRadius: 2, rarity: 3, baseWeight: 10, maxStackCount: 0, buyPrice: 100, buyPriceIncrement: 0, sellPrice: 50 },
      { talentId: 6, isEnabled: true, coEnergyTypeId: 0, conMinCoZoneRadius: 1, conMaxCoZoneRadius: 2, rarity: 3, baseWeight: 10, maxStackCount: 0, buyPrice: 100, buyPriceIncrement: 0, sellPrice: 50 },
      { talentId: 7, isEnabled: true, coEnergyTypeId: EnergyTypeId.Dor, conMinCoZoneRadius: 2, conMaxCoZoneRadius: 2, rarity: 3, baseWeight: 10, maxStackCount: 0, buyPrice: 100, buyPriceIncrement: 0, sellPrice: 50 },
    ],
  })

  const gcData = new GameConfig('test', rawConfig)
  const tAny = gcData.getRogueLikeTalentCfg(1)
  const tMin0 = gcData.getRogueLikeTalentCfg(2)
  const tMin2 = gcData.getRogueLikeTalentCfg(3)
  const tMax0 = gcData.getRogueLikeTalentCfg(4)
  const tMax2 = gcData.getRogueLikeTalentCfg(5)
  const tRange12 = gcData.getRogueLikeTalentCfg(6)
  const tExact2 = gcData.getRogueLikeTalentCfg(7)

  assert.equal(checkIsCoCompatibleWithTalent(gcData, tAny, 101, EnergyTypeId.Dor), true)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tAny, 201, EnergyTypeId.Trilogy), true)

  assert.equal(checkIsCoCompatibleWithTalent(gcData, tMin0, 101, EnergyTypeId.Dor), true)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tMin0, 102, EnergyTypeId.Dor), true)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tMin0, 103, EnergyTypeId.Dor), true)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tMin0, 104, EnergyTypeId.Dor), true)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tMin0, 201, EnergyTypeId.Trilogy), false)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tMin0, 999, EnergyTypeId.Dor), false)

  assert.equal(checkIsCoCompatibleWithTalent(gcData, tMin2, 101, EnergyTypeId.Dor), false)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tMin2, 102, EnergyTypeId.Dor), false)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tMin2, 103, EnergyTypeId.Dor), true)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tMin2, 104, EnergyTypeId.Dor), true)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tMin2, 201, EnergyTypeId.Trilogy), false)

  assert.equal(checkIsCoCompatibleWithTalent(gcData, tMax0, 101, EnergyTypeId.Dor), true)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tMax0, 102, EnergyTypeId.Dor), false)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tMax0, 103, EnergyTypeId.Dor), false)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tMax0, 201, EnergyTypeId.Trilogy), false)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tMax0, 999, EnergyTypeId.Dor), false)

  assert.equal(checkIsCoCompatibleWithTalent(gcData, tMax2, 101, EnergyTypeId.Dor), true)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tMax2, 102, EnergyTypeId.Dor), true)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tMax2, 103, EnergyTypeId.Dor), true)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tMax2, 104, EnergyTypeId.Dor), false)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tMax2, 201, EnergyTypeId.Trilogy), false)

  assert.equal(checkIsCoCompatibleWithTalent(gcData, tRange12, 101, EnergyTypeId.Dor), false)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tRange12, 102, EnergyTypeId.Dor), true)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tRange12, 103, EnergyTypeId.Dor), true)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tRange12, 104, EnergyTypeId.Dor), false)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tRange12, 201, EnergyTypeId.Trilogy), false)

  assert.equal(checkIsCoCompatibleWithTalent(gcData, tExact2, 102, EnergyTypeId.Dor), false)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tExact2, 103, EnergyTypeId.Dor), true)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tExact2, 104, EnergyTypeId.Dor), false)
  assert.equal(checkIsCoCompatibleWithTalent(gcData, tExact2, 201, EnergyTypeId.Trilogy), false)
})

test('AllSkins.json, Dict.ts, and internal.ts register all 7 M5 RLW panels and SpmMainMenuPanel entry', () => {
  const allSkins = JSON.parse(readFileSync(new URL('../src/assets/resource/AllSkins.json', import.meta.url), 'utf8'))
  const dictSrc = readFileSync(new URL('../src/gamePanels/Dict.ts', import.meta.url), 'utf8')
  const internalSrc = readFileSync(new URL('../src/internal.ts', import.meta.url), 'utf8')
  const campaignListSrc = readFileSync(new URL('../src/rogueLike/views/RlwCampaignListPanel.ts', import.meta.url), 'utf8')

  const expectedPanels = [
    'RlwAllTalentListPanel',
    'RlwCampaignListPanel',
    'RlwCampPanel',
    'RlwOwnedTalentListPanel',
    'RlwPostBattleConfirmPanel',
    'RlwTalentRewardPanel',
    'RlwRunSummaryPanel',
    'RlwLeaderboardPanel',
  ]

  for (const panelName of expectedPanels) {
    const skinKey = `rogueLike/views/${panelName}.exml`
    assert.ok(skinKey in allSkins, `Missing skin entry ${skinKey} in AllSkins.json`)
    assert.ok(dictSrc.includes(`${panelName} :`), `Missing Dict entry for ${panelName}`)
    assert.ok(dictSrc.includes(skinKey), `Missing skinName ${skinKey} in Dict.ts`)
    assert.ok(internalSrc.includes(`RogueLike_Views_${panelName}`), `Missing export RogueLike_Views_${panelName} in internal.ts`)
  }

  assert.ok(!('rogueLike/views/RlwInitialCoSelectPanel.exml' in allSkins), 'RlwInitialCoSelectPanel.exml should be removed from AllSkins.json')
  assert.ok(campaignListSrc.includes('CommonChooseSingleCoIdPanel'), 'RlwCampaignListPanel.ts must use CommonChooseSingleCoIdPanel')

  const spmSkinText = JSON.stringify(allSkins['singlePlayerMode/SpmMainMenuPanel.exml'])
  assert.ok(spmSkinText.includes('_btnRogueLike'), 'SpmMainMenuPanel.exml must contain _btnRogueLike')

  const campSkin = allSkins['rogueLike/views/RlwCampPanel.exml']
  const campSkinText = JSON.stringify(campSkin)
  assert.ok(campSkinText.includes('_btnAllTalents'), 'RlwCampPanel.exml must contain _btnAllTalents')
  assert.ok(campSkinText.includes('_btnToggleOwnedListMode'), 'RlwCampPanel.exml must contain _btnToggleOwnedListMode')
  assert.ok(campSkinText.includes('_listOwnedTalentBrief'), 'RlwCampPanel.exml must contain _listOwnedTalentBrief')
  assert.ok(campSkinText.includes('_listUnitAltTalent'), 'RlwCampPanel.exml must contain _listUnitAltTalent')
  assert.ok(campSkinText.includes('_groupShopActions'), 'RlwCampPanel.exml must contain _groupShopActions')
  assert.ok(campSkinText.includes('_btnToggleUnitAltShop'), 'RlwCampPanel.exml must contain _btnToggleUnitAltShop')
  assert.ok(campSkinText.includes('_listStageLevel'), 'RlwCampPanel.exml must contain _listStageLevel')
  assert.ok(campSkinText.includes('_groupLevelDetail'), 'RlwCampPanel.exml must contain _groupLevelDetail')

  const rmMapsSkinText = JSON.stringify(allSkins['rogueLike/managements/views/RmCampaignMapsPanel.exml'])
  assert.ok(rmMapsSkinText.includes('_btnStage'), 'RmCampaignMapsPanel.exml must contain _btnStage')

  const findNodeById = (node, id) => {
    if ((node == null) || (typeof node !== 'object')) return null
    if (node.id === id) return node
    if (Array.isArray(node.$$)) {
      for (const child of node.$$) {
        const hit = findNodeById(child, id)
        if (hit != null) return hit
      }
    }
    return null
  }
  const unitAltListNode = findNodeById(campSkin, '_listUnitAltTalent')
  assert.ok(unitAltListNode, '_listUnitAltTalent node must exist')
  const unitAltItemSkinText = JSON.stringify(unitAltListNode.$$?.[0]?.itemSkin)
  for (const id of ['_labelName', '_labelRarity', '_labelDesc', '_labelOwnedCount', '_btnBuy']) {
    assert.ok(unitAltItemSkinText.includes(id), `UnitAlt item skin must contain ${id}`)
  }
  const briefListNode = findNodeById(campSkin, '_listOwnedTalentBrief')
  assert.ok(briefListNode, '_listOwnedTalentBrief node must exist')
  const briefItemSkinText = JSON.stringify(briefListNode.$$?.[0]?.itemSkin)
  assert.ok(briefItemSkinText.includes('_labelName'), 'Brief item skin must contain _labelName')
  assert.ok(briefItemSkinText.includes('_labelOwnedCount'), 'Brief item skin must contain _labelOwnedCount')
  assert.equal(briefItemSkinText.includes('_labelDesc'), false, 'Brief item skin must not contain _labelDesc')
  assert.equal(briefItemSkinText.includes('_btnBuyAgain'), false, 'Brief item skin must not contain _btnBuyAgain')
  assert.equal(briefItemSkinText.includes('_btnSell'), false, 'Brief item skin must not contain _btnSell')

  const rewardSkinText = JSON.stringify(allSkins['rogueLike/views/RlwTalentRewardPanel.exml'])
  assert.ok(rewardSkinText.includes('_btnOwnedTalents'), 'RlwTalentRewardPanel.exml must contain _btnOwnedTalents')

  const ownedListSkin = allSkins['rogueLike/views/RlwOwnedTalentListPanel.exml']
  const ownedListSkinText = JSON.stringify(ownedListSkin)
  assert.ok(ownedListSkinText.includes('_btnClose'), 'RlwOwnedTalentListPanel.exml must contain _btnClose')
  assert.ok(ownedListSkinText.includes('_groupPlayerSwitch'), 'RlwOwnedTalentListPanel.exml must contain _groupPlayerSwitch')
  assert.ok(ownedListSkinText.includes('_groupPlayer'), 'RlwOwnedTalentListPanel.exml must contain _groupPlayer')
  assert.ok(ownedListSkinText.includes('_labelPlayerName'), 'RlwOwnedTalentListPanel.exml must contain _labelPlayerName')
  assert.ok(ownedListSkinText.includes('_labelPlayer'), 'RlwOwnedTalentListPanel.exml must contain _labelPlayer')
  assert.equal(ownedListSkinText.includes('_groupButtons'), false, 'RlwOwnedTalentListPanel.exml must not contain _groupButtons')
  assert.ok(ownedListSkinText.includes('_btnPreviousPlayer'), 'RlwOwnedTalentListPanel.exml must contain _btnPreviousPlayer')
  assert.ok(ownedListSkinText.includes('_btnNextPlayer'), 'RlwOwnedTalentListPanel.exml must contain _btnNextPlayer')
  assert.ok(ownedListSkinText.includes('_btnToggleOwnedListMode'), 'RlwOwnedTalentListPanel.exml must contain _btnToggleOwnedListMode')
  assert.ok(ownedListSkinText.includes('_btnAllTalents'), 'RlwOwnedTalentListPanel.exml must contain _btnAllTalents')
  assert.ok(ownedListSkinText.includes('_labelNoOwned'), 'RlwOwnedTalentListPanel.exml must contain _labelNoOwned')
  assert.ok(ownedListSkinText.includes('_listOwnedTalent'), 'RlwOwnedTalentListPanel.exml must contain _listOwnedTalent')
  assert.ok(ownedListSkinText.includes('_listOwnedTalentBrief'), 'RlwOwnedTalentListPanel.exml must contain _listOwnedTalentBrief')

  const ownedListNode = findNodeById(ownedListSkin, '_listOwnedTalent')
  assert.ok(ownedListNode, '_listOwnedTalent node must exist in RlwOwnedTalentListPanel.exml')
  const ownedListItemSkinText = JSON.stringify(ownedListNode.$$?.[0]?.itemSkin)
  assert.ok(ownedListItemSkinText.includes('_labelName'), 'RlwOwnedTalentListPanel item skin must contain _labelName')
  assert.ok(ownedListItemSkinText.includes('_labelOwnedCount'), 'RlwOwnedTalentListPanel item skin must contain _labelOwnedCount')
  assert.ok(ownedListItemSkinText.includes('_labelDesc'), 'RlwOwnedTalentListPanel item skin must contain _labelDesc')
  assert.equal(ownedListItemSkinText.includes('_btnBuyAgain'), false, 'RlwOwnedTalentListPanel item skin must not contain _btnBuyAgain')
  assert.equal(ownedListItemSkinText.includes('_btnSell'), false, 'RlwOwnedTalentListPanel item skin must not contain _btnSell')

  const ownedBriefListNode = findNodeById(ownedListSkin, '_listOwnedTalentBrief')
  assert.ok(ownedBriefListNode, '_listOwnedTalentBrief node must exist in RlwOwnedTalentListPanel.exml')
  const ownedBriefItemSkinText = JSON.stringify(ownedBriefListNode.$$?.[0]?.itemSkin)
  assert.ok(ownedBriefItemSkinText.includes('_labelName'), 'RlwOwnedTalentListPanel brief item skin must contain _labelName')
  assert.ok(ownedBriefItemSkinText.includes('_labelOwnedCount'), 'RlwOwnedTalentListPanel brief item skin must contain _labelOwnedCount')
  assert.equal(ownedBriefItemSkinText.includes('_labelDesc'), false, 'RlwOwnedTalentListPanel brief item skin must not contain _labelDesc')

  const allListSkin = allSkins['rogueLike/views/RlwAllTalentListPanel.exml']
  const allListSkinText = JSON.stringify(allListSkin)
  for (const id of [
    '_btnClose',
    '_btnToggleListMode',
    '_groupCoFilter',
    '_groupCoFilterToggle',
    '_labelCoFilter',
    '_uiSwitchCoFilter',
    '_groupCoInfo',
    '_imgCoHead',
    '_btnChangeCo',
    '_btnRarityAll',
    '_btnRarityCommon',
    '_btnRarityRare',
    '_btnRarityLegendary',
    '_labelNoTalent',
    '_listTalent',
    '_listTalentBrief',
  ]) {
    assert.ok(allListSkinText.includes(id), `RlwAllTalentListPanel.exml must contain ${id}`)
  }
})

test('RlwOwnedTalentListPanel defaults to brief mode, toggles detail/brief lists, and cycles forces', async () => {
  const { proto, internal } = await runtime
  const { GameConfig } = internal.GameConfigs_GameConfig

  class FakeUiPanel {
    _openData = null
    _uiListeners = []
    getOpenData() { return this._openData }
    _setUiListenerArray(arr) { this._uiListeners = arr }
    _setNotifyListenerArray() {}
    _setIsTouchMaskEnabled() {}
    _setIsCloseOnTouchedMask() {}
    _enableKeyEscapeToClosePanel() {}
    _enableDefaultOpenAndCloseAnimation() {}
    closePanel() {}
    async _onClosed() {}
  }
  class FakeUiListItemRenderer {
    _openData = null
    getOpenData() { return this._openData }
  }

  const openedPanels = []
  const closedPanels = []
  const fakeDict = { RlwAllTalentListPanel: { key: 'RlwAllTalentListPanel' } }
  const panelInternal = {
    ...internal,
    GamePanels_Dict: { getDict: () => fakeDict },
    GamePanels_Manager: {
      openPanel: (cfg, data) => openedPanels.push({ cfg, data }),
      closePanel: cfg => closedPanels.push(cfg),
    },
    Helpers_ImageSource: {
      getCoEye: () => 'coEyeNormal0001',
    },
    Lang_TextType: {
      TextType: {
        ...internal.Lang_TextType.TextType,
        RlwOwnedTalents: 'RlwOwnedTalents',
        RlwAllTalents: 'RlwAllTalents',
        B0168: 'B0168',
        B1186: 'B1186',
        B1187: 'B1187',
      },
    },
    Lang_Utils: {
      ...internal.Lang_Utils,
      getPlayerForceName: playerIndex => `P${playerIndex}`,
      getLanguageText: ({ textArray }) => textArray?.[0]?.getText?.() ?? null,
    },
    Ui_Components_UiPanel: { UiPanel: FakeUiPanel },
    Ui_Components_UiListItemRenderer: { UiListItemRenderer: FakeUiListItemRenderer },
  }

  const compiled = ts.transpileModule(
    readFileSync(new URL('../src/rogueLike/views/RlwOwnedTalentListPanel.ts', import.meta.url), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const ctx = {
    exports: {},
    require(specifier) {
      if (specifier.endsWith('/internal.ts') || specifier.endsWith('/internal')) return panelInternal
      if (specifier.includes('/proto/schema/CommonProto/')) return proto
      throw new Error(`Unexpected import ${specifier}`)
    },
  }
  vm.runInNewContext(compiled, ctx)
  const { Panel } = ctx.exports

  const createLabel = () => ({
    text: '',
    langText: null,
    visible: true,
    color: null,
    setText(v) { this.text = v },
    setLangText(v) { this.langText = v },
    setIsVisible(v) { this.visible = v },
    setTextColor(v) { this.color = v },
  })
  const createButton = () => ({
    langText: null,
    visible: true,
    setLangText(v) { this.langText = v },
    setIsVisible(v) { this.visible = v },
  })
  const createContainer = () => ({
    visible: true,
    setIsVisible(v) { this.visible = v },
  })
  const createLayout = () => ({
    visible: true,
    items: [],
    arrangedCount: 0,
    setIsVisible(v) { this.visible = v },
    removeAllItems() { this.items = [] },
    addItem(item) { this.items.push(item) },
    arrangeItems() { ++this.arrangedCount },
  })
  const createScrollList = () => ({
    visible: true,
    rendererClass: null,
    data: [],
    setItemRendererClass(cls) { this.rendererClass = cls },
    setIsVisible(v) { this.visible = v },
    async bindData(arr) { this.data = [...arr] },
    async removeAllItems() { this.data = [] },
  })

  const rawConfig = proto.FullConfig.fromJson({
    System: [{}],
    RogueLikeGlobal: [{
      postBattleTalentChoiceCount: 3,
      shopTalentSlotCount: 4,
      rerollBasePrice: 100,
      rerollPriceIncrement: 50,
    }],
    RogueLikeTalent: [
      { talentId: 1, isEnabled: true, rarity: 1, baseWeight: 10, maxStackCount: 3, buyPrice: 100, sellPrice: 50 },
      { talentId: 2, isEnabled: true, rarity: 3, baseWeight: 10, maxStackCount: 0, buyPrice: 200, sellPrice: 100 },
    ],
  })
  const gameConfig = new GameConfig('test', rawConfig)

  const panel = new Panel()
  panel._imgMask = {}
  panel._group = {}
  panel._labelTitle = createLabel()
  panel._groupPlayerSwitch = createContainer()
  panel._groupPlayer = createLayout()
  panel._labelPlayerName = createLabel()
  panel._labelPlayer = createLabel()
  panel._imgCo = { source: '', loadSource(v) { this.source = v } }
  panel._btnPreviousPlayer = createButton()
  panel._btnNextPlayer = createButton()
  panel._btnToggleOwnedListMode = createButton()
  panel._btnAllTalents = createButton()
  panel._btnClose = createButton()
  panel._labelNoOwned = createLabel()
  panel._listOwnedTalent = createScrollList()
  panel._listOwnedTalentBrief = createScrollList()
  panel.updateOnLoadedSkin()

  const click = async (btn) => {
    const listener = panel._uiListeners.find(v => v.ui === btn)
    assert.ok(listener, 'Expected UI listener for button')
    await listener.callback.call(panel)
  }

  const p1Talents = [proto.OwnedTalentData.fromJson({ talentId: 1, count: 2 })]
  const p2Talents = []
  const p3Talents = [proto.OwnedTalentData.fromJson({ talentId: 2, count: 1 })]
  const fakeWar = {
    getPlayersCountUnneutral: () => 3,
    getPlayerIndexInTurn: () => 1,
    getGcData: () => gameConfig,
    getPlayer: idx => ({
      getCoId: () => idx === 1 ? 101 : idx === 2 ? 102 : 201,
      getOwnedTalentArray: () => idx === 1 ? p1Talents : idx === 2 ? p2Talents : p3Talents,
    }),
  }

  // Open in multi-force war mode: defaults to brief mode & initialPlayerIndex
  panel._openData = { gameConfig, war: fakeWar, initialPlayerIndex: 1 }
  await panel._doApplyOpenData()
  assert.equal(panel._groupPlayerSwitch.visible, true)
  assert.equal(panel._labelPlayer.text, 'P1')
  assert.equal(panel._listOwnedTalentBrief.visible, true)
  assert.equal(panel._listOwnedTalent.visible, false)
  assert.equal(panel._btnToggleOwnedListMode.langText, 'B1187')
  assert.equal(panel._listOwnedTalentBrief.data.length, 1)
  assert.equal(panel._listOwnedTalentBrief.data[0].talentId, 1)
  assert.equal(panel._listOwnedTalent.data.length, 0)
  assert.equal(panel._labelNoOwned.visible, false)

  // Opening All Talents while viewing P1 passes P1's CO ID
  await click(panel._btnAllTalents)
  assert.equal(openedPanels.length, 1)
  assert.equal(openedPanels[0].cfg, fakeDict.RlwAllTalentListPanel)
  assert.equal(openedPanels[0].data.initialCoId, 101)

  // Toggle to normal (detailed) list
  await click(panel._btnToggleOwnedListMode)
  assert.equal(panel._listOwnedTalentBrief.visible, false)
  assert.equal(panel._listOwnedTalent.visible, true)
  assert.equal(panel._btnToggleOwnedListMode.langText, 'B1186')
  assert.equal(panel._listOwnedTalent.data.length, 1)
  assert.equal(panel._listOwnedTalentBrief.data.length, 0)

  // Switch to next force (P2: empty) -> P3 -> wrap to P1, then previous -> wrap to P3
  await click(panel._btnNextPlayer)
  assert.equal(panel._labelPlayer.text, 'P2')
  assert.equal(panel._listOwnedTalent.data.length, 0)
  assert.equal(panel._labelNoOwned.visible, true)

  await click(panel._btnNextPlayer)
  assert.equal(panel._labelPlayer.text, 'P3')
  assert.equal(panel._listOwnedTalent.data.length, 1)
  assert.equal(panel._listOwnedTalent.data[0].talentId, 2)
  assert.equal(panel._labelNoOwned.visible, false)

  await click(panel._btnNextPlayer)
  assert.equal(panel._labelPlayer.text, 'P1')

  await click(panel._btnPreviousPlayer)
  assert.equal(panel._labelPlayer.text, 'P3')

  // Opening All Talents while viewing P3 passes P3's CO ID
  await click(panel._btnAllTalents)
  assert.equal(openedPanels.at(-1).data.initialCoId, 201)

  // Open in single-force war mode: hides _groupPlayerSwitch while still showing P1 talents
  const singleForceWar = {
    getPlayersCountUnneutral: () => 1,
    getPlayerIndexInTurn: () => 1,
    getPlayer: () => ({
      getCoId: () => 101,
      getOwnedTalentArray: () => p1Talents,
    }),
  }
  panel._openData = { gameConfig, war: singleForceWar, initialPlayerIndex: 1 }
  await panel._doApplyOpenData()
  assert.equal(panel._groupPlayerSwitch.visible, false)
  assert.equal(panel._listOwnedTalentBrief.visible, true)
  assert.equal(panel._listOwnedTalentBrief.data.length, 1)
  assert.equal(panel._listOwnedTalentBrief.data[0].talentId, 1)

  // Open in single-list mode with explicit coId (e.g. from RlwTalentRewardPanel)
  panel._openData = { gameConfig, ownedTalentArray: p1Talents, coId: 102 }
  await panel._doApplyOpenData()
  await click(panel._btnAllTalents)
  assert.equal(openedPanels.at(-1).data.initialCoId, 102)

  // Open in playerEntries mode (e.g. from RlwCampPanel): shows force & CO and cycles forces
  panel._openData = {
    gameConfig,
    playerEntries: [
      { playerIndex: 1, coId: 101, ownedTalentArray: p1Talents },
      { playerIndex: 2, coId: 201, ownedTalentArray: p3Talents },
    ],
    initialPlayerIndex: 2,
  }
  await panel._doApplyOpenData()
  assert.equal(panel._groupPlayerSwitch.visible, true)
  assert.equal(panel._btnPreviousPlayer.visible, true)
  assert.equal(panel._btnNextPlayer.visible, true)
  assert.equal(panel._labelPlayer.text, 'P2')
  assert.equal(panel._imgCo.source, 'coEyeNormal0001')
  assert.equal(panel._listOwnedTalentBrief.data.length, 1)
  assert.equal(panel._listOwnedTalentBrief.data[0].talentId, 2)
  await click(panel._btnAllTalents)
  assert.equal(openedPanels.at(-1).data.initialCoId, 201)
  await click(panel._btnNextPlayer)
  assert.equal(panel._labelPlayer.text, 'P1')
  assert.equal(panel._listOwnedTalentBrief.data[0].talentId, 1)

  // Open in single-list mode (no war, no coId): hides _groupPlayerSwitch, resets to brief mode
  panel._openData = { gameConfig, ownedTalentArray: p1Talents }
  await panel._doApplyOpenData()
  assert.equal(panel._groupPlayerSwitch.visible, false)
  assert.equal(panel._listOwnedTalentBrief.visible, true)
  assert.equal(panel._listOwnedTalent.visible, false)
  assert.equal(panel._listOwnedTalentBrief.data.length, 1)
  assert.equal(panel._btnAllTalents.langText, 'RlwAllTalents')

  // Clicking All Talents button opens RlwAllTalentListPanel with gameConfig & null initialCoId, and closing closes it
  await click(panel._btnAllTalents)
  assert.equal(openedPanels.at(-1).cfg, fakeDict.RlwAllTalentListPanel)
  assert.equal(openedPanels.at(-1).data.gameConfig, gameConfig)
  assert.equal(openedPanels.at(-1).data.initialCoId, null)
  await panel._onClosed()
  assert.equal(closedPanels.includes(fakeDict.RlwAllTalentListPanel), true)
})

test('RlwAllTalentListPanel previews only enabled talents, filters by rarity and CO, and toggles brief/detailed mode', async () => {
  const { proto, internal } = await runtime
  const { GameConfig } = internal.GameConfigs_GameConfig
  const { RarityId } = internal.RogueLike_Constants
  const { EnergyTypeId, CategoryId } = internal.Cos_Constants
  const { getEnabledRogueLikeTalentCfgArray } = internal.RogueLike_Utils

  const rawConfig = proto.FullConfig.fromJson({
    System: [{}],
    CoBasic: [
      { coId: 0, coCategoryId: CategoryId.Empty, name: '(No CO)', image: 0, coEnergyTypeId: EnergyTypeId.Dor, zoneRadius: 0, isEnabled: true, isEnabledForRlw: true },
      { coId: 101, coCategoryId: 101, name: 'DorZone2', image: 1, coEnergyTypeId: EnergyTypeId.Dor, zoneRadius: 2, isEnabled: true, isEnabledForRlw: true },
      { coId: 201, coCategoryId: 201, name: 'TrilogyCo', image: 2, coEnergyTypeId: EnergyTypeId.Trilogy, zoneRadius: 0, isEnabled: true, isEnabledForRlw: true },
      { coId: 9998001, coCategoryId: CategoryId.Random, name: '(Random)', image: 9998, coEnergyTypeId: EnergyTypeId.Dor, zoneRadius: 0, isEnabled: true, isEnabledForRlw: false },
    ],
    RogueLikeGlobal: [{
      postBattleTalentChoiceCount: 3,
      shopTalentSlotCount: 4,
      rerollBasePrice: 100,
      rerollPriceIncrement: 50,
    }],
    RogueLikeTalent: [
      { talentId: 20, isEnabled: true, coEnergyTypeId: EnergyTypeId.Trilogy, rarity: RarityId.Legendary, baseWeight: 10, maxStackCount: 1, buyPrice: 300, sellPrice: 150 },
      { talentId: 10, isEnabled: true, coEnergyTypeId: EnergyTypeId.Dor, conMinCoZoneRadius: 2, rarity: RarityId.Common, baseWeight: 10, maxStackCount: 3, buyPrice: 100, sellPrice: 50 },
      { talentId: 5, isEnabled: true, coEnergyTypeId: 0, rarity: RarityId.Common, baseWeight: 0, maxStackCount: 2, buyPrice: 100, sellPrice: 50 },
      { talentId: 30, isEnabled: false, coEnergyTypeId: 0, rarity: RarityId.Rare, baseWeight: 10, maxStackCount: 1, buyPrice: 200, sellPrice: 100 },
      { talentId: 15, isEnabled: true, coEnergyTypeId: EnergyTypeId.Dor, rarity: RarityId.Legendary, baseWeight: 10, maxStackCount: 1, buyPrice: 150, sellPrice: 75 },
    ],
  })
  const gameConfig = new GameConfig('test', rawConfig)

  // Helper filters disabled talents and sorts by rarity asc, then talentId asc
  assert.deepEqual(
    Array.from(getEnabledRogueLikeTalentCfgArray(gameConfig, null), c => c.getTalentId()),
    [5, 10, 15, 20],
  )
  assert.deepEqual(
    Array.from(getEnabledRogueLikeTalentCfgArray(gameConfig, RarityId.Common), c => c.getTalentId()),
    [5, 10],
  )
  assert.deepEqual(
    Array.from(getEnabledRogueLikeTalentCfgArray(gameConfig, RarityId.Rare), c => c.getTalentId()),
    [],
  )
  // Helper filters by CO compatibility (energy type & zone radius)
  assert.deepEqual(
    Array.from(getEnabledRogueLikeTalentCfgArray(gameConfig, null, 0), c => c.getTalentId()),
    [5, 15],
  )
  assert.deepEqual(
    Array.from(getEnabledRogueLikeTalentCfgArray(gameConfig, null, 101), c => c.getTalentId()),
    [5, 10, 15],
  )
  assert.deepEqual(
    Array.from(getEnabledRogueLikeTalentCfgArray(gameConfig, null, 201), c => c.getTalentId()),
    [5, 20],
  )
  assert.deepEqual(
    Array.from(getEnabledRogueLikeTalentCfgArray(gameConfig, null, 99999), c => c.getTalentId()),
    [],
  )

  class FakeUiPanel {
    _openData = null
    _uiListeners = []
    getOpenData() { return this._openData }
    _setUiListenerArray(arr) { this._uiListeners = arr }
    _setNotifyListenerArray() {}
    _setIsTouchMaskEnabled() {}
    _setIsCloseOnTouchedMask() {}
    _enableKeyEscapeToClosePanel() {}
    _enableDefaultOpenAndCloseAnimation() {}
    closePanel() {}
    async _onClosed() {}
  }
  class FakeUiListItemRenderer {
    _openData = null
    getOpenData() { return this._openData }
  }

  const openedPanels = []
  const closedPanels = []
  const fakeDict = { CommonChooseSingleCoIdPanel: { key: 'CommonChooseSingleCoIdPanel' } }
  const panelInternal = {
    ...internal,
    GamePanels_Dict: { getDict: () => fakeDict },
    GamePanels_Manager: {
      openPanel: (cfg, data) => openedPanels.push({ cfg, data }),
      closePanel: cfg => closedPanels.push(cfg),
    },
    Helpers_ImageSource: {
      getCoHead: (gc, coId) => gc.getCoBasicCfg(coId) != null ? `coHead${coId}` : null,
    },
    Lang_TextType: {
      TextType: {
        ...internal.Lang_TextType.TextType,
        RlwAllTalents: 'RlwAllTalents',
        RlwCoFilter: 'RlwCoFilter',
        B0120: 'B0120',
        B0145: 'B0145',
        B0230: 'B0230',
        B1186: 'B1186',
        B1187: 'B1187',
      },
    },
    Ui_Components_UiPanel: { UiPanel: FakeUiPanel },
    Ui_Components_UiListItemRenderer: { UiListItemRenderer: FakeUiListItemRenderer },
  }

  const compiled = ts.transpileModule(
    readFileSync(new URL('../src/rogueLike/views/RlwAllTalentListPanel.ts', import.meta.url), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const ctx = {
    exports: {},
    require(specifier) {
      if (specifier.endsWith('/internal.ts') || specifier.endsWith('/internal')) return panelInternal
      if (specifier.includes('/proto/schema/CommonProto/')) return proto
      throw new Error(`Unexpected import ${specifier}`)
    },
  }
  vm.runInNewContext(compiled, ctx)
  const { Panel } = ctx.exports

  const createLabel = () => ({
    text: '',
    langText: null,
    visible: true,
    color: null,
    setText(v) { this.text = v },
    setLangText(v) { this.langText = v },
    setIsVisible(v) { this.visible = v },
    setTextColor(v) { this.color = v },
  })
  const createButton = () => ({
    langText: null,
    color: null,
    bold: false,
    alpha: 1,
    setLangText(v) { this.langText = v },
    setTextColor(v) { this.color = v },
    setTextBold(v) { this.bold = v },
    setAlpha(v) { this.alpha = v },
  })
  const createContainer = () => ({
    visible: true,
    alpha: 1,
    setIsVisible(v) { this.visible = v },
    setAlpha(v) { this.alpha = v },
  })
  const createLayout = () => ({
    arrangedCount: 0,
    arrangeItems() { ++this.arrangedCount },
  })
  const createSwitch = () => ({
    isOn: false,
    lastTween: null,
    callback: null,
    setIsSwitchOn(v, isTween) { this.isOn = v; this.lastTween = isTween },
    setCallbackOnTouch(cb) { this.callback = cb },
  })
  const createScrollList = () => ({
    visible: true,
    rendererClass: null,
    data: [],
    lastResetPosition: null,
    setItemRendererClass(cls) { this.rendererClass = cls },
    setIsVisible(v) { this.visible = v },
    async bindData(arr, resetPosition = false) { this.data = [...arr]; this.lastResetPosition = resetPosition },
    async removeAllItems() { this.data = [] },
  })

  const panel = new Panel()
  panel._imgMask = {}
  panel._group = {}
  panel._labelTitle = createLabel()
  panel._btnToggleListMode = createButton()
  panel._btnClose = createButton()
  panel._groupCoFilterToggle = createLayout()
  panel._labelCoFilter = createLabel()
  panel._uiSwitchCoFilter = createSwitch()
  panel._groupCoInfo = createContainer()
  panel._imgCoHead = { source: '', loadSource(v) { this.source = v } }
  panel._btnChangeCo = createButton()
  panel._btnRarityAll = createButton()
  panel._btnRarityCommon = createButton()
  panel._btnRarityRare = createButton()
  panel._btnRarityLegendary = createButton()
  panel._labelNoTalent = createLabel()
  panel._listTalent = createScrollList()
  panel._listTalentBrief = createScrollList()
  panel.updateOnLoadedSkin()

  const click = async (btn) => {
    const listener = panel._uiListeners.find(v => v.ui === btn)
    assert.ok(listener, 'Expected UI listener for button')
    await listener.callback.call(panel)
  }
  const tapSwitch = async () => {
    assert.ok(panel._uiSwitchCoFilter.callback, 'Expected switch callback')
    panel._uiSwitchCoFilter.callback()
    await Promise.resolve()
    await Promise.resolve()
  }

  // 1. Open without initialCoId: CO filter defaults to OFF and shows all enabled talents
  panel._openData = { gameConfig }
  await panel._doApplyOpenData()
  assert.equal(panel._labelTitle.langText, 'RlwAllTalents')
  assert.equal(panel._labelCoFilter.langText, 'RlwCoFilter')
  assert.equal(panel._uiSwitchCoFilter.isOn, false)
  assert.equal(panel._groupCoInfo.visible, false)
  assert.equal(panel._btnChangeCo.langText, 'B0145')
  assert.equal(panel._listTalent.visible, true)
  assert.equal(panel._listTalentBrief.visible, false)
  assert.equal(panel._btnToggleListMode.langText, 'B1186')
  assert.deepEqual(Array.from(panel._listTalent.data, d => d.talentId), [5, 10, 15, 20])
  assert.equal(panel._listTalent.lastResetPosition, true)
  assert.equal(panel._labelNoTalent.visible, false)
  assert.equal(panel._btnRarityAll.bold, true)
  assert.equal(panel._btnRarityCommon.bold, false)

  // Filter to Common
  await click(panel._btnRarityCommon)
  assert.deepEqual(Array.from(panel._listTalent.data, d => d.talentId), [5, 10])
  assert.equal(panel._btnRarityAll.bold, false)
  assert.equal(panel._btnRarityCommon.bold, true)
  assert.equal(panel._labelNoTalent.visible, false)

  // Filter to Rare (only disabled talent exists -> empty)
  await click(panel._btnRarityRare)
  assert.deepEqual(Array.from(panel._listTalent.data), [])
  assert.equal(panel._labelNoTalent.visible, true)

  // Switch back to All and toggle to Brief mode
  await click(panel._btnRarityAll)
  assert.deepEqual(Array.from(panel._listTalent.data, d => d.talentId), [5, 10, 15, 20])
  await click(panel._btnToggleListMode)
  assert.equal(panel._listTalent.visible, false)
  assert.equal(panel._listTalentBrief.visible, true)
  assert.equal(panel._btnToggleListMode.langText, 'B1187')
  assert.deepEqual(Array.from(panel._listTalentBrief.data, d => d.talentId), [5, 10, 15, 20])
  assert.equal(panel._listTalent.data.length, 0)

  // 2. Tapping switch when no CO is selected opens CommonChooseSingleCoIdPanel (excluding Random CO)
  await tapSwitch()
  assert.equal(openedPanels.length, 1)
  assert.equal(openedPanels[0].cfg, fakeDict.CommonChooseSingleCoIdPanel)
  assert.equal(openedPanels[0].data.currentCoId, null)
  assert.deepEqual(Array.from(openedPanels[0].data.availableCoIdArray).sort((a, b) => a - b), [0, 101, 201])
  // Before confirming, switch remains OFF
  assert.equal(panel._uiSwitchCoFilter.isOn, false)

  // Confirming CO 201 enables CO filter and filters list
  openedPanels[0].data.callbackOnConfirm(201)
  await Promise.resolve()
  assert.equal(panel._uiSwitchCoFilter.isOn, true)
  assert.equal(panel._groupCoInfo.visible, true)
  assert.equal(panel._groupCoInfo.alpha, 1)
  assert.equal(panel._imgCoHead.source, 'coHead201')
  assert.equal(panel._btnChangeCo.langText, 'B0230')
  assert.deepEqual(Array.from(panel._listTalentBrief.data, d => d.talentId), [5, 20])

  // 3. Toggling switch OFF shows all talents while remembering CO 201; toggling back ON restores CO 201 filter without reopening picker
  await tapSwitch()
  assert.equal(panel._uiSwitchCoFilter.isOn, false)
  assert.equal(panel._groupCoInfo.visible, true)
  assert.equal(panel._groupCoInfo.alpha, 0.55)
  assert.deepEqual(Array.from(panel._listTalentBrief.data, d => d.talentId), [5, 10, 15, 20])

  await tapSwitch()
  assert.equal(openedPanels.length, 1)
  assert.equal(panel._uiSwitchCoFilter.isOn, true)
  assert.equal(panel._groupCoInfo.alpha, 1)
  assert.deepEqual(Array.from(panel._listTalentBrief.data, d => d.talentId), [5, 20])

  // Toggle OFF again, then click Change CO: opens picker with currentCoId=201, and confirming turns filter ON for new CO
  await tapSwitch()
  assert.equal(panel._uiSwitchCoFilter.isOn, false)
  await click(panel._btnChangeCo)
  assert.equal(openedPanels.length, 2)
  assert.equal(openedPanels[1].data.currentCoId, 201)
  openedPanels[1].data.callbackOnConfirm(101)
  await Promise.resolve()
  assert.equal(panel._uiSwitchCoFilter.isOn, true)
  assert.deepEqual(Array.from(panel._listTalentBrief.data, d => d.talentId), [5, 10, 15])

  // 4. Open WITH initialCoId = 0 ((No CO)): auto-enables CO filter for CO 0
  panel._openData = { gameConfig, initialCoId: 0 }
  await panel._doApplyOpenData()
  assert.equal(panel._uiSwitchCoFilter.isOn, true)
  assert.equal(panel._groupCoInfo.visible, true)
  assert.equal(panel._imgCoHead.source, 'coHead0')
  assert.equal(panel._btnChangeCo.langText, 'B0230')
  assert.deepEqual(Array.from(panel._listTalent.data, d => d.talentId), [5, 15])

  // Combine CO filter (CO 0) + rarity filter (Common -> only talent 5)
  await click(panel._btnRarityCommon)
  assert.deepEqual(Array.from(panel._listTalent.data, d => d.talentId), [5])

  // Closing panel closes CommonChooseSingleCoIdPanel
  await panel._onClosed()
  assert.equal(closedPanels.includes(fakeDict.CommonChooseSingleCoIdPanel), true)
})

test('AllSkins.json, Dict.ts, and internal.ts register RmCampaignCfgPanel and RmCampaignCommandsPanel._btnSetCfg', () => {
  const allSkins = JSON.parse(readFileSync(new URL('../src/assets/resource/AllSkins.json', import.meta.url), 'utf8'))
  const dictSrc = readFileSync(new URL('../src/gamePanels/Dict.ts', import.meta.url), 'utf8')
  const internalSrc = readFileSync(new URL('../src/internal.ts', import.meta.url), 'utf8')

  const rmCfgSkinKey = 'rogueLike/managements/views/RmCampaignCfgPanel.exml'
  assert.ok(rmCfgSkinKey in allSkins, `Missing skin entry ${rmCfgSkinKey} in AllSkins.json`)
  assert.ok(dictSrc.includes('RmCampaignCfgPanel :'), 'Missing Dict entry for RmCampaignCfgPanel')
  assert.ok(dictSrc.includes(rmCfgSkinKey), `Missing skinName ${rmCfgSkinKey} in Dict.ts`)
  assert.ok(internalSrc.includes('RogueLike_Managements_Views_RmCampaignCfgPanel'), 'Missing export RogueLike_Managements_Views_RmCampaignCfgPanel in internal.ts')

  const rmCfgSkinText = JSON.stringify(allSkins[rmCfgSkinKey])
  for (const id of [
    '_imgMask',
    '_group',
    '_labelTitle',
    '_btnClose',
    '_groupHelpInitialGold',
    '_labelInitialGoldTitle',
    '_groupModifyInitialGold',
    '_labelInitialGold',
    '_groupHelpInitialShopRarityMultipliers',
    '_labelInitialShopRarityMultipliersTitle',
    '_groupModifyInitialShopRarityMultipliers',
    '_labelInitialShopRarityMultipliers',
  ]) {
    assert.ok(rmCfgSkinText.includes(id), `RmCampaignCfgPanel.exml must contain ${id}`)
  }

  const rmCommandsSkinText = JSON.stringify(allSkins['rogueLike/managements/views/RmCampaignCommandsPanel.exml'])
  assert.ok(rmCommandsSkinText.includes('_btnSetCfg'), 'RmCampaignCommandsPanel.exml must contain _btnSetCfg')
})

test('isUnitAlt talents: proto round-trip, random draw exclusion, shop listing, and preset validation', async () => {
  const { proto, internal } = await runtime
  const { GameConfig } = internal.GameConfigs_GameConfig
  const { EnergyTypeId } = internal.Cos_Constants
  const {
    filterEligibleTalents,
    checkHasEligibleTalentForInBattleDraw,
    sampleInBattleTalentOffers,
    getShopUnitAltTalentCfgArray,
    getErrorCodeForPlayerOwnedTalentArray,
    pruneInvalidOwnedTalentArray,
  } = internal.RogueLike_Utils

  // 1. Proto default & encode/decode round-trip
  const cfgFalse = proto.RogueLikeTalentCfg.fromJson({ talentId: 1 })
  assert.equal(cfgFalse.getIsUnitAlt(), false)
  const cfgTrue = proto.RogueLikeTalentCfg.fromJson({ talentId: 2, isUnitAlt: true })
  assert.equal(cfgTrue.getIsUnitAlt(), true)
  const decodedTrue = proto.RogueLikeTalentCfg.decode(cfgTrue.encode())
  assert.equal(decodedTrue.getIsUnitAlt(), true)

  const rawConfig = proto.FullConfig.fromJson({
    System: [{}],
    CoBasic: [
      { coId: 101, coEnergyTypeId: EnergyTypeId.Dor, zoneRadius: 2, isEnabled: true, isEnabledForRlw: true },
      { coId: 201, coEnergyTypeId: EnergyTypeId.Trilogy, zoneRadius: 0, isEnabled: true, isEnabledForRlw: true },
    ],
    RogueLikeGlobal: [{
      postBattleTalentChoiceCount: 3,
      shopTalentSlotCount: 4,
      rerollBasePrice: 100,
      rerollPriceIncrement: 50,
    }],
    RogueLikeTalent: [
      { talentId: 1, isEnabled: true, isUnitAlt: false, coEnergyTypeId: 0, rarity: 1, baseWeight: 10, maxStackCount: 1, buyPrice: 100, sellPrice: 50 },
      { talentId: 2, isEnabled: true, isUnitAlt: true, coEnergyTypeId: 0, rarity: 3, baseWeight: 0, maxStackCount: 1, buyPrice: 200, sellPrice: 100 },
      { talentId: 3, isEnabled: true, isUnitAlt: true, coEnergyTypeId: EnergyTypeId.Dor, rarity: 1, baseWeight: 100, maxStackCount: 2, buyPrice: 150, sellPrice: 50 },
      { talentId: 4, isEnabled: true, isUnitAlt: true, coEnergyTypeId: EnergyTypeId.Trilogy, rarity: 2, baseWeight: 50, maxStackCount: 1, buyPrice: 150, sellPrice: 50 },
      { talentId: 5, isEnabled: false, isUnitAlt: true, coEnergyTypeId: 0, rarity: 1, baseWeight: 100, maxStackCount: 1, buyPrice: 100, sellPrice: 50 },
      { talentId: 6, isEnabled: true, isUnitAlt: false, coEnergyTypeId: 0, rarity: 1, baseWeight: 0, maxStackCount: 1, buyPrice: 100, sellPrice: 50 },
    ],
  })
  const gcData = new GameConfig('test-unit-alt', rawConfig)

  // 2. filterEligibleTalents & in-battle draw exclude isUnitAlt talents even if baseWeight > 0
  const eligible = filterEligibleTalents({
    gcData,
    coId: 101,
    lockedCoEnergyTypeId: EnergyTypeId.Dor,
    ownedTalentArray: [],
    currentPassiveSkillCount: 0,
    currentCopSkillCount: 0,
    currentScopSkillCount: 0,
  })
  assert.deepEqual(Array.from(eligible, t => t.getTalentId()), [1])

  const fakePlayer = {
    getCoId: () => 101,
    getCoEnergyType: () => EnergyTypeId.Dor,
    getOwnedTalentArray: () => [],
    getAdditionalPassiveSkillIdList: () => [],
    getAdditionalCopSkillIdList: () => [],
    getAdditionalScopSkillIdList: () => [],
  }
  const fakePlayerOnlyUnitAlt = {
    ...fakePlayer,
    getOwnedTalentArray: () => [proto.OwnedTalentData.fromJson({ talentId: 1, count: 1 })],
  }
  assert.equal(checkHasEligibleTalentForInBattleDraw(gcData, fakePlayer, [100, 100, 100]), true)
  assert.equal(checkHasEligibleTalentForInBattleDraw(gcData, fakePlayerOnlyUnitAlt, [100, 100, 100]), false)

  // Mock SeedRandom for sampleInBattleTalentOffers
  const origSeedRandom = internal.RandomNumbers_SeedRandom
  internal.RandomNumbers_SeedRandom = {
    Generator: class {
      getNext() { return 0.25 }
    },
  }
  try {
    const offers = sampleInBattleTalentOffers({
      gcData,
      player: fakePlayer,
      choiceCount: 3,
      rarityTable: [100, 100, 100],
      randomNumberManager: { getAndTickNextNumber: () => 0.5 },
    })
    assert.deepEqual(Array.from(offers), [1])
  } finally {
    internal.RandomNumbers_SeedRandom = origSeedRandom
  }

  // 3. getShopUnitAltTalentCfgArray returns all enabled CO-compatible isUnitAlt talents (including baseWeight=0), sorted by (rarity, talentId)
  const dorUnitAlts = getShopUnitAltTalentCfgArray(gcData, 101, EnergyTypeId.Dor)
  assert.deepEqual(Array.from(dorUnitAlts, t => t.getTalentId()), [3, 2])
  const trilogyUnitAlts = getShopUnitAltTalentCfgArray(gcData, 201, EnergyTypeId.Trilogy)
  assert.deepEqual(Array.from(trilogyUnitAlts, t => t.getTalentId()), [4, 2])

  // 4. Preset talent validation accepts enabled isUnitAlt with baseWeight=0, while still rejecting non-unit-alt with baseWeight=0;
  //    pruneInvalidOwnedTalentArray still prunes talents with baseWeight=0 (even if isUnitAlt) while retaining enabled compatible talents with baseWeight>0.
  assert.equal(
    getErrorCodeForPlayerOwnedTalentArray({
      ownedTalentArray: [proto.OwnedTalentData.fromJson({ talentId: 2, count: 1 })],
      coId: 101,
      gameConfig: gcData,
    }),
    internal.Utils_ClientErrorCode.ClientErrorCode.NoError,
  )
  assert.notEqual(
    getErrorCodeForPlayerOwnedTalentArray({
      ownedTalentArray: [proto.OwnedTalentData.fromJson({ talentId: 6, count: 1 })],
      coId: 101,
      gameConfig: gcData,
    }),
    internal.Utils_ClientErrorCode.ClientErrorCode.NoError,
  )
  const prunedZeroWeight = pruneInvalidOwnedTalentArray({
    ownedTalentArray: [
      proto.OwnedTalentData.fromJson({ talentId: 2, count: 1 }),
      proto.OwnedTalentData.fromJson({ talentId: 6, count: 1 }),
    ],
    coId: 101,
    gameConfig: gcData,
  })
  assert.equal(prunedZeroWeight.changed, true)
  assert.deepEqual(Array.from(prunedZeroWeight.prunedTalents, v => v.getTalentId()), [])
  const prunedWithWeighted = pruneInvalidOwnedTalentArray({
    ownedTalentArray: [
      proto.OwnedTalentData.fromJson({ talentId: 2, count: 1 }),
      proto.OwnedTalentData.fromJson({ talentId: 3, count: 1 }),
      proto.OwnedTalentData.fromJson({ talentId: 6, count: 1 }),
    ],
    coId: 101,
    gameConfig: gcData,
  })
  assert.equal(prunedWithWeighted.changed, true)
  assert.deepEqual(Array.from(prunedWithWeighted.prunedTalents, v => v.getTalentId()), [3])
})
