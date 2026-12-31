import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { sourceFor } from './module-loader.mjs'

function createMockClassList() {
  const classes = new Set()
  return {
    add(...names) {
      for (const name of names) classes.add(name)
    },
    remove(...names) {
      for (const name of names) classes.delete(name)
    },
    toggle(name, force) {
      if (force === undefined) {
        if (classes.has(name)) {
          classes.delete(name)
          return false
        }
        classes.add(name)
        return true
      }
      if (force) {
        classes.add(name)
        return true
      }
      classes.delete(name)
      return false
    },
    contains(name) {
      return classes.has(name)
    },
    toArray() {
      return [...classes]
    },
  }
}

class MockDomNode {
  constructor(tagName) {
    this.nodeName = tagName.toUpperCase()
    this.tagName = this.nodeName
    this.style = {}
    this.children = []
    this.parentNode = null
    this.listeners = new Map()
    this.attributes = new Map()
    this.classList = createMockClassList()
    this._className = ''
    this.value = ''
    this.placeholder = ''
    this.textContent = ''
    this.type = ''
    this.enterKeyHint = ''
    this.selectionStart = 0
    this.selectionEnd = 0
    this.focusCount = 0
    this.blurCount = 0
  }

  get className() {
    return this._className
  }

  set className(value) {
    this._className = value
    for (const token of String(value).split(/\s+/).filter(Boolean)) {
      this.classList.add(token)
    }
  }

  appendChild(child) {
    if (child.parentNode && child.parentNode !== this) {
      child.parentNode.removeChild(child)
    }
    if (!this.children.includes(child)) {
      this.children.push(child)
    }
    child.parentNode = this
    return child
  }

  insertBefore(newNode, referenceNode) {
    if (newNode.parentNode && newNode.parentNode !== this) {
      newNode.parentNode.removeChild(newNode)
    }
    const existingIndex = this.children.indexOf(newNode)
    if (existingIndex >= 0) {
      this.children.splice(existingIndex, 1)
    }
    if (referenceNode == null) {
      this.children.push(newNode)
    } else {
      const idx = this.children.indexOf(referenceNode)
      if (idx < 0) {
        this.children.push(newNode)
      } else {
        this.children.splice(idx, 0, newNode)
      }
    }
    newNode.parentNode = this
    return newNode
  }

  removeChild(child) {
    const idx = this.children.indexOf(child)
    if (idx < 0) {
      throw new Error(`Node not found in removeChild: ${child?.nodeName}`)
    }
    this.children.splice(idx, 1)
    child.parentNode = null
    return child
  }

  contains(node) {
    if (node === this) return true
    for (const child of this.children) {
      if (child === node || child.contains(node)) {
        return true
      }
    }
    return false
  }

  addEventListener(type, listener) {
    let list = this.listeners.get(type)
    if (!list) {
      list = []
      this.listeners.set(type, list)
    }
    if (!list.includes(listener)) {
      list.push(listener)
    }
  }

  removeEventListener(type, listener) {
    const list = this.listeners.get(type)
    if (!list) return
    const idx = list.indexOf(listener)
    if (idx >= 0) {
      list.splice(idx, 1)
    }
  }

  dispatchEvent(type, event = {}) {
    const list = [...(this.listeners.get(type) ?? [])]
    const ev = {
      type,
      target: this,
      preventDefault() {
        this.defaultPrevented = true
      },
      defaultPrevented: false,
      ...event,
    }
    for (const listener of list) {
      listener(ev)
    }
    return ev
  }

  setAttribute(key, value) {
    this.attributes.set(key, String(value))
  }

  removeAttribute(key) {
    this.attributes.delete(key)
  }

  setSelectionRange(start, end) {
    this.selectionStart = start
    this.selectionEnd = end
  }

  focus() {
    this.focusCount += 1
    this.dispatchEvent('focus')
  }

  blur() {
    this.blurCount += 1
    this.dispatchEvent('blur')
  }

  select() {}
}

function createVisualViewport({ offsetLeft = 0, offsetTop = 0, width = 390, height = 420 } = {}) {
  const listeners = new Map()
  return {
    offsetLeft,
    offsetTop,
    width,
    height,
    addEventListener(type, listener) {
      let list = listeners.get(type)
      if (!list) {
        list = []
        listeners.set(type, list)
      }
      if (!list.includes(listener)) {
        list.push(listener)
      }
    },
    removeEventListener(type, listener) {
      const list = listeners.get(type)
      if (!list) return
      const idx = list.indexOf(listener)
      if (idx >= 0) {
        list.splice(idx, 1)
      }
    },
    emit(type) {
      for (const listener of [...(listeners.get(type) ?? [])]) {
        listener({ type, target: this })
      }
    },
    listenerCount(type) {
      return (listeners.get(type) ?? []).length
    },
  }
}

