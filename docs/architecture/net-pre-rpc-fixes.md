# RPC 前置技术债、Bug 与性能修复设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录 RPC 迁移前必须先行清理的 4 项独立缺陷、性能反模式与三仓死代码/残缺协议清理方案、精确文件与行号、分阶段实施清单、关键陷阱与验收标准。本文档是 [ws-rpc-migration.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/ws-rpc-migration.md) 的前置依赖。  
> **对齐状态**：已于 2026-12-25 完成三仓（`TinyWarsClientInVite`、`TinyWarsGameServerCs`、`TinyWarsExternals`）细粒度只读审计并最终对齐全部决策，可直接进入实施。  
> **实施进度**：Phase 1 已完成并验证通过（2026-12-25：`npm run check` 通过，6 个测试文件 32/32 通过）；Phase 2 已完成并验证通过（2026-12-25：服务端全解 0 警告 0 错误，xUnit 38/38 通过，`.AsParallel()` 与 `updateChatReadProgress` 静态检索零命中，`NmhPublics.cs` 280/280 统一为空安全 `?.C?.handle(...)`）；Phase 3 已完成并验证通过（2026-12-25：`MessageCodes.ts` 291 -> 290，`UiSkinGenerator` `succeed: 500, fail: 0` 且 `AllSkins.json` 仅 `users/UserGameManagementPanel.exml` 变更并移除 `_btnDeleteAllSpmRank`，`CommonProto.dll` 已重建更新，客户端 `npm run check` 通过且 7 个测试文件 47/47 通过，服务端全解 0 警告 0 错误且 xUnit 38/38 通过，三仓静态归零断言全部 0 命中）。

---

## 1. 背景、目标与约束（Goals & Non-Goals）

### 1.1 目标
1. **[严重性能 Bug - 客户端]** 消除收包路径上无条件的双次 `toJson()` 深拷贝（`WebsocketConnection.ts` 日志参数提前求值 + `Manager.ts` 为读 `errorCode` 触发整棵 Protobuf 树转 JSON）。
2. **[现存 Bug - 客户端]** 在 `NetMessageDispatcher.dispatchWithContainer` 中补齐同步与异步（`Promise` 拒绝）异常隔离，并修复 `SpmProxy._onMsgSpmGetAllWarSaveSlotTimestamps` 的悬空 Promise，杜绝回调异常冒泡到 `AppCore.ts` 触发崩溃弹窗与私聊管理员。
3. **[性能反模式 - 服务端]** 修复全库 18 处无效且有额外调度开销的 `foreach (...AsParallel()) { await ... }`，按调用语义分别改为 Orleans 安全的 `Task.WhenAll`、分块有界并发 `Chunk(N)` + `Task.WhenAll` 或普通顺序 `foreach`。
4. **[死代码与残缺协议清理 - 三仓]** 从 `CommonProto.proto` 中彻底清理 3 个死消息（`MsgGmDeleteSpmAllScoreAndReplay`、`MsgMmReloadAllMaps`、`MsgReplayGetReplayIdArray`），同步清理三仓关联代码、死 UI 按钮及其 `.exml` 皮肤、重新运行 `ProtoGenerator` 与 `UiSkinGenerator`；删除 `NmhChatAddMessage.cs` 死方法；统一 `NmhPublics.cs` 访问风格并消除隐性空引用风险。

### 1.2 核心约束与显式非目标（Non-Goals）
- **零第三方依赖**：客户端与服务端均只使用语言与平台原生能力。
- **命名不动**：保持客户端现有 17 个 `*Proxy.ts` + 11 个 `*Gateway.ts` 的文件路径与导出符号不变，不重命名。
- **生成产物与 Git 约束**：严禁手改任何生成产物（`src/proto/schema/`、`src/networks/MessageCodes.ts`、`src/utils/ServerErrorCode.ts`、`src/utils/ClientErrorCode.ts`、`src/assets/resource/AllSkins.json`、`Twgs.Common/src/proto/accessors/`、`CommonProto.dll` 等）；严禁修改根 `README.md`；仅在用户显式要求时执行 git stage/commit。
- **显式不在 Doc 1 处理（统一留给 Doc 2 [ws-rpc-migration.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/ws-rpc-migration.md) 施工，避免重复改造）**：
  1. 7 个 `BarrierAccessor`（`NormalMapModel`、`RwModel`、`SpmModel`、`MeModel`、`Campaigns/mains/Provider`、`RogueLike/mains/Provider` ×2）及 `DomainReadModelRegistry.registerBarrierAccessor`。
  2. `CachedDataAccessor` 回调撮合/重试策略及 53 个 `updateOnFailed*` 胶水函数。
  3. `CommonProxy._onMsgCommonError` 空桩。
  4. `src/networks/Manager.ts:115-116` 的硬编码 `instanceof MsgMpwCommonHandleBoot`。
  5. 发送端 47 处 `proto.toJson() -> MessageContainer.fromJson() -> encode()` 双重拷贝。
  6. 服务端 `NetService.dispatchMessageAsync` 异常兜底回包（`MsgCommonError`）。
  7. 重命名 `*Proxy.ts` / `*Gateway.ts`。

---

## 2. 现状审计总览

