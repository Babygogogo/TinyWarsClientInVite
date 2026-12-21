import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'

const panelSourcePath = new URL('../src/common/view/CommonInputPanel.ts', import.meta.url)

function createHarness() {
  const source = readFileSync(panelSourcePath, 'utf8')
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2023,
      module: ts.ModuleKind.CommonJS,
    },
  }).outputText

  const floatLangCalls = []
  const events = []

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
    _setNotifyListenerArray() {}
    _setUiListenerArray() {}
    _setInputListenerArray() {}
    _setIsTouchMaskEnabled() {}
    _enableKeyEscapeToClosePanel() {}
    _enableDefaultOpenAndCloseAnimation() {}
  }

  const internal = {
    FloatText: {
      showLang(code) {
        floatLangCalls.push(code)
      },
    },
    Lang_TextType: {
      TextType: {
        A0787: 'A0787',
        A0155: 'A0155',
        B0026: 'B0026',
        B0154: 'B0154',
      },
    },
    Ui_Types_UiInputEventType: {
      UiInputEventType: {
        FocusOut: 'FocusOut',
      },
    },
    Ui_Components_UiPanel: {
      UiPanel: FakeUiPanel,
    },
  }

  const ctx = {
    exports: {},
    require(specifier) {
      if (/\/internal(?:Legacy)?(?:\.ts)?$/.test(specifier)) {
        return internal
      }
      throw new Error(`Unexpected require: ${specifier}`)
    },
  }
  vm.runInNewContext(compiled, ctx)

  const panel = new ctx.exports.Panel()
  const labelState = { text: '' }
  const inputState = {
    text: '',
    maxLength: undefined,
    restrict: undefined,
    prompt: '',
    multiline: false,
  }

  panel._labelTitle = {
    setText(v) { labelState.text = v },
  }
  panel._input = {
    setInputText(v) { inputState.text = v },
    setInputMaxLength(v) { inputState.maxLength = v },
    setInputRestrict(v) { inputState.restrict = v },
    setPromptText(v) { inputState.prompt = v },
    setInputMultiline(v) { inputState.multiline = v },
    trimInputText() {
      inputState.text = inputState.text.trim()
      return inputState.text
    },
  }
  panel._btnConfirm = { setLangText() {} }
  panel._btnCancel = { setLangText() {} }

  return {
    source,
    panel,
    events,
    floatLangCalls,
    labelState,
    inputState,
  }
}

function makeOpenData(overrides = {}) {
  return {
    title: 'Title',
    currentValue: 'hello',
    tips: null,
    maxChars: 32,
    charRestrict: null,
    callback: () => {},
    ...overrides,
  }
}

test('CommonInputPanel default auto-close closes before callback, is idempotent, and skips callbackOnCancel', async () => {
  const { panel, events, inputState } = createHarness()
  const calls = []
  let cancelCount = 0

  panel.setOpenData(makeOpenData({
    callback(text, closePanel) {
      events.push('callback')
      calls.push(text)
      // Calling closePanel again inside callback must be an idempotent no-op.
      closePanel()
    },
    callbackOnCancel() {
      cancelCount++
    },
  }))
  await panel._doApplyOpenData()
  inputState.text = '  world  '
  panel._onTouchedBtnConfirm()

  assert.deepEqual(calls, ['world'])
  assert.deepEqual(events, ['closePanel', 'callback'])

  await panel._onClosed()
  assert.equal(cancelCount, 0)
  assert.deepEqual(events, ['closePanel', 'callback', 'super._onClosed'])
})

test('CommonInputPanel built-in validation errors do not invoke callback and preserve callbackOnCancel', async () => {
  const { panel, events, floatLangCalls, inputState } = createHarness()
  let confirmCount = 0
  let cancelCount = 0

  // Empty rejected when canBeEmpty is false/omitted
  panel.setOpenData(makeOpenData({
    currentValue: '',
    callback() { confirmCount++ },
    callbackOnCancel() { cancelCount++ },
  }))
  await panel._doApplyOpenData()
  inputState.text = '   '
  panel._onTouchedBtnConfirm()
  assert.deepEqual(floatLangCalls, ['A0787'])
  assert.equal(confirmCount, 0)
  assert.deepEqual(events, [])
  await panel._onClosed()
  assert.equal(cancelCount, 1)

  // minLength rejected
  floatLangCalls.length = 0
  events.length = 0
  panel.setOpenData(makeOpenData({
    currentValue: 'ab',
    minLength: 4,
    callback() { confirmCount++ },
    callbackOnCancel() { cancelCount++ },
  }))
  await panel._doApplyOpenData()
  panel._onTouchedBtnConfirm()
  assert.deepEqual(floatLangCalls, ['A0155'])
  assert.equal(confirmCount, 0)
  assert.deepEqual(events, [])
  await panel._onClosed()
  assert.equal(cancelCount, 2)
})

