# TinyWars WebSocket 6 字节帧头（`requestId` + `msgCode`）与全链路 RPC 改造规格与里程碑蓝图

> **文档用途**：本文档为 TinyWars 跨三仓实施 **WebSocket 6 字节小端传输帧头 `[uint32 requestId (4B LE)][uint16 msgCode (2B LE)][C / S 裸 Protobuf 字节]`（彻底将 `MessageContainer` 移出线缆）+ `MessageContainer` `oneof payload`（对象从 ~2.36 KB 降至 ~32 B）+ `ProtoGenerator` 三产物代码生成（前端 `src/networks/NetProtocolMap.ts` 直接 `c.encode()` / `S.decode(body)` 并跳过生成 `MessageContainer.ts` / 292 个 `Msg*.ts` 壳文件，源码与生产包均零死外壳；服务端 `Twgs.Common/src/Proto/NetPacket.Generated.cs` 生成 `O(1)` `switch (msg.PayloadCase)` 版 `FromContainer` 与 292 个强类型 `s.toNetPacket()`，零 `CodedInputStream` 剥壳；服务端 `Twgs.MainServer/src/netMessageHandler/NmhPublics.Generated.cs` 280 路 `O(1)` `switch` 编译期强校验 100% 零遗漏并预留 `Dispatch<TRes>` 双签名演进且兼容 M1–M8 `requestId == 0`）+ 后端 `Orleans.Runtime.RequestContext` 隐式匹配（仅校验 `ExpectedMsgCode`，移除 `MsgCommonError` 隐式放行，`tryConsumePendingReply` 为唯一正确性防线，`RequestContext.Remove` 仅作为同执行流减负优化，`broadcast` / 批量 `send` 循环外提读取一次上下文）+ 入口 `WebSocketMessageCombinator` 分片重组（防代理分片大包超时，带最大消息上限）与 `O(1)` 读 6B 头直达生成版 `NmhPublics.tryCreateHandler(msgCode, cSpan)`（零手写 Protobuf 线缆解析，未知/纯推送/解析失败前置 `0004` 拒收；限流拒收附带服务端权威 `retryAfterMs`）+ 连接级 `_pendingReplies`（$O(1)$ 断线清理 + 单连接在途并发上限 `0005`）+ `_limiterLock` + `BoundedChannel` 单消费者发送泵（构造直持 `IHttpSessionClient`/`IWebSocket` 引用 + `Interlocked` `_closeState` 四态原子防并发关闭，区分 `closeGracefully()` / `abort()` / `onTransportClosed()`；`Program.cs` 将 `AddHostedService<NetService>` 移至 `.UseOrleans(...)` 之后并补 `SIGTERM` 信号处理保证逆序停机先广播与排空再停 Silo，`StopAsync` 超时补调 `AbortRemainingConnections()`、`OnTimerTick` 停服短路、停服中 `OnWebSocketReceived` 仅静默丢弃禁止裸 `SafeCloseAsync()`；全尺寸统一单 `WSDataFrame` 直发，取消 `<=64KB ArrayPool` / `>64KB 两段零拷贝`）+ 前端 `Networks_Manager.request()` + 强类型 `onPush(msgName, cb)` + `decodeResponsePayload` `try/catch` 防护 + `AppCore.ts` `unhandledrejection` 豁免 `NetworkRequestError` + 独立 `Networks_Retry`（`0000`/`0001`/`0005` 退避重试并优先采纳服务端权威 `retryAfterMs` + 仅包单次 `request()` 尝试的轻量并发闸门 `backgroundRequestLimiter` 防队头阻塞与重入死锁，取消盲猜令牌桶，适度放宽服务端已缓存只读限流桶，非末次尝试自动抑制 Toast，不对 15s `timeout` 5 连重试；并从 `NormalMapBriefData` 新增 `hasMrwFogRule`/`hasMrwNonFogRule` 治本消除冷缓存 `RawData` 拉取风暴）+ 外置声明式 `Networks_RpcReadResource` 收口 78 处网络读模型样板与旧 Egret `afterCommit` 兼容层 + 统一纯 `createReadResource` 状态机（显式 `coalesce` / `restart` 刷新策略取代隐式微任务 `_currentTick`、暴露 `getCacheKey` 适配 React `useSyncExternalStore`，并在 M9 退役 `CachedDataAccessor`）+ 取消 M0 机械重命名、消除 27 个手写透传 `*Gateway.ts` 与 ~79 个纯无状态透传写命令冗余包装（推广 `legacyRpcCommand`；含哈希/压缩/组装预处理的命令留在 `internal.ts`，既有旧壳 2 删 + 25 退化为 `internalLegacy.ts` 薄兼容壳，123 个旧面板零改动）** 的唯一权威技术规格与多里程碑执行蓝图。后续任意新会话只需结合根目录 `AGENTS.md` 及 `.agents/skills/`（`tinywars-proto-config-pipeline`、`tinywars-local-dev`）阅读本文档，即可按里程碑 **M1–M9** 独立施工与验收。
>
> **远期背景**：仓库计划接入 **React + Tailwind** 渲染非棋盘 UI（不做 URL 路由），Egret 仅保留战局棋盘与地图预览渲染。施工期间不并行开发其他功能、不中途上线，完工后前后端与协议统一上线，因此以架构纯净、改动面最小、领域层零污染为最高准则，同时确保每个里程碑都可独立编译、测试与运行。
>
> **涉及仓库（同级于 `d:\Project\TinyWars\`）**：
> - `TinyWarsExternals`：Protobuf 协议源（`CommonProto.proto`）、`ProtoGenerator` 代码生成器、错误码源与生成器
> - `TinyWarsGameServerCs`：.NET 10 + Microsoft Orleans 9.1.2 单进程 co-hosted Silo 服务端
> - `TinyWarsClientInVite`：Vite 8 + TypeScript 6 ESM 客户端

---

## 1. 核心架构不变量（Non-Negotiable Invariants）

以下决策已全部拍板，后续任意里程碑施工均必须严格遵守，不得私自折中或偏离：

1. **传输帧头、Proto 与 `ProtoGenerator` 双端代码生成（Transport Framing 与业务 Schema 解耦，`MessageContainer` 退出线缆）**：
   - 所有 WebSocket 二进制帧统一采用固定 6 字节小端帧头：`[uint32 requestId (4B LE)][uint16 msgCode (2B LE)][raw C 或 S protobuf bytes]`（上行载荷为裸 `MsgXxx.C` 字节，下行载荷为裸 `MsgXxx.S` 字节）。`msgCode` 复用 `MessageContainer` 的字段号（当前全仓最大值 `584`，远低于 `uint16` 上限 `65535`）；去掉两层嵌套的 `MessageContainer` / `MsgXxx` tag+length 后，每个帧比 `[4B][MessageContainer]` 方案还净省 2–6 字节。
   - `requestId == 0` 专留服务端主动推送（以及 M1–M8 过渡期前端旧 `Networks_Manager.send()`）；客户端 `request()` 上行维护全局单调自增 `uint32`（初始 `1`，回绕 `0xFFFFFFFF -> 1`，严格跳过 `0`，**严禁在重连/销毁连接时重置**）。
   - `NetMessage.MessageContainer` **不新增** `requestId` 字段，仅在 `.proto` 中继续充当 `msgCode` 注册表，**不再在线缆上传输**。
   - `CommonProto.proto` 在 M1 做五处精准改动：
     1. 消除全仓唯一“ACK + 异步推 N 单包”的查询特例：`MsgUserGetPublicInfoArray.S` 新增 `repeated User.UserPublicInfo userPublicInfoArray = 3;`，直接随响应返回数组。
     2. 退役无后端 handler 的死协议 `MsgGmDeleteSpmAllScoreAndReplay`：`MessageContainer` 中将字段 `487` 改为 `reserved 487;` 并删除对应 message 定义（同步清理后端 `NetRequestLimiter` 孤儿限流项及前端 `UserGameManagementPanel._btnDeleteAllSpmRank`），使 M1 只需生成一次 Proto 且自动生成的 `NmhPublics.Generated.cs` 100% 编译通过。
     3. 治本消除冷缓存排位图筛选风暴：`Map.NormalMapBriefData` 新增两个无 `[default = false]` 的可空布尔字段 `hasMrwFogRule = 12` 与 `hasMrwNonFogRule = 13`（利用 edition `2024` 显式存在性识别老客户端 IDB 缓存缺失），M2 起 `NormalMapModel.getNormalMapIdArrayForRankedMatch(hasFog)` 优先读取摘要标志位而无需全量拉取 `MapRawData`。
     4. **`NetMessage.MessageContainer` 改用 `oneof payload { ... }`**：将全部 292 个消息字段包进 `oneof payload`（所有 `reserved` 语句留在 `oneof` 外）：将存量 822 处 `new MessageContainer()` 的单对象内存从 ~2.36 KB 缩小到 ~32 B，结构上杜绝单个容器误填两条消息，且 C# 侧属性签名、`!= null` 检查与 `pbjs` 导出的 `MessageContainer.fields` 保持 100% 兼容。
     5. **服务端权威限流反馈**：`NetMessage.MsgCommonError.S` 新增无默认值的可选字段 `uint32 retryAfterMs = 2;`，供入口限流拒收时返回精确恢复毫秒数，取代客户端盲猜限流阈值。
   - **M1 扩展 `ProtoGenerator/index.ts`，一次性升级双端代码生成（三产物 + 跳过前端 293 个死外壳）**：
     1. **前端 `generateFilesForNetProtocolMap()` + 跳过 `MessageContainer.ts` / 292 个 `Msg*.ts` 外壳生成**：
        - 在 `ViteClientSchemaGenerator` 中直接跳过生成 `MessageContainer.ts`（约 570 KB）与 292 个外层 `Msg*.ts` 壳文件（约 1,336 KB），仅保留 `MsgXxx/C.ts` 与 `MsgXxx/S.ts`（全仓 `src/` 与 `tests/` 除 `Manager.ts` 与 `WebsocketConnection.ts` 外零引用这些外壳），生成时同步清理旧遗留外壳文件；不仅生产包零死代码，开发态 `tsc --noEmit`、IDE TSServer 与目录文件数也在 M1 立刻瘦身。
        - 生成扁平的 `src/networks/NetProtocolMap.ts`（与 `MessageCodes.ts` 同级，在 `src/internal.ts` 中导出为 `Networks_NetProtocolMap` 且位于 `Networks_Manager` 之前，**零 `../internal.ts` 导入**）：
          - 扁平 `NetRequestMap`（生成期直接剔除 10 个无 `C` 的纯推送消息）、扁平 `NetResponseMap` 与 `DecodedNetResponse`（`sData` 恒非空）；
          - $O(1)$ 强类型 `encodeRequestPayload(msgName, payload)` 返回 `{ msgCode, payload: cMessage.encode() }`，同时支持 `C` Protobuf 实例（`instanceof ProtoSchemaBase`）与 `CJson`，彻底省掉双层 `writer.fork().ldelim()`、`new MessageContainer()` 292 字段初始化与 `as any` 反射；
          - 对称 $O(1)$ `decodeResponsePayload(msgCode: number, body: Uint8Array): DecodedNetResponse | null`：直接 `RESPONSE_CODEC_MAP[msgCode].decode(body)`，无外/内层 tag 循环。
        - **取消原 `ViteClientSchemaGenerator` 对 `MessageContainer` 的 `_activeMessageData` 魔改**。
     2. **服务端 `generateFilesForServerNetPacket()`** -> 生成 `../../../TinyWarsGameServerCs/Twgs.Common/src/Proto/NetPacket.Generated.cs`：
        - 生成基于 `oneof payload` 的 **`O(1)` `switch (msg.PayloadCase)` 版 `NetPacket.FromContainer(MessageContainer msg)`**（跳表直达并直接调用 `s.encode()`，零线性判空、零 `CodedInputStream`、零外壳编码、零死前缀；若 `S == null` 则 `Debug.Assert` 报错并返回无效空包）；
        - 同时为全部 292 个 `S` 类型生成 1 行编译期强类型扩展方法 `public static NetPacket toNetPacket(this NetMessage.Types.MsgXxx.Types.S s)`，取代不安全的 `NetPacket.Create<T>(ushort msgCode, T sMsg)`，编译期 100% 杜绝 `msgCode` 与 `S` 错配。
     3. **服务端 `generateFilesForServerNmhDispatch()`** -> 生成 `../../../TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/NmhPublics.Generated.cs`（全仓 280 个 `Nmh*.cs` 实测 100% 遵循统一扩展方法签名 `this MsgXxx.Types.C action, INetService, IClusterClient, string`，包括 3 个使用 `using RequestType = ...` 别名的 `NmhMm*` 文件）：自动生成按 `ushort msgCode` 分发的 280 路 `O(1)` `switch`；日后在 `CommonProto.proto` 新增带 `C` 消息若漏写 `Nmh*` handler，**编译阶段直接报错**；并通过 `Dispatch` / `Dispatch<TRes>` 重载为后续新增或重构的纯 1:1 接口预留**显式返回 `Task<MsgXxx.Types.S>`** 能力（且 `Dispatch<TRes>` 在 `requestId == 0` 时直接 `conn.send(0u, ...)`，兼容 M1–M8 旧 `send()` 过渡期）。
     - `src/networks/NetProtocolMap.ts`、`Twgs.Common/src/Proto/NetPacket.Generated.cs` 与 `Twgs.MainServer/src/netMessageHandler/NmhPublics.Generated.cs` 均列入禁止手改的生成产物清单（同步更新 `AGENTS.md`）。
2. **后端 `Orleans.Runtime.RequestContext` + 仅校验 `ExpectedMsgCode` + 连接级单次原子销账（零领域层签名污染）**：
   - **必须使用 `Orleans.Runtime.RequestContext`**（**严禁使用裸 `AsyncLocal`**，后者无法稳定跨 Orleans Grain 激活边界传播），键值为 `[Immutable, GenerateSerializer] public sealed record RpcReplyContext(string ConnectionId, uint RequestId, ushort ExpectedMsgCode)`（位于 `Twgs.Common/src/Net/RpcReplyContext.cs`）。
   - 保持全仓 **280 个 `Nmh` handler、226 个 `IGrain*` 方法、34 个 `Twgs.Common` 战局操作执行器与 822 处 `send()` 调用签名 100% 不变**，业务与战局模拟层对 `requestId` 完全无感知，后端改造在 **M1** 一次性闭环。
   - **`_pendingReplies` 下沉到每条 `NetClientConnection` 实例**（`ConcurrentDictionary<uint, ushort>`，键为纯 `uint`），不再使用 `NetService` 级全局字典：消除跨连接锁争用与 `string` 复合键哈希，断线清理降为 **$O(1)$**；并强制**单连接在途并发上限**（`MaxPendingReplies = 64` 或 `128`），防止恶意客户端用慢请求堆积内存与 Task。
   - `_sendToConnection(targetConnectionId, msg)` 原子校验 4 个条件，全部满足才带 `ctx.RequestId` 发送；**`connection.tryConsumePendingReply(ctx.RequestId)` 为唯一正确性防线**，销账成功后的 `RequestContext.Remove(RpcReplyContext.Key)` **仅作为当前执行流内的减负优化**（C# `async` / Orleans 中 `RequestContext.Remove` 不会反向清除上层 `await` 恢复后的调用栈，后续发包依靠槽位已销账自动降级为 `requestId = 0`）：
     1. 当前 `RequestContext` 存在 `ctx` 且 `ctx.RequestId > 0`；
     2. `ctx.ConnectionId == targetConnectionId`（天然排除其他玩家与同账号其他标签页，物理杜绝迷雾视角/隐藏 CO 串包与多端双打标）；
     3. **`msg.msgCode == ctx.ExpectedMsgCode`**（**严格唯一匹配，已移除 `MsgCommonError` 隐式放行**：实测全仓 280 个 `Nmh` 与 37 个 Grain 0 处业务代码发 `MsgCommonError`，仅 `NetService` 入口守卫显式调用 `connection.send(requestId, ...)`；移除隐式放行可封堵 fire-and-forget 继承 `RequestContext` 后的潜在劫持口）；
     4. `connection.tryConsumePendingReply(ctx.RequestId)` 返回 `true`（严格一次性原子销账，随即在当前执行流执行 `RequestContext.Remove(RpcReplyContext.Key)`，后续发包自动走 `0`）。
   - 提供显式 `INetService.push(...)` 重载（无视 `RequestContext` 恒以 `requestId = 0` 发送）以及 `RpcReplyContext.Suppress()` 作用域，**全仓仅需处理 4 处“主回包前同步 `await` 执行且可能向同连接发送相同 `msgCode`”的内部方法**：`GrainMpwWar.checkAndHandleAutoActionRecursively()` 与 `Grain{Mcr,Mfr,Ccr}Room._deleteRoom()`。
3. **后端生成版裸 `S` `NetPacket` + `BoundedChannel` 单消费者发送泵（直持连接引用 + `_closeState` 原子四态 + `UseOrleans` 后注册 `StopAsync` 排空）+ 单 `WSDataFrame` 直发 + `_limiterLock`**：
   - 保留 **13** 个 Grain 中全部 **20** 处预编码缓存 `NetPacket` 字段/字典。全仓 `NetPacket` 仅由 `Utils.createNetPacket(MessageContainer)` 构造、仅由 `NetClientConnection` 消费，无落库或跨 Grain 传递；将其内部存储改为 **`(ushort msgCode, ReadOnlyMemory<byte> payload)`**（裸 `S` Protobuf 字节切片，无额外拷贝）。全部 **822** 处 `createNetPacket()` 调用点零改动：内部委托 `ProtoGenerator` 生成的 **`NetPacket.FromContainer(msg)`**（基于 `oneof payload` 的 `O(1)` `switch (msg.PayloadCase)` 跳表，直接调用 `s.encode()`，**0 次 `CodedInputStream`、0 外壳编码、缓存 `byte[]` 0 死前缀**，且 `S == null` 时 `Debug.Assert` 报错并返回无效空包）；同时生成 292 个强类型扩展方法 **`s.toNetPacket()`** 供后续新代码与缓存构造点直接省略 `new MessageContainer()` 与 `new MsgXxx()` 并编译期杜绝 `msgCode` 错配。
   - **修复 `checkAndUpdateLimiter` 既有并发数据竞争 + 权威 `retryAfterMs`**：为每条 `NetClientConnection` 的限流桶读写加极轻的 per-connection `lock`，杜绝并发请求同时读写同一 `double[2]` 数组；同时新增 `checkAndUpdateLimiter(NetRequestLimiter limiter, out uint retryAfterMs)` 重载（保留原 1 参数重载兼容全部 280 个 `Nmh*.cs`），拒收时按桶欠账精确返回恢复毫秒数，并可适度放宽服务端已做预编码内存缓存的只读查询限流桶。
   - 将 `NetClientConnection` 现有的 `ConcurrentQueue<byte[]> + _isSendingMsg`（在 `lock` 外清 `_isSendingMsg = false` 且不复查队列空，存在随机丢唤醒导致 RPC 超时的**既有致命竞态**）替换为 **`System.Threading.Channels.BoundedChannel`**（容量 `512` 或 `1024`，`SingleReader = true, SingleWriter = false`）单消费者发送泵；构造时直接持有 `IHttpSessionClient`（或 `IWebSocket`）引用（省去每帧反查 `_httpService.TryGetClient`）；`send()` 使用非阻塞 `TryWrite`，写满即打 Warn 日志并调用 `abort()` 踢掉慢客户端/半开 TCP 连接以防 OOM。
   - **用 `Interlocked` `_closeState` 四态原子状态机（`Open = 0 / GracefulDraining = 1 / Aborted = 2 / TransportClosed = 3`）协调 3 种连接生命周期方法与发送泵 `finally`**：保证 `WebSocket.CloseAsync()` 严格单次调用、绝不并发或重复关闭：
     1. **`Task closeGracefully()`**（返回带超时的排空任务，用于停服维护通知、踢人等需送达末帧的场景）：CAS `Open -> GracefulDraining`，只 `TryComplete()` + `clearPendingReplies()` + `_combinator.Clear()`，由单一发送泵带短超时（1–2s）排空残余帧并在 `finally` 中唯一调用 `WebSocket.CloseAsync()`；
     2. **`void abort()`**（慢连接队列满 / 心跳超时断链）：CAS 至 `Aborted`（若非 `TransportClosed`），立即 `TryComplete()` + `clearPendingReplies()` + `_combinator.Clear()` + 取消发送超时 CTS + 单次关 socket 打断阻塞中的 `SendAsync`；
     3. **`void onTransportClosed()`**（`OnWebSocketClosed` 客户端被动断连时调用）：原子切为 `TransportClosed`，执行 `clearPendingReplies()` + `_sendChannel.Writer.TryComplete()` + 取消发送泵 CTS + `_combinator.Clear()`，确保发送泵立即退出而不滞留等待，且**不重复调用 `WebSocket.CloseAsync()`**。
   - **停服广播与排空迁入 `IHostedService.StopAsync(CancellationToken)` 并修正 `Program.cs` 注册顺序与 `SIGTERM` 处理**：修正现有 `NetService.cs:471-489` 在同步 `void OnStopping()` 里调用关闭后立即同步执行 `_webSocketService.Stop()` 导致停服通知截断的 Bug，**修复 `Program.cs` 中 `AddHostedService<NetService>` 注册在 `.UseOrleans(...)` 之前导致的逆序停机冲突**——将 `AddHostedService<NetService>` 移至 `.UseOrleans(...)` 之后（另接 `.ConfigureServices(...)`），并补齐 `SIGTERM` 信号处理（改用 `await s_silo.RunAsync()` 或配合 `PosixSignalRegistration.Create(PosixSignal.SIGTERM, ...)`，确保 Linux/PM2/Docker 停机时 `StopAsync()` 确实执行），保证启动时 Orleans Silo 先就绪、**停机时 `NetService.StopAsync()` 第一个执行**：按严格顺序 `broadcast(MsgCommonServerDisconnect)` → 收集全部 `closeGracefully()` 任务 → `await Task.WhenAll(drainTasks).WaitAsync(TimeSpan.FromSeconds(2))`（**捕获超时/取消后补调 `AbortRemainingConnections()` 终止悬挂发送泵**）→ 退订定时器并 `await this._webSocketService.StopAsync()`，之后才停止 Orleans Silo。`OnTimerTick()` 顶部加 `if (this._IsOnStoppingCalled) { return; }` 防止停服期间误踢连接或调用正在关闭的 Silo。
   - **已核查 `TouchSocket.Http 3.0.26` `InternalWebSocket.SendAsync` IL：统一单 `WSDataFrame` 直发，取消 `<=64KB ArrayPool` / `>64KB 两段零拷贝`**：实测 `IWebSocket.SendAsync(ReadOnlyMemory<byte>, bool)`（`<SendAsync>d__31`）内部每次都会 `new WSDataFrame()` 并 `AppendBinary`（拷贝第 1 次到 `ByteBlock`），随后在 `SendAsync(WSDataFrame, bool)`（`<SendAsync>d__32`）再次 `new ByteBlock(frame.MaxLength)` 调用 `BuildResponse`（拷贝第 2 次）。因此 `ArrayPool` 反而变成 **3 次拷贝**，两段分片既不是零拷贝也不是零 LOH，还多一次系统调用且存在中途失败污染 `InternalWebSocket.m_isCont` 的风险。发送泵对全尺寸包统一预分配 `ByteBlock(6 + payload.Length)` 构造单帧 `WSDataFrame`（写入 6B LE 帧头与 `payload.Span`）后一次 `await this._webSocket.SendAsync(frame, endOfMessage: true)` 发出（M1 单测实测 `PayloadData` 读写位置/`SeekToStart()` 与 `Dispose()` 池归还行为）。
4. **后端入口守卫（`WebSocketMessageCombinator` 分片重组 + `O(1)` 读 6B 头 + 生成版 `NmhPublics`）**：
   - **入站分片重组与最大消息上限**：为每条 `NetClientConnection` 持有 `TouchSocket.Http.WebSockets.WebSocketMessageCombinator`（并设 `MaxInboundMessageBytes = 16 * 1024 * 1024`），在 `OnWebSocketReceived` 中同时处理 `WSDataType.Binary` 与 `WSDataType.Cont`——修复 `NetService.cs:696-708` 静默丢弃分片帧导致 Cloudflare 等代理分片大包上传（`SaveWar`/`MapRawData`）神秘超时的问题；超限直接清理组合器、回 `0004` 或 `abort()` 防 OOM。
   - **帧长校验与限流 $O(1)$ 读取**：要求 `span.Length >= 6`，直接 `BinaryPrimitives.ReadUInt32LittleEndian(span[..4])` 提取 `requestId`、`BinaryPrimitives.ReadUInt16LittleEndian(span.Slice(4, 2))` 提取 `msgCode`，切片 `cSpan = span[6..]`（**零手写 Protobuf 线缆解析器**）；触发全局限流 `getLimiterForAll()` 时直接回传带该 `requestId` 与权威 `retryAfterMs` 的 `MsgCommonError(Common_RequestTooFrequent_0001)`。
   - **前置强校验上行 `requestId > 0`（M9 开启）**：`StrictRequireRequestId = true` 时，收到 `requestId == 0` 的上行帧直接在解包 **之前**回 `MsgCommonError(NetService_OnWebSocketReceived_0000)` 拒收（M1–M8 期间为 `false` 放行过渡 `send()`）。
   - **直达生成版 `NmhPublics.tryCreateHandler(msgCode, cSpan)`（`0004` 前置拒收）**：同步调用由 `ProtoGenerator` 自动生成的 `NmhPublics.tryCreateHandler(msgCode, cSpan)` 直接 `MsgXxx.Types.C.Parser.ParseFrom(cSpan)`。若 `msgCode` 未知/纯推送返回 `null`，或抛出 `InvalidProtocolBufferException`，**在登记 `_pendingReplies` 之前**打 `Warning` 日志并直接回 `MsgCommonError(NetService_OnWebSocketReceived_0004)` 返回——彻底杜绝客户端畸形包误触发服务端 `LogError` 与 `0002` 告警。
   - **并发重复 `requestId` 与在途上限守卫（禁止回显冲突 `requestId`）**：若 `requestId > 0` 调用 `connection.tryRegisterPendingReply(requestId, msgCode)`——若为**重复 `requestId`**，打 `Warning` 日志并**立即以 `requestId = 0` 回传** `MsgCommonError(NetService_OnWebSocketReceived_0003)`（或断开违规连接），**严禁回显原 `requestId`**（否则误杀合法在途请求）、**严禁触碰已有合法槽位**；若为**超出单连接在途上限**，打 `Warning` 日志并回 `MsgCommonError(NetService_OnWebSocketReceived_0005)`（可携带当前未登记的 `requestId`）并 `return`。
   - **停服排空期间静默丢弃新入站帧**：`OnWebSocketReceived` 检测到 `_IsOnStoppingCalled == true` 时**仅直接 `return` 丢弃新入站帧，严禁绕过发送泵直接调用 `webSocket.SafeCloseAsync()`**，防止 `MsgCommonServerDisconnect` 尚未排空就被裸断连并触发客户端自动重连循环。
   - **自动生成 `NmhPublics.Generated.cs`（取代手写 `switch` 与反射测试，预留双签名演进）**：`ProtoGenerator` 根据 `CommonProto.json` 中所有含 `c` 字段的消息生成 `public static partial class NmhPublics`（漏写任何 `Nmh*` handler 直接编译失败），并通过 `Dispatch` / `Dispatch<TRes>` 重载兼容存量 280 个 `Task handle(...)` 与未来新增的显式返回 `Task<MsgXxx.Types.S>` 接口。
   - **异常与漏回包兜底**：`handleWithGuardAsync` 内部执行 `RequestContext.Set(...)` 并在 `finally` 中 `RequestContext.Remove(...)`（不在 TouchSocket 接收线程上设置）；`catch`（`0001`）与 `finally`（`0002`）通过 `(this.getConnection(connectionId) is { } conn) && conn.tryConsumePendingReply(requestId)` 一次查表完成存活校验与销账；`OnWebSocketClosed` 调用 `removedConnection?.onTransportClosed()` 完成 **$O(1)$** 断线清理并停止发送泵与分片组合器。
5. **前端 `Networks_Manager.request()`、强类型 `onPush`、`NetProtocolMap`、`try/catch` 解码、`unhandledrejection` 豁免与独立 `Networks_Retry`（权威 `retryAfterMs` 退避 + 单次尝试轻量并发闸门）**：
   - 使用 `ProtoGenerator` 生成的扁平 `NetRequestMap` / `NetResponseMap` 与 `encodeRequestPayload` / `decodeResponsePayload`（取代 290 项条件类型 `RequestMapping` 且直接跳过生成 `MessageContainer.ts` 与 292 个外层 `Msg*.ts`），编译期禁止对 10 个无 `C` 的纯推送消息调用 `request()`；支持入参直接传 `C` Protobuf 实例或 `CJson`（避免大包上传 `toJson() -> fromJson()` 双重深拷贝，且零 `as any` 反射）。
   - 新增按 `msgName` 强类型订阅的 **`Networks_Manager.onPush(msgName, callback)`**（返回退订函数），省去业务 `Model.init()` 中冗长的 `Networks_MessageCodes.MessageCodes.Msg*`（保留既有 `addListeners` 供过渡期与旧单测使用）。
   - 成功 `resolve(sData)`；所有失败（`"server_error" | "not_connected" | "disconnected" | "timeout" | "aborted"`）统一 `reject(NetworkRequestError)`（附带 `kind`、`msgName`、`requestId`、`errorCode?`、`response?`）。
   - **`AppCore.ts` `window.unhandledrejection` 豁免 `NetworkRequestError`**：显式识别预期内网络异常仅记录 `Logger.warn(...)`，绝不触发 `_showErrorText()` 弹全屏崩溃框或给管理员发私聊报错（同时 `_showErrorText` 发私聊带 `suppressErrorToast: true` 且静默 `.catch(() => {})`）。
   - 默认超时 `15_000 ms`（支持 `timeoutMs` 覆写，心跳用 `8_000 ms`，大包/存档可按需放宽到 `30_000–60_000 ms`），支持 `AbortSignal`，断线/销毁连接立即 fail-fast reject 全部在途请求。
   - **独立重试与流控模块 `src/networks/Retry.ts`（导出为 `Networks_Retry`）**：提供 `abortableSleep(delayMs, signal)`、`withRetry`、`requestWithRetry` 与轻量并发闸门 `createConcurrencyLimiter`（`backgroundRequestLimiter`，默认 `maxConcurrent = 16`）。**取消客户端盲猜令牌桶**（服务端多个 `ReadResource` 接口实际限流为 `(2, 1/s)`，前端写死阈值只会漂移失真；改为服务端权威 `retryAfterMs` 反馈 + 适度放宽服务端已预编码缓存的只读查询限流桶）。**`limiter` 仅包裹单次 `Networks_Manager.request()` 尝试**（`withRetry` 在外层），`abortableSleep` 退避期间立即释放槽位，避免跨业务队头阻塞与死锁；心跳与用户交互写命令绕过后台流控。默认 `maxRetryCount = 5`（对齐旧 `CachedDataAccessor`），`defaultShouldRetry` 包含 **`Common_RequestTooFrequent_0000`、`Common_RequestTooFrequent_0001` 与 `NetService_OnWebSocketReceived_0005`**；`defaultGetRetryDelayMs` 优先采纳 `error.response.getRetryAfterMs()`（裁剪至 `[100, 10_000] ms` 加轻抖动），否则回退指数退避 + 抖动；`requestWithRetry` 在**非末次尝试**自动传 `suppressErrorToast: true`。**不对 `15_000 ms` 的 `timeout` 做 5 连重试**（最多 0–1 次，消除 113s 挂起与 Grain 过载雪崩）。
   - **迟到包零解码丢弃 + `try/catch` 安全直解**：`WebsocketConnection` 校验 `rawBytes.byteLength >= 6`，先读帧头前 4 字节小端 `requestId` 与第 4–5 字节小端 `msgCode`；若 `requestId !== 0` 且在 `_pendingRequests` 中未命中，**直接丢弃该二进制帧，跳过 `decodeResponsePayload`**；命中或 `requestId === 0` 时用 **`try/catch` 包裹 `decodeResponsePayload(msgCode, rawBytes.subarray(6))`**（捕获 `RangeError` 等畸形帧异常，打 `Logger.warn` 后丢弃，防止误触发 `AppCore.ts` 的 `window.onerror` 全屏报错框与自动给管理员发私聊）。`Manager.ts` 按 `decoded.msgName` / `decoded.msgCode` 直接路由，无需 `instanceof MsgCommonError` / `instanceof MsgMpwCommonHandleBoot` 或 `getSchemaName()`。
   - **禁止用 `sData.toJson()` 读取 `errorCode`**，统一改用 $O(1)$ 生成 getter `getErrorCode()`；`src/Logger.ts` 新增 `checkIsLogEnabled()`，在 `WebsocketConnection.ts` 调用 `decoded.sData.toJson()` 前加守卫，并顺手移除 `WebsocketConnection.ts:152` 日志中旧 Fleck 遗留的 `rawBytes.byteLength + 4`（改为 `rawBytes.byteLength`）。
   - **M9** 彻底删除公开 `Networks_Manager.send()` 与 `getMessageName()`。
6. **前端 Toast 策略**：
   - `server_error` 默认自动调用 `_feedbackHandler.onServerError(errorCode)`（沿用 `MsgMpwCommonHandleBoot` 与 `Common_RequestTooFrequent_0001` 豁免；`Common_RequestTooFrequent_0000` 与 `NetService_OnWebSocketReceived_0005` 在未重试的用户直调时仍正常提示，经 `requestWithRetry` 重试时非末次尝试自动置 `suppressErrorToast: true` 防止连弹，全部 78 处 `ReadResource` 后台拉取默认静默）。
   - `not_connected` 默认调用 `_feedbackHandler.onSendWhileDisconnected()`（A0014）。
   - `timeout` / `aborted` / `disconnected` 不弹 Toast。
   - 支持调用方传 `suppressErrorToast: true` 关闭；全部 **78** 处网络 `ReadResource` 的后台拉取默认传 `suppressErrorToast: true`（现有 86 处 `CachedDataAccessor` 中的其余 8 处为：1 处走 HTTP `fetchBinary` 的 `GameConfig`，以及 7 处待拆除的空 Barrier）。
7. **前端 RPC / Push 正交双通道**：
   - 按 6 字节帧头分流：收到 `requestId !== 0` 时仅查找并结算 `_pendingRequests`（绝不重复转发 Push 监听器；超时/取消后的迟到包零解码直接丢弃）。
   - 收到 `requestId === 0` 时走 Push 通道（`onPush` / `addListeners`），且与 `request()` 复用同一纯状态更新函数 `applyMsgXxx(data)`，杜绝双倍应用与漏同步。
8. **前端读模型单一内核升级（统一 `createReadResource` + 同帧 `forceNew` 合并 + 外置声明式 `Networks_RpcReadResource` + 退役 `CachedDataAccessor`）**：
   - 将现有 `createMemoryReadResource` 与 `createLayeredReadResource` 两套平行实现合并为**唯一核心状态机 `createReadResource`**（接收可选 `local?: LayeredLocalOptions`），原两个工厂名退化为薄类型包装。
   - 单一内核内置：唯一快照表、代际 + `_clearEpoch` ABA 防护（覆盖不接受 `AbortSignal` 的 HTTP 请求如 `GameConfigResource`）、每 key 唯一 `AbortController`、强类型 `KeyType` 直传（顺手删除 `_parseCampaignMapKey` / `_parseLevelMapKey` 与 `_keyByCacheKey`）、唯一 `normalizeData -> 快照写入 + hub.notify -> afterCommit 队列 -> writeLocal` 提交链。
   - **显式刷新策略取代隐式微任务合并**：彻底移除基于 `queueMicrotask` 的 `_currentTick` / `startedTick` / `invalidatedWhileInFlight` 隐式魔法。`load(key, forceOrOptions?)` 兼容 `boolean` 与 `{ force?: "coalesce" | "restart" }`——`false`/`undefined` 走新鲜缓存或单飞拉取；`true`/`{ force: "coalesce" }` 跳过新鲜缓存强制走网络，若已有 `"network"` 阶段在途请求且未标脏则单飞合并复用；`{ force: "restart" }`（或先 `invalidate(key)` 标脏再 `load(key, true)`，用于写后读/显式强刷）立即中止旧 `AbortController`、递增代际并重发新 `requestId`，行为完全确定且不依赖 microtask 时序。
   - **React `useSyncExternalStore` 稳定性预留**：在 `ReadResource<KeyType, DataType>` 接口暴露 `readonly getCacheKey: (key: KeyType) => CacheKey`（1 行），避免将来组件内联传复合对象 key（如 `Campaigns`/`RogueLike`）时每次 render 退订重订。
   - **彻底剥离重试与通知逻辑，外置声明式 `src/networks/RpcReadResource.ts`（`Networks_RpcReadResource`）**：`ReadResource.ts` **不 import** `Networks_Manager`、`Utils_ServerErrorCode` 或 `Notifications_Dispatcher`，不包含重试循环、`abortableSleep` 或并发闸门。在 `src/internal.ts` 中（位于 `Notifications_Dispatcher` 与 `Networks_Retry` 之后，零循环依赖）新增薄工厂 `Networks_RpcReadResource`（`createMemory` / `createLayered`），统一封装：单次尝试级 `backgroundRequestLimiter`（退避期间不占槽）+ `Networks_Retry.requestWithRetry(..., { signal, suppressErrorToast: true })` + 可选 `legacyEvent`（将 `@deprecated` 的 `afterCommit(() => Notifications_Dispatcher.dispatch(...))` 收口在 **1 个文件**中，避免在 78 处网络读模型里复制样板或漏传 `signal`/`suppressErrorToast`；将来退场 Egret 时全局删 `legacyEvent` 字段与 helper 内 3 行即可）。
   - **零耦合通用 `afterCommit` 钩子（替代原 `subscribeAll` 兼容桥）**：`fetchData(key, signal, ctx)` 接收 `{ readonly afterCommit: (fn: () => void) => void }`，仅在校验 `_isPipelineCurrent` 通过、写入 `_snapshotDict` 并完成 `hub.notify` 之后按 FIFO 同步执行 `afterCommit` 队列（请求被中止/登出/被 Push 覆盖时自动丢弃，不发陈旧通知）。一次性完整兼容全部 **143 处旧 Egret `Msg*Get*` 监听（含 31 个直接读 `payload.msg` 完整 `Msg*.S` 的回调）**，避免假造 Protobuf `S` 或改动旧面板。
   - **7** 处空 Barrier 在对应里程碑（M2/M6/M7/M8）直接拆除；**M9** 拆除旧 `{ accessor }` 过渡分支、`updateOnRequestFailed`、`registerBarrierAccessor` 以及整个 `src/auxiliaryTypes/CachedDataAccessor.ts`（并移除 `src/internal.ts` L92 导出）。
9. **取消 M0 机械重命名、省掉 27 个手写透传 `*Gateway.ts` 与 ~79 个纯无状态透传写命令冗余包装 + `internalLegacy.ts` 薄兼容壳**：
   - **取消原 M0 纯机械重命名**，且**不再手写 27 个 3 行透传的纯 `*Gateway.ts`**（避免 123 个旧面板文件 / 295 处 `*Proxy.req*` 调用经历 M0 → M2–M8 两遍返工，也省掉大量机械透传函数）。
   - **纯无状态透传写命令豁免（精确限定约 79 个“零状态变更 + 零客户端预处理”命令）**：`*Model` / `*Provider` 承接**有状态读模型（79 个 `ReadResource`）+ 会修改前端领域状态或需与 Push 复用 `applyMsg*` 的命令 + 一切含客户端载荷预处理的写命令**（如 `Helpers_Sha1Generator.b64_sha1` 密码哈希的 `register`/`setPassword`/`resetPasswordWithEmail`、`Helpers_Gzip` 压缩的 `saveScw`/`saveSfw`/`saveSrw`/`Campaign.saveWar`/`RogueLike.saveWar` 与 `innerWar/outerWar` 序列化，**必须留在 `src/internal.ts`** 以防未来 React 直调遗漏预处理）；仅其余约 **79 个纯 1:1 协议透传写命令**（原 82 个剔除 3 个 SHA-1 密码哈希命令，零状态变更、零预处理，仅 `if (!errorCode) dispatch(...)`，如按昵称查人、建房/入房/踢人/加 AI、审核/开关、`Cm`/`Rm`/`Gm` 管理写命令）不再搬进 `Model`/`Provider` 二次包装，在 `internalLegacy.ts` 的薄壳中统一调用 10 行通用 helper `legacyRpcCommand(msgName, payload, onSuccessType?, onFailedType?)` 直调 `Networks_Manager.request`；未来 React 页面直接 `await Networks_Manager.request(msgName, payload)`（已有 `NetProtocolMap` 完整强类型）。
   - 领域层直接收敛为极简单向 DAG：**`UI / React -> *Model / *Provider`（或无状态直调）`-> Networks_Manager.request`（及 `Networks_Retry`）**，天然无循环依赖，无需挪动 17 处 `src/internal.ts` 导出顺序。
   - **既有 27 个网络 `*Proxy.ts`（17） / `*Gateway.ts`（10）精准退场方案**：
     - 先将核心非旧 UI 调用点（`AppCore.ts`、`WarSessionController.ts`、`MapPreviewActions.ts`、`BwCursorView.ts`、25 个 `actionPlanners/states/Requesting*.ts`）直接迁到 `*Model` / `*Provider`；
     - **2 个零旧 UI 调用的壳在 M2 直接删除**：`src/timer/TimerProxy.ts`、`src/gameConfigs/Gateway.ts`；
     - **其余 25 个壳（16 个 `*Proxy.ts` + 9 个网络 `*Gateway.ts`，含无状态 `GmProxy.ts`）在 M2–M8 退化为 `@deprecated` 旧 Egret 薄兼容壳并迁入 `src/internalLegacy.ts`**（保持原导出名与 `reqXxx` 签名不变；有状态与含预处理命令转发 `Model`/`Provider`，查询类转发 `void XxxResource.load(key, true)`，约 79 个纯 1:1 透传写命令直接调 `legacyRpcCommand`，零 `init()`、零 `_onMsg*`、零 `send()`）。**123 个旧 Egret 面板文件 0 处改动**；`tests/internal-modules.test.mjs` 静态强制核心/React 代码绝不能引用它们；未来 React 替换完对应域后连面板带旧壳整文件删除。
     - **查询类 `reqXxx(key)` 强制规范**：凡服务 `ReadResource` 的查询型 `reqXxx(key)`（如被 `UserPanel` 等直接调用的 `reqUserGetPublicInfo`），**必须**调用 `void XxxResource.load(key, true)` 写回 Model 状态，**严禁**套用 `void Networks_Manager.request(...).catch(() => {})`（否则结果被丢弃、UI 永不更新）。
     - **本地单人网关保留**：`src/singlePlayerWars/LocalGateway.ts` 非网络模块，继续留在 `src/internal.ts`。
   - 保留 **5** 个旧 Egret 面板仍在监听的 `Msg*Failed`（外加 1 个纯推送 `MsgRlwLevelClearValidatedFailed`），删除其余 **15** 个死 `Msg*Failed`（同步清理 `src/notifications/Mapping.ts`）。
10. **每里程碑可编译、可测、可运行原则（M1–M9）**：
    - **M1**：**后端一次性闭环**（仅留 `StrictRequireRequestId = false` 开关）+ Proto/`ProtoGenerator` 代码生成/ErrorCode + 前端核心底座（`NetProtocolMap.ts`、`Retry.ts`、`@deprecated send()`、`ReadResource` 暂留互斥旧 `{ accessor }` 分支）。
    - **M2–M8**：**纯前端按域迁移**，与后端完全解耦（零后端改动、零旧面板大规模重命名）。
    - **M9**：后端 1 行开启 `StrictRequireRequestId = true` + 前端一次性拆除过渡代码并退役 `CachedDataAccessor.ts` + 全量验收。

---

## 2. 跨端通信架构图

```mermaid
flowchart LR
    subgraph Client["TinyWarsClientInVite (TS 6 + Vite 8)"]
        direction TB
        ReactOrApp["React / AppCore\n(async/await + try/catch;\nunhandledrejection exempts NetworkRequestError)"]
        LegacyPanel["Legacy Egret Panels\n(ZERO edits across 123 files)"]
        LegacyFacade["25 @deprecated Thin Facades\n(internalLegacy.ts: stateful/preprocess->Model;\n~79 pure pass-through->legacyRpcCommand)"]
        Model["Domain *Model / *Provider\n(Stateful/preprocess commands + onPush init\n+ shared applyMsgXxx)"]
        RpcRes["Networks_RpcReadResource\n(declarative createMemory/createLayered;\ncentralized legacyEvent afterCommit)"]
        ReadRes["Unified createReadResource Core (79)\n(local?; pure; explicit coalesce/restart;\nafterCommit; getCacheKey; CDA retired M9)"]
        Retry["Networks_Retry\n(0000/0001/0005 retry + retryAfterMs\n+ Toast suppress + per-attempt limiter)"]
        NM["Networks_Manager + NetProtocolMap\n+ WebsocketConnection\n(6B LE header; onPush; try/catch decode;\n0 MessageContainer / 292 Msg* files)"]
        ReactOrApp --> Model
        ReactOrApp -.->|"pure pass-through RPC"| NM
        LegacyPanel -->|"reqXxx()\n(unchanged call sites)"| LegacyFacade
        LegacyFacade -->|"stateful / preprocess /\nload(key,true)"| Model
        LegacyFacade -.->|"~79 pure pass-through\nlegacyRpcCommand"| NM
        Model --> RpcRes
        RpcRes --> ReadRes
        RpcRes --> Retry
        Model --> Retry
        Retry -->|"request(msgName, c, opts)"| NM
        NM -->|"onPush (header reqId == 0)"| Model
    end

    subgraph Server["TinyWarsGameServerCs (.NET 10 + Orleans 9)"]
        direction TB
        WS["NetService.OnWebSocketReceived\n(0. Stopping -> silent return\n1. WebSocketMessageCombinator + cap\n2. 6B LE O(1) + limiter\n3. reqId==0 reject (M9: 0000)\n4. generated tryCreateHandler + 0004\n5. dup->0003 / cap->0005\n6. RequestContext.Set in async)"]
        NMH["NmhPublics.Generated.cs\n(auto-generated 280-case O(1) switch;\ncompile-time 100% coverage;\nDispatch<TRes> dual-signature ready)"]
        Grains["Existing 280 Nmh / 37 Grains /\n34 War Executors\n(ZERO signature changes;\nonly 4 Suppress/push sites)"]
        Send["INetService.send / broadcast / push\n(4-cond match: RequestContext +\nConnId + ExpectedMsgCode ONLY +\ntryConsume [sole guard] + Remove;\nbroadcast hoists RequestContext)"]
        Pump["NetClientConnection\n(direct IHttpSessionClient + _closeState;\n_pendingReplies O(1)+cap; _limiterLock;\nBoundedChannel; StopAsync after UseOrleans;\nsingle WSDataFrame direct send)"]
        Cache[("13 Grains / 20 S-Payload\nNetPacket Caches\n(oneof PayloadCase switch /\ns.toNetPacket; bare S bytes)")]
        WS --> NMH --> Grains --> Send --> Pump
        Cache --> Send
    end

    NM <-->|"WebSocket binary frame\n[4B LE uint32 requestId][2B LE uint16 msgCode][C / S protobuf]"| WS
    Pump -->|"Matched conn: reqId + msgCode\nOther conns / push: reqId=0 + msgCode"| NM
