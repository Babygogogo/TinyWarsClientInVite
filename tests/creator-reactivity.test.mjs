import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { loadInternalModules } from './helpers/load-modules.mjs'
import { readGameConfigBytes } from './helpers/load-game-config.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

async function createCreatorFixture() {
  const load = await loadInternalModules()
  const internal = await load(path.join(srcDir, 'internal.ts'))

  const { FullConfig } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Config', 'FullConfig.ts'))
  const { MapRawData } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Map', 'MapRawData.ts'))
  const { TemplateWarRule } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'WarRule', 'TemplateWarRule.ts'))
  const { RuleAvailability } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'WarRule', 'RuleAvailability.ts'))
  const { WarRuleCommonData } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'WarRule', 'WarRuleCommonData.ts'))
  const { SettingsForCommon } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'WarSettings', 'SettingsForCommon.ts'))
  const { SerialWar } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'WarSerialization', 'SerialWar.ts'))
  const { S: UserLoginS } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgUserLogin', 'S.ts'))

  const configVersion = 'D0000000'
  const fullConfig = FullConfig.decode(readGameConfigBytes(configVersion))
  const gcData = new internal.GameConfigs_GameConfig.GameConfig(configVersion, fullConfig)

  const enabledCategoryIds = gcData.getAllEnabledCoCategoryIdArray()
  assert.ok(enabledCategoryIds.length >= 2, 'Expected at least 2 enabled CO categories')
  const catA = enabledCategoryIds[0]
  const catB = enabledCategoryIds[1]

  const aiCandidates = gcData.getEnabledCoArrayForAi()
  assert.ok(aiCandidates.length >= 1, 'Expected at least 1 enabled AI CO')
  const aiCoId = aiCandidates[0].getCoId()

  // Seed Users_Model selfUserId so ScrWarCreator/SrrWarCreator assign userId = 1001.
  internal.Users_Model.updateOnMsgUserLogin(UserLoginS.fromJson({
    userSelfInfo: {
      userId: 1001,
    },
  }))

  const makeRule = ({ ruleId, humanCoCat, aiPlayerIndex }) => {
    const p1 = internal.PlayerRules_Utils.createDefaultPlayerRule(1, gcData)
    const p2 = internal.PlayerRules_Utils.createDefaultPlayerRule(2, gcData)

    p1.setMcwHumanCoCategoryIdArray([humanCoCat])
    p2.setMcwHumanCoCategoryIdArray([humanCoCat])
    p1.setCcwHumanCoCategoryIdArray([humanCoCat])
    p2.setCcwHumanCoCategoryIdArray([humanCoCat])
    p1.setSrwHumanCoCategoryIdArray([humanCoCat])
    p2.setSrwHumanCoCategoryIdArray([humanCoCat])

    if (aiPlayerIndex === 1) {
      p1.setCcwAiCoId(aiCoId)
      p1.setSrwAiCoId(aiCoId)
    } else if (aiPlayerIndex === 2) {
      p2.setCcwAiCoId(aiCoId)
      p2.setSrwAiCoId(aiCoId)
    }

    const commonData = new WarRuleCommonData()
    commonData.setPlayerRuleList([p1, p2])

    const availability = RuleAvailability.fromJson({
      canMcw: true,
      canCcw: true,
      canSrw: true,
    })

    const rule = new TemplateWarRule()
    rule.setRuleId(ruleId)
    rule.setRuleAvailability(availability)
    rule.setWarRuleCommonData(commonData)
    return rule
  }

  const mapRawData = new MapRawData()
  mapRawData.setNormalMapId(9001)
  mapRawData.setPlayersCountUnneutral(2)
  mapRawData.setTemplateWarRuleArray([
    makeRule({ ruleId: 1, humanCoCat: catA, aiPlayerIndex: 2 }),
    makeRule({ ruleId: 2, humanCoCat: catB, aiPlayerIndex: 1 }),
  ])

  const serialWarForMfr = SerialWar.fromJson({
    settingsForCommon: SettingsForCommon.fromJson({
      configVersion,
      turnsLimit: 100,
      warOperationsLimit: 100,
    }).toJson(),
    playerManager: {
      players: [
        {
          playerIndex: 1,
          aliveState: internal.Players_Constants.AliveStateId.Alive,
          userId: 1001,
          coId: gcData.getEnabledCoIdByCategoryId(catA) ?? aiCoId,
          unitAndTileSkinId: 1,
        },
        {
          playerIndex: 2,
          aliveState: internal.Players_Constants.AliveStateId.Alive,
          userId: 1002,
          coId: aiCoId,
          unitAndTileSkinId: 2,
        },
      ],
    },
  })

  return {
    internal,
    gcData,
    mapRawData,
    serialWarForMfr,
    catA,
    catB,
    aiCoId,
  }
}

