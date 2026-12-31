# Phase 0D-3：聊天增量同步、活跃 ID 对账、数据库索引与 Grain 漂移修复设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录引入 React + Tailwind 之前 **Phase 0D-3**（三仓联动：原地扩展 `MsgChatGetAllMessages` 支持游标增量与 packed `activeMessageIdList` 对账、`ChatMessage` 三组二级索引幂等迁移、修复 `NmhChatDeleteMessage` 与 14 天过期清理的 Grain 内存漂移、并发删帖防伪缺口、`Chat_Store` 去重/排序/50 条封顶/水位线状态、`Chat_Gateway` 单飞/代际防乱序与缺口单次回退全量）的精确设计与验收方案。  
> **对齐状态**：已于 2026-12-27 完成三仓只读审计并通过 `/grill-me` 确认全部 5 项核心决策，可直接进入实施。  
> **前置假设**：[phase0a-react-runtime-hardening.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0a-react-runtime-hardening.md)（Phase 0A）、[phase0b-auth-session-reconnect.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0b-auth-session-reconnect.md)（Phase 0B）、[phase0c-core-board-split-and-react-prep.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0c-core-board-split-and-react-prep.md)（Phase 0C）、[phase0d1-res-manifest-slim-and-board-resolver.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0d1-res-manifest-slim-and-board-resolver.md)（Phase 0D-1）与 [phase0d2-lobby-badge-aggregation.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/phase0d2-lobby-badge-aggregation.md)（Phase 0D-2）均已验收通过。

---

## 1. 背景、目标、已确认的 5 项关键决策与非目标（Goals & Non-Goals）

### 1.1 背景与目标
前端计划将除**战场棋盘**与**全屏交互式地图预览**外的全部 UI 重构为 **React + Tailwind**（不做 URL 路由），Egret 仅保留战场棋盘与地图预览渲染。  
当前聊天同步链路存在以下结构性瓶颈与一致性隐患：