```

---

## 3. 传输帧头、Proto、Codegen 与错误码详细规范

### 3.1 WebSocket 6 字节二进制帧协议规范
所有 WebSocket 二进制消息（上行与下行）统一采用如下固定帧格式：

| 字节偏移 | 长度 | 编码 | 含义 |
| :---: | :---: | :--- | :--- |
| `0..3` | 4 字节 | `uint32` Little-Endian | `requestId`：`0` = 服务端主动 Push（及 M1–M8 过渡期前端 `send()`）；`1..0xFFFFFFFF` = 客户端 RPC 请求及对应响应 |
| `4..5` | 2 字节 | `uint16` Little-Endian | `msgCode`：`MessageContainer` 字段号（当前全仓最大 `584`，上限 `65535`） |
| `6..N-1` | `N - 6` 字节 | 裸 Protobuf 二进制 | 上行 = `MsgXxx.C` 编码字节；下行 = `MsgXxx.S` 编码字节（`MessageContainer` 不再上线缆） |

- **帧长守卫**：服务端或客户端收到长度 `< 6` 字节的二进制帧直接丢弃（可记 Debug/Warn 日志，不抛异常）。
- **与 `MessageContainer` 解耦**：`MessageContainer` 不含 `requestId` 字段，仅在 `.proto` 中作为 `msgCode` 枚举注册表保留，不在网络上传输。
- **抓包调试提示**：用 `protoc --decode` 解码原始 WebSocket 二进制帧时，先读前 4 字节 `requestId` 与第 4–5 字节 `msgCode` 查 `MessageCodes.ts` 定位消息名，再跳过前 6 字节用对应的 `CommonProto.NetMessage.MsgXxx.C` / `.S` 解码即可。
- **过渡期兼容**：M1 一次性切换前后端帧头格式；旧 `Networks_Manager.send()` 写 6 字节 `[0u][msgCode][C bytes]` 帧，服务端 `StrictRequireRequestId = false`（M1–M8）放行 `requestId == 0` 上行帧，M9 切换为 `true` 并在解包之前拒收。

### 3.2 `CommonProto.proto` 与 `ProtoGenerator/index.ts` 改动（M1 执行）
文件：`../TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`（edition `2024`，**禁止整文件读取**，仅编辑目标行段；若涉及 `reserved`，仅允许数字声明）。

1. **`NetMessage.MessageContainer`（约 L4009）**：**不新增 `requestId` 字段**；将全部 292 个消息字段包进 `oneof payload { ... }`，同时把全部 `reserved` 语句（`reserved 37;`、`reserved 487;`、`reserved 548;`、`reserved 578;`、`reserved 581;`）留在 `oneof payload` **之外**（直属 `message MessageContainer`）。存量 822 处 `new MessageContainer()` 内存由 ~2.36 KB 降至 ~32 B，结构上禁止单容器误填两条消息，且 C# `(response.MsgXxx ??= new()).S ??= new()`、`ServerSchemaGenerator` 生成的 `!= null` 与 `pbjs` 导出的 `MessageContainer.fields` 保持兼容。
2. **`NetMessage.MsgUserGetPublicInfoArray.S`（约 L4686–4689）**：保留原字段号，新增字段 `3`：
   ```protobuf
   message MsgUserGetPublicInfoArray {
       message C {
           repeated int32               userIdArray         = 1;
       }
       message S {
                    int32               errorCode           = 1;
           repeated int32               userIdArray         = 2;
           repeated User.UserPublicInfo userPublicInfoArray = 3;
       }
       C c = 1;
       S s = 2;
   }
   ```
   > 同文件 L4674 的 `MsgUserGetPublicInfo.S` 已直接使用 `User.UserPublicInfo`，可沿用该写法。
3. **退役死协议 `MsgGmDeleteSpmAllScoreAndReplay`（L4302 与 L7739–L7749）**：
   - 在 `MessageContainer` 中将字段 `487` 替换为 `reserved 487;`（位于 `oneof payload` 外，edition `2024` 仅允许数字 `reserved`），并删除 `message MsgGmDeleteSpmAllScoreAndReplay { ... }` 定义；
   - 同步清理后端 `NetRequestLimiter.cs` 中对应的 `NrlGmDeleteSpmAllScoreAndReplay` 死代码，以及前端 `src/users/views/UserGameManagementPanel.ts` 的无效按钮 `_btnDeleteAllSpmRank`（L74），确保生成的 `NmhPublics.Generated.cs` 100% 编译通过。
4. **`Map.NormalMapBriefData`（约 L860–L875）新增排位筛选摘要标志位（治本消除冷缓存 `RawData` 拉取风暴）**：
   ```protobuf
   bool hasMrwFogRule    = 12; // 无 [default = false]：利用 edition 2024 显式存在性区分老版本本地 IDB 缓存缺失
   bool hasMrwNonFogRule = 13;
   ```
   - 不加 `[default = false]`，使 M2 前端可直接判断 `(getHasMrwFogRule() != null) && (getHasMrwNonFogRule() != null)` 来识别并批量回填旧本地 IDB 缓存。
5. **`NetMessage.MsgCommonError.S`（约 L4409–4415）新增服务端权威退避建议字段**：
   ```protobuf
   message MsgCommonError {
       message S {
                    int32  errorCode    = 1;
                    uint32 retryAfterMs = 2; // 无 [default = 0]：利用 edition 2024 显式存在性，限流拒收时返回精确恢复毫秒数
       }
                S s = 2;
   }
   ```
6. **扩展 `../TinyWarsExternals/utils/ProtoGenerator/index.ts`（紧邻 `generateFilesForNetMessageCodes()`）**：
   - **前端 `ViteClientSchemaGenerator` 跳过生成死外壳 + 新增 `generateFilesForNetProtocolMap()`**：
     - 全仓 `src/` 与 `tests/` 除 `Manager.ts` 与 `WebsocketConnection.ts` 外零引用 `MessageContainer.ts`（约 570 KB）或 292 个外层 `Msg*.ts`（约 1,336 KB）。在 `ViteClientSchemaGenerator` 生成 `NetMessage` 目录时，**直接跳过生成 `MessageContainer.ts` 及全部外层 `Msg*.ts` 壳文件**（仅生成 `MsgXxx/C.ts` 与 `MsgXxx/S.ts`，并在生成输出前清理历史遗留外壳），从源头为 `tsc --noEmit`、IDE TSServer、仓库文件数与生产包同步瘦身。
     - 读取 `./protoDist/CommonProto.json` 中 `NetMessage.MessageContainer.fields`，输出 `../../../TinyWarsClientInVite/src/networks/NetProtocolMap.ts`（导入 `../proto/schema/$runtime.ts` 与各消息 `C.ts`/`S.ts`，**零 `../internal.ts` 导入**；在 `src/internal.ts` 中导出为 `Networks_NetProtocolMap`，位于 `Networks_Manager` 之前）：
     ```ts
     import { ProtoSchemaBase } from "../proto/schema/$runtime.ts";
     // 仅生成含 c 字段的请求消息（自动排除 10 个无 c 的纯推送消息）
     export interface NetRequestMap {
         MsgUserLogin: C$MsgUserLogin | CJson$MsgUserLogin;
         // ... 其余请求消息 ...
     }
     export interface NetResponseMap {
         MsgCommonError: S$MsgCommonError;
         MsgUserLogin: S$MsgUserLogin;
         // ... 全部含 s 字段的消息 ...
     }
     export type DecodedNetResponse = {
         [K in keyof NetResponseMap]: {
             readonly msgCode : number;
             readonly msgName : K;
             readonly sData   : NetResponseMap[K];
         };
     }[keyof NetResponseMap];

     type RequestCodecEntry = {
         readonly msgCode  : number;
         readonly fromJson : (json: never) => ProtoSchemaBase;
     };
     type ResponseCodecEntry = {
         readonly msgName : keyof NetResponseMap;
         readonly decode  : (bytes: Uint8Array) => ProtoSchemaBase;
     };
     const REQUEST_CODEC_MAP: { [K in keyof NetRequestMap]: RequestCodecEntry } = {
         MsgUserLogin : { msgCode : 21, fromJson : C$MsgUserLogin.fromJson as (json: never) => ProtoSchemaBase },
         // ...
     };
     const RESPONSE_CODEC_MAP: Record<number, ResponseCodecEntry> = {
         21 : { msgName : "MsgUserLogin", decode : S$MsgUserLogin.decode },
         // ...
     };

     export function encodeRequestPayload<K extends keyof NetRequestMap>(
         msgName : K,
         payload : NetRequestMap[K],
     ): { readonly msgCode: number; readonly payload: Uint8Array } {
         const entry    = REQUEST_CODEC_MAP[msgName];
         const cMessage = payload instanceof ProtoSchemaBase ? payload : entry.fromJson(payload as never);
         return {
             msgCode : entry.msgCode,
             payload : cMessage.encode(),
         };
     }

     export function decodeResponsePayload(msgCode: number, body: Uint8Array): DecodedNetResponse | null {
         const entry = RESPONSE_CODEC_MAP[msgCode];
         if (entry == null) {
             return null;
         }
         return {
             msgCode : msgCode,
             msgName : entry.msgName,
             sData   : entry.decode(body),
         } as DecodedNetResponse;
     }
     ```
     - **对称收益**：发包直接 `cMessage.encode()`、收包直接 `entry.decode(body)`，无双层 `fork().ldelim()`、无外/内层 tag 循环、无 `sData: null` 边界分支、零 `as any` 反射；且源码目录与 `tsc --noEmit` 彻底告别 `MessageContainer.ts` 与 292 个外层 `Msg*.ts`。
     - **取消原 `ViteClientSchemaGenerator` 修改**：无需再往 `MessageContainer` 塞 `_activeMessageData`。
     - **生成路径提示**：`NetProtocolMap.ts` 位于 `src/networks/` 下，而现有 `src/proto/schema/` 内部使用 `.js` 相对导入；`NetProtocolMap.ts` 引用 `src/proto/schema/**/*.ts` 时应与项目源码一致使用 `.ts` 后缀（M1 编译时以 `npm run check` 与 `node --experimental-vm-modules` 实测为准）。
   - **新增服务端 `generateFilesForServerNetPacket()`**：读取 `./protoDist/CommonProto.json` 中 `NetMessage.MessageContainer.fields` 下所有含 `s` 字段的消息，输出 `../../../TinyWarsGameServerCs/Twgs.Common/src/Proto/NetPacket.Generated.cs`（包含基于 `oneof payload` 的 `O(1)` `switch (msg.PayloadCase)` 版 `FromContainer(MessageContainer msg)` 与 292 个强类型扩展方法 `s.toNetPacket()`，详见 4.2）。
   - **新增服务端 `generateFilesForServerNmhDispatch()`**：同样读取 `./protoDist/CommonProto.json` 中 `NetMessage.MessageContainer.fields` 下所有含 `c` 字段的消息，输出 `../../../TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/NmhPublics.Generated.cs`：
     ```csharp
     // <auto-generated /> — 由 TinyWarsExternals/utils/ProtoGenerator 自动生成，禁止手改
     using CommonProto;
     using Google.Protobuf;
     using Twgs.Common.Net;
     using Twgs.Common.Proto;
     using Twgs.MainServer.NetMessageHandler.AutoTourney;
     // ... 其余 Nmh 命名空间 using ...

     namespace Twgs.MainServer.NetMessageHandler;

     public static partial class NmhPublics {
         public static Func<INetService, IClusterClient, string, uint, Task>? tryCreateHandler(
             ushort             msgCode,
             ReadOnlySpan<byte> cBytes
         ) => msgCode switch {
             MessageContainer.MsgAtCreateTourneyFieldNumber => Parse(MessageContainer.MsgAtCreateTourneyFieldNumber, NetMessage.Types.MsgAtCreateTourney.Types.C.Parser, cBytes, static (c, ns, cc, id) => c.handle(ns, cc, id)),
             // ... 自动生成全部 280 条分支 ...
             _ => null,
         };

         private static Func<INetService, IClusterClient, string, uint, Task> Parse<TReq>(
             ushort                                                   msgCode,
             MessageParser<TReq>                                      parser,
             ReadOnlySpan<byte>                                       cBytes,
             Func<TReq, INetService, IClusterClient, string, Task>    handler
         ) where TReq : IMessage<TReq> {
             var parsed = parser.ParseFrom(cBytes);
             return (ns, cc, id, reqId) => Dispatch(msgCode, reqId, handler(parsed, ns, cc, id), ns, id);
         }

         private static Func<INetService, IClusterClient, string, uint, Task> Parse<TReq, TRes>(
             ushort                                                      msgCode,
             MessageParser<TReq>                                         parser,
             ReadOnlySpan<byte>                                          cBytes,
             Func<TReq, INetService, IClusterClient, string, Task<TRes>> handler
         ) where TReq : IMessage<TReq>
           where TRes : class, IMessage<TRes> {
             var parsed = parser.ParseFrom(cBytes);
             return (ns, cc, id, reqId) => Dispatch(msgCode, reqId, handler(parsed, ns, cc, id), ns, id);
         }

         // 存量 280 个返回 Task 的 Nmh handler：走 RequestContext 零修改
         private static Task Dispatch(ushort msgCode, uint requestId, Task task, INetService netService, string connectionId) =>
             task;

         // 预留：未来新增或重构的纯 1:1 接口可直接返回 Task<MsgXxx.Types.S> / Task<MsgXxx.Types.S?>，彻底摆脱隐式 RequestContext
         private static async Task Dispatch<TRes>(
             ushort       msgCode,
             uint         requestId,
             Task<TRes>   task,
             INetService  netService,
             string       connectionId
         ) where TRes : class, IMessage<TRes> {
             var reply = await task;
             if ((reply is null) || (netService.getConnection(connectionId) is not { } conn)) {
                 return;
             }
             if (requestId == 0) {
                 // 兼容 M1–M8 过渡期（StrictRequireRequestId = false）旧 send() 调到新 Task<S> handler；M9 入口前置拒收 requestId == 0
                 conn.send(0u, new NetPacket(msgCode, reply.encode()));
             } else if (conn.tryConsumePendingReply(requestId)) {
                 conn.send(requestId, new NetPacket(msgCode, reply.encode()));
             }
         }
     }
     ```
     - **编译期强校验 + 双签名演进**：全仓 280 个存量 `Nmh*.cs` 100% 遵循统一扩展方法签名 `this MsgXxx.Types.C action, INetService, IClusterClient, string`（含 3 个使用 `using RequestType = ...` 别名的 `NmhMm*` 文件），零改动自动匹配 `Parse<TReq>`；后续新增或重构的纯 1:1 接口可直接返回 `Task<MsgXxx.Types.S>`（自动匹配 `Parse<TReq, TRes>`），由生成分发器显式销账回包（若支持可空 `Task<TRes?>` 可去掉或放宽可空约束以避免 NRT 警告）。日后新增带 `C` 消息若漏写 `Nmh*` handler，`dotnet build` 直接报错，取代手写 300+ 行 `switch` 与运行时反射单测。
7. **重编与发布核对**：
   - 先在 `../TinyWarsExternals/utils/ProtoGenerator/` 将修改后的 `index.ts` 编译为 `index.js`（例如使用本地或客户端的 `tsc -p tsconfig.json`；执行前确认 `index.js` 已更新）；
   - 再在 `../TinyWarsExternals/utils/ProtoGenerator/` 执行 `& $env:ComSpec /c publish.bat`；
   - `publish.bat` 中间步骤失败仍可能退出码 `0`，必须人工核对完整日志与生成文件 diff（确认 `MessageContainer` 的 `oneof payload`、`MsgCommonError.S.retryAfterMs = 2`、`MsgUserGetPublicInfoArray/S` 新增字段 `3`、`NormalMapBriefData` 新增无默认值字段 `12`/`13`、`reserved 487;` 生效且 `MsgGmDeleteSpmAllScoreAndReplay` 已移除、`pbjs --null-defaults` + `protoc` edition `2024` + `dotnet build` 与 `oneof payload` 无缝兼容、`src/proto/schema/CommonProto/NetMessage/MessageContainer.ts` 与 292 个外层 `Msg*.ts` 已不再生成/已清理、`NetProtocolMap.ts` 直接 `cMessage.encode()` / `entry.decode(body)` 且剔除了 10 个纯推送消息、`NetPacket.Generated.cs` 包含 `O(1)` `switch (msg.PayloadCase)` 版 `FromContainer` 与全部 292 个 `toNetPacket()`、`NmhPublics.Generated.cs` 含全部 280 条分支及兼容 `requestId == 0` 的 `Dispatch<TRes>` 重载，且 `MessageCodes.ts`、`MessageContainerAccessor.cs` 无任何 `requestId` 字段）。被 `.gitignore` 忽略的 `protoDist/CommonProto.json` 若有历史产物，会在运行 `publish.bat` 时被覆盖。

### 3.3 `ErrorCodeGenerator` 新增错误码
文件：`../TinyWarsExternals/utils/ErrorCodeGenerator/src/SrcServerErrorCode.ts`（**追加到文件末尾**，避免既有枚举整数漂移），然后运行 `../TinyWarsExternals/utils/ErrorCodeGenerator/` 下的 `& $env:ComSpec /c publish.bat`：
```ts
    NetService_OnWebSocketReceived_0000, // 客户端上行 requestId 为 0 / 缺失（M9 强校验拒收）
    NetService_OnWebSocketReceived_0001, // handler 执行期发生未捕获异常兜底
    NetService_OnWebSocketReceived_0002, // handler 正常结束但未发送带对应 requestId 的回包兜底
    NetService_OnWebSocketReceived_0003, // 同一连接存在并发重复的在途 requestId，以 requestId = 0 拒收（或断连）而不干扰既有合法请求
    NetService_OnWebSocketReceived_0004, // 未知 msgCode / 无 C 纯推送 / C 反序列化失败 / 超大入站分片帧，前置拒收且不登记 _pendingReplies
    NetService_OnWebSocketReceived_0005, // 单连接在途并发 RPC 数量达到上限（MaxPendingReplies）
