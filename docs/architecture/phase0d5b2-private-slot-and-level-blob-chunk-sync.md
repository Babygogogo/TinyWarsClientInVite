# Phase 0D-5b2：私有槽位与关卡 BLOB 分片同步、限流解锁、`AuxiliaryTypes_ChunkSync` 共享内核与孤儿自清设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录引入 React + Tailwind 之前 **Phase 0D-5b2**（双仓联动：`Me` / `Spm` / `Campaign` / `Rlw` 4 组 BLOB 批量接口分级分片与容错、清零全服最后 4 个 `1/100s` 限流器并放宽 2 个关卡数组限流至 `(10, 5)`、服务端 `StoreForMapEditorData` / `StoreForSpmWarSaveSlot` 测试注入与 SQL 参数化、新建纯 Core 共享分片内核 `AuxiliaryTypes_ChunkSync` 统一承载 4 组 BLOB 同步 + 重构 `0D-5a` `NormalMapModel`/`RwModel`、4 个 `*Array` 请求去副作用化与 4 个 `ReadResource` 全面接入 `CachedDataAccessor.fetchBatch`、`Store2.setDataBatch` 单事务落盘、云端已删孤儿槽位自清，以及双仓单测 + 全服“零 `1/100s`”静态守卫 + 本地真实 `Twgs.MainServer` / MySQL / Chrome 四场景 E2E 验收）的精确设计与验收方案。  
> **对齐状态**：已于 2026-12-29 完成双仓只读审计并通过 `/grill-me` 确认全部 6 项核心决策，可直接进入实施。  
> **前置假设**：Phase 0A ~ Phase 0E-3b、[phase0d5a-readonly-limiters-map-brief-and-catalog-chunk-sync.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0d5a-readonly-limiters-map-brief-and-catalog-chunk-sync.md)（Phase 0D-5a）与 [phase0d5b1-indexeddb-incremental-migration-and-hardening.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0d5b1-indexeddb-incremental-migration-and-hardening.md)（Phase 0D-5b1）均已验收通过；后续 **0D-5b3**（独立客户端错误上报通路）与 **0D-5c**（错误码瘦身、多语言按语种拆包与 `ErrorText` 三语回退）均另立文档。

---

## 1. 背景、目标、已确认的 6 项核心决策与非目标（Goals & Non-Goals）

### 1.1 背景与目标

在进入 React + Tailwind 重构之前，对 `Me` / `Spm` / `Campaign` / `Rlw` 4 套结构完全同构的 `AllTimestamps → Get*Array → Store2(IDB)` 管线与 `0D-5a` 既有分片实现进行双仓只读审计，确认存在以下 **5 项结构性缺口**：

