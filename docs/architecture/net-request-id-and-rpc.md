# TinyWars WebSocket 8 字节帧头与全链路 RPC 改造规格与里程碑蓝图

> **文档定位**：TinyWars 跨三仓实施 **8 字节对齐二进制帧头 + 后端 Kestrel/精简零拷贝 Orleans 边界（入参 `Immutable<T>` + 出参大包 Grain 内直编 `NetPacket` + 进程内 `TypedReply<TS>`）/正交 `INetService`/`NetHandlerRegistry` + `*Handlers.cs` 按域收敛（M1a Roslyn 一次性收口并直转纯 Nmh 处理器） + 前端零依赖原生 Promise `ReadResource`/正交 L2/单点注册同步提交 `Networks_Rpc`/Legacy Bridge** 的唯一权威规格与里程碑蓝图（**M0–M9**，含 `M1a`/`M1b` 底座切片与 `M2–M8` 全栈垂直切片）。
> **背景与约束**：远期将接入 **React + Tailwind** 渲染非棋盘 UI（不做 URL 路由），Egret 仅保留战局棋盘与地图预览；施工期间不并行开发其他功能、不中途上线，完工后统一上线。**公开大 Blob（地图/录像）静态文件与 CDN 卸载已移出本蓝图主线**，作为独立后续外围轨道处理。每里程碑独立可编译、可测、可运行；新会话结合根目录 `AGENTS.md` 与 `.agents/skills/`（`tinywars-proto-config-pipeline`、`tinywars-local-dev`）即可按章执行。
> **涉及仓库（同级于 `d:\Project\TinyWars\`）**：`TinyWarsExternals`（`CommonProto.proto`、`ProtoGenerator`、`ErrorCodeGenerator`）、`TinyWarsGameServerCs`（.NET 10 + Orleans 9.1.2 单进程 co-hosted Silo）、`TinyWarsClientInVite`（Vite 8 + TypeScript 6 ESM）。

---

## 1. 核心架构不变量（Non-Negotiable Invariants）

1. **8 字节对齐帧头与纯注册表 Schema**：所有 WS 二进制帧统一为 `[uint32 requestId (4B LE)][uint16 msgCode (2B LE)][uint8 flags (1B)][uint8 reserved (1B)][raw C / S protobuf]`；`MessageContainer` 仅作 `msgCode` 字段号注册表（不动结构、不包 `oneof`），彻底退出线缆与服务端运行时（见 3.1–3.2）。
2. **`ProtoGenerator` 纯 Schema + 启动期 `NetHandlerRegistry` + 默认 `*Handlers.cs` 按域收敛 + M1a Roslyn 一次性收口**：`ProtoGenerator` 只生成纯 Schema（跳过前端 293 个死外壳与服务端 `MessageContainerAccessor.cs`，输出含 `EMPTY_REQUEST_MSG_SET` / `isEmptyRequestMsg` 与零分配通用 `getResponseErrorCode(sData)` 的 `NetProtocolMap.ts`，以及返回**非泛型 `NetPacket`** 并为进程内 `TypedReply<TS>` 注册静态 `NetResponseMeta<TS>.MsgCode` 的 `NetPacket.Generated.cs`）；服务端零新 `.csproj`、零 Roslyn 运行时生成器，**默认按域收敛为 ~20 个 `[NetHandler]` `*Handlers.cs` 端点组**（如 `UserHandlers.cs`、`McrRoomHandlers.cs`、`MpwHandlers.cs`），由 `NetHandlerRegistry.cs` 启动期反射扫描 `[NetHandler]` 类（过渡期兼容未迁 `Nmh*`）与 `[AllowAnonymous]`/`[ForbidGuest]`/`[SyncOtherTabs]`/`[RateLimit]`（语义化 `RateLimitTier` + 数值重载）特性，构建单一 `O(1)` `IHandlerInvoker?[maxMsgCode + 1]` 数组（热路径零反射、零装箱；`[SyncOtherTabs]` 启动期预绑定 `Func<TS, int>?` 读 `ErrorCode`），最终仅支持 3 类签名：强类型返回值型（~75–80%，含 `[SyncOtherTabs]`）、预编码透传 / 大包快照 `Task<NetPacket>` 型（~10–15%，13 个缓存 Grain + 大包 Grain 内直编响应）、显式有序回包型（~10–12% 真 Mode C + 登录 9 推，返回普通 `Task`），以及 M1a–M8 仅用于转发**需向 Grain 透传 `connectionId`** 的未迁签名的 `LegacyHandlerInvoker<TC>`。**M1a 用仓库外一次性 Roslyn AST 脚本同步剥离 280 个 `Nmh` 的 995 段横切样板、自动标注特性、直接将不透传 `connectionId` 的纯 `Nmh` 处理器一步转为最终 `Task<MsgXxx.Types.S>` + `RpcContext`（+ `[SyncOtherTabs]`）签名、并当场删除 `NetRequestLimiter.cs` 与旧 1 参数 `checkAndUpdateLimiter`**（见 3.2、4.3）。
3. **精简零拷贝 Orleans 边界（入参 `Immutable<T>` + 出参大包 `NetPacket`）+ 进程内 `TypedReply<TS>` + 单一 `RpcContext`**：`Twgs.Grains.Interfaces` 保持 **0 开放泛型序列化器**（通过官方 `Microsoft.Orleans.Serialization.Protobuf 9.1.2` 注册单一非泛型 `IMessage` Codec/Copier，`Twgs.Grains.Interfaces.csproj` 既已引用 `CommonProto.dll`）；**因单进程本地 Silo 仍会对非 `[Immutable]` 参数/返回值执行 `IDeepCopier`（`ProtobufCodec` 调 `IMessage.Clone()` 整树深拷贝）**，**`Orleans.Concurrency.Immutable<T>` 仅用于只读大入参**（如 `Immutable<WoContainer>`、`Immutable<MsgMcrCreateRoom.C>`、上传的 `SpmSave`/`MeMapData`/`RlwSave`——`NetService` 反序列化后立即移交所有权，100% 零竞态零拷贝）；**大响应及含 Grain 内部状态拷贝的出参**（`ContinueWar`、`SyncWar`、`WatchContinueWar`、`SpmSave`、`MeMapData`、`RlwSave` 及 13 个预编码缓存 Grain）**一律在 Grain turn 结束前直编为 `[Immutable] NetPacket` 返回**（`ReadOnlyMemory<byte>` 天然不可变、零 `Clone()`、零跨 turn 并发修改风险，且 `NetHandlerRegistry` 无需维护 `Task<Immutable<TS>>` 分支）。跨 Grain 仅新增 **2 个非泛型** `[Immutable] [GenerateSerializer]` 值类型——`NetPacket(ushort MsgCode, ReadOnlyMemory<byte> Payload)` 与 `RpcReplyTarget(string ConnectionId, uint RequestId, ushort ExpectedMsgCode)`（无 `ReplyReceipt`、`InternalsVisibleTo`、`RpcReply<T>` 与泛型 `RpcContext<T>`）；**仅进程内、不跨 Orleans** 新增栈上零分配 `TypedReply<TS>`（`target.bind<TS>(netService)`），恢复真 Mode C 内部全部错误/成功分支的编译期消息号安全（见 4.1–4.2）。
4. **入口 10 步统一守卫、无锁双检排空门控与单调时钟双桶限流**：入站反序列化前依次执行**无锁双检停机门控**（先 `Interlocked.Increment(ref _inFlightHandlerCount)` 再读 `_isStopping`，规避极窄停机竞态）、帧长守卫、前置合并 `0003`/`0005`（`requestId = 0` 拒收重复 ID，防误杀与白耗 CPU）、`FrameFlags` 校验、单次查表原子双桶限流（强制 `maxBurst >= 1`、`LimiterState` 值类型 + C# 13 `Lock`，使用**单调时钟 `Environment.TickCount64`** 规避墙钟 NTP 回拨）、鉴权与 `[ForbidGuest]` 游客拦截、以及 `[OneWay]` 15s 节流活跃更新。**因 M1a Roslyn 脚本已一次性收口全部横切特性并删除 `NetRequestLimiter.cs`，自 M1a 起全部 280 个 handler（含未迁 `LegacyHandlerInvoker<TC>`）统一经过步骤 1–7，零跳过旁路**（见 4.3、4.5）。
5. **Kestrel 原生 WS、双检有界停机排空与 Blob 卸载解耦**：M0 仅将 TouchSocket 迁至 Kestrel 原生 `WebSocket`（`ListenAnyIP(port)`、`KeepAliveInterval = 20s`/`KeepAliveTimeout = 15s`、严格单队列 FIFO `BoundedChannel`、`IHostedLifecycleService.StoppingAsync` 先**有界排空由无锁双检门控保护的在途 handler 写请求**再收敛 `_activeConnectionTasks`，并以 `.NET PeriodicTimer` 替代无退订且非线程安全的全局静态 `Timer.AddTickListener`）。**公开大 Blob（地图、录像）HTTP/CDN 卸载移出 M0–M9 主线**，作为独立后续轨道处理（见 4.3–4.4）。
6. **前端传输层纯净、分层超时、opt-in 迟到追平、零 `toJson()` 与 DEV 可观测性**：`Networks_Manager` 对 `LegacyEventSink` 与任何业务消息名（**移除 `MsgMpwCommonHandleBoot` 硬编码豁免**）零依赖；Toast 仅由 `pending.suppressErrorToast === true` 控制（**同时移除 `0001` 全局硬编码豁免**）；通过通用 `getResponseErrorCode(sData)` 零分配读取 `errorCode`（移除 `sData.toJson()`）；严格区分 `system_error`（顶层 `retryAfterMs`）与 `business_error`（强类型 `MsgXxx.S`）；采用**分层超时**（读 `15s` / 写 `30s` / 大包写 `60s`，写超时联动短心跳探活触发重连同步）；**`_lateCommitters`（60s TTL）改为默认关闭、仅显式 `allowLateCommit: true` 的幂等状态镜像写启用（严禁用于 `Login`/`SilentLogin`/`MpwExecuteWarOperation`/`CreateRoom`/`StartWar`），并绑定单调 `sessionEpoch`（登出/切号/断线立即递增并清空）**；`dispatchDecoded` 必须先从 `_pendingRequests` 删除 `requestId` 再调用 `onResponseCommit`（防重入误 `reject`）；提供显式 `forceReconnect()`（遵守 `checkCanAutoReconnect()`）；`request`/`call` 严格区分 `EmptyRequestMsgName` 与 `NonEmptyRequestMsgName`；`AbortSignal` 仅用于只读查询；`Networks_Retry` 遇 `retryAfterMs > maxAutoRetryWaitMs`（默认 `10_000 ms`）立即 fail-fast；DEV 分支内置 `window.__TW_NET_INSPECTOR__` 环形缓冲区（最近 200 条二进制 RPC）（见 5.1）。
7. **零依赖原生 Promise `ReadResource` + 正交 L2/微批原语**：旧 `{ accessor }` 实现隔离至 `LegacyReadResource.ts`（M9 删除）；不引入 `@tanstack/query-core`，直接将 `ReadResource.ts` 重写为 **~200–250 行零依赖原生 Promise L1 缓存**（single-flight `Map`、`AbortController`、`coalesce`/`restart`、`staleTime` TTL、`Map` 插入序 `maxEntries` LRU 且严禁在 `getSnapshot` 重排、同步不可变 `setData`/`updateIfPresent`/`updateOrInvalidate`、`loadOrThrow`、断线/取消回滚不污染 `status: "error"`、以及引用稳定的冻结 `ReadResourceSnapshot`——未来 React 仅需 ~15 行 `useReadResource(resource, key)` 接 `useSyncExternalStore`，零双份缓存、零跨 realm / GC 定时器摩擦）。L2 与微批正交拆出为独立可测原语：**`KeyedWriteBehindQueue`**（~30 行 per-`cacheKey` 合并串行 write-behind，`user` 域同步捕获 `userId`）、**`createVersionedIdbFetcher`**（~70 行）与 `Networks_RpcReadResource` **`createBatchLoader`**（~60 行，`queueMicrotask`、`backgroundRequestLimiter` 在批之下、`<= 100`、空洞写 `null`、引用计数 abort、**按块独立 settle**；单 key 与分块批量统一只经 `Networks_Retry.requestWithRetry` 重试一次，零双重重试）（见 5.3）。
8. **严格同步提交、按消息名单点 `registerCommitter`、统一 `options` 签名与异常隔离**：全面废除全局异步提交尾链队列；`Networks_Rpc` 新增 **`registerCommitter(msgName, syncApply)`**，由领域 Model 在 `init()` 中按消息名单点注册（覆盖 50+ 个兼有 Response 与 Push 的消息），Response 成功与 Push 到达均自动同步执行，杜绝纯透传命令漏挂 `apply` 导致的本端/他端撕裂；`call` 的 `options.apply` 仅留给需捕获调用方闭包上下文的极少数接口（如 `Login`），按 `isEmptyRequestMsg` 确定性分流，利用 TS 条件类型约束 `SyncApply<K, R>`（`[R] extends [PromiseLike<unknown>] ? never : unknown`）与 ESLint `no-misused-promises` **双重在编译期封死 `async apply`**，通过 `Networks_Manager.request` 的 `onResponseCommit` 钩子在 `resolve` 之前同步执行（**0 死锁、0 跨领域队头阻塞、更强因果序**）；`LegacyEventSink.emitCommitted` 使用独立 `try/catch` 隔离旧 Egret 面板回调异常（绝不把服务端已成功且已落内存的 RPC 翻成 `reject`）；40+ 个增量更新 `async updateOnMsg*` 经 `updateIfPresent` 转为同步，真正需要额外拉取的反应（如弹窗昵称/地图名）剥离为独立异步副作用。仅含领域逻辑或状态更新的命令在 `*Model.ts`/`*Commands.ts` 封装；**~79 个纯无状态透传命令不强制双包**（旧 `*Proxy` 与未来 React 直调强类型 `Networks_Rpc.call`）。`LegacyCommandBridge.ts` 经 `internalLegacy.ts` 重导出并内置 7 项 `LEGACY_EVENT_NAME_OVERRIDES`，保 123 个旧面板零改动（见 5.4–5.6）。

---

## 2. 跨端通信架构图

```mermaid
flowchart LR
    subgraph Client["TinyWarsClientInVite (TS 6 + Vite 8)"]
        direction TB
        ReactOrApp["React / AppCore\n(async/await + try/catch;\nscoped ESLint no-floating-promises\n+ no-misused-promises;\ndirect call for pure pass-through)"]
        LegacyPanel["Legacy Egret Panels\n(0 edits across 123 files)"]
        LegacyBridge["LegacyCommandBridge + 25 Thin Facades\n(internalLegacy.ts namespaces;\ninjects LegacyEventSink;\nLEGACY_EVENT_NAME_OVERRIDES x7;\nowns 5 business_error Msg*Failed)"]
        Model["Domain *Model / *Provider + *Commands.ts\n(only stateful / domain-logic commands;\npure pass-through calls Networks_Rpc.call;\nsync in-memory applyMsgXxx;\ndecoupled async side effects)"]
        Rpc["Networks_Rpc\n(strict Empty/NonEmpty payload;\nregisterCommitter per msgName;\noptions.apply + TS NonPromiseApply;\nno global async queue, 0 deadlock)"]
        EventSink["Networks_LegacyEventSink\n(internal.ts; typed single onCommitted;\ntry/catch isolated from RPC)"]
        RpcRes["Networks_RpcReadResource\n(createBatchLoader above limiter;\nper-chunk independent settle;\nunified requestWithRetry;\n5-panel MsgUserGetPublicInfo emit)"]
        ReadRes["Native Promise ReadResource.ts (79)\n(0-dep; single-flight; staleTime;\nupdateIfPresent; LRU pure getSnapshot;\nKeyedWriteBehindQueue + VersionedIdbFetcher)"]
        Retry["Networks_Retry\n(shared 0000/0001/0005 policy;\nmaxAutoRetryWaitMs fail-fast;\nper-attempt limiter = 16)"]
        NM["Networks_Manager + NetProtocolMap\n+ WebsocketConnection\n(pure transport; zero toJson/business;\ntiered 15/30/60s timeout + probe;\nopt-in _lateCommitters + sessionEpoch;\nforceReconnect; DEV __TW_NET_INSPECTOR__)"]
        ReactOrApp --> Model
        ReactOrApp -->|"pass-through"| Rpc
        LegacyPanel -->|"reqXxx() unchanged"| LegacyBridge
        LegacyBridge -->|"legacyModelCommand(p, failedEvent?)\n/ load(key, true)"| Model
        LegacyBridge -->|"pass-through"| Rpc
        LegacyBridge -.->|"registers sink"| EventSink
        Model --> Rpc
        Model --> RpcRes
        Rpc --> EventSink
        Rpc -->|"request(onResponseCommit) / onPush"| NM
        RpcRes --> EventSink
        RpcRes --> ReadRes
        RpcRes --> Retry
        Model --> Retry
        Retry -->|"request(msgName, payload, opts)"| NM
    end

    subgraph Server["TinyWarsGameServerCs (.NET 10 + Orleans 9 + Kestrel)"]
        direction TB
        Health["Kestrel HTTP\n(M0: GET /health only)"]
        WS["NetService.HandleWebSocketAsync\n(1. Lock-free double-check drain gate  2. len < 8\n3. Parse 8B LE  4. Dup 0003 & MaxInFlight 0005\n5. Flags & reqId==0  6. LimiterState atomic\n7. Auth / ForbidGuest / OneWay 15s  8. Parse C\n9. Commit in-flight  10. Dispatch uniformly)"]
        Registry["NetHandlerRegistry (startup reflection)\nSingle O(1) IHandlerInvoker?[maxMsgCode + 1]\n(Task of TS / Task of NetPacket /\nTask Mode C + M1a-M8 Legacy sig only;\nAllowAnonymous/ForbidGuest/SyncOtherTabs/RateLimitTier;\nFunc(TS,int) ErrorCode delegate)"]
        Grains["~20 *Handlers.cs (~75-80% TS;\n~10-15% NetPacket cached + large S;\n~10-12% Mode C Task)\nInbound Immutable(T) + AddProtobufSerializer;\nNetPacket / RpcReplyTarget / in-process TypedReply(TS);\n34 War Executors (M6); 0 NetRequestLimiter (M1a)"]
        Reply["INetService.reply / replyAndPushOtherTabs\n(O(1) MsgCode check; Response before Push;\nreturns bool; StoppingAsync drains in-flight)"]
        Push["INetService Push-only\n(push / pushBroadcast / pushAsync;\nexcludeConnectionId; reqId=0 + Push)"]
        Pump["NetClientConnection\n(native WebSocket; _closeState 4-state;\n4KB fast path + PooledBufferWriter;\nTickCount64 LimiterState + Lock;\nPeriodicTimer; FIFO BoundedChannel)"]
        Cache[("13 Grains / 20 S-Payload\nNon-generic NetPacket? Caches\n(s.toNetPacket; 0-alloc)")]
        WS --> Registry --> Grains
        Grains -->|"~88-90% TS or NetPacket -> Reply"| Reply
        Grains -->|"~10-12% Mode C -> TypedReply first"| Reply --> Pump
        Grains -->|"subsequent push / SyncOtherTabs"| Push --> Pump
        WS -->|"SystemError / guard fallback"| Pump
        Cache --> Grains
        Cache --> Push
    end

    NM <-->|"WebSocket binary frame\n[4B requestId][2B msgCode][1B flags][1B reserved][C / S protobuf]"| WS
    Pump -->|"Response / SystemError: reqId + flags\nPush: reqId=0 + FrameKind.Push"| NM
    Health ~~~ WS
