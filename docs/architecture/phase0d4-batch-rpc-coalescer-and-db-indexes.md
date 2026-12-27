# Phase 0D-4：批量 RPC、客户端合批器、限流调优与数据库二级索引设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录引入 React + Tailwind 之前 **Phase 0D-4**（三仓联动：9 域 23 条批量 RPC 协议 + 1 个通用批量参数错误码、MySQL 7 处二级索引幂等迁移与批量防幽灵查库、服务端 9 个 Manager Grain 批量存在性过滤 + 13 组实体/单例 Grain 只读方法与分级并发/限流、`CachedDataAccessor` 原生 `fetchBatch` 分层冲刷合批引擎、24 个 `ReadResource` 单轨合批接入、3 个旧面板定向适配与全量回归测试）的精确设计与验收方案。  
> **对齐状态**：已于 2026-12-27 完成三仓只读审计并通过 `/grill-me` 确认全部 5 项核心决策，可直接进入实施。  
> **前置假设**：[phase0a-react-runtime-hardening.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0a-react-runtime-hardening.md)（Phase 0A）、[phase0b-auth-session-reconnect.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0b-auth-session-reconnect.md)（Phase 0B）、[phase0c-core-board-split-and-react-prep.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0c-core-board-split-and-react-prep.md)（Phase 0C）、[phase0d1-res-manifest-slim-and-board-resolver.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0d1-res-manifest-slim-and-board-resolver.md)（Phase 0D-1）、[phase0d2-lobby-badge-aggregation.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0d2-lobby-badge-aggregation.md)（Phase 0D-2）与 [phase0d3-chat-incremental-sync.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0d3-chat-incremental-sync.md)（Phase 0D-3）均已验收通过。

---

## 1. 背景、目标、已确认的 5 项关键决策与非目标（Goals & Non-Goals）

### 1.1 背景与目标
前端计划将除**战场棋盘**与**全屏交互式地图预览**外的全部 UI 重构为 **React + Tailwind**（不做 URL 路由），Egret 仅保留战场棋盘与地图预览渲染。  
在引入 React 之前，当前网络数据拉取与数据库查询链路存在以下 5 个结构性瓶颈：