```

---

## 4. 后端架构与实现规范（`TinyWarsGameServerCs`，M1 一次性闭环）

> 采用 `Orleans.Runtime.RequestContext` + 仅校验 `ExpectedMsgCode` + 连接级原子销账后，全仓 **280 个 `Nmh`、226 个 `IGrain*` 方法、34 个战局操作执行器与 822 处 `send()` 调用签名全部保持零修改**；后端在 **M1** 一次性闭环（仅留 M9 的 `StrictRequireRequestId = true` 一行切换）。

### 4.1 `RpcReplyContext` 与 `Suppress()` 作用域
新增 `Twgs.Common/src/Net/RpcReplyContext.cs`：
```csharp
using Orleans.Runtime;

namespace Twgs.Common.Net;

[Immutable]
[GenerateSerializer]
public sealed record RpcReplyContext(
    [property: Id(0)] string ConnectionId,
    [property: Id(1)] uint   RequestId,
    [property: Id(2)] ushort ExpectedMsgCode
) {
    public const string Key = "twgs.rpc.reply";

    public static RpcReplyContext? getCurrent() =>
        RequestContext.Get(Key) as RpcReplyContext;

    public static IDisposable Suppress() {
        var previous = RequestContext.Get(Key);
        RequestContext.Remove(Key);
        return new RestoreScope(previous);
    }

    private sealed class RestoreScope(object? previous) : IDisposable {
        private bool _disposed;
        public void Dispose() {
            if (this._disposed) {
                return;
            }
            this._disposed = true;
            if (previous is null) {
                RequestContext.Remove(Key);
            } else {
                RequestContext.Set(Key, previous);
            }
        }
    }
}
```
- **强制要求**：必须使用 `Orleans.Runtime.RequestContext`（**严禁使用裸 `AsyncLocal`**，后者无法保证跨 Orleans Grain 激活调用稳定传播）；标记 `[Immutable]` 避免单进程 Silo 内无谓深拷贝，并标记 `[GenerateSerializer]` 兼容多节点集群。
- **正确性边界说明（`RequestContext.Remove` 作用域）**：在 C# `async` / Orleans 中，`_sendToConnection` 内执行的 `RequestContext.Remove(RpcReplyContext.Key)` 只能清除**当前执行流**（及其后续子调用），**不会反向清除上层 `await` 恢复后的调用栈**（例如 `Nmh` `await` Grain 返回后再起 fire-and-forget）。因此，**`connection.tryConsumePendingReply(ctx.RequestId)` 是唯一正确性防线**，`RequestContext.Remove` 仅作为同执行流内的减负优化。
- **使用原则**：仅在「主回包之前同步 `await` 执行、且可能向同一 `connectionId` 发送**相同 `msgCode`**」的极少数内部方法使用 `using (RpcReplyContext.Suppress())` 或 `INetService.push(...)`（全仓实测仅 4 处，见 4.6）。跨消息附带推送与主回包之后执行的推送均由 `ExpectedMsgCode` + 一次性销账自动降级为 `requestId = 0`，**严禁**到处堆叠 `Suppress()`。

### 4.2 裸 `S` `NetPacket` 与 `ProtoGenerator` 生成的 `FromContainer` / `toNetPacket()`
修改 `Twgs.Common/src/Net/NetPacket.cs` 并由 `ProtoGenerator` 新增生成 `Twgs.Common/src/Proto/NetPacket.Generated.cs`（全仓 `NetPacket` 仅由 `Utils.createNetPacket(MessageContainer)` 构造、仅由 `NetClientConnection` 消费，无落库或跨 Grain 传递）：
```csharp
using MessageContainer = CommonProto.NetMessage.Types.MessageContainer;

namespace Twgs.Common.Net;

public readonly partial struct NetPacket {
    public readonly ushort               msgCode; // MessageContainer field number（0 表示空包/无效）
    public readonly ReadOnlyMemory<byte> payload; // 裸 MsgXxx.S Protobuf 字节（无外层 MessageContainer/MsgXxx 包装）

    public NetPacket(ushort msgCode, ReadOnlyMemory<byte> payload) {
        this.msgCode = msgCode;
        this.payload = payload;
    }

    public NetPacket(MessageContainer msg) =>
        this = FromContainer(msg);
}
```
由 `ProtoGenerator` 自动生成的 `Twgs.Common/src/Proto/NetPacket.Generated.cs`：
```csharp
// <auto-generated /> — 由 TinyWarsExternals/utils/ProtoGenerator 自动生成，禁止手改
using System.Diagnostics;
using CommonProto;
using Twgs.Common.Net;
using MessageContainer = CommonProto.NetMessage.Types.MessageContainer;
using NetMessageTypes  = CommonProto.NetMessage.Types;

namespace Twgs.Common.Net {
    public readonly partial struct NetPacket {
        /// <summary>
        /// 基于 MessageContainer 的 oneof payload 执行 O(1) switch (msg.PayloadCase) 跳表定位并直接调用 s.encode()：
        /// 零线性判空、零 CodedInputStream、零外壳编码、缓存 byte[] 零死前缀字节。
        /// 若 S == null（调用方漏填 S 或误填 C），Debug 下断言报错并返回无效空包，绝不静默伪造空成功响应。
        /// </summary>
        public static NetPacket FromContainer(MessageContainer msg) => msg.PayloadCase switch {
            MessageContainer.PayloadOneofCase.MsgCommonHeartbeat => EncodeOrAssert(MessageContainer.MsgCommonHeartbeatFieldNumber, msg.MsgCommonHeartbeat?.S, "MsgCommonHeartbeat"),
            // ... 其余 291 条含 s 字段的消息 ...
            _ => AssertEmptyContainer(),
        };

        private static NetPacket EncodeOrAssert<T>(ushort msgCode, T? s, string name) where T : class, Google.Protobuf.IMessage<T> {
            Debug.Assert(s is not null, $"{name}.S is null.");
            return s is null ? default : new(msgCode, s.encode());
        }

        private static NetPacket AssertEmptyContainer() {
            Debug.Assert(false, "MessageContainer has no populated S message.");
            return default;
        }
    }
}

