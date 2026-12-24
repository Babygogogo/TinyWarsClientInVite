# TinyWars WebSocket 8 字节帧头（`requestId` + `msgCode` + `flags`）与全链路 RPC 改造规格与里程碑蓝图

> **文档定位**：本文档为 TinyWars 跨三仓实施 **8 字节对齐二进制帧头 + 显式 `NetPacket<TResponse>` 幽灵类型与 `RpcReplyTarget`/`ReplyReceipt` 有序回包 + 彻底淘汰运行时 `MessageContainer` + `ProtoGenerator` 纯 Schema 代码生成 + 服务端 `NetHandlerPolicyTable`（`msgCode` 直作桶键替代 644 行 `NetRequestLimiter.cs`）+ 入口原子双桶限流/鉴权/活跃时间一次收口 + Kestrel 原生 WebSocket（`IHostedLifecycleService` + `PooledBufferWriter`/`RecyclableMemoryStream`）+ 统一 `ReadResource` + `Networks_Rpc` 统一提交钩子与依赖倒置 Legacy Bridge 隔离** 的唯一权威规格与里程碑蓝图（**M0、M1a、M1b-1、M1b-2、M1b-3、M2–M9**）。任意新会话结合根目录 `AGENTS.md` 与 `.agents/skills/`（`tinywars-proto-config-pipeline`、`tinywars-local-dev`）即可按里程碑独立施工与验收。
>
> **远期背景**：仓库计划接入 **React + Tailwind** 渲染非棋盘 UI（不做 URL 路由），Egret 仅保留战局棋盘与地图预览渲染。施工期间不并行开发其他功能、不中途上线，完工后统一上线；要求终态架构纯净、零隐式上下文染色、领域层零旧通知污染，且每个里程碑独立可编译、可测、可运行。
>
> **涉及仓库（同级于 `d:\Project\TinyWars\`）**：
> - `TinyWarsExternals`：`CommonProto.proto`、`ProtoGenerator`、`ErrorCodeGenerator`
> - `TinyWarsGameServerCs`：.NET 10 + Microsoft Orleans 9.1.2 单进程 co-hosted Silo 服务端（`Microsoft.NET.Sdk.Web`）
> - `TinyWarsClientInVite`：Vite 8 + TypeScript 6 ESM 客户端

---

## 1. 核心架构不变量（Non-Negotiable Invariants）

1. **8 字节对齐传输帧头与纯注册表 Schema**：全仓 WebSocket 二进制帧统一为 `[uint32 requestId (4B LE)][uint16 msgCode (2B LE)][uint8 flags (1B)][uint8 reserved (1B)][raw C / S protobuf bytes]`。`MessageContainer` 彻底退出线缆与服务端运行时，仅在 `CommonProto.proto` 中保持原样作为 `msgCode` 字段号注册表（**绝不新增 `requestId`，也绝不包 `oneof`**）；`FrameFlags` 显式区分 `Push / Request / Response / SystemError` 并预留压缩位（详见 3.1–3.2）。
2. **`ProtoGenerator` 纯 Schema 生成 + 服务端策略归属服务端**：`ProtoGenerator` 保持 100% Schema 纯净，**绝不硬编码服务端鉴权例外清单或限流映射**。前端跳过生成 `MessageContainer.ts` 与 292 个外层 `Msg*.ts`（约 1.9 MB），生成扁平 `src/networks/NetProtocolMap.ts`（直接 `c.encode()` / `S.decode(body)`）；服务端跳过生成 `MessageContainerAccessor.cs`（删除 3,788 行死代码），仅生成 `Twgs.Common/src/Proto/NetPacket.Generated.cs`（292 个强类型 `s.toNetPacket()` 返回 `NetPacket<MsgXxx.Types.S>`）与 `Twgs.MainServer/src/netMessageHandler/NmhPublics.Generated.cs`（纯 Schema 280 路 `O(1)` `switch` 跳表）。服务端鉴权（8 处免登录例外）与限流策略（~50 处非默认 `(2, 1)` 覆盖）归属服务端 `NetHandlerPolicyTable`（以 `ushort msgCode` 直作桶键，启动期构建定长数组 `O(1)` 寻址，彻底删除 644 行手工编号的 `NetRequestLimiter.cs`；亦可选演进为 C# `IIncrementalGenerator`）（详见 3.2、4.3）。
3. **后端幽灵类型 `NetPacket<TResponse>` + 显式有序回包 + 正交 `INetService`**：全仓 280 个 `Nmh`、35 个 Grain（235 个带 `connectionId` 的 `IGrain*` 方法，0 个 `[Reentrant]` Grain）与 34 个战局操作执行器统一采用不可空幽灵类型封箱 `sealed class NetPacket<TResponse>`（`[Immutable, GenerateSerializer]`，私有/internal 构造，仅由生成的 `s.toNetPacket()` 创建，附 `toUntyped()` 供 Push 与缓存使用），在 `<Nullable>enable</Nullable>` 下将空包与错配 `msgCode`（如 Bug #5）提前为**编译期错误**。~95% 普通接口直接返回 `Task<NetPacket<TResponse>>`（或 `Task<MsgXxx.Types.S>`）；~5% 带同连接后续 Push 的写接口（登录、战局执行、开战、锦标赛广播等）由 `NetService` 显式传入 `RpcReplyTarget<TRes>`，持久化完成后调用 `INetService.reply(target, pkt)`（立即入队 `_sendChannel`）并返回 `sealed class ReplyReceipt<TRes>`，之后再触发同连接 Push / `checkAndHandleAutoActionRecursively()` / 登录 9 推，彻底消除 Response/Push 乱序竞态。`INetService` 的 Push 通道（`push` / `pushBroadcast` / `pushAsync`，不接 `target`/`requestId`）与 `reply` 严格正交，全仓零隐式环境上下文传递（详见 4.1–4.2）。
4. **入口 10 步守卫一次收口（判重前置 + 原子双桶限流 + 鉴权 + 非阻塞活跃更新）**：在 `NetService` 入站反序列化**之前**，按严格顺序执行停服静默丢弃、帧长守卫、**重复 `requestId` 前置判重**（防限流/解码错误误杀合法在途请求）、`FrameFlags` 校验、从 `NetHandlerPolicyTable` 定长数组 `O(1)` 读取策略并执行同一 `_limiterLock` 原子双桶限流（`msgCode` 直作桶键，含权威 `retryAfterMs` 与放宽 `MsgUserGetPublicInfoArray`）、`policy.RequiresAuth` 鉴权（8 处免登录例外）与每秒节流非阻塞 `setLastActivityTimestamp`（消除 272 处 `await IGrainUser` 串行排队瓶颈）；通过 `M1b-1`/`M1b-2`/`M1b-3` 域切片渐进切换，仍保持 280 个 `Nmh` 每文件只改造一轮（详见 4.3、4.5）。
5. **Kestrel 原生 `WebSocket` + `IHostedLifecycleService` + `PooledBufferWriter` 安全接收**：移除 TouchSocket，采用 `WebApplication.CreateBuilder(args)` + `builder.UseOrleans(...)` + 原生 `WebSocketOptions`（`KeepAliveInterval = 20s`、`KeepAliveTimeout = 15s` 兼容浏览器后台标签页节流）；前置 Cloudflare/反代时按需评估 `UseForwardedHeaders`（仅信任已知代理网段）；每连接常驻 `byte[4096]` 单帧快路径 + 分片/大包使用带 `using` 释放的 `PooledBufferWriter`（或 `Microsoft.IO.RecyclableMemoryStream`）替代手写扩容循环（杜绝 LOH 常驻与异常漏还）；按 `64 KB` 分层的单消费者 `BoundedChannel` 发送泵 + 四态原子 `_closeState`；`NetService` 实现 `IHostedLifecycleService`，在 `StoppingAsync()` 最早阶段完成广播维护通知与 WS 优雅排空（详见 4.3–4.4）。
6. **前端 RPC / Push 正交双通道 + 纯净 `Networks_Manager` + `system_error`/`business_error` 分离 + 只读 `AbortSignal`**：`Networks_Manager.ts` 对 `LegacyEventSink` **零依赖**（纯传输层）；`NetworkRequestError` 显式区分 `system_error`（含顶层 `retryAfterMs`）与 `business_error`（仅此时携带强类型业务 `MsgXxx.S`）；`AbortSignal` **仅允许用于只读查询**，禁止取消已发出的写操作（Mutation），防组件卸载丢弃服务端已提交的回包与 `applyMsg*`；`Networks_Retry` 以权威 `retryAfterMs` 退避重试 `0000`/`0001`/`0005`（单次尝试级并发闸门）；ESLint `no-floating-promises` 借助 `projectService` 按核心/迁移目录渐进扩围，避免 M1a 被 123 个未改旧面板炸穿（详见 5.1）。
7. **纯 `createReadResource` 单一内核 + `Networks_RpcReadResource` + `queueMicrotask` 微批聚合**：合并 memory/layered 为统一内核（显式 `"coalesce" | "restart"`、`loadOrThrow`、可选 `maxEntries` LRU 且严禁在 `getSnapshot` 重排热度、`getCacheKey`、断线/取消回滚不污染错误态、通用 `afterCommit`）；外置 `Networks_RpcReadResource`（零 `Notifications_Dispatcher` 导入）封装并发闸门、重试与 `createBatchLoader`（`queueMicrotask` 0ms 合并、`<= 100` 分块、空洞 ID 显式写 `null`、引用计数 `AbortController`）；M9 退役 `CachedDataAccessor.ts`（详见 5.3）。
8. **纯净核心层、`Networks_Rpc` 统一提交钩子与依赖倒置 Legacy Bridge**：核心层（`src/internal.ts`）对 `Notifications_Dispatcher` 的 `Msg*` 通知**零直接依赖**。`Networks_LegacyEventSink` 强类型化（`K extends keyof NetResponseMap`）且仅保留单一 `onCommitted` 钩子；新增 `src/networks/Rpc.ts`（`Networks_Rpc`，提供泛型 `call` / `onPushCommit`）将 `apply -> emitCommitted` 收口到单一调用点，核心 `*Model`/`*Provider` 零直接导入 `Networks_LegacyEventSink`。仅存的 5 个旧表单 `Msg*Failed` 下沉到 `src/networks/LegacyCommandBridge.ts` 的 `legacyModelCommand(promise, failedEvent?)`（经 `src/internalLegacy.ts` 命名空间重导出，遵守 `tests/internal-modules.test.mjs` AST 校验），在 `LegacyUiShell` 启动时注入 `Notifications_Dispatcher.dispatch`，确保无论请求源自旧 `*Proxy`、`AppCore` 还是未来 React，共存期的旧 Egret 面板（123 个零改动）均不漏刷新；未来退场 Egret 时**零核心 Model 文件改动**；2 个零引用旧壳在 M2 删除，其余 25 个退化为 `internalLegacy.ts` 薄壳（详见 5.4–5.5）。

---

## 2. 跨端通信架构图

```mermaid
flowchart LR
    subgraph Client["TinyWarsClientInVite (TS 6 + Vite 8)"]
        direction TB
        ReactOrApp["React / AppCore\n(async/await + try/catch;\nscoped ESLint no-floating-promises)"]
        LegacyPanel["Legacy Egret Panels\n(0 edits across 123 files)"]
        LegacyBridge["LegacyCommandBridge + 25 Thin Facades\n(internalLegacy.ts namespaces;\ninjects LegacyEventSink;\nowns 5 business_error Msg*Failed)"]
        Model["Pure Domain *Model / *Provider\n(NO Notifications_Dispatcher Msg* import;\nNO direct LegacyEventSink import;\nshared applyMsgXxx + onPushCommit)"]
        Rpc["Networks_Rpc\n(typed call / onPushCommit;\nstrictly runs apply then emitCommitted)"]
        EventSink["Networks_LegacyEventSink\n(internal.ts; typed single onCommitted hook)"]
        RpcRes["Networks_RpcReadResource\n(declarative createMemory/createLayered;\nqueueMicrotask createBatchLoader)"]
        ReadRes["Unified createReadResource (79)\n(local?; loadOrThrow; LRU pure getSnapshot;\ncoalesce/restart; getCacheKey; abort rollback)"]
        Retry["Networks_Retry\n(0000/0001/0005 + retryAfterMs\n+ Toast suppress + per-attempt limiter)"]
        NM["Networks_Manager + NetProtocolMap\n+ WebsocketConnection\n(pure transport; NO LegacyEventSink dep;\n8B LE header + FrameFlags;\nsystem_error vs business_error)"]
        ReactOrApp --> Model
        ReactOrApp -.->|"pure pass-through RPC"| NM
        LegacyPanel -->|"reqXxx() unchanged"| LegacyBridge
        LegacyBridge -->|"legacyModelCommand(p, failedEvent?)\n/ load(key, true)"| Model
        LegacyBridge -.->|"~79 pure pass-through\nlegacyRpcCommand"| Rpc
        LegacyBridge -.->|"registers sink"| EventSink
        Model --> Rpc
        Model --> RpcRes
        Rpc --> EventSink
        Rpc -->|"request / onPush"| NM
        RpcRes --> EventSink
        RpcRes --> ReadRes
        RpcRes --> Retry
        Model --> Retry
        Retry -->|"request(msgName, c?, opts)"| NM
    end

    subgraph Server["TinyWarsGameServerCs (.NET 10 + Orleans 9 + Kestrel)"]
        direction TB
        WS["NetService.HandleWebSocketAsync\n(1. Stopping -> drop  2. len < 8\n3. Parse 8B LE  4. Dup reqId pre-check\n5. Flags & reqId==0  6. Atomic dual-bucket\n7. PolicyTable auth & 1s activity  8. Parse C\n9. Enter in-flight  10. Dispatch & guard)"]
        NMH["NmhPublics.Generated.cs\n(pure schema 280-case O(1) switch)\n+ NetHandlerPolicyTable\n(msgCode bucket key; O(1) array; 8 exempt)"]
        Grains["280 Nmh / 35 Grains / 34 War Executors\n(95%: Task of NetPacket of TRes;\n5%: RpcReplyTarget -> reply -> Push;\n0 MessageContainer at runtime)"]
        Reply["INetService.reply\n(ordered Response before Push;\nRpcReplyTarget -> ReplyReceipt)"]
        Push["INetService Push-only\n(push / pushBroadcast / pushAsync;\nexcludeConnectionId; reqId=0 + Push)"]
        Pump["NetClientConnection\n(native WebSocket; _closeState 4-state;\n4KB fast path + using PooledBufferWriter;\n_inFlightRequestIds; _limiterLock;\nBoundedChannel: <=64KB Pool / >64KB 2-part)"]
        Cache[("13 Grains / 20 S-Payload\nNetPacket of TRes Caches\n(s.toNetPacket; zero deep-copy)")]
        WS --> NMH --> Grains
        Grains -->|"95% return NetPacket of TRes"| WS
        Grains -->|"5% persist then reply first"| Reply --> Pump
        Grains -->|"subsequent push / other tabs"| Push --> Pump
        WS -->|"Response / SystemError"| Pump
        Cache --> Grains
        Cache --> Push
    end

    NM <-->|"WebSocket binary frame\n[4B requestId][2B msgCode][1B flags][1B reserved][C / S protobuf]"| WS
    Pump -->|"Response / SystemError: reqId + flags\nPush: reqId=0 + FrameKind.Push"| NM
