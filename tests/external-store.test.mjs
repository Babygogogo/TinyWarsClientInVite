import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const internalPath = new URL('../src/internal.ts', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const load = await loadInternalModules()
const internal = await load(internalPath)
const {
  createExternalStore,
  subscribeSelector,
  shallowEqual,
} = internal.AuxiliaryTypes_ExternalStore

test('createExternalStore freezes snapshots by default, supports freezeSnapshot: false, and handles primitives', () => {
  const objStore = createExternalStore({ count: 0, nested: { label: 'a' } })
  const s0 = objStore.getSnapshot()
  assert.equal(Object.isFrozen(s0), true)
  // Only shallow-freezes snapshot object itself, not nested objects.
  assert.equal(Object.isFrozen(s0.nested), false)
  assert.equal(objStore.getSnapshot(), s0)

  const s1 = objStore.setState({ count: 1, nested: { label: 'b' } })
  assert.equal(Object.isFrozen(s1), true)
  assert.equal(Object.isFrozen(s1.nested), false)
  assert.equal(objStore.getSnapshot(), s1)

  const unfrozenStore = createExternalStore({ count: 0 }, { freezeSnapshot: false })
  const u0 = unfrozenStore.getSnapshot()
  assert.equal(Object.isFrozen(u0), false)
  const u1 = unfrozenStore.setState({ count: 1 })
  assert.equal(Object.isFrozen(u1), false)

  // Primitive state including NaN with Object.is semantics.
  const nanStore = createExternalStore(Number.NaN)
  let nanCalls = 0
  nanStore.subscribe(() => { ++nanCalls })
  assert.equal(Number.isNaN(nanStore.getSnapshot()), true)
  nanStore.setState(Number.NaN)
  assert.equal(nanCalls, 0)
  nanStore.setState(0)
  assert.equal(nanCalls, 1)
  nanStore.setState(-0)
  assert.equal(nanCalls, 2)
})

test('setState and update short-circuit with default Object.is and custom equals', () => {
  const store = createExternalStore({ count: 1, tag: 'init' })
  const received = []
  store.subscribe(snapshot => received.push(snapshot))

  const s0 = store.getSnapshot()
  const sameRef = store.setState(s0)
  assert.equal(sameRef, s0)
  assert.equal(received.length, 0)

  const fromUpdate = store.update(prev => prev)
  assert.equal(fromUpdate, s0)
  assert.equal(received.length, 0)

  const s1 = store.update(prev => ({ ...prev, count: prev.count + 1 }))
  assert.equal(s1.count, 2)
  assert.equal(received.length, 1)
  assert.equal(received[0], s1)

  // Custom equals skips notification and preserves prior reference.
  const eqStore = createExternalStore(
    { count: 1, tag: 'a' },
    { equals: (a, b) => a.count === b.count && a.tag === b.tag },
  )
  let eqCalls = 0
  eqStore.subscribe(() => { ++eqCalls })
  const e0 = eqStore.getSnapshot()
  const eSkipped = eqStore.setState({ count: 1, tag: 'a' })
  assert.equal(eSkipped, e0)
  assert.equal(eqCalls, 0)

  const eUpdateSkipped = eqStore.update(prev => ({ count: prev.count, tag: prev.tag }))
  assert.equal(eUpdateSkipped, e0)
  assert.equal(eqCalls, 0)

  const eChanged = eqStore.setState({ count: 2, tag: 'a' })
  assert.notEqual(eChanged, e0)
  assert.equal(eChanged.count, 2)
  assert.equal(eqCalls, 1)
})

test('subscribe handles re-entrant unsubscribe/subscribe/setState safely and unsubscribe is idempotent', () => {
  const store = createExternalStore(0)
  const log = []
  let unsubB = () => {}
  let unsubD = null
  let unsubSelf = () => {}

  unsubSelf = store.subscribe(value => {
    log.push(`A:${value}`)
    if (value === 1) {
      unsubB()
      unsubSelf()
      unsubSelf()
      unsubD = store.subscribe(v => log.push(`D:${v}`))
    }
  })

  unsubB = store.subscribe(value => {
    log.push(`B:${value}`)
  })

  store.subscribe(value => {
    log.push(`C:${value}`)
  })

  store.setState(1)
  // B was unsubscribed before its turn; D was subscribed during broadcast and must not run in wave 1.
  assert.deepEqual(Array.from(log), ['A:1', 'C:1'])

  log.length = 0
  store.setState(2)
  // A unsubscribed itself; B was unsubscribed; C and D receive wave 2.
  assert.deepEqual(Array.from(log), ['C:2', 'D:2'])
  unsubD?.()

  // Re-entrant setState inside a listener keeps getSnapshot consistent.
  const reentrantStore = createExternalStore(0)
  const seen = []
  reentrantStore.subscribe(value => {
    seen.push(`L1:${value}:snap=${reentrantStore.getSnapshot()}`)
    if (value === 1) {
      reentrantStore.setState(2)
    }
  })
  reentrantStore.subscribe(value => {
    seen.push(`L2:${value}:snap=${reentrantStore.getSnapshot()}`)
  })
  const outerResult = reentrantStore.setState(1)
  assert.equal(outerResult, 1)
  assert.equal(reentrantStore.getSnapshot(), 2)
  assert.deepEqual(Array.from(seen), [
    'L1:1:snap=1',
    'L1:2:snap=2',
    'L2:2:snap=2',
    'L2:1:snap=2',
  ])
})

test('subscribeSelector notifies only on derived changes, supports custom equals and shallowEqual, and handles re-entrancy', () => {
  const store = createExternalStore({ a: 1, b: 10, c: { x: 1 } })
  const events = []

  const unsubA = subscribeSelector(
    store,
    s => s.a,
    (next, prev) => events.push(['a', next, prev]),
  )
  // Does not fire immediately on subscribe.
  assert.deepEqual(Array.from(events), [])

  store.setState({ a: 1, b: 20, c: { x: 1 } })
  assert.deepEqual(Array.from(events), [])

  store.setState({ a: 2, b: 20, c: { x: 1 } })
  assert.deepEqual(Array.from(events), [['a', 2, 1]])

  // Idempotent unsubscribe.
  unsubA()
  unsubA()
  store.setState({ a: 3, b: 20, c: { x: 1 } })
  assert.deepEqual(Array.from(events), [['a', 2, 1]])

  // shallowEqual selector.
  const pairEvents = []
  const unsubPair = subscribeSelector(
    store,
    s => ({ a: s.a, b: s.b }),
    (next, prev) => pairEvents.push([next.a, next.b, prev.a, prev.b]),
    shallowEqual,
  )
  store.setState({ a: 3, b: 20, c: { x: 2 } })
  assert.deepEqual(Array.from(pairEvents), [])
  store.setState({ a: 3, b: 21, c: { x: 2 } })
  assert.deepEqual(Array.from(pairEvents), [[3, 21, 3, 20]])
  unsubPair()

  // Custom equals selector (case-insensitive string).
  const textStore = createExternalStore({ label: 'Hello' })
  const textEvents = []
  subscribeSelector(
    textStore,
    s => s.label,
    (next, prev) => textEvents.push([next, prev]),
    (x, y) => x.toLowerCase() === y.toLowerCase(),
  )
  textStore.setState({ label: 'hello' })
  assert.deepEqual(Array.from(textEvents), [])
  textStore.setState({ label: 'World' })
  assert.deepEqual(Array.from(textEvents), [['World', 'Hello']])

  // Re-entrant setState inside selector listener tracks prevSelected accurately.
  const seqStore = createExternalStore({ step: 0 })
  const seqEvents = []
  subscribeSelector(
    seqStore,
    s => s.step,
    (next, prev) => {
      seqEvents.push([next, prev])
      if (next === 1) {
        seqStore.setState({ step: 2 })
      }
    },
  )
  seqStore.setState({ step: 1 })
  assert.deepEqual(Array.from(seqEvents), [
    [1, 0],
    [2, 1],
  ])
})

test('shallowEqual compares own enumerable properties with Object.is semantics', () => {
  const same = { a: 1 }
  assert.equal(shallowEqual(same, same), true)
  assert.equal(shallowEqual({ a: Number.NaN, b: 1 }, { a: Number.NaN, b: 1 }), true)
  assert.equal(shallowEqual({ z: 0 }, { z: -0 }), false)
  assert.equal(shallowEqual({ a: 1 }, { a: 1, b: 2 }), false)
  assert.equal(shallowEqual({ a: undefined }, { b: undefined }), false)

  const nested = { x: 1 }
  assert.equal(shallowEqual({ n: nested }, { n: nested }), true)
  assert.equal(shallowEqual({ n: { x: 1 } }, { n: { x: 1 } }), false)

  // Arrays vs plain array-like objects must not compare equal.
  assert.equal(shallowEqual([1, 2], { 0: 1, 1: 2 }), false)
  assert.equal(shallowEqual({ 0: 1, 1: 2 }, [1, 2]), false)
  assert.equal(shallowEqual([1, 2], [1, 2]), true)
  assert.equal(shallowEqual([1, 2], [1, 3]), false)

  const nullProtoA = Object.assign(Object.create(null), { a: 1, b: 2 })
  const nullProtoB = Object.assign(Object.create(null), { a: 1, b: 2 })
  const nullProtoC = Object.assign(Object.create(null), { a: 1, b: 3 })
  assert.equal(shallowEqual(nullProtoA, nullProtoB), true)
  assert.equal(shallowEqual(nullProtoA, nullProtoC), false)

  // Defensive checks for null/primitive values.
  assert.equal(shallowEqual(null, null), true)
  assert.equal(shallowEqual(null, {}), false)
  assert.equal(shallowEqual({}, null), false)
  assert.equal(shallowEqual(1, 1), true)
  assert.equal(shallowEqual(1, 2), false)
})

test('reset supports clearing listeners (default) or retaining and notifying listeners on change', () => {
  const initial = { count: 0 }
  const store = createExternalStore(initial)
  const calls = []
  store.subscribe(s => calls.push(s.count))

  // reset() default clears listeners without notifying.
  store.setState({ count: 5 })
  assert.deepEqual(Array.from(calls), [5])
  const afterReset = store.reset()
  assert.equal(afterReset.count, 0)
  assert.equal(Object.isFrozen(afterReset), true)
  assert.equal(store.getSnapshot(), afterReset)
  assert.deepEqual(Array.from(calls), [5])
  store.setState({ count: 9 })
  assert.deepEqual(Array.from(calls), [5])

  // reset(false) notifies when state changed and retains listeners.
  const retainedCalls = []
  store.subscribe(s => retainedCalls.push(s.count))
  const afterRetainedReset = store.reset(false)
  assert.equal(afterRetainedReset.count, 0)
  assert.deepEqual(Array.from(retainedCalls), [0])

  // reset(false) when already at initial state does not notify and still retains listeners.
  store.reset(false)
  assert.deepEqual(Array.from(retainedCalls), [0])
  store.setState({ count: 3 })
  assert.deepEqual(Array.from(retainedCalls), [0, 3])
})

test('reset(true) isolates listener generations across re-entrant resets and stale unsubscribes', () => {
  const store = createExternalStore(0)
  const log = []

  store.subscribe(value => {
    log.push(`oldA:${value}`)
    if (value === 1) {
      const resetSnap = store.reset(true)
      assert.equal(resetSnap, 0)
      store.subscribe(v => log.push(`new:${v}`))
    }
  })
  store.subscribe(value => {
    log.push(`oldB:${value}`)
  })

  const returned = store.setState(1)
  assert.equal(returned, 1)
  assert.equal(store.getSnapshot(), 0)
  // oldB is skipped because reset(true) replaced the active listener set; new listener is not called in the stale wave.
  assert.deepEqual(Array.from(log), ['oldA:1'])

  log.length = 0
  store.setState(2)
  assert.deepEqual(Array.from(log), ['new:2'])

  // Stale unsubscribe captured before reset(true) must not remove the same listener re-subscribed after reset.
  const sameFnCalls = []
  const sharedListener = value => sameFnCalls.push(value)
  const staleUnsub = store.subscribe(sharedListener)
  store.reset(true)
  const freshUnsub = store.subscribe(sharedListener)

  staleUnsub()
  store.setState(10)
  assert.deepEqual(Array.from(sameFnCalls), [10])

  freshUnsub()
  store.setState(20)
  assert.deepEqual(Array.from(sameFnCalls), [10])
})