namespace Twgs.Common.Proto {
    public static class NetPacketResponseExtensions {
        public static NetPacket toNetPacket(this NetMessageTypes.MsgCommonHeartbeat.Types.S s) =>
            new(MessageContainer.MsgCommonHeartbeatFieldNumber, s.encode());
        // ... 全部 292 个含 s 字段的 S 类型强类型扩展方法 ...
    }
}
```
- **收益**：
  - `MessageContainer` 改用 `oneof payload` 后，存量 822 处 `new MessageContainer()` 单对象分配从 ~2.36 KB 缩小到 ~32 B，且结构上杜绝误填两条消息；
  - 822 处既有 `response.createNetPacket()` 与 13 个 Grain / 20 处缓存 `NetPacket` **零改动**，直接蜕变为 `(msgCode, ReadOnlyMemory<byte>)` 裸 `S` 缓存；
  - `switch (msg.PayloadCase)` 跳表直达 `s.encode()`，**$O(1)$ 派发、0 次 `CodedInputStream` 堆分配、0 外壳编码、缓存 `byte[]` 0 死前缀字节**；
  - 彻底修复“漏初始化 `S` 或误填 `C` 被静默当成空成功响应发出”的隐患；
  - 新代码和缓存构造点直接 `responseData.toNetPacket()`，**编译期 100% 杜绝 `msgCode` 与 `S` 错配**（彻底取代文档原不安全的 `NetPacket.Create<T>(ushort msgCode, T sMsg)`），连 `new MessageContainer()` 和 `new MsgXxx()` 分配也一并省掉；
  - 彻底消灭手写 `TryExtractRequestPayload` / `TryReadVarint32` / `TryReadLengthDelimitedField` / `TrySkipField`；
  - `_sendToConnection` 不再引用 `MsgCommonErrorFieldNumber` 做隐式匹配。

### 4.3 `NetClientConnection`：直持连接引用、`_closeState` 原子四态、连接级 `_pendingReplies`（含上限）、`_limiterLock`、分片重组器、`BoundedChannel` 与单 `WSDataFrame` 直发
修改 `Twgs.Common/src/Net/INetClientConnection.cs` 与 `Twgs.MainServer/src/Net/NetClientConnection.cs`：
- **修复既有致命竞态**：现有 `checkAndSend()` 在 `while (TryDequeue)` 退出后、于 **`lock` 之外**执行 `this._isSendingMsg = false`。并发线程恰好在此间隙 `Enqueue` 并看到 `_isSendingMsg == true` 返回时，该回包会永久滞留直到下次发包（如 10s 心跳）才被捎带发送——上线 RPC 超时后会演变为随机超时 Bug。
- **修复 `checkAndUpdateLimiter` 既有并发数据竞争 + 权威 `retryAfterMs` 重载**：现有 `NetClientConnection.cs:146-160` 无锁读写同一 `double[2]` 数组；因 `OnWebSocketReceived` 并发派发 `_ = handleWithGuardAsync(...)`，单连接并发发多条同类型请求时会触发数据竞争。为每条连接增加轻量 `private readonly Lock _limiterLock = new();`（或 `object`）包裹限流读写即可根治。同时新增 `bool checkAndUpdateLimiter(NetRequestLimiter limiter, out uint retryAfterMs)` 重载（保留原 1 参数重载兼容全部 280 个 `Nmh*.cs`），拒收时按 `retryAfterMs = (uint)Math.Ceiling((newScore - limiter.maxScore) / limiter.scoreRecoveryPerMs)` 返回精确恢复毫秒数；并可在 `NetRequestLimiter.cs` 中审视并适度放宽服务端已做预编码内存缓存的只读查询限流桶。
- **直接持有 `IHttpSessionClient`（或 `IWebSocket`）引用**：构造时直接传入 `IHttpSessionClient httpSessionClient`（或 `IWebSocket webSocket`），消除每帧发送前反查 `_httpService.TryGetClient(connectionId, out _)` 的字典开销。
- **入站分片重组器与最大消息上限**：为每条连接持有 `private readonly WebSocketMessageCombinator _combinator = new();` 与 `private const int MaxInboundMessageBytes = 16 * 1024 * 1024;`，并暴露 `TryCombineFrame(WSDataFrame frame, out WebSocketMessage? message, out bool isTooLarge)`（累积帧长度超限立即 `Clear()` 并标记 `isTooLarge = true`），防止 Cloudflare 等代理分片大包上传被静默丢弃引发超时，同时防范恶意大帧 OOM。
- **连接级在途回包表 `_pendingReplies`（$O(1)$ 清理 + 在途并发上限）**：
  - 在 `NetClientConnection` 持有 `private readonly ConcurrentDictionary<uint, ushort> _pendingReplies = new();`（值为 `expectedMsgCode`）与 `private int _pendingReplyCount;`（`Interlocked` 精准计数，防止 `ConcurrentDictionary.Count` 遍历开销），并设置 `private const int MaxPendingReplies = 64;`（或 `128`，按压测峰值调整）。
  - 在 `INetClientConnection` 暴露：
    ```csharp
    public enum RegisterPendingReplyResult {
        Success,
        DuplicateRequestId,
        TooManyInFlight,
    }
    public RegisterPendingReplyResult tryRegisterPendingReply(uint requestId, ushort expectedMsgCode);
    public bool tryConsumePendingReply(uint requestId);
    public void clearPendingReplies();
    ```
  - 断线或关闭时调用 `clearPendingReplies()`，清理复杂度降为 **$O(1)$**（随连接实例直接回收）。
- **`BoundedChannel` 单消费者发送泵 + `Interlocked` `_closeState` 四态原子关闭状态机**：
  - `INetClientConnection` 保留 `send(NetPacket netPacket)`（内部发 `requestId = 0`），新增 `send(uint requestId, NetPacket netPacket)`、`Task closeGracefully()`、`void abort()` 与 `void onTransportClosed()`。
  - 使用有界通道取代 `ConcurrentQueue<byte[]> + _isSendingMsg`：
    ```csharp
    private const int CloseStateOpen             = 0;
    private const int CloseStateGracefulDraining = 1;
    private const int CloseStateAborted          = 2;
    private const int CloseStateTransportClosed  = 3;
    private int _closeState = CloseStateOpen;
    private int _closeInvoked; // 0 -> 1 保证 WebSocket.CloseAsync() 严格单次调用

    private readonly Channel<(uint RequestId, NetPacket Packet)> _sendChannel =
        Channel.CreateBounded<(uint RequestId, NetPacket Packet)>(
            new BoundedChannelOptions(512) { // 512 或 1024，M1 可按峰值广播队列微调
                SingleReader = true,
                SingleWriter = false,
                FullMode     = BoundedChannelFullMode.Wait,
            });
    ```
  - 构造时启动单个后台发送泵任务 `_pumpTask = Task.Run(this.runSendPumpAsync)`。
  - `send(uint requestId, NetPacket netPacket)` 使用非阻塞 `this._sendChannel.Writer.TryWrite((requestId, netPacket))`：若返回 `false` 且通道未完成（队列已满，说明客户端消费严重滞后或 TCP 半开），打 `Warning` 日志并立即调用 `this.abort()` 踢掉该慢连接，防止单连接 OOM 拖垮全服。
  - **三态生命周期语义 + 单次 `CloseAsync()` 保证（杜绝发送泵滞留、并发关闭与停服截断）**：
    - `Task closeGracefully()`（用于 `StopAsync()` 停服 `broadcast(MsgCommonServerDisconnect)` 之后、踢人通知等需送达末帧的场景）：`Interlocked.CompareExchange(ref _closeState, CloseStateGracefulDraining, CloseStateOpen)` 成功后执行 `this._sendChannel.Writer.TryComplete()` + `this.clearPendingReplies()` + `this._combinator.Clear()`，并**返回带短超时（如 1–2s `CancellationTokenSource`）的排空任务 `_pumpTask`**；由发送泵排空残余帧并在 `finally` 中通过 `if (Volatile.Read(ref _closeState) != CloseStateTransportClosed && Interlocked.Exchange(ref _closeInvoked, 1) == 0)` 唯一调用 `WebSocket.CloseAsync()`——避免维护通知被截断及 `SendAsync`/`CloseAsync` 并发冲突。
    - `void abort()`（用于慢连接队列满、心跳超时断链）：在状态非 `TransportClosed` 时原子切至 `CloseStateAborted`，执行 `TryComplete()` + `clearPendingReplies()` + `_combinator.Clear()` + `Cancel()` 发送超时 CTS + 经 `Interlocked.Exchange(ref _closeInvoked, 1) == 0` 单次调用 `WebSocket.CloseAsync()` 打断阻塞中的 `SendAsync`。
    - `void onTransportClosed()`（专供 `OnWebSocketClosed` 客户端被动断连调用）：`Interlocked.Exchange(ref _closeState, CloseStateTransportClosed)`，执行 `clearPendingReplies()` + `this._sendChannel.Writer.TryComplete()` + `Cancel()` 发送泵 CTS + `_combinator.Clear()`，确保发送泵立即退出而不滞留等待，且**绝不重复调用 `WebSocket.CloseAsync()`**。
- **TouchSocket `3.0.26` `InternalWebSocket.SendAsync` IL 核验结论：全尺寸统一单 `WSDataFrame` 直发**：
  - 实测本机 NuGet `TouchSocket.Http 3.0.26` 的 IL：`IWebSocket.SendAsync(ReadOnlyMemory<byte>, bool)`（`<SendAsync>d__31`）内部每次都会 `new WSDataFrame()` 并 `AppendBinary(memory.Span)`（**第 1 次拷贝**进 `ByteBlock`），随后进入 `SendAsync(WSDataFrame, bool)`（`<SendAsync>d__32`）再次 `new ByteBlock(frame.MaxLength)` 调用 `BuildResponse`（**第 2 次拷贝**）才写入 socket。
  - 因此若先租 `ArrayPool` 拼接反而变成 **3 次拷贝**；拆两段 `SendAsync(header, false)` + `SendAsync(payload, true)` **既非零拷贝也非零 LOH**（大包仍会被两次拷入 `ByteBlock`/`BytePool`），还多发一个分片帧、多一次系统调用，并有中途失败导致 `InternalWebSocket.m_isCont` 状态残留的风险。
  - **统一单帧直发实现**（无 `ArrayPool`、无 `64 KB` 分支、无双帧分片，中小包从 3 拷贝降至 2 拷贝，大包保持干净单 WebSocket 帧；**M1 外部临时 .NET 单测须实测 TouchSocket `3.0.26` 手动赋值 `WSDataFrame.PayloadData = new ByteBlock(...)` 并 `AppendBinary` 后的读写位置——必要时补 `SeekToStart()`——以及 `using var frame` `Dispose()` 的池归还行为**）：
    ```csharp
    var payload = item.Packet.payload;
    using var frame = new WSDataFrame {
        Opcode      = WSDataType.Binary,
        FIN         = true,
        PayloadData = new ByteBlock(6 + payload.Length),
    };
    Span<byte> header = stackalloc byte[6];
    BinaryPrimitives.WriteUInt32LittleEndian(header[..4], item.RequestId);
    BinaryPrimitives.WriteUInt16LittleEndian(header.Slice(4, 2), item.Packet.msgCode);
    frame.AppendBinary(header);
    if (!payload.IsEmpty) {
        frame.AppendBinary(payload.Span);
    }
    await this._webSocket.SendAsync(frame, endOfMessage: true);
    ```

### 4.4 `INetService` / `NetService` 匹配规则（`broadcast` 外提上下文）、`Program.cs` 停机顺序、`StopAsync` 排空与显式 `push` 重载
修改 `Twgs.Common/src/Net/INetService.cs`、`Twgs.MainServer/src/Net/NetService.cs` 与 `Twgs.MainServer/src/Program.cs`：
- **所有既有 `send(...)` 与 `broadcast(...)` 方法签名 100% 保留不变**，内部统一经由 `_sendToConnection(connectionId, msg)` 自动完成匹配打标。
- **不再在 `NetService` 维护全局 `_pendingReplies`**（已下沉到 `NetClientConnection`）。
- **修正 `Program.cs` 停机顺序、`SIGTERM` 信号处理 + 停服广播与排空迁入 `IHostedService.StopAsync(CancellationToken)`**：
  - 修正现有 `NetService.cs:459-476` 在同步 `void OnStopping()` 里调用关闭后立即同步执行 `this._webSocketService.Stop()` 导致 `closeGracefully()` 排空被直接摧毁的 Bug；
  - **关键修复 1（停机顺序）**：当前 [Program.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Program.cs#L109-L115) 将 `AddHostedService<NetService>` 注册在 `.UseOrleans(...)` **之前**。由于 .NET Generic Host 按注册**逆序**调用 `IHostedService.StopAsync()`，停机时会先触发 `OnStopping()`（置 `_IsOnStoppingCalled = true`）→ 等 `Orleans SiloHostedService.StopAsync()` 停完所有 Grain → 最后才轮到 `NetService.StopAsync()`，导致维护通知来不及发出就先被断连。**必须将 `AddHostedService<NetService>` 移至 `.UseOrleans(...)` 之后（另接一段 `.ConfigureServices(...)`）**，确保启动时 Silo 先就绪、**停机时 `NetService.StopAsync()` 第一个执行**；
  - **关键修复 2（`SIGTERM` 拦截）**：当前 [Program.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Program.cs#L56-L68) 仅挂了 `Console.CancelKeyPress`（`SIGINT`），未拦截 Linux/PM2/Docker 常用的 `SIGTERM`。必须改用 `await s_silo.RunAsync()` 或补齐 `PosixSignalRegistration.Create(PosixSignal.SIGTERM, ...)`（与 `Console.CancelKeyPress` 共用幂等触发 `_stopSiloAsync()`），否则线上优雅停机与 `StopAsync()` 排空可能根本不会被触发；
  - **关键修复 3（`OnTimerTick` 停服守卫）**：在 `NetService.OnTimerTick()` 首行加入 `if (this._IsOnStoppingCalled) { return; }` 并在 `StopAsync()` 中退订 tick listener，防止停服排空期间定时器误踢连接或向正在关闭的 Silo 发起 `IGrainChatManager` 调用。
  ```csharp
  public async Task StopAsync(CancellationToken cancellationToken) {
      this._Logger.LogInformation("[StopAsync] Start!");
      this._IsOnStoppingCalled = true;
      Timer.RemoveTickListener(GcMisc.TimerParams.EverySecond, this.OnTimerTick);

      var msgForDisconnect     = new NetMessageTypes.MessageContainer();
      var msgDataForDisconnect = (msgForDisconnect.MsgCommonServerDisconnect ??= new()).S ??= new();
      msgDataForDisconnect.ErrorCode = (int)ServerErrorCode.ServerDisconnect0001;
      this.broadcast(msgForDisconnect.createNetPacket(), false);

      var drainTasks = this.CloseAllConnectionsGracefully();
      try {
          await Task.WhenAll(drainTasks).WaitAsync(TimeSpan.FromSeconds(2), cancellationToken);
      } catch (Exception ex) when (ex is TimeoutException or OperationCanceledException) {
          this._Logger.LogWarning(ex, "[StopAsync] Graceful WebSocket drain timed out; aborting remaining connections.");
          this.AbortRemainingConnections(); // 对尚未退出的慢连接补调 connection.abort()，确保发送泵确定性结束
      }

      await this._webSocketService.StopAsync();
  }
  ```
  `OnStopping()` 仅负责尽早置 `this._IsOnStoppingCalled = true;` 拒绝新握手并静默丢弃新入站帧，不再同步调用 `CloseAllConnections()` 或 `_webSocketService.Stop()`。
- **新增显式纯推送重载 `push(...)`**（无视 `RequestContext`，恒以 `requestId = 0` 入队）：
  ```csharp
  public void push(in ConnectionIdType connectionId, NetPacket msg);
  public void push(int userId, NetPacket msg);
  public void push(in IEnumerable<int> userIdArray, NetPacket msg);
  public void pushBroadcast(NetPacket msg, bool usersOnly);
  ```
- **核心匹配辅助方法 `_sendToConnection(ConnectionIdType connectionId, NetPacket msg)` 与 `broadcast` / 批量 `send` 循环外提**：
  ```csharp
  private void _sendToConnection(ConnectionIdType connectionId, NetPacket msg) {
      var connection = this.getConnection(connectionId);
      if (connection is null) {
          return;
      }

      if ((RpcReplyContext.getCurrent() is { RequestId: > 0 } ctx)
          && (ctx.ConnectionId == connectionId)
          && (msg.msgCode == ctx.ExpectedMsgCode)
          && connection.tryConsumePendingReply(ctx.RequestId)
      ) {
          // 减负优化：清除当前执行流上的过期上下文（注：不会反向影响上层 await 栈；唯一正确性防线是上面的 tryConsumePendingReply）
          RequestContext.Remove(RpcReplyContext.Key);
          connection.send(ctx.RequestId, msg);
          return;
      }

      connection.send(0u, msg);
  }
  ```
  - **`broadcast(msg, usersOnly)` 与 `send(IEnumerable<...>, msg)` 优化**：类似 `GrainChatPublicChannel.exeChatAddMessage` 通过 `broadcast()` 给包括发起者在内的全服用户回包时，在 `foreach` 循环**外部**只读取一次 `var ctx = RpcReplyContext.getCurrent();`，仅当 `ctx is { RequestId: > 0 } && msg.msgCode == ctx.ExpectedMsgCode` 时检查 `connectionId == ctx.ConnectionId && connection.tryConsumePendingReply(ctx.RequestId)`——命中并发送 `ctx.RequestId` 后立即执行 `RequestContext.Remove(RpcReplyContext.Key)` 并将局部 `ctx = null`，其余连接直接 `connection.send(0u, msg)`，避免全服广播重复查 N 次 `AsyncLocal`。
  - 说明：
    - **严格只认 `ctx.ExpectedMsgCode`，移除 `MsgCommonError` 隐式放行**：全仓实测 280 个 `Nmh` 与 37 个 Grain **0 处**业务代码发送 `MsgCommonError`，只有 `NetService` 入口层（限流、`0000`/`0001`/`0002`/`0003`/`0004`/`0005`）会显式调用 `connection.send(requestId/0u, ...)`。移除隐式放行既零成本又堵死了 fire-and-forget 意外劫持 RPC 回包槽位的口子。
    - **为何无需任何调用点改动即可防串包**：在迷雾战局 `Common.postProcessMpwWarOperation`、`Grain{Mrr,Mmr,Atr}Room` 隐藏 CO、同账号多标签页同步以及 `foreach (userId)` 循环中，只有 `ctx.ConnectionId == connectionId`（发起请求的那一条连接）且消息号严格匹配时才打标并销账；其他玩家、同账号其他标签页以及被消费后的二次发包均严格发 `requestId = 0` 原包。
    - **错包天然暴露**：例如 `NmhAtSetBootTimer.cs:64` 若错回 `MsgAtSetName`，因 `msgCode != ExpectedMsgCode` 不会被销账，会在 `finally` 当场打 `Error` 日志并兜底回 `0002`（我们在 M1 直接修复该 Bug）。
    - **插件 DI 结构**：`WebSocketReceivedPlugin` / `WebSocketClosedPlugin` 为 `NetService` 私有嵌套类，当前 TouchSocket 容器仅注册了 `INetService`。施工时需在 `setupWebSocketService()` 中同步 `a.RegisterSingleton<NetService>(this);`，以便接收插件直接调用 `handleWithGuardAsync`。

### 4.5 `NetService.OnWebSocketReceived` 入口守卫（停服静默丢弃 + 分片重组 + 6B 直读）与生成版 `NmhPublics`
0. **停服中静默丢弃入站帧**：在 `OnWebSocketReceived` 头部检测 `if (this._netService.getIsOnStoppingCalled()) { return; }`——**严禁调用 `webSocket.SafeCloseAsync()`**（现有 L666 会绕过发送泵裸断连，导致 `MsgCommonServerDisconnect` 尚未排空就被截断并触发客户端自动重连循环）。
1. **分片重组与活动时间戳更新**：同时处理 `WSDataType.Binary` 与 `WSDataType.Cont`（修复 `NetService.cs:696-708` 静默丢弃分片帧导致代理分片上传超时的 Bug）。通过 `connection.TryCombineFrame(e.DataFrame, out var wsMessage, out var isTooLarge)` 重组完整消息：
   - 若 `isTooLarge`：打 `Warning` 日志，回 `connection.send(0u, createCommonErrorPacket(ServerErrorCode.NetService_OnWebSocketReceived_0004))`（或 `abort()`）并 `return`；
   - 若尚未集齐（`wsMessage is null`）：更新活动时间戳后直接 `return`；
   - 否则 `using (wsMessage)` 获取完整 `span = wsMessage.PayloadData.Span`，更新 `connection.setLastActivityTimestamp(...)`。
2. **帧长校验与 $O(1)$ 提取 `requestId` + `msgCode`**：
   - 若 `span.Length < 6`，直接 `return`。
   - `var requestId = BinaryPrimitives.ReadUInt32LittleEndian(span[..4]);`
   - `var msgCode = BinaryPrimitives.ReadUInt16LittleEndian(span.Slice(4, 2));`
   - `var cSpan = span[6..];`
3. **全局限流**（已受 `_limiterLock` 保护）：若 `!connection.checkAndUpdateLimiter(NetRequestLimiter.getLimiterForAll(), out var retryAfterMs)`：
   - 通过 `createCommonErrorPacket(ServerErrorCode.Common_RequestTooFrequent_0001, retryAfterMs)` 构造携带权威 `retryAfterMs` 的 `MsgCommonError(Common_RequestTooFrequent_0001)`，直接 `connection.send(requestId, packet)` 并 `return`。
4. **前置上行 `requestId > 0` 校验（位于解包之前）**：
   - 若 `StrictRequireRequestId && requestId == 0`：调用 `connection.send(0u, makeCommonError(NetService_OnWebSocketReceived_0000))` 并 `return`（**M1–M8 为 `false`，M9 改为 `true`**）。
5. **同步直达生成版 `NmhPublics.tryCreateHandler(msgCode, cSpan)`（零手写线缆解析，前置 `0004` 拒收）**：
   - 同步调用由 `ProtoGenerator` 自动生成的 `NmhPublics.tryCreateHandler(msgCode, cSpan)`：内部按 `msgCode` 执行 $O(1)$ `switch` 并直接 `MsgXxx.Types.C.Parser.ParseFrom(cSpan)`，返回可执行闭包 `Func<INetService, IClusterClient, string, uint, Task>?`（`cSpan` 必须在同步返回前完成解析，绝不跨 `await` 捕获 `ReadOnlySpan<byte>`；末尾 `uint` 参数供后续 `Dispatch<TRes>` 显式回包使用）。若返回 `null`（未知 `msgCode` / 无 `C` 纯推送）或捕获 `InvalidProtocolBufferException`，**在登记 `_pendingReplies` 之前**打 `Warning` 日志，回传 `connection.send(requestId, createCommonErrorPacket(ServerErrorCode.NetService_OnWebSocketReceived_0004))` 并 `return`——**绝不误触发服务端 `LogError` 与 `0002`**。
6. **并发重复 `requestId` 与在途上限守卫（禁止回显冲突 `requestId`，保护合法在途请求）**：
   - 若 `requestId > 0`：
     - `var regResult = connection.tryRegisterPendingReply(requestId, msgCode);`
     - 若为 `DuplicateRequestId`：打 `Warning` 日志，**立即以 `requestId = 0` 回传** `connection.send(0u, makeCommonError(NetService_OnWebSocketReceived_0003))`（或直接 `connection.abort()`）并 `return`——**绝不回显原 `requestId`**（否则会误杀客户端上合法的在途请求），**绝不进入 `handleWithGuardAsync`，绝不触碰已有合法槽位**。
     - 若为 `TooManyInFlight`：打 `Warning` 日志，回传 `connection.send(requestId, makeCommonError(NetService_OnWebSocketReceived_0005))` 并 `return`。
7. **异步托管执行（在 async 方法内部设置 `RequestContext`）**：
   ```csharp
   private async Task handleWithGuardAsync(
       ConnectionIdType                                         connectionId,
       uint                                                     requestId,
       ushort                                                   expectedMsgCode,
       Func<INetService, IClusterClient, string, uint, Task>    invokeHandler
   ) {
       if (requestId > 0) {
           RequestContext.Set(RpcReplyContext.Key, new RpcReplyContext(connectionId, requestId, expectedMsgCode));
       } else {
           RequestContext.Remove(RpcReplyContext.Key);
       }

       try {
           await invokeHandler(this, this._OrleansClusterClient, connectionId, requestId);
       } catch (Exception ex) {
           this._Logger.LogError(ex, "Unhandled exception while handling request {RequestId} (msgCode {ExpectedMsgCode}) on {ConnectionId}", requestId, expectedMsgCode, connectionId);
           if ((requestId > 0)
               && (this.getConnection(connectionId) is { } conn)
               && conn.tryConsumePendingReply(requestId)
           ) {
               conn.send(requestId, createCommonErrorPacket(ServerErrorCode.NetService_OnWebSocketReceived_0001));
           }
       } finally {
           RequestContext.Remove(RpcReplyContext.Key);
           if ((requestId > 0)
               && (this.getConnection(connectionId) is { } conn)
               && conn.tryConsumePendingReply(requestId)
           ) {
               this._Logger.LogError("Missing reply for request {RequestId} (msgCode {ExpectedMsgCode}) on {ConnectionId}", requestId, expectedMsgCode, connectionId);
               conn.send(requestId, createCommonErrorPacket(ServerErrorCode.NetService_OnWebSocketReceived_0002));
           }
       }
   }
   ```
   - `OnWebSocketClosed` 在 `removeConnection(connectionId)` 返回后直接调用 **`removedConnection?.onTransportClosed()`**：完成 **$O(1)$** 待回包清理、关闭 `_sendChannel`、取消发送泵 CTS 并清空分片组合器（不重复调 `CloseAsync()`）。
8. **自动生成 `NmhPublics.Generated.cs`（编译期 100% 覆盖保证 + `Dispatch<TRes>` 双签名演进）**：
   - 将原手写 `NmhPublics.cs` 中 280 条线性 `??` 链删除或缩减为仅保留说明注释（或直接由 `ProtoGenerator` 生成的 `NmhPublics.Generated.cs` 取代，`public static partial class NmhPublics` 定义见 3.2）。
   - **四重收益**：消除 280 步线性判空与 300+ 行手写维护负担；零 `MessageContainer` 堆分配与零手写线缆解析；新增带 `C` 消息若漏写 `Nmh*` handler 直接**编译报错**，彻底取代运行时反射覆盖单测；并预留 `Task<MsgXxx.Types.S>` 显式返回签名供后续新接口摆脱隐式 `RequestContext`。

### 4.6 后端精准改动清单（仅 4 处 `Suppress`/`push` + 6 处既有 Bug + 摘要标志位 + 退役 487 + 20 处缓存保留核对）

1. **全仓仅 4 处同消息重入隔离点（M1 完成）**：
   - `Twgs.Grains.Common/src/Wars/GrainMpwWar.cs`：`checkAndHandleAutoActionRecursively()`（L1157）方法体使用 `using (RpcReplyContext.Suppress())`（防止 `exeMpwExecuteWarOperation` 在执行真人操作前先执行自动操作，把自动操作的 `MsgMpwExecuteWarOperation` 误打标为真人请求的 `requestId`）。
   - `Twgs.Grains.Common/src/Rooms/GrainMcrRoom.cs`（L977）、`GrainCcrRoom.cs`（L978）、`GrainMfrRoom.cs`：`_deleteRoom()` 内发送 `Msg*GetRoomStaticInfo` 改为调用 `this._netService.push(...)`（防止 `exeGetRoomStaticInfo` 在 `_checkAndInit` 发现房间过期时触发删房把删房空通知误打标）。
   - *已核查排除*：`GrainAtrRoom._deleteRoom`（L318）、`GrainMmrRoom._deleteRoom`（L334）、`GrainMrrRoom._deleteRoom`（L334）均不发网络包，无需处理。
   - *自动隔离说明*：`GrainUser` 登录附带 9 推、8 处 `MsgChatUpdateReadProgress`、12 处 `GrainAutoTourney*` 内部 `exeAtGet*`、2 处战役/肉鸽时间戳、`NmhMeSubmitNormalMap -> Chat`、`exeDeletePlayer` 被踢通知、`exe*SetBannedCoIdArray` 附带 `GetRoomPublicInfo`、`create*AndBroadcast` 附带 `BroadcastGameStart` 均因消息号不同或连接不同或主回包已销账而**自动走 `requestId = 0`，无需任何改动**。

2. **6 处既有后端 Bug 必修清单（M1 一并修复）**：
   1. **`NmhUserGetPublicInfoArray` 直返数组改造**：移除原有“先回空 ACK 再 fire-and-forget 推 N 个 `MsgUserGetPublicInfo.S`”模式。在 `IGrainUser` 新增 `Task<byte[]?> getEncodedUserPublicInfo()`；**注意** `GrainUser._encodedMsgUserGetPublicInfo`（L1607–L1634）缓存的是 `MsgUserGetPublicInfo.S` 的 `NetPacket` 而非裸 `UserPublicInfo` 字节，因此须抽取共用 `_generateUserPublicInfo()` 辅助方法，或单独维护 `byte[]? _encodedUserPublicInfo` 并在现有全部 **14** 处 `_encodedMsgUserGetPublicInfo = null` 同步置空。`NmhUserGetPublicInfoArray` 并发拉取存在用户的 `UserPublicInfo` 填入 `responseData.UserPublicInfoArray` 后单次返回。
   2. **`GrainChatMapReview.exeChatAddMessage`（L64–L79）**：地图委员会成员（`requesterUserId != toTarget`）发言时，目前对发起者的发包在未 await 的 `_ = Task.WhenAll(taskList)` 异步任务中，必触发 `Missing reply (0002)`。必须将对发起者的 `this._netService.send(requesterUserId, encodedResponse)` 提到同步路径，并在异步委员广播循环中排除 `requesterUserId`。
   3. **`NmhGmUpdateReplayInfo`（L53–L64）**：目前在 `for` 循环中每命中一条发一次 `MsgGmUpdateReplayInfo.S`（0 条命中触发 `0002`，多条命中后续包被客户端丢弃且易超 15s）。改为校验通过并置 `isGenerating = true` 后**立即回单次 ACK**，再在后台任务执行循环并用 `try/finally` 重置 `isGenerating = false`。
   4. **`GrainMpwWar.exeMpwExecuteWarOperation`（L843–L853）与 `Executor.sendResponseForError`（L168–L181）**：移除 `Executor.executeAndRespond` 已回错返回 `null` 后的第二次重复 `MsgMpwExecuteWarOperation` 错误包发送，并在 `Executor.sendResponseForError` 中补充设置 `responseData.WarId = war.getWarId()` 保持错误包字段一致。
   5. **`NmhAtSetBootTimer.cs:64` 拼写 Bug**：错误回包目前误构造成 `response.MsgAtSetName`，应改为 `response.MsgAtSetBootTimer`。
   6. **`Grain{Mcr,Ccr,Mfr}Room.exeGetRoomPlayerInfo` 失效房间双包冲突**（`GrainMcrRoom.cs:366-376`、`GrainCcrRoom.cs:366-375`、`GrainMfrRoom.cs`）：目前在 `roomInfo is null` 时连发两包同名 `Msg*GetRoomPlayerInfo`（先发带 `ErrorCode` 错误包消费 `requestId` → 前端 `ReadResource` 置 `status: "error"`，紧接着发 `ErrorCode = 0, RoomPlayerInfo = null` 走 Push → 0.1ms 后把快照覆写成 `status: "ready", data: null`）。**必须固定改为返回单包成功响应 `ErrorCode = 0, RoomId = roomId, RoomPlayerInfo = null`**（参照 `NmhUserGetPublicInfo` 对不存在用户的处理；**严禁改为仅发错误包**——实测 [McrRoomInfoPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiCustomRoom/view/McrRoomInfoPanel.ts#L375-L384) 及 `Ccr`/`Mfr` 对应面板依赖收到 `RoomPlayerInfo == null` 的成功消息来自动关窗返回列表，若改发非 0 `ErrorCode` 会导致 `request()` reject 并跳过 `afterCommit`，使玩家卡死在已删除房间面板里）。
   - *死代码同步清理*：随 `CommonProto.proto` 将字段 `487` 设为 `reserved 487;`，一并删除 `Twgs.Common/src/Net/NetRequestLimiter.cs` 中未被引用的 `NrlGmDeleteSpmAllScoreAndReplay`。
   - *摘要标志位填充（配合治本冷缓存排位图筛选风暴）*：在 `Twgs.Common/src/ProtoHelpers/PhMapNormalMapBriefData.cs` 的 `create()` 中复用现有 `templateWarRuleArray` 循环，显式计算并写入 `normalMapBriefData.setHasMrwFogRule(...)` 与 `normalMapBriefData.setHasMrwNonFogRule(...)`（检查 `availability.getCanMrw()` 与 `templateWarRule.getWarRuleCommonData()?.getHasFogByDefault()`），同时确保 `hasMrwFogRule` 与 `hasMrwNonFogRule` 在新生成摘要中始终显式存在（`true` 或 `false`，不为未设置）。

3. **保留的 13 个 Grain / 20 处纯净缓存 `NetPacket` 清单（全部零改动原样保留）**：
   - `GrainAutoTourney` (3)：`_encodedMsgAtGetTourneyInfo`、`_encodedMsgAtGetFullMapInfo`、`_encodedMsgAtGetFullBracketInfo`
   - `GrainAutoTourneyManager` (1)：`_encodedMsgAtGetPhaseInfo`
   - `GrainCampaignLeaderboard` (2)：`_encodedMsgCampaignGetCampaignLeaderboard`、`_encodedMsgCampaignGetCampaignMapLeaderboardDict`
   - `GrainLbMrwRank` (1)：`_encodedRankList`
   - `GrainLbSpmOverall` (1 dict)：`_encodedMsgDictForLbSpmOverallGetTopDataArray`
   - `GrainNormalMap` (2)：`_encodedMsgNormalMapGetBriefData`、`_encodedMsgMapGetRawData`
   - `GrainNormalMapManager` (2)：`_encodedMsgMapGetMapTag`、`_encodedMsgNormalMapGetAllEnabledBriefDataVersions`
   - `GrainReplayManager` (2)：`_encodedMsgCommonGetCoStatistics`、`_encodedMsgReplayGetAllInfoVersions`
   - `GrainRlwLeaderboard` (1)：`_encodedMsgRlwGetLeaderboard`
   - `GrainCcrRoom` (1)：`_encodedMsgCcrGetRoomStaticInfo`
   - `GrainMcrRoom` (1)：`_encodedMsgMcrGetRoomStaticInfo`
   - `GrainMfrRoom` (1)：`_encodedMsgMfrGetRoomStaticInfo`
   - `GrainUser` (2)：`_encodedMsgUserGetPublicInfo`、`_encodedMsgUserGetBriefInfo`

---

## 5. 前端网络、重试、读模型与极简单向 DAG 架构规范（`TinyWarsClientInVite`）

### 5.1 `Logger`、`WebsocketConnection`、`Retry` 与 `Networks_Manager.request()` 双通道

#### A. `src/Logger.ts` 与 `src/networks/WebsocketConnection.ts` 改动
1. **`src/Logger.ts`**：新增导出 `export function checkIsLogEnabled(): boolean { return LOG_LEVEL <= LogLevel.Log; }`，避免关闭日志时调用方仍执行昂贵的 `toJson()`。
2. **`src/networks/WebsocketConnection.ts`**（**移除 `MessageContainer` 导入**）：
   - 新增 `sendFrame(requestId: number, msgCode: number, payload: Uint8Array): void`：分配 `new Uint8Array(6 + payload.byteLength)`，用 `DataView` 写入小端 `uint32` `requestId`（offset `0`）与小端 `uint16` `msgCode`（offset `4`），拷贝 `payload` 到 offset `6` 并发送。
   - 构造参数增加可选钩子 `shouldDecodeRequestId?: (requestId: number) => boolean`，回调签名升级为 `callbackOnConnectionData: (connection, decoded: Networks_NetProtocolMap.DecodedNetResponse, requestId: number) => void`。
   - `_onWebSocketConnectionData` 收到二进制帧后：
     - 校验 `rawBytes.byteLength >= 6`，否则 `Logger.warn(...)` 并直接 `return`；
     - `const view = new DataView(rawBytes.buffer, rawBytes.byteOffset, 6);`
     - `const requestId = view.getUint32(0, true);`
     - `const msgCode = view.getUint16(4, true);`
     - **迟到包零解码丢弃**：若 `requestId !== 0 && shouldDecodeRequestId && !shouldDecodeRequestId(requestId)`，直接 `return`（跳过 `decodeResponsePayload`）；
     - **`try/catch` 安全直解**：
       ```ts
       let decoded: Networks_NetProtocolMap.DecodedNetResponse | null;
       try {
           decoded = Networks_NetProtocolMap.decodeResponsePayload(msgCode, rawBytes.subarray(6));
       } catch (error) {
           Logger.warn(`WebsocketConnection failed to decode msgCode=${msgCode}, requestId=${requestId}:`, error);
           return;
       }
       if (decoded == null) {
           Logger.warn(`WebsocketConnection received unknown msgCode=${msgCode}, requestId=${requestId}.`);
           return;
       }
       ```
       （防止畸形帧抛 `RangeError` 打到 `AppCore.ts` 的 `window.onerror`，既弹全屏错误框又自动给管理员私聊发报错。）
     - **日志求值守卫与字节数修正**：仅在 `Logger.checkIsLogEnabled()` 为 `true` 时才调用 `decoded.sData.toJson()` 并打印日志（直接用 `decoded.msgName`）；同时将 L152 旧 Fleck 帧头遗留的 `rawBytes.byteLength + 4` 修正为 `rawBytes.byteLength`。

#### B. 新增 `src/networks/Retry.ts`（在 `src/internal.ts` 导出为 `Networks_Retry`，位于 `Networks_Manager` 之后）
独立通用组合子，与 `ReadResource` 完全解耦，提供 `withRetry`、`requestWithRetry` 与轻量并发闸门 `createConcurrencyLimiter`（**取消客户端盲猜令牌桶**：核查服务端 `NetRequestLimiter.cs` 可知大量 `ReadResource` 接口真实限流为 `(2, 1/s)`，如 `NrlMeGetMapData`、`NrlReplayGetData`、`NrlSpmGetWarSaveSlotFullData`、`NrlCampaignGetMapRawData`、`NrlRlwGetMapRawData`、`NrlRlwGetUserSaveFullData`、`NrlAtGetTourneyInfo`，前端写死 `perMsgBurst=12 / perMsgRatePerSec=8` 不仅失真漂移还引入非 FIFO 轮询争用；改由服务端权威 `retryAfterMs` 反馈 + 适度放宽服务端已做预编码内存缓存的只读查询限流桶协同）：
```ts
import {
    Networks_Manager,
    type Networks_NetProtocolMap,
    Utils_ServerErrorCode,
} from "../internal.ts";

export interface RetryAttemptContext {
    readonly attempt       : number;
    readonly isLastAttempt : boolean;
}

export interface RetryOptions {
    readonly maxRetryCount?   : number; // 默认 5（对齐旧 CachedDataAccessor，保证冷缓存批量拉取稳定完成）
    readonly baseDelayMs?     : number; // 默认 1000（指数退避基数，上限 8_000）
    readonly signal?          : AbortSignal;
    readonly shouldRetry?     : (error: unknown) => boolean;
    readonly getRetryDelayMs? : (attempt: number, baseDelayMs: number, error?: unknown) => number;
}

export interface ConcurrencyLimiter {
    run<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T>;
}

/**
 * 轻量请求并发闸门：仅包裹单次 Networks_Manager.request() 尝试（withRetry 在外层！），
 * 避免撞 0001 进入 1s–8s abortableSleep 时空占全局槽位导致跨业务队头阻塞或重入死锁。
 * 心跳与用户交互写命令不走此队列，保持高优直通。
 */
export function createConcurrencyLimiter(maxConcurrent: number): ConcurrencyLimiter {
    let activeCount = 0;
    const queue: Array<() => void> = [];

    const drain = (): void => {
        while ((activeCount < maxConcurrent) && (queue.length > 0)) {
            const next = queue.shift()!;
            next();
        }
    };

    return {
        run<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
            if (signal?.aborted) {
                return Promise.reject(new Networks_Manager.NetworkRequestError("aborted", "", 0, "Request aborted while queued"));
            }
            return new Promise<T>((resolve, reject) => {
                let started = false;
                const onAbort = (): void => {
                    if (started) {
                        return;
                    }
                    const idx = queue.indexOf(start);
                    if (idx >= 0) {
                        queue.splice(idx, 1);
                    }
                    reject(new Networks_Manager.NetworkRequestError("aborted", "", 0, "Request aborted while queued"));
                };
                const start = (): void => {
                    started = true;
                    signal?.removeEventListener("abort", onAbort);
                    ++activeCount;
                    void fn().then(resolve, reject).finally(() => {
                        --activeCount;
                        drain();
                    });
                };

                if (activeCount < maxConcurrent) {
                    start();
                } else {
                    signal?.addEventListener("abort", onAbort, { once : true });
                    queue.push(start);
                }
            });
        },
    };
}

/** 全仓共享的后台/读模型 RPC 并发闸门（默认 16，仅包单次 request 尝试）。 */
export const backgroundRequestLimiter = createConcurrencyLimiter(16);

export function abortableSleep(delayMs: number, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) {
        return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
        const timer = globalThis.setTimeout(() => {
            signal?.removeEventListener("abort", onAbort);
            resolve();
        }, delayMs);
        const onAbort = (): void => {
            globalThis.clearTimeout(timer);
            resolve();
        };
        signal?.addEventListener("abort", onAbort, { once : true });
    });
}

// 默认重试限流错误（0000/0001）与单连接在途上限（0005）；不对 15s timeout 做 5 连重试（防 113s 挂起与 Grain 过载雪崩）。
// 若调用方确需对极少数幂等只读请求允许 1 次超时重试，显式传入自定义 shouldRetry + maxRetryCount: 1。
export function defaultShouldRetry(error: unknown): boolean {
    if (!(error instanceof Networks_Manager.NetworkRequestError)) {
        return false;
    }
    return (error.kind === "server_error")
        && ((error.errorCode === Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0000)
            || (error.errorCode === Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0001)
            || (error.errorCode === Utils_ServerErrorCode.ServerErrorCode.NetService_OnWebSocketReceived_0005));
}

