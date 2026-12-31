import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'
import { loadInternalModules } from './helpers/load-modules.mjs'

function loadTranspiledModule(relPath, internalMock, extraGlobals = {}) {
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
      if (/\/LanguageText\.ts$/.test(specifier)) {
        return {
          LanguageText: {
            fromJson: json => ({
              ...json,
              getText: () => json.text,
            }),
          },
        }
      }
      throw new Error(`Unexpected require: ${specifier}`)
    },
    ...extraGlobals,
  }
  vm.runInNewContext(compiled, ctx)
  return ctx.exports
}

function createPanelHarness(relPath, overrides = {}) {
  const events = []
  const openedPanels = []
  const floatMessages = []

  class FakeUiPanel {
    constructor() {
      this._openData = undefined
    }
    getOpenData() {
      return this._openData
    }
    setOpenData(data) {
      this._openData = data
    }
    closePanel() {
      events.push('closePanel')
    }
    async _onClosed() {
      events.push('super._onClosed')
    }
    _getIsShowingCloseAnimation() {
      return false
    }
    _setNotifyListenerArray() {}
    _setUiListenerArray() {}
    _setInputListenerArray() {}
    _setKeyboardListener() {}
    _setIsTouchMaskEnabled() {}
    _setIsCloseOnTouchedMask() {}
    _enableKeyEscapeToClosePanel() {}
    _enableDefaultOpenAndCloseAnimation() {}
  }

  class FakeUiListItemRenderer {
    constructor() {
      this._openData = undefined
    }
    getOpenData() {
      return this._openData
    }
    setOpenData(data) {
      this._openData = data
    }
    _setUiListenerArray() {}
    _setNotifyListenerArray() {}
    _applySettingsForWholeTouch() {}
  }

  class FakeUiContainer {
    setIsTouchEnabled() {}
    setIsTouchChildrenEnabled() {}
    setMouseStyle() {}
    getEventAgent() {
      return { addPointerEventListener() {} }
    }
  }

  const noopObj = new Proxy({}, { get: () => () => {} })
  const textTypeProxy = new Proxy({}, { get: (_t, key) => String(key) })
  const panelDict = new Proxy({}, { get: (_t, key) => String(key) })

  const internal = {
    AuxiliaryTypes_AuxiliaryTypes: {},
    Cos_Constants: { CoId: { Empty: 0 }, DisplayCategoryArray: [], ForceArray: [] },
    FloatText: {
      show: msg => floatMessages.push(msg),
      showLang: code => floatMessages.push(code),
    },
    ForceSkins_Constants: { SkinId: { First: 1 } },
    ForceSkins_Utils: { getDefaultSkinId: () => 1 },
    GameConfigs_Provider: { getLatestGameConfig: async () => ({}) },
    GamePanels_Dict: { getDict: () => panelDict },
    GamePanels_Manager: {
      openPanel: (panel, data) => openedPanels.push({ panel, data }),
      closePanel: panel => events.push(`manager.closePanel:${panel}`),
    },
    Helpers_Collection: {
      createRange: (start, end) => Array.from({ length: end - start }, (_, i) => start + i),
      getNonNullElements: arr => arr.filter(v => v != null),
    },
    Helpers_ImageSource: {
      getCoEye: () => '',
      getCoEyeBackgroundByCoId: () => '',
      getSkinCircle: () => '',
    },
    Helpers_Misc: {
      getExisted: v => {
        if (v == null) throw new Error('Expected value')
        return v
      },
      newError: msg => new Error(msg),
    },
    Helpers_PointerInput: { MouseStyleType: { Pointer: 'pointer' }, PointerEventType: { Tap: 'tap' } },
    Helpers_ProtoSchema_WarSerialization_SerialWar: { getWarTypeId: () => 0 },
    Helpers_Text: { format: (_fmt, v) => String(v) },
    Keyboard_KbTypes: {
      KeyCode: {
        J: 'J',
        K: 'K',
        Enter: 'Enter',
        Escape: 'Escape',
        Control: 'Control',
        C: 'C',
        V: 'V',
        Backspace: 'Backspace',
        Add: 'Add',
        Sub: 'Sub',
        Num0: 'Num0',
        Num1: 'Num1',
        Num2: 'Num2',
        Num3: 'Num3',
        Num4: 'Num4',
        Num5: 'Num5',
        Num6: 'Num6',
        Num7: 'Num7',
        Num8: 'Num8',
        Num9: 'Num9',
      },
    },
    Lang_Constants: { UndefinedError: 'ERR' },
    Lang_TextType: { TextType: textTypeProxy },
    Lang_Utils: {
      getText: code => String(code),
      getFormattedText: (code, arg) => `${String(code)}:${String(arg)}`,
      getLanguageText: () => '',
      getLanguageTypeName: () => 'EN',
      getCurrentLanguageType: () => 1,
      getSecondaryLanguageType: () => 2,
      getTimeDurationText2: v => `${v}s`,
      getTimestampShortText: v => String(v),
      getWarTypeName: () => 'WAR',
      getMapReviewStatusText: () => 'OK',
      getUnitName: () => 'UNIT',
    },
    MapEditor_Models_MeModel: {
      getMapEditorData: async () => ({ mapRawData: {} }),
      getMaxSlotsCount: () => 2,
    },
    Maps_Constants: {
      ReviewStatus: { None: 0, Reviewing: 1, Rejected: 2, Accepted: 3 },
      SortType: { MapName: 0 },
    },
    Maps_Utils_MapRawData: { getErrorCode: async () => 0 },
    NormalMap_Model_NormalMapModel: {
      checkIsMeetFilter: async () => true,
      sortMapArray: async arr => arr,
      getRawData: async () => null,
      getBriefData: async () => null,
    },
    Numbers_Utils: {
      getValueInRange: ({ rawValue, minValue, maxValue }) => Math.min(maxValue, Math.max(minValue, rawValue)),
    },
    Players_Constants: { PlayerIndex: { First: 1 } },
    SinglePlayerMode_Model_SpmModel: {
      getSlotFullData: async () => null,
      getSlotName: async () => 'Slot',
    },
    SinglePlayerWars_Constants: { Common: { MaxSaveSlotCount: 2, MaxSaveSlotCommentLength: 20 } },
    Sounds_Constants: { ShortSfxCode: { ButtonCancel01: 1, ButtonConfirm01: 2, ButtonForbidden01: 3, ButtonNeutral01: 4 } },
    Sounds_SoundPlayer: { playShortSfx: () => {} },
    Stages_Constants: { Dimension: { DesignMinHeight: 600 } },
    Tween_Executor: { Executor: { removeTweens() {}, get: () => ({ to() { return this } }) } },
    Ui_Components_UiContainer: { UiContainer: FakeUiContainer },
    Ui_Components_UiImage: { UiImage: class {} },
    Ui_Components_UiLayout: { UiLayout: class {} },
    Ui_Components_UiListItemRenderer: { UiListItemRenderer: FakeUiListItemRenderer },
    Ui_Components_UiPanel: { UiPanel: FakeUiPanel },
    Ui_Utils_UiSkinHelpers: { loadSkin() {} },
    Units_UnitViewPool: { UnitViewPool: { getInstance: () => ({ acquire: () => noopObj, release() {} }) } },
    WarTypes_Utils: { getItemRendererBackground: () => '' },
    ...overrides,
  }

  const mod = loadTranspiledModule(relPath, internal)
  const panel = new mod.Panel()

  const uiStub = () => ({
    setText() {},
    setLangText() {},
    setTextColor() {},
    setIsVisible() {},
    setUnscaledManualWidth() {},
    setUnscaledManualHeight() {},
    getScaledHeight: () => 50,
    getIsVisible: () => true,
    scrollTop() {},
    arrangeItems() {},
    loadSource() {},
    setInputText(v) { this._val = v },
    trimInputText() { return (this._val ?? '').trim() },
    setInputMaxLength() {},
    setInputMultiline() {},
    setItemRendererClass() {},
    bindData: async arr => { uiStub._lastBound = arr },
    getBoundDataArray: () => [],
    getSelectedDataArray: () => [],
    getSelectedItemIndexes: () => [],
    getFirstSelectedData: () => null,
    setSelectedItemIndex() {},
    setSelectedItemIndexes() {},
    updateSingleData() {},
    scrollToItem() {},
    removeAllItems: async () => { events.push('removeAllItems') },
    clearMap: () => { events.push('clearMap') },
    showMapByMapData() {},
    showMapByWarData: async () => {},
    updateOnItemsChanged() {},
    setOpenData() {},
    applyOpenData: async () => {},
    open: async () => {},
    close: async () => { events.push('uiCoInfo.close') },
  })

  for (const name of [
    '_imgMask', '_group', '_labelTitle', '_scrContent', '_labelContent',
    '_btnConfirm', '_btnConfirm1', '_btnConfirm2', '_btnCancel', '_btnClose',
    '_btnSettings', '_btnHelp', '_btnSwitch', '_btnClear', '_btnEmpty', '_btnMin',
    '_btnMax', '_btnDelete1', '_btnDelete2', '_btnSetNull', '_btnCo', '_btnColor',
    '_btnSearch', '_btnSort', '_btnPrevPage', '_btnNextPage',
    '_labelTips', '_labelNoData', '_labelKeyboardTips', '_labelValue', '_labelValueInDay',
    '_label1', '_label2', '_labelSelectAll', '_labelSelectedTitle', '_labelSelected',
    '_labelPageTitle', '_labelPage',
    '_layoutValue', '_layoutCo', '_layoutColor', '_layoutSelected', '_layoutPage',
    '_groupValue', '_groupNumber', '_groupOperator', '_groupBtn2', '_groupSelectAll',
    '_groupSelected', '_groupCoNames', '_groupDetail', '_groupZoomMap',
    '_imgSelectAll', '_imgCo', '_imgColor',
    '_scrollCoNames', '_uiCoInfo', '_zoomMap',
    '_input1', '_input2',
    '_list', '_listSlot', '_listUnitType', '_listMap', '_srlSaveSlot',
  ]) {
    panel[name] = uiStub()
  }

  return { mod, panel, events, openedPanels, floatMessages, internal }
}

