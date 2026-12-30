import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
let storeDatabase
const load = await loadInternalModules({
  window: {
    URL,
    Number,
    indexedDB: {
      open() {
        assert.ok(storeDatabase, 'Store tests must provide a database before initialization')
        const request = { result: storeDatabase }
        queueMicrotask(() => request.onsuccess())
        return request
      },
    },
  },
})
const accessors = await Promise.all(
  ['DeprecatedIndexedDbAccessor.ts', 'IndexedDbAccessor.ts'].map(async filename => ({
    filename,
    stores: await load(path.join(root, 'src', 'localData', filename)),
  })),
)

function testDatabases(name, callback) {
  for (const deprecated of [false, true]) {
    const prefix = deprecated ? 'Deprecated' : ''
    const filename = `${prefix}IndexedDbAccessor.ts`
    test(`${filename}: ${name}`, { timeout: 10_000 }, () => callback({
      filename,
      storageName: `LocalData_${prefix}Storage`,
      accessorName: `LocalData_${prefix}IndexedDbAccessor`,
      logPrefix: deprecated ? 'Deprecated IndexedDB' : 'IndexedDB',
      storeCount: deprecated ? 3 : 20,
    }))
  }
}

for (const outcomes of [
  ['success'],
  ['error', 'success'],
  ['error', 'error', 'success'],
  ['error', 'error', 'error', 'success'],
  ['throw', 'success'],
  ['throw', 'throw', 'throw', 'success'],
  ['throw', 'error', 'success'],
]) {
  testDatabases(`initialization attempts ${outcomes.join(', ')}`, async ({ storageName, logPrefix, storeCount }) => {
    let attempts = 0
    const warnings = []
    const error = new Error('Database open failed')
    const storeNames = new Set()
    const connection = createDatabase([])
    const database = {
      ...connection.database,
      objectStoreNames: { contains: name => storeNames.has(name) },
      createObjectStore: name => storeNames.add(name),
      deleteObjectStore: name => storeNames.delete(name),
    }
    const load = await loadInternalModules({
      window: {
        URL,
        Number,
        CLIENT_VERSION: 'DEVELOP',
        console: { warn: (...args) => warnings.push(args) },
        indexedDB: {
          open() {
            const outcome = outcomes[attempts++]
            assert.ok(outcome, 'Unexpected extra initialization attempt')
            if (outcome === 'throw') throw error
            const request = { result: database, error }
            queueMicrotask(() => {
              if (outcome === 'error') {
                request.onerror()
              } else {
                request.onupgradeneeded()
                request.onsuccess()
              }
            })
            return request
          },
        },
      },
      queueMicrotask,
    })
    const modules = await load(path.join(root, 'src', 'internal.ts'))
    const storage = modules[storageName]
    const expectedAttempts = Math.min(outcomes.length, 3)
    const succeeded = outcomes[expectedAttempts - 1] === 'success'
    await storage.init()
    assert.equal(attempts, expectedAttempts)
    const failures = warnings.filter(([message]) => message.startsWith(`${logPrefix} failed to init`))
    assert.equal(failures.length, succeeded ? expectedAttempts - 1 : expectedAttempts)
    failures.forEach(([message, loggedError], index) => {
      assert.equal(message, `${logPrefix} failed to init (attempt ${index + 1}/3).`)
      assert.equal(loggedError, error)
    })
    const stores = Object.entries(storage).filter(([name]) => name.startsWith('Store'))
    assert.equal(stores.length, storeCount)
    for (const [, store] of stores) {
      assert.equal('_database' in store, false)
      assert.equal('setDatabase' in store, false)
      assert.equal((await store.getAllEncodedDataDict()).size, 0)
    }
    assert.equal(connection.getReadCount(), succeeded ? stores.length : 0)
    assert.equal(storeNames.size, succeeded ? stores.length : 0)
  })
}

function testStores(name, callback) {
  for (const { filename, stores } of accessors) {
    test(`${filename}: ${name}`, { timeout: 10_000 }, () => callback({
      ...stores,
      createStore: (Store, records, options) => createStore(Store, records, stores.initDatabase, stores.resetForTest, options),
    }))
  }
}

test('IndexedDB accessors keep separate connections and upgrades preserve existing stores', { timeout: 10_000 }, async () => {
  const opened = []
  const databases = new Map()
  const load = await loadInternalModules({
    window: {
      URL,
      Number,
      indexedDB: {
        open(name, version) {
          opened.push([name, version])
          if (!databases.has(name)) {
            const connection = createDatabase([])
            const names = new Set()
            const created = []
            const deleted = []
            Object.assign(connection.database, {
              objectStoreNames: { contains: storeName => names.has(storeName) },
              createObjectStore(storeName) {
                names.add(storeName)
                created.push(storeName)
              },
              deleteObjectStore(storeName) {
                names.delete(storeName)
                deleted.push(storeName)
              },
            })
            databases.set(name, { ...connection, created, deleted })
          }
          const request = { result: databases.get(name).database }
          queueMicrotask(() => {
            request.onupgradeneeded({ oldVersion: 0, newVersion: version })
            request.onsuccess()
          })
          return request
        },
      },
    },
  })
  const {
    LocalData_Utils: utils,
    LocalData_IndexedDbAccessor: currentAccessor,
    LocalData_DeprecatedIndexedDbAccessor: legacyAccessor,
    LocalData_Storage: current,
    LocalData_DeprecatedStorage: legacy,
  } = await load(path.join(root, 'src', 'internal.ts'))

  await legacy.init()
  const oldConnection = databases.get(utils.getOldDatabaseName())
  assert.equal(oldConnection.created.length, 3)
  await legacy.init()
  assert.equal(opened.length, 1, 'Calling init while already open must reuse the open connection')

  legacyAccessor.resetForTest()
  await legacy.init()
  assert.equal(oldConnection.created.length, 3, 'Existing legacy stores must not be recreated')
  assert.deepEqual(oldConnection.deleted, [])

  await current.init()
  const newConnection = databases.get(utils.getNewDatabaseName())
  assert.equal(newConnection.created.length, 20)
  assert.notEqual(newConnection.database, oldConnection.database)
  await current.init()
  assert.equal(opened.length, 3, 'Calling init while already open must reuse the open connection')

  currentAccessor.resetForTest()
  await current.init()
  assert.equal(newConnection.created.length, 20, 'Existing current stores must not be recreated')
  assert.deepEqual(newConnection.deleted, [], 'Upgrades must not delete existing current stores')

  for (const [storage, connection] of [[legacy, oldConnection], [current, newConnection]]) {
    const stores = Object.entries(storage).filter(([name]) => name.startsWith('Store'))
    for (const [, store] of stores) await store.getAllEncodedDataDict()
    assert.equal(connection.getReadCount(), stores.length)
  }
  assert.deepEqual(opened, [
    [utils.getOldDatabaseName(), 5],
    [utils.getOldDatabaseName(), 5],
    [utils.getNewDatabaseName(), utils.getNewDatabaseVersion()],
    [utils.getNewDatabaseName(), utils.getNewDatabaseVersion()],
  ])
})

testDatabases('caller upgrade callback survives retries and automatic reconnection', async ({ filename }) => {
  const outcomes = ['error', 'upgrade', 'open', 'error', 'upgrade', 'upgrade']
  const connections = []
  const upgraded = []
  let attempts = 0
  const load = await loadInternalModules({
    window: {
      URL,
      Number,
      indexedDB: {
        open() {
          const outcome = outcomes[attempts++]
          assert.ok(outcome, 'Unexpected extra open')
          const database = createDatabase([]).database
          const request = { result: database, error: new Error('Open failed') }
          queueMicrotask(() => {
            if (outcome === 'error') {
              request.onerror()
            } else {
              if (outcome === 'upgrade') request.onupgradeneeded()
              connections.push(database)
              request.onsuccess()
            }
          })
          return request
        },
      },
    },
  })
  const { initDatabase } = await load(path.join(root, 'src', 'localData', filename))
  const onUpgradeNeeded = database => upgraded.push(database)
  const unexpectedUpgrade = () => assert.fail('A pending initialization must keep its original callback')
  const initialization = initDatabase(onUpgradeNeeded)
  assert.equal(initDatabase(unexpectedUpgrade), initialization)
  await initialization
  assert.equal(attempts, 2)
  assert.deepEqual(upgraded, [connections[0]])

  connections[0].onclose()
  assert.equal(attempts, 3)
  await initDatabase(unexpectedUpgrade)
  assert.deepEqual(upgraded, [connections[0]], 'Opening an existing database must not run the callback')

  connections[1].onclose()
  assert.equal(attempts, 4)
  await initDatabase(unexpectedUpgrade)
  assert.equal(attempts, 5)
  assert.deepEqual(upgraded, [connections[0], connections[2]])

  connections[2].onclose()
  await initDatabase(unexpectedUpgrade)
  assert.equal(attempts, 6)
  assert.deepEqual(upgraded, [connections[0], connections[2], connections[3]])
})