async function createUiTextInputEnv({
  isPc = false,
  canvasRect = { left: 0, top: 0, width: 390, height: 844 },
  stageSize = { stageWidth: 540, stageHeight: 1168 },
  visualViewport = createVisualViewport({ offsetLeft: 0, offsetTop: 0, width: 390, height: 420 }),
  confirmText = '确定',
  hasApkInject = false,
} = {}) {
  const container = new MockDomNode('div')
  container.style.pointerEvents = 'none'
  let worldVisible = true
  let worldAlpha = 1
  let scrollCount = 0

  class MockUiContainerBase {
    constructor() {
      this._children = []
      this._events = new Map()
      this._eventListeners = new Map()
      this._eventAgent = {
        addAutoEnterFrameListener: (cb, thisObj) => this._register('enterFrame', cb, thisObj),
        addUiCommonEventListener: (type, cb, thisObj) => this._register(type, cb, thisObj),
        addPointerEventListener: (type, cb, thisObj) => this._register(type, cb, thisObj),
      }
      this._manualWidth = undefined
      this._manualHeight = undefined
      this._x = 0
      this._y = 0
    }
    _register(type, cb, thisObj) {
      let list = this._eventListeners.get(type)
      if (!list) {
        list = []
        this._eventListeners.set(type, list)
      }
      list.push({ cb, thisObj })
    }
    emitLifecycle(type) {
      for (const { cb, thisObj } of [...(this._eventListeners.get(type) ?? [])]) {
        cb.call(thisObj)
      }
    }
    getEventAgent() {
      return this._eventAgent
    }
    addChild(child) {
      this._children.push(child)
      return child
    }
    setMouseStyle() {}
    setIsTouchEnabled() {}
    setUnscaledManualWidth(w) {
      if (this._manualWidth === w) return false
      this._manualWidth = w
      return true
    }
    getUnscaledManualWidth() {
      return this._manualWidth
    }
    setUnscaledManualHeight(h) {
      if (this._manualHeight === h) return false
      this._manualHeight = h
      return true
    }
    getUnscaledManualHeight() {
      return this._manualHeight
    }
    applySizeFromSizerInfo(w, h) {
      this._manualWidth = w
      this._manualHeight = h
      return true
    }
    setX(x) { this._x = x }
    setY(y) { this._y = y }
    setScaleX() {}
    setScaleY() {}
    setAnchorOffsetX() {}
    setAnchorOffsetY() {}
    setAlpha() {}
    setIsVisible() {}
    setRotationInDegree() {}
    _checkAndAddAutoSizerInfo() {}
    localToGlobal(x, y) {
      return { x: this._x + x, y: this._y + y }
    }
    dispatchEventWith(type, _bubbles, data) {
      let list = this._events.get(type)
      if (!list) {
        list = []
        this._events.set(type, list)
      }
      list.push(data)
    }
  }

  class MockUiLabel {
    constructor() {
      this._text = ''
      this._fontFamily = 'Arial'
      this._fontSize = 20
      this._textColor = 0xffffff
      this._isItalic = false
      this._isBold = false
      this._lineSpacing = 0
      this._strokeWidth = 0
      this._strokeColor = 0
      this._hAlign = 0
      this._vAlign = 0
      this._visible = true
      this._matrix = {
        equals: () => true,
        clone() {
          return { scale() {}, equals: () => true }
        },
      }
    }
    setIsVisible(v) { this._visible = v }
    getIsVisible() { return this._visible }
    getText() { return this._text }
    setText(t) { this._text = t }
    getFontFamily() { return this._fontFamily }
    setFontFamily(f) { this._fontFamily = f }
    getFontSize() { return this._fontSize }
    setFontSize(s) { this._fontSize = s }
    getTextColor() { return this._textColor }
    setTextColor(c) { this._textColor = c }
    getIsItalic() { return this._isItalic }
    setIsItalic(v) { this._isItalic = v }
    getIsBold() { return this._isBold }
    setIsBold(v) { this._isBold = v }
    getLineSpacing() { return this._lineSpacing }
    setLineSpacing(s) { this._lineSpacing = s }
    getStrokeWidth() { return this._strokeWidth }
    setStrokeWidth(w) { this._strokeWidth = w }
    getStrokeColor() { return this._strokeColor }
    setStrokeColor(c) { this._strokeColor = c }
    getHorizontalAlign() { return this._hAlign }
    setHorizontalAlign(a) { this._hAlign = a }
    getVerticalAlign() { return this._vAlign }
    setVerticalAlign(a) { this._vAlign = a }
    setUnscaledManualWidth() {}
    setAutoShrinkWidth() {}
    setUnscaledManualHeight() {}
    setAutoShrinkHeight() {}
    $getConcatenatedMatrix() { return this._matrix }
  }

  const dependencies = {
    Stages_StageManager: {
      getCanvasBoundingClientRect: () => ({ ...canvasRect }),
      getStage: () => ({ ...stageSize }),
    },
    Helpers_Misc: {
      getExisted: v => v,
      newError: msg => new Error(msg),
    },
    Helpers_Compatibility: { isPc },
    Helpers_PointerInput: {
      MouseStyleType: { Text: 'text' },
      PointerEventType: { Tap: 'tap' },
    },
    Lang_TextType: {
      TextType: { B0026: 1026 },
    },
    Lang_Utils: {
      getText: id => (id === 1026 ? confirmText : `text_${id}`),
    },
    Ui_Types_UiCommonEventType: {
      UiCommonEventType: {
        AddedToStage: 'addedToStage',
        RemovedFromStage: 'removedFromStage',
      },
    },
    Ui_Components_UiContainerBase: {
      UiContainerBase: MockUiContainerBase,
    },
    Ui_Types_UiHorizontalAlign: {
      UiHorizontalAlign: { Left: 0, Center: 1, Right: 2 },
    },
    Ui_Types_UiInputEventType: {
      UiInputEventType: {
        KeyDown: 'KeyDown',
        KeyUp: 'KeyUp',
        KeyInput: 'KeyInput',
        FocusIn: 'FocusIn',
        FocusOut: 'FocusOut',
      },
    },
    Ui_Components_UiLabel: {
      UiLabel: MockUiLabel,
    },
    Ui_Types_UiVerticalAlign: {
      UiVerticalAlign: { Top: 0, Middle: 1, Bottom: 2 },
    },
    Ui_Utils_UiSizerHelpers: {
      loadSizerOptions() {},
      checkAndAddAutoSizerInfo() {},
    },
    Ui_Utils_UiSkinHelpers: {
      getRevisedAttrValue: () => ({ needChange: false, value: undefined }),
    },
    Ui_Utils_UiHelpers: {
      getWorldVisible: () => worldVisible,
      getWorldAlpha: () => worldAlpha,
    },
    Helpers_AppEnv: {
      getApkBridge: () => (hasApkInject ? {} : null),
    },
    Stages_DomHost: {
      getTextInputContainer: () => container,
    },
  }

  const documentObj = {
    activeElement: undefined,
    createElement(tag) {
      return new MockDomNode(tag)
    },
  }
  const context = vm.createContext({
    scrollX: 0,
    scrollY: 0,
    scrollTo() {
      scrollCount += 1
    },
    visualViewport,
    document: documentObj,
  })
  vm.runInContext('globalThis.window = globalThis', context)

  const internal = new vm.SyntheticModule(Object.keys(dependencies), function () {
    for (const [name, value] of Object.entries(dependencies)) {
      this.setExport(name, value)
    }
  }, { context })

  const uiTextInputModule = new vm.SourceTextModule(
    sourceFor(new URL('../src/ui/components/UiTextInput.ts', import.meta.url)),
    { context },
  )
  await uiTextInputModule.link(() => internal)
  await uiTextInputModule.evaluate()

  return {
    UiTextInput: uiTextInputModule.namespace.UiTextInput,
    calculateMobileInputCardLayout: uiTextInputModule.namespace.calculateMobileInputCardLayout,
    hasActiveFocusedInput: uiTextInputModule.namespace.hasActiveFocusedInput,
    blurActiveInput: uiTextInputModule.namespace.blurActiveInput,
    container,
    visualViewport,
    setActiveElement(el) { documentObj.activeElement = el },
    setWorldVisible(v) { worldVisible = v },
    setWorldAlpha(a) { worldAlpha = a },
    setCanvasRect(r) { canvasRect = r },
    getScrollCount() { return scrollCount },
  }
}

