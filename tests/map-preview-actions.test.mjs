import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { afterEach, test } from 'node:test'
import ts from 'typescript'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

const toPlain = value => JSON.parse(JSON.stringify(value))

function loadTranspiledModule(relPath, internalMock) {
  const source = readFileSync(new URL(`../src/${relPath}.ts`, import.meta.url), 'utf8')
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS },
  }).outputText
  const ctx = {
    exports: {},
    Set,
    Map,
    Array,
    Math,
    Object,
    Promise,
    Error,
    Number,
    String,
    Boolean,
    JSON,
    console,
    require(specifier) {
      if (/\/internal(?:Legacy)?(?:\.ts)?$/.test(specifier)) {
        return internalMock
      }
      throw new Error(`Unexpected require: ${specifier}`)
    },
  }
  vm.runInNewContext(compiled, ctx)
  return ctx.exports
}

let activeResetters = []

afterEach(() => {
  for (const fn of activeResetters) {
    fn()
  }
  activeResetters = []
})

async function loadMapPreviewEnv() {
  const load = await loadInternalModules()
  const internal = await load(path.join(srcDir, 'internal.ts'))
  const { MapRawData } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Map', 'MapRawData.ts'))
  const { SerialWar } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'WarSerialization', 'SerialWar.ts'))
  const actions = internal.UiBridges_MapPreviewActions
  const appUi = internal.UiBridges_AppUiBridge
  const TextType = internal.Lang_TextType.TextType
  const MapsConstants = internal.Maps_Constants

  activeResetters.push(() => {
    actions.resetForTest()
    appUi.resetHandler()
  })

  return { internal, actions, appUi, MapRawData, SerialWar, TextType, MapsConstants }
}

function makeNormalMapRawData(MapRawData, overrides = {}) {
  return MapRawData.fromJson({
    normalMapId: 42,
    designerName: 'MapAuthor',
    designerUserId: 1001,
    mapNameArray: [{ languageType: 1, text: 'Green Valley' }],
    mapWidth: 4,
    mapHeight: 3,
    playersCountUnneutral: 2,
    modifiedTime: 1000,
    templateWarRuleArray: [
      {
        ruleId: 0,
        ruleAvailability: { canMrw: true, canMcw: true },
        ruleNameArray: [{ languageType: 1, text: 'Rule 0' }],
        warEventIdArray: [],
        mapSimpleDialogueIdArray: [],
        taskObjectiveIdArray: [],
        lastModifiedTimestamp: 1000,
      },
      {
        ruleId: 1,
        ruleAvailability: { canMrw: true, canMcw: false },
        ruleNameArray: [{ languageType: 1, text: 'Rule 1' }],
        warEventIdArray: [],
        mapSimpleDialogueIdArray: [],
        taskObjectiveIdArray: [],
        lastModifiedTimestamp: 1000,
      },
    ],
    tileDataArray: [],
    unitDataArray: [],
    ...overrides,
  })
}

