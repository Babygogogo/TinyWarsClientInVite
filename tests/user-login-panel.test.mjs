import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'
import { loadCommonTextTriple } from './helpers/load-common-text.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

function loadTranspiledTs(relPath, internal) {
  const source = readFileSync(path.join(srcDir, relPath), 'utf8')
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2023,
      module: ts.ModuleKind.CommonJS,
    },
  }).outputText
  const exportsObj = {}
  const ctx = {
    exports: exportsObj,
    require(specifier) {
      if (/\/internal(?:Legacy|Board)?(?:\.ts)?$/.test(specifier)) {
        return internal
      }
      throw new Error(`Unexpected require in ${relPath}: ${specifier}`)
    },
  }
  vm.runInNewContext(compiled, ctx)
  return exportsObj
}

function createPromptedInputHarness() {
  let enterFrameCb = null
  let enterFrameThis = null

  class FakeUiContainer {
    constructor() {
      this._eventAgent = {
        addAutoEnterFrameListener(cb, thisObj) {
          enterFrameCb = cb
          enterFrameThis = thisObj
        },
      }
    }
    getEventAgent() {
      return this._eventAgent
    }
  }

  const internal = {
    Ui_Components_UiContainer: {
      UiContainer: FakeUiContainer,
    },
    Ui_Utils_UiSkinHelpers: {
      commonLoadSkinAttrsForSizer() {},
      getRevisedAttrValue: () => ({ needChange: false, value: undefined }),
    },
  }

  const mod = loadTranspiledTs('ui/components/UiPromptedInput.ts', internal)
  const input = new mod.UiPromptedInput()

  const promptState = { text: '', visible: false }
  const textState = { text: '', placeholder: '' }

  input._labelPrompt = {
    getText: () => promptState.text,
    setText: v => { promptState.text = v },
    setIsVisible: v => { promptState.visible = v },
  }
  input._textInput = {
    getText: () => textState.text,
    setText: v => { textState.text = v },
    setDomPlaceholder: v => { textState.placeholder = v },
  }

  return {
    input,
    promptState,
    textState,
    triggerEnterFrame() {
      enterFrameCb?.call(enterFrameThis)
    },
  }
}

