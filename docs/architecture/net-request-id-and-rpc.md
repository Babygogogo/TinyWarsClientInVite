# TinyWars WebSocket 8 字节帧头与全链路 RPC 改造规格与里程碑蓝图

> **文档定位**：TinyWars 跨三仓实施 **8 字节对齐二进制帧头 + 预压缩缓存/发送泵 `ArrayPool` 下行 Gzip + Kestrel / 幽灵泛型 `[Immutable] TypedPacket<TS>` 零拷贝 Orleans 边界 + 单原子门控 `NetHandlerRegistry`（静态 `NetProtocolMeta` + `[ModuleInitializer]`）+ M2–M8 一次性纯返回 Grain 重构 + 前端零依赖原生 Promise `ReadResource` / `getAllDataDict + setMany` 批量 L2 / 三阶段 Push 管线 / 同步提交 `Networks_Rpc` / Legacy Bridge** 的唯一权威规格与里程碑蓝图（**M0–M9**，含 `M1a-1`、`M1a-2`、`M1b` 底座切片与 `M2–M8` 全栈垂直切片）。
> **背景与约束**：远期将接入 **React + Tailwind** 渲染非棋盘 UI（不做 URL 路由），Egret 仅保留战局棋盘与地图预览；施工期间不并行开发其他功能，**M0 可先行独立部署/压测验证传输层；M1（M1a+M1b）前后端同步切 8B 帧头上线后，M2–M8 每个全栈垂直切片均可独立上线验证，M9 统一退场过渡层**。**公开大 Blob（地图/录像）静态文件与 CDN 卸载已移出主线**，作为独立后续外围轨道处理。每里程碑独立可编译、可测、可运行；新会话结合根目录 `AGENTS.md` 与 `.agents/skills/`（`tinywars-proto-config-pipeline`、`tinywars-local-dev`）按章执行。
> **涉及仓库（同级于 `d:\Project\TinyWars\`）**：`TinyWarsExternals`（`CommonProto.proto`、`ProtoGenerator`、`ErrorCodeGenerator`）、`TinyWarsGameServerCs`（.NET 10 + Orleans 9.1.2 单进程 co-hosted Silo + 永久 xUnit 工程 `Twgs.Tests`）、`TinyWarsClientInVite`（Vite 8 + TypeScript 6 ESM）。

---

## 1. 核心架构不变量（Non-Negotiable Invariants）

1. **8 字节对齐帧头、分层下行压缩与纯注册表 Schema**：所有 WS 二进制帧统一为 `[uint32 requestId (4B LE)][uint16 msgCode (2B LE)][uint8 flags (1B)][uint8 reserved (1B)][C / S protobuf]`；`MessageContainer` 仅作 `msgCode` 字段号注册表，彻底退出线缆与服务端运行时；**仅服务端 → 客户端**对 `> 4 KB` 且压缩后更小的载荷启用 Gzip（置 `FrameFlags.Compressed = 0x04`，客户端同步 `pako.ungzip` 解压），上行置位一律拒收。**13 个缓存 Grain** 调 `toPrecompressedTypedPacket()` 预压缩一次（零每发送 CPU）；**非缓存大响应**在 Grain turn 内只做极快 Protobuf 编码（`toTypedPacket()`），由 `NetClientConnection` 发送泵使用 `ArrayPool<byte>.Shared` 在 Grain turn 之外压缩并单次发出（零阻塞 Grain、零 LOH 分配）（见 3.1–3.2、4.1、4.3、5.1）。
2. **统一幽灵泛型 `[Immutable] TypedPacket<TS>` 与 Turn 内 Mode C 边界**：所有读接口、13 个预编码缓存 Grain 与无多端副作用单目标命令（~80%）统一返回 `Task<TypedPacket<MsgXxx.Types.S>>`——零出参 `IMessage.Clone()`、零跨 turn 可变字段竞态、零大小包切分、100% 编译期 `MsgCode` 安全；**全部多标签页同步写与多人/严格序写（~20%，Mode C）均通过 `RpcReplyTarget` + `TypedReply<TS>` 在单线程 Grain Turn 内完成 `reply.send` / `reply.sendAndPushOtherTabs`**，彻底取消 `[SyncOtherTabs]` 续体推送与 `NetPacket.ErrorCode`，从数学上消除同端 `burst=2` 与跨标签页乱序；`AddProtobufSerializer()` + `Immutable<T>` 仅用于只读大入参和 `IGrainUser.getPublicInfo()` 批量组装（见 4.1–4.2）。
3. **纯 Schema 生成 + `[ModuleInitializer]` + 启动期 `NetHandlerRegistry` + 机械 AST 去样板**：`ProtoGenerator` 只生成纯 Schema 与 `toTypedPacket()`/`toPrecompressedTypedPacket()`/`toNetPacket()`、**`[ModuleInitializer]` 自动填充 `NetResponseMeta<TS>.MsgCode`** 及静态只读 **`NetProtocolMeta`** 表（消除 `MessageContainer.Descriptor` 启动反射），不生成鉴权或派发代码；服务端零新运行时 `.csproj`、零 Roslyn 运行时依赖，启动期仅扫描 `[NetHandler]` `*Handlers.cs` 构建单一 `O(1)` `IHandlerInvoker?[maxMsgCode + 1]` 数组（热路径零反射零装箱），终态仅 2 类 Invoker（`TypedPacketInvoker<TC, TS>` 与 Mode C `ExplicitReplyInvoker<TC>`）外加 M1a-2–M8 过渡期 `LegacyHandlerInvoker<TC>`。M1a-2 一次性 Roslyn 脚本只做 100% 确定性机械去样板与收敛，不做启发式纯 Nmh 体改写（见 3.2、4.3）。
4. **单原子停机门控、10 步统一入口与单调时钟双桶限流**：入站使用单个 `long _gateState`（bit 62 为 `StoppingFlag`）替代双字段双检门控，消除 ARM64 重排与空载停机空等；反序列化前统一完成帧长、`0003`/`0005`（重复 ID 强制 `requestId = 0`）、严格 `FrameFlags` 矩阵（`requestId == 0` 仅在 `!StrictRequireRequestId` 时允许配 `FrameKind.Push`）、单调时钟 `Environment.TickCount64` 原子双桶限流（`maxBurst >= 1`）、鉴权/`[ForbidGuest]` 与 `[OneWay]` 15s 活跃节流——自 M1a-2 起全部 280 个处理器零跳过旁路（见 4.3–4.5）。
5. **Kestrel 原生 WS、停服注册顺序、背压 `abort()`、UTC 时钟与永久 `Twgs.Tests`**：M0 迁至 Kestrel 原生 `WebSocket`（`ListenAnyIP`、RFC 6455 Ping/Pong `20s`/`15s`、严格单队列 FIFO `BoundedChannel` 且满队列/写超时立即 `abort()`、`.NET PeriodicTimer` 替代静态 `Timer.AddTickListener`、`Timer.getCurrentTimestamp()` 改为直读 UTC 时间戳根除漂移、`StoppingAsync` 并发 `closeGracefully()`）；**`Program.cs` 严格按 `Kestrel → UseOrleans → NetService` 注册顺序**确保停机逆序时 `NetService` 先于 Silo 与 Kestrel 排空；建立永久 xUnit 测试工程 `Twgs.Tests` 随 M0–M9 持续沉淀回归保护（见 4.3–4.4）。
6. **前端纯净传输层、无迟到追平（关键写自动 `SyncWar`）与 DEV 可观测性**：`Networks_Manager` 对 `LegacyEventSink` 与任何业务消息名零依赖（移除 `0001` 与 `MsgMpwCommonHandleBoot` 全局 Toast 硬编码，统一靠 `suppressErrorToast: true`；**仅 M1–M8 过渡期对 `requestId === 0` 的限流 `SystemError` 暂静音，M9 随 `send()` 同删**）；提供 `onAnyPush` 单一钩子；用通用 `getResponseErrorCode(sData)` 零分配读错误码（移除 `sData.toJson()`）；严格分层超时（读 `15s` / 写 `30s` / 大包写 `60s`）+ 写超时短心跳探活，**超时回包一律零解码丢弃**（消除重提后旧响应覆盖新状态的 ABA 脏写），**事件流/状态机写命令（如 M6 `MsgMpwExecuteWarOperation`）在连接仍存活但触发 `"timeout"` 时必须自动发 `SyncWar` 对齐状态**；`dispatchDecoded` 先删 `_pendingRequests` 再同步提交；`forceReconnect()` 遵守 `checkCanAutoReconnect()`；DEV 分支内置 `window.__TW_NET_INSPECTOR__`（见 5.1）。
7. **零依赖原生 Promise `ReadResource` + `mutationEpoch` + `getAllDataDict/setMany` 批量 L2**：`ReadResource.ts` 重写为 ~220–260 行零依赖 L1 缓存，内置 per-key 单调 **`mutationEpoch`**（阻断在途 `load` 覆盖较新 Push）与 **`fetcher(key, { signal, hydrate })`**（支持过期本地水合），`getSnapshot` 返回冻结快照且严禁重排 LRU；L2 持久化正交拆为 `KeyedWriteBehindQueue`（同步捕获 `userId`，支持按 store 合并批量写）与 `createVersionedIdbFetcher`；`IndexedDbAccessor.ts` **新增 `Store1.setMany(entries)` 单事务批量写并禁用大 Blob `Store1/Store2._cache` 无界强引用缓存**（让 `ReadResource` `maxEntries` LRU 真正释放内存）；**全集目录资源（`NormalMapBriefData`、`ReplayInfo`）保留单事务 `getAllDataDict()` 批量水合 + 内存 diff + 分块 `<= 100` RPC + `setMany`**（消灭空 Barrier 与 N 次单条 IDB 事务风暴）；`createBatchLoader` 默认 `batchWindowMs = 0`（微任务）收编 `UserPublicInfo` 与按需突发读（见 5.3）。
8. **严格同步提交、三阶段统一 Push 管线与全错误解封 Legacy Bridge**：废除全局异步提交尾链队列；领域 Model 在 `init()` 通过 `Networks_Rpc.registerCommitter` 单点注册同步提交，由 `Networks_Rpc` 通过单一 `onAnyPush` 驱动**三阶段 Push 管线（Phase 1 同步 committer → Phase 2 保证单次 `LegacyEventSink.emitCommitted` → Phase 3 异步 `onPushEffect`）**，彻底消灭空体 `onPushCommit` 与漏推/重复推；`SyncApply<K, R>` + ESLint `no-misused-promises` 双重静态封死 `async apply`；`LegacyEventSink.emitCommitted` 用独立 `try/catch` 隔离旧面板异常；~79 个纯无状态透传命令不强制双包，`LegacyCommandBridge.ts` 内置 7 项 `LEGACY_EVENT_NAME_OVERRIDES` 保 123 个旧面板零改动，且 **`legacyModelCommand` 在任意 `NetworkRequestError` 下派发 `failedEvent`**（非 `business_error` 传 `{ msg: undefined }`），彻底消除旧面板遮罩/按钮永久软锁（见 5.4–5.6）。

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
        Rpc["Networks_Rpc\n(strict Empty/NonEmpty payload;\nregisterCommitter + 3-phase Push pipeline\nonAnyPush -> commit -> LegacyEventSink -> onPushEffect;\noptions.apply + SyncApply; 0 global async queue)"]
        EventSink["Networks_LegacyEventSink\n(internal.ts; try/catch isolated)"]
        RpcRes["Networks_RpcReadResource\n(createBatchLoader 0ms microtask\n+ bulk getAllDataDict/setMany;\nper-chunk settle; single retry)"]
        ReadRes["Native Promise ReadResource.ts (79)\n(0-dep; mutationEpoch; hydrate;\nstaleTime; bounded L1 LRU (no duplicate Store._cache);\nKeyedWriteBehindQueue + setMany)"]
        Retry["Networks_Retry\n(0000/0001/0005 policy;\nmaxAutoRetryWaitMs fail-fast;\nper-attempt limiter = 16)"]
        NM["Networks_Manager + NetProtocolMap\n+ WebsocketConnection\n(pure transport; sync pako.ungzip; onAnyPush;\n0 toJson/business; 15/30/60s probe;\ndrop expired reqId; M1-M8 reqId=0 rate-limit silence;\nforceReconnect; DEV __TW_NET_INSPECTOR__)"]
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
        Model --> Retry
        Retry -->|"request(msgName, payload, opts)"| NM
    end

    subgraph Server["TinyWarsGameServerCs (.NET 10 + Orleans 9 + Kestrel + Twgs.Tests)"]
        direction TB
        Health["Kestrel HTTP\n(M0: GET /health only)"]
        WS["NetService.HandleWebSocketAsync\n(1. long _gateState TryEnter  2. len < 8\n3. Parse 8B LE  4. Dup 0003 & MaxInFlight 0005\n5. Strict Flags matrix & reqId==0  6. LimiterState\n7. Auth / ForbidGuest / OneWay 15s  8. Parse C\n9. Enter in-flight  10. Dispatch uniformly)"]
        Registry["NetHandlerRegistry (startup)\nSingle O(1) IHandlerInvoker?[maxMsgCode + 1]\n(TypedPacketInvoker / ExplicitReplyInvoker\n+ M1a-2-M8 LegacyHandlerInvoker;\nAllowAnonymous/ForbidGuest/RateLimit;\nstatic NetProtocolMeta, 0 Descriptor reflection)"]
        Grains["~20 *Handlers.cs (~80% TypedPacket of TS\nreads/single-target; ~20% Mode C multi-tab &\nmulti-player writes + Login 9 pushes)\nInbound Immutable(T) + AddProtobufSerializer;\nRpcReplyTarget / in-turn TypedReply(TS);\n34 War Executors (M6); 0 NetRequestLimiter"]
        Reply["INetService.reply / replyAndPushOtherTabs\n(O(1) MsgCode check; reqId==0 -> Push;\nResponse before Push; returns bool;\nconcurrent closeGracefully)"]
        Push["INetService Push-only\n(push / pushBroadcast / pushAsync;\nexcludeConnectionId; reqId=0 + Push)"]
        Pump["NetClientConnection\n(native WebSocket; _closeState 4-state;\n4KB fast path + PooledBufferWriter;\nArrayPool Gzip >4KB uncached;\nTickCount64 LimiterState + Lock;\nPeriodicTimer; FIFO BoundedChannel full -> abort)"]
        Cache[("13 Grains / 20 Caches\nTypedPacket of TS?\n(pre-encoded + pre-compressed >4KB once)")]
        WS --> Registry --> Grains
        Grains -->|"~80% TypedPacket -> Reply"| Reply
        Grains -->|"~20% Mode C -> TypedReply in-turn"| Reply --> Pump
        Grains -->|"subsequent push / other-tab push (in-turn)"| Push --> Pump
        WS -->|"SystemError / guard fallback"| Pump
        Cache --> Grains
        Cache --> Push
    end

    NM <-->|"WS binary frame (Gzip >4KB downstream only)\n[4B requestId][2B msgCode][1B flags][1B reserved][C / S protobuf]"| WS
    Pump -->|"Response / SystemError: reqId + flags\nPush: reqId=0 + FrameKind.Push"| NM
    Health ~~~ WS
```