for (const reconnectOutcomes of [
  ['success'],
  ['error', 'error', 'success'],
  ['throw', 'throw', 'success'],
  ['error', 'error', 'error'],
  ['throw', 'throw', 'throw'],
]) {
  testDatabases(`unexpected closure reconnects with ${reconnectOutcomes.join(', ')}`, async ({ storageName, accessorName, logPrefix }) => {
    const outcomes = ['success', ...reconnectOutcomes, 'success']
    const connections = []
    const warnings = []
    const error = new Error('Reconnection failed')
    let attempts = 0
    const load = await loadInternalModules({
      window: {
        URL,
        Number,
        CLIENT_VERSION: 'DEVELOP',
        console: { warn: (...args) => warnings.push(args) },
        indexedDB: {
          open() {
            const outcome = outcomes[attempts++]
            assert.ok(outcome, 'Unexpected extra reconnection attempt')
            if (outcome === 'throw') throw error
            const connection = outcome === 'success' ? createDatabase([]) : null
            if (connection) connections.push(connection)
            const request = { result: connection?.database, error }
            queueMicrotask(() => {
              if (connection) request.onsuccess()
              else request.onerror()
            })
            return request
          },
        },
      },
    })
    const modules = await load(path.join(root, 'src', 'internal.ts'))
    const storage = modules[storageName]
    const { Store1, Store2 } = modules[accessorName]
    const options = { storeName: 'test', encode: value => value, decode: value => value }
    const extraStores = [new Store1(options), new Store2(options)]
    const initialization = storage.init()
    assert.equal(storage.init(), initialization, 'Concurrent initialization must reuse the pending open')
    await initialization
    const stores = [
      ...Object.entries(storage).filter(([name]) => name.startsWith('Store')).map(([, store]) => store),
      ...extraStores,
      new Store1(options),
      new Store2(options),
    ]
    const original = connections[0]
    for (const store of stores) await store.getAllEncodedDataDict()
    assert.equal(original.getReadCount(), stores.length)

    original.database.onclose()
    assert.equal(attempts, 2, 'The close event must start reconnection automatically')
    const disconnectedReads = stores.map(store => store.getAllEncodedDataDict())
    assert.equal(original.getReadCount(), stores.length, 'Disconnected stores must not access the closed database')
    const reconnection = storage.init()
    assert.equal(storage.init(), reconnection, 'Concurrent reconnection must reuse the pending open')
    original.database.onclose()
    await reconnection
    for (const data of await Promise.all(disconnectedReads)) assert.equal(data.size, 0)
    assert.equal(attempts, 1 + reconnectOutcomes.length)
    assert.equal(warnings.filter(([message]) => message.includes('closed unexpectedly')).length, 1)
    const failures = warnings.filter(([message]) => message.startsWith(`${logPrefix} failed to init`))
    assert.equal(failures.length, reconnectOutcomes.filter(outcome => outcome !== 'success').length)
    for (const [, loggedError] of failures) assert.equal(loggedError, error)

    const succeeded = reconnectOutcomes.at(-1) === 'success'
    const replacement = succeeded ? connections[1] : null
    for (const store of stores) {
      assert.equal('_database' in store, false)
      assert.equal('setDatabase' in store, false)
      await store.getAllEncodedDataDict()
    }
    assert.equal(original.getReadCount(), stores.length, 'Operations must not use the closed database')
    if (replacement) assert.equal(replacement.getReadCount(), stores.length)

    original.database.onclose()
    assert.equal(attempts, 1 + reconnectOutcomes.length, 'A stale close event must not reconnect again')
    if (replacement) {
      replacement.database.onclose()
      assert.equal(attempts, 2 + reconnectOutcomes.length, 'The replacement must also reconnect automatically')
      await storage.init()
      assert.equal(attempts, 2 + reconnectOutcomes.length)
      for (const store of stores) await store.getAllEncodedDataDict()
      assert.equal(connections[2].getReadCount(), stores.length)
      assert.equal(replacement.getReadCount(), stores.length)
    }
  })
}

function createFakeKeyRangeCtor() {
  return {
    bound(lower, upper, lowerOpen = false, upperOpen = false) {
      return { __isFakeKeyRange: true, lower, upper, lowerOpen, upperOpen }
    },
  }
}

function compareKeyArrays(a, b) {
  const len = Math.min(a.length, b.length)
  for (let i = 0; i < len; i++) {
    if (a[i] < b[i]) return -1
    if (a[i] > b[i]) return 1
  }
  return a.length - b.length
}

function keyMatchesRange(record, range) {
  if (!range || !range.__isFakeKeyRange) return true
  const key = 'key1' in record ? [record.key1, record.key2] : [record.key]
  const lowCmp = compareKeyArrays(key, range.lower)
  const highCmp = compareKeyArrays(key, range.upper)
  const lowOk = range.lowerOpen ? lowCmp > 0 : lowCmp >= 0
  const highOk = range.upperOpen ? highCmp < 0 : highCmp <= 0
  return lowOk && highOk
}

function recordMatchesKey(record, targetKey) {
  if (Array.isArray(targetKey)) {
    return record.key1 === targetKey[0] && record.key2 === targetKey[1]
  }
  return record.key === targetKey
}

function createDatabase(initialRecords, options = {}) {
  const records = initialRecords
  let readCount = 0
  let txCount = 0
  let writeTxCount = 0
  let abortedCount = 0
  let clears = 0
  let closed = false
  const writes = []
  const getAllArgs = []
  const {
    mutateRecords = false,
    failTransaction = null,
    failGet = null,
    failGetAll = null,
    failPut = null,
    failDelete = null,
    failClear = null,
    abortOnCommit = null,
    abortReadTx = null,
    omitGetAllKeys = false,
    ignoreGetAllRange = false,
    isKeyedRecord = null,
  } = options

  function getActiveRecords() {
    return records
  }

  return {
    database: {
      close() {
        closed = true
        options.onClose?.()
      },
      transaction(_storeName, mode = 'readonly') {
        txCount++
        if (mode === 'readwrite') writeTxCount++
        if (failTransaction) {
          const err = typeof failTransaction === 'function' ? failTransaction(_storeName, mode, txCount) : failTransaction
          if (err) throw err
        }

        let inFlight = 0
        let txAborted = false
        let completionScheduled = false
        const snapshot = (mutateRecords && mode === 'readwrite')
          ? records.map(rec => ({ ...rec }))
          : null
        const rollback = () => {
          if (snapshot) {
            records.splice(0, records.length, ...snapshot)
          }
        }
        const tx = {
          error: null,
          oncomplete: null,
          onerror: null,
          onabort: null,
          abort() {
            if (txAborted) return
            txAborted = true
            rollback()
            abortedCount++
            queueMicrotask(() => tx.onabort?.())
          },
          objectStore() {
            function scheduleCompletionCheck() {
              if (completionScheduled || txAborted || inFlight !== 0) return
              completionScheduled = true
              queueMicrotask(() => {
                completionScheduled = false
                if (txAborted || inFlight !== 0) return
                if (abortOnCommit) {
                  const err = typeof abortOnCommit === 'function' ? abortOnCommit(mode, txCount) : abortOnCommit
                  if (err) {
                    txAborted = true
                    rollback()
                    abortedCount++
                    tx.error = err
                    tx.onerror?.()
                    tx.onabort?.()
                    return
                  }
                }
                tx.oncomplete?.()
              })
            }

            function request(getResult, { isRead = true, fail = null } = {}) {
              if (isRead) readCount++
              inFlight++
              const pending = { result: undefined, error: null, onsuccess: null, onerror: null }
              queueMicrotask(() => {
                if (txAborted) {
                  inFlight--
                  return
                }
                if (abortReadTx && isRead) {
                  const err = typeof abortReadTx === 'function' ? abortReadTx(txCount) : abortReadTx
                  if (err) {
                    inFlight--
                    txAborted = true
                    rollback()
                    abortedCount++
                    tx.error = err
                    tx.onabort?.()
                    return
                  }
                }
                if (fail) {
                  inFlight--
                  pending.error = fail
                  tx.error = fail
                  pending.onerror?.()
                  txAborted = true
                  rollback()
                  abortedCount++
                  tx.onerror?.()
                  tx.onabort?.()
                  return
                }
                pending.result = getResult()
                pending.onsuccess?.()
                inFlight--
                scheduleCompletionCheck()
              })
              return pending
            }

            const storeObj = {
              getAll(...args) {
                getAllArgs.push(args)
                const range = args[0]
                const err = typeof failGetAll === 'function' ? failGetAll(range) : failGetAll
                return request(() => {
                  const all = getActiveRecords()
                  if (ignoreGetAllRange || !range) return all.slice()
                  return all.filter(rec => keyMatchesRange(rec, range))
                }, { isRead: true, fail: err })
              },
              get(key) {
                const err = typeof failGet === 'function' ? failGet(key) : failGet
                return request(() => {
                  if (!mutateRecords && !isKeyedRecord) return undefined
                  return getActiveRecords().find(rec => recordMatchesKey(rec, key))
                }, { isRead: true, fail: err })
              },
              count() {
                return request(() => getActiveRecords().length, { isRead: true })
              },
              put(record) {
                writes.push(['put', { ...record }])
                const err = typeof failPut === 'function' ? failPut(record) : failPut
                if (err instanceof Error && err.sync) throw err
                return request(() => {
                  if (mutateRecords) {
                    const idx = getActiveRecords().findIndex(rec => (
                      'key1' in record
                        ? (rec.key1 === record.key1 && rec.key2 === record.key2)
                        : (rec.key === record.key)
                    ))
                    if (idx >= 0) getActiveRecords()[idx] = { ...record }
                    else getActiveRecords().push({ ...record })
                  }
                  return undefined
                }, { isRead: false, fail: err })
              },
              delete(key) {
                writes.push(['delete', Array.isArray(key) ? Array.from(key) : key])
                const err = typeof failDelete === 'function' ? failDelete(key) : failDelete
                if (err instanceof Error && err.sync) throw err
                return request(() => {
                  if (mutateRecords) {
                    for (let i = getActiveRecords().length - 1; i >= 0; i--) {
                      const rec = getActiveRecords()[i]
                      const match = key && key.__isFakeKeyRange
                        ? keyMatchesRange(rec, key)
                        : recordMatchesKey(rec, key)
                      if (match) getActiveRecords().splice(i, 1)
                    }
                  }
                  return undefined
                }, { isRead: false, fail: err })
              },
              clear() {
                clears++
                const err = typeof failClear === 'function' ? failClear() : failClear
                if (err instanceof Error && err.sync) throw err
                return request(() => {
                  if (mutateRecords) getActiveRecords().length = 0
                  return undefined
                }, { isRead: false, fail: err })
              },
            }

            if (!omitGetAllKeys) {
              storeObj.getAllKeys = () => request(
                () => getActiveRecords().map(rec => ('key1' in rec ? [rec.key1, rec.key2] : rec.key)),
                { isRead: true },
              )
            }

            return storeObj
          },
        }
        return tx
      },
    },
    getReadCount: () => readCount,
    getTxCount: () => txCount,
    getWriteTxCount: () => writeTxCount,
    getAbortedCount: () => abortedCount,
    getClears: () => clears,
    isClosed: () => closed,
    records,
    writes,
    getAllArgs,
  }
}

async function createStore(Store, records, initializeDatabase, resetForTest, options = {}) {
  const { dbOptions, encode = value => value, decode = value => value } = options
  const store = new Store({
    storeName: 'test',
    encode,
    decode,
  })
  const connection = createDatabase(records, dbOptions)
  storeDatabase = connection.database
  resetForTest()
  await initializeDatabase(() => {})
  return { store, ...connection }
}

function entries(dict) {
  return Array.from(dict, ([key, value]) => [key, value])
}

function nestedEntries(dict) {
  return Array.from(dict, ([key, value]) => [key, entries(value)])
}