test('generateRevisedMapRawData clones mapInfo, converts warInfo with and without normalMapId, and returns null for empty source', async () => {
  const { actions, MapRawData, SerialWar } = await loadMapPreviewEnv()

  // 1. Empty source returns null
  assert.equal(await actions.generateRevisedMapRawData({}), null)

  // 2. mapInfo returns a distinct clone with identical serialized data
  const original = makeNormalMapRawData(MapRawData)
  const cloned = await actions.generateRevisedMapRawData({
    mapInfo: {
      mapRawData: original,
      gameConfig: {},
      overridingPlayers: null,
    },
  })
  assert.ok(cloned != null)
  assert.notEqual(cloned, original)
  assert.deepEqual(toPlain(cloned.toJson()), toPlain(original.toJson()))
  cloned.setDesignerName('Mutated')
  assert.equal(original.getDesignerName(), 'MapAuthor')

  // 3. warInfo with normalMapId loads base metadata and preserves warData immutability
  const baseMap = makeNormalMapRawData(MapRawData, {
    normalMapId: 77,
    designerName: 'BaseAuthor',
    designerUserId: 9009,
    mapNameArray: [{ languageType: 1, text: 'Base Name' }],
    mapTagIdFlags: 5,
    mapExtraText: {
      mapDescriptionArray: [{ languageType: 1, text: 'desc' }],
      mapDesigners: [],
    },
  })
  const requestedIds = []
  actions.setRuntimeAdapterForTest({
    getNormalMapRawData: async id => {
      requestedIds.push(id)
      return baseMap
    },
    getServerTimestamp: () => 123456,
  })

  const warData = SerialWar.fromJson({
    settingsForCommon: {
      configVersion: '1',
      instanceWarRule: {
        warRuleCommonData: { isHasFogByDefault: false },
        ruleNameArray: [{ languageType: 1, text: 'Custom Rule' }],
        warEventFullData: {
          eventArray: [{ eventId: 11 }],
          nodeArray: [],
          conditionArray: [],
          actionArray: [],
        },
        mapSimpleDialogueArray: [{ dialogueId: 22 }],
        taskObjectiveFullData: {
          taskObjectiveArray: [{ taskObjectiveId: 33 }],
        },
      },
    },
    settingsForMcw: { normalMapId: 77 },
    field: {
      tileMap: {
        tiles: [{ gridIndex: { x: 2, y: 1 }, baseType: 1, objectType: 0 }],
        tileCustomNameArray: [{ gridIndex: { x: 0, y: 0 }, nameArray: [{ languageType: 1, text: 'HQ' }] }],
      },
      unitMap: {
        units: [{ gridIndex: { x: 0, y: 0 }, unitId: 1, playerIndex: 1, unitType: 1 }],
        unitCustomNameArray: [{ unitId: 1, nameArray: [{ languageType: 1, text: 'Alpha' }] }],
      },
    },
    playerManager: {
      players: [{ playerIndex: 0 }, { playerIndex: 1 }, { playerIndex: 2 }],
    },
  })
  const warJsonBefore = toPlain(warData.toJson())

  const revisedFromWar = await actions.generateRevisedMapRawData({
    warInfo: {
      warData,
      showInitialWarData: true,
      overridingPlayers: null,
    },
  })

  assert.deepEqual(requestedIds, [77])
  assert.ok(revisedFromWar != null)
  assert.equal(revisedFromWar.getNormalMapId(), 0)
  assert.equal(revisedFromWar.getDesignerName(), 'BaseAuthor')
  assert.equal(revisedFromWar.getDesignerUserId(), 9009)
  assert.deepEqual(toPlain(revisedFromWar.getMapNameArray().map(v => v.toJson())), [{ languageType: 1, text: 'Base Name' }])
  assert.equal(revisedFromWar.getMapWidth(), 3)
  assert.equal(revisedFromWar.getMapHeight(), 2)
  assert.equal(revisedFromWar.getPlayersCountUnneutral(), 2)
  assert.equal(revisedFromWar.getModifiedTime(), 123456)
  assert.equal(revisedFromWar.getCampaignMapData(), null)
  assert.equal(revisedFromWar.getRogueLikeMapData(), null)
  assert.equal(revisedFromWar.getMapTagIdFlags(), 5)
  assert.deepEqual(toPlain(revisedFromWar.getMapExtraText()?.toJson()), toPlain(baseMap.getMapExtraText()?.toJson()))
  assert.equal(revisedFromWar.getTileDataArray().length, 1)
  assert.equal(revisedFromWar.getUnitDataArray().length, 1)
  assert.equal(revisedFromWar.getTileCustomNameArray().length, 1)
  assert.equal(revisedFromWar.getUnitCustomNameArray().length, 1)
  assert.equal(revisedFromWar.getMapSimpleDialogueArray().length, 1)
  assert.deepEqual(
    toPlain(revisedFromWar.getWarEventFullData()?.toJson()),
    toPlain(warData.getSettingsForCommon()?.getInstanceWarRule()?.getWarEventFullData()?.toJson()),
  )
  assert.deepEqual(
    toPlain(revisedFromWar.getTaskObjectiveFullData()?.toJson()),
    toPlain(warData.getSettingsForCommon()?.getInstanceWarRule()?.getTaskObjectiveFullData()?.toJson()),
  )
  assert.equal(revisedFromWar.getTemplateWarRuleArray().length, 1)
  const tplRule = revisedFromWar.getTemplateWarRuleArray()[0]
  assert.equal(tplRule.getRuleId(), 0)
  assert.equal(tplRule.getLastModifiedTimestamp(), 123456)
  assert.deepEqual(toPlain(tplRule.getWarEventIdArray()), [11])
  assert.deepEqual(toPlain(tplRule.getMapSimpleDialogueIdArray()), [22])
  assert.deepEqual(toPlain(tplRule.getTaskObjectiveIdArray()), [])
  assert.deepEqual(toPlain(warData.toJson()), warJsonBefore)

  // 4. warInfo without normalMapId skips getNormalMapRawData
  requestedIds.length = 0
  const noMapIdWar = SerialWar.fromJson({
    settingsForCommon: {
      configVersion: '1',
      instanceWarRule: {},
    },
    field: {
      tileMap: { tiles: [{ gridIndex: { x: 0, y: 0 }, baseType: 1, objectType: 0 }] },
      unitMap: { units: [] },
    },
    playerManager: { players: [{ playerIndex: 0 }, { playerIndex: 1 }] },
  })
  const revisedNoId = await actions.generateRevisedMapRawData({
    warInfo: {
      warData: noMapIdWar,
      showInitialWarData: false,
      overridingPlayers: null,
    },
  })
  assert.deepEqual(requestedIds, [])
  assert.ok(revisedNoId != null)
  assert.equal(revisedNoId.getNormalMapId(), 0)
  assert.equal(revisedNoId.getDesignerUserId() ?? null, null)
  assert.equal(revisedNoId.getPlayersCountUnneutral(), 1)
})

