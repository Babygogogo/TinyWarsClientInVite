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

test('Chat_Store enforces deep immutability, structural sharing, atomic batching, and pure unread selectors', async () => {
  const load = await loadInternalModules()
  const Chat_Constants = await load(path.join(srcDir, 'chat', 'Constants.ts'))
  const Chat_Store = await load(path.join(srcDir, 'chat', 'Store.ts'))

  Chat_Store.resetForTest()
  const s0 = Chat_Store.getSnapshot()
  assert.equal(Object.isFrozen(s0), true)
  assert.equal(Object.isFrozen(s0.messagesByCategory), true)
  assert.equal(Object.isFrozen(s0.readProgressByCategory), true)
  assert.equal(Object.isFrozen(s0.unreadByCategory), true)
  assert.equal(s0.hasAnyUnread, false)
  assert.equal(s0.hasSyncedMessages, false)
  assert.equal(s0.syncedUserId, null)
  assert.equal(s0.lastSyncedMessageId, 0)
  assert.equal(s0.revision, 0)

  const seen = []
  const unsub = Chat_Store.subscribe(snap => seen.push(snap))

  // Empty resetAllReadProgress on empty state is a no-op.
  assert.equal(Chat_Store.resetAllReadProgress([]), s0)
  assert.equal(seen.length, 0)

  // Calling addMessage while hasSyncedMessages === false does NOT advance lastSyncedMessageId.
  const sPreSync = Chat_Store.addMessage(Chat_Constants.ToCategoryId.PublicChannel, 3, {
    messageId: 500,
    fromUserId: 10,
    toCategory: Chat_Constants.ToCategoryId.PublicChannel,
    toTarget: 3,
    content: 'early push',
    timestamp: 50,
  })
  assert.equal(sPreSync.hasSyncedMessages, false)
  assert.equal(sPreSync.lastSyncedMessageId, 0)
  Chat_Store.clear()
  seen.length = 0

  // Empty setAllMessages on unsynced empty store commits hasSyncedMessages=true (zero-message account).
  const sEmptySynced = Chat_Store.setAllMessages([], { syncedUserId: 100, watermarkMessageId: 0 })
  assert.notEqual(sEmptySynced, s0)
  assert.equal(sEmptySynced.hasSyncedMessages, true)
  assert.equal(sEmptySynced.syncedUserId, 100)
  assert.equal(sEmptySynced.lastSyncedMessageId, 0)
  assert.equal(seen.length, 1)
  // Repeated identical empty setAllMessages is a no-op.
  assert.equal(Chat_Store.setAllMessages([], { syncedUserId: 100, watermarkMessageId: 0 }), sEmptySynced)
  assert.equal(seen.length, 1)
  seen.length = 0

  // Batch setAllMessages notifies exactly once and protects against caller mutation.
  const mutableMsg = {
    messageId: 1,
    fromUserId: 10,
    toCategory: Chat_Constants.ToCategoryId.PublicChannel,
    toTarget: Chat_Constants.PublicChannelId.PublicCn,
    content: 'hello',
    timestamp: 100,
  }
  const s1 = Chat_Store.setAllMessages([
    { toCategory: Chat_Constants.ToCategoryId.PublicChannel, bucketTarget: 3, message: mutableMsg },
    {
      toCategory: Chat_Constants.ToCategoryId.Private,
      bucketTarget: 20,
      message: { messageId: 2, fromUserId: 20, toCategory: Chat_Constants.ToCategoryId.Private, toTarget: 1, content: 'hi friend', timestamp: 200 },
    },
    {
      toCategory: Chat_Constants.ToCategoryId.Private,
      bucketTarget: 30,
      message: { messageId: 3, fromUserId: 30, toCategory: Chat_Constants.ToCategoryId.Private, toTarget: 1, content: 'hi stranger', timestamp: 210 },
    },
    {
      toCategory: Chat_Constants.ToCategoryId.WarAndTeam,
      bucketTarget: 1000,
      message: { messageId: 4, fromUserId: 40, toCategory: Chat_Constants.ToCategoryId.WarAndTeam, toTarget: 1000, content: 'war', timestamp: 220 },
    },
    {
      toCategory: Chat_Constants.ToCategoryId.McrRoom,
      bucketTarget: 55,
      message: { messageId: 5, fromUserId: 50, toCategory: Chat_Constants.ToCategoryId.McrRoom, toTarget: 55, content: 'room', timestamp: 230 },
    },
    {
      toCategory: Chat_Constants.ToCategoryId.MapReview,
      bucketTarget: 77,
      message: { messageId: 6, fromUserId: 60, toCategory: Chat_Constants.ToCategoryId.MapReview, toTarget: 77, content: 'review', timestamp: 240 },
    },
  ])
  mutableMsg.content = 'mutated'
  assert.equal(seen.length, 1)
  assert.equal(s1.revision, sEmptySynced.revision + 1)
  assert.equal(s1.hasAnyUnread, true)
  const stored1 = Chat_Store.selectMessageById(s1, 1)
  assert.equal(stored1.content, 'hello')
  assert.equal(Object.isFrozen(stored1), true)
  assert.equal(Object.isFrozen(s1.messagesByCategory.get(Chat_Constants.ToCategoryId.PublicChannel).get(3)), true)

  // selectHasUnreadForMainCategory covers all 6 categories without Users_Model.
  const following = new Set([20])
  assert.equal(Chat_Store.selectHasUnreadForMainCategory(s1, following, Chat_Constants.MainCategoryId.PublicChannel), true)
  assert.equal(Chat_Store.selectHasUnreadForMainCategory(s1, following, Chat_Constants.MainCategoryId.War), true)
  assert.equal(Chat_Store.selectHasUnreadForMainCategory(s1, following, Chat_Constants.MainCategoryId.Room), true)
  assert.equal(Chat_Store.selectHasUnreadForMainCategory(s1, following, Chat_Constants.MainCategoryId.Following), true)
  assert.equal(Chat_Store.selectHasUnreadForMainCategory(s1, following, Chat_Constants.MainCategoryId.Stranger), true)
  assert.equal(Chat_Store.selectHasUnreadForMainCategory(s1, following, Chat_Constants.MainCategoryId.MapReview), true)
  assert.throws(() => Chat_Store.selectHasUnreadForMainCategory(s1, following, 999))

  // Structural sharing on addMessage: untouched category maps keep identity.
  const s2 = Chat_Store.addMessage(Chat_Constants.ToCategoryId.PublicChannel, 3, {
    messageId: 7,
    fromUserId: 11,
    toCategory: Chat_Constants.ToCategoryId.PublicChannel,
    toTarget: 3,
    content: 'world',
    timestamp: 300,
  })
  assert.equal(s2.revision, s1.revision + 1)
  assert.notEqual(
    s2.messagesByCategory.get(Chat_Constants.ToCategoryId.PublicChannel),
    s1.messagesByCategory.get(Chat_Constants.ToCategoryId.PublicChannel),
  )
  assert.equal(
    s2.messagesByCategory.get(Chat_Constants.ToCategoryId.Private),
    s1.messagesByCategory.get(Chat_Constants.ToCategoryId.Private),
  )
  assert.equal(
    Chat_Store.selectLatestMessageTimestamp(s2, Chat_Constants.ToCategoryId.PublicChannel, 3),
    300,
  )

  // setReadProgress marks target read; duplicate same timestamp is a no-op.
  const s3 = Chat_Store.setReadProgress({ toCategory: Chat_Constants.ToCategoryId.PublicChannel, toTarget: 3, timestamp: 300 })
  assert.equal(Chat_Store.selectReadProgressTimestamp(s3, Chat_Constants.ToCategoryId.PublicChannel, 3), 300)
  assert.equal(Chat_Store.selectHasUnreadForTarget(s3, Chat_Constants.ToCategoryId.PublicChannel, 3), false)
  assert.equal(Chat_Store.selectHasUnreadForMainCategory(s3, following, Chat_Constants.MainCategoryId.PublicChannel), false)
  assert.equal(
    Chat_Store.setReadProgress({ toCategory: Chat_Constants.ToCategoryId.PublicChannel, toTarget: 3, timestamp: 300 }),
    s3,
  )

  // Mark following private read; Stranger stays unread.
  const s4 = Chat_Store.setReadProgress({ toCategory: Chat_Constants.ToCategoryId.Private, toTarget: 20, timestamp: 200 })
  assert.equal(Chat_Store.selectHasUnreadForMainCategory(s4, following, Chat_Constants.MainCategoryId.Following), false)
  assert.equal(Chat_Store.selectHasUnreadForMainCategory(s4, following, Chat_Constants.MainCategoryId.Stranger), true)

  // Deleting non-existent messageId is a no-op.
  assert.equal(Chat_Store.deleteMessage(9999), s4)

  // Deleting latest unread message recalculates unread state and preserves untouched categories.
  const s5 = Chat_Store.deleteMessage(3)
  assert.equal(s5.revision, s4.revision + 1)
  assert.equal(s5.messagesByCategory.get(Chat_Constants.ToCategoryId.PublicChannel), s4.messagesByCategory.get(Chat_Constants.ToCategoryId.PublicChannel))
  assert.equal(s5.messagesByCategory.get(Chat_Constants.ToCategoryId.Private).has(30), false)
  assert.equal(Chat_Store.selectHasUnreadForMainCategory(s5, following, Chat_Constants.MainCategoryId.Stranger), false)

  // resetAllReadProgress replaces all read progress; include all remaining targets to mark everything read.
  const s6 = Chat_Store.resetAllReadProgress([
    { toCategory: Chat_Constants.ToCategoryId.PublicChannel, toTarget: 3, timestamp: 300 },
    { toCategory: Chat_Constants.ToCategoryId.Private, toTarget: 20, timestamp: 200 },
    { toCategory: Chat_Constants.ToCategoryId.WarAndTeam, toTarget: 1000, timestamp: 220 },
    { toCategory: Chat_Constants.ToCategoryId.McrRoom, toTarget: 55, timestamp: 230 },
    { toCategory: Chat_Constants.ToCategoryId.MapReview, toTarget: 77, timestamp: 240 },
  ])
  assert.equal(s6.hasAnyUnread, false)

  // Adding a duplicate messageId is an idempotent no-op (length stays 1, revision unchanged, no notify).
  const sDup1 = Chat_Store.addMessage(Chat_Constants.ToCategoryId.WarAndSelf, 888, {
    messageId: 777,
    fromUserId: 10,
    toCategory: Chat_Constants.ToCategoryId.WarAndSelf,
    toTarget: 888,
    content: 'dup-1',
    timestamp: 400,
  })
  const seenBeforeDup = seen.length
  const sDup2 = Chat_Store.addMessage(Chat_Constants.ToCategoryId.WarAndSelf, 888, {
    messageId: 777,
    fromUserId: 10,
    toCategory: Chat_Constants.ToCategoryId.WarAndSelf,
    toTarget: 888,
    content: 'dup-2',
    timestamp: 401,
  })
  assert.equal(sDup2, sDup1)
  assert.equal(sDup2.revision, sDup1.revision)
  assert.equal(seen.length, seenBeforeDup)
  assert.equal(sDup2.messagesByCategory.get(Chat_Constants.ToCategoryId.WarAndSelf).get(888).length, 1)
  assert.equal(sDup2.lastSyncedMessageId, 777)
  const sDupCleared = Chat_Store.deleteMessage(777)
  assert.equal(sDupCleared.revision, sDup2.revision + 1)
  assert.equal(sDupCleared.messagesByCategory.has(Chat_Constants.ToCategoryId.WarAndSelf), false)
  assert.equal(sDupCleared.messagesByCategory.get(Chat_Constants.ToCategoryId.PublicChannel), sDup1.messagesByCategory.get(Chat_Constants.ToCategoryId.PublicChannel))

  unsub()
  Chat_Store.resetForTest()
})