function createLoginPanelHarness({
  initialSnapshot = {
    phase: 'idle',
    rememberSession: true,
    hasSavedSession: false,
    savedAccount: null,
    lastErrorCode: null,
    revision: 0,
  },
  storedAccount = '',
  initialLang = 'zh',
} = {}) {
  let snapshot = { ...initialSnapshot }
  let lang = initialLang
  let accountStorage = storedAccount
  const subscribers = new Set()
  const calls = {
    loginWithSavedSession: 0,
    loginWithPassword: [],
    setRememberSession: [],
    sfx: [],
    floatText: [],
  }

  const textMap = {
    zh: {
      A0000: '登录成功',
      B0170: '账号',
      B0171: '密码',
      B0172: '记住密码',
      B0173: '登录',
      B0174: '注册',
      B0626: '找回密码',
      B1487: '游客',
      LoginSavedPasswordPrompt: '已记住密码，可直接登录',
    },
    en: {
      A0000: 'Logged in',
      B0170: 'Account',
      B0171: 'Password',
      B0172: 'Remember Password',
      B0173: 'Login',
      B0174: 'Register',
      B0626: 'Forget?',
      B1487: 'Guest',
      LoginSavedPasswordPrompt: 'Saved — click Login directly',
    },
    es: {
      A0000: 'Acceso exitoso',
      B0170: 'Cuenta',
      B0171: 'Contraseña',
      B0172: 'Recordar Contraseña',
      B0173: 'Ingresar',
      B0174: 'Registrarse',
      B0626: 'Olvidé mi contraseña',
      B1487: 'Visitantes',
      LoginSavedPasswordPrompt: 'Guardada — pulsa Ingresar',
    },
  }

  class FakeUiPanel {
    constructor() {
      this._notifyListeners = []
      this._uiListeners = []
      this._inputListeners = []
      this._superClosedCount = 0
    }
    _setNotifyListenerArray(arr) { this._notifyListeners = arr }
    _setUiListenerArray(arr) { this._uiListeners = arr }
    _setInputListenerArray(arr) { this._inputListeners = arr }
    async _onClosed() { this._superClosedCount += 1 }
  }

  const internal = {
    AppSessions_AuthController: {
      getSnapshot: () => ({ ...snapshot }),
      subscribe(listener) {
        subscribers.add(listener)
        return () => { subscribers.delete(listener) }
      },
      setRememberSession(remember) {
        calls.setRememberSession.push(remember)
        snapshot = {
          ...snapshot,
          rememberSession: remember,
          ...(remember ? {} : { hasSavedSession: false, savedAccount: null }),
          revision: snapshot.revision + 1,
        }
        for (const l of [...subscribers]) l(snapshot)
      },
      loginWithSavedSession() {
        calls.loginWithSavedSession += 1
        return Promise.resolve({ ok: true })
      },
      loginWithPassword(account, password) {
        calls.loginWithPassword.push({ account, password })
        return Promise.resolve({ ok: true })
      },
      loginAsGuest: () => Promise.resolve({ ok: true }),
    },
    FloatText: {
      show: msg => calls.floatText.push(msg),
    },
    GamePanels_Dict: {
      getDict: () => ({
        UserRegisterPanel: 'UserRegisterPanel',
        UserSetPasswordWithEmailPanel: 'UserSetPasswordWithEmailPanel',
      }),
    },
    GamePanels_Manager: {
      openPanel() {},
    },
    Graphics_Constants: { Tween: { DefaultDuration: 200 } },
    Lang_TextType: {
      TextType: {
        A0000: 'A0000',
        B0170: 'B0170',
        B0171: 'B0171',
        B0172: 'B0172',
        B0173: 'B0173',
        B0174: 'B0174',
        B0626: 'B0626',
        B1487: 'B1487',
        LoginSavedPasswordPrompt: 'LoginSavedPasswordPrompt',
      },
    },
    Lang_Utils: {
      getText: key => textMap[lang][key],
    },
    LocalData_Storage: {
      getAccount: () => accountStorage,
    },
    Sounds_Constants: {
      ShortSfxCode: {
        ButtonConfirm01: 'confirm',
        ButtonCancel01: 'cancel',
      },
    },
    Sounds_SoundPlayer: {
      playShortSfx: code => calls.sfx.push(code),
    },
    Timer_TimerModel: {
      wait: () => Promise.resolve(),
    },
    Tween_Executor: {
      Executor: { reset() {} },
    },
    Ui_Components_UiPanel: {
      UiPanel: FakeUiPanel,
    },
    Ui_Types_UiInputEventType: {
      UiInputEventType: {
        KeyInput: 'KeyInput',
        FocusOut: 'FocusOut',
      },
    },
  }

  const mod = loadTranspiledTs('users/views/UserLoginPanel.ts', internal)
  const panel = new mod.Panel()

  const makeLabel = () => {
    const state = { text: '', fontSize: undefined, textColor: undefined, autoShrinkWidth: undefined }
    return {
      state,
      setText(v) { state.text = v },
      setLangText(k) { state.text = textMap[lang][k] },
      setFontSize(v) { state.fontSize = v },
      setTextColor(v) { state.textColor = v },
      setAutoShrinkWidth(v) { state.autoShrinkWidth = v },
    }
  }
  const makeButton = () => {
    const state = { text: '', touchEnabled: true, sfx: undefined }
    return {
      state,
      setText(v) { state.text = v },
      setLangText(k) { state.text = textMap[lang][k] },
      setIsTouchEnabled(v) { state.touchEnabled = v },
      setShortSfxCode(v) { state.sfx = v },
    }
  }
  const makeInput = (withPrompt = false) => {
    const prompt = withPrompt ? makeLabel() : undefined
    const state = { text: '', promptText: '' }
    return {
      state,
      prompt,
      getInputText: () => state.text,
      setInputText(v) { state.text = v },
      getPromptComponent: () => prompt,
      setPromptText(v) {
        state.promptText = v
        prompt?.setText(v)
      },
    }
  }

  panel._imgTitle = {}
  panel._groupLogin = {}
  panel._groupAccount = {}
  panel._labelAccount = makeLabel()
  panel._inputAccount = makeInput(false)
  panel._groupPassword = {}
  panel._labelPassword = makeLabel()
  panel._inputPassword = makeInput(true)
  panel._groupPasswordCommand = {}
  panel._groupRememberPassword = {}
  panel._labelRememberPassword = makeLabel()
  panel._imgRememberPasswordCheck = {
    visible: false,
    setIsVisible(v) { this.visible = v },
  }
  panel._btnForgetPassword = makeButton()
  panel._groupButton = {}
  panel._btnGuest = makeButton()
  panel._btnRegister = makeButton()
  panel._btnLogin = makeButton()

  panel.updateOnLoadedSkin()

  const emitUiTap = target => {
    const entry = panel._uiListeners.find(l => l.ui === target)
    assert.ok(entry, 'Expected UI listener to be registered')
    entry.callback.call(panel)
  }
  const emitInputEvent = (target, eventType) => {
    const entries = panel._inputListeners.filter(l => l.ui === target && l.eventType === eventType)
    assert.ok(entries.length > 0, `Expected input listener for ${eventType}`)
    for (const entry of entries) {
      entry.callback.call(panel)
    }
  }
  const emitNotify = type => {
    const entries = panel._notifyListeners.filter(l => l.type === type)
    assert.ok(entries.length > 0, `Expected notify listener for ${type}`)
    for (const entry of entries) {
      entry.callback.call(panel)
    }
  }

  return {
    panel,
    calls,
    textMap,
    getSubscriberCount: () => subscribers.size,
    setExternalSnapshot(next) {
      snapshot = { ...snapshot, ...next, revision: snapshot.revision + 1 }
      for (const l of [...subscribers]) l(snapshot)
    },
    setLanguage(nextLang) {
      lang = nextLang
      emitNotify('LanguageChanged')
    },
    setStoredAccount(next) {
      accountStorage = next
    },
    tapLogin: () => emitUiTap(panel._btnLogin),
    tapRemember: () => emitUiTap(panel._groupRememberPassword),
    emitAccountKeyInput: () => emitInputEvent(panel._inputAccount, 'KeyInput'),
    emitAccountFocusOut: () => emitInputEvent(panel._inputAccount, 'FocusOut'),
  }
}