| # | 类别与级别 | 仓库 | 核心文件与行号 | 问题概述与影响 |
|---|------------|------|----------------|----------------|
| 1 | **严重性能 Bug** | `TinyWarsClientInVite` | `src/Logger.ts:17,40-48,80-82`<br>`src/networks/WebsocketConnection.ts:151-161`<br>`src/networks/Manager.ts:114-126` | 生产环境 `LOG_LEVEL = LogLevel.Off`，但收包路径仍先执行 `msgData?.toJson()` 传给 `Logger.log`，随后在 `dispatchWithContainer` 再执行 `sData?.toJson()` 读取 `errorCode`，大地图/回放/战局收包产生无意义深拷贝与 GC 压力。 |
| 2 | **现存 Bug** | `TinyWarsClientInVite` | `src/networks/Manager.ts:53,58,139-141`<br>`src/singlePlayerMode/model/SpmProxy.ts:43-50`<br>`src/appSessions/AppCore.ts:135-137,395-441` | 283 个注册监听中 **125 个是 `async` 回调**（104 含 `await`，21 无 `await`），`dispatchWithContainer` 既不捕获同步异常也不处理返回的 Promise 拒绝；另 `SpmProxy` 存在 1 处同步回调漏 `await` 悬空 Promise。异常直接冒泡至 `window.onunhandledrejection`，弹出错误窗并私聊 `AdminUserId`。 |
| 3 | **性能反模式** | `TinyWarsGameServerCs` | 全库 **10 个文件共 18 处** `.AsParallel()` | 全部为 `foreach (var x in collection.AsParallel()) { ... }`。C# PLINQ 在 `foreach` 中仅并行分区源序列，循环体（含 `await`）仍在调用线程**严格串行**执行，零加速且白增调度/分区开销与乱序；部分代码误用 `ConcurrentBag`/`ConcurrentDictionary`，`Handler.cs:403` 甚至在其中修改非线程安全 `List<Task>`。 |
| 4 | **死代码与残缺协议** | 三仓 | `CommonProto.proto:4078,4302,5275-5284,5528-5539,7739-7748`<br>`GmProxy.ts`、`UserGameManagementPanel.ts`、`UserGameManagementPanel.exml`、`MmMainMenuPanel.ts`、`Mapping.ts`、`RwProxy.ts`<br>`NetRequestLimiter.cs`、`NmhChatAddMessage.cs`、`NmhPublics.cs` | 3 个死消息残留（其中 `MsgGmDeleteSpmAllScoreAndReplay` 在客户端仍有一个静默丢弃的活按钮与皮肤引用）；`NmhChatAddMessage.cs` 残留零调用死方法 `updateChatReadProgress`；`NmhPublics.cs` 混用 258 条 `msg.MsgXxx?.C.handle`（含空引用隐患）与 22 条 `msg.getMsgXxx()?.getC()?.handle`。 |

---

## 3. 修复项 1：消除客户端收包路径无条件双次 `toJson()` 深拷贝

### 3.1 现状审计
1. **`src/Logger.ts`（L5–L18, L40–L48, L80–L82）**：
   - 生产环境（`window.CLIENT_VERSION !== "DEVELOP"`）下 `LOG_LEVEL = LogLevel.Off`（`0xFFFFFFFF`），但未导出任何日志级别查询方法，导致调用方无法做参数懒求值。
   - 顺带备注：`dump(obj)`（L80–L82）无条件执行 `JSON.stringify(obj)` 后再传给 `log(...)`，建议一并加 `isLogEnabled()` 守卫。
2. **`src/networks/WebsocketConnection.ts`（L151–L163）**：
   - 每次收到二进制帧均执行 `msgData?.getSchemaName()` 与 `msgData?.toJson()` 作为实参传入 `Logger.log(...)`。在 JS 语义中实参先于函数调用求值，生产环境每次收包都完整深拷贝整棵 Protobuf 对象树。
3. **`src/networks/Manager.ts`（L114–L126）**：
   - `NetMessageDispatcher.dispatchWithContainer` 在非 `MsgMpwCommonHandleBoot` 分支执行：
     ```ts
     const errorCode = (sData?.toJson() as { errorCode?: number })?.errorCode;
     ```
   - 仅为了获取标量 `errorCode` 再次序列化整棵响应树。

### 3.2 `CommonProto.proto` 与生成 Schema 全量核查结果
经对 `MessageContainer`（当前 **291** 条消息；Doc 1 清理 `MsgGmDeleteSpmAllScoreAndReplay` 后为 **290** 条）程序化核查：
- 所有 **291** 条消息均包含 `S` 子消息。
- **全部 281 条含 `C` 的请求-响应消息，其 `S` 100% 带 `errorCode`（`getErrorCode()`）。**
- **10 条无 `C` 的纯 Push 消息中**：
  - 4 条 `S` 带 `errorCode`：`MsgCommonError`（2）、`MsgCommonServerDisconnect`（3）、`MsgCampaignGetScore`（531）、`MsgRlwLevelClearValidated`（582）。
  - **仅 6 条 `S` 无 `errorCode`**（`S.ts` 无 `getErrorCode()` 方法）：
    1. `MsgMpwCommonBroadcastGameStart`（field `169`）
    2. `MsgMrrDeleteRoomByServer`（field `268`）
    3. `MsgMmrDeleteRoomByServer`（field `388`）
    4. `MsgMailGetAllMailArray`（field `420`）
    5. `MsgMailGetMail`（field `421`）
    6. `MsgAtrDeleteRoomByServer`（field `462`）

### 3.3 修复设计

1. **`src/Logger.ts`**：暴露只读级别查询函数，并防护 `dump()`：
   ```ts
   export function isLogEnabled(): boolean {
       return LOG_LEVEL <= LogLevel.Log;
   }

   export function isDebugEnabled(): boolean {
       return LOG_LEVEL <= LogLevel.Debug;
   }

   export function dump(obj: unknown): void {
       if (isLogEnabled()) {
           log(JSON.stringify(obj));
       }
   }
   ```

2. **`src/networks/WebsocketConnection.ts`（L151–L163）**：仅在 `Logger.isLogEnabled()` 为 `true` 时读取 `msgData` 并调用 `toJson()`：
   ```ts
   const msgContainer = MessageContainer.decode(rawBytes);
   if (Logger.isLogEnabled()) {
       const msgData = msgContainer.getMessageData();
       Logger.log(
           "%cNetManager receive: ",
           "background:#FFD777",
           msgData?.getSchemaName(),
           ", length: ",
           rawBytes.byteLength,
           "\n",
           msgData?.toJson(),
       );
   }

   this._callbackOnConnectionData(this, msgContainer);
   ```