function createNamedError(name, message) {
  const err = new Error(message)
  err.name = name
  return err
}

function flushMicrotasks(count = 6) {
  let p = Promise.resolve()
  for (let i = 0; i < count; i++) p = p.then(() => {})
  return p
}

for (const storeName of ['Store1', 'Store2']) {
  testStores(`${storeName} encoded reads, counts, writes, and deletions use the database`, async ({ createStore, ...stores }) => {
    const keys = storeName === 'Store1' ? [1] : [1, 2]
    const record = storeName === 'Store1' ? { key: 1, value: 'one' } : { key1: 1, key2: 2, value: 'one' }
    const { store, getReadCount, writes } = await createStore(stores[storeName], [record])
    const encoded = await store.getAllEncodedDataDict()
    assert.deepEqual(
      storeName === 'Store1' ? entries(encoded) : nestedEntries(encoded),
      storeName === 'Store1' ? [[1, 'one']] : [[1, [[2, 'one']]]],
    )
    assert.equal(await store.getAllDataCount(), 1)
    await store.setData(...keys, 'two')
    assert.equal(await store.getData(...keys), 'two')
    await store.setData(...keys, null)
    assert.equal(await store.getData(...keys), null)
    assert.deepEqual(writes, [
      ['put', { ...record, value: 'two' }],
      ['delete', storeName === 'Store1' ? 1 : keys],
    ])
    assert.equal(getReadCount(), 2)
  })
}

testStores('Store1 cached enumeration resolves with every entry and skips missing data', async ({ Store1, createStore }) => {
  const records = [{ key: 1, value: 'one' }, { key: 2, value: 'two' }]
  const { store, getReadCount } = await createStore(Store1, records)
  assert.equal(await store.getData(0), null)
  assert.deepEqual(entries(await store.getAllDataDict()), [[1, 'one'], [2, 'two']])
  const reads = getReadCount()
  const cached = await store.getAllDataDict()
  assert.deepEqual(entries(cached), [[1, 'one'], [2, 'two']])
  cached.clear()
  assert.deepEqual(entries(await store.getAllDataDict()), [[1, 'one'], [2, 'two']])
  assert.equal(getReadCount(), reads)
})

testStores('Store1 cached enumeration resolves for an empty database', async ({ Store1, createStore }) => {
  const { store, getReadCount } = await createStore(Store1, [])
  assert.equal((await store.getAllDataDict()).size, 0)
  assert.equal((await store.getAllDataDict()).size, 0)
  assert.equal(getReadCount(), 1)
})

testStores('Store1 cached enumeration resolves when all cached entries are missing', async ({ Store1, createStore }) => {
  const { store, getReadCount } = await createStore(Store1, [])
  await store.getData(1)
  await store.getAllDataDict()
  assert.equal((await store.getAllDataDict()).size, 0)
  assert.equal(getReadCount(), 2)
})

testStores('Store2 cached enumeration preserves both keys and skips missing data', async ({ Store2, createStore }) => {
  const records = [
    { key1: 1, key2: 1, value: 'one' },
    { key1: 1, key2: 2, value: 'two' },
    { key1: 2, key2: 1, value: 'three' },
  ]
  const expected = [[1, [[1, 'one'], [2, 'two']]], [2, [[1, 'three']]]]
  const { store, getReadCount } = await createStore(Store2, records)
  await store.getData(1, 0)
  assert.deepEqual(nestedEntries(await store.getAllDataDict()), expected)
  const reads = getReadCount()
  const cached = await store.getAllDataDict()
  assert.deepEqual(nestedEntries(cached), expected)
  cached.get(1).clear()
  assert.deepEqual(nestedEntries(await store.getAllDataDict()), expected)
  assert.deepEqual(entries(await store.getAllDataDictForKey1(1)), [[1, 'one'], [2, 'two']])
  assert.deepEqual(entries(await store.getAllDataDictForKey1(2)), [[1, 'three']])
  assert.equal((await store.getAllDataDictForKey1(3)).size, 0)
  assert.equal(getReadCount(), reads)
})

testStores('Store2 cached enumeration and filtering resolve for an empty database', async ({ Store2, createStore }) => {
  const { store, getReadCount } = await createStore(Store2, [])
  assert.equal((await store.getAllDataDict()).size, 0)
  assert.equal((await store.getAllDataDict()).size, 0)
  assert.equal((await store.getAllDataDictForKey1(1)).size, 0)
  assert.equal(getReadCount(), 1)
})

testStores('Store2 cached enumeration and filtering skip groups containing only missing data', async ({ Store2, createStore }) => {
  const { store, getReadCount } = await createStore(Store2, [])
  await store.getData(1, 1)
  await store.getAllDataDict()
  assert.equal((await store.getAllDataDict()).size, 0)
  assert.equal((await store.getAllDataDictForKey1(1)).size, 0)
  assert.equal(getReadCount(), 2)
})

testStores('Store2 filtering before full enumeration still reads the database', async ({ Store2, createStore }) => {
  const records = [
    { key1: 1, key2: 1, value: 'one' },
    { key1: 2, key2: 1, value: 'two' },
  ]
  const { store, getReadCount } = await createStore(Store2, records)
  assert.deepEqual(entries(await store.getAllDataDictForKey1(1)), [[1, 'one']])
  assert.deepEqual(entries(await store.getAllDataDictForKey1(2)), [[1, 'two']])
  assert.equal(getReadCount(), 2)
})

// --- Phase 1 new unit tests ---

test('applySchemaUpgrade creates missing stores idempotently without deleting existing stores', async () => {
  const mod = await load(path.join(root, 'src', 'localData', 'IndexedDbAccessor.ts'))
  const existing = new Set(['StoreA'])
  const created = []
  const deleted = []
  const fakeDb = {
    version: 10,
    objectStoreNames: { contains: name => existing.has(name) },
    createObjectStore(name, opts) {
      existing.add(name)
      created.push([name, opts])
    },
    deleteObjectStore(name) {
      existing.delete(name)
      deleted.push(name)
    },
  }
  const storeA = new mod.Store1({ storeName: 'StoreA', encode: v => v, decode: v => v })
  const storeB = new mod.Store2({ storeName: 'StoreB', encode: v => v, decode: v => v })
  mod.applySchemaUpgrade(fakeDb, { oldVersion: 9, newVersion: 10, transaction: null }, {
    stores: [storeA, storeB],
  })
  assert.deepEqual(deleted, [])
  assert.equal(created.length, 1)
  assert.equal(created[0][0], 'StoreB')
  assert.deepEqual(Array.from(created[0][1].keyPath), ['key1', 'key2'])

  mod.applySchemaUpgrade(fakeDb, { oldVersion: 10, newVersion: 11, transaction: null }, {
    stores: [storeA, storeB],
  })
  assert.deepEqual(deleted, [])
  assert.equal(created.length, 1)
})

test('applySchemaUpgrade runs pending migrations in ascending order before initStore and validates versions', async () => {
  const mod = await load(path.join(root, 'src', 'localData', 'IndexedDbAccessor.ts'))
  const events = []
  const tx = { tag: 'upgrade-tx' }
  const fakeDb = {
    version: 12,
    objectStoreNames: { contains: () => false },
    createObjectStore: name => events.push(`create:${name}`),
  }
  const dummyStore = { initStore: () => events.push('initStore') }
  const ctx = { oldVersion: 9, newVersion: 12, transaction: tx }
  mod.applySchemaUpgrade(fakeDb, ctx, {
    stores: [dummyStore],
    migrations: [
      { toVersion: 12, migrate: (db, c) => events.push(['m12', db === fakeDb, c.oldVersion, c.newVersion, c.transaction === tx]) },
      { toVersion: 9, migrate: () => events.push('m9') },
      { toVersion: 13, migrate: () => events.push('m13') },
      { toVersion: 10, migrate: (db, c) => events.push(['m10', db === fakeDb, c.oldVersion, c.newVersion, c.transaction === tx]) },
    ],
  })
  assert.deepEqual(events, [
    ['m10', true, 9, 12, true],
    ['m12', true, 9, 12, true],
    'initStore',
  ])

  for (const badVersion of [0, -1, 1.5, NaN, Infinity]) {
    assert.throws(() => mod.applySchemaUpgrade(fakeDb, ctx, {
      stores: [],
      migrations: [{ toVersion: badVersion, migrate: () => {} }],
    }), /positive integer/)
  }

  assert.throws(() => mod.applySchemaUpgrade(fakeDb, ctx, {
    stores: [],
    migrations: [
      { toVersion: 10, migrate: () => {} },
      { toVersion: 10, migrate: () => {} },
    ],
  }), /Duplicate IndexedDB migration step/)
})

testDatabases('onversionchange closes connection without reconnecting and short-circuits subsequent initDatabase', async ({ filename }) => {
  const warnings = []
  let openCalls = 0
  let closeCalls = 0
  let currentDb = null
  const customLoad = await loadInternalModules({
    window: {
      URL,
      Number,
      CLIENT_VERSION: 'DEVELOP',
      console: { warn: (...args) => warnings.push(args) },
      indexedDB: {
        open() {
          openCalls++
          const conn = createDatabase([], {
            onClose() {
              closeCalls++
              // Simulate a browser firing onclose synchronously during close()
              conn.database.onclose?.()
            },
          })
          currentDb = conn.database
          const request = { result: conn.database }
          queueMicrotask(() => request.onsuccess())
          return request
        },
      },
    },
  })
  const accessor = await customLoad(path.join(root, 'src', 'localData', filename))
  await accessor.initDatabase(() => {})
  assert.equal(accessor.getConnectionState(), 'open')
  assert.equal(openCalls, 1)

  currentDb.onversionchange()
  assert.equal(closeCalls, 1)
  assert.equal(accessor.getConnectionState(), 'closedByVersionChange')
  assert.equal(openCalls, 1, 'onversionchange must not trigger reconnect')

  // Later stray onclose must also not reconnect
  currentDb.onclose()
  assert.equal(openCalls, 1)

  // Subsequent initDatabase must short-circuit without reopening
  await accessor.initDatabase(() => {})
  assert.equal(openCalls, 1)
  assert.equal(accessor.getConnectionState(), 'closedByVersionChange')
  assert.equal(warnings.some(([msg]) => msg.includes('closed unexpectedly')), false)
  assert.equal(warnings.some(([msg]) => msg.includes('version change detected')), true)
})