function recordEvents(dispatcher, eventNames) {
  const events = []
  const listeners = eventNames.map(type => ({
    type,
    callback: data => {
      events.push({
        type,
        data: data === undefined ? undefined : JSON.parse(JSON.stringify(data)),
      })
    },
  }))
  const remove = dispatcher.addEventListeners(listeners, null)
  return { events, remove }
}

function attachCounter(creator) {
  let count = 0
  const unsub = creator.subscribe(() => {
    ++count
  })
  return {
    getCount: () => count,
    reset: () => { count = 0 },
    unsub,
  }
}

test('RoomCreatorBase subscribe, unsubscribe safety, equality short-circuits, timer mutators, and manual notifyChanged', async () => {
  const { internal, gcData, mapRawData } = await createCreatorFixture()
  const creator = new internal.MultiCustomRoom_Model_McrRoomCreator.McrRoomCreator(gcData, mapRawData)
  const recorder = recordEvents(internal.Notifications_Dispatcher, [
    'RoomCreator_SelfPlayerIndexChanged',
    'RoomCreator_SelfCoIdChanged',
    'RoomCreator_SelfSkinIdChanged',
  ])

  try {
    const startRev = creator.getRevision()
    const counter = attachCounter(creator)

    // Unsubscribing another listener during notification skips the unsubscribed listener safely.
    let listener2Calls = 0
    let unsub2 = () => {}
    const unsub1 = creator.subscribe(() => {
      unsub2()
    })
    unsub2 = creator.subscribe(() => {
      ++listener2Calls
    })

    const initialIndex = creator.getSelfPlayerIndex()
    creator.setSelfPlayerIndex(initialIndex)
    assert.equal(creator.getRevision(), startRev)
    assert.equal(counter.getCount(), 0)
    assert.equal(recorder.events.length, 0)

    creator.setSelfPlayerIndex(initialIndex + 1)
    assert.equal(creator.getRevision(), startRev + 1)
    assert.equal(counter.getCount(), 1)
    assert.equal(listener2Calls, 0)
    assert.equal(recorder.events.at(-1).type, 'RoomCreator_SelfPlayerIndexChanged')

    // Calling unsubscribe twice is idempotent and does not affect other listeners.
    unsub1()
    unsub1()
    unsub2()

    // setSelfCoId: equality short-circuit and dispatch.
    const coBefore = creator.getSelfCoId()
    const nextCo = coBefore + 1
    let rev = creator.getRevision()
    counter.reset()
    recorder.events.length = 0
    creator.setSelfCoId(coBefore)
    assert.equal(creator.getRevision(), rev)
    assert.equal(counter.getCount(), 0)
    assert.equal(recorder.events.length, 0)
    creator.setSelfCoId(nextCo)
    assert.equal(creator.getRevision(), rev + 1)
    assert.equal(counter.getCount(), 1)
    assert.equal(recorder.events.length, 1)
    assert.equal(recorder.events[0].type, 'RoomCreator_SelfCoIdChanged')

    // setSelfUnitAndTileSkinId: equality short-circuit and dispatch.
    const skinBefore = creator.getSelfUnitAndTileSkinId()
    rev = creator.getRevision()
    counter.reset()
    recorder.events.length = 0
    creator.setSelfUnitAndTileSkinId(skinBefore)
    assert.equal(creator.getRevision(), rev)
    assert.equal(counter.getCount(), 0)
    creator.setSelfUnitAndTileSkinId(skinBefore + 1)
    assert.equal(creator.getRevision(), rev + 1)
    assert.equal(counter.getCount(), 1)
    assert.equal(recorder.events.length, 1)
    assert.equal(recorder.events[0].type, 'RoomCreator_SelfSkinIdChanged')

    // String metadata setters: equality short-circuit.
    for (const [setter, value] of [
      ['setWarName', 'Room Alpha'],
      ['setWarPassword', 'pw123'],
      ['setWarComment', 'hello'],
    ]) {
      rev = creator.getRevision()
      counter.reset()
      creator[setter](undefined)
      assert.equal(creator.getRevision(), rev)
      assert.equal(counter.getCount(), 0)
      creator[setter](value)
      assert.equal(creator.getRevision(), rev + 1)
      assert.equal(counter.getCount(), 1)
      creator[setter](value)
      assert.equal(creator.getRevision(), rev + 1)
      assert.equal(counter.getCount(), 1)
    }

    // setBootTimerParams: same content new array is a no-op; length or element change notifies once.
    const paramsCopy = creator.getBootTimerParams().concat()
    rev = creator.getRevision()
    counter.reset()
    creator.setBootTimerParams(paramsCopy)
    assert.equal(creator.getRevision(), rev)
    assert.equal(counter.getCount(), 0)

    const regularType = internal.BootTimers_Constants.TimerTypeId.Regular
    const day1 = 60 * 60 * 24 * 1
    creator.setBootTimerParams([regularType, day1])
    assert.equal(creator.getRevision(), rev + 1)
    assert.equal(counter.getCount(), 1)

    // Same length, different element.
    creator.setBootTimerParams([regularType, day1 * 2])
    assert.equal(creator.getRevision(), rev + 2)
    assert.equal(counter.getCount(), 2)

    // Different length.
    creator.setBootTimerParams([regularType, day1 * 2, 10])
    assert.equal(creator.getRevision(), rev + 3)
    assert.equal(counter.getCount(), 3)

    // tickTimerRegularTime: unknown regular value falls back to tickBootTimerType (single notify).
    rev = creator.getRevision()
    counter.reset()
    creator.tickTimerRegularTime()
    assert.equal(creator.getRevision(), rev + 1)
    assert.equal(counter.getCount(), 1)

    // tickBootTimerType: toggles timer type (single notify).
    rev = creator.getRevision()
    counter.reset()
    creator.tickBootTimerType()
    assert.equal(creator.getRevision(), rev + 1)
    assert.equal(counter.getCount(), 1)

    // tickTimerRegularTime: regular -> regular rotates limit (single notify).
    creator.setBootTimerParams([regularType, day1])
    rev = creator.getRevision()
    counter.reset()
    creator.tickTimerRegularTime()
    assert.equal(creator.getRevision(), rev + 1)
    assert.equal(counter.getCount(), 1)
    assert.equal(creator.getBootTimerParams()[1], 60 * 60 * 24 * 2)

    // tickTimerRegularTime: non-regular delegates to tickBootTimerType (single notify).
    creator.setBootTimerParams(internal.BootTimers_Constants.Incremental.DefaultParams.concat())
    rev = creator.getRevision()
    counter.reset()
    creator.tickTimerRegularTime()
    assert.equal(creator.getRevision(), rev + 1)
    assert.equal(counter.getCount(), 1)

    // Public notifyChanged() manually bumps revision and notifies subscribers.
    rev = creator.getRevision()
    counter.reset()
    creator.notifyChanged()
    assert.equal(creator.getRevision(), rev + 1)
    assert.equal(counter.getCount(), 1)

    counter.unsub()
  } finally {
    recorder.remove()
  }
})