3. **`src/networks/Manager.ts`（L114–L126）**：新增零分配类型安全辅助函数直接读取 `getErrorCode()`：
   ```ts
   function getResponseErrorCode(sData: unknown): Utils_ServerErrorCode.ServerErrorCode | null {
       if ((typeof sData === "object") && (sData !== null) && ("getErrorCode" in sData)) {
           const getter = (sData as { getErrorCode?: unknown }).getErrorCode;
           if (typeof getter === "function") {
               const code = (getter as () => number | null | undefined).call(sData);
               return code ? (code as Utils_ServerErrorCode.ServerErrorCode) : null;
           }
       }
       return null;
   }
   ```
   将原 L118 的 `(sData?.toJson() as { errorCode?: number })?.errorCode` 替换为 `getResponseErrorCode(sData)`，彻底消除收包 `toJson()`。Doc 1 暂保留 L115–L116 的 `if (msgData instanceof MsgMpwCommonHandleBoot)` 分支（留待 Doc 2 以 `silentErrorToast` 替代）。

---

## 4. 修复项 2：`NetMessageDispatcher` 异步回调异常隔离

### 4.1 现状审计
- **`src/networks/Manager.ts`（L53, L58, L139–L141）**：
  - `MsgListener.callback` 类型声明为 `(data: ResponseMapping[P]) => void`，TypeScript 允许传入 `async (...) => Promise<void>` 函数。
  - `dispatchWithContainer` 直接执行 `entry.callback.call(entry.thisObject, sData)`，未捕获同步抛错，也未对返回的 Promise 挂载 `.catch()`。
- **全库监听器分布统计**（28 个 `Networks_Manager.addListeners` 调用点 = 27 个网络 Proxy/Gateway + `src/appSessions/AppCore.ts:145`，共 **283** 个监听器，其中 **125 个为 `async` 回调**，分布于 19 个文件）：

| 文件 | `async` 回调数 | 说明 |
|------|---------------:|------|
| `src/rogueLike/mains/Gateway.ts` | 19 | 全含 `await` |
| `src/normalMap/model/NormalMapProxy.ts` | 14 | 12 含 `await`，2 无 `await`（`AddWarEvent`、`DeleteRedundantWarEvent`） |
| `src/rogueLike/managements/Gateway.ts` | 14 | 全含 `await` |
| `src/campaigns/managements/Gateway.ts` | 12 | 全含 `await` |
| `src/singlePlayerMode/model/SpmProxy.ts` | 10 | 全含 `await`（另 1 处**同步回调漏 `await`**，见下） |
| `src/campaigns/mains/Gateway.ts` | 6 | 全含 `await` |
| `src/coopCustomRoom/model/CcrProxy.ts` | 6 | 1 含 `await`，5 无 `await` |
| `src/multiCustomRoom/model/McrProxy.ts` | 6 | 1 含 `await`，5 无 `await` |
| `src/multiFreeRoom/model/MfrProxy.ts` | 6 | 1 含 `await`，5 无 `await` |
| `src/multiPlayerWar/model/MpwProxy.ts` | 6 | 全含 `await` |
| `src/mapEditors/models/MeProxy.ts` | 5 | 全含 `await` |
| `src/replayWar/model/RwProxy.ts` | 5 | 全含 `await` |
| `src/autoTourneys/rooms/Gateway.ts` | 3 | 全含 `await` |
| `src/multiMatchRoom/model/MmrProxy.ts` | 3 | 全含 `await` |
| `src/multiRankRoom/model/MrrProxy.ts` | 3 | 全含 `await` |
| `src/users/Proxy.ts` | 3 | 0 含 `await`，3 无 `await` |
| `src/autoTourneys/mains/Gateway.ts` | 2 | 全含 `await` |
| `src/gm/model/GmProxy.ts` | 1 | 无 `await` |
| `src/watchWar/model/WwProxy.ts` | 1 | 含 `await` |
| **合计** | **125** | **104 含 `await` + 21 无 `await`**（其余 9 个文件均为 0） |

- **额外发现的悬空 Promise 隐患**：
  - `src/singlePlayerMode/model/SpmProxy.ts:43–50`：`_onMsgSpmGetAllWarSaveSlotTimestamps` 是**同步函数**，在 L47 直接调用 `SinglePlayerMode_Model_SpmModel.updateOnMsgSpmGetAllWarSaveSlotTimestamps(data)` 而未 `await`。这既会导致异步拒绝直接逃逸到 `window.onunhandledrejection`，又会导致 `"MsgSpmGetAllWarSaveSlotTimestamps"` 通知在模型与 IndexedDB 尚未更新完时提前派发。
- **全局异常崩溃链路**（`src/appSessions/AppCore.ts:135–137, 395–441`）：
  - `window.addEventListener("unhandledrejection", _unhandledRejectionHandler)`（L409–L430）调用 `_showErrorText(text)`（L433–L441），打开 `CommonErrorPanel` 弹窗**并**调用 `Chat_Gateway.reqChatAddMessage(..., Private, AdminUserId)` 私聊管理员。

### 4.2 修复设计

```mermaid
flowchart LR
    subgraph Before["修复前"]
        A1["dispatchWithContainer"] --> B1["entry.callback()"]
        B1 -->|"sync throw"| C1["中断后续监听器 + 冒泡崩溃"]
        B1 -->|"async reject"| D1["window.unhandledrejection"]
        D1 --> E1["CommonErrorPanel + 私聊管理员"]
    end
    subgraph After["修复后"]
        A2["dispatchWithContainer"] --> B2["try { result = entry.callback() }"]
        B2 -->|"sync catch"| C2["Logger.error + 继续派发后续监听器"]
        B2 -->|"isPromiseLike(result)"| D2["Promise.resolve(result).catch(Logger.error)"]
    end
```

1. **`src/networks/Manager.ts`**：
   - 将 `MsgListener.callback` 返回类型更新为 `void | Promise<void>`（兼容现有同步与 `async` 回调，并更准确表达契约）；`InternalMsgCallback` 更新为 `(data: unknown) => unknown`。
   - `dispatchWithContainer` 中遍历 `list.slice()` 时隔离同步与异步异常：
     ```ts
     for (const entry of list.slice()) {
         try {
             const result = entry.callback.call(entry.thisObject, sData);
             if ((result != null) && (typeof (result as PromiseLike<unknown>).then === "function")) {
                 Promise.resolve(result).catch(error => {
                     Logger.error(`[NetMessageDispatcher] Async listener error for ${msgName}:`, error);
                 });
             }
         } catch (error) {
             Logger.error(`[NetMessageDispatcher] Listener error for ${msgName}:`, error);
         }
     }
     ```