test('buildMapPreviewMeta formats Normal, Campaign, RogueLike, fallback, and warInfo titles plus availability and rating', async () => {
  const { actions, MapRawData, SerialWar, TextType } = await loadMapPreviewEnv()

  let errorCode = 0
  let rating = 8
  actions.setRuntimeAdapterForTest({
    getText: textType => {
      if (textType === TextType.B1135) return 'Campaign'
      if (textType === TextType.RlwCampaign) return 'RogueLike'
      return `TEXT_${String(textType)}`
    },
    getLanguageText: arr => (arr?.[0]?.getText?.() ?? null),
    getMapRawDataErrorCode: async () => errorCode,
    getUserMapRating: () => rating,
  })

  // Normal map
  const normalMap = makeNormalMapRawData(MapRawData, { normalMapId: 42, designerUserId: 1001 })
  const normalMeta = await actions.buildMapPreviewMeta({ mapInfo: { mapRawData: normalMap, gameConfig: {}, overridingPlayers: null } }, normalMap)
  assert.deepEqual(toPlain(normalMeta), {
    title: '#42 Green Valley',
    normalMapId: 42,
    designerUserId: 1001,
    canPlay: true,
    userRating: 8,
  })

  // Normal map with missing localized name falls back to ---- and error code disables canPlay
  errorCode = 123
  rating = null
  const namelessMap = makeNormalMapRawData(MapRawData, { normalMapId: 7, mapNameArray: [], designerUserId: null })
  const namelessMeta = await actions.buildMapPreviewMeta({ mapInfo: { mapRawData: namelessMap, gameConfig: {}, overridingPlayers: null } }, namelessMap)
  assert.deepEqual(toPlain(namelessMeta), {
    title: '#7 ----',
    normalMapId: 7,
    designerUserId: null,
    canPlay: false,
    userRating: null,
  })

  // Campaign map
  errorCode = 0
  const campaignMap = makeNormalMapRawData(MapRawData, {
    normalMapId: null,
    campaignMapData: { campaignId: 3, campaignMapId: 5 },
    mapNameArray: [{ languageType: 1, text: 'Fortress' }],
  })
  const campaignMeta = await actions.buildMapPreviewMeta({ mapInfo: { mapRawData: campaignMap, gameConfig: {}, overridingPlayers: null } }, campaignMap)
  assert.equal(campaignMeta.title, 'Campaign #3-5 Fortress')
  assert.equal(campaignMeta.normalMapId, 0)
  assert.equal(campaignMeta.userRating, null)

  // RogueLike map
  const rlMap = makeNormalMapRawData(MapRawData, {
    normalMapId: null,
    rogueLikeMapData: { rlwCampaignId: 9, levelId: 2 },
    mapNameArray: [{ languageType: 1, text: 'Labyrinth' }],
  })
  const rlMeta = await actions.buildMapPreviewMeta({ mapInfo: { mapRawData: rlMap, gameConfig: {}, overridingPlayers: null } }, rlMap)
  assert.equal(rlMeta.title, 'RogueLike #9-2 Labyrinth')

  // warInfo source has empty title; null revisedMapRawData disables canPlay
  const warMeta = await actions.buildMapPreviewMeta(
    { warInfo: { warData: SerialWar.fromJson({}), showInitialWarData: true, overridingPlayers: null } },
    null,
  )
  assert.deepEqual(toPlain(warMeta), {
    title: '',
    normalMapId: null,
    designerUserId: null,
    canPlay: false,
    userRating: null,
  })
})

