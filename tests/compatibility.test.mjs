import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'

function createEventTarget() {
  const listeners = new Map()
  return {
    addEventListener(type, fn) {
      let list = listeners.get(type)
      if (!list) {
        list = []
        listeners.set(type, list)
      }
      list.push(fn)
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type)
      if (!list) return
      const idx = list.indexOf(fn)
      if (idx >= 0) list.splice(idx, 1)
    },
    emit(type, event = {}) {
      const list = listeners.get(type)
      if (!list) return
      for (const fn of list.slice()) {
        fn(event)
      }
    },
    getListenerCount(type) {
      return listeners.get(type)?.length ?? 0
    },
    getAllListenerTypes() {
      return Array.from(listeners.entries())
        .filter(([, list]) => list.length > 0)
        .map(([type]) => type)
    },
  }
}

function loadCompatibilityHarness({
  withWindow = true,
  hasHidden = true,
  hasPageShowHide = true,
  userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
  href = 'https://tinywars.example/game',
  initialX5Handler = undefined,
} = {}) {
  const dispatched = []
  const toasts = []
  const pushStateCalls = []

  const docTarget = createEventTarget()
  const doc = {
    title: '',
    ...(hasHidden ? { hidden: false } : {}),
    addEventListener: docTarget.addEventListener.bind(docTarget),
    removeEventListener: docTarget.removeEventListener.bind(docTarget),
  }

  const winTarget = createEventTarget()
  const browser = initialX5Handler !== undefined
    ? { execWebFn: { postX5GamePlayerMessage: initialX5Handler } }
    : undefined
  const win = {
    document: doc,
    location: { href },
    history: {
      pushState(state, title, url) {
        pushStateCalls.push({ state, title, url })
      },
    },
    ...(hasPageShowHide ? { onpageshow: null, onpagehide: null } : {}),
    ...(browser ? { browser } : {}),
    addEventListener: winTarget.addEventListener.bind(winTarget),
    removeEventListener: winTarget.removeEventListener.bind(winTarget),
  }

  const internalMock = {
    Lang_TextType: {
      TextType: { A0194: 194 },
    },
    Lang_Utils: {
      getText: code => `lang:${code}`,
    },
    Notifications_Dispatcher: {
      dispatch: type => dispatched.push(type),
    },
    UiBridges_AppUiBridge: {
      showToast: text => toasts.push(text),
    },
  }

  const source = readFileSync(new URL('../src/helpers/Compatibility.ts', import.meta.url), 'utf8')
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS },
  }).outputText

  const ctx = {
    exports: {},
    navigator: { userAgent, vendor: '' },
    document: doc,
    ...(withWindow ? { window: win } : {}),
    require(specifier) {
      assert.match(specifier, /\/internal(?:\.ts)?$/)
      return internalMock
    },
  }
  vm.runInNewContext(compiled, ctx)

  return {
    compat: ctx.exports,
    win,
    doc,
    winTarget,
    docTarget,
    dispatched,
    toasts,
    pushStateCalls,
  }
}

test('index.html scopes touch-action: none to .egret-player and keeps publisher markers intact', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')

  const htmlBodyRule = html.match(/html,\s*body\s*\{([^}]*)\}/)
  assert.ok(htmlBodyRule, 'Expected html, body CSS rule in index.html')
  assert.equal(/touch-action\s*:\s*none/.test(htmlBodyRule[1]), false, 'html, body must not set touch-action: none')

  const egretPlayerRule = html.match(/\.egret-player\s*\{([^}]*)\}/)
  assert.ok(egretPlayerRule, 'Expected .egret-player CSS rule in index.html')
  assert.match(egretPlayerRule[1], /touch-action\s*:\s*none/)

  assert.ok(html.includes('window.CLIENT_VERSION'), 'Expected window.CLIENT_VERSION in index.html')
  assert.ok(html.includes('window.GAME_VERSION'), 'Expected window.GAME_VERSION in index.html')
  assert.ok(html.includes('<title>TinyWars</title>'), 'Expected <title>TinyWars</title> in index.html')
  assert.ok(html.includes('id="TextInputContainer"'), 'Expected #TextInputContainer in index.html')
  assert.ok(html.includes('id="TransparentTouchLayer"'), 'Expected #TransparentTouchLayer in index.html')
})