test('index.html defines mobile backdrop and modal input card styles', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  assert.match(html, /#TextInputContainer\.tw-mobile-input-active/)
  assert.match(html, /rgba\(0,\s*0,\s*0,\s*0\.65\)/)
  assert.match(html, /\.tw-mobile-input-card/)
  assert.match(html, /\.tw-mobile-input-field/)
  assert.match(html, /\.tw-mobile-input-footer/)
  assert.match(html, /\.tw-mobile-input-counter/)
  assert.match(html, /\.tw-mobile-input-confirm-btn/)
})

test('calculateMobileInputCardLayout positions single-line, multiline, tight landscape, offset visualViewport, and tablet widths cleanly', async () => {
  const { calculateMobileInputCardLayout } = await createUiTextInputEnv()

  const portraitSingle = calculateMobileInputCardLayout({ left: 0, top: 0, width: 390, height: 420 }, false)
  assert.equal(portraitSingle.cardWidth, 327)
  assert.equal(portraitSingle.cardLeft, 31)
  assert.equal(portraitSingle.fieldHeight, 38)
  assert.equal(portraitSingle.cardTop, 160)

  const portraitMulti = calculateMobileInputCardLayout({ left: 0, top: 0, width: 390, height: 420 }, true)
  assert.equal(portraitMulti.fieldHeight, 220)
  assert.equal(portraitMulti.cardTop, 69)

  const tightLandscape = calculateMobileInputCardLayout({ left: 0, top: 0, width: 844, height: 150 }, true)
  assert.equal(tightLandscape.cardWidth, 560)
  assert.equal(tightLandscape.fieldHeight, 72)
  assert.ok(tightLandscape.cardTop >= 4)

  const offsetSafari = calculateMobileInputCardLayout({ left: 10, top: 44, width: 390, height: 320 }, false)
  assert.equal(offsetSafari.cardLeft, 41)
  assert.equal(offsetSafari.cardTop, 44 + 110)

  const wideTablet = calculateMobileInputCardLayout({ left: 0, top: 0, width: 1024, height: 768 }, false)
  assert.equal(wideTablet.cardWidth, 560)
})

