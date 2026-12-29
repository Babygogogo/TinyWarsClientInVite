# Phase 0D-5a：只读限流码统一、地图摘要扩字段与目录分片同步设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录引入 React + Tailwind 之前 **Phase 0D-5a**（三仓联动：66 个纯只读 Handler 统一 `Common_RequestTooFrequent_0001` 与 51 个轻量热点桶放宽至 `(5, 2)`、`NormalMapBriefData` 新增 `BriefWarRuleInfo` / `briefWarRuleArray = 12` / `schemaVersion = 13` 并清零 5 处列表级 `getRawData()`、目录同步 `MaxBatchSizeCatalog = 200` 服务端容错分片 + 客户端串行落盘/退避重试 + `CachedDataAccessor` 合批接入 + 原地只读同步进度 `ExternalStore`）的精确设计与验收方案。  
> **对齐状态**：已于 2026-12-29 完成三仓只读审计并通过 `/grill-me` 确认全部 5 项核心决策，可直接进入实施。  
> **前置假设**：Phase 0A ~ Phase 0E-3b（含 [phase0d4-batch-rpc-coalescer-and-db-indexes.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0d4-batch-rpc-coalescer-and-db-indexes.md)）均已验收通过；本文档仅覆盖 `0D-5a`，后续 `0D-5b` 与 `0D-5c` 另立文档。

---

## 1. 背景、目标、已确认的 5 项关键决策与非目标（Goals & Non-Goals）

### 1.1 背景与目标

在完成 Phase 0D-4（23 条原子批量 RPC 与 7 处二级索引）之后，面向未来 React + Tailwind 重构（不做 URL 路由，Egret 仅保留战场棋盘与全屏地图预览），实测三仓仍存在以下 **4 项结构性缺口**：

