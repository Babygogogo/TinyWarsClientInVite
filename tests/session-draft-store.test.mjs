import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const internalPath = new URL('../src/internal.ts', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')

test('SessionDraftStore manages draft lifecycle, pinning, retainOnly GC, subscriptions, and resetForTest', async () => {
  const load = await loadInternalModules()
  const internal = await load(internalPath)
  const store = internal.AppSessions_SessionDraftStore

  store.resetForTest()

  const s0 = store.getSnapshot()
  assert.equal(Object.isFrozen(s0), true)
  assert.equal(s0.size, 0)
  assert.equal(s0.revision, 0)
  assert.equal(store.getSize(), 0)
  assert.equal(store.getDraft(null), undefined)
  assert.equal(store.getDraft(undefined), undefined)
  assert.equal(store.getDraft(''), undefined)
  assert.equal(store.getDraft('missing'), undefined)
  assert.equal(store.hasDraft(null), false)
  assert.equal(store.hasDraft(undefined), false)
  assert.equal(store.hasDraft(''), false)
  assert.equal(store.hasDraft('missing'), false)

  const seen = []
  const unsub = store.subscribe(snap => seen.push(snap))

  const draftObj = { creatorName: 'test-creator', nested: { count: 1 } }
  const id1 = store.putDraft(draftObj)
  assert.equal(id1, 'draft-1')
  assert.equal(store.getDraft(id1), draftObj)
  assert.equal(Object.isFrozen(draftObj), false)
  draftObj.nested.count = 2
  assert.equal(store.getDraft(id1).nested.count, 2)
  assert.equal(store.hasDraft(id1), true)
  assert.equal(store.getSize(), 1)
  assert.equal(store.getSnapshot().size, 1)
  assert.equal(store.getSnapshot().revision, 1)

  const id2 = store.putDraft(undefined)
  assert.equal(id2, 'draft-2')
  assert.equal(store.hasDraft(id2), true)
  assert.equal(store.getDraft(id2), undefined)

  const id3 = store.putDraft({ roomId: 99 }, { prefix: 'mfr-create', pinned: true })
  assert.equal(id3, 'mfr-create-3')

  const id4 = store.putDraft('blank-prefix-value', { prefix: '   ' })
  assert.equal(id4, 'draft-4')

  assert.equal(store.getSize(), 4)
  assert.equal(seen.length, 4)

  // retainOnly keeps referenced IDs and pinned entries, drops the rest.
  const removed1 = store.retainOnly(new Set([id1]))
  assert.equal(removed1, 2)
  assert.equal(store.hasDraft(id1), true)
  assert.equal(store.hasDraft(id2), false)
  assert.equal(store.hasDraft(id3), true)
  assert.equal(store.hasDraft(id4), false)
  assert.equal(store.getSize(), 2)
  assert.equal(store.getSnapshot().size, 2)
  assert.equal(store.getSnapshot().revision, 5)
  assert.equal(seen.length, 5)

  // No-op retainOnly returns 0 and does not bump revision or notify.
  const snapBeforeNoop = store.getSnapshot()
  const removedNoop = store.retainOnly(new Set([id1]))
  assert.equal(removedNoop, 0)
  assert.equal(store.getSnapshot(), snapBeforeNoop)
  assert.equal(seen.length, 5)

  // unpinDraft allows subsequent retainOnly GC; unknown ID is a no-op.
  store.unpinDraft('does-not-exist')
  store.unpinDraft(id3)
  const removed2 = store.retainOnly(new Set([id1]))
  assert.equal(removed2, 1)
  assert.equal(store.hasDraft(id3), false)
  assert.equal(store.getSize(), 1)
  assert.equal(seen.length, 6)

  // deleteDraft removes pinned entries as well; missing delete is a no-op.
  const pinnedId = store.putDraft({ keep: true }, { prefix: 'pinned', pinned: true })
  assert.equal(pinnedId, 'pinned-5')
  assert.equal(store.deleteDraft('not-found'), false)
  assert.equal(store.getSize(), 2)
  const snapBeforeMissingDelete = store.getSnapshot()
  assert.equal(store.deleteDraft('still-not-found'), false)
  assert.equal(store.getSnapshot(), snapBeforeMissingDelete)

  assert.equal(store.deleteDraft(pinnedId), true)
  assert.equal(store.hasDraft(pinnedId), false)
  assert.equal(store.getSize(), 1)

  // Unsubscribe is idempotent and stops notifications.
  const countBeforeUnsub = seen.length
  unsub()
  unsub()
  store.deleteDraft(id1)
  assert.equal(seen.length, countBeforeUnsub)
  assert.equal(store.getSize(), 0)

  // resetForTest clears map, resets sequence to draft-1, restores initial snapshot, clears subscribers.
  store.putDraft('before-reset')
  let calledAfterReset = false
  store.subscribe(() => { calledAfterReset = true })
  store.resetForTest()
  const resetSnap = store.getSnapshot()
  assert.equal(resetSnap.size, 0)
  assert.equal(resetSnap.revision, 0)
  assert.equal(store.getSize(), 0)
  assert.equal(store.putDraft('after-reset'), 'draft-1')
  assert.equal(calledAfterReset, false)

  store.resetForTest()
})

test('SessionDraftStore.clearAll clears normal and pinned drafts, notifies subscribers, and preserves sequence numbers', async () => {
  const load = await loadInternalModules()
  const internal = await load(internalPath)
  const store = internal.AppSessions_SessionDraftStore

  store.resetForTest()
  const seen = []
  const unsub = store.subscribe(snap => seen.push(snap))

  // No-op when empty
  const s0 = store.getSnapshot()
  store.clearAll()
  assert.equal(store.getSnapshot(), s0)
  assert.equal(seen.length, 0)

  const normalId = store.putDraft({ a: 1 })
  const pinnedId = store.putDraft({ b: 2 }, { prefix: 'pin', pinned: true })
  assert.equal(normalId, 'draft-1')
  assert.equal(pinnedId, 'pin-2')
  assert.equal(store.getSize(), 2)
  assert.equal(seen.length, 2)

  store.clearAll()
  assert.equal(store.getSize(), 0)
  assert.equal(store.hasDraft(normalId), false)
  assert.equal(store.hasDraft(pinnedId), false)
  assert.equal(store.getSnapshot().size, 0)
  assert.equal(store.getSnapshot().revision, 3)
  assert.equal(seen.length, 3)

  // Sequence counter is preserved across clearAll (unlike resetForTest)
  assert.equal(store.putDraft({ c: 3 }), 'draft-3')
  assert.equal(seen.length, 4)

  unsub()
  store.resetForTest()
})
