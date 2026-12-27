# Phase 0D-2：大厅红点聚合协议、`LobbyBadgeStore` 与全仓红点收口设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录引入 React + Tailwind 之前 **Phase 0D-2**（三仓联动：大厅红点聚合协议、无状态服务端聚合器、锦标赛进报名期全服广播、图委登录大包按需化、Core `LobbyBadgeStore` / `LobbyBadgeGateway` / `LobbyBadgeController`、全仓汇总型 `checkIsRed` 透明收口与 17 个旧面板统一接线）的精确设计与验收方案。  
> **对齐状态**：已于 2026-12-27 完成三仓只读审计并通过 `/grill-me` 确认全部 5 项核心决策，可直接进入实施。  
> **前置假设**：[phase0a-react-runtime-hardening.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0a-react-runtime-hardening.md)（Phase 0A）、[phase0b-auth-session-reconnect.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0b-auth-session-reconnect.md)（Phase 0B）、[phase0c-core-board-split-and-react-prep.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0c-core-board-split-and-react-prep.md)（Phase 0C）与 [phase0d1-res-manifest-slim-and-board-resolver.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0d1-res-manifest-slim-and-board-resolver.md)（Phase 0D-1）均已验收通过。

---

## 1. 背景、目标、已确认的 5 项关键决策与非目标（Goals & Non-Goals）

### 1.1 背景与目标
前端正计划将除**战场棋盘**与**全屏交互式地图预览**外的全部 UI 重构为 **React + Tailwind**（不做 URL 路由），Egret 仅保留战场棋盘与地图预览渲染。  
当前大厅与导航层的红点（Badge）机制存在以下结构性瓶颈，一旦进入 React 常驻导航壳阶段就会被放大：

