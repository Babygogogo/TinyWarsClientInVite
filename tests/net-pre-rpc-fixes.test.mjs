import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

const desktopNavigator = {
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
  language: 'en-US',
  platform: 'Win32',
  maxTouchPoints: 0,
}

function createMockConsole() {
  const calls = {
    trace: [],
    debug: [],
    log: [],
    info: [],
    warn: [],
    error: [],
    assert: [],
  }
  const mockConsole = {
    trace: (...args) => calls.trace.push(args),
    debug: (...args) => calls.debug.push(args),
    log: (...args) => calls.log.push(args),
    info: (...args) => calls.info.push(args),
    warn: (...args) => calls.warn.push(args),
    error: (...args) => calls.error.push(args),
    assert: (...args) => calls.assert.push(args),
  }
  return { mockConsole, calls }
}

function createMockWebSocketClass() {
  const instances = []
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
      this.sent = []
      this.closeCalls = 0
      this.listeners = new Map()
      instances.push(this)
    }
    addEventListener(type, listener) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set())
      this.listeners.get(type).add(listener)
    }
    removeEventListener(type, listener) {
      this.listeners.get(type)?.delete(listener)
    }
    send(data) {
      this.sent.push(data)
    }
    close() {
      ++this.closeCalls
      this.readyState = MockWebSocket.CLOSED
    }
    emit(type, event = {}) {
      for (const listener of [...(this.listeners.get(type) ?? [])]) {
        listener(event)
      }
    }
  }
  return { MockWebSocket, instances }
}

function toArrayBuffer(bytes, requestId = 0) {
  const frame = new Uint8Array(4 + bytes.byteLength)
  new DataView(frame.buffer, frame.byteOffset, 4).setUint32(0, requestId, true)
  frame.set(bytes, 4)
  return frame.buffer
}

function readRequestId(frame) {
  return new DataView(frame.buffer, frame.byteOffset, 4).getUint32(0, true)
}

function spyToJson(cls, counter, key) {
  const original = cls.prototype.toJson
  cls.prototype.toJson = function (...args) {
    counter[key] = (counter[key] ?? 0) + 1
    return original.apply(this, args)
  }
  return () => {
    cls.prototype.toJson = original
  }
}

function createDeferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function flushAsync() {
  await Promise.resolve()
  await new Promise(resolve => setTimeout(resolve, 10))
}