test('Chat_Store sorts ascending, deduplicates keeping latest in setAllMessages, caps at 50 per bucket, prunes accurately, and tracks watermarks', async () => {
  const load = await loadInternalModules()
  const Chat_Constants = await load(path.join(srcDir, 'chat', 'Constants.ts'))
  const Chat_Store = await load(path.join(srcDir, 'chat', 'Store.ts'))

  assert.equal(Chat_Constants.Common.HistoryMessageCount, 50)
  Chat_Store.resetForTest()

  const makeEntry = (messageId, content = `m${messageId}`, timestamp = messageId * 10, toCategory = Chat_Constants.ToCategoryId.PublicChannel, bucketTarget = 3) => ({
    toCategory,
    bucketTarget,
    message: {
      messageId,
      fromUserId: 1,
      toCategory,
      toTarget: bucketTarget,
      content,
      timestamp,
    },
  })

  // setAllMessages deduplicates keeping latest, sorts ascending, and caps at 50 newest.
  const bulk = []
  for (let id = 60; id >= 1; --id) {
    bulk.push(makeEntry(id, `first-${id}`))
  }
  bulk.push(makeEntry(55, 'latest-55'))
  const sBulk = Chat_Store.setAllMessages(bulk, { syncedUserId: 42, watermarkMessageId: 58 })
  const bucket = sBulk.messagesByCategory.get(Chat_Constants.ToCategoryId.PublicChannel).get(3)
  assert.equal(bucket.length, 50)
  assert.equal(bucket[0].messageId, 11)
  assert.equal(bucket[49].messageId, 60)
  assert.equal(bucket.find(m => m.messageId === 55).content, 'latest-55')
  assert.equal(sBulk.hasSyncedMessages, true)
  assert.equal(sBulk.syncedUserId, 42)
  assert.equal(sBulk.lastSyncedMessageId, 60)

  // Out-of-order message older than all 50 retained entries is a no-op.
  assert.equal(Chat_Store.addMessage(Chat_Constants.ToCategoryId.PublicChannel, 3, makeEntry(5).message), sBulk)

  // Out-of-order message inside range inserts sorted ascending and evicts oldest (11).
  const sMid = Chat_Store.addMessage(Chat_Constants.ToCategoryId.PublicChannel, 3, {
    messageId: 12,
    fromUserId: 1,
    toCategory: Chat_Constants.ToCategoryId.PublicChannel,
    toTarget: 3,
    content: 'dup-check',
    timestamp: 120,
  })
  assert.equal(sMid, sBulk)

  // Delete 12 then re-insert out of order -> lands between 11 and 13, keeping cap at 50.
  const sDel12 = Chat_Store.deleteMessage(12)
  assert.equal(sDel12.messagesByCategory.get(Chat_Constants.ToCategoryId.PublicChannel).get(3).length, 49)
  const sReadd12 = Chat_Store.addMessage(Chat_Constants.ToCategoryId.PublicChannel, 3, makeEntry(12).message)
  const readdBucket = sReadd12.messagesByCategory.get(Chat_Constants.ToCategoryId.PublicChannel).get(3)
  assert.equal(readdBucket.length, 50)
  assert.equal(readdBucket[0].messageId, 11)
  assert.equal(readdBucket[1].messageId, 12)
  assert.equal(readdBucket[2].messageId, 13)

  // Adding 51st message at tail pushes out oldest (11) and advances lastSyncedMessageId.
  const s61 = Chat_Store.addMessage(Chat_Constants.ToCategoryId.PublicChannel, 3, makeEntry(61).message)
  const b61 = s61.messagesByCategory.get(Chat_Constants.ToCategoryId.PublicChannel).get(3)
  assert.equal(b61.length, 50)
  assert.equal(b61[0].messageId, 12)
  assert.equal(b61[49].messageId, 61)
  assert.equal(s61.lastSyncedMessageId, 61)

  // Clean 50-item bucket test: IDs 1..50, delete 2, add 51 -> must retain 1, 3..51 (50 items).
  const initial50 = []
  for (let id = 1; id <= 50; ++id) {
    initial50.push(makeEntry(id))
  }
  Chat_Store.setAllMessages(initial50, { syncedUserId: 7, watermarkMessageId: 50 })
  const activeFor50 = [1]
  for (let id = 3; id <= 51; ++id) {
    activeFor50.push(id)
  }
  const sPrunedBeforeMerge = Chat_Store.applyIncrementalSync({
    entries: [makeEntry(51)],
    activeMessageIds: activeFor50,
    sinceMessageId: 50,
    syncedUserId: 7,
  })
  const b50 = sPrunedBeforeMerge.messagesByCategory.get(Chat_Constants.ToCategoryId.PublicChannel).get(3)
  assert.equal(b50.length, 50)
  assert.equal(b50[0].messageId, 1)
  assert.equal(b50[1].messageId, 3)
  assert.equal(b50[49].messageId, 51)
  assert.equal(sPrunedBeforeMerge.lastSyncedMessageId, 51)

  // Semantic no-op incremental sync returns exact same snapshot reference.
  assert.equal(Chat_Store.applyIncrementalSync({
    entries: [],
    activeMessageIds: activeFor50,
    sinceMessageId: 51,
    syncedUserId: 7,
  }), sPrunedBeforeMerge)

  // In-flight push > serverWatermark is preserved when pruning missing ids <= serverWatermark.
  const sBase = Chat_Store.setAllMessages([
    makeEntry(10, 'keep', 100),
    makeEntry(11, 'deleted-offline', 110),
  ], { syncedUserId: 7, watermarkMessageId: 11 })
  Chat_Store.setReadProgress({ toCategory: Chat_Constants.ToCategoryId.PublicChannel, toTarget: 3, timestamp: 100 })
  assert.equal(Chat_Store.getSnapshot().hasAnyUnread, true)
  const sInFlight = Chat_Store.addMessage(Chat_Constants.ToCategoryId.PublicChannel, 3, makeEntry(20, 'inflight', 200).message)
  const sAfterPrune = Chat_Store.applyIncrementalSync({
    entries: [],
    activeMessageIds: [10],
    sinceMessageId: 11,
    syncedUserId: 7,
  })
  const prunedIds = sAfterPrune.messagesByCategory.get(Chat_Constants.ToCategoryId.PublicChannel).get(3).map(m => m.messageId)
  assert.deepEqual(Array.from(prunedIds), [10, 20])
  assert.equal(sAfterPrune.lastSyncedMessageId, 20)
  assert.ok(sAfterPrune.revision > sInFlight.revision)
  assert.ok(sBase.revision < sInFlight.revision)

  // Pruning the sole unread message recalculates hasAnyUnread -> false.
  Chat_Store.setAllMessages([
    makeEntry(10, 'read', 100),
    makeEntry(12, 'unread-deleted', 120),
  ], { syncedUserId: 7, watermarkMessageId: 12 })
  Chat_Store.setReadProgress({ toCategory: Chat_Constants.ToCategoryId.PublicChannel, toTarget: 3, timestamp: 100 })
  assert.equal(Chat_Store.getSnapshot().hasAnyUnread, true)
  const sUnreadCleared = Chat_Store.applyIncrementalSync({
    entries: [],
    activeMessageIds: [10],
    sinceMessageId: 12,
    syncedUserId: 7,
  })
  assert.equal(sUnreadCleared.hasAnyUnread, false)

  // selectMissingMessageIds returns sorted deduplicated missing IDs.
  assert.deepEqual(Array.from(Chat_Store.selectMissingMessageIds(sUnreadCleared, [10, 5, 8, 5, 2])), [2, 5, 8])

  // clear() resets sync watermark & syncedUserId.
  const sCleared = Chat_Store.clear()
  assert.equal(sCleared.hasSyncedMessages, false)
  assert.equal(sCleared.syncedUserId, null)
  assert.equal(sCleared.lastSyncedMessageId, 0)
  assert.equal(sCleared.messagesByCategory.size, 0)

  Chat_Store.resetForTest()
})

