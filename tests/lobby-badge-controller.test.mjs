import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

function createFakeClock() {
  let nowMs = 100_000
  let nextId = 1
  const timers = new Map()

  return {
    getNow: () => nowMs,
    advance(ms) {
      nowMs += ms
      while (true) {
        let nextEntry = null
        for (const [id, entry] of timers) {
          if (
            entry.due <= nowMs
            && (nextEntry === null || entry.due < nextEntry.entry.due || (entry.due === nextEntry.entry.due && id < nextEntry.id))
          ) {
            nextEntry = { id, entry }
          }
        }
        if (nextEntry === null) {
          break
        }
        timers.delete(nextEntry.id)
        nextEntry.entry.fn()
      }
    },
    setTimeout(fn, delay = 0) {
      const id = nextId++
      timers.set(id, { due: nowMs + delay, fn })
      return id
    },
    clearTimeout(id) {
      timers.delete(id)
    },
    pendingCount: () => timers.size,
  }
}

function encodeRpcFrame(requestId, payloadBytes) {
  const frame = new Uint8Array(4 + payloadBytes.byteLength)
  const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength)
  view.setUint32(0, requestId, true)
  frame.set(payloadBytes, 4)
  return frame
}

async function createControllerEnv() {
  const clock = createFakeClock()
  const storageMap = new Map()
  const mockLocalStorage = {
    getItem: key => (storageMap.has(key) ? storageMap.get(key) : null),
    setItem: (key, value) => { storageMap.set(key, String(value)) },
    removeItem: key => { storageMap.delete(key) },
  }

  class FakeDate extends Date {
    static now() {
      return clock.getNow()
    }
  }

  const sockets = []
  const rpcCalls = []
  let feedbackToastCount = 0

  class MockWebSocket {
    static CONNECTING = 0
    static OPEN = 1
    static CLOSING = 2
    static CLOSED = 3

    constructor(url, protocols) {
      this.url = url
      this.protocols = protocols
      this.protocol = Array.isArray(protocols) ? (protocols[0] ?? '') : (protocols ?? '')
      this.binaryType = ''
      this.readyState = MockWebSocket.CONNECTING
      this.listeners = new Map()
      sockets.push(this)
    }

    addEventListener(type, listener) {
      if (!this.listeners.has(type)) {
        this.listeners.set(type, new Set())
      }
      this.listeners.get(type).add(listener)
    }

    removeEventListener(type, listener) {
      this.listeners.get(type)?.delete(listener)
    }

    send(raw) {
      const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw)
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      const requestId = view.getUint32(0, true)
      const container = MessageContainer.decode(bytes.subarray(4))
      const msgName = container.getMessageData()?.getSchemaName() ?? 'Unknown'
      rpcCalls.push({ requestId, msgName, socket: this })
    }

    close() {
      this.readyState = MockWebSocket.CLOSED
    }

    emit(type, event = {}) {
      for (const listener of [...(this.listeners.get(type) ?? [])]) {
        listener(event)
      }
    }
  }

  const load = await loadInternalModules({
    Uint8Array,
    ArrayBuffer,
    DataView,
    Date: FakeDate,
    WebSocket: MockWebSocket,
    setTimeout: (fn, delay) => clock.setTimeout(fn, delay),
    clearTimeout: id => clock.clearTimeout(id),
    setInterval: () => 0,
    clearInterval: () => {},
    window: {
      URL,
      Number,
      GAME_VERSION: 'Test',
      CLIENT_VERSION: 'TEST',
      localStorage: mockLocalStorage,
    },
  })

  const internal = await load(path.join(srcDir, 'internal.ts'))
  const { MessageContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MessageContainer.ts'))
  const { WoContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'WarOperation', 'WoContainer.ts'))

  internal.Lobby_BadgeGateway.resetForTest()
  internal.Lobby_BadgeController.resetForTest()
  internal.AppSessions_NavigationStore.resetForTest()
  internal.AppSessions_ActiveWarStore.reset()
  internal.Users_Model.updateOnMsgUserLogout()

  internal.Networks_Manager.setFeedbackHandler({
    onSendWhileDisconnected: () => { ++feedbackToastCount },
    onServerError: () => { ++feedbackToastCount },
  })
  internal.Networks_Manager.init()
  let ws = sockets.at(-1)
  ws.readyState = MockWebSocket.OPEN
  ws.emit('open')

  internal.Lobby_BadgeGateway.init()
  internal.Lobby_BadgeController.init()

  const buildBadgeFrame = (requestId, json) => {
    const container = MessageContainer.fromJson({
      MsgLobbyGetBadgeSummary: {
        s: {
          myTurnWarArray: [],
          mcrActionableRoomIdArray: [],
          ccrActionableRoomIdArray: [],
          mfrActionableRoomIdArray: [],
          mrrActionableRoomIdArray: [],
          mmrActionableRoomIdArray: [],
          atrActionableRoomIdArray: [],
          watchRequestedWarIdArray: [],
          registrationTourneyIdArray: [],
          reviewingMapCount: 0,
          ...json,
        },
      },
    })
    return encodeRpcFrame(requestId, container.encode())
  }

  const deliverFrame = (socket, frame) => {
    socket.emit('message', {
      data: frame.buffer.slice(frame.byteOffset, frame.byteOffset + frame.byteLength),
    })
  }

  const emitPushBadge = json => {
    deliverFrame(ws, buildBadgeFrame(0, json))
  }

  const replyBadge = (call, json) => {
    deliverFrame(call.socket, buildBadgeFrame(call.requestId, json))
  }

  const disconnect = () => {
    ws.readyState = MockWebSocket.CLOSED
    ws.emit('close')
  }

  const reconnect = () => {
    internal.Networks_Manager.init()
    ws = sockets.at(-1)
    ws.readyState = MockWebSocket.OPEN
    ws.emit('open')
  }

  const login = () => {
    internal.Users_Model.updateOnMsgUserLogin({ getUserSelfInfo: () => null })
    rpcCalls.length = 0
  }

  const cleanup = () => {
    internal.Lobby_BadgeController.resetForTest()
    internal.Lobby_BadgeGateway.resetForTest()
    internal.AppSessions_NavigationStore.resetForTest()
    internal.AppSessions_ActiveWarStore.reset()
    internal.Users_Model.updateOnMsgUserLogout()
    internal.Networks_Manager.setFeedbackHandler(null)
    disconnect()
  }

  return {
    clock,
    internal,
    WoContainer,
    rpcCalls,
    getFeedbackToastCount: () => feedbackToastCount,
    login,
    emitPushBadge,
    replyBadge,
    disconnect,
    reconnect,
    cleanup,
  }
}