1. **全服最后 4 个 `1/100s` 限流器与 2 个偏严关卡数组限流器**：[NetRequestLimiter.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs#L49-L52) 与 [L139-L141](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs#L139-L141) 中，`NrlMeGetAllMapDataTimestamps` (60)、`NrlMeGetMapDataArray` (63)、`NrlSpmGetAllWarSaveSlotTimestamps` (243)、`NrlSpmGetWarSaveSlotFullDataArray` (245) 仍锁死在 `(1d / 100d, 1d / 200d)`；而 [L293](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs#L293) `NrlCampaignGetMapRawDataArray` (524) 与 [L323](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs#L323) `NrlRlwGetMapRawDataArray` (564) 仍为 `(2, 1)`，未来 React 多组件挂载/切页极易撞限流中断加载。
2. **4 个 BLOB 批量接口均无单包分片保护，逼近 `4 MB MaxMessageBytes` 红线**：[NetServiceOptions.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/net/NetServiceOptions.cs#L12) 单包上限为 **`4 MB`**。目前 [NmhMeGetMapDataArray.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/mapEditor/NmhMeGetMapDataArray.cs#L34-L40)（上限 100 槽）、[NmhSpmGetWarSaveSlotFullDataArray.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/singlePlayerMode/NmhSpmGetWarSaveSlotFullDataArray.cs#L34-L40)（上限 10 槽重 `SerialWar`）、[NmhCampaignGetMapRawDataArray.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/campaign/NmhCampaignGetMapRawDataArray.cs#L41-L47)（上限 100 关）、[NmhRlwGetMapRawDataArray.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/rogueLike/NmhRlwGetMapRawDataArray.cs#L40-L46)（上限 100 关）均允许单包返回全部 `MEDIUMBLOB`，且拒绝重复 ID、各自返回不同的校验错误码；另外 [StoreForMapEditorData.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForMapEditorData.cs#L221) 中 `getAllDataList` 的 `userId` 尚未参数化，且 `StoreForMapEditorData` / `StoreForSpmWarSaveSlot` 均缺少 `StoreForReplay` 同款的测试注入缝。
3. **客户端 4 组 BLOB 同步未分片、未批写、无退避重试、无孤儿槽位自清**：
   - 4 个模型（[MeModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/models/MeModel.ts#L160-L175)、[SpmModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerMode/model/SpmModel.ts#L204-L219)、[Campaigns/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/campaigns/mains/Provider.ts#L267-L274)、[RogueLike/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/rogueLike/mains/Provider.ts#L499-L506)）仍通过 `Promise.all(...setData)` 触发 N 个独立 IDB `readwrite` 事务（未接入 `0D-5b1` 的 `Store2.setDataBatch`），且无 `0001` 退避重试、无代际取消与同步进度快照；
   - `MeModel` / `SpmModel`（以及 `Campaign` / `Rlw`）同步时若云端已删除某槽位/关卡，本地 `Store2` 里的旧孤儿记录永远不会被清理（`Spm` 关联的 `SpwBoardViewTransformId` 亦残留）。
4. **4 个 `ReadResource` 尚未接入 `CachedDataAccessor.fetchBatch` 合批，4 个 `*Array` 请求函数仍有副作用**：并发按需读取多槽/多关时仍逐条打向 `(2, 1)` 单条接口；同时经递归扫描确认除 4 个 Proxy/Gateway 自身与 `Mapping.ts` / `proto/` 外，**没有任何 UI 面板订阅**这 4 条 `*Array` 通知，具备安全去副作用化条件。
5. **分片重试与进度状态机面临 6 份重复代码**：[NormalMapModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/normalMap/model/NormalMapModel.ts#L38-L134)（及 L322–L468）与 [RwModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwModel.ts#L31-L127)（及 L293–L439）已存在两份几乎完全相同的串行分片/退避/进度 Store 实现；若再向 `Me`/`Spm`/`Campaign`/`Rlw` 复制 4 份，全仓将堆叠 **6 份**重复异步状态机与定时器清理代码。

### 1.2 已确认的 6 项核心决策（2026-12-29）

| # | 议题 | 已选方案 | 核心决定 |
|---|------|----------|----------|
| 1 | 文档编号与覆盖范围 | **方案 A：`0D-5b2` 覆盖 4 组 BLOB 同步** | 编号确认为 **Phase 0D-5b2**，覆盖 **`Me`（10/100 槽）、`Spm`（10 槽）、`Campaign`（上限 100 关）、`Rlw`（上限 100 关）** 全部 4 组 BLOB 批量同步与限流解锁；不动 `MmGetReviewingMaps` 与单槽 `RlwGetUserSaveFullData`。 |
| 2 | Proto / MySQL / IDB 版本边界 | **方案 A：零 Proto / MySQL / IDB `v9` 改动** | **零 `CommonProto.proto` 改动、零 `TinyWarsExternals` 改动、零 MySQL 表结构迁移、IndexedDB 严格维持版本 `9`**（零空升版、不新增 Store、不改任何旧 UI 面板 / `.exml`）；纯做 4 组 BLOB 分片同步、限流解锁与 `Store2.setDataBatch` 单事务落盘。 |
| 3 | 服务端单批上限、限流桶与校验语义 | **方案 A：分级分片 + 全服清零 `1/100s` + 统一容错** | `NmhBatchHelper.cs` 新增 `MaxBatchSizeBlobMap = 10`（`Me`/`Campaign`/`Rlw`）与 `MaxBatchSizeBlobSave = 4`（`Spm`，10 槽最多 `4+4+2 = 3` 批）；`NetRequestLimiter.cs` 解锁 6 条限流器：`Me`/`Spm` `AllTimestamps` `(1/100, 1/200) → (5, 2)`，4 组 `*Array` 统一 **`(10, 5)`**；4 个批量 Handler 统一复用 `validateAndDeduplicateIds` + `Common_BatchRequestInvalid_0000`（空数组或超上限报错，重复 ID 静默去重保序，越界/缺失 ID 静默过滤，零新增错误码）。 |
| 4 | 客户端 4 组同步管线、按需合批与孤儿自清 | **方案 A：4 组全套对齐 + 复合键 `fetchBatch` + 孤儿自清** | ① 4 个 `*Array` Proxy/Gateway 全部去副作用化（接受 `readonly number[]`，**严格保留 `timeoutMs : 60_000`**）；② 4 组全量同步改串行小批（`Me: 10`、`Spm: 4`、`Campaign: 10`、`Rlw: 10`）+ 每批先同步水合内存再 `Store2.setDataBatch` 单事务落盘 + `0001` 指数退避（`1000ms → 8000ms`，最多 5 次）+ 代际/跨账号护栏；③ 同步比对时自动清理云端已不存在的本地孤儿缓存（`Store2.setDataBatch([[scopeKey, itemKey, null]])` 单事务删除并清内存，`Spm` 同步调 `clearSpwBoardViewTransformId`）；④ 4 个 `ReadResource` 全接 `CachedDataAccessor.fetchBatch`（`batchWindowMs: 12`）+ `onDataFetched` 持久化（`Campaign`/`Rlw` 在 `fetchBatch` 内按 `campaignId`/`rlwCampaignId` 分组串行请求）。 |
| 5 | 共享分片内核与进度 Store 形态 | **方案 B：新建 `AuxiliaryTypes_ChunkSync` 并统一接入全部 6 组** | 新建纯 Core 模块 `src/auxiliaryTypes/ChunkSync.ts`（登记于 [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L82) 之后，零 TDZ），导出 `createChunkSyncRunner`（单作用域，供 `Me`/`Spm`/`NormalMap`/`Rw` 复用）与 `createKeyedChunkSyncRunner`（按 `campaignId`/`rlwCampaignId` 隔离，供 `Campaign`/`Rlw` 复用）；**同时重构 `0D-5a` 的 `NormalMapModel.ts` 与 `RwModel.ts` 接入该共享内核**（对外 `CATALOG_SYNC_*`、`CatalogSyncProgressStore` 签名与语义 100% 兼容）；全部 6 组进度 Store 不注册进 `DomainReadModelRegistry`（保持 **`84` 项**硬断言）。 |
| 6 | 测试注入、静态守卫与验收边界 | **方案 A：双仓单测 + 零 `1/100s` 静态守卫 + 真机四场景 E2E** | 服务端为 `StoreForMapEditorData` / `StoreForSpmWarSaveSlot` 仿照 `StoreForReplay` 补齐 `setBatchRepositoryForTest`（并参数化 `StoreForMapEditorData.getAllDataList` 的 `@userId`），新建 `BlobChunkSyncAndLimiterTests.cs` 含全服“零 `1d / 100d` 或 `1d / 200d`”静态守卫；客户端新建 `tests/chunk-sync.test.mjs` 与 `tests/blob-chunk-sync.test.mjs` 并适配 `m4`/`m5`/`catalog-chunk-sync`；完成本地真实 `Twgs.MainServer` + MySQL + Vite + `chrome-devtools-local` 四场景 E2E 验收。 |

### 1.3 显式非目标（Non-Goals）

以下事项均不属于 `0D-5b2`，**施工时严禁顺手改动**：
- 不修改 `CommonProto.proto`、`TinyWarsExternals`、任何生成产物（`src/proto/schema/`、`ServerErrorCode.*`、`ClientErrorCode.*`、`MessageCodes.ts`、`AllSkins.json`、`default.res.json`、`CommonText.json`）。
- 不修改 MySQL 表结构，不做存量 BLOB 回填迁移；不升级 IndexedDB 版本（严格保持 **`9`**，旧库保持 **`5`**）。
- 不治理 `MmGetReviewingMaps` / `StoreForMapEditorData.getReviewingDataList` 与单槽 `RlwGetUserSaveFullData`。
- 不修改任何旧 Legacy UI 面板或 `.exml` 皮肤（含 `CommonChooseSingleMapEditorSlotPanel`、`SpmWarListPanel`、`CommonChooseSingleSpmSaveSlotPanel`）。
- 不新增 `DomainReadModelRegistry` 注册项（严格保持 **`84` 项**）；不增删任何客户端 Push 监听器（严格保持 **`23` 文件 / `97` 唯一 Push**）。
- 不涉及 **0D-5b3**（独立客户端错误上报）、**0D-5c**（错误码瘦身与多语言拆包）；不安装 React / Tailwind / 任何新 npm 依赖；不修改任何仓库根 `README.md`；未经明确指令不执行 `git stage` / `git commit`。

---

## 2. 双仓现状全量审计表、既有守卫预警与目标架构图

### 2.1 双仓受影响文件精确审计表

| 仓库 | 文件路径 | 改动性质 | 现存状况与精确行号 | 0D-5b2 处置方案 |
|------|----------|----------|--------------------|-----------------|
| `TinyWarsGameServerCs` | [NmhBatchHelper.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/NmhBatchHelper.cs#L5-L9) | 修改 | 仅有 `MaxBatchSizeLight = 64`、`MaxBatchSizeHeavy = 16`、`MaxBatchSizeCatalog = 200` | 新增 `MaxBatchSizeBlobMap = 10` 与 `MaxBatchSizeBlobSave = 4` |
| `TinyWarsGameServerCs` | [NetRequestLimiter.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs#L49-L52), [L139-L141](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs#L139-L141), [L293](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs#L293), [L323](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs#L323) | 修改 | 4 条 `1/100s`（60/63/243/245）+ 2 条 `(2, 1)`（524/564） | `60`/`243` → `(5, 2)`；`63`/`245`/`524`/`564` → `(10, 5)`；`522`/`562` 已是 `(5, 2)` 保持不动 |
| `TinyWarsGameServerCs` | [StoreForMapEditorData.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForMapEditorData.cs#L214-L250) | 修改 | `getAllDataList(int userId, HashSet<int> slotIndexes)` 未参数化 `{userId}`、无测试注入 | 新增 `IMapEditorBatchRepository` + `setBatchRepositoryForTest`；签名扩为 `IReadOnlyCollection<int>` 并内部 `.Distinct()` + `@userId` 参数化 |
| `TinyWarsGameServerCs` | [StoreForSpmWarSaveSlot.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForSpmWarSaveSlot.cs#L89-L115) | 修改 | `getFullDataList(int userId, HashSet<int> slotIndexSet)` 无测试注入 | 新增 `ISpmSlotBatchRepository` + `setBatchRepositoryForTest`；签名扩为 `IReadOnlyCollection<int>` 并内部 `.Distinct()` |
| `TinyWarsGameServerCs` | [NmhMeGetMapDataArray.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/mapEditor/NmhMeGetMapDataArray.cs) | 修改 | 拒重、允许 0 或 100 项、返 `ExeMeGetMapDataArray_Execute_0000` | `validateAndDeduplicateIds(..., MaxBatchSizeBlobMap)` + `Common_BatchRequestInvalid_0000` + 过滤 `[0, MaxCountForCommittee)` |
| `TinyWarsGameServerCs` | [NmhSpmGetWarSaveSlotFullDataArray.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/singlePlayerMode/NmhSpmGetWarSaveSlotFullDataArray.cs) | 修改 | 拒重、允许 0 或 10 项、返 `ExeSpmGetWarSaveSlotFullDataArray_Execute_0000` | `validateAndDeduplicateIds(..., MaxBatchSizeBlobSave)` + `Common_BatchRequestInvalid_0000` + 过滤 `[0, MaxSaveSlotCount)` |
| `TinyWarsGameServerCs` | [NmhCampaignGetMapRawDataArray.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/campaign/NmhCampaignGetMapRawDataArray.cs) | 修改 | 拒重、允许 0 或 100 项、返 `ExeCampaignGetMapRawDataArray_Execute_0001` | `validateAndDeduplicateIds(..., MaxBatchSizeBlobMap)` + `Common_BatchRequestInvalid_0000`（错误回包保留 `CampaignId`） |
| `TinyWarsGameServerCs` | [NmhRlwGetMapRawDataArray.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/rogueLike/NmhRlwGetMapRawDataArray.cs) | 修改 | 拒重、允许 0 或 100 项、返 `NmhRlw_0006` | `validateAndDeduplicateIds(..., MaxBatchSizeBlobMap)` + `Common_BatchRequestInvalid_0000`（错误回包保留 `RlwCampaignId`） |
| `TinyWarsGameServerCs` | [GrainCampaign.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Campaigns/GrainCampaign.cs#L146-L154) / [GrainRlwCampaign.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/RogueLike/GrainRlwCampaign.cs#L188-L196) | **只读核验（零改动）** | 已使用 `.Intersect(this._campaignInfo.All*IdArray)` 容错过滤缺失 ID | 保持不变 |
| `TinyWarsGameServerCs` | `Twgs.MainServer.Tests/BlobChunkSyncAndLimiterTests.cs` | 新建 | 不存在 | 4 组 Handler 单测 + 全服“零 `1/100s`”与 6 条限流桶静态守卫 |
| `TinyWarsClientInVite` | `src/auxiliaryTypes/ChunkSync.ts` | 新建 | 不存在 | 纯 Core 共享分片内核（`createChunkSyncRunner` + `createKeyedChunkSyncRunner`） |
| `TinyWarsClientInVite` | [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L82) | 修改 | L81 `CachedDataAccessor`、L82 `ReadResource` | 在 L82 之后（L83）插入 `export * as AuxiliaryTypes_ChunkSync from "./auxiliaryTypes/ChunkSync.ts";` |
| `TinyWarsClientInVite` | [MeProxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/models/MeProxy.ts#L29-L40) | 修改 | `reqMeGetMapDataArray` 带副作用调 `updateOnMsgMeGetMapDataArray` 与 `dispatch` | 去副作用化，入参改 `readonly number[]`，**保留 `timeoutMs : 60_000`** |
| `TinyWarsClientInVite` | [SpmProxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerMode/model/SpmProxy.ts#L32-L43) | 修改 | `reqSpmGetWarSaveSlotFullDataArray` 带副作用 | 去副作用化，入参改 `readonly number[]`，**保留 `timeoutMs : 60_000`** |
| `TinyWarsClientInVite` | [Campaigns/Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/campaigns/mains/Gateway.ts#L125-L137) | 修改 | `reqCampaignGetMapRawDataArray` 带副作用 | 去副作用化，入参改 `readonly number[]`，**保留 `timeoutMs : 60_000`** |
| `TinyWarsClientInVite` | [RogueLike/Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/rogueLike/mains/Gateway.ts#L62-L74) | 修改 | `reqRlwGetMapRawDataArray` 带副作用 | 去副作用化，入参改 `readonly number[]`，**保留 `timeoutMs : 60_000`** |
| `TinyWarsClientInVite` | [MeModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/models/MeModel.ts) | 修改 | 单包拉取、200/批级独立写事务、无孤儿自清、单条 `fetchData` | 接入 `createChunkSyncRunner`（batch=10）、`Store2.setDataBatch`、孤儿自清、`fetchBatch` + `onDataFetched`、公开 `SlotSyncProgressStore` |
| `TinyWarsClientInVite` | [SpmModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerMode/model/SpmModel.ts) | 修改 | 同上（单条 `fetchData`、`clearSpwBoardViewTransformId` 未接孤儿自清） | 接入 `createChunkSyncRunner`（batch=4）、`Store2.setDataBatch`、孤儿自清 + 视角缓存清理、`fetchBatch` + `onDataFetched`、公开 `SlotSyncProgressStore` |
| `TinyWarsClientInVite` | [Campaigns/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/campaigns/mains/Provider.ts) | 修改 | 同上（复合键 `campaignId:campaignMapId`） | 接入 `createKeyedChunkSyncRunner`（batch=10）、`Store2.setDataBatch`、孤儿自清、复合键分组 `fetchBatch` + `onDataFetched`、公开 `MapSyncProgressStore` |
| `TinyWarsClientInVite` | [RogueLike/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/rogueLike/mains/Provider.ts) | 修改 | 同上（复合键 `rlwCampaignId:levelId`） | 接入 `createKeyedChunkSyncRunner`（batch=10）、`Store2.setDataBatch`、孤儿自清、复合键分组 `fetchBatch` + `onDataFetched`、公开 `MapSyncProgressStore` |
| `TinyWarsClientInVite` | [NormalMapModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/normalMap/model/NormalMapModel.ts#L38-L134), [L322-L468](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/normalMap/model/NormalMapModel.ts#L322-L468) | 重构 | 原地实现 ~110 行串行分片/退避/进度 Store | 复调 `createChunkSyncRunner`（batch=200），100% 保留对外 `CATALOG_SYNC_*`、`CatalogSyncProgressStore` 与 `CatalogSyncProgressSnapshot` |
| `TinyWarsClientInVite` | [RwModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwModel.ts#L31-L127), [L293-L439](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwModel.ts#L293-L439) | 重构 | 原地实现 ~110 行串行分片/退避/进度 Store | 同上，复调 `createChunkSyncRunner`（batch=200） |
| `TinyWarsClientInVite` | `tests/chunk-sync.test.mjs`、`tests/blob-chunk-sync.test.mjs` | 新建 | 不存在 | 覆盖共享内核全分支与 4 组 BLOB 分片/孤儿自清/复合键合批/跨账号隔离 |
| `TinyWarsClientInVite` | `tests/domain-read-models-m4.test.mjs`、`tests/domain-read-models-m5.test.mjs`、`tests/catalog-chunk-sync.test.mjs` | 修改 | mock 旧有副作用式 `req*Array` 与无 `setDataBatch` 的 `Store2` | 适配去副作用 `req*Array`、`setDataBatch` mock 与 `fetchBatch` 断言 |

### 2.2 既有守卫预警（7 条红线）

1. **[tests/ws-rpc-manager.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ws-rpc-manager.test.mjs#L555-L558)**：硬断言以下 4 个函数体必须含 `timeoutMs : 60_000`：`reqSpmGetWarSaveSlotFullDataArray`、`reqCampaignGetMapRawDataArray`、`reqRlwGetMapRawDataArray`、`reqMeGetMapDataArray`（外加 `0D-5a` 的 4 个目录函数）。**去副作用化时严禁移除 `timeoutMs : 60_000`**。
2. **[tests/ws-rpc-manager.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ws-rpc-manager.test.mjs#L569-L592)**：硬断言客户端 Push 监听器严格为 **`23` 文件 / `97` 唯一 Push 消息**。本单不增删任何 Push。
3. **[tests/domain-read-models-lifecycle.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-lifecycle.test.mjs#L466-L475)** 与 **[L928](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-lifecycle.test.mjs#L928)**（及 `catalog-chunk-sync.test.mjs:844`）：硬断言 `DomainReadModelRegistry` 精确为 **`84` 项**。6 组进度 Store 严禁调用 `register()` 新增条目。
4. **[tests/roguelike-m4-sync.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/roguelike-m4-sync.test.mjs#L215)**：硬断言 `LocalData_Utils.getNewDatabaseVersion() === 9`。本单严格保持版本 `9`。
5. **[tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs#L64)**：`BOUNDARY_PREFIXES` 包含 `'src/auxiliaryTypes/'`，新建 `src/auxiliaryTypes/ChunkSync.ts` 自动受守卫，严禁引用任何 `Egret_*`、`Stages_*`、`Ui_*`、`GamePanels_*`。
6. **[tests/net-pre-rpc-fixes.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/net-pre-rpc-fixes.test.mjs#L387-L515)**：硬断言 `SpmProxy.reqSpmGetAllWarSaveSlotTimestamps` 等待 `updateOnMsgSpmGetAllWarSaveSlotTimestamps` 完成后再 `dispatch` 且透传同步失败。**仅对 4 个 `*Array` 去副作用，严禁对 4 个 `AllTimestamps` 去副作用**。
7. **[tests/catalog-chunk-sync.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/catalog-chunk-sync.test.mjs#L283-L890)**：精确断言 `NormalMapModel` / `RwModel` 的 `CatalogSyncProgressStore` 只读外观（无 `setState`/`reset`）、快照字段（`status`/`totalCount`/`completedCount`/`currentBatch`/`totalBatches`/`retryCount`/`lastErrorCode`/`generation`）、`retryCount` 从 `1` 到 `5` 的退避序列与 `reset`/`abort` 行为。重构接入 `AuxiliaryTypes_ChunkSync` 时必须 100% 保持字节级语义兼容。

### 2.3 目标架构图与同步时序图

```mermaid
flowchart TD
    subgraph ClientCore["TinyWarsClientInVite (Core)"]
        CS["AuxiliaryTypes_ChunkSync\n(createChunkSyncRunner / createKeyedChunkSyncRunner)"]
        ME["MeModel (batch=10, user scope)"]
        SPM["SpmModel (batch=4, user scope)"]
        CMP["Campaigns_Mains_Provider (batch=10, keyed by campaignId)"]
        RLW["RogueLike_Mains_Provider (batch=10, keyed by rlwCampaignId)"]
        NM["NormalMapModel (batch=200, public scope)"]
        RW["RwModel (batch=200, public scope)"]
        ACC["CachedDataAccessor.fetchBatch\n(window=12ms + onDataFetched)"]
        PROX["4 个 *Array Proxy/Gateway\n(去副作用, 保留 timeoutMs: 60_000)"]
        IDB["IndexedDB v9 (0D-5b1 加固内核)\nStore2.setDataBatch / Store1.setDataBatch"]
    end

    subgraph Server["TinyWarsGameServerCs"]
        LIM["NetRequestLimiter\n(零 1/100s: AllTimestamps 5/2 · 4 *Array 10/5)"]
        HLP["NmhBatchHelper\n(BlobMap=10 · BlobSave=4)"]
        HME["NmhMeGetMapDataArray\n(过滤 [0,100), @userId)"]
        HSPM["NmhSpmGetWarSaveSlotFullDataArray\n(过滤 [0,10))"]
        HCMP["NmhCampaignGetMapRawDataArray\n(GrainCampaign.Intersect)"]
        HRLW["NmhRlwGetMapRawDataArray\n(GrainRlwCampaign.Intersect)"]
    end

    ME --> CS
    SPM --> CS
    CMP --> CS
    RLW --> CS
    NM --> CS
    RW --> CS
    ME --> ACC
    SPM --> ACC
    CMP --> ACC
    RLW --> ACC
    CS --> PROX
    ACC --> PROX
    CS --> IDB
    ACC --> IDB
    PROX --> LIM
    LIM --> HME
    LIM --> HSPM
    LIM --> HCMP
    LIM --> HRLW
    HLP --> HME
    HLP --> HSPM
    HLP --> HCMP
    HLP --> HRLW
```

```mermaid
sequenceDiagram
    autonumber
    participant Caller as "AllTimestamps 回调"
    participant Model as "MeModel / SpmModel / Campaign / Rlw"
    participant IDB as "Store2 (IndexedDB v9)"
    participant Runner as "AuxiliaryTypes_ChunkSync"
    participant Proxy as "*Array Proxy/Gateway (无副作用)"
    participant Srv as "Nmh*Array (10 或 4/批)"

    Caller->>Model: updateOnMsg*All*Timestamps(infoArray)
    Model->>IDB: getAllDataDictForKey1(scopeKey)
    Note over Model,IDB: 1) 比对时间戳收集 neededIds\n2) 新鲜命中直接水合内存 (0 写事务)\n3) 收集 existingDataDict 中已不在云端的孤儿 orphanIds
    opt 存在 orphanIds
        Model->>Model: 同步清理内存 ReadResource (+ Spm 视角变换)
        Model->>IDB: setDataBatch(orphanIds -> null) (单事务删除)
    end
    opt 存在 neededIds
        Model->>Runner: run({ scopeKey, ids: neededIds, isCurrent, fetchChunk, applyChunk })
        loop 按 batchSize (10 或 4) 串行分片
            Runner->>Proxy: fetchChunk(chunk)
            Proxy->>Srv: RPC Request (timeoutMs: 60_000)
            alt 命中 Common_RequestTooFrequent_0001 且已连接且 retry < 5
                Srv-->>Proxy: errorCode = 0001
                Runner->>Runner: 进度 Store 记 retryCount++, 指数退避 1s->2s->4s->8s
            else 返回成功
                Srv-->>Proxy: 本批 BLOB 列表 (已去重/容错过滤)
                Runner->>Model: applyChunk(res.data, isCurrent)
                Model->>Model: 解码 -> 复核 isCurrent -> 同步水合内存
                Model->>IDB: setDataBatch(entries) (单事务, try/catch warn)
                Runner->>Runner: 推进 completedCount / currentBatch
            end
        end
    end
    Model->>Model: 复核 isCurrent -> 更新 AllTimestamps 内存快照
```

---

## 3. 服务端改造详设（`TinyWarsGameServerCs`）

### 3.1 [NmhBatchHelper.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/NmhBatchHelper.cs#L5-L9)

在 `NmhBatchHelper` 内新增 2 个 BLOB 分级常量（保留既有 `MaxBatchSizeLight = 64`、`MaxBatchSizeHeavy = 16`、`MaxBatchSizeCatalog = 200`、`GrainConcurrency = 16` 不变）：

```csharp
internal static class NmhBatchHelper {
    public const int MaxBatchSizeLight    = 64;
    public const int MaxBatchSizeHeavy    = 16;
    public const int MaxBatchSizeCatalog  = 200;
    public const int MaxBatchSizeBlobMap  = 10; // Me / Campaign / Rlw: 10 张重事件图约 <= 2.5 MB，留足 4 MB 余量
    public const int MaxBatchSizeBlobSave = 4;  // Spm: 10 槽拆 4+4+2 共 3 批，4 份重存档约 <= 2.4 MB
    public const int GrainConcurrency     = 16;
    // validateAndDeduplicateIds / fetchInChunksAsync 保持不变
}
```

### 3.2 [NetRequestLimiter.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs) 6 条精确变更表

| 常量名 | 消息号 | 行号 | 原配置 | 新配置 | 说明 |
|--------|--------|------|--------|--------|------|
| `NrlMeGetAllMapDataTimestamps` | `60` | L49 | `(1d / 100d, 1d / 200d)` | **`(5, 2)`** | 解锁最后一批 `1/100s`，对齐 `Campaign`/`Rlw` |
| `NrlMeGetMapDataArray` | `63` | L52 | `(1d / 100d, 1d / 200d)` | **`(10, 5)`** | 解锁 `1/100s`，对齐 `0D-5a` 目录批量桶 |
| `NrlSpmGetAllWarSaveSlotTimestamps` | `243` | L139 | `(1d / 100d, 1d / 200d)` | **`(5, 2)`** | 解锁 `1/100s`，对齐 `Campaign`/`Rlw` |
| `NrlSpmGetWarSaveSlotFullDataArray` | `245` | L141 | `(1d / 100d, 1d / 200d)` | **`(10, 5)`** | 解锁 `1/100s`，对齐 `0D-5a` 目录批量桶 |
| `NrlCampaignGetMapRawDataArray` | `524` | L293 | `(2, 1)` | **`(10, 5)`** | 支持 100 关满量冷同步（10 批）平滑突发 |
| `NrlRlwGetMapRawDataArray` | `564` | L323 | `(2, 1)` | **`(10, 5)`** | 支持 100 关满量冷同步（10 批）平滑突发 |

> **核验**：改造后全仓 `NetRequestLimiter.cs` 中 `1d / 100d` 与 `1d / 200d` 出现次数归 **`0`**；`NrlCampaignGetAllMapTimestampArray` (522, L291) 与 `NrlRlwGetAllMapTimestampArray` (562, L321) 已为 `(5, 2)` 保持不动。

### 3.3 `StoreForMapEditorData.cs` 与 `StoreForSpmWarSaveSlot.cs` 测试注入缝与参数化

仿照 [StoreForReplay.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForReplay.cs#L9-L25) 模式：

1. **[StoreForMapEditorData.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForMapEditorData.cs#L214-L250)**：
   - 定义 `public interface IMapEditorBatchRepository { Task<List<MapEditorData>> getAllDataList(int userId, int[] slotIndexes); }`；
   - 新增 `private static IMapEditorBatchRepository? _testBatchRepository;` 与 `internal static void setBatchRepositoryForTest(IMapEditorBatchRepository? repository)`；
   - 将 `getAllDataList(int userId, HashSet<int> slotIndexes)` 签名放宽为 `IReadOnlyCollection<int> slotIndexes`（兼容所有现有 `HashSet<int>` 调用方），内部执行 `var distinctSlots = slotIndexes.Distinct().ToArray();`，若为空直接返回 `[]`，若 `_testBatchRepository` 非空直接委托；真实 SQL 将 `WHERE {K.UserId} = {userId}` 改为参数化 `WHERE {K.UserId} = @userId`（配 `new MySqlParameter("userId", userId)`）。
2. **[StoreForSpmWarSaveSlot.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForSpmWarSaveSlot.cs#L89-L115)**：
   - 定义 `public interface ISpmSlotBatchRepository { Task<List<SinglePlayerMode.Types.SpmWarSaveSlotFullData>> getFullDataList(int userId, int[] slotIndexes); }`；
   - 新增 `private static ISpmSlotBatchRepository? _testBatchRepository;` 与 `internal static void setBatchRepositoryForTest(ISpmSlotBatchRepository? repository)`；
   - 将 `getFullDataList(int userId, HashSet<int> slotIndexSet)` 放宽为 `IReadOnlyCollection<int> slotIndexSet`，内部 `.Distinct().ToArray()`，空集短路，优先走 `_testBatchRepository`。

### 3.4 4 个 `Nmh*Array` Handler 改造骨架

1. **[NmhMeGetMapDataArray.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/mapEditor/NmhMeGetMapDataArray.cs#L34-L45)**：
   ```csharp
   var slotIndexArray = NmhBatchHelper.validateAndDeduplicateIds(action.SlotIndexArray, NmhBatchHelper.MaxBatchSizeBlobMap);
   if (slotIndexArray is null) {
       NmhMeGetMapDataArray.sendResponseForError(netService, connectionId, requestId, ServerErrorCode.Common_BatchRequestInvalid_0000);
       return;
   }

   var validSlotIndexes = slotIndexArray
       .Where(slotIndex => (slotIndex >= 0) && (slotIndex < GcMapEditor.SlotConstants.MaxCountForCommittee))
       .ToArray();

   var response     = new MessageContainer();
   var responseData = (response.MsgMeGetMapDataArray ??= new()).S ??= new();
   if (validSlotIndexes.Length > 0) {
       responseData.DataArray.AddRange(await StoreForMapEditorData.getAllDataList(requesterUserId, validSlotIndexes));
   }
   netService.reply(connectionId, requestId, response.createNetPacket());
   ```
2. **[NmhSpmGetWarSaveSlotFullDataArray.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/singlePlayerMode/NmhSpmGetWarSaveSlotFullDataArray.cs#L34-L47)**：
   ```csharp
   var slotIndexArray = NmhBatchHelper.validateAndDeduplicateIds(action.SlotIndexArray, NmhBatchHelper.MaxBatchSizeBlobSave);
   if (slotIndexArray is null) {
       NmhSpmGetWarSaveSlotFullDataArray.sendResponseForError(netService, connectionId, requestId, ServerErrorCode.Common_BatchRequestInvalid_0000);
       return;
   }

   var validSlotIndexes = slotIndexArray
       .Where(slotIndex => (slotIndex >= 0) && (slotIndex < GcWar.SinglePlayerWar.MaxSaveSlotCount))
       .ToArray();

   var response     = new MessageContainer();
   var responseData = (response.MsgSpmGetWarSaveSlotFullDataArray ??= new()).S ??= new();
   if (validSlotIndexes.Length > 0) {
       responseData.SlotDataArray.AddRange(await StoreForSpmWarSaveSlot.getFullDataList(requesterUserId, validSlotIndexes));
   }
   netService.reply(connectionId, requestId, response.createNetPacket());
   ```
3. **[NmhCampaignGetMapRawDataArray.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/campaign/NmhCampaignGetMapRawDataArray.cs#L41-L47)**：
   ```csharp
   var campaignMapIdArray = NmhBatchHelper.validateAndDeduplicateIds(action.CampaignMapIdArray, NmhBatchHelper.MaxBatchSizeBlobMap);
   if (campaignMapIdArray is null) {
       NmhCampaignGetMapRawDataArray.sendResponseForError(netService, connectionId, requestId, ServerErrorCode.Common_BatchRequestInvalid_0000, campaignId);
       return;
   }
   ```
   *(保留 `hasCampaignId` 与 `checkHasCampaign` 错误码不变，错误回包仍附带 `CampaignId`；`GrainCampaign.exeCampaignGetMapRawDataArray` 已有 `.Intersect` 容错，零改动。)*
4. **[NmhRlwGetMapRawDataArray.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/rogueLike/NmhRlwGetMapRawDataArray.cs#L40-L46)**：
   ```csharp
   var levelIdArray = NmhBatchHelper.validateAndDeduplicateIds(action.LevelIdArray, NmhBatchHelper.MaxBatchSizeBlobMap);
   if (levelIdArray is null) {
       NmhRlwGetMapRawDataArray.sendResponseForError(netService, connectionId, requestId, ServerErrorCode.Common_BatchRequestInvalid_0000, rlwCampaignId);
       return;
   }
   ```
   *(保留 `NmhRlw_0005` / `NmhRlw_0007` 不变，错误回包仍附带 `RlwCampaignId`；`GrainRlwCampaign.exeRlwGetMapRawDataArray` 已有 `.Intersect` 容错，零改动。)*

---

## 4. 客户端共享分片同步内核详设（`AuxiliaryTypes_ChunkSync`）

### 4.1 文件位置与 Barrel 注册

- 新建文件：`src/auxiliaryTypes/ChunkSync.ts`（位于 `BOUNDARY_PREFIXES` 的 `'src/auxiliaryTypes/'` 下，自动受 Egret/UI 边界 AST 守卫）。
- 注册位置：[src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L82) 紧随 `AuxiliaryTypes_ReadResource` 之后（L83）：
  ```ts
  export * as AuxiliaryTypes_ChunkSync from "./auxiliaryTypes/ChunkSync.ts";
  ```
  *(该模块仅依赖已在 L15 导出的 `AuxiliaryTypes_ExternalStore` 与靠后的 `Networks_Manager` / `Utils_ServerErrorCode`；后者仅在函数调用期访问，零 TDZ。)*

### 4.2 精确接口与语义设计

```ts
export type ChunkSyncStatus = "idle" | "syncing" | "ready" | "error";

export interface ChunkSyncProgressSnapshot {
    readonly status         : ChunkSyncStatus;
    readonly totalCount     : number;
    readonly completedCount : number;
    readonly currentBatch   : number;
    readonly totalBatches   : number;
    readonly retryCount     : number;
    readonly lastErrorCode  : number | null;
    readonly generation     : number;
}

export interface ReadOnlyChunkSyncProgressStore {
    readonly getSnapshot : () => ChunkSyncProgressSnapshot;
    readonly subscribe   : (listener: AuxiliaryTypes_ExternalStore.StoreListener<ChunkSyncProgressSnapshot>) => () => void;
}

export interface ReadOnlyKeyedChunkSyncProgressStore<ScopeKey extends string | number> {
    readonly getSnapshot : (scopeKey: ScopeKey) => ChunkSyncProgressSnapshot;
    readonly subscribe   : (
        scopeKey : ScopeKey,
        listener : AuxiliaryTypes_ExternalStore.StoreListener<ChunkSyncProgressSnapshot>,
    ) => () => void;
}

export interface ChunkSyncRunnerOptions {
    readonly batchSize        : number;
    readonly maxRetryCount?   : number; // 默认 5
    readonly retryBaseDelayMs?: number; // 默认 1000
    readonly retryMaxDelayMs? : number; // 默认 8000
    readonly isConnected?     : () => boolean; // 默认 () => Networks_Manager.isConnected()
}

export interface ChunkSyncRunParams<ItemId, ResponseData> {
    readonly ids           : readonly ItemId[];
    readonly isOuterValid? : () => boolean; // 例如检查 selfUserId 未切换
    readonly fetchChunk    : (chunk: readonly ItemId[]) => Promise<Networks_Manager.RpcResult<ResponseData>>;
    readonly applyChunk    : (
        data      : ResponseData,
        isCurrent : () => boolean,
        chunk     : readonly ItemId[],
    ) => Promise<void> | void;
}

export type ChunkSyncRunResult =
    | { readonly ok : true }
    | { readonly ok : false; readonly reason : Networks_Manager.RpcFailureReason; readonly errorCode? : number; readonly aborted? : boolean };

export interface ChunkSyncRunner {
    readonly progressStore   : ReadOnlyChunkSyncProgressStore;
    /** 抢占新代际（使旧在途批次与重试定时器立即失效），用于 AllTimestamps 刚进入时（含 IDB 读取 await 前）。 */
    readonly beginGeneration : () => { readonly generation : number; readonly isCurrent : () => boolean };
    /** 在既有代际上运行串行分片；若不传 generation 则内部自动 beginGeneration。 */
    readonly run             : <ItemId, ResponseData>(
        params     : ChunkSyncRunParams<ItemId, ResponseData>,
        token?     : { readonly generation : number; readonly isCurrent : () => boolean },
    ) => Promise<ChunkSyncRunResult>;
    /** 中止在途代际与定时器；若当前为 syncing 则回退 idle 且 retryCount=0。 */
    readonly abort           : () => void;
    /** 中止并重置快照为初始 idle（保留既有订阅者，对齐 ExternalStore.reset(true)）。 */
    readonly reset           : () => void;
}

export interface KeyedChunkSyncRunner<ScopeKey extends string | number> {
    readonly progressStore   : ReadOnlyKeyedChunkSyncProgressStore<ScopeKey>;
    readonly beginGeneration : (scopeKey: ScopeKey) => { readonly generation : number; readonly isCurrent : () => boolean };
    readonly run             : <ItemId, ResponseData>(
        scopeKey : ScopeKey,
        params   : ChunkSyncRunParams<ItemId, ResponseData>,
        token?   : { readonly generation : number; readonly isCurrent : () => boolean },
    ) => Promise<ChunkSyncRunResult>;
    readonly abort           : (scopeKey?: ScopeKey) => void;
    readonly reset           : (scopeKey?: ScopeKey) => void;
}
```

### 4.3 关键状态机语义（100% 对齐 `0D-5a` 验收语义）

1. **`beginGeneration()` 先占位**：调用方在 `await LocalData_Storage.*.getAllDataDict*()` **之前**先调 `beginGeneration()`，确保 IDB 读取期间发生的 `abort()` / `reset()` / 新一次同步调用能立即让旧请求失活（返回 `{ ok: false, reason: "disconnected", aborted: true }`）。
2. **`ids.length === 0` 快速就绪**：跳过 `fetchChunk`、`totalBatches = 0`，直接发布 `{ status: "ready", totalCount: 0, completedCount: 0, currentBatch: 0, totalBatches: 0, retryCount: 0, lastErrorCode: null, generation }`。
3. **串行分片与即时落盘**：按 `batchSize` 切分，每批 `fetchChunk` 成功后立刻 `await applyChunk(res.data, isCurrent, chunk)`，完成后递增 `completedCount += chunk.length`；非最后一批推进 `status: "syncing", currentBatch: batchIndex + 1, retryCount: 0, lastErrorCode: null`。
4. **`0001` 指数退避重试**：仅当 `reason === "serverError" && errorCode === Common_RequestTooFrequent_0001 && isConnected() && retryCount < maxRetryCount` 时重试；`delayMs = Math.min(retryMaxDelayMs, retryBaseDelayMs * (2 ** (retryCount - 1)))`（`1000 → 2000 → 4000 → 8000 → 8000`）；等待可被 `abort()` / `reset()` / `beginGeneration()` 立刻唤醒并短路（绝不泄漏挂起定时器或 Promise）；若唤醒后发现 `!isConnected()`，置 `status: "error", lastErrorCode: null` 并返 `disconnected`。
5. **不可重试错误**：置 `status: "error", lastErrorCode: reason === "serverError" ? errorCode : null` 并立即返回失败结果（不修改已完成批）。
6. **`KeyedChunkSyncRunner` 预订阅与零内存泄漏**：`subscribe(scopeKey, listener)` 若尚无该 `scopeKey` 的内部 slot，按需创建共享 `INITIAL_SNAPSHOT` 的轻量 `ExternalStore`；当 `abort()` / `reset()` 清理所有 scope 时，**有活跃订阅者的 scope 仅 reset 快照保留监听器**，无订阅者的 scope 可从内部 `Map` 清理，避免长期运行积累废弃 `campaignId` slot。
7. **`abort()` vs `reset()`**：对齐 `tests/catalog-chunk-sync.test.mjs` 既有断言——`abort()` 若 `status === "syncing"` 则置 `{ ...prev, status: "idle", retryCount: 0 }`（若已是 `ready`/`error`/`idle` 则保留）；`reset()` 始终重置回 `_INITIAL_SNAPSHOT` 并保留订阅者。
8. **只读封装**：公开的 `progressStore` 用 `Object.freeze({ getSnapshot, subscribe })` 导出，绝不暴露 `setState` / `reset` / `abort`。

---

## 5. 客户端 4 组 BLOB 同步 + 2 组目录同步重构详设

### 5.1 4 个 `*Array` Proxy / Gateway 去副作用化

| 文件 | 函数 | 变更 | 必保项 |
|------|------|------|--------|
| [MeProxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/models/MeProxy.ts#L29-L40) | `reqMeGetMapDataArray(slotIndexArray: readonly number[])` | 移除 `updateOnMsgMeGetMapDataArray` 与 `Notifications_Dispatcher.dispatch` | **`timeoutMs : 60_000`** |
| [SpmProxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerMode/model/SpmProxy.ts#L32-L43) | `reqSpmGetWarSaveSlotFullDataArray(slotIndexArray: readonly number[])` | 移除 `updateOnMsgSpmGetWarSaveSlotFullDataArray` 与 `dispatch` | **`timeoutMs : 60_000`** |
| [Campaigns/Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/campaigns/mains/Gateway.ts#L125-L137) | `reqCampaignGetMapRawDataArray(campaignId: number, campaignMapIdArray: readonly number[])` | 移除 `updateOnMsgCampaignGetMapRawDataArray` 与 `dispatch` | **`timeoutMs : 60_000`** |
| [RogueLike/Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/rogueLike/mains/Gateway.ts#L62-L74) | `reqRlwGetMapRawDataArray(rlwCampaignId: number, levelIdArray: readonly number[])` | 移除 `updateOnMsgRlwGetMapRawDataArray` 与 `dispatch` | **`timeoutMs : 60_000`** |

*(4 个 `AllTimestamps` Proxy/Gateway 保持原样：仍 await model update 后再 dispatch 并透传同步失败。)*

### 5.2 [MeModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/models/MeModel.ts)

- **常量与 Store**：
  - `export const SLOT_SYNC_BATCH_SIZE = 10;`
  - `const _slotSyncRunner = AuxiliaryTypes_ChunkSync.createChunkSyncRunner({ batchSize : SLOT_SYNC_BATCH_SIZE });`
  - `export const SlotSyncProgressStore = _slotSyncRunner.progressStore;`
- **Registry 生命周期（`user` 作用域，不新增注册项）**：将 `AllDataTimestampsResource` 包装为：
  - `abortPending`：先 `_slotSyncRunner.abort()` 再 `_allDataTimestampsController.abortPending()`；
  - `clearMemory`：先 `_slotSyncRunner.reset()` 再 `_allDataTimestampsController.clearMemory()`。
- **`_mapEditorDataController` 接入 `fetchBatch` + `onDataFetched`**：
  ```ts
  accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, AuxiliaryTypes_AuxiliaryTypes.DecodedMapEditorData | null>({
      maxBatchSize  : SLOT_SYNC_BATCH_SIZE,
      batchWindowMs : 12,
      fetchBatch    : async (slotIndexArray: readonly number[]) => {
          const selfUserId = Users_Model.getSelfUserId();
          if (selfUserId == null) {
              return { ok : false, reason : "disconnected" };
          }
          const res = await MapEditor_Models_MeProxy.reqMeGetMapDataArray(slotIndexArray);
          if (!res.ok) {
              return Networks_Manager.mapRpcResult(res, () => new Map<number, AuxiliaryTypes_AuxiliaryTypes.DecodedMapEditorData | null>());
          }
          if (Users_Model.getSelfUserId() !== selfUserId) {
              return { ok : false, reason : "disconnected" };
          }
          const map = new Map<number, AuxiliaryTypes_AuxiliaryTypes.DecodedMapEditorData | null>();
          for (const d of res.data.getDataArray()) {
              const decoded = await convertMapEditorData(d);
              if (Users_Model.getSelfUserId() !== selfUserId) {
                  return { ok : false, reason : "disconnected" };
              }
              map.set(d.getSlotIndex(), decoded);
          }
          return { ok : true, data : map };
      },
      onDataFetched : (slotIndex, data) => {
          const userId = Users_Model.getSelfUserId();
          if (userId == null) {
              return undefined;
          }
          return LocalData_Storage.StoreMeFullData.setData(userId, slotIndex, data ?? null);
      },
  }),
  ```
- **`updateOnMsgMeGetAllMapDataTimestamps`**：
  1. 校验 `selfUserId`，调用 `const token = _slotSyncRunner.beginGeneration();`；
  2. 读取 `existingDataDict = await LocalData_Storage.StoreMeFullData.getAllDataDictForKey1(selfUserId)`；复核 `token.isCurrent()` 与 `Users_Model.getSelfUserId() === selfUserId`；
  3. 收集 `resultDict`、`neededSlotIndexArray`（缺失或 `dataTimestamp` 不匹配），新鲜命中直接 `_mapEditorDataController.setData(slotIndex, existingData, { persist : false })`；
  4. **孤儿自清**：遍历 `existingDataDict.keys()`，凡不在 `resultDict` 中者记入 `orphanSlotIndexes`：同步执行 `_mapEditorDataController.setData(slotIndex, null, { persist : false })`，并收集 `[selfUserId, slotIndex, null]` 调一次 `StoreMeFullData.setDataBatch(...)`（外包 `try/catch` + `Logger.warn`）；
  5. 若 `token.isCurrent()`，调 `_slotSyncRunner.run({ ids: neededSlotIndexArray, isOuterValid: () => Users_Model.getSelfUserId() === selfUserId, fetchChunk: chunk => MeProxy.reqMeGetMapDataArray(chunk), applyChunk: (resData, isCurrent) => _applyMeMapDataArrayBatch(resData, selfUserId, isCurrent) }, token)`；
  6. 失败则返回对应 `RpcResult`；成功且 `token.isCurrent() && Users_Model.getSelfUserId() === selfUserId` 时 `setAllDataTimestamps(resultDict)`。
- **`updateOnMsgMeGetMapDataArray` 批写改造**：先逐项 `await convertMapEditorData(d)` 收集 `entries`（**每次 `await` 后复核 `selfUserId === expectedUserId && isCurrent()`**），通过后再同步批量 `_mapEditorDataController.setData(slotIndex, decoded, { persist : false })` 并单事务 `await LocalData_Storage.StoreMeFullData.setDataBatch(batchEntries)`（外包 `try/catch` + `Logger.warn`）。

### 5.3 [SpmModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerMode/model/SpmModel.ts)

- **常量与 Store**：
  - `export const SLOT_SYNC_BATCH_SIZE = 4;`
  - `const _slotSyncRunner = AuxiliaryTypes_ChunkSync.createChunkSyncRunner({ batchSize : SLOT_SYNC_BATCH_SIZE });`
  - `export const SlotSyncProgressStore = _slotSyncRunner.progressStore;`
- **Registry 生命周期（`user` 作用域，不新增注册项）**：`AllSlotTimestampsResource` 包装器 `abortPending` / `clearMemory` 联动 `_slotSyncRunner.abort()` / `_slotSyncRunner.reset()`。
- **`_slotFullDataController` 接入 `fetchBatch` + `onDataFetched`**：
  - `maxBatchSize: SLOT_SYNC_BATCH_SIZE`（4）、`batchWindowMs: 12`；
  - `fetchBatch` 校验 `selfUserId`、调 `SpmProxy.reqSpmGetWarSaveSlotFullDataArray`、解码返回 `Map<number, DecodedSpmWarSaveSlotData>`（缺失槽位由 `CachedDataAccessor` 映射为 `null`）；
  - `onDataFetched(slotIndex, data)`：若 `selfUserId == null` 返回；若 `data == null` 同步调 `clearSpwBoardViewTransformId(slotIndex)`；调 `StoreSpmWarSaveSlotFullData.setData(selfUserId, slotIndex, data ?? null)`。
- **`updateOnMsgSpmGetAllWarSaveSlotTimestamps` 与 `updateOnMsgSpmGetWarSaveSlotFullDataArray`**：
  - 结构完全同 `MeModel`：先行 `beginGeneration()` → 读 `StoreSpmWarSaveSlotFullData.getAllDataDictForKey1(selfUserId)` → 新鲜水合 + 孤儿槽位自清（同步清内存、`clearSpwBoardViewTransformId(slotIndex)`、单事务 `setDataBatch` 传 `null`）→ `_slotSyncRunner.run(...)` 每批 4 槽同步解码水合内存 + 单事务 `StoreSpmWarSaveSlotFullData.setDataBatch(...)` → 成功后 `setAllSlotTimestamps(resultDict)`。
  - **注意**：`Spm` 解码为纯同步（无 `await`），若 `d` 解码异常应单条 `try/catch` + `Logger.warn` 跳过，避免单条坏档拖垮同批其余槽位。

### 5.4 [Campaigns/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/campaigns/mains/Provider.ts)

- **常量与 Store**：
  - `export const MAP_SYNC_BATCH_SIZE = 10;`
  - `const _mapSyncRunner = AuxiliaryTypes_ChunkSync.createKeyedChunkSyncRunner<number>({ batchSize : MAP_SYNC_BATCH_SIZE });`
  - `export const MapSyncProgressStore = _mapSyncRunner.progressStore;`
- **Registry 生命周期（`public` 作用域，不新增注册项）**：`CampaignMapTimestampDictResource` 包装器 `abortPending` 调 `_mapSyncRunner.abort()`、`clearMemory` 调 `_mapSyncRunner.reset()`。
- **复合键 `_campaignMapRawDataController` 接入 `fetchBatch` + `onDataFetched`**：
  ```ts
  accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<string, MapRawData>({
      maxBatchSize  : MAP_SYNC_BATCH_SIZE,
      batchWindowMs : 12,
      fetchBatch    : async (cacheKeys: readonly string[]) => {
          const idsByCampaign = new Map<number, number[]>();
          for (const cacheKey of cacheKeys) {
              const { campaignId, campaignMapId } = _parseCampaignMapKey(cacheKey);
              let list = idsByCampaign.get(campaignId);
              if (list == null) {
                  list = [];
                  idsByCampaign.set(campaignId, list);
              }
              list.push(campaignMapId);
          }

          const result = new Map<string, MapRawData>();
          for (const [campaignId, mapIds] of idsByCampaign) {
              const res = await Campaigns_Mains_Gateway.reqCampaignGetMapRawDataArray(campaignId, mapIds);
              if (!res.ok) {
                  return Networks_Manager.mapRpcResult(res, () => new Map<string, MapRawData>());
              }
              for (const rawData of res.data.getMapRawDataArray()) {
                  const mapId = rawData.getCampaignMapData()?.getCampaignMapId();
                  if (mapId != null) {
                      result.set(_normalizeCampaignMapKey({ campaignId : campaignId, campaignMapId : mapId }), rawData);
                  }
              }
          }
          return { ok : true, data : result };
      },
      onDataFetched : (cacheKey, data) => {
          if (data == null) {
              return undefined;
          }
          const { campaignId, campaignMapId } = _parseCampaignMapKey(cacheKey);
          return LocalData_Storage.StoreCampaignMapRawData.setData(campaignId, campaignMapId, data);
      },
  }),
  ```
- **`updateOnMsgCampaignGetAllMapTimestampArray` 与 `updateOnMsgCampaignGetMapRawDataArray`**：
  - `const token = _mapSyncRunner.beginGeneration(campaignId);`
  - 比对 `StoreCampaignMapRawData.getAllDataDictForKey1(campaignId)`，孤儿关卡自清（内存 `_campaignMapRawDataController.setData(key, null, { persist : false })` + 单事务 `setDataBatch([[campaignId, orphanMapId, null]])`）；
  - 通过 `_mapSyncRunner.run(campaignId, { ids: neededMapIds, fetchChunk: chunk => Campaigns_Mains_Gateway.reqCampaignGetMapRawDataArray(campaignId, chunk), applyChunk: ... }, token)` 串行 10 关/批同步水合内存并单事务 `StoreCampaignMapRawData.setDataBatch` 落盘；
  - 成功后且 `token.isCurrent()` 时 `setAllMapTimestampDict(campaignId, resultDict)`。
  - **注**：若 `existingDataDict` 返回空 Map（IDB 正常为空或降级），`neededMapIds` 正常包含全部云端关卡；孤儿清理仅在 `orphanEntries.length > 0` 时执行。

### 5.5 [RogueLike/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/rogueLike/mains/Provider.ts)

- **完全对称于 `Campaigns/Provider.ts`**：
  - `export const MAP_SYNC_BATCH_SIZE = 10;`
  - `const _mapSyncRunner = AuxiliaryTypes_ChunkSync.createKeyedChunkSyncRunner<number>({ batchSize : MAP_SYNC_BATCH_SIZE });`
  - `export const MapSyncProgressStore = _mapSyncRunner.progressStore;`
  - `LevelMapTimestampDictResource` 包装器联动 `_mapSyncRunner.abort()` / `_mapSyncRunner.reset()`；
  - `_levelMapRawDataController` 接入 `fetchBatch`（按 `rlwCampaignId` 分组调用 `RogueLike_Mains_Gateway.reqRlwGetMapRawDataArray`）与 `onDataFetched`（`data != null` 时写入 `StoreRlwMapRawData.setData(rlwCampaignId, levelId, data)`）；
  - `updateOnMsgRlwGetAllMapTimestampArray` 保留既有 `RogueLike_Utils.getNeededLevelIdsForTimestampSync(parsedInfos, existingModifiedMap)` 过滤逻辑，补充 `beginGeneration(rlwCampaignId)`、孤儿关卡自清（内存 + `StoreRlwMapRawData.setDataBatch`）、`_mapSyncRunner.run(rlwCampaignId, ...)` 串行 10 关/批落盘与代际护栏。

### 5.6 [NormalMapModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/normalMap/model/NormalMapModel.ts) 与 [RwModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwModel.ts) 接入共享内核

- 保留既有全部公开常量与类型导出名（零破坏兼容 `tests/catalog-chunk-sync.test.mjs`）：
  - `export const CATALOG_SYNC_BATCH_SIZE = 200;`
  - `export const CATALOG_SYNC_MAX_RETRY_COUNT = 5;`
  - `export const CATALOG_SYNC_RETRY_BASE_DELAY_MS = 1000;`
  - `export const CATALOG_SYNC_RETRY_MAX_DELAY_MS = 8000;`
  - `export type CatalogSyncStatus = AuxiliaryTypes_ChunkSync.ChunkSyncStatus;`
  - `export type CatalogSyncProgressSnapshot = AuxiliaryTypes_ChunkSync.ChunkSyncProgressSnapshot;`
  - `export const CatalogSyncProgressStore = _catalogSyncRunner.progressStore;`
- 删除两文件内各自重复的 `_syncGeneration`、`_syncRetryTimeoutId`、`_syncRetryResolve`、`_clearPendingSyncRetryTimer`、`_waitForSyncRetryDelay`、`_abortCatalogSync` 与内嵌 `while (true)` 重试循环，统一委派给 `_catalogSyncRunner = AuxiliaryTypes_ChunkSync.createChunkSyncRunner({ batchSize: CATALOG_SYNC_BATCH_SIZE, maxRetryCount: CATALOG_SYNC_MAX_RETRY_COUNT, retryBaseDelayMs: CATALOG_SYNC_RETRY_BASE_DELAY_MS, retryMaxDelayMs: CATALOG_SYNC_RETRY_MAX_DELAY_MS })`。
- `EnabledNormalMapIdSetResource` / `ReplayIdSetResource` 包装器的 `abortPending` / `clearMemory` 改为调 `_catalogSyncRunner.abort()` / `_catalogSyncRunner.reset()`。
- **不改** `NormalMapModel` / `RwModel` 的孤儿删除语义（`0D-5a` 未要求且非本单目标，避免扩面）。

---

## 6. 既有测试适配点与新增测试详设

### 6.1 既有测试适配清单

| 测试文件 | 受影响原因 | 适配方案 |
|----------|------------|----------|
| [tests/domain-read-models-m4.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-m4.test.mjs#L682-L1435) | `SpmModel`（L682/725/738/887/918/1157/1213）与 `MeModel`（L979/1023/1034/1300/1388/1418）原先模拟 Proxy 回调 `updateOnMsg*Array` 且 mock `Store2` 无 `setDataBatch` | `createMemoryStore2()` 补齐 `setDataBatch` mock；`reqSpmGetWarSaveSlotFullDataArray` / `reqMeGetMapDataArray` 改为返回 `{ ok: true, data: { getSlotDataArray / getDataArray } }`（去副作用化后由 Runner 调用 `applyChunk`）；若测试验证 `fetchBatch` 合批则断言调用 `*Array` 而非单条 `req*` |
| [tests/domain-read-models-m5.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-m5.test.mjs#L440-L760) | `Campaign`（L441/511/523/539/569）与 `Rlw`（L681/741）原先依赖单条 `fetchData` 与无 `setDataBatch` 的 `Store2` | `Store2` mock 补 `setDataBatch`；`reqCampaignGetMapRawDataArray` / `reqRlwGetMapRawDataArray` 改为返回 `{ ok: true, data: { getCampaignId/getRlwCampaignId, getMapRawDataArray } }`；适配 `fetchBatch` 断言 |
| [tests/catalog-chunk-sync.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/catalog-chunk-sync.test.mjs) | `NormalMapModel` / `RwModel` 内部切到 `AuxiliaryTypes_ChunkSync` | 保持既有全部断言**原样通过**（验证 100% 语义兼容） |
| [tests/ws-rpc-manager.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ws-rpc-manager.test.mjs#L555-L558) | 硬断言 4 个 `*Array` 函数含 `timeoutMs : 60_000` 及 `23/97` Push | **只读回归（零改动）** |
| [tests/net-pre-rpc-fixes.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/net-pre-rpc-fixes.test.mjs#L387-L515) | 硬断言 `SpmProxy.reqSpmGetAllWarSaveSlotTimestamps` await 更新后再 dispatch | **只读回归（零改动）** |
| [tests/domain-read-models-lifecycle.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-lifecycle.test.mjs#L466-L475) | 硬断言 `84` 项 Registry | **只读回归（零改动）** |
| [tests/roguelike-m4-sync.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/roguelike-m4-sync.test.mjs#L215) | 硬断言 IndexedDB 版本 `9` | **只读回归（零改动）** |

### 6.2 新增测试文件设计

1. **服务端 `Twgs.MainServer.Tests/BlobChunkSyncAndLimiterTests.cs`**：
   - 静态守卫：`NetRequestLimiter.cs` **零残留** `1d / 100d` 与 `1d / 200d`；反射/解析断言 6 条限流桶数值：`60`/`243` === `(5, 2)`、`63`/`245`/`524`/`564` === `(10, 5)`、`522`/`562` === `(5, 2)`。
   - `NmhMeGetMapDataArray`：空数组与 `11` 项返 `Common_BatchRequestInvalid_0000`；重复 ID 去重；负数/`>= 100` 越界静默过滤；缺失槽位容错；全越界时零 DB 调用返回空列表。
   - `NmhSpmGetWarSaveSlotFullDataArray`：空数组与 `5` 项返 `Common_BatchRequestInvalid_0000`；`4` 项正常返回；重复去重；负数/`>= 10` 越界过滤；全越界零 DB 调用。
   - `NmhCampaignGetMapRawDataArray` 与 `NmhRlwGetMapRawDataArray`：空数组与 `11` 项返 `Common_BatchRequestInvalid_0000` 且错误回包保留 `CampaignId`/`RlwCampaignId`；重复 ID 去重后传给 Grain；缺失 ID 由 Grain `Intersect` 容错过滤。
   - `StoreForMapEditorData.cs` 参数化源码守卫：确认 `getAllDataList` SQL 使用 `@userId` 而非字符串插值 `{userId}`。
2. **客户端 `tests/chunk-sync.test.mjs`**：
   - `createChunkSyncRunner`：`ids=[]` 直接 ready；按 `batchSize` 串行推进 `currentBatch`/`completedCount`；`0001` 指数退避（1s→2s→4s→8s→8s 最多 5 次）与中途成功归零 `retryCount`；超 5 次置 `error`；断线立刻停重试置 `error`；非 `0001` 错误不重试；`beginGeneration` 抢占使旧批次与等待定时器立即失活；`isOuterValid() === false` 短路；`abort()` 与 `reset()` 区分且保留订阅者；`progressStore` 仅暴露 `getSnapshot`/`subscribe`。
   - `createKeyedChunkSyncRunner`：多 `scopeKey` 并发互不干扰；预订阅先于首次 `run()` 仍能收到后续通知；单键 `abort(k1)`/`reset(k1)` 不影响 `k2`；全量 `reset()` 保留有订阅者 slot 并回收无订阅者 slot。
3. **客户端 `tests/blob-chunk-sync.test.mjs`**：
   - `MeModel`：25 槽冷同步按 `[10, 10, 5]` 串行 3 批 + `StoreMeFullData.setDataBatch` 3 次（非 25 次）；孤儿槽位单事务删除 + 内存置 `null`；`MapEditorDataResource.load()` 并发 12 槽通过 `fetchBatch` 拆 `[10, 2]` 且经 `onDataFetched` 落盘；跨账号切换防污染。
   - `SpmModel`：10 槽冷同步按 `[4, 4, 2]` 串行 3 批 + `setDataBatch` 3 次；孤儿槽位自清并调用 `clearSpwBoardViewTransformId`；单条损坏档跳过不阻断同批其余槽位；`WarSaveSlotFullDataResource` 并发 `load()` 合批落盘并在缺失槽位（`null`）时清视角缓存。
   - `Campaigns_Mains_Provider` & `RogueLike_Mains_Provider`：25 关冷同步按 `[10, 10, 5]` 串行 3 批 + `Store2.setDataBatch` 3 次；双战役并发同步进度与代际互不干扰；孤儿关卡单事务删除；`fetchBatch` 混合两个 `campaignId`（如 `1:1, 1:2, 2:5`）自动按战役分组请求并正确回填 `Map` 且 `onDataFetched` 不写 `null` 假对象；`0001` 退避重试与 Registry 保持 **`84` 项**。

---

## 7. 分阶段实施清单（Phase 1–4）

- **Phase 1（服务端 `TinyWarsGameServerCs`）**
  1. 更新 `NmhBatchHelper.cs`（新增 `MaxBatchSizeBlobMap = 10`、`MaxBatchSizeBlobSave = 4`）。
  2. 更新 `NetRequestLimiter.cs` 6 条限流器（清零全部 `1/100s`）。
  3. 更新 `StoreForMapEditorData.cs`（测试注入 + `@userId` 参数化）与 `StoreForSpmWarSaveSlot.cs`（测试注入）。
  4. 更新 4 个 `Nmh*Array` Handler（统一 `validateAndDeduplicateIds` + `Common_BatchRequestInvalid_0000` + 越界过滤）。
  5. 新建 `Twgs.MainServer.Tests/BlobChunkSyncAndLimiterTests.cs` 并运行 `dotnet build` / `dotnet test`。
- **Phase 2（客户端共享内核与 6 组接入）**
  1. 新建 `src/auxiliaryTypes/ChunkSync.ts` 并登记至 `src/internal.ts` L83。
  2. 重构 `NormalMapModel.ts` 与 `RwModel.ts` 接入 `createChunkSyncRunner`。
  3. 4 个 `*Array` Proxy/Gateway 去副作用化（保留 `timeoutMs : 60_000`）。
  4. 升级 `MeModel.ts`、`SpmModel.ts`、`Campaigns/Provider.ts`、`RogueLike/Provider.ts`（分片、`setDataBatch`、孤儿自清、复合键分组 `fetchBatch` + `onDataFetched`、只读进度 Store 与生命周期钩子）。
- **Phase 3（客户端测试与全量构建回归）**
  1. 新建 `tests/chunk-sync.test.mjs`、`tests/blob-chunk-sync.test.mjs`。
  2. 适配 `tests/domain-read-models-m4.test.mjs`、`tests/domain-read-models-m5.test.mjs`。
  3. 执行第 8.1 节全部双仓检查、测试、构建与定向 ESLint。
- **Phase 4（真实全栈 E2E 验收与收尾）**
  1. 启动本地 `Twgs.MainServer`（`DevelopmentA`）+ MySQL + Vite，使用 `chrome-devtools-local` 执行第 8.2 节四场景验收。
  2. 在本文档末尾追加验收结果记录，清理测试写入的临时槽位/标签页/进程，复核三仓 `git status --short`（不改根 `README.md`，未经指令不 stage/commit）。

---

## 8. 双仓自动化验证矩阵与本地真实 Chrome 四场景 E2E 验收方案

### 8.1 自动化验证命令

- **服务端（`TinyWarsGameServerCs`）**：
  - `dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`
  - `dotnet test Twgs.MainServer.Tests/Twgs.MainServer.Tests.csproj --no-build --filter "FullyQualifiedName~BlobChunkSyncAndLimiterTests|FullyQualifiedName~CatalogSyncAndReadonlyLimiterTests"`
- **客户端（`TinyWarsClientInVite`）**：
  - `npm run check`
  - `node --experimental-vm-modules --test tests/chunk-sync.test.mjs tests/blob-chunk-sync.test.mjs tests/catalog-chunk-sync.test.mjs tests/domain-read-models-m3.test.mjs tests/domain-read-models-m4.test.mjs tests/domain-read-models-m5.test.mjs tests/domain-read-models-lifecycle.test.mjs tests/ws-rpc-manager.test.mjs tests/net-pre-rpc-fixes.test.mjs tests/roguelike-m4-sync.test.mjs tests/internal-modules.test.mjs tests/infra-egret-boundary.test.mjs`
  - `npm test`
  - `npm run testEgretCircleRef`
  - `npm run build`
  - 定向 `npx eslint src/auxiliaryTypes/ChunkSync.ts src/mapEditors/models/MeProxy.ts src/mapEditors/models/MeModel.ts src/singlePlayerMode/model/SpmProxy.ts src/singlePlayerMode/model/SpmModel.ts src/campaigns/mains/Gateway.ts src/campaigns/mains/Provider.ts src/rogueLike/mains/Gateway.ts src/rogueLike/mains/Provider.ts src/normalMap/model/NormalMapModel.ts src/replayWar/model/RwModel.ts`

### 8.2 本地真实 Chrome 四场景 E2E 验收（`chrome-devtools-local` MCP）

> **隔离原则**：不污染既有玩家正式槽位数据（涉及孤儿删除验证时使用可恢复测试账号或在测试后清理/还原）；验收结束后关闭临时标签页并停止临时启动的 `Twgs.MainServer`。

1. **场景 1（`Me` 多槽分片 + `setDataBatch` + 孤儿删槽自清 + 连续刷新零 `1/100s` 限流）**：连续触发 `reqMeGetAllMapDataTimestamps` 3 次验证零 `0001`；清本地 `MeFullData` 后冷同步验证按 `<= 10` 槽/批请求与单事务 `setDataBatch` 落盘；向本地 `StoreMeFullData` 注入 1 条云端不存在的孤儿槽位后再同步，确认被单事务删除且内存快照为 `null`。
2. **场景 2（`Spm` 存档槽分片 + 批写 + 孤儿槽位及视角变换清理）**：连续触发 `reqSpmGetAllWarSaveSlotTimestamps` 验证零 `1/100s` 限流；冷同步验证按 `<= 4` 槽/批拆分（超过 4 槽时出现多批）；注入 1 条云端不存在的孤儿存档与对应 `SpwBoardViewTransformId`，同步后确认 IDB 记录与视角缓存均被清理。
3. **场景 3（`Campaign` / `Rlw` 关卡图分片 + 二次 IDB 命中零网络）**：对真实可用战役/肉鸽活动清本地 `StoreCampaignMapRawData` / `StoreRlwMapRawData` 后冷拉，验证按 `<= 10` 关/批分片、进度 Store 正常从 `syncing → ready`、`setDataBatch` 事务数与批数一致；再次调用 `AllMapTimestampArray` 验证 `needed = 0`（零 `*Array` 网络请求）；并发 `load()` 多张未缓存关卡验证 `fetchBatch` 合批。
4. **场景 4（`NormalMap` / `Rw` 共享内核回归 + IndexedDB 版本 `9` 核验）**：清库冷启动目录同步确认 `NormalMapBriefData`（`[200, ...]`）与 `MpmFullReplayInfo` 正常落盘可读、`CatalogSyncProgressStore` 状态正常推进、`NewTinyWarsDb_Legacy` 版本仍为 **`9`**（`19` 张表），控制台 **`0`** 条 error、服务端日志零异常。

---

## 9. 关键实现陷阱与不变量汇总

1. **`ReadResource` 不会在 `accessor.getData()` 后自动写 IDB**：[ReadResource.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/auxiliaryTypes/ReadResource.ts#L708-L712) 在网络回包后只返回 `netData` 而**不会**调用 `options.writeLocal`。因此 4 个接入 `fetchBatch` 的 `ReadResource` **必须**在 `CachedDataAccessor` 上配置 `onDataFetched` 持久化到本地 `Store2`（否则按需读取的结果只留内存、刷新即丢）。
2. **`fetchBatch` 复合键分组不可忽略 `null` 语义**：`CampaignMapRawDataResource` / `LevelMapRawDataResource` 缺失 ID 时不应向 `StoreCampaignMapRawData` / `StoreRlwMapRawData` 写入 `null` 假对象；而 `Me` / `Spm` 是可空槽位，在 `onDataFetched` 收到 `null` 时应写 `null`（即删除该空槽本地缓存）并在 `Spm` 同步清理 `SpwBoardViewTransformId`。
3. **严禁对 4 个 `AllTimestamps` 去副作用**：`tests/net-pre-rpc-fixes.test.mjs:387-515` 依赖 `SpmProxy.reqSpmGetAllWarSaveSlotTimestamps` 的既有顺序语义（先 await model 更新再 dispatch）；本单仅对 4 个 `*Array` 去副作用化。
4. **`timeoutMs : 60_000` 不可丢**：`tests/ws-rpc-manager.test.mjs:555-558` 用源码文本断言 4 个 `*Array` 请求函数显式包含 `timeoutMs : 60_000`。
5. **`beginGeneration()` 必须在任何 `await` 之前调用**：否则在 `await getAllDataDictForKey1()` 期间发生的登出、`abort()` 或二次同步无法拦截过期回调，造成跨账号脏写或进度快照倒退。
6. **异步解码循环内必须二次校验 `isCurrent()` 与 `selfUserId`**：尤其 `MeModel.convertMapEditorData` 内部存在 `await NormalMapModel.getRawData(...)` 与 `await GameConfigs_Provider.getLatestGameConfig()`，每次 `await` 恢复后均须复核账号与代际。
7. **孤儿自清只在 `token.isCurrent()` 且 `existingDataDict` 可信时触发**：若发生跨账号切换或 `abort`，严禁误删新账号本地缓存；`Spm` / `Me` 批量删除走 `Store2.setDataBatch([[scopeKey, orphanKey, null]])` 单事务，严禁循环单条 `setData(..., null)`。
8. **严禁向 `DomainReadModelRegistry` 新增条目**：6 组只读进度 Store 均须通过既有 `AllTimestamps` / `EnabledIdSet` / `ReplayIdSet` 包装器联动 `abortPending` / `clearMemory`，保持 **`84` 项**硬断言。
9. **服务端 `StoreForMapEditorData.getAllDataList` 顺手参数化 `@userId`**：避免继续拼接 `{userId}`，同时确保 `IReadOnlyCollection<int>` 签名兼容现有全部 `HashSet<int>` 调用点。
10. **保持 `CommonProto.proto` 与 IDB `v9` 零变动**：本单零 Proto 生成、零 MySQL 迁移、零 IDB 升版，若施工中发现不得不改协议则立即停手升级评审。

---

## 10. Phase 4 验收结果记录（2026-12-29）

- **双仓基线提交（`TinyWarsExternals` 零改动）**：
  - `TinyWarsGameServerCs`（`refactor_for_ui`）：`afbecd7f`（Phase 1：新增 BLOB 分级批上限 `MaxBatchSizeBlobMap = 10` / `MaxBatchSizeBlobSave = 4`、解锁全服最后 4 个 `1/100s` 与 2 个 `(2, 1)` 限流器、`StoreForMapEditorData` 参数化 `@userId` 与测试注入、`StoreForSpmWarSaveSlot` 测试注入、4 个 `Nmh*Array` Handler 统一校验容错及 `BlobChunkSyncAndLimiterTests`）
  - `TinyWarsClientInVite`（`refactor_for_ui_2`）：
    - `2752f6cd`（设计文档：`phase0d5b2-private-slot-and-level-blob-chunk-sync.md`）
    - `6e3873b6`（Phase 2：新建纯 Core `AuxiliaryTypes_ChunkSync`、重构 `NormalMapModel`/`RwModel` 复用共享内核、4 个 `*Array` Proxy/Gateway 去副作用化并保留 `timeoutMs : 60_000`、4 组 BLOB 管线接入分片 / `Store2.setDataBatch` / 孤儿自清 / `fetchBatch` + `onDataFetched` 及适配既有测试）
    - `88ac939a`（Phase 3：新建 `tests/chunk-sync.test.mjs` 与 `tests/blob-chunk-sync.test.mjs`）
- **全量自动化验证矩阵（第 8.1 节）**：
  - **服务端**（`TinyWarsGameServerCs`，先于启动 `Twgs.MainServer` 顺序执行）：
    - `dotnet build TinyWarsGameServerCs.sln --no-restore --disable-build-servers -m:1 --verbosity minimal`：exit `0`（`0` 警告，`0` 错误，`26.42s`）。
    - `dotnet test Twgs.MainServer.Tests/Twgs.MainServer.Tests.csproj --no-build --disable-build-servers -m:1 --filter "FullyQualifiedName~BlobChunkSyncAndLimiterTests|FullyQualifiedName~CatalogSyncAndReadonlyLimiterTests"`：**12 / 12** 通过（`0` 失败，`0` 跳过，`333ms`）。
    - `dotnet test TinyWarsGameServerCs.sln --no-build --disable-build-servers -m:1 --verbosity minimal`：**154 / 154** 通过（`0` 失败，`0` 跳过，`10s`）。
  - **客户端**（`TinyWarsClientInVite`）：
    - `npm run check`（`tsc --noEmit`）：exit `0`。
    - 聚焦测试（12 个文件：`chunk-sync.test.mjs`、`blob-chunk-sync.test.mjs`、`catalog-chunk-sync.test.mjs`、`domain-read-models-m3.test.mjs`、`domain-read-models-m4.test.mjs`、`domain-read-models-m5.test.mjs`、`domain-read-models-lifecycle.test.mjs`、`ws-rpc-manager.test.mjs`、`net-pre-rpc-fixes.test.mjs`、`roguelike-m4-sync.test.mjs`、`internal-modules.test.mjs`、`infra-egret-boundary.test.mjs`）：**86 / 86** 通过（`0` 失败，`0` 跳过，`33.55s`）。
    - `npm test`：**881 / 881** 通过（`0` 失败，`0` 跳过，`158.11s`）。
    - `npm run testEgretCircleRef`：**7 / 7** 通过（`0` 失败，`0` 跳过，`12.42s`）。
    - `npm run build`（`tsc && vite build`）：exit `0`（`3234` 模块，`1.62s`；产出 `rolldown-runtime-XKyaHtl9.js`、`index-BUpOlh0S.js`、`board-DRJ8qsNh.js`、`legacy-B5IRG7Ne.js`、`core-UNq0DIO5.js`）。
    - 定向 ESLint（11 个改动文件）：exit `1`，共 `12` 条存量 error / `0` 警告——其中 `src/auxiliaryTypes/ChunkSync.ts`、`MeModel.ts`、`SpmProxy.ts`、`SpmModel.ts`、`Campaigns/Gateway.ts`、`Campaigns/Provider.ts`、`RogueLike/Gateway.ts`、`RogueLike/Provider.ts` 全部为 **`0` 问题**；`MeProxy.ts` 存量 `5` 条（L24/48/64/86/97 `key-spacing`）、`NormalMapModel.ts` 存量 `6` 条（L170 `key-spacing`、L344/347/359/364/369 `@typescript-eslint/no-unused-expressions`）、`RwModel.ts` 存量 `1` 条（L147 `key-spacing`），本次改动零新增问题。
- **本地真实 Chrome 全栈四场景 E2E 验收**（`chrome-devtools-local` MCP，复用预存 MySQL `3306`/PID `6756`、Vite `5173`/PID `34116`、调试 Chrome `9222`/PID `35712`；临时启动 `Twgs.MainServer` `DevelopmentA` `ws://127.0.0.1:4000`/PID `40308`；隔离标签页 `26` 访问 `http://127.0.0.1:5173/tsconfig.json`，内存注入 `window.GAME_VERSION = "Legacy"` 与 `serverUrl = "ws://127.0.0.1:4000"` 并以既有游客测试账号 `1000028` 静默登录，不记录任何密码或 Token）：
  1. **场景 1（`Me` 多槽分片 + `setDataBatch` + 孤儿删槽自清 + 零 `1/100s` 限流）**：
     - 连续触发 `reqMeGetAllMapDataTimestamps()` 3 次全部 `ok: true`（零 `0001`）。
     - 该账号为非图委（上限 10 槽，基线 `[]`），临时提交 3 个最小槽位 `[0, 1, 2]`（`1150ms` 间隔）；清本地 `StoreMeFullData` 后冷同步发送 `[3]`（`[[0,1,2]]`），`SlotSyncProgressStore` 推进 `syncing (0/3, 0/1) → ready (3/3, 1/1)`，`setDataBatch: [3]`、`singleSetCalls: 0`、原生 `MeFullData` `readwrite` 事务数 **`1`**；二次刷新 **`0`** RPC、**`0`** 写事务。
     - 服务端边界容错：`[]` 与 11 项 `[0..10]` 均返回 `Common_BatchRequestInvalid_0000`（`18477`）；`[0, 0, -1, 999]` 返回 `ok: true` 且仅回 `[0]`。
     - 按需 `fetchBatch` + `onDataFetched`：清空 3 槽后并发 `MapEditorDataResource.load(s, true)` 收敛为 **`1`** 次 `MsgMeGetMapDataArray([0,1,2])`，全部非空且 `clearMemoryCache()` 后可从原生 IDB 读回（`idbSingleSetCalls: 3`、`nativeRwTxCount: 3`）。
     - 孤儿自清：向 `StoreMeFullData` 注入云端不存在的槽位 `3`，重同步触发单事务 `setDataBatch([[1000028, 3, false]])`（`singleSetCalls: 0`、`nativeRwTxCount: 1`），内存快照与 IDB 冷读回均为 `null`。
     - 临时槽位 `[0, 1, 2]` 已在 `finally` 中全部删除，复核 `finalSlots: []`。
  2. **场景 2（`Spm` 多批存档槽分片 + 批写 + 孤儿槽位及视角变换清理）**：
     - 连续触发 `reqSpmGetAllWarSaveSlotTimestamps()` 3 次全部 `ok: true`（零 `0001`）。
     - 临时创建 5 个最小 SFW 槽位 `[0, 1, 2, 3, 4]`（基线 `[]`，`1150ms` 间隔）；冷同步按 **`[4, 1]`** 串行 2 批拉取（`[[0,1,2,3],[4]]`），`SlotSyncProgressStore` 推进 `syncing (0/5, 0/2) → syncing (4/5, 1/2) → ready (5/5, 2/2)`，`setDataBatch: [4, 1]`、`singleSetCalls: 0`、原生 `SpmWarSaveSlotFullData` `readwrite` 事务数 **`2`**；二次刷新 **`0`** RPC、**`0`** 写事务。
     - 服务端边界容错：`[]` 与 5 项 `[0..4]` 均返回 `18477`；`[0, 0, -1, 99]` 返回 `ok: true` 且仅回 `[0]`。
     - 按需 `fetchBatch` + `onDataFetched`：清空 5 槽后并发 `WarSaveSlotFullDataResource.load(s, true)` 合批为 **`[4, 1]`**（2 次 RPC），全部非空且 `clearMemoryCache()` 后可从原生 IDB 读回（`idbSingleSetCalls: 5`、`nativeRwTxCount: 5`）。
     - 孤儿槽位与视角清理：向槽位 `5` 注入假存档并设置 `SpwBoardViewTransformId = Rotate90`（`1`），重同步触发单事务 `setDataBatch([[1000028, 5, false]])`（`singleSetCalls: 0`、`nativeRwTxCount: 1`），内存快照与 IDB 均为 `null`，视角变换被重置为 `Identity`（`0`）。
     - 临时槽位 `[0, 1, 2, 3, 4]` 已在 `finally` 中全部删除，复核 `finalSlots: []`。
  3. **场景 3（`Campaign` / `Rlw` 关卡图分片 + 跨战役分组 `fetchBatch` + 二次命中零网络 + 孤儿自清）**：
     - 本地 MySQL 实存 4 个未启用战役（`campaignId: 1` 含 2 关、`2/3/4` 各 1 关；`reqCampaignGetEnabledCampaignIdArray()` 为空）及 1 个启用肉鸽活动（`rlwCampaignId: 1` 含 4 关）；多批 `> 10` 关分片由 `blob-chunk-sync.test.mjs` 的 25 关 `[10, 10, 5]` 用例覆盖，真机直连 `campaignId: 1/2` 与 `rlwCampaignId: 1` 验证全链路：
     - **`Campaign`**：`campaignId: 1`（`[0, 1]`）冷同步 `1` 批（`chunkLengths: [2]`），进度 `syncing (0/2, 0/1) → ready (2/2, 1/1)`，`setDataBatch: [2]`、`singleSetCalls: 0`、原生 `CampaignMapRawData` `readwrite` 事务数 **`1`**；二次刷新 `0` RPC / `0` 写事务；注入孤儿 `999999` 后单事务 `setDataBatch([[1, 999999, false]])` 清理（`memNull: true, idbNull: true`）；混合 `campaignId: 1`（`[0, 1]`）与 `campaignId: 2`（`[0]`）并发 `load(..., true)` 准确按战役分组为 **`2`** 次 RPC（`{1: [0,1]}`、`{2: [0]}`），全部非空且 `onDataFetched` 持久化可读回；缺失 ID `999999` 返回 `null` 且 `rwTx: 0`；边界 `[]` 与 11 项均返 `18477` 且错误回包保留 `campaignId: 1`，`[0, 0, 999999]` 返回 `[0]`。
     - **`RogueLike`**：`rlwCampaignId: 1`（`[1, 2, 3, 4]`）冷同步 `1` 批（`chunkLengths: [4]`），进度 `syncing (0/4, 0/1) → ready (4/4, 1/1)`，`setDataBatch: [4]`、`singleSetCalls: 0`、原生 `RlwMapRawData` `readwrite` 事务数 **`1`**；二次刷新 `0` RPC / `0` 写事务；注入孤儿 `999999` 后单事务 `setDataBatch([[1, 999999, false]])` 清理（`memNull: true, idbNull: true`）；并发 `load(..., true)` 合批为 **`1`** 次 RPC（`{1: [1,2,3,4]}`），全部非空且 `onDataFetched` 持久化可读回；缺失 ID `999999` 返回 `null` 且 `rwTx: 0`；边界 `[]` 与 11 项均返 `18477` 且错误回包保留 `rlwCampaignId: 1`，`[1, 1, 999999]` 返回 `[1]`。
  4. **场景 4（`NormalMap` / `Rw` 共享 `AuxiliaryTypes_ChunkSync` 回归 + IndexedDB 版本 `9` 核验）**：
     - 干净删除并重建 `NewTinyWarsDb_Legacy`（`{ ok: true, blocked: false }`），冷启动目录同步总耗时 `279.9ms`：`NormalMapBriefData` 按 **`[200, 103]`** 串行 2 批（进度 `0/303 → 200/303 → 303/303`，`setDataBatch: [200, 103]`、`singleSetCalls: 0`、`nativeRwTxCount: 2`），`clearMemoryCache()` 后全量冷读回 `303` 条且全部 `schemaVersion === 1`；`MpmFullReplayInfo` 按 `[1]` 同步（进度 `0/1 → 1/1`，`setDataBatch: [1]`、`singleSetCalls: 0`、`nativeRwTxCount: 1`），冷读回 `1` 条（`[1]`）。
     - 原生元数据确认：`NewTinyWarsDb_Legacy` 版本仍为 **`9`**（`19` 张表），`indexedDB.databases()` 仅剩 `["NewTinyWarsDb_Legacy" (v9), "TinyWarsDb_Legacy" (v5)]`（无残留临时测试库）。
  - **控制台与服务端日志审计**：`list_console_messages(includePreservedMessages: true, types: ["error"])` 为 **`0`** 条错误，`window.__twErrors` 为 `[]`；服务端 122 行日志仅含 2 条 Orleans `ServerGC` 常规提示与 1 条 `GrainNormalMapManager` 首次激活加载 303 张图的慢调用 Warn（`1.235s`），**零 `Error` / `Fatal` / `Exception`**。
- **清理确认**：已关闭临时标签页 `26`（保留预存标签页 `4`），已停止本次临时启动的 `Twgs.MainServer`（保留预存 MySQL / Vite / 调试 Chrome），首次探测前误建的空库 `NewTinyWarsDb_` 已删除，未创建临时脚本或快照文件；未改动根 `README.md`。

