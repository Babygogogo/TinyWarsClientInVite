import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'
import { readGameConfigBytes } from './helpers/load-game-config.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const srcDir = path.join(root, 'src')

const warnMessages = []
const mockConsole = {
  log: () => {},
  info: () => {},
  debug: () => {},
  warn: (...args) => warnMessages.push(args),
  error: (...args) => console.error(...args),
}

async function loadInternalModulesWithConfigAsset(globals = {}) {
  const sources = new Map()
  const context = vm.createContext({
    console,
    window: { URL, Number },
    navigator: { userAgent: '', language: 'en-US' },
    DOMParser: class DOMParser {},
    DOMRect: class DOMRect {},
    document: {
      createElement(tag) {
        if (!['video', 'source'].includes(tag)) {
          throw new Error(`Unexpected DOM initialization: ${tag}`)
        }
        return {
          setAttribute() {},
          appendChild() {},
          addEventListener() {},
        }
      },
    },
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    setInterval: globalThis.setInterval,
    clearInterval: globalThis.clearInterval,
    performance: globalThis.performance,
    ...globals,
  })
  const modules = new Map()
  function getModule(filename) {
    if (!modules.has(filename)) {
      if (!sources.has(filename)) {
        sources.set(filename, ts.transpileModule(readFileSync(filename, 'utf8'), {
          compilerOptions: {
            target: ts.ScriptTarget.ES2023,
            module: ts.ModuleKind.ESNext,
            verbatimModuleSyntax: true,
          },
        }).outputText)
      }
      modules.set(filename, new vm.SourceTextModule(sources.get(filename), {
        context,
        identifier: filename,
        initializeImportMeta(meta) {
          // Provide a single synthetic config asset entry so GameConfigResource.load('1', true)
          // exercises AssetLoader.fetchBinary -> stubbed hanging fetch.
          meta.glob = () => ({
            '../assets/resource/config/FullConfig1.bin': { default: 'memory://FullConfig1.bin' },
            '../assets/resource/config/FullConfigD0000000.bin': { default: 'memory://FullConfigD0000000.bin' },
          })
        },
      }))
    }
    return modules.get(filename)
  }
  async function resolve(specifier, parent) {
    if (!specifier.startsWith('.')) {
      if (!modules.has(specifier)) {
        const external = await import(specifier)
        const names = Object.keys(external)
        modules.set(specifier, new vm.SyntheticModule(names, function () {
          for (const name of names) {
            this.setExport(name, external[name])
          }
        }, { context, identifier: specifier }))
      }
      return modules.get(specifier)
    }
    const queryIndex = specifier.indexOf('?')
    if (queryIndex >= 0) {
      const rawPath = specifier.slice(0, queryIndex)
      const query = specifier.slice(queryIndex + 1)
      const params = new URLSearchParams(query)
      if (params.has('url')) {
        const assetPath = path.resolve(path.dirname(parent.identifier), rawPath)
        if (!existsSync(assetPath)) {
          throw new Error(`Missing asset for Vite URL import: ${assetPath}`)
        }
        const id = `${assetPath}?${query}`
        if (!modules.has(id)) {
          const href = pathToFileURL(assetPath).href
          modules.set(id, new vm.SyntheticModule(['default'], function () {
            this.setExport('default', href)
          }, { context, identifier: id }))
        }
        return modules.get(id)
      }
    }
    let filename = path.resolve(path.dirname(parent.identifier), specifier)
    if (filename.endsWith('.js') && !existsSync(filename)) {
      filename = filename.slice(0, -3) + '.ts'
    }
    if (!path.extname(filename)) {
      filename += '.ts'
    }
    return getModule(filename)
  }
  const entry = getModule(path.join(srcDir, 'internal.ts'))
  await entry.link(resolve)
  await entry.evaluate()
  return async (filename) => {
    const mod = getModule(filename)
    if (mod.status === 'unlinked') {
      await mod.link(resolve)
    }
    if (mod.status === 'linked') {
      await mod.evaluate()
    }
    return mod.namespace
  }
}

const mockSockets = []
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
    mockSockets.push(this)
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

const load = await loadInternalModulesWithConfigAsset({
  Uint8Array,
  ArrayBuffer,
  WebSocket: MockWebSocket,
  console: mockConsole,
  setInterval: () => 0,
  clearInterval: () => {},
  setTimeout: () => 0,
  clearTimeout: () => {},
  fetch: (url) => {
    if (url === 'memory://FullConfigD0000000.bin') {
      const buf = readGameConfigBytes('FullConfigD0000000.bin')
      return Promise.resolve({
        ok: true,
        status: 200,
        async arrayBuffer() {
          return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
        },
      })
    }
    return new Promise(() => {})
  },
  window: {
    URL,
    Number,
    GAME_VERSION: 'Test',
    CLIENT_VERSION: 'DEVELOP',
    console: mockConsole,
    addEventListener: () => {},
    removeEventListener: () => {},
  },
})

const internal = await load(path.join(srcDir, 'internal.ts'))
const { S: UserLoginResponse } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgUserLogin', 'S.ts'))
const { MailContainer } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Mail', 'MailContainer.ts'))
const { WorldSave } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'RogueLike', 'WorldSave.ts'))
const { MapEditorData } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Map', 'MapEditorData.ts'))
const { UserPublicInfo } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'User', 'UserPublicInfo.ts'))
const { MpwWarSettings } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'MultiPlayerWar', 'MpwWarSettings.ts'))
const { MpwWatchIncomingInfo } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'MultiPlayerWar', 'MpwWatchIncomingInfo.ts'))
const { MpwWatchOutgoingInfo } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'MultiPlayerWar', 'MpwWatchOutgoingInfo.ts'))
const { BroadcastMessage } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'Broadcast', 'BroadcastMessage.ts'))
const { S: CommonGetCoStatisticsResponse } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgCommonGetCoStatistics', 'S.ts'))
const { S: AtGetGlobalSettingsResponse } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgAtGetGlobalSettings', 'S.ts'))
const { S: AtGetRegistrationInfoResponse } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgAtGetRegistrationInfo', 'S.ts'))
const { S: LbMrwGetRankIndexResponse } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgLbMrwGetRankIndex', 'S.ts'))
const { S: MmrGetRoomPublicInfoResponse } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgMmrGetRoomPublicInfo', 'S.ts'))
const { S: MrrGetRoomPublicInfoResponse } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgMrrGetRoomPublicInfo', 'S.ts'))
const { S: AtrGetRoomPublicInfoResponse } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgAtrGetRoomPublicInfo', 'S.ts'))
const { S: SpmGetRankListResponse } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgSpmGetRankList', 'S.ts'))
const { S: McrGetRoomPlayerInfoResponse } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgMcrGetRoomPlayerInfo', 'S.ts'))
const { S: CcrGetRoomPlayerInfoResponse } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgCcrGetRoomPlayerInfo', 'S.ts'))
const { S: MfrGetRoomPlayerInfoResponse } = await load(path.join(srcDir, 'proto', 'schema', 'CommonProto', 'NetMessage', 'MsgMfrGetRoomPlayerInfo', 'S.ts'))