test('Chat_Provider delegates to Chat_Store, keeps toast side effects out of store, routes Private buckets, and obeys user lifecycle', async () => {
  const load = await loadInternalModules()
  const { ChatMessage } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Chat', 'ChatMessage.ts'))
  const { ChatReadProgress } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Chat', 'ChatReadProgress.ts'))

  const toasts = []
  let chatPanelOpen = false
  let selfUserId = 100
  let followingUserIds = [200]
  let blockingUserIds = []
  const internal = {
    Logger: { warn: () => {} },
    Users_Model: {
      getSelfUserId: () => selfUserId,
      getFollowingUserIdArray: () => followingUserIds,
      getSelfInfo: () => ({
        getUserRelationInfo: () => ({
          getBlockingUserIdArray: () => blockingUserIds,
        }),
      }),
      getUserNickname: async (id) => `User${id}`,
    },
    UiBridges_AppUiBridge: {
      showToast: (text) => { toasts.push(text) },
      isChatPanelOpen: () => chatPanelOpen,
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
      exports: exportsObj,
      require(specifier) {
        if (specifier === '../internal.ts') return internal
        if (specifier === '../proto/schema/CommonProto/Chat/ChatMessage.ts') return { ChatMessage }
        throw new Error(`Unexpected require in isolated Chat_Provider test: ${specifier}`)
      },
    }
    vm.runInNewContext(compiled, ctx)
    return exportsObj
  }

  internal.Helpers_Misc = runTsModule('helpers/Misc.ts')
  internal.AuxiliaryTypes_ExternalStore = runTsModule('auxiliaryTypes/ExternalStore.ts')
  internal.AppSessions_DomainReadModelRegistry = runTsModule('appSessions/DomainReadModelRegistry.ts')
  internal.Chat_Constants = runTsModule('chat/Constants.ts')
  internal.Chat_Store = runTsModule('chat/Store.ts')
  const Chat_Provider = runTsModule('chat/Provider.ts')

  const registry = internal.AppSessions_DomainReadModelRegistry
  const Chat_Constants = internal.Chat_Constants
  const Chat_Store = internal.Chat_Store

  // Verify registration entry exists with scope "user".
  const entry = registry.getRegisteredEntries().find(e => e.id === 'Chat_Store')
  assert.deepEqual(entry ? { id: entry.id, scope: entry.scope } : null, { id: 'Chat_Store', scope: 'user' })

  const observed = []
  const unsub = Chat_Store.subscribe(snap => observed.push(snap))

  // Private message sent by self routes under toTarget (200) and emits no toast.
  Chat_Provider.updateOnAddMessage(ChatMessage.fromJson({
    messageId: 1,
    fromUserId: 100,
    toCategory: Chat_Constants.ToCategoryId.Private,
    toTarget: 200,
    content: 'self msg',
    timestamp: 10,
  }), true)
  // Private message received from another user routes under fromUserId (200) and emits toast.
  Chat_Provider.updateOnAddMessage(ChatMessage.fromJson({
    messageId: 2,
    fromUserId: 200,
    toCategory: Chat_Constants.ToCategoryId.Private,
    toTarget: 100,
    content: 'incoming',
    timestamp: 20,
  }), true)
  // PublicChannel emits no toast even with showFloatText=true.
  Chat_Provider.updateOnAddMessage(ChatMessage.fromJson({
    messageId: 3,
    fromUserId: 300,
    toCategory: Chat_Constants.ToCategoryId.PublicChannel,
    toTarget: Chat_Constants.PublicChannelId.PublicCn,
    content: 'public',
    timestamp: 30,
  }), true)
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.deepEqual(toasts, ['💬User200: incoming'])

  const privateBucket = Chat_Provider.getMessagesForCategory(Chat_Constants.ToCategoryId.Private).get(200)
  assert.equal(privateBucket.length, 2)
  assert.equal(Chat_Provider.getMessage(2).getContent(), 'incoming')
  assert.equal(Chat_Provider.checkHasUnreadMessageForMainCategory(Chat_Constants.MainCategoryId.Following), true)
  assert.equal(Chat_Provider.checkHasUnreadMessageForMainCategory(Chat_Constants.MainCategoryId.Stranger), false)

  Chat_Provider.setReadProgress(ChatReadProgress.fromJson({
    toCategory: Chat_Constants.ToCategoryId.Private,
    toTarget: 200,
    timestamp: 20,
  }))
  assert.equal(Chat_Provider.checkHasUnreadMessageForTarget(Chat_Constants.ToCategoryId.Private, 200), false)

  // Toast suppressed when chat panel is open.
  chatPanelOpen = true
  Chat_Provider.updateOnAddMessage(ChatMessage.fromJson({
    messageId: 4,
    fromUserId: 200,
    toCategory: Chat_Constants.ToCategoryId.Private,
    toTarget: 100,
    content: 'quiet',
    timestamp: 40,
  }), true)
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(toasts.length, 1)

  // Disconnect preserves user chat state.
  registry.handleNetworkDisconnected()
  assert.equal(Chat_Provider.getMessage(4)?.getContent(), 'quiet')

  // Provider.setAllMessages records syncedUserId & watermarkMessageId without emitting toasts.
  Chat_Provider.setAllMessages([
    ChatMessage.fromJson({
      messageId: 10,
      fromUserId: 200,
      toCategory: Chat_Constants.ToCategoryId.Private,
      toTarget: 100,
      content: 'baseline-10',
      timestamp: 100,
    }),
    ChatMessage.fromJson({
      messageId: 11,
      fromUserId: 200,
      toCategory: Chat_Constants.ToCategoryId.Private,
      toTarget: 100,
      content: 'baseline-11',
      timestamp: 110,
    }),
  ], { watermarkMessageId: 15 })
  assert.equal(Chat_Store.getSnapshot().hasSyncedMessages, true)
  assert.equal(Chat_Store.getSnapshot().syncedUserId, 100)
  assert.equal(Chat_Store.getSnapshot().lastSyncedMessageId, 15)

  // Provider.applyIncrementalMessages merges/prunes silently (zero toasts) and returns missing IDs.
  const missing = Chat_Provider.applyIncrementalMessages([
    ChatMessage.fromJson({
      messageId: 16,
      fromUserId: 200,
      toCategory: Chat_Constants.ToCategoryId.Private,
      toTarget: 100,
      content: 'inc-16',
      timestamp: 160,
    }),
  ], [8, 10, 16], 15)
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(toasts.length, 1)
  assert.deepEqual(Array.from(missing), [8])
  assert.equal(Chat_Provider.getMessage(11), null)
  assert.equal(Chat_Provider.getMessage(16)?.getContent(), 'inc-16')

  // Logout clears user chat state AND notifies active subscribers without dropping them.
  const countBeforeLogout = observed.length
  registry.handleUserLogout()
  assert.equal(observed.length, countBeforeLogout + 1)
  assert.equal(Chat_Store.getSnapshot().revision, 0)
  assert.equal(Chat_Store.getSnapshot().hasSyncedMessages, false)
  assert.equal(Chat_Store.getSnapshot().syncedUserId, null)
  assert.equal(Chat_Store.getSnapshot().lastSyncedMessageId, 0)
  assert.equal(Chat_Store.getSnapshot().messagesByCategory.size, 0)
  assert.equal(Chat_Provider.getMessage(16), null)
  assert.equal(Chat_Provider.checkHasUnreadMessage(), false)

  // Active subscriber still receives future updates after logout.
  Chat_Provider.updateOnAddMessage(ChatMessage.fromJson({
    messageId: 5,
    fromUserId: 300,
    toCategory: Chat_Constants.ToCategoryId.PublicChannel,
    toTarget: Chat_Constants.PublicChannelId.PublicEn,
    content: 'after logout',
    timestamp: 50,
  }), false)
  assert.equal(observed.length, countBeforeLogout + 2)

  // resetRefreshCooldown resets next-refresh timestamp to 0.
  Chat_Provider.setTimestampForNextReqAllMessages(123456)
  assert.equal(Chat_Provider.getTimestampForNextReqAllMessages(), 123456)
  Chat_Provider.resetRefreshCooldown()
  assert.equal(Chat_Provider.getTimestampForNextReqAllMessages(), 0)

  // Blocking filter propagates through Chat_Provider unread helpers.
  Chat_Store.clear()
  Chat_Provider.setAllMessages([
    ChatMessage.fromJson({
      messageId: 201,
      fromUserId: 900,
      toCategory: Chat_Constants.ToCategoryId.Private,
      toTarget: 100,
      content: 'blocked pm',
      timestamp: 500,
    }),
    ChatMessage.fromJson({
      messageId: 202,
      fromUserId: 900,
      toCategory: Chat_Constants.ToCategoryId.WarAndSelf,
      toTarget: 77,
      content: 'war self msg',
      timestamp: 600,
    }),
  ])
  blockingUserIds = []
  assert.equal(Chat_Provider.checkHasUnreadMessage(), true)
  assert.equal(Chat_Provider.checkHasUnreadMessageForTarget(Chat_Constants.ToCategoryId.Private, 900), true)
  assert.equal(Chat_Provider.checkHasUnreadMessageForMainCategory(Chat_Constants.MainCategoryId.War), true)
  blockingUserIds = [900]
  assert.equal(Chat_Provider.checkHasUnreadMessage(), false)
  assert.equal(Chat_Provider.checkHasUnreadMessageForTarget(Chat_Constants.ToCategoryId.Private, 900), false)
  assert.equal(Chat_Provider.checkHasUnreadMessageForMainCategory(Chat_Constants.MainCategoryId.War), false)
  blockingUserIds = []

  // Null-safe fallback when getSelfInfo() or getUserRelationInfo() returns null.
  internal.Users_Model.getSelfInfo = () => null
  assert.equal(Chat_Provider.checkHasUnreadMessage(), true)
  assert.equal(Chat_Provider.checkHasUnreadMessageForTarget(Chat_Constants.ToCategoryId.Private, 900), true)
  assert.equal(Chat_Provider.checkHasUnreadMessageForMainCategory(Chat_Constants.MainCategoryId.War), true)
  internal.Users_Model.getSelfInfo = () => ({ getUserRelationInfo: () => null })
  assert.equal(Chat_Provider.checkHasUnreadMessage(), true)
  assert.equal(Chat_Provider.checkHasUnreadMessageForTarget(Chat_Constants.ToCategoryId.Private, 900), true)
  assert.equal(Chat_Provider.checkHasUnreadMessageForMainCategory(Chat_Constants.MainCategoryId.War), true)
  internal.Users_Model.getSelfInfo = () => ({
    getUserRelationInfo: () => ({
      getBlockingUserIdArray: () => blockingUserIds,
    }),
  })

  // resetAllForTest resets state and clears listeners.
  registry.resetAllForTest()
  assert.equal(Chat_Store.getSnapshot().messagesByCategory.size, 0)
  const countAfterReset = observed.length
  Chat_Provider.updateOnAddMessage(ChatMessage.fromJson({
    messageId: 6,
    fromUserId: 300,
    toCategory: Chat_Constants.ToCategoryId.PublicChannel,
    toTarget: Chat_Constants.PublicChannelId.PublicEn,
    content: 'after reset',
    timestamp: 60,
  }), false)
  assert.equal(observed.length, countAfterReset)

  unsub()
})

