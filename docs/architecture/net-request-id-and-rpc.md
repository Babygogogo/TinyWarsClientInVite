# TinyWars 混合传输（Kestrel HTTP/2 + 瘦 WebSocket 8B 帧头）与全链路 RPC 改造规格与里程碑蓝图

> **文档定位**：TinyWars 跨三仓实施 **Kestrel HTTP/2 公开只读/大包通道（`/api/public/*`）+ 8 字节对齐瘦 WebSocket 帧头 + 发送泵 `IBufferWriter<byte>` / Raw Deflate 下行零 LOH 压缩 + `IIncomingGrainCallFilter` / `Immutable<TS>` / 纯返回 `RpcGrainResult<TS>` 零传输污染 Orleans 边界 + 编译期 Roslyn `IIncrementalGenerator`（`Twgs.NetSourceGen`）+ 前端零依赖原生 Promise `ReadResource`（不引入 TanStack Query，工厂自动注册 + `fromLegacyAccessor` + `mutationEpoch` 摘除在途请求 + 移除小对象 IDB `pako` 重压）+ 守卫式三阶段 Push 管线（`_migratedPushMsgSet` + `onPushError`）+ 写超时状态对账 `onTimeoutSync` + Legacy Bridge** 的唯一权威规格与里程碑蓝图（**M0a–M9**，含 `M0a`、`M0b`、`M1a-1`、`M1a-2`、`M1b` 底座切片与 `M2–M8` 全栈垂直切片）。
> **背景与约束**：远期将接入 **React + Tailwind** 渲染非棋盘 UI（不做 URL 路由），Egret 仅保留战局棋盘与地图预览；施工期间不并行开发其他功能，**M0a（Kestrel 传输层）与 M0b（HTTP/2 公开只读/大包端点）均可独立先行上线验证；M1（M1a+M1b）前后端同步切 8B 帧头上线后，M2–M8 每个全栈垂直切片均可独立上线验证，M9 统一退场过渡层**。每里程碑独立可编译、可测、可运行；新会话结合根目录 `AGENTS.md` 与 `.agents/skills/`（`tinywars-proto-config-pipeline`、`tinywars-local-dev`）按章执行。
> **涉及仓库（同级于 `d:\Project\TinyWars\`）**：`TinyWarsExternals`（`CommonProto.proto`、`ProtoGenerator`、`ErrorCodeGenerator`）、`TinyWarsGameServerCs`（.NET 10 + Orleans 9.1.2 单进程 co-hosted Silo + 编译期分析器工程 `Twgs.NetSourceGen` + 永久 xUnit 工程 `Twgs.Tests`）、`TinyWarsClientInVite`（Vite 8 + TypeScript 6 ESM）。

---

## 1. 核心架构不变量（Non-Negotiable Invariants）

1. **混合传输分层：HTTP/2 承载公开只读/大包，瘦 WS 承载 Push 与强序写**：M0a 迁移至 Kestrel 后，M0b 直接开放 `/api/public/*`（HTTP/2 + `application/x-protobuf` + `br`/`gzip` 离主线程解压 + `Cache-Control: immutable` + `AbortSignal` `RST_STREAM` 取消），前置卸载地图、录像、公开用户信息、榜单基础统计等公开只读大包（实码已核实无每用户鉴权），消除单条 WS 队头阻塞与主线程解压卡顿；**WS 仅保留 Push 与连接鉴权/强因果序写操作**。前端通过 `HttpPublicClient.ts`（原生 `fetch()`，经 `Networks_Retry` 处理 `429 Retry-After`）在 M2/M6/M7/M8 分域切换，过渡期保留旧 WS 读处理器供回滚（见 4.4、5.1）。
2. **8 字节对齐帧头、Raw Deflate 下行与发送泵 `IBufferWriter<byte>` 零 LOH**：所有 WS 二进制帧统一为 `[uint32 requestId (4B LE)][uint16 msgCode (2B LE)][uint8 flags (1B)][uint8 reserved (1B)][C / S protobuf]`；`MessageContainer` 仅作 `msgCode` 字段号注册表，彻底退出线缆与服务端运行时；**仅服务端 → 客户端**对非公开 `> 4 KB` 且压缩后更小的载荷启用 **Raw Deflate**（`DeflateStream(CompressionLevel.Fastest)` + 前端既有 `pako.inflateRaw`，置 `FrameFlags.Compressed = 0x04`，因 WSS/TLS AEAD 已提供完整性校验而省去 Gzip 18B 头尾与 CRC32），上行置位一律拒收。**13 个缓存 Grain（20 处缓存）** 共享保存预编码原始 Protobuf `ReadOnlyMemory<byte>`（供 HTTP/2 直出）及预压缩 Raw Deflate `NetPacket`（供 WS 零每发送 CPU 发出）；**非缓存响应绝不在 Grain turn 内调 `msg.encode()`**（规避 `new byte[CalculateSize()]` 的 LOH 分配），而是通过 `SendPayload` 交由 `NetClientConnection` 发送泵用 `ArrayPool<byte>.Shared` + **`MessageExtensions.WriteTo(msg, IBufferWriter<byte>)`** 直接从偏移 `8` 处序列化并就地压缩（真零中间 `byte[]`、零 LOH、零二次拷贝、零阻塞 Grain）（见 3.1–3.2、4.1、4.3、5.1）。
3. **纯返回 Orleans 边界：`Immutable<TS>` + `NetPacket` + `RpcGrainResult<TS>` + `IIncomingGrainCallFilter`**：彻底废弃幽灵泛型 `TypedPacket<TS>`、`TypedReply<TS>`、`NetResponseMeta<TS>`、`[ModuleInitializer]` 以及 55 个 Mode C Grain 中的 `RpcReplyTarget` / `INetService` RPC 回包耦合（仅 `GrainUser` 保留 `tryAddUserConnection`/`kickConnections` 等会话生命周期调用）。Grain 终态统一为 **3 类纯返回签名**：① 非缓存读与单目标命令（~75%）返回 `Task<Immutable<MsgXxx.Types.S>>`（co-hosted Orleans 9 原生零深拷贝）；② 13 个缓存 Grain 返回 `Task<NetPacket>`；③ 多标签页同步写与多人/严格序写（~20%，~55 个）返回 `Task<RpcGrainResult<MsgXxx.Types.S>>`（`IRpcEmitResult`），携带 `Response`、`IsSuccess`（`ErrorCode == 0` 集中门控）、可选 `SyncOtherTabsUserId`、`Pushes`（以 `bool ExcludeRequesterConnection` 表达排除发起连接，Grain 彻底脱钩 `connectionId`）与可选 `AfterEmit`。由 ~25 行 **`RpcReplyGrainCallFilter : IIncomingGrainCallFilter`** 在单线程 Grain Turn 内先 `RequestContext.Remove` 再 `await context.Invoke()`，返回后严格有序发出（零上下文泄漏、零同端 `burst=2` 乱序、纯单测无依赖）（见 4.1–4.2）。
4. **编译期 Roslyn `IIncrementalGenerator`（`Twgs.NetSourceGen`）+ 机械 AST 去样板**：`ProtoGenerator` 服务端仅生成极简 `NetMsgCode.Generated.cs`（`public enum NetMsgCode : ushort` + `toNetPacket()`/`toPrecompressedPacket()`），不生成鉴权/派发代码，也不生成 `[ModuleInitializer]`/`NetProtocolMeta`；派发与校验全部下沉到零运行时依赖的编译期源生成器 **`Twgs.NetSourceGen`**（`netstandard2.0`、`EnforceExtendedAnalyzerRules=true`、`OutputItemType="Analyzer" ReferenceOutputAssembly="false"`），编译期扫描 `[NetHandler]` 生成静态 `O(1)` `HandlerMeta?[]` 表与直接 `switch (msgCode)` 派发（零反射、零装箱、零 `Delegate.CreateDelegate`），并在编译期报 **`TWNET001–TWNET006`** 错误。M1a-2 一次性 Roslyn AST 脚本仅做确定性机械去样板与域收敛，删除 `NetRequestLimiter.cs`（见 3.2、4.3）。
5. **单原子停机门控、字节预算背压、动态写超时、UTC 时钟与永久 `Twgs.Tests`**：M0a 迁至 Kestrel 原生 `WebSocket`（`ListenAnyIP`、RFC 6455 Ping/Pong `20s`/`15s`、`Program.cs` 严格按 **`Kestrel → UseOrleans → NetService`** 注册确保逆序停机时 Silo 晚于 `NetService`、`long _gateState` 单原子停机门控、`PeriodicTimer`、`Timer.getCurrentTimestamp()` 直读 UTC）；发送泵同时受 `BoundedChannel(512)` 与 **`long _queuedBytes` 16 MB 字节预算**双重约束（超限立即 `abort()`，防慢连接 OOM），单次 `ws.SendAsync` 使用**按包体缩放的动态写超时**（`15s + bytes / 32_768`，上限 `60s`，防弱网误杀合法大包）；建立永久 xUnit 测试工程 `Twgs.Tests`（见 4.3–4.4）。
6. **前端纯净传输层、丢弃迟到回包 + `onTimeoutSync` 权威对账与 DEV 可观测性**：`Networks_Manager` 对 `LegacyEventSink` 与任何业务消息名零依赖（移除 `0001` 与 `MsgMpwCommonHandleBoot` 全局 Toast 硬编码，仅 M1–M8 对 `requestId === 0` 限流 `SystemError` 暂静音）；提供 `onAnyPush` 单一钩子；零分配 `getResponseErrorCode(sData)`；WS 下行使用同步 **`pako.inflateRaw`**（严禁异步 `DecompressionStream` 破坏 FIFO）；分层超时（读 `15s` / 写 `30s` / 大包写 `60s`）+ 写超时短心跳探活，**超时回包一律零解码丢弃**（防 ABA 脏写），并由 `RpcCallOptions.onTimeoutSync` 在连接仍 `OPEN` 时主动触发权威状态对账（`SyncWar` 或目标 `ReadResource.invalidate(..., { refetch: true })`），根除 Tab 1 超时而 Tab 2 收到 Push 导致的永久分叉；`dispatchDecoded` 先删 `_pendingRequests` 再同步提交；DEV 分支内置 `window.__TW_NET_INSPECTOR__`（见 5.1、5.4）。
7. **不引入 TanStack Query：零依赖原生 Promise `ReadResource` + 工厂自动注册 + 批量 L2 去小对象重压**：坚持 ~250 行零依赖 `ReadResource.ts`（兼容重度同步 Push、版本化 IDB、容量 LRU 与大量非 React 命令式调用，未来 React 仅需 ~15 行 `useReadResource` / `useSyncExternalStore`）。**不复制千行 `LegacyReadResource.ts`**，改用 ~20 行 `fromLegacyAccessor(accessor)` 适配器过渡（M9 删除）；工厂强制接收 `id` 与 `scope: "public" | "user"` 自动登记生命周期，收口 83 处手工 `DomainReadModelRegistry` 注册；`mutationEpoch` 递增时**同步摘除 `_inFlightMap` 中的旧在途任务并 `abort()`**（`setData` 同时用最新 Push 数据 resolve 旧等待者），阻断 `force: "coalesce"` 搭上过期班车；`IndexedDbAccessor.ts` 新增 `Store1.setMany` 并禁用大 Blob `Store1/Store2._cache` 无界强引用缓存；**去掉小对象 IDB Store 的 `pako` 二次重压**（LevelDB 自带 Snappy，避免冷启动 800 次主线程 `pako.deflate`）并在 M2 递增 `LocalData_Utils.getNewDatabaseVersion()`（`9 → 10`）；公开大目录保留单事务 `getAllDataDict()` + diff + `<= 100` 批量 RPC/HTTP + `setMany`（见 5.3）。
8. **守卫式三阶段统一 Push 管线与全错误解封 Legacy Bridge**：废除全局异步提交尾链队列；领域 Model 在 `init()` 单点调 `registerCommitter` / `registerPushRoute` / `onPushEffect` / `onPushError`；`Networks_Rpc` 通过单一 `onAnyPush` 驱动三阶段 Push 管线，**但 M1b–M8 严格受 `_migratedPushMsgSet` 门控**（杜绝未迁移域提前且双次派发），且 **Phase 1/2 之前必检查 `getResponseErrorCode(data) === 0`**（非零错误码仅走 `onPushError`，防止 `MsgRlwLevelClearValidated` 等失败纯推送被误当成功事件派发）；`SyncApply<K, R>` + ESLint `no-misused-promises` 双重封死 `async apply`；`LegacyEventSink.emitCommitted` 独立 `try/catch` 隔离；~79 个纯无状态透传命令不双包，`LegacyCommandBridge.ts` 内置 7 项 `LEGACY_EVENT_NAME_OVERRIDES` 且 `legacyModelCommand` 在任意 `NetworkRequestError` 下派发 `failedEvent`（见 5.4–5.6）。

---

## 2. 跨端通信架构图

```mermaid
flowchart LR
    subgraph Client["TinyWarsClientInVite (TS 6 + Vite 8)"]
        direction TB
        ReactOrApp["React / AppCore\n(async/await + try/catch;\nscoped ESLint no-floating-promises\n+ no-misused-promises;\ndirect call for pass-through)"]
        LegacyPanel["Legacy Egret Panels\n(0 edits across 123 files)"]
        LegacyBridge["LegacyCommandBridge + 25 Thin Facades\n(internalLegacy.ts;\nLEGACY_EVENT_NAME_OVERRIDES x7;\nowns 3 Msg*Failed on any NetworkRequestError)"]
        Model["Domain *Model / *Provider + *Commands.ts\n(stateful/domain-logic only;\nsync applyMsgXxx + mutationEpoch;\ndecoupled async onPushEffect)"]
        Rpc["Networks_Rpc\n(strict Empty/NonEmpty payload;\n_migratedPushMsgSet gate M1b-M8;\nerrorCode==0 guard + onPushError;\n3-phase Push pipeline;\nonTimeoutSync reconciliation)"]
        EventSink["Networks_LegacyEventSink\n(internal.ts; try/catch isolated)"]
        RpcRes["Networks_RpcReadResource\n(createBatchLoader 0ms microtask\n+ bulk getAllDataDict/setMany;\nHttpPublicClient or WS RPC;\nper-chunk settle; single retry)"]
        ReadRes["Native Promise ReadResource.ts (79)\n(no TanStack; 0-dep; factory auto-register;\nfromLegacyAccessor ~20 lines;\nmutationEpoch detaches in-flight; hydrate;\nbounded L1 LRU; KeyedWriteBehindQueue;\nraw Protobuf small IDB stores)"]
        Retry["Networks_Retry\n(0000/0001/0005/429 policy;\nmaxAutoRetryWaitMs fail-fast;\nper-attempt limiter = 16)"]
        HttpPub["HttpPublicClient.ts (M0b+)\n(native fetch + AbortSignal RST_STREAM;\noff-main-thread br/gzip; HTTP cache;\nDevTools observability)"]
        NM["Networks_Manager + NetProtocolMap\n+ WebsocketConnection\n(thin WS; sync pako.inflateRaw; onAnyPush;\n0 toJson/business; 15/30/60s probe;\ndrop expired reqId; M1-M8 reqId=0 silence;\nforceReconnect; DEV __TW_NET_INSPECTOR__)"]
        ReactOrApp --> Model
        ReactOrApp -->|"pass-through"| Rpc
        LegacyPanel -->|"reqXxx() unchanged"| LegacyBridge
        LegacyBridge -->|"legacyModelCommand / load"| Model
        LegacyBridge -->|"pass-through"| Rpc
        LegacyBridge -.->|"registers sink"| EventSink
        Model --> Rpc
        Model --> RpcRes
        Rpc --> EventSink
        Rpc -->|"request(onResponseCommit) / onAnyPush"| NM
        RpcRes --> EventSink
        RpcRes --> ReadRes
        RpcRes --> Retry
        RpcRes -->|"public reads (M2/M6/M7/M8)"| HttpPub
        Model --> Retry
        Retry -->|"WS RPC"| NM
        Retry -->|"HTTP/2 public read"| HttpPub
    end

    subgraph Server["TinyWarsGameServerCs (.NET 10 + Orleans 9 + Kestrel + Twgs.Tests)"]
        direction TB
        PublicHttp["Kestrel HTTP/2 /api/public/* (M0b)\n(CORS allowlist + AddRateLimiter 429\n+ Brotli/Gzip + Replay LRU/single-flight\n+ v==currentModifiedTime immutable guard;\nGET /health)"]
        WS["NetService.HandleWebSocketAsync\n(1. long _gateState TryEnter  2. len < 8\n3. Parse 8B LE  4. Dup 0003 & MaxInFlight 0005\n5. Strict Flags matrix & reqId==0  6. LimiterState\n7. Auth / ForbidGuest / OneWay 15s  8. Parse C\n9. Enter in-flight  10. RequestContext + Dispatch)"]
        SrcGen["Twgs.NetSourceGen (compile-time)\nRoslyn IIncrementalGenerator\n(netstandard2.0 analyzer, 0 runtime deps;\nstatic HandlerMeta?[] + switch(msgCode);\nTWNET001-TWNET006 diagnostics)"]
        Filter["RpcReplyGrainCallFilter\n(IIncomingGrainCallFilter in Grain turn;\nRequestContext.Remove BEFORE Invoke;\nreply -> ErrorCode==0 syncOtherTabs\n-> pushes -> AfterEmit)"]
        Grains["~20 *Handlers.cs + 37 Grains\n(0 RpcReplyTarget/INetService reply in Grains;\n~75% Immutable(TS) non-cached;\n13 cached NetPacket; ~20% RpcGrainResult(TS);\nInbound Immutable(T); 34 War Executors M6)"]
        Reply["INetService.reply / push-only\n(O(1) MsgCode check; reqId==0 -> Push;\nResponse before Push; returns bool;\nconcurrent closeGracefully)"]
        Pump["NetClientConnection\n(native WebSocket; _closeState 4-state;\nBoundedChannel(512) + _queuedBytes 16MB -> abort;\nsize-scaled write timeout 15s..60s;\nArrayPool + WriteTo(IBufferWriter) at [8..]\n+ Raw Deflate >4KB; zero LOH)"]
        Cache[("13 Grains / 20 Caches\nRaw Protobuf ReadOnlyMemory\n+ Precompressed Raw Deflate NetPacket")]
        WS --> SrcGen --> Grains
        Grains -.->|"in-turn emit via Filter"| Filter
        Filter --> Reply
        Grains -->|"direct Immutable(TS) / NetPacket"| Reply
        Reply --> Pump
        WS -->|"SystemError / guard fallback"| Pump
        Cache --> Grains
        Cache --> PublicHttp
        PublicHttp -->|"single SQL / Grain"| Grains
    end

    HttpPub <-->|"HTTP/2 + application/x-protobuf\n(br/gzip; Cache-Control: immutable)"| PublicHttp
    NM <-->|"Thin WS binary 8B frame (Raw Deflate >4KB downlink)\n[4B requestId][2B msgCode][1B flags][1B reserved][C / S protobuf]"| WS
    Pump -->|"Response / SystemError: reqId + flags\nPush: reqId=0 + FrameKind.Push"| NM
```

---

## 3. 传输帧头、Proto、代码生成与错误码规范

### 3.1 WebSocket 8 字节对齐二进制帧协议规范

所有 WebSocket 二进制帧（上行与下行）统一采用 8 字节小端对齐帧头：

| 字节偏移 | 长度 | 编码 | 含义 |
| :---: | :---: | :--- | :--- |
| `0..3` | 4 字节 | `uint32` LE | `requestId`：`0` = 服务端 Push（及过渡期旧 `send()`）；`1..0xFFFFFFFF` = 客户端 RPC（全局单调自增，回绕跳过 `0`，严禁重连/销毁时重置） |
| `4..5` | 2 字节 | `uint16` LE | `msgCode`：`MessageContainer` 字段号（当前最大 `584`，上限 `65535`） |
| `6` | 1 字节 | `uint8` | `flags`（见下表） |
| `7` | 1 字节 | `uint8` | `reserved`：恒置 `0`（预留协议版本/扩展槽） |
| `8..N-1` | `N - 8` 字节 | Protobuf（下行可 Raw Deflate） | 上行 = 裸 `MsgXxx.C`；下行 = `MsgXxx.S` 或 `MsgCommonError.S` |

`FrameFlags` 位定义（`byte`）：
- **Bits `0..1`（`FrameKind = flags & 0x03`）**：`0 = Push`（`requestId == 0`，及过渡期旧 `send()`）；`1 = Request`（`requestId > 0`）；`2 = Response`（`requestId > 0`）；`3 = SystemError`（`msgCode = 2` 即 `MsgCommonError`，可带 `requestId > 0` 或 `0`）。
- **Bit `2`（`0x04 = Compressed`，仅下行有效，算法为 Raw Deflate）**：
  - **为什么选用 Raw Deflate 而非 Gzip**：WSS/TLS AEAD 已提供强于 CRC32 的帧完整性校验，直接一步到位采用 `DeflateStream(CompressionLevel.Fastest)` + 前端既有 `pako.inflateRaw`，省去 18 字节 Gzip 头尾与 CRC32 计算。
  - **服务端 → 客户端**：
    - **13 个缓存 Grain（20 处缓存）**：构建缓存时同时保留原始 Protobuf `ReadOnlyMemory<byte>`（供 HTTP/2 `/api/public/*` 复用）与 `toPrecompressedPacket()` 生成的 `NetPacket`（对 `rawBytes.Length > 4096` 做一次 Raw Deflate，仅当更小时置 `IsCompressed = true`，零每发送 CPU）。
    - **非缓存响应（如 `MsgMpwCommonContinueWar`、`MsgSpmGetWarSaveSlotFullData`、`MsgMeGetMapData`）**：**不在 Grain turn 内编码**，直接以 `SendPayload.Message(msgCode, IMessage)` 进入发送泵；发送泵使用 `ArrayPool<byte>.Shared` + `MessageExtensions.WriteTo(msg, IBufferWriter<byte>)` 直接向 `[8..]` 写入 Protobuf，若 `rawLen > 4096` 则压缩写入另一块池化缓冲，更小则置 `0x04` 单次 `SendAsync` 发出（真零中间 `byte[]`、零 LOH、零二次拷贝）。
  - **客户端 → 服务端**：禁用压缩位（防 zip-bomb DoS），服务端收到置位立即回 `SystemError(requestId, 0004)`。
- **Bits `3..7`**：恒置 `0`。
- **帧长守卫**：前后端收到 `< 8` 字节二进制帧直接丢弃（记 Debug/Warn，不抛异常）。

### 3.2 `CommonProto.proto` 与 `ProtoGenerator/index.ts` 改动（M1a-1）

文件：`../TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`（edition `2024`，**禁整文件读**；`reserved` 仅允许数字）。保持 `NetMessage.MessageContainer` 原样仅作 `msgCode` 注册表，仅 **4 处精准改动**：
1. **`NetMessage.MsgUserGetPublicInfoArray.S`（约 L4686–4689）**：新增 `repeated User.UserPublicInfo userPublicInfoArray = 3;`。
2. **退役死协议 `MsgGmDeleteSpmAllScoreAndReplay`（L4302、L7739–7749）**：`487` 改为 `reserved 487;` 并删除 message 定义；前端同步删除 `UserGameManagementPanel._btnDeleteAllSpmRank`（L74）、`GmProxy` 与 `Mapping.ts` 对应项（后端 `NetRequestLimiter.cs` 死项于 M1a-2 整文件删除）。
3. **`Map.NormalMapBriefData`（约 L860–875）**：新增无 `[default = false]` 的 `bool hasMrwFogRule = 12;` 与 `bool hasMrwNonFogRule = 13;`（借 edition `2024` 显式存在性识别旧 IDB 缓存，消除冷缓存排位筛选 `RawData` 风暴）。
4. **`NetMessage.MsgCommonError.S`（约 L4409–4415）**：新增无默认值的 `uint32 retryAfterMs = 2;`。

扩展 `../TinyWarsExternals/utils/ProtoGenerator/index.ts`（**须先 `tsc -p tsconfig.json` 重编 `index.js` 再跑 `publish.bat`**）：
1. **前端 `ViteClientSchemaGenerator` 跳过死外壳 + `generateFilesForNetProtocolMap()`**：
   - 跳过并清理 `MessageContainer.ts` 与 292 个外层 `Msg*.ts`（约 1.9 MB），仅保留 `MsgXxx/C.ts`、`MsgXxx/S.ts`。
   - 生成扁平 `../../../TinyWarsClientInVite/src/networks/NetProtocolMap.ts`（零 `../internal.ts` 导入；于 `src/internal.ts` 导出为 `Networks_NetProtocolMap`，位于 `Networks_Manager` 之前）：
     - `NetRequestMap`（剔除 10 个无 `C` 纯推送）、`NetResponseMap`、`DecodedNetResponse`（`sData` 恒非空）；
     - 严格区分空请求与有参请求：`EmptyRequestMsgName`、`NonEmptyRequestMsgName` 与运行时 `EMPTY_REQUEST_MSG_SET` / `isEmptyRequestMsg(msgName)`；
     - `encodeRequestPayload`（兼容 `C` 实例与 `CJson`）与 `decodeResponsePayload(msgCode, body)`；
     - 零分配通用 `getResponseErrorCode(sData)`：`(sData as { getErrorCode?: () => number | null | undefined }).getErrorCode?.() ?? 0`。
2. **服务端跳过并清理 `MessageContainerAccessor.cs`**（删除 3,788 行死代码）。
3. **服务端极简 `generateFilesForServerNetMsgCode()`** -> `../../../TinyWarsGameServerCs/Twgs.Common/src/Proto/NetMsgCode.Generated.cs`：
   - **仅生成** `public enum NetMsgCode : ushort`（292 个消息号常量）及 `s.toNetPacket()` / `s.toPrecompressedPacket()` 扩展方法（内部调用 `NetPacketCompression.packRawDeflate`）；
   - **不再生成** `TypedPacket<TS>`、`toTypedPacket()`、`NetResponseMeta<TS>`、`[ModuleInitializer]` 或 `NetProtocolMeta`——派发与校验全部交由 C# 编译期源生成器 `Twgs.NetSourceGen` 完成（见 4.3）。

> **生成校验**：`publish.bat` 中间步骤失败仍可能返回退出码 `0`，务必核查完整日志与 diff，并将新增生成文件列入 `AGENTS.md` 禁手改清单。

### 3.3 `ErrorCodeGenerator` 新增错误码（M1a-1）

在 `../TinyWarsExternals/utils/ErrorCodeGenerator/src/SrcServerErrorCode.ts` **末尾追加**后跑 `publish.bat`：
```ts
    NetService_OnWebSocketReceived_0000, // 客户端上行 requestId 为 0 / 缺失（M9 强校验拒收）
    NetService_OnWebSocketReceived_0001, // handler 执行期发生未捕获异常兜底
    NetService_OnWebSocketReceived_0002, // 防御性兜底：异常返回空包或 msgCode 与请求不匹配
    NetService_OnWebSocketReceived_0003, // 同一连接存在并发重复的在途 requestId（以 requestId=0 / SystemError 拒收）
    NetService_OnWebSocketReceived_0004, // 未知 msgCode / 无 C 纯推送 / C 反序列化失败 / 超大帧 / 非法 FrameFlags（含上行 Compressed）
    NetService_OnWebSocketReceived_0005, // 单连接在途并发 RPC 数量达到上限（MaxInFlightRequests）
```

---

## 4. 后端架构与实现规范（`TinyWarsGameServerCs`）

**现状基准（实码核实）**：全仓共 **280 个 `Nmh*.cs`**（59 个纯 `Nmh`、221 个向 Grain 透传 `connectionId`）、37 个 Grain 类文件、`Twgs.Grains.Interfaces` 对 `CommonProto` **0 引用**（235 处 `connectionId` 接口引用，0 个 `[Reentrant]` Grain）、171 处 `checkIsGuestUserId` 匹配（含 4 处注释，有效约 167 处）。

**推进策略**：`M0a` 迁 Kestrel、修 `HostedService` 顺序 / `_queuedBytes` 背压 / 动态写超时 / `Timer.cs` UTC 并建 `Twgs.Tests`（**可独立上线**） → `M0b` 开放 Kestrel HTTP/2 `/api/public/*` 公开只读/大包端点（**可独立上线**） → `M1a-1` 切 8B 帧头 + Raw Deflate + `IBufferWriter<byte>` 发送泵 + `Immutable<TS>`/`RpcGrainResult<TS>`/`RpcReplyGrainCallFilter` + Silo 集成验证 → `M1a-2` 上 `Twgs.NetSourceGen` 编译期源生成器 + 10 步统一入口 + 确定性机械 AST 去样板并删 `NetRequestLimiter.cs` → `M2–M8` 按域一次性重构为纯返回 Grain 并分域切换公开读到 `HttpPublicClient` → `M9` 开 `StrictRequireRequestId` 并退场过渡层。

### 4.1 `Immutable<TS>`、`SendPayload`、`RpcGrainResult<TS>` 与 `RpcReplyGrainCallFilter`

1. **`Twgs.Common/src/Net/NetPacket.cs`**：
   ```csharp
   using System.Buffers;
   using System.Collections.Immutable;
   using System.IO.Compression;
   using Google.Protobuf;
   using Orleans;
   using Orleans.Concurrency;
   using Twgs.Common.Proto;

   namespace Twgs.Common.Net;

   /// <summary>无类型预编码传输包（Push、广播、13 个缓存 Grain 复用；含可选 Raw Deflate 标记）。</summary>
   [Immutable]
   [GenerateSerializer]
   public readonly record struct NetPacket(
       [property: Id(0)] ushort               MsgCode,
       [property: Id(1)] ReadOnlyMemory<byte> Payload,
       [property: Id(2)] bool                 IsCompressed = false
   ) {
       public bool isEmpty => this.MsgCode == 0;
   }

   /// <summary>
   /// 发送泵统一载荷（进程内，不跨 Orleans）：
   /// 预编码缓存包直接写出；非缓存响应直接携带 IMessage，由发送泵用 ArrayPool + WriteTo(IBufferWriter) 零 LOH 写出并按需 Raw Deflate。
   /// </summary>
   public readonly struct SendPayload {
       public ushort   MsgCode      { get; }
       public NetPacket Packet      { get; }
       public IMessage? Message     { get; }
       public bool     IsPreEncoded => this.Message is null;

       private SendPayload(ushort msgCode, NetPacket packet, IMessage? message) {
           this.MsgCode = msgCode;
           this.Packet  = packet;
           this.Message = message;
       }

       public static SendPayload fromPacket(NetPacket packet) => new(packet.MsgCode, packet, null);
       public static SendPayload fromMessage(ushort msgCode, IMessage message) => new(msgCode, default, message);
   }

   /// <summary>非泛型显式 RPC 回包目标（仅在 Handler 与 RpcReplyGrainCallFilter 间经 RequestContext 传递，绝不传入 Grain 方法签名）。</summary>
   [Immutable]
   [GenerateSerializer]
   public readonly record struct RpcReplyTarget(
       [property: Id(0)] string ConnectionId,
       [property: Id(1)] uint   RequestId,
       [property: Id(2)] ushort ExpectedMsgCode
   );

   /// <summary>纯领域推送指令：Grain 不持有 connectionId，仅用 ExcludeRequesterConnection 表达排除发起连接。</summary>
   [Immutable]
   [GenerateSerializer]
   public readonly record struct PushInstruction(
       [property: Id(0)] int?                         TargetUserId,
       [property: Id(1)] ImmutableArray<int>          TargetUserIds,
       [property: Id(2)] bool                         BroadcastAll,
       [property: Id(3)] bool                         BroadcastUsersOnly,
       [property: Id(4)] NetPacket                    Packet,
       [property: Id(5)] bool                         ExcludeRequesterConnection = false
   );

   /// <summary>供 RpcReplyGrainCallFilter 在 Grain Turn 内统一有序发包的非泛型接口。</summary>
   public interface IRpcEmitResult {
       SendPayload                      ResponsePayload     { get; }
       bool                             IsSuccess           { get; }
       int?                             SyncOtherTabsUserId { get; }
       ImmutableArray<PushInstruction>  Pushes              { get; }
       Action?                          AfterEmit           { get; }
   }

   /// <summary>
   /// 多标签页同步写与多人/严格序写（~20%，~55 个）的纯返回包装对象。
   /// Grain 方法零 INetService / RpcReplyTarget 依赖，直接单测返回值；Filter 在 Turn 内保证 reply → syncOtherTabs → pushes → AfterEmit 严格顺序。
   /// </summary>
   [Immutable]
   public sealed class RpcGrainResult<TS> : IRpcEmitResult where TS : IMessage<TS> {
       public ushort                          MsgCode             { get; }
       public Immutable<TS>                   Response            { get; }
       public bool                            IsSuccess           { get; }
       public int?                            SyncOtherTabsUserId { get; }
       public ImmutableArray<PushInstruction> Pushes              { get; }
       public Action?                         AfterEmit           { get; }

       public SendPayload ResponsePayload => SendPayload.fromMessage(this.MsgCode, this.Response.Value);

       public RpcGrainResult(
           ushort                          msgCode,
           TS                              response,
           bool                            isSuccess,
           int?                            syncOtherTabsUserId = null,
           ImmutableArray<PushInstruction> pushes              = default,
           Action?                         afterEmit           = null
       ) {
           this.MsgCode             = msgCode;
           this.Response            = response.AsImmutable();
           this.IsSuccess           = isSuccess;
           this.SyncOtherTabsUserId = isSuccess ? syncOtherTabsUserId : null;
           this.Pushes              = pushes;
           this.AfterEmit           = afterEmit;
       }
   }

   public static class NetPacketCompression {
       public const int CompressThresholdBytes = 4096;

       /// <summary>
       /// 仅用于 13 个缓存 Grain（20 处缓存）预压缩一次（Raw Deflate，零每发送 CPU）。
       /// 若压缩后更小则返回 IsCompressed=true，否则保留原 rawBytes；同时保留原始 ReadOnlyMemory 供 HTTP/2 直出。
       /// </summary>
       public static NetPacket packPrecompressedRawDeflate(ushort msgCode, ReadOnlyMemory<byte> rawBytes) {
           if (rawBytes.Length <= CompressThresholdBytes) {
               return new NetPacket(msgCode, rawBytes, false);
           }
           var rented = ArrayPool<byte>.Shared.Rent(rawBytes.Length);
           try {
               using var ms = new MemoryStream(rented, 0, rawBytes.Length, writable: true, publiclyVisible: true);
               using (var deflate = new DeflateStream(ms, CompressionLevel.Fastest, leaveOpen: true)) {
                   deflate.Write(rawBytes.Span);
               }
               return ms.Position < rawBytes.Length
                   ? new NetPacket(msgCode, rented.AsSpan(0, (int)ms.Position).ToArray(), true)
                   : new NetPacket(msgCode, rawBytes, false);
           } catch (NotSupportedException) {
               return new NetPacket(msgCode, rawBytes, false);
           } finally {
               ArrayPool<byte>.Shared.Return(rented);
           }
       }
   }
   ```
   - **Protobuf 序列化器与 `Immutable<T>` 边界**：引入官方 `Microsoft.Orleans.Serialization.Protobuf 9.1.2`（`builder.Services.AddSerializer(sb => sb.AddProtobufSerializer())`）。单进程 co-hosted Orleans 9 对 `Immutable<T>`（`res.AsImmutable()`）原生跳过 `DeepCopier`，因此**入参大对象**（如 `Immutable<WoContainer>`、`Immutable<MsgMcrCreateRoom.Types.C>`、`SpmSave`/`MeMapData`/`RlwSave`）与**全部非缓存读/单目标出参（~75%）**均实现零 `Clone()`、零编译期闭泛型膨胀、零出参预编码 LOH。极少数把 Grain 内部可变子字段直接塞进响应的接口，只需对该子字段 `.Clone()` 或返回预编码 `NetPacket`。
   - **`RpcReplyGrainCallFilter : IIncomingGrainCallFilter`（~25–30 行，注册于 `builder.Host.UseOrleans(silo => silo.AddIncomingGrainCallFilter<RpcReplyGrainCallFilter>())`）**：
     ```csharp
     public sealed class RpcReplyGrainCallFilter(INetService netService) : IIncomingGrainCallFilter {
         public const string ReplyTargetKey = "tw.rpc.replyTarget";

         public async Task Invoke(IIncomingGrainCallContext context) {
             var targetObj = RequestContext.Get(ReplyTargetKey);
             if (targetObj is RpcReplyTarget target) {
                 // 必须在 await context.Invoke() 之前移除，数学上杜绝嵌套 Grain 调用或 fire-and-forget 泄漏上下文！
                 RequestContext.Remove(ReplyTargetKey);
                 await context.Invoke(); // 不加 ConfigureAwait(false)，恢复仍在同一 Grain Turn 锁内

                 if (context.Result is IRpcEmitResult emit) {
                     netService.reply(target, emit.ResponsePayload);
                     // 仅当 IsSuccess (ErrorCode == 0) 时集中推送其他标签页，杜绝人为在错误分支漏判
                     if (emit.IsSuccess && emit.SyncOtherTabsUserId is int uid && emit.ResponsePayload.IsPreEncoded) {
                         netService.push(uid, emit.ResponsePayload.Packet, excludeConnectionId: target.ConnectionId);
                     } else if (emit.IsSuccess && emit.SyncOtherTabsUserId is int uid2 && emit.ResponsePayload.Message is IMessage msg) {
                         netService.push(uid2, SendPayload.fromMessage(emit.ResponsePayload.MsgCode, msg), excludeConnectionId: target.ConnectionId);
                     }
                     if (!emit.Pushes.IsDefaultOrEmpty) {
                         foreach (var push in emit.Pushes) {
                             var exclude = push.ExcludeRequesterConnection ? target.ConnectionId : null;
                             if (push.BroadcastAll) {
                                 netService.pushBroadcast(push.Packet, usersOnly: push.BroadcastUsersOnly, excludeConnectionId: exclude);
                             } else if (!push.TargetUserIds.IsDefaultOrEmpty) {
                                 netService.push(push.TargetUserIds, push.Packet, excludeConnectionId: exclude);
                             } else if (push.TargetUserId is int targetUid) {
                                 netService.push(targetUid, push.Packet, excludeConnectionId: exclude);
                             }
                         }
                     }
                     emit.AfterEmit?.Invoke();
                 }
                 return;
             }

             await context.Invoke();
         }
     }
     ```
     > **关键约束**：`RpcReplyGrainCallFilter` 对 `push(uid, SendPayload)` 的非预编码载荷，由 `NetService.push` 仅在确实有接收连接时交发送泵用 `ArrayPool` + `WriteTo(IBufferWriter<byte>)` 序列化或共享编码一次，**严禁在 Grain turn 内调用 `msg.encode()`**。若 `context.Invoke()` 抛异常，Filter 直接冒泡，不发出任何包，由 Handler 兜底回 `0001`。当单测直接调 Grain（`target == null`）时，Filter 完全透明。
2. **`Twgs.MainServer/src/Net/RpcContext.cs`**：封装 `INetService`、`IClusterClient`、`RpcReplyTarget Target`、`ConnectionId`、`RequestId`、可空 `int? RequesterUserId`，提供 `getRequiredUserId()`、`setReplyTarget()`（写 `RequestContext.Set(ReplyTargetKey, this.Target)`）、`reply(SendPayload)`、`reply(NetPacket)` 与 `reply(ushort, IMessage)`。
3. **正交 `INetService`（M1a-1 引入，过渡期保留旧 `send(...)`，M9 删除）**：
   - **Push-only**（恒发 `requestId = 0, FrameKind.Push`）：`push(in ConnectionIdType, NetPacket/SendPayload)`、`push(int userId, NetPacket/SendPayload, excludeConnectionId?)`、`push(in IEnumerable<int>, NetPacket, excludeConnectionId?)`、`pushBroadcast(NetPacket, bool usersOnly, excludeConnectionId?)` 及 `pushAsync(..., Task<NetPacket>, ILogger)`。
   - **显式有序 Reply**：`bool reply(in RpcReplyTarget target, SendPayload payload)`（含 `NetPacket` 重载）。先做 `O(1)` 校验 `payload.MsgCode == target.ExpectedMsgCode`：
     - **`target.RequestId > 0`**：原子调 `connection.tryMarkReplied(target.RequestId)` 后立即以 `FrameKind.Response` 入队 `_sendChannel`（已回包或已关连静默返 `false`）；
     - **`target.RequestId == 0`（M1–M8 旧 `send()` 过渡路径）**：**跳过 `tryMarkReplied(0)`**，直接以 `FrameKind.Push` 入队 `_sendChannel`（防止旧请求命中已迁移处理器时被静默丢包）。

### 4.2 终态三类纯返回 Grain 契约与 34 个战局执行器

全部 280 个处理器与 37 个 Grain 终态彻底脱钩 `connectionId`、`RpcReplyTarget` 与 `INetService` 回包调用（`GrainUser` 仅保留 `tryAddUserConnection`/`kickConnections` 等会话生命周期方法）：

- **第一类 · 非缓存读与单目标命令（~75%）**：
  - Grain 返回 `Task<Immutable<MsgXxx.Types.S>>`（`res.AsImmutable()`）；Handler 调用 `ctx.reply(msgCode, imm.Value)` 直接交发送泵零 LOH 写出。
- **第二类 · 13 个预编码缓存 Grain（20 处缓存）**：
  - Grain 内部同时维护原始 `ReadOnlyMemory<byte>`（供 HTTP/2 `/api/public/*` 复用）与预压缩 Raw Deflate `NetPacket`（`NetPacketCompression.packPrecompressedRawDeflate`）；WS 读接口返回 `Task<NetPacket>`，Handler 调用 `ctx.reply(packet)`。
- **第三类 · 多标签页同步写与多人/严格序写（~20%，~55 个，含原 `[SyncOtherTabs]`、房间、聊天、`GrainAutoTourney`、`GrainMpwWar`）**：
  - Grain 返回 `Task<RpcGrainResult<MsgXxx.Types.S>>`；Handler 调用 `ctx.setReplyTarget()` 后 `await grain.exeXxx(...)`，由 `RpcReplyGrainCallFilter` 在 **Grain Turn 锁内**原子完成 `reply → (IsSuccess ? syncOtherTabs) → pushes → AfterEmit`。
  - **原 `[SyncOtherTabs]`（~25 个）**：如 `NmhUserSetNickname` 下沉为 `GrainUser.exeUserSetNickname(string nickname)` 返回 `Task<RpcGrainResult<MsgUserSetNickname.Types.S>>`（成功时传 `isSuccess: true, syncOtherTabsUserId: this._userId`，失败分支 `isSuccess: false`），Filter 集中断言 `IsSuccess` 后推其他标签页——**同端 `burst=2` 连点与跨标签页乱序概率从极低降为数学上 `0`**。
  - **登录例外（不走 Filter 多端广播）**：`GrainUser.exeUserLogin` / `exeUserSilentLogin` 直接返回携带 `Immutable<MsgUserLogin/SilentLogin.Types.S>` 与登录态的结果对象，由 `UserHandlers` 先 `ctx.reply` 再发 9 条登录初始化推送。

**34 个战局操作执行器（`Common.postProcessMpwWarOperation`，M6）**：
- `MessageCreator` 返回 `MsgMpwExecuteWarOperation.Types.S`；删除 `Executor.sendResponseForError`（错误直接返回带 `WarId` 的失败 `RpcGrainResult<MsgMpwExecuteWarOperation.Types.S>`，顺带修复 Bug #4）。
- `GrainMpwWar.exeMpwExecuteWarOperation(int requesterUserId, Immutable<WoContainer> actionContainer)` 返回 `Task<RpcGrainResult<MsgMpwExecuteWarOperation.Types.S>>`（彻底去掉 `string connectionId`！）。
- `postProcessMpwWarOperation` 不再落库前直调 `netService.push`，返回 `(HalfwayActions, RequesterReply, PlayerPushes)`（`PlayerPushes` 使用 `ExcludeRequesterConnection: true` 排除发起连接，迷雾视角 `requesterReply` 即使离线也生成）。
- 执行顺序由 `RpcReplyGrainCallFilter` 严格锁定为 4 步：1. Grain 内 MySQL 落库后返回 `RpcGrainResult` → 2. Filter 调 `reply(target, requesterReply)` → 3. Filter 遍历 `Pushes` 推其余标签页/玩家 → 4. Filter 调 `AfterEmit: () => _ = this.AsReference<IGrainMpwWar>().checkAndHandleAutoActionRecursively()`（此时 `RequestContext` 已被清除，Op N+1 绝不抢跑）。

### 4.3 `Twgs.NetSourceGen`（编译期源生成器）、M1a-2 机械脚本与 `NetClientConnection`

1. **新增编译期 Roslyn 源生成器工程 `Twgs.NetSourceGen`**（替换原运行时反射 `NetHandlerRegistry` 与 `Delegate.CreateDelegate`）：
   - **关键工程配置**：`<TargetFramework>netstandard2.0</TargetFramework>`、`<EnforceExtendedAnalyzerRules>true</EnforceExtendedAnalyzerRules>`、`<IsRoslynComponent>true</IsRoslynComponent>`；引用 `Microsoft.CodeAnalysis.CSharp`（仅 `PrivateAssets="all"` 编译期）；`Twgs.MainServer.csproj` 通过 `<ProjectReference Include="..\Twgs.NetSourceGen\Twgs.NetSourceGen.csproj" OutputItemType="Analyzer" ReferenceOutputAssembly="false" />` 引入，**零运行时 NuGet 依赖**。
   - **编译期生成 `NetHandlerDispatcher.Generated.cs`**：
     - 扫描所有标记 `[NetHandler]` 的 `*Handlers.cs` 方法，直接读取 `NetMsgCode` 与方法特性 `[AllowAnonymous]`、`[ForbidGuest]`、`[RateLimit]` / `RateLimitTier`；
     - 生成静态只读 `HandlerMeta?[]`（以 `ushort msgCode` 为索引，`O(1)` 零分配查询鉴权/游客/限流元数据）与纯静态 **`switch (msgCode)` 派发方法**（直接调用 `MsgXxx.Types.C.Parser.ParseFrom(payload)` 与强类型 handler，**零反射、零装箱、零 `Delegate.CreateDelegate`、零 `[ModuleInitializer]`**）。
   - **编译期诊断（IDE 写代码即时报错，无需等到启动/跑测试）**：
     - `TWNET001`：同一 `msgCode` 重复注册 handler；
     - `TWNET002`：`[AllowAnonymous]` 与 `[ForbidGuest]` 互斥冲突；
     - `TWNET003`：限流规则 `maxBurst < 1`（退役历史 `1/5`、`1/100`）；
     - `TWNET004`：存在带 `C` 的协议消息未被覆盖（M1a-2 起 100% 强制覆盖）；
     - `TWNET005`：handler 参数 `MsgXxx.Types.C` 与目标 `msgCode` / 返回类型 `MsgXxx.Types.S` 错配；
     - `TWNET006`：handler 方法签名不合法。
   - **M1a-2 确定性机械 Roslyn AST 脚本（仓库外临时脚本，用后删除）**：
     1. 解析原 644 行 `NetRequestLimiter.cs` 与全部 280 个 `Nmh*.cs`，自动标注 `[AllowAnonymous]`（精确 8 处）、`[ForbidGuest]`（约 167 处有效拦截，兼容 `Utils.`/`GhGuest.` 并忽略 4 处注释）与 `[RateLimit(...)]`（校验 `maxBurst >= 1`）；
     2. 剥离顶部 ~995 段机械样板（280 处 `checkAndUpdateLimiter`、272 处 `getUserId`、272 处 `updateLastActivityTimestamp()`、~167 处游客拦截）；
     3. 按域收敛为 ~20 个 `[NetHandler]` `*Handlers.cs` 文件（M1a-2–M8 过渡期允许标记 `[LegacyNetHandler]` 走旧签名调用，M9 移除）；
     4. 当场删除 `NetRequestLimiter.cs` 与旧 1 参数 `checkAndUpdateLimiter`（统一单消息限流回 `0000`、全局回 `0001`，修正历史误用 `0001`；并提前放宽 `MsgUserGetPublicInfoArray`、`MsgNormalMapGetBriefDataArray`、`MsgReplayGetReplayInfoArray` 限流）。
   - **特性策略**（`0` 为全局桶 `(50, 25)`；默认 `RequiresAuth = true`、`ForbidGuest = false`、`RateLimit = RateLimitTier.Default`）：
     - `[AllowAnonymous]`（8 个）：`MsgCommonHeartbeat`、`MsgCommonLatestConfigVersion`、`MsgUserLogin`、`MsgUserLogout`、`MsgUserRegister`、`MsgUserRequestPasswordVerificationCode`、`MsgUserResetPasswordWithEmail`、`MsgUserSilentLogin`；
     - `RateLimitTier`：`Default = (2, 1)`、`HighFreqRead = (20, 10)`、`BatchRead = (20, 10)`、`SlowWrite = (1, 1/4)`、`Cooldown30s = (1, 1/30)`、`Cooldown200s = (1, 1/200)`，保留 `[RateLimit(maxBurst, recoveryPerSec)]` 供心跳等特例使用。

2. **`NetClientConnection`（`Twgs.MainServer/src/Net/NetClientConnection.cs`，原生 `WebSocket`）**：
   - 直持 `WebSocket`、`connectionId`（`Guid.NewGuid().ToString("N")`）、`ipAddress`（`RemoteIpAddress?.ToString() ?? ""`）。
   - **单调时钟零堆分配原子双桶限流**（使用 `Environment.TickCount64` 规避墙钟 NTP 回拨，`LimiterState` 值类型 + C# 13 `Lock`）：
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
   - **在途请求表 `_inFlightRequestIds`**：`ConcurrentDictionary<uint, byte>`（`0 = Pending, 1 = Replied`）+ `Interlocked _inFlightCount` + `MaxInFlightRequests = 64`（或 `128`）。
   - **活跃时间节流槽**：`long _lastReportedUserActivitySec;`（`Interlocked.CompareExchange` 保证间隔 `>= 15s` 才发 `[OneWay]` `IGrainUser.setLastActivityTimestamp`）。
   - **接收循环 `RunReceiveLoopAsync`**：绑定 `_receiveCts.Token`；每连接常驻 `byte[4096]` 单帧快路径；分片或 `> 4 KB` 用 `using PooledBufferWriter : IDisposable`（`ArrayPool<byte>.Shared`，上限 `16 MB`）；停服态静默丢业务帧，非 `Binary` 直接关连。
   - **严格 FIFO `BoundedChannel(512)` + 16 MB 字节预算 + 动态写超时 + 发送泵 `IBufferWriter<byte>` 零 LOH**：
     - **双重背压契约**：除了 `BoundedChannel` 条数上限 `512`（`SingleReader = true, SingleWriter = false`）外，用 **`long _queuedBytes`** 经 `Interlocked.Add` / 扣减实时追踪单连接在途总字节数（对 `SendPayload.Message` 估算 `msg.CalculateSize() + 8`，上限 **`MaxQueuedBytes = 16 * 1024 * 1024`**），任一超限（`TryWrite == false` 或 `_queuedBytes > MaxQueuedBytes`）立即调 `abort()` 踢掉慢/僵尸连接，彻底杜绝 512 条大包打爆 VPS 内存。
     - **按包体缩放动态写超时**：单次 `ws.SendAsync` 的超时 CTS 设为 `TimeSpan.FromMilliseconds(Math.Min(60_000, 15_000 + frameBytes * 1000.0 / 32_768.0))`（基线 `15s`、最低吞吐 `32 KB/s`、封顶 `60s`），避免固定 `15s` 误杀弱网大包下载。
     - **真零 LOH 序列化与 Raw Deflate 压缩**：
       - 预编码缓存包（`payload.IsPreEncoded`）：直接回填 8B 头（`flags |= packet.IsCompressed ? 0x04 : 0x00`）写出（零 CPU）；
       - 非缓存 `IMessage`（`!payload.IsPreEncoded`）：使用复用/池化 `PooledBufferWriter`（`ArrayPool<byte>.Shared`），先 `Advance(8)` 预留 8B 帧头，再调用项目 `Google.Protobuf 3.33.4` 原生 **`msg.WriteTo(writer)`**（`IBufferWriter<byte>`）直接写入 `[8..]`；若 `rawLen > 4096`，用第二块 `ArrayPool` 缓冲执行 `DeflateStream(CompressionLevel.Fastest)`，压缩后更小则回填 8B 头（置 `0x04`）单次 `SendAsync` 后归还缓冲；否则直接回填 8B 头单次 `SendAsync` 发出（**全程零 `msg.encode()`、零 LOH、零二次拷贝**）。
     - **四态 `_closeState`**：`Open(0) / GracefulDraining(1) / Aborted(2) / TransportClosed(3)` + `_closeInvoked` 单次守卫；`closeGracefully()` CAS → `TryComplete()` + `clearInFlightRequests()`，等泵排空（`1–2s` 超时则 `abort()`），`finally` 唯一调 `CloseOutputAsync` 后 **`_receiveCts.CancelAfter(500ms)`**（防 `RST` 吞维护广播）；`abort()` 立即取消双 CTS 并 `Abort()`。

### 4.4 `Program.cs` 现代托管、Kestrel HTTP/2 公开读端点（M0b）、单原子门控与永久 `Twgs.Tests`

1. **M0a 范围（Kestrel 传输现代化，可独立先行上线）**：
   - `Twgs.MainServer.csproj` 移除 `TouchSocket`、`TouchSocket.Http`；`Program.cs` 切为 `WebApplication.CreateBuilder(args)` + `builder.Host.UseOrleans(...)` + `ShutdownTimeout = 10s`（对齐 `PM2_KILL_TIMEOUT`）+ `await app.RunAsync()`。
   - **`HostedService` 严格注册顺序（停机逆序必改）**：现状 `Program.cs` 把 `AddHostedService<NetService>()` 写在 `UseOrleans(...)` 之前，按 Generic Host 逆序停机会导致 **Orleans Silo 先于 `NetService` 停机**，`StoppingAsync` 排空与 `IGrainUser.updateOnLogout` 全部报错。必须严格按以下顺序注册：
     1. `WebApplication.CreateBuilder(args)`（Kestrel 最先注册 → 最后停）；
     2. `builder.Host.UseOrleans(...)`（Silo 居中 → 后于 `NetService` 停）；
     3. `builder.Services.AddHostedService<NetService>(...)`（**最后注册 → 最先执行 `StoppingAsync`**）。
   - **修复服务端 `Twgs.Common/src/Helpers/Timer.cs` 时间戳漂移**：`getCurrentTimestamp()` 改为直读 `(uint)DateTimeOffset.UtcNow.ToUnixTimeSeconds()`，取消 `System.Threading.Timer` 回调内累加 `++Timer._currentTimestamp`。
   - `appsettings.json` 含 `"ServerUrl": "wss://0.0.0.0:4001"`（Kestrel `UseUrls` 不接受 `wss://`）：解析端口并用 **`kestrel.ListenAnyIP(port, listenOpts => { listenOpts.Protocols = HttpProtocols.Http1AndHttp2; ... })`**，配置证书时用 `X509CertificateLoader.LoadPkcs12FromFile` 挂载；前置反代按需配置 `UseForwardedHeaders`。
   - `app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(20), KeepAliveTimeout = TimeSpan.FromSeconds(15) });`；`app.MapGet("/health", () => Results.Ok("ok"));`；WS 请求交 `netService.HandleWebSocketAsync(context)`。
   - **永久后端测试工程 `Twgs.Tests`（M0a 创建并加入 `TinyWarsGameServerCs.sln`）**：长期承载 Kestrel 传输、HTTP/2 端点、单原子门控、`_queuedBytes` 背压、动态写超时、双桶限流、源生成器派发、真实单进程 Orleans Silo（`Immutable<TS>` & `RpcReplyGrainCallFilter`）以及 6 处 Bug 回归测试。

2. **M0b 范围（Kestrel HTTP/2 `/api/public/*` 公开只读/大包通道，可独立先行上线）**：
   - 经实码核查，`exeMapGetRawData`、`exeMapGetBriefData`、`exeCampaignGetMapRawData`、`NmhReplayGetData` 等路径**均无每用户鉴权**，天然适合卸载到 HTTP/2（`application/x-protobuf`），彻底释放 WS 管道与前端主线程。
   - **中间件与防护（`PublicReadEndpoints.cs`）**：
     - **`AddCors`**：显式白名单源自 `ServerConfiguration.ClientUrl` 与本地开发源（`GET`/`POST`/`OPTIONS`，纯公开只读无需 `AllowCredentials`）；
     - **`AddRateLimiter`**：按 IP 滑动/固定窗口限流（返回 `429` + `Retry-After` 秒数头）；
     - **`AddResponseCompression`**：为 `application/x-protobuf` 启用 Brotli + Gzip（`EnableForHttps = true`）；
     - **录像 MySQL 防护**：在 `StoreForReplay.getReplayData` 前加有界 LRU 缓存 + single-flight 合并字典，防热点/恶意遍历打穿 MySQL；
     - **防缓存投毒**：带 `?v=` 的版本化资源必须校验 `v == currentVersion` 才下发 `Cache-Control: public, max-age=31536000, immutable`，版本不匹配或缺失时下发 `Cache-Control: no-store`；
     - **共享缓存表示**：13 个缓存 Grain 同时持有原始 Protobuf `ReadOnlyMemory<byte>`（供 HTTP/2 直出）与 Raw Deflate `NetPacket`（供 WS 直出），零重复编码。
   - **端点清单**：
     | 方法与路径 | 返回 Protobuf | 缓存策略与说明 |
     | :--- | :--- | :--- |
     | `GET /api/public/normal-maps/{mapId}/raw?v={modifiedTime}` | `MapRawData` | `v == currentModifiedTime` → `immutable`，否则 `no-store` |
     | `GET /api/public/normal-maps/{mapId}/brief?v={dataVersion}` | `NormalMapBriefData` | `v == currentDataVersion` → `immutable`，否则 `no-store` |
     | `POST /api/public/normal-maps/brief-batch` | `MsgNormalMapGetBriefDataArray.S` | `<= 100` IDs；`Parallel.ForEachAsync(16)`；`no-store` |
     | `GET /api/public/normal-maps/enabled-versions` | `MsgNormalMapGetAllEnabledBriefDataVersions.S` | `max-age=10` 或 `no-cache` |
     | `GET /api/public/map-tag` | `MapTag` | `max-age=30` |
     | `GET /api/public/replays/{replayId}/data` | `SerialWar`（原始字节） | write-once 不可变 → `immutable`（前接 bounded LRU + single-flight） |
     | `GET /api/public/replays/{replayId}/info?v={dataVersion}` | `ReplayInfo` | `v == currentDataVersion` → `immutable`，否则 `no-store` |
     | `POST /api/public/replays/info-batch` | `MsgReplayGetReplayInfoArray.S` | `<= 100` IDs；`no-store` |
     | `GET /api/public/replays/versions` | `MsgReplayGetAllInfoVersions.S` | `max-age=10` 或 `no-cache` |
     | `GET /api/public/co-statistics` | `MsgCommonGetCoStatistics.S` | `max-age=60` |
     | `GET /api/public/campaigns/{campaignId}/maps/{mapId}/raw?v={ts}` | `MapRawData` | `v == currentTs` → `immutable`，否则 `no-store` |
     | `GET /api/public/roguelike/{campaignId}/maps/{mapId}/raw?v={ts}` | `MapRawData` | `v == currentTs` → `immutable`，否则 `no-store` |
     | `POST /api/public/users/public-info-batch` | `MsgUserGetPublicInfoArray.S` | `<= 100` IDs；单次 SQL `WHERE UserId IN (...)`（提前修复 Bug #1） |
   - **兼容与切换节奏**：对应 WS 读处理器在 M0b–M8 期间保持可用供回滚；客户端 `ReadResource` fetcher 在 M2（`NormalMap`/`Users`）、M6（`Replay`/`CoStatistics`）、M7（`Campaign`）、M8（`RogueLike`）逐步切至 `HttpPublicClient`，M9 决定退役或保留 WS 兜底。

3. **`NetService` 实现 `IHostedLifecycleService` + 单原子 `long _gateState` 排空门控**：
   - `ConcurrentDictionary<string, Task> _activeConnectionTasks` 登记每条 `HandleWebSocketAsync` 生命周期任务，各连接 `finally` 内 `await IGrainUser.updateOnLogout(...)` 并注销。
   - **单原子停机门控**（bit 62 为 `StoppingFlag`，低位为在途计数；消除弱内存序 ARM64 重排与空载白等 3s）：
     ```csharp
     private const long StoppingFlag = 1L << 62;
     private long _gateState;
     private readonly TaskCompletionSource _drainedTcs = new(TaskCreationOptions.RunContinuationsAsynchronously);

     private bool TryEnterHandlerGate() {
         if ((Interlocked.Increment(ref _gateState) & StoppingFlag) == 0) return true;
         ReleaseHandlerGate();
         return false;
     }

     private void ReleaseHandlerGate() {
         if (Interlocked.Decrement(ref _gateState) == StoppingFlag) _drainedTcs.TrySetResult();
     }

     private Task DrainHandlersAsync(TimeSpan timeout, CancellationToken ct) {
         if (Interlocked.Or(ref _gateState, StoppingFlag) == 0) _drainedTcs.TrySetResult();
         return _drainedTcs.Task.WaitAsync(timeout, ct);
     }
     ```
   - **`.NET PeriodicTimer` 替代静态 `Timer.AddTickListener`**（绑定 `_timerCts`，负责每日 `deleteExpiredMessages` 与可选宽松空闲兜底）。
   - `StoppingAsync(CancellationToken ct)`：取消 `_timerCts` 等退出 → `pushBroadcast(MsgCommonServerDisconnect, usersOnly: false)` → `await DrainHandlersAsync(TimeSpan.FromSeconds(3), ct)` → **并发扇出**调用所有连接 `closeGracefully()`（`Task.WhenAll(...)`）→ `await Task.WhenAll(_activeConnectionTasks.Values).WaitAsync(TimeSpan.FromSeconds(4), ct)`（超时补调 `AbortRemainingConnections()`），总耗时 `< 10s`。

### 4.5 入站 10 步统一守卫与编译期派发（M1a-2 全量启用）

接收循环对每条完整二进制帧在无中间 `await` 同步路径内执行步骤 1–9（零 `IsLegacy` 旁路）：
1. **单原子停服门控**：`if (!TryEnterHandlerGate()) return;`（步骤 2–9 任意早退均调 `ReleaseHandlerGate()`）。
2. **帧长守卫**：`span.Length < 8` 丢弃。
3. **解析 8B LE 帧头**：读 `requestId`、`msgCode`、`flags`、`reserved`，切片 `cSpan = span[8..]`。
4. **前置在途检查（`0003`/`0005`）**：`requestId > 0` 时调 `tryCheckInFlightForReceive`；重复 ID 记 `Warning` 并强制以 `requestId = 0` 回 `SystemError(0003)`，超并发回 `SystemError(requestId, 0005)`。
5. **严格 `FrameFlags` 矩阵与 `requestId == 0` 校验**：
   - 恒拒收（回 `SystemError(requestId, 0004)`）：置 `Compressed (0x04)` 位、任何非零高位（`flags & 0xF8 != 0`）、上行 `FrameKind.Response (2)` / `FrameKind.SystemError (3)`，以及 `FrameKind.Request (1)` 配 `requestId == 0`；
   - `FrameKind.Push (0)` 配 `requestId == 0`：**仅在 `!StrictRequireRequestId`（M1–M8 过渡期）放行**；当 `StrictRequireRequestId == true`（M9）时，一切 `requestId == 0` 均回 `SystemError(0, 0000)`。
6. **编译期 `O(1)` 查表 `NetHandlerDispatcher.GetMeta(msgCode)` + 单调时钟双桶限流**：未命中回 `0004`；限流拒收回 `SystemError(requestId, rejectedCode, retryAfterMs)`（单消息 `0000` / 全局 `0001`）。
7. **鉴权 + `[ForbidGuest]` + `[OneWay]` 15s 节流活跃更新**：未登录回 `Common_UserNotLoggedIn_0000`；游客拦截回 `UserGuestPrivilege_0000`；间隔 `>= 15s` 调 `[OneWay] IGrainUser.setLastActivityTimestamp(nowSec)`。
8. **静态 `switch (msgCode)` 同步解析 `C` 载荷**：失败（`InvalidProtocolBufferException`）回 `0004`。
9. **登记在途槽位**：`requestId > 0` 时调 `tryEnterInFlightRequest(requestId)` 双检兜底。
10. **托管执行 `handleWithGuardAsync`（接管门控计数所有权）**：
    - `finally` 内执行 `leaveInFlightRequest(requestId)` 与 `ReleaseHandlerGate()`；
    - 直接执行 `NetHandlerDispatcher.DispatchAsync(msgCode, parsedC, ctx)`：
      - 非缓存读/单目标：handler 直接 `ctx.reply(msgCode, imm.Value)`；
      - 缓存 Grain：handler 直接 `ctx.reply(packet)`；
      - `RpcGrainResult<TS>`：handler 调 `ctx.setReplyTarget()` 后调用 Grain，由 `RpcReplyGrainCallFilter` 在 Turn 内完成有序发包；
    - 结束后检查 `hasReplied(requestId)`，仅在未发送且连接仍为 `Open` 态时兜底回 `0002`（非 `Open` 连接静默跳过不刷 `Error` 日志）；
    - `catch (Exception)` 连接仍为 `Open` 时回 `0001`。

### 4.6 6 处既有后端 Bug、摘要标志位与 20 处预编码缓存

1. **6 处既有后端 Bug**：
   1. **Bug #1（M0b HTTP 端提前修复，M2 WS 端同步完成）· 批量真并发、冷启动保护与 N+1 SQL**：原 `NmhUserGetPublicInfoArray` / `NmhNormalMapGetBriefDataArray` 的 `foreach (id in ids.AsParallel()) { await ... }` 实为串行且 `checkHasUser` 最多 100 次 N+1 查询。改为：单批 `<= 100` + 单次 SQL `WHERE UserId IN (...)` + `Task.WhenAll(...)`（`IGrainUser` 收敛 `_invalidatePublicInfoCache()` 统一清 14 处缓存失效点，同时暴露 `getPublicInfoRawBytes()` 供 HTTP/WS 缓存共享、`getPublicInfo()` 返 `Task<Immutable<UserPublicInfo>>` 供批量组装）；`NormalMapHandlers` 与 `/api/public/normal-maps/brief-batch` 单批 `<= 100` + `Parallel.ForEachAsync(..., MaxDegreeOfParallelism = 16)`。
   2. **Bug #2（M3）· `GrainChatMapReview.exeChatAddMessage`（L64–L79）**：改为返回 `RpcGrainResult`，Filter 先 `reply` 发起者，广播设 `ExcludeRequesterConnection: true`。
   3. **Bug #3（M3）· `NmhGmUpdateReplayInfo`（L53–L64）**：置 `isGenerating = true` 后立即返 ACK，后台循环 `try/finally` 重置标记。
   4. **Bug #6（M4）· `Grain{Mcr,Ccr,Mfr}Room.exeGetRoomPlayerInfo` 失效房间双包冲突**：固定回单包成功响应 `ErrorCode = 0, RoomId = roomId, RoomPlayerInfo = null`（[McrRoomInfoPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiCustomRoom/view/McrRoomInfoPanel.ts#L375-L384) 依赖此包自动关窗）。
   5. **Bug #5（M5）· `NmhAtSetBootTimer.cs:64`**：误写 `MsgAtSetName` 改为 `MsgAtSetBootTimer.Types.S`（`Twgs.NetSourceGen` 编译期 `TWNET005` 根除）。
   6. **Bug #4（M6）· `GrainMpwWar.exeMpwExecuteWarOperation` + `Executor.executeAndRespond`**：返回带 `WarId = war.getWarId()` 的失败 `RpcGrainResult<MsgMpwExecuteWarOperation.Types.S>`（`isSuccess: false`），消除重复错误包。
   - *摘要标志位（M2）*：`Twgs.Common/src/ProtoHelpers/PhMapNormalMapBriefData.cs` `create()` 遍历 `templateWarRuleArray` 显式写 `hasMrwFogRule` 与 `hasMrwNonFogRule`。
2. **保留的 13 个 Grain / 20 处预编码缓存**（统一保存原始 Protobuf `ReadOnlyMemory<byte>` 供 HTTP/2 直出 + `packPrecompressedRawDeflate` 生成的 `NetPacket` 供 WS 零 CPU 发送，零重编码、零深拷贝）：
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

### 5.1 `Logger`、`WebsocketConnection`、`HttpPublicClient`、`Manager`、`Retry`、`TimerModel` 与 ESLint

1. **`src/Logger.ts` & `src/networks/WebsocketConnection.ts`**：
   - `Logger` 新增 `checkIsLogEnabled(): boolean`（仅在开启时调 `toJson()`）。
   - 发送分配 `8 + payload.byteLength` 小端写头（`flags` 绝不置压缩位）。
   - 接收校验 `byteLength >= 8`；若 `requestId !== 0 && !hasPendingRequest(requestId)` 则**零解压、零解码直接丢弃**（覆盖已 `aborted` 与已 `timeout` 的过期回包）；若 `(flags & 0x04) !== 0` 则在 `try/catch` 内使用既有依赖 **`pako.inflateRaw(body)` 同步解压**（**严禁使用异步 `DecompressionStream`**，否则小帧抢跑破坏 WS 严格 FIFO 因果序），随后 `decodeResponsePayload(msgCode, rawBody)`。
2. **`src/networks/HttpPublicClient.ts`（M0b 新增，公开只读/大包 HTTP/2 客户端）**：
   - 从 `GameVersions_Utils.getCurrentGameEssentialConfig().serverUrl` 派生 base URL（`wss://` → `https://`，`ws://` → `http://`）。
   - 使用原生 `fetch(url, { signal, method, headers, body })`：自动走 HTTP/2 多路复用、浏览器 C++ 层离主线程解压 `Content-Encoding: br/gzip`、原生 HTTP 缓存与 DevTools Network 面板观测；`AbortSignal` 直接发 `RST_STREAM` 真正止损服务端传输。
   - 非 `2xx` 统一映射为兼容 `Networks_Retry` 的错误对象（`429` 解析 `Retry-After` 秒数头为 `retryAfterMs`；`5xx` / 网络故障标为可重试；`4xx` 非 `429` fail-fast）；`AbortError` 原样上抛供 `ReadResource` 识别取消。
   - 仅承载公开只读资源（`NormalMap`、`Replay`、`CoStatistics`、`UserPublicInfo`、`Campaign`/`RogueLike` 地图 RawData），绝不携带 cookie 或登录凭据。
3. **`src/networks/Manager.ts`**（零 `LegacyEventSink`、零业务消息名硬编码、移除 `MessageContainer` 与 `MsgMpwCommonHandleBoot` 导入）：
   - 通用零分配 `getResponseErrorCode(sData)`（消除每包 `sData.toJson()`）；`NetworkRequestErrorKind = "system_error" | "business_error" | "not_connected" | "disconnected" | "timeout" | "aborted"`（`system_error` 带顶层 `errorCode` 与 `retryAfterMs?: number`，`business_error` 带强类型 `MsgXxx.S`）。
   - `request(...)` 使用基于 `EmptyRequestMsgName` / `NonEmptyRequestMsgName` 的严格双重载；分层超时（读 `15_000 ms` / 写 `30_000 ms` / 大包写 `60_000 ms`）；`AbortSignal` 仅用于只读查询（写命令严禁透传 UI `signal`）。
   - **超时处理（丢弃迟到回包 + `onTimeoutSync` 权威对账）**：写请求超时且 WS 仍 `OPEN` 时触发一次短超时（`3–5s`）心跳探活——链路半开立即 `forceReconnect()`；逾期的 `requestId` 事后回包一律零解码丢弃（防过期 UI 回调与 ABA 脏写）。**若探活确认连接仍存活**，由 `Networks_Rpc` 调用 `options.onTimeoutSync?.()` 主动对账权威状态（M6 `MsgMpwExecuteWarOperation` 触发 `SyncWar`；用户设置/资料、房间、聊天、存档、编辑器等有状态写触发对应 `ReadResource.invalidate(..., { refetch: true })` 或域同步），**彻底消除 Tab 1 超时丢包而 Tab 2 已收到 Push 造成的永久状态分叉**。
   - **重入安全顺序**：`dispatchDecoded` 收到 `FrameKind.Response` 且 `errorCode == 0` 时**先从 `_pendingRequests` 删除 `requestId`**，再同步执行 `onResponseCommit(data)` 与 `resolve(data)`。
   - `onPush<K>(msgName, cb)` 仅订阅 `FrameKind.Push`（返回退订函数）；**新增 `onAnyPush(cb: (msgName, sData) => void): () => void`** 供 `Networks_Rpc` 驱动守卫式三阶段 Push 管线；断线/销毁立即 reject 全部在途为 `"disconnected"`。
   - **Toast 策略**：移除 `0001` 与 `MsgMpwCommonHandleBoot` 全局豁免——仅显式 `suppressErrorToast: true` 时静音（后台读模型、`requestWithRetry` 非末次重试、M6 `HandleBoot` 显式传入）；**M1–M8 过渡期内，对 `requestId === 0` 的限流 `SystemError`（`0000`/`0001`）暂静音**（M9 随 `send()` 同删）；`not_connected` 弹 A0014；`timeout`/`aborted`/`disconnected` 不弹。
   - **显式 `forceReconnect()`** 遵守 `checkCanAutoReconnect()`；DEV 分支内置 ~40 行环形缓冲区 `window.__TW_NET_INSPECTOR__`（最近 200 条 WS 帧）。
   - M1a-1–M8 保留 `@deprecated send()`（`requestId = 0, FrameKind.Push`），M9 删除 `send()` 与 `getMessageName()`。
4. **`src/networks/Retry.ts`（`Networks_Retry`，WS 与 HTTP/2 唯一重试层）**：
   - `createConcurrencyLimiter(maxConcurrent)` + `backgroundRequestLimiter`（默认 `16`），包裹单次 WS `request()` 或 HTTP `fetch()` 尝试（微批场景下置于 `createBatchLoader` 之下）。
   - 导出 `shouldRetryNetworkError(error, failureCount)`（重试 `0000`/`0001`/`0005`、HTTP `429`/`5xx`/瞬时网络错，默认上限 `5`，不对 15s `timeout` 重试，`retryAfterMs > maxAutoRetryWaitMs` 默认 `10_000 ms` 立即 fail-fast）与 `computeRetryDelayMs(failureCount, error)`（`retryAfterMs <= 10_000` 取 `max(100, retryAfterMs) * (0.9..1.1)`，否则指数退避 `1_000..8_000 ms` + 抖动），以及 `withRetry` / `requestWithRetry`（非末次自动 `suppressErrorToast: true`）。
5. **`src/timer/TimerModel.ts`（M2）**：
   - 无漂移时钟：`_serverTimeOffsetMs = serverTimestamp * 1000 - Date.now()`，`getServerTimestamp()` 按 `Math.floor((Date.now() + _serverTimeOffsetMs) / 1000)` 实时求值。
   - Visibility-aware + `window` `"online"` 心跳循环：`hidden` 暂停应用心跳（靠 RFC 6455 Pong 保活）；`visible` 前台超时调 `forceReconnect()`；切回 `visible` 或触发 `"online"` 立即发 5s 短超时探活；向 `Networks_Manager` 注册写超时探活钩子。
6. **渐进 ESLint 与 `AppCore.ts`**：`eslint.config.ts` 对核心/已迁目录启用 `projectService: true` + `@typescript-eslint/no-floating-promises` + `@typescript-eslint/no-misused-promises`（M1b：`src/networks/**`、`src/appSessions/AppCore.ts`；M2–M8 扩围；M9 覆盖全部非 legacy 核心模块）；[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L413-L440) `unhandledrejection` 豁免 `NetworkRequestError`（DEV `console.error` / PROD `Logger.warn`），私聊上报静默 `.catch(() => {})`。

### 5.2 必须保留 Push 监听的消息分类清单

| 类别 | 消息列表 |
| :--- | :--- |
| **10 个纯推送（无 `C`）** | `MsgCommonError`、`MsgCommonServerDisconnect`、`MsgMpwCommonBroadcastGameStart`、`MsgMrrDeleteRoomByServer`、`MsgMmrDeleteRoomByServer`、`MsgAtrDeleteRoomByServer`、`MsgMailGetAllMailArray`、`MsgMailGetMail`、`MsgCampaignGetScore`、`MsgRlwLevelClearValidated`（注：此条带非零 `errorCode` 时须走 `onPushError` 派发 `MsgRlwLevelClearValidatedFailed`，见 [Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/rogueLike/mains/Gateway.ts#L412-L419)） |
| **登录附带推送（9 推）** | `MsgMailGetAllMailArray`、`MsgMrrGetMaxConcurrentCount`、`MsgMrrGetBannedNormalMapIdArray`、`MsgMrrGetBootTimerDaysRange`、`MsgMmrGetMaxConcurrentCount`、`MsgMmrGetBannedNormalMapIdArray`、`MsgMmrGetBootTimerDaysRange`、`MsgBroadcastGetAllMessageIdArray`、`MsgMmGetReviewingMaps` |
| **多端/多标签页状态同步** | `MsgUserCompleteAccount`、`MsgUserSetNickname`、`MsgUserSetDiscordInfo`、`MsgUserSetSettings`、`MsgUserSetRelation`、`MsgUserSetAvatarId`、`MsgUserSetMapEditorAutoSaveTime`、`MsgUserSetCoBgmSettings`、`MsgUserSetSceneBgmSettings`、`MsgUserSetShowMedalIdArray`、`MsgUserModifyFavoriteReplayIdArray`、`MsgUserRequestEmailVerificationCode`、`MsgUserVerifyEmail`、`MsgUserSetMapRating`、`MsgUserGetPublicInfo`、`MsgUserGetBriefInfo`、`MsgGmSetUserPrivilege`、`MsgUserLogout`、`MsgMailDeleteMail`、`MsgMailSetIsNew`、`MsgReplaySetSelfRating`、`MsgCampaignValidateWar`、`MsgAtRegister`、`Msg{Mrr,Mmr}SetMaxConcurrentCount`、`Msg{Mrr,Mmr}SetBannedNormalMapIdArray`、`Msg{Mrr,Mmr}SetBootTimerDaysRange` |
| **聊天/广播/公共目录/管理** | `MsgChatAddMessage`、`MsgChatDeleteMessage`、`MsgChatUpdateReadProgress`、`MsgBroadcastGetAllMessageIdArray`、`MsgMapGetMapTag`、`MsgNormalMapGetBriefDataVersion`、`MsgReplayGetInfoVersion`、`MsgCmGetDesigningCampaignIdArray`、`MsgRmGetDesigningCampaignIdArray`、`MsgAtGetPhaseInfo`、`MsgAtGetTourneyInfo`、`MsgAtGetGlobalSettings`、`MsgAtGetFullBracketInfo`、`MsgAtGetFullMapInfo`、`MsgAtGetUserArray`、`MsgAtGetRegistrationInfo` |
| **房间与战局/时间戳同步** | `Msg{Mcr,Mfr,Ccr}GetJoinedRoomIdArray`、`Msg{Mcr,Mfr,Ccr}GetRoomStaticInfo`、`Msg{Mcr,Mfr,Ccr}GetRoomPlayerInfo`、`Msg{Mcr,Mfr,Ccr}ExitRoom`、`Msg{Mcr,Mfr,Ccr}DeleteRoom`、`Msg{Mrr,Mmr,Atr}GetJoinedRoomIdArray`、`Msg{Mrr,Mmr,Atr}GetRoomPublicInfo`、`Msg{Mrr,Mmr,Atr}SetBannedCoIdArray`、`Msg{Mrr,Mmr,Atr}SetSelfSettings` 及 6 类房间其余状态/玩家变更与删除通知；`MsgMpwExecuteWarOperation`、`MsgMpwCommonMarkGrid`、`MsgMpwCommonSetGridMarkList`、`MsgMpwCommonSetHiddenGridMarkTypeIdList`、`MsgMpwCommonGetWarTimestamp`、`MsgMpwWatchGetIncomingInfo`、`MsgMpwWatchGetOutgoingInfo`、`MsgMeGetMapDataTimestamp`、`MsgCampaignGetMapTimestamp`、`MsgRlwGetMapTimestamp` |

> **非 Push 核查**：`MsgMmReviewMap`、`MsgNormalMapGetAllEnabledBriefDataVersions`、`MsgReplayGetAllInfoVersions`、`MsgCampaignGetAllMapTimestampArray`、`MsgRlwGetAllMapTimestampArray` 均为纯 1:1 回复。

### 5.3 零依赖原生 Promise `ReadResource` 与批量 L2 / 微批（M2 起，不引入 TanStack Query）

> **选型说明（显式不引入 `@tanstack/query-core`）**：TinyWars 存在 70+ 条实时同步 Push（TanStack Query 的 `setQueryData` 不阻断在途 `fetchQuery`，官方解法需异步 `await cancelQueries()`）、按 store 拆分的版本化大 Blob IndexedDB 与 `hydrate` 中间态、容量 LRU 上限以及大量非 React 命令式 `load`/`getSnapshot` 调用。坚持 ~250 行零依赖 `ReadResource.ts`（未来 React 仅需 ~15 行 `useReadResource` 封装 `useSyncExternalStore`），仅借鉴生命周期自动收口设计。

1. **零依赖重写 `src/auxiliaryTypes/ReadResource.ts`（~250 行）** + **~20 行 `fromLegacyAccessor(accessor)` 适配器**（**不再新建千行 `LegacyReadResource.ts`**；M2–M8 过渡期老资源直接走 `fromLegacyAccessor`，M9 删除适配器）：
   - 保留完整契约：`getSnapshot`（冻结引用稳定快照）、`subscribe`/`subscribeAll`、`load(key, boolean | { force: "coalesce" | "restart" })`、`loadOrThrow`、`ensureLoaded`、`invalidate`/`invalidateAll`、`setData`、`updateIfPresent`/`updateOrInvalidate`（同步不可变并 bump `revision`）、`abortPending`、`clearMemory`、`hasKey`。
   - **工厂自动登记生命周期**：`createMemoryReadResource`、`createLayeredReadResource`（及 `RpcReadResource` 封装）强制要求传入 `id: string` 与 `scope: "public" | "user"`，内部自动调用 `DomainReadModelRegistry.registerReadResource(id, scope, controller)`，消除 83 处分散的手工注册与漏注风险。
   - **修复 `mutationEpoch` + single-flight 竞态**：`setData`/`updateIfPresent`/`updateOrInvalidate`/`invalidate`/`clearMemory` 递增 per-key 单调 **`mutationEpoch`** 时，**同步将旧的在途任务从 `_inFlightMap` 摘除并调用其 `AbortController.abort()`**（若为 `setData`，同时用最新 Push 数据 resolve 所有挂在旧 Promise 上的等待者），杜绝后续 `load(key, { force: "coalesce" })` 搭上注定被丢弃的过期请求；在途 `load()` 完成时仍校验 `mutationEpoch`，双重阻断覆盖或误落盘。
   - **注入 `hydrate` 回调**：`fetcher(key, { signal, hydrate })` 允许过期本地命中时发布 `{ status: "ready", data: staleLocalData, isStale: true, isFetching: true }`。
   - **其余核心**：single-flight `Map`、每 key `AbortController`、`staleTime` TTL（默认 `Infinity`）、断线/取消不污染 `status: "error"`、可选 `maxEntries` LRU（仅在 `load`/`setData` 更新热度，严禁在 `getSnapshot` 重排）。
2. **正交 L2 持久化原语与 `IndexedDbAccessor.ts` / `Storage.ts` 改造**：
   - **`Store1.setMany(entries)` 批量事务**：在 [IndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L67-L115) 为 `Store1` 新增单条 `readwrite` 事务批量 `put` 接口（800 条摘要落盘从 800 次独立刷盘降为 ≤8 次）。
   - **去掉小对象 IDB Store 的 `pako` 二次重压**：在 [Storage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts#L362-L495) 中移除 `StoreNormalMapBriefData`、`StoreMpmFullReplayInfo`、`StoreMcrRoomStaticInfo`、`StoreCcrRoomStaticInfo`、`StoreMfrRoomStaticInfo`、`StoreMpwWarSettings`、`StoreMpwWarProgressInfo`、`StoreMpwUnitStatistics` 的 `Helpers_Gzip.compress`/`decompress`，直接存储裸 Protobuf `Uint8Array`（Chromium LevelDB 底层自带 Snappy，消除冷启动 800 次主线程同步 `pako.deflate`）。**M2 必须同步递增 [Utils.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Utils.ts#L11-L13) 的 `getNewDatabaseVersion()`（`9 → 10`）**，触发 `initStore` 重建各 store，防止用裸 Protobuf 解码旧 Gzip 字节。
   - **禁用大 Blob Store 的无界强引用内存缓存**：关闭大 Blob Store（`StoreNormalMapRawData`、`StoreMpmFullReplayData`、`StoreSpmReplayData`、`StoreMpwOngoingWarData`、`StoreMpwHalfwayReplayData`、`StoreMpwWatchWarData`、`StoreCampaignMapRawData`、`StoreRlwMapRawData`、`StoreSpmWarSaveSlotFullData`、`StoreMeFullData`、`StoreRlwUserSave`）上的 `Store1/Store2._cache`，由 `ReadResource` 担任唯一受控 L1 缓存，确保 `maxEntries` LRU 淘汰后可真正 GC。
   - **`KeyedWriteBehindQueue`（~30 行）**：per-`cacheKey` 最多 1 个在途 `writeLocal` + 1 个 `pendingLatest` 合并槽位。凡 `user` 域资源（如 [MeModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/models/MeModel.ts#L45-L54)）必须在同步写入期捕获 `userId`。
   - **`createVersionedIdbFetcher`（~70 行）**：线性串联 `getVersion` → `readLocal` → `isLocalFresh` → 可选 `ctx.hydrate(staleLocal)` → 远端拉取（HTTP/2 `HttpPublicClient` 或 WS RPC） → `KeyedWriteBehindQueue.enqueue`。
3. **外置 `src/networks/RpcReadResource.ts`**（零 `Notifications_Dispatcher` 导入，走 `LegacyEventSink`）：
   - 统一组合 `createVersionedIdbFetcher` + `Networks_Retry.withRetry`/`requestWithRetry`（单 key 与分块批量统一只经此处重试一次）+ `suppressErrorToast: true` + 可选 `legacyEventMsgName`。
   - **全集目录批量水合**：`NormalMapBriefDataResource`（M2，切 `HttpPublicClient` `/api/public/normal-maps/brief-batch`）与 `ReplayInfoResource`（M6，切 `HttpPublicClient` `/api/public/replays/info-batch`）保留单事务 `getAllDataDict()` 批量水合 + 内存 diff + 分块 `<= 100` 拉取 + `Store1.setMany()` 单事务批量落盘，消灭空 Barrier `_briefDataArrayAccessor` / `_replayInfoArrayAccessor`。
   - **微批 `createBatchLoader`（~60 行，默认 `batchWindowMs = 0` 走 `queueMicrotask`）**：收编 `UserPublicInfoResource`（M2，切 `HttpPublicClient` `/api/public/users/public-info-batch`）；`backgroundRequestLimiter` 置于其下；`maxBatchSize <= 100`；超 100 按块独立 settle；空洞 ID 写 `null`；引用计数 `AbortController`。
   - `UserPublicInfoResource` 的 `afterCommit` 拆包补派 `"MsgUserGetPublicInfo"` 兼容 5 个旧面板（`UserPanel`、`UserProfileSettingsPanel`、`UserSettingsPanel`、`UserMpwStatisticsPanel`、`UserWarHistoryPanel`）。
4. **7 处空 Barrier 拆除与 manifest 派生断言**：M2 拆 `NormalMapModel._briefDataArrayAccessor`；M6 拆 `RwModel._replayInfoArrayAccessor`；M7 拆 `SpmModel._dataArrayAccessor`、`MeModel._dataArrayAccessor`、`Campaigns_Mains_Provider._campaignMapRawDataArrayAccessor`；M8 拆 `RogueLike_Mains_Provider._levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`。终态 `entries = 83`、`public = 58`、`user = 25`、`ReadResource = 79`、`Barrier = 0`。

### 5.4 纯净核心层、守卫式三阶段 Push `Networks_Rpc`、写超时对账与 Legacy Bridge

- **严格同步提交 + 单点 `registerCommitter` + 守卫式三阶段 Push 管线**：
  - 40+ 个增量补丁（含 `NormalMapModel` 7 个 `updateOnMsgMm*`、`Mmr`/`Mrr`/`Atr` 9、`AutoTourneys` 2、`Campaigns` 11 `Cm*`、`RogueLike` 13+ `Rm*`/`Rlw*`、`MeModel`、`SpmModel`）改为同步 `updateIfPresent` 并在 `init()` 单点调 `registerCommitter`（同时写入 `_migratedPushMsgSet`）。
  - **过渡期防双派发（`_migratedPushMsgSet`）**：M1b–M8 期间未迁移域仍走旧 `send()`（`reqId = 0`）并经 `Networks_Manager.addListeners` 接收 `FrameKind.Push`；`_ensurePushPipeline()` 遇到 `!_migratedPushMsgSet.has(msgName)` 直接 `return`，绝不提前且双次派发旧域事件（M9 删除 `_migratedPushMsgSet` 门控）。
  - **纯推送错误分支保护（`errorCode === 0` + `onPushError`）**：在 Phase 1/2 之前统一读取 `getResponseErrorCode(data)`；仅 `errorCode === 0` 才运行 Phase 1 committer → Phase 2 `LegacyEventSink.emitCommitted` → Phase 3 `onPushEffect`；非零错误码（如 `MsgRlwLevelClearValidated` 验算失败，见 [Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/rogueLike/mains/Gateway.ts#L412-L419)）**仅路由到 `onPushError`**，绝不误发成功事件。
  - **写超时权威对账（`onTimeoutSync`）**：`RpcCallOptions` 新增 `onTimeoutSync?: () => void`；当写请求因 `"timeout"` 失败但探活确认 WS 仍 `OPEN` 时触发 `onTimeoutSync()`（如 M6 `MsgMpwExecuteWarOperation` 触发 `SyncWar`，用户设置/资料、房间、聊天、存档、编辑器写触发对应 `ReadResource.invalidate(..., { refetch: true })` 或域同步），避免 Tab 1 超时丢包而 Tab 2 收到 Push 导致的永久分叉。
- **按需领域命令封装**：仅含领域逻辑或状态更新（SHA-1、Gzip、`innerWar`、闭包 `apply`）时封装 `*Model.ts`/`*Commands.ts`；~79 个纯无状态透传命令不双包，旧 `*Proxy` 与未来 React 直调强类型 `Networks_Rpc.call`。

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
        _sink?.onCommitted(msgName, sData);
    } catch (error) {
        Logger.warn(`[LegacyEventSink] onCommitted failed for ${msgName}:`, error);
    }
}

// ── 2. 严格同步提交 + 守卫式三阶段 Push 管线 src/networks/Rpc.ts（src/internal.ts）──
export type SyncApply<K extends keyof Networks_NetProtocolMap.NetResponseMap, R = void> =
    (data: Networks_NetProtocolMap.NetResponseMap[K]) => R & ([R] extends [PromiseLike<unknown>] ? never : unknown);

export interface RpcCallOptions<
    K extends keyof Networks_NetProtocolMap.NetResponseMap,
    R = void,
> extends Omit<Networks_Manager.RequestOptions, "onResponseCommit"> {
    readonly apply?         : SyncApply<K, R>;
    /** 写请求 timeout 且心跳探活确认 WS 仍 OPEN 时调用，用于权威状态对账（如 SyncWar / invalidate refetch）。 */
    readonly onTimeoutSync? : () => void;
}

