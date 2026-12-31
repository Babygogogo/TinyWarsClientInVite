import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

function makeSummary(overrides = {}) {
  return {
    myTurnWarArray: [],
    mcrActionableRoomIdArray: [],
    ccrActionableRoomIdArray: [],
    mfrActionableRoomIdArray: [],
    mrrActionableRoomIdArray: [],
    mmrActionableRoomIdArray: [],
    atrActionableRoomIdArray: [],
    watchRequestedWarIdArray: [],
    registrationTourneyIdArray: [],
    reviewingMapCount: 0,
    ...overrides,
  }
}

function createStorageMock() {
  const map = new Map()
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)) },
    removeItem: key => { map.delete(key) },
  }
}

test('Lobby_BadgeStore maintains frozen snapshots, matches legacy LobbyModel truth table, and supports selectIsRedForAllMyWars', async () => {
  const load = await loadInternalModules({
    window: {
      URL,
      Number,
      GAME_VERSION: 'Test',
      CLIENT_VERSION: 'TEST',
      localStorage: createStorageMock(),
    },
  })
  const internal = await load(path.join(srcDir, 'internal.ts'))
  const BadgeStore = internal.Lobby_BadgeStore
  const WarTypeId = {
    McwStd: 1,
    McwFog: 2,
    MrwStd: 3,
    MrwFog: 4,
    MfwStd: 9,
    MfwFog: 10,
    CcwStd: 15,
    CcwFog: 16,
    MmwStd: 17,
    MmwFog: 18,
    AtwStd: 19,
    AtwFog: 20,
  }

  BadgeStore.resetForTest()
  internal.Chat_Store.resetForTest()
  internal.Mail_Model_MailStore.resetForTest()
  internal.AppSessions_AuthUserStore.reset()

  const s0 = BadgeStore.getSnapshot()
  assert.equal(Object.isFrozen(s0), true)
  assert.equal(Object.isFrozen(s0.server), true)
  assert.equal(Object.isFrozen(s0.server.myTurnWarArray), true)
  assert.equal(Object.isFrozen(s0.unnotifiedRegistrationTourneyIds), true)
  assert.equal(s0.isHydrated, false)
  assert.equal(s0.hasStartButtonRed, false)
  assert.equal(s0.revision, 0)
  assert.equal(BadgeStore.getLastSyncedAtMs(), null)

  // Each individual MPW war type toggles its corresponding flag and parent mode flag.
  const warTypeCases = [
    [WarTypeId.McwStd, 'hasMyTurnMcwWar', 'hasMultiCustomModeRed', true],
    [WarTypeId.McwFog, 'hasMyTurnMcwWar', 'hasMultiCustomModeRed', true],
    [WarTypeId.MrwStd, 'hasMyTurnMrwWar', 'hasRankedModeRed', false],
    [WarTypeId.MrwFog, 'hasMyTurnMrwWar', 'hasRankedModeRed', false],
    [WarTypeId.MfwStd, 'hasMyTurnMfwWar', 'hasMultiFreeModeRed', true],
    [WarTypeId.MfwFog, 'hasMyTurnMfwWar', 'hasMultiFreeModeRed', true],
    [WarTypeId.CcwStd, 'hasMyTurnCcwWar', 'hasMultiCoopModeRed', true],
    [WarTypeId.CcwFog, 'hasMyTurnCcwWar', 'hasMultiCoopModeRed', true],
    [WarTypeId.MmwStd, 'hasMyTurnMmwWar', 'hasMultiMatchModeRed', true],
    [WarTypeId.MmwFog, 'hasMyTurnMmwWar', 'hasMultiMatchModeRed', true],
    [WarTypeId.AtwStd, 'hasMyTurnAtwWar', 'hasAutoTourneyModeRed', true],
    [WarTypeId.AtwFog, 'hasMyTurnAtwWar', 'hasAutoTourneyModeRed', true],
  ]

  for (const [warType, warFlag, modeFlag, countsWithoutRanked] of warTypeCases) {
    const snap = BadgeStore.applyServerSummary(makeSummary({
      myTurnWarArray: [{ warId: 100 + warType, warType }],
    }), 1000 + warType)
    assert.equal(snap.isHydrated, true)
    assert.equal(snap[warFlag], true, `Expected ${warFlag} true for warType=${warType}`)
    assert.equal(snap.hasAnyMyTurnWar, true)
    assert.equal(snap[modeFlag], true, `Expected ${modeFlag} true for warType=${warType}`)
    assert.equal(snap.hasMultiPlayerRedWithoutRanked, countsWithoutRanked)
    assert.equal(snap.hasMultiPlayerRedWithRanked, true)
    assert.equal(snap.hasStartButtonRed, true)
    assert.equal(BadgeStore.selectIsRedForAllMyWars(snap), true)
    assert.equal(BadgeStore.selectIsRedForAllMyWars(snap, [100 + warType]), false)
    assert.equal(BadgeStore.selectIsRedForAllMyWars(snap, [999]), true)
  }

  // Each actionable room category toggles its flag & mode flag.
  const roomCases = [
    ['mcrActionableRoomIdArray', 'hasMcrActionableRoom', 'hasMultiCustomModeRed', true],
    ['ccrActionableRoomIdArray', 'hasCcrActionableRoom', 'hasMultiCoopModeRed', true],
    ['mfrActionableRoomIdArray', 'hasMfrActionableRoom', 'hasMultiFreeModeRed', true],
    ['mrrActionableRoomIdArray', 'hasMrrActionableRoom', 'hasRankedModeRed', false],
    ['mmrActionableRoomIdArray', 'hasMmrActionableRoom', 'hasMultiMatchModeRed', true],
    ['atrActionableRoomIdArray', 'hasAtrActionableRoom', 'hasAutoTourneyModeRed', true],
  ]
  for (const [serverKey, roomFlag, modeFlag, countsWithoutRanked] of roomCases) {
    const snap = BadgeStore.applyServerSummary(makeSummary({
      [serverKey]: [9, 3, 9],
    }), 2000)
    assert.deepEqual([...snap.server[serverKey]], [3, 9])
    assert.equal(snap[roomFlag], true)
    assert.equal(snap.hasAnyActionableRoom, true)
    assert.equal(snap[modeFlag], true)
    assert.equal(snap.hasMultiPlayerRedWithoutRanked, countsWithoutRanked)
    assert.equal(snap.hasMultiPlayerRedWithRanked, true)
    assert.equal(snap.hasStartButtonRed, true)
  }

  // Watch request enables MultiCustomModeRed and StartButtonRed.
  {
    const snap = BadgeStore.applyServerSummary(makeSummary({
      watchRequestedWarIdArray: [55, 22, 55],
    }), 3000)
    assert.deepEqual([...snap.server.watchRequestedWarIdArray], [22, 55])
    assert.equal(snap.hasWatchRequest, true)
    assert.equal(snap.hasMultiCustomModeRed, true)
    assert.equal(snap.hasMultiPlayerRedWithoutRanked, true)
    assert.equal(snap.hasStartButtonRed, true)
  }

  // Map review count enables GameSettingsRed and StartButtonRed.
  {
    const snap = BadgeStore.applyServerSummary(makeSummary({
      reviewingMapCount: 2,
    }), 4000)
    assert.equal(snap.hasReviewingMaps, true)
    assert.equal(snap.hasGameSettingsRed, true)
    assert.equal(snap.hasMultiPlayerRedWithRanked, false)
    assert.equal(snap.hasStartButtonRed, true)
  }

  BadgeStore.resetForTest()
})