test('Real internal.ts registers Chat_Store as user scope in DomainReadModelRegistry', async () => {
  const load = await loadInternalModules()
  const registry = await load(path.join(srcDir, 'appSessions', 'DomainReadModelRegistry.ts'))
  const entry = registry.getRegisteredEntries().find(e => e.id === 'Chat_Store')
  assert.deepEqual(entry ? { id: entry.id, scope: entry.scope } : null, { id: 'Chat_Store', scope: 'user' })
})

test('Chat_Store blocking selectors and MainCategoryId.War WarAndSelf fix work with fast path', async () => {
  const load = await loadInternalModules()
  const Chat_Constants = await load(path.join(srcDir, 'chat', 'Constants.ts'))
  const Chat_Store = await load(path.join(srcDir, 'chat', 'Store.ts'))

  Chat_Store.resetForTest()
  const s = Chat_Store.setAllMessages([
    {
      toCategory: Chat_Constants.ToCategoryId.Private,
      bucketTarget: 50,
      message: { messageId: 1, fromUserId: 50, toCategory: Chat_Constants.ToCategoryId.Private, toTarget: 1, content: 'pm', timestamp: 100 },
    },
    {
      toCategory: Chat_Constants.ToCategoryId.PublicChannel,
      bucketTarget: 3,
      message: { messageId: 2, fromUserId: 60, toCategory: Chat_Constants.ToCategoryId.PublicChannel, toTarget: 3, content: 'visible', timestamp: 200 },
    },
    {
      toCategory: Chat_Constants.ToCategoryId.PublicChannel,
      bucketTarget: 3,
      message: { messageId: 3, fromUserId: 70, toCategory: Chat_Constants.ToCategoryId.PublicChannel, toTarget: 3, content: 'blocked', timestamp: 300 },
    },
    {
      toCategory: Chat_Constants.ToCategoryId.WarAndSelf,
      bucketTarget: 99,
      message: { messageId: 4, fromUserId: 80, toCategory: Chat_Constants.ToCategoryId.WarAndSelf, toTarget: 99, content: 'self-war', timestamp: 400 },
    },
  ])
  const sRead = Chat_Store.setReadProgress({ toCategory: Chat_Constants.ToCategoryId.PublicChannel, toTarget: 3, timestamp: 200 })

  const following = new Set()
  const blocked = new Set([50, 70])

  // Empty/null blocking set uses O(1) precomputed fast path.
  assert.equal(Chat_Store.selectHasAnyUnread(sRead, null), true)
  assert.equal(Chat_Store.selectHasAnyUnread(sRead, new Set()), true)
  assert.equal(Chat_Store.selectHasUnreadForTarget(sRead, Chat_Constants.ToCategoryId.Private, 50, null), true)
  assert.equal(Chat_Store.selectHasUnreadForTarget(sRead, Chat_Constants.ToCategoryId.PublicChannel, 3, new Set()), true)

  // Private message from blocked user is ignored.
  assert.equal(Chat_Store.selectHasUnreadForTarget(sRead, Chat_Constants.ToCategoryId.Private, 50, blocked), false)
  assert.equal(Chat_Store.selectHasUnreadForMainCategory(sRead, following, Chat_Constants.MainCategoryId.Stranger, blocked), false)

  // Group chat where latest message is from blocked user falls back to latest visible timestamp (200 <= read 200 -> false).
  assert.equal(Chat_Store.selectHasUnreadForTarget(sRead, Chat_Constants.ToCategoryId.PublicChannel, 3, blocked), false)
  assert.equal(Chat_Store.selectHasUnreadForMainCategory(sRead, following, Chat_Constants.MainCategoryId.PublicChannel, blocked), false)

  // MainCategoryId.War detects WarAndSelf unread.
  assert.equal(Chat_Store.selectHasUnreadForMainCategory(sRead, following, Chat_Constants.MainCategoryId.War, blocked), true)
  assert.equal(Chat_Store.selectHasAnyUnread(sRead, blocked), true)

  // Blocking WarAndSelf sender clears War and global unread.
  const allBlocked = new Set([50, 70, 80])
  assert.equal(Chat_Store.selectHasUnreadForMainCategory(sRead, following, Chat_Constants.MainCategoryId.War, allBlocked), false)
  assert.equal(Chat_Store.selectHasAnyUnread(sRead, allBlocked), false)

  // If latest visible message is newer than read progress, still unread even if tail message is blocked.
  const sUnreadBefore = Chat_Store.setReadProgress({ toCategory: Chat_Constants.ToCategoryId.PublicChannel, toTarget: 3, timestamp: 150 })
  assert.equal(Chat_Store.selectHasUnreadForTarget(sUnreadBefore, Chat_Constants.ToCategoryId.PublicChannel, 3, blocked), true)
  assert.equal(Chat_Store.selectHasAnyUnread(sUnreadBefore, allBlocked), true)

  // Sanity check original snapshot remains immutable.
  assert.equal(s.hasAnyUnread, true)
  Chat_Store.resetForTest()
})