test('MapPreviewActions 5 actions and confirmOpenSubmittedEditorSlot delegate correctly via AppUiBridge and adapter', async () => {
  const { actions, appUi, MapRawData, TextType, MapsConstants } = await loadMapPreviewEnv()

  const uiCalls = []
  const adapterCalls = []
  let errorCode = 0
  let userRating = 6
  let editorData = null

  appUi.setHandler({
    showUserInfo: userId => uiCalls.push(['showUserInfo', userId]),
    showToastLang: textType => uiCalls.push(['showToastLang', textType]),
    chooseSingleNumber: opts => uiCalls.push(['chooseSingleNumber', opts]),
    showConfirm: opts => uiCalls.push(['showConfirm', opts]),
    inputInteger: opts => uiCalls.push(['inputInteger', opts]),
    chooseSingleMapEditorSlot: opts => uiCalls.push(['chooseSingleMapEditorSlot', opts]),
  })

  actions.setRuntimeAdapterForTest({
    getText: textType => `T:${String(textType)}`,
    getMapRawDataErrorCode: async () => errorCode,
    getUserMapRating: () => userRating,
    reqUserSetMapRating: (normalMapId, value) => adapterCalls.push(['reqUserSetMapRating', normalMapId, value]),
    reqMeSubmitNormalMap: params => adapterCalls.push(['reqMeSubmitNormalMap', params]),
    getMapEditorData: async slotIndex => {
      adapterCalls.push(['getMapEditorData', slotIndex])
      return editorData
    },
    checkAndCreateSimulation: async mapRawData => adapterCalls.push(['checkAndCreateSimulation', mapRawData]),
    checkAndCreateMultiFreeWar: async mapRawData => adapterCalls.push(['checkAndCreateMultiFreeWar', mapRawData]),
    gotoRwReplayListPanel: openData => adapterCalls.push(['gotoRwReplayListPanel', openData]),
    gotoMapEditorWar: async params => adapterCalls.push(['gotoMapEditorWar', params]),
  })

  // 1. openDesignerProfile
  actions.openDesignerProfile(null)
  actions.openDesignerProfile(555)
  assert.deepEqual(uiCalls, [['showUserInfo', 555]])

  // 2. playPreviewMap (null and error code)
  uiCalls.length = 0
  assert.equal(await actions.playPreviewMap(null), false)
  assert.deepEqual(uiCalls, [['showToastLang', TextType.YouCanNotDoThisRightNow]])

  uiCalls.length = 0
  errorCode = 99
  const map = makeNormalMapRawData(MapRawData, {
    campaignMapData: { campaignId: 1, campaignMapId: 2 },
    rogueLikeMapData: { rlwCampaignId: 3, levelId: 4 },
  })
  assert.equal(await actions.playPreviewMap(map), false)
  assert.deepEqual(uiCalls, [['showToastLang', TextType.YouCanNotDoThisRightNow]])

  // playPreviewMap success -> options 1, 2, invalid
  uiCalls.length = 0
  errorCode = 0
  assert.equal(await actions.playPreviewMap(map), true)
  assert.equal(uiCalls.length, 1)
  assert.equal(uiCalls[0][0], 'chooseSingleNumber')
  const playOpts = uiCalls[0][1]
  assert.deepEqual(toPlain(playOpts.availableNumberArray), [1, 2])
  assert.equal(playOpts.currentNumber, 1)
  assert.equal(playOpts.getTitleText(), `T:${String(TextType.B0401)}`)
  assert.equal(playOpts.getNumberMainText(1), `T:${String(TextType.B0325)}`)
  assert.equal(playOpts.getNumberMainText(2), `T:${String(TextType.B0557)}`)
  assert.throws(() => playOpts.getNumberMainText(99))
  await playOpts.callbackOnConfirm(1)
  await playOpts.callbackOnConfirm(2)
  assert.throws(() => playOpts.callbackOnConfirm(99))
  assert.deepEqual(toPlain(adapterCalls), [
    ['checkAndCreateSimulation', toPlain(map)],
    ['checkAndCreateMultiFreeWar', toPlain(map)],
  ])

  // 3. openMapReplays
  uiCalls.length = 0
  adapterCalls.length = 0
  actions.openMapReplays(null)
  assert.equal(uiCalls.length, 0)
  actions.openMapReplays(42)
  assert.equal(uiCalls.length, 1)
  assert.equal(uiCalls[0][0], 'showConfirm')
  assert.equal(uiCalls[0][1].getContent(), `T:${String(TextType.A0952)}`)
  uiCalls[0][1].callback()
  assert.equal(adapterCalls.length, 1)
  assert.equal(adapterCalls[0][0], 'gotoRwReplayListPanel')
  assert.equal(adapterCalls[0][1].usePreviousFilter, false)
  assert.equal(adapterCalls[0][1].usePreviousPageIndex, false)
  assert.equal(adapterCalls[0][1].filter.normalMapId, 42)

  // 4. ratePreviewMap
  uiCalls.length = 0
  adapterCalls.length = 0
  actions.ratePreviewMap(null)
  assert.equal(uiCalls.length, 0)
  userRating = null
  actions.ratePreviewMap(42)
  assert.equal(uiCalls[0][0], 'inputInteger')
  assert.equal(uiCalls[0][1].getTitle(), `T:${String(TextType.B0363)}`)
  assert.equal(uiCalls[0][1].getHelpText(), `T:${String(TextType.A0238)}`)
  assert.equal(uiCalls[0][1].currentValue, 0)
  assert.equal(uiCalls[0][1].minValue, MapsConstants.Common.MinRating)
  assert.equal(uiCalls[0][1].maxValue, MapsConstants.Common.MaxRating)
  uiCalls[0][1].callback(9)
  assert.deepEqual(toPlain(adapterCalls), [['reqUserSetMapRating', 42, 9]])

  // 5. requestEditPreviewMap
  uiCalls.length = 0
  adapterCalls.length = 0
  actions.requestEditPreviewMap(null)
  assert.deepEqual(toPlain(uiCalls), [['showToastLang', TextType.A0871]])

  uiCalls.length = 0
  actions.requestEditPreviewMap(map)
  assert.equal(uiCalls.length, 1)
  assert.equal(uiCalls[0][0], 'chooseSingleMapEditorSlot')
  const editOpts = uiCalls[0][1]
  assert.equal(editOpts.currentSlotIndex, 0)
  assert.equal(editOpts.needConfirmOverwrite, true)
  assert.equal(editOpts.needNonEmptySlot, false)
  assert.equal(editOpts.getHelpText, null)
  assert.equal(editOpts.getTitleText(), `T:${String(TextType.B1454)}`)
  editOpts.callback(3)
  assert.equal(adapterCalls.length, 1)
  assert.equal(adapterCalls[0][0], 'reqMeSubmitNormalMap')
  const submitParams = adapterCalls[0][1]
  assert.equal(submitParams.slotIndex, 3)
  assert.equal(submitParams.needReview, false)
  assert.equal(submitParams.srcNormalMapIdForAddEvent, null)
  assert.equal(submitParams.gridMarkData, null)
  assert.notEqual(submitParams.mapRawData, map)
  assert.equal(submitParams.mapRawData.getCampaignMapData(), null)
  assert.equal(submitParams.mapRawData.getRogueLikeMapData(), null)
  assert.equal(submitParams.mapRawData.getTemplateWarRuleArray()[0].getRuleAvailability()?.getCanMrw(), false)
  assert.equal(submitParams.mapRawData.getTemplateWarRuleArray()[1].getRuleAvailability()?.getCanMrw(), false)
  // Original map remains unmutated
  assert.notEqual(map.getCampaignMapData(), null)
  assert.notEqual(map.getRogueLikeMapData(), null)
  assert.equal(map.getTemplateWarRuleArray()[0].getRuleAvailability()?.getCanMrw(), true)

  // 6a. confirmOpenSubmittedEditorSlot without srcNormalMapIdForAddEvent
  uiCalls.length = 0
  adapterCalls.length = 0
  editorData = { mapRawData: map, srcNormalMapIdForAddEvent: null, gridMarkData: { mark: 1 } }
  actions.confirmOpenSubmittedEditorSlot(2)
  assert.equal(uiCalls.length, 1)
  assert.equal(uiCalls[0][1].getContent(), `T:${String(TextType.A0872)}`)
  await uiCalls[0][1].callback()
  assert.equal(uiCalls.length, 1)
  assert.equal(adapterCalls.length, 2)
  assert.equal(adapterCalls[0][0], 'getMapEditorData')
  assert.equal(adapterCalls[0][1], 2)
  assert.equal(adapterCalls[1][0], 'gotoMapEditorWar')
  assert.equal(adapterCalls[1][1].mapRawData, map)
  assert.equal(adapterCalls[1][1].slotIndex, 2)
  assert.equal(adapterCalls[1][1].isReview, false)
  assert.equal(adapterCalls[1][1].srcNormalMapIdForAddEvent, null)
  assert.deepEqual(toPlain(adapterCalls[1][1].gridMarkData), { mark: 1 })

  // 6b. confirmOpenSubmittedEditorSlot with srcNormalMapIdForAddEvent prompts R0015 confirmation
  uiCalls.length = 0
  adapterCalls.length = 0
  editorData = { mapRawData: map, srcNormalMapIdForAddEvent: 88, gridMarkData: null }
  actions.confirmOpenSubmittedEditorSlot(5)
  assert.equal(uiCalls.length, 1)
  await uiCalls[0][1].callback()
  assert.equal(uiCalls.length, 2)
  assert.equal(uiCalls[1][0], 'showConfirm')
  assert.equal(uiCalls[1][1].getContent(), `T:${String(TextType.R0015)}`)
  assert.equal(adapterCalls.length, 1)
  uiCalls[1][1].callback()
  assert.equal(adapterCalls.length, 2)
  assert.equal(adapterCalls[0][0], 'getMapEditorData')
  assert.equal(adapterCalls[0][1], 5)
  assert.equal(adapterCalls[1][0], 'gotoMapEditorWar')
  assert.equal(adapterCalls[1][1].mapRawData, map)
  assert.equal(adapterCalls[1][1].slotIndex, 5)
  assert.equal(adapterCalls[1][1].isReview, false)
  assert.equal(adapterCalls[1][1].srcNormalMapIdForAddEvent, 88)
  assert.equal(adapterCalls[1][1].gridMarkData, null)
})