> 公开大 Blob（地图 `MapRawData`、录像 `ReplayData`）在主线内继续走 WS RPC（含下行 Gzip 与版本化 IDB 缓存）；静态文件/CDN 卸载作为独立后续轨道处理（见 4.4）。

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
| `8..N-1` | `N - 8` 字节 | Protobuf（下行可 Gzip） | 上行 = 裸 `MsgXxx.C`；下行 = `MsgXxx.S` 或 `MsgCommonError.S` |

`FrameFlags` 位定义（`byte`）：
- **Bits `0..1`（`FrameKind = flags & 0x03`）**：`0 = Push`（`requestId == 0`，及过渡期旧 `send()`）；`1 = Request`（`requestId > 0`）；`2 = Response`（`requestId > 0`）；`3 = SystemError`（`msgCode = 2` 即 `MsgCommonError`，可带 `requestId > 0` 或 `0`）。
- **Bit `2`（`0x04 = Compressed`，仅下行有效）**：
  - **服务端 → 客户端**：
    - **13 个缓存 Grain（20 处缓存）**：构建缓存时调 `toPrecompressedTypedPacket()`，对 `rawBytes.Length > 4096` 的载荷用 `GZipStream(CompressionLevel.Fastest)` 预压缩一次；仅当 `compressed.Length < rawBytes.Length` 时保存压缩字节并置 `IsCompressed = true`（零每发送 CPU）。
    - **非缓存响应**：Grain turn 内调 `toTypedPacket()` 只做极快 Protobuf 编码（不阻塞单线程战局 Grain）；由 `NetClientConnection` 发送泵在 Grain turn 之外对 `!IsCompressed && Payload.Length > 4096` 使用 `ArrayPool<byte>.Shared` 单块缓冲压缩写入 `[8..]`，若压缩后更小则置 `0x04` 并单次 `SendAsync` 发出（零 LOH 分配）。
    - *（可选微调：因 WSS/TLS AEAD 已提供更强帧完整性校验，若无需抓包直观可读 Gzip 头，后续可将算法切为 `DeflateStream` + 既有 `pako.inflateRaw` 省去 CRC32 与 18B 头尾；本规格暂定 Gzip + `pako.ungzip` 为线上格式。）*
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
     - 严格区分空请求与有参请求：`EmptyRequestMsgName`、`NonEmptyRequestMsgName` 与运行时 `EMPTY_REQUEST_MSG_SET` / `isEmptyRequestMsg(msgName)`（严禁把 `payload` 设为无条件可选）；
     - `encodeRequestPayload`（兼容 `C` 实例与 `CJson`）与 `decodeResponsePayload(msgCode, body)`；
     - 零分配通用 `getResponseErrorCode(sData)`：`(sData as { getErrorCode?: () => number | null | undefined }).getErrorCode?.() ?? 0`。
2. **服务端跳过并清理 `MessageContainerAccessor.cs`**（删除 3,788 行死代码）。
3. **服务端 `generateFilesForServerNetPacket()`** -> `../../../TinyWarsGameServerCs/Twgs.Common/src/Proto/NetPacket.Generated.cs`：
   - 生成 292 个 `s.toTypedPacket()`（仅做极快 Protobuf 编码，返回 `TypedPacket<MsgXxx.Types.S>`，**无 `ErrorCode`、不在 Grain turn 内执行 Gzip**）；
   - 生成 292 个 `s.toPrecompressedTypedPacket()`（专供 13 个缓存 Grain 构建缓存时调用 `NetPacketCompression.packPrecompressed`，编码并对 `> 4 KB` 预压缩一次）；
   - 生成 `s.toNetPacket()`（返回 `NetPacket`，用于 Push/广播）；
   - 生成 **`[ModuleInitializer]`** 方法在程序集加载时自动填充全部 `NetResponseMeta<TS>.MsgCode`（测试零手动初始化样板），并生成静态只读 **`NetProtocolMeta`** 映射表（`msgCode -> (Type CType, MessageParser Parser, Type SType)`），供 `NetHandlerRegistry` 直接消费（消除 `MessageContainer.Descriptor` 启动反射）。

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

**现状基准（实码核实）**：全仓共 **280 个 `Nmh*.cs`**（其中 **59 个纯 `Nmh`**、**221 个直接向 Grain 透传 `connectionId`**）、37 个 Grain 类文件、`Twgs.Grains.Interfaces` 当前对 `CommonProto` **0 引用**（235 处 `connectionId` 接口引用，0 个 `[Reentrant]` Grain）、171 处 `checkIsGuestUserId` 匹配（含 4 处注释，有效约 167 处，混用 `Utils.`/`GhGuest.`）。

**推进策略**：采用 **M2–M8 一次性重构成纯返回 Grain**——`M0` 换 Kestrel、修 `HostedService` 顺序/`BoundedChannel` 背压/服务端 `Timer.cs` UTC 并建 `Twgs.Tests`（可先行独立上线）；`M1a-1` 切 8B 帧头 + 分层下行 Gzip + 无 `ErrorCode` `TypedPacket<TS>` + `[ModuleInitializer]`/`NetProtocolMeta` + Silo 验证；`M1a-2` 上 `NetHandlerRegistry` + 单原子门控 10 步入口（严格 `FrameFlags` 矩阵）+ 确定性机械去样板脚本并删 `NetRequestLimiter.cs`；`M2–M8` 按域一次性将 59 个纯处理器与 221 个 Grain 透传处理器连同对应 Grain 升级为纯返回/turn 内 Mode C 签名（**每切片均可独立上线验证**）；`M9` 切 `StrictRequireRequestId = true` 并退场过渡层。

### 4.1 幽灵泛型 `[Immutable] TypedPacket<TS>`、`TypedReply<TS>` 与正交 `INetService`

1. **`Twgs.Common/src/Net/NetPacket.cs`**：
   ```csharp
   using System.Buffers;
   using System.IO.Compression;
   using Google.Protobuf;
   using Orleans;
   using Twgs.Common.Proto;

   namespace Twgs.Common.Net;

   /// <summary>无类型传输包（Push、广播、发送泵队列；含可选 Gzip 标记，无 ErrorCode 字段）。</summary>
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
   /// 跨 Grain 幽灵泛型包：不含 TS 类型字段，仅以 TS 作编译期消息号标签。
   /// 所有读接口、13 个缓存 Grain 与无多端副作用的单目标命令（~80%）统一返回 Task&lt;TypedPacket&lt;TS&gt;&gt;。
   /// </summary>
   [Immutable]
   [GenerateSerializer]
   public readonly record struct TypedPacket<TS>(
       [property: Id(0)] NetPacket Packet
   ) where TS : IMessage<TS> {
       public ushort               MsgCode      => this.Packet.MsgCode;
       public ReadOnlyMemory<byte> Payload      => this.Packet.Payload;
       public bool                 IsCompressed => this.Packet.IsCompressed;
       public bool                 isEmpty      => this.Packet.isEmpty;
   }

   /// <summary>非泛型显式 RPC 回包目标（Mode C 跨 Grain 传递，含全部多标签页同步写与多人写）。</summary>
   [Immutable]
   [GenerateSerializer]
   public readonly record struct RpcReplyTarget(
       [property: Id(0)] string ConnectionId,
       [property: Id(1)] uint   RequestId,
       [property: Id(2)] ushort ExpectedMsgCode
   );

   /// <summary>由 NetPacket.Generated.cs 的 [ModuleInitializer] 在程序集加载时自动填充的静态消息号映射。</summary>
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

       public bool send(TypedPacket<TS> typedPacket) =>
           this._netService.reply(this._target, typedPacket.Packet);

       public bool sendAndPushOtherTabs(int userId, TypedPacket<TS> typedPacket) =>
           this._netService.replyAndPushOtherTabs(this._target, userId, typedPacket.Packet);
   }

   public static class NetPacketCompression {
       public const int GzipThresholdBytes = 4096;

       /// <summary>
       /// 仅用于 13 个缓存 Grain（20 处缓存）预编码/预压缩一次（零每发送 CPU，ArrayPool 避免多余 LOH）。
       /// 非缓存大响应在 Grain turn 内仅编 Protobuf（toTypedPacket），由 NetClientConnection 发送泵用 ArrayPool 压缩。
       /// </summary>
       public static NetPacket packPrecompressed(ushort msgCode, IMessage msg) {
           var rawBytes = msg.encode();
           if (rawBytes.Length <= GzipThresholdBytes) {
               return new NetPacket(msgCode, rawBytes, false);
           }
           var rented = ArrayPool<byte>.Shared.Rent(rawBytes.Length);
           try {
               using var ms = new MemoryStream(rented, 0, rawBytes.Length, writable: true, publiclyVisible: true);
               using (var gz = new GZipStream(ms, CompressionLevel.Fastest, leaveOpen: true)) {
                   gz.Write(rawBytes);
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

   public static class RpcReplyTargetExtensions {
       public static TypedReply<TS> bind<TS>(this in RpcReplyTarget target, INetService netService) where TS : IMessage<TS> =>
           new(netService, target);
   }
   ```
   - **Protobuf 序列化器与 `Immutable<T>` 边界**：引入官方 `Microsoft.Orleans.Serialization.Protobuf 9.1.2`（`builder.Services.AddSerializer(sb => sb.AddProtobufSerializer())`），**仅用于只读大入参**（如 `Immutable<WoContainer>`、`Immutable<MsgMcrCreateRoom.Types.C>`、上传的 `SpmSave`/`MeMapData`/`RlwSave`，消除 `encode()` → `ParseFrom()` 往返与入参 `Clone()`）**及 `IGrainUser.getPublicInfo()` 批量组装**；**严禁用于普通 RPC 出参**（出参全部在 Grain turn 内直编为 `TypedPacket<TS>`，零 `Clone()`、零跨 turn 可变字段竞态）。
   - **M1a-1 Silo 集成验证与降级预案**：在 `Twgs.Tests` 中启动真实单进程 Orleans Silo，验证 `[Immutable] TypedPacket<MsgXxx.Types.S>`（含嵌套 Protobuf 类型）零拷贝透传、入参 `Immutable<TC>` 引用透传与裸 `IMessage` 深拷贝。若 Orleans 9 对嵌套类型泛型参数存在任何代码生成限制，直接降级为非泛型 `NetPacket(MsgCode, Payload, IsCompressed)` + 进程内断言（保留零 `Clone()`、零大小包切分）。
