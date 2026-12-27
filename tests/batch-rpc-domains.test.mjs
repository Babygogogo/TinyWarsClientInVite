import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

class MockWebSocket {
  static CONNECTING = 0
  static OPEN = 1
  static CLOSING = 2
  static CLOSED = 3

  constructor(url, protocols) {
    this.url = url
    this.protocols = protocols
    this.protocol = Array.isArray(protocols) ? (protocols[0] ?? '') : (protocols ?? '')
    this.binaryType = ''
    this.readyState = MockWebSocket.CONNECTING
    this.sent = []
    this.listeners = new Map()
  }
  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set())
    this.listeners.get(type).add(listener)
  }
  removeEventListener(type, listener) {
    this.listeners.get(type)?.delete(listener)
  }
  send(data) {
    this.sent.push(data)
  }
  close() {
    this.readyState = MockWebSocket.CLOSED
  }
  emit(type, event = {}) {
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
      listener(event)
    }
  }
}

function makeFrame(requestId, payload) {
  const frame = new Uint8Array(4 + payload.byteLength)
  new DataView(frame.buffer, frame.byteOffset, 4).setUint32(0, requestId, true)
  frame.set(payload, 4)
  return frame.buffer
}

function readFrame(frame) {
  return {
    requestId: new DataView(frame.buffer, frame.byteOffset, 4).getUint32(0, true),
    payload: frame.subarray(4),
  }
}

function createMemoryStore1() {
  const map = new Map()
  const writes = []
  return {
    map,
    writes,
    async getData(key) {
      await Promise.resolve()
      return map.get(key) ?? null
    },
    async setData(key, value) {
      writes.push([key, value])
      if (value == null) map.delete(key)
      else map.set(key, value)
    },
  }
}

