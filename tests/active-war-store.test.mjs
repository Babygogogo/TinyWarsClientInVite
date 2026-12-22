import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const internalPath = new URL('../src/internal.ts', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')

test('ActiveWarStore handles all 5 war kinds, freezes wrapper only, deduplicates identical entries, notifies synchronously, and resets cleanly', async () => {
  const load = await loadInternalModules()
  const internal = await load(internalPath)
  const store = internal.AppSessions_ActiveWarStore

  store.reset()

  const s0 = store.getSnapshot()
  assert.equal(Object.isFrozen(s0), true)
  assert.equal(s0.activeWar, null)
  assert.equal(s0.revision, 0)
  assert.equal(store.getActiveWar(), null)
  assert.equal(store.getWarInstance(), null)

  const seen = []
  const unsub = store.subscribe(snap => seen.push(snap))

  // clearActiveWar / setActiveWar(null) while already null is idempotent.
  assert.equal(store.clearActiveWar(), s0)
  assert.equal(store.setActiveWar(null), s0)
  assert.equal(seen.length, 0)

  const kinds = [
    'MultiPlayerWar',
    'SinglePlayerWar',
    'ReplayWar',
    'HalfwayReplayWar',
    'MapEditorWar',
  ]

  let expectedRevision = 0
  for (const kind of kinds) {
    const fakeWar = { id: `war-${kind}`, mutable: 0 }
    const next = store.setActiveWar({ kind, war: fakeWar })
    ++expectedRevision
    assert.equal(next.revision, expectedRevision)
    assert.equal(Object.isFrozen(next), true)
    assert.equal(Object.isFrozen(next.activeWar), true)
    assert.equal(Object.isFrozen(fakeWar), false)
    fakeWar.mutable = 42
    assert.equal(store.getActiveWar().kind, kind)
    assert.equal(store.getActiveWar().war, fakeWar)
    assert.equal(store.getWarInstance(), fakeWar)
    assert.equal(seen.length, expectedRevision)
    assert.equal(seen[seen.length - 1], next)

    // Same kind + same war reference must return previous snapshot without notifying.
    const same = store.setActiveWar({ kind, war: fakeWar })
    assert.equal(Object.is(same, next), true)
    assert.equal(seen.length, expectedRevision)
  }

  // Same war instance with a different kind must bump revision and notify.
  const sharedWar = { id: 'shared-war' }
  const r1 = store.setActiveWar({ kind: 'ReplayWar', war: sharedWar })
  const r2 = store.setActiveWar({ kind: 'HalfwayReplayWar', war: sharedWar })
  assert.notEqual(r2, r1)
  assert.equal(r2.revision, r1.revision + 1)
  assert.equal(r2.activeWar.kind, 'HalfwayReplayWar')
  assert.equal(r2.activeWar.war, sharedWar)

  // Different war instance with the same kind must bump revision and notify.
  const anotherWar = { id: 'another-war' }
  const r3 = store.setActiveWar({ kind: 'HalfwayReplayWar', war: anotherWar })
  assert.notEqual(r3, r2)
  assert.equal(r3.revision, r2.revision + 1)
  assert.equal(r3.activeWar.war, anotherWar)

  // clearActiveWar clears state, bumps revision, and notifies.
  const cleared = store.clearActiveWar()
  assert.equal(cleared.activeWar, null)
  assert.equal(cleared.revision, r3.revision + 1)
  assert.equal(store.getActiveWar(), null)
  assert.equal(store.getWarInstance(), null)

  // Unsubscribe is idempotent and stops notifications.
  const countBeforeUnsub = seen.length
  unsub()
  unsub()
  store.setActiveWar({ kind: 'MapEditorWar', war: { id: 'after-unsub' } })
  assert.equal(seen.length, countBeforeUnsub)

  // reset() and resetForTest() restore initial snapshot and clear subscribers.
  assert.equal(store.resetForTest, store.reset)
  let calledAfterReset = false
  store.subscribe(() => { calledAfterReset = true })
  const resetSnap = store.resetForTest()
  assert.equal(resetSnap, s0)
  assert.equal(store.getSnapshot().activeWar, null)
  assert.equal(store.getSnapshot().revision, 0)
  store.setActiveWar({ kind: 'SinglePlayerWar', war: { id: 'post-reset' } })
  assert.equal(calledAfterReset, false)

  store.reset()
})
