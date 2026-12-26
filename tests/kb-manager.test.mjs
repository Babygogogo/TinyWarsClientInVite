import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadModules } from './helpers/load-modules.mjs'

const internalFile = fileURLToPath(new URL('../src/internal.ts', import.meta.url))
const kbManagerFile = fileURLToPath(new URL('../src/keyboard/KbManager.ts', import.meta.url))

function createDomMock() {
  const docListeners = new Map()
  const winListeners = new Map()

  const add = (map, type, fn) => {
    const list = map.get(type) ?? []
    list.push(fn)
    map.set(type, list)
  }
  const emit = (map, type, event) => {
    for (const fn of map.get(type) ?? []) {
      fn(event)
    }
  }

  return {
    document: {
      createElement(tag) {
        if (!['video', 'source'].includes(tag)) throw new Error(`Unexpected DOM initialization: ${tag}`)
        return { setAttribute() {}, appendChild() {}, addEventListener() {} }
      },
      addEventListener(type, fn) { add(docListeners, type, fn) },
    },
    window: {
      URL,
      Number,
      addEventListener(type, fn) { add(winListeners, type, fn) },
    },
    emitKeyDown(overrides = {}) {
      let defaultPrevented = false
      const event = {
        key: 'a',
        ctrlKey: false,
        altKey: false,
        isComposing: false,
        repeat: false,
        target: null,
        preventDefault() { defaultPrevented = true },
        ...overrides,
      }
      emit(docListeners, 'keydown', event)
      return { defaultPrevented }
    },
    emitKeyUp(overrides = {}) {
      const event = {
        key: 'a',
        isComposing: false,
        target: null,
        ...overrides,
      }
      emit(docListeners, 'keyup', event)
    },
    emitBlur() {
      emit(winListeners, 'blur', {})
    },
    listenerCounts() {
      return {
        keydown: (docListeners.get('keydown') ?? []).length,
        keyup: (docListeners.get('keyup') ?? []).length,
        blur: (winListeners.get('blur') ?? []).length,
      }
    },
  }
}

async function setupKbManagerWithDom() {
  const dom = createDomMock()
  const load = await loadModules(internalFile, {
    DOMRect: class DOMRect {},
    document: dom.document,
    window: dom.window,
  })
  const internal = await load(internalFile)
  const kb = await load(kbManagerFile)
  kb.init()
  return { kb, KeyCode: internal.Keyboard_KbTypes.KeyCode, dom }
}

test('KbManager.init() is safe in pure Node VM without addEventListener', async () => {
  const load = await loadModules(internalFile, {
    DOMRect: class DOMRect {},
    document: {
      createElement(tag) {
        if (!['video', 'source'].includes(tag)) throw new Error(`Unexpected DOM initialization: ${tag}`)
        return { setAttribute() {}, appendChild() {}, addEventListener() {} }
      },
    },
    window: { URL, Number },
  })
  const kb = await load(kbManagerFile)
  assert.doesNotThrow(() => kb.init())
  assert.equal(kb.isBlocked(), false)
})

test('KbManager.init() is idempotent and registers keydown, keyup, and blur once', async () => {
  const { kb, dom } = await setupKbManagerWithDom()
  kb.init()
  assert.deepEqual(dom.listenerCounts(), { keydown: 1, keyup: 1, blur: 1 })
})

test('KbManager skips editable targets for preventDefault and listener dispatch', async () => {
  const { kb, KeyCode, dom } = await setupKbManagerWithDom()
  const received = []
  kb.addListener(data => received.push(data), null)

  for (const target of [
    { tagName: 'INPUT' },
    { tagName: 'input' },
    { tagName: 'TEXTAREA' },
    { tagName: 'SELECT' },
    { tagName: 'DIV', isContentEditable: true },
  ]) {
    const resCtrlS = dom.emitKeyDown({ key: 's', ctrlKey: true, target })
    assert.equal(resCtrlS.defaultPrevented, false)
    const resAltSpace = dom.emitKeyDown({ key: ' ', altKey: true, target })
    assert.equal(resAltSpace.defaultPrevented, false)
    dom.emitKeyUp({ key: 's', target })
    assert.equal(received.length, 0)
  }

  // Non-editable target still prevents default and dispatches.
  const divTarget = { tagName: 'DIV', isContentEditable: false }
  const resCtrlS = dom.emitKeyDown({ key: 's', ctrlKey: true, target: divTarget })
  assert.equal(resCtrlS.defaultPrevented, true)
  assert.equal(received.length, 1)
  assert.equal(received[0].newKeys.has(KeyCode.S), true)

  const resAltSpace = dom.emitKeyDown({ key: ' ', altKey: true, target: null })
  assert.equal(resAltSpace.defaultPrevented, true)
  assert.equal(received.length, 2)
  assert.equal(received[1].newKeys.has(KeyCode.Whitespace), true)
})