test('onblocked clears timer when unblocked in time, and degrades without retries on timeout', { timeout: 10_000 }, async () => {
  const warnings = []
  let scenario = 'unblock'
  let openCalls = 0
  let abortedUpgrade = false
  let lateClosed = false
  let pendingReq = null

  const customLoad = await loadInternalModules({
    window: {
      URL,
      Number,
      CLIENT_VERSION: 'DEVELOP',
      console: { warn: (...args) => warnings.push(args) },
      indexedDB: {
        open() {
          openCalls++
          const conn = createDatabase([], {
            onClose() {
              lateClosed = true
            },
          })
          const tx = {
            abort() {
              abortedUpgrade = true
            },
          }
          const req = { result: conn.database, transaction: tx, error: null }
          pendingReq = req
          queueMicrotask(() => {
            req.onblocked?.()
            if (scenario === 'unblock') {
              setTimeout(() => {
                req.onupgradeneeded?.({ oldVersion: 1, newVersion: 2 })
                req.onsuccess?.()
              }, 10)
            }
          })
          return req
        },
      },
    },
  })
  const mod = await customLoad(path.join(root, 'src', 'localData', 'IndexedDbAccessor.ts'))
  const accessor = mod.createIndexedDbAccessor({
    getDatabaseName: () => 'BlockedTestDb',
    getDatabaseVersion: () => 2,
    logPrefix: 'BlockedDB',
    blockedTimeoutMs: 40,
  })

  await accessor.initDatabase(() => {})
  assert.equal(openCalls, 1)
  assert.equal(accessor.getConnectionState(), 'open')

  // Timeout scenario
  accessor.resetForTest()
  scenario = 'timeout'
  openCalls = 0
  abortedUpgrade = false
  lateClosed = false

  await accessor.initDatabase(() => {
    assert.fail('Late upgrade after timeout must not execute callback')
  })
  assert.equal(openCalls, 1, 'Blocked timeout must not retry 3 times')
  assert.equal(accessor.getConnectionState(), 'degraded')

  // Simulate late events arriving after timeout
  pendingReq.onupgradeneeded?.({ oldVersion: 1, newVersion: 2 })
  assert.equal(abortedUpgrade, true, 'Late onupgradeneeded must abort transaction')
  pendingReq.onsuccess?.()
  assert.equal(lateClosed, true, 'Late onsuccess must immediately close leaked connection')
  assert.equal(accessor.getConnectionState(), 'degraded')
})

for (const mode of ['error', 'throw']) {
  testDatabases(`VersionError via ${mode} short-circuits retries and subsequent initDatabase`, async ({ filename, logPrefix }) => {
    const warnings = []
    let openCalls = 0
    const versionErr = createNamedError('VersionError', 'Requested version is lower than existing version')
    const customLoad = await loadInternalModules({
      window: {
        URL,
        Number,
        CLIENT_VERSION: 'DEVELOP',
        console: { warn: (...args) => warnings.push(args) },
        indexedDB: {
          open() {
            openCalls++
            if (mode === 'throw') throw versionErr
            const req = { result: null, error: versionErr }
            queueMicrotask(() => req.onerror())
            return req
          },
        },
      },
    })
    const accessor = await customLoad(path.join(root, 'src', 'localData', filename))
    await accessor.initDatabase(() => {})
    assert.equal(openCalls, 1)
    assert.equal(accessor.getConnectionState(), 'versionError')
    const failures = warnings.filter(([msg]) => msg.startsWith(`${logPrefix} failed to init`))
    assert.equal(failures.length, 1)
    assert.equal(failures[0][0], `${logPrefix} failed to init (attempt 1/3).`)
    assert.equal(failures[0][1], versionErr)

    await accessor.initDatabase(() => {})
    assert.equal(openCalls, 1, 'initDatabase must short-circuit after VersionError')
  })
}

test('missing indexedDB degrades cleanly without throwing', { timeout: 10_000 }, async () => {
  const warnings = []
  const customLoad = await loadInternalModules({
    window: {
      URL,
      Number,
      CLIENT_VERSION: 'DEVELOP',
      console: { warn: (...args) => warnings.push(args) },
    },
    indexedDB: undefined,
  })
  const mod = await customLoad(path.join(root, 'src', 'localData', 'IndexedDbAccessor.ts'))
  await mod.initDatabase(() => {})
  assert.equal(mod.getConnectionState(), 'degraded')
  assert.equal(warnings.some(([msg]) => msg.includes('unavailable')), true)
})

test('full try/catch resilience handles sync transaction throw, encode throw, QuotaExceededError, and read aborts', { timeout: 10_000 }, async () => {
  const warnings = []
  let activeDb = null
  const customLoad = await loadInternalModules({
    window: {
      URL,
      Number,
      CLIENT_VERSION: 'DEVELOP',
      console: { warn: (...args) => warnings.push(args) },
      indexedDB: {
        open() {
          const req = { result: activeDb }
          queueMicrotask(() => req.onsuccess())
          return req
        },
      },
    },
  })
  const mod = await customLoad(path.join(root, 'src', 'localData', 'IndexedDbAccessor.ts'))

  // 1. transaction() throwing synchronously
  const txFailConn = createDatabase([], { failTransaction: new Error('InvalidStateError') })
  activeDb = txFailConn.database
  mod.resetForTest()
  await mod.initDatabase(() => {})
  const s1 = new mod.Store1({ storeName: 's1', encode: v => v, decode: v => v })
  const s2 = new mod.Store2({ storeName: 's2', encode: v => v, decode: v => v })
  assert.equal(await s1.getData(1), null)
  assert.equal((await s1.getAllDataDict()).size, 0)
  assert.equal((await s1.getAllEncodedDataDict()).size, 0)
  assert.equal(await s1.getAllDataCount(), 0)
  await s1.setData(1, 'v')
  assert.equal(await s2.getData(1, 2), null)
  assert.equal((await s2.getAllDataDict()).size, 0)
  assert.equal((await s2.getAllDataDictForKey1(1)).size, 0)
  assert.equal((await s2.getAllEncodedDataDict()).size, 0)
  assert.equal(await s2.getAllDataCount(), 0)
  await s2.setData(1, 2, 'v')

  // 2. _encode throw on setData does not open tx or pollute cache
  const okConn = createDatabase([{ key: 1, value: 'db-val' }], { mutateRecords: true })
  activeDb = okConn.database
  mod.resetForTest()
  await mod.initDatabase(() => {})
  const badEncodeStore = new mod.Store1({
    storeName: 'bad-enc',
    encode: () => { throw new Error('encode boom') },
    decode: v => v,
  })
  await badEncodeStore.setData(1, 'new-val')
  assert.equal(okConn.getWriteTxCount(), 0)
  assert.equal(await badEncodeStore.getData(1), 'db-val')

  // 3. QuotaExceededError logs diagnostic and does not pollute cache
  warnings.length = 0
  const quotaErr = createNamedError('QuotaExceededError', 'Disk full')
  const quotaConn = createDatabase([], { failPut: quotaErr, mutateRecords: true })
  activeDb = quotaConn.database
  mod.resetForTest()
  await mod.initDatabase(() => {})
  const quotaStore1 = new mod.Store1({ storeName: 'q1', encode: v => v, decode: v => v })
  const quotaStore2 = new mod.Store2({ storeName: 'q2', encode: v => v, decode: v => v })
  await quotaStore1.setData(9, 'should-not-cache')
  await quotaStore2.setData(9, 1, 'should-not-cache')
  assert.equal(warnings.filter(([msg]) => msg.includes('storage quota exceeded')).length >= 2, true)
  const freshReadConn = createDatabase([], { mutateRecords: true })
  activeDb = freshReadConn.database
  mod.resetForTest()
  await mod.initDatabase(() => {})
  assert.equal(await quotaStore1.getData(9), null)
  assert.equal(await quotaStore2.getData(9, 1), null)

  // 4. Read transaction abort resolves cleanly
  const abortConn = createDatabase([{ key: 1, value: 'x' }], { abortReadTx: new Error('Aborted') })
  activeDb = abortConn.database
  mod.resetForTest()
  await mod.initDatabase(() => {})
  const abortStore = new mod.Store1({ storeName: 'ab', encode: v => v, decode: v => v })
  assert.equal(await abortStore.getData(1), null)
  assert.equal((await abortStore.getAllDataDict()).size, 0)
  assert.equal((await abortStore.getAllEncodedDataDict()).size, 0)
  assert.equal(await abortStore.getAllDataCount(), 0)
})

testStores('Store1 skips corrupted records, caches null on getData, and evicts dirty keys in background', async ({ Store1, createStore }) => {
  const decode = value => {
    if (value === 'BAD') throw new Error('Corrupted payload')
    return `decoded:${value}`
  }
  const records = [
    { key: 1, value: 'BAD' },
    { key: 2, value: 'GOOD' },
  ]
  const { store, writes } = await createStore(Store1, records, {
    decode,
    dbOptions: { mutateRecords: true },
  })
  assert.equal(await store.getData(1), null)
  await flushMicrotasks()
  assert.deepEqual(writes, [['delete', 1]])
  assert.deepEqual(records, [{ key: 2, value: 'GOOD' }])
  // Second getData hits cached null without re-reading
  const writesAfterFirst = writes.length
  assert.equal(await store.getData(1), null)
  assert.equal(writes.length, writesAfterFirst)

  // getAllDataDict skips corrupted record and continues returning valid records
  const records2 = [
    { key: 10, value: 'GOOD1' },
    { key: 11, value: 'BAD' },
    { key: 12, value: 'GOOD2' },
  ]
  const res2 = await createStore(Store1, records2, {
    decode,
    dbOptions: {
      mutateRecords: true,
      failDelete: new Error('Evict failed'),
    },
  })
  const allDict = await res2.store.getAllDataDict()
  assert.deepEqual(entries(allDict), [[10, 'decoded:GOOD1'], [12, 'decoded:GOOD2']])
  await flushMicrotasks()
  assert.deepEqual(res2.writes, [['delete', 11]])
  // Cached enumeration omits corrupted key 11
  assert.deepEqual(entries(await res2.store.getAllDataDict()), [[10, 'decoded:GOOD1'], [12, 'decoded:GOOD2']])
})