type MsgName = keyof Networks_NetProtocolMap.NetResponseMap;

// M1b–M8 过渡期门控：仅已迁移域进入三阶段 Push 管线，防止旧 send() 回包被提前且双次派发；M9 删除。
const _migratedPushMsgSet = new Set<MsgName>();
const _responseCommitters = new Map<MsgName, (data: unknown) => void>();
const _pushEffects        = new Map<MsgName, Set<(data: unknown) => Promise<void> | void>>();
const _pushErrorHandlers  = new Map<MsgName, Set<(data: unknown) => Promise<void> | void>>();
let _unsubAnyPush: (() => void) | null = null;

function _ensurePushPipeline(): void {
    if (_unsubAnyPush != null) {
        return;
    }
    _unsubAnyPush = Networks_Manager.onAnyPush((msgName, data) => {
        if (!_migratedPushMsgSet.has(msgName)) {
            return;
        }
        // 非零 errorCode 的纯推送（如 MsgRlwLevelClearValidated）绝不走 Phase 1/2 成功路径！
        if (Networks_NetProtocolMap.getResponseErrorCode(data) !== 0) {
            const errorHandlers = _pushErrorHandlers.get(msgName);
            if (errorHandlers != null) {
                for (const handler of Array.from(errorHandlers)) {
                    try {
                        void Promise.resolve(handler(data)).catch((error: unknown) => {
                            Logger.warn(`[Networks_Rpc] push error handler failed for ${msgName}:`, error);
                        });
                    } catch (error) {
                        Logger.warn(`[Networks_Rpc] push error handler threw synchronously for ${msgName}:`, error);
                    }
                }
            }
            return;
        }
        // Phase 1: 同步领域状态提交
        const committer = _responseCommitters.get(msgName);
        if (committer != null) {
            try {
                committer(data);
            } catch (error) {
                Logger.warn(`[Networks_Rpc] push commit failed for ${msgName}:`, error);
            }
        }
        // Phase 2: 自动且严格单次转发 LegacyEventSink（内部自带 try/catch 隔离）
        Networks_LegacyEventSink.emitCommitted(msgName, data as never);
        // Phase 3: 异步副作用（如 BroadcastGameStart / 版本缺省拉取）
        const effects = _pushEffects.get(msgName);
        if (effects != null) {
            for (const effect of Array.from(effects)) {
                try {
                    void Promise.resolve(effect(data)).catch((error: unknown) => {
                        Logger.warn(`[Networks_Rpc] push effect failed for ${msgName}:`, error);
                    });
                } catch (error) {
                    Logger.warn(`[Networks_Rpc] push effect threw synchronously for ${msgName}:`, error);
                }
            }
        }
    });
}