test('KbManager ignores IME composing events and key === "Process"', async () => {
  const { kb, dom } = await setupKbManagerWithDom()
  const received = []
  kb.addListener(data => received.push(data), null)

  assert.equal(dom.emitKeyDown({ key: 's', ctrlKey: true, isComposing: true }).defaultPrevented, false)
  assert.equal(dom.emitKeyDown({ key: 'Process', ctrlKey: true }).defaultPrevented, false)
  dom.emitKeyUp({ key: 'a', isComposing: true })
  dom.emitKeyUp({ key: 'Process' })
  assert.equal(received.length, 0)
})

test('KbManager clears held keys on window.blur', async () => {
  const { kb, KeyCode, dom } = await setupKbManagerWithDom()
  const snapshots = []
  kb.addListener(data => snapshots.push(data), null)

  dom.emitKeyDown({ key: 'w' })
  assert.equal(snapshots[0].allKeys.has(KeyCode.W), true)

  dom.emitBlur()
  dom.emitKeyDown({ key: 'd' })
  assert.equal(snapshots[1].allKeys.has(KeyCode.W), false)
  assert.equal(snapshots[1].allKeys.has(KeyCode.D), true)
})

test('KbManager pushBlocker/isBlocked supports nesting, idempotent release, and prevents stuck keys', async () => {
  const { kb, KeyCode, dom } = await setupKbManagerWithDom()
  const snapshots = []
  kb.addListener(data => snapshots.push(data), null)

  assert.equal(kb.isBlocked(), false)

  // Press A before opening a modal blocker.
  dom.emitKeyDown({ key: 'a' })
  assert.equal(snapshots.length, 1)
  assert.equal(snapshots[0].allKeys.has(KeyCode.A), true)

  const releaseOuter = kb.pushBlocker()
  const releaseInner = kb.pushBlocker()
  assert.equal(kb.isBlocked(), true)

  // KeyDown is blocked and does not call preventDefault.
  const res = dom.emitKeyDown({ key: 's', ctrlKey: true })
  assert.equal(res.defaultPrevented, false)
  assert.equal(snapshots.length, 1)

  // KeyUp clears A from held keys without dispatching listeners while blocked.
  dom.emitKeyUp({ key: 'a' })
  assert.equal(snapshots.length, 1)

  // Releasing inner twice is idempotent and must not unblock outer.
  releaseInner()
  releaseInner()
  assert.equal(kb.isBlocked(), true)

  releaseOuter()
  releaseOuter()
  assert.equal(kb.isBlocked(), false)

  // After unblocking, A should no longer be stuck in allKeys.
  dom.emitKeyDown({ key: 'd' })
  assert.equal(snapshots.length, 2)
  assert.equal(snapshots[1].allKeys.has(KeyCode.A), false)
  assert.equal(snapshots[1].allKeys.has(KeyCode.D), true)
})

test('KbManager.addListener returns an unsubscribe function while deleteListener remains compatible', async () => {
  const { kb, KeyCode, dom } = await setupKbManagerWithDom()
  const callsA = []
  const callsB = []
  const ownerB = {}

  const unsubscribeA = kb.addListener(data => callsA.push(data), null)
  const onKeyB = function (data) {
    assert.equal(this, ownerB)
    callsB.push(data)
  }
  kb.addListener(onKeyB, ownerB)

  dom.emitKeyDown({ key: 'a' })
  assert.equal(callsA.length, 1)
  assert.equal(callsB.length, 1)
  assert.equal(callsA[0].newKeys.has(KeyCode.A), true)

  unsubscribeA()
  unsubscribeA()
  dom.emitKeyDown({ key: 'b' })
  assert.equal(callsA.length, 1)
  assert.equal(callsB.length, 2)

  kb.deleteListener(onKeyB, ownerB)
  dom.emitKeyDown({ key: 'c' })
  assert.equal(callsB.length, 2)
})

test('KbManager ignores repeat keydown when key is not held, but dispatches repeat when already held', async () => {
  const { kb, KeyCode, dom } = await setupKbManagerWithDom()
  const snapshots = []
  kb.addListener(data => snapshots.push(data), null)

  // Repeat for a key never pressed down here (e.g. after editable target skipped initial press, blur, or blocker release)
  dom.emitKeyDown({ key: 'Enter', repeat: true })
  assert.equal(snapshots.length, 0)

  // Initial press while editable target is focused, then repeat after focus leaves
  dom.emitKeyDown({ key: 'Enter', target: { tagName: 'INPUT' } })
  dom.emitKeyDown({ key: 'Enter', repeat: true })
  assert.equal(snapshots.length, 0)

  // Repeat after window.blur clears held keys
  dom.emitKeyDown({ key: 'w', repeat: false })
  assert.equal(snapshots.length, 1)
  assert.equal(snapshots[0].newKeys.has(KeyCode.W), true)
  assert.equal(snapshots[0].allKeys.has(KeyCode.W), true)

  // While W is still held, repeat continues dispatching with empty newKeys
  dom.emitKeyDown({ key: 'w', repeat: true })
  assert.equal(snapshots.length, 2)
  assert.equal(snapshots[1].newKeys.size, 0)
  assert.equal(snapshots[1].allKeys.has(KeyCode.W), true)

  // After blur clears _allKeys, subsequent repeat is ignored
  dom.emitBlur()
  dom.emitKeyDown({ key: 'w', repeat: true })
  assert.equal(snapshots.length, 2)

  // After blocker release clears nothing new, repeat for an unrecorded key is ignored
  const release = kb.pushBlocker()
  dom.emitKeyDown({ key: 'Enter', repeat: false })
  release()
  dom.emitKeyDown({ key: 'Enter', repeat: true })
  assert.equal(snapshots.length, 2)

  // Fresh non-repeat press still dispatches normally
  dom.emitKeyDown({ key: 'Enter', repeat: false })
  assert.equal(snapshots.length, 3)
  assert.equal(snapshots[2].newKeys.has(KeyCode.Enter), true)
  assert.equal(snapshots[2].allKeys.has(KeyCode.Enter), true)
  assert.equal(snapshots[2].allKeys.has(KeyCode.W), false)
})