async function flushMicrotasks(count = 8) {
  for (let i = 0; i < count; ++i) {
    await Promise.resolve()
  }
}

test('Login push hydrates Lobby_BadgeStore, updates WwModel before LobbyBadgeUpdated, and redirects all checkIsRed calls with zero extra RPCs', async () => {
  const env = await createControllerEnv()
  try {
    env.login()
    let wwRequestedWhenBadgeUpdated = null
    const unsub = env.internal.Notifications_Dispatcher.addEventListeners([
      {
        type: 'LobbyBadgeUpdated',
        callback: () => {
          wwRequestedWhenBadgeUpdated = env.internal.WatchWar_Model_WwModel.getRequestedWarIdArray()
        },
      },
    ], null)

    env.emitPushBadge({
      myTurnWarArray: [
        { warId: 101, warType: 1 }, // McwStd
        { warId: 102, warType: 3 }, // MrwStd
      ],
      mcrActionableRoomIdArray: [11],
      mfrActionableRoomIdArray: [12],
      atrActionableRoomIdArray: [13],
      watchRequestedWarIdArray: [205, 201],
      registrationTourneyIdArray: [7],
      reviewingMapCount: 1,
    })
    unsub()

    assert.deepEqual([...wwRequestedWhenBadgeUpdated], [201, 205])
    assert.deepEqual([...env.internal.WatchWar_Model_WwModel.getRequestedWarIdArray()], [201, 205])
    assert.equal(env.rpcCalls.length, 0)

    assert.equal(await env.internal.Lobby_Model_LobbyModel.checkIsRedForStartButton(), true)
    assert.equal(await env.internal.Lobby_Model_LobbyModel.checkIsRedForGameSettings(), true)
    assert.equal(await env.internal.Lobby_Model_LobbyModel.checkIsRedForMultiPlayer(false), true)
    assert.equal(await env.internal.Lobby_Model_LobbyModel.checkIsRedForMultiPlayer(true), true)
    assert.equal(await env.internal.Lobby_Model_LobbyModel.checkIsRedForRankedMode(), true)
    assert.equal(await env.internal.Lobby_Model_LobbyModel.checkIsRedForMultiCustomMode(), true)
    assert.equal(await env.internal.Lobby_Model_LobbyModel.checkIsRedForMultiFreeMode(), true)
    assert.equal(await env.internal.Lobby_Model_LobbyModel.checkIsRedForMultiCoopMode(), false)
    assert.equal(await env.internal.Lobby_Model_LobbyModel.checkIsRedForMultiMatchMode(), false)
    assert.equal(await env.internal.Lobby_Model_LobbyModel.checkIsRedForAutoTourneyMode(), true)

    assert.equal(await env.internal.MultiPlayerWar_Model_MpwModel.checkIsRedForMyMcwWars(), true)
    assert.equal(await env.internal.MultiPlayerWar_Model_MpwModel.checkIsRedForMyMrwWars(), true)
    assert.equal(await env.internal.MultiPlayerWar_Model_MpwModel.checkIsRedForMyMfwWars(), false)
    assert.equal(await env.internal.MultiPlayerWar_Model_MpwModel.checkIsRedForMyCcwWars(), false)
    assert.equal(await env.internal.MultiPlayerWar_Model_MpwModel.checkIsRedForMyMmwWars(), false)
    assert.equal(await env.internal.MultiPlayerWar_Model_MpwModel.checkIsRedForMyAtwWars(), false)
    assert.equal(await env.internal.MultiPlayerWar_Model_MpwModel.checkIsRedForAllMyWars([101, 102]), false)
    assert.equal(await env.internal.MultiPlayerWar_Model_MpwModel.checkIsRedForAllMyWars([101]), true)

    assert.equal(await env.internal.MultiCustomRoom_Model_McrModel.checkIsRed(), true)
    assert.equal(await env.internal.CoopCustomRoom_Model_CcrModel.checkIsRed(), false)
    assert.equal(await env.internal.MultiFreeRoom_Model_MfrModel.checkIsRed(), true)
    assert.equal(await env.internal.MultiRankRoom_Model_MrrModel.checkIsRed(), false)
    assert.equal(await env.internal.MultiMatchRoom_Model_MmrModel.checkIsRed(), false)
    assert.equal(await env.internal.AutoTourneys_Rooms_Provider.checkIsRed(), true)
    assert.equal(await env.internal.WatchWar_Model_WwModel.checkIsRed(), true)
    assert.equal(await env.internal.AutoTourneys_Mains_Provider.checkIsRedForRegistration(), true)
    assert.equal(await env.internal.NormalMap_Model_NormalMapModel.checkIsRedForMapManagement(), true)
    assert.equal(await env.internal.NormalMap_Model_NormalMapModel.checkIsRedForMmReviewingMaps(), true)

    // Still zero RPCs!
    assert.equal(env.rpcCalls.length, 0)
  } finally {
    env.cleanup()
  }
})