```

> 公开大 Blob（地图 `MapRawData`、录像 `ReplayData`）在 M0–M9 主线内继续经由 WebSocket RPC 与版本化 IndexedDB 缓存提供（`NormalMapBriefData` 摘要标志位已彻底消灭冷缓存 `RawData` 风暴）；静态文件/CDN 卸载作为独立后续轨道处理，届时仅需替换对应 `ReadResource` 的 `fetcher`（见 4.4）。

---

## 3. 传输帧头、Proto、代码生成与错误码规范

### 3.1 WebSocket 8 字节对齐二进制帧协议规范

所有 WebSocket 二进制帧（上行与下行）统一采用 8 字节小端对齐帧头：

| 字节偏移 | 长度 | 编码 | 含义 |
| :---: | :---: | :--- | :--- |
| `0..3` | 4 字节 | `uint32` LE | `requestId`：`0` = 服务端 Push（及 M1a–M8 旧 `send()`）；`1..0xFFFFFFFF` = 客户端 RPC（全局单调自增，回绕跳过 `0`，严禁重连/销毁时重置） |
| `4..5` | 2 字节 | `uint16` LE | `msgCode`：`MessageContainer` 字段号（当前最大 `584`，上限 `65535`） |
| `6` | 1 字节 | `uint8` | `flags`（见下表） |
| `7` | 1 字节 | `uint8` | `reserved`：恒置 `0`（预留协议版本/扩展槽） |
| `8..N-1` | `N - 8` 字节 | 裸 Protobuf | 上行 = `MsgXxx.C`；下行 = `MsgXxx.S` 或 `MsgCommonError.S` |

`FrameFlags` 位定义（`byte`）：
- **Bits `0..1`（`FrameKind = flags & 0x03`）**：`0 = Push`（`requestId == 0`，及过渡期旧 `send()`）；`1 = Request`（`requestId > 0`）；`2 = Response`（`requestId > 0`，载荷为对应裸 `MsgXxx.S`）；`3 = SystemError`（`msgCode = 2` 即 `MsgCommonError`，载荷为裸 `MsgCommonError.S`，可带 `requestId > 0` 或 `0`）。
- **Bit `2`（`0x04 = Compressed`）**：预留压缩位（当前恒置 `0`；收到置位时记 `Warning` 并丢弃）。
- **Bits `3..7`**：恒置 `0`。
- **帧长守卫**：前后端收到长度 `< 8` 字节的二进制帧直接丢弃（记 Debug/Warn，不抛异常）。

### 3.2 `CommonProto.proto` 与 `ProtoGenerator/index.ts` 改动（M1a）

文件：`../TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`（edition `2024`，**禁整文件读**；`reserved` 仅允许数字）。

**保持 `NetMessage.MessageContainer` 原样不动**（不新增 `requestId`，不改为 `oneof`），仅作 `msgCode` 字段号注册表。`CommonProto.proto` 仅 **4 处精准改动**：
1. **`NetMessage.MsgUserGetPublicInfoArray.S`（约 L4686–4689）**：新增 `repeated User.UserPublicInfo userPublicInfoArray = 3;`，消除“ACK + 异步推 N 单包”特例。
2. **退役死协议 `MsgGmDeleteSpmAllScoreAndReplay`（L4302、L7739–7749）**：`MessageContainer` 中 `487` 改为 `reserved 487;` 并删除对应 message 定义；M1a Roslyn 脚本同步**整文件删除 `NetRequestLimiter.cs`**（含 `NrlGmDeleteSpmAllScoreAndReplay` 死项），前端删除 `UserGameManagementPanel._btnDeleteAllSpmRank`（L74）、`GmProxy` 与 `Mapping.ts` 对应项。
3. **`Map.NormalMapBriefData`（约 L860–875）**：新增无 `[default = false]` 的 `bool hasMrwFogRule = 12;` 与 `bool hasMrwNonFogRule = 13;`（借 edition `2024` 显式存在性识别旧 IDB 缓存，消除冷缓存排位筛选 `RawData` 拉取风暴）。
4. **`NetMessage.MsgCommonError.S`（约 L4409–4415）**：新增无默认值的 `uint32 retryAfterMs = 2;`（限流拒收时返回精确恢复毫秒数）。

扩展 `../TinyWarsExternals/utils/ProtoGenerator/index.ts`（紧邻 `generateFilesForNetMessageCodes()`；**须先 `tsc -p tsconfig.json` 重编 `index.js` 再跑 `publish.bat`**）：
1. **前端 `ViteClientSchemaGenerator` 跳过死外壳 + `generateFilesForNetProtocolMap()`**：
   - 跳过并清理 `MessageContainer.ts` 与 292 个外层 `Msg*.ts`（约 1.9 MB），仅保留 `MsgXxx/C.ts`、`MsgXxx/S.ts`。
   - 生成扁平 `../../../TinyWarsClientInVite/src/networks/NetProtocolMap.ts`（仅导入 `../proto/schema/$runtime.ts` 与各 `C.ts`/`S.ts`，零 `../internal.ts` 导入；于 `src/internal.ts` 导出为 `Networks_NetProtocolMap`，位于 `Networks_Manager` 之前）：
     - `NetRequestMap`（剔除 10 个无 `C` 纯推送）、`NetResponseMap`、`DecodedNetResponse`（`sData` 恒非空）；
     - **严格区分空请求与有参请求**：导出 `EmptyRequestMsgName`（`C` 无字段的联合类型）、`NonEmptyRequestMsgName = Exclude<keyof NetRequestMap, EmptyRequestMsgName>` 以及运行时 **`EMPTY_REQUEST_MSG_SET` / `isEmptyRequestMsg(msgName)`**，供 `Manager.request` 与 `Networks_Rpc.call` 做严格双重载与确定性分流——**严禁把 `payload` 设为无条件可选**，确保有参 RPC 漏传 `payload` 时在编译期报错；
     - `encodeRequestPayload` 同时支持 `C` 实例（`instanceof ProtoSchemaBase`）与 `CJson`，返回 `{ msgCode, payload }`；`decodeResponsePayload(msgCode, body)` 直接 `RESPONSE_CODEC_MAP[msgCode].decode(body)`；
     - **零分配通用 `getResponseErrorCode(sData)`**：客户端所有含 `errorCode` 的 `S` 均统一生成 `getErrorCode()`，无需维护 290 项 `msgCode` 映射表；直接用通用 helper `(sData as { getErrorCode?: () => number | null | undefined }).getErrorCode?.() ?? 0`（或由生成器为含该字段的 `S` 输出公共接口），彻底淘汰既有 `Manager.ts` 每收一包就调用 `sData.toJson()` 整树深拷贝的做法。
2. **服务端跳过并清理 `MessageContainerAccessor.cs`**（删除 3,788 行死代码）。
3. **服务端 `generateFilesForServerNetPacket()`** -> `../../../TinyWarsGameServerCs/Twgs.Common/src/Proto/NetPacket.Generated.cs`：生成 292 个强类型扩展方法 `s.toNetPacket()`（返回**非泛型 `NetPacket`**，`new NetPacket(msgCode, s.encode())`）及启动期静态注册方法 **`registerResponseMeta()`**（填充 `NetResponseMeta<TS>.MsgCode`，零运行时反射供进程内 `TypedReply<TS>` 使用）；纯 Schema 零鉴权/限流硬编码，不生成服务端派发或策略代码。

> **生成校验**：`publish.bat` 中间步骤失败仍可能返回退出码 `0`，务必核查完整日志与生成 diff（确认无 `requestId` 混入 `MessageContainer`/`MessageCodes.ts`、293 个前端外壳与 `MessageContainerAccessor.cs` 已清理、`NetPacket.Generated.cs` 返回非泛型 `NetPacket` 且保持纯 Schema，并将新增生成文件列入 `AGENTS.md` 禁手改清单）。

### 3.3 `ErrorCodeGenerator` 新增错误码

在 `../TinyWarsExternals/utils/ErrorCodeGenerator/src/SrcServerErrorCode.ts` **末尾追加**后跑 `publish.bat`：
```ts
    NetService_OnWebSocketReceived_0000, // 客户端上行 requestId 为 0 / 缺失（M9 强校验拒收）
    NetService_OnWebSocketReceived_0001, // handler 执行期发生未捕获异常兜底
    NetService_OnWebSocketReceived_0002, // 防御性兜底：异常返回空包或 msgCode 与请求不匹配
    NetService_OnWebSocketReceived_0003, // 同一连接存在并发重复的在途 requestId（以 requestId=0 / SystemError 拒收）
    NetService_OnWebSocketReceived_0004, // 未知 msgCode / 无 C 纯推送 / C 反序列化失败 / 超大帧 / 不支持的 FrameFlags
    NetService_OnWebSocketReceived_0005, // 单连接在途并发 RPC 数量达到上限（MaxInFlightRequests）