test('mobile UiTextInput activates backdrop, dismisses IME on backdrop tap without closing card, and closes on Confirm', async () => {
  const env = await createUiTextInputEnv({ isPc: false, confirmText: 'Confirm' })
  const input = new env.UiTextInput()
  input.setMaxLength(10)
  input.setText('hello')
  input.emitLifecycle('addedToStage')

  input.focus()

  assert.equal(env.container.style.pointerEvents, 'auto')
  assert.equal(env.container.classList.contains('tw-mobile-input-active'), true)
  assert.equal(env.container.children.length, 1)
  assert.equal((input._events.get('FocusIn') ?? []).length, 1)
  assert.equal((input._events.get('FocusOut') ?? []).length, 0)

  const card = env.container.children[0]
  assert.equal(card.classList.contains('tw-mobile-input-card'), true)
  assert.equal(card.style.display, 'flex')

  const field = card.children[0]
  const footer = card.children[1]
  const counter = footer.children[0]
  const confirmBtn = footer.children[1]

  assert.equal(field.nodeName, 'INPUT')
  assert.equal(field.classList.contains('tw-mobile-input-field'), true)
  assert.equal(field.enterKeyHint, 'done')
  assert.equal(field.style.fontSize, '16px')
  assert.equal(counter.textContent, '5 / 10')
  assert.equal(counter.classList.contains('is-limit'), false)
  assert.equal(confirmBtn.textContent, 'Confirm')

  // Typing updates counter and limit highlight
  field.value = '0123456789'
  field.dispatchEvent('input')
  assert.equal(counter.textContent, '10 / 10')
  assert.equal(counter.classList.contains('is-limit'), true)

  // Clearing maxLength hides counter
  input.setMaxLength(undefined)
  assert.equal(counter.style.display, 'none')
  assert.equal(counter.textContent, '')

  // Pointerdown & mousedown inside card do not blur IME; mousedown inside card prevents default
  const blurBeforeCardTap = field.blurCount
  const cardMouseDown = env.container.dispatchEvent('mousedown', { target: confirmBtn })
  assert.equal(cardMouseDown.defaultPrevented, true)
  env.container.dispatchEvent('pointerdown', { target: counter })
  assert.equal(field.blurCount, blurBeforeCardTap)
  assert.equal(env.container.classList.contains('tw-mobile-input-active'), true)
  assert.equal(card.style.display, 'flex')

  // Mousedown & pointerdown on backdrop only dismiss IME (blur DOM field), keeping card and backdrop open
  const backdropMouseDown = env.container.dispatchEvent('mousedown', { target: env.container })
  assert.equal(backdropMouseDown.defaultPrevented, false)
  env.container.dispatchEvent('pointerdown', { target: env.container })
  assert.equal(field.blurCount, blurBeforeCardTap + 1)
  assert.equal(env.container.style.pointerEvents, 'auto')
  assert.equal(env.container.classList.contains('tw-mobile-input-active'), true)
  assert.equal(card.style.display, 'flex')
  assert.equal(env.visualViewport.listenerCount('resize'), 1)
  assert.equal(env.visualViewport.listenerCount('scroll'), 1)
  assert.equal((input._events.get('FocusOut') ?? []).length, 0)

  // Re-tapping input field re-opens IME without dispatching a duplicate FocusIn
  field.focus()
  assert.equal((input._events.get('FocusIn') ?? []).length, 1)

  // Clicking Confirm after DOM input was already blurred closes card & backdrop, syncs label, and emits FocusOut once
  env.container.dispatchEvent('pointerdown', { target: env.container })
  assert.equal(field.blurCount, blurBeforeCardTap + 2)
  confirmBtn.dispatchEvent('click')
  assert.equal(env.container.style.pointerEvents, 'none')
  assert.equal(env.container.classList.contains('tw-mobile-input-active'), false)
  assert.equal(card.style.display, 'none')
  assert.equal(env.visualViewport.listenerCount('resize'), 0)
  assert.equal(env.visualViewport.listenerCount('scroll'), 0)
  assert.equal(input._children[0].getText(), '0123456789')
  assert.equal((input._events.get('FocusOut') ?? []).length, 1)

  // Focus again and confirm directly while DOM input is still focused
  input.focus()
  assert.equal((input._events.get('FocusIn') ?? []).length, 2)
  assert.equal(env.container.classList.contains('tw-mobile-input-active'), true)
  const blurBeforeConfirm = field.blurCount
  confirmBtn.dispatchEvent('click')
  assert.equal(field.blurCount, blurBeforeConfirm + 1)
  assert.equal(env.container.style.pointerEvents, 'none')
  assert.equal(env.container.classList.contains('tw-mobile-input-active'), false)
  assert.equal(card.style.display, 'none')
  assert.equal((input._events.get('FocusOut') ?? []).length, 2)
})