test('Logger predicates and WebsocketConnection lazy receive logging avoid toJson() and JSON.stringify when LOG_LEVEL is Off', async () => {
  // Non-DEVELOP environment: LOG_LEVEL = Off
  {
    const { MockWebSocket, instances } = createMockWebSocketClass()
    const { mockConsole, calls } = createMockConsole()
    const load = await loadInternalModules({
      WebSocket: MockWebSocket,
      Uint8Array: globalThis.Uint8Array,
      ArrayBuffer: globalThis.ArrayBuffer,
      navigator: desktopNavigator,
      window: { URL, Number, GAME_VERSION: 'Test', console: mockConsole },
    })

    const logger = await load(path.join(srcDir, 'Logger.ts'))
    const { WebsocketConnection } = await load(path.join(srcDir, 'networks', 'WebsocketConnection.ts'))
    const { MessageContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MessageContainer.ts'))
    const { MsgCommonHeartbeat } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgCommonHeartbeat.ts'))
    const { S: MsgCommonHeartbeatS } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgCommonHeartbeat', 'S.ts'))

    assert.equal(logger.isLogEnabled(), false)
    assert.equal(logger.isDebugEnabled(), false)

    let dumpToJsonCalls = 0
    logger.dump({
      toJSON() {
        ++dumpToJsonCalls
        return { heavy: true }
      },
    })
    assert.equal(dumpToJsonCalls, 0)
    assert.equal(calls.log.length, 0)

    const payload = MessageContainer.fromJson({
      MsgCommonHeartbeat: { s: { counter: 1, timestamp: 1700000123 } },
    }).encode()

    const toJsonCalls = {}
    const restoreA = spyToJson(MsgCommonHeartbeat, toJsonCalls, 'msg')
    const restoreB = spyToJson(MsgCommonHeartbeatS, toJsonCalls, 's')
    try {
      const received = []
      const conn = new WebsocketConnection({
        callbackOnConnectionOpened: () => {},
        callbackOnConnectionClosed: () => {},
        callbackOnConnectionErrored: () => {},
        callbackOnConnectionData: (_c, container) => received.push(container),
      })
      conn.connect('ws://example.test/ws')
      const ws = instances[0]
      ws.readyState = MockWebSocket.OPEN
      ws.emit('open')
      ws.emit('message', { data: toArrayBuffer(payload) })

      assert.equal(received.length, 1)
      assert.equal(toJsonCalls.msg ?? 0, 0)
      assert.equal(toJsonCalls.s ?? 0, 0)
      assert.equal(calls.log.length, 0)
    } finally {
      restoreA()
      restoreB()
    }
  }

  // DEVELOP environment: LOG_LEVEL = All
  {
    const { MockWebSocket, instances } = createMockWebSocketClass()
    const { mockConsole, calls } = createMockConsole()
    const load = await loadInternalModules({
      WebSocket: MockWebSocket,
      Uint8Array: globalThis.Uint8Array,
      ArrayBuffer: globalThis.ArrayBuffer,
      navigator: desktopNavigator,
      window: { URL, Number, GAME_VERSION: 'Test', CLIENT_VERSION: 'DEVELOP', console: mockConsole },
    })

    const logger = await load(path.join(srcDir, 'Logger.ts'))
    const { WebsocketConnection } = await load(path.join(srcDir, 'networks', 'WebsocketConnection.ts'))
    const { MessageContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MessageContainer.ts'))
    const { MsgCommonHeartbeat } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgCommonHeartbeat.ts'))

    assert.equal(logger.isLogEnabled(), true)
    assert.equal(logger.isDebugEnabled(), true)

    const payload = MessageContainer.fromJson({
      MsgCommonHeartbeat: { s: { counter: 2, timestamp: 1700000456 } },
    }).encode()

    const toJsonCalls = {}
    const restore = spyToJson(MsgCommonHeartbeat, toJsonCalls, 'msg')
    try {
      const conn = new WebsocketConnection({
        callbackOnConnectionOpened: () => {},
        callbackOnConnectionClosed: () => {},
        callbackOnConnectionErrored: () => {},
        callbackOnConnectionData: () => {},
      })
      conn.connect('ws://example.test/ws')
      const ws = instances[0]
      ws.readyState = MockWebSocket.OPEN
      ws.emit('open')
      ws.emit('message', { data: toArrayBuffer(payload) })

      assert.equal(toJsonCalls.msg, 1)
      assert.equal(calls.log.length, 1)
      assert.equal(calls.log[0][0], '%cNetManager receive: ')
    } finally {
      restore()
    }
  }
})

test('Networks_Manager reads response errorCode via getErrorCode() without calling toJson() and handles push messages without getErrorCode', async () => {
  const { MockWebSocket, instances } = createMockWebSocketClass()
  const { mockConsole } = createMockConsole()
  const load = await loadInternalModules({
    WebSocket: MockWebSocket,
    Uint8Array: globalThis.Uint8Array,
    ArrayBuffer: globalThis.ArrayBuffer,
    navigator: desktopNavigator,
    window: { URL, Number, GAME_VERSION: 'Test', console: mockConsole },
  })

  const manager = await load(path.join(srcDir, 'networks', 'Manager.ts'))
  const { MessageCodes } = await load(path.join(srcDir, 'networks', 'MessageCodes.ts'))
  const { ServerErrorCode } = await load(path.join(srcDir, 'utils', 'ServerErrorCode.ts'))
  const { MessageContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MessageContainer.ts'))
  const { MsgCommonHeartbeat } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgCommonHeartbeat.ts'))
  const { S: MsgCommonHeartbeatS } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgCommonHeartbeat', 'S.ts'))
  const { MsgMpwCommonHandleBoot } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgMpwCommonHandleBoot.ts'))
  const { S: MsgMpwCommonHandleBootS } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgMpwCommonHandleBoot', 'S.ts'))
  const { MsgMpwCommonBroadcastGameStart } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgMpwCommonBroadcastGameStart.ts'))
  const { S: MsgMpwCommonBroadcastGameStartS } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgMpwCommonBroadcastGameStart', 'S.ts'))

  const serverErrors = []
  manager.setFeedbackHandler({
    onServerError: code => serverErrors.push(code),
  })

  const receivedPush = []
  const unsub = manager.addPushListeners([
    {
      msgCode: MessageCodes.MsgMpwCommonBroadcastGameStart,
      callback: data => receivedPush.push(data),
    },
  ])

  const normalErrBytes = MessageContainer.fromJson({
    MsgCommonHeartbeat: { s: { errorCode: ServerErrorCode.ExeUserLogin_DoExecute_0001 } },
  }).encode()
  const freqErrBytes = MessageContainer.fromJson({
    MsgCommonHeartbeat: { s: { errorCode: ServerErrorCode.Common_RequestTooFrequent_0001 } },
  }).encode()
  const bootErrBytes = MessageContainer.fromJson({
    MsgMpwCommonHandleBoot: { s: { errorCode: ServerErrorCode.ExeUserLogin_DoExecute_0001 } },
  }).encode()
  const pushBytes = MessageContainer.fromJson({
    MsgMpwCommonBroadcastGameStart: { s: { warId: 42, playerInfoList: [] } },
  }).encode()

  const toJsonCalls = {}
  const restores = [
    spyToJson(MsgCommonHeartbeat, toJsonCalls, 'heartbeat'),
    spyToJson(MsgCommonHeartbeatS, toJsonCalls, 'heartbeatS'),
    spyToJson(MsgMpwCommonHandleBoot, toJsonCalls, 'boot'),
    spyToJson(MsgMpwCommonHandleBootS, toJsonCalls, 'bootS'),
    spyToJson(MsgMpwCommonBroadcastGameStart, toJsonCalls, 'push'),
    spyToJson(MsgMpwCommonBroadcastGameStartS, toJsonCalls, 'pushS'),
  ]
  try {
    manager.init()
    const ws = instances[0]
    ws.readyState = MockWebSocket.OPEN
    ws.emit('open')

    const p1 = manager.request('MsgCommonHeartbeat', c => c.setCounter(1))
    ws.emit('message', { data: toArrayBuffer(normalErrBytes, readRequestId(ws.sent.at(-1))) })
    await p1

    const p2 = manager.request('MsgCommonHeartbeat', c => c.setCounter(2))
    ws.emit('message', { data: toArrayBuffer(freqErrBytes, readRequestId(ws.sent.at(-1))) })
    await p2

    const p3 = manager.request('MsgMpwCommonHandleBoot', () => {}, { silentErrorToast: true })
    ws.emit('message', { data: toArrayBuffer(bootErrBytes, readRequestId(ws.sent.at(-1))) })
    await p3

    ws.emit('message', { data: toArrayBuffer(pushBytes, 0) })

    assert.deepEqual(serverErrors, [ServerErrorCode.ExeUserLogin_DoExecute_0001])
    assert.equal(receivedPush.length, 1)
    assert.equal(receivedPush[0].getWarId(), 42)
    assert.equal(Object.values(toJsonCalls).reduce((a, b) => a + b, 0), 0)
  } finally {
    unsub()
    manager.setFeedbackHandler(null)
    for (const restore of restores) restore()
  }
})

test('NetMessageDispatcher isolates synchronous throws and async rejections without breaking subsequent listeners or triggering unhandledRejection', async () => {
  const { MockWebSocket, instances } = createMockWebSocketClass()
  const { mockConsole, calls } = createMockConsole()
  const load = await loadInternalModules({
    WebSocket: MockWebSocket,
    Uint8Array: globalThis.Uint8Array,
    ArrayBuffer: globalThis.ArrayBuffer,
    navigator: desktopNavigator,
    window: { URL, Number, GAME_VERSION: 'Test', CLIENT_VERSION: 'DEVELOP', console: mockConsole },
  })

  const manager = await load(path.join(srcDir, 'networks', 'Manager.ts'))
  const { MessageCodes } = await load(path.join(srcDir, 'networks', 'MessageCodes.ts'))
  const { MessageContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MessageContainer.ts'))

  const unhandled = []
  const onUnhandled = reason => unhandled.push(reason)
  process.on('unhandledRejection', onUnhandled)

  const syncError = new Error('sync listener boom')
  const asyncError = new Error('async listener boom')
  const healthyCalls = []

  const unsub = manager.addPushListeners([
    {
      msgCode: MessageCodes.MsgCommonHeartbeat,
      callback: () => { throw syncError },
    },
    {
      msgCode: MessageCodes.MsgCommonHeartbeat,
      callback: async () => { throw asyncError },
    },
    {
      msgCode: MessageCodes.MsgCommonHeartbeat,
      callback: data => healthyCalls.push(data.getCounter()),
    },
  ])

  try {
    manager.init()
    const ws = instances[0]
    ws.readyState = MockWebSocket.OPEN
    ws.emit('open')

    const bytes = MessageContainer.fromJson({
      MsgCommonHeartbeat: { s: { counter: 7, timestamp: 123 } },
    }).encode()
    ws.emit('message', { data: toArrayBuffer(bytes) })

    await flushAsync()

    assert.deepEqual(healthyCalls, [7])
    assert.equal(unhandled.length, 0)
    assert.equal(
      calls.error.some(args => args[0] === '[NetMessageDispatcher] Listener error for MsgCommonHeartbeat:' && args[1] === syncError),
      true,
    )
    assert.equal(
      calls.error.some(args => args[0] === '[NetMessageDispatcher] Async listener error for MsgCommonHeartbeat:' && args[1] === asyncError),
      true,
    )
  } finally {
    unsub()
    process.off('unhandledRejection', onUnhandled)
  }
})

test('SpmProxy._onMsgSpmGetAllWarSaveSlotTimestamps awaits model update before dispatching notification and isolates rejection', async () => {
  const { MockWebSocket, instances } = createMockWebSocketClass()
  const { mockConsole, calls } = createMockConsole()
  const load = await loadInternalModules({
    WebSocket: MockWebSocket,
    Uint8Array: globalThis.Uint8Array,
    ArrayBuffer: globalThis.ArrayBuffer,
    navigator: desktopNavigator,
    window: { URL, Number, GAME_VERSION: 'Test', CLIENT_VERSION: 'DEVELOP', console: mockConsole },
  })

  const manager = await load(path.join(srcDir, 'networks', 'Manager.ts'))
  const messageCodes = await load(path.join(srcDir, 'networks', 'MessageCodes.ts'))
  const dispatcher = await load(path.join(srcDir, 'notifications', 'Dispatcher.ts'))
  const { MessageContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MessageContainer.ts'))
  const { ServerErrorCode } = await load(path.join(srcDir, 'utils', 'ServerErrorCode.ts'))

  const deferredQueue = []
  const updateCalls = []
  const failedCalls = []
  const spmModelMock = {
    updateOnMsgSpmGetAllWarSaveSlotTimestamps: data => {
      updateCalls.push(data)
      const deferred = deferredQueue.shift()
      assert.ok(deferred, 'Expected a prepared deferred promise')
      return deferred.promise
    },
    updateOnFailedMsgSpmGetAllWarSaveSlotTimestamps: data => {
      failedCalls.push(data)
    },
  }

  const spmProxyPath = path.join(srcDir, 'singlePlayerMode', 'model', 'SpmProxy.ts')
  const spmProxyCode = ts.transpileModule(readFileSync(spmProxyPath, 'utf8'), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2023,
      module: ts.ModuleKind.ESNext,
      verbatimModuleSyntax: true,
    },
  }).outputText

  const proxyContext = vm.createContext({ console })
  const spmProxyMod = new vm.SourceTextModule(spmProxyCode, {
    context: proxyContext,
    identifier: spmProxyPath,
  })
  const internalExports = {
    Helpers_Gzip: {},
    Helpers_Misc: {},
    Networks_Manager: manager,
    Networks_MessageCodes: messageCodes,
    Notifications_Dispatcher: dispatcher,
    SinglePlayerMode_Model_SpmModel: spmModelMock,
    SinglePlayerWars_ProviderForDualWars: {},
    SinglePlayerWars_War: {},
    SingleRankedWars_War: {},
  }
  const internalStub = new vm.SyntheticModule(Object.keys(internalExports), function () {
    for (const [k, v] of Object.entries(internalExports)) {
      this.setExport(k, v)
    }
  }, { context: proxyContext, identifier: 'internal-stub' })

  await spmProxyMod.link(async specifier => {
    if (specifier === '../../internal.ts') {
      return internalStub
    }
    throw new Error(`Unexpected runtime import from SpmProxy.ts: ${specifier}`)
  })
  await spmProxyMod.evaluate()

  const unhandled = []
  const onUnhandled = reason => unhandled.push(reason)
  process.on('unhandledRejection', onUnhandled)

  const notifications = []
  const onNotified = payload => notifications.push(payload)
  dispatcher.addEventListener('MsgSpmGetAllWarSaveSlotTimestamps', onNotified)

  try {
    spmProxyMod.namespace.init()
    manager.init()
    const ws = instances[0]
    ws.readyState = MockWebSocket.OPEN
    ws.emit('open')

    // 1. Ordering case: notification waits until updateOnMsgSpmGetAllWarSaveSlotTimestamps resolves.
    const d1 = createDeferred()
    deferredQueue.push(d1)
    const okBytes = MessageContainer.fromJson({
      MsgSpmGetAllWarSaveSlotTimestamps: { s: { infoArray: [{ slotIndex: 3, timestamp: 12345 }] } },
    }).encode()
    ws.emit('message', { data: toArrayBuffer(okBytes) })

    await flushAsync()
    assert.equal(updateCalls.length, 1)
    assert.equal(notifications.length, 0)

    d1.resolve()
    await flushAsync()
    assert.equal(notifications.length, 1)
    assert.equal(notifications[0].msg, updateCalls[0])
    assert.equal(notifications[0].msg.getInfoArray()[0].getSlotIndex(), 3)

    // 2. Rejection isolation case: rejected update does not dispatch notification or trigger unhandledRejection.
    const d2 = createDeferred()
    const rejectErr = new Error('spm update failed')
    deferredQueue.push(d2)
    ws.emit('message', { data: toArrayBuffer(okBytes) })

    await flushAsync()
    assert.equal(updateCalls.length, 2)
    assert.equal(notifications.length, 1)

    d2.reject(rejectErr)
    await flushAsync()
    assert.equal(notifications.length, 1)
    assert.equal(unhandled.length, 0)
    assert.equal(
      calls.error.some(args => args[0] === '[NetMessageDispatcher] Async listener error for MsgSpmGetAllWarSaveSlotTimestamps:' && args[1] === rejectErr),
      true,
    )

    // 3. Error-code case: delegates to updateOnFailedMsgSpmGetAllWarSaveSlotTimestamps and skips notification.
    const errBytes = MessageContainer.fromJson({
      MsgSpmGetAllWarSaveSlotTimestamps: {
        s: { errorCode: ServerErrorCode.ExeUserLogin_DoExecute_0001, infoArray: [] },
      },
    }).encode()
    ws.emit('message', { data: toArrayBuffer(errBytes) })

    await flushAsync()
    assert.equal(failedCalls.length, 1)
    assert.equal(failedCalls[0].getErrorCode(), ServerErrorCode.ExeUserLogin_DoExecute_0001)
    assert.equal(updateCalls.length, 2)
    assert.equal(notifications.length, 1)
  } finally {
    dispatcher.removeEventListener('MsgSpmGetAllWarSaveSlotTimestamps', onNotified)
    process.off('unhandledRejection', onUnhandled)
  }
})

test('Phase 3 dead protocol messages and _btnDeleteAllSpmRank button are removed from MessageCodes and AllSkins.json', async () => {
  const { mockConsole } = createMockConsole()
  const load = await loadInternalModules({
    Uint8Array: globalThis.Uint8Array,
    ArrayBuffer: globalThis.ArrayBuffer,
    navigator: desktopNavigator,
    window: { URL, Number, GAME_VERSION: 'Test', console: mockConsole },
  })

  const { MessageCodes } = await load(path.join(srcDir, 'networks', 'MessageCodes.ts'))
  for (const removedName of [
    'MsgGmDeleteSpmAllScoreAndReplay',
    'MsgMmReloadAllMaps',
    'MsgReplayGetReplayIdArray',
  ]) {
    assert.equal(removedName in MessageCodes, false, `${removedName} should be removed from MessageCodes`)
  }
  assert.equal(487 in MessageCodes, false, 'Wire field 487 should be reserved, not mapped in MessageCodes')
  assert.equal(122 in MessageCodes, false, 'Wire field 122 should be reserved, not mapped in MessageCodes')

  const allSkins = JSON.parse(readFileSync(path.join(srcDir, 'assets', 'resource', 'AllSkins.json'), 'utf8'))
  const userGmSkin = allSkins['users/UserGameManagementPanel.exml']
  assert.ok(userGmSkin, 'users/UserGameManagementPanel.exml must remain in AllSkins.json')
  assert.equal(
    JSON.stringify(userGmSkin).includes('_btnDeleteAllSpmRank'),
    false,
    '_btnDeleteAllSpmRank should be removed from UserGameManagementPanel skin',
  )
})
