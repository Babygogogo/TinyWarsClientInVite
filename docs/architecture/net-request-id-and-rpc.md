# TinyWars 混合传输（Kestrel HTTP/2 + 瘦 WebSocket 8B 帧头）与全链路 RPC 改造规格与里程碑蓝图

> **文档定位**：TinyWars 跨三仓实施 **Kestrel HTTP/2 公开只读/大包通道（`/api/public/*`，含全量目录 `brief-snapshot`/`info-snapshot` 与 4 榜单/4 公开锦标赛）+ 私有大快照通道（`/api/private/*`，短生命周期 `httpAccessToken` Bearer 鉴权）+ 8 字节对齐无压缩瘦 WebSocket 帧头 + 发射时单次不可变编码（大包引用计数 `PooledPacket` + `IBufferWriter<byte>` 零 LOH）+ 100% Grain Turn 锁内有序 `RpcReplyGrainCallFilter`（经 `ctx.dispatchToGrainAsync` 统一承接 `Immutable<TS>` / `NetPacket` / `RpcGrainResult<TS>`）+ `ProtoGenerator` 强类型 `NetEndpoints` 静态注册（`NetHandlerRegistry`，M1a–M8 经 `NmhPublics` 10 行 fallback 零二次重写）+ 前端零依赖纯 `ReadResource`（不引入 TanStack Query，上层 `defineDomainReadResource` 自动注册 + `fromLegacyAccessor` + `mutationEpoch` 摘除在途 + 选择性 IDB `v9 → v10` 升级与大 Blob `{ raw: true }` 惰性迁移）+ 守卫式三阶段 Push 管线（`_migratedPushMsgSet` + `onPushError`）+ 同连接迟到写回包提交（`_lateWriteReqIds` + 兜底 `onTimeoutSync`）+ Legacy Bridge** 的唯一权威规格与里程碑蓝图（**M0a–M9**，含 `M0a`、`M0b`、`M1a`、`M1b` 底座切片与 `M2–M8` 全栈垂直切片）。
> **背景与约束**：远期将接入 **React + Tailwind** 渲染非棋盘 UI（不做 URL 路由），Egret 仅保留战局棋盘与地图预览；施工期间不并行开发其他功能，**M0a（Kestrel 传输层）与 M0b（HTTP/2 公开只读/大包端点）均可独立先行上线验证；M1（M1a+M1b）前后端同步切 8B 帧头上线后，M2–M8 每个全栈垂直切片均可独立上线验证，M9 统一退场过渡层**。每里程碑独立可编译、可测、可运行；新会话结合根目录 `AGENTS.md` 与 `.agents/skills/`（`tinywars-proto-config-pipeline`、`tinywars-local-dev`）按章执行。
> **涉及仓库（同级于 `d:\Project\TinyWars\`）**：`TinyWarsExternals`（`CommonProto.proto`、`ProtoGenerator`、`ErrorCodeGenerator`）、`TinyWarsGameServerCs`（.NET 10 + Orleans 9.1.2 单进程 co-hosted Silo + 永久 xUnit 工程 `Twgs.Tests`）、`TinyWarsClientInVite`（Vite 8 + TypeScript 6 ESM）。

---

## 1. 核心架构不变量（Non-Negotiable Invariants）

1. **混合传输分层：HTTP/2 承载全部公开缓存读与私有大快照，瘦 WS 仅承载 Push 与强序写**：M0a 迁移至 Kestrel 后，M0b 开放 `/api/public/*`（HTTP/2 + `application/x-protobuf` + 边缘 `br`/`gzip` 离主线程解压 + `brief-snapshot`/`info-snapshot` 全量目录快照 + `Cache-Control: immutable` + `AbortSignal` `RST_STREAM` 取消），**把全部公开只读缓存（地图、录像、公开用户信息、统计、4 类排行榜、4 类公开锦标赛接口）彻底卸载出 WS**；M1a 同步引入仅存内存、随 WS 会话绑定的短生命周期 `httpAccessToken`，经 `/api/private/*`（`Authorization: Bearer <token>`、`Cache-Control: no-store`）卸载 `HalfwayReplay`、`SpmSave`、`MeMapData`、`RlwSave` 等私有大包读（`ContinueWar`/`SyncWar` 如需严格战局推送序可保留在 WS 无压缩传输）。**WS 彻底退出大包缓存与自定义帧内压缩**。前端通过 `HttpClient.ts`（原生 `fetch()`，经 `Networks_Retry` 处理 `429 Retry-After`）在 M2/M3/M5/M6/M7/M8 分域切换，过渡期保留旧 WS 读处理器供回滚（见 4.4、5.1）。
2. **8 字节对齐无压缩帧头、单份原始缓存与发射时单次不可变编码**：所有 WS 二进制帧统一为 `[uint32 requestId (4B LE)][uint16 msgCode (2B LE)][uint8 flags (1B)][uint8 reserved (1B)][C / S protobuf]`；`MessageContainer` 仅作 `msgCode` 字段号注册表，彻底退出线缆与服务端运行时；**`flags` 仅使用 Bits `0..1`（`FrameKind`），Bits `2..7` 恒为 `0`（非零一律以 `0004` 拒收）**，彻底取消帧内自定义压缩位与前端主线程解压。**13 个缓存 Grain（20 处缓存）**仅保存**单份不可变原始 Protobuf `ReadOnlyMemory<byte>`**（供 HTTP/2 直出与 WS `NetPacket` 共享复用，零双格式缓存）。**绝不把可变 `IMessage` 引用跨线程丢进发送泵**——统一在发射瞬间（Grain Turn 锁内）完成**单次不可变编码**：`< 85 KB` 小包编码为 Gen0 `ReadOnlyMemory<byte>`，`>= 85 KB` 罕见大包使用池化引用计数 **`PooledPacket`**（`ArrayPool<byte>.Shared` + **`MessageExtensions.WriteTo(msg, IBufferWriter<byte>)`** 直接写入 `[8..]`，零 LOH、零跨线程数据竞争、多端只编一次、`_queuedBytes` 字节数精确）（见 3.1–3.2、4.1、4.3）。
3. **100% Grain Turn 锁内有序 `RpcReplyGrainCallFilter` 与纯返回 Orleans 边界**：彻底废弃幽灵泛型 `TypedPacket<TS>`、`TypedReply<TS>`、`NetResponseMeta<TS>`、`[ModuleInitializer]`、`Action` 回调委托以及 55 个 Mode C Grain 中的 `RpcReplyTarget` / `INetService` RPC 回包耦合（仅 `GrainUser` 保留 `tryAddUserConnection`/`kickConnections` 等会话生命周期调用）。Grain 终态统一为 **3 类纯返回签名**：① 非缓存读与单目标命令（~75%）返回 `Task<Immutable<MsgXxx.Types.S>>`（co-hosted Orleans 9 原生零深拷贝）；② 13 个缓存 Grain 返回 `Task<NetPacket>`；③ 多标签页同步写与多人/严格序写（~20%，~55 个）返回 `Task<RpcGrainResult<MsgXxx.Types.S>>`（`IRpcEmitResult`，不含不可序列化委托，携带 `Response`、`IsSuccess`、`SyncOtherTabsUserId`、`Pushes`）。Handler **统一通过 `await ctx.dispatchToGrainAsync(() => grain.exeXxx(...))`** 注入并在 `finally` 清理 `RequestContext`；`RpcReplyGrainCallFilter : IIncomingGrainCallFilter` 在单线程 Grain Turn 内先 `RequestContext.Remove` 再 `await context.Invoke()`，返回后**统一承接全部 3 类返回值**完成单次编码与严格 FIFO 发包（**100% Grain RPC 消除同端 `burst=2` 乱序、消除漏设上下文风险、消除跨线程可变对象竞态**）。对非 `[Reentrant]` 的 `GrainMpwWar`，自动行动在方法 `return` 前直接向自身邮箱投递即可保证晚于当前 Turn 退出后执行（见 4.1–4.2）。
4. **`ProtoGenerator` 强类型 `NetEndpoints` 静态注册 + M1a–M8 `NmhPublics` 零二次重写**：`ProtoGenerator` 服务端仅生成极简 `NetEndpoints.Generated.cs`（`public enum NetMsgCode : ushort`、`NetEndpoint<TC, TS>`、`public static class NetEndpoints`、`AllRequestMsgCodes` 与 `toNetPacket()`），不生成鉴权/派发代码，也不生成 `[ModuleInitializer]`/`NetProtocolMeta`。各域 `*Handlers.cs` 调用 `reg.Map(NetEndpoints.MsgXxx, HandleXxx, ...)` 静态注册——**C# 泛型推导在编译期原生封死 `msgCode`/`C`/`S` 错配**，零反射、零装箱、零 `Delegate.CreateDelegate`；`reg.FreezeAndValidate()` 生成静态 `O(1)` `HandlerEntry?[]` 表并校验重复注册、互斥选项、`maxBurst < 1` 及（M9 起）100% `AllRequestMsgCodes` 覆盖。**M1a 保持全部 280 个旧 `Nmh*.cs` 不动**，未迁移消息经 `NmhPublics.cs` 10 行 `switch (msgCode)` fallback 派发；M2–M8 每迁一域**一次性写成终态纯返回 `*Handlers.cs`** 并删除该域 `Nmh*.cs`、`NmhPublics` 分支与 `NetRequestLimiter.cs` 条目（见 3.2、4.3）。
5. **单原子停机门控、精确字节预算背压、动态写超时、UTC 时钟与永久 `Twgs.Tests`**：M0a 迁至 Kestrel 原生 `WebSocket`（`ListenAnyIP`、`HttpProtocols.Http1AndHttp2`、RFC 6455 Ping/Pong `20s`/`15s`、`Program.cs` 严格按 **`Kestrel → UseOrleans → NetService`** 注册确保逆序停机时 Silo 晚于 `NetService`、`long _gateState` 单原子停机门控、`PeriodicTimer`、`Timer.getCurrentTimestamp()` 直读 UTC）；发送泵同时受 `BoundedChannel(512)` 与 **精确 `long _queuedBytes` 16 MB 字节预算**双重约束（超限立即 `abort()`，防慢连接 OOM，`TryWrite` 失败必回滚计数），单次 `ws.SendAsync` 使用**按包体缩放的动态写超时**（`15s + bytes / 32_768`，上限 `60s`，防弱网误杀合法大包）；建立永久 xUnit 测试工程 `Twgs.Tests`（见 4.3–4.4）。
6. **前端纯净传输层、同连接迟到写回包提交（`_lateWriteReqIds`）+ 兜底 `onTimeoutSync`**：`Networks_Manager` 对 `LegacyEventSink` 与任何业务消息名零依赖（移除 `0001` 与 `MsgMpwCommonHandleBoot` 全局 Toast 硬编码，仅 M1–M8 对 `requestId === 0` 限流 `SystemError` 暂静音）；提供 `onAnyPush` 单一钩子；零分配 `getResponseErrorCode(sData)`；WS 无压缩直接解码（零主线程解压）；分层超时（读 `15s` / 写 `30s` / 大包写 `60s`）+ 写超时短心跳探活：**读超时/取消一律零解码丢弃；写超时先 reject UI Promise 解锁按钮，同时将 `requestId` 记入当前连接 `_lateWriteReqIds`（断线清空）**——若连接未断且服务端随后按 FIFO 返回 `errorCode === 0` 的响应，仍通过 `onLateWriteCommit` 正常提交领域状态与通知；仅当发生断线重连或超过二次兜底窗口仍未收到回包时，才触发 `onTimeoutSync` 对账（避免慢查询 31s 心跳正常时误触发全量 `SyncWar`）。`dispatchDecoded` 先删 `_pendingRequests` 再同步提交；DEV 分支内置 `window.__TW_NET_INSPECTOR__`（见 5.1、5.4）。
7. **不引入 TanStack Query：纯净零依赖 `ReadResource` + 上层 `defineDomainReadResource` + 选择性 IDB `v9 → v10`**：坚持 ~250 行零依赖 `ReadResource.ts`（零全局单例副作用，便于单测隔离；未来 React 仅需 ~15 行 `useReadResource` / `useSyncExternalStore`）。**不复制千行 `LegacyReadResource.ts`**，改用 ~20 行 `fromLegacyAccessor(accessor)` 适配器过渡（M9 删除）；强制 `id` 与 `scope: "public" | "user"` 自动登记收敛至上层领域工厂 **`defineDomainReadResource`**，收口 83 处手工 `DomainReadModelRegistry` 注册；`mutationEpoch` 递增时同步摘除 `_inFlightMap` 中的旧在途任务并 `abort()`（阻断 `force: "coalesce"` 搭上过期班车，且保护显式 `force: "restart"` 权威拉取不被较早竞态 Push 覆盖解析）；`IndexedDbAccessor.ts` 新增 `Store1.setMany`、向 `onUpgradeNeeded` 传 `event.oldVersion`、并禁用大 Blob `Store1/Store2._cache` 无界强引用缓存；**`v9 → v10` 仅按 `oldVersion < 10` 选择性删除重建 8 个小对象 Store 及存在双重 Gzip 的 `StoreSpmWarSaveSlotFullData`，完整保留其余 10 个大 Blob Store**（大 Blob 改为 `{ key, value, raw: true }` 惰性裸存并兼容读取旧 v9 Gzip，保护老玩家数百 MB 缓存）；冷目录优先走 `brief-snapshot` / `info-snapshot` 单次 `GET` + `setMany`（见 5.3）。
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
        Rpc["Networks_Rpc\n(strict Empty/NonEmpty payload;\n_migratedPushMsgSet gate M1b-M8;\nerrorCode==0 guard + onPushError;\n3-phase Push pipeline;\nonLateWriteCommit + fallback onTimeoutSync)"]
        EventSink["Networks_LegacyEventSink\n(internal.ts; try/catch isolated)"]
        RpcRes["Networks_RpcReadResource\n(defineDomainReadResource auto-register;\ncreateBatchLoader 0ms microtask GET ?ids=;\nbrief-snapshot / info-snapshot + setMany;\nHttpClient or WS RPC; single retry)"]
        ReadRes["Pure ReadResource.ts (79)\n(no TanStack; 0-dep; 0 global state;\nfromLegacyAccessor ~20 lines;\nmutationEpoch detaches in-flight;\nbounded L1 LRU; KeyedWriteBehindQueue;\nselective IDB v9->v10; lazy raw blobs)"]
        Retry["Networks_Retry\n(0000/0001/0005/429 policy;\nmaxAutoRetryWaitMs fail-fast;\nper-attempt limiter = 16)"]
        HttpCli["HttpClient.ts (M0b+/M1a+)\n(/api/public/* + /api/private/*;\nsame-origin or GET ?ids=;\nBearer httpAccessToken in memory;\nnative fetch + AbortSignal RST_STREAM;\noff-main-thread br/gzip)"]
        NM["Networks_Manager + NetProtocolMap\n+ WebsocketConnection\n(thin uncompressed WS 8B frame;\nonAnyPush; 0 toJson/business;\n15/30/60s probe; _lateWriteReqIds;\nM1-M8 reqId=0 silence; forceReconnect;\nDEV __TW_NET_INSPECTOR__)"]
        ReactOrApp --> Model
        ReactOrApp -->|"pass-through"| Rpc
        LegacyPanel -->|"reqXxx() unchanged"| LegacyBridge
        LegacyBridge -->|"legacyModelCommand / load"| Model
        LegacyBridge -->|"pass-through"| Rpc
        LegacyBridge -.->|"registers sink"| EventSink
        Model --> Rpc
        Model --> RpcRes
        Rpc --> EventSink
        Rpc -->|"request(onResponseCommit / onLateWriteCommit)"| NM
        RpcRes --> EventSink
        RpcRes --> ReadRes
        RpcRes --> Retry
        RpcRes -->|"public & private reads"| HttpCli
        Model --> Retry
        Retry -->|"WS RPC"| NM
        Retry -->|"HTTP/2 read"| HttpCli
    end

    subgraph Server["TinyWarsGameServerCs (.NET 10 + Orleans 9 + Kestrel + Twgs.Tests)"]
        direction TB
        PublicHttp["Kestrel HTTP/2 /api/public/* (M0b)\n(same-origin proxy / CORS PreflightMaxAge;\nCF-Connecting-IP RateLimiter 429;\nbrief-snapshot / info-snapshot;\n4 Leaderboards + 4 public At;\nReplay LRU/single-flight; v==cur immutable)"]
        PrivateHttp["Kestrel HTTP/2 /api/private/* (M1a+)\n(Bearer httpAccessToken bound to WS session;\nCache-Control: no-store;\nHalfwayReplay / SpmSave / MeMapData / RlwSave)"]
        WS["NetService.HandleWebSocketAsync\n(1. long _gateState TryEnter  2. len < 8\n3. Parse 8B LE  4. Dup 0003 & MaxInFlight 0005\n5. Strict Flags bits 2..7==0  6. Registry/Fallback\n7. Auth / ForbidGuest / OneWay 15s  8. Parse C\n9. Enter in-flight  10. Dispatch)"]
        Registry["NetEndpoints.Generated.cs\n+ NetHandlerRegistry\n(O(1) HandlerEntry?[] array;\n0 reflection; C# generic type safety;\nM1a-M8 NmhPublics switch fallback)"]
        Filter["RpcReplyGrainCallFilter\n(100% Grain RPCs via dispatchToGrainAsync;\nRequestContext.Remove BEFORE Invoke;\nencodes once in turn -> reply\n-> ErrorCode==0 syncOtherTabs -> pushes)"]
        Grains["~20 *Handlers.cs + 37 Grains\n(0 RpcReplyTarget/INetService reply in Grains;\n~75% Immutable(TS); 13 cached NetPacket;\n~20% RpcGrainResult(TS), 0 delegates;\nInbound Immutable(T); 34 War Executors M6)"]
        Reply["INetService.reply / push-only\n(O(1) MsgCode check; reqId==0 -> Push;\nEncodedPacket / ref-counted PooledPacket;\nhttpAccessToken lifecycle map)"]
        Pump["NetClientConnection\n(native WebSocket; _closeState 4-state;\nBoundedChannel(512) + exact _queuedBytes 16MB;\nsize-scaled write timeout 15s..60s;\nzero compression; zero cross-thread IMessage)"]
        Cache[("13 Grains / 20 Caches\nSingle canonical raw Protobuf\nReadOnlyMemory(byte)")]
        WS --> Registry --> Grains
        Grains -.->|"in-turn emit via Filter (100%)"| Filter
        Filter --> Reply
        Reply --> Pump
        WS -->|"SystemError / guard fallback"| Pump
        Cache --> Grains
        Cache --> PublicHttp
        PublicHttp -->|"snapshot / single SQL / Grain"| Grains
        PrivateHttp -->|"validate httpAccessToken"| Reply
        PrivateHttp -->|"single Grain / Store"| Grains
    end

    HttpCli <-->|"HTTP/2 + application/x-protobuf\n(edge br/gzip; public immutable / private no-store)"| PublicHttp
    HttpCli <-->|"HTTP/2 Bearer httpAccessToken\n(no-store; off-main-thread br/gzip)"| PrivateHttp
    NM <-->|"Thin uncompressed WS 8B frame\n[4B requestId][2B msgCode][1B flags][1B reserved][C / S protobuf]"| WS
    Pump -->|"Response / SystemError: reqId + flags\nPush: reqId=0 + FrameKind.Push"| NM
```

---

## 3. 传输帧头、Proto、代码生成与错误码规范

### 3.1 WebSocket 8 字节对齐无压缩二进制帧协议规范

所有 WebSocket 二进制帧（上行与下行）统一采用 8 字节小端对齐帧头：

| 字节偏移 | 长度 | 编码 | 含义 |
| :---: | :---: | :--- | :--- |
| `0..3` | 4 字节 | `uint32` LE | `requestId`：`0` = 服务端 Push（及过渡期旧 `send()`）；`1..0xFFFFFFFF` = 客户端 RPC（全局单调自增，回绕跳过 `0`，严禁重连/销毁时重置） |
| `4..5` | 2 字节 | `uint16` LE | `msgCode`：`MessageContainer` 字段号（当前最大 `584`，上限 `65535`） |
| `6` | 1 字节 | `uint8` | `flags`（见下表） |
| `7` | 1 字节 | `uint8` | `reserved`：恒置 `0`（预留协议版本/扩展槽） |
| `8..N-1` | `N - 8` 字节 | 裸 Protobuf | 上行 = 裸 `MsgXxx.C`；下行 = 裸 `MsgXxx.S` 或 `MsgCommonError.S` |

`FrameFlags` 位定义（`byte`）：
- **Bits `0..1`（`FrameKind = flags & 0x03`）**：`0 = Push`（`requestId == 0`，及过渡期旧 `send()`）；`1 = Request`（`requestId > 0`）；`2 = Response`（`requestId > 0`）；`3 = SystemError`（`msgCode = 2` 即 `MsgCommonError`，可带 `requestId > 0` 或 `0`）。
- **Bits `2..7`**：**恒置 `0`**。服务端与客户端收到 `(flags & 0xFC) != 0` 的帧一律拒收（服务端回 `SystemError(requestId, 0004)`，客户端丢弃并记 Warn）。
- **为何彻底取消 WS 帧内自定义压缩**：
  - 公开缓存大包（13 个缓存 Grain 中全部 10 个公开缓存域，含地图、录像、统计、榜单、公开锦标赛、用户公开资料）统一卸载至 HTTP/2 `/api/public/*`；私有只读大快照（`HalfwayReplay`、`SpmSave`、`MeMapData`、`RlwSave`）通过短生命周期 `httpAccessToken` 卸载至 HTTP/2 `/api/private/*`，由浏览器 C++ 线程**离主线程**完成 `br`/`gzip` 解压且原生支持 `AbortSignal` `RST_STREAM`。
  - 卸载后 WS 绝大多数帧都在 `2 KB` 以内（纯 Gen0），既无需在 13 个 Grain 维护双格式压缩缓存，也无需在前端主线程同步解压卡顿渲染帧；极少数 `>= 85 KB` 的 WS 帧（如留守 WS 的 `ContinueWar` / `SyncWar`）通过发射时池化引用计数 **`PooledPacket`**（`ArrayPool<byte>.Shared` + `WriteTo(IBufferWriter<byte>)`）实现零 LOH 写出。
  - 若未来实测留守 WS 的战局大包带宽仍成为瓶颈，再单独评估 Kestrel 原生 RFC 7692 `permessage-deflate`（`DisableContextTakeover`），换取浏览器原生离主线程解压。
- **帧长守卫**：前后端收到 `< 8` 字节二进制帧直接丢弃（记 Debug/Warn，不抛异常）。

### 3.2 `CommonProto.proto` 与 `ProtoGenerator/index.ts` 改动（M1a）

文件：`../TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`（edition `2024`，**禁整文件读**；`reserved` 仅允许数字）。保持 `NetMessage.MessageContainer` 原样仅作 `msgCode` 注册表，共 **5 处精准改动**：
1. **`NetMessage.MsgUserGetPublicInfoArray.S`（约 L4686–4689）**：新增 `repeated User.UserPublicInfo userPublicInfoArray = 3;`。
2. **退役死协议 `MsgGmDeleteSpmAllScoreAndReplay`（L4302、L7739–7749）**：`487` 改为 `reserved 487;` 并删除 message 定义；前端同步删除 `UserGameManagementPanel._btnDeleteAllSpmRank`（L74）、`GmProxy` 与 `Mapping.ts` 对应项（后端 `NetRequestLimiter.cs` 死项随 M1a 清理该条，整文件于 M9 删）。
3. **`Map.NormalMapBriefData`（约 L860–875）**：新增无 `[default = false]` 的 `bool hasMrwFogRule = 12;` 与 `bool hasMrwNonFogRule = 13;`（借 edition `2024` 显式存在性识别旧 IDB 缓存，消除冷缓存排位筛选 `RawData` 风暴）。
4. **`NetMessage.MsgCommonError.S`（约 L4409–4415）**：新增无默认值的 `uint32 retryAfterMs = 2;`。
5. **登录响应下发短生命周期 `httpAccessToken`**：
   - `NetMessage.MsgUserLogin.S`（L4651–4655）：新增 `string httpAccessToken = 4;`；
   - `NetMessage.MsgUserSilentLogin.S`（L4840–4845）：新增 `string httpAccessToken = 5;`。
   该 token 仅驻留前后端内存，与当前 WS 会话 `(connectionId, userId)` 强绑定，登出/踢线/断线立即失效，仅供 HTTP/2 `/api/private/*` 使用（绝不写 Cookie / `localStorage`）。

扩展 `../TinyWarsExternals/utils/ProtoGenerator/index.ts`（**须先 `tsc -p tsconfig.json` 重编 `index.js` 再跑 `publish.bat`**）：
1. **前端 `ViteClientSchemaGenerator` 跳过死外壳 + `generateFilesForNetProtocolMap()`**：
   - 跳过并清理 `MessageContainer.ts` 与 292 个外层 `Msg*.ts`（约 1.9 MB），仅保留 `MsgXxx/C.ts`、`MsgXxx/S.ts`。
   - 生成扁平 `../../../TinyWarsClientInVite/src/networks/NetProtocolMap.ts`（零 `../internal.ts` 导入；于 `src/internal.ts` 导出为 `Networks_NetProtocolMap`，位于 `Networks_Manager` 之前）：
     - `NetRequestMap`（剔除 10 个无 `C` 纯推送）、`NetResponseMap`、`DecodedNetResponse`（`sData` 恒非空）；
     - 严格区分空请求与有参请求：`EmptyRequestMsgName`、`NonEmptyRequestMsgName` 与运行时 `EMPTY_REQUEST_MSG_SET` / `isEmptyRequestMsg(msgName)`；
     - `encodeRequestPayload`（兼容 `C` 实例与 `CJson`）与 `decodeResponsePayload(msgCode, body)`；
     - 零分配通用 `getResponseErrorCode(sData)`：`(sData as { getErrorCode?: () => number | null | undefined }).getErrorCode?.() ?? 0`。
2. **服务端跳过并清理 `MessageContainerAccessor.cs`**（删除 3,788 行死代码）。
3. **服务端 `generateFilesForServerNetEndpoints()`** -> `../../../TinyWarsGameServerCs/Twgs.Common/src/Proto/NetEndpoints.Generated.cs`：
   - 生成 `public enum NetMsgCode : ushort`（292 个消息号常量）；
   - 生成强类型端点描述符 `public readonly record struct NetEndpoint<TC, TS>(ushort MsgCode, MessageParser<TC> Parser) where TC : IMessage<TC> where TS : IMessage<TS>;`；
   - 生成 `public static class NetEndpoints`，为每个带 `C` 的请求消息生成 1 行静态字段（如 `public static readonly NetEndpoint<MsgUserSetNickname.Types.C, MsgUserSetNickname.Types.S> MsgUserSetNickname = new(28, MsgUserSetNickname.Types.C.Parser);`）；
   - 生成 `public static readonly ImmutableArray<ushort> AllRequestMsgCodes`（供启动期/单测校验 100% 协议覆盖）；
   - 生成 `s.toNetPacket()`（将预编码原始字节封装为 `NetPacket`）。
   - **不再生成** `TypedPacket<TS>`、`toTypedPacket()`、`NetResponseMeta<TS>`、`[ModuleInitializer]` 或 `NetProtocolMeta`——编译期类型安全直接由 C# `NetEndpoint<TC, TS>` 泛型推导保证（零编译器插件、零运行时反射）。

> **生成校验**：`publish.bat` 中间步骤失败仍可能返回退出码 `0`，务必核查完整日志与 diff，并将新增生成文件列入 `AGENTS.md` 禁手改清单。

### 3.3 `ErrorCodeGenerator` 新增错误码（M1a）

在 `../TinyWarsExternals/utils/ErrorCodeGenerator/src/SrcServerErrorCode.ts` **末尾追加**后跑 `publish.bat`：
```ts
    NetService_OnWebSocketReceived_0000, // 客户端上行 requestId 为 0 / 缺失（M9 强校验拒收）
    NetService_OnWebSocketReceived_0001, // handler 执行期发生未捕获异常兜底
    NetService_OnWebSocketReceived_0002, // 防御性兜底：异常返回空包或 msgCode 与请求不匹配
    NetService_OnWebSocketReceived_0003, // 同一连接存在并发重复的在途 requestId（以 requestId=0 / SystemError 拒收）
    NetService_OnWebSocketReceived_0004, // 未知 msgCode / 无 C 纯推送 / C 反序列化失败 / 超大帧 / 非法 FrameFlags（含非零高位）
    NetService_OnWebSocketReceived_0005, // 单连接在途并发 RPC 数量达到上限（MaxInFlightRequests）
```

---

## 4. 后端架构与实现规范（`TinyWarsGameServerCs`）

**现状基准（实码核实）**：全仓共 **280 个 `Nmh*.cs`**（59 个纯 `Nmh`、221 个向 Grain 透传 `connectionId`）、37 个 Grain 类文件、`Twgs.Grains.Interfaces` 对 `CommonProto` **0 引用**（235 处 `connectionId` 接口引用，0 个 `[Reentrant]` Grain）、171 处 `checkIsGuestUserId` 匹配（含 4 处注释，有效约 167 处）。

**推进策略**：`M0a` 迁 Kestrel、修 `HostedService` 顺序 / `_queuedBytes` 背压 / 动态写超时 / `Timer.cs` UTC 并建 `Twgs.Tests`（**可独立上线**） → `M0b` 开放 Kestrel HTTP/2 `/api/public/*`（含全量目录 `brief-snapshot`/`info-snapshot`、4 类榜单、4 类公开锦标赛、`CF-Connecting-IP` 限流与同源/`GET ?ids=` 方案，**可独立上线**） → `M1a` 切 8B 无压缩帧头 + `NetEndpoints.Generated.cs` + `NetHandlerRegistry`（未迁移走 `NmhPublics` 10 行 fallback，**280 个 `Nmh*.cs` 零改动**）+ 发射时单次不可变编码（`PooledPacket`）+ 100% Turn 锁内 `RpcReplyGrainCallFilter` + `httpAccessToken` 与 `/api/private/*` 底座 + Silo 集成验证 → `M2–M8` 按域**一次性**重写为终态纯返回 Grain 与 `*Handlers.cs` 并同步切 HTTP/2 读端点、删该域 `Nmh*.cs` / `NmhPublics` 分支 / `NetRequestLimiter` 条目 → `M9` 开 `StrictRequireRequestId` 并删空壳退场过渡层。

### 4.1 `Immutable<TS>`、`EncodedPacket` / `PooledPacket`、`RpcGrainResult<TS>` 与 100% `RpcReplyGrainCallFilter`

1. **`Twgs.Common/src/Net/NetPacket.cs`**：
   ```csharp
   using System.Buffers;
   using System.Buffers.Binary;
   using System.Collections.Immutable;
   using Google.Protobuf;
   using Orleans;
   using Orleans.Concurrency;

   namespace Twgs.Common.Net;

   /// <summary>
   /// 不可变原始 Protobuf 载荷包（Push、广播、13 个缓存 Grain 共享复用）。
   /// 单一规范格式（无压缩标记），同时供 HTTP/2 直出与 WS 写出。
   /// </summary>
   [Immutable]
   [GenerateSerializer]
   public readonly record struct NetPacket(
       [property: Id(0)] ushort               MsgCode,
       [property: Id(1)] ReadOnlyMemory<byte> Payload
   ) {
       public bool isEmpty => this.MsgCode == 0;
   }

   /// <summary>
   /// 池化引用计数发送帧（仅用于 >= 85 KB 的罕见 WS 大包，如留守 WS 的 ContinueWar / SyncWar）。
   /// 在发射瞬间（Grain Turn 内）通过 WriteTo(IBufferWriter) 直接写入偏移 [8..]，零 LOH、零跨线程可变共享、多端只编一次。
   /// </summary>
   public sealed class PooledPacket {
       private byte[]? _rented;
       private int     _length;
       private int     _refCount;

       public int TotalFrameLength => this._length;

       internal PooledPacket(byte[] rented, int length) {
           this._rented   = rented;
           this._length   = length;
           this._refCount = 1;
       }

       public void retain() => Interlocked.Increment(ref this._refCount);

       public void release() {
           if (Interlocked.Decrement(ref this._refCount) == 0) {
               var buf = Interlocked.Exchange(ref this._rented, null);
               if (buf is not null) {
                   ArrayPool<byte>.Shared.Return(buf);
               }
           }
       }

       public ReadOnlyMemory<byte> getFrameMemory(uint requestId, ushort msgCode, byte flags) {
           var buf = this._rented ?? throw new ObjectDisposedException(nameof(PooledPacket));
           // 若多端复用，调用方须确保不同 requestId/flags 不共享同一 8B 头；多端 Push 头均为 (0, msgCode, Push)。
           var span = buf.AsSpan(0, 8);
           BinaryPrimitives.WriteUInt32LittleEndian(span[0..4], requestId);
           BinaryPrimitives.WriteUInt16LittleEndian(span[4..6], msgCode);
           span[6] = flags;
           span[7] = 0;
           return buf.AsMemory(0, this._length);
       }
   }

   /// <summary>
   /// 进程内不可变已编码包（不跨 Orleans，绝不携带可变 IMessage 引用）。
   /// 小包（< 85 KB）为 Gen0 ReadOnlyMemory<byte>；大包（>= 85 KB）为引用计数 PooledPacket。
   /// _queuedBytes 始终为精确字节数。
   /// </summary>
   public readonly struct EncodedPacket {
       public const int LargePacketThresholdBytes = 85_000;

       public ushort               MsgCode { get; }
       public ReadOnlyMemory<byte> Payload { get; }
       public PooledPacket?        Pooled  { get; }
       public int                  FrameByteLength => this.Pooled is not null ? this.Pooled.TotalFrameLength : 8 + this.Payload.Length;

       private EncodedPacket(ushort msgCode, ReadOnlyMemory<byte> payload, PooledPacket? pooled) {
           this.MsgCode = msgCode;
           this.Payload = payload;
           this.Pooled  = pooled;
       }

       public static EncodedPacket fromNetPacket(NetPacket packet) => new(packet.MsgCode, packet.Payload, null);

       /// <summary>在发射瞬间（Grain Turn 内）单次编码；大包直接 WriteTo(IBufferWriter) 避开 LOH。</summary>
       public static EncodedPacket encodeOnce(ushort msgCode, IMessage message) {
           var payloadSize = message.CalculateSize();
           if (8 + payloadSize < LargePacketThresholdBytes) {
               var bytes = new byte[payloadSize];
               using var cos = new CodedOutputStream(bytes);
               message.WriteTo(cos);
               return new(msgCode, bytes, null);
           }
           var rented = ArrayPool<byte>.Shared.Rent(8 + payloadSize);
           var writer = new FixedOffsetBufferWriter(rented, 8);
           message.WriteTo(writer);
           return new(msgCode, default, new PooledPacket(rented, 8 + writer.WrittenCount));
       }

       public void retainIfPooled() => this.Pooled?.retain();
       public void releaseIfPooled() => this.Pooled?.release();
   }

   /// <summary>非泛型显式 RPC 回包目标（仅由 RpcContext.dispatchToGrainAsync 经 RequestContext 传递，绝不进入 Grain 方法签名）。</summary>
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
       [property: Id(0)] int?                TargetUserId,
       [property: Id(1)] ImmutableArray<int> TargetUserIds,
       [property: Id(2)] bool                BroadcastAll,
       [property: Id(3)] bool                BroadcastUsersOnly,
       [property: Id(4)] NetPacket           Packet,
       [property: Id(5)] bool                ExcludeRequesterConnection = false
   );

   /// <summary>供 RpcReplyGrainCallFilter 在 Grain Turn 内统一有序发包的非泛型接口（零委托，可安全序列化）。</summary>
   public interface IRpcEmitResult {
       ushort                          MsgCode             { get; }
       IMessage                        ResponseMessage     { get; }
       bool                            IsSuccess           { get; }
       int?                            SyncOtherTabsUserId { get; }
       ImmutableArray<PushInstruction> Pushes              { get; }
   }

   /// <summary>
   /// 多标签页同步写与多人/严格序写（~20%，~55 个）的纯返回包装对象。
   /// Grain 方法零 INetService / RpcReplyTarget / Action 委托依赖，直接单测返回值；
   /// Filter 在 Turn 内保证 encodeOnce → reply → syncOtherTabs → pushes 严格有序。
   /// </summary>
   [Immutable]
   public sealed class RpcGrainResult<TS> : IRpcEmitResult where TS : IMessage<TS> {
       public ushort                          MsgCode             { get; }
       public Immutable<TS>                   Response            { get; }
       public bool                            IsSuccess           { get; }
       public int?                            SyncOtherTabsUserId { get; }
       public ImmutableArray<PushInstruction> Pushes              { get; }

       IMessage IRpcEmitResult.ResponseMessage => this.Response.Value;

       public RpcGrainResult(
           ushort                          msgCode,
           TS                              response,
           bool                            isSuccess,
           int?                            syncOtherTabsUserId = null,
           ImmutableArray<PushInstruction> pushes              = default
       ) {
           this.MsgCode             = msgCode;
           this.Response            = response.AsImmutable();
           this.IsSuccess           = isSuccess;
           this.SyncOtherTabsUserId = isSuccess ? syncOtherTabsUserId : null;
           this.Pushes              = pushes;
       }
   }

   /// <summary>供 RpcReplyGrainCallFilter 统一提取任意 Immutable&lt;TS&gt; 返回值的轻量非泛型辅助接口或模式匹配器。</summary>
   public interface IImmutableProtoExtract {
       bool TryExtractMessage(object? result, out IMessage message);
   }
   ```
   - **Protobuf 序列化器与 `Immutable<T>` 边界**：引入官方 `Microsoft.Orleans.Serialization.Protobuf 9.1.2`（`builder.Services.AddSerializer(sb => sb.AddProtobufSerializer())`）。单进程 co-hosted Orleans 9 对 `Immutable<T>`（`res.AsImmutable()`）原生跳过 `DeepCopier`，因此**入参大对象**（如 `Immutable<WoContainer>`、`Immutable<MsgMcrCreateRoom.Types.C>`、`SpmSave`/`MeMapData`/`RlwSave`）与**全部非缓存读/单目标出参（~75%）**均实现零 `Clone()`、零编译期闭泛型膨胀。并且由于编码在 **Grain Turn 锁内**同步完成，像 [GrainNormalMap.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/NormalMaps/GrainNormalMap.cs#L770-L778) 直接挂接内部可变子字段的写法也**不再存在跨线程并发数据竞争**。
   - **`PooledPacket` 复用与头字节安全注意**：当 `reply(target, encoded)` 与 `syncOtherTabs(uid, encoded)` 共享同一个 `>= 85 KB` 的 `PooledPacket` 时，因为 `reply` 帧头带 `target.RequestId + FrameKind.Response` 而 `push` 帧头为 `(0, msgCode, FrameKind.Push)`，对**多端共享的大包**应仅共享不可变 payload（或 `reply` 与 `push` 各自写入只读 `FrameHeader` 8B + 共享同一池化 payload 段 `[8..]`，由 `SendAsync` 写 8B 栈/租借头或双段发送），避免并发写同一块 `[0..8]` 覆盖帧头！
   - **`RpcReplyGrainCallFilter : IIncomingGrainCallFilter`（统一承接 100% Grain RPC，注册于 `builder.Host.UseOrleans(silo => silo.AddIncomingGrainCallFilter<RpcReplyGrainCallFilter>())`）**：
     ```csharp
     public sealed class RpcReplyGrainCallFilter(INetService netService) : IIncomingGrainCallFilter {
         public const string ReplyTargetKey = "tw.rpc.replyTarget";

         public async Task Invoke(IIncomingGrainCallContext context) {
             var targetObj = RequestContext.Get(ReplyTargetKey);
             if (targetObj is not RpcReplyTarget target) {
                 await context.Invoke();
                 return;
             }

             // 必须在 await context.Invoke() 之前移除，数学上杜绝嵌套 Grain 调用或 fire-and-forget 泄漏上下文！
             RequestContext.Remove(ReplyTargetKey);
             await context.Invoke(); // 不加 ConfigureAwait(false)，恢复仍在同一 Grain Turn 锁内

             switch (context.Result) {
                 case IRpcEmitResult emit: {
                     var encoded = EncodedPacket.encodeOnce(emit.MsgCode, emit.ResponseMessage);
                     try {
                         netService.reply(target, encoded);
                         // 仅当 IsSuccess (ErrorCode == 0) 时集中推送其他标签页，杜绝人为在错误分支漏判
                         if (emit.IsSuccess && emit.SyncOtherTabsUserId is int uid) {
                             netService.push(uid, encoded, excludeConnectionId: target.ConnectionId);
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
                     } finally {
                         encoded.releaseIfPooled();
                     }
                     break;
                 }
                 case NetPacket packet:
                     netService.reply(target, EncodedPacket.fromNetPacket(packet));
                     break;
                 case var result when TryExtractImmutableMessage(result, out var msg): {
                     // 覆盖全部 ~75% 返回 Immutable<MsgXxx.Types.S> 的非缓存读与单目标命令，100% 享受 Turn 内严格保序！
                     var encoded = EncodedPacket.encodeOnce(target.ExpectedMsgCode, msg);
                     try {
                         netService.reply(target, encoded);
                     } finally {
                         encoded.releaseIfPooled();
                     }
                     break;
                 }
             }
         }

         private static bool TryExtractImmutableMessage(object? result, out IMessage message) {
             if (result is IMessage direct) { message = direct; return true; }
             // 通过缓存的泛型提取器读取 Orleans Immutable<T>.Value（零每次反射），或让 NetEndpoints 生成轻量包装。
             return ImmutableMessageHelper.TryUnwrap(result, out message);
         }
     }
     ```
     > **关键约束**：`encoded` 在进入 `reply`/`push` 时对每个实际入队成功的连接执行 `retainIfPooled()`，Filter 的 `finally` 执行 `releaseIfPooled()` 归还自身引用；若 `context.Invoke()` 抛异常，Filter 直接冒泡，不发出任何包，由 Handler 兜底回 `0001`。当单测直接调 Grain（`target == null`）时，Filter 完全透明。

2. **`Twgs.MainServer/src/Net/RpcContext.cs`**：
   - 封装 `INetService`、`IClusterClient`、`RpcReplyTarget Target`、`ConnectionId`、`RequestId`、可空 `int? RequesterUserId`。
   - **唯一推荐 Grain 派发入口 `dispatchToGrainAsync`**（彻底消灭手动设/忘设 `RequestContext` 的风险，且不会在调用前置校验 Grain 如 `checkHasMap` 时误污染上下文）：
     ```csharp
     public async Task dispatchToGrainAsync<TResult>(Func<Task<TResult>> invokeGrain) {
         RequestContext.Set(RpcReplyGrainCallFilter.ReplyTargetKey, this.Target);
         try {
             _ = await invokeGrain();
         } finally {
             RequestContext.Remove(RpcReplyGrainCallFilter.ReplyTargetKey);
         }
     }
     ```
   - 仍保留 `reply(ushort, IMessage)` / `reply(NetPacket)` / `reply(EncodedPacket)` 仅供**不经过目标 Grain**（如参数校验错误早退、Handler 直接查 Store 或登录编排多推）的分支使用。
   - **登录例外（不经 `dispatchToGrainAsync` 广播）**：`UserHandlers` 直接 `await grain.exeUserLogin(...)` 拿回结果对象（含 `UserSelfInfo` 与签发的 `httpAccessToken`），先 `ctx.reply` 再发 9 条登录初始化推送。

3. **正交 `INetService`（M1a 引入，过渡期保留旧 `send(...)`，M9 删除）**：
   - **Push-only**（恒发 `requestId = 0, FrameKind.Push`）：`push(in ConnectionIdType, NetPacket/EncodedPacket)`、`push(int userId, NetPacket/EncodedPacket, excludeConnectionId?)`、`push(in IEnumerable<int>, NetPacket, excludeConnectionId?)`、`pushBroadcast(NetPacket, bool usersOnly, excludeConnectionId?)` 及 `pushAsync(..., Task<NetPacket>, ILogger)`。
   - **显式有序 Reply**：`bool reply(in RpcReplyTarget target, EncodedPacket packet)`（含 `NetPacket` 重载）。先做 `O(1)` 校验 `packet.MsgCode == target.ExpectedMsgCode`：
     - **`target.RequestId > 0`**：原子调 `connection.tryMarkReplied(target.RequestId)` 后立即以 `FrameKind.Response` 入队 `_sendChannel`（已回包或已关连静默返 `false`）；
     - **`target.RequestId == 0`（M1–M8 旧 `send()` 过渡路径）**：**跳过 `tryMarkReplied(0)`**，直接以 `FrameKind.Push` 入队 `_sendChannel`（防止旧请求命中已迁移处理器时被静默丢包）。
   - **内存态 `httpAccessToken` 会话管理（M1a 引入，供 `/api/private/*`）**：
     - `string issueHttpToken(string connectionId, int userId)`（`RandomNumberGenerator.GetBytes(32)` → Base64Url，与 `connectionId` 双向索引，踢线/登出/断线自动吊销）；
     - `bool tryValidateHttpToken(ReadOnlySpan<char> bearerToken, out int userId)`（`O(1)` 查表 + 验证对应连接仍存活）；
     - `void revokeHttpTokenByConnection(string connectionId)` / `void revokeHttpTokenByUser(int userId)`。

### 4.2 终态三类纯返回 Grain 契约与 34 个战局执行器

全部 280 个处理器与 37 个 Grain 终态彻底脱钩 `connectionId`、`RpcReplyTarget` 与 `INetService` 回包调用（`GrainUser` 仅保留 `tryAddUserConnection`/`kickConnections` 等会话生命周期方法）：

- **第一类 · 非缓存读与单目标命令（~75%）**：
  - Grain 返回 `Task<Immutable<MsgXxx.Types.S>>`（`res.AsImmutable()`）；Handler 调用 `await ctx.dispatchToGrainAsync(() => grain.exeXxx(...))`，由 `RpcReplyGrainCallFilter` 在 Turn 锁内单次编码并 `reply`（100% 消除 `burst=2` 乱序）。
- **第二类 · 13 个缓存 Grain（20 处缓存，单份规范原始 Protobuf `ReadOnlyMemory<byte>`）**：
  - Grain 内部仅维护一份原始 `ReadOnlyMemory<byte>`（供 HTTP/2 `/api/public/*` 零拷贝直出）；WS 读接口返回 `Task<NetPacket>`，Handler 调用 `await ctx.dispatchToGrainAsync(...)` 由 Filter 在 Turn 内直接发出。
- **第三类 · 多标签页同步写与多人/严格序写（~20%，~55 个，含原 `[SyncOtherTabs]`、房间、聊天、`GrainAutoTourney`、`GrainMpwWar`）**：
  - Grain 返回 `Task<RpcGrainResult<MsgXxx.Types.S>>`；Handler 调用 `await ctx.dispatchToGrainAsync(() => grain.exeXxx(...))`，由 `RpcReplyGrainCallFilter` 在 **Grain Turn 锁内**原子完成 `encodeOnce → reply → (IsSuccess ? syncOtherTabs) → pushes`。
  - **原 `[SyncOtherTabs]`（~25 个）**：如 `NmhUserSetNickname` 下沉为 `GrainUser.exeUserSetNickname(string nickname)` 返回 `Task<RpcGrainResult<MsgUserSetNickname.Types.S>>`（成功时传 `isSuccess: true, syncOtherTabsUserId: this._userId`，失败分支 `isSuccess: false`），Filter 集中断言 `IsSuccess` 后推其他标签页——**同端 `burst=2` 连点与跨标签页乱序概率数学上为 `0`**。

**34 个战局操作执行器（`Common.postProcessMpwWarOperation`，M6）**：
- `MessageCreator` 返回 `MsgMpwExecuteWarOperation.Types.S`；删除 `Executor.sendResponseForError`（错误直接返回带 `WarId` 的失败 `RpcGrainResult<MsgMpwExecuteWarOperation.Types.S>`，顺带修复 Bug #4）。
- `GrainMpwWar.exeMpwExecuteWarOperation(int requesterUserId, Immutable<WoContainer> actionContainer)` 返回 `Task<RpcGrainResult<MsgMpwExecuteWarOperation.Types.S>>`（彻底去掉 `string connectionId`！）。
- `postProcessMpwWarOperation` 不再落库前直调 `netService.push`，返回 `(HalfwayActions, RequesterReply, PlayerPushes)`（`PlayerPushes` 使用 `ExcludeRequesterConnection: true` 排除发起连接，迷雾视角 `requesterReply` 即使离线也生成）。
- **无需委托回调**：因为 `GrainMpwWar` 非 `[Reentrant]`，且 Filter 在 `await context.Invoke()` **之前**已移除 `RequestContext`，只需在 `exeMpwExecuteWarOperation` 的 `return new RpcGrainResult(...)` **之前**调用：
  ```csharp
  _ = this.AsReference<IGrainMpwWar>().checkAndHandleAutoActionRecursively();
  return new RpcGrainResult<MsgMpwExecuteWarOperation.Types.S>(...);
  ```
  该调用仅向自身 Grain 邮箱投递下一条消息，**绝不会在当前 Turn（含 Filter 完成 `reply` + 全部 `pushes`）退出之前开始执行**，严格保证 4 步因果顺序：1. Grain 内 MySQL 落库并投递后续自动行动 → 2. Filter 编码并发 `reply(target, requesterReply)` → 3. Filter 遍历 `Pushes` 推其余标签页/玩家 → 4. Turn 退出后 Op N+1 才开始执行。

### 4.3 `NetEndpoints` 静态注册、`NmhPublics` 过渡 fallback 与 `NetClientConnection`

1. **`NetHandlerRegistry`（`Twgs.MainServer/src/Net/NetHandlerRegistry.cs`，零反射、零编译器插件）**：
   - 使用 `ProtoGenerator` 生成的 `NetEndpoints.MsgXxx`（`NetEndpoint<TC, TS>`）直接静态注册，C# 泛型推导编译期强制 `msgCode`、`TC`、`TS` 完全一致（从根源消除 Bug #5 类错配）：
     ```csharp
     public static void Register(NetHandlerRegistry reg) {
         reg.Map(
             NetEndpoints.MsgUserSetNickname,
             HandleUserSetNickname,
             forbidGuest : true,
             rateLimit   : RateLimitTier.Default
         );
     }
     ```
   - `Map<TC, TS>(NetEndpoint<TC, TS> endpoint, Func<TC, RpcContext, Task> handler, bool allowAnonymous = false, bool forbidGuest = false, RateLimitRule? rateLimit = null)` 在启动期校验：
     - 同一 `endpoint.MsgCode` 重复注册 → 抛异常；
     - `allowAnonymous && forbidGuest` 互斥冲突 → 抛异常；
     - `rateLimit.maxBurst < 1`（退役历史 `1/5`、`1/100`） → 抛异常；
     - 封装为强类型 `HandlerEntry`（直接调用 `endpoint.Parser.ParseFrom(cSpan)` 与 `handler(c, ctx)`，**零反射、零装箱、零 `Delegate.CreateDelegate`**）。
   - `FreezeAndValidate(bool requireFullCoverage)` 生成不可变 `HandlerEntry?[]`（以 `ushort msgCode` 为索引，`O(1)` 零分配查表）；**M9 传 `true`** 强制校验 `NetEndpoints.AllRequestMsgCodes` 100% 覆盖（M1a–M8 另由 `Twgs.Tests` 单测断言 `migratedCodes ∪ fallbackCodes == AllRequestMsgCodes`）。
   - **默认策略**（`0` 为全局桶 `(50, 25)`；默认 `allowAnonymous = false`、`forbidGuest = false`、`rateLimit = RateLimitTier.Default`）：
     - `allowAnonymous: true`（8 个）：`MsgCommonHeartbeat`、`MsgCommonLatestConfigVersion`、`MsgUserLogin`、`MsgUserLogout`、`MsgUserRegister`、`MsgUserRequestPasswordVerificationCode`、`MsgUserResetPasswordWithEmail`、`MsgUserSilentLogin`；
     - `RateLimitTier`：`Default = (2, 1)`、`HighFreqRead = (20, 10)`、`BatchRead = (20, 10)`、`SlowWrite = (1, 1/4)`、`Cooldown30s = (1, 1/30)`、`Cooldown200s = (1, 1/200)`，保留自定义 `RateLimitRule(maxBurst, recoveryPerSec)` 供心跳等特例使用。
   - **M1a–M8 零二次重写过渡机制**：
     - **M1a 不改动 280 个旧 `Nmh*.cs` 文件**！仅对 `NmhPublics.cs`（346 行）做一次性简单替换：把 `handle(..., MessageContainer msg)` 改为 `handle(..., ushort msgCode, ReadOnlySpan<byte> cSpan)`，内用 `switch (msgCode)` 直接 `MsgXxx.Types.C.Parser.ParseFrom(cSpan).handle(...)`。
     - Step 6 查 `NetHandlerRegistry.TryGet(msgCode)` 未命中时，先查全局桶（`0001`）后直接 fallback 至 `NmhPublics.handle(...)`（~10 行代码，保持旧 `NetRequestLimiter` 与旧行为零变化）。
     - **M2–M8** 每迁一个域，**直接把该域 `Nmh*.cs` 一次性重写为终态纯返回 `*Handlers.cs`** 并调用 `reg.Map(...)`，当场删除该域旧 `Nmh*.cs`、`NmhPublics.cs` 对应 `case` 及 `NetRequestLimiter.cs` 中该域条目；**M9** 删除空壳 `NmhPublics.cs` 与 `NetRequestLimiter.cs`。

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
   - **严格 FIFO `BoundedChannel(512)` + 精确 16 MB 字节预算 + 动态写超时 + 发送泵无压缩写出**：
     - **双重背压契约**：除了 `BoundedChannel` 条数上限 `512`（`SingleReader = true, SingleWriter = false`）外，用 **`long _queuedBytes`** 经 `Interlocked.Add` / 扣减实时追踪单连接在途**精确**总字节数（`EncodedPacket.FrameByteLength`，上限 **`MaxQueuedBytes = 16 * 1024 * 1024`**）；入队前先 `retainIfPooled()` 与累加，若 `_queuedBytes > MaxQueuedBytes` 或 `TryWrite == false`，立即回滚 `_queuedBytes`、调用 `releaseIfPooled()` 并 `abort()` 踢掉慢/僵尸连接，彻底杜绝 512 条大包打爆 VPS 内存。
     - **按包体缩放动态写超时**：单次 `ws.SendAsync` 的超时 CTS 设为 `TimeSpan.FromMilliseconds(Math.Min(60_000, 15_000 + frameBytes * 1000.0 / 32_768.0))`（基线 `15s`、最低吞吐 `32 KB/s`、封顶 `60s`），避免固定 `15s` 误杀弱网大包下载。
     - **无压缩、零跨线程 `IMessage` 写出**：发送泵出队项仅含 `(uint RequestId, byte Flags, EncodedPacket Packet)`——`< 85 KB` 小包用复用 `byte[]` 栈/小缓冲写 8B 头 + `Payload` 单次 `SendAsync`（或双段写）；`>= 85 KB` `PooledPacket` 写出后在 `finally` 调 `release()` 归还缓冲池并扣减精确 `_queuedBytes`。**全程零发送泵 `IMessage` 访问、零压缩、零 LOH**。
     - **四态 `_closeState`**：`Open(0) / GracefulDraining(1) / Aborted(2) / TransportClosed(3)` + `_closeInvoked` 单次守卫；`closeGracefully()` CAS → `TryComplete()` + `clearInFlightRequests()`，等泵排空（`1–2s` 超时则 `abort()`），`finally` 唯一调 `CloseOutputAsync` 后 **`_receiveCts.CancelAfter(500ms)`**（防 `RST` 吞维护广播）；`abort()` 立即取消双 CTS 并 `Abort()`，同时排空 Channel 中剩余项释放 `PooledPacket` 引用。

### 4.4 `Program.cs` 现代托管、Kestrel HTTP/2 `/api/public/*`（M0b）与 `/api/private/*`（M1a+）、单原子门控与永久 `Twgs.Tests`

1. **M0a 范围（Kestrel 传输现代化，可独立先行上线）**：
   - `Twgs.MainServer.csproj` 移除 `TouchSocket`、`TouchSocket.Http`；`Program.cs` 切为 `WebApplication.CreateBuilder(args)` + `builder.Host.UseOrleans(...)` + `ShutdownTimeout = 10s`（对齐 `PM2_KILL_TIMEOUT`）+ `await app.RunAsync()`。
   - **`HostedService` 严格注册顺序（停机逆序必改）**：现状 `Program.cs` 把 `AddHostedService<NetService>()` 写在 `UseOrleans(...)` 之前，按 Generic Host 逆序停机会导致 **Orleans Silo 先于 `NetService` 停机**，`StoppingAsync` 排空与 `IGrainUser.updateOnLogout` 全部报错。必须严格按以下顺序注册：
     1. `WebApplication.CreateBuilder(args)`（Kestrel 最先注册 → 最后停）；
     2. `builder.Host.UseOrleans(...)`（Silo 居中 → 后于 `NetService` 停）；
     3. `builder.Services.AddHostedService<NetService>(...)`（**最后注册 → 最先执行 `StoppingAsync`**）。
   - **修复服务端 `Twgs.Common/src/Helpers/Timer.cs` 时间戳漂移**：`getCurrentTimestamp()` 改为直读 `(uint)DateTimeOffset.UtcNow.ToUnixTimeSeconds()`，取消 `System.Threading.Timer` 回调内累加 `++Timer._currentTimestamp`。
   - `appsettings.json` 含 `"ServerUrl": "wss://0.0.0.0:4001"`（Kestrel `UseUrls` 不接受 `wss://`）：解析端口并用 **`kestrel.ListenAnyIP(port, listenOpts => { listenOpts.Protocols = HttpProtocols.Http1AndHttp2; ... })`**，配置证书时用 `X509CertificateLoader.LoadPkcs12FromFile` 挂载。
     > **明文降级提示**：`HttpProtocols.Http1AndHttp2` 在明文端口（如本地 `DevelopmentA` 或 Nginx TLS 终止后明文反代至 `4001`）会自动协商回 **HTTP/1.1**；M0b 部署验收时必须从浏览器 DevTools 确认客户端 → Cloudflare/Nginx 边缘实际走通 `h2` / `h3`。
   - `app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(20), KeepAliveTimeout = TimeSpan.FromSeconds(15) });`；`app.MapGet("/health", () => Results.Ok("ok"));`；WS 请求交 `netService.HandleWebSocketAsync(context)`。
   - **永久后端测试工程 `Twgs.Tests`（M0a 创建并加入 `TinyWarsGameServerCs.sln`）**：长期承载 Kestrel 传输、HTTP/2 端点、单原子门控、`_queuedBytes` 背压、动态写超时、双桶限流、`NetHandlerRegistry` 覆盖与校验、真实单进程 Orleans Silo（`Immutable<TS>` & 100% `RpcReplyGrainCallFilter`）以及 6 处 Bug 回归测试。

2. **M0b 范围（Kestrel HTTP/2 `/api/public/*` 公开只读/大包通道，可独立先行上线）**：
   - 经实码核查，全部 10 个公开缓存域（含地图、录像、统计、用户公开资料、4 类排行榜、4 类公开锦标赛接口）及活动地图原始数据**均无每用户鉴权**（仅 `AtGetGlobalSettings`、`AtGetUserArray` 需要锦标赛委员会权限，保留鉴权），天然全部卸载到 HTTP/2（`application/x-protobuf`）。
   - **部署与反代架构要求（消除 CORS 预检与边缘误限流）**：
     - 现状 [Constants.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gameVersions/Constants.ts#L15-L23) 中前端 `classic.tinywars.online` 与服务端 `ws_legacy.tinywars.online` **不同源**，`POST` + `application/x-protobuf` 每次均触发 CORS `OPTIONS` 预检。**强烈推荐**通过 Cloudflare Origin Rules / Nginx 将 `/api/public/*` 与 `/api/private/*` 反代挂在前端**同源路径**（`https://classic.tinywars.online/api/*`），直接归零预检并与页面共享 HTTP/2 连接。若保留独立子域，Kestrel `AddCors` 必须配显式白名单并加 **`.SetPreflightMaxAge(TimeSpan.FromHours(24))`**，且短批量 ID（`<= 100` 个数字）优先走排序后的 **`GET ?ids=1,2,3`**（零预检且可边缘缓存）。
     - **Cloudflare 真实 IP 限流**：`appsettings.json` 生产证书为 Cloudflare Origin 证书，Kestrel 必须配置 `UseForwardedHeaders`（限定可信 `KnownNetworks` / 反代 IP），并在 `AddRateLimiter` 的分区键中优先读取可信来源的 **`CF-Connecting-IP`** 请求头（fallback 至 `RemoteIpAddress`），否则会按 Cloudflare 边缘节点 IP 限死全站玩家。
     - **边缘压缩优先**：Kestrel 启用 `AddResponseCompression`（Brotli/Gzip，`EnableForHttps = true`）兜底，但 `?v=` 不可变资源应优先命中 Cloudflare / Nginx 边缘缓存与边缘 Brotli，避免每次回源重复消耗 VPS CPU。
     - **录像 MySQL 防护**：在 `StoreForReplay.getReplayData` 前加有界 LRU 缓存 + single-flight 合并字典，防热点/恶意遍历打穿 MySQL。
     - **防缓存投毒**：带 `?v=` 的版本化资源必须校验 `v == currentVersion` 才下发 `Cache-Control: public, max-age=31536000, immutable`，版本不匹配或缺失时下发 `Cache-Control: no-store`。
     - **单份规范缓存表示**：13 个缓存 Grain 仅存一份原始 Protobuf `ReadOnlyMemory<byte>`，HTTP/2 零重编码直出。
   - **端点清单（`/api/public/*`）**：
     | 方法与路径 | 返回 Protobuf | 缓存策略与说明 |
     | :--- | :--- | :--- |
     | `GET /api/public/normal-maps/brief-snapshot?v={catalogVersion}` | `MsgNormalMapGetBriefDataArray.S` | **全量目录快照**（Manager 维护，CDN `immutable` 零回源；**避免冷启动激活 800 个重型 `GrainNormalMap` 从磁盘解析全图**） |
     | `GET /api/public/normal-maps/brief-batch?ids=...`（辅以 `POST`） | `MsgNormalMapGetBriefDataArray.S` | `<= 100` 排序 IDs；热客户端增量 diff；`Parallel.ForEachAsync(16)`；零预检 |
     | `GET /api/public/normal-maps/{mapId}/brief?v={dataVersion}` | `NormalMapBriefData` | `v == currentDataVersion` → `immutable`，否则 `no-store` |
     | `GET /api/public/normal-maps/{mapId}/raw?v={modifiedTime}` | `MapRawData` | `v == currentModifiedTime` → `immutable`，否则 `no-store` |
     | `GET /api/public/normal-maps/enabled-versions` | `MsgNormalMapGetAllEnabledBriefDataVersions.S` | 含 `catalogVersion`；`max-age=10` 或 `no-cache` |
     | `GET /api/public/map-tag` | `MapTag` | `max-age=30` |
     | `GET /api/public/replays/info-snapshot?v={catalogVersion}` | `MsgReplayGetReplayInfoArray.S` | **全量录像摘要快照**（Manager 维护，CDN `immutable`） |
     | `GET /api/public/replays/info-batch?ids=...`（辅以 `POST`） | `MsgReplayGetReplayInfoArray.S` | `<= 100` 排序 IDs；增量 diff；零预检 |
     | `GET /api/public/replays/{replayId}/info?v={dataVersion}` | `ReplayInfo` | `v == currentDataVersion` → `immutable`，否则 `no-store` |
     | `GET /api/public/replays/{replayId}/data` | `SerialWar`（原始字节） | write-once 不可变 → `immutable`（前接 bounded LRU + single-flight） |
     | `GET /api/public/replays/versions` | `MsgReplayGetAllInfoVersions.S` | 含 `catalogVersion`；`max-age=10` 或 `no-cache` |
     | `GET /api/public/co-statistics` | `MsgCommonGetCoStatistics.S` | `max-age=60` |
     | `GET /api/public/lb/mrw-rank?hasFog={b}&playersCount={n}` | `MsgLeaderboardGetMrwRank.S`（原始字节） | `max-age=30`（`GrainLbMrwRank`） |
     | `GET /api/public/lb/spm-overall?configVersion={v}` | `MsgSpmGetRankList.S`（原始字节） | `max-age=30`（`GrainLbSpmOverall`） |
     | `GET /api/public/campaigns/{campaignId}/leaderboard` | `MsgCampaignGetCampaignLeaderboard.S` | `max-age=30`（`GrainCampaignLeaderboard`） |
     | `GET /api/public/campaigns/{campaignId}/maps/{mapId}/leaderboard` | `MsgCampaignGetCampaignMapLeaderboard.S` | `max-age=30`（`GrainCampaignLeaderboard`） |
     | `GET /api/public/roguelike/leaderboard` | `MsgRlwGetLeaderboard.S` | `max-age=30`（`GrainRlwLeaderboard`） |
     | `GET /api/public/auto-tourneys/phase` | `MsgAtGetPhaseInfo.S` | `max-age=10`（`GrainAutoTourneyManager`） |
     | `GET /api/public/auto-tourneys/{tourneyId}/info` | `MsgAtGetTourneyInfo.S` | `max-age=10`（`GrainAutoTourney`） |
     | `GET /api/public/auto-tourneys/{tourneyId}/maps` | `MsgAtGetFullMapInfo.S` | `max-age=30`（`GrainAutoTourney`） |
     | `GET /api/public/auto-tourneys/{tourneyId}/bracket` | `MsgAtGetFullBracketInfo.S` | `max-age=10`（`GrainAutoTourney`） |
     | `GET /api/public/campaigns/{campaignId}/maps/{mapId}/raw?v={ts}` | `MapRawData` | `v == currentTs` → `immutable`，否则 `no-store` |
     | `GET /api/public/roguelike/{campaignId}/maps/{mapId}/raw?v={ts}` | `MapRawData` | `v == currentTs` → `immutable`，否则 `no-store` |
     | `GET /api/public/users/public-info-batch?ids=...`（辅以 `POST`） | `MsgUserGetPublicInfoArray.S` | `<= 100` 排序 IDs；单次 SQL `WHERE UserId IN (...)`（提前修复 Bug #1） |
   - *注：`brief-snapshot` 与 `info-snapshot` 由对应 Manager 在内存中增量维护（~800 张地图摘要 Brotli 后仅约 300–600 KB）；若单次变更触发版本递增，更新 `catalogVersion` 并置旧快照缓存过期。`enabled-versions` / `versions` 需核查返回体或通过响应头 `X-Catalog-Version` 携带当前 `catalogVersion`（零额外 Proto 改动即可让客户端拿到版本）。*

3. **M1a+ 范围（Kestrel HTTP/2 `/api/private/*` 私有大快照通道，`PrivateReadEndpoints.cs`）**：
   - 登录（`MsgUserLogin` / `MsgUserSilentLogin`）签发内存态短生命周期 `httpAccessToken`，绑定 `(connectionId, userId)`；登出/踢线/WS 断开立即吊销。
   - 中间件校验 `Authorization: Bearer <token>`（缺失/无效/过期统一 `401`），全部响应固定 `Cache-Control: no-store`，享浏览器 C++ 层离主线程 `br`/`gzip` 与 `AbortSignal` `RST_STREAM`。
   - **端点清单（M6–M8 逐步切换）**：
     - `GET /api/private/mpw/{warId}/halfway-replay`（M6，原 `MsgMpwCommonGetHalfwayReplayData`）；
     - `GET /api/private/spm/saves/{slotIndex}`（M7，原 `MsgSpmGetWarSaveSlotFullData`）；
     - `GET /api/private/map-editor/slots/{slotIndex}`（M7，原 `MsgMeGetMapData`）；
     - `GET /api/private/roguelike/save`（M8，原 `MsgRlwGetUserSaveFullData`）；
     - *可选评估（M6）*：`ContinueWar` / `WatchContinueWar` 若不依赖与 WS Push 的绝对同连接交错（可由客户端用 `executedActionsCount` 对齐后续推送），同样可迁入 `/api/private/*`，否则留守 WS 无压缩走 `PooledPacket`。
   - **兼容与切换节奏**：对应 WS 读处理器在 M0b–M8 期间保持可用供回滚；客户端在 M2（`NormalMap`/`Users`）、M3（`Leaderboard`）、M5（公开 `AutoTourney`）、M6（`Replay`/`CoStatistics`/`HalfwayReplay`）、M7（`Campaign`/`SpmSave`/`MeMapData`）、M8（`RogueLike`/`RlwSave`）逐步切至 `HttpClient`。

4. **`NetService` 实现 `IHostedLifecycleService` + 单原子 `long _gateState` 排空门控**：
   - `ConcurrentDictionary<string, Task> _activeConnectionTasks` 登记每条 `HandleWebSocketAsync` 生命周期任务，各连接 `finally` 内吊销 `httpAccessToken`、`await IGrainUser.updateOnLogout(...)` 并注销。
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

### 4.5 入站 10 步统一守卫与静态注册派发（M1a 全量启用）

接收循环对每条完整二进制帧在无中间 `await` 同步路径内执行步骤 1–9：
1. **单原子停服门控**：`if (!TryEnterHandlerGate()) return;`（步骤 2–9 任意早退均调 `ReleaseHandlerGate()`）。
2. **帧长守卫**：`span.Length < 8` 丢弃。
3. **解析 8B LE 帧头**：读 `requestId`、`msgCode`、`flags`、`reserved`，切片 `cSpan = span[8..]`。
4. **前置在途检查（`0003`/`0005`）**：`requestId > 0` 时调 `tryCheckInFlightForReceive`；重复 ID 记 `Warning` 并强制以 `requestId = 0` 回 `SystemError(0003)`，超并发回 `SystemError(requestId, 0005)`。
5. **严格 `FrameFlags` 矩阵与 `requestId == 0` 校验**：
   - 恒拒收（回 `SystemError(requestId, 0004)`）：任何非零高位（**`flags & 0xFC != 0`**）、上行 `FrameKind.Response (2)` / `FrameKind.SystemError (3)`，以及 `FrameKind.Request (1)` 配 `requestId == 0`；
   - `FrameKind.Push (0)` 配 `requestId == 0`：**仅在 `!StrictRequireRequestId`（M1–M8 过渡期）放行**；当 `StrictRequireRequestId == true`（M9）时，一切 `requestId == 0` 均回 `SystemError(0, 0000)`。
6. **`O(1)` 查表 `NetHandlerRegistry.TryGet(msgCode)`**：
   - **未命中（M1a–M8 未迁移旧域 fallback）**：检查全局桶（`0001`）后转入步骤 9/10，由 `NmhPublics.handle(netService, clusterClient, connectionId, msgCode, cSpan)` 托管执行（保留原 `Nmh*.cs` 与 `NetRequestLimiter` 行为）；M9 移除 fallback，未命中一律回 `0004`。
   - **已命中（已迁移域）**：执行单调时钟双桶限流（单消息 `0000` / 全局 `0001`，附 `retryAfterMs`）。
7. **鉴权 + `forbidGuest` + `[OneWay]` 15s 节流活跃更新**（已迁移域）：未登录回 `Common_UserNotLoggedIn_0000`；游客拦截回 `UserGuestPrivilege_0000`；间隔 `>= 15s` 调 `[OneWay] IGrainUser.setLastActivityTimestamp(nowSec)`。
8. **强类型 `endpoint.Parser.ParseFrom(cSpan)` 同步解析 `C` 载荷**：失败（`InvalidProtocolBufferException`）回 `0004`。
9. **登记在途槽位**：`requestId > 0` 时调 `tryEnterInFlightRequest(requestId)` 双检兜底。
10. **托管执行 `handleWithGuardAsync`（接管门控计数所有权）**：
    - `finally` 内执行 `leaveInFlightRequest(requestId)` 与 `ReleaseHandlerGate()`；
    - 已迁移域调用 `entry.DispatchAsync(parsedC, ctx)`，handler 通过 `await ctx.dispatchToGrainAsync(() => grain.exeXxx(...))` 交由 `RpcReplyGrainCallFilter` 在 Turn 锁内完成 100% 统一有序编码与发包；
    - 结束后检查 `hasReplied(requestId)`，仅在未发送且连接仍为 `Open` 态时兜底回 `0002`（非 `Open` 连接静默跳过不刷 `Error` 日志）；
    - `catch (Exception)` 连接仍为 `Open` 时回 `0001`。

### 4.6 6 处既有后端 Bug、摘要标志位与 20 处单份原始缓存

1. **6 处既有后端 Bug**：
   1. **Bug #1（M0b HTTP 端提前修复，M2 WS 端同步完成）· 批量真并发、冷启动保护与 N+1 SQL**：原 `NmhUserGetPublicInfoArray` / `NmhNormalMapGetBriefDataArray` 的 `foreach (id in ids.AsParallel()) { await ... }` 实为串行且 `checkHasUser` 最多 100 次 N+1 查询。改为：单批 `<= 100` + 单次 SQL `WHERE UserId IN (...)` + `Task.WhenAll(...)`（`IGrainUser` 收敛 `_invalidatePublicInfoCache()` 统一清 14 处缓存失效点，同时暴露 `getPublicInfoRawBytes()` 供 HTTP/WS 共享单份原始字节、`getPublicInfo()` 返 `Task<Immutable<UserPublicInfo>>` 供批量组装）；`NormalMapHandlers` 与 `/api/public/normal-maps/brief-batch` 单批 `<= 100` + `Parallel.ForEachAsync(..., MaxDegreeOfParallelism = 16)`，冷启动统一走 `brief-snapshot`。
   2. **Bug #2（M3）· `GrainChatMapReview.exeChatAddMessage`（L64–L79）**：改为返回 `RpcGrainResult`，Filter 先 `reply` 发起者，广播设 `ExcludeRequesterConnection: true`。
   3. **Bug #3（M3）· `NmhGmUpdateReplayInfo`（L53–L64）**：置 `isGenerating = true` 后立即返 ACK，后台循环 `try/finally` 重置标记。
   4. **Bug #6（M4）· `Grain{Mcr,Ccr,Mfr}Room.exeGetRoomPlayerInfo` 失效房间双包冲突**：固定回单包成功响应 `ErrorCode = 0, RoomId = roomId, RoomPlayerInfo = null`（[McrRoomInfoPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiCustomRoom/view/McrRoomInfoPanel.ts#L375-L384) 依赖此包自动关窗）。
   5. **Bug #5（M5）· `NmhAtSetBootTimer.cs:64`**：误写 `MsgAtSetName` 改为 `MsgAtSetBootTimer.Types.S`（C# `NetEndpoint<TC, TS>` 泛型编译期根除）。
   6. **Bug #4（M6）· `GrainMpwWar.exeMpwExecuteWarOperation` + `Executor.executeAndRespond`**：返回带 `WarId = war.getWarId()` 的失败 `RpcGrainResult<MsgMpwExecuteWarOperation.Types.S>`（`isSuccess: false`），消除重复错误包。
   - *摘要标志位（M2）*：`Twgs.Common/src/ProtoHelpers/PhMapNormalMapBriefData.cs` `create()` 遍历 `templateWarRuleArray` 显式写 `hasMrwFogRule` 与 `hasMrwNonFogRule`。
2. **保留的 13 个 Grain / 20 处单份原始 Protobuf 缓存**（统一仅保存**单份不可变 `ReadOnlyMemory<byte>`**，零双格式压缩缓存；其中 10 个公开域共 16 处直供 `/api/public/*`，其余 4 处供 WS `NetPacket` 直出）：
   - *公开域（10 个 Grain / 16 处缓存 → `/api/public/*`）*：
     - `GrainAutoTourney` (3)：`_encodedMsgAtGetTourneyInfo`、`_encodedMsgAtGetFullMapInfo`、`_encodedMsgAtGetFullBracketInfo`
     - `GrainAutoTourneyManager` (1)：`_encodedMsgAtGetPhaseInfo`
     - `GrainCampaignLeaderboard` (2)：`_encodedMsgCampaignGetCampaignLeaderboard`、`_encodedMsgCampaignGetCampaignMapLeaderboardDict`
     - `GrainLbMrwRank` (1)：`_encodedRankList`
     - `GrainLbSpmOverall` (1 dict)：`_encodedMsgDictForLbSpmOverallGetTopDataArray`
     - `GrainNormalMap` (2)：`_encodedMsgNormalMapGetBriefData`、`_encodedMsgMapGetRawData`
     - `GrainNormalMapManager` (2)：`_encodedMsgMapGetMapTag`、`_encodedMsgNormalMapGetAllEnabledBriefDataVersions`
     - `GrainReplayManager` (2)：`_encodedMsgCommonGetCoStatistics`、`_encodedMsgReplayGetAllInfoVersions`
     - `GrainRlwLeaderboard` (1)：`_encodedMsgRlwGetLeaderboard`
     - `GrainUser` (1 of 2)：`_encodedMsgUserGetPublicInfo`
   - *非公开/小对象域（3 个房间 Grain + `User.BriefInfo` 共 4 处缓存 → WS `NetPacket`）*：
     - `GrainCcrRoom` (1)、`GrainMcrRoom` (1)、`GrainMfrRoom` (1)：`_encodedMsg*GetRoomStaticInfo`
     - `GrainUser` (1 of 2)：`_encodedMsgUserGetBriefInfo`

---

## 5. 前端网络、重试、读模型与分层架构规范（`TinyWarsClientInVite`）

### 5.1 `Logger`、`WebsocketConnection`、`HttpClient`、`Manager`、`Retry`、`TimerModel` 与 ESLint

1. **`src/Logger.ts` & `src/networks/WebsocketConnection.ts`**：
   - `Logger` 新增 `checkIsLogEnabled(): boolean`（仅在开启时调 `toJson()`）。
   - 发送分配 `8 + payload.byteLength` 小端写头（`flags` Bits `2..7` 恒为 `0`）。
   - 接收校验 `byteLength >= 8`；校验 `(flags & 0xFC) === 0`（否则丢弃并 Warn）；若 `requestId !== 0 && !shouldDecodeRequest(requestId)`（既不在 `_pendingRequests` 也不在当前连接的 `_lateWriteReqIds` 中），则**零解码直接丢弃**；否则直接 `decodeResponsePayload(msgCode, body)`（**无任何主线程解压开销**）。
2. **`src/networks/HttpClient.ts`（M0b 新增，M1a 扩展私有鉴权，统一 HTTP/2 客户端）**：
   - Base URL 优先读取同源配置（如部署了 Cloudflare Origin Rules / Nginx 同源 `/api/*` 反代则用 `""` 归零 CORS 预检）；否则从 `GameVersions_Utils.getCurrentGameEssentialConfig().serverUrl` 派生（`wss://` → `https://`，`ws://` → `http://`）。
   - 使用原生 `fetch(url, { signal, method, headers, body })`：自动走 HTTP/2 多路复用、浏览器 C++ 层离主线程解压 `Content-Encoding: br/gzip`、原生 HTTP 缓存与 DevTools Network 面板观测；`AbortSignal` 直接发 `RST_STREAM` 真正止损服务端传输。
   - 公开通道 `/api/public/*` 绝不携带 Cookie 或 Token（短批量 `<= 100` ID 优先发排序后的 `GET ?ids=1,2,3`）。
   - 私有通道 `/api/private/*`（M1a+）从内存 getter 读取登录态 `httpAccessToken` 注入 `Authorization: Bearer <token>`（登出/踢线/断线立即清空；绝不写入 Cookie 或 `localStorage`）。
   - 非 `2xx` 统一映射为兼容 `Networks_Retry` 的错误对象（`429` 解析 `Retry-After` 秒数头为 `retryAfterMs`；`5xx` / 网络故障标为可重试；`401` 与非 `429` 的 `4xx` fail-fast）；`AbortError` 原样上抛供 `ReadResource` 识别取消。
3. **`src/networks/Manager.ts`**（零 `LegacyEventSink`、零业务消息名硬编码、移除 `MessageContainer` 与 `MsgMpwCommonHandleBoot` 导入）：
   - 通用零分配 `getResponseErrorCode(sData)`（消除每包 `sData.toJson()`）；`NetworkRequestErrorKind = "system_error" | "business_error" | "not_connected" | "disconnected" | "timeout" | "aborted"`（`system_error` 带顶层 `errorCode` 与 `retryAfterMs?: number`，`business_error` 带强类型 `MsgXxx.S`）。
   - `request(...)` 使用基于 `EmptyRequestMsgName` / `NonEmptyRequestMsgName` 的严格双重载；分层超时（读 `15_000 ms` / 写 `30_000 ms` / 大包写 `60_000 ms`）；`AbortSignal` 仅用于只读查询（写命令严禁透传 UI `signal`）。
   - **分层超时与同连接迟到写回包提交（`_lateWriteReqIds` + 兜底 `onTimeoutSync`）**：
     - **读超时 / 取消**：从 `_pendingRequests` 删除，后续迟到回包一律零解码丢弃。
     - **写超时（30s / 60s）**：从 `_pendingRequests` 删除并立即 reject 调用方 Promise（解锁 UI/提示网络慢），但将该写请求的 `requestId` 记入**当前连接实例的 `_lateWriteReqIds: Map<number, { msgName, onLateWriteCommit?, graceTimer, onTimeoutSync? }>`**（断线/销毁立即清空）：
       1. 若 WS 仍 `OPEN` 且未断开，立即发一次短超时（`3–5s`）心跳探活——链路半开则 `forceReconnect()` 触发断线路径执行 `onTimeoutSync`；
       2. **只要当前 WS 未断开**，服务端按单连接严格 FIFO 随后发回的 `Response(reqId)` 本就是权威写结果，**不会产生 ABA 脏写**——清除 `_lateWriteReqIds` 项与 `graceTimer`；若 `errorCode === 0` 则调用 `onLateWriteCommit(data)` 正常提交 Phase 1 领域状态与 Phase 2 通知（不 resolve 已 reject 的旧 Promise），**避免慢查询 31s 心跳 50ms 回包时误触发全量 `SyncWar`**；
       3. 仅当发生**断线重连**或**二次兜底窗口（`graceMs`，如再等 `30–60s`）仍未回包**时，才触发 `onTimeoutSync?.()` 权威状态对账（如 `SyncWar` / `ReadResource.invalidate(..., { refetch: true })`）。
   - **重入安全顺序**：`dispatchDecoded` 收到 `FrameKind.Response` 且 `errorCode == 0` 时**先从 `_pendingRequests` 删除 `requestId`**，再同步执行 `onResponseCommit(data)` 与 `resolve(data)`。
   - `onPush<K>(msgName, cb)` 仅订阅 `FrameKind.Push`（返回退订函数）；**新增 `onAnyPush(cb: (msgName, sData) => void): () => void`** 供 `Networks_Rpc` 驱动守卫式三阶段 Push 管线；断线/销毁立即 reject 全部在途为 `"disconnected"`，并触发 `_lateWriteReqIds` 中的 `onTimeoutSync` 后清空。
   - **Toast 策略**：移除 `0001` 与 `MsgMpwCommonHandleBoot` 全局豁免——仅显式 `suppressErrorToast: true` 时静音（后台读模型、`requestWithRetry` 非末次重试、M6 `HandleBoot` 显式传入）；**M1–M8 过渡期内，对 `requestId === 0` 的限流 `SystemError`（`0000`/`0001`）暂静音**（M9 随 `send()` 同删）；`not_connected` 弹 A0014；`timeout`/`aborted`/`disconnected` 不弹。
   - **显式 `forceReconnect()`** 遵守 `checkCanAutoReconnect()`；DEV 分支内置 ~40 行环形缓冲区 `window.__TW_NET_INSPECTOR__`（最近 200 条 WS 帧）。
   - M1a–M8 保留 `@deprecated send()`（`requestId = 0, FrameKind.Push`），M9 删除 `send()` 与 `getMessageName()`。
4. **`src/networks/Retry.ts`（`Networks_Retry`，WS 与 HTTP/2 唯一重试层）**：
   - `createConcurrencyLimiter(maxConcurrent)` + `backgroundRequestLimiter`（默认 `16`），包裹单次 WS `request()` 或 HTTP `fetch()` 尝试（微批场景下置于 `createBatchLoader` 之下）。
   - 导出 `shouldRetryNetworkError(error, failureCount)`（重试 `0000`/`0001`/`0005`、HTTP `429`/`5xx`/瞬时网络错，默认上限 `5`，不对 15s `timeout` 重试，`retryAfterMs > maxAutoRetryWaitMs` 默认 `10_000 ms` 立即 fail-fast）与 `computeRetryDelayMs(failureCount, error)`（`retryAfterMs <= 10_000` 取 `max(100, retryAfterMs) * (0.9..1.1)`，否则指数退避 `1_000..8_000 ms` + 抖动），以及 `withRetry` / `requestWithRetry`（非末次自动 `suppressErrorToast: true`）。
5. **`src/timer/TimerModel.ts`（M2）**：
   - 无漂移时钟：`_serverTimeOffsetMs = serverTimestamp * 1000 - Date.now()`，`getServerTimestamp()` 按 `Math.floor((Date.now() + _serverTimeOffsetMs) / 1000)` 实时求值。
   - Visibility-aware + `window` `"online"` 心跳循环：`hidden` 暂停应用心跳（靠 RFC 6455 Pong 保活）；`visible` 前台超时调 `forceReconnect()`；切回 `visible` 或触发 `"online"` 立即发 5s 短超时探活；向 `Networks_Manager` 注册写超时探活钩子。
6. **渐进 ESLint 与 `AppCore.ts`**：`eslint.config.ts` 对核心/已迁目录启用 `projectService: true` + `@typescript-eslint/no-floating-promises` + `@typescript-eslint/no-misused-promises`（M1b：`src/networks/**`、`src/appSessions/AppCore.ts`；M2–M8 扩围；M9 覆盖全部非 legacy 核心模块）；[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L413-L440) `unhandledrejection` 豁免 `NetworkRequestError`（DEV `console.error` / PROD `Logger.warn`），私聊上报静默 `.catch(() => {})`；断线/登出同步清空内存 `httpAccessToken`。

### 5.2 必须保留 Push 监听的消息分类清单

| 类别 | 消息列表 |
| :--- | :--- |
| **10 个纯推送（无 `C`）** | `MsgCommonError`、`MsgCommonServerDisconnect`、`MsgMpwCommonBroadcastGameStart`、`MsgMrrDeleteRoomByServer`、`MsgMmrDeleteRoomByServer`、`MsgAtrDeleteRoomByServer`、`MsgMailGetAllMailArray`、`MsgMailGetMail`、`MsgCampaignGetScore`、`MsgRlwLevelClearValidated`（注：此条带非零 `errorCode` 时须走 `onPushError` 派发 `MsgRlwLevelClearValidatedFailed`，见 [Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/rogueLike/mains/Gateway.ts#L412-L419)） |
| **登录附带推送（9 推）** | `MsgMailGetAllMailArray`、`MsgMrrGetMaxConcurrentCount`、`MsgMrrGetBannedNormalMapIdArray`、`MsgMrrGetBootTimerDaysRange`、`MsgMmrGetMaxConcurrentCount`、`MsgMmrGetBannedNormalMapIdArray`、`MsgMmrGetBootTimerDaysRange`、`MsgBroadcastGetAllMessageIdArray`、`MsgMmGetReviewingMaps` |
| **多端/多标签页状态同步** | `MsgUserCompleteAccount`、`MsgUserSetNickname`、`MsgUserSetDiscordInfo`、`MsgUserSetSettings`、`MsgUserSetRelation`、`MsgUserSetAvatarId`、`MsgUserSetMapEditorAutoSaveTime`、`MsgUserSetCoBgmSettings`、`MsgUserSetSceneBgmSettings`、`MsgUserSetShowMedalIdArray`、`MsgUserModifyFavoriteReplayIdArray`、`MsgUserRequestEmailVerificationCode`、`MsgUserVerifyEmail`、`MsgUserSetMapRating`、`MsgUserGetPublicInfo`、`MsgUserGetBriefInfo`、`MsgGmSetUserPrivilege`、`MsgUserLogout`、`MsgMailDeleteMail`、`MsgMailSetIsNew`、`MsgReplaySetSelfRating`、`MsgCampaignValidateWar`、`MsgAtRegister`、`Msg{Mrr,Mmr}SetMaxConcurrentCount`、`Msg{Mrr,Mmr}SetBannedNormalMapIdArray`、`Msg{Mrr,Mmr}SetBootTimerDaysRange` |
| **聊天/广播/公共目录/管理** | `MsgChatAddMessage`、`MsgChatDeleteMessage`、`MsgChatUpdateReadProgress`、`MsgBroadcastGetAllMessageIdArray`、`MsgMapGetMapTag`、`MsgNormalMapGetBriefDataVersion`、`MsgReplayGetInfoVersion`、`MsgCmGetDesigningCampaignIdArray`、`MsgRmGetDesigningCampaignIdArray`、`MsgAtGetPhaseInfo`、`MsgAtGetTourneyInfo`、`MsgAtGetGlobalSettings`、`MsgAtGetFullBracketInfo`、`MsgAtGetFullMapInfo`、`MsgAtGetUserArray`、`MsgAtGetRegistrationInfo` |
| **房间与战局/时间戳同步** | `Msg{Mcr,Mfr,Ccr}GetJoinedRoomIdArray`、`Msg{Mcr,Mfr,Ccr}GetRoomStaticInfo`、`Msg{Mcr,Mfr,Ccr}GetRoomPlayerInfo`、`Msg{Mcr,Mfr,Ccr}ExitRoom`、`Msg{Mcr,Mfr,Ccr}DeleteRoom`、`Msg{Mrr,Mmr,Atr}GetJoinedRoomIdArray`、`Msg{Mrr,Mmr,Atr}GetRoomPublicInfo`、`Msg{Mrr,Mmr,Atr}SetBannedCoIdArray`、`Msg{Mrr,Mmr,Atr}SetSelfSettings` 及 6 类房间其余状态/玩家变更与删除通知；`MsgMpwExecuteWarOperation`、`MsgMpwCommonMarkGrid`、`MsgMpwCommonSetGridMarkList`、`MsgMpwCommonSetHiddenGridMarkTypeIdList`、`MsgMpwCommonGetWarTimestamp`、`MsgMpwWatchGetIncomingInfo`、`MsgMpwWatchGetOutgoingInfo`、`MsgMeGetMapDataTimestamp`、`MsgCampaignGetMapTimestamp`、`MsgRlwGetMapTimestamp` |

> **非 Push 核查**：`MsgMmReviewMap`、`MsgNormalMapGetAllEnabledBriefDataVersions`、`MsgReplayGetAllInfoVersions`、`MsgCampaignGetAllMapTimestampArray`、`MsgRlwGetAllMapTimestampArray` 均为纯 1:1 回复。

### 5.3 纯零依赖 `ReadResource`、`defineDomainReadResource` 与选择性 IDB `v9 → v10`（M2 起，不引入 TanStack Query）

> **选型说明（显式不引入 `@tanstack/query-core`）**：TinyWars 存在 70+ 条实时同步 Push（TanStack Query 的 `setQueryData` 不阻断在途 `fetchQuery`，官方解法需异步 `await cancelQueries()`）、按 store 拆分的版本化大 Blob IndexedDB 与 `hydrate` 中间态、容量 LRU 上限以及大量非 React 命令式 `load`/`getSnapshot` 调用。坚持 ~250 行零依赖 `ReadResource.ts`（未来 React 仅需 ~15 行 `useReadResource` 封装 `useSyncExternalStore`）。

1. **纯零依赖重写 `src/auxiliaryTypes/ReadResource.ts`（~250 行）** + **~20 行 `fromLegacyAccessor(accessor)` 适配器**（M9 删除）：
   - **纯模块零全局副作用**：`ReadResource.ts` **本身绝不导入或写入 `DomainReadModelRegistry`**，保证单测可随意创建临时资源而不撞 `duplicate entry id` 或污染全局状态。
   - 保留完整契约：`getSnapshot`（冻结引用稳定快照）、`subscribe`/`subscribeAll`、`load(key, boolean | { force: "coalesce" | "restart" })`、`loadOrThrow`、`ensureLoaded`、`invalidate`/`invalidateAll`、`setData`、`updateIfPresent`/`updateOrInvalidate`（同步不可变并 bump `revision`）、`abortPending`、`clearMemory`、`hasKey`。
   - **细化 `mutationEpoch` 与在途任务语义**：
     - `invalidate` / `clearMemory`：递增 per-key 单调 `mutationEpoch`，同步从 `_inFlightMap` 摘除旧在途任务并 `abort()`，后续调用方干净重新发起请求。
     - `setData` / `updateIfPresent` / `updateOrInvalidate`：递增 `mutationEpoch` 并同步从 `_inFlightMap` 摘除旧在途任务并 `abort()`，阻断 `force: "coalesce"` 搭上注定被丢弃的过期班车；对于被替换的 `coalesce`/默认等待者可直接用最新 Push 数据 resolve，**但对显式 `load(key, { force: "restart" })` 的权威拉取保留独立 `AbortController` / epoch 守卫，不被更早到达的竞态 Push 静默吞掉**。
   - **注入 `hydrate` 回调**：`fetcher(key, { signal, hydrate })` 允许过期本地命中时发布 `{ status: "ready", data: staleLocalData, isStale: true, isFetching: true }`。
   - **其余核心**：single-flight `Map`、每 key `AbortController`、`staleTime` TTL（默认 `Infinity`）、断线/取消不污染 `status: "error"`、可选 `maxEntries` LRU（仅在 `load`/`setData` 更新热度，严禁在 `getSnapshot` 重排）。
2. **上层领域自动注册工厂 `defineDomainReadResource`（位于 `src/networks/RpcReadResource.ts` 或 `AppSessions_DomainReadModelRegistry`）**：
   - 强制接收 `id: string` 与 `scope: "public" | "user"`，内部创建纯 `ReadResource` 并自动调用 `DomainReadModelRegistry.registerReadResource(id, scope, controller)`，消除 83 处分散手工注册与漏注风险，同时保持底层 `ReadResource.ts` 纯粹无副作用。
3. **正交 L2 持久化原语与选择性 IndexedDB `v9 → v10` 升级**：
   - **`Store1.setMany(entries)` 批量事务**：在 [IndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L67-L115) 为 `Store1` 新增单条 `readwrite` 事务批量 `put` 接口（800 条摘要落盘从 800 次独立刷盘降为 ≤8 次）。
   - **按 `oldVersion` 选择性升级（严禁清空全部 19 个 Store！）**：现状 [IndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L74-L85) 的 `initStore` 无条件 `deleteObjectStore`，若直接升版本号会导致所有老玩家本地几百 MB 的地图/录像缓存瞬间归零并引发上线当天回源风暴。改为：
     - `initDatabase` 将 `(database, event.oldVersion)` 传给 `onUpgradeNeeded`；
     - `Store1/Store2.initStore(database, { reset?: boolean })` 仅在表不存在或 `reset === true` 时才删除重建；
     - **`v9 → v10`（[Utils.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Utils.ts#L11-L13) `getNewDatabaseVersion()` `9 → 10`）**：当 `oldVersion < 10` 时，**仅 `reset: true` 重建以下 9 个 Store**：
       - **8 个去掉 `pako` 二次重压的小对象 Store**（[Storage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts#L362-L495)）：`StoreNormalMapBriefData`、`StoreMpmFullReplayInfo`、`StoreMcrRoomStaticInfo`、`StoreCcrRoomStaticInfo`、`StoreMfrRoomStaticInfo`、`StoreMpwWarSettings`、`StoreMpwWarProgressInfo`、`StoreMpwUnitStatistics`（LevelDB 底层自带 Snappy，消除冷启动 800 次主线程同步 `pako.deflate`）；
       - **1 个修复双重 Gzip 的 Store**：`StoreSpmWarSaveSlotFullData`（[Storage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts#L412-L426)，移除外层重复的 `Helpers_Gzip.compress`，仅保留内层或统一裸存）。
     - **完整保留其余 10 个大 Blob Store**（`StoreNormalMapRawData`、`StoreMpmFullReplayData`、`StoreSpmReplayData`、`StoreMeFullData`、`StoreCampaignMapRawData`、`StoreRlwMapRawData`、`StoreRlwUserSave`、`StoreMpwHalfwayReplayData`、`StoreMpwWatchWarData`、`StoreMpwOngoingWarData`）：
       - 禁用这些大 Blob Store 的 `Store1/Store2._cache` 无界强引用内存缓存（由 `ReadResource` 担任唯一受控 L1 缓存，确保 `maxEntries` LRU 淘汰后可真正 GC）；
       - **惰性无痛迁移至裸存（`raw: true`）**：新写入一律保存 `{ key, value: rawProtobufUint8Array, raw: true }`（消除切战局/存草稿时的主线程同步 `pako.deflate` 卡顿，后续也可按需切换异步 `CompressionStream("deflate-raw")`）；读取时若 `result.raw === true` 直接 Protobuf 解码，否则按旧 v9 Gzip 调用 `Helpers_Gzip.decompress` 兼容解码。
   - **`KeyedWriteBehindQueue`（~30 行）**：per-`cacheKey` 最多 1 个在途 `writeLocal` + 1 个 `pendingLatest` 合并槽位。凡 `user` 域资源（如 [MeModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/models/MeModel.ts#L45-L54)）必须在同步写入期捕获 `userId`。
   - **`createVersionedIdbFetcher`（~70 行）**：线性串联 `getVersion` → `readLocal` → `isLocalFresh` → 可选 `ctx.hydrate(staleLocal)` → 远端拉取（HTTP/2 `HttpClient` 或 WS RPC） → `KeyedWriteBehindQueue.enqueue`。
4. **外置 `src/networks/RpcReadResource.ts`**（零 `Notifications_Dispatcher` 导入，走 `LegacyEventSink`）：
   - 统一组合 `defineDomainReadResource` + `createVersionedIdbFetcher` + `Networks_Retry.withRetry`/`requestWithRetry`（单 key 与分块批量统一只经此处重试一次）+ `suppressErrorToast: true` + 可选 `legacyEventMsgName`。
   - **全集目录快照 + 增量 diff 水合**：`NormalMapBriefDataResource`（M2）与 `ReplayInfoResource`（M6）在冷启动（本地空或缺失比例大）时优先拉取 **`GET /api/public/normal-maps/brief-snapshot?v={catalogVersion}`** / **`GET /api/public/replays/info-snapshot?v={catalogVersion}`**（1 次 CDN GET + 1 次 `Store1.setMany` 搞定，绝不激活 800 个重型 `GrainNormalMap`）；热客户端仅对 diff IDs 调排序后的 `GET ?ids=...` 批量接口（`<= 100`），消灭空 Barrier `_briefDataArrayAccessor` / `_replayInfoArrayAccessor`。
   - **微批 `createBatchLoader`（~60 行，默认 `batchWindowMs = 0` 走 `queueMicrotask`）**：收编 `UserPublicInfoResource`（M2，走 **`GET /api/public/users/public-info-batch?ids=...`**，排序零预检）；`backgroundRequestLimiter` 置于其下；`maxBatchSize <= 100`；超 100 按块独立 settle；空洞 ID 写 `null`；引用计数 `AbortController`。
   - `UserPublicInfoResource` 的 `afterCommit` 拆包补派 `"MsgUserGetPublicInfo"` 兼容 5 个旧面板（`UserPanel`、`UserProfileSettingsPanel`、`UserSettingsPanel`、`UserMpwStatisticsPanel`、`UserWarHistoryPanel`）。
5. **7 处空 Barrier 拆除与 manifest 派生断言**：M2 拆 `NormalMapModel._briefDataArrayAccessor`；M6 拆 `RwModel._replayInfoArrayAccessor`；M7 拆 `SpmModel._dataArrayAccessor`、`MeModel._dataArrayAccessor`、`Campaigns_Mains_Provider._campaignMapRawDataArrayAccessor`；M8 拆 `RogueLike_Mains_Provider._levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`。终态 `entries = 83`、`public = 58`、`user = 25`、`ReadResource = 79`、`Barrier = 0`。

### 5.4 纯净核心层、守卫式三阶段 Push `Networks_Rpc`、迟到写提交与 Legacy Bridge

- **严格同步提交 + 单点 `registerCommitter` + 守卫式三阶段 Push 管线**：
  - 40+ 个增量补丁（含 `NormalMapModel` 7 个 `updateOnMsgMm*`、`Mmr`/`Mrr`/`Atr` 9、`AutoTourneys` 2、`Campaigns` 11 `Cm*`、`RogueLike` 13+ `Rm*`/`Rlw*`、`MeModel`、`SpmModel`）改为同步 `updateIfPresent` 并在 `init()` 单点调 `registerCommitter`（同时写入 `_migratedPushMsgSet`）。
  - **过渡期防双派发（`_migratedPushMsgSet`）**：M1b–M8 期间未迁移域仍走旧 `send()`（`reqId = 0`）并经 `Networks_Manager.addListeners` 接收 `FrameKind.Push`；`_ensurePushPipeline()` 遇到 `!_migratedPushMsgSet.has(msgName)` 直接 `return`，绝不提前且双次派发旧域事件（M9 删除 `_migratedPushMsgSet` 门控）。
  - **纯推送错误分支保护（`errorCode === 0` + `onPushError`）**：在 Phase 1/2 之前统一读取 `getResponseErrorCode(data)`；仅 `errorCode === 0` 才运行 Phase 1 committer → Phase 2 `LegacyEventSink.emitCommitted` → Phase 3 `onPushEffect`；非零错误码（如 `MsgRlwLevelClearValidated` 验算失败，见 [Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/rogueLike/mains/Gateway.ts#L412-L419)）**仅路由到 `onPushError`**，绝不误发成功事件。
  - **同连接迟到写回包提交（`onLateWriteCommit`）与兜底对账（`onTimeoutSync`）**：`RpcCallOptions` 提供 `onTimeoutSync?: () => void`；`Networks_Rpc.call` 自动把同套 `_commitSync`（不含已 reject 的 UI Promise resolve）传给 `Networks_Manager.request` 的 `onLateWriteCommit`。因此同连接未断时迟到的 `errorCode === 0` 写回包仍会按严格 FIFO 提交领域状态并转发 `LegacyEventSink`；**仅在断线重连或二次兜底超时仍无回包时**才触发 `onTimeoutSync()`（如 M6 `MsgMpwExecuteWarOperation` 触发 `SyncWar`，其余有状态写触发 `ReadResource.invalidate(..., { refetch: true })`）。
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
> extends Omit<Networks_Manager.RequestOptions, "onResponseCommit" | "onLateWriteCommit"> {
    readonly apply?         : SyncApply<K, R>;
    /** 仅当写请求超时后发生断线重连，或超过二次兜底窗口仍未收到同连接 FIFO 回包时触发权威状态对账。 */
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
    const commit = (data: unknown): void => {
        _commitSync(msgName, data as never, _responseCommitters.get(msgName), apply);
    };
    return await Networks_Manager.request(msgName as never, payload as never, {
        ...reqOptions,
        onResponseCommit  : commit,
        // 同连接未断时迟到的 errorCode === 0 写回包仍提交权威状态；仅断线或二次兜底超时才触发 onTimeoutSync
        onLateWriteCommit : commit,
        onTimeoutSync     : onTimeoutSync == null
            ? undefined
            : () => {
                try {
                    onTimeoutSync();
                } catch (syncError) {
                    Logger.warn(`[Networks_Rpc] onTimeoutSync failed for ${msgName}:`, syncError);
                }
            },
    } as never);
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
| **M0b** | Kestrel HTTP/2 `/api/public/*` 全量公开只读/大包通道（**可独立上线**） | `PublicReadEndpoints.cs`（`brief-snapshot`/`info-snapshot` + 4 榜单 + 4 公开锦标赛 + 同源/`GET ?ids=`/`SetPreflightMaxAge` + `CF-Connecting-IP` 限流 + 边缘 Brotli/Gzip + Replay LRU/single-flight + `v==cur` immutable + Bug #1 SQL）+ 前端 `HttpClient.ts` | 0 | 0 | 0 |
| **M1a** | 8B 无压缩帧头切流 + `NetEndpoints` 静态注册 + `NmhPublics` fallback + 100% Filter + `/api/private/*` 底座 | 5 处 Proto（含 `httpAccessToken`）+ `0000–0005` + `NetEndpoints.Generated.cs` + `NetHandlerRegistry` + 10 行 `NmhPublics` `switch (msgCode)` fallback（**280 个 `Nmh*.cs` 零改动**）+ 单份原始缓存 + 发射时单次编码/`PooledPacket` + 100% Turn 锁内 `RpcReplyGrainCallFilter` + `PrivateReadEndpoints.cs` 鉴权底座 + 前端 `WebsocketConnection`/`Manager`（`_lateWriteReqIds`） | 0 | 0 | 0 |
| **M1b** | 前端同步 RPC 底座、守卫式三阶段 Push 管线、桥接层与作用域 ESLint | 无 | 0 | 0 | 0 |
| **M2 ⭐** | 纯 `ReadResource` + 选择性 IDB `v9→v10` + `HttpClient` 首域 + 样板域（`Misc`/`Users`/`NormalMap`/`Mm`）【评审停靠点；可独立上线】 | 一次性重写为纯返回 `*Handlers.cs`（删本域 `Nmh*.cs`/`NmhPublics` 分支/`NetRequestLimiter` 条目；Login 签发 `httpAccessToken` + 9 推、摘要标志位、Bug #1、单份原始缓存） | 54 | 12 / 删 1 | 2 / 3 |
| **M3** | `Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GM`【可独立上线】 | 一次性纯返回 `*Handlers.cs` + `GrainChat*` + Bug #2/#3；切 4 榜单到 `/api/public/*` | 26 | 5 / 0 | 0 / 6 |
| **M4** | `Mcr` + `Mfr` + `Ccr`【可独立上线】 | 一次性房间 `RpcGrainResult<TS>` `*Handlers.cs` + Bug #6 | 45 | 12 / 0 | 0 / 3 |
| **M5** | `Mrr` + `Mmr` + `At` + `Atr`【可独立上线】 | 一次性 `RpcGrainResult<TS>` `*Handlers.cs` + `GrainAutoTourney` + Bug #5；切 4 公开锦标赛读到 `/api/public/*` | 42 | 13 / 0 | 0 / 4 |
| **M6** | `Mpw` + `Ww` + `Replay`【可独立上线】 | `Immutable<WoContainer>` + 34 Executors `RpcGrainResult<TS>`（`return` 前投递自动行动）+ `PooledPacket` 零 LOH + Bug #4；切 Replay/CoStats 到 `/api/public/*`、`HalfwayReplay` 到 `/api/private/*` | 30 | 15 / 删 1 | 0 / 3 |
| **M7** | `Spm` + `Me` + `Campaign` + `Cm`【可独立上线】 | 入参 `Immutable<T>` + `Immutable<TS>`；切 Campaign 地图到 `/api/public/*`、`SpmSave`/`MeMapData` 到 `/api/private/*` | 44 | 14 / 删 3 | 0 / 4 |
| **M8** | `RogueLike` + `Rm`【可独立上线】 | 入参 `Immutable<T>` + `Immutable<TS>`；切 RogueLike 地图到 `/api/public/*`、`RlwSave` 到 `/api/private/*` + `onPushError` | 38 | 8 / 删 2 | 0 / 2 |
| **M9** | 最终收口与全量验收 | 切 `StrictRequireRequestId = true`，`FreezeAndValidate(true)` 100% 覆盖；删空壳 `NmhPublics.cs`、`NetRequestLimiter.cs`、fallback 与旧 `INetService.send` | 0 | 0 | 0 |
| **合计** | **全仓覆盖** | **底座 + M2–M8 按域一次性写成终态（零二次重写）+ M9 收口** | **279 + 删 1 = 280** | **79 + 删 7 = 原 86** | **2 + 25 = 27** |