test('CommonInputPanel isAutoClose: false preserves callbackOnCancel after external validation failure', async () => {
  const { panel, events, inputState } = createHarness()
  const receivedTexts = []
  let cancelCount = 0

  panel.setOpenData(makeOpenData({
    isAutoClose: false,
    callback(text) {
      events.push('callback')
      receivedTexts.push(text)
      // Simulate external validation failure: do not call closePanel().
    },
    callbackOnCancel() {
      cancelCount++
    },
  }))
  await panel._doApplyOpenData()
  inputState.text = 'bad'
  panel._onTouchedBtnConfirm()

  assert.deepEqual(receivedTexts, ['bad'])
  assert.deepEqual(events, ['callback'])
  assert.equal(cancelCount, 0)

  await panel._onClosed()
  assert.equal(cancelCount, 1)
})

test('CommonInputPanel isAutoClose: false retry success closes once and suppresses callbackOnCancel', async () => {
  const { panel, events, inputState } = createHarness()
  const receivedTexts = []
  let cancelCount = 0

  panel.setOpenData(makeOpenData({
    isAutoClose: false,
    callback(text, closePanel) {
      events.push(`callback:${text}`)
      receivedTexts.push(text)
      if (text === 'ok') {
        closePanel()
        closePanel()
      }
    },
    callbackOnCancel() {
      cancelCount++
    },
  }))
  await panel._doApplyOpenData()

  inputState.text = 'bad'
  panel._onTouchedBtnConfirm()
  assert.deepEqual(events, ['callback:bad'])

  inputState.text = 'ok'
  panel._onTouchedBtnConfirm()
  assert.deepEqual(receivedTexts, ['bad', 'ok'])
  assert.deepEqual(events, ['callback:bad', 'callback:ok', 'closePanel'])

  await panel._onClosed()
  assert.equal(cancelCount, 0)
})

test('CommonInputPanel stale closePanel closure cannot close or settle a newer open session', async () => {
  const { panel, events } = createHarness()
  let staleClose = null
  let cancel1 = 0
  let cancel2 = 0

  panel.setOpenData(makeOpenData({
    isAutoClose: false,
    currentValue: 'first',
    callback(_text, closePanel) {
      staleClose = closePanel
    },
    callbackOnCancel() {
      cancel1++
    },
  }))
  await panel._doApplyOpenData()
  panel._onTouchedBtnConfirm()
  assert.equal(typeof staleClose, 'function')

  // Replace via openViaRunningPanel before staleClose is called.
  panel.setOpenData(makeOpenData({
    isAutoClose: false,
    currentValue: 'second',
    callback() {},
    callbackOnCancel() {
      cancel2++
    },
  }))
  await panel._doApplyOpenData()
  assert.equal(cancel1, 1)
  assert.equal(cancel2, 0)

  // Stale closer must be ignored and must not close or mark session 2 handled.
  staleClose()
  assert.deepEqual(events, [])

  await panel._onClosed()
  assert.equal(cancel2, 1)

  // Confirm after close is a safe no-op.
  panel._onTouchedBtnConfirm()
  assert.deepEqual(events, ['super._onClosed'])
})

test('CommonInputPanel OpenData type does not reference Panel', () => {
  const { source } = createHarness()
  const sf = ts.createSourceFile('CommonInputPanel.ts', source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TS)
  let openDataNode = null
  ts.forEachChild(sf, node => {
    if (ts.isTypeAliasDeclaration(node) && node.name.text === 'OpenData') {
      openDataNode = node
    }
  })
  assert.ok(openDataNode, 'Expected OpenData type alias')

  const typeRefs = []
  function visit(node) {
    if (ts.isTypeReferenceNode(node)) {
      typeRefs.push(node.typeName.getText(sf))
    }
    ts.forEachChild(node, visit)
  }
  visit(openDataNode.type)
  assert.equal(typeRefs.includes('Panel'), false, `OpenData must not reference Panel, found: ${typeRefs.join(', ')}`)
})
