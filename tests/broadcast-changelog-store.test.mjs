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

test('Broadcasts_Store and Broadcasts_Provider.MessageDataResource obey immutable store & public lifecycle contracts', async () => {
  const load = await loadInternalModules()
  const { BroadcastMessage } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Broadcast', 'BroadcastMessage.ts'))
  const realRegistry = await load(path.join(srcDir, 'appSessions', 'DomainReadModelRegistry.ts'))
  assert.deepEqual(
    realRegistry.getRegisteredEntries().find(e => e.id === 'Broadcasts_Store')
      ? { id: 'Broadcasts_Store', scope: realRegistry.getRegisteredEntries().find(e => e.id === 'Broadcasts_Store').scope }
      : null,
    { id: 'Broadcasts_Store', scope: 'public' },
  )
  assert.deepEqual(
    realRegistry.getRegisteredEntries().find(e => e.id === 'Broadcasts_Provider.MessageDataResource')
      ? { id: 'Broadcasts_Provider.MessageDataResource', scope: realRegistry.getRegisteredEntries().find(e => e.id === 'Broadcasts_Provider.MessageDataResource').scope }
      : null,
    { id: 'Broadcasts_Provider.MessageDataResource', scope: 'public' },
  )

  class MockRpcError extends Error {
    constructor(reason, errorCode) {
      super(errorCode != null ? `RPC failed: ${reason} (${errorCode})` : `RPC failed: ${reason}`)
      this.name = 'RpcError'
      this.reason = reason
      this.errorCode = errorCode
    }
  }
  const requestedIds = []
  let serverTime = 150
  const internal = {
    Logger: { warn: () => {} },
    Networks_Manager: {
      isConnected: () => true,
      RpcError: MockRpcError,
      mapRpcResult: (res, map) => {
        if (res.ok) return { ok: true, data: map(res.data) }
        if (res.reason === 'serverError') return { ok: false, reason: 'serverError', errorCode: res.errorCode }
        return res
      },
    },
    Utils_ServerErrorCode: {
      ServerErrorCode: { Common_RequestTooFrequent_0001: 3 },
    },
    Broadcasts_Gateway: {
      reqBroadcastGetMessageDataArray: (ids) => {
        if (ids.includes(40)) return Promise.resolve({ ok: false, reason: 'serverError', errorCode: 1234 })
        if (ids.includes(41)) return Promise.resolve({ ok: false, reason: 'timeout' })
        requestedIds.push(...ids)
        return new Promise(() => {})
      },
    },
    Timer_TimerModel: {
      getServerTimestamp: () => serverTime,
    },
  }

  const runTsModule = (relPath) => {
    const compiled = ts.transpileModule(
      readFileSync(path.join(srcDir, relPath), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const exportsObj = {}
    const ctx = {
      console,
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      exports: exportsObj,
      require(specifier) {
        if (specifier === '../internal.ts') return internal
        throw new Error(`Unexpected require in isolated Broadcasts_Provider test: ${specifier}`)
      },
    }
    vm.runInNewContext(compiled, ctx)
    return exportsObj
  }

  internal.Helpers_Misc = runTsModule('helpers/Misc.ts')
  internal.Numbers_Constants = runTsModule('numbers/Constants.ts')
  internal.Helpers_Collection = runTsModule('helpers/Collection.ts')
  internal.AuxiliaryTypes_ExternalStore = runTsModule('auxiliaryTypes/ExternalStore.ts')
  internal.AuxiliaryTypes_CachedDataAccessor = runTsModule('auxiliaryTypes/CachedDataAccessor.ts')
  internal.AuxiliaryTypes_ReadResource = runTsModule('auxiliaryTypes/ReadResource.ts')
  internal.AppSessions_DomainReadModelRegistry = runTsModule('appSessions/DomainReadModelRegistry.ts')
  internal.Broadcasts_Store = runTsModule('broadcasts/Store.ts')
  const Broadcasts_Provider = runTsModule('broadcasts/Provider.ts')

  const registry = internal.AppSessions_DomainReadModelRegistry
  const Broadcasts_Store = internal.Broadcasts_Store

  const s0 = Broadcasts_Store.getSnapshot()
  assert.equal(Object.isFrozen(s0), true)
  assert.equal(Object.isFrozen(s0.allMessageIdArray), true)
  assert.equal(s0.isLoaded, false)
  assert.equal(s0.revision, 0)

  const seen = []
  const unsub = Broadcasts_Store.subscribe(snap => seen.push(snap))

  // Caller mutation cannot leak into store snapshot.
  const callerIds = [10, 20]
  Broadcasts_Provider.setAllMessageIdArray(callerIds)
  callerIds.push(999)
  const s1 = Broadcasts_Store.getSnapshot()
  assert.equal(s1.isLoaded, true)
  assert.equal(s1.revision, 1)
  assert.deepEqual([...s1.allMessageIdArray], [10, 20])

  // Identical array after load is a no-op.
  assert.equal(Broadcasts_Store.setAllMessageIdArray([10, 20]), s1)
  assert.equal(seen.length, 1)

  // Returned copy from Provider cannot mutate store snapshot.
  const providerCopy = Broadcasts_Provider.getAllMessageIdArray()
  providerCopy.push(888)
  assert.deepEqual([...Broadcasts_Store.getSnapshot().allMessageIdArray], [10, 20])

  // MessageDataResource exposes read-only contract without mutators.
  assert.equal('setData' in Broadcasts_Provider.MessageDataResource, false)
  assert.equal('clearMemory' in Broadcasts_Provider.MessageDataResource, false)

  // Load message 10 (ongoing) and 20 (expired).
  const p10 = Broadcasts_Provider.getMessageData(10)
  const p20 = Broadcasts_Provider.getMessageData(20)
  await Promise.resolve()
  assert.deepEqual(requestedIds, [10, 20])
  assert.equal(Broadcasts_Provider.MessageDataResource.getSnapshot(10).status, 'loading')

  Broadcasts_Provider.updateOnMsgBroadcastGetMessageData({
    getMessageId: () => 10,
    getMessageData: () => BroadcastMessage.fromJson({ startTime: 100, endTime: 200, textList: [] }),
  })
  Broadcasts_Provider.updateOnMsgBroadcastGetMessageData({
    getMessageId: () => 20,
    getMessageData: () => BroadcastMessage.fromJson({ startTime: 10, endTime: 50, textList: [] }),
  })
  assert.notEqual(await p10, null)
  assert.notEqual(await p20, null)
  assert.equal(Broadcasts_Provider.MessageDataResource.getSnapshot(10).status, 'ready')
  assert.deepEqual([...await Broadcasts_Provider.getOngoingMessageIdArray()], [10])

  // RPC errors forward errorCode / reason directly to snapshot.error without retry.
  const pErrCode = Broadcasts_Provider.getMessageData(40)
  assert.equal(await pErrCode, null)
  const errSnap = Broadcasts_Provider.MessageDataResource.getSnapshot(40)
  assert.equal(errSnap.status, 'error')
  assert.equal(errSnap.error?.name, 'RpcError')
  assert.equal(errSnap.error?.errorCode, 1234)
  assert.equal(errSnap.isFetching, false)

  const pErrFallback = Broadcasts_Provider.getMessageData(41)
  assert.equal(await pErrFallback, null)
  const fallbackSnap = Broadcasts_Provider.MessageDataResource.getSnapshot(41)
  assert.equal(fallbackSnap.status, 'error')
  assert.equal(fallbackSnap.error?.name, 'RpcError')
  assert.equal(fallbackSnap.error?.reason, 'timeout')
  assert.equal(fallbackSnap.isFetching, false)

  // Disconnect aborts pending MessageDataResource request and preserves loaded public data.
  const pPendingDisconnect = Broadcasts_Provider.getMessageData(30)
  registry.handleNetworkDisconnected()
  assert.equal(await pPendingDisconnect, null)
  assert.deepEqual([...Broadcasts_Store.getSnapshot().allMessageIdArray], [10, 20])
  assert.equal(Broadcasts_Provider.MessageDataResource.getSnapshot(10).status, 'ready')

  // Logout aborts pending MessageDataResource request and preserves public data.
  const pPendingLogout = Broadcasts_Provider.getMessageData(30)
  registry.handleUserLogout()
  assert.equal(await pPendingLogout, null)
  assert.deepEqual([...Broadcasts_Store.getSnapshot().allMessageIdArray], [10, 20])
  assert.equal(Broadcasts_Provider.MessageDataResource.getSnapshot(10).status, 'ready')

  // resetAllForTest clears both Broadcasts_Store and MessageDataResource.
  registry.resetAllForTest()
  assert.equal(Broadcasts_Store.getSnapshot().isLoaded, false)
  assert.deepEqual([...Broadcasts_Store.getSnapshot().allMessageIdArray], [])
  assert.equal(Broadcasts_Provider.MessageDataResource.getSnapshot(10).status, 'idle')

  unsub()
})

test('ChangeLogs_Store and ChangeLogs_Provider keep deeply frozen descending snapshots and obey public lifecycle', async () => {
  const load = await loadInternalModules()
  const registry = await load(path.join(srcDir, 'appSessions', 'DomainReadModelRegistry.ts'))
  const ChangeLogs_Store = await load(path.join(srcDir, 'changeLogs', 'Store.ts'))
  const ChangeLogs_Provider = await load(path.join(srcDir, 'changeLogs', 'Provider.ts'))
  const { ChangeLogMessage } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'ChangeLog', 'ChangeLogMessage.ts'))

  const entry = registry.getRegisteredEntries().find(e => e.id === 'ChangeLogs_Store')
  assert.deepEqual(entry ? { ...entry } : null, { id: 'ChangeLogs_Store', scope: 'public' })

  try {
    registry.resetAllForTest()
    assert.equal(ChangeLogs_Store.getSnapshot().isLoaded, false)
    assert.equal(ChangeLogs_Provider.getAllMessageList(), null)

    const seen = []
    const unsub = ChangeLogs_Store.subscribe(snap => seen.push(snap))

    const input = [
      ChangeLogMessage.fromJson({ messageId: 1, createTimestamp: 100, textList: [{ languageType: 1, text: 'v1' }] }),
      ChangeLogMessage.fromJson({ messageId: 3, createTimestamp: 300, textList: [{ languageType: 1, text: 'v3' }] }),
      ChangeLogMessage.fromJson({ messageId: 2, createTimestamp: 200, textList: [{ languageType: 1, text: 'v2' }] }),
    ]
    ChangeLogs_Provider.setAllMessageList(input)

    // Caller array order is not mutated.
    assert.deepEqual(input.map(v => v.getMessageId()), [1, 3, 2])

    const s1 = ChangeLogs_Store.getSnapshot()
    assert.equal(s1.isLoaded, true)
    assert.equal(s1.revision, 1)
    assert.deepEqual(s1.messageList.map(v => v.messageId), [3, 2, 1])
    assert.equal(Object.isFrozen(s1.messageList), true)
    assert.equal(Object.isFrozen(s1.messageList[0]), true)
    assert.equal(Object.isFrozen(s1.messageList[0].textList), true)
    assert.equal(Object.isFrozen(s1.messageList[0].textList[0]), true)
    assert.equal(ChangeLogs_Store.selectMessageById(s1, 2)?.textList[0].text, 'v2')
    assert.equal(ChangeLogs_Store.selectMessageById(s1, 999), null)

    // Provider reconstructs descending ChangeLogMessage[].
    const legacyList = ChangeLogs_Provider.getAllMessageList()
    assert.deepEqual(legacyList.map(v => v.getMessageId()), [3, 2, 1])
    assert.equal(ChangeLogs_Provider.getMessage(2)?.getTextList()[0].getText(), 'v2')
    assert.equal(ChangeLogs_Provider.getMessage(999), null)

    // Identical input is a no-op.
    ChangeLogs_Provider.setAllMessageList(input)
    assert.equal(seen.length, 1)

    // Disconnect & logout preserve public changelog data.
    registry.handleNetworkDisconnected()
    registry.handleUserLogout()
    assert.equal(ChangeLogs_Store.getSnapshot().isLoaded, true)
    assert.equal(ChangeLogs_Provider.getAllMessageList()?.length, 3)

    // resetAllForTest clears back to unloaded state.
    registry.resetAllForTest()
    assert.equal(ChangeLogs_Store.getSnapshot().isLoaded, false)
    assert.equal(ChangeLogs_Provider.getAllMessageList(), null)

    unsub()
  } finally {
    registry.resetAllForTest()
  }
})