test('Compatibility.init() never registers contextmenu and defaults preventBrowserBack to false', () => {
  const h = loadCompatibilityHarness()

  h.compat.init()
  h.compat.init({ preventBrowserBack: false })

  assert.equal(h.docTarget.getListenerCount('contextmenu'), 0)
  assert.equal(h.winTarget.getListenerCount('contextmenu'), 0)
  assert.equal(h.pushStateCalls.length, 0)
  assert.equal(h.winTarget.getListenerCount('popstate'), 0)
  assert.equal(h.compat.isPreventBrowserBackEnabled(), false)

  // Visibility listeners must be idempotent across repeated init() calls.
  assert.equal(h.docTarget.getListenerCount('visibilitychange'), 1)
  h.doc.hidden = true
  h.docTarget.emit('visibilitychange')
  assert.equal(h.compat.getIsGameHidden(), true)
  assert.deepEqual(h.dispatched, ['GameHidden'])

  h.doc.hidden = false
  h.docTarget.emit('visibilitychange')
  assert.equal(h.compat.getIsGameHidden(), false)
  assert.deepEqual(h.dispatched, ['GameHidden', 'GameShown'])

  h.compat.resetForTest()
})

test('Compatibility.init({ preventBrowserBack: true }) pushes history once, handles popstate toast, and is idempotent', () => {
  const h = loadCompatibilityHarness({ href: 'https://tinywars.example/lobby' })

  h.compat.init({ preventBrowserBack: true })
  h.compat.init({ preventBrowserBack: true })

  assert.equal(h.compat.isPreventBrowserBackEnabled(), true)
  assert.deepEqual(
    h.pushStateCalls.map(c => ({ state: { url: c.state?.url }, title: c.title, url: c.url })),
    [
      { state: { url: 'https://tinywars.example/lobby' }, title: '', url: 'https://tinywars.example/lobby' },
    ],
  )
  assert.equal(h.winTarget.getListenerCount('popstate'), 1)

  h.winTarget.emit('popstate')
  assert.deepEqual(h.toasts, ['lang:194'])

  h.compat.resetForTest()
})

test('Compatibility.enablePreventBrowserBack() returns an idempotent release function that protects newer activations', () => {
  const h = loadCompatibilityHarness()

  const release1 = h.compat.enablePreventBrowserBack()
  const release2 = h.compat.enablePreventBrowserBack()
  assert.equal(release2, release1)
  assert.equal(h.pushStateCalls.length, 1)
  assert.equal(h.winTarget.getListenerCount('popstate'), 1)
  assert.equal(h.compat.isPreventBrowserBackEnabled(), true)

  release1()
  assert.equal(h.compat.isPreventBrowserBackEnabled(), false)
  assert.equal(h.winTarget.getListenerCount('popstate'), 0)

  // Calling release again is a safe no-op.
  release1()
  assert.equal(h.compat.isPreventBrowserBackEnabled(), false)
  assert.equal(h.winTarget.getListenerCount('popstate'), 0)

  // Re-enable succeeds; stale release cannot disable the new activation.
  const release3 = h.compat.enablePreventBrowserBack()
  assert.notEqual(release3, release1)
  assert.equal(h.pushStateCalls.length, 2)
  assert.equal(h.winTarget.getListenerCount('popstate'), 1)
  assert.equal(h.compat.isPreventBrowserBackEnabled(), true)

  release1()
  assert.equal(h.compat.isPreventBrowserBackEnabled(), true)
  assert.equal(h.winTarget.getListenerCount('popstate'), 1)

  release3()
  assert.equal(h.compat.isPreventBrowserBackEnabled(), false)
  assert.equal(h.winTarget.getListenerCount('popstate'), 0)

  h.compat.resetForTest()
})

test('Compatibility.disablePreventBrowserBack() removes popstate and makes older release a no-op', () => {
  const h = loadCompatibilityHarness()

  const release = h.compat.enablePreventBrowserBack()
  assert.equal(h.compat.isPreventBrowserBackEnabled(), true)
  assert.equal(h.winTarget.getListenerCount('popstate'), 1)

  h.compat.disablePreventBrowserBack()
  assert.equal(h.compat.isPreventBrowserBackEnabled(), false)
  assert.equal(h.winTarget.getListenerCount('popstate'), 0)

  // Re-enable and ensure the old release cannot interfere.
  h.compat.enablePreventBrowserBack()
  release()
  assert.equal(h.compat.isPreventBrowserBackEnabled(), true)
  assert.equal(h.winTarget.getListenerCount('popstate'), 1)

  h.compat.disablePreventBrowserBack()
  assert.equal(h.compat.isPreventBrowserBackEnabled(), false)
  assert.equal(h.winTarget.getListenerCount('popstate'), 0)

  h.compat.resetForTest()
})