const READ_RESOURCE_MANIFEST = [
  // Users_Model (3)
  ['Users_Model', 'UserPublicInfoResource', 'public', 1],
  ['Users_Model', 'UserBriefInfoResource', 'public', 1],
  ['Users_Model', 'UserOnlineStateResource', 'public', 1],
  // GameConfigs_Provider (2)
  ['GameConfigs_Provider', 'LatestVersionResource', 'public', null],
  ['GameConfigs_Provider', 'GameConfigResource', 'public', '1'],
  // Common_Model_CommonModel (1)
  ['Common_Model_CommonModel', 'CoStatisticsResource', 'public', null],
  // Broadcasts_Provider (1)
  ['Broadcasts_Provider', 'MessageDataResource', 'public', 1],
  // NormalMap_Model_NormalMapModel (6)
  ['NormalMap_Model_NormalMapModel', 'MapTagResource', 'public', null],
  ['NormalMap_Model_NormalMapModel', 'ReviewingMapsResource', 'user', null],
  ['NormalMap_Model_NormalMapModel', 'EnabledNormalMapIdSetResource', 'public', null],
  ['NormalMap_Model_NormalMapModel', 'BriefDataVersionResource', 'public', 1],
  ['NormalMap_Model_NormalMapModel', 'BriefDataResource', 'public', 1],
  ['NormalMap_Model_NormalMapModel', 'RawDataResource', 'public', 1],
  // MultiPlayerWar_Model_MpwModel (7)
  ['MultiPlayerWar_Model_MpwModel', 'JoinedMpwIdArrayResource', 'user', null],
  ['MultiPlayerWar_Model_MpwModel', 'WarTimestampResource', 'public', 1],
  ['MultiPlayerWar_Model_MpwModel', 'WarProgressInfoResource', 'public', 1],
  ['MultiPlayerWar_Model_MpwModel', 'OngoingWarDataResource', 'user', 1],
  ['MultiPlayerWar_Model_MpwModel', 'HalfwayReplayDataResource', 'user', 1],
  ['MultiPlayerWar_Model_MpwModel', 'UnitStatisticsResource', 'user', 1],
  ['MultiPlayerWar_Model_MpwModel', 'WarSettingsResource', 'public', 1],
  // WatchWar_Model_WwModel (3)
  ['WatchWar_Model_WwModel', 'WatchWarDataResource', 'user', 1],
  ['WatchWar_Model_WwModel', 'WatchIncomingInfoResource', 'user', 1],
  ['WatchWar_Model_WwModel', 'WatchOutgoingInfoResource', 'user', 1],
  // ReplayWar_Model_RwModel (5)
  ['ReplayWar_Model_RwModel', 'ReplaySelfRatingResource', 'user', 1],
  ['ReplayWar_Model_RwModel', 'ReplayIdSetResource', 'public', null],
  ['ReplayWar_Model_RwModel', 'InfoVersionResource', 'public', 1],
  ['ReplayWar_Model_RwModel', 'ReplayInfoResource', 'public', 1],
  ['ReplayWar_Model_RwModel', 'ReplayDataResource', 'public', 1],
  // MultiCustomRoom_Model_McrModel (4)
  ['MultiCustomRoom_Model_McrModel', 'RoomStaticInfoResource', 'public', 1],
  ['MultiCustomRoom_Model_McrModel', 'RoomPlayerInfoResource', 'public', 1],
  ['MultiCustomRoom_Model_McrModel', 'JoinableRoomIdArrayResource', 'public', null],
  ['MultiCustomRoom_Model_McrModel', 'JoinedRoomIdArrayResource', 'user', null],
  // CoopCustomRoom_Model_CcrModel (4)
  ['CoopCustomRoom_Model_CcrModel', 'RoomStaticInfoResource', 'public', 1],
  ['CoopCustomRoom_Model_CcrModel', 'RoomPlayerInfoResource', 'public', 1],
  ['CoopCustomRoom_Model_CcrModel', 'JoinableRoomIdArrayResource', 'public', null],
  ['CoopCustomRoom_Model_CcrModel', 'JoinedRoomIdArrayResource', 'user', null],
  // MultiFreeRoom_Model_MfrModel (4)
  ['MultiFreeRoom_Model_MfrModel', 'RoomStaticInfoResource', 'public', 1],
  ['MultiFreeRoom_Model_MfrModel', 'RoomPlayerInfoResource', 'public', 1],
  ['MultiFreeRoom_Model_MfrModel', 'JoinableRoomIdArrayResource', 'public', null],
  ['MultiFreeRoom_Model_MfrModel', 'JoinedRoomIdArrayResource', 'user', null],
  // MultiMatchRoom_Model_MmrModel (2)
  ['MultiMatchRoom_Model_MmrModel', 'RoomInfoResource', 'public', 1],
  ['MultiMatchRoom_Model_MmrModel', 'JoinedRoomIdArrayResource', 'user', null],
  // MultiRankRoom_Model_MrrModel (2)
  ['MultiRankRoom_Model_MrrModel', 'RoomInfoResource', 'public', 1],
  ['MultiRankRoom_Model_MrrModel', 'JoinedRoomIdArrayResource', 'user', null],
  // AutoTourneys_Rooms_Provider (2)
  ['AutoTourneys_Rooms_Provider', 'RoomInfoResource', 'public', 1],
  ['AutoTourneys_Rooms_Provider', 'JoinedRoomIdArrayResource', 'user', null],
  // SinglePlayerMode_Model_SpmModel (4)
  ['SinglePlayerMode_Model_SpmModel', 'AllSlotTimestampsResource', 'user', null],
  ['SinglePlayerMode_Model_SpmModel', 'WarSaveSlotFullDataResource', 'user', 1],
  ['SinglePlayerMode_Model_SpmModel', 'RankDataResource', 'public', 1],
  ['SinglePlayerMode_Model_SpmModel', 'ReplayDataResource', 'public', 1],
  // MapEditor_Models_MeModel (2)
  ['MapEditor_Models_MeModel', 'AllDataTimestampsResource', 'user', null],
  ['MapEditor_Models_MeModel', 'MapEditorDataResource', 'user', 1],
  // Campaigns_Mains_Provider (6)
  ['Campaigns_Mains_Provider', 'CampaignInfoResource', 'public', 1],
  ['Campaigns_Mains_Provider', 'EnabledCampaignIdArrayResource', 'public', null],
  ['Campaigns_Mains_Provider', 'CampaignLeaderboardResource', 'public', 1],
  ['Campaigns_Mains_Provider', 'CampaignMapLeaderboardResource', 'public', { campaignId: 1, campaignMapId: 2 }],
  ['Campaigns_Mains_Provider', 'CampaignMapTimestampDictResource', 'public', 1],
  ['Campaigns_Mains_Provider', 'CampaignMapRawDataResource', 'public', { campaignId: 1, campaignMapId: 2 }],
  // Campaigns_Managements_Provider (2)
  ['Campaigns_Managements_Provider', 'AllCampaignIdArrayResource', 'public', null],
  ['Campaigns_Managements_Provider', 'DesigningCampaignIdArrayResource', 'user', null],
  // RogueLike_Mains_Provider (6)
  ['RogueLike_Mains_Provider', 'CampaignInfoResource', 'public', 1],
  ['RogueLike_Mains_Provider', 'EnabledCampaignIdArrayResource', 'public', null],
  ['RogueLike_Mains_Provider', 'LeaderboardResource', 'public', 1],
  ['RogueLike_Mains_Provider', 'LevelMapTimestampDictResource', 'public', 1],
  ['RogueLike_Mains_Provider', 'LevelMapRawDataResource', 'public', { rlwCampaignId: 1, levelId: 2 }],
  ['RogueLike_Mains_Provider', 'UserSaveResource', 'user', null],
  // RogueLike_Managements_Provider (2)
  ['RogueLike_Managements_Provider', 'AllCampaignIdArrayResource', 'public', null],
  ['RogueLike_Managements_Provider', 'DesigningCampaignIdArrayResource', 'user', null],
  // AutoTourneys_Mains_Provider (7)
  ['AutoTourneys_Mains_Provider', 'GlobalSettingsResource', 'public', null],
  ['AutoTourneys_Mains_Provider', 'PhaseInfoResource', 'public', null],
  ['AutoTourneys_Mains_Provider', 'RegistrationInfoResource', 'user', 1],
  ['AutoTourneys_Mains_Provider', 'TourneyInfoResource', 'public', 1],
  ['AutoTourneys_Mains_Provider', 'FullMapInfoResource', 'public', 1],
  ['AutoTourneys_Mains_Provider', 'FullBracketInfoResource', 'public', 1],
  ['AutoTourneys_Mains_Provider', 'UserArrayResource', 'public', 1],
  // Leaderboard_Model_LeaderboardModel (4)
  ['Leaderboard_Model_LeaderboardModel', 'SpmOverallTopDataArrayResource', 'public', '1'],
  ['Leaderboard_Model_LeaderboardModel', 'SpmOverallRankInfoResource', 'public', 1],
  ['Leaderboard_Model_LeaderboardModel', 'MrwStdRankIndexResource', 'public', 1],
  ['Leaderboard_Model_LeaderboardModel', 'MrwFogRankIndexResource', 'public', 1],
]