test('Lobby_BadgeStore composes local Mail/Chat/Guest/AutoTourneyNotified state and ignores semantic no-op refreshes', async () => {
  const load = await loadInternalModules({
    window: {
      URL,
      Number,
      GAME_VERSION: 'Test',
      CLIENT_VERSION: 'TEST',
      localStorage: createStorageMock(),
    },
  })
  const internal = await load(path.join(srcDir, 'internal.ts'))
  const BadgeStore = internal.Lobby_BadgeStore
  const BadgeController = internal.Lobby_BadgeController
  const Dispatcher = internal.Notifications_Dispatcher
  const MailStore = internal.Mail_Model_MailStore
  const ChatStore = internal.Chat_Store
  const AuthUserStore = internal.AppSessions_AuthUserStore
  const AutoTourneyProvider = internal.AutoTourneys_Mains_Provider
  const { MailContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Mail', 'MailContainer.ts'))

  BadgeController.resetForTest()
  MailStore.resetForTest()
  ChatStore.resetForTest()
  AuthUserStore.reset()
  BadgeController.init()

  const storeEvents = []
  let dispatchEvents = 0
  const unsubStore = BadgeStore.subscribe(snap => storeEvents.push(snap))
  const unsubNotify = Dispatcher.addEventListeners([
    { type: 'LobbyBadgeUpdated', callback: () => { ++dispatchEvents } },
  ], null)

  try {
    // Hydrate with two registration tourneys (unsorted + dup).
    const s1 = BadgeStore.applyServerSummary(makeSummary({
      registrationTourneyIdArray: [12, 8, 12],
    }), 1000)
    assert.equal(s1.revision, 1)
    assert.equal(storeEvents.length, 1)
    assert.equal(dispatchEvents, 1)
    assert.deepEqual([...s1.unnotifiedRegistrationTourneyIds], [8, 12])
    assert.equal(s1.hasAutoTourneyRegistrationRed, true)
    assert.equal(s1.hasAutoTourneyModeRed, true)
    assert.equal(s1.hasStartButtonRed, true)

    // Identical server summary (different order/dups) updates lastSyncedAtMs WITHOUT bumping revision or dispatching.
    const s1Repeat = BadgeStore.applyServerSummary(makeSummary({
      registrationTourneyIdArray: [8, 12],
    }), 9999)
    assert.equal(s1Repeat, s1)
    assert.equal(s1Repeat.revision, 1)
    assert.equal(BadgeStore.getLastSyncedAtMs(), 9999)
    assert.equal(storeEvents.length, 1)
    assert.equal(dispatchEvents, 1)

    // Mark tourney 8 notified -> still red because 12 is unnotified.
    AutoTourneyProvider.setIsNotifiedForRegistration(8, true)
    const s2 = BadgeStore.getSnapshot()
    assert.equal(s2.revision, 2)
    assert.deepEqual([...s2.unnotifiedRegistrationTourneyIds], [12])
    assert.equal(s2.hasAutoTourneyRegistrationRed, true)

    // Mark tourney 12 notified -> registration red clears synchronously.
    AutoTourneyProvider.setIsNotifiedForRegistration(12, true)
    const s3 = BadgeStore.getSnapshot()
    assert.equal(s3.revision, 3)
    assert.deepEqual([...s3.unnotifiedRegistrationTourneyIds], [])
    assert.equal(s3.hasAutoTourneyRegistrationRed, false)
    assert.equal(s3.hasAutoTourneyModeRed, false)
    assert.equal(s3.hasStartButtonRed, false)

    // Unread mail toggles GameSettingsRed & StartButtonRed synchronously.
    MailStore.resetAllMails([{
      mailId: 1,
      createTimestamp: 100,
      isNew: true,
      mailContainer: MailContainer.fromJson({}),
    }])
    assert.equal(BadgeStore.getSnapshot().unreadMailCount, 1)
    assert.equal(BadgeStore.getSnapshot().hasUnreadMail, true)
    assert.equal(BadgeStore.getSnapshot().hasGameSettingsRed, true)
    assert.equal(BadgeStore.getSnapshot().hasStartButtonRed, true)

    MailStore.setMailIsNew(1, false)
    assert.equal(BadgeStore.getSnapshot().unreadMailCount, 0)
    assert.equal(BadgeStore.getSnapshot().hasUnreadMail, false)
    assert.equal(BadgeStore.getSnapshot().hasGameSettingsRed, false)
    assert.equal(BadgeStore.getSnapshot().hasStartButtonRed, false)

    // Unread chat toggles StartButtonRed synchronously without changing GameSettingsRed or MultiPlayerRed.
    ChatStore.setAllMessages([{
      toCategory: internal.Chat_Constants.ToCategoryId.PublicChannel,
      bucketTarget: 0,
      message: {
        messageId: 1,
        fromUserId: 2,
        toCategory: internal.Chat_Constants.ToCategoryId.PublicChannel,
        toTarget: 0,
        content: 'hi',
        timestamp: 500,
      },
    }])
    assert.equal(BadgeStore.getSnapshot().hasUnreadChat, true)
    assert.equal(BadgeStore.getSnapshot().hasGameSettingsRed, false)
    assert.equal(BadgeStore.getSnapshot().hasMultiPlayerRedWithRanked, false)
    assert.equal(BadgeStore.getSnapshot().hasStartButtonRed, true)

    ChatStore.setReadProgress({
      toCategory: internal.Chat_Constants.ToCategoryId.PublicChannel,
      toTarget: 0,
      timestamp: 500,
    })
    assert.equal(BadgeStore.getSnapshot().hasUnreadChat, false)
    assert.equal(BadgeStore.getSnapshot().hasStartButtonRed, false)

    // Silent (guest) account updates isSilentAccount without turning on StartButtonRed.
    const prevAuth = AuthUserStore.getSnapshot()
    AuthUserStore.applyProjection({
      ...prevAuth,
      auth: {
        ...prevAuth.auth,
        isSilentAccount: true,
      },
    })
    assert.equal(BadgeStore.getSnapshot().isSilentAccount, true)
    assert.equal(BadgeStore.getSnapshot().hasStartButtonRed, false)

    // Irrelevant auth profile change does NOT trigger revision bump or LobbyBadgeUpdated.
    const revBeforeProfile = BadgeStore.getSnapshot().revision
    const dispatchesBeforeProfile = dispatchEvents
    const curAuth = AuthUserStore.getSnapshot()
    AuthUserStore.applyProjection({
      ...curAuth,
      profile: {
        ...curAuth.profile,
        nickname: 'NewNick',
      },
    })
    assert.equal(BadgeStore.getSnapshot().revision, revBeforeProfile)
    assert.equal(dispatchEvents, dispatchesBeforeProfile)
  } finally {
    unsubStore()
    unsubNotify()
    BadgeController.resetForTest()
    MailStore.resetForTest()
    ChatStore.resetForTest()
    AuthUserStore.reset()
  }
})

test('Lobby_BadgeStore filters blocked chat senders and updates synchronously when blocking list changes', async () => {
  const load = await loadInternalModules({
    window: {
      URL,
      Number,
      GAME_VERSION: 'Test',
      CLIENT_VERSION: 'TEST',
      localStorage: createStorageMock(),
    },
  })
  const internal = await load(path.join(srcDir, 'internal.ts'))
  const BadgeStore = internal.Lobby_BadgeStore
  const BadgeController = internal.Lobby_BadgeController
  const ChatStore = internal.Chat_Store
  const AuthUserStore = internal.AppSessions_AuthUserStore
  const ToCategoryId = internal.Chat_Constants.ToCategoryId

  BadgeController.resetForTest()
  ChatStore.resetForTest()
  AuthUserStore.reset()
  BadgeController.init()

  try {
    ChatStore.setAllMessages([
      {
        toCategory: ToCategoryId.Private,
        bucketTarget: 555,
        message: {
          messageId: 1,
          fromUserId: 555,
          toCategory: ToCategoryId.Private,
          toTarget: 1,
          content: 'spam pm',
          timestamp: 100,
        },
      },
      {
        toCategory: ToCategoryId.PublicChannel,
        bucketTarget: 3,
        message: {
          messageId: 2,
          fromUserId: 666,
          toCategory: ToCategoryId.PublicChannel,
          toTarget: 3,
          content: 'spam pub',
          timestamp: 200,
        },
      },
    ])
    assert.equal(BadgeStore.getSnapshot().hasUnreadChat, true)
    assert.equal(BadgeStore.getSnapshot().hasStartButtonRed, true)

    // Block both senders -> red dot clears synchronously via AuthUserStore subscription.
    const prevAuth = AuthUserStore.getSnapshot()
    AuthUserStore.applyProjection({
      ...prevAuth,
      relations: {
        ...prevAuth.relations,
        blockingUserIdArray: [555, 666],
      },
    })
    assert.equal(BadgeStore.getSnapshot().hasUnreadChat, false)
    assert.equal(BadgeStore.getSnapshot().hasStartButtonRed, false)

    // Unblock sender 666 -> red dot reappears synchronously.
    const blockedAuth = AuthUserStore.getSnapshot()
    AuthUserStore.applyProjection({
      ...blockedAuth,
      relations: {
        ...blockedAuth.relations,
        blockingUserIdArray: [555],
      },
    })
    assert.equal(BadgeStore.getSnapshot().hasUnreadChat, true)
    assert.equal(BadgeStore.getSnapshot().hasStartButtonRed, true)
  } finally {
    BadgeController.resetForTest()
    ChatStore.resetForTest()
    AuthUserStore.reset()
  }
})

test('Lobby_BadgeStore handles group tail-blocked fallback and WarAndSelf blocking synchronously', async () => {
  const load = await loadInternalModules({
    window: {
      URL,
      Number,
      GAME_VERSION: 'Test',
      CLIENT_VERSION: 'TEST',
      localStorage: createStorageMock(),
    },
  })
  const internal = await load(path.join(srcDir, 'internal.ts'))
  const BadgeStore = internal.Lobby_BadgeStore
  const BadgeController = internal.Lobby_BadgeController
  const ChatStore = internal.Chat_Store
  const AuthUserStore = internal.AppSessions_AuthUserStore
  const ToCategoryId = internal.Chat_Constants.ToCategoryId

  BadgeController.resetForTest()
  ChatStore.resetForTest()
  AuthUserStore.reset()
  BadgeController.init()

  try {
    // 1. Group channel: older visible message (ts: 100) + newer blocked message (ts: 200)
    ChatStore.setAllMessages([
      {
        toCategory: ToCategoryId.PublicChannel,
        bucketTarget: 3,
        message: { messageId: 1, fromUserId: 101, toCategory: ToCategoryId.PublicChannel, toTarget: 3, content: 'visible', timestamp: 100 },
      },
      {
        toCategory: ToCategoryId.PublicChannel,
        bucketTarget: 3,
        message: { messageId: 2, fromUserId: 202, toCategory: ToCategoryId.PublicChannel, toTarget: 3, content: 'blocked tail', timestamp: 200 },
      },
    ])
    const prevAuth = AuthUserStore.getSnapshot()
    AuthUserStore.applyProjection({
      ...prevAuth,
      relations: {
        ...prevAuth.relations,
        blockingUserIdArray: [202],
      },
    })
    assert.equal(BadgeStore.getSnapshot().hasUnreadChat, true)

    ChatStore.setReadProgress({ toCategory: ToCategoryId.PublicChannel, toTarget: 3, timestamp: 100 })
    assert.equal(BadgeStore.getSnapshot().hasUnreadChat, false)

    // 2. WarAndSelf unread toggles hasUnreadChat synchronously when sender is blocked/unblocked
    ChatStore.setAllMessages([
      {
        toCategory: ToCategoryId.WarAndSelf,
        bucketTarget: 88,
        message: { messageId: 3, fromUserId: 303, toCategory: ToCategoryId.WarAndSelf, toTarget: 88, content: 'self war', timestamp: 300 },
      },
    ])
    assert.equal(BadgeStore.getSnapshot().hasUnreadChat, true)

    AuthUserStore.applyProjection({
      ...AuthUserStore.getSnapshot(),
      relations: {
        ...AuthUserStore.getSnapshot().relations,
        blockingUserIdArray: [202, 303],
      },
    })
    assert.equal(BadgeStore.getSnapshot().hasUnreadChat, false)

    AuthUserStore.applyProjection({
      ...AuthUserStore.getSnapshot(),
      relations: {
        ...AuthUserStore.getSnapshot().relations,
        blockingUserIdArray: [202],
      },
    })
    assert.equal(BadgeStore.getSnapshot().hasUnreadChat, true)
  } finally {
    BadgeController.resetForTest()
    ChatStore.resetForTest()
    AuthUserStore.reset()
  }
})