testStores('Store2 skips corrupted records in getData, getAllDataDict, and getAllDataDictForKey1 and evicts in background', async ({ Store2, createStore }) => {
  const decode = value => {
    if (value === 'BAD') throw new Error('Corrupted payload')
    return `decoded:${value}`
  }
  const records = [
    { key1: 1, key2: 1, value: 'BAD' },
    { key1: 1, key2: 2, value: 'OK' },
    { key1: 2, key2: 1, value: 'BAD' },
    { key1: 2, key2: 2, value: 'OK2' },
  ]
  const { store, writes } = await createStore(Store2, records, {
    decode,
    dbOptions: { mutateRecords: true },
  })
  assert.equal(await store.getData(1, 1), null)
  await flushMicrotasks()
  assert.deepEqual(writes, [['delete', [1, 1]]])

  assert.deepEqual(entries(await store.getAllDataDictForKey1(2)), [[2, 'decoded:OK2']])
  await flushMicrotasks()
  assert.deepEqual(writes, [['delete', [1, 1]], ['delete', [2, 1]]])

  // getAllDataDict after fresh store skips corrupted record even if eviction fails
  const records2 = [
    { key1: 5, key2: 1, value: 'BAD' },
    { key1: 5, key2: 2, value: 'OK5' },
  ]
  const res2 = await createStore(Store2, records2, {
    decode,
    dbOptions: {
      mutateRecords: true,
      failDelete: new Error('Evict failed'),
    },
  })
  assert.deepEqual(nestedEntries(await res2.store.getAllDataDict()), [[5, [[2, 'decoded:OK5']]]])
  await flushMicrotasks()
  assert.deepEqual(res2.writes, [['delete', [5, 1]]])
})

testStores('Store1 setDataBatch is atomic, deduplicates last-write-wins, skips bad encodes, and preserves cache on abort', async ({ Store1, createStore }) => {
  const encode = v => {
    if (v === 'THROW') throw new Error('encode failed')
    return `enc:${v}`
  }
  const { store, writes, getWriteTxCount } = await createStore(Store1, [], {
    encode,
    dbOptions: { mutateRecords: true },
  })

  // Empty batch -> 0 tx
  await store.setDataBatch([])
  assert.equal(getWriteTxCount(), 0)

  // All entries fail encoding -> 0 tx
  await store.setDataBatch([[1, 'THROW']])
  assert.equal(getWriteTxCount(), 0)

  // Mixed batch: duplicate key last-write-wins, bad encode skipped, single readwrite tx
  await store.setDataBatch([
    [1, 'v1'],
    [2, 'v2'],
    [1, 'v1-final'],
    [3, 'THROW'],
    [2, null],
  ])
  assert.equal(getWriteTxCount(), 1)
  assert.deepEqual(writes, [
    ['put', { key: 1, value: 'enc:v1-final' }],
    ['delete', 2],
  ])
  assert.equal(await store.getData(1), 'v1-final')
  assert.equal(await store.getData(2), null)

  // tx.onabort does not pollute _cache
  const records = [{ key: 1, value: 'orig' }]
  let shouldAbort = true
  const res3 = await createStore(Store1, records, {
    encode: v => v,
    dbOptions: {
      mutateRecords: true,
      abortOnCommit: () => (shouldAbort ? createNamedError('QuotaExceededError', 'Full') : null),
    },
  })
  await res3.store.setDataBatch([[1, 'dirty'], [2, 'dirty2']])
  shouldAbort = false
  assert.equal(await res3.store.getData(1), 'orig', 'Aborted batch must not pollute _cache')
  assert.equal(await res3.store.getData(2), null, 'Aborted batch must not pollute _cache')

  // Sync put throw aborts tx and does not pollute _cache
  const syncErr = new Error('sync put boom')
  syncErr.sync = true
  let shouldThrowSync = true
  const res4 = await createStore(Store1, [{ key: 1, value: 'orig' }], {
    encode: v => v,
    dbOptions: {
      mutateRecords: true,
      failPut: () => (shouldThrowSync ? syncErr : null),
    },
  })
  await res4.store.setDataBatch([[1, 'dirty']])
  assert.equal(res4.getAbortedCount(), 1)
  shouldThrowSync = false
  assert.equal(await res4.store.getData(1), 'orig')
})

testStores('Store2 setDataBatch is atomic, deduplicates last-write-wins, skips bad encodes, and preserves cache on abort', async ({ Store2, createStore }) => {
  const encode = v => {
    if (v === 'THROW') throw new Error('encode failed')
    return `enc:${v}`
  }
  const { store, writes, getWriteTxCount } = await createStore(Store2, [], {
    encode,
    dbOptions: { mutateRecords: true },
  })

  await store.setDataBatch([])
  assert.equal(getWriteTxCount(), 0)
  await store.setDataBatch([[1, 1, 'THROW']])
  assert.equal(getWriteTxCount(), 0)

  await store.setDataBatch([
    [1, 1, 'a'],
    [1, 2, 'b'],
    [1, 1, 'a-final'],
    [1, 2, null],
    [2, 1, 'THROW'],
  ])
  assert.equal(getWriteTxCount(), 1)
  assert.deepEqual(writes, [
    ['put', { key1: 1, key2: 1, value: 'enc:a-final' }],
    ['delete', [1, 2]],
  ])
  assert.equal(await store.getData(1, 1), 'a-final')
  assert.equal(await store.getData(1, 2), null)

  let shouldAbort = true
  const resAbort = await createStore(Store2, [{ key1: 1, key2: 1, value: 'orig' }], {
    encode: v => v,
    dbOptions: {
      mutateRecords: true,
      abortOnCommit: () => (shouldAbort ? new Error('Abort') : null),
    },
  })
  await resAbort.store.setDataBatch([[1, 1, 'dirty'], [2, 2, 'dirty2']])
  shouldAbort = false
  assert.equal(await resAbort.store.getData(1, 1), 'orig')
  assert.equal(await resAbort.store.getData(2, 2), null)
})

test('Store2.getAllDataDictForKey1 uses IDBKeyRange.bound when available and falls back when absent', { timeout: 10_000 }, async () => {
  const records = [
    { key1: 1, key2: -5, value: 'neg' },
    { key1: 1, key2: 0, value: 'zero' },
    { key1: 1, key2: 10, value: 'pos' },
    { key1: 2, key2: 1, value: 'other' },
  ]

  // With IDBKeyRange.bound present
  const connWithRange = createDatabase(records, { mutateRecords: true, ignoreGetAllRange: true })
  const loadWithRange = await loadInternalModules({
    IDBKeyRange: createFakeKeyRangeCtor(),
    window: {
      URL,
      Number,
      indexedDB: {
        open() {
          const req = { result: connWithRange.database }
          queueMicrotask(() => req.onsuccess())
          return req
        },
      },
    },
  })
  const modWithRange = await loadWithRange(path.join(root, 'src', 'localData', 'IndexedDbAccessor.ts'))
  await modWithRange.initDatabase(() => {})
  const storeWithRange = new modWithRange.Store2({ storeName: 'r', encode: v => v, decode: v => v })
  const filtered = await storeWithRange.getAllDataDictForKey1(1)
  assert.deepEqual(entries(filtered), [[ -5, 'neg' ], [ 0, 'zero' ], [ 10, 'pos' ]])
  assert.equal(connWithRange.getAllArgs.length, 1)
  assert.equal(connWithRange.getAllArgs[0].length, 1)
  const capturedRange = connWithRange.getAllArgs[0][0]
  assert.equal(capturedRange.__isFakeKeyRange, true)
  assert.deepEqual(Array.from(capturedRange.lower), [1, -Infinity])
  assert.deepEqual(Array.from(capturedRange.upper), [1, Infinity])
  assert.equal(capturedRange.lowerOpen, false)
  assert.equal(capturedRange.upperOpen, false)

  // Without IDBKeyRange present -> falls back to zero-arg getAll()
  const connNoRange = createDatabase(records, { mutateRecords: true })
  const loadNoRange = await loadInternalModules({
    IDBKeyRange: undefined,
    window: {
      URL,
      Number,
      indexedDB: {
        open() {
          const req = { result: connNoRange.database }
          queueMicrotask(() => req.onsuccess())
          return req
        },
      },
    },
  })
  const modNoRange = await loadNoRange(path.join(root, 'src', 'localData', 'IndexedDbAccessor.ts'))
  await modNoRange.initDatabase(() => {})
  const storeNoRange = new modNoRange.Store2({ storeName: 'r', encode: v => v, decode: v => v })
  const filteredNoRange = await storeNoRange.getAllDataDictForKey1(1)
  assert.deepEqual(entries(filteredNoRange), [[ -5, 'neg' ], [ 0, 'zero' ], [ 10, 'pos' ]])
  assert.equal(connNoRange.getAllArgs.length, 1)
  assert.equal(connNoRange.getAllArgs[0].length, 0)
})

testStores('Store1 clearMemoryCache and clearStore synchronize cache and IDB', async ({ Store1, createStore }) => {
  const records = [{ key: 1, value: 'one' }]
  let shouldAbort = false
  const { store, getReadCount, getClears } = await createStore(Store1, records, {
    dbOptions: {
      mutateRecords: true,
      abortOnCommit: () => (shouldAbort ? new Error('Abort clear') : null),
    },
  })

  assert.deepEqual(entries(await store.getAllDataDict()), [[1, 'one']])
  assert.equal(getReadCount(), 1)

  // clearMemoryCache does not touch IDB
  store.clearMemoryCache()
  assert.equal(getClears(), 0)
  assert.deepEqual(entries(await store.getAllDataDict()), [[1, 'one']])
  assert.equal(getReadCount(), 2)

  // clearStore aborted -> preserves cache & _hasCalledGetAllData
  shouldAbort = true
  await store.clearStore()
  assert.deepEqual(entries(await store.getAllDataDict()), [[1, 'one']])
  assert.equal(getReadCount(), 2, 'Aborted clearStore must not reset _hasCalledGetAllData')

  // clearStore succeeded -> clears IDB, cache, and _hasCalledGetAllData
  shouldAbort = false
  await store.clearStore()
  assert.equal(records.length, 0)
  assert.equal((await store.getAllDataDict()).size, 0)
  assert.equal(getReadCount(), 3, 'Committed clearStore must reset _hasCalledGetAllData')
})