const LIST_STORE_MANIFEST = [
  ['Chat_Store', 'user'],
  ['Mail_Model_MailStore', 'user'],
  ['Broadcasts_Store', 'public'],
  ['ChangeLogs_Store', 'public'],
]

const CONTROLLER_MANIFEST = [
  ['Lobby_BadgeController', 'user'],
]

const EXPECTED_ACCESSOR_FILES = new Set([
  'src/autoTourneys/mains/Provider.ts',
  'src/autoTourneys/rooms/Provider.ts',
  'src/broadcasts/Provider.ts',
  'src/campaigns/mains/Provider.ts',
  'src/campaigns/managements/Provider.ts',
  'src/common/model/CommonModel.ts',
  'src/coopCustomRoom/model/CcrModel.ts',
  'src/gameConfigs/Provider.ts',
  'src/leaderboard/model/LeaderboardModel.ts',
  'src/mapEditors/models/MeModel.ts',
  'src/multiCustomRoom/model/McrModel.ts',
  'src/multiFreeRoom/model/MfrModel.ts',
  'src/multiMatchRoom/model/MmrModel.ts',
  'src/multiPlayerWar/model/MpwModel.ts',
  'src/multiRankRoom/model/MrrModel.ts',
  'src/normalMap/model/NormalMapModel.ts',
  'src/replayWar/model/RwModel.ts',
  'src/rogueLike/mains/Provider.ts',
  'src/rogueLike/managements/Provider.ts',
  'src/singlePlayerMode/model/SpmModel.ts',
  'src/users/Model.ts',
  'src/watchWar/model/WwModel.ts',
])

const EXPECTED_ENTRY_MAP = new Map([
  ...READ_RESOURCE_MANIFEST.map(([ns, name, scope]) => [`${ns}.${name}`, scope]),
  ...LIST_STORE_MANIFEST,
  ...CONTROLLER_MANIFEST,
])

async function flushMicrotasks(count = 10) {
  for (let i = 0; i < count; ++i) {
    await Promise.resolve()
  }
}

function collectTsFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      const rel = path.relative(root, full).split(path.sep).join('/')
      if (rel === 'src/proto') continue
      collectTsFiles(full, out)
    } else if (entry.name.endsWith('.ts')) {
      out.push(full)
    }
  }
  return out
}

function assertReadOnlyResource(resource, label) {
  assert.equal(typeof resource?.getSnapshot, 'function', `${label} missing getSnapshot`)
  assert.equal(typeof resource?.subscribe, 'function', `${label} missing subscribe`)
  assert.equal(typeof resource?.subscribeAll, 'function', `${label} missing subscribeAll`)
  assert.equal(typeof resource?.load, 'function', `${label} missing load`)
  assert.equal(typeof resource?.ensureLoaded, 'function', `${label} missing ensureLoaded`)
  assert.equal(typeof resource?.invalidate, 'function', `${label} missing invalidate`)
  assert.equal(typeof resource?.invalidateAll, 'function', `${label} missing invalidateAll`)

  for (const forbidden of [
    'setData',
    'setDataAndPersist',
    'clearMemory',
    'abortPending',
    'updateOnRequestFailed',
    'getCachedAccessor',
  ]) {
    assert.equal(forbidden in resource, false, `${label} must not expose ${forbidden}`)
  }
}

async function bootstrapHeadlessAppCore() {
  await internal.AppSessions_AppCore.bootstrap({
    initLangText: async () => {},
    autoConnectNetwork: false,
    installGlobalErrorHandlers: false,
    applyScreenOrientation: false,
  })
  // Suppress disconnected-send toast lookups because initLangText is stubbed in headless test mode.
  internal.Networks_Manager.setFeedbackHandler(null)
}