test('Generated TextType.ts and CommonText.{0,1,2}.json define LoginSavedPasswordPrompt matching B1569', () => {
  const textTypeSrc = readFileSync(path.join(srcDir, 'lang', 'TextType.ts'), 'utf8')
  const bMatch = textTypeSrc.match(/\bB1569\s*:\s*(\d+),/)
  const aliasMatch = textTypeSrc.match(/\bLoginSavedPasswordPrompt\s*:\s*(\d+),/)
  assert.ok(bMatch, 'Expected B1569 in generated TextType.ts')
  assert.ok(aliasMatch, 'Expected LoginSavedPasswordPrompt in generated TextType.ts')
  assert.equal(aliasMatch[1], bMatch[1])

  const commonText = loadCommonTextTriple()
  assert.deepEqual(commonText[aliasMatch[1]], [
    '已记住密码，可直接登录',
    'Saved — click Login directly',
    'Guardada — pulsa Ingresar',
  ])
})

test('UiPromptedInput shows prompt text when empty on both PC and mobile and updates visibility immediately', () => {
  const h = createPromptedInputHarness()

  h.input.setPromptText('Saved — click Login directly')
  assert.equal(h.promptState.text, 'Saved — click Login directly')
  assert.equal(h.textState.placeholder, 'Saved — click Login directly')
  assert.equal(h.promptState.visible, true)

  h.input.setInputText('secret')
  h.triggerEnterFrame()
  assert.equal(h.promptState.visible, false)

  h.input.setInputText('')
  h.triggerEnterFrame()
  assert.equal(h.promptState.visible, true)
})