testStores('Store2 clearMemoryCache and clearStore synchronize cache and IDB', async ({ Store2, createStore }) => {
  const records = [{ key1: 1, key2: 1, value: 'one' }]
  let shouldAbort = false
  const { store, getReadCount, getClears } = await createStore(Store2, records, {
    dbOptions: {
      mutateRecords: true,
      abortOnCommit: () => (shouldAbort ? new Error('Abort clear') : null),
    },
  })

  assert.deepEqual(nestedEntries(await store.getAllDataDict()), [[1, [[1, 'one']]]])
  assert.equal(getReadCount(), 1)

  store.clearMemoryCache()
  assert.equal(getClears(), 0)
  assert.deepEqual(nestedEntries(await store.getAllDataDict()), [[1, [[1, 'one']]]])
  assert.equal(getReadCount(), 2)

  shouldAbort = true
  await store.clearStore()
  assert.deepEqual(nestedEntries(await store.getAllDataDict()), [[1, [[1, 'one']]]])
  assert.equal(getReadCount(), 2)

  shouldAbort = false
  await store.clearStore()
  assert.equal(records.length, 0)
  assert.equal((await store.getAllDataDict()).size, 0)
  assert.equal(getReadCount(), 3)
})

test('Store2.deleteForKey1 works with IDBKeyRange, getAllKeys fallback, getAll fallback, and preserves cache on abort', { timeout: 10_000 }, async () => {
  async function runDeleteForKey1Case({ useRange, omitGetAllKeys }) {
    const records = [
      { key1: 1, key2: 1, value: 'a' },
      { key1: 1, key2: 2, value: 'b' },
      { key1: 2, key2: 1, value: 'c' },
    ]
    let shouldAbort = false
    const conn = createDatabase(records, {
      mutateRecords: true,
      omitGetAllKeys,
      abortOnCommit: () => (shouldAbort ? new Error('Abort delete') : null),
    })
    const customLoad = await loadInternalModules({
      IDBKeyRange: useRange ? createFakeKeyRangeCtor() : undefined,
      window: {
        URL,
        Number,
        indexedDB: {
          open() {
            const req = { result: conn.database }
            queueMicrotask(() => req.onsuccess())
            return req
          },
        },
      },
    })
    const mod = await customLoad(path.join(root, 'src', 'localData', 'IndexedDbAccessor.ts'))
    await mod.initDatabase(() => {})
    const store = new mod.Store2({ storeName: 's', encode: v => v, decode: v => v })

    assert.deepEqual(nestedEntries(await store.getAllDataDict()), [
      [1, [[1, 'a'], [2, 'b']]],
      [2, [[1, 'c']]],
    ])
    const readsBefore = conn.getReadCount()

    // Aborted deleteForKey1 preserves cache and _hasCalledGetAllData
    shouldAbort = true
    await store.deleteForKey1(1)
    assert.deepEqual(entries(await store.getAllDataDictForKey1(1)), [[1, 'a'], [2, 'b']])

    // Committed deleteForKey1 removes only key1 from IDB and cache, keeps _hasCalledGetAllData
    shouldAbort = false
    await store.deleteForKey1(1)
    assert.deepEqual(records, [{ key1: 2, key2: 1, value: 'c' }])
    const readsAfterDelete = conn.getReadCount()
    assert.equal((await store.getAllDataDictForKey1(1)).size, 0)
    assert.deepEqual(entries(await store.getAllDataDictForKey1(2)), [[1, 'c']])
    assert.equal(conn.getReadCount(), readsAfterDelete, '_hasCalledGetAllData must stay true after deleteForKey1')
    assert.ok(readsAfterDelete >= readsBefore)
  }

  await runDeleteForKey1Case({ useRange: true, omitGetAllKeys: false })
  await runDeleteForKey1Case({ useRange: false, omitGetAllKeys: false })
  await runDeleteForKey1Case({ useRange: false, omitGetAllKeys: true })
})

// --- Phase 0D-6b2 Phase 1 tests ---

test('IndexedDbAccessor health ExternalStore tracks lifecycle transitions, lastErrorName, deduplication, and resetForTest', { timeout: 10_000 }, async () => {
  let activeConn = null
  let openMode = 'success'
  let openError = null
  let pendingReq = null
  const customLoad = await loadInternalModules({
    window: {
      URL,
      Number,
      CLIENT_VERSION: 'DEVELOP',
      console: { warn: () => {} },
      indexedDB: {
        open() {
          if (openMode === 'throw') throw openError
          const req = { result: activeConn?.database ?? null, error: openError, transaction: { abort() {} } }
          pendingReq = req
          queueMicrotask(() => {
            if (openMode === 'success') req.onsuccess?.()
            else if (openMode === 'error') req.onerror?.()
            else if (openMode === 'blockedThenOpen') {
              req.onblocked?.()
              setTimeout(() => req.onsuccess?.(), 10)
            } else if (openMode === 'blockedTimeout') {
              req.onblocked?.()
            }
          })
          return req
        },
      },
    },
  })
  const mod = await customLoad(path.join(root, 'src', 'localData', 'IndexedDbAccessor.ts'))
  const accessor = mod.createIndexedDbAccessor({
    getDatabaseName: () => 'HealthTestDb',
    getDatabaseVersion: () => 1,
    logPrefix: 'HealthDB',
    blockedTimeoutMs: 30,
  })

  const plain = value => JSON.parse(JSON.stringify(value))
  const snapshots = []
  const unsub = accessor.subscribeHealth(snap => snapshots.push(snap))
  assert.deepEqual(plain(accessor.getHealthSnapshot()), {
    connectionState: 'idle',
    isDegraded: false,
    needsRefresh: false,
    lastErrorName: null,
    revision: 0,
  })
  assert.equal(Object.isFrozen(accessor.getHealthSnapshot()), true)

  // idle -> connecting -> open
  activeConn = createDatabase([])
  openMode = 'success'
  await accessor.initDatabase(() => {})
  assert.deepEqual(snapshots.map(s => s.connectionState), ['connecting', 'open'])
  assert.deepEqual(plain(accessor.getHealthSnapshot()), {
    connectionState: 'open',
    isDegraded: false,
    needsRefresh: false,
    lastErrorName: null,
    revision: 2,
  })

  // Calling initDatabase while open does not bump revision or notify
  await accessor.initDatabase(() => {})
  assert.equal(snapshots.length, 2)
  assert.equal(accessor.getHealthSnapshot().revision, 2)

  // closedByVersionChange sets needsRefresh=true
  activeConn.database.onversionchange()
  assert.equal(accessor.getHealthSnapshot().connectionState, 'closedByVersionChange')
  assert.equal(accessor.getHealthSnapshot().needsRefresh, true)
  assert.equal(accessor.getHealthSnapshot().isDegraded, false)

  // resetForTest resets snapshot to idle and clears listeners
  accessor.resetForTest()
  assert.deepEqual(plain(accessor.getHealthSnapshot()), {
    connectionState: 'idle',
    isDegraded: false,
    needsRefresh: false,
    lastErrorName: null,
    revision: 0,
  })
  const countAfterReset = snapshots.length
  unsub()

  // blocked -> open clears transient blocked cleanly
  const snapshots2 = []
  accessor.subscribeHealth(snap => snapshots2.push(snap))
  activeConn = createDatabase([])
  openMode = 'blockedThenOpen'
  await accessor.initDatabase(() => {})
  assert.deepEqual(snapshots2.map(s => s.connectionState), ['connecting', 'blocked', 'open'])
  assert.equal(accessor.getHealthSnapshot().lastErrorName, null)
  assert.equal(snapshots.length, countAfterReset, 'resetForTest must clear previous listeners')

  // blocked -> timeout -> degraded with NonRetryableBlockedTimeoutError
  accessor.resetForTest()
  const snapshots3 = []
  accessor.subscribeHealth(snap => snapshots3.push(snap))
  openMode = 'blockedTimeout'
  await accessor.initDatabase(() => {})
  assert.deepEqual(snapshots3.map(s => s.connectionState), ['connecting', 'blocked', 'degraded'])
  assert.equal(accessor.getHealthSnapshot().isDegraded, true)
  assert.equal(accessor.getHealthSnapshot().needsRefresh, false)
  assert.equal(accessor.getHealthSnapshot().lastErrorName, 'NonRetryableBlockedTimeoutError')
  assert.ok(pendingReq != null)

  // 3-attempt failure -> degraded with last error name
  accessor.resetForTest()
  openMode = 'error'
  openError = createNamedError('InvalidStateError', 'db unavailable')
  await accessor.initDatabase(() => {})
  assert.equal(accessor.getHealthSnapshot().connectionState, 'degraded')
  assert.equal(accessor.getHealthSnapshot().isDegraded, true)
  assert.equal(accessor.getHealthSnapshot().lastErrorName, 'InvalidStateError')

  // degraded -> connecting -> open clears lastErrorName back to null and deduplicates repeated open
  const recoverSnapshots = []
  const unsubRecover = accessor.subscribeHealth(snap => recoverSnapshots.push(snap))
  activeConn = createDatabase([])
  openMode = 'success'
  openError = null
  await accessor.initDatabase(() => {})
  assert.deepEqual(recoverSnapshots.map(s => [s.connectionState, s.lastErrorName]), [
    ['connecting', 'InvalidStateError'],
    ['open', null],
  ])
  const revAfterOpen = accessor.getHealthSnapshot().revision
  await accessor.initDatabase(() => {})
  assert.equal(accessor.getHealthSnapshot().revision, revAfterOpen)
  assert.equal(recoverSnapshots.length, 2)
  unsubRecover()

  // VersionError -> versionError with needsRefresh=true and lastErrorName="VersionError"
  accessor.resetForTest()
  openMode = 'error'
  openError = createNamedError('VersionError', 'downgrade')
  await accessor.initDatabase(() => {})
  assert.equal(accessor.getHealthSnapshot().connectionState, 'versionError')
  assert.equal(accessor.getHealthSnapshot().needsRefresh, true)
  assert.equal(accessor.getHealthSnapshot().isDegraded, false)
  assert.equal(accessor.getHealthSnapshot().lastErrorName, 'VersionError')

  // Missing indexedDB -> degraded with lastErrorName="Unavailable"
  const noIdbLoad = await loadInternalModules({
    window: { URL, Number, CLIENT_VERSION: 'DEVELOP', console: { warn: () => {} } },
    indexedDB: undefined,
  })
  const noIdbMod = await noIdbLoad(path.join(root, 'src', 'localData', 'IndexedDbAccessor.ts'))
  await noIdbMod.initDatabase(() => {})
  assert.deepEqual(plain(noIdbMod.getHealthSnapshot()), {
    connectionState: 'degraded',
    isDegraded: true,
    needsRefresh: false,
    lastErrorName: 'Unavailable',
    revision: 2,
  })
})