1. **66 个纯只读 Handler 仍返回写操作限流码 `Common_RequestTooFrequent_0000`**：在 `Twgs.MainServer/src/netMessageHandler/` 全部 127 个匹配 `Get|Check|LatestConfigVersion` 的文件中，仍有 **66 个**撞限流返回 `0000`（而非可安全自动重试的 `0001`），其中 51 个轻量热点入口桶容量仅为 `(2, 1)`，未来 React 多组件挂载/切页极易误弹“请求过于频繁”错误提示并中断加载。
2. **地图列表页高频 N+1 `getRawData()` 放大**：[NormalMapBriefData](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto#L863-L878) 仅保存聚合后的 `ruleAvailability`，缺少每条规则的 `ruleId`、`ruleNameArray`、`hasFogByDefault` 及细粒度 `ruleAvailability`，导致排位/匹配禁用图、排位/匹配预览列表、单人模式记录与地图统计面板等 5 处逻辑被迫拉取整张 `MapRawData`。
3. **目录同步接口 `1/100s` 限流且缺少分片/容错/合批**：`NrlNormalMapGetAllEnabledBriefDataVersions`（400）、`NrlNormalMapGetBriefDataArray`（403）、`NrlReplayGetAllInfoVersions`（126）、`NrlReplayGetReplayInfoArray`（125）仍锁死在 `(1d / 100d, 1d / 200d)`；两个 `*Array` Handler 拒绝重复 ID、拒绝部分缺失 ID，且单包全量返回（容易逼近 `NetServiceOptions.MaxMessageBytes = 4 MB` 或超时）；客户端 `NormalMapModel` / `RwModel` 一次性发出全量数组请求，且 `BriefDataResource` / `ReplayInfoResource` 尚未接入 `CachedDataAccessor.fetchBatch`。
4. **缺少目录同步进度可观测性**：未来 React 端需要无侵入地订阅“地图摘要目录 / 录像信息目录”的同步状态、已完成批次数/条目数及错误态，而现有 `NormalMapModel` / `RwModel` 未暴露只读同步进度快照。

### 1.2 已确认的 5 项核心决策（2026-12-29）

| # | 议题 | 已选方案 | 核心决定 |
|---|------|----------|----------|
| 1 | 只读限流码与桶容量 | 全量统一 + 分级放宽 + 静态防回退 | 全量 **66 个**纯只读 Handler（65 个 `Nmh*Get*` + `NmhCommonLatestConfigVersion`）统一将 `Common_RequestTooFrequent_0000` 改为 `Common_RequestTooFrequent_0001`；51 个轻量热点入口桶从 `(2, 1)` 放宽到 **`(5, 2)`**，12 个重型/BLOB/搜索接口维持 **`(2, 1)`**，3 个已有高限流接口保持不变；新增服务端源码静态防回退守卫单测。写操作、`NmhCommonHeartbeat`、`NmhMpwCommonContinueWar`、`NmhMpwCommonSyncWar`、`NmhMpwWatchContinueWar` 保持不变。 |
| 2 | `NormalMapBriefData` 扩字段形态 | **方案 A：内嵌 `BriefWarRuleInfo` + 兼容旧字段** | 在 `NormalMapBriefData` 内新增嵌套 `BriefWarRuleInfo`（`ruleId = 1`、`repeated Structure.LanguageText ruleNameArray = 2`、`bool hasFogByDefault = 3`、`WarRule.RuleAvailability ruleAvailability = 4`）及 `repeated BriefWarRuleInfo briefWarRuleArray = 12`，保留旧聚合 `ruleAvailability = 7` 兼容；清零全部 5 处列表级 `getRawData()`（`NormalMapModel.getNormalMapIdArrayForRankedMatch` 及其调用方 `Mrr/MmrBanMapPanel`、`Mrr/MmrPreviewMapListPanel._createDataForListMap`、`SpmMyWarRoomRecordPanel`、`CommonMapWarStatisticsPanel`、`NormalMapModel.getDesignerName()`）。 |
| 3 | 存量 IndexedDB 缓存升级 | 字段级 `schemaVersion` 校验（零删库） | 在 `NormalMapBriefData` 同步新增 `uint32 schemaVersion = 13 [default = 0]`（服务端常量 `CurrentSchemaVersion = 1u`，客户端 `BRIEF_DATA_SCHEMA_VERSION = 1`）；`BriefDataResource.isLocalFresh` 与 `updateOnMsgNormalMapGetAllEnabledBriefDataVersions` 同时校验 `dataVersion` 与 `schemaVersion`；零 MySQL 迁移、零 IDB 删库（保持版本 **`9`**）。 |
| 4 | 目录分片同步与合批接入 | **方案 A：200/批容错分片 + Proxy 去副作用 + 单轨合批** | 服务端单批上限 `MaxBatchSizeCatalog = 200`、缺失 ID 容错过滤（`IGrainNormalMapManager.filterExistingMapIds` / SQL `WHERE IN`）、空数组或 `> 200` 统一返 `Common_BatchRequestInvalid_0000`；限流放宽为 `AllVersions: (2, 1)`、`Array: (10, 5)`。客户端 `NormalMapModel`/`RwModel` 串行 200/批、每批即时落盘 IDB、遇 `0001` 自动退避重试；同时 `BriefDataResource`/`ReplayInfoResource` 接入 `CachedDataAccessor.fetchBatch(maxBatchSize: 200, batchWindowMs: 12)`（Proxy `req*Array` 去副作用化但**保留 `timeoutMs : 60_000`**）。 |
| 5 | 同步进度可观测性与验收 | **方案 A：原地只读 `ExternalStore` + 全链路 E2E** | 在 `NormalMapModel` 与 `RwModel` 原地暴露轻量只读同步进度 `ExternalStore`（零新增 Barrel、不动 `DomainReadModelRegistry` **84** 项断言、不改旧面板、零 `.exml` 改动），配套服务端守卫/单测 + 客户端单测 + 本地真实 Server/MySQL/Chrome 四场景 E2E 验收。 |

### 1.3 显式非目标（Non-Goals）

以下事项均不属于 `0D-5a`，**施工时严禁顺手改动**：
- **Phase 0D-5b 范围**：私有槽位 BLOB 分片（`MeGetMapDataArray`、`SpmGetWarSaveSlotFullDataArray` 等）、IDB 增量升级策略重构、独立错误上报通路。
- **Phase 0D-5c 范围**：错误码体系瘦身与多语言文本（`langTextGenerator/`）拆分治理。
- **Phase 0E-4 及后续**：`SpriteManifest`、React/Egret 混跑让位、Creator 响应式化、`PanelOpenDataMap`。
- **协议与豁免边界**：任何写操作 Handler、`NmhCommonHeartbeat`、`NmhMpwCommonContinueWar`、`NmhMpwCommonSyncWar`、`NmhMpwWatchContinueWar`；不新增任何错误码（统一复用现有 `Common_RequestTooFrequent_0001` 与 `Common_BatchRequestInvalid_0000`）；不增删任何服务端 Push（保持 `23` 文件 / `97` 唯一消息不变）。
- **存储、资源与仓库卫生**：不升版 IndexedDB（保持版本 `9`）、不做 MySQL 表结构迁移、不改任何 `.exml` / `src/assets/resource/AllSkins.json`、不安装 React/Tailwind、不改旧面板视觉布局、不改任何仓库根 `README.md`、未经明确指令不执行 `git stage` / `git commit`。

---

## 2. 三仓现状审计与目标架构

### 2.1 三仓受影响文件精确审计表

| 仓库 | 文件路径 | 改动性质 | 核心变更 |
|------|----------|----------|----------|
| `TinyWarsExternals` | [CommonProto.proto](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto#L863-L878) | 修改 | `NormalMapBriefData` 新增嵌套 `BriefWarRuleInfo`、`repeated BriefWarRuleInfo briefWarRuleArray = 12`、`uint32 schemaVersion = 13 [default = 0]` |
| `TinyWarsExternals` | `utils/ProtoGenerator/publish.bat` | 执行 | 重新生成 TS/C# Proto 代码与 `CommonProto.dll`（不手改生成产物） |
| `TinyWarsGameServerCs` | [NetRequestLimiter.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs) | 修改 | Group C 共 51 条 `(2, 1) → (5, 2)`；4 条目录限流器解锁（`400`/`126` → `(2, 1)`，`403`/`125` → `(10, 5)`） |
| `TinyWarsGameServerCs` | 66 个 `Twgs.MainServer/src/netMessageHandler/**/Nmh*.cs` | 修改 | `Common_RequestTooFrequent_0000` → `Common_RequestTooFrequent_0001`（全清单见第 3 节） |
| `TinyWarsGameServerCs` | [PhMapNormalMapBriefData.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/ProtoHelpers/PhMapNormalMapBriefData.cs) | 修改 | 新增 `CurrentSchemaVersion = 1u`，填充 `briefWarRuleArray` 与 `schemaVersion` |
| `TinyWarsGameServerCs` | [GrainNormalMap.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/NormalMaps/GrainNormalMap.cs#L236-L247) | **只读核验（零改动）** | 既有 `updateOnBriefDataChanged()` 已清空缓存、自增版本并广播，无需逻辑改动 |
| `TinyWarsGameServerCs` | [NmhBatchHelper.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/NmhBatchHelper.cs) | 修改 | 新增 `public const int MaxBatchSizeCatalog = 200;` |
| `TinyWarsGameServerCs` | [IGrainNormalMapManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Interfaces/src/NormalMaps/IGrainNormalMapManager.cs) / [GrainNormalMapManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/NormalMaps/GrainNormalMapManager.cs#L277-L279) | 修改 | 新增 `Task<int[]> filterExistingMapIds(int[] normalMapIdArray)` |
| `TinyWarsGameServerCs` | [NmhNormalMapGetBriefDataArray.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/normalMap/NmhNormalMapGetBriefDataArray.cs) | 修改 | 复用 `validateAndDeduplicateIds(..., MaxBatchSizeCatalog)`、`Common_BatchRequestInvalid_0000`、`filterExistingMapIds`、`fetchInChunksAsync` |
| `TinyWarsGameServerCs` | [StoreForReplay.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForReplay.cs) | 修改 | 新增 `IReplayInfoBatchRepository`、`setBatchRepositoryForTest` 与 `getEncodedReplayInfoList(IReadOnlyCollection<int>)` |
| `TinyWarsGameServerCs` | [NmhReplayGetReplayInfoArray.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/replay/NmhReplayGetReplayInfoArray.cs) | 修改 | 复用 `validateAndDeduplicateIds(..., MaxBatchSizeCatalog)`、`Common_BatchRequestInvalid_0000` 与 `StoreForReplay.getEncodedReplayInfoList` |
| `TinyWarsGameServerCs` | `Twgs.MainServer.Tests/CatalogSyncAndReadonlyLimiterTests.cs` | 新建 | 127 个只读 Handler 静态防回退守卫 + 目录分片/容错/去重/越界/`BriefData` 新字段单测 |
| `TinyWarsClientInVite` | [NormalMapProxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/normalMap/model/NormalMapProxy.ts#L65-L76) | 修改 | `reqNormalMapGetBriefDataArray` 去副作用化（**保留 `timeoutMs : 60_000`**） |
| `TinyWarsClientInVite` | [RwProxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwProxy.ts#L39-L50) | 修改 | `reqReplayGetReplayInfoArray` 去副作用化（**保留 `timeoutMs : 60_000`**） |
| `TinyWarsClientInVite` | [NormalMapModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/normalMap/model/NormalMapModel.ts) | 修改 | `BRIEF_DATA_SCHEMA_VERSION = 1`、规则判断辅助函数、`BriefDataResource` 合批、原地同步进度 `ExternalStore`、200/批串行落盘+退避重试+代际保护、清理 `getNormalMapIdArrayForRankedMatch` 与 `getDesignerName` |
| `TinyWarsClientInVite` | [RwModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwModel.ts) | 修改 | `ReplayInfoResource` 合批、原地同步进度 `ExternalStore`、200/批串行落盘+退避重试+代际保护 |
| `TinyWarsClientInVite` | [MrrPreviewMapListPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiRankRoom/view/MrrPreviewMapListPanel.ts#L219-L253) / [MmrPreviewMapListPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiMatchRoom/view/MmrPreviewMapListPanel.ts#L219-L253) | 修改 | `_createDataForListMap` 改为仅读 `getBriefData` + `briefWarRuleArray` |
| `TinyWarsClientInVite` | [SpmMyWarRoomRecordPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerMode/view/SpmMyWarRoomRecordPanel.ts#L84-L185) | 修改 | `_updateComponentsForHighScore` 与规则/图名展示改读 `getBriefData` |
| `TinyWarsClientInVite` | [CommonMapWarStatisticsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/view/CommonMapWarStatisticsPanel.ts#L75-L375) | 修改 | `_doApplyOpenData`、`_updateLabelRule`、`getRuleIdArray` 改读 `getBriefData` |
| `TinyWarsClientInVite` | [domain-read-models-m3.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-m3.test.mjs) | 修改 | 适配 `makeBrief`（补 `schemaVersion`）、`req*Array` 去副作用化返回 `{ encodedBriefDataArray }` / `{ encodedReplayInfoArray }` |
| `TinyWarsClientInVite` | `tests/catalog-chunk-sync.test.mjs` | 新建 | 覆盖 200/批分片、即时落盘、`0001` 退避重试、代际取消、`schemaVersion` 旧缓存淘汰、`fetchBatch` 合批与进度 `ExternalStore` |

> **注**：[MrrBanMapPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiRankRoom/view/MrrBanMapPanel.ts#L101-L146) 与 [MmrBanMapPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiMatchRoom/view/MmrBanMapPanel.ts#L101-L146) 仅调用 `NormalMap_Model_NormalMapModel.getNormalMapIdArrayForRankedMatch(hasFog)`，在 `NormalMapModel.ts` 内改造该函数后，两处调用方自动消除全量 `getRawData()`。

### 2.2 关键既有守卫提前预警

1. [tests/ws-rpc-manager.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ws-rpc-manager.test.mjs#L551-L554) 硬断言以下 4 个函数均含 `timeoutMs : 60_000`：`reqNormalMapGetBriefDataArray`、`reqNormalMapGetAllEnabledBriefDataVersions`、`reqReplayGetReplayInfoArray`、`reqReplayGetAllInfoVersions`。**去副作用化时严禁移除 `timeoutMs : 60_000`**。
2. [tests/ws-rpc-manager.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ws-rpc-manager.test.mjs#L569-L592) 断言客户端 Push 监听器严格为 **`23` 文件 / `97` 唯一 Push 消息**。`0D-5a` 不增删任何 Push 注册。
3. [tests/domain-read-models-lifecycle.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-lifecycle.test.mjs#L466-L475) 硬断言 `DomainReadModelRegistry` 为 **`84` 项**（`79` ReadResources + `4` ListStores + `1` Controller，跨 `22` 文件）。两个同步进度 `ExternalStore` **严禁**调用 `register()` 新增条目。
4. [tests/domain-read-models-m3.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-m3.test.mjs#L430-L600) 与 L875–L1030 当前直接 mock 旧行为（Proxy 侧回调 `updateOnMsg*Array`）；改造为 Proxy 去副作用化后，必须同步更新测试驱动方式（改为让 `deferred.resolve({ ok: true, data: { getEncodedBriefDataArray: () => [...] } })`）。
5. **通知监听核查结论**：递归扫描 `src/**/*.ts` 确认除 `NormalMapProxy.ts`、`RwProxy.ts`、`Mapping.ts` 与生成的 `proto/schema/` 外，**没有任何 UI 面板或模块监听 `MsgNormalMapGetBriefDataArray` 或 `MsgReplayGetReplayInfoArray`**，可以安全去副作用化。
6. **`getRawData()` 合理保留边界**：[MapPreviewActions.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/uiBridges/MapPreviewActions.ts#L94)（构建可玩预览 `MapRawData`）、`MrrPreviewMapListPanel` / `MmrPreviewMapListPanel` 等面板中**仅针对当前选中单图详情 Tab**（需要地形/兵力/完整规则）的 `getRawData()` 保持不动。

### 2.3 目标架构与分片同步时序图

```mermaid
flowchart TD
    subgraph Client["TinyWarsClientInVite (Core)"]
        UI["列表面板 / 未来 React 组件"] --> Model["NormalMapModel / RwModel"]
        Model --> Progress["原地只读 ExternalStore\n(CatalogSyncProgressSnapshot)"]
        Model --> Res["BriefDataResource / ReplayInfoResource\n(LayeredReadResource)"]
        Res --> Acc["CachedDataAccessor\n(fetchBatch: 200, window: 12ms)"]
        Model --> Sync["串行 200/批目录同步器\n(代际 _syncGeneration + 0001 退避)"]
        Sync --> Proxy["NormalMapProxy / RwProxy\n(去副作用化, 保留 timeoutMs: 60_000)"]
        Acc --> Proxy
        Sync --> IDB["IndexedDB v9 (零删库)\nStoreNormalMapBriefData / StoreMpmFullReplayInfo"]
        Acc -->|"onDataFetched (token 校验)"| IDB
    end

    subgraph Server["TinyWarsGameServerCs"]
        Limiter["NetRequestLimiter\n(51 条轻量 5/2 · 12 条重型 2/1 · 目录 2/1 与 10/5)"]
        NmhRO["66 个纯只读 Handler\n(统一返回 Common_RequestTooFrequent_0001)"]
        NmhMap["NmhNormalMapGetBriefDataArray\n(MaxBatchSizeCatalog=200 + 去重)"]
        NmhRep["NmhReplayGetReplayInfoArray\n(MaxBatchSizeCatalog=200 + 去重)"]
        Mgr["GrainNormalMapManager.filterExistingMapIds"]
        GNM["GrainNormalMap\n(PhMapNormalMapBriefData v1)"]
        StoreR["StoreForReplay.getEncodedReplayInfoList\n(IReplayInfoBatchRepository)"]
    end

    Proxy --> Limiter
    Limiter --> NmhRO
    Limiter --> NmhMap
    Limiter --> NmhRep
    NmhMap --> Mgr
    Mgr -->|"Chunk(16) + Task.WhenAll"| GNM
    NmhRep --> StoreR
```

```mermaid
sequenceDiagram
    autonumber
    participant Caller as 调用方 / 登录后预热
    participant Model as NormalMapModel
    participant Store as CatalogSyncProgressStore
    participant IDB as IndexedDB (v9)
    participant Proxy as NormalMapProxy (无副作用)
    participant Srv as NmhNormalMapGetBriefDataArray

    Caller->>Model: updateOnMsgNormalMapGetAllEnabledBriefDataVersions(data)
    Model->>IDB: getAllDataDict()
    Note over Model,IDB: 逐项校验 dataVersion 与 schemaVersion == 1<br/>命中则直水合内存(0 次多余 IDB 写)；缺失或 schemaVersion=0 入待拉队列
    Model->>Store: setState(status: "syncing", totalCount, completedCount: 0, generation)
    loop 按 200 条/批串行推进 (检查 _syncGeneration)
        Model->>Proxy: reqNormalMapGetBriefDataArray(chunk)
        Proxy->>Srv: MsgNormalMapGetBriefDataArray (timeoutMs: 60_000)
        alt 命中限流 (Common_RequestTooFrequent_0001)
            Srv-->>Proxy: errorCode = 0001
            Model->>Store: 更新 retryCount / lastErrorCode
            Note over Model: 指数退避等待后重发同一 chunk<br/>(若 _syncGeneration 已变更则立即中止)
        else 成功返回 (缺失 ID 已在服务端静默过滤)
            Srv-->>Proxy: encodedBriefDataArray (<= 200)
            Model->>IDB: 即时解码并写入本批 BriefData (含 schemaVersion = 1)
            Model->>Store: setState(completedCount += chunk.length, ...)
        end
    end
    Model->>Model: 全部批次成功后写入 EnabledNormalMapIdSetResource
    Model->>Store: setState(status: "ready", completedCount: totalCount)
```

---

## 3. 改造项 1：66 个只读 Handler 限流码统一与桶容量分级调优

全仓共 **127 个**匹配 `Get|Check|LatestConfigVersion` 的 `Nmh*.cs` 文件：改造前 `66` 个返回 `Common_RequestTooFrequent_0000`，`61` 个已返回 `Common_RequestTooFrequent_0001`，`0` 个无返回码。本改造项仅修改那 **66 个**文件及 [NetRequestLimiter.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs) 中 Group C 的 **51 条**限流参数。

### 3.1 Group A：已有高限流接口（3 个，仅 `0000 → 0001`）

| # | Handler 文件（相对 `Twgs.MainServer/src/netMessageHandler/`） | `NetRequestLimiter` 常量 | Type ID | 维持桶参数 |
|---|------------------------------------------------------------------|--------------------------|---------|------------|
| 1 | `lobby/NmhLobbyGetBadgeSummary.cs` | `NrlLobbyGetBadgeSummary` | 8 | `(5, 2)` |
| 2 | `campaign/NmhCampaignGetCampaignInfo.cs` | `NrlCampaignGetCampaignInfo` | 520 | `(20, 10)` |
| 3 | `rogueLike/NmhRlwGetCampaignInfo.cs` | `NrlRlwGetCampaignInfo` | 561 | `(20, 10)` |

### 3.2 Group B：重型 / BLOB / 搜索接口（12 个，仅 `0000 → 0001`，维持 `(2, 1)`）

| # | Handler 文件（相对 `Twgs.MainServer/src/netMessageHandler/`） | `NetRequestLimiter` 常量 | Type ID | 维持桶参数 |
|---|------------------------------------------------------------------|--------------------------|---------|------------|
| 1 | `misc/NmhCommonGetCoStatistics.cs` | `NrlCommonGetCoStatistics` | 7 | `(2, 1)` |
| 2 | `mapManagement/NmhMmGetReviewingMaps.cs` | `NrlMmGetReviewingMaps` | 102 | `(2, 1)` |
| 3 | `multiPlayerWar/NmhMpwCommonGetHalfwayReplayData.cs` | `NrlMpwCommonGetHalfwayReplayData` | 175 | `(2, 1)` |
| 4 | `replay/NmhReplayGetData.cs` | `NrlReplayGetData` | 123 | `(2, 1)` |
| 5 | `singlePlayerMode/NmhSpmGetReplayData.cs` | `NrlSpmGetReplayData` | 252 | `(2, 1)` |
| 6 | `campaign/NmhCampaignGetMapRawData.cs` | `NrlCampaignGetMapRawData` | 525 | `(2, 1)` |
| 7 | `campaign/NmhCampaignGetMapRawDataArray.cs` | `NrlCampaignGetMapRawDataArray` | 524 | `(2, 1)` |
| 8 | `rogueLike/NmhRlwGetMapRawData.cs` | `NrlRlwGetMapRawData` | 565 | `(2, 1)` |
| 9 | `rogueLike/NmhRlwGetMapRawDataArray.cs` | `NrlRlwGetMapRawDataArray` | 564 | `(2, 1)` |
| 10 | `rogueLike/NmhRlwGetUserSaveFullData.cs` | `NrlRlwGetUserSaveFullData` | 568 | `(2, 1)` |
| 11 | `chat/NmhChatGetAllMessages.cs` | `NrlChatGetAllMessages` | 81 | `(2, 1)` |
| 12 | `user/NmhUserGetUsersByNickname.cs` | `NrlUserGetUsersByNickname` | 38 | `(2, 1)` |

### 3.3 Group C：轻量热点入口（51 个，`0000 → 0001` 且 `(2, 1) → (5, 2)`）

| # | Handler 文件（相对 `Twgs.MainServer/src/netMessageHandler/`） | `NetRequestLimiter` 常量 | Type ID | 桶变更 |
|---|------------------------------------------------------------------|--------------------------|---------|--------|
| 1 | `misc/NmhCommonLatestConfigVersion.cs` | `NrlCommonLatestConfigVersion` | 4 | `(2, 1) → (5, 2)` |
| 2 | `misc/NmhCommonGetServerStatus.cs` | `NrlCommonGetServerStatus` | 5 | `(2, 1) → (5, 2)` |
| 3 | `misc/NmhCommonGetRankList.cs` | `NrlCommonGetRankList` | 6 | `(2, 1) → (5, 2)` |
| 4 | `normalMap/NmhMapGetMapTag.cs` | `NrlMapGetMapTag` | 405 | `(2, 1) → (5, 2)` |
| 5 | `broadcast/NmhBroadcastGetAllMessageIdArray.cs` | `NrlBroadcastGetAllMessageIdArray` | 280 | `(2, 1) → (5, 2)` |
| 6 | `changeLog/NmhChangeLogGetMessageList.cs` | `NrlChangeLogGetMessageList` | 300 | `(2, 1) → (5, 2)` |
| 7 | `chat/NmhChatGetAllReadProgressList.cs` | `NrlChatGetAllReadProgressList` | 83 | `(2, 1) → (5, 2)` |
| 8 | `user/NmhUserGetOnlineUserIdArray.cs` | `NrlUserGetOnlineUserIdArray` | 27 | `(2, 1) → (5, 2)` |
| 9 | `multiPlayerWar/NmhMpwCommonGetJoinedMpwIdArray.cs` | `NrlMpwCommonGetJoinedMpwIdArray` | 160 | `(2, 1) → (5, 2)` |
| 10 | `multiPlayerWar/NmhMpwWatchGetRequestableWarIdArray.cs` | `NrlMpwWatchGetRequestableWarIdArray` | 183 | `(2, 1) → (5, 2)` |
| 11 | `multiPlayerWar/NmhMpwWatchGetOngoingWarIdArray.cs` | `NrlMpwWatchGetOngoingWarIdArray` | 184 | `(2, 1) → (5, 2)` |
| 12 | `multiPlayerWar/NmhMpwWatchGetRequestedWarIdArray.cs` | `NrlMpwWatchGetRequestedWarIdArray` | 185 | `(2, 1) → (5, 2)` |
| 13 | `multiPlayerWar/NmhMpwWatchGetWatchedWarIdArray.cs` | `NrlMpwWatchGetWatchedWarIdArray` | 186 | `(2, 1) → (5, 2)` |
| 14 | `multiCustomRoom/NmhMcrGetJoinedRoomIdArray.cs` | `NrlMcrGetJoinedRoomIdArray` | 148 | `(2, 1) → (5, 2)` |
| 15 | `multiCustomRoom/NmhMcrGetJoinableRoomIdArray.cs` | `NrlMcrGetJoinableRoomIdArray` | 149 | `(2, 1) → (5, 2)` |
| 16 | `coopCustomRoom/NmhCcrGetJoinedRoomIdArray.cs` | `NrlCcrGetJoinedRoomIdArray` | 348 | `(2, 1) → (5, 2)` |
| 17 | `coopCustomRoom/NmhCcrGetJoinableRoomIdArray.cs` | `NrlCcrGetJoinableRoomIdArray` | 349 | `(2, 1) → (5, 2)` |
| 18 | `multiFreeRoom/NmhMfrGetJoinedRoomIdArray.cs` | `NrlMfrGetJoinedRoomIdArray` | 328 | `(2, 1) → (5, 2)` |
| 19 | `multiFreeRoom/NmhMfrGetJoinableRoomIdArray.cs` | `NrlMfrGetJoinableRoomIdArray` | 329 | `(2, 1) → (5, 2)` |
| 20 | `multiRankRoom/NmhMrrGetMaxConcurrentCount.cs` | `NrlMrrGetMaxConcurrentCount` | 261 | `(2, 1) → (5, 2)` |
| 21 | `multiRankRoom/NmhMrrGetBannedNormalMapIdArray.cs` | `NrlMrrGetBannedNormalMapIdArray` | 263 | `(2, 1) → (5, 2)` |
| 22 | `multiRankRoom/NmhMrrGetBootTimerDaysRange.cs` | `NrlMrrGetBootTimerDaysRange` | 265 | `(2, 1) → (5, 2)` |
| 23 | `multiRankRoom/NmhMrrGetJoinedRoomIdArray.cs` | `NrlMrrGetJoinedRoomIdArray` | 266 | `(2, 1) → (5, 2)` |
| 24 | `multiMatchRoom/NmhMmrGetMaxConcurrentCount.cs` | `NrlMmrGetMaxConcurrentCount` | 381 | `(2, 1) → (5, 2)` |
| 25 | `multiMatchRoom/NmhMmrGetBannedNormalMapIdArray.cs` | `NrlMmrGetBannedNormalMapIdArray` | 383 | `(2, 1) → (5, 2)` |
| 26 | `multiMatchRoom/NmhMmrGetBootTimerDaysRange.cs` | `NrlMmrGetBootTimerDaysRange` | 385 | `(2, 1) → (5, 2)` |
| 27 | `multiMatchRoom/NmhMmrGetJoinedRoomIdArray.cs` | `NrlMmrGetJoinedRoomIdArray` | 386 | `(2, 1) → (5, 2)` |
| 28 | `autoTourneyRoom/NmhAtrGetJoinedRoomIdArray.cs` | `NrlAtrGetJoinedRoomIdArray` | 460 | `(2, 1) → (5, 2)` |
| 29 | `autoTourney/NmhAtGetGlobalSettings.cs` | `NrlAtGetGlobalSettings` | 440 | `(2, 1) → (5, 2)` |
| 30 | `autoTourney/NmhAtGetUserArray.cs` | `NrlAtGetUserArray` | 450 | `(2, 1) → (5, 2)` |
| 31 | `autoTourney/NmhAtGetPhaseInfo.cs` | `NrlAtGetPhaseInfo` | 452 | `(2, 1) → (5, 2)` |
| 32 | `autoTourney/NmhAtGetRegistrationInfo.cs` | `NrlAtGetRegistrationInfo` | 453 | `(2, 1) → (5, 2)` |
| 33 | `autoTourney/NmhAtGetTourneyInfo.cs` | `NrlAtGetTourneyInfo` | 454 | `(2, 1) → (5, 2)` |
| 34 | `autoTourney/NmhAtGetFullMapInfo.cs` | `NrlAtGetFullMapInfo` | 455 | `(2, 1) → (5, 2)` |
| 35 | `autoTourney/NmhAtGetFullBracketInfo.cs` | `NrlAtGetFullBracketInfo` | 456 | `(2, 1) → (5, 2)` |
| 36 | `leaderboard/NmhLbSpmOverallGetTopDataArray.cs` | `NrlLbSpmOverallGetTopDataArray` | 360 | `(2, 1) → (5, 2)` |
| 37 | `singlePlayerMode/NmhSpmGetRankList.cs` | `NrlSpmGetRankList` | 251 | `(2, 1) → (5, 2)` |
| 38 | `campaign/NmhCampaignGetEnabledCampaignIdArray.cs` | `NrlCampaignGetEnabledCampaignIdArray` | 521 | `(2, 1) → (5, 2)` |
| 39 | `campaign/NmhCampaignGetAllMapTimestampArray.cs` | `NrlCampaignGetAllMapTimestampArray` | 522 | `(2, 1) → (5, 2)` |
| 40 | `campaign/NmhCampaignGetMapTimestamp.cs` | `NrlCampaignGetMapTimestamp` | 523 | `(2, 1) → (5, 2)` |
| 41 | `campaign/NmhCampaignGetCampaignLeaderboard.cs` | `NrlCampaignGetCampaignLeaderboard` | 529 | `(2, 1) → (5, 2)` |
| 42 | `campaign/NmhCampaignGetCampaignMapLeaderboard.cs` | `NrlCampaignGetCampaignMapLeaderboard` | 530 | `(2, 1) → (5, 2)` |
| 43 | `campaignManagement/NmhCmGetAllCampaignIdArray.cs` | `NrlCmGetAllCampaignIdArray` | 500 | `(2, 1) → (5, 2)` |
| 44 | `campaignManagement/NmhCmGetDesigningCampaignIdArray.cs` | `NrlCmGetDesigningCampaignIdArray` | 501 | `(2, 1) → (5, 2)` |
| 45 | `rogueLike/NmhRlwGetEnabledCampaignIdArray.cs` | `NrlRlwGetEnabledCampaignIdArray` | 560 | `(2, 1) → (5, 2)` |
| 46 | `rogueLike/NmhRlwGetAllMapTimestampArray.cs` | `NrlRlwGetAllMapTimestampArray` | 562 | `(2, 1) → (5, 2)` |
| 47 | `rogueLike/NmhRlwGetMapTimestamp.cs` | `NrlRlwGetMapTimestamp` | 563 | `(2, 1) → (5, 2)` |
| 48 | `rogueLike/NmhRlwGetLeaderboard.cs` | `NrlRlwGetLeaderboard` | 566 | `(2, 1) → (5, 2)` |
| 49 | `rogueLike/NmhRlwGetUserSaveTimestamps.cs` | `NrlRlwGetUserSaveTimestamps` | 567 | `(2, 1) → (5, 2)` |
| 50 | `rlwManagement/NmhRmGetAllCampaignIdArray.cs` | `NrlRmGetAllCampaignIdArray` | 540 | `(2, 1) → (5, 2)` |
| 51 | `rlwManagement/NmhRmGetDesigningCampaignIdArray.cs` | `NrlRmGetDesigningCampaignIdArray` | 541 | `(2, 1) → (5, 2)` |

### 3.4 显式豁免列表（严禁改动）

- 全部非只读（写操作）Handler（保持 `Common_RequestTooFrequent_0000` 与既有桶容量）。
- `misc/NmhCommonHeartbeat.cs`（`NrlCommonHeartbeat = (1, 1d / 5d, 1)`）。
- `multiPlayerWar/NmhMpwCommonContinueWar.cs`（`NrlMpwCommonContinueWar = (166, 2, 1)`）。
- `multiPlayerWar/NmhMpwCommonSyncWar.cs`（`NrlMpwCommonSyncWar = (167, 2, 1)`）。
- `multiPlayerWar/NmhMpwWatchContinueWar.cs`（`NrlMpwWatchContinueWar = (187, 2, 1)`）。
- 全局桶 `NrlAll = (0, 50, 25)`。

### 3.5 服务端源码静态防回退守卫测试

在 `Twgs.MainServer.Tests/CatalogSyncAndReadonlyLimiterTests.cs` 中新增静态扫描测试：
- 递归枚举 `Twgs.MainServer/src/netMessageHandler/` 下所有匹配 `Nmh*Get*.cs`、`Nmh*Check*.cs` 与 `NmhCommonLatestConfigVersion.cs` 的源文件（当前基线恰好 **127** 个，且不含任何豁免白名单）。
- 对每个文件断言：
  - **不包含** `Common_RequestTooFrequent_0000`；
  - **包含** `Common_RequestTooFrequent_0001`。
- 同时对 Group A（3 条）、Group B（12 条）、Group C（51 条）与 4 条目录限流器断言 `NetRequestLimiter` 的桶容量与恢复速率配置（反射读取私有静态字段或直接构造测试请求核验），防止后续回归。

---

## 4. 改造项 2：`NormalMapBriefData` 扩字段、缓存 `schemaVersion` 与 5 处 `getRawData()` 清零

### 4.1 `CommonProto.proto` 精确增量

编辑 [CommonProto.proto](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto#L863-L878)（edition `2024`；复用已有 `WarRule.RuleAvailability` 定义于 [L1867–L1872](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto#L1867-L1872)）：

```protobuf
    message BriefWarRuleInfo {
                 int32                          ruleId                              = 1 [default = 0];
        repeated Structure.LanguageText         ruleNameArray                       = 2;
                 bool                           hasFogByDefault                     = 3 [default = false];
                 WarRule.RuleAvailability       ruleAvailability                    = 4;
    }

    message NormalMapBriefData {
        // 服务端不直接储存此数据，但需要储存dataVersion；客户端会缓存此数据
        // 客户端登录时，服务端推送当前最新的dataVersion，客户端据此判断是否需要更新数据
                 NormalMapExtraData             normalMapExtraData                  = 1;
                 uint32                         dataVersion                         = 2 [default = 0];
                 int32                          playersCountUnneutral               = 3 [default = 0];
                 string                         designerName                        = 4;
        repeated Structure.LanguageText         mapNameArray                        = 5;
                 int32                          mapTagIdFlags                       = 6 [default = 0];
                 WarRule.RuleAvailability       ruleAvailability                    = 7;
                 bool                           hasDescription                      = 8 [default = false];
                 uint32                         mapModifiedTime                     = 9 [default = 0];
                 int32                          mapWidth                            = 10 [default = 0];
                 int32                          mapHeight                           = 11 [default = 0];
        repeated BriefWarRuleInfo               briefWarRuleArray                   = 12;
                 uint32                         schemaVersion                       = 13 [default = 0];
    }
```

### 4.2 `ProtoGenerator/publish.bat` 运行注意事项

- 修改 `.proto` 后运行 `d:\Project\TinyWars\TinyWarsExternals\utils\ProtoGenerator\publish.bat`（严禁手改 `src/proto/schema/`、`Twgs.Common/src/proto/accessors/` 或 `CommonProto.dll`）。
- 注意 `publish.bat` **不会**对 `index.ts` 执行 `tsc`，且若某一步异常需显式检查输出日志而非仅信退出码 `0`；完成后校验：
  - `TinyWarsClientInVite/src/proto/schema/CommonProto/Map/BriefWarRuleInfo.ts` 已生成（或在 `NormalMapBriefData/` 子目录下，以实际生成路径为准）且 `NormalMapBriefData.ts` 包含 `getBriefWarRuleArray` / `getSchemaVersion`；
  - `TinyWarsGameServerCs/Twgs.Common/src/proto/accessors/` 下对应 accessor 与 `TinyWarsExternals/serverDependencies/CsharpDll/CommonProto.dll` 已更新；
  - 执行 `git status` 检查两仓无无关生成抖动。

### 4.3 服务端 `PhMapNormalMapBriefData.cs` 与 `GrainNormalMap.cs` 零逻辑变更证明

在 [PhMapNormalMapBriefData.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/ProtoHelpers/PhMapNormalMapBriefData.cs) 中：
- 新增常量 `public const uint CurrentSchemaVersion = 1u;`。
- 在 `create(MapRawData mapRawData, NormalMapExtraData mapExtraData, uint dataVersion)` 中遍历 `mapRawData.getTemplateWarRuleArray()`：
  - 继续聚合顶层 `ruleAvailability`（tag `7`，兼容旧消费方）；
  - 对每条 `templateWarRule` 构造 `BriefWarRuleInfo`（`setRuleId(templateWarRule.getRuleId())`、`setRuleNameArray(templateWarRule.getRuleNameArray())`、`setHasFogByDefault(templateWarRule.getWarRuleCommonData()?.getHasFogByDefault() ?? false)`、若有 `availability` 则拷贝 `ruleAvailability`）并写入 `normalMapBriefData.setBriefWarRuleArray(...)`；
  - 调用 `normalMapBriefData.setSchemaVersion(PhMapNormalMapBriefData.CurrentSchemaVersion);`。

**`GrainNormalMap.cs` 零逻辑变更证明**：核查 [GrainNormalMap.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/NormalMaps/GrainNormalMap.cs#L236-L247) 可知，`updateOnBriefDataChanged()` 已统一清空 `_encodedMapBriefData` 与 `_encodedMsgNormalMapGetBriefData`、自增 `_normalMapBriefDataVersion` 并调用 `IGrainNormalMapManager(0).updateOnWarMapSearchInfoChanged(...)`；所有 `exeMm*` 变更入口均汇入此方法。由于新 `CommonProto.dll` 上线后服务重启天然清空内存缓存，下一次读取自动通过 `PhMapNormalMapBriefData.create(...)` 产出带 `briefWarRuleArray` 与 `schemaVersion = 1` 的摘要数据，无需改动 `GrainNormalMap.cs` 任何一行逻辑。

### 4.4 客户端 `schemaVersion` 双重校验与规则辅助函数

在 [NormalMapModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/normalMap/model/NormalMapModel.ts) 中新增：
- `export const BRIEF_DATA_SCHEMA_VERSION = 1;`
- `export function checkIsBriefDataSchemaCurrent(data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<NormalMapBriefData>): boolean`：判定 `(data?.getSchemaVersion() ?? 0) >= BRIEF_DATA_SCHEMA_VERSION`。
- `export function checkBriefDataHasRankedRule(briefData: NormalMapBriefData, hasFog: boolean): boolean`：
  ```ts
  return (!!briefData.getNormalMapExtraData()?.getIsEnabled())
      && (!!briefData.getRuleAvailability()?.getCanMrw())
      && briefData.getBriefWarRuleArray().some(v =>
          (!!v.getRuleAvailability()?.getCanMrw()) && (hasFog === !!v.getHasFogByDefault())
      );
  ```
- **双重校验点**（零 MySQL 迁移、零 IDB 删库，保持 IDB 版本 `9`）：
  1. `_briefDataController.isLocalFresh`：改为 `(localData, version) => (localData.getDataVersion() === version) && checkIsBriefDataSchemaCurrent(localData)`。
  2. `updateOnMsgNormalMapGetAllEnabledBriefDataVersions`：存量缓存命中条件改为 `(existingData != null) && ((existingData.getDataVersion() ?? 0) === dataVersion) && checkIsBriefDataSchemaCurrent(existingData)`；否则（包括存量 `schemaVersion = 0` 的旧缓存）入 `neededNormalMapIdList` 由分片同步拉新并覆盖写回 IDB。

> [!NOTE]
> `BriefDataResource` 开启了 `hydrateStaleLocal : true`，因此旧 `schemaVersion = 0` 记录在首次按单 ID 访问时会先以 SWR 姿态秒出基础信息，同时后台经 `fetchBatch` 静默升级到 `schemaVersion = 1`；目录同步完成后全量本地缓存即平滑升级完成。

### 4.5 5 处列表级 `getRawData()` 精确清理清单

| # | 文件与位置 | 原行为 | 新行为 |
|---|------------|--------|--------|
| 1 | [NormalMapModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/normalMap/model/NormalMapModel.ts#L142-L162) `getNormalMapIdArrayForRankedMatch(hasFog)`（调用方：[MrrBanMapPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiRankRoom/view/MrrBanMapPanel.ts#L101-L146)、[MmrBanMapPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiMatchRoom/view/MmrBanMapPanel.ts#L101-L146)） | 过滤 `canMrw` 后再全量 `await getRawData(normalMapId)` 判断 `hasFog` | 仅调用 `getBriefData(normalMapId)` + `checkBriefDataHasRankedRule(briefData, hasFog)`，彻底消除 `getRawData()` |
| 2 | [MrrPreviewMapListPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiRankRoom/view/MrrPreviewMapListPanel.ts#L219-L253) 与 [MmrPreviewMapListPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiMatchRoom/view/MmrPreviewMapListPanel.ts#L219-L253) `_createDataForListMap()` | 过滤 `canMrw` 后并发拉取全量 `MapRawData` 读取 `normalMapId`、`mapNameArray` 与 `hasFogByDefault` | 仅调用 `getBriefData(normalMapId)` + `checkBriefDataHasRankedRule(briefData, !!hasFog)`，直接读取 `briefData.getNormalMapExtraData()?.getNormalMapId()` 与 `briefData.getMapNameArray()` |
| 3 | [SpmMyWarRoomRecordPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerMode/view/SpmMyWarRoomRecordPanel.ts#L84-L100) 与 [L170–L185](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/singlePlayerMode/view/SpmMyWarRoomRecordPanel.ts#L170-L185) | `_updateComponentsForHighScore` 并发拉取 `MapRawData` 校验 `canSrw`；记录行渲染拉 `MapRawData` 取图名与规则名 | 全部改为 `getBriefData(normalMapId)`，通过 `briefData.getBriefWarRuleArray().find(v => v.getRuleId() === ruleId)` 读取 `ruleAvailability.getCanSrw()` 与 `ruleNameArray` |
| 4 | [CommonMapWarStatisticsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/view/CommonMapWarStatisticsPanel.ts#L75-L92)、[L167–L178](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/view/CommonMapWarStatisticsPanel.ts#L167-L178)、[L365–L378](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/common/view/CommonMapWarStatisticsPanel.ts#L365-L378) | `_doApplyOpenData`、`_updateLabelRule`、`getRuleIdArray` 均调用 `getRawData(normalMapId)` | 全部改为 `getBriefData(normalMapId)` + `briefData.getBriefWarRuleArray()` |
| 5 | [NormalMapModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/normalMap/model/NormalMapModel.ts#L318-L320) `getDesignerName(normalMapId)` | `(await getRawData(normalMapId))?.getDesignerName()` | `(await getBriefData(normalMapId))?.getDesignerName()`（`NormalMapBriefData` tag `4` 早已自带 `designerName`） |

---

## 5. 改造项 3：目录分片同步、缺失 ID 容错、`CachedDataAccessor` 合批与进度可观测性

### 5.1 服务端 `NmhBatchHelper.MaxBatchSizeCatalog` 与 4 条限流器解锁

- 在 [NmhBatchHelper.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/NmhBatchHelper.cs) 新增：
  ```csharp
  public const int MaxBatchSizeCatalog = 200;
  ```
- 在 [NetRequestLimiter.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs) 解锁 4 条目录限流器：

| `NetRequestLimiter` 常量 | Type ID | 原参数 | 新参数 |
|--------------------------|---------|--------|--------|
| `NrlNormalMapGetAllEnabledBriefDataVersions` | 400 | `(1d / 100d, 1d / 200d)` | **`(2, 1)`** |
| `NrlNormalMapGetBriefDataArray` | 403 | `(1d / 100d, 1d / 200d)` | **`(10, 5)`** |
| `NrlReplayGetAllInfoVersions` | 126 | `(1d / 100d, 1d / 200d)` | **`(2, 1)`** |
| `NrlReplayGetReplayInfoArray` | 125 | `(1d / 100d, 1d / 200d)` | **`(10, 5)`** |

### 5.2 服务端 `NmhNormalMapGetBriefDataArray` 与 `filterExistingMapIds`

- [IGrainNormalMapManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Interfaces/src/NormalMaps/IGrainNormalMapManager.cs) 新增：
  ```csharp
  public Task<int[]> filterExistingMapIds(int[] normalMapIdArray);
  ```
- [GrainNormalMapManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/NormalMaps/GrainNormalMapManager.cs#L277-L279) 实现（保留既有 `checkHasMaps` 供兼容）：
  ```csharp
  public Task<int[]> filterExistingMapIds(int[] normalMapIdArray) =>
      Task.FromResult(normalMapIdArray.Where(this._mapSearchInfoDict.ContainsKey).ToArray());
  ```
- [NmhNormalMapGetBriefDataArray.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/normalMap/NmhNormalMapGetBriefDataArray.cs) 改造要点：
  1. `NmhBatchHelper.validateAndDeduplicateIds(action.NormalMapIdArray, NmhBatchHelper.MaxBatchSizeCatalog)` 返回 `null`（空数组或超过 `200`）时，统一返回 **`ServerErrorCode.Common_BatchRequestInvalid_0000`**（允许请求内含重复 ID 并自动去重）。
  2. 先调用 `filterExistingMapIds(normalMapIdArray)` 过滤缺失/不存在的地图 ID，**严禁对不存在的 ID 激活幽灵 `IGrainNormalMap`**；缺失 ID 静默忽略不进回包。
  3. 通过 `NmhBatchHelper.fetchInChunksAsync(existingIds, id => clusterClient.GetGrain<IGrainNormalMap>(id).getEncodedMapBriefData())` 按 `GrainConcurrency = 16`（替代旧 `Chunk(32)`）并发拉取并封装 `ByteString.CopyFrom(v)` 返回。

### 5.3 服务端 `StoreForReplay` 批量仓库与 `NmhReplayGetReplayInfoArray`

- 在 [StoreForReplay.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForReplay.cs) 新增可测试抽象（对齐仓库既有 DB 单测模式）：
  ```csharp
  public interface IReplayInfoBatchRepository {
      Task<List<byte[]>> getEncodedReplayInfoList(int[] replayIdArray);
  }
  ```
  - 静态方法 `setBatchRepositoryForTest(IReplayInfoBatchRepository? repository)` 与 `getEncodedReplayInfoList(IReadOnlyCollection<int> replayIdArray)`。
  - 内部先去重且空集合直接返回空 `List<byte[]>`（防止生成非法 `IN ()` SQL）；SQL 执行保持 `SELECT replayBriefInfo FROM Replay WHERE replayId IN (...)` 并使用参数化或整型集合安全拼接。
- [NmhReplayGetReplayInfoArray.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/replay/NmhReplayGetReplayInfoArray.cs) 改造要点：
  1. 移除旧的 `GcWar.ReplayWar.CacheCapacity`（10000）校验与拒绝重复 ID 逻辑；改用 `NmhBatchHelper.validateAndDeduplicateIds(action.ReplayIdArray, NmhBatchHelper.MaxBatchSizeCatalog)`，空数组或 `> 200` 统一返回 **`ServerErrorCode.Common_BatchRequestInvalid_0000`**。
  2. 调用 `StoreForReplay.getEncodedReplayInfoList(replayIdArray)`，缺失 ID 自然不进回包，将结果封装入 `responseData.EncodedReplayInfoArray`。

### 5.4 客户端 Proxy 去副作用化（保留 `timeoutMs : 60_000`）

- [NormalMapProxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/normalMap/model/NormalMapProxy.ts#L65-L76)：
  ```ts
  export async function reqNormalMapGetBriefDataArray(normalMapIdArray: readonly number[]): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgNormalMapGetBriefDataArray"]>> {
      return Networks_Manager.request("MsgNormalMapGetBriefDataArray", c => {
          c.setNormalMapIdArray([...normalMapIdArray]);
      }, {
          timeoutMs : 60_000,
      });
  }
  ```
- [RwProxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwProxy.ts#L39-L50)：
  ```ts
  export async function reqReplayGetReplayInfoArray(replayIdArray: readonly number[]): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgReplayGetReplayInfoArray"]>> {
      return Networks_Manager.request("MsgReplayGetReplayInfoArray", c => {
          c.setReplayIdArray([...replayIdArray]);
      }, {
          timeoutMs : 60_000,
      });
  }
  ```
- **严格禁止**在 Proxy 内调用 `updateOnMsg*Array` 或 `Notifications_Dispatcher.dispatch(...)`（防止与 `CachedDataAccessor.onDataFetched` 双写 IDB）；同时完整保留 `timeoutMs : 60_000` 以通过 `tests/ws-rpc-manager.test.mjs:551-554` 硬守卫。

### 5.5 客户端原地只读同步进度 `ExternalStore`（不增 Registry 条目）

在 [NormalMapModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/normalMap/model/NormalMapModel.ts) 与 [RwModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwModel.ts) 各自原地导出只读进度 Store（使用 `AuxiliaryTypes_ExternalStore.createExternalStore`）：

```ts
export type CatalogSyncStatus = "idle" | "syncing" | "ready" | "error";

export interface CatalogSyncProgressSnapshot {
    readonly status         : CatalogSyncStatus;
    readonly totalCount     : number;
    readonly completedCount : number;
    readonly currentBatch   : number;
    readonly totalBatches   : number;
    readonly retryCount     : number;
    readonly lastErrorCode  : number | null;
    readonly generation     : number;
}
```

- **生命周期接入（保持 `DomainReadModelRegistry` 精确 `84` 项）**：
  - 在 `NormalMapModel.ts` 向 `registerReadResource("NormalMap_Model_NormalMapModel.EnabledNormalMapIdSetResource", "public", ...)` 传入轻包装对象：`abortPending` 同时递增 `_syncGeneration` 并清除挂起退避定时器（若状态为 `"syncing"` 则安全回落 `"idle"`）；`clearMemory` 同时调用 `_catalogSyncProgressStore.reset(true)`。
  - 在 `RwModel.ts` 对 `ReplayIdSetResource` 采用完全对称的轻包装。
  - 由此在零新增 Registry 条目、零新增 Barrel 文件的前提下，天然支持断线中止、登出取消（`public` scope 保留已落盘缓存）及 `registry.resetAllForTest()` 完整复位。
- **对外只读导出 API**：
  - `NormalMapModel`：`CatalogSyncProgressStore`（或 `getCatalogSyncProgressSnapshot` / `subscribeCatalogSyncProgress` — 推荐导出冻结只读接口 `{ getSnapshot, subscribe }`，不直接泄露 `setState` / `reset`）。
  - `RwModel`：对称导出 `{ getSnapshot, subscribe }`。

### 5.6 串行 200/批即时落盘、`0001` 退避重试与 `_syncGeneration` 代际保护

在 `NormalMapModel.updateOnMsgNormalMapGetAllEnabledBriefDataVersions` 与 `RwModel.updateOnMsgReplayGetAllInfoVersions` 内实施统一分片同步逻辑：
1. 常量：`CATALOG_SYNC_BATCH_SIZE = 200`、`CATALOG_SYNC_MAX_RETRY_COUNT = 5`、`CATALOG_SYNC_RETRY_BASE_DELAY_MS = 1000`（指数退避，可按 `baseDelay * Math.pow(2, attempt)` 并设合理上限，例如 `8000` ms，且在模块内支持单测注入延时器或仅测可控退避）。
2. 代际控制：每次进入全量目录同步时 `const myGeneration = ++_syncGeneration;`，取消上一轮未结束的同步与退避定时器；每次 `await` 返回前/后以及重试等待结束后均检查 `if (myGeneration !== _syncGeneration)` —— 若已过期立即返回（且不覆盖新代际的进度快照或 `EnabledNormalMapIdSetResource` / `ReplayIdSetResource`）。
3. 串行推进：将缺失/需升级 ID 列表按 `200` 切分为 `batches`：
   - 逐批调用 Proxy `req*Array(chunk)`；
   - 若 `!res.ok`：当且仅当错误为 `Common_RequestTooFrequent_0001`（或与 `CachedDataAccessor` 一致的可重试网络瞬态错误）且未达 `MAX_RETRY_COUNT` 时，更新进度 `retryCount` / `lastErrorCode`、等待退避后重发**当前同一批**；超过上限或遇到不可重试错误时置 `status: "error"`、记录 `lastErrorCode` 并直接返回失败 `RpcResult`（**绝不提前写入** `EnabledNormalMapIdSetResource` / `ReplayIdSetResource`）；
   - 若 `res.ok`：立即解码 `res.data` 并并行落盘当前批次（调用 `setBriefData` / `setReplayInfo` 同步写内存与 IDB），然后更新 `completedCount += chunk.length`、`currentBatch`、`retryCount: 0`、`lastErrorCode: null`，再推进下一批。
4. 全批完成后：再次校验 `myGeneration === _syncGeneration`，写入 `EnabledNormalMapIdSetResource` / `ReplayIdSetResource`，进度置为 `status: "ready"`。
5. **保留既有 `updateOnMsgNormalMapGetBriefDataArray` / `updateOnMsgReplayGetReplayInfoArray` 导出函数**（可继续供单测或外部显式应用消息调用，但 Proxy 内部不再调用它们）。

### 5.7 `BriefDataResource` / `ReplayInfoResource` 接入 `CachedDataAccessor.fetchBatch`

严格对齐 [MpwModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/model/MpwModel.ts#L102-L120) 中 `WarProgressInfoResource` 的既有模板：

- `NormalMapModel._briefDataController`：
  ```ts
  accessor : new AuxiliaryTypes_CachedDataAccessor.CachedDataAccessor<number, NormalMapBriefData>({
      maxBatchSize  : 200,
      batchWindowMs : 12,
      fetchBatch    : async (normalMapIdArray: readonly number[]) => Networks_Manager.mapRpcResult(
          await NormalMap_Model_NormalMapProxy.reqNormalMapGetBriefDataArray(normalMapIdArray),
          data => {
              const map = new Map<number, NormalMapBriefData>();
              for (const encodedData of data.getEncodedBriefDataArray()) {
                  const briefData   = NormalMapBriefData.decode(encodedData);
                  const normalMapId = briefData.getNormalMapExtraData()?.getNormalMapId();
                  if (normalMapId != null) {
                      map.set(normalMapId, briefData);
                  }
              }
              return map;
          },
      ),
      onDataFetched : (normalMapId, data) => data == null
          ? undefined
          : LocalData_Storage.StoreNormalMapBriefData.setData(normalMapId, data),
  }),
  ```
- `RwModel._replayInfoController`：对称配置 `maxBatchSize : 200`、`batchWindowMs : 12`、`fetchBatch` 调用 `ReplayWar_Model_RwProxy.reqReplayGetReplayInfoArray`、`onDataFetched` 写入 `LocalData_Storage.StoreMpmFullReplayInfo.setData(replayId, data)`。
- 注意：`data == null` 时 `onDataFetched` 不写 IDB（缺失 ID 仅在内存落 `null` 终结 pending，避免污染 IDB 或抛出空值错误）。同时保留 `isLocalFresh`（`NormalMapBriefData` 校验 `dataVersion` 与 `schemaVersion`；`ReplayInfo` 校验 `infoVersion`）与 `hydrateStaleLocal : true`。

---

## 6. 分阶段实施清单（Phase 1–4）

- **Phase 1：`TinyWarsExternals`（协议权威源与生成）**
  1. 编辑 [CommonProto.proto](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto#L863-L878) 新增 `BriefWarRuleInfo`、`briefWarRuleArray = 12`、`schemaVersion = 13`。
  2. 运行 `utils/ProtoGenerator/publish.bat`；人工核验 TS/C# 生成代码与 `CommonProto.dll` 无误。
- **Phase 2：`TinyWarsGameServerCs`（限流、摘要构造、目录分片与测试）**
  1. 更新第 3 节全部 66 个只读 Handler（`0000 → 0001`）。
  2. 更新 [NetRequestLimiter.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs)：Group C 51 条 `(2, 1) → (5, 2)` + 4 条目录限流器解锁。
  3. 更新 [PhMapNormalMapBriefData.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/ProtoHelpers/PhMapNormalMapBriefData.cs)（`CurrentSchemaVersion = 1u`、填充 `briefWarRuleArray` 与 `schemaVersion`）。
  4. 新增 `NmhBatchHelper.MaxBatchSizeCatalog = 200`；修改 `IGrainNormalMapManager` / `GrainNormalMapManager.filterExistingMapIds`、`NmhNormalMapGetBriefDataArray`、`StoreForReplay`（含 `IReplayInfoBatchRepository` / `setBatchRepositoryForTest`）、`NmhReplayGetReplayInfoArray`。
  5. 编写 `Twgs.MainServer.Tests/CatalogSyncAndReadonlyLimiterTests.cs` 并运行 `dotnet build` 与 `dotnet test`。
- **Phase 3：`TinyWarsClientInVite`（Proxy 去副作用、分片同步、合批与 5 处 `getRawData()` 清零）**
  1. [NormalMapProxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/normalMap/model/NormalMapProxy.ts) 与 [RwProxy.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwProxy.ts) 去副作用化（保留 `timeoutMs : 60_000`）。
  2. 改造 [NormalMapModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/normalMap/model/NormalMapModel.ts) 与 [RwModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwModel.ts)：`BRIEF_DATA_SCHEMA_VERSION = 1`、双重校验、合批配置、原地只读进度 `ExternalStore`（包装既有 `abortPending`/`clearMemory`）、200/批串行即时落盘 + `0001` 退避重试 + `_syncGeneration` 代际保护。
  3. 清理第 4.5 节全部 5 处列表级 `getRawData()`（`NormalMapModel`、`MrrPreviewMapListPanel`、`MmrPreviewMapListPanel`、`SpmMyWarRoomRecordPanel`、`CommonMapWarStatisticsPanel`）。
  4. 更新 [domain-read-models-m3.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-m3.test.mjs) 并新建 `tests/catalog-chunk-sync.test.mjs`。
  5. 运行 `npm run check` 与相关全量测试套件。
- **Phase 4：三仓联合 E2E 验收与收尾**
  1. 启动本地真实 MySQL、`Twgs.MainServer` 与 Vite dev server，使用 `chrome-devtools-local` MCP 执行第 7.3 节四场景 E2E 验收。
  2. 清理所有临时脚本/快照，三仓 `git status` / `git diff --stat` 复核无无关改动（不擅自 stage/commit）。

---

## 7. 自动化测试与本地真实环境 E2E 验收方案

### 7.1 服务端测试：`Twgs.MainServer.Tests/CatalogSyncAndReadonlyLimiterTests.cs`

1. **127 文件静态防回退守卫**：扫描 `Twgs.MainServer/src/netMessageHandler/` 下所有匹配 `Nmh*Get*.cs`、`Nmh*Check*.cs`、`NmhCommonLatestConfigVersion.cs` 的文件，断言总数 `>= 127`、零个含 `Common_RequestTooFrequent_0000`、全部含 `Common_RequestTooFrequent_0001`。
2. **限流参数校验**：校验 Group A（3 条）、Group B（12 条）、Group C（51 条）与 4 条目录限流器（`400`/`126`: `(2, 1)`，`403`/`125`: `(10, 5)`）参数精确匹配设计表。
3. **`PhMapNormalMapBriefData` 新字段校验**：校验 `schemaVersion == 1u`、`briefWarRuleArray` 数量/顺序/`ruleId`/`ruleNameArray`/`hasFogByDefault`/`ruleAvailability` 与源 `MapRawData` 一一对应，且顶层 `ruleAvailability` 兼容聚合正确。
4. **`NmhNormalMapGetBriefDataArray` 行为单测**：空数组与 `201` 项返回 `Common_BatchRequestInvalid_0000`；重复 ID 自动去重不报错；含不存在 ID 时只返回存在项（不激活缺失 Grain）。
5. **`NmhReplayGetReplayInfoArray` 行为单测**：通过 `StoreForReplay.setBatchRepositoryForTest` 覆盖空数组/`201` 项返回 `Common_BatchRequestInvalid_0000`、重复 ID 去重、缺失 ID 静默过滤及正常批量返回。
6. 执行命令：
   - `dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`
   - `dotnet test Twgs.MainServer.Tests/Twgs.MainServer.Tests.csproj --no-restore`

### 7.2 客户端测试

- **更新** [tests/domain-read-models-m3.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-m3.test.mjs)：
  - `makeBrief` 增加 `schemaVersion = 1`；
  - `batchPromise`（L522–L548）与 `RwModel`（L875–L1030）适配去副作用化后的 Proxy 返回值（通过 `deferred.resolve({ ok: true, data: { getEncodedBriefDataArray: ... } })` 驱动即时落盘）；
  - 保留原有内存水合零多余 IDB 写、失败不提前写入 `EnabledNormalMapIdSetResource` / `ReplayIdSetResource` 与 SWR 验证。
- **新建** `tests/catalog-chunk-sync.test.mjs`：
  1. 450 条地图/录像缺失 ID 严格拆分为 `[200, 200, 50]` 串行 3 批请求，每批返回即刻落盘 IDB，进度快照依次推进 `0 → 200 → 400 → 450`。
  2. 第 2 批遭遇 `Common_RequestTooFrequent_0001` 时退避重试同一批（不重复拉第 1 批），成功后完成第 3 批。
  3. 不可重试错误或重试耗尽时进度置为 `error` 且 `EnabledNormalMapIdSetResource` / `ReplayIdSetResource` 不被写入。
  4. 新一轮同步或 `abortPending()` 触发 `_syncGeneration` 递增，旧批次返回与旧退避定时器静默丢弃、不污染新状态。
  5. 存量 IDB `schemaVersion = 0`（即使 `dataVersion` 相等）判定为 stale 并重新拉取升级至 `schemaVersion = 1`。
  6. `BriefDataResource.load(id)` / `ReplayInfoResource.load(id)` 在 `12ms` 窗口内并发调用会合批进单次 `req*Array`，缺失 ID 不写 IDB。
  7. `registry.resetAllForTest()` 正确复位两个进度 `ExternalStore` 且 `DomainReadModelRegistry` 仍保持 `84` 项。
- **执行命令**：
  - `npm run check`
  - `node --experimental-vm-modules --test tests/catalog-chunk-sync.test.mjs tests/domain-read-models-m3.test.mjs tests/ws-rpc-manager.test.mjs tests/domain-read-models-lifecycle.test.mjs tests/internal-modules.test.mjs`

### 7.3 本地真实环境四场景 E2E 验收（`chrome-devtools-local` MCP + `Twgs.MainServer` + MySQL）

1. **场景 1（存量旧缓存平滑升级）**：在浏览器 IndexedDB（版本保持 `9`）预置 `schemaVersion = 0`、`dataVersion` 与服务端一致的旧 `NormalMapBriefData` 记录，登录触发目录同步，验证网络仅分片重拉这些旧记录且落盘后 `schemaVersion === 1`、`briefWarRuleArray` 完整非空，无删库与报错。
2. **场景 2（目录分片与限流零弹窗）**：清空 `StoreNormalMapBriefData` 与 `StoreMpmFullReplayInfo` 后冷启动登录，抓包验证 `MsgNormalMapGetBriefDataArray` / `MsgReplayGetReplayInfoArray` 均按 `<= 200` 串行发出、进度正常推进、无超时与 `0000` 弹窗。
3. **场景 3（5 处 UI 零多余 `MsgMapGetRawData`）**：打开排位/匹配禁用图面板（`MrrBanMapPanel` / `MmrBanMapPanel`）、排位/匹配地图预览列表（`MrrPreviewMapListPanel` / `MmrPreviewMapListPanel`）、单人模式高分记录（`SpmMyWarRoomRecordPanel`）与地图战绩统计（`CommonMapWarStatisticsPanel`），验证打开列表阶段零新增全量 `MsgMapGetRawData` 请求且规则名、迷雾标记与地图名显示准确。
4. **场景 4（只读热点接口连发与 `0001` 语义）**：短时连发 4 次轻量只读请求（如 `MsgCommonGetServerStatus`、`MsgLobbyGetBadgeSummary`）验证放宽至 `(5, 2)` 后不撞限流；超过桶容量时服务端返回 `Common_RequestTooFrequent_0001` 而非 `0000`。

---

## 8. 关键实现陷阱与不变量汇总

1. **`ProtoGenerator/publish.bat` 静默异常风险**：该脚本不执行 `tsc` 校验 `index.ts`，且部分子命令失败可能不立即阻断；运行后务必检查标准输出与三处生成产物时间戳/内容。
2. **`tests/ws-rpc-manager.test.mjs` 硬守卫**：`reqNormalMapGetBriefDataArray`、`reqNormalMapGetAllEnabledBriefDataVersions`、`reqReplayGetReplayInfoArray`、`reqReplayGetAllInfoVersions` 必须保留 `timeoutMs : 60_000`；全客户端 Push 监听必须保持 **`23` 文件 / `97` 唯一消息**。
3. **严禁 Proxy 与 `CachedDataAccessor` 双写 IDB**：`NormalMapProxy.reqNormalMapGetBriefDataArray` 与 `RwProxy.reqReplayGetReplayInfoArray` 去副作用化后只负责发包返回 `RpcResult`；写 IDB 唯一入口为分片同步循环（目录同步路径）与 `CachedDataAccessor.onDataFetched`（单点/合批按需路径）。
4. **`updateOnMsgMm*` 禁止手改 `briefWarRuleArray`**：现网 `NormalMapModel.ts` 中的 `updateOnMsgMmAddWarRule` / `DeleteWarRule` / `SetWarRuleName` / `SetWarRuleAvailability` 仅修改已缓存的 `MapRawData`；真正的 `NormalMapBriefData` 权威更新由服务端 `GrainNormalMap.updateOnBriefDataChanged()` 自增 `dataVersion` 并广播触发重拉，切勿在客户端手拼 `briefWarRuleArray` 造成与服务端失真。
5. **分片重试 `_syncGeneration` 代际保护**：任何 `await`（包括退避定时器 `setTimeout`）唤醒后必须重新校验 `myGeneration === _syncGeneration`；断线/登出触发 `abortPending()` 时必须立即取消挂起定时器并递增 `_syncGeneration`，防止旧请求回包覆盖新一轮登录的目录或进度状态。
6. **`StoreForReplay` SQL `IN` 去重与空数组早退**：`getEncodedReplayInfoList` 内部必须先去重；集合为空时直接返回 `[]`，禁止拼接出非法 `WHERE replayId IN ()` 语句。
7. **`DomainReadModelRegistry` 精确 `84` 项不变量**：同步进度 `ExternalStore` 必须原地挂载于 `NormalMapModel` / `RwModel` 并通过轻包装既有 `EnabledNormalMapIdSetResource` / `ReplayIdSetResource` 注册控制器接入生命周期，严禁额外调用 `register()` 破坏 [domain-read-models-lifecycle.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-lifecycle.test.mjs#L466-L475) 的 `84` 项断言。

---

## 9. Phase 4 验收结果记录（2026-12-29）

- **三仓基线提交**：
  - `TinyWarsExternals`: `9cf11aebf`（Phase 1：`CommonProto.proto` 新增 `BriefWarRuleInfo` / `briefWarRuleArray` / `schemaVersion` 并重编 `CommonProto.dll`）
  - `TinyWarsGameServerCs`: `5eb98e7d`（Phase 2：66 个只读 Handler 统一 `0001`、51 个轻量桶放宽 `(5, 2)`、4 条目录限流器解锁、`PhMapNormalMapBriefData` v1、目录 200/批容错分片与单测）
  - `TinyWarsClientInVite`: `38832f60`（Phase 3：Proxy 去副作用化保留 `timeoutMs : 60_000`、200/批串行即时落盘 + `0001` 退避重试 + `_syncGeneration` 代际保护、`fetchBatch` 12ms 合批、原地同步进度 `ExternalStore`、5 处列表级 `getRawData()` 清零与单测）
- **全量自动化回归（服务端与客户端顺序执行，零并发争抢）**：
  - **服务端**（`TinyWarsGameServerCs`）：
    - `dotnet build TinyWarsGameServerCs.sln --no-restore --disable-build-servers -m:1 --verbosity minimal`：exit `0`（`0` 警告，`0` 错误，`26.03s`）。
    - `dotnet test TinyWarsGameServerCs.sln --no-build --disable-build-servers -m:1 --verbosity minimal`：**148 / 148** 通过（`0` 失败，`0` 跳过，`9s`；通过 `--list-tests` 核验含 `CatalogSyncAndReadonlyLimiterTests` 全部 `6` 条用例）。
  - **客户端**（`TinyWarsClientInVite`）：
    - `npm run check`（`tsc --noEmit`）：exit `0`。
    - 聚焦测试（`catalog-chunk-sync.test.mjs`、`domain-read-models-m3.test.mjs`、`ws-rpc-manager.test.mjs`、`domain-read-models-lifecycle.test.mjs`、`internal-modules.test.mjs`）：**35 / 35** 通过（`0` 失败，`0` 跳过，`17.64s`；含 `84` 项 `DomainReadModelRegistry`、`23` 文件 / `97` Push 与 `timeoutMs : 60_000` 守卫）。
    - `npm test`：**845 / 845** 通过（`0` 失败，`0` 跳过，`161.64s`）。
    - `npm run testEgretCircleRef`：**7 / 7** 通过（`0` 失败，`0` 跳过，`11.42s`）。
    - `npm run build`（`tsc && vite build`）：exit `0`（`3233` 模块，`1.75s`；`index`/`board`/`legacy`/`core` 分包正常）。
    - 定向 ESLint（8 个 Phase 3 改动文件）：exit `1`，共 `91` 个存量风格问题 / `0` 警告（`SpmMyWarRoomRecordPanel.ts` 为 `0` 问题；其余为既有 `object-shorthand`、`key-spacing`、`no-useless-assignment`、`@typescript-eslint/no-unused-expressions` 提示，含 `NormalMapModel.ts:250` 与 `RwModel.ts:228` 的 `clearMemory` 对齐空格，未作越界风格修改）。
- **本地真实环境四场景 E2E 验收**（`chrome-devtools-local` MCP，复用预存 MySQL `3306`/PID `6756`、Vite `5173`/PID `34116`、调试 Chrome `9222`/PID `35712`，临时启动 `Twgs.MainServer` `DevelopmentA` `ws://127.0.0.1:4000` 加载 `303` 张正式地图；临时新建标签页 `22`，以临时游客账号 `1000028` 完成，不记录任何密码或 Token）：
  1. **场景 1（存量 `schemaVersion = 0` 缓存平滑升级，零删库）**：
     - 预存浏览器 IndexedDB `NewTinyWarsDb_Legacy`（版本 **`9`**）恰含 `303` 条真实 `schemaVersion = 0` 历史记录；首次目录同步零删库将其按 `[200, 103]` 严格串行平滑升级至 `schemaVersion = 1`（`emptyRules: 0`，`totalRules: 595`）；进度快照依次为 `syncing (0/303, 0/2) → syncing (200/303, 1/2) → ready (303/303, 2/2)`；`Replay 1` `infoVersion` 命中直接 `ready (0/0)`。
     - 将 `[0, 1, 2, 3, 4]` 定向降级为 `schemaVersion = 0`（保持 `dataVersion` 不变、清空 `briefWarRuleArray`）并整页重载后：仅发出 **1** 次 `MsgNormalMapGetBriefDataArray([0,1,2,3,4])` 返回 `5` 条（其余 `298` 条零重拉直水合）；进度 `syncing (0/5, 0/1) → ready (5/5, 1/1)`；原生 IndexedDB 读回确认版本仍为 **`9`**，5 条均恢复为 `schemaVersion = 1` 且 `ruleCount` 为 `[2, 1, 1, 2, 2]`。
  2. **场景 2（空缓存冷启动分片、边界容错与 `fetchBatch` 合批）**：
     - 清空 `NormalMapBriefData`、`MpmFullReplayInfo`、`NormalMapRawData`（保持版本 **`9`**）并整页重载冷启动：`303` 张地图按 `[200, 103]` 严格串行同步（batch 1：`9887.5 → 9889.8 ms`，batch 2：`9953.0 → 9954.5 ms`，进度 `0/303 → 200/303 → 303/303`）；`1` 条录像按 `[1]` 同步（`10009.5 → 10010.6 ms`，进度 `0/1 → 1/1`）；总耗时约 `128 ms`，`errorsInFrames: []`，零超时、零 `0000`；最终 IDB 计数 `NormalMapBriefData: 303`、`MpmFullReplayInfo: 1`、`NormalMapRawData: 0`。
     - 线上边界与容错校验：`MsgNormalMapGetBriefDataArray` 与 `MsgReplayGetReplayInfoArray` 传 `[]` 或 `201` 项均返回 `Common_BatchRequestInvalid_0000`（`18477`）；传 `[0, 0, 999999999]` 与 `[1, 1, 999999999]` 均返回 `ok: true` 且仅回 `1` 条存在项（去重且静默过滤缺失 ID）。
     - `fetchBatch` `12ms` 合批校验：清除 `[10, 11, 12]` 后并发调用 `getBriefData`（`[10, 11, 12, 999999999]`），收敛为 **1** 次 `MsgNormalMapGetBriefDataArray([10, 11, 12])`（回 `3` 条并写回 `schemaVersion = 1`，缺失 ID `999999999` 未写 IDB）；`ReplayInfoResource.load(1)` 亦通过 `MsgReplayGetReplayInfoArray` 返回。
  3. **场景 3（5 处 UI / 模型零多余 `MsgMapGetRawData`，冷 `NormalMapRawData = 0` 基线）**：
     - 路径 1（`getNormalMapIdArrayForRankedMatch(false/true)`、`MrrBanMapPanel`、`MmrBanMapPanel`）：返回 `13` 张标准 / `11` 张迷雾排位图，全程 **`0`** 次 `MsgMapGetRawData`。
     - 路径 2（`MrrPreviewMapListPanel` / `MmrPreviewMapListPanel`）：`MrrStd`（`13` 项、`0` 个 `UndefinedError`）仅对自动选中的 `#95` 发 **`1`** 次 `MsgMapGetRawData`；`MrrFog`（`11` 项、`0` 个 `UndefinedError`）仅对自动选中的 `#66` 发 **`1`** 次 `MsgMapGetRawData`；`MmrStd` / `MmrFog` 命中该单图缓存均发 **`0`** 次。
     - 路径 3（`SpmMyWarRoomRecordPanel`）：**`0`** 次 `MsgMapGetRawData`（当前游客账号 `srwArray` 为 `0` 条；另已核验启用地图中共 `52` 张含 `canSrw: true` 规则，如 `#6` rule `#0 "normal" "拯救的村庄"` 可直接经 `getBriefData()` 读取）。
     - 路径 4（`CommonMapWarStatisticsPanel` `#0`）：标题 `"Statistics #0 Regeneration"`、规则 `"#0 Standard"` 显示正确，**`0`** 次 `MsgMapGetRawData`。
     - 路径 5（`NormalMapModel.getDesignerName` `#1..#5`）：正确返回 5 位作者名，**`0`** 次 `MsgMapGetRawData`。
  4. **场景 4（只读热点桶容忍与 `0001` 语义）**：
     - Group C `MsgCommonGetServerStatus` `(5, 2)`：第 1 波 4 连发全 `ok`；紧接第 2 波 4 连发 `[ok, 0001, 0001, 0001]`（精确卡在桶容量 `5`），`any0000: false`。
     - Group A `MsgLobbyGetBadgeSummary` `(5, 2)`：第 1 波 4 连发全 `ok`；紧接第 2 波 4 连发 `[ok, 0001, 0001, 0001]`，`any0000: false`。
     - Group B `MsgCommonGetCoStatistics` `(2, 1)`：4 连发 `[ok, ok, 0001, 0001]`（精确卡在桶容量 `2`），`any0000: false`。
  - **控制台与服务端日志审计**：`list_console_messages(includePreservedMessages: true, types: ["error"])` 为 **`0`** 条错误；`window.__twErrors` 为 `[]`；服务端仅 `GrainNormalMapManager` 首次激活加载校验 303 张正式图耗时 `1.422s` 触发 1 条 Orleans 预期慢调用 Warn，零 Error / Exception。
- **清理确认**：已关闭测试标签页 `22`（保留预存标签页 `4`），停止本次启动的 `Twgs.MainServer` 守护进程（保留预存 MySQL / Vite / 调试 Chrome），未创建临时脚本或快照文件；`TinyWarsExternals` 与 `TinyWarsGameServerCs` 工作区干净，`TinyWarsClientInVite` 仅追加本验收记录；未改动根 `README.md`，未执行 `git stage` / `git commit`。