2. **`Twgs.MainServer/src/Net/RpcContext.cs`**：单一非泛型值/类上下文，封装 `INetService`、`IClusterClient`、`RpcReplyTarget Target`、`ConnectionId`、`RequestId`、可空 `int? RequesterUserId`，提供 `getRequiredUserId()`、`reply(NetPacket)` 与 `replyAndPushOtherTabs(int userId, NetPacket)`。
3. **正交 `INetService`（M1a-1 引入，过渡期保留旧 `send(...)`，M9 删除）**：
   - **Push-only**（恒发 `requestId = 0, FrameKind.Push`）：`push(in ConnectionIdType, NetPacket)`、`push(int userId, NetPacket, excludeConnectionId?)`、`push(in IEnumerable<int>, NetPacket, excludeConnectionId?)`、`pushBroadcast(NetPacket, bool usersOnly, excludeConnectionId?)` 及 `pushAsync(..., Task<NetPacket>, ILogger)` 扩展方法。
   - **显式有序 Reply**：`bool reply(in RpcReplyTarget target, NetPacket packet)` 与 `bool replyAndPushOtherTabs(in RpcReplyTarget target, int userId, NetPacket packet)`。先做 `O(1)` 校验 `packet.MsgCode == target.ExpectedMsgCode`：
     - **`target.RequestId > 0`**：原子调 `connection.tryMarkReplied(target.RequestId)` 后立即以 `FrameKind.Response` 入队 `_sendChannel`（已回包或已关连静默返 `false`）；
     - **`target.RequestId == 0`（M1–M8 旧 `send()` 过渡路径）**：**跳过 `tryMarkReplied(0)`**，直接以 `FrameKind.Push` 入队 `_sendChannel`（防止旧请求命中已迁移处理器时被静默丢包）；
     - `replyAndPushOtherTabs` 严格先 `reply` 再 `push(userId, packet, excludeConnectionId: target.ConnectionId)`。

### 4.2 终态两类处理器契约与 34 个战局执行器

彻底合并小包/大包/缓存签名，全部 280 个处理器终态收敛为 **2 类签名**（彻底废除 `[SyncOtherTabs]` 续体推送与 `NetPacket.ErrorCode`）：

- **第一类 · 统一强类型预编码包型（约 80%，含读接口、13 个缓存 Grain 与无多端副作用的单目标命令）**：
  - 签名：`Task<TypedPacket<MsgXxx.Types.S>> handle(this MsgXxx.Types.C msg, RpcContext ctx)`。
  - 编译期锁定响应消息号（含 13 个缓存 Grain 缓存 `TypedPacket<MsgXxx.Types.S>?`）、零出参 `Clone()`、零主观大小包划分；`TypedPacketInvoker<TC, TS>` 只做一次 `reply(target, pkt.Packet)`，不承担任何跨标签页推送职责。
- **第二类 · Turn 内显式有序回包型（Mode C + 登录 9 推，约 20% / ~55 个）**：
  - 签名：`Task handle(this MsgXxx.Types.C msg, RpcContext ctx)`。
  - **原 `[SyncOtherTabs]` 多标签页同步写（~25 个）**：统一升级为 Mode C，将 `RpcReplyTarget target` 传入 Grain（包括将原本纯 `Nmh` 层转发的多标签页写如 `NmhUserSetNickname` 下沉至 `GrainUser.exeUserSetNickname(RpcReplyTarget target, ...)`），在**单线程 Grain Turn 内**原子完成状态变更 + `reply.sendAndPushOtherTabs(userId, res.toTypedPacket())`（错误分支只调 `reply.send(...)`）——**同端 `burst=2` 连点与跨标签页乱序概率从极低降为数学上 `0`**。
  - **登录例外（不扩散 `RpcReplyTarget`）**：`GrainUser.exeUserLogin` / `exeUserSilentLogin` 直接返回携带 `TypedPacket<MsgUserLogin/SilentLogin.Types.S>`（或已克隆 `UserSelfInfo?`）与登录态的结果对象，由 `UserHandlers` 先 `ctx.reply` 再发 9 条登录初始化推送。
  - **多人/严格序写 Grain（~30 个）**：房间写操作、聊天 + `MsgChatUpdateReadProgress`、`GrainAutoTourney.exeAtSet*`、`GrainMpwWar.exeMpwExecuteWarOperation` 等将 `string connectionId` 替换为非泛型 `RpcReplyTarget target`；方法入口一行 `var reply = target.bind<MsgXxx.Types.S>(this._netService);`，所有早退错误与成功分支全部调 `reply.send(res.toTypedPacket())` / `reply.sendAndPushOtherTabs(...)` 再触发后续 Push 或自动行动（刻意不用 Orleans `RequestContext` 隐式传参，防 fire-and-forget 泄漏上下文）。

**34 个战局操作执行器（`Common.postProcessMpwWarOperation`，M6）**：
- `MessageCreator` 返回 `MsgMpwExecuteWarOperation.Types.S`；删除 `Executor.sendResponseForError`（错误直接返带 `WarId` 的错误 `TypedPacket<MsgMpwExecuteWarOperation.Types.S>`，顺带修复 Bug #4）。
- `GrainMpwWar.exeMpwExecuteWarOperation` 只读入参改为 `Immutable<WoContainer>`；`postProcessMpwWarOperation` 不再落库前直调 `netService.push`，新增 `int? requesterUserId, string? excludeConnectionId` 并返回 `(HalfwayActions, RequesterReply, PlayerPushes)`；发起者离线也生成迷雾视角 `requesterReply`，同时追加 `(userId, excludeConnectionId, packet)` 推其余标签页。
- 执行顺序固定 4 步：1. MySQL 落库 → 2. `reply.send(requesterReply)`（或错误分支） → 3. 遍历 `playerPushes` 推其余标签页/玩家 → 4. `_ = this.AsReference<IGrainMpwWar>().checkAndHandleAutoActionRecursively();`（`requesterUserId: null`，Op N+1 绝不抢跑）。

### 4.3 `NetHandlerRegistry`、M1a-2 机械脚本与 `NetClientConnection`

1. **`Twgs.MainServer/src/Net/NetHandlerRegistry.cs`**：
   - 替代原 644 行手工编号 `NetRequestLimiter.cs`（283 条中 236 条为默认 `(2, 1)`，曾诱发 `62/63` 颠倒与 `122/487` 死项）。
   - **M1a-2 确定性机械 Roslyn AST 脚本（仓库外临时脚本，用后删除）**：只做 100% 确定性的机械迁移，**不做启发式纯 `Nmh` 方法体改写**：
     1. 解析 `NetRequestLimiter.cs` 与全部 280 个 `Nmh*.cs`，自动标注 `[AllowAnonymous]`（精确 8 处）、`[ForbidGuest]`（约 167 处有效拦截，兼容 `Utils.`/`GhGuest.` 并忽略 4 处注释）与 `[RateLimit(...)]`（校验 `maxBurst >= 1`）；
     2. 剥离顶部 ~995 段机械样板（280 处 `checkAndUpdateLimiter`、272 处 `getUserId`、272 处 `updateLastActivityTimestamp()`、~167 处有效游客拦截）；
     3. 按域收敛为 ~20 个 `[NetHandler]` `*Handlers.cs` 文件（如 `UserHandlers.cs`、`McrRoomHandlers.cs`、`MpwHandlers.cs`），**暂保持 `LegacyHandlerInvoker<TC>` 签名**（59 个纯处理器与 221 个 Grain 透传处理器统一在 M2–M8 随域清晰重构）；
     4. 当场删除 `NetRequestLimiter.cs` 与旧 1 参数 `checkAndUpdateLimiter`（顺带统一单消息限流回 `0000`、全局回 `0001`，修正 `NmhUserGetPublicInfoArray`、`NmhNormalMapGetBriefData`、`NmhMpwExecuteWarOperation` 等误发 `0001` 的历史不一致；建议同时在 M1a-2 提前将 `MsgUserGetPublicInfoArray`、`MsgNormalMapGetBriefDataArray`、`MsgReplayGetReplayInfoArray` 放宽到位）。
   - **特性策略**（以 `ushort msgCode` 为桶键，`0` 为全局桶 `(50, 25)`；默认 `RequiresAuth = true`、`ForbidGuest = false`、`RateLimit = RateLimitTier.Default`）：
     - `[AllowAnonymous]`（8 个）：`MsgCommonHeartbeat`、`MsgCommonLatestConfigVersion`、`MsgUserLogin`、`MsgUserLogout`、`MsgUserRegister`、`MsgUserRequestPasswordVerificationCode`、`MsgUserResetPasswordWithEmail`、`MsgUserSilentLogin`；
     - `[ForbidGuest]` 在启动期断言与 `[AllowAnonymous]` 互斥；
     - `RateLimitTier`：`Default = (2, 1)`、`HighFreqRead = (20, 10)`、`BatchRead = (20, 10)`、`SlowWrite = (1, 1/4)`、`Cooldown30s = (1, 1/30)`、`Cooldown200s = (1, 1/200)`，保留 `[RateLimit(maxBurst, recoveryPerSec)]` 供心跳等特例使用；强制 `maxBurst >= 1`（退役 `1/5`、`1/100`）；M2 将 `MsgUserGetPublicInfoArray` 标为 `BatchRead` 并放宽 `MsgNormalMapGetBriefDataArray`，M6 放宽 `MsgReplayGetReplayInfoArray`（也可在 M1a-2 提前放宽）。
   - **启动期构建**：直接读取 `ProtoGenerator` 生成的静态只读 **`NetProtocolMeta`** 表（**零 `MessageContainer.Descriptor` 启动反射**）→ 扫描 `[NetHandler]` `*Handlers.cs` 用 `Delegate.CreateDelegate` 绑定 **`TypedPacketInvoker<TC, TS>`**、`ExplicitReplyInvoker<TC>`（及 M1a-2–M8 过渡期 `LegacyHandlerInvoker<TC>`）写入 `IHandlerInvoker?[maxMsgCode + 1]` → 启动期 fail-fast 校验 100% 覆盖、无重复、互斥与 `maxBurst >= 1`。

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
   - **在途请求表 `_inFlightRequestIds`**：`ConcurrentDictionary<uint, byte>`（`0 = Pending, 1 = Replied`）+ `Interlocked _inFlightCount` + `MaxInFlightRequests = 64`（或 `128`），提供 `tryCheckInFlightForReceive`、`tryEnterInFlightRequest`、`tryMarkReplied`、`hasReplied`、`leaveInFlightRequest`、`clearInFlightRequests`。
   - **活跃时间节流槽**：`long _lastReportedUserActivitySec;`（`Interlocked.CompareExchange` 保证间隔 `>= 15s` 才发 `[OneWay]` `IGrainUser.setLastActivityTimestamp`）。
   - **接收循环 `RunReceiveLoopAsync`**：绑定 `_receiveCts.Token`；每连接常驻 `byte[4096]` 单帧快路径；分片或 `> 4 KB` 用 `using PooledBufferWriter : IDisposable`（~40 行，`ArrayPool<byte>.Shared`，上限 `16 MB`）；停服态静默丢业务帧，非 `Binary` 直接关连。
   - **严格 FIFO `BoundedChannel` 发送泵 + 满队列背压 + 发送泵压缩 + 四态 `_closeState`**：
     - 容量 `512`（或 `1024`），`SingleReader = true, SingleWriter = false`（严禁拆优先级队列）。**背压契约**：有序 WS 通道绝不可静默丢帧——一旦 `TryWrite` 返回 `false` 或单次 `ws.SendAsync` 超时（链接 `15–30s` 写超时 CTS），立即调 `abort()` 踢掉慢/僵尸连接，交客户端重连走 `SyncWar`。
     - **分层压缩与零 LOH 发送**：预压缩缓存包（`packet.IsCompressed == true`）直接置 `flags |= 0x04` 写出（零 CPU）；非缓存大包（`!packet.IsCompressed && packet.Payload.Length > 4096`）从 `ArrayPool<byte>.Shared` 租 `8 + raw.Length` 单块缓冲，预留 `[0..7]` 帧头并将 `Payload` 直接 Gzip 写入 `[8..]`，压缩后更小则回填 8B 头并置 `0x04` 单次 `SendAsync` 后归还；若不可压缩（`NotSupportedException` 或 `>= raw.Length`），`<= 65_536` 合并写出，`> 65_536` 复用固定 `byte[8]` 两次 `SendAsync`（零 LOH）。
     - 四态 `Open(0) / GracefulDraining(1) / Aborted(2) / TransportClosed(3)` + `_closeInvoked` 单次守卫：`closeGracefully()` CAS 至 `GracefulDraining`、`TryComplete()` + `clearInFlightRequests()`，等泵排空（`1–2s` 超时则 `abort()`），`finally` 唯一调 `CloseOutputAsync` 后 **`_receiveCts.CancelAfter(500ms)`**（避免 `RST` 吞维护广播）；`abort()` 立即取消双 CTS 并 `Abort()`；`onTransportClosed()` 切至 `TransportClosed`。