testStores('Store1 and Store2 granular cache invalidation preserves untouched keys and resets _hasCalledGetAllData', async ({ Store1, Store2, createStore }) => {
  // Store1
  const s1Records = [{ key: 1, value: 'a' }, { key: 2, value: 'b' }, { key: 3, value: 'c' }]
  const s1Res = await createStore(Store1, s1Records, { dbOptions: { mutateRecords: true } })
  assert.deepEqual(entries(await s1Res.store.getAllDataDict()), [[1, 'a'], [2, 'b'], [3, 'c']])
  const s1ReadsAfterAll = s1Res.getReadCount()

  // Empty invalidation is a no-op and keeps _hasCalledGetAllData=true
  s1Res.store.invalidateMemoryCacheKeys([])
  assert.deepEqual(entries(await s1Res.store.getAllDataDict()), [[1, 'a'], [2, 'b'], [3, 'c']])
  assert.equal(s1Res.getReadCount(), s1ReadsAfterAll)

  // External DB mutation + single key invalidation
  s1Records[0].value = 'a-updated'
  s1Records.push({ key: 4, value: 'd' })
  s1Res.store.invalidateMemoryCacheKey(1)

  // Untouched key 2 still hits memory cache (0 extra reads)
  assert.equal(await s1Res.store.getData(2), 'b')
  assert.equal(s1Res.getReadCount(), s1ReadsAfterAll)

  // Invalidated key 1 re-reads DB
  assert.equal(await s1Res.store.getData(1), 'a-updated')
  assert.equal(s1Res.getReadCount(), s1ReadsAfterAll + 1)

  // _hasCalledGetAllData was reset, so getAllDataDict sees newly added key 4
  assert.deepEqual(entries(await s1Res.store.getAllDataDict()), [[1, 'a-updated'], [2, 'b'], [3, 'c'], [4, 'd']])
  assert.equal(s1Res.getReadCount(), s1ReadsAfterAll + 2)

  // Batch keys invalidation
  s1Records[1].value = 'b-updated'
  s1Records[2].value = 'c-updated'
  s1Res.store.invalidateMemoryCacheKeys([2, 3])
  assert.equal(await s1Res.store.getData(1), 'a-updated')
  assert.equal(s1Res.getReadCount(), s1ReadsAfterAll + 2)
  assert.equal(await s1Res.store.getData(2), 'b-updated')
  assert.equal(await s1Res.store.getData(3), 'c-updated')

  // Store2
  const s2Records = [
    { key1: 1, key2: 10, value: 'x1' },
    { key1: 1, key2: 20, value: 'x2' },
    { key1: 2, key2: 10, value: 'y1' },
  ]
  const s2Res = await createStore(Store2, s2Records, { dbOptions: { mutateRecords: true } })
  assert.deepEqual(nestedEntries(await s2Res.store.getAllDataDict()), [
    [1, [[10, 'x1'], [20, 'x2']]],
    [2, [[10, 'y1']]],
  ])
  const s2ReadsAfterAll = s2Res.getReadCount()

  // Empty array keeps _hasCalledGetAllData=true
  s2Res.store.invalidateMemoryCacheKeys([])
  assert.equal((await s2Res.store.getAllDataDict()).size, 2)
  assert.equal(s2Res.getReadCount(), s2ReadsAfterAll)

  // Single pair invalidation (key1=2, key2=10 empties inner Map)
  s2Records[2].value = 'y1-updated'
  s2Res.store.invalidateMemoryCacheKey(2, 10)
  assert.equal(await s2Res.store.getData(1, 10), 'x1')
  assert.equal(s2Res.getReadCount(), s2ReadsAfterAll)
  assert.equal(await s2Res.store.getData(2, 10), 'y1-updated')
  assert.equal(s2Res.getReadCount(), s2ReadsAfterAll + 1)

  // invalidateMemoryCacheKeys removes targeted pairs and leaves others cached
  s2Records[0].value = 'x1-updated'
  s2Records.push({ key1: 3, key2: 1, value: 'z1' })
  s2Res.store.invalidateMemoryCacheKeys([[1, 10]])
  assert.equal(await s2Res.store.getData(1, 20), 'x2')
  assert.equal(s2Res.getReadCount(), s2ReadsAfterAll + 1)
  assert.deepEqual(nestedEntries(await s2Res.store.getAllDataDict()), [
    [1, [[10, 'x1-updated'], [20, 'x2']]],
    [2, [[10, 'y1-updated']]],
    [3, [[1, 'z1']]],
  ])
  assert.equal(s2Res.getReadCount(), s2ReadsAfterAll + 2)

  // invalidateMemoryCacheForKey1 clears key1 only and resets _hasCalledGetAllData
  const s2ReadsBeforeKey1 = s2Res.getReadCount()
  s2Records[0].value = 'x1-v3'
  s2Res.store.invalidateMemoryCacheForKey1(1)
  assert.equal(await s2Res.store.getData(2, 10), 'y1-updated')
  assert.equal(s2Res.getReadCount(), s2ReadsBeforeKey1)
  assert.equal(await s2Res.store.getData(1, 10), 'x1-v3')
  assert.equal(s2Res.getReadCount(), s2ReadsBeforeKey1 + 1)
  assert.deepEqual(nestedEntries(await s2Res.store.getAllDataDict()), [
    [1, [[10, 'x1-v3'], [20, 'x2']]],
    [2, [[10, 'y1-updated']]],
    [3, [[1, 'z1']]],
  ])
  assert.equal(s2Res.getReadCount(), s2ReadsBeforeKey1 + 2)
})

test('Store1 and Store2 setData wait for tx.oncomplete, emit mutations only on commit, fold >128 batch keys, and isolate listener errors', { timeout: 10_000 }, async () => {
  let activeDb = null
  const customLoad = await loadInternalModules({
    window: {
      URL,
      Number,
      CLIENT_VERSION: 'DEVELOP',
      console: { warn: () => {} },
      indexedDB: {
        open() {
          const req = { result: activeDb }
          queueMicrotask(() => req.onsuccess?.())
          return req
        },
      },
    },
  })
  const plain = value => JSON.parse(JSON.stringify(value))
  const mod = await customLoad(path.join(root, 'src', 'localData', 'IndexedDbAccessor.ts'))
  assert.equal(mod.MAX_GRANULAR_MUTATION_KEYS, 128)

  // 1. Verify setData does NOT resolve until tx.oncomplete fires (even after request.onsuccess)
  {
    let deferredTx = null
    let putReq = null
    const manualDb = {
      close() {},
      transaction() {
        deferredTx = {
          error: null,
          oncomplete: null,
          onerror: null,
          onabort: null,
          objectStore() {
            return {
              get() {
                const req = { result: { key: 1, value: 'orig' }, onsuccess: null, onerror: null }
                queueMicrotask(() => req.onsuccess?.())
                return req
              },
              put() {
                putReq = { result: undefined, error: null, onsuccess: null, onerror: null }
                return putReq
              },
            }
          },
        }
        return deferredTx
      },
    }
    activeDb = manualDb
    mod.resetForTest()
    await mod.initDatabase(() => {})
    const store = new mod.Store1({ storeName: 'ManualS1', encode: v => v, decode: v => v })
    const events = []
    mod.subscribeMutation(evt => events.push(evt))

    let resolved = false
    const setPromise = store.setData(1, 'next').then(() => { resolved = true })
    putReq.onsuccess?.()
    await flushMicrotasks()
    assert.equal(resolved, false, 'setData must wait for tx.oncomplete')
    assert.equal(events.length, 0, 'mutation must not emit before tx.oncomplete')

    deferredTx.oncomplete?.()
    await setPromise
    assert.equal(resolved, true)
    assert.deepEqual(plain(events), [{ storeKind: 'store1', storeName: 'ManualS1', op: 'keys', keys: [1] }])
    assert.equal(await store.getData(1), 'next')
  }

  // 1b. Verify Store2.setData also waits for tx.oncomplete before resolving or emitting mutation
  {
    let deferredTx = null
    let putReq = null
    const manualDb = {
      close() {},
      transaction() {
        deferredTx = {
          error: null,
          oncomplete: null,
          onerror: null,
          onabort: null,
          objectStore() {
            return {
              get() {
                const req = { result: undefined, onsuccess: null, onerror: null }
                queueMicrotask(() => req.onsuccess?.())
                return req
              },
              put() {
                putReq = { result: undefined, error: null, onsuccess: null, onerror: null }
                return putReq
              },
            }
          },
        }
        return deferredTx
      },
    }
    activeDb = manualDb
    mod.resetForTest()
    await mod.initDatabase(() => {})
    const store2 = new mod.Store2({ storeName: 'ManualS2', encode: v => v, decode: v => v })
    const events2 = []
    mod.subscribeMutation(evt => events2.push(evt))

    let resolved2 = false
    const setPromise2 = store2.setData(10, 20, 'next2').then(() => { resolved2 = true })
    putReq.onsuccess?.()
    await flushMicrotasks()
    assert.equal(resolved2, false, 'Store2.setData must wait for tx.oncomplete')
    assert.equal(events2.length, 0, 'Store2 mutation must not emit before tx.oncomplete')

    deferredTx.oncomplete?.()
    await setPromise2
    assert.equal(resolved2, true)
    assert.deepEqual(plain(events2), [{ storeKind: 'store2', storeName: 'ManualS2', op: 'keyPairs', keyPairs: [[10, 20]] }])
    assert.equal(await store2.getData(10, 20), 'next2')
  }

  // 2. Abort on commit leaves cache clean and emits zero mutations; committed writes emit properly; >128 folds to "all"
  {
    let shouldAbort = false
    const conn = createDatabase([{ key: 1, value: 'orig' }], {
      mutateRecords: true,
      abortOnCommit: () => (shouldAbort ? new Error('commit abort') : null),
    })
    activeDb = conn.database
    mod.resetForTest()
    await mod.initDatabase(() => {})
    const s1 = new mod.Store1({ storeName: 'S1', encode: v => v, decode: v => v })
    const s2 = new mod.Store2({ storeName: 'S2', encode: v => v, decode: v => v })
    const events = []
    const unsubThrow = mod.subscribeMutation(() => { throw new Error('listener boom') })
    const unsub = mod.subscribeMutation(evt => events.push(evt))

    // Store1 aborted setData
    shouldAbort = true
    await s1.setData(1, 'dirty')
    assert.equal(events.length, 0)
    shouldAbort = false
    assert.equal(await s1.getData(1), 'orig')

    // Store1 committed setData (put & delete)
    await s1.setData(1, 'v2')
    await s1.setData(1, null)
    // Store2 aborted setData
    shouldAbort = true
    await s2.setData(10, 20, 'dirty2')
    assert.equal(events.length, 2)
    shouldAbort = false
    assert.equal(await s2.getData(10, 20), null)

    // Store2 committed setData, deleteForKey1, clearStore
    await s2.setData(10, 20, 'ok')
    await s2.deleteForKey1(10)
    await s2.clearStore()
    await s1.clearStore()

    assert.deepEqual(plain(events), [
      { storeKind: 'store1', storeName: 'S1', op: 'keys', keys: [1] },
      { storeKind: 'store1', storeName: 'S1', op: 'keys', keys: [1] },
      { storeKind: 'store2', storeName: 'S2', op: 'keyPairs', keyPairs: [[10, 20]] },
      { storeKind: 'store2', storeName: 'S2', op: 'key1', key1: 10 },
      { storeKind: 'store2', storeName: 'S2', op: 'all' },
      { storeKind: 'store1', storeName: 'S1', op: 'all' },
    ])

    // Aborted batch emits zero mutations
    events.length = 0
    shouldAbort = true
    await s1.setDataBatch([[1, 'a'], [2, 'b']])
    await s2.setDataBatch([[1, 1, 'a']])
    assert.equal(events.length, 0)
    shouldAbort = false

    // Exactly 128 keys stays granular; 129 folds to "all"
    const s1_128 = Array.from({ length: 128 }, (_, i) => [i, `v${i}`])
    const s1_129 = Array.from({ length: 129 }, (_, i) => [i, `v${i}`])
    await s1.setDataBatch(s1_128)
    await s1.setDataBatch(s1_129)
    const s2_128 = Array.from({ length: 128 }, (_, i) => [1, i, `v${i}`])
    const s2_129 = Array.from({ length: 129 }, (_, i) => [1, i, `v${i}`])
    await s2.setDataBatch(s2_128)
    await s2.setDataBatch(s2_129)

    assert.equal(events[0].op, 'keys')
    assert.equal(events[0].keys.length, 128)
    assert.deepEqual(plain(events[1]), { storeKind: 'store1', storeName: 'S1', op: 'all' })
    assert.equal(events[2].op, 'keyPairs')
    assert.equal(events[2].keyPairs.length, 128)
    assert.deepEqual(plain(events[3]), { storeKind: 'store2', storeName: 'S2', op: 'all' })

    // Corrupted key eviction emits zero mutations
    events.length = 0
    const badConn = createDatabase([{ key: 99, value: 'CORRUPT' }], { mutateRecords: true })
    activeDb = badConn.database
    mod.resetForTest()
    await mod.initDatabase(() => {})
    const eventsAfterReset = []
    mod.subscribeMutation(evt => eventsAfterReset.push(evt))
    const corruptStore = new mod.Store1({
      storeName: 'Corrupt',
      encode: v => v,
      decode: () => { throw new Error('bad') },
    })
    assert.equal(await corruptStore.getData(99), null)
    await flushMicrotasks()
    assert.equal(eventsAfterReset.length, 0)

    unsubThrow()
    unsub()
  }
})

