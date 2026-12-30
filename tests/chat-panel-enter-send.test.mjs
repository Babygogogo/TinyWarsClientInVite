import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'

const panelSourcePath = new URL('../src/chat/view/ChatPanel.ts', import.meta.url)
const chatUtilsSourcePath = new URL('../src/chat/Utils.ts', import.meta.url)

function createHarness() {
  const source = readFileSync(panelSourcePath, 'utf8')
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2023,
      module: ts.ModuleKind.CommonJS,
    },
  }).outputText

  const sentMessages = []
  const getAllMessagesCalls = []
  const floatTexts = []
  let registeredInputListeners = null
  let registeredKeyboardListener = null
  let isShowingCloseAnimation = false
  let isKeyboardBlocked = false
  let serverTimestamp = 100
  let nextReqAllMessagesTimestamp = 0

  const KeyCode = {
    Enter: 'Enter',
    Shift: 'Shift',
    Control: 'Control',
    Alt: 'Alt',
    Escape: 'Escape',
  }

  class FakeUiPanel {
    _setNotifyListenerArray() {}
    _setUiListenerArray() {}
    _setInputListenerArray(listeners) {
      registeredInputListeners = listeners
    }
    _setKeyboardListener(listener) {
      registeredKeyboardListener = listener
    }
    _setIsTouchMaskEnabled() {}
    _setIsCloseOnTouchedMask() {}
    _enableDefaultOpenAndCloseAnimation() {}
    _getIsShowingCloseAnimation() {
      return isShowingCloseAnimation
    }
    closePanel() {}
  }

  class FakeUiListItemRenderer {}

  class FakeChatToTarget {
    constructor(init = {}) {
      Object.assign(this, init)
    }
    clone() {
      return new FakeChatToTarget(this)
    }
  }

  const internal = {
    AuxiliaryTypes_ChatToTarget: { ChatToTarget: FakeChatToTarget },
    Chat_Provider: {
      getTimestampForNextReqAllMessages() {
        return nextReqAllMessagesTimestamp
      },
      setTimestampForNextReqAllMessages(timestamp) {
        nextReqAllMessagesTimestamp = timestamp
      },
    },
    Chat_Constants: {
      Common: { MaxMessageLength: 200 },
      MainCategoryId: { PublicChannel: 1 },
      ToCategoryId: { PublicChannel: 1 },
    },
    CoopCustomRoom_Model_CcrModel: {},
    MultiPlayerWar_Model_MpwWar: {},
    Chat_Gateway: {
      reqChatAddMessage(content, toCategory, toTarget) {
        sentMessages.push({ content, toCategory, toTarget })
      },
      reqGetAllMessages(options) {
        getAllMessagesCalls.push(options)
      },
    },
    FloatText: {
      show(text) {
        floatTexts.push(text)
      },
    },
    Users_Model: {},
    Keyboard_KbManager: {
      isBlocked() {
        return isKeyboardBlocked
      },
    },
    Keyboard_KbTypes: { KeyCode },
    Lang_Utils: {
      getText(textType) {
        return String(textType)
      },
      getFormattedText(textType, ...args) {
        return `${textType}:${args.join(',')}`
      },
    },
    GamePanels_Dict: {},
    Helpers_Misc: {},
    Helpers_ImageSource: {},
    MultiPlayerWar_Model_MpwModel: {},
    NormalMap_Model_NormalMapModel: {},
    MultiCustomRoom_Model_McrModel: {},
    MultiFreeRoom_Model_MfrModel: {},
    Helpers_GameFlow: {},
    Timer_TimerModel: {
      getServerTimestamp() {
        return serverTimestamp
      },
    },
    Lang_Constants: {},
    Lang_TextType: {
      TextType: {
        B0146: 'B0146',
        B0278: 'B0278',
        B0375: 'B0375',
        B0381: 'B0381',
        B0383: 'B0383',
        F0026: 'F0026',
      },
    },
    GamePanels_Manager: {},
    Sounds_SoundPlayer: {
      playShortSfx() {},
    },
    Sounds_Constants: {
      ShortSfxCode: { ButtonCancel01: 1 },
    },
    Ui_Types_UiInputEventType: {
      UiInputEventType: {
        KeyDown: 'KeyDown',
      },
    },
    Ui_Components_UiListItemRenderer: {
      UiListItemRenderer: FakeUiListItemRenderer,
    },
    Ui_Components_UiPanel: {
      UiPanel: FakeUiPanel,
    },
    WarTypes_Constants: {},
  }

  const chatUtilsCompiled = ts.transpileModule(readFileSync(chatUtilsSourcePath, 'utf8'), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2023,
      module: ts.ModuleKind.CommonJS,
    },
  }).outputText
  const chatUtilsCtx = {
    exports: {},
    require(specifier) {
      if (/\/internal(?:\.ts)?$/.test(specifier)) {
        return internal
      }
      throw new Error(`Unexpected require in Chat_Utils: ${specifier}`)
    },
  }
  vm.runInNewContext(chatUtilsCompiled, chatUtilsCtx)
  internal.Chat_Utils = chatUtilsCtx.exports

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
  const inputState = { text: '' }
  let selectedTarget = { toCategory: 1, toTarget: 100 }

  panel._listMainCategory = { setItemRendererClass() {} }
  panel._listTarget = {
    setItemRendererClass() {},
    getFirstSelectedData() {
      return selectedTarget
    },
  }
  panel._listMessage = { setItemRendererClass() {} }
  panel._inputMessage = {
    setInputMaxLength() {},
    getInputText() {
      return inputState.text
    },
    setInputText(v) {
      inputState.text = v
    },
  }
  panel._labelTitle = { setLangText() {} }
  panel._labelNoContent = { setLangText() {} }
  panel._labelNoMessage = { setLangText() {} }
  panel._btnClose = { setLangText() {} }

  panel.updateOnLoadedSkin()

  function createKeyEvent(overrides = {}) {
    const keyEvent = {
      key: 'Enter',
      shiftKey: false,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      isComposing: false,
      keyCode: 13,
      repeat: false,
      defaultPrevented: false,
      preventDefaultCalled: false,
      preventDefault() {
        this.preventDefaultCalled = true
        this.defaultPrevented = true
      },
      ...overrides,
    }
    return keyEvent
  }

  function dispatchInputKeyDown(overrides = {}) {
    const keyEvent = createKeyEvent(overrides)
    const listener = registeredInputListeners[0]
    listener.callback.call(listener.thisObject ?? panel, { data: keyEvent })
    return keyEvent
  }

  return {
    panel,
    KeyCode,
    sentMessages,
    getAllMessagesCalls,
    floatTexts,
    inputState,
    getRegisteredInputListeners: () => registeredInputListeners,
    getRegisteredKeyboardListener: () => registeredKeyboardListener,
    setIsShowingCloseAnimation(v) { isShowingCloseAnimation = v },
    setIsKeyboardBlocked(v) { isKeyboardBlocked = v },
    setSelectedTarget(target) { selectedTarget = target },
    setServerTimestamp(timestamp) { serverTimestamp = timestamp },
    dispatchInputKeyDown,
  }
}