```

---

## 4. 后端架构与实现规范（`TinyWarsGameServerCs`）

**推进方式**：在 **M0 + M1a** 搭建后端 Kestrel 传输与精简零拷贝 RPC 底座——**M1a 的仓库外 Roslyn AST 脚本一次性收口全部 280 个 `Nmh` 横切样板、自动标注 `[AllowAnonymous]`/`[ForbidGuest]`/`[RateLimit]`、直接将不向 Grain 透传 `connectionId` 的纯 `Nmh` 处理器（如 `NmhUserSetAvatarId`、`NmhCommonHeartbeat`）一步转为最终 `Task<MsgXxx.Types.S>` + `RpcContext`（+ `[SyncOtherTabs]`）签名、默认按域收敛为 ~20 个 `[NetHandler]` `*Handlers.cs` 文件，并当场删除 `NetRequestLimiter.cs` 与旧 1 参数 `checkAndUpdateLimiter`**（仅对真正往 Grain 透传 `connectionId` 的未迁 handler 保留 `LegacyHandlerInvoker<TC>` 与旧 `INetService.send` 兼容重载）；随后在 **M2–M8** 随各前端域**成对垂直切片迁移**（每迁完一个域即刻以真实 `requestId > 0` 全链路端到端验收）；**M9** 仅需切 `StrictRequireRequestId = true` 并删除 `LegacyHandlerInvoker<TC>` 与旧 `INetService.send`。全仓共 280 个 `Nmh`、37 个 Grain 类文件（235 处 `connectionId` 接口引用，0 个 `[Reentrant]` Grain，源码匹配 171 处 `checkIsGuestUserId`——含 4 处已注释，有效约 167 处且混用 `Utils.checkIsGuestUserId` 与 `GhGuest.checkIsGuestUserId`）。

### 4.1 精简零拷贝 Orleans 边界、进程内 `TypedReply<TS>` 与正交 `INetService`

1. **`Twgs.Common/src/Net/NetPacket.cs`（跨 Orleans 非泛型契约 + 进程内栈上 `TypedReply<TS>`）**：`Twgs.Common.csproj` 已引用 `Microsoft.Orleans.Sdk 9.1.2`。跨 Grain 边界仅定义 **2 个非泛型** `[Immutable] [GenerateSerializer]` 值类型（无 `ReplyReceipt` 与 `InternalsVisibleTo`）；同时定义**严禁跨 Orleans、不标 `[GenerateSerializer]`** 的纯进程内栈上值类型 `TypedReply<TS>`，在不增加任何开放泛型序列化器的前提下恢复 Mode C 编译期消息号安全：
   ```csharp
   using Google.Protobuf;
   using Orleans;

   namespace Twgs.Common.Net;

   /// <summary>全局唯一的无类型传输包值类型（Push、发送泵队列、13 个预编码缓存纯读 Grain 返回值；零堆分配）。</summary>
   [Immutable]
   [GenerateSerializer]
   public readonly record struct NetPacket(
       [property: Id(0)] ushort               MsgCode,
       [property: Id(1)] ReadOnlyMemory<byte> Payload
   ) {
       public bool isEmpty => this.MsgCode == 0;
   }

   /// <summary>非泛型显式 RPC 回包目标（跨 Grain 传输，携带期望消息号供 bind/reply 做 O(1) 校验）。</summary>
   [Immutable]
   [GenerateSerializer]
   public readonly record struct RpcReplyTarget(
       [property: Id(0)] string ConnectionId,
       [property: Id(1)] uint   RequestId,
       [property: Id(2)] ushort ExpectedMsgCode
   );

   /// <summary>由 NetPacket.Generated.cs 启动期一次性填充的静态消息号映射（零运行时反射）。</summary>
   public static class NetResponseMeta<TS> where TS : IMessage<TS> {
       public static ushort MsgCode { get; internal set; }
   }

   /// <summary>纯进程内栈上强类型回包句柄（不跨 Orleans，零堆分配，编译期锁定 Mode C 响应类型）。</summary>
   public readonly struct TypedReply<TS> where TS : IMessage<TS> {
       private readonly INetService    _netService;
       private readonly RpcReplyTarget _target;

       internal TypedReply(INetService netService, in RpcReplyTarget target) {
           var expected = NetResponseMeta<TS>.MsgCode;
           if ((expected == 0) || (target.ExpectedMsgCode != expected)) {
               throw new InvalidOperationException($"RpcReplyTarget MsgCode mismatch: expected={expected}, actual={target.ExpectedMsgCode}");
           }
           this._netService = netService;
           this._target     = target;
       }

       public bool send(TS response) =>
           this._netService.reply(this._target, new NetPacket(NetResponseMeta<TS>.MsgCode, response.encode()));

       public bool sendAndPushOtherTabs(int userId, TS response) =>
           this._netService.replyAndPushOtherTabs(this._target, userId, new NetPacket(NetResponseMeta<TS>.MsgCode, response.encode()));
   }

   public static class RpcReplyTargetExtensions {
       public static TypedReply<TS> bind<TS>(this in RpcReplyTarget target, INetService netService) where TS : IMessage<TS> =>
           new(netService, target);
   }
   ```
   - **单进程 Silo 的 Orleans 9 `IMessage` 序列化与 `Immutable<T>` 零拷贝防回退规范**：`Twgs.Grains.Interfaces.csproj` 既已引用 `CommonProto.dll`，且全服为单进程 co-hosted Silo（`UseLocalhostClustering`）。引入官方 **`Microsoft.Orleans.Serialization.Protobuf 9.1.2`**（与 `Microsoft.Orleans.Sdk 9.1.2` 对齐），在 `Program.cs` 中注册 `builder.Services.AddSerializer(sb => sb.AddProtobufSerializer())`（单一非泛型 `IMessage` Codec/Copier，0 开放泛型序列化器膨胀）。
     - **关键性能与并发安全边界**：虽然单进程本地 Silo 不走线缆序列化，Orleans 默认仍会对所有非 `[Immutable]` 参数和返回值调用 `IDeepCopier`——而 **`ProtobufCodec` 的深拷贝实现是 `IMessage.Clone()` 整树递归复制**。对 **只读大入参** 与 **大出参** 必须区分对待：
       - **只读大入参用 `Orleans.Concurrency.Immutable<T>`（100% 零竞态）**：如 `Immutable<WoContainer>`、`Immutable<MsgMcrCreateRoom.C>`、上传的 `SpmSave`/`MeMapData`/`RlwSave`——这些对象刚由 `NetService` 反序列化完成且 `MainServer` 立即丢弃引用，走内置 `ImmutableCopier<T>` 零拷贝直通（零 `Clone()`、零开放泛型序列化器膨胀）。
       - **大响应 / 含 Grain 内部状态拷贝的出参一律 Grain 内直编 `[Immutable] NetPacket`（禁用出参 `Immutable<TS>`）**：若在 Grain 内为省 `Clone()` 而把 `S` 包成 `Immutable<TS>`，一旦开发者不慎把 Grain 内部可变字段（如 `_mcrRoomInfo`、`_mapRawData`、`_userComplexInfo` 的子消息或 `RepeatedField`）直接挂进 `S` 而漏做 `.Clone()`，ThreadPool 线程编码 `S` 时就会与 Grain 下一 turn 的修改发生数据竞态与字节损坏；同时还迫使人主观判断“多大算大包”并在 `NetHandlerRegistry` 多维护一个 `Task<Immutable<TS>>` Invoker。改为在 Grain turn 结束前 `response.toNetPacket()` 返回 `[Immutable] NetPacket`，`ReadOnlyMemory<byte>` 快照天然不可变、零 `Clone()`、零跨 turn 并发隐患。
     - **M1a 真实 Orleans Silo 集成测试**必须同时验证 `NetPacket`、`RpcReplyTarget`、**入参 `Immutable<TC>` 引用透传（零 `Clone()`）** 以及裸 `IMessage` 深拷贝语义。
2. **`Twgs.MainServer/src/Net/RpcContext.cs`（单一非泛型 `RpcContext`，彻底删除 `RpcReply<T>` 与 `RpcContext<T>`）**：
   - 统一封装 `INetService`、`IClusterClient`、`RpcReplyTarget Target`、`ConnectionId`、`RequestId` 与可空 `int? RequesterUserId`，提供 `getRequiredUserId()`、`reply(NetPacket pkt)`（返回 `bool`）、`replyAndPushOtherTabs(int userId, NetPacket pkt)`（返回 `bool`）。
3. **`Twgs.Common/src/Proto/NetPacket.Generated.cs`**：`ProtoGenerator` 生成 292 个 `s.toNetPacket()`（非泛型 `NetPacket`）与 `registerResponseMeta()`（`Program.cs` 启动期调用）；M1a Roslyn 一次性脚本将全仓 **814 处** `createNetPacket()`（94% 为模板代码）改为 `responseData.toNetPacket()`，并删除 `Twgs.Common/src/Proto/Utils.cs` 中的 `createNetPacket()` 与 `MessageContainerAccessor.cs`。
4. **正交 `INetService`（M1a 引入，M1a–M8 暂留旧 `send(...)` 兼容未迁域，M9 删除）**：
   - **Push-only 通道**（恒发 `requestId = 0, FrameKind.Push`）：`push(in ConnectionIdType, NetPacket)`、`push(int userId, NetPacket, excludeConnectionId?)`、`push(in IEnumerable<int>, NetPacket, excludeConnectionId?)`、`pushBroadcast(NetPacket, bool usersOnly, excludeConnectionId?)`，外加 `pushAsync(..., Task<NetPacket>, ILogger)` 扩展方法用于少数跨 Grain / 自触发旁路推送。
   - **显式有序 Reply 通道**：`bool reply(in RpcReplyTarget target, NetPacket packet)` 与 `bool replyAndPushOtherTabs(in RpcReplyTarget target, int userId, NetPacket packet)`。内部先做 O(1) 校验 `packet.MsgCode == target.ExpectedMsgCode`（不匹配记 `Error` 并返回 `false` 交由入口按需兜底 `0002`），再原子调用 `connection.tryMarkReplied(target.RequestId)` 后立即入队 `_sendChannel`；连接已关静默返回 `false`（否则 `true`）；`replyAndPushOtherTabs` 严格先 `reply` 再 `push(..., excludeConnectionId: target.ConnectionId)`。

### 4.2 三类处理器契约、`[SyncOtherTabs]` 收窄 Mode C 与 34 个战局执行器（M2–M8 垂直切片）

全部 280 个消息处理器使用单一非泛型 `RpcContext`，通过 `[SyncOtherTabs]` 把约 25 个仅需同步其他标签页的写接口收回强类型返回值型，**去掉 `Task<Immutable<TS>>` 分支**，收口为**三类清晰签名**：

- **第一类 · 强类型返回值型（约 75–80%，小/普通响应，含 `[SyncOtherTabs]`）**：
  - 签名：单一 `Task<MsgXxx.Types.S> handle(this MsgXxx.Types.C msg, RpcContext ctx)`（无 `Task<Immutable<TS>>` 变体）。
  - **`[SyncOtherTabs]`**：原 `NmhUserSetAvatarId` 等 ~25 个“成功时把同一份响应推给该用户其余标签页”的写接口不再落入 Mode C——仅标 `[SyncOtherTabs]`，`TypedReturnInvoker<TC, TS>` 编码一次 `NetPacket`、先 `reply`，若 `errorCode == 0` 且 `ctx.RequesterUserId is int uid`，自动 `push(uid, pkt, excludeConnectionId: target.ConnectionId)`。
  - **外部 `CommonProto.dll` 的 `ErrorCode` 预绑定**：因 `TS : IMessage<TS>` 没有公共 `IErrorCode` 接口，`NetHandlerRegistry` 在启动期通过 `typeof(TS).GetProperty("ErrorCode")?.GetGetMethod()` 预绑定 **`Func<TS, int>?`** 委托（无该属性默认返回 `0`，热路径零反射）。
  - **无需手调 `ctx.reply`**，编译期 100% 根除遗漏回包与错配消息号（如 Bug #5 `NmhAtSetBootTimer`）。
- **第二类 · 预编码包透传 / 大包快照型（~10–15% / 13 个缓存 Grain + 大响应）**：
  - 签名：`Task<NetPacket> handle(this MsgXxx.Types.C msg, RpcContext ctx)`。
  - 覆盖两类零拷贝场景：① 13 个纯读预编码缓存 Grain（如 `IGrainUser.getPublicInfoPacket()`、`IGrainNormalMap.getBriefDataPacket()`）零重编码透传；② **大响应或含 Grain 内部状态拷贝的出参**（`ContinueWar`、`SyncWar`、`WatchContinueWar`、`SpmSave`、`MeMapData`、`RlwSave` 等）在 Grain turn 结束前调用 `s.toNetPacket()` 直编为 `[Immutable] NetPacket`（`ReadOnlyMemory<byte>` 快照天然不可变、零 `Clone()`、零跨 turn 并发修改风险）。`PacketReturnInvoker<TC>` 内部做 O(1) `MsgCode` 断言后经 `netService.reply(target, pkt)` 发送（不合法记 `Error` 并兜底 `0002`）。
- **第三类 · 显式有序回包型（真 Mode C + 登录 9 推，约 10–12% / ~30–35 个）**：
  - 签名：`Task handle(this MsgXxx.Types.C msg, RpcContext ctx)`（普通 `Task`，不再返回 `ReplyReceipt`）。
  - **登录例外（不扩散 `RpcReplyTarget`）**：`GrainUser.exeUserLogin` / `exeUserSilentLogin` 不引入 `RpcReplyTarget`，直接返回携带预编码 `NetPacket` 或已克隆 `UserSelfInfo?`（无需 `Immutable<UserSelfInfo>`）、`SilentToken`/`isAutoRelogin`/`isMapCommittee` 与错误码的结果对象，由 `UserHandlers`（原 `NmhUserLogin` / `NmhUserSilentLogin`）**先** `ctx.reply(...)` **再**触发 9 条登录初始化推送。
  - **真 Mode C（真正需要 turn 内 Response-before-Push 的写 Grain）**：严格收束至房间写操作及其校验失败分支（`sendRoomPlayerInfo` / 开战广播）、聊天 + `MsgChatUpdateReadProgress`、`GrainAutoTourney.exeAtSet*` 与 `GrainMpwWar.exeMpwExecuteWarOperation` / `ContinueWar` 等。跨 Grain 接口仅将 `string connectionId` 替换为**非泛型** `RpcReplyTarget target` 并保持返回 `Task`；**Grain 方法入口一行绑定进程内 `var reply = target.bind<MsgXxx.Types.S>(this._netService);`**，其后所有 6–8 个错误早退分支与成功分支全部调用编译期强类型 `reply.send(new MsgXxx.Types.S { ... })` / `reply.sendAndPushOtherTabs(userId, response)`，再触发后续 Push 或自动行动——**0 开放泛型序列化器、0 `ReplyReceipt` 样板、杜绝释放 Orleans turn 时抢跑且编译期根除错配消息号**。
  - *备选说明*：本规格刻意采用显式非泛型 `RpcReplyTarget`（而非 Orleans `RequestContext` 隐式传参），以杜绝 fire-and-forget 调用链泄漏上下文并保持单元测试纯净。

**34 个战局操作执行器（`Common.postProcessMpwWarOperation`，M6）**：
- `MessageCreator` 返回类型改为 `NetMessage.Types.MsgMpwExecuteWarOperation.Types.S`；删除 `Executor.sendResponseForError`（错误直接返带 `WarId` 的错误 `MsgMpwExecuteWarOperation.Types.S` / 非泛型 `NetPacket`，顺带修复 Bug #4）。
- `GrainMpwWar.exeMpwExecuteWarOperation` 只读入参改为 `Immutable<WoContainer>`（消除入参 `Clone()`）；`postProcessMpwWarOperation` 不再落库前直调 `netService.push`，新增 `int? requesterUserId, string? excludeConnectionId` 并返回 `(HalfwayActions, RequesterReply, PlayerPushes)`（`RequesterReply` 与推送均为非泛型 `NetPacket`）；即使发起者离线也生成对应迷雾视角 `requesterReply`，同时追加 `(userId, excludeConnectionId, packet)` 供推其余标签页。
- `GrainMpwWar.exeMpwExecuteWarOperation`（返回 `Task`，入口绑定 `TypedReply<MsgMpwExecuteWarOperation.Types.S>`）严格按 4 步执行：1. MySQL 落库 → 2. `this._netService.reply(target, requesterReply);`（Op N 先入队，或错误分支 `reply.send(...)`） → 3. 遍历 `playerPushes` 推送其余标签页与玩家 → 4. `_ = this.AsReference<IGrainMpwWar>().checkAndHandleAutoActionRecursively();`（`requesterUserId: null`，Op N+1 绝不抢跑）。

### 4.3 `NetHandlerRegistry`（启动期反射）、M1a Roslyn 一次性收口与 Kestrel `NetClientConnection`

1. **`Twgs.MainServer/src/Net/NetHandlerRegistry.cs`（替代 Roslyn 运行时生成器与 644 行 `NetRequestLimiter.cs`）**：
   - 工程内**不新增** `.csproj` / Roslyn 依赖。原 `NetRequestLimiter.cs` 含 283 条手工编号（其中 236 条为默认 `(2, 1)`），直接诱发了 `62/63` 颠倒与 `122/487` 死项。
   - **M1a 仓库外一次性 Roslyn AST 脚本（同步处理 814 处 `createNetPacket()` + 280 个 `Nmh*.cs` + 按域收敛 `*Handlers.cs`）**：既已明确施工期不中途上线，不再把 995 段机械样板分散到 M2–M8 手工删除与手抄，也不再把纯 `Nmh` 处理器先套一层 `LegacyHandlerInvoker` 到 M2–M8 重改第二遍。M1a 脚本直接解析 `NetRequestLimiter.cs` 与全部 280 个 `Nmh*.cs` 语法树：
     1. 自动标注 `[AllowAnonymous]`（无 `getUserId` 的精确 8 处）、`[ForbidGuest]`（约 167 处**有效**拦截，兼容 `Utils.checkIsGuestUserId` 与 `GhGuest.checkIsGuestUserId` 两种写法，AST 自动忽略 4 处已注释死代码）与 `[RateLimit(...)]`（从 `NetRequestLimiter.cs` 精确翻译为 `RateLimitTier` 或数值重载并断言 `maxBurst >= 1`）；
     2. 一次性剥离全部 ~995 段横切样板（280 处 `checkAndUpdateLimiter`、272 处 `getUserId` 守卫、272 处 `updateLastActivityTimestamp()`、~167 处有效 `checkIsGuestUserId`），已登录 handler 改为直接读非空 `userId`；
     3. **一步直转纯 `Nmh` 处理器**：凡是不把 `connectionId` 传给 Grain、在 `Nmh` 内直接构造响应发包的处理器（如 `NmhUserSetAvatarId`、`NmhCommonHeartbeat`），脚本**当场直接重写为最终 `Task<MsgXxx.Types.S> handle(this MsgXxx.Types.C msg, RpcContext ctx)` 签名**（若原代码向 `requesterUserId` 广播则自动标 `[SyncOtherTabs]`），**仅把真正向 Grain 透传 `connectionId` 的处理器留给 `LegacyHandlerInvoker<TC>` 随 M2–M8 成对迁移**；
     4. **默认按域收敛为 ~20 个 `[NetHandler]` `*Handlers.cs` 文件**（如 `UserHandlers.cs`、`McrRoomHandlers.cs`、`MpwHandlers.cs`），消除 260 个只有 5–15 行的碎片文件，便于单页集中审计各域 `[AllowAnonymous]`/`[ForbidGuest]`/`[SyncOtherTabs]`/`[RateLimit]` 策略；
     5. **在 M1a 当场删除 `NetRequestLimiter.cs`（644 行）与旧 1 参数 `checkAndUpdateLimiter`**（无需拖到 M9）。
     - *过渡期权衡*：M1a–M8 期间未迁域若在本地联调命中限流 `0000`、`Common_UserNotLoggedIn_0000` 或 `UserGuestPrivilege_0000`，统一收到 `SystemError(requestId = 0, msgCode = 2)` 后旧 `CachedDataAccessor` 会等 10s 重试；因不中途上线，无生产影响，却能省去 M2–M8 约 40%–50% 机械工作与双遍改写风险。
   - **就近特性标注**（以 `ushort msgCode` 为限流桶键，`0` 固定为全局桶 `(50, 25)`；默认 `RequiresAuth = true`、`ForbidGuest = false`、`SyncOtherTabs = false`、`RateLimit = RateLimitTier.Default`）：
     - **`[AllowAnonymous]`**：仅标注 8 个免登录例外——`MsgCommonHeartbeat`、`MsgCommonLatestConfigVersion`、`MsgUserLogin`、`MsgUserLogout`、`MsgUserRegister`、`MsgUserRequestPasswordVerificationCode`、`MsgUserResetPasswordWithEmail`、`MsgUserSilentLogin`；
     - **`[ForbidGuest]`**：收口全仓 ~167 处有效游客拦截（启动断言与 `[AllowAnonymous]` **互斥**；保留的 5 个 `Msg*Failed` 旧面板均不依赖 `UserGuestPrivilege_0000` 走 `business_error`）；
     - **`[SyncOtherTabs]`**：标注约 25 个成功时需同步其余标签页的写接口（启动断言与 `[AllowAnonymous]` **互斥**），由 `TypedReturnInvoker<TC, TS>` 编码一次后自动 `push(userId, pkt, excludeConnectionId: target.ConnectionId)`；
     - **`RateLimitTier` 语义化枚举 + `[RateLimit]` 数值重载**：`Default = (2, 1)`、`HighFreqRead = (20, 10)`、`BatchRead = (20, 10)`、`SlowWrite = (1, 1/4)`、`Cooldown30s = (1, 1/30)`、`Cooldown200s = (1, 1/200)`，保留 `[RateLimit(maxBurst, recoveryPerSec)]` 供心跳等特例使用；强制 `maxBurst >= 1`（退役 `1/5`、`1/100`）；**M2** 将 `MsgUserGetPublicInfoArray` 标为 `BatchRead`（单批 `<= 100`）并同步放宽 `MsgNormalMapGetBriefDataArray`，**M6** 放宽 `MsgReplayGetReplayInfoArray`（原 `1/100, 1/200`）。
   - **启动期构建逻辑**：
     1. 遍历 `CommonProto.NetMessage.Types.MessageContainer.Descriptor.Fields.InFieldNumberOrder()` 读取完整 `msgCode ↔ MsgXxx ↔ C/S` 元数据；
     2. 扫描默认按域收敛的 **`[NetHandler]` `*Handlers.cs`** 类（M1a–M8 过渡期亦兼容未迁 `Nmh*`）与方法特性，用 `Delegate.CreateDelegate` 按签名绑定为 `TypedReturnInvoker<TC, TS>`（仅 `Task<TS>`，启动期为 `[SyncOtherTabs]` 预绑定 `Func<TS, int>?` 读 `ErrorCode`）、`PacketReturnInvoker<TC>`（`Task<NetPacket>`，含 13 个缓存 Grain 与大响应 Grain 快照）、`ExplicitReplyInvoker<TC>`（`Task`），写入单一 `IHandlerInvoker?[maxMsgCode + 1]` 数组（当前最大 `584`）；
     3. **M1a–M8 过渡期**仅对仍需向 Grain 透传 `connectionId` 的旧 `Task(netService, clusterClient, connectionId)` 方法绑定约 15 行的 `LegacyHandlerInvoker<TC>` 做方法签名转发（**不再跳过步骤 6/7，零 `IsLegacy` 旁路**），**M9** 删除；
     4. 启动期 fail-fast 校验 + 1 秒单测断言：所有含 `C` 字段的消息 100% 匹配唯一合法 handler、签名准确、无重复、`[AllowAnonymous]` 与 `[ForbidGuest]` 互斥、`[AllowAnonymous]` 与 `[SyncOtherTabs]` 互斥、`maxBurst >= 1`。
     5. 运行时热路径：仅**单次** `O(1)` 数组查表，**零反射、零装箱**。

2. **`NetClientConnection`（`Twgs.MainServer/src/Net/NetClientConnection.cs`，原生 `WebSocket`）**：
   - 构造直持 `WebSocket`、`connectionId`（`Guid.NewGuid().ToString("N")`）、`ipAddress`（`context.Connection.RemoteIpAddress?.ToString() ?? string.Empty`）。
   - **单调时钟零堆分配原子双桶限流（`LimiterState` 值类型 + C# 13 `Lock`，`maxBurst >= 1`）**：
     - 严禁使用原 `Timer.cs` 中基于墙钟 `DateTime.Now` 的时间差（NTP 回拨会导致 `currentTime - lastTimeMs < 0`，反向抬高 `newScore` 造成误限流与畸形 `retryAfterMs`），一律改用单调递增的 **`Environment.TickCount64`**。
     ```csharp
     private readonly record struct LimiterState(double Score, long LastTimeMs);

     private readonly Lock                             _limiterLock = new();
     private readonly Dictionary<ushort, LimiterState> _limiterDict = new();

     private static (bool Allowed, double NewScore, uint RetryAfterMs) _evaluateBucket(
         RateLimitRule rule, // 保证 rule.maxBurst >= 1d
         bool          hasState,
         LimiterState  state,
         long          currentTimeMs
     ) {
         var elapsedMs = hasState ? Math.Max(0L, currentTimeMs - state.LastTimeMs) : 0L;
         var newScore  = !hasState
             ? 1d
             : Math.Max(0d, state.Score - elapsedMs * rule.scoreRecoveryPerMs) + 1d;
         if (newScore <= rule.maxBurst) {
             return (true, newScore, 0u);
         }
         var retryAfterMs = (uint)Math.Ceiling((newScore - rule.maxBurst) / rule.scoreRecoveryPerMs);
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
             var now   = Environment.TickCount64;
             var gEval = _evaluateBucket(globalRule, this._limiterDict.TryGetValue(0, out var gState), gState, now);
             if (!gEval.Allowed) {
                 rejectedCode = ServerErrorCode.Common_RequestTooFrequent_0001;
                 retryAfterMs = gEval.RetryAfterMs;
                 return false;
             }
             var mEval = _evaluateBucket(perMsgRule, this._limiterDict.TryGetValue(msgCode, out var mState), mState, now);
             if (!mEval.Allowed) {
                 rejectedCode = ServerErrorCode.Common_RequestTooFrequent_0000;
                 retryAfterMs = mEval.RetryAfterMs;
                 return false; // 绝不白扣全局桶额度
             }
             this._limiterDict[0]       = new(gEval.NewScore, now);
             this._limiterDict[msgCode] = new(mEval.NewScore, now);
             rejectedCode = default;
             retryAfterMs = 0u;
             return true;
         }
     }
     ```
     （旧 1 参数 `checkAndUpdateLimiter` 重载已于 M1a 随 `NetRequestLimiter.cs` 一并删除。）
   - **在途请求表 `_inFlightRequestIds`**：`ConcurrentDictionary<uint, byte>`（`0 = Pending, 1 = Replied`）+ `Interlocked _inFlightCount` + `MaxInFlightRequests = 64`（或 `128`），提供 `tryCheckInFlightForReceive`（前置判重 `0003` 与超并发 `0005`）、`tryEnterInFlightRequest`、`tryMarkReplied`、**`hasReplied(uint requestId)`**（供步骤 10 显式回包守卫校验）、`leaveInFlightRequest`、`clearInFlightRequests`。
   - **活跃时间节流槽**：`private long _lastReportedUserActivitySec;`（`Interlocked.CompareExchange` 保证间隔 `>= 15s` 才触发 `[OneWay]` `IGrainUser.setLastActivityTimestamp`）。
   - **单线程分片接收循环 `RunReceiveLoopAsync`**：绑定专用 `_receiveCts.Token`；每连接常驻 `byte[4096]` 单帧快路径（`EndOfMessage == true` 零拷贝传 `AsSpan(0, result.Count)`）；仅分片或 `> 4 KB` 时使用带 `using` 的自定义 **~40 行 `PooledBufferWriter : IDisposable`**（封装 `ArrayPool<byte>.Shared` 并在 `Dispose` 确定性归还；或 `Microsoft.IO.RecyclableMemoryStream`；上限 `16 MB`）；停服态静默丢业务帧，非 `Binary` 直接关连。
   - **严格 FIFO `BoundedChannel` 单消费者发送泵 + 四态原子 `_closeState`**：
     - 容量 `512`（或 `1024`），`SingleReader = true, SingleWriter = false`；**严禁按包体积拆优先级队列或插队重排**（保护 `Snapshot-before-Delta` 因果序）。
     - `send()` 先检查 `Volatile.Read(ref _closeState) == CloseStateOpen`（否则静默丢弃，防排空态误 `abort()`）；`TryWrite` 失败仅在仍为 `Open` 态时调 `abort()`。
     - `Payload.Length <= 65_536` 租 `ArrayPool<byte>.Shared` 合并写 8B 头 + 载荷后归还；`> 65_536` 复用固定 `byte[8]` + 两次 `SendAsync`（真零拷贝、零 LOH）。
     - 四态 `Open(0) / GracefulDraining(1) / Aborted(2) / TransportClosed(3)` + `_closeInvoked` 单次守卫：`closeGracefully()` CAS 至 `GracefulDraining`、`TryComplete()` + `clearInFlightRequests()`，等泵排空（`1–2s` 超时则 `abort()`）并在 `finally` 唯一调用 `CloseOutputAsync`，随后执行 **`_receiveCts.CancelAfter(TimeSpan.FromMilliseconds(500))`**（留 500ms 正常 `1000` Close 握手窗口，避免立刻 `Cancel()` 触发 TCP `RST` 吞掉维护广播）；`abort()` 立即取消发送 CTS 与 `_receiveCts` 并 `Abort()`；`onTransportClosed()` 切至 `TransportClosed` 不再调 `CloseOutputAsync`。

### 4.4 `Program.cs` 现代托管、`IHostedLifecycleService` 停机闭环与 Blob 外置备忘

1. **M0 范围（纯传输现代化，零 HTTP Blob）**：
   - `Twgs.MainServer.csproj` 移除 `TouchSocket`、`TouchSocket.Http`。
   - `Program.cs` 切为 `WebApplication.CreateBuilder(args)` + `builder.Host.UseOrleans(...)` + `HostOptions.ShutdownTimeout = TimeSpan.FromSeconds(10)`（对齐 `PM2_KILL_TIMEOUT`）+ `await app.RunAsync()`：
     - **`appsettings.json` 含 `"ServerUrl": "wss://0.0.0.0:4001"`**，Kestrel `UseUrls` 不接受 `wss://` scheme；必须沿用既有端口解析并用 **`kestrel.ListenAnyIP(port, listenOptions => ...)`**，在配置了证书路径时挂载 `X509CertificateLoader.LoadPkcs12FromFile`。
     - 若生产前置 Cloudflare/反代，按需评估 `UseForwardedHeaders`（仅信任已知代理网段）。
     - `app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(20), KeepAliveTimeout = TimeSpan.FromSeconds(15) });`；`app.MapGet("/health", () => Results.Ok("ok"));`；拦截 `context.WebSockets.IsWebSocketRequest` 转交 `netService.HandleWebSocketAsync(context)`。