function _getRetryAfterMs(error: unknown): number | undefined {
    if (!(error instanceof Networks_Manager.NetworkRequestError)) {
        return undefined;
    }
    const response = error.response;
    if ((response != null) && (typeof response === "object") && ("getRetryAfterMs" in response) && (typeof response.getRetryAfterMs === "function")) {
        const ms = response.getRetryAfterMs();
        if ((typeof ms === "number") && (ms > 0)) {
            return ms;
        }
    }
    return undefined;
}

export function defaultGetRetryDelayMs(attempt: number, baseDelayMs: number, error?: unknown): number {
    const serverRetryAfterMs = _getRetryAfterMs(error);
    if (serverRetryAfterMs != null) {
        const clamped = Math.min(10_000, Math.max(100, serverRetryAfterMs));
        return Math.round(clamped * (0.9 + 0.2 * Math.random()));
    }
    const expDelay = Math.min(8_000, baseDelayMs * (2 ** (attempt - 1)));
    const jitter   = 0.75 + 0.5 * Math.random();
    return Math.round(expDelay * jitter);
}

export async function withRetry<T>(
    fn      : (ctx: RetryAttemptContext) => Promise<T>,
    options : RetryOptions = {},
): Promise<T> {
    const maxRetryCount   = options.maxRetryCount ?? 5;
    const baseDelayMs     = options.baseDelayMs ?? 1_000;
    const shouldRetry     = options.shouldRetry ?? defaultShouldRetry;
    const getRetryDelayMs = options.getRetryDelayMs ?? defaultGetRetryDelayMs;

    for (let attempt = 0; ; ++attempt) {
        const isLastAttempt = attempt >= maxRetryCount;
        try {
            return await fn({ attempt, isLastAttempt });
        } catch (error) {
            if (isLastAttempt || options.signal?.aborted || (!shouldRetry(error))) {
                throw error;
            }
            await abortableSleep(getRetryDelayMs(attempt + 1, baseDelayMs, error), options.signal);
            if (options.signal?.aborted) {
                throw error;
            }
        }
    }
}

export interface RequestWithRetryOptions extends Omit<RetryOptions, "signal"> {
    readonly limiter? : ConcurrencyLimiter;
}

/**
 * 薄封装：
 * 1. 非末次重试自动抑制 Toast，防止 Common_RequestTooFrequent_0000 / 0005 连弹；
 * 2. 若传入 limiter，仅包裹单次 Networks_Manager.request() 尝试，abortableSleep 退避期间立即释放槽位，防止队头阻塞。
 */
export function requestWithRetry<K extends keyof Networks_NetProtocolMap.NetRequestMap>(
    msgName        : K,
    payload        : Networks_NetProtocolMap.NetRequestMap[K],
    requestOptions : Networks_Manager.RequestOptions = {},
    retryOptions   : RequestWithRetryOptions = {},
): Promise<Networks_NetProtocolMap.NetResponseMap[K]> {
    const { limiter, ...baseRetryOptions } = retryOptions;
    return withRetry(
        ({ isLastAttempt }) => {
            const sendOnce = (): Promise<Networks_NetProtocolMap.NetResponseMap[K]> =>
                Networks_Manager.request(msgName, payload, {
                    ...requestOptions,
                    suppressErrorToast : (!isLastAttempt) || (requestOptions.suppressErrorToast === true),
                });
            return limiter != null ? limiter.run(sendOnce, requestOptions.signal) : sendOnce();
        },
        { ...baseRetryOptions, signal : requestOptions.signal },
    );
}
```
> **为何不对 `timeout` 默认 5 连重试**：WebSocket 走有序 TCP。若链路假死，[TimerModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/timer/TimerModel.ts) 的 `8_000 ms` 串行心跳循环（**M2 删除旧 `_isHeartbeatAnswered` 与 `setInterval`，改用单连接 `AbortController` + 串行 `abortableSleep` 循环**；仅在 `!signal.aborted && error.kind === "timeout"` 且 `checkCanAutoReconnect()` 为 `true` 时触发 `Networks_Manager.init()` 重连）会直接将全部在途请求 fail-fast 为 `"disconnected"`；若 TCP 仍存活但请求 15s 未响应，说明 Orleans Grain 过载/卡死，再连发 5 次只会引发雪崩并拖到 113 秒才失败。
>
> **导出顺序提示**：`Retry.ts` 默认引用 `Networks_Manager.NetworkRequestError`（运行时求值，非顶层执行）；将 `Networks_Retry` 置于 `src/internal.ts` 中 `Networks_Manager` 之后，且 `Manager.ts` 不反向导入 `Retry.ts`，即可保证零循环依赖。同时在独立文件 `src/networks/RpcReadResource.ts`（导出为 `Networks_RpcReadResource`，位于 `Notifications_Dispatcher` 与 `Networks_Retry` 之后）封装声明式 `createMemory` / `createLayered`（见 5.3），收口 78 处网络读模型样板与 `legacyEvent` 派发，同时保持 `ReadResource.ts` 零耦合。

#### C. `src/networks/Manager.ts` 改动（**移除 `MessageContainer` 与 `MsgMpwCommonHandleBoot` 导入**）
```ts
import {
    Networks_NetProtocolMap,
    // ...
} from "../internal.ts";

export type NetworkRequestErrorKind =
    | "server_error"
    | "not_connected"
    | "disconnected"
    | "timeout"
    | "aborted";

export class NetworkRequestError extends Error {
    public readonly kind       : NetworkRequestErrorKind;
    public readonly msgName    : string;
    public readonly requestId  : number;
    public readonly errorCode? : Utils_ServerErrorCode.ServerErrorCode;
    public readonly response?  : unknown;
    // constructor ...
}

export type RequestOptions = {
    timeoutMs?          : number;      // 默认 15_000；<= 0 表示禁用超时
    signal?             : AbortSignal;
    suppressErrorToast? : boolean;     // 默认 false
};

// 直接复用 ProtoGenerator 生成的扁平 NetRequestMap / NetResponseMap（零 290 项条件类型开销）
export function request<K extends keyof Networks_NetProtocolMap.NetRequestMap>(
    msgName : K,
    payload : Networks_NetProtocolMap.NetRequestMap[K],
    options?: RequestOptions,
): Promise<Networks_NetProtocolMap.NetResponseMap[K]>;

// 强类型 Push 订阅（仅接收 requestId === 0 的服务端推送，返回退订函数；取代冗长的 MessageCodes 写法）
export function onPush<K extends keyof Networks_NetProtocolMap.NetResponseMap>(
    msgName  : K,
    callback : (data: Networks_NetProtocolMap.NetResponseMap[K]) => void,
): () => void;
```
- **$O(1)$ 零反射编码**：`request()` 内部直接调用 `const { msgCode, payload: bytes } = Networks_NetProtocolMap.encodeRequestPayload(msgName, payload)`，同时支持 `C` Protobuf 实例（避免大地图/战局操作/存档上传路径 `.toJson() -> fromJson()` 双重深拷贝）与 `CJson`，零 `as any`，零 290 字段初始化扫描。
- **$O(1)$ 读取 `errorCode`（严禁 `sData.toJson()`）**：
  ```ts
  function _getResponseErrorCode(sData: unknown): number | undefined {
      if ((sData != null) && (typeof sData === "object") && ("getErrorCode" in sData) && (typeof sData.getErrorCode === "function")) {
          const code = sData.getErrorCode();
          return (typeof code === "number") ? code : undefined;
      }
      return undefined;
  }
  ```

**执行与结算语义**：
1. `options?.signal?.aborted` 为 `true` → 立即 `reject(NetworkRequestError("aborted", ...))`，不发包、不弹 Toast。
2. 未连接（`!connection || !connection.isConnected`）→ 若 `!options?.suppressErrorToast` 调 `_feedbackHandler?.onSendWhileDisconnected?.()`；立即 `reject(NetworkRequestError("not_connected", ...))`。
3. 分配 `requestId`：模块级全局 `_nextRequestId`（`uint32` 单调自增，回绕 `0xFFFFFFFF -> 1`，绝不为 `0`，**不在 `initConnection` / `destroyConnection` 中重置**）。
4. 调用 `Networks_NetProtocolMap.encodeRequestPayload(msgName, payload)` 编码并 `connection.sendFrame(requestId, msgCode, bytes)`（日志打印直接用入参 `msgName`，彻底消灭 `getMessageName`）。
5. 登记 `_pendingRequests.set(requestId, entry)` 并挂载超时定时器（默认 `15_000 ms`）与 `signal.addEventListener("abort", ..., { once: true })`。
6. `initConnection()` 向 `WebsocketConnection` 传入 `shouldDecodeRequestId: (reqId) => _pendingRequests.has(reqId)`，让超时/取消后的迟到包在解码前即被丢弃。
7. `_onConnectionClosed` / `_onConnectionErrored` / `destroyConnection` → 清空 `_pendingRequests` 并全部 fail-fast `reject("disconnected")`（不重复弹 Toast）。
8. **收包路由 `dispatchDecoded(decoded: DecodedNetResponse, requestId = 0)`**（`Manager.ts` 与 `WebsocketConnection.ts` 不再导入 `MessageContainer.ts` 或 `MsgMpwCommonHandleBoot.ts`，`_onConnectionData` 用 `decoded.msgName === "MsgCommonServerDisconnect"` 判定停服断连；`decoded.sData` 恒非空）：
   - **当 `requestId !== 0`（RPC 回包通道）**：取出并删除 `_pendingRequests.get(requestId)`，未命中直接丢弃；清理定时器与 `abort` 监听；若 `decoded.msgName === "MsgCommonError"`、或 `decoded.msgName !== entry.msgName`（纵深防御）、或 `_getResponseErrorCode(decoded.sData)` 非 `0`，按 Toast 策略提示（仅 `decoded.msgName === "MsgMpwCommonHandleBoot"` 与 `Common_RequestTooFrequent_0001` 豁免；`0000`/`0005` 在 `requestWithRetry` 非末次尝试中自动抑制）并 `reject(NetworkRequestError("server_error", ...))`；否则 `resolve(decoded.sData)`。**直接 `return`，绝不转发给 Push 监听器**。
   - **当 `requestId === 0`（Push 通道）**：分发给 `onPush` / 既有 `addListeners`（错误提示检查同样改用 `_getResponseErrorCode(decoded.sData)` 与 `decoded.msgName === "MsgMpwCommonHandleBoot"`）。
9. **过渡与清理**：M1–M8 期间保留 `@deprecated export function send(containerJson: LegacySendContainerJson)`，其中 `export type LegacySendContainerJson = Partial<{ [K in keyof Networks_NetProtocolMap.NetRequestMap]: { c?: Networks_NetProtocolMap.NetRequestMap[K] } }>;`（彻底摆脱已停生成的 `MessageContainerJson`！从 `containerJson` 取出唯一 `[msgName, { c }]`，调 `encodeRequestPayload` 后 `connection.sendFrame(0, msgCode, bytes)`，后端 `StrictRequireRequestId = false` 放行），**M9 彻底删除公开 `send()` 与 `getMessageName()`**。

#### D. `src/appSessions/AppCore.ts` `window.unhandledrejection` 防护（防漏 `.catch()` 炸窗与刷屏）
- 现有 [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L413-L440) 的 `unhandledrejection` 处理器会对所有未捕获 rejection 调用 `_showErrorText()`——既弹全屏崩溃框，又自动给管理员私聊发报错。切到 `Networks_Manager.request()` 后，只要有一处忘了 `.catch()`，密码错/房间已满/断网/超时都会变成崩溃弹窗与管理员私聊轰炸（断网时聊天上报还会二次报错）。
- **M1 必修调整**：
  - 在 `unhandledrejection` 处理器开头显式判断 `if (reason instanceof Networks_Manager.NetworkRequestError)`：仅记录 `Logger.warn("[AppCore] Unhandled NetworkRequestError:", reason)` 并 `return`，**绝不调用 `_showErrorText()`，绝不弹全屏崩溃框，绝不私聊管理员**。
  - `_showErrorText()` 内部触发管理员私聊上报时（M3 迁至 `request()` 后），必须传 `{ suppressErrorToast : true }` 并静默 `.catch(() => {})`（无网络时直接跳过上报），杜绝错误上报死循环。

### 5.2 必须保留 Push 监听（`requestId === 0`）的消息分类清单
| 类别 | 消息列表 |
| :--- | :--- |
| **10 个纯服务端推送（无 `C`）** | `MsgCommonError`、`MsgCommonServerDisconnect`、`MsgMpwCommonBroadcastGameStart`、`MsgMrrDeleteRoomByServer`、`MsgMmrDeleteRoomByServer`、`MsgAtrDeleteRoomByServer`、`MsgMailGetAllMailArray`、`MsgMailGetMail`、`MsgCampaignGetScore`、`MsgRlwLevelClearValidated` |
| **登录附带推送（`GrainUser.cs`）** | `MsgMailGetAllMailArray`、`MsgMrrGetMaxConcurrentCount`、`MsgMrrGetBannedNormalMapIdArray`、`MsgMrrGetBootTimerDaysRange`、`MsgMmrGetMaxConcurrentCount`、`MsgMmrGetBannedNormalMapIdArray`、`MsgMmrGetBootTimerDaysRange`、`MsgBroadcastGetAllMessageIdArray`、`MsgMmGetReviewingMaps` |
| **多端/多标签页状态同步** | `MsgUserCompleteAccount`、`MsgUserSetNickname`、`MsgUserSetDiscordInfo`、`MsgUserSetSettings`、`MsgUserSetRelation`、`MsgUserSetAvatarId`、`MsgUserSetMapEditorAutoSaveTime`、`MsgUserSetCoBgmSettings`、`MsgUserSetSceneBgmSettings`、`MsgUserSetShowMedalIdArray`、`MsgUserModifyFavoriteReplayIdArray`、`MsgUserRequestEmailVerificationCode`、`MsgUserVerifyEmail`、`MsgUserSetMapRating`、`MsgUserGetPublicInfo`、`MsgUserGetBriefInfo`、`MsgGmSetUserPrivilege`、`MsgUserLogout`（顶号/踢出）、`MsgMailDeleteMail`、`MsgMailSetIsNew`、`MsgReplaySetSelfRating`、`MsgCampaignValidateWar`、`MsgAtRegister`、`Msg{Mrr,Mmr}SetMaxConcurrentCount`（其中 `MsgMrrSetMaxConcurrentCount` 也会在 MRW 超时踢出时由 `GrainMrrManager.resetConcurrentCounts` 主动推送）、`Msg{Mrr,Mmr}SetBannedNormalMapIdArray`、`Msg{Mrr,Mmr}SetBootTimerDaysRange` |
| **聊天/广播/公共目录/排行榜/管理** | `MsgChatAddMessage`、`MsgChatDeleteMessage`、`MsgChatUpdateReadProgress`、`MsgBroadcastGetAllMessageIdArray`、`MsgMapGetMapTag`、`MsgNormalMapGetBriefDataVersion`（`GrainNormalMapManager.cs:292` 全服广播）、`MsgReplayGetInfoVersion`（`GrainReplayManager.cs:335` 全服广播）、`MsgCmGetDesigningCampaignIdArray`（`GrainCampaignManager.cs:38` 主动推送）、`MsgRmGetDesigningCampaignIdArray`（`GrainRlwCampaignManager.cs:41` 主动推送）、`MsgAtGetPhaseInfo`、`MsgAtGetTourneyInfo`、`MsgAtGetGlobalSettings`、`MsgAtGetFullBracketInfo`、`MsgAtGetFullMapInfo`、`MsgAtGetUserArray`、`MsgAtGetRegistrationInfo` |
| **房间与战局/时间戳实时同步** | `Msg{Mcr,Mfr,Ccr}GetJoinedRoomIdArray`、`Msg{Mcr,Mfr,Ccr}GetRoomStaticInfo`、`Msg{Mcr,Mfr,Ccr}GetRoomPlayerInfo`、`Msg{Mcr,Mfr,Ccr}ExitRoom`、`Msg{Mcr,Mfr,Ccr}DeleteRoom`、`Msg{Mrr,Mmr,Atr}GetJoinedRoomIdArray`、`Msg{Mrr,Mmr,Atr}GetRoomPublicInfo`、`Msg{Mrr,Mmr,Atr}SetBannedCoIdArray`、`Msg{Mrr,Mmr,Atr}SetSelfSettings` 及上述 6 类房间其余状态/玩家变更与删除通知；`MsgMpwExecuteWarOperation`、`MsgMpwCommonMarkGrid`、`MsgMpwCommonSetGridMarkList`、`MsgMpwCommonSetHiddenGridMarkTypeIdList`、`MsgMpwCommonGetWarTimestamp`、`MsgMpwWatchGetIncomingInfo`、`MsgMpwWatchGetOutgoingInfo`、`MsgMeGetMapDataTimestamp`、`MsgCampaignGetMapTimestamp`、`MsgRlwGetMapTimestamp` |

> **非 Push 核查说明**：以下 5 条消息服务端均为纯 1:1 `send(connectionId, ...)` 回复，**从不主动推送**（无需为它们保留 Push 监听）：`MsgMmReviewMap`（推给设计师的是 `MsgMeGetMapDataTimestamp`）、`MsgNormalMapGetAllEnabledBriefDataVersions`（主动广播的是单条 `MsgNormalMapGetBriefDataVersion`）、`MsgReplayGetAllInfoVersions`（主动广播的是单条 `MsgReplayGetInfoVersion`）、`MsgCampaignGetAllMapTimestampArray`（主动推送的是单条 `MsgCampaignGetMapTimestamp`）、`MsgRlwGetAllMapTimestampArray`（主动推送的是单条 `MsgRlwGetMapTimestamp`）。
>
> **共享更新函数准则**：凡既能通过 `request()` 拿到回包、也能通过 Push 收到的消息，一律在 `*Model.ts` / `*Provider.ts` 内抽取单一纯函数 `applyMsgXxx(data)`，在领域 `async` 命令拿到 `request()` 返回值后与 Push 监听回调中共同调用（`requestId !== 0` 不走 Push，两端严格只更新一次）。

### 5.3 统一 `createReadResource` 单一状态机内核（收编 `fetchData`、通用零耦合 `afterCommit`、剥离重试、退役 `CachedDataAccessor`）
修改 `src/auxiliaryTypes/ReadResource.ts`（将现有 `Memory` 与 `Layered` 两套平行实现合并为唯一核心 `createReadResource`；M1–M8 期间暂保留互斥旧 `{ accessor }` 分支与 `src/auxiliaryTypes/CachedDataAccessor.ts` 供未迁移域编译通过，**M9 一次性移除旧分支并删除 `CachedDataAccessor.ts`**）：

1. **统一配置项签名**（原生模式，供已迁移的 79 处 `ReadResource` 使用）：
   ```ts
   export interface ReadResourceFetchContext {
       /** 仅在本次请求仍为当前代际、写入 _snapshotDict 且 hub.notify 完成后按 FIFO 执行；被 abort/登出/Push 覆盖时自动丢弃。 */
       readonly afterCommit : (callback: () => void) => void;
   }

   export interface LayeredLocalOptions<KeyType, DataType, VersionType = unknown> {
       readonly getVersion?                 : (key: KeyType) => Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<VersionType>>;
       readonly isLocalFresh?               : (localData: DataType, version: VersionType, key: KeyType) => boolean;
       readonly readLocal                   : (key: KeyType) => Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>;
       readonly writeLocal                  : (key: KeyType, data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>) => Promise<void>;
       readonly hydrateStaleLocal?          : boolean; // 默认 true
       readonly returnNullOnMissingVersion? : boolean; // 默认 true
   }

   export interface ReadResourceFetchOptions<KeyType, DataType, VersionType = unknown, CacheKey extends ReadResourceKey = ReadResourceKey> {
       readonly fetchData       : (
           key    : KeyType,
           signal : AbortSignal,
           ctx    : ReadResourceFetchContext,
       ) => Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>;
       readonly normalizeKey?   : (key: KeyType) => CacheKey;
       readonly normalizeData?  : (data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>) => AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>;
       readonly dataExpireTime? : number;    // 默认 999999（秒）
       readonly local?          : LayeredLocalOptions<KeyType, DataType, VersionType>;
   }
   ```
   - `createMemoryReadResource` 与 `createLayeredReadResource` 保留为薄类型包装，内部统一委托给唯一内核 `createReadResource`。
   - **纯化与解耦原则**：
     - **不 import `Notifications_Dispatcher`**：通过通用的 `ctx.afterCommit(fn)` 让过渡期的旧 Egret 查询通知零侵入挂载，React 退场 Egret 时全局搜 `afterCommit` 一键删除。
     - **不 import `Networks_Manager` / `Utils_ServerErrorCode`**：不包含任何重试循环、`abortableSleep` 或并发闸门；78 处网络查询统一通过外置的 `Networks_RpcReadResource`（见下文第 3 项）组合。
   - **暴露 `getCacheKey` 适配 React `useSyncExternalStore`**：在 `ReadResource<KeyType, DataType>` 接口新增 `readonly getCacheKey: (key: KeyType) => CacheKey`（1 行），防止将来组件内联传复合对象 key（如 `Campaigns` / `RogueLike`）时每次 render 退订重订。
2. **单一状态机核心不变量**：
   - 唯一快照表 `_snapshotDict`、唯一代际表 `_generationDict`（配合 `_clearEpoch` 做全量 ABA 保护，覆盖不接受 `AbortSignal` 的 HTTP 请求如 `GameConfigResource` 的 `Helpers_AssetLoader.fetchBinary`）、唯一在途管线 `_inFlightDict`；
   - 每个在途 key 持有唯一 `AbortController`，在 `abortPending(key)`、外部 `setData(key)`（Push 热更新到达）或 `clearMemory()` 时统一 `controller.abort()`，覆盖预检/IDB、排队闸门、网络请求与 `Networks_Retry` 重试等待全阶段；
   - **显式、确定的刷新策略（取消隐式微任务 `_currentTick` 魔法）**：
     ```ts
     export type ReadResourceForcePolicy = "coalesce" | "restart";
     export interface ReadResourceLoadOptions {
         readonly force?: ReadResourceForcePolicy;
     }
     readonly load : (
         key            : KeyType,
         forceOrOptions?: boolean | ReadResourceLoadOptions,
     ) => Promise<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>;
     ```
     - `false` / `undefined`：命中新鲜缓存直接返回；未命中或已标脏（`isStale`）时发请求，若当前已有在途请求则单飞合并；
     - `true` / `{ force: "coalesce" }`（含旧 Egret 薄壳的查询类 `reqXxx`）：跳过新鲜缓存强制走网络，但若当前已有 `"network"` 阶段在途请求且该 key 未在期间被 `invalidate` 标脏，则直接单飞合并复用（不互相打断）；
     - `{ force: "restart" }`（或先调用 `invalidate(key)` 标脏再 `load(key, true)`，用于写后读或用户显式强刷）：立即 abort 旧 `AbortController`、递增代际并重发新 `requestId`，先前等待该 key 的 Promise 共享新请求结果（旧回包因 `requestId` 已移出 `_pendingRequests` 而零解码丢弃）。行为完全确定，不依赖 microtask 调度时序。
   - **强类型 `KeyType` 直传**：`fetchData(key, signal, ctx)` 直接接收原始 `KeyType`，顺手消灭 `_parseCampaignMapKey` / `_parseLevelMapKey` 与 `_keyByCacheKey`；
   - **单一写入与提交流水线**：`fetchData` resolve 且校验 `_isPipelineCurrent` 通过后，按严格顺序执行一次：`normalizeData` → 写入 `_snapshotDict` + `hub.notify` → 执行 `afterCommit` 回调队列（单个回调抛错打 `Logger.warn` 不阻断后续与 `resolve`）→ `local?.writeLocal`；若 `_isPipelineCurrent` 为 `false`，直接丢弃本次返回值与 `afterCommit` 队列；
   - 移除原 `CachedDataAccessor.getData()` 中与 `15s` RPC 超时冲突的 `> 10s` 陈旧请求重发补丁。
3. **外置声明式 `src/networks/RpcReadResource.ts`（`Networks_RpcReadResource`，导出于 `Notifications_Dispatcher` 与 `Networks_Retry` 之后）**：
   - 将 78 处网络读模型中重复的 `backgroundRequestLimiter`（作用于单次 `request()` 尝试内，退避期间不占槽）+ `requestWithRetry` + `suppressErrorToast: true` + `legacyEvent`（`afterCommit(() => Notifications_Dispatcher.dispatch(...))`）收口到**单一文件**：
     ```ts
     export interface RpcReadResourceOptions<
         KeyType,
         DataType,
         K extends keyof Networks_NetProtocolMap.NetRequestMap,
         VersionType = unknown,
         CacheKey extends AuxiliaryTypes_ReadResource.ReadResourceKey = AuxiliaryTypes_ReadResource.ReadResourceKey,
     > {
         readonly msgName         : K;
         readonly buildParams     : (key: KeyType) => Networks_NetProtocolMap.NetRequestMap[K];
         readonly selectData      : (res: Networks_NetProtocolMap.NetResponseMap[K], key: KeyType) => AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>;
         /** @deprecated Legacy Egret query notification bridge; delete this field + 3 lines on Egret exit. */
         readonly legacyEvent?    : K & keyof Notifications_Mapping.Mapping;
         readonly dataExpireTime? : number;
         readonly normalizeKey?   : (key: KeyType) => CacheKey;
         readonly normalizeData?  : (data: AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>) => AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>;
         readonly local?          : AuxiliaryTypes_ReadResource.LayeredLocalOptions<KeyType, DataType, VersionType>;
         readonly requestOptions? : Omit<Networks_Manager.RequestOptions, "signal" | "suppressErrorToast">;
         readonly retryOptions?   : Omit<Networks_Retry.RequestWithRetryOptions, "limiter">;
         readonly useLimiter?     : boolean; // 默认 true（单次尝试走 backgroundRequestLimiter）
     }
     ```
   - 暴露 `createMemory` 与 `createLayered` 两个薄包装：从机制上杜绝漏传 `signal` 或漏写 `suppressErrorToast: true`，省掉 ~600 行重复样板，且把全部旧 Egret 查询事件兼容集中在一处。
4. **7 处空 `reqData` Barrier 的拆除计划**：
   - **M2（1 处）**：`NormalMapModel._briefDataArrayAccessor`；
   - **M6（1 处）**：`RwModel._replayInfoArrayAccessor`；
   - **M7（3 处）**：`SpmModel._dataArrayAccessor`、`MeModel._dataArrayAccessor`、`Campaigns_Mains_Provider._campaignMapRawDataArrayAccessor`；
   - **M8（2 处）**：`RogueLike_Mains_Provider._levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`。
5. **生命周期与单测计数演进**：
   - `tests/domain-read-models-lifecycle.test.mjs` 逐里程碑递减：
     - `BARRIER_MANIFEST`：`7 -> M2: 6 -> M6: 5 -> M7: 2 -> M8/M9: 0`
     - `entries.length`：`90 -> M2: 89 -> M6: 88 -> M7: 85 -> M8/M9: 83`
     - `publicCount`：`62 -> M2: 61 -> M6: 60 -> M7: 59 -> M8/M9: 58`
     - `userCount`：`28 -> M7: 26 -> M8/M9: 25`
     - 旧 `CachedDataAccessor` 计数：`86 -> M2: 85 -> M6: 84 -> M7: 81 -> M8: 79 -> M9` 退役后改验 `ReadResource` 数量为 `79`。
   - **M2** 须为 `domain-read-models-lifecycle.test.mjs` 注入已连接 mock WebSocket（避免 `autoConnectNetwork: false` 下 `request()` 立即 reject `"not_connected"`）。

### 5.4 极简单向 DAG、~79 个纯无状态透传命令直调与 `internalLegacy.ts` `@deprecated` 薄兼容壳（123 个旧面板 0 改动）
严格收敛为两层单向依赖：**`React / Egret -> *Model / *Provider`（或无状态纯透传直调）`-> Networks_Manager.request`（及 `Networks_Retry`）**；既有的旧 `*Proxy.ts` / 旧网络 `*Gateway.ts` 退化为只存在于 `src/internalLegacy.ts` 中的 `@deprecated` 薄兼容壳。

```ts
// ── 1. 领域层 src/users/Model.ts（留在 src/internal.ts；含 ReadResource、领域状态、有状态命令、含预处理命令与 Push）──
const _userPublicInfoController = Networks_RpcReadResource.createMemory({
    msgName     : "MsgUserGetPublicInfo",
    buildParams : (userId: number) => ({ userId }),
    selectData  : res => res.getUserPublicInfo() ?? null,
    // @deprecated Legacy Egret compat — remove field on Egret exit
    legacyEvent : "MsgUserGetPublicInfo",
});