### 4.4 `Program.cs` 现代托管、单原子停机门控、永久 `Twgs.Tests` 与 Blob 备忘

1. **M0 范围（可独立先行上线验证）**：
   - `Twgs.MainServer.csproj` 移除 `TouchSocket`、`TouchSocket.Http`；`Program.cs` 切为 `WebApplication.CreateBuilder(args)` + `builder.Host.UseOrleans(...)` + `ShutdownTimeout = 10s`（对齐 `PM2_KILL_TIMEOUT`）+ `await app.RunAsync()`。
   - **`HostedService` 严格注册顺序（停机逆序必改）**：现状 `Program.cs` 把 `AddHostedService<NetService>()` 写在 `UseOrleans(...)` 之前，按 Generic Host 逆序停机会导致 **Orleans Silo 先于 `NetService` 停机**，`StoppingAsync` 排空与 `IGrainUser.updateOnLogout` 全部报错。必须严格按以下顺序注册：
     1. `WebApplication.CreateBuilder(args)`（Kestrel 最先注册 → 最后停）；
     2. `builder.Host.UseOrleans(...)`（Silo 居中 → 后于 `NetService` 停）；
     3. `builder.Services.AddHostedService<NetService>(...)`（**最后注册 → 最先执行 `StoppingAsync`**，此时 Kestrel 与 Silo 均存活）。
   - **修复服务端 `Twgs.Common/src/Helpers/Timer.cs` 时间戳漂移**：`getCurrentTimestamp()` 改为直读 `(uint)DateTimeOffset.UtcNow.ToUnixTimeSeconds()`，取消 `System.Threading.Timer` 回调内的 `++Timer._currentTimestamp` 累加（根除服务长跑多日后的双端校时源头漂移）。
   - `appsettings.json` 含 `"ServerUrl": "wss://0.0.0.0:4001"`（Kestrel `UseUrls` 不接受 `wss://`）：解析端口并用 **`kestrel.ListenAnyIP(port, ...)`**，配置证书时用 `X509CertificateLoader.LoadPkcs12FromFile` 挂载；若前置反代按需配置 `UseForwardedHeaders`。
   - `app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(20), KeepAliveTimeout = TimeSpan.FromSeconds(15) });`（移除原 20s 激进业务帧踢人逻辑）；`app.MapGet("/health", () => Results.Ok("ok"));`；WS 请求交 `netService.HandleWebSocketAsync(context)`。
2. **`NetService` 实现 `IHostedLifecycleService` + 单原子 `long _gateState` 排空门控**：
   - `ConcurrentDictionary<string, Task> _activeConnectionTasks` 登记每条 `HandleWebSocketAsync` 生命周期任务，各连接 `finally` 内 `await IGrainUser.updateOnLogout(...)` 并注销。
   - **单原子停机门控**（bit 62 为 `StoppingFlag`，低位为在途计数；消除弱内存序 ARM64 store-load 重排与空载停机白等 3s）：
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
   - **`.NET PeriodicTimer` 替代静态 `Timer.AddTickListener`**（原列表非线程安全且无退订；绑定 `_timerCts`，负责每日 `deleteExpiredMessages` 与可选宽松空闲兜底）。
   - `StoppingAsync(CancellationToken ct)`：取消 `_timerCts` 并等待定时任务退出 → `pushBroadcast(MsgCommonServerDisconnect, usersOnly: false)` → `await DrainHandlersAsync(TimeSpan.FromSeconds(3), ct)` → **并发扇出**调用所有连接的 `closeGracefully()`（`Task.WhenAll(...)`，严禁串行 `foreach await`）→ `await Task.WhenAll(_activeConnectionTasks.Values).WaitAsync(TimeSpan.FromSeconds(4), ct)`（超时/取消补调 `AbortRemainingConnections()`），总耗时严格 `< 10s`。
3. **永久后端测试工程 `Twgs.Tests`（M0 创建并加入 `TinyWarsGameServerCs.sln`）**：替代“写完即删”的临时测试，长期承载 Kestrel 传输、单原子门控、双桶限流、`NetHandlerRegistry`、真实单进程 Orleans Silo（`TypedPacket<TS>` & 入参 `Immutable<TC>`）以及 6 处 Bug 回归测试，统一以 `dotnet test Twgs.Tests --verbosity quiet` 执行。
4. **独立后续轨道 · 公开大 Blob 卸载备忘（不归属 M0–M9）**：`hasMrwFogRule`/`hasMrwNonFogRule` 与下行 Gzip 已缓解主线压力；未来若需将 `MapRawData` / `ReplayData` 移出 Orleans，只需替换对应 `ReadResource` 的 `fetcher`（首选静态文件/对象存储 + CDN；若走 Kestrel 端点须齐备 `AddRateLimiter`、`AddResponseCompression`、多源 CORS、地图 `v == currentModifiedTime` 校验、录像 bounded 缓存 + single-flight 与 Cloudflare `/api/*` Cache Rule）。

### 4.5 入站 10 步统一守卫与派发（M1a-2 全量启用）

接收循环对每条完整二进制帧在无中间 `await` 同步路径内执行步骤 1–9（零 `IsLegacy` 旁路）：
1. **单原子停服门控**：`if (!TryEnterHandlerGate()) return;`（步骤 2–9 任意早退均调 `ReleaseHandlerGate()`）。
2. **帧长守卫**：`span.Length < 8` 丢弃。
3. **解析 8B LE 帧头**：读 `requestId`、`msgCode`、`flags`、`reserved`，切片 `cSpan = span[8..]`。
4. **前置在途检查（`0003`/`0005`）**：`requestId > 0` 时调 `tryCheckInFlightForReceive`；重复 ID 记 `Warning` 并强制以 `requestId = 0` 回 `SystemError(0003)`，超并发回 `SystemError(requestId, 0005)`。
5. **严格 `FrameFlags` 矩阵与 `requestId == 0` 校验**：
   - 恒拒收（回 `SystemError(requestId, 0004)`）：置 `Compressed (0x04)` 位、任何非零预留/高位（`flags & 0xF8 != 0`）、上行 `FrameKind.Response (2)` / `FrameKind.SystemError (3)`，以及 `FrameKind.Request (1)` 配 `requestId == 0`；
   - `FrameKind.Push (0)` 配 `requestId == 0`：**仅在 `!StrictRequireRequestId`（M1–M8 过渡期）放行**；当 `StrictRequireRequestId == true`（M9）时，一切 `requestId == 0` 均回 `SystemError(0, 0000)`。
6. **单次 `O(1)` 查表 + 单调时钟双桶限流**：未命中回 `0004`；限流拒收回 `SystemError(requestId, rejectedCode, retryAfterMs)`（单消息 `0000` / 全局 `0001`）。
7. **鉴权 + `[ForbidGuest]` + `[OneWay]` 15s 节流活跃更新**：未登录回 `Common_UserNotLoggedIn_0000`；游客拦截回 `UserGuestPrivilege_0000`；间隔 `>= 15s` 调 `[OneWay] IGrainUser.setLastActivityTimestamp(nowSec)`。
8. **同步解析 `C` 载荷**：失败（`InvalidProtocolBufferException`）回 `0004`。
9. **登记在途槽位**：`requestId > 0` 时调 `tryEnterInFlightRequest(requestId)` 双检兜底。
10. **托管执行 `handleWithGuardAsync`（接管门控计数所有权）**：
    - `finally` 内执行 `leaveInFlightRequest(requestId)` 与 `ReleaseHandlerGate()`；
    - **`TypedPacketInvoker<TC, TS>`**：调用 `reply(target, pkt.Packet)`（过渡期 `target.RequestId == 0` 由 `reply` 按 `FrameKind.Push` 发送；多标签页写已全部迁入 Grain turn 内 Mode C）；
    - **`ExplicitReplyInvoker<TC>`**：结束后检查 `hasReplied(requestId)`，仅在未发送且连接仍为 `Open` 态时兜底回 `0002`（非 `Open` 连接静默跳过且不刷 `Error` 日志）；
    - `catch (Exception)` 连接仍为 `Open` 时回 `0001`。

### 4.6 6 处既有后端 Bug、摘要标志位与 20 处预编码缓存

1. **6 处既有后端 Bug**：
   1. **Bug #1（M2）· 批量真并发、冷启动保护与 N+1 SQL**：原 `NmhUserGetPublicInfoArray` / `NmhNormalMapGetBriefDataArray` 的 `foreach (id in ids.AsParallel()) { await ... }` 实为串行且 `checkHasUser` 最多 100 次 N+1 查询。改为：`UserHandlers` 单批 `<= 100` + 单次 SQL `WHERE UserId IN (...)` + `Task.WhenAll(...)`（`IGrainUser` 收敛 `_invalidatePublicInfoCache()` 统一清 14 处缓存失效点，同时暴露 `getPublicInfoPacket()` 返 `Task<TypedPacket<MsgUserGetPublicInfo.Types.S>>` 供单查、`getPublicInfo()` 返 `Task<UserPublicInfo>` 供批量组装）；`NormalMapHandlers` 单批 `<= 100` + `Parallel.ForEachAsync(..., MaxDegreeOfParallelism = 16)`。
   2. **Bug #2（M3）· `GrainChatMapReview.exeChatAddMessage`（L64–L79）**：先 `reply` 发起者，广播用 `excludeConnectionId` 排除发起连接。
   3. **Bug #3（M3）· `NmhGmUpdateReplayInfo`（L53–L64）**：置 `isGenerating = true` 后立即返 ACK，后台循环 `try/finally` 重置标记。
   4. **Bug #6（M4）· `Grain{Mcr,Ccr,Mfr}Room.exeGetRoomPlayerInfo` 失效房间双包冲突**：固定回单包成功响应 `ErrorCode = 0, RoomId = roomId, RoomPlayerInfo = null`（[McrRoomInfoPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiCustomRoom/view/McrRoomInfoPanel.ts#L375-L384) 依赖此包自动关窗）。
   5. **Bug #5（M5）· `NmhAtSetBootTimer.cs:64`**：误写 `MsgAtSetName` 改为 `MsgAtSetBootTimer.Types.S`（`TypedPacket<MsgAtSetBootTimer.Types.S>` 编译期根除）。
   6. **Bug #4（M6）· `GrainMpwWar.exeMpwExecuteWarOperation` + `Executor.executeAndRespond`**：返带 `WarId = war.getWarId()` 的错误 `TypedPacket<MsgMpwExecuteWarOperation.Types.S>`，消除重复错误包。
   - *摘要标志位（M2）*：`Twgs.Common/src/ProtoHelpers/PhMapNormalMapBriefData.cs` `create()` 遍历 `templateWarRuleArray` 显式写 `hasMrwFogRule` 与 `hasMrwNonFogRule`。
2. **保留的 13 个 Grain / 20 处预编码 `TypedPacket<MsgXxx.Types.S>?` 缓存**（构建时均调用 `toPrecompressedTypedPacket()`，自动含 `> 4 KB` 预压缩 Gzip，零重编码、零每发送压缩 CPU、零深拷贝、编译期校验类型）：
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