test('Controller coalesces bursts within 400ms into 1 RPC, runs single-flight follow-up, and filters active war noise', async () => {
  const env = await createControllerEnv()
  try {
    env.login()
    const dispatcher = env.internal.Notifications_Dispatcher

    // 1. Multiple domain events within 400ms coalesce into exactly 1 RPC.
    dispatcher.dispatch('MsgMcrGetRoomPlayerInfo', { msg: {} })
    env.clock.advance(150)
    dispatcher.dispatch('MsgAtGetPhaseInfo', { msg: {} })
    env.clock.advance(200)
    dispatcher.dispatch('MsgMpwWatchHandleRequest', { msg: {} })
    assert.equal(env.rpcCalls.length, 0)

    env.clock.advance(399)
    assert.equal(env.rpcCalls.length, 0)
    env.clock.advance(1)
    assert.equal(env.rpcCalls.length, 1)
    assert.equal(env.rpcCalls[0].msgName, 'MsgLobbyGetBadgeSummary')

    // 2. While first RPC is in-flight, another event fires and debounce elapses -> queues exactly 1 follow-up.
    dispatcher.dispatch('MsgMcrExitRoom', { msg: {} })
    env.clock.advance(400)
    assert.equal(env.rpcCalls.length, 1)

    env.replyBadge(env.rpcCalls[0], { reviewingMapCount: 1 })
    await flushMicrotasks()
    assert.equal(env.rpcCalls.length, 2)
    assert.equal(env.internal.Lobby_BadgeStore.getSnapshot().server.reviewingMapCount, 1)

    env.replyBadge(env.rpcCalls[1], { reviewingMapCount: 3 })
    await flushMicrotasks()
    assert.equal(env.internal.Lobby_BadgeStore.getSnapshot().server.reviewingMapCount, 3)

    // 3. Active-war noise filtering: non-turn ops & timestamps for active MPW war are skipped.
    env.internal.AppSessions_ActiveWarStore.setActiveWar({
      kind: 'MultiPlayerWar',
      war: { getWarId: () => 500 },
    })

    dispatcher.dispatch('MsgMpwCommonGetWarTimestamp', { msg: { getWarId: () => 500 } })
    dispatcher.dispatch('MsgMpwExecuteWarOperation', {
      msg: {
        getWarId: () => 500,
        getActionContainer: () => env.WoContainer.fromJson({ WoUnitWait: {} }),
      },
    })
    env.clock.advance(1000)
    assert.equal(env.rpcCalls.length, 2)

    // EndTurn op on active war DOES trigger refresh.
    dispatcher.dispatch('MsgMpwExecuteWarOperation', {
      msg: {
        getWarId: () => 500,
        getActionContainer: () => env.WoContainer.fromJson({ WoPlayerEndTurn: {} }),
      },
    })
    env.clock.advance(400)
    assert.equal(env.rpcCalls.length, 3)
    env.replyBadge(env.rpcCalls[2], { reviewingMapCount: 0 })
    await flushMicrotasks()

    // SystemEndWar op on active war DOES trigger refresh.
    dispatcher.dispatch('MsgMpwExecuteWarOperation', {
      msg: {
        getWarId: () => 500,
        getActionContainer: () => env.WoContainer.fromJson({ WoSystemEndWar: {} }),
      },
    })
    env.clock.advance(400)
    assert.equal(env.rpcCalls.length, 4)
    env.replyBadge(env.rpcCalls[3], { reviewingMapCount: 0 })
    await flushMicrotasks()

    // BwPlayerIndexInTurnChanged while in active MPW war DOES trigger refresh.
    dispatcher.dispatch('BwPlayerIndexInTurnChanged')
    env.clock.advance(400)
    assert.equal(env.rpcCalls.length, 5)
    env.replyBadge(env.rpcCalls[4], { reviewingMapCount: 0 })
    await flushMicrotasks()

    // Event for a DIFFERENT war DOES trigger refresh.
    dispatcher.dispatch('MsgMpwCommonGetWarTimestamp', { msg: { getWarId: () => 501 } })
    env.clock.advance(400)
    assert.equal(env.rpcCalls.length, 6)
    env.replyBadge(env.rpcCalls[5], { reviewingMapCount: 0 })
    await flushMicrotasks()
  } finally {
    env.cleanup()
  }
})