test('KbManager respects defaultPrevented and applies graded target filtering for ARIA inputs, basic controls, and composite widgets', async () => {
  const { kb, KeyCode, dom } = await setupKbManagerWithDom()
  const received = []
  kb.addListener(data => received.push(data), null)

  // defaultPrevented events are completely ignored.
  const preventedRes = dom.emitKeyDown({ key: 's', ctrlKey: true, defaultPrevented: true })
  assert.equal(preventedRes.defaultPrevented, false)
  assert.equal(received.length, 0)

  // ARIA editable roles skip all keys and preventDefault.
  for (const role of ['textbox', 'searchbox', 'combobox', 'spinbutton']) {
    const target = { tagName: 'DIV', getAttribute: name => (name === 'role' ? role : null) }
    assert.equal(dom.emitKeyDown({ key: 's', ctrlKey: true, target }).defaultPrevented, false)
    assert.equal(dom.emitKeyDown({ key: ' ', altKey: true, target }).defaultPrevented, false)
    assert.equal(dom.emitKeyDown({ key: 'w', target }).defaultPrevented, false)
    assert.equal(received.length, 0)
  }

  // Basic interactive controls skip Enter/Space (including Alt+Space preventDefault), but allow WASD/Q/E/Escape.
  const buttonTarget = { tagName: 'BUTTON' }
  const buttonChild = { tagName: 'SPAN', parentElement: buttonTarget }
  const buttonViaClosest = {
    tagName: 'SVG',
    closest: selector => (selector.includes('button') ? {} : null),
  }
  const linkTarget = { tagName: 'A' }
  const summaryTarget = { tagName: 'SUMMARY' }
  const ariaSwitch = { tagName: 'DIV', role: 'switch' }

  for (const target of [buttonTarget, buttonChild, buttonViaClosest, linkTarget, summaryTarget, ariaSwitch]) {
    assert.equal(dom.emitKeyDown({ key: 'Enter', target }).defaultPrevented, false)
    assert.equal(dom.emitKeyDown({ key: ' ', altKey: true, target }).defaultPrevented, false)
    assert.equal(received.length, 0)
  }

  for (const key of ['w', 'a', 's', 'd', 'q', 'e', 'Escape']) {
    dom.emitKeyDown({ key, target: buttonTarget })
    dom.emitKeyUp({ key, target: buttonTarget })
  }
  assert.equal(received.filter(r => r.newKeys.size > 0).length, 7)

  // Composite interactive controls (including plain-object mocks without closest and <button role="tab">)
  // skip activation AND arrow/navigation keys, while allowing W/Escape.
  received.length = 0
  const compositeTargets = [
    { tagName: 'DIV', role: 'slider' },
    { tagName: 'BUTTON', getAttribute: name => (name === 'role' ? 'tab' : null) },
    { tagName: 'DIV', role: 'radio' },
    { tagName: 'LI', role: 'menuitem' },
    { tagName: 'DIV', role: 'option' },
    { tagName: 'UL', role: 'listbox' },
    { tagName: 'LI', role: 'treeitem' },
  ]
  for (const target of compositeTargets) {
    for (const key of ['Enter', ' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown']) {
      const res = dom.emitKeyDown({ key, altKey: key === ' ', target })
      assert.equal(res.defaultPrevented, false)
    }
    assert.equal(received.length, 0)
  }

  dom.emitKeyDown({ key: 'w', target: compositeTargets[0] })
  assert.equal(received.length, 1)
  assert.equal(received[0].newKeys.has(KeyCode.W), true)
  dom.emitKeyUp({ key: 'w', target: compositeTargets[0] })

  // KeyUp on a button still clears held Space from _allKeys to prevent stuck keys.
  received.length = 0
  dom.emitKeyDown({ key: ' ', target: null })
  assert.equal(received[0].allKeys.has(KeyCode.Whitespace), true)
  dom.emitKeyUp({ key: ' ', target: buttonTarget })
  dom.emitKeyDown({ key: 'd', target: null })
  assert.equal(received[1].allKeys.has(KeyCode.Whitespace), false)
  assert.equal(received[1].allKeys.has(KeyCode.D), true)
})