async function createEnv() {
  const sockets = []
  const timers = new Map()
  let nextTimerId = 1

  class TrackingSocket extends MockWebSocket {
    constructor(url, protocols) {
      super(url, protocols)
      sockets.push(this)
    }
  }

  const load = await loadInternalModules({
    WebSocket: TrackingSocket,
    Uint8Array: globalThis.Uint8Array,
    ArrayBuffer: globalThis.ArrayBuffer,
    window: { URL, Number, GAME_VERSION: 'Test' },
    setTimeout: (cb, delay) => {
      const id = nextTimerId++
      timers.set(id, { cb, delay })
      return id
    },
    clearTimeout: id => {
      timers.delete(id)
    },
  })

  const internal = await load(path.join(srcDir, 'internal.ts'))
  const { MessageContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MessageContainer.ts'))

  internal.Networks_Manager.init()
  const ws = sockets.at(-1)
  ws.readyState = MockWebSocket.OPEN
  ws.emit('open')

  function decodeSent() {
    return ws.sent.map(frame => {
      const { requestId, payload } = readFrame(frame)
      const container = MessageContainer.decode(payload)
      const msgData = container.getMessageData()
      return { requestId, name: msgData.getSchemaName(), c: msgData.getC() }
    })
  }

  function respond(requestId, json) {
    ws.emit('message', { data: makeFrame(requestId, MessageContainer.fromJson(json).encode()) })
  }

  function fireTimersByDelay(delay) {
    let count = 0
    for (const [id, entry] of [...timers]) {
      if (entry.delay === delay) {
        timers.delete(id)
        ++count
        entry.cb()
      }
    }
    return count
  }

  return {
    internal,
    ws,
    timers,
    decodeSent,
    respond,
    fireTimersByDelay,
    reset() {
      internal.AppSessions_AppCore.resetForTest()
    },
  }
}

async function flushMicrotasks(count = 10) {
  for (let i = 0; i < count; ++i) {
    await Promise.resolve()
  }
}

test('Users domain: UserPublicInfo chunks 16+4 with 60_000ms timeout, UserBriefInfo & UserOnlineState batch with frozen values and zero single-ID notifications', async () => {
  const env = await createEnv()
  const { internal } = env
  const singleEvents = []
  const unsubs = [
    internal.Notifications_Dispatcher.addEventListener('MsgUserGetPublicInfo', () => singleEvents.push('pub')),
    internal.Notifications_Dispatcher.addEventListener('MsgUserGetBriefInfo', () => singleEvents.push('brief')),
    internal.Notifications_Dispatcher.addEventListener('MsgUserGetOnlineState', () => singleEvents.push('online')),
  ]

  try {
    // 20 UserPublicInfo -> chunks of 16 and 4 with 60_000ms timeout
    const pubPromises = Array.from({ length: 20 }, (_, i) => internal.Users_Model.getUserPublicInfo(i + 1))
    await flushMicrotasks()
    const pubFrames = env.decodeSent().filter(f => f.name === 'MsgUserGetPublicInfoArray')
    assert.equal(pubFrames.length, 2)
    assert.equal(pubFrames[0].c.getUserIdArray().length, 16)
    assert.equal(pubFrames[1].c.getUserIdArray().length, 4)
    assert.equal([...env.timers.values()].filter(t => t.delay === 60_000).length, 2)

    env.respond(pubFrames[0].requestId, {
      MsgUserGetPublicInfoArray: { s: { infoArray: [{ userId: 1, nickname: 'U1' }] } },
    })
    env.respond(pubFrames[1].requestId, {
      MsgUserGetPublicInfoArray: { s: { infoArray: [{ userId: 20, nickname: 'U20' }] } },
    })
    const pubResults = await Promise.all(pubPromises)
    assert.equal(pubResults[0].getNickname(), 'U1')
    assert.equal(pubResults[1], null)
    assert.equal(pubResults[19].getNickname(), 'U20')

    // UserBriefInfo & UserOnlineState coalesce into 1 frame each
    const briefPromises = [101, 102].map(id => internal.Users_Model.getUserBriefInfo(id))
    const onlinePromises = [201, 202].map(id => internal.Users_Model.getUserOnlineState(id))
    await flushMicrotasks()

    const sent = env.decodeSent()
    const briefFrame = sent.find(f => f.name === 'MsgUserGetBriefInfoArray')
    const onlineFrame = sent.find(f => f.name === 'MsgUserGetOnlineStateArray')
    assert.deepEqual(Array.from(briefFrame.c.getUserIdArray()), [101, 102])
    assert.deepEqual(Array.from(onlineFrame.c.getUserIdArray()), [201, 202])

    env.respond(briefFrame.requestId, {
      MsgUserGetBriefInfoArray: { s: { infoArray: [{ userId: 101, nickname: 'B101' }] } },
    })
    env.respond(onlineFrame.requestId, {
      MsgUserGetOnlineStateArray: { s: { infoArray: [{ userId: 201, isOnline: true, lastActivityTime: 777 }] } },
    })

    const [b101, b102] = await Promise.all(briefPromises)
    const [o201, o202] = await Promise.all(onlinePromises)
    assert.equal(b101.getNickname(), 'B101')
    assert.equal(b102, null)
    assert.equal(Object.isFrozen(o201), true)
    assert.deepEqual({ ...o201 }, { isOnline: true, lastActivityTimestamp: 777 })
    assert.equal(o202, null)
    assert.deepEqual(singleEvents, [])
  } finally {
    for (const u of unsubs) u()
    env.reset()
  }
})

test('MPW domain: two-stage WarTimestamp(0ms) -> IDB -> WarProgressInfo(12ms) & WarSettings 16+2 chunking + safe onDataFetched persistence', async () => {
  const env = await createEnv()
  const { internal } = env
  const progressStore = createMemoryStore1()
  const settingsStore = createMemoryStore1()

  const origProgressGet = internal.LocalData_Storage.StoreMpwWarProgressInfo.getData
  const origProgressSet = internal.LocalData_Storage.StoreMpwWarProgressInfo.setData
  const origSettingsGet = internal.LocalData_Storage.StoreMpwWarSettings.getData
  const origSettingsSet = internal.LocalData_Storage.StoreMpwWarSettings.setData
  internal.LocalData_Storage.StoreMpwWarProgressInfo.getData = progressStore.getData
  internal.LocalData_Storage.StoreMpwWarProgressInfo.setData = progressStore.setData
  internal.LocalData_Storage.StoreMpwWarSettings.getData = settingsStore.getData
  internal.LocalData_Storage.StoreMpwWarSettings.setData = settingsStore.setData

  const singleEvents = []
  const unsubs = [
    internal.Notifications_Dispatcher.addEventListener('MsgMpwCommonGetWarTimestamp', () => singleEvents.push('ts')),
    internal.Notifications_Dispatcher.addEventListener('MsgMpwCommonGetWarProgressInfo', () => singleEvents.push('prog')),
    internal.Notifications_Dispatcher.addEventListener('MsgMpwCommonGetWarSettings', () => singleEvents.push('set')),
  ]

  try {
    // Seed fresh IDB entry for war 1 and stale entry for war 2
    progressStore.map.set(1, { getWarId: () => 1, getModifiedTime: () => 200 })
    progressStore.map.set(2, { getWarId: () => 2, getModifiedTime: () => 50 })

    // Stage 1: WarTimestamp coalesces 3 wars into 1 frame
    const progressPromises = [1, 2, 3].map(id => internal.MultiPlayerWar_Model_MpwModel.getWarProgressInfo(id))
    await flushMicrotasks()
    const tsFrame = env.decodeSent().find(f => f.name === 'MsgMpwCommonGetWarTimestampArray')
    assert.ok(tsFrame)
    assert.deepEqual(Array.from(tsFrame.c.getWarIdArray()), [1, 2, 3])

    env.respond(tsFrame.requestId, {
      MsgMpwCommonGetWarTimestampArray: {
        s: {
          infoArray: [
            { warId: 1, timestamp: 150 },
            { warId: 2, timestamp: 150 },
            { warId: 3, timestamp: 150 },
          ],
        },
      },
    })
    await flushMicrotasks()

    // Stage 2: 12ms window flushes only wars 2 and 3 (war 1 hit fresh IDB)
    assert.equal(env.fireTimersByDelay(12), 1)
    await flushMicrotasks()
    const progFrame = env.decodeSent().find(f => f.name === 'MsgMpwCommonGetWarProgressInfoArray')
    assert.ok(progFrame)
    assert.deepEqual(Array.from(progFrame.c.getWarIdArray()), [2, 3])

    env.respond(progFrame.requestId, {
      MsgMpwCommonGetWarProgressInfoArray: {
        s: { infoArray: [{ warId: 2, modifiedTime: 150 }] },
      },
    })
    const [p1, p2, p3] = await Promise.all(progressPromises)
    assert.equal(p1.getModifiedTime(), 200)
    assert.equal(p2.getWarId(), 2)
    assert.equal(p3, null)
    // onDataFetched persists war 2 and writes null cleanup for absent war 3 (never war 1)
    assert.equal(progressStore.writes.length, 2)
    assert.equal(progressStore.writes[0][0], 2)
    assert.equal(progressStore.writes[1][0], 3)
    assert.equal(progressStore.writes[1][1], null)

    // WarSettings: 18 keys -> immediate flush at 16 + 12ms window flush for remaining 2
    const settingsPromises = Array.from({ length: 18 }, (_, i) => internal.MultiPlayerWar_Model_MpwModel.getWarSettings(i + 1))
    await flushMicrotasks()
    assert.equal(env.decodeSent().filter(f => f.name === 'MsgMpwCommonGetWarSettingsArray').length, 1)
    assert.equal(env.fireTimersByDelay(12), 1)
    await flushMicrotasks()

    const settingsFrames = env.decodeSent().filter(f => f.name === 'MsgMpwCommonGetWarSettingsArray')
    assert.equal(settingsFrames.length, 2)
    assert.equal(settingsFrames[0].c.getWarIdArray().length, 16)
    assert.equal(settingsFrames[1].c.getWarIdArray().length, 2)

    // Error response on chunk 1 must NOT write IDB; ok empty response on chunk 2 writes null
    const writesBefore = settingsStore.writes.length
    env.respond(settingsFrames[0].requestId, {
      MsgMpwCommonGetWarSettingsArray: { s: { errorCode: internal.Utils_ServerErrorCode.ServerErrorCode.Common_BatchRequestInvalid_0000 } },
    })
    env.respond(settingsFrames[1].requestId, {
      MsgMpwCommonGetWarSettingsArray: { s: { infoArray: [] } },
    })
    await Promise.all(settingsPromises)
    assert.equal(settingsStore.writes.length - writesBefore, 2)
    assert.equal(settingsStore.writes.at(-1)[1], null)
    assert.deepEqual(singleEvents, [])
  } finally {
    internal.LocalData_Storage.StoreMpwWarProgressInfo.getData = origProgressGet
    internal.LocalData_Storage.StoreMpwWarProgressInfo.setData = origProgressSet
    internal.LocalData_Storage.StoreMpwWarSettings.getData = origSettingsGet
    internal.LocalData_Storage.StoreMpwWarSettings.setData = origSettingsSet
    for (const u of unsubs) u()
    env.reset()
  }
})

test('Rooms & WatchWar domains: Mfr heavy chunking 16+1, Layered IDB writes, Mrr/Mmr/Atr absent -> null, and zero single-ID notifications', async () => {
  const env = await createEnv()
  const { internal } = env
  const mcrStore = createMemoryStore1()
  const ccrStore = createMemoryStore1()
  const mfrStore = createMemoryStore1()
  const orig = [
    [internal.LocalData_Storage.StoreMcrRoomStaticInfo, 'getData', 'setData', mcrStore],
    [internal.LocalData_Storage.StoreCcrRoomStaticInfo, 'getData', 'setData', ccrStore],
    [internal.LocalData_Storage.StoreMfrRoomStaticInfo, 'getData', 'setData', mfrStore],
  ].map(([target, g, s, mock]) => {
    const saved = { target, gFn: target[g], sFn: target[s] }
    target[g] = mock.getData
    target[s] = mock.setData
    return saved
  })

  const singleEvents = []
  const unsubs = [
    'MsgMcrGetRoomStaticInfo', 'MsgMcrGetRoomPlayerInfo',
    'MsgCcrGetRoomStaticInfo', 'MsgCcrGetRoomPlayerInfo',
    'MsgMfrGetRoomStaticInfo', 'MsgMfrGetRoomPlayerInfo',
    'MsgMrrGetRoomPublicInfo', 'MsgMmrGetRoomPublicInfo', 'MsgAtrGetRoomPublicInfo',
    'MsgMpwWatchGetIncomingInfo', 'MsgMpwWatchGetOutgoingInfo',
  ].map(name => internal.Notifications_Dispatcher.addEventListener(name, () => singleEvents.push(name)))

  try {
    const mcrStaticP = internal.MultiCustomRoom_Model_McrModel.getRoomStaticInfo(11)
    const ccrStaticP = internal.CoopCustomRoom_Model_CcrModel.getRoomStaticInfo(22)
    const mfrStaticPs = Array.from({ length: 17 }, (_, i) => internal.MultiFreeRoom_Model_MfrModel.getRoomStaticInfo(i + 1))
    const mcrPlayerP = internal.MultiCustomRoom_Model_McrModel.getRoomPlayerInfo(11)
    const ccrPlayerP = internal.CoopCustomRoom_Model_CcrModel.getRoomPlayerInfo(22)
    const mfrPlayerP = internal.MultiFreeRoom_Model_MfrModel.getRoomPlayerInfo(1)
    const mrrP = internal.MultiRankRoom_Model_MrrModel.getRoomInfo(31)
    const mmrP = internal.MultiMatchRoom_Model_MmrModel.getRoomInfo(32)
    const atrP = internal.AutoTourneys_Rooms_Provider.getRoomInfo(33)
    const incP = internal.WatchWar_Model_WwModel.getWatchIncomingInfo(41)
    const outP = internal.WatchWar_Model_WwModel.getWatchOutgoingInfo(42)

    await flushMicrotasks()
    env.fireTimersByDelay(12)
    await flushMicrotasks()

    const sent = env.decodeSent()
    const mfrStaticFrames = sent.filter(f => f.name === 'MsgMfrGetRoomStaticInfoArray')
    assert.equal(mfrStaticFrames.length, 2)
    assert.equal(mfrStaticFrames[0].c.getRoomIdArray().length, 16)
    assert.equal(mfrStaticFrames[1].c.getRoomIdArray().length, 1)

    const respondEmpty = (msgName) => {
      for (const f of sent.filter(x => x.name === msgName)) {
        env.respond(f.requestId, { [msgName]: { s: { infoArray: [] } } })
      }
    }
    env.respond(sent.find(f => f.name === 'MsgMcrGetRoomStaticInfoArray').requestId, {
      MsgMcrGetRoomStaticInfoArray: { s: { infoArray: [{ roomId: 11 }] } },
    })
    env.respond(sent.find(f => f.name === 'MsgCcrGetRoomStaticInfoArray').requestId, {
      MsgCcrGetRoomStaticInfoArray: { s: { infoArray: [{ roomId: 22 }] } },
    })
    env.respond(mfrStaticFrames[0].requestId, {
      MsgMfrGetRoomStaticInfoArray: { s: { infoArray: [{ roomId: 1 }] } },
    })
    env.respond(mfrStaticFrames[1].requestId, {
      MsgMfrGetRoomStaticInfoArray: { s: { infoArray: [] } },
    })
    for (const msgName of [
      'MsgMcrGetRoomPlayerInfoArray', 'MsgCcrGetRoomPlayerInfoArray', 'MsgMfrGetRoomPlayerInfoArray',
      'MsgMrrGetRoomPublicInfoArray', 'MsgMmrGetRoomPublicInfoArray', 'MsgAtrGetRoomPublicInfoArray',
      'MsgMpwWatchGetIncomingInfoArray', 'MsgMpwWatchGetOutgoingInfoArray',
    ]) {
      respondEmpty(msgName)
    }

    assert.equal((await mcrStaticP).getRoomId(), 11)
    assert.equal((await ccrStaticP).getRoomId(), 22)
    const mfrResults = await Promise.all(mfrStaticPs)
    assert.equal(mfrResults[0].getRoomId(), 1)
    assert.equal(mfrResults[16], null)
    assert.equal(await mcrPlayerP, null)
    assert.equal(await ccrPlayerP, null)
    assert.equal(await mfrPlayerP, null)
    assert.equal(await mrrP, null)
    assert.equal(await mmrP, null)
    assert.equal(await atrP, null)
    assert.equal(await incP, null)
    assert.equal(await outP, null)
    assert.equal(mcrStore.writes.length, 1)
    assert.equal(ccrStore.writes.length, 1)
    assert.equal(mfrStore.writes.length, 17)
    assert.deepEqual(singleEvents, [])
  } finally {
    for (const { target, gFn, sFn } of orig) {
      target.getData = gFn
      target.setData = sFn
    }
    for (const u of unsubs) u()
    env.reset()
  }
})

test('Secondary 5 domains: Campaign/RogueLike heavy chunking, SpmOverall unranked default, MrwStd/MrwFog shared RPC, Broadcast & Replay batch', async () => {
  const env = await createEnv()
  const { internal } = env
  const singleEvents = []
  const unsubs = [
    'MsgBroadcastGetMessageData',
    'MsgCampaignGetCampaignInfo',
    'MsgRlwGetCampaignInfo',
    'MsgReplayGetSelfRating',
    'MsgLbSpmOverallGetRankInfo',
    'MsgLbMrwGetRankIndex',
  ].map(name => internal.Notifications_Dispatcher.addEventListener(name, () => singleEvents.push(name)))

  try {
    const bcPs = [1, 2].map(id => internal.Broadcasts_Provider.getMessageData(id))
    const campPs = Array.from({ length: 18 }, (_, i) => internal.Campaigns_Mains_Provider.getCampaignInfo(i + 1))
    const rlwPs = Array.from({ length: 17 }, (_, i) => internal.RogueLike_Mains_Provider.getCampaignInfo(i + 1))
    const replayPs = [5, 6].map(id => internal.ReplayWar_Model_RwModel.getReplaySelfRating(id))
    const spmPs = [10, 20].map(id => internal.Leaderboard_Model_LeaderboardModel.getSpmOverallRankInfo(id))
    const mrwStdPs = [10, 20].map(id => internal.Leaderboard_Model_LeaderboardModel.getMrwRankIndex(internal.WarTypes_Constants.WarTypeId.MrwStd, id))
    const mrwFogPs = [10, 20].map(id => internal.Leaderboard_Model_LeaderboardModel.getMrwRankIndex(internal.WarTypes_Constants.WarTypeId.MrwFog, id))

    await flushMicrotasks()
    const sent = env.decodeSent()

    assert.equal(sent.filter(f => f.name === 'MsgCampaignGetCampaignInfoArray').length, 2)
    assert.equal(sent.filter(f => f.name === 'MsgCampaignGetCampaignInfoArray')[0].c.getCampaignIdArray().length, 16)
    assert.equal(sent.filter(f => f.name === 'MsgCampaignGetCampaignInfoArray')[1].c.getCampaignIdArray().length, 2)
    assert.equal(sent.filter(f => f.name === 'MsgRlwGetCampaignInfoArray').length, 2)
    assert.equal(sent.filter(f => f.name === 'MsgRlwGetCampaignInfoArray')[0].c.getRlwCampaignIdArray().length, 16)
    assert.equal(sent.filter(f => f.name === 'MsgRlwGetCampaignInfoArray')[1].c.getRlwCampaignIdArray().length, 1)

    const mrwFrames = sent.filter(f => f.name === 'MsgLbMrwGetRankIndexArray')
    assert.equal(mrwFrames.length, 2)
    for (const f of mrwFrames) {
      assert.equal(f.c.getPlayersCountUnneutral(), 2)
    }

    env.respond(sent.find(f => f.name === 'MsgBroadcastGetMessageDataArray').requestId, {
      MsgBroadcastGetMessageDataArray: { s: { infoArray: [{ messageId: 1 }] } },
    })
    for (const f of sent.filter(x => x.name === 'MsgCampaignGetCampaignInfoArray')) {
      env.respond(f.requestId, { MsgCampaignGetCampaignInfoArray: { s: { infoArray: [] } } })
    }
    for (const f of sent.filter(x => x.name === 'MsgRlwGetCampaignInfoArray')) {
      env.respond(f.requestId, { MsgRlwGetCampaignInfoArray: { s: { infoArray: [] } } })
    }
    env.respond(sent.find(f => f.name === 'MsgReplayGetSelfRatingArray').requestId, {
      MsgReplayGetSelfRatingArray: { s: { infoArray: [{ replayId: 5, rating: 9 }] } },
    })
    env.respond(sent.find(f => f.name === 'MsgLbSpmOverallGetRankInfoArray').requestId, {
      MsgLbSpmOverallGetRankInfoArray: { s: { infoArray: [{ userId: 10, rankIndex: 3, score: 123.5 }] } },
    })
    env.respond(mrwFrames[0].requestId, {
      MsgLbMrwGetRankIndexArray: { s: { infoArray: [{ userId: 10, rankIndex: 4 }] } },
    })
    env.respond(mrwFrames[1].requestId, {
      MsgLbMrwGetRankIndexArray: { s: { infoArray: [{ userId: 20, rankIndex: 7 }] } },
    })

    const [bc1, bc2] = await Promise.all(bcPs)
    assert.equal(bc1.getMessageId(), 1)
    assert.equal(bc2, null)
    assert.equal((await Promise.all(campPs)).every(v => v === null), true)
    assert.equal((await Promise.all(rlwPs)).every(v => v === null), true)
    assert.deepEqual(await Promise.all(replayPs), [9, null])

    const [spm10, spm20] = await Promise.all(spmPs)
    assert.equal(Object.isFrozen(spm10), true)
    assert.equal(Object.isFrozen(spm20), true)
    assert.deepEqual({ ...spm10 }, { rankIndex: 3, score: 123.5 })
    assert.deepEqual({ ...spm20 }, { rankIndex: null, score: null })

    assert.deepEqual(await Promise.all(mrwStdPs), [4, null])
    assert.deepEqual(await Promise.all(mrwFogPs), [null, 7])
    assert.deepEqual(singleEvents, [])
  } finally {
    for (const u of unsubs) u()
    env.reset()
  }
})

test('Adapted legacy panels remove blind wait(2000), panel-level TimeTick polling, and MsgUserGetOnlineState listeners', () => {
  const bracketsSrc = readFileSync(path.join(srcDir, 'autoTourneys/mains/views/AtSetInitialBracketsPanel.ts'), 'utf8')
  assert.doesNotMatch(bracketsSrc, /wait\(2000\)/)
  assert.doesNotMatch(bracketsSrc, /reqUserGetPublicInfoArray/)
  assert.match(bracketsSrc, /Promise\.all\(\[\.\.\.userIdSet\]\.map\(userId => Users_Model\.getUserPublicInfo\(userId\)\)\)/)

  const mpwTopSrc = readFileSync(path.join(srcDir, 'multiPlayerWar/view/MpwTopPanel.ts'), 'utf8')
  assert.doesNotMatch(mpwTopSrc, /MsgUserGetOnlineState/)
  assert.match(mpwTopSrc, /UserOnlineStateResource\.subscribeAll/)
  assert.match(mpwTopSrc, /UserOnlineStateResource\.subscribe\(userId/)
  assert.match(mpwTopSrc, /protected override async _onClosed\(\): Promise<void> \{\s*this\._unsubscribeUserOnlineState\(\);/)

  const myWarListSrc = readFileSync(path.join(srcDir, 'multiPlayerWar/view/MpwMyWarListPanel.ts'), 'utf8')
  assert.doesNotMatch(myWarListSrc, /MAX_COUNTDOWN_FOR_AUTO_UPDATE/)
  assert.doesNotMatch(myWarListSrc, /_countdownForAutoUpdate/)
  assert.match(myWarListSrc, /LobbyBadgeUpdated/)
  assert.match(myWarListSrc, /MsgMpwCommonBroadcastGameStart/)
  // WarRenderer must keep its per-row TimeTick countdown listener
  const rendererIdx = myWarListSrc.indexOf('class WarRenderer')
  assert.ok(rendererIdx > 0)
  assert.match(myWarListSrc.slice(rendererIdx), /type\s*:\s*"TimeTick"/)
})