test('LocalData_Storage exposes 20-store IDB registry, invalidateIdbStoreCache routing, sync key groups, and subscribeLocalKeyWrite', { timeout: 10_000 }, async () => {
  const storageMap = new Map()
  const cookieWrites = []
  let throwOnStorage = false
  const fakeLocalStorage = {
    getItem: key => (storageMap.has(key) ? storageMap.get(key) : null),
    setItem: (key, value) => {
      if (throwOnStorage) throw new Error('quota')
      storageMap.set(key, String(value))
    },
    removeItem: key => {
      if (throwOnStorage) throw new Error('quota')
      storageMap.delete(key)
    },
  }
  const fakeDocument = {
    get cookie() {
      return cookieWrites.at(-1) ?? ''
    },
    set cookie(value) {
      cookieWrites.push(String(value))
    },
  }
  const plain = value => JSON.parse(JSON.stringify(value))
  const conn = createDatabase([], { mutateRecords: true })
  const customLoad = await loadInternalModules({
    document: fakeDocument,
    window: {
      URL,
      Number,
      GAME_VERSION: 'Test',
      CLIENT_VERSION: 'DEVELOP',
      localStorage: fakeLocalStorage,
      document: fakeDocument,
      console: { warn: () => {} },
      indexedDB: {
        open() {
          const req = { result: conn.database }
          queueMicrotask(() => req.onsuccess?.())
          return req
        },
      },
    },
  })
  const internal = await customLoad(path.join(root, 'src', 'internal.ts'))
  const storage = internal.LocalData_Storage

  // Registry covers all 20 Store* exports exactly
  const exportedStores = Object.entries(storage).filter(([name]) => name.startsWith('Store'))
  assert.equal(exportedStores.length, 20)
  assert.equal(storage.IDB_STORE_REGISTRY.size, 20)
  for (const [exportName] of exportedStores) {
    const storeName = exportName.slice('Store'.length)
    assert.equal(storage.IDB_STORE_REGISTRY.has(storeName), true, `Missing registry entry for ${storeName}`)
  }
  for (const [storeName, entry] of storage.IDB_STORE_REGISTRY.entries()) {
    assert.equal(
      storage.invalidateIdbStoreCache({ storeKind: entry.kind, storeName, op: 'all' }),
      true,
      `Expected invalidateIdbStoreCache(op: "all") to succeed for ${storeName}`,
    )
  }

  // Invalid routing safely returns false
  assert.equal(storage.invalidateIdbStoreCache({ storeKind: 'store1', storeName: 'NoSuchStore', op: 'all' }), false)
  assert.equal(storage.invalidateIdbStoreCache({ storeKind: 'store2', storeName: 'GameConfig', op: 'all' }), false)
  assert.equal(storage.invalidateIdbStoreCache({ storeKind: 'store1', storeName: 'GameConfig', op: 'key1', key1: 1 }), false)
  assert.equal(storage.invalidateIdbStoreCache({ storeKind: 'store2', storeName: 'CampaignMapRawData', op: 'keys', keys: [1] }), false)

  // Valid routing invalidates real Store1 and Store2 memory caches
  await storage.init()
  const rawBytes = new Uint8Array([1, 2, 3, 4])
  await storage.StoreGameConfig.setData('V1', { sha256: 'abc', rawBytes })
  await storage.StoreGameConfig.setData('V2', { sha256: 'def', rawBytes })
  const readsBefore = conn.getReadCount()
  assert.equal((await storage.StoreGameConfig.getData('V1')).sha256, 'abc')
  assert.equal((await storage.StoreGameConfig.getData('V2')).sha256, 'def')
  assert.equal(conn.getReadCount(), readsBefore)
  assert.equal(storage.invalidateIdbStoreCache({ storeKind: 'store1', storeName: 'GameConfig', op: 'keys', keys: ['V1'] }), true)
  assert.equal((await storage.StoreGameConfig.getData('V2')).sha256, 'def')
  assert.equal(conn.getReadCount(), readsBefore)
  assert.equal((await storage.StoreGameConfig.getData('V1')).sha256, 'abc')
  assert.equal(conn.getReadCount(), readsBefore + 1)

  assert.equal(storage.invalidateIdbStoreCache({ storeKind: 'store1', storeName: 'GameConfig', op: 'all' }), true)
  assert.equal((await storage.StoreGameConfig.getData('V2')).sha256, 'def')
  assert.equal(conn.getReadCount(), readsBefore + 2)

  assert.equal(storage.invalidateIdbStoreCache({ storeKind: 'store2', storeName: 'CampaignMapRawData', op: 'keyPairs', keyPairs: [[1, 2]] }), true)
  assert.equal(storage.invalidateIdbStoreCache({ storeKind: 'store2', storeName: 'CampaignMapRawData', op: 'key1', key1: 1 }), true)
  assert.equal(storage.invalidateIdbStoreCache({ storeKind: 'store2', storeName: 'CampaignMapRawData', op: 'all' }), true)

  // Shared sync key groups
  assert.equal(storage.LANGUAGE_SYNC_KEY, 'Language')
  assert.equal(storage.SESSION_SYNC_KEYS.length, 4)
  assert.deepEqual(Array.from(storage.SESSION_SYNC_KEYS), [
    'SavedSessionToken',
    'SavedSessionAccount',
    'RememberSession',
    'SilentLoginToken',
  ])
  assert.equal(Object.keys(storage.LOCAL_SETTINGS_SYNC_KEYS_BY_SLICE).length, 5)
  assert.equal(storage.LOCAL_SETTINGS_SYNC_KEYS.length, 15)

  // subscribeLocalKeyWrite emits unprefixed logical keys on write, delete, and cookie fallback
  const writeEvents = []
  const unsubThrow = storage.subscribeLocalKeyWrite(() => { throw new Error('boom') })
  const unsub = storage.subscribeLocalKeyWrite(evt => writeEvents.push(evt))

  storage.setLanguageType(internal.Lang_Constants.LanguageType.Chinese)
  storage.clearSavedSessionToken()
  throwOnStorage = true
  const prevGlobalDoc = globalThis.document
  globalThis.document = fakeDocument
  try {
    storage.setSoundMainVolume(0.5)
    storage.clearSilentLoginToken()
  } finally {
    if (prevGlobalDoc === undefined) delete globalThis.document
    else globalThis.document = prevGlobalDoc
  }

  assert.deepEqual(plain(writeEvents), [
    { key: 'Language', value: '0' },
    { key: 'SavedSessionToken', value: null },
    { key: 'SoundMainVolume', value: '0.5' },
    { key: 'SilentLoginToken', value: null },
  ])
  assert.equal(storageMap.has('TinyWarsStorage_Test_SoundMainVolume'), false)
  assert.equal(cookieWrites.some(c => c.startsWith('TinyWarsStorage_Test_SoundMainVolume=0.5')), true)

  unsub()
  storage.setStageScale(120)
  assert.equal(writeEvents.length, 4)

  const afterReset = []
  storage.subscribeLocalKeyWrite(evt => afterReset.push(evt))
  storage.resetLocalKeyWriteListenersForTest()
  storage.setStageScale(130)
  assert.equal(afterReset.length, 0)
  unsubThrow()
})