test('UserLoginPanel shows styled saved-password prompt and handles login, account edits, password input, remember toggle, external invalidation, language switch, and lifecycle', async () => {
  // 1. Saved session present on load + open
  const saved = createLoginPanelHarness({
    initialSnapshot: {
      phase: 'idle',
      rememberSession: true,
      hasSavedSession: true,
      savedAccount: 'alice01',
      lastErrorCode: null,
      revision: 1,
    },
    storedAccount: 'fallback',
    initialLang: 'zh',
  })
  await saved.panel._doApplyOpenData()

  assert.equal(saved.panel._inputAccount.state.text, 'alice01')
  assert.equal(saved.panel._inputPassword.state.text, '')
  assert.equal(saved.panel._inputPassword.state.promptText, saved.textMap.zh.LoginSavedPasswordPrompt)
  assert.equal(saved.panel._imgRememberPasswordCheck.visible, true)
  assert.deepEqual(saved.panel._inputPassword.prompt.state, {
    text: saved.textMap.zh.LoginSavedPasswordPrompt,
    fontSize: 16,
    textColor: 0xA8B8D0,
    autoShrinkWidth: 310,
  })
  assert.equal(saved.getSubscriberCount(), 1)

  // Clicking Login with saved session and empty password uses saved session
  saved.tapLogin()
  assert.equal(saved.calls.loginWithSavedSession, 1)
  assert.equal(saved.calls.loginWithPassword.length, 0)

  // Switching language updates prompt text
  saved.setLanguage('en')
  assert.equal(saved.panel._inputPassword.state.promptText, saved.textMap.en.LoginSavedPasswordPrompt)
  saved.setLanguage('es')
  assert.equal(saved.panel._inputPassword.state.promptText, saved.textMap.es.LoginSavedPasswordPrompt)

  // Editing account clears prompt and routes Login to password login; restoring brings prompt back
  saved.panel._inputAccount.state.text = 'bob02'
  saved.emitAccountKeyInput()
  assert.equal(saved.panel._inputPassword.state.promptText, '')
  saved.setLanguage('zh')
  assert.equal(saved.panel._inputPassword.state.promptText, '')
  saved.tapLogin()
  assert.equal(saved.calls.loginWithSavedSession, 1)
  assert.deepEqual(saved.calls.loginWithPassword[0], { account: 'bob02', password: '' })

  saved.panel._inputAccount.state.text = 'alice01'
  saved.emitAccountFocusOut()
  assert.equal(saved.panel._inputPassword.state.promptText, saved.textMap.zh.LoginSavedPasswordPrompt)

  // Typing a non-empty password uses loginWithPassword instead of loginWithSavedSession
  saved.panel._inputPassword.state.text = 'newpass123'
  saved.tapLogin()
  assert.equal(saved.calls.loginWithSavedSession, 1)
  assert.deepEqual(saved.calls.loginWithPassword[1], { account: 'alice01', password: 'newpass123' })
  saved.panel._inputPassword.state.text = ''

  // External AuthController update clears prompt and syncs checkbox without overwriting inputs
  saved.panel._inputAccount.state.text = 'alice01'
  saved.panel._inputPassword.state.text = 'draft'
  saved.setExternalSnapshot({ hasSavedSession: false, savedAccount: null, rememberSession: false })
  assert.equal(saved.panel._imgRememberPasswordCheck.visible, false)
  assert.equal(saved.panel._inputPassword.state.promptText, '')
  assert.equal(saved.panel._inputAccount.state.text, 'alice01')
  assert.equal(saved.panel._inputPassword.state.text, 'draft')

  // Closing unsubscribes so subsequent snapshot updates do not mutate panel
  await saved.panel._onClosed()
  assert.equal(saved.getSubscriberCount(), 0)
  saved.setExternalSnapshot({ hasSavedSession: true, savedAccount: 'alice01', rememberSession: true })
  assert.equal(saved.panel._imgRememberPasswordCheck.visible, false)
  assert.equal(saved.panel._inputPassword.state.promptText, '')

  // Re-opening re-subscribes cleanly and syncs current snapshot
  await saved.panel._doApplyOpenData()
  assert.equal(saved.getSubscriberCount(), 1)
  assert.equal(saved.panel._imgRememberPasswordCheck.visible, true)
  assert.equal(saved.panel._inputPassword.state.text, '')
  assert.equal(saved.panel._inputPassword.state.promptText, saved.textMap.zh.LoginSavedPasswordPrompt)

  // Unchecking Remember clears saved session & prompt; re-checking keeps prompt empty
  saved.tapRemember()
  assert.deepEqual(saved.calls.setRememberSession, [false])
  assert.equal(saved.panel._imgRememberPasswordCheck.visible, false)
  assert.equal(saved.panel._inputPassword.state.promptText, '')
  saved.tapRemember()
  assert.deepEqual(saved.calls.setRememberSession, [false, true])
  assert.equal(saved.panel._imgRememberPasswordCheck.visible, true)
  assert.equal(saved.panel._inputPassword.state.promptText, '')

  // 2. No saved session initially
  const fresh = createLoginPanelHarness({
    initialSnapshot: {
      phase: 'idle',
      rememberSession: true,
      hasSavedSession: false,
      savedAccount: null,
      lastErrorCode: null,
      revision: 0,
    },
    storedAccount: 'newuser01',
    initialLang: 'zh',
  })
  await fresh.panel._doApplyOpenData()
  assert.equal(fresh.panel._inputAccount.state.text, 'newuser01')
  assert.equal(fresh.panel._inputPassword.state.promptText, '')
  fresh.tapLogin()
  assert.equal(fresh.calls.loginWithSavedSession, 0)
  assert.deepEqual(fresh.calls.loginWithPassword, [{ account: 'newuser01', password: '' }])
})
