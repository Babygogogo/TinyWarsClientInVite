# TinyWars 混合传输（Kestrel HTTP/2 + 瘦 WebSocket 8B 帧头）与全链路 RPC 改造规格与里程碑蓝图

> **文档定位**：TinyWars 跨三仓实施 **Kestrel HTTP/2 公开可缓存通道（`/api/public/*`，含 `GrainNormalMapManager` 内存全量摘要/版本校验、懒缓存 `brief-snapshot` 与直读磁盘裸 `MapRawData` + 有界 LRU/single-flight、`GrainReplayManager` 按 ID 固定区间分桶 `info-bucket/{bucketId}`、4 类纯榜单、`CoStatistics` 与活动图 Raw）+ 8 字节对齐瘦 WebSocket 帧头（`Sec-WebSocket-Protocol: tw.v2` 协商切流 + `NetClientConnection` 边界 ~30 行 Wire-Level v1 适配，私有大快照/实时推送域/用户批量资料留守 Kestrel WS，单一不可变 `NetPacket`，彻底取消 `PooledPacket` 与引用计数；如需下行压缩仅用 Kestrel 原生 RFC 7692 `permessage-deflate` + 逐帧 `DisableCompression`）+ 编译期强类型 `NetEndpoints` / `RpcContext<TS>` 静态注册（`NetHandlerRegistry`，`Func<TC, RpcContext<TS>, Task<RpcResult<TS>>>` 返值穷尽校验 + 共享 `emitRpcResult`，M1a–M8 经 `NmhPublics` 10 行 fallback 零二次重写，已迁 HTTP/2 的 18 个纯只读 WS 请求端于 M9 随 v1 适配退役，终态覆盖 262 条 WS RPC）+ 100% Grain Turn 锁内有序 `RpcReplyGrainCallFilter`（`RpcResult<TS>` 构造期即同步编码为不可变 `NetPacket`，Filter 校验 `MsgCode` 防跨 Schema 错包，全请求统一 `DispatchSeq` 单次发包权认领与断连不丢推，零反射、零委托、免疫非 Filter 调用方跨线程竞争）+ 前端零依赖纯 `ReadResource`（不引入 TanStack Query，上层 `defineDomainReadResource` 按 `transport: "ws" | "http-public"` 隔离断线中止 + M2–M8 `git mv` 保留 `LegacyReadResource.ts` + `mutationEpoch` 摘除在途 + 保持 IDB v9 全 19 表统一 `{ raw: true }` 惰性裸存并彻底删除 `Store1`/`Store2` `_cache`、`Store1`/`Store2` 范围扫描与零依赖 `yieldToMainThread()` 分帧解码 + 分块事务 `upgradeLegacyMany(chunkSize = 200)` 原子 CAS 原地升级）+ 守卫式三阶段 Push 管线（`_migratedPushMsgSet` + `onPushError`）+ 单飞心跳探活（`10s` 周期 / `visible` / `online` 配 `4s` RPC 超时、`MsgCommonHeartbeat` `maxBurst: 3` 与大包上传/`bufferedAmount` HoL 防护，无写专属反向探活钩子）与写超时统一丢弃（业务层 `MpwModel` 全错误矩阵解锁 `ActionPlanner`，仅活连 `timeout` 对账）+ Legacy Bridge** 的唯一权威规格与里程碑蓝图（**M0–M9**，含 `M0` Kestrel WS、`M1a`、`M1b` 底座切片与 `M2–M8` 全栈垂直切片）。
> **背景与约束**：远期将接入 **React + Tailwind** 渲染非棋盘 UI（不做 URL 路由），Egret 仅保留战局棋盘与地图预览；施工期间不并行开发其他功能，**M0（Kestrel WS 传输层）可独立先行上线验证；M1（M1a+M1b）借 `tw.v2` 子协议与 `NetClientConnection` ~30 行 Wire-Level v1 适配实现服务端先发、客户端后发及客户端独立回滚，并装好 HTTP/2 `/api/public/*` 底座后，M2–M8 每个全栈垂直切片一次性重写本域 Grain + 开放本域 `/api/public/*` 端点并独立上线验证（每个 Grain 全程只改 1 次），M9 统一退场过渡层**。每里程碑独立可编译、可测、可运行；新会话结合根目录 `AGENTS.md` 与 `.agents/skills/`（`tinywars-proto-config-pipeline`、`tinywars-local-dev`）按章执行。
> **涉及仓库（同级于 `d:\Project\TinyWars\`）**：`TinyWarsExternals`（`CommonProto.proto`、`ProtoGenerator`、`ErrorCodeGenerator`）、`TinyWarsGameServerCs`（.NET 10 + Orleans 9.1.2 单进程 co-hosted Silo + 永久 xUnit 工程 `Twgs.Tests`）、`TinyWarsClientInVite`（Vite 8 + TypeScript 6 ESM）。

---

## 1. 核心架构不变量（Non-Negotiable Invariants）

1. **混合传输分层：HTTP/2 仅承载带版本戳/不可变公开大载荷与无推送纯榜单（`/api/public/*`），其余与私有大快照统一留守 Kestrel WS（`tw.v2` 协商 + 边界 Wire-Level v1 适配）**：M0 迁移至 Kestrel；M1a 借 **`Sec-WebSocket-Protocol: tw.v2`** 握手协商切至 8B 裸帧、去除 `MessageContainer`，并在 `NetClientConnection` 边界保留 ~30 行 Wire-Level v1 适配（M1a–M8 同时兼容已迁移/未迁移域与广播，支持服务端先发、客户端后发及**客户端独立回滚**；按 RFC 6455，客户端发出 `tw.v2` 后不可在客户端未回滚前单边回退服务端至 M0），同时装好 HTTP/2 `/api/public/*` 通用中间件底座（**`AllowAnyOrigin()` + `.WithExposedHeaders("Retry-After")`（零 `Vary: Origin`，且 `UseCors()` 置于 `UseRateLimiter()` 之前保障 `429`/`404`/`304` 跨域可读与 `Retry-After` 暴露）、`UseForwardedHeaders` 可信 `KnownNetworks` 写 `RemoteIpAddress` 供限流与 WS 共用（防伪造 `CF-Connecting-IP`）、`AddResponseCompression` 追加 `"application/x-protobuf"`（`UseWebSockets()` 置于其前）、公开端点双档限流与全量存在性/范围守卫（防 OOM、无效 Grain 激活 DoS 与 MySQL 穿透）、基于预编码字节内容哈希的弱 `ETag`（`W/"<XxHash64>"` + RFC 9110 弱比较）、严格单调 `modifiedTime`、以及 HTTP/2 + WS Push 跨通道单调版本/delta 合并**）。M2–M8 随各域垂直切片开放 `/api/public/*`（**M2 前置必配 Cloudflare Cache Rule**，`URI Path starts with /api/public/` → `Eligible for cache`；边缘 `br`/`gzip` 离主线程解压、`NormalMap` 懒缓存短 TTL `brief-snapshot` 与直读磁盘裸 `MapRawData` + 有界 LRU/single-flight、`ReplayInfo` 按 ID 区间分桶 `info-bucket/{bucketId}` 并行实时版本接口、`GrainNormalMapManager` 内存直出全部地图摘要与 Raw 版本校验、`AbortSignal` `RST_STREAM` 取消）。**明确将 6 个强实时 Push / 无版本戳 / 组合爆炸接口留守 WS**（`AutoTourney` 4 接口、`MapTag`、`users/public-info-batch`——避免无版本 TTL CDN 覆盖最新 WS 推送及 0% 命中率组合查询，`MsgUserGetPublicInfoArray` 已补字段 3 直接走 WS 单次 SQL 修复 Bug #1），并**取消 `/api/private/*` 与 `httpAccessToken`**：11 个私有读（`MmGetReviewingMaps`、`ContinueWar`、`WatchContinueWar`、`SyncWar`、`HalfwayReplay`、`SpmSave`、`SpmSaveArray`、`SpmGetReplayData`、`MeMapData`、`MeMapDataArray`、`RlwSave`）全部为 `no-store` 1:1 单播（零 CDN 收益、零跨连接共享），其中 `exeMpwCommonContinueWar` 与 `exeMmGetReviewingMaps` 实码还带写副作用（触发自动行动 / `autoReject()`），且跨域 `Authorization: Bearer` 的 CORS preflight 缓存键含完整 URL + query string（导致 `.SetPreflightMaxAge(24h)` 对 `/sync?executedActionsCount={n}` 等参数化路径失效）。留守 WS 可 100% 复用既有会话鉴权、`forbidGuest`/`checkIsMapCommittee`、限流、`requestId` 与错误码，彻底省去双轨维护（见 3.1、4.4、5.1）。
2. **8 字节对齐瘦帧头、单份规范 `MsgXxx.S` 原始缓存与单一 `NetPacket`**：所有 `tw.v2` WS 二进制帧统一为 `[uint32 requestId (4B LE)][uint16 msgCode (2B LE)][uint8 flags (1B)][uint8 reserved (1B)][C / S protobuf]`；`MessageContainer` 仅作 `msgCode` 字段号注册表，彻底退出 `tw.v2` 线缆与服务端运行时；**`flags` 仅使用 Bits `0..1`（`FrameKind`），Bits `2..7` 恒为 `0`（非零一律以 `0004` 拒收）**，彻底取消自定义帧内压缩位与前端主线程解压。**12 个缓存 Grain（18 处缓存）**仅保存**单份不可变原始 `MsgXxx.S` Protobuf `ReadOnlyMemory<byte>`**（供 HTTP/2 直出与 WS `NetPacket` 零拷贝共享复用，零双格式缓存；直读存储文件的接口如 `ReplayData` / `NormalMap` Raw / 活动图 Raw 直接返回裸存储字节）。全链路统一使用单一不可变 `NetPacket(ushort MsgCode, ReadOnlyMemory<byte> Payload)`，彻底删除 `PooledPacket`、`FixedOffsetBufferWriter`、引用计数及跨线程可变 `IMessage` 共享；`> 4 KB` 私有快照等偶发大 WS 帧仅在单读者 `SendLoopAsync` 局部 `ArrayPool<byte>.Shared.Rent` + `try/finally Return`（`SpmSave` 库内本就为压缩字节）；若实测私有快照下行带宽需要压缩，则开启 Kestrel 原生 RFC 7692 `permessage-deflate`（`DisableServerContextTakeover = true`）并按帧 `WebSocketMessageFlags.DisableCompression` 仅压缩 `>= 4 KB` 非敏感帧（见 3.1–3.2、4.1、4.3）。
3. **100% Grain Turn 锁内构造期编码与有序 `RpcReplyGrainCallFilter` + 单一纯返回 `RpcResult<TS>`**：彻底废弃 `Immutable<TS>`/`NetPacket`/`RpcGrainResult<TS>` 三路返回、反射解包器、`[ModuleInitializer]`、`Action` 回调委托以及 55 个 Mode C Grain 中的 `RpcReplyTarget` / `INetService` **RPC 回包耦合**（仅 `GrainUser` 保留 `tryAddUserConnection`/`kickConnections` 等会话生命周期调用；服务端主动广播/定时/后台推送如 `GrainNormalMapManager` 版本/标签广播、`GrainReplayManager` 版本广播、`GrainCampaign`/`GrainRlwCampaign` 时间戳广播、`GrainMpwWar` 后台自动行动与终局广播继续使用 `INetService.push` / `pushBroadcast`）。Grain RPC 返回值统一收敛为 **1 个 `[Immutable] [GenerateSerializer]` 类型 `Task<RpcResult<TS>>`**（实现 `IRpcEmitResult`，`TS` 作编译期幽灵泛型锁死消息类型，内部**持有不可变 `NetPacket Packet`（`MsgCode` + `Payload`，仅 +2 字节）**——`RpcResult.Ok`/`WithPushes` 在 **Grain Turn 构造瞬间**即完成 `ToByteArray()` 并注入编译期确定的 `NetMsgCodeOf<TS>.Value`，与 Filter 内编码同为一次序列化、零额外开销，但彻底封死 HTTP 端点、Grain 间调用、单测等非 Filter 调用方误拿活的可变 Protobuf 对象引用导致的跨线程数据竞争），覆盖 3 类用法：① 非缓存读与单目标命令（~75%）返回 `RpcResult.Ok(s)`；② 12 个缓存 Grain 返回 `RpcResult.FromPreEncoded<TS>(rawBytes)`（或 `NetPacket`）；③ 多标签页同步写与多人/严格序写（~20%，~55 个）返回 `RpcResult.WithPushes(s, isSuccess, syncOtherTabsUserId, pushes)`（`SyncOtherTabsUserId` 与 `Pushes` 均受 `isSuccess` 守卫）。Handler 统一通过 **`return await ctx.dispatchAsync(() => grain.exeXxx(...))`**（编译期强绑定并透传 `RpcResult<TS>`，且仅允许包裹单次目标 Grain 调用）注入并在 `finally` 清理 `RequestContext`；`RpcReplyGrainCallFilter` 与 Step 10 共享同一原子去重入口 **`INetService.emitRpcResult(target, emit)`**——Filter 在单线程 Grain Turn 内先 `RequestContext.Remove` 再 `await context.Invoke()`，返回后**校验 `context.Result is IRpcEmitResult emit && emit.Packet.MsgCode == target.ExpectedMsgCode`**（防 lambda 内误调其他辅助 Grain 导致跨 Schema 静默错包），并通过**全请求统一的 `_pendingEmitDispatches.TryRemove(target.DispatchSeq)` 认领唯一发包权**（将单次发包认领与发起连接存活解耦：若发起连接已断开则仅跳过 `reply`，仍无条件执行 `IsSuccess ? syncOtherTabs` 与 `pushes`，杜绝断连吞推或 Step 10 双推）完成零重编码严格 FIFO 发包；Step 10 对未走 Filter 的直接返回/早退分支（及 `dispatchAsync` 内早退）调用同一 `emitRpcResult` 补发，彻底消除 `0002` 漏回包陷阱。对非 `[Reentrant]` 的 `GrainMpwWar`，自动行动在方法 `return` 前直接向自身邮箱投递即可保证晚于当前 Turn 退出后执行（见 4.1–4.2）。
4. **`ProtoGenerator` 强类型 `NetEndpoints` + 泛型 `RpcContext<TS>` 真编译期类型安全 + M1a–M8 `NmhPublics` 零二次重写**：`ProtoGenerator` 服务端仅生成极简 `NetEndpoints.Generated.cs`（`public enum NetMsgCode : ushort`、`NetEndpoint<TC, TS>`、`NetMsgCodeOf<TS>`、`public static class NetEndpoints`、`AllRequestMsgCodes`、`s.toNetPacket()`、`s.toRpcResult(...)` 与过渡期 `MessageContainer.createNetPacket()` 重定向实现），不生成鉴权/派发代码，也不生成 `[ModuleInitializer]`/`NetProtocolMeta`。各域 `*Handlers.cs` 调用 `reg.Map(NetEndpoints.MsgXxx, HandleXxx, ...)` 静态注册，其中 `handler` 签名为 **`Func<TC, RpcContext<TS>, Task<RpcResult<TS>>>`**——所有分支（含非 Grain 处理器与参数校验早退）必须返回 `RpcResult<TS>`（或早发编排专用的 `ctx.replyNow(TS)` 返回的 `RpcResult<TS>.AlreadyReplied`），且 `ctx.dispatchAsync(Func<Task<RpcResult<TS>>>)` 直接返回 `Task<RpcResult<TS>>`，**C# 编译期原生封死 `msgCode`/`TC`/`TS` 错配（根除 Bug #5、Bug #7）、漏回包、早退后穿透与错返类型**，零反射、零装箱；`reg.FreezeAndValidate()` 生成静态 `O(1)` `HandlerEntry?[]` 表并校验重复注册、互斥选项、`maxBurst < 1` 及（M9 起）100% 覆盖。**M1a 保持全部 280 个旧 `Nmh*.cs`、`MessageContainerAccessor.cs` 与既有 `createNetPacket()` 调用点零改动**，未迁移消息与旧 v1 客户端均经 `NmhPublics.cs` fallback 派发；M2–M8 每迁一域**一次性写成终态纯返回 `*Handlers.cs`** 并删除该域 `Nmh*.cs`、`NmhPublics` 分支与 `NetRequestLimiter.cs` 条目——其中**已完全迁至 HTTP/2 `/api/public/*` 的 18 个纯只读 WS 请求端**在 M2–M8 暂留 `NmhPublics` fallback 兼容 v1 客户端（仅 M2 `NmhNormalMapGetBriefData*` 转调 `GrainNormalMapManager`），**M9 随 v1 适配一并退役**（12 个复用 `.S` 的协议删 `message C` 并将 `C c = 1;` 改为 `reserved 1;`，6 个裸字节协议整条 `reserved`），故 **M9 `FreezeAndValidate(true)` 强制校验剩余 262 条 WS RPC 100% 覆盖**，同时统一清理 `MessageContainerAccessor.cs` 与过渡期 `createNetPacket(this MessageContainer)`（见 3.2、4.3）。
5. **单原子停机门控、精确字节预算背压、固定 WS 写超时、空闲超时边界、UTC 时钟与永久 `Twgs.Tests`**：M0 迁至 Kestrel 原生 `WebSocket`（`ListenAnyIP`、`HttpProtocols.Http1AndHttp2`、RFC 6455 Ping/Pong `20s`/`15s`、`Program.cs` 严格按 **`ServerConfigurationManager` → `UseOrleans` → `NetService`（`IHostedLifecycleService`）& `WarValidatorHostedService`** 注册，Kestrel `GenericWebHostService` 由 `WebApplicationBuilder.Build()` 自动追加在最后启动；停服依赖 .NET 8+ `Host.StopAsync` 先跑完所有 `StoppingAsync` 再进 `StopAsync`，故排空必须留在 `StoppingAsync`；`long _gateState` 单原子停机门控、`PeriodicTimer`、`Timer.getCurrentTimestamp()` 直读 UTC；**仅未登录连接做短空闲超时踢除（如 `60s`），已登录连接完全交由 Kestrel RFC 6455 Ping/Pong（`20s`/`15s`）保活，绝不误踢暂停应用心跳的 `hidden` 后台标签页**）；发送泵同时受 `BoundedChannel(512)` 与 **精确 `long _queuedBytes` 16 MB 字节预算**（`8 + packet.Payload.Length`）双重约束（超限立即 `abort()`，防慢连接 OOM，`TryWrite` 失败必回滚计数）；单次 `ws.SendAsync` 采用**固定 `15s` 写超时**；建立永久 xUnit 测试工程 `Twgs.Tests`（见 4.3–4.4）。
6. **前端纯净传输层、单飞心跳探活（`10s` 周期/`4s` 超时 + HoL 防护）、停服防重连风暴与写超时统一丢弃**：`Networks_Manager` 对 `LegacyEventSink` 与任何业务消息名零依赖（移除 `0001` 与 `MsgMpwCommonHandleBoot` 全局 Toast 硬编码，仅 M1–M8 对 `requestId === 0` 限流 `SystemError` 暂静音；**保留 `MsgCommonServerDisconnect` 作为传输级停服控制帧，与 `MsgCommonError` 同级拦截并调 `setCanAutoReconnect(false)` 防停服重连风暴**）；提供 `onAnyPush` 单一钩子；零分配 `getResponseErrorCode(sData)`；WS 无自定义帧内压缩直接解码（零主线程解压）；分层超时（读 `15s` / 写 `30s` / 大包上传写 `60s`）。**取消易引发 UI 劫持的 `_lateWriteReqIds` 僵尸回包提交机制，也不在传输层设写专属 `8–10s` 早期探活或业务级超时对账回调**——半开死链统一由 `TimerModel` 既有 **`10s` 周期（`visible` 态）/ `visible` 切回 / `"online"` 单飞心跳（配 `4s` RPC 超时 + HoL 防护：查询 `Networks_Manager` 无 `timeoutMs > 30_000` 大包上传在途且 `bufferedAmount === 0` 或无排空进展，防单 TCP HoL 阻塞误掐健康上传；前台均值 `9s`、最坏 `14s` 检出，仅 `timeout` 触发 `forceReconnect()`，`0000` 限流绝不误判，且服务端放宽 `MsgCommonHeartbeat` `maxBurst` 至 `>= 3`）** 检测；写请求若撑满 `30s`/`60s` 超时，则与读超时一致直接从 `_pendingRequests` 删除、reject `NetworkRequestError(kind: "timeout")`、**对后续迟到回包一律零解码丢弃**。业务层 `MpwModel` 在 `MsgMpwExecuteWarOperation` 的 `catch` 中按完整错误矩阵解锁 `ActionPlanner` 回 `Idle`（`business_error`/`system_error`/`not_connected` 立即解锁；`timeout` 触发 `SyncWar` 对账并在 `SyncWar` 返回 `Synchronized`、同计数 `NoError` 或活连失败时解锁；`disconnected` 交由重连 + 自动登录后的恢复钩子对账）。`dispatchDecoded` 先删 `_pendingRequests` 再同步提交（`onResponseCommit` 用 `try/catch` 包裹并 `reject(error)`）；DEV 分支内置 `window.__TW_NET_INSPECTOR__`（见 5.1、5.4）。
7. **不引入 TanStack Query：纯净零依赖 `ReadResource` + 按 `transport` 隔离的 `defineDomainReadResource` + 保持 IDB v9 全表 `{ raw: true }` 裸存并彻底删除 `Store1`/`Store2` `_cache`**：坚持 ~250 行零依赖 `ReadResource.ts`（零全局单例副作用，便于单测隔离；未来 React 仅需 ~15 行 `useReadResource` / `useSyncExternalStore`）。**M2 将旧 `ReadResource.ts`（1,075 行，供 M3–M8 的 72 处未迁调用与 4 个旧测试文件使用）直接 `git mv` 为 `LegacyReadResource.ts`**（零新增适配代码、零双状态机同步风险，M9 删除）；上层领域工厂 **`defineDomainReadResource`** 强制接收 `id`、`scope: "public" | "user"` 与 **`transport: "ws" | "http-public"`** 自动登记至 `DomainReadModelRegistry`——`handleNetworkDisconnected()` 与 `handleUserLogout()` **仅中止 `"ws"` 资源，绝不因 WS 闪断误杀 `"http-public"` CDN 下载**。`mutationEpoch` 递增时同步摘除 `_inFlightMap` 中的旧在途任务并 `abort()`（保护显式 `force: "restart"` 权威拉取不被较早竞态 Push 覆盖）。`IndexedDbAccessor.ts` 新增 `Store1.setMany`、`Store1.upgradeLegacyMany(entries, chunkSize = 200)`、`Store2.getAllDataDictForKey1` 改为复合主键 B-Tree 范围扫描 `IDBKeyRange.bound([key1, -Infinity], [key1, Infinity])`、补齐 `onversionchange` 防御关闭、**彻底删除 `Store1`/`Store2` 的 `_cache` 与 `_hasCalledGetAllData`**（全仓 19 张表均 100% 位于 `ReadResource` 之后，让 `ReadResource` 成为唯一 L1 缓存并修复登出后 `Store2._cache` 残留与漏禁 Store）；**保持 IndexedDB 版本为 `9`（不做 `v9 → v10` 升级，避免无 `onversionchange` 老标签页导致新标签页永久 `onblocked` 卡死白屏）**，全部 19 个 Store 统一采用 `{ key, value, raw: true }` 惰性裸存并兼容读取旧 v9 Gzip（`StoreSpmWarSaveSlotFullData` 旧分支兼容双重 Gzip，新写入自然修复）；`Store1.getAllDataDict()` / 范围读接入零依赖 **`yieldToMainThread()`**（`scheduler?.yield?.()`，回退 `setTimeout(0)`，每 ~12 ms 让出；**禁用依赖 `requestAnimationFrame` 且与 `src/internal.ts` L418→L551 导出序冲突的 `Timer_TimerModel.checkAndCallLater()`**）做**分帧解码**，且读取命中旧 Gzip（`raw !== true`）记录时以**分块事务原子 CAS（`upgradeLegacyMany(chunkSize = 200)`，事务内 `get` → `existing != null && existing.raw !== true` → `put`）**将已解压字节异步原地回写为 `{ raw: true }`（零回源永久自愈、杜绝覆盖并发新写，并将 10,000 次刷盘降为 ~50 次）；`NormalMap` 以 `getAllDataCount() < 100` 作冷启动抢跑优化且 diff 缺口 `> 100` 仍回退 CDN `brief-snapshot`，`ReplayInfo` 统一先拉实时 `versions`（`public, no-cache` + `ETag`）再按活跃区间 **`IDBKeyRange.bound(minActiveId, maxActiveId)`** 范围读 IDB 并按桶缺口 `> 50` 走 `info-bucket/{bucketId}`（按桶分帧解码 + `setMany` 落盘，快照/分桶响应落盘前必与实时 `versions` 二次对账且缺口补入 `no-store` `*-batch`，彻底避免回归玩家历史死数据误判、CDN 倒灌旧版本与全表扫盘）（见 5.3）。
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
        Rpc["Networks_Rpc\n(strict Empty/NonEmpty payload;\n_migratedPushMsgSet gate M1b-M8;\nerrorCode==0 guard + onPushError;\n3-phase Push pipeline)"]
        EventSink["Networks_LegacyEventSink\n(internal.ts; try/catch isolated)"]
        RpcRes["Networks_RpcReadResource\n(defineDomainReadResource + transport;\ncreateBatchLoader 0ms microtask GET ?ids=;\nbrief-snapshot / versions + info-bucket;\nHttpClient or WS RPC; single retry)"]
        ReadRes["Pure ReadResource.ts (79)\n(no TanStack; 0-dep; 0 global state;\ngit mv LegacyReadResource.ts M2-M8;\nmutationEpoch detaches in-flight;\nbounded L1 LRU; KeyedWriteBehindQueue;\nIDB v9 all-19 raw:true CAS, no _cache)"]
        Retry["Networks_Retry\n(0000/0001/0005/429 policy;\nmaxAutoRetryWaitMs fail-fast;\nper-attempt limiter = 16)"]
        HttpCli["HttpClient.ts (M1a+)\n(/api/public/* only;\nsame-origin or GET ?ids=;\nno auth/cookies;\nnative fetch + AbortSignal RST_STREAM;\noff-main-thread br/gzip)"]
        NM["Networks_Manager + NetProtocolMap\n+ WebsocketConnection (tw.v2)\n(thin WS 8B frame + private reads;\nonAnyPush; 0 toJson/business;\nMsgCommonServerDisconnect->no reconnect;\nexpose HoL state for 10s/4s heartbeat;\n15/30/60s discard; M1-M8 reqId=0 silence;\nforceReconnect; DEV __TW_NET_INSPECTOR__)"]
        ReactOrApp --> Model
        ReactOrApp -->|"pass-through"| Rpc
        LegacyPanel -->|"reqXxx() unchanged"| LegacyBridge
        LegacyBridge -->|"legacyModelCommand / load"| Model
        LegacyBridge -->|"pass-through"| Rpc
        LegacyBridge -.->|"registers sink"| EventSink
        Model --> Rpc
        Model --> RpcRes
        Rpc --> EventSink
        Rpc -->|"request(onResponseCommit)"| NM
        RpcRes --> EventSink
        RpcRes --> ReadRes
        RpcRes --> Retry
        RpcRes -->|"public reads"| HttpCli
        Model --> Retry
        Retry -->|"WS RPC"| NM
        Retry -->|"HTTP/2 read"| HttpCli
    end

    subgraph Server["TinyWarsGameServerCs (.NET 10 + Orleans 9 + Kestrel + Twgs.Tests)"]
        direction TB
        PublicHttp["Kestrel HTTP/2 /api/public/* (M2-M8)\n(UseCors<UseRateLimiter, Expose Retry-After;\nAllowAnyOrigin 0 Vary:Origin; CF Cache Rule;\nForwardedHeaders->RemoteIp 2-tier 429; protobuf compress;\nexistence/bounds guards; weak content-hash ETag;\nstrict monotonic modifiedTime; NormalMapRaw LRU;\nlazy brief-snapshot + info-bucket/{id};\nNormalMapManager brief+rawVer; 4 Leaderboards;\nReplay LRU/single-flight; v==cur immutable)"]
        WS["NetService.HandleWebSocketAsync\n(Sec-WebSocket-Protocol: tw.v2 negotiate;\n~30-line wire v1 adapter in M1a-M8;\n1. long _gateState TryEnter\n2. isV2 ? len<8 : len<2  3. Parse 8B LE / v1\n4. Dup 0003 & MaxInFlight 0005\n5. Strict Flags bits 2..7==0  6. Registry/Fallback\n7. Auth / ForbidGuest / OneWay 15s  8. Parse C\n9. Enter in-flight  10. Dispatch)"]
        Registry["NetEndpoints.Generated.cs\n+ NetHandlerRegistry\n(O(1) HandlerEntry?[] array; 0 reflection;\nFunc(TC, RpcContext(TS), Task(RpcResult(TS)));\nM1a-M8 NmhPublics switch fallback;\nM9: 262 WS RPCs, 18 HTTP reads retired)"]
        Filter["RpcReplyGrainCallFilter\n(100% Grain RPCs via ctx.dispatchAsync;\nRequestContext.Remove BEFORE Invoke;\ncheck MsgCode==ExpectedMsgCode;\nshared INetService.emitRpcResult -> claim DispatchSeq\n-> reply (best-effort) -> ErrorCode==0 syncOtherTabs -> pushes)"]
        Grains["~20 *Handlers.cs + 37 Grains\n(0 RpcReplyTarget/INetService reply in Grains;\nRpcResult(TS) encodes NetPacket in Grain Turn;\nInbound Immutable(T); 34 War Executors M6)"]
        Reply["INetService.emitRpcResult / reply / push-only\n(O(1) MsgCode check; per-dispatch DispatchSeq TryRemove claim\nfor all reqIds; reply skip if closed does not drop pushes;\nsingle immutable NetPacket)"]
        Pump["NetClientConnection\n(native WebSocket; _closeState 4-state;\n~30-line wire v1 wrap in M1a-M8;\nBoundedChannel(512) + exact _queuedBytes 16MB;\nfixed 15s write timeout; local rent >4KB;\noptional permessage-deflate + DisableCompression;\nzero ref-counting)"]
        Cache[("12 Grains / 18 Caches\nSingle canonical MsgXxx.S raw\nReadOnlyMemory(byte)")]
        WS --> Registry --> Grains
        Grains -.->|"in-turn emit via Filter (100%)"| Filter
        Filter --> Reply
        Reply --> Pump
        WS -->|"SystemError / guard fallback"| Pump
        Cache --> Grains
        Cache --> PublicHttp
        PublicHttp -->|"snapshot/bucket / single SQL / Grain"| Grains
    end

    HttpCli <-->|"HTTP/2 + application/x-protobuf\n(edge br/gzip; public immutable / no auth)"| PublicHttp
    NM <-->|"WS 8B frame (Sec-WebSocket-Protocol: tw.v2)\n[4B requestId][2B msgCode][1B flags][1B reserved][C / S protobuf]"| WS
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
- **协议协商切流（`Sec-WebSocket-Protocol: tw.v2`）与传输边界 Wire-Level v1 适配（M1a–M8）**：
  - M1a 客户端沿用原 `serverUrl` 以 `new WebSocket(url, "tw.v2")` 发起握手。Kestrel `HandleWebSocketAsync` 检测到请求包含 `"tw.v2"` 时调 `AcceptWebSocketAsync("tw.v2")` 并置连接标记 `isV2 = true`，走 8B 帧头管线。
  - **为什么不保留“旧 `NmhPublics` v1 路径”**：M1a 直接将 `Utils.cs` 中的扩展方法 `MessageContainer.createNetPacket()` 重定向为解包裸 `MsgXxx.S` 字节（M2–M8 新迁代码改用 `RpcResult` / `s.toNetPacket()`，并逐步删除 `NmhPublics` 中已迁移域）；若仍走旧 `NmhPublics` v1 分支，老客户端收发 `MessageContainer` 包装帧会直接崩溃。
  - **更好的 ~30 行边界适配**：实查 `CommonProto.proto` 全部 292 个 `MsgXxx` **100% 满足 `C c = 1; S s = 2;`（0 例外）**。未携带 `"tw.v2"` 的老客户端（线上常驻标签页、CDN 旧静态缓存或 APK 壳 `window.TW_APK_INJECT`）以 `isV2 = false` 接入，直接在 `NetClientConnection` 传输层边界做无分配 Wire-Level v1 编解码（详见 4.3）：入站拆出 `(msgCode, cSpan)`（**若外层消息体缺失 field `1` 即 `c`，直接丢弃不派发**）并以 `(requestId: 0, msgCode, FrameKind.Push, cSpan)` **汇入同一条 10 步统一管线**，出站写出 `packet.Payload` 前拼 Protobuf Wire 头（**最多 12 字节**，对 `> 2 MB` 载荷如 `SpmSave`/`ContinueWar`，写缓冲按 **16 字节**预留防越界）。由此老客户端在整个 **M1a–M8**（含已迁移域与广播）均零故障运行，全量切稳后改为发旧格式 `MsgCommonServerDisconnect` 提示刷新并优雅关连，**M9 仅删这 ~30 行适配即可收口**。
  - **回滚约束（RFC 6455）**：客户端发 `new WebSocket(url, "tw.v2")` 后若服务端未回显该头，浏览器会直接断开握手——因此支持**服务端先发、客户端后发及随时回滚客户端**，不支持客户端已发 `tw.v2` 时单边把服务端回退至 M0。
- **为何彻底取消自定义 WS 帧内压缩与缓冲池引用计数，且私有大快照与 6 个实时/组合接口留守 Kestrel WS**：
  - 7 个真正适合 CDN/HTTP 缓存的公开域（地图、录像、统计、4 类纯榜单、Campaign/Rlw 地图）统一卸载至 HTTP/2 `/api/public/*`，由浏览器 C++ 线程**离主线程**完成 `br`/`gzip` 解压且原生支持 `AbortSignal` `RST_STREAM`；而 `AutoTourney` 4 接口、`MapTag` 与 `users/public-info-batch` 因强实时 WS 推送、无版本戳或组合爆炸留守 WS（见 4.4.2）。
  - 11 个私有读（`MmGetReviewingMaps`、`ContinueWar`、`WatchContinueWar`、`SyncWar`、`HalfwayReplay`、`SpmSave`、`SpmSaveArray`、`SpmGetReplayData`、`MeMapData`、`MeMapDataArray`、`RlwSave`）全部为 `no-store` 1:1 单播（零 CDN 缓存收益、零跨连接共享），根本不需要 `PooledPacket` 或引用计数；留守 WS 复用既有会话鉴权/权限/限流/错误码，`SpmSave` 在库内本就存压缩字节（`CompressedWarData`），`> 4 KB` 帧仅在单读者 `SendLoopAsync` 局部 `ArrayPool<byte>.Shared.Rent` → 拼头写出 → `try/finally Return`（零 LOH、零跨线程引用计数）。
  - 若实测私有大快照下行带宽成为瓶颈，直接开启 Kestrel 原生 RFC 7692 `permessage-deflate`（`WebSocketAcceptContext { DangerousEnableCompression = true, DisableServerContextTakeover = true }`）并按帧设置 `WebSocketMessageFlags.DisableCompression`：**对 `< 4 KB` 小帧与含敏感凭据帧（`MsgUserLogin`、`MsgUserSilentLogin`、`MsgUserRegister`、`MsgUserSetPassword`、`MsgUserResetPasswordWithEmail`、`MsgUserCompleteAccount`）强制禁用压缩（防 CRIME/BREACH 且零 CPU 开销），仅对 `>= 4 KB` 非敏感快照开启压缩**，同样由浏览器 C++ 线程离主线程解压。
- **帧长守卫**：`isV2 == true`（及客户端）收到 `< 8` 字节二进制帧直接丢弃（记 Debug/Warn，不抛异常）；M1a–M8 `isV2 == false` 的旧 v1 帧（如空/默认 `C` 的 `MsgCommonHeartbeat`、`MsgCommonLatestConfigVersion`、`MsgUserLogout`）线缆总长仅 **4–5 字节**，必须先判断 `isV2` 再按 **`span.Length < 2`** 放行给 Wire-Level v1 解包器，**严禁在分流前统一用 `< 8` 拦截导致 v1 握手后首包全丢**。

### 3.2 `CommonProto.proto` 与 `ProtoGenerator/index.ts` 改动（M1a）

文件：`../TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`（edition `2024`，**禁整文件读**；`reserved` 仅允许数字）。保持 `NetMessage.MessageContainer` 原样仅作 `msgCode` 注册表，共 **4 处精准改动**：
1. **`NetMessage.MsgUserGetPublicInfoArray.S`（约 L4686–4689）**：新增 `repeated User.UserPublicInfo userPublicInfoArray = 3;`。
2. **退役死协议 `MsgGmDeleteSpmAllScoreAndReplay`（L4302、L7739–7749）**：`487` 改为 `reserved 487;` 并删除 message 定义；前端同步删除 `UserGameManagementPanel._btnDeleteAllSpmRank`（L74）、`GmProxy` 与 `Mapping.ts` 对应项（后端 `NetRequestLimiter.cs` 死项随 M1a 清理该条，整文件于 M9 删）。
3. **`Map.NormalMapBriefData`（约 L860–875）**：新增无 `[default = false]` 的 `bool hasMrwFogRule = 12;` 与 `bool hasMrwNonFogRule = 13;`（借 edition `2024` 显式存在性识别旧 IDB 缓存，消除冷缓存排位筛选 `RawData` 风暴）。
4. **`NetMessage.MsgCommonError.S`（约 L4409–4415）**：新增无默认值的 `uint32 retryAfterMs = 2;`。

> **M9 Proto 收口（退役 18 个已迁 HTTP/2 `/api/public/*` 的纯只读 WS 请求端）**：
> - **12 个复用 `.S` 的消息**（`MsgNormalMapGetAllEnabledBriefDataVersions`、`MsgNormalMapGetBriefData`、`MsgNormalMapGetBriefDataArray`、`MsgCommonGetRankList`、`MsgLbSpmOverallGetTopDataArray`、`MsgCampaignGetCampaignLeaderboard`、`MsgCampaignGetCampaignMapLeaderboard`、`MsgRlwGetLeaderboard`、`MsgReplayGetAllInfoVersions`、`MsgReplayGetReplayInfo`、`MsgReplayGetReplayInfoArray`、`MsgCommonGetCoStatistics`）：删除 `message C` 并将 `C c = 1;` 改为 `reserved 1;`（保留 `S s = 2;` 供 HTTP/2 直出与 `LegacyEventSink` 复用，`ProtoGenerator` 自动将其移出 `NetEndpoints.AllRequestMsgCodes` 与前端 `NetRequestMap`）。
> - **6 个裸字节返回消息**（`123 MsgReplayGetData`、`404 MsgMapGetRawData`、`524 MsgCampaignGetMapRawDataArray`、`525 MsgCampaignGetMapRawData`、`564 MsgRlwGetMapRawDataArray`、`565 MsgRlwGetMapRawData`，实查零旧 UI 通知订阅方）：在 `MessageContainer` 改为 `reserved`、删除 message 定义并同步清理 `Notifications_Mapping` 条目。

扩展 `../TinyWarsExternals/utils/ProtoGenerator/index.ts`（**须先 `tsc -p tsconfig.json` 重编 `index.js` 再跑 `publish.bat`**）：
1. **前端 `ViteClientSchemaGenerator` 跳过死外壳 + `generateFilesForNetProtocolMap()`**：
   - 跳过并清理 `MessageContainer.ts` 与 292 个外层 `Msg*.ts`（约 1.9 MB），仅保留 `MsgXxx/C.ts`、`MsgXxx/S.ts`。
   - 生成扁平 `../../../TinyWarsClientInVite/src/networks/NetProtocolMap.ts`（零 `../internal.ts` 导入；于 `src/internal.ts` 导出为 `Networks_NetProtocolMap`，位于 `Networks_Manager` 之前）：
     - `NetRequestMap`（剔除 10 个无 `C` 纯推送）、`NetResponseMap`、`DecodedNetResponse`（`sData` 恒非空）；
     - 严格区分空请求与有参请求：`EmptyRequestMsgName`、`NonEmptyRequestMsgName` 与运行时 `EMPTY_REQUEST_MSG_SET` / `isEmptyRequestMsg(msgName)`；
     - `encodeRequestPayload`（兼容 `C` 实例与 `CJson`）与 `decodeResponsePayload(msgCode, body)`；
     - 零分配通用 `getResponseErrorCode(sData)`：`(sData as { getErrorCode?: () => number | null | undefined }).getErrorCode?.() ?? 0`。
2. **M1a–M8 保留服务端 `MessageContainerAccessor.cs`，延迟至 M9 跳过并清理**（实码含 **150 处活跃调用**，覆盖 M6 才迁的 34 个战局执行器、`GrainNormalMapManager` 与未迁 `Nmh*.cs`，M1a 删除会直接阻断编译）。
3. **服务端 `generateFilesForServerNetEndpoints()`** -> `../../../TinyWarsGameServerCs/Twgs.Common/src/Proto/NetEndpoints.Generated.cs`：
   - 生成 `public enum NetMsgCode : ushort`（292 个消息号常量）；
   - 生成强类型端点描述符 `public readonly record struct NetEndpoint<TC, TS>(ushort MsgCode, MessageParser<TC> Parser) where TC : IMessage<TC> where TS : IMessage<TS>;`；
   - 生成 `public static class NetMsgCodeOf<TS>`（内部由生成的 `FrozenDictionary<Type, ushort>` 对每个 `TS` 仅首次静态初始化一次、随后由 JIT 固化为静态只读字段，零反射、零 `[ModuleInitializer]`）及 `s.toRpcResult(...)`，供 `RpcResult.Ok`/`FromPreEncoded`/`WithPushes` 在构造期直接注入 `MsgCode` 生成不可变 `NetPacket`；
   - 生成 `public static class NetEndpoints`，为每个带 `C` 的请求消息生成 1 行静态字段（如 `public static readonly NetEndpoint<MsgUserSetNickname.Types.C, MsgUserSetNickname.Types.S> MsgUserSetNickname = new(28, MsgUserSetNickname.Types.C.Parser);`）；
   - 生成 `public static readonly ImmutableArray<ushort> AllRequestMsgCodes`（供启动期/单测校验 100% 协议覆盖）；
   - 生成 `s.toNetPacket()`（将 `MsgXxx.Types.S` 编码封装为 `NetPacket`）以及 **M1a–M8 过渡期 `MessageContainer.createNetPacket()` 重定向实现**（保留 `Twgs.Common/src/proto/Utils.cs` 中的既有扩展方法名并标 `[Obsolete]`，内部根据非空 `MsgXxx` 字段提取 `(msgCode, innerS.ToByteArray())` 构造 `NetPacket`，使全仓既有 `createNetPacket()` 调用点**零改动、无需临时批量改名脚本**编译通过，**M9 随 `MessageContainerAccessor.cs` 一并删除**）。
   - **不再生成** `TypedPacket<TS>`、`toTypedPacket()`、`NetResponseMeta<TS>`、`[ModuleInitializer]` 或 `NetProtocolMeta`——编译期类型安全直接由 C# `NetEndpoint<TC, TS>` + `RpcContext<TS>` 泛型推导保证（零编译器插件、零运行时反射）。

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

**推进策略**：`M0` 迁 Kestrel、修 `Program.cs` 注册顺序 / `_queuedBytes` 背压 / 固定 WS 写超时 / 空闲超时边界 / `Timer.cs` UTC 并建 `Twgs.Tests`（**可独立上线**） → `M1a` 经 `Sec-WebSocket-Protocol: tw.v2` 协商切 8B 帧头（`NetClientConnection` 边界保留 ~30 行 Wire-Level v1 适配，彻底清除 `tw.v2` 线缆 `MessageContainer`）+ `NetEndpoints` / `RpcContext<TS>` 静态注册 + `NmhPublics` 10 行 fallback（**280 个 `Nmh*.cs` 零改动**）+ 单一 `NetPacket` / 构造期编码 `RpcResult<TS>` + 100% Turn 锁内 `RpcReplyGrainCallFilter` + **Kestrel HTTP/2 `/api/public/*` 通用中间件底座**（`UseCors()` 置于 `UseRateLimiter()` 之前、`AllowAnyOrigin()` + `.WithExposedHeaders("Retry-After")` 零 `Vary: Origin`、`UseForwardedHeaders` 可信 `KnownNetworks` 写 `RemoteIpAddress`、`AddResponseCompression` 追加 `"application/x-protobuf"` 且 `UseWebSockets()` 置于其前）+ Silo 集成验证 → `M2–M8` 按域**一次性**重写为终态纯返回 Grain 与 `*Handlers.cs` 并同步开放该域 `/api/public/*` 端点、删该域 `Nmh*.cs` / `NmhPublics` 分支 / `NetRequestLimiter` 条目（其中已完全迁至 `/api/public/*` 的 18 个纯只读 WS 请求端暂留 `NmhPublics` fallback 兼容 v1 客户端，仅 M2 `NmhNormalMapGetBriefData*` 转调 `GrainNormalMapManager`；每个 Grain 全程只改 1 次，上线即有真实流量闭环） → `M9` 开 `StrictRequireRequestId`、退役 18 个 HTTP 已覆盖纯只读 WS 请求端（终态 `262` 条 WS RPC 100% 覆盖）并删空壳退场过渡层（含 ~30 行 Wire-Level v1 适配）。

### 4.1 单一不可变 `NetPacket`、构造期编码 `RpcResult<TS>`、`RpcContext<TS>` 与 100% `RpcReplyGrainCallFilter`

1. **`Twgs.Common/src/Net/NetPacket.cs`**：
   ```csharp
   using System.Collections.Immutable;
   using Google.Protobuf;
   using Orleans;
   using Orleans.Concurrency;

   namespace Twgs.Common.Net;

   /// <summary>
   /// 唯一不可变原始 Protobuf 载荷包（RPC 回包、Push、广播、12 个缓存 Grain 共享复用）。
   /// 单一规范格式（MsgXxx.Types.S 原始字节，无自定义帧内压缩标记），同时供 HTTP/2 直出与 WS 写出。
   /// 私有大快照均为 1:1 单播，彻底消除 PooledPacket 与跨线程引用计数。
   /// </summary>
   [Immutable]
   [GenerateSerializer]
   public readonly record struct NetPacket(
       [property: Id(0)] ushort               MsgCode,
       [property: Id(1)] ReadOnlyMemory<byte> Payload
   ) {
       public bool isEmpty => this.MsgCode == 0;
   }

   /// <summary>非泛型显式 RPC 回包目标（仅由 RpcContext&lt;TS&gt;.dispatchAsync 经 RequestContext 传递，绝不进入 Grain 方法签名）。</summary>
   [Immutable]
   [GenerateSerializer]
   public readonly record struct RpcReplyTarget(
       [property: Id(0)] string ConnectionId,
       [property: Id(1)] uint   RequestId,
       [property: Id(2)] ushort ExpectedMsgCode,
       [property: Id(3)] long   DispatchSeq = 0 // 永久单调序号：供 NetService._pendingEmitDispatches 对全部请求（含 reqId > 0 与过渡 reqId == 0）原子认领唯一发包权，与连接存活解耦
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

   /// <summary>供 RpcReplyGrainCallFilter 与 Step 10 共享 emitRpcResult 统一有序发包的非泛型接口（零委托、携带不可变 NetPacket 供校验 MsgCode 防跨 Schema 错包）。</summary>
   public interface IRpcEmitResult {
       NetPacket                       Packet              { get; }
       bool                            IsSuccess           { get; }
       int?                            SyncOtherTabsUserId { get; }
       ImmutableArray<PushInstruction> Pushes              { get; }
       bool                            IsAlreadyReplied    { get; }
   }

   /// <summary>
   /// 全部 Grain RPC 方法与 *Handlers.cs 的唯一统一返回类型（[Immutable] [GenerateSerializer]，零委托、零反射）。
   /// TS 仅作编译期幽灵泛型约束（与 NetEndpoint&lt;TC, TS&gt; / RpcContext&lt;TS&gt; 锁死类型）；
   /// 构造期（100% 位于 Grain Turn 锁内）即同步编码为不可变 NetPacket（MsgCode + Payload，仅 +2 字节），
   /// 既封死非 Filter 调用方的跨线程可变引用泄漏，也供 Filter 校验 MsgCode 防跨 Schema 错包。
   /// </summary>
   [Immutable]
   [GenerateSerializer]
   public sealed class RpcResult<TS> : IRpcEmitResult where TS : class, IMessage<TS> {
       public static RpcResult<TS> AlreadyReplied { get; } = new(default, isSuccess: true, isAlreadyReplied: true);

       [Id(0)] public NetPacket                        Packet              { get; init; }
       [Id(1)] public bool                             IsSuccess           { get; init; }
       [Id(2)] public int?                             SyncOtherTabsUserId { get; init; }
       [Id(3)] public ImmutableArray<PushInstruction>  Pushes              { get; init; }
       [Id(4)] public bool                             IsAlreadyReplied    { get; init; }

       [SerializationConstructor]
       public RpcResult(
           NetPacket                       packet,
           bool                            isSuccess,
           int?                            syncOtherTabsUserId = null,
           ImmutableArray<PushInstruction> pushes              = default,
           bool                            isAlreadyReplied    = false
       ) {
           this.Packet              = packet;
           this.IsSuccess           = isSuccess;
           this.SyncOtherTabsUserId = isSuccess ? syncOtherTabsUserId : null;
           this.Pushes              = isSuccess ? pushes : default;
           this.IsAlreadyReplied    = isAlreadyReplied;
       }
   }

   /// <summary>RpcResult&lt;TS&gt; 工厂方法（覆盖全部 3 类 Grain 用法；MsgCode 由 ProtoGenerator 生成的 NetMsgCodeOf&lt;TS&gt; 零反射注入）。</summary>
   public static class RpcResult {
       /// <summary>① 非缓存读与单目标命令（~75%）：Grain Turn 内同步编码为不可变 NetPacket，零跨线程对象共享。</summary>
       public static RpcResult<TS> Ok<TS>(TS response) where TS : class, IMessage<TS>
           => new(new NetPacket(NetMsgCodeOf<TS>.Value, response.ToByteArray()), isSuccess: true);

       /// <summary>② 12 个缓存 Grain：直传已缓存的规范 MsgXxx.S 原始字节（或已有 NetPacket），零重编码。</summary>
       public static RpcResult<TS> FromPreEncoded<TS>(ReadOnlyMemory<byte> rawPayload) where TS : class, IMessage<TS>
           => new(new NetPacket(NetMsgCodeOf<TS>.Value, rawPayload), isSuccess: true);

       public static RpcResult<TS> FromPreEncoded<TS>(NetPacket packet) where TS : class, IMessage<TS>
           => new(packet, isSuccess: true);

       /// <summary>③ 多标签页同步写与多人/严格序写（~20%，~55 个）：Turn 内编码后由 Filter 保证 reply → syncOtherTabs → pushes 严格有序。</summary>
       public static RpcResult<TS> WithPushes<TS>(
           TS                              response,
           bool                            isSuccess,
           int?                            syncOtherTabsUserId = null,
           ImmutableArray<PushInstruction> pushes              = default
       ) where TS : class, IMessage<TS>
           => new(new NetPacket(NetMsgCodeOf<TS>.Value, response.ToByteArray()), isSuccess, syncOtherTabsUserId, pushes);
   }
   ```
   - **构造期编码与 `Immutable<T>` 边界**：`RpcResult.Ok` 与 `RpcResult.WithPushes` 直接在 Grain 方法体 `return` 时（100% 处于 Grain Turn 锁内）完成单次 `response.ToByteArray()`——**与在 Filter 中编码执行的是同一次序列化，零额外开销**，且带来 3 项实质收益：① 彻底封死非 Filter 调用方（HTTP 端点、另一 Grain、单测）直接读取 `RpcResult.Response` 导致的活可变 Protobuf 引用泄漏（如 [GrainRlwUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/RogueLike/GrainRlwUser.cs#L91-L103) 直挂 `this._rlwWorldSave`、[GrainNormalMap.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/NormalMaps/GrainNormalMap.cs#L770-L778) 直挂内部可变子字段）；② Grain 内部组合复用（如 [GrainAutoTourney.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/AutoTourneys/GrainAutoTourney.cs#L718-L768) 调 `exeAtGetRegistrationInfo`、[GrainUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L1081-L1083) 调 `exeUserGetPublicInfo`）可直接将 **`res.Packet`** 拼入 `PushInstruction`，零重编码且无需手动重复填 `NetMsgCode`；③ 引入官方 `Microsoft.Orleans.Serialization.Protobuf 9.1.2`（`builder.Services.AddSerializer(sb => sb.AddProtobufSerializer())`）后仅需服务大入参 `Immutable<TC>`（如 `WoContainer`、`MsgMcrCreateRoom.Types.C`、`SpmSave`/`MeMapData`/`RlwSave`），不再牵连 ~280 个出参 `MsgXxx.Types.S` 序列化注册。
   - **`RpcReplyGrainCallFilter : IIncomingGrainCallFilter`（统一承接 100% Grain RPC，单一分支、零反射、`MsgCode` 运行时双保险）**：
     ```csharp
     public sealed class RpcReplyGrainCallFilter(INetService netService, ILogger<RpcReplyGrainCallFilter> logger) : IIncomingGrainCallFilter {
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

             if (context.Result is IRpcEmitResult emit && !emit.IsAlreadyReplied) {
                 if (emit.Packet.MsgCode != target.ExpectedMsgCode) {
                     logger.LogError(
                         "RpcReplyGrainCallFilter MsgCode mismatch: expected={Expected}, actual={Actual}, reqId={RequestId}, conn={ConnectionId}",
                         target.ExpectedMsgCode, emit.Packet.MsgCode, target.RequestId, target.ConnectionId
                     );
                     return; // 绝不发出跨 Schema 错包，由 Step 10 兜底回 0002
                 }
                 // 与 Step 10 共享同一原子去重发包入口，保证 reply -> syncOtherTabs -> pushes 严格在 Turn 锁内执行
                 netService.emitRpcResult(target, emit);
             }
         }
     }
     ```
     > **关键约束**：若 `context.Invoke()` 抛异常，Filter 直接冒泡，不发出任何包，由 Handler 兜底回 `0001`。`RpcContext<TS>.dispatchAsync(() => grain.exeXxx(...))` **仅允许包裹单次目标 Grain 调用**（前置校验与早退分支须先于 `dispatchAsync` 直接 `return RpcResult.Ok(err)`）；即使在 lambda 内提前返回了 `RpcResult<TS>`，Step 10 仍会经共享的 `emitRpcResult` 补发一次，彻底消除漏回包成 `0002` 的陷阱；若误在 lambda 内调用了返回 `RpcResult<TOther>` 的辅助 Grain，Filter 的 `emit.Packet.MsgCode == target.ExpectedMsgCode` 校验也能 100% 拦截跨 Schema 静默错包。当单测直接调 Grain（`target == null`）时，Filter 完全透明。

2. **`Twgs.MainServer/src/Net/RpcContext.cs`（泛型 `RpcContext<TS>`，真编译期锁死 `TS`）**：
   - 封装 `INetService`、`IClusterClient`、`RpcReplyTarget Target`、`ConnectionId`、`RequestId`、可空 `int? RequesterUserId`。
   - **唯一 Grain 派发入口 `dispatchAsync`**（编译期拒绝 `Task`、`Task<bool>` 或错误 `TS`，并透传返回 `RpcResult<TS>`，不会在调用前置校验 Grain 如 `checkHasMap` 时误污染上下文）：
     ```csharp
     public sealed class RpcContext<TS> where TS : class, IMessage<TS> {
         public INetService    NetService      { get; }
         public IClusterClient ClusterClient   { get; }
         public RpcReplyTarget Target          { get; }
         public string         ConnectionId    => this.Target.ConnectionId;
         public uint           RequestId       => this.Target.RequestId;
         public int?           RequesterUserId { get; }

         public async Task<RpcResult<TS>> dispatchAsync(Func<Task<RpcResult<TS>>> invokeGrain) {
             RequestContext.Set(RpcReplyGrainCallFilter.ReplyTargetKey, this.Target);
             try {
                 return await invokeGrain();
             } finally {
                 RequestContext.Remove(RpcReplyGrainCallFilter.ReplyTargetKey);
             }
         }

         /// <summary>
         /// 仅供极少数“必须先回包、再发起多条异步初始化推送”的编排（如 MsgUserLogin / MsgUserSilentLogin）使用：
         /// 立即发出响应并返回 RpcResult&lt;TS&gt;.AlreadyReplied，避免 Step 10 重复发送。
         /// 常规非 Grain 处理器与参数校验早退分支一律直接 return RpcResult.Ok(...) / FromPreEncoded&lt;TS&gt;(...)。
         /// </summary>
         public RpcResult<TS> replyNow(TS response) {
             _ = this.NetService.replyNow(this.Target, new NetPacket(this.Target.ExpectedMsgCode, response.ToByteArray()));
             return RpcResult<TS>.AlreadyReplied;
         }
     }
     ```
   - **登录例外（不经 `dispatchAsync` 广播）**：`UserHandlers` 直接 `await grain.exeUserLogin(...)` 拿回结果对象（含 `UserSelfInfo`），先 `var ret = ctx.replyNow(s);`，再发 9 条登录初始化推送（仅非 `isAutoRelogin` 发全量初始化推送），最后 `return ret;`。

3. **正交 `INetService`（M1a 引入，过渡期保留旧 `send(...)`，M9 删除）**：
   - **Push-only**（恒发 `requestId = 0, FrameKind.Push`）：`push(in ConnectionIdType, NetPacket)`、`push(int userId, NetPacket, excludeConnectionId?)`、`push(in IEnumerable<int>, NetPacket, excludeConnectionId?)`、`pushBroadcast(NetPacket, bool usersOnly, excludeConnectionId?)` 及泛型 **`pushAsync<TS>(..., Task<RpcResult<TS>>, ILogger)`**（`UserHandlers` 登录 9 推可直接包裹已迁移纯返回 Grain 调用，M2 率先接入 `GrainNormalMapManager`，M3/M5 随各域迁移接入；保留 `Task<NetPacket>` 重载供过渡期/未迁移场景）。
   - **显式有序 Reply 与共享发包入口**：
     - `bool emitRpcResult(in RpcReplyTarget target, IRpcEmitResult emit)`（Filter 与 Step 10 共用，**将唯一发包权认领与发起连接存活彻底解耦**）：
       1. 先校验 `!emit.IsAlreadyReplied` 且 `emit.Packet.MsgCode == target.ExpectedMsgCode`；
       2. 通过 **`_pendingEmitDispatches.TryRemove(target.DispatchSeq, out _)`** 原子认领本次派发的唯一发包权（若为 `false` 直接返回 `false`，数学上保证 Filter 与 Step 10 绝不双发/双推）；
       3. 尽最大努力向发起连接执行 `reply(target, emit.Packet)`（`target.RequestId > 0` 且连接仍存活时 `tryMarkReplied` 并以 `FrameKind.Response` 入队；`target.RequestId == 0` 过渡期直接以 `FrameKind.Push` 入队）——**若发起连接已断开导致 `reply` 跳过，绝不中断后续推送**（避免玩家在 DB 落库期间断线导致对手棋盘/房间/其他标签页永久失步）；
       4. 无条件继续执行 `emit.IsSuccess ? syncOtherTabs`（排除 `target.ConnectionId`）→ `emit.IsSuccess ? pushes`（每条按 `ExcludeRequesterConnection` 排除 `target.ConnectionId`）。
     - `bool replyNow(in RpcReplyTarget target, NetPacket packet)`（仅早发编排如 Login 使用）：先原子认领 `_pendingEmitDispatches.TryRemove(target.DispatchSeq, out _)`，再调用 `reply(target, packet)`。
     - `bool reply(in RpcReplyTarget target, NetPacket packet)`：先做 `O(1)` 校验 `packet.MsgCode == target.ExpectedMsgCode`；`target.RequestId > 0` 时原子调 `connection.tryMarkReplied(target.RequestId)` 后以 `FrameKind.Response` 入队 `_sendChannel`（已回包或已关连静默返 `false`）；`target.RequestId == 0`（M1–M8 旧 `send()` 与 v1 客户端过渡路径）跳过 `tryMarkReplied(0)` 并以 `FrameKind.Push` 入队 `_sendChannel`（`DispatchSeq` 认领已统一覆盖全部请求，M9 仅删 `requestId == 0` 过渡分支而保留 `DispatchSeq`）。

### 4.2 终态统一 `Task<RpcResult<TS>>` Grain 契约与 34 个战局执行器

全部 280 个处理器与 37 个 Grain 终态彻底脱钩 `connectionId`、`RpcReplyTarget` 与 `INetService` **RPC 回包耦合**（`GrainUser` 仅保留 `tryAddUserConnection`/`kickConnections` 等会话生命周期方法；**服务端主动广播/定时/后台推送**如 `GrainNormalMapManager` 版本/标签广播、`GrainReplayManager` 版本广播、`GrainCampaign`/`GrainRlwCampaign` 时间戳广播、`GrainMpwWar` 后台自动行动与终局广播继续使用 `INetService.push` / `pushBroadcast`）。全部 Grain RPC 统一返回单一泛型 **`Task<RpcResult<TS>>`**（构造期已编码为不可变 `NetPacket`），按 3 种工厂方法区分场景：

- **① 非缓存读与单目标命令（~75%）**：返回 `RpcResult.Ok(s)`（Grain Turn 内即编码为不可变 `Payload`，无跨线程对象共享）；Handler 调 `await ctx.dispatchAsync(() => grain.exeXxx(...))`，由 `RpcReplyGrainCallFilter` 在 Turn 锁内零重编码直接 `reply`（100% 消除 `burst=2` 乱序）。
- **② 12 个缓存 Grain（18 处缓存，单份规范 `MsgXxx.S` 原始 Protobuf `ReadOnlyMemory<byte>`）**：Grain 内部仅维护一份原始 `MsgXxx.S` 字节（同时供 HTTP/2 `/api/public/*` 零拷贝直出）；WS 读接口返回 `RpcResult.FromPreEncoded<TS>(rawBytes)`，Handler 调 `return await ctx.dispatchAsync(...)` 由 Filter 在 Turn 内直接发出。
- **③ 多标签页同步写与多人/严格序写（~20%，~55 个，含原 `[SyncOtherTabs]`、房间、聊天、`GrainAutoTourney`、`GrainMpwWar`）**：返回 `RpcResult.WithPushes(s, isSuccess, syncOtherTabsUserId, pushes)`；Handler 调 `return await ctx.dispatchAsync(() => grain.exeXxx(...))`，由 `RpcReplyGrainCallFilter` 在 **Grain Turn 锁内**经 `netService.emitRpcResult` 原子完成 `reply` → `(IsSuccess ? syncOtherTabs)` → `pushes`。
  - **原 `[SyncOtherTabs]`（~25 个）**：如 `NmhUserSetNickname` 下沉为 `GrainUser.exeUserSetNickname(string nickname)` 返回 `Task<RpcResult<MsgUserSetNickname.Types.S>>`（成功传 `isSuccess: true, syncOtherTabsUserId: this._userId`，失败分支 `isSuccess: false`），Filter 集中断言 `IsSuccess` 后推其他标签页——**同端 `burst=2` 连点与跨标签页乱序概率数学上为 `0`**。

**34 个战局操作执行器（`Common.postProcessMpwWarOperation`，M6）**：
- `MessageCreator` 返回 `MsgMpwExecuteWarOperation.Types.S`；删除 `Executor.sendResponseForError`（错误直接返回带 `WarId` 的失败 `RpcResult.WithPushes<MsgMpwExecuteWarOperation.Types.S>(..., isSuccess: false)`，顺带修复 Bug #4）。
- `GrainMpwWar.exeMpwExecuteWarOperation(int requesterUserId, Immutable<WoContainer> actionContainer)` 返回 `Task<RpcResult<MsgMpwExecuteWarOperation.Types.S>>`（彻底去掉 `string connectionId`！）。
- `postProcessMpwWarOperation` 不再落库前直调 `netService.push`，返回 `(HalfwayActions, RequesterReply, PlayerPushes)`（`PlayerPushes` 使用 `ExcludeRequesterConnection: true` 排除发起连接，迷雾视角 `requesterReply` 即使离线也生成）。
- **非 RPC 自动行动须在落库后自行推送**：`GrainMpwWar._checkAndHandleAutoAction()`（[GrainMpwWar.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Wars/GrainMpwWar.cs#L1171-L1182)，覆盖 Bot、回合切换、Boot、战局事件等后台自动行动）同样走 `postProcessMpwWarOperation`；改为纯返回后，**必须在 `_checkAndStoreOperationData` + `_updateBriefInfoAndStoreWarData` 落库完成之后自行遍历 `PlayerPushes` 调用 `this._netService.push(...)`**（同时修复旧代码落库前推送的隐患），防止后台自动行动停止向玩家推送。
- **无需委托回调**：因为 `GrainMpwWar` 非 `[Reentrant]`，且 Filter 在 `await context.Invoke()` **之前**已移除 `RequestContext`，只需在 `exeMpwExecuteWarOperation` 的 `return RpcResult.WithPushes(...)` **之前**调用：
  ```csharp
  _ = this.AsReference<IGrainMpwWar>().checkAndHandleAutoActionRecursively();
  return RpcResult.WithPushes(requesterReply, isSuccess: true, pushes: playerPushes);
  ```
  该调用仅向自身 Grain 邮箱投递下一条消息，**绝不会在当前 Turn（含 Filter 完成 `reply` + 全部 `pushes`）退出之前开始执行**，严格保证 4 步因果顺序：1. Grain 内 MySQL 落库并投递后续自动行动 → 2. Filter 直发已编码 `reply(target, requesterReply)` → 3. Filter 遍历 `Pushes` 推其余标签页/玩家 → 4. Turn 退出后 Op N+1 才开始执行。

### 4.3 `NetEndpoints` 静态注册、`NmhPublics` 过渡 fallback 与 `NetClientConnection`

1. **`NetHandlerRegistry`（`Twgs.MainServer/src/Net/NetHandlerRegistry.cs`，零反射、零编译器插件）**：
   - 使用 `ProtoGenerator` 生成的 `NetEndpoints.MsgXxx`（`NetEndpoint<TC, TS>`）配合泛型 **`RpcContext<TS>`** 直接静态注册，C# 泛型推导在**编译期真封死** `msgCode`、`TC`、`TS` 错配（根除 Bug #5、Bug #7）及任何漏返、早退穿透与错返类型：
     ```csharp
     public static void Register(NetHandlerRegistry reg) {
         reg.Map(
             NetEndpoints.MsgUserSetNickname,
             HandleUserSetNickname, // Func<MsgUserSetNickname.Types.C, RpcContext<MsgUserSetNickname.Types.S>, Task<RpcResult<MsgUserSetNickname.Types.S>>>
             forbidGuest : true,
             rateLimit   : RateLimitTier.Default
         );
     }
     ```
   - `Map<TC, TS>(NetEndpoint<TC, TS> endpoint, Func<TC, RpcContext<TS>, Task<RpcResult<TS>>> handler, bool allowAnonymous = false, bool forbidGuest = false, RateLimitRule? rateLimit = null)` 在启动期校验：
     - 同一 `endpoint.MsgCode` 重复注册 → 抛异常；
     - `allowAnonymous && forbidGuest` 互斥冲突 → 抛异常；
     - `rateLimit.maxBurst < 1`（退役历史 `1/5`、`1/100`） → 抛异常；
     - 封装为强类型 `HandlerEntry`（直接调用 `endpoint.Parser.ParseFrom(cSpan)` 与 `handler(c, ctx)`，**零反射、零装箱、零 `Delegate.CreateDelegate`**）。
   - `FreezeAndValidate(bool requireFullCoverage)` 生成不可变 `HandlerEntry?[]`（以 `ushort msgCode` 为索引，`O(1)` 零分配查表）；**M9 传 `true`** 强制校验 `NetEndpoints.AllRequestMsgCodes`（退役 18 个 HTTP 已覆盖只读请求后的 **`262`** 条 WS RPC）100% 覆盖（M1a–M8 另由 `Twgs.Tests` 单测断言 `migratedCodes ∪ fallbackCodes == AllRequestMsgCodes`）。
   - **默认策略**（`0` 为全局桶 `(50, 25)`；默认 `allowAnonymous = false`、`forbidGuest = false`、`rateLimit = RateLimitTier.Default`）：
     - `allowAnonymous: true`（8 个）：`MsgCommonHeartbeat`、`MsgCommonLatestConfigVersion`、`MsgUserLogin`、`MsgUserLogout`、`MsgUserRegister`、`MsgUserRequestPasswordVerificationCode`、`MsgUserResetPasswordWithEmail`、`MsgUserSilentLogin`；
     - `RateLimitTier`：`Default = (2, 1)`、`HighFreqRead = (20, 10)`、`BatchRead = (20, 10)`、`SlowWrite = (1, 1/4)`、`Cooldown30s = (1, 1/30)`、`Cooldown200s = (1, 1/200)`，保留自定义 `RateLimitRule(maxBurst, recoveryPerSec)`；**`MsgCommonHeartbeat` 须显式配 `new RateLimitRule(maxBurst: 3, recoveryPerSec: 1)`**（退役历史 `1/5, 1` 的 `burst = 1`，防止定时/`visible`/`online` 单飞探活叠加触发 `0000`）。
   - **M1a–M8 零二次重写过渡机制**：
     - **M1a 不改动 280 个旧 `Nmh*.cs` 文件**！仅对 `NmhPublics.cs`（346 行）做一次性简单替换：把 `handle(..., MessageContainer msg)` 改为 `handle(..., ushort msgCode, ReadOnlySpan<byte> cSpan)`，内用 `switch (msgCode)` 直接 `MsgXxx.Types.C.Parser.ParseFrom(cSpan).handle(...)`。
     - Step 6 查 `NetHandlerRegistry.TryGet(msgCode)` 未命中时，先查全局桶（`0001`）后直接 fallback 至 `NmhPublics.handle(...)`（~10 行代码，保持旧 `NetRequestLimiter` 与旧行为零变化）。
     - **M2–M8** 每迁一个域，**直接把该域 `Nmh*.cs` 一次性重写为终态纯返回 `*Handlers.cs`** 并调用 `reg.Map(...)`，当场删除该域旧 `Nmh*.cs`、`NmhPublics.cs` 对应 `case` 及 `NetRequestLimiter.cs` 中该域条目；**已完全迁至 HTTP/2 `/api/public/*` 的 18 个纯只读 WS 请求端**在 M2–M8 暂留 `NmhPublics` fallback 兼容 v1 客户端（不重复重写进 `*Handlers.cs`；仅 M2 的 `NmhNormalMapGetBriefData*` 改调 `GrainNormalMapManager`）；**M9** 退役这 18 个 WS 入口并删除空壳 `NmhPublics.cs` 与 `NetRequestLimiter.cs`。

2. **`NetClientConnection`（`Twgs.MainServer/src/Net/NetClientConnection.cs`，原生 `WebSocket`）**：
   - 直持 `WebSocket`、`bool isV2`（Handshake 是否协商出 `tw.v2`）、`connectionId`（`Guid.NewGuid().ToString("N")`）、`ipAddress`（`RemoteIpAddress?.ToString() ?? ""`）。
   - **M1a–M8 传输边界 ~30 行 Wire-Level v1 编解码适配（仅 `isV2 == false`，M9 删除）**：依赖 `CommonProto.proto` 全部 292 个 `MsgXxx` 100% 满足 `C c = 1; S s = 2;`（0 例外），无分配、零 `MessageContainer` 对象、不区分已迁移/未迁移域：
     - **v1 入站（~15 行）**：`CodedInputStream` 读外层字段号得 `msgCode = tag >> 3`、再读内层 field `1` 切片得 `cSpan`（**空/默认 `C` 的 v1 帧仅 4–5 字节，须按 `span.Length < 2` 放行，绝不可提前被 `isV2` 的 `< 8`  guard 丢弃**；**若外层消息体缺失 field `1`，直接丢弃不派发，严禁当成空 `C` 解析**），直接以 `(requestId: 0, msgCode, FrameKind.Push, cSpan)` **汇入同一条 10 步统一管线**（兼容所有已迁移 `*Handlers.cs` 与未迁移 `NmhPublics` fallback）；
     - **v1 出站（~15 行）**：`SendLoopAsync` 写出 `packet.Payload` 前拼 Protobuf Wire 头（`(msgCode << 3) | 2` + varint 长度 + `0x12` + varint 长度；**最大 12 字节，对 `> 2 MB` 载荷如 `SpmSave`/`ContinueWar`，写缓冲按 16 字节预留防越界**），与 `isV2 == true` 共享同一份不可变 `NetPacket` 与所有广播。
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
   - **严格 FIFO `BoundedChannel(512)` + 精确 16 MB 字节预算 + 固定 `15s` 写超时 + 无引用计数发送泵**：
     - **双重背压契约**：除了 `BoundedChannel` 条数上限 `512`（`SingleReader = true, SingleWriter = false`）外，用 **`long _queuedBytes`** 经 `Interlocked.Add` / 扣减实时追踪单连接在途**精确**总字节数（`8 + packet.Payload.Length`，上限 **`MaxQueuedBytes = 16 * 1024 * 1024`**）；入队前先累加，若 `_queuedBytes > MaxQueuedBytes` 或 `TryWrite == false`，立即回滚 `_queuedBytes` 并 `abort()` 踢掉慢/僵尸连接，彻底杜绝 512 条大包打爆 VPS 内存。
     - **固定 `15s` WS 写超时**：单次 `ws.SendAsync` 使用固定 `15s` 超时 CTS（无需按包体动态缩放）。
     - **零跨线程 `IMessage`、零引用计数写出**：发送泵出队项仅含 `(uint RequestId, byte Flags, NetPacket Packet)`——`frameLen <= 4096` 时复用发送泵私有 `byte[4096]` scratch buffer 写帧头（`isV2` 写 8B 头，否则写最多 12B / 预留 16B 的 v1 Wire 头）+ `Payload` 单次 `SendAsync`；`frameLen > 4096`（如 `GrainMfrRoom` 静态信息与留守 WS 的私有大快照）仅在单读者 `SendLoopAsync` 局部 `ArrayPool<byte>.Shared.Rent(frameLen)` → 拼头写出 → `finally Return`（零 LOH、零跨线程引用计数），并扣减精确 `_queuedBytes`。若实测启用 Kestrel 原生 `permessage-deflate`，须对 `< 4 KB` 与敏感认证帧传 `WebSocketMessageFlags.DisableCompression`。
     - **四态 `_closeState`**：`Open(0) / GracefulDraining(1) / Aborted(2) / TransportClosed(3)` + `_closeInvoked` 单次守卫；`closeGracefully()` CAS → `TryComplete()` + `clearInFlightRequests()`，等泵排空（`1–2s` 超时则 `abort()`），`finally` 唯一调 `CloseOutputAsync` 后 **`_receiveCts.CancelAfter(500ms)`**（防 `RST` 吞维护广播）；`abort()` 立即取消双 CTS 并 `Abort()`。

### 4.4 `Program.cs` 现代托管、Kestrel HTTP/2 `/api/public/*`、单原子门控与永久 `Twgs.Tests`

1. **M0 范围（Kestrel WS 传输现代化，可独立先行上线）**：
   - `Twgs.MainServer.csproj` 移除 `TouchSocket`、`TouchSocket.Http`；`Program.cs` 切为 `WebApplication.CreateBuilder(args)` + `builder.Host.UseOrleans(...)` + `ShutdownTimeout = 10s`（对齐 `PM2_KILL_TIMEOUT`）+ `await app.RunAsync()`。
   - **`HostedService` 严格注册顺序与停机语义**：在 .NET 6–10 中，`WebApplicationBuilder.Build()` 会把 Kestrel（`GenericWebHostService`）**自动追加在所有用户 `IHostedService` 之后（最后启动，天然保证 DB 与 Silo 就绪后才开放端口与 `/health`）**；停服时则依靠 .NET 8+ `Host.StopAsync` **先完整执行所有 `IHostedLifecycleService.StoppingAsync`，再进入 `IHostedService.StopAsync` 阶段**——因此 `NetService` 的排空逻辑**必须留在 `StoppingAsync`，绝不可移到 `StopAsync`**。现状 `Program.cs` 还有 `ServerConfigurationManager`（`StartAsync` 初始化 `GcManager`、MySQL `StoreManager` 与数据迁移）与 `WarValidatorHostedService`，必须严格按以下顺序注册：
     1. `ServerConfigurationManager`（**必须在 `UseOrleans` 之前**，否则 Silo 启动即崩）；
     2. `builder.Host.UseOrleans(...)`；
     3. `NetService`（实现 `IHostedLifecycleService`）与 `WarValidatorHostedService`（均在 `UseOrleans` 之后）；
     4. `GenericWebHostService`（Kestrel，由 `WebApplicationBuilder.Build()` 自动追加在最后）。
   - **修复服务端 `Twgs.Common/src/Helpers/Timer.cs` 时间戳漂移**：`getCurrentTimestamp()` 改为直读 `(uint)DateTimeOffset.UtcNow.ToUnixTimeSeconds()`，取消 `System.Threading.Timer` 回调内累加 `++Timer._currentTimestamp`。
   - `appsettings.json` 含 `"ServerUrl": "wss://0.0.0.0:4001"`（Kestrel `UseUrls` 不接受 `wss://`）：解析端口并用 **`kestrel.ListenAnyIP(port, listenOpts => { listenOpts.Protocols = HttpProtocols.Http1AndHttp2; ... })`**，配置证书时用 `X509CertificateLoader.LoadPkcs12FromFile` 挂载。
     > **明文降级提示**：`HttpProtocols.Http1AndHttp2` 在明文端口（如本地 `DevelopmentA` 或 Nginx TLS 终止后明文反代至 `4001`）会自动协商回 **HTTP/1.1**；M2 部署验收时必须从浏览器 DevTools 确认客户端 → Cloudflare/Nginx 边缘实际走通 `h2` / `h3`。
   - `app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(20), KeepAliveTimeout = TimeSpan.FromSeconds(15) });`（**须置于 `app.UseResponseCompression()` 之前**）；`app.MapGet("/health", () => Results.Ok("ok"));`；WS 请求交 `netService.HandleWebSocketAsync(context)`（M1a 起检查 `context.WebSockets.WebSocketRequestedProtocols.Contains("tw.v2")`：包含则 `AcceptWebSocketAsync("tw.v2")` 置 `isV2 = true` 走 8B 帧头，缺失则在 M1a–M8 窗口置 `isV2 = false` 走 `NetClientConnection` ~30 行 Wire-Level v1 适配并汇入同一条 10 步管线；切稳后改为发送旧格式 `MsgCommonServerDisconnect` 提示刷新并优雅关连，M9 删除适配）。
   - **永久后端测试工程 `Twgs.Tests`（M0 创建并加入 `TinyWarsGameServerCs.sln`）**：长期承载 Kestrel 传输、HTTP/2 `/api/public/*` 端点、`tw.v2` 协商与 Wire-Level v1 适配、`ServerConfigurationManager` 先于 Silo 启动及 `StoppingAsync` 阶段 Kestrel/Silo 存活、单原子门控、`_queuedBytes` 背压、固定 `15s` WS 写超时、双桶限流（含 `MsgCommonHeartbeat` `maxBurst: 3`）、`NetHandlerRegistry` 覆盖与校验、真实单进程 Orleans Silo（`RpcContext<TS>` / 构造期编码 `RpcResult<TS>` & 100% `RpcReplyGrainCallFilter`）以及 7 处 Bug 回归测试。

2. **M1a 底座 + M2–M8 分域开放（Kestrel HTTP/2 `/api/public/*` 公开只读/大包通道）**：
   - **为何不再单独前置 `M0b`**：在 M1a 去掉 `MessageContainer` 之前，旧 WS 协议仍须发 `MessageContainer` 包装字节，7 个公开缓存域无法做到“单份原始缓存零重编码”，强行前置会导致同一批 Grain 改 3 遍（M0b 双缓存 → M1a 去外壳 → M2–M8 纯返回）。因此 **M1a 仅装好 HTTP/2 `/api/public/*` 通用中间件底座，各域端点随 M2–M8 垂直切片与该域 Grain 一次性同步上线**（每个 Grain 全程只改 1 次，上线即有真实流量）。
   - **为何明确不设 `/api/private/*` + `httpAccessToken`**：11 个私有读全部为 `no-store` 1:1 单播（零 CDN 收益、零跨连接共享），其中 `exeMpwCommonContinueWar`（触发 `checkAndHandleAutoActionRecursively()`）与 `exeMmGetReviewingMaps`（调用 `StoreForMapEditorData.autoReject()`）实码带写副作用，且 [NmhRlwGetUserSaveFullData.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/rogueLike/NmhRlwGetUserSaveFullData.cs#L36-L40) 等需独立 `forbidGuest`/`checkIsMapCommittee` 校验；同时浏览器 CORS preflight 缓存键含完整 URL（路径 + query string），独立子域下携带 `Authorization: Bearer` 会导致 `.SetPreflightMaxAge(24h)` 对 `/sync?executedActionsCount={n}` 等参数化请求失效、退化为 2 RTT。因此私有大快照统一留守 Kestrel WS，按需启用原生 RFC 7692 `permessage-deflate` + 逐帧 `DisableCompression`。
   - **`/api/public/*` 收敛边界（为何 6 个接口留守 WS）**：HTTP/2 `/api/public/*` 仅承接两类真正适合 CDN/HTTP 缓存的数据：**① 带 `?v=` 版本戳或不可变的大载荷/快照/分桶**（`NormalMap`、`Replay`、`CoStatistics`、`Campaign`/`Rlw` 地图原始数据）；**② 无实时 WS 推送的 4 类纯榜单**。以下 6 个接口明确**留守 WS**：
     - **`AutoTourney` 4 接口**（`phase`/`info`/`maps`/`bracket`）与 **`MapTag`**：包体很小、无 `?v=` 版本戳且依赖实时 WS 推送——若走 10–30s TTL CDN，切阶段/`MsgAtRegister` 返回 `0002` 刷新会命中过期缓存，慢返回的旧 CDN 响应甚至会覆盖先到的最新 WS 推送；
     - **`users/public-info-batch?ids=...`**：动态 20–100 个 `userId` 子集在 CDN 几乎 **0% 命中率**且改昵称/头像/勋章后有旧缓存风险；3.2 已给 `MsgUserGetPublicInfoArray.S` 新增 `userPublicInfoArray = 3`，直接走 WS 单次 SQL + 并发修复 Bug #1。
   - **部署与反代硬性要求（Cloudflare `tinywars.online` + 阿里云 `tiny-wars.com` 双域必配）**：
     - **Cloudflare Cache Rule（M2 上线前置必配）**：Cloudflare 默认只按静态文件扩展名缓存，无扩展名的 `/api/public/*` 即使返回 `Cache-Control: public, s-maxage=300` 或 `immutable` 也会一律返回 `CF-Cache-Status: DYNAMIC`（0% 命中、100% 回源）。必须配置 **Cache Rule：`URI Path starts with /api/public/` → `Eligible for cache` + 遵循源站 `Cache-Control`**，并在 M2 验收核验 `CF-Cache-Status: HIT`。
     - **静态 `AllowAnyOrigin()` + 暴露 `Retry-After`（禁用动态 `WithOrigins` 防 CORS 缓存投毒，`UseCors()` 必先于 `UseRateLimiter()`）**：现状 [Constants.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gameVersions/Constants.ts#L15-L23) 中前端 `classic.tinywars.online` 与服务端 `ws_legacy.tinywars.online` 不同源；`/api/public/*` 全程无认证、无 Cookie，**必须配置静态 `AllowAnyOrigin().WithExposedHeaders("Retry-After")`（输出 `Access-Control-Allow-Origin: *`，零 `Vary: Origin`）**——ASP.NET Core 动态 `WithOrigins(...)` 会输出 `Vary: Origin`，而 Cloudflare Free/Pro 默认忽略 `Vary: Origin`，会导致 `classic.tinywars.online`、`tiny-wars.com`、APK WebView 与 `localhost` 间跨源 CORS 缓存投毒报错；**同时 `Retry-After` 不在 CORS-safelisted 响应头列表中，不显式暴露会导致跨域 `fetch()` 读 `429 Retry-After` 恒为 `null`；且 `app.UseCors()` 必须注册在 `app.UseRateLimiter()` 之前，确保 `429`/`404`/`304` 均带 `Access-Control-Allow-Origin: *` 而不退化为 CORS `TypeError`**。纯 `GET` 简单请求本就零 `OPTIONS` 预检，无需配置 `SetPreflightMaxAge(24h)`（**前端 JS 亦绝不手动传 `If-None-Match`，交由浏览器 HTTP 缓存自动重验证以保持零预检**）；同时仍推荐通过 Cloudflare Origin Rules / Nginx 同源反代以与页面共享 HTTP/2 连接。
     - **源站压缩显式追加 `application/x-protobuf`**：ASP.NET Core `ResponseCompressionDefaults.MimeTypes` **不含 `application/x-protobuf`**，国内走阿里云 `tiny-wars.com`、回源未命中边缘与本地调试会明文无压缩传输（体积差 3–5 倍）。必须在 `AddResponseCompression`（Brotli/Gzip，`EnableForHttps = true`）中**显式追加 `"application/x-protobuf"` 至 `MimeTypes`**（且 `app.UseWebSockets()` 置于 `app.UseResponseCompression()` 之前）；边缘命中时仍优先使用 Cloudflare Brotli/Gzip。
     - **基于可信代理链的真实 IP 解析与 HTTP/2 双档限流（防伪造 `CF-Connecting-IP` 与冷启动自限 `429`）**：`appsettings.json` 生产证书为 Cloudflare Origin 证书，默认 `UseForwardedHeaders` 不校验 `CF-Connecting-IP`；若 `AddRateLimiter` 直接读取该头，直连源站或经 `tiny-wars.com` 访问的攻击者可伪造随机头绕过限流。必须配置 `ForwardedHeadersOptions` 限定可信 **`KnownNetworks`**（Cloudflare IPv4/IPv6 CIDR 与/或本机 Nginx 回环；Cloudflare 直连 Kestrel 时设 `ForwardedForHeaderName = "CF-Connecting-IP"`，经 Nginx 反代时由 Nginx 覆写 `X-Forwarded-For` 并设 `ForwardLimit = 1`），统一写入 **`HttpContext.Connection.RemoteIpAddress`**——**`AddRateLimiter` 与 WS `NetClientConnection.ipAddress`（同步修正 `lastLoginIp`）共用这一可信字段**。`AddRateLimiter` 在 `/api/public/*` 按开销分设 **2 档命名策略**：① **轻量内存/CDN 端点档**（宽裕突发，如 `PermitLimit >= 60`，确保 M6 冷启动并发 10 桶 `info-bucket` + `versions` + `brief-snapshot` 不会自触发 `429`）；② **重型 MySQL 回源档**（较紧突发，保护 `/replays/{id}/data` 与滑出窗口的 `StoreForReplay` 回源查询）。
     - **未认证公开端点的存在性守卫与缓存防 OOM / 防穿透**：
       - `lb/spm-overall?configVersion=`：在查库与写缓存前先经 `GcManager` 校验 `configVersion` 合法性（非法直接 `404 no-store`，绝不向 `GrainLbSpmOverall._encodedMsgDictForLbSpmOverallGetTopDataArray` 写入未知键导致内存泄漏）；
       - `normal-maps/{mapId}/raw`：经 **`IGrainNormalMapManager(0).tryGetMapModifiedTime(mapId)`** 读取内存 `WarMapSearchInfo`（仅 +4B `mapModifiedTime`，~3.2 KB 总量）校验存在性与当前版本；不存在直接 `404 no-store`，存在则**直接读取磁盘裸 `MapRawData` 文件（前接有界 LRU + single-flight，与 `ReplayData` 同构），做到 0 次 `GrainNormalMap` 激活、0 次 MySQL 查询、0 次反序列化/校验，且彻底免疫未认证爬虫遍历 800 张图引发的 1,600 次 SQL 与 2h 内存常驻**；
       - `campaigns/{id}/leaderboard`、`campaigns/{id}/maps/{mapId}/leaderboard`、`roguelike/{id}/leaderboard`：调 `GetGrain<IGrain*Leaderboard>(id)` 前必先校验 `checkIsCampaignEnabled(id)` 及有效 `mapId`（否则 `404 no-store`，防止激活无效 Grain 或污染 `_mapLeaderboardDict`）；
       - `campaigns/{id}/maps/{mapId}/raw`、`roguelike/{id}/maps/{mapId}/raw`：读文件/激活前必校验 `checkHasCampaign(id)` 与 `_checkHasMap`/`_checkHasLevel`（否则 `404 no-store`；未启用草稿活动返 `Cache-Control: no-store`）；
       - `replays/{id}/data`、`replays/{id}/info`：查 `StoreForReplay` 前必先用 `GrainReplayManager` 内存中的 **`1 <= replayId < nextReplayId`** 拦截越界 ID（防止随机/越界 ID 绕过 single-flight 直接打穿 MySQL）。
     - **录像与地图文件 MySQL/磁盘防护**：在 `StoreForReplay.getReplayData` 与 `normal-maps/{mapId}/raw` 磁盘读前共享同一有界 LRU 缓存 + single-flight 合并工具，防热点/恶意遍历打穿 MySQL 或磁盘 I/O。
     - **防缓存投毒、`404` 负缓存、严格单调 `modifiedTime` 与弱内容哈希 `ETag`**：
       - 带 `?v=` 的版本化资源必须校验 `v == currentVersion` 才下发 `Cache-Control: public, max-age=31536000, immutable`，版本不匹配或缺失时下发 `Cache-Control: no-store`；
       - **3 处 `immutable` 地图 Raw 写盘强制严格单调 `modifiedTime`**：`GrainNormalMap._persistMapRawData()`、`GrainCampaign`、`GrainRlwCampaign` 写入时均须使用 **`nextModifiedTime = now > prev ? now : prev + 1`**（防止同秒连改两次或 UTC NTP 回拨 1 秒导致 `?v={modifiedTime}` 碰撞，把旧图按 1 年 `immutable` 永久锁死在 Cloudflare 与浏览器/IDB 中）；
       - **所有 `/api/public/*` 的 `404` 与错误响应必须显式输出 `Cache-Control: no-store`**（防止 Cloudflare 默认 3 分钟 `404` 负缓存污染新建的 `replayId` / `mapId`）；
       - `enabled-versions` 与 `replays/versions` 的 **`ETag` 统一签发基于预编码字节内容哈希的弱 `ETag`（`W/"<XxHash64>"`）**（既消除进程重启碰撞，又在重启后内容未变时保留 `304` 命中；同时兼容 RFC 9110 §8.8.3.2 动态 Brotli/Gzip 压缩与 Cloudflare 强→弱降级）。服务端必须通过 ASP.NET Core **`context.Request.GetTypedHeaders().IfNoneMatch`** 使用弱比较（`EntityTagHeaderValue.Compare(currentEtag, useStrongComparison: false)`，原生支持 `W/`、`*` 与逗号分隔多值，严禁手写字符串 `==` 导致 `304` 0% 命中），并在 `304 Not Modified` 响应回显 `ETag` 与 `Cache-Control: public, no-cache`。
     - **统一缓存字节格式**：凡由 Grain 缓存的公开读端点，HTTP 与 WS **统一零拷贝直出同一份 `MsgXxx.S` 原始字节**（仅多 4–6 字节外层 tag，真正单份规范缓存，绝不迫使 Grain 同时存 `MsgXxx.S` 与裸领域结构两份字节）；直读存储原始字节的接口（MySQL Blob 的 `ReplayData`、本地文件系统文件的 `NormalMap` Raw / Campaign / Rlw 地图 Raw）直接输出裸存储字节。
   - **端点清单（`/api/public/*`，随 M2–M8 垂直切片开放）**：
     | 里程碑 | 方法与路径 | 返回 Protobuf | 缓存策略与说明 |
     | :---: | :--- | :--- | :--- |
     | M2 | `GET /api/public/normal-maps/brief-snapshot` | `MsgNormalMapGetBriefDataArray.S` | **短 TTL 粗桶全量快照（仅含 `isEnabled` 地图，与 `enabled-versions` 对齐）**（`public, max-age=300, s-maxage=300`；由 `GrainNormalMapManager` 懒缓存预编码 `_encodedBriefSnapshot`，按需/节流重建，避免多边缘 PoP 回源重复拼接 ~800 条；零激活 `GrainNormalMap`；仅冷启动/大缺口使用） |
     | M2 | `GET /api/public/normal-maps/brief-batch?ids=...` | `MsgNormalMapGetBriefDataArray.S` | `<= 100` 排序 IDs；**强制 `Cache-Control: no-store`**（无版本戳修复接口，防 Cloudflare Cache Rule 缓存过期批包）；热客户端/冷启动 5 分钟内 diff 补齐；**直接读 `GrainNormalMapManager` 内存字典，零激活重型 `GrainNormalMap`**；纯 `GET` 零预检 |
     | M2 | `GET /api/public/normal-maps/{mapId}/brief?v={dataVersion}` | `MsgNormalMapGetBriefData.S` | **读 `GrainNormalMapManager` 内存字典**；`v == currentDataVersion` → `immutable`，否则 `no-store` |
     | M2 | `GET /api/public/normal-maps/{mapId}/raw?v={modifiedTime}` | `MapRawData`（**本地文件系统文件**，前接有界 LRU + single-flight） | 经 `GrainNormalMapManager.tryGetMapModifiedTime(mapId)` 校验（否则 `404 no-store`）；**0 次 `GrainNormalMap` 激活 / 0 次 SQL / 0 次反序列化**；严格单调 `modifiedTime`，`v == currentModifiedTime` → `immutable`，否则 `no-store` |
     | M2 | `GET /api/public/normal-maps/enabled-versions` | `MsgNormalMapGetAllEnabledBriefDataVersions.S` | **强制 `Cache-Control: public, no-cache` + 内容哈希弱 `ETag`（`W/"<XxHash64>"` + `GetTypedHeaders().IfNoneMatch` 弱比较，未变返 `304 Not Modified` 并回显 `ETag`/`Cache-Control`，严禁 `max-age=10` 防回退覆盖，严禁重启归零整数 `ETag`）**；与冷启动 `brief-snapshot` 并行请求 |
     | M3 | `GET /api/public/lb/mrw-rank` | `MsgCommonGetRankList.S` | `max-age=30`（`GrainLbMrwRank` 规范字节直出，单包同时含 2P 雾/非雾榜，无查询参数） |
     | M3 | `GET /api/public/lb/spm-overall?configVersion={v}` | `MsgLbSpmOverallGetTopDataArray.S` | 先经 `GcManager` 校验 `configVersion` 合法性（非法 `404 no-store`，防词典无界增长）；`max-age=30`（`GrainLbSpmOverall` 规范字节直出） |
     | M3 | `GET /api/public/campaigns/{campaignId}/leaderboard` | `MsgCampaignGetCampaignLeaderboard.S` | 先验 `checkIsCampaignEnabled`（否则 `404 no-store`）；`max-age=30`（`GrainCampaignLeaderboard` 规范字节直出） |
     | M3 | `GET /api/public/campaigns/{campaignId}/maps/{mapId}/leaderboard` | `MsgCampaignGetCampaignMapLeaderboard.S` | 先验 `checkIsCampaignEnabled` 与有效 `mapId`（否则 `404 no-store`，防污染 `_mapLeaderboardDict`）；`max-age=30` |
     | M3 | `GET /api/public/roguelike/{campaignId}/leaderboard` | `MsgRlwGetLeaderboard.S` | 先验 `checkIsCampaignEnabled`（否则 `404 no-store`）；`max-age=30`（`GrainRlwLeaderboard` 规范字节直出，以 `rlwCampaignId` 为 Grain 主键） |
     | M6 | `GET /api/public/replays/info-bucket/{bucketId}` | `MsgReplayGetReplayInfoArray.S` | **固定 ID 区间分桶**（每 1,000 条一桶 `floor(replayId / 1000)`，滑动窗口最高 10,000 条 / 10 桶；`GrainReplayManager` 按桶懒缓存预编码 `_encodedInfoBucketDict`，并在 `updateOnReplayInfoVersionChanged` 与 `addReplay` 淘汰 `replayId - CacheCapacity` 时立即标脏受影响桶）：**严格只服务与内存 `_replayInfoDict` 滑动窗口有交集的桶（越界直接返回 `404` + `Cache-Control: no-store`，绝不查 MySQL 补齐历史数据以防遍历历史表）**；仅 **`minBucket < bucketId && bucketId < maxBucket - 1`** 的稳定满桶配长 TTL（`public, max-age=3600, s-maxage=3600` 至 `86400`，多留 1 桶缓冲防并发乱序 `tickNextReplayId()` → `addReplay()` 跨桶边界把未满桶缓存 24h），最老部分桶与最新 2 桶直接从内存 `_replayInfoDict` 出并配短 TTL（`public, max-age=300, s-maxage=300`）；零星评分变更由实时 `versions` + `info-batch` 补齐 |
     | M6 | `GET /api/public/replays/info-batch?ids=...` | `MsgReplayGetReplayInfoArray.S` | `<= 100` 排序 IDs；**强制 `Cache-Control: no-store`**（无版本戳修复接口，防 Cloudflare Cache Rule 缓存过期批包）；`GrainReplayManager` 同步缓存单份编码 `ReplayInfo` 字节，活跃窗口 10,000 条内 **0 次 MySQL 查询**（仅 `1 <= replayId < nextReplayId` 且滑出窗口的历史收藏/分享链接回源 `StoreForReplay`）；纯 `GET` 零预检 |
     | M6 | `GET /api/public/replays/{replayId}/info?v={dataVersion}` | `MsgReplayGetReplayInfo.S` | 先验 `1 <= replayId < nextReplayId`（否则 `404 no-store`）；优先读 `GrainReplayManager` 内存编码字节（窗口外回源 `StoreForReplay`）；`v == currentDataVersion` → `immutable`，否则 `no-store` |
     | M6 | `GET /api/public/replays/{replayId}/data` | `SerialWar`（MySQL 原始 Blob） | 先验 `1 <= replayId < nextReplayId`（否则 `404 no-store`）；write-once 不可变 → `immutable`（走重型 MySQL 回源限流档，前接 bounded LRU + single-flight） |
     | M6 | `GET /api/public/replays/versions` | `MsgReplayGetAllInfoVersions.S` | **强制 `Cache-Control: public, no-cache` + 内容哈希弱 `ETag`（`W/"<XxHash64>"` + `GetTypedHeaders().IfNoneMatch` 弱比较，未变返 `304 Not Modified` 并回显 `ETag`/`Cache-Control`，严禁 `max-age=10` 防回退覆盖，严禁重启归零整数 `ETag`）**；客户端统一先拉此接口获取活跃区间 `[minActiveId, maxActiveId]`，再用 IDB `IDBKeyRange.bound` 范围读与按桶缺口分流 |
     | M6 | `GET /api/public/co-statistics` | `MsgCommonGetCoStatistics.S` | `max-age=60`；规范 `MsgXxx.S` 直出 |
     | M7 | `GET /api/public/campaigns/{campaignId}/maps/{mapId}/raw?v={ts}` | `MapRawData`（**本地文件系统文件**，`GrainCampaign` 缓存编码字节） | 先验 `checkHasCampaign` + `_checkHasMap`（否则 `404 no-store`；未启用草稿返 `no-store`）；严格单调 `modifiedTime`，`v == currentTs` → `immutable`，否则 `no-store` |
     | M8 | `GET /api/public/roguelike/{campaignId}/maps/{mapId}/raw?v={ts}` | `MapRawData`（**本地文件系统文件**，`GrainRlwCampaign` 缓存编码字节） | 先验 `checkHasCampaign` + `_checkHasLevel`（否则 `404 no-store`；未启用草稿返 `no-store`）；严格单调 `modifiedTime`，`v == currentTs` → `immutable`，否则 `no-store` |
   - *注：`GrainNormalMapManager.OnActivateAsync` 启动时本就从磁盘读取全部 ~800 张 `MapRawData`，只需顺手增加一次全表 SQL `StoreForMapExtraData.getAllDataDict()` 即可在内存构建唯一权威的 `_encodedBriefDataDict`（总内存仅 ~500 KB）并懒维护仅含 `isEnabled` 地图的 `_encodedBriefSnapshot`，同时 `WarMapSearchInfo` 增加 4 字节 `mapModifiedTime`（~3.2 KB）供 `tryGetMapModifiedTime` 零激活服务 `/raw`；`GrainNormalMap` **删除重复的 `_encodedMapBriefData`、`_encodedMsgNormalMapGetBriefData`、`exeMapGetBriefData` 与 `_encodedMsgMapGetRawData`**（仅保留内部 `_encodedMapRawData` 供开局创战复用，`_persistMapRawData()` 采用**严格单调 `modifiedTime` + 临时文件原子 `File.Move(tmp, dst, overwrite: true)` 写盘**），并在**所有写操作（`_persistMapExtraData()` 与 `_persistMapRawData()`）均 `await` 落库/落盘完成之后**，再 **`await`** 调用 `updateOnWarMapSearchInfoChanged(...)` 传入最新不可变编码 `NormalMapBriefData` 字节（消除既有 fire-and-forget `_ = ...` 竞态）；`GrainNormalMapManager.exeMmReviewMap` 亦须先 **`await` 原子写盘**再 **`await updateOnWarMapSearchInfoChanged`**（消除 `Task.WhenAll` 竞态）；`updateOnWarMapSearchInfoChanged` 按 **更新 `_mapSearchInfoDict`（含 `mapModifiedTime`）/ `_encodedBriefDataDict` + 标脏 `_encodedBriefSnapshot` + 失效 `NormalMapRaw` LRU 条目 → `await StoreForNormalMapBriefData.setDataVersion(...)` → 最后广播** 顺序执行。`GrainCampaign._persistMapAndBroadcastTimestamp` 与 `GrainRlwCampaign._persistMapAndBroadcastTimestamp` 亦须改为**严格单调 `modifiedTime` + `await` 原子写盘 + 更新内存编码 `ReadOnlyMemory<byte>` 缓存 → 最后广播时间戳**（消除既有落盘前先广播竞态与每次请求重编码）。同理，`GrainReplayManager` 的**全部 3 处写路径（`addReplay`、`exeReplaySetSelfRating`、`exeGmUpdateReplayInfo`）**均须先 **`await` MySQL 落库**，再调用 **`updateOnReplayInfoVersionChanged(replayId, replayInfo.getInfoVersion())`**（显式传入 `infoVersion`，修复滑出 10,000 窗口的历史录像评分/更新时广播 `InfoVersion = 0` 的 Bug）。*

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
   - **`.NET PeriodicTimer` 替代静态 `Timer.AddTickListener`**（绑定 `_timerCts`，负责每日 `deleteExpiredMessages`，以及**仅对未登录连接执行短空闲超时踢除（如 `60s`）；已登录连接完全交由 Kestrel RFC 6455 Ping/Pong（`20s`/`15s`）保活，绝不误踢暂停应用心跳的 `hidden` 后台标签页**）。
   - `StoppingAsync(CancellationToken ct)`：
     1. 取消 `_timerCts` 等后台定时器退出，并**立即原子置位 `StoppingFlag`**（`Interlocked.Or(ref _gateState, StoppingFlag)`，使新 WS 握手即刻返回 `503` 且 `TryEnterHandlerGate()` 拒收新入站帧）；
     2. `await DrainHandlersAsync(TimeSpan.FromSeconds(3), ct)`（`DrainHandlersAsync` 置位后若在途计数为 `0` 立即完成）；
     3. `pushBroadcast(MsgCommonServerDisconnect, usersOnly: false)`（严格作为在途回包完毕后的最后一帧业务消息）；
     4. **并发扇出**调用所有连接 `closeGracefully()`（`Task.WhenAll(...)`）；
     5. `await Task.WhenAll(_activeConnectionTasks.Values).WaitAsync(TimeSpan.FromSeconds(4), ct)`（超时补调 `AbortRemainingConnections()`），总耗时 `< 10s`。
   - **`HandleWebSocketAsync` 双检防 TOCTOU**：入口处若 `IsStopping` 直接返回 `503`；将连接登记进 `_allConnections` 与 `_activeConnectionTasks` 后**必须再次检查 `IsStopping`**——若已置位则立即关闭并退出，彻底封死停服窗口内新连入连接漏收通知或拖垮 10s 停机时限的竞态。

### 4.5 入站 10 步统一守卫与静态注册派发（M1a 全量启用）

接收循环对每条完整二进制帧在无中间 `await` 同步路径内执行步骤 1–9：
1. **单原子停服门控**：`if (!TryEnterHandlerGate()) return;`（步骤 2–9 任意早退均调 `ReleaseHandlerGate()`）。
2. **按连接协议的帧长守卫**：先判 `isV2`——`isV2 == true` 时 `span.Length < 8` 丢弃；`isV2 == false`（M1a–M8 旧 v1 帧，空/默认 `C` 帧仅 4–5 字节）时 `span.Length < 2` 丢弃。
3. **解析 8B LE 帧头 / v1 边界解包**：`isV2 == true` 读 `requestId`、`msgCode`、`flags`、`reserved` 与 `cSpan = span[8..]`；`isV2 == false`（M1a–M8）经 `NetClientConnection` ~15 行 Wire-Level 适配器读外层 `msgCode` 与 field `1` `cSpan`（缺失 field `1` 直接丢弃），直接作为 `(requestId: 0, msgCode, FrameKind.Push, cSpan)` 汇入本管线。
4. **前置在途检查（`0003`/`0005`）**：`requestId > 0` 时调 `tryCheckInFlightForReceive`；重复 ID 记 `Warning` 并强制以 `requestId = 0` 回 `SystemError(0003)`，超并发回 `SystemError(requestId, 0005)`。
5. **严格 `FrameFlags` 矩阵与 `requestId == 0` 校验**：
   - 恒拒收（回 `SystemError(requestId, 0004)`）：任何非零高位（**`flags & 0xFC != 0`**）、上行 `FrameKind.Response (2)` / `FrameKind.SystemError (3)`，以及 `FrameKind.Request (1)` 配 `requestId == 0`；
   - `FrameKind.Push (0)` 配 `requestId == 0`：**仅在 `!StrictRequireRequestId`（M1–M8 过渡期）放行**；当 `StrictRequireRequestId == true`（M9）时，一切 `requestId == 0` 均回 `SystemError(0, 0000)`。
6. **`O(1)` 查表 `NetHandlerRegistry.TryGet(msgCode)`**：
   - **未命中（M1a–M8 未迁移旧域 fallback）**：检查全局桶（`0001`，拒收发 `FrameKind.SystemError` `msgCode = 2` `MsgCommonError.S` 附 `retryAfterMs`）后转入步骤 9/10，由 `NmhPublics.handle(netService, clusterClient, connectionId, msgCode, cSpan)` 托管执行（保留原 `Nmh*.cs` 与 `NetRequestLimiter` 行为）；M9 移除 fallback，未命中一律回 `0004`。
   - **已命中（已迁移域）**：执行单调时钟双桶限流（超限回 `FrameKind.SystemError`，`msgCode = 2` `MsgCommonError.S`，单消息 `0000` / 全局 `0001`，附 `retryAfterMs`）。
7. **鉴权 + `forbidGuest` + `[OneWay]` 15s 节流活跃更新**（已迁移域）：未登录回 `FrameKind.SystemError(requestId, Common_UserNotLoggedIn_0000)`；游客拦截回 `FrameKind.SystemError(requestId, UserGuestPrivilege_0000)`；间隔 `>= 15s` 调 `[OneWay] IGrainUser.setLastActivityTimestamp(nowSec)`。
8. **强类型 `endpoint.Parser.ParseFrom(cSpan)` 同步解析 `C` 载荷**：失败（`InvalidProtocolBufferException`）回 `0004`。
9. **登记在途槽位**：`requestId > 0` 时调 `tryEnterInFlightRequest(requestId)` 双检兜底。
10. **托管执行 `handleWithGuardAsync`（接管门控计数所有权）**：
    - 执行 `entry.DispatchAsync` 前对**全部请求（含 `requestId > 0` 与过渡期 `requestId == 0`）**分配单调 `DispatchSeq` 并登记至 `NetService._pendingEmitDispatches`；
    - `finally` 内执行 `leaveInFlightRequest(requestId)`、清理 `_pendingEmitDispatches`（移除 `DispatchSeq` 兜底槽）与 `ReleaseHandlerGate()`；
    - 已迁移域调用 `var result = await entry.DispatchAsync(parsedC, ctx);`（`Func<TC, RpcContext<TS>, Task<RpcResult<TS>>>`）：Grain RPC 分支经 `ctx.dispatchAsync` 由 `RpcReplyGrainCallFilter` 在 Turn 锁内调用 `netService.emitRpcResult`；非 Grain 处理器、参数校验早退及 `dispatchAsync` 内早退返回的非 `AlreadyReplied` 结果由本步统一补调 `netService.emitRpcResult(target, result)`（`TryRemove(DispatchSeq)` 原子认领唯一发包权，若 Filter 已发或发起连接中途断开则绝不双发/双推）；
    - 结束后检查 **`if (requestId > 0 && !hasReplied(requestId))`**，仅在异常空返或 Filter 拦截 `MsgCode != ExpectedMsgCode` 且连接仍为 `Open` 态时兜底回 `0002`（**`requestId == 0` 必须跳过**，防止 M1a–M8 期间 v1 客户端与旧 `send()` 命中已迁移 Handler 时每包后必多发一条 `0002`；非 `Open` 连接静默跳过不刷 `Error` 日志）；
    - `catch (Exception)` 连接仍为 `Open` 时回 `0001`。

### 4.6 7 处既有后端 Bug、摘要标志位与 18 处单份原始缓存

1. **7 处既有后端 Bug**：
   1. **Bug #1（M2）· 批量真并发、冷启动保护与 N+1 SQL**：原 `NmhUserGetPublicInfoArray` / `NmhNormalMapGetBriefDataArray` 的 `foreach (id in ids.AsParallel()) { await ... }` 实为串行且 `checkHasUser` 最多 100 次 N+1 查询。改为：单批 `<= 100` + 单次 SQL `WHERE UserId IN (...)` + `Task.WhenAll(...)`（`MsgUserGetPublicInfoArray` **留守 WS** 并直接填入新增字段 3 `userPublicInfoArray`；`IGrainUser` 收敛 `_invalidatePublicInfoCache()` 统一清 14 处缓存失效点，同时暴露 `getPublicInfoRawBytes()` 供 WS 共享单份规范 `MsgUserGetPublicInfo.S` 字节、`getPublicInfo()` 返 `Task<Immutable<UserPublicInfo>>` 供批量组装）；`NormalMapHandlers` 与 `/api/public/normal-maps/brief-batch` 直接读取 **`GrainNormalMapManager` 内存 `_encodedBriefDataDict`**，零激活重型 `GrainNormalMap`。
   2. **Bug #2（M3）· `GrainChatMapReview.exeChatAddMessage`（L64–L79）**：改为返回 `RpcResult<...>`，Filter 先 `reply` 发起者，广播设 `ExcludeRequesterConnection: true`。
   3. **Bug #3（M3）· `NmhGmUpdateReplayInfo`（L53–L64）**：置 `isGenerating = true` 后立即返 ACK，后台循环 `try/finally` 重置标记。
   4. **Bug #6（M4）· `Grain{Mcr,Ccr,Mfr}Room.exeGetRoomPlayerInfo` 失效房间双包冲突**：固定回单包成功响应 `ErrorCode = 0, RoomId = roomId, RoomPlayerInfo = null`（[McrRoomInfoPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiCustomRoom/view/McrRoomInfoPanel.ts#L375-L384) 依赖此包自动关窗）。
   5. **Bug #5（M5）· `NmhAtSetBootTimer.cs:64`**：误写 `MsgAtSetName` 改为 `MsgAtSetBootTimer.Types.S`（`RpcContext<TS>` + `NetEndpoint<TC, TS>` 泛型编译期根除）。
   6. **Bug #4（M6）· `GrainMpwWar.exeMpwExecuteWarOperation` + `Executor.executeAndRespond`**：返回带 `WarId = war.getWarId()` 的失败 `RpcResult.WithPushes<MsgMpwExecuteWarOperation.Types.S>(..., isSuccess: false)`，消除重复错误包。
   7. **Bug #7（M6）· `GrainReplayManager.cs:109-115`**：`_sendResponseForErrorInExeReplaySetSelfRating` 误写 `MsgReplayGetSelfRating` 改为 `MsgReplaySetSelfRating.Types.S`（`RpcContext<TS>` 编译期根除）。
   - *摘要标志位（M2）*：`Twgs.Common/src/ProtoHelpers/PhMapNormalMapBriefData.cs` `create()` 遍历 `templateWarRuleArray` 显式写 `hasMrwFogRule` 与 `hasMrwNonFogRule`。
2. **保留的 12 个 Grain / 18 处单份规范 `MsgXxx.S` 原始 Protobuf 缓存**（统一仅保存**单份不可变 `ReadOnlyMemory<byte>`**，零双格式压缩缓存、零 `MsgXxx.S` + 裸领域结构双缓存；其中 6 个公开域共 8 处直供 `/api/public/*`，7 个 Grain 共 10 处供 WS `NetPacket` 直出，`GrainNormalMapManager` 横跨两组各占 1 处）：
   - *公开 HTTP/2 域（6 个 Grain / 8 处缓存 → `/api/public/*`）*：
     - `GrainCampaignLeaderboard` (2)：`_encodedMsgCampaignGetCampaignLeaderboard`、`_encodedMsgCampaignGetCampaignMapLeaderboardDict`
     - `GrainLbMrwRank` (1)：`_encodedRankList`
     - `GrainLbSpmOverall` (1 dict)：`_encodedMsgDictForLbSpmOverallGetTopDataArray`
     - `GrainNormalMapManager` (1 of 2)：`_encodedMsgNormalMapGetAllEnabledBriefDataVersions`（另持启动期全表 `MapExtraData` 生成的唯一权威 `_encodedBriefDataDict` 仅 ~500 KB、`WarMapSearchInfo.mapModifiedTime` 仅 ~3.2 KB 供 `/raw` 零激活校验，及懒缓存预编码 `_encodedBriefSnapshot`；`GrainNormalMap` **删除重复的 `_encodedMapBriefData`/`_encodedMsgNormalMapGetBriefData`/`exeMapGetBriefData`/`_encodedMsgMapGetRawData`**，`/raw` 直读磁盘裸 `MapRawData` + 有界 LRU/single-flight）
     - `GrainReplayManager` (2)：`_encodedMsgCommonGetCoStatistics`、`_encodedMsgReplayGetAllInfoVersions`（另随 `_replayInfoDict` 缓存活跃 10,000 条的编码 `ReplayInfo` 字节，及按 1,000 ID 区间分桶的懒缓存预编码 `_encodedInfoBucketDict`）
     - `GrainRlwLeaderboard` (1)：`_encodedMsgRlwGetLeaderboard`
   - *WS `NetPacket` 域（7 个 Grain / 10 处缓存，与上组共用 `GrainNormalMapManager`）*：
     - `GrainAutoTourney` (3)：`_encodedMsgAtGetTourneyInfo`、`_encodedMsgAtGetFullMapInfo`、`_encodedMsgAtGetFullBracketInfo`
     - `GrainAutoTourneyManager` (1)：`_encodedMsgAtGetPhaseInfo`
     - `GrainNormalMapManager` (1 of 2)：`_encodedMsgMapGetMapTag`
     - `GrainUser` (2)：`_encodedMsgUserGetPublicInfo`、`_encodedMsgUserGetBriefInfo`
     - `GrainCcrRoom` (1)、`GrainMcrRoom` (1)、`GrainMfrRoom` (1)：`_encodedMsg*GetRoomStaticInfo`

---

## 5. 前端网络、重试、读模型与分层架构规范（`TinyWarsClientInVite`）

### 5.1 `Logger`、`WebsocketConnection`、`HttpClient`、`Manager`、`Retry`、`TimerModel` 与 ESLint

1. **`src/Logger.ts` & `src/networks/WebsocketConnection.ts`**：
   - `Logger` 新增 `checkIsLogEnabled(): boolean`（仅在开启时调 `toJson()`）。
   - **握手协议协商**：M1a 起沿用原 `serverUrl` 通过 `new WebSocket(url, "tw.v2")` 建立连接（无需改 `Constants.ts` 或反代路径）。
   - 发送分配 `8 + payload.byteLength` 小端写头（`flags` Bits `2..7` 恒为 `0`）。
   - 接收校验 `byteLength >= 8`；校验 `(flags & 0xFC) === 0`（否则丢弃并 Warn）；若 `requestId !== 0 && !hasPendingRequest(requestId)`，则**零解码直接丢弃**；否则直接 `decodeResponsePayload(msgCode, body)`（**无任何主线程自定义解压开销**）。
2. **`src/networks/HttpClient.ts`（M1a 新增，仅服务 `/api/public/*` 公开 HTTP/2 通道）**：
   - Base URL 优先读取同源配置（如部署了 Cloudflare Origin Rules / Nginx 同源 `/api/public/*` 反代则用 `""` 共享 HTTP/2 连接）；否则从 `GameVersions_Utils.getCurrentGameEssentialConfig().serverUrl` 派生（`wss://` → `https://`，`ws://` → `http://`）。
   - 使用原生 `fetch(url, { signal, method: "GET" })`（纯 `GET` 简单请求，无自定义头、无 Cookie、无 Token，**JS 绝不手动传 `If-None-Match` 而是交由浏览器 HTTP 缓存自动重验证**，天然零 `OPTIONS` 预检）：自动走 HTTP/2 多路复用、浏览器 C++ 层离主线程解压 `Content-Encoding: br/gzip`、原生 HTTP 缓存与 DevTools Network 面板观测；`AbortSignal` 直接发 `RST_STREAM` 真正止损服务端传输；短批量 `<= 100` ID 统一发排序后的 `GET ?ids=1,2,3`。
   - 非 `2xx` 统一映射为兼容 `Networks_Retry` 的错误对象（`429` 解析 `Retry-After` 秒数头为 `retryAfterMs`——**依赖服务端 `AllowAnyOrigin().WithExposedHeaders("Retry-After")` 且 `UseCors()` 置于 `UseRateLimiter()` 之前**；`5xx` / 网络故障标为可重试；非 `429` 的 `4xx` fail-fast）；`AbortError` 原样上抛供 `ReadResource` 识别取消。
3. **`src/networks/Manager.ts`**（零 `LegacyEventSink`、零业务消息名硬编码、移除 `MessageContainer` 与 `MsgMpwCommonHandleBoot` 导入）：
   - 通用零分配 `getResponseErrorCode(sData)`（消除每包 `sData.toJson()`）；`NetworkRequestErrorKind = "system_error" | "business_error" | "not_connected" | "disconnected" | "timeout" | "aborted"`（`system_error` 带顶层 `errorCode` 与 `retryAfterMs?: number`，`business_error` 带强类型 `MsgXxx.S`）。
   - `request(...)` 使用基于 `EmptyRequestMsgName` / `NonEmptyRequestMsgName` 的严格双重载；分层超时（读 `15_000 ms` / 写 `30_000 ms` / 大包上传写 `60_000 ms`，如 `SpmSave*`、`MeSubmitNormalMap`、`RlwSaveWar`）；`AbortSignal` 仅用于只读查询（写命令严禁透传 UI `signal`）。
   - **保留 `MsgCommonServerDisconnect` 传输级停服控制帧拦截**：与 `MsgCommonError` 同级，收到 `MsgCommonServerDisconnect` 立即调 `setCanAutoReconnect(false)` 并清理重连定时器（同时保留业务层弹窗通知），防止停服维护期间全站重连风暴。
   - **写超时统一丢弃（取消 `_lateWriteReqIds` 僵尸回包提交，且不设写专属 `8–10s` 早期探活或 `onTimeoutSync` 反向钩子）**：
     - TinyWars 为单进程 Orleans + 本地 MySQL，正常写耗时 `< 100 ms`，`30s` 无响应几乎必为半开死链；同时若超时 reject 解锁 UI（并触发 `Msg*Failed` 关遮罩）后再通过迟到回包触发 `LegacyEventSink`，会导致用户放弃/切页后被强行拉进房间或战局的僵尸回调 Bug。
     - **读超时 / 取消**：从 `_pendingRequests` 删除，后续迟到回包一律零解码丢弃。
     - **写请求超时丢弃（`30s` / `60s`）与 HoL 状态暴露**：不再在 `Networks_Manager` 维护写专属 `8–10s` 探活定时器或反向调用 `TimerModel` 钩子——半开死链检测统一交由 `TimerModel` 既有的 `10s` 周期（`visible` 态）/ `visible` 切回 / `"online"` 单飞心跳（`4s` RPC 超时，均值 `9s` / 最坏 `14s` 检出，比原 `8–10s + 3–5s` 更简洁且更快或持平）；`Networks_Manager` 仅暴露轻量 **`hasSlowWriteInFlight()`**（是否有 `timeoutMs > 30_000` 大包上传写如 `SpmSave*`/`MeSubmitNormalMap`/`RlwSaveWar` 在途）与 **`getSocketBufferedAmount()`** 供 `TimerModel` 做 HoL 防护。写请求撑满 `30s` / `60s` 超时，即从 `_pendingRequests` 删除、reject `NetworkRequestError(kind: "timeout")`、**后续任何迟到回包一律零解码丢弃**。业务层 `MpwModel` 在 `MsgMpwExecuteWarOperation` 的 `catch` 中按完整错误矩阵解锁 `ActionPlanner` 回 `Idle`（`business_error`/`system_error`/`not_connected` 立即解锁；`timeout` 触发 `SyncWar` 对账并在 `Synchronized`、同计数 `NoError` 或活连失败时解锁；`disconnected` 交由重连 + 自动登录恢复钩子对账）。
   - **重入安全顺序**：`dispatchDecoded` 收到 `FrameKind.Response` 且 `errorCode == 0` 时**先从 `_pendingRequests` 删除 `requestId`**，再在 **`try/catch` 内**同步执行 `onResponseCommit(data)`：正常完成调 `resolve(data)`，若 `onResponseCommit` 同步抛异常则调 `reject(error)`（杜绝 `await Networks_Rpc.call(...)` 永久挂起且防止异常逃逸至 `WebsocketConnection`）。
   - `onPush<K>(msgName, cb)` 仅订阅 `FrameKind.Push`（返回退订函数）；**新增 `onAnyPush(cb: (msgName, sData) => void): () => void`** 供 `Networks_Rpc` 驱动守卫式三阶段 Push 管线；断线/销毁立即 reject 全部在途为 `"disconnected"` 并清空（业务层仅对 `kind === "timeout"` 触发对账，断线场景统一交由重连自动登录后的 [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L345-L353) `SyncWar(ReconnectionRequest)` 处理，天然无冲突）。
   - **Toast 策略**：移除 `0001` 与 `MsgMpwCommonHandleBoot` 全局豁免——仅显式 `suppressErrorToast: true` 时静音（后台读模型、`requestWithRetry` 非末次重试、M6 `HandleBoot` 显式传入）；**M1–M8 过渡期内，对 `requestId === 0` 的限流 `SystemError`（`0000`/`0001`）暂静音**（M9 随 `send()` 同删）；`not_connected` 弹 A0014；`timeout`/`aborted`/`disconnected` 不弹。
   - **显式 `forceReconnect()`** 遵守 `checkCanAutoReconnect()`；DEV 分支内置 ~40 行环形缓冲区 `window.__TW_NET_INSPECTOR__`（最近 200 条 WS 帧）。
   - M1a–M8 保留 `@deprecated send()`（`requestId = 0, FrameKind.Push`），M9 删除 `send()` 与 `getMessageName()`。
4. **`src/networks/Retry.ts`（`Networks_Retry`，WS 与 HTTP/2 唯一重试层）**：
   - `createConcurrencyLimiter(maxConcurrent)` + `backgroundRequestLimiter`（默认 `16`），包裹单次 WS `request()` 或 HTTP `fetch()` 尝试（微批场景下置于 `createBatchLoader` 之下）。
   - 导出 `shouldRetryNetworkError(error, failureCount)`（重试 `0000`/`0001`/`0005`、HTTP `429`/`5xx`/瞬时网络错，默认上限 `5`，不对 15s `timeout` 重试，`retryAfterMs > maxAutoRetryWaitMs` 默认 `10_000 ms` 立即 fail-fast）与 `computeRetryDelayMs(failureCount, error)`（`retryAfterMs <= 10_000` 取 `max(100, retryAfterMs) * (0.9..1.1)`，否则指数退避 `1_000..8_000 ms` + 抖动），以及 `withRetry` / `requestWithRetry`（非末次自动 `suppressErrorToast: true`）。
5. **`src/timer/TimerModel.ts`（M2）**：
   - 无漂移时钟：`_serverTimeOffsetMs = serverTimestamp * 1000 - Date.now()`，`getServerTimestamp()` 按 `Math.floor((Date.now() + _serverTimeOffsetMs) / 1000)` 实时求值。
   - **单飞心跳探活**（`10s` 周期 + Visibility-aware + `window` `"online"` 统一合并，**均配 `4s` RPC 超时**，前台死链均值 `9s` / 最坏 `14s` 检出，**零 `Networks_Manager → TimerModel` 反向探活钩子**）：同时只允许 1 个在途心跳请求；`hidden` 暂停应用定时心跳（靠服务端 RFC 6455 Ping/Pong 保活）；**当 `Networks_Manager.hasSlowWriteInFlight()` 为 `true`（存在 `timeoutMs > 30_000` 大包上传在途）或 `getSocketBufferedAmount() > 0`（且仍在持续下降排空）时，跳过本轮短探活并顺延心跳超时判定（防单 TCP HoL 阻塞误掐健康上传）**；`visible` 前台超时、切回 `visible` / `"online"` 探活超时均**仅在 `error.kind === "timeout"` 时调 `forceReconnect()`**（限流 `0000` 绝不触发断线重连）。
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

### 5.3 纯零依赖 `ReadResource`、按 `transport` 隔离的 `defineDomainReadResource` 与保持 IDB v9 全表 `{ raw: true }` 惰性裸存（M2 起，不引入 TanStack Query）

> **选型说明（显式不引入 `@tanstack/query-core`）**：TinyWars 存在 70+ 条实时同步 Push（TanStack Query 的 `setQueryData` 不阻断在途 `fetchQuery`，官方解法需异步 `await cancelQueries()`）、按 store 拆分的版本化大 Blob IndexedDB 与 `hydrate` 中间态、容量 LRU 上限以及大量非 React 命令式 `load`/`getSnapshot` 调用。坚持 ~250 行零依赖 `ReadResource.ts`（未来 React 仅需 ~15 行 `useReadResource` 封装 `useSyncExternalStore`）。

1. **纯零依赖重写 `src/auxiliaryTypes/ReadResource.ts`（~250 行）** + **M2–M8 `git mv` 保留 `src/auxiliaryTypes/LegacyReadResource.ts`**（M9 删除）：
   - **为何 `git mv` 保留 `LegacyReadResource.ts`（零新增过渡代码）**：实码统计现有 `ReadResource.ts`（1,075 行）的 `createMemoryReadResource` / `createLayeredReadResource` 在 M3–M8 未迁域仍有 **72 处调用**（依赖 `setDataAndPersist`、`updateOnRequestFailed`、`getCachedAccessor`、`hydrateStaleLocal`、`returnNullOnMissingVersion` 及 `CachedDataAccessor` 内部重试/定时重发）与 4 个测试文件。M2 直接将旧文件 **`git mv` 为 `LegacyReadResource.ts`**（在 `ReadResource.ts` 暂以 `@deprecated` 重导出旧工厂），避免编写易出错的 150–200 行双状态机桥接层（与后端零改 280 个 `Nmh*.cs` 同策略），M9 一键删除。
   - **纯模块零全局副作用**：`ReadResource.ts` **本身绝不导入或写入 `DomainReadModelRegistry`**，保证单测可随意创建临时资源而不撞 `duplicate entry id` 或污染全局状态。
   - 保留完整契约：`getSnapshot`（冻结引用稳定快照）、`subscribe`/`subscribeAll`、`load(key, boolean | { force: "coalesce" | "restart" })`、`loadOrThrow`、`ensureLoaded`、`invalidate`/`invalidateAll`、`setData`、`updateIfPresent`/`updateOrInvalidate`（同步不可变并 bump `revision`）、`abortPending`、`clearMemory`、`hasKey`。
   - **细化 `mutationEpoch` 与在途任务语义**：
     - `invalidate` / `clearMemory`：递增 per-key 单调 `mutationEpoch`，同步从 `_inFlightMap` 摘除旧在途任务并 `abort()`，后续调用方干净重新发起请求。
     - `setData` / `updateIfPresent` / `updateOrInvalidate`：递增 `mutationEpoch` 并同步从 `_inFlightMap` 摘除旧在途任务并 `abort()`，阻断 `force: "coalesce"` 搭上注定被丢弃的过期班车；对于被替换的 `coalesce`/默认等待者可直接用最新 Push 数据 resolve，**但对显式 `load(key, { force: "restart" })` 的权威拉取保留独立 `AbortController` / epoch 守卫，不被更早到达的竞态 Push 静默吞掉**（注：已将 `AutoTourney` 4 接口、`MapTag` 与 `users/public-info-batch` 留守 WS，不存在无版本号 TTL HTTP 接口与实时 WS Push 互踩的竞态）。
   - **注入 `hydrate` 回调**：`fetcher(key, { signal, hydrate })` 允许过期本地命中时发布 `{ status: "ready", data: staleLocalData, isStale: true, isFetching: true }`。
   - **其余核心**：single-flight `Map`、每 key `AbortController`、`staleTime` TTL（默认 `Infinity`）、断线/取消不污染 `status: "error"`、可选 `maxEntries` LRU（仅在 `load`/`setData` 更新热度，严禁在 `getSnapshot` 重排）。
2. **按 `transport` 隔离的上层领域自动注册工厂 `defineDomainReadResource`**：
   - 强制接收 `id: string`、`scope: "public" | "user"` 与 **`transport: "ws" | "http-public"`**，内部创建纯 `ReadResource` 并自动登记至 `DomainReadModelRegistry`，消除 83 处分散手工注册与漏注风险，同时保持底层 `ReadResource.ts` 纯粹无副作用。
   - **断线/登出通道隔离**：实码 [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L334-L336) 在 WS 闪断时调 `handleNetworkDisconnected()`，必须按 `transport` 精准中止——`handleNetworkDisconnected()` 与 `handleUserLogout()` **仅中止 `"ws"` 资源，永不因 WS 闪断/登出中止 `"http-public"` 的 Cloudflare CDN / HTTP 下载**（`scope: "user"` 的 `clearMemory()` 仍按 `scope` 正常执行）。
3. **正交 L2 持久化原语与保持 IDB v9 全 19 表统一 `{ raw: true }` 惰性裸存（彻底删除 `Store1`/`Store2` `_cache`）**：
   - **`Store1.setMany(entries)`、`Store1.upgradeLegacyMany(entries, chunkSize = 200)`、`Store1.getAllDataDict(range?: IDBKeyRange)` 与 `Store2.getAllDataDictForKey1(key1)` 范围扫描**：在 [IndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L67-L115) 为 `Store1` 新增单条 `readwrite` 事务批量 `put` 接口（800 条摘要落盘从 800 次独立刷盘降为 ≤8 次）、分块原子 CAS 升级接口 **`upgradeLegacyMany(entries, chunkSize = 200)`**，并为 `getAllDataDict` 增加可选 **`range?: IDBKeyRange`** 参数（支撑 M6 活跃区间范围读）；同时**将逐条 `decode` 包裹在 `try/catch` 中**（单条损坏记录按未命中处理，防止整个 `getAllDataDict` Promise 永久挂起），并可返回/暴露命中旧格式时已解压的原始字节（如 `getAllDataDictWithLegacyMeta`）供 `upgradeLegacyMany` 零重编码原地回写；同时将 `Store2.getAllDataDictForKey1(key1)`（实码原为无参 `objectStore.getAll()` 全表扫盘）改为使用既有复合主键 `["key1", "key2"]` 的 **B-Tree 范围扫描 `objectStore.getAll(IDBKeyRange.bound([key1, -Infinity], [key1, Infinity]))`**，无需升 IDB 版本即可消除删 `_cache` 后切战役/加载存档的全表扫描与内存峰值。
   - **保持数据库版本 `9`，严禁升版本号导致多标签页 `onblocked` 卡死白屏**：19 个 Store 的名称和 `keyPath` 全程未变，且现状 [IndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L32-L61) **未处理 `onversionchange` / `onblocked`**——一旦老玩家开着旧标签页（v9）又新开升级后的标签页，升版本号会导致新标签页永久阻塞白屏。因此 **`getNewDatabaseVersion()` 保持 `9` 不动**（顺手补齐 `database.onversionchange = () => database.close()` 防御未来变更）。
   - **彻底删除 `Store1` / `Store2` 的 `_cache` 与 `_hasCalledGetAllData`**：全仓核查确认全部 19 个 IDB Store 均 100% 位于 `ReadResource` 之后，无绕过 `ReadResource` 的高频直读。直接删掉整个缓存层而非逐表维护禁用清单，不仅覆盖此前漏禁的 `StoreSpmWarSaveSlotFullData`、`StoreMfrRoomStaticInfo` 与 10,000 条 `StoreMpmFullReplayInfo`，还根除登出 `ReadResource.clearMemory()` 后 `Store2._cache` 永不清理导致的切号残留，让 `ReadResource` 成为全部 19 张表唯一的受控 L1 缓存。
   - **全部 19 个 Store 统一采用 `{ key, value, raw: true }` 惰性裸存 + 后台安全分帧解码与分块原子 CAS 原地升级（单套逻辑，零清库回源风暴）**：
     - 新写入一律保存未压缩原始 Protobuf `Uint8Array` 并标记 `raw: true`（彻底消除冷启动 800 次主线程 `pako.deflate` 与切战局/存草稿卡顿；[Storage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts#L412-L426) 的 `StoreSpmWarSaveSlotFullData` 去掉外层重复的 `Helpers_Gzip.compress`）；
     - 读取时若 `result.raw === true` 直接 Protobuf 解码，否则走旧 v9 Gzip `Helpers_Gzip.decompress` 兼容解码（`StoreSpmWarSaveSlotFullData` 旧分支兼容双重 Gzip）；
     - **零依赖 `yieldToMainThread()` 分帧解码与分块事务原子 CAS 原地升级（零回源永久自愈、杜绝后台挂起与循环依赖、提升 50–100× 写盘速度）**：
       - 在 `IndexedDbAccessor.ts` 内提供零依赖 `yieldToMainThread(budgetMs = 12)`（优先 `globalThis.scheduler?.yield?.()`，回退 `new Promise(r => globalThis.setTimeout(r, 0))`）。**严禁调用 `Timer_TimerModel.checkAndCallLater()`**：其底层 `Helpers_FrameScheduler.scheduleNextFrame` 走 `requestAnimationFrame`，在后台标签页（`visibilityState === "hidden"`）会**完全暂停导致 `Store1.getAllDataDict()` / 范围读永久挂起**；且 `src/internal.ts` 中 `LocalData_IndexedDbAccessor`（L418）位于 `Timer_TimerModel`（L551）之前，反向导入会违反 `tests/internal-modules.test.mjs` barrel 顺序并产生循环依赖。
       - 单键 `getData()` 命中旧格式（`raw !== true`）时用单键 `readwrite` 事务原子 CAS 回写（事务内先 `store.get(key)`，仅当 `existing != null && existing.raw !== true` 时 `store.put({ key, value: rawBytes, raw: true })`）；批量读（版本 diff 校验新鲜的旧格式记录）**一律改用 `Store1.upgradeLegacyMany(entries, chunkSize = 200)`**：每 ~200 条共享 1 个 `readwrite` 事务，事务内逐条原子 `get` → 校验 `existing != null && existing.raw !== true` → `put`，块间 `await yieldToMainThread()`——既数学上杜绝覆盖并发 `setData()`/`setMany()` 新数据或复活已删键（修复 M2 首日 `NormalMapBriefData` 缺 `hasMrwFogRule` 立刻拉 `brief-snapshot` + `setMany` 落盘时的必现覆盖竞态），又将 10,000 次独立刷盘压至 ~50 个事务（**避免 10–30 秒 LevelDB fsync 抖动**）。
     - 对于新增 `hasMrwFogRule` / `hasMrwNonFogRule` 标志位的旧 `NormalMapBriefData` 记录，只需在 `NormalMapBriefDataResource` 的 `isLocalFresh` 判定中增加 **`&& (localData.getHasMrwFogRule() != null)`**，即可自然通过 `brief-snapshot` / `brief-batch` + `setMany` 单次增量刷新。
   - **`KeyedWriteBehindQueue`（~30 行）**：per-`cacheKey` 最多 1 个在途 `writeLocal` + 1 个 `pendingLatest` 合并槽位。凡 `user` 域资源（如 [MeModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/models/MeModel.ts#L45-L54)）必须在同步写入期捕获 `userId`。
   - **`createVersionedIdbFetcher`（~70 行）**：线性串联 `getVersion` → `readLocal` → `isLocalFresh` → 可选 `ctx.hydrate(staleLocal)` → 远端拉取（HTTP/2 `HttpClient` 或 WS RPC） → `KeyedWriteBehindQueue.enqueue`。
4. **外置 `src/networks/RpcReadResource.ts`**（零 `Notifications_Dispatcher` 导入，走 `LegacyEventSink`）：
   - 统一组合 `defineDomainReadResource`（含 `transport`）+ `createVersionedIdbFetcher` + `Networks_Retry.withRetry`/`requestWithRetry`（单 key 与分块批量统一只经此处重试一次）+ `suppressErrorToast: true` + 可选 `legacyEventMsgName`。
   - **`NormalMap` `brief-snapshot` 与 `ReplayInfo` 活跃区间范围读 + 按桶 `info-bucket/{bucketId}` + 落盘前二次版本对账 + HTTP/2 & WS 跨通道防回退**：
     - **跨通道单调版本与 delta 合并（HTTP/2 读 + WS Push 不再共享同一 FIFO 队列）**：从 HTTP 全量同步写入 `BriefDataVersionResource` / `InfoVersionResource` 时，必须按 **`(next - cur) >>> 0 < 0x80000000`**（`uint32` wrap-safe 单调推进）比较，**绝不用较旧的 HTTP 响应覆盖在途期间已由 WS Push 推到的更高版本**；同时全量同步在途期间暂存收到的 WS Push 增量（`MsgNormalMapGetBriefDataVersion` 的启停变更、`MsgReplayGetInfoVersion` 的新增 `replayId`），在提交 `EnabledNormalMapIdSetResource` / `ReplayIdSetResource` 前合并回放。
     - **`NormalMapBriefDataResource`（M2，~800 条）**：`Store1.getAllDataCount() < 100` 仅作冷启动 1 RTT 抢跑优化（并行请求 `enabled-versions`（`public, no-cache` + 内容哈希弱 `ETag` `W/"<XxHash64>"`）+ 懒缓存 `brief-snapshot`）；`count >= 100` 时并行请求 `enabled-versions` + `yieldToMainThread()` 分帧读取 IDB，**但 diff 后若 `neededIds.size > 100`（涵盖回归玩家与 M2 首日 `hasMrwFogRule == null` 全量升级）仍回退走 CDN `brief-snapshot`**，否则发排序 `brief-batch?ids=...`（`<= 100`，`Cache-Control: no-store`）；**收到 `brief-snapshot` 后必与实时 `enabled-versions` 二次对账**：跳过本地 IDB 已达 `targetVersion`（且 `hasMrwFogRule != null`）的条目（绝不把更新的本地记录覆盖回退），仅提交并 `setMany` 与 `targetVersion` 匹配的条目，并将快照缺失或版本落后的差量 ID 补入后续 `brief-batch`；校验新鲜的旧 Gzip 记录排队 **`upgradeLegacyMany(chunkSize = 200)`** 原地升级。
     - **`ReplayInfoResource`（M6，最高 10,000 条）**：**取消 `getAllDataCount()` 冷热启发式**（老玩家/回归玩家 IDB 常积累上万条已滑出窗口的历史收藏录像，会被误判为“热客户端”并引发 100 次回源 MySQL `info-batch` + 全表扫盘解码死记录）。统一流程：先拉实时 `GET /api/public/replays/versions`（~25 KB Brotli，`public, no-cache` + 内容哈希弱 `ETag` `W/"<XxHash64>"`）拿到当前活跃窗口 `[minActiveId, maxActiveId]` → `StoreMpmFullReplayInfo` 改用 **`getAllDataDict(IDBKeyRange.bound(minActiveId, maxActiveId))` 范围读 + `yieldToMainThread()` 分帧解码**（保留历史/收藏录像且跳过死数据）→ **按桶实际缺失/过期数分流**（单桶缺口 `> 50` 走 CDN `GET /api/public/replays/info-bucket/{bucketId}`；**若最老桶在 `versions` 与分桶请求之间刚好滑出 10,000 窗口并返回 `404`，绝不可 fail-fast 打挂整个列表加载——须优雅降级跳过已淘汰项或将仍需的活跃 ID 回退至 `no-store` `info-batch?ids=...`**；**每收到一桶即与实时 `versions` 二次对账——跳过本地已新鲜条目，仅提交并 `setMany` 匹配 `targetVersion` 的条目，缺失/落后差量并入 `no-store` `info-batch?ids=...`——并分帧解码落盘让出主线程**），同时最优覆盖冷启动、回归玩家与每日热用户；校验新鲜的旧 Gzip 记录排队 **`upgradeLegacyMany(chunkSize = 200)`** 原地升级 `{ raw: true }`。
     - 同步消灭空 Barrier `_briefDataArrayAccessor` / `_replayInfoArrayAccessor` 与激活 800 个 `GrainNormalMap` 的开销。
   - **微批 `createBatchLoader`（~60 行，默认 `batchWindowMs = 0` 走 `queueMicrotask`）**：收编 `UserPublicInfoResource`（M2，**留守 WS，走已补字段 3 的 `MsgUserGetPublicInfoArray`**，服务端单次 SQL `WHERE UserId IN (...)` + `Task.WhenAll`）；`backgroundRequestLimiter` 置于其下；`maxBatchSize <= 100`；超 100 按块独立 settle；空洞 ID 写 `null`；引用计数 `AbortController`；**[AtSetInitialBracketsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/autoTourneys/mains/views/AtSetInitialBracketsPanel.ts#L265) 所在的旧壳 `Users_Proxy.reqUserGetPublicInfoArray` 亦须改经 `UserPublicInfoResource` / `createBatchLoader` 自动分块**，避免对阵表 `> 100` 人撞上 M2 后端收紧后的单批 `<= 100` 校验。
   - `UserPublicInfoResource` 的 `afterCommit` 拆包补派 `"MsgUserGetPublicInfo"` 兼容 5 个旧面板（`UserPanel`、`UserProfileSettingsPanel`、`UserSettingsPanel`、`UserMpwStatisticsPanel`、`UserWarHistoryPanel`）。
5. **7 处空 Barrier 拆除与 manifest 派生断言**：M2 拆 `NormalMapModel._briefDataArrayAccessor`；M6 拆 `RwModel._replayInfoArrayAccessor`；M7 拆 `SpmModel._dataArrayAccessor`、`MeModel._dataArrayAccessor`、`Campaigns_Mains_Provider._campaignMapRawDataArrayAccessor`；M8 拆 `RogueLike_Mains_Provider._levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`。终态 `entries = 83`、`public = 58`、`user = 25`、`ReadResource = 79`、`Barrier = 0`。

### 5.4 纯净核心层、守卫式三阶段 Push `Networks_Rpc`、超时对账与 Legacy Bridge

- **严格同步提交 + 单点 `registerCommitter` + 守卫式三阶段 Push 管线**：
  - 40+ 个增量补丁（含 `NormalMapModel` 7 个 `updateOnMsgMm*`、`Mmr`/`Mrr`/`Atr` 9、`AutoTourneys` 2、`Campaigns` 11 `Cm*`、`RogueLike` 13+ `Rm*`/`Rlw*`、`MeModel`、`SpmModel`）改为同步 `updateIfPresent` 并在 `init()` 单点调 `registerCommitter`（同时写入 `_migratedPushMsgSet`）。
  - **过渡期防双派发（`_migratedPushMsgSet`）**：M1b–M8 期间未迁移域仍走旧 `send()`（`reqId = 0`）并经 `Networks_Manager.addListeners` 接收 `FrameKind.Push`；`_ensurePushPipeline()` 遇到 `!_migratedPushMsgSet.has(msgName)` 直接 `return`，绝不提前且双次派发旧域事件（M9 删除 `_migratedPushMsgSet` 门控）。
  - **纯推送错误分支保护（`errorCode === 0` + `onPushError`）**：在 Phase 1/2 之前统一读取 `getResponseErrorCode(data)`；仅 `errorCode === 0` 才运行 Phase 1 committer → Phase 2 `LegacyEventSink.emitCommitted` → Phase 3 `onPushEffect`；非零错误码（如 `MsgRlwLevelClearValidated` 验算失败，见 [Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/rogueLike/mains/Gateway.ts#L412-L419)）**仅路由到 `onPushError`**，绝不误发成功事件。
  - **写超时统一丢弃与业务层对账 / 全错误矩阵解锁（无写专属 `8–10s` 早期探活与传输层业务回调）**：半开死链统一由 `TimerModel` 既有 `10s` 周期（`visible` 态）/ `visible` 切回 / `"online"` 单飞心跳（`4s` RPC 超时 + HoL 防护）检出并触发 `forceReconnect()`；写请求若撑满 `30s` / `60s` 超时则直接从 `_pendingRequests` 删除、reject `NetworkRequestError(kind: "timeout")` 并零解码丢弃迟到回包（杜绝僵尸 UI 劫持）。**`MpwModel` 在发送 `MsgMpwExecuteWarOperation` 的统一封装 `catch` 中按完整错误矩阵解锁 `ActionPlanner` 回 `Idle`**（修复全部 `Requesting*` 锁死棋盘隐患）：
    - `err.kind === "business_error"` / `"system_error"`（含限流 `0000`/`0001`/`0005` 与服务端 `0001`）/ `"not_connected"` → **立即**将 `ActionPlanner` 从 `Requesting*` 重置回 `Idle`；
    - `err.kind === "timeout"` → 触发 `SyncWar(ReconnectionRequest)` 对账（**若该 `SyncWar` 在活连下自身也失败，仍须重置回 `Idle`**）；
    - `SyncWar` 响应 `status === SyncStatusId.Synchronized` **或 `status === SyncStatusId.NoError` 且 `executedActionsCount` 等于本地 `executedActionsCount + cachedActionsCount`（[MpwModel.ts:1387](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/model/MpwModel.ts#L1387)）** → 将 `ActionPlanner` 重置回 `Idle`；
    - `err.kind === "disconnected"` → 不在 `catch` 发请求，交由重连 + 自动登录恢复钩子的 `SyncWar(ReconnectionRequest)` 统一处理；
    - **实例与状态守卫**：上述 `catch` 与 `SyncWar` 解锁分支执行前必先校验 **`getWar() === war && war.getIsRunning() && !war.getIsEnded()`**，且仅在 `ActionPlanner` 仍处于 `Requesting*` 态时重置回 `Idle`（防止玩家退局/切局后迟到超时误发 `SyncWar` 或清空新战局选中态）。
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
    readonly apply? : SyncApply<K, R>;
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
    const { apply, ...reqOptions } = options ?? {};
    const commit = (data: unknown): void => {
        _commitSync(msgName, data as never, _responseCommitters.get(msgName), apply);
    };
    return await Networks_Manager.request(msgName as never, payload as never, {
        ...reqOptions,
        onResponseCommit : commit,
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
| **删除** | `MsgUserLoginFailed`、`MsgUserSilentLoginFailed` | M2 | 改由 `AppCore` 自动重登走 `Networks_Retry.requestWithRetry` + `try/catch`：**① `error.kind === "business_error"`（且排除 `ExeUserLogin_DoExecute_0004` / `ExeUserSilentLogin_0000`）时调 `_resetToLogin()`；② `error.kind === "timeout"` 或 `"system_error"` 且仍满足活连未登录（`_hasOnceWentToLobby && !Users_Model.getIsLoggedIn()`）时调 `Networks_Manager.forceReconnect()` 触发干净重连与下一轮自动重登（防永久卡死“已连未登录”僵尸态，同时绝不把战局中玩家踢回登录页）；③ `"disconnected"` / `"not_connected"` 静默交由下次 `NetworkConnected` 自动重试** |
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
| **M0** | Kestrel WS 传输现代化（**可独立上线**）+ `Twgs.Tests` | Kestrel `Http1AndHttp2` + `ListenAnyIP` + `/health` + `ServerConfigurationManager → UseOrleans → NetService/WarValidator`（Kestrel 自动最后启动）+ `UseWebSockets` 先于 `UseResponseCompression` + `long _gateState` + 并发 `closeGracefully` + `BoundedChannel(512)`/`_queuedBytes` 16MB + 固定 `15s` WS 写超时 + `PeriodicTimer`（仅未登录连接 `60s` 空闲踢除，已登录交 RFC 6455 Ping/Pong）+ `Timer.cs` UTC + 建 `Twgs.Tests` | 0 | 0 | 0 |
| **M1a** | `tw.v2` 协商切 8B 帧头 + 边界 Wire-Level v1 适配 + `NetEndpoints` / `RpcContext<TS>` + 构造期编码 `RpcResult<TS>` + `NmhPublics` fallback + HTTP/2 `/api/public/*` 底座 | 4 处 Proto + `0000–0005` + `NetEndpoints.Generated.cs`（含 `FrozenDictionary`-backed `NetMsgCodeOf<TS>` 与过渡 `createNetPacket(this MessageContainer)`，保留 `MessageContainerAccessor.cs`）+ `NetHandlerRegistry`（`Func<TC, RpcContext<TS>, Task<RpcResult<TS>>>`、`MsgCommonHeartbeat` `maxBurst: 3`）+ `Sec-WebSocket-Protocol: tw.v2` 协商与 `NetClientConnection` ~30 行 Wire-Level v1 适配（`isV2 ? len<8 : len<2`、16B 头预留 + 缺 field `1` 丢弃）+ 10 行 `NmhPublics` `switch (msgCode)` fallback（**280 个 `Nmh*.cs` 零改动**）+ 单一 `NetPacket`（无 `PooledPacket`）+ `[SerializationConstructor]` 构造期编码 `RpcResult<TS>`（含 `NetPacket` / `AlreadyReplied`）、`RpcReplyTarget.DispatchSeq`、共享 `INetService.emitRpcResult` & 泛型 `pushAsync<TS>` & 100% Turn 锁内 `RpcReplyGrainCallFilter`（校验 `MsgCode`）+ Kestrel HTTP/2 `/api/public/*` 通用中间件（`UseCors()` 先于 `UseRateLimiter()`、`AllowAnyOrigin().WithExposedHeaders("Retry-After")` 零 `Vary: Origin`、`UseForwardedHeaders` 可信 `KnownNetworks` 写 `RemoteIpAddress` 供限流与 WS 共用、`404` `no-store`、`AddResponseCompression` 追加 `"application/x-protobuf"`）+ 前端 `WebsocketConnection (tw.v2)`/`Manager`（保留 `MsgCommonServerDisconnect` 禁重连、暴露 HoL 状态、无写专属探活钩子）/`HttpClient.ts`（仅公开通道） | 0 | 0 | 0 |
| **M1b** | 前端同步 RPC 底座、守卫式三阶段 Push 管线、`transport` 隔离与作用域 ESLint | 无 | 0 | 0 | 0 |
| **M2 ⭐** | 纯 `ReadResource`（`git mv` 保留 `LegacyReadResource.ts`）+ IDB v9 全表 `{ raw: true }`（删 `_cache`、范围扫描、零依赖 `yieldToMainThread()` 分帧解码、`upgradeLegacyMany(chunkSize = 200)` 批量原子 CAS）+ `HttpClient` 首域 + 样板域（`Misc`/`Users`/`NormalMap`/`Mm`）【评审停靠点；可独立上线】 | 一次性重写为 `RpcResult<TS>` `*Handlers.cs`（删本域 `Nmh*.cs`/`NmhPublics` 分支/`NetRequestLimiter` 条目；4 个已迁 HTTP 的 NormalMap 纯只读 WS 入口暂留 `NmhPublics` fallback 至 M9 退役；Login `replyNow` + 9 推、摘要标志位、Bug #1、单份规范缓存共 18 处）；`GrainNormalMap` 删重复摘要缓存与 `_encodedMsgMapGetRawData`，并在**所有**写操作落库/原子写盘（严格单调 `modifiedTime`）后 `await` 传入编码字节给 `GrainNormalMapManager`（同时服务 HTTP & WS），`exeMmReviewMap` 先原子写盘再 `await` 回写，`updateOnWarMapSearchInfoChanged` 同步更新 `mapModifiedTime` 与失效 `NormalMapRaw` LRU、先落库 `DataVersion` 再广播；开放 `/api/public/normal-maps/*`（`brief-snapshot` 仅含 `isEnabled` 短 TTL、`brief-batch` `no-store`、`enabled-versions` `public, no-cache` + 内容哈希弱 `ETag` `W/"<XxHash64>"`、`{id}/brief`、`{id}/raw` 经 `tryGetMapModifiedTime` 直读磁盘裸 `MapRawData` + 有界 LRU/single-flight，`404` `no-store`）；`MapTag` 与 `MsgUserGetPublicInfoArray` 留守 WS，后者单次 SQL + 字段 3（`Users_Proxy` 经 `UserPublicInfoResource` 自动分块）；前置配 **Cloudflare Cache Rule** | 54 | 12 / 删 1 | 2 / 3 |
| **M3** | `Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GM`【可独立上线】 | 一次性纯返回 `*Handlers.cs` + `GrainChat*` + Bug #2/#3；开放并切 4 类榜单（5 端点：`mrw-rank`、`spm-overall` 先验 `configVersion`、`campaigns/...`、`roguelike/{campaignId}/leaderboard` 先验 `checkIsCampaignEnabled` + 有效 `mapId`）到 `/api/public/*`（5 个对应 WS 入口暂留 `NmhPublics` fallback 至 M9 退役） | 26 | 5 / 0 | 0 / 6 |
| **M4** | `Mcr` + `Mfr` + `Ccr`【可独立上线】 | 一次性房间 `RpcResult.WithPushes` `*Handlers.cs`（**同步改造 `GrainMpwManager.create{Mcw,Ccw,Mfw}AndBroadcast` 去 `connectionId` 并返回开局广播载荷，由 `exeStartWar` 统一返回 `RpcResult.WithPushes` 解耦 M4/M6**）+ Bug #6 | 45 | 12 / 0 | 0 / 3 |
| **M5** | `Mrr` + `Mmr` + `At` + `Atr`【可独立上线】 | 一次性 `RpcResult<TS>` `*Handlers.cs` + `GrainAutoTourney` + Bug #5（4 锦标赛读因实时 WS 推送留守 WS） | 42 | 13 / 0 | 0 / 4 |
| **M6** | `Mpw` + `Ww` + `Replay`【可独立上线】 | `Immutable<WoContainer>` + 34 Executors `RpcResult.WithPushes`（`return` 前投递自动行动 + `_checkAndHandleAutoAction` 落库后自行推 `PlayerPushes`）+ Bug #4/#7；开放并切 `Replay`（`GrainReplayManager` 缓存编码 `ReplayInfo` 字节使活跃窗口 `info-batch`/`{id}/info` 0 SQL、**全部 3 处写路径均先落库再显式传 `infoVersion` 广播**、`info-bucket/{bucketId}` 淘汰/改版标脏且越界 `404 no-store`、仅 `minBucket < bucketId && bucketId < maxBucket - 1` 配长 TTL、`{id}/data`/`{id}/info` 先验 `1 <= replayId < nextReplayId`、`info-batch` `no-store`、`versions` `public, no-cache` + 内容哈希弱 `ETag` `W/"<XxHash64>"` + 客户端跨通道单调版本/delta 合并 + 分桶 `404` 降级 + 二次版本对账 + `getAllDataDict(IDBKeyRange.bound)` 范围读 + `upgradeLegacyMany(200)` + LRU/single-flight）/ `CoStatistics` 到 `/api/public/*`（5 个对应 WS 入口暂留 `NmhPublics` fallback 至 M9 退役；`ContinueWar`/`WatchContinueWar`/`SyncWar`/`HalfwayReplay` 留守 Kestrel WS） | 30 | 15 / 删 1 | 0 / 3 |
| **M7** | `Spm` + `Me` + `Campaign` + `Cm`【可独立上线】 | 入参 `Immutable<T>` + `RpcResult.Ok(s)`；开放并切 Campaign 地图 Raw（本地文件系统文件，先验 `checkHasCampaign` + `_checkHasMap`、`404 no-store`、草稿 `no-store`、严格单调 `modifiedTime` + 先原子写盘并更新缓存字节再广播）到 `/api/public/*`（2 个对应 WS 入口暂留 `NmhPublics` fallback 至 M9 退役；`SpmSave*`/`SpmGetReplayData`/`MeMapData*` 留守 Kestrel WS） | 44 | 14 / 删 3 | 0 / 4 |
| **M8** | `RogueLike` + `Rm`【可独立上线】 | 入参 `Immutable<T>` + `RpcResult.Ok(s)`；开放并切 RogueLike 地图 Raw（本地文件系统文件，先验 `checkHasCampaign` + `_checkHasLevel`、`404 no-store`、草稿 `no-store`、严格单调 `modifiedTime` + 先原子写盘并更新缓存字节再广播）到 `/api/public/*`（2 个对应 WS 入口暂留 `NmhPublics` fallback 至 M9 退役；`RlwSave` 留守 Kestrel WS）+ `onPushError` | 38 | 8 / 删 2 | 0 / 2 |
| **M9** | 最终收口与全量验收 | 切 `StrictRequireRequestId = true`，**退役 18 个 HTTP 已覆盖纯只读 WS 请求端**（删 18 个旧 `Nmh*.cs`、`CommonProto` 12 条改 `reserved 1;` + 6 条整条 `reserved`、`Mapping.ts` 清理），`FreezeAndValidate(true)` 100% 覆盖剩余 **262 条 WS RPC**；删 `NetClientConnection` ~30 行 Wire-Level v1 适配、空壳 `NmhPublics.cs`、`NetRequestLimiter.cs`、`MessageContainerAccessor.cs`、过渡期 `createNetPacket(this MessageContainer)`、fallback 与旧 `INetService.send`（保留 `DispatchSeq`） | 0 | 0 | 0 |
| **合计** | **全仓覆盖** | **底座 + M2–M8 按域一次性写成终态（每个 Grain 只改 1 次，零二次重写）+ M9 退役 18 个 HTTP 已覆盖只读 WS 入口并收口** | **279 + 删 1 = 280** | **79 + 删 7 = 原 86** | **2 + 25 = 27** |

### 6.2 逐里程碑施工卡片

#### M0 · Kestrel WS 传输现代化与永久 `Twgs.Tests`（沿用旧协议，零前端改动）
- **改动**：按 4.4 迁至 Kestrel 原生 `WebSocket`（`ListenAnyIP`、`HttpProtocols.Http1AndHttp2`、`KeepAlive 20s/15s`、`UseWebSockets` 先于 `UseResponseCompression`、`GET /health`、`ShutdownTimeout = 10s`、`await app.RunAsync()` 修复 PM2 `SIGTERM`、**严格按 `ServerConfigurationManager → UseOrleans → NetService (IHostedLifecycleService) & WarValidatorHostedService` 顺序注册，Kestrel `GenericWebHostService` 由 `WebApplicationBuilder.Build()` 自动追加最后启动，停服排空严格留在 `StoppingAsync`**）、`NetClientConnection`（`byte[4096]` + `PooledBufferWriter` + FIFO `BoundedChannel(512)` 与 **`_queuedBytes` 16 MB 双重背压 `abort()`** + **固定 `15s` WS 写超时** + 四态 `_closeState` + `CancelAfter(500ms)`）、`NetService`（`IHostedLifecycleService` + `long _gateState` + 并发 `closeGracefully()` + `PeriodicTimer`：**仅未登录连接做 `60s` 短空闲超时踢除，已登录连接完全交由 Kestrel RFC 6455 Ping/Pong `20s`/`15s` 保活，不误踢暂停应用心跳的 `hidden` 标签页**）与服务端 `Timer.cs`（直读 UTC 时间戳）；新建 `Twgs.Tests` xUnit 工程并加入 `TinyWarsGameServerCs.sln`。
- **验收**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`；`dotnet test Twgs.Tests --verbosity quiet`（覆盖分片重组、异常归还、`BoundedChannel(512)` 与 `_queuedBytes` 16 MB 触发 `abort()`、固定 `15s` 写超时、**未登录连接 `60s` 空闲踢除而登录态连接不因无业务帧被误踢**、**`ServerConfigurationManager` 先于 Silo 启动且 `NetService.StoppingAsync` 执行期间 Kestrel 与 Silo 均仍存活**、**停服先置 `StoppingFlag` 拒绝新握手（`503`）+ `HandleWebSocketAsync` 登记后双检防 TOCTOU + `DrainHandlersAsync` 完成后再播 `MsgCommonServerDisconnect`**、单原子门控并发停机与空载零等待、并发 `closeGracefully()`、`PeriodicTimer` 取消、`Timer.getCurrentTimestamp()` UTC 对齐、`updateOnLogout`、`/health == 200`）；旧客户端零改动连入验收。*建议先独立部署验证 TLS、反代与 PM2 10s 停机。*

#### M1a · `tw.v2` 协商切 8B 帧头、边界 Wire-Level v1 适配、`NetEndpoints` / `RpcContext<TS>`、构造期编码 `RpcResult<TS>`、`NmhPublics` fallback 与 HTTP/2 `/api/public/*` 底座
- **改动**：
  - `TinyWarsExternals` 落地 3.2（4 处 Proto + `ProtoGenerator` 重编跑 `publish.bat`，生成 `NetEndpoints.Generated.cs` 含 `NetMsgCodeOf<TS>`、`s.toRpcResult(...)` 与过渡期 `createNetPacket(this MessageContainer)`，**保留 `MessageContainerAccessor.cs` 至 M9**）与 3.3（错误码 `0000–0005`）；
  - 服务端落地 4.1–4.5（单一不可变 `NetPacket`、`RpcReplyTarget` 含永久单调 `DispatchSeq`、`PushInstruction`、`IRpcEmitResult`、Orleans 9 `[GenerateSerializer]`/`[SerializationConstructor]` 兼容且持 `NetPacket`/`IsAlreadyReplied` 且对 `SyncOtherTabsUserId`/`Pushes` 均守卫 `isSuccess` 的构造期编码 `RpcResult<TS>`、共享 `INetService.emitRpcResult`/`replyNow`、泛型 `pushAsync<TS>`、100% Turn 锁内 `RpcReplyGrainCallFilter` 并校验 **`emit.Packet.MsgCode == target.ExpectedMsgCode`**、返回 `Task<RpcResult<TS>>` 的泛型 **`RpcContext<TS>.dispatchAsync`** 与早发编排专用 `replyNow`、`AddProtobufSerializer()` 仅服务大入参 `Immutable<TC>`、`NetHandlerRegistry`（`Func<TC, RpcContext<TS>, Task<RpcResult<TS>>>`）含 `MsgCommonHeartbeat` `maxBurst: 3` + 单调时钟双桶限流 + `Sec-WebSocket-Protocol: tw.v2` 协商与 **`NetClientConnection` ~30 行 Wire-Level v1 适配（`isV2` 标记、`isV2 ? len<8 : len<2` 帧长守卫、16B 出站头预留、缺失 field `1` 丢弃，统一汇入 10 步管线）** + Step 6/7 显式发 `FrameKind.SystemError` + 10 步统一入口严格 `flags & 0xFC == 0`、Step 10 全请求登记/清理 `DispatchSeq` 并补调 `emitRpcResult` 及 **`requestId > 0`** 守卫）；
  - **保持全部 280 个旧 `Nmh*.cs`、`MessageContainerAccessor.cs` 与既有 `createNetPacket()` 调用点零改动**（无需临时批量改名脚本），仅将 `NmhPublics.cs`（346 行）改为 `switch (msgCode)` + `cSpan` fallback，并删 487 死项在 `NetRequestLimiter.cs` 中的条目；
  - 装好 Kestrel HTTP/2 `/api/public/*` 通用中间件底座（**`app.UseWebSockets()` 先于 `app.UseResponseCompression()`**、**`app.UseCors()` 先于 `app.UseRateLimiter()`**、**静态 `AllowAnyOrigin().WithExposedHeaders("Retry-After")` 零 `Vary: Origin`**、**`UseForwardedHeaders` 可信 `KnownNetworks`（Cloudflare CIDR / 本机 Nginx）写 `RemoteIpAddress` 供限流与 WS 共用**、**`AddRateLimiter` 双档命名策略（轻量内存/CDN 档宽裕突发 + 重型 MySQL 回源档）**、**`404`/错误响应强制 `Cache-Control: no-store`**、**`AddResponseCompression` 显式追加 `"application/x-protobuf"` 至 `MimeTypes`**）；
  - 前端删 487 死项，落地 `Logger.checkIsLogEnabled()`、`HttpClient.ts`（仅公开 `/api/public/*` 纯 `GET`，无 Auth/Cookie/手写 `If-None-Match`）、`WebsocketConnection.ts`（`new WebSocket(url, "tw.v2")` + 8B 帧头 + `(flags & 0xFC) === 0` 校验）与纯净 `Manager.ts`（含 `onAnyPush`、`onResponseCommit` `try/catch → reject`、**保留 `MsgCommonServerDisconnect` 传输级禁重连拦截**、**暴露 `hasSlowWriteInFlight()` / `getSocketBufferedAmount()`（无写专属 `8–10s` 探活钩子）**、超时统一零解码丢弃、M1–M8 `reqId === 0` 限流静音、DEV `__TW_NET_INSPECTOR__` 与 `@deprecated send`）。
- **验收**：核查两份 `publish.bat` 全量日志与生成 diff；`dotnet build` + `dotnet test Twgs.Tests`（**验证 `tw.v2` 协商与 `NetClientConnection` ~30 行 Wire-Level v1 适配在 4–5B 短空 `C` 帧（`MsgCommonHeartbeat`/`MsgCommonLatestConfigVersion`）、已迁移/未迁移域、>2 MB 大包与缺失 field `1` 入站及广播下均零故障、`requestId == 0` 与 `requestId > 0` 均经 `DispatchSeq` 认领不重复发包且不多发 `0002`、发起连接在 DB 落库期间断开时仍严格单次发出 `syncOtherTabs` 与 `pushes`（零丢推、零双推）、`isSuccess == false` 同时抑制 `syncOtherTabs` 与 `Pushes`、Step 6/7 限流/鉴权回 `FrameKind.SystemError`、`NetHandlerRegistry` 重复注册/互斥选项/`maxBurst < 1` 校验、`MsgCommonHeartbeat` `maxBurst: 3` 及 `migrated ∪ fallback == AllRequestMsgCodes`；验证 `Func<TC, RpcContext<TS>, Task<RpcResult<TS>>>` 编译期穷尽拒绝漏返/早退穿透/错配 `TS` 且 Filter 拦截 `MsgCode != ExpectedMsgCode`；真实单进程 Orleans Silo 验证：`RpcResult<TS>` Orleans 9 序列化往返正常、构造期编码对非 Filter 调用方无活可变对象泄漏、100% Grain RPC 经 `ctx.dispatchAsync` 在 Turn 内严格保序 `burst=2`、`RequestContext.Remove` 零泄漏、Grain 抛异常不发出任何包、单读者 `SendLoopAsync` `> 4 KB` 局部租借归还、及 `reqId == 0` 过渡路径**）；客户端 `npm run check`、`HttpClient` 单测、适配 3 个引用 `MessageContainer.ts` 的测试（`infra-batch1`、`network-lang-store`、`notifications-dispatcher` L705）并完成 `tw.v2` 8B 帧头冒烟。

#### M1b · 前端同步 RPC 底座、守卫式三阶段 Push 管线、`transport` 隔离、桥接层与作用域 ESLint
- **改动**：落地 `Retry.ts`（支持 WS 与 HTTP `429 Retry-After`）、`LegacyEventSink.ts`、`Rpc.ts`（`registerCommitter` + `registerPushRoute` + **`_migratedPushMsgSet` 门控** + **`errorCode === 0` 守卫与 `onPushError`** + `onPushEffect` + `SyncApply<K, R>`）、`DomainReadModelRegistry` 按 `transport: "ws" | "http-public"` 隔离断线/登出中止、`LegacyCommandBridge.ts`（`LegacyUiShell` 注入 sink；`legacyModelCommand` 任意 `NetworkRequestError` 均派发 `failedEvent`）；更新 `AppCore.ts`、`src/internal.ts`、`AGENTS.md` 禁手改清单；配置 `eslint.config.ts` 开启 `no-floating-promises` + `no-misused-promises` 覆盖 `src/networks/**`、`src/appSessions/AppCore.ts`。*至此 M1 底座可按后端先发、前端后发（回滚仅限客户端先回滚）独立上线。*
- **验收**：`npm run check` + ESLint + 单测覆盖 **`_migratedPushMsgSet` 未迁移域零提前/零双派发**、**带非零 `errorCode` 纯推送仅进 `onPushError` 不发成功事件**、**`MsgCommonServerDisconnect` 立即禁用自动重连**、**`30s`/`60s` 写超时 reject `kind: "timeout"` 并零解码丢弃迟到回包**（`hasSlowWriteInFlight()` / `getSocketBufferedAmount()` 供 M2 `TimerModel` HoL 防护）、`DomainReadModelRegistry` 断线/登出绝不中止 `"http-public"`、`registerCommitter`（重复抛错/退订）、三阶段 Push 顺序与单次 `emitCommitted`、先删 pending 再 `onResponseCommit`（且 `onResponseCommit` 同步抛错会 `reject` 不挂起）、`LegacyEventSink` 抛错隔离、TS 类型拒绝 `async apply`、`maxAutoRetryWaitMs` fail-fast、M1–M8 `reqId === 0` 静音、`forceReconnect()`、DEV 环形缓冲、`LEGACY_EVENT_NAME_OVERRIDES` 7 项、`legacyModelCommand` 全错误解锁，及 `internal-modules`、`app-core-bootstrap`。

#### M2 · ⭐ 纯 `ReadResource`、`LegacyReadResource.ts` 过渡、IDB v9 全表 `{ raw: true }`（删 `_cache`、范围扫描、零依赖分帧与分块 CAS 升级）、`HttpClient` 首域与样板域（`Misc`/`Users`/`NormalMap`/`Mm`）【评审停靠点；可独立上线】
- **前置配置**：上线前在 Cloudflare 配置 **Cache Rule：`URI Path starts with /api/public/` → `Eligible for cache` + 遵循源站 `Cache-Control`**。
- **后端**：`Misc`/`User`/`NormalMap`/`Mm` **一次性**重写为终态纯返回 `*Handlers.cs`（`reg.Map(NetEndpoints.MsgXxx, ...)` + `RpcContext<TS>` + `RpcResult<TS>`）并删除本域旧 `Nmh*.cs`、`NmhPublics` 分支与 `NetRequestLimiter` 条目（**4 个已迁 HTTP/2 的 NormalMap 纯只读 WS 入口暂留 `NmhPublics` fallback 至 M9 退役**，仅将 `NmhNormalMapGetBriefData*` 改调 `GrainNormalMapManager`）；多标签页写（含下沉的 `NmhUserSetNickname`）返回 `RpcResult.WithPushes`；Login 经 `ctx.replyNow(s)` 先回包再按需经 `pushAsync<TS>` 发 9 推、`getPublicInfoRawBytes()` + `getPublicInfo()` + `_invalidatePublicInfoCache()`、`PhMapNormalMapBriefData` 标志位、Bug #1（`MsgUserGetPublicInfoArray` **留守 WS** 并填入新增字段 3 `userPublicInfoArray`）；**`GrainNormalMapManager` 启动期一次 `StoreForMapExtraData.getAllDataDict()` 构建唯一权威内存 `_encodedBriefDataDict` 并懒缓存仅含 `isEnabled` 地图的预编码 `_encodedBriefSnapshot`，`WarMapSearchInfo` 增 4B `mapModifiedTime` 提供 `tryGetMapModifiedTime`（`GrainNormalMap` 删除重复的 `_encodedMapBriefData`/`_encodedMsgNormalMapGetBriefData`/`exeMapGetBriefData`/`_encodedMsgMapGetRawData`，且全部 `_persistMapExtraData()` / `_persistMapRawData()` 写操作均采用严格单调 `modifiedTime` 与原子临时文件 `File.Move(tmp, dst, overwrite: true)`，`await` 落库/落盘后再 `await` 传编码字节回写 Manager，`exeMmReviewMap` 亦先 `await` 原子写盘再 `await` 回写，`updateOnWarMapSearchInfoChanged` 更新 `mapModifiedTime`、标脏快照、失效 `NormalMapRaw` LRU 条目并 `await setDataVersion` 最后广播）**；**同步开放 `/api/public/normal-maps/*`（`brief-snapshot` 仅含 `isEnabled` 短 TTL、`brief-batch` `no-store`、`{id}/brief`、`{id}/raw` 经 `tryGetMapModifiedTime` 校验后直读磁盘裸 `MapRawData` + 有界 LRU/single-flight、`enabled-versions` `public, no-cache` + 内容哈希弱 `ETag` `W/"<XxHash64>"` + `GetTypedHeaders().IfNoneMatch` 弱比较；`404` 强制 `no-store`）**（`MapTag` 与 `MsgUserGetPublicInfoArray` 留守 WS，`MmGetReviewingMaps` 留守 Kestrel WS）。
- **前端**：落地 5.3（**将现有 `ReadResource.ts` `git mv` 为 `LegacyReadResource.ts` 供 M3–M8 的 72 处未迁调用与 4 个旧测试文件零改动过渡；编写全新 ~250 行零依赖纯 `ReadResource.ts`（`@deprecated` 重导出旧工厂）+ 按 `transport: "ws" | "http-public"` 隔离的上层 `defineDomainReadResource` + `mutationEpoch` 摘除在途且保护 `force: "restart"`** + `hydrate`、`IndexedDbAccessor.ts` 新增 `Store1.setMany` / **`Store1.upgradeLegacyMany(entries, chunkSize = 200)`** / **`Store1.getAllDataDict(range?: IDBKeyRange)`**（逐条 `decode` `try/catch` + 旧格式解压字节供批量升级复用）/ **`Store2.getAllDataDictForKey1` 改用 `IDBKeyRange.bound([key1, -Infinity], [key1, Infinity])` 范围扫描** / **零依赖 `yieldToMainThread()` 分帧解码（禁用依赖 `rAF` 且循环依赖的 `Timer_TimerModel.checkAndCallLater()`）** / 补齐 `onversionchange` / **彻底删除 `Store1`/`Store2` 的 `_cache` 与 `_hasCalledGetAllData`**、**保持 IDB v9 不升版本号，全部 19 个 Store 统一 `{ raw: true }` 惰性裸存并兼容读取旧 Gzip，单键 `getData()` 走单键 CAS、批量 diff 校验新鲜项走 `upgradeLegacyMany(chunkSize = 200)` 后台原地回写为 `{ raw: true }`**、`KeyedWriteBehindQueue`、`createVersionedIdbFetcher`、`RpcReadResource.ts`）；`UserPublicInfoResource` 保留微批 `0ms` 经 **WS `MsgUserGetPublicInfoArray`**（**`Users_Proxy.reqUserGetPublicInfoArray` 同步转调分块器，防 [AtSetInitialBracketsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/autoTourneys/mains/views/AtSetInitialBracketsPanel.ts#L265) 传 `> 100` ID 被拒**）、`NormalMap` 公开读（`getAllDataCount() < 100` 并行抢跑 `enabled-versions` + `brief-snapshot`；`count >= 100` diff 后若 `neededIds.size > 100` 仍回退 `brief-snapshot`；**`brief-snapshot` 返回后必与实时 `enabled-versions` 二次对账，跳过本地已新鲜项并将落后/缺失差量补入 `no-store` `brief-batch`，并做跨通道 wrap-safe 单调版本推进与在途 WS delta 回放合并**；`isLocalFresh` 含 `getHasMrwFogRule() != null`）切换 **`HttpClient`**；删 `TimerProxy.ts`、`gameConfigs/Gateway.ts`，3 旧壳入 `internalLegacy.ts`；5.4 单点 `registerCommitter`；落地无漂移 `TimerModel.ts`（`10s` 周期 / `visible` / `online` 单飞心跳，配 **`4s` RPC 超时**与 HoL 防护，零写专属反向钩子）；删 7 死 `Msg*Failed`（**`AppCore` 自动重登走 `requestWithRetry`：`business_error` 调 `_resetToLogin()`，活连 `timeout`/`system_error` 调 `forceReconnect()`，`disconnected`/`not_connected` 静默等重连**），仅留 `MsgUserSetDiscordInfoFailed`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（Login 9 推顺序、Filter 内 `syncOtherTabs` 零乱序、Bug #1、`GrainNormalMapManager` 零激活 `GrainNormalMap` 同时服务 HTTP/WS 及 `/raw`（0 SQL、原子 `.tmp` → `File.Move`、严格单调 `modifiedTime`、改图失效 `NormalMapRaw` LRU）且 `GrainNormalMap` 无重复摘要与 `_encodedMsgMapGetRawData`、`exeMmReviewMap` 与 `GrainNormalMap` 写操作原子落盘→落库 `DataVersion`→广播顺序、`brief-snapshot` 仅含 `isEnabled`、`brief-batch` `no-store`、`enabled-versions` `public, no-cache` + 内容哈希弱 `ETag` `W/"<XxHash64>"`（含 `If-None-Match: W/"..."` 与多 ETag 列表返 `304` 并回显头、重启后未变仍命中 `304`）、**`UseCors` 先于 `UseRateLimiter` + `Access-Control-Expose-Headers: Retry-After` + 双档限流 + 伪造 `CF-Connecting-IP` 防护**、`AllowAnyOrigin()` 零 `Vary: Origin`、`404` `no-store` 与 `application/x-protobuf` 压缩）；`npm run check` + ESLint + `read-resource`（含无全局副作用、`mutationEpoch` 摘除在途阻断 `coalesce`、保护 `force: "restart"`、`defineDomainReadResource`、**`yieldToMainThread()` 无 `requestAnimationFrame` 可完成、`getAllDataDict` 单条损坏不挂起、`upgradeLegacyMany(200)` 分块事务原子 CAS 不覆盖并发新写**、**跨通道 HTTP+WS 单调版本推进与 WS delta 合并**、快照二次版本对账与 `LegacyReadResource.ts` 旧用例全绿）/`auth-user-store`/`domain-read-models-m3`/`app-core-bootstrap`（**验证自动重登在 `disconnected`/`timeout`/`not_connected` 下绝不调用 `_resetToLogin()`，且活连 `timeout`/`system_error` 会调 `forceReconnect()` 摆脱僵尸未登录态**）+ 全链路联调（**验证浏览器 → 边缘走通 `h2`/`h3` 且公开 `GET` 零 `OPTIONS` 预检、命中 Cloudflare **`CF-Cache-Status: HIT`**、`Access-Control-Allow-Origin: *` 无 `Vary: Origin` 且暴露 `Retry-After`、源站/阿里云对 `application/x-protobuf` 启用 `br`/`gzip`、保持 IDB v9 多标签页零 `onblocked`、删 `_cache` 后登出无残留且 `Store2` 范围扫描无全表扫盘、旧 Gzip 兼容可读且后台分块 CAS 原地升级 `{ raw: true }`、冷/热/首日全量升级分流无主线程 `pako.deflate`、`10s`/`4s` 单飞心跳 + HoL 防护（`0000` 限流不重连、仅 `timeout` 重连、大包上传不误掐）与时钟零漂移**）；**停下待用户验收/独立上线后推进 M3–M8**。

#### M3 · `Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GM`【可独立上线】
- **改动**：6 域后端**一次性**重写为终态纯返回 `*Handlers.cs`（删除本域 `Nmh*.cs`/`NmhPublics` 分支/`NetRequestLimiter` 条目；**5 个已迁 HTTP/2 的纯榜单 WS 入口暂留 `NmhPublics` fallback 至 M9 退役**；多标签页写与 `GrainChat*` 返回 `RpcResult.WithPushes`、Bug #2/#3）；**开放并切 4 类榜单（5 端点：`lb/mrw-rank` → `MsgCommonGetRankList.S`、`lb/spm-overall?configVersion=` 先经 `GcManager` 校验合法性防词典无界增长、`campaigns/{campaignId}/leaderboard` 与 `campaigns/{campaignId}/maps/{mapId}/leaderboard` 先验 `checkIsCampaignEnabled` + 有效 `mapId` 防污染 `_mapLeaderboardDict`、`roguelike/{campaignId}/leaderboard` 先验 `checkIsCampaignEnabled`；非法一律 `404 no-store`）到 `/api/public/*`（规范 `MsgXxx.S` 字节直出）**；前端迁 6 域、5 `ReadResource`、6 旧壳入 `internalLegacy.ts`（`MsgGmSetUserPrivilege` 迁 `Users_Model.init()`）；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（含非法 `configVersion`/`campaignId`/`mapId` 返回 `404 no-store` 且不激活无效 Grain/不写入缓存词典）；`npm run check` + ESLint + `internal-modules`、`chat-store`、`mail-store`、`broadcast-changelog-store`、`domain-read-models-*` + 冒烟。

#### M4 · `Mcr` + `Mfr` + `Ccr`【可独立上线】
- **改动**：3 域房间后端**一次性**重写为终态 `RpcResult.WithPushes` `*Handlers.cs`（删除本域 `Nmh*.cs`/`NmhPublics` 分支/`NetRequestLimiter` 条目；**同步改造 `GrainMpwManager.create{Mcw,Ccw,Mfw}AndBroadcast` 去掉 `connectionId` 参数并返回 `MsgMpwCommonBroadcastGameStart` 推送载荷，由 `Grain{Mcr,Ccr,Mfr}Room.exeStartWar` 统一返回 `RpcResult.WithPushes(Msg*StartWar.S, isSuccess: true, pushes: [broadcastGameStart])`，彻底解耦 M4/M6 并保证 `StartWar` 回包严格先于开局广播**；修 Bug #6 失效房间单包 `ErrorCode = 0, RoomPlayerInfo = null`）；前端迁 3 域、12 `ReadResource`、3 旧壳入 `internalLegacy.ts`，删 3 死 `MsgMcr*Failed`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（房间 Filter 顺序、`Msg*StartWar` 严格先于 `MsgMpwCommonBroadcastGameStart` 与 Bug #6）；`npm run check` + ESLint + `internal-modules`、`domain-read-models-*` + 冒烟。

#### M5 · `Mrr` + `Mmr` + `At` + `Atr`【可独立上线】
- **改动**：4 域后端**一次性**重写为终态纯返回 `*Handlers.cs`（删除本域 `Nmh*.cs`/`NmhPublics` 分支/`NetRequestLimiter` 条目；多标签页写与 `GrainAutoTourney.exeAtSet*` 返回 `RpcResult.WithPushes`、Bug #5；**4 类锦标赛读因强实时 WS 推送留守 WS**）；前端迁 4 域、13 `ReadResource`（增量更新改 `updateIfPresent`）、4 旧壳入 `internalLegacy.ts`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（Filter 顺序、`exeAtSet*` 顺序与 Bug #5）；`npm run check` + ESLint + `internal-modules`、`domain-read-models-*` + 冒烟。

#### M6 · `Mpw` + `Ww` + `Replay`【可独立上线】
- **改动**：`GrainMpwWar` + 34 Executors **一次性**重写为终态纯返回 `*Handlers.cs`（删除本域 `Nmh*.cs`/`NmhPublics` 分支/`NetRequestLimiter` 条目；**5 个已迁 HTTP/2 的 Replay/CoStatistics 纯只读 WS 入口暂留 `NmhPublics` fallback 至 M9 退役**；入参 `Immutable<WoContainer>`、返回 `RpcResult.WithPushes<MsgMpwExecuteWarOperation.Types.S>`，**在 `return` 前直接投递 `checkAndHandleAutoActionRecursively()`**，且 **`_checkAndHandleAutoAction()` 在落库后自行遍历 `PlayerPushes` 调 `INetService.push`**；修 Bug #4 与 **Bug #7** `GrainReplayManager.cs:109-115`）；**开放并切 `ReplayData`（先验 `1 <= replayId < nextReplayId` + LRU + single-flight + 重型 MySQL 回源限流档）、`ReplayInfo`（`GrainReplayManager` 同步缓存活跃 10,000 条的编码 `ReplayInfo` 字节，使 `info-batch` 与 `{id}/info` 活跃窗口 0 SQL 仅窗口内已存在历史记录回源；**全部 3 处写路径 `addReplay`/`exeReplaySetSelfRating`/`exeGmUpdateReplayInfo` 均先 `await` MySQL 落库再调 `updateOnReplayInfoVersionChanged(replayId, replayInfo.getInfoVersion())`，修复窗口外历史录像广播 `InfoVersion = 0` 的 Bug**；按 1,000 条区间分桶 `info-bucket/{bucketId}`，改版与淘汰 `replayId - CacheCapacity` 标脏桶、严格只服务内存滑动窗口相交桶且越界 `404` + `no-store`，**仅 `minBucket < bucketId && bucketId < maxBucket - 1` 配长 TTL**；`info-batch` 强制 `no-store`、`versions` 强制 `public, no-cache` + 内容哈希弱 `ETag` `W/"<XxHash64>"`；客户端统一先拉 `versions` 拿 `[minActiveId, maxActiveId]` → `getAllDataDict(IDBKeyRange.bound(minActiveId, maxActiveId))` 范围读 + `yieldToMainThread()` 分帧解码 → 按桶缺口 `> 50` 走 `info-bucket`（**最老桶滑出窗口返 `404` 时优雅降级忽略/回退 `info-batch`，不 fail-fast 整表**）并做二次版本对账、跨通道 wrap-safe 单调版本推进/WS delta 合并与分帧 `setMany`，校验新鲜的旧 Gzip 走 `upgradeLegacyMany(chunkSize = 200)` 原地升级 `{ raw: true }`）、`CoStatistics` 到 `/api/public/*`**（`ContinueWar`/`WatchContinueWar`/`SyncWar`/`HalfwayReplay` 留守 Kestrel WS）；前端迁 3 域与 15 `ReadResource`（`ReplayInfoResource` 拆 `_replayInfoArrayAccessor`；**`MpwModel` 发送 `MsgMpwExecuteWarOperation` 的 `catch` 按完整错误矩阵解锁 `ActionPlanner` 回 `Idle`——`business_error`/`system_error`/`not_connected` 立即解锁、`timeout` 触发 `SyncWar` 并在 `Synchronized`/同计数 `NoError`/活连失败时解锁、`disconnected` 交由重连恢复，且必先校验 `getWar() === war && war.getIsRunning() && !war.getIsEnded()` 与仍处 `Requesting*` 态**；`HandleBoot` 显式传 `suppressErrorToast: true`；`updateOnMsgMpwCommonBroadcastGameStart` 走 `onPushEffect`；先迁 25 个 `Requesting*.ts`、`WarSessionController.ts`、`Users_Model`）；3 旧壳入 `internalLegacy.ts`，删 3 死 `MsgMpw*Failed`；Barrier `6→5`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（入参零 `Clone()`、迷雾视角、`ExcludeRequesterConnection`、Op N/N+1 顺序且无 `RequestContext` 泄漏、`_checkAndHandleAutoAction` 落库后推送 `PlayerPushes`、Replay 活跃窗口 0 SQL / 全部 3 处写路径先落库后显式传 `infoVersion` 广播 / 淘汰标脏 / 分桶越界 `404 no-store` / 仅 `minBucket < bucketId < maxBucket - 1` 长 TTL / `1 <= replayId < nextReplayId` 防穿透 / `info-batch` `no-store` / `versions` `public, no-cache` + 内容哈希弱 `ETag` `W/"<XxHash64>"`（含 `If-None-Match: W/"..."` 返 `304`）与 single-flight、Bug #4 与 Bug #7）；`npm run check` + ESLint + `internal-modules`、`active-war-store`、`war-session-controller`、`domain-read-models-*` + `versions` + `getAllDataDict(IDBKeyRange.bound)` 范围读、分桶 `404` 降级、跨通道 HTTP+WS 合并、分桶二次版本对账、`upgradeLegacyMany(200)` 原地升级与 `MpwModel` 全错误矩阵解锁 `ActionPlanner`（含退局/切局后迟到超时不误解锁/不误发 `SyncWar`）联调。

#### M7 · `Spm` + `Me` + `Campaign` + `Cm`【可独立上线】
- **改动**：4 域后端**一次性**重写为终态纯返回 `*Handlers.cs`（删除本域 `Nmh*.cs`/`NmhPublics` 分支/`NetRequestLimiter` 条目；**2 个已迁 HTTP/2 的 Campaign Raw 纯只读 WS 入口暂留 `NmhPublics` fallback 至 M9 退役**；上传大入参 `Immutable<T>`，出参 `RpcResult.Ok(s)`）；**开放并切 Campaign 地图 RawData（本地文件系统文件，`GrainCampaign` 缓存编码 `ReadOnlyMemory<byte>`；写盘强制严格单调 `modifiedTime`、`await` 原子写盘并更新缓存字节后再广播时间戳；先验 `checkHasCampaign` + `_checkHasMap`，否则 `404 no-store`，未启用草稿返 `no-store`）到 `/api/public/*`**（`SpmSave*`/`SpmGetReplayData`/`MeMapData*` 留守 Kestrel WS）；前端迁 4 域、14 `ReadResource`（写大包上传 `timeoutMs: 60_000`、`MeModel`/`SpmModel` 同步捕获 `userId`、增量更新改 `updateIfPresent`），拆 3 Barrier（`5→2`）；先迁 `BwCursorView.ts`、`WarSessionController.ts`、`MapPreviewActions.ts`，4 旧壳入 `internalLegacy.ts`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（含不存在 `campaignId`/`mapId` 返回 `404 no-store` 且不激活无效 Grain、同秒连续改图 `modifiedTime` 严格递增且先原子落盘后广播时间戳）；`npm run check` + ESLint + `internal-modules`、`single-player-dual-wars`、`domain-read-models-*`。

#### M8 · `RogueLike` + `Rm`【可独立上线】
- **改动**：2 域后端**一次性**重写为终态纯返回 `*Handlers.cs`（删除本域 `Nmh*.cs`/`NmhPublics` 分支/`NetRequestLimiter` 条目；**2 个已迁 HTTP/2 的 RogueLike Raw 纯只读 WS 入口暂留 `NmhPublics` fallback 至 M9 退役**；上传 `RlwSave` 入参 `Immutable<T>`，出参 `RpcResult.Ok(s)`）；**开放并切 RogueLike 地图 RawData（本地文件系统文件，`GrainRlwCampaign` 缓存编码 `ReadOnlyMemory<byte>`；写盘强制严格单调 `modifiedTime`、`await` 原子写盘并更新缓存字节后再广播时间戳；先验 `checkHasCampaign` + `_checkHasLevel`，否则 `404 no-store`，未启用草稿返 `no-store`）到 `/api/public/*`**（`RlwSave` 留守 Kestrel WS）；前端迁 2 域、8 `ReadResource`（同步捕获 `userId`、保持两阶段过关与 `saveWar`、`MsgRlwLevelClearValidated` 错误走 **`onPushError`**），拆 2 Barrier（`2→0`）；迁 `SpwTopPanel.ts:326`、`SpwWarMenuPanel.ts:175`、`AutoWarOpManager.ts:175` 失败恢复链；2 旧壳入 `internalLegacy.ts`，删 4 死 `MsgRlw*Failed`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（含不存在 `rlwCampaignId`/`levelId` 返回 `404 no-store` 且不激活无效 Grain、同秒连续改图 `modifiedTime` 严格递增且先原子落盘后广播时间戳）；`npm run check` + ESLint + `internal-modules`、`roguelike-*`、`domain-read-models-*`。

#### M9 · 最终收口与全量验收
- **改动**：服务端切 `StrictRequireRequestId = true`，**退役 18 个 HTTP 已覆盖纯只读 WS 请求端**（删除 18 个旧 `Nmh*.cs` 与仅服务 WS 的旧 `exe*` Grain 方法；更新 `CommonProto.proto`：12 个复用 `.S` 的消息删 `message C` 并将 `C c = 1;` 改为 `reserved 1;`、6 个裸字节返回消息 `123/404/524/525/564/565` 改为 `reserved` 并删对应 `Notifications_Mapping` 条目与旧 proxy 残余，重跑 `ProtoGenerator/publish.bat`）；`NetHandlerRegistry.FreezeAndValidate(requireFullCoverage: true)` 强制校验剩余 **262 条 WS RPC** 100% 覆盖；删 `NetClientConnection` ~30 行 Wire-Level v1 适配、空壳 `NmhPublics.cs`、`NetRequestLimiter.cs`、`MessageContainerAccessor.cs`、过渡期 `createNetPacket(this MessageContainer)`、fallback 分支与旧 `INetService.send(...)`（**保留 `RpcReplyTarget.DispatchSeq` 与 `_pendingEmitDispatches`**）；客户端删 `Networks_Manager.send()`/`getMessageName()`、`reqId === 0` 限流静音分支、**`_migratedPushMsgSet` 门控**、`LegacyReadResource.ts`、`CachedDataAccessor.ts`、`ReadResource.ts` 中 `@deprecated` 旧工厂重导出、`DomainReadModelRegistry.registerBarrierAccessor`；合并 `cached-data-accessor.test.mjs` 入 `read-resource.test.mjs` 并删旧文件；更新相关测试与 `AGENTS.md`/`.agents/skills/`。
- **全量门禁**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet` + `dotnet test Twgs.Tests --verbosity quiet`（**262 条 WS RPC 协议 100% 静态注册覆盖，另 18 个纯只读读接口已全量迁至 HTTP/2 `/api/public/*` 并退役 WS 请求端**、零 Legacy）；前端 `npm run check`、`npx eslint`（非 legacy 全覆盖）、`npm run build`、全量 `npm test`（终态 `83/58/25/79/0`、`Msg*Failed` 仅余 4 个）。

---

## 7. 进度跟踪、启动模板与精简避坑清单

### 7.1 里程碑进度跟踪表

| 里程碑 | 状态 | 备注 / 提交记录 |
| :---: | :---: | :--- |
| M0 · Kestrel WS 传输现代化（可独立上线）+ `Twgs.Tests` | `[ ]` | `ServerConfigurationManager → UseOrleans → NetService/WarValidator` + `StoppingAsync` 先置 `StoppingFlag`/双检防 TOCTOU + `UseWebSockets` 先于压缩 + 仅未登录 `60s` 空闲踢除 + `app.RunAsync()` + `long _gateState` + `_queuedBytes` 16MB + 固定 `15s` 写超时 + `PeriodicTimer` + `Timer.cs` UTC |
| M1a · `tw.v2` 协商切 8B 帧头 + 边界 Wire-Level v1 适配 + `NetEndpoints` / `RpcContext<TS>` | `[ ]` | 4 处 Proto + ~30 行 Wire v1 适配（`isV2 ? len<8 : len<2` / 16B 头 / 缺 field 1 丢弃）+ 保留 `MessageContainerAccessor` & `createNetPacket()` 重定向 + `NetHandlerRegistry`（`Task<RpcResult<TS>>` / 心跳 `maxBurst: 3`）+ `[SerializationConstructor]` `RpcResult<TS>`（`isSuccess` 守卫 `Pushes`） / 全请求 `DispatchSeq` 认领与断连不丢推 / 共享 `emitRpcResult` & Filter `MsgCode` 校验 + Step 10 `requestId > 0` + HTTP/2 底座（`UseCors<UseRateLimiter`、`AllowAnyOrigin().WithExposedHeaders("Retry-After")`、`UseForwardedHeaders` 可信 `KnownNetworks` → `RemoteIpAddress`、双档限流、`404 no-store`、`application/x-protobuf` 压缩）+ 保留 `MsgCommonServerDisconnect` 禁重连 |
| M1b · 前端同步 RPC 底座、守卫式三阶段 Push、`transport` 隔离与 ESLint | `[ ]` | `_migratedPushMsgSet` + `errorCode===0`/`onPushError` + `onResponseCommit` `try/catch` + 暴露 HoL 状态（无写专属 `8–10s` 探活）+ `transport: "ws" \| "http-public"` + `SyncApply` + `legacyModelCommand` |
| M2 ⭐ · 纯 `ReadResource` + `LegacyReadResource.ts` + IDB v9 全表 `{ raw: true }` 分块 CAS + HTTP 首域 + 样板域 | `[ ]` | **CF Cache Rule 前置** + `defineDomainReadResource` + `yieldToMainThread()` + `getAllDataDict(range?)` + `upgradeLegacyMany(200)` + `GrainNormalMapManager` 唯一摘要缓存（18 处，全部写落库/原子写盘与严格单调 `modifiedTime` 后 `await` 回写、`brief-snapshot` 仅 `isEnabled`）+ `/raw` 经 `tryGetMapModifiedTime` 直读磁盘裸 `MapRawData` + 有界 LRU/single-flight + `brief-batch` `no-store` / `enabled-versions` `no-cache`+弱 `ETag` `W/"<XxHash64>"` + 跨通道单调版本/WS delta 合并 + 快照二次对账 + `10s`/`4s` 单飞心跳 + `AppCore` `requestWithRetry`/活连 `forceReconnect()`/仅 `business_error` 踢登录 + `MapTag`/批量用户留守 WS（`Users_Proxy` 分块）+ Bug #1；停靠验收 |
| M3 · `Chat`/`Broadcast`/`ChangeLog`/`Mail`/`Lb`/`GM` | `[ ]` | 一次性纯返回 `*Handlers.cs` + 4 类榜单（5 端点）`/api/public/*`（存在性/`configVersion` 守卫 `404 no-store`）+ `GrainChat*` + Bug #2/#3 |
| M4 · `Mcr`/`Mfr`/`Ccr` | `[ ]` | 一次性房间 `RpcResult.WithPushes` `*Handlers.cs` + 同步改造 `GrainMpwManager.create{Mcw,Ccw,Mfw}AndBroadcast` 解耦 M4/M6 + Bug #6 |
| M5 · `Mrr`/`Mmr`/`At`/`Atr` | `[ ]` | 一次性 `RpcResult<TS>` `*Handlers.cs` + `GrainAutoTourney` + Bug #5（4 锦标赛读留守 WS） |
| M6 · `Mpw`/`Ww`/`Rw` | `[ ]` | `Immutable<WoContainer>` + 34 Executors `return` 前投递 + `_checkAndHandleAutoAction` 推送 + Replay 活跃窗口 0 SQL / 3 处写先落库后传 `infoVersion` 广播 / 仅 `minBucket < bucketId < maxBucket - 1` 长 TTL / `1 <= replayId < nextReplayId` 防穿透 / `info-batch` `no-store` / `versions` `no-cache`+弱 `ETag` `W/"<XxHash64>"` + 跨通道合并 + `getAllDataDict(IDBKeyRange.bound)` 范围读 + 分桶 `404` 降级 + 分桶二次对账 + `MpwModel` 全错误矩阵解锁 `ActionPlanner`（实例/状态守卫）+ Bug #4/#7（私有快照留守 WS） |
| M7 · `Spm`/`Me`/`Campaign`/`Cm` | `[ ]` | 入参 `Immutable<T>` + Campaign 本地文件 Raw `/api/public/*`（`checkHasCampaign`+`_checkHasMap` 守卫、严格单调 `modifiedTime` + 先原子写盘并更新缓存再广播、草稿 `no-store`；`SpmSave*`/`MeMapData*` 留守 WS） |
| M8 · `RogueLike`/`Rm` | `[ ]` | 入参 `Immutable<T>` + RogueLike 本地文件 Raw `/api/public/*`（`checkHasCampaign`+`_checkHasLevel` 守卫、严格单调 `modifiedTime` + 先原子写盘并更新缓存再广播、草稿 `no-store`；`RlwSave` 留守 WS）+ `onPushError` |
| M9 · 最终收口与全量验收 | `[ ]` | 开 `StrictRequireRequestId` + 退役 18 个 HTTP 已覆盖纯只读 WS 请求端（12 条 `reserved 1;` + 6 条整条 `reserved`）+ `FreezeAndValidate(true)` 覆盖 262 条 WS RPC，删 ~30 行 Wire-Level v1 适配/`NmhPublics.cs`/`NetRequestLimiter.cs`/`MessageContainerAccessor.cs`/`createNetPacket(this MessageContainer)`/`LegacyReadResource.ts`/过渡层（保留 `DispatchSeq`） |

### 7.2 新会话启动提示词模板

> 请阅读 `docs/architecture/net-request-id-and-rpc.md` 并结合根目录 `AGENTS.md` 及 `.agents/skills/`，严格按照规格执行里程碑 **M0**（只做本里程碑范围，完成后运行本里程碑验证命令并更新文档进度表）。

### 7.3 精简避坑清单

- **Kestrel HTTP/2 `/api/public/*` + WS `tw.v2` 协商与 Cloudflare/阿里云双域**：`ListenAnyIP(port)` 配 `HttpProtocols.Http1AndHttp2`（**注意明文上游如本地 `DevelopmentA` 或纯 HTTP Nginx 反代会降级为 HTTP/1.1，M2 必在浏览器验收边缘 `h2`/`h3`**）；**`app.UseWebSockets()` 必置于 `app.UseResponseCompression()` 之前，`app.UseCors()` 必置于 `app.UseRateLimiter()` 之前（确保 `429`/`404`/`304` 均带 CORS 头）**；**M2 前置必配 Cloudflare Cache Rule（`URI Path starts with /api/public/` → `Eligible for cache` + 遵循源站 `Cache-Control`），否则无扩展名 API 100% 返回 `CF-Cache-Status: DYNAMIC`**；**`brief-batch`/`info-batch` 必强制 `Cache-Control: no-store`，`enabled-versions`/`replays/versions` 必强制 `Cache-Control: public, no-cache` + 内容哈希弱 `ETag` `W/"<XxHash64>"`（服务端用 `GetTypedHeaders().IfNoneMatch` 做 RFC 9110 弱比较并在 `304` 回显头，兼容动态压缩与 Cloudflare 强→弱降级；禁用 `max-age=10` 防回退，禁用手写字符串 `==`，禁用重启归零整数 `ETag` 防错误 `304`，前端 JS 绝不手写 `If-None-Match`）**；`/api/public/*` 无认证、无 Cookie，**必用静态 `AllowAnyOrigin().WithExposedHeaders("Retry-After")`（零 `Vary: Origin`，防 Cloudflare Free/Pro 忽略 `Vary: Origin` 导致跨源 CORS 缓存投毒，同时避免跨域 `fetch()` 读 `429 Retry-After` 恒为 `null`）**；**`AddResponseCompression` 必显式把 `"application/x-protobuf"` 追加至 `MimeTypes`**（防阿里云 `tiny-wars.com`/回源未命中明文传输）；**真实 IP 必经 `UseForwardedHeaders` 限定可信 `KnownNetworks`（Cloudflare CIDR / 本机 Nginx）统一写入 `RemoteIpAddress` 供 `AddRateLimiter` 与 WS `lastLoginIp` 共用**，严禁直接信任未经来源校验的 `CF-Connecting-IP` 防伪造绕过限流；**`/api/public/*` 限流须分轻量内存/CDN 档（宽裕突发防 M6 冷启动 10 桶并发自限 `429`）与重型 MySQL 回源档**；**全部未认证公开端点必做存在性/范围守卫（`configVersion`、`tryGetMapModifiedTime`、`checkIsCampaignEnabled`+`mapId`、`checkHasCampaign`+`_checkHasMap`/`_checkHasLevel`、`1 <= replayId < nextReplayId`），非法一律 `404 no-store` 防 OOM、无效 Grain 激活 DoS 与穿透 MySQL**；`AutoTourney` 4 接口、`MapTag`、`users/public-info-batch` 留守 WS（防无版本 TTL CDN 覆盖最新 WS 推送与 0% 命中组合查询）；`NormalMap`/`Campaign`/`Rlw` 地图 Raw 均来自本地文件系统文件而非 MySQL Blob（其中 `normal-maps/{id}/raw` 经 `GrainNormalMapManager.tryGetMapModifiedTime` 直读磁盘裸 `MapRawData` + 有界 LRU/single-flight，**0 次 `GrainNormalMap` 激活 / 0 SQL**；**全部 3 处写盘强制严格单调 `modifiedTime = now > prev ? now : prev + 1` 与原子 `.tmp` → `File.Move(overwrite: true)`，且先落盘并更新内存缓存再广播**）；`brief-snapshot`（~800 张，**仅含 `isEnabled` 地图**）由 `GrainNormalMapManager` 懒缓存预编码字节（短 TTL `max-age=300`，`GrainNormalMap` **所有**落库/原子写盘完成后 `await` 传入编码字节并删除重复摘要缓存与 `_encodedMsgMapGetRawData`，`exeMmReviewMap` 先原子写盘再 `await` 回写，`updateOnWarMapSearchInfoChanged` 更新 `mapModifiedTime` + 失效 `NormalMapRaw` LRU + 先 `await setDataVersion` 再广播），`ReplayInfo`（滑动窗口最高 10,000 条）由 `GrainReplayManager` 同步缓存编码字节（活跃窗口 `info-batch`/`{id}/info` 0 SQL，**全部 3 处写路径均先落库再显式传 `infoVersion` 广播**）并按固定 ID 区间分桶 `info-bucket/{bucketId}`（改版与淘汰标脏桶，**严格只服务与内存 `_replayInfoDict` 有交集的桶，越界直接 `404` + `no-store`，不查 MySQL 补齐历史表**），仅 **`minBucket < bucketId && bucketId < maxBucket - 1`** 配长 TTL（多留 1 桶缓冲防并发乱序跨桶缓存未满桶），最老部分桶与最新 2 桶均配短 TTL（`max-age=300`）；`GrainNormalMapManager` 启动期一次加载 `MapExtraData` 直出全量地图摘要，零激活 800 个 `GrainNormalMap`；带 `?v=` 必校验 `v == currentVersion` 才发 `immutable`（否则 `no-store` 防投毒），**所有 `/api/public/*` 的 `404` 与错误响应必强制 `Cache-Control: no-store`**（防 Cloudflare 3 分钟 404 负缓存污染新建 ID）；边缘 Brotli/Gzip 优先于 Kestrel 动态压缩；**`Program.cs` 必按 `ServerConfigurationManager → UseOrleans → NetService (IHostedLifecycleService) & WarValidatorHostedService` 顺序注册**（Kestrel `GenericWebHostService` 由 `WebApplicationBuilder.Build()` 自动追加最后启动，停服排空必留在 `StoppingAsync`）并调 `await app.RunAsync()`；**`StoppingAsync` 必先置 `StoppingFlag`（拒绝新握手 `503`），且 `HandleWebSocketAsync` 登记后双检 `IsStopping` 防 TOCTOU，`DrainHandlersAsync` 完成后再播 `MsgCommonServerDisconnect`**；`long _gateState` + 并发 `closeGracefully()`；**`PeriodicTimer` 仅对未登录连接做 `60s` 短空闲超时踢除，已登录连接全靠 RFC 6455 Ping/Pong（`20s`/`15s`）保活**；`BoundedChannel(512)` **叠加精确 `_queuedBytes` 16 MB 字节预算**（`TryWrite` 失败必回滚）；WS 写超时固定 `15s`；`Timer.getCurrentTimestamp()` 必直读 UTC；M1a 必用 `Sec-WebSocket-Protocol: tw.v2` + `NetClientConnection` ~30 行 Wire-Level v1 适配（**先判 `isV2` 再做帧长守卫：`isV2 ? len<8 : len<2`，绝不可丢弃 4–5B 空 `C` 的 v1 `MsgCommonHeartbeat`/`MsgCommonLatestConfigVersion`**；出站头最大 12B / 预留 16B，入站缺 field `1` 丢弃，统一汇入 10 步管线；RFC 6455 下支持服务端先发、客户端后发及客户端回滚，不可在客户端发 `tw.v2` 时单边回退服务端至 M0）。
- **`NetEndpoints` + `RpcContext<TS>` 真编译期类型安全（零编译器插件）**：`ProtoGenerator` 生成强类型 `NetEndpoint<TC, TS>`、`FrozenDictionary`-backed `NetMsgCodeOf<TS>`、`s.toRpcResult(...)` 与过渡期 `createNetPacket(this MessageContainer)`（**保留 `MessageContainerAccessor.cs` 至 M9，零临时批量改名脚本**），`NetHandlerRegistry.Map` 绑定 **`Func<TC, RpcContext<TS>, Task<RpcResult<TS>>>`**，**编译期真封死 `msgCode`/`TC`/`TS` 错配（Bug #5/#7）、漏返、早退穿透与错返**；`FreezeAndValidate()` 启动校验重复注册、互斥选项、`maxBurst < 1` 与（M9 起退役 18 个 HTTP 已覆盖纯只读 WS 请求端后的）**262 条 WS RPC 100% 覆盖**；`MsgCommonHeartbeat` 必配 `maxBurst: 3`（退役历史 `burst = 1`）；M1a–M8 未迁移消息及 18 个 HTTP 已覆盖只读入口直走 `NmhPublics` `switch (msgCode)` fallback，**绝不对 280 个旧 `Nmh*.cs` 做二次机械重写**。
- **单份规范 `MsgXxx.S` 缓存与拒绝双轨私有 HTTP**：WS `flags` Bits `2..7` 恒为 `0`（零自定义帧内压缩、零主线程解压、零 `PooledPacket` 与引用计数）；12 个缓存 Grain 仅存**单份 `MsgXxx.S` `ReadOnlyMemory<byte>`**（6 个公开域 8 处直供 `/api/public/*`，7 个 Grain 10 处直供 WS `NetPacket`，`GrainNormalMapManager` 共用且统一承载全量地图摘要与 Raw 版本校验，绝不同时存 `MsgXxx.S` + 裸领域结构）；11 个私有大读统一留守 Kestrel WS（零 CDN 收益、避开 CORS preflight 与 HTTP `GET` 副作用；如需下行压缩仅用 Kestrel 原生 `permessage-deflate` + `DisableServerContextTakeover = true`，并对 `< 4 KB` 及敏感认证帧强制 `WebSocketMessageFlags.DisableCompression`）。
- **100% Turn 锁内构造期编码 `RpcResult<TS>` 与 `RpcReplyGrainCallFilter`**：**严禁把 `RpcReplyTarget` / `connectionId` / `INetService` 回包 / `Action` 委托塞进 Grain 签名或返回对象**，也**严禁在 `RpcResult<TS>` 中存活的可变 `IMessage` 引用**；`RpcResult<TS>` 必带 `[SerializationConstructor]` + `init` 兼容 Orleans 9 `[GenerateSerializer]`，**且 `SyncOtherTabsUserId` 与 `Pushes` 均受 `isSuccess` 守卫**，`RpcResult.Ok`/`WithPushes` 构造期即同步 `ToByteArray()` 并持不可变 `NetPacket`（`MsgCode` + `Payload`，免疫非 Filter 调用方跨线程竞争）；Handler 统一经 **`return await ctx.dispatchAsync(...)`** 仅包裹单次目标 Grain 调用（仅登录 9 推编排用 `replyNow`），Filter 与 Step 10 共享 **`INetService.emitRpcResult`**（**全请求统一通过 `_pendingEmitDispatches.TryRemove(target.DispatchSeq)` 认领唯一发包权，与发起连接存活解耦——断开仅跳过 `reply`，仍无条件执行 `syncOtherTabs` 与 `pushes`，杜绝断连吞推或双推；M9 保留 `DispatchSeq`**），Filter 在 `await context.Invoke()` 前移除 `RequestContext`（不加 `ConfigureAwait(false)`），返回后以 `context.Result is IRpcEmitResult emit && !emit.IsAlreadyReplied` **校验 `emit.Packet.MsgCode == target.ExpectedMsgCode`**（防跨 Schema 静默错包）→ 认领 `DispatchSeq` → 尽力 `reply` → `IsSuccess ? syncOtherTabs` → `IsSuccess ? pushes`；`GrainMpwManager.create{Mcw,Ccw,Mfw}AndBroadcast` 在 M4 同步改造返回开局广播载荷以解耦 M4/M6 并保证 `Msg*StartWar` 严格先于 `BroadcastGameStart`；`GrainMpwWar` 在 `return` 前直接投递 `checkAndHandleAutoActionRecursively()` 且 **`_checkAndHandleAutoAction()` 落库后须自行遍历 `PlayerPushes` 推送**；过渡期 `target.RequestId == 0` 跳过 `tryMarkReplied(0)` 改走 `FrameKind.Push`，**Step 10 必守卫 `if (requestId > 0 && !hasReplied(requestId))`** 防每包多发 `0002`。
- **前端 `Networks_Rpc` 守卫、`10s`/`4s` 单飞心跳、停服禁重连与错误恢复边界**：M1b–M8 必保留 `_migratedPushMsgSet` 门控防旧 `send()` 回包双派发；Phase 1/2 必先校验 `getResponseErrorCode(data) === 0`（失败纯推送如 `MsgRlwLevelClearValidated` 仅走 `onPushError`）；**保留 `MsgCommonServerDisconnect` 传输级拦截并调 `setCanAutoReconnect(false)` 防停服重连风暴**；**禁止实现迟到写回包僵尸提交，也不设写专属 `8–10s` 早期探活或传输层业务超时回调**——半开死链统一由 `TimerModel` 既有 **`10s` 周期（`visible` 态）/ `visible` 切回 / `"online"` 单飞心跳（`4s` RPC 超时 + HoL 防护：查 `Networks_Manager.hasSlowWriteInFlight()` 与 `getSocketBufferedAmount()`，仅 `timeout` 触发 `forceReconnect()`，`0000` 限流绝不重连）**检测，写请求超时 `30s`/`60s` 后直接删除、reject `NetworkRequestError(kind: "timeout")` 并零解码丢弃迟到回包；**`MpwModel` 在 `MsgMpwExecuteWarOperation` 的 `catch` 中按完整错误矩阵解锁 `ActionPlanner` 回 `Idle`（`business_error`/`system_error`/`not_connected` 立即解锁、`timeout` 触发 `SyncWar` 并在 `Synchronized`/同计数 `NoError`/活连失败时解锁、`disconnected` 交由重连恢复，且解锁/发 `SyncWar` 前必校验 `getWar() === war && war.getIsRunning() && !war.getIsEnded()` 与仍处 `Requesting*` 态）；`AppCore` 自动重登走 `requestWithRetry`，`catch` 仅在 `error.kind === "business_error"`（排除 `0004`/`0000`）时调 `_resetToLogin()`，活连 `timeout`/`system_error` 必调 `forceReconnect()` 防僵尸未登录态**；`dispatchDecoded` 先删 `_pendingRequests` 再在 `try/catch` 中同步 commit（抛错则 `reject(error)`）；`SyncApply` 双重静态禁 `async`。
- **纯 `ReadResource`、`transport` 隔离、跨通道 HTTP+WS 防回退与保持 IDB v9 全表 `{ raw: true }`（彻底删 `_cache`、范围扫描、零依赖分帧与分块 CAS 升级，不引 TanStack）**：`ReadResource.ts` 保持零全局副作用；上层 `defineDomainReadResource` 强制传 `transport: "ws" | "http-public"`，**断线/登出绝不中止 `"http-public"` CDN 下载**；**M2 `git mv` 旧文件为 `LegacyReadResource.ts` 零改动兼容 M3–M8 的 72 处未迁调用与 4 个旧测试，M9 统一删除**；`mutationEpoch` 递增时摘除 `_inFlightMap` 并 `abort()`（保护显式 `force: "restart"` 不被更早竞态 Push 吞掉）；**彻底删除 `Store1`/`Store2` 的 `_cache` 与 `_hasCalledGetAllData`**（全 19 表统一由 `ReadResource` 作唯一 L1 缓存，根除登出残留与漏禁 Store）；**`Store1.getAllDataDict(range?: IDBKeyRange)` 逐条 `decode` 必包 `try/catch`（防单条损坏挂起），`Store2.getAllDataDictForKey1` 必用 `IDBKeyRange.bound([key1, -Infinity], [key1, Infinity])` 范围扫描（防全表扫盘）**；`NormalMap` 用 `getAllDataCount() < 100` 作冷启动抢跑且 diff `> 100` 仍回退 `brief-snapshot`，`ReplayInfo` 统一先拉 `versions` 再用 **`getAllDataDict(IDBKeyRange.bound(minActiveId, maxActiveId))` 范围读**与桶缺口 `> 50` 走 `info-bucket`（**最老桶滑出窗口返 `404` 必优雅降级忽略/回退 `info-batch`，禁止 fail-fast 整表**；按桶分帧解码 + `setMany`），**且快照/分桶落盘前必与实时 `versions` 二次对账（跳过已新鲜本地项、差量补入 `no-store` `*-batch`），HTTP 全量同步写版本号必按 `(next - cur) >>> 0 < 0x80000000` 单调推进并回放合并在途 WS delta**；**`Users_Proxy.reqUserGetPublicInfoArray` 必转调分块器（防 `AtSetInitialBracketsPanel` `> 100` ID 被拒）**；**热读 `Store1.getAllDataDict()` / 范围读必用零依赖 `yieldToMainThread()`（`scheduler?.yield?.()` / `setTimeout(0)`，禁用 `requestAnimationFrame` 且与 `src/internal.ts` L418→L551 冲突的 `Timer_TimerModel.checkAndCallLater()`）分帧解码；命中旧 Gzip 记录（仅版本 diff 校验新鲜项）批量经 `upgradeLegacyMany(chunkSize = 200)` 分块事务原子 CAS（`existing != null && existing.raw !== true`）后台原地回写为 `{ raw: true }`（杜绝覆盖并发新写并避免 10,000 次 fsync）**；**保持 IDB 版本 `9`（绝不升 v10 防多标签页 `onblocked` 白屏），全部 19 个 Store 统一 `{ raw: true }` 惰性裸存并兼容读取旧 Gzip（含 `StoreSpmWarSaveSlotFullData` 双重 Gzip）**，补齐 `database.onversionchange`；`NormalMapBriefData` `isLocalFresh` 必查 `getHasMrwFogRule() != null`；`KeyedWriteBehindQueue` 同步捕获 `userId`；`getSnapshot` 禁重排 LRU。
- **生成与环境规则**：改 `ProtoGenerator/index.ts` 先重编 `index.js` 再跑 `publish.bat` 并核 diff；`CommonProto.proto` 禁整读、`reserved` 仅数字；禁手改生成产物；PowerShell 5.1 用 `;` 不用 `&&`/`||`；临时迁移脚本放仓库外用后删除；后端回归测试统一进 `Twgs.Tests`；未要求勿 stage/commit。