test('mobile Enter key blurs single-line non-composing input, ignores IME composition and multiline textarea', async () => {
  const env = await createUiTextInputEnv({ isPc: false })
  const input = new env.UiTextInput()
  input.emitLifecycle('addedToStage')
  input.focus()

  const card = env.container.children[0]
  const field = card.children[0]

  // IME composing Enter should not blur
  const composingEvent = field.dispatchEvent('keydown', { key: 'Enter', isComposing: true, keyCode: 229 })
  assert.equal(composingEvent.defaultPrevented, false)
  assert.equal(env.container.classList.contains('tw-mobile-input-active'), true)

  // Non-composing Enter on single-line blurs and prevents default
  const enterEvent = field.dispatchEvent('keydown', { key: 'Enter', isComposing: false, keyCode: 13 })
  assert.equal(enterEvent.defaultPrevented, true)
  assert.equal(env.container.classList.contains('tw-mobile-input-active'), false)

  // Multiline textarea keeps Enter for newlines
  input.setIsMultiline(true)
  input.focus()
  const textarea = card.children[0]
  assert.equal(textarea.nodeName, 'TEXTAREA')
  const multiEnterEvent = textarea.dispatchEvent('keydown', { key: 'Enter', isComposing: false, keyCode: 13 })
  assert.equal(multiEnterEvent.defaultPrevented, false)
  assert.equal(env.container.classList.contains('tw-mobile-input-active'), true)
})

test('switching focus between mobile inputs closes previous card and keeps backdrop active for new input', async () => {
  const env = await createUiTextInputEnv({ isPc: false })
  const inputA = new env.UiTextInput()
  const inputB = new env.UiTextInput()
  inputA.emitLifecycle('addedToStage')
  inputB.emitLifecycle('addedToStage')

  inputA.focus()
  const cardA = env.container.children[0]
  const fieldA = cardA.children[0]
  assert.equal(env.container.classList.contains('tw-mobile-input-active'), true)
  assert.equal(cardA.style.display, 'flex')

  // Focus B closes A's card (emitting FocusOut on A) and keeps backdrop active for B
  inputB.focus()
  const cardB = env.container.children[1]
  assert.equal(cardA.style.display, 'none')
  assert.equal(cardB.style.display, 'flex')
  assert.equal((inputA._events.get('FocusOut') ?? []).length, 1)
  assert.equal((inputB._events.get('FocusIn') ?? []).length, 1)
  assert.equal(env.container.classList.contains('tw-mobile-input-active'), true)
  assert.equal(env.container.style.pointerEvents, 'auto')

  // Late blur from A must not clear B's active backdrop
  fieldA.dispatchEvent('blur')
  assert.equal(cardB.style.display, 'flex')
  assert.equal(env.container.classList.contains('tw-mobile-input-active'), true)
  assert.equal(env.container.style.pointerEvents, 'auto')

  // Blurring B clears it
  inputB.blur()
  assert.equal(cardB.style.display, 'none')
  assert.equal((inputB._events.get('FocusOut') ?? []).length, 1)
  assert.equal(env.container.classList.contains('tw-mobile-input-active'), false)
  assert.equal(env.container.style.pointerEvents, 'none')
})

test('becoming invisible while focused automatically blurs and clears backdrop', async () => {
  const env = await createUiTextInputEnv({ isPc: false })
  const input = new env.UiTextInput()
  input.emitLifecycle('addedToStage')
  input.focus()

  assert.equal(env.container.classList.contains('tw-mobile-input-active'), true)
  env.setWorldVisible(false)
  input.emitLifecycle('enterFrame')

  assert.equal(env.container.classList.contains('tw-mobile-input-active'), false)
  assert.equal(env.container.style.pointerEvents, 'none')
  assert.equal(env.container.children[0].style.display, 'none')
})