export function init(): void {
    // 集中注册本域 Push 监听（requestId === 0），AppCore.bootstrap() 仅需调用 Users_Model.init()
    Networks_Manager.onPush("MsgUserGetPublicInfo", (data) => {
        if (!data.getErrorCode()) {
            applyMsgUserGetPublicInfo(data);
            Notifications_Dispatcher.dispatch("MsgUserGetPublicInfo", { msg : data }); // Push 天然持有完整 S
        }
    });
    // ... 其余需要保留的 Push 监听 ...
}

// 有状态变更类领域命令（修改 Model 状态或需与 Push 复用 applyMsgXxx；供 AppCore / 未来 React 调用）
export async function login(
    account       : string,
    rawPassword   : string,
    isAutoRelogin : boolean,
    options?      : Networks_Manager.RequestOptions,
): Promise<Networks_NetProtocolMap.NetResponseMap["MsgUserLogin"]> {
    const data = await Networks_Manager.request("MsgUserLogin", {
        account       : account,
        password      : Helpers_Sha1Generator.b64_sha1(rawPassword),
        isAutoRelogin : isAutoRelogin,
    }, options);
    applyMsgUserLogin(data);
    Notifications_Dispatcher.dispatch("MsgUserLogin", { msg : data }); // @deprecated 旧 Egret 退场后删除
    return data;
}

// 含客户端载荷预处理的写命令（如 SHA-1 密码哈希 / Gzip 压缩 / innerWar 序列化）：
// 即使不修改前端状态也 MUST 留在 internal.ts 的 *Model / *Provider，防止未来 React 直调时遗漏预处理！
export async function register(
    account     : string,
    rawPassword : string,
    nickname    : string,
    options?    : Networks_Manager.RequestOptions,
): Promise<Networks_NetProtocolMap.NetResponseMap["MsgUserRegister"]> {
    const data = await Networks_Manager.request("MsgUserRegister", {
        account  : account,
        password : Helpers_Sha1Generator.b64_sha1(rawPassword),
        nickname : nickname,
    }, options);
    Notifications_Dispatcher.dispatch("MsgUserRegister", { msg : data }); // @deprecated 旧 Egret 退场后删除
    return data;
}

// ── 2. 纯无状态透传命令通用辅助（位于 internalLegacy.ts 内，覆盖约 79 个“零状态变更 + 零预处理”纯 1:1 透传写命令）──
/** @deprecated Legacy Egret fire-and-forget bridge; delete with legacy facades after React migration. */
export function legacyRpcCommand<K extends keyof Networks_NetProtocolMap.NetRequestMap>(
    msgName       : K,
    payload       : Networks_NetProtocolMap.NetRequestMap[K],
    onSuccessType?: keyof Notifications_Mapping.Mapping,
    onFailedType? : keyof Notifications_Mapping.Mapping,
): void {
    void Networks_Manager.request(msgName, payload).then(
        (res) => {
            if (onSuccessType != null) {
                Notifications_Dispatcher.dispatch(onSuccessType, { msg : res } as never);
            }
        },
        (error) => {
            if ((onFailedType != null)
                && (error instanceof Networks_Manager.NetworkRequestError)
                && (error.kind === "server_error")
                && (error.response != null)
            ) {
                Notifications_Dispatcher.dispatch(onFailedType, { msg : error.response } as never);
            }
        },
    );
}

// ── 3. @deprecated 旧 Egret 薄兼容壳 src/users/Proxy.ts（从 src/internal.ts 迁入 src/internalLegacy.ts！）──
// 保留原导出名 Users_Proxy 与全部 req* 签名 → 123 个旧 Egret 面板 0 处改动！
// 严禁包含 init()、_onMsg*、Networks_Manager.send()；核心/React 代码由 tests/internal-modules.test.mjs 禁止引用！
import {
    Networks_Manager,
    Notifications_Dispatcher,
    Users_Model,
} from "../internalLegacy.ts";

/** @deprecated Legacy Egret panel facade; delete together with Egret panels after React migration. */
export function reqLogin(account: string, rawPassword: string, isAutoRelogin: boolean): void {
    void Users_Model.login(account, rawPassword, isAutoRelogin).catch(() => {});
}

// 查询类（服务 ReadResource）：MUST 转发到 XxxResource.load(key, true) 写回 Model！
// 严禁写 `void Networks_Manager.request(...).catch(() => {})`（结果会被直接丢弃、UI 永不更新！）
/** @deprecated Legacy Egret panel facade; delete together with Egret panels after React migration. */
export function reqUserGetPublicInfo(userId: number): void {
    void Users_Model.UserPublicInfoResource.load(userId, true);
}

// 含客户端预处理（SHA-1 哈希）的命令：薄壳 MUST 转发到 internal.ts 的 Users_Model.register！
/** @deprecated Legacy Egret panel facade; delete together with Egret panels after React migration. */
export function reqUserRegister(account: string, rawPassword: string, nickname: string): void {
    void Users_Model.register(account, rawPassword, nickname).catch(() => {});
}

// 真正的纯 1:1 协议透传命令（零状态变更 + 零载荷预处理；不在 Model 中手写二次包装！未来 React 直接 await Networks_Manager.request(...)）：
/** @deprecated Legacy Egret panel facade; delete together with Egret panels after React migration. */
export function reqUserGetUsersByNickname(nickname: string, isFollowing: boolean | null): void {
    legacyRpcCommand("MsgUserGetUsersByNickname", {
        nickname    : nickname,
        isFollowing : isFollowing,
    }, "MsgUserGetUsersByNickname");
}

// 仅对 5 个仍被旧 Egret 面板监听的 Msg*Failed，在薄壳内精确派发（有状态在 .catch，无状态传第 4 参数）：
/** @deprecated Legacy Egret panel facade; delete together with Egret panels after React migration. */
export function reqSetDiscordInfo(discordInfo: UserDiscordInfoJson): void {
    void Users_Model.setDiscordInfo(discordInfo).catch((error) => {
        if ((error instanceof Networks_Manager.NetworkRequestError)
            && (error.kind === "server_error")
            && (error.response != null)
        ) {
            Notifications_Dispatcher.dispatch("MsgUserSetDiscordInfoFailed", {
                msg : error.response as Networks_NetProtocolMap.NetResponseMap["MsgUserSetDiscordInfo"],
            });
        }
    });
}
```
- **为何 `afterCommit` 完胜 `subscribeAll` 兼容桥**：
  实测 `src/` 中旧 Egret 面板监听 `Msg*Get*` 通知共有 **143 处（覆盖 52 种查询消息）**，其中 **31 个 UI 回调直接读取 `payload.msg`（完整 `Msg*.S`）**：如 `MpwJoinRoomListPanel` 依赖 `MsgMcrGetJoinableRoomIdArray` 结束 Loading（服务端从不 Push）、`McrRoomInfoPanel`/`Ccr`/`Mfr`/`Mrr`/`Mmr`/`AtrRoomInfoPanel` 读 `payload.msg.getRoomId()` 与 `getRoomStaticInfo()`（进失效房间时 RPC 返回 `null` 也不会走 Push）、`LobbyPanel` 等 9 个主菜单面板靠首次查询回包刷新红点。`afterCommit` 让 `ReadResource` 保持 100% 不依赖 `Notifications_Dispatcher`，同时零伪造、零旧面板改动、并在将来退场 Egret 时可一键删除。
- **~79 个纯 1:1 透传写命令豁免（含预处理命令留在 `internal.ts`）**：全仓 27 个旧壳的 282 个 `_onMsg*` 中经核查有 **82 个**不触碰 `Model`/`Provider`/`Store`/`Storage`（仅做 `if (!errorCode) dispatch(...)`），剔除其中 3 个含 `Helpers_Sha1Generator.b64_sha1` 密码哈希预处理的命令（`register`/`setPassword`/`resetPasswordWithEmail` 须连同 `Helpers_Gzip` 压缩及 `innerWar/outerWar` 序列化命令留在 `src/internal.ts` 的 `*Model`/`*Provider` 内），其余约 **79 个纯 1:1 透传写命令**一律在 `internalLegacy.ts` 薄壳内用 `legacyRpcCommand` 直调 `Networks_Manager.request`（不再在 `Model`/`Provider` 中手写 79 份透传包装）；`GmProxy.ts` 中 `MsgGmSetUserPrivilege` 的 Push 监听迁入 `Users_Model.init()`。未来 React 页面直接 `await Networks_Manager.request(...)` 后整文件删除对应旧壳。

### 5.5 27 个既有 `*Proxy.ts` / 网络 `*Gateway.ts` 退场处置清单（取消 M0 机械重命名）
> **全仓核查**：现有 17 个 `*Proxy.ts` + 10 个网络 `*Gateway.ts` = **27** 个网络旧壳（外加 1 个非网络的本地单人 `src/singlePlayerWars/LocalGateway.ts`，继续留在 `src/internal.ts`）。取消 M0 后，**2 个零旧 UI 调用的壳在 M2 直接删除，其余 25 个在 M2–M8 逐域迁入 `src/internalLegacy.ts` 退化为 `@deprecated` 薄兼容壳（保留原导出名与 `req*` 签名，413 处旧面板调用 0 改动）**。

| 里程碑 | 文件路径 | 原 `src/internal.ts` 导出名 | 处置 | 迁入 `internalLegacy.ts` 前须先迁出的核心非旧 UI 调用方 |
| :---: | :--- | :--- | :---: | :--- |
| M2 | `src/timer/TimerProxy.ts` | `Timer_TimerProxy` | **删除**（0 旧 UI 调用） | `AppCore.ts`、`TimerModel.ts` |
| M2 | `src/gameConfigs/Gateway.ts` | `GameConfigs_Gateway` | **删除**（0 旧 UI 调用） | `AppCore.ts`、`GameConfigs_Provider.ts` |
| M2 | `src/users/Proxy.ts` | `Users_Proxy` | 迁 `internalLegacy.ts` | `AppCore.ts`、`MapPreviewActions.ts`、`Users_Model.ts` |
| M2 | `src/normalMap/model/NormalMapProxy.ts` | `NormalMap_Model_NormalMapProxy` | 迁 `internalLegacy.ts` | `AppCore.ts`、`NormalMapModel.ts` |
| M2 | `src/common/model/CommonProxy.ts` | `Common_Model_CommonProxy` | 迁 `internalLegacy.ts` | `AppCore.ts`、`CommonModel.ts` |
| M3 | `src/chat/Gateway.ts` | `Chat_Gateway` | 迁 `internalLegacy.ts` | `AppCore.ts`（Push 迁 `Chat_Provider.init()`） |
| M3 | `src/broadcasts/Gateway.ts` | `Broadcasts_Gateway` | 迁 `internalLegacy.ts` | `AppCore.ts`、`Broadcasts_Provider.ts` |
| M3 | `src/changeLogs/Gateway.ts` | `ChangeLogs_Gateway` | 迁 `internalLegacy.ts` | `AppCore.ts`（Push/状态迁 `ChangeLogs_Provider`） |
| M3 | `src/mail/model/MailProxy.ts` | `Mail_Model_MailProxy` | 迁 `internalLegacy.ts` | `AppCore.ts`（Push 迁 `MailModel.init()`） |
| M3 | `src/leaderboard/model/LeaderboardProxy.ts` | `Leaderboard_Model_LeaderboardProxy` | 迁 `internalLegacy.ts` | `AppCore.ts`、`LeaderboardModel.ts` |
| M3 | `src/gm/model/GmProxy.ts` | `Gm_Model_GmProxy` | 迁 `internalLegacy.ts` | `AppCore.ts`（`MsgGmSetUserPrivilege` Push 迁 `Users_Model.init()`） |
| M4 | `src/multiCustomRoom/model/McrProxy.ts` | `MultiCustomRoom_Model_McrProxy` | 迁 `internalLegacy.ts` | `AppCore.ts`、`McrModel.ts` |
| M4 | `src/multiFreeRoom/model/MfrProxy.ts` | `MultiFreeRoom_Model_MfrProxy` | 迁 `internalLegacy.ts` | `AppCore.ts`、`MfrModel.ts` |
| M4 | `src/coopCustomRoom/model/CcrProxy.ts` | `CoopCustomRoom_Model_CcrProxy` | 迁 `internalLegacy.ts` | `AppCore.ts`、`CcrModel.ts` |
| M5 | `src/multiRankRoom/model/MrrProxy.ts` | `MultiRankRoom_Model_MrrProxy` | 迁 `internalLegacy.ts` | `AppCore.ts`、`MrrModel.ts` |
| M5 | `src/multiMatchRoom/model/MmrProxy.ts` | `MultiMatchRoom_Model_MmrProxy` | 迁 `internalLegacy.ts` | `AppCore.ts`、`MmrModel.ts` |
| M5 | `src/autoTourneys/mains/Gateway.ts` | `AutoTourneys_Mains_Gateway` | 迁 `internalLegacy.ts` | `AppCore.ts`、`AutoTourneys_Mains_Provider.ts` |
| M5 | `src/autoTourneys/rooms/Gateway.ts` | `AutoTourneys_Rooms_Gateway` | 迁 `internalLegacy.ts` | `AppCore.ts`、`AutoTourneys_Rooms_Provider.ts` |
| M6 | `src/multiPlayerWar/model/MpwProxy.ts` | `MultiPlayerWar_Model_MpwProxy` | 迁 `internalLegacy.ts` | `AppCore.ts`、25 个 `actionPlanners/states/Requesting*.ts`、`WarSessionController.ts`、`MpwModel.ts` |
| M6 | `src/watchWar/model/WwProxy.ts` | `WatchWar_Model_WwProxy` | 迁 `internalLegacy.ts` | `AppCore.ts`、`WwModel.ts`、`Users_Model.ts`（如仍有引用） |
| M6 | `src/replayWar/model/RwProxy.ts` | `ReplayWar_Model_RwProxy` | 迁 `internalLegacy.ts` | `AppCore.ts`、`RwModel.ts` |
| M7 | `src/singlePlayerMode/model/SpmProxy.ts` | `SinglePlayerMode_Model_SpmProxy` | 迁 `internalLegacy.ts` | `AppCore.ts`、`SpmModel.ts` |
| M7 | `src/mapEditors/models/MeProxy.ts` | `MapEditor_Models_MeProxy` | 迁 `internalLegacy.ts` | `AppCore.ts`、`BwCursorView.ts`、`WarSessionController.ts`、`MapPreviewActions.ts`、`MeModel.ts` |
| M7 | `src/campaigns/mains/Gateway.ts` | `Campaigns_Mains_Gateway` | 迁 `internalLegacy.ts` | `AppCore.ts`、`Campaigns_Mains_Provider.ts` |
| M7 | `src/campaigns/managements/Gateway.ts` | `Campaigns_Managements_Gateway` | 迁 `internalLegacy.ts` | `AppCore.ts`、`Campaigns_Managements_Provider.ts` |
| M8 | `src/rogueLike/mains/Gateway.ts` | `RogueLike_Mains_Gateway` | 迁 `internalLegacy.ts` | `AppCore.ts`、`RogueLike_Mains_Provider.ts` |
| M8 | `src/rogueLike/managements/Gateway.ts` | `RogueLike_Managements_Gateway` | 迁 `internalLegacy.ts` | `AppCore.ts`、`RogueLike_Managements_Provider.ts` |

> **测试适配说明**：部分单测如 `tests/app-core-bootstrap.test.mjs`、`tests/auth-user-store.test.mjs`、`tests/board-view-transform-storage.test.mjs`、`tests/domain-read-models-m{3,4,5}.test.mjs`、`tests/single-player-dual-wars.test.mjs`、`tests/war-session-controller.test.mjs` 若从 `src/internal.ts` mock 了对应旧壳，在对应域迁移时同步改为 mock `Networks_Manager.request`（或对应 `Model`），并跑 `tests/internal-modules.test.mjs` 确认核心模块零反向引用 `internalLegacy.ts`。

### 5.6 全部 21 处 `Msg*Failed` 处置清单

| 处置 | 通知名 | 里程碑 | 原因 / 订阅方 |
| :--- | :--- | :---: | :--- |
| **保留（旧面板过渡）** | `MsgUserSetDiscordInfoFailed` | M2 | `UserSetDiscordInfoPanel.ts` 仍在监听 |
| **保留（旧面板过渡）** | `MsgUserRequestEmailVerificationCodeFailed` | M2 | `UserSetEmailPanel.ts` 仍在监听 |
| **保留（旧面板过渡）** | `MsgUserRequestPasswordVerificationCodeFailed` | M2 | `UserSetPasswordWithEmailPanel.ts` 仍在监听 |
| **保留（旧面板过渡）** | `MsgCampaignCreateWarFailed` | M7 | `CampaignCreateQuickSettingsPanel.ts` 仍在监听 |
| **保留（旧面板过渡）** | `MsgRlwStartLevelFailed` | M8 | `RlwCampPanel.ts` 仍在监听 |
| **保留（纯推送）** | `MsgRlwLevelClearValidatedFailed` | M8 | 无 `C` 的后台验算推送，`RogueLike_Mains_Provider` 监听 |
| **删除** | `MsgUserLoginFailed` | M2 | 改由 `AppCore` `try/catch` 处理 |
| **删除** | `MsgUserSilentLoginFailed` | M2 | 改由 `AppCore` `try/catch` 处理 |
| **删除** | `MsgUserSetNicknameFailed` | M2 | 无人监听 |
| **删除** | `MsgUserSetAvatarIdFailed` | M2 | 无人监听 |
| **删除** | `MsgUserSetMapEditorAutoSaveTimeFailed` | M2 | 无人监听 |
| **删除** | `MsgMcrCreateRoomFailed` | M4 | 无人监听 |
| **删除** | `MsgMcrGetRoomStaticInfoFailed` | M4 | 改由 `ReadResource` Promise reject |
| **删除** | `MsgMcrGetRoomPlayerInfoFailed` | M4 | 改由 `ReadResource` Promise reject |
| **删除** | `MsgMpwCommonContinueWarFailed` | M6 | 无人监听 / 改由 Promise reject |
| **删除** | `MsgMpwGetHalfwayReplayDataFailed` | M6 | 无人监听 / 改由 Promise reject |
| **删除** | `MsgMpwCommonGetUnitStatisticsFailed` | M6 | 无人监听 / 改由 Promise reject |
| **删除** | `MsgRlwStartRunFailed` | M8 | 无人监听 |
| **删除** | `MsgRlwSaveWarFailed` | M8 | 真实调用方为 `SpwTopPanel.ts:326` / `SpwWarMenuPanel.ts:175`，迁至 `Provider` 编排的 `async` 方法并保留 `clearPendingSaveWarPayload()` 与 `GrainUser_Rlw_0047` 的 `A1036` 弹窗恢复后再删除（更新 `tests/roguelike-m6-regression.test.mjs`） |
| **删除** | `MsgRlwSubmitLevelClearFailed` | M8 | 真实调用方为 `AutoWarOpManager.ts:175`，迁至 `Provider` 编排的 `async` 方法并保留 `closeBlock()` / `_isAwaitingValidation = false` 与 `NmhRlw_0024` 的 `A1036` 弹窗恢复后再删除（更新 `tests/roguelike-m6-regression.test.mjs`、`tests/single-player-dual-wars.test.mjs`） |
| **删除** | `MsgRlwConfirmLevelClearFailed` | M8 | 无人监听 |

> 删除每条 `Msg*Failed` 时，须同步移除 `src/notifications/Mapping.ts` 中对应的类型映射。

---

## 6. 里程碑拆分与详细执行计划（M1–M9）

### 6.1 里程碑总览与体量核对

> 原 M0 纯机械重命名已取消；保持 M1–M9 全量推进，所有 123 个旧 Egret 面板无需因重命名做两轮修改。

| 里程碑 | 主题 | 后端改动 | 前端 `send` | 前端 `ReadResource`（79 升级 + 删 7 Barrier） | 旧壳处置（删 / 迁 `internalLegacy`） | 状态 |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: |
| **M1** | **后端一次性闭环**（6B LE 帧头 + `MessageContainer` `oneof payload` + `MsgCommonError.retryAfterMs` + `WebSocketMessageCombinator` + `RequestContext` `ExpectedMsgCode` & `broadcast` 外提 + 生成版裸 `S` `NetPacket.Generated.cs` [`O(1)` `PayloadCase` `switch`] + 连接级 `_pendingReplies` 上限 + `_limiterLock` & 权威 `retryAfterMs` + 直持连接 & `_closeState` 四态原子关闭 + `Program.cs` 移至 `UseOrleans` 后 & `SIGTERM` + `OnTimerTick` 停服短路 + 停服静默丢弃 + `StopAsync` 排空与超时 `abort()` + 单 `WSDataFrame` 直发 + 生成版 `NmhPublics.Generated.cs` 双签名兼容 `requestId == 0` + 4 处隔离 + 6 处 Bug + `NormalMapBriefData` 标志位 + 退役 487）+ Proto/`ProtoGenerator` 三产物（跳过前端 293 死外壳）/错误码 + 前端核心底座（`NetProtocolMap` 裸 `C`/`S` + `onPush` + `try/catch` 解码 + `AppCore` `unhandledrejection` 豁免 + `Retry` `retryAfterMs` 退避 & 单次尝试闸门 + `Networks_RpcReadResource` + `legacyRpcCommand` + `ReadResource` 显式 `coalesce`/`restart` + `getCacheKey` + `afterCommit`） | **100% 闭环**（除 M9 开关） | 0 | 0 | 0 | `[ ]` |
| **M2 ⭐** | 纯前端样板域：`Users` + `NormalMap`/`MapManagement`（排位筛选优先读摘要标志位，0 `RawData` 拉取）+ `Misc`（**评审停靠点**） | 无 | 54 | 12 + 删 1 Barrier | 2 删 + 3 迁 | `[ ]` |
| **M3** | 纯前端基础域：`Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GameMaster` | 无 | 26 | 5 | 6 迁 | `[ ]` |
| **M4** | 纯前端房间域：`Mcr` + `Mfr` + `Ccr` | 无 | 45 | 12 | 3 迁 | `[ ]` |
| **M5** | 纯前端排位/匹配/锦标赛域：`Mrr` + `Mmr` + `AutoTourney` + `AutoTourneyRoom` | 无 | 42 | 13 | 4 迁 | `[ ]` |
| **M6** | 纯前端战局/观战/录像域：`Mpw` + `Ww` + `Replay` | 无 | 30 | 15 + 删 1 Barrier | 3 迁 | `[ ]` |
| **M7** | 纯前端单人/编辑/战役域：`Spm` + `Me` + `Campaign` + `CampaignManagement` | 无 | 44 | 14 + 删 3 Barrier | 4 迁 | `[ ]` |
| **M8** | 纯前端 RogueLike 域：`RogueLike` + `RlwManagement` | 无 | 38 | 8 + 删 2 Barrier | 2 迁 | `[ ]` |
| **M9** | 最终收口：服务端 1 行切 `StrictRequireRequestId = true`、删 `send()`、退役 `CachedDataAccessor.ts`、全量验收 | 1 行开关 | 0 | 0 | 0 | `[ ]` |
| **合计** | **全仓覆盖核对** | **M1 闭环 + M9 开关** | **279 + 删 1 = 280** | **79 + 删 7 Barrier = 原 86** | **2 删 + 25 迁 = 27** | — |

> 说明：孤儿协议 `MsgGmDeleteSpmAllScoreAndReplay`（field `487`，原占前端 `GmProxy.ts` 1 处）已在 **M1** 随 `CommonProto.proto` `reserved 487;` 一次性退役（同步清理后端 `NrlGmDeleteSpmAllScoreAndReplay` 及前端 `UserGameManagementPanel._btnDeleteAllSpmRank`），使 Proto 仅需生成一次且 `NmhPublics.Generated.cs` 100% 编译通过。M2–M8 期间约 **79 个“零状态变更 + 零客户端预处理”纯 1:1 透传写命令**统一在 `internalLegacy.ts` 薄壳中使用 `legacyRpcCommand` 直调 `Networks_Manager.request`（含 SHA-1 哈希、Gzip 压缩或战局序列化的命令须留在 `internal.ts` 的 `*Model`/`*Provider` 内）。后端 280 个 `Nmh` handler 在 M1 随 `NmhPublics.Generated.cs` 一次性升级完毕（其中 `gameMaster/` 比前端多出 2 个未调用 handler `NmhGmGenerateReplayStatistics`、`NmhGmSetUserPassword`；前端 `Users` 多出 1 个因 `reqLogin` 与 `reqRawLogin` 共用 `MsgUserLogin`）。`src/singlePlayerWars/LocalGateway.ts` 非网络模块，继续留在 `src/internal.ts`（27 + 1 = 28）。由于 M2–M8 完全与后端解耦，**M2 评审通过后，前端各域可按 React 迁移优先级灵活重排顺序**。

---

### 6.2 逐里程碑施工卡片

#### M1 · 后端一次性闭环 + Proto/`ProtoGenerator` 三产物代码生成 + 错误码 + 前端核心底座
- **目标与边界**：完成 6 字节小端帧头协议（`requestId` + `msgCode` + 裸 `C`/`S`）、业务 proto 字段（含 `MessageContainer` `oneof payload`、`MsgCommonError.S.retryAfterMs`、退役死协议 487 与 `NormalMapBriefData` 排位摘要标志位）、`ProtoGenerator` 三产物生成（`NetProtocolMap.ts` 并跳过生成前端 293 个死外壳、`NetPacket.Generated.cs` `O(1)` `switch (msg.PayloadCase)` 版 `FromContainer` + 292 个 `s.toNetPacket()`、`NmhPublics.Generated.cs` 280 路编译期强校验 + 兼容 `requestId == 0` 的 `Dispatch<TRes>` 双签名演进）、6 个新错误码（`0000–0005`）、**全后端一次性闭环**（零领域层签名污染），以及前端 `Networks_Manager.request()` + `onPush()`、`AppCore.ts` `unhandledrejection` 豁免、`Networks_Retry`（`0000`/`0001`/`0005` 退避重试并优先采纳 `retryAfterMs` + 仅包单次尝试的轻量 `backgroundRequestLimiter` + `maxRetryCount = 5`）、`Networks_RpcReadResource`、`legacyRpcCommand` 与统一 `createReadResource`（显式 `coalesce`/`restart`、`getCacheKey`、通用 `afterCommit`，无重试/通知耦合）底座；不迁移任何前端具体业务域。
- **三仓改动清单**：
  - `TinyWarsExternals`：
    - `utils/ProtoGenerator/protoSrc/CommonProto.proto`：五处改动——(1) 新增 `MsgUserGetPublicInfoArray.S.userPublicInfoArray = 3`；(2) `MessageContainer` 将 field `487` 改为 `reserved 487;` 并删除 `MsgGmDeleteSpmAllScoreAndReplay` 定义（不加 `requestId`）；(3) `Map.NormalMapBriefData` 新增无 `[default = false]` 的 `hasMrwFogRule = 12` 与 `hasMrwNonFogRule = 13`；(4) `MessageContainer` 全部 292 个消息字段包进 `oneof payload { ... }`（所有 `reserved` 语句留在 `oneof` 外）；(5) `MsgCommonError.S` 新增无默认值的可选字段 `uint32 retryAfterMs = 2;`。
    - `utils/ProtoGenerator/index.ts`：前端 `ViteClientSchemaGenerator` 直接跳过生成 `MessageContainer.ts` 与 292 个外层 `Msg*.ts` 壳文件（仅保留 `MsgXxx/C.ts`、`MsgXxx/S.ts`，生成时清理旧遗留外壳；**不修改为 `_activeMessageData`**），新增 `generateFilesForNetProtocolMap()`（输出 `src/networks/NetProtocolMap.ts`）；服务端新增 `generateFilesForServerNetPacket()`（输出 `Twgs.Common/src/Proto/NetPacket.Generated.cs`：`O(1)` `switch (msg.PayloadCase)` 版 `FromContainer` + 292 个 `s.toNetPacket()`）与 `generateFilesForServerNmhDispatch()`（输出 `Twgs.MainServer/src/netMessageHandler/NmhPublics.Generated.cs`：280 路 `O(1)` `switch (msgCode)` + 兼容 `requestId == 0` 的 `Dispatch<TRes>` 双签名演进）；先用 `tsc -p tsconfig.json` 重编 `index.js`，再运行 `& $env:ComSpec /c publish.bat`。
    - `utils/ErrorCodeGenerator/src/SrcServerErrorCode.ts`：末尾追加 `NetService_OnWebSocketReceived_0000/0001/0002/0003/0004/0005` 并运行 `publish.bat`。
  - `TinyWarsGameServerCs`：
    - `Twgs.Common/src/Net/NetRequestLimiter.cs`：删除孤儿项 `NrlGmDeleteSpmAllScoreAndReplay`，并审视适度放宽已做预编码内存缓存的只读查询限流桶。
    - 新增 `Twgs.Common/src/Net/RpcReplyContext.cs`（`Orleans.Runtime.RequestContext` + `[Immutable, GenerateSerializer]` + `ushort ExpectedMsgCode` + `Suppress()`）。
    - 修改 `Twgs.Common/src/Net/NetPacket.cs`（`readonly partial struct NetPacket` 存储 `(ushort msgCode, ReadOnlyMemory<byte> payload)`，构造委托生成的 `NetPacket.FromContainer(msg)`）。
    - 修改 `Twgs.Common/src/ProtoHelpers/PhMapNormalMapBriefData.cs`：`create()` 中复用现有 `templateWarRuleArray` 遍历计算并显式写入 `hasMrwFogRule` 与 `hasMrwNonFogRule`。
    - 修改 `Twgs.Common/src/Net/INetClientConnection.cs` 与 `Twgs.MainServer/src/Net/NetClientConnection.cs`（构造直持 `IHttpSessionClient`/`IWebSocket` 引用；`_closeState` 四态原子防并发关闭确保 `CloseAsync()` 单次调用；新增 `_limiterLock` 修复限流 `double[2]` 竞态并新增 `checkAndUpdateLimiter(limiter, out uint retryAfterMs)` 重载；每连接 `WebSocketMessageCombinator` + `MaxInboundMessageBytes = 16 MB`；连接级 `ConcurrentDictionary<uint, ushort> _pendingReplies` + `Interlocked` 计数及 `MaxPendingReplies` 上限返回 `RegisterPendingReplyResult`；`BoundedChannel<(uint RequestId, NetPacket Packet)>` 容量 512/1024 单消费者发送泵修复 `_isSendingMsg` 丢唤醒竞态，满队列调 `abort()` 防 OOM；全尺寸统一预分配 `ByteBlock(6 + payload.Length)` 单 `WSDataFrame` 直发 `SendAsync(frame, endOfMessage: true)`）。
    - 修改 `Twgs.MainServer/src/Program.cs`：将 `AddHostedService<NetService>` 从 `.UseOrleans(...)` 之前移至 `.UseOrleans(...)` **之后**（另接 `.ConfigureServices(...)`），保证逆序停机时 `NetService.StopAsync()` 第一个执行；同时补齐 `SIGTERM` 信号处理（改用 `await s_silo.RunAsync()` 或配合 `PosixSignalRegistration.Create(PosixSignal.SIGTERM, ...)`）确保 Linux/PM2/Docker 停机时 `StopAsync()` 确实触发。
    - 扩展 `Twgs.Common/src/Net/INetService.cs` 与 `Twgs.MainServer/src/Net/NetService.cs`（保留全部现有 `send`/`broadcast` 签名；移除全局 `_pendingReplies`；新增 `push`/`pushBroadcast` 重载；停服广播维护通知、退订 tick listener、收集 `closeGracefully()` 排空等待 `WaitAsync(2s)`、**超时/取消后补调 `AbortRemainingConnections()`** 与 `await _webSocketService.StopAsync()` 迁入 `IHostedService.StopAsync()`，`OnStopping()` 仅置 `_IsOnStoppingCalled = true`，`OnTimerTick()` 首行加 `if (this._IsOnStoppingCalled) { return; }`；**`OnWebSocketReceived` 检测到 `_IsOnStoppingCalled == true` 仅静默 `return`，禁止 `SafeCloseAsync()`**；`_sendToConnection` 4 条件原子匹配、移除 `MsgCommonError` 隐式放行、`tryConsumePendingReply` 为唯一防线 + `RequestContext.Remove` 减负优化；`broadcast` / 批量 `send` 在循环外提读取一次 `RpcReplyContext.getCurrent()`；TouchSocket DI 注册 `NetService` 单例；`OnWebSocketReceived` 接 `WebSocketMessageCombinator` 处理 `Binary`/`Cont` + 帧长 `< 6` 守卫 + `BinaryPrimitives` 读 `requestId`/`msgCode` + 限流携带 `requestId` 与权威 `retryAfterMs` + `StrictRequireRequestId = false` + 同步调生成版 `NmhPublics.tryCreateHandler(msgCode, cSpan)` 前置 `0004` 拒收 + 并发重复 `requestId` 以 `requestId = 0` 回 `0003` / 超上限回 `0005` + `handleWithGuardAsync` 传 `requestId` 给 `invokeHandler` 并在内部 `RequestContext.Set/Remove` + `catch` `0001` / `finally` `0002` + `OnWebSocketClosed` 调 `removedConnection?.onTransportClosed()`）。
    - 用生成的 `NmhPublics.Generated.cs` 取代原 `NmhPublics.cs` 中 280 条线性 `??` 链。
    - **4 处同消息重入隔离**：`GrainMpwWar.checkAndHandleAutoActionRecursively()`（L1157）加 `using (RpcReplyContext.Suppress())`；`Grain{Mcr,Mfr,Ccr}Room._deleteRoom()` 发送 `Msg*GetRoomStaticInfo` 改用 `this._netService.push(...)`。
    - **6 处既有后端 Bug 修复**：`NmhUserGetPublicInfoArray` + `IGrainUser.getEncodedUserPublicInfo()`（含 14 处缓存同步置空或抽 `_generateUserPublicInfo()`）、`GrainChatMapReview.exeChatAddMessage`（L64–L79）、`NmhGmUpdateReplayInfo`（L53–L64）、`GrainMpwWar.exeMpwExecuteWarOperation`（L843–L853）+ `Executor.sendResponseForError` 补 `WarId`、`NmhAtSetBootTimer.cs:64`、**`Grain{Mcr,Ccr,Mfr}Room.exeGetRoomPlayerInfo` 失效房间双包冲突**（**固定改为单包 `ErrorCode = 0, RoomId = roomId, RoomPlayerInfo = null`**，保旧面板自动关窗）。
  - `TinyWarsClientInVite`：
    - 清理死协议 `MsgGmDeleteSpmAllScoreAndReplay` 的前端调用：`src/users/views/UserGameManagementPanel.ts` 移除 `_btnDeleteAllSpmRank`（L74），以及 `src/gm/model/GmProxy.ts` 对应方法/listener 与 `src/notifications/Mapping.ts` 映射（随 `reserved 487;` 同步编译通过）。
    - `src/internal.ts`：导出生成的 `Networks_NetProtocolMap`（位于 `Networks_Manager` 之前）、新增的 `Networks_Retry`（位于 `Networks_Manager` 之后）与 `Networks_RpcReadResource`（位于 `Notifications_Dispatcher` 与 `Networks_Retry` 之后，零循环依赖）。
    - `src/Logger.ts`：新增 `checkIsLogEnabled()`。
    - `src/networks/WebsocketConnection.ts`：**移除 `MessageContainer` 导入**；`sendFrame(requestId, msgCode, payload)`、预读 6B LE `requestId` + `msgCode`、`shouldDecodeRequestId` 迟到包零解码丢弃、**`try/catch` 包裹 `Networks_NetProtocolMap.decodeResponsePayload(msgCode, rawBytes.subarray(6))`**（捕获畸形帧防打到 `window.onerror` 与管理员私聊）、`Logger.checkIsLogEnabled()` 守卫 `decoded.sData.toJson()`、L152 去掉旧 `+ 4`（改为 `rawBytes.byteLength`）。
    - 新增 `src/networks/Retry.ts`：`createConcurrencyLimiter` + `backgroundRequestLimiter`（默认 16，仅包单次尝试，支持排队期 `AbortSignal`）、`abortableSleep(delayMs, signal)`、`defaultShouldRetry`（限流 `Common_RequestTooFrequent_0000/0001` 与单连接上限 `NetService_OnWebSocketReceived_0005`，不对 15s `timeout` 5 连重试）、`defaultGetRetryDelayMs`（优先采纳 `error.response.getRetryAfterMs()` 加轻抖动，否则指数退避 + jitter）、`withRetry`（默认 `maxRetryCount = 5`，传 `{ attempt, isLastAttempt }`）、`requestWithRetry`（非末次自动置 `suppressErrorToast: true` 防 `0000`/`0005` 连弹，且 `limiter` 仅包单次 `request()` 尝试）。
    - `src/networks/Manager.ts`：**移除 `MessageContainer` 与 `MsgMpwCommonHandleBoot` 导入**；`NetworkRequestError`、`RequestOptions`、`request()`（直接使用 `Networks_NetProtocolMap` 扁平类型与 `encodeRequestPayload`，支持 `C` 实例或 `CJson`、零 `as any`）、强类型 `onPush(msgName, callback)`、全局单调 `_nextRequestId`、断线 fail-fast、`dispatchDecoded` 按 `msgName` 路由 RPC/Push、`_getResponseErrorCode(sData)` 调 `getErrorCode()`；保留 `@deprecated send(containerJson: LegacySendContainerJson)`（基于 `NetRequestMap` 推导，写 6B `[0u][msgCode][C bytes]` 帧）。
    - `src/appSessions/AppCore.ts`：`unhandledrejection` 处理器显式豁免 `NetworkRequestError`（仅 `Logger.warn`，不弹崩溃窗、不私聊管理员）；`_showErrorText` 发私聊带 `suppressErrorToast: true` 与静默 `.catch(() => {})`（无网络跳过）。
    - `src/auxiliaryTypes/ReadResource.ts`：重构出唯一核心状态机 `createReadResource`（可选 `local?: LayeredLocalOptions`，原 `createMemoryReadResource`/`createLayeredReadResource` 退化为薄包装，ABA 防护、每 key `AbortController`、**显式 `load(key, forceOrOptions?)` 的 `"coalesce" | "restart"` 策略**、**暴露 `getCacheKey`**、强类型 `KeyType` 直传、通用零耦合 `ctx.afterCommit` 回调队列、**不含任何重试、并发闸门或 `Notifications_Dispatcher` 依赖**）；暂留互斥旧 `{ accessor }` 过渡分支与 `CachedDataAccessor.ts`。
    - 新增 `src/networks/RpcReadResource.ts`（`Networks_RpcReadResource`）：声明式 `createMemory` / `createLayered`，统一封装单次尝试级 `backgroundRequestLimiter` + `requestWithRetry(..., { signal, suppressErrorToast: true })` + 集中化 `legacyEvent`（`afterCommit`）。
    - 在 `src/internalLegacy.ts` 体系预留 `legacyRpcCommand` 供 M2–M8 约 79 个纯 1:1 透传写命令复用。
    - （可选）`src/lang/ErrorText.ts`：补充 `NetService_OnWebSocketReceived_0000..0005` 文案映射。
    - （可选）`AGENTS.md`：将 `src/networks/NetProtocolMap.ts`、`../TinyWarsGameServerCs/Twgs.Common/src/Proto/NetPacket.Generated.cs` 与 `../TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/NmhPublics.Generated.cs` 加入禁手改生成产物清单。
- **验证命令与通过标准**：
  - 人工核对 `ProtoGenerator\publish.bat` / `ErrorCodeGenerator\publish.bat` 完整输出及 diff（确认 `MessageContainer` 的 `oneof payload`、`MsgCommonError.S.retryAfterMs = 2`、`reserved 487;`、`NormalMapBriefData` 新增字段 `12`/`13`（无默认值）、`pbjs --null-defaults` + `protoc` edition `2024` 与 `oneof payload` 无缝兼容、前端 `MessageContainer.ts` 与 292 个外层 `Msg*.ts` 已跳过生成并清理、`NetProtocolMap.ts` 裸 `C`/`S` 编解码且剔除 10 个纯推送消息、`NetPacket.Generated.cs` 含 `O(1)` `switch (msg.PayloadCase)` 版 `FromContainer` 与全部 292 个 `toNetPacket()`、`NmhPublics.Generated.cs` 含全部 280 条分支及兼容 `requestId == 0` 的 `Dispatch<TRes>` 重载且无 `requestId` 混入 `MessageContainer`）。
  - 服务端：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`（编译期即验证 `oneof payload` 兼容、280 路 `NmhPublics.Generated.cs` 与 `NetPacket.Generated.cs` 100% 覆盖零遗漏）；运行外部临时 .NET 单测验证：`NetPacket.FromContainer`（`PayloadCase` 跳表、裸编码零死前缀与 `S == null` 不伪造空成功包）+ `s.toNetPacket()`、`PhMapNormalMapBriefData.create()` 显式写出 `hasMrwFogRule`/`hasMrwNonFogRule`、`NetClientConnection` 直持连接引用 + `_closeState` 四态防并发/重复关闭 + 连接级 `_pendingReplies` + `O(1)` 清理 + 上限 `0005` + `_limiterLock` 并发安全 & `checkAndUpdateLimiter(..., out retryAfterMs)` 计算精确性（含 `NrlAll` 拒收包带 `retryAfterMs`） + `WebSocketMessageCombinator` 分片重组及超限拦截 + `BoundedChannel` 高并发发送不丢唤醒 & 满队列 `abort()` & `onTransportClosed()` 立即停泵不重复调 `CloseAsync` & **`Program.cs` 注册顺序与 `SIGTERM` 下 `NetService.StopAsync()` 先于 Silo 执行、`OnTimerTick` 停服短路、停服中 `OnWebSocketReceived` 静默丢弃不裸断、维护包完整排空送达与排空超时补调 `AbortRemainingConnections()`** + **TouchSocket `3.0.26` `WSDataFrame.PayloadData` `AppendBinary` 后读写位置/`SeekToStart()` 与 `Dispose()` 池归还行为** + 单 `WSDataFrame` 6B LE 帧头正确性、重复 `requestId` 以 `requestId = 0` 返回 `0003` 且不删已有槽位、未知/纯推送/反序列化失败前置 `0004` 且不误触发 `0002`、`RequestContext` 匹配与 `ExpectedMsgCode` 严格校验（无 `MsgCommonError` 隐式放行）及消费后 `tryConsumePendingReply` 唯一防线、**`GrainChatPublicChannel.exeChatAddMessage` 走 `broadcast()` 循环外提上下文时发起者收 `requestId` 且其他用户收 `0`**、`NmhPublics.Generated.cs` `Dispatch<TRes>` 显式返回 `S` 路径（含过渡期 `requestId == 0` 正常回包）、4 处 `Suppress`/`push` 恒发 `0`、`Grain{Mcr,Ccr,Mfr}Room.exeGetRoomPlayerInfo` 失效房间单包 `ErrorCode = 0, RoomPlayerInfo = null`。
  - 客户端：`npm run check`（记录编译耗时，验证跳过 293 死外壳 + 扁平 `NetRequestMap` 的编译提速）；适配 `tests/infra-batch1.test.mjs` / `tests/network-lang-store.test.mjs` 的 mock WebSocket 6B 帧头；更新运行 `tests/notifications-dispatcher.test.mjs`、`tests/cached-data-accessor.test.mjs`、`tests/read-resource.test.mjs`、`tests/app-core-bootstrap.test.mjs`（覆盖 6B 帧头编解码、`NetProtocolMap.encodeRequestPayload` `C` 实例与 `CJson` 裸编码、`decodeResponsePayload` 裸 `S` 直解、畸形帧 `try/catch` 丢弃、迟到包零解码、`request()` 全分支、`onPush()` 分发、`uint32` 回绕跳过 0、`getErrorCode()` 无 `toJson()`、`AppCore` `unhandledrejection` 豁免 `NetworkRequestError`、`Networks_Retry` 限流/`0005` 退避重试 + 优先采纳 `retryAfterMs` + `maxRetryCount = 5` + 非末次 Toast 抑制 + `abortableSleep` 取消 + `backgroundRequestLimiter` 单次尝试释槽无队头阻塞 + `timeout` 默认不 5 连重试、`createReadResource` 统一内核 + 显式 `"coalesce"` / `"restart"` + `getCacheKey` + ABA + `afterCommit` 正常触发与 abort/Push 覆盖丢弃 + `Networks_RpcReadResource` 声明式封装）。

