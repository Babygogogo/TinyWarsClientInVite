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

const toPlain = value => JSON.parse(JSON.stringify(value))

function makeProjection(overrides = {}) {
  return {
    auth: {
      isLoggedIn: false,
      userId: null,
      account: null,
      isSilentAccount: false,
      ...overrides.auth,
    },
    profile: {
      nickname: null,
      avatarId: null,
      emailAddress: null,
      unverifiedEmailAddress: null,
      emailVerificationEndTimestamp: null,
      showMedalIdArray: [],
      ownMedalArray: [],
      discordInfo: null,
      ...overrides.profile,
    },
    privileges: {
      canLogin: false,
      canChat: false,
      isAdmin: false,
      isMapCommittee: false,
      isChangeLogEditor: false,
      isChatManager: false,
      isAutoTourneyCommittee: false,
      isCampaignManager: false,
      isRogueLikeManager: false,
      ...overrides.privileges,
    },
    settings: {
      textureVersion: 0,
      isSetPathMode: false,
      isShowGridBorder: false,
      isAutoScrollMap: false,
      isUnitFlickeringOnFullEnergy: true,
      isReplayResultVisible: true,
      canAcceptNotFollowingMessages: false,
      unitMoveAniSpeedMultiplierPct: 100,
      isScreenVibrationEnabled: true,
      lobbyBgmCode: 10000,
      mapEditorBgmCode: 10100,
      mapEditorAutoSaveTime: null,
      opacitySettings: null,
      coBgmSettings: [],
      ...overrides.settings,
    },
    ...(overrides.relations !== undefined ? { relations: overrides.relations } : {}),
    ...(overrides.records !== undefined ? { records: overrides.records } : {}),
    ...(overrides.forceBumpRevision !== undefined ? { forceBumpRevision: overrides.forceBumpRevision } : {}),
  }
}

function assertNoProtoInstances(snapshot, ProtoSchemaBase) {
  assert.equal(Object.isFrozen(snapshot), true)
  assert.equal(Object.isFrozen(snapshot.auth), true)
  assert.equal(Object.isFrozen(snapshot.profile), true)
  assert.equal(Object.isFrozen(snapshot.profile.showMedalIdArray), true)
  assert.equal(Object.isFrozen(snapshot.profile.ownMedalArray), true)
  assert.equal(Object.isFrozen(snapshot.privileges), true)
  assert.equal(Object.isFrozen(snapshot.settings), true)
  assert.equal(Object.isFrozen(snapshot.settings.coBgmSettings), true)
  assert.equal(Object.isFrozen(snapshot.relations), true)
  assert.equal(Object.isFrozen(snapshot.relations.followingUserIdArray), true)
  assert.equal(Object.isFrozen(snapshot.relations.blockingUserIdArray), true)
  assert.equal(Object.isFrozen(snapshot.relations.favoriteReplayIdArray), true)
  assert.equal(Object.isFrozen(snapshot.records), true)
  assert.equal(Object.isFrozen(snapshot.records.mapRatings), true)
  assert.equal(Object.isFrozen(snapshot.records.cawHighScores), true)
  assert.equal(snapshot instanceof ProtoSchemaBase, false)
  assert.equal(snapshot.auth instanceof ProtoSchemaBase, false)
  assert.equal(snapshot.profile instanceof ProtoSchemaBase, false)
  assert.equal(snapshot.privileges instanceof ProtoSchemaBase, false)
  assert.equal(snapshot.settings instanceof ProtoSchemaBase, false)
  assert.equal(snapshot.relations instanceof ProtoSchemaBase, false)
  assert.equal(snapshot.records instanceof ProtoSchemaBase, false)
  for (const medal of snapshot.profile.ownMedalArray) {
    assert.equal(Object.isFrozen(medal), true)
    assert.equal(medal instanceof ProtoSchemaBase, false)
  }
  for (const entry of snapshot.settings.coBgmSettings) {
    assert.equal(Object.isFrozen(entry), true)
    assert.equal(Object.isFrozen(entry.bgmCodeArray), true)
    assert.equal(entry instanceof ProtoSchemaBase, false)
  }
  for (const rating of snapshot.records.mapRatings) {
    assert.equal(Object.isFrozen(rating), true)
    assert.equal(rating instanceof ProtoSchemaBase, false)
  }
  for (const score of snapshot.records.cawHighScores) {
    assert.equal(Object.isFrozen(score), true)
    assert.equal(score instanceof ProtoSchemaBase, false)
  }
  if (snapshot.profile.discordInfo !== null) {
    assert.equal(Object.isFrozen(snapshot.profile.discordInfo), true)
    assert.equal(snapshot.profile.discordInfo instanceof ProtoSchemaBase, false)
  }
  if (snapshot.settings.opacitySettings !== null) {
    assert.equal(Object.isFrozen(snapshot.settings.opacitySettings), true)
    assert.equal(snapshot.settings.opacitySettings instanceof ProtoSchemaBase, false)
  }
}