export function initPushPipeline(): void {
    _ensurePushPipeline();
}

/** 供无 committer 的纯转发已迁移推送消息显式加入 _migratedPushMsgSet（M9 随门控同删）。 */
export function registerPushRoute(msgName: MsgName): () => void {
    _ensurePushPipeline();
    _migratedPushMsgSet.add(msgName);
    return () => {
        if ((!_responseCommitters.has(msgName)) && (!_pushEffects.has(msgName)) && (!_pushErrorHandlers.has(msgName))) {
            _migratedPushMsgSet.delete(msgName);
        }
    };
}

function _commitSync<K extends MsgName, R = void>(
    msgName     : K,
    data        : Networks_NetProtocolMap.NetResponseMap[K],
    registered? : (data: unknown) => void,
    callApply?  : SyncApply<K, R>,
): void {
    registered?.(data);
    callApply?.(data);
    Networks_LegacyEventSink.emitCommitted(msgName, data);
}

export function registerCommitter<K extends MsgName, R = void>(
    msgName : K,
    apply   : SyncApply<K, R>,
): () => void {
    _ensurePushPipeline();
    if (_responseCommitters.has(msgName)) {
        throw new Error(`[Networks_Rpc] duplicate committer registered for ${msgName}`);
    }
    const handler = (data: unknown): void => {
        apply(data as Networks_NetProtocolMap.NetResponseMap[K]);
    };
    _responseCommitters.set(msgName, handler);
    _migratedPushMsgSet.add(msgName);
    return () => {
        if (_responseCommitters.get(msgName) === handler) {
            _responseCommitters.delete(msgName);
        }
    };
}