1. **`src/Logger.ts` & `src/networks/WebsocketConnection.ts`**：
   - `Logger` 新增 `checkIsLogEnabled(): boolean`（仅在开启时调 `toJson()`）。
   - 发送分配 `8 + payload.byteLength` 小端写头（`flags` 绝不置压缩位）。
   - 接收校验 `byteLength >= 8`；若 `requestId !== 0 && !hasPendingRequest(requestId)` 则**零解压、零解码直接丢弃**（覆盖已 `aborted` 与已 `timeout` 的过期回包）；若 `(flags & 0x04) !== 0` 则在 `try/catch` 内使用既有依赖 **`pako.ungzip(body)` 同步解压**（**严禁使用异步 `DecompressionStream`**，否则后续小帧会抢在解压完成的异步大帧之前派发，破坏 WS 严格 FIFO 因果序），随后 `decodeResponsePayload(msgCode, rawBody)`。
2. **`src/networks/Manager.ts`**（零 `LegacyEventSink`、零业务消息名硬编码、移除 `MessageContainer` 与 `MsgMpwCommonHandleBoot` 导入）：
   - 通用零分配 `getResponseErrorCode(sData)`（消除每包 `sData.toJson()`）；`NetworkRequestErrorKind = "system_error" | "business_error" | "not_connected" | "disconnected" | "timeout" | "aborted"`（`system_error` 带顶层 `errorCode` 与 `retryAfterMs?: number`，`business_error` 带强类型 `MsgXxx.S`）。
   - `request(...)` 使用基于 `EmptyRequestMsgName` / `NonEmptyRequestMsgName` 的严格双重载；分层超时（读 `15_000 ms` / 写 `30_000 ms` / 大包写 `60_000 ms`）；`AbortSignal` 仅用于只读查询（写命令严禁透传 UI `signal`）。
   - **超时处理（无迟到提交队列 + 关键写自动 `SyncWar`）**：写请求超时且 WS 仍 `OPEN` 时触发一次短超时（`3–5s`）心跳探活——链路半开立即 `forceReconnect()` 走重连同步（如 `SyncWar`）；逾期的 `requestId` 事后回包一律零解码丢弃（防止重提后旧响应把本地新状态覆盖回旧值）。**对事件流/状态机写命令（M6 `MsgMpwExecuteWarOperation` 等）**，一旦捕获 `"timeout"` 且连接仍存活，**必须主动触发一次 `SyncWar`**，杜绝 DB 抖动晚到落库后响应被丢弃导致客户端永久分叉；其余普通写按需 `invalidate` 权威状态。
   - **重入安全顺序**：`dispatchDecoded` 收到 `FrameKind.Response` 且 `errorCode == 0` 时**先从 `_pendingRequests` 删除 `requestId`**，再同步执行 `onResponseCommit(data)` 与 `resolve(data)`。
   - `onPush<K>(msgName, cb)` 仅订阅 `FrameKind.Push`（返回退订函数）；**新增 `onAnyPush(cb: (msgName, sData) => void): () => void`** 供 `Networks_Rpc` 驱动三阶段统一 Push 管线（`Manager.ts` 保持零业务/零 `LegacyEventSink` 依赖）；断线/销毁立即 reject 全部在途为 `"disconnected"`。
   - **Toast 策略**：同时移除 `0001` 与 `MsgMpwCommonHandleBoot` 全局豁免——仅当显式 `suppressErrorToast: true` 时静音（后台读模型、`requestWithRetry` 非末次重试、M6 `HandleBoot` 调用点显式传入）；**M1–M8 过渡期内，对 `requestId === 0` 的限流 `SystemError`（`0000`/`0001`）暂静音**（保未迁移旧域不狂弹 Toast，M9 随 `send()` 同删）；`not_connected` 弹 A0014；`timeout`/`aborted`/`disconnected` 不弹。
   - **显式 `forceReconnect()`**：遵守 `checkCanAutoReconnect()`，取代重载调 `init()`。
   - **DEV 可观测性**：DEV 分支内置 ~40 行环形缓冲区 `window.__TW_NET_INSPECTOR__`（最近 200 条 `{ reqId, msgName, kind, rttMs, reqBytes, rawBytes, compressed, errorCode }`）。
   - M1a-1–M8 保留 `@deprecated send()`（`requestId = 0, FrameKind.Push`），M9 删除 `send()` 与 `getMessageName()`。
3. **`src/networks/Retry.ts`（`Networks_Retry`，唯一重试层）**：
   - `createConcurrencyLimiter(maxConcurrent)` + `backgroundRequestLimiter`（默认 `16`），包裹单次 `Networks_Manager.request()` 尝试（微批场景下置于 `createBatchLoader` 之下）。
   - 导出 `shouldRetryNetworkError(error, failureCount)`（重试 `0000`/`0001`/`0005`，默认上限 `5`，不对 15s `timeout` 重试，`retryAfterMs > maxAutoRetryWaitMs` 默认 `10_000 ms` 立即 fail-fast）与 `computeRetryDelayMs(failureCount, error)`（`retryAfterMs <= 10_000` 取 `max(100, retryAfterMs) * (0.9..1.1)`，否则指数退避 `1_000..8_000 ms` + 抖动），以及 `withRetry` / `requestWithRetry`（非末次自动 `suppressErrorToast: true`）。
4. **`src/timer/TimerModel.ts`（M2）**：
   - 无漂移时钟：校时记录 `_serverTimeOffsetMs = serverTimestamp * 1000 - Date.now()`，`getServerTimestamp()` 按 `Math.floor((Date.now() + _serverTimeOffsetMs) / 1000)` 实时求值（消除后台节流漂移）。
   - Visibility-aware + `window` `"online"` 心跳循环：`hidden` 暂停应用心跳（靠 RFC 6455 Pong 保活）；`visible` 前台超时调 `forceReconnect()`；切回 `visible` 或触发 `"online"` 立即发 5s 短超时探活；向 `Networks_Manager` 注册写超时探活钩子。
5. **渐进 ESLint 与 `AppCore.ts`**：`eslint.config.ts` 对核心/已迁目录启用 `projectService: true` + `@typescript-eslint/no-floating-promises` + `@typescript-eslint/no-misused-promises`（M1b：`src/networks/**`、`src/appSessions/AppCore.ts`；M2–M8 扩围；M9 覆盖全部非 legacy 核心模块）；[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L413-L440) `unhandledrejection` 豁免 `NetworkRequestError`（DEV `console.error` / PROD `Logger.warn`），私聊上报静默 `.catch(() => {})`。

### 5.2 必须保留 Push 监听的消息分类清单

| 类别 | 消息列表 |
| :--- | :--- |
| **10 个纯推送（无 `C`）** | `MsgCommonError`、`MsgCommonServerDisconnect`、`MsgMpwCommonBroadcastGameStart`、`MsgMrrDeleteRoomByServer`、`MsgMmrDeleteRoomByServer`、`MsgAtrDeleteRoomByServer`、`MsgMailGetAllMailArray`、`MsgMailGetMail`、`MsgCampaignGetScore`、`MsgRlwLevelClearValidated` |
| **登录附带推送（9 推）** | `MsgMailGetAllMailArray`、`MsgMrrGetMaxConcurrentCount`、`MsgMrrGetBannedNormalMapIdArray`、`MsgMrrGetBootTimerDaysRange`、`MsgMmrGetMaxConcurrentCount`、`MsgMmrGetBannedNormalMapIdArray`、`MsgMmrGetBootTimerDaysRange`、`MsgBroadcastGetAllMessageIdArray`、`MsgMmGetReviewingMaps` |
| **多端/多标签页状态同步** | `MsgUserCompleteAccount`、`MsgUserSetNickname`、`MsgUserSetDiscordInfo`、`MsgUserSetSettings`、`MsgUserSetRelation`、`MsgUserSetAvatarId`、`MsgUserSetMapEditorAutoSaveTime`、`MsgUserSetCoBgmSettings`、`MsgUserSetSceneBgmSettings`、`MsgUserSetShowMedalIdArray`、`MsgUserModifyFavoriteReplayIdArray`、`MsgUserRequestEmailVerificationCode`、`MsgUserVerifyEmail`、`MsgUserSetMapRating`、`MsgUserGetPublicInfo`、`MsgUserGetBriefInfo`、`MsgGmSetUserPrivilege`、`MsgUserLogout`、`MsgMailDeleteMail`、`MsgMailSetIsNew`、`MsgReplaySetSelfRating`、`MsgCampaignValidateWar`、`MsgAtRegister`、`Msg{Mrr,Mmr}SetMaxConcurrentCount`、`Msg{Mrr,Mmr}SetBannedNormalMapIdArray`、`Msg{Mrr,Mmr}SetBootTimerDaysRange` |
| **聊天/广播/公共目录/管理** | `MsgChatAddMessage`、`MsgChatDeleteMessage`、`MsgChatUpdateReadProgress`、`MsgBroadcastGetAllMessageIdArray`、`MsgMapGetMapTag`、`MsgNormalMapGetBriefDataVersion`、`MsgReplayGetInfoVersion`、`MsgCmGetDesigningCampaignIdArray`、`MsgRmGetDesigningCampaignIdArray`、`MsgAtGetPhaseInfo`、`MsgAtGetTourneyInfo`、`MsgAtGetGlobalSettings`、`MsgAtGetFullBracketInfo`、`MsgAtGetFullMapInfo`、`MsgAtGetUserArray`、`MsgAtGetRegistrationInfo` |
| **房间与战局/时间戳同步** | `Msg{Mcr,Mfr,Ccr}GetJoinedRoomIdArray`、`Msg{Mcr,Mfr,Ccr}GetRoomStaticInfo`、`Msg{Mcr,Mfr,Ccr}GetRoomPlayerInfo`、`Msg{Mcr,Mfr,Ccr}ExitRoom`、`Msg{Mcr,Mfr,Ccr}DeleteRoom`、`Msg{Mrr,Mmr,Atr}GetJoinedRoomIdArray`、`Msg{Mrr,Mmr,Atr}GetRoomPublicInfo`、`Msg{Mrr,Mmr,Atr}SetBannedCoIdArray`、`Msg{Mrr,Mmr,Atr}SetSelfSettings` 及 6 类房间其余状态/玩家变更与删除通知；`MsgMpwExecuteWarOperation`、`MsgMpwCommonMarkGrid`、`MsgMpwCommonSetGridMarkList`、`MsgMpwCommonSetHiddenGridMarkTypeIdList`、`MsgMpwCommonGetWarTimestamp`、`MsgMpwWatchGetIncomingInfo`、`MsgMpwWatchGetOutgoingInfo`、`MsgMeGetMapDataTimestamp`、`MsgCampaignGetMapTimestamp`、`MsgRlwGetMapTimestamp` |

> **非 Push 核查**：`MsgMmReviewMap`、`MsgNormalMapGetAllEnabledBriefDataVersions`、`MsgReplayGetAllInfoVersions`、`MsgCampaignGetAllMapTimestampArray`、`MsgRlwGetAllMapTimestampArray` 均为纯 1:1 回复。

### 5.3 零依赖原生 Promise `ReadResource` 与批量 L2 / 微批（M2 起）

1. **隔离旧工厂、零依赖重写 `src/auxiliaryTypes/ReadResource.ts`（~220–260 行）**（原实现移至 `LegacyReadResource.ts`，M9 删除）：
   - 保留完整契约：`getSnapshot`（冻结引用稳定快照，兼容未来 React ~15 行 `useReadResource` / `useSyncExternalStore`）、`subscribe`/`subscribeAll`、`load(key, boolean | { force: "coalesce" | "restart" })`、`loadOrThrow`、`ensureLoaded`、`invalidate`/`invalidateAll`、`setData`、`updateIfPresent`/`updateOrInvalidate`（同步不可变并 bump `revision`）、`abortPending`、`clearMemory`、`hasKey`。
   - **per-key 单调 `mutationEpoch`（封死 Push 竞态）**：`setData`/`updateIfPresent`/`updateOrInvalidate`/`invalidate`/`clearMemory` 均递增该 key 的 `mutationEpoch`；在途 `load()` 完成时若发现 `mutationEpoch` 已变化，丢弃过期结果（既不覆写内存，也不触发 `afterCommit`/IDB 落盘）。
   - **注入 `hydrate` 回调**：`fetcher(key, { signal, hydrate })` 允许 `createVersionedIdbFetcher` 在 IDB 命中过期数据时调 `hydrate(staleLocalData)`（受 `mutationEpoch` 守卫）发布中间态 `{ status: "ready", data: staleLocalData, isStale: true, isFetching: true }`。
   - **其余核心**：single-flight `Map`、每 key `AbortController`、`staleTime` TTL（默认 `Infinity`）、断线/取消回滚不污染 `status: "error"`、可选 `maxEntries` LRU（仅在 `load`/`setData` 更新热度，严禁在 `getSnapshot` 重排）。