test('AppSessions_AuthUserStore keeps frozen slices, shares unchanged references, protects against caller mutation, and supports forceBumpRevision/re-entrancy/reset', async () => {
  const load = await loadInternalModules()
  const store = await load(path.join(srcDir, 'appSessions', 'AuthUserStore.ts'))

  store.reset()
  const s0 = store.getSnapshot()
  assert.equal(Object.isFrozen(s0), true)
  assert.equal(Object.isFrozen(s0.auth), true)
  assert.equal(Object.isFrozen(s0.profile), true)
  assert.equal(Object.isFrozen(s0.profile.showMedalIdArray), true)
  assert.equal(Object.isFrozen(s0.profile.ownMedalArray), true)
  assert.equal(Object.isFrozen(s0.privileges), true)
  assert.equal(Object.isFrozen(s0.settings), true)
  assert.equal(Object.isFrozen(s0.settings.coBgmSettings), true)
  assert.equal(Object.isFrozen(s0.relations), true)
  assert.equal(Object.isFrozen(s0.relations.followingUserIdArray), true)
  assert.equal(Object.isFrozen(s0.relations.blockingUserIdArray), true)
  assert.equal(Object.isFrozen(s0.relations.favoriteReplayIdArray), true)
  assert.equal(Object.isFrozen(s0.records), true)
  assert.equal(Object.isFrozen(s0.records.mapRatings), true)
  assert.equal(Object.isFrozen(s0.records.cawHighScores), true)
  assert.equal(s0.revision, 0)
  assert.equal(store.getSnapshot(), s0)
  assert.deepEqual(
    toPlain({
      auth: s0.auth,
      profile: s0.profile,
      privileges: s0.privileges,
      settings: s0.settings,
      relations: s0.relations,
      records: s0.records,
    }),
    {
      auth: { isLoggedIn: false, userId: null, account: null, isSilentAccount: false },
      profile: {
        nickname: null,
        avatarId: null,
        emailAddress: null,
        unverifiedEmailAddress: null,
        emailVerificationEndTimestamp: null,
        showMedalIdArray: [],
        ownMedalArray: [],
        discordInfo: null,
      },
      privileges: {
        canLogin: false,
        canChat: false,
        isAdmin: false,
        isMapCommittee: false,
        isChangeLogEditor: false,
        isChatManager: false,
        isAutoTourneyCommittee: false,
        isCampaignManager: false,
        isRogueLikeManager: false,
      },
      settings: {
        textureVersion: 0,
        isSetPathMode: false,
        isShowGridBorder: false,
        isAutoScrollMap: false,
        isUnitFlickeringOnFullEnergy: true,
        isReplayResultVisible: true,
        canAcceptNotFollowingMessages: false,
        unitMoveAniSpeedMultiplierPct: 100,
        isScreenVibrationEnabled: true,
        lobbyBgmCode: 10000,
        mapEditorBgmCode: 10100,
        mapEditorAutoSaveTime: null,
        opacitySettings: null,
        coBgmSettings: [],
      },
      relations: {
        followingUserIdArray: [],
        blockingUserIdArray: [],
        favoriteReplayIdArray: [],
      },
      records: {
        mapRatings: [],
        cawHighScores: [],
        canRegisterAutoTourney: false,
      },
    },
  )

  const seen = []
  const unsub1 = store.subscribe(snap => seen.push(snap))

  // No-op projection does not bump revision or notify.
  const same0 = store.applyProjection(makeProjection())
  assert.equal(same0, s0)
  assert.equal(seen.length, 0)

  // Backward compatibility: omitting new optional fields from initial state is a no-op.
  const legacyOmitted0 = store.applyProjection({
    auth: { ...s0.auth },
    profile: {
      nickname: null,
      avatarId: null,
      emailAddress: null,
      unverifiedEmailAddress: null,
      emailVerificationEndTimestamp: null,
      showMedalIdArray: [],
      discordInfo: null,
    },
    privileges: {
      isAdmin: false,
      isMapCommittee: false,
      isChangeLogEditor: false,
      isChatManager: false,
      isAutoTourneyCommittee: false,
      isCampaignManager: false,
      isRogueLikeManager: false,
    },
    settings: {
      textureVersion: 0,
      isSetPathMode: false,
      isShowGridBorder: false,
      isAutoScrollMap: false,
      isUnitFlickeringOnFullEnergy: true,
      isReplayResultVisible: true,
      canAcceptNotFollowingMessages: false,
      unitMoveAniSpeedMultiplierPct: 100,
      isScreenVibrationEnabled: true,
      lobbyBgmCode: 10000,
      mapEditorBgmCode: 10100,
      mapEditorAutoSaveTime: null,
      opacitySettings: null,
    },
  })
  assert.equal(legacyOmitted0, s0)
  assert.equal(seen.length, 0)

  // Initial full projection with mutable caller objects/arrays.
  const callerMedals = [1, 2, 3]
  const callerDiscord = {
    discordId: '123456',
    ignoreRankPhaseNotification: true,
    ignoreTurnNotification: false,
    ignoreRoomNotification: true,
  }
  const callerOpacity = {
    tileBaseOpacity: 80,
    tileDecorationOpacity: 90,
    tileObjectOpacity: 100,
    unitOpacity: 75,
  }
  const input1 = makeProjection({
    auth: { isLoggedIn: true, userId: 42, account: 'alice', isSilentAccount: false },
    profile: { nickname: 'Alice', avatarId: 7, showMedalIdArray: callerMedals, discordInfo: callerDiscord },
    privileges: { isAdmin: true },
    settings: { isShowGridBorder: true, opacitySettings: callerOpacity },
  })
  const s1 = store.applyProjection(input1)
  assert.equal(s1.revision, 1)
  assert.equal(seen.length, 1)
  assert.equal(seen[0], s1)

  // Mutating caller objects/arrays after projection must not leak into snapshot.
  callerMedals.push(999)
  callerDiscord.discordId = 'mutated'
  callerOpacity.unitOpacity = 0
  assert.deepEqual(toPlain(s1.profile.showMedalIdArray), [1, 2, 3])
  assert.equal(s1.profile.discordInfo.discordId, '123456')
  assert.equal(s1.settings.opacitySettings.unitOpacity, 75)

  // Changing only nickname updates profile while preserving auth, privileges, settings, showMedalIdArray, and discordInfo.
  const s2 = store.applyProjection({
    auth: { ...s1.auth },
    profile: {
      ...s1.profile,
      nickname: 'Alice2',
      showMedalIdArray: [1, 2, 3],
      discordInfo: { ...s1.profile.discordInfo },
    },
    privileges: { ...s1.privileges },
    settings: {
      ...s1.settings,
      opacitySettings: { ...s1.settings.opacitySettings },
    },
  })
  assert.equal(s2.revision, 2)
  assert.notEqual(s2.profile, s1.profile)
  assert.equal(s2.profile.nickname, 'Alice2')
  assert.equal(s2.profile.showMedalIdArray, s1.profile.showMedalIdArray)
  assert.equal(s2.profile.discordInfo, s1.profile.discordInfo)
  assert.equal(s2.auth, s1.auth)
  assert.equal(s2.privileges, s1.privileges)
  assert.equal(s2.settings, s1.settings)

  // Updating and clearing opacitySettings updates only settings.
  const s3 = store.applyProjection({
    auth: { ...s2.auth },
    profile: { ...s2.profile },
    privileges: { ...s2.privileges },
    settings: {
      ...s2.settings,
      opacitySettings: { ...s2.settings.opacitySettings, unitOpacity: 50 },
    },
  })
  assert.equal(s3.revision, 3)
  assert.notEqual(s3.settings, s2.settings)
  assert.notEqual(s3.settings.opacitySettings, s2.settings.opacitySettings)
  assert.equal(s3.settings.opacitySettings.unitOpacity, 50)
  assert.equal(s3.auth, s2.auth)
  assert.equal(s3.profile, s2.profile)
  assert.equal(s3.privileges, s2.privileges)

  const s4 = store.applyProjection({
    auth: { ...s3.auth },
    profile: { ...s3.profile },
    privileges: { ...s3.privileges },
    settings: { ...s3.settings, opacitySettings: null },
  })
  assert.equal(s4.revision, 4)
  assert.equal(s4.settings.opacitySettings, null)

  // forceBumpRevision bumps revision and notifies while reusing all 6 slice references.
  const s5 = store.applyProjection({
    auth: { ...s4.auth },
    profile: { ...s4.profile },
    privileges: { ...s4.privileges },
    settings: { ...s4.settings },
    forceBumpRevision: true,
  })
  assert.equal(s5.revision, 5)
  assert.equal(s5.auth, s4.auth)
  assert.equal(s5.profile, s4.profile)
  assert.equal(s5.privileges, s4.privileges)
  assert.equal(s5.settings, s4.settings)
  assert.equal(s5.relations, s4.relations)
  assert.equal(s5.records, s4.records)
  assert.equal(seen.length, 5)

  // Updating relations copies & freezes caller arrays and preserves other 4 slices.
  const callerFollowing = [10, 20]
  const callerBlocking = [30]
  const callerFavorites = [100, 200]
  const s6 = store.applyProjection({
    auth: { ...s5.auth },
    profile: { ...s5.profile },
    privileges: { ...s5.privileges },
    settings: { ...s5.settings },
    relations: {
      followingUserIdArray: callerFollowing,
      blockingUserIdArray: callerBlocking,
      favoriteReplayIdArray: callerFavorites,
    },
  })
  callerFollowing.push(999)
  callerBlocking.push(999)
  callerFavorites.push(999)
  assert.equal(s6.revision, 6)
  assert.equal(s6.auth, s5.auth)
  assert.equal(s6.profile, s5.profile)
  assert.equal(s6.privileges, s5.privileges)
  assert.equal(s6.settings, s5.settings)
  assert.notEqual(s6.relations, s5.relations)
  assert.equal(Object.isFrozen(s6.relations), true)
  assert.deepEqual(toPlain(s6.relations), {
    followingUserIdArray: [10, 20],
    blockingUserIdArray: [30],
    favoriteReplayIdArray: [100, 200],
  })

  // Changing only blockingUserIdArray reuses followingUserIdArray & favoriteReplayIdArray references.
  const s7 = store.applyProjection({
    auth: { ...s6.auth },
    profile: { ...s6.profile },
    privileges: { ...s6.privileges },
    settings: { ...s6.settings },
    relations: {
      followingUserIdArray: [10, 20],
      blockingUserIdArray: [30, 40],
      favoriteReplayIdArray: [100, 200],
    },
  })
  assert.equal(s7.revision, 7)
  assert.equal(s7.relations.followingUserIdArray, s6.relations.followingUserIdArray)
  assert.notEqual(s7.relations.blockingUserIdArray, s6.relations.blockingUserIdArray)
  assert.equal(s7.relations.favoriteReplayIdArray, s6.relations.favoriteReplayIdArray)
  assert.deepEqual(toPlain(s7.relations.blockingUserIdArray), [30, 40])

  // Omitting relations preserves existing relations slice reference.
  const s8 = store.applyProjection({
    auth: { ...s7.auth },
    profile: { ...s7.profile },
    privileges: { ...s7.privileges },
    settings: { ...s7.settings },
  })
  assert.equal(s8, s7)
  assert.equal(s8.relations, s7.relations)

  // Unsorted new collections normalize deterministically, isolate caller mutations, and preserve bgmCodeArray order.
  const medalItemA = { medalId: 2, obtainTimestamp: 200, expireTimestamp: null }
  const medalItemB = { medalId: 1, obtainTimestamp: 100, expireTimestamp: 500 }
  const medalItemC = { medalId: 1, obtainTimestamp: 100, expireTimestamp: null }
  const medalItemD = { medalId: 1, obtainTimestamp: 50, expireTimestamp: 300 }
  const callerOwnMedals = [medalItemA, medalItemB, medalItemC, medalItemD]
  const bgmCodesCat5 = [200, 100, 300]
  const bgmCodesCat2 = [400, 50]
  const coBgmItem5 = { coCategoryId: 5, bgmCodeArray: bgmCodesCat5 }
  const coBgmItem2 = { coCategoryId: 2, bgmCodeArray: bgmCodesCat2 }
  const callerCoBgms = [coBgmItem5, coBgmItem2]
  const ratingItem20 = { normalMapId: 20, rating: 4 }
  const ratingItem10 = { normalMapId: 10, rating: null }
  const callerMapRatings = [ratingItem20, ratingItem10]
  const cawItemA = { campaignId: 2, campaignMapId: 1, campaignMapRevision: 1, configVersion: '1', highScore: 100 }
  const cawItemB = { campaignId: 1, campaignMapId: 2, campaignMapRevision: 1, configVersion: '2', highScore: 200 }
  const cawItemC = { campaignId: 1, campaignMapId: 2, campaignMapRevision: 1, configVersion: '1', highScore: 150 }
  const cawItemD = { campaignId: 1, campaignMapId: 1, campaignMapRevision: 3, configVersion: '1', highScore: null }
  const cawItemE = { campaignId: 1, campaignMapId: 1, campaignMapRevision: 2, configVersion: '1', highScore: 300 }
  const callerCawScores = [cawItemA, cawItemB, cawItemC, cawItemD, cawItemE]

  const s9 = store.applyProjection({
    auth: { ...s8.auth },
    profile: { ...s8.profile, ownMedalArray: callerOwnMedals },
    privileges: { ...s8.privileges, canLogin: true, canChat: true },
    settings: { ...s8.settings, coBgmSettings: callerCoBgms },
    records: {
      mapRatings: callerMapRatings,
      cawHighScores: callerCawScores,
      canRegisterAutoTourney: true,
    },
  })
  // Mutate every caller array and item object; snapshot must stay untouched.
  medalItemA.medalId = 999
  callerOwnMedals.push({ medalId: 888, obtainTimestamp: 1, expireTimestamp: null })
  bgmCodesCat5.push(999)
  coBgmItem5.coCategoryId = 999
  callerCoBgms.pop()
  ratingItem20.rating = 1
  callerMapRatings.push({ normalMapId: 30, rating: 5 })
  cawItemA.highScore = 99999
  callerCawScores.pop()

  assert.equal(s9.revision, 8)
  assert.equal(s9.auth, s8.auth)
  assert.equal(s9.relations, s8.relations)
  assert.equal(s9.privileges.canLogin, true)
  assert.equal(s9.privileges.canChat, true)
  assert.equal(Object.isFrozen(s9.profile.ownMedalArray), true)
  assert.equal(Object.isFrozen(s9.settings.coBgmSettings), true)
  assert.equal(Object.isFrozen(s9.records), true)
  assert.equal(Object.isFrozen(s9.records.mapRatings), true)
  assert.equal(Object.isFrozen(s9.records.cawHighScores), true)
  assert.deepEqual(toPlain(s9.profile.ownMedalArray), [
    { medalId: 1, obtainTimestamp: 50, expireTimestamp: 300 },
    { medalId: 1, obtainTimestamp: 100, expireTimestamp: null },
    { medalId: 1, obtainTimestamp: 100, expireTimestamp: 500 },
    { medalId: 2, obtainTimestamp: 200, expireTimestamp: null },
  ])
  assert.deepEqual(toPlain(s9.settings.coBgmSettings), [
    { coCategoryId: 2, bgmCodeArray: [400, 50] },
    { coCategoryId: 5, bgmCodeArray: [200, 100, 300] },
  ])
  assert.deepEqual(toPlain(s9.records), {
    mapRatings: [
      { normalMapId: 10, rating: null },
      { normalMapId: 20, rating: 4 },
    ],
    cawHighScores: [
      { campaignId: 1, campaignMapId: 1, campaignMapRevision: 2, configVersion: '1', highScore: 300 },
      { campaignId: 1, campaignMapId: 1, campaignMapRevision: 3, configVersion: '1', highScore: null },
      { campaignId: 1, campaignMapId: 2, campaignMapRevision: 1, configVersion: '1', highScore: 150 },
      { campaignId: 1, campaignMapId: 2, campaignMapRevision: 1, configVersion: '2', highScore: 200 },
      { campaignId: 2, campaignMapId: 1, campaignMapRevision: 1, configVersion: '1', highScore: 100 },
    ],
    canRegisterAutoTourney: true,
  })

  // Backward compatibility: omitting optional new fields & records preserves populated values and references.
  const s9LegacyOmitted = store.applyProjection({
    auth: { ...s9.auth },
    profile: {
      nickname: s9.profile.nickname,
      avatarId: s9.profile.avatarId,
      emailAddress: s9.profile.emailAddress,
      unverifiedEmailAddress: s9.profile.unverifiedEmailAddress,
      emailVerificationEndTimestamp: s9.profile.emailVerificationEndTimestamp,
      showMedalIdArray: [...s9.profile.showMedalIdArray],
      discordInfo: s9.profile.discordInfo ? { ...s9.profile.discordInfo } : null,
    },
    privileges: {
      isAdmin: s9.privileges.isAdmin,
      isMapCommittee: s9.privileges.isMapCommittee,
      isChangeLogEditor: s9.privileges.isChangeLogEditor,
      isChatManager: s9.privileges.isChatManager,
      isAutoTourneyCommittee: s9.privileges.isAutoTourneyCommittee,
      isCampaignManager: s9.privileges.isCampaignManager,
      isRogueLikeManager: s9.privileges.isRogueLikeManager,
    },
    settings: {
      textureVersion: s9.settings.textureVersion,
      isSetPathMode: s9.settings.isSetPathMode,
      isShowGridBorder: s9.settings.isShowGridBorder,
      isAutoScrollMap: s9.settings.isAutoScrollMap,
      isUnitFlickeringOnFullEnergy: s9.settings.isUnitFlickeringOnFullEnergy,
      isReplayResultVisible: s9.settings.isReplayResultVisible,
      canAcceptNotFollowingMessages: s9.settings.canAcceptNotFollowingMessages,
      unitMoveAniSpeedMultiplierPct: s9.settings.unitMoveAniSpeedMultiplierPct,
      isScreenVibrationEnabled: s9.settings.isScreenVibrationEnabled,
      lobbyBgmCode: s9.settings.lobbyBgmCode,
      mapEditorBgmCode: s9.settings.mapEditorBgmCode,
      mapEditorAutoSaveTime: s9.settings.mapEditorAutoSaveTime,
      opacitySettings: s9.settings.opacitySettings,
    },
  })
  assert.equal(s9LegacyOmitted, s9)
  assert.equal(s9LegacyOmitted.privileges.canLogin, true)
  assert.equal(s9LegacyOmitted.privileges.canChat, true)
  assert.equal(s9LegacyOmitted.profile.ownMedalArray, s9.profile.ownMedalArray)
  assert.equal(s9LegacyOmitted.settings.coBgmSettings, s9.settings.coBgmSettings)
  assert.equal(s9LegacyOmitted.records, s9.records)

  // Re-projecting the exact same items in reversed order returns the same snapshot reference.
  const s9Reordered = store.applyProjection({
    auth: { ...s9.auth },
    profile: { ...s9.profile, ownMedalArray: [...s9.profile.ownMedalArray].reverse() },
    privileges: { ...s9.privileges },
    settings: { ...s9.settings, coBgmSettings: [...s9.settings.coBgmSettings].reverse() },
    records: {
      mapRatings: [...s9.records.mapRatings].reverse(),
      cawHighScores: [...s9.records.cawHighScores].reverse(),
      canRegisterAutoTourney: true,
    },
  })
  assert.equal(s9Reordered, s9)

  // Reordering bgmCodeArray within a CO category DOES bump revision and preserves exact playlist order.
  const s10 = store.applyProjection({
    auth: { ...s9.auth },
    profile: { ...s9.profile },
    privileges: { ...s9.privileges },
    settings: {
      ...s9.settings,
      coBgmSettings: [
        { coCategoryId: 2, bgmCodeArray: [400, 50] },
        { coCategoryId: 5, bgmCodeArray: [100, 200, 300] },
      ],
    },
    records: s9.records,
  })
  assert.equal(s10.revision, 9)
  assert.equal(s10.auth, s9.auth)
  assert.equal(s10.profile, s9.profile)
  assert.equal(s10.privileges, s9.privileges)
  assert.equal(s10.relations, s9.relations)
  assert.equal(s10.records, s9.records)
  assert.notEqual(s10.settings, s9.settings)
  assert.deepEqual(toPlain(s10.settings.coBgmSettings), [
    { coCategoryId: 2, bgmCodeArray: [400, 50] },
    { coCategoryId: 5, bgmCodeArray: [100, 200, 300] },
  ])

  // Records structural sharing: mapRatings-only, cawHighScores-only, canRegisterAutoTourney-only.
  const s11 = store.applyProjection({
    auth: { ...s10.auth },
    profile: { ...s10.profile },
    privileges: { ...s10.privileges },
    settings: { ...s10.settings },
    records: {
      mapRatings: [{ normalMapId: 10, rating: 5 }, { normalMapId: 20, rating: 4 }],
      cawHighScores: s10.records.cawHighScores,
      canRegisterAutoTourney: true,
    },
  })
  assert.equal(s11.revision, 10)
  assert.equal(s11.auth, s10.auth)
  assert.equal(s11.profile, s10.profile)
  assert.equal(s11.privileges, s10.privileges)
  assert.equal(s11.settings, s10.settings)
  assert.equal(s11.relations, s10.relations)
  assert.notEqual(s11.records, s10.records)
  assert.notEqual(s11.records.mapRatings, s10.records.mapRatings)
  assert.equal(s11.records.cawHighScores, s10.records.cawHighScores)

  const s12 = store.applyProjection({
    auth: { ...s11.auth },
    profile: { ...s11.profile },
    privileges: { ...s11.privileges },
    settings: { ...s11.settings },
    records: {
      mapRatings: s11.records.mapRatings,
      cawHighScores: [
        { campaignId: 1, campaignMapId: 1, campaignMapRevision: 2, configVersion: '1', highScore: 350 },
      ],
      canRegisterAutoTourney: true,
    },
  })
  assert.equal(s12.revision, 11)
  assert.equal(s12.auth, s11.auth)
  assert.equal(s12.profile, s11.profile)
  assert.equal(s12.privileges, s11.privileges)
  assert.equal(s12.settings, s11.settings)
  assert.equal(s12.relations, s11.relations)
  assert.notEqual(s12.records, s11.records)
  assert.equal(s12.records.mapRatings, s11.records.mapRatings)
  assert.notEqual(s12.records.cawHighScores, s11.records.cawHighScores)

  const s13 = store.applyProjection({
    auth: { ...s12.auth },
    profile: { ...s12.profile },
    privileges: { ...s12.privileges },
    settings: { ...s12.settings },
    records: {
      mapRatings: s12.records.mapRatings,
      cawHighScores: s12.records.cawHighScores,
      canRegisterAutoTourney: false,
    },
  })
  assert.equal(s13.revision, 12)
  assert.equal(s13.auth, s12.auth)
  assert.equal(s13.profile, s12.profile)
  assert.equal(s13.privileges, s12.privileges)
  assert.equal(s13.settings, s12.settings)
  assert.equal(s13.relations, s12.relations)
  assert.notEqual(s13.records, s12.records)
  assert.equal(s13.records.mapRatings, s12.records.mapRatings)
  assert.equal(s13.records.cawHighScores, s12.records.cawHighScores)
  assert.equal(s13.records.canRegisterAutoTourney, false)

  // Idempotent unsubscribe & re-entrant unsubscribe safety.
  unsub1()
  unsub1()
  let unsubB = () => {}
  let bCalls = 0
  const unsubA = store.subscribe(() => { unsubB() })
  unsubB = store.subscribe(() => { ++bCalls })
  store.applyProjection({ ...s13, forceBumpRevision: true })
  assert.equal(bCalls, 0)
  unsubA()

  // reset() restores initial snapshot and clears listeners.
  let afterResetCalled = false
  store.subscribe(() => { afterResetCalled = true })
  const resetSnap = store.reset()
  assert.equal(resetSnap, s0)
  assert.equal(store.getSnapshot(), s0)
  store.applyProjection({ ...s0, forceBumpRevision: true })
  assert.equal(afterResetCalled, false)
  store.reset()
})

