import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'
import { loadInternalModules } from './helpers/load-modules.mjs'

test('AppUiBridge headless defaults are safe no-ops and isChatPanelOpen returns false', async () => {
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
  assert.doesNotThrow(() => bridge.chooseSingleNumber({
    currentNumber: 0,
    availableNumberArray: [0],
    getTitleText: () => 't',
    getNumberMainText: () => 'm',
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
  assert.equal(bridge.isChatPanelOpen(), false)
  assert.doesNotThrow(() => bridge.openRlwPostBattleConfirm())
  assert.doesNotThrow(() => bridge.openRlwTalentReward())
  assert.doesNotThrow(() => bridge.openRlwRunSummary({ isLeaderboardEligible: true }))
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

test('LegacyUiBridgeAdapter.install() delegates AppUiBridge and WarUiBridge to FloatText and GamePanels_Manager', () => {
  const calls = []
  let chatRunning = null
  const panelDict = new Proxy({}, { get: (_t, key) => String(key) })

  const internal = {
    FloatText: {
      show: text => calls.push(['toast', text]),
      showLang: textType => calls.push(['toastLang', textType]),
    },
    GamePanels_Dict: {
      getDict: () => panelDict,
    },
    GamePanels_Manager: {
      openPanel: (panel, data) => calls.push(['open', panel, data]),
      closePanel: panel => calls.push(['close', panel]),
      getRunningPanel: panel => (panel === 'ChatPanel' ? chatRunning : null),
    },
  }

  const files = [
    ['UiBridges_AppUiBridge', 'uiBridges/AppUiBridge'],
    ['UiBridges_WarUiBridge', 'uiBridges/WarUiBridge'],
    ['UiBridges_LegacyUiBridgeAdapter', 'uiBridges/LegacyUiBridgeAdapter'],
  ]
  for (const [name, filename] of files) {
    const compiled = ts.transpileModule(
      readFileSync(new URL(`../src/${filename}.ts`, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const ctx = {
      exports: {},
      require(specifier) {
        assert.match(specifier, /\/internal(?:\.ts)?$/)
        return internal
      },
    }
    vm.runInNewContext(compiled, ctx)
    internal[name] = ctx.exports
  }

  internal.UiBridges_LegacyUiBridgeAdapter.install()

  const app = internal.UiBridges_AppUiBridge
  const war = internal.UiBridges_WarUiBridge

  app.showToast('hi')
  app.showToastLang(42)
  assert.equal(app.isChatPanelOpen(), false)
  chatRunning = {}
  assert.equal(app.isChatPanelOpen(), true)
  app.showError('boom')
  app.openBlock({ title: 'T', content: 'C' })
  app.closeBlock()
  app.openRlwPostBattleConfirm()
  app.openRlwTalentReward()
  app.openRlwRunSummary({ isLeaderboardEligible: false })

  assert.deepEqual(calls.slice(0, 8).map(entry => entry.slice(0, 2)), [
    ['toast', 'hi'],
    ['toastLang', 42],
    ['open', 'CommonErrorPanel'],
    ['open', 'CommonBlockPanel'],
    ['close', 'CommonBlockPanel'],
    ['open', 'RlwPostBattleConfirmPanel'],
    ['open', 'RlwTalentRewardPanel'],
    ['open', 'RlwRunSummaryPanel'],
  ])
  assert.equal(calls[2][2].content, 'boom')
  assert.equal(calls[3][2].title, 'T')
  assert.equal(calls[3][2].content, 'C')
  assert.equal(calls[5][2], undefined)
  assert.equal(calls[6][2], undefined)
  assert.equal(calls[7][2].isLeaderboardEligible, false)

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

  return Promise.all([
    verifyAsync(() => war.showBeginTurn({ gameConfig: {}, playerIndex: 1, teamIndex: 1, nickname: 'P1', coId: 0, unitAndTileSkinId: 1 }), 'BwBeginTurnPanel', 'callbackOnFinish'),
    verifyAsync(() => war.showCaptureProgress({ maxValue: 20, currentValue: 5, newValue: 15 }), 'BwCaptureProgressPanel', 'callbackOnFinish'),
    verifyAsync(() => war.showBigDialogue({ war: {}, actionData: {} }), 'BwBigDialoguePanel', 'callbackOnClose'),
    verifyAsync(() => war.showSmallDialogue({ war: {}, actionData: {} }), 'BwSmallDialoguePanel', 'callbackOnClose'),
  ])
})