2. **`src/singlePlayerMode/model/SpmProxy.ts`（L43–L50）**：将 `_onMsgSpmGetAllWarSaveSlotTimestamps` 改为 `async` 并 `await SinglePlayerMode_Model_SpmModel.updateOnMsgSpmGetAllWarSaveSlotTimestamps(data)`（确保拒绝被分发器隔离，且通知在模型更新完成后派发）。

---

## 5. 修复项 3：服务端全库 18 处 `foreach (...AsParallel())` 性能反模式治理

### 5.1 根因与 Orleans 调度器安全不变量
经全库检索（排除 `bin/`、`obj/`、`.git/`），`TinyWarsGameServerCs` 共存在 **18 处 `.AsParallel()`**（分布在 10 个文件中），且**全部**写成 `foreach (var x in collection.AsParallel()) { ... }`。

- **为什么无效且更慢**：在 C# PLINQ 中，对 `ParallelQuery<T>` 执行 `foreach` 时，`GetEnumerator()` 只在线程池对源集合做分区和合并；`foreach` 循环体（包括其中的 `await`）仍然在**调用线程严格串行执行**。结果是：零并行加速 + 额外 PLINQ 分区/线程切换开销 + 顺序被打乱 + 误导后续维护者分配了不必要的 `ConcurrentBag` / `ConcurrentDictionary`。
- **Orleans 调度器安全不变量（重要）**：
  - **严禁在 Orleans Grain 内使用 `Parallel.ForEachAsync`**：其回调调度在 `.NET ThreadPool` 上，脱离 Orleans 单线程 `TaskScheduler`，直接访问 `this.GrainFactory` 或 Grain 实例状态会破坏单线程并发模型。
  - 独立 Grain 调用统一采用 **`Task.WhenAll`**（小集合）或 **分块有界并发 `foreach (var chunk in source.Chunk(N)) { await Task.WhenAll(...); }`**（大集合或客户端无界输入）——`Task.WhenAll` 的异步续体自动回到当前 Orleans Grain `TaskScheduler`。
  - MySQL 查询与启动期同步磁盘 I/O 统一使用**普通顺序 `foreach`**，保护数据库连接池并消除 TOCTOU 竞态。

### 5.2 全量 18 处逐项清单与改造方案

#### 分类 A：直接 `Task.WhenAll`（小规模、彼此独立的 Grain 扇出，共 6 处）

| # | 文件与行号 | 类与方法 | 原循环体操作 | 规模 | 具体改法与理由 |
|---|------------|----------|--------------|------|----------------|
| 1 | `Twgs.MainServer/src/netMessageHandler/chat/NmhChatGetAllMessages.cs:87-91` | `handle` -> `funcForPublicChannel` | `IGrainChatPublicChannel.getChatMessageIdArray()` | 固定 3 项（`System`/`PublicEn`/`PublicCn`） | `var results = await Task.WhenAll(GcChat.AllPublicChannelIdArray.Select(id => ...));` 后集中写入 `messageIdBag`。 |
| 2 | `Twgs.MainServer/src/netMessageHandler/chat/NmhChatGetAllMessages.cs:95-99` | `handle` -> `funcForMfrRoom` | `IGrainMfrRoom.getChatMessageIdArray()` | 小（用户已加入的自由房） | `Task.WhenAll` 并发拉取各房间消息 ID 数组。 |
| 3 | `Twgs.MainServer/src/netMessageHandler/chat/NmhChatGetAllMessages.cs:103-107` | `handle` -> `funcForCcrRoom` | `IGrainCcrRoom.getChatMessageIdArray()` | 小（用户已加入的合作房） | 同上，`Task.WhenAll`。 |
| 4 | `Twgs.MainServer/src/netMessageHandler/chat/NmhChatGetAllMessages.cs:111-115` | `handle` -> `funcForMcrRoom` | `IGrainMcrRoom.getChatMessageIdArray()` | 小（用户已加入的自定义房） | 同上，`Task.WhenAll`。 |
| 5 | `Twgs.MainServer/src/netMessageHandler/multiPlayerWar/NmhMpwWatchGetRequestedWarIdArray.cs:34-38` | `handle` | `IGrainMpwWar.checkHasUnhandledWatchRequest(userId)` | 小–中（用户参与的进行中战局） | `Task.WhenAll` 并发返回 `(warId, hasRequest)`，再筛选写入普通 `List<int>`（可移除 `ConcurrentBag<int>`）。 |
| 6 | `Twgs.MainServer/src/netMessageHandler/multiPlayerWar/NmhMpwWatchGetWatchedWarIdArray.cs:40-44` | `handle` | `IGrainMpwWar.checkHasOngoingWatcher(userId)` | 小–中（用户参与的进行中战局） | 同上，`Task.WhenAll` 返回 `(warId, hasWatcher)`，写入普通 `List<int>`。 |

#### 分类 B：分块有界并发 `Chunk(N)` + `Task.WhenAll`（中大或无界输入、独立 Grain 扇出，共 8 处）