test('Chat_Store has zero reverse dependencies (AST guard), full MainCategoryId blocking matrix, and verified O(1) fast path', async () => {
  // 1. Static AST guard: src/chat/Store.ts never references AuthUserStore, Users_Model, or Chat_Provider.
  const storePath = path.join(srcDir, 'chat', 'Store.ts')
  const storeSource = ts.createSourceFile(storePath, readFileSync(storePath, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const forbidden = new Set(['AppSessions_AuthUserStore', 'Users_Model', 'Chat_Provider'])
  const violations = []
  function scan(node) {
    if (ts.isIdentifier(node) && forbidden.has(node.text)) {
      const { line } = storeSource.getLineAndCharacterOfPosition(node.getStart(storeSource))
      violations.push(`Store.ts:${line + 1} -> ${node.text}`)
    }
    ts.forEachChild(node, scan)
  }
  scan(storeSource)
  assert.deepEqual(violations, [], `Chat_Store must keep zero reverse dependencies:\n${violations.join('\n')}`)

  // 2. Full MainCategoryId blocking matrix & all-blocked group bucket
  const load = await loadInternalModules()
  const Chat_Constants = await load(path.join(srcDir, 'chat', 'Constants.ts'))
  const Chat_Store = await load(path.join(srcDir, 'chat', 'Store.ts'))

  Chat_Store.resetForTest()
  const ToCat = Chat_Constants.ToCategoryId
  const MainCat = Chat_Constants.MainCategoryId

  const categories = [
    [ToCat.Private, 50, 50, MainCat.Following, new Set([50])],
    [ToCat.WarAndTeam, 101, 101, MainCat.War, new Set()],
    [ToCat.WarAndSelf, 102, 102, MainCat.War, new Set()],
    [ToCat.CcrRoom, 201, 201, MainCat.Room, new Set()],
    [ToCat.McrRoom, 202, 202, MainCat.Room, new Set()],
    [ToCat.MfrRoom, 203, 203, MainCat.Room, new Set()],
    [ToCat.MapReview, 301, 301, MainCat.MapReview, new Set()],
  ]
  for (const [toCategory, bucketTarget, fromUserId, mainCategory, following] of categories) {
    Chat_Store.resetForTest()
    const snap = Chat_Store.setAllMessages([
      {
        toCategory,
        bucketTarget,
        message: { messageId: 1, fromUserId, toCategory, toTarget: bucketTarget, content: 'msg', timestamp: 100 },
      },
    ])
    assert.equal(Chat_Store.selectHasUnreadForMainCategory(snap, following, mainCategory, null), true, `${toCategory}: unblocked`)
    assert.equal(Chat_Store.selectHasUnreadForMainCategory(snap, following, mainCategory, new Set([fromUserId])), false, `${toCategory}: blocked`)
    assert.equal(Chat_Store.selectHasAnyUnread(snap, new Set([fromUserId])), false, `${toCategory}: global blocked`)
  }

  // Group bucket where ALL messages are from blocked users returns false even with readProgress === 0.
  Chat_Store.resetForTest()
  const allBlockedGroup = Chat_Store.setAllMessages([
    { toCategory: ToCat.PublicChannel, bucketTarget: 3, message: { messageId: 10, fromUserId: 70, toCategory: ToCat.PublicChannel, toTarget: 3, content: 'b1', timestamp: 100 } },
    { toCategory: ToCat.PublicChannel, bucketTarget: 3, message: { messageId: 11, fromUserId: 71, toCategory: ToCat.PublicChannel, toTarget: 3, content: 'b2', timestamp: 200 } },
  ])
  assert.equal(Chat_Store.selectHasUnreadForTarget(allBlockedGroup, ToCat.PublicChannel, 3, new Set([70, 71])), false)
  assert.equal(Chat_Store.selectHasAnyUnread(allBlockedGroup, new Set([70, 71])), false)

  // hasAnyUnread === false early return with non-empty blocking set
  const allRead = Chat_Store.setReadProgress({ toCategory: ToCat.PublicChannel, toTarget: 3, timestamp: 200 })
  assert.equal(allRead.hasAnyUnread, false)
  assert.equal(Chat_Store.selectHasAnyUnread(allRead, new Set([50])), false)

  // 3. O(1) fast-path proof: null / empty blocking set never reads messagesByCategory
  const unreadByCategory = new Map([[ToCat.Private, new Map([[50, true]])]])
  const syntheticSnapshot = {
    hasAnyUnread: true,
    unreadByCategory,
    get messagesByCategory() {
      throw new Error('O(1) fast path must not read messagesByCategory')
    },
  }
  assert.equal(Chat_Store.selectHasAnyUnread(syntheticSnapshot, null), true)
  assert.equal(Chat_Store.selectHasAnyUnread(syntheticSnapshot, new Set()), true)
  assert.equal(Chat_Store.selectHasUnreadForTarget(syntheticSnapshot, ToCat.Private, 50, null), true)
  assert.equal(Chat_Store.selectHasUnreadForTarget(syntheticSnapshot, ToCat.Private, 50, new Set()), true)
  Chat_Store.resetForTest()
})