export function onPushEffect<K extends MsgName>(
    msgName : K,
    effect  : (data: Networks_NetProtocolMap.NetResponseMap[K]) => Promise<void> | void,
): () => void {
    _ensurePushPipeline();
    _migratedPushMsgSet.add(msgName);
    let set = _pushEffects.get(msgName);
    if (set == null) {
        set = new Set();
        _pushEffects.set(msgName, set);
    }
    const wrapped = (data: unknown): Promise<void> | void =>
        effect(data as Networks_NetProtocolMap.NetResponseMap[K]);
    set.add(wrapped);
    return () => {
        set?.delete(wrapped);
        if (set?.size === 0) {
            _pushEffects.delete(msgName);
        }
    };
}

export function onPushError<K extends MsgName>(
    msgName : K,
    handler : (data: Networks_NetProtocolMap.NetResponseMap[K]) => Promise<void> | void,
): () => void {
    _ensurePushPipeline();
    _migratedPushMsgSet.add(msgName);
    let set = _pushErrorHandlers.get(msgName);
    if (set == null) {
        set = new Set();
        _pushErrorHandlers.set(msgName, set);
    }
    const wrapped = (data: unknown): Promise<void> | void =>
        handler(data as Networks_NetProtocolMap.NetResponseMap[K]);
    set.add(wrapped);
    return () => {
        set?.delete(wrapped);
        if (set?.size === 0) {
            _pushErrorHandlers.delete(msgName);
        }
    };
}

