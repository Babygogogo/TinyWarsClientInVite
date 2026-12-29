# Phase 0D-5b1：IndexedDB 增量升级框架、多标签自愈、批量事务写入与目录落盘接入设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录引入 React + Tailwind 之前 **Phase 0D-5b1**（纯前端单仓：声明式 IndexedDB 增量迁移框架且保持版本 **`9`** 不变、多标签 `onversionchange` / `onblocked` 超时与 `VersionError` 短路防卡死、全链路事务/编解码 `try/catch` 自愈与坏记录后台自动淘汰、`Store1`/`Store2` 单事务 `setDataBatch` 与 `IDBKeyRange` 前缀范围扫描及显式清理 API、`DeprecatedIndexedDbAccessor` 复用加固内核消除重复代码，以及 `NormalMapModel`/`RwModel` 200 条目录落盘接入 `setDataBatch`）的精确设计与验收方案。  
> **对齐状态**：已于 2026-12-29 完成单仓只读审计并通过 `/grill-me` 确认全部 5 项核心决策，可直接进入实施。  
> **前置假设**：Phase 0A ~ Phase 0E-3b 与 [phase0d5a-readonly-limiters-map-brief-and-catalog-chunk-sync.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0d5a-readonly-limiters-map-brief-and-catalog-chunk-sync.md)（Phase 0D-5a）均已验收通过；本文档为 `0D-5b` 拆分三份文档中的第 1 份，后续 **0D-5b2**（`Me`/`Spm`/`Campaign`/`Rlw` 私有槽位与关卡 BLOB 分片及限流解锁）与 **0D-5b3**（独立客户端错误上报通路，脱离管理员私聊）、**0D-5c**（错误码瘦身、多语言按语种拆包与 `ErrorText` 三语回退）均另立文档。

---

## 1. 背景、目标、已确认的 5 项核心决策与非目标（Goals & Non-Goals）

### 1.1 背景与目标

在进入 React + Tailwind 重构及 `0D-5b2`（私有槽位 + Campaign/Rlw 分片与可能的新增摘要 Store）之前，审计 [src/localData/](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData) 与目录同步落盘路径发现以下 **5 项结构性缺口**：

