import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const warnMessages = []
const mockConsole = {
  ...console,
  warn: (...args) => warnMessages.push(args),
}
const load = await loadInternalModules({
  console: mockConsole,
  window: { URL, Number, CLIENT_VERSION: 'DEVELOP', console: mockConsole },
})
const registry = await load(path.join(root, 'src', 'appSessions', 'DomainReadModelRegistry.ts'))
const { CachedDataAccessor } = await load(path.join(root, 'src', 'auxiliaryTypes', 'CachedDataAccessor.ts'))
const { createMemoryReadResource } = await load(path.join(root, 'src', 'auxiliaryTypes', 'ReadResource.ts'))

test('register validates ids, rejects duplicates, returns frozen snapshots, and unregisters idempotently', () => {
  registry.clearRegistryForTest()
  try {
    assert.throws(() => registry.register({
      id: '',
      scope: 'public',
      onNetworkDisconnected: () => {},
      onUserLogout: () => {},
      onResetForTest: () => {},
    }))
    assert.throws(() => registry.register({
      id: '   ',
      scope: 'user',
      onNetworkDisconnected: () => {},
      onUserLogout: () => {},
      onResetForTest: () => {},
    }))

    const unregA = registry.register({
      id: 'test.a',
      scope: 'public',
      onNetworkDisconnected: () => {},
      onUserLogout: () => {},
      onResetForTest: () => {},
    })
    assert.throws(() => registry.register({
      id: 'test.a',
      scope: 'user',
      onNetworkDisconnected: () => {},
      onUserLogout: () => {},
      onResetForTest: () => {},
    }))

    const entries = registry.getRegisteredEntries()
    assert.equal(Object.isFrozen(entries), true)
    assert.equal(Object.isFrozen(entries[0]), true)
    assert.deepEqual(Array.from(entries, e => ({ ...e })), [{ id: 'test.a', scope: 'public' }])

    unregA()
    unregA() // idempotent
    assert.deepEqual(Array.from(registry.getRegisteredEntries()), [])
  } finally {
    registry.clearRegistryForTest()
  }
})

test('registerReadResource and registerBarrierAccessor enforce public vs user lifecycle matrix and keep registrations on resetAllForTest', async () => {
  registry.clearRegistryForTest()
  try {
    const pubCtrl = createMemoryReadResource({ accessor: new CachedDataAccessor({ reqData: () => {} }) })
    const userCtrl = createMemoryReadResource({ accessor: new CachedDataAccessor({ reqData: () => {} }) })
    const pubBarrier = new CachedDataAccessor({ reqData: () => {} })
    const userBarrier = new CachedDataAccessor({ reqData: () => {} })

    registry.registerReadResource('pub.res', 'public', pubCtrl)
    registry.registerReadResource('user.res', 'user', userCtrl)
    registry.registerBarrierAccessor('pub.barrier', 'public', pubBarrier)
    registry.registerBarrierAccessor('user.barrier', 'user', userBarrier)

    // Populate caches and start pending requests
    pubCtrl.setData('k', 'pub-data')
    userCtrl.setData('k', 'user-data')
    pubBarrier.setData(null, true)
    userBarrier.setData(null, true)

    const pubPending = pubCtrl.resource.load('k', true)
    const userPending = userCtrl.resource.load('k', true)
    const pubBarrierPending = pubBarrier.getData(null, true)
    const userBarrierPending = userBarrier.getData(null, true)

    // Disconnect: abort all pending, preserve all cached data
    registry.handleNetworkDisconnected()
    assert.equal(await pubPending, null)
    assert.equal(await userPending, null)
    assert.equal(await pubBarrierPending, null)
    assert.equal(await userBarrierPending, null)
    assert.equal(pubCtrl.resource.getSnapshot('k').data, 'pub-data')
    assert.equal(userCtrl.resource.getSnapshot('k').data, 'user-data')
    assert.equal(pubBarrier.getEntrySnapshot(null).data, true)
    assert.equal(userBarrier.getEntrySnapshot(null).data, true)

    // Logout: abort all pending; clear user scope; preserve public scope
    const pubPending2 = pubCtrl.resource.load('k', true)
    const userPending2 = userCtrl.resource.load('k', true)
    registry.handleUserLogout()
    assert.equal(await pubPending2, null)
    assert.equal(await userPending2, null)
    assert.equal(pubCtrl.resource.getSnapshot('k').data, 'pub-data')
    assert.equal(pubBarrier.getEntrySnapshot(null).data, true)
    assert.equal(userCtrl.resource.getSnapshot('k').status, 'idle')
    assert.equal(userCtrl.resource.getSnapshot('k').hasData, false)
    assert.equal(userBarrier.getEntrySnapshot(null).status, 'idle')
    assert.equal(userBarrier.getEntrySnapshot(null).hasData, false)

    // resetAllForTest: clears both public & user, preserves registrations
    userCtrl.setData('k', 'user-data-2')
    userBarrier.setData(null, true)
    registry.resetAllForTest()
    assert.equal(pubCtrl.resource.getSnapshot('k').status, 'idle')
    assert.equal(pubBarrier.getEntrySnapshot(null).status, 'idle')
    assert.equal(userCtrl.resource.getSnapshot('k').status, 'idle')
    assert.equal(userBarrier.getEntrySnapshot(null).status, 'idle')
    assert.equal(registry.getRegisteredEntries().length, 4)
  } finally {
    registry.clearRegistryForTest()
  }
})

test('registry isolates handler exceptions and handles reentrant unregistration safely', () => {
  registry.clearRegistryForTest()
  warnMessages.length = 0
  try {
    const called = []
    let unregLater = () => {}

    registry.register({
      id: 'first.throws',
      scope: 'public',
      onNetworkDisconnected: () => {
        called.push('first')
        unregLater()
        throw new Error('boom')
      },
      onUserLogout: () => { called.push('first-logout') },
      onResetForTest: () => { called.push('first-reset') },
    })
    unregLater = registry.register({
      id: 'second.removed',
      scope: 'user',
      onNetworkDisconnected: () => { called.push('second') },
      onUserLogout: () => { called.push('second-logout') },
      onResetForTest: () => { called.push('second-reset') },
    })
    registry.register({
      id: 'third.runs',
      scope: 'public',
      onNetworkDisconnected: () => { called.push('third') },
      onUserLogout: () => { called.push('third-logout') },
      onResetForTest: () => { called.push('third-reset') },
    })

    registry.handleNetworkDisconnected()
    assert.deepEqual(called, ['first', 'third'])
    assert.equal(warnMessages.length, 1)

    called.length = 0
    registry.handleUserLogout()
    assert.deepEqual(called, ['first-logout', 'third-logout'])

    called.length = 0
    registry.resetAllForTest()
    assert.deepEqual(called, ['first-reset', 'third-reset'])
  } finally {
    registry.clearRegistryForTest()
  }
})