test('McrRoomCreator.tickTemplateWarRuleId batches instance notification while keeping RoomCreator_SelfCoIdChanged', async () => {
  const { internal, gcData, mapRawData } = await createCreatorFixture()
  const creator = new internal.MultiCustomRoom_Model_McrRoomCreator.McrRoomCreator(gcData, mapRawData)
  const recorder = recordEvents(internal.Notifications_Dispatcher, ['RoomCreator_SelfCoIdChanged'])
  const counter = attachCounter(creator)

  try {
    const revBefore = creator.getRevision()
    const coBefore = creator.getSelfCoId()
    creator.tickTemplateWarRuleId()

    assert.notEqual(creator.getSelfCoId(), coBefore)
    assert.equal(creator.getInstanceWarRule().getTemplateWarRuleId(), 2)
    assert.equal(creator.getRevision(), revBefore + 1)
    assert.equal(counter.getCount(), 1)
    assert.equal(recorder.events.length, 1)
    assert.equal(recorder.events[0].type, 'RoomCreator_SelfCoIdChanged')
  } finally {
    counter.unsub()
    recorder.remove()
  }
})

test('CcrRoomCreator batches resetDataByTemplateWarRuleId, short-circuits setAiSkinId, and guards deleteAiSkinId', async () => {
  const { internal, gcData, mapRawData } = await createCreatorFixture()
  const creator = new internal.CoopCustomRoom_Model_CcrRoomCreator.CcrRoomCreator(gcData, mapRawData)
  const recorder = recordEvents(internal.Notifications_Dispatcher, [
    'RoomCreator_SelfPlayerIndexChanged',
    'RoomCreator_SelfSkinIdChanged',
    'RoomCreator_SelfCoIdChanged',
    'CcrCreateAiCoIdChanged',
  ])
  const counter = attachCounter(creator)

  try {
    // Initially rule 1: P1 human, P2 AI (skin 2).
    assert.equal(creator.getSelfPlayerIndex(), 1)
    assert.equal(creator.getAiSkinId(2), 2)

    // Switch to rule 2: P1 AI, P2 human (changes playerIndex, selfSkin, aiSkinInfoArray, selfCoId).
    const revBeforeReset = creator.getRevision()
    creator.tickTemplateWarRuleId()
    assert.equal(creator.getInstanceWarRule().getTemplateWarRuleId(), 2)
    assert.equal(creator.getSelfPlayerIndex(), 2)
    assert.equal(creator.getSelfUnitAndTileSkinId(), 2)
    assert.equal(creator.getAiSkinId(1), 1)
    assert.equal(creator.getRevision(), revBeforeReset + 1)
    assert.equal(counter.getCount(), 1)
    assert.deepEqual(
      recorder.events.map(e => e.type),
      [
        'RoomCreator_SelfPlayerIndexChanged',
        'RoomCreator_SelfSkinIdChanged',
        'RoomCreator_SelfCoIdChanged',
      ],
    )

    // setAiSkinId: same value is a no-op; change and insert each notify once.
    let rev = creator.getRevision()
    counter.reset()
    creator.setAiSkinId(1, 1)
    assert.equal(creator.getRevision(), rev)
    assert.equal(counter.getCount(), 0)

    creator.setAiSkinId(1, 3)
    assert.equal(creator.getAiSkinId(1), 3)
    assert.equal(creator.getRevision(), rev + 1)
    assert.equal(counter.getCount(), 1)

    creator.setAiSkinId(3, 4)
    assert.equal(creator.getAiSkinId(3), 4)
    assert.equal(creator.getRevision(), rev + 2)
    assert.equal(counter.getCount(), 2)

    // tickUnitAndTileSkinId notifies once for both self and AI players.
    rev = creator.getRevision()
    counter.reset()
    creator.tickUnitAndTileSkinId(2)
    assert.equal(creator.getRevision(), rev + 1)
    assert.equal(counter.getCount(), 1)
    creator.tickUnitAndTileSkinId(1)
    assert.equal(creator.getRevision(), rev + 2)
    assert.equal(counter.getCount(), 2)

    // deleteAiSkinId on missing playerIndex must NOT delete the last entry, dispatch, or bump revision.
    rev = creator.getRevision()
    counter.reset()
    recorder.events.length = 0
    creator.deleteAiSkinId(999)
    assert.equal(creator.getAiSkinId(3), 4)
    assert.equal(creator.getRevision(), rev)
    assert.equal(counter.getCount(), 0)
    assert.equal(recorder.events.length, 0)

    // deleteAiSkinId on existing playerIndex removes only that entry, dispatches, and bumps revision once.
    creator.deleteAiSkinId(3)
    assert.throws(() => creator.getAiSkinId(3))
    assert.equal(creator.getAiSkinId(1), 4)
    assert.equal(creator.getRevision(), rev + 1)
    assert.equal(counter.getCount(), 1)
    assert.deepEqual(recorder.events.map(e => e.type), ['CcrCreateAiCoIdChanged'])
  } finally {
    counter.unsub()
    recorder.remove()
  }
})