test('visualViewport resize updates mobile card layout, while TW_APK_INJECT uses APK height multipliers', async () => {
  const webEnv = await createUiTextInputEnv({
    isPc: false,
    visualViewport: createVisualViewport({ offsetLeft: 0, offsetTop: 0, width: 390, height: 600 }),
  })
  const webInput = new webEnv.UiTextInput()
  webInput.emitLifecycle('addedToStage')
  webInput.focus()

  const webCard = webEnv.container.children[0]
  const initialTop = webCard.style.top
  assert.equal(webEnv.visualViewport.listenerCount('resize'), 1)

  // Soft keyboard shrinks visualViewport height
  webEnv.visualViewport.height = 300
  webEnv.visualViewport.offsetTop = 20
  webEnv.visualViewport.emit('resize')
  assert.notEqual(webCard.style.top, initialTop)
  assert.equal(webCard.style.top, '120px')

  const apkEnv = await createUiTextInputEnv({
    isPc: false,
    hasApkInject: true,
    canvasRect: { left: 0, top: 0, width: 960, height: 540 },
    stageSize: { stageWidth: 960, stageHeight: 540 },
  })
  const apkInput = new apkEnv.UiTextInput()
  apkInput.setIsMultiline(true)
  apkInput.emitLifecycle('addedToStage')
  apkInput.focus()

  const apkCard = apkEnv.container.children[0]
  const apkField = apkCard.children[0]
  // 540 * 0.3 = 162 -> fieldHeight = floor(162 * 0.55) = 89, maxAvailable = 162 - 16 - 62 = 84 => clamped to 84
  assert.equal(apkField.style.height, '84px')
  assert.equal(apkCard.style.top, '8px')
  assert.equal(apkEnv.visualViewport.listenerCount('resize'), 0)
})

test('PC UiTextInput preserves in-place DOM input and blurs on backdrop tap without mobile card or backdrop class', async () => {
  const env = await createUiTextInputEnv({
    isPc: true,
    canvasRect: { left: 10, top: 20, width: 960, height: 540 },
    stageSize: { stageWidth: 960, stageHeight: 540 },
  })
  const input = new env.UiTextInput()
  input.emitLifecycle('addedToStage')
  input.focus()

  assert.equal(env.container.style.pointerEvents, 'auto')
  assert.equal(env.container.classList.contains('tw-mobile-input-active'), false)
  assert.equal(env.container.children.length, 1)
  assert.equal(env.container.children[0].nodeName, 'INPUT')
  assert.equal(env.container.children[0].classList.contains('tw-mobile-input-field'), false)
  assert.equal((input._events.get('FocusIn') ?? []).length, 1)

  env.container.dispatchEvent('pointerdown', { target: env.container })
  assert.equal(env.container.style.pointerEvents, 'none')
  assert.equal(env.container.children[0].style.display, 'none')
  assert.equal((input._events.get('FocusOut') ?? []).length, 1)
})

test('hasActiveFocusedInput and blurActiveInput cleanly deactivate mobile and PC inputs idempotently', async () => {
  // Mobile path
  const mobileEnv = await createUiTextInputEnv({ isPc: false })
  assert.equal(mobileEnv.hasActiveFocusedInput(), false)
  assert.equal(mobileEnv.blurActiveInput(), false)

  const mobileInput = new mobileEnv.UiTextInput()
  mobileInput.setText('abc')
  mobileInput.emitLifecycle('addedToStage')
  mobileInput.focus()

  const mobileCard = mobileEnv.container.children[0]
  const mobileField = mobileCard.children[0]
  mobileField.value = 'mobile-edited'
  mobileField.dispatchEvent('input')
  mobileEnv.setActiveElement(mobileField)

  assert.equal(mobileEnv.hasActiveFocusedInput(), true)
  assert.equal(mobileEnv.container.style.pointerEvents, 'auto')
  assert.equal(mobileEnv.container.classList.contains('tw-mobile-input-active'), true)
  assert.equal(mobileEnv.visualViewport.listenerCount('resize'), 1)
  assert.equal(mobileEnv.visualViewport.listenerCount('scroll'), 1)

  const mobileBlurBefore = mobileField.blurCount
  assert.equal(mobileEnv.blurActiveInput(), true)
  assert.equal(mobileField.blurCount, mobileBlurBefore + 1)
  assert.equal(mobileEnv.hasActiveFocusedInput(), false)
  assert.equal(mobileEnv.container.style.pointerEvents, 'none')
  assert.equal(mobileEnv.container.classList.contains('tw-mobile-input-active'), false)
  assert.equal(mobileCard.style.display, 'none')
  assert.equal(mobileEnv.visualViewport.listenerCount('resize'), 0)
  assert.equal(mobileEnv.visualViewport.listenerCount('scroll'), 0)
  assert.equal(mobileInput._children[0].getText(), 'mobile-edited')
  assert.equal(mobileInput._children[0].getIsVisible(), true)
  assert.equal((mobileInput._events.get('FocusOut') ?? []).length, 1)

  // Calling again when idle is an idempotent no-op
  assert.equal(mobileEnv.blurActiveInput(), false)
  assert.equal((mobileInput._events.get('FocusOut') ?? []).length, 1)

  // PC path
  const pcEnv = await createUiTextInputEnv({
    isPc: true,
    canvasRect: { left: 10, top: 20, width: 960, height: 540 },
    stageSize: { stageWidth: 960, stageHeight: 540 },
  })
  assert.equal(pcEnv.hasActiveFocusedInput(), false)
  assert.equal(pcEnv.blurActiveInput(), false)

  const pcInput = new pcEnv.UiTextInput()
  pcInput.emitLifecycle('addedToStage')
  pcInput.focus()
  const pcField = pcEnv.container.children[0]
  pcEnv.setActiveElement(pcField)

  assert.equal(pcEnv.hasActiveFocusedInput(), true)
  assert.equal(pcEnv.container.style.pointerEvents, 'auto')

  const pcBlurBefore = pcField.blurCount
  assert.equal(pcEnv.blurActiveInput(), true)
  assert.equal(pcField.blurCount, pcBlurBefore + 1)
  assert.equal(pcEnv.hasActiveFocusedInput(), false)
  assert.equal(pcEnv.container.style.pointerEvents, 'none')
  assert.equal(pcField.style.display, 'none')
  assert.equal(pcInput._children[0].getIsVisible(), true)
  assert.equal((pcInput._events.get('FocusOut') ?? []).length, 1)

  assert.equal(pcEnv.blurActiveInput(), false)
  assert.equal((pcInput._events.get('FocusOut') ?? []).length, 1)
})