```

---

## 3. 传输帧头、Proto、代码生成与错误码规范

### 3.1 WebSocket 8 字节对齐二进制帧协议规范

所有 WebSocket 二进制帧（上行与下行）统一采用如下 8 字节小端对齐帧头：

| 字节偏移 | 长度 | 编码 | 含义 |
| :---: | :---: | :--- | :--- |
| `0..3` | 4 字节 | `uint32` LE | `requestId`：`0` = 服务端 Push（及 M1a–M8 前端旧 `send()`）；`1..0xFFFFFFFF` = 客户端 RPC（全局单调自增，回绕跳过 `0`，**严禁重连/销毁时重置**） |
| `4..5` | 2 字节 | `uint16` LE | `msgCode`：`MessageContainer` 字段号（当前最大 `584`，上限 `65535`） |
| `6` | 1 字节 | `uint8` | `flags`（见下表） |
| `7` | 1 字节 | `uint8` | `reserved`：恒置 `0`（预留协议版本/扩展槽） |
| `8..N-1` | `N - 8` 字节 | 裸 Protobuf | 上行 = `MsgXxx.C`；下行 = `MsgXxx.S` 或 `MsgCommonError.S` |

`FrameFlags` 位定义（`byte`）：
- **Bits `0..1`（`FrameKind = flags & 0x03`）**：
  - `0 = Push`：服务端主动推送（`requestId == 0`），以及 M1a–M8 过渡期前端旧 `send()`；
  - `1 = Request`：客户端上行 RPC 请求（`requestId > 0`）；
  - `2 = Response`：服务端下行业务响应（`requestId > 0`，载荷为对应 `msgCode` 的裸 `MsgXxx.S`）；
  - `3 = SystemError`：服务端系统级错误响应（`msgCode = 2` 即 `MsgCommonError`，载荷为裸 `MsgCommonError.S`，可带 `requestId > 0` 或 `0`）。
- **Bit `2`（`0x04 = Compressed`）**：预留传输层透明压缩位（当前恒置 `0`；收到置位时记 `Warning` 并拒收/丢弃，避免静默误解）。
- **Bits `3..7`**：恒置 `0`。

- **帧长守卫**：前后端收到长度 `< 8` 字节的二进制帧直接丢弃（记 Debug/Warn 日志，不抛异常）。
- **抓包调试**：先读前 8 字节解析 `requestId`、`msgCode`、`flags`，查 `MessageCodes.ts` 定位消息名，再跳过前 8 字节用 `CommonProto.NetMessage.MsgXxx.C` / `.S` 解码（`FrameKind.SystemError` 用 `MsgCommonError.S`）。

### 3.2 `CommonProto.proto` 与 `ProtoGenerator/index.ts` 改动（M1a 执行）

文件：`../TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`（edition `2024`，**禁止整文件读取**，仅编辑目标行段；`reserved` 仅允许数字声明）。

> **明确保持 `NetMessage.MessageContainer` 原样不动**：不新增 `requestId` 字段，**也不改为 `oneof`**。它仅作为 `msgCode` 字段号注册表存在；服务端通过 Roslyn/语法改写脚本直接消灭全部 813 处 `MessageContainer` 运行时构造，彻底规避 `edition "2024"` + `pbjs 8` 对 `oneof` 的工具链风险，同时比 `oneof` 再少两层对象分配。

`CommonProto.proto` 仅 **4 处精准改动**：
1. **`NetMessage.MsgUserGetPublicInfoArray.S`（约 L4686–4689）**：新增字段 `repeated User.UserPublicInfo userPublicInfoArray = 3;`，消除全仓唯一“ACK + 异步推 N 单包”特例，支撑前端微批聚合。
2. **退役死协议 `MsgGmDeleteSpmAllScoreAndReplay`（L4302、L7739–7749）**：`MessageContainer` 中将 `487` 改为 `reserved 487;` 并删除对应 message 定义；同步清理后端 `NrlGmDeleteSpmAllScoreAndReplay`（M1b-1 删除 `NetRequestLimiter.cs` 时一并退役）及前端 `UserGameManagementPanel._btnDeleteAllSpmRank`（L74）、`GmProxy` 与 `Mapping.ts` 对应项。
3. **`Map.NormalMapBriefData`（约 L860–875）**：新增无 `[default = false]` 的 `bool hasMrwFogRule = 12;` 与 `bool hasMrwNonFogRule = 13;`（利用 edition `2024` 显式存在性识别旧 IDB 缓存缺失，治本消除冷缓存排位筛选 `RawData` 拉取风暴）。
4. **`NetMessage.MsgCommonError.S`（约 L4409–4415）**：新增无默认值的 `uint32 retryAfterMs = 2;`（限流拒收时返回精确恢复毫秒数）。

扩展 `../TinyWarsExternals/utils/ProtoGenerator/index.ts`（紧邻 `generateFilesForNetMessageCodes()`；**须先 `tsc -p tsconfig.json` 重编 `index.js` 再跑 `publish.bat`**）：
1. **前端 `ViteClientSchemaGenerator` 跳过死外壳 + `generateFilesForNetProtocolMap()`**：
   - 跳过生成 `MessageContainer.ts` 与 292 个外层 `Msg*.ts`（约 1.9 MB，全仓 `src/` 仅 `Manager.ts` 与 `WebsocketConnection.ts` 引用），仅保留 `MsgXxx/C.ts`、`MsgXxx/S.ts` 并在生成前清理遗留外壳。
   - 生成扁平 `../../../TinyWarsClientInVite/src/networks/NetProtocolMap.ts`（导入 `../proto/schema/$runtime.ts` 与各 `C.ts`/`S.ts`，**零 `../internal.ts` 导入**，于 `src/internal.ts` 导出为 `Networks_NetProtocolMap`，位于 `Networks_Manager` 之前）：
     - `NetRequestMap`（剔除 10 个无 `C` 的纯推送消息）、`NetResponseMap`、`DecodedNetResponse`（`sData` 恒非空）；
     - `encodeRequestPayload(msgName, payload?)` 返回 `{ msgCode, payload: cMessage.encode() }`，同时支持 `C` 实例（`instanceof ProtoSchemaBase`）与 `CJson`；对 `C` 为空消息（无字段）的类型允许省略 `payload` 参数（`payload?`）；
     - `decodeResponsePayload(msgCode, body)` 直接 `RESPONSE_CODEC_MAP[msgCode].decode(body)`。
2. **服务端跳过 `MessageContainerAccessor.cs`**：
   - 在 `ServerSchemaGenerator` 中跳过生成 `Twgs.Common/src/proto/accessors/nsCommonProto/nsNetMessage/MessageContainerAccessor.cs`（删除 3,788 行死代码），并在生成前删除遗留文件。
3. **服务端 `generateFilesForServerNetPacket()`** -> `../../../TinyWarsGameServerCs/Twgs.Common/src/Proto/NetPacket.Generated.cs`：
   - **仅生成** 292 个强类型扩展方法 `s.toNetPacket()`，返回幽灵类型 **`NetPacket<MsgXxx.Types.S>`**（编译期 100% 杜绝 `msgCode` 与 `S` 错配及 `S == null` 空包；无运行时 `MessageContainer` 转换函数，详见 4.1）。
4. **服务端 `generateFilesForServerNmhDispatch()`** -> `../../../TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/NmhPublics.Generated.cs`：
   - 读取所有含 `c` 字段的消息，生成**纯 Schema** 280 路 `O(1)` `switch (msgCode)` 的 `public static partial class NmhPublics`（漏写任意 `Nmh*` handler 直接编译报错）。
   - **保持 `ProtoGenerator` 纯净**：不再在 `ProtoGenerator/index.ts` 中硬编码 8 个免登录例外清单，也不生成鉴权元数据或限流映射表；服务端鉴权与限流策略全部收归服务端自身 `Twgs.MainServer/src/Net/NetHandlerPolicyTable.cs`（详见 4.3），日常调整鉴权或限流**无需跨仓重跑 `publish.bat`**。
   - 过渡期说明：M1a–M1b-2 期间，生成的派发器根据各 `Nmh*` handler 的返回类型自动分流——已迁 handler（`Task<NetPacket<T>>` / `Task<ReplyReceipt<T>>` / `Task<T>`）走完整 10 步入口守卫，未迁 handler（存量 `Task`）暂走旧路径；**M1b-3** 迁完全部 280 个 `Nmh` 后彻底移除旧 `Task` 过渡重载（详见 4.5）。

> **生成校验**：`publish.bat` 中间步骤失败仍可能退出码 `0`，务必人工核对完整日志与全部生成文件 diff（确认无 `requestId` 混入 `MessageContainer` / `MessageCodes.ts`，确认 `MessageContainer.ts` / 292 个外层 `Msg*.ts` / `MessageContainerAccessor.cs` 已清理，确认 `NmhPublics.Generated.cs` 不含鉴权/限流硬编码，且新增生成文件均列入 `AGENTS.md` 禁手改清单）。

### 3.3 `ErrorCodeGenerator` 新增错误码

在 `../TinyWarsExternals/utils/ErrorCodeGenerator/src/SrcServerErrorCode.ts` **末尾追加**，然后运行 `publish.bat`：
```ts
    NetService_OnWebSocketReceived_0000, // 客户端上行 requestId 为 0 / 缺失（M9 强校验拒收）
    NetService_OnWebSocketReceived_0001, // handler 执行期发生未捕获异常兜底
    NetService_OnWebSocketReceived_0002, // 防御性兜底：异常返回空包或 msgCode 与请求不匹配（终态由 NetPacket<TResponse> 编译期杜绝）
    NetService_OnWebSocketReceived_0003, // 同一连接存在并发重复的在途 requestId（以 requestId=0 / SystemError 拒收）
    NetService_OnWebSocketReceived_0004, // 未知 msgCode / 无 C 纯推送 / C 反序列化失败 / 超大帧 / 不支持的 FrameFlags
    NetService_OnWebSocketReceived_0005, // 单连接在途并发 RPC 数量达到上限（MaxInFlightRequests）