test('MfrRoomCreator inherits RoomCreatorBase reactive subscriptions and mutators', async () => {
  const { internal, gcData, serialWarForMfr } = await createCreatorFixture()
  const creator = new internal.MultiFreeRoom_Model_MfrRoomCreator.MfrRoomCreator(gcData, serialWarForMfr)
  const counter = attachCounter(creator)

  try {
    const startRev = creator.getRevision()
    creator.setWarName('Free Match')
    assert.equal(creator.getRevision(), startRev + 1)
    assert.equal(counter.getCount(), 1)

    creator.setWarName('Free Match')
    assert.equal(creator.getRevision(), startRev + 1)
    assert.equal(counter.getCount(), 1)

    creator.setSelfCoId(creator.getSelfCoId() + 1)
    assert.equal(creator.getRevision(), startRev + 2)
    assert.equal(counter.getCount(), 2)

    creator.tickBootTimerType()
    assert.equal(creator.getRevision(), startRev + 3)
    assert.equal(counter.getCount(), 3)

    creator.notifyChanged()
    assert.equal(creator.getRevision(), startRev + 4)
    assert.equal(counter.getCount(), 4)
  } finally {
    counter.unsub()
  }
})

test('WarCreatorBase + ScrWarCreator support subscriptions, equality short-circuits, and batched rule reset & skin swap', async () => {
  const { internal, gcData, mapRawData } = await createCreatorFixture()
  const creator = new internal.SingleCustomRoom_Model_ScrWarCreator.ScrWarCreator(gcData, mapRawData, 1)
  const recorder = recordEvents(internal.Notifications_Dispatcher, [
    'WarCreator_SaveSlotIndexChanged',
    'WarCreator_TemplateWarRuleIdChanged',
    'WarCreator_PlayerInfoChanged',
  ])
  const counter = attachCounter(creator)

  try {
    // Unsubscribe safety during notification.
    let listener2Calls = 0
    let unsub2 = () => {}
    const unsub1 = creator.subscribe(() => {
      unsub2()
    })
    unsub2 = creator.subscribe(() => {
      ++listener2Calls
    })

    // setSaveSlotIndex: equality short-circuit and dispatch.
    let rev = creator.getRevision()
    creator.setSaveSlotIndex(1)
    assert.equal(creator.getRevision(), rev)
    assert.equal(counter.getCount(), 0)
    assert.equal(recorder.events.length, 0)

    creator.setSaveSlotIndex(2)
    assert.equal(creator.getRevision(), rev + 1)
    assert.equal(counter.getCount(), 1)
    assert.equal(listener2Calls, 0)
    assert.deepEqual(recorder.events.map(e => e.type), ['WarCreator_SaveSlotIndexChanged'])

    unsub1()
    unsub1()
    unsub2()

    // setSlotComment: equality short-circuit.
    rev = creator.getRevision()
    counter.reset()
    creator.setSlotComment(undefined)
    assert.equal(creator.getRevision(), rev)
    assert.equal(counter.getCount(), 0)
    creator.setSlotComment('slot note')
    assert.equal(creator.getRevision(), rev + 1)
    assert.equal(counter.getCount(), 1)
    creator.setSlotComment('slot note')
    assert.equal(creator.getRevision(), rev + 1)
    assert.equal(counter.getCount(), 1)

    // External notifyChanged().
    creator.notifyChanged()
    assert.equal(creator.getRevision(), rev + 2)
    assert.equal(counter.getCount(), 2)

    // tickTemplateWarRuleId batches _setPlayerInfoList + dispatch into 1 notification.
    rev = creator.getRevision()
    counter.reset()
    recorder.events.length = 0
    creator.tickTemplateWarRuleId()
    assert.equal(creator.getInstanceWarRule().getTemplateWarRuleId(), 2)
    assert.equal(creator.getRevision(), rev + 1)
    assert.equal(counter.getCount(), 1)
    assert.deepEqual(recorder.events.map(e => e.type), ['WarCreator_TemplateWarRuleIdChanged'])

    // tickUserId dispatches WarCreator_PlayerInfoChanged and notifies once.
    rev = creator.getRevision()
    counter.reset()
    recorder.events.length = 0
    creator.tickUserId(1)
    assert.equal(creator.getRevision(), rev + 1)
    assert.equal(counter.getCount(), 1)
    assert.deepEqual(recorder.events, [{ type: 'WarCreator_PlayerInfoChanged', data: { playerIndex: 1 } }])

    // tickUnitAndTileSkinId(1) swaps skin with player 2: emits 2 dispatcher events, 1 subscriber call.
    assert.equal(creator.getPlayerInfo(1).getUnitAndTileSkinId(), 1)
    assert.equal(creator.getPlayerInfo(2).getUnitAndTileSkinId(), 2)
    rev = creator.getRevision()
    counter.reset()
    recorder.events.length = 0
    creator.tickUnitAndTileSkinId(1)
    assert.equal(creator.getPlayerInfo(1).getUnitAndTileSkinId(), 2)
    assert.equal(creator.getPlayerInfo(2).getUnitAndTileSkinId(), 1)
    assert.equal(creator.getRevision(), rev + 1)
    assert.equal(counter.getCount(), 1)
    assert.deepEqual(recorder.events, [
      { type: 'WarCreator_PlayerInfoChanged', data: { playerIndex: 2 } },
      { type: 'WarCreator_PlayerInfoChanged', data: { playerIndex: 1 } },
    ])
  } finally {
    counter.unsub()
    recorder.remove()
  }
})

