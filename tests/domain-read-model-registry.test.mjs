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

test('registerReadResource enforces public vs user lifecycle matrix and keeps registrations on resetAllForTest', async () => {
  registry.clearRegistryForTest()
  try {
    assert.equal('registerBarrierAccessor' in registry, false)
    const pubCtrl = createMemoryReadResource({ accessor: new CachedDataAccessor({ fetchData: () => new Promise(() => {}) }) })
    const userCtrl = createMemoryReadResource({ accessor: new CachedDataAccessor({ fetchData: () => new Promise(() => {}) }) })

    registry.registerReadResource('pub.res', 'public', pubCtrl)
    registry.registerReadResource('user.res', 'user', userCtrl)

    // Populate caches and start pending requests
    pubCtrl.setData('k', 'pub-data')
    userCtrl.setData('k', 'user-data')

    const pubPending = pubCtrl.resource.load('k', true)
    const userPending = userCtrl.resource.load('k', true)

    // Disconnect: abort all pending, preserve all cached data
    registry.handleNetworkDisconnected()
    assert.equal(await pubPending, null)
    assert.equal(await userPending, null)
    assert.equal(pubCtrl.resource.getSnapshot('k').data, 'pub-data')
    assert.equal(userCtrl.resource.getSnapshot('k').data, 'user-data')

    // Logout: abort all pending; clear user scope; preserve public scope
    const pubPending2 = pubCtrl.resource.load('k', true)
    const userPending2 = userCtrl.resource.load('k', true)
    registry.handleUserLogout()
    assert.equal(await pubPending2, null)
    assert.equal(await userPending2, null)
    assert.equal(pubCtrl.resource.getSnapshot('k').data, 'pub-data')
    assert.equal(userCtrl.resource.getSnapshot('k').status, 'idle')
    assert.equal(userCtrl.resource.getSnapshot('k').hasData, false)

    // resetAllForTest: clears both public & user, preserves registrations
    userCtrl.setData('k', 'user-data-2')
    registry.resetAllForTest()
    assert.equal(pubCtrl.resource.getSnapshot('k').status, 'idle')
    assert.equal(userCtrl.resource.getSnapshot('k').status, 'idle')
    assert.equal(registry.getRegisteredEntries().length, 2)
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

test('registry reconnectPolicy defaults to none, marks invalidate entries stale with clearData:false on handleReconnected, and isolates errors', () => {
  registry.clearRegistryForTest()
  warnMessages.length = 0
  try {
    const noneCtrl = createMemoryReadResource({ accessor: new CachedDataAccessor({ fetchData: () => new Promise(() => {}) }) })
    const invCtrl = createMemoryReadResource({ accessor: new CachedDataAccessor({ fetchData: () => new Promise(() => {}) }) })

    registry.registerReadResource('none.res', 'public', noneCtrl)
    registry.registerReadResource('inv.res', 'user', invCtrl, { reconnectPolicy: 'invalidate' })
    registry.register({
      id: 'throwing.reconnect',
      scope: 'public',
      reconnectPolicy: 'invalidate',
      onNetworkDisconnected: () => {},
      onReconnected: () => { throw new Error('reconnect boom') },
      onUserLogout: () => {},
      onResetForTest: () => {},
    })

    assert.equal(registry.getReconnectPolicy('none.res'), 'none')
    assert.equal(registry.getReconnectPolicy('inv.res'), 'invalidate')
    assert.equal(registry.getReconnectPolicy('missing.res'), null)

    noneCtrl.setData('k', 'keep-fresh')
    invCtrl.setData('k', 'keep-swr')

    registry.handleReconnected()

    const noneSnap = noneCtrl.resource.getSnapshot('k')
    assert.equal(noneSnap.hasData, true)
    assert.equal(noneSnap.data, 'keep-fresh')
    assert.equal(noneSnap.isStale, false)

    const invSnap = invCtrl.resource.getSnapshot('k')
    assert.equal(invSnap.hasData, true)
    assert.equal(invSnap.data, 'keep-swr')
    assert.equal(invSnap.isStale, true)
    assert.equal(warnMessages.length, 1)
  } finally {
    registry.clearRegistryForTest()
  }
})