test('ChatPanel.updateOnLoadedSkin registers KeyDown listener on _inputMessage', () => {
  const harness = createHarness()
  const listeners = harness.getRegisteredInputListeners()

  assert.ok(Array.isArray(listeners))
  assert.equal(listeners.length, 1)
  assert.equal(listeners[0].ui, harness.panel._inputMessage)
  assert.equal(listeners[0].eventType, 'KeyDown')
  assert.equal(typeof listeners[0].callback, 'function')
})

test('Pressing Enter in _inputMessage prevents default and sends trimmed message to selected target', () => {
  const harness = createHarness()
  harness.inputState.text = '  hello world  '
  harness.setSelectedTarget({ toCategory: 2, toTarget: 42 })

  const keyEvent = harness.dispatchInputKeyDown()

  assert.equal(keyEvent.preventDefaultCalled, true)
  assert.deepEqual(harness.sentMessages, [
    { content: 'hello world', toCategory: 2, toTarget: 42 },
  ])
})

test('Pressing Enter ignores IME composition, modifier+Enter, repeat, defaultPrevented, non-Enter keys, missing data, closing animation, and blocked keyboard', () => {
  const harness = createHarness()
  harness.inputState.text = 'hello'

  const ignoredCases = [
    { isComposing: true },
    { keyCode: 229 },
    { key: 'Process' },
    { shiftKey: true },
    { ctrlKey: true },
    { altKey: true },
    { metaKey: true },
    { repeat: true },
    { defaultPrevented: true },
    { key: 'a', keyCode: 65 },
    { key: 'Escape', keyCode: 27 },
  ]

  for (const overrides of ignoredCases) {
    const keyEvent = harness.dispatchInputKeyDown(overrides)
    assert.equal(keyEvent.preventDefaultCalled, false, `Expected no preventDefault for ${JSON.stringify(overrides)}`)
  }

  // Missing e.data
  const listener = harness.getRegisteredInputListeners()[0]
  listener.callback.call(panelOrSelf(harness), { data: undefined })
  listener.callback.call(panelOrSelf(harness), { data: null })

  // Closing animation in progress
  harness.setIsShowingCloseAnimation(true)
  const closingKeyEvent = harness.dispatchInputKeyDown()
  assert.equal(closingKeyEvent.preventDefaultCalled, false)
  harness.setIsShowingCloseAnimation(false)

  // Keyboard manager blocked
  harness.setIsKeyboardBlocked(true)
  const blockedKeyEvent = harness.dispatchInputKeyDown()
  assert.equal(blockedKeyEvent.preventDefaultCalled, false)

  assert.equal(harness.sentMessages.length, 0)
})