### 6.2 逐里程碑施工卡片

#### M0a · Kestrel WS 传输现代化与永久 `Twgs.Tests`（沿用旧协议，零前端改动）
- **改动**：按 4.4 迁至 Kestrel 原生 `WebSocket`（`ListenAnyIP`、`Http1AndHttp2`、`KeepAlive 20s/15s`、`GET /health`、`ShutdownTimeout = 10s`、`await app.RunAsync()` 修复 PM2 `SIGTERM`、**严格按 `Kestrel → UseOrleans → NetService` 注册 `HostedService`**）、`NetClientConnection`（`byte[4096]` + `PooledBufferWriter` + FIFO `BoundedChannel(512)` 与 **`_queuedBytes` 16 MB 双重背压 `abort()`** + **动态写超时 `15s..60s`** + 四态 `_closeState` + `CancelAfter(500ms)`）、`NetService`（`IHostedLifecycleService` + `long _gateState` + 并发 `closeGracefully()` + `PeriodicTimer`）与服务端 `Timer.cs`（直读 UTC 时间戳）；新建 `Twgs.Tests` xUnit 工程并加入 `TinyWarsGameServerCs.sln`。
- **验收**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`；`dotnet test Twgs.Tests --verbosity quiet`（覆盖分片重组、异常归还、`BoundedChannel(512)` 与 `_queuedBytes` 16 MB 触发 `abort()`、动态写超时按包体缩放、`HostedService` 逆序停服 Silo 仍存活、单原子门控并发停机与空载零等待、并发 `closeGracefully()`、`PeriodicTimer` 取消、`Timer.getCurrentTimestamp()` UTC 对齐、`updateOnLogout`、`/health == 200`）；旧客户端零改动连入验收。*建议先独立部署验证 TLS、反代与 PM2 10s 停机。*

#### M0b · Kestrel HTTP/2 `/api/public/*` 全量公开只读/大包通道（零旧 WS 改动）
- **改动**：后端新增 `PublicReadEndpoints.cs`（全量目录 **`brief-snapshot`** / **`info-snapshot`** + `GET ?ids=` 短批量 + 4 类排行榜 + 4 类公开锦标赛接口 + `UseForwardedHeaders` & **`CF-Connecting-IP`** 限流 + `AddCors` 白名单与 `SetPreflightMaxAge(24h)` + `AddResponseCompression` 兜底 + Replay 有界 LRU/single-flight + `v == currentVersion` 防缓存投毒 + 单次 SQL `users/public-info-batch` 提前修复 Bug #1；10 个公开缓存域仅保留单份原始 `ReadOnlyMemory<byte>` 零重编码）；前端新增 `src/networks/HttpClient.ts`（支持同源 base URL 或派生自 `serverUrl`、排序 `GET ?ids=`、`AbortSignal` 与 `429 Retry-After` 映射）。
- **验收**：`dotnet test Twgs.Tests`（验证 HTTP/2 Protobuf、`brief-snapshot`/`info-snapshot` 零激活 800 个 `GrainNormalMap`、4 榜单与 4 公开锦标赛、`immutable` vs `no-store`、`CF-Connecting-IP` 限流、`SetPreflightMaxAge`、`429 Retry-After`、batch `> 100` 拒收、Replay single-flight 防穿透、`users/public-info-batch` 单次 SQL）；前端 `npm run check` + `HttpClient` 单测；部署验收时确认浏览器 → 边缘实际走通 `h2`/`h3` 且同源路径无 CORS `OPTIONS` 预检。

#### M1a · 8B 无压缩帧头、`NetEndpoints`、`NmhPublics` fallback、100% Filter 与 `/api/private/*` 底座
- **改动**：
  - `TinyWarsExternals` 落地 3.2（5 处 Proto 含 `httpAccessToken` + `ProtoGenerator` 重编跑 `publish.bat`，生成 `NetEndpoints.Generated.cs`）与 3.3（错误码 `0000–0005`）；
  - 服务端落地 4.1–4.5（单份原始 `NetPacket`、`PooledPacket`、`EncodedPacket.encodeOnce`、`RpcReplyTarget`、`PushInstruction`、`IRpcEmitResult`、`RpcGrainResult<TS>` 无委托、100% Turn 锁内 `RpcReplyGrainCallFilter`、`RpcContext.dispatchToGrainAsync`、正交 `INetService` 含 `reqId == 0` 过渡路径、`httpAccessToken` 内存会话表与吊销、`AddProtobufSerializer()`、`NetHandlerRegistry` + 单调时钟双桶限流 + 10 步统一入口严格 `flags & 0xFC == 0`）；
  - 仓库外临时脚本将 814 处 `createNetPacket()` → `toNetPacket()` 并删 `MessageContainerAccessor.cs`；**保持全部 280 个旧 `Nmh*.cs` 零改动**，仅将 `NmhPublics.cs`（346 行）改为 `switch (msgCode)` + `cSpan` fallback，并删 487 死项在 `NetRequestLimiter.cs` 中的条目；
  - 新增 `PrivateReadEndpoints.cs` 鉴权中间件底座（Bearer `httpAccessToken` + `Cache-Control: no-store`）；
  - 前端删 487 死项，落地 `Logger.checkIsLogEnabled()`、`HttpClient.ts` Bearer token getter、`WebsocketConnection.ts`（8B 无压缩头 + `(flags & 0xFC) === 0` 校验）与纯净 `Manager.ts`（含 `onAnyPush`、`_lateWriteReqIds`、M1–M8 `reqId === 0` 限流静音、DEV `__TW_NET_INSPECTOR__` 与 `@deprecated send`）。
- **验收**：核查两份 `publish.bat` 全量日志与生成 diff；`dotnet build` + `dotnet test Twgs.Tests`（**验证 `NetHandlerRegistry` 重复注册/互斥选项/`maxBurst < 1` 校验及 `migrated ∪ fallback == AllRequestMsgCodes`；真实单进程 Orleans Silo 验证：`Immutable<MsgXxx.Types.S>` 引用透传 `ReferenceEquals == true`、100% Grain RPC 经 `dispatchToGrainAsync` 在 Turn 内严格保序 `burst=2`、`RequestContext.Remove` 零泄漏、`IsSuccess == false` 集中抑制其他标签页推送、Grain 抛异常不发出任何包、`PooledPacket` `>= 85 KB` 零 LOH 且引用计数归还正确、`httpAccessToken` 签发/验证/断线吊销、及 `reqId == 0` 过渡路径**）；客户端 `npm run check`、适配 3 个引用 `MessageContainer.ts` 的测试（`infra-batch1`、`network-lang-store`、`notifications-dispatcher` L705）并完成 8B 帧头冒烟。

#### M1b · 前端同步 RPC 底座、守卫式三阶段 Push 管线、桥接层与作用域 ESLint
- **改动**：落地 `Retry.ts`（支持 WS 与 HTTP `429 Retry-After`）、`LegacyEventSink.ts`、`Rpc.ts`（`registerCommitter` + `registerPushRoute` + **`_migratedPushMsgSet` 门控** + **`errorCode === 0` 守卫与 `onPushError`** + **`onLateWriteCommit` 与兜底 `onTimeoutSync`** + `onPushEffect` + `SyncApply<K, R>`）、`LegacyCommandBridge.ts`（`LegacyUiShell` 注入 sink；`legacyModelCommand` 任意 `NetworkRequestError` 均派发 `failedEvent`）；更新 `AppCore.ts`（断线/登出清空 `httpAccessToken`）、`src/internal.ts`、`AGENTS.md` 禁手改清单；配置 `eslint.config.ts` 开启 `no-floating-promises` + `no-misused-promises` 覆盖 `src/networks/**`、`src/appSessions/AppCore.ts`。*至此 M1 底座可前后端同步上线。*
- **验收**：`npm run check` + ESLint + 单测覆盖 **`_migratedPushMsgSet` 未迁移域零提前/零双派发**、**带非零 `errorCode` 纯推送仅进 `onPushError` 不发成功事件**、**`_lateWriteReqIds` 同连接迟到写回包正常提交且不误触发 `onTimeoutSync`、断线/兜底超时才触发 `onTimeoutSync`**、`registerCommitter`（重复抛错/退订）、三阶段 Push 顺序与单次 `emitCommitted`、先删 pending 再 `onResponseCommit`、`LegacyEventSink` 抛错隔离、TS 类型拒绝 `async apply`、`maxAutoRetryWaitMs` fail-fast、M1–M8 `reqId === 0` 静音、`forceReconnect()`、DEV 环形缓冲、`LEGACY_EVENT_NAME_OVERRIDES` 7 项、`legacyModelCommand` 全错误解锁，及 `internal-modules`、`app-core-bootstrap`。

#### M2 · ⭐ 纯 `ReadResource`、选择性 IDB `v9 → v10`、`HttpClient` 首域与样板域（`Misc`/`Users`/`NormalMap`/`Mm`）【评审停靠点；可独立上线】
- **后端**：`Misc`/`User`/`NormalMap`/`Mm` **一次性**重写为终态纯返回 `*Handlers.cs`（`reg.Map(NetEndpoints.MsgXxx, ...)`）并删除本域旧 `Nmh*.cs`、`NmhPublics` 分支与 `NetRequestLimiter` 条目；`Immutable<TS>` / 单份原始 `NetPacket` / 多标签页写（含下沉的 `NmhUserSetNickname`）返回 `RpcGrainResult<TS>`；Login 签发 `httpAccessToken` 并先 `reply` 再 9 推、`getPublicInfoRawBytes()` + `getPublicInfo()` + `_invalidatePublicInfoCache()`、`PhMapNormalMapBriefData` 标志位、Bug #1。
- **前端**：落地 5.3（**纯零依赖 `ReadResource.ts` + ~20 行 `fromLegacyAccessor` + 上层 `defineDomainReadResource` 自动注册 + `mutationEpoch` 摘除在途且保护 `force: "restart"`** + `hydrate`、`IndexedDbAccessor.ts` 新增 `Store1.setMany` / 传 `oldVersion` / 禁用大 Blob `_cache`、**`Storage.ts` 仅 `oldVersion < 10` 重建 8 个小对象 Store + 修复双重 Gzip 的 `StoreSpmWarSaveSlotFullData`，保留 10 个大 Blob Store 并改为 `{ raw: true }` 惰性裸存**、`KeyedWriteBehindQueue`、`createVersionedIdbFetcher`、`RpcReadResource.ts`）；`UserPublicInfoResource`（微批 `0ms` 排序 `GET ?ids=`）与 `NormalMap` 公开读（冷启动 `brief-snapshot`、增量 `brief-batch`、`RawData`、`EnabledVersions`、`MapTag`）切换 **`HttpClient`**；有状态写配 `onTimeoutSync`；删 `TimerProxy.ts`、`gameConfigs/Gateway.ts`，3 旧壳入 `internalLegacy.ts`；5.4 单点 `registerCommitter`；落地无漂移 `TimerModel.ts`；删 7 死 `Msg*Failed`，仅留 `MsgUserSetDiscordInfoFailed`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（Login `httpAccessToken` 与 9 推顺序、Filter 内 `syncOtherTabs` 零乱序、Bug #1）；`npm run check` + ESLint + `read-resource`（含无全局副作用、`mutationEpoch` 摘除在途阻断 `coalesce`、保护 `force: "restart"`、`defineDomainReadResource`、`fromLegacyAccessor`）/`auth-user-store`/`domain-read-models-m3`/`app-core-bootstrap` + 全链路联调（**验证 `v9 → v10` 仅重建 9 个 Store 而 10 个大 Blob 缓存保留且可解码、冷启动 `brief-snapshot` 零激活 800 个 `GrainNormalMap`、冷缓存无主线程 `pako.deflate`、HTTP/2 `immutable` 命中、Blob 淘汰可 GC、`online`/后台切回探活与时钟零漂移**）；**停下待用户验收/独立上线后推进 M3–M8**。

#### M3 · `Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GM`【可独立上线】
- **改动**：6 域后端**一次性**重写为终态纯返回 `*Handlers.cs`（删除本域 `Nmh*.cs`/`NmhPublics` 分支/`NetRequestLimiter` 条目；多标签页写与 `GrainChat*` 返回 `RpcGrainResult<TS>`、Bug #2/#3）；前端迁 6 域、5 `ReadResource`（4 类排行榜切 `/api/public/*`）、6 旧壳入 `internalLegacy.ts`（`MsgGmSetUserPrivilege` 迁 `Users_Model.init()`）；有状态写配 `onTimeoutSync`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`；`npm run check` + ESLint + `internal-modules`、`chat-store`、`mail-store`、`broadcast-changelog-store`、`domain-read-models-*` + 冒烟。

#### M4 · `Mcr` + `Mfr` + `Ccr`【可独立上线】
- **改动**：3 域房间后端**一次性**重写为终态 `RpcGrainResult<TS>` `*Handlers.cs`（删除本域 `Nmh*.cs`/`NmhPublics` 分支/`NetRequestLimiter` 条目；修 Bug #6 失效房间单包 `ErrorCode = 0, RoomPlayerInfo = null`）；前端迁 3 域、12 `ReadResource`、3 旧壳入 `internalLegacy.ts`，删 3 死 `MsgMcr*Failed`；房间写配 `onTimeoutSync`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（房间 Filter 顺序与 Bug #6）；`npm run check` + ESLint + `internal-modules`、`domain-read-models-*` + 冒烟。

#### M5 · `Mrr` + `Mmr` + `At` + `Atr`【可独立上线】
- **改动**：4 域后端**一次性**重写为终态纯返回 `*Handlers.cs`（删除本域 `Nmh*.cs`/`NmhPublics` 分支/`NetRequestLimiter` 条目；多标签页写与 `GrainAutoTourney.exeAtSet*` 返回 `RpcGrainResult<TS>`、Bug #5）；前端迁 4 域、13 `ReadResource`（4 类公开锦标赛读切 `/api/public/*`，增量更新改 `updateIfPresent`）、4 旧壳入 `internalLegacy.ts`；写操作配 `onTimeoutSync`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（Filter 顺序、`exeAtSet*` 顺序与 Bug #5）；`npm run check` + ESLint + `internal-modules`、`domain-read-models-*` + 冒烟。

#### M6 · `Mpw` + `Ww` + `Replay`【可独立上线】
- **改动**：`GrainMpwWar` + 34 Executors **一次性**重写为终态纯返回 `*Handlers.cs`（删除本域 `Nmh*.cs`/`NmhPublics` 分支/`NetRequestLimiter` 条目；入参 `Immutable<WoContainer>`、返回 `RpcGrainResult<MsgMpwExecuteWarOperation.Types.S>`，**在 `return` 前直接投递 `checkAndHandleAutoActionRecursively()`**；大 WS 响应走 `PooledPacket` 零 LOH、Bug #4）；前端迁 3 域与 15 `ReadResource`（`ReplayData`、`ReplayInfo` 冷启动 `info-snapshot`、`ReplayVersions`、`CoStatistics` 切 **`/api/public/*`**；`HalfwayReplay` 切 **`/api/private/*`**，`ReplayInfoResource` 拆 `_replayInfoArrayAccessor`；**`MsgMpwExecuteWarOperation` 配置 `onTimeoutSync` 兜底触发 `SyncWar`**；`HandleBoot` 显式传 `suppressErrorToast: true`；`updateOnMsgMpwCommonBroadcastGameStart` 走 `onPushEffect`；先迁 25 个 `Requesting*.ts`、`WarSessionController.ts`、`Users_Model`）；3 旧壳入 `internalLegacy.ts`，删 3 死 `MsgMpw*Failed`；Barrier `6→5`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（入参零 `Clone()`、`PooledPacket` 零 LOH、迷雾视角、`ExcludeRequesterConnection`、Op N/N+1 顺序且无 `RequestContext` 泄漏、Bug #4）；`npm run check` + ESLint + `internal-modules`、`active-war-store`、`war-session-controller`、`domain-read-models-*` + `HalfwayReplay` `/api/private/*` 与迟到写回包联调。

#### M7 · `Spm` + `Me` + `Campaign` + `Cm`【可独立上线】
- **改动**：4 域后端**一次性**重写为终态纯返回 `*Handlers.cs`（删除本域 `Nmh*.cs`/`NmhPublics` 分支/`NetRequestLimiter` 条目；上传大入参 `Immutable<T>`，出参 `Immutable<TS>`）；前端迁 4 域、14 `ReadResource`（Campaign 地图 RawData 切 **`/api/public/*`**；`SpmSave`、`MeMapData` 读切 **`/api/private/*`**；写大包 `timeoutMs: 30_000–60_000` 并配 `onTimeoutSync`、`MeModel`/`SpmModel` 同步捕获 `userId`、增量更新改 `updateIfPresent`），拆 3 Barrier（`5→2`）；先迁 `BwCursorView.ts`、`WarSessionController.ts`、`MapPreviewActions.ts`，4 旧壳入 `internalLegacy.ts`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`；`npm run check` + ESLint + `internal-modules`、`single-player-dual-wars`、`domain-read-models-*`。

#### M8 · `RogueLike` + `Rm`【可独立上线】
- **改动**：2 域后端**一次性**重写为终态纯返回 `*Handlers.cs`（删除本域 `Nmh*.cs`/`NmhPublics` 分支/`NetRequestLimiter` 条目；上传 `RlwSave` 入参 `Immutable<T>`，出参 `Immutable<TS>`）；前端迁 2 域、8 `ReadResource`（RogueLike 地图 RawData 切 **`/api/public/*`**；`RlwSave` 读切 **`/api/private/*`**；同步捕获 `userId`、保持两阶段过关与 `saveWar`、`MsgRlwLevelClearValidated` 错误走 **`onPushError`**），拆 2 Barrier（`2→0`）；迁 `SpwTopPanel.ts:326`、`SpwWarMenuPanel.ts:175`、`AutoWarOpManager.ts:175` 失败恢复链；2 旧壳入 `internalLegacy.ts`，删 4 死 `MsgRlw*Failed`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`；`npm run check` + ESLint + `internal-modules`、`roguelike-*`、`domain-read-models-*`。

#### M9 · 最终收口与全量验收
- **改动**：服务端切 `StrictRequireRequestId = true`，`NetHandlerRegistry.FreezeAndValidate(requireFullCoverage: true)` 强制校验 100% `AllRequestMsgCodes` 覆盖；删空壳 `NmhPublics.cs`、`NetRequestLimiter.cs`、fallback 分支与旧 `INetService.send(...)`（并评估是否退役冗余 WS 大包读处理器或保留作兜底）；客户端删 `Networks_Manager.send()`/`getMessageName()`、`reqId === 0` 限流静音分支、**`_migratedPushMsgSet` 门控**、`fromLegacyAccessor`、`CachedDataAccessor.ts`、`DomainReadModelRegistry.registerBarrierAccessor`；合并 `cached-data-accessor.test.mjs` 入 `read-resource.test.mjs` 并删旧文件；更新相关测试与 `AGENTS.md`/`.agents/skills/`。
- **全量门禁**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet` + `dotnet test Twgs.Tests --verbosity quiet`（280 条协议 100% 静态注册覆盖、零 Legacy）；前端 `npm run check`、`npx eslint`（非 legacy 全覆盖）、`npm run build`、全量 `npm test`（终态 `83/58/25/79/0`、`Msg*Failed` 仅余 4 个）。

---

## 7. 进度跟踪、启动模板与精简避坑清单

### 7.1 里程碑进度跟踪表

| 里程碑 | 状态 | 备注 / 提交记录 |
| :---: | :---: | :--- |
| M0a · Kestrel WS 传输现代化（可独立上线）+ `Twgs.Tests` | `[ ]` | `HostedService` 顺序 + `app.RunAsync()` + `long _gateState` + `_queuedBytes` 16MB + 动态写超时 + `PeriodicTimer` + `Timer.cs` UTC |
| M0b · Kestrel HTTP/2 `/api/public/*` 全量公开只读/大包（可独立上线） | `[ ]` | `brief-snapshot`/`info-snapshot` + 4 榜单 + 4 公开锦标赛 + 同源/`GET ?ids=`/`SetPreflightMaxAge` + `CF-Connecting-IP` + `HttpClient.ts` |
| M1a · 8B 无压缩帧头 + `NetEndpoints` + `NmhPublics` fallback + 100% Filter + `/api/private/*` | `[ ]` | 5 处 Proto（`httpAccessToken`）+ `NetHandlerRegistry`（280 `Nmh*.cs` 不动）+ `PooledPacket` + `dispatchToGrainAsync` + `_lateWriteReqIds` |
| M1b · 前端同步 RPC 底座、守卫式三阶段 Push、桥接层与 ESLint | `[ ]` | `_migratedPushMsgSet` + `errorCode===0`/`onPushError` + `onLateWriteCommit`/兜底 `onTimeoutSync` + `SyncApply` + `legacyModelCommand` |
| M2 ⭐ · 纯 `ReadResource` + 选择性 IDB `v9→v10` + HTTP 首域 + 样板域 | `[ ]` | `defineDomainReadResource` + `oldVersion < 10` 仅重建 9 表 + 大 Blob `{ raw: true }` + `brief-snapshot` + Bug #1；停靠验收 |
| M3 · `Chat`/`Broadcast`/`ChangeLog`/`Mail`/`Lb`/`GM` | `[ ]` | 一次性纯返回 `*Handlers.cs` + 4 榜单 `/api/public/*` + `GrainChat*` + Bug #2/#3 |
| M4 · `Mcr`/`Mfr`/`Ccr` | `[ ]` | 一次性房间 `RpcGrainResult<TS>` `*Handlers.cs` + Bug #6 |
| M5 · `Mrr`/`Mmr`/`At`/`Atr` | `[ ]` | 一次性 `RpcGrainResult<TS>` `*Handlers.cs` + 4 公开锦标赛 `/api/public/*` + Bug #5 |
| M6 · `Mpw`/`Ww`/`Rw` | `[ ]` | `Immutable<WoContainer>` + 34 Executors `return` 前投递 + `HalfwayReplay` `/api/private/*` + Bug #4 |
| M7 · `Spm`/`Me`/`Campaign`/`Cm` | `[ ]` | 入参 `Immutable<T>` + Campaign `/api/public/*` + `SpmSave`/`MeMapData` `/api/private/*` |
| M8 · `RogueLike`/`Rm` | `[ ]` | 入参 `Immutable<T>` + RogueLike `/api/public/*` + `RlwSave` `/api/private/*` + `onPushError` |
| M9 · 最终收口与全量验收 | `[ ]` | 开 `StrictRequireRequestId` + `FreezeAndValidate(true)`，删 `NmhPublics.cs`/`NetRequestLimiter.cs`/过渡层 |

### 7.2 新会话启动提示词模板

> 请阅读 `docs/architecture/net-request-id-and-rpc.md` 并结合根目录 `AGENTS.md` 及 `.agents/skills/`，严格按照规格执行里程碑 **M0a**（只做本里程碑范围，完成后运行本里程碑验证命令并更新文档进度表）。

### 7.3 精简避坑清单

- **Kestrel HTTP/2 + WS 双通道与 Cloudflare**：`ListenAnyIP(port)` 配 `HttpProtocols.Http1AndHttp2`（**注意明文上游如本地 `DevelopmentA` 或纯 HTTP Nginx 反代会降级为 HTTP/1.1，M0b 必在浏览器验收边缘 `h2`/`h3`**）；推荐用 Cloudflare Origin Rules / Nginx 把 `/api/*` 反代至**同源**归零 CORS 预检（独立子域必配 `SetPreflightMaxAge(24h)` 与排序 `GET ?ids=`）；**`AddRateLimiter` 必经 `UseForwardedHeaders` + `CF-Connecting-IP` 分区**，否则会把 Cloudflare 边缘节点限死；`brief-snapshot`/`info-snapshot` 避免冷启动激活 800 个 `GrainNormalMap` 从磁盘解析全图；带 `?v=` 必校验 `v == currentVersion` 才发 `immutable`（否则 `no-store` 防投毒）；边缘 Brotli/Gzip 优先于 Kestrel 动态压缩；**`Program.cs` 必按 `Kestrel → UseOrleans → NetService` 顺序注册**并调 `await app.RunAsync()`；`long _gateState` + 并发 `closeGracefully()`；`BoundedChannel(512)` **叠加精确 `_queuedBytes` 16 MB 字节预算**（`TryWrite` 失败必回滚并释放 `PooledPacket`）；动态写超时 `15s..60s`；`Timer.getCurrentTimestamp()` 必直读 UTC。
- **`NetEndpoints` + `NetHandlerRegistry`（零编译器插件）**：`ProtoGenerator` 生成强类型 `NetEndpoint<TC, TS>`，C# 泛型推导原生封死 `msgCode`/`C`/`S` 错配；`FreezeAndValidate()` 启动校验重复注册、互斥选项、`maxBurst < 1` 与（M9 起）100% 覆盖；M1a–M8 未迁移消息直走 `NmhPublics` `switch (msgCode)` fallback，**绝不对 280 个旧 `Nmh*.cs` 做二次机械重写**。
- **单份原始缓存 + `/api/private/*` 短 `httpAccessToken`**：WS `flags` Bits `2..7` 恒为 `0`（零自定义帧内压缩、零主线程解压）；13 个缓存 Grain 仅存**单份 `ReadOnlyMemory<byte>`**（10 个公开域 16 处直供 `/api/public/*`）；私有大快照经登录内存态 `httpAccessToken` 走 `/api/private/*`（`Cache-Control: no-store`，断线/登出/踢线立即吊销，绝不写 Cookie / `localStorage`）。
- **100% Turn 锁内 `RpcReplyGrainCallFilter` 与单次不可变编码**：**严禁把 `RpcReplyTarget` / `connectionId` / `INetService` 回包 / `Action` 委托塞进 Grain 签名或返回对象**，也**严禁把可变 `IMessage` 引用跨线程丢进发送泵**；Handler 统一经 **`ctx.dispatchToGrainAsync`** 派发，Filter 在 `await context.Invoke()` 前移除 `RequestContext`（不加 `ConfigureAwait(false)`），返回后对**全部 3 类返回值**执行 `EncodedPacket.encodeOnce`（`>= 85 KB` 用引用计数 `PooledPacket` 避开 LOH，且多端共享时严禁并发覆盖同一 8B 头）→ `reply` → `IsSuccess ? syncOtherTabs` → `pushes`；`GrainMpwWar` 在 `return` 前直接投递 `checkAndHandleAutoActionRecursively()`；过渡期 `target.RequestId == 0` 跳过 `tryMarkReplied(0)` 改走 `FrameKind.Push`。
- **前端 `Networks_Rpc` 守卫与 `_lateWriteReqIds`**：M1b–M8 必保留 `_migratedPushMsgSet` 门控防旧 `send()` 回包双派发；Phase 1/2 必先校验 `getResponseErrorCode(data) === 0`（失败纯推送如 `MsgRlwLevelClearValidated` 仅走 `onPushError`）；**写超时 reject UI Promise 后把 `requestId` 记入当前连接 `_lateWriteReqIds`**——同连接未断时迟到的 `errorCode === 0` 回包仍经 `onLateWriteCommit` 正常提交，仅断线或二次兜底超时才触发 `onTimeoutSync`；`dispatchDecoded` 先删 `_pendingRequests` 再同步 commit；`SyncApply` 双重静态禁 `async`。
- **纯 `ReadResource`、`defineDomainReadResource` 与选择性 IDB `v9 → v10`（不引 TanStack）**：`ReadResource.ts` 保持零全局副作用，自动注册收敛至上层 `defineDomainReadResource`；用 ~20 行 `fromLegacyAccessor` 过渡；`mutationEpoch` 递增时摘除 `_inFlightMap` 并 `abort()`（保护显式 `force: "restart"` 不被更早竞态 Push 吞掉）；禁用大 Blob `Store1/Store2._cache`；**`v9 → v10` 升级必按 `oldVersion < 10` 仅重建 8 个小对象 Store 与 `StoreSpmWarSaveSlotFullData`（修双重 Gzip），完整保留 10 个大 Blob Store 并改为 `{ raw: true }` 惰性裸存兼容读取旧 Gzip**；`KeyedWriteBehindQueue` 同步捕获 `userId`；`getSnapshot` 禁重排 LRU。
- **生成与环境规则**：改 `ProtoGenerator/index.ts` 先重编 `index.js` 再跑 `publish.bat` 并核 diff；`CommonProto.proto` 禁整读、`reserved` 仅数字；禁手改生成产物；PowerShell 5.1 用 `;` 不用 `&&`/`||`；临时迁移脚本放仓库外用后删除；后端回归测试统一进 `Twgs.Tests`；未要求勿 stage/commit。