export function clearCommittersForTest(): void {
    _migratedPushMsgSet.clear();
    _responseCommitters.clear();
    _pushEffects.clear();
    _pushErrorHandlers.clear();
    _unsubAnyPush?.();
    _unsubAnyPush = null;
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
    const options = (isEmpty ? arg2 : arg3) as RpcCallOptions<keyof Networks_NetProtocolMap.NetRequestMap> | undefined;
    const { apply, onTimeoutSync, ...reqOptions } = options ?? {};
    try {
        return await Networks_Manager.request(msgName as never, payload as never, {
            ...reqOptions,
            onResponseCommit : (data: unknown) => {
                _commitSync(msgName, data as never, _responseCommitters.get(msgName), apply);
            },
        } as never);
    } catch (error) {
        if ((onTimeoutSync != null)
            && (error instanceof Networks_Manager.NetworkRequestError)
            && (error.kind === "timeout")
            && Networks_Manager.isConnected()
        ) {
            try {
                onTimeoutSync();
            } catch (syncError) {
                Logger.warn(`[Networks_Rpc] onTimeoutSync failed for ${msgName}:`, syncError);
            }
        }
        throw error;
    }
}

// ── 3. 旧 Egret 桥模块 src/networks/LegacyCommandBridge.ts（src/internalLegacy.ts 重导出）──
const LEGACY_EVENT_NAME_OVERRIDES: Partial<Record<MsgName, keyof Notifications_Mapping.Mapping>> = {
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
        if ((failedEvent != null) && (error instanceof Networks_Manager.NetworkRequestError)) {
            Notifications_Dispatcher.dispatch(failedEvent, {
                msg : error.kind === "business_error" ? error.response : undefined,
            } as never);
        }
    });
}
```
> 注：`SyncApply<K, R>` 经 TS 6 实测在 `tsc --noEmit` 阶段直接拒绝 `async`/返回 `Promise` 的回调；`installLegacyEventSink()` 在 `LegacyUiShell` 启动时调用，保 [LobbyTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lobby/view/LobbyTopPanel.ts#L34-L44) 等在屏旧面板正常刷新。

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
| **保留（旧面板）** | `MsgUserSetDiscordInfoFailed` | M2 | `UserSetDiscordInfoPanel.ts`（任意 `NetworkRequestError` 解锁 `_isRequesting`） |
| **保留（旧面板）** | `MsgCampaignCreateWarFailed` | M7 | `CampaignCreateQuickSettingsPanel.ts`（任意 `NetworkRequestError` 关闭 `CommonBlockPanel`） |
| **保留（旧面板）** | `MsgRlwStartLevelFailed` | M8 | `RlwCampPanel.ts`（任意 `NetworkRequestError`，已安全判空 `data?.msg.getErrorCode()`） |
| **保留（纯推送）** | `MsgRlwLevelClearValidatedFailed` | M8 | 无 `C` 的后台验算推送，通过 `Networks_Rpc.onPushError("MsgRlwLevelClearValidated", ...)` 派发 |
| **删除** | `MsgUserRequestEmailVerificationCodeFailed` | M2 | `UserSetEmailPanel.ts:85` 空回调 `// nothing to do` |
| **删除** | `MsgUserRequestPasswordVerificationCodeFailed` | M2 | `UserSetPasswordWithEmailPanel.ts:88` 空回调 `// nothing to do` |
| **删除** | `MsgUserLoginFailed`、`MsgUserSilentLoginFailed` | M2 | 改由 `AppCore` `try/catch` |
| **删除** | `MsgUserSetNicknameFailed`、`MsgUserSetAvatarIdFailed`、`MsgUserSetMapEditorAutoSaveTimeFailed` | M2 | 无人监听 |
| **删除** | `MsgMcrCreateRoomFailed` | M4 | 无人监听 |
| **删除** | `MsgMcrGetRoomStaticInfoFailed`、`MsgMcrGetRoomPlayerInfoFailed` | M4 | 改由 `ReadResource` Promise reject |
| **删除** | `MsgMpwCommonContinueWarFailed`、`MsgMpwGetHalfwayReplayDataFailed`、`MsgMpwCommonGetUnitStatisticsFailed` | M6 | 无人监听 / Promise reject |
| **删除** | `MsgRlwStartRunFailed`、`MsgRlwConfirmLevelClearFailed` | M8 | 无人监听 |
| **删除** | `MsgRlwSaveWarFailed` | M8 | `SpwTopPanel.ts:326` / `SpwWarMenuPanel.ts:175` 迁 `Provider` 并保留 `clearPendingSaveWarPayload()` 与 `A1036` 弹窗恢复 |
| **删除** | `MsgRlwSubmitLevelClearFailed` | M8 | `AutoWarOpManager.ts:175` 迁 `Provider` 并保留 `closeBlock()` / `_isAwaitingValidation = false` 与 `A1036` 弹窗恢复 |