test('Compatibility.enablePreventBrowserBack() safely returns no-op when window is undefined', () => {
  const h = loadCompatibilityHarness({ withWindow: false })

  const release = h.compat.enablePreventBrowserBack()
  assert.equal(h.compat.isPreventBrowserBackEnabled(), false)
  release()
  assert.equal(h.compat.isPreventBrowserBackEnabled(), false)

  h.compat.resetForTest()
})

test('Compatibility.resetForTest() removes hidden-based visibility listeners, prevents back, resets hidden state, and allows re-init', () => {
  const h = loadCompatibilityHarness({ hasHidden: true, hasPageShowHide: true })

  h.compat.init({ preventBrowserBack: true })
  h.doc.hidden = true
  h.docTarget.emit('visibilitychange')
  assert.equal(h.compat.getIsGameHidden(), true)
  assert.equal(h.compat.isPreventBrowserBackEnabled(), true)

  assert.equal(h.winTarget.getListenerCount('pagehide'), 1)
  assert.equal(h.winTarget.getListenerCount('pageshow'), 1)
  assert.equal(h.winTarget.getListenerCount('qbrowserVisibilityChange'), 1)
  assert.equal(h.docTarget.getListenerCount('visibilitychange'), 1)
  assert.equal(h.winTarget.getListenerCount('popstate'), 1)

  h.compat.resetForTest()

  assert.equal(h.compat.getIsGameHidden(), false)
  assert.equal(h.compat.isPreventBrowserBackEnabled(), false)
  assert.deepEqual(h.winTarget.getAllListenerTypes(), [])
  assert.deepEqual(h.docTarget.getAllListenerTypes(), [])

  // Re-init after reset attaches listeners again cleanly.
  h.dispatched.length = 0
  h.compat.init()
  h.doc.hidden = true
  h.docTarget.emit('visibilitychange')
  assert.deepEqual(h.dispatched, ['GameHidden'])

  h.compat.resetForTest()
})

test('Compatibility.resetForTest() removes fallback blur/focus listeners and restores X5 postX5GamePlayerMessage', () => {
  const prevX5 = () => {}
  const h = loadCompatibilityHarness({
    hasHidden: false,
    hasPageShowHide: false,
    userAgent: 'Mozilla/5.0 MicroMessenger/8.0',
    initialX5Handler: prevX5,
  })

  h.compat.init()
  assert.equal(h.winTarget.getListenerCount('blur'), 1)
  assert.equal(h.winTarget.getListenerCount('focus'), 1)
  assert.notEqual(h.win.browser.execWebFn.postX5GamePlayerMessage, prevX5)

  h.win.browser.execWebFn.postX5GamePlayerMessage({ type: 'app_enter_background' })
  h.win.browser.execWebFn.postX5GamePlayerMessage({ type: 'app_enter_foreground' })
  assert.deepEqual(h.dispatched, ['GameHidden', 'GameShown'])

  h.compat.resetForTest()

  assert.equal(h.winTarget.getListenerCount('blur'), 0)
  assert.equal(h.winTarget.getListenerCount('focus'), 0)
  assert.equal(h.win.browser.execWebFn.postX5GamePlayerMessage, prevX5)
  assert.deepEqual(h.winTarget.getAllListenerTypes(), [])

  // Verify X5 property deletion when there was no prior handler.
  const h2 = loadCompatibilityHarness({
    hasHidden: false,
    hasPageShowHide: false,
    userAgent: 'Mozilla/5.0 Mobile QQ/8.0',
  })
  h2.compat.init()
  assert.equal(typeof h2.win.browser.execWebFn.postX5GamePlayerMessage, 'function')
  h2.compat.resetForTest()
  assert.equal('postX5GamePlayerMessage' in h2.win.browser.execWebFn, false)
})