function panelOrSelf(harness) {
  return harness.getRegisteredInputListeners()[0].thisObject ?? harness.panel
}

test('Pressing Enter with empty or whitespace-only input prevents default without sending', () => {
  const harness = createHarness()
  harness.inputState.text = '   '

  const keyEvent = harness.dispatchInputKeyDown()

  assert.equal(keyEvent.preventDefaultCalled, true)
  assert.equal(harness.sentMessages.length, 0)
})

test('Non-focused _onKeyboard still sends on Enter without modifiers and skips Shift/Control/Alt+Enter', () => {
  const harness = createHarness()
  harness.inputState.text = 'via keyboard'
  const kbListener = harness.getRegisteredKeyboardListener()

  for (const modifier of [harness.KeyCode.Shift, harness.KeyCode.Control, harness.KeyCode.Alt]) {
    kbListener.callback.call(kbListener.thisObject, {
      newKeys: new Set([harness.KeyCode.Enter]),
      allKeys: new Set([harness.KeyCode.Enter, modifier]),
      isHandled: false,
    })
  }
  assert.equal(harness.sentMessages.length, 0)

  kbListener.callback.call(kbListener.thisObject, {
    newKeys: new Set([harness.KeyCode.Enter]),
    allKeys: new Set([harness.KeyCode.Enter]),
    isHandled: false,
  })
  assert.deepEqual(harness.sentMessages, [
    { content: 'via keyboard', toCategory: 1, toTarget: 100 },
  ])
})

test('ChatPanel._onTouchedBtnRefresh calls reqGetAllMessages({ forceFull: true }) with 30s cooldown', () => {
  const harness = createHarness()
  harness.setServerTimestamp(100)

  const plainCalls = () => harness.getAllMessagesCalls.map(v => ({ ...v }))
  harness.panel._onTouchedBtnRefresh()
  assert.deepEqual(plainCalls(), [{ forceFull: true }])
  assert.deepEqual(harness.floatTexts, [])

  // Within 30s cooldown -> shows F0026 warning and does not fire another request.
  harness.setServerTimestamp(112)
  harness.panel._onTouchedBtnRefresh()
  assert.equal(harness.getAllMessagesCalls.length, 1)
  assert.deepEqual(harness.floatTexts, ['F0026:18'])

  // Once cooldown expires -> sends forceFull again.
  harness.setServerTimestamp(130)
  harness.panel._onTouchedBtnRefresh()
  assert.deepEqual(plainCalls(), [{ forceFull: true }, { forceFull: true }])
})

test('ChatPanel._onTouchedBtnSend normalizes CRLF/LF newlines via Chat_Utils and shows B0375 when over MaxMessageLength', () => {
  const harness = createHarness()
  harness.setSelectedTarget({ toCategory: 1, toTarget: 77 })

  harness.inputState.text = '  hello\r\nworld\n!  '
  harness.panel._onTouchedBtnSend()
  assert.deepEqual(harness.sentMessages, [
    { content: 'hello world !', toCategory: 1, toTarget: 77 },
  ])
  assert.deepEqual(harness.floatTexts, [])

  harness.inputState.text = 'x'.repeat(201)
  harness.panel._onTouchedBtnSend()
  assert.equal(harness.sentMessages.length, 1)
  assert.deepEqual(harness.floatTexts, ['B0375'])
})
