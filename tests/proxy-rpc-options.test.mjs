import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import ts from 'typescript'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

function collectProxyAndGatewayFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      collectProxyAndGatewayFiles(full, out)
    } else if (/(?:Proxy|Gateway)\.ts$/.test(entry.name)) {
      const rel = path.relative(root, full).split(path.sep).join('/')
      if (rel !== 'src/singlePlayerWars/LocalGateway.ts') {
        out.push(rel)
      }
    }
  }
  return out.sort()
}

test('AST guard: all server Proxies/Gateways expose optional trailing RpcRequestOptions and forward it to every Networks_Manager.request()', () => {
  const files = collectProxyAndGatewayFiles(srcDir)
  assert.ok(files.length >= 28, `Expected at least 28 server Proxy/Gateway files, found ${files.length}`)

  const violations = []
  let totalReqFunctions = 0
  let totalRequestCalls = 0

  for (const rel of files) {
    const sourceText = readFileSync(path.join(root, rel), 'utf8')
    const sf = ts.createSourceFile(rel, sourceText, ts.ScriptTarget.Latest, true)

    const visit = (node, enclosingFn) => {
      let currentFn = enclosingFn
      if (ts.isFunctionDeclaration(node) && node.name) {
        const fnName = node.name.text
        const isExported = node.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword) === true
        let trailingOptionParamName = null

        if (isExported && fnName.startsWith('req')) {
          ++totalReqFunctions
          if (node.parameters.length === 0) {
            violations.push(`${rel}:${fnName} has no trailing RpcRequestOptions parameter`)
          } else {
            const lastParam = node.parameters[node.parameters.length - 1]
            const isOptional = lastParam.questionToken != null
            const isIdent = ts.isIdentifier(lastParam.name)
            const typeText = lastParam.type?.getText(sf) ?? ''
            if (!isOptional || !isIdent || !/\bRpcRequestOptions\b/.test(typeText)) {
              violations.push(`${rel}:${fnName} last parameter must be optional Identifier typed with RpcRequestOptions (got: ${lastParam.getText(sf)})`)
            } else {
              trailingOptionParamName = lastParam.name.text
            }
          }
        }

        currentFn = { fnName, isExported, trailingOptionParamName }
      }

      if (ts.isCallExpression(node) && node.expression.getText(sf) === 'Networks_Manager.request') {
        ++totalRequestCalls
        const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1
        if (node.arguments.length < 3) {
          violations.push(`${rel}:${line} Networks_Manager.request() missing 3rd options argument`)
        } else {
          const arg3 = node.arguments[2]
          const isAllowedChatHelper = rel === 'src/chat/Gateway.ts' && currentFn?.fnName === '_executeGetAllMessagesSync'
          const expectedParamName = isAllowedChatHelper ? 'rpcOptions' : currentFn?.trailingOptionParamName

          if (expectedParamName == null) {
            violations.push(`${rel}:${line} Networks_Manager.request() called inside unexpected function ${currentFn?.fnName ?? '<top-level>'}`)
          } else if (ts.isIdentifier(arg3)) {
            if (isAllowedChatHelper || arg3.text !== expectedParamName) {
              violations.push(`${rel}:${line} Networks_Manager.request() 3rd arg "${arg3.text}" must match "${expectedParamName}" (merged in _executeGetAllMessagesSync)`)
            }
          } else if (
            ts.isCallExpression(arg3)
            && arg3.expression.getText(sf) === 'Networks_Manager.mergeRpcRequestOptions'
            && arg3.arguments.length === 2
            && ts.isIdentifier(arg3.arguments[1])
            && arg3.arguments[1].text === expectedParamName
          ) {
            // Valid default-merged options forwarding.
          } else {
            violations.push(`${rel}:${line} Networks_Manager.request() has invalid 3rd arg: ${arg3.getText(sf)}`)
          }
        }
      }

      if (
        rel === 'src/chat/Gateway.ts'
        && currentFn?.fnName === 'reqGetAllMessages'
        && ts.isCallExpression(node)
        && node.expression.getText(sf) === '_executeGetAllMessagesSync'
      ) {
        const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1
        const argText = node.arguments[0]?.getText(sf) ?? ''
        if (/signal/.test(argText)) {
          violations.push(`${rel}:${line} _executeGetAllMessagesSync must not receive caller signal directly: ${argText}`)
        }
      }

      ts.forEachChild(node, child => visit(child, currentFn))
    }

    visit(sf, null)
  }

  assert.ok(totalReqFunctions >= 302, `Expected at least 302 exported req* functions, found ${totalReqFunctions}`)
  assert.ok(totalRequestCalls >= 302, `Expected at least 302 Networks_Manager.request() calls, found ${totalRequestCalls}`)
  assert.deepEqual(violations, [])
})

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
    this.listeners = new Map()
    MockWebSocket.instances.push(this)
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
    this.readyState = MockWebSocket.CLOSED
  }
  emit(type, event = {}) {
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
      listener(event)
    }
  }
}
MockWebSocket.instances = []