```

---

## 4. 后端架构与实现规范（`TinyWarsGameServerCs`，M0–M1b-3 域切片闭环）

全仓 280 个 `Nmh`、35 个 Grain 类（235 个带 `connectionId` 的 `IGrain*` 方法，0 个 `[Reentrant]` Grain）与 34 个战局操作执行器在 **M1b-1 → M1b-2 → M1b-3** 三个独立可编译/可测切片内完成改造后即进入终态纯净架构（每文件只改一轮）；**M9 后端仅需切 1 行 `StrictRequireRequestId = true`**。

### 4.1 彻底淘汰 `MessageContainer`、幽灵类型 `NetPacket<TResponse>` 与正交 `INetService`

1. **`Twgs.Common/src/Net/NetPacket.cs`**（`Twgs.Common.csproj` 已引用 `Microsoft.Orleans.Sdk 9.1.2`，零新增 NuGet 依赖）：
   ```csharp
   using Google.Protobuf;
   using Orleans;

   namespace Twgs.Common.Net;

   /// <summary>无类型传输包（仅用于 Push 通道与发送泵队列）。</summary>
   [Immutable]
   [GenerateSerializer]
   public sealed class NetPacket {
       [Id(0)] public readonly ushort               msgCode;
       [Id(1)] public readonly ReadOnlyMemory<byte> payload;

       internal NetPacket(ushort msgCode, ReadOnlyMemory<byte> payload) {
           this.msgCode = msgCode;
           this.payload = payload;
       }

       public bool isEmpty => this.msgCode == 0;
   }

   /// <summary>
   /// 不可空幽灵类型 RPC 响应包：在 &lt;Nullable&gt;enable&lt;/Nullable&gt; 下把空包与错配 msgCode 提前为编译期错误。
   /// 仅可由生成的 s.toNetPacket() 构造；s.encode() 本身已分配 byte[]，多 24B Gen0 包装（缓存命中 0 分配）几乎零成本。
   /// </summary>
   [Immutable]
   [GenerateSerializer]
   public sealed class NetPacket<TResponse> where TResponse : class, IMessage<TResponse> {
       [Id(0)] public readonly ushort               msgCode;
       [Id(1)] public readonly ReadOnlyMemory<byte> payload;

       internal NetPacket(ushort msgCode, ReadOnlyMemory<byte> payload) {
           this.msgCode = msgCode;
           this.payload = payload;
       }

       internal static NetPacket<TResponse> createInternal(ushort msgCode, ReadOnlyMemory<byte> payload) =>
           new(msgCode, payload);

       public NetPacket toUntyped() => new(this.msgCode, this.payload);
   }

   /// <summary>显式 RPC 回包目标（仅在带同连接后续 Push 的 ~5% 接口中由 NetService 传入）。</summary>
   [Immutable]
   [GenerateSerializer]
   public readonly record struct RpcReplyTarget<TResponse>(
       [property: Id(0)] string ConnectionId,
       [property: Id(1)] uint   RequestId
   ) where TResponse : class, IMessage<TResponse>;

   /// <summary>有序回包回执：仅可由 NetService.reply()（经 InternalsVisibleTo("Twgs.MainServer")）构造，Grain 无法伪造。</summary>
   [Immutable]
   [GenerateSerializer]
   public sealed class ReplyReceipt<TResponse> where TResponse : class, IMessage<TResponse> {
       [Id(0)] public readonly bool isSent;

       internal ReplyReceipt(bool isSent) => this.isSent = isSent;
   }
   ```
   - 标记 `[Immutable, GenerateSerializer]` 确保在单进程 co-hosted Orleans Silo 内跨 Grain 返回/传参零深拷贝；不可空 `sealed class` 彻底封堵 `struct default` 空包漏洞，泛型 `TResponse` 在编译期拦截 Bug #5 这类错配响应。
   - 如 `Twgs.Common` 需限制外部构造 `ReplyReceipt<TResponse>`，在 `Twgs.Common.csproj` 配置 `InternalsVisibleTo("Twgs.MainServer")`（不向 `Twgs.Grains.*` 开放）。
2. **`Twgs.Common/src/Proto/NetPacket.Generated.cs`**（`ProtoGenerator` 自动生成，无 `MessageContainer` 构造/转换）：
   ```csharp
   using CommonProto;
   using Twgs.Common.Net;
   using MessageContainer = CommonProto.NetMessage.Types.MessageContainer;

   namespace Twgs.Common.Proto;

   public static class NetPacketResponseExtensions {
       public static NetPacket<NetMessage.Types.MsgCommonHeartbeat.Types.S> toNetPacket(
           this NetMessage.Types.MsgCommonHeartbeat.Types.S s
       ) => NetPacket<NetMessage.Types.MsgCommonHeartbeat.Types.S>.createInternal(
           MessageContainer.MsgCommonHeartbeatFieldNumber,
           s.encode()
       );
       // ... 全部 292 个含 s 字段的强类型扩展方法 ...
   }
   ```
3. **一次性消除全部 813 处 `createNetPacket()`（M1a）**：
   - 全仓实测 813 处 `createNetPacket()` 中有 **764 处（94%）** 为完全机械的 `var response = new MessageContainer(); var responseData = (response.MsgXxx ??= new()).S ??= new(); ... response.createNetPacket()` 模板。
   - 使用一次性 Roslyn 语法改写脚本（放仓库外临时目录，用后删除）将全部 ~813 处替换为 `var responseData = new NetMessage.Types.MsgXxx.Types.S(); ... responseData.toNetPacket()`，由 `dotnet build` 做 100% 编译校验。
   - 删除 `Twgs.Common/src/Proto/Utils.cs` 中的 `createNetPacket()` 扩展与 `MessageContainerAccessor.cs`（3,788 行），彻底杜绝两套风格并存与运行时空容器异常。
4. **正交 `INetService`：Push 通道 + 显式有序 Reply 通道（M1b-1）**：
   - 将原有 `send(...)` 重构为语义清晰、彼此正交的两组契约：
     ```csharp
     // ── Push-only 通道（恒发 requestId = 0, FrameKind.Push；不接收 RpcReplyTarget / requestId）──
     void push(in ConnectionIdType connectionId, NetPacket msg);
     void push(int userId, NetPacket msg, ConnectionIdType? excludeConnectionId = null);
     void push(in IEnumerable<int> userIds, NetPacket msg, ConnectionIdType? excludeConnectionId = null);
     void pushBroadcast(NetPacket msg, bool usersOnly, ConnectionIdType? excludeConnectionId = null);

     // ── 显式有序 Reply 通道（仅供 ~5% 带同连接后续 Push 的写接口使用）──
     ReplyReceipt<TResponse> reply<TResponse>(
         in RpcReplyTarget<TResponse> target,
         NetPacket<TResponse>         msg
     ) where TResponse : class, IMessage<TResponse>;
     ```
   - `reply()` 检查 `connection.tryMarkReplied(target.RequestId)`（原子单次发送保护），立即以 `(target.RequestId, FrameFlags.Response, msg.toUntyped())` 写入 `_sendChannel`（连接已关时静默返回 `new ReplyReceipt<TResponse>(false)`），确保同一连接上 **Response 永远严格先于后续 Push 入队**。
   - 新增扩展方法 `pushAsync(ConnectionIdType / int userId, Task<NetPacket> packetTask, ILogger logger)`（内含 `try/catch` 异常日志），专用于少数跨 Grain / 自触发旁路推送（全仓实测跨 Grain 仅 `GrainUser` 与 `GrainAutoTourney` 两处，同 Grain 仅 `GrainAutoTourney`、`GrainAutoTourneyManager`、`GrainCampaign`、`GrainRlwCampaign`、`GrainUser` 五处）。
   - **明确消除的整套复杂度**：无需任何隐式环境上下文传递、无需 `Suppress()` / 定时器防泄漏包装 / 4 条件匹配 / `broadcast` 循环外提 / 4 处重入隔离点。

### 4.2 双轨显式返回契约与 34 个战局执行器有序改造（M1b-1–M1b-3）

1. **普通接口（~95%）：`Task<NetPacket<MsgXxx.Types.S>>`**（纯 `Nmh` 本地拼装响应的简单接口也可直接返回 `Task<MsgXxx.Types.S>`）：
   - **多标签页 / 多玩家同步范式**（非当前连接无同连接乱序）：
     ```csharp
     var pkt = responseData.toNetPacket();
     // 同步推送给同账号其余标签页（排除当前发起 RPC 的 connectionId）或房间内其他玩家
     this._netService.push(userId, pkt.toUntyped(), excludeConnectionId: connectionId);
     // 显式返回给当前请求的 connectionId，由 NetService 贴上原 requestId + FrameKind.Response
     return pkt;
     ```
   - **断线早退路径**：如 `GrainUser.exeUserLogin` / `exeUserSilentLogin` 遇到 `connection is null` 或 `AddUserConnectionResult.ConnectionClosed` 时，直接通过 `_netService.reply(target, errorPkt)` 返错（连接已关时静默丢弃）并返回 `receipt`，保持全部 RPC 签名严格非空。
2. **带同连接后续 Push 的写接口（~5%）：`RpcReplyTarget<TRes>` + `Task<ReplyReceipt<TRes>>`**（彻底堵住 Push 抢跑 Response 竞态；纯顶层后续任务也可采用 `Nmh` 层 `(Reply, AfterReply)` 元组）：
   - 源码实测 **4 类高危乱序点** 必须使用显式有序回包：
     1. **`GrainMpwWar.exeMpwExecuteWarOperation`**：防止自动行动（Operation N+1）抢跑当前响应（Operation N）及落库前早推；
     2. **`GrainUser.exeUserLogin` / `exeUserSilentLogin`**：必须先 `var receipt = _netService.reply(target, pkt)`，**之后**再发起 9 路登录推送（Mail/Mrr/Mmr/Broadcast 等），确保不会抢跑 `MsgUserLogin.S` / `MsgUserSilentLogin.S`；
     3. **`GrainAutoTourney.exeAtSet*`**：必须先 `_netService.reply(target, pkt)`，**之后**再 `_broadcastMsgAtGetTourneyInfo()`；
     4. **`Grain{Mcr,Mfr,Ccr}Room.exeStartWar`**：必须先 `_netService.reply(target, pkt)`，**之后**再触发开战广播（或校验失败分支的 `Msg*GetRoomPlayerInfo` 同步推送）。
3. **34 个战局操作执行器（`Common.postProcessMpwWarOperation`，M1b-3）**：
   - 文件：`Twgs.Common/src/warOperations/executors/utils/Common.cs` 与 `Executor.cs`。
   - `MessageCreator` 委托返回类型由 `MessageContainer` 改为 `NetMessage.Types.MsgMpwExecuteWarOperation.Types.S`（34 个执行器的 `createMessage` lambda 仅改几行即可）。
   - `postProcessMpwWarOperation` **不再在落库前直接调用 `netService.push`**，而是新增参数 `int? requesterUserId, string? excludeConnectionId`，收集并返回 `(Dictionary<int, WoContainer>? HalfwayActions, NetPacket<MsgMpwExecuteWarOperation.Types.S>? RequesterReply, List<(int UserId, string? ExcludeConnectionId, NetPacket Packet)> PlayerPushes)`：
     - 遍历 `(userId, teamIndexes)`（含战争迷雾分组）时：
       - 若 `userId == requesterUserId`：无论 `netService.checkIsUserOnline(userId)` 结果如何均生成对应视角的 `msg`，赋给 `requesterReply = msg.toNetPacket()`，并追加 `(userId, excludeConnectionId, requesterReply.toUntyped())` 供落库后推给该玩家的其他标签页；
       - 其他 `userId`：在线时追加 `(userId, null, encodedMessage.toUntyped())`（复用 `generatedEncodedMessageArray` 缓存）。
   - `Executor.executeAndRespond` 遇到错误时**直接返回带 `WarId = war.getWarId()` 的错误 `NetPacket<MsgMpwExecuteWarOperation.Types.S>`**（删除 `Executor.sendResponseForError`，顺带彻底修复既有 Bug #4）。
   - `GrainMpwWar.exeMpwExecuteWarOperation` 严格按 5 步执行：
     1. MySQL 落库（`_checkAndStoreOperationData` + `_updateBriefInfoAndStoreWarData`）；
     2. `var receipt = this._netService.reply(target, requesterReply);`（先将 Operation N 写入当前连接发送队列）；
     3. 遍历 `playerPushes` 调用 `this._netService.push(userId, pkt, excludeConnectionId)` 推送发起者其他标签页与其余玩家；
     4. `_ = this.AsReference<IGrainMpwWar>().checkAndHandleAutoActionRecursively();`（Operation N+1 绝不可能抢跑）；
     5. `return receipt;`
   - `checkAndHandleAutoActionRecursively()` 内部传入 `requesterUserId: null, excludeConnectionId: null`，纯走 `push`，结构上既无可能串包到任何 RPC `requestId`，也无可能抢跑。

### 4.3 `NetHandlerPolicyTable`（替代 `NetRequestLimiter.cs`）与 Kestrel 原生 `NetClientConnection`

1. **`Twgs.MainServer/src/Net/NetHandlerPolicyTable.cs`（M1b-1，彻底删除 644 行手工编号 `NetRequestLimiter.cs`）**：
   - 原 `NetRequestLimiter.cs` 含 280 项手工编号（其中 ~230 项是重复的 `(2, 1)`），直接诱发了 `62/63` 颠倒与 `122/487` 死条目。改造后**直接以 `ushort msgCode` 为限流桶键**（`0` 固定为全局桶 `GlobalLimiter` `(50, 25)`），默认策略统一为 `RequiresAuth = true`、`RateLimit = (2, 1)`。
   - `NetHandlerPolicyTable.cs`（约 70 行）仅按 `MessageContainer.MsgXxxFieldNumber` 显式列出：
     - **8 个免登录例外**（`RequiresAuth = false`）：`MsgCommonHeartbeat`、`MsgCommonLatestConfigVersion`、`MsgUserLogin`、`MsgUserLogout`、`MsgUserRegister`、`MsgUserRequestPasswordVerificationCode`、`MsgUserResetPasswordWithEmail`、`MsgUserSilentLogin`；
     - **~50 个非默认 `(2, 1)` 限流覆盖项**：同步**修复微批限流倒挂**——将 `MsgUserGetPublicInfoArray` 由原 `(1/5, 1/10)`（每 10s 仅 1 次！）放宽至 **`(20, 10)`**，同时将 `NmhUserGetPublicInfoArray` 单批上限从 `< 1000` 收缩至 **`<= 100`**；审视并放宽 `MsgNormalMapGetBriefDataArray`、`MsgReplayGetReplayInfoArray`（原均为 200s 1 次）及其他已做预编码缓存的只读查询桶；同时自然淘汰 2 个死项（`487`、`122`）与 `62/63` 颠倒。
   - 启动期铺成定长数组 `NetHandlerPolicy[maxMsgCode + 1]`（当前最大 `584`），通过 `tryGet(ushort msgCode, out NetHandlerPolicy policy)` 做**数组下标 `O(1)` 寻址**（比 `switch` / 哈希更快）。
   - *可选进阶演进（非阻塞）*：后续可升级为 C# `IIncrementalGenerator`，直接在 `Nmh*` 类标注 `[AllowAnonymous]`、`[RateLimit(20, 10)]` 并在编译期生成跳表与策略表，IDE 内即时校验漏写或类型错配，完全摆脱外部脚本。
2. **`NetClientConnection`（`Twgs.MainServer/src/Net/NetClientConnection.cs`，原生 `System.Net.WebSockets.WebSocket`）**：
   - 构造直持 `WebSocket`、`connectionId`（`Guid.NewGuid().ToString("N")`）、`ipAddress`（`context.Connection.RemoteIpAddress?.ToString() ?? string.Empty`）。
   - **原子双桶限流（直接以 `ushort bucketKey` 索引 `_limiterDict`，`_limiterLock` 修复 `double[2]` 并发竞态 + 修正 `retryAfterMs` 公式）**：
     ```csharp
     private static (bool Allowed, double NewScore, uint RetryAfterMs) _evaluateBucket(
         RateLimitRule rule,
         double[]?     scoreAndTime,
         double        currentTime
     ) {
         var newScore = scoreAndTime is null
             ? 1d
             : Math.Max(0d, scoreAndTime[0] - (currentTime - scoreAndTime[1]) * rule.scoreRecoveryPerMs) + 1d;
         if ((newScore == 1d) || (newScore <= rule.maxScore)) {
             return (true, newScore, 0u);
         }
         // 当 maxScore < 1（如 1/5、1/100）时，下一次允许条件是 newScore <= 1，故 targetScore = Max(1, maxScore)
         var targetScore  = Math.Max(1d, rule.maxScore);
         var retryAfterMs = (uint)Math.Ceiling((newScore - targetScore) / rule.scoreRecoveryPerMs);
         return (false, newScore, retryAfterMs);
     }

     public bool checkAndUpdateLimiters(
         ushort              msgCode,
         RateLimitRule       globalRule,
         RateLimitRule       perMsgRule,
         out ServerErrorCode rejectedCode,
         out uint            retryAfterMs
     ) {
         lock (this._limiterLock) {
             var now    = Timer.getServerRunTime().TotalMilliseconds;
             var gState = this._limiterDict.GetValueOrDefault(NetHandlerPolicyTable.GlobalBucketKey); // 0
             var gEval  = _evaluateBucket(globalRule, gState, now);
             if (!gEval.Allowed) {
                 rejectedCode = ServerErrorCode.Common_RequestTooFrequent_0001;
                 retryAfterMs = gEval.RetryAfterMs;
                 return false;
             }

             var mState = this._limiterDict.GetValueOrDefault(msgCode);
             var mEval  = _evaluateBucket(perMsgRule, mState, now);
             if (!mEval.Allowed) {
                 rejectedCode = ServerErrorCode.Common_RequestTooFrequent_0000;
                 retryAfterMs = mEval.RetryAfterMs;
                 return false; // 绝不白扣全局桶额度
             }

             // 两桶全部通过后再原子 commit
             this._limiterDict[NetHandlerPolicyTable.GlobalBucketKey] = [gEval.NewScore, now];
             this._limiterDict[msgCode] = [mEval.NewScore, now];
             rejectedCode = default;
             retryAfterMs = 0u;
             return true;
         }
     }
     ```
     - **M1b-3** 清理全部 280 个 `Nmh` 后彻底移除旧 1 参数 `checkAndUpdateLimiter` 重载（M1b-1–M1b-2 过渡期仅保留给未迁 `Nmh`）。
   - **连接级在途请求表 `_inFlightRequestIds`（`O(1)` 判重 + 单次回复保护 + 并发上限）**：
     - `ConcurrentDictionary<uint, byte> _inFlightRequestIds`（状态字节：`0 = Pending, 1 = Replied`）+ `Interlocked` `_inFlightCount` + `MaxInFlightRequests = 64`（或 `128`）；
     - 暴露 `hasInFlightRequest(uint requestId)`、`tryEnterInFlightRequest(uint requestId)`（返回 `Success / DuplicateRequestId / TooManyInFlight`）、`tryMarkReplied(uint requestId)`（供 `INetService.reply()` 做原子单次发送保护）、`leaveInFlightRequest(uint requestId)`、`clearInFlightRequests()`。
   - **连接级用户活跃时间节流槽**：`private long _lastReportedUserActivitySec;`（`Interlocked.Exchange` 保证同秒最多触发 1 次非阻塞 `IGrainUser.setLastActivityTimestamp(nowSec)`）。
   - **LOH 安全、防漏还的单线程分片接收循环 `RunReceiveLoopAsync`**：
     - 每连接仅常驻一个 **`byte[4096]`** 小缓冲处理 99% 的单帧小包快路径（`result.EndOfMessage == true` 时直接传递 `buf.AsSpan(0, result.Count)`，零拷贝、零堆分配）；
     - 仅当遇 `!result.EndOfMessage` 多分片或累计超过 `4 KB` 时，使用带 **`using`** 作用域的 **`PooledBufferWriter`**（封装 `ArrayPool<byte>.Shared` 扩容并在 `Dispose` 中确定性归还）或 **`Microsoft.IO.RecyclableMemoryStream`**（上限 `MaxInboundMessageBytes = 16 * 1024 * 1024`），**取代易在异常/扩容分支漏还数组的手写分段循环**，并杜绝永不缩容缓冲钉死 LOH。
     - 停服中（`_isStopping == true`）仅静默丢弃业务帧而不提前关连接；非 `Binary`（如 `Text`）直接关闭；收到 `Close` 或连接断开时退出循环并调 `onTransportClosed()`。
   - **`BoundedChannel` 单消费者发送泵 + 四态原子 `_closeState`**：
     - 通道类型 `BoundedChannel<(uint RequestId, byte Flags, NetPacket Packet)>`，容量 `512`（或 `1024`），`SingleReader = true, SingleWriter = false`；
     - **`send()` 背压防误杀**：
       ```csharp
       if (Volatile.Read(ref this._closeState) != CloseStateOpen) {
           return; // 已进入排空/关闭态，静默丢弃，绝不误调 abort() 掐断维护通知
       }
       if (!this._sendChannel.Writer.TryWrite((requestId, flags, netPacket))) {
           if (Volatile.Read(ref this._closeState) == CloseStateOpen) {
               this._logger.LogWarning("Send channel full on {ConnectionId}; aborting slow client.", this._connectionId);
               this.abort();
           }
       }
       ```
     - **分层零浪费发送**：
       - `payload.Length <= 65_536`：租用 `ArrayPool<byte>.Shared.Rent(8 + payload.Length)` 写 8B LE 头 + `payload.Span`，单次 `await _webSocket.SendAsync(buffer.AsMemory(0, totalLen), WebSocketMessageType.Binary, endOfMessage: true, ct)` 后归还池（零 GC、零 LOH、单系统调用）；
       - `payload.Length > 65_536`：复用固定 `byte[8]` 写头，连续 `await _webSocket.SendAsync(header, Binary, false, ct)` + `await _webSocket.SendAsync(payload, Binary, true, ct)`（Kestrel 原生真零拷贝、零 LOH）。
     - **四态原子状态机**：`Open = 0 / GracefulDraining = 1 / Aborted = 2 / TransportClosed = 3`，配合 `_closeInvoked`（`Interlocked.Exchange`）确保 `CloseOutputAsync` / `Abort` 严格单次调用：
       - `Task closeGracefully()`：CAS `Open -> GracefulDraining`，`TryComplete()` + `clearInFlightRequests()`，返回带 `1–2s` 超时的 `_pumpTask`，泵排空后在 `finally` 中唯一调用 `CloseOutputAsync`；
       - `void abort()`：非 `TransportClosed` 时切至 `Aborted`，`TryComplete()` + `clearInFlightRequests()` + 取消发送 CTS + 单次 `WebSocket.Abort()`；
       - `void onTransportClosed()`（接收循环退出时调用）：切至 `TransportClosed`，`clearInFlightRequests()` + `TryComplete()` + 取消发送 CTS，**不再调用 `CloseOutputAsync`**。

### 4.4 `Program.cs` 现代托管、`IHostedLifecycleService` 停机顺序与传输层保活（M0）

1. **`Twgs.MainServer/Twgs.MainServer.csproj`**：移除 `TouchSocket` 与 `TouchSocket.Http` 包引用。
2. **`Twgs.MainServer/src/Program.cs`**：删除手写 `ManualResetEvent` / 锁 / `Console.CancelKeyPress` 逻辑，改用 .NET 10 现代 **`WebApplication.CreateBuilder(args)`** + `builder.Host.UseOrleans(...)` + `HostOptions.ShutdownTimeout = TimeSpan.FromSeconds(10)`（对齐 `PM2_KILL_TIMEOUT`，原生响应 `SIGINT`/`SIGTERM`）+ `await app.RunAsync()`：
   - Kestrel 监听 `ServerConfiguration.ServerUrl` 端口 + 可选 `X509CertificateLoader.LoadPkcs12FromFile` PFX HTTPS；
   - **反向代理 / Cloudflare IP 评估**：源码注释显示 `tinywars.online` 经由 Cloudflare；若生产环境 Kestrel 前置反代，M0 评估启用 `UseForwardedHeaders`（**仅信任已知代理网段**，严禁无条件信任所有转发头），避免 `RemoteIpAddress` 与登录 IP 全记录为代理地址；
   - `app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(20), KeepAliveTimeout = TimeSpan.FromSeconds(15) });`；
   - `app.MapGet("/health", () => Results.Ok("ok"));`；
   - 中间件拦截 `context.WebSockets.IsWebSocketRequest`（任意路径）转交 `netService.HandleWebSocketAsync(context)`。
3. **`NetService` 实现 `IHostedLifecycleService`（杜绝停机阶段竞态）**：
   - .NET 8/9/10 的 `Host.StopAsync()` 会先执行所有 **`IHostedLifecycleService.StoppingAsync()`**，再执行普通 `IHostedService.StopAsync()`（避免普通 `IHostedService` 晚于 Kestrel 的 `GenericWebHostService` 进入停机）。
   - `StoppingAsync(CancellationToken ct)`：`this._isStopping = true` → 退订 tick listener → `pushBroadcast(MsgCommonServerDisconnect, usersOnly: false)` → `Task.WhenAll(CloseAllConnectionsGracefully()).WaitAsync(TimeSpan.FromSeconds(2), ct)`（超时/取消后补调 `AbortRemainingConnections()`），保证在 Kestrel 与 Orleans Silo 停机**之前**完成广播与优雅排空。
   - `StartingAsync` / `StartedAsync` / `StartAsync` / `StopAsync` / `StoppedAsync` 按需实现。
4. **传输层保活与浏览器后台标签页兼容**：
   - 由 Kestrel 原生 RFC 6455 Ping/Pong（`KeepAliveInterval = 20s`、`KeepAliveTimeout = 15s`）负责死连接检测——**浏览器即使在后台标签页冻结/节流 JS 定时器到 60s，底层网络栈仍会自动回复 Pong**。
   - **移除原 20s（或 30s）仅认上行 Binary 帧的激进踢人逻辑**；`OnTimerTick()` 首行 `if (this._isStopping) { return; }`，保留每日 `deleteExpiredMessages` 及可选的宽松业务空闲兜底（如 `>= 300s`）。

### 4.5 入站 10 步守卫与纯 Schema `NmhPublics.Generated.cs`（M1b-1–M1b-3）

`NetService.HandleWebSocketAsync` 接收循环处理每条完整消息的严格顺序（M1b-1–M1b-2 过渡期由生成派发器按 handler 返回签名自动分流：已迁 handler 走完整 10 步守卫，未迁存量 `Task` handler 暂走旧路径）：
1. **停服静默丢弃**：`if (this._isStopping) { return; }`（不提前断连，等待维护广播排空）。
2. **帧长守卫**：`span.Length < 8` 直接 `return`（Debug/Warn）。
3. **解析 8B LE 帧头**：读取 `requestId`、`msgCode`、`flags`、`reserved`，切片 `cSpan = span[8..]`。
4. **前置重复 `requestId` 判重（关键！）**：若 `requestId > 0` 且 `connection.hasInFlightRequest(requestId)`，记 `Warning` 并**强制以 `requestId = 0` 回 `SystemError(0003)`** 后 `return`——放在步骤 5–9 之前，确保恶意/异常重复 ID 即使触发限流、鉴权失败或解码错误也**绝不会带原 `requestId` 误杀合法在途请求**。
5. **`FrameFlags` 与 `requestId == 0` 校验**：含未支持的 `Compressed` 位回 `SystemError(requestId, 0004)`；`StrictRequireRequestId == true`（M9 开启）且 `requestId == 0` 回 `SystemError(0, 0000)`；`FrameKind` 非法回 `SystemError(requestId, 0004)`。
6. **查策略表 + 原子双桶限流（反序列化之前）**：查 `NetHandlerPolicyTable.tryGet(msgCode, out var policy)`（数组下标 `O(1)`）；未命中（未知 `msgCode`/纯推送）回 `SystemError(requestId, 0004)` 并 `return`。调用 `connection.checkAndUpdateLimiters(msgCode, NetHandlerPolicyTable.GlobalLimiter, policy.Limiter, out var rejectedCode, out var retryAfterMs)`；拒收时回 `SystemError(requestId, rejectedCode, retryAfterMs)` 并 `return`。
7. **鉴权 + 每秒节流非阻塞活跃更新（反序列化之前）**：
   - 若 `policy.RequiresAuth`：取 `requesterUserId = this.getUserId(connectionId)`；未登录直接回 `SystemError(requestId, Common_UserNotLoggedIn_0000)` 并 `return`。否则若 `connection.tryClaimActivityReportSecond(nowSec)` 为 `true`，以 fire-and-forget + `try/catch` 日志调用 `IGrainUser.setLastActivityTimestamp(nowSec)`——**彻底消除原先 272 个 `Nmh` 每请求串行 `await IGrainUser` 的 Actor 排队瓶颈**。
8. **同步解析 `C` 载荷**：调用 `NmhPublics.tryCreateHandler(msgCode, cSpan, requesterUserId, requestId)`（直接 `Parser.ParseFrom(cSpan)`，不跨 `await` 捕获 `ReadOnlySpan<byte>`）。抛 `InvalidProtocolBufferException` 时记 `Warning` 并回 `SystemError(requestId, 0004)`。
9. **登记在途槽位**（`requestId > 0`）：`connection.tryEnterInFlightRequest(requestId)`——`DuplicateRequestId` 以 `requestId = 0` 回 `SystemError(0003)`；`TooManyInFlight` 回 `SystemError(requestId, 0005)`。
10. **异步托管执行 `handleWithGuardAsync`**：
    - **普通接口（~95%，`Task<NetPacket<TRes>>` / `Task<TRes>`）**：`await` 得到强类型 `NetPacket` 后做防御性校验（`isEmpty || msgCode != expected`，异常回 `0002`），再按 `requestId > 0` 标 `tryMarkReplied` 并发送 `(requestId, FrameFlags.Response, reply)`（M1b-1–M8 过渡期若 `requestId == 0` 则发 `(0u, FrameFlags.Push, reply)`）；
    - **有序回包接口（~5%，`Task<ReplyReceipt<TRes>>`）**：Grain 已在持久化完成后、后续 Push 触发前通过 `INetService.reply(target, pkt)` 完成严格有序入队并标记 `Replied`；此处仅兜底校验若未发送（且非断线）记 `Error` 并回 `SystemError(requestId, 0002)`；
    - `catch (Exception ex)`：记 `Error` 并回 `SystemError(requestId, 0001)`；
    - `finally`：若 `requestId > 0` 调用 `connection.leaveInFlightRequest(requestId)`。

`NmhPublics.Generated.cs` 终态模板（**纯 Schema 跳表，无 `NmhMetadata` / 鉴权清单**；M1b-3 起移除过渡 `Task` 重载）：
```csharp
public static partial class NmhPublics {
    public static Func<INetService, IClusterClient, string, Task<DispatchResult>>? tryCreateHandler(
        ushort             msgCode,
        ReadOnlySpan<byte> cBytes,
        int?               requesterUserId,
        uint               requestId
    ) => msgCode switch {
        // 普通接口（~95%）：返回 Task<NetPacket<MsgXxx.Types.S>> 或 Task<MsgXxx.Types.S>
        MessageContainer.MsgAtCreateTourneyFieldNumber =>
            ParseReturn(NetMessage.Types.MsgAtCreateTourney.Types.C.Parser, cBytes,
                (c, ns, cc, id) => c.handle(ns, cc, id, requesterUserId!.Value)),
        // 有序回包接口（~5%）：显式传入 RpcReplyTarget<MsgXxx.Types.S>，返回 Task<ReplyReceipt<MsgXxx.Types.S>>
        MessageContainer.MsgMpwExecuteWarOperationFieldNumber =>
            ParseOrdered(MessageContainer.MsgMpwExecuteWarOperationFieldNumber, NetMessage.Types.MsgMpwExecuteWarOperation.Types.C.Parser, cBytes,
                (c, ns, cc, id) => c.handle(ns, cc, new(id, requestId), requesterUserId!.Value)),
        // ... 其余 278 条分支 ...
        _ => null,
    };
}
```
> 注：因为鉴权与 `requesterUserId` 已在入口统一校验并传入，272 个 `Nmh` 不再需要各自重复写 `getUserId` / `checkAndUpdateLimiter` / `await updateLastActivityTimestamp()` 样板代码（每个 `Nmh` 仍只改造一轮）。

### 4.6 6 处既有后端 Bug 修复、批量查询真并发、摘要标志位与 20 处预编码缓存

1. **6 处既有后端 Bug 修复（M1b-1 完成主体，Bug #4 在 M1b-3 随战局执行器完成）**：
   1. **`NmhUserGetPublicInfoArray` 直返数组 + 消除 `AsParallel()` 假并发与 N+1 SQL**：
      - 现有 `NmhUserGetPublicInfoArray` 与 `NmhNormalMapGetBriefDataArray` 误用了 `foreach (var id in ids.AsParallel()) { await ... }`——在 C# 中 PLINQ 配 `foreach` + `await` **实际仍是完全串行**等待；且 `NmhUserGetPublicInfoArray` 逐个调用 `StoreForUser.checkHasUser(userId)` 造成最多 100 次 N+1 MySQL 查询。
      - 改为：**单次 SQL `WHERE UserId IN (...)` 批量校验存在性 + `Task.WhenAll(...)` 真并发读取 Grain 缓存**（`NmhNormalMapGetBriefDataArray` 同理改用 `Task.WhenAll`），单批上限收缩至 `<= 100`。
      - `IGrainUser` 缓存 `UserPublicInfo`（同步全部 14 处 `_encodedMsgUserGetPublicInfo = null` 置空，或让响应字段直接用 `repeated bytes` 避免服务端先编再解再编），并发拉取填入 `UserPublicInfoArray` 单次返回。
   2. **`GrainChatMapReview.exeChatAddMessage`（L64–L79）**：评图委员发言时直接返回发起者的 `NetPacket<...>`，广播循环通过 `excludeConnectionId` 排除发起者连接。
   3. **`NmhGmUpdateReplayInfo`（L53–L64）**：置 `isGenerating = true` 后立即返回单次 ACK `NetPacket<...>`，后台任务执行循环并用 `try/finally` 重置标记。
   4. **`GrainMpwWar.exeMpwExecuteWarOperation` + `Executor.executeAndRespond`（M1b-3）**：返回错误 `NetPacket<MsgMpwExecuteWarOperation.Types.S>` 并补设 `WarId = war.getWarId()`，天然消除重复错误包发送。
   5. **`NmhAtSetBootTimer.cs:64`**：将误写的 `MsgAtSetName` 改为 `MsgAtSetBootTimer.Types.S`（幽灵类型 `NetPacket<MsgAtSetBootTimer.Types.S>` 会在编译期直接拦截此类错误）。
   6. **`Grain{Mcr,Ccr,Mfr}Room.exeGetRoomPlayerInfo` 失效房间双包冲突**：固定改为**单包成功响应 `ErrorCode = 0, RoomId = roomId, RoomPlayerInfo = null`**（[McrRoomInfoPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiCustomRoom/view/McrRoomInfoPanel.ts#L375-L384) 及 `Ccr`/`Mfr` 依赖此成功消息自动关窗，严禁改发非 0 `ErrorCode`）。
   - *同步填充摘要标志位*：`Twgs.Common/src/ProtoHelpers/PhMapNormalMapBriefData.cs` `create()` 遍历 `templateWarRuleArray` 显式写入 `hasMrwFogRule` 与 `hasMrwNonFogRule`（`true` 或 `false`，不为未设置）。
2. **保留的 13 个 Grain / 20 处预编码 `NetPacket<MsgXxx.Types.S>?` 缓存（直接作为 `Task<NetPacket<TRes>>` 返回值与 `.toUntyped()` Push 载荷复用，零重编码、零深拷贝）**：
   - `GrainAutoTourney` (3)：`_encodedMsgAtGetTourneyInfo`、`_encodedMsgAtGetFullMapInfo`、`_encodedMsgAtGetFullBracketInfo`
   - `GrainAutoTourneyManager` (1)：`_encodedMsgAtGetPhaseInfo`
   - `GrainCampaignLeaderboard` (2)：`_encodedMsgCampaignGetCampaignLeaderboard`、`_encodedMsgCampaignGetCampaignMapLeaderboardDict`
   - `GrainLbMrwRank` (1)：`_encodedRankList`
   - `GrainLbSpmOverall` (1 dict)：`_encodedMsgDictForLbSpmOverallGetTopDataArray`
   - `GrainNormalMap` (2)：`_encodedMsgNormalMapGetBriefData`、`_encodedMsgMapGetRawData`
   - `GrainNormalMapManager` (2)：`_encodedMsgMapGetMapTag`、`_encodedMsgNormalMapGetAllEnabledBriefDataVersions`
   - `GrainReplayManager` (2)：`_encodedMsgCommonGetCoStatistics`、`_encodedMsgReplayGetAllInfoVersions`
   - `GrainRlwLeaderboard` (1)：`_encodedMsgRlwGetLeaderboard`
   - `GrainCcrRoom` (1)、`GrainMcrRoom` (1)、`GrainMfrRoom` (1)：`_encodedMsg*GetRoomStaticInfo`
   - `GrainUser` (2)：`_encodedMsgUserGetPublicInfo`、`_encodedMsgUserGetBriefInfo`

---

## 5. 前端网络、重试、读模型与分层架构规范（`TinyWarsClientInVite`）

### 5.1 `Logger`、`WebsocketConnection`、`Retry`、`Manager` 与渐进 ESLint 防护

1. **`src/Logger.ts` & `src/networks/WebsocketConnection.ts`**（移除 `MessageContainer` 导入）：
   - `Logger` 新增 `checkIsLogEnabled(): boolean`。
   - `sendFrame(requestId, msgCode, flags, payload)` 分配 `new Uint8Array(8 + payload.byteLength)`，小端写 `requestId`（0）、`msgCode`（4）、`flags`（6）、`reserved = 0`（7），拷贝 `payload` 到 offset `8` 发送。
   - 收包校验 `byteLength >= 8`，读 `requestId`、`msgCode`、`flags`；检查 `flags` 不含未支持的 `Compressed` 位（否则 `Logger.warn` 丢弃）；`requestId !== 0 && shouldDecodeRequestId && !shouldDecodeRequestId(requestId)` 时**零解码丢弃**；用 **`try/catch` 包裹 `Networks_NetProtocolMap.decodeResponsePayload(msgCode, rawBytes.subarray(8))`**（防畸形帧打到 `window.onerror`）；仅在 `Logger.checkIsLogEnabled()` 时调 `decoded.sData.toJson()`（移除旧 `rawBytes.byteLength + 4`）。
2. **`src/networks/Manager.ts`**（移除 `MessageContainer` 与 `MsgMpwCommonHandleBoot` 导入；**对 `LegacyEventSink` 零依赖**）：
   - **`NetworkRequestError` 显式分离系统错误与业务错误**（严禁把 `MsgCommonError.S` 当成 `MsgXxx.S` 喂给旧 `MsgXxxFailed` 监听）：
     ```ts
     export type NetworkRequestErrorKind =
         | "system_error"   // FrameKind.SystemError（MsgCommonError.S：限流/0000–0005/未登录）
         | "business_error" // FrameKind.Response 且 sData.getErrorCode() !== 0（强类型 MsgXxx.S）
         | "not_connected"
         | "disconnected"
         | "timeout"
         | "aborted";
     ```
     - `system_error`：暴露顶层 `errorCode` 与 **`retryAfterMs?: number`**（取自 `MsgCommonError.S.getRetryAfterMs()`），不作为业务 `response` 抛出；
     - `business_error`：暴露 `errorCode` 与强类型业务 `response`（`MsgXxx.S`），仅通过 `Promise.reject` 交给调用方（仅存的 5 个旧表单 `Msg*Failed` 由 `LegacyCommandBridge.legacyModelCommand` 捕获后派发，详见 5.4）。
   - `request<K>(msgName, payload?, options?)`（默认超时 `15_000 ms`，支持 `suppressErrorToast` 与 `signal`；无字段 `C` 消息可省略 `payload`）：
     - **`AbortSignal` 只读铁律**：`signal` **仅允许**用于只读查询（`ReadResource` / `GET` 语义接口）。**写命令（Mutation，如 `setNickname`、`executeWarOperation`、`saveWar` 等）严禁将 UI 取消信号传入 `Networks_Manager.request`**，避免组件卸载时删掉 `_pendingRequests`、导致服务端已提交成功的回包被零解码丢弃并漏跑 `applyMsg*`。
     - 所有 `*Model` / `*Provider` 写命令方法末尾接收可选 `options?: RequestOptions`，便于未来 React 表单传 `suppressErrorToast: true` 就地渲染错误。
   - `onPush<K>(msgName, callback)`：仅订阅 `FrameKind.Push`（返回退订函数）。
   - `dispatchDecoded(decoded, requestId, frameKind)`：
     - `frameKind === Response | SystemError`（或 `requestId !== 0`）：取出并删除 `_pendingRequests.get(requestId)`，未命中直接丢弃；`frameKind === SystemError` 或 `decoded.msgName !== entry.msgName` 按 Toast 策略提示并 `reject(NetworkRequestError("system_error", ...))`；否则若 `_getResponseErrorCode(decoded.sData)`（调用 `getErrorCode()`，禁 `toJson()`）非 `0` 则按 Toast 策略提示并 `reject(NetworkRequestError("business_error", ...))`；成功则 `resolve(decoded.sData)`，**绝不转发 Push**。
     - `frameKind === Push`（`requestId === 0`）：分发给 `onPush` / `addListeners`。
   - Toast 策略：`system_error` / `business_error` 自动弹（`MsgMpwCommonHandleBoot` 与 `Common_RequestTooFrequent_0001` 豁免；`0000`/`0005` 重试非末次自动抑制）；`not_connected` 弹 A0014；`timeout`/`aborted`/`disconnected` 不弹。
   - 断线/销毁连接立即 fail-fast reject 全部 `_pendingRequests` 为 `"disconnected"`。
   - M1a–M8 保留 `@deprecated send(containerJson: LegacySendContainerJson)`（基于 `NetRequestMap` 推导，以 `requestId = 0, FrameKind.Push` 发帧），M9 删除 `send()` 与 `getMessageName()`。
3. **`src/networks/Retry.ts`（`Networks_Retry`，导出于 `Networks_Manager` 之后）**：
   - `createConcurrencyLimiter(maxConcurrent)` + `backgroundRequestLimiter`（默认 `16`）；**`limiter` 仅包裹单次 `Networks_Manager.request()` 尝试**（`withRetry` 在外层），退避睡眠期间立即释放槽位防队头阻塞；心跳与交互写命令绕过。
   - `abortableSleep(delayMs, signal)`、`withRetry`（默认 `maxRetryCount = 5`、`baseDelayMs = 1_000`、`max = 8_000`）、`requestWithRetry`（非末次尝试自动传 `suppressErrorToast: true`）。
   - `defaultShouldRetry` 重试 `kind === "system_error"`（以及 M1a–M8 过渡期可能的 `business_error`）下的 `Common_RequestTooFrequent_0000`、`Common_RequestTooFrequent_0001` 与 `NetService_OnWebSocketReceived_0005`（**不对 15s `timeout` 默认 5 连重试**）。
   - `defaultGetRetryDelayMs` 优先读取顶层 **`error.retryAfterMs`**（裁剪至 `[100, 10_000] ms` 加 `±10%` 抖动），否则指数退避 + 抖动。
4. **渐进式 ESLint `no-floating-promises` 与 `AppCore.ts` 兜底**：
   - **`eslint.config.ts`**：当前仅使用无类型检查的 `tseslint.configs.recommended`；改为针对**核心/已迁移目录**单独启用 `languageOptions.parserOptions.projectService = true` + `@typescript-eslint/no-floating-promises`（M1a 覆盖 `src/networks/**` 与 `src/appSessions/AppCore.ts`，M2–M8 随各域迁移扩围，M9 覆盖全部非 legacy 核心模块），绝不在 M1a 强行扫 123 个未改旧 Egret 面板。
   - **[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L413-L440) `unhandledrejection`**：遇到 `NetworkRequestError` 时绝不调 `_showErrorText()`（不弹崩溃窗、不私聊管理员）；开发态（`import.meta.env?.DEV`）输出醒目 `console.error`，生产态记 `Logger.warn`；`_showErrorText()` 私聊上报传 `{ suppressErrorToast: true }` 且静默 `.catch(() => {})`（无网络跳过）。

### 5.2 必须保留 Push 监听的消息分类清单

| 类别 | 消息列表 |
| :--- | :--- |
| **10 个纯推送（无 `C`）** | `MsgCommonError`、`MsgCommonServerDisconnect`、`MsgMpwCommonBroadcastGameStart`、`MsgMrrDeleteRoomByServer`、`MsgMmrDeleteRoomByServer`、`MsgAtrDeleteRoomByServer`、`MsgMailGetAllMailArray`、`MsgMailGetMail`、`MsgCampaignGetScore`、`MsgRlwLevelClearValidated` |
| **登录附带推送（`GrainUser`）** | `MsgMailGetAllMailArray`、`MsgMrrGetMaxConcurrentCount`、`MsgMrrGetBannedNormalMapIdArray`、`MsgMrrGetBootTimerDaysRange`、`MsgMmrGetMaxConcurrentCount`、`MsgMmrGetBannedNormalMapIdArray`、`MsgMmrGetBootTimerDaysRange`、`MsgBroadcastGetAllMessageIdArray`、`MsgMmGetReviewingMaps` |
| **多端/多标签页状态同步** | `MsgUserCompleteAccount`、`MsgUserSetNickname`、`MsgUserSetDiscordInfo`、`MsgUserSetSettings`、`MsgUserSetRelation`、`MsgUserSetAvatarId`、`MsgUserSetMapEditorAutoSaveTime`、`MsgUserSetCoBgmSettings`、`MsgUserSetSceneBgmSettings`、`MsgUserSetShowMedalIdArray`、`MsgUserModifyFavoriteReplayIdArray`、`MsgUserRequestEmailVerificationCode`、`MsgUserVerifyEmail`、`MsgUserSetMapRating`、`MsgUserGetPublicInfo`、`MsgUserGetBriefInfo`、`MsgGmSetUserPrivilege`、`MsgUserLogout`、`MsgMailDeleteMail`、`MsgMailSetIsNew`、`MsgReplaySetSelfRating`、`MsgCampaignValidateWar`、`MsgAtRegister`、`Msg{Mrr,Mmr}SetMaxConcurrentCount`、`Msg{Mrr,Mmr}SetBannedNormalMapIdArray`、`Msg{Mrr,Mmr}SetBootTimerDaysRange` |
| **聊天/广播/公共目录/管理** | `MsgChatAddMessage`、`MsgChatDeleteMessage`、`MsgChatUpdateReadProgress`、`MsgBroadcastGetAllMessageIdArray`、`MsgMapGetMapTag`、`MsgNormalMapGetBriefDataVersion`、`MsgReplayGetInfoVersion`、`MsgCmGetDesigningCampaignIdArray`、`MsgRmGetDesigningCampaignIdArray`、`MsgAtGetPhaseInfo`、`MsgAtGetTourneyInfo`、`MsgAtGetGlobalSettings`、`MsgAtGetFullBracketInfo`、`MsgAtGetFullMapInfo`、`MsgAtGetUserArray`、`MsgAtGetRegistrationInfo` |
| **房间与战局/时间戳同步** | `Msg{Mcr,Mfr,Ccr}GetJoinedRoomIdArray`、`Msg{Mcr,Mfr,Ccr}GetRoomStaticInfo`、`Msg{Mcr,Mfr,Ccr}GetRoomPlayerInfo`、`Msg{Mcr,Mfr,Ccr}ExitRoom`、`Msg{Mcr,Mfr,Ccr}DeleteRoom`、`Msg{Mrr,Mmr,Atr}GetJoinedRoomIdArray`、`Msg{Mrr,Mmr,Atr}GetRoomPublicInfo`、`Msg{Mrr,Mmr,Atr}SetBannedCoIdArray`、`Msg{Mrr,Mmr,Atr}SetSelfSettings` 及 6 类房间其余状态/玩家变更与删除通知；`MsgMpwExecuteWarOperation`、`MsgMpwCommonMarkGrid`、`MsgMpwCommonSetGridMarkList`、`MsgMpwCommonSetHiddenGridMarkTypeIdList`、`MsgMpwCommonGetWarTimestamp`、`MsgMpwWatchGetIncomingInfo`、`MsgMpwWatchGetOutgoingInfo`、`MsgMeGetMapDataTimestamp`、`MsgCampaignGetMapTimestamp`、`MsgRlwGetMapTimestamp` |

> **非 Push 核查说明**：以下 5 条消息服务端均为纯 1:1 回复，无需 Push 监听：`MsgMmReviewMap`、`MsgNormalMapGetAllEnabledBriefDataVersions`、`MsgReplayGetAllInfoVersions`、`MsgCampaignGetAllMapTimestampArray`、`MsgRlwGetAllMapTimestampArray`。凡兼具 RPC 与 Push 的消息，一律在 `*Model` / `*Provider` 抽取共享纯函数 `applyMsgXxx(data)`。

### 5.3 统一 `createReadResource`、`Networks_RpcReadResource` 与微批聚合（M2 起实施）

1. **统一内核 `src/auxiliaryTypes/ReadResource.ts`**（零 `Networks_Manager` / `Utils_ServerErrorCode` / `Notifications_Dispatcher` 依赖；M2–M8 暂保留互斥旧 `{ accessor }` 分支，M9 删除并退役 `CachedDataAccessor.ts`）：
   - 单一内核 `createReadResource`（接收可选 `local?: LayeredLocalOptions`、`maxEntries?: number`）；`createMemoryReadResource` / `createLayeredReadResource` 退化为薄包装。
   - 统一不变量：唯一快照表、代际 + `_clearEpoch` ABA 防护（覆盖 HTTP `GameConfigResource`）、每 key 唯一 `AbortController`、强类型 `KeyType` 直传（消除 `_parseCampaignMapKey`/`_parseLevelMapKey` 与 `_keyByCacheKey`）、`normalizeData -> 快照写入 + hub.notify -> afterCommit FIFO 队列 -> local?.writeLocal` 单一提交链。
   - **对外接口增强**：
     - `readonly getCacheKey: (key: KeyType) => CacheKey`：适配 React `useSyncExternalStore` 复合对象 key 稳定性；
     - `readonly load: (key, forceOrOptions?: boolean | { readonly force?: "coalesce" | "restart" }) => Promise<Undefinable<DataType>>`：失败/取消返回 `null`（兼容旧代码）；`true`/`"coalesce"` 跳过新鲜缓存但复用同阶段在途请求，`"restart"` 立即 abort 旧请求并重发；
     - **`readonly loadOrThrow: (key, forceOrOptions?) => Promise<Undefinable<DataType>>`**：底层与 `load` 共享同一管线，但在网络/超时/限流失败时直接抛出原错误，让调用方与未来 React 能区分「业务不存在 `null`」与「请求失败」；
     - **可选 `maxEntries?: number`（`Map` LRU 驱逐）**：仅驱逐无活跃订阅者且非 in-flight 条目，防止 `"public"` 大体量资源在 React SPA 长会话下内存无限增长。**LRU 纯度铁律**：**严禁在 `getSnapshot(key)`（React `useSyncExternalStore` 高频调用）中重排 `Map` 热度**，仅在 `load()` / `setData()` 时更新热度。
     - **断线/取消回滚**：捕获 `NetworkRequestError` 且 `kind === "disconnected" | "aborted"`（或 `signal.aborted`）时，统一回滚（保留旧 `ready` 数据或回退 `idle`），**绝不污染快照为 `status: "error"`**。
   - `ctx.afterCommit(fn)`：仅在校验 `_isPipelineCurrent` 通过并写入快照后同步执行；被中止/登出/Push 覆盖时自动丢弃。
2. **外置声明式 `src/networks/RpcReadResource.ts`**（`Networks_RpcReadResource`，位于 `Networks_LegacyEventSink` 与 `Networks_Retry` 之后，**零 `Notifications_Dispatcher` 导入**）：
   - `createMemory` / `createLayered` 统一封装：单次尝试级 `backgroundRequestLimiter` + `requestWithRetry(..., { signal, suppressErrorToast: true })` + 可选 `legacyEventMsgName`（在 `afterCommit` 内调用 `Networks_LegacyEventSink.emitCommitted(msgName, sData)`，兼容 143 处旧 Egret `Msg*Get*` 监听与 31 个读取完整 `Msg*.S` 的回调）。
   - **微批聚合 `createBatchLoader`（DataLoader 模式）**：
     - 默认使用 **`queueMicrotask`（0ms 延迟）** 合并同一微任务/同帧渲染循环内的并发单条 `load(id)`，避免给单次点击白加 16ms 定时器延迟；
     - 分块上限 **`maxBatchSize <= 100`**（对齐 M1b-1 放宽的 `MsgUserGetPublicInfoArray` `20, 10`）；
     - **空洞 ID 显式写 `null`**：对 `请求 ID 集合 − 返回数组 ID 集合` 逐项显式提交 `null`，防止不存在的 ID 反复穿透查询；
     - **引用计数 `AbortController`**：共享批次中取消单个 key **绝不**取消整批 RPC，仅当批内全部 key 都取消时才 abort 底层请求，且已失效 key 在拆包提交时由代际校验跳过；
     - **M2 优先接入 `Users_Model.UserPublicInfoResource`**（绑定 M1b-1 直返数组的 `MsgUserGetPublicInfoArray`），后续按需复用到 `NormalMapBriefData`、`ReplayInfo`。
3. **7 处空 Barrier 拆除与生命周期计数演进**（`tests/domain-read-models-lifecycle.test.mjs`）：
   - **M2** 拆 `NormalMapModel._briefDataArrayAccessor`；**M6** 拆 `RwModel._replayInfoArrayAccessor`；**M7** 拆 `SpmModel._dataArrayAccessor`、`MeModel._dataArrayAccessor`、`Campaigns_Mains_Provider._campaignMapRawDataArrayAccessor`；**M8** 拆 `RogueLike_Mains_Provider._levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`。
   - 计数演进：`BARRIER_MANIFEST` `7 -> M2:6 -> M6:5 -> M7:2 -> M8/M9:0`；`entries.length` `90 -> 89 -> 88 -> 85 -> 83`；`publicCount` `62 -> 61 -> 60 -> 59 -> 58`；`userCount` `28 -> M7:26 -> M8/M9:25`；`CachedDataAccessor` `86 -> 85 -> 84 -> 81 -> 79 -> M9` 退役后验 `ReadResource` = `79`。

### 5.4 纯净核心层、`Networks_Rpc` 统一提交钩子与依赖倒置 Legacy Bridge（123 个旧面板零改动）

由于旧面板（如 [LobbyTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lobby/view/LobbyTopPanel.ts#L34-L44)）监听了 `MsgUserLogin`、`MsgUserSetNickname` 等事件，而 `AppCore` 重连与未来 React 组件会**绕过 `*Proxy` 直调 `Users_Model.*`**，若只在 `*Proxy` 派发通知会导致在屏旧面板漏刷新。采用**强类型单钩子 `LegacyEventSink` + `Networks_Rpc` 收口 + 薄壳侧 `failedEvent?`**，同时保证核心 Model 零散落调用、`Networks_Manager` 零反向依赖：

```ts
// ── 1. 核心层注入点 src/networks/LegacyEventSink.ts（src/internal.ts）：强类型、仅单一 onCommitted 钩子 ──
export interface LegacyEventSink {
    readonly onCommitted : <K extends keyof Networks_NetProtocolMap.NetResponseMap>(
        msgName : K,
        sData   : Networks_NetProtocolMap.NetResponseMap[K],
    ) => void;
}
let _sink: LegacyEventSink | null = null;
export function setLegacyEventSink(sink: LegacyEventSink | null): void {
    _sink = sink;
}
export function emitCommitted<K extends keyof Networks_NetProtocolMap.NetResponseMap>(
    msgName : K,
    sData   : Networks_NetProtocolMap.NetResponseMap[K],
): void {
    _sink?.onCommitted(msgName, sData);
}

// ── 2. 统一提交收口 src/networks/Rpc.ts（src/internal.ts，位于 Networks_Manager 与 LegacyEventSink 之后）──
// 100% 强类型绑定 msgName 与 apply，保证 apply 严格先于 emitCommitted，且核心 Model 无需直接 import LegacyEventSink！
export async function call<K extends keyof Networks_NetProtocolMap.NetRequestMap>(
    msgName : K,
    payload?: Networks_NetProtocolMap.NetRequestMap[K],
    apply?  : (data: Networks_NetProtocolMap.NetResponseMap[K]) => void,
    options?: Networks_Manager.RequestOptions,
): Promise<Networks_NetProtocolMap.NetResponseMap[K]> {
    const data = await Networks_Manager.request(msgName, payload, options);
    apply?.(data);
    Networks_LegacyEventSink.emitCommitted(msgName, data);
    return data;
}

export function onPushCommit<K extends keyof Networks_NetProtocolMap.NetResponseMap>(
    msgName : K,
    apply?  : (data: Networks_NetProtocolMap.NetResponseMap[K]) => void,
): () => void {
    return Networks_Manager.onPush(msgName, (data) => {
        apply?.(data);
        Networks_LegacyEventSink.emitCommitted(msgName, data);
    });
}

// ── 3. 核心层 src/users/Model.ts（src/internal.ts）：零 LegacyEventSink 导入，写命令不传 AbortSignal ──
export function login(
    account: string, rawPassword: string, isAutoRelogin: boolean, options?: Networks_Manager.RequestOptions,
): Promise<Networks_NetProtocolMap.NetResponseMap["MsgUserLogin"]> {
    return Networks_Rpc.call("MsgUserLogin", {
        account, password : Helpers_Sha1Generator.b64_sha1(rawPassword), isAutoRelogin,
    }, applyMsgUserLogin, options); // 无论 AppCore、React 还是 Proxy 调用，共存期旧面板都能自动刷新！
}

// 含客户端预处理（SHA-1 / Gzip / innerWar 序列化）的命令即使无状态变更也 MUST 留在 internal.ts！
export function register(
    account: string, rawPassword: string, nickname: string, options?: Networks_Manager.RequestOptions,
): Promise<Networks_NetProtocolMap.NetResponseMap["MsgUserRegister"]> {
    return Networks_Rpc.call("MsgUserRegister", {
        account, password : Helpers_Sha1Generator.b64_sha1(rawPassword), nickname,
    }, undefined, options);
}

// ── 4. 旧 Egret 桥模块 src/networks/LegacyCommandBridge.ts（独立文件，由 src/internalLegacy.ts 命名空间重导出！）──
// 严禁把函数直接写进 internalLegacy.ts 本体（tests/internal-modules.test.mjs AST 强制要求仅含 export * as ...）
export function installLegacyEventSink(): () => void {
    const sink: Networks_LegacyEventSink.LegacyEventSink = {
        onCommitted : (msgName, sData) => {
            Notifications_Dispatcher.dispatch(msgName as keyof Notifications_Mapping.Mapping, { msg : sData } as never);
        },
    };
    Networks_LegacyEventSink.setLegacyEventSink(sink);
    return () => Networks_LegacyEventSink.setLegacyEventSink(null);
}

export function legacyModelCommand(
    promise     : Promise<unknown>,
    failedEvent?: keyof Notifications_Mapping.Mapping,
): void {
    void promise.catch((error: unknown) => {
        // 仅存的 5 个旧表单 Msg*Failed 下沉至此；system_error（MsgCommonError）绝不误派！
        if (
            (failedEvent != null)
            && (error instanceof Networks_Manager.NetworkRequestError)
            && (error.kind === "business_error")
        ) {
            Notifications_Dispatcher.dispatch(failedEvent, { msg : error.response } as never);
        }
        // 状态更新、成功通知与 Toast 已由 Networks_Rpc / LegacyEventSink / Manager 统一处理
    });
}

export function legacyRpcCommand<K extends keyof Networks_NetProtocolMap.NetRequestMap>(
    msgName : K,
    payload?: Networks_NetProtocolMap.NetRequestMap[K],
): void {
    legacyModelCommand(Networks_Rpc.call(msgName, payload));
}

// ── 5. @deprecated 薄壳 src/users/Proxy.ts（迁入 src/internalLegacy.ts；123 个旧面板零改动）──
export function reqLogin(account: string, rawPassword: string, isAutoRelogin: boolean): void {
    Networks_LegacyCommandBridge.legacyModelCommand(Users_Model.login(account, rawPassword, isAutoRelogin));
}
export function reqUserRegister(account: string, rawPassword: string, nickname: string): void {
    Networks_LegacyCommandBridge.legacyModelCommand(Users_Model.register(account, rawPassword, nickname));
}
export function reqSetDiscordInfo(discordInfo: UserDiscordInfoJson): void {
    Networks_LegacyCommandBridge.legacyModelCommand(
        Users_Model.setDiscordInfo(discordInfo),
        "MsgUserSetDiscordInfoFailed",
    );
}
// 查询类 MUST 调 Resource.load(key, true) 写回 Model（严禁直接 request(...).catch() 丢弃结果！）
export function reqUserGetPublicInfo(userId: number): void {
    void Users_Model.UserPublicInfoResource.load(userId, true);
}
// ~79 个“零状态变更 + 零预处理”纯 1:1 透传写命令直接调 legacyRpcCommand（未来 React 直调 Networks_Manager.request）
export function reqUserGetUsersByNickname(nickname: string, isFollowing: boolean | null): void {
    Networks_LegacyCommandBridge.legacyRpcCommand("MsgUserGetUsersByNickname", { nickname, isFollowing });
}
```
> 含 SHA-1 密码哈希的 3 个命令（`register`/`setPassword`/`resetPasswordWithEmail`）、`Helpers_Gzip` 压缩命令及 `innerWar/outerWar` 序列化命令必须留在 `src/internal.ts`；其余约 **79** 个纯透传写命令用 `legacyRpcCommand`。`installLegacyEventSink()` 在 `LegacyUiShell` 启动时调用；未来彻底退场 Egret 时，**无需修改任何核心 `*Model`/`*Provider` 文件**，仅删除 `LegacyCommandBridge.ts`、25 个薄壳及 `Networks_Rpc` / `RpcReadResource` 中 2–3 行钩子即可干净离场。

### 5.5 27 个既有网络 `*Proxy.ts` / `*Gateway.ts` 退场处置清单

> 非网络本地单人网关 `src/singlePlayerWars/LocalGateway.ts` 继续留在 `src/internal.ts`。其余 27 个网络旧壳：2 个零旧 UI 调用在 M2 直接删除，25 个迁入 `src/internalLegacy.ts` 退化为 `@deprecated` 薄壳（`tests/internal-modules.test.mjs` 静态禁止核心/React 引用）。

| 里程碑 | 文件路径 | 原导出名 | 处置 | 迁前须先迁出的核心非旧 UI 调用方 |
| :---: | :--- | :--- | :---: | :--- |
| M2 | `src/timer/TimerProxy.ts` | `Timer_TimerProxy` | **删除** | `AppCore.ts`、`TimerModel.ts` |
| M2 | `src/gameConfigs/Gateway.ts` | `GameConfigs_Gateway` | **删除** | `AppCore.ts`、`GameConfigs_Provider.ts` |
| M2 | `src/users/Proxy.ts` | `Users_Proxy` | 迁 legacy | `AppCore.ts`、`MapPreviewActions.ts`、`Users_Model.ts` |
| M2 | `src/normalMap/model/NormalMapProxy.ts` | `NormalMap_Model_NormalMapProxy` | 迁 legacy | `AppCore.ts`、`NormalMapModel.ts` |
| M2 | `src/common/model/CommonProxy.ts` | `Common_Model_CommonProxy` | 迁 legacy | `AppCore.ts`、`CommonModel.ts` |
| M3 | `src/chat/Gateway.ts` | `Chat_Gateway` | 迁 legacy | `AppCore.ts`（Push 迁 `Chat_Provider.init()`） |
| M3 | `src/broadcasts/Gateway.ts` | `Broadcasts_Gateway` | 迁 legacy | `AppCore.ts`、`Broadcasts_Provider.ts` |
| M3 | `src/changeLogs/Gateway.ts` | `ChangeLogs_Gateway` | 迁 legacy | `AppCore.ts`、`ChangeLogs_Provider.ts` |
| M3 | `src/mail/model/MailProxy.ts` | `Mail_Model_MailProxy` | 迁 legacy | `AppCore.ts`（Push 迁 `MailModel.init()`） |
| M3 | `src/leaderboard/model/LeaderboardProxy.ts` | `Leaderboard_Model_LeaderboardProxy` | 迁 legacy | `AppCore.ts`、`LeaderboardModel.ts` |
| M3 | `src/gm/model/GmProxy.ts` | `Gm_Model_GmProxy` | 迁 legacy | `AppCore.ts`（`MsgGmSetUserPrivilege` Push 迁 `Users_Model.init()`） |
| M4 | `src/multiCustomRoom/model/McrProxy.ts` | `MultiCustomRoom_Model_McrProxy` | 迁 legacy | `AppCore.ts`、`McrModel.ts` |
| M4 | `src/multiFreeRoom/model/MfrProxy.ts` | `MultiFreeRoom_Model_MfrProxy` | 迁 legacy | `AppCore.ts`、`MfrModel.ts` |
| M4 | `src/coopCustomRoom/model/CcrProxy.ts` | `CoopCustomRoom_Model_CcrProxy` | 迁 legacy | `AppCore.ts`、`CcrModel.ts` |
| M5 | `src/multiRankRoom/model/MrrProxy.ts` | `MultiRankRoom_Model_MrrProxy` | 迁 legacy | `AppCore.ts`、`MrrModel.ts` |
| M5 | `src/multiMatchRoom/model/MmrProxy.ts` | `MultiMatchRoom_Model_MmrProxy` | 迁 legacy | `AppCore.ts`、`MmrModel.ts` |
| M5 | `src/autoTourneys/mains/Gateway.ts` | `AutoTourneys_Mains_Gateway` | 迁 legacy | `AppCore.ts`、`AutoTourneys_Mains_Provider.ts` |
| M5 | `src/autoTourneys/rooms/Gateway.ts` | `AutoTourneys_Rooms_Gateway` | 迁 legacy | `AppCore.ts`、`AutoTourneys_Rooms_Provider.ts` |
| M6 | `src/multiPlayerWar/model/MpwProxy.ts` | `MultiPlayerWar_Model_MpwProxy` | 迁 legacy | `AppCore.ts`、25 个 `actionPlanners/states/Requesting*.ts`、`WarSessionController.ts`、`MpwModel.ts` |
| M6 | `src/watchWar/model/WwProxy.ts` | `WatchWar_Model_WwProxy` | 迁 legacy | `AppCore.ts`、`WwModel.ts`、`Users_Model.ts` |
| M6 | `src/replayWar/model/RwProxy.ts` | `ReplayWar_Model_RwProxy` | 迁 legacy | `AppCore.ts`、`RwModel.ts` |
| M7 | `src/singlePlayerMode/model/SpmProxy.ts` | `SinglePlayerMode_Model_SpmProxy` | 迁 legacy | `AppCore.ts`、`SpmModel.ts` |
| M7 | `src/mapEditors/models/MeProxy.ts` | `MapEditor_Models_MeProxy` | 迁 legacy | `AppCore.ts`、`BwCursorView.ts`、`WarSessionController.ts`、`MapPreviewActions.ts`、`MeModel.ts` |
| M7 | `src/campaigns/mains/Gateway.ts` | `Campaigns_Mains_Gateway` | 迁 legacy | `AppCore.ts`、`Campaigns_Mains_Provider.ts` |
| M7 | `src/campaigns/managements/Gateway.ts` | `Campaigns_Managements_Gateway` | 迁 legacy | `AppCore.ts`、`Campaigns_Managements_Provider.ts` |
| M8 | `src/rogueLike/mains/Gateway.ts` | `RogueLike_Mains_Gateway` | 迁 legacy | `AppCore.ts`、`RogueLike_Mains_Provider.ts` |
| M8 | `src/rogueLike/managements/Gateway.ts` | `RogueLike_Managements_Gateway` | 迁 legacy | `AppCore.ts`、`RogueLike_Managements_Provider.ts` |

### 5.6 全部 21 处 `Msg*Failed` 处置清单

| 处置 | 通知名 | 里程碑 | 原因 / 订阅方 |
| :--- | :--- | :---: | :--- |
| **保留（旧面板）** | `MsgUserSetDiscordInfoFailed` | M2 | `UserSetDiscordInfoPanel.ts`（仅 `business_error`） |
| **保留（旧面板）** | `MsgUserRequestEmailVerificationCodeFailed` | M2 | `UserSetEmailPanel.ts`（仅 `business_error`） |
| **保留（旧面板）** | `MsgUserRequestPasswordVerificationCodeFailed` | M2 | `UserSetPasswordWithEmailPanel.ts`（仅 `business_error`） |
| **保留（旧面板）** | `MsgCampaignCreateWarFailed` | M7 | `CampaignCreateQuickSettingsPanel.ts`（仅 `business_error`） |
| **保留（旧面板）** | `MsgRlwStartLevelFailed` | M8 | `RlwCampPanel.ts`（仅 `business_error`） |
| **保留（纯推送）** | `MsgRlwLevelClearValidatedFailed` | M8 | 无 `C` 的后台验算推送，`RogueLike_Mains_Provider` 监听 |
| **删除** | `MsgUserLoginFailed`、`MsgUserSilentLoginFailed` | M2 | 改由 `AppCore` `try/catch` |
| **删除** | `MsgUserSetNicknameFailed`、`MsgUserSetAvatarIdFailed`、`MsgUserSetMapEditorAutoSaveTimeFailed` | M2 | 无人监听 |
| **删除** | `MsgMcrCreateRoomFailed` | M4 | 无人监听 |
| **删除** | `MsgMcrGetRoomStaticInfoFailed`、`MsgMcrGetRoomPlayerInfoFailed` | M4 | 改由 `ReadResource` Promise reject |
| **删除** | `MsgMpwCommonContinueWarFailed`、`MsgMpwGetHalfwayReplayDataFailed`、`MsgMpwCommonGetUnitStatisticsFailed` | M6 | 无人监听 / Promise reject |
| **删除** | `MsgRlwStartRunFailed`、`MsgRlwConfirmLevelClearFailed` | M8 | 无人监听 |
| **删除** | `MsgRlwSaveWarFailed` | M8 | `SpwTopPanel.ts:326` / `SpwWarMenuPanel.ts:175` 迁 `Provider` 并保留 `clearPendingSaveWarPayload()` 与 `A1036` 弹窗恢复 |
| **删除** | `MsgRlwSubmitLevelClearFailed` | M8 | `AutoWarOpManager.ts:175` 迁 `Provider` 并保留 `closeBlock()` / `_isAwaitingValidation = false` 与 `A1036` 弹窗恢复 |

> 删除每条 `Msg*Failed` 时同步移除 `src/notifications/Mapping.ts` 中对应类型映射。保留的 5 个 RPC `Msg*Failed` 一律由对应 `*Proxy`/`*Gateway` 薄壳通过 `legacyModelCommand(promise, failedEvent)` 派发，不经过 `Networks_Manager` / `LegacyEventSink`。

---

## 6. 里程碑拆分与执行计划（M0、M1a、M1b-1–M1b-3、M2–M9）

### 6.1 里程碑总览

| 里程碑 | 主题 | 后端改动 | 前端 `send` | `ReadResource`（升级 / 删 Barrier） | 旧壳（删 / 迁） |
| :---: | :--- | :--- | :---: | :---: | :---: |
| **M0** | 服务端传输现代化（沿用旧协议，零客户端/Proto 改动） | TouchSocket → Kestrel + `IHostedLifecycleService` + `PooledBufferWriter` | 0 | 0 | 0 |
| **M1a** | Proto + 纯 Schema 生成 + `NetPacket<TResponse>` + 8B 帧头 + 前端 RPC 底座 | 4 处 Proto + 813 处 `s.toNetPacket()` + 8B 头 | 0 | 0 | 0 |
| **M1b-1** | 后端底座 + 6 Bug + 核心域（`Misc`/`User`/`NormalMap`/`Mm`） | 正交 `INetService` + `NetHandlerPolicyTable` + 10 步入口 + 核心域有序回包 | 0 | 0 | 0 |
| **M1b-2** | 后端房间/锦标赛/基础域 | `Chat`/`Broadcast`/`ChangeLog`/`Mail`/`Lb`/`GM`/`Mcr`/`Mfr`/`Ccr`/`Mrr`/`Mmr`/`At`/`Atr` | 0 | 0 | 0 |
| **M1b-3** | 后端战局/单人/战役/RLW + 终态收口 | `Mpw` + 34 Executors 有序回包 + `Ww`/`Replay`/`Spm`/`Me`/`Campaign`/`Cm`/`Rlw`/`Rm` + 删旧过渡重载 | 0 | 0 | 0 |
| **M2 ⭐** | 统一 `ReadResource` + 微批 + 样板域：`Users` / `NormalMap`/`Mm` / `Misc`**【评审停靠点】** | 无 | 54 | 12 / 删 1 | 2 / 3 |
| **M3** | 基础域：`Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GM` | 无 | 26 | 5 / 0 | 0 / 6 |
| **M4** | 房间域：`Mcr` + `Mfr` + `Ccr` | 无 | 45 | 12 / 0 | 0 / 3 |
| **M5** | 排位/匹配/锦标赛域：`Mrr` + `Mmr` + `At` + `Atr` | 无 | 42 | 13 / 0 | 0 / 4 |
| **M6** | 战局/观战/录像域：`Mpw` + `Ww` + `Replay` | 无 | 30 | 15 / 删 1 | 0 / 3 |
| **M7** | 单人/编辑/战役域：`Spm` + `Me` + `Campaign` + `Cm` | 无 | 44 | 14 / 删 3 | 0 / 4 |
| **M8** | RogueLike 域：`RogueLike` + `Rm` | 无 | 38 | 8 / 删 2 | 0 / 2 |
| **M9** | 最终收口：开 `StrictRequireRequestId`、删 `send()`、退役 `CachedDataAccessor` | 仅 1 行开关 | 0 | 0 | 0 |
| **合计** | **全仓覆盖** | **M0–M1b-3 闭环 + M9 开关** | **279 + 删 1 = 280** | **79 + 删 7 = 原 86** | **2 + 25 = 27** |

### 6.2 逐里程碑施工卡片

#### M0 · 纯服务端传输现代化（沿用旧协议，旧客户端直接连通）
- **范围（零 Proto / 零前端改动）**：
  - `Twgs.MainServer.csproj`：移除 `TouchSocket`、`TouchSocket.Http`。
  - `Program.cs`：切换为 `WebApplication.CreateBuilder(args)` + `builder.Host.UseOrleans(...)` + Kestrel 端口/可选 PFX HTTPS + `HostOptions.ShutdownTimeout = 10s` + `UseWebSockets(KeepAliveInterval=20s, KeepAliveTimeout=15s)` + `GET /health` + WS 中间件 + `await app.RunAsync()`；评估前置 Cloudflare/反代时启用 `UseForwardedHeaders`（仅信任已知代理网段）。
  - `NetClientConnection.cs` & `NetService.cs`：实现 `IHostedLifecycleService`（`StoppingAsync` 最早阶段广播 `MsgCommonServerDisconnect` 并排空 WS）；移除激进 20s 业务帧踢人；`byte[4096]` 单帧快路径 + 分片/大包使用带 `using` 的 `PooledBufferWriter`（或 `Microsoft.IO.RecyclableMemoryStream`，上限 `16 MB`）；`BoundedChannel` 按 `64 KB` 分层发送 + 四态原子 `_closeState`；`send()` 仅在 `Open` 态遇满队列才调 `abort()`。
- **验收**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`；**旧客户端零改动连入**验证登录/战局/心跳正常；临时外部 .NET 单测验证分片重组、超限保护、`PooledBufferWriter` 异常路径正确归还、`<=64KB`/`>64KB` 分层发送、停服排空态不误 `abort()`、`IHostedLifecycleService.StoppingAsync` 先于 Kestrel/Orleans、`GET /health` 返回 `200`。

#### M1a · Proto + 纯 Schema 生成 + `NetPacket<TResponse>` + 8B 帧头 + 前端 RPC 底座
- **范围**：
  - `TinyWarsExternals`：完成 3.2 的 **4 处 `CommonProto.proto` 改动**（不动 `MessageContainer`、**无 `oneof`**）；扩展 `ProtoGenerator/index.ts`（跳过前端 293 个死外壳 + 生成 `NetProtocolMap.ts`；跳过服务端 `MessageContainerAccessor.cs` + 生成 `NetPacket.Generated.cs` 292 个返回 `NetPacket<MsgXxx.Types.S>` 的 `s.toNetPacket()` + 纯 Schema `NmhPublics.Generated.cs` 含按返回签名自动分流的 M1a–M1b-2 过渡重载，**不生成鉴权清单或限流映射表**），重编 `index.js` 后跑 `publish.bat`；完成 3.3 错误码 `0000–0005` 并跑 `publish.bat`。
  - `TinyWarsGameServerCs`：升级 `NetPacket`、`NetPacket<TResponse>`、`RpcReplyTarget<TResponse>`、`ReplyReceipt<TResponse>`（`[Immutable, GenerateSerializer]`）；用仓库外一次性 Roslyn 语法改写脚本将全部 **813 处 `createNetPacket()`** 改写为 `s.toNetPacket()` 并删除 `createNetPacket()`；将传输收发头切换为 8B LE（M1a 过渡期 `requestId == 0` 兼容）。
  - `TinyWarsClientInVite`：清理 `UserGameManagementPanel._btnDeleteAllSpmRank`、`GmProxy` 487 项与 `Mapping.ts`；实现 `Logger.checkIsLogEnabled()`、`WebsocketConnection.ts`（8B 头 + `try/catch` 解码）、纯净 `Manager.ts`（8B 头 + `onPush` + `system_error`/`business_error` 分离 + 空 `C` 可选 `payload` + `@deprecated send` + **零 `LegacyEventSink` 依赖**）、`Retry.ts`、强类型单钩子 `LegacyEventSink.ts`（`src/internal.ts`）、`Rpc.ts`（`Networks_Rpc`：`call` / `onPushCommit`，位于 `src/internal.ts` 中 `Networks_Manager` 与 `LegacyEventSink` 之后）、`LegacyCommandBridge.ts`（`src/internalLegacy.ts` 重导出，含 `legacyModelCommand(promise, failedEvent?)`，于 `LegacyUiShell` 注入 sink）、`AppCore.ts`（`unhandledrejection` 豁免 `NetworkRequestError` + 私聊上报静默）；配置 `eslint.config.ts` `projectService` 仅对 `src/networks/**` 与 `src/appSessions/AppCore.ts` 开启 `no-floating-promises`；更新 `src/internal.ts` 导出顺序与 `AGENTS.md` 禁手改清单。
- **验收**：
  - 人工核查两份 `publish.bat` 全量日志与生成文件 diff（确认前端 293 个死外壳与服务端 `MessageContainerAccessor.cs` 已清理，无 `requestId` 混入 `MessageContainer`，`NmhPublics.Generated.cs` 不含鉴权/限流硬编码）。
  - 服务端 `dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet` 通过；验证全仓零 `createNetPacket()` 残留。
  - 客户端 `npm run check`、作用域 ESLint（`src/networks/**`、`src/appSessions/AppCore.ts`）通过；适配全部 3 个直接加载 `MessageContainer.ts` 的测试文件（`tests/infra-batch1.test.mjs`、`tests/network-lang-store.test.mjs`、`tests/notifications-dispatcher.test.mjs` L705），跑通 `notifications-dispatcher`、`cached-data-accessor`、`read-resource`、`app-core-bootstrap`、`internal-modules` 测试。

#### M1b-1 · 后端底座 + 6 Bug + 核心域（`Misc` + `User` + `NormalMap`/`Mm`）
- **范围（纯服务端，每文件只改一轮）**：
  - `INetService` 增加正交 `push*`（含 `excludeConnectionId`）与显式有序 `reply(target, pkt)`；`NetClientConnection` 改为按 `ushort msgCode` 索引 `_limiterDict` 并增加 `tryMarkReplied(requestId)`。
  - 新增 `Twgs.MainServer/src/Net/NetHandlerPolicyTable.cs`（定长数组 `O(1)`，8 免登录例外 + ~50 非默认限流覆盖，放宽 `MsgUserGetPublicInfoArray` 为 `(20, 10)` 并收缩批上限 `<= 100`，审视放宽其余缓存数组桶），**删除 644 行 `NetRequestLimiter.cs`**。
  - 激活 **4.5 的完整 10 步入站管道**（过渡期派发器按返回签名自动分流已迁/未迁 handler）：前置重复 `requestId` 判重（`requestId = 0` 回 `0003`）、原子双桶限流（含权威 `retryAfterMs`）、入口鉴权 + 每秒节流非阻塞 `setLastActivityTimestamp`。
  - 迁移 `Misc`、`User`（含 `GrainUser.exeUserLogin`/`exeUserSilentLogin` 显式 `RpcReplyTarget` + 先 `reply()` 再发登录 9 推）、`NormalMap`/`Mm` 及 `PhMapNormalMapBriefData`（`hasMrwFogRule`/`hasMrwNonFogRule`）填充。
  - 完成 4.6 的 **Bug #1（含消除 `NmhUserGetPublicInfoArray`/`NmhNormalMapGetBriefDataArray` 的 `AsParallel()` 假并发与 N+1 `StoreForUser.checkHasUser`，改用单次 SQL `IN (...)` + `Task.WhenAll`）、#2、#3、#5**（Bug #6 随 M1b-2 房间域完成，Bug #4 随 M1b-3 战局执行器完成）。
- **验收**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`；临时外部 .NET 单测覆盖：`NetHandlerPolicyTable` 定长数组与 8/272 鉴权、原子双桶不白扣全局桶、`maxScore < 1` `retryAfterMs`、重复 `requestId` 伴随限流/坏包强制以 `requestId = 0` 回 `SystemError(0003)`、活跃时间同秒节流、`GrainUser` 登录 `Response` 严格先于 9 推、`NmhUserGetPublicInfoArray` 真并发与单次 SQL 校验。

#### M1b-2 · 后端房间/锦标赛/基础域
- **范围（纯服务端）**：
  - 迁移 `Chat`、`Broadcast`、`ChangeLog`、`Mail`、`Leaderboard`、`GM`；
  - 迁移 `Mcr`、`Mfr`、`Ccr`（含 `exeStartWar` 显式有序 `reply` 先于开战广播与校验失败 `GetRoomPlayerInfo` 同步推送；完成 **Bug #6** `exeGetRoomPlayerInfo` 失效房间单包 `ErrorCode = 0, RoomPlayerInfo = null`）；
  - 迁移 `Mrr`、`Mmr`、`At`、`Atr`（含 `GrainAutoTourney.exeAtSet*` 显式有序 `reply` 先于 `_broadcastMsgAtGetTourneyInfo()`）。
- **验收**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`；外部 .NET 单测验证 `exeStartWar` 与 `exeAtSet*` 的 Response-before-Push 顺序及 Bug #6 回归。

#### M1b-3 · 后端战局/单人/战役/RLW + 终态收口
- **范围（纯服务端，完工后后端即达终态，仅留 M9 1 行开关）**：
  - 迁移 `Mpw` + `Common.postProcessMpwWarOperation`（**34 个战局操作执行器**，`MessageCreator` 改返 `MsgMpwExecuteWarOperation.Types.S`；`GrainMpwWar` 严格按「落库 → `reply` Op N → 推其他标签页/玩家 → `checkAndHandleAutoActionRecursively()` → `return receipt`」执行；完成 **Bug #4**）；
  - 迁移 `Ww`、`Replay`、`Spm`、`Me`、`Campaign`、`Cm`、`RogueLike`、`Rm`；
  - **彻底移除** `NmhPublics.Generated.cs` 中的旧 `Task` 过渡重载与 `NetClientConnection` 旧 1 参数 `checkAndUpdateLimiter`。
- **验收**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`；外部 .NET 单测覆盖 `postProcessMpwWarOperation` 迷雾视角与 `excludeConnectionId`、落库后先 `reply` Op N 再推其他玩家再触发自动行动（Op N+1 绝不抢跑）、Bug #4 错误包补 `WarId`。

#### M2 · ⭐ 统一 `ReadResource` + 微批 + 样板域（`Users` + `NormalMap`/`Mm` + `Misc`）【评审停靠点】
- 实现统一内核 `src/auxiliaryTypes/ReadResource.ts`（`local?`、`loadOrThrow`、`force: "coalesce" | "restart"`、`maxEntries` LRU 且 `getSnapshot` 纯读不重排、`getCacheKey`、`afterCommit`、断线/取消回滚，暂留旧 `{ accessor }` 分支）。
- 实现 `src/networks/RpcReadResource.ts`（零 `Notifications_Dispatcher` 导入，走 `LegacyEventSink`）与 `createBatchLoader`（`queueMicrotask` 0ms 合并、`<= 100` 分块、空洞 ID 写 `null`、引用计数 `AbortController`）。
- 删除 `TimerProxy.ts`、`gameConfigs/Gateway.ts`；先迁 `AppCore.ts`、`MapPreviewActions.ts`，再将 `Users_Proxy`、`NormalMapProxy`、`CommonProxy` 迁入 `internalLegacy.ts`（`LegacyCommandBridge`；3 个 SHA-1 密码命令留 `Users_Model`）；Model 写命令与 Push 统一走 `Networks_Rpc.call` / `onPushCommit`，并在 `Users_Proxy` 3 个表单薄壳传 `failedEvent`。
- 12 处 `ReadResource` 接入 `Networks_RpcReadResource`（HTTP `GameConfigResource` 直走 `createLayeredReadResource`）；**`Users_Model.UserPublicInfoResource` 接入 `createBatchLoader`**；`AtSetInitialBracketsPanel.ts` 适配直返数组。
- `NormalMapModel` 拆 `_briefDataArrayAccessor`；校验 `(getHasMrwFogRule() != null) && (getHasMrwNonFogRule() != null)` 回填老 IDB，`getNormalMapIdArrayForRankedMatch` 优先读摘要标志位（0 次 `RawData` 拉取）。
- `TimerModel.ts` 改单连接 `AbortController` + 串行 `abortableSleep` RTT 时钟同步循环（并监听 **`visibilitychange`** 在切回前台时立即补发一次心跳；不再因后台标签页定时器节流误判重连）。
- `AppCore.ts` 登录/静默登录/重连改 `async`/`await`（`silentLogin` 保留 5 错误码清 token 后 rethrow）；删除 5 个死 `Msg*Failed`，保留 3 个；验证 `AppCore` 直调 `Users_Model.login()` 时在屏 `LobbyTopPanel` 经 `LegacyEventSink` 正常刷新。
- 扩围 ESLint `no-floating-promises` 至 M2 迁移文件；更新 `tests/domain-read-models-lifecycle.test.mjs`（Barrier `7->6`、entries `90->89`、public `62->61`、accessors `86->85`）、`tests/auth-user-store.test.mjs`、`tests/domain-read-models-m3.test.mjs`、`tests/app-core-bootstrap.test.mjs`、`tests/read-resource.test.mjs`。
- **验证与停靠**：`npm run check` + 作用域 ESLint + 上述测试 + 联调（登录 9 推、双开同步、后台标签页切回不误断、微批合并单包且空洞写 `null`、0 `RawData` 风暴）；**停下待用户验收样板后推进 M3–M8**。

#### M3 · 纯前端基础域：`Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GM`
- 迁移 6 域与 5 个 `ReadResource`（统一走 `Networks_Rpc.call` / `onPushCommit`），Push 迁各 `init()`（`MsgGmSetUserPrivilege` 迁 `Users_Model.init()`）；6 旧壳迁入 `internalLegacy.ts`；扩围 ESLint `no-floating-promises`。
- 更新 `tests/broadcast-changelog-store.test.mjs`、`tests/domain-read-models-m5.test.mjs`；验证 `npm run check` + `internal-modules` + `chat-store` + `mail-store` + `broadcast-changelog-store` + `domain-read-models-*`。

#### M4 · 纯前端房间域：`Mcr` + `Mfr` + `Ccr`
- 迁移 3 域与 12 个 `ReadResource`，抽取共享 `applyMsg*` 并走 `Networks_Rpc.call` / `onPushCommit`，3 旧壳迁入 `internalLegacy.ts`；删 3 个死 `MsgMcr*Failed`；扩围 ESLint `no-floating-promises`；更新 `tests/domain-read-models-m4.test.mjs`。
- 验证 `npm run check` + `internal-modules` + `domain-read-models-*`。

#### M5 · 纯前端排位/匹配/锦标赛域：`Mrr` + `Mmr` + `At` + `Atr`
- 迁移 4 域与 13 个 `ReadResource`（走 `Networks_Rpc.call` / `onPushCommit`），4 旧壳迁入 `internalLegacy.ts`；扩围 ESLint `no-floating-promises`；更新 `tests/domain-read-models-m4.test.mjs`。
- 验证 `npm run check` + `internal-modules` + `domain-read-models-*`。

#### M6 · 纯前端战局/观战/录像域：`Mpw` + `Ww` + `Replay`
- 迁移 3 域与 15 个 `ReadResource`（`executeWarOperation` 直传 `WoContainer` 实例且**禁传 `AbortSignal`**，走 `Networks_Rpc.call` / `onPushCommit`），拆 `RwModel._replayInfoArrayAccessor`；先迁 25 个 `Requesting*.ts`、`WarSessionController.ts`（及 `Users_Model` 对 `WwProxy` 的引用），再迁 3 旧壳入 `internalLegacy.ts`；删 3 个死 `MsgMpw*Failed`；扩围 ESLint `no-floating-promises`。
- 更新 `tests/domain-read-models-m3.test.mjs`、`tests/domain-read-models-lifecycle.test.mjs`（Barrier `6->5`、entries `89->88`、public `61->60`、accessors `85->84`）。
- 验证 `npm run check` + `internal-modules` + `active-war-store` + `war-session-controller` + `domain-read-models-*`。

#### M7 · 纯前端单人/编辑/战役域：`Spm` + `Me` + `Campaign` + `Cm`
- 迁移 4 域与 14 个 `ReadResource`（大包 `timeoutMs: 30_000–60_000` 并直传 `C` 实例；Gzip / `innerWar` 序列化留在 `internal.ts`；走 `Networks_Rpc.call` / `onPushCommit`），拆 3 个 Barrier（`_dataArrayAccessor` x2、`_campaignMapRawDataArrayAccessor`）；先迁 `BwCursorView.ts`、`WarSessionController.ts`、`MapPreviewActions.ts`，再迁 4 旧壳入 `internalLegacy.ts`；保留 `MsgCampaignCreateWarFailed`（于 `Campaigns_Mains_Gateway` 薄壳传 `failedEvent`）；扩围 ESLint `no-floating-promises`。
- 更新 `tests/domain-read-models-m5.test.mjs`、`tests/domain-read-models-lifecycle.test.mjs`（Barrier `5->2`、entries `88->85`、public `60->59`、user `28->26`、accessors `84->81`）。
- 验证 `npm run check` + `internal-modules` + `single-player-dual-wars` + `domain-read-models-*`。

#### M8 · 纯前端 RogueLike 域：`RogueLike` + `Rm`
- 迁移 2 域与 8 个 `ReadResource`（保持两阶段过关语义，Gzip `saveWar` 留 `internal.ts`；走 `Networks_Rpc.call` / `onPushCommit`），拆 2 个 Barrier（`_levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`）；迁移 `SpwTopPanel.ts:326`、`SpwWarMenuPanel.ts:175`、`AutoWarOpManager.ts:175` 失败恢复链；2 旧壳迁入 `internalLegacy.ts`；删 4 个死 `MsgRlw*Failed`，保留 `MsgRlwStartLevelFailed`（于 `RogueLike_Mains_Gateway` 薄壳传 `failedEvent`）与纯推送 `MsgRlwLevelClearValidatedFailed`；扩围 ESLint `no-floating-promises`。
- 更新 `tests/roguelike-m6-regression.test.mjs`、`tests/single-player-dual-wars.test.mjs`、`tests/domain-read-models-lifecycle.test.mjs`（Barrier `2->0`、entries `85->83`、public `59->58`、user `26->25`、accessors `81->79`）。
- 验证 `npm run check` + `internal-modules` + `roguelike-*` + `domain-read-models-*`。

#### M9 · 最终收口与全量验收
1. **服务端**：仅将 `StrictRequireRequestId` 切为 `true`（1 行改动，无需再扫 280 个 `Nmh`）。
2. **客户端**：删 `Networks_Manager.send()` 与 `getMessageName()`；删 `ReadResource.ts` 旧 `{ accessor }` 分支与 `updateOnRequestFailed`；删 `src/auxiliaryTypes/CachedDataAccessor.ts` 及其 `internal.ts` 导出；删 `DomainReadModelRegistry.registerBarrierAccessor`；确认 `internal.ts` 零网络 `*Proxy`/`*Gateway`、零 `Notifications_Dispatcher` `Msg*` 写通知、`Networks_Manager` 零 `LegacyEventSink` 依赖，且 `Msg*Failed` 仅余 6 个；将 `no-floating-promises` 覆盖至全部非 legacy 核心模块；将 `cached-data-accessor.test.mjs` 并入 `read-resource.test.mjs` 后删除；更新 `domain-read-model-registry`、`domain-read-models-lifecycle`（83/58/25/79/0）、`app-core-bootstrap`、`infra-batch1`、`board-view-transform-storage` 测试。
3. **全量门禁**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet` + 全量外部 .NET 单测；客户端 `npm run check`、`npx eslint`、`npm run build`（核验包体积瘦身）、全量 `node --experimental-vm-modules --test tests/*.test.mjs`；更新进度表、`AGENTS.md` 与按需更新 `.agents/skills/`。
4. **M9 之后远期演进（可选，不阻塞主线）**：对 `MapRawData`、`ReplayData` 等公开不可变大 Blob，可效仿 `FullConfig.bin` 挂至 Kestrel 只读 HTTP 端点（配合 `immutable` 缓存与 CDN），进一步解放 WebSocket 带宽。

---

## 7. 跨会话施工指南、进度跟踪与避坑清单

### 7.1 里程碑进度跟踪表

| 里程碑 | 状态 | 备注 / 提交记录 |
| :---: | :---: | :--- |
| M0 · 服务端传输现代化（Kestrel + `IHostedLifecycleService` + `PooledBufferWriter`） | `[ ]` | 旧客户端零改动直连验收 |
| M1a · Proto + 纯 Schema 生成 + `NetPacket<TResponse>` + 8B 头 + 前端底座 | `[ ]` | 不动 `MessageContainer` 结构，仅 4 处 Proto 改动 |
| M1b-1 · 后端底座 + 6 Bug + 核心域（`Misc`/`User`/`NormalMap`/`Mm`） | `[ ]` | `NetHandlerPolicyTable` + 有序 `reply` + 修 `AsParallel`/N+1 |
| M1b-2 · 后端房间/锦标赛/基础域 | `[ ]` | `Chat`–`GM` + `Mcr`/`Mfr`/`Ccr`/`Mrr`/`Mmr`/`At`/`Atr` |
| M1b-3 · 后端战局/单人/战役/RLW + 终态收口 | `[ ]` | 34 Executors 先落库再 `reply`；完工后后端仅余 M9 开关 |
| M2 ⭐ · 统一 `ReadResource` + 微批 + 样板域（`Users`/`NormalMap`/`Misc`） | `[ ]` | 完成后停靠待用户验收 |
| M3 · 纯前端基础域（`Chat`/`Broadcast`/`ChangeLog`/`Mail`/`Lb`/`GM`） | `[ ]` | — |
| M4 · 纯前端房间域（`Mcr`/`Mfr`/`Ccr`） | `[ ]` | — |
| M5 · 纯前端排位/匹配/锦标赛域（`Mrr`/`Mmr`/`At`/`Atr`） | `[ ]` | — |
| M6 · 纯前端战局/观战/录像域（`Mpw`/`Ww`/`Rw`） | `[ ]` | — |
| M7 · 纯前端单人/编辑/战役域（`Spm`/`Me`/`Campaign`/`Cm`） | `[ ]` | — |
| M8 · 纯前端 RogueLike 域（`RogueLike`/`Rm`） | `[ ]` | — |
| M9 · 最终收口与全量验收 | `[ ]` | — |

### 7.2 新会话启动提示词模板

> 请阅读 `docs/architecture/net-request-id-and-rpc.md` 并结合根目录 `AGENTS.md` 及 `.agents/skills/`，严格按照规格执行里程碑 **M0**（只做本里程碑范围，完成后运行本里程碑验证命令并更新文档进度表）。

### 7.3 关键避坑清单

1. **停机用 `IHostedLifecycleService.StoppingAsync`**：在 .NET 8/9/10 中切勿仅靠 `IHostedService` 注册顺序赌停机时序；必须把维护广播与 WS 优雅排空放进 `StoppingAsync`（先于所有 `StopAsync`），且 `NetClientConnection.send()` 仅在 `_closeState == CloseStateOpen` 遇满队列才调 `abort()`。
2. **后台标签页节流与 Ping/Pong**：浏览器后台标签页会把 JS 定时器节流至 60s，切勿用 20s/30s 上行 Binary 帧判死；交给 Kestrel `KeepAliveInterval = 20s` + `KeepAliveTimeout = 15s`，前台 `visibilitychange` 切回时补发心跳同步时钟。
3. **接收大包用 `PooledBufferWriter` / `RecyclableMemoryStream` 且评估反代 IP**：接收循环仅常驻 `byte[4096]` 单帧快路径，分片与 `> 4 KB` 大包用带 `using` 的 `PooledBufferWriter`（或 `Microsoft.IO.RecyclableMemoryStream`）替代手写分段扩容，杜绝 LOH 常驻与异常漏还；Cloudflare/反代场景按需评估 `UseForwardedHeaders`（仅信任已知代理网段）。
4. **Response-before-Push 严格线缆有序**：对登录、战局执行、开战、锦标赛广播等 ~5% 带同连接后续 Push 的写接口，一律使用 `RpcReplyTarget<TRes>` + `ReplyReceipt<TRes>`；战局严格按「落库 → `reply` Op N → 推其他标签页/玩家 → 触发 `checkAndHandleAutoActionRecursively()`」执行，登录严格先 `reply` 再发 9 推，绝不允许 Push 抢跑 Response。
5. **重复 `requestId` 前置判重**：必须在校验 flags / 限流 / 鉴权 / 解码 `C` **之前**检查 `hasInFlightRequest(requestId)`，并强制以 `requestId = 0` 回 `SystemError(0003)`，严禁误杀合法在途请求。
6. **限流/鉴权归属服务端 `NetHandlerPolicyTable`**：直接以 `ushort msgCode` 为桶键（定长数组 `O(1)` 寻址），禁止把服务端鉴权清单或限流策略塞回 `ProtoGenerator`；同一 `_limiterLock` 内两桶都通过才扣分；`maxScore < 1` 时 `targetScore = Math.Max(1d, rule.maxScore)`；M1b-1 必须放宽 `MsgUserGetPublicInfoArray` 至 `(20, 10)`（原 10s 1 次！）并收缩单批上限 `<= 100`。
7. **杜绝 `AsParallel()` 假并发与 N+1 查询**：C# 中 `foreach (var id in ids.AsParallel()) { await ... }` 实际仍是串行等待；`NmhUserGetPublicInfoArray` 与 `NmhNormalMapGetBriefDataArray` 必须改用单次 SQL `WHERE ... IN (...)` 批量校验 + `Task.WhenAll(...)` 真并发读 Grain 缓存。
8. **避免 `IGrainUser` 活跃时间串行排队**：入口鉴权通过后用每连接 `_lastReportedUserActivitySec` 同秒节流，非阻塞更新 `setLastActivityTimestamp`，严禁 272 处 `await IGrainUser`。
9. **`system_error` 与 `business_error` 严格分离**：`MsgCommonError.S` 绝不可作为业务 `response` 传给旧 `MsgXxxFailed`；`retryAfterMs` 提升至 `NetworkRequestError` 顶层字段。
10. **`AbortSignal` 只用于读查询**：严禁在写命令（Mutation）里把组件取消信号传给 `Networks_Manager.request`，防止回包被零解码丢弃并跳过 `applyMsg*`。
11. **微批与 LRU 细节**：`createBatchLoader` 默认 `queueMicrotask`（0ms），缺项显式写 `null`，单 key abort 不得取消共享批次；`ReadResource` 严禁在 `getSnapshot` 中重排 LRU `Map`。
12. **核心层零 `Notifications_Dispatcher` 与 `Networks_Manager` 零 `LegacyEventSink`**：核心 Model 通过 `Networks_Rpc.call`/`onPushCommit` 收口（零直接导入 `LegacyEventSink`），`Networks_Manager` 零依赖 `LegacyEventSink`；旧事件桥放在独立文件 `src/networks/LegacyCommandBridge.ts` 并由 `src/internalLegacy.ts` 命名空间重导出，仅存 5 个 `Msg*Failed` 放在 `legacyModelCommand(promise, failedEvent?)`；`exeGetRoomPlayerInfo` 失效房间必回单包 `ErrorCode = 0, RoomPlayerInfo = null`。
13. **M1b-1–M8 本地联调提示**：后端切为 `FrameKind.SystemError` 后，M1b-1–M8 期间尚未迁移的前端旧域若在本地联调触发单消息限流 `0000`，旧 `CachedDataAccessor` 不会收到带 key 的失败包（不会自动退避重试）；由于不中途上线且高频域在 M2 优先迁移，不影响最终统一上线。
14. **仓库与工具规范**：修改 `ProtoGenerator/index.ts` 后须先重编 `index.js` 再跑 `publish.bat` 并人工核对 diff；PowerShell 5.1 用 `;` 不用 `&&`/`||`；`CommonProto.proto` 禁整文件读且 `reserved` 只用数字；禁手改生成产物；临时脚本/单测工程放仓库外并用后删除；未要求时勿 stage/commit。
