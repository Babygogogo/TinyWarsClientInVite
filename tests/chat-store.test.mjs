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
  assert.equal(s0.revision, 0)

  const seen = []
  const unsub = Chat_Store.subscribe(snap => seen.push(snap))

  // Empty setAllMessages & empty resetAllReadProgress on empty state are no-ops.
  assert.equal(Chat_Store.setAllMessages([]), s0)
  assert.equal(Chat_Store.resetAllReadProgress([]), s0)
  assert.equal(seen.length, 0)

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
  assert.equal(s1.revision, 1)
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
  assert.equal(s2.revision, 2)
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

  // Deleting a duplicate messageId removes all matching entries and drops empty target/category buckets.
  const sDup1 = Chat_Store.addMessage(Chat_Constants.ToCategoryId.WarAndSelf, 888, {
    messageId: 777,
    fromUserId: 10,
    toCategory: Chat_Constants.ToCategoryId.WarAndSelf,
    toTarget: 888,
    content: 'dup-1',
    timestamp: 400,
  })
  const sDup2 = Chat_Store.addMessage(Chat_Constants.ToCategoryId.WarAndSelf, 888, {
    messageId: 777,
    fromUserId: 10,
    toCategory: Chat_Constants.ToCategoryId.WarAndSelf,
    toTarget: 888,
    content: 'dup-2',
    timestamp: 401,
  })
  assert.equal(sDup2.messagesByCategory.get(Chat_Constants.ToCategoryId.WarAndSelf).get(888).length, 2)
  const sDupCleared = Chat_Store.deleteMessage(777)
  assert.equal(sDupCleared.revision, sDup2.revision + 1)
  assert.equal(sDupCleared.messagesByCategory.has(Chat_Constants.ToCategoryId.WarAndSelf), false)
  assert.equal(sDupCleared.messagesByCategory.get(Chat_Constants.ToCategoryId.PublicChannel), sDup1.messagesByCategory.get(Chat_Constants.ToCategoryId.PublicChannel))

  unsub()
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
  const internal = {
    Logger: { warn: () => {} },
    Users_Model: {
      getSelfUserId: () => selfUserId,
      getFollowingUserIdArray: () => followingUserIds,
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

  // Logout clears user chat state AND notifies active subscribers without dropping them.
  const countBeforeLogout = observed.length
  registry.handleUserLogout()
  assert.equal(observed.length, countBeforeLogout + 1)
  assert.equal(Chat_Store.getSnapshot().revision, 0)
  assert.equal(Chat_Store.getSnapshot().messagesByCategory.size, 0)
  assert.equal(Chat_Provider.getMessage(4), null)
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