function loginUser(userId, followingUserIdArray, blockingUserIdArray, favoriteReplayIdArray) {
  internal.Users_Model.updateOnMsgUserLogin(UserLoginResponse.fromJson({
    userSelfInfo: {
      userId,
      nickname: `Tester${userId}`,
      userRelationInfo: {
        followingUserIdArray,
        blockingUserIdArray,
      },
      favoriteReplayIdArray,
    },
  }))
}

function seedChatAndMailStores(userId) {
  internal.Chat_Store.setAllMessages([{
    toCategory: internal.Chat_Constants.ToCategoryId.PublicChannel,
    bucketTarget: 0,
    message: {
      messageId: 1,
      fromUserId: userId,
      toCategory: internal.Chat_Constants.ToCategoryId.PublicChannel,
      toTarget: 0,
      content: 'hello',
      timestamp: 100,
    },
  }])
  internal.Mail_Model_MailStore.resetAllMails([{
    mailId: 10,
    createTimestamp: 200,
    isNew: true,
    mailContainer: MailContainer.fromJson({}),
  }])
}

function seedPublicListStores() {
  internal.Broadcasts_Store.setAllMessageIdArray([101, 102])
  internal.ChangeLogs_Store.setAllMessages([{
    messageId: 1,
    createTimestamp: 300,
    textList: [{ languageType: 1, text: 'v1' }],
  }])
}

test('full registry inventory (84 entries), read-only ReadResources (79), list stores (4), controller (1), and static CachedDataAccessor audit (79 across 22 files)', () => {
  assert.equal(READ_RESOURCE_MANIFEST.length, 79)
  assert.equal(LIST_STORE_MANIFEST.length, 4)
  assert.equal(CONTROLLER_MANIFEST.length, 1)
  assert.equal(EXPECTED_ENTRY_MAP.size, 84)
  assert.equal(EXPECTED_ACCESSOR_FILES.size, 22)

  const entries = internal.AppSessions_DomainReadModelRegistry.getRegisteredEntries()
  assert.equal(Object.isFrozen(entries), true)
  assert.equal(entries.length, 84)

  const actualMap = new Map()
  let publicCount = 0
  let userCount = 0
  for (const entry of entries) {
    assert.equal(Object.isFrozen(entry), true)
    assert.equal(actualMap.has(entry.id), false, `Duplicate registry id: ${entry.id}`)
    actualMap.set(entry.id, entry.scope)
    if (entry.scope === 'public') ++publicCount
    else if (entry.scope === 'user') ++userCount
    else assert.fail(`Unexpected scope for ${entry.id}: ${entry.scope}`)
  }

  assert.equal(publicCount, 58)
  assert.equal(userCount, 26)

  const expectedInvalidateIds = new Set([
    'MultiCustomRoom_Model_McrModel.JoinableRoomIdArrayResource',
    'MultiCustomRoom_Model_McrModel.JoinedRoomIdArrayResource',
    'MultiCustomRoom_Model_McrModel.RoomPlayerInfoResource',
    'CoopCustomRoom_Model_CcrModel.JoinableRoomIdArrayResource',
    'CoopCustomRoom_Model_CcrModel.JoinedRoomIdArrayResource',
    'CoopCustomRoom_Model_CcrModel.RoomPlayerInfoResource',
    'MultiFreeRoom_Model_MfrModel.JoinableRoomIdArrayResource',
    'MultiFreeRoom_Model_MfrModel.JoinedRoomIdArrayResource',
    'MultiFreeRoom_Model_MfrModel.RoomPlayerInfoResource',
    'MultiMatchRoom_Model_MmrModel.JoinedRoomIdArrayResource',
    'MultiMatchRoom_Model_MmrModel.RoomInfoResource',
    'MultiRankRoom_Model_MrrModel.JoinedRoomIdArrayResource',
    'MultiRankRoom_Model_MrrModel.RoomInfoResource',
    'AutoTourneys_Rooms_Provider.JoinedRoomIdArrayResource',
    'AutoTourneys_Rooms_Provider.RoomInfoResource',
    'AutoTourneys_Mains_Provider.RegistrationInfoResource',
    'AutoTourneys_Mains_Provider.PhaseInfoResource',
    'AutoTourneys_Mains_Provider.TourneyInfoResource',
    'AutoTourneys_Mains_Provider.FullBracketInfoResource',
    'AutoTourneys_Mains_Provider.UserArrayResource',
    'MultiPlayerWar_Model_MpwModel.JoinedMpwIdArrayResource',
    'MultiPlayerWar_Model_MpwModel.WarTimestampResource',
    'MultiPlayerWar_Model_MpwModel.WarProgressInfoResource',
    'WatchWar_Model_WwModel.WatchIncomingInfoResource',
    'WatchWar_Model_WwModel.WatchOutgoingInfoResource',
    'Users_Model.UserOnlineStateResource',
    'NormalMap_Model_NormalMapModel.ReviewingMapsResource',
    'Leaderboard_Model_LeaderboardModel.SpmOverallTopDataArrayResource',
    'Leaderboard_Model_LeaderboardModel.SpmOverallRankInfoResource',
    'Leaderboard_Model_LeaderboardModel.MrwStdRankIndexResource',
    'Leaderboard_Model_LeaderboardModel.MrwFogRankIndexResource',
  ])
  assert.equal(expectedInvalidateIds.size, 31)
  let invalidateCount = 0
  let noneCount = 0
  for (const entry of entries) {
    const policy = internal.AppSessions_DomainReadModelRegistry.getReconnectPolicy(entry.id)
    const expectedPolicy = expectedInvalidateIds.has(entry.id) ? 'invalidate' : 'none'
    assert.equal(policy, expectedPolicy, `Reconnect policy mismatch for ${entry.id}`)
    if (policy === 'invalidate') ++invalidateCount
    else ++noneCount
  }
  assert.equal(invalidateCount, 31)
  assert.equal(noneCount, 53)

  for (const [id, scope] of EXPECTED_ENTRY_MAP) {
    assert.equal(actualMap.get(id), scope, `Registry entry/scope mismatch for ${id}`)
  }
  for (const [id] of actualMap) {
    assert.equal(EXPECTED_ENTRY_MAP.has(id), true, `Unexpected registry entry: ${id}`)
  }

  for (const [ns, name] of READ_RESOURCE_MANIFEST) {
    assertReadOnlyResource(internal[ns]?.[name], `${ns}.${name}`)
  }

  for (const [storeName] of LIST_STORE_MANIFEST) {
    const store = internal[storeName]
    assert.equal(typeof store?.getSnapshot, 'function', `${storeName} missing getSnapshot`)
    assert.equal(typeof store?.subscribe, 'function', `${storeName} missing subscribe`)
    assert.equal(typeof store?.clear, 'function', `${storeName} missing clear`)
    assert.equal(typeof store?.reset, 'function', `${storeName} missing reset`)
    assert.equal(typeof store?.resetForTest, 'function', `${storeName} missing resetForTest`)
  }

  const accessorPattern = /\bnew\s+(?:AuxiliaryTypes_CachedDataAccessor\.)?CachedDataAccessor\b/g
  const filesWithAccessors = new Set()
  let totalAccessors = 0
  for (const file of collectTsFiles(srcDir)) {
    const content = readFileSync(file, 'utf8')
    const matches = content.match(accessorPattern)
    if (matches && matches.length > 0) {
      const rel = path.relative(root, file).split(path.sep).join('/')
      filesWithAccessors.add(rel)
      totalAccessors += matches.length
    }
  }

  assert.equal(totalAccessors, 79, 'Expected exact total of 79 CachedDataAccessor instantiations')
  assert.deepEqual(
    [...filesWithAccessors].sort(),
    [...EXPECTED_ACCESSOR_FILES].sort(),
    'Files instantiating CachedDataAccessor do not match the 22 domain Model/Provider modules',
  )
})