test('blur() preserves focus on another activeElement (React input) while still blurring when activeElement is self or null', async () => {
  const env = await createUiTextInputEnv({ isPc: false })
  const input = new env.UiTextInput()
  input.emitLifecycle('addedToStage')
  input.focus()

  const card = env.container.children[0]
  const field = card.children[0]
  const reactInput = new MockDomNode('input')

  // Simulate focus already moved to a React input inside #tw-ui-root / #tw-modal-root
  env.setActiveElement(reactInput)
  const blurCountBefore = field.blurCount
  assert.equal(env.blurActiveInput(), true)
  assert.equal(field.blurCount, blurCountBefore)
  assert.equal(env.hasActiveFocusedInput(), false)
  assert.equal(env.container.style.pointerEvents, 'none')
  assert.equal(env.container.classList.contains('tw-mobile-input-active'), false)
  assert.equal(card.style.display, 'none')
  assert.equal(env.visualViewport.listenerCount('resize'), 0)
  assert.equal(env.visualViewport.listenerCount('scroll'), 0)
  assert.equal((input._events.get('FocusOut') ?? []).length, 1)

  // When activeElement is null/undefined (mock DOM compatibility), domInput.blur() is still called
  input.focus()
  env.setActiveElement(null)
  const blurCountNullBefore = field.blurCount
  assert.equal(env.blurActiveInput(), true)
  assert.equal(field.blurCount, blurCountNullBefore + 1)

  // When activeElement is the domInput itself, domInput.blur() is called
  input.focus()
  env.setActiveElement(field)
  const blurCountSelfBefore = field.blurCount
  assert.equal(env.blurActiveInput(), true)
  assert.equal(field.blurCount, blurCountSelfBefore + 1)
})

test('blurActiveInput clears orphan #TextInputContainer pointerEvents and backdrop class when no active input exists', async () => {
  const env = await createUiTextInputEnv({ isPc: false })
  assert.equal(env.hasActiveFocusedInput(), false)

  // Orphan pointerEvents only
  env.container.style.pointerEvents = 'auto'
  assert.equal(env.blurActiveInput(), false)
  assert.equal(env.container.style.pointerEvents, 'none')
  assert.equal(env.container.classList.contains('tw-mobile-input-active'), false)

  // Orphan backdrop class only
  env.container.classList.add('tw-mobile-input-active')
  assert.equal(env.blurActiveInput(), false)
  assert.equal(env.container.style.pointerEvents, 'none')
  assert.equal(env.container.classList.contains('tw-mobile-input-active'), false)

  // Both orphan pointerEvents and backdrop class
  env.container.style.pointerEvents = 'auto'
  env.container.classList.add('tw-mobile-input-active')
  assert.equal(env.blurActiveInput(), false)
  assert.equal(env.container.style.pointerEvents, 'none')
  assert.equal(env.container.classList.contains('tw-mobile-input-active'), false)
})