1. **严重的 N+1 扇出查询**：[LobbyModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lobby/model/LobbyModel.ts) 的 `checkIsRedForStartButton()` / `checkIsRedForMultiPlayer()` 会并发扇出 10+ 个子域的 `checkIsRed()`，内部又逐个 `warId` / `roomId` 拉取 `WarProgressInfo` / `WarSettings` / `RoomStaticInfo` / `RoomPlayerInfo` / `RoomPublicInfo`。
2. **轮询与零散监听**：[LobbyBottomPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lobby/view/LobbyBottomPanel.ts#L194-L202) 依赖每 10 秒 `TimeTick` 轮询触发全量红点检查；[McrMainMenuPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiCustomRoom/view/McrMainMenuPanel.ts#L82-L91) 等二级主菜单各自监听 4–6 条零散消息近似刷新；[MpwSidePanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/view/MpwSidePanel.ts#L673-L680) 每次刷新菜单红点同样触发全量战局 N+1。
3. **图委登录大包冗余**：[GrainUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L656-L668) 的 `_pushLoginBootstrapData` 在每次登录与断线重连时为地图审核委员会成员全量推送 `exeMmGetReviewingMaps`（含所有待审地图的 `MEDIUMBLOB` 本体），仅为了点亮大厅/设置页的审图红点；而 [MmReviewListPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapManagement/view/MmReviewListPanel.ts#L160) 打开时本身就会按需拉取列表。
4. **登录引导冗余 RPC**：[Users/Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L556) 在登录/重连回调中单独调用 `WatchWar_Model_WwProxy.reqMpwWatchRequestedWarIdArray()`，在服务端又扫一遍所有已加入的 `IGrainMpwWar`。

Phase 0D-2 的目标是在**不改动任何 `.exml` 皮肤**的前提下，通过单一聚合协议 `MsgLobbyGetBadgeSummary` + Core 只读 `ExternalStore`（`Lobby_BadgeStore`），彻底消除大厅/二级菜单/战局侧栏的红点 N+1 与 10s 轮询，砍掉图委登录 `MEDIUMBLOB` 冗余大包与登录冗余观战请求 RPC，为未来 React 导航栏/徽章常驻订阅提供同步、零计算的单一真相源。

### 1.2 已确认的 5 项关键决策（2026-12-27）

| # | 议题 | 已选方案 | 核心决定 |
|---|------|----------|----------|
| 1 | 协议载荷粒度 | **轻量待操作 ID 列表** | `MsgLobbyGetBadgeSummary.S` 返回：`myTurnWarArray`（`warId + warType`）、6 类房间待操作 `roomId` 列表、`watchRequestedWarIdArray`、`registrationTourneyIdArray`、以及（仅图委）`reviewingMapCount`。支持精确推导红点/数字角标、战局内排除 `currentWarId`、以及锦标赛报名与本地已读记录做差集。 |
| 2 | 实时刷新与失效同步 | **方案 2（轻量版）** | 登录/重连由 `GrainUser._pushLoginBootstrapData` 主推 1 次；在线期间客户端监听既有业务 Push/关键写操作完成以 `400ms` 短防抖合并重拉；回大厅或切回前台（`GameShown`）超 `15s` 冷却期兜底刷新；服务端仅额外在 `GrainAutoTourneyManager` 创建/删除/阶段变更时全服广播 `MsgAtGetPhaseInfo`（**不维护在线图委索引**）。 |
| 3 | 服务端聚合边界与登录收口 | **方案 1** | 服务端聚合 MPW（6 类）/ 6 类房间 / WatchRequested / RegistrationTourney / MapReviewCount（审图计数仅查小列 `encodedSlotExtraData`，跳过 `MEDIUMBLOB`）；`Mail` / `Chat` / `Guest` 由前端 `Lobby_BadgeStore` 组合既有 `Mail_Model_MailStore`、`Chat_Store`、`AppSessions_AuthUserStore` 实时派生；移除 `Users_Model._applyLoginSuccessCommon` 中冗余的 `WatchWar_Model_WwProxy.reqMpwWatchRequestedWarIdArray()` 并由摘要回写 `WwModel`。 |
| 4 | 服务端落点与图委登录大包 | **方案 1** | 停止 `_pushLoginBootstrapData` 登录全量推送 `exeMmGetReviewingMaps`（改为打开 `MmReviewListPanel` 时按需 RPC 拉取，并同步更新 `GrainNormalMapManager`、`NormalMapProxy` 与 `tests/ws-rpc-manager.test.mjs`）；聚合逻辑做成无状态静态类 `LobbyBadgeAggregator`（无服务端 TTL 缓存；`GrainUser` 经 `Task.Run` 脱钩调用防阻塞单线程 Grain 与死锁，`NmhLobbyGetBadgeSummary` 直接复用）。 |
| 5 | 客户端面板接线范围与兼容策略 | **方案 1** | 新建 Core 层 `Lobby_BadgeStore` / `Lobby_BadgeGateway` / `Lobby_BadgeController`；`LobbyModel.checkIsRed*()` 与各子域汇总型 `checkIsRed()` 透明收口到 `Lobby_BadgeStore`；大厅 4 面板 + 8 个二级主菜单 + 战局内 2 面板 + 设置/图管 3 面板共 **17 个面板**统一订阅 `LobbyBadgeUpdated` 并删除 `LobbyBottomPanel` 10s `TimeTick` 轮询；列表逐行红点（`MpwModel.checkIsRedForMyWar` 与 6 类房间 `checkIsRedForRoom`）保留由行详情计算，零 `.exml` 改动。 |

### 1.3 显式非目标（Non-Goals）
以下事项均不属于 Phase 0D-2，**施工时严禁顺手改动**：
- **Phase 0D-3**：聊天 `sinceMessageId` 增量同步（`MsgChatGetAllMessages`、`StoreForChatMessage`、`Chat_Store`）。
- **Phase 0D-4**：MPW 战局摘要、6 类房间信息与用户在线状态批量接口、`NetRequestLimiter` 调整、以及 `ReadResource` / `CachedDataAccessor` 微任务合批器。
- **Phase 0E**：一级大厅入口全面收口 `NavigationStore`、`WarHudStore` / `MeEditorStore`、`BwCursorView` 快捷键剥离、`LocalGateway` 返回值统一、`Egret_Web` WebGL Context Lost 修复、无 URL 路由返回手势协议。
- 新增 `ServerErrorCode` 或运行 `ErrorCodeGenerator`；修改任何 `.exml` 皮肤或 `src/assets/resource/AllSkins.json`；安装 React/Tailwind；修改任何仓库的根 `README.md`；未获明确指令时执行 `git stage` / `git commit`。
- 修改 `MpwMyWarListPanel` / `MpwMyRoomListPanel` 列表内**逐行红点**的计算逻辑。
- 在服务端维护“在线图委用户集合”索引（提审新图通知图委通过回大厅/切前台冷却刷新兜底）。

---

## 2. 三仓现状审计总览与红点等价口径核对

### 2.1 全量 15 类红点来源与双端等价口径核对表

| # | 红点来源 | 既有客户端精确口径（文件与行号） | 新归属 | 新口径与等价证明 |
|---|----------|----------------------------------|--------|------------------|
| 1–6 | MPW 6 类战局（`Mcw`/`Mrw`/`Mmw`/`Atw`/`Mfw`/`Ccw`） | [MpwModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/model/MpwModel.ts#L334-L391)：`warType` 匹配且 `warSettings.playerInfoArray` 中 `playerIndex === progressInfo.playerIndexInTurn && userId === selfUserId` | 服务端聚合（`myTurnWarArray`） | `GrainMpwWar.getBadgeStateForUser(userId)` 校验 `!_isWarDeleted && !mpwBriefInfo.getIsEnded()` 后，判定 `mpwBriefInfo.getPlayerBriefInfoByPlayerIndex(mpwBriefInfo.getPlayerIndexInTurn())?.getUserId() == userId`，返回 `{ warId, warType }`。*(顺便修正了旧端未显式判 `!isEnded` 的边界隐患。)* |
| 7–9 | 自定义/合作/自由房间（`Mcr`/`Ccr`/`Mfr`） | [McrModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiCustomRoom/model/McrModel.ts#L175-L208)、[CcrModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/coopCustomRoom/model/CcrModel.ts#L180-L209)、[MfrModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiFreeRoom/model/MfrModel.ts#L178-L207)：① 自己在房间且 `!isReady`；② 自己是房主、人数等于 `playersCountUnneutral`、且所有人 `isReady`（`Mcr` 另含 `userId != null`） | 服务端聚合（`{mcr,ccr,mfr}ActionableRoomIdArray`） | `Grain{Mcr,Ccr,Mfr}Room.checkIsActionableForUser(userId)`：① `selfPlayerData != null && !selfPlayerData.getIsReady()` → `true`；② `selfPlayerData.getPlayerIndex() == roomInfo.getOwnerPlayerIndex() && playerDataList.Count == playersCountUnneutral && playerDataList.All(v => v.getIsReady() && v.getUserId() != null)` → `true`（注：Dummy 占位为实账号且 `isReady == true`，与 `exeStartWar` 和旧端完全等价）。 |
| 10–12 | 排位/匹配/锦标赛房间（`Mrr`/`Mmr`/`Atr`） | [MrrModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiRankRoom/model/MrrModel.ts#L281-L309)、[MmrModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiMatchRoom/model/MmrModel.ts#L266-L294)、[AutoTourneys/rooms/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/autoTourneys/rooms/Provider.ts#L184-L212)：若 `timeForStartSetSelfSettings != null` 则 `!selfPlayerData.getIsReady()`；否则 `dataArrayForBanCo` 为空或不包含 `selfPlayerIndex` | 服务端聚合（`{mrr,mmr,atr}ActionableRoomIdArray`） | `Grain{Mrr,Mmr,Atr}Room.checkIsActionableForUser(userId)`：先 `_checkAndInit()`（保证过期 ban/pick 阶段先流转），再按上述完全相同条件判定。 |
| 13 | 观战申请（`WatchWar`） | [WwModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/watchWar/model/WwModel.ts#L121-L128)：`requestedWarIdArray` 中存在 `getWarProgressInfo(v)?.getIsEnded() == false` | 服务端聚合（`watchRequestedWarIdArray`） | 复用同一趟 `GrainMpwWar.getBadgeStateForUser(userId)`：`!_isWarDeleted && !isEnded && (getPlayerBriefInfoByUserId(userId)?.getWatchRequestSrcUserIdSet().Count ?? 0) > 0`；回包同步回写 `WwModel.setRequestedWarIdArray`。 |
| 14 | 自动锦标赛报名（`AutoTourney`） | [AutoTourneys/mains/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/autoTourneys/mains/Provider.ts#L279-L282)：`PhaseId.Registration` 的 `tourneyId` 中存在 `!getIsNotifiedForRegistration(v)` | 服务端列表 + 客户端本地差集 | 服务端返回 `registrationTourneyIdArray`（`phase == Registration`）；客户端 `Lobby_BadgeStore` 与 `LocalData_Storage.getIsAutoTourneyNotified(tourneyId)` 做差集算出 `hasAutoTourneyRegistrationRed` 与 `unnotifiedRegistrationTourneyIds`。 |
| 15 | 地图审核（`MapReview`） | [NormalMapModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/normalMap/model/NormalMapModel.ts#L547-L563)：图委成员的 `getMmReviewingMaps().length > 0` | 服务端轻量计数（`reviewingMapCount`） | 非图委直接返回 `0`（零 DB 查询）；图委调 `StoreForMapEditorData.getReviewingDataCount(userId)`，仅 `SELECT encodedSlotExtraData`（跳过 `MEDIUMBLOB` 列 `encodedMap`）并过滤 `IgnoredMcUserIdList`，返回精确待审数。 |
| — | 未读邮件（`Mail`） | [MailModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mail/model/MailModel.ts#L52-L54)：`Mail_Model_MailStore.getSnapshot().hasUnread` | 前端本地组合 | `Lobby_BadgeStore` 订阅 `Mail_Model_MailStore` 实时派生 `hasUnreadMail` / `unreadMailCount`。 |
| — | 未读聊天（`Chat`） | [Chat/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/Provider.ts#L174-L176)：`Chat_Store.getSnapshot().hasAnyUnread` | 前端本地组合 | `Lobby_BadgeStore` 订阅 `Chat_Store` 实时派生 `hasUnreadChat`。 |
| — | 游客转正提示（`GuestAccount`） | `Users_Model.getIsSelfSilentAccount()` | 前端本地组合 | `Lobby_BadgeStore` 订阅 `AppSessions_AuthUserStore` 实时派生 `isSilentAccount`。 |

### 2.2 三仓受影响文件与既有测试审计表

| 仓库 | 文件 / 模块 | 角色与关键关注点 | 受影响既有测试 |
|------|-------------|------------------|----------------|
| `TinyWarsExternals` | `utils/ProtoGenerator/protoSrc/CommonProto.proto`（L4016, L4515 后） | 新增 `MessageContainer.MsgLobbyGetBadgeSummary = 8` 与消息定义。 | — |
| `TinyWarsGameServerCs` | `Twgs.Common/src/AuxiliaryTypes/MpwWarBadgeState.cs`（新建）<br>`Twgs.Common/src/Stores/StoreForMapEditorData.cs`（L79 附近）<br>`Twgs.Common/src/Net/NetRequestLimiter.cs`（L17 附近） | 新增 Orleans DTO；新增跳过 `MEDIUMBLOB` 的 `getReviewingDataCount`；新增 `NrlLobbyGetBadgeSummary(8, 5, 2)`。 | — |
| `TinyWarsGameServerCs` | `IGrainMpwWar` / `GrainMpwWar`<br>`IGrain{Mcr,Ccr,Mfr,Mrr,Mmr,Atr}Room` / 实现类<br>`IGrain{Mrr,Mmr,Atr}Manager`（**注**：实现类已存在 `getJoinedRoomIdArray(int userId)`，只需补接口声明）<br>`IGrainAutoTourneyManager` / `GrainAutoTourneyManager`（L109, L114, L168, L202） | 新增只读 badge 方法；锦标赛创建/删除/阶段变更改为 `broadcast(..., true)` 全服广播 `MsgAtGetPhaseInfo`。 | 新增 `LobbyBadgeAggregatorTests.cs` |
| `TinyWarsGameServerCs` | `Twgs.Grains.Common/src/Lobby/LobbyBadgeAggregator.cs`（新建）<br>`Twgs.MainServer/src/netMessageHandler/lobby/NmhLobbyGetBadgeSummary.cs`（新建）<br>`Twgs.MainServer/src/netMessageHandler/NmhPublics.cs`<br>`Twgs.Grains.Common/src/Users/GrainUser.cs`（L656–668）<br>`Twgs.Grains.Interfaces/src/NormalMaps/IGrainNormalMapManager.cs` & `GrainNormalMapManager.cs`（L199–205） | 无状态静态聚合器；RPC Handler；移除登录全量 `exeMmGetReviewingMaps` 推送（改为纯 RPC `reply`）并接入 `LobbyBadgeAggregator.dispatchLoginPush`。 | `Twgs.MainServer.Tests/ReconnectSyncTests.cs`（L41, L46, L65, L81, L111） |
| `TinyWarsClientInVite` | `src/lobby/model/LobbyBadgeStore.ts`（新建）<br>`src/lobby/model/LobbyBadgeGateway.ts`（新建）<br>`src/lobby/model/LobbyBadgeController.ts`（新建）<br>`src/internal.ts`（L405–451, L774 后）<br>`src/notifications/Mapping.ts`<br>`src/appSessions/AppCore.ts` | Core 响应式徽章状态层、Push/RPC 网关、防抖与单飞调度控制器。 | `tests/infra-egret-boundary.test.mjs`<br>`tests/internal-modules.test.mjs`<br>`tests/domain-read-model-registry.test.mjs`<br>`tests/app-core-bootstrap.test.mjs` |
| `TinyWarsClientInVite` | `src/users/Model.ts`（L556）<br>`src/normalMap/model/NormalMapProxy.ts`（L18）<br>`src/autoTourneys/mains/Provider.ts`（L212, L279）<br>`src/lobby/model/LobbyModel.ts` 及 10 个子域汇总型 `checkIsRed` | 移除登录冗余 `reqMpwWatchRequestedWarIdArray`；移除 `MsgMmGetReviewingMaps` Push 监听；`setIsNotifiedForRegistration` 派发通知；汇总型 `checkIsRed` 全量收口到 `Lobby_BadgeStore`。 | `tests/ws-rpc-manager.test.mjs`（L569–673）<br>`tests/auth-user-store.test.mjs`（L463）<br>新增 `tests/lobby-badge-store.test.mjs`<br>新增 `tests/lobby-badge-controller.test.mjs` |
| `TinyWarsClientInVite` | 17 个旧面板（详见第 5.4 节） | 统一替换为 `LobbyBadgeUpdated` 监听；删除 `LobbyBottomPanel` 10s `TimeTick` 轮询；零 `.exml` 改动。 | — |

> **关键守卫提前预警**：
> 1. [tests/ws-rpc-manager.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ws-rpc-manager.test.mjs#L569-L673) 严格校验客户端 `addPushListeners` 注册文件数（当前 `22`）与唯一 Push 消息集合（当前 `97`），且与服务端 `push/broadcast/replyOrPush` 静态扫描完全对齐。Phase 0D-2 **移除** `MsgMmGetReviewingMaps` Push、**新增** `LobbyBadgeGateway.ts` 的 `MsgLobbyGetBadgeSummary` Push 后，`clientPushFiles.size` 将变为 **`23`**，唯一 Push 消息总数保持 **`97`**，需同步更新该测试中的文件数与必填列表。
> 2. `Twgs.MainServer.Tests/ReconnectSyncTests.cs` 当前断言图委登录推 `9` 次、普通用户推 `8` 次；改为不再推 `exeMmGetReviewingMaps` 而统一异步推 1 次 `MsgLobbyGetBadgeSummary` 后，应同步更新断言。

### 2.3 目标架构与同步时序图

```mermaid
flowchart TD
    subgraph Server["TinyWarsGameServerCs"]
        GU["GrainUser._pushLoginBootstrapData"]
        NMH["NmhLobbyGetBadgeSummary"]
        AGG["LobbyBadgeAggregator (无状态静态)"]
        GR["MPW / 6类房间 / ATManager Grains"]
        DB["StoreForMapEditorData.getReviewingDataCount"]
        AT["GrainAutoTourneyManager (阶段变更 broadcast)"]
    end

    subgraph Client["TinyWarsClientInVite (Core)"]
        GW["Lobby_BadgeGateway (RPC + Push)"]
        CTRL["Lobby_BadgeController (400ms防抖 / 单飞 / 15s冷却)"]
        STORE["Lobby_BadgeStore (ExternalStore)"]
        LOCAL["Mail_Store / Chat_Store / AuthUserStore / AutoTourneyNotified"]
        MODEL["LobbyModel & 各域汇总型 checkIsRed"]
        UI["17个旧面板 (未来 React 导航/徽章直接订阅)"]
    end

    GU -->|"Task.Run 脱钩推送"| AGG
    NMH --> AGG
    AGG --> GR
    AGG --> DB
    AGG -->|"MsgLobbyGetBadgeSummary"| GW
    AT -.->|"MsgAtGetPhaseInfo (全服广播)"| CTRL
    GW --> CTRL
    CTRL --> STORE
    LOCAL -->|"同步派生 (零RPC)"| STORE
    STORE -->|"LobbyBadgeUpdated / subscribe"| MODEL
    STORE -->|"LobbyBadgeUpdated / subscribe"| UI
```

```mermaid
sequenceDiagram
    participant C as "Client (LobbyBadgeController)"
    participant GW as "LobbyBadgeGateway"
    participant S as "Nmh / GrainUser"
    participant A as "LobbyBadgeAggregator"
    participant G as "Domain Grains & MapEditor DB"

    Note over C,G: 1. 登录 / 断线自动重连
    S->>A: Task.Run dispatchLoginPush(userId, isMapCommittee, connId)
    A->>G: 并发查询 7 Manager + AT + reviewingMapCount (仅图委)
    A->>G: Chunk(16) 查询 MpwWar / 6类房间
    A-->>GW: push MsgLobbyGetBadgeSummary (校验 connId 归属 userId)
    GW->>C: applyServerSummary -> 写 LobbyBadgeStore & 回写 WwModel

    Note over C,G: 2. 在线期间业务变更（如对手结束回合 / 房间准备 / 收到观战申请）
    G-->>C: 既有业务 Push（如 MsgMpwCommonGetWarTimestamp）
    C->>C: 400ms 防抖合并（过滤当前战局内非回合变更）
    C->>GW: reqLobbyGetBadgeSummary (silentErrorToast: true)
    GW->>S: MsgLobbyGetBadgeSummary.C
    S->>A: collectAsync(clusterClient, userId, isMapCommittee)
    A-->>S: summary
    S-->>GW: reply MsgLobbyGetBadgeSummary.S
    GW->>C: applyServerSummary -> 仅语义变化时 dispatch LobbyBadgeUpdated

    Note over C,G: 3. 锦标赛定时进入报名期
    G-->>C: broadcast MsgAtGetPhaseInfo
    C->>C: scheduleRefresh (400ms 防抖拉取最新 registrationTourneyIdArray)
```

---

## 3. 协议改动（`TinyWarsExternals`）

### 3.1 `CommonProto.proto` 精确增量

文件：[CommonProto.proto](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto)（edition `2024`，严格保留既有字段号，绝不复用已删编号）。

1. **`MessageContainer`（L4016 `MsgCommonGetCoStatistics = 7;` 之后）**：新增 tag **`8`**：
   ```protobuf
   MsgCommonGetCoStatistics                           MsgCommonGetCoStatistics                        = 7;
   MsgLobbyGetBadgeSummary                            MsgLobbyGetBadgeSummary                         = 8;
   ```
2. **紧随 `MsgCommonGetCoStatistics` 定义结束（L4515 之后）新增 `MsgLobbyGetBadgeSummary`**：
   ```protobuf
   //////////////////////////////////////////////////////////////////////////////////////////
   //
   //////////////////////////////////////////////////////////////////////////////////////////
   message MsgLobbyGetBadgeSummary {
       message MyTurnWarInfo {
                    int32          warId                       = 1;
                    int32          warType                     = 2;
       }

       message C {
       }
       message S {
                    int32          errorCode                   = 1;
           repeated MyTurnWarInfo  myTurnWarArray              = 2;
           repeated int32          mcrActionableRoomIdArray    = 3;
           repeated int32          ccrActionableRoomIdArray    = 4;
           repeated int32          mfrActionableRoomIdArray    = 5;
           repeated int32          mrrActionableRoomIdArray    = 6;
           repeated int32          mmrActionableRoomIdArray    = 7;
           repeated int32          atrActionableRoomIdArray    = 8;
           repeated int32          watchRequestedWarIdArray    = 9;
           repeated int32          registrationTourneyIdArray  = 10;
                    int32          reviewingMapCount           = 11;
       }

                C c = 1;
                S s = 2;
   }
   ```

### 3.2 错误码与生成器执行
- **无需新增任何 `ServerErrorCode`**（复用既有 `Common_RequestTooFrequent_0000` 与 `Common_UserNotLoggedIn_0000`），**不修改** `ErrorCodeGenerator`。
- 在 `../TinyWarsExternals/utils/ProtoGenerator/` 下通过 PowerShell 执行 `& $env:ComSpec /c publish.bat`（**严禁手改任何生成产物**）。
- **避坑提醒**：`ProtoGenerator\publish.bat` 在中间步骤失败时不会中断且可能返回退出码 `0`。执行后必须检查完整输出与生成 diff（确认 `src/networks/MessageCodes.ts` 含 `MsgLobbyGetBadgeSummary = 8`、`Twgs.Common/src/proto/accessors/` 新增对应 accessor、`serverDependencies/CsharpDll/CommonProto.dll` 时间戳已更新），并以客户端 `npm run check` 与服务端 `dotnet build` 作为最终确认。

---

## 4. 服务端详细设计（`TinyWarsGameServerCs`）

### 4.1 新增 Orleans DTO 与 11 个 Grain 只读接口扩展

1. **新建 `Twgs.Common/src/AuxiliaryTypes/MpwWarBadgeState.cs`**（参照 [UserIdAndAliveInfo.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/AuxiliaryTypes/UserIdAndAliveInfo.cs) 风格）：
   ```csharp
   namespace Twgs.Common.AuxiliaryTypes;

   [GenerateSerializer]
   public sealed class MpwWarBadgeState {
       [Id(0)] public int  warId                    { init; get; }
       [Id(1)] public int  warType                  { init; get; }
       [Id(2)] public bool isDeletedOrEnded         { init; get; }
       [Id(3)] public bool isMyTurn                 { init; get; }
       [Id(4)] public bool hasUnhandledWatchRequest { init; get; }

       public MpwWarBadgeState(int warId, int warType, bool isDeletedOrEnded, bool isMyTurn, bool hasUnhandledWatchRequest) {
           this.warId                    = warId;
           this.warType                  = warType;
           this.isDeletedOrEnded         = isDeletedOrEnded;
           this.isMyTurn                 = isMyTurn;
           this.hasUnhandledWatchRequest = hasUnhandledWatchRequest;
       }
   }
   ```

2. **逐 Grain 只读接口扩展**（共 11 个接口）：

| Grain 接口与实现 | 新增方法签名 | 精确实现口径 |
|------------------|--------------|--------------|
| `IGrainMpwWar` / [GrainMpwWar.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Wars/GrainMpwWar.cs) | `Task<MpwWarBadgeState> getBadgeStateForUser(int userId)` | 先 `await this._checkAndInit()`；若 `this._isWarDeleted` 或 `mpwBriefInfo.getIsEnded()` 返回 `isDeletedOrEnded: true, isMyTurn: false, hasUnhandledWatchRequest: false`；否则返回 `warId = this._getWarId()`、`warType = mpwBriefInfo.getWarType()`、`isMyTurn = (mpwBriefInfo.getPlayerBriefInfoByPlayerIndex(mpwBriefInfo.getPlayerIndexInTurn())?.getUserId() == userId)`、`hasUnhandledWatchRequest = (mpwBriefInfo.getPlayerBriefInfoByUserId(userId)?.getWatchRequestSrcUserIdSet().Count ?? 0) > 0`。 |
| `IGrainMcrRoom` / `GrainMcrRoom.cs`<br>`IGrainCcrRoom` / `GrainCcrRoom.cs`<br>`IGrainMfrRoom` / `GrainMfrRoom.cs` | `Task<bool> checkIsActionableForUser(int userId)` | 先 `await this._checkAndInit()`；若 `_isRoomDeleted` 或 `roomInfo is null` 返回 `false`。提取共享辅助方法（例如放在 `Twgs.Grains.Common/src/Rooms/RoomBadgeHelpers.cs`）：找 `selfPlayerData = playerDataList.FirstOrDefault(v => v.getUserId() == userId)`，不存在返回 `false`；若 `!selfPlayerData.getIsReady()` 返回 `true`；否则当 `(selfPlayerData.getPlayerIndex() == ownerPlayerIndex) && (playerDataList.Count == playersCountUnneutral) && playerDataList.All(v => v.getIsReady() && (v.getUserId() is not null))` 时返回 `true`，其余返回 `false`。 |
| `IGrainMrrRoom` / `GrainMrrRoom.cs`<br>`IGrainMmrRoom` / `GrainMmrRoom.cs`<br>`IGrainAtrRoom` / `GrainAtrRoom.cs` | `Task<bool> checkIsActionableForUser(int userId)` | 先 `await this._checkAndInit()`；若 `_isRoomDeleted` 或 `roomInfo is null` 返回 `false`。提取共享辅助方法：找 `selfPlayerData`，不存在返回 `false`；若 `timeForStartSetSelfSettings is not null` 返回 `!selfPlayerData.getIsReady()`；否则当 `dataArrayForBanCo` 为空或 `All(v => v.getSrcPlayerIndex() != selfPlayerData.getPlayerIndex())` 时返回 `true`。 |
| `IGrainMrrManager` / `IGrainMmrManager` / `IGrainAtrManager` | `Task<int[]> getJoinedRoomIdArray(int userId)` | **仅需在 3 个接口中补齐声明**（已核实 `GrainMrrManager.cs:121`、`GrainMmrManager.cs:119`、`GrainAtrManager.cs:84` 均已实现该公共方法，与 `IGrain{Mcr,Ccr,Mfr}Manager` 签名完全一致）。 |
| `IGrainAutoTourneyManager` / [GrainAutoTourneyManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/AutoTourneys/GrainAutoTourneyManager.cs) | `Task<int[]> getRegistrationTourneyIdArray()` | 从 `this._phaseInfo` 过滤 `SinglePhaseInfoAccessor.getPhase(v) == GcAutoTourney.PhaseId.Registration`，返回升序去重的 `tourneyId` 数组。 |

### 4.2 `StoreForMapEditorData.getReviewingDataCount(int requesterUserId)`

修改文件：[StoreForMapEditorData.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForMapEditorData.cs)

- 新增测试钩子：`internal static Func<int, Task<int>>? GetReviewingDataCountOverrideForTest;`（供无 MySQL 的 `Twgs.MainServer.Tests` 注入）。
- 生产逻辑：
  1. 先调用 `await StoreForMapEditorData.autoReject();`（内部自带 1 小时节流，保持与 `getReviewingDataList` 一致）；
  2. 执行轻量查询——**严禁选择 `MEDIUMBLOB` 列 `encodedMap`**：
     ```sql
     SELECT encodedSlotExtraData
     FROM   MapEditorData
     WHERE  reviewStatus = @reviewStatus
     ```
  3. 逐行读取 `encodedSlotExtraData`，若非空则 `MapEditorExtraData.Parser.ParseFrom(encodedData)`，当 `getIgnoredMcUserIdList().Contains(requesterUserId)` 时跳过，其余累加 `count` 并返回。

### 4.3 无状态静态聚合服务 `Twgs.Grains.Common/src/Lobby/LobbyBadgeAggregator.cs`

- **常量**：`private const int MaxConcurrentGrainCalls = 16;`
- **单测钩子**：`internal static Action<int, bool, string>? DispatchLoginPushOverrideForTest;`（避免 `ReconnectSyncTests` 因 `Task.Run` 异步竞态产生 flaky 断言）。
- **核心方法 1：`collectAsync(IGrainFactory grainFactory, int userId, bool isMapCommittee)`**
  1. 第一阶段 `Task.WhenAll` 并发查询：
     - `IGrainMpwManager(0).getAllJoinedWarIdArrayForUser(userId)`
     - `IGrain{Mcr,Ccr,Mfr,Mrr,Mmr,Atr}Manager(0).getJoinedRoomIdArray(userId)`
     - `IGrainAutoTourneyManager(0).getRegistrationTourneyIdArray()`
     - `isMapCommittee ? StoreForMapEditorData.getReviewingDataCount(userId) : Task.FromResult(0)`
  2. 第二阶段按 `Chunk(MaxConcurrentGrainCalls)` 并发扇出（避免一次激活海量 Grain 造成瞬时尖峰）：
     - `IGrainMpwWar(warId).getBadgeStateForUser(userId)`：单次遍历同时收集 `myTurnWarArray`（`!isDeletedOrEnded && isMyTurn`）与 `watchRequestedWarIdArray`（`!isDeletedOrEnded && hasUnhandledWatchRequest`）；
     - 6 类房间各自调用 `IGrain{Mcr,Ccr,Mfr,Mrr,Mmr,Atr}Room(roomId).checkIsActionableForUser(userId)`，收集返回 `true` 的 `roomId`。
  3. 对所有 ID 列表（`myTurnWarArray` 按 `warId`、房间与观战与锦标赛列表按各自 ID）升序排序，返回确定性的 `NetMessage.Types.MsgLobbyGetBadgeSummary.Types.S`。
- **核心方法 2：`pushForUserAsync(IGrainFactory grainFactory, INetService netService, int userId, bool isMapCommittee, string connectionId)`**
  1. `var summary = await collectAsync(grainFactory, userId, isMapCommittee);`
  2. 发送前二次校验 `if (netService.getUserId(connectionId) != userId) { return; }`（防止聚合期间连接已断开或切号串包）；
  3. 构造响应包——**必须显式保留 `.MsgLobbyGetBadgeSummary` 命名模式**（供 `tests/ws-rpc-manager.test.mjs` 的 `msgExtractRegex` 静态扫描识别）：
     ```csharp
     var message = new MessageContainer();
     (message.MsgLobbyGetBadgeSummary ??= new()).S = summary;
     netService.push(connectionId, message.createNetPacket());
     ```
- **核心方法 3：`dispatchLoginPush(IGrainFactory grainFactory, INetService netService, int userId, bool isMapCommittee, string connectionId)`**
  1. 若 `DispatchLoginPushOverrideForTest is { } testOverride`，同步调用 `testOverride(userId, isMapCommittee, connectionId)` 并返回；
  2. 否则执行 `_ = Task.Run(async () => { try { await pushForUserAsync(...); } catch (Exception ex) { _logger.LogWarning(ex, "LobbyBadgeAggregator login push failed for user {UserId}", userId); } });`——**严禁在 `GrainUser` 单线程上下文内直接 `await`**，防止阻塞用户请求或造成跨 Grain 死锁。

### 4.4 `NmhLobbyGetBadgeSummary`、`NmhPublics` 与 `NetRequestLimiter`

1. **新建 `Twgs.MainServer/src/netMessageHandler/lobby/NmhLobbyGetBadgeSummary.cs`**：
   - 校验限流 `NetRequestLimiter.getLimiter(action)` → 失败回 `Common_RequestTooFrequent_0000`；
   - 校验登录 `netService.getUserId(connectionId)` → 失败回 `Common_UserNotLoggedIn_0000`；
   - 调用 `requesterUser.updateLastActivityTimestamp()` 与 `var isMapCommittee = await requesterUser.checkIsMapCommittee();`；
   - 调用 `var summary = await LobbyBadgeAggregator.collectAsync(clusterClient, requesterUserId, isMapCommittee);`；
   - 回包 `netService.reply(connectionId, requestId, response.createNetPacket())`。
2. **[NmhPublics.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/NmhPublics.cs)**：注册 `?? msg.MsgLobbyGetBadgeSummary?.C?.handle(netService, clusterClient, connectionId, requestId)`。
3. **[NetRequestLimiter.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs)**：新增：
   ```csharp
   private static readonly NetRequestLimiter NrlLobbyGetBadgeSummary = new (8, 5, 2);
   public static NetRequestLimiter getLimiter(MsgTypes.MsgLobbyGetBadgeSummary.Types.C msg) => NetRequestLimiter.NrlLobbyGetBadgeSummary;
   ```

### 4.5 `GrainUser._pushLoginBootstrapData` 与 `GrainNormalMapManager.exeMmGetReviewingMaps` 收口

1. **[GrainUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L656-L668)**：
   - 保留原有 8 条轻量推送（`Mail`、`Mrr` × 3、`Mmr` × 3、`Broadcast`）；
   - **删除** `if (this._userComplexInfo.getUserPrivilege()?.getIsMapCommittee() is true) { _ = grainFactory.GetGrain<IGrainNormalMapManager>(0).exeMmGetReviewingMaps(userId, connectionId); }`；
   - 追加：
     ```csharp
     var isMapCommittee = this._userComplexInfo.getUserPrivilege()?.getIsMapCommittee() is true;
     LobbyBadgeAggregator.dispatchLoginPush(grainFactory, this._netService, userId, isMapCommittee, connectionId);
     ```
2. **[IGrainNormalMapManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Interfaces/src/NormalMaps/IGrainNormalMapManager.cs)** 与 **[GrainNormalMapManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/NormalMaps/GrainNormalMapManager.cs#L199-L205)**：
   - 将 `exeMmGetReviewingMaps` 签名收窄为 `(int requesterUserId, string connectionId, uint requestId)`（同步检查 `NmhMmGetReviewingMaps.cs` 调用点无影响）；
   - 将内部 `this._netService.replyOrPush(...)` 改为 `this._netService.reply(connectionId, requestId, response.createNetPacket())`，彻底取消 `MsgMmGetReviewingMaps` 的服务端 Push 语义。

### 4.6 `GrainAutoTourneyManager` 阶段变更全服广播 `MsgAtGetPhaseInfo`

修改文件：[GrainAutoTourneyManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/AutoTourneys/GrainAutoTourneyManager.cs)

- 新增私有助手：
  ```csharp
  private void _broadcastPhaseInfoToOnlineUsers() =>
      this._netService.broadcast(this._encodedMsgAtGetPhaseInfo ??= this._generateEncodedMsgAtGetPhaseInfo(), true);
  ```
- 在全部 4 处阶段列表变化点调用 `_broadcastPhaseInfoToOnlineUsers()`：
  1. `checkAndCreateTourney()`（L109 `this._encodedMsgAtGetPhaseInfo = null;` 之后）；
  2. `updateTourneyPhase(int tourneyId, int phase)`（L114 `this._encodedMsgAtGetPhaseInfo = null;` 之后）；
  3. `exeAtCreateTourney(...)`（替换 L168 的单人 `this._exeAtGetPhaseInfo(...)`）；
  4. `exeAtDeleteLastTourney(...)`（替换 L202 的单人 `this._exeAtGetPhaseInfo(...)`）。
- 保留 `exeAtGetPhaseInfo` 原有 `replyOrPush` 或 RPC 响应逻辑不变（前端 `AutoTourneys_Mains_Gateway` 已注册 `MsgAtGetPhaseInfo` Push 监听）。

---

## 5. 客户端详细设计（`TinyWarsClientInVite`）

### 5.1 新增 3 个 Core 模块（零 Egret，纳入 `BOUNDARY_EXACT`）

#### 5.1.1 `src/lobby/model/LobbyBadgeStore.ts`（`Lobby_BadgeStore`）

- **数据结构（全部 `Object.freeze` 不可变）**：
  ```ts
  export interface MyTurnWarBadgeItem {
      readonly warId   : number;
      readonly warType : number;
  }

  export interface ServerBadgeSummarySnapshot {
      readonly myTurnWarArray             : readonly MyTurnWarBadgeItem[];
      readonly mcrActionableRoomIdArray   : readonly number[];
      readonly ccrActionableRoomIdArray   : readonly number[];
      readonly mfrActionableRoomIdArray   : readonly number[];
      readonly mrrActionableRoomIdArray   : readonly number[];
      readonly mmrActionableRoomIdArray   : readonly number[];
      readonly atrActionableRoomIdArray   : readonly number[];
      readonly watchRequestedWarIdArray   : readonly number[];
      readonly registrationTourneyIdArray : readonly number[];
      readonly reviewingMapCount          : number;
  }

  export interface LobbyBadgeSnapshot {
      readonly isHydrated                      : boolean;
      readonly lastSyncedAtMs                  : number | null;
      readonly server                          : ServerBadgeSummarySnapshot;
      // 派生布尔与计数（由 server + 本地 Store 实时合成）
      readonly hasMyTurnMcwWar                 : boolean;
      readonly hasMyTurnMrwWar                 : boolean;
      readonly hasMyTurnMmwWar                 : boolean;
      readonly hasMyTurnAtwWar                 : boolean;
      readonly hasMyTurnMfwWar                 : boolean;
      readonly hasMyTurnCcwWar                 : boolean;
      readonly hasAnyMyTurnWar                 : boolean;
      readonly hasMcrActionableRoom            : boolean;
      readonly hasCcrActionableRoom            : boolean;
      readonly hasMfrActionableRoom            : boolean;
      readonly hasMrrActionableRoom            : boolean;
      readonly hasMmrActionableRoom            : boolean;
      readonly hasAtrActionableRoom            : boolean;
      readonly hasAnyActionableRoom            : boolean;
      readonly hasWatchRequest                 : boolean;
      readonly unnotifiedRegistrationTourneyIds: readonly number[];
      readonly hasAutoTourneyRegistrationRed   : boolean;
      readonly hasReviewingMaps                : boolean;
      readonly hasUnreadMail                   : boolean;
      readonly hasUnreadChat                   : boolean;
      readonly isSilentAccount                 : boolean;
      readonly hasMultiCustomModeRed           : boolean;
      readonly hasMultiFreeModeRed             : boolean;
      readonly hasMultiCoopModeRed             : boolean;
      readonly hasMultiMatchModeRed            : boolean;
      readonly hasAutoTourneyModeRed           : boolean;
      readonly hasRankedModeRed                : boolean;
      readonly hasMultiPlayerRedWithoutRanked  : boolean;
      readonly hasMultiPlayerRedWithRanked     : boolean;
      readonly hasGameSettingsRed              : boolean;
      readonly hasStartButtonRed               : boolean;
      readonly revision                        : number;
  }
  ```
- **导出 API**：
  - `getSnapshot(): LobbyBadgeSnapshot`
  - `subscribe(listener: AuxiliaryTypes_ExternalStore.StoreListener<LobbyBadgeSnapshot>): () => void`
  - `applyServerSummary(summary: ServerBadgeSummarySnapshot, syncedAtMs: number): LobbyBadgeSnapshot`
  - `recomputeDerived(): LobbyBadgeSnapshot`（读取 `Chat_Store.getSnapshot().hasAnyUnread`、`Mail_Model_MailStore.getSnapshot().hasUnread`、`AppSessions_AuthUserStore.getSnapshot().auth.isSilentAccount`、以及对 `registrationTourneyIdArray` 过滤 `!LocalData_Storage.getIsAutoTourneyNotified(id)`）
  - `reset(): LobbyBadgeSnapshot`
  - **纯函数 Selector**：`selectIsRedForAllMyWars(snapshot: LobbyBadgeSnapshot, ignoreWarIdArray?: readonly number[]): boolean`（用于 `MpwSidePanel` / `MpwWarMenuPanel` 排除当前 `warId`）。
- **变化判定与通知**：
  - 比较规范化后的 `server` 各数组/计数、`isHydrated`、`hasUnreadMail`、`hasUnreadChat`、`isSilentAccount`、`unnotifiedRegistrationTourneyIds`；**无语义变化时不递增 `revision`、不触发订阅者与通知**；
  - 有变化时更新 `ExternalStore` 并调用 `Notifications_Dispatcher.dispatch("LobbyBadgeUpdated")`。
- **`src/notifications/Mapping.ts`** 新增两条事件类型：
  - `LobbyBadgeUpdated: undefined;`
  - `AutoTourneyRegistrationNotifiedChanged: undefined;`

#### 5.1.2 `src/lobby/model/LobbyBadgeGateway.ts`（`Lobby_BadgeGateway`）

- `init(): void`：幂等调用 `Networks_Manager.addPushListeners([{ msgCode : Networks_MessageCodes.MessageCodes.MsgLobbyGetBadgeSummary, callback : _onPushMsgLobbyGetBadgeSummary }], null)` 并保存卸载句柄。
- `resetForTest(): void`：执行卸载句柄。
- `reqLobbyGetBadgeSummary(options?: Networks_Manager.RpcRequestOptions)`：调用 `Networks_Manager.request("MsgLobbyGetBadgeSummary", () => {}, options)`；成功时调用 `Lobby_BadgeController.applyServerResponse(res.data)`。
- `_onPushMsgLobbyGetBadgeSummary(data)`：若 `!data.getErrorCode()`，调用 `Lobby_BadgeController.applyServerResponse(data)`。

#### 5.1.3 `src/lobby/model/LobbyBadgeController.ts`（`Lobby_BadgeController`）

- **常量**：
  - `REFRESH_DEBOUNCE_MS = 400`
  - `SOFT_REFRESH_COOLDOWN_MS = 15_000`
- **状态**：
  - `_isInitialized = false`
  - `_generation = 0`（断线/登出/`resetForTest` 时递增，丢弃在途过期响应）
  - `_debounceTimerId: ReturnType<typeof setTimeout> | null = null`
  - `_inFlightPromise: Promise<LobbyBadgeSnapshot> | null = null`
  - `_hasPendingFollowUp = false`
  - `_unsubscribeList: Array<() => void> = []`
- **`init()` 幂等安装 4 类绑定**：
  1. **本地 Store 同步联动（零网络）**：订阅 `Chat_Store`、`Mail_Model_MailStore`、`AppSessions_AuthUserStore`、以及 `Notifications_Dispatcher` 的 `"AutoTourneyRegistrationNotifiedChanged"`，触发时立即同步调用 `Lobby_BadgeStore.recomputeDerived()`。
  2. **兜底软刷新（`15s` 冷却）**：
     - 订阅 `AppSessions_NavigationStore`：当 `currentRoute.type === "Lobby"` 且上一路由不是 `"Lobby"` 时调用 `requestSoftRefresh()`；
     - 订阅 `GameShown`：调用 `requestSoftRefresh()`。
  3. **既有业务通知防抖重拉（`400ms` 合并）**：
     - **MPW**：`MsgMpwCommonGetWarTimestamp`、`MsgMpwCommonBroadcastGameStart`、`MsgMpwCommonSyncWar`、`MsgMpwCommonHandleBoot`、`MsgMpwExecuteWarOperation`
       - **战局内降噪规则**：对于 `MsgMpwCommonGetWarTimestamp` / `MsgMpwExecuteWarOperation`，若当前 `AppSessions_ActiveWarStore.getWarInstance()` 的 `warId` 等于事件 `warId`，且仅属于本局操作推进（非回合切换/非结束），跳过触发重拉；回合切换通知 `BwPlayerIndexInTurnChanged` 或战局结束才触发 `scheduleRefresh()`（防止自己或对手单回合连走 15 步打爆 `NrlLobbyGetBadgeSummary(5, 2)` 令牌桶）。
     - **房间（6 类）**：`MsgMcrGetJoinedRoomIdArray`、`MsgMcrGetRoomPlayerInfo`、`MsgMcrDeleteRoom`、`MsgMcrExitRoom`、`MsgCcrGetJoinedRoomIdArray`、`MsgCcrGetRoomPlayerInfo`、`MsgCcrDeleteRoom`、`MsgCcrExitRoom`、`MsgMfrGetJoinedRoomIdArray`、`MsgMfrGetRoomPlayerInfo`、`MsgMfrDeleteRoom`、`MsgMfrExitRoom`、`MsgMrrGetJoinedRoomIdArray`、`MsgMrrSetBannedCoIdArray`、`MsgMrrSetSelfSettings`、`MsgMrrDeleteRoomByServer`、`MsgMmrGetJoinedRoomIdArray`、`MsgMmrSetBannedCoIdArray`、`MsgMmrSetSelfSettings`、`MsgMmrDeleteRoomByServer`、`MsgAtrGetJoinedRoomIdArray`、`MsgAtrSetBannedCoIdArray`、`MsgAtrSetSelfSettings`、`MsgAtrDeleteRoomByServer`。
     - **观战**：`MsgMpwWatchGetIncomingInfo`、`MsgMpwWatchHandleRequest`、`MsgMpwWatchDeleteWatcher`。
     - **锦标赛**：`MsgAtGetPhaseInfo`、`MsgAtCreateTourney`、`MsgAtDeleteLastTourney`。
     - **审图**：`MsgMmReviewMap`、`MsgMmAddIgnoredReviewingMap`、`MsgMeSubmitNormalMap`（注：`MsgMmReviewMap` / `MsgMmAddIgnoredReviewingMap` / `MsgMeSubmitNormalMap` 仅在确实影响待审集合时触发，无副作用）。
     - *(实施时需对照 `src/notifications/Mapping.ts` 逐条核实事件名拼写；若某写操作未派发通知，可在对应 Proxy 补派或在 `Mapping.ts` 确认。)*
  4. **注册到 `AppSessions_DomainReadModelRegistry`**：
     - `id: "Lobby_BadgeController"`, `scope: "user"`, `reconnectPolicy: "none"`（重连时服务端 `_pushLoginBootstrapData` 已主动推送 1 次）；
     - `onNetworkDisconnected`：递增 `_generation`、清理防抖定时器、复位 `_hasPendingFollowUp = false`、清空 `_inFlightPromise = null`（保留旧快照防闪烁）；
     - `onUserLogout` / `onResetForTest`：递增 `_generation`、清理定时器与在途状态、调用 `Lobby_BadgeStore.reset()`。
- **核心导出方法**：
  - `applyServerResponse(data: MsgLobbyGetBadgeSummaryS): void`：
    - 映射为 `ServerBadgeSummarySnapshot` 写入 `Lobby_BadgeStore.applyServerSummary(summary, Date.now())`；
    - 同步调用 `WatchWar_Model_WwModel.setRequestedWarIdArray([...summary.watchRequestedWarIdArray])`（确保 `LobbyStartPanel` 与 `WwHandleRequestWarsPanel` 零断层）。
  - `scheduleRefresh(): void`：未登录时直接忽略；否则重置 `400ms` 定时器；若触发时已有 `_inFlightPromise`，置 `_hasPendingFollowUp = true`。
  - `requestSoftRefresh(): void`：未登录时忽略；若 `isHydrated && lastSyncedAtMs != null && (Date.now() - lastSyncedAtMs < SOFT_REFRESH_COOLDOWN_MS)` 则跳过；否则调用 `refreshNow()`。
  - `refreshNow(): Promise<LobbyBadgeSnapshot>`：单飞执行 `Lobby_BadgeGateway.reqLobbyGetBadgeSummary({ silentErrorToast : true })`；在 `finally` 中若 `_generation` 未变且 `_hasPendingFollowUp` 为 `true`，清空标记并再调度一次 `scheduleRefresh()`（或立即补拉）。
  - `ensureHydrated(): Promise<LobbyBadgeSnapshot>`：若 `!Users_Model.getIsLoggedIn()` 直接返回当前快照；若 `Lobby_BadgeStore.getSnapshot().isHydrated` 直接返回当前快照（**零 RPC**）；否则复用 `_inFlightPromise` 或发起一次 `refreshNow()`。
- **接入 [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts)**：
  - 在 `bootstrap()` 中（`Users_Model.init()` 与 `WatchWar_Model_WwProxy.init()` 之后）调用 `Lobby_BadgeGateway.init()` 与 `Lobby_BadgeController.init()`；
  - 在 `resetForTest()` 中调用 `Lobby_BadgeController.resetForTest()` 与 `Lobby_BadgeGateway.resetForTest()`。

### 5.2 登录引导与旧代理清理

1. **[Users/Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L556)**：
   - 删除 `_applyLoginSuccessCommon` 中的 `WatchWar_Model_WwProxy.reqMpwWatchRequestedWarIdArray();`（由 `MsgLobbyGetBadgeSummary` 登录推送统一回写 `WwModel`）；若该文件再无其他引用，移除 `WatchWar_Model_WwProxy` 导入。
2. **[NormalMapProxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/normalMap/model/NormalMapProxy.ts#L18)**：
   - 从 `addPushListeners` 移除 `MsgMmGetReviewingMaps` 条目及 `_onPushMsgMmGetReviewingMaps`（保留 `reqMmGetReviewingMaps` RPC 供 `MmReviewListPanel` 打开时按需拉取）。
3. **[AutoTourneys/mains/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/autoTourneys/mains/Provider.ts#L212)**：
   - `setIsNotifiedForRegistration(tourneyId, isNotified)` 写入 `LocalData_Storage` 后派发 `Notifications_Dispatcher.dispatch("AutoTourneyRegistrationNotifiedChanged")`，确保点击报名菜单后红点立刻熄灭。

### 5.3 `LobbyModel` 与各域汇总型 `checkIsRed` 透明收口

| 文件 | 改为读取 `Lobby_BadgeController.ensureHydrated()` + `Lobby_BadgeStore` 的函数 | **显式保留不变**（列表逐行详情计算） |
|------|--------------------------------------------------------------------------------|--------------------------------------|
| `src/lobby/model/LobbyModel.ts` | 全部 9 个函数：`checkIsRedForStartButton`、`checkIsRedForGameSettings`、`checkIsRedForMultiPlayer`、`checkIsRedForRankedMode`、`checkIsRedForMultiCustomMode`、`checkIsRedForMultiFreeMode`、`checkIsRedForMultiCoopMode`、`checkIsRedForMultiMatchMode`、`checkIsRedForAutoTourneyMode` | — |
| `src/multiPlayerWar/model/MpwModel.ts` | `checkIsRedForMyMcwWars`、`checkIsRedForMyMrwWars`、`checkIsRedForMyMmwWars`、`checkIsRedForMyAtwWars`、`checkIsRedForMyMfwWars`、`checkIsRedForMyCcwWars`、`checkIsRedForAllMyWars(ignoreWarIdArray)` | `checkIsRedForMyWar(progressInfo)` |
| `src/multiCustomRoom/model/McrModel.ts` | `checkIsRed()` | `checkIsRedForRoom(roomId)` |
| `src/coopCustomRoom/model/CcrModel.ts` | `checkIsRed()` | `checkIsRedForRoom(roomId)` |
| `src/multiFreeRoom/model/MfrModel.ts` | `checkIsRed()` | `checkIsRedForRoom(roomId)` |
| `src/multiRankRoom/model/MrrModel.ts` | `checkIsRed()` | `checkIsRedForRoom(roomId)` |
| `src/multiMatchRoom/model/MmrModel.ts` | `checkIsRed()` | `checkIsRedForRoom(roomId)` |
| `src/autoTourneys/rooms/Provider.ts` | `checkIsRed()` | `checkIsRedForRoom(roomId)` |
| `src/watchWar/model/WwModel.ts` | `checkIsRed()` | — |
| `src/autoTourneys/mains/Provider.ts` | `checkIsRedForRegistration()` | — |
| `src/normalMap/model/NormalMapModel.ts` | `checkIsRedForMapManagement()`、`checkIsRedForMmReviewingMaps()` | — |

### 5.4 17 个旧面板统一接线清单（零 `.exml` 改动）

| 分组 | 面板文件 | 删除的旧监听 / 轮询 | 新增监听与行为 |
|------|----------|---------------------|----------------|
| 核心大厅（4） | [LobbyPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lobby/view/LobbyPanel.ts) | `MsgMcrGetRoomPlayerInfo`、`MsgMfrGetRoomPlayerInfo`、`MsgCcrGetRoomPlayerInfo`、`MsgMrrGetJoinedRoomIdArray`、`MsgMpwCommonGetWarProgressInfo`、`MsgMpwWatchGetRequestedWarIdArray` | 订阅 `LobbyBadgeUpdated` → 刷 `_updateBtnMultiPlayer()` 与 `_updateBtnRanking()` |
| 核心大厅 | [LobbyBottomPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lobby/view/LobbyBottomPanel.ts) | **删除 `TimeTick` 10s 轮询** + `MsgUserCompleteAccount`（仅红点用途）+ 若仅用于红点的 `MsgChat*` 监听 | 订阅 `LobbyBadgeUpdated` → 刷 `_updateImgStart()`、`_updateImgProfileRed()`、`_updateBtnChat()` |
| 核心大厅 | [LobbyTopRightPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lobby/view/LobbyTopRightPanel.ts) | `MsgMailGetAllMailArray`、`MsgMailGetMail`、`MsgMailDeleteMail`、`MsgMailSetIsNew` | 订阅 `LobbyBadgeUpdated` → 刷 `_updateRedForBtnSettings()` |
| 核心大厅 | [LobbyStartPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lobby/view/LobbyStartPanel.ts) | — | 订阅 `LobbyBadgeUpdated` → 对已展开的 `listCommand0/1/2` 调用现成刷新方法重绘红点 |
| 二级主菜单（8） | [McrMainMenuPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiCustomRoom/view/McrMainMenuPanel.ts)<br>[CcrMainMenuPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/coopCustomRoom/view/CcrMainMenuPanel.ts)<br>[MfrMainMenuPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiFreeRoom/view/MfrMainMenuPanel.ts)<br>[MmrMainMenuPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiMatchRoom/view/MmrMainMenuPanel.ts)<br>[MrrMainMenuPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiRankRoom/view/MrrMainMenuPanel.ts)<br>[AtrMainMenuPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/autoTourneys/rooms/views/AtrMainMenuPanel.ts)<br>[SpmMainMenuPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerMode/view/SpmMainMenuPanel.ts)<br>[WwMainMenuPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/watchWar/view/WwMainMenuPanel.ts) | 移除各自零散的 `MsgMcrGetRoomPlayerInfo`、`MsgMfrGetRoomPlayerInfo`、`MsgCcrGetRoomPlayerInfo`、`MsgMrrGetJoinedRoomIdArray`、`MsgMpwCommonGetWarProgressInfo`、`MsgMpwWatchGetRequestedWarIdArray` | 统一订阅 `LobbyBadgeUpdated` → 调本面板既有红点刷新方法（`checkIsRed*` 已透明走 `Lobby_BadgeStore`，零 N+1；且保持其他非红点功能监听不动） |
| 战局内（2） | [MpwSidePanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/view/MpwSidePanel.ts#L673-L680)<br>[MpwWarMenuPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/view/MpwWarMenuPanel.ts) | — | 订阅 `LobbyBadgeUpdated` → 刷 `_updateBtnMenu()` / `_updateBtnGotoWarList()`。*(优化 `MpwSidePanel._updateBtnMenu()`：改为读取 `Lobby_BadgeStore.selectIsRedForAllMyWars(snap, [warId]) || snap.server.watchRequestedWarIdArray.includes(warId)`，彻底去掉 `getWatchIncomingInfo(warId)` 的额外 RPC。)* |
| 设置与图管（3） | [UserSettingsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserSettingsPanel.ts)<br>[UserGameManagementPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserGameManagementPanel.ts)<br>[MmMainMenuPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapManagement/view/MmMainMenuPanel.ts) | `MsgMailSetIsNew`、`MsgMailGetAllMailArray`、`MsgMmGetReviewingMaps`（仅红点用途） | 统一订阅 `LobbyBadgeUpdated` → 刷各自红点按钮 |

### 5.5 `src/internal.ts` 导出顺序与 TDZ 核查
- `export * as Lobby_BadgeStore from "./lobby/model/LobbyBadgeStore.ts";`：置于 `Notifications_Dispatcher`（L451）**之后**（确保 `AuxiliaryTypes_ExternalStore`、`AppSessions_AuthUserStore`、`Chat_Store`、`LocalData_Storage`、`Mail_Model_MailStore`、`Notifications_Dispatcher` 全部先于其导出，零 TDZ）。
- `export * as Lobby_BadgeGateway from "./lobby/model/LobbyBadgeGateway.ts";` 与 `export * as Lobby_BadgeController from "./lobby/model/LobbyBadgeController.ts";`：置于 `WatchWar_Model_WwModel`（L774）**之后**（`src/internal.ts` 末尾区域），确保所有依赖的模型、Store 与 `DomainReadModelRegistry` 全部就绪。
- 将以下 3 个文件加入 [tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs) 的 `BOUNDARY_EXACT`（因为 `src/lobby/` 不在 `BOUNDARY_PREFIXES` 中）：
  - `'src/lobby/model/LobbyBadgeStore.ts'`
  - `'src/lobby/model/LobbyBadgeGateway.ts'`
  - `'src/lobby/model/LobbyBadgeController.ts'`

---

## 6. 受影响既有测试、新增测试清单与关键坑点排查

### 6.1 服务端既有与新增测试
1. **更新 [ReconnectSyncTests.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer.Tests/ReconnectSyncTests.cs)**：
   - 接入 `LobbyBadgeAggregator.DispatchLoginPushOverrideForTest` 记录登录推次数与 `isMapCommittee` 参数；
   - 断言无论 `isMapCommittee` 真假，原 `scope.Bootstrap.Calls.Count` 恒为 **`8`**（不再推 `exeMmGetReviewingMaps`），且 `LobbyBadgeAggregator` 登录推恒触发 **`1`** 次并携带正确的 `isMapCommittee`。
2. **新增 `Twgs.MainServer.Tests/LobbyBadgeAggregatorTests.cs`**：
   - 覆盖全部 12 项服务端红点口径等价：6 类 MPW（含已结束/已删除战局过滤、单次 `getBadgeStateForUser` 同时产出 `myTurnWarArray` 与 `watchRequestedWarIdArray`）、`Mcr/Ccr/Mfr`（未准备、房主满人全准备、房主未满人、普通玩家已准备）、`Mrr/Mmr/Atr`（ban 期未 ban / 已 ban、pick 期未准备 / 已准备）、`registrationTourneyIdArray` 升序；
   - 图委 `reviewingMapCount` 调用 `StoreForMapEditorData.GetReviewingDataCountOverrideForTest` 并正确返回，非图委恒返回 `0` 且**零调用** DB；
   - 分块并发：>16 局战局全部正确汇总不漏项；
   - `NmhLobbyGetBadgeSummary`：未登录返回 `Common_UserNotLoggedIn_0000`、触发限流返回 `Common_RequestTooFrequent_0000`；
   - `GrainAutoTourneyManager`：自动创建、手动创建、删除及阶段更新均调用 `broadcast(..., true)` 全服广播 `MsgAtGetPhaseInfo`。

### 6.2 客户端既有与新增测试
1. **更新 [tests/ws-rpc-manager.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ws-rpc-manager.test.mjs#L569-L673)**：
   - `clientPushFiles.size` 由 `22` 改为 **`23`**；
   - 唯一 Push 数保持 **`97`**；
   - 必填 Push 列表以 `'MsgLobbyGetBadgeSummary'` 替换 `'MsgMmGetReviewingMaps'`。
2. **更新 [tests/auth-user-store.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/auth-user-store.test.mjs#L463)**：移除冗余的 `reqMpwWatchRequestedWarIdArray` mock（并可反向断言登录流程不再发该请求）。
3. **更新 `tests/domain-read-model-registry.test.mjs` / `tests/app-core-bootstrap.test.mjs`**：同步 `Lobby_BadgeController` 注册项与 `resetForTest()` 清理断言。
4. **新增 `tests/lobby-badge-store.test.mjs`**：
   - 全部派生布尔值与组合关系（对齐旧 `LobbyModel` 真值表）；
   - `selectIsRedForAllMyWars(snap, [currentWarId])` 排除当前战局；
   - 锦标赛 `registrationTourneyIdArray` 与 `LocalData_Storage.getIsAutoTourneyNotified` 差集及 `AutoTourneyRegistrationNotifiedChanged` 联动；
   - `Mail` / `Chat` / `Guest` 本地 Store 变化同步驱动，无语义变化不递增 `revision`、不派发 `LobbyBadgeUpdated`。
5. **新增 `tests/lobby-badge-controller.test.mjs`**：
   - 登录 Push 水合 + 回写 `WwModel.setRequestedWarIdArray`；
   - 多次业务 Push 在 `400ms` 内防抖合并为 **1 次** RPC；
   - 单飞 in-flight 期间到达新事件触发 follow-up 补拉；
   - 战局内对当前 `ActiveWar` 的非回合操作降噪，不发冗余请求；
   - 回大厅与 `GameShown` 的 `15s` 冷却逻辑；
   - 未登录时 `ensureHydrated()` 短路不发网；
   - 断线取消防抖并保留旧快照，登出彻底 `reset()`；
   - 透明收口后调用 `LobbyModel.checkIsRedForStartButton()` 在已水合时触发 **0 次**额外 RPC。

### 6.3 6 项关键坑点提前预警
1. **`GrainUser._pushLoginBootstrapData` 防死锁**：必须经 `Task.Run` 脱钩推送，严禁在单线程 `GrainUser` 调度器内 `await` 跨 Grain 聚合。
2. **`ReconnectSyncTests` 防竞态**：通过 `LobbyBadgeAggregator.DispatchLoginPushOverrideForTest` 同步拦截断言，避免后台 `Task.Run` 导致测试偶发失败。
3. **保留 `.MsgLobbyGetBadgeSummary` 静态正则特征**：`LobbyBadgeAggregator.pushForUserAsync` 必须直接访问 `.MsgLobbyGetBadgeSummary`，以通过 `tests/ws-rpc-manager.test.mjs` 的跨仓 Push 对齐守卫。
4. **`StoreForMapEditorData.getReviewingDataCount` 严禁读取 `encodedMap`**：SQL 仅查 `encodedSlotExtraData`，且必须保留 `autoReject()` 与 `IgnoredMcUserIdList` 过滤。
5. **`Mcr/Ccr/Mfr` 房主可开局口径一致**：务必与 `exeStartWar` 对齐（Dummy 为实账号且 `isReady == true`）。
6. **战局内高频事件降噪**：确保自己或对手单回合连走 15 步不会击穿 `NrlLobbyGetBadgeSummary(5, 2)` 令牌桶。

---

## 7. 分阶段实施清单与全量验收方案

### Phase 1：协议改动与双端生成（`TinyWarsExternals`）
1. 按第 3.1 节编辑 `../TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`（tag `8` + `MsgLobbyGetBadgeSummary`）。
2. 在 `../TinyWarsExternals/utils/ProtoGenerator/` 执行 `& $env:ComSpec /c publish.bat`，核对 `MessageCodes.ts`、`src/proto/schema/`、`Twgs.Common/src/proto/accessors/` 与 `CommonProto.dll`。

### Phase 2：服务端聚合、广播与单测（`TinyWarsGameServerCs`）
1. 新建 `Twgs.Common/src/AuxiliaryTypes/MpwWarBadgeState.cs`；在 `StoreForMapEditorData.cs` 新增 `getReviewingDataCount`；在 `NetRequestLimiter.cs` 新增 `NrlLobbyGetBadgeSummary(8, 5, 2)`。
2. 扩展 `IGrainMpwWar` / 6 类房间 Grain / `IGrain{Mrr,Mmr,Atr}Manager` 接口 / `IGrainAutoTourneyManager`；抽公共房间可操作判定帮助类。
3. 新建 `Twgs.Grains.Common/src/Lobby/LobbyBadgeAggregator.cs` 与 `Twgs.MainServer/src/netMessageHandler/lobby/NmhLobbyGetBadgeSummary.cs` 并注册 `NmhPublics.cs`。
4. 改造 `GrainUser._pushLoginBootstrapData`、`GrainNormalMapManager.exeMmGetReviewingMaps` 与 `GrainAutoTourneyManager` 阶段变更全服广播。
5. 更新 `ReconnectSyncTests.cs`，新增 `LobbyBadgeAggregatorTests.cs`。

### Phase 3：客户端状态层、透明收口与 17 面板接线（`TinyWarsClientInVite`）
1. 新建 `LobbyBadgeStore.ts`、`LobbyBadgeGateway.ts`、`LobbyBadgeController.ts`，注册 `src/internal.ts`、`src/notifications/Mapping.ts`、`tests/infra-egret-boundary.test.mjs` 与 `AppCore.ts`。
2. 清理 `Users/Model.ts` 登录冗余 `reqMpwWatchRequestedWarIdArray()` 与 `NormalMapProxy.ts` 的 `MsgMmGetReviewingMaps` Push 监听；在 `AutoTourneys/mains/Provider.ts` 派发 `AutoTourneyRegistrationNotifiedChanged`。
3. 透明收口 `LobbyModel.ts` 与全部 10 个子域汇总型 `checkIsRed()`（保留单行详情计算）。
4. 按第 5.4 节完成 17 个旧面板统一订阅 `LobbyBadgeUpdated` 并删除 `LobbyBottomPanel` 10s `TimeTick` 轮询。
5. 更新 `ws-rpc-manager.test.mjs`、`auth-user-store.test.mjs`、`domain-read-model-registry.test.mjs` / `app-core-bootstrap.test.mjs`，新增 `lobby-badge-store.test.mjs` 与 `lobby-badge-controller.test.mjs`。

### Phase 4：全量自动化回归与本地真机 `Twgs.MainServer` + MySQL E2E 验收
1. **服务端验证**（`d:\Project\TinyWars\TinyWarsGameServerCs`）：
   ```powershell
   dotnet build TinyWarsGameServerCs.sln --no-restore --disable-build-servers -m:1 --verbosity minimal
   dotnet test TinyWarsGameServerCs.sln --no-build --disable-build-servers -m:1 --verbosity minimal
   ```
2. **客户端验证**（`d:\Project\TinyWars\TinyWarsClientInVite`）：
   ```powershell
   npm run check
   npm test
   npm run testEgretCircleRef
   npm run build
   ```
   并对新增/修改的 Core TS 文件运行 `npx eslint`。
3. **6 项真机浏览器 E2E 验收要点**（`chrome-devtools-local` MCP + 本地 `Twgs.MainServer` + MySQL）：
   - 登录抓包（WS 帧）：确认收到服务端主动推送的 `MsgLobbyGetBadgeSummary`，**不再出现** `MsgMpwWatchGetRequestedWarIdArray`，图委账号**不再出现**登录推送的 `MsgMmGetReviewingMaps`。
   - 大厅驻留 30 秒：零 `TimeTick` 红点轮询请求，零 `MsgMpwCommonGetWarProgressInfo` / `MsgMcrGetRoomPlayerInfo` 扇出请求。
   - 双账号联机：A 结束回合后 B 的大厅/二级菜单/战局内 `MpwSidePanel` 红点在 `<1s` 内实时点亮（B 在该局内时排除当前 `warId` 精确不亮）。
   - 房间与观战：A 创建房间邀请/满人准备、发起观战申请，B 红点实时点亮；B 准备/处理观战后立即熄灭。
   - 自动锦标赛：触发创建锦标赛，在线玩家实时收到 `MsgAtGetPhaseInfo` 并点亮报名红点；点击报名菜单后红点立即熄灭（本地已读联动）。
   - 图委按需审图：新图提审后图委切回大厅（超过 15s 冷却）红点亮起；打开 `MmReviewListPanel` 才触发 `MsgMmGetReviewingMaps` RPC 拉取列表。

---

### Phase 4 验收记录（2026-12-27）

- **三仓基线提交**：
  - `TinyWarsExternals`: `3c893f05c`（Phase 1：`MsgLobbyGetBadgeSummary` 协议与 `CommonProto.dll`）
  - `TinyWarsGameServerCs`: `8b1e3b80`（Phase 2：无状态 `LobbyBadgeAggregator`、锦标赛阶段全服广播、图委登录去大包与单测）
  - `TinyWarsClientInVite`: `6d761305`（Phase 3：`LobbyBadgeStore` / `Gateway` / `Controller`、汇总型 `checkIsRed` 收口与 17 个旧面板接线）
- **全量自动化回归**：
  - **服务端**（`TinyWarsGameServerCs`）：
    - `dotnet build TinyWarsGameServerCs.sln --no-restore --disable-build-servers -m:1 --verbosity minimal`：exit `0`（0 警告，0 错误）。
    - `dotnet test TinyWarsGameServerCs.sln --no-build --disable-build-servers -m:1 --verbosity minimal`：**116 / 116 pass**（0 失败，0 跳过）。
  - **客户端**（`TinyWarsClientInVite`）：
    - `npm run check` (`tsc --noEmit`)：exit `0`。
    - `npm test`：**736 / 736 pass**（0 失败，0 跳过；含 `lobby-badge-store.test.mjs`、`lobby-badge-controller.test.mjs`、`ws-rpc-manager.test.mjs`、`auth-user-store.test.mjs`、`infra-egret-boundary.test.mjs`、`internal-modules.test.mjs`、`app-core-bootstrap.test.mjs`、`domain-read-models-lifecycle.test.mjs`、`reconnect-sync.test.mjs`）。
    - `npm run testEgretCircleRef`：**7 / 7 pass**。
    - `npm run build` (`tsc && vite build`)：exit `0`（`1.44s`）。
    - `npx eslint`（20 个 Phase 3 Core 文件）：新增文件（`LobbyBadgeStore.ts`、`LobbyBadgeGateway.ts`、`LobbyBadgeController.ts`、`LobbyModel.ts`）与所有 Phase 3 改动行 **0 错误 / 0 警告**；其余 10 个老文件未触碰行存在 60 处存量 lint 错误（未改动无关代码）。
- **本地真机 `Twgs.MainServer`（`DevelopmentA`, `ws://127.0.0.1:4000`）+ MySQL（`TinywarsLegacy`）+ Chrome（`chrome-devtools-local` MCP，复用既有 Vite `http://127.0.0.1:5173`）6 项 E2E 验收**：
  1. **登录 WS 抓包（普通账号 `p0d2_a` + 图委账号 `p0d2_mc`）**：双账号登录进入 `Lobby`（`LobbyPanel`/`LobbyBottomPanel`/`LobbyTopRightPanel`）均收到服务端主推 `MsgLobbyGetBadgeSummary`（`dir=in, requestId=0`）；**0** 条 `MsgMpwWatchGetRequestedWarIdArray`；图委账号登录期间 **0** 条 `MsgMmGetReviewingMaps`（`reviewingMapCount=0`）。*(实测记录：登录切大厅瞬间面板调用 `ensureHydrated()` 抢跑了异步 `Task.Run` 推送，两端各合并发起 1 次单飞 `MsgLobbyGetBadgeSummary` RPC `requestId=6` 并于 `20–30ms` 内返回，无多余扇出。)*
  2. **大厅驻留 31 秒**：共 8 帧（4 组 `MsgCommonHeartbeat` 请求/回包），**0** 条 `MsgLobbyGetBadgeSummary`，**0** 条 N+1 扇出消息（`MsgMpwCommonGetWarProgressInfo` / `MsgMcrGetRoomPlayerInfo` 等）。
  3. **双账号联机回合切换与战局内排除 `currentWarId`**：
     - 局 1（`warId=2`）：`p0d2_a` 结束 P1 回合（`t0=1798366151177`），`p0d2_b` 于 `1798366151623`（**446ms**，`< 1s`）收到 `MsgLobbyGetBadgeSummary` 返回 `myTurnWars=[{warId:2,warType:1}]`，`LobbyBottomPanel._imgStart` 与 `McrMainMenuPanel._btnContinueWar` 均点亮；
     - `p0d2_b` 进入 `warId=2` 后：`myTurnWarArray` 仍含 `warId=2`，`selectIsRedForAllMyWars(snap, [2]) === false`，`MpwSidePanel._btnMenu` 红点精确不亮；
     - 保持 `p0d2_b` 在 `warId=2` 内，`p0d2_a` 创建并开局 `warId=3` 后结束 P1 回合（`t1=1798366196318`），`p0d2_b` 于 `1798366196742`（**424ms**，`< 1s`）更新 `myTurnWars=[{warId:2,warType:1},{warId:3,warType:1}]`，`selectIsRedForAllMyWars(snap, [2]) === true`，`MpwSidePanel._btnMenu` 红点立即点亮。
  4. **房间与观战红点**：
     - 房间（`roomId=4`）：`p0d2_b` 加入后 `mcrActionableRoomIdArray=[4]`、`McrMainMenuPanel._btnMyRoom` 点亮；`p0d2_b` 准备后自身 `mcrActionableRoomIdArray=[]`（红点熄灭），房主 `p0d2_a` 变为 `mcrActionableRoomIdArray=[4]`（满人全准备可开局）。
     - 观战：`p0d2_mc` 对 `warId=2` 的 `p0d2_b` 发起观战申请后，`p0d2_b` 收到 `MsgMpwWatchGetIncomingInfo` 推送并触发防抖 `MsgLobbyGetBadgeSummary` 返回 `watch=[2]`、`WwModel.getRequestedWarIdArray()=[2]`、`WwMainMenuPanel._btnHandleRequest` 点亮；拒绝申请后 `watch=[]`、`WwModel.getRequestedWarIdArray()=[]`、红点熄灭。
  5. **自动锦标赛全服广播与本地已读联动**：`p0d2_mc` 调用 `reqAtCreateTourney()` 成功后，`p0d2_b` 实时收到广播 `MsgAtGetPhaseInfo`（`dir=in, requestId=0, phases=[{id:1,phase:1}]`），经防抖拉取 `MsgLobbyGetBadgeSummary` 得到 `regTourneys=[1]`、`unnotified=[1]`、`AtrMainMenuPanel._btnRegister` 点亮；执行 `setIsNotifiedForRegistration(1, true)` 后 `unnotified` 与 `hasAutoTourneyRegistrationRed` **同步**置空/置 `false`、按钮红点熄灭，且后续 **0** 条 `MsgLobbyGetBadgeSummary` RPC；随后 `reqAtDeleteLastTourney()` 成功，`p0d2_b` 实时收到 `MsgAtGetPhaseInfo`（`phases=[]`）并同步清空 `regTourneys=[]`。*(实测备注：调用 `setIsNotifiedForRegistration` 的同步微任务内 `_updateBtnRegister` 为 `async`，下一 tick 完成置 `false` 并已实测确认 `btnRegRedAfterTick=false`。)*
  6. **图委 15 秒冷却按需审图**：`p0d2_mc` 离开 `Lobby` 路由至 `SpmWarList`，`p0d2_a` 提交有效新图（`mapRawDataErrorCode=0, needReview=true`）后，`p0d2_mc` 收到的 `MsgMmGetReviewingMaps` 帧数仍为 **0**；等待 `23,080ms`（`> 15,000ms` 冷却）后 `gotoLobby()` 触发 1 次 `MsgLobbyGetBadgeSummary` RPC 并返回 `reviewingMapCount=1`，`LobbyTopRightPanel._btnSettings`、`UserSettingsPanel._btnGameManagement`、`UserGameManagementPanel._btnMapManagement`、`MmMainMenuPanel._btnReviewMap` 全部点亮且此时 `MsgMmGetReviewingMaps` 总帧数仍为 **0**；最后打开 `MmReviewListPanel` 才按需发出并收到 **1** 对 `MsgMmGetReviewingMaps` RPC（`requestId=51`），列表渲染 `1` 条且匹配提审者 `p0d2_a`。
  - **控制台卫生**：`tabB` 与 `tabMc` 零 `pageerror` / 零 `unhandledrejection` / 零 `console.error`；`tabA` 仅产生 2 条因测试脚本在 `reqMcrStartWar` 后缓存旧 `getJoinedMpwIdArray()` 导致误调 `gotoMultiPlayerWar(undefined)` 与重复打开面板触发的脚本级 rejection（与红点链路无关）。
- **清理确认**：已关闭全部 3 个测试标签页、停止本次启动的 `Twgs.MainServer` 守护进程（保留预存 Vite PID `34116` 未动）、删除临时脚本 `seed-p0d2-users.mjs`，并清理 MySQL 中测试行（恢复至基线：`User=211`、`UserSession=1`、`McrRoom=0`、`MpwOngoingWar=0`、`AutoTourney=0`、`MapEditorData=17` / 待审 `0`、`Mail=3`，`babygogogo` 与 `babytest1..4` 完好）。未在仓库或文档写入任何密码或 Token；未改动根 `README.md`；未执行 `git stage` / `git commit`。
