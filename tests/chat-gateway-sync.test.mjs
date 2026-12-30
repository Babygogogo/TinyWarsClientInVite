import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

const MSG_CODES = {
  MsgChatAddMessage: 80,
  MsgChatGetAllMessages: 81,
  MsgChatDeleteMessage: 82,
  MsgChatUpdateReadProgress: 83,
}

async function createChatGatewayHarness(initialUserId = 100) {
  const load = await loadInternalModules()
  const { ChatMessage } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Chat', 'ChatMessage.ts'))
  const { C: GetAllC } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgChatGetAllMessages', 'C.ts'))
  const { S: GetAllS } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgChatGetAllMessages', 'S.ts'))
  const { C: UpdateReadC } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgChatUpdateReadProgress', 'C.ts'))
  const { S: UpdateReadS } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgChatUpdateReadProgress', 'S.ts'))
  const { S: AddMsgS } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgChatAddMessage', 'S.ts'))
  const { S: DelMsgS } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgChatDeleteMessage', 'S.ts'))
  const { mergeRpcRequestOptions } = await load(path.join(srcDir, 'networks', 'Manager.ts'))

  let selfUserId = initialUserId
  let serverTimestamp = 1000
  const toasts = []
  const rpcRequests = []
  const dispatchedEvents = []
  const pushHandlers = new Map()
  let pushRemoveCalls = 0

  const internal = {
    Logger: { warn: () => {} },
    Users_Model: {
      getSelfUserId: () => selfUserId,
      getFollowingUserIdArray: () => [],
      getUserNickname: async id => `User${id}`,
    },
    UiBridges_AppUiBridge: {
      showToast: text => { toasts.push(text) },
      isChatPanelOpen: () => false,
    },
    Timer_TimerModel: {
      getServerTimestamp: () => serverTimestamp,
    },
    Networks_MessageCodes: {
      MessageCodes: MSG_CODES,
    },
    Networks_Manager: {
      mergeRpcRequestOptions,
      addPushListeners: listeners => {
        for (const entry of listeners) {
          pushHandlers.set(entry.msgCode, entry.callback)
        }
        return () => {
          ++pushRemoveCalls
          for (const entry of listeners) {
            pushHandlers.delete(entry.msgCode)
          }
        }
      },
      request: (msgName, buildC, options) => {
        if (msgName === 'MsgChatGetAllMessages') {
          const c = new GetAllC()
          buildC(c)
          let resolvePromise
          let rejectPromise
          const promise = new Promise((resolve, reject) => {
            resolvePromise = resolve
            rejectPromise = reject
          })
          const req = {
            msgName,
            sinceMessageId: c.getSinceMessageId(),
            options,
            timeoutMs: options?.timeoutMs,
            silentErrorToast: options?.silentErrorToast,
            signal: options?.signal,
            resolve: data => resolvePromise({ ok: true, data }),
            fail: (reason = 'disconnected') => resolvePromise({ ok: false, reason }),
            reject: err => rejectPromise(err),
          }
          rpcRequests.push(req)
          return promise
        }
        if (msgName === 'MsgChatUpdateReadProgress') {
          const c = new UpdateReadC()
          buildC(c)
          const progress = c.getProgress()
          let resolvePromise
          const promise = new Promise(resolve => { resolvePromise = resolve })
          const req = {
            msgName,
            toCategory: progress?.getToCategory(),
            toTarget: progress?.getToTarget(),
            timestamp: progress?.getTimestamp(),
            options,
            timeoutMs: options?.timeoutMs,
            silentErrorToast: options?.silentErrorToast,
            signal: options?.signal,
            resolve: data => resolvePromise({ ok: true, data }),
            fail: (reason = 'disconnected') => resolvePromise({ ok: false, reason }),
          }
          rpcRequests.push(req)
          return promise
        }
        throw new Error(`Unexpected RPC request: ${msgName}`)
      },
    },
  }

  const runTsModule = relPath => {
    const compiled = ts.transpileModule(
      readFileSync(path.join(srcDir, relPath), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const exportsObj = {}
    const ctx = {
      console,
      exports: exportsObj,
      require(specifier) {
        if (specifier === '../internal.ts') return internal
        if (specifier === '../proto/schema/CommonProto/Chat/ChatMessage.ts') return { ChatMessage }
        throw new Error(`Unexpected require in chat-gateway-sync test: ${specifier}`)
      },
    }
    vm.runInNewContext(compiled, ctx)
    return exportsObj
  }

  internal.Helpers_Misc = runTsModule('helpers/Misc.ts')
  internal.AuxiliaryTypes_ExternalStore = runTsModule('auxiliaryTypes/ExternalStore.ts')
  internal.AppSessions_DomainReadModelRegistry = runTsModule('appSessions/DomainReadModelRegistry.ts')
  internal.Notifications_Dispatcher = runTsModule('notifications/Dispatcher.ts')
  internal.Chat_Constants = runTsModule('chat/Constants.ts')
  internal.Chat_Store = runTsModule('chat/Store.ts')
  internal.Chat_Provider = runTsModule('chat/Provider.ts')
  internal.Chat_Gateway = runTsModule('chat/Gateway.ts')

  const dispatcher = internal.Notifications_Dispatcher
  const removeEventSpy = dispatcher.addEventListeners([
    { type: 'MsgChatGetAllMessages', callback: data => dispatchedEvents.push({ type: 'MsgChatGetAllMessages', data }) },
  ], null)

  const makeChatMsg = (messageId, content = `msg-${messageId}`, timestamp = messageId * 10, toCategory = internal.Chat_Constants.ToCategoryId.Private, toTarget = selfUserId, fromUserId = 200) => (
    ChatMessage.fromJson({
      messageId,
      fromUserId,
      toCategory,
      toTarget,
      content,
      timestamp,
    })
  )

  const makeGetAllResponse = ({ messageList = [], isIncremental = false, activeMessageIdList = [] }) => (
    GetAllS.fromJson({
      messageList: messageList.map(m => m.toJson()),
      isIncremental,
      activeMessageIdList,
    })
  )

  const pushAddMessage = msg => {
    const handler = pushHandlers.get(MSG_CODES.MsgChatAddMessage)
    assert.ok(handler, 'Expected MsgChatAddMessage push listener')
    handler(AddMsgS.fromJson({ message: msg.toJson() }))
  }

  const pushDeleteMessage = messageId => {
    const handler = pushHandlers.get(MSG_CODES.MsgChatDeleteMessage)
    assert.ok(handler, 'Expected MsgChatDeleteMessage push listener')
    handler(DelMsgS.fromJson({ messageId }))
  }

  const makeUpdateReadResponse = ({ toCategory, toTarget, timestamp }) => (
    UpdateReadS.fromJson({
      progress: {
        toCategory,
        toTarget,
        timestamp,
      },
    })
  )

  internal.Chat_Gateway.init()

  return {
    Chat_Constants: internal.Chat_Constants,
    Chat_Store: internal.Chat_Store,
    Chat_Provider: internal.Chat_Provider,
    Chat_Gateway: internal.Chat_Gateway,
    registry: internal.AppSessions_DomainReadModelRegistry,
    dispatcher,
    toasts,
    rpcRequests,
    dispatchedEvents,
    pushHandlers,
    getPushRemoveCalls: () => pushRemoveCalls,
    setSelfUserId: id => { selfUserId = id },
    setServerTimestamp: timestamp => { serverTimestamp = timestamp },
    makeChatMsg,
    makeGetAllResponse,
    makeUpdateReadResponse,
    pushAddMessage,
    pushDeleteMessage,
    cleanup() {
      removeEventSpy()
      internal.Chat_Gateway.resetForTest()
      internal.Chat_Store.resetForTest()
    },
  }
}

test('Chat_Gateway performs full sync on cold login, preserves state on disconnect, and syncs incrementally on reconnect without toasts', async () => {
  const h = await createChatGatewayHarness(100)
  try {
    // Cold login sends sinceMessageId=0 with 60_000 timeout.
    const p1 = h.Chat_Gateway.reqGetAllMessages()
    assert.equal(h.rpcRequests.length, 1)
    assert.equal(h.rpcRequests[0].sinceMessageId, 0)
    assert.equal(h.rpcRequests[0].timeoutMs, 60_000)

    h.rpcRequests[0].resolve(h.makeGetAllResponse({
      isIncremental: false,
      messageList: [h.makeChatMsg(10), h.makeChatMsg(11)],
      activeMessageIdList: [10, 11],
    }))
    const r1 = await p1
    assert.equal(r1.ok, true)
    assert.equal(h.Chat_Store.getSnapshot().hasSyncedMessages, true)
    assert.equal(h.Chat_Store.getSnapshot().syncedUserId, 100)
    assert.equal(h.Chat_Store.getSnapshot().lastSyncedMessageId, 11)
    assert.equal(h.dispatchedEvents.length, 1)

    // Disconnect preserves cached messages & watermark.
    h.dispatcher.dispatch('NetworkDisconnected')
    assert.equal(h.Chat_Provider.getMessage(10)?.getContent(), 'msg-10')
    assert.equal(h.Chat_Store.getSnapshot().lastSyncedMessageId, 11)

    // Reconnect with no new messages sends sinceMessageId=11 and applies cleanly.
    const p2 = h.Chat_Gateway.reqGetAllMessages()
    assert.equal(h.rpcRequests.length, 2)
    assert.equal(h.rpcRequests[1].sinceMessageId, 11)
    h.rpcRequests[1].resolve(h.makeGetAllResponse({
      isIncremental: true,
      messageList: [],
      activeMessageIdList: [10, 11],
    }))
    await p2
    assert.equal(h.dispatchedEvents.length, 2)

    // Reconnect with 1 new message and 1 deleted offline message (10), zero toasts emitted.
    h.dispatcher.dispatch('NetworkDisconnected')
    const p3 = h.Chat_Gateway.reqGetAllMessages()
    assert.equal(h.rpcRequests[2].sinceMessageId, 11)
    h.rpcRequests[2].resolve(h.makeGetAllResponse({
      isIncremental: true,
      messageList: [h.makeChatMsg(12)],
      activeMessageIdList: [11, 12],
    }))
    await p3
    await new Promise(resolve => setTimeout(resolve, 0))
    assert.equal(h.toasts.length, 0)
    assert.equal(h.Chat_Provider.getMessage(10), null)
    assert.equal(h.Chat_Provider.getMessage(11)?.getContent(), 'msg-11')
    assert.equal(h.Chat_Provider.getMessage(12)?.getContent(), 'msg-12')
    assert.equal(h.Chat_Store.getSnapshot().lastSyncedMessageId, 12)
  } finally {
    h.cleanup()
  }
})

test('Chat_Gateway marks zero-message account as synced and advances to incremental after a real-time push', async () => {
  const h = await createChatGatewayHarness(101)
  try {
    const p1 = h.Chat_Gateway.reqGetAllMessages()
    h.rpcRequests[0].resolve(h.makeGetAllResponse({
      isIncremental: false,
      messageList: [],
      activeMessageIdList: [],
    }))
    await p1
    assert.equal(h.Chat_Store.getSnapshot().hasSyncedMessages, true)
    assert.equal(h.Chat_Store.getSnapshot().syncedUserId, 101)
    assert.equal(h.Chat_Store.getSnapshot().lastSyncedMessageId, 0)

    // Real-time push advances lastSyncedMessageId once synced.
    h.pushAddMessage(h.makeChatMsg(25))
    assert.equal(h.Chat_Store.getSnapshot().lastSyncedMessageId, 25)

    // Next reconnect sends sinceMessageId=25.
    const p2 = h.Chat_Gateway.reqGetAllMessages()
    assert.equal(h.rpcRequests[1].sinceMessageId, 25)
    h.rpcRequests[1].resolve(h.makeGetAllResponse({
      isIncremental: true,
      messageList: [],
      activeMessageIdList: [25],
    }))
    await p2
  } finally {
    h.cleanup()
  }
})

test('Chat_Gateway isolates account switches (with logout, without logout, and while in flight)', async () => {
  const h = await createChatGatewayHarness(100)
  try {
    // Sync user 100.
    const p1 = h.Chat_Gateway.reqGetAllMessages()
    h.rpcRequests[0].resolve(h.makeGetAllResponse({
      isIncremental: false,
      messageList: [h.makeChatMsg(50)],
      activeMessageIdList: [50],
    }))
    await p1

    // Logout clears user 100 via registry and resets to sinceMessageId=0 for user 200.
    h.dispatcher.dispatch('MsgUserLogout')
    h.registry.handleUserLogout()
    assert.equal(h.Chat_Store.getSnapshot().messagesByCategory.size, 0)
    assert.equal(h.Chat_Store.getSnapshot().lastSyncedMessageId, 0)

    h.setSelfUserId(200)
    const p2 = h.Chat_Gateway.reqGetAllMessages()
    assert.equal(h.rpcRequests[1].sinceMessageId, 0)
    h.rpcRequests[1].resolve(h.makeGetAllResponse({
      isIncremental: false,
      messageList: [h.makeChatMsg(70, 'u200-msg', 700, h.Chat_Constants.ToCategoryId.Private, 200, 300)],
      activeMessageIdList: [70],
    }))
    await p2

    // Direct account switch without MsgUserLogout clears stale messages and resets to sinceMessageId=0.
    h.setSelfUserId(300)
    const p3 = h.Chat_Gateway.reqGetAllMessages()
    assert.equal(h.rpcRequests[2].sinceMessageId, 0)
    assert.equal(h.Chat_Store.getSnapshot().messagesByCategory.size, 0)

    // Switch again to user 400 WHILE user 300's request is still in flight -> discards user 300 response.
    h.setSelfUserId(400)
    const p4 = h.Chat_Gateway.reqGetAllMessages()
    assert.equal(h.rpcRequests.length, 4)
    assert.equal(h.rpcRequests[3].sinceMessageId, 0)

    const dispatchesBeforeStale = h.dispatchedEvents.length
    h.rpcRequests[2].resolve(h.makeGetAllResponse({
      isIncremental: false,
      messageList: [h.makeChatMsg(99, 'stale-u300', 990, h.Chat_Constants.ToCategoryId.Private, 300, 500)],
      activeMessageIdList: [99],
    }))
    await p3
    assert.equal(h.dispatchedEvents.length, dispatchesBeforeStale)
    assert.equal(h.Chat_Provider.getMessage(99), null)

    h.rpcRequests[3].resolve(h.makeGetAllResponse({
      isIncremental: false,
      messageList: [h.makeChatMsg(101, 'fresh-u400', 1010, h.Chat_Constants.ToCategoryId.Private, 400, 500)],
      activeMessageIdList: [101],
    }))
    await p4
    assert.equal(h.Chat_Provider.getMessage(101)?.getContent(), 'fresh-u400')
    assert.equal(h.Chat_Store.getSnapshot().syncedUserId, 400)
  } finally {
    h.cleanup()
  }
})

test('Chat_Gateway deduplicates overlapping real-time pushes, preserves in-flight pushes > watermark, and emits no sync toast spam', async () => {
  const h = await createChatGatewayHarness(100)
  try {
    const p1 = h.Chat_Gateway.reqGetAllMessages()
    h.rpcRequests[0].resolve(h.makeGetAllResponse({
      isIncremental: false,
      messageList: [h.makeChatMsg(10)],
      activeMessageIdList: [10],
    }))
    await p1

    // Start incremental sync from 10.
    const p2 = h.Chat_Gateway.reqGetAllMessages()
    assert.equal(h.rpcRequests[1].sinceMessageId, 10)

    // While incremental sync is in flight, push 11 (overlapping with response) and 15 (> serverWatermark 11).
    h.pushAddMessage(h.makeChatMsg(11, 'pushed-11'))
    h.pushAddMessage(h.makeChatMsg(15, 'inflight-15'))
    await new Promise(resolve => setTimeout(resolve, 0))
    assert.equal(h.toasts.length, 2)

    // Incremental response arrives with messageList=[11], activeMessageIdList=[10, 11].
    h.rpcRequests[1].resolve(h.makeGetAllResponse({
      isIncremental: true,
      messageList: [h.makeChatMsg(11, 'synced-11')],
      activeMessageIdList: [10, 11],
    }))
    await p2
    await new Promise(resolve => setTimeout(resolve, 0))

    // Zero extra toasts from incremental sync, zero duplicates, and in-flight 15 preserved.
    assert.equal(h.toasts.length, 2)
    const bucket = h.Chat_Provider.getMessagesForCategory(h.Chat_Constants.ToCategoryId.Private).get(200)
    assert.deepEqual(Array.from(bucket.map(m => m.getMessageId())), [10, 11, 15])
    assert.equal(h.Chat_Store.getSnapshot().lastSyncedMessageId, 15)
  } finally {
    h.cleanup()
  }
})

test('Chat_Gateway falls back to full sync exactly once on missing historical IDs and prevents infinite loops', async () => {
  const h = await createChatGatewayHarness(100)
  try {
    // Baseline has message 20 only.
    const p1 = h.Chat_Gateway.reqGetAllMessages()
    h.rpcRequests[0].resolve(h.makeGetAllResponse({
      isIncremental: false,
      messageList: [h.makeChatMsg(20)],
      activeMessageIdList: [20],
    }))
    await p1

    // Incremental reports active ID 5 missing locally -> triggers exactly 1 full fallback.
    const p2 = h.Chat_Gateway.reqGetAllMessages()
    assert.equal(h.rpcRequests[1].sinceMessageId, 20)
    h.rpcRequests[1].resolve(h.makeGetAllResponse({
      isIncremental: true,
      messageList: [],
      activeMessageIdList: [5, 20],
    }))

    await new Promise(resolve => setImmediate(resolve))
    assert.equal(h.rpcRequests.length, 3)
    assert.equal(h.rpcRequests[2].sinceMessageId, 0)

    // Fallback resolves with message 5 restored (and even if another ID 99 were still missing, must NOT loop).
    const fallbackResp = h.makeGetAllResponse({
      isIncremental: false,
      messageList: [h.makeChatMsg(5), h.makeChatMsg(20)],
      activeMessageIdList: [5, 20, 99],
    })
    h.rpcRequests[2].resolve(fallbackResp)
    const r2 = await p2
    assert.equal(r2.ok, true)
    assert.equal(r2.data, fallbackResp)
    assert.equal(h.rpcRequests.length, 3)
    assert.equal(h.Chat_Provider.getMessage(5)?.getContent(), 'msg-5')
    assert.equal(h.Chat_Provider.getMessage(20)?.getContent(), 'msg-20')

    // Even if server erroneously returns isIncremental=true on fallback response, allowGapFallback=false stops loop.
    const p3 = h.Chat_Gateway.reqGetAllMessages()
    assert.equal(h.rpcRequests.length, 4)
    assert.equal(h.rpcRequests[3].sinceMessageId, 99)
    h.rpcRequests[3].resolve(h.makeGetAllResponse({
      isIncremental: true,
      messageList: [],
      activeMessageIdList: [1, 5, 20, 99],
    }))
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(h.rpcRequests.length, 5)
    assert.equal(h.rpcRequests[4].sinceMessageId, 0)
    h.rpcRequests[4].resolve(h.makeGetAllResponse({
      isIncremental: true,
      messageList: [],
      activeMessageIdList: [1, 5, 20, 99],
    }))
    const r3 = await p3
    assert.equal(r3.ok, true)
    assert.equal(h.rpcRequests.length, 5)
  } finally {
    h.cleanup()
  }
})

test('Chat_Gateway deduplicates concurrent calls and upgrades in-flight incremental sync with one follow-up forceFull', async () => {
  const h = await createChatGatewayHarness(100)
  try {
    // Two concurrent cold calls -> single full RPC.
    const f1 = h.Chat_Gateway.reqGetAllMessages()
    const f2 = h.Chat_Gateway.reqGetAllMessages({ forceFull: true })
    assert.equal(h.rpcRequests.length, 1)
    h.rpcRequests[0].resolve(h.makeGetAllResponse({
      isIncremental: false,
      messageList: [h.makeChatMsg(10)],
      activeMessageIdList: [10],
    }))
    const [res1, res2] = await Promise.all([f1, f2])
    assert.equal(res1.ok, true)
    assert.equal(res2.ok, true)

    // Incremental in flight + manual forceFull -> chains exactly 1 full follow-up after incremental completes.
    const incPromise = h.Chat_Gateway.reqGetAllMessages()
    const upgradePromise = h.Chat_Gateway.reqGetAllMessages({ forceFull: true })
    const upgradePromise2 = h.Chat_Gateway.reqGetAllMessages({ forceFull: true })
    assert.equal(h.rpcRequests.length, 2)
    assert.equal(h.rpcRequests[1].sinceMessageId, 10)

    h.rpcRequests[1].resolve(h.makeGetAllResponse({
      isIncremental: true,
      messageList: [h.makeChatMsg(11)],
      activeMessageIdList: [10, 11],
    }))
    const incRes = await incPromise
    assert.equal(incRes.ok, true)

    await new Promise(resolve => setImmediate(resolve))
    assert.equal(h.rpcRequests.length, 3)
    assert.equal(h.rpcRequests[2].sinceMessageId, 0)

    const fullResp = h.makeGetAllResponse({
      isIncremental: false,
      messageList: [h.makeChatMsg(10), h.makeChatMsg(11), h.makeChatMsg(12)],
      activeMessageIdList: [10, 11, 12],
    })
    h.rpcRequests[2].resolve(fullResp)
    const [upRes1, upRes2] = await Promise.all([upgradePromise, upgradePromise2])
    assert.equal(upRes1.data, fullResp)
    assert.equal(upRes2.data, fullResp)
    assert.equal(h.Chat_Provider.getMessage(12)?.getContent(), 'msg-12')
  } finally {
    h.cleanup()
  }
})

test('Chat_Gateway drops stale responses and cancels queued forceFull on NetworkDisconnected / MsgUserLogout, and resetForTest cleans up', async () => {
  const h = await createChatGatewayHarness(100)
  try {
    // Seed baseline.
    const p1 = h.Chat_Gateway.reqGetAllMessages()
    h.rpcRequests[0].resolve(h.makeGetAllResponse({
      isIncremental: false,
      messageList: [h.makeChatMsg(10)],
      activeMessageIdList: [10],
    }))
    await p1

    // Start incremental sync + queue forceFull, then disconnect -> queued forceFull cancelled, late reply dropped.
    const pInc = h.Chat_Gateway.reqGetAllMessages()
    const pQueuedFull = h.Chat_Gateway.reqGetAllMessages({ forceFull: true })
    assert.equal(h.rpcRequests.length, 2)

    h.dispatcher.dispatch('NetworkDisconnected')
    const dispatchesBefore = h.dispatchedEvents.length
    h.rpcRequests[1].resolve(h.makeGetAllResponse({
      isIncremental: true,
      messageList: [h.makeChatMsg(99)],
      activeMessageIdList: [10, 99],
    }))
    await Promise.all([pInc, pQueuedFull])
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(h.rpcRequests.length, 2)
    assert.equal(h.dispatchedEvents.length, dispatchesBefore)
    assert.equal(h.Chat_Provider.getMessage(99), null)

    // MsgUserLogout also drops stale in-flight response.
    const pLogout = h.Chat_Gateway.reqGetAllMessages()
    assert.equal(h.rpcRequests.length, 3)
    h.dispatcher.dispatch('MsgUserLogout')
    h.registry.handleUserLogout()
    h.rpcRequests[2].resolve(h.makeGetAllResponse({
      isIncremental: true,
      messageList: [h.makeChatMsg(123)],
      activeMessageIdList: [123],
    }))
    await pLogout
    assert.equal(h.dispatchedEvents.length, dispatchesBefore)
    assert.equal(h.Chat_Provider.getMessage(123), null)

    // resetForTest removes push listeners and clears pending state cleanly.
    const removeCallsBefore = h.getPushRemoveCalls()
    assert.equal(h.pushHandlers.size, 3)
    h.Chat_Gateway.resetForTest()
    assert.equal(h.getPushRemoveCalls(), removeCallsBefore + 1)
    assert.equal(h.pushHandlers.size, 0)
  } finally {
    h.cleanup()
  }
})

function createTrackedAbortSignal() {
  let aborted = false
  let addCalls = 0
  let removeCalls = 0
  const listeners = new Set()
  const signal = {
    get aborted() {
      return aborted
    },
    addEventListener(type, listener) {
      if (type !== 'abort') return
      ++addCalls
      listeners.add(listener)
    },
    removeEventListener(type, listener) {
      if (type !== 'abort') return
      ++removeCalls
      listeners.delete(listener)
    },
  }
  return {
    signal,
    abort() {
      if (aborted) return
      aborted = true
      for (const listener of [...listeners]) {
        listeners.delete(listener)
        listener({})
      }
    },
    getStats: () => ({ addCalls, removeCalls, activeListeners: listeners.size }),
  }
}

test('Chat_Gateway reqGetAllMessages isolates per-caller AbortSignal across shared single-flight and queued forceFull syncs with zero listener leaks', async () => {
  const h = await createChatGatewayHarness(100)
  try {
    // 1. Pre-aborted signal returns aborted immediately without sending RPC or attaching listeners.
    const preSig = createTrackedAbortSignal()
    preSig.abort()
    const preRes = await h.Chat_Gateway.reqGetAllMessages(undefined, { signal: preSig.signal })
    assert.deepEqual({ ...preRes }, { ok: false, reason: 'aborted' })
    assert.equal(h.rpcRequests.length, 0)
    assert.deepEqual(preSig.getStats(), { addCalls: 0, removeCalls: 0, activeListeners: 0 })

    // 2. Shared _inFlightSync: caller A aborts, underlying RPC continues without signal, caller B succeeds.
    const sigA = createTrackedAbortSignal()
    const sigB = createTrackedAbortSignal()
    const pA = h.Chat_Gateway.reqGetAllMessages(undefined, { signal: sigA.signal, silentErrorToast: true })
    assert.equal(h.rpcRequests.length, 1)
    assert.equal(h.rpcRequests[0].timeoutMs, 60_000)
    assert.equal(h.rpcRequests[0].silentErrorToast, true)
    assert.equal(h.rpcRequests[0].signal, undefined)

    const pB = h.Chat_Gateway.reqGetAllMessages(undefined, { signal: sigB.signal })
    assert.equal(h.rpcRequests.length, 1)
    assert.deepEqual(sigA.getStats(), { addCalls: 1, removeCalls: 0, activeListeners: 1 })
    assert.deepEqual(sigB.getStats(), { addCalls: 1, removeCalls: 0, activeListeners: 1 })

    sigA.abort()
    assert.deepEqual({ ...(await pA) }, { ok: false, reason: 'aborted' })
    assert.deepEqual(sigA.getStats(), { addCalls: 1, removeCalls: 1, activeListeners: 0 })

    const baseResp = h.makeGetAllResponse({
      isIncremental: false,
      messageList: [h.makeChatMsg(10)],
      activeMessageIdList: [10],
    })
    h.rpcRequests[0].resolve(baseResp)
    const rB = await pB
    assert.equal(rB.ok, true)
    assert.equal(rB.data, baseResp)
    assert.equal(h.Chat_Provider.getMessage(10)?.getContent(), 'msg-10')
    assert.deepEqual(sigB.getStats(), { addCalls: 1, removeCalls: 1, activeListeners: 0 })

    // 3. Queued forceFull isolation: caller 2 aborts before incremental completes, caller 3 still gets follow-up forceFull.
    const pInc = h.Chat_Gateway.reqGetAllMessages()
    assert.equal(h.rpcRequests.length, 2)
    assert.equal(h.rpcRequests[1].sinceMessageId, 10)

    const sigQ2 = createTrackedAbortSignal()
    const sigQ3 = createTrackedAbortSignal()
    const pQ2 = h.Chat_Gateway.reqGetAllMessages({ forceFull: true }, { signal: sigQ2.signal, silentErrorToast: true })
    const pQ3 = h.Chat_Gateway.reqGetAllMessages({ forceFull: true }, { signal: sigQ3.signal })

    sigQ2.abort()
    assert.deepEqual({ ...(await pQ2) }, { ok: false, reason: 'aborted' })
    assert.deepEqual(sigQ2.getStats(), { addCalls: 1, removeCalls: 1, activeListeners: 0 })

    h.rpcRequests[1].resolve(h.makeGetAllResponse({
      isIncremental: true,
      messageList: [h.makeChatMsg(11)],
      activeMessageIdList: [10, 11],
    }))
    assert.equal((await pInc).ok, true)

    await new Promise(resolve => setImmediate(resolve))
    assert.equal(h.rpcRequests.length, 3)
    assert.equal(h.rpcRequests[2].sinceMessageId, 0)
    assert.equal(h.rpcRequests[2].timeoutMs, 60_000)
    assert.equal(h.rpcRequests[2].silentErrorToast, true)
    assert.equal(h.rpcRequests[2].signal, undefined)

    const fullResp = h.makeGetAllResponse({
      isIncremental: false,
      messageList: [h.makeChatMsg(10), h.makeChatMsg(11), h.makeChatMsg(12)],
      activeMessageIdList: [10, 11, 12],
    })
    h.rpcRequests[2].resolve(fullResp)
    const rQ3 = await pQ3
    assert.equal(rQ3.ok, true)
    assert.equal(rQ3.data, fullResp)
    assert.equal(h.Chat_Provider.getMessage(12)?.getContent(), 'msg-12')
    assert.deepEqual(sigQ3.getStats(), { addCalls: 1, removeCalls: 1, activeListeners: 0 })
  } finally {
    h.cleanup()
  }
})

test('Chat_Gateway reqUpdateReadProgress supports 2/3/4 args and forwards rpcOptions', async () => {
  const h = await createChatGatewayHarness(100)
  try {
    h.setServerTimestamp(5000)
    const cat = h.Chat_Constants.ToCategoryId.Private

    // 2-arg: uses default server timestamp, undefined options
    const p1 = h.Chat_Gateway.reqUpdateReadProgress(cat, 200)
    assert.equal(h.rpcRequests[0].timestamp, 5000)
    assert.equal(h.rpcRequests[0].options, undefined)
    h.rpcRequests[0].resolve(h.makeUpdateReadResponse({ toCategory: cat, toTarget: 200, timestamp: 5000 }))
    assert.equal((await p1).ok, true)

    // 3-arg: explicit timestamp, undefined options
    const p2 = h.Chat_Gateway.reqUpdateReadProgress(cat, 201, 6000)
    assert.equal(h.rpcRequests[1].timestamp, 6000)
    assert.equal(h.rpcRequests[1].options, undefined)
    h.rpcRequests[1].resolve(h.makeUpdateReadResponse({ toCategory: cat, toTarget: 201, timestamp: 6000 }))
    assert.equal((await p2).ok, true)

    // 4-arg: explicit timestamp + options forwarded verbatim
    const opts3 = { silentErrorToast: true, timeoutMs: 3_000, signal: createTrackedAbortSignal().signal }
    const p3 = h.Chat_Gateway.reqUpdateReadProgress(cat, 202, 7000, opts3)
    assert.equal(h.rpcRequests[2].timestamp, 7000)
    assert.equal(h.rpcRequests[2].options, opts3)
    h.rpcRequests[2].resolve(h.makeUpdateReadResponse({ toCategory: cat, toTarget: 202, timestamp: 7000 }))
    assert.equal((await p3).ok, true)

    // 4-arg: undefined timestamp defaults to server timestamp + forwards options
    h.setServerTimestamp(8000)
    const opts4 = { silentErrorToast: true }
    const p4 = h.Chat_Gateway.reqUpdateReadProgress(cat, 203, undefined, opts4)
    assert.equal(h.rpcRequests[3].timestamp, 8000)
    assert.equal(h.rpcRequests[3].options, opts4)
    h.rpcRequests[3].resolve(h.makeUpdateReadResponse({ toCategory: cat, toTarget: 203, timestamp: 8000 }))
    assert.equal((await p4).ok, true)
  } finally {
    h.cleanup()
  }
})