2. **`NetService` 实现 `IHostedLifecycleService`、在途请求排空与 `PeriodicTimer`（消除停机竞态）**：
   - 在 `NetService` 内用 **`ConcurrentDictionary<string, Task> _activeConnectionTasks`** 登记每条 `HandleWebSocketAsync` 完整生命周期任务，各连接在其自身 **`finally`** 块内执行 `await IGrainUser.updateOnLogout(...)` 并注销任务。
   - **无锁双检全局在途 handler 排空门控**（零堆分配，杜绝极窄停机竞态）：`private int _inFlightHandlerCount;` + `private volatile TaskCompletionSource _handlersDrainedTcs = new(TaskCreationOptions.RunContinuationsAsynchronously);`。每帧入站**先** `Interlocked.Increment(ref _inFlightHandlerCount)` **再**读 `Volatile.Read(ref _isStopping)`（若已停机或步骤 2–9 任意早退，立即 `Decrement` 并在归零且 `_isStopping` 时触发 `_handlersDrainedTcs.TrySetResult()`）；仅在步骤 10 将该计数所有权移交 `handleWithGuardAsync`。确保已过停机检查但正在写 MySQL 的异步 handler（如 `exeMpwExecuteWarOperation`、房间创建、存档落库）绝不被 Orleans Silo 停机拦腰截断。
   - **替代静态 `Timer.AddTickListener`**：原 `Timer.cs` 的监听列表非线程安全且无退订接口。M0 改为在 `NetService` 内部维护独立 **`.NET PeriodicTimer`（1s 或按需间隔）后台循环**，绑定在 `StoppingAsync` 中立即取消的 `_timerCts`，负责每日 `deleteExpiredMessages` 及可选宽松空闲兜底（如 `>= 300s`）。（*顺手备注*：原 `Timer.cs` 靠 `++_currentTimestamp` 递增也会在长运行期产生累计漂移，后续可改读 `DateTimeOffset.UtcNow.ToUnixTimeSeconds()`。）
   - `StoppingAsync(CancellationToken ct)`（早于 Kestrel 与 Orleans 停机）：`_isStopping = true`（拒收新帧）→ 取消 `_timerCts` 并等待定时任务退出 → `pushBroadcast(MsgCommonServerDisconnect, usersOnly: false)` → **有界等待所有已受理的在途 `handleWithGuardAsync` 落库完成（`WaitAsync(TimeSpan.FromSeconds(3), ct)`）** → 对所有连接调 `closeGracefully()` → **`Task.WhenAll(_activeConnectionTasks.Values).WaitAsync(TimeSpan.FromSeconds(4), ct)`**（超时/取消补调 `AbortRemainingConnections()`），总时长严格落在 `10s` `ShutdownTimeout` 内，无快照竞态且兼顾在途写与在线时长落库。
3. **传输层保活**：Kestrel 原生 RFC 6455 Ping/Pong（`20s`/`15s`）负责死连接检测（兼容浏览器后台标签页 JS 定时器节流）；**移除**原 20s 仅认上行 Binary 帧的激进踢人逻辑。
4. **独立后续轨道：公开大 Blob 卸载备忘（不归属 M0–M9 主线）**：
   - 因 3.2 #3 的 `hasMrwFogRule` / `hasMrwNonFogRule` 摘要标志位已彻底消除冷缓存排位筛选 `RawData` 风暴，且 `MapRawData` 与 `ReplayData` 均已按需拉取并拥有版本化 IndexedDB 缓存，**M0–M9 主线期间继续走 WS RPC**，不扩大本改造的安全与运维变更面。
   - `createVersionedIdbFetcher` / `ReadResource` 已将 `fetcher` 抽象隔离；未来若需将公开大 Blob 卸载出单进程 Orleans，只需替换对应 `ReadResource` 的 `fetcher`：
     - **首选方案**：**静态文件 / 对象存储（如 R2/OSS）+ Nginx/CDN**（普通地图在 `MapHelpers.cs` 本已落盘文件，录像生成后完全不可变）。
     - **若由 Kestrel 提供 HTTP 端点**（`GET /api/maps/{mapId:int}/raw?v={version}`、`GET /api/replays/{replayId:int}`），届时必须全部补齐以下 6 项守卫：1. `AddRateLimiter`（防 `StoreForReplay.getReplayData` 无缓存直打 `60` 连接池）；2. `AddResponseCompression`（Brotli/Gzip）；3. 多源 CORS（`tinywars.online`、`tiny-wars.com`、`localhost`、`TW_APK_INJECT`，不带 credentials）；4. 地图端点先 `IGrainNormalMapManager.checkHasMap(mapId)` 并**强校验 `v == currentModifiedTime`** 后才返 `immutable`；5. 录像端点加 bounded 缓存 + single-flight 防击穿；6. Cloudflare `/api/*` 显式配置 Cache Rule。
   - 私密/可变大包（`SpmSave`、`MeMapData`、`MpwContinueWar`）继续走鉴权 WS。

### 4.5 入站 10 步统一守卫与 `NetHandlerRegistry` 派发（M1a 全量启用）

`NetService.HandleWebSocketAsync` 单连接接收循环对每条完整消息在**无中间 `await` 的同步路径**内执行步骤 1–9（M1a Roslyn 脚本已剥离全部旧样板并删 `NetRequestLimiter.cs`，故步骤 1–7 对所有 280 个 handler 统一生效，**零 `IsLegacy` 旁路**）：
1. **无锁双检停服门控**：先 `Interlocked.Increment(ref _inFlightHandlerCount)`，再检查 `if (Volatile.Read(ref _isStopping))`——已停机则立即调用 `_releaseInFlightHandlerSlot()`（递减并在归零且 `_isStopping` 时触发 `_handlersDrainedTcs.TrySetResult()`）并 `return`；步骤 2–9 任意早退分支均在 `finally`/辅助路径执行 `_releaseInFlightHandlerSlot()`，防止计数器泄漏。
2. **帧长守卫**：`span.Length < 8` 直接丢弃。
3. **解析 8B LE 帧头**：读 `requestId`、`msgCode`、`flags`、`reserved`，切片 `cSpan = span[8..]`。
4. **合并前置在途检查（`0003`/`0005`）**：若 `requestId > 0`，调用 `connection.tryCheckInFlightForReceive(requestId)`——`DuplicateRequestId` 记 `Warning` 并**强制以 `requestId = 0` 回 `SystemError(0003)`**；`TooManyInFlight` 回 `SystemError(requestId, 0005)`（不白耗限流/解码 CPU，且不误杀合法在途请求）。
5. **`FrameFlags` 与 `requestId == 0` 校验**：含 `Compressed` 位或非法 `FrameKind` 回 `SystemError(requestId, 0004)`；`StrictRequireRequestId == true`（M9）且 `requestId == 0` 回 `SystemError(0, 0000)`。
6. **单次 `O(1)` 查表 + 单调时钟原子双桶限流**：`NetHandlerRegistry.tryGetInvoker(msgCode, out var invoker)`；未命中（未知/纯推送）回 `SystemError(requestId, 0004)`；统一执行 `checkAndUpdateLimiters(...)`，拒收时回 `SystemError(requestId, rejectedCode, retryAfterMs)`。
7. **鉴权 + `[ForbidGuest]` 游客拦截 + `[OneWay]` 15s 节流活跃更新**：`invoker.Policy.RequiresAuth` 为真时取 `requesterUserId = getUserId(connectionId)`（未登录回 `Common_UserNotLoggedIn_0000`）；若 `invoker.Policy.ForbidGuest` 且 `Utils.checkIsGuestUserId(requesterUserId)`，直接回 `SystemError(requestId, UserGuestPrivilege_0000)`；已登录且 `tryClaimActivityReport(nowSec, 15)` 为真时调用标有 **`[OneWay]`** 的 `IGrainUser.setLastActivityTimestamp(nowSec)`（实码仅写内存字段，消除 272 处 `await IGrainUser` 排队）。
8. **同步解析 `C` 载荷**：调用 `invoker.tryParse(cSpan, ...)`（`Parser.ParseFrom(cSpan)`，不跨 `await` 捕获 `ReadOnlySpan<byte>`）；抛 `InvalidProtocolBufferException` 回 `SystemError(requestId, 0004)`。
9. **登记在途槽位**（`requestId > 0`）：`connection.tryEnterInFlightRequest(requestId)` 并发双检兜底（`0003` 用 `requestId = 0`，`0005` 用原 `requestId`）。
10. **统一托管执行 `handleWithGuardAsync`（接管全局在途排空计数所有权）**：
    - `finally` 内执行 `leaveInFlightRequest(requestId)` 与 `_releaseInFlightHandlerSlot()`；
    - 强类型返回值型（`Task<TS>`）：由 `TypedReturnInvoker<TC, TS>` 编码为 `NetPacket`、调用 `netService.reply(target, pkt)`；若 `invoker.Policy.SyncOtherTabs && (getErrorCode?.Invoke(res) ?? 0) == 0 && requesterUserId is int uid`（`getErrorCode` 为启动期预绑定的 `Func<TS, int>?`），自动 `push(uid, pkt, excludeConnectionId: target.ConnectionId)`；
    - 预编码包透传 / 大包快照型（`Task<NetPacket>`）：由 `PacketReturnInvoker<TC>` 校验 `MsgCode` 后经 `netService.reply(target, pkt)` 发送；
    - 显式回包型（`Task`）：`await` 结束后检查 **`connection.hasReplied(requestId)`**；仅当**未发送且连接仍处于 `Open` 态**时兜底回 `SystemError(requestId, 0002)`（若连接已进入 `GracefulDraining`/`Aborted`/`TransportClosed`，静默跳过且不刷 `0002` `Error` 日志）；
    - `catch (Exception)` 若连接仍为 `Open` 回 `SystemError(requestId, 0001)`。

> 全部 280 个 `Nmh` 的横切样板已在 M1a 由 Roslyn 脚本一次性清除、纯 `Nmh` 处理器已一步转为最终签名并默认按域收敛至 ~20 个 `*Handlers.cs`；M2–M8 仅聚焦将仍透传 `connectionId` 到 Grain 的处理器与对应 Grain 接口成对升级为强类型返回值（含 `[SyncOtherTabs]`）/ `Task<NetPacket>`（缓存与大响应快照）/ Mode C `TypedReply<TS>`（需鉴权 handler 内直接 `ctx.getRequiredUserId()`；`[AllowAnonymous]` handler 中 `RequesterUserId` 允许为 `null`）。

### 4.6 6 处既有后端 Bug（随垂直切片修复）、摘要标志位与 20 处预编码缓存

1. **6 处既有后端 Bug**：
   1. **Bug #1（M2）· 批量真并发、冷启动保护与 N+1 SQL**：现有 `NmhUserGetPublicInfoArray` 与 `NmhNormalMapGetBriefDataArray` 的 `foreach (var id in ids.AsParallel()) { await ... }` 实为完全串行，且 `StoreForUser.checkHasUser` 最多产生 100 次 N+1 查询；
      - `NmhUserGetPublicInfoArray` 改为直返数组（`<= 100`）+ **单次 SQL `WHERE UserId IN (...)` + `Task.WhenAll(...)` 真并发**；`IGrainUser` 收敛 `_invalidatePublicInfoCache()` 统一清理 14 处缓存失效点，同时暴露无 `connectionId` 的纯读 `getPublicInfoPacket()`（`Task<NetPacket>` 供单查零拷贝）与 **`getPublicInfo()`（`Task<User.Types.UserPublicInfo>`，经 `AddProtobufSerializer()` 零二次编解码供批量组装）**。
      - `NmhNormalMapGetBriefDataArray` 同步限制服务端单批 **`<= 100`** 并使用 **`Parallel.ForEachAsync(..., new ParallelOptions { MaxDegreeOfParallelism = 16 })`**，避免冷缓存瞬间激活百个 `GrainNormalMap` 打满 MySQL 连接池（`60`）与磁盘 I/O。
   2. **Bug #2（M3）· `GrainChatMapReview.exeChatAddMessage`（L64–L79）**：先 `reply` 发起者，广播循环用 `excludeConnectionId` 排除发起者连接。
   3. **Bug #3（M3）· `NmhGmUpdateReplayInfo`（L53–L64）**：置 `isGenerating = true` 后立即返单次 ACK，后台循环 `try/finally` 重置标记。
   4. **Bug #6（M4）· `Grain{Mcr,Ccr,Mfr}Room.exeGetRoomPlayerInfo` 失效房间双包冲突**：固定回**单包成功响应 `ErrorCode = 0, RoomId = roomId, RoomPlayerInfo = null`**（[McrRoomInfoPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiCustomRoom/view/McrRoomInfoPanel.ts#L375-L384) 等依赖此成功包自动关窗）。
   5. **Bug #5（M5）· `NmhAtSetBootTimer.cs:64`**：将误写的 `MsgAtSetName` 改为 `MsgAtSetBootTimer.Types.S`（返回值型 `Task<MsgAtSetBootTimer.Types.S>` 编译期根除）。
   6. **Bug #4（M6）· `GrainMpwWar.exeMpwExecuteWarOperation` + `Executor.executeAndRespond`**：返回带 `WarId = war.getWarId()` 的错误非泛型 `NetPacket`，消除重复错误包。
   - *摘要标志位（M2）*：`Twgs.Common/src/ProtoHelpers/PhMapNormalMapBriefData.cs` `create()` 遍历 `templateWarRuleArray` 显式写入 `hasMrwFogRule` 与 `hasMrwNonFogRule`（`true`/`false`）。
2. **保留的 13 个 Grain / 20 处预编码非泛型 `NetPacket?` 缓存**（零重编码、零深拷贝）：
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

### 5.1 `Logger`、`WebsocketConnection`、`Manager`、`Retry`、`TimerModel` 与 ESLint