| # | 文件与行号 | 类与方法 | 原循环体操作 | 规模与并发上限 | 具体改法与理由 |
|---|------------|----------|--------------|----------------|----------------|
| 7 | `Twgs.Grains.Common/src/AutoTourneys/GrainAutoTourney.cs:139-141` | `checkAndEndRegistrationPhase` | `IGrainUser.getMrwRankScore(...)` | 中–大（数十–数百参赛者）；`Chunk(16)` | 分批 `Task.WhenAll` 返回 `(userId, score)`，在 `await` 后写入普通 `Dictionary<int, int>`（移除 `ConcurrentDictionary`），保留 L143 排序语义。 |
| 8 | `Twgs.Grains.Common/src/AutoTourneys/GrainAutoTourney.cs:518-526` | `exeAtSetMapPool` | `IGrainNormalMap.generateInstanceWarRuleWithTemplateWarRuleId(...)` + 解析 | 小–中（5–30 张地图）；`Chunk(16)` | 分批 `Task.WhenAll` 保持与 `simpleMapInfoArray` **完全一致的输入顺序**；若本批存在 `null` 则立即调用 `_sendResponseForErrorInExeAtSetMapPool` 并 `return`。同时可移除 `ConcurrentBag` 与 L529 的 `O(N²)` `OrderBy(findFirstIndex)`。 |
| 9 | `Twgs.Grains.Common/src/AutoTourneys/GrainAutoTourneyManager.cs:79-84` | `checkAndCreateTourney` | `IGrainNormalMap.generateInstanceWarRule(...)` + 解析 | 中–大（全量可参赛正式地图）；`Chunk(16)` | 分批 `Task.WhenAll` 收集至普通 `List`，避免一次性唤醒数百个地图 Grain 引发瞬时尖峰。 |
| 10 | `Twgs.Grains.Common/src/AutoTourneys/GrainAutoTourneyManager.cs:139-144` | `exeAtCreateTourney` | `IGrainNormalMap.generateInstanceWarRule(...)` + 解析（与 #9 逻辑重复） | 中–大；`Chunk(16)` | 同 #9（仅去除 `.AsParallel()` 并改为 `Chunk(16)` + `Task.WhenAll`，不做额外大重构）。 |
| 11 | `Twgs.MainServer/src/netMessageHandler/chat/NmhChatGetAllMessages.cs:57-61` | `handle` -> `funcForPrivateChat` | `IGrainChatPrivate.getChatMessageIdArray()` | 中–大（用户全部私聊对象）；`Chunk(16)` | 分批 `Task.WhenAll`，控制单请求对 Grain 集群的瞬时扇出。 |
| 12 | `Twgs.MainServer/src/netMessageHandler/chat/NmhChatGetAllMessages.cs:65-69` | `handle` -> `funcForWar` | `IGrainMpwWar.getChatMessageIdArrayForUser(...)` | 小–中（用户参与的战局）；`Chunk(16)` | 分批 `Task.WhenAll`（上限 16，小数量时等价全并发）。 |
| 13 | `Twgs.MainServer/src/netMessageHandler/chat/NmhChatGetAllMessages.cs:74-78` | `handle` -> `funcForMapReview` | `IGrainChatMapReview.getChatMessageIdArray()` | 大（地图委员会成员会拉取全部审图会话）；`Chunk(16)` | 必须有界分批 `Chunk(16)`，防止委员会成员登录拉全量聊天时打满调度队列。 |
| 14 | `Twgs.MainServer/src/netMessageHandler/normalMap/NmhNormalMapGetBriefDataArray.cs:45-47` | `handle` | `IGrainNormalMap.getEncodedMapBriefData()` | 大（**客户端传参无上限**）；`Chunk(32)` | 分批 `Task.WhenAll` 读取并写入普通 `List<byte[]>`（移除 `ConcurrentBag<byte[]>`），兼顾冷缓存加速与集群保护。 |

#### 分类 C：改为普通顺序 `foreach`（DB 连接池保护 / 启动同步读盘 / 已有手动分批，共 4 处）

| # | 文件与行号 | 类与方法 | 原循环体操作 | 规模 | 具体改法与理由 |
|---|------------|----------|--------------|------|----------------|
| 15 | `Twgs.Common/src/dataCompatibilities/Handler.cs:403-410` | `updatePublishedMaps` | 手动按 10 个一批往**非线程安全 `List<Task>`** 追加异步文件读写与迁移任务并 `await Task.WhenAll` | 大（磁盘全部 `*.json`） | **直接删除 `.AsParallel()`**。代码本身已实现 10 并发分批，移除 `.AsParallel()` 可消除冗余分区开销并让顺序语义明确。 |
| 16 | `Twgs.Grains.Common/src/NormalMaps/GrainNormalMapManager.cs:91-124` | `_initFormalMaps` | 同步 `File.ReadAllBytes` + Protobuf 解析 + `ContainsKey` 查重 + 首次激活地图合法性校验 | 大（启动一次性执行） | **直接删除 `.AsParallel()`**，并将 `ConcurrentDictionary<int, WarMapSearchInfo>` 替换为普通 `Dictionary`（消除误导性并发容器与潜在 TOCTOU 隐患；无需引入复杂多线程文件校验）。 |
| 17 | `Twgs.Grains.Common/src/Wars/GrainMpwManager.cs:60-88` | `OnActivateAsync` | MySQL 查询 `StoreForMpwOngoingWar.getWarData(warId)` + 条件写入 `setWarData(...)` | 大（全部进行中 MPW） | **直接删除 `.AsParallel()`**，将 `ConcurrentDictionary<int, MpwSearchInfo>` 改为普通 `Dictionary`（避免启动时大量并发 SQL 打满 MySQL 连接池；保持原有异常抛出语义）。 |
| 18 | `Twgs.MainServer/src/netMessageHandler/user/NmhUserGetPublicInfoArray.cs:48-52` | `handle` | MySQL 查询 `StoreForUser.checkHasUser(userId)` + 触发 `_ = GetGrain<IGrainUser>(userId).exeUserGetPublicInfo(...)` | 大（客户端传参 `< 1000`，最多 999 次 SQL） | **直接删除 `.AsParallel()`** 改为普通顺序 `foreach`。严禁改为无界 `Task.WhenAll`，否则多客户端并发即可打爆 MySQL 连接池。（后续可在独立优化任务中给 `StoreForUser` 增加单条 `SELECT id WHERE id IN (...)` 批量查询。） |

---

## 6. 修复项 4：三仓死代码与残缺协议清理

### 6.1 清理 `CommonProto.proto` 中 3 个死消息（跨三仓精确清单）

`TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`（共 8,756 行，edition `2024`，`MessageContainer` 位于 L4009–L4390）。

> **Edition `2024` 强制规则**：已移除字段编号必须写入纯数字 `reserved <num>;`（现有语法锚点：L4035 `reserved 37;`、L4352 `reserved 548;`、L4383 `reserved 578;`、L4386 `reserved 581;`）。**严禁使用带引号的字段名保留声明**（当前 `protobufjs`/`protoc` 工具链会拒收）。