function makeFrame(requestId, payload) {
  const frame = new Uint8Array(4 + payload.byteLength)
  new DataView(frame.buffer, frame.byteOffset, 4).setUint32(0, requestId, true)
  frame.set(payload, 4)
  return frame.buffer
}

function readFrame(frame) {
  return {
    requestId: new DataView(frame.buffer, frame.byteOffset, 4).getUint32(0, true),
    payload: frame.subarray(4),
  }
}

function createManualTimers() {
  let nextId = 0
  const timeouts = new Map()
  return {
    timeouts,
    setTimeout: (cb, delay) => {
      const id = ++nextId
      timeouts.set(id, { cb, delay })
      return id
    },
    clearTimeout: id => {
      timeouts.delete(id)
    },
  }
}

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

async function createProxyEnv() {
  MockWebSocket.instances = []
  const timers = createManualTimers()
  const silentConsole = {
    trace: () => {},
    debug: () => {},
    log: () => {},
    info: () => {},
    warn: () => {},
    error: () => {},
    assert: () => {},
  }
  const load = await loadInternalModules({
    WebSocket: MockWebSocket,
    Uint8Array: globalThis.Uint8Array,
    ArrayBuffer: globalThis.ArrayBuffer,
    navigator: {
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      language: 'en-US',
      platform: 'Win32',
      maxTouchPoints: 0,
    },
    console: silentConsole,
    window: { URL, Number, GAME_VERSION: 'Test', console: silentConsole },
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
  })
  const manager = await load(path.join(srcDir, 'networks', 'Manager.ts'))
  const { ServerErrorCode } = await load(path.join(srcDir, 'utils', 'ServerErrorCode.ts'))
  const { MessageContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MessageContainer.ts'))
  const usersProxy = await load(path.join(srcDir, 'users', 'Proxy.ts'))
  const mpwProxy = await load(path.join(srcDir, 'multiPlayerWar', 'model', 'MpwProxy.ts'))
  const gmProxy = await load(path.join(srcDir, 'gm', 'model', 'GmProxy.ts'))
  const timerProxy = await load(path.join(srcDir, 'timer', 'TimerProxy.ts'))

  const serverErrors = []
  manager.setFeedbackHandler({
    onServerError: code => serverErrors.push(code),
  })
  manager.init()
  const ws = MockWebSocket.instances.at(-1)
  ws.readyState = MockWebSocket.OPEN
  ws.emit('open')

  const respondError = reqFrame => {
    const { requestId } = readFrame(reqFrame)
    ws.emit('message', {
      data: makeFrame(
        requestId,
        MessageContainer.fromJson({
          MsgCommonError: { s: { errorCode: ServerErrorCode.NetService_Dispatch_0000 } },
        }).encode(),
      ),
    })
  }

  return {
    timers,
    ws,
    serverErrors,
    ServerErrorCode,
    usersProxy,
    mpwProxy,
    gmProxy,
    timerProxy,
    respondError,
  }
}

test('Representative Proxies forward signal/silentErrorToast/timeoutMs and preserve defaults via mergeRpcRequestOptions', async () => {
  const env = await createProxyEnv()

  // 1. Users_Proxy.reqUserGetPublicInfo: pre-abort sends 0 frames; silentErrorToast suppresses toast.
  const preSig = createTrackedAbortSignal()
  preSig.abort()
  const rPre = await env.usersProxy.reqUserGetPublicInfo(101, { signal: preSig.signal })
  assert.deepEqual({ ...rPre }, { ok: false, reason: 'aborted' })
  assert.equal(env.ws.sent.length, 0)

  const pPub = env.usersProxy.reqUserGetPublicInfo(101, { silentErrorToast: true })
  env.respondError(env.ws.sent.at(-1))
  assert.equal((await pPub).reason, 'serverError')
  assert.deepEqual(env.serverErrors, [])

  // 2. Users_Proxy.reqUserGetUsersByNickname: in-flight abort clears timer and cleans up listener.
  const nickSig = createTrackedAbortSignal()
  const pNick = env.usersProxy.reqUserGetUsersByNickname('Alice', true, { signal: nickSig.signal })
  assert.equal(env.timers.timeouts.size, 1)
  nickSig.abort()
  assert.deepEqual({ ...(await pNick) }, { ok: false, reason: 'aborted' })
  assert.equal(env.timers.timeouts.size, 0)
  assert.deepEqual(nickSig.getStats(), { addCalls: 1, removeCalls: 1, activeListeners: 0 })

  // 3. Users_Proxy.reqUserGetPublicInfoArray: default 60_000ms preserved when passing silentErrorToast; overridable.
  const pArrDefault = env.usersProxy.reqUserGetPublicInfoArray([1, 2])
  assert.equal([...env.timers.timeouts.values()].at(-1).delay, 60_000)
  env.respondError(env.ws.sent.at(-1))
  await pArrDefault
  assert.equal(env.serverErrors.length, 1)

  const pArrSilent = env.usersProxy.reqUserGetPublicInfoArray([1, 2], { silentErrorToast: true })
  assert.equal([...env.timers.timeouts.values()].at(-1).delay, 60_000)
  env.respondError(env.ws.sent.at(-1))
  await pArrSilent
  assert.equal(env.serverErrors.length, 1)

  const pArrOverride = env.usersProxy.reqUserGetPublicInfoArray([1, 2], { timeoutMs: 5_000 })
  assert.equal([...env.timers.timeouts.values()].at(-1).delay, 5_000)
  env.respondError(env.ws.sent.at(-1))
  await pArrOverride
  assert.equal(env.serverErrors.length, 2)

  // 4. Users_Proxy.reqLoginBySessionToken: strips custom isPersistent and forwards timeoutMs + silentErrorToast.
  const pTok = env.usersProxy.reqLoginBySessionToken('tok', true, {
    isPersistent: true,
    silentErrorToast: true,
    timeoutMs: 7_500,
  })
  assert.equal([...env.timers.timeouts.values()].at(-1).delay, 7_500)
  env.respondError(env.ws.sent.at(-1))
  assert.equal((await pTok).reason, 'serverError')
  assert.equal(env.serverErrors.length, 2)

  // 5. MpwProxy.reqMpwCommonHandleBoot: default silentErrorToast:true; false overrides; signal preserves default.
  const pBootDefault = env.mpwProxy.reqMpwCommonHandleBoot(42)
  env.respondError(env.ws.sent.at(-1))
  await pBootDefault
  assert.equal(env.serverErrors.length, 2)

  const pBootToast = env.mpwProxy.reqMpwCommonHandleBoot(42, { silentErrorToast: false })
  env.respondError(env.ws.sent.at(-1))
  await pBootToast
  assert.equal(env.serverErrors.length, 3)

  const bootSig = createTrackedAbortSignal()
  const pBootAbort = env.mpwProxy.reqMpwCommonHandleBoot(42, { signal: bootSig.signal })
  const bootReq = env.ws.sent.at(-1)
  bootSig.abort()
  assert.deepEqual({ ...(await pBootAbort) }, { ok: false, reason: 'aborted' })
  env.respondError(bootReq)
  assert.equal(env.serverErrors.length, 3)
  assert.deepEqual(bootSig.getStats(), { addCalls: 1, removeCalls: 1, activeListeners: 0 })

  // 6. GmProxy.reqGmUpdateReplayInfo: default 120_000ms preserved when passing silentErrorToast; overridable.
  const pGmDefault = env.gmProxy.reqGmUpdateReplayInfo(1, 2)
  assert.equal([...env.timers.timeouts.values()].at(-1).delay, 120_000)
  env.respondError(env.ws.sent.at(-1))
  await pGmDefault
  assert.equal(env.serverErrors.length, 4)

  const pGmSilent = env.gmProxy.reqGmUpdateReplayInfo(1, 2, { silentErrorToast: true })
  assert.equal([...env.timers.timeouts.values()].at(-1).delay, 120_000)
  env.respondError(env.ws.sent.at(-1))
  await pGmSilent
  assert.equal(env.serverErrors.length, 4)

  const pGmOverride = env.gmProxy.reqGmUpdateReplayInfo(1, 2, { timeoutMs: 8_000 })
  assert.equal([...env.timers.timeouts.values()].at(-1).delay, 8_000)
  env.respondError(env.ws.sent.at(-1))
  await pGmOverride
  assert.equal(env.serverErrors.length, 5)

  // 7. TimerProxy.reqCommonHeartbeat: default 9_000ms preserved when passing signal.
  const hbSig = createTrackedAbortSignal()
  const pHb = env.timerProxy.reqCommonHeartbeat(7, { signal: hbSig.signal })
  assert.equal([...env.timers.timeouts.values()].at(-1).delay, 9_000)
  hbSig.abort()
  assert.deepEqual({ ...(await pHb) }, { ok: false, reason: 'aborted' })
  assert.equal(env.timers.timeouts.size, 0)
  assert.deepEqual(hbSig.getStats(), { addCalls: 1, removeCalls: 1, activeListeners: 0 })
})