test('SrrWarCreator batches resetDataByTemplateWarRuleId and notifies on tickUnitAndTileSkinId', async () => {
  const { internal, gcData, mapRawData } = await createCreatorFixture()
  const creator = new internal.SingleRankRoom_Model_SrrWarCreator.SrrWarCreator(gcData, mapRawData, 3)
  const recorder = recordEvents(internal.Notifications_Dispatcher, [
    'WarCreator_TemplateWarRuleIdChanged',
    'WarCreator_PlayerInfoChanged',
  ])
  const counter = attachCounter(creator)

  try {
    let rev = creator.getRevision()
    creator.tickTemplateWarRuleId()
    assert.equal(creator.getInstanceWarRule().getTemplateWarRuleId(), 2)
    assert.equal(creator.getRevision(), rev + 1)
    assert.equal(counter.getCount(), 1)
    assert.deepEqual(recorder.events.map(e => e.type), ['WarCreator_TemplateWarRuleIdChanged'])

    rev = creator.getRevision()
    counter.reset()
    recorder.events.length = 0
    creator.tickUnitAndTileSkinId(1)
    assert.equal(creator.getRevision(), rev + 1)
    assert.equal(counter.getCount(), 1)
    assert.deepEqual(recorder.events, [{ type: 'WarCreator_PlayerInfoChanged', data: { playerIndex: 1 } }])
  } finally {
    counter.unsub()
    recorder.remove()
  }
})