1. **`src/Logger.ts` & `src/networks/WebsocketConnection.ts`**：`Logger` 新增 `checkIsLogEnabled(): boolean`。发送分配 `8 + payload.byteLength` 小端写头；接收校验 `byteLength >= 8`、拒收置位 `Compressed`、**仅当 `requestId !== 0` 且同时不在 `_pendingRequests` 与 `_lateCommitters` 中**（如已 `aborted` 的只读查询）时零解码丢弃、`try/catch` 包裹 `decodeResponsePayload`、仅在 `checkIsLogEnabled()` 时调 `toJson()`。
2. **`src/networks/Manager.ts`**（移除 `MessageContainer` 与 `MsgMpwCommonHandleBoot` 导入及业务硬编码豁免，**零 `LegacyEventSink` 依赖、零业务消息名硬编码**）：
   - **零分配通用 `getResponseErrorCode(sData)`**：直接调用 `(sData as { getErrorCode?: () => number | null | undefined }).getErrorCode?.() ?? 0`（无需 290 项 `msgCode` 映射表），彻底消除既有 `sData.toJson()` 整树克隆开销。
   - `NetworkRequestErrorKind = "system_error" | "business_error" | "not_connected" | "disconnected" | "timeout" | "aborted"`：`system_error` 携带顶层 `errorCode` 与 `retryAfterMs?: number`（绝不作业务 `response` 传给旧 `Msg*Failed`）；`business_error` 携带强类型 `MsgXxx.S`。
   - `request(...)` 使用基于 `EmptyRequestMsgName` / `NonEmptyRequestMsgName` 的严格双重载（**分层超时**：读请求默认 `15_000 ms`、普通写请求 `30_000 ms`、大包写请求 `60_000 ms`，支持 `suppressErrorToast`、`allowLateCommit`、`signal` 与内部同步提交钩子 `onResponseCommit?: (data: S) => void`）：
     - **重入安全顺序不变量**：`dispatchDecoded` 收到 `FrameKind.Response` 且 `errorCode == 0` 时，**必须先从 `_pendingRequests` 删除 `requestId`**，再同步执行 `onResponseCommit(data)` 与 `resolve(data)`——防止旧 Egret 面板在同步 `LegacyEventSink` 回调里触发重连/登出/销毁时，反手把已提交成功的请求 `reject` 掉（仅当领域 `apply` 同步抛错时改为 `reject`；`LegacyEventSink.emitCommitted` 在其自身内部 `try/catch` 隔离）。
     - **`AbortSignal` 只读铁律**：写命令严禁透传 UI `signal`，防卸载丢弃已提交回包与状态更新；领域写命令末尾接收可选 `options?: RequestOptions` 供 React 传 `suppressErrorToast: true`。
   - **分层超时探活 + opt-in 迟到写回包追平（`_lateCommitters` + `sessionEpoch`）**：
     - 写请求超时且 WS 看似仍 `OPEN` 时，经可选回调触发一次短超时（`3_000–5_000 ms`）心跳探活——若链路已半开立即 `forceReconnect()` 走重连同步（如 `SyncWar`），优先于盲挂迟到提交。
     - **`_lateCommitters` 默认关闭（`allowLateCommit?: boolean`, 默认 `false`）**：仅对纯幂等状态镜像写（如 `SetAvatarId`/`SetSettings`）允许显式传 `allowLateCommit: true` 转入短 TTL `_lateCommitters`（默认 `60_000 ms`），**严禁用于 `MsgUserLogin`、`MsgUserSilentLogin`、`MsgMpwExecuteWarOperation`、`Msg*CreateRoom`、`Msg*StartWar` 等会话/状态机敏感写**（防超时后解锁/切页再回来触发幽灵副作用或乱序覆盖）。
     - **单调 `_sessionEpoch` 隔离**：`Networks_Manager` 维护 `_sessionEpoch` 并暴露 `bumpSessionEpoch()`（在 `MsgUserLogout`、切号以及断线/销毁时调用），立即递增并清空 `_lateCommitters`；即使 WS 未断开，旧会话超时的迟到写回包因 `entry.sessionEpoch !== _sessionEpoch` 也会被零解码丢弃，彻底消除跨账号污染。
   - `onPush<K>(msgName, cb)` 仅订阅 `FrameKind.Push`（返回退订函数）；`dispatchDecoded` 按 `frameKind` 严格分流（`Response`/`SystemError` 命中 `_pendingRequests` 或 `_lateCommitters` 后绝不转发 Push）；断线/销毁立即 reject 全部在途为 `"disconnected"` 并清空 `_lateCommitters`。
   - **Toast 策略（同时移除 `0001` 与 `MsgMpwCommonHandleBoot` 全局硬编码豁免）**：`system_error`/`business_error` 默认自动弹 Toast——**仅豁免显式传入 `suppressErrorToast: true` 的请求**（后台读模型、`requestWithRetry` 非末次重试、以及 M6 `Mpw` 发起 `MsgMpwCommonHandleBoot` 时统一传 `suppressErrorToast: true`，修复 `SystemError(msgCode = 2)` 无法按响应消息号豁免的隐患，同时确保前台写操作撞上 `0001` 最终失败能看到提示）；`not_connected` 弹 A0014；`timeout`/`aborted`/`disconnected` 不弹。
   - **显式 `forceReconnect()`**：遵守 `checkCanAutoReconnect()`（防止收到维护断开 `MsgCommonServerDisconnect` 后误重连），供 `TimerModel` 心跳超时重连调用，取代重载调 `init()`。
   - **DEV 二进制 WS RPC 可观测性**：DEV 分支内置 ~40 行环形缓冲区 **`window.__TW_NET_INSPECTOR__`**（记录最近 200 条 `{ reqId, msgName, kind, rttMs, reqBytes, resBytes, errorCode }` + 可选分组控制台过滤方法），解决 8B 裸二进制帧在浏览器 DevTools Network 面板不可直读的联调痛点。
   - M1a–M8 保留 `@deprecated send()`（`requestId = 0, FrameKind.Push`），M9 删除 `send()` 与 `getMessageName()`。
3. **`src/networks/Retry.ts`（`Networks_Retry`，唯一重试层）**：
   - `createConcurrencyLimiter(maxConcurrent)` + `backgroundRequestLimiter`（默认 `16`），仅包裹单次 `Networks_Manager.request()` 尝试（睡眠退避释放槽位；微批场景下**置于 `createBatchLoader` 之下**）。
   - 导出共享策略辅助函数 **`shouldRetryNetworkError(error, failureCount)`**（重试 `0000`/`0001`/`0005`，默认上限 `5`，不对 15s `timeout` 默认重试，且**遇 `retryAfterMs != null && retryAfterMs > maxAutoRetryWaitMs`（默认 `10_000 ms`）立即 fail-fast**）与 **`computeRetryDelayMs(failureCount, error)`**（`retryAfterMs <= maxAutoRetryWaitMs` 时取 `max(100, retryAfterMs) * (0.9..1.1)`，否则指数退避 `base = 1_000, max = 8_000` + 抖动），外加命令式/批量用的 `withRetry` 与 `requestWithRetry`（非末次自动 `suppressErrorToast: true`）。
   - **职责边界**：`ReadResource` 是纯净 L1 缓存与 single-flight 原语，对网络与重试零感知；`RpcReadResource` 对单 key 查询和 `createBatchLoader` 分块 RPC **统一只包裹一次 `requestWithRetry`**（`backgroundRequestLimiter` 裹单次尝试），**零双重重试**。
4. **Visibility-Aware + `online` 事件心跳与无漂移时钟（`src/timer/TimerModel.ts`，M2）**：
   - **修复后台时钟漂移**：移除当前靠 `setInterval(..., 1000)` 递增 `++_serverTimestamp` 的实现，改为在心跳校时时记录 `_serverTimeOffsetMs = serverTimestamp * 1000 - Date.now()`（或以 `performance.now()` 锚点计算），`getServerTimestamp()` 按 `Math.floor((Date.now() + _serverTimeOffsetMs) / 1000)` 实时求值，后台节流再久也不漂移。
   - 切为单连接 `AbortController` + 串行 `abortableSleep` RTT 时钟同步循环，同时监听 `document.visibilitychange` 与 `window.addEventListener("online", ...)`：
     - `visibilityState === "hidden"` 时暂停应用层心跳（依赖浏览器原生 RFC 6455 Pong 保活，避免后台节流误判重连）；
     - `visibilityState === "visible"` 时正常运行心跳 RPC 循环，**前台超时主动调用 `Networks_Manager.forceReconnect()`**（防 Wi-Fi 黑洞/半开 TCP 静默挂死）；
     - 从后台切回 `"visible"` 或触发 `window` `"online"` 事件时立即发一次短超时（如 `5_000 ms`）心跳 RPC：成功立即校时，超时立即 `forceReconnect()`；同时向 `Networks_Manager` 注册写超时探活钩子。
5. **渐进 ESLint 与 `AppCore.ts` 兜底**：`eslint.config.ts` 对核心/已迁移目录启用 `projectService: true` + `@typescript-eslint/no-floating-promises` + **`@typescript-eslint/no-misused-promises`**（双重封死向同步 `apply` 传入 `async` 函数；M1b：`src/networks/**`、`src/appSessions/AppCore.ts`；M2–M8 扩围；M9 覆盖全部非 legacy 核心模块）；[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L413-L440) `unhandledrejection` 豁免 `NetworkRequestError`（DEV `console.error` / PROD `Logger.warn`），私聊上报静默 `.catch(() => {})`。

### 5.2 必须保留 Push 监听的消息分类清单

| 类别 | 消息列表 |
| :--- | :--- |
| **10 个纯推送（无 `C`）** | `MsgCommonError`、`MsgCommonServerDisconnect`、`MsgMpwCommonBroadcastGameStart`、`MsgMrrDeleteRoomByServer`、`MsgMmrDeleteRoomByServer`、`MsgAtrDeleteRoomByServer`、`MsgMailGetAllMailArray`、`MsgMailGetMail`、`MsgCampaignGetScore`、`MsgRlwLevelClearValidated` |
| **登录附带推送（9 推）** | `MsgMailGetAllMailArray`、`MsgMrrGetMaxConcurrentCount`、`MsgMrrGetBannedNormalMapIdArray`、`MsgMrrGetBootTimerDaysRange`、`MsgMmrGetMaxConcurrentCount`、`MsgMmrGetBannedNormalMapIdArray`、`MsgMmrGetBootTimerDaysRange`、`MsgBroadcastGetAllMessageIdArray`、`MsgMmGetReviewingMaps` |
| **多端/多标签页状态同步** | `MsgUserCompleteAccount`、`MsgUserSetNickname`、`MsgUserSetDiscordInfo`、`MsgUserSetSettings`、`MsgUserSetRelation`、`MsgUserSetAvatarId`、`MsgUserSetMapEditorAutoSaveTime`、`MsgUserSetCoBgmSettings`、`MsgUserSetSceneBgmSettings`、`MsgUserSetShowMedalIdArray`、`MsgUserModifyFavoriteReplayIdArray`、`MsgUserRequestEmailVerificationCode`、`MsgUserVerifyEmail`、`MsgUserSetMapRating`、`MsgUserGetPublicInfo`、`MsgUserGetBriefInfo`、`MsgGmSetUserPrivilege`、`MsgUserLogout`、`MsgMailDeleteMail`、`MsgMailSetIsNew`、`MsgReplaySetSelfRating`、`MsgCampaignValidateWar`、`MsgAtRegister`、`Msg{Mrr,Mmr}SetMaxConcurrentCount`、`Msg{Mrr,Mmr}SetBannedNormalMapIdArray`、`Msg{Mrr,Mmr}SetBootTimerDaysRange` |
| **聊天/广播/公共目录/管理** | `MsgChatAddMessage`、`MsgChatDeleteMessage`、`MsgChatUpdateReadProgress`、`MsgBroadcastGetAllMessageIdArray`、`MsgMapGetMapTag`、`MsgNormalMapGetBriefDataVersion`、`MsgReplayGetInfoVersion`、`MsgCmGetDesigningCampaignIdArray`、`MsgRmGetDesigningCampaignIdArray`、`MsgAtGetPhaseInfo`、`MsgAtGetTourneyInfo`、`MsgAtGetGlobalSettings`、`MsgAtGetFullBracketInfo`、`MsgAtGetFullMapInfo`、`MsgAtGetUserArray`、`MsgAtGetRegistrationInfo` |
| **房间与战局/时间戳同步** | `Msg{Mcr,Mfr,Ccr}GetJoinedRoomIdArray`、`Msg{Mcr,Mfr,Ccr}GetRoomStaticInfo`、`Msg{Mcr,Mfr,Ccr}GetRoomPlayerInfo`、`Msg{Mcr,Mfr,Ccr}ExitRoom`、`Msg{Mcr,Mfr,Ccr}DeleteRoom`、`Msg{Mrr,Mmr,Atr}GetJoinedRoomIdArray`、`Msg{Mrr,Mmr,Atr}GetRoomPublicInfo`、`Msg{Mrr,Mmr,Atr}SetBannedCoIdArray`、`Msg{Mrr,Mmr,Atr}SetSelfSettings` 及 6 类房间其余状态/玩家变更与删除通知；`MsgMpwExecuteWarOperation`、`MsgMpwCommonMarkGrid`、`MsgMpwCommonSetGridMarkList`、`MsgMpwCommonSetHiddenGridMarkTypeIdList`、`MsgMpwCommonGetWarTimestamp`、`MsgMpwWatchGetIncomingInfo`、`MsgMpwWatchGetOutgoingInfo`、`MsgMeGetMapDataTimestamp`、`MsgCampaignGetMapTimestamp`、`MsgRlwGetMapTimestamp` |

> **非 Push 核查**：`MsgMmReviewMap`、`MsgNormalMapGetAllEnabledBriefDataVersions`、`MsgReplayGetAllInfoVersions`、`MsgCampaignGetAllMapTimestampArray`、`MsgRlwGetAllMapTimestampArray` 均为纯 1:1 回复，无需 Push 监听。

### 5.3 零依赖原生 Promise `ReadResource` 与正交 L2/微批原语（M2 起）

1. **隔离旧工厂、零依赖重写 `src/auxiliaryTypes/ReadResource.ts`（~200–250 行）**（零外部依赖、零网络/错误码/通知依赖）：
   - 将既有 `{ accessor }` 实现原样移至 `src/auxiliaryTypes/LegacyReadResource.ts`（M9 删除）。
   - 原 `ReadResource.ts` 膨胀至 1,075 行完全源于包装无 Promise 的旧 `CachedDataAccessor`（双快照字典、事件抑制与两阶段 pipeline）。M1 后传输层已原生返回 `Promise` + `AbortSignal`，无需引入任何第三方缓存库（亦免去跨 realm 异常识别、GC 定时器泄漏与双重抽象摩擦），直接重写为 **~200–250 行零依赖原生 Promise 实现**：
     - 完整保留既有 `ReadResource<KeyType, DataType>` 与 `ReadResourceController` 契约：`getSnapshot`（返回引用稳定的冻结 `ReadResourceSnapshot`，未来 React 仅需 ~15 行 **`useReadResource(resource, key)`** 接原生 `useSyncExternalStore`，零双份缓存）、`subscribe`/`subscribeAll`、`load(key, boolean | { force: "coalesce" | "restart" })`（失败返 `null`）、**`loadOrThrow`**（区分“不存在 `null`”与“请求失败”）、`ensureLoaded`、`invalidate`/`invalidateAll`、`setData`、**`updateIfPresent` / `updateOrInvalidate`**（同步不可变更新并正确 bump `revision`；冷缓存跳过或标 stale，收敛 40+ 个 `async updateOnMsg*` 并消灭原地 mutate）、`abortPending`、`clearMemory`、`hasKey`。
     - 核心机制：single-flight `Map<CacheKey, InFlightEntry>` + 每 key `AbortController` + `staleTime` TTL（默认 `Infinity`，TTL 缓存如 5s/60s 按资源覆盖）+ 全同步订阅通知 + 断线/取消回滚（识别 `NetworkRequestError("disconnected" | "aborted")` 与 `AbortError` 恢复 `isFetching: false` 而不污染 `status: "error"`）+ 可选 **`maxEntries` LRU**（利用 JS `Map` 插入序，仅在 `load`/`setData` 更新热度，**严禁在 `getSnapshot` 重排**）。