> 删除每条 `Msg*Failed` 时同步移除 `src/notifications/Mapping.ts` 对应映射；保留的 3 个 RPC `Msg*Failed` 一律由薄壳 `legacyModelCommand(promise, failedEvent)` 在任意 `NetworkRequestError` 下派发（非 `business_error` 时传 `{ msg: undefined }`）。

---

## 6. 里程碑拆分与执行计划（M0a–M9，全栈垂直切片）

### 6.1 里程碑总览

| 里程碑 | 主题 | 后端范围 | 前端 `send` | `ReadResource`（升级 / 删 Barrier） | 旧壳（删 / 迁） |
| :---: | :--- | :--- | :---: | :---: | :---: |
| **M0a** | Kestrel WS 传输现代化（**可独立上线**）+ `Twgs.Tests` | Kestrel `Http1AndHttp2` + `ListenAnyIP` + `/health` + `HostedService` 顺序 + `long _gateState` + 并发 `closeGracefully` + `BoundedChannel(512)`/`_queuedBytes` 16MB + 动态写超时 + `PeriodicTimer` + `Timer.cs` UTC + 建 `Twgs.Tests` | 0 | 0 | 0 |
| **M0b** | Kestrel HTTP/2 `/api/public/*` 公开只读/大包通道（**可独立上线**） | `PublicReadEndpoints.cs`（CORS 白名单 + `AddRateLimiter` + Brotli/Gzip + Replay 有界 LRU/single-flight + `v==currentVersion` 防投毒 + Bug #1 SQL）+ 前端 `HttpPublicClient.ts` | 0 | 0 | 0 |
| **M1a-1** | 8B 帧头切流 + Raw Deflate + 零 LOH 发送泵 + 纯返回 Orleans 边界验证 | 4 处 Proto + `0000–0005` + 极简 `NetMsgCode.Generated.cs` + `SendPayload`/`RpcGrainResult<TS>`/`RpcReplyGrainCallFilter` + `WriteTo(IBufferWriter)` + Raw Deflate + `reqId==0` 过渡路径 + 删 `MessageContainerAccessor.cs` + 前端 `WebsocketConnection`/`Manager` | 0 | 0 | 0 |
| **M1a-2** | `Twgs.NetSourceGen` 编译期源生成器 + 10 步入口 + 机械 AST 去样板 | `Twgs.NetSourceGen`（`netstandard2.0`、`switch (msgCode)`、`TWNET001–TWNET006`）+ 确定性 AST 剥离样板/收敛 ~20 `*Handlers.cs` + 删 `NetRequestLimiter.cs` + 严格 Step 5 `FrameFlags` 矩阵 + 单调时钟双桶 + `[OneWay]` 15s 节流 | 0 | 0 | 0 |
| **M1b** | 前端同步 RPC 底座、守卫式三阶段 Push 管线、桥接层与作用域 ESLint | 无 | 0 | 0 | 0 |
| **M2 ⭐** | `ReadResource` 重写 + 去小对象 IDB 压缩（DB v10）+ `HttpPublicClient` 首域 + 样板域（`Misc`/`Users`/`NormalMap`/`Mm`）【评审停靠点；可独立上线】 | 纯返回 `Immutable<TS>` / `NetPacket` / `RpcGrainResult<TS>`（Login 9 推、摘要标志位、Bug #1、共享原始字节缓存） | 54 | 12 / 删 1 | 2 / 3 |
| **M3** | `Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GM`【可独立上线】 | 纯返回 / `RpcGrainResult<TS>` + `GrainChat*` + Bug #2、#3 | 26 | 5 / 0 | 0 / 6 |
| **M4** | `Mcr` + `Mfr` + `Ccr`【可独立上线】 | 房间 `RpcGrainResult<TS>` + Bug #6 | 45 | 12 / 0 | 0 / 3 |
| **M5** | `Mrr` + `Mmr` + `At` + `Atr`【可独立上线】 | `RpcGrainResult<TS>` + `GrainAutoTourney` + Bug #5 | 42 | 13 / 0 | 0 / 4 |
| **M6** | `Mpw` + `Ww` + `Replay`【可独立上线】 | `Immutable<WoContainer>` + `WriteTo(IBufferWriter)` Raw Deflate + 34 Executors `RpcGrainResult<TS>`/`AfterEmit` + Bug #4；切 Replay/CoStats 到 `HttpPublicClient` | 30 | 15 / 删 1 | 0 / 3 |
| **M7** | `Spm` + `Me` + `Campaign` + `Cm`【可独立上线】 | 入参 `Immutable<T>` + `Immutable<TS>`；切 Campaign 地图到 `HttpPublicClient` | 44 | 14 / 删 3 | 0 / 4 |
| **M8** | `RogueLike` + `Rm`【可独立上线】 | 入参 `Immutable<T>` + `Immutable<TS>`；切 RogueLike 地图到 `HttpPublicClient` + `onPushError` | 38 | 8 / 删 2 | 0 / 2 |
| **M9** | 最终收口与全量验收 | 切 `StrictRequireRequestId = true`，删 `[LegacyNetHandler]` 与旧 `INetService.send`（评估退役/保留冗余 WS 大包读） | 0 | 0 | 0 |
| **合计** | **全仓覆盖** | **底座 + M2–M8 一次性纯返回 Grain 重构 + M9 收口** | **279 + 删 1 = 280** | **79 + 删 7 = 原 86** | **2 + 25 = 27** |