#### M2 · ⭐ 样板评审停靠点（纯前端）：`Users` + `NormalMap`/`MapManagement` + `Misc`（54 send / 12 ReadResource + 删 1 Barrier / 2 删 + 3 迁旧壳）
- **目标与边界**：完整跑通 `Model / Provider -> Networks_RpcReadResource / Networks_Manager.request`（+ `Networks_Retry`）极简单向 DAG + `Networks_Manager.onPush` + 集中式 `legacyEvent`（`afterCommit`）兼容 + `internalLegacy.ts` 薄兼容壳样板——`Users`（登录/重连/多端同步/`MsgUserGetPublicInfoArray` 直返数组）、`NormalMap`（`LayeredReadResource`/拆 Barrier）与基础 `Misc`（`Timer` 串行 `8_000 ms` 心跳循环、`Common`、`GameConfigs`），**完成后停下来交用户验收样板风格，确认后再推进 M3–M8**。
- **改动清单（纯 `TinyWarsClientInVite`）**：
  - **删除 2 个零旧 UI 调用的旧壳**：`src/timer/TimerProxy.ts`、`src/gameConfigs/Gateway.ts`（并从 `src/internal.ts` 移除导出）。
  - **迁移核心非旧 UI 调用方**：`AppCore.ts` 改为调用 `Users_Model.init()`、`NormalMap_Model_NormalMapModel.init()`、`Common_Model_CommonModel.init()` 等（不再调用 `Timer_TimerProxy.init()` / `GameConfigs_Gateway.init()`）；`src/uiBridges/MapPreviewActions.ts` 的 `Users_Proxy.reqUserSetMapRating` 迁至 `Users_Model`。
  - **3 个旧壳退化迁入 `src/internalLegacy.ts`**：`Users_Proxy`、`NormalMap_Model_NormalMapProxy`、`Common_Model_CommonProxy`（剥离全部 `init()` / `_onMsg*` / `send()`，只保留 `@deprecated req*` 转发到对应 `Model` 命令或 `Resource.load(key, true)`，内部改为 import `../internalLegacy.ts`）；**123 个旧 Egret 面板文件 0 处改动**。
  - 全部 12 处 `ReadResource` 升级为声明式 `Networks_RpcReadResource.createMemory`/`createLayered`（HTTP `GameConfigResource` 除外，直接走 `createLayeredReadResource`；需要向旧 Egret 面板派发真实 `Msg*.S` 的查询声明 `legacyEvent`）；Push 监听统一使用 `Networks_Manager.onPush(msgName, cb)`。
  - `src/users/Model.ts`（3 `ReadResource` + `silentLogin` 保留 5 个错误码 `ExeUserSilentLogin_0001/0002/0003`、`GrainUser_ExeUserSilentLogin_0000/0002` 清理 `SilentLoginToken` 后 rethrow + `Users_Proxy.reqUserGetPublicInfo` 等薄壳**必须走 `void XxxResource.load(key, true)`** + `afterCommit` 派发 `MsgUserGetPublicInfo` 等满足 `UserPanel`/`UserSettingsPanel`/`UserProfileSettingsPanel`/`UserMpwStatisticsPanel`/`UserWarHistoryPanel`）、`src/appSessions/AppCore.ts`（登录/静默登录/自动重连改 `async`/`await` + 防重入，移除 `MsgUserLoginFailed`/`MsgUserSilentLoginFailed` 监听；重连 `catch` 仅在 `server_error` 且非 `ExeUserLogin_DoExecute_0004`/`ExeUserSilentLogin_0000` 时 `_resetToLogin()`）、`src/autoTourneys/mains/views/AtSetInitialBracketsPanel.ts`（适配 `MsgUserGetPublicInfoArray` 直返数组）。
  - `src/normalMap/model/NormalMapModel.ts`（6 `ReadResource` 升级 + **拆除 `_briefDataArrayAccessor` Barrier**，直接 `await` `Networks_Manager.request("MsgNormalMapGetBriefDataArray", ...)`，`neededNormalMapIdSet.size === 0` 时跳过请求；**治本消除冷缓存排位筛选风暴**：`updateOnMsgNormalMapGetAllEnabledBriefDataVersions` 与 `BriefDataResource.isLocalFresh` 校验 `(localData.getHasMrwFogRule() != null) && (localData.getHasMrwNonFogRule() != null)` 使老用户本地 IDB 缓存通过单次批量 `MsgNormalMapGetBriefDataArray` 透明回填，`getNormalMapIdArrayForRankedMatch(hasFog)` 优先读取摘要标志位（**0 次 `MsgMapGetRawData` RPC**），仅在字段为 `null` 时兜底回退 `getRawData(normalMapId)`；保留 `MsgMapGetMapTag` 与 `MsgNormalMapGetBriefDataVersion` Push；`afterCommit` 满足 `UiMapInfo` / `MmMapTagListPanel` 等）。
  - `src/timer/TimerModel.ts`（**彻底删除旧 `_isHeartbeatAnswered` 与 `setInterval(heartbeat, HEARTBEAT_INTERVAL_MS)`**，改为**单连接 `AbortController` + 串行 `setTimeout` / `Networks_Retry.abortableSleep(HEARTBEAT_INTERVAL_MS, signal)` 循环**：`NetworkConnected` 时 abort 上一轮控制器、创建新 `AbortController` 并重置 `_heartbeatCounter = 0`，循环执行 `await Networks_Manager.request("MsgCommonHeartbeat", { counter }, { timeoutMs : 8_000, signal, suppressErrorToast : true })` → 更新服务器时间戳并递增计数器 → `await Networks_Retry.abortableSleep(HEARTBEAT_INTERVAL_MS, signal)`；`NetworkDisconnected` 时 abort 控制器；**`catch` 严格保护**：仅在 `!signal.aborted && error instanceof Networks_Manager.NetworkRequestError && error.kind === "timeout"` 时响应（若 `Networks_Manager.checkCanAutoReconnect()` 为 `true` 调 `Networks_Manager.init()` 重连，否则提示 `A0013`）；**严禁**对 `"disconnected"` / `"not_connected"` / `"aborted"` 调 `init()`，防止重置指数退避、打断自动重连或覆盖 `MsgCommonServerDisconnect` 后的禁止重连状态；保持 `HEARTBEAT_INTERVAL_MS = 10_000` < 服务端 `_KeepAliveSecs = 20`）、`src/common/model/CommonModel.ts`（1 `ReadResource`）、`src/gameConfigs/Provider.ts`（2 `ReadResource`：`LatestVersionResource` 走网络 `suppressErrorToast: true`；`_gameConfigController` 走 HTTP `fetchBinary` 不传重试/错误码逻辑，依赖统一内核 ABA 防护）。
  - **含预处理命令与纯透传命令分流**：`Users_Model` 必须保留含 `Helpers_Sha1Generator.b64_sha1` 密码哈希预处理的命令（`register`、`setPassword`、`resetPasswordWithEmail`），`Users_Proxy` 薄壳转发至 `Users_Model`；仅不触碰 `Model`/`Store`/`Storage` **且零载荷预处理**的纯 1:1 透传写命令（如 `reqUserGetUsersByNickname`）在薄壳内调用 `legacyRpcCommand`。
  - 更新 `tests/domain-read-models-lifecycle.test.mjs`（注入已连接 mock WebSocket、改写 `NormalMapModel` 注水、`BARRIER_MANIFEST` `7 -> 6`、`entries.length` `90 -> 89`、`publicCount` `62 -> 61`、`totalAccessors` `86 -> 85`）、`tests/auth-user-store.test.mjs`（L920–L922）、`tests/domain-read-models-m3.test.mjs`（L539 及 mock）、`tests/app-core-bootstrap.test.mjs`。
  - 删除死 `Msg*Failed`（5）：`MsgUserLoginFailed`、`MsgUserSilentLoginFailed`、`MsgUserSetNicknameFailed`、`MsgUserSetAvatarIdFailed`、`MsgUserSetMapEditorAutoSaveTimeFailed`。
  - 保留过渡 `Msg*Failed`（3）：`MsgUserSetDiscordInfoFailed`、`MsgUserRequestEmailVerificationCodeFailed`、`MsgUserRequestPasswordVerificationCodeFailed`。
- **验证命令与通过标准**：
  - 客户端 `npm run check` + `tests/internal-modules.test.mjs` + `tests/app-core-bootstrap.test.mjs` + `tests/auth-user-store.test.mjs` + `tests/domain-read-models-*.test.mjs` + `tests/network-lang-store.test.mjs` + `tests/infra-batch1.test.mjs`。
  - 联调确认：登录附带 9 推送均 `requestId = 0`；双开标签页改昵称仅发起端收 `requestId` 回包、另一端收 Push 且无双倍更新；`NormalMap` 缓存包正常回填；心跳超时能正确触发重连；`AppCore` 自动重连正常；后端无 `0002` 或错包日志。
  - **⭐ 停靠点**：向用户展示 M2 diff 要点，确认样板写法后再启动 M3–M8。

#### M3 · 纯前端基础业务域：`Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GameMaster`（26 send / 5 ReadResource / 6 迁旧壳）
- **改动清单（纯 `TinyWarsClientInVite`）**：
  - 迁移 `chat/`（`Chat_Provider` 直调 `Networks_Manager.request` + Push 迁入 `Chat_Provider.init()`）、`broadcasts/`（1 `ReadResource`）、`changeLogs/`、`mail/model/`（保留 `MsgMailDeleteMail`/`MsgMailSetIsNew` 多标签页 Push）、`leaderboard/model/`（4 `ReadResource`）、`gm/model/`（`MsgGmSetUserPrivilege` Push 迁入 `Users_Model.init()`）。
  - 将 6 个旧壳（`Chat_Gateway`、`Broadcasts_Gateway`、`ChangeLogs_Gateway`、`Mail_Model_MailProxy`、`Leaderboard_Model_LeaderboardProxy`、`Gm_Model_GmProxy`）退化为 `@deprecated` 薄兼容壳并迁入 `src/internalLegacy.ts`（纯无状态写命令统一经 `legacyRpcCommand` 直调 `Networks_Manager.request`；其余有状态命令转发对应 `Model/Provider`），无需调整 `src/internal.ts` 其余顺序。
  - *备注*：死协议 `MsgGmDeleteSpmAllScoreAndReplay` 及 `UserGameManagementPanel._btnDeleteAllSpmRank` 已在 M1 随 `reserved 487;` 一并清理，M3 无需重复处理。
  - 更新 `tests/broadcast-changelog-store.test.mjs`（L125–L145）与 `tests/domain-read-models-m5.test.mjs`（L1008）。
- **验证命令**：`npm run check` + `tests/internal-modules.test.mjs` + `tests/chat-store.test.mjs` + `tests/mail-store.test.mjs` + `tests/broadcast-changelog-store.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M4 · 纯前端自定义/自由/协作房间域：`Mcr` + `Mfr` + `Ccr`（45 send / 12 ReadResource / 3 迁旧壳）
- **改动清单（纯 `TinyWarsClientInVite`）**：
  - `McrModel`（4 `ReadResource`）、`MfrModel`（4 `ReadResource`）、`CcrModel`（4 `ReadResource`）使用 `Networks_RpcReadResource`（统一接入并发闸门、`requestWithRetry` 与 `legacyEvent`）并直调 `Networks_Manager.request`，Push 注册用 `Networks_Manager.onPush` 迁入各 `Model.init()`；抽取共享 `applyMsg*` 供 RPC 与 Push 复用（满足 `McrRoomInfoPanel` / `CcrRoomInfoPanel` / `MfrRoomInfoPanel` / `MpwJoinRoomListPanel` / `MpwMyRoomListPanel` 等 0 改动）。
  - 将 `MultiCustomRoom_Model_McrProxy`、`MultiFreeRoom_Model_MfrProxy`、`CoopCustomRoom_Model_CcrProxy` 退化为 `@deprecated` 薄壳迁入 `src/internalLegacy.ts`（查询类 `req*` 转发 `Resource.load(key, true)`；纯无状态写命令如建房/入房/踢人/加 AI 等统一用 `legacyRpcCommand` 直调 `Networks_Manager.request`，不往 `Model` 塞透传包装）。
  - 更新 `tests/domain-read-models-m4.test.mjs`（L227–L257）。
  - 删除死 `Msg*Failed`（3）：`MsgMcrCreateRoomFailed`、`MsgMcrGetRoomStaticInfoFailed`、`MsgMcrGetRoomPlayerInfoFailed`。
- **验证命令**：`npm run check` + `tests/internal-modules.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M5 · 纯前端排位/匹配/锦标赛域：`Mrr` + `Mmr` + `AutoTourney` + `AutoTourneyRoom`（42 send / 13 ReadResource / 4 迁旧壳）
- **改动清单（纯 `TinyWarsClientInVite`）**：
  - `MrrModel`（2 `ReadResource`）、`MmrModel`（2 `ReadResource`）、`AutoTourneys_Mains_Provider`（7 `ReadResource`）、`AutoTourneys_Rooms_Provider`（2 `ReadResource`）使用 `Networks_RpcReadResource` 并直调 `Networks_Manager.request`，Push 注册用 `Networks_Manager.onPush` 迁入各自 `init()`；保留 `Msg{Mrr,Mmr,Atr}DeleteRoomByServer`、`Msg{Mrr,Mmr,Atr}*`、`MsgAtRegister`、`MsgAtGet*` 及登录附带 6 个 `Mrr/Mmr` Push。
  - 将 `MultiRankRoom_Model_MrrProxy`、`MultiMatchRoom_Model_MmrProxy`、`AutoTourneys_Mains_Gateway`、`AutoTourneys_Rooms_Gateway` 退化为 `@deprecated` 薄壳迁入 `src/internalLegacy.ts`（纯无状态写命令统一用 `legacyRpcCommand`）。
  - 更新 `tests/domain-read-models-m4.test.mjs`（L395–L429）。