test('AppUiBridge headless defaults are safe no-ops for all 31 base methods and isChatPanelOpen returns false', async () => {
  const load = await loadInternalModules()
  const internal = await load(new URL('../src/internal.ts', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
  const bridge = internal.UiBridges_AppUiBridge

  bridge.resetHandler()
  assert.doesNotThrow(() => bridge.showToast('hello'))
  assert.doesNotThrow(() => bridge.showToastLang(0))
  assert.doesNotThrow(() => bridge.showAlert({ getTitle: () => 't', getContent: () => 'c' }))
  assert.doesNotThrow(() => bridge.showConfirm({ getContent: () => 'c', callback: () => {} }))
  assert.doesNotThrow(() => bridge.showError('err'))
  assert.doesNotThrow(() => bridge.openBlock({ title: 't', content: 'c' }))
  assert.doesNotThrow(() => bridge.closeBlock())
  assert.doesNotThrow(() => bridge.showHelp({ getContent: () => 'help' }))
  assert.doesNotThrow(() => bridge.inputText({
    title: 't',
    currentValue: '',
    tips: null,
    maxChars: 10,
    charRestrict: null,
    callback: () => {},
  }))
  assert.doesNotThrow(() => bridge.inputInteger({
    getTitle: () => 't',
    currentValue: 1,
    minValue: 0,
    maxValue: 10,
    callback: () => {},
  }))
  assert.doesNotThrow(() => bridge.inputNullableInteger({
    getTitle: () => 't',
    currentValue: null,
    minValue: 0,
    maxValue: 10,
    callback: () => {},
  }))
  assert.doesNotThrow(() => bridge.inputShortLangText({
    currentTextArray: [],
    maxTextLength: 10,
    callback: () => {},
  }))
  assert.doesNotThrow(() => bridge.inputLanguageText({
    maxLength: 10,
    currentTextArray: null,
    getTitle: () => 't',
    callback: () => {},
  }))
  assert.doesNotThrow(() => bridge.inputDuration({
    title: 't',
    currentValue: 60,
    minValue: 0,
    maxValue: 3600,
    tips: null,
    callback: () => {},
  }))
  assert.doesNotThrow(() => bridge.chooseSingleNumber({
    currentNumber: 0,
    availableNumberArray: [0],
    getTitleText: () => 't',
    getNumberMainText: () => 'm',
    callbackOnConfirm: () => {},
  }))
  assert.doesNotThrow(() => bridge.chooseMultiNumber({
    currentNumberArray: [],
    availableNumberArray: [1, 2],
    getTitleText: () => 't',
    getNumberMainText: () => 'm',
    callbackOnConfirm: () => {},
  }))
  assert.doesNotThrow(() => bridge.chooseMultiInteger({
    currentIntegerArray: [],
    availableIntegerArray: [1, 2],
    getTitleText: () => 't',
    callbackOnConfirm: () => {},
  }))
  assert.doesNotThrow(() => bridge.chooseCoAndColor({
    gcData: {},
    availableCoIdArray: [0],
    availableSkinIdArray: [1],
    currentCoId: 0,
    currentSkinId: 1,
    callback: () => {},
  }))
  assert.doesNotThrow(() => bridge.chooseSingleMapEditorSlot({
    currentSlotIndex: 0,
    needConfirmOverwrite: false,
    needNonEmptySlot: false,
    getHelpText: null,
    callback: () => {},
  }))
  assert.doesNotThrow(() => bridge.chooseSingleSkinId({
    currentSkinId: 1,
    availableSkinIdArray: [1],
    callback: () => {},
  }))
  assert.doesNotThrow(() => bridge.chooseSingleCoId({
    currentCoId: 0,
    availableCoIdArray: [0],
    gameConfig: {},
    isBan: false,
    callbackOnConfirm: () => {},
  }))
  assert.doesNotThrow(() => bridge.chooseMultiUnitType({
    gameConfig: {},
    currentUnitTypeArray: [],
    availableUnitTypeArray: [1],
    callbackOnConfirm: () => {},
  }))
  assert.doesNotThrow(() => bridge.chooseSingleNormalMapId({
    availableNormalMapIdArray: [1],
    getTitleText: () => 't',
    callback: () => {},
  }))
  assert.doesNotThrow(() => bridge.chooseSingleSpmSaveSlot({
    currentSlotIndex: 0,
    needComment: false,
    needConfirmOverwrite: false,
    callback: () => {},
  }))
  assert.doesNotThrow(() => bridge.showMap({}))
  assert.doesNotThrow(() => bridge.showCoInfo({ gameConfig: {}, coId: 0 }))
  assert.doesNotThrow(() => bridge.showUserInfo(123))
  assert.equal(bridge.isChatPanelOpen(), false)
  assert.doesNotThrow(() => bridge.openRlwPostBattleConfirm())
  assert.doesNotThrow(() => bridge.openRlwTalentReward())
  assert.doesNotThrow(() => bridge.openRlwRunSummary({ isLeaderboardEligible: true }))
})

const normalize = value => (value != null && typeof value === 'object') ? JSON.parse(JSON.stringify(value)) : value

test('AppUiBridge all 19 *Async methods resolve immediately to default values in headless mode', async () => {
  const load = await loadInternalModules()
  const internal = await load(new URL('../src/internal.ts', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
  const bridge = internal.UiBridges_AppUiBridge

  bridge.resetHandler()
  assert.equal(await bridge.alertAsync({ getTitle: () => 't', getContent: () => 'c' }), undefined)
  assert.equal(await bridge.confirmAsync({ getContent: () => 'c' }), false)
  assert.equal(await bridge.confirmChoiceAsync({ getContent: () => 'c' }), 'dismiss')
  assert.equal(await bridge.inputTextAsync({ title: 't', currentValue: '', tips: null, maxChars: 10, charRestrict: null }), null)
  assert.equal(await bridge.inputIntegerAsync({ getTitle: () => 't', currentValue: 1, minValue: 0, maxValue: 10 }), null)
  assert.deepEqual(normalize(await bridge.inputNullableIntegerAsync({ getTitle: () => 't', currentValue: 1, minValue: 0, maxValue: 10 })), { confirmed: false })
  assert.equal(await bridge.inputShortLangTextAsync({ currentTextArray: [], maxTextLength: 10 }), null)
  assert.equal(await bridge.inputLanguageTextAsync({ maxLength: 10, currentTextArray: null, getTitle: () => 't' }), null)
  assert.equal(await bridge.inputDurationAsync({ title: 't', currentValue: 60, minValue: 0, maxValue: 3600, tips: null }), null)
  assert.equal(await bridge.chooseSingleNumberAsync({ currentNumber: 0, availableNumberArray: [0], getTitleText: () => 't', getNumberMainText: () => 'm' }), null)
  assert.equal(await bridge.chooseMultiNumberAsync({ currentNumberArray: [], availableNumberArray: [1], getTitleText: () => 't', getNumberMainText: () => 'm' }), null)
  assert.equal(await bridge.chooseMultiIntegerAsync({ currentIntegerArray: [], availableIntegerArray: [1], getTitleText: () => 't' }), null)
  assert.equal(await bridge.chooseCoAndColorAsync({ gcData: {}, availableCoIdArray: [0], availableSkinIdArray: [1], currentCoId: 0, currentSkinId: 1 }), null)
  assert.equal(await bridge.chooseSingleMapEditorSlotAsync({ currentSlotIndex: 0, needConfirmOverwrite: false, needNonEmptySlot: false, getHelpText: null }), null)
  assert.equal(await bridge.chooseSingleSkinIdAsync({ currentSkinId: 1, availableSkinIdArray: [1] }), null)
  assert.deepEqual(normalize(await bridge.chooseSingleCoIdAsync({ currentCoId: 0, availableCoIdArray: [0], gameConfig: {}, isBan: false })), { type: 'cancelled' })
  assert.equal(await bridge.chooseMultiUnitTypeAsync({ gameConfig: {}, currentUnitTypeArray: [], availableUnitTypeArray: [1] }), null)
  assert.equal(await bridge.chooseSingleNormalMapIdAsync({ availableNormalMapIdArray: [1], getTitleText: () => 't' }), null)
  assert.equal(await bridge.chooseSingleSpmSaveSlotAsync({ currentSlotIndex: 0, needComment: false, needConfirmOverwrite: false }), null)
})

test('AppUiBridge setHandler supports partial override, full replacement, null, and resetHandler', async () => {
  const load = await loadInternalModules()
  const internal = await load(new URL('../src/internal.ts', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
  const bridge = internal.UiBridges_AppUiBridge

  const toasts = []
  bridge.setHandler({
    showToast: text => toasts.push(text),
    isChatPanelOpen: () => true,
  })
  bridge.showToast('msg-1')
  assert.deepEqual(toasts, ['msg-1'])
  assert.equal(bridge.isChatPanelOpen(), true)
  assert.doesNotThrow(() => bridge.showError('ignored'))

  // Full replacement resets previously overridden fields back to headless defaults.
  const alerts = []
  bridge.setHandler({
    showAlert: opts => alerts.push(opts.getTitle()),
  })
  bridge.showToast('should-not-record')
  bridge.showAlert({ getTitle: () => 'alert-1', getContent: () => 'body' })
  assert.deepEqual(toasts, ['msg-1'])
  assert.equal(bridge.isChatPanelOpen(), false)
  assert.deepEqual(alerts, ['alert-1'])

  bridge.setHandler(null)
  bridge.showAlert({ getTitle: () => 'alert-2', getContent: () => 'body' })
  assert.deepEqual(alerts, ['alert-1'])

  bridge.setHandler({ isChatPanelOpen: () => true })
  assert.equal(bridge.isChatPanelOpen(), true)
  bridge.resetHandler()
  assert.equal(bridge.isChatPanelOpen(), false)
})

test('AppUiBridge patchHandler supports stacking, out-of-order/idempotent revoke, snapshot safety, setHandler clear, and *Async toggling', async () => {
  const bridge = loadTranspiledModule('uiBridges/AppUiBridge', {})
  const log = []

  bridge.setHandler({
    showToast: text => log.push(['base', text]),
    isChatPanelOpen: () => false,
  })

  const patchObj1 = {
    showToast: text => log.push(['p1', text]),
    isChatPanelOpen: () => true,
  }
  const revoke1 = bridge.patchHandler(patchObj1)
  // Mutating the original patch object after registration must have no effect.
  patchObj1.showToast = text => log.push(['mutated', text])

  const revoke2 = bridge.patchHandler({
    showToast: text => log.push(['p2', text]),
  })

  bridge.showToast('a')
  assert.equal(bridge.isChatPanelOpen(), true)

  // Out-of-order revoke of lower patch keeps upper patch active, removes lower patch's other keys.
  revoke1()
  revoke1() // idempotent
  bridge.showToast('b')
  assert.equal(bridge.isChatPanelOpen(), false)

  // Revoking upper patch falls back to base handler.
  revoke2()
  bridge.showToast('c')
  assert.deepEqual(log, [
    ['p2', 'a'],
    ['p2', 'b'],
    ['base', 'c'],
  ])

  // Stacking again: revoking top falls back to lower patch.
  const rA = bridge.patchHandler({ showToast: text => log.push(['A', text]) })
  const rB = bridge.patchHandler({ showToast: text => log.push(['B', text]) })
  rB()
  bridge.showToast('d')
  assert.deepEqual(log.at(-1), ['A', 'd'])

  // setHandler clears entire patch stack.
  bridge.setHandler({ showToast: text => log.push(['newBase', text]) })
  bridge.showToast('e')
  rA()
  bridge.showToast('f')
  assert.deepEqual(log.slice(-2), [['newBase', 'e'], ['newBase', 'f']])

  // patchHandler toggles *Async between custom handler and headless default.
  bridge.resetHandler()
  assert.equal(await bridge.confirmAsync({ getContent: () => 'c' }), false)
  const revokeConfirm = bridge.patchHandler({
    showConfirm: opts => opts.callback(),
  })
  assert.equal(await bridge.confirmAsync({ getContent: () => 'c' }), true)
  revokeConfirm()
  assert.equal(await bridge.confirmAsync({ getContent: () => 'c' }), false)
})

test('AppUiBridge all 19 *Async methods settle accurately and ignore duplicate invocations', async () => {
  const bridge = loadTranspiledModule('uiBridges/AppUiBridge', {})
  let captured = null
  const capture = key => opts => { captured = { key, opts } }

  bridge.setHandler({
    showAlert: capture('showAlert'),
    showConfirm: capture('showConfirm'),
    inputText: capture('inputText'),
    inputInteger: capture('inputInteger'),
    inputNullableInteger: capture('inputNullableInteger'),
    inputShortLangText: capture('inputShortLangText'),
    inputLanguageText: capture('inputLanguageText'),
    inputDuration: capture('inputDuration'),
    chooseSingleNumber: capture('chooseSingleNumber'),
    chooseMultiNumber: capture('chooseMultiNumber'),
    chooseMultiInteger: capture('chooseMultiInteger'),
    chooseCoAndColor: capture('chooseCoAndColor'),
    chooseSingleMapEditorSlot: capture('chooseSingleMapEditorSlot'),
    chooseSingleSkinId: capture('chooseSingleSkinId'),
    chooseSingleCoId: capture('chooseSingleCoId'),
    chooseMultiUnitType: capture('chooseMultiUnitType'),
    chooseSingleNormalMapId: capture('chooseSingleNormalMapId'),
    chooseSingleSpmSaveSlot: capture('chooseSingleSpmSaveSlot'),
  })

  // alertAsync (callback & callbackOnClose)
  let p = bridge.alertAsync({ getTitle: () => 't', getContent: () => 'c' })
  captured.opts.callback()
  captured.opts.callbackOnClose()
  assert.equal(await p, undefined)
  p = bridge.alertAsync({ getTitle: () => 't', getContent: () => 'c' })
  captured.opts.callbackOnClose()
  assert.equal(await p, undefined)

  // confirmAsync (confirm / cancel / close)
  p = bridge.confirmAsync({ getContent: () => 'c' })
  captured.opts.callback()
  captured.opts.callbackOnCancel()
  assert.equal(await p, true)

  p = bridge.confirmAsync({ getContent: () => 'c' })
  captured.opts.callbackOnCancel()
  captured.opts.callback()
  assert.equal(await p, false)

  p = bridge.confirmAsync({ getContent: () => 'c' })
  captured.opts.callbackOnClose()
  assert.equal(await p, false)

  // confirmChoiceAsync (confirm / cancel / dismiss)
  p = bridge.confirmChoiceAsync({ getContent: () => 'c' })
  captured.opts.callback()
  captured.opts.callbackOnCancel()
  assert.equal(await p, 'confirm')

  p = bridge.confirmChoiceAsync({ getContent: () => 'c' })
  captured.opts.callbackOnCancel()
  captured.opts.callbackOnClose()
  assert.equal(await p, 'cancel')

  p = bridge.confirmChoiceAsync({ getContent: () => 'c' })
  captured.opts.callbackOnClose()
  captured.opts.callback()
  assert.equal(await p, 'dismiss')

  // inputTextAsync forces isAutoClose: true
  p = bridge.inputTextAsync({ title: 't', currentValue: '', tips: null, maxChars: 10, charRestrict: null })
  assert.equal(captured.opts.isAutoClose, true)
  captured.opts.callback('hello', () => {})
  captured.opts.callbackOnCancel()
  assert.equal(await p, 'hello')
  p = bridge.inputTextAsync({ title: 't', currentValue: '', tips: null, maxChars: 10, charRestrict: null })
  captured.opts.callbackOnCancel()
  assert.equal(await p, null)

  // inputIntegerAsync
  p = bridge.inputIntegerAsync({ getTitle: () => 't', currentValue: 1, minValue: 0, maxValue: 10 })
  captured.opts.callback(7)
  captured.opts.callbackOnCancel()
  assert.equal(await p, 7)
  p = bridge.inputIntegerAsync({ getTitle: () => 't', currentValue: 1, minValue: 0, maxValue: 10 })
  captured.opts.callbackOnCancel()
  assert.equal(await p, null)

  // inputNullableIntegerAsync distinguishes value, null, undefined, and cancel
  p = bridge.inputNullableIntegerAsync({ getTitle: () => 't', currentValue: 1, minValue: 0, maxValue: 100 })
  captured.opts.callback(42)
  captured.opts.callbackOnCancel()
  assert.deepEqual(normalize(await p), { confirmed: true, value: 42 })

  p = bridge.inputNullableIntegerAsync({ getTitle: () => 't', currentValue: 1, minValue: 0, maxValue: 100 })
  captured.opts.callback(null)
  assert.deepEqual(normalize(await p), { confirmed: true, value: null })

  p = bridge.inputNullableIntegerAsync({ getTitle: () => 't', currentValue: 1, minValue: 0, maxValue: 100 })
  captured.opts.callback(undefined)
  assert.deepEqual(normalize(await p), { confirmed: true, value: null })

  p = bridge.inputNullableIntegerAsync({ getTitle: () => 't', currentValue: 1, minValue: 0, maxValue: 100 })
  captured.opts.callbackOnCancel()
  captured.opts.callback(9)
  assert.deepEqual(normalize(await p), { confirmed: false })

  // inputShortLangTextAsync
  const langArr = [{ languageType: 1, text: 'hi' }]
  p = bridge.inputShortLangTextAsync({ currentTextArray: [], maxTextLength: 10 })
  captured.opts.callback(langArr)
  captured.opts.callbackOnCancel()
  assert.equal(await p, langArr)
  p = bridge.inputShortLangTextAsync({ currentTextArray: [], maxTextLength: 10 })
  captured.opts.callbackOnCancel()
  assert.equal(await p, null)

  // inputLanguageTextAsync
  p = bridge.inputLanguageTextAsync({ maxLength: 10, currentTextArray: null, getTitle: () => 't' })
  captured.opts.callback(langArr)
  captured.opts.callbackOnCancel()
  assert.equal(await p, langArr)
  p = bridge.inputLanguageTextAsync({ maxLength: 10, currentTextArray: null, getTitle: () => 't' })
  captured.opts.callbackOnCancel()
  assert.equal(await p, null)

  // inputDurationAsync
  p = bridge.inputDurationAsync({ title: 't', currentValue: 60, minValue: 0, maxValue: 3600, tips: null })
  captured.opts.callback(120)
  captured.opts.callbackOnCancel()
  assert.equal(await p, 120)
  p = bridge.inputDurationAsync({ title: 't', currentValue: 60, minValue: 0, maxValue: 3600, tips: null })
  captured.opts.callbackOnCancel()
  assert.equal(await p, null)

  // chooseSingleNumberAsync
  p = bridge.chooseSingleNumberAsync({ currentNumber: 0, availableNumberArray: [0, 1], getTitleText: () => 't', getNumberMainText: () => 'm' })
  captured.opts.callbackOnConfirm(1)
  captured.opts.callbackOnCancel()
  assert.equal(await p, 1)
  p = bridge.chooseSingleNumberAsync({ currentNumber: 0, availableNumberArray: [0, 1], getTitleText: () => 't', getNumberMainText: () => 'm' })
  captured.opts.callbackOnCancel()
  assert.equal(await p, null)

  // chooseMultiNumberAsync
  p = bridge.chooseMultiNumberAsync({ currentNumberArray: [], availableNumberArray: [1, 2], getTitleText: () => 't', getNumberMainText: () => 'm' })
  captured.opts.callbackOnConfirm([1, 2])
  captured.opts.callbackOnCancel()
  assert.deepEqual(await p, [1, 2])
  p = bridge.chooseMultiNumberAsync({ currentNumberArray: [], availableNumberArray: [1, 2], getTitleText: () => 't', getNumberMainText: () => 'm' })
  captured.opts.callbackOnCancel()
  assert.equal(await p, null)

  // chooseMultiIntegerAsync
  p = bridge.chooseMultiIntegerAsync({ currentIntegerArray: [], availableIntegerArray: [3, 4], getTitleText: () => 't' })
  captured.opts.callbackOnConfirm([3, 4])
  captured.opts.callbackOnCancel()
  assert.deepEqual(await p, [3, 4])
  p = bridge.chooseMultiIntegerAsync({ currentIntegerArray: [], availableIntegerArray: [3, 4], getTitleText: () => 't' })
  captured.opts.callbackOnCancel()
  assert.equal(await p, null)

  // chooseCoAndColorAsync
  p = bridge.chooseCoAndColorAsync({ gcData: {}, availableCoIdArray: [1], availableSkinIdArray: [2], currentCoId: 1, currentSkinId: 2 })
  captured.opts.callback(5, 3)
  captured.opts.callbackOnCancel()
  assert.deepEqual(normalize(await p), { coId: 5, unitAndTileSkinId: 3 })
  p = bridge.chooseCoAndColorAsync({ gcData: {}, availableCoIdArray: [1], availableSkinIdArray: [2], currentCoId: 1, currentSkinId: 2 })
  captured.opts.callbackOnCancel()
  assert.equal(await p, null)

  // chooseSingleMapEditorSlotAsync
  p = bridge.chooseSingleMapEditorSlotAsync({ currentSlotIndex: 0, needConfirmOverwrite: false, needNonEmptySlot: false, getHelpText: null })
  captured.opts.callback(4)
  captured.opts.callbackOnCancel()
  assert.equal(await p, 4)
  p = bridge.chooseSingleMapEditorSlotAsync({ currentSlotIndex: 0, needConfirmOverwrite: false, needNonEmptySlot: false, getHelpText: null })
  captured.opts.callbackOnCancel()
  assert.equal(await p, null)

  // chooseSingleSkinIdAsync
  p = bridge.chooseSingleSkinIdAsync({ currentSkinId: 1, availableSkinIdArray: [1, 2] })
  captured.opts.callback(2)
  captured.opts.callbackOnCancel()
  assert.equal(await p, 2)
  p = bridge.chooseSingleSkinIdAsync({ currentSkinId: 1, availableSkinIdArray: [1, 2] })
  captured.opts.callbackOnCancel()
  assert.equal(await p, null)

  // chooseSingleCoIdAsync distinguishes selected / setNull / cancelled, forces keepOpenOnConfirm: false, respects allowSetNull: false
  p = bridge.chooseSingleCoIdAsync({ currentCoId: 0, availableCoIdArray: [0, 9], gameConfig: {}, isBan: false })
  assert.equal(captured.opts.keepOpenOnConfirm, false)
  assert.equal(typeof captured.opts.callbackOnSetNull, 'function')
  captured.opts.callbackOnConfirm(9)
  captured.opts.callbackOnSetNull()
  captured.opts.callbackOnCancel()
  assert.deepEqual(normalize(await p), { type: 'selected', coId: 9 })

  p = bridge.chooseSingleCoIdAsync({ currentCoId: 0, availableCoIdArray: [0, 9], gameConfig: {}, isBan: false })
  captured.opts.callbackOnSetNull()
  captured.opts.callbackOnCancel()
  assert.deepEqual(normalize(await p), { type: 'setNull' })

  p = bridge.chooseSingleCoIdAsync({ currentCoId: 0, availableCoIdArray: [0, 9], gameConfig: {}, isBan: false, allowSetNull: false })
  assert.equal(captured.opts.keepOpenOnConfirm, false)
  assert.equal(captured.opts.callbackOnSetNull, undefined)
  captured.opts.callbackOnCancel()
  assert.deepEqual(normalize(await p), { type: 'cancelled' })

  // chooseMultiUnitTypeAsync
  p = bridge.chooseMultiUnitTypeAsync({ gameConfig: {}, currentUnitTypeArray: [], availableUnitTypeArray: [1, 2] })
  captured.opts.callbackOnConfirm([2])
  captured.opts.callbackOnCancel()
  assert.deepEqual(normalize(await p), [2])
  p = bridge.chooseMultiUnitTypeAsync({ gameConfig: {}, currentUnitTypeArray: [], availableUnitTypeArray: [1, 2] })
  captured.opts.callbackOnCancel()
  assert.equal(await p, null)

  // chooseSingleNormalMapIdAsync forces isAutoClose: true
  p = bridge.chooseSingleNormalMapIdAsync({ availableNormalMapIdArray: [10], getTitleText: () => 't' })
  assert.equal(captured.opts.isAutoClose, true)
  captured.opts.callback(10)
  captured.opts.callbackOnCancel()
  assert.equal(await p, 10)
  p = bridge.chooseSingleNormalMapIdAsync({ availableNormalMapIdArray: [10], getTitleText: () => 't' })
  captured.opts.callbackOnCancel()
  assert.equal(await p, null)

  // chooseSingleSpmSaveSlotAsync
  p = bridge.chooseSingleSpmSaveSlotAsync({ currentSlotIndex: 0, needComment: true, needConfirmOverwrite: false })
  captured.opts.callback(2, 'note')
  captured.opts.callbackOnCancel()
  assert.deepEqual(normalize(await p), { slotIndex: 2, comment: 'note' })
  p = bridge.chooseSingleSpmSaveSlotAsync({ currentSlotIndex: 0, needComment: false, needConfirmOverwrite: false })
  captured.opts.callbackOnCancel()
  assert.equal(await p, null)
})

test('WarUiBridge headless defaults resolve immediately and support handler override and reset', async () => {
  const load = await loadInternalModules()
  const internal = await load(new URL('../src/internal.ts', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
  const bridge = internal.UiBridges_WarUiBridge

  bridge.resetHandler()
  await Promise.all([
    bridge.showBeginTurn({ gameConfig: {}, playerIndex: 1, teamIndex: 1, nickname: 'P1', coId: 0, unitAndTileSkinId: 1 }),
    bridge.showCaptureProgress({ maxValue: 20, currentValue: 10, newValue: 20 }),
    bridge.showBigDialogue({ war: {}, actionData: {} }),
    bridge.showSmallDialogue({ war: {}, actionData: {} }),
  ])

  let finishBeginTurn = null
  const events = []
  bridge.setHandler({
    showBeginTurn: opts => new Promise(resolve => {
      events.push(['beginTurn', opts.nickname])
      finishBeginTurn = resolve
    }),
  })

  let settled = false
  const p = bridge.showBeginTurn({ gameConfig: {}, playerIndex: 1, teamIndex: 1, nickname: 'Alice', coId: 0, unitAndTileSkinId: 1 })
    .then(() => { settled = true })
  assert.deepEqual(events, [['beginTurn', 'Alice']])
  assert.equal(settled, false)
  // Unoverridden methods still resolve immediately.
  await bridge.showCaptureProgress({ maxValue: 20, currentValue: 0, newValue: 10 })
  finishBeginTurn()
  await p
  assert.equal(settled, true)

  bridge.setHandler(null)
  await bridge.showBeginTurn({ gameConfig: {}, playerIndex: 1, teamIndex: 1, nickname: 'Bob', coId: 0, unitAndTileSkinId: 1 })
  assert.deepEqual(events, [['beginTurn', 'Alice']])

  bridge.setHandler({ showSmallDialogue: async () => { events.push(['small']) } })
  bridge.resetHandler()
  await bridge.showSmallDialogue({ war: {}, actionData: {} })
  assert.deepEqual(events, [['beginTurn', 'Alice']])
})

test('LegacyUiBridgeAdapter.install() delegates all 31 AppUiBridge methods and 4 WarUiBridge methods', async () => {
  const calls = []
  let isChatOpen = false
  const panelDict = new Proxy({}, { get: (_t, key) => String(key) })

  const internal = {
    UiBridges_LegacyFloatText: {
      show: text => calls.push(['toast', text]),
      showLang: textType => calls.push(['toastLang', textType]),
    },
    GamePanels_Dict: {
      getDict: () => panelDict,
    },
    GamePanels_Manager: {
      openPanel: (panel, data) => calls.push(['open', panel, data]),
      closePanel: panel => calls.push(['close', panel]),
      checkIsPanelOpen: panel => (panel === 'ChatPanel' && isChatOpen),
    },
  }

  for (const [name, filename] of [
    ['AuxiliaryTypes_ExternalStore', 'auxiliaryTypes/ExternalStore'],
    ['UiBridges_CanvasSurfaceBridge', 'uiBridges/CanvasSurfaceBridge'],
    ['AppSessions_BlockStore', 'appSessions/BlockStore'],
    ['UiBridges_AppUiBridge', 'uiBridges/AppUiBridge'],
    ['UiBridges_WarUiBridge', 'uiBridges/WarUiBridge'],
    ['UiBridges_LegacyUiBridgeAdapter', 'uiBridges/LegacyUiBridgeAdapter'],
  ]) {
    internal[name] = loadTranspiledModule(filename, internal)
  }

  internal.UiBridges_LegacyUiBridgeAdapter.install()

  const app = internal.UiBridges_AppUiBridge
  const war = internal.UiBridges_WarUiBridge

  app.showToast('hi')
  app.showToastLang(42)
  assert.equal(app.isChatPanelOpen(), false)
  isChatOpen = true
  assert.equal(app.isChatPanelOpen(), true)

  const opts = { marker: true }
  app.showAlert(opts)
  calls.at(-1)[2].callbackOnClose()
  app.showConfirm(opts)
  app.showError('boom')
  app.openBlock(opts)
  app.closeBlock()
  app.showHelp(opts)
  app.inputText(opts)
  app.inputInteger(opts)
  app.inputNullableInteger(opts)
  app.inputShortLangText(opts)
  app.inputLanguageText(opts)
  app.inputDuration(opts)
  app.chooseSingleNumber(opts)
  app.chooseMultiNumber(opts)
  app.chooseMultiInteger(opts)
  app.chooseCoAndColor(opts)
  app.chooseSingleMapEditorSlot(opts)
  app.chooseSingleSkinId(opts)
  app.chooseSingleCoId(opts)
  app.chooseMultiUnitType(opts)
  app.chooseSingleNormalMapId(opts)
  app.chooseSingleSpmSaveSlot(opts)
  app.showMap(opts)
  app.showCoInfo(opts)
  app.showUserInfo(77)
  app.openRlwPostBattleConfirm()
  app.openRlwTalentReward()
  app.openRlwRunSummary({ isLeaderboardEligible: false })

  assert.deepEqual(calls.map(entry => entry.slice(0, 2)), [
    ['toast', 'hi'],
    ['toastLang', 42],
    ['open', 'CommonAlertPanel'],
    ['open', 'CommonConfirmPanel'],
    ['open', 'CommonErrorPanel'],
    ['open', 'CommonBlockPanel'],
    ['close', 'CommonBlockPanel'],
    ['open', 'CommonHelpPanel'],
    ['open', 'CommonInputPanel'],
    ['open', 'CommonInputIntegerPanel'],
    ['open', 'CommonInputNullableIntegerPanel'],
    ['open', 'CommonInputShortLangTextPanel'],
    ['open', 'CommonInputLanguageTextPanel'],
    ['open', 'CommonInputDurationPanel'],
    ['open', 'CommonChooseSingleNumberPanel'],
    ['open', 'CommonChooseMultiNumberPanel'],
    ['open', 'CommonChooseMultiIntegerPanel'],
    ['open', 'CommonChooseCoAndColorPanel'],
    ['open', 'CommonChooseSingleMapEditorSlotPanel'],
    ['open', 'CommonChooseSingleSkinIdPanel'],
    ['open', 'CommonChooseSingleCoIdPanel'],
    ['open', 'CommonChooseMultiUnitTypePanel'],
    ['open', 'CommonChooseSingleNormalMapIdPanel'],
    ['open', 'CommonChooseSingleSpmSaveSlotPanel'],
    ['open', 'CommonShowMapPanel'],
    ['open', 'CommonCoInfoPanel'],
    ['open', 'UserPanel'],
    ['open', 'RlwPostBattleConfirmPanel'],
    ['open', 'RlwTalentRewardPanel'],
    ['open', 'RlwRunSummaryPanel'],
  ])
  assert.equal(calls[4][2].content, 'boom')
  assert.equal(typeof calls[4][2].callback, 'function')
  assert.deepEqual(normalize(calls[26][2]), { userId: 77 })
  assert.equal(calls[27][2], undefined)
  assert.equal(calls[28][2], undefined)
  assert.equal(calls[29][2].isLeaderboardEligible, false)

  const verifyAsync = async (invoke, expectedPanel, cbKey) => {
    const before = calls.length
    let resolved = false
    const promise = invoke().then(() => { resolved = true })
    assert.equal(calls.length, before + 1)
    assert.equal(calls[before][0], 'open')
    assert.equal(calls[before][1], expectedPanel)
    assert.equal(resolved, false)
    calls[before][2][cbKey]()
    await promise
    assert.equal(resolved, true)
  }

  await Promise.all([
    verifyAsync(() => war.showBeginTurn({ gameConfig: {}, playerIndex: 1, teamIndex: 1, nickname: 'P1', coId: 0, unitAndTileSkinId: 1 }), 'BwBeginTurnPanel', 'callbackOnFinish'),
    verifyAsync(() => war.showCaptureProgress({ maxValue: 20, currentValue: 5, newValue: 15 }), 'BwCaptureProgressPanel', 'callbackOnFinish'),
    verifyAsync(() => war.showBigDialogue({ war: {}, actionData: {} }), 'BwBigDialoguePanel', 'callbackOnClose'),
    verifyAsync(() => war.showSmallDialogue({ war: {}, actionData: {} }), 'BwSmallDialoguePanel', 'callbackOnClose'),
  ])
})

test('LegacyUiBridgeAdapter.install() back-syncs active BlockStore entry and uninstallForTest() resets both bridges', async () => {
  const calls = []
  const panelDict = new Proxy({}, { get: (_t, key) => String(key) })

  const internal = {
    UiBridges_LegacyFloatText: {
      show: text => calls.push(['toast', text]),
      showLang: textType => calls.push(['toastLang', textType]),
    },
    GamePanels_Dict: {
      getDict: () => panelDict,
    },
    GamePanels_Manager: {
      openPanel: (panel, data) => calls.push(['open', panel, data]),
      closePanel: panel => calls.push(['close', panel]),
      checkIsPanelOpen: () => false,
    },
  }

  for (const [name, filename] of [
    ['AuxiliaryTypes_ExternalStore', 'auxiliaryTypes/ExternalStore'],
    ['UiBridges_CanvasSurfaceBridge', 'uiBridges/CanvasSurfaceBridge'],
    ['AppSessions_BlockStore', 'appSessions/BlockStore'],
    ['UiBridges_AppUiBridge', 'uiBridges/AppUiBridge'],
    ['UiBridges_WarUiBridge', 'uiBridges/WarUiBridge'],
    ['UiBridges_LegacyUiBridgeAdapter', 'uiBridges/LegacyUiBridgeAdapter'],
  ]) {
    internal[name] = loadTranspiledModule(filename, internal)
  }

  const release = internal.UiBridges_AppUiBridge.acquireBlock({ title: 'Pre', content: 'Active' })
  assert.deepEqual(calls, [])

  internal.UiBridges_LegacyUiBridgeAdapter.install()
  assert.equal(calls.length, 1)
  assert.equal(calls[0][0], 'open')
  assert.equal(calls[0][1], 'CommonBlockPanel')
  assert.equal(calls[0][2].title, 'Pre')
  assert.equal(calls[0][2].content, 'Active')

  internal.UiBridges_LegacyUiBridgeAdapter.uninstallForTest()
  calls.length = 0
  internal.UiBridges_AppUiBridge.showToast('ignored')
  await internal.UiBridges_WarUiBridge.showBeginTurn({
    gameConfig: {},
    playerIndex: 1,
    teamIndex: 1,
    nickname: 'P1',
    coId: 0,
    unitAndTileSkinId: 1,
  })
  release()
  assert.deepEqual(calls, [])
  internal.AppSessions_BlockStore.resetForTest()
})

test('AppUiBridge setBaseHandler and clearBaseHandler preserve patch stack and fall back unpatched keys', async () => {
  const load = await loadInternalModules()
  const internal = await load(new URL('../src/internal.ts', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
  const bridge = internal.UiBridges_AppUiBridge
  const log = []

  try {
    bridge.resetHandler()

    const revoke = bridge.patchHandler({
      showToast: text => log.push(['patchToast', text]),
      isChatPanelOpen: () => true,
    })

    bridge.setBaseHandler({
      showToast: text => log.push(['base1Toast', text]),
      showError: content => log.push(['base1Error', content]),
      isChatPanelOpen: () => false,
    })
    bridge.showToast('t1')
    bridge.showError('e1')
    assert.equal(bridge.isChatPanelOpen(), true)

    bridge.setBaseHandler({
      showHelp: opts => log.push(['base2Help', opts.getContent()]),
    })
    bridge.showToast('t2')
    bridge.showError('e2') // reverts to headless default
    bridge.showHelp({ getContent: () => 'h2' })
    assert.equal(bridge.isChatPanelOpen(), true)

    bridge.clearBaseHandler()
    bridge.showToast('t3')
    bridge.showHelp({ getContent: () => 'h3' }) // reverts to headless default
    assert.equal(bridge.isChatPanelOpen(), true)

    revoke()
    bridge.showToast('t4')
    assert.equal(bridge.isChatPanelOpen(), false)

    assert.deepEqual(log, [
      ['patchToast', 't1'],
      ['base1Error', 'e1'],
      ['patchToast', 't2'],
      ['base2Help', 'h2'],
      ['patchToast', 't3'],
    ])
  } finally {
    bridge.resetHandler()
  }
})

test('AppUiBridge setBaseHandler and clearBaseHandler respect BlockStore back-sync boundaries', async () => {
  const load = await loadInternalModules()
  const internal = await load(new URL('../src/internal.ts', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
  const bridge = internal.UiBridges_AppUiBridge
  const blockStore = internal.AppSessions_BlockStore
  const events = []

  const legacyBlockHandler = {
    openBlock: opts => events.push(['legacyOpen', opts.title, opts.content]),
    closeBlock: () => events.push(['legacyClose']),
  }

  try {
    // Scenario A: React patches openBlock/closeBlock; installing/clearing base does not trigger legacy or redundant React open.
    blockStore.resetForTest()
    bridge.resetHandler()
    const revokeA = bridge.patchHandler({
      openBlock: opts => events.push(['reactOpen', opts.title, opts.content]),
      closeBlock: () => events.push(['reactClose']),
    })
    const releaseA = bridge.acquireBlock({ title: 'TitleA', content: 'BodyA' })
    assert.deepEqual(events, [['reactOpen', 'TitleA', 'BodyA']])

    bridge.setBaseHandler(legacyBlockHandler)
    assert.deepEqual(events, [['reactOpen', 'TitleA', 'BodyA']])

    bridge.clearBaseHandler()
    assert.deepEqual(events, [['reactOpen', 'TitleA', 'BodyA']])

    releaseA()
    assert.deepEqual(events, [
      ['reactOpen', 'TitleA', 'BodyA'],
      ['reactClose'],
    ])
    revokeA()

    // Scenario B: Revoking React patch while block is active seamlessly hands off to installed base.
    events.length = 0
    blockStore.resetForTest()
    bridge.resetHandler()
    const releaseB = bridge.acquireBlock({ title: 'TitleB', content: 'BodyB' })
    const revokeB = bridge.patchHandler({
      openBlock: opts => events.push(['reactOpen', opts.title, opts.content]),
      closeBlock: () => events.push(['reactClose']),
    })
    assert.deepEqual(events, [['reactOpen', 'TitleB', 'BodyB']])

    bridge.setBaseHandler(legacyBlockHandler)
    assert.deepEqual(events, [['reactOpen', 'TitleB', 'BodyB']])

    revokeB()
    assert.deepEqual(events, [
      ['reactOpen', 'TitleB', 'BodyB'],
      ['legacyOpen', 'TitleB', 'BodyB'],
    ])
    releaseB()
    assert.deepEqual(events, [
      ['reactOpen', 'TitleB', 'BodyB'],
      ['legacyOpen', 'TitleB', 'BodyB'],
      ['legacyClose'],
    ])

    // Scenario C: React patches unrelated key; base install back-syncs, clearBaseHandler preserves unrelated patch and resets sync signature.
    events.length = 0
    blockStore.resetForTest()
    bridge.resetHandler()
    const revokeC = bridge.patchHandler({
      showToast: text => events.push(['reactToast', text]),
    })
    const releaseC = bridge.acquireBlock({ title: 'TitleC', content: 'BodyC' })
    assert.deepEqual(events, [])

    bridge.setBaseHandler(legacyBlockHandler)
    assert.deepEqual(events, [['legacyOpen', 'TitleC', 'BodyC']])

    bridge.clearBaseHandler()
    bridge.showToast('still-react')
    assert.deepEqual(events, [
      ['legacyOpen', 'TitleC', 'BodyC'],
      ['reactToast', 'still-react'],
    ])

    bridge.setBaseHandler(legacyBlockHandler)
    assert.deepEqual(events, [
      ['legacyOpen', 'TitleC', 'BodyC'],
      ['reactToast', 'still-react'],
      ['legacyOpen', 'TitleC', 'BodyC'],
    ])
    releaseC()
    assert.deepEqual(events.at(-1), ['legacyClose'])
    revokeC()
  } finally {
    bridge.resetHandler()
    blockStore.resetForTest()
  }
})

test('WarUiBridge patchHandler, setBaseHandler, and clearBaseHandler support stacking, snapshot safety, revoke, and layer isolation', async () => {
  const bridge = loadTranspiledModule('uiBridges/WarUiBridge', {})
  const log = []
  const beginTurnOpts = { gameConfig: {}, playerIndex: 1, teamIndex: 1, nickname: 'P1', coId: 0, unitAndTileSkinId: 1 }
  const captureOpts = { maxValue: 20, currentValue: 0, newValue: 10 }
  const bigDlgOpts = { war: {}, actionData: {} }
  const smallDlgOpts = { war: {}, actionData: {} }

  bridge.setHandler({
    showBeginTurn: async () => { log.push('baseBeginTurn') },
    showCaptureProgress: async () => { log.push('baseCapture') },
  })

  const patchObj1 = {
    showBeginTurn: async () => { log.push('p1BeginTurn') },
    showBigDialogue: async () => { log.push('p1BigDlg') },
  }
  const revoke1 = bridge.patchHandler(patchObj1)
  // Mutating the original patch object after registration must have no effect.
  patchObj1.showBeginTurn = async () => { log.push('mutatedBeginTurn') }

  const revoke2 = bridge.patchHandler({
    showBeginTurn: async () => { log.push('p2BeginTurn') },
  })

  await bridge.showBeginTurn(beginTurnOpts)
  await bridge.showCaptureProgress(captureOpts)
  await bridge.showBigDialogue(bigDlgOpts)

  // Out-of-order and idempotent revoke of lower patch keeps upper patch active.
  revoke1()
  revoke1()
  await bridge.showBeginTurn(beginTurnOpts)
  await bridge.showBigDialogue(bigDlgOpts) // falls back to headless resolved Promise

  // setBaseHandler preserves upper patch while replacing base layer.
  bridge.setBaseHandler({
    showBeginTurn: async () => { log.push('base2BeginTurn') },
    showCaptureProgress: async () => { log.push('base2Capture') },
    showSmallDialogue: async () => { log.push('base2SmallDlg') },
  })
  await bridge.showBeginTurn(beginTurnOpts)
  await bridge.showCaptureProgress(captureOpts)
  await bridge.showSmallDialogue(smallDlgOpts)

  // clearBaseHandler preserves upper patch and clears unpatched base keys back to headless defaults.
  bridge.clearBaseHandler()
  await bridge.showBeginTurn(beginTurnOpts)
  await bridge.showCaptureProgress(captureOpts)
  await bridge.showSmallDialogue(smallDlgOpts)

  // Revoking upper patch falls back to headless default.
  revoke2()
  await bridge.showBeginTurn(beginTurnOpts)

  // Stacking again: revoking top falls back to lower patch; setHandler and resetHandler clear entire patch stack.
  const rA = bridge.patchHandler({ showBeginTurn: async () => { log.push('A') } })
  const rB = bridge.patchHandler({ showBeginTurn: async () => { log.push('B') } })
  rB()
  await bridge.showBeginTurn(beginTurnOpts)

  bridge.setHandler({ showBeginTurn: async () => { log.push('newFullBase') } })
  await bridge.showBeginTurn(beginTurnOpts)
  rA()
  await bridge.showBeginTurn(beginTurnOpts)

  bridge.patchHandler({ showBeginTurn: async () => { log.push('beforeReset') } })
  bridge.resetHandler()
  await bridge.showBeginTurn(beginTurnOpts)

  assert.deepEqual(log, [
    'p2BeginTurn',
    'baseCapture',
    'p1BigDlg',
    'p2BeginTurn',
    'p2BeginTurn',
    'base2Capture',
    'base2SmallDlg',
    'p2BeginTurn',
    'A',
    'newFullBase',
    'newFullBase',
  ])
})

test('LegacyUiBridgeAdapter.install() and uninstallForTest() preserve prior React patches across both bridges', async () => {
  const legacyCalls = []
  const reactCalls = []
  const panelDict = new Proxy({}, { get: (_t, key) => String(key) })

  const internal = {
    UiBridges_LegacyFloatText: {
      show: text => legacyCalls.push(['toast', text]),
      showLang: textType => legacyCalls.push(['toastLang', textType]),
    },
    GamePanels_Dict: {
      getDict: () => panelDict,
    },
    GamePanels_Manager: {
      openPanel: (panel, data) => legacyCalls.push(['open', panel, data]),
      closePanel: panel => legacyCalls.push(['close', panel]),
      checkIsPanelOpen: () => false,
    },
  }

  for (const [name, filename] of [
    ['AuxiliaryTypes_ExternalStore', 'auxiliaryTypes/ExternalStore'],
    ['UiBridges_CanvasSurfaceBridge', 'uiBridges/CanvasSurfaceBridge'],
    ['AppSessions_BlockStore', 'appSessions/BlockStore'],
    ['UiBridges_AppUiBridge', 'uiBridges/AppUiBridge'],
    ['UiBridges_WarUiBridge', 'uiBridges/WarUiBridge'],
    ['UiBridges_LegacyUiBridgeAdapter', 'uiBridges/LegacyUiBridgeAdapter'],
  ]) {
    internal[name] = loadTranspiledModule(filename, internal)
  }

  const app = internal.UiBridges_AppUiBridge
  const war = internal.UiBridges_WarUiBridge
  const blockStore = internal.AppSessions_BlockStore
  const releaseBlock = app.acquireBlock({ title: 'Pre', content: 'Active' })

  const revokeApp = app.patchHandler({
    showToast: text => reactCalls.push(['reactToast', text]),
    openBlock: opts => reactCalls.push(['reactOpenBlock', opts.title, opts.content]),
    closeBlock: () => reactCalls.push(['reactCloseBlock']),
  })
  const revokeWar = war.patchHandler({
    showBeginTurn: async opts => { reactCalls.push(['reactBeginTurn', opts.nickname]) },
  })
  assert.deepEqual(reactCalls, [['reactOpenBlock', 'Pre', 'Active']])
  assert.deepEqual(legacyCalls, [])

  internal.UiBridges_LegacyUiBridgeAdapter.install()
  // Installing Legacy base must not re-dispatch React openBlock or open CommonBlockPanel.
  assert.deepEqual(reactCalls, [['reactOpenBlock', 'Pre', 'Active']])
  assert.deepEqual(legacyCalls, [])

  app.showToast('hello')
  app.showError('legacy-err')
  await war.showBeginTurn({ gameConfig: {}, playerIndex: 1, teamIndex: 1, nickname: 'P1', coId: 0, unitAndTileSkinId: 1 })
  const capturePromise = war.showCaptureProgress({ maxValue: 20, currentValue: 5, newValue: 15 })
  assert.equal(legacyCalls.length, 2)
  assert.equal(legacyCalls[0][1], 'CommonErrorPanel')
  assert.equal(legacyCalls[0][2].content, 'legacy-err')
  assert.equal(legacyCalls[1][1], 'BwCaptureProgressPanel')
  legacyCalls[1][2].callbackOnFinish()
  await capturePromise

  assert.deepEqual(reactCalls, [
    ['reactOpenBlock', 'Pre', 'Active'],
    ['reactToast', 'hello'],
    ['reactBeginTurn', 'P1'],
  ])

  internal.UiBridges_LegacyUiBridgeAdapter.uninstallForTest()
  legacyCalls.length = 0
  app.showToast('after-uninstall')
  app.showError('ignored')
  await war.showBeginTurn({ gameConfig: {}, playerIndex: 1, teamIndex: 1, nickname: 'P2', coId: 0, unitAndTileSkinId: 1 })
  await war.showCaptureProgress({ maxValue: 20, currentValue: 5, newValue: 15 })
  releaseBlock()

  assert.deepEqual(legacyCalls, [])
  assert.deepEqual(reactCalls, [
    ['reactOpenBlock', 'Pre', 'Active'],
    ['reactToast', 'hello'],
    ['reactBeginTurn', 'P1'],
    ['reactToast', 'after-uninstall'],
    ['reactBeginTurn', 'P2'],
    ['reactCloseBlock'],
  ])

  revokeApp()
  revokeWar()
  blockStore.resetForTest()
})

test('AppUiBridge integrates with BlockStore via LEGACY_DEFAULT_BLOCK_KEY, lazy dedup sync, late back-sync, and withBlock', async () => {
  const load = await loadInternalModules()
  const internal = await load(new URL('../src/internal.ts', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
  const bridge = internal.UiBridges_AppUiBridge
  const blockStore = internal.AppSessions_BlockStore

  const events = []
  const installRecorder = () => {
    bridge.setHandler({
      openBlock: opts => events.push(['open', opts.title, opts.content]),
      closeBlock: () => events.push(['close']),
    })
  }

  try {
    blockStore.resetForTest()
    bridge.resetHandler()
    installRecorder()

    // openBlock / closeBlock map to LEGACY_DEFAULT_BLOCK_KEY and coexist with unkeyed / other keys.
    bridge.openBlock({ title: 'Legacy', content: 'Default' })
    assert.equal(blockStore.getActiveEntry().key, blockStore.LEGACY_DEFAULT_BLOCK_KEY)
    assert.deepEqual(events, [['open', 'Legacy', 'Default']])

    // Identical title+content refresh on top is deduplicated.
    bridge.openBlock({ title: 'Legacy', content: 'Default' })
    assert.deepEqual(events, [['open', 'Legacy', 'Default']])

    // Stacking another key / unkeyed block updates top without intermediate closeBlock.
    const releaseUnkeyed = bridge.acquireBlock({ title: 'Unkeyed', content: 'Mid' })
    const releaseOtherKey = bridge.acquireBlock({ key: 'rlw', title: 'RLW', content: 'Top' })
    assert.deepEqual(events, [
      ['open', 'Legacy', 'Default'],
      ['open', 'Unkeyed', 'Mid'],
      ['open', 'RLW', 'Top'],
    ])

    // Calling closeBlock() only removes LEGACY_DEFAULT_BLOCK_KEY and does not disturb top entries.
    bridge.closeBlock()
    assert.equal(blockStore.getSnapshot().entries.length, 2)
    assert.equal(blockStore.getActiveEntry().title, 'RLW')
    assert.equal(events.filter(e => e[0] === 'close').length, 0)

    // Releasing top falls back to Unkeyed without intermediate closeBlock; releasing last emits one close.
    assert.equal(bridge.releaseBlockByKey('rlw'), true)
    assert.equal(bridge.releaseBlockByKey('rlw'), false)
    assert.deepEqual(events.at(-1), ['open', 'Unkeyed', 'Mid'])
    releaseOtherKey()
    releaseUnkeyed()
    assert.deepEqual(events.at(-1), ['close'])
    assert.equal(events.filter(e => e[0] === 'close').length, 1)

    // Late-install setHandler and patchHandler back-sync active entry; resetHandler clears sync signature.
    events.length = 0
    bridge.resetHandler()
    const releaseLate = bridge.acquireBlock({ title: 'Late', content: 'Waiting' })
    assert.deepEqual(events, [])

    installRecorder()
    assert.deepEqual(events, [['open', 'Late', 'Waiting']])

    const patchEvents = []
    const revokePatch = bridge.patchHandler({
      openBlock: opts => patchEvents.push(['patchOpen', opts.title, opts.content]),
      closeBlock: () => patchEvents.push(['patchClose']),
    })
    assert.deepEqual(patchEvents, [['patchOpen', 'Late', 'Waiting']])
    revokePatch()

    events.length = 0
    bridge.resetHandler()
    installRecorder()
    assert.deepEqual(events, [['open', 'Late', 'Waiting']])
    releaseLate()
    assert.deepEqual(events, [['open', 'Late', 'Waiting'], ['close']])

    // withBlock drives open/close cleanly on both resolve and reject.
    events.length = 0
    const result = await bridge.withBlock({ title: 'Task', content: 'Ok' }, async () => 'val')
    assert.equal(result, 'val')
    assert.deepEqual(events, [['open', 'Task', 'Ok'], ['close']])

    events.length = 0
    await assert.rejects(
      () => bridge.withBlock({ title: 'Fail', content: 'Err' }, async () => {
        throw new Error('bridge boom')
      }),
      /bridge boom/,
    )
    assert.deepEqual(events, [['open', 'Fail', 'Err'], ['close']])
  } finally {
    bridge.resetHandler()
    blockStore.resetForTest()
  }
})

test('CommonAlertPanel settlement latch handles confirm, forced close, and openViaRunningPanel replacement', async () => {
  const { panel, events } = createPanelHarness('common/view/CommonAlertPanel')
  let ok = 0
  let close = 0

  // Confirm suppresses callbackOnClose and is idempotent.
  panel.setOpenData({ getTitle: () => 'T', getContent: () => 'C', callback: () => ok++, callbackOnClose: () => close++ })
  await panel._doApplyOpenData()
  panel._onTouchedBtnClose()
  panel._onTouchedBtnClose()
  await panel._onClosed()
  assert.equal(ok, 1)
  assert.equal(close, 0)
  assert.equal(events.filter(e => e === 'closePanel').length, 1)

  // Forced close fires callbackOnClose once.
  ok = 0; close = 0
  panel.setOpenData({ getTitle: () => 'T', getContent: () => 'C', callback: () => ok++, callbackOnClose: () => close++ })
  await panel._doApplyOpenData()
  await panel._onClosed()
  assert.equal(ok, 0)
  assert.equal(close, 1)

  // openViaRunningPanel settles previous session's callbackOnClose once.
  let close1 = 0
  let close2 = 0
  panel.setOpenData({ getTitle: () => '1', getContent: () => '1', callbackOnClose: () => close1++ })
  await panel._doApplyOpenData()
  panel.setOpenData({ getTitle: () => '2', getContent: () => '2', callbackOnClose: () => close2++ })
  await panel._doApplyOpenData()
  assert.equal(close1, 1)
  assert.equal(close2, 0)
  await panel._onClosed()
  assert.equal(close1, 1)
  assert.equal(close2, 1)
})

test('CommonConfirmPanel separates callback, callbackOnCancel, and callbackOnClose across buttons, keyboard, close, and replacement', async () => {
  const { panel } = createPanelHarness('common/view/CommonConfirmPanel')

  const makeData = counters => ({
    getContent: () => 'C',
    showButtonClose: true,
    callback: () => counters.confirm++,
    callbackOnCancel: () => counters.cancel++,
    callbackOnClose: () => counters.close++,
  })

  // Confirm button (idempotent)
  let c = { confirm: 0, cancel: 0, close: 0 }
  panel.setOpenData(makeData(c))
  await panel._doApplyOpenData()
  panel._onTouchedBtnConfirm()
  panel._onTouchedBtnCancel()
  await panel._onClosed()
  assert.deepEqual(c, { confirm: 1, cancel: 0, close: 0 })

  // Cancel button
  c = { confirm: 0, cancel: 0, close: 0 }
  panel.setOpenData(makeData(c))
  await panel._doApplyOpenData()
  panel._onTouchedBtnCancel()
  panel._onTouchedBtnConfirm()
  await panel._onClosed()
  assert.deepEqual(c, { confirm: 0, cancel: 1, close: 0 })

  // Keyboard K -> callbackOnCancel
  c = { confirm: 0, cancel: 0, close: 0 }
  panel.setOpenData(makeData(c))
  await panel._doApplyOpenData()
  panel._onKeyboard({ isHandled: false, newKeys: new Set(['K']) })
  await panel._onClosed()
  assert.deepEqual(c, { confirm: 0, cancel: 1, close: 0 })

  // Keyboard Escape (showButtonClose: true) -> callbackOnClose ONLY
  c = { confirm: 0, cancel: 0, close: 0 }
  panel.setOpenData(makeData(c))
  await panel._doApplyOpenData()
  panel._onKeyboard({ isHandled: false, newKeys: new Set(['Escape']) })
  await panel._onClosed()
  assert.deepEqual(c, { confirm: 0, cancel: 0, close: 1 })

  // openViaRunningPanel replacement -> callbackOnClose ONLY
  const c1 = { confirm: 0, cancel: 0, close: 0 }
  const c2 = { confirm: 0, cancel: 0, close: 0 }
  panel.setOpenData(makeData(c1))
  await panel._doApplyOpenData()
  panel.setOpenData(makeData(c2))
  await panel._doApplyOpenData()
  assert.deepEqual(c1, { confirm: 0, cancel: 0, close: 1 })
  assert.deepEqual(c2, { confirm: 0, cancel: 0, close: 0 })
  await panel._onClosed()
  assert.deepEqual(c2, { confirm: 0, cancel: 0, close: 1 })
})

test('CommonChooseSingleCoIdPanel handles confirm, keepOpenOnConfirm, setNull, and replacement', async () => {
  const { panel, events } = createPanelHarness('common/view/CommonChooseSingleCoIdPanel')
  const makeRenderer = coId => ({ getCoId: () => coId, getIsSelected: () => true })

  // Default confirm closes and suppresses callbackOnCancel
  let confirmed = 0, setNull = 0, cancelled = 0
  panel.setOpenData({
    currentCoId: 5,
    availableCoIdArray: [],
    gameConfig: {},
    isBan: false,
    callbackOnConfirm: () => confirmed++,
    callbackOnSetNull: () => setNull++,
    callbackOnCancel: () => cancelled++,
  })
  await panel._doApplyOpenData()
  panel.updateOnTouchedCoRenderer(makeRenderer(5))
  panel.updateOnTouchedCoRenderer(makeRenderer(5))
  await panel._onClosed()
  assert.equal(confirmed, 1)
  assert.equal(setNull, 0)
  assert.equal(cancelled, 0)
  assert.equal(events.filter(e => e === 'closePanel').length, 1)

  // keepOpenOnConfirm: true does not close and still triggers callbackOnCancel on _onClosed
  confirmed = 0; cancelled = 0; events.length = 0
  panel.setOpenData({
    currentCoId: 5,
    availableCoIdArray: [],
    gameConfig: {},
    isBan: false,
    keepOpenOnConfirm: true,
    callbackOnConfirm: () => confirmed++,
    callbackOnCancel: () => cancelled++,
  })
  await panel._doApplyOpenData()
  panel.updateOnTouchedCoRenderer(makeRenderer(5))
  assert.equal(confirmed, 1)
  assert.equal(events.filter(e => e === 'closePanel').length, 0)
  await panel._onClosed()
  assert.equal(cancelled, 1)

  // setNull suppresses callbackOnCancel
  setNull = 0; cancelled = 0
  panel.setOpenData({
    currentCoId: 5,
    availableCoIdArray: [],
    gameConfig: {},
    isBan: false,
    callbackOnConfirm: () => {},
    callbackOnSetNull: () => setNull++,
    callbackOnCancel: () => cancelled++,
  })
  await panel._doApplyOpenData()
  panel._onTouchedBtnSetNull()
  panel._onTouchedBtnSetNull()
  await panel._onClosed()
  assert.equal(setNull, 1)
  assert.equal(cancelled, 0)

  // openViaRunningPanel replacement settles previous callbackOnCancel
  let c1 = 0, c2 = 0
  panel.setOpenData({ currentCoId: 1, availableCoIdArray: [], gameConfig: {}, isBan: false, callbackOnConfirm: () => {}, callbackOnCancel: () => c1++ })
  await panel._doApplyOpenData()
  panel.setOpenData({ currentCoId: 2, availableCoIdArray: [], gameConfig: {}, isBan: false, callbackOnConfirm: () => {}, callbackOnCancel: () => c2++ })
  await panel._doApplyOpenData()
  assert.equal(c1, 1)
  await panel._onClosed()
  assert.equal(c2, 1)
})

test('CommonChooseSingleNormalMapIdPanel handles isAutoClose, replacement, and stale item callback invalidation', async () => {
  const boundDataHistory = []
  const { panel, events } = createPanelHarness('common/view/CommonChooseSingleNormalMapIdPanel')
  panel._listMap.bindData = async arr => { boundDataHistory.push(arr) }

  // Default auto-close
  const picked = []
  let cancel1 = 0
  panel.setOpenData({
    availableNormalMapIdArray: [101],
    getTitleText: () => 'Maps',
    callback: id => picked.push(id),
    callbackOnCancel: () => cancel1++,
  })
  await panel._doApplyOpenData()
  await new Promise(r => setImmediate(r))
  const staleCallback1 = boundDataHistory.at(-1)[0].callback
  staleCallback1(101)
  staleCallback1(101)
  await panel._onClosed()
  assert.deepEqual(picked, [101])
  assert.equal(cancel1, 0)
  assert.equal(events.filter(e => e === 'closePanel').length, 1)

  // isAutoClose: false preserves callbackOnCancel
  const picked2 = []
  let cancel2 = 0
  events.length = 0
  panel.setOpenData({
    availableNormalMapIdArray: [102],
    getTitleText: () => 'Maps',
    isAutoClose: false,
    callback: id => picked2.push(id),
    callbackOnCancel: () => cancel2++,
  })
  await panel._doApplyOpenData()
  await new Promise(r => setImmediate(r))
  boundDataHistory.at(-1)[0].callback(102)
  assert.deepEqual(picked2, [102])
  assert.equal(events.filter(e => e === 'closePanel').length, 0)
  await panel._onClosed()
  assert.equal(cancel2, 1)

  // openViaRunningPanel settles previous cancel and ignores stale callback
  let cA = 0, cB = 0
  const pickedB = []
  panel.setOpenData({
    availableNormalMapIdArray: [201],
    getTitleText: () => 'A',
    callback: () => { throw new Error('stale session A callback must not fire') },
    callbackOnCancel: () => cA++,
  })
  await panel._doApplyOpenData()
  await new Promise(r => setImmediate(r))
  const staleCbA = boundDataHistory.at(-1)[0].callback

  panel.setOpenData({
    availableNormalMapIdArray: [202],
    getTitleText: () => 'B',
    callback: id => pickedB.push(id),
    callbackOnCancel: () => cB++,
  })
  await panel._doApplyOpenData()
  await new Promise(r => setImmediate(r))
  assert.equal(cA, 1)
  staleCbA(201)
  boundDataHistory.at(-1)[0].callback(202)
  await panel._onClosed()
  assert.deepEqual(pickedB, [202])
  assert.equal(cB, 0)
})

test('CommonInputIntegerPanel and CommonInputNullableIntegerPanel keep cancel on validation error and support null confirm', async () => {
  // CommonInputIntegerPanel
  const intH = createPanelHarness('common/view/CommonInputIntegerPanel')
  let intVal = null, intCancel = 0
  intH.panel.setOpenData({
    getTitle: () => 'Int',
    currentValue: 99,
    minValue: 0,
    maxValue: 10,
    callback: v => { intVal = v },
    callbackOnCancel: () => intCancel++,
  })
  await intH.panel._doApplyOpenData()
  intH.panel._onTouchedBtnConfirm() // out of range
  assert.equal(intVal, null)
  assert.equal(intH.floatMessages.length, 1)
  await intH.panel._onClosed()
  assert.equal(intCancel, 1)

  // Replacement settles previous
  let c1 = 0, c2 = 0
  intH.panel.setOpenData({ getTitle: () => '1', currentValue: 1, minValue: 0, maxValue: 10, callback: () => {}, callbackOnCancel: () => c1++ })
  await intH.panel._doApplyOpenData()
  intH.panel.setOpenData({ getTitle: () => '2', currentValue: 2, minValue: 0, maxValue: 10, callback: () => {}, callbackOnCancel: () => c2++ })
  await intH.panel._doApplyOpenData()
  assert.equal(c1, 1)
  await intH.panel._onClosed()
  assert.equal(c2, 1)

  // CommonInputNullableIntegerPanel
  const nullH = createPanelHarness('common/view/CommonInputNullableIntegerPanel')
  const received = []
  let nullCancel = 0
  nullH.panel.setOpenData({
    getTitle: () => 'NInt',
    currentValue: null,
    minValue: 0,
    maxValue: 10,
    callback: v => received.push(v),
    callbackOnCancel: () => nullCancel++,
  })
  await nullH.panel._doApplyOpenData()
  nullH.panel._onTouchedBtnConfirm()
  nullH.panel._onTouchedBtnConfirm()
  await nullH.panel._onClosed()
  assert.deepEqual(received, [null])
  assert.equal(nullCancel, 0)

  nullCancel = 0
  nullH.panel.setOpenData({
    getTitle: () => 'NInt',
    currentValue: 99,
    minValue: 0,
    maxValue: 10,
    callback: v => received.push(v),
    callbackOnCancel: () => nullCancel++,
  })
  await nullH.panel._doApplyOpenData()
  nullH.panel._onTouchedBtnConfirm()
  await nullH.panel._onClosed()
  assert.equal(nullCancel, 1)
})

test('Remaining 11 Common*Panel implementations enforce confirm/cancel/replacement settlement and token guards', async () => {
  // 1. CommonChooseSingleNumberPanel
  {
    const { panel } = createPanelHarness('common/view/CommonChooseSingleNumberPanel')
    let confirmed = 0, cancelled = 0
    panel.setOpenData({ currentNumber: 3, availableNumberArray: [3], getTitleText: () => 't', getNumberMainText: () => 'm', callbackOnConfirm: () => confirmed++, callbackOnCancel: () => cancelled++ })
    await panel._doApplyOpenData()
    panel.updateOnSelectNumber(3)
    panel.updateOnSelectNumber(3)
    await panel._onClosed()
    assert.deepEqual([confirmed, cancelled], [1, 0])

    let c1 = 0, c2 = 0
    panel.setOpenData({ currentNumber: 1, availableNumberArray: [1], getTitleText: () => 't', getNumberMainText: () => 'm', callbackOnConfirm: () => {}, callbackOnCancel: () => c1++ })
    await panel._doApplyOpenData()
    panel.setOpenData({ currentNumber: 2, availableNumberArray: [2], getTitleText: () => 't', getNumberMainText: () => 'm', callbackOnConfirm: () => {}, callbackOnCancel: () => c2++ })
    await panel._doApplyOpenData()
    await panel._onClosed()
    assert.deepEqual([c1, c2], [1, 1])
  }

  // 2. CommonChooseCoAndColorPanel
  {
    const { panel } = createPanelHarness('common/view/CommonChooseCoAndColorPanel')
    let confirmed = 0, cancelled = 0
    panel.setOpenData({ gcData: {}, availableCoIdArray: [1], availableSkinIdArray: [1], currentCoId: 1, currentSkinId: 1, callback: () => confirmed++, callbackOnCancel: () => cancelled++ })
    await panel._doApplyOpenData()
    panel._onTouchedBtnConfirm()
    panel._onTouchedBtnConfirm()
    await panel._onClosed()
    assert.deepEqual([confirmed, cancelled], [1, 0])

    let c1 = 0, c2 = 0
    panel.setOpenData({ gcData: {}, availableCoIdArray: [1], availableSkinIdArray: [1], currentCoId: 1, currentSkinId: 1, callback: () => {}, callbackOnCancel: () => c1++ })
    await panel._doApplyOpenData()
    panel.setOpenData({ gcData: {}, availableCoIdArray: [2], availableSkinIdArray: [2], currentCoId: 2, currentSkinId: 2, callback: () => {}, callbackOnCancel: () => c2++ })
    await panel._doApplyOpenData()
    await panel._onClosed()
    assert.deepEqual([c1, c2], [1, 1])
  }

  // 3. CommonChooseSingleMapEditorSlotPanel (async guard + overwrite confirm + token)
  {
    const resolvers = []
    const flushResolvers = value => {
      while (resolvers.length > 0) {
        resolvers.shift()(value)
      }
    }
    const { panel, events, openedPanels } = createPanelHarness('common/view/CommonChooseSingleMapEditorSlotPanel', {
      MapEditor_Models_MeModel: {
        getMapEditorData: () => new Promise(r => { resolvers.push(r) }),
        getMaxSlotsCount: () => 2,
      },
    })
    let c1 = 0, c2 = 0, picked = 0
    panel.setOpenData({ currentSlotIndex: 0, needConfirmOverwrite: false, needNonEmptySlot: false, getHelpText: null, callback: () => { throw new Error('stale slot') }, callbackOnCancel: () => c1++ })
    await panel._doApplyOpenData()
    const pendingSelect = panel.updateOnSelectedData(0)
    panel.setOpenData({ currentSlotIndex: 1, needConfirmOverwrite: true, needNonEmptySlot: false, getHelpText: null, callback: () => picked++, callbackOnCancel: () => c2++ })
    await panel._doApplyOpenData()
    flushResolvers({ mapRawData: {} })
    await pendingSelect
    assert.equal(c1, 1)
    assert.equal(openedPanels.length, 0)

    const p2 = panel.updateOnSelectedData(1)
    flushResolvers({ mapRawData: {} })
    await p2
    assert.equal(openedPanels.length, 1)
    openedPanels[0].data.callback()
    openedPanels[0].data.callback()
    await panel._onClosed()
    assert.equal(picked, 1)
    assert.equal(c2, 0)
    assert.equal(events.filter(e => e === 'closePanel').length, 1)
  }

  // 4. CommonInputShortLangTextPanel
  {
    const { panel } = createPanelHarness('common/view/CommonInputShortLangTextPanel')
    let confirmed = 0, cancelled = 0
    panel.setOpenData({ currentTextArray: [], maxTextLength: 10, allowEmpty: true, callback: () => confirmed++, callbackOnCancel: () => cancelled++ })
    await panel._doApplyOpenData()
    panel._input1.setInputText('')
    panel._input2.setInputText('')
    panel._onTouchedBtnConfirm()
    panel._onTouchedBtnConfirm()
    await panel._onClosed()
    assert.deepEqual([confirmed, cancelled], [1, 0])

    let c1 = 0, c2 = 0
    panel.setOpenData({ currentTextArray: [], maxTextLength: 10, callback: () => {}, callbackOnCancel: () => c1++ })
    await panel._doApplyOpenData()
    panel.setOpenData({ currentTextArray: [], maxTextLength: 10, callback: () => {}, callbackOnCancel: () => c2++ })
    await panel._doApplyOpenData()
    await panel._onClosed()
    assert.deepEqual([c1, c2], [1, 1])
  }

  // 5. CommonInputLanguageTextPanel
  {
    const { panel } = createPanelHarness('common/view/CommonInputLanguageTextPanel')
    let confirmed = 0, cancelled = 0
    panel.setOpenData({ maxLength: 10, currentTextArray: null, getTitle: () => 't', callback: () => confirmed++, callbackOnCancel: () => cancelled++ })
    await panel._doApplyOpenData()
    panel._input1.setInputText('hello')
    panel._onTouchedBtnConfirm()
    panel._onTouchedBtnConfirm()
    await panel._onClosed()
    assert.deepEqual([confirmed, cancelled], [1, 0])

    let c1 = 0, c2 = 0
    panel.setOpenData({ maxLength: 10, currentTextArray: null, getTitle: () => 't', callback: () => {}, callbackOnCancel: () => c1++ })
    await panel._doApplyOpenData()
    panel.setOpenData({ maxLength: 10, currentTextArray: null, getTitle: () => 't', callback: () => {}, callbackOnCancel: () => c2++ })
    await panel._doApplyOpenData()
    await panel._onClosed()
    assert.deepEqual([c1, c2], [1, 1])
  }

  // 6. CommonInputDurationPanel
  {
    const { panel } = createPanelHarness('common/view/CommonInputDurationPanel')
    let confirmed = 0, cancelled = 0
    panel.setOpenData({ title: 't', currentValue: 10, minValue: 0, maxValue: 60, tips: null, callback: () => confirmed++, callbackOnCancel: () => cancelled++ })
    await panel._doApplyOpenData()
    panel._onTouchedBtnConfirm()
    panel._onTouchedBtnConfirm()
    await panel._onClosed()
    assert.deepEqual([confirmed, cancelled], [1, 0])

    let c1 = 0, c2 = 0
    panel.setOpenData({ title: 't', currentValue: 10, minValue: 0, maxValue: 60, tips: null, callback: () => {}, callbackOnCancel: () => c1++ })
    await panel._doApplyOpenData()
    await assert.rejects(() => {
      panel.setOpenData({ title: 'bad', currentValue: 0, minValue: -1, maxValue: 60, tips: null, callback: () => {}, callbackOnCancel: () => c2++ })
      return panel._doApplyOpenData()
    })
    assert.equal(c1, 1)
    await panel._onClosed()
    assert.equal(c2, 1)
  }

  // 7. CommonChooseMultiNumberPanel
  {
    const { panel } = createPanelHarness('common/view/CommonChooseMultiNumberPanel')
    let confirmed = 0, cancelled = 0
    panel.setOpenData({ currentNumberArray: [1], availableNumberArray: [1, 2], getTitleText: () => 't', getNumberMainText: () => 'm', minChooseCount: 2, callbackOnConfirm: () => confirmed++, callbackOnCancel: () => cancelled++ })
    await panel._doApplyOpenData()
    panel._onTouchedBtnConfirm() // fails minChooseCount validation
    assert.equal(confirmed, 0)
    await panel._onClosed()
    assert.equal(cancelled, 1)

    confirmed = 0; cancelled = 0
    panel.setOpenData({ currentNumberArray: [1, 2], availableNumberArray: [1, 2], getTitleText: () => 't', getNumberMainText: () => 'm', callbackOnConfirm: () => confirmed++, callbackOnCancel: () => cancelled++ })
    await panel._doApplyOpenData()
    panel._onTouchedBtnConfirm()
    panel._onTouchedBtnConfirm()
    await panel._onClosed()
    assert.deepEqual([confirmed, cancelled], [1, 0])
  }

  // 8. CommonChooseMultiIntegerPanel
  {
    const { panel } = createPanelHarness('common/view/CommonChooseMultiIntegerPanel')
    let confirmed = 0, cancelled = 0
    panel.setOpenData({ currentIntegerArray: [], availableIntegerArray: [1], getTitleText: () => 't', callbackOnConfirm: () => confirmed++, callbackOnCancel: () => cancelled++ })
    await panel._doApplyOpenData()
    panel._onTouchedBtnConfirm()
    panel._onTouchedBtnConfirm()
    await panel._onClosed()
    assert.deepEqual([confirmed, cancelled], [1, 0])

    let c1 = 0, c2 = 0
    panel.setOpenData({ currentIntegerArray: [], availableIntegerArray: [1], getTitleText: () => 't', callbackOnConfirm: () => {}, callbackOnCancel: () => c1++ })
    await panel._doApplyOpenData()
    panel.setOpenData({ currentIntegerArray: [], availableIntegerArray: [2], getTitleText: () => 't', callbackOnConfirm: () => {}, callbackOnCancel: () => c2++ })
    await panel._doApplyOpenData()
    await panel._onClosed()
    assert.deepEqual([c1, c2], [1, 1])
  }

  // 9. CommonChooseSingleSkinIdPanel (token guard)
  {
    const { panel, events } = createPanelHarness('common/view/CommonChooseSingleSkinIdPanel')
    let c1 = 0, c2 = 0
    const picked = []
    panel.setOpenData({ currentSkinId: 1, availableSkinIdArray: [1], callback: () => { throw new Error('stale skin callback') }, callbackOnCancel: () => c1++ })
    await panel._doApplyOpenData()
    const staleCb = panel._createDataForList()[0].callback

    panel.setOpenData({ currentSkinId: 2, availableSkinIdArray: [2], callback: id => picked.push(id), callbackOnCancel: () => c2++ })
    await panel._doApplyOpenData()
    assert.equal(c1, 1)
    staleCb(1)
    const activeCb = panel._createDataForList()[0].callback
    activeCb(2)
    activeCb(2)
    await panel._onClosed()
    assert.deepEqual(picked, [2])
    assert.equal(c2, 0)
    assert.equal(events.filter(e => e === 'closePanel').length, 1)
  }

  // 10. CommonChooseMultiUnitTypePanel
  {
    const { panel } = createPanelHarness('common/view/CommonChooseMultiUnitTypePanel')
    let confirmed = 0, cancelled = 0
    panel.setOpenData({ gameConfig: {}, currentUnitTypeArray: [1], availableUnitTypeArray: [1], callbackOnConfirm: () => confirmed++, callbackOnCancel: () => cancelled++ })
    await panel._doApplyOpenData()
    panel._onTouchedBtnConfirm()
    panel._onTouchedBtnConfirm()
    await panel._onClosed()
    assert.deepEqual([confirmed, cancelled], [1, 0])

    let c1 = 0, c2 = 0
    panel.setOpenData({ gameConfig: {}, currentUnitTypeArray: [], availableUnitTypeArray: [1], callbackOnConfirm: () => {}, callbackOnCancel: () => c1++ })
    await panel._doApplyOpenData()
    panel.setOpenData({ gameConfig: {}, currentUnitTypeArray: [], availableUnitTypeArray: [2], callbackOnConfirm: () => {}, callbackOnCancel: () => c2++ })
    await panel._doApplyOpenData()
    await panel._onClosed()
    assert.deepEqual([c1, c2], [1, 1])
  }

  // 11. CommonChooseSingleSpmSaveSlotPanel (token guard)
  {
    const { panel, events } = createPanelHarness('common/view/CommonChooseSingleSpmSaveSlotPanel')
    let c1 = 0, c2 = 0
    const picked = []
    panel.setOpenData({ currentSlotIndex: 0, needComment: false, needConfirmOverwrite: false, callback: () => { throw new Error('stale spm callback') }, callbackOnCancel: () => c1++ })
    await panel._doApplyOpenData()
    const staleCb = panel._createDataForList()[0].callback

    panel.setOpenData({ currentSlotIndex: 1, needComment: false, needConfirmOverwrite: false, callback: (idx, comment) => picked.push([idx, comment]), callbackOnCancel: () => c2++ })
    await panel._doApplyOpenData()
    assert.equal(c1, 1)
    staleCb(0, null)
    const activeCb = panel._createDataForList()[1].callback
    activeCb(1, 'ok')
    activeCb(1, 'ok')
    await panel._onClosed()
    assert.deepEqual(picked, [[1, 'ok']])
    assert.equal(c2, 0)
    assert.equal(events.filter(e => e === 'closePanel').length, 1)
  }
})

test('FloatText facade forwards through AppUiBridge and supports patchHandler interception', () => {
  const internal = {}
  internal.UiBridges_AppUiBridge = loadTranspiledModule('uiBridges/AppUiBridge', internal)
  internal.FloatText = loadTranspiledModule('FloatText', internal)

  const bridge = internal.UiBridges_AppUiBridge
  const floatText = internal.FloatText

  // Headless default: safe no-ops
  bridge.resetHandler()
  assert.doesNotThrow(() => floatText.show('headless'))
  assert.doesNotThrow(() => floatText.showLang(1))

  // Base handler receives forwarded calls
  const log = []
  bridge.setHandler({
    showToast: text => log.push(['baseToast', text]),
    showToastLang: textType => log.push(['baseToastLang', textType]),
  })
  floatText.show('hello')
  floatText.showLang(12)
  assert.deepEqual(log, [
    ['baseToast', 'hello'],
    ['baseToastLang', 12],
  ])

  // patchHandler intercepts and restores cleanly on revoke
  const revoke = bridge.patchHandler({
    showToast: text => log.push(['patchedToast', text]),
    showToastLang: textType => log.push(['patchedToastLang', textType]),
  })
  floatText.show('intercepted')
  floatText.showLang(99)
  revoke()
  revoke() // idempotent
  floatText.show('restored')
  floatText.showLang(7)
  assert.deepEqual(log, [
    ['baseToast', 'hello'],
    ['baseToastLang', 12],
    ['patchedToast', 'intercepted'],
    ['patchedToastLang', 99],
    ['baseToast', 'restored'],
    ['baseToastLang', 7],
  ])
})

test('FloatText -> AppUiBridge -> LegacyUiBridgeAdapter -> LegacyFloatText has zero recursion', () => {
  const legacyCalls = []
  const patchCalls = []
  const panelDict = new Proxy({}, { get: (_t, key) => String(key) })

  const internal = {
    GamePanels_Dict: { getDict: () => panelDict },
    GamePanels_Manager: {
      openPanel: () => {},
      closePanel: () => {},
      checkIsPanelOpen: () => false,
    },
    UiBridges_LegacyFloatText: {
      show: text => legacyCalls.push(['show', text]),
      showLang: textType => legacyCalls.push(['showLang', textType]),
    },
  }
  internal.UiBridges_AppUiBridge = loadTranspiledModule('uiBridges/AppUiBridge', internal)
  internal.UiBridges_WarUiBridge = loadTranspiledModule('uiBridges/WarUiBridge', internal)
  internal.FloatText = loadTranspiledModule('FloatText', internal)
  internal.UiBridges_LegacyUiBridgeAdapter = loadTranspiledModule('uiBridges/LegacyUiBridgeAdapter', internal)

  internal.UiBridges_LegacyUiBridgeAdapter.install()

  internal.FloatText.show('hello')
  internal.FloatText.showLang(42)
  assert.deepEqual(legacyCalls, [
    ['show', 'hello'],
    ['showLang', 42],
  ])

  const revoke = internal.UiBridges_AppUiBridge.patchHandler({
    showToast: text => patchCalls.push(['show', text]),
    showToastLang: textType => patchCalls.push(['showLang', textType]),
  })
  internal.FloatText.show('override')
  internal.FloatText.showLang(7)
  assert.deepEqual(legacyCalls, [
    ['show', 'hello'],
    ['showLang', 42],
  ])
  assert.deepEqual(patchCalls, [
    ['show', 'override'],
    ['showLang', 7],
  ])

  revoke()
  internal.FloatText.show('back-to-legacy')
  assert.deepEqual(legacyCalls, [
    ['show', 'hello'],
    ['showLang', 42],
    ['show', 'back-to-legacy'],
  ])
})

test('LegacyFloatText lazily resolves layer, stacks existing items, handles showLang, and resetForTest clears cached layer', () => {
  const layerRequests = []
  const layers = []
  const tweenLog = []

  function makeLayer(id) {
    const children = []
    return {
      id,
      children,
      getUiChildren: () => children,
      getUiChildAt: i => children[i],
      addUiChild: child => {
        child._parent = {
          removeChild: target => {
            const idx = children.indexOf(target)
            if (idx >= 0) children.splice(idx, 1)
          },
        }
        children.push(child)
      },
    }
  }

  class FakeUiContainer {
    constructor() {
      this._children = []
      this.y = 0
      this._alpha = 1
      this._parent = null
    }
    addUiChild(child) { this._children.push(child) }
    getParent() { return this._parent }
    setAlpha(v) { this._alpha = v }
    setY(v) { this.y = v }
    checkAndInitSizerInfo() {
      return { setSizerOptions: opts => { this._sizerOptions = opts } }
    }
    setIsTouchChildrenEnabled(v) { this._touchChildrenEnabled = v }
    setUnscaledManualWidth(v) { this._manualWidth = v }
    setUnscaledManualHeight(v) { this._manualHeight = v }
    setAnchorOffsetY(v) { this._anchorOffsetY = v }
  }

  class FakeUiLabel {
    setTextColor(v) { this._color = v }
    setStrokeWidth(v) { this._strokeWidth = v }
    setFontSize(v) { this._fontSize = v }
    setText(v) { this._text = v }
    setAutoShrinkWidth(v) { this._autoShrinkWidth = v }
    getScaledWidth() { return 120 }
    getScaledHeight() { return 24 }
  }

  function makeTweenChain(target) {
    const chain = {
      wait: ms => { tweenLog.push(['wait', ms]); return chain },
      set: props => { tweenLog.push(['set', props]); return chain },
      to: (props, ms) => { tweenLog.push(['to', props, ms]); return chain },
      call: fn => { tweenLog.push(['call', target]); chain._onCall = fn; return chain },
    }
    return chain
  }

  const internal = {
    Stages_Constants: { Dimension: { DesignWidth: 960 } },
    Graphics_Constants: { DisplayLayerId: { FloatText: 'FloatTextLayer' } },
    Stages_StageManager: {
      getLayer: layerId => {
        layerRequests.push(layerId)
        const layer = makeLayer(layers.length + 1)
        layers.push(layer)
        return layer
      },
    },
    Lang_Utils: { getText: code => `LANG:${String(code)}` },
    Ui_Components_UiContainer: { UiContainer: FakeUiContainer },
    Ui_Components_UiLabel: { UiLabel: FakeUiLabel },
    Ui_Types_UiHorizontalAlign: { UiHorizontalAlign: { Center: 'center' } },
    Tween_Executor: { Executor: { get: target => makeTweenChain(target) } },
  }

  const legacyFloatText = loadTranspiledModule('uiBridges/LegacyFloatText', internal)

  // Lazy: layer must NOT be fetched at module load time
  assert.deepEqual(layerRequests, [])

  legacyFloatText.show('first')
  assert.deepEqual(layerRequests, ['FloatTextLayer'])
  assert.equal(layers[0].children.length, 1)
  assert.equal(layers[0].children[0].y, 100)
  assert.equal(layers[0].children[0]._children[0]._text, 'first')

  // Second show reuses cached layer and stacks first item
  legacyFloatText.showLang('A0001')
  assert.deepEqual(layerRequests, ['FloatTextLayer'])
  assert.equal(layers[0].children.length, 2)
  assert.equal(layers[0].children[0]._alpha, Math.pow(0.7, 1))
  assert.equal(layers[0].children[0].y, 100 - 24 * 1)
  assert.equal(layers[0].children[1].y, 100)
  assert.equal(layers[0].children[1]._children[0]._text, 'LANG:A0001')

  // Third show stacks both previous items
  legacyFloatText.show('third')
  assert.equal(layers[0].children.length, 3)
  assert.equal(layers[0].children[0]._alpha, Math.pow(0.7, 2))
  assert.equal(layers[0].children[0].y, 100 - 24 * 2)
  assert.equal(layers[0].children[1]._alpha, Math.pow(0.7, 1))
  assert.equal(layers[0].children[1].y, 100 - 24 * 1)
  assert.equal(layers[0].children[2].y, 100)

  // resetForTest clears cached layer so next show fetches a fresh layer
  legacyFloatText.resetForTest()
  legacyFloatText.show('after-reset')
  assert.deepEqual(layerRequests, ['FloatTextLayer', 'FloatTextLayer'])
  assert.equal(layers[0].children.length, 3)
  assert.equal(layers[1].children.length, 1)
  assert.equal(layers[1].children[0]._children[0]._text, 'after-reset')
})

test('src/FloatText.ts contains zero Egret_*/Stages_*/Ui_*/Tween_* and zero UiBridges_LegacyFloatText references', () => {
  const filePath = new URL('../src/FloatText.ts', import.meta.url)
  const source = readFileSync(filePath, 'utf8')
  const sourceFile = ts.createSourceFile('src/FloatText.ts', source, ts.ScriptTarget.ESNext, true)
  const violations = []

  function scan(node) {
    if (ts.isIdentifier(node)) {
      const name = node.text
      if (
        name.startsWith('Egret_')
        || name.startsWith('Stages_')
        || name.startsWith('Ui_')
        || name.startsWith('Tween_')
        || name === 'UiBridges_LegacyFloatText'
      ) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
        violations.push(`src/FloatText.ts:${line + 1} -> ${name}`)
      }
    }
    ts.forEachChild(node, scan)
  }

  scan(sourceFile)
  assert.deepEqual(violations, [], `Unexpected forbidden references in src/FloatText.ts:\n${violations.join('\n')}`)
})

test('AppUiBridge and WarUiBridge getBaseHandlerToken increments on base mutations and stays stable on patchHandler/revoke', async () => {
  const load = await loadInternalModules()
  const internal = await load(new URL('../src/internal.ts', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
  const app = internal.UiBridges_AppUiBridge
  const war = internal.UiBridges_WarUiBridge

  try {
    for (const [name, bridge] of [['AppUiBridge', app], ['WarUiBridge', war]]) {
      let prev = bridge.getBaseHandlerToken()
      assert.equal(typeof prev, 'number', `${name} token should be a number`)

      bridge.setHandler({})
      const afterSetHandler = bridge.getBaseHandlerToken()
      assert.equal(afterSetHandler > prev, true, `${name} setHandler should increment token`)
      prev = afterSetHandler

      bridge.setBaseHandler({})
      const afterSetBase = bridge.getBaseHandlerToken()
      assert.equal(afterSetBase > prev, true, `${name} setBaseHandler should increment token`)
      prev = afterSetBase

      const revoke1 = bridge.patchHandler({})
      assert.equal(bridge.getBaseHandlerToken(), prev, `${name} patchHandler #1 must not change token`)
      const revoke2 = bridge.patchHandler({})
      assert.equal(bridge.getBaseHandlerToken(), prev, `${name} patchHandler #2 must not change token`)

      revoke1()
      assert.equal(bridge.getBaseHandlerToken(), prev, `${name} revoke #1 must not change token`)
      revoke1()
      assert.equal(bridge.getBaseHandlerToken(), prev, `${name} idempotent revoke #1 must not change token`)
      revoke2()
      assert.equal(bridge.getBaseHandlerToken(), prev, `${name} revoke #2 must not change token`)

      bridge.clearBaseHandler()
      const afterClearBase = bridge.getBaseHandlerToken()
      assert.equal(afterClearBase > prev, true, `${name} clearBaseHandler should increment token`)
      prev = afterClearBase

      bridge.resetHandler()
      const afterReset = bridge.getBaseHandlerToken()
      assert.equal(afterReset > prev, true, `${name} resetHandler should increment token`)
    }
  } finally {
    app.resetHandler()
    war.resetHandler()
  }
})

test('AppUiBridge unified Alert+Confirm FIFO queue enforces ordering, single settlement, re-entrancy safety, async callback return values, throw resilience, and handler lifecycle', async () => {
  const bridge = loadTranspiledModule('uiBridges/AppUiBridge', {})
  const shown = []
  const events = []

  bridge.setHandler({
    showAlert: opts => shown.push({ kind: 'alert', opts }),
    showConfirm: opts => shown.push({ kind: 'confirm', opts }),
  })

  // 1. Alert -> Confirm -> Alert -> Confirm share one FIFO queue (never overwrite each other).
  bridge.showAlert({
    getTitle: () => 'A1',
    getContent: () => 'a1',
    callback: () => events.push('A1:ok'),
    callbackOnClose: () => events.push('A1:close'),
  })
  bridge.showConfirm({
    getContent: () => 'c1',
    callback: () => events.push('C1:ok'),
    callbackOnCancel: () => events.push('C1:cancel'),
    callbackOnClose: () => events.push('C1:close'),
  })
  bridge.showAlert({
    getTitle: () => 'A2',
    getContent: () => 'a2',
    callback: () => events.push('A2:ok'),
  })
  bridge.showConfirm({
    getContent: () => 'c2',
    callback: () => events.push('C2:ok'),
  })

  assert.equal(shown.length, 1)
  assert.equal(shown[0].kind, 'alert')
  assert.deepEqual(normalize(bridge.getDialogQueueSnapshot()), {
    activeModalKind: 'alert',
    pendingModalCount: 3,
    hasActiveError: false,
    pendingErrorCount: 0,
  })

  // Duplicate settlement calls are ignored; closing A1 pumps C1.
  shown[0].opts.callback()
  shown[0].opts.callbackOnClose()
  assert.equal(shown.length, 2)
  assert.equal(shown[1].kind, 'confirm')
  assert.deepEqual(events, ['A1:ok'])

  // Nested synchronous re-entrant showAlert/showConfirm inside callback queues in FIFO order without recursion.
  let nestedCalled = false
  shown[1].opts.callback()
  assert.equal(shown.length, 3)
  assert.equal(shown[2].kind, 'alert')
  assert.equal(shown[2].opts.getTitle(), 'A2')
  shown[2].opts.callbackOnClose()
  assert.equal(shown.length, 4)
  assert.equal(shown[3].kind, 'confirm')
  shown[3].opts.callback()
  assert.deepEqual(normalize(bridge.getDialogQueueSnapshot()), {
    activeModalKind: null,
    pendingModalCount: 0,
    hasActiveError: false,
    pendingErrorCount: 0,
  })

  // Async callback return value is preserved so `await opts.callback()` waits for returned promise.
  let asyncFinished = false
  bridge.showConfirm({
    getContent: () => 'async-cb',
    callback: async () => {
      await Promise.resolve()
      bridge.showAlert({
        getTitle: () => 'nested-alert',
        getContent: () => 'nested',
        callback: () => { nestedCalled = true },
      })
      asyncFinished = true
      return 'done'
    },
  })
  const returned = await shown[4].opts.callback()
  assert.equal(returned, 'done')
  assert.equal(asyncFinished, true)
  assert.equal(shown.length, 6)
  assert.equal(shown[5].kind, 'alert')
  shown[5].opts.callback()
  assert.equal(nestedCalled, true)

  // Synchronous re-entrancy inside callback queues behind already-queued modals and runs after outer finally.
  const order = []
  bridge.showConfirm({
    getContent: () => 'outer',
    callback: () => {
      order.push('outer:start')
      bridge.showAlert({
        getTitle: () => 'reentrant',
        getContent: () => 'r',
        callback: () => order.push('reentrant:ok'),
      })
      order.push('outer:end')
    },
  })
  bridge.showAlert({
    getTitle: () => 'already-queued',
    getContent: () => 'q',
    callback: () => order.push('queued:ok'),
  })
  const outerEntry = shown.at(-1)
  outerEntry.opts.callback()
  assert.deepEqual(order, ['outer:start', 'outer:end'])
  assert.equal(shown.at(-1).opts.getTitle(), 'already-queued')
  shown.at(-1).opts.callback()
  assert.equal(shown.at(-1).opts.getTitle(), 'reentrant')
  shown.at(-1).opts.callback()
  assert.deepEqual(order, ['outer:start', 'outer:end', 'queued:ok', 'reentrant:ok'])

  // Synchronous throw inside modal callback still pumps the next queued dialog.
  bridge.showAlert({
    getTitle: () => 'throw-cb',
    getContent: () => 'boom',
    callback: () => { throw new Error('cb-boom') },
  })
  bridge.showAlert({
    getTitle: () => 'after-throw-cb',
    getContent: () => 'ok',
    callback: () => order.push('after-throw-cb'),
  })
  assert.throws(() => shown.at(-1).opts.callback(), /cb-boom/)
  assert.equal(shown.at(-1).opts.getTitle(), 'after-throw-cb')
  shown.at(-1).opts.callback()
  assert.equal(order.at(-1), 'after-throw-cb')

  // Synchronous throw inside handler does not wedge queue.
  let shouldThrowHandler = true
  bridge.setHandler({
    showAlert: opts => {
      if (shouldThrowHandler) {
        shouldThrowHandler = false
        throw new Error('handler-boom')
      }
      shown.push({ kind: 'alert', opts })
    },
  })
  assert.throws(() => bridge.showAlert({ getTitle: () => 'bad-handler', getContent: () => 'x' }), /handler-boom/)
  assert.equal(bridge.getDialogQueueSnapshot().activeModalKind, null)
  bridge.showAlert({ getTitle: () => 'recovered', getContent: () => 'ok' })
  assert.equal(shown.at(-1).opts.getTitle(), 'recovered')

  // setBaseHandler / clearBaseHandler / patchHandler / revoke preserve active & pending queues;
  // setHandler / resetHandler silently clear them without invoking old callbacks.
  let oldDroppedCalled = 0
  const baseShown = []
  const patchShown = []
  bridge.setHandler({
    showAlert: opts => baseShown.push(opts),
    showConfirm: opts => baseShown.push(opts),
  })
  bridge.showAlert({
    getTitle: () => 'kept-active',
    getContent: () => '1',
    callbackOnClose: () => { ++oldDroppedCalled },
  })
  bridge.showConfirm({
    getContent: () => 'kept-pending',
    callback: () => { ++oldDroppedCalled },
    callbackOnCancel: () => { ++oldDroppedCalled },
  })
  const revokePatch = bridge.patchHandler({
    showConfirm: opts => patchShown.push(opts),
  })
  assert.deepEqual(normalize(bridge.getDialogQueueSnapshot()), {
    activeModalKind: 'alert',
    pendingModalCount: 1,
    hasActiveError: false,
    pendingErrorCount: 0,
  })
  bridge.setBaseHandler({
    showAlert: opts => baseShown.push(opts),
    showConfirm: opts => baseShown.push(opts),
  })
  assert.equal(bridge.getDialogQueueSnapshot().activeModalKind, 'alert')
  assert.equal(bridge.getDialogQueueSnapshot().pendingModalCount, 1)
  revokePatch()
  bridge.clearBaseHandler()
  // Active alert survives clearBaseHandler.
  assert.equal(bridge.getDialogQueueSnapshot().activeModalKind, 'alert')
  // setHandler silently clears active & pending without firing old callbacks.
  bridge.setHandler({ showAlert: () => {} })
  assert.deepEqual(normalize(bridge.getDialogQueueSnapshot()), {
    activeModalKind: null,
    pendingModalCount: 0,
    hasActiveError: false,
    pendingErrorCount: 0,
  })
  assert.equal(oldDroppedCalled, 0)
  bridge.resetHandler()
})

test('AppUiBridge clearPendingDialogs preserves preserveOnLoginReset modals, settles dropped async promises without invoking confirm callback, and handles clearActive', async () => {
  const bridge = loadTranspiledModule('uiBridges/AppUiBridge', {})
  const shown = []
  bridge.setHandler({
    showAlert: opts => shown.push({ kind: 'alert', opts }),
    showConfirm: opts => shown.push({ kind: 'confirm', opts }),
    showError: (content, onClose) => shown.push({ kind: 'error', content, onClose }),
  })

  const events = []
  const confirmActivePromise = bridge.confirmAsync({ getContent: () => 'active-war-confirm' })
  const confirmDroppedPromise = bridge.confirmAsync({ getContent: () => 'queued-war-confirm' })
  const confirmChoiceDroppedPromise = bridge.confirmChoiceAsync({ getContent: () => 'queued-choice' })
  const alertDroppedPromise = bridge.alertAsync({ getTitle: () => 'queued-alert', getContent: () => 'a' })
  let directConfirmOk = 0
  let directConfirmCancel = 0
  bridge.showConfirm({
    getContent: () => 'direct-drop',
    callback: () => { ++directConfirmOk },
    callbackOnCancel: () => { ++directConfirmCancel },
  })
  bridge.showConfirm({
    getContent: () => 'sys-keep',
    preserveOnLoginReset: true,
    callback: () => events.push('sys-keep:ok'),
  })
  bridge.showError('err-keep-on-pending-clear', () => events.push('err-closed'))

  // Default: preserveLoginReset=true, clearActive=false, settleDropped=true.
  bridge.clearPendingDialogs()
  assert.equal(await confirmDroppedPromise, false)
  assert.equal(await confirmChoiceDroppedPromise, 'dismiss')
  assert.equal(await alertDroppedPromise, undefined)
  assert.equal(directConfirmOk, 0)
  assert.equal(directConfirmCancel, 1)
  assert.deepEqual(normalize(bridge.getDialogQueueSnapshot()), {
    activeModalKind: 'confirm',
    pendingModalCount: 1,
    hasActiveError: true,
    pendingErrorCount: 0,
  })

  // Closing active modal pumps preserved sys-keep confirm.
  shown[0].opts.callbackOnCancel()
  assert.equal(await confirmActivePromise, false)
  assert.equal(shown.length, 3) // active-war-confirm, err-keep-on-pending-clear, sys-keep
  assert.equal(shown[2].opts.getContent(), 'sys-keep')
  shown[2].opts.callback()
  assert.deepEqual(events, ['sys-keep:ok'])

  // clearActive=true with preserveLoginReset=true drops active non-preserved modal & errors and immediately pumps preserved queued modal.
  const activeDropped = bridge.confirmAsync({ getContent: () => 'non-preserved-active' })
  bridge.showConfirm({
    getContent: () => 'preserved-behind-active',
    preserveOnLoginReset: true,
    callback: () => events.push('preserved-pumped'),
  })
  bridge.clearPendingDialogs({ clearActive: true, preserveLoginReset: true, settleDropped: true })
  assert.equal(await activeDropped, false)
  assert.deepEqual(events, ['sys-keep:ok', 'err-closed'])
  assert.equal(shown.at(-1).opts.getContent(), 'preserved-behind-active')
  shown.at(-1).opts.callback()
  assert.deepEqual(events, ['sys-keep:ok', 'err-closed', 'preserved-pumped'])

  // clearActive=true, preserveLoginReset=false, settleDropped=false clears silently.
  let silentSkipped = 0
  bridge.showConfirm({
    getContent: () => 'silent-active',
    preserveOnLoginReset: true,
    callbackOnClose: () => { ++silentSkipped },
  })
  bridge.showError('silent-err', () => { ++silentSkipped })
  bridge.clearPendingDialogs({ clearActive: true, preserveLoginReset: false, settleDropped: false })
  assert.equal(silentSkipped, 0)
  assert.deepEqual(normalize(bridge.getDialogQueueSnapshot()), {
    activeModalKind: null,
    pendingModalCount: 0,
    hasActiveError: false,
    pendingErrorCount: 0,
  })
})

test('AppUiBridge Error FIFO queue deduplicates, merges extraOnCloseCallbacks with throw isolation, caps pending at 5, and stays independent from Alert/Confirm', () => {
  const bridge = loadTranspiledModule('uiBridges/AppUiBridge', {})
  const shownErrors = []
  const shownModals = []
  const closed = []

  bridge.setHandler({
    showAlert: opts => shownModals.push(opts),
    showError: (content, onClose) => shownErrors.push({ content, onClose }),
  })

  // Active Alert must NOT block Error queue.
  bridge.showAlert({ getTitle: () => 'A', getContent: () => 'modal' })
  bridge.showError('E0', () => closed.push('E0:primary'))
  assert.equal(shownModals.length, 1)
  assert.equal(shownErrors.length, 1)

  // Duplicate active error merges callback (including throwing callback isolation).
  bridge.showError('E0', () => {
    closed.push('E0:extra-throw')
    throw new Error('extra-boom')
  })
  bridge.showError('E0', () => closed.push('E0:extra2'))
  assert.equal(shownErrors.length, 1)

  // Queue 5 distinct pending errors (E1..E5). Duplicate pending E2 merges callback.
  for (let i = 1; i <= 5; ++i) {
    bridge.showError(`E${i}`, () => closed.push(`E${i}:primary`))
  }
  bridge.showError('E2', () => closed.push('E2:extra'))
  assert.deepEqual(normalize(bridge.getDialogQueueSnapshot()), {
    activeModalKind: 'alert',
    pendingModalCount: 0,
    hasActiveError: true,
    pendingErrorCount: 5,
  })

  // 7th distinct error (E6) exceeds pending cap 5: dropped, root causes kept, onClose invoked safely.
  bridge.showError('E6', () => closed.push('E6:dropped'))
  assert.equal(bridge.getDialogQueueSnapshot().pendingErrorCount, 5)
  assert.deepEqual(closed, ['E6:dropped'])

  // Closing E0 runs primary + merged callbacks despite throw, then pumps E1..E5 in strict FIFO order.
  shownErrors[0].onClose()
  assert.deepEqual(closed, ['E6:dropped', 'E0:primary', 'E0:extra-throw', 'E0:extra2'])
  assert.equal(shownErrors.length, 2)
  assert.equal(shownErrors[1].content, 'E1')

  shownErrors[1].onClose()
  assert.equal(shownErrors[2].content, 'E2')
  shownErrors[2].onClose()
  assert.ok(closed.includes('E2:primary'))
  assert.ok(closed.includes('E2:extra'))

  // Drain E3..E5.
  shownErrors[3].onClose()
  shownErrors[4].onClose()
  shownErrors[5].onClose()
  assert.deepEqual(shownErrors.map(e => e.content), ['E0', 'E1', 'E2', 'E3', 'E4', 'E5'])
  assert.equal(bridge.getDialogQueueSnapshot().hasActiveError, false)
  assert.equal(bridge.getDialogQueueSnapshot().pendingErrorCount, 0)
  // Alert remained untouched while Error queue drained.
  assert.equal(bridge.getDialogQueueSnapshot().activeModalKind, 'alert')

  // Sync throw inside showError handler clears active slot so next error can still display.
  let shouldThrow = true
  bridge.setHandler({
    showError: (content, onClose) => {
      if (shouldThrow) {
        shouldThrow = false
        throw new Error('err-handler-boom')
      }
      shownErrors.push({ content, onClose })
    },
  })
  assert.throws(() => bridge.showError('E-throw'), /err-handler-boom/)
  assert.equal(bridge.getDialogQueueSnapshot().hasActiveError, false)
  bridge.showError('E-after-throw')
  assert.equal(shownErrors.at(-1).content, 'E-after-throw')
})

test('CommonErrorPanel settlement latch handles close button, mask/Escape _onClosed, and openViaRunningPanel replacement', async () => {
  const { panel, events } = createPanelHarness('common/view/CommonErrorPanel')

  // 1. Close button settles once and suppresses duplicate _onClosed call.
  let cbCount = 0
  panel.setOpenData({ content: 'err-1', callback: () => { ++cbCount } })
  await panel._doApplyOpenData()
  panel._onTouchedBtnClose()
  panel._onTouchedBtnClose()
  await panel._onClosed()
  assert.equal(cbCount, 1)
  assert.equal(events.filter(e => e === 'closePanel').length, 1)

  // 2. Mask touch / Escape / programmatic close fires callback once in _onClosed.
  cbCount = 0
  panel.setOpenData({ content: 'err-2', callback: () => { ++cbCount } })
  await panel._doApplyOpenData()
  await panel._onClosed()
  await panel._onClosed()
  assert.equal(cbCount, 1)

  // 3. openViaRunningPanel replacement settles previous callback once before new openData.
  let cb1 = 0
  let cb2 = 0
  panel.setOpenData({ content: 'err-a', callback: () => { ++cb1 } })
  await panel._doApplyOpenData()
  panel.setOpenData({ content: 'err-b', callback: () => { ++cb2 } })
  await panel._doApplyOpenData()
  assert.equal(cb1, 1)
  assert.equal(cb2, 0)
  await panel._onClosed()
  assert.equal(cb1, 1)
  assert.equal(cb2, 1)
})

test('LegacyUiBridgeAdapter.showError forwards onClose callback to CommonErrorPanel and advances queued errors', () => {
  const openedErrors = []
  const panelDict = new Proxy({}, { get: (_t, key) => String(key) })

  const internal = {
    UiBridges_LegacyFloatText: { show: () => {}, showLang: () => {} },
    GamePanels_Dict: { getDict: () => panelDict },
    GamePanels_Manager: {
      openPanel: (panel, data) => {
        if (panel === 'CommonErrorPanel') {
          openedErrors.push(data)
        }
      },
      closePanel: () => {},
      checkIsPanelOpen: () => false,
    },
  }
  internal.UiBridges_AppUiBridge = loadTranspiledModule('uiBridges/AppUiBridge', internal)
  internal.UiBridges_WarUiBridge = loadTranspiledModule('uiBridges/WarUiBridge', internal)
  internal.UiBridges_LegacyUiBridgeAdapter = loadTranspiledModule('uiBridges/LegacyUiBridgeAdapter', internal)
  internal.UiBridges_LegacyUiBridgeAdapter.install()

  const closed = []
  internal.UiBridges_AppUiBridge.showError('first-err', () => closed.push('first'))
  internal.UiBridges_AppUiBridge.showError('second-err', () => closed.push('second'))
  assert.equal(openedErrors.length, 1)
  assert.equal(openedErrors[0].content, 'first-err')
  openedErrors[0].callback()
  assert.deepEqual(closed, ['first'])
  assert.equal(openedErrors.length, 2)
  assert.equal(openedErrors[1].content, 'second-err')
  openedErrors[1].callback()
  assert.deepEqual(closed, ['first', 'second'])
})

test('AppUiBridge headless dialog calls never enqueue, and clearBaseHandler drains pending modals and errors safely', async () => {
  const bridge = loadTranspiledModule('uiBridges/AppUiBridge', {})

  // 1. Headless mode: no queueing, async helpers resolve immediately to defaults.
  bridge.resetHandler()
  bridge.showAlert({ getTitle: () => 'A', getContent: () => 'a' })
  bridge.showConfirm({ getContent: () => 'c', callback: () => { throw new Error('must not run') } })
  bridge.showError('err', () => { throw new Error('must not run') })
  assert.deepEqual(normalize(bridge.getDialogQueueSnapshot()), {
    activeModalKind: null,
    pendingModalCount: 0,
    hasActiveError: false,
    pendingErrorCount: 0,
  })
  assert.equal(await bridge.alertAsync({ getTitle: () => 'A', getContent: () => 'a' }), undefined)
  assert.equal(await bridge.confirmAsync({ getContent: () => 'c' }), false)
  assert.equal(await bridge.confirmChoiceAsync({ getContent: () => 'c' }), 'dismiss')

  // 2. Removing base handler while items are queued drains pending items using drop/onClose callbacks on close.
  const shownModals = []
  const shownErrors = []
  const events = []
  bridge.setBaseHandler({
    showAlert: opts => shownModals.push({ kind: 'alert', opts }),
    showConfirm: opts => shownModals.push({ kind: 'confirm', opts }),
    showError: (content, onClose) => shownErrors.push({ content, onClose }),
  })
  bridge.showAlert({
    getTitle: () => 'A1',
    getContent: () => 'a1',
    callbackOnClose: () => events.push('A1:close'),
  })
  const pendingConfirmPromise = bridge.confirmAsync({ getContent: () => 'queued-c' })
  bridge.showConfirm({
    getContent: () => 'direct-c',
    callback: () => events.push('BAD-OK'),
    callbackOnCancel: () => events.push('direct-c:cancel'),
  })
  bridge.showError('E1', () => events.push('E1:close'))
  bridge.showError('E2', () => events.push('E2:primary'))
  bridge.showError('E2', () => events.push('E2:extra'))

  bridge.clearBaseHandler()
  shownModals[0].opts.callbackOnClose()
  assert.equal(await pendingConfirmPromise, false)
  shownErrors[0].onClose()

  assert.deepEqual(events, ['A1:close', 'direct-c:cancel', 'E1:close', 'E2:primary', 'E2:extra'])
  assert.deepEqual(normalize(bridge.getDialogQueueSnapshot()), {
    activeModalKind: null,
    pendingModalCount: 0,
    hasActiveError: false,
    pendingErrorCount: 0,
  })
})

test('AppUiBridge clearPendingDialogs keeps active preserved modal and error queue enforces re-entrancy, dedup-at-cap, idempotency, and throw isolation', async () => {
  const bridge = loadTranspiledModule('uiBridges/AppUiBridge', {})
  const shownModals = []
  const shownErrors = []
  const events = []

  bridge.setHandler({
    showConfirm: opts => shownModals.push(opts),
    showError: (content, onClose) => shownErrors.push({ content, onClose }),
  })

  // 1. clearActive + preserveLoginReset keeps an active preserved modal and preserved queued modal while clearing non-preserved & errors.
  bridge.showConfirm({
    getContent: () => 'active-sys',
    preserveOnLoginReset: true,
    callback: () => events.push('active-sys:ok'),
  })
  const droppedQueuedPromise = bridge.confirmAsync({ getContent: () => 'queued-war' })
  bridge.showConfirm({
    getContent: () => 'queued-sys',
    preserveOnLoginReset: true,
    callback: () => events.push('queued-sys:ok'),
  })
  bridge.showError('err-active', () => events.push('err-active:close'))
  bridge.showError('err-pending', () => events.push('err-pending:close'))

  bridge.clearPendingDialogs({ clearActive: true, preserveLoginReset: true, settleDropped: true })
  assert.equal(await droppedQueuedPromise, false)
  assert.deepEqual(events, ['err-active:close', 'err-pending:close'])
  assert.deepEqual(normalize(bridge.getDialogQueueSnapshot()), {
    activeModalKind: 'confirm',
    pendingModalCount: 1,
    hasActiveError: false,
    pendingErrorCount: 0,
  })

  shownModals[0].callback()
  assert.equal(shownModals.length, 2)
  assert.equal(shownModals[1].getContent(), 'queued-sys')
  shownModals[1].callback()
  assert.deepEqual(events, ['err-active:close', 'err-pending:close', 'active-sys:ok', 'queued-sys:ok'])

  // 2. Error synchronous re-entrancy queues behind already-queued error and runs after outer finally; duplicate close is idempotent.
  const errOrder = []
  shownErrors.length = 0
  bridge.showError('outer-err', () => {
    errOrder.push('outer:start')
    bridge.showError('reentrant-err', () => errOrder.push('reentrant:close'))
    errOrder.push('outer:end')
  })
  bridge.showError('already-queued-err', () => errOrder.push('queued:close'))
  shownErrors[0].onClose()
  shownErrors[0].onClose()
  assert.deepEqual(errOrder, ['outer:start', 'outer:end'])
  assert.equal(shownErrors.length, 2)
  assert.equal(shownErrors[1].content, 'already-queued-err')
  shownErrors[1].onClose()
  assert.equal(shownErrors.length, 3)
  assert.equal(shownErrors[2].content, 'reentrant-err')
  shownErrors[2].onClose()
  assert.deepEqual(errOrder, ['outer:start', 'outer:end', 'queued:close', 'reentrant:close'])

  // 3. At full cap (1 active + 5 pending), duplicate active error still merges onClose and throwing 7th distinct onClose is isolated.
  const capEvents = []
  shownErrors.length = 0
  bridge.showError('C0', () => capEvents.push('C0:primary'))
  for (let i = 1; i <= 5; ++i) {
    bridge.showError(`C${i}`, () => capEvents.push(`C${i}:primary`))
  }
  bridge.showError('C0', () => capEvents.push('C0:merged-at-cap'))
  assert.doesNotThrow(() => bridge.showError('C6', () => {
    capEvents.push('C6:dropped-throw')
    throw new Error('dropped-boom')
  }))
  assert.deepEqual(normalize(bridge.getDialogQueueSnapshot()), {
    activeModalKind: null,
    pendingModalCount: 0,
    hasActiveError: true,
    pendingErrorCount: 5,
  })
  assert.deepEqual(capEvents, ['C6:dropped-throw'])

  shownErrors[0].onClose()
  assert.deepEqual(capEvents, ['C6:dropped-throw', 'C0:primary', 'C0:merged-at-cap'])
  for (let i = 1; i <= 5; ++i) {
    shownErrors[i].onClose()
  }
  assert.deepEqual(shownErrors.map(e => e.content), ['C0', 'C1', 'C2', 'C3', 'C4', 'C5'])
})

test('AppUiBridge replayActive* and settleActive*Fallback enforce match guards, missing-handler fallback, handler throws, and callback sync/async error forwarding', async () => {
  const bridge = loadTranspiledModule('uiBridges/AppUiBridge', {})
  const modals = []
  const errors = []
  const cbErrors = []
  const events = []

  bridge.setBaseHandler({
    showAlert: opts => modals.push({ kind: 'alert', opts }),
    showConfirm: opts => modals.push({ kind: 'confirm', opts }),
    showError: (content, onClose) => errors.push({ content, onClose }),
  })

  bridge.showAlert({
    getTitle: () => 'A1',
    getContent: () => 'a1',
    callback: () => events.push('A1:ok'),
    callbackOnClose: () => {
      events.push('A1:close-throw')
      throw new Error('modal-sync-boom')
    },
  })
  bridge.showAlert({
    getTitle: () => 'A2',
    getContent: () => 'a2',
    callbackOnClose: () => events.push('A2:close'),
  })
  bridge.showError('E1', () => {
    events.push('E1:async-reject')
    return Promise.reject(new Error('err-async-boom'))
  })
  bridge.showError('E2', () => events.push('E2:close'))

  // Mismatched kind / options / onClose are safe no-ops returning false.
  assert.equal(bridge.replayActiveModal('confirm', modals[0].opts), false)
  assert.equal(bridge.replayActiveModal('alert', { getTitle: () => 'other', getContent: () => 'x' }), false)
  assert.equal(bridge.replayActiveError(() => {}), false)
  bridge.settleActiveModalFallback('confirm', modals[0].opts, err => cbErrors.push(err))
  bridge.settleActiveErrorFallback(() => {}, err => cbErrors.push(err))
  assert.equal(bridge.getDialogQueueSnapshot().activeModalKind, 'alert')
  assert.equal(bridge.getDialogQueueSnapshot().hasActiveError, true)

  // Replaying after handler removal settles via fallback, pumps queued entry, and returns false.
  bridge.clearBaseHandler()
  assert.equal(bridge.replayActiveModal('alert', modals[0].opts), false)
  assert.equal(bridge.replayActiveError(errors[0].onClose), false)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(events, ['A1:close-throw', 'A2:close', 'E1:async-reject', 'E2:close'])

  // settleActiveModalFallback forwards sync throw and async rejection to onCallbackError and still pumps queued modal.
  events.length = 0
  cbErrors.length = 0
  modals.length = 0
  errors.length = 0
  bridge.setBaseHandler({
    showAlert: opts => modals.push({ kind: 'alert', opts }),
    showConfirm: opts => modals.push({ kind: 'confirm', opts }),
    showError: (content, onClose) => errors.push({ content, onClose }),
  })
  bridge.showAlert({
    getTitle: () => 'SyncThrow',
    getContent: () => 's',
    callbackOnClose: () => { throw new Error('sync-fb-boom') },
  })
  bridge.showAlert({
    getTitle: () => 'NextAfterSync',
    getContent: () => 'n',
    callback: () => events.push('next-after-sync'),
  })
  bridge.settleActiveModalFallback('alert', modals[0].opts, err => cbErrors.push(err.message))
  assert.equal(modals.length, 2)
  assert.equal(modals[1].opts.getTitle(), 'NextAfterSync')
  modals[1].opts.callback()

  bridge.showAlert({
    getTitle: () => 'AsyncReject',
    getContent: () => 'r',
    callbackOnClose: () => Promise.reject(new Error('async-fb-boom')),
  })
  bridge.showAlert({
    getTitle: () => 'NextAfterAsync',
    getContent: () => 'n2',
    callback: () => events.push('next-after-async'),
  })
  bridge.settleActiveModalFallback('alert', modals[2].opts, err => cbErrors.push(err.message))
  assert.equal(modals.length, 4)
  assert.equal(modals[3].opts.getTitle(), 'NextAfterAsync')
  modals[3].opts.callback()

  bridge.showError('ErrReject', () => Promise.reject(new Error('err-fb-reject')))
  bridge.showError('ErrNext', () => events.push('err-next'))
  bridge.settleActiveErrorFallback(errors[0].onClose, err => cbErrors.push(err.message))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(errors.length, 2)
  assert.equal(errors[1].content, 'ErrNext')
  errors[1].onClose()
  assert.deepEqual(events, ['next-after-sync', 'next-after-async', 'err-next'])
  assert.deepEqual(cbErrors.sort(), ['async-fb-boom', 'err-fb-reject', 'sync-fb-boom'])

  // Synchronous throw inside replay handler clears active slot and rethrows so subsequent calls recover.
  let throwModalReplay = true
  let throwErrorReplay = true
  const capturedAfter = []
  bridge.setBaseHandler({
    showConfirm: opts => {
      if (capturedAfter.length === 0) {
        capturedAfter.push(opts)
        return
      }
      if (throwModalReplay) {
        throwModalReplay = false
        throw new Error('replay-modal-boom')
      }
      capturedAfter.push(opts)
    },
    showError: (content, onClose) => {
      if (capturedAfter.length === 1) {
        capturedAfter.push({ content, onClose })
        return
      }
      if (throwErrorReplay) {
        throwErrorReplay = false
        throw new Error('replay-error-boom')
      }
      capturedAfter.push({ content, onClose })
    },
  })
  bridge.showConfirm({ getContent: () => 'm1', callback: () => {} })
  bridge.showError('e1', () => {})
  assert.throws(() => bridge.replayActiveModal('confirm', capturedAfter[0]), /replay-modal-boom/)
  assert.equal(bridge.getDialogQueueSnapshot().activeModalKind, null)
  assert.throws(() => bridge.replayActiveError(capturedAfter[1].onClose), /replay-error-boom/)
  assert.equal(bridge.getDialogQueueSnapshot().hasActiveError, false)
  bridge.showConfirm({ getContent: () => 'm2', callback: () => {} })
  bridge.showError('e2', () => {})
  assert.equal(bridge.getDialogQueueSnapshot().activeModalKind, 'confirm')
  assert.equal(bridge.getDialogQueueSnapshot().hasActiveError, true)
})

test('CommonErrorPanel registers touch-mask, Escape close, and close button wiring, and handles omitted callback safely', async () => {
  const { panel, events } = createPanelHarness('common/view/CommonErrorPanel')
  const wiring = []
  panel._setIsTouchMaskEnabled = () => wiring.push('touchMask')
  panel._setIsCloseOnTouchedMask = () => wiring.push('closeOnMask')
  panel._enableKeyEscapeToClosePanel = () => wiring.push('escape')
  panel._setUiListenerArray = arr => wiring.push(`listeners:${arr.length}`)
  panel.updateOnLoadedSkin()
  assert.deepEqual(wiring, ['listeners:1', 'touchMask', 'closeOnMask', 'escape'])

  panel.setOpenData({ content: 'no-cb-1' })
  await panel._doApplyOpenData()
  assert.doesNotThrow(() => panel._onTouchedBtnClose())
  await panel._onClosed()

  panel.setOpenData({ content: 'no-cb-2' })
  await panel._doApplyOpenData()
  await panel._onClosed()

  panel.setOpenData({ content: 'no-cb-a' })
  await panel._doApplyOpenData()
  panel.setOpenData({ content: 'no-cb-b' })
  await panel._doApplyOpenData()
  await panel._onClosed()
  assert.equal(events.filter(e => e === 'closePanel').length, 1)
})

test('AST guard: AppUiBridge.ts runtime imports from ../internal.ts stay restricted to AppSessions_BlockStore', () => {
  const source = readFileSync(new URL('../src/uiBridges/AppUiBridge.ts', import.meta.url), 'utf8')
  const sf = ts.createSourceFile('AppUiBridge.ts', source, ts.ScriptTarget.Latest, true)
  const runtimeImports = []

  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) {
      continue
    }
    if (stmt.moduleSpecifier.text !== '../internal.ts') {
      continue
    }
    const clause = stmt.importClause
    if (!clause || clause.isTypeOnly) {
      continue
    }
    if (clause.name) {
      runtimeImports.push(clause.name.text)
    }
    if (clause.namedBindings && ts.isNamespaceImport(clause.namedBindings)) {
      runtimeImports.push(clause.namedBindings.name.text)
    }
    if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
      for (const el of clause.namedBindings.elements) {
        if (!el.isTypeOnly) {
          runtimeImports.push(el.propertyName ? el.propertyName.text : el.name.text)
        }
      }
    }
  }

  assert.deepEqual(runtimeImports, ['AppSessions_BlockStore'])
})