### 6.2 逐里程碑施工卡片

#### M0a · Kestrel WS 传输现代化与永久 `Twgs.Tests`（沿用旧协议，零前端改动）
- **改动**：按 4.4 迁至 Kestrel 原生 `WebSocket`（`ListenAnyIP`、`Http1AndHttp2`、`KeepAlive 20s/15s`、`GET /health`、`ShutdownTimeout = 10s`、**严格按 `Kestrel → UseOrleans → NetService` 注册 `HostedService`**）、`NetClientConnection`（`byte[4096]` + `PooledBufferWriter` + FIFO `BoundedChannel(512)` 与 **`_queuedBytes` 16 MB 双重背压 `abort()`** + **动态写超时 `15s..60s`** + 四态 `_closeState` + `CancelAfter(500ms)`）、`NetService`（`IHostedLifecycleService` + `long _gateState` + 并发 `closeGracefully()` + `PeriodicTimer`）与服务端 `Timer.cs`（直读 UTC 时间戳）；新建 `Twgs.Tests` xUnit 工程并加入 `TinyWarsGameServerCs.sln`。
- **验收**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`；`dotnet test Twgs.Tests --verbosity quiet`（覆盖分片重组、异常归还、`BoundedChannel(512)` 与 `_queuedBytes` 16 MB 触发 `abort()`、动态写超时按包体缩放、`HostedService` 逆序停服 Silo 仍存活、单原子门控并发停机与空载零等待、并发 `closeGracefully()`、`PeriodicTimer` 取消、`Timer.getCurrentTimestamp()` UTC 对齐、`updateOnLogout`、`/health == 200`）；旧客户端零改动连入验收。*建议先独立部署验证 TLS、反代与 PM2 10s 停机。*

#### M0b · Kestrel HTTP/2 `/api/public/*` 公开只读/大包通道（零旧 WS 改动）
- **改动**：后端新增 `PublicReadEndpoints.cs`（`AddCors` 显式白名单、`AddRateLimiter` 429 + `Retry-After`、`AddResponseCompression` Brotli/Gzip、Replay 有界 LRU + single-flight、`v == currentVersion` 防缓存投毒、单次 SQL `users/public-info-batch` 提前修复 Bug #1，13 个缓存 Grain 暴露原始 Protobuf `ReadOnlyMemory<byte>` 零重编码）；前端新增 `src/networks/HttpPublicClient.ts`（`fetch` + `AbortSignal` + `429 Retry-After` 映射）。
- **验收**：`dotnet test Twgs.Tests`（验证 HTTP/2 Protobuf 响应、`Content-Encoding: br/gzip`、`immutable` vs `no-store` 版本校验、CORS 白名单、`429 Retry-After`、batch `> 100` 拒收、Replay single-flight 防穿透、`users/public-info-batch` 单次 SQL）；前端 `npm run check` + `HttpPublicClient` 单测（含 `AbortSignal` 与 `429`）。*可先独立部署验证反代 HTTP/2 与 Cloudflare 缓存命中。*

#### M1a-1 · 8B 帧头切流、Raw Deflate、`WriteTo(IBufferWriter)` 零 LOH 与纯返回 Orleans 边界验证
- **改动**：`TinyWarsExternals` 落地 3.2（4 处 Proto + `ProtoGenerator` 重编跑 `publish.bat`，服务端仅生成极简 `NetMsgCode.Generated.cs`）与 3.3（错误码 `0000–0005`）；服务端落地 4.1（`NetPacket`、`SendPayload`、`RpcReplyTarget`、`PushInstruction`、`IRpcEmitResult`、`RpcGrainResult<TS>`、`RpcReplyGrainCallFilter`、`NetPacketCompression.packPrecompressedRawDeflate`、`RpcContext`、正交 `INetService` 含 `reqId == 0` 过渡路径并暂留旧 `send`、`AddProtobufSerializer()` + 发送泵 `ArrayPool` + `WriteTo(IBufferWriter<byte>)` + Raw Deflate `> 4 KB`），仓库外临时脚本将 814 处 `createNetPacket()` → `toNetPacket()` 并删 `MessageContainerAccessor.cs`，线缆切 8B LE 头 + Raw Deflate（暂由 `NmhPublics` 派发）；前端删 487 死项，落地 `Logger.checkIsLogEnabled()`、`WebsocketConnection.ts`（8B 头 + 同步 **`pako.inflateRaw`**）与纯净 `Manager.ts`（含 `onAnyPush`、M1–M8 `reqId === 0` 限流静音、DEV `__TW_NET_INSPECTOR__` 与 `@deprecated send`）。
- **验收**：核查两份 `publish.bat` 全量日志与生成 diff；`dotnet build` + `dotnet test Twgs.Tests`（**真实单进程 Orleans Silo 验证：`Immutable<MsgXxx.Types.S>` 引用透传 `ReferenceEquals == true`、`RpcReplyGrainCallFilter` 并发 `burst=2` 严格有序入队、`RequestContext.Remove` 对嵌套/fire-and-forget 调用零泄漏、`IsSuccess == false` 集中抑制其他标签页推送、Grain 抛异常不发出任何包、`WriteTo(IBufferWriter<byte>)` + Raw Deflate / `pako.inflateRaw` 互通且零 LOH、及 `reqId == 0` 过渡路径**）；客户端 `npm run check`、适配 3 个引用 `MessageContainer.ts` 的测试（`infra-batch1`、`network-lang-store`、`notifications-dispatcher` L705）并完成 8B 帧头冒烟。

#### M1a-2 · `Twgs.NetSourceGen` 编译期源生成器、10 步入口与确定性机械去样板
- **改动**：新建 `Twgs.NetSourceGen`（`netstandard2.0`、`EnforceExtendedAnalyzerRules=true`、`OutputItemType="Analyzer" ReferenceOutputAssembly="false"`，生成静态 `HandlerMeta?[]` + `switch (msgCode)` `NetHandlerDispatcher.Generated.cs` 并提供 `TWNET001–TWNET006` 编译期诊断）；落地单调时钟双桶限流（删旧 1 参数重载）与 4.5 10 步统一入口（严格 Step 5 `FrameFlags` 矩阵）；运行仓库外一次性确定性 Roslyn AST 脚本（解析 `NetRequestLimiter.cs` 与 280 个 `Nmh*.cs`，剥离 ~995 段样板、标注 `[AllowAnonymous]`/`[ForbidGuest]`/`[RateLimit]`、收敛 ~20 个 `[NetHandler]` `*Handlers.cs`，暂标 `[LegacyNetHandler]`），当场删 `NetRequestLimiter.cs`（提前放宽 3 个批量读接口限流）。
- **验收**：`dotnet build`（断言零 `NetRequestLimiter` 残留且 `Twgs.NetSourceGen` 正常触发诊断，写负向单测/编译检查验证 `TWNET001–TWNET006`）；`dotnet test Twgs.Tests`（覆盖 100% 路由覆盖、双桶不白扣全局桶与 `0000`/`0001`、前置 `0003(reqId=0)`/`0005`、Step 5 拒收上行 `Compressed`/`Response`/`SystemError`/`Request(reqId=0)`、`[ForbidGuest]`、`[OneWay]` 15s 节流、非 `Open` 跳过 `0002` 日志与门控排空）。

#### M1b · 前端同步 RPC 底座、守卫式三阶段 Push 管线、桥接层与作用域 ESLint
- **改动**：落地 `Retry.ts`（支持 WS 与 HTTP `429 Retry-After`）、`LegacyEventSink.ts`、`Rpc.ts`（`registerCommitter` + `registerPushRoute` + **`_migratedPushMsgSet` 门控** + **`errorCode === 0` 守卫与 `onPushError`** + **`onTimeoutSync`** + `onPushEffect` + `SyncApply<K, R>`）、`LegacyCommandBridge.ts`（`LegacyUiShell` 注入 sink；`legacyModelCommand` 任意 `NetworkRequestError` 均派发 `failedEvent`）；更新 `AppCore.ts`、`src/internal.ts`、`AGENTS.md` 禁手改清单；配置 `eslint.config.ts` 开启 `no-floating-promises` + `no-misused-promises` 覆盖 `src/networks/**`、`src/appSessions/AppCore.ts`。*至此 M1 底座可前后端同步上线。*
- **验收**：`npm run check` + ESLint + 单测覆盖 **`_migratedPushMsgSet` 未迁移域零提前/零双派发**、**带非零 `errorCode` 纯推送仅进 `onPushError` 不发成功事件**、`onTimeoutSync` 仅在 `"timeout"` 且连接存活时触发、`registerCommitter`（重复抛错/退订）、三阶段 Push 顺序与单次 `emitCommitted`、先删 pending 再 `onResponseCommit`、`LegacyEventSink` 抛错隔离、TS 类型拒绝 `async apply`、`maxAutoRetryWaitMs` fail-fast、M1–M8 `reqId === 0` 静音、`forceReconnect()`、DEV 环形缓冲、`LEGACY_EVENT_NAME_OVERRIDES` 7 项、`legacyModelCommand` 全错误解锁，及 `internal-modules`、`app-core-bootstrap`。

#### M2 · ⭐ `ReadResource` 重写、去小对象 IDB 压缩（DB v10）、`HttpPublicClient` 首域与样板域（`Misc`/`Users`/`NormalMap`/`Mm`）【评审停靠点；可独立上线】
- **后端**：`Misc`/`User`/`NormalMap`/`Mm` 全迁纯返回：`Immutable<TS>` / 共享原始字节 + 预压缩 `NetPacket` / 多标签页写（含下沉的 `NmhUserSetNickname`）返回 `RpcGrainResult<TS>`；Login 结果对象先 `reply` 再 9 推、`getPublicInfoRawBytes()` + `getPublicInfo()` + `_invalidatePublicInfoCache()`、`PhMapNormalMapBriefData` 标志位、Bug #1。
- **前端**：落地 5.3（**零依赖 `ReadResource.ts` + ~20 行 `fromLegacyAccessor` + 工厂强制 `id`/`scope` 自动注册 + `mutationEpoch` 同步摘除旧在途任务并 `abort()`** + `hydrate`、`IndexedDbAccessor.ts` 新增 `Store1.setMany` 并禁用大 Blob `Store1/Store2._cache`、**`Storage.ts` 移除小对象 Store 的 `pako` 压缩并递增 `LocalData_Utils.getNewDatabaseVersion()` `9 → 10`**、`KeyedWriteBehindQueue`、`createVersionedIdbFetcher`、`RpcReadResource.ts`）；`UserPublicInfoResource`（微批 `0ms`）与 `NormalMap` 公开读（`BriefData`、`RawData`、`EnabledVersions`、`MapTag`）切换 **`HttpPublicClient`**，保留 `getAllDataDict()` + diff + `setMany`（`hasMrwFogRule`/`hasMrwNonFogRule` 回填）；有状态写配 `onTimeoutSync`；删 `TimerProxy.ts`、`gameConfigs/Gateway.ts`，3 旧壳入 `internalLegacy.ts`；5.4 单点 `registerCommitter`；落地无漂移 `TimerModel.ts`；删 7 死 `Msg*Failed`，仅留 `MsgUserSetDiscordInfoFailed`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（Login 9 推顺序、Filter 内 `syncOtherTabs` 零乱序、Bug #1）；`npm run check` + ESLint + `read-resource`（含 `mutationEpoch` 摘除在途阻断 `coalesce`、自动注册、`fromLegacyAccessor`）/`auth-user-store`/`domain-read-models-m3`/`app-core-bootstrap` + 全链路联调（含 DB v10 重建、冷缓存无 800 次主线程 `pako.deflate`、HTTP/2 `immutable` 命中、Blob 淘汰可 GC、`online`/后台切回探活与时钟零漂移）；**停下待用户验收/独立上线后推进 M3–M8**。

#### M3 · `Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GM`【可独立上线】
- **改动**：6 域后端全迁纯返回（多标签页写与 `GrainChat*` 均返回 `RpcGrainResult<TS>`、Bug #2/#3）；前端迁 6 域、5 `ReadResource`、6 旧壳入 `internalLegacy.ts`（`MsgGmSetUserPrivilege` 迁 `Users_Model.init()`）；有状态写配 `onTimeoutSync`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`；`npm run check` + ESLint + `internal-modules`、`chat-store`、`mail-store`、`broadcast-changelog-store`、`domain-read-models-*` + 冒烟。

#### M4 · `Mcr` + `Mfr` + `Ccr`【可独立上线】
- **改动**：3 域房间写操作全迁 `RpcGrainResult<TS>`（修 Bug #6 失效房间单包 `ErrorCode = 0, RoomPlayerInfo = null`）；前端迁 3 域、12 `ReadResource`、3 旧壳入 `internalLegacy.ts`，删 3 死 `MsgMcr*Failed`；房间写配 `onTimeoutSync`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（房间 Filter 顺序与 Bug #6）；`npm run check` + ESLint + `internal-modules`、`domain-read-models-*` + 冒烟。

#### M5 · `Mrr` + `Mmr` + `At` + `Atr`【可独立上线】
- **改动**：4 域后端全迁纯返回（多标签页写与 `GrainAutoTourney.exeAtSet*` 均返回 `RpcGrainResult<TS>`、Bug #5）；前端迁 4 域、13 `ReadResource`（增量更新改 `updateIfPresent`）、4 旧壳入 `internalLegacy.ts`；写操作配 `onTimeoutSync`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（Filter 顺序、`exeAtSet*` 顺序与 Bug #5）；`npm run check` + ESLint + `internal-modules`、`domain-read-models-*` + 冒烟。

#### M6 · `Mpw` + `Ww` + `Replay`【可独立上线】
- **改动**：`GrainMpwWar` + 34 Executors 全迁纯返回（入参 `Immutable<WoContainer>`、返回 `RpcGrainResult<MsgMpwExecuteWarOperation.Types.S>` + `AfterEmit` 触发自动行动、非缓存大响应经发送泵 `WriteTo(IBufferWriter<byte>)` + Raw Deflate 零 LOH、Bug #4）；前端迁 3 域与 15 `ReadResource`（`ReplayData`、`ReplayInfo`、`ReplayVersions`、`CoStatistics` 切 **`HttpPublicClient`**，`ReplayInfoResource` 保留 `getAllDataDict()` + `setMany` 拆 `_replayInfoArrayAccessor`；**`MsgMpwExecuteWarOperation` 配置 `onTimeoutSync` 自动 `SyncWar`**；`HandleBoot` 显式传 `suppressErrorToast: true`；`updateOnMsgMpwCommonBroadcastGameStart` 走 `onPushEffect`；先迁 25 个 `Requesting*.ts`、`WarSessionController.ts`、`Users_Model`）；3 旧壳入 `internalLegacy.ts`，删 3 死 `MsgMpw*Failed`；Barrier `6→5`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（入参零 `Clone()`、非缓存大响应零 LOH、迷雾视角、`ExcludeRequesterConnection`、Op N/N+1 顺序与 `AfterEmit` 无 `RequestContext` 泄漏、Bug #4）；`npm run check` + ESLint + `internal-modules`、`active-war-store`、`war-session-controller`、`domain-read-models-*` + 写超时自动 `SyncWar` 联调。

#### M7 · `Spm` + `Me` + `Campaign` + `Cm`【可独立上线】
- **改动**：4 域后端全迁纯返回（上传大入参 `Immutable<T>`，出参 `Immutable<TS>`）；前端迁 4 域、14 `ReadResource`（Campaign 地图 RawData 切 **`HttpPublicClient`**；写大包 `timeoutMs: 30_000–60_000` 并配 `onTimeoutSync`、`MeModel`/`SpmModel` 同步捕获 `userId`、增量更新改 `updateIfPresent`），拆 3 Barrier（`5→2`）；先迁 `BwCursorView.ts`、`WarSessionController.ts`、`MapPreviewActions.ts`，4 旧壳入 `internalLegacy.ts`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`；`npm run check` + ESLint + `internal-modules`、`single-player-dual-wars`、`domain-read-models-*`。

#### M8 · `RogueLike` + `Rm`【可独立上线】
- **改动**：2 域后端全迁纯返回（上传 `RlwSave` 入参 `Immutable<T>`，出参 `Immutable<TS>`）；前端迁 2 域、8 `ReadResource`（RogueLike 地图 RawData 切 **`HttpPublicClient`**；同步捕获 `userId`、保持两阶段过关与 `saveWar`、`MsgRlwLevelClearValidated` 错误走 **`onPushError`**），拆 2 Barrier（`2→0`）；迁 `SpwTopPanel.ts:326`、`SpwWarMenuPanel.ts:175`、`AutoWarOpManager.ts:175` 失败恢复链；2 旧壳入 `internalLegacy.ts`，删 4 死 `MsgRlw*Failed`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`；`npm run check` + ESLint + `internal-modules`、`roguelike-*`、`domain-read-models-*`。

#### M9 · 最终收口与全量验收
- **改动**：服务端切 `StrictRequireRequestId = true`，删 `[LegacyNetHandler]` 与旧 `INetService.send(...)`（并评估是否退役冗余 WS 大包读处理器或保留作兜底）；客户端删 `Networks_Manager.send()`/`getMessageName()`、`reqId === 0` 限流静音分支、**`_migratedPushMsgSet` 门控**、`fromLegacyAccessor`、`CachedDataAccessor.ts`、`DomainReadModelRegistry.registerBarrierAccessor`；合并 `cached-data-accessor.test.mjs` 入 `read-resource.test.mjs` 并删旧文件；更新相关测试与 `AGENTS.md`/`.agents/skills/`。
- **全量门禁**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet` + `dotnet test Twgs.Tests --verbosity quiet`（280 条协议 100% 编译期覆盖、零 Legacy）；前端 `npm run check`、`npx eslint`（非 legacy 全覆盖）、`npm run build`、全量 `npm test`（终态 `83/58/25/79/0`、`Msg*Failed` 仅余 4 个）。

---

## 7. 进度跟踪、启动模板与精简避坑清单

### 7.1 里程碑进度跟踪表

| 里程碑 | 状态 | 备注 / 提交记录 |
| :---: | :---: | :--- |
| M0a · Kestrel WS 传输现代化（可独立上线）+ `Twgs.Tests` | `[ ]` | `HostedService` 顺序 + `long _gateState` + `_queuedBytes` 16MB + 动态写超时 + `PeriodicTimer` + `Timer.cs` UTC |
| M0b · Kestrel HTTP/2 `/api/public/*` 公开只读/大包（可独立上线） | `[ ]` | `PublicReadEndpoints.cs` + `HttpPublicClient.ts` + CORS/限流/Brotli/Gzip/防缓存投毒/Bug #1 SQL |
| M1a-1 · 8B 帧头 + Raw Deflate + 零 LOH 发送泵 + 纯返回 Orleans 边界 | `[ ]` | `NetMsgCode.Generated.cs` + `Immutable<TS>`/`RpcGrainResult<TS>`/`RpcReplyGrainCallFilter` + `WriteTo(IBufferWriter)` + 同步 `pako.inflateRaw` |
| M1a-2 · `Twgs.NetSourceGen` 编译期源生成器 + 10 步入口 + 机械 AST | `[ ]` | `netstandard2.0` analyzer + `switch (msgCode)` + `TWNET001–TWNET006` + 删 `NetRequestLimiter.cs` |
| M1b · 前端同步 RPC 底座、守卫式三阶段 Push、桥接层与 ESLint | `[ ]` | `_migratedPushMsgSet` + `errorCode===0`/`onPushError` + `onTimeoutSync` + `SyncApply` + `legacyModelCommand`；M1 可上线 |
| M2 ⭐ · `ReadResource` + DB v10 去小对象压缩 + HTTP 首域 + 样板域 | `[ ]` | 不引 TanStack；自动注册 + `fromLegacyAccessor` + `mutationEpoch` 摘除在途 + Bug #1；停靠验收 |
| M3 · `Chat`/`Broadcast`/`ChangeLog`/`Mail`/`Lb`/`GM` | `[ ]` | 纯返回 `RpcGrainResult<TS>` + `GrainChat*` + Bug #2、#3 |
| M4 · `Mcr`/`Mfr`/`Ccr` | `[ ]` | 房间 `RpcGrainResult<TS>` + Bug #6 |
| M5 · `Mrr`/`Mmr`/`At`/`Atr` | `[ ]` | `RpcGrainResult<TS>` + `GrainAutoTourney` + Bug #5 |
| M6 · `Mpw`/`Ww`/`Rw` | `[ ]` | `Immutable<WoContainer>` + 34 Executors `AfterEmit` + Replay/CoStats HTTP/2 + `onTimeoutSync` `SyncWar` + Bug #4 |
| M7 · `Spm`/`Me`/`Campaign`/`Cm` | `[ ]` | 入参 `Immutable<T>` + Campaign HTTP/2 + 同步捕获 `userId` |
| M8 · `RogueLike`/`Rm` | `[ ]` | 入参 `Immutable<T>` + RogueLike HTTP/2 + `onPushError` + 拆完最后 2 Barrier |
| M9 · 最终收口与全量验收 | `[ ]` | 开 `StrictRequireRequestId`，删过渡层（含 `_migratedPushMsgSet`、`fromLegacyAccessor`、`reqId===0` 静音） |

### 7.2 新会话启动提示词模板

> 请阅读 `docs/architecture/net-request-id-and-rpc.md` 并结合根目录 `AGENTS.md` 及 `.agents/skills/`，严格按照规格执行里程碑 **M0a**（只做本里程碑范围，完成后运行本里程碑验证命令并更新文档进度表）。

### 7.3 精简避坑清单

- **Kestrel HTTP/2 + WS 双通道**：`ListenAnyIP(port)` 配 `HttpProtocols.Http1AndHttp2`；`/api/public/*` 必配显式 CORS 白名单、`AddRateLimiter`、`AddResponseCompression`（Brotli/Gzip）、Replay 有界 LRU/single-flight，带 `?v=` 必校验 `v == currentVersion` 才发 `immutable`（否则 `no-store` 防投毒）；**`Program.cs` 必按 `Kestrel → UseOrleans → NetService` 顺序注册**；用 `long _gateState` + 并发 `closeGracefully()`；`BoundedChannel(512)` **叠加 `_queuedBytes` 16 MB 字节预算**超限必 `abort()`；`ws.SendAsync` 必用**按包体缩放动态写超时（`15s..60s`）**；`Timer.getCurrentTimestamp()` 必直读 UTC。
- **Orleans 纯返回边界与 `RpcReplyGrainCallFilter`**：**严禁把 `RpcReplyTarget` / `connectionId` / `INetService` 回包调用塞进 Grain 签名**；非缓存响应返回 `Immutable<TS>`，缓存 Grain 返回 `NetPacket`（并共享保存原始 `ReadOnlyMemory<byte>` 供 HTTP/2），多端/严格序写返回 `RpcGrainResult<TS>`；Filter 必在 **`await context.Invoke()` 之前**执行 `RequestContext.Remove(ReplyTargetKey)` 防嵌套/fire-and-forget 泄漏，且不加 `ConfigureAwait(false)`；`IsSuccess`（`ErrorCode == 0`）在 Filter 集中门控其他标签页推送；过渡期 `target.RequestId == 0` 跳过 `tryMarkReplied(0)` 改走 `FrameKind.Push`。
- **`Twgs.NetSourceGen` 源生成器**：Roslyn 增量源生成器工程必须 `<TargetFramework>netstandard2.0</TargetFramework>`、`<EnforceExtendedAnalyzerRules>true</EnforceExtendedAnalyzerRules>`，主项目以 `OutputItemType="Analyzer" ReferenceOutputAssembly="false"` 引用（零运行时 NuGet 依赖）；重复注册、互斥特性、`maxBurst < 1`、漏覆盖、类型错配均在编译期通过 `TWNET001–TWNET006` 报红。
- **Raw Deflate 与真零 LOH**：仅 WS 下行非公开 `> 4 KB` 启用 **Raw Deflate**（`DeflateStream` + 同步 **`pako.inflateRaw`**，严禁异步 `DecompressionStream` 破坏 FIFO）；**非缓存响应严禁在 Grain turn 内调 `msg.encode()`**（避免 LOH），必须由发送泵用 `ArrayPool<byte>.Shared` + **`MessageExtensions.WriteTo(msg, IBufferWriter<byte>)`** 直接从偏移 `8` 写出并压缩。
- **前端 `Networks_Rpc` 守卫与超时对账**：M1b–M8 必保留 **`_migratedPushMsgSet` 门控**防旧 `send()` 回包双派发；Phase 1/2 必先校验 **`getResponseErrorCode(data) === 0`**（失败纯推送如 `MsgRlwLevelClearValidated` 仅走 `onPushError`）；超时回包一律零解码丢弃，但有状态写必配置 **`onTimeoutSync`** 在探活存活时主动对账（如 `SyncWar` / `invalidate refetch`）；`dispatchDecoded` 先删 `_pendingRequests` 再同步 commit；`SyncApply` 双重静态禁 `async`。
- **零依赖 `ReadResource` 与 DB v10（不引 TanStack）**：工厂强制 `id`/`scope` 自动注册；用 ~20 行 `fromLegacyAccessor` 过渡（不写千行 `LegacyReadResource.ts`）；`mutationEpoch` 递增时**必同步摘除 `_inFlightMap` 旧在途任务并 `abort()`**（`setData` 顺带 resolve 旧等待者）；禁用大 Blob `Store1/Store2._cache`；**移除小对象 IDB Store 的 `pako` 压缩时，M2 必递增 `LocalData_Utils.getNewDatabaseVersion()`（`9 → 10`）** 让 `initStore` 重建表；`KeyedWriteBehindQueue` 同步捕获 `userId`；`getSnapshot` 禁重排 LRU。
- **生成与环境规则**：改 `ProtoGenerator/index.ts` 先重编 `index.js` 再跑 `publish.bat` 并核 diff；`CommonProto.proto` 禁整读、`reserved` 仅数字；禁手改生成产物；PowerShell 5.1 用 `;` 不用 `&&`/`||`；临时迁移脚本放仓库外用后删除；后端回归测试统一进 `Twgs.Tests`；未要求勿 stage/commit。