test('Controller enforces 15s soft-refresh cooldown, logged-out short-circuit, disconnect retention, logout clear, and stale generation guard', async () => {
  const env = await createControllerEnv()
  try {
    // Logged-out ensureHydrated() short-circuits with 0 RPCs.
    const loggedOutSnap = await env.internal.Lobby_BadgeController.ensureHydrated()
    assert.equal(loggedOutSnap.isHydrated, false)
    assert.equal(env.rpcCalls.length, 0)

    env.login()
    env.internal.AppSessions_NavigationStore.resetRoute({ type: 'MpwMyWarList' })
    env.emitPushBadge({
      myTurnWarArray: [{ warId: 42, warType: 1 }],
    })

    // Returning to Lobby or GameShown within 15s is skipped.
    env.clock.advance(14_999)
    env.internal.AppSessions_NavigationStore.resetRoute({ type: 'Lobby' })
    env.internal.Notifications_Dispatcher.dispatch('GameShown')
    await flushMicrotasks()
    assert.equal(env.rpcCalls.length, 0)

    // At 15s cooldown expiry, GameShown triggers a soft refresh.
    env.clock.advance(1)
    env.internal.Notifications_Dispatcher.dispatch('GameShown')
    assert.equal(env.rpcCalls.length, 1)
    env.replyBadge(env.rpcCalls[0], { myTurnWarArray: [{ warId: 42, warType: 1 }] })
    await flushMicrotasks()

    // Return to Lobby after another 15s triggers a soft refresh.
    env.internal.AppSessions_NavigationStore.resetRoute({ type: 'MpwMyWarList' })
    env.clock.advance(15_000)
    env.internal.AppSessions_NavigationStore.resetRoute({ type: 'Lobby' })
    assert.equal(env.rpcCalls.length, 2)
    env.replyBadge(env.rpcCalls[1], { myTurnWarArray: [{ warId: 42, warType: 1 }] })
    await flushMicrotasks()

    // Silent refresh while disconnected returns early without sending RPC or firing toast.
    env.disconnect()
    await env.internal.Lobby_BadgeController.refreshNow()
    assert.equal(env.rpcCalls.length, 2)
    assert.equal(env.getFeedbackToastCount(), 0)

    // Reconnect and verify disconnect cancels debounce, preserves snapshot, and guards stale in-flight replies.
    env.reconnect()
    const inFlight = env.internal.Lobby_BadgeController.refreshNow()
    assert.equal(env.rpcCalls.length, 3)

    env.internal.Notifications_Dispatcher.dispatch('MsgMcrDeleteRoom', { msg: {} })
    const timersBeforeDisconnect = env.clock.pendingCount()
    assert.ok(timersBeforeDisconnect >= 1)

    const staleCall = env.rpcCalls[2]
    env.internal.AppSessions_DomainReadModelRegistry.handleNetworkDisconnected()
    assert.equal(env.clock.pendingCount(), timersBeforeDisconnect - 1)
    assert.equal(env.internal.Lobby_BadgeStore.getSnapshot().hasMyTurnMcwWar, true)

    env.replyBadge(staleCall, { reviewingMapCount: 99 })
    await inFlight
    await flushMicrotasks()
    assert.equal(env.internal.Lobby_BadgeStore.getSnapshot().server.reviewingMapCount, 0)
    assert.equal(env.internal.Lobby_BadgeStore.getSnapshot().hasMyTurnMcwWar, true)

    // Logout clears Lobby_BadgeStore completely.
    env.internal.AppSessions_DomainReadModelRegistry.handleUserLogout()
    assert.equal(env.internal.Lobby_BadgeStore.getSnapshot().isHydrated, false)
    assert.equal(env.internal.Lobby_BadgeStore.getSnapshot().hasMyTurnMcwWar, false)
    assert.equal(env.internal.Lobby_BadgeStore.getLastSyncedAtMs(), null)
  } finally {
    env.cleanup()
  }
})