1. **会话内重连全量重拉**：[Users/Model.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/users/Model.ts#L553) 在每次登录与断线自动重连（`isAutoRelogin`）时都无条件调用 [Chat/Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/Gateway.ts#L44-L52) 的 `reqGetAllMessages()`（超时长达 `60_000ms`）；服务端 [NmhChatGetAllMessages.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/chat/NmhChatGetAllMessages.cs#L42-L57) 每次都把 7 类 Grain 汇总的 14 天内全部聊天正文一次性查库下发。
2. **`ChatMessage` 缺少二级索引**：[StoreForChatMessage.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForChatMessage.cs#L31-L44) 建表仅声明 `PRIMARY KEY (messageId)`，导致冷 Grain 激活、14 天过期清理以及删房/终局清理全在做全表扫描。
3. **存量 Grain 内存漂移**：
   - [NmhChatDeleteMessage.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/chat/NmhChatDeleteMessage.cs#L43-L60) 删除 MySQL 行并广播后，**未同步从所属 Grain 的 `_chatMessageIdList` 移除该 `messageId`**；
   - [ChatCleanupHostedService.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Helpers/ChatCleanupHostedService.cs#L24-L27) 调用 [GrainChatManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Chat/GrainChatManager.cs#L45-L52) 的 `deleteExpiredMessages()` 删库并重建索引后，**已激活的聊天/房间/战局 Grain 内存仍残留过期 ID**。
4. **`Chat_Store` 与 `Chat_Gateway` 并发一致性欠缺**：[Chat/Store.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/Store.ts#L164-L194) 的 `addMessage` 不做 `messageId` 去重、排序或每桶 50 条封顶；`Chat_Gateway` 无单飞（in-flight dedup）与代际防乱序，实时推送 `MsgChatAddMessage` 与在途拉取并发时可能产生重复消息或旧回包覆盖新状态。
5. **幽灵未读红点风险**：Phase 0D-2 已将大厅聊天红点直接派生自 `Chat_Store.hasAnyUnread`；若断线期间删帖、过期清理、房间销毁或每桶 50 条裁剪未被增量同步对账，会残留幽灵未读红点。

Phase 0D-3 的目标是在**不改动任何 `.exml` 皮肤、不改动 IndexedDB 版本与结构**的前提下，原地扩展 `MsgChatGetAllMessages` 支持游标增量同步 + packed `activeMessageIdList` 精确剪枝 + 缺口单次回退全量，幂等补齐 MySQL 三组二级索引，根治存量 Grain 内存漂移，并让 `Chat_Store` / `Chat_Gateway` 具备面向 React 的幂等合并、单飞与水位线保护能力。

### 1.2 已确认的 5 项关键决策（2026-12-27）

| # | 议题 | 已选方案 | 核心决定 |
|---|------|----------|----------|
| 1 | 客户端缓存边界 | **方案 A：纯内存会话内增量** | 零 IndexedDB 改动（不触发 [IndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L75-L83) 升版删库重建 19 个既有库）；冷登录或切换账号发 `sinceMessageId = 0` 拉取一次全量基线；同会话内断线重连（`isAutoRelogin`）走 `sinceMessageId` 增量同步；登出/切号自动清空重置。 |
| 2 | 服务端拉取路径与索引 | **方案 A：保留 Grain 聚合 + 内存过滤 + 幂等补二级索引** | 保留 `NmhChatGetAllMessages` 既有的 7 类 Grain 权限与 50 条窗口聚合（单一真相源、零权限漂移）；内存过滤 `id > sinceMessageId` 后再调 `StoreForChatMessage.getMessages`，无新消息时 **0 次 MySQL 查询** 直接返回；在 `StoreForChatMessage.init()` 中按 `INFORMATION_SCHEMA.STATISTICS` 幂等补齐 3 个二级索引（并在 `CREATE TABLE IF NOT EXISTS` 中同步声明给新库）。 |
| 3 | 删除与一致性对账 | **方案 A：packed `activeMessageIdList` 精确剪枝 + 修复 Grain 内存漂移** | 增量回包附带 packed varint `activeMessageIdList`（1000 条仅约 2–3 KB），一次剪清撤回/删帖、终局、房间销毁、50 条裁剪与过期清理；同步修复 `NmhChatDeleteMessage` 与 `GrainChatManager.deleteExpiredMessages()` 的 Grain 内存漂移；增量模式构造 `effectiveActiveIds` 防并发删帖伪缺口；客户端仅剪枝 `messageId <= serverWatermark` 的缺失消息，保护飞行中并发到达的实时推送。 |
| 4 | 客户端编排与触发时机 | **方案 A：`Chat_Gateway` 内收口单飞/防乱序 + 手动刷新强制全量逃生阀** | 不新建 `Chat_SyncController`，零新增 `src/internal.ts` 模块与 `DomainReadModelRegistry` 条目；`Chat_Gateway.reqGetAllMessages(options?: { readonly forceFull?: boolean })` 内建单飞、`_syncGeneration` 代际防乱序与断连/登出监听；登录/重连自动走智能增量；[ChatPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/view/ChatPanel.ts#L234-L243) 手动刷新保留 30s 冷却并改调 `{ forceFull : true }` 作为紧急全量重建逃生阀；增量同步绝不弹私聊/战局刷屏 Toast。 |
| 5 | 协议形态与历史缺口自愈 | **方案 A：原地扩展 `MsgChatGetAllMessages` + 缺口单次回退全量** | 原地扩展 `CommonProto.proto` L5261–5271（`C` 仅增 `int32 sinceMessageId = 1;`；`S` 增 `bool isIncremental = 3;` 与 `repeated int32 activeMessageIdList = 4;`），不新增 `MessageCode`、`ServerErrorCode` 或限流器；增量合并剪枝后若发现 `activeMessageIdList` 中仍有本地缺失 ID（如中途加入有历史聊天的新房间、刚获图委权限、或断连瞬间漏推），自动发 **1 次** `forceFull: true` 全量补齐（带 `allowGapFallback: false` 硬守卫防死循环）。`MsgChatGetAllReadProgressList` 与 `.exml` 保持不变。 |

### 1.3 显式非目标（Non-Goals）
以下事项均不属于 Phase 0D-3，**施工时严禁顺手改动**：
- **Phase 0D-4**：MPW 战局摘要、6 类房间详情、用户 Brief/OnlineState、观战信息批量接口、`NetRequestLimiter` 调优、`ReadResource` / `CachedDataAccessor` 微任务合批器。
- **Phase 0E**：全量 `MainRoute` 收口、`WarHudStore` / `MeEditorStore`、`BwCursorView` 快捷键剥离、`LocalGateway` 返回值统一、`Egret_Web` WebGL Context Lost 修复、无 URL 路由统一返回协议。
- 修改 `LocalData_IndexedDbAccessor` 或 `LocalData_Utils.getNewDatabaseVersion()`（保持版本 `9` 不变）；为聊天引入 IndexedDB 持久化。
- 修改 `MsgChatGetAllReadProgressList` / `StoreForChatReadProgress` 或 `MsgChatAddMessage` / `MsgChatUpdateReadProgress` 协议定义。
- 新增 `MessageCode`、`ServerErrorCode` 或运行 `ErrorCodeGenerator`；新增 `Chat_SyncController` 或修改 `src/internal.ts` 导出顺序。
- 修改任何 `.exml` 皮肤、`src/assets/resource/AllSkins.json`、安装 React/Tailwind、修改任何仓库根 `README.md`；未获明确指令时执行 `git stage` / `git commit`。

---

## 2. 三仓现状审计总览

| 仓库 | 文件 / 模块 | 行号与现状事实 | Phase 0D-3 改动职责 | 受影响既有测试 |
|------|-------------|----------------|---------------------|----------------|
| `TinyWarsExternals` | [CommonProto.proto](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto#L5261-L5271) | edition `"2024"`，`MessageContainer` L4057（`MsgChatGetAllMessages = 81`）；`C` 为空，`S` 含 `errorCode = 1` 与 `messageList = 2` | 原地增加 `C.sinceMessageId = 1`、`S.isIncremental = 3`、`S.activeMessageIdList = 4`（packed varint）；运行 `publish.bat` | — |
| `TinyWarsGameServerCs` | [StoreForChatMessage.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForChatMessage.cs) | L27 `init()` 仅建主键；L150 `deleteMessage`、L159 `deleteMessages`、L165 `deleteAllExpiredMessages`、L173 `checkAndDeleteOwnMessage`；L392 `getMessages` 无 `ORDER BY` | 建表与 `INFORMATION_SCHEMA.STATISTICS` 幂等补齐 3 组二级索引；新增 `ChatMessageMeta` 与 `IChatMessageRepository` / `setRepositoryForTest`；新增 `*AndReturnMeta` 与水位线版 `deleteAllExpiredMessages`；`getMessages` 增加 `ORDER BY messageId ASC` | 新增 `ChatIncrementalSyncTests.cs` |
| `TinyWarsGameServerCs` | [IGrainChatManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Interfaces/src/Chat/IGrainChatManager.cs)、[GrainChatManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Chat/GrainChatManager.cs#L44-L52) | `deleteExpiredMessages()` 删库后只重建自身目标集，未记录已清理水位线 | 增加单调递增内存水位线 `_purgedUpToMessageId` 与 `getPurgedUpToMessageId()` | 新增 `ChatIncrementalSyncTests.cs` |
| `TinyWarsGameServerCs` | `IGrainChat{Private,PublicChannel,MapReview}` + `GrainChat{Private,PublicChannel,MapReview}`<br>`IGrain{Mcr,Ccr,Mfr}Room` + `Grain{Mcr,Ccr,Mfr}Room`<br>`IGrainMpwWar` + `GrainMpwWar` | 全部维护 `_chatMessageIdList`（或 `_warAndTeamChatMessageIdDict` / `_warAndSelfChatMessageIdDict`），但缺少 `removeChatMessageId` 方法；`IGrain{Mcr,Ccr,Mfr}Manager.cs:13` 已有 `checkHasRoom`，`IGrainMpwManager.cs:24` 已有 `checkHasWar` | 各自新增 `removeChatMessageId` 幂等移除方法（`GrainMpwWar` 同时接受 `toCategory, toTarget, messageId`） | 新增 `ChatIncrementalSyncTests.cs` |
| `TinyWarsGameServerCs` | [NmhChatDeleteMessage.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/chat/NmhChatDeleteMessage.cs#L41-L60) | 删库后仅广播，不清理所属 Grain 内存列表 | 改调 `*AndReturnMeta` 并路由调用所属 Grain `removeChatMessageId`（对 War/Room 先查 `checkHasWar`/`checkHasRoom`） | 新增 `ChatIncrementalSyncTests.cs` |
| `TinyWarsGameServerCs` | [NmhChatGetAllMessages.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/chat/NmhChatGetAllMessages.cs) | 全量收集 `messageIdBag` 后查 DB，无水位线/增量/空查短路 | 读取 `sinceMessageId` 与 `purgedUpToMessageId`，去重排序过滤；增量无新消息时 **0 次 DB 查询**；回填 `isIncremental` 与防伪缺口 `effectiveActiveIds` | 新增 `ChatIncrementalSyncTests.cs` |
| `TinyWarsClientInVite` | [src/chat/Constants.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/Constants.ts) | `Common` 含 `MaxMessageLength`、`MaxErrorLength`、`TeamDivider`，无 `HistoryMessageCount` | 新增 `HistoryMessageCount = 50`（对齐服务端 `GcChat.Constants.HistoryMessageCount`） | — |
| `TinyWarsClientInVite` | [src/chat/Store.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/Store.ts) | 无同步水位线；`addMessage` 不去重/不排序/不封顶；`DomainReadModelRegistry` 注册为 `user` | 扩展快照（`hasSyncedMessages`、`syncedUserId`、`lastSyncedMessageId`）；升级 `addMessage`/`setAllMessages`（去重、升序、50 条封顶）；新增 `applyIncrementalSync` 与 `selectMissingMessageIds` | 需更新 `tests/chat-store.test.mjs:149-169` |
| `TinyWarsClientInVite` | [src/chat/Provider.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/Provider.ts) | 仅暴露 `setAllMessages` | 向 `Chat_Store.setAllMessages` 传入 `Users_Model.getSelfUserId()`；新增 `applyIncrementalMessages` 返回缺失 ID 列表 | `tests/chat-store.test.mjs` |
| `TinyWarsClientInVite` | [src/chat/Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/Gateway.ts) | `reqGetAllMessages()` 无参、无单飞、无代际防乱序、无 `resetForTest()` | 升级 `reqGetAllMessages({ forceFull })`、单飞 + `forceFull` 升级重跑、`_syncGeneration`、监听断连/登出、`allowGapFallback` 单次回退、新增 `resetForTest()` | 守卫 `tests/ws-rpc-manager.test.mjs:559`<br>新增 `tests/chat-gateway-sync.test.mjs` |
| `TinyWarsClientInVite` | [ChatPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/view/ChatPanel.ts#L234-L243)<br>[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L277-L327) | `ChatPanel._onTouchedBtnRefresh()` 调无参 `reqGetAllMessages()`；`AppCore.resetForTest()` 未重置 `Chat_Gateway` | 刷新按钮改为 `{ forceFull : true }`；`AppCore.resetForTest()` 增调 `Chat_Gateway.resetForTest()` | `tests/app-core-bootstrap.test.mjs` |

> **关键守卫提前预警**：
> 1. [tests/ws-rpc-manager.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ws-rpc-manager.test.mjs#L559) 显式断言 `assertHasTimeout('src/chat/Gateway.ts', 'reqGetAllMessages', '60_000')`，升级 `reqGetAllMessages` 时**必须保留** `timeoutMs : 60_000` 字面量。
> 2. [tests/ws-rpc-manager.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ws-rpc-manager.test.mjs#L569-L592) 校验 `clientPushFiles.size === 23` 与唯一 Push 数 `=== 97`；Phase 0D-3 不增删任何 Push 监听，计数保持 **`23` 文件 / `97` 消息**不变。
> 3. [tests/domain-read-models-lifecycle.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-lifecycle.test.mjs#L329) 校验 `LIST_STORE_MANIFEST`（含 `['Chat_Store', 'user']`）与 `CONTROLLER_MANIFEST`（仅 `['Lobby_BadgeController', 'user']`）；Phase 0D-3 不新增 Controller，均保持不变。
> 4. [tests/chat-store.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/chat-store.test.mjs#L149-L169) 当前断言重复 `addMessage(messageId: 777)` 后数组长度为 `2`；Phase 3 必须同步更新为断言幂等去重 + 升序 + 50 条封顶。

### 2.1 目标架构与增量同步时序图

```mermaid
flowchart TD
    subgraph Server["TinyWarsGameServerCs"]
        NMH_GET["NmhChatGetAllMessages (sinceMessageId)"]
        NMH_DEL["NmhChatDeleteMessage (*AndReturnMeta)"]
        CLEAN["ChatCleanupHostedService"]
        MGR["GrainChatManager (_purgedUpToMessageId)"]
        GRAINS["7类 Grain (_chatMessageIdList)"]
        DB["StoreForChatMessage (MySQL + 3组二级索引)"]
    end

    subgraph Client["TinyWarsClientInVite (Core)"]
        UI_TRIG["Users_Model (登录/重连) & ChatPanel (30s刷新)"]
        GW["Chat_Gateway (单飞 / 代际 / 缺口1次回退)"]
        PROV["Chat_Provider (桶路由转换)"]
        STORE["Chat_Store (水位线 / 去重排序 / 50条封顶)"]
        BADGE["Lobby_BadgeStore (派生 hasUnreadChat)"]
    end

    UI_TRIG --> GW
    GW -->|"MsgChatGetAllMessages.C (sinceMessageId)"| NMH_GET
    NMH_GET --> MGR
    NMH_GET --> GRAINS
    NMH_GET -->|"仅 newIds 非空时查库"| DB
    NMH_DEL --> DB
    NMH_DEL -->|"removeChatMessageId (War/Room先checkHas)"| GRAINS
    CLEAN --> MGR
    MGR -->|"deleteAllExpiredMessages (maxExpiredId)"| DB
    NMH_GET -->|"S (messageList + isIncremental + activeMessageIdList)"| GW
    GW --> PROV
    PROV --> STORE
    STORE -->|"selectMissingMessageIds"| GW
    STORE -->|"subscribe"| BADGE
```

```mermaid
sequenceDiagram
    participant C as "Client (Chat_Gateway)"
    participant S as "Chat_Store"
    participant G as "NmhChatGetAllMessages"
    participant M as "GrainChatManager & 7 Grains"
    participant DB as "MySQL (ChatMessage)"

    Note over C,DB: 1. 冷登录 / 切账号 / 手动强制刷新
    C->>G: reqGetAllMessages(sinceMessageId = 0)
    G->>M: 汇总 7 类 Grain messageIdBag + purgedUpToMessageId
    G->>DB: SELECT ... WHERE messageId IN (activeIds) ORDER BY messageId ASC
    G-->>C: S { isIncremental: false, messageList, activeMessageIdList }
    C->>S: setAllMessages(entries, selfUserId, serverWatermark)

    Note over C,DB: 2. 会话内断线自动重连 (无新消息典型路径)
    C->>G: reqGetAllMessages(sinceMessageId = lastSyncedMessageId)
    G->>M: 汇总 activeIds，过滤 id > purgedUpToMessageId
    Note over G: newIds = activeIds.filter(id > sinceMessageId) 为空 (0 DB 查询)
    G-->>C: S { isIncremental: true, messageList: [], activeMessageIdList }
    C->>S: applyIncrementalSync (仅剪枝 id <= watermark 且不在 activeIds 的消息)

    Note over C,DB: 3. 增量检测到本地历史缺口 (如刚加入有历史聊天的新房间)
    S-->>C: missingIds.length > 0
    C->>G: 自动补发 1 次 forceFull (sinceMessageId = 0, allowGapFallback = false)
    G-->>C: 全量基线 (防死循环守卫禁止二次回退)
```

---

## 3. 协议增量改动（`TinyWarsExternals`）

文件：[CommonProto.proto](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto#L5261-L5271)（edition `"2024"`，原地扩展 `MessageContainer.MsgChatGetAllMessages = 81`，**不新增 `MessageCode` 或字段号冲突**）。

```protobuf
    message MsgChatGetAllMessages {
        message C {
                     int32              sinceMessageId      = 1;
        }
        message S {
                     int32              errorCode           = 1;
            repeated Chat.ChatMessage   messageList         = 2;
                     bool               isIncremental       = 3;
            repeated int32              activeMessageIdList = 4;
        }

                 C c = 1;
                 S s = 2;
    }
```

**编码与兼容性说明**：
- `edition = "2024"` 下 `repeated int32` 默认使用 **packed varint** 编码，`1000` 个活跃 `messageId` 仅占约 `2–3 KB`。
- `sinceMessageId` 缺省或 `<= 0` 一律视为全量请求（`isIncremental = false`）。
- `isIncremental = false` 时 `activeMessageIdList` 仍可回填实际查出的 `messageId` 升序列表（便于统一水位线计算与调试观察）。
- **生成步骤**：在 `d:\Project\TinyWars\TinyWarsExternals\utils\ProtoGenerator\` 下执行 `& $env:ComSpec /c publish.bat`（注意按仓库规则先核对无 `index.ts` 未编译变动），同步生成：
  - `../TinyWarsClientInVite/src/proto/schema/`（及 `MessageCodes.ts` 保持 `MsgChatGetAllMessages = 81` 不变）
  - `../TinyWarsGameServerCs/Twgs.Common/src/proto/accessors/`
  - `../TinyWarsExternals/serverDependencies/CsharpDll/CommonProto.dll`

---

## 4. 服务端改动设计（`TinyWarsGameServerCs`）

### 4.1 `StoreForChatMessage.cs`：三组二级索引迁移、`ChatMessageMeta`、测试接缝与水位线清理

文件：[StoreForChatMessage.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForChatMessage.cs)

1. **新增元数据 DTO 与测试仓储接口**（风格对齐 [StoreForUserSession.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUserSession.cs#L20-L59)）：
   ```csharp
   public readonly record struct ChatMessageMeta(
       int MessageId,
       int FromUserId,
       int ToCategory,
       int ToTarget
   );

   internal interface IChatMessageRepository {
       Task<ChatMessageMeta?>  deleteMessageAndReturnMetaAsync(int messageId);
       Task<ChatMessageMeta?>  checkAndDeleteOwnMessageAndReturnMetaAsync(int messageId, int userId);
       Task<int>               deleteAllExpiredMessagesAndReturnMaxIdAsync(uint cutoffTimestamp);
       Task<List<ChatMessage>> getMessagesAsync(IReadOnlyList<int> messageIds);
   }
   ```
   提供 `internal static void setRepositoryForTest(IChatMessageRepository? repository)` 供 `Twgs.MainServer.Tests` 隔离单测（默认回落 MySQL 实现）。

2. **三组二级索引（新库建表 + 老库 `INFORMATION_SCHEMA.STATISTICS` 幂等补齐）**：
   - 在 `init()`（L27）的 `CREATE TABLE IF NOT EXISTS ChatMessage (...)` 中同步声明：
     ```sql
     PRIMARY KEY ({K.MessageId}),
     KEY idx_cat_target_msg ({K.ToCategory}, {K.ToTarget}, {K.MessageId}),
     KEY idx_cat_from_target_msg ({K.ToCategory}, {K.FromUserId}, {K.ToTarget}, {K.MessageId}),
     KEY idx_timestamp ({K.Timestamp})
     ```
   - 紧随建表后调用 `ensureIndexesAsync()`：对上述 3 个索引名逐个查询 `INFORMATION_SCHEMA.STATISTICS`（`WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = LOWER(@tableName) AND LOWER(INDEX_NAME) = LOWER(@indexName)`，对齐 [StoreForUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Stores/StoreForUser.cs#L183-L202) 的迁移惯例）；仅在不存在时执行 `ALTER TABLE ChatMessage ADD INDEX <name> (...)`。
   - **索引覆盖收益**：
     - `idx_cat_target_msg`：加速 `GrainChatPublicChannel` / `GrainChatMapReview` / `GrainMcrRoom` / `GrainCcrRoom` / `GrainMfrRoom` / `GrainMpwWar` 冷激活与删房清理（覆盖索引扫描）；
     - `idx_cat_from_target_msg`：加速 `GrainChatPrivate` 双向查询与 `getUserIdDictForPrivateChat()`；
     - `idx_timestamp`：加速 `deleteAllExpiredMessages()` 过期扫描。

3. **删帖返回元数据（用于精确清理所属 Grain 内存）**：
   - 新增 `deleteMessageAndReturnMeta(int messageId)`：同一连接内先 `SELECT messageId, fromUserId, toCategory, toTarget FROM ChatMessage WHERE messageId = @messageId`；若存在则 `DELETE FROM ChatMessage WHERE messageId = @messageId` 并返回 `ChatMessageMeta`（不存在返回 `null`）。
   - 新增 `checkAndDeleteOwnMessageAndReturnMeta(int messageId, int userId)`：同上先查元数据，仅当 `meta.FromUserId == userId` 时执行 `DELETE FROM ChatMessage WHERE messageId = @messageId AND fromUserId = @userId`，受影响行数 `> 0` 才返回 `meta`，否则返回 `null`。
   - 保留原 `deleteMessage` / `checkAndDeleteOwnMessage` 以免影响未触碰调用方（或内部委托）。

4. **水位线版 14 天过期清理（L165）**：
   - 保留 `deleteAllExpiredMessages()` 签名兼容或改为 `deleteAllExpiredMessagesAndReturnMaxId()`（由 `GrainChatManager.deleteExpiredMessages()` 调用）：
     ```sql
     SELECT COALESCE(MAX(messageId), 0)
     FROM ChatMessage
     WHERE timestamp < @cutoffTimestamp;
     ```
     若 `maxExpiredId > 0`，执行：
     ```sql
     DELETE FROM ChatMessage
     WHERE messageId <= @maxExpiredId;
     ```
     并返回 `maxExpiredId`；若 `maxExpiredId == 0`，**跳过 `DELETE`** 并返回 `0`。
   - **单调性前提核验**：`messageId` 为 `AUTO_INCREMENT` 且 `timestamp` 在 `addMessage` 时取服务端当前单调墙钟，因此 `DELETE WHERE messageId <= @maxExpiredId` 等价于“按时间水位线批量裁断”，且能用一个单一整数 `_purgedUpToMessageId` 让所有已激活 Grain 瞬间过滤掉过期 ID，无需逐个唤醒成百上千个空闲 Grain。

5. **`getMessages(IReadOnlyList<int> messageIds)`（L392–416）**：
   - 空数组直接返回 `[]`；
   - 增加 `ORDER BY {K.MessageId} ASC`（保证回包稳定升序）；
   - 将 SQL 的 `IN (...)` 改用去重正整数集合（`messageIds.Distinct()`；如沿用拼接需先确保类型为 `int`，零注入风险）。

### 4.2 Grain 接口与实现：单调水位线与精确 ID 移除

| 接口文件 | 实现文件 | 新增签名与行为 |
|----------|----------|----------------|
| [IGrainChatManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Interfaces/src/Chat/IGrainChatManager.cs) | [GrainChatManager.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Chat/GrainChatManager.cs) | 新增 `Task<int> getPurgedUpToMessageId();`（返回内存 `_purgedUpToMessageId`）；`deleteExpiredMessages()` 改为调用 `deleteAllExpiredMessagesAndReturnMaxId()` 并更新 `this._purgedUpToMessageId = Math.Max(this._purgedUpToMessageId, maxExpiredId);`（同时保留重建 `_targetSetForMapReviewChat` 与 `_userIdDictForPrivateChat`）。 |
| [IGrainChatPrivate.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Interfaces/src/Chat/IGrainChatPrivate.cs) | [GrainChatPrivate.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Chat/GrainChatPrivate.cs) | 新增 `Task removeChatMessageId(int messageId);` → `this._chatMessageIdList.Remove(messageId); return Task.CompletedTask;` |
| [IGrainChatPublicChannel.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Interfaces/src/Chat/IGrainChatPublicChannel.cs) | [GrainChatPublicChannel.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Chat/GrainChatPublicChannel.cs) | 同上。 |
| [IGrainChatMapReview.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Interfaces/src/Chat/IGrainChatMapReview.cs) | [GrainChatMapReview.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Chat/GrainChatMapReview.cs) | 同上。 |
| [IGrainMcrRoom.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Interfaces/src/Rooms/IGrainMcrRoom.cs) | `GrainMcrRoom.cs`（L45, L128 附近） | `await this._checkAndInit(); if (!this._isRoomDeleted) { this._chatMessageIdList.Remove(messageId); }` |
| [IGrainCcrRoom.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Interfaces/src/Rooms/IGrainCcrRoom.cs) | `GrainCcrRoom.cs`（L46, L129 附近） | 同上。 |
| [IGrainMfrRoom.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Interfaces/src/Rooms/IGrainMfrRoom.cs) | `GrainMfrRoom.cs`（L49, L132 附近） | 同上。 |
| [IGrainMpwWar.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Interfaces/src/Wars/IGrainMpwWar.cs) | [GrainMpwWar.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Wars/GrainMpwWar.cs#L64-L65) | 新增 `Task removeChatMessageId(int toCategory, int toTarget, int messageId);`：`await this._checkAndInit(); if (this._isWarDeleted) return;`；按 `toCategory == WarAndTeam` 或 `WarAndSelf` 选定 `_warAndTeamChatMessageIdDict` / `_warAndSelfChatMessageIdDict`，移除对应 `toTarget` 列表中的 `messageId`（列表为空时顺手 `Remove(toTarget)`）。 |

> **Silo 重启说明**：`_purgedUpToMessageId` 为纯内存字段；Silo 重启时全部 Grain 均重新从已清理过的 MySQL 表冷激活，天然不含任何过期 ID，无需持久化该字段。

### 4.3 `NmhChatDeleteMessage.cs`：删库后同步清理所属 Grain

文件：[NmhChatDeleteMessage.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/chat/NmhChatDeleteMessage.cs#L41-L60)

- 管理员/房管路径（`isAdmin || isChatManager`）：调用 `StoreForChatMessage.deleteMessageAndReturnMeta(messageId)`；若返回非空 `meta`，`await removeMessageIdFromOwningGrainAsync(clusterClient, meta)`；无论 `meta` 是否为空（保持原“删不存在 ID 不报错”的幂等语义），均照常 `replyAndBroadcastToOthers`。
- 普通用户路径：调用 `StoreForChatMessage.checkAndDeleteOwnMessageAndReturnMeta(messageId, requesterUserId)`；若返回 `null` 则回复 `ExeChatDeleteMessage_ExeWithSocket_0001`；若非空则 `await removeMessageIdFromOwningGrainAsync(clusterClient, meta)` 再 `replyAndBroadcastToOthers`。
- **`removeMessageIdFromOwningGrainAsync` 路由规则**（按 `meta.ToCategory` 精确命中单一所属 Grain）：
  - `Private` → `IGrainChatPrivate(GhChat.getPrivateChatGrainName(meta.FromUserId, meta.ToTarget)).removeChatMessageId(meta.MessageId)`
  - `PublicChannel` → `IGrainChatPublicChannel(meta.ToTarget).removeChatMessageId(meta.MessageId)`
  - `MapReview` → `IGrainChatMapReview(meta.ToTarget).removeChatMessageId(meta.MessageId)`
  - `McrRoom` → 先 `if (await clusterClient.GetGrain<IGrainMcrManager>(0).checkHasRoom(meta.ToTarget))` 再调用 `IGrainMcrRoom(meta.ToTarget).removeChatMessageId(meta.MessageId)`（**避免唤醒已销毁房间的 Grain**）
  - `CcrRoom` / `MfrRoom` → 同上，分别先查 `IGrainCcrManager` / `IGrainMfrManager` 的 `checkHasRoom`
  - `WarAndTeam` / `WarAndSelf` → 计算 `warId = meta.ToTarget / GcChat.Constants.TeamDivider`，先 `if (await clusterClient.GetGrain<IGrainMpwManager>(0).checkHasWar(warId))` 再调用 `IGrainMpwWar(warId).removeChatMessageId(meta.ToCategory, meta.ToTarget, meta.MessageId)`（**避免唤醒已结束战局的 Grain**）
- **异常隔离**：Grain 移除调用包裹 `try/catch` 记 Warn 日志，不让单个 Grain 清理异常阻断删帖广播（即便极罕见失败，客户端仍会收到实时 `MsgChatDeleteMessage` 广播，且下次全量刷新可自愈）。

### 4.4 `NmhChatGetAllMessages.cs`：增量过滤、0 DB 短路与防并发伪缺口

文件：[NmhChatGetAllMessages.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/chat/NmhChatGetAllMessages.cs)

核心执行流程：
1. 保持既有限流与登录校验不变。
2. 读取参数：`var sinceMessageId = action.HasSinceMessageId ? Math.Max(0, action.SinceMessageId) : 0;`、`var isIncremental = sinceMessageId > 0;`。
3. 将 `clusterClient.GetGrain<IGrainChatManager>(0).getPurgedUpToMessageId()` 纳入并发 `Task.WhenAll(...)`，同时照常汇总 7 类 Grain 的 `messageIdBag`。
4. **去重 + 过滤过期水位线 + 升序排序**：
   ```csharp
   var activeIds = messageIdBag
       .Where(id => id > purgedUpToMessageId)
       .Distinct()
       .OrderBy(id => id)
       .ToList();
   ```
5. **分支处理**：
   - **全量模式（`!isIncremental`）**：
     - 若 `activeIds.Count > 0`，`fetchedMessages = await StoreForChatMessage.getMessages(activeIds)`；否则 `[]`。
     - `effectiveActiveIds = fetchedMessages.Select(m => m.getMessageId()).ToList()`（升序且剔除 DB 中并发已删的行）。
     - 回包：`IsIncremental = false`，`MessageList.AddRange(fetchedMessages)`，`ActiveMessageIdList.AddRange(effectiveActiveIds)`。
   - **增量模式（`isIncremental`）**：
     - `var newIds = activeIds.Where(id => id > sinceMessageId).ToList();`
     - 若 `newIds.Count == 0`：**0 次 MySQL 查询**！`fetchedMessages = []`；`effectiveActiveIds = activeIds`（此时全部 `<= sinceMessageId`）。
     - 若 `newIds.Count > 0`：`fetchedMessages = await StoreForChatMessage.getMessages(newIds);`；为防止“读 Grain 与查 DB 之间并发删帖”导致前端看到一个不在 `messageList` 中的 `newId` 而误判缺口，构造：
       ```csharp
       var fetchedNewIds = fetchedMessages.Select(m => m.getMessageId());
       var effectiveActiveIds = activeIds
           .Where(id => id <= sinceMessageId)
           .Concat(fetchedNewIds)
           .Distinct()
           .OrderBy(id => id)
           .ToList();
       ```
     - 回包：`IsIncremental = true`，`MessageList.AddRange(fetchedMessages)`，`ActiveMessageIdList.AddRange(effectiveActiveIds)`。

> **为什么需要 `effectiveActiveIds`**：假如 Grain 刚返回 `newId = 1005`，在随后 `getMessages` 查询前几毫秒 `1005` 被删，DB 不会返回 `1005` 的正文。若回包仍把 `1005` 塞进 `activeMessageIdList`，客户端就会误以为自己漏收了 `1005` 而白白触发一次回退全量。用 `fetchedNewIds` 替换 `newIds` 即可彻底消除伪缺口。

---

## 5. 客户端改动设计（`TinyWarsClientInVite`）

### 5.1 `src/chat/Constants.ts`
在 `Common` 枚举新增 `HistoryMessageCount = 50`（严格对齐服务端 `GcChat.Constants.HistoryMessageCount`）。

### 5.2 `src/chat/Store.ts`：水位线、去重排序、50 条封顶与精准剪枝

1. **扩展 `ChatStoreSnapshot`**（全部只读冻结）：
   ```ts
   export type ChatStoreSnapshot = Readonly<{
       messagesByCategory     : ChatMessagesByCategoryMap;
       readProgressByCategory : ChatReadProgressByCategoryMap;
       unreadByCategory       : ChatUnreadByCategoryMap;
       hasAnyUnread           : boolean;
       hasSyncedMessages      : boolean;
       syncedUserId           : number | null;
       lastSyncedMessageId    : number;
       revision               : number;
   }>;
   ```
   `_INITIAL_SNAPSHOT`：`hasSyncedMessages: false`、`syncedUserId: null`、`lastSyncedMessageId: 0`。

2. **内部桶规整辅助函数**：
   - `_insertSortedCapped(prevMessages, newMessage)`：
     - 若已存在相同 `messageId`：返回原数组引用 `prevMessages`（幂等 no-op，不递增 `revision`、不通知订阅者）；
     - 否则按 `messageId` 升序插入正确位置（常规实时推送直接尾部追加 $O(1)$），若长度 `> Chat_Constants.Common.HistoryMessageCount`（`50`）则仅保留末尾 `50` 条；返回 `Object.freeze(next)`。
   - `_normalizeBucketEntries(entries)`：按 `(toCategory, bucketTarget)` 分组，桶内按 `messageId` 去重（保留最新）并升序排列，每桶截断保留末尾 `50` 条，并逐层冻结。

3. **对外 Store 方法升级与新增**：
   - `setAllMessages(entries, options?: { readonly syncedUserId?: number | null; readonly watermarkMessageId?: number })`：
     - **语义**：全量基线替换；先规整去重排序封顶；
     - `hasSyncedMessages = true`；
     - `syncedUserId = options?.syncedUserId ?? prev.syncedUserId`；
     - `lastSyncedMessageId = Math.max(0, options?.watermarkMessageId ?? 0, maxMessageIdInEntries)`；
     - 即使 `entries` 为空，只要此前 `hasSyncedMessages` 为 `false`、`syncedUserId` 改变或原有消息非空，也必须提交快照将 `hasSyncedMessages` 置为 `true`（避免“零消息新账号”每次重连都反复认为未同步）。
   - `addMessage(toCategory, bucketTarget, message)`：
     - 改为调用 `_insertSortedCapped`（**不再追加重复 `messageId`**；重复时直接返回 `prev`）；
     - **水位线保护**：仅当 `prev.hasSyncedMessages === true` 时才单调推进 `lastSyncedMessageId = Math.max(prev.lastSyncedMessageId, message.messageId)`。
       - *理由*：若冷登录尚未拿到全量基线前就收到一条实时推送 `id = 500`，`hasSyncedMessages` 仍为 `false`，绝不能把游标误推进到 `500` 而跳过 `1..499`。
       - *重连漏推安全网*：即便在线期间因极端时序漏推一条 `id = 499` 又收到 `id = 500` 推进了游标，下次增量同步时服务端返回的 `activeMessageIdList` 包含 `499`，客户端 `selectMissingMessageIds` 会立刻检测到缺失并自动单次回退全量补齐。
   - `applyIncrementalSync(params)`：
     ```ts
     export interface ChatIncrementalSyncParams {
         readonly entries          : readonly ChatMessageBucketEntry[];
         readonly activeMessageIds : readonly number[];
         readonly sinceMessageId   : number;
         readonly syncedUserId     : number | null;
     }
     ```
     - **服务端水位线**：`serverWatermark = max(params.sinceMessageId, max(params.activeMessageIds), max(params.entries.map(e => e.message.messageId)))`；
     - **合并新增**：把 `entries` 逐条按 `_insertSortedCapped` 合并进当前 `messagesByCategory`；
     - **精确剪枝**：构造 `activeSet = new Set(params.activeMessageIds)`；遍历所有桶时，**仅移除满足 `msg.messageId <= serverWatermark && !activeSet.has(msg.messageId)` 的消息**；严格保留 `msg.messageId > serverWatermark` 的飞行中并发实时推送不被误剪；桶空即删除桶，类目空即删除类目；
     - 更新 `hasSyncedMessages = true`、`syncedUserId = params.syncedUserId ?? prev.syncedUserId`、`lastSyncedMessageId = Math.max(prev.lastSyncedMessageId, serverWatermark)`；
     - 若没有任何消息增删、且 `hasSyncedMessages` / `syncedUserId` / `lastSyncedMessageId` 均无变化，返回 `prev`（零多余通知）。
   - `selectMissingMessageIds(snapshot, activeMessageIds)`：
     - 收集当前 `snapshot.messagesByCategory` 内全部本地 `messageId` 到 `Set`；
     - 返回 `activeMessageIds` 中不在本地 `Set` 内的 ID 数组（升序去重）。
   - **保留**：`Chat_Store` 在 `AppSessions_DomainReadModelRegistry` 中的注册不变（`id: "Chat_Store"`, `scope: "user"`）。`clear()` / `reset()` 通过 `_store.reset(...)` 自动把 `hasSyncedMessages`、`syncedUserId`、`lastSyncedMessageId` 复位到初始值。

### 5.3 `src/chat/Provider.ts`
- `setAllMessages(msgList: ChatMessage[], options?: { readonly watermarkMessageId?: number })`：
  - 将 `msgList` 经 `_toMessageBucketEntry` 转换后传给 `Chat_Store.setAllMessages(entries, { syncedUserId : Users_Model.getSelfUserId() ?? null, watermarkMessageId : options?.watermarkMessageId })`。
  - **注意**：全量/增量同步路径**绝不调用** `updateOnAddMessage` 弹私聊/战局 Toast，杜绝重连刷屏。
- 新增 `applyIncrementalMessages(msgList: ChatMessage[], activeMessageIds: readonly number[], sinceMessageId: number): readonly number[]`：
  - 转换 `msgList` 为 `entries`；
  - 调用 `Chat_Store.applyIncrementalSync({ entries, activeMessageIds, sinceMessageId, syncedUserId : Users_Model.getSelfUserId() ?? null })`；
  - 返回 `Chat_Store.selectMissingMessageIds(nextSnapshot, activeMessageIds)` 供 `Chat_Gateway` 决定是否触发单次回退全量。

### 5.4 `src/chat/Gateway.ts`：单飞、代际防乱序、智能增量与缺口单次回退

1. **新增状态与生命周期监听**：
   - `_syncGeneration = 0`
   - `_inFlightSync: { readonly promise: Promise<...>; readonly isFull: boolean } | null = null`
   - `_pendingForceFull = false`
   - `_removeNotifyListeners: (() => void) | null = null`
   - 在 `init()` 中先清理旧句柄再监听 `Notifications_Dispatcher`：
     - `"NetworkDisconnected"` → `++_syncGeneration; _inFlightSync = null; _pendingForceFull = false;`（**保留** `Chat_Store` 内存消息和 `lastSyncedMessageId` 供重连增量续接）；
     - `"MsgUserLogout"` → `++_syncGeneration; _inFlightSync = null; _pendingForceFull = false;`（`Chat_Store` 由 `DomainReadModelRegistry.handleUserLogout()` 自动清空）。
   - 新增 `export function resetForTest(): void`：递增 `_syncGeneration`、清空 `_inFlightSync` / `_pendingForceFull`、卸载 `_removeNotifyListeners`；并在 [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L326) 的 `resetForTest()` 中调用 `Chat_Gateway.resetForTest()`。

2. **升级 `reqGetAllMessages(options?: ReqGetAllMessagesOptions)`**：
   ```ts
   export interface ReqGetAllMessagesOptions {
       readonly forceFull? : boolean;
   }
   ```
   - **必须保留** `timeoutMs : 60_000` 字面量（满足 [tests/ws-rpc-manager.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ws-rpc-manager.test.mjs#L559) 正则守卫）。
   - **单飞与升级语义**：
     - 若 `_inFlightSync != null`：
       - 若本次要求 `forceFull === true` 且在途请求并非 full（是增量请求），置 `_pendingForceFull = true` 并在当前 promise 结束后紧接跑一次 `forceFull`（或返回串行后的结果 promise）；
       - 否则直接复用并返回 `_inFlightSync.promise`。
   - **智能 `sinceMessageId` 决策**：
     - 取 `snap = Chat_Store.getSnapshot()` 与 `selfUserId = Users_Model.getSelfUserId() ?? null`；
     - 若 `(!forceFull) && snap.hasSyncedMessages && (snap.syncedUserId === selfUserId)` → `sinceMessageId = snap.lastSyncedMessageId`；
     - 否则：若 `snap.syncedUserId !== selfUserId && snap.messagesByCategory.size > 0` 先 `Chat_Store.clear()` 避免旧账号残影，再以 `sinceMessageId = 0` 拉取全量基线。
   - **代际防乱序**：发起前捕获 `const generation = _syncGeneration;`；回包到达后若 `generation !== _syncGeneration` 或当前 `Users_Model.getSelfUserId() !== requestUserId`，直接丢弃回包（不写 `Chat_Store`、不派发 `MsgChatGetAllMessages`）。
   - **回包应用与缺口单次回退**：
     - 读 `const isIncremental = res.data.getIsIncremental?.() === true && sinceMessageId > 0;`
     - `const msgList = res.data.getMessageList();`
     - `const activeIds = res.data.getActiveMessageIdList?.() ?? [];`
     - **全量分支**（`!isIncremental`）：计算 `watermark = max(activeIds, msgList.map(m => m.getMessageId()))` → `Chat_Provider.setAllMessages(msgList, { watermarkMessageId : watermark })` → `Notifications_Dispatcher.dispatch("MsgChatGetAllMessages", { msg : res.data })`。
     - **增量分支**（`isIncremental`）：
       - `const missingIds = Chat_Provider.applyIncrementalMessages(msgList, activeIds, sinceMessageId);`
       - 若 `missingIds.length > 0 && allowGapFallback`：立即（绕过外层 `_inFlightSync` 检查、在当前单飞槽内）执行 **1 次** `sinceMessageId = 0` 且 `allowGapFallback = false` 的全量回退请求并以其结果作为最终返回值；
       - 否则正常派发 `Notifications_Dispatcher.dispatch("MsgChatGetAllMessages", { msg : res.data })`（仅在有新消息、发生剪枝或首次完成时驱动 `ChatPanel` 刷新，也可直接派发，兼容现有 `ChatPanel` 行为）。
   - **结束清理**：`finally` 中若 `generation === _syncGeneration`，清空 `_inFlightSync`；若 `_pendingForceFull` 为 `true`，清空标记并再触发一次 `forceFull: true`。

### 5.5 `ChatPanel.ts`、`AppCore.ts` 与 `src/internal.ts` 核查
- [ChatPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/chat/view/ChatPanel.ts#L234-L243)：`_onTouchedBtnRefresh()` 保持 `30` 秒冷却不变，将第 241 行改为：
  ```ts
  Chat_Gateway.reqGetAllMessages({ forceFull : true });
  ```
- [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L277-L327)：在 `resetForTest()` 末尾 `Lobby_BadgeGateway.resetForTest();` 附近新增 `Chat_Gateway.resetForTest();`。
- [src/internal.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/internal.ts#L179-L182)：导出顺序已为 `Chat_Constants` → `Chat_Store` → `Chat_Provider` → `Chat_Gateway`，**零改动、零 TDZ**。
- `tests/infra-egret-boundary.test.mjs`：`src/chat/` 已受覆盖，零新增文件，无需改写名单。

---

## 6. 受影响既有测试、新增测试清单与关键坑点排查

### 6.1 服务端新增测试
- **新建 `Twgs.MainServer.Tests/ChatIncrementalSyncTests.cs`**：
  1. **全量模式（`sinceMessageId = 0`）**：返回全量 `messageList`、`isIncremental == false` 与按 DB 实际存在行排序的 `activeMessageIdList`。
  2. **增量 0 DB 短路**：`sinceMessageId` 等于最新消息 ID 且无新消息时，验证 `IChatMessageRepository.getMessagesAsync` **调用次数为 `0`**，`isIncremental == true`，`messageList` 为空，`activeMessageIdList` 完整包含存活 ID。
  3. **增量拉新消息**：仅将 `id > sinceMessageId` 的 ID 传入 `getMessagesAsync`，回包包含新增消息与合并后的 `effectiveActiveIds`。
  4. **并发删帖防伪缺口**：模拟 Grain 读出 `newId = 105`，但 `getMessagesAsync` 未返回 `105`（已并发删除）；断言 `activeMessageIdList` **不包含** `105`，而 `<= sinceMessageId` 的既有存活 ID 完整保留。
  5. **`NmhChatDeleteMessage` 同步清理所属 Grain**：覆盖管理员删帖与普通用户自删；验证 `Private`/`PublicChannel`/`MapReview` 直接调用 `removeChatMessageId`；验证 `McrRoom`/`CcrRoom`/`MfrRoom`/`MpwWar` 在 `checkHasRoom`/`checkHasWar == true` 时清理、为 `false` 时**绝不唤醒**已销毁 Grain。
  6. **`GrainChatManager.deleteExpiredMessages()` 水位线单调性**：模拟连续两次过期清理（第二次 `maxExpiredId = 0`），验证 `getPurgedUpToMessageId()` 单调不回退；`NmhChatGetAllMessages` 正确过滤 `id <= purgedUpToMessageId` 的残留 ID。
  7. **边界错误路径**：未登录返回 `Common_UserNotLoggedIn_0000`、触发限流返回 `Common_RequestTooFrequent_0000`。

### 6.2 客户端既有与新增测试
1. **更新 [tests/chat-store.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/chat-store.test.mjs#L149-L169)**：
   - 将原“重复 `messageId: 777` 追加为 2 条”断言改为断言幂等去重（长度保持 `1`，`revision` 不递增、不通知）；
   - 新增断言：乱序插入按 `messageId` 升序排列、每桶超过 `50` 条仅保留最新 `50` 条；
   - 新增断言：`hasSyncedMessages === false` 时 `addMessage` 不推进 `lastSyncedMessageId`；`setAllMessages([], { syncedUserId, watermarkMessageId })` 即使为空也置 `hasSyncedMessages = true`；
   - 新增断言：`applyIncrementalSync` 剪枝 `id <= serverWatermark` 的缺失消息并严格保留 `id > serverWatermark` 的飞行中实时推送；`selectMissingMessageIds` 精确识别历史缺口；登出 `clear()` 重置水位线与 `syncedUserId`。
2. **新建 `tests/chat-gateway-sync.test.mjs`**：
   - 首登全量（`sinceMessageId = 0`）→ 重连增量（携带 `lastSyncedMessageId`）；
   - 空账号首次同步后 `hasSyncedMessages === true`，第二次重连带 `sinceMessageId = 0` 或按水位线走预期路径不重复全量脏状态；
   - 切换账号时自动清旧并回退 `sinceMessageId = 0`；
   - 在线期间收到实时推送 `MsgChatAddMessage` 后再重连，增量回包与实时推送重叠时**零重复、零刷屏 Toast**；
   - 检测到 `activeMessageIdList` 中存在本地缺失 ID 时自动回退 **1 次** `forceFull: true`；若回退全量后仍存在缺失 ID，因 `allowGapFallback = false` **绝不死循环**；
   - 单飞合并：两个并发普通调用仅发 1 次 RPC；增量在途时手动 `forceFull: true` 触发结束后升级补跑 1 次全量；
   - 断连 / 登出递增 `_syncGeneration`，过期在途回包被彻底丢弃且不触发 `MsgChatGetAllMessages` 通知；
   - `Chat_Gateway.resetForTest()` 完整清理监听与状态。
3. **核查既有守卫无需破坏**：
   - [tests/ws-rpc-manager.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/ws-rpc-manager.test.mjs#L559)（`timeoutMs: 60_000` 与 `23` 文件 / `97` Push）
   - [tests/domain-read-models-lifecycle.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/domain-read-models-lifecycle.test.mjs#L329)（`Chat_Store` user scope、无新增 Controller）
   - [tests/app-core-bootstrap.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/app-core-bootstrap.test.mjs) & [tests/auth-user-store.test.mjs](file:///d:/Project/TinyWars/TinyWarsClientInVite/tests/auth-user-store.test.mjs)（`Chat_Gateway` mock 兼容，按需补 `resetForTest` stub）

### 6.3 6 项关键坑点提前预警
1. **`tests/ws-rpc-manager.test.mjs:559` 静态字面量校验**：`reqGetAllMessages` 请求选项里必须直接保留 `timeoutMs : 60_000`（不要抽成变量）。
2. **禁止在增量同步中弹 Toast**：重连拉到的 `messageList` 必须走 `Chat_Provider.applyIncrementalMessages` 直接合并进 `Chat_Store`，严禁误调 `updateOnAddMessage(..., true)` 导致离线期间积压消息刷屏。
3. **空账号同步标志位**：零消息新账号完成首次全量同步后，`hasSyncedMessages` 必须置为 `true`、`syncedUserId` 置为 `selfUserId`；但因为此时 `lastSyncedMessageId === 0`，若后续收到实时推送推进水位线即可自然切换为增量模式。
4. **`NmhChatDeleteMessage` 避免唤醒已销毁 Grain**：对 `McrRoom`/`CcrRoom`/`MfrRoom`/`MpwWar` 必须先调对应 Manager 的 `checkHasRoom`/`checkHasWar`，否则删除一条历史残留消息会白白激活已销毁的空 Grain。
5. **客户端剪枝水位线与并发推送竞态**：增量回包若按“本地全量 `∉ activeMessageIdList` 即删”的朴素算法，会把请求飞行途中刚刚通过实时 Push 到达的新消息误删掉；必须严格限定只剪 `msg.messageId <= serverWatermark`。
6. **并发删帖导致伪缺口与防死循环双保险**：服务端用 `effectiveActiveIds`（以 DB 实查 `fetchedNewIds` 替换 `newIds`）根除伪缺口，客户端再加 `allowGapFallback = false` 硬守卫杜绝极端情况死循环。

---

## 7. 分阶段实施清单与全量验收方案

### Phase 1：协议增量与双端生成（`TinyWarsExternals`）
1. 按第 3 节修改 [CommonProto.proto](file:///d:/Project/TinyWars/TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto#L5261-L5271) 的 `MsgChatGetAllMessages`。
2. 在 `d:\Project\TinyWars\TinyWarsExternals\utils\ProtoGenerator\` 执行 `& $env:ComSpec /c publish.bat`，核对 `src/proto/schema/`、`Twgs.Common/src/proto/accessors/` 与 `CommonProto.dll`。

### Phase 2：服务端索引迁移、Grain 漂移修复、增量 Handler 与单测（`TinyWarsGameServerCs`）
1. 改造 `StoreForChatMessage.cs`（三组索引建表 + `INFORMATION_SCHEMA.STATISTICS` 幂等迁移、`ChatMessageMeta`、`IChatMessageRepository`、`*AndReturnMeta`、水位线版 `deleteAllExpiredMessagesAndReturnMaxId`、`getMessages` 加 `ORDER BY messageId ASC`）。
2. 更新 `IGrainChatManager`/`GrainChatManager`（`_purgedUpToMessageId` + `getPurgedUpToMessageId()`）及 7 类消息 Grain（`removeChatMessageId`）。
3. 改造 `NmhChatDeleteMessage.cs`（删库后路由清理单一所属 Grain，War/Room 先查 `checkHas*`）。
4. 改造 `NmhChatGetAllMessages.cs`（`sinceMessageId`、`purgedUpToMessageId` 过滤、增量 0 DB 短路、`effectiveActiveIds`）。
5. 新增 `Twgs.MainServer.Tests/ChatIncrementalSyncTests.cs`。

### Phase 3：客户端状态层、网关单飞/缺口回退与单测（`TinyWarsClientInVite`）
1. `src/chat/Constants.ts` 新增 `HistoryMessageCount = 50`。
2. `src/chat/Store.ts` 扩展水位线字段，升级 `addMessage`/`setAllMessages`（去重/升序/50 条封顶），新增 `applyIncrementalSync` 与 `selectMissingMessageIds`。
3. `src/chat/Provider.ts` 传递 `syncedUserId` 与 `watermarkMessageId`，新增 `applyIncrementalMessages`（无 Toast）。
4. `src/chat/Gateway.ts` 升级 `reqGetAllMessages({ forceFull })`（保留 `timeoutMs : 60_000`），接入单飞、代际防乱序、断连/登出监听、缺口单次回退与 `resetForTest()`。
5. `src/chat/view/ChatPanel.ts` 手动刷新改调 `{ forceFull : true }`；`src/appSessions/AppCore.ts` `resetForTest()` 调用 `Chat_Gateway.resetForTest()`。
6. 更新 `tests/chat-store.test.mjs`（并按需兼容 `tests/app-core-bootstrap.test.mjs`），新增 `tests/chat-gateway-sync.test.mjs`。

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
   并对 `src/chat/{Constants,Store,Provider,Gateway}.ts` 运行 `npx eslint`。
3. **6 项真机浏览器 E2E 验收要点**（`chrome-devtools-local` MCP + 本地 `Twgs.MainServer` + MySQL）：
   - **数据库索引验证**：启动 `Twgs.MainServer` 后检查 `SHOW INDEX FROM ChatMessage;`，确认 `idx_cat_target_msg`、`idx_cat_from_target_msg`、`idx_timestamp` 全部存在且再次重启幂等无报错。
   - **冷登录全量基线**：WS 抓包确认 `MsgChatGetAllMessages.C` 携带 `sinceMessageId = 0`，回包 `isIncremental = false` 且 `activeMessageIdList` 与 `messageList` 升序对齐；`Chat_Store.getSnapshot().hasSyncedMessages === true`。
   - **断连重连无新消息增量**：模拟网络断开重连（`isAutoRelogin`），确认发出 `sinceMessageId = lastSyncedMessageId`，回包 `isIncremental = true`、`messageList = []`（0 DB 查询），本地消息与红点无闪烁、无重复。
   - **断连期间新增与删帖对账**：账号 B 离线期间，账号 A 发送新消息并删除一条账号 B 已缓存的旧消息；B 重连后确认只收到新消息正文（无 Toast 刷屏）、被删旧消息精确消失、大厅 `hasUnreadChat` 红点同步校准；再次确认服务端所属 Grain 的 `getChatMessageIdArray` 不再含被删 ID。
   - **历史缺口单次回退自愈**：在账号 B 的会话中人为移除 1 条本地已知旧消息后触发增量重连（或新加入已有历史消息的房间后重连），确认先收到增量、再自动发起且仅发起 **1 次** `sinceMessageId = 0` 全量回退并成功补齐缺失消息。
   - **手动刷新逃生阀与切号隔离**：打开 `ChatPanel` 点击刷新按钮确认发出 `sinceMessageId = 0` 强制全量校准（30s 冷却不变）；登出并切换至另一账号，确认旧账号聊天记录与 `lastSyncedMessageId` 彻底清空且新账号从 `sinceMessageId = 0` 起步。

---

### Phase 4 验收记录（2026-12-27）

- **三仓基线提交**：
  - `TinyWarsExternals`: `458461a94`（Phase 1：扩展 `MsgChatGetAllMessages` 协议并重编 `CommonProto.dll`）
  - `TinyWarsGameServerCs`: `2368e19d`（Phase 2：三组二级索引幂等迁移、Grain 内存漂移修复、增量 Handler 与单测）
  - `TinyWarsClientInVite`: `8b1c6d5c`（Phase 3：客户端增量同步、水位线、单飞/防乱序/缺口回退网关与单测）
- **全量自动化回归**：
  - **服务端**（`TinyWarsGameServerCs`）：
    - `dotnet build TinyWarsGameServerCs.sln --no-restore --disable-build-servers -m:1 --verbosity minimal`：exit `0`（`0` 警告，`0` 错误）。
    - `dotnet test TinyWarsGameServerCs.sln --no-build --disable-build-servers -m:1 --verbosity minimal`：**131 / 131 pass**（`0` 失败，`0` 跳过；含 `ChatIncrementalSyncTests` 全部 `15` 个测试，已通过 `--list-tests` 核验）。
  - **客户端**（`TinyWarsClientInVite`）：
    - `npm run check`（`tsc --noEmit`）：exit `0`。
    - `npm test`：**745 / 745 pass**（`0` 失败，`0` 跳过；含 `chat-store.test.mjs`、`chat-gateway-sync.test.mjs`、`ws-rpc-manager.test.mjs`、`domain-read-models-lifecycle.test.mjs`、`app-core-bootstrap.test.mjs`、`auth-user-store.test.mjs`）。
    - `npm run testEgretCircleRef`：**7 / 7 pass**。
    - `npm run build`（`tsc && vite build`）：exit `0`（`1.39s`）。
    - `npx eslint src/chat/Constants.ts src/chat/Store.ts src/chat/Provider.ts src/chat/Gateway.ts`：exit `0`（`0` 错误，`0` 警告）。
- **本地真机 `Twgs.MainServer`（`DevelopmentA`, `ws://127.0.0.1:4000`）+ MySQL（`TinywarsLegacy`）+ Chrome（`chrome-devtools-local` MCP，复用预存 Vite PID `34116` `http://127.0.0.1:5173`）6 项 E2E 验收**：
  1. **数据库索引迁移与重启幂等**：
     - 迁移前 `SHOW INDEX FROM ChatMessage;` 仅存在 `PRIMARY (messageId)`；
     - 首次启动（run 1）：`StoreForChatMessage` 日志依次输出 `Adding index 'idx_cat_target_msg' (toCategory, toTarget, messageId)`、`Adding index 'idx_cat_from_target_msg' (toCategory, fromUserId, toTarget, messageId)`、`Adding index 'idx_timestamp' (timestamp)`，随后 `SHOW INDEX` 确认 3 组二级索引全部存在且列顺序准确；
     - 重启验证（run 2）：日志无任何 `Adding index`、`ERROR`、`Exception`，直接输出 `Initialization succeeded.`，`SHOW INDEX` 结果一致无重复。
  2. **冷登录全量基线**：
     - 零消息新账号（`p0d3_a` / `1000021`、`p0d3_b` / `1000022`）：双方均发出 `sinceMessageId: 0`（`7 bytes`），收到 `isIncremental: false, messageList: [], activeMessageIdList: []`（`7 bytes`），`hasSyncedMessages === true`、`lastSyncedMessageId === 0`、`hasUnreadChat === false`。
     - 非空历史基线（`p0d3_a` 发送 `messageId=14` `"p0d3_base"`，`p0d3_b` 标记已读并登出重登）：发出 `reqId=12` `sinceMessageId: 0`（`7 bytes`），收到 `isIncremental: false, messageList: [14], activeMessageIdList: [14]`（`41 bytes`, `5ms`），升序对齐，`hasSyncedMessages === true`、`syncedUserId === 1000022`、`lastSyncedMessageId === 14`、`hasAnyUnread === false`、`hasUnreadChat === false`。
  3. **断连重连无新消息增量（0 DB 短路）**：
     - 触发 `tabB` 真实 `ws.close()` 自动重连（`MsgUserLoginBySessionToken` `isAutoRelogin: true`）；
     - 发出 `reqId=3` `sinceMessageId: 14`（`7 bytes`），收到 `isIncremental: true, messageList: [], activeMessageIdList: [14]`（`10 bytes`, `3ms`）；
     - 本地消息保持 `[14]` 无重复/无缺失，`Chat_Store.hasAnyUnread` 恒为 `false`，`Lobby_BadgeStore` 零通知/零红点闪烁，`chatToasts: []`（仅正常网络重连/已连接系统 Toast）。
  4. **离线期间新增与删帖对账 + Grain 内存验证 + 无聊天 Toast 刷屏**：
     - **4A（离线删除未读消息）**：`p0d3_a` 发送 `messageId=15` `"p0d3_old_1"`，`p0d3_b` 收到并点亮 `hasAnyUnread: true` / `hasUnreadChat: true` 后保持离线；`p0d3_a` 删除 `15`；`p0d3_b` 解除离线自动重连，发出 `sinceMessageId: 15`（`7 bytes`），收到 `isIncremental: true, messageList: [], activeMessageIdList: [14]`（`10 bytes`, `2ms`，0 DB 查询直接证明 `IGrainChatPrivate` 内存列表已移除 `15`）；本地 `15` 精确消失、保留 `14`，`hasAnyUnread` / `hasUnreadChat` 校准回 `false`，`chatToasts: []`。
     - **4B（离线同时新增 + 删旧）**：`p0d3_a` 发送 `messageId=16` `"p0d3_old_2"`，`p0d3_b` 收到标记已读后保持离线；`p0d3_a` 发送 `messageId=17` `"p0d3_new_offline"` 并删除 `16`；`p0d3_b` 自动重连发出 `sinceMessageId: 16`（`7 bytes`），收到 `isIncremental: true, messageList: [17], activeMessageIdList: [14, 17]`（`49 bytes`, `3ms`，仅下发新消息正文 `17`）；本地为 `[14, 17]`、`lastSyncedMessageId: 17`、`hasAnyUnread: true`、`hasUnreadChat: true`，`chatToasts: []`；MySQL `ChatMessage` 实测仅存 `12`（既有 MapReview）、`14`、`17`（`15`/`16` 已删除）。
  5. **历史缺口单次回退自愈**：
     - 在 `tabB` 人为调用 `Chat_Store.deleteMessage(14)`（保持 `lastSyncedMessageId: 17`）后断连重连；
     - 实测本次重连周期恰好发出且仅发出 **2 次** `MsgChatGetAllMessages`（共 4 帧，无第 3 次请求）：第 1 次 `reqId=3` `sinceMessageId: 17` → `isIncremental: true, messageList: [], activeMessageIdList: [14, 17]`（`11 bytes`, `2ms`）；第 2 次 `reqId=5` `sinceMessageId: 0` → `isIncremental: false, messageList: [14, 17], activeMessageIdList: [14, 17]`（`80 bytes`, `1ms`）；本地 `messageId=14`（`"p0d3_base"`）完整恢复。
  6. **手动刷新逃生阀（30s 冷却）与登出切号隔离**：
     - 打开 `ChatPanel` 对 `_btnRefresh` 派发真实 `"PointerTap"` 事件：发出 `reqId=13` `sinceMessageId: 0`（`7 bytes`），收到 `isIncremental: false, messageList: [14, 17], activeMessageIdList: [14, 17]`（`80 bytes`, `3ms`）；
     - 30s 冷却内再次派发 `"PointerTap"`：新增 `MsgChatGetAllMessages` 请求数为 **`0`**，弹出冷却提示 Toast `"Now loading, please wait 30s and retry."`；
     - 登出 `p0d3_b` 后 `Chat_Store` 清零（`categoryCount: 0`, `hasSyncedMessages: false`, `syncedUserId: null`, `lastSyncedMessageId: 0`, `hasAnyUnread: false`, `hasUnreadChat: false`）；
     - 同标签页切换登录 `p0d3_c`（`1000023`）：发出 `reqId=16` `sinceMessageId: 0`（`7 bytes`），收到 `isIncremental: false, messageList: [], activeMessageIdList: []`（`7 bytes`, `6ms`），`syncedUserId: 1000023`、`hasSyncedMessages: true`、不含 `p0d3_b` 的 `14`/`17`。
  - **控制台卫生**：`tabA` 与 `tabB` 均 `window.__pageErrors: []`；`list_console_messages(types: ["error"])` 仅见各 1 条改写本地 `serverUrl` 前连接默认远端 `wss://ws_legacy.tinywars.online/` 的预期握手失败日志，E2E 期间零业务错误/异常。
- **清理确认**：已关闭 `tabA` / `tabB`（仅保留原始标签页 `4`），停止本次启动的 `Twgs.MainServer` 守护进程（保留预存 Vite PID `34116` 与 MySQL PID `6756` 未动），删除临时脚本 `seed-p0d3-users.mjs`，并在停服后清理测试账号 `p0d3_a` / `p0d3_b` / `p0d3_c` 及相关测试聊天/已读/会话行（MySQL 恢复基线：`User=211`、`UserSession=1`、`ChatMessage=1`、`ChatReadProgress=3`、`McrRoom=0`、`MpwOngoingWar=0`；`ChatMessage` 3 组新二级索引与 `babygogogo`、`babytest1..4` 均完好）。未在仓库或文档写入任何密码或 Token；未改动根 `README.md`；未执行 `git stage` / `git commit`。