test('AppCore NetworkDisconnected aborts all 79 ReadResources without rejecting and preserves cached data', async () => {
  await bootstrapHeadlessAppCore()
  try {
    internal.Networks_Manager.init()
    const ws = mockSockets.at(-1)
    ws.readyState = MockWebSocket.OPEN
    ws.emit('open')

    loginUser(1001, [11], [22], [33])

    // Seed representative public and user caches (using keys distinct from sampleKeys where needed,
    // plus null-keyed caches whose existing data must survive forceNew abort).
    internal.GameConfigs_Provider.setLatestConfigVersion('20260101')
    internal.Common_Model_CommonModel.setCoStatistics(CommonGetCoStatisticsResponse.fromJson({}))
    internal.Leaderboard_Model_LeaderboardModel.updateOnMsgLbMrwGetRankIndex(LbMrwGetRankIndexResponse.fromJson({
      userId: 999,
      warType: internal.WarTypes_Constants.WarTypeId.MrwStd,
      rankIndex: 7,
    }))
    internal.MultiCustomRoom_Model_McrModel.setJoinedRoomIdArray([501])
    internal.AutoTourneys_Mains_Provider.updateOnMsgAtGetRegistrationInfo(AtGetRegistrationInfoResponse.fromJson({
      tourneyId: 999,
      isRegistered: true,
      playersCount: 8,
      endTimestamp: 5000,
    }))
    seedPublicListStores()
    seedChatAndMailStores(1001)

    const pendingPromises = READ_RESOURCE_MANIFEST.map(([ns, name, _scope, key]) =>
      internal[ns][name].load(key, true),
    )
    await flushMicrotasks()

    for (const [ns, name, _scope, key] of READ_RESOURCE_MANIFEST) {
      assert.equal(
        internal[ns][name].getSnapshot(key).isFetching,
        true,
        `Expected ${ns}.${name} to be fetching before NetworkDisconnected`,
      )
    }

    internal.Notifications_Dispatcher.dispatch('NetworkDisconnected')

    const results = await Promise.all(pendingPromises)
    assert.equal(results.length, 79)
    for (let i = 0; i < READ_RESOURCE_MANIFEST.length; ++i) {
      const [ns, name, _scope, key] = READ_RESOURCE_MANIFEST[i]
      assert.equal(results[i], null, `Expected ${ns}.${name} aborted load to resolve null`)
      assert.equal(
        internal[ns][name].getSnapshot(key).isFetching,
        false,
        `Expected ${ns}.${name} to stop fetching after NetworkDisconnected`,
      )
    }

    // All seeded public & user caches and all 4 list stores must remain intact.
    assert.equal(internal.GameConfigs_Provider.LatestVersionResource.getSnapshot(null).hasData, true)
    assert.equal(internal.Common_Model_CommonModel.CoStatisticsResource.getSnapshot(null).hasData, true)
    assert.equal(internal.Leaderboard_Model_LeaderboardModel.MrwStdRankIndexResource.getSnapshot(999).hasData, true)
    assert.equal(internal.MultiCustomRoom_Model_McrModel.JoinedRoomIdArrayResource.getSnapshot(null).hasData, true)
    assert.equal(internal.AutoTourneys_Mains_Provider.RegistrationInfoResource.getSnapshot(999).hasData, true)
    assert.equal(internal.Broadcasts_Store.getSnapshot().isLoaded, true)
    assert.equal(internal.ChangeLogs_Store.getSnapshot().isLoaded, true)
    assert.equal(internal.Chat_Store.getSnapshot().messagesByCategory.size > 0, true)
    assert.equal(internal.Mail_Model_MailStore.getSnapshot().isLoaded, true)
  } finally {
    internal.AppSessions_AppCore.resetForTest()
  }
})