test('Users_Model projects immutable pure-value slices into AuthUserStore, preserves structural sharing, respects Trilogy texture override, and aborts pending accessors on disconnect/logout', async () => {
  const load = await loadInternalModules()
  const { ProtoSchemaBase } = await load(path.join(srcDir, 'proto', 'schema', '$runtime.ts'))
  const { UserSelfInfo } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'User', 'UserSelfInfo.ts'))
  const { UserDiscordInfo } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'User', 'UserDiscordInfo.ts'))
  const { UserMapRating } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'User', 'UserMapRating.ts'))
  const { UserOpacitySettings } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'User', 'UserOpacitySettings.ts'))
  const { UserPrivilege } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'User', 'UserPrivilege.ts'))
  const { UserSettings } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'User', 'UserSettings.ts'))
  const { CoBgmSettings } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'User', 'UserSettings', 'CoBgmSettings.ts'))
  const { SceneBgmSettings } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'User', 'UserSettings', 'SceneBgmSettings.ts'))
  const { UserCawStatistics } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'User', 'UserWarStatistics', 'UserCawStatistics.ts'))

  const protoModules = {
    '../proto/schema/CommonProto/User/UserMapRating.ts': { UserMapRating },
    '../proto/schema/CommonProto/User/UserOpacitySettings.ts': { UserOpacitySettings },
    '../proto/schema/CommonProto/User/UserPrivilege.ts': { UserPrivilege },
    '../proto/schema/CommonProto/User/UserSettings/CoBgmSettings.ts': { CoBgmSettings },
    '../proto/schema/CommonProto/User/UserWarStatistics/UserCawStatistics.ts': { UserCawStatistics },
  }

  class MockRpcError extends Error {
    constructor(reason, errorCode) {
      super(errorCode != null ? `RPC failed: ${reason} (${errorCode})` : `RPC failed: ${reason}`)
      this.name = 'RpcError'
      this.reason = reason
      this.errorCode = errorCode
    }
  }
  let publicInfoReqCount = 0
  let briefInfoReqCount = 0
  let onlineStateReqCount = 0
  let rememberSession = true
  let savedSessionToken
  let savedSessionAccount = null
  const win = { GAME_VERSION: 'Test' }
  const internal = {
    Logger: { warn: () => {} },
    Networks_Manager: {
      isConnected: () => true,
      RpcError: MockRpcError,
      mapRpcResult: (res, map) => {
        if (res.ok) return { ok: true, data: map(res.data) }
        if (res.reason === 'serverError') return { ok: false, reason: 'serverError', errorCode: res.errorCode }
        return res
      },
    },
    Utils_ServerErrorCode: {
      ServerErrorCode: { Common_RequestTooFrequent_0001: 3 },
    },
    AutoTourneys_Constants: { Common: { PlayersCountUnneutral: 2 } },
    Chat_Gateway: {
      reqGetAllMessages: () => {},
      reqGetAllReadProgressList: () => {},
    },
    Common_Model_CommonModel: {
      updateOnUnitAndTileTextureVersionChanged: () => {},
    },
    UiBridges_AppUiBridge: {
      showToastLang: () => {},
    },
    Graphics_Constants: {
      TextureResolutionId: { Dor: 1, Trilogy: 2 },
      TextureVersionId: { V0: 0, V1: 1 },
    },
    Sounds_Constants: {
      BgmSfxCode: { Lobby: 10000, MapEditor: 10100 },
    },
    Users_Constants: {
      LogoutTypeId: {
        SelfRequest: 0,
        LoginCollision: 1,
        NetworkFailure: 2,
        AccountBanned: 3,
        PasswordChanged: 4,
        AccountCompleted: 5,
        SessionRevoked: 6,
      },
    },
    Lang_TextType: {
      TextType: {
        A0005: 5,
        A0006: 6,
        A0013: 13,
        A1075: 1075,
        A1076: 1076,
        A1077: 1077,
        A1078: 1078,
      },
    },
    Utils_ClientErrorCode: {
      ClientErrorCode: { UserModel_UpdateOnMsgUserSetAvatarId_00: 1 },
    },
    WarTypes_Constants: {
      WarTypeId: { MrwFog: 0, MrwStd: 1 },
    },
    Helpers_Compatibility: {
      setDocumentTitle: () => {},
    },
    LocalData_Storage: {
      setSilentLoginToken: () => {},
      setAccount: () => {},
      clearSilentLoginToken: () => {},
      getIsRememberSession: () => rememberSession,
      setSavedSessionToken: tok => { savedSessionToken = tok },
      setSavedSessionAccount: acc => { savedSessionAccount = acc },
      getSavedSessionAccount: () => savedSessionAccount,
    },
    Timer_TimerModel: {
      getServerTimestamp: () => 1000,
    },
    Users_Proxy: {
      reqUserGetPublicInfoArray: userIds => {
        ++publicInfoReqCount
        if (userIds.includes(91)) return Promise.resolve({ ok: false, reason: 'serverError', errorCode: 401 })
        return new Promise(() => {})
      },
      reqUserGetBriefInfoArray: userIds => {
        ++briefInfoReqCount
        if (userIds.includes(91)) return Promise.resolve({ ok: false, reason: 'serverError', errorCode: 402 })
        return new Promise(() => {})
      },
      reqUserGetOnlineStateArray: userIds => {
        ++onlineStateReqCount
        if (userIds.includes(91)) return Promise.resolve({ ok: false, reason: 'serverError', errorCode: 403 })
        return new Promise(() => {})
      },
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
      window: win,
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      exports: exportsObj,
      require(specifier) {
        if (specifier === '../internal.ts') return internal
        if (Object.prototype.hasOwnProperty.call(protoModules, specifier)) {
          return protoModules[specifier]
        }
        throw new Error(`Unexpected require in isolated Users_Model test: ${specifier}`)
      },
    }
    vm.runInNewContext(compiled, ctx)
    return exportsObj
  }

  internal.Helpers_Misc = runTsModule('helpers/Misc.ts')
  internal.Numbers_Constants = runTsModule('numbers/Constants.ts')
  internal.Helpers_Collection = runTsModule('helpers/Collection.ts')
  internal.AuxiliaryTypes_ExternalStore = runTsModule('auxiliaryTypes/ExternalStore.ts')
  internal.AuxiliaryTypes_CachedDataAccessor = runTsModule('auxiliaryTypes/CachedDataAccessor.ts')
  internal.AuxiliaryTypes_ReadResource = runTsModule('auxiliaryTypes/ReadResource.ts')
  internal.AppSessions_DomainReadModelRegistry = runTsModule('appSessions/DomainReadModelRegistry.ts')
  internal.Notifications_Dispatcher = runTsModule('notifications/Dispatcher.ts')
  internal.GameVersions_Constants = runTsModule('gameVersions/Constants.ts')
  internal.Helpers_AppEnv = runTsModule('helpers/AppEnv.ts')
  internal.GameVersions_Utils = runTsModule('gameVersions/Utils.ts')
  internal.AppSessions_AuthUserStore = runTsModule('appSessions/AuthUserStore.ts')
  const usersModel = runTsModule('users/Model.ts')
  const authUserStore = internal.AppSessions_AuthUserStore
  const registry = internal.AppSessions_DomainReadModelRegistry
  const dispatcher = internal.Notifications_Dispatcher

  // Verify Users_Model ReadResources are read-only and registered as public.
  for (const [id, resource] of [
    ['Users_Model.UserPublicInfoResource', usersModel.UserPublicInfoResource],
    ['Users_Model.UserBriefInfoResource', usersModel.UserBriefInfoResource],
    ['Users_Model.UserOnlineStateResource', usersModel.UserOnlineStateResource],
  ]) {
    assert.equal('setData' in resource, false, `${id} must be read-only`)
    assert.equal('clearMemory' in resource, false, `${id} must be read-only`)
    const entry = registry.getRegisteredEntries().find(e => e.id === id)
    assert.deepEqual(entry ? { id: entry.id, scope: entry.scope } : null, { id, scope: 'public' })
  }

  const storeEvents = []
  const eventSnapshots = []
  const onOpacityChanged = () => eventSnapshots.push({ event: 'UserSettingsOpacitySettingsChanged', snap: authUserStore.getSnapshot() })
  const onGridBorderChanged = () => eventSnapshots.push({ event: 'UserSettingsIsShowGridBorderChanged', snap: authUserStore.getSnapshot() })
  dispatcher.addEventListener('UserSettingsOpacitySettingsChanged', onOpacityChanged)
  dispatcher.addEventListener('UserSettingsIsShowGridBorderChanged', onGridBorderChanged)
  const unsubStore = authUserStore.subscribe(snap => storeEvents.push(snap))

  try {
    usersModel.init()

    // 1. setSelfAccount updates only auth.
    const beforeAccount = authUserStore.getSnapshot()
    usersModel.setSelfAccount('player1')
    const afterAccount = authUserStore.getSnapshot()
    assert.equal(afterAccount.revision, beforeAccount.revision + 1)
    assert.equal(afterAccount.auth.account, 'player1')
    assert.equal(afterAccount.auth.isLoggedIn, false)
    assert.equal(afterAccount.profile, beforeAccount.profile)
    assert.equal(afterAccount.privileges, beforeAccount.privileges)
    assert.equal(afterAccount.settings, beforeAccount.settings)

    // 2. updateOnMsgUserLogin projects full pure-value UserSelfInfo.
    const selfInfo = UserSelfInfo.fromJson({
      userId: 1001,
      nickname: 'Commander',
      emailAddress: 'cmd@example.com',
      isSilentAccount: false,
      userComplexInfo: {
        avatarId: 12,
        mapEditorAutoSaveTime: 30,
        unverifiedEmailAddress: 'pending@example.com',
        emailVerificationEndTimestamp: 123456789,
        userMapRatingArray: [
          { normalMapId: 20, rating: 4 },
          { normalMapId: 10, rating: 5 },
          { rating: 3 },
        ],
        watchDstMpwIdArray: [],
        favoriteReplayIdArray: [5],
        userRankInfo: {
          mrwArray: [
            { warType: 1, playersCountUnneutral: 2, currentScore: 1500, lastWarEndTime: 1700000000 },
          ],
        },
        userWarStatistics: {
          mpwArray: [],
          srwArray: [],
          cawArray: [
            { campaignId: 1, campaignMapId: 3, campaignMapRevision: 1, configVersion: '1', highScore: 250 },
          ],
          rlwArray: [],
        },
        userMedalInfo: {
          showMedalIdArray: [10, 20],
          ownMedalArray: [
            { medalId: 20, obtainTimestamp: 200 },
            { medalId: 10, obtainTimestamp: 100, expireTimestamp: 999 },
          ],
        },
        userDiscordInfo: {
          discordId: 'dc-42',
          ignoreRankPhaseNotification: true,
          ignoreTurnNotification: false,
          ignoreRoomNotification: true,
        },
        userPrivilege: {
          canLogin: true,
          canChat: true,
          isAdmin: true,
          isMapCommittee: false,
          isChangeLogEditor: true,
          isChatManager: false,
          isAutoTourneyCommittee: true,
          isCampaignManager: false,
          isRogueLikeManager: true,
        },
        userSettings: {
          unitAndTileTextureVersion: 0,
          isSetPathMode: true,
          isShowGridBorder: true,
          isAutoScrollMap: true,
          isUnitFlickeringOnFullEnergy: false,
          isReplayResultVisible: false,
          canAcceptNotFollowingMessages: true,
          unitMoveAniSpeedMultiplierPct: 150,
          isScreenVibrationEnabled: false,
          coBgmSettings: [
            { coCategoryId: 3, bgmCodeArray: [200, 100] },
            { coCategoryId: 1, bgmCodeArray: [300, 50] },
          ],
          sceneBgmSettings: { lobbyBgmCode: 10001, mapEditorBgmCode: 10101 },
          opacitySettings: {
            tileBaseOpacity: 70,
            tileDecorationOpacity: 80,
            tileObjectOpacity: 90,
            unitOpacity: 60,
          },
        },
      },
    })

    const countBeforeLogin = storeEvents.length
    usersModel.updateOnMsgUserLogin({ getUserSelfInfo: () => selfInfo })
    assert.equal(storeEvents.length, countBeforeLogin + 1)
    const loggedIn = authUserStore.getSnapshot()
    assertNoProtoInstances(loggedIn, ProtoSchemaBase)
    assert.equal(loggedIn.auth.isLoggedIn, true)
    assert.equal(loggedIn.auth.userId, 1001)
    assert.equal(loggedIn.auth.account, 'player1')
    assert.equal(loggedIn.auth.isSilentAccount, false)
    assert.equal(loggedIn.profile.nickname, 'Commander')
    assert.equal(loggedIn.profile.avatarId, 12)
    assert.equal(loggedIn.profile.emailAddress, 'cmd@example.com')
    assert.equal(loggedIn.profile.unverifiedEmailAddress, 'pending@example.com')
    assert.equal(loggedIn.profile.emailVerificationEndTimestamp, 123456789)
    assert.deepEqual(toPlain(loggedIn.profile.showMedalIdArray), [10, 20])
    assert.deepEqual(toPlain(loggedIn.profile.ownMedalArray), [
      { medalId: 10, obtainTimestamp: 100, expireTimestamp: 999 },
      { medalId: 20, obtainTimestamp: 200, expireTimestamp: null },
    ])
    assert.deepEqual(toPlain(loggedIn.profile.discordInfo), {
      discordId: 'dc-42',
      ignoreRankPhaseNotification: true,
      ignoreTurnNotification: false,
      ignoreRoomNotification: true,
    })
    assert.deepEqual(toPlain(loggedIn.privileges), {
      canLogin: true,
      canChat: true,
      isAdmin: true,
      isMapCommittee: false,
      isChangeLogEditor: true,
      isChatManager: false,
      isAutoTourneyCommittee: true,
      isCampaignManager: false,
      isRogueLikeManager: true,
    })
    assert.deepEqual(toPlain(loggedIn.settings), {
      textureVersion: 0,
      isSetPathMode: true,
      isShowGridBorder: true,
      isAutoScrollMap: true,
      isUnitFlickeringOnFullEnergy: false,
      isReplayResultVisible: false,
      canAcceptNotFollowingMessages: true,
      unitMoveAniSpeedMultiplierPct: 150,
      isScreenVibrationEnabled: false,
      lobbyBgmCode: 10001,
      mapEditorBgmCode: 10101,
      mapEditorAutoSaveTime: 30,
      opacitySettings: {
        tileBaseOpacity: 70,
        tileDecorationOpacity: 80,
        tileObjectOpacity: 90,
        unitOpacity: 60,
      },
      coBgmSettings: [
        { coCategoryId: 1, bgmCodeArray: [300, 50] },
        { coCategoryId: 3, bgmCodeArray: [200, 100] },
      ],
    })
    assert.deepEqual(toPlain(loggedIn.relations), {
      followingUserIdArray: [],
      blockingUserIdArray: [],
      favoriteReplayIdArray: [5],
    })
    assert.deepEqual(toPlain(loggedIn.records), {
      mapRatings: [
        { normalMapId: 10, rating: 5 },
        { normalMapId: 20, rating: 4 },
      ],
      cawHighScores: [
        { campaignId: 1, campaignMapId: 3, campaignMapRevision: 1, configVersion: '1', highScore: 250 },
      ],
      canRegisterAutoTourney: true,
    })

    // Direct mutation of source protobuf instance must not mutate snapshot.
    selfInfo.setNickname('MutatedDirect')
    assert.equal(loggedIn.profile.nickname, 'Commander')

    // 3. Profile updates change only profile.
    const checkProfileOnly = (action, assertFn) => {
      const prev = authUserStore.getSnapshot()
      action()
      const next = authUserStore.getSnapshot()
      assert.equal(next.revision, prev.revision + 1)
      assert.notEqual(next.profile, prev.profile)
      assert.equal(next.auth, prev.auth)
      assert.equal(next.privileges, prev.privileges)
      assert.equal(next.settings, prev.settings)
      assertNoProtoInstances(next, ProtoSchemaBase)
      assertFn(next.profile)
    }
    checkProfileOnly(
      () => usersModel.updateOnMsgUserSetNickname({ getNickname: () => 'Renamed' }),
      p => assert.equal(p.nickname, 'Renamed'),
    )
    checkProfileOnly(
      () => usersModel.updateOnMsgUserSetAvatarId({ getAvatarId: () => 99 }),
      p => assert.equal(p.avatarId, 99),
    )
    checkProfileOnly(
      () => usersModel.updateOnMsgUserSetDiscordInfo({
        getDiscordInfo: () => UserDiscordInfo.fromJson({
          discordId: 'dc-99',
          ignoreRankPhaseNotification: false,
          ignoreTurnNotification: true,
          ignoreRoomNotification: false,
        }),
      }),
      p => assert.deepEqual(toPlain(p.discordInfo), {
        discordId: 'dc-99',
        ignoreRankPhaseNotification: false,
        ignoreTurnNotification: true,
        ignoreRoomNotification: false,
      }),
    )
    checkProfileOnly(
      () => usersModel.updateOnMsgUserSetShowMedalIdArray({ getShowMedalIdArray: () => [30, 40, 50] }),
      p => assert.deepEqual(toPlain(p.showMedalIdArray), [30, 40, 50]),
    )
    checkProfileOnly(
      () => usersModel.updateOnMsgUserRequestEmailVerificationCode({
        getEmailAddress: () => 'new@example.com',
        getEndTimestamp: () => 987654321,
      }),
      p => {
        assert.equal(p.unverifiedEmailAddress, 'new@example.com')
        assert.equal(p.emailVerificationEndTimestamp, 987654321)
      },
    )
    checkProfileOnly(
      () => usersModel.updateOnMsgUserVerifyEmail({ getEmailAddress: () => 'verified@example.com' }),
      p => assert.equal(p.emailAddress, 'verified@example.com'),
    )

    // 4. Privileges: ignore other userId; update only privileges for self userId.
    const beforeOtherPriv = authUserStore.getSnapshot()
    usersModel.updateOnMsgGmSetUserPrivilege({
      getUserId: () => 9999,
      getUserPrivilege: () => UserPrivilege.fromJson({ isAdmin: false }),
    })
    assert.equal(authUserStore.getSnapshot(), beforeOtherPriv)

    usersModel.updateOnMsgGmSetUserPrivilege({
      getUserId: () => 1001,
      getUserPrivilege: () => UserPrivilege.fromJson({
        canLogin: true,
        canChat: false,
        isAdmin: false,
        isChangeLogEditor: true,
        isMapCommittee: true,
      }),
    })
    const afterSelfPriv = authUserStore.getSnapshot()
    assert.equal(afterSelfPriv.revision, beforeOtherPriv.revision + 1)
    assert.equal(afterSelfPriv.auth, beforeOtherPriv.auth)
    assert.equal(afterSelfPriv.profile, beforeOtherPriv.profile)
    assert.equal(afterSelfPriv.settings, beforeOtherPriv.settings)
    assert.equal(afterSelfPriv.relations, beforeOtherPriv.relations)
    assert.equal(afterSelfPriv.records, beforeOtherPriv.records)
    assert.equal(afterSelfPriv.privileges.canLogin, true)
    assert.equal(afterSelfPriv.privileges.canChat, false)
    assert.equal(afterSelfPriv.privileges.isAdmin, false)
    assert.equal(afterSelfPriv.privileges.isChangeLogEditor, true)
    assert.equal(afterSelfPriv.privileges.isMapCommittee, true)
    assert.equal(afterSelfPriv.privileges.isRogueLikeManager, false)

    // 5. Settings updates: single notification when scalar + opacity change together, and store updated before dispatcher events.
    eventSnapshots.length = 0
    const beforeCombinedSettings = authUserStore.getSnapshot()
    const eventsBeforeCombined = storeEvents.length
    usersModel.updateOnMsgUserSetSettings({
      getUserSettings: () => UserSettings.fromJson({
        isShowGridBorder: false,
        coBgmSettings: [],
        opacitySettings: { unitOpacity: 50 },
      }),
    })
    assert.equal(storeEvents.length, eventsBeforeCombined + 1)
    const afterCombinedSettings = authUserStore.getSnapshot()
    assert.equal(afterCombinedSettings.auth, beforeCombinedSettings.auth)
    assert.equal(afterCombinedSettings.profile, beforeCombinedSettings.profile)
    assert.equal(afterCombinedSettings.privileges, beforeCombinedSettings.privileges)
    assert.equal(afterCombinedSettings.settings.isShowGridBorder, false)
    assert.equal(afterCombinedSettings.settings.opacitySettings.unitOpacity, 50)
    assert.equal(eventSnapshots.length, 2)
    assert.equal(eventSnapshots[0].event, 'UserSettingsOpacitySettingsChanged')
    assert.equal(eventSnapshots[0].snap, afterCombinedSettings)
    assert.equal(eventSnapshots[1].event, 'UserSettingsIsShowGridBorderChanged')
    assert.equal(eventSnapshots[1].snap, afterCombinedSettings)

    // Scalar-only updateOnMsgUserSetSettings (no opacitySettings).
    const beforeScalarSettings = authUserStore.getSnapshot()
    usersModel.updateOnMsgUserSetSettings({
      getUserSettings: () => UserSettings.fromJson({
        isAutoScrollMap: false,
        coBgmSettings: [],
      }),
    })
    const afterScalarSettings = authUserStore.getSnapshot()
    assert.equal(afterScalarSettings.revision, beforeScalarSettings.revision + 1)
    assert.equal(afterScalarSettings.settings.isAutoScrollMap, false)
    assert.equal(afterScalarSettings.settings.opacitySettings, beforeScalarSettings.settings.opacitySettings)

    // setSelfSettingsOpacitySettings, mapEditorAutoSaveTime, sceneBgmSettings.
    const beforeDirectOpacity = authUserStore.getSnapshot()
    eventSnapshots.length = 0
    usersModel.setSelfSettingsOpacitySettings(UserOpacitySettings.fromJson({
      tileBaseOpacity: 100,
      tileDecorationOpacity: 100,
      tileObjectOpacity: 100,
      unitOpacity: 100,
    }))
    assert.equal(authUserStore.getSnapshot().revision, beforeDirectOpacity.revision + 1)
    assert.equal(eventSnapshots[0].snap, authUserStore.getSnapshot())

    const beforeAutoSave = authUserStore.getSnapshot()
    usersModel.updateOnMsgUserSetMapEditorAutoSaveTime({ getTime: () => 45 })
    assert.equal(authUserStore.getSnapshot().revision, beforeAutoSave.revision + 1)
    assert.equal(authUserStore.getSnapshot().settings.mapEditorAutoSaveTime, 45)
    assert.equal(authUserStore.getSnapshot().profile, beforeAutoSave.profile)

    const beforeBgm = authUserStore.getSnapshot()
    usersModel.updateOnMsgUserSetSceneBgmSettings({
      getSceneBgmSettings: () => SceneBgmSettings.fromJson({ lobbyBgmCode: 10002, mapEditorBgmCode: 10102 }),
    })
    assert.equal(authUserStore.getSnapshot().revision, beforeBgm.revision + 1)
    assert.equal(authUserStore.getSnapshot().settings.lobbyBgmCode, 10002)
    assert.equal(authUserStore.getSnapshot().settings.mapEditorBgmCode, 10102)

    // 6. Relations slice updates mutate only relations (and no-ops do not bump revision).
    const beforeFollow = authUserStore.getSnapshot()
    usersModel.updateOnMsgUserSetRelation({ getTargetUserId: () => 2002, getIsFollowing: () => true, getIsBlocking: () => false })
    const afterFollow = authUserStore.getSnapshot()
    assert.equal(afterFollow.revision, beforeFollow.revision + 1)
    assert.equal(afterFollow.auth, beforeFollow.auth)
    assert.equal(afterFollow.profile, beforeFollow.profile)
    assert.equal(afterFollow.privileges, beforeFollow.privileges)
    assert.equal(afterFollow.settings, beforeFollow.settings)
    assert.notEqual(afterFollow.relations, beforeFollow.relations)
    assert.deepEqual(toPlain(afterFollow.relations), {
      followingUserIdArray: [2002],
      blockingUserIdArray: [],
      favoriteReplayIdArray: [5],
    })
    assert.equal(afterFollow.relations.favoriteReplayIdArray, beforeFollow.relations.favoriteReplayIdArray)
    assert.equal(afterFollow.relations.blockingUserIdArray, beforeFollow.relations.blockingUserIdArray)

    // No-op relation update does not bump revision.
    usersModel.updateOnMsgUserSetRelation({ getTargetUserId: () => 2002, getIsFollowing: () => true, getIsBlocking: () => false })
    assert.equal(authUserStore.getSnapshot(), afterFollow)

    // Favorite replay add/delete updates only relations.favoriteReplayIdArray.
    usersModel.updateOnMsgUserModifyFavoriteReplayIdArray({ getAddIdArray: () => [9], getDeleteIdArray: () => [] })
    const afterFavAdd = authUserStore.getSnapshot()
    assert.equal(afterFavAdd.revision, afterFollow.revision + 1)
    assert.equal(afterFavAdd.auth, afterFollow.auth)
    assert.equal(afterFavAdd.profile, afterFollow.profile)
    assert.equal(afterFavAdd.privileges, afterFollow.privileges)
    assert.equal(afterFavAdd.settings, afterFollow.settings)
    assert.equal(afterFavAdd.relations.followingUserIdArray, afterFollow.relations.followingUserIdArray)
    assert.equal(afterFavAdd.relations.blockingUserIdArray, afterFollow.relations.blockingUserIdArray)
    assert.deepEqual(toPlain(afterFavAdd.relations.favoriteReplayIdArray), [5, 9])

    usersModel.updateOnMsgUserModifyFavoriteReplayIdArray({ getAddIdArray: () => [], getDeleteIdArray: () => [5] })
    const afterFavDel = authUserStore.getSnapshot()
    assert.equal(afterFavDel.revision, afterFavAdd.revision + 1)
    assert.deepEqual(toPlain(afterFavDel.relations.favoriteReplayIdArray), [9])

    // CoBgmSettings mutations update only settings (preserving bgmCodeArray order, zero forceBumpRevision).
    const beforeCoBgmAdd = authUserStore.getSnapshot()
    usersModel.updateOnMsgUserSetCoBgmSettings({ getCoCategoryId: () => 2, getBgmCodeArray: () => [9, 7] })
    const afterCoBgmAdd = authUserStore.getSnapshot()
    assertNoProtoInstances(afterCoBgmAdd, ProtoSchemaBase)
    assert.equal(afterCoBgmAdd.revision, beforeCoBgmAdd.revision + 1)
    assert.equal(afterCoBgmAdd.auth, beforeCoBgmAdd.auth)
    assert.equal(afterCoBgmAdd.profile, beforeCoBgmAdd.profile)
    assert.equal(afterCoBgmAdd.privileges, beforeCoBgmAdd.privileges)
    assert.equal(afterCoBgmAdd.relations, beforeCoBgmAdd.relations)
    assert.equal(afterCoBgmAdd.records, beforeCoBgmAdd.records)
    assert.notEqual(afterCoBgmAdd.settings, beforeCoBgmAdd.settings)
    assert.deepEqual(toPlain(afterCoBgmAdd.settings.coBgmSettings), [
      { coCategoryId: 1, bgmCodeArray: [300, 50] },
      { coCategoryId: 2, bgmCodeArray: [9, 7] },
      { coCategoryId: 3, bgmCodeArray: [200, 100] },
    ])

    // No-op repeat CoBgmSettings update does not bump revision.
    usersModel.updateOnMsgUserSetCoBgmSettings({ getCoCategoryId: () => 2, getBgmCodeArray: () => [9, 7] })
    assert.equal(authUserStore.getSnapshot(), afterCoBgmAdd)

    // Removing a CoBgmSettings entry updates only settings.
    usersModel.updateOnMsgUserSetCoBgmSettings({ getCoCategoryId: () => 2, getBgmCodeArray: () => null })
    const afterCoBgmRemove = authUserStore.getSnapshot()
    assert.equal(afterCoBgmRemove.revision, afterCoBgmAdd.revision + 1)
    assert.equal(afterCoBgmRemove.records, afterCoBgmAdd.records)
    assert.deepEqual(toPlain(afterCoBgmRemove.settings.coBgmSettings), [
      { coCategoryId: 1, bgmCodeArray: [300, 50] },
      { coCategoryId: 3, bgmCodeArray: [200, 100] },
    ])

    // MapRating mutations update only records.mapRatings (zero forceBumpRevision).
    const beforeRating = authUserStore.getSnapshot()
    usersModel.updateOnMsgUserSetMapRating({ getNormalMapId: () => 15, getRating: () => 3 })
    const afterRatingAdd = authUserStore.getSnapshot()
    assertNoProtoInstances(afterRatingAdd, ProtoSchemaBase)
    assert.equal(afterRatingAdd.revision, beforeRating.revision + 1)
    assert.equal(afterRatingAdd.auth, beforeRating.auth)
    assert.equal(afterRatingAdd.profile, beforeRating.profile)
    assert.equal(afterRatingAdd.privileges, beforeRating.privileges)
    assert.equal(afterRatingAdd.settings, beforeRating.settings)
    assert.equal(afterRatingAdd.relations, beforeRating.relations)
    assert.notEqual(afterRatingAdd.records, beforeRating.records)
    assert.equal(afterRatingAdd.records.cawHighScores, beforeRating.records.cawHighScores)
    assert.deepEqual(toPlain(afterRatingAdd.records.mapRatings), [
      { normalMapId: 10, rating: 5 },
      { normalMapId: 15, rating: 3 },
      { normalMapId: 20, rating: 4 },
    ])

    usersModel.updateOnMsgUserSetMapRating({ getNormalMapId: () => 10, getRating: () => 2 })
    const afterRatingUpdate = authUserStore.getSnapshot()
    assert.equal(afterRatingUpdate.revision, afterRatingAdd.revision + 1)
    assert.equal(afterRatingUpdate.records.cawHighScores, afterRatingAdd.records.cawHighScores)
    assert.deepEqual(toPlain(afterRatingUpdate.records.mapRatings), [
      { normalMapId: 10, rating: 2 },
      { normalMapId: 15, rating: 3 },
      { normalMapId: 20, rating: 4 },
    ])

    // No-op repeat MapRating update does not bump revision.
    usersModel.updateOnMsgUserSetMapRating({ getNormalMapId: () => 10, getRating: () => 2 })
    assert.equal(authUserStore.getSnapshot(), afterRatingUpdate)

    // CampaignValidateWar & CampaignGetScore update only records.cawHighScores (zero forceBumpRevision).
    const beforeCaw = authUserStore.getSnapshot()
    usersModel.updateOnMsgCampaignValidateWar({ getConfigVersion: () => '1', getCampaignId: () => 1, getCampaignMapId: () => 2, getCampaignMapRevision: () => 1 })
    const afterCawValidate = authUserStore.getSnapshot()
    assertNoProtoInstances(afterCawValidate, ProtoSchemaBase)
    assert.equal(afterCawValidate.revision, beforeCaw.revision + 1)
    assert.equal(afterCawValidate.auth, beforeCaw.auth)
    assert.equal(afterCawValidate.profile, beforeCaw.profile)
    assert.equal(afterCawValidate.privileges, beforeCaw.privileges)
    assert.equal(afterCawValidate.settings, beforeCaw.settings)
    assert.equal(afterCawValidate.relations, beforeCaw.relations)
    assert.equal(afterCawValidate.records.mapRatings, beforeCaw.records.mapRatings)
    assert.deepEqual(toPlain(afterCawValidate.records.cawHighScores), [
      { campaignId: 1, campaignMapId: 2, campaignMapRevision: 1, configVersion: '1', highScore: null },
      { campaignId: 1, campaignMapId: 3, campaignMapRevision: 1, configVersion: '1', highScore: 250 },
    ])

    usersModel.updateOnMsgCampaignGetScore({ getConfigVersion: () => '1', getCampaignId: () => 1, getCampaignMapId: () => 2, getCampaignMapRevision: () => 1, getHighScore: () => 300 })
    const afterCawScore = authUserStore.getSnapshot()
    assert.equal(afterCawScore.revision, afterCawValidate.revision + 1)
    assert.equal(afterCawScore.records.mapRatings, afterCawValidate.records.mapRatings)
    assert.deepEqual(toPlain(afterCawScore.records.cawHighScores), [
      { campaignId: 1, campaignMapId: 2, campaignMapRevision: 1, configVersion: '1', highScore: 300 },
      { campaignId: 1, campaignMapId: 3, campaignMapRevision: 1, configVersion: '1', highScore: 250 },
    ])

    // Lower score does not overwrite highScore or bump revision.
    usersModel.updateOnMsgCampaignGetScore({ getConfigVersion: () => '1', getCampaignId: () => 1, getCampaignMapId: () => 2, getCampaignMapRevision: () => 1, getHighScore: () => 100 })
    assert.equal(authUserStore.getSnapshot(), afterCawScore)

    // 7. Trilogy texture override forces V1 on silent login, and silent login + complete account are each atomic.
    win.GAME_VERSION = 'Trilogy'
    const silentInfo = UserSelfInfo.fromJson({
      userId: 2001,
      nickname: 'Guest',
      isSilentAccount: true,
      userComplexInfo: {
        userMapRatingArray: [],
        watchDstMpwIdArray: [],
        favoriteReplayIdArray: [],
        userSettings: {
          unitAndTileTextureVersion: 0,
          coBgmSettings: [],
        },
      },
    })
    const eventsBeforeSilent = storeEvents.length
    usersModel.updateOnMsgUserSilentLogin({
      getUserSelfInfo: () => silentInfo,
      getSilentToken: () => 'silent-tok',
    })
    assert.equal(storeEvents.length, eventsBeforeSilent + 1)
    const silentSnap = authUserStore.getSnapshot()
    assert.equal(silentSnap.auth.isLoggedIn, true)
    assert.equal(silentSnap.auth.account, null)
    assert.equal(silentSnap.auth.isSilentAccount, true)
    assert.equal(silentSnap.settings.textureVersion, 1)
    assert.deepEqual(toPlain(silentSnap.profile.ownMedalArray), [])
    assert.deepEqual(toPlain(silentSnap.settings.coBgmSettings), [])
    assert.deepEqual(toPlain(silentSnap.records), {
      mapRatings: [],
      cawHighScores: [],
      canRegisterAutoTourney: false,
    })
    win.GAME_VERSION = 'Test'

    const eventsBeforeComplete = storeEvents.length
    usersModel.updateOnMsgUserCompleteAccount({
      getAccount: () => 'full-user',
      getNickname: () => 'FullName',
    })
    assert.equal(storeEvents.length, eventsBeforeComplete + 1)
    const completeSnap = authUserStore.getSnapshot()
    assert.equal(completeSnap.auth.isSilentAccount, false)
    assert.equal(completeSnap.auth.account, 'full-user')
    assert.equal(completeSnap.profile.nickname, 'FullName')

    // 8. Disconnect aborts all 3 user accessors (via DomainReadModelRegistry) and marks isLoggedIn=false; subsequent calls re-request.
    const pub1 = usersModel.getUserPublicInfo(77)
    const brief1 = usersModel.getUserBriefInfo(77)
    const online1 = usersModel.getUserOnlineState(77)
    await Promise.resolve()
    assert.equal(publicInfoReqCount, 1)
    assert.equal(briefInfoReqCount, 1)
    assert.equal(onlineStateReqCount, 1)

    let settledBeforeDisconnect = false
    Promise.all([pub1, brief1, online1]).then(() => { settledBeforeDisconnect = true })
    await Promise.resolve()
    assert.equal(settledBeforeDisconnect, false)

    dispatcher.dispatch('NetworkDisconnected')
    registry.handleNetworkDisconnected()
    const resultsAfterDisconnect = await Promise.all([pub1, brief1, online1])
    assert.deepEqual(resultsAfterDisconnect, [null, null, null])
    assert.equal(authUserStore.getSnapshot().auth.isLoggedIn, false)

    // Subsequent calls issue fresh requests (not stuck on old pending promises).
    const pub2 = usersModel.getUserPublicInfo(77)
    const brief2 = usersModel.getUserBriefInfo(77)
    const online2 = usersModel.getUserOnlineState(77)
    await Promise.resolve()
    assert.equal(publicInfoReqCount, 2)
    assert.equal(briefInfoReqCount, 2)
    assert.equal(onlineStateReqCount, 2)

    // 9. updateOnMsgUserLogout + registry.handleUserLogout aborts pending accessors, keeps loaded public data, and resets AuthUserStore.
    const loadedPublic = { getNickname: () => 'LoadedPub' }
    const loadedBrief = { getNickname: () => 'LoadedBrief' }
    usersModel.updateOnMsgUserGetPublicInfo({ getUserId: () => 88, getUserPublicInfo: () => loadedPublic })
    usersModel.updateOnMsgUserGetBriefInfo({ getUserId: () => 88, getUserBriefInfo: () => loadedBrief })
    usersModel.updateOnMsgUserGetOnlineState({ getUserId: () => 88, getIsOnline: () => true, getLastActivityTime: () => 1234 })
    assert.equal(usersModel.checkHasUserPublicInfo(88), true)
    assert.equal(Object.isFrozen(usersModel.UserOnlineStateResource.getSnapshot(88).data), true)

    const eventsBeforeLogout = storeEvents.length
    usersModel.updateOnMsgUserLogout()
    registry.handleUserLogout()
    assert.equal(storeEvents.length, eventsBeforeLogout + 1)
    const resultsAfterLogout = await Promise.all([pub2, brief2, online2])
    assert.deepEqual(resultsAfterLogout, [null, null, null])
    assert.equal(usersModel.UserPublicInfoResource.getSnapshot(88).status, 'ready')
    assert.equal(usersModel.UserBriefInfoResource.getSnapshot(88).status, 'ready')
    assert.equal(usersModel.UserOnlineStateResource.getSnapshot(88).status, 'ready')
    const loggedOut = authUserStore.getSnapshot()
    assert.equal(loggedOut.auth.isLoggedIn, false)
    assert.equal(loggedOut.auth.userId, null)
    assert.equal(loggedOut.auth.account, null)
    assert.equal(loggedOut.profile.nickname, null)
    assert.deepEqual(toPlain(loggedOut.profile.ownMedalArray), [])
    assert.equal(loggedOut.privileges.canLogin, false)
    assert.equal(loggedOut.privileges.canChat, false)
    assert.equal(loggedOut.privileges.isAdmin, false)
    assert.equal(loggedOut.settings.opacitySettings, null)
    assert.deepEqual(toPlain(loggedOut.settings.coBgmSettings), [])
    assert.deepEqual(toPlain(loggedOut.relations), {
      followingUserIdArray: [],
      blockingUserIdArray: [],
      favoriteReplayIdArray: [],
    })
    assert.deepEqual(toPlain(loggedOut.records), {
      mapRatings: [],
      cawHighScores: [],
      canRegisterAutoTourney: false,
    })

    // RPC error results forward error codes into resource snapshots immediately (no retries for non-0001 errors).
    const pPubErr = usersModel.getUserPublicInfo(91)
    const pBriefErr = usersModel.getUserBriefInfo(91)
    const pOnlineErr = usersModel.getUserOnlineState(91)
    assert.deepEqual(await Promise.all([pPubErr, pBriefErr, pOnlineErr]), [null, null, null])
    assert.equal(usersModel.UserPublicInfoResource.getSnapshot(91).error?.errorCode, 401)
    assert.equal(usersModel.UserBriefInfoResource.getSnapshot(91).error?.errorCode, 402)
    assert.equal(usersModel.UserOnlineStateResource.getSnapshot(91).error?.errorCode, 403)

    // resetAllForTest clears public user resources.
    registry.resetAllForTest()
    assert.equal(usersModel.UserPublicInfoResource.getSnapshot(88).status, 'idle')
    assert.equal(usersModel.UserBriefInfoResource.getSnapshot(88).status, 'idle')
    assert.equal(usersModel.UserOnlineStateResource.getSnapshot(88).status, 'idle')
    assert.equal(usersModel.checkHasUserPublicInfo(88), false)

    // 10. Direct MsgUserLogout notification sets isLoggedIn=false.
    usersModel.updateOnMsgUserLogin({ getUserSelfInfo: () => silentInfo })
    assert.equal(authUserStore.getSnapshot().auth.isLoggedIn, true)
    dispatcher.dispatch('MsgUserLogout', { msg: { getReason: () => 0 } })
    assert.equal(authUserStore.getSnapshot().auth.isLoggedIn, false)

    // 11. Active session token lifecycle (no selfPassword).
    assert.equal('setSelfPassword' in usersModel, false)
    assert.equal('getSelfPassword' in usersModel, false)
    savedSessionToken = null
    savedSessionAccount = null
    rememberSession = true
    usersModel.updateOnMsgUserLogin({
      getUserSelfInfo: () => selfInfo,
      getSessionToken: () => 'tok-login-1',
      getSessionExpireTime: () => 5000,
    }, true)
    assert.equal(usersModel.getActiveSessionToken(), 'tok-login-1')
    assert.equal(usersModel.getActiveSessionExpireTime(), 5000)
    assert.equal(usersModel.getActiveSessionIsPersistent(), true)

    // Disconnect preserves active session for reconnect.
    dispatcher.dispatch('NetworkDisconnected')
    assert.equal(usersModel.getIsLoggedIn(), false)
    assert.equal(usersModel.getActiveSessionToken(), 'tok-login-1')

    // Token login refreshes expiry & restores logged-in state.
    usersModel.updateOnMsgUserLoginBySessionToken({
      getUserSelfInfo: () => selfInfo,
      getSessionExpireTime: () => 9000,
    })
    assert.equal(usersModel.getIsLoggedIn(), true)
    assert.equal(usersModel.getActiveSessionToken(), 'tok-login-1')
    assert.equal(usersModel.getActiveSessionExpireTime(), 9000)

    // Change password updates active and persisted session token when persistent + remember.
    usersModel.setSelfAccount('player1')
    usersModel.updateOnMsgUserSetPassword({
      getSessionToken: () => 'tok-pwd-2',
      getSessionExpireTime: () => 12000,
    })
    assert.equal(usersModel.getActiveSessionToken(), 'tok-pwd-2')
    assert.equal(savedSessionToken, 'tok-pwd-2')
    assert.equal(savedSessionAccount, 'player1')

    // Complete account updates active and persisted session token as persistent.
    usersModel.updateOnMsgUserCompleteAccount({
      getAccount: () => 'promoted1',
      getNickname: () => 'Promoted',
      getSessionToken: () => 'tok-comp-3',
      getSessionExpireTime: () => 15000,
    })
    assert.equal(usersModel.getActiveSessionToken(), 'tok-comp-3')
    assert.equal(usersModel.getActiveSessionIsPersistent(), true)
    assert.equal(savedSessionToken, 'tok-comp-3')
    assert.equal(savedSessionAccount, 'promoted1')

    // Logout clears active session.
    usersModel.updateOnMsgUserLogout()
    assert.equal(usersModel.getActiveSessionToken(), null)
    assert.equal(usersModel.getActiveSessionExpireTime(), null)
    assert.equal(usersModel.getActiveSessionIsPersistent(), false)
  } finally {
    unsubStore()
    dispatcher.removeEventListener('UserSettingsOpacitySettingsChanged', onOpacityChanged)
    dispatcher.removeEventListener('UserSettingsIsShowGridBorderChanged', onGridBorderChanged)
  }
})