test('mobile backdrop tap dismisses IME while keeping card open, and subsequent blurActiveInput closes card without stealing React focus', async () => {
  const env = await createUiTextInputEnv({ isPc: false })
  const input = new env.UiTextInput()
  input.emitLifecycle('addedToStage')
  input.focus()

  const card = env.container.children[0]
  const field = card.children[0]
  field.value = 'draft-msg'
  field.dispatchEvent('input')

  const blurBeforeBackdropTap = field.blurCount
  env.container.dispatchEvent('pointerdown', { target: env.container })
  assert.equal(field.blurCount, blurBeforeBackdropTap + 1)
  assert.equal(card.style.display, 'flex')
  assert.equal(env.hasActiveFocusedInput(), true)
  assert.equal(env.container.style.pointerEvents, 'auto')
  assert.equal(env.container.classList.contains('tw-mobile-input-active'), true)
  assert.equal((input._events.get('FocusOut') ?? []).length, 0)

  const reactInput = new MockDomNode('input')
  env.setActiveElement(reactInput)
  const blurBeforeAutoBlur = field.blurCount
  assert.equal(env.blurActiveInput(), true)
  assert.equal(field.blurCount, blurBeforeAutoBlur)
  assert.equal(env.hasActiveFocusedInput(), false)
  assert.equal(card.style.display, 'none')
  assert.equal(env.container.style.pointerEvents, 'none')
  assert.equal(env.container.classList.contains('tw-mobile-input-active'), false)
  assert.equal(env.visualViewport.listenerCount('resize'), 0)
  assert.equal(env.visualViewport.listenerCount('scroll'), 0)
  assert.equal(input._children[0].getText(), 'draft-msg')
  assert.equal(input._children[0].getIsVisible(), true)
  assert.equal((input._events.get('FocusOut') ?? []).length, 1)
})

test('PC blurActiveInput preserves React activeElement focus, mobile switch+blurActiveInput targets active input, APK blurActiveInput cleans card, and stale activeFocusedInput fallback clears container', async () => {
  // 1. PC React focus guard
  {
    const env = await createUiTextInputEnv({
      isPc: true,
      canvasRect: { left: 10, top: 20, width: 960, height: 540 },
      stageSize: { stageWidth: 960, stageHeight: 540 },
    })
    const input = new env.UiTextInput()
    input.emitLifecycle('addedToStage')
    input.focus()
    const field = env.container.children[0]
    const reactInput = new MockDomNode('input')
    env.setActiveElement(reactInput)

    const blurBefore = field.blurCount
    assert.equal(env.blurActiveInput(), true)
    assert.equal(field.blurCount, blurBefore)
    assert.equal(env.hasActiveFocusedInput(), false)
    assert.equal(env.container.style.pointerEvents, 'none')
    assert.equal(field.style.display, 'none')
    assert.equal(input._children[0].getIsVisible(), true)
    assert.equal((input._events.get('FocusOut') ?? []).length, 1)
  }

  // 2. Mobile switch (inputA -> inputB) + blurActiveInput targets active input only
  {
    const env = await createUiTextInputEnv({ isPc: false })
    const inputA = new env.UiTextInput()
    const inputB = new env.UiTextInput()
    inputA.emitLifecycle('addedToStage')
    inputB.emitLifecycle('addedToStage')

    inputA.focus()
    inputB.focus()
    assert.equal(env.hasActiveFocusedInput(), true)
    assert.equal((inputA._events.get('FocusOut') ?? []).length, 1)
    assert.equal((inputB._events.get('FocusOut') ?? []).length, 0)

    assert.equal(env.blurActiveInput(), true)
    assert.equal(env.hasActiveFocusedInput(), false)
    assert.equal((inputA._events.get('FocusOut') ?? []).length, 1)
    assert.equal((inputB._events.get('FocusOut') ?? []).length, 1)
    assert.equal(env.container.style.pointerEvents, 'none')
    assert.equal(env.container.classList.contains('tw-mobile-input-active'), false)
  }

  // 3. APK mode blurActiveInput cleans multiline card
  {
    const env = await createUiTextInputEnv({
      isPc: false,
      hasApkInject: true,
      canvasRect: { left: 0, top: 0, width: 960, height: 540 },
      stageSize: { stageWidth: 960, stageHeight: 540 },
    })
    const input = new env.UiTextInput()
    input.setIsMultiline(true)
    input.emitLifecycle('addedToStage')
    input.focus()
    const card = env.container.children[0]

    assert.equal(env.blurActiveInput(), true)
    assert.equal(env.hasActiveFocusedInput(), false)
    assert.equal(card.style.display, 'none')
    assert.equal(env.container.style.pointerEvents, 'none')
    assert.equal(env.container.classList.contains('tw-mobile-input-active'), false)
  }

  // 4. Stale _activeFocusedInput defensive fallback clears container even if _isFocused is already false
  {
    const env = await createUiTextInputEnv({ isPc: false })
    const input = new env.UiTextInput()
    input.emitLifecycle('addedToStage')
    input.focus()
    input._setIsFocused(false)

    assert.equal(env.hasActiveFocusedInput(), true)
    assert.equal(env.container.style.pointerEvents, 'auto')
    assert.equal(env.container.classList.contains('tw-mobile-input-active'), true)

    assert.equal(env.blurActiveInput(), true)
    assert.equal(env.hasActiveFocusedInput(), false)
    assert.equal(env.container.style.pointerEvents, 'none')
    assert.equal(env.container.classList.contains('tw-mobile-input-active'), false)
  }
})