test('AppCore MsgUserLogout clears user scope while preserving public scope; resetForTest clears everything and preserves 83 registrations', async () => {
  await bootstrapHeadlessAppCore()
  let ws = null
  try {
    internal.Networks_Manager.init()
    ws = mockSockets.at(-1)
    ws.readyState = MockWebSocket.OPEN
    ws.emit('open')

    loginUser(2002, [7], [8], [9])

    // Seed all 4 list stores and Lobby_BadgeStore
    seedChatAndMailStores(2002)
    seedPublicListStores()
    internal.Lobby_BadgeStore.applyServerSummary({
      myTurnWarArray: [{ warId: 10, warType: 1 }],
      mcrActionableRoomIdArray: [],
      ccrActionableRoomIdArray: [],
      mfrActionableRoomIdArray: [],
      mrrActionableRoomIdArray: [],
      mmrActionableRoomIdArray: [],
      atrActionableRoomIdArray: [],
      watchRequestedWarIdArray: [],
      registrationTourneyIdArray: [],
      reviewingMapCount: 0,
    }, 1000)
    assert.equal(internal.Lobby_BadgeStore.getSnapshot().isHydrated, true)
    assert.equal(internal.Lobby_BadgeStore.getSnapshot().hasStartButtonRed, true)

    // Seed user-scoped ReadResources across every domain with user resources
    internal.NormalMap_Model_NormalMapModel.updateOnMsgMmGetReviewingMaps([MapEditorData.fromJson({})])
    internal.MultiPlayerWar_Model_MpwModel.updateOnMsgMpwCommonGetJoinedMpwIdArray({
      getWarIdArray: () => [10],
    })
    internal.WatchWar_Model_WwModel.setRequestableWarIdArray([1])
    internal.WatchWar_Model_WwModel.setOngoingWarIdArray([2])
    internal.WatchWar_Model_WwModel.setRequestedWarIdArray([3])
    internal.WatchWar_Model_WwModel.setWatchedWarIdArray([4])
    internal.WatchWar_Model_WwModel.updateOnMsgMpwWatchGetIncomingInfo({
      getWarId: () => 20,
      getIncomingInfo: () => MpwWatchIncomingInfo.fromJson({}),
    })
    internal.WatchWar_Model_WwModel.updateOnMsgMpwWatchGetOutgoingInfo({
      getWarId: () => 20,
      getOutgoingInfo: () => MpwWatchOutgoingInfo.fromJson({}),
    })
    internal.ReplayWar_Model_RwModel.updateOnMsgReplayGetSelfRating({
      getReplayId: () => 30,
      getRating: () => 5,
    })
    internal.MultiCustomRoom_Model_McrModel.setJoinedRoomIdArray([41])
    internal.CoopCustomRoom_Model_CcrModel.setJoinedRoomIdArray([42])
    internal.MultiFreeRoom_Model_MfrModel.setJoinedRoomIdArray([43])
    internal.MultiMatchRoom_Model_MmrModel.setJoinedRoomIdArray([44])
    internal.MultiRankRoom_Model_MrrModel.setJoinedRoomIdArray([45])
    internal.AutoTourneys_Rooms_Provider.setJoinedRoomIdArray([46])
    await internal.SinglePlayerMode_Model_SpmModel.updateOnMsgSpmGetAllWarSaveSlotTimestamps({
      getInfoArray: () => [],
    })
    await internal.MapEditor_Models_MeModel.updateOnMsgMeGetAllMapDataTimestamps({
      getInfoArray: () => [],
    })
    internal.Campaigns_Managements_Provider.updateOnMsgCmGetDesigningCampaignIdArray({
      getCampaignIdArray: () => [51],
    })
    internal.RogueLike_Managements_Provider.updateOnMsgRmGetDesigningCampaignIdArray({
      getRlwCampaignIdArray: () => [52],
    })
    await internal.RogueLike_Mains_Provider.updateOnMsgRlwWorldSaveUpdated(WorldSave.fromJson({
      timestamp: 123,
    }))
    internal.AutoTourneys_Mains_Provider.updateOnMsgAtGetRegistrationInfo(AtGetRegistrationInfoResponse.fromJson({
      tourneyId: 60,
      isRegistered: true,
      playersCount: 4,
      endTimestamp: 9999,
    }))

    const userSeededChecks = [
      [internal.NormalMap_Model_NormalMapModel.ReviewingMapsResource, null, 'NormalMap.ReviewingMaps'],
      [internal.MultiPlayerWar_Model_MpwModel.JoinedMpwIdArrayResource, null, 'Mpw.JoinedMpwIdArray'],
      [internal.WatchWar_Model_WwModel.WatchIncomingInfoResource, 20, 'Ww.WatchIncomingInfo'],
      [internal.WatchWar_Model_WwModel.WatchOutgoingInfoResource, 20, 'Ww.WatchOutgoingInfo'],
      [internal.ReplayWar_Model_RwModel.ReplaySelfRatingResource, 30, 'Rw.ReplaySelfRating'],
      [internal.MultiCustomRoom_Model_McrModel.JoinedRoomIdArrayResource, null, 'Mcr.JoinedRoomIdArray'],
      [internal.CoopCustomRoom_Model_CcrModel.JoinedRoomIdArrayResource, null, 'Ccr.JoinedRoomIdArray'],
      [internal.MultiFreeRoom_Model_MfrModel.JoinedRoomIdArrayResource, null, 'Mfr.JoinedRoomIdArray'],
      [internal.MultiMatchRoom_Model_MmrModel.JoinedRoomIdArrayResource, null, 'Mmr.JoinedRoomIdArray'],
      [internal.MultiRankRoom_Model_MrrModel.JoinedRoomIdArrayResource, null, 'Mrr.JoinedRoomIdArray'],
      [internal.AutoTourneys_Rooms_Provider.JoinedRoomIdArrayResource, null, 'Atr.JoinedRoomIdArray'],
      [internal.SinglePlayerMode_Model_SpmModel.AllSlotTimestampsResource, null, 'Spm.AllSlotTimestamps'],
      [internal.MapEditor_Models_MeModel.AllDataTimestampsResource, null, 'Me.AllDataTimestamps'],
      [internal.Campaigns_Managements_Provider.DesigningCampaignIdArrayResource, null, 'CampaignMgmt.DesigningCampaignIdArray'],
      [internal.RogueLike_Managements_Provider.DesigningCampaignIdArrayResource, null, 'RlwMgmt.DesigningCampaignIdArray'],
      [internal.RogueLike_Mains_Provider.UserSaveResource, null, 'Rlw.UserSave'],
      [internal.AutoTourneys_Mains_Provider.RegistrationInfoResource, 60, 'At.RegistrationInfo'],
    ]

    for (const [resource, key, label] of userSeededChecks) {
      assert.equal(resource.getSnapshot(key).hasData, true, `Expected ${label} seeded before logout`)
    }

    // Seed public-scoped ReadResources across every domain with public resources
    internal.Users_Model.updateOnMsgUserGetPublicInfo({
      getUserId: () => 500,
      getUserPublicInfo: () => UserPublicInfo.fromJson({ userId: 500, nickname: 'PublicUser' }),
    })
    internal.GameConfigs_Provider.setLatestConfigVersion('20260102')
    internal.Common_Model_CommonModel.setCoStatistics(CommonGetCoStatisticsResponse.fromJson({}))
    internal.Broadcasts_Provider.updateOnMsgBroadcastGetMessageData({
      getMessageId: () => 101,
      getMessageData: () => BroadcastMessage.fromJson({ messageId: 101 }),
    })
    await internal.NormalMap_Model_NormalMapModel.updateOnMsgNormalMapGetAllEnabledBriefDataVersions({
      getInfoArray: () => [],
    })
    await internal.MultiPlayerWar_Model_MpwModel.updateOnMsgMpwCommonGetWarSettings({
      getWarId: () => 70,
      getWarSettings: () => MpwWarSettings.fromJson({}),
    })
    await internal.ReplayWar_Model_RwModel.updateOnMsgReplayGetAllInfoVersions({
      getInfoArray: () => [],
    })
    internal.MultiCustomRoom_Model_McrModel.setJoinableRoomIdArray([71])
    internal.CoopCustomRoom_Model_CcrModel.setJoinableRoomIdArray([72])
    internal.MultiFreeRoom_Model_MfrModel.setJoinableRoomIdArray([73])
    await internal.MultiMatchRoom_Model_MmrModel.updateOnMsgMmrGetRoomPublicInfo(MmrGetRoomPublicInfoResponse.fromJson({
      roomId: 74,
      roomInfo: {
        roomId: 74,
        settingsForCommon: { configVersion: 'D0000000' },
      },
    }))
    await internal.MultiRankRoom_Model_MrrModel.updateOnMsgMrrGetRoomPublicInfo(MrrGetRoomPublicInfoResponse.fromJson({
      roomId: 75,
      roomInfo: {
        roomId: 75,
        settingsForCommon: { configVersion: 'D0000000' },
      },
    }))
    await internal.AutoTourneys_Rooms_Provider.updateOnMsgAtrGetRoomPublicInfo(AtrGetRoomPublicInfoResponse.fromJson({
      roomId: 76,
      roomInfo: {
        roomId: 76,
        settingsForCommon: { configVersion: 'D0000000' },
      },
    }))
    internal.SinglePlayerMode_Model_SpmModel.updateOnMsgSpmGetRankList(SpmGetRankListResponse.fromJson({
      normalMapId: 77,
      infoArray: [],
    }))
    internal.Campaigns_Mains_Provider.updateOnMsgCampaignGetEnabledCampaignIdArray({
      getCampaignIdArray: () => [78],
    })
    internal.Campaigns_Managements_Provider.updateOnMsgCmGetAllCampaignIdArray({
      getCampaignIdArray: () => [79],
    })
    internal.RogueLike_Mains_Provider.updateOnMsgRlwGetEnabledCampaignIdArray({
      getRlwCampaignIdArray: () => [80],
    })
    internal.RogueLike_Managements_Provider.updateOnMsgRmGetAllCampaignIdArray({
      getRlwCampaignIdArray: () => [81],
    })
    internal.AutoTourneys_Mains_Provider.updateOnMsgAtGetGlobalSettings(AtGetGlobalSettingsResponse.fromJson({
      lastCreateTimestamp: 1000,
    }))
    internal.Leaderboard_Model_LeaderboardModel.updateOnMsgLbMrwGetRankIndex(LbMrwGetRankIndexResponse.fromJson({
      userId: 82,
      warType: internal.WarTypes_Constants.WarTypeId.MrwStd,
      rankIndex: 1,
    }))

    // Verify Spm/Me public/room info that accepts explicit empty data
    internal.MultiCustomRoom_Model_McrModel.updateOnMsgMcrGetRoomPlayerInfo(McrGetRoomPlayerInfoResponse.fromJson({ roomId: 71 }))
    internal.CoopCustomRoom_Model_CcrModel.updateOnMsgCcrGetRoomPlayerInfo(CcrGetRoomPlayerInfoResponse.fromJson({ roomId: 72 }))
    internal.MultiFreeRoom_Model_MfrModel.updateOnMsgMfrGetRoomPlayerInfo(MfrGetRoomPlayerInfoResponse.fromJson({ roomId: 73 }))

    const publicSeededChecks = [
      [internal.Users_Model.UserPublicInfoResource, 500, 'Users.UserPublicInfo'],
      [internal.GameConfigs_Provider.LatestVersionResource, null, 'GameConfigs.LatestVersion'],
      [internal.GameConfigs_Provider.GameConfigResource, 'D0000000', 'GameConfigs.GameConfig'],
      [internal.Common_Model_CommonModel.CoStatisticsResource, null, 'Common.CoStatistics'],
      [internal.Broadcasts_Provider.MessageDataResource, 101, 'Broadcasts.MessageData'],
      [internal.NormalMap_Model_NormalMapModel.EnabledNormalMapIdSetResource, null, 'NormalMap.EnabledNormalMapIdSet'],
      [internal.MultiPlayerWar_Model_MpwModel.WarSettingsResource, 70, 'Mpw.WarSettings'],
      [internal.ReplayWar_Model_RwModel.ReplayIdSetResource, null, 'Rw.ReplayIdSet'],
      [internal.MultiCustomRoom_Model_McrModel.JoinableRoomIdArrayResource, null, 'Mcr.JoinableRoomIdArray'],
      [internal.CoopCustomRoom_Model_CcrModel.JoinableRoomIdArrayResource, null, 'Ccr.JoinableRoomIdArray'],
      [internal.MultiFreeRoom_Model_MfrModel.JoinableRoomIdArrayResource, null, 'Mfr.JoinableRoomIdArray'],
      [internal.MultiMatchRoom_Model_MmrModel.RoomInfoResource, 74, 'Mmr.RoomInfo'],
      [internal.MultiRankRoom_Model_MrrModel.RoomInfoResource, 75, 'Mrr.RoomInfo'],
      [internal.AutoTourneys_Rooms_Provider.RoomInfoResource, 76, 'Atr.RoomInfo'],
      [internal.SinglePlayerMode_Model_SpmModel.RankDataResource, 77, 'Spm.RankData'],
      [internal.Campaigns_Mains_Provider.EnabledCampaignIdArrayResource, null, 'Campaigns.EnabledCampaignIdArray'],
      [internal.Campaigns_Managements_Provider.AllCampaignIdArrayResource, null, 'CampaignMgmt.AllCampaignIdArray'],
      [internal.RogueLike_Mains_Provider.EnabledCampaignIdArrayResource, null, 'Rlw.EnabledCampaignIdArray'],
      [internal.RogueLike_Managements_Provider.AllCampaignIdArrayResource, null, 'RlwMgmt.AllCampaignIdArray'],
      [internal.AutoTourneys_Mains_Provider.GlobalSettingsResource, null, 'At.GlobalSettings'],
      [internal.Leaderboard_Model_LeaderboardModel.MrwStdRankIndexResource, 82, 'Leaderboard.MrwStdRankIndex'],
    ]

    for (const [resource, key, label] of publicSeededChecks) {
      assert.equal(resource.getSnapshot(key).hasData, true, `Expected ${label} seeded before logout`)
    }

    // Start two pending requests (one public, one user) right before logout
    const pendingPub = internal.Users_Model.UserBriefInfoResource.load(777, true)
    const pendingUser = internal.ReplayWar_Model_RwModel.ReplaySelfRatingResource.load(777, true)
    await flushMicrotasks()
    assert.equal(internal.Users_Model.UserBriefInfoResource.getSnapshot(777).isFetching, true)
    assert.equal(internal.ReplayWar_Model_RwModel.ReplaySelfRatingResource.getSnapshot(777).isFetching, true)

    // Dispatch logout via AppCore
    internal.Notifications_Dispatcher.dispatch('MsgUserLogout', {
      msg: { getReason: () => null },
    })

    assert.equal(await pendingPub, null)
    assert.equal(await pendingUser, null)
    assert.equal(internal.Users_Model.UserBriefInfoResource.getSnapshot(777).isFetching, false)
    assert.equal(internal.ReplayWar_Model_RwModel.ReplaySelfRatingResource.getSnapshot(777).isFetching, false)

    // AuthUserStore & relations cleared
    assert.equal(internal.Users_Model.getIsLoggedIn(), false)
    const authSnap = internal.AppSessions_AuthUserStore.getSnapshot()
    assert.equal(authSnap.auth.isLoggedIn, false)
    assert.deepEqual([...authSnap.relations.followingUserIdArray], [])
    assert.deepEqual([...authSnap.relations.blockingUserIdArray], [])
    assert.deepEqual([...authSnap.relations.favoriteReplayIdArray], [])

    // User list stores and Lobby_BadgeStore cleared
    assert.equal(internal.Chat_Store.getSnapshot().messagesByCategory.size, 0)
    assert.equal(internal.Mail_Model_MailStore.getSnapshot().isLoaded, false)
    assert.equal(internal.Mail_Model_MailStore.getSnapshot().mailList.length, 0)
    assert.equal(internal.Lobby_BadgeStore.getSnapshot().isHydrated, false)
    assert.equal(internal.Lobby_BadgeStore.getSnapshot().hasStartButtonRed, false)

    // User legacy arrays in WwModel cleared
    assert.equal(internal.WatchWar_Model_WwModel.getRequestableWarIdArray(), null)
    assert.equal(internal.WatchWar_Model_WwModel.getOngoingWarIdArray(), null)
    assert.equal(internal.WatchWar_Model_WwModel.getRequestedWarIdArray(), null)
    assert.equal(internal.WatchWar_Model_WwModel.getWatchedWarIdArray(), null)

    // All seeded user ReadResources cleared
    for (const [resource, key, label] of userSeededChecks) {
      const snap = resource.getSnapshot(key)
      assert.equal(snap.status, 'idle', `Expected ${label} status idle after logout`)
      assert.equal(snap.hasData, false, `Expected ${label} hasData false after logout`)
      assert.equal(snap.data, null, `Expected ${label} data null after logout`)
    }

    // Public list stores preserved
    assert.equal(internal.Broadcasts_Store.getSnapshot().isLoaded, true)
    assert.deepEqual([...internal.Broadcasts_Store.getSnapshot().allMessageIdArray], [101, 102])
    assert.equal(internal.ChangeLogs_Store.getSnapshot().isLoaded, true)
    assert.equal(internal.ChangeLogs_Store.getSnapshot().messageList.length, 1)

    // All seeded public ReadResources preserved
    for (const [resource, key, label] of publicSeededChecks) {
      const snap = resource.getSnapshot(key)
      assert.equal(snap.status, 'ready', `Expected ${label} status ready after logout`)
      assert.equal(snap.hasData, true, `Expected ${label} hasData true after logout`)
    }

    // Full resetForTest clears public stores and public resources while keeping all 90 registrations
    internal.AppSessions_AppCore.resetForTest()

    assert.equal(internal.Broadcasts_Store.getSnapshot().isLoaded, false)
    assert.equal(internal.Broadcasts_Store.getSnapshot().allMessageIdArray.length, 0)
    assert.equal(internal.ChangeLogs_Store.getSnapshot().isLoaded, false)
    assert.equal(internal.ChangeLogs_Store.getSnapshot().messageList.length, 0)

    for (const [resource, key, label] of publicSeededChecks) {
      const snap = resource.getSnapshot(key)
      assert.equal(snap.status, 'idle', `Expected ${label} status idle after resetForTest`)
      assert.equal(snap.hasData, false, `Expected ${label} hasData false after resetForTest`)
    }

    assert.equal(internal.AppSessions_DomainReadModelRegistry.getRegisteredEntries().length, 84)

    // Post-reset reusability: subscribers receive fresh notifications
    let pubNotified = 0
    let userNotified = 0
    let storeNotified = 0
    const unsubPub = internal.GameConfigs_Provider.LatestVersionResource.subscribe(null, () => ++pubNotified)
    const unsubUser = internal.Campaigns_Managements_Provider.DesigningCampaignIdArrayResource.subscribe(null, () => ++userNotified)
    const unsubStore = internal.Broadcasts_Store.subscribe(() => ++storeNotified)

    internal.GameConfigs_Provider.setLatestConfigVersion('20260202')
    internal.Campaigns_Managements_Provider.updateOnMsgCmGetDesigningCampaignIdArray({ getCampaignIdArray: () => [91] })
    internal.Broadcasts_Store.setAllMessageIdArray([202])

    assert.equal(pubNotified > 0, true)
    assert.equal(userNotified > 0, true)
    assert.equal(storeNotified > 0, true)
    assert.equal(internal.GameConfigs_Provider.LatestVersionResource.getSnapshot(null).data, '20260202')
    assert.deepEqual([...internal.Campaigns_Managements_Provider.DesigningCampaignIdArrayResource.getSnapshot(null).data], [91])
    assert.deepEqual([...internal.Broadcasts_Store.getSnapshot().allMessageIdArray], [202])

    unsubPub()
    unsubUser()
    unsubStore()
  } finally {
    ws?.emit('close')
    internal.AppSessions_AppCore.resetForTest()
  }
})

