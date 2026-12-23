import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

test('Mail_Model_MailStore keeps frozen immutable snapshots and replaces only updated mail items on setMailIsNew', async () => {
  const load = await loadInternalModules()
  const MailStore = await load(path.join(srcDir, 'mail', 'model', 'MailStore.ts'))
  const { MailContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Mail', 'MailContainer.ts'))

  MailStore.resetForTest()
  const s0 = MailStore.getSnapshot()
  assert.equal(Object.isFrozen(s0), true)
  assert.equal(Object.isFrozen(s0.mailList), true)
  assert.equal(Object.isFrozen(s0.mailById), true)
  assert.equal(s0.isLoaded, false)
  assert.equal(s0.unreadCount, 0)
  assert.equal(s0.hasUnread, false)
  assert.equal(s0.revision, 0)

  const seen = []
  const unsub = MailStore.subscribe(snap => seen.push(snap))

  const c1 = MailContainer.fromJson({})
  const c2 = MailContainer.fromJson({})
  const c3 = MailContainer.fromJson({})

  // resetAllMails sorts descending by mailId and marks isLoaded=true.
  const s1 = MailStore.resetAllMails([
    { mailId: 10, createTimestamp: 100, isNew: false, mailContainer: c1 },
    { mailId: 30, createTimestamp: 300, isNew: true, mailContainer: c3 },
    { mailId: 20, createTimestamp: 200, isNew: true, mailContainer: c2 },
  ])
  assert.equal(s1.isLoaded, true)
  assert.equal(s1.revision, 1)
  assert.deepEqual(Array.from(s1.mailList, v => v.mailId), [30, 20, 10])
  assert.equal(s1.unreadCount, 2)
  assert.equal(s1.hasUnread, true)
  assert.equal(Object.isFrozen(s1.mailList), true)
  assert.equal(Object.isFrozen(s1.mailById), true)
  assert.equal(Object.isFrozen(s1.mailList[0]), true)

  // setMailIsNew replaces ONLY the target item and mailList reference.
  const prev30 = s1.mailById.get(30)
  const prev20 = s1.mailById.get(20)
  const prev10 = s1.mailById.get(10)
  const s2 = MailStore.setMailIsNew(30, false)
  assert.equal(s2.revision, 2)
  assert.notEqual(s2.mailList, s1.mailList)
  assert.notEqual(s2.mailById.get(30), prev30)
  assert.equal(s2.mailById.get(30).isNew, false)
  assert.equal(prev30.isNew, true)
  assert.equal(s2.mailById.get(20), prev20)
  assert.equal(s2.mailById.get(10), prev10)
  assert.equal(s2.unreadCount, 1)
  assert.equal(s2.hasUnread, true)

  // No-op when setting same isNew or unknown mailId.
  assert.equal(MailStore.setMailIsNew(30, false), s2)
  assert.equal(MailStore.setMailIsNew(999, true), s2)

  // upsertMail inserts sorted descending & preserves untouched references.
  const c4 = MailContainer.fromJson({})
  const s3 = MailStore.upsertMail({ mailId: 25, createTimestamp: 250, isNew: true, mailContainer: c4 })
  assert.deepEqual(Array.from(s3.mailList, v => v.mailId), [30, 25, 20, 10])
  assert.equal(s3.mailById.get(20), prev20)
  assert.equal(s3.unreadCount, 2)

  // deleteMail removes item and updates unreadCount.
  assert.equal(MailStore.deleteMail(999), s3)
  const s4 = MailStore.deleteMail(20)
  assert.deepEqual(Array.from(s4.mailList, v => v.mailId), [30, 25, 10])
  assert.equal(s4.unreadCount, 1)
  assert.equal(s4.hasUnread, true)

  // Reset to empty & repeated empty resetAllMails is a no-op.
  const s5 = MailStore.resetAllMails([])
  assert.equal(s5.isLoaded, true)
  assert.equal(s5.mailList.length, 0)
  assert.equal(s5.unreadCount, 0)
  assert.equal(s5.hasUnread, false)
  assert.equal(MailStore.resetAllMails([]), s5)

  // Re-entrant unsubscribe safety.
  unsub()
  let unsubB = () => {}
  let bCalls = 0
  const unsubA = MailStore.subscribe(() => { unsubB() })
  unsubB = MailStore.subscribe(() => { ++bCalls })
  MailStore.upsertMail({ mailId: 1, createTimestamp: 10, isNew: true, mailContainer: c1 })
  assert.equal(bCalls, 0)
  unsubA()

  MailStore.resetForTest()
})

test('Mail_Model_MailModel mirrors MailStore cleanly and obeys user lifecycle in DomainReadModelRegistry', async () => {
  const load = await loadInternalModules()
  const registry = await load(path.join(srcDir, 'appSessions', 'DomainReadModelRegistry.ts'))
  const MailStore = await load(path.join(srcDir, 'mail', 'model', 'MailStore.ts'))
  const MailModel = await load(path.join(srcDir, 'mail', 'model', 'MailModel.ts'))
  const { MailContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Mail', 'MailContainer.ts'))
  const { MailFullData } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Mail', 'MailFullData.ts'))

  const entry = registry.getRegisteredEntries().find(e => e.id === 'Mail_Model_MailStore')
  assert.deepEqual(entry ? { ...entry } : null, { id: 'Mail_Model_MailStore', scope: 'user' })

  const makeFullData = (mailId, isNew) => MailFullData.fromJson({
    mailId,
    createTimestamp: mailId * 10,
    isNew,
    encodedContainer: MailContainer.fromJson({}).encode(),
  })

  try {
    MailStore.resetForTest()
    const observed = []
    const unsub = MailStore.subscribe(snap => observed.push(snap))

    MailModel.resetAllMailDataArray([makeFullData(1, false), makeFullData(3, true)])
    assert.deepEqual(Array.from(MailModel.getAllMailDataArray(), v => v.getMailId()), [3, 1])
    assert.equal(MailModel.checkIsRed(), true)
    assert.equal(MailModel.getMail(3)?.getIsNew(), true)

    MailModel.updateOnMsgMailGetMail(makeFullData(2, true))
    assert.deepEqual(Array.from(MailModel.getAllMailDataArray(), v => v.getMailId()), [3, 2, 1])

    MailModel.updateOnMsgMailSetIsNew({ getMailId: () => 3, getIsNew: () => false })
    assert.equal(MailModel.getMail(3)?.getIsNew(), false)
    assert.equal(MailStore.getSnapshot().mailById.get(3).isNew, false)
    assert.equal(MailModel.checkIsRed(), true)

    MailModel.updateOnMsgMailDeleteMail(2)
    assert.deepEqual(Array.from(MailModel.getAllMailDataArray(), v => v.getMailId()), [3, 1])
    assert.equal(MailModel.checkIsRed(), false)

    // Disconnect preserves mail state.
    registry.handleNetworkDisconnected()
    assert.equal(MailModel.getAllMailDataArray().length, 2)

    // Logout clears mail state AND notifies active subscribers.
    const beforeLogout = observed.length
    registry.handleUserLogout()
    assert.equal(observed.length, beforeLogout + 1)
    assert.equal(MailStore.getSnapshot().isLoaded, false)
    assert.equal(MailStore.getSnapshot().mailList.length, 0)
    assert.equal(MailModel.getAllMailDataArray().length, 0)
    assert.equal(MailModel.getMail(3), null)
    assert.equal(MailModel.checkIsRed(), false)

    // Active subscriber still receives updates after logout.
    MailModel.updateOnMsgMailGetMail(makeFullData(9, true))
    assert.equal(observed.length, beforeLogout + 2)

    // resetAllForTest resets state and clears listeners.
    registry.resetAllForTest()
    assert.equal(MailStore.getSnapshot().mailList.length, 0)
    const afterReset = observed.length
    MailModel.updateOnMsgMailGetMail(makeFullData(10, true))
    assert.equal(observed.length, afterReset)

    unsub()
  } finally {
    registry.resetAllForTest()
  }
})