1. **列表页 N+1 RPC 风暴**：未来 React 列表组件挂载时，每行会独立调用 `useReadResource(resource, id)`。在房间大厅（`Mcr`/`Ccr`/`Mfr`/`Mrr`/`Mmr`/`Atr`）、我的战局（[MpwMyWarListPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/view/MpwMyWarListPanel.ts)）、观战页（[MpwSpectatePanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/view/MpwSpectatePanel.ts)）、在线玩家/排行榜/战役/肉鸽/录像列表等场景会瞬间扇出 20–100 个单 ID RPC，频繁撞上单消息限流器 `(20, 10)` 与全局 `NrlAll(0, 50, 25)`，触发 `Common_RequestTooFrequent_0001` 重试抖动。
2. **`MsgUserGetPublicInfoArray` 历史遗留假批量**：[NmhUserGetPublicInfoArray.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/user/NmhUserGetPublicInfoArray.cs) 仅校验并回复空壳 `userIdArray`，随后循环发 N 条单 ID 推送；客户端 [AtSetInitialBracketsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/autoTourneys/mains/views/AtSetInitialBracketsPanel.ts#L265-L267) 被迫用 `await Timer_TimerModel.wait(2000)` 盲等，且限流器 `NrlUserGetPublicInfoArray` 仅为 `(1d / 5d, 1d / 10d)`（每 5 秒 1 次）。
3. **`GrainMpwWar.exeMpwCommonGetWarTimestamp` 冷反序列化开销**：[GrainMpwWar.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Wars/GrainMpwWar.cs#L592-L600) 单条实现调用 `(await this._getWar()).getModifiedTime()`，而内存对象 `MpwBriefInfo`（[MpwBriefInfo.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/AuxiliaryTypes/MpwBriefInfo.cs#L95-L118)）已通过 `_updateBriefInfoAndStoreWarData`（L1459–L1471）原子同步 `getModifiedTime()`。批量接口直接读 `MpwBriefInfo.getModifiedTime()` 可避免 20 个冷战局反序列化 `SerialWar` `MEDIUMBLOB`。
4. **7 张 MySQL 表漏建二级索引**：`MapEditorData.reviewStatus`、`User.emailAddress`、`SpmRank(mapId, configVersion, ruleId)`、`CawValidation.userId`、`SpwValidation.userId`、`ChatReadProgress(toCategory, toTarget)`、`Mail.createTimestamp` 存在高频 `WHERE` 扫描无二级索引问题。
5. **旧面板隐性依赖单 ID 通知与盲轮询**：[MpwTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/view/MpwTopPanel.ts) 有 4 处 fire-and-forget `Users_Model.getUserOnlineState(userId)` 依赖 `MsgUserGetOnlineState` 通知；[MpwMyWarListPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/view/MpwMyWarListPanel.ts#L61-L129) 仍保留面板级 30s `TimeTick` 轮询拉取全量战局列表。

Phase 0D-4 的目标是在**零破坏既有单 ID RPC、零增删 97 条服务端 Push、零升版 IndexedDB（保持版本 `9`）、零改动 `.exml` 皮肤**的前提下，打通 9 域 23 条原子批量 RPC、构建 `CachedDataAccessor` 原生分层合批引擎、幂等补齐 MySQL 7 处二级索引，并完成 3 个旧面板定向适配。

### 1.2 已确认的 5 项关键决策（2026-12-27）

| # | 议题 | 已选方案 | 核心决定 |
|---|------|----------|----------|
| 1 | 范围 | **方案 3：全量覆盖（核心 4 域 + 次高频 5 域 + MySQL 漏索引）** | 核心 4 域 17 条（16 新增 + `MsgUserGetPublicInfoArray` 原地升级）+ 次高频 5 域 6 条 = **23 条批量接口**（覆盖 **24 个 `ReadResource`**）+ MySQL **7 处跨 7 张表**幂等二级索引。不改动 4 个既有 `1/100s` 全量同步接口（`NormalMapGetBriefDataArray`、`ReplayGetReplayInfoArray`、`MeGetMapDataArray`、`SpmGetWarSaveSlotFullDataArray`）与大 BLOB 单条打开接口（`ContinueWar`、`MapGetRawData`、`ReplayGetData`、`GetHalfwayReplayData` 等）。 |
| 2 | 协议形态 | **方案 A：按 `ReadResource` 1:1 对齐的原子批量 RPC** | 每个批量消息严格对齐对应 `ReadResource` 键值与返回实体；**完整保留全部既有单 ID 协议与 97 条服务端 Push 体系零破坏**（`MsgUserGetPublicInfo` 仍由 `NmhGmSetUserPrivilege` 与 `GrainUser` 推送）。 |
| 3 | 客户端合批引擎 | **方案 A：`CachedDataAccessor` 原生 `fetchBatch` + 分层冲刷窗口** | `CachedDataAccessor` 原生支持可选 `fetchBatch`、`maxBatchSize`、`batchWindowMs` 与 `onDataFetched`；19 个 `MemoryReadResource` 默认 `batchWindowMs = 0`（微任务冲刷）；5 个 `LayeredReadResource` 因异步 IDB `readLocal` 回调跨宏任务，配 `batchWindowMs = 12` ms 短窗；队列满 `maxBatchSize` 立即冲刷；配置了 `fetchBatch` 的资源 `N >= 1` 统一单轨走批量，支持自动分片、按批共享重试定时器、单 key 抢占保护与 token 校验后安全写 IDB。 |
| 4 | 服务端契约、容错与限流 | **方案 A：宽容部分缺失 + 分级上限 + 防幽灵过滤 + 统一 `0001` 限流码** | 不存在/已删/无权限 ID 静默忽略不进回包（防单坏 ID 拖垮整页），客户端将请求过但回包缺席的 ID 明确落盘 `null` 终结 pending（`SpmOverallRankInfoResource` 映射为 `{ rankIndex: null, score: null }`）；轻量上限 **`64`** / 限流 **`(10, 5)`**，重载上限 **`16`** / 限流 **`(5, 2)`**（防撞 `NetServiceOptions.MaxMessageBytes = 4 MB`），保持 `NrlAll(0, 50, 25)` 不变；所有 23 个批量 Handler 撞限流统一返回 `Common_RequestTooFrequent_0001`（修正 `Campaign`/`RogueLike` 单条版返回 `0000` 的历史不一致）；实体 Grain 经存在性批量过滤后走 `Chunk(16) + Task.WhenAll`（严禁激活幽灵 Grain），单例 Grain 与纯 DB 单次批量查询。 |
| 5 | 旧面板兼容、错误码与改动边界 | **方案 B：不伪造 N 条单 ID 通知 + 定向适配 3 个旧面板 + 仅新增 1 个错误码** | 批量回包绝不伪造 N 条单 ID `Msg*` 通知（防重绘风暴与误触发 `LobbyBadgeController`）；定向适配 `MpwTopPanel.ts`、`AtSetInitialBracketsPanel.ts`、`MpwMyWarListPanel.ts`；在 `SrcServerErrorCode.ts` 末尾仅新增 **1** 个通用批量参数错误码 `Common_BatchRequestInvalid_0000`（并在 `src/lang/ErrorText.ts` 补双语文案），全部 23 个批量接口越界/空数组统一复用该错误码。 |

### 1.3 显式非目标（Non-Goals）
以下事项均不属于 Phase 0D-4，**施工时严禁顺手改动**：
- **Phase 0E**：全量 `MainRoute` 收口、`WarHudStore` / `MeEditorStore`、`BwCursorView` 快捷键剥离、`LocalGateway` 返回值统一、`Egret_Web` WebGL Context Lost 修复、无 URL 路由统一返回协议。
- 删除或修改任何既有单 ID RPC 协议、`Proxy.req*` 函数或 97 条服务端 Push 监听。
- 改动 4 个既有 `1/100s` 全量同步接口（`MsgNormalMapGetBriefDataArray`、`MsgReplayGetReplayInfoArray`、`MsgMeGetMapDataArray`、`MsgSpmGetWarSaveSlotFullDataArray`）与大 BLOB 单条读取接口（`ContinueWar`、`MapGetRawData`、`ReplayGetData`、`GetHalfwayReplayData` 等）。
- 修改 IndexedDB 数据库版本（保持版本 `9` 不变）或任何 objectStore 结构。
- 新增 `src/internal.ts` 模块或调整 tri-barrel 导出顺序；新增 `DomainReadModelRegistry` 条目或 Controller。
- 修改任何 `.exml` 皮肤、`src/assets/resource/AllSkins.json`、安装 React/Tailwind、编辑任何仓库根 `README.md`；未获明确指令时执行 `git stage` / `git commit`。

---

## 2. 三仓现状审计总览

### 2.1 23 条批量接口 × 24 个 `ReadResource` 全景对照表

| # | 域 | 批量消息名 & `MessageContainer` Tag | 分级（`MaxBatch` / 限流） | 客户端 `ReadResource`（类型, `batchWindowMs`） | 服务端数据源 & 防幽灵策略 | 权限 / 特殊校验 |
|---|----|-------------------------------------|---------------------------|------------------------------------------------|---------------------------|-----------------|
| 1 | Users | `MsgUserGetPublicInfoArray`（Tag `24` **原地升级**） | Heavy（`16` / `(5, 2)`） | `Users_Model.UserPublicInfoResource`（Memory, `0ms`） | `StoreForUser.filterExistingUserIds` + `IGrainUser.getUserPublicInfo()` | 保留 `timeoutMs : 60_000` 守卫 |
| 2 | Users | `MsgUserGetBriefInfoArray`（Tag `49`） | Light（`64` / `(10, 5)`） | `Users_Model.UserBriefInfoResource`（Memory, `0ms`） | `StoreForUser.filterExistingUserIds` + `IGrainUser.getUserBriefInfo()` | — |
| 3 | Users | `MsgUserGetOnlineStateArray`（Tag `50`） | Light（`64` / `(10, 5)`） | `Users_Model.UserOnlineStateResource`（Memory, `0ms`, `dataExpireTime=5`） | `StoreForUser.filterExistingUserIds` + `IGrainUser.getUserOnlineState()` | — |
| 4 | MPW | `MsgMpwCommonGetWarTimestampArray`（Tag `176`） | Light（`64` / `(10, 5)`） | `MultiPlayerWar_Model_MpwModel.WarTimestampResource`（Memory, `0ms`, `dataExpireTime=30`） | `IGrainMpwManager(0).filterExistingWarIds` + `IGrainMpwWar.getWarTimestamp()`（读内存 `MpwBriefInfo.getModifiedTime()`） | 零 `SerialWar` 反序列化 |
| 5 | MPW | `MsgMpwCommonGetWarSettingsArray`（Tag `177`） | Heavy（`16` / `(5, 2)`） | `MultiPlayerWar_Model_MpwModel.WarSettingsResource`（**Layered, `12ms`**, `StoreMpwWarSettings`） | `IGrainMpwManager(0).filterExistingWarIds` + `IGrainMpwWar.getWarSettings()` | MFW 含 `InitialWarData`，防撞 4 MB |
| 6 | MPW | `MsgMpwCommonGetWarProgressInfoArray`（Tag `178`） | Light（`64` / `(10, 5)`） | `MultiPlayerWar_Model_MpwModel.WarProgressInfoResource`（**Layered, `12ms`**, `StoreMpwWarProgressInfo`, `getVersion=getWarTimestamp`） | `IGrainMpwManager(0).filterExistingWarIds` + `IGrainMpwWar.getWarProgressInfo()` | 两级合批链路 |
| 7 | Rooms | `MsgMcrGetRoomStaticInfoArray`（Tag `155`） | Light（`64` / `(10, 5)`） | `MultiCustomRoom_Model_McrModel.RoomStaticInfoResource`（**Layered, `12ms`**, `StoreMcrRoomStaticInfo`） | `IGrainMcrManager(0).filterExistingRoomIds` + `IGrainMcrRoom.getRoomStaticInfo()` | — |
| 8 | Rooms | `MsgMcrGetRoomPlayerInfoArray`（Tag `156`） | Light（`64` / `(10, 5)`） | `MultiCustomRoom_Model_McrModel.RoomPlayerInfoResource`（Memory, `0ms`） | `IGrainMcrManager(0).filterExistingRoomIds` + `IGrainMcrRoom.getRoomPlayerInfo()` | — |
| 9 | Rooms | `MsgCcrGetRoomStaticInfoArray`（Tag `355`） | Light（`64` / `(10, 5)`） | `CoopCustomRoom_Model_CcrModel.RoomStaticInfoResource`（**Layered, `12ms`**, `StoreCcrRoomStaticInfo`） | `IGrainCcrManager(0).filterExistingRoomIds` + `IGrainCcrRoom.getRoomStaticInfo()` | — |
| 10 | Rooms | `MsgCcrGetRoomPlayerInfoArray`（Tag `356`） | Light（`64` / `(10, 5)`） | `CoopCustomRoom_Model_CcrModel.RoomPlayerInfoResource`（Memory, `0ms`） | `IGrainCcrManager(0).filterExistingRoomIds` + `IGrainCcrRoom.getRoomPlayerInfo()` | — |
| 11 | Rooms | `MsgMfrGetRoomStaticInfoArray`（Tag `335`） | **Heavy（`16` / `(5, 2)`）** | `MultiFreeRoom_Model_MfrModel.RoomStaticInfoResource`（**Layered, `12ms`**, `StoreMfrRoomStaticInfo`） | `IGrainMfrManager(0).filterExistingRoomIds` + `IGrainMfrRoom.getRoomStaticInfo()` | 含 `SettingsForMfw.initialWarData`，防撞 4 MB |
| 12 | Rooms | `MsgMfrGetRoomPlayerInfoArray`（Tag `336`） | Light（`64` / `(10, 5)`） | `MultiFreeRoom_Model_MfrModel.RoomPlayerInfoResource`（Memory, `0ms`） | `IGrainMfrManager(0).filterExistingRoomIds` + `IGrainMfrRoom.getRoomPlayerInfo()` | — |
| 13 | Rooms | `MsgMrrGetRoomPublicInfoArray`（Tag `271`） | Light（`64` / `(10, 5)`） | `MultiRankRoom_Model_MrrModel.RoomInfoResource`（Memory, `0ms`） | `IGrainMrrManager(0).filterExistingRoomIds` + `IGrainMrrRoom.getRoomPublicInfo(requesterUserId)` | Guest 返回 `UserGuestPrivilege_0000`；非参战者返回 `null` 静默忽略 |
| 14 | Rooms | `MsgMmrGetRoomPublicInfoArray`（Tag `391`） | Light（`64` / `(10, 5)`） | `MultiMatchRoom_Model_MmrModel.RoomInfoResource`（Memory, `0ms`） | `IGrainMmrManager(0).filterExistingRoomIds` + `IGrainMmrRoom.getRoomPublicInfo(requesterUserId)` | 同上（Guest + 参战者过滤） |
| 15 | Rooms | `MsgAtrGetRoomPublicInfoArray`（Tag `465`） | Light（`64` / `(10, 5)`） | `AutoTourneys_Rooms_Provider.RoomInfoResource`（Memory, `0ms`） | `IGrainAtrManager(0).filterExistingRoomIds` + `IGrainAtrRoom.getRoomPublicInfo(requesterUserId)` | 同上（Guest + 参战者过滤） |
| 16 | WatchWar | `MsgMpwWatchGetIncomingInfoArray`（Tag `190`） | Light（`64` / `(10, 5)`） | `WatchWar_Model_WwModel.WatchIncomingInfoResource`（Memory, `0ms`） | `IGrainMpwManager(0).filterExistingWarIds` + `IGrainMpwWar.getWatchIncomingInfo(requesterUserId)` | Guest 返回 `UserGuestPrivilege_0000`（对齐单条） |
| 17 | WatchWar | `MsgMpwWatchGetOutgoingInfoArray`（Tag `191`） | Light（`64` / `(10, 5)`） | `WatchWar_Model_WwModel.WatchOutgoingInfoResource`（Memory, `0ms`） | `IGrainMpwManager(0).filterExistingWarIds` + `IGrainMpwWar.getWatchOutgoingInfo(requesterUserId)` | **允许 Guest**（已核对 `NmhMpwWatchGetOutgoingInfo.cs` 无 Guest 拦截，严格对齐单条） |
| 18 | Broadcast | `MsgBroadcastGetMessageDataArray`（Tag `285`） | Light（`64` / `(10, 5)`） | `Broadcasts_Provider.MessageDataResource`（Memory, `0ms`） | 单例 `IGrainBroadcastManager(0).getMessageDataArray(messageIds)` | 单次调用零扇出 |
| 19 | Campaign | `MsgCampaignGetCampaignInfoArray`（Tag `532`） | Heavy（`16` / `(5, 2)`） | `Campaigns_Mains_Provider.CampaignInfoResource`（Memory, `0ms`） | `IGrainCampaignManager(0).filterExistingCampaignIds` + `IGrainCampaign.getCampaignInfo()` | 撞限流统一返 `0001` |
| 20 | RogueLike | `MsgRlwGetCampaignInfoArray`（Tag `585`） | Heavy（`16` / `(5, 2)`） | `RogueLike_Mains_Provider.CampaignInfoResource`（Memory, `0ms`） | `IGrainRlwCampaignManager(0).filterExistingCampaignIds` + `IGrainRlwCampaign.getCampaignInfo()` | 撞限流统一返 `0001` |
| 21 | Replay | `MsgReplayGetSelfRatingArray`（Tag `128`） | Light（`64` / `(10, 5)`） | `ReplayWar_Model_RwModel.ReplaySelfRatingResource`（Memory, `0ms`） | 纯 DB `StoreForReplayRating.getRatingDict(requesterUserId, replayIds)` | 主键 `(replayId, userId)` 批量 `IN` |
| 22 | Leaderboard | `MsgLbSpmOverallGetRankInfoArray`（Tag `363`） | Light（`64` / `(10, 5)`） | `Leaderboard_Model_LeaderboardModel.SpmOverallRankInfoResource`（Memory, `0ms`） | 单例 `IGrainLbSpmOverall(0).getRankInfoArray(userIds)` | **缺席用户客户端映射 `{ rankIndex: null, score: null }`** |
| 23 | Leaderboard | `MsgLbMrwGetRankIndexArray`（Tag `364`） | Light（`64` / `(10, 5)`） | `Leaderboard_Model_LeaderboardModel.MrwStdRankIndexResource` 与 `MrwFogRankIndexResource`（共 2 个 Memory 资源, `0ms`） | 单例 `IGrainLbMrwRank(0).getRankIndexArray(warType, playersCountUnneutral, userIds)` | 请求必带 `warType` + `playersCountUnneutral` |

> **Tag 与限流器冲突预检**：已逐一核验 [CommonProto.proto](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto) `MessageContainer`（L4010–L4460）与 [NetRequestLimiter.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs)：`24` 为原地升级，`49, 50, 128, 155, 156, 176, 177, 178, 190, 191, 271, 285, 335, 336, 355, 356, 363, 364, 391, 465, 532, 585` 共 22 个槽位在 Proto 与限流器中**全部空闲无冲突**。

### 2.2 MySQL 7 处二级索引总览表

| # | Store 类与初始化方法 | 表名 | 现有 PK / 索引 | 新增二级索引名与精确列 | 加速查询路径 |
|---|----------------------|------|----------------|------------------------|--------------|
| 1 | [StoreForMapEditorData.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForMapEditorData.cs)（`init()`） | `MapEditorData` | `PRIMARY KEY (userId, slotIndex)` | `idx_reviewStatus (reviewStatus)` | `getReviewingDataList`、`getReviewingDataCount`、`autoReject` |
| 2 | [StoreForUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs)（`init(...)`） | `User` | `PRIMARY KEY (userId)`，`UNIQUE(account)`，`UNIQUE(nickname)` | `idx_emailAddress (emailAddress)` | `checkHasEmailAddress`、邮箱找回/绑定查重 |
| 3 | [StoreForSpmRank.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForSpmRank.cs)（`init()`） | `SpmRank` | `PRIMARY KEY (rankId)` | `idx_map_cfg_rule (mapId, configVersion, ruleId)` | `updateWithEncodedData`、`getProtoSpmRankInfoDictForMap`、`getSpmRankInfoDictForMap` |
| 4 | [StoreForCawValidation.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForCawValidation.cs)（`init()`） | `CawValidation` | `PRIMARY KEY (validationId)`，`UNIQUE(signature)` | `idx_userId (userId)` | `checkHasBetterValidationData`、`deleteWorseValidationData` |
| 5 | [StoreForSpwValidation.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForSpwValidation.cs)（`Init()`） | `SpwValidation` | `PRIMARY KEY (validationId)`，`UNIQUE(signature)` | `idx_userId (userId)` | `checkHasBetterValidationData`、`deleteWorseValidationData` |
| 6 | [StoreForChatReadProgress.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForChatReadProgress.cs)（`Init()`） | `ChatReadProgress` | `PRIMARY KEY (userId, toCategory, toTarget)` | `idx_target (toCategory, toTarget)` | `updateOnMpwWarEnded`、`UpdateOn{Mcr,Mfr,Ccr}RoomDeleted` |
| 7 | [StoreForMail.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForMail.cs)（`Init()`） | `Mail` | `PRIMARY KEY (mailId)`，`INDEX (receiverUserId)` | `idx_createTimestamp (createTimestamp)` | 过期邮件清理 `WHERE createTimestamp < @timestamp` |

> [!WARNING]
> `StoreForSpmRank.cs` 中 `K.NormalMapId` 对应的真实 MySQL 列名是 **`"mapId"`**（不是 `"normalMapId"`）。建表与 `ensureIndexesAsync` 必须引用常量 `K.NormalMapId`，严禁手写列名字符串。

### 2.3 关键既有守卫提前预警

1. [tests/ws-rpc-manager.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ws-rpc-manager.test.mjs#L549) 显式断言 `Users_Proxy.reqUserGetPublicInfoArray` 包含 `timeoutMs : 60_000` —— 原地升级**必须保留** `timeoutMs : 60_000`。
2. [tests/ws-rpc-manager.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ws-rpc-manager.test.mjs#L569-L592) 校验 `clientPushFiles.size === 23` 与唯一 Push 数 `=== 97` —— Phase 0D-4 不增删任何 Push 监听，保持 **`23` 文件 / `97` 消息**不变。
3. [tests/domain-read-models-lifecycle.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-lifecycle.test.mjs) 校验 `LIST_STORE_MANIFEST` 与 `CONTROLLER_MANIFEST` —— Phase 0D-4 零新增 Store/Controller，保持不变。
4. `tests/internal-modules.test.mjs` 校验 tri-barrel 导入规则 —— Phase 0D-4 零新增 `src/internal.ts` 模块。
5. **旧面板全量递归审计结论**：递归扫描 `src/**/*.ts` 中全部 23 个单 ID `Msg*` 通知监听器（共 42 处），其余面板（`McrRoomInfoPanel`、`CcrRoomInfoPanel`、`MfrRoomInfoPanel`、`MrrRoomInfoPanel`、`MmrRoomInfoPanel`、`AtrRoomInfoPanel`、`MpwJoinRoomListPanel`、`MpwMyRoomListPanel`、`MpwSpectatePanel`、`MpwWarMenuPanel`、`RwReplayWarInfoPage`、`UserPanel`、`UserMpwStatisticsPanel`、`UserProfileSettingsPanel`、`UserSettingsPanel`、`UserWarHistoryPanel`、`LobbyBadgeController`、`MpwModel` 观战同步）均监听服务端**主动 Push** 或直接调单 ID `Proxy.req*`；唯一依赖“读接口回包触发通知”的旧代码是 [MpwTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/view/MpwTopPanel.ts)（`MsgUserGetOnlineState`）与 [AtSetInitialBracketsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/autoTourneys/mains/views/AtSetInitialBracketsPanel.ts)（`reqUserGetPublicInfoArray` + `wait(2000)`），加上需去轮询化的 [MpwMyWarListPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/view/MpwMyWarListPanel.ts)。

### 2.4 目标架构与两级合批时序图

```mermaid
flowchart TD
    subgraph Client["TinyWarsClientInVite (Core)"]
        UI["旧面板 / 未来 React useReadResource"]
        RR["ReadResource (19 Memory / 5 Layered)"]
        CO["CachedDataAccessor Coalescer (0ms / 12ms / maxBatchSize 分片 / 共享重试 / onDataFetched)"]
        IDB["IndexedDB (保持版本 9, 安全写回)"]
        NET["Networks_Manager (WS-RPC)"]
    end

    subgraph Server["TinyWarsGameServerCs"]
        NMH["23 Nmh*Array (NmhBatchHelper: rawCount 校验 + 去重)"]
        LIM["NetRequestLimiter (Light 10/5, Heavy 5/2, NrlAll 50/25)"]
        FLT["存在性批量过滤 (9 Manager Grains / StoreForUser)"]
        EXEC["Chunk(16) + Task.WhenAll / 3 Singleton Grains / StoreForReplayRating"]
        DB["MySQL (+7 二级索引幂等迁移)"]
    end

    UI --> RR
    RR --> CO
    CO -.->|"token 校验且 res.ok"| IDB
    CO --> NET
    NET -->|"23 条批量 RPC"| NMH
    NMH --> LIM
    LIM --> FLT
    FLT --> EXEC
    EXEC --> DB
```

```mermaid
sequenceDiagram
    participant UI as "MpwMyWarListPanel (20 行)"
    participant WP as "WarProgressInfoResource (Layered, 12ms)"
    participant WT as "WarTimestampResource (Memory, 0ms)"
    participant IDB as "StoreMpwWarProgressInfo (IDB)"
    participant S as "NmhMpwCommonGet*Array"
    participant M as "IGrainMpwManager & GrainMpwWar"

    Note over UI,M: 阶段 1：20 行同步请求进度信息，先并发查版本时间戳
    UI->>WP: 20x load(warId)
    WP->>WT: 20x getWarTimestamp(warId)
    Note over WT: 微任务冲刷 (0ms) 合并为 1 批
    WT->>S: 1x MsgMpwCommonGetWarTimestampArray (20 warIds)
    S->>M: filterExistingWarIds + Chunk(16) 读内存 MpwBriefInfo.getModifiedTime()
    Note over M: 0 次 SerialWar MEDIUMBLOB 反序列化
    S-->>WT: 20 个 timestamp
    WT-->>WP: 20 个版本就绪

    Note over UI,M: 阶段 2：20 个异步 IDB readLocal 回调跨 1-8ms 返回
    WP->>IDB: 20x readLocal(warId)
    IDB-->>WP: 15 个版本新鲜命中 (直接 resolve)
    IDB-->>WP: 5 个缺失/过期进入 CachedDataAccessor (12ms 窗口)
    Note over WP: 12ms 窗到点合并为 1 批
    WP->>S: 1x MsgMpwCommonGetWarProgressInfoArray (5 warIds)
    S->>M: filterExistingWarIds + Chunk(16) getWarProgressInfo()
    S-->>WP: 5 个 progressInfo
    WP-->>IDB: onDataFetched (token 存活且 res.ok 后写入)
    WP-->>UI: 全部 20 行渲染就绪
```

---

## 3. 协议与错误码增量改动（`TinyWarsExternals`）

### 3.1 `CommonProto.proto`：`MessageContainer` 新增 22 个 Tag 与原地升级 Tag `24`

在 [CommonProto.proto](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto)（edition `"2024"`，`repeated` 标量默认 packed 编码）的 `MessageContainer`（L4010–L4460）各模块末尾追加以下 22 个字段（Tag `24` 已存在，原地升级消息体）：

```protobuf
// Users (L4047 后) — Tag 24 已存在：MsgUserGetPublicInfoArray = 24;
MsgUserGetBriefInfoArray                           MsgUserGetBriefInfoArray                        = 49;
MsgUserGetOnlineStateArray                         MsgUserGetOnlineStateArray                      = 50;

// Replay (L4085 后)
MsgReplayGetSelfRatingArray                        MsgReplayGetSelfRatingArray                     = 128;

// Mcr (L4104 后)
MsgMcrGetRoomStaticInfoArray                       MsgMcrGetRoomStaticInfoArray                    = 155;
MsgMcrGetRoomPlayerInfoArray                       MsgMcrGetRoomPlayerInfoArray                    = 156;

// MpwCommon (L4121 后)
MsgMpwCommonGetWarTimestampArray                   MsgMpwCommonGetWarTimestampArray                = 176;
MsgMpwCommonGetWarSettingsArray                    MsgMpwCommonGetWarSettingsArray                 = 177;
MsgMpwCommonGetWarProgressInfoArray                MsgMpwCommonGetWarProgressInfoArray             = 178;

// MpwWatch (L4132 后)
MsgMpwWatchGetIncomingInfoArray                    MsgMpwWatchGetIncomingInfoArray                 = 190;
MsgMpwWatchGetOutgoingInfoArray                    MsgMpwWatchGetOutgoingInfoArray                 = 191;

// Mrr (L4166 后)
MsgMrrGetRoomPublicInfoArray                       MsgMrrGetRoomPublicInfoArray                    = 271;

// Broadcast (L4175 后)
MsgBroadcastGetMessageDataArray                    MsgBroadcastGetMessageDataArray                 = 285;

// Mfr (L4201 后)
MsgMfrGetRoomStaticInfoArray                       MsgMfrGetRoomStaticInfoArray                    = 335;
MsgMfrGetRoomPlayerInfoArray                       MsgMfrGetRoomPlayerInfoArray                    = 336;

// Ccr (L4220 后)
MsgCcrGetRoomStaticInfoArray                       MsgCcrGetRoomStaticInfoArray                    = 355;
MsgCcrGetRoomPlayerInfoArray                       MsgCcrGetRoomPlayerInfoArray                    = 356;

// Leaderboard (L4227 后)
MsgLbSpmOverallGetRankInfoArray                    MsgLbSpmOverallGetRankInfoArray                 = 363;
MsgLbMrwGetRankIndexArray                          MsgLbMrwGetRankIndexArray                       = 364;

// Mmr (L4242 后)
MsgMmrGetRoomPublicInfoArray                       MsgMmrGetRoomPublicInfoArray                    = 391;

// Atr (L4292 后)
MsgAtrGetRoomPublicInfoArray                       MsgAtrGetRoomPublicInfoArray                    = 465;

// Campaign (L4341 后)
MsgCampaignGetCampaignInfoArray                    MsgCampaignGetCampaignInfoArray                 = 532;

// RogueLike (L4391 后)
MsgRlwGetCampaignInfoArray                         MsgRlwGetCampaignInfoArray                      = 585;
```

全部 23 条消息体定义（18 条实体直出 + 5 条扁平 `Item` 列表，每项自带主键 ID，缺席 ID 由客户端落盘 `null`）：

```protobuf
////////////////////////////////////////////////////////////////////////////////
// Users (Tag 24 原地升级 + 49, 50)
////////////////////////////////////////////////////////////////////////////////
message MsgUserGetPublicInfoArray {
    message C {
        repeated int32                              userIdArray             = 1;
    }
    message S {
                 int32                              errorCode               = 1;
        repeated User.UserPublicInfo                infoArray               = 2;
    }
    C c = 1;
    S s = 2;
}

message MsgUserGetBriefInfoArray {
    message C {
        repeated int32                              userIdArray             = 1;
    }
    message S {
                 int32                              errorCode               = 1;
        repeated User.UserBriefInfo                 infoArray               = 2;
    }
    C c = 1;
    S s = 2;
}

message MsgUserGetOnlineStateArray {
    message Item {
                 int32                              userId                  = 1;
                 bool                               isOnline                = 2;
                 uint32                             lastActivityTime        = 3;
    }
    message C {
        repeated int32                              userIdArray             = 1;
    }
    message S {
                 int32                              errorCode               = 1;
        repeated Item                               infoArray               = 2;
    }
    C c = 1;
    S s = 2;
}

////////////////////////////////////////////////////////////////////////////////
// MPW (Tag 176, 177, 178)
////////////////////////////////////////////////////////////////////////////////
message MsgMpwCommonGetWarTimestampArray {
    message Item {
                 int32                              warId                   = 1;
                 uint32                             timestamp               = 2;
    }
    message C {
        repeated int32                              warIdArray              = 1;
    }
    message S {
                 int32                              errorCode               = 1;
        repeated Item                               infoArray               = 2;
    }
    C c = 1;
    S s = 2;
}

message MsgMpwCommonGetWarSettingsArray {
    message C {
        repeated int32                              warIdArray              = 1;
    }
    message S {
                 int32                              errorCode               = 1;
        repeated MultiPlayerWar.MpwWarSettings      infoArray               = 2;
    }
    C c = 1;
    S s = 2;
}

message MsgMpwCommonGetWarProgressInfoArray {
    message C {
        repeated int32                              warIdArray              = 1;
    }
    message S {
                 int32                              errorCode               = 1;
        repeated MultiPlayerWar.MpwWarProgressInfo  infoArray               = 2;
    }
    C c = 1;
    S s = 2;
}

////////////////////////////////////////////////////////////////////////////////
// WatchWar (Tag 190, 191)
////////////////////////////////////////////////////////////////////////////////
message MsgMpwWatchGetIncomingInfoArray {
    message C {
        repeated int32                              warIdArray              = 1;
    }
    message S {
                 int32                              errorCode               = 1;
        repeated MultiPlayerWar.MpwWatchIncomingInfo infoArray              = 2;
    }
    C c = 1;
    S s = 2;
}

message MsgMpwWatchGetOutgoingInfoArray {
    message C {
        repeated int32                              warIdArray              = 1;
    }
    message S {
                 int32                              errorCode               = 1;
        repeated MultiPlayerWar.MpwWatchOutgoingInfo infoArray              = 2;
    }
    C c = 1;
    S s = 2;
}

////////////////////////////////////////////////////////////////////////////////
// Rooms (Mcr 155/156, Ccr 355/356, Mfr 335/336, Mrr 271, Mmr 391, Atr 465)
////////////////////////////////////////////////////////////////////////////////
message MsgMcrGetRoomStaticInfoArray {
    message C {
        repeated int32                              roomIdArray             = 1;
    }
    message S {
                 int32                              errorCode               = 1;
        repeated MultiCustomRoom.McrRoomStaticInfo  infoArray               = 2;
    }
    C c = 1;
    S s = 2;
}

message MsgMcrGetRoomPlayerInfoArray {
    message C {
        repeated int32                              roomIdArray             = 1;
    }
    message S {
                 int32                              errorCode               = 1;
        repeated MultiCustomRoom.McrRoomPlayerInfo  infoArray               = 2;
    }
    C c = 1;
    S s = 2;
}

message MsgCcrGetRoomStaticInfoArray {
    message C {
        repeated int32                              roomIdArray             = 1;
    }
    message S {
                 int32                              errorCode               = 1;
        repeated CoopCustomRoom.CcrRoomStaticInfo   infoArray               = 2;
    }
    C c = 1;
    S s = 2;
}

message MsgCcrGetRoomPlayerInfoArray {
    message C {
        repeated int32                              roomIdArray             = 1;
    }
    message S {
                 int32                              errorCode               = 1;
        repeated CoopCustomRoom.CcrRoomPlayerInfo   infoArray               = 2;
    }
    C c = 1;
    S s = 2;
}

message MsgMfrGetRoomStaticInfoArray {
    message C {
        repeated int32                              roomIdArray             = 1;
    }
    message S {
                 int32                              errorCode               = 1;
        repeated MultiFreeRoom.MfrRoomStaticInfo    infoArray               = 2;
    }
    C c = 1;
    S s = 2;
}

message MsgMfrGetRoomPlayerInfoArray {
    message C {
        repeated int32                              roomIdArray             = 1;
    }
    message S {
                 int32                              errorCode               = 1;
        repeated MultiFreeRoom.MfrRoomPlayerInfo    infoArray               = 2;
    }
    C c = 1;
    S s = 2;
}

message MsgMrrGetRoomPublicInfoArray {
    message C {
        repeated int32                              roomIdArray             = 1;
    }
    message S {
                 int32                              errorCode               = 1;
        repeated MultiRankRoom.MrrRoomInfo          infoArray               = 2;
    }
    C c = 1;
    S s = 2;
}

message MsgMmrGetRoomPublicInfoArray {
    message C {
        repeated int32                              roomIdArray             = 1;
    }
    message S {
                 int32                              errorCode               = 1;
        repeated MultiMatchRoom.MmrRoomInfo         infoArray               = 2;
    }
    C c = 1;
    S s = 2;
}

message MsgAtrGetRoomPublicInfoArray {
    message C {
        repeated int32                              roomIdArray             = 1;
    }
    message S {
                 int32                              errorCode               = 1;
        repeated AutoTourneyRoom.AtrRoomInfo        infoArray               = 2;
    }
    C c = 1;
    S s = 2;
}

////////////////////////////////////////////////////////////////////////////////
// Broadcast (285), Campaign (532), RogueLike (585)
////////////////////////////////////////////////////////////////////////////////
message MsgBroadcastGetMessageDataArray {
    message C {
        repeated int32                              messageIdArray          = 1;
    }
    message S {
                 int32                              errorCode               = 1;
        repeated Broadcast.BroadcastMessage         infoArray               = 2;
    }
    C c = 1;
    S s = 2;
}

message MsgCampaignGetCampaignInfoArray {
    message C {
        repeated int32                              campaignIdArray         = 1;
    }
    message S {
                 int32                              errorCode               = 1;
        repeated Campaign.CampaignInfo              infoArray               = 2;
    }
    C c = 1;
    S s = 2;
}

message MsgRlwGetCampaignInfoArray {
    message C {
        repeated int32                              rlwCampaignIdArray      = 1;
    }
    message S {
                 int32                              errorCode               = 1;
        repeated RogueLike.RlwCampaignInfo          infoArray               = 2;
    }
    C c = 1;
    S s = 2;
}

////////////////////////////////////////////////////////////////////////////////
// Replay (128), Leaderboard (363, 364)
////////////////////////////////////////////////////////////////////////////////
message MsgReplayGetSelfRatingArray {
    message Item {
                 int32                              replayId                = 1;
                 int32                              rating                  = 2;
    }
    message C {
        repeated int32                              replayIdArray           = 1;
    }
    message S {
                 int32                              errorCode               = 1;
        repeated Item                               infoArray               = 2;
    }
    C c = 1;
    S s = 2;
}

message MsgLbSpmOverallGetRankInfoArray {
    message Item {
                 int32                              userId                  = 1;
                 int32                              rankIndex               = 2;
                 double                             score                   = 3;
    }
    message C {
        repeated int32                              userIdArray             = 1;
    }
    message S {
                 int32                              errorCode               = 1;
        repeated Item                               infoArray               = 2;
    }
    C c = 1;
    S s = 2;
}

message MsgLbMrwGetRankIndexArray {
    message Item {
                 int32                              userId                  = 1;
                 int32                              rankIndex               = 2;
    }
    message C {
                 int32                              warType                 = 1;
                 int32                              playersCountUnneutral   = 2;
        repeated int32                              userIdArray             = 3;
    }
    message S {
                 int32                              errorCode               = 1;
                 int32                              warType                 = 2;
                 int32                              playersCountUnneutral   = 3;
        repeated Item                               infoArray               = 4;
    }
    C c = 1;
    S s = 2;
}
```

### 3.2 `ErrorCodeGenerator` 与客户端文案
1. 在 [SrcServerErrorCode.ts](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ErrorCodeGenerator/src/SrcServerErrorCode.ts) 末尾仅追加 **1** 个错误码：
   ```ts
   Common_BatchRequestInvalid_0000,
   ```
   全部 22 个新批量 Handler 与原地升级的 `NmhUserGetPublicInfoArray.cs` 参数越界/空数组统一返回 `ServerErrorCode.Common_BatchRequestInvalid_0000`（旧枚举值 `ExeUserGetPublicInfoArray_DoExecute_0000` **保留不删**以确保历史枚举数值向后兼容）。
2. 在客户端 [ErrorText.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lang/ErrorText.ts) 末尾按既有双语数组格式补充文案：
   ```ts
   [Utils_ServerErrorCode.ServerErrorCode.Common_BatchRequestInvalid_0000] : [
       `批量请求参数无效或超出单次上限。`,
       `Invalid batch request parameters or batch size limit exceeded.`,
   ],
   ```

### 3.3 双端生成器执行命令与防坑说明
按 `tinywars-proto-config-pipeline` skill 规范，在 Windows PowerShell 中分别执行（**严禁手改任何生成产物**）：

```powershell
# 1. 错误码生成 -> 客户端 src/utils/ServerErrorCode.ts & 服务端 Twgs.Common/src/Helpers/ServerErrorCode.cs
cmd /c "cd /d d:\Project\TinyWars\TinyWarsExternals\utils\ErrorCodeGenerator && publish.bat"

# 2. 协议生成 -> 客户端 src/proto/schema/ + src/networks/MessageCodes.ts & 服务端 Twgs.Common/src/proto/accessors/ + serverDependencies/CsharpDll/CommonProto.dll
cmd /c "cd /d d:\Project\TinyWars\TinyWarsExternals\utils\ProtoGenerator && publish.bat"
```

---

## 4. 服务端改动设计（`TinyWarsGameServerCs`）

### 4.1 MySQL 7 处二级索引幂等迁移与批量 Store Helper

1. **抽取通用幂等补索引 helper**（[StoreManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreManager.cs)）：  
   复用 [StoreForChatMessage.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForChatMessage.cs#L85-L108) 已验证的 `INFORMATION_SCHEMA.STATISTICS` 幂等模式，在 `StoreManager` 新增：
   ```csharp
   public static async Task ensureIndexesAsync(
       string                                          tableName,
       IReadOnlyList<(string Name, string ColumnsSql)> indexes,
       Logger                                          logger
   )
   ```
   然后让 `StoreForChatMessage` 及以下 7 个 Store 统一在 `CREATE TABLE IF NOT EXISTS` 中声明对应 `KEY` 并在建表后调用 `StoreManager.ensureIndexesAsync(...)`（同时覆盖全新建库与存量老库热升级）：
   - `StoreForMapEditorData.init()`：`("idx_reviewStatus", $"{K.ReviewStatus}")`
   - `StoreForUser.init(...)`：`("idx_emailAddress", $"{K.EmailAddress}")`
   - `StoreForSpmRank.init()`：`("idx_map_cfg_rule", $"{K.NormalMapId}, {K.ConfigVersion}, {K.RuleId}")`（注意 `K.NormalMapId = "mapId"`）
   - `StoreForCawValidation.init()`：`("idx_userId", $"{K.UserId}")`
   - `StoreForSpwValidation.Init()`：`("idx_userId", $"{K.UserId}")`
   - `StoreForChatReadProgress.Init()`：`("idx_target", $"{K.ToCategory}, {K.ToTarget}")`
   - `StoreForMail.Init()`：`("idx_createTimestamp", $"{K.CreateTimestamp}")`
2. **[StoreForUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs)**：  
   在 `IUserStoreRepository`（L863）与 `StoreForUser` 新增：
   ```csharp
   public static async Task<HashSet<int>> filterExistingUserIds(IEnumerable<int> userIds)
   ```
   空集直接短路返回空 `HashSet<int>`；非空执行 `SELECT userId FROM User WHERE userId IN (...)` 返回存在集合，支持单元测试注入 `IUserStoreRepository` 替身。
3. **[StoreForReplayRating.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForReplayRating.cs)**：  
   新增 `internal interface IReplayRatingRepository`、`setRepositoryForTest(...)` 以及：
   ```csharp
   public static async Task<Dictionary<int, int>> getRatingDict(int userId, IEnumerable<int> replayIds)
   ```
   空集短路返回空字典；非空执行 `SELECT replayId, rating FROM ReplayRating WHERE userId = @userId AND replayId IN (...)`（命中联合主键 `(replayId, userId)` 高效定位）。

### 4.2 Grain 接口与实现：防幽灵存在性过滤 + 纯只读数据方法

**A. 9 个 Manager Grain 新增批量存在性过滤方法（1 次 Orleans RPC 过滤整批 ID）**

| 接口文件 | 新增方法签名 |
|----------|--------------|
| [IGrainMpwManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Interfaces/src/Wars/IGrainMpwManager.cs) | `Task<int[]> filterExistingWarIds(int[] warIds);` |
| [IGrainMcrManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Interfaces/src/Rooms/IGrainMcrManager.cs) | `Task<int[]> filterExistingRoomIds(int[] roomIds);` |
| [IGrainCcrManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Interfaces/src/Rooms/IGrainCcrManager.cs) | `Task<int[]> filterExistingRoomIds(int[] roomIds);` |
| [IGrainMfrManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Interfaces/src/Rooms/IGrainMfrManager.cs) | `Task<int[]> filterExistingRoomIds(int[] roomIds);` |
| [IGrainMrrManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Interfaces/src/Rooms/IGrainMrrManager.cs) | `Task<int[]> filterExistingRoomIds(int[] roomIds);` |
| [IGrainMmrManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Interfaces/src/Rooms/IGrainMmrManager.cs) | `Task<int[]> filterExistingRoomIds(int[] roomIds);` |
| [IGrainAtrManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Interfaces/src/Rooms/IGrainAtrManager.cs) | `Task<int[]> filterExistingRoomIds(int[] roomIds);` |
| [IGrainCampaignManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Interfaces/src/Campaigns/IGrainCampaignManager.cs) | `Task<int[]> filterExistingCampaignIds(int[] campaignIds);` |
| [IGrainRlwCampaignManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Interfaces/src/RogueLike/IGrainRlwCampaignManager.cs) | `Task<int[]> filterExistingCampaignIds(int[] rlwCampaignIds);` |

**B. Entity Grain 新增纯只读数据返回方法（不发网络包，已删/无权限统一返回 `null`）**

- `IGrainUser` / [GrainUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L1024-L1044)：
  - `Task<UserPublicInfo?> getUserPublicInfo()`（从 `_generateEncodedMsgUserGetPublicInfo` L1715 抽出 `_generateUserPublicInfo()` 复用）
  - `Task<UserBriefInfo?> getUserBriefInfo()`（从 `_generateEncodedMsgUserGetBriefInfo` L1744 抽出 `_generateUserBriefInfo()` 复用）
  - `Task<(bool isOnline, uint lastActivityTime)> getUserOnlineState()`（读取 `this._netService.checkIsUserOnline(this._userId)` 与 `this._lastActivityTimestamp`）
- `IGrainMpwWar` / [GrainMpwWar.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Wars/GrainMpwWar.cs)：
  - `Task<uint?> getWarTimestamp()`（`await this._checkAndInit(); if (this._getIsWarDeleted()) return null; return this._getMpwBriefInfo().getModifiedTime();` — **零 `SerialWar` 反序列化**）
  - `Task<MpwWarSettings?> getWarSettings()`（复用 `Twgs.Common.WarSettings.Utils.MpwWarSettings.create(this._getMpwBriefInfo())`）
  - `Task<MpwWarProgressInfo?> getWarProgressInfo()`（复用 `PhMpwWarProgressInfo.create(this._getMpwBriefInfo())`）
  - `Task<MpwWatchIncomingInfo?> getWatchIncomingInfo(int requesterUserId)`（抽取 `buildWatchIncomingInfo(MpwBriefInfo, userId)` 与 `sendWatchIncomingInfo` L1683 共享）
  - `Task<MpwWatchOutgoingInfo?> getWatchOutgoingInfo(int requesterUserId)`（抽取 `buildWatchOutgoingInfo(MpwBriefInfo, userId)` 与 `sendWatchOutgoingInfo` L1651 共享）
- `IGrain{Mcr,Ccr,Mfr}Room` / `Grain{Mcr,Ccr,Mfr}Room`：
  - `Task<*RoomStaticInfo?> getRoomStaticInfo()`（`await this._checkAndInit(); return this._*RoomInfo?.createRoomStaticInfo();`）
  - `Task<*RoomPlayerInfo?> getRoomPlayerInfo()`（`await this._checkAndInit(); return this._*RoomInfo?.createRoomPlayerInfo();`）
- `IGrain{Mrr,Mmr,Atr}Room` / `Grain{Mrr,Mmr,Atr}Room`：
  - `Task<*RoomInfo?> getRoomPublicInfo(int requesterUserId)`（`await this._checkAndInit(); if (this._getIsRoomDeleted() || this._getRoomInfo() is not { } roomInfo) return null; return generateRoomPublicInfo(roomInfo, requesterUserId);` — 非房内成员返回 `null`）
- `IGrainCampaign` / [GrainCampaign.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Campaigns/GrainCampaign.cs#L108)：
  - `Task<CampaignInfo?> getCampaignInfo()`
- `IGrainRlwCampaign` / [GrainRlwCampaign.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/RogueLike/GrainRlwCampaign.cs#L151)：
  - `Task<RlwCampaignInfo?> getCampaignInfo()`

**C. 3 个 Singleton Grain 新增单次批量查询方法（零扇出）**

- `IGrainBroadcastManager` / [GrainBroadcastManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Broadcasts/GrainBroadcastManager.cs)：
  - `Task<BroadcastMessage[]> getMessageDataArray(int[] messageIds)`（先 `_deleteExpiredMessages()`，有变更时 `_persist()`，再按 `HashSet<int>` 筛选 `_messageList`）
- `IGrainLbSpmOverall` / [GrainLbSpmOverall.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Leaderboards/GrainLbSpmOverall.cs#L143)：
  - `Task<NetMessage.Types.MsgLbSpmOverallGetRankInfoArray.Types.Item[]> getRankInfoArray(int[] userIds)`（查 `_rankInfoDict`，未上榜忽略）
- `IGrainLbMrwRank` / [GrainLbMrwRank.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Leaderboards/GrainLbMrwRank.cs#L151)：
  - `Task<NetMessage.Types.MsgLbMrwGetRankIndexArray.Types.Item[]> getRankIndexArray(int warType, int playersCountUnneutral, int[] userIds)`（按 `HashSet<int>` 扫描对应榜单一次返回）

### 4.3 `NmhBatchHelper.cs`、23 个 Handler、`NmhPublics.cs` 与 `NetRequestLimiter.cs`

1. **新增内部公共工具 `Twgs.MainServer/src/netMessageHandler/NmhBatchHelper.cs`**：
   - `public const int MaxBatchSizeLight = 64;`
   - `public const int MaxBatchSizeHeavy = 16;`
   - `public const int GrainConcurrency = 16;`
   - `public static int[]? validateAndDeduplicateIds(RepeatedField<int> rawIds, int maxCount)`：先校验 **`1 <= rawIds.Count <= maxCount`**（严禁去重后再判上限，防止恶意传 10 万个重复 ID 绕过限制），通过后再保序 `Distinct().ToArray()`。
   - `public static async Task<List<TResult>> fetchInChunksAsync<TResult>(IEnumerable<int> ids, Func<int, Task<TResult?>> fetcher, int chunkSize = GrainConcurrency)`：按 `Chunk(chunkSize)` 逐片 `Task.WhenAll`，过滤 `null`。
2. **统一 Handler 校验与执行顺序（全部 23 个 Handler 严格一致）**：
   1. 限流检查失败 -> 统一返回 **`ServerErrorCode.Common_RequestTooFrequent_0001`**；
   2. 未登录 -> `ServerErrorCode.Common_UserNotLoggedIn_0000`；
   3. `await clusterClient.GetGrain<IGrainUser>(requesterUserId).updateLastActivityTimestamp()`；
   4. Guest 拦截（`Mrr`/`Mmr`/`Atr` `GetRoomPublicInfoArray` 与 `MpwWatchGetIncomingInfoArray` 返回 `ServerErrorCode.UserGuestPrivilege_0000`；`MpwWatchGetOutgoingInfoArray` 对齐单条不拦 Guest）；
   5. `NmhBatchHelper.validateAndDeduplicateIds(...)` 失败（以及 `MsgLbMrwGetRankIndexArray` 缺 `HasWarType`/`HasPlayersCountUnneutral`）-> 统一返回 **`ServerErrorCode.Common_BatchRequestInvalid_0000`**；
   6. 存在性批量过滤 -> `Chunk(16) + Task.WhenAll`（或单例 Grain / 纯 DB 单次批量查询）-> 忽略 `null` 组装 `S.InfoArray` -> `netService.reply(...)`。
3. **23 个 Handler 文件清单与 [NmhPublics.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/NmhPublics.cs)**：
   - **原地重写（1 个）**：`user/NmhUserGetPublicInfoArray.cs`
   - **新建（22 个）并登记至 `NmhPublics.cs`**：
     - `user/`: `NmhUserGetBriefInfoArray.cs`、`NmhUserGetOnlineStateArray.cs`
     - `multiPlayerWar/`: `NmhMpwCommonGetWarTimestampArray.cs`、`NmhMpwCommonGetWarSettingsArray.cs`、`NmhMpwCommonGetWarProgressInfoArray.cs`、`NmhMpwWatchGetIncomingInfoArray.cs`、`NmhMpwWatchGetOutgoingInfoArray.cs`
     - `multiCustomRoom/`: `NmhMcrGetRoomStaticInfoArray.cs`、`NmhMcrGetRoomPlayerInfoArray.cs`
     - `coopCustomRoom/`: `NmhCcrGetRoomStaticInfoArray.cs`、`NmhCcrGetRoomPlayerInfoArray.cs`
     - `multiFreeRoom/`: `NmhMfrGetRoomStaticInfoArray.cs`、`NmhMfrGetRoomPlayerInfoArray.cs`
     - `multiRankRoom/`: `NmhMrrGetRoomPublicInfoArray.cs`
     - `multiMatchRoom/`: `NmhMmrGetRoomPublicInfoArray.cs`
     - `autoTourneyRoom/`: `NmhAtrGetRoomPublicInfoArray.cs`
     - `broadcast/`: `NmhBroadcastGetMessageDataArray.cs`
     - `campaign/`: `NmhCampaignGetCampaignInfoArray.cs`
     - `rogueLike/`: `NmhRlwGetCampaignInfoArray.cs`
     - `replay/`: `NmhReplayGetSelfRatingArray.cs`
     - `leaderboard/`: `NmhLbSpmOverallGetRankInfoArray.cs`、`NmhLbMrwGetRankIndexArray.cs`
4. **[NetRequestLimiter.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs)**：
   - 保持 `NrlAll = new (0, 50, 25)` 及所有单 ID 限流器完全不变；
   - 原地升级 `NrlUserGetPublicInfoArray = new (24, 5, 2)`（由 `(1d / 5d, 1d / 10d)` 升级为重载批量限流）；
   - 新增 22 个限流器与对应 `getLimiter(...)` 重载，ID 与 `MessageContainer` Tag 一一对应：
     - **重载 `(5, 2)`（4 个新增）**：`177`、`335`、`532`、`585`
     - **轻量 `(10, 5)`（18 个新增）**：`49`、`50`、`128`、`155`、`156`、`176`、`178`、`190`、`191`、`271`、`285`、`336`、`355`、`356`、`363`、`364`、`391`、`465`

---

## 5. 客户端改动设计（`TinyWarsClientInVite`）

### 5.1 [CachedDataAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/auxiliaryTypes/CachedDataAccessor.ts)：原生 `fetchBatch` 分层冲刷合批引擎

扩展 `CachedDataAccessorOptions`：

```ts
export type CachedDataAccessorOptions<KeyType, DataType = unknown> = {
    fetchData?      : (key: KeyType) => Promise<Networks_Manager.RpcResult<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>>;
    fetchBatch?     : (keys: readonly KeyType[]) => Promise<Networks_Manager.RpcResult<ReadonlyMap<KeyType, AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>>>;
    /** 单批最大 key 数，默认 64；重载资源传 16。 */
    maxBatchSize?   : number;
    /** 冲刷窗口（ms），默认 0（微任务冲刷）；LayeredReadResource 传 12。 */
    batchWindowMs?  : number;
    /** 单 key 在 token 校验通过且 res.ok === true 后触发，供 LayeredReadResource 安全写回 IDB。 */
    onDataFetched?  : (key: KeyType, data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>) => void | Promise<void>;
    dataExpireTime? : number;
    maxRetryCount?  : number;
    retryDelayMs?   : number;
};
```

**7 条核心状态机不变量**：
1. **单轨模式与构造校验**：至少提供 `fetchData` 或 `fetchBatch` 之一；若配置 `fetchBatch`，`N >= 1` 统一单轨走批量接口（无需维护双轨路径）。
2. **分层冲刷窗口**：`batchWindowMs <= 0` 使用 `Promise.resolve().then(...)` 微任务冲刷（与 Node VM 测试沙箱零兼容隐患）；`batchWindowMs > 0` 使用 `globalThis.setTimeout(..., batchWindowMs)`；任一时刻积攒条数达到 `maxBatchSize` 立即取消挂起定时器/微任务标志并同步切出一片派发。
3. **自动分片（Chunking）**：若单次冲刷队列超过 `maxBatchSize`（例如 `Promise.all` 一次请求 50 个 `UserPublicInfo` 而 `maxBatchSize = 16`），自动按 `maxBatchSize` 切片并发派发独立批次，每片独立追踪 token 与重试。
4. **单 key 抢占与乱序保护**：批内每个 key 仍分配独立单调 `_activeFetchTokenDict.set(key, token)`。在冲刷前、回包时、重试触发前以及逐条调用 `setData` 期间（防同步 listener 回调触发嵌套 `setData`/`abortPending`），均严格核对 `this._activeFetchTokenDict.get(key) === token`。若等待冲刷期间被 `setData`/`abortPending` 抢占，立即从 `_pendingBatchKeyMap` 剔除，队列清空时同步取消 `_batchFlushTimeoutId`。
5. **缺失 key 明确落盘 `null`**：当 `res.ok === true` 时，对每个存活 key 取 `res.data.get(key) ?? null` 并调用 `setData(key, value)`，将 `hasData` 置为 `true`、`status: "ready"`、`isFetching: false`，彻底杜绝不存在/已删/无权限 ID 导致 Promise 挂死或无限重拉。
6. **按批共享重试定时器 + 按 key 独立计数**：整批遭遇 `Common_RequestTooFrequent_0001` 且 `Networks_Manager.isConnected()` 时，对批内每个存活 key 递增 `_requestRetryCountDict`；超 `_maxRetryCount` 的 key 立即 `_failActiveFetch`，其余存活 key 共享 **1 个** `_retryDelayMs` 定时器（登记在 `_batchRetryTimeoutSet`），到期后仅对仍存活的 key 重发该批（不扇出 N 个定时器，不重发中途已被 Push/`setData` 满足或被取消的 key）。
7. **异常清理与 `onDataFetched` 安全持久化**：非限流错误、断连或 `fetchBatch` 抛异常时，对批内全部存活 key 逐一 `_failActiveFetch`；无参 `abortPending()` 必须清空 `_pendingBatchKeyMap`、取消 `_batchFlushTimeoutId` 与 `_batchRetryTimeoutSet` 中全部定时器。`onDataFetched(key, value)` 仅在 token 存活且 `res.ok === true` 时触发（异步异常仅 `Logger.warn`），保证失败/限流/抢占的旧回包绝不污染 IndexedDB，且服务端确认已删除的缺席 key（落盘 `null`）能同步清理 IDB 脏缓存。[ReadResource.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/auxiliaryTypes/ReadResource.ts) 本身**保持零逻辑改动**。

### 5.2 14 个 Proxy/Gateway 与 14 个 Model/Provider 接入规范

**公共转换原则**：
- 新增的 22 个 `req*Array(ids)` 函数**纯执行 `Networks_Manager.request(...)` 并返回 `RpcResult`**，不调用 `Model.updateOn*`，不派发任何单 ID `Notifications_Dispatcher.dispatch(...)`（避免 N 次重绘风暴与误触 `LobbyBadgeController`）。
- 原地升级的 `Users_Proxy.reqUserGetPublicInfoArray(userIdArray)` **必须保留 `timeoutMs : 60_000`**（守卫 `tests/ws-rpc-manager.test.mjs:549`），可保留单条数组级 `Notifications_Dispatcher.dispatch("MsgUserGetPublicInfoArray", { msg : res.data })` 以防外部引用。
- 24 个已接入 `fetchBatch` 的 `CachedDataAccessor` 移除冗余 `fetchData`（保留所有单 ID `Proxy.req*` 供直接调用与服务端 Push 处理）。
- **2 个有值形状转换资源**：
  - `Users_Model.UserOnlineStateResource`：命中项映射 `{ isOnline: item.getIsOnline() ?? false, lastActivityTime: item.getLastActivityTime() ?? 0 }`，缺席项映射 `null`。
  - `LeaderboardModel.SpmOverallRankInfoResource`：命中项映射 `Object.freeze({ rankIndex: item.getRankIndex() ?? null, score: item.getScore() ?? null })`，缺席项（未上榜用户）必须映射 **`Object.freeze({ rankIndex: null, score: null })`**（严格对齐单条版既有契约）。
- **通知类型表**：22 个新批量 RPC 不派发通知，**无需**修改 `src/notifications/Mapping.ts`（`MsgUserGetPublicInfoArray` 已有条目且 `S` 类型随生成文件自动更新）。

| Proxy/Gateway 文件 | 新增/升级 RPC 函数 | Model/Provider 文件 | 接入的 `ReadResource` | `maxBatchSize` / `batchWindowMs` / `onDataFetched` |
|--------------------|--------------------|---------------------|-----------------------|----------------------------------------------------|
| [src/users/Proxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Proxy.ts) | `reqUserGetPublicInfoArray`（升级，保留 `60_000`）、`reqUserGetBriefInfoArray`、`reqUserGetOnlineStateArray` | [src/users/Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts) | `UserPublicInfoResource`、`UserBriefInfoResource`、`UserOnlineStateResource` | `16/0ms`、`64/0ms`、`64/0ms`（保留 `dataExpireTime=5`） |
| [src/multiPlayerWar/model/MpwProxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/model/MpwProxy.ts) | `reqMpwCommonGetWarTimestampArray`、`reqMpwCommonGetWarSettingsArray`、`reqMpwCommonGetWarProgressInfoArray` | [src/multiPlayerWar/model/MpwModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/model/MpwModel.ts) | `WarTimestampResource`、`WarSettingsResource`、`WarProgressInfoResource` | `64/0ms`（`dataExpireTime=30`）、`16/12ms` + `StoreMpwWarSettings`、`64/12ms` + `StoreMpwWarProgressInfo` |
| [src/watchWar/model/WwProxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/watchWar/model/WwProxy.ts) | `reqMpwWatchGetIncomingInfoArray`、`reqMpwWatchGetOutgoingInfoArray` | [src/watchWar/model/WwModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/watchWar/model/WwModel.ts) | `WatchIncomingInfoResource`、`WatchOutgoingInfoResource` | `64/0ms`、`64/0ms` |
| [src/multiCustomRoom/model/McrProxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiCustomRoom/model/McrProxy.ts) | `reqMcrGetRoomStaticInfoArray`、`reqMcrGetRoomPlayerInfoArray` | [src/multiCustomRoom/model/McrModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiCustomRoom/model/McrModel.ts) | `RoomStaticInfoResource`、`RoomPlayerInfoResource` | `64/12ms` + `StoreMcrRoomStaticInfo`、`64/0ms` |
| [src/coopCustomRoom/model/CcrProxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/coopCustomRoom/model/CcrProxy.ts) | `reqCcrGetRoomStaticInfoArray`、`reqCcrGetRoomPlayerInfoArray` | [src/coopCustomRoom/model/CcrModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/coopCustomRoom/model/CcrModel.ts) | `RoomStaticInfoResource`、`RoomPlayerInfoResource` | `64/12ms` + `StoreCcrRoomStaticInfo`、`64/0ms` |
| [src/multiFreeRoom/model/MfrProxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiFreeRoom/model/MfrProxy.ts) | `reqMfrGetRoomStaticInfoArray`、`reqMfrGetRoomPlayerInfoArray` | [src/multiFreeRoom/model/MfrModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiFreeRoom/model/MfrModel.ts) | `RoomStaticInfoResource`、`RoomPlayerInfoResource` | `16/12ms` + `StoreMfrRoomStaticInfo`、`64/0ms` |
| [src/multiRankRoom/model/MrrProxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiRankRoom/model/MrrProxy.ts) | `reqMrrGetRoomPublicInfoArray` | [src/multiRankRoom/model/MrrModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiRankRoom/model/MrrModel.ts) | `RoomInfoResource` | `64/0ms` |
| [src/multiMatchRoom/model/MmrProxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiMatchRoom/model/MmrProxy.ts) | `reqMmrGetRoomPublicInfoArray` | [src/multiMatchRoom/model/MmrModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiMatchRoom/model/MmrModel.ts) | `RoomInfoResource` | `64/0ms` |
| [src/autoTourneys/rooms/Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/autoTourneys/rooms/Gateway.ts) | `reqAtrGetRoomPublicInfoArray` | [src/autoTourneys/rooms/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/autoTourneys/rooms/Provider.ts) | `RoomInfoResource` | `64/0ms` |
| [src/broadcasts/Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/broadcasts/Gateway.ts) | `reqBroadcastGetMessageDataArray` | [src/broadcasts/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/broadcasts/Provider.ts) | `MessageDataResource` | `64/0ms` |
| [src/campaigns/mains/Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/campaigns/mains/Gateway.ts) | `reqCampaignGetCampaignInfoArray` | [src/campaigns/mains/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/campaigns/mains/Provider.ts) | `CampaignInfoResource` | `16/0ms` |
| [src/rogueLike/mains/Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/rogueLike/mains/Gateway.ts) | `reqRlwGetCampaignInfoArray` | [src/rogueLike/mains/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/rogueLike/mains/Provider.ts) | `CampaignInfoResource` | `16/0ms` |
| [src/replayWar/model/RwProxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwProxy.ts) | `reqReplayGetSelfRatingArray` | [src/replayWar/model/RwModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwModel.ts) | `ReplaySelfRatingResource` | `64/0ms` |
| [src/leaderboard/model/LeaderboardProxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/leaderboard/model/LeaderboardProxy.ts) | `reqLbSpmOverallGetRankInfoArray`、`reqLbMrwGetRankIndexArray` | [src/leaderboard/model/LeaderboardModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/leaderboard/model/LeaderboardModel.ts) | `SpmOverallRankInfoResource`、`MrwStdRankIndexResource`、`MrwFogRankIndexResource` | 均为 `64/0ms`（后两者共用 `reqLbMrwGetRankIndexArray`） |

### 5.3 3 个旧面板定向适配

1. **[MpwTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/view/MpwTopPanel.ts)**（L97, L117–120, L142, L161, L263, L547, L562, L578）：
   - `Panel` 与 `PlayerRenderer` 两处均移除 `MsgUserGetOnlineState` 通知监听；
   - `Panel` 改用 `Users_Model.UserOnlineStateResource.subscribeAll`（过滤当前回合玩家 `userId` 调用在线状态刷新），在打开/应用数据时订阅并在 `_onClosed` 退订；
   - `PlayerRenderer` 改用 `Users_Model.UserOnlineStateResource.subscribe(userId, ...)`，在 `_doApplyOpenData` 切换 `userId` 时先退订旧订阅再建立新订阅，并在 renderer 移除/销毁钩子（施工时核对 `UiListItemRenderer` 基类清理生命周期，确保 `removeAllItems()` 时 100% 释放）执行退订；
   - 保留 4 处 `Users_Model.getUserOnlineState(userId)` 触发调用，同一 `TimeTick` 内多玩家自动合批为 1 条 `MsgUserGetOnlineStateArray`。
2. **[AtSetInitialBracketsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/autoTourneys/mains/views/AtSetInitialBracketsPanel.ts#L264-L268)**：
   - 删除 `Users_Proxy.reqUserGetPublicInfoArray([...userIdSet])` 与 `await Timer_TimerModel.wait(2000)`；
   - 替换为 `FloatText.showLang(Lang_TextType.TextType.A0040); await Promise.all([...userIdSet].map(userId => Users_Model.getUserPublicInfo(userId)));`，精准等待全部分片批量拉取完成。
3. **[MpwMyWarListPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/view/MpwMyWarListPanel.ts#L61-L129)**：
   - 移除 `Panel` 级 `TimeTick` 监听及 `_countdownForAutoUpdate` / `MAX_COUNTDOWN_FOR_AUTO_UPDATE` 30s 全量列表轮询；
   - 新增监听 `LobbyBadgeUpdated` 与 `MsgMpwCommonBroadcastGameStart`（带短防抖/在途合并，调用 `_updateGroupWarList()` 并保留当前 `selectedWarId`）；
   - **显式保留**行内 `WarRenderer` 的 `TimeTick`（L375），每秒刷新 `restTimeToBoot` 倒计时与红点（30s `WarTimestamp` 过期时同帧 20 行自动合批为 1 条 `MsgMpwCommonGetWarTimestampArray`）。

### 5.4 `src/internal.ts` 与 `DomainReadModelRegistry` 核查
零新增模块，tri-barrel（`internal.ts` / `internalBoard.ts` / `internalLegacy.ts`）导出顺序与 `DomainReadModelRegistry` 注册清单零改动。

---

## 6. 受影响既有测试、新增测试清单与关键坑点排查

### 6.1 服务端新增测试（`Twgs.MainServer.Tests/BatchRpcAndIndexTests.cs`）
- **参数边界与防绕过**：全部 23 个批量 Handler 传空数组、轻量 `65`、重载 `17`、以及去重前超限（如 17 个重复 ID 调重载接口）均返回 `Common_BatchRequestInvalid_0000`。
- **宽容部分缺失与防幽灵激活**：混合存在与不存在 ID 时仅返回存在项，且对不存在 ID **零调用** `IClusterClient.GetGrain<IGrain*>(missingId)`。
- **权限过滤**：Guest 调 `Mrr`/`Mmr`/`Atr`/`WatchIncoming` 返回 `UserGuestPrivilege_0000`；非房内成员查 `Mrr`/`Mmr`/`Atr` 被静默忽略；Guest 调 `WatchOutgoing` 正常放行。
- **限流一致性**：轻量 `(10, 5)`、重载 `(5, 2)` 撞限流全部返回 `Common_RequestTooFrequent_0001`（重点覆盖 `Campaign`/`RlwCampaign`）。
- **`MsgUserGetPublicInfoArray` 原地升级**：单包返回 `InfoArray`，零额外单 ID 推送。
- **`GrainMpwWar.getWarTimestamp()`**：仅从 `MpwBriefInfo` 读取，不触发 `SerialWar` 反序列化。
- **Store 辅助与索引**：`StoreForUser.filterExistingUserIds`、`StoreForReplayRating.getRatingDict`（基于 test repository）与 7 个 Store 二级索引定义核验。

### 6.2 客户端既有守卫与新增测试
- **必跑既有守卫**：
  - `tests/cached-data-accessor.test.mjs`
  - `tests/read-resource.test.mjs`
  - `tests/ws-rpc-manager.test.mjs`（含 `reqUserGetPublicInfoArray` `60_000` 与 `23` 文件 / `97` Push 守卫）
  - `tests/domain-read-models-lifecycle.test.mjs`
  - `tests/internal-modules.test.mjs`
  - `tests/app-core-bootstrap.test.mjs`
- **新增/扩充单测**：
  1. 扩充 `tests/cached-data-accessor.test.mjs`（或新增 `tests/cached-data-accessor-batch.test.mjs`）：微任务合批（`0ms`）、跨宏任务 `12ms` 短窗合批、满 `maxBatchSize` 立即冲刷、超 `maxBatchSize` 自动分片、缺席 key 落盘 `null`、按批共享重试定时器与中途单 key 被 `setData`/`abortPending` 抢占剔除、无参 `abortPending()` 清理挂起窗口与重试定时器、`onDataFetched` 仅在 token 存活且 `res.ok === true` 时触发（抢占/失败绝不写 IDB）。
  2. 新增 `tests/batch-rpc-domains.test.mjs`：验证代表性资源（`Users_Model` 3 个、`MpwModel` 两级 Layered 链、`Mcr`/`Mfr`/`Mrr` 房间、`LeaderboardModel` `SpmOverall` 未上榜默认值与 `MrwStd`/`MrwFog` 共用 RPC、`Broadcast`/`Campaign`/`Rlw`/`Replay`）的合批分片、IDB 写入与零单 ID 通知派发，以及 `AtSetInitialBracketsPanel` 去除 `wait(2000)` 回归断言。

### 6.3 8 项关键坑点提前预警
1. **防幽灵 Orleans Grain 激活**：严禁直接对未验证存在的 ID 调 `GetGrain<IGrain*>(id)`（会触发 `OnActivateAsync` 查空库/抛异常或常驻空 Grain）。
2. **上限校验必须基于去重前的 `rawCount`**：防止恶意传入 `[1, 1, 1, ... × 10000]` 绕过校验。
3. **`4 MB` 帧上限与 `16`/`64` 分级**：`NetServiceOptions.MaxMessageBytes = 4 MB`，5 个重载接口（尤其是含 `InitialWarData` 的 `MpwWarSettings` / `MfrRoomStaticInfo`）上限必须锁死 `16`。
4. **`LayeredReadResource` 异步 IDB 未命中窗口与防脏写**：必须配 `batchWindowMs = 12` ms 跨宏任务收集 IDB miss，并通过 `onDataFetched`（在 token 校验通过后）写 IDB，严禁在 `fetchBatch` 内提前盲写 IDB。
5. **`StoreForSpmRank` 实际列名是 `mapId` 而非 `normalMapId`**：SQL 建索引必须使用 `K.NormalMapId`（`"mapId"`）。
6. **`LeaderboardModel.SpmOverallRankInfoResource` 未上榜语义**：缺席用户需映射为 `Object.freeze({ rankIndex: null, score: null })` 而非 `null`，与单条版保持 100% 一致。
7. **`tests/ws-rpc-manager.test.mjs:549` 与 `23 / 97` 守卫**：`Users_Proxy.reqUserGetPublicInfoArray` 必须保留 `timeoutMs : 60_000`；不增删任何 Push 监听。
8. **`Campaign` / `RogueLike` 限流错误码统一为 `0001`**：新批量 Handler 必须返回 `Common_RequestTooFrequent_0001`（切勿照抄单条版历史遗留的 `0000`），否则 `CachedDataAccessor` 不会自动退避重试。

---

## 7. 分阶段实施清单与全量验收方案

### Phase 1：协议与错误码增量及双端生成（`TinyWarsExternals`）
- [x] 在 `utils/ErrorCodeGenerator/src/SrcServerErrorCode.ts` 末尾追加 `Common_BatchRequestInvalid_0000`，运行 `ErrorCodeGenerator\publish.bat`。
- [x] 在 `utils/ProtoGenerator/protoSrc/CommonProto.proto` 中升级 `MsgUserGetPublicInfoArray`（Tag `24`）并新增 22 个批量消息与 `MessageContainer` Tag，运行 `ProtoGenerator\publish.bat`。
- [x] 在客户端 `src/lang/ErrorText.ts` 末尾补齐 `Common_BatchRequestInvalid_0000` 中英双语文案。
- [x] 校验双端生成产物与 `git diff`，确认未手改任何生成文件。

### Phase 2：服务端索引迁移、Grain 方法、23 个 Handler、限流与单测（`TinyWarsGameServerCs`）
- [x] 在 `StoreManager.cs` 抽取 `ensureIndexesAsync(...)`，同步接入 `StoreForChatMessage` 与 7 个目标 Store（`MapEditorData`、`User`、`SpmRank`、`CawValidation`、`SpwValidation`、`ChatReadProgress`、`Mail`）。
- [x] 实现 `StoreForUser.filterExistingUserIds`、`StoreForReplayRating.getRatingDict`（含 `IReplayRatingRepository` 测试接缝）。
- [x] 实现 9 个 Manager Grain 批量存在性过滤方法、13 组 Entity Grain 纯只读方法与 3 个 Singleton Grain 批量方法。
- [x] 新增 `NmhBatchHelper.cs`、重写 `NmhUserGetPublicInfoArray.cs`、新增 22 个 Handler、注册至 `NmhPublics.cs`、更新 `NetRequestLimiter.cs`。
- [x] 编写并跑通 `Twgs.MainServer.Tests/BatchRpcAndIndexTests.cs`。
- [x] 执行 `dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet` 与 `dotnet test Twgs.MainServer.Tests --no-build`。

### Phase 3：客户端合批引擎、24 个 `ReadResource` 接入、3 个旧面板适配与单测（`TinyWarsClientInVite`）
- [x] 升级 `src/auxiliaryTypes/CachedDataAccessor.ts` 支持 `fetchBatch`、`maxBatchSize`、`batchWindowMs`、`onDataFetched` 与全部 7 条状态机不变量。
- [x] 改造 14 个 Proxy/Gateway 与 14 个 Model/Provider 接入全部 24 个 `ReadResource`（保持 `Users_Proxy.reqUserGetPublicInfoArray` 的 `timeoutMs : 60_000`）。
- [x] 定向适配 `MpwTopPanel.ts`、`AtSetInitialBracketsPanel.ts`、`MpwMyWarListPanel.ts`。
- [x] 扩充/新增 `cached-data-accessor-batch.test.mjs` 与 `batch-rpc-domains.test.mjs`。
- [x] 执行 `npm run check`（`tsc --noEmit`）与全部受影响/新增 Node 测试（含 `ws-rpc-manager.test.mjs`、`read-resource.test.mjs`、`domain-read-models-lifecycle.test.mjs`、`internal-modules.test.mjs`）。

### Phase 4：全量自动化回归与本地真机 `Twgs.MainServer` + MySQL E2E 验收
- [x] 启动本地 `Twgs.MainServer` + MySQL，验证启动日志输出 7 张表的索引幂等检查/添加成功，并执行 `SHOW INDEX` 确认全部 7 个二级索引存在。
- [x] 在浏览器 DevTools（`chrome-devtools-local`）验证以下场景的 WebSocket 帧合批效果：
  - `MpwMyWarListPanel`（20+ 战局）：收敛为 1 条 `MsgMpwCommonGetWarTimestampArray` + 1 条 `MsgMpwCommonGetWarProgressInfoArray` + 分片 `MsgMpwCommonGetWarSettingsArray`（每片 ≤ 16），且无 30s 盲轮询风暴；
  - `MpwJoinRoomListPanel` / `MpwMyRoomListPanel`：房间静态/玩家/公开信息按批合并，无单 ID 通知重绘风暴；
  - `UserOnlineUsersPanel` / `MpwTopPanel`：`UserOnlineState` 自动合批且在线状态实时刷新；
  - `AtSetInitialBracketsPanel`：去掉 2s 盲等后精准加载全员 `UserPublicInfo`；
  - 正常浏览全程零 `Common_RequestTooFrequent_0001` 突发报错。
- [x] 确认三仓无遗留临时脚本/调试文件，更新本章节验收记录（若需提交，等待用户明确指令）。

---

### Phase 4 验收记录（2026-12-28）

- **三仓基线提交**：
  - `TinyWarsExternals`: `ab98fca52`（Phase 1：批量 RPC 协议、`Common_BatchRequestInvalid_0000` 并重编 `CommonProto.dll`）
  - `TinyWarsGameServerCs`: `603ba3a6`（Phase 2：7 处 MySQL 二级索引幂等迁移、防幽灵 Grain 批量方法、23 个批量 Handler、分级限流与单测）
  - `TinyWarsClientInVite`: `72b9bad9`（Phase 3：`CachedDataAccessor` 原生合批引擎、24 个 `ReadResource` 单轨接入、3 个旧面板定向适配与单测）
- **全量自动化回归**：
  - **服务端**（`TinyWarsGameServerCs`）：
    - `dotnet build TinyWarsGameServerCs.sln --no-restore --disable-build-servers -m:1 --verbosity minimal`：exit `0`（`0` 警告，`0` 错误）。
    - `dotnet test TinyWarsGameServerCs.sln --no-build --disable-build-servers -m:1 --verbosity minimal`：**142 / 142 pass**（`0` 失败，`0` 跳过，`6 s`；含 `BatchRpcAndIndexTests` 全部 `11` 个测试，已通过 `--list-tests` 核验。注：首次与 `npm test` 并发运行时 `OutboundChannel_ConcurrentProducersAcrossMultipleWaves_PreservesOrderWithoutLossOrDuplicates` 出现一次瞬时超时，单独重跑 `660 ms` 通过，随后无并发全量重跑 `142 / 142` 全绿）。
  - **客户端**（`TinyWarsClientInVite`）：
    - `npm run check`（`tsc --noEmit`）：exit `0`。
    - `npm test`：**758 / 758 pass**（`0` 失败，`0` 跳过；含 `cached-data-accessor-batch.test.mjs`、`batch-rpc-domains.test.mjs`、`cached-data-accessor.test.mjs`、`read-resource.test.mjs`、`ws-rpc-manager.test.mjs`、`domain-read-models-lifecycle.test.mjs`、`internal-modules.test.mjs`、`app-core-bootstrap.test.mjs`）。
    - `npm run testEgretCircleRef`：**7 / 7 pass**。
    - `npm run build`（`tsc && vite build`）：exit `0`（`1.33s`）。
    - ESLint：`npx eslint` 检查核心重构文件（`CachedDataAccessor.ts`、`MpwMyWarListPanel.ts`、`MpwTopPanel.ts`、`users/Proxy.ts`、`watchWar/model/Ww{Model,Proxy}.ts`、`campaigns/mains/{Gateway,Provider}.ts`、`rogueLike/mains/{Gateway,Provider}.ts`）exit `0`（`0` 错误，`0` 警告）；其余旧文件存量 `key-spacing` / `object-shorthand` / `unused-*` 风格提示未作无关改动。
- **本地真机 `Twgs.MainServer`（`DevelopmentA`, `ws://127.0.0.1:4000`）+ MySQL（`TinywarsLegacy`）+ Chrome（`chrome-devtools-local` MCP，复用预存 Vite PID `34116` `http://127.0.0.1:5173`）验收**：
  1. **MySQL 7 处二级索引迁移与重启幂等**：
     - 迁移前 `INFORMATION_SCHEMA.STATISTICS` 确认 7 张表均无对应新二级索引；
     - 首次启动（Run 1）：依次输出 `Adding index` 日志，全部 7 处二级索引创建成功（`ChatReadProgress.idx_target (toCategory, toTarget)`、`Mail.idx_createTimestamp (createTimestamp)`、`MapEditorData.idx_reviewStatus (reviewStatus)`、`SpmRank.idx_map_cfg_rule (mapId, configVersion, ruleId)`、`SpwValidation.idx_userId (userId)`、`CawValidation.idx_userId (userId)`、`User.idx_emailAddress (emailAddress)`），零 `Error` / `Exception`；
     - 重启验证（Run 2）：日志 **0** 条 `Adding index`、**0** 条 `Error` / `Exception`，`INFORMATION_SCHEMA.STATISTICS` 结果完全一致无重复。
  2. **Scenario 1 — `MpwMyWarListPanel`（20 场真实进行中 MCW 战局，清空内存与 IDB 缓存）**：
     - 冷开全量合批（`preIdb: 0/0` → `ready: 20/20` → `idb: 20/20`）：
       - `MsgMpwCommonGetJoinedMpwIdArray`: **1** 次；
       - `MsgMpwCommonGetWarTimestampArray`: **1** 次（`reqCount=20, 31 B` → `respCount=20, err=0, 133 B`, `2 ms` RTT，零 `SerialWar` 反序列化）；
       - `MsgMpwCommonGetWarSettingsArray`: 分片 **2** 次（`16` + `4`，每片 ≤ 16；`2630 B` + `667 B`）；
       - `MsgMpwCommonGetWarProgressInfoArray`: **1** 次（`reqCount=20, 31 B` → `respCount=20, err=0, 775 B`）；
       - 全流程约 `39 ms`，**0** 单 ID 请求、**0** 单 ID 通知、**0** `Common_RequestTooFrequent_0001`。
     - **36s 保持打开窗口**：**0** 次 `MsgMpwCommonGetJoinedMpwIdArray`（30s 盲轮询彻底消除）；30s `WarTimestamp` 过期后 20 行合批为 **1** 次 `MsgMpwCommonGetWarTimestampArray(20)`（`0` 次 `WarProgressInfoArray` / `WarSettingsArray` 重拉）；**0** 单 ID 通知、**0** `0001`。
     - **事件驱动防抖刷新 + 选中保留**：选中 `warId=6` 后间隔 `40 ms` 连续派发 2 次 `LobbyBadgeUpdated`，收敛为 **1** 次 `MsgMpwCommonGetJoinedMpwIdArray`，`selectedWarId` 保持 `6`。
  3. **Scenario 2 — `MpwJoinRoomListPanel` / `MpwMyRoomListPanel`（4 MCR + 2 CCR + 2 MFR 真实房间）**：
     - `MpwJoinRoomListPanel`（`tabB`）：`MsgMcrGetRoomStaticInfoArray(3→3, 404 B)`、`MsgCcrGetRoomStaticInfoArray(2→2, 381 B)`、`MsgMfrGetRoomStaticInfoArray(2→2, 22665 B)`、`MsgMcrGetRoomPlayerInfoArray(1→1, 29 B)`；**0** 单 ID 房间请求、**0** 单 ID 通知、**0** `0001`。
     - `MpwMyRoomListPanel`（`tabA`）：`MsgMcrGetRoomStaticInfoArray(4→4, 535 B)`、`MsgCcrGetRoomStaticInfoArray(2→2, 381 B)`、`MsgMfrGetRoomStaticInfoArray(2→2, 22665 B)`、`MsgMcrGetRoomPlayerInfoArray`（2 批：`1` + `3`，均走批量接口）、`MsgCcrGetRoomPlayerInfoArray(2→2, 93 B)`、`MsgMfrGetRoomPlayerInfoArray(2→2, 49 B)`；**0** 单 ID 房间请求、**0** 单 ID 通知、**0** `0001`。
  4. **Scenario 3 — `UserOnlineUsersPanel` / `MpwTopPanel`**：
     - `UserOnlineUsersPanel`：`MsgUserGetBriefInfoArray` **1** 次（`2→2, 41 B`），**0** 单 ID 通知、**0** `0001`。
     - `MpwTopPanel`（进入真实战局 `warId=4`）：首次获取对手在线态走 `MsgUserGetOnlineStateArray(1→1, 23 B)`（`isOnline: true`）；4 用户并发 `Promise.all` 合批为 **1** 次 `MsgUserGetOnlineStateArray(4→4, 65 B)`；`p0d4_b` 登出并等待过 `5s` TTL 刷新后，`PlayerRenderer` 实时切换为 `uncompressedColorRed0000`；重登并等待过 `5s` TTL 刷新后切回 `uncompressedColorGreen0000`；全程 **0** 条 `MsgUserGetOnlineState` 单 ID 通知；`gotoLobby()` 退出后面板与行内 `_unsubUserOnlineState` 均置 `null`（零泄漏）。
  5. **Scenario 4 — `AtSetInitialBracketsPanel`（20 真实用户合成首轮 10 场对阵）**：
     - 全量加载完成耗时 **`202 ms`**（显著快于原 `2000 ms` 盲等），`boundRows: 10`，`loadedCount: 20`；
     - `MsgUserGetPublicInfoArray` 分片 **3** 批（`16` + `2` + `2`，每片 ≤ 16；纯 `Promise.all(20)` 核验为 `16` + `4`）；
     - **0** 条服务端单 ID `MsgUserGetPublicInfo` 推送、**0** 单 ID 通知、**0** `0001`。
  6. **Scenario 5 — 其余 10 域批量 RPC 冒烟、缺席值语义与边界防绕过**：
     - `WatchIncoming`/`WatchOutgoing`（`3→2`, 缺席 `999999999` 落盘 `null`）、`Broadcast`/`ReplaySelfRating`/`Mrr`/`Mmr`/`Atr`（`2→0`, 均落盘 `null`）、`Campaign`（`2→1`, `24 B`）、`RogueLike`（`2→1`, `81 B`）、`SpmOverall`（`2→0`, 未上榜与缺席均映射 `{ rankIndex: null, score: null }`）、`MrwStd`+`MrwFog`（共用 `MsgLbMrwGetRankIndexArray`, `2→0`）；全部 `err: 0, notifs: 0`。
     - 边界校验：空数组 `[]`、轻量 `65` ID、重载去重前 `17` 个重复 ID 均返回 `Common_BatchRequestInvalid_0000`（`18477`）。
  - **控制台卫生**：`tabA` 与 `tabB` 均 `window.__pageErrors: []`；`list_console_messages(types: ["error"])` 仅含改写本地 `serverUrl` 前连接默认远端 `wss://ws_legacy.tinywars.online/` 的预期握手失败日志，E2E 全程零业务错误/异常。
- **清理确认**：已关闭 `tabA`（`12`）/ `tabB`（`13`）（保留原始标签页 `4`），停止本次启动的 `Twgs.MainServer` 守护进程（保留预存 Vite PID `34116`、MySQL PID `6756` 与调试 Chrome PID `35712`），确认端口 `4000` 已释放，删除 `scratch/` 全部临时文件，并在停服后清理测试战局/房间/账号/会话行且恢复 `BasicInfo` 计数器（MySQL 恢复基线：`User=211`、`UserSession=1`、`MpwOngoingWar=0`、`MpwActionResult=0`、`McrRoom=0`、`CcrRoom=0`、`MfrRoom=0`、`AutoTourney=0`、`nextMpwId=4`、`nextMcrId=6`、`nextMfrId=2`、`nextCcrId=0`、`lastOnlineTimestamp=1798378444`；7 处新二级索引全部完好）。未在仓库或文档写入任何密码或 Token；未改动根 `README.md`；未执行 `git stage` / `git commit`。