test('public and user multi-stage timestamp sync RPCs abort cleanly on disconnect', async () => {
  await bootstrapHeadlessAppCore()
  try {
    internal.Networks_Manager.init()
    const ws = mockSockets.at(-1)
    ws.readyState = MockWebSocket.OPEN
    ws.emit('open')

    loginUser(3003, [], [], [])
    const sentBefore = ws.sent.length

    const campaignSyncPromise = internal.Campaigns_Mains_Provider.updateOnMsgCampaignGetAllMapTimestampArray({
      getCampaignId: () => 12,
      getInfoArray: () => [{ getCampaignMapId: () => 1, getTimestamp: () => 50 }],
    })
    const rlwSyncPromise = internal.RogueLike_Mains_Provider.updateOnMsgRlwGetUserSaveTimestamps({
      getWorldSaveTimestamp: () => 999,
      getWarSaveTimestamp: () => 0,
    })

    await flushMicrotasks()
    assert.equal(ws.sent.length, sentBefore + 2)
    ws.emit('close')

    const [campaignRes, rlwRes] = await Promise.all([campaignSyncPromise, rlwSyncPromise])
    assert.deepEqual({ ...campaignRes }, { ok: false, reason: 'disconnected' })
    assert.deepEqual({ ...rlwRes }, { ok: false, reason: 'disconnected' })
    assert.equal(internal.Campaigns_Mains_Provider.CampaignMapTimestampDictResource.getSnapshot(12).hasData, false)
    assert.equal(internal.RogueLike_Mains_Provider.UserSaveResource.getSnapshot(null).hasData, false)
  } finally {
    internal.AppSessions_AppCore.resetForTest()
  }
})