- **验证命令**：`npm run check` + `tests/internal-modules.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M6 · 纯前端多人战局/观战/录像域：`Mpw` + `Ww` + `Replay`（30 send / 15 ReadResource + 删 1 Barrier / 3 迁旧壳）
- **改动清单（纯 `TinyWarsClientInVite`）**：
  - `MpwModel`（7 `ReadResource`，保持 `MsgMpwCommonHandleBoot` Toast 豁免；`executeWarOperation` 直传 `WoContainer` 实例免 `.toJson()`）、`WwModel`（3 `ReadResource`）、`RwModel`（5 `ReadResource` 升级 + **拆除 `_replayInfoArrayAccessor` Barrier**）使用 `Networks_RpcReadResource` 并直调 `Networks_Manager.request`，Push 注册用 `Networks_Manager.onPush` 迁入各自 `init()`。
  - **先迁核心非旧 UI 调用方**：25 个 `src/actionPlanners/states/Requesting*.ts` 与 `src/appSessions/WarSessionController.ts` 从 `MpwProxy` 迁至 `MpwModel`（`Users_Model` 如仍引用 `WwProxy` 一并迁至 `WwModel`），再将 `MultiPlayerWar_Model_MpwProxy`、`WatchWar_Model_WwProxy`、`ReplayWar_Model_RwProxy` 退化为 `@deprecated` 薄壳迁入 `src/internalLegacy.ts`（纯无状态写命令统一用 `legacyRpcCommand`）。
  - 保留 `MsgMpwCommonBroadcastGameStart`、`MsgMpwExecuteWarOperation`、`MsgMpwCommonMarkGrid`、`MsgMpwCommonSetGridMarkList`、`MsgMpwCommonSetHiddenGridMarkTypeIdList`、`MsgMpwCommonGetWarTimestamp`、`MsgMpwWatchGetIncomingInfo`、`MsgMpwWatchGetOutgoingInfo`、`MsgReplayGetInfoVersion`、`MsgReplaySetSelfRating` Push。
  - 更新 `tests/domain-read-models-m3.test.mjs`（L685–L690）与 `tests/domain-read-models-lifecycle.test.mjs`（改写 `RwModel` 的 `MsgUserLogout` 注水，`BARRIER_MANIFEST` `6 -> 5`、`entries.length` `89 -> 88`、`publicCount` `61 -> 60`、`totalAccessors` `85 -> 84`）。
  - 删除死 `Msg*Failed`（3）：`MsgMpwCommonContinueWarFailed`、`MsgMpwGetHalfwayReplayDataFailed`、`MsgMpwCommonGetUnitStatisticsFailed`。
- **验证命令**：`npm run check` + `tests/internal-modules.test.mjs` + `tests/active-war-store.test.mjs` + `tests/war-session-controller.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M7 · 纯前端单人/编辑/战役域：`Spm` + `Me` + `Campaign` + `CampaignManagement`（44 send / 14 ReadResource + 删 3 Barrier / 4 迁旧壳）
- **改动清单（纯 `TinyWarsClientInVite`）**：
  - 大包保存/上传（`saveScw`/`saveSfw`/`saveSrw`、`SubmitNormalMap`、`SetCampaignMapRawData`）按需设 `timeoutMs: 30_000–60_000` 并优先直传 `C` 实例（含 `Helpers_Gzip` 压缩与 `getInnerWarForOuterWar` 序列化的命令**必须留在 `src/internal.ts`** 的 `SpmModel` / `Campaigns_Mains_Provider` 内，薄壳仅做转发）。
  - `SpmModel`（4 `ReadResource` + **删 `_dataArrayAccessor`**）、`MeModel`（2 `ReadResource` + **删 `_dataArrayAccessor`**）、`Campaigns_Mains_Provider`（6 `ReadResource` + **删 `_campaignMapRawDataArrayAccessor`**，利用强类型 `KeyType` 直传顺手删 `_parseCampaignMapKey`）、`Campaigns_Managements_Provider`（2 `ReadResource`）使用 `Networks_RpcReadResource` 并直调 `Networks_Manager.request`，Push 注册用 `Networks_Manager.onPush` 迁入各自 `init()`。
  - **先迁核心非旧 UI 调用方**：`src/baseWar/view/BwCursorView.ts`、`src/appSessions/WarSessionController.ts`、`src/uiBridges/MapPreviewActions.ts` 从 `MeProxy` 迁至 `MeModel`，再将 `SinglePlayerMode_Model_SpmProxy`、`MapEditor_Models_MeProxy`、`Campaigns_Mains_Gateway`、`Campaigns_Managements_Gateway` 退化为 `@deprecated` 薄壳迁入 `src/internalLegacy.ts`（纯无状态写命令统一用 `legacyRpcCommand`）。
  - 更新 `tests/domain-read-models-m5.test.mjs`（L563–L566）与 `tests/domain-read-models-lifecycle.test.mjs`（改写 `SpmModel`/`MeModel` 的 `MsgUserLogout` 注水，移除 L866–L889 的 Campaign Barrier 断线用例，`BARRIER_MANIFEST` `5 -> 2`、`entries.length` `88 -> 85`、`publicCount` `60 -> 59`、`userCount` `28 -> 26`、`totalAccessors` `84 -> 81`）。
  - 保留纯推送 `MsgCampaignGetScore` 及 `MsgMeGetMapDataTimestamp`、`MsgCampaignGetMapTimestamp`、`MsgCampaignValidateWar`、`MsgCmGetDesigningCampaignIdArray` Push。
  - 保留过渡 `Msg*Failed`（1）：`MsgCampaignCreateWarFailed`（`CampaignCreateQuickSettingsPanel.ts` 仍在听）。
- **验证命令**：`npm run check` + `tests/internal-modules.test.mjs` + `tests/single-player-dual-wars.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M8 · 纯前端 RogueLike 域：`RogueLike` + `RlwManagement`（38 send / 8 ReadResource + 删 2 Barrier / 2 迁旧壳）
- **改动清单（纯 `TinyWarsClientInVite`）**：
  - 大包 `saveWar` / `submitLevelClear` / `setLevelMapRawData` 放宽超时并优先直传 `C` 实例（含 `Helpers_Gzip` 压缩的 `saveWar` **必须留在 `src/internal.ts`** 的 `RogueLike_Mains_Provider` 内）；保持两阶段过关确认语义（`submitLevelClear` 仅代表入队成功，结果走 `MsgRlwLevelClearValidated` 纯推送）。
  - `RogueLike_Mains_Provider`（6 `ReadResource` + **删 `_levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`**，顺手删 `_parseLevelMapKey`）与 `RogueLike_Managements_Provider`（2 `ReadResource`）使用 `Networks_RpcReadResource` 并直调 `Networks_Manager.request`，Push 注册用 `Networks_Manager.onPush` 迁入各自 `init()`，并将 `RogueLike_Mains_Gateway`、`RogueLike_Managements_Gateway` 退化为 `@deprecated` 薄壳迁入 `src/internalLegacy.ts`（纯无状态写命令统一用 `legacyRpcCommand`）。
  - 迁移存档/通关失败恢复链：`SpwTopPanel.ts:326`、`SpwWarMenuPanel.ts:175`（`saveWar`）与 `AutoWarOpManager.ts:175`（`submitLevelClear`）改为调用 `RogueLike_Mains_Provider` 编排的 `async` 方法，保留 `clearPendingSaveWarPayload()` / `closeBlock()` / `_isAwaitingValidation = false` / `A1036` 弹窗恢复逻辑；更新 `tests/roguelike-m6-regression.test.mjs`、`tests/single-player-dual-wars.test.mjs`。
  - 更新 `tests/domain-read-models-lifecycle.test.mjs`（移除 L866–L889 剩余的 RogueLike Barrier 断线用例，`BARRIER_MANIFEST` `2 -> 0`、`entries.length` `85 -> 83`、`publicCount` `59 -> 58`、`userCount` `26 -> 25`、`totalAccessors` `81 -> 79`）。
  - 保留纯推送 `MsgRlwLevelClearValidated`（含 `MsgRlwLevelClearValidatedFailed`）与 `MsgRlwGetMapTimestamp`、`MsgRmGetDesigningCampaignIdArray` Push。
  - 保留过渡 `Msg*Failed`（1）：`MsgRlwStartLevelFailed`（`RlwCampPanel.ts` 仍在听）。
  - 删除死 `Msg*Failed`（4）：`MsgRlwStartRunFailed`、`MsgRlwSaveWarFailed`、`MsgRlwSubmitLevelClearFailed`、`MsgRlwConfirmLevelClearFailed`。
- **验证命令**：`npm run check` + `tests/internal-modules.test.mjs` + `tests/roguelike-m4-sync.test.mjs` + `tests/roguelike-m5-ui.test.mjs` + `tests/roguelike-m6-regression.test.mjs` + `tests/roguelike-stage-branching.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M9 · 最终收口与全量验收
- **必做清理清单**：
  1. **服务端**：`NetService.cs` 将 `StrictRequireRequestId` 切换为 `true`（或直接移除开关，在解包之前强制拒收 `requestId == 0` 并回 `NetService_OnWebSocketReceived_0000`）。
  2. **客户端**：
     - `src/networks/Manager.ts` 彻底删除公开 `send()` 与 `getMessageName()`（全仓搜索 `Networks_Manager\.send\(` 归零）。
     - `src/auxiliaryTypes/ReadResource.ts` 彻底删除旧 `{ accessor }` 过渡分支与 `ReadResourceController.updateOnRequestFailed`。
     - 删除 `src/auxiliaryTypes/CachedDataAccessor.ts`，移除 `src/internal.ts` L92 导出（全仓搜索 `CachedDataAccessor`、`reqData\s*:` 与 `updateOnFailedMsg` 归零）。
     - `src/appSessions/DomainReadModelRegistry.ts` 彻底删除 `registerBarrierAccessor`。
     - **确认 `src/internal.ts` 中 0 个网络 `*Proxy` / `*Gateway` 导出**：2 个已删（`TimerProxy`、`GameConfigs_Gateway`），25 个 `@deprecated` 旧 Egret 薄壳全部隔离在 `src/internalLegacy.ts`（仅余本地 `SinglePlayerWars_LocalGateway` 在 `src/internal.ts`），且 `tests/internal-modules.test.mjs` 验证核心模块零反向依赖。
     - 将 `tests/cached-data-accessor.test.mjs` 核心用例并入 `tests/read-resource.test.mjs` 后删除旧文件；同步更新 `tests/domain-read-model-registry.test.mjs`、`tests/domain-read-models-lifecycle.test.mjs`（最终断言：83 项注册 / 58 public / 25 user / 79 `ReadResource` / 0 Barrier，移除 L370 `'updateOnRequestFailed'` 断言）、`tests/app-core-bootstrap.test.mjs`（L710–L713 `reqData`）、`tests/infra-batch1.test.mjs`（L151–L185 `manager.send`）、`tests/board-view-transform-storage.test.mjs`（L426–L468 `registerBarrierAccessor`/`updateOnRequestFailed`）。
     - 确认 `Msg*Failed` 仅余已盘点的 6 个。
  3. **文档与技能同步**：更新 `AGENTS.md`（将 `src/networks/NetProtocolMap.ts`、`../TinyWarsGameServerCs/Twgs.Common/src/Proto/NetPacket.Generated.cs` 与 `../TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/NmhPublics.Generated.cs` 加入禁手改生成产物清单）、按需更新 `.agents/skills/` 及本文档 Section 7.1 进度表。
- **全量验证门禁**：
  - 服务端：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`（编译期保障 `oneof payload` 兼容、`NmhPublics.Generated.cs` 280 路与 `NetPacket.Generated.cs` 292 路 100% 覆盖）+ 外部临时 .NET 单测验证 `requestId == 0` 前置拒收 `0000`、未知/纯推送/反序列化失败前置 `0004`（不误触发 `0002`）、重复 `requestId` 以 `requestId = 0` 拒收 `0003`、超在途上限 `0005`、`_limiterLock` 并发安全 & 权威 `retryAfterMs`、`WebSocketMessageCombinator` 分片重组与超大帧拒收、`NetPacket.FromContainer`（`PayloadCase` 跳表、`S == null` 不发空成功包）+ `s.toNetPacket()`、`PhMapNormalMapBriefData` 标志位填充、连接级 `_pendingReplies` $O(1)$ 清理、直持连接与 `_closeState` 四态原子防并发关闭、`BoundedChannel` 高并发发送与满队列 `abort()` 及 `onTransportClosed()` 立即停泵、`Program.cs` 逆序停机与 `SIGTERM` 下 `NetService.StopAsync()` 先于 Silo 执行、`OnTimerTick` 停服短路、排空超时补调 `AbortRemainingConnections()` 且停服中 `OnWebSocketReceived` 静默丢弃不裸断、单 `WSDataFrame` 6B LE 帧头（含 `PayloadData` 读写位置与 `Dispose()` 校验）、`RequestContext` 跨 Grain 传播及 `tryConsumePendingReply` 唯一防线、`broadcast` 循环外提上下文（`GrainChatPublicChannel`）、仅 `ExpectedMsgCode` 严格匹配（无 `MsgCommonError` 隐式放行）、`Dispatch<TRes>` 显式返回 `S`、4 处 `Suppress`/`push`、`Grain{Mcr,Ccr,Mfr}Room.exeGetRoomPlayerInfo` 失效房间单包 `ErrorCode = 0, RoomPlayerInfo = null`。
  - 客户端：`npm run check`、`npm run build`（**核验 `src/proto/schema/CommonProto/NetMessage/MessageContainer.ts` 与 292 个外层 `Msg*.ts` 已在 M1 停止生成且生产构建产物体积显著下降**）、运行全部 `node --experimental-vm-modules --test tests/*.test.mjs`。
  - 关键联调回归清单：普通 1:1 RPC、迟到包零解码丢弃、畸形帧 `try/catch` 静默丢弃不触发 `window.onerror`、`AppCore` `unhandledrejection` 豁免 `NetworkRequestError`（不炸窗、不私聊管理员）、20 处裸 `S` 缓存 `NetPacket`（含大包单帧发送与代理分片上传重组）、`NormalMapModel.getNormalMapIdArrayForRankedMatch` 冷缓存批量回填与 0 `RawData` 拉取、服务端权威 `retryAfterMs` 退避 + 单次尝试并发闸门（退避期不占槽、无跨业务队头阻塞）与 `0005` 退避重试（验证 `requestWithRetry` 非末次不连弹 `Common_RequestTooFrequent_0000` / `0005` Toast）、登录附带 9 推送（`requestId = 0`）、`MsgUserGetPublicInfoArray` 直返数组、聊天广播 + `MsgChatUpdateReadProgress` 分离（含公屏广播与评图委员发言）、多人战局 `MsgMpwExecuteWarOperation`（迷雾多视角隔离 + AI 自动回合隔离）、同账号双开标签页同步、串行 `8_000 ms` 心跳超时重连（非 `timeout` 不触发 `init()`）+ 断线 fail-fast 恢复 + 停服 `StopAsync()` `MsgCommonServerDisconnect` 优雅排空送达（无提前裸断重连）、`load(key, true)`（`"coalesce"`）/ `{ force: "restart" }` 显式刷新、`Networks_RpcReadResource` 集中派发的 `legacyEvent` 旧 Egret 列表/详情面板（`MpwJoinRoomListPanel`、`McrRoomInfoPanel`、`UserPanel` 等，含已删除房间自动关窗）无回归、服务端零 `0002` 与零错包日志。

---

## 7. 跨会话施工指南、进度跟踪与避坑清单

### 7.1 里程碑进度跟踪表

| 里程碑 | 状态 | 备注 / 提交记录 |
| :---: | :---: | :--- |
| M1 · 后端一次性闭环 + Proto/`ProtoGenerator` + 错误码 + 前端核心底座 | `[ ]` | — |
| M2 ⭐ · 纯前端样板域（`Users` + `NormalMap` + `Misc`） | `[ ]` | 完成后须先由用户验收样板风格 |
| M3 · 纯前端基础域（`Chat`/`Broadcast`/`ChangeLog`/`Mail`/`Lb`/`GM`） | `[ ]` | — |
| M4 · 纯前端房间域（`Mcr`/`Mfr`/`Ccr`） | `[ ]` | — |
| M5 · 纯前端排位/匹配/锦标赛域（`Mrr`/`Mmr`/`At`/`Atr`） | `[ ]` | — |
| M6 · 纯前端战局/观战/录像域（`Mpw`/`Ww`/`Rw`） | `[ ]` | — |
| M7 · 纯前端单人/编辑/战役域（`Spm`/`Me`/`Campaign`/`Cm`） | `[ ]` | — |
| M8 · 纯前端 RogueLike 域（`RogueLike`/`RlwManagement`） | `[ ]` | — |
| M9 · 最终收口（`StrictRequireRequestId = true`、删 `send()`、退役 `CachedDataAccessor.ts`、全量验收） | `[ ]` | — |

### 7.2 新会话启动提示词模板
在新会话中可直接发送：
> 请阅读 `docs/architecture/net-request-id-and-rpc.md` 并结合根目录 `AGENTS.md` 及 `.agents/skills/`，严格按照规格执行里程碑 **M1**（只做本里程碑范围，完成后运行本里程碑验证命令并更新文档进度表）。

### 7.3 关键避坑清单（Pitfalls）
1. **必须用 `Orleans.Runtime.RequestContext`，严禁裸 `AsyncLocal`，且明确 `Remove` 作用域**：裸 `AsyncLocal` 不能稳定跨 Orleans Grain 激活传播；`RpcReplyContext` 须标记 `[Immutable, GenerateSerializer]`（含 `ushort ExpectedMsgCode`），在 `handleWithGuardAsync` 内 `Set` / `finally` 中 `Remove`。**切记** `_sendToConnection` 里的 `RequestContext.Remove` 只清除当前执行流，不会反向清除上层 `await` 恢复后的调用栈——**`tryConsumePendingReply` 才是唯一正确性防线**，`Remove` 仅是减负优化。
2. **连接级 `_pendingReplies` 上限 + `_limiterLock` + 重复 `requestId` 禁回显 + 禁 `MsgCommonError` 隐式放行**：`_pendingReplies` 放 `NetClientConnection` 上实现 $O(1)$ 清理并设 `MaxPendingReplies` 上限（超限回 `0005`）；`checkAndUpdateLimiter` 须加 per-connection 锁修复 `double[2]` 并发竞态；`DuplicateRequestId` 须以 **`requestId = 0`** 回 `0003`（或 `abort()`），严禁回显原 `requestId` 误杀合法请求；`_sendToConnection` 仅认 `msg.msgCode == ctx.ExpectedMsgCode`。
3. **6B LE 帧头 + `MessageContainer` `oneof payload` + `WebSocketMessageCombinator` + 生成版 `NetPacket.Generated.cs` / `NmhPublics.Generated.cs`**：线缆固定 `[4B requestId][2B msgCode][C / S]`，`MessageContainer` 不再上线缆且改用 `oneof payload`（所有 `reserved` 留在 `oneof` 外，单对象 ~2.36 KB → ~32 B）；`NetPacket.FromContainer` 用 `O(1)` `switch (msg.PayloadCase)` 跳表直接 `s.encode()`（严禁 `S == null` 时静默发空成功包），新代码优先用强类型 `s.toNetPacket()`；入站同时处理 `WSDataType.Binary` 与 `WSDataType.Cont`（配 `MaxInboundMessageBytes = 16 MB`）；`cSpan` 须同步解析，失败即前置回 `0004`；M1 同步 `reserved 487;` 后由 `ProtoGenerator` 自动生成 `NmhPublics.Generated.cs`（预留 `Dispatch<TRes>` 显式返回 `S` 并兼容 M1–M8 `requestId == 0` 过渡调用）实现编译期 100% 零遗漏。
4. **`Program.cs` 停机顺序/`SIGTERM`、`OnTimerTick` 停服短路、排空超时 `abort()`、停服静默丢弃、`_closeState` 四态防并发与单 `WSDataFrame` 直发**：移除 `lock` 外清 `_isSendingMsg = false` 的既有竞态。**`Program.cs` 必须将 `AddHostedService<NetService>` 移至 `.UseOrleans(...)` 之后**（Generic Host 逆序停机）并补齐 `SIGTERM` 处理（`RunAsync()` 或 `PosixSignalRegistration`），确保先广播 `MsgCommonServerDisconnect`、退订 tick listener、`closeGracefully()` 排空（`WaitAsync(2s)`，超时补调 `AbortRemainingConnections()`）与 `await _webSocketService.StopAsync()` 再停 Orleans Silo；`OnTimerTick()` 顶部必须判 `_IsOnStoppingCalled` 短路；且停服中 `OnWebSocketReceived` **仅静默 `return`，禁止 `SafeCloseAsync()`**。`NetClientConnection` 直持 `IHttpSessionClient`/`IWebSocket` 引用并用 `Interlocked` `_closeState` 四态保证 `CloseAsync()` 严格单次调用；`OnWebSocketClosed` 必须调 `onTransportClosed()` 停泵。**TouchSocket `3.0.26` 的 `SendAsync(ReadOnlyMemory<byte>, bool)` 内部会两次拷贝进 `ByteBlock`**，全尺寸统一预分配 `ByteBlock(6 + payload.Length)` 单 `WSDataFrame` 直发（M1 单测实测 `PayloadData` 读写位置/`SeekToStart()` 与 `Dispose()` 池归还）。
5. **`exeGetRoomPlayerInfo` 失效房间必须固定回单包 `ErrorCode = 0, RoomPlayerInfo = null`**：实测 `McrRoomInfoPanel.ts:375-384` 及 `Ccr`/`Mfr` 对应面板依赖收到 `RoomPlayerInfo == null` 的成功消息来自动关窗返回列表；若改发非 0 `ErrorCode`，`request()` 会 reject 并跳过 `afterCommit`，导致玩家卡死在已删除房间面板里。
6. **前端跳过 293 死外壳 + `decodeResponsePayload` `try/catch` + `AppCore` `unhandledrejection` 豁免**：`ProtoGenerator` 直接跳过生成 `MessageContainer.ts` 与 292 个外层 `Msg*.ts`（`@deprecated send()` 参数改用基于 `NetRequestMap` 推导的 `LegacySendContainerJson`）；收包解码必须包 `try/catch` 捕获 `RangeError` 等畸形帧异常；`AppCore.ts` 的 `unhandledrejection` 必须显式豁免 `NetworkRequestError`（仅 `Logger.warn`），防止漏 `.catch()` 弹全屏崩溃框并私聊轰炸管理员。
7. **用 `Networks_RpcReadResource` 集中收口 78 处样板与 `legacyEvent` + 显式 `"coalesce"` / `"restart"`**：`ReadResource.ts` 保持零耦合不 import `Notifications_Dispatcher` / `Networks_Manager` / `Networks_Retry`；`Networks_RpcReadResource` 集中封装单次尝试级 `backgroundRequestLimiter` + `requestWithRetry` + `@deprecated legacyEvent`。取消隐式 microtask `_currentTick` 魔法，改用显式 `{ force: "coalesce" | "restart" }`（或先 `invalidate(key)` 再 `load(key, true)`）。
8. **权威 `retryAfterMs` 退避 + 仅包单次尝试的轻量并发闸门 + `NormalMapBriefData` 治本 + 串行心跳 `timeout` 严格保护**：`backgroundRequestLimiter` **必须**仅包裹单次 `Networks_Manager.request()` 尝试（`withRetry` 在外层），防止 `abortableSleep` 退避期间占槽导致跨业务队头阻塞或重入死锁；不盲猜客户端写死限流阈值，改用 `MsgCommonError.S.retryAfterMs` 权威反馈并适度放宽服务端已预编码缓存的只读查询限流桶；`NormalMapBriefData` 新增无默认值 `hasMrwFogRule`/`hasMrwNonFogRule` 并在 M2 回填老缓存，治本消除冷缓存 `RawData` 拉取风暴。`Networks_Retry` 默认 `maxRetryCount = 5` 并包含 `0000/0001/0005`（非末次自动置 `suppressErrorToast: true`），不对 15s `timeout` 5 连重试。M2 删除 `TimerModel` 旧 `_isHeartbeatAnswered` 与 `setInterval`，改用单连接 `AbortController` + 串行 `abortableSleep` 循环，`catch` **仅**在 `!signal.aborted && error.kind === "timeout"` 且 `checkCanAutoReconnect()` 为 `true` 时调 `Networks_Manager.init()`。
9. **`ProtoGenerator` 三产物生成重编与验证陷阱**：修改 `index.ts` 后**必须先编译更新 `index.js`** 再运行 `publish.bat`；`publish.bat` 中间步骤失败仍可能退出码 `0`，务必人工检查完整输出与生成文件 diff（确认 `MessageContainer` 的 `oneof payload`、`MsgCommonError.S.retryAfterMs`、`reserved 487;`、`NormalMapBriefData` 标志位、`pbjs --null-defaults` + `protoc` edition `2024` 兼容性、`MessageContainer.ts` 与 292 个外层 `Msg*.ts` 已跳过生成并清理、`NetProtocolMap.ts` 直接 `cMessage.encode()`/`entry.decode(body)` 且剔除 10 个纯推送消息、`NetPacket.Generated.cs` 含 `O(1)` `switch (msg.PayloadCase)` 版 `FromContainer` 与 292 个 `toNetPacket()`、`NmhPublics.Generated.cs` 含全部 280 条分支及兼容 `requestId == 0` 的 `Dispatch<TRes>`、且无 `requestId` 混入 `MessageCodes.ts`）。
10. **~79 个纯 1:1 透传写命令用 `legacyRpcCommand`（预处理命令留 `internal.ts`）、查询类 `@deprecated reqXxx` 走 `load(key, true)`、核心迁出先于旧壳与 Git 卫生**：不要在 `Model`/`Provider` 手写 ~79 份纯无状态透传包装；但凡含 SHA-1 密码哈希（`register`/`setPassword`/`resetPasswordWithEmail`）、Gzip 压缩或 `innerWar/outerWar` 序列化的命令**必须**留在 `internal.ts`（薄壳仅转发），防止未来 React 直调遗漏预处理；如 `UserPanel` 等直接调 `reqUserGetPublicInfo(userId)` 期望强刷 Model，严禁只包 `void request(...).catch(() => {})`；先迁 M2 `MapPreviewActions`、M6 25 个 `Requesting*.ts` + `WarSessionController`、M7 `BwCursorView` + `WarSessionController` + `MapPreviewActions`，每次跑 `tests/internal-modules.test.mjs`；收包走 $O(1)$ `getErrorCode()`，日志先判 `Logger.checkIsLogEnabled()` 并去 `+ 4`；PowerShell 5.1 用 `;` 不用 `&&`/`||`；`CommonProto.proto` edition `2024` 禁整文件读且 `reserved` 只用数字；禁手改生成文件（含 `src/networks/NetProtocolMap.ts`、`Twgs.Common/src/Proto/NetPacket.Generated.cs` 与 `Twgs.MainServer/src/netMessageHandler/NmhPublics.Generated.cs`）；临时验证工程放仓库外并用后删除；未要求时勿 stage/commit。