2. **正交 L2 持久化原语与 `IndexedDbAccessor.ts` 改造**：
   - **`Store1.setMany(entries)` 批量事务**：在 `src/localData/IndexedDbAccessor.ts` 为 `Store1` 新增单条 `readwrite` 事务批量 `put` 接口（800 条摘要落盘从 800 次独立刷盘降为 ≤8 次）。
   - **禁用大 Blob Store 的无界强引用内存缓存**：移除/关闭大 Blob Store（`StoreNormalMapRawData`、`StoreMpmFullReplayData`、`StoreSpmReplayData`、`StoreMpwOngoingWarData`、`StoreMpwHalfwayReplayData`、`StoreMpwWatchWarData`、`StoreCampaignMapRawData`、`StoreRlwMapRawData`、`StoreSpmWarSaveSlotFullData`、`StoreMeFullData`、`StoreRlwUserSave`）上的 `Store1/Store2._cache`，由 `ReadResource` 担任唯一受控 L1 缓存，确保 `maxEntries` LRU 淘汰后对象真正可被 GC。
   - **`KeyedWriteBehindQueue`（~30 行）**：per-`cacheKey` 最多 1 个在途 `writeLocal` + 1 个 `pendingLatest` 合并槽位（可按 store 合并批量走 `setMany`）。凡 `user` 域资源（如 [MeModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/models/MeModel.ts#L45-L54)）必须在同步写入期捕获 `userId`（或将 `userId` 纳入 `KeyType`），严禁在异步 `writeLocal` 内动态读 `Users_Model.getSelfUserId()`。
   - **`createVersionedIdbFetcher`（~70 行）**：线性串联 `getVersion` → `readLocal` → `isLocalFresh` → 可选 `ctx.hydrate(staleLocal)` → 远端拉取 → `KeyedWriteBehindQueue.enqueue`。
3. **外置 `src/networks/RpcReadResource.ts`**（零 `Notifications_Dispatcher` 导入，走 `LegacyEventSink`）：
   - `createMemory`/`createLayered` 组合 `createVersionedIdbFetcher` + `Networks_Retry.requestWithRetry`（单 key 与分块批量统一只经此处重试一次，零双重重试）+ `suppressErrorToast: true` + 可选 `legacyEventMsgName`。
   - **全集目录批量水合（消除 800 次单条 IDB 事务与定时器切窗）**：`NormalMapBriefDataResource`（M2）与 `ReplayInfoResource`（M6）保留单条 `readonly` 事务 `getAllDataDict()` 批量水合 + 内存 diff + 直接 `await` 分块 `<= 100` RPC + `Store1.setMany()` 单事务批量落盘，用 `async/await` 直接消灭空 Barrier `_briefDataArrayAccessor` / `_replayInfoArrayAccessor`（不靠 `10–15ms` 定时器猜窗）。
   - **微批 `createBatchLoader`（~60 行，默认 `batchWindowMs = 0` 走 `queueMicrotask`）**：收编纯内存资源 `UserPublicInfoResource`（M2）及按需突发查询；`backgroundRequestLimiter` 置于 `createBatchLoader` 之下；`maxBatchSize <= 100`；超 100 拆块**按块独立 settle**；空洞 ID 写 `null`；引用计数 `AbortController`。
   - `UserPublicInfoResource` 的 `afterCommit` 拆包补派 `"MsgUserGetPublicInfo"` 兼容 5 个旧面板（`UserPanel`、`UserProfileSettingsPanel`、`UserSettingsPanel`、`UserMpwStatisticsPanel`、`UserWarHistoryPanel`）。
4. **7 处空 Barrier 拆除与 manifest 派生断言**：M2 拆 `NormalMapModel._briefDataArrayAccessor`；M6 拆 `RwModel._replayInfoArrayAccessor`；M7 拆 `SpmModel._dataArrayAccessor`、`MeModel._dataArrayAccessor`、`Campaigns_Mains_Provider._campaignMapRawDataArrayAccessor`；M8 拆 `RogueLike_Mains_Provider._levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`。终态 `entries = 83`、`public = 58`、`user = 25`、`ReadResource = 79`、`Barrier = 0`；M2 起 `tests/domain-read-models-lifecycle.test.mjs` 断言从单一 manifest 派生。

### 5.4 纯净核心层、同步提交 `Networks_Rpc`、按需 `Commands.ts` 与 Legacy Bridge

- **严格同步提交 + 单点 `registerCommitter` + 三阶段统一 Push 管线**：全仓 75 个 `export async function updateOnMsg*` 中，40+ 个增量补丁（含 `NormalMapModel` 7 个原地 mutate 的 `updateOnMsgMm*`、`Mmr`/`Mrr`/`Atr` 9、`AutoTourneys` 2、`Campaigns` 11 `Cm*`、`RogueLike` 13+ `Rm*`/`Rlw*`、`MeModel`、`SpmModel`）改为同步 `updateIfPresent` 并在 `init()` 单点调 `registerCommitter`（仅注册于 `_responseCommitters`，无需逐条订阅 `onPush`）；`Networks_Rpc` 通过单一 `Networks_Manager.onAnyPush` 驱动**三阶段统一 Push 管线**：**Phase 1** 同步领域 committer → **Phase 2** 自动且严格单次 `LegacyEventSink.emitCommitted`（`try/catch` 隔离） → **Phase 3** 异步 `onPushEffect` 副作用（如 `MpwModel.updateOnMsgMpwCommonBroadcastGameStart`、`NormalMapModel.updateOnMsgNormalMapGetBriefDataVersion` 缺省拉取），彻底消灭无状态空体 `onPushCommit` 及漏推/重复推；`call(..., { apply })` 仅留给需闭包上下文的极少数接口（如 `Login`）。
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

// ── 2. 严格同步提交 + 三阶段统一 Push 管线 src/networks/Rpc.ts（src/internal.ts）──
export type SyncApply<K extends keyof Networks_NetProtocolMap.NetResponseMap, R = void> =
    (data: Networks_NetProtocolMap.NetResponseMap[K]) => R & ([R] extends [PromiseLike<unknown>] ? never : unknown);

export interface RpcCallOptions<
    K extends keyof Networks_NetProtocolMap.NetResponseMap,
    R = void,
> extends Omit<Networks_Manager.RequestOptions, "onResponseCommit"> {
    readonly apply? : SyncApply<K, R>;
}

const _responseCommitters = new Map<
    keyof Networks_NetProtocolMap.NetResponseMap,
    (data: unknown) => void
>();
const _pushEffects = new Map<
    keyof Networks_NetProtocolMap.NetResponseMap,
    Set<(data: unknown) => Promise<void> | void>
>();
let _unsubAnyPush: (() => void) | null = null;

function _ensurePushPipeline(): void {
    if (_unsubAnyPush != null) {
        return;
    }
    _unsubAnyPush = Networks_Manager.onAnyPush((msgName, data) => {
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

function _commitSync<K extends keyof Networks_NetProtocolMap.NetResponseMap, R = void>(
    msgName     : K,
    data        : Networks_NetProtocolMap.NetResponseMap[K],
    registered? : (data: unknown) => void,
    callApply?  : SyncApply<K, R>,
): void {
    registered?.(data);
    callApply?.(data);
    Networks_LegacyEventSink.emitCommitted(msgName, data);
}

export function registerCommitter<K extends keyof Networks_NetProtocolMap.NetResponseMap, R = void>(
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
    return () => {
        if (_responseCommitters.get(msgName) === handler) {
            _responseCommitters.delete(msgName);
        }
    };
}

export function onPushEffect<K extends keyof Networks_NetProtocolMap.NetResponseMap>(
    msgName : K,
    effect  : (data: Networks_NetProtocolMap.NetResponseMap[K]) => Promise<void> | void,
): () => void {
    _ensurePushPipeline();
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

export function clearCommittersForTest(): void {
    _responseCommitters.clear();
    _pushEffects.clear();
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
    const options = (isEmpty ? arg2 : arg3) as RpcCallOptions<keyof Networks_NetProtocolMap.NetResponseMap> | undefined;
    const { apply, ...reqOptions } = options ?? {};
    return await Networks_Manager.request(msgName as never, payload as never, {
        ...reqOptions,
        onResponseCommit : (data: unknown) => {
            _commitSync(msgName, data as never, _responseCommitters.get(msgName), apply);
        },
    } as never);
}

// ── 3. 旧 Egret 桥模块 src/networks/LegacyCommandBridge.ts（src/internalLegacy.ts 重导出）──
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

/**
 * 任意 NetworkRequestError（含 business_error / system_error / timeout / disconnected / not_connected）
 * 均派发 failedEvent（非 business_error 时传 { msg: undefined }），
 * 防止 CampaignCreateQuickSettingsPanel 的 CommonBlockPanel 与 UserSetDiscordInfoPanel 的 _isRequesting 永久锁死；
 * 唯一读错误码的 RlwCampPanel 已安全使用 data?.msg.getErrorCode()。
 */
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
| **保留（纯推送）** | `MsgRlwLevelClearValidatedFailed` | M8 | 无 `C` 的后台验算推送，`RogueLike_Mains_Provider` 监听 |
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

## 6. 里程碑拆分与执行计划（M0–M9，全栈垂直切片）

### 6.1 里程碑总览

| 里程碑 | 主题 | 后端范围 | 前端 `send` | `ReadResource`（升级 / 删 Barrier） | 旧壳（删 / 迁） |
| :---: | :--- | :--- | :---: | :---: | :---: |
| **M0** | 服务端传输现代化（**可先行独立上线**）+ `Twgs.Tests` | Kestrel WS + `ListenAnyIP` + `/health` + `HostedService` 顺序 + `long _gateState` + 并发 `closeGracefully` + `BoundedChannel` 满队列 `abort()` + `PeriodicTimer` + `Timer.cs` UTC + 建 `Twgs.Tests` | 0 | 0 | 0 |
| **M1a-1** | 8B 帧头切流 + 纯 Schema + 分层下行 Gzip + `TypedPacket<TS>` Silo 验证 + 前端 `Manager` | 4 处 Proto + `0000–0005` + 无 `ErrorCode` `TypedPacket<TS>` / `TypedReply<TS>` + `[ModuleInitializer]` + `NetProtocolMeta` + `toPrecompressedTypedPacket` / 发送泵 `ArrayPool` Gzip + `reqId==0` 过渡路径 + 删 `MessageContainerAccessor.cs` | 0 | 0 | 0 |
| **M1a-2** | `NetHandlerRegistry` + 10 步统一入口 + 机械 Roslyn 去样板 | 确定性 AST 剥离样板/贴特性/收敛 ~20 `*Handlers.cs` + 删 `NetRequestLimiter.cs` + 静态 `NetProtocolMeta`（零 Descriptor 反射）+ 严格 Step 5 `FrameFlags` 矩阵 + 单调时钟双桶 + `[OneWay]` 15s 节流 | 0 | 0 | 0 |
| **M1b** | 前端同步 RPC 底座、三阶段 Push 管线、桥接层与作用域 ESLint | 无 | 0 | 0 | 0 |
| **M2 ⭐** | `ReadResource` (`mutationEpoch`+`hydrate`) + `getAllDataDict/setMany` + 样板域（`Misc`/`Users`/`NormalMap`/`Mm`）【评审停靠点；M1+M2 可独立上线】 | 纯返回 / Turn 内 `TypedReply<TS>.sendAndPushOtherTabs` Grain & 处理器（Login 9 推、摘要标志位、Bug #1） | 54 | 12 / 删 1 | 2 / 3 |
| **M3** | `Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GM`【可独立上线】 | 纯返回 / Turn 内 `TypedReply<TS>.sendAndPushOtherTabs` + `GrainChat*` Mode C + Bug #2、#3 | 26 | 5 / 0 | 0 / 6 |
| **M4** | `Mcr` + `Mfr` + `Ccr`【可独立上线】 | 房间 Mode C `TypedReply<TS>` + Bug #6 | 45 | 12 / 0 | 0 / 3 |
| **M5** | `Mrr` + `Mmr` + `At` + `Atr`【可独立上线】 | Turn 内 `TypedReply<TS>.sendAndPushOtherTabs` + `GrainAutoTourney` Mode C + Bug #5 | 42 | 13 / 0 | 0 / 4 |
| **M6** | `Mpw` + `Ww` + `Replay`【可独立上线】 | `Immutable<WoContainer>` + `TypedPacket<TS>`（非缓存大响应发送泵 Gzip）+ 34 Executors `TypedReply<TS>` + Bug #4 | 30 | 15 / 删 1 | 0 / 3 |
| **M7** | `Spm` + `Me` + `Campaign` + `Cm`【可独立上线】 | 入参 `Immutable<T>` + `TypedPacket<TS>` | 44 | 14 / 删 3 | 0 / 4 |
| **M8** | `RogueLike` + `Rm`【可独立上线】 | 入参 `Immutable<T>` + `TypedPacket<TS>` | 38 | 8 / 删 2 | 0 / 2 |
| **M9** | 最终收口：开 `StrictRequireRequestId`、删全部过渡层 | 切 1 行开关 + 删 `LegacyHandlerInvoker` 与旧 `INetService.send` | 0 | 0 | 0 |
| **合计** | **全仓覆盖** | **底座 + M2–M8 一次性纯返回 Grain 重构 + M9 收口** | **279 + 删 1 = 280** | **79 + 删 7 = 原 86** | **2 + 25 = 27** |

### 6.2 逐里程碑施工卡片

#### M0 · Kestrel 传输现代化与永久 `Twgs.Tests`（沿用旧协议，零前端改动）
- **改动**：按 4.4 迁至 Kestrel 原生 `WebSocket`（`ListenAnyIP`、`KeepAlive 20s/15s`、`GET /health`、`ShutdownTimeout = 10s`、**严格按 `Kestrel → UseOrleans → NetService` 注册 `HostedService`**）、`NetClientConnection`（`byte[4096]` + `PooledBufferWriter` + FIFO `BoundedChannel` 且满队列/写超时立即 `abort()` + 四态 `_closeState` + `CancelAfter(500ms)`）、`NetService`（`IHostedLifecycleService` + `long _gateState` + 并发 `closeGracefully()` + `PeriodicTimer`）与服务端 `Timer.cs`（直读 UTC 时间戳）；新建 `Twgs.Tests` xUnit 工程并加入 `TinyWarsGameServerCs.sln`。
- **验收**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`；`dotnet test Twgs.Tests --verbosity quiet`（覆盖分片重组、异常归还、FIFO/分层发送、`BoundedChannel` 满队列 `abort()`、`HostedService` 逆序停服时 Silo 仍存活、单原子门控并发停机与空载零等待、并发 `closeGracefully()`、`PeriodicTimer` 取消、`Timer.getCurrentTimestamp()` UTC 对齐、`updateOnLogout`、`/health == 200`）；旧客户端零改动连入验收。*建议先独立部署/压测 M0，验证 TLS、反代与 PM2 10s 停机收敛。*

#### M1a-1 · 8B 帧头切流、纯 Schema、分层下行 Gzip 与 `TypedPacket<TS>` Silo 验证
- **改动**：`TinyWarsExternals` 落地 3.2（4 处 Proto + `ProtoGenerator` 重编跑 `publish.bat`，生成 `toTypedPacket()`、`toPrecompressedTypedPacket()`、`toNetPacket()`、`[ModuleInitializer]` 与静态 `NetProtocolMeta`）与 3.3（错误码 `0000–0005`）；服务端落地 4.1（无 `ErrorCode` 的 `NetPacket`/`TypedPacket<TS>`、`RpcReplyTarget`、`TypedReply<TS>`、`NetPacketCompression.packPrecompressed`、`RpcContext`、正交 `INetService` 含 `reqId == 0` 过渡路径并暂留旧 `send`、`AddProtobufSerializer()` + 发送泵 `ArrayPool` 非缓存 `> 4 KB` Gzip），仓库外临时机械脚本将 814 处 `createNetPacket()` → `toNetPacket()` 并删 `MessageContainerAccessor.cs`，线缆切 8B LE 头 + 下行 Gzip（暂由既有 `NmhPublics` 派发，零处理器体改动）；前端删 487 死项，落地 `Logger.checkIsLogEnabled()`、`WebsocketConnection.ts`（8B 头 + 同步 `pako.ungzip`）与纯净 `Manager.ts`（见 5.1，含 `onAnyPush`、M1–M8 `reqId === 0` 限流 Toast 静音、DEV `__TW_NET_INSPECTOR__` 与 `@deprecated send`）。
- **验收**：核查两份 `publish.bat` 全量日志与生成 diff；`dotnet build` + `dotnet test Twgs.Tests`（**真实单进程 Orleans Silo 验证 `[ModuleInitializer]` 自动填充 `NetResponseMeta<TS>`、`[Immutable] TypedPacket<MsgXxx.Types.S>`、入参 `Immutable<TC>` 零 `Clone()`、裸 `IMessage` 深拷贝、`toPrecompressedTypedPacket` 与发送泵 `ArrayPool` Gzip/`pako` 互通及 `reqId == 0` 回包过渡路径**）；客户端 `npm run check`、适配 3 个引用 `MessageContainer.ts` 的测试（`infra-batch1`、`network-lang-store`、`notifications-dispatcher` L705）并完成 8B 帧头直连冒烟。

#### M1a-2 · `NetHandlerRegistry`、10 步统一入口与确定性机械去样板
- **改动**：落地 4.3 `NetHandlerRegistry.cs`（直读静态 `NetProtocolMeta` 零 `Descriptor` 反射、`TypedPacketInvoker<TC, TS>` + `ExplicitReplyInvoker<TC>` + 过渡期 `LegacyHandlerInvoker<TC>`、无 `SyncOtherTabs`）、单调时钟双桶限流（删旧 1 参数重载）与 4.5 10 步统一入口（严格 Step 5 `FrameFlags` 矩阵）；运行仓库外一次性**确定性** Roslyn AST 脚本（解析 `NetRequestLimiter.cs` 与 280 个 `Nmh*.cs`，剥离 ~995 段样板、标注 `[AllowAnonymous]`/`[ForbidGuest]`/`[RateLimit]`、收敛 ~20 个 `[NetHandler]` `*Handlers.cs`，暂保留 `LegacyHandlerInvoker<TC>` 签名），当场删 `NetRequestLimiter.cs`（建议同步放宽 3 个批量读接口限流）。
- **验收**：`dotnet build` 零 `NetRequestLimiter` 残留；`dotnet test Twgs.Tests`（覆盖 100% 路由覆盖、无 `Descriptor` 反射、特性互斥、`maxBurst >= 1`、`TypedReply<TS>` 错配抛错、双桶不白扣全局桶与单消息 `0000` / 全局 `0001`、前置 `0003(reqId=0)`/`0005`、Step 5 拒收上行 `Compressed`/`Response`/`SystemError`/`Request(reqId=0)`、`[ForbidGuest]`、`[OneWay]` 15s 节流、非 `Open` 连接跳过 `0002` 日志与门控排空）。

#### M1b · 前端同步 RPC 底座、三阶段 Push 管线、桥接层与作用域 ESLint
- **改动**：落地 `Retry.ts`、`LegacyEventSink.ts`、`Rpc.ts`（`registerCommitter` + 三阶段统一 Push 管线 `onAnyPush` + `onPushEffect` + `SyncApply<K, R>`）、`LegacyCommandBridge.ts`（`LegacyUiShell` 注入 sink；`legacyModelCommand` 任意 `NetworkRequestError` 均派发 `failedEvent`）；更新 `AppCore.ts`、`src/internal.ts`、`AGENTS.md` 禁手改清单；配置 `eslint.config.ts` 开启 `no-floating-promises` + `no-misused-promises` 覆盖 `src/networks/**`、`src/appSessions/AppCore.ts`。*至此 M1 底座可前后端同步上线。*
- **验收**：`npm run check` + ESLint + 单测覆盖 `registerCommitter`（Response/Push/重复抛错/退订）、三阶段 Push 管线顺序与单次 `emitCommitted`、`onPushEffect` 异常隔离、先删 pending 再 `onResponseCommit`（重入销毁不反手 `reject`）、`LegacyEventSink` 抛错隔离、TS 类型拒绝 `async apply`、`maxAutoRetryWaitMs` fail-fast、`0001` 与 `HandleBoot` 非硬编码豁免、M1–M8 `reqId === 0` 限流静音、`forceReconnect()`、DEV 环形缓冲 200 上限、`LEGACY_EVENT_NAME_OVERRIDES` 7 项、`legacyModelCommand` 对 `system_error`/`timeout`/`disconnected`/`not_connected` 均派发 `{ msg: undefined }` 解锁，及 `internal-modules`、`app-core-bootstrap`。

#### M2 · ⭐ `ReadResource` 重写、`getAllDataDict/setMany` 与首个样板域（`Misc`/`Users`/`NormalMap`/`Mm`）【评审停靠点；可独立上线】
- **后端**：`Misc`/`User`/`NormalMap`/`Mm`（纯与 Grain 透传）全迁：读/单目标接口返 `TypedPacket<TS>`（缓存用 `toPrecompressedTypedPacket()`），多标签页写（含下沉的 `NmhUserSetNickname`）统一走 Grain turn 内 `TypedReply<TS>.sendAndPushOtherTabs`；Login 结果对象先 `reply` 再 9 推、`getPublicInfoPacket()` + `getPublicInfo()` + `_invalidatePublicInfoCache()`、`PhMapNormalMapBriefData` 标志位、Bug #1、确认放宽 `MsgUserGetPublicInfoArray` `BatchRead` 与 `MsgNormalMapGetBriefDataArray`。
- **前端**：落地 5.3（`LegacyReadResource.ts`、原生 Promise `ReadResource.ts` 含 `mutationEpoch` + `hydrate`、`IndexedDbAccessor.ts` 新增 `Store1.setMany` 并禁用大 Blob `Store1/Store2._cache`、`KeyedWriteBehindQueue`、`createVersionedIdbFetcher`、`RpcReadResource.ts`）；`UserPublicInfoResource` 走 `createBatchLoader`（`0ms` 微任务），`NormalMapBriefDataResource` 保留单事务 `getAllDataDict()` + 内存 diff + 分块 RPC + `Store1.setMany()`（`async/await` 拆 `_briefDataArrayAccessor`，`hasMrwFogRule`/`hasMrwNonFogRule` 回填旧 IDB）；删 `TimerProxy.ts`、`gameConfigs/Gateway.ts`，3 旧壳入 `internalLegacy.ts`；5.4 单点 `registerCommitter`（7 个 `updateOnMsgMm*` 改 `updateIfPresent`）；落地无漂移 `TimerModel.ts`；**删 7 死 `Msg*Failed`**（含 2 个空回调邮箱/密码验证码 Failed），**仅留 `MsgUserSetDiscordInfoFailed`**；`domain-read-models-lifecycle.test.mjs` 改 manifest 派生（Barrier `7→6`）；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（Login 9 推顺序、turn 内 `sendAndPushOtherTabs` 无乱序、Bug #1 单次 SQL 真并发与并发上限 `16`）；`npm run check` + ESLint + `read-resource`/`auth-user-store`/`domain-read-models-m3`/`app-core-bootstrap` 测试 + 真实 `requestId > 0` 全链路联调（含冷缓存 `getAllDataDict + setMany` 无事务风暴、Blob 淘汰可 GC、Push 压过在途 `load`、`online`/后台切回探活与时钟零漂移）；**停下待用户验收/独立上线后推进 M3–M8**。

#### M3 · `Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GM`【可独立上线】
- **改动**：6 域后端全迁（多标签页写与 `GrainChat*` 均走 Grain turn 内 Mode C `TypedReply<TS>`、缓存用 `toPrecompressedTypedPacket()`、Bug #2/#3）；前端迁 6 域、5 `ReadResource`、6 旧壳入 `internalLegacy.ts`（`MsgGmSetUserPrivilege` 迁 `Users_Model.init()`）；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`；`npm run check` + ESLint + `internal-modules`、`chat-store`、`mail-store`、`broadcast-changelog-store`、`domain-read-models-*` + 冒烟。

#### M4 · `Mcr` + `Mfr` + `Ccr`【可独立上线】
- **改动**：3 域房间写操作全迁 Mode C `TypedReply<TS>`（修 Bug #6 失效房间单包 `ErrorCode = 0, RoomPlayerInfo = null`）；前端迁 3 域、12 `ReadResource`、3 旧壳入 `internalLegacy.ts`，删 3 死 `MsgMcr*Failed`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（房间 Mode C 顺序与 Bug #6）；`npm run check` + ESLint + `internal-modules`、`domain-read-models-*` + 冒烟。

#### M5 · `Mrr` + `Mmr` + `At` + `Atr`【可独立上线】
- **改动**：4 域后端全迁（多标签页写与 `GrainAutoTourney` `exeAtSet*` 均走 Grain turn 内 Mode C `TypedReply<TS>`、Bug #5）；前端迁 4 域、13 `ReadResource`（增量更新改 `updateIfPresent`）、4 旧壳入 `internalLegacy.ts`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（turn 内多标签页顺序、`exeAtSet*` 顺序与 Bug #5）；`npm run check` + ESLint + `internal-modules`、`domain-read-models-*` + 冒烟。

#### M6 · `Mpw` + `Ww` + `Replay`【可独立上线】
- **改动**：`GrainMpwWar` + 34 Executors 全迁（入参 `Immutable<WoContainer>`、大响应 `TypedPacket<TS>` 在发送泵 `ArrayPool` Gzip、Op N 先于 Op N+1、Bug #4），确认放宽 `MsgReplayGetReplayInfoArray`；前端迁 3 域与 15 `ReadResource`（`ReplayInfoResource` 走 `getAllDataDict()` + 分块 RPC + `Store1.setMany()` 拆 `_replayInfoArrayAccessor`；**`MsgMpwExecuteWarOperation` 写超时且连接存活时自动触发 `SyncWar`**；`HandleBoot` 显式传 `suppressErrorToast: true`；`updateOnMsgMpwCommonBroadcastGameStart` 走 `onPushEffect`；先迁 25 个 `Requesting*.ts`、`WarSessionController.ts`、`Users_Model`）；3 旧壳入 `internalLegacy.ts`，删 3 死 `MsgMpw*Failed`；manifest Barrier `6→5`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（入参零 `Clone()`、非缓存大响应不阻塞 Grain turn、迷雾视角、`excludeConnectionId`、Op N/N+1 顺序、Bug #4）；`npm run check` + ESLint + `internal-modules`、`active-war-store`、`war-session-controller`、`domain-read-models-*` + 写超时自动 `SyncWar` 联调。

#### M7 · `Spm` + `Me` + `Campaign` + `Cm`【可独立上线】
- **改动**：4 域后端全迁（上传大入参 `Immutable<T>`，出参 `TypedPacket<TS>`）；前端迁 4 域、14 `ReadResource`（大包 `timeoutMs: 30_000–60_000`、`MeModel`/`SpmModel` 同步捕获 `userId`、增量更新改 `updateIfPresent`），拆 3 Barrier（manifest `5→2`）；验证 `SpmProxy` 2 项映射，先迁 `BwCursorView.ts`、`WarSessionController.ts`、`MapPreviewActions.ts`，4 旧壳入 `internalLegacy.ts`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`；`npm run check` + ESLint + `internal-modules`、`single-player-dual-wars`、`domain-read-models-*`。

#### M8 · `RogueLike` + `Rm`【可独立上线】
- **改动**：2 域后端全迁（上传 `RlwSave` 入参 `Immutable<T>`，出参 `TypedPacket<TS>`）；前端迁 2 域、8 `ReadResource`（同步捕获 `userId`、保持两阶段过关与 Gzip `saveWar`），拆 2 Barrier（manifest `2→0`）；迁 `SpwTopPanel.ts:326`、`SpwWarMenuPanel.ts:175`、`AutoWarOpManager.ts:175` 失败恢复链；2 旧壳入 `internalLegacy.ts`，删 4 死 `MsgRlw*Failed`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`；`npm run check` + ESLint + `internal-modules`、`roguelike-*`、`domain-read-models-*`。

#### M9 · 最终收口与全量验收
- **改动**：服务端切 `StrictRequireRequestId = true`，删 `LegacyHandlerInvoker<TC>` 与旧 `INetService.send(...)`；客户端删 `Networks_Manager.send()`/`getMessageName()` 与 `reqId === 0` 限流静音分支、`LegacyReadResource.ts`、`CachedDataAccessor.ts`、`DomainReadModelRegistry.registerBarrierAccessor`；合并 `cached-data-accessor.test.mjs` 入 `read-resource.test.mjs` 并删旧文件；更新 `domain-read-model-registry`、`app-core-bootstrap`、`infra-batch1`、`board-view-transform-storage` 测试与 `AGENTS.md`/`.agents/skills/`。
- **全量门禁**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet` + `dotnet test Twgs.Tests --verbosity quiet`（断言 280 条协议 100% 覆盖、零 Legacy、互斥与 `maxBurst >= 1`）；前端 `npm run check`、`npx eslint`（非 legacy 全覆盖）、`npm run build`、全量 `npm test`（终态 `83/58/25/79/0`、`Msg*Failed` 仅余 4 个）。

---

## 7. 进度跟踪、启动模板与精简避坑清单

### 7.1 里程碑进度跟踪表

| 里程碑 | 状态 | 备注 / 提交记录 |
| :---: | :---: | :--- |
| M0 · 服务端 Kestrel 传输现代化（可独立先行上线）+ `Twgs.Tests` | `[ ]` | `HostedService` 顺序 + `long _gateState` + 并发 `closeGracefully()` + `BoundedChannel` `abort()` + `PeriodicTimer` + `Timer.cs` UTC |
| M1a-1 · 8B 帧头切流 + 纯 Schema + 分层下行 Gzip + `TypedPacket<TS>` + 前端 `Manager` | `[ ]` | `[ModuleInitializer]` + `NetProtocolMeta` + 无 `ErrorCode` + 发送泵 `ArrayPool` Gzip + `reqId==0` 过渡路径；Silo 验证；同步 `pako.ungzip` |
| M1a-2 · `NetHandlerRegistry` + 10 步入口 + 确定性机械 AST 去样板 | `[ ]` | 收敛 ~20 `*Handlers.cs`，删 `NetRequestLimiter.cs`，静态表零 `Descriptor` 反射，严格 Step 5 `FrameFlags` 矩阵，修 `0001` 误用 |
| M1b · 前端同步 RPC 底座、三阶段 Push 管线、桥接层与作用域 ESLint | `[ ]` | `registerCommitter` + `onAnyPush` + `onPushEffect` + `SyncApply` + `emitCommitted` 异常隔离 + `legacyModelCommand` 全错误解封；M1 可上线 |
| M2 ⭐ · `ReadResource` + `getAllDataDict/setMany` + 样板域（`Misc`/`Users`/`NormalMap`/`Mm`） | `[ ]` | `mutationEpoch` + `hydrate` + 禁用 Blob `Store._cache` + `TimerModel` 无漂移 + Turn 内 `sendAndPushOtherTabs` + Bug #1；删 7 留 1 `Msg*Failed`；停靠验收 |
| M3 · `Chat`/`Broadcast`/`ChangeLog`/`Mail`/`Lb`/`GM` | `[ ]` | 纯返回/Turn 内 `sendAndPushOtherTabs` + `GrainChat*` Mode C + Bug #2、#3 |
| M4 · `Mcr`/`Mfr`/`Ccr` | `[ ]` | 房间 Mode C `TypedReply<TS>` + Bug #6 |
| M5 · `Mrr`/`Mmr`/`At`/`Atr` | `[ ]` | Turn 内 `sendAndPushOtherTabs` + `GrainAutoTourney` Mode C + Bug #5 |
| M6 · `Mpw`/`Ww`/`Rw` | `[ ]` | `Immutable<WoContainer>` + 发送泵 Gzip + 34 Executors + `ReplayInfo` `getAllDataDict/setMany` + 超时自动 `SyncWar` + Bug #4 |
| M7 · `Spm`/`Me`/`Campaign`/`Cm` | `[ ]` | 入参 `Immutable<T>` + 同步捕获 `userId` |
| M8 · `RogueLike`/`Rm` | `[ ]` | 入参 `Immutable<T>` + 拆完最后 2 Barrier |
| M9 · 最终收口与全量验收 | `[ ]` | 开 `StrictRequireRequestId`，删过渡层（含 `reqId===0` 静音），`Msg*Failed` 仅余 4 个 |

### 7.2 新会话启动提示词模板

> 请阅读 `docs/architecture/net-request-id-and-rpc.md` 并结合根目录 `AGENTS.md` 及 `.agents/skills/`，严格按照规格执行里程碑 **M0**（只做本里程碑范围，完成后运行本里程碑验证命令并更新文档进度表）。

### 7.3 精简避坑清单

- **Kestrel、停机、背压与 UTC 时钟**：`ListenAnyIP(port)` 解析 `wss://`；**`Program.cs` 必按 `Kestrel → UseOrleans → NetService` 顺序注册**（逆序停服保 Silo 晚于 `NetService`）；用单原子 `long _gateState` + 并发 `closeGracefully()`（严禁双字段双检或串行 `foreach await`）；`BoundedChannel` 满队列 `TryWrite == false` 或 `SendAsync` 超时必立即 `abort()`（严禁静默丢帧）；`CloseOutputAsync` 后 `CancelAfter(500ms)` 防 `RST`；用 `PeriodicTimer` 替代静态 `Timer.AddTickListener`；服务端 `Timer.getCurrentTimestamp()` 必直读 UTC。
- **Orleans 边界与 Turn 内多端写**：`AddProtobufSerializer()` 仅用于只读大入参与 `getPublicInfo()`，读/单目标出参统一 `TypedPacket<TS>`（无 `ErrorCode`、零出参 `Clone()`）；全部多标签页同步写统一走 Grain turn 内 `TypedReply<TS>.sendAndPushOtherTabs`（废除 `[SyncOtherTabs]` 续体推送，零乱序）；过渡期 `target.RequestId == 0` 必跳过 `tryMarkReplied(0)` 改走 `FrameKind.Push`；`[ModuleInitializer]` 自动填 `NetResponseMeta<TS>`，静态 `NetProtocolMeta` 免 `Descriptor` 反射；M1a-1 Silo 实测嵌套泛型不过则降级非泛型 `NetPacket`。
- **分层压缩与因果序**：仅下行 `> 4 KB` 启用 Gzip，上行置位 `0x04` 与非法 `FrameFlags`（含 `Request(reqId=0)`）一律拒收 `0004`；13 个缓存 Grain 调 `toPrecompressedTypedPacket()` 预压缩一次，**非缓存大响应在 Grain turn 内仅编 Protobuf，由发送泵用 `ArrayPool<byte>.Shared` 压缩发出**（零阻塞 Grain、零 LOH）；客户端只用同步 `pako.ungzip`，**严禁异步 `DecompressionStream`** 破坏 WS FIFO。
- **限流与 Toast**：限流必用 `Environment.TickCount64`、`maxBurst >= 1`（单消息 `0000` / 全局 `0001`）；前端 `retryAfterMs > 10s` fail-fast；`0001` 与 `HandleBoot` 统一靠 `suppressErrorToast: true` 控制（仅 M1–M8 过渡期对 `requestId === 0` 限流 `SystemError` 暂静音，支持逐里程碑独立上线）。
- **超时、重入与三阶段 Push 管线**：超时回包一律零解码丢弃（不设迟到提交队列），**但 `MsgMpwExecuteWarOperation` 等事件流写命令在连接存活且 `"timeout"` 时必自动发 `SyncWar`**；`dispatchDecoded` 先删 `_pendingRequests` 再同步 commit；`Networks_Rpc` 通过单一 `onAnyPush` 驱动三阶段 Push 管线（Phase 1 committer → Phase 2 单次 `emitCommitted` 异常隔离 → Phase 3 `onPushEffect`）；`legacyModelCommand` 在**任意 `NetworkRequestError`** 下派发 `failedEvent` 解锁旧面板；`SyncApply` 双重静态禁 `async`。
- **`ReadResource` 与批量 L2**：必维护 per-key `mutationEpoch`（阻断在途 `load` 覆盖 Push）与 `hydrate` 回调；全集目录（`NormalMapBriefData`、`ReplayInfo`）保留单事务 `getAllDataDict()` + 内存 diff + 分块 RPC + `Store1.setMany()`，**禁用大 Blob `Store1/Store2._cache` 无界强引用缓存**（让 `maxEntries` LRU 生效）；`createBatchLoader` 默认 `batchWindowMs = 0`（微任务）、`backgroundRequestLimiter` 置其下、超 100 按块独立 settle；`KeyedWriteBehindQueue` 同步捕获 `userId`；`getSnapshot` 禁重排 LRU。
- **生成与环境规则**：改 `ProtoGenerator/index.ts` 先重编 `index.js` 再跑 `publish.bat` 并核 diff；`CommonProto.proto` 禁整读、`reserved` 仅数字；禁手改生成产物；PowerShell 5.1 用 `;` 不用 `&&`/`||`；临时迁移脚本放仓库外用后删除；后端回归测试统一进 `Twgs.Tests`；未要求勿 stage/commit。
