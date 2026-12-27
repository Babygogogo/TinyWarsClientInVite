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
      discordInfo: null,
      ...overrides.profile,
    },
    privileges: {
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
      ...overrides.settings,
    },
    ...(overrides.relations !== undefined ? { relations: overrides.relations } : {}),
    ...(overrides.forceBumpRevision !== undefined ? { forceBumpRevision: overrides.forceBumpRevision } : {}),
  }
}

function assertNoProtoInstances(snapshot, ProtoSchemaBase) {
  assert.equal(Object.isFrozen(snapshot), true)
  assert.equal(Object.isFrozen(snapshot.auth), true)
  assert.equal(Object.isFrozen(snapshot.profile), true)
  assert.equal(Object.isFrozen(snapshot.profile.showMedalIdArray), true)
  assert.equal(Object.isFrozen(snapshot.privileges), true)
  assert.equal(Object.isFrozen(snapshot.settings), true)
  assert.equal(Object.isFrozen(snapshot.relations), true)
  assert.equal(Object.isFrozen(snapshot.relations.followingUserIdArray), true)
  assert.equal(Object.isFrozen(snapshot.relations.blockingUserIdArray), true)
  assert.equal(Object.isFrozen(snapshot.relations.favoriteReplayIdArray), true)
  assert.equal(snapshot instanceof ProtoSchemaBase, false)
  assert.equal(snapshot.auth instanceof ProtoSchemaBase, false)
  assert.equal(snapshot.profile instanceof ProtoSchemaBase, false)
  assert.equal(snapshot.privileges instanceof ProtoSchemaBase, false)
  assert.equal(snapshot.settings instanceof ProtoSchemaBase, false)
  assert.equal(snapshot.relations instanceof ProtoSchemaBase, false)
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
  assert.equal(Object.isFrozen(s0.privileges), true)
  assert.equal(Object.isFrozen(s0.settings), true)
  assert.equal(Object.isFrozen(s0.relations), true)
  assert.equal(Object.isFrozen(s0.relations.followingUserIdArray), true)
  assert.equal(Object.isFrozen(s0.relations.blockingUserIdArray), true)
  assert.equal(Object.isFrozen(s0.relations.favoriteReplayIdArray), true)
  assert.equal(s0.revision, 0)
  assert.equal(store.getSnapshot(), s0)
  assert.deepEqual(
    toPlain({
      auth: s0.auth,
      profile: s0.profile,
      privileges: s0.privileges,
      settings: s0.settings,
      relations: s0.relations,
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
      relations: {
        followingUserIdArray: [],
        blockingUserIdArray: [],
        favoriteReplayIdArray: [],
      },
    },
  )

  const seen = []
  const unsub1 = store.subscribe(snap => seen.push(snap))

  // No-op projection does not bump revision or notify.
  const same0 = store.applyProjection(makeProjection())
  assert.equal(same0, s0)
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

  // forceBumpRevision bumps revision and notifies while reusing all 5 slice references.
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

  // Idempotent unsubscribe & re-entrant unsubscribe safety.
  unsub1()
  unsub1()
  let unsubB = () => {}
  let bCalls = 0
  const unsubA = store.subscribe(() => { unsubB() })
  unsubB = store.subscribe(() => { ++bCalls })
  store.applyProjection({ ...s8, forceBumpRevision: true })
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
  let savedSessionToken = null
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
      LogoutTypeId: { SelfRequest: 0, LoginCollision: 1, NetworkFailure: 2 },
    },
    Lang_TextType: {
      TextType: { A0005: 5, A0006: 6, A0013: 13 },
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
        userMapRatingArray: [],
        watchDstMpwIdArray: [],
        favoriteReplayIdArray: [5],
        userMedalInfo: { showMedalIdArray: [10, 20] },
        userDiscordInfo: {
          discordId: 'dc-42',
          ignoreRankPhaseNotification: true,
          ignoreTurnNotification: false,
          ignoreRoomNotification: true,
        },
        userPrivilege: {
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
          coBgmSettings: [],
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
    assert.deepEqual(toPlain(loggedIn.profile.discordInfo), {
      discordId: 'dc-42',
      ignoreRankPhaseNotification: true,
      ignoreTurnNotification: false,
      ignoreRoomNotification: true,
    })
    assert.deepEqual(toPlain(loggedIn.privileges), {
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
    })
    assert.deepEqual(toPlain(loggedIn.relations), {
      followingUserIdArray: [],
      blockingUserIdArray: [],
      favoriteReplayIdArray: [5],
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

    // Cold-field mutations bump revision while reusing all 5 slice references.
    const coldActions = [
      () => usersModel.updateOnMsgUserSetCoBgmSettings({ getCoCategoryId: () => 1, getBgmCodeArray: () => [7] }),
      () => usersModel.updateOnMsgUserSetMapRating({ getNormalMapId: () => 10, getRating: () => 5 }),
      () => usersModel.updateOnMsgCampaignValidateWar({ getConfigVersion: () => '1', getCampaignId: () => 1, getCampaignMapId: () => 2, getCampaignMapRevision: () => 1 }),
      () => usersModel.updateOnMsgCampaignGetScore({ getConfigVersion: () => '1', getCampaignId: () => 1, getCampaignMapId: () => 2, getCampaignMapRevision: () => 1, getHighScore: () => 300 }),
    ]
    for (const action of coldActions) {
      const prev = authUserStore.getSnapshot()
      action()
      const next = authUserStore.getSnapshot()
      assert.equal(next.revision, prev.revision + 1)
      assert.equal(next.auth, prev.auth)
      assert.equal(next.profile, prev.profile)
      assert.equal(next.privileges, prev.privileges)
      assert.equal(next.settings, prev.settings)
      assert.equal(next.relations, prev.relations)
    }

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
    assert.equal(loggedOut.privileges.isAdmin, false)
    assert.equal(loggedOut.settings.opacitySettings, null)
    assert.deepEqual(toPlain(loggedOut.relations), {
      followingUserIdArray: [],
      blockingUserIdArray: [],
      favoriteReplayIdArray: [],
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