test('Users_Model immutably patches cached UserPublicInfoResource and UserBriefInfoResource across all 5 writeback points without extra RPCs', async () => {
  const load = await loadInternalModules()
  const { UserSelfInfo } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'User', 'UserSelfInfo.ts'))
  const { UserPublicInfo } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'User', 'UserPublicInfo.ts'))
  const { UserBriefInfo } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'User', 'UserBriefInfo.ts'))
  const { UserMapRating } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'User', 'UserMapRating.ts'))
  const { UserOpacitySettings } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'User', 'UserOpacitySettings.ts'))
  const { UserPrivilege } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'User', 'UserPrivilege.ts'))
  const { CoBgmSettings } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'User', 'UserSettings', 'CoBgmSettings.ts'))
  const { UserCawStatistics } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'User', 'UserWarStatistics', 'UserCawStatistics.ts'))

  const protoModules = {
    '../proto/schema/CommonProto/User/UserMapRating.ts': { UserMapRating },
    '../proto/schema/CommonProto/User/UserOpacitySettings.ts': { UserOpacitySettings },
    '../proto/schema/CommonProto/User/UserPrivilege.ts': { UserPrivilege },
    '../proto/schema/CommonProto/User/UserSettings/CoBgmSettings.ts': { CoBgmSettings },
    '../proto/schema/CommonProto/User/UserWarStatistics/UserCawStatistics.ts': { UserCawStatistics },
  }

  let publicInfoReqCount = 0
  let briefInfoReqCount = 0
  let onlineStateReqCount = 0
  const win = { GAME_VERSION: 'Test' }
  const internal = {
    Logger: { warn: () => {} },
    Networks_Manager: {
      isConnected: () => true,
      RpcError: class MockRpcError extends Error {},
      mapRpcResult: (res, map) => (res.ok ? { ok: true, data: map(res.data) } : res),
    },
    Utils_ServerErrorCode: {
      ServerErrorCode: { Common_RequestTooFrequent_0001: 3 },
    },
    AutoTourneys_Constants: { Common: { PlayersCountUnneutral: 2 } },
    Chat_Gateway: { reqGetAllMessages: () => {}, reqGetAllReadProgressList: () => {} },
    Common_Model_CommonModel: { updateOnUnitAndTileTextureVersionChanged: () => {} },
    UiBridges_AppUiBridge: { showToastLang: () => {} },
    Graphics_Constants: { TextureResolutionId: { Dor: 1, Trilogy: 2 }, TextureVersionId: { V0: 0, V1: 1 } },
    Sounds_Constants: { BgmSfxCode: { Lobby: 10000, MapEditor: 10100 } },
    Users_Constants: {
      LogoutTypeId: {
        SelfRequest: 0, LoginCollision: 1, NetworkFailure: 2,
        AccountBanned: 3, PasswordChanged: 4, AccountCompleted: 5, SessionRevoked: 6,
      },
    },
    Lang_TextType: { TextType: { A0005: 5, A0006: 6, A0013: 13, A1075: 1075, A1076: 1076, A1077: 1077, A1078: 1078 } },
    Utils_ClientErrorCode: { ClientErrorCode: { UserModel_UpdateOnMsgUserSetAvatarId_00: 1 } },
    WarTypes_Constants: { WarTypeId: { MrwFog: 0, MrwStd: 1 } },
    Helpers_Compatibility: { setDocumentTitle: () => {} },
    LocalData_Storage: {
      setSilentLoginToken: () => {},
      setAccount: () => {},
      clearSilentLoginToken: () => {},
      getIsRememberSession: () => false,
      setSavedSessionToken: () => {},
      setSavedSessionAccount: () => {},
      getSavedSessionAccount: () => null,
    },
    Timer_TimerModel: { getServerTimestamp: () => 2000 },
    Users_Proxy: {
      reqUserGetPublicInfoArray: () => {
        ++publicInfoReqCount
        return Promise.resolve({ ok: true, data: { getInfoArray: () => [] } })
      },
      reqUserGetBriefInfoArray: () => {
        ++briefInfoReqCount
        return Promise.resolve({ ok: true, data: { getInfoArray: () => [] } })
      },
      reqUserGetOnlineStateArray: () => {
        ++onlineStateReqCount
        return Promise.resolve({ ok: true, data: { getInfoArray: () => [] } })
      },
    },
  }

  const runTsModule = relPath => {
    const compiled = ts.transpileModule(
      readFileSync(path.join(srcDir, relPath), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.CommonJS } },
    ).outputText
    const exportsObj = {}
    const ctx = {
      console,
      window: win,
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      exports: exportsObj,
      require(specifier) {
        if (specifier === '../internal.ts') return internal
        if (Object.prototype.hasOwnProperty.call(protoModules, specifier)) {
          return protoModules[specifier]
        }
        throw new Error(`Unexpected require in isolated Users_Model cache patch test: ${specifier}`)
      },
    }
    vm.runInNewContext(compiled, ctx)
    return exportsObj
  }

  internal.Helpers_Misc = runTsModule('helpers/Misc.ts')
  internal.Numbers_Constants = runTsModule('numbers/Constants.ts')
  internal.Helpers_Collection = runTsModule('helpers/Collection.ts')
  internal.AuxiliaryTypes_ExternalStore = runTsModule('auxiliaryTypes/ExternalStore.ts')
  internal.AuxiliaryTypes_CachedDataAccessor = runTsModule('auxiliaryTypes/CachedDataAccessor.ts')
  internal.AuxiliaryTypes_ReadResource = runTsModule('auxiliaryTypes/ReadResource.ts')
  internal.AppSessions_DomainReadModelRegistry = runTsModule('appSessions/DomainReadModelRegistry.ts')
  internal.Notifications_Dispatcher = runTsModule('notifications/Dispatcher.ts')
  internal.GameVersions_Constants = runTsModule('gameVersions/Constants.ts')
  internal.Helpers_AppEnv = runTsModule('helpers/AppEnv.ts')
  internal.GameVersions_Utils = runTsModule('gameVersions/Utils.ts')
  internal.AppSessions_AuthUserStore = runTsModule('appSessions/AuthUserStore.ts')
  const usersModel = runTsModule('users/Model.ts')
  const authUserStore = internal.AppSessions_AuthUserStore

  const SELF_ID = 1001
  const OTHER_ID = 2002
  const UNCACHED_SELF_ID = 3003
  const UNCACHED_OTHER_ID = 4004

  const selfInfo = UserSelfInfo.fromJson({
    userId: SELF_ID,
    nickname: 'OldNick',
    isSilentAccount: true,
    userComplexInfo: {
      avatarId: 5,
      userMapRatingArray: [],
      watchDstMpwIdArray: [],
      favoriteReplayIdArray: [],
      userPrivilege: { canLogin: true, canChat: true, isAdmin: true },
      userMedalInfo: { showMedalIdArray: [1, 2], ownMedalArray: [] },
      userSettings: { coBgmSettings: [] },
    },
  })
  usersModel.updateOnMsgUserLogin({ getUserSelfInfo: () => selfInfo })

  const initialSelfPub = UserPublicInfo.fromJson({
    userId: SELF_ID,
    nickname: 'OldNick',
    loginCount: 9,
    avatarId: 5,
    userPrivilege: { canLogin: true, canChat: true, isAdmin: true },
    userMrwRankInfoArray: [],
    userMpwStatisticsArray: [],
    showMedalIdArray: [1, 2],
  })
  const initialSelfBrief = UserBriefInfo.fromJson({
    userId: SELF_ID,
    nickname: 'OldNick',
    avatarId: 5,
    showMedalIdArray: [1, 2],
  })
  const initialOtherPub = UserPublicInfo.fromJson({
    userId: OTHER_ID,
    nickname: 'Other',
    loginCount: 3,
    avatarId: 11,
    userPrivilege: { canLogin: true, canChat: true, isChatManager: false },
    userMrwRankInfoArray: [],
    userMpwStatisticsArray: [],
    showMedalIdArray: [4],
  })
  const initialOtherBrief = UserBriefInfo.fromJson({
    userId: OTHER_ID,
    nickname: 'Other',
    avatarId: 11,
    showMedalIdArray: [4],
  })

  usersModel.updateOnMsgUserGetPublicInfo({ getUserId: () => SELF_ID, getUserPublicInfo: () => initialSelfPub })
  usersModel.updateOnMsgUserGetBriefInfo({ getUserId: () => SELF_ID, getUserBriefInfo: () => initialSelfBrief })
  usersModel.updateOnMsgUserGetPublicInfo({ getUserId: () => OTHER_ID, getUserPublicInfo: () => initialOtherPub })
  usersModel.updateOnMsgUserGetBriefInfo({ getUserId: () => OTHER_ID, getUserBriefInfo: () => initialOtherBrief })

  let selfPubNotifies = 0
  let selfBriefNotifies = 0
  let otherPubNotifies = 0
  let otherBriefNotifies = 0
  const unsubs = [
    usersModel.UserPublicInfoResource.subscribe(SELF_ID, () => { ++selfPubNotifies }),
    usersModel.UserBriefInfoResource.subscribe(SELF_ID, () => { ++selfBriefNotifies }),
    usersModel.UserPublicInfoResource.subscribe(OTHER_ID, () => { ++otherPubNotifies }),
    usersModel.UserBriefInfoResource.subscribe(OTHER_ID, () => { ++otherBriefNotifies }),
  ]

  try {
    // 1. SetNickname
    const pubBeforeNick = usersModel.UserPublicInfoResource.getSnapshot(SELF_ID).data
    const briefBeforeNick = usersModel.UserBriefInfoResource.getSnapshot(SELF_ID).data
    usersModel.updateOnMsgUserSetNickname({ getNickname: () => 'NewNick' })
    const pubAfterNick = usersModel.UserPublicInfoResource.getSnapshot(SELF_ID).data
    const briefAfterNick = usersModel.UserBriefInfoResource.getSnapshot(SELF_ID).data
    assert.notEqual(pubAfterNick, pubBeforeNick)
    assert.equal(pubBeforeNick.getNickname(), 'OldNick')
    assert.equal(pubAfterNick.getNickname(), 'NewNick')
    assert.equal(pubAfterNick.getAvatarId(), 5)
    assert.equal(pubAfterNick.getLoginCount(), 9)
    assert.deepEqual(Array.from(pubAfterNick.getShowMedalIdArray()), [1, 2])
    assert.equal(pubAfterNick.getUserPrivilege()?.getIsAdmin(), true)
    assert.notEqual(briefAfterNick, briefBeforeNick)
    assert.equal(briefBeforeNick.getNickname(), 'OldNick')
    assert.equal(briefAfterNick.getNickname(), 'NewNick')
    assert.equal(briefAfterNick.getAvatarId(), 5)
    assert.deepEqual(Array.from(briefAfterNick.getShowMedalIdArray()), [1, 2])
    assert.equal(selfPubNotifies, 1)
    assert.equal(selfBriefNotifies, 1)

    // 2. SetAvatarId
    const pubBeforeAvatar = usersModel.UserPublicInfoResource.getSnapshot(SELF_ID).data
    const briefBeforeAvatar = usersModel.UserBriefInfoResource.getSnapshot(SELF_ID).data
    usersModel.updateOnMsgUserSetAvatarId({ getAvatarId: () => 22 })
    const pubAfterAvatar = usersModel.UserPublicInfoResource.getSnapshot(SELF_ID).data
    const briefAfterAvatar = usersModel.UserBriefInfoResource.getSnapshot(SELF_ID).data
    assert.notEqual(pubAfterAvatar, pubBeforeAvatar)
    assert.equal(pubBeforeAvatar.getAvatarId(), 5)
    assert.equal(pubAfterAvatar.getAvatarId(), 22)
    assert.equal(pubAfterAvatar.getNickname(), 'NewNick')
    assert.notEqual(briefAfterAvatar, briefBeforeAvatar)
    assert.equal(briefBeforeAvatar.getAvatarId(), 5)
    assert.equal(briefAfterAvatar.getAvatarId(), 22)
    assert.equal(briefAfterAvatar.getNickname(), 'NewNick')
    assert.equal(selfPubNotifies, 2)
    assert.equal(selfBriefNotifies, 2)

    // 3. SetShowMedalIdArray (copies array so caller mutation does not leak)
    const pubBeforeMedals = usersModel.UserPublicInfoResource.getSnapshot(SELF_ID).data
    const briefBeforeMedals = usersModel.UserBriefInfoResource.getSnapshot(SELF_ID).data
    const incomingMedals = [7, 8, 9]
    usersModel.updateOnMsgUserSetShowMedalIdArray({ getShowMedalIdArray: () => incomingMedals })
    incomingMedals.push(999)
    const pubAfterMedals = usersModel.UserPublicInfoResource.getSnapshot(SELF_ID).data
    const briefAfterMedals = usersModel.UserBriefInfoResource.getSnapshot(SELF_ID).data
    assert.notEqual(pubAfterMedals, pubBeforeMedals)
    assert.deepEqual(Array.from(pubBeforeMedals.getShowMedalIdArray()), [1, 2])
    assert.deepEqual(Array.from(pubAfterMedals.getShowMedalIdArray()), [7, 8, 9])
    assert.notEqual(briefAfterMedals, briefBeforeMedals)
    assert.deepEqual(Array.from(briefBeforeMedals.getShowMedalIdArray()), [1, 2])
    assert.deepEqual(Array.from(briefAfterMedals.getShowMedalIdArray()), [7, 8, 9])
    assert.equal(selfPubNotifies, 3)
    assert.equal(selfBriefNotifies, 3)

    // 4. CompleteAccount (with nickname patches; without nickname does not bump cached resources)
    usersModel.updateOnMsgUserCompleteAccount({ getAccount: () => 'promoted-empty', getNickname: () => null })
    assert.equal(selfPubNotifies, 3)
    assert.equal(selfBriefNotifies, 3)

    const pubBeforeComplete = usersModel.UserPublicInfoResource.getSnapshot(SELF_ID).data
    const briefBeforeComplete = usersModel.UserBriefInfoResource.getSnapshot(SELF_ID).data
    usersModel.updateOnMsgUserCompleteAccount({ getAccount: () => 'promoted', getNickname: () => 'PromotedNick' })
    const pubAfterComplete = usersModel.UserPublicInfoResource.getSnapshot(SELF_ID).data
    const briefAfterComplete = usersModel.UserBriefInfoResource.getSnapshot(SELF_ID).data
    assert.notEqual(pubAfterComplete, pubBeforeComplete)
    assert.equal(pubBeforeComplete.getNickname(), 'NewNick')
    assert.equal(pubAfterComplete.getNickname(), 'PromotedNick')
    assert.notEqual(briefAfterComplete, briefBeforeComplete)
    assert.equal(briefBeforeComplete.getNickname(), 'NewNick')
    assert.equal(briefAfterComplete.getNickname(), 'PromotedNick')
    assert.equal(selfPubNotifies, 4)
    assert.equal(selfBriefNotifies, 4)

    // 5a. GmSetUserPrivilege on self clones privilege and leaves UserBriefInfo untouched.
    const pubBeforeSelfPriv = usersModel.UserPublicInfoResource.getSnapshot(SELF_ID).data
    const passedSelfPriv = UserPrivilege.fromJson({ canLogin: true, canChat: true, isAdmin: false, isMapCommittee: true, isChatManager: false })
    usersModel.updateOnMsgGmSetUserPrivilege({ getUserId: () => SELF_ID, getUserPrivilege: () => passedSelfPriv })
    passedSelfPriv.setIsChatManager(true)
    const pubAfterSelfPriv = usersModel.UserPublicInfoResource.getSnapshot(SELF_ID).data
    assert.notEqual(pubAfterSelfPriv, pubBeforeSelfPriv)
    assert.equal(pubBeforeSelfPriv.getUserPrivilege()?.getIsAdmin(), true)
    assert.equal(pubAfterSelfPriv.getUserPrivilege()?.getIsAdmin(), false)
    assert.equal(pubAfterSelfPriv.getUserPrivilege()?.getIsMapCommittee(), true)
    assert.equal(pubAfterSelfPriv.getUserPrivilege()?.getIsChatManager(), false)
    assert.equal(selfPubNotifies, 5)
    assert.equal(selfBriefNotifies, 4)

    // 5b. GmSetUserPrivilege on another cached user patches their UserPublicInfo without changing AuthUserStore.privileges.
    const authBeforeOtherPriv = authUserStore.getSnapshot()
    const pubBeforeOtherPriv = usersModel.UserPublicInfoResource.getSnapshot(OTHER_ID).data
    const passedOtherPriv = UserPrivilege.fromJson({ canLogin: true, canChat: true, isChatManager: true })
    usersModel.updateOnMsgGmSetUserPrivilege({ getUserId: () => OTHER_ID, getUserPrivilege: () => passedOtherPriv })
    passedOtherPriv.setIsAdmin(true)
    const pubAfterOtherPriv = usersModel.UserPublicInfoResource.getSnapshot(OTHER_ID).data
    assert.equal(authUserStore.getSnapshot(), authBeforeOtherPriv)
    assert.notEqual(pubAfterOtherPriv, pubBeforeOtherPriv)
    assert.equal(pubBeforeOtherPriv.getUserPrivilege()?.getIsChatManager(), false)
    assert.equal(pubAfterOtherPriv.getUserPrivilege()?.getIsChatManager(), true)
    assert.equal(pubAfterOtherPriv.getUserPrivilege()?.getIsAdmin(), false)
    assert.equal(otherPubNotifies, 1)
    assert.equal(otherBriefNotifies, 0)

    // Uncached users stay uncached (no fabricated objects, zero RPCs).
    const uncachedSelfInfo = UserSelfInfo.fromJson({
      userId: UNCACHED_SELF_ID,
      nickname: 'Ghost',
      isSilentAccount: true,
      userComplexInfo: {
        avatarId: 1,
        userMapRatingArray: [],
        watchDstMpwIdArray: [],
        favoriteReplayIdArray: [],
        userSettings: { coBgmSettings: [] },
      },
    })
    usersModel.updateOnMsgUserLogin({ getUserSelfInfo: () => uncachedSelfInfo })
    usersModel.updateOnMsgUserSetNickname({ getNickname: () => 'Ghost2' })
    usersModel.updateOnMsgUserSetAvatarId({ getAvatarId: () => 2 })
    usersModel.updateOnMsgUserSetShowMedalIdArray({ getShowMedalIdArray: () => [9] })
    usersModel.updateOnMsgUserCompleteAccount({ getAccount: () => 'ghost-acc', getNickname: () => 'Ghost3' })
    usersModel.updateOnMsgGmSetUserPrivilege({ getUserId: () => UNCACHED_SELF_ID, getUserPrivilege: () => UserPrivilege.fromJson({ isAdmin: true }) })
    usersModel.updateOnMsgGmSetUserPrivilege({ getUserId: () => UNCACHED_OTHER_ID, getUserPrivilege: () => UserPrivilege.fromJson({ isAdmin: true }) })

    assert.equal(usersModel.checkHasUserPublicInfo(UNCACHED_SELF_ID), false)
    assert.equal(usersModel.UserPublicInfoResource.getSnapshot(UNCACHED_SELF_ID).status, 'idle')
    assert.equal(usersModel.UserBriefInfoResource.getSnapshot(UNCACHED_SELF_ID).status, 'idle')
    assert.equal(usersModel.checkHasUserPublicInfo(UNCACHED_OTHER_ID), false)
    assert.equal(usersModel.UserPublicInfoResource.getSnapshot(UNCACHED_OTHER_ID).status, 'idle')
    assert.equal(publicInfoReqCount, 0)
    assert.equal(briefInfoReqCount, 0)
    assert.equal(onlineStateReqCount, 0)

    // Partial-cache independence (only Brief cached).
    const BRIEF_ONLY_ID = 5005
    usersModel.updateOnMsgUserLogin({
      getUserSelfInfo: () => UserSelfInfo.fromJson({
        userId: BRIEF_ONLY_ID,
        nickname: 'BriefOnly',
        isSilentAccount: true,
        userComplexInfo: {
          avatarId: 3,
          userMapRatingArray: [],
          watchDstMpwIdArray: [],
          favoriteReplayIdArray: [],
          userMedalInfo: { showMedalIdArray: [10], ownMedalArray: [] },
          userSettings: { coBgmSettings: [] },
        },
      }),
    })
    const initialBriefOnly = UserBriefInfo.fromJson({
      userId: BRIEF_ONLY_ID,
      nickname: 'BriefOnly',
      avatarId: 3,
      showMedalIdArray: [10],
    })
    usersModel.updateOnMsgUserGetBriefInfo({ getUserId: () => BRIEF_ONLY_ID, getUserBriefInfo: () => initialBriefOnly })
    const briefOnlyBefore = usersModel.UserBriefInfoResource.getSnapshot(BRIEF_ONLY_ID).data
    usersModel.updateOnMsgUserSetNickname({ getNickname: () => 'BriefNick' })
    usersModel.updateOnMsgUserSetAvatarId({ getAvatarId: () => 44 })
    usersModel.updateOnMsgUserSetShowMedalIdArray({ getShowMedalIdArray: () => [11, 12] })
    usersModel.updateOnMsgUserCompleteAccount({ getAccount: () => 'brief-acc', getNickname: () => 'BriefFinal' })
    usersModel.updateOnMsgGmSetUserPrivilege({ getUserId: () => BRIEF_ONLY_ID, getUserPrivilege: () => UserPrivilege.fromJson({ isAdmin: true }) })
    const briefOnlyAfter = usersModel.UserBriefInfoResource.getSnapshot(BRIEF_ONLY_ID).data
    assert.notEqual(briefOnlyAfter, briefOnlyBefore)
    assert.equal(briefOnlyBefore.getNickname(), 'BriefOnly')
    assert.equal(briefOnlyAfter.getNickname(), 'BriefFinal')
    assert.equal(briefOnlyAfter.getAvatarId(), 44)
    assert.deepEqual(Array.from(briefOnlyAfter.getShowMedalIdArray()), [11, 12])
    assert.equal(usersModel.checkHasUserPublicInfo(BRIEF_ONLY_ID), false)
    assert.equal(usersModel.UserPublicInfoResource.getSnapshot(BRIEF_ONLY_ID).status, 'idle')

    // Partial-cache independence (only Public cached).
    const PUBLIC_ONLY_ID = 6006
    usersModel.updateOnMsgUserLogin({
      getUserSelfInfo: () => UserSelfInfo.fromJson({
        userId: PUBLIC_ONLY_ID,
        nickname: 'PublicOnly',
        isSilentAccount: true,
        userComplexInfo: {
          avatarId: 6,
          userMapRatingArray: [],
          watchDstMpwIdArray: [],
          favoriteReplayIdArray: [],
          userPrivilege: { canLogin: true, canChat: true, isAdmin: false },
          userMedalInfo: { showMedalIdArray: [20], ownMedalArray: [] },
          userSettings: { coBgmSettings: [] },
        },
      }),
    })
    const initialPublicOnly = UserPublicInfo.fromJson({
      userId: PUBLIC_ONLY_ID,
      nickname: 'PublicOnly',
      loginCount: 1,
      avatarId: 6,
      userPrivilege: { canLogin: true, canChat: true, isAdmin: false },
      userMrwRankInfoArray: [],
      userMpwStatisticsArray: [],
      showMedalIdArray: [20],
    })
    usersModel.updateOnMsgUserGetPublicInfo({ getUserId: () => PUBLIC_ONLY_ID, getUserPublicInfo: () => initialPublicOnly })
    const publicOnlyBefore = usersModel.UserPublicInfoResource.getSnapshot(PUBLIC_ONLY_ID).data
    usersModel.updateOnMsgUserSetNickname({ getNickname: () => 'PublicNick' })
    usersModel.updateOnMsgUserSetAvatarId({ getAvatarId: () => 55 })
    usersModel.updateOnMsgUserSetShowMedalIdArray({ getShowMedalIdArray: () => [21, 22] })
    usersModel.updateOnMsgUserCompleteAccount({ getAccount: () => 'public-acc', getNickname: () => 'PublicFinal' })
    usersModel.updateOnMsgGmSetUserPrivilege({ getUserId: () => PUBLIC_ONLY_ID, getUserPrivilege: () => UserPrivilege.fromJson({ canLogin: true, canChat: true, isAdmin: true }) })
    const publicOnlyAfter = usersModel.UserPublicInfoResource.getSnapshot(PUBLIC_ONLY_ID).data
    assert.notEqual(publicOnlyAfter, publicOnlyBefore)
    assert.equal(publicOnlyBefore.getNickname(), 'PublicOnly')
    assert.equal(publicOnlyAfter.getNickname(), 'PublicFinal')
    assert.equal(publicOnlyAfter.getAvatarId(), 55)
    assert.deepEqual(Array.from(publicOnlyAfter.getShowMedalIdArray()), [21, 22])
    assert.equal(publicOnlyAfter.getUserPrivilege()?.getIsAdmin(), true)
    assert.equal(usersModel.UserBriefInfoResource.getSnapshot(PUBLIC_ONLY_ID).status, 'idle')

    // Logged-out safety (selfUserId == null / selfInfo == null).
    usersModel.updateOnMsgUserLogout()
    assert.equal(usersModel.getSelfUserId(), undefined)
    usersModel.updateOnMsgUserSetShowMedalIdArray({ getShowMedalIdArray: () => [99] })
    usersModel.updateOnMsgUserCompleteAccount({ getAccount: () => 'nobody', getNickname: () => 'Nobody' })
    assert.equal(publicInfoReqCount, 0)
    assert.equal(briefInfoReqCount, 0)
    assert.equal(onlineStateReqCount, 0)
  } finally {
    for (const unsub of unsubs) {
      unsub()
    }
  }
})