test('CommonShowMapPanel delegates actions and metadata to MapPreviewActions while keeping _uiZoomMap intact', async () => {
  const calls = []
  const layoutItems = []
  let sizerOptions = null
  const labelMapName = { text: '', setText(v) { this.text = v } }
  const labelNoData = { visible: false, lang: null, setIsVisible(v) { this.visible = v }, setLangText(v) { this.lang = v } }
  const btnReplay = { visible: false, lang: null, setIsVisible(v) { this.visible = v }, setLangText(v) { this.lang = v } }
  const btnRating = { visible: false, text: '', setIsVisible(v) { this.visible = v }, setText(v) { this.text = v } }
  const btnPlay = { id: 'btnPlay' }
  const btnDesigner = { id: 'btnDesigner' }
  const btnEdit = { id: 'btnEdit' }
  const btnRotate = { id: 'btnRotate' }
  const btnClose = { id: 'btnClose' }
  const uiZoomMap = {
    visible: false,
    setIsVisible(v) { this.visible = v },
    checkAndInitSizerInfo: () => ({ setSizerOptions: opts => { sizerOptions = opts } }),
    setTouchListenerEnabled(v) { calls.push(['setTouchListenerEnabled', v]) },
    setMouseWheelListenerEnabled(v) { calls.push(['setMouseWheelListenerEnabled', v]) },
    showMapByMapData(args) { calls.push(['showMapByMapData', args]) },
    showMapByWarData: async args => { calls.push(['showMapByWarData', args]) },
    rotateBoardClockwise90() { calls.push(['rotateBoardClockwise90']) },
    clearMap() { calls.push(['clearMap']) },
  }

  let currentRevised = { id: 'revised' }
  let currentMeta = {
    title: '#42 Green Valley',
    normalMapId: 42,
    designerUserId: 1001,
    canPlay: true,
    userRating: 7,
  }

  class FakeUiPanel {
    constructor() { this._openData = undefined }
    getOpenData() { return this._openData }
    setOpenData(data) { this._openData = data }
    closePanel() { calls.push(['closePanel']) }
    async _onClosed() { calls.push(['super._onClosed']) }
    _setUiListenerArray() {}
    _setNotifyListenerArray() {}
    _setIsTouchMaskEnabled() {}
    _setIsCloseOnTouchedMask() {}
    _enableKeyEscapeToClosePanel() {}
  }

  const internal = {
    Lang_TextType: { TextType: { B0278: 'B0278', B0363: 'B0363', B0710: 'B0710' } },
    Lang_Utils: { getText: code => `LANG_${code}` },
    Timer_TimerModel: { wait: async () => {} },
    Tween_Executor: { Executor: { reset() {} } },
    Ui_Components_UiPanel: { UiPanel: FakeUiPanel },
    Ui_Types_UiHorizontalAlign: { UiHorizontalAlign: { Center: 'center' } },
    Ui_Types_UiVerticalAlign: { UiVerticalAlign: { Middle: 'middle' } },
    UiBridges_MapPreviewActions: {
      generateRevisedMapRawData: async openData => {
        calls.push(['generateRevisedMapRawData', openData])
        return currentRevised
      },
      buildMapPreviewMeta: async (openData, revised) => {
        calls.push(['buildMapPreviewMeta', openData, revised])
        return currentMeta
      },
      requestEditPreviewMap: revised => calls.push(['requestEditPreviewMap', revised]),
      playPreviewMap: async revised => {
        calls.push(['playPreviewMap', revised])
        return true
      },
      openDesignerProfile: userId => calls.push(['openDesignerProfile', userId]),
      openMapReplays: normalMapId => calls.push(['openMapReplays', normalMapId]),
      ratePreviewMap: normalMapId => calls.push(['ratePreviewMap', normalMapId]),
      confirmOpenSubmittedEditorSlot: slotIndex => calls.push(['confirmOpenSubmittedEditorSlot', slotIndex]),
    },
  }

  const mod = loadTranspiledModule('common/view/CommonShowMapPanel', internal)
  const panel = new mod.Panel()
  panel._layoutTopRight = {
    removeAllItems() { layoutItems.length = 0 },
    addItem(item) { layoutItems.push(item.id) },
    arrangeItems() { calls.push(['arrangeItems', layoutItems.slice()]) },
  }
  panel._btnPlay = btnPlay
  panel._btnDesigner = btnDesigner
  panel._btnEdit = btnEdit
  panel._btnRotate = btnRotate
  panel._btnClose = btnClose
  panel._btnReplay = btnReplay
  panel._btnRating = btnRating
  panel._uiZoomMap = uiZoomMap
  panel._labelNoData = labelNoData
  panel._labelMapName = labelMapName

  panel.updateOnLoadedSkin()
  assert.deepEqual(toPlain(sizerOptions), {
    width: { percentage: 80 },
    height: { percentage: 80 },
    horizontalAlign: { align: 'center' },
    verticalAlign: { align: 'middle' },
  })
  assert.deepEqual(calls.slice(0, 2), [
    ['setTouchListenerEnabled', true],
    ['setMouseWheelListenerEnabled', true],
  ])

  const openData = { mapInfo: { mapRawData: { raw: 1 }, gameConfig: {}, overridingPlayers: null } }
  panel.setOpenData(openData)
  await panel._doApplyOpenData()

  assert.equal(labelMapName.text, '#42 Green Valley')
  assert.equal(btnReplay.visible, true)
  assert.equal(btnRating.visible, true)
  assert.equal(btnRating.text, 'LANG_B0363:\n7')
  assert.deepEqual(layoutItems, ['btnPlay', 'btnDesigner', 'btnEdit', 'btnRotate', 'btnClose'])

  panel._onTouchedBtnEdit()
  await panel._onTouchedBtnPlay()
  panel._onTouchedBtnDesigner()
  panel._onTouchedBtnReplay()
  panel._onTouchedBtnRating()
  panel._onTouchedBtnRotate()
  panel._onNotifyMsgMeSubmitNormalMap({ msg: { getSlotIndex: () => 4 } })

  assert.deepEqual(calls.slice(-7), [
    ['requestEditPreviewMap', currentRevised],
    ['playPreviewMap', currentRevised],
    ['openDesignerProfile', 1001],
    ['openMapReplays', 42],
    ['ratePreviewMap', 42],
    ['rotateBoardClockwise90'],
    ['confirmOpenSubmittedEditorSlot', 4],
  ])

  // Rating notification refreshes preview meta and updates rating label
  currentMeta = { ...currentMeta, userRating: 10, title: '#42 Updated' }
  panel._onNotifyMsgUserSetMapRating()
  await Promise.resolve()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(btnRating.text, 'LANG_B0363:\n10')
  assert.equal(labelMapName.text, '#42 Updated')

  await panel._onClosed()
  assert.ok(calls.some(entry => entry[0] === 'clearMap'))
  assert.ok(calls.some(entry => entry[0] === 'super._onClosed'))
})