1. **升级即全删重建，缺少增量迁移框架**：[IndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L82-L92)（`Store1.initStore`，L89）与 [L232-L242](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L232-L242)（`Store2.initStore`，L239）在每次 `onupgradeneeded` 时都会无条件执行 `deleteObjectStore` 后重建；[Storage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts#L67-L90) 的回调拿不到 `oldVersion` / `newVersion` / `transaction`。未来一旦将库版本从 `9` 升至 `10`，存量用户全部 19 张缓存表将被静默清空并引发全量重新拉取。
2. **多标签升级死锁与版本错误盲重试**：[IndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L32-L63) 的 `initDatabaseOnce` 未挂载 `database.onversionchange` 与 `request.onblocked`，且未识别 `VersionError`。旧标签页不主动释放连接会让新标签页永久卡死在 `AppCore.bootstrap()`；旧标签被其他标签升版关闭后还会盲目触发 `onclose` 自动重连并连撞 3 次错误。
3. **事务与编解码异常无兜底，坏记录可导致 Promise 永久挂起**：`Store1` / `Store2` 在 `request.onsuccess` 内直接调用 `this._decode(...)` 而无 `try/catch`（[L109-L114](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L109-L114)、[L137-L148](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L137-L148)、[L263-L268](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L263-L268)、[L293-L302](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L293-L302)、[L330-L339](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L330-L339)），同步 `transaction()`、`put()`、`delete()`、`this._encode()` 也缺乏 `try/catch` 与 `QuotaExceededError` 告警。单条本地 Gzip/Protobuf 损坏会导致外部 `await getData()` / `await getAllDataDict()` 永远不 settle。
4. **缺少单事务批写、前缀范围扫描与运维清理能力**：`Store1`/`Store2` 仅有单条 `setData`，导致 `0D-5a` 目录同步每批 200 条通过 `Promise.all(...setData)` 触发 **200 个独立 `readwrite` 事务**（[NormalMapModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/normalMap/model/NormalMapModel.ts#L471-L481)、[RwModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwModel.ts#L443-L452)）；`Store2.getAllDataDictForKey1`（[L305-L342](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L305-L342)）直接调用 `objectStore.getAll()` 扫全表后再按 `key1` 过滤；同时缺少 `clearMemoryCache()` / `clearStore()` / `deleteForKey1()`。
5. **新旧 Accessor 存在约 400 行重复代码且旧库无防阻塞保护**：[DeprecatedIndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/DeprecatedIndexedDbAccessor.ts)（410 行）仍支撑 [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L203-L206) 冷启动并行初始化和 [UserLoginBackgroundPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserLoginBackgroundPanel.ts#L84-L98) 的老玩家地图缓存导出弹窗；与 `IndexedDbAccessor.ts` 几乎完全复制，且同样缺少 `onblocked` 超时、`onversionchange` 与坏记录自愈。

### 1.2 已确认的 5 项核心决策（2026-12-29）

| # | 议题 | 已选方案 | 核心决定 |
|---|------|----------|----------|
| 1 | 增量迁移框架与当前 IDB 版本号策略 | **方案 A：保持版本 9 + 声明式增量迁移框架** | 维持 [LocalData_Utils.getNewDatabaseVersion()](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Utils.ts#L15-L17) === **`9`** 不变（存量用户零空升版抖动，保持 [roguelike-m4-sync.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/roguelike-m4-sync.test.mjs#L215) 断言不变）；`Store1`/`Store2.initStore` 移除 `deleteObjectStore` 改为幂等 `if (!contains) createObjectStore`；`onUpgradeNeeded` 透传 `{ oldVersion, newVersion, transaction }` 并提供 `applySchemaUpgrade(database, context, { stores, migrations })` 按 `toVersion` 升序执行声明式迁移步骤；首次升版 `v10` 留给 `0D-5b2` 或后续真正新增 Store 时触发。 |
| 2 | 多标签生命周期与坏数据/事务异常自愈策略 | **方案 A：多标签防卡死 + 全链路 `try/catch` 降级 + 坏记录跳过并后台自清脏键** | ① `database.onversionchange`：打 `Logger.warn`、置 `isClosedByVersionChange = true`、先清空 `currentDatabase` 再 `try { database.close(); } catch {}`，阻止 `onclose` 盲目自动重连撞 `VersionError`，降级为纯内存/网络模式；② `request.onblocked`：打 `Logger.warn` 并启动单次超时定时器（默认 `5_000ms`），超时前完成则清理；超时即 settle 脱离（晚到的 `onsuccess` 立即 `close()` 防泄漏）且**不再重试 3 次**，保证 `AppCore.bootstrap()` 最长阻塞 ≤ 5s；③ `VersionError`（`error?.name === "VersionError"`）立即短路停止重试并降级；④ 全链路 `transaction()` / `_encode()` / `_decode()` / `put()` / `delete()` 包 `try/catch` + `Logger.warn`（含 `QuotaExceededError`）；⑤ 单条 `_decode` 失败时跳过（`getData` 返回并缓写 `null`，`getAllDataDict` / `getAllDataDictForKey1` 跳过且不影响其他有效记录），并触发后台尽力 `delete` 脏键（独立 `readwrite` 事务，失败仅告警不阻断读返回）。 |
| 3 | `Store1`/`Store2` 性能与缓存运维增强范围 | **方案 A：新增 `setDataBatch` + `Store2` 前缀范围扫描 + 显式清理 API，保持现有 `_cache` 语义** | ① `Store1.setDataBatch(entries)` 与 `Store2.setDataBatch(entries)`：事务外预编码（单条编码失败 `Logger.warn` 跳过，其余照常写入），空操作短路；开启**单个 `readwrite` 事务**提交全部 `put`/`delete`，仅在 `tx.oncomplete` 后按末次写入胜出顺序原子更新 `_cache`；`tx.onerror`/`tx.onabort` 仅 `Logger.warn` 且不污染 `_cache`；② `Store2.getAllDataDictForKey1(key1)`：若存在 `IDBKeyRange.bound`，改用 `objectStore.getAll(IDBKeyRange.bound([key1, -Infinity], [key1, Infinity]))` 前缀范围扫描并保留 `if (storeData.key1 !== key1) continue;` 纵深防御，无 `IDBKeyRange` 时自动回退 `objectStore.getAll()`；③ 补齐 `clearMemoryCache()`、`clearStore()` 与 `Store2.deleteForKey1(key1)`；④ 保持现有 `_cache` 与 `_hasCalledGetAllData` 契约不变（不引入隐式 LRU）。 |
| 4 | 旧库 `DeprecatedStorage` / `DeprecatedIndexedDbAccessor` 处置策略 | **方案 A：保留旧库导出功能，新旧 Accessor 复用同一套加固内核（保持双连接物理隔离）** | 保留 `DeprecatedStorage.ts`（`TinyWarsDb_*` v5，3 表）及 `UserLoginBackgroundPanel.ts` 的老玩家地图缓存导出弹窗（零改动旧面板与 `.exml`）；在 `IndexedDbAccessor.ts` 内导出工厂 `createIndexedDbAccessor(config)`，并在 [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L397-L401) 中将 `LocalData_IndexedDbAccessor` + `LocalData_Storage` 调至 `LocalData_DeprecatedIndexedDbAccessor` + `LocalData_DeprecatedStorage` 之前（零新增 Barrel 模块、零 TDZ）；`DeprecatedIndexedDbAccessor.ts` 瘦身为约 20–30 行薄包装并维持物理双连接严格隔离，消除约 400 行重复代码。 |
| 5 | 业务模型 `setDataBatch` 接入与验收边界 | **方案 B：文档 1 一并将 `NormalMapModel` / `RwModel` 200 条目录落盘切到 `setDataBatch`（同步调整测试 mock）** | `NormalMapModel.updateOnMsgNormalMapGetBriefDataArray` 与 `RwModel.updateOnMsgReplayGetReplayInfoArray` 改造为：先解码收集本批全部有效 `[id, decoded]` → 同步调 `_controller.setData(id, decoded, { persist : false })` 水合内存并解决在途 load → 再 `await Store.setDataBatch(entries)`（外包 `try/catch` + `Logger.warn` 对齐 `ReadResource._persistLocal` 语义），将 200 条目录落盘降为 **1 次事务**；保持 `CachedDataAccessor.onDataFetched` 与 `ReadResource.ts` 零改动；同步更新 [catalog-chunk-sync.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/catalog-chunk-sync.test.mjs) 与 [domain-read-models-m3.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-m3.test.mjs) 的 `createMemoryStore1()` 增加 `setDataBatch` mock 与批量写入断言；完成 [indexed-db-accessors.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/indexed-db-accessors.test.mjs) 专项单测与真实 Chrome 原生 IndexedDB 四场景 E2E 验收。 |

### 1.3 显式非目标（Non-Goals）

以下事项均不属于 `0D-5b1`，**施工时严禁顺手改动**：
- 不升级数据库版本（`LocalData_Utils.getNewDatabaseVersion()` 保持 **`9`**，旧库版本保持 **`5`**）。
- 不改动 [UserLoginBackgroundPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserLoginBackgroundPanel.ts) 旧缓存导出逻辑、任何 `.exml` 皮肤或 `src/assets/resource/AllSkins.json`。
- 不改动 [ReadResource.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/auxiliaryTypes/ReadResource.ts)、`CachedDataAccessor.ts` 或 `CachedDataAccessor.onDataFetched` 的单条按需写入路径。
- 不改动 `DomainReadModelRegistry`（严格保持 **`84`** 项断言）。
- 不涉及 **0D-5b2**（`Me`/`Spm`/`Campaign`/`Rlw` 私有槽位与关卡 BLOB 分片及限流解锁）、**0D-5b3**（独立客户端错误上报）、**0D-5c**（错误码瘦身与多语言拆包）。
- 不改动 `CommonProto.proto`、`TinyWarsGameServerCs`、`TinyWarsExternals`；不新增 Barrel 模块；不安装 React / Tailwind / 任何新 npm 依赖；不引入 `maxMemoryEntries` 隐式 LRU。
- 不修改任何仓库根 `README.md`；未获明确指令时不执行 `git stage` / `git commit`。

---

## 2. 现状全量审计表、既有守卫预警与目标架构图

### 2.1 受影响文件精确审计表（纯前端单仓 `TinyWarsClientInVite`）

| 文件路径 | 改动性质 | 现存状况与精确行号 | 0D-5b1 处置方案 |
|----------|----------|--------------------|-----------------|
| [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L397-L401) | 修改 | L397 `Utils`、L398 `DeprecatedIndexedDbAccessor`、L399 `DeprecatedStorage`、L400 `IndexedDbAccessor`、L401 `Storage` | 将 `IndexedDbAccessor`、`Storage` 移至 `DeprecatedIndexedDbAccessor`、`DeprecatedStorage` 之前（`Utils` → `IndexedDbAccessor` → `Storage` → `DeprecatedIndexedDbAccessor` → `DeprecatedStorage`），零新增 Barrel、零 TDZ |
| [src/localData/IndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts) | 重构 | 421 行：L89/L239 无条件 `deleteObjectStore`；无 `onversionchange`/`onblocked`/`VersionError`；无 `try/catch`；L322 `getAll()` 全表扫；无 `setDataBatch`/清理 API | 抽取 `createIndexedDbAccessor(config)` 加固内核与 `applySchemaUpgrade`；实现多标签状态机、全链路异常自愈与坏键自清、`Store1`/`Store2` 批写/范围扫描/清理 API；重导出默认新库实例（`initDatabase`、`Store1`、`Store2`、`resetForTest`、`getConnectionState`） |
| [src/localData/DeprecatedIndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/DeprecatedIndexedDbAccessor.ts) | 重构 | 410 行：与 `IndexedDbAccessor.ts` 几乎全量重复 | 瘦身为约 20–30 行薄包装，独立调用 `createIndexedDbAccessor`（连接 `LocalData_Utils.getOldDatabaseName()` v5、`logPrefix: "Deprecated IndexedDB"`），物理隔离双连接并重导出 `initDatabase`、`Store1`、`Store2`、`resetForTest`、`getConnectionState` |
| [src/localData/Storage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts#L67-L90) | 修改 | L67–L90 `init()` 逐一调 19 个 `Store*.initStore(database)` | 声明 `STORAGE_SCHEMA: IndexedDbSchemaDefinition`（19 张表 + `migrations: []`），`init()` 改调 `applySchemaUpgrade(database, context, STORAGE_SCHEMA)` |
| [src/localData/DeprecatedStorage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/DeprecatedStorage.ts#L11-L18) | 修改 | L11–L18 `init()` 逐一调 3 个 `Store*.initStore(database)` | 声明 `DEPRECATED_STORAGE_SCHEMA`（3 张表 + `migrations: []`），`init()` 改调 `applySchemaUpgrade(database, context, DEPRECATED_STORAGE_SCHEMA)` |
| [src/normalMap/model/NormalMapModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/normalMap/model/NormalMapModel.ts#L471-L481) | 修改 | `updateOnMsgNormalMapGetBriefDataArray` 使用 `Promise.all(promiseArray)` 逐条调 `setBriefData`（200 事务） | 先解码收集 `entries` → 逐项 `_briefDataController.setData(id, briefData, { persist : false })` → `if (entries.length > 0)` 包 `try { await LocalData_Storage.StoreNormalMapBriefData.setDataBatch(entries); } catch (error) { Logger.warn(...); }` |
| [src/replayWar/model/RwModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwModel.ts#L443-L452) | 修改 | `updateOnMsgReplayGetReplayInfoArray` 使用 `Promise.all(promiseArray)` 逐条调 `setReplayInfo`（200 事务） | 同上，先解码水合内存，再单事务调用 `StoreMpmFullReplayInfo.setDataBatch(entries)` |
| [tests/indexed-db-accessors.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/indexed-db-accessors.test.mjs) | 扩展 | 491 行：`createDatabase` 未模拟 `tx.oncomplete/onerror/onabort`、`clear()`、`IDBKeyRange` 与 `onversionchange`/`onblocked` | 升级 mock（兼容既有全部用例），新增 10+ 项覆盖增量迁移、多标签、`VersionError`、阻塞超时、坏记录自清、批写事务、`IDBKeyRange` 范围扫描与清理 API 的专项单测 |
| [tests/catalog-chunk-sync.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/catalog-chunk-sync.test.mjs#L60-L237) | 修改 | `createMemoryStore1()`（L60–L78）与 `savedBrief`/`savedReplay`（L127–L147、L231–L237）未桩 `setDataBatch` | 补齐 `setDataBatch` mock 与 `batchWrites` 记录，并在 `cleanup()` 恢复原 `setDataBatch`，新增分片批写事务次数断言 |
| [tests/domain-read-models-m3.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-m3.test.mjs#L32-L53) | 修改 | `createMemoryStore1()` 未桩 `setDataBatch` | 补齐 `setDataBatch` mock（同步递增 `writeCalls` 并写入 `map`），适配批量落盘 |
| [src/localData/Utils.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Utils.ts) | **只读核验（零改动）** | `getNewDatabaseVersion()` 返回 `9` | 保持不变 |
| [src/appSessions/AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L203-L206) | **只读核验（零改动）** | `Promise.all([LocalData_Storage.init(), LocalData_DeprecatedStorage.init()])` | 保持不变（新旧双库独立连接均自动获加固保护） |
| [src/users/views/UserLoginBackgroundPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/views/UserLoginBackgroundPanel.ts#L84-L98) | **只读核验（零改动）** | 老玩家地图缓存导出弹窗调用 `LocalData_DeprecatedStorage` | 保持不变 |
| [tests/roguelike-m4-sync.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/roguelike-m4-sync.test.mjs#L215) | **只读核验（零改动）** | 硬断言 `getNewDatabaseVersion() === 9` | 保持通过 |
| [tests/board-view-transform-storage.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/board-view-transform-storage.test.mjs) | **只读核验（零改动）** | 引用 `LocalData_IndexedDbAccessor` / `StoreSpm` | 保持通过 |
| [tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs#L60) | **只读核验（零改动）** | `BOUNDARY_PREFIXES` 包含 `'src/localData/'` | 自动守卫 `src/localData/` 零 Egret/UI 依赖 |

### 2.2 既有守卫预警

1. **[tests/roguelike-m4-sync.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/roguelike-m4-sync.test.mjs#L215)**：硬断言 `internal.LocalData_Utils.getNewDatabaseVersion() === 9`。本单严格维持版本 `9`。
2. **[tests/indexed-db-accessors.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/indexed-db-accessors.test.mjs#L106-L107)** 与 **[L315-L316](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/indexed-db-accessors.test.mjs#L315-L316)**：硬断言 `Store1`/`Store2` 实例上**不得存在** `'_database' in store` 或 `'setDatabase' in store` 属性。新内核必须继续通过闭包访问 `currentDatabase`（不可挂在实例字段上）。
3. **[tests/indexed-db-accessors.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/indexed-db-accessors.test.mjs#L97-L100)** 与 **[L307-L308](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/indexed-db-accessors.test.mjs#L307-L308)**：精确断言告警文案：
   - `${logPrefix} failed to init (attempt ${index + 1}/3).`（第二参数为原始 error）；
   - 包含 `'closed unexpectedly'` 的日志恰好出现 1 次。
   - **禁止改动上述既有日志前缀与格式**。
4. **[tests/indexed-db-accessors.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/indexed-db-accessors.test.mjs#L39)** 与 **[L168-L176](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/indexed-db-accessors.test.mjs#L168-L176)**：精确断言旧库 `3` 张表、新库 `19` 张表、且 `newConnection.database !== oldConnection.database`（物理双连接隔离）。
5. **[tests/infra-egret-boundary.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/infra-egret-boundary.test.mjs#L60)**：`src/localData/` 位于 `BOUNDARY_PREFIXES`，严禁引用任何 `Egret_*`、`Stages_*`、`Ui_*`、`GamePanels_*`。
6. **[tests/domain-read-models-lifecycle.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-lifecycle.test.mjs#L466-L475)** 与 **[L928](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-lifecycle.test.mjs#L928)**：硬断言 `DomainReadModelRegistry` 精确为 **`84`** 项。本单零新增注册。

### 2.3 目标架构图与多标签/坏记录自愈时序图

```mermaid
flowchart TD
    subgraph App["应用层 (Core)"]
        AC["AppCore.bootstrap()"]
        NM["NormalMapModel (200/批 setDataBatch)"]
        RW["RwModel (200/批 setDataBatch)"]
        ULB["UserLoginBackgroundPanel (旧缓存导出)"]
    end

    subgraph StorageLayer["Storage 层"]
        ST["LocalData_Storage (STORAGE_SCHEMA: 19 表, v9)"]
        DST["LocalData_DeprecatedStorage (DEPRECATED_STORAGE_SCHEMA: 3 表, v5)"]
    end

    subgraph Kernel["加固内核 (src/localData/IndexedDbAccessor.ts)"]
        FACTORY["createIndexedDbAccessor(config)"]
        UPGRADE["applySchemaUpgrade(db, ctx, schema)"]
        CUR["默认新库实例 (NewTinyWarsDb_*, v9)"]
        DEP["DeprecatedIndexedDbAccessor 薄包装 (TinyWarsDb_*, v5)"]
    end

    subgraph IDB["浏览器原生 IndexedDB"]
        DBNEW["NewTinyWarsDb_* (连接 A)"]
        DBOLD["TinyWarsDb_* (连接 B)"]
    end

    AC --> ST
    AC --> DST
    NM --> ST
    RW --> ST
    ULB --> DST
    ST --> UPGRADE
    DST --> UPGRADE
    ST --> CUR
    DST --> DEP
    CUR --> FACTORY
    DEP --> FACTORY
    CUR --> DBNEW
    DEP --> DBOLD
```

```mermaid
sequenceDiagram
    autonumber
    participant Tab1 as "标签页 1 (旧连接 v9)"
    participant IDB as "浏览器 IndexedDB"
    participant Tab2 as "标签页 2 (请求升版 v10)"
    participant Store as "Store1 / Store2"

    Note over Tab1,Tab2: 场景 A：多标签升版 (onversionchange + onblocked)
    Tab2->>IDB: open(dbName, 10)
    IDB-->>Tab1: database.onversionchange
    Tab1->>Tab1: 标记 isClosedByVersionChange = true<br/>置 currentDatabase = null + state = closedByVersionChange
    Tab1->>IDB: try { database.close(); } catch {}
    Note over Tab1: onclose 检测到主动让位，不再盲目自动重连撞 VersionError
    IDB-->>Tab2: onupgradeneeded (oldVersion=9, newVersion=10)
    Tab2->>Tab2: applySchemaUpgrade() (仅执行 >9 && <=10 的 migration + 幂等建新表)
    IDB-->>Tab2: onsuccess (无卡死，9 的 19 张表数据 100% 保留)

    Note over Tab1,Store: 场景 B：若旧标签未关闭导致 onblocked
    Tab2->>IDB: open(dbName, 10)
    IDB-->>Tab2: request.onblocked
    Tab2->>Tab2: 启动 5000ms 单次阻塞超时定时器
    alt 超时前进入 onupgradeneeded / onsuccess
        Tab2->>Tab2: 清除定时器，继续正常流程
    else 5000ms 超时
        Tab2->>Tab2: settled = true, state = degraded<br/>不重试 3 次，AppCore.bootstrap() 顺利放行
        IDB-->>Tab2: (若晚到 onsuccess) 立即 database.close() 防连接泄漏
    end

    Note over Store,IDB: 场景 C：单条损坏记录自清
    Store->>IDB: get(key) / getAll()
    IDB-->>Store: 返回损坏的 EncodedValue
    Store->>Store: try { _decode(val) } catch -> Logger.warn + 跳过 (getData 返 null 并缓写 null)
    Store-->>IDB: 后台独立 readwrite 事务 delete(corruptedKey) (失败仅 warn，不阻断读返回)
```

---

## 3. 改造项 1：声明式增量迁移框架与新旧 Accessor 共享内核

### 3.1 `src/localData/IndexedDbAccessor.ts` 精确类型定义

```ts
export interface IndexedDbUpgradeContext {
    readonly oldVersion  : number;
    readonly newVersion  : number | null;
    readonly transaction : IDBTransaction | null;
}

export type IndexedDbUpgradeCallback = (
    database : IDBDatabase,
    context  : IndexedDbUpgradeContext,
) => void;

export interface IndexedDbMigrationStep {
    readonly toVersion : number;
    readonly migrate   : (database: IDBDatabase, context: IndexedDbUpgradeContext) => void;
}

export interface IndexedDbSchemaDefinition {
    readonly stores      : ReadonlyArray<{ readonly initStore: (database: IDBDatabase) => void }>;
    readonly migrations? : ReadonlyArray<IndexedDbMigrationStep>;
}

export type IndexedDbConnectionState =
    | "idle"
    | "connecting"
    | "open"
    | "blocked"
    | "closedByVersionChange"
    | "versionError"
    | "degraded";

export interface IndexedDbAccessorConfig {
    readonly getDatabaseName     : () => string;
    readonly getDatabaseVersion  : () => number;
    readonly logPrefix           : string;
    readonly maxInitAttempts?    : number;
    readonly blockedTimeoutMs?   : number;
}

export interface IndexedDbStoreOptions<ValueType, EncodedValueType> {
    readonly storeName : string;
    readonly encode    : (data: ValueType) => EncodedValueType;
    readonly decode    : (data: EncodedValueType) => ValueType;
}

export interface IndexedDbAccessorInstance {
    readonly initDatabase       : (onUpgradeNeeded: IndexedDbUpgradeCallback) => Promise<void>;
    readonly getConnectionState : () => IndexedDbConnectionState;
    readonly resetForTest       : () => void;
    readonly Store1             : new <KeyType extends string | number, ValueType, EncodedValueType>(
        options: IndexedDbStoreOptions<ValueType, EncodedValueType>,
    ) => IndexedDbStore1<KeyType, ValueType, EncodedValueType>;
    readonly Store2             : new <ValueType, EncodedValueType>(
        options: IndexedDbStoreOptions<ValueType, EncodedValueType>,
    ) => IndexedDbStore2<ValueType, EncodedValueType>;
}
```

### 3.2 `applySchemaUpgrade` 精确算法

```ts
export function applySchemaUpgrade(
    database : IDBDatabase,
    context  : IndexedDbUpgradeContext,
    schema   : IndexedDbSchemaDefinition,
): void {
    const targetVersion = context.newVersion ?? database.version;
    const migrations    = schema.migrations ?? [];
    const seenVersions  = new Set<number>();

    for (const step of migrations) {
        if ((!Number.isInteger(step.toVersion)) || (step.toVersion <= 0)) {
            throw new Error(`IndexedDB migration toVersion must be a positive integer: ${step.toVersion}`);
        }
        if (seenVersions.has(step.toVersion)) {
            throw new Error(`Duplicate IndexedDB migration step for version ${step.toVersion}`);
        }
        seenVersions.add(step.toVersion);
    }

    const pendingSteps = migrations
        .filter(step => (step.toVersion > context.oldVersion) && (step.toVersion <= targetVersion))
        .sort((a, b) => a.toVersion - b.toVersion);

    for (const step of pendingSteps) {
        step.migrate(database, context);
    }

    for (const store of schema.stores) {
        store.initStore(database);
    }
}
```

**核心不变量**：
- `Store1.initStore(database)` 与 `Store2.initStore(database)` **彻底删除 `deleteObjectStore`**：仅在 `!database.objectStoreNames.contains(this._storeName)` 时调用 `database.createObjectStore(...)`。
- 若未来某版本需要定向清空已改编码的旧表或删除废弃表，**唯一合法入口**是在对应 `Storage.ts` 的 `migrations` 中显式声明 `{ toVersion: 10, migrate: (db, ctx) => { ... } }`。
- `onUpgradeNeeded` 构造 `context` 时兼容最小 mock（`event` 为 `undefined` 时）：
  - `oldVersion = (typeof event?.oldVersion === "number") ? event.oldVersion : 0`
  - `newVersion = (typeof event?.newVersion === "number") ? event.newVersion : targetVersion`
  - `transaction = request.transaction ?? null`
- 既有 1 参回调 `(database) => void` 在 JavaScript/TypeScript 中天然兼容 2 参 `IndexedDbUpgradeCallback`。

### 3.3 `src/internal.ts` 顺序调整与 `DeprecatedIndexedDbAccessor.ts` 薄包装

1. **[src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L397-L401)** 精确调整为：
   ```ts
   export * as LocalData_Utils from "./localData/Utils.ts";
   export * as LocalData_IndexedDbAccessor from "./localData/IndexedDbAccessor.ts";
   export * as LocalData_Storage from "./localData/Storage.ts";
   export * as LocalData_DeprecatedIndexedDbAccessor from "./localData/DeprecatedIndexedDbAccessor.ts";
   export * as LocalData_DeprecatedStorage from "./localData/DeprecatedStorage.ts";
   ```
   > **TDZ 核验**：`LocalData_IndexedDbAccessor` 仅依赖 `LocalData_Utils` 与 `Logger`（早已在前面导出）；`LocalData_DeprecatedIndexedDbAccessor` 仅依赖 `LocalData_IndexedDbAccessor` 与 `LocalData_Utils`；两者均位于新库之后，零循环求值。

2. **[src/localData/DeprecatedIndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/DeprecatedIndexedDbAccessor.ts)** 瘦身为约 20 行薄包装：
   ```ts
   import {
       LocalData_IndexedDbAccessor,
       LocalData_Utils,
   } from "../internal.ts";

   const DEPRECATED_DATABASE_VERSION = 5;

   const _accessor = LocalData_IndexedDbAccessor.createIndexedDbAccessor({
       getDatabaseName    : LocalData_Utils.getOldDatabaseName,
       getDatabaseVersion : () => DEPRECATED_DATABASE_VERSION,
       logPrefix          : "Deprecated IndexedDB",
   });

   export const initDatabase       = _accessor.initDatabase;
   export const getConnectionState = _accessor.getConnectionState;
   export const resetForTest       = _accessor.resetForTest;
   export const Store1             = _accessor.Store1;
   export const Store2             = _accessor.Store2;
   ```

3. **[src/localData/Storage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts#L67-L90)** 与 **[src/localData/DeprecatedStorage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/DeprecatedStorage.ts#L11-L18)**：
   - 分别定义 `STORAGE_SCHEMA`（全部 19 张 `Store*`，`migrations: []`）与 `DEPRECATED_STORAGE_SCHEMA`（3 张 `Store*`，`migrations: []`）；
   - 注意：因为 `const STORAGE_SCHEMA` 引用了文件底部声明的 `const Store*`，应在 `init()` 函数内部懒构造或将其声明放在所有 `export const Store*` 之后（**防止模块顶层 TDZ**）；
   - `init()` 调用 `initDatabase((database, context) => { Logger.warn(...); LocalData_IndexedDbAccessor.applySchemaUpgrade(database, context, getStorageSchema()); })`。

---

## 4. 改造项 2：多标签生命周期与坏数据/事务异常自愈

### 4.1 连接状态机与防卡死常量

- `DEFAULT_MAX_INIT_ATTEMPTS = 3`
- `DEFAULT_BLOCKED_TIMEOUT_MS = 5_000`
- 状态流转：
  - 初始 `idle` → 发起 `open()` 进入 `connecting`；
  - `request.onblocked` → 进入 `blocked`，打 `Logger.warn(`${logPrefix} open blocked by another tab/connection. Waiting up to ${blockedTimeoutMs}ms.`)`，启动单次 `setTimeout`（使用 `typeof globalThis.setTimeout === "function"`，并支持在 `request.onupgradeneeded`/`onsuccess`/`onerror` 抵达时立即 `clearTimeout`）；
  - 若阻塞超时先到 → 置 `settled = true`、`connectionState = "degraded"`，标记本次 open 已超时脱离，抛出内部非重试信号（`NonRetryableOpenError`）使 `initDatabaseWithRetries` **立即终止（不重试 3 次）**并 resolve；若此后晚到的 `request.onsuccess` 抵达，必须立刻 `try { request.result?.close?.(); } catch {}` 防止连接泄漏；
  - `open()` 抛出或 `request.onerror` 的错误满足 `error?.name === "VersionError"` → 置 `connectionState = "versionError"`，记录原格式失败日志后**立即短路停止重试**；
  - `request.onsuccess`（未 settled 且 `generation === _resetGeneration`）→ 绑定 `database.onversionchange` 与 `database.onclose`，置 `currentDatabase = database`、`connectionState = "open"`，打 `Logger.warn(`${logPrefix} init successfully.`)`；
  - `database.onversionchange` → 若 `currentDatabase !== database` 则忽略；否则打 `Logger.warn(`${logPrefix} version change detected. Closing connection to unblock upgrade.`)`，置 `isClosedByVersionChange = true`、`currentDatabase = null`、`connectionState = "closedByVersionChange"`，再 `try { database.close(); } catch {}`；
  - `database.onclose` → 若 `currentDatabase !== database`（包括已被 `onversionchange` 或 `resetForTest` 置空）则忽略；否则置 `currentDatabase = null`、`connectionState = "idle"`，打 `Logger.warn(`${logPrefix} connection closed unexpectedly. Reconnecting.`)`，自动调用 `initDatabase(onUpgradeNeeded)`（保留既有重连语义）；
  - `initDatabase` 在 `maxInitAttempts` 耗尽后若仍未成功（且非 `versionError`），置 `connectionState = "degraded"`；
  - `resetForTest()`：递增 `_resetGeneration`、清空阻塞定时器、清空并 `try { currentDatabase.close(); } catch {}`、重置 `databaseInitialization = null` 与 `connectionState = "idle"`。

> **关于 `initDatabase` 处于 `closedByVersionChange` / `versionError` 后的行为**：本页面已落后于其他标签页的 DB 版本，再次调用 `initDatabase` 应直接返回 `Promise.resolve()`（不反复打开撞 `VersionError`），直至用户刷新页面；若处于 `open` 则直接复用；若 `databaseInitialization != null` 则严格复用 pending Promise。

> **关于 `globalThis.window?.indexedDB` 与 `typeof setTimeout` 兼容**：打开数据库时通过 `const idb = (typeof window !== "undefined" ? window.indexedDB : undefined) ?? globalThis.indexedDB;` 获取；缺失时直接 `Logger.warn` 并置 `connectionState = "degraded"` 后 `return`，绝不抛未捕获异常。

### 4.2 全链路异常自愈与坏记录后台自清

1. **事务创建保护**：封装 `_openTransaction(storeName, mode)`：若 `currentDatabase == null` 返回 `null`；否则 `try { return currentDatabase.transaction(storeName, mode); } catch (error) { Logger.warn(..., error); return null; }`，同时注意兼容只实现 `objectStore()`、不实现 `oncomplete/onerror/onabort` 的极简测试 mock。
2. **编解码保护**：
   - **解码失败**（`try { this._decode(rawValue); } catch (error)`）：
     - 打 `Logger.warn(`${logPrefix} [${this._storeName}] failed to decode record; evicting corrupted entry.`, error)`；
     - `getData`：缓写 `null` 至 `_cache`、resolve `null`；
     - `getAllDataDict` / `getAllDataDictForKey1`：跳过该条继续解码其余有效记录，不阻断也不污染 `_cache` 与返回 Map；
     - 同时触发后台 `_evictCorruptedKeys([key])`（开启独立 `readwrite` 事务调用 `store.delete(...)`，失败仅 `Logger.warn`，绝不阻塞当前读请求或向上抛异常）。
   - **编码失败**（`try { this._encode(value); } catch (error)`）：
     - `setData`：打 `Logger.warn` 并 resolve（不写入脏数据、不更新 `_cache`）；
     - `setDataBatch`：在事务外逐项预编码，单条编码失败仅 `Logger.warn` 并跳过该项，其余有效条目继续进单事务提交。
3. **写失败与配额告警**：`put()` / `delete()` / `clear()` 抛同步异常或触发 `request.onerror` / `tx.onerror` / `tx.onabort` 时，统一打 `Logger.warn`（识别 `error?.name === "QuotaExceededError"` 附带 `"storage quota exceeded"` 诊断文本），**绝不更新 `_cache`、绝不 reject Promise**。
4. **单条 `setData` 同步兼容提醒**：注意既有测试 `createDatabase` 的 mock 在 `put()`/`delete()` 的 `request.onsuccess` 中 resolve（并不一定模拟 `tx.oncomplete`）。因此：
   - 单条 `setData` 可继续在 `request.onsuccess` 更新 `_cache` 并 resolve（兼容既有 mock，同时监听 `request.onerror` 与 `try/catch`）；
   - 新增的 `setDataBatch`、`clearStore`、`deleteForKey1` 在 `tx` 上支持 `oncomplete/onerror/onabort`；若检测到事务对象不支持事件（`!("oncomplete" in tx)` 仅用于极简 mock 的情况？**不**，建议在单测升级 `createDatabase` 真实模拟 `tx.oncomplete`/`tx.onerror`/`tx.onabort`，生产浏览器一定具备完整 `IDBTransaction` 语义！）。

---

## 5. 改造项 3：`Store1`/`Store2` 批写、前缀范围扫描与清理 API

### 5.1 新增方法签名

- **`Store1<KeyType, ValueType, EncodedValueType>`**：
  - `public setDataBatch(entries: ReadonlyArray<readonly [KeyType, AuxiliaryTypes_AuxiliaryTypes.Undefinable<ValueType>]>): Promise<void>`
  - `public clearMemoryCache(): void`
  - `public clearStore(): Promise<void>`
- **`Store2<ValueType, EncodedValueType>`**：
  - `public setDataBatch(entries: ReadonlyArray<readonly [number, number, AuxiliaryTypes_AuxiliaryTypes.Undefinable<ValueType>]>): Promise<void>`
  - `public clearMemoryCache(): void`
  - `public clearStore(): Promise<void>`
  - `public deleteForKey1(key1: number): Promise<void>`

### 5.2 `setDataBatch` 精确语义

1. `entries.length === 0` 或 `currentDatabase == null` → 立即 `return Promise.resolve()`（零事务）。
2. **事务外预编码与同批去重（末次写入胜出）**：
   - 遍历 `entries`：若 `value == null`，记录删除操作；否则 `try { encoded = this._encode(value); } catch (err) { Logger.warn(...); continue; }`，记录写入操作；
   - 使用 `Map` 合并同一批次内的重复键（`Store1` 用 `key`，`Store2` 用 `${key1}\0${key2}`），确保只发最后一次有效操作；
   - 若合并后待提交操作数为 `0` → 立即 `return Promise.resolve()`（零事务）。
3. **单 `readwrite` 事务原子提交**：
   - 在单个 `transaction(this._storeName, "readwrite")` 内顺序提交全部 `store.put(...)` / `store.delete(...)`；
   - 若任一 `store.put/delete` 同步抛错，记录 `Logger.warn`、尝试 `tx.abort?.()`、resolve 且**不修改 `_cache`**；
   - 在 `tx.oncomplete` 中按最终操作列表原子更新 `_cache`（写入置 `value`，删除置 `null`）后 resolve；
   - 在 `tx.onerror` / `tx.onabort` 中记录 `Logger.warn`（识别 `QuotaExceededError`）并 resolve 且**不修改 `_cache`**。
   - **防二次 settle**：使用 `let settled = false` 守卫保证 Promise 仅 resolve 一次。

### 5.3 `Store2.getAllDataDictForKey1(key1)` 前缀范围扫描

```ts
function _createKey1Range(key1: number): IDBKeyRange | undefined {
    const keyRangeCtor = (typeof IDBKeyRange !== "undefined")
        ? IDBKeyRange
        : (globalThis as { IDBKeyRange?: typeof IDBKeyRange }).IDBKeyRange;
    if ((keyRangeCtor != null) && (typeof keyRangeCtor.bound === "function")) {
        return keyRangeCtor.bound([key1, -Infinity], [key1, Infinity]);
    }
    return undefined;
}
```

- 在 `Store2.getAllDataDictForKey1(key1)` 未命中 `_hasCalledGetAllData` 时：
  - 计算 `const range = _createKey1Range(key1);`
  - 若 `range !== undefined`，调用 `objectStore.getAll(range)`；否则回退 `objectStore.getAll()`。
  - 遍历结果时保留 **`if (storeData.key1 !== key1) { continue; }`** 纵深防御（兼容忽略参数的最小测试 mock 及边界异常）。
  - 单条 `_decode` 异常跳过并触发后台 `_evictCorruptedKeys([[key1, key2]])`。
- **已知边界提示**：`_createKey1Range` 中 `-Infinity` / `Infinity` 在 IndexedDB 结构化键比较中严格小于/大于所有有限 `number`（含负数、`0`、正整数），前提是 `key2` 为有限 `number`（与 `Store2` 既有类型签名一致）；若运行时无 `IDBKeyRange`（如 Node VM 最小桩），自动无缝回退无参 `getAll()`。

### 5.4 清理 API 与 `_hasCalledGetAllData` 一致性

| API | 数据库操作 | 内存 `_cache` 操作 | `_hasCalledGetAllData` |
|-----|-----------|-------------------|------------------------|
| `Store1.clearMemoryCache()` / `Store2.clearMemoryCache()` | 无 | `this._cache.clear()` | 复位为 `false` |
| `Store1.clearStore()` / `Store2.clearStore()` | 单 `readwrite` 事务调 `store.clear()`（失败仅 `Logger.warn`） | 仅 `tx.oncomplete` 后 `this._cache.clear()` | 仅 `tx.oncomplete` 后复位为 `false` |
| `Store2.deleteForKey1(key1)` | 若有 `range = _createKey1Range(key1)` 且 `typeof store.delete === "function"` → `store.delete(range)`；否则同事务 `getAllKeys()`/`getAll()` 筛选 `key1` 逐键 `delete([key1, key2])` | 仅 `tx.oncomplete` 后 `this._cache.delete(key1)` | 保持不变（其余 `key1` 仍完整） |

---

## 6. 改造项 4：`NormalMapModel` / `RwModel` 目录批量落盘接入与测试 mock 适配

### 6.1 [NormalMapModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/normalMap/model/NormalMapModel.ts#L471-L481)

```ts
export async function updateOnMsgNormalMapGetBriefDataArray(data: NormalMapGetBriefDataArrayResponse): Promise<void> {
    const entries: Array<readonly [number, NormalMapBriefData]> = [];
    for (const encodedData of data.getEncodedBriefDataArray()) {
        const briefData   = NormalMapBriefData.decode(encodedData);
        const normalMapId = briefData.getNormalMapExtraData()?.getNormalMapId();
        if (normalMapId != null) {
            _briefDataController.setData(normalMapId, briefData, { persist : false });
            entries.push([normalMapId, briefData]);
        }
    }
    if (entries.length > 0) {
        try {
            await LocalData_Storage.StoreNormalMapBriefData.setDataBatch(entries);
        } catch (error) {
            Logger.warn("NormalMapModel.updateOnMsgNormalMapGetBriefDataArray() failed to persist batch.", error);
        }
    }
}
```

### 6.2 [RwModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwModel.ts#L443-L452)

```ts
export async function updateOnMsgReplayGetReplayInfoArray(data: ReplayGetReplayInfoArrayResponse): Promise<void> {
    const entries: Array<readonly [number, ReplayInfo]> = [];
    for (const encodedData of data.getEncodedReplayInfoArray()) {
        const replayInfo = ReplayInfo.decode(encodedData);
        const replayId   = replayInfo.getReplayId();
        if (replayId != null) {
            _replayInfoController.setData(replayId, replayInfo, { persist : false });
            entries.push([replayId, replayInfo]);
        }
    }
    if (entries.length > 0) {
        try {
            await LocalData_Storage.StoreMpmFullReplayInfo.setDataBatch(entries);
        } catch (error) {
            Logger.warn("RwModel.updateOnMsgReplayGetReplayInfoArray() failed to persist batch.", error);
        }
    }
}
```

- **设计说明**：
  - 严格保持“先同步更新内存并解决在途 `load` → 再异步落盘 IDB”的顺序，且外包 `try/catch` + `Logger.warn` 对齐 `ReadResource._persistLocal`（[ReadResource.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/auxiliaryTypes/ReadResource.ts#L451-L455)）的不阻断语义；
  - 若 `encoded*Array` 为空（或无有效 ID），`entries.length === 0`，直接跳过 `setDataBatch`（**零 IDB 事务**）；
  - 单点按需路径（`setBriefData`/`setReplayInfo` 与 `CachedDataAccessor.onDataFetched`）保持不动，避免无意义改动 `ReadResource.ts`。
  - **依赖导入检查**：确认 `NormalMapModel.ts` 与 `RwModel.ts` 已导入 `Logger`（若未导入则补入 `../internal.ts` 导入列表）。

### 6.3 既有测试 mock 适配点

1. **[tests/catalog-chunk-sync.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/catalog-chunk-sync.test.mjs)**：
   - `createMemoryStore1()`（L60–L78）新增 `batchWrites = []` 与 `async setDataBatch(entries)`（逐项更新 `map` 并记入 `writes` 与 `batchWrites`）；
   - `savedBrief` / `savedReplay`（L132–L147）与 `cleanup()`（L231–L237）同步保存、替换与恢复 `setDataBatch`；
   - 在 450 条 `[200, 200, 50]` 分片同步用例中追加断言：`briefStore.batchWrites.length === 3`（每批 1 次批量写事务而非 200 次单条写）、以及空回包 `0` 次 `setDataBatch`。
2. **[tests/domain-read-models-m3.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-m3.test.mjs#L32-L53)**：
   - `createMemoryStore1()` 增加 `async setDataBatch(entries)`（`if (entries.length === 0) return; ++this.writeCalls; ...`）；
   - 核验既有 `m3` 所有 `writeCalls` 断言均与批量落盘语义一致（若断言原单条写次数则更新为批写次数并加注释说明）。

---

## 7. 分阶段实施清单（Phase 1–3）

- **Phase 1：共享加固内核、声明式迁移与双库接入**
  1. 调整 [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L397-L401) 导出顺序。
  2. 重构 [src/localData/IndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts)（`createIndexedDbAccessor`、`applySchemaUpgrade`、多标签状态机、全链路自愈与坏键自清、`Store1`/`Store2` 批写/范围扫描/清理 API、默认新库实例重导出）。
  3. 瘦身 [src/localData/DeprecatedIndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/DeprecatedIndexedDbAccessor.ts) 为薄包装。
  4. 更新 [src/localData/Storage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts) 与 [src/localData/DeprecatedStorage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/DeprecatedStorage.ts) 接入 `applySchemaUpgrade`。
- **Phase 2：目录批量落盘接入与自动化回归**
  1. 更新 [NormalMapModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/normalMap/model/NormalMapModel.ts#L471-L481) 与 [RwModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/replayWar/model/RwModel.ts#L443-L452) 接入 `setDataBatch`。
  2. 扩展 [tests/indexed-db-accessors.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/indexed-db-accessors.test.mjs)，更新 [tests/catalog-chunk-sync.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/catalog-chunk-sync.test.mjs) 与 [tests/domain-read-models-m3.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-m3.test.mjs)。
  3. 执行 `npm run check`、聚焦单测、`npm test`、`npm run testEgretCircleRef`、`npm run build` 及改动文件定向 `eslint`。
- **Phase 3：真实 Chrome 原生 IndexedDB 四场景 E2E 验收与收尾**
  1. 使用 `chrome-devtools-local` MCP 执行第 8.2 节四场景 E2E 验收。
  2. 在本文档末尾追加验收结果记录，清理临时标签页/测试隔离库，`git status --short` 复核（不修改根 `README.md`，不擅自 stage/commit）。

---

## 8. 自动化测试与本地真实 Chrome 四场景 E2E 验收方案

### 8.1 自动化测试矩阵

1. **`tests/indexed-db-accessors.test.mjs` 新增专项用例（覆盖新旧双实例）**：
   - `applySchemaUpgrade` 幂等建表：多次升级已存在 Store 不触发 `deleteObjectStore`，保留旧数据；仅新建缺失 Store。
   - `applySchemaUpgrade` 声明式迁移：按 `toVersion` 升序仅执行 `oldVersion < toVersion <= newVersion` 的步骤；重复或非法 `toVersion` 抛错。
   - `onversionchange`：立即置空 `currentDatabase`、调 `database.close()`、状态变为 `closedByVersionChange`、且后续 `onclose` 不触发自动重连；再次 `initDatabase` 短路不撞 `VersionError`。
   - `onblocked` 超时防卡死：超时前完成则正常 open 并清定时器；超过 `blockedTimeoutMs` 立即脱离（不重试 3 次）、状态为 `degraded`，且晚到 `onsuccess` 立即 `close()` 防泄漏。
   - `VersionError` 短路：第 1 次失败即停止重试，状态为 `versionError`。
   - 全链路 `try/catch`：`transaction()` 抛同步异常、`QuotaExceededError`、`_encode` 抛错均仅 `Logger.warn` 且不 reject/挂死、不污染 `_cache`。
   - 单条坏记录自清：`getData` 遇损坏记录返回并缓写 `null`、触发后台 `delete(key)`；`getAllDataDict` / `getAllDataDictForKey1` 跳过坏记录并返回全部有效记录、触发后台 `delete(corruptedKey)`。
   - `setDataBatch` 原子性：空数组零事务、同批重复键末次胜出、单条编码失败跳过其余成功、事务内单次 `readwrite` 写入、`tx.onerror`/`tx.onabort` 不污染 `_cache`、`tx.oncomplete` 后一次性更新 `_cache`。
   - `Store2.getAllDataDictForKey1`：`IDBKeyRange.bound([key1, -Infinity], [key1, Infinity])` 精确传入 `getAll(range)`，且无 `IDBKeyRange` 时自动回退无参 `getAll()`。
   - 清理 API：`clearMemoryCache()`、`clearStore()`、`Store2.deleteForKey1(key1)` 正确同步库与 `_cache`/`_hasCalledGetAllData`（含 `tx.onabort` 时不提前清缓存）。
2. **`tests/catalog-chunk-sync.test.mjs`**：
   - 验证 450 条 `[200, 200, 50]` 分片同步恰调用 `3` 次 `setDataBatch` 而非 `450` 次 `setData`，空回包 `0` 次 `setDataBatch`。
3. **执行命令**：
   - `npm run check`
   - `node --experimental-vm-modules --test tests/indexed-db-accessors.test.mjs tests/catalog-chunk-sync.test.mjs tests/domain-read-models-m3.test.mjs tests/roguelike-m4-sync.test.mjs tests/board-view-transform-storage.test.mjs tests/domain-read-models-lifecycle.test.mjs tests/internal-modules.test.mjs tests/infra-egret-boundary.test.mjs`
   - `npm test`
   - `npm run testEgretCircleRef`
   - `npm run build`
   - 定向 `npx eslint src/localData/IndexedDbAccessor.ts src/localData/DeprecatedIndexedDbAccessor.ts src/localData/Storage.ts src/localData/DeprecatedStorage.ts src/normalMap/model/NormalMapModel.ts src/replayWar/model/RwModel.ts`

### 8.2 本地真实 Chrome 四场景 E2E 验收（`chrome-devtools-local` MCP）

1. **场景 1（隔离测试库跨版本 `v1 → v2` 增量升级）**：使用临时库名（验收后 `indexedDB.deleteDatabase` 清理）预置 `v1` 表与数据，再以 `v2` 打开执行 `applySchemaUpgrade`（新增 Store B + 显式 migration 清空 Store C），验证 Store A 旧数据 100% 保留、Store B 已创建、Store C 按预期清理。
2. **场景 2（真实双标签 `onversionchange` / `onblocked` 验证）**：在两个标签页打开同一隔离测试库 `v1`，标签页 2 发起升版 `v2`；验证标签页 1 自动收到 `onversionchange` 关闭连接且不触发 `VersionError` 重连死循环，标签页 2 零卡死完成升版；再模拟阻塞验证超时放行且不泄漏晚到连接。
3. **场景 3（真实损坏字节流跳过与后台自清）**：在隔离库或临时注入 1 条非法 `NormalMapBriefData` 字节流与若干正常记录，分别调用 `getData` 与 `getAllDataDict`，验证 Promise 正常 resolve、有效记录全部返回、损坏键被后台独立事务删除。
4. **场景 4（真实目录同步单事务 `setDataBatch` 与版本 `9` 核验）**：清库后冷启动同步（复用本地 `Twgs.MainServer` 或真实原生 `StoreNormalMapBriefData` 200 条批写验证），确认 `NewTinyWarsDb_Legacy` 版本仍为 **`9`**、303 条地图摘要按 `[200, 103]` 共 **2** 次批写事务落盘完整可读、控制台零 error。

---

## 9. 关键实现陷阱与不变量汇总

1. **`src/internal.ts` 顺序与零新增 Barrel**：必须确保 `LocalData_IndexedDbAccessor` 与 `LocalData_Storage` 先于 `LocalData_DeprecatedIndexedDbAccessor` 与 `LocalData_DeprecatedStorage` 导出；严禁新建额外 Barrel 模块。
2. **严禁在 `Store1`/`Store2` 实例上暴露 `_database` / `setDatabase`**：`tests/indexed-db-accessors.test.mjs` L106–L107 与 L315–L316 明确断言实例无此二属性，继续通过工厂闭包持有 `currentDatabase`。
3. **既有日志格式不变量**：必须原样保留 `${logPrefix} failed to init (attempt ${attempt}/${maxInitAttempts}).` 与包含 `closed unexpectedly` 的断连重连日志，否则既有回归测试失败。
4. **`onblocked` 晚到连接泄漏与重复重试**：阻塞超时后绝不能走 `maxInitAttempts = 3` 重试（否则最长卡死 15s）；且超时后若浏览器最终触发了晚到 `request.onsuccess`，必须立刻 `close()`，否则会永久占用连接槽位并阻塞其他标签页。
5. **`tx.oncomplete` 前严禁更新 `_cache`**：`setDataBatch`、`clearStore`、`deleteForKey1` 均必须在事务真正提交（`tx.oncomplete`）后才修改 `_cache` 与 `_hasCalledGetAllData`；`tx.onerror` / `tx.onabort` / 同步抛错时内存缓存必须维持原状。
6. **`Store2` 前缀范围扫描双重兜底**：使用 `IDBKeyRange.bound([key1, -Infinity], [key1, Infinity])` 时必须先探测 `IDBKeyRange?.bound` 存在性（兼容 Node VM），并在遍历结果时保留 `if (storeData.key1 !== key1) continue;`（兼容忽略参数返回全表的测试 mock）。
7. **防 `Storage.ts` 模块顶层 TDZ**：`STORAGE_SCHEMA` / `DEPRECATED_STORAGE_SCHEMA` 若直接引用文件下方导出的 `Store*` 常量，必须放到 `init()` 函数内部或 `getStorageSchema()` 惰性函数内，禁止在 `Store*` 声明前顶层求值。
8. **`NormalMapModel`/`RwModel` 批量落盘顺序与异常隔离**：必须先同步执行 `_controller.setData(id, decoded, { persist : false })` 水合内存并解决在途 `load`，再 `await Store.setDataBatch(entries)`；后者必须包 `try/catch` + `Logger.warn`（对齐 `ReadResource._persistLocal`），避免极端 IDB 异常中断目录同步。

---

## 10. Phase 3 验收结果记录（2026-12-29）

- **单仓基线提交（`TinyWarsClientInVite` / `refactor_for_ui_2`）**：
  - `9fc54f76`（设计文档：`phase0d5b1-indexeddb-incremental-migration-and-hardening.md`）
  - `ed1703ab`（Phase 1：共享加固 IndexedDB 内核、声明式增量迁移、`Store1`/`Store2` 批写/范围扫描/清理 API、`DeprecatedIndexedDbAccessor` 薄包装与单测）
  - `f484256d`（Phase 2：`NormalMapModel`/`RwModel` 目录批量落盘接入 `setDataBatch` 及测试适配）
- **全量自动化验证矩阵（第 8.1 节）**：
  - `npm run check`（`tsc --noEmit`）：exit `0`。
  - 聚焦测试（`indexed-db-accessors.test.mjs`、`catalog-chunk-sync.test.mjs`、`domain-read-models-m3.test.mjs`、`roguelike-m4-sync.test.mjs`、`board-view-transform-storage.test.mjs`、`domain-read-models-lifecycle.test.mjs`、`internal-modules.test.mjs`、`infra-egret-boundary.test.mjs`）：**116 / 116** 通过（`0` 失败，`0` 跳过，`37.58s`；含 `LocalData_Utils.getNewDatabaseVersion() === 9`、`DomainReadModelRegistry` `84` 项与 `setDataBatch` 批量落盘断言）。
  - `npm test`：**871 / 871** 通过（`0` 失败，`0` 跳过，`149.73s`）。
  - `npm run testEgretCircleRef`：**7 / 7** 通过（`0` 失败，`0` 跳过，`9.96s`）。
  - `npm run build`（`tsc && vite build`）：exit `0`（`3233` 模块，`1.53s`；`index`/`board`/`legacy`/`core` 分包正常，产出 `dist/assets/index-Cp2DXHlU.js`、`board-ElG3NdIQ.js`、`legacy-I2-Xf_Gh.js`、`core-BFLJfDFC.js`）。
  - 定向 ESLint（6 个改造文件）：exit `1`，共 `7` 条存量 error / `0` 警告——`src/localData/` 下 4 个文件（`IndexedDbAccessor.ts`、`DeprecatedIndexedDbAccessor.ts`、`Storage.ts`、`DeprecatedStorage.ts`）均为 **`0` 问题**；`NormalMapModel.ts` 存量 `6` 条（L251 `key-spacing`、L532/535/547/552/557 `@typescript-eslint/no-unused-expressions`）与 `RwModel.ts` 存量 `1` 条（L228 `key-spacing`），改动行零新增问题。
- **本地真实 Chrome 原生 IndexedDB 四场景 E2E 验收**（`chrome-devtools-local` MCP，复用预存 Vite `http://127.0.0.1:5173` 与调试 Chrome，隔离页面加载 `/tsconfig.json` + 原生 `/src/internal.ts`；场景 4 临时启动本地 `Twgs.MainServer` `DevelopmentA` `ws://127.0.0.1:4000` 并以既有游客账号 `1000028` 静默登录，不记录任何密码或 Token）：
  1. **场景 1（隔离库 `TwPhase0d5b1E2e_Scene1` 跨版本 `v1 → v2` 增量升级 + `Store2` 前缀范围扫描与清理）**：
     - `v1` 经 `setDataBatch` 预置 `StoreA: 3`、`StoreC: 2`、`Store2Range: 4`（含 `key1=1` 下 `key2=-5, 0, 9` 与 `key1=2` 下 `key2=1`）；升版 `v2` 声明新增 `StoreB` 与显式 `migration(toVersion: 2)` 清空 `StoreC`。
     - 迁移回调执行精确 `1` 次（`oldVersion: 1, newVersion: 2, hasTransaction: true`）；原生 DB 读回 `version: 2`、`stores: ["Store2Range", "StoreA", "StoreB", "StoreC"]`。
     - `StoreA` 旧数据 100% 保留（`3` 条 `a1/a2/a3`）、`StoreB` 正常读写（`b99` 穿透 `clearMemoryCache()` 读回）、`StoreC` 按预期清空（`0` 条）。
     - 原生 `IDBKeyRange.bound([1, -Infinity], [1, Infinity])` 验证：`getAllDataDictForKey1(1)` 精确返回 `[-5, 0, 9]`（size `3`）；`deleteForKey1(1)` 后 `key1=1` 为 `0`、`key1=2` 仍为 `1`（总数 `1`）；`clearStore()` 后总数为 `0`。
  2. **场景 2（真实双标签 `onversionchange`、`onblocked` 超时零泄漏与 `VersionError` 短路）**：
     - **2A（`onversionchange` 自动让位）**：标签页 1 持有 `v1`（`open`），标签页 2 发起升版 `v2` 仅耗时 `223.5ms` 完成（`from_v1` 保留、`from_v2` 可穿透读回）；标签页 1 自动切至 `closedByVersionChange`，仅打 `version change detected. Closing connection to unblock upgrade.`，未触发 `closed unexpectedly` 或 `failed to init`；再次调用 `initDatabase()` 立即短路且 `reinitExtraWarns: 0`。
     - **2B（`onblocked` 超时防卡死与晚到连接防泄漏）**：标签页 1 故意不关闭 `v1` 原始连接，标签页 2（`blockedTimeoutMs: 800`）仅调 `openCount: 1` 次（未重试 3 次），耗时 `830.3ms` 后降级为 `degraded` 并记录 `open blocked` 与 `open timed out`；标签页 1 确认收到 `onversionchange` 并关闭原始连接后，等待 `250ms` 再 `deleteDatabase` 立即成功（`blocked: false, elapsedMs: 7.2ms`），证实晚到连接已立即关闭零泄漏。
     - **2C（`VersionError` 短路）**：对既有 `v2` 隔离库发起 `v1` 打开，仅调 `openCount: 1` 次，状态变为 `versionError`，仅记录 `(attempt 1/3)`，无 `(attempt 2/3)` 重试。
  3. **场景 3（真实损坏 `NormalMapBriefData` 字节流跳过与后台自清）**：
     - `TwPhase0d5b1E2e_Scene3` 预置 3 条有效 `NormalMapBriefData`（`101/102/103`）与 2 条有效 `TestStore2`（`[7,1]/[7,2]`），并经原始事务注入损坏字节流 `901`、`902` 与 `[7,99]`（原始计数 `5` / `3`）。
     - **3A**：`getData(901)` 返回 `null` 并后台删除键 `901`（剩余 `[101, 102, 103, 902]`）。
     - **3B**：`getAllDataDict()` 跳过 `902` 返回全部 `3` 条有效记录（`101/102/103`）并后台删除键 `902`（剩余 `[101, 102, 103]`）。
     - **3C**：`Store2.getAllDataDictForKey1(7)` 跳过 `[7,99]` 返回 `[1, 2]` 并后台删除 `[7,99]`（剩余 `2` 条）。
  4. **场景 4（真实目录同步单事务 `setDataBatch` 与版本 `9` 核验）**：
     - 清空重建 `NewTinyWarsDb_Legacy`（`clearDbRes: { ok: true, blocked: false }`），冷启动连接本地 `Twgs.MainServer` 完成 `303` 张地图与 `1` 条录像同步（耗时 `995.7ms`，`mapSyncOk: true`、`replaySyncOk: true`）。
     - 批写与原生事务计数精确命中：`briefBatchSizes: [200, 103]`、`briefSingleSetCalls: 0`、`nativeRwTxCounts.NormalMapBriefData: 2`；`replayBatchSizes: [1]`、`replaySingleSetCalls: 0`、`nativeRwTxCounts.MpmFullReplayInfo: 1`。
     - 原生库元数据确认：`NewTinyWarsDb_Legacy` 仍为版本 **`9`**（`19` 张表），`TinyWarsDb_Legacy` 仍为版本 **`5`**（`3` 张表）；`clearMemoryCache()` 后全量冷读回 `303` 张地图（全部 `schemaVersion === 1`，抽检 `0`/`151`/`302` 规则数 `2`/`2`/`1`）与 `1` 条录像（`[1]`）。
     - `indexedDB.databases()` 仅剩 `["NewTinyWarsDb_Legacy", "TinyWarsDb_Legacy"]`，`leftoverE2eDbs: []`。
  - **控制台与服务端日志审计**：`list_console_messages(includePreservedMessages: true, types: ["error"])` 为 **`0`** 条；服务端日志仅含 Orleans 常规 `ServerGC` 提示 Warn，零 Error / Exception。
- **清理确认**：已关闭全部临时测试标签页（`23`/`24`/`25`，保留预存标签页 `4`），已停止本次临时启动的 `Twgs.MainServer`（保留预存 Vite），全部 `TwPhase0d5b1E2e_*` 隔离测试库已删除，未创建临时脚本或快照文件；`TinyWarsGameServerCs` 与 `TinyWarsExternals` 工作区干净，未改动根 `README.md`。