2. **正交 L2 持久化原语（不塞入 `ReadResource` 状态机内核）**：
   - **`KeyedWriteBehindQueue`（~30 行，独立可单测）**：为每个 `cacheKey` 维护最多 **1 个在途 `writeLocal` + 1 个 `pendingLatest` 合并槽位**（连续更新覆盖中间态，前一次落盘完毕自动冲刷最新值，彻底消除并发 IDB 事务旧写覆盖新写/删槽复活）。凡 `user` 域资源（如 [MeModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/models/MeModel.ts#L45-L54)）**严禁在异步 `writeLocal` 回调内动态读 `Users_Model.getSelfUserId()`**，必须在同步 `setData`/`updateIfPresent` 期捕获 `userId`（或将 `userId` 纳入 `KeyType`），防止切号跨账号串写。
   - **`createVersionedIdbFetcher`（~70 行，独立可单测）**：作为普通 `fetcher` 与 `afterCommit` 组合入 `ReadResource`，线性串联 `getVersion` → `readLocal` → `isLocalFresh` → 可选 `hydrateStaleLocal` → 远端拉取 → `KeyedWriteBehindQueue.enqueue`。
3. **外置 `src/networks/RpcReadResource.ts`**（零 `Notifications_Dispatcher` 导入，走 `LegacyEventSink`）：
   - `createMemory`/`createLayered` 组合 `createVersionedIdbFetcher` + `Networks_Retry.requestWithRetry`（**单 key 与分块批量统一只经此处重试一次，零双重重试**；`backgroundRequestLimiter` 裹单次尝试）+ `suppressErrorToast: true` + 可选 `legacyEventMsgName`。
   - **微批聚合 `createBatchLoader`（~60 行）**：`queueMicrotask`（0ms）合并同微任务并发单条 `load(id)`；**`backgroundRequestLimiter` 置于 `createBatchLoader` 之下**（仅限制批量 RPC）；`maxBatchSize <= 100`；**超过 `100` 个 ID 拆分多块时必须按块独立 settle**（严禁用跨块 `Promise.all` 导致一块失败阻塞其余已成功块）；空洞 ID 显式写 `null`；引用计数 `AbortController`（单 key abort 不取消整批）。
   - **统一微批调用面**：`Users_Model.UserPublicInfoResource` 接入 `createBatchLoader` 后，原批量查用户处（如 `AtSetInitialBracketsPanel`）直接 `Promise.all(ids.map(id => Users_Model.getUserPublicInfo(id)))`，命中缓存直返、缺失项自动合并单批；拆包 `afterCommit` 为每个命中 `userId` 补派 `"MsgUserGetPublicInfo"` 兼容 5 个旧面板（`UserPanel`、`UserProfileSettingsPanel`、`UserSettingsPanel`、`UserMpwStatisticsPanel`、`UserWarHistoryPanel`）。
   - **冷缓存大批量接口（M2/M6）**：配合 M2/M6 放宽后的 `MsgNormalMapGetBriefDataArray` / `MsgReplayGetReplayInfoArray` 限流，前端在 `NormalMapModel`（M2）与 `RwModel`（M6）拆掉 Barrier 后按 `<= 100` 分块请求（或显式提高 `timeoutMs`），按块独立落库与更新内存。
4. **7 处空 Barrier 拆除与清单派生断言**（`tests/domain-read-models-lifecycle.test.mjs`）：
   - **M2**：`NormalMapModel._briefDataArrayAccessor`；**M6**：`RwModel._replayInfoArrayAccessor`；**M7**：`SpmModel._dataArrayAccessor`、`MeModel._dataArrayAccessor`、`Campaigns_Mains_Provider._campaignMapRawDataArrayAccessor`；**M8**：`RogueLike_Mains_Provider._levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`。
   - 逻辑演进目标：Barrier `7 → 0`，最终 `entries = 83`、`public = 58`、`user = 25`、`ReadResource = 79`。**M2 时将 `domain-read-models-lifecycle.test.mjs` 的总数断言改为从单一 manifest 派生**，避免在 M2/M6/M7/M8/M9 重复硬编码修改 5 次计数魔数。

### 5.4 纯净核心层、同步提交 `Networks_Rpc`（零全局异步队列）、按需 `Commands.ts` 与 Legacy Bridge

- **严格同步提交与单点 `registerCommitter`（消除死锁、原地 mutate、队头阻塞与双写漏挂）**：全仓 `src/` 实有 **75 个** `export async function updateOnMsg*`，除绑定 `setDataAndPersist` 外，其中 **40+ 个**是因为增量补丁写了 `await getXxx()`（如 `NormalMapModel.ts` 7 个 `updateOnMsgMm*` 甚至直接原地 mutate 缓存对象而未 bump `revision`，另有 `Mmr`/`Mrr`/`Atr` 9、`AutoTourneys` 2、`Campaigns` 11 `Cm*`、`RogueLike` 13+ `Rm*`/`Rlw*`、`MeModel`、`SpmModel`）。零依赖原生 Promise `ReadResource` 拆开同步内存写入与正交 `KeyedWriteBehindQueue`，并提供 `updateIfPresent` 后，这些增量更新全部转为严格同步不可变提交。针对 50+ 个兼有 Response 与 Push 的消息，`Networks_Rpc` 新增 **`registerCommitter(msgName, syncApply)`**，由领域 Model 在 `init()` 中**单点注册**（同时写入 `_responseCommitters` 并订阅 `onPush`），杜绝纯透传调用漏挂 `apply` 导致本端/他端撕裂；`call(..., { apply })` 仅保留给需读取调用方闭包上下文的极少数接口（如 `Login`）；`onPushCommit` 留给纯推送消息及 `ReadResource` Push 更新。`apply` 经 TS 条件类型 + ESLint `no-misused-promises` 双重封死 `async`，在 WS `onmessage` 回调里按线缆到达顺序同步执行（先删 `_pendingRequests` 再 commit；若显式 `allowLateCommit: true` 且 `sessionEpoch` 未变则支持超时追平），再经独立 `try/catch` 隔离调用 `emitCommitted(msgName, data)`——**0 死锁、0 跨领域队头阻塞、更强因果序，且旧面板异常绝不把已提交 RPC 翻成 `reject`**。
- **异步副作用剥离**：凡是需要额外 `await` 网络/读模型的反应（例如 `MpwModel.updateOnMsgMpwCommonBroadcastGameStart` 异步拉取昵称与地图名后弹窗、`NormalMapModel.updateOnMsgNormalMapGetBriefDataVersion` 缺省时异步拉取集合），均**不进入同步 `apply` 临界区**，而是拆为独立的异步 `onPush` 副作用监听；`NormalMapModel` 7 个 `updateOnMsgMm*` 统一改用 `updateIfPresent`（克隆不可变更新并 bump `revision`）。
- **按需领域命令封装（消除 ~79 个纯透传双层包装）**：**仅在存在领域逻辑或状态更新**（如 SHA-1、Gzip、`innerWar` 预处理、需闭包上下文的 `apply`）时，才在 `*Model.ts` / `*Commands.ts`（`Users`、`NormalMap`、`Mpw` 等大域按需拆分）封装领域命令；约 79 个纯无状态透传命令（如 `GmProxy` 除 `reqGmSetUserPrivilege` 外的大多数接口）**不强制在 `Commands.ts` 重复包装**——旧 `*Proxy` 薄壳直接 `legacyModelCommand(Networks_Rpc.call("MsgXxx", payload))`，未来 React 也直接调用强类型 `Networks_Rpc.call`（状态更新仍由 `registerCommitter` 自动同步完成）。

```ts
// ── 1. 核心注入点 src/networks/LegacyEventSink.ts（src/internal.ts）──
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
    try {
        // 独立 try/catch 隔离旧 Egret 面板回调异常，绝不把已落库且已落内存的 RPC 翻成 reject
        _sink?.onCommitted(msgName, sData);
    } catch (error) {
        Logger.warn(`[LegacyEventSink] onCommitted failed for ${msgName}:`, error);
    }
}

// ── 2. 严格同步提交 + 单点 registerCommitter src/networks/Rpc.ts（src/internal.ts）──
// 无全局异步队列：Response 与 Push 均在 WebSocket onmessage 同步路径内按线缆顺序 commit，0 死锁、0 队头阻塞。
export type SyncApply<K extends keyof Networks_NetProtocolMap.NetResponseMap, R = void> =
    (data: Networks_NetProtocolMap.NetResponseMap[K]) => R & ([R] extends [PromiseLike<unknown>] ? never : unknown);

export interface RpcCallOptions<
    K extends keyof Networks_NetProtocolMap.NetResponseMap,
    R = void,
> extends Omit<Networks_Manager.RequestOptions, "onResponseCommit"> {
    /** 仅用于极少数需捕获调用方闭包上下文的接口（如 Login）；常规多端/领域同步改用 registerCommitter 单点注册。 */
    readonly apply? : SyncApply<K, R>;
}

const _responseCommitters = new Map<
    keyof Networks_NetProtocolMap.NetResponseMap,
    (data: unknown) => void
>();

function _commitSync<K extends keyof Networks_NetProtocolMap.NetResponseMap, R = void>(
    msgName      : K,
    data         : Networks_NetProtocolMap.NetResponseMap[K],
    registered?  : (data: unknown) => void,
    callApply?   : SyncApply<K, R>,
): void {
    registered?.(data);
    callApply?.(data);
    Networks_LegacyEventSink.emitCommitted(msgName, data);
}

/** 领域 Model 在 init() 中按消息名单点注册：同时作用于 FrameKind.Response (errorCode===0) 与 FrameKind.Push。 */
export function registerCommitter<K extends keyof Networks_NetProtocolMap.NetResponseMap, R = void>(
    msgName : K,
    apply   : SyncApply<K, R>,
): () => void {
    if (_responseCommitters.has(msgName)) {
        throw new Error(`[Networks_Rpc] duplicate committer registered for ${msgName}`);
    }
    const handler = (data: unknown): void => {
        apply(data as Networks_NetProtocolMap.NetResponseMap[K]);
    };
    _responseCommitters.set(msgName, handler);
    const unsubPush = Networks_Manager.onPush(msgName, (data) => {
        try {
            _commitSync(msgName, data, handler);
        } catch (error) {
            Logger.warn(`[Networks_Rpc] push commit failed for ${msgName}:`, error);
        }
    });
    return () => {
        if (_responseCommitters.get(msgName) === handler) {
            _responseCommitters.delete(msgName);
        }
        unsubPush();
    };
}

export function clearCommittersForTest(): void {
    _responseCommitters.clear();
}

export async function call<K extends Networks_NetProtocolMap.EmptyRequestMsgName, R = void>(
    msgName : K,
    options?: RpcCallOptions<K, R>,
): Promise<Networks_NetProtocolMap.NetResponseMap[K]>;
export async function call<K extends Networks_NetProtocolMap.NonEmptyRequestMsgName, R = void>(
    msgName : K,
    payload : Networks_NetProtocolMap.NetRequestMap[K],
    options?: RpcCallOptions<K, R>,
): Promise<Networks_NetProtocolMap.NetResponseMap[K]>;
export async function call(
    msgName : keyof Networks_NetProtocolMap.NetRequestMap,
    arg2?   : unknown,
    arg3?   : unknown,
): Promise<Networks_NetProtocolMap.NetResponseMap[keyof Networks_NetProtocolMap.NetRequestMap]> {
    const isEmpty = Networks_NetProtocolMap.isEmptyRequestMsg(msgName);
    const payload = isEmpty ? undefined : arg2;
    const options = (isEmpty ? arg2 : arg3) as RpcCallOptions<keyof Networks_NetProtocolMap.NetResponseMap> | undefined;
    const { apply, ...reqOptions } = options ?? {};
    return await Networks_Manager.request(msgName as never, payload as never, {
        ...reqOptions,
        onResponseCommit : (data: unknown) => {
            _commitSync(msgName, data as never, _responseCommitters.get(msgName), apply);
        },
    } as never);
}

/** 仅用于纯推送消息或 ReadResource 的服务端主动更新推送（不触发于 RPC Response）。 */
export function onPushCommit<K extends keyof Networks_NetProtocolMap.NetResponseMap, R = void>(
    msgName : K,
    apply?  : SyncApply<K, R>,
): () => void {
    return Networks_Manager.onPush(msgName, (data) => {
        try {
            _commitSync(msgName, data, undefined, apply);
        } catch (error) {
            Logger.warn(`[Networks_Rpc] push commit failed for ${msgName}:`, error);
        }
    });
}

// ── 3. 旧 Egret 桥模块 src/networks/LegacyCommandBridge.ts（由 src/internalLegacy.ts 命名空间重导出）──
const LEGACY_EVENT_NAME_OVERRIDES: Partial<Record<keyof Networks_NetProtocolMap.NetResponseMap, keyof Notifications_Mapping.Mapping>> = {
    MsgMpwCommonMarkGrid                   : "MsgMpwCommonMarkTile",
    MsgMpwCommonSetHiddenGridMarkTypeIdList : "MsgMpwCommonSetPlayerIndexesForShowMarkedGrid",
    MsgMpwCommonGetHalfwayReplayData       : "MsgMpwGetHalfwayReplayData",
    MsgSpmGetWarSaveSlotFullData           : "MsgSpmGetWarSaveFullData",
    MsgSpmGetWarSaveSlotFullDataArray      : "MsgSpmGetWarSaveFullDataArray",
    MsgMpwWatchGetOngoingWarIdArray        : "MsgMpwWatchGetOngoingWarInfos",
    MsgMpwWatchGetWatchedWarIdArray        : "MsgMpwWatchGetWatchedWarInfos",
};

export function installLegacyEventSink(): () => void {
    const sink: Networks_LegacyEventSink.LegacyEventSink = {
        onCommitted : (msgName, sData) => {
            const eventName = LEGACY_EVENT_NAME_OVERRIDES[msgName] ?? (msgName as keyof Notifications_Mapping.Mapping);
            Notifications_Dispatcher.dispatch(eventName, { msg : sData } as never);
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
        // 仅存的 5 个旧表单 Msg*Failed 下沉至此；system_error（MsgCommonError）绝不误派
        if (
            (failedEvent != null)
            && (error instanceof Networks_Manager.NetworkRequestError)
            && (error.kind === "business_error")
        ) {
            Notifications_Dispatcher.dispatch(failedEvent, { msg : error.response } as never);
        }
    });
}
```
> 注：`SyncApply<K, R>` 经仓库 TypeScript 6 实测验证，直接传 `async` 或返回 `Promise` 的回调会在 `tsc --noEmit` 阶段直接报错（`Type 'Promise<...>' is not assignable to type 'never'`），无需等待目录纳入 ESLint 即可生效。`installLegacyEventSink()` 在 `LegacyUiShell` 启动时调用，确保如 [LobbyTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lobby/view/LobbyTopPanel.ts#L34-L44) 等在屏旧面板在 `AppCore`/React 直调核心命令或 `Networks_Rpc.call` 时仍正常刷新；未来退场 Egret 时零核心 `*Model`/`*Commands` 文件改动。

### 5.5 27 个既有网络 `*Proxy.ts` / `*Gateway.ts` 退场处置清单

> 非网络本地单人网关 `src/singlePlayerWars/LocalGateway.ts` 继续留在 `src/internal.ts`。其余 27 个网络旧壳：2 个在 M2 删除，25 个迁入 `src/internalLegacy.ts` 退化为 `@deprecated` 薄壳。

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

> 删除每条 `Msg*Failed` 时同步移除 `src/notifications/Mapping.ts` 对应映射；保留的 5 个 RPC `Msg*Failed` 一律由薄壳 `legacyModelCommand(promise, failedEvent)` 派发。

---

## 6. 里程碑拆分与执行计划（M0–M9，全栈垂直切片）

### 6.1 里程碑总览

> 采用**底座先行（M0–M1b）+ 域级全栈垂直切片（M2–M8）**：M1a 用 Roslyn AST 脚本一次性收口全部 280 个 `Nmh` 横切样板、直转不透传 `connectionId` 的纯 `Nmh` 处理器并默认按域收敛为 ~20 个 `[NetHandler]` `*Handlers.cs`、当场删 `NetRequestLimiter.cs` 与旧 1 参数 `checkAndUpdateLimiter`；仅对仍向 Grain 透传 `connectionId` 的未迁 handler 保留无旁路的签名适配器 `LegacyHandlerInvoker<TC>` 与旧 `send()` 至 M9，确保从 **M2 ⭐** 起每迁完一个域即刻以真实 `requestId > 0` 全链路端到端验证。

| 里程碑 | 主题 | 后端垂直切片 | 前端 `send` | `ReadResource`（升级 / 删 Barrier） | 旧壳（删 / 迁） |
| :---: | :--- | :--- | :---: | :---: | :---: |
| **M0** | 服务端传输现代化（沿用旧协议，无 HTTP Blob） | TouchSocket → Kestrel WS + `ListenAnyIP` + `/health` + 无锁双检排空门控 + `_activeConnectionTasks` + `PeriodicTimer` | 0 | 0 | 0 |
| **M1a** | 协议/纯 Schema + 精简零拷贝 Orleans + Roslyn 一次性收口/直转纯 Nmh/`*Handlers.cs` + 8B 帧头切流 | 4 处 Proto + `NetResponseMeta<TS>` + `AddProtobufSerializer` + 入参 `Immutable<T>` + `NetPacket`/`RpcReplyTarget`/`TypedReply<TS>` + 单一 `RpcContext` + Silo 验证 + Roslyn 迁 814 `toNetPacket()` & 995 样板 & 直转纯 Nmh & 收敛 `*Handlers.cs` + 删 `NetRequestLimiter.cs` + 正交 `INetService` + 单调时钟双桶 + `NetHandlerRegistry`（含 `[SyncOtherTabs]` `Func<TS, int>?`）+ 无锁双检 10 步统一入口 | 0 | 0 | 0 |
| **M1b** | 前端同步 RPC 底座（含 `registerCommitter`）、桥接层与作用域 ESLint | 无 | 0 | 0 | 0 |
| **M2 ⭐** | 零依赖原生 Promise `ReadResource` + 正交 L2/微批 + 首个全栈样板域（`Misc`/`Users`/`NormalMap`/`Mm`）【评审停靠点】 | `Misc`/`User`/`NormalMap`/`Mm` 剩余 Grain 透传处理器（`[SyncOtherTabs]`、`Login` 9 推）+ 纯读 `NetPacket` + `PhMapNormalMapBriefData` 标志位 + Bug #1（含 `<= 100` & `MaxDegreeOfParallelism = 16`） | 54 | 12 / 删 1 | 2 / 3 |
| **M3** | 全栈基础域：`Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GM` | 6 域剩余 Grain 透传处理器（`[SyncOtherTabs]` + `GrainChat*` Mode C `TypedReply<TS>`）+ Bug #2、#3 | 26 | 5 / 0 | 0 / 6 |
| **M4** | 全栈房间域：`Mcr` + `Mfr` + `Ccr` | 3 域剩余处理器/房间 Mode C `TypedReply<TS>` + Bug #6 | 45 | 12 / 0 | 0 / 3 |
| **M5** | 全栈排位/匹配/锦标赛域：`Mrr` + `Mmr` + `At` + `Atr` | 4 域剩余处理器/Grain（`[SyncOtherTabs]` + `GrainAutoTourney` Mode C `TypedReply<TS>`）+ Bug #5 | 42 | 13 / 0 | 0 / 4 |
| **M6** | 全栈战局/观战/录像域：`Mpw` + `Ww` + `Replay` | 3 域剩余处理器 + `GrainMpwWar`（入参 `Immutable<WoContainer>`，大响应直编 `NetPacket`）+ 34 Executors Mode C `TypedReply<TS>` + Bug #4 | 30 | 15 / 删 1 | 0 / 3 |
| **M7** | 全栈单人/编辑/战役域：`Spm` + `Me` + `Campaign` + `Cm` | 4 域剩余处理器/Grain（入参 `Immutable<T>`，大响应直编 `NetPacket`） | 44 | 14 / 删 3 | 0 / 4 |
| **M8** | 全栈 RogueLike 域：`RogueLike` + `Rm` | 2 域剩余处理器/Grain（入参 `Immutable<T>`，大响应直编 `NetPacket`） | 38 | 8 / 删 2 | 0 / 2 |
| **M9** | 最终收口：开 `StrictRequireRequestId`、退场全部过渡层 | 切 1 行开关 + 删 `LegacyHandlerInvoker` 与旧 `INetService.send` | 0 | 0 | 0 |
| **合计** | **全仓覆盖** | **M0–M1a 底座 + M2–M8 闭环 + M9 收口** | **279 + 删 1 = 280** | **79 + 删 7 = 原 86** | **2 + 25 = 27** |

### 6.2 逐里程碑施工卡片

#### M0 · 纯服务端传输现代化（沿用旧协议，零 HTTP Blob / 零前端改动）
- `Twgs.MainServer.csproj` 移除 `TouchSocket`、`TouchSocket.Http`；`Program.cs` 切为 `WebApplication.CreateBuilder(args)` + `builder.Host.UseOrleans(...)` + **`kestrel.ListenAnyIP(port, ...)`**（解析 `wss://0.0.0.0:4001` 端口并条件挂载 PFX，评估反代 `UseForwardedHeaders`）+ `ShutdownTimeout = 10s` + `UseWebSockets(20s / 15s)` + `GET /health` + WS 中间件 + `await app.RunAsync()`。
- `NetClientConnection.cs` & `NetService.cs`：实现 `IHostedLifecycleService`（`_activeConnectionTasks` 追踪全连接任务，`finally` 内 `await updateOnLogout`；增配**无锁双检**全局在途 handler 排空门控：入站先 `Interlocked.Increment(ref _inFlightHandlerCount)` 再读 `_isStopping`，早退/停机立即递减并触发 `_handlersDrainedTcs`；用 **`.NET PeriodicTimer`** 替代静态 `Timer.AddTickListener` 并随 `_timerCts` 取消；`StoppingAsync` 停定时器 → 广播维护通知 → **有界排空在途 handler（`<= 3s`）** → `closeGracefully()` → `WaitAsync(4s, ct)`）；移除激进 20s 业务帧踢人；`byte[4096]` 快路径 + `using PooledBufferWriter`（~40 行，`ArrayPool<byte>.Shared`，上限 `16 MB`）；严格 FIFO `BoundedChannel`（`<= 64KB` / `> 64KB`）+ 四态 `_closeState` + `CloseOutputAsync` 后 `_receiveCts.CancelAfter(500ms)`。
- **验收**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`；旧客户端零改动连入验证登录/战局/心跳；临时外部 .NET 单测验证分片重组、超限保护、`PooledBufferWriter` 异常归还、FIFO 与分层发送、排空态不误 `abort()`、**无锁双检门控并发停机无截断**、`StoppingAsync` 收敛（含在途写排空、不回 Close 帧的挂起连接、`PeriodicTimer` 取消与 `updateOnLogout`）、`GET /health == 200`。

#### M1a · 协议/纯 Schema + 精简零拷贝 Orleans + Roslyn 一次性收口/直转纯 Nmh/`*Handlers.cs` + 8B 帧头切流
- `TinyWarsExternals`：完成 3.2 的 4 处 `CommonProto.proto` 改动与 `ProtoGenerator/index.ts` 扩展（生成含 `EmptyRequestMsgName` / `NonEmptyRequestMsgName`、`EMPTY_REQUEST_MSG_SET` / `isEmptyRequestMsg` 与通用零分配 `getResponseErrorCode(sData)` 的 `NetProtocolMap.ts`，以及返回**非泛型 `NetPacket`** 并生成 **`registerResponseMeta()`** 填充 `NetResponseMeta<TS>.MsgCode` 的纯 Schema `NetPacket.Generated.cs`；清理 293 个前端外壳与 `MessageContainerAccessor.cs`），重编 `index.js` 跑 `publish.bat`；完成 3.3 错误码 `0000–0005` 跑 `publish.bat`。
- `TinyWarsGameServerCs`：
  - 引入 **`Microsoft.Orleans.Serialization.Protobuf 9.1.2`** 并在 `Program.cs` 注册 `AddProtobufSerializer()` 与 `registerResponseMeta()`；明确 **`Orleans.Concurrency.Immutable<T>` 仅用于只读大入参、大响应在 Grain 内直编 `[Immutable] NetPacket`** 的零拷贝安全规范；落地 4.1 两个跨 Grain 非泛型值类型（`NetPacket`、`RpcReplyTarget`，无 `ReplyReceipt` 与 `InternalsVisibleTo`）、**纯进程内栈上 `TypedReply<TS>`**（`target.bind<TS>(netService)`）以及 `Twgs.MainServer` 单一非泛型 `RpcContext`；
  - 启用正交 `INetService`（`reply` / `replyAndPushOtherTabs` 返回 `bool`，暂留旧 `send(...)` 兼容未迁域）、**单调时钟 `Environment.TickCount64`** 原子双桶限流（**直接删除旧 1 参数重载**）、`tryCheckInFlightForReceive` / `tryMarkReplied` / `hasReplied`、15s `[OneWay]` 活跃节流槽；
  - 新建 `NetHandlerRegistry.cs`（`TypedReturnInvoker<TC, TS>` 仅 `Task<TS>` 并启动期预绑定 `Func<TS, int>?` 读 `ErrorCode` 支撑 **`[SyncOtherTabs]`**、`PacketReturnInvoker<TC>`、`ExplicitReplyInvoker<TC>` + 仅转发仍透传 `connectionId` 的未迁签名的 `LegacyHandlerInvoker<TC>`；扫描默认 **`[NetHandler]` `*Handlers.cs`** 与过渡期未迁 `Nmh*`）并接入 4.5 **无锁双检 10 步统一入站管道（零 `IsLegacy` 步骤 6/7 旁路）**；
  - 用仓库外一次性 **Roslyn AST 脚本**同步完成：① 全仓 **814 处** `createNetPacket()` → `responseData.toNetPacket()` 并删 `MessageContainerAccessor.cs`；② 读 `NetRequestLimiter.cs` 与 280 个 `Nmh*.cs`，自动标注 `[AllowAnonymous]`（8）、`[ForbidGuest]`（~167 有效，兼容 `Utils.`/`GhGuest.` 且忽略 4 处注释）、`[RateLimit(...)]`（校验 `maxBurst >= 1`），一次性剥离 ~995 段样板；③ **直接将不向 Grain 透传 `connectionId` 的纯 `Nmh` 处理器一步重写为最终 `Task<MsgXxx.Types.S>` + `RpcContext`（+ `[SyncOtherTabs]`）签名**；④ **默认按域收敛为 ~20 个 `[NetHandler]` `*Handlers.cs` 文件**；⑤ **当场删除 `NetRequestLimiter.cs`**；切换 8B LE 收发头（过渡期兼容 `requestId == 0`）。
- `TinyWarsClientInVite`：清理 `UserGameManagementPanel._btnDeleteAllSpmRank`、`GmProxy` 487 项与 `Mapping.ts`；实现 `Logger.checkIsLogEnabled()`、`WebsocketConnection.ts`（8B 头 + 仅在同时不在 `_pendingRequests` 与 `_lateCommitters` 时零解码丢弃 + `try/catch` 解码）、纯净 `Manager.ts`（8B 头 + 通用零 `toJson()` `getResponseErrorCode(sData)` + `Empty`/`NonEmpty` 双重载 + **分层超时 15s/30s/60s + 写超时探活钩子** + **`dispatchDecoded` 先删 `_pendingRequests` 再调 `onResponseCommit`** + **opt-in `_lateCommitters`（默认 `false`）+ `sessionEpoch`/`bumpSessionEpoch()`** + `system_error`/`business_error` 分离 + **移除 `0001` 与 `MsgMpwCommonHandleBoot` 全局 Toast 硬编码豁免** + `forceReconnect()` + **DEV `window.__TW_NET_INSPECTOR__`** + `@deprecated send` + 零 `LegacyEventSink`/业务依赖）。
- **验收**：核查两份 `publish.bat` 全量日志与生成 diff；`dotnet build` 通过且零 `createNetPacket()` / 零 `NetRequestLimiter` 残留；**运行真实 Orleans Silo 集成测试验证 `NetPacket`、`RpcReplyTarget`、入参 `Immutable<TC>` 零拷贝引用透传（零 `Clone()`）与裸 `IMessage` 深拷贝**；外部 .NET 单测验证 `NetHandlerRegistry` 100% 覆盖、`*Handlers.cs` 纯 `Nmh` 直转结果、`[AllowAnonymous]` 与 `[ForbidGuest]`/`[SyncOtherTabs]` 互斥、`[SyncOtherTabs]` `Func<TS, int>?` 读取 `ErrorCode`、`maxBurst >= 1`、`TypedReply<TS>` 消息号错配抛错、单调时钟双桶不白扣全局桶、**全部 280 个处理器统一走步骤 1–7（无跳过旁路）**、前置 `0003`（`requestId = 0`）/`0005`、`[ForbidGuest]` 拦截、`[OneWay]` 15s 节流、非 `Open` 连接跳过 `0002` 日志与无锁双检 `StoppingAsync` 排空在途写；客户端 `npm run check`、适配 3 个引用 `MessageContainer.ts` 的测试（`infra-batch1`、`network-lang-store`、`notifications-dispatcher` L705），并完成 8B 帧头直连冒烟联调。

#### M1b · 前端同步 RPC 底座、桥接层与作用域 ESLint
- 实现 `Retry.ts`（导出 `createConcurrencyLimiter` / `backgroundRequestLimiter = 16`、共享策略 `shouldRetryNetworkError` / `computeRetryDelayMs`（`maxAutoRetryWaitMs = 10_000` fail-fast）、以及 `withRetry` / `requestWithRetry`）、强类型单钩子 `LegacyEventSink.ts`（`emitCommitted` 独立 `try/catch` 隔离）、`Rpc.ts`（新增 **`registerCommitter(msgName, syncApply)`** 单点注册 + `clearCommittersForTest()` + 统一 `options.apply` 签名 + `isEmptyRequestMsg` 确定性分流 + **TS `SyncApply<K, R>` 静态禁 `Promise` 经 `onResponseCommit` 提交，零全局异步队列**）、`LegacyCommandBridge.ts`（`internalLegacy.ts` 重导出，含 7 项 `LEGACY_EVENT_NAME_OVERRIDES` 与 `legacyModelCommand`，`LegacyUiShell` 注入 sink）。
- 更新 `AppCore.ts`（`unhandledrejection` 豁免 `NetworkRequestError` + 私聊上报静默 + 登出/切号调用 `bumpSessionEpoch()`）；配置 `eslint.config.ts` `projectService` 开启 **`@typescript-eslint/no-floating-promises` + `@typescript-eslint/no-misused-promises`** 覆盖 `src/networks/**` 与 `src/appSessions/AppCore.ts`；更新 `src/internal.ts` 与 `AGENTS.md` 禁手改清单。
- **验收**：`npm run check` + 作用域 ESLint；单测覆盖 **`registerCommitter`（同时作用于 Response 与 Push、重复注册抛错、退订清理双端）**、`onResponseCommit` 在 `resolve` 前同步执行、**`allowLateCommit: false`（默认）丢弃超时迟到回包、`allowLateCommit: true` 在 `sessionEpoch` 匹配时 60s 内追平、`bumpSessionEpoch()` 清空 `_lateCommitters`、以及 `onResponseCommit` 内重入 `destroyConnection()` 绝不反手 `reject` 已提交 RPC**、**`LegacyEventSink` 抛错绝不 `reject` RPC Promise**、TS 类型断言拒绝 `async apply`、Push 与 Response 同步因果序、`maxAutoRetryWaitMs` fail-fast、`0001` 仅在 `suppressErrorToast: true` 时静音（确认无 `MsgMpwCommonHandleBoot` 硬编码）、`forceReconnect()` 尊重 `checkCanAutoReconnect()`、DEV `window.__TW_NET_INSPECTOR__` 环形缓冲（200 上限）、`LEGACY_EVENT_NAME_OVERRIDES` 7 项、`system_error` 不误派 `Msg*Failed`，以及 `internal-modules`、`app-core-bootstrap`。

#### M2 · ⭐ 零依赖原生 Promise `ReadResource` + 正交 L2/微批 + 首个全栈样板域（`Misc`/`Users`/`NormalMap`/`Mm`）【评审停靠点】
- **后端切片**：迁移 `Misc`、`User`（纯读 `getPublicInfoPacket()` 返 `NetPacket` + `getPublicInfo()` 返 `UserPublicInfo` + `_invalidatePublicInfoCache()`；`UserSet*` 等多标签页同步写标 **`[SyncOtherTabs]`** 归入第一类强类型返回值；`GrainUser.exeUserLogin` / `exeUserSilentLogin` 直返携带预编码 `NetPacket` 或已克隆 `UserSelfInfo?` 与登录状态的结果对象，由 `UserHandlers` 先 `ctx.reply` 再发 9 推，不扩散 `RpcReplyTarget`）、`NormalMap`/`Mm`（纯读 `getBriefDataPacket()` / `getRawDataPacket()`）与 `PhMapNormalMapBriefData` 标志位；按需调整 **`MsgUserGetPublicInfoArray`（`BatchRead` 且 `<= 100`）** 与 **`MsgNormalMapGetBriefDataArray`** 限流（其余特性标注与纯 `Nmh` 处理器直转已由 M1a 脚本完成）；完成 **Bug #1**（`UserHandlers` `MsgUserGetPublicInfoArray` 单次 SQL `IN (...)` + `Task.WhenAll`；`NormalMapHandlers` `MsgNormalMapGetBriefDataArray` 单批 `<= 100` + `Parallel.ForEachAsync(..., MaxDegreeOfParallelism = 16)`）。
- **前端切片**：
  - 隔离旧实现至 `LegacyReadResource.ts`，**零外部依赖重写 ~200–250 行原生 Promise `ReadResource.ts`**（single-flight `Map`、`AbortController`、`loadOrThrow`、`coalesce`/`restart`、`staleTime` TTL、纯读 `getSnapshot` 的 `Map` 插入序 `maxEntries` LRU、**同步不可变 `updateIfPresent`/`updateOrInvalidate`**、断线/取消回滚不污染 `status: "error"`、以及兼容 React `useSyncExternalStore` 的冻结快照）；正交拆分 **`KeyedWriteBehindQueue`**（~30 行，per-`cacheKey` 合并串行 + 同步捕获 `userId`）、**`createVersionedIdbFetcher`**（~70 行）与 `Networks_RpcReadResource` **`createBatchLoader`**（~60 行，`queueMicrotask`、limiter 在批之下、统一经 `requestWithRetry` 重试一次、`<= 100`、**按块独立 settle**、空洞写 `null`、引用计数 abort）。
  - 删 `TimerProxy.ts`、`gameConfigs/Gateway.ts`；迁 `AppCore.ts`、`MapPreviewActions.ts`，将 `Users_Proxy`、`NormalMapProxy`、`CommonProxy` 入 `internalLegacy.ts`；50+ 兼有 Response/Push 消息在 `Model.init()` 单点调 `Networks_Rpc.registerCommitter`（`NormalMapModel` 7 个 `updateOnMsgMm*` 全改 `updateIfPresent` 修复原地 mutate；`updateOnMsgNormalMapGetBriefDataVersion` 异步加载剥离为独立副作用；有闭包/领域逻辑命令按需拆 `Commands.ts`，纯透传命令不双包；`SetAvatarId`/`SetSettings` 等幂等镜像写可显式传 `allowLateCommit: true`，`Login`/`SilentLogin` 严禁开启）。
  - 12 处 `ReadResource` 接入 `RpcReadResource`（`MapRawDataResource` **继续走 WS RPC**，不做 HTTP Blob 卸载）；`UserPublicInfoResource` 接 `createBatchLoader`（`afterCommit` 补派 `"MsgUserGetPublicInfo"` 兼容 5 旧面板）；`AtSetInitialBracketsPanel` 等直接 `Promise.all(ids.map(id => Users_Model.getUserPublicInfo(id)))`；拆 `_briefDataArrayAccessor`，冷缓存批量按 `<= 100` 分块或扩超时；校验 `(hasMrwFogRule != null) && (hasMrwNonFogRule != null)` 回填老 IDB，消除 `RawData` 风暴。
  - `TimerModel.ts` 改 **无漂移时钟（`Date.now() + _serverTimeOffsetMs`）+ Visibility-aware + `window` `"online"` 心跳**（后台暂停、前台超时调 `forceReconnect()`、切回前台/恢复联网立即 5s 短超时探活，并注册写超时探活钩子）；`AppCore.ts` 登录/静默登录/重连改 `async`/`await`；删 5 个死 `Msg*Failed`，留 3 个；扩围 ESLint。
  - 将 `domain-read-models-lifecycle.test.mjs` 的总数断言改为从单一 manifest 派生（本里程碑 Barrier `7→6`）；更新 `auth-user-store`、`domain-read-models-m3`、`app-core-bootstrap`、`read-resource` 测试（覆盖 `updateIfPresent` 同步不可变 bump `revision`、LRU 纯读 `getSnapshot`、断线/取消回滚与 `KeyedWriteBehindQueue` 合并串行/防跨号串写）。
- **验证与停靠**：`dotnet build` + 外部 .NET 单测（`UserHandlers` 登录 Response-before-9-pushes、`[SyncOtherTabs]` 编码一次推其他标签页、`MsgUserGetPublicInfoArray` 真并发与单次 SQL、`MsgNormalMapGetBriefDataArray` 并发度上限 `16`）；前端 `npm run check` + ESLint + 上述测试 + **真实 `requestId > 0` 全链路联调**（登录 9 推、双开、前台半开断线 `forceReconnect()`、后台切回/`online` 立即探活与时钟零漂移、同帧 30 次单查合单批且 5 旧面板刷新、分块失败隔离、空洞 `null`、0 `RawData` 风暴）；**停下待用户验收后推进 M3–M8**。

#### M3 · 全栈基础域：`Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GM`
- **后端切片**：迁移 6 域剩余 Grain 透传处理器与 Grain（多标签页同步写标 `[SyncOtherTabs]` 归入第一类强类型返回值；`GrainChat*` 真 Mode C 入口绑定 `TypedReply<TS>` 先 `reply` 再推 `MsgChatUpdateReadProgress`；修复 **Bug #2** `GrainChatMapReview.exeChatAddMessage`、**Bug #3** `NmhGmUpdateReplayInfo` / 对应 `GmHandlers`）。
- **前端切片**：迁移 6 域与 5 个 `ReadResource`（多端消息单点调 `registerCommitter`，纯 Push 迁各 `init()`，`MsgGmSetUserPrivilege` 迁 `Users_Model.init()`；纯透传命令不双包）；6 旧壳入 `internalLegacy.ts`；扩围 ESLint；更新 `broadcast-changelog-store`、`domain-read-models-m5` 测试。
- **验证**：`dotnet build` + 本域 .NET 单测；前端 `npm run check` + ESLint + `internal-modules` + `chat-store` + `mail-store` + `broadcast-changelog-store` + `domain-read-models-*` + 端到端冒烟。

#### M4 · 全栈房间域：`Mcr` + `Mfr` + `Ccr`
- **后端切片**：迁移 3 域剩余处理器与房间 Mode C（全部房间写操作入口绑定 `TypedReply<TS>`，编译期锁定全部 6–8 个错误早退与成功分支消息号，先 `reply` 再 `sendRoomPlayerInfo`/开战广播；修复 **Bug #6** 失效房间单包 `ErrorCode = 0, RoomPlayerInfo = null`）。
- **前端切片**：迁移 3 域与 12 个 `ReadResource`，抽取同步 `applyMsg*` 并经 `registerCommitter` 单点注册；3 旧壳入 `internalLegacy.ts`；删 3 个死 `MsgMcr*Failed`；扩围 ESLint；更新 `domain-read-models-m4`。
- **验证**：`dotnet build` + 房间 Mode C 顺序与 Bug #6 单测；前端 `npm run check` + ESLint + `internal-modules` + `domain-read-models-*` + 端到端冒烟。

#### M5 · 全栈排位/匹配/锦标赛域：`Mrr` + `Mmr` + `At` + `Atr`
- **后端切片**：迁移 4 域剩余处理器与 Grain（`Mrr`/`Mmr` 多标签页同步写标 `[SyncOtherTabs]`；`GrainAutoTourney` `exeAtSet*` Mode C 绑定 `TypedReply<TS>` 先 `reply` 再广播；修复 **Bug #5** `NmhAtSetBootTimer.cs:64` / 对应 `AutoTourneyHandlers`）。
- **前端切片**：迁移 4 域与 13 个 `ReadResource`（`Mrr`/`Mmr`/`Atr`/`At` 增量 `async updateOnMsg*` 统一改同步 `updateIfPresent` 并经 `registerCommitter` 单点注册）；4 旧壳入 `internalLegacy.ts`；扩围 ESLint；更新 `domain-read-models-m4`。
- **验证**：`dotnet build` + `exeAtSet*` 顺序单测；前端 `npm run check` + ESLint + `internal-modules` + `domain-read-models-*` + 端到端冒烟。

#### M6 · 全栈战局/观战/录像域：`Mpw` + `Ww` + `Replay`
- **后端切片**：迁移 3 域剩余处理器 + `GrainMpwWar` + `Common.postProcessMpwWarOperation`（**`WoContainer` 入参用 `Immutable<WoContainer>` 避免整树 `Clone()`**；**`ContinueWar`/`SyncWar`/`WatchContinueWar` 大 `SerialWar` 响应在 Grain turn 内直编 `[Immutable] NetPacket` 返回**；34 Executors Mode C 绑定 `TypedReply<MsgMpwExecuteWarOperation.Types.S>`，落库后先 `reply` Op N → 推其余标签页/玩家 → `checkAndHandleAutoActionRecursively()`；修复 **Bug #4** 补 `WarId`）；放宽 `MsgReplayGetReplayInfoArray` 限流。
- **前端切片**：迁移 3 域与 15 个 `ReadResource`（`Mpw` 大域按需拆 `Commands.ts`，`executeWarOperation` 直传 `WoContainer`、禁传 `AbortSignal` 且**严禁开启 `allowLateCommit`**，超时触发心跳探活 + 按需 `SyncWar` 对齐；**`MsgMpwCommonHandleBoot` 调用点显式传 `{ suppressErrorToast: true }`**；`updateOnMsgMpwCommonBroadcastGameStart` 异步拉昵称/地图名拆为独立异步副作用；`ReplayDataResource` **继续走 WS RPC**，不做 HTTP Blob 卸载）；拆 `RwModel._replayInfoArrayAccessor`，冷缓存按 `<= 100` 分块或扩超时；验证 `MpwProxy` 3 项 + `WwProxy` 2 项映射；先迁 25 个 `Requesting*.ts`、`WarSessionController.ts`（及 `Users_Model` 对 `WwProxy` 引用）再迁 3 旧壳；删 3 个死 `MsgMpw*Failed`；扩围 ESLint。
- 更新 `domain-read-models-m3` 与 `domain-read-models-lifecycle` manifest（Barrier `6→5`）。
- **验证**：`dotnet build` + .NET 单测（入参 `Immutable<WoContainer>` 零 `Clone()`、大响应 Grain 内直编 `NetPacket`、迷雾视角与 `excludeConnectionId`、Op N 先于 Op N+1、Bug #4）；前端 `npm run check` + ESLint + `internal-modules` + `active-war-store` + `war-session-controller` + `domain-read-models-*` + 端到端联调。

#### M7 · 全栈单人/编辑/战役域：`Spm` + `Me` + `Campaign` + `Cm`
- **后端切片**：迁移 4 域剩余处理器与 Grain（上传 `SpmSave`/`MeMapData` 等**只读大入参用 `Immutable<T>` 零拷贝直通**，**新构造大响应一律在 Grain 内直编 `[Immutable] NetPacket` 返回**）。
- **前端切片**：迁移 4 域与 14 个 `ReadResource`（大包 `timeoutMs: 30_000–60_000` 并直传 `C` 实例，Gzip/`innerWar` 留 `internal.ts`；`Cm`/`Me`/`Spm` 增量 `async updateOnMsg*` 改同步 `updateIfPresent` 并单点 `registerCommitter`，`MeModel`/`SpmModel` 同步捕获 `userId` 供 `KeyedWriteBehindQueue` 使用）；拆 3 个 Barrier（`_dataArrayAccessor` x2、`_campaignMapRawDataArrayAccessor`）；验证 `SpmProxy` 2 项映射；先迁 `BwCursorView.ts`、`WarSessionController.ts`、`MapPreviewActions.ts` 再迁 4 旧壳；保留 `MsgCampaignCreateWarFailed`；扩围 ESLint。
- 更新 `domain-read-models-m5` 与 `domain-read-models-lifecycle` manifest（Barrier `5→2`）。
- **验证**：`dotnet build` + 本域单测；前端 `npm run check` + ESLint + `internal-modules` + `single-player-dual-wars` + `domain-read-models-*`。

#### M8 · 全栈 RogueLike 域：`RogueLike` + `Rm`
- **后端切片**：迁移 2 域剩余处理器与 Grain（上传 `RlwSave` 等**只读大入参用 `Immutable<T>` 零拷贝直通**，**新构造大响应一律在 Grain 内直编 `[Immutable] NetPacket` 返回**）。
- **前端切片**：迁移 2 域与 8 个 `ReadResource`（保持两阶段过关与 Gzip `saveWar`；`Rm`/`Rlw` 增量 `async updateOnMsg*` 改同步 `updateIfPresent` 并单点 `registerCommitter`，同步捕获 `userId` 供 `KeyedWriteBehindQueue` 使用）；拆 2 个 Barrier（`_levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`）；迁移 `SpwTopPanel.ts:326`、`SpwWarMenuPanel.ts:175`、`AutoWarOpManager.ts:175` 失败恢复链；2 旧壳入 `internalLegacy.ts`；删 4 个死 `MsgRlw*Failed`，留 `MsgRlwStartLevelFailed` 与纯推送 `MsgRlwLevelClearValidatedFailed`；扩围 ESLint。
- 更新 `roguelike-m6-regression`、`single-player-dual-wars` 与 `domain-read-models-lifecycle` manifest（Barrier `2→0`）。
- **验证**：`dotnet build` + 本域单测；前端 `npm run check` + ESLint + `internal-modules` + `roguelike-*` + `domain-read-models-*`。

#### M9 · 最终收口与全量验收
- **服务端**：切 `StrictRequireRequestId = true`（1 行开关）；彻底删除 `LegacyHandlerInvoker<TC>` 与旧 `INetService.send(...)` 重载（`NetRequestLimiter.cs` 与旧 1 参数 `checkAndUpdateLimiter` 已于 M1a 删除）；启动校验断言全仓 280 条协议消息由 `*Handlers.cs` 100% 覆盖、零 Legacy、`[AllowAnonymous]` 与 `[ForbidGuest]`/`[SyncOtherTabs]` 互斥、`maxBurst >= 1`、0 开放泛型序列化器。
- **客户端**：删 `Networks_Manager.send()`/`getMessageName()`、`LegacyReadResource.ts`、`CachedDataAccessor.ts`、`DomainReadModelRegistry.registerBarrierAccessor`；确认 `internal.ts` 零网络 `*Proxy`/`*Gateway`、零 `Notifications_Dispatcher` `Msg*` 写通知、`Networks_Manager` 零 `LegacyEventSink`/零业务硬编码、`Msg*Failed` 仅余 6 个、`domain-read-models-lifecycle` 通过（终态 `83/58/25/79/0`）；`no-floating-promises` + `no-misused-promises` 覆盖全部非 legacy 核心模块；`cached-data-accessor.test.mjs` 并入 `read-resource.test.mjs` 后删除；更新 `domain-read-model-registry`、`app-core-bootstrap`、`infra-batch1`、`board-view-transform-storage` 测试。
- **全量门禁**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet` + 全量外部 .NET 单测；客户端 `npm run check`、`npx eslint`、`npm run build`、全量 `node --experimental-vm-modules --test tests/*.test.mjs`；更新进度表、`AGENTS.md` 及相关 `.agents/skills/`。

---

## 7. 跨会话施工指南、进度跟踪与避坑清单

### 7.1 里程碑进度跟踪表

| 里程碑 | 状态 | 备注 / 提交记录 |
| :---: | :---: | :--- |
| M0 · 服务端传输现代化（Kestrel WS + `ListenAnyIP` + 无锁双检排空 + `_activeConnectionTasks` + `PeriodicTimer`） | `[ ]` | 旧客户端零改动直连；不含 HTTP Blob |
| M1a · 协议/纯 Schema + 精简零拷贝 Orleans + Roslyn 一次性收口/直转纯 Nmh/`*Handlers.cs` + 8B 头 | `[ ]` | 入参 `Immutable<T>`、出参大包 `NetPacket`、`TypedReply<TS>`、`[SyncOtherTabs]` `Func<TS, int>?`、删 `NetRequestLimiter.cs`、分层超时/opt-in `_lateCommitters`+`sessionEpoch`、DEV Inspector |
| M1b · 前端同步 RPC 底座（含 `registerCommitter`）、桥接层与作用域 ESLint | `[ ]` | `registerCommitter` + `options.apply` + TS `NonPromise`；重入安全删 pending；`emitCommitted` 异常隔离 |
| M2 ⭐ · 零依赖原生 Promise `ReadResource` + 正交 L2/微批 + 首个全栈样板域（`Misc`/`Users`/`NormalMap`/`Mm`） | `[ ]` | `ReadResource` (~200–250 行) + `KeyedWriteBehindQueue` + `TimerModel` 无漂移时钟 + Bug #1；停靠待验收 |
| M3 · 全栈基础域（`Chat`/`Broadcast`/`ChangeLog`/`Mail`/`Lb`/`GM`） | `[ ]` | `[SyncOtherTabs]` + `GrainChat*` Mode C `TypedReply<TS>` + Bug #2、#3 |
| M4 · 全栈房间域（`Mcr`/`Mfr`/`Ccr`） | `[ ]` | 房间 Mode C `TypedReply<TS>` + Bug #6 |
| M5 · 全栈排位/匹配/锦标赛域（`Mrr`/`Mmr`/`At`/`Atr`） | `[ ]` | `[SyncOtherTabs]` + `GrainAutoTourney` Mode C `TypedReply<TS>` + Bug #5 |
| M6 · 全栈战局/观战/录像域（`Mpw`/`Ww`/`Rw`） | `[ ]` | 入参 `Immutable<WoContainer>` + 大响应 `NetPacket` + 34 Executors `TypedReply<TS>` + `HandleBoot` 显式静音 + Bug #4 |
| M7 · 全栈单人/编辑/战役域（`Spm`/`Me`/`Campaign`/`Cm`） | `[ ]` | 入参 `Immutable<T>` + 大响应 `NetPacket` + `SpmProxy` 2 项映射 |
| M8 · 全栈 RogueLike 域（`RogueLike`/`Rm`） | `[ ]` | 入参 `Immutable<T>` + 大响应 `NetPacket` |
| M9 · 最终收口与全量验收 | `[ ]` | 删 `LegacyHandlerInvoker`、旧 `send()`、`LegacyReadResource`、`CachedDataAccessor` |

### 7.2 新会话启动提示词模板

> 请阅读 `docs/architecture/net-request-id-and-rpc.md` 并结合根目录 `AGENTS.md` 及 `.agents/skills/`，严格按照规格执行里程碑 **M0**（只做本里程碑范围，完成后运行本里程碑验证命令并更新文档进度表）。

### 7.3 关键避坑清单

1. **Kestrel 绑端口、定时器与无锁双检排空**：`ServerUrl` 含 `wss://`，须解析端口并用 `ListenAnyIP`；停机走 `IHostedLifecycleService.StoppingAsync`，入站必须采用**无锁双检门控（先 `Interlocked.Increment(ref _inFlightHandlerCount)` 再读 `_isStopping`，早退/停机即递减并触发 `_handlersDrainedTcs`）**，停机**先有界排空已受理的在途 handler（`<= 3s`）**再 `closeGracefully()` 并收敛 `_activeConnectionTasks`（`<= 4s`）；非 `Open` 连接在步骤 10 跳过 `0002` `Error` 日志；**用 `.NET PeriodicTimer` 替代静态 `Timer.AddTickListener`**；`CloseOutputAsync` 后用 `_receiveCts.CancelAfter(500ms)` 防 `RST` 吞维护广播。
2. **零拷贝 Orleans（入参 `Immutable<T>` / 出参大包 `NetPacket`）、`[SyncOtherTabs]` 与进程内 `TypedReply<TS>`**：单进程 Silo 下 `ProtobufCodec` 默认仍会调用 `IMessage.Clone()` 整树深拷贝，**`Immutable<T>` 仅用于只读大入参**（所有权移交后 100% 零竞态）；**大响应及含 Grain 内部状态拷贝的出参一律在 Grain turn 结束前直编为 `[Immutable] NetPacket`**（严禁用出参 `Immutable<TS>`，防误挂可变字段造成跨 turn 字节损坏）；跨 Grain 仅新增 `NetPacket` 与 `RpcReplyTarget` 两个非泛型值类型（0 开放泛型序列化器、无 `ReplyReceipt`/`InternalsVisibleTo`、单 `RpcContext`）；**`[SyncOtherTabs]`** 将 ~25 个多标签页同步写拉回 `Task<TS>`（启动期预绑定 `Func<TS, int>?` 读 `ErrorCode`），真 Mode C 入口绑定**不跨 Orleans 的栈上 `TypedReply<TS>`**（编译期锁定消息号）；M1a 用真实 Silo 验证入参 `Immutable<TC>` 引用透传。
3. **WS 因果序与 Blob 轨道解耦**：严禁拆 WS 发送优先级队列；公开大 Blob 卸载已移出 M0–M9 主线（未来仅替换 `createVersionedIdbFetcher` / `ReadResource` 的 `fetcher`），届时若走 Kestrel 必须齐备 4.4 的 6 项守卫与 Cloudflare `/api/*` Cache Rule。
4. **单调时钟限流、重试防空转与零业务硬编码 Toast**：限流器必须使用 **`Environment.TickCount64`**（严禁用墙钟 `DateTime.Now` 时间差防 NTP 回拨误限流）；强制 `maxBurst >= 1`；前端遇 `retryAfterMs > maxAutoRetryWaitMs`（10s）必须 fail-fast；**`Manager.ts` 同时移除 `0001` 与 `MsgMpwCommonHandleBoot` 全局 Toast 硬编码豁免**（统一靠 `suppressErrorToast: true`，M6 `Mpw` 调用 `HandleBoot` 显式传）；M2 放宽 `MsgNormalMapGetBriefDataArray` 限流且服务端限单批 `<= 100` + `MaxDegreeOfParallelism = 16`。
5. **前后台心跳分离、时钟防漂移与网络恢复**：服务端只靠 RFC 6455 Ping/Pong（`20s`/`15s`）；客户端切后台暂停应用心跳、前台超时调显式 `forceReconnect()`（遵守 `checkCanAutoReconnect()`）、切回前台或触发 `window` `"online"` 立即 5s 短超时探活；`TimerModel` 用 `Date.now() + _serverTimeOffsetMs` 取代递增计数器，消除后台节流漂移（服务端 `Timer.cs` 后续也可改读 `DateTimeOffset.UtcNow.ToUnixTimeSeconds()`）。
6. **严格同步提交、单点 `registerCommitter`、opt-in `_lateCommitters` + `sessionEpoch` 与重入顺序**：严禁引入全局异步提交队列（防死锁与队头阻塞）；50+ 个兼有 Response/Push 的消息由领域 Model 在 `init()` 单点调 **`Networks_Rpc.registerCommitter`**，防止纯透传命令漏挂 `apply` 导致撕裂；`options.apply` 仅留给 `Login` 等需闭包上下文的接口；`SyncApply<K, R>`（TS `tsc --noEmit` + ESLint `no-misused-promises`）双重封死 `async apply`；`LegacyEventSink.emitCommitted` 必须独立 `try/catch` 隔离旧面板异常；**`dispatchDecoded` 必须先删 `_pendingRequests` 再调 `onResponseCommit`（防重入误 `reject`）**；**分层超时（15s/30s/60s）+ 写超时探活；`_lateCommitters` 默认关闭，仅幂等状态镜像写显式传 `allowLateCommit: true`（严禁用于 `Login`/`SilentLogin`/`MpwExecuteWarOperation`/`CreateRoom`/`StartWar`），并绑定 `sessionEpoch`（登出/切号/断线递增并清空）**；DEV 分支提供 `window.__TW_NET_INSPECTOR__` 环形缓冲区；40+ 个增量更新 `async updateOnMsg*` 经 `updateIfPresent` 转为同步不可变更新，真正异步反应剥离到独立监听；~79 个纯透传命令不双包。
7. **零依赖原生 Promise `ReadResource`、微批隔离与 Write-Behind 串行**：不引入 `@tanstack/query-core`，`ReadResource.ts` 直接重写为 ~200–250 行零依赖原生 Promise L1 缓存（single-flight、`AbortController`、`staleTime`、冻结快照直接兼容未来 React ~15 行 `useReadResource` / `useSyncExternalStore`）；单 key 与批量查询统一只经 `Networks_Retry.requestWithRetry` 重试一次（零双重重试）；服务端禁 `foreach (id in ids.AsParallel()) { await ... }`（假并发）；前端 `backgroundRequestLimiter` 必放 `createBatchLoader` 之下且**超 `100` 拆块后按块独立 settle**；正交 `KeyedWriteBehindQueue` 必须按 `cacheKey` 合并串行且在同步写入期捕获 `userId`（防 IDB 乱序覆盖与跨号串写）；`ReadResource.getSnapshot` 严禁重排 LRU；`Manager` 经通用 `getResponseErrorCode(sData)` 零分配读 `errorCode`，严禁每包调 `sData.toJson()`；`domain-read-models-lifecycle.test.mjs` 断言从单一 manifest 派生。
8. **M1a Roslyn 一次性收口、直转纯 `Nmh` 与 `*Handlers.cs` 默认收敛**：M1a 用仓库外 Roslyn AST 脚本一次性解析 `NetRequestLimiter.cs` 与 280 个 `Nmh*.cs`（同时处理 `Utils.`/`GhGuest.` 并忽略注释），自动标注特性、剥离 995 段样板、**一步将不透传 `connectionId` 的纯 `Nmh` 处理器直转为最终 `Task<MsgXxx.Types.S>` + `RpcContext`（+ `[SyncOtherTabs]`）、默认按域收敛为 ~20 个 `[NetHandler]` `*Handlers.cs` 文件，并当场删除 `NetRequestLimiter.cs` 与旧 1 参数 `checkAndUpdateLimiter`**，自 M1a 起全部 280 个处理器统一走步骤 1–7（零跳过旁路）；改 `ProtoGenerator/index.ts` 先重编 `index.js` 再跑 `publish.bat` 并核 diff；PowerShell 5.1 用 `;` 不用 `&&`/`||`；`CommonProto.proto` 禁整读、`reserved` 仅数字；禁手改生成产物；临时脚本/测试放仓库外并用后删除；未要求时勿 stage/commit。