#### (1) `MsgGmDeleteSpmAllScoreAndReplay`（字段 `487`，服务端无处理器）
- **`TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`**：
  - L4302：将 `MsgGmDeleteSpmAllScoreAndReplay MsgGmDeleteSpmAllScoreAndReplay = 487;` 替换为 `reserved 487;`。
  - L7739–L7748：删除消息定义 `message MsgGmDeleteSpmAllScoreAndReplay { ... }`。
- **`TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs`**：
  - 删除 L249 `NrlGmDeleteSpmAllScoreAndReplay` 字段定义。
  - 删除 L561 `getLimiter(MsgTypes.MsgGmDeleteSpmAllScoreAndReplay.Types.C msg)` 重载。
- **`TinyWarsClientInVite/src/gm/model/GmProxy.ts`**：
  - 删除 L12 监听注册 `{ msgCode: ...MsgGmDeleteSpmAllScoreAndReplay, callback: _onMsgGmDeleteSpmAllScoreAndReplay }`。
  - 删除 L80–L87 `export function reqGmDeleteSpmAllScoreAndReplay()`。
  - 删除 L88–L92 `function _onMsgGmDeleteSpmAllScoreAndReplay(...)`。
- **`TinyWarsClientInVite/src/notifications/Mapping.ts`**：
  - 删除 L96 `MsgGmDeleteSpmAllScoreAndReplayS` 类型导入与 L744 `MsgGmDeleteSpmAllScoreAndReplay` 映射条目（全库无任何订阅者）。
- **【审计新发现 — 必改活代码 UI 与皮肤】**：
  - `TinyWarsClientInVite/src/users/views/UserGameManagementPanel.ts`：该面板存在一个活按钮 `_btnDeleteAllSpmRank`，点击后经确认弹窗在 L73 调用 `Gm_Model_GmProxy.reqGmDeleteSpmAllScoreAndReplay()`（服务端实际上无处理器，点击会被静默丢弃）。必须同步删除：
    - L10：`Gm_Model_GmProxy` 导入
    - L30：`private readonly _btnDeleteAllSpmRank!` 字段
    - L45：`{ ui : this._btnDeleteAllSpmRank, callback : this._onTouchedBtnDeleteAllSpmRank }`
    - L69–L75：`_onTouchedBtnDeleteAllSpmRank()` 方法
    - L103：`this._btnDeleteAllSpmRank.setLangText(Lang_TextType.TextType.B0879);`
    - L118：`group.addItem(this._btnDeleteAllSpmRank, false);`
  - `TinyWarsExternals/utils/UiSkinGenerator/resource/skins/users/UserGameManagementPanel.exml`（通过 `src/gamePanels/Dict.ts:2351–2355` 定位）：删除 L30–L31 的 `<TwnsUiButton:UiButton id="_btnDeleteAllSpmRank" ... />`，随后运行 `UiSkinGenerator/publish.bat` 重新生成 `TinyWarsClientInVite/src/assets/resource/AllSkins.json`（**严禁手改 `AllSkins.json`**）。
- **保留不动（避免扩大无关生成 diff）**：`Lang_TextType.TextType.B0879` 与 `ServerErrorCode.ExeGmDeleteSpmAllScoreAndReplay_ExeWithSocket_0000..0009` 保留，不在 Doc 1 中触发 `langTextGenerator` / `ErrorCodeGenerator`。

#### (2) `MsgMmReloadAllMaps`（孤立消息定义，未挂载到 `MessageContainer`）
- **`TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`**：
  - 删除 L5275–L5284 孤立消息定义（未出现在 `MessageContainer` 中，无需 `reserved`）。
- **`TinyWarsClientInVite/src/mapManagement/view/MmMainMenuPanel.ts`**：
  - 删除 L29 `{ type : "MsgMmReloadAllMaps", callback : this._onMsgMmReloadAllMaps }`。
  - 删除 L56–L58 `_onMsgMmReloadAllMaps()` 方法。
  - 删除 L6 的 `FloatText` 导入（已核实仅 L57 使用）。
- **`TinyWarsClientInVite/src/notifications/Mapping.ts`**：
  - 删除 L150 `MsgMmReloadAllMapsS` 类型导入与 L529 `MsgMmReloadAllMaps` 映射条目。

#### (3) `MsgReplayGetReplayIdArray`（字段 `122`，已注释但未 `reserved`）
- **`TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`**：
  - L4078：将 `// MsgReplayGetReplayIdArray MsgReplayGetReplayIdArray = 122;` 改为 `reserved 122;`（防止编号 `122` 后续被误复用）。
  - L5528–L5539：删除注释掉的消息定义。
- **`TinyWarsGameServerCs/Twgs.Common/src/Net/NetRequestLimiter.cs`**：
  - 删除 L76 未引用的 `NrlReplayGetReplayIdArray`。
  - 删除 L388 注释掉的 `getLimiter(MsgTypes.MsgReplayGetReplayIdArray.Types.C msg)`。
- **可选顺手清理**：
  - `TinyWarsClientInVite/src/replayWar/model/RwProxy.ts:10`（注释掉的旧监听行）。
  - `TinyWarsGameServerCs/Twgs.Grains.Common/src/Replays/GrainReplayManager.cs:63–90`（注释掉的 `exeReplayGetReplayIdArray`）。

### 6.2 生成器执行步骤与跨三仓产物校验清单
按 [tinywars-proto-config-pipeline](file:///d:/Project/TinyWars/TinyWarsClientInVite/.agents/skills/tinywars-proto-config-pipeline/SKILL.md) 规范，在 Windows PowerShell 中进入对应生成器目录执行（注意工作目录不会跨工具调用持久化）：

1. **运行 `ProtoGenerator/publish.bat`**：
   ```powershell
   Set-Location d:\Project\TinyWars\TinyWarsExternals\utils\ProtoGenerator; & $env:ComSpec /c publish.bat
   ```
   - **关键陷阱**：`publish.bat` 中间步骤（`pbjs`/`pbts`/`node index.js`/`protoc`/`dotnet publish`）失败后仍可能以退出码 `0` 结束，必须**完整检查标准输出日志与三仓 diff**。
   - **预期生成产物校验**：
     - `TinyWarsClientInVite/src/networks/MessageCodes.ts`：`291 -> 290` 项，不再包含 `MsgGmDeleteSpmAllScoreAndReplay = 487`。
     - `TinyWarsClientInVite/src/proto/schema/CommonProto/NetMessage/`：`MessageContainer.ts` 移除字段 487 引用，且 `MsgGmDeleteSpmAllScoreAndReplay*`、`MsgMmReloadAllMaps*` 目录与文件已自动消失。
     - `TinyWarsGameServerCs/Twgs.Common/src/proto/accessors/nsCommonProto/nsNetMessage/`：`MessageContainerAccessor.cs` 移除字段 487 引用，且 `MsgGmDeleteSpmAllScoreAndReplay*`、`MsgMmReloadAllMaps*` 已自动消失。
     - `TinyWarsExternals/serverDependencies/CsharpDll/CommonProto.dll`：时间戳更新并已成功 Release 发布。
   - **说明**：`TinyWarsExternals/utils/ProtoGenerator/protoDist/CommonProto.json`（gitignore）当前磁盘上有一份旧版遗留文件（含废弃的 `requestId = 8`），本次运行 `publish.bat` 会从 `CommonProto.proto` 干净覆盖它。

2. **运行 `UiSkinGenerator/publish.bat`**：
   ```powershell
   Set-Location d:\Project\TinyWars\TinyWarsExternals\utils\UiSkinGenerator; & $env:ComSpec /c publish.bat
   ```
   - 确认输出中 **`fail: 0`**（无转换报错）。
   - 检查 `TinyWarsClientInVite/src/assets/resource/AllSkins.json` 定点 diff：仅 `users/UserGameManagementPanel.exml` 对应条目移除了 `_btnDeleteAllSpmRank`。

### 6.3 清理服务端死方法与统一 `NmhPublics.cs` 风格
1. **`Twgs.MainServer/src/netMessageHandler/chat/NmhChatAddMessage.cs`**：
   - 全库核实零调用后，删除 L179–L189 的 `private static async Task updateChatReadProgress(...)`。
   - 同步删除仅服务于该死方法的顶部引用：L7 `using Twgs.Common.Proto.Accessors.NsCommonProto.NsChat;` 与 L14 `using ChatReadProgress = ...;`。
2. **`Twgs.MainServer/src/netMessageHandler/NmhPublics.cs`（346 行，280 条分发）**：
   - **风格与空安全核查**：
     - `258` 条使用 `msg.MsgXxx?.C.handle(netService, clusterClient, connectionId)`。注意 `handle` 是扩展方法，当畸形包出现 `MsgXxx != null && MsgXxx.C == null` 时，`.C.handle(...)` 会将 `action = null` 传入 handler 并抛 `NullReferenceException`。
     - `22` 条使用 `msg.getMsgXxx()?.getC()?.handle(netService, clusterClient, connectionId)`（精确行号：**L94, L95, L108–L121, L159, L160, L182, L183, L186, L223**）。
   - **统一方案**：将全部 280 条统一为**空安全**的直接属性形式 `msg.MsgXxx?.C?.handle(netService, clusterClient, connectionId)`，并移除 L3 不再使用的 `using Twgs.Common.Proto.Accessors.NsCommonProto.NsNetMessage;`。
   - **顺带细节**：`Twgs.Common/src/Net/NetRequestLimiter.cs:421` 参数名 `_` 统一为 `msg`（与其余 279 个重载保持一致）。

---

## 7. 分阶段实施清单（每 Phase 可独立编译通过）

### Phase 1：客户端日志懒求值、收包去 `toJson()` 与异步回调异常隔离
- **涉及仓库**：`TinyWarsClientInVite`
- **改动文件**：
  - `src/Logger.ts`（新增 `isLogEnabled()` / `isDebugEnabled()`，防护 `dump()`）
  - `src/networks/WebsocketConnection.ts`（L151–L163 懒求值日志）
  - `src/networks/Manager.ts`（`getResponseErrorCode()` 替代 `sData?.toJson()`；`MsgListener.callback` 支持 `void | Promise<void>`；`dispatchWithContainer` 隔离同步/异步异常）
  - `src/singlePlayerMode/model/SpmProxy.ts`（L43–L50 `_onMsgSpmGetAllWarSaveSlotTimestamps` 补 `async`/`await`）
  - 新增/补充客户端回归测试（见第 8 节）
- **验证命令**：
  ```powershell
  npm run check
  node --experimental-vm-modules --test tests/internal-modules.test.mjs tests/network-lang-store.test.mjs tests/notifications-dispatcher.test.mjs tests/infra-batch1.test.mjs tests/timer-heartbeat.test.mjs
  ```

### Phase 2：服务端 18 处 `.AsParallel()` 修复 + 死方法与 `NmhPublics.cs` 统一
- **涉及仓库**：`TinyWarsGameServerCs`
- **改动文件**：
  - 分类 A/B/C 共 10 个文件中的全部 18 处 `.AsParallel()`（见第 5.2 节）
  - `Twgs.MainServer/src/netMessageHandler/chat/NmhChatAddMessage.cs`（删除 `updateChatReadProgress` 及孤立 `using`）
  - `Twgs.MainServer/src/netMessageHandler/NmhPublics.cs`（全部 280 条统一为 `msg.MsgXxx?.C?.handle(...)`，删多余 `using`）
- **验证命令**：
  ```powershell
  dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet
  dotnet test TinyWarsGameServerCs.sln --no-build --verbosity minimal
  ```

### Phase 3：三仓死协议清理与产物重生成
- **涉及仓库**：`TinyWarsExternals` -> `TinyWarsClientInVite` + `TinyWarsGameServerCs`
- **执行顺序**：
  1. 编辑 `CommonProto.proto`（`reserved 487;`、`reserved 122;`，删除 3 组消息定义）。
  2. 执行 `ProtoGenerator/publish.bat` 并核查日志与三仓 diff。
  3. 编辑 `UserGameManagementPanel.exml`，执行 `UiSkinGenerator/publish.bat`（确认 `fail: 0`）并核查 `AllSkins.json` 定点 diff。
  4. 清理客户端代码（`GmProxy.ts`、`UserGameManagementPanel.ts`、`MmMainMenuPanel.ts`、`Mapping.ts`、`RwProxy.ts`）。
  5. 清理服务端代码（`NetRequestLimiter.cs`，可选 `GrainReplayManager.cs` 注释段）。
- **验证命令**：三仓联合执行第 8 节全量检查与关键字归零断言。

---

## 8. 自动化测试与验收方案

### 8.1 客户端自动化测试（`TinyWarsClientInVite`）
新增或扩展测试（推荐在 `tests/network-lang-store.test.mjs` 或独立新测试 `tests/net-pre-rpc-fixes.test.mjs` 中覆盖）：
1. **日志懒求值**：在 `LOG_LEVEL = Off`（非 `DEVELOP`）环境下向 `WebsocketConnection` 投递二进制帧，断言 `msgData.toJson()` **调用次数为 0**。
2. **`getResponseErrorCode`**：
   - 带 `errorCode > 0` 的 `S` 消息（如 `MsgCommonHeartbeat`）在不调用 `toJson()` 的前提下正确触发 `_feedbackHandler.onServerError(errorCode)`；
   - `Common_RequestTooFrequent_0001` 与 `MsgMpwCommonHandleBoot` 保持原有静音语义；
   - 无 `getErrorCode()` 的纯 Push 消息（如 `MsgMpwCommonBroadcastGameStart`）不抛异常、不触发 `onServerError`。
3. **异常隔离**：
   - 同步抛错监听器：被捕获并记 `Logger.error`，同消息后续监听器仍正常执行。
   - `async` reject 监听器：拒绝被捕获并记 `Logger.error`，**不触发** `unhandledrejection`。
4. **`SpmProxy._onMsgSpmGetAllWarSaveSlotTimestamps` 时序**：断言 `"MsgSpmGetAllWarSaveSlotTimestamps"` 派发发生在 `updateOnMsgSpmGetAllWarSaveSlotTimestamps` resolved 之后。

运行必跑回归集：
```powershell
npm run check
node --experimental-vm-modules --test tests/internal-modules.test.mjs tests/network-lang-store.test.mjs tests/notifications-dispatcher.test.mjs tests/infra-batch1.test.mjs tests/timer-heartbeat.test.mjs
```

### 8.2 服务端自动化验证（`TinyWarsGameServerCs`）
```powershell
dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet
dotnet test TinyWarsGameServerCs.sln --no-build --verbosity minimal
```
（确认原有 34/34 xUnit 测试全部通过，0 新增编译警告与错误。）

### 8.3 静态归零验收断言（Windows PowerShell）
```powershell
# 1. 服务端 .AsParallel() 归零
Select-String -Path (Get-ChildItem d:\Project\TinyWars\TinyWarsGameServerCs -Recurse -Filter *.cs | Where-Object { $_.FullName -notmatch '\\(bin|obj)\\' }).FullName -Pattern 'AsParallel'

# 2. 三仓死消息零残留（忽略 ServerErrorCode.ts / ServerErrorCode.cs 中保留的历史错误码枚举）
Select-String -Path (Get-ChildItem d:\Project\TinyWars\TinyWarsClientInVite\src -Recurse -Filter *.ts | Where-Object { $_.Name -ne 'ServerErrorCode.ts' }).FullName -Pattern 'MsgGmDeleteSpmAllScoreAndReplay|MsgMmReloadAllMaps|MsgReplayGetReplayIdArray|_btnDeleteAllSpmRank'
Select-String -Path (Get-ChildItem d:\Project\TinyWars\TinyWarsGameServerCs -Recurse -Filter *.cs | Where-Object { $_.FullName -notmatch '\\(bin|obj)\\' -and $_.Name -ne 'ServerErrorCode.cs' }).FullName -Pattern 'MsgGmDeleteSpmAllScoreAndReplay|MsgMmReloadAllMaps|MsgReplayGetReplayIdArray|updateChatReadProgress'
```
预期：以上三条命令均**零命中**。

---

## 9. 关键实现陷阱与不变量汇总（Pitfalls & Invariants）

1. **`ProtoGenerator/publish.bat` 静默吞错**：中间命令失败仍可能返回退出码 `0`，务必人工检查完整输出与 `MessageCodes.ts`、`src/proto/schema/`、`Twgs.Common/src/proto/accessors/`、`CommonProto.dll` 四处更新状态。
2. **Proto edition `2024` 禁止引号 `reserved`**：只写 `reserved 487;` 与 `reserved 122;`，绝不写 `reserved "MsgXxx";`。
3. **Orleans Grain 内严禁 `Parallel.ForEachAsync`**：会脱离单线程 `TaskScheduler` 造成线程安全事故；Grain 内并发调用一律用 `Task.WhenAll` 或 `Chunk(N)` + `Task.WhenAll`。
4. **DB 查询禁用无界 `Task.WhenAll`**：`NmhUserGetPublicInfoArray.cs`（最多 999 次 `checkHasUser`）与 `GrainMpwManager.OnActivateAsync` 均须保持普通顺序 `foreach` 以保护 MySQL 连接池。
5. **`exeAtSetMapPool` 必须保序**：改用 `Chunk(16)` + `Task.WhenAll` 后按原顺序检查 `null` 返回值并提早报错返回，同时避免 O(N²) 重排。
6. **`UserGameManagementPanel` 按钮与皮肤必须联动清理**：只删 `GmProxy.ts` 会导致 `tsc` 报错；只改 `.ts` 不改 `.exml` 会留下失效按钮；严禁手改 `AllSkins.json`，必须走 `UiSkinGenerator/publish.bat` 并核实 `fail: 0`。
7. **`NmhPublics.cs` 空安全升级**：统一改为 `msg.MsgXxx?.C?.handle(...)`（多一个 `?`），防止畸形空 `C` 包触发 `NullReferenceException`。
8. **Doc 1 严禁越界提前做 Doc 2 的改动**：不要在 Doc 1 顺手删 `BarrierAccessor`、`updateOnFailed*`、`instanceof MsgMpwCommonHandleBoot` 或改写发送端 `.toJson()`，避免两份实施单交叉冲突。
