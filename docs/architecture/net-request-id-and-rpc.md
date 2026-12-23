# TinyWars WebSocket 4 字节 `requestId` 帧头与全链路 RPC 改造规格与里程碑蓝图

> **文档用途**：本文档为 TinyWars 跨三仓实施 **WebSocket 4 字节小端 `requestId` 传输帧头 + `ProtoGenerator` 直接生成 `src/networks/NetProtocolMap.ts`（扁平 `NetRequestMap`/`NetResponseMap`、$O(1)$ `encodeRequestPayload` 与对称直解 `decodeResponsePayload`，生产包零 `MessageContainer.ts` / 292 个 `Msg*` 壳类）+ 后端 `Orleans.Runtime.RequestContext` 隐式匹配（仅校验 `ExpectedFieldNumber`，移除 `MsgCommonError` 隐式放行，并在主回包消费时立即 `RequestContext.Remove` 切断 104 处后台 fire-and-forget 传播）+ 入口直解外层 `fieldId` 与内层 `C` 字节切片（每请求零 292 字段 `MessageContainer` 分配，畸形/缺 `C` 包前置 `0004` 拒收）+ 连接级 `_pendingReplies`（$O(1)$ 断线清理 + 单连接在途并发上限 `0005`）+ `_limiterLock` + `BoundedChannel` 单消费者发送泵（区分 `closeGracefully`/`abort`、≤64KB 走 `ArrayPool` 与 >64KB 走两段零拷贝 `SendAsync` 零 LOH）+ `NmhPublics` $O(1)$ `switch` 分发与全量无豁免反射覆盖单测（M1 同步 `reserved 487;` 退役死协议 `MsgGmDeleteSpmAllScoreAndReplay`）+ 前端独立 `Networks_Retry.withRetry` / `requestWithRetry`（仅限流退避，非末次尝试自动抑制 Toast 防 `Common_RequestTooFrequent_0000` 轰炸，不对 15s `timeout` 5 连重试）+ 统一纯 `createReadResource` 状态机（内置零耦合通用 `afterCommit` 钩子兼容全部 143 处旧 Egret 查询监听、利用 `requestId` 实现真 single-flight 强制刷新、暴露 `getCacheKey` 适配 React `useSyncExternalStore`，外置薄 RPC 组合 helper，并在 M9 退役 `CachedDataAccessor`）+ 取消 M0 机械重命名、消除 27 个手写透传 `*Gateway.ts` 与 82 个纯无状态写命令冗余包装（推广 `legacyRpcCommand`，既有旧壳 2 删 + 25 退化为 `internalLegacy.ts` 薄兼容壳，123 个旧面板零改动）** 的唯一权威技术规格与多里程碑执行蓝图。后续任意新会话只需结合根目录 `AGENTS.md` 及 `.agents/skills/`（`tinywars-proto-config-pipeline`、`tinywars-local-dev`）阅读本文档，即可按里程碑 **M1–M9** 独立施工与验收。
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

1. **传输帧头、Proto 与 `ProtoGenerator` 代码生成（Transport Framing 与业务 Schema 解耦）**：
   - 所有 WebSocket 二进制帧统一采用固定 4 字节小端帧头：`[uint32 requestId (4B LE)][MessageContainer protobuf bytes]`。
   - `requestId == 0` 专留服务端主动推送（以及 M1–M8 过渡期前端旧 `Networks_Manager.send()`）；客户端 `request()` 上行维护全局单调自增 `uint32`（初始 `1`，回绕 `0xFFFFFFFF -> 1`，严格跳过 `0`，**严禁在重连/销毁连接时重置**）。
   - `NetMessage.MessageContainer` **不新增** `requestId` 字段。
   - `CommonProto.proto` 在 M1 仅做两处精准改动：
     1. 消除全仓唯一“ACK + 异步推 N 单包”的查询特例：`MsgUserGetPublicInfoArray.S` 新增 `repeated User.UserPublicInfo userPublicInfoArray = 3;`，直接随响应返回数组。
     2. 退役无后端 handler 的死协议 `MsgGmDeleteSpmAllScoreAndReplay`：`MessageContainer` 中将字段 `487` 改为 `reserved 487;` 并删除对应 message 定义（同步清理后端 `NetRequestLimiter` 孤儿限流项及前端 `UserGameManagementPanel._btnDeleteAllSpmRank`），使 M1 只需生成一次 Proto 且反射覆盖测试实现 100% 零豁免。
   - **M1 直接扩展 `ProtoGenerator/index.ts`（生成对称编解码，替代 290 项分布式条件类型、运行时反射与 `MessageContainer` 外壳开销）**：
     - 新增 `generateFilesForNetProtocolMap()`，生成扁平的 `src/networks/NetProtocolMap.ts`（与 `MessageCodes.ts` 同级，在 `src/internal.ts` 中导出为 `Networks_NetProtocolMap` 且位于 `Networks_Manager` 之前，**零 `../internal.ts` 导入**）：
       - 扁平 `NetRequestMap`（生成期直接剔除 10 个无 `C` 的纯推送消息）、扁平 `NetResponseMap` 与 `DecodedNetResponse` 判别联合/结构；
       - $O(1)$ 强类型 `encodeRequestPayload(msgName, payload)`，同时支持 `C` Protobuf 实例（`instanceof ProtoSchemaBase`）与 `CJson`，直接通过 `protobuf.Writer` 按 `entry.fieldId` 与 `entry.cFieldId` 编码，彻底跳过 `new MessageContainer()` 的 292 字段初始化与 292 次 `loadJson`/`toWriter` 线性扫描，零 `as any` 反射；
       - 对称 $O(1)$ `decodeResponsePayload(bytes: Uint8Array): DecodedNetResponse | null`：用 `protobuf.Reader` 读取外层首个 varint tag 得到 `fieldId`，`O(1)` 查 `RESPONSE_CODEC_MAP[fieldId]`，在消息边界内跳过非 `s` 字段并直接调 `S$MsgXxx.decode(reader, len)`，返回 `{ msgCode, msgName, sData }`（`sData` 缺失时为 `null`）。
     - **取消原 `ViteClientSchemaGenerator` 对 `MessageContainer` 的 `_activeMessageData` 魔改**：`Manager.ts` 与 `WebsocketConnection.ts` 不再导入 `MessageContainer.ts` 或 `MsgMpwCommonHandleBoot.ts`，生产构建由 Vite 自动 **tree-shake 掉整份 10,241 行 `MessageContainer.ts` 与 292 个 `Msg*.ts` 壳文件**。
     - `src/networks/NetProtocolMap.ts` 列入禁止手改的生成产物清单（同步更新 `AGENTS.md`）。
2. **后端 `Orleans.Runtime.RequestContext` + 仅校验 `ExpectedFieldNumber` + 连接级单次原子销账（零领域层签名污染）**：
   - **必须使用 `Orleans.Runtime.RequestContext`**（**严禁使用裸 `AsyncLocal`**，后者无法稳定跨 Orleans Grain 激活边界传播），键值为 `[Immutable, GenerateSerializer] public sealed record RpcReplyContext(string ConnectionId, uint RequestId, int ExpectedFieldNumber)`（位于 `Twgs.Common/src/Net/RpcReplyContext.cs`）。
   - 保持全仓 **280 个 `Nmh` handler、226 个 `IGrain*` 方法、34 个 `Twgs.Common` 战局操作执行器与 822 处 `send()` 调用签名 100% 不变**，业务与战局模拟层对 `requestId` 完全无感知，后端改造在 **M1** 一次性闭环。
   - **`_pendingReplies` 下沉到每条 `NetClientConnection` 实例**（`ConcurrentDictionary<uint, int>`，键为纯 `uint`），不再使用 `NetService` 级全局字典：消除跨连接锁争用与 `string` 复合键哈希，断线清理降为 **$O(1)$**；并强制**单连接在途并发上限**（`MaxPendingReplies = 64` 或 `128`），防止恶意客户端用慢请求堆积内存与 Task。
   - `_sendToConnection(targetConnectionId, msg)` 原子校验 4 个条件，全部满足才带 `ctx.RequestId` 发送，并在销账成功的**同一时刻立即执行 `RequestContext.Remove(RpcReplyContext.Key)`**（切断主回包后紧跟的全仓 104 处 `_ = Grain.xxx()` 及 `Bot.cs` `Task.Run` 携带过期上下文的无谓传播与复制），否则一律按 `requestId = 0` Push 发送：
     1. 当前 `RequestContext` 存在 `ctx` 且 `ctx.RequestId > 0`；
     2. `ctx.ConnectionId == targetConnectionId`（天然排除其他玩家与同账号其他标签页，物理杜绝迷雾视角/隐藏 CO 串包与多端双打标）；
     3. **`msg.msgFieldNumber == ctx.ExpectedFieldNumber`**（**严格唯一匹配，已移除 `MsgCommonError` 隐式放行**：实测全仓 280 个 `Nmh` 与 37 个 Grain 0 处业务代码发 `MsgCommonError`，仅 `NetService` 入口守卫显式调用 `connection.send(requestId, ...)`；移除隐式放行可封堵 fire-and-forget 继承 `RequestContext` 后的潜在劫持口）；
     4. `connection.tryConsumePendingReply(ctx.RequestId)` 返回 `true`（严格一次性原子销账，随即 `RequestContext.Remove(RpcReplyContext.Key)`，后续发包自动走 `0`）。
   - 提供显式 `INetService.push(...)` 重载（无视 `RequestContext` 恒以 `requestId = 0` 发送）以及 `RpcReplyContext.Suppress()` 作用域，**全仓仅需处理 4 处“主回包前同步 `await` 执行且可能向同连接发送相同 `msgFieldNumber`”的内部方法**：`GrainMpwWar.checkAndHandleAutoActionRecursively()` 与 `Grain{Mcr,Mfr,Ccr}Room._deleteRoom()`。
3. **后端纯净 `NetPacket` + `BoundedChannel` 单消费者发送泵（优雅排空 vs 强制中止）+ `ArrayPool`/两段零拷贝帧头 + `_limiterLock`**：
   - 保留 **13** 个 Grain 中全部 **20** 处预编码缓存 `NetPacket` 字段/字典，**保持为纯粹的 Protobuf 字节**（不再预留前 4 字节零值帧头，不再整包拷贝 `withRequestId`）。
   - `NetPacket` 构造时通过 `Google.Protobuf.WireFormat.GetTagFieldNumber`（校验 `WireType.LengthDelimited`）记录顶层 `msgFieldNumber`，不手写位运算；并提供 `TryExtractRequestPayload(protoSpan, out fieldNumber, out cSpan)` 直接提取上行 `fieldId` 与内层 `C` 字节切片。
   - **修复 `checkAndUpdateLimiter` 既有并发数据竞争**：为每条 `NetClientConnection` 的限流桶读写加极轻的 per-connection `lock`，杜绝并发请求同时读写同一 `double[2]` 数组。
   - 将 `NetClientConnection` 现有的 `ConcurrentQueue<byte[]> + _isSendingMsg`（在 `lock` 外清 `_isSendingMsg = false` 且不复查队列空，存在随机丢唤醒导致 RPC 超时的**既有致命竞态**）替换为 **`System.Threading.Channels.BoundedChannel`**（容量 `512` 或 `1024`，`SingleReader = true, SingleWriter = false`）单消费者发送泵；`send()` 使用非阻塞 `TryWrite`，写满即打 Warn 日志并调用 `abort()` 踢掉慢客户端/半开 TCP 连接以防 OOM。
   - **区分 `closeGracefully()` 与 `abort()`**：正常/停服关闭（如 `NetService.OnStopping()` 先 `broadcast(MsgCommonServerDisconnect)` 再关连接）调用 `closeGracefully()`——只 `TryComplete()` + `clearPendingReplies()`，由单一发送泵带短超时（如 1–2s）排空残余帧并在 `finally` 中唯一调用 `WebSocket.CloseAsync()`（消除维护通知/踢人包截断与 `SendAsync`/`CloseAsync` 并发冲突）；慢连接队列满 / 心跳超时断链调用 `abort()` 直接关 socket 打断阻塞中的 `SendAsync`。
   - **已核查 TouchSocket `3.0.26` 原生提供 `IWebSocket.SendAsync(ReadOnlyMemory<byte>, bool endOfMessage)`**：因 `.NET` `ArrayPool<byte>.Shared` 默认仅池化 **≤ 1 MB** 数组（超 1 MB 仍会落入 LOH），发送泵按阈值分流——中小包（`<= 64 KB`）使用 `ArrayPool<byte>.Shared.Rent(4 + payload.Length)` 单帧发送（1 次系统调用，`try/finally` 归还池）；超大包（`> 64 KB`）走两段零拷贝发送：`SendAsync(header4B, endOfMessage: false)` + `SendAsync(payload.AsMemory(), endOfMessage: true)`（浏览器 WebSocket 透明重组为单个 `MessageEvent`，实现真正 0 拷贝、0 LOH）。
4. **后端入口守卫（零 `MessageContainer` 分配）、`NmhPublics` $O(1)$ `switch` 分发与全量无豁免反射覆盖单测**：
   - **帧长校验与限流 $O(1)$ 读取**：要求 `span.Length >= 4`，直接 `BinaryPrimitives.ReadUInt32LittleEndian(span[..4])` 提取 `requestId`；触发全局限流 `getLimiterForAll()` 时直接回传带该 `requestId` 的 `MsgCommonError(Common_RequestTooFrequent_0001)`。
   - **前置强校验上行 `requestId > 0`（M9 开启）**：`StrictRequireRequestId = true` 时，收到 `requestId == 0` 的上行帧直接在解包 **之前**回 `MsgCommonError(NetService_OnWebSocketReceived_0000)` 拒收（M1–M8 期间为 `false` 放行过渡 `send()`）。
   - **直解外层 `fieldId` 与内层 `C` 切片（在 `OnWebSocketReceived` 同步解析，`0004` 前置拒收畸形包）**：用 `NetPacket.TryExtractRequestPayload` 提取单一顶层 `expectedFieldNumber` 与内层 `C` 切片（拒绝多字段畸形包），同步调用 `NmhPublics.tryCreateHandler(expectedFieldNumber, cSpan, ...)` 直接 `MsgXxx.Types.C.Parser.ParseFrom(cSpan)`。若未知/纯推送/缺 `C` 字段/多字段/反序列化失败，**在登记 `_pendingReplies` 之前**打 `Warning` 日志并直接回 `MsgCommonError(NetService_OnWebSocketReceived_0004)`（`requestId` 透传或 `0u`）返回——每请求省掉 1 个 292 字段 `MessageContainer` 堆分配，且彻底杜绝客户端畸形包误触发服务端 `LogError` 与 `0002` 告警。
   - **并发重复 `requestId` 与在途上限守卫（禁止回显冲突 `requestId`）**：若 `requestId > 0` 调用 `connection.tryRegisterPendingReply(requestId, expectedFieldNumber)`——若为**重复 `requestId`**，打 `Warning` 日志并**立即以 `requestId = 0` 回传** `MsgCommonError(NetService_OnWebSocketReceived_0003)`（或断开违规连接），**严禁回显原 `requestId`**（否则误杀合法在途请求）、**严禁触碰已有合法槽位**；若为**超出单连接在途上限**，打 `Warning` 日志并回 `MsgCommonError(NetService_OnWebSocketReceived_0005)`（可携带当前未登记的 `requestId`）并 `return`。
   - **`NmhPublics` $O(1)$ `switch (expectedFieldNumber)` 分发 + 全量无豁免反射覆盖单测**：将现有 280 条线性 `??` 链升级为按 `expectedFieldNumber`（使用 `MessageContainer.Msg*FieldNumber` 常量）直接解析 `C` 并返回 `Func<INetService, IClusterClient, string, Task>?`（`null` 代表未路由/缺 `C`）。因死协议 `MsgGmDeleteSpmAllScoreAndReplay`（field `487`）已在 M1 退役（`reserved 487;`），配套反射单测可**零豁免**断言 `MessageContainer.Descriptor.Fields` 中全部含 `C` 子消息的字段 100% 被覆盖。
   - **异常与漏回包兜底**：`handleWithGuardAsync` 内部执行 `RequestContext.Set(...)` 并在 `finally` 中 `RequestContext.Remove(...)`（不在 TouchSocket 接收线程上设置）；`catch`（`0001`）与 `finally`（`0002`）通过 `(this.getConnection(connectionId) is { } conn) && conn.tryConsumePendingReply(requestId)` 一次查表完成存活校验与销账；`OnWebSocketClosed` 调用 `removedConnection?.clearPendingReplies()` 实现 **$O(1)$** 断线清理。
5. **前端 `Networks_Manager.request()`、`NetProtocolMap` 对称直解、独立 `Networks_Retry.withRetry` / `requestWithRetry` 与日志修正**：
   - 使用 `ProtoGenerator` 生成的扁平 `NetRequestMap` / `NetResponseMap` 与 `encodeRequestPayload` / `decodeResponsePayload`（取代 290 项条件类型 `RequestMapping` 与 10,241 行 `MessageContainer.ts`），编译期禁止对 10 个无 `C` 的纯推送消息调用 `request()`；支持入参直接传 `C` Protobuf 实例或 `CJson`（避免大包上传 `toJson() -> fromJson()` 双重深拷贝，且零 `as any` 反射）。
   - 成功 `resolve(sData)`；所有失败（`"server_error" | "not_connected" | "disconnected" | "timeout" | "aborted"`）统一 `reject(NetworkRequestError)`（附带 `kind`、`msgName`、`requestId`、`errorCode?`、`response?`）。
   - 默认超时 `15_000 ms`（支持 `timeoutMs` 覆写，心跳用 `8_000 ms`，大包/存档可按需放宽到 `30_000–60_000 ms`），支持 `AbortSignal`，断线/销毁连接立即 fail-fast reject 全部在途请求。
   - **独立重试组合子 `src/networks/Retry.ts`（导出为 `Networks_Retry`）**：将 `abortableSleep(delayMs, signal)` + 指数退避 + Jitter 从 `ReadResource` 剥离为通用模块。回调接收 `{ attempt, isLastAttempt }`，并提供薄封装 `requestWithRetry(msgName, payload, options)` 自动在**非末次尝试**传 `suppressErrorToast: true`——既让非重试的用户操作保留 `Common_RequestTooFrequent_0000` 提示，又彻底杜绝自动重试期间连弹 4 次 Toast。**默认仅对限流错误（`Common_RequestTooFrequent_0000/0001`）退避重试 3–5 次**；**不对 `15_000 ms` 的 `timeout` 做 5 连重试**（最多 0–1 次，消除 113s 挂起与 Grain 过载雪崩；死 TCP 链路由 `TimerModel` 的 `8_000 ms` 心跳超时触发重连并 fail-fast `"disconnected"`）。
   - **迟到包零解码丢弃 + 对称直解**：`WebsocketConnection` 先读帧头前 4 字节小端 `requestId`，若 `requestId !== 0` 且在 `_pendingRequests` 中未命中，**直接丢弃该二进制帧，跳过 `decodeResponsePayload(rawBytes.subarray(4))`**；命中或 `requestId === 0` 时直接调 `decodeResponsePayload`，`Manager.ts` 按 `decoded.msgName` / `decoded.msgCode` 直接路由，无需 `instanceof MsgCommonError` / `instanceof MsgMpwCommonHandleBoot` 或 `getSchemaName()`。
   - **禁止用 `sData.toJson()` 读取 `errorCode`**，统一改用 $O(1)$ 生成 getter `getErrorCode()`；`src/Logger.ts` 新增 `checkIsLogEnabled()`，在 `WebsocketConnection.ts` 调用 `decoded.sData?.toJson()` 前加守卫，并顺手移除 `WebsocketConnection.ts:152` 日志中旧 Fleck 遗留的 `rawBytes.byteLength + 4`（改为 `rawBytes.byteLength`）。
   - **M9** 彻底删除公开 `Networks_Manager.send()` 与 `getMessageName()`。
6. **前端 Toast 策略**：
   - `server_error` 默认自动调用 `_feedbackHandler.onServerError(errorCode)`（沿用 `MsgMpwCommonHandleBoot` 与 `Common_RequestTooFrequent_0001` 豁免；`Common_RequestTooFrequent_0000` 在未重试的用户直调时仍正常提示，经 `requestWithRetry` 重试时非末次尝试自动置 `suppressErrorToast: true` 防止 4 连弹）。
   - `not_connected` 默认调用 `_feedbackHandler.onSendWhileDisconnected()`（A0014）。
   - `timeout` / `aborted` / `disconnected` 不弹 Toast。
   - 支持调用方传 `suppressErrorToast: true` 关闭；全部 **78** 处网络 `ReadResource` 的后台拉取默认传 `suppressErrorToast: true`（现有 86 处 `CachedDataAccessor` 中的其余 8 处为：1 处走 HTTP `fetchBinary` 的 `GameConfig`，以及 7 处待拆除的空 Barrier）。
7. **前端 RPC / Push 正交双通道**：
   - 按 4 字节帧头分流：收到 `requestId !== 0` 时仅查找并结算 `_pendingRequests`（绝不重复转发 Push 监听器；超时/取消后的迟到包零解码直接丢弃）。
   - 收到 `requestId === 0` 时走 Push 通道（`addListeners`），且与 `request()` 复用同一纯状态更新函数 `applyMsgXxx(data)`，杜绝双倍应用与漏同步。
8. **前端读模型单一内核升级（统一 `createReadResource` + 通用零耦合 `afterCommit` + 重试剥离 + 退役 `CachedDataAccessor`）**：
   - 将现有 `createMemoryReadResource` 与 `createLayeredReadResource` 两套平行实现合并为**唯一核心状态机 `createReadResource`**（接收可选 `local?: LayeredLocalOptions`），原两个工厂名退化为薄类型包装。
   - 单一内核内置：唯一快照表、代际 + `_clearEpoch` ABA 防护（覆盖不接受 `AbortSignal` 的 HTTP 请求如 `GameConfigResource`）、每 key 唯一 `AbortController`、强类型 `KeyType` 直传（顺手删除 `_parseCampaignMapKey` / `_parseLevelMapKey` 与 `_keyByCacheKey`）、唯一 `normalizeData -> 快照写入 + hub.notify -> afterCommit 队列 -> writeLocal` 提交链。
   - **真 single-flight 强制刷新（利用 `requestId` 解锁写后读新鲜度）**：当 `load(key, true)` 命中已在途的 `"network"` 阶段管线时，直接中止旧 `AbortController`、递增代际并重发新 `requestId`，让先前等待该 key 的 Promise 共享新请求的结果（旧响应因 `requestId` 已被移除而在解码前零成本丢弃）。
   - **React `useSyncExternalStore` 稳定性预留**：在 `ReadResource<KeyType, DataType>` 接口暴露 `readonly getCacheKey: (key: KeyType) => CacheKey`（1 行），避免将来组件内联传复合对象 key（如 `Campaigns`/`RogueLike`）时每次 render 退订重订。
   - **彻底剥离重试逻辑，外置薄 RPC 组合 helper**：`ReadResource.ts` **不 import** `Networks_Manager` 或 `Utils_ServerErrorCode`，不包含重试循环或 `abortableSleep`（走 HTTP 的 `GameConfigResource` 无需背负网络层错误码）；同时在 `ReadResource.ts` **之外**（如 `Networks_Retry`）提供一个薄工厂 helper 统一封装“限流重试 + 可选 `afterCommit` 派发”，避免在 78 处网络读模型里复制粘贴样板代码。
   - **零耦合通用 `afterCommit` 钩子（替代原 `subscribeAll` 兼容桥）**：`fetchData(key, signal, ctx)` 接收 `{ readonly afterCommit: (fn: () => void) => void }`。`ReadResource` **绝不 import** `Notifications_Dispatcher`；仅在校验 `_isPipelineCurrent` 通过、写入 `_snapshotDict` 并完成 `hub.notify` 之后按 FIFO 同步执行 `afterCommit` 队列（请求被中止/登出/被 Push 覆盖时自动丢弃，不发陈旧通知）。一次性完整兼容全部 **143 处旧 Egret `Msg*Get*` 监听（含 31 个直接读 `payload.msg` 完整 `Msg*.S` 的回调）**，避免假造 Protobuf `S` 或改动旧面板；将来退场 Egret 时全局搜索 `afterCommit` 一键清理。
   - **7** 处空 Barrier 在对应里程碑（M2/M6/M7/M8）直接拆除；**M9** 拆除旧 `{ accessor }` 过渡分支、`updateOnRequestFailed`、`registerBarrierAccessor` 以及整个 `src/auxiliaryTypes/CachedDataAccessor.ts`（并移除 `src/internal.ts` L92 导出）。
9. **取消 M0 机械重命名、省掉 27 个手写透传 `*Gateway.ts` 与 82 个纯无状态写命令冗余包装 + `internalLegacy.ts` 薄兼容壳**：
   - **取消原 M0 纯机械重命名**，且**不再手写 27 个 3 行透传的纯 `*Gateway.ts`**（避免 123 个旧面板文件 / 295 处 `*Proxy.req*` 调用经历 M0 → M2–M8 两遍返工，也省掉大量机械透传函数）。
   - **推广纯无状态写命令豁免（覆盖全仓实测 82 个纯透传命令）**：`*Model` / `*Provider` 只承接**有状态读模型（79 个 `ReadResource`）+ 会修改前端领域状态或需与 Push 复用 `applyMsg*` 的命令**；其余 **82 个纯无状态透传命令**（完全不触碰 `Model`/`Provider`/`Store`/`Storage`，仅 `if (!errorCode) dispatch(...)`，如建房/入房/踢人/加 AI、审核/开关、注册/改密、`Cm`/`Rm`/`Gm` 管理写命令）不再搬进 `Model`/`Provider` 二次包装，在 `internalLegacy.ts` 的薄壳中统一调用 10 行通用 helper `legacyRpcCommand(msgName, payload, failedNotify?)` 直调 `Networks_Manager.request`；未来 React 页面直接 `await Networks_Manager.request(msgName, payload)`（已有 `NetProtocolMap` 完整强类型）。
   - 领域层直接收敛为极简单向 DAG：**`UI / React -> *Model / *Provider`（或无状态直调）`-> Networks_Manager.request`（及 `Networks_Retry`）**，天然无循环依赖，无需挪动 17 处 `src/internal.ts` 导出顺序。
   - **既有 27 个网络 `*Proxy.ts`（17） / `*Gateway.ts`（10）精准退场方案**：
     - 先将核心非旧 UI 调用点（`AppCore.ts`、`WarSessionController.ts`、`MapPreviewActions.ts`、`BwCursorView.ts`、25 个 `actionPlanners/states/Requesting*.ts`）直接迁到 `*Model` / `*Provider`；
     - **2 个零旧 UI 调用的壳在 M2 直接删除**：`src/timer/TimerProxy.ts`、`src/gameConfigs/Gateway.ts`；
     - **其余 25 个壳（16 个 `*Proxy.ts` + 9 个网络 `*Gateway.ts`，含无状态 `GmProxy.ts`）在 M2–M8 退化为 `@deprecated` 旧 Egret 薄兼容壳并迁入 `src/internalLegacy.ts`**（保持原导出名与 `reqXxx` 签名不变；有状态命令转发 `Model`，查询类转发 `void XxxResource.load(key, true)`，82 个纯无状态命令直接调 `legacyRpcCommand`，零 `init()`、零 `_onMsg*`、零 `send()`）。**123 个旧 Egret 面板文件 0 处改动**；`tests/internal-modules.test.mjs` 静态强制核心/React 代码绝不能引用它们；未来 React 替换完对应域后连面板带旧壳整文件删除。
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
        ReactOrApp["React / AppCore\n(async/await + try/catch)"]
        LegacyPanel["Legacy Egret Panels\n(ZERO edits across 123 files)"]
        LegacyFacade["25 @deprecated Thin Facades\n(internalLegacy.ts: stateful->Model;\n82 stateless->legacyRpcCommand)"]
        Model["Domain *Model / *Provider\n(Stateful commands + Push init\n+ shared applyMsgXxx)"]
        ReadRes["Unified createReadResource Core (79)\n(local?; pure; afterCommit; getCacheKey;\nsingle-flight refresh; CDA retired M9)"]
        Retry["Networks_Retry\n(withRetry/requestWithRetry; rate-limit only;\nintermediate Toast suppressed)"]
        NM["Networks_Manager + NetProtocolMap\n+ WebsocketConnection\n(4B LE header; symmetric enc/dec;\nzero MessageContainer in prod bundle)"]
        ReactOrApp --> Model
        ReactOrApp -.->|"stateless RPC"| NM
        LegacyPanel -->|"reqXxx()\n(unchanged call sites)"| LegacyFacade
        LegacyFacade -->|"stateful / load(key,true)"| Model
        LegacyFacade -.->|"82 stateless\nlegacyRpcCommand"| NM
        Model --> ReadRes
        ReadRes --> Retry
        Model --> Retry
        Retry -->|"request(msgName, c, opts)"| NM
        NM -->|"onPush (header == 0)"| Model
    end

    subgraph Server["TinyWarsGameServerCs (.NET 10 + Orleans 9)"]
        direction TB
        WS["NetService.OnWebSocketReceived\n(1. 4B O(1) + limiter\n2. reqId==0 reject (M9: 0000)\n3. direct C slice + 0004 guard\n4. dup->0003 / cap->0005\n5. RequestContext.Set in async)"]
        NMH["NmhPublics\n(O(1) switch parse C directly\n+ 100% reflection coverage test)"]
        Grains["Existing 280 Nmh / 37 Grains /\n34 War Executors\n(ZERO signature changes;\nonly 4 Suppress/push sites)"]
        Send["INetService.send / broadcast / push\n(4-cond match: RequestContext +\nConnId + ExpectedField ONLY +\ntryConsume + RequestContext.Remove)"]
        Pump["NetClientConnection\n(_pendingReplies O(1)+cap; _limiterLock;\nBoundedChannel closeGracefully/abort;\n<=64KB ArrayPool / >64KB 2-frag 0-copy)"]
        Cache[("13 Grains / 20 Pure Protobuf\nNetPacket Caches\n(zero prefix, zero full copy)")]
        WS --> NMH --> Grains --> Send --> Pump
        Cache --> Send
    end

    NM <-->|"WebSocket binary frame\n[4B LE uint32 requestId][MessageContainer]"| WS
    Pump -->|"Matched conn: 4B head=requestId\nOther conns / push: 4B head=0"| NM
```

---

## 3. 传输帧头、Proto、Codegen 与错误码详细规范

### 3.1 WebSocket 4 字节二进制帧协议规范
所有 WebSocket 二进制消息（上行与下行）统一采用如下固定帧格式：

| 字节偏移 | 长度 | 编码 | 含义 |
| :---: | :---: | :--- | :--- |
| `0..3` | 4 字节 | `uint32` Little-Endian | `requestId`：`0` = 服务端主动 Push（及 M1–M8 过渡期前端 `send()`）；`1..0xFFFFFFFF` = 客户端 RPC 请求及对应响应 |
| `4..N-1` | `N - 4` 字节 | Protobuf 二进制 | 原始 `CommonProto.NetMessage.MessageContainer` 编码字节 |

- **帧长守卫**：服务端或客户端收到长度 `< 4` 字节的二进制帧直接丢弃（可记 Debug/Warn 日志，不抛异常）。
- **与 Proto 完全解耦**：`MessageContainer` 不含 `requestId` 字段。
- **抓包调试提示**：用 `protoc --decode` 解码原始 WebSocket 二进制帧时，先跳过前 4 字节即可还原标准 `MessageContainer` protobuf。
- **过渡期兼容**：M1 一次性切换前后端帧头格式；旧 `Networks_Manager.send()` 写 4 字节 `0` 头，服务端 `StrictRequireRequestId = false`（M1–M8）放行 `requestId == 0` 上行帧，M9 切换为 `true` 并在解包之前拒收。

### 3.2 `CommonProto.proto` 与 `ProtoGenerator/index.ts` 改动（M1 执行）
文件：`../TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`（edition `2024`，**禁止整文件读取**，仅编辑目标行段；若涉及 `reserved`，仅允许数字声明）。

1. **`NetMessage.MessageContainer`（约 L4009）**：**不新增 `requestId` 字段**（仅在下文第 3 项中将无后端 handler 的死字段 `487` 改为 `reserved 487;`）。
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
   - 在 `MessageContainer` 中将字段 `487` 替换为 `reserved 487;`（edition `2024` 仅允许数字 `reserved`），并删除 `message MsgGmDeleteSpmAllScoreAndReplay { ... }` 定义；
   - 同步清理后端 `NetRequestLimiter.cs` 中对应的 `NrlGmDeleteSpmAllScoreAndReplay` 死代码，以及前端 `src/users/views/UserGameManagementPanel.ts` 的无效按钮 `_btnDeleteAllSpmRank`（L74），让 M1 的反射覆盖测试实现 100% 零豁免。
4. **扩展 `../TinyWarsExternals/utils/ProtoGenerator/index.ts`（紧邻 `generateFilesForNetMessageCodes()`）**：
   - **新增 `generateFilesForNetProtocolMap()`**：读取 `./protoDist/CommonProto.json` 中 `NetMessage.MessageContainer.fields` 与各子消息的 `c` / `s` 字段 ID（全仓消息实测均为 `c = 1, s = 2`，生成器仍从 JSON 动态读取确保健壮），输出 `../../../TinyWarsClientInVite/src/networks/NetProtocolMap.ts`（导入 `protobufjs/minimal.js`、`../proto/schema/$runtime.ts` 与各消息 `C.ts`/`S.ts`，**零 `../internal.ts` 导入**；在 `src/internal.ts` 中导出为 `Networks_NetProtocolMap`，位于 `Networks_Manager` 之前）：
     ```ts
     import protobuf from "protobufjs/minimal.js";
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
             readonly sData   : NetResponseMap[K] | null;
         };
     }[keyof NetResponseMap];

     type RequestCodecEntry = {
         readonly fieldId  : number;
         readonly cFieldId : number;
         readonly fromJson : (json: never) => ProtoSchemaBase;
     };
     type ResponseCodecEntry = {
         readonly msgName  : keyof NetResponseMap;
         readonly sFieldId : number;
         readonly decode   : (reader: protobuf.Reader, length?: number) => ProtoSchemaBase;
     };
     const REQUEST_CODEC_MAP: { [K in keyof NetRequestMap]: RequestCodecEntry } = {
         MsgUserLogin : { fieldId : 21, cFieldId : 1, fromJson : C$MsgUserLogin.fromJson as (json: never) => ProtoSchemaBase },
         // ...
     };
     const RESPONSE_CODEC_MAP: Record<number, ResponseCodecEntry> = {
         21 : { msgName : "MsgUserLogin", sFieldId : 2, decode : S$MsgUserLogin.decode },
         // ...
     };

     export function encodeRequestPayload<K extends keyof NetRequestMap>(
         msgName : K,
         payload : NetRequestMap[K],
     ): Uint8Array {
         const entry    = REQUEST_CODEC_MAP[msgName];
         const cMessage = payload instanceof ProtoSchemaBase ? payload : entry.fromJson(payload as never);
         const writer   = protobuf.Writer.create();
         writer.uint32(((entry.fieldId << 3) | 2) >>> 0).fork();
         cMessage.toWriter(writer.uint32(((entry.cFieldId << 3) | 2) >>> 0).fork()).ldelim();
         writer.ldelim();
         return writer.finish();
     }

     export function decodeResponsePayload(bytes: Uint8Array): DecodedNetResponse | null {
         const reader = protobuf.Reader.create(bytes);
         if (reader.pos >= reader.len) {
             return null;
         }
         const outerTag = reader.uint32();
         if ((outerTag & 7) !== 2) {
             return null;
         }
         const fieldId = outerTag >>> 3;
         const entry   = RESPONSE_CODEC_MAP[fieldId];
         if (entry == null) {
             return null;
         }
         const outerEnd = reader.uint32() + reader.pos;
         let sData: ProtoSchemaBase | null = null;
         while (reader.pos < outerEnd) {
             const innerTag = reader.uint32();
             if (((innerTag >>> 3) === entry.sFieldId) && ((innerTag & 7) === 2)) {
                 sData = entry.decode(reader, reader.uint32());
             } else {
                 reader.skipType(innerTag & 7);
             }
         }
         return {
             msgCode : fieldId,
             msgName : entry.msgName,
             sData   : sData,
         } as DecodedNetResponse;
     }
     ```
     - **对称收益**：发包与收包均彻底绕开 `MessageContainer`，消除 290 项条件类型带来的 `tsc` 编译开销、消除运行时 `as any` 反射、跳过每次收发 `new MessageContainer()` 的 292 字段初始化与中间 `Msg*` 壳对象分配，并使 Vite 生产构建自动 **tree-shake 掉整份 10,241 行 `MessageContainer.ts` 与 292 个 `Msg*.ts` 壳文件**。
     - **取消原 `ViteClientSchemaGenerator` 修改**：无需再往 `MessageContainer` 塞 `_activeMessageData`。
     - **生成路径提示**：`NetProtocolMap.ts` 位于 `src/networks/` 下，而现有 `src/proto/schema/` 内部使用 `.js` 相对导入；`NetProtocolMap.ts` 引用 `src/proto/schema/**/*.ts` 时应与项目源码一致使用 `.ts` 后缀（M1 编译时以 `npm run check` 与 `node --experimental-vm-modules` 实测为准）。
5. **重编与发布核对**：
   - 先在 `../TinyWarsExternals/utils/ProtoGenerator/` 将修改后的 `index.ts` 编译为 `index.js`（例如使用本地或客户端的 `tsc -p tsconfig.json`；执行前确认 `index.js` 已更新）；
   - 再在 `../TinyWarsExternals/utils/ProtoGenerator/` 执行 `& $env:ComSpec /c publish.bat`；
   - `publish.bat` 中间步骤失败仍可能退出码 `0`，必须人工核对完整日志与生成文件 diff（确认 `MsgUserGetPublicInfoArray/S` 新增字段 `3`、`reserved 487;` 生效且 `MsgGmDeleteSpmAllScoreAndReplay` 已移除、`NetProtocolMap.ts` 同时含 `encodeRequestPayload` 与 `decodeResponsePayload` 且剔除了 10 个纯推送消息，且 `MessageCodes.ts`、`MessageContainer.ts`、`MessageContainerAccessor.cs` 无任何 `requestId` 字段）。被 `.gitignore` 忽略的 `protoDist/CommonProto.json` 若有历史产物，会在运行 `publish.bat` 时被覆盖。

### 3.3 `ErrorCodeGenerator` 新增错误码
文件：`../TinyWarsExternals/utils/ErrorCodeGenerator/src/SrcServerErrorCode.ts`（**追加到文件末尾**，避免既有枚举整数漂移），然后运行 `../TinyWarsExternals/utils/ErrorCodeGenerator/` 下的 `& $env:ComSpec /c publish.bat`：
```ts
    NetService_OnWebSocketReceived_0000, // 客户端上行 requestId 为 0 / 缺失（M9 强校验拒收）
    NetService_OnWebSocketReceived_0001, // handler 执行期发生未捕获异常兜底
    NetService_OnWebSocketReceived_0002, // handler 正常结束但未发送带对应 requestId 的回包兜底
    NetService_OnWebSocketReceived_0003, // 同一连接存在并发重复的在途 requestId，以 requestId = 0 拒收（或断连）而不干扰既有合法请求
    NetService_OnWebSocketReceived_0004, // 畸形包/多字段/无 C 纯推送/缺 C 字段/反序列化失败，前置拒收且不登记 _pendingReplies
    NetService_OnWebSocketReceived_0005, // 单连接在途并发 RPC 数量达到上限（MaxPendingReplies）
```

---

## 4. 后端架构与实现规范（`TinyWarsGameServerCs`，M1 一次性闭环）

> 采用 `Orleans.Runtime.RequestContext` + 仅校验 `ExpectedFieldNumber` + 连接级原子销账后，全仓 **280 个 `Nmh`、226 个 `IGrain*` 方法、34 个战局操作执行器与 822 处 `send()` 调用签名全部保持零修改**；后端在 **M1** 一次性闭环（仅留 M9 的 `StrictRequireRequestId = true` 一行切换）。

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
    [property: Id(2)] int    ExpectedFieldNumber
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
- **使用原则**：仅在「主回包之前同步 `await` 执行、且可能向同一 `connectionId` 发送**相同 `msgFieldNumber`**」的极少数内部方法使用 `using (RpcReplyContext.Suppress())` 或 `INetService.push(...)`（全仓实测仅 4 处，见 4.6）。跨消息附带推送与主回包之后执行的推送均由 `ExpectedFieldNumber` + 一次性销账自动降级为 `requestId = 0`，**严禁**到处堆叠 `Suppress()`。

### 4.2 纯净 `NetPacket`、`WireFormat` 字段号读取与上行 `C` 切片直解
修改 `Twgs.Common/src/Net/NetPacket.cs`：
```csharp
using Google.Protobuf;
using Twgs.Common.Proto;
using MessageContainer = CommonProto.NetMessage.Types.MessageContainer;

namespace Twgs.Common.Net;

public readonly struct NetPacket {
    public readonly byte[] bytes;          // 纯粹 MessageContainer Protobuf 字节（无 4B 帧头）
    public readonly int    msgFieldNumber; // 顶层首个 LengthDelimited field number（0 表示空包/无效）

    public NetPacket(byte[] protoBytes) {
        this.bytes          = protoBytes;
        this.msgFieldNumber = TryReadFirstFieldNumber(protoBytes, out var fieldNumber)
            ? fieldNumber
            : 0;
    }

    public NetPacket(MessageContainer msg) : this(msg.encode()) { }

    public static bool TryReadFirstFieldNumber(ReadOnlySpan<byte> protoBytes, out int fieldNumber) {
        fieldNumber = 0;
        if (protoBytes.IsEmpty) {
            return false;
        }

        if (!TryReadVarint32(protoBytes, out var tag, out _)
            || (WireFormat.GetTagWireType(tag) != WireFormat.WireType.LengthDelimited)
        ) {
            return false;
        }
        fieldNumber = WireFormat.GetTagFieldNumber(tag);
        return fieldNumber > 0;
    }

    /// <summary>
    /// 直接从上行 MessageContainer 字节中提取单一顶层消息 fieldNumber 与内层 C（field 1）字节切片；
    /// 拒绝多字段、截断或缺失 C 字段的畸形包，避免每请求分配 292 字段的 MessageContainer。
    /// </summary>
    public static bool TryExtractRequestPayload(
        ReadOnlySpan<byte>     protoBytes,
        out int                fieldNumber,
        out ReadOnlySpan<byte> cBytes
    ) {
        fieldNumber = 0;
        cBytes      = default;
        if (protoBytes.IsEmpty) {
            return false;
        }

        if (!TryReadLengthDelimitedField(protoBytes, out var outerTag, out var outerPayload, out var outerConsumed)
            || (outerConsumed != protoBytes.Length) // 严格拒绝多字段畸形包
        ) {
            return false;
        }
        fieldNumber = WireFormat.GetTagFieldNumber(outerTag);
        if (fieldNumber <= 0) {
            return false;
        }

        var foundC = false;
        var pos    = 0;
        while (pos < outerPayload.Length) {
            if (!TryReadVarint32(outerPayload[pos..], out var innerTag, out var tagLen)) {
                return false;
            }
            if ((WireFormat.GetTagFieldNumber(innerTag) == 1)
                && (WireFormat.GetTagWireType(innerTag) == WireFormat.WireType.LengthDelimited)
            ) {
                if (!TryReadLengthDelimitedField(outerPayload[pos..], out _, out cBytes, out var consumed)) {
                    return false;
                }
                foundC = true;
                pos   += consumed;
            } else {
                // 使用 CodedInputStream 跳过非 C 字段或直接拒绝未知顶层字段
                pos += tagLen;
                if (!TrySkipField(outerPayload, ref pos, WireFormat.GetTagWireType(innerTag))) {
                    return false;
                }
            }
        }
        return foundC;
    }

    // TryReadVarint32 / TryReadLengthDelimitedField / TrySkipField 按 Protobuf wire spec 实现
}
```
- **收益**：
  - 彻底保持 `NetPacket.bytes` 为纯 Protobuf 字节，无裸包/带头包混用隐患，也无需在 `NetPacket` 层做整包拷贝；使用 `WireFormat.GetTagWireType` / `WireFormat.GetTagFieldNumber` 校验顶层消息确为 `LengthDelimited`。
  - `TryExtractRequestPayload` 让入口直接把内层 `C` 切片交给 `NmhPublics` 按 `fieldNumber` 解析，每请求零 `MessageContainer` 堆分配，并天然拦截多字段与缺 `C` 畸形包。
  - `_sendToConnection` 不再引用 `MsgCommonErrorFieldNumber` 做隐式匹配。

### 4.3 `NetClientConnection`：连接级 `_pendingReplies`（含上限）、`_limiterLock`、`BoundedChannel`（优雅排空 vs 强制中止）与 `ArrayPool`/两段零拷贝
修改 `Twgs.Common/src/Net/INetClientConnection.cs` 与 `Twgs.MainServer/src/Net/NetClientConnection.cs`：
- **修复既有致命竞态**：现有 `checkAndSend()` 在 `while (TryDequeue)` 退出后、于 **`lock` 之外**执行 `this._isSendingMsg = false`。并发线程恰好在此间隙 `Enqueue` 并看到 `_isSendingMsg == true` 返回时，该回包会永久滞留直到下次发包（如 10s 心跳）才被捎带发送——上线 RPC 超时后会演变为随机超时 Bug。
- **修复 `checkAndUpdateLimiter` 既有并发数据竞争**：现有 `NetClientConnection.cs:146-160` 无锁读写同一 `double[2]` 数组；因 `OnWebSocketReceived` 并发派发 `_ = handleWithGuardAsync(...)`，单连接并发发多条同类型请求时会触发数据竞争。为每条连接增加轻量 `private readonly Lock _limiterLock = new();`（或 `object`）包裹限流读写即可根治。
- **连接级在途回包表 `_pendingReplies`（$O(1)$ 清理 + 在途并发上限）**：
  - 在 `NetClientConnection` 持有 `private readonly ConcurrentDictionary<uint, int> _pendingReplies = new();`（值为 `expectedFieldNumber`）与 `private int _pendingReplyCount;`（`Interlocked` 精准计数，防止 `ConcurrentDictionary.Count` 遍历开销），并设置 `private const int MaxPendingReplies = 64;`（或 `128`，按压测峰值调整）。
  - 在 `INetClientConnection` 暴露：
    ```csharp
    public enum RegisterPendingReplyResult {
        Success,
        DuplicateRequestId,
        TooManyInFlight,
    }
    public RegisterPendingReplyResult tryRegisterPendingReply(uint requestId, int expectedFieldNumber);
    public bool tryConsumePendingReply(uint requestId);
    public void clearPendingReplies();
    ```
  - 断线或关闭时调用 `clearPendingReplies()`，清理复杂度降为 **$O(1)$**（随连接实例直接回收）。
- **`BoundedChannel` 单消费者发送泵（区分 `closeGracefully()` 与 `abort()`）**：
  - `INetClientConnection` 保留 `send(NetPacket netPacket)`（内部发 `requestId = 0`），新增 `send(uint requestId, NetPacket netPacket)`、`closeGracefully()` 与 `abort()`（`close()` 可委托 `abort()` 或 `closeGracefully()`，按调用点语义明确区分）。
  - 使用有界通道取代 `ConcurrentQueue<byte[]> + _isSendingMsg`：
    ```csharp
    private const int LargePacketThresholdBytes = 64 * 1024; // 64 KB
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
  - **优雅关闭 vs 强制中止**：
    - `closeGracefully()`（用于 `NetService.OnStopping()` 停服 `broadcast(MsgCommonServerDisconnect)` 之后、踢人通知等需送达末帧的场景）：仅执行 `this._sendChannel.Writer.TryComplete()` 与 `this.clearPendingReplies()`；由发送泵**排空队列残余帧**（可配 1–2s `CancellationTokenSource` 超时保护），并在发送泵的 `finally` 中唯一负责调用 `WebSocket.CloseAsync()`——避免维护通知被截断及 `SendAsync`/`CloseAsync` 并发冲突。
    - `abort()`（用于慢连接队列满、心跳超时断链）：直接 `TryComplete()` + `clearPendingReplies()` + `Cancel()` 发送超时 CTS + 立即调用 `WebSocket.CloseAsync()` 打断阻塞中的 `SendAsync`。
- **TouchSocket `3.0.26` API 核验与 `ArrayPool` 1 MB 上限规避**：
  - 已核验本机 NuGet `TouchSocket.Http 3.0.26`：`IWebSocket.SendAsync(ReadOnlyMemory<byte>, bool endOfMessage)` 原生可用，无需额外适配。
  - `.NET` `ArrayPool<byte>.Shared` **默认仅池化 ≤ 1 MB（`1_048_576` 字节）的数组**，大于 1 MB 的 `MapRawData` / `ReplayData` / `RankList` 每次 `Rent` 仍会分配 LOH 并在 `Return` 时丢弃。因此发送泵按 `64 KB` 阈值分流：
    ```csharp
    var payload = item.Packet.bytes;
    if (payload.Length <= LargePacketThresholdBytes) {
        var totalLen = 4 + payload.Length;
        var rented   = ArrayPool<byte>.Shared.Rent(totalLen);
        try {
            BinaryPrimitives.WriteUInt32LittleEndian(rented.AsSpan(0, 4), item.RequestId);
            Buffer.BlockCopy(payload, 0, rented, 4, payload.Length);
            await connection.WebSocket.SendAsync(rented.AsMemory(0, totalLen), endOfMessage: true);
        } finally {
            ArrayPool<byte>.Shared.Return(rented);
        }
    } else {
        // 大包两段零拷贝：浏览器 WebSocket 会透明重组为单个 MessageEvent，真正 0 拷贝、0 LOH
        BinaryPrimitives.WriteUInt32LittleEndian(headerBuf.AsSpan(0, 4), item.RequestId);
        await connection.WebSocket.SendAsync(headerBuf.AsMemory(0, 4), endOfMessage: false);
        await connection.WebSocket.SendAsync(payload.AsMemory(), endOfMessage: true);
    }
    ```
    （`headerBuf` 为发送泵单消费者私有的复用的 `byte[4]`，无分配且线程安全。）

### 4.4 `INetService` / `NetService` 匹配规则（消费即清 `RequestContext`）与显式 `push` 重载
修改 `Twgs.Common/src/Net/INetService.cs` 与 `Twgs.MainServer/src/Net/NetService.cs`：
- **所有既有 `send(...)` 与 `broadcast(...)` 方法签名 100% 保留不变**，内部统一经由 `_sendToConnection(connectionId, msg)` 自动完成匹配打标。
- **不再在 `NetService` 维护全局 `_pendingReplies`**（已下沉到 `NetClientConnection`）。
- **停服顺序保护**：`OnStopping()` 在 `broadcast(MsgCommonServerDisconnect)` 之后改为调用每个连接的 `closeGracefully()`（并可选短时等待排空），确保停服维护包不被 `CloseAsync()` 截断。
- **新增显式纯推送重载 `push(...)`**（无视 `RequestContext`，恒以 `requestId = 0` 入队）：
  ```csharp
  public void push(in ConnectionIdType connectionId, NetPacket msg);
  public void push(int userId, NetPacket msg);
  public void push(in IEnumerable<int> userIdArray, NetPacket msg);
  public void pushBroadcast(NetPacket msg, bool usersOnly);
  ```
- **核心匹配辅助方法 `_sendToConnection(ConnectionIdType connectionId, NetPacket msg)`**：
  ```csharp
  private void _sendToConnection(ConnectionIdType connectionId, NetPacket msg) {
      var connection = this.getConnection(connectionId);
      if (connection is null) {
          return;
      }

      if ((RpcReplyContext.getCurrent() is { RequestId: > 0 } ctx)
          && (ctx.ConnectionId == connectionId)
          && (msg.msgFieldNumber == ctx.ExpectedFieldNumber)
          && connection.tryConsumePendingReply(ctx.RequestId)
      ) {
          // 消费即清除，防止主回包后紧跟的 104 处 fire-and-forget（及 Bot.cs Task.Run）继续携带并复制过期上下文
          RequestContext.Remove(RpcReplyContext.Key);
          connection.send(ctx.RequestId, msg);
          return;
      }

      connection.send(0u, msg);
  }
  ```
  - 说明：
    - **严格只认 `ctx.ExpectedFieldNumber`，移除 `MsgCommonError` 隐式放行**：全仓实测 280 个 `Nmh` 与 37 个 Grain **0 处**业务代码发送 `MsgCommonError`，只有 `NetService` 入口层（限流、`0000`/`0001`/`0002`/`0003`/`0004`/`0005`）会显式调用 `connection.send(requestId/0u, ...)`。移除隐式放行既零成本又堵死了 fire-and-forget 意外劫持 RPC 回包槽位的口子。
    - **为何无需任何调用点改动即可防串包**：在迷雾战局 `Common.postProcessMpwWarOperation`、`Grain{Mrr,Mmr,Atr}Room` 隐藏 CO、同账号多标签页同步以及 `foreach (userId)` 循环中，只有 `ctx.ConnectionId == connectionId`（发起请求的那一条连接）且消息号严格匹配时才打标、销账并清除 `RequestContext`；其他玩家、同账号其他标签页以及被消费后的二次发包均严格发 `requestId = 0` 原包。
    - **错包天然暴露**：例如 `NmhAtSetBootTimer.cs:64` 若错回 `MsgAtSetName`，因 `msgFieldNumber != ExpectedFieldNumber` 不会被销账，会在 `finally` 当场打 `Error` 日志并兜底回 `0002`（我们在 M1 直接修复该 Bug）。
    - **插件 DI 结构**：`WebSocketReceivedPlugin` / `WebSocketClosedPlugin` 为 `NetService` 私有嵌套类，当前 TouchSocket 容器仅注册了 `INetService`。施工时需在 `setupWebSocketService()` 中同步 `a.RegisterSingleton<NetService>(this);`，以便接收插件直接调用 `handleWithGuardAsync`。

### 4.5 `NetService.OnWebSocketReceived` 入口守卫（零 `MessageContainer` 分配）与 `NmhPublics` $O(1)$ `switch` 分发
1. 仅处理 `WSDataType.Binary` 且 `e.DataFrame.FIN` 的帧，更新 `connection.setLastActivityTimestamp(...)`。
2. **帧长校验与 $O(1)$ 提取 `requestId`**：
   - `var span = e.DataFrame.PayloadData.Span;`
   - 若 `span.Length < 4`，直接 `return`。
   - `var requestId = BinaryPrimitives.ReadUInt32LittleEndian(span[..4]);`
   - `var protoSpan = span[4..];`
3. **全局限流**（已受 `_limiterLock` 保护）：若 `!connection.checkAndUpdateLimiter(NetRequestLimiter.getLimiterForAll())`：
   - 构造 `MsgCommonError(Common_RequestTooFrequent_0001)`，直接 `connection.send(requestId, response.createNetPacket())` 并 `return`。
4. **前置上行 `requestId > 0` 校验（位于解包之前）**：
   - 若 `StrictRequireRequestId && requestId == 0`：调用 `connection.send(0u, makeCommonError(NetService_OnWebSocketReceived_0000))` 并 `return`（**M1–M8 为 `false`，M9 改为 `true`**）。
5. **同步直解外层 `fieldId` 与内层 `C` 切片（在登记 `_pendingReplies` 之前拦截畸形包）**：
   - 校验 `NetPacket.TryExtractRequestPayload(protoSpan, out var expectedFieldNumber, out var cSpan)`；失败则打 `Warning` 日志，回传 `connection.send(requestId, createCommonErrorPacket(ServerErrorCode.NetService_OnWebSocketReceived_0004))` 并 `return`。
   - 同步调用 `NmhPublics.tryCreateHandler(expectedFieldNumber, cSpan)`：内部按 `expectedFieldNumber` 执行 $O(1)$ `switch` 并直接 `MsgXxx.Types.C.Parser.ParseFrom(cSpan)`，返回可执行闭包 `Func<INetService, IClusterClient, string, Task>?`（`cSpan` 必须在同步返回前完成解析，绝不跨 `await` 捕获 `ReadOnlySpan<byte>`）。若返回 `null`（纯推送/未知字段）或解析抛错，打 `Warning` 日志，回传 `connection.send(requestId, createCommonErrorPacket(ServerErrorCode.NetService_OnWebSocketReceived_0004))` 并 `return`——**绝不登记 `_pendingReplies`，绝不误触发服务端 `LogError` 与 `0002`**。
6. **并发重复 `requestId` 与在途上限守卫（禁止回显冲突 `requestId`，保护合法在途请求）**：
   - 若 `requestId > 0`：
     - `var regResult = connection.tryRegisterPendingReply(requestId, expectedFieldNumber);`
     - 若为 `DuplicateRequestId`：打 `Warning` 日志，**立即以 `requestId = 0` 回传** `connection.send(0u, makeCommonError(NetService_OnWebSocketReceived_0003))`（或直接 `connection.abort()`）并 `return`——**绝不回显原 `requestId`**（否则会误杀客户端上合法的在途请求），**绝不进入 `handleWithGuardAsync`，绝不触碰已有合法槽位**。
     - 若为 `TooManyInFlight`：打 `Warning` 日志，回传 `connection.send(requestId, makeCommonError(NetService_OnWebSocketReceived_0005))` 并 `return`。
7. **异步托管执行（在 async 方法内部设置 `RequestContext`）**：
   ```csharp
   private async Task handleWithGuardAsync(
       ConnectionIdType                              connectionId,
       uint                                          requestId,
       int                                           expectedFieldNumber,
       Func<INetService, IClusterClient, string, Task> invokeHandler
   ) {
       if (requestId > 0) {
           RequestContext.Set(RpcReplyContext.Key, new RpcReplyContext(connectionId, requestId, expectedFieldNumber));
       } else {
           RequestContext.Remove(RpcReplyContext.Key);
       }

       try {
           await invokeHandler(this, this._OrleansClusterClient, connectionId);
       } catch (Exception ex) {
           this._Logger.LogError(ex, "Unhandled exception while handling request {RequestId} (field {ExpectedField}) on {ConnectionId}", requestId, expectedFieldNumber, connectionId);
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
               this._Logger.LogError("Missing reply for request {RequestId} (field {ExpectedField}) on {ConnectionId}", requestId, expectedFieldNumber, connectionId);
               conn.send(requestId, createCommonErrorPacket(ServerErrorCode.NetService_OnWebSocketReceived_0002));
           }
       }
   }
   ```
   - `OnWebSocketClosed` 在 `removeConnection(connectionId)` 返回后直接调用 `removedConnection?.clearPendingReplies()`，**$O(1)$ 清理**无残留。
8. **`NmhPublics.tryCreateHandler` 升级为 $O(1)$ `switch (expectedFieldNumber)` + 全量无豁免反射覆盖单测**：
   - 将现有 280 条按字母序线性匹配的 `??` 链重构为：
     ```csharp
     public static Func<INetService, IClusterClient, ConnectionIdType, Task>? tryCreateHandler(
         int                expectedFieldNumber,
         ReadOnlySpan<byte> cBytes
     ) => expectedFieldNumber switch {
         MessageContainer.MsgAtCreateTourneyFieldNumber => Parse(MsgAtCreateTourney.Types.C.Parser, cBytes, static (c, ns, cc, id) => c.handle(ns, cc, id)),
         // ... 其余 279 个 case，全部使用 MessageContainer.Msg*FieldNumber 常量 ...
         _ => null,
     };

     private static Func<INetService, IClusterClient, ConnectionIdType, Task> Parse<T>(
         MessageParser<T>                                parser,
         ReadOnlySpan<byte>                              cBytes,
         Func<T, INetService, IClusterClient, string, Task> handler
     ) where T : IMessage<T> {
         var parsed = parser.ParseFrom(cBytes);
         return (ns, cc, id) => handler(parsed, ns, cc, id);
     }
     ```
   - **三重收益**：消除 280 步线性判空开销；每请求零 292 字段 `MessageContainer` 堆分配；杜绝攻击者构造多字段/缺 `C` 畸形包导致误触发 `0002`。
   - **全量无豁免反射防漏单测（~15 行）**：因无后端 handler 的死协议 `MsgGmDeleteSpmAllScoreAndReplay`（field `487`）已在 M1 退役（`reserved 487;`），M1 测试遍历 `MessageContainer.Descriptor.Fields.InDeclarationOrder()`，筛选出全部含 `C` 字段的消息，断言 `NmhPublics.tryCreateHandler(field.FieldNumber, ReadOnlySpan<byte>.Empty)` 均返回非 `null`（**0 豁免项**），防止日后新增协议漏加 `switch` 分支。

### 4.6 后端精准改动清单（仅 4 处 `Suppress`/`push` + 6 处既有 Bug + 退役 487 + 20 处缓存保留核对）

1. **全仓仅 4 处同消息重入隔离点（M1 完成）**：
   - `Twgs.Grains.Common/src/Wars/GrainMpwWar.cs`：`checkAndHandleAutoActionRecursively()`（L1157）方法体使用 `using (RpcReplyContext.Suppress())`（防止 `exeMpwExecuteWarOperation` 在执行真人操作前先执行自动操作，把自动操作的 `MsgMpwExecuteWarOperation` 误打标为真人请求的 `requestId`）。
   - `Twgs.Grains.Common/src/Rooms/GrainMcrRoom.cs`（L977）、`GrainCcrRoom.cs`（L978）、`GrainMfrRoom.cs`：`_deleteRoom()` 内发送 `Msg*GetRoomStaticInfo` 改为调用 `this._netService.push(...)`（防止 `exeGetRoomStaticInfo` 在 `_checkAndInit` 发现房间过期时触发删房把删房空通知误打标）。
   - *已核查排除*：`GrainAtrRoom._deleteRoom`（L318）、`GrainMmrRoom._deleteRoom`（L334）、`GrainMrrRoom._deleteRoom`（L334）均不发网络包，无需处理。
   - *自动隔离说明*：`GrainUser` 登录附带 9 推、8 处 `MsgChatUpdateReadProgress`、12 处 `GrainAutoTourney*` 内部 `exeAtGet*`、2 处战役/肉鸽时间戳、`NmhMeSubmitNormalMap -> Chat`、`exeDeletePlayer` 被踢通知、`exe*SetBannedCoIdArray` 附带 `GetRoomPublicInfo`、`create*AndBroadcast` 附带 `BroadcastGameStart` 均因消息号不同或连接不同或主回包已销账而**自动走 `requestId = 0`，无需任何改动**。

2. **6 处既有后端 Bug 必修清单（M1 一并修复）**：
   1. **`NmhUserGetPublicInfoArray` 直返数组改造**：移除原有“先回空 ACK 再 fire-and-forget 推 N 个 `MsgUserGetPublicInfo.S`”模式。在 `IGrainUser` 新增 `Task<byte[]?> getEncodedUserPublicInfo()`；**注意** `GrainUser._encodedMsgUserGetPublicInfo`（L1607–L1634）缓存的是外层 `MessageContainer` 的 `NetPacket` 而非裸 `UserPublicInfo` 字节，因此须抽取共用 `_generateUserPublicInfo()` 辅助方法，或单独维护 `byte[]? _encodedUserPublicInfo` 并在现有全部 **14** 处 `_encodedMsgUserGetPublicInfo = null` 同步置空。`NmhUserGetPublicInfoArray` 并发拉取存在用户的 `UserPublicInfo` 填入 `responseData.UserPublicInfoArray` 后单次返回。
   2. **`GrainChatMapReview.exeChatAddMessage`（L64–L79）**：地图委员会成员（`requesterUserId != toTarget`）发言时，目前对发起者的发包在未 await 的 `_ = Task.WhenAll(taskList)` 异步任务中，必触发 `Missing reply (0002)`。必须将对发起者的 `this._netService.send(requesterUserId, encodedResponse)` 提到同步路径，并在异步委员广播循环中排除 `requesterUserId`。
   3. **`NmhGmUpdateReplayInfo`（L53–L64）**：目前在 `for` 循环中每命中一条发一次 `MsgGmUpdateReplayInfo.S`（0 条命中触发 `0002`，多条命中后续包被客户端丢弃且易超 15s）。改为校验通过并置 `isGenerating = true` 后**立即回单次 ACK**，再在后台任务执行循环并用 `try/finally` 重置 `isGenerating = false`。
   4. **`GrainMpwWar.exeMpwExecuteWarOperation`（L843–L853）与 `Executor.sendResponseForError`（L168–L181）**：移除 `Executor.executeAndRespond` 已回错返回 `null` 后的第二次重复 `MsgMpwExecuteWarOperation` 错误包发送，并在 `Executor.sendResponseForError` 中补充设置 `responseData.WarId = war.getWarId()` 保持错误包字段一致。
   5. **`NmhAtSetBootTimer.cs:64` 拼写 Bug**：错误回包目前误构造成 `response.MsgAtSetName`，应改为 `response.MsgAtSetBootTimer`。
   6. **`Grain{Mcr,Ccr,Mfr}Room.exeGetRoomPlayerInfo` 失效房间双包冲突**（`GrainMcrRoom.cs:366-376`、`GrainCcrRoom.cs:366-375`、`GrainMfrRoom.cs`）：目前在 `roomInfo is null` 时连发两包同名 `Msg*GetRoomPlayerInfo`（先发带 `ErrorCode` 错误包消费 `requestId` → 前端 `ReadResource` 置 `status: "error"`，紧接着发 `ErrorCode = 0, RoomPlayerInfo = null` 走 Push → 0.1ms 后把快照覆写成 `status: "ready", data: null`）。统一改为单包响应（参照 `NmhUserGetPublicInfo` 对不存在用户的处理：直接返回单包 `ErrorCode = 0, RoomId = roomId, RoomPlayerInfo = null`，或仅发单错误包）。
   - *死代码同步清理*：随 `CommonProto.proto` 将字段 `487` 设为 `reserved 487;`，一并删除 `Twgs.Common/src/Net/NetRequestLimiter.cs` 中未被引用的 `NrlGmDeleteSpmAllScoreAndReplay`。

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
   - 新增 `sendFrame(requestId: number, payload: Uint8Array): void`：分配 `new Uint8Array(4 + payload.byteLength)`，用 `DataView` 写入小端 `uint32` `requestId`（offset `0`），拷贝 `payload` 到 offset `4` 并发送。
   - 构造参数增加可选钩子 `shouldDecodeRequestId?: (requestId: number) => boolean`，回调签名升级为 `callbackOnConnectionData: (connection, decoded: Networks_NetProtocolMap.DecodedNetResponse, requestId: number) => void`。
   - `_onWebSocketConnectionData` 收到二进制帧后：
     - 校验 `rawBytes.byteLength >= 4`，否则 `Logger.warn(...)` 并直接 `return`；
     - `const requestId = new DataView(rawBytes.buffer, rawBytes.byteOffset, 4).getUint32(0, true);`
     - **迟到包零解码丢弃**：若 `requestId !== 0 && shouldDecodeRequestId && !shouldDecodeRequestId(requestId)`，直接 `return`（跳过 `decodeResponsePayload`）；
     - 否则 `const decoded = Networks_NetProtocolMap.decodeResponsePayload(rawBytes.subarray(4));`（为 `null` 则记 `Logger.warn` 并 `return`）；
     - **日志求值守卫与字节数修正**：仅在 `Logger.checkIsLogEnabled()` 为 `true` 时才调用 `decoded.sData?.toJson()` 并打印日志（直接用 `decoded.msgName`）；同时将 L152 旧 Fleck 帧头遗留的 `rawBytes.byteLength + 4` 修正为 `rawBytes.byteLength`。

#### B. 新增 `src/networks/Retry.ts`（在 `src/internal.ts` 导出为 `Networks_Retry`，位于 `Networks_Manager` 之后）
独立通用组合子，与 `ReadResource` 完全解耦，提供 `withRetry`、`requestWithRetry` 与薄 RPC ReadResource 组合 helper：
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
    readonly maxRetryCount?   : number; // 默认 3（或按需覆写至 5）
    readonly baseDelayMs?     : number; // 默认 1000（指数退避基数，上限 8_000）
    readonly signal?          : AbortSignal;
    readonly shouldRetry?     : (error: unknown) => boolean;
    readonly getRetryDelayMs? : (attempt: number, baseDelayMs: number) => number;
}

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

// 默认仅重试限流错误；不对 15s timeout 做 5 连重试（防 113s 挂起与 Grain 过载雪崩）。
// 若调用方确需对极少数幂等只读请求允许 1 次超时重试，显式传入自定义 shouldRetry + maxRetryCount: 1。
export function defaultShouldRetry(error: unknown): boolean {
    if (!(error instanceof Networks_Manager.NetworkRequestError)) {
        return false;
    }
    return (error.kind === "server_error")
        && ((error.errorCode === Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0000)
            || (error.errorCode === Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0001));
}

export function defaultGetRetryDelayMs(attempt: number, baseDelayMs: number): number {
    const expDelay = Math.min(8_000, baseDelayMs * (2 ** (attempt - 1)));
    const jitter   = 0.75 + 0.5 * Math.random();
    return Math.round(expDelay * jitter);
}

export async function withRetry<T>(
    fn      : (ctx: RetryAttemptContext) => Promise<T>,
    options : RetryOptions = {},
): Promise<T> {
    const maxRetryCount   = options.maxRetryCount ?? 3;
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
            await abortableSleep(getRetryDelayMs(attempt + 1, baseDelayMs), options.signal);
            if (options.signal?.aborted) {
                throw error;
            }
        }
    }
}

/** 薄封装：非末次重试自动抑制 Toast，防止 Common_RequestTooFrequent_0000 触发 4 连弹。 */
export function requestWithRetry<K extends keyof Networks_NetProtocolMap.NetRequestMap>(
    msgName        : K,
    payload        : Networks_NetProtocolMap.NetRequestMap[K],
    requestOptions : Networks_Manager.RequestOptions = {},
    retryOptions   : Omit<RetryOptions, "signal"> = {},
): Promise<Networks_NetProtocolMap.NetResponseMap[K]> {
    return withRetry(
        ({ isLastAttempt }) => Networks_Manager.request(msgName, payload, {
            ...requestOptions,
            suppressErrorToast : (!isLastAttempt) || (requestOptions.suppressErrorToast === true),
        }),
        { ...retryOptions, signal : requestOptions.signal },
    );
}
```
> **为何不对 `timeout` 默认 5 连重试**：WebSocket 走有序 TCP。若链路假死，[TimerModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/timer/TimerModel.ts) 的 `8_000 ms` 心跳超时（**M2 顺手修复其从未置 `_isHeartbeatAnswered = false` 的既有 Bug**，且仅在 `error.kind === "timeout"` 且仍为当前连接且 `checkCanAutoReconnect()` 为 `true` 时触发 `Networks_Manager.init()` 重连）会直接将全部在途请求 fail-fast 为 `"disconnected"`；若 TCP 仍存活但请求 15s 未响应，说明 Orleans Grain 过载/卡死，再连发 5 次只会引发雪崩并拖到 113 秒才失败。
>
> **导出顺序提示**：`Retry.ts` 默认引用 `Networks_Manager.NetworkRequestError`（运行时求值，非顶层执行）；将 `Networks_Retry` 置于 `src/internal.ts` 中 `Networks_Manager` 之后，且 `Manager.ts` 不反向导入 `Retry.ts`，即可保证零循环依赖。此外，可在 `Retry.ts` 或紧邻的薄模块中再导出一个 `createRpcFetch(...)` helper，统一封装 78 处网络 `ReadResource` 中的 `requestWithRetry(..., { signal, suppressErrorToast: true })` + 可选 `afterCommit` 派发，消除重复样板同时保持 `ReadResource.ts` 零耦合。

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
```
- **$O(1)$ 零反射编码**：`request()` 内部直接调用 `Networks_NetProtocolMap.encodeRequestPayload(msgName, payload)`，同时支持 `C` Protobuf 实例（避免大地图/战局操作/存档上传路径 `.toJson() -> fromJson()` 双重深拷贝）与 `CJson`，零 `as any`，零 290 字段初始化扫描。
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
4. 调用 `Networks_NetProtocolMap.encodeRequestPayload(msgName, payload)` 编码并 `connection.sendFrame(requestId, encodedPayload)`（日志打印直接用入参 `msgName`，彻底消灭 `getMessageName`）。
5. 登记 `_pendingRequests.set(requestId, entry)` 并挂载超时定时器（默认 `15_000 ms`）与 `signal.addEventListener("abort", ..., { once: true })`。
6. `initConnection()` 向 `WebsocketConnection` 传入 `shouldDecodeRequestId: (reqId) => _pendingRequests.has(reqId)`，让超时/取消后的迟到包在解码前即被丢弃。
7. `_onConnectionClosed` / `_onConnectionErrored` / `destroyConnection` → 清空 `_pendingRequests` 并全部 fail-fast `reject("disconnected")`（不重复弹 Toast）。
8. **收包路由 `dispatchDecoded(decoded: DecodedNetResponse, requestId = 0)`**（`Manager.ts` 与 `WebsocketConnection.ts` 不再导入 `MessageContainer.ts` 或 `MsgMpwCommonHandleBoot.ts`，`_onConnectionData` 用 `decoded.msgName === "MsgCommonServerDisconnect"` 判定停服断连；存量测试仍可用 `MessageContainer.fromJson(...).encode()` 生成合法线缆字节）：
   - **当 `requestId !== 0`（RPC 回包通道）**：取出并删除 `_pendingRequests.get(requestId)`，未命中直接丢弃；清理定时器与 `abort` 监听；若 `decoded.msgName === "MsgCommonError"`、或 `decoded.msgName !== entry.msgName`（纵深防御）、或 `decoded.sData == null`、或 `_getResponseErrorCode(decoded.sData)` 非 `0`，按 Toast 策略提示（仅 `decoded.msgName === "MsgMpwCommonHandleBoot"` 与 `Common_RequestTooFrequent_0001` 豁免）并 `reject(NetworkRequestError("server_error", ...))`；否则 `resolve(decoded.sData)`。**直接 `return`，绝不转发给 Push 监听器**。
   - **当 `requestId === 0`（Push 通道）**：维持既有 `addListeners` 分发逻辑（错误提示检查同样改用 `_getResponseErrorCode(decoded.sData)` 与 `decoded.msgName === "MsgMpwCommonHandleBoot"`）。
9. **过渡与清理**：M1–M8 期间保留 `@deprecated export function send(...)`（内部调用 `connection.sendFrame(0, encodedPayload)`，后端 `StrictRequireRequestId = false` 放行），**M9 彻底删除公开 `send()` 与 `getMessageName()`**。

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
     - **不 import `Networks_Manager` / `Utils_ServerErrorCode`**：不包含任何重试循环或 `abortableSleep`；需要限流重试的网络查询在 `fetchData` 内直接组合 `Networks_Retry.requestWithRetry(...)`（或薄 RPC ReadResource helper）。
   - **暴露 `getCacheKey` 适配 React `useSyncExternalStore`**：在 `ReadResource<KeyType, DataType>` 接口新增 `readonly getCacheKey: (key: KeyType) => CacheKey`（1 行），防止将来组件内联传复合对象 key（如 `Campaigns` / `RogueLike`）时每次 render 退订重订。
2. **单一状态机核心不变量**：
   - 唯一快照表 `_snapshotDict`、唯一代际表 `_generationDict`（配合 `_clearEpoch` 做全量 ABA 保护，覆盖不接受 `AbortSignal` 的 HTTP 请求如 `GameConfigResource` 的 `Helpers_AssetLoader.fetchBinary`）、唯一在途管线 `_inFlightDict`；
   - 每个在途 key 持有唯一 `AbortController`，在 `abortPending(key)`、外部 `setData(key)`（Push 热更新到达）或 `clearMemory()` 时统一 `controller.abort()`，覆盖预检/IDB、网络请求与 `Networks_Retry` 重试等待全阶段；
   - **真 single-flight 强制刷新**：当 `load(key, true)` 命中已在途的 `"network"` 阶段管线时，直接中止旧 `AbortController`、递增代际并重发新 `requestId`，让先前等待该 key 的 Promise 共享新请求结果（旧回包因 `requestId` 已移出 `_pendingRequests` 而零解码丢弃），彻底解决写后读陈旧问题；
   - **强类型 `KeyType` 直传**：`fetchData(key, signal, ctx)` 直接接收原始 `KeyType`，顺手消灭 `_parseCampaignMapKey` / `_parseLevelMapKey` 与 `_keyByCacheKey`；
   - **单一写入与提交流水线**：`fetchData` resolve 且校验 `_isPipelineCurrent` 通过后，按严格顺序执行一次：`normalizeData` → 写入 `_snapshotDict` + `hub.notify` → 执行 `afterCommit` 回调队列（单个回调抛错打 `Logger.warn` 不阻断后续与 `resolve`）→ `local?.writeLocal`；若 `_isPipelineCurrent` 为 `false`，直接丢弃本次返回值与 `afterCommit` 队列；
   - 移除原 `CachedDataAccessor.getData()` 中与 `15s` RPC 超时冲突的 `> 10s` 陈旧请求重发补丁。
3. **7 处空 `reqData` Barrier 的拆除计划**：
   - **M2（1 处）**：`NormalMapModel._briefDataArrayAccessor`；
   - **M6（1 处）**：`RwModel._replayInfoArrayAccessor`；
   - **M7（3 处）**：`SpmModel._dataArrayAccessor`、`MeModel._dataArrayAccessor`、`Campaigns_Mains_Provider._campaignMapRawDataArrayAccessor`；
   - **M8（2 处）**：`RogueLike_Mains_Provider._levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`。
4. **生命周期与单测计数演进**：
   - `tests/domain-read-models-lifecycle.test.mjs` 逐里程碑递减：
     - `BARRIER_MANIFEST`：`7 -> M2: 6 -> M6: 5 -> M7: 2 -> M8/M9: 0`
     - `entries.length`：`90 -> M2: 89 -> M6: 88 -> M7: 85 -> M8/M9: 83`
     - `publicCount`：`62 -> M2: 61 -> M6: 60 -> M7: 59 -> M8/M9: 58`
     - `userCount`：`28 -> M7: 26 -> M8/M9: 25`
     - 旧 `CachedDataAccessor` 计数：`86 -> M2: 85 -> M6: 84 -> M7: 81 -> M8: 79 -> M9` 退役后改验 `ReadResource` 数量为 `79`。
   - **M2** 须为 `domain-read-models-lifecycle.test.mjs` 注入已连接 mock WebSocket（避免 `autoConnectNetwork: false` 下 `request()` 立即 reject `"not_connected"`）。

### 5.4 极简单向 DAG、82 个纯无状态命令直调与 `internalLegacy.ts` `@deprecated` 薄兼容壳（123 个旧面板 0 改动）
严格收敛为两层单向依赖：**`React / Egret -> *Model / *Provider`（或无状态直调）`-> Networks_Manager.request`（及 `Networks_Retry`）**；既有的旧 `*Proxy.ts` / 旧网络 `*Gateway.ts` 退化为只存在于 `src/internalLegacy.ts` 中的 `@deprecated` 薄兼容壳。

```ts
// ── 1. 领域层 src/users/Model.ts（留在 src/internal.ts；仅含 ReadResource、领域状态与有状态命令/Push）──
const _userPublicInfoController = AuxiliaryTypes_ReadResource.createMemoryReadResource<number, UserPublicInfo>({
    fetchData : async (userId, signal, { afterCommit }) => {
        const res = await Networks_Retry.requestWithRetry(
            "MsgUserGetPublicInfo",
            { userId },
            { signal, suppressErrorToast : true },
        );
        // @deprecated Legacy Egret compat — remove on Egret exit
        afterCommit(() => Notifications_Dispatcher.dispatch("MsgUserGetPublicInfo", { msg : res }));
        return res.getUserPublicInfo() ?? null;
    },
});
// 注：78 处网络 ReadResource 也可进一步复用 Networks_Retry 旁提供的薄 RPC fetch helper，减少重复样板。

export function init(): void {
    // 集中注册本域 Push 监听（requestId === 0），AppCore.bootstrap() 仅需调用 Users_Model.init()
    Networks_Manager.addListeners([
        { msgCode : Networks_MessageCodes.MessageCodes.MsgUserGetPublicInfo, callback : (data) => {
            if (!data.getErrorCode()) {
                applyMsgUserGetPublicInfo(data);
                Notifications_Dispatcher.dispatch("MsgUserGetPublicInfo", { msg : data }); // Push 天然持有完整 S
            }
        }},
        // ... 其余需要保留的 Push 监听 ...
    ]);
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

// ── 2. 纯无状态命令通用辅助（位于 internalLegacy.ts 内，覆盖全仓实测 82 个纯透传写命令）──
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

// 纯无状态写命令（不在 Model 中手写二次包装！未来 React 直接 await Networks_Manager.request(...)）：
/** @deprecated Legacy Egret panel facade; delete together with Egret panels after React migration. */
export function reqUserRegister(account: string, rawPassword: string, nickname: string): void {
    legacyRpcCommand("MsgUserRegister", {
        account  : account,
        password : Helpers_Sha1Generator.b64_sha1(rawPassword),
        nickname : nickname,
    }, "MsgUserRegister");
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
- **82 个纯无状态写命令统一豁免**：不仅限于 `GmProxy.ts`，全仓 27 个旧壳的 282 个 `_onMsg*` 中经核查有 **82 个**完全不触碰 `Model`/`Provider`/`Store`/`Storage`（仅做 `if (!errorCode) dispatch(...)`）。这些命令一律在 `internalLegacy.ts` 薄壳内用 `legacyRpcCommand` 直调 `Networks_Manager.request`（不再在 `Model`/`Provider` 中手写 82 份透传包装）；`GmProxy.ts` 中 `MsgGmSetUserPrivilege` 的 Push 监听迁入 `Users_Model.init()`。未来 React 页面直接 `await Networks_Manager.request(...)` 后整文件删除对应旧壳。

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
| **M1** | **后端一次性闭环**（`RequestContext` 消费即清 + 直解 `C` 切片 + `0004`/`0005` + 连接级 `_pendingReplies` 上限 + `_limiterLock` + `closeGracefully`/`abort` + `ArrayPool`/两段零拷贝 + `switch` + 全量无豁免反射单测 + 4 处隔离 + 6 处 Bug + 退役 487）+ Proto/`ProtoGenerator` 对称编解码/错误码 + 前端核心底座（`NetProtocolMap` 零 `MessageContainer`/`Retry`/`legacyRpcCommand`/`ReadResource` single-flight + `getCacheKey` + `afterCommit`） | **100% 闭环**（除 M9 开关） | 0 | 0 | 0 | `[ ]` |
| **M2 ⭐** | 纯前端样板域：`Users` + `NormalMap`/`MapManagement` + `Misc`（**评审停靠点**） | 无 | 54 | 12 + 删 1 Barrier | 2 删 + 3 迁 | `[ ]` |
| **M3** | 纯前端基础域：`Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GameMaster` | 无 | 26 | 5 | 6 迁 | `[ ]` |
| **M4** | 纯前端房间域：`Mcr` + `Mfr` + `Ccr` | 无 | 45 | 12 | 3 迁 | `[ ]` |
| **M5** | 纯前端排位/匹配/锦标赛域：`Mrr` + `Mmr` + `AutoTourney` + `AutoTourneyRoom` | 无 | 42 | 13 | 4 迁 | `[ ]` |
| **M6** | 纯前端战局/观战/录像域：`Mpw` + `Ww` + `Replay` | 无 | 30 | 15 + 删 1 Barrier | 3 迁 | `[ ]` |
| **M7** | 纯前端单人/编辑/战役域：`Spm` + `Me` + `Campaign` + `CampaignManagement` | 无 | 44 | 14 + 删 3 Barrier | 4 迁 | `[ ]` |
| **M8** | 纯前端 RogueLike 域：`RogueLike` + `RlwManagement` | 无 | 38 | 8 + 删 2 Barrier | 2 迁 | `[ ]` |
| **M9** | 最终收口：服务端 1 行切 `StrictRequireRequestId = true`、删 `send()`、退役 `CachedDataAccessor.ts`、全量验收 | 1 行开关 | 0 | 0 | 0 | `[ ]` |
| **合计** | **全仓覆盖核对** | **M1 闭环 + M9 开关** | **279 + 删 1 = 280** | **79 + 删 7 Barrier = 原 86** | **2 删 + 25 迁 = 27** | — |

> 说明：孤儿协议 `MsgGmDeleteSpmAllScoreAndReplay`（field `487`，原占前端 `GmProxy.ts` 1 处）已在 **M1** 随 `CommonProto.proto` `reserved 487;` 一次性退役（同步清理后端 `NrlGmDeleteSpmAllScoreAndReplay` 及前端 `UserGameManagementPanel._btnDeleteAllSpmRank`），使 Proto 仅需生成一次且反射覆盖测试 100% 零豁免。M2–M8 期间全仓 **82 个纯无状态写命令**统一在 `internalLegacy.ts` 薄壳中使用 `legacyRpcCommand` 直调 `Networks_Manager.request`，不再在 `Model`/`Provider` 中手写二次包装。后端 280 个 `Nmh` handler 在 M1 随 `NmhPublics` `switch` 一次性升级完毕（其中 `gameMaster/` 比前端多出 2 个未调用 handler `NmhGmGenerateReplayStatistics`、`NmhGmSetUserPassword`；前端 `Users` 多出 1 个因 `reqLogin` 与 `reqRawLogin` 共用 `MsgUserLogin`）。`src/singlePlayerWars/LocalGateway.ts` 非网络模块，继续留在 `src/internal.ts`（27 + 1 = 28）。由于 M2–M8 完全与后端解耦，**M2 评审通过后，前端各域可按 React 迁移优先级灵活重排顺序**。

---

### 6.2 逐里程碑施工卡片

#### M1 · 后端一次性闭环 + Proto/`ProtoGenerator` 对称编解码 + 错误码 + 前端核心底座
- **目标与边界**：完成 4 字节小端帧头协议、业务 proto 字段（含退役死协议 487）、`ProtoGenerator` 生成对称编解码 `NetProtocolMap.ts`（生产包零 `MessageContainer.ts`）、6 个新错误码（`0000–0005`）、**全后端一次性闭环**（零领域层签名污染），以及前端 `Networks_Manager.request()`、`Networks_Retry.withRetry` / `requestWithRetry`、`legacyRpcCommand` 与统一 `createReadResource`（single-flight 强制刷新、`getCacheKey`、通用 `afterCommit`，无重试耦合）底座；不迁移任何前端具体业务域。
- **三仓改动清单**：
  - `TinyWarsExternals`：
    - `utils/ProtoGenerator/protoSrc/CommonProto.proto`：仅两处改动——(1) 新增 `MsgUserGetPublicInfoArray.S.userPublicInfoArray = 3`；(2) `MessageContainer` 将 field `487` 改为 `reserved 487;` 并删除 `MsgGmDeleteSpmAllScoreAndReplay` 定义（不改 `MessageContainer` 的其余结构，不加 `requestId`）。
    - `utils/ProtoGenerator/index.ts`：新增 `generateFilesForNetProtocolMap()`（输出 `src/networks/NetProtocolMap.ts`：扁平 `NetRequestMap`/`NetResponseMap`/`DecodedNetResponse` + $O(1)$ `encodeRequestPayload` + 对称直解 `decodeResponsePayload`；**不修改 `ViteClientSchemaGenerator`**）；先用 `tsc -p tsconfig.json` 重编 `index.js`，再运行 `& $env:ComSpec /c publish.bat`。
    - `utils/ErrorCodeGenerator/src/SrcServerErrorCode.ts`：末尾追加 `NetService_OnWebSocketReceived_0000/0001/0002/0003/0004/0005` 并运行 `publish.bat`。
  - `TinyWarsGameServerCs`：
    - 删除 `Twgs.Common/src/Net/NetRequestLimiter.cs` 中孤儿项 `NrlGmDeleteSpmAllScoreAndReplay`。
    - 新增 `Twgs.Common/src/Net/RpcReplyContext.cs`（`Orleans.Runtime.RequestContext` + `[Immutable, GenerateSerializer]` + `Suppress()`）。
    - 修改 `Twgs.Common/src/Net/NetPacket.cs`（保持纯 Protobuf 字节 + `WireFormat.GetTagFieldNumber` / `WireType.LengthDelimited` 读取 `msgFieldNumber` + `TryExtractRequestPayload` 直解单一顶层 `fieldNumber` 与内层 `C` 字节切片）。
    - 修改 `Twgs.Common/src/Net/INetClientConnection.cs` 与 `Twgs.MainServer/src/Net/NetClientConnection.cs`（新增 `_limiterLock` 修复限流 `double[2]` 竞态；连接级 `ConcurrentDictionary<uint, int> _pendingReplies` + `Interlocked` 计数及 `MaxPendingReplies` 上限返回 `RegisterPendingReplyResult`；`BoundedChannel<(uint RequestId, NetPacket Packet)>` 容量 512/1024 单消费者发送泵修复 `_isSendingMsg` 丢唤醒竞态，满队列调 `abort()` 防 OOM；区分 `closeGracefully()` 排空关闭与 `abort()` 强制中止；基于 TouchSocket `3.0.26` `SendAsync(ReadOnlyMemory<byte>, bool endOfMessage)` 实现 `<= 64 KB` 走 `ArrayPool` 单帧、`> 64 KB` 走两段零拷贝发送零 LOH）。
    - 扩展 `Twgs.Common/src/Net/INetService.cs` 与 `Twgs.MainServer/src/Net/NetService.cs`（保留全部现有 `send`/`broadcast` 签名；移除全局 `_pendingReplies`；新增 `push`/`pushBroadcast` 重载；`OnStopping()` 在广播维护通知后调 `closeGracefully()`；`_sendToConnection` 4 条件原子匹配、**移除 `MsgCommonError` 隐式放行**、销账成功**立即执行 `RequestContext.Remove(RpcReplyContext.Key)`**；TouchSocket DI 注册 `NetService` 单例；帧长 `< 4` 守卫 + `BinaryPrimitives.ReadUInt32LittleEndian` + 限流携带 `requestId` + `StrictRequireRequestId = false` + 同步直解 `C` 切片及 `NmhPublics.tryCreateHandler` 前置 `0004` 拒收畸形包 + 并发重复 `requestId` 以 `requestId = 0` 回 `0003` / 超上限回 `0005` + `handleWithGuardAsync` 内 `RequestContext.Set/Remove` + `catch` `0001` / `finally` `0002` 合并校验存活与销账 + `OnWebSocketClosed` 调 `removedConnection?.clearPendingReplies()`）。
    - 重构 `Twgs.MainServer/src/netMessageHandler/NmhPublics.cs`（改为 `tryCreateHandler(expectedFieldNumber, cBytes)` 的 $O(1)$ `switch` 直接解析 `C` 并返回委托或 `null`）。
    - **4 处同消息重入隔离**：`GrainMpwWar.checkAndHandleAutoActionRecursively()`（L1157）加 `using (RpcReplyContext.Suppress())`；`Grain{Mcr,Mfr,Ccr}Room._deleteRoom()` 发送 `Msg*GetRoomStaticInfo` 改用 `this._netService.push(...)`。
    - **6 处既有后端 Bug 修复**：`NmhUserGetPublicInfoArray` + `IGrainUser.getEncodedUserPublicInfo()`（含 14 处缓存同步置空或抽 `_generateUserPublicInfo()`）、`GrainChatMapReview.exeChatAddMessage`（L64–L79）、`NmhGmUpdateReplayInfo`（L53–L64）、`GrainMpwWar.exeMpwExecuteWarOperation`（L843–L853）+ `Executor.sendResponseForError` 补 `WarId`、`NmhAtSetBootTimer.cs:64`、**`Grain{Mcr,Ccr,Mfr}Room.exeGetRoomPlayerInfo` 失效房间双包冲突**（改为单包返回）。
  - `TinyWarsClientInVite`：
    - 清理死协议 `MsgGmDeleteSpmAllScoreAndReplay` 的前端调用：`src/users/views/UserGameManagementPanel.ts` 移除 `_btnDeleteAllSpmRank`（L74），以及 `src/gm/model/GmProxy.ts` 对应方法/listener 与 `src/notifications/Mapping.ts` 映射（随 `reserved 487;` 同步编译通过）。
    - `src/internal.ts`：导出生成的 `Networks_NetProtocolMap`（位于 `Networks_Manager` 之前）与新增的 `Networks_Retry`（位于 `Networks_Manager` 之后，零循环依赖）。
    - `src/Logger.ts`：新增 `checkIsLogEnabled()`。
    - `src/networks/WebsocketConnection.ts`：**移除 `MessageContainer` 导入**；`sendFrame(requestId, payload)`、预读 4B LE `requestId`、`shouldDecodeRequestId` 迟到包零解码丢弃、对称直解 `Networks_NetProtocolMap.decodeResponsePayload`、`Logger.checkIsLogEnabled()` 守卫 `decoded.sData?.toJson()`、L152 去掉旧 `+ 4`（改为 `rawBytes.byteLength`）。
    - 新增 `src/networks/Retry.ts`：`abortableSleep(delayMs, signal)`、`defaultShouldRetry`（仅限流 `Common_RequestTooFrequent_0000/0001`，不对 15s `timeout` 5 连重试）、`defaultGetRetryDelayMs`（指数退避 + jitter）、`withRetry`（传 `{ attempt, isLastAttempt }`）、`requestWithRetry`（非末次自动置 `suppressErrorToast: true` 防 `0000` 4 连弹），以及薄 RPC ReadResource 组合 helper。
    - `src/networks/Manager.ts`：**移除 `MessageContainer` 与 `MsgMpwCommonHandleBoot` 导入**；`NetworkRequestError`、`RequestOptions`、`request()`（直接使用 `Networks_NetProtocolMap` 扁平类型与 `encodeRequestPayload`，支持 `C` 实例或 `CJson`、零 `as any`）、全局单调 `_nextRequestId`、断线 fail-fast、`dispatchDecoded` 按 `msgName` 路由 RPC/Push、`_getResponseErrorCode(sData)` 调 `getErrorCode()`；保留 `@deprecated send()`（写 4B `0` 帧头）。
    - `src/auxiliaryTypes/ReadResource.ts`：重构出唯一核心状态机 `createReadResource`（可选 `local?: LayeredLocalOptions`，原 `createMemoryReadResource`/`createLayeredReadResource` 退化为薄包装，ABA 防护、每 key `AbortController`、**真 single-flight 强制刷新**、**暴露 `getCacheKey`**、强类型 `KeyType` 直传、通用零耦合 `ctx.afterCommit` 回调队列、**不含任何重试或 `Notifications_Dispatcher` 依赖**）；暂留互斥旧 `{ accessor }` 过渡分支与 `CachedDataAccessor.ts`。
    - 在 `src/internalLegacy.ts` 体系预留 `legacyRpcCommand` 供 M2–M8 全部 82 个纯无状态写命令复用。
    - （可选）`src/lang/ErrorText.ts`：补充 `NetService_OnWebSocketReceived_0000..0005` 文案映射。
    - （可选）`AGENTS.md`：将 `src/networks/NetProtocolMap.ts` 加入禁手改生成产物清单。
- **验证命令与通过标准**：
  - 人工核对 `ProtoGenerator\publish.bat` / `ErrorCodeGenerator\publish.bat` 完整输出及 diff（确认 `reserved 487;`、`NetProtocolMap.ts` 含 `encodeRequestPayload` 与 `decodeResponsePayload` 且剔除 10 个纯推送消息）。
  - 服务端：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`；运行外部临时 .NET 单测验证：`NetPacket` 纯 proto + `TryExtractRequestPayload`（拒多字段与缺 `C`）、`NetClientConnection` 连接级 `_pendingReplies` + `O(1)` 清理 + 上限 `0005` + `_limiterLock` 并发安全 + `BoundedChannel` 高并发发送不丢唤醒 & 满队列 `abort()` & `closeGracefully()` 排空不丢维护包 + `<=64KB` `ArrayPool` 与 `>64KB` 两段零拷贝帧头正确性、重复 `requestId` 以 `requestId = 0` 返回 `0003` 且不删已有槽位、畸形/无 `C` 包前置 `0004` 且不误触发 `0002`、`RequestContext` 匹配与 `ExpectedFieldNumber` 严格校验（无 `MsgCommonError` 隐式放行）及消费即 `Remove`、4 处 `Suppress`/`push` 恒发 `0`、`Grain{Mcr,Ccr,Mfr}Room.exeGetRoomPlayerInfo` 失效房间单包返回、**无豁免反射单测验证 `NmhPublics.tryCreateHandler` 覆盖 `MessageContainer.Descriptor.Fields` 中全部含 `C` 字段的消息**。
  - 客户端：`npm run check`（记录编译耗时，验证扁平 `NetRequestMap` 零显著开销）；适配 `tests/infra-batch1.test.mjs` / `tests/network-lang-store.test.mjs` 的 mock WebSocket 4B 帧头；更新运行 `tests/notifications-dispatcher.test.mjs`、`tests/cached-data-accessor.test.mjs`、`tests/read-resource.test.mjs`（覆盖 4B 帧头编解码、`NetProtocolMap.encodeRequestPayload` `C` 实例与 `CJson` 编码、`decodeResponsePayload` 对称直解、迟到包零解码、`request()` 全分支、`uint32` 回绕跳过 0、`getErrorCode()` 无 `toJson()`、`Networks_Retry.withRetry`/`requestWithRetry` 仅限流退避 + 非末次 Toast 抑制 + `abortableSleep` 取消 + `timeout` 默认不 5 连重试、`createReadResource` 统一内核 + single-flight 强制刷新 + `getCacheKey` + ABA + `afterCommit` 正常触发与 abort/Push 覆盖丢弃）。

#### M2 · ⭐ 样板评审停靠点（纯前端）：`Users` + `NormalMap`/`MapManagement` + `Misc`（54 send / 12 ReadResource + 删 1 Barrier / 2 删 + 3 迁旧壳）
- **目标与边界**：完整跑通 `Model / Provider -> Networks_Manager.request`（+ `Networks_Retry`）极简单向 DAG + `afterCommit` 兼容 + `internalLegacy.ts` 薄兼容壳样板——`Users`（登录/重连/多端同步/`MsgUserGetPublicInfoArray` 直返数组）、`NormalMap`（`LayeredReadResource`/拆 Barrier）与基础 `Misc`（`Timer` 心跳 `8_000 ms` 并修 `_isHeartbeatAnswered`、`Common`、`GameConfigs`），**完成后停下来交用户验收样板风格，确认后再推进 M3–M8**。
- **改动清单（纯 `TinyWarsClientInVite`）**：
  - **删除 2 个零旧 UI 调用的旧壳**：`src/timer/TimerProxy.ts`、`src/gameConfigs/Gateway.ts`（并从 `src/internal.ts` 移除导出）。
  - **迁移核心非旧 UI 调用方**：`AppCore.ts` 改为调用 `Users_Model.init()`、`NormalMap_Model_NormalMapModel.init()`、`Common_Model_CommonModel.init()` 等（不再调用 `Timer_TimerProxy.init()` / `GameConfigs_Gateway.init()`）；`src/uiBridges/MapPreviewActions.ts` 的 `Users_Proxy.reqUserSetMapRating` 迁至 `Users_Model`。
  - **3 个旧壳退化迁入 `src/internalLegacy.ts`**：`Users_Proxy`、`NormalMap_Model_NormalMapProxy`、`Common_Model_CommonProxy`（剥离全部 `init()` / `_onMsg*` / `send()`，只保留 `@deprecated req*` 转发到对应 `Model` 命令或 `Resource.load(key, true)`，内部改为 import `../internalLegacy.ts`）；**123 个旧 Egret 面板文件 0 处改动**。
  - 全部 12 处 `ReadResource` 升级为原生 `{ fetchData }`（需要限流重试的网络拉取组合 `Networks_Retry.withRetry`，需要向旧 Egret 面板派发真实 `Msg*.S` 的查询调用 `ctx.afterCommit(...)`）。
  - `src/users/Model.ts`（3 `ReadResource` + `silentLogin` 保留 5 个错误码 `ExeUserSilentLogin_0001/0002/0003`、`GrainUser_ExeUserSilentLogin_0000/0002` 清理 `SilentLoginToken` 后 rethrow + `Users_Proxy.reqUserGetPublicInfo` 等薄壳**必须走 `void XxxResource.load(key, true)`** + `afterCommit` 派发 `MsgUserGetPublicInfo` 等满足 `UserPanel`/`UserSettingsPanel`/`UserProfileSettingsPanel`/`UserMpwStatisticsPanel`/`UserWarHistoryPanel`）、`src/appSessions/AppCore.ts`（登录/静默登录/自动重连改 `async`/`await` + 防重入，移除 `MsgUserLoginFailed`/`MsgUserSilentLoginFailed` 监听；重连 `catch` 仅在 `server_error` 且非 `ExeUserLogin_DoExecute_0004`/`ExeUserSilentLogin_0000` 时 `_resetToLogin()`）、`src/autoTourneys/mains/views/AtSetInitialBracketsPanel.ts`（适配 `MsgUserGetPublicInfoArray` 直返数组）。
  - `src/normalMap/model/NormalMapModel.ts`（6 `ReadResource` 升级 + **拆除 `_briefDataArrayAccessor` Barrier**，直接 `await` `Networks_Manager.request("MsgNormalMapGetBriefDataArray", ...)`，`neededNormalMapIdSet.size === 0` 时跳过请求；保留 `MsgMapGetMapTag` 与 `MsgNormalMapGetBriefDataVersion` Push；`afterCommit` 满足 `UiMapInfo` / `MmMapTagListPanel` 等）。
  - `src/timer/TimerModel.ts`（直接调用 `Networks_Manager.request("MsgCommonHeartbeat", { counter }, { timeoutMs : 8_000, suppressErrorToast : true })`；**修复 `_isHeartbeatAnswered` 从未在发包/超时时置为 `false` 的既有 Bug**，**且 `catch` 严格保护**：仅在 `error instanceof Networks_Manager.NetworkRequestError && error.kind === "timeout"`、仍为当前连接且 `Networks_Manager.checkCanAutoReconnect()` 为 `true` 时触发 `Networks_Manager.init()` 重连；**严禁**对 `"disconnected"` / `"not_connected"` / `"aborted"` 调 `init()`，防止重置指数退避、打断自动重连或覆盖 `MsgCommonServerDisconnect` 后的禁止重连状态；保持 `HEARTBEAT_INTERVAL_MS = 10_000` < 服务端 `_KeepAliveSecs = 20`）、`src/common/model/CommonModel.ts`（1 `ReadResource`）、`src/gameConfigs/Provider.ts`（2 `ReadResource`：`LatestVersionResource` 走网络 `suppressErrorToast: true`；`_gameConfigController` 走 HTTP `fetchBinary` 不传重试/错误码逻辑，依赖统一内核 ABA 防护）。
  - **纯无状态命令**：`Users_Proxy` / `NormalMap_Model_NormalMapProxy` 中不触碰 `Model`/`Store`/`Storage` 的纯透传写命令统一在薄壳内调用 `legacyRpcCommand`，不在 `Model` 中重复手写包装。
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
  - `McrModel`（4 `ReadResource`）、`MfrModel`（4 `ReadResource`）、`CcrModel`（4 `ReadResource`）直调 `Networks_Manager.request`（+ `Networks_Retry`），Push 注册迁入各 `Model.init()`；抽取共享 `applyMsg*` 供 RPC 与 Push 复用；查询类 `ReadResource` 经 `ctx.afterCommit(...)` 派发真实 `Msg*.S`（满足 `McrRoomInfoPanel` / `CcrRoomInfoPanel` / `MfrRoomInfoPanel` / `MpwJoinRoomListPanel` / `MpwMyRoomListPanel` 等 0 改动）。
  - 将 `MultiCustomRoom_Model_McrProxy`、`MultiFreeRoom_Model_MfrProxy`、`CoopCustomRoom_Model_CcrProxy` 退化为 `@deprecated` 薄壳迁入 `src/internalLegacy.ts`（查询类 `req*` 转发 `Resource.load(key, true)`；纯无状态写命令如建房/入房/踢人/加 AI 等统一用 `legacyRpcCommand` 直调 `Networks_Manager.request`，不往 `Model` 塞透传包装）。
  - 更新 `tests/domain-read-models-m4.test.mjs`（L227–L257）。
  - 删除死 `Msg*Failed`（3）：`MsgMcrCreateRoomFailed`、`MsgMcrGetRoomStaticInfoFailed`、`MsgMcrGetRoomPlayerInfoFailed`。
- **验证命令**：`npm run check` + `tests/internal-modules.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M5 · 纯前端排位/匹配/锦标赛域：`Mrr` + `Mmr` + `AutoTourney` + `AutoTourneyRoom`（42 send / 13 ReadResource / 4 迁旧壳）
- **改动清单（纯 `TinyWarsClientInVite`）**：
  - `MrrModel`（2 `ReadResource`）、`MmrModel`（2 `ReadResource`）、`AutoTourneys_Mains_Provider`（7 `ReadResource`）、`AutoTourneys_Rooms_Provider`（2 `ReadResource`）直调 `Networks_Manager.request`（+ `Networks_Retry`），Push 注册迁入各自 `init()`，查询通过 `afterCommit` 派发真实 `Msg*.S`；保留 `Msg{Mrr,Mmr,Atr}DeleteRoomByServer`、`Msg{Mrr,Mmr,Atr}*`、`MsgAtRegister`、`MsgAtGet*` 及登录附带 6 个 `Mrr/Mmr` Push。
  - 将 `MultiRankRoom_Model_MrrProxy`、`MultiMatchRoom_Model_MmrProxy`、`AutoTourneys_Mains_Gateway`、`AutoTourneys_Rooms_Gateway` 退化为 `@deprecated` 薄壳迁入 `src/internalLegacy.ts`（纯无状态写命令统一用 `legacyRpcCommand`）。
  - 更新 `tests/domain-read-models-m4.test.mjs`（L395–L429）。
- **验证命令**：`npm run check` + `tests/internal-modules.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M6 · 纯前端多人战局/观战/录像域：`Mpw` + `Ww` + `Replay`（30 send / 15 ReadResource + 删 1 Barrier / 3 迁旧壳）
- **改动清单（纯 `TinyWarsClientInVite`）**：
  - `MpwModel`（7 `ReadResource`，保持 `MsgMpwCommonHandleBoot` Toast 豁免；`executeWarOperation` 直传 `WoContainer` 实例免 `.toJson()`）、`WwModel`（3 `ReadResource`）、`RwModel`（5 `ReadResource` 升级 + **拆除 `_replayInfoArrayAccessor` Barrier**）直调 `Networks_Manager.request`（+ `Networks_Retry`），Push 注册迁入各自 `init()`，查询通过 `afterCommit` 派发真实 `Msg*.S`。
  - **先迁核心非旧 UI 调用方**：25 个 `src/actionPlanners/states/Requesting*.ts` 与 `src/appSessions/WarSessionController.ts` 从 `MpwProxy` 迁至 `MpwModel`（`Users_Model` 如仍引用 `WwProxy` 一并迁至 `WwModel`），再将 `MultiPlayerWar_Model_MpwProxy`、`WatchWar_Model_WwProxy`、`ReplayWar_Model_RwProxy` 退化为 `@deprecated` 薄壳迁入 `src/internalLegacy.ts`（纯无状态写命令统一用 `legacyRpcCommand`）。
  - 保留 `MsgMpwCommonBroadcastGameStart`、`MsgMpwExecuteWarOperation`、`MsgMpwCommonMarkGrid`、`MsgMpwCommonSetGridMarkList`、`MsgMpwCommonSetHiddenGridMarkTypeIdList`、`MsgMpwCommonGetWarTimestamp`、`MsgMpwWatchGetIncomingInfo`、`MsgMpwWatchGetOutgoingInfo`、`MsgReplayGetInfoVersion`、`MsgReplaySetSelfRating` Push。
  - 更新 `tests/domain-read-models-m3.test.mjs`（L685–L690）与 `tests/domain-read-models-lifecycle.test.mjs`（改写 `RwModel` 的 `MsgUserLogout` 注水，`BARRIER_MANIFEST` `6 -> 5`、`entries.length` `89 -> 88`、`publicCount` `61 -> 60`、`totalAccessors` `85 -> 84`）。
  - 删除死 `Msg*Failed`（3）：`MsgMpwCommonContinueWarFailed`、`MsgMpwGetHalfwayReplayDataFailed`、`MsgMpwCommonGetUnitStatisticsFailed`。
- **验证命令**：`npm run check` + `tests/internal-modules.test.mjs` + `tests/active-war-store.test.mjs` + `tests/war-session-controller.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M7 · 纯前端单人/编辑/战役域：`Spm` + `Me` + `Campaign` + `CampaignManagement`（44 send / 14 ReadResource + 删 3 Barrier / 4 迁旧壳）
- **改动清单（纯 `TinyWarsClientInVite`）**：
  - 大包保存/上传（`SaveScw/Sfw/Srw`、`SubmitNormalMap`、`SetCampaignMapRawData`）按需设 `timeoutMs: 30_000–60_000` 并优先直传 `C` 实例（将原 `campaigns/mains/Gateway.ts` 中 `getInnerWarForOuterWar` + Gzip 领域逻辑收归 `Campaigns_Mains_Provider`）。
  - `SpmModel`（4 `ReadResource` + **删 `_dataArrayAccessor`**）、`MeModel`（2 `ReadResource` + **删 `_dataArrayAccessor`**）、`Campaigns_Mains_Provider`（6 `ReadResource` + **删 `_campaignMapRawDataArrayAccessor`**，利用强类型 `KeyType` 直传顺手删 `_parseCampaignMapKey`）、`Campaigns_Managements_Provider`（2 `ReadResource`）直调 `Networks_Manager.request`（+ `Networks_Retry`），Push 注册迁入各自 `init()`。
  - **先迁核心非旧 UI 调用方**：`src/baseWar/view/BwCursorView.ts`、`src/appSessions/WarSessionController.ts`、`src/uiBridges/MapPreviewActions.ts` 从 `MeProxy` 迁至 `MeModel`，再将 `SinglePlayerMode_Model_SpmProxy`、`MapEditor_Models_MeProxy`、`Campaigns_Mains_Gateway`、`Campaigns_Managements_Gateway` 退化为 `@deprecated` 薄壳迁入 `src/internalLegacy.ts`（纯无状态写命令统一用 `legacyRpcCommand`）。
  - 更新 `tests/domain-read-models-m5.test.mjs`（L563–L566）与 `tests/domain-read-models-lifecycle.test.mjs`（改写 `SpmModel`/`MeModel` 的 `MsgUserLogout` 注水，移除 L866–L889 的 Campaign Barrier 断线用例，`BARRIER_MANIFEST` `5 -> 2`、`entries.length` `88 -> 85`、`publicCount` `60 -> 59`、`userCount` `28 -> 26`、`totalAccessors` `84 -> 81`）。
  - 保留纯推送 `MsgCampaignGetScore` 及 `MsgMeGetMapDataTimestamp`、`MsgCampaignGetMapTimestamp`、`MsgCampaignValidateWar`、`MsgCmGetDesigningCampaignIdArray` Push。
  - 保留过渡 `Msg*Failed`（1）：`MsgCampaignCreateWarFailed`（`CampaignCreateQuickSettingsPanel.ts` 仍在听）。
- **验证命令**：`npm run check` + `tests/internal-modules.test.mjs` + `tests/single-player-dual-wars.test.mjs` + `tests/domain-read-models-*.test.mjs`。

#### M8 · 纯前端 RogueLike 域：`RogueLike` + `RlwManagement`（38 send / 8 ReadResource + 删 2 Barrier / 2 迁旧壳）
- **改动清单（纯 `TinyWarsClientInVite`）**：
  - 大包 `saveWar` / `submitLevelClear` / `setLevelMapRawData` 放宽超时并优先直传 `C` 实例；保持两阶段过关确认语义（`submitLevelClear` 仅代表入队成功，结果走 `MsgRlwLevelClearValidated` 纯推送）。
  - `RogueLike_Mains_Provider`（6 `ReadResource` + **删 `_levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`**，顺手删 `_parseLevelMapKey`）与 `RogueLike_Managements_Provider`（2 `ReadResource`）直调 `Networks_Manager.request`（+ `Networks_Retry`），Push 注册迁入各自 `init()`，并将 `RogueLike_Mains_Gateway`、`RogueLike_Managements_Gateway` 退化为 `@deprecated` 薄壳迁入 `src/internalLegacy.ts`（纯无状态写命令统一用 `legacyRpcCommand`）。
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
  3. **文档与技能同步**：更新 `AGENTS.md`（将 `src/networks/NetProtocolMap.ts` 加入禁手改生成产物清单）、按需更新 `.agents/skills/` 及本文档 Section 7.1 进度表。
- **全量验证门禁**：
  - 服务端：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet` + 外部临时 .NET 单测验证 `requestId == 0` 前置拒收 `0000`、畸形/多字段/无 `C` 包前置 `0004`（不误触发 `0002`）、重复 `requestId` 以 `requestId = 0` 拒收 `0003`、超在途上限 `0005`、`_limiterLock` 并发安全、连接级 `_pendingReplies` $O(1)$ 清理、`BoundedChannel` 高并发发送与满队列 `abort()` 及 `closeGracefully()` 排空、`<=64KB` `ArrayPool` 与 `>64KB` 两段零拷贝帧头、`RequestContext` 跨 Grain 传播及消费即 `Remove`、仅 `ExpectedFieldNumber` 严格匹配（无 `MsgCommonError` 隐式放行）、4 处 `Suppress`/`push`、`Grain{Mcr,Ccr,Mfr}Room.exeGetRoomPlayerInfo` 失效房间单包返回、以及零豁免 `NmhPublics.tryCreateHandler` 反射覆盖测试。
  - 客户端：`npm run check`、`npm run build`（**核验 Vite 生产构建产物体积与确认 `MessageContainer.ts` / 292 个 `Msg*` 壳类已被 tree-shake 剔除**）、运行全部 `node --experimental-vm-modules --test tests/*.test.mjs`。
  - 关键联调回归清单：普通 1:1 RPC、迟到包零解码丢弃、20 处缓存 `NetPacket`（含 >64KB / >1MB 大包两段零拷贝）、全局/单接口限流回带 `requestId` 错误（验证 `requestWithRetry` 非末次不连弹 `Common_RequestTooFrequent_0000` Toast）、登录附带 9 推送（`requestId = 0`）、`MsgUserGetPublicInfoArray` 直返数组、聊天广播 + `MsgChatUpdateReadProgress` 分离（含评图委员发言）、多人战局 `MsgMpwExecuteWarOperation`（迷雾多视角隔离 + AI 自动回合隔离）、同账号双开标签页同步、心跳 `8_000 ms` 超时重连（非 `timeout` 不触发 `init()`）+ 断线 fail-fast 恢复 + 停服 `MsgCommonServerDisconnect` 优雅排空送达、`load(key, true)` single-flight 强制刷新、`afterCommit` 驱动的旧 Egret 列表/详情面板（`MpwJoinRoomListPanel`、`McrRoomInfoPanel`、`UserPanel` 等）无回归、服务端零 `0002` 与零错包日志。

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
1. **必须用 `Orleans.Runtime.RequestContext`，严禁裸 `AsyncLocal`，且消费即清除**：裸 `AsyncLocal` 不能稳定跨 Orleans Grain 激活传播；`RpcReplyContext` 须标记 `[Immutable, GenerateSerializer]`，在 `handleWithGuardAsync` 内 `Set` / `finally` 中 `Remove`，**并在 `_sendToConnection` 的 `tryConsumePendingReply` 成功后立即 `RequestContext.Remove(RpcReplyContext.Key)`**，切断主回包后 104 处 fire-and-forget 与 `Bot.cs` `Task.Run` 的过期上下文传播。
2. **连接级 `_pendingReplies` 上限 + `_limiterLock` + 重复 `requestId` 禁回显 + 禁 `MsgCommonError` 隐式放行**：`_pendingReplies` 放 `NetClientConnection` 上实现 $O(1)$ 清理并设 `MaxPendingReplies` 上限（超限回 `0005`）；`checkAndUpdateLimiter` 须加 per-connection 锁修复 `double[2]` 并发竞态；`DuplicateRequestId` 须以 **`requestId = 0`** 回 `0003`（或 `abort()`），严禁回显原 `requestId` 误杀合法请求；`_sendToConnection` 仅认 `msg.msgFieldNumber == ctx.ExpectedFieldNumber`。
3. **上行 `ReadOnlySpan<byte>` 须同步解析，畸形包走 `0004` 拒收（勿误报 `0002`）**：在 `OnWebSocketReceived` 中用 `TryExtractRequestPayload` + `NmhPublics.tryCreateHandler` 同步解析内层 `C` 切片（绝不跨 `await` 捕获 `ReadOnlySpan<byte>`），失败即在登记 `_pendingReplies` 前回 `0004`；M1 同步 `reserved 487;` 退役无 handler 的 `MsgGmDeleteSpmAllScoreAndReplay`，使反射覆盖测试 100% 零豁免。
4. **`BoundedChannel` 区分 `closeGracefully`/`abort` 与 `ArrayPool` 1 MB 上限**：务必移除 `lock` 外清 `_isSendingMsg = false` 的既有竞态。停服 `OnStopping` 广播 `MsgCommonServerDisconnect` 后必须调用 `closeGracefully()` 让单消费者泵排空并唯一调 `CloseAsync()`，只有队列满/心跳超时才调 `abort()`。`ArrayPool<byte>.Shared` 默认仅池化 ≤ 1 MB 数组，`> 64 KB` 大包走 TouchSocket `3.0.26` 原生两段零拷贝 `SendAsync(header4B, false)` + `SendAsync(payload.AsMemory(), true)`。
5. **前端对称直解 `decodeResponsePayload` 替代 `MessageContainer`**：`Manager.ts` 与 `WebsocketConnection.ts` 不再导入 `MessageContainer.ts` / `MsgMpwCommonHandleBoot.ts`，取消原 `_activeMessageData` 魔改；生产构建由 Vite 自动 tree-shake 整份 10,241 行 `MessageContainer.ts` 与 292 个壳类。
6. **用通用零耦合 `ctx.afterCommit` 兼容旧 Egret 查询通知，勿用 `subscribeAll` 桥**：`src/` 有 143 处 `Msg*Get*` 监听（含 31 个直接读 `payload.msg` 完整 `Msg*.S` 的回调，如 `MpwJoinRoomListPanel`、`McrRoomInfoPanel`），`afterCommit` 既保持 `ReadResource` 不 import `Notifications_Dispatcher`，又避免假造 Proto `S` 或改动旧面板；`ReadResource` 同时利用 `requestId` 实现真 single-flight 强制刷新并暴露 `getCacheKey` 适配 React `useSyncExternalStore`。
7. **重试 Toast 抑制与心跳 `timeout` 严格保护**：`Networks_Retry.requestWithRetry` 仅对限流 `Common_RequestTooFrequent_0000/0001` 退避重试且在非末次自动置 `suppressErrorToast: true`（防 `0000` 4 连弹），不对 15s `timeout` 5 连重试；M2 修复 `TimerModel` 心跳后，其 `catch` **仅**在 `error.kind === "timeout"`、仍为当前连接且 `checkCanAutoReconnect()` 为 `true` 时调 `Networks_Manager.init()`，绝不对 `"disconnected"` / `"not_connected"` / `"aborted"` 重置退避或覆写停服禁重连。
8. **`ProtoGenerator` 重编与验证陷阱**：修改 `index.ts` 后**必须先编译更新 `index.js`** 再运行 `publish.bat`；`publish.bat` 中间步骤失败仍可能退出码 `0`，务必人工检查完整输出与生成文件 diff（确认 `reserved 487;`、`NetProtocolMap.ts` 含 `encodeRequestPayload`/`decodeResponsePayload` 且剔除 10 个纯推送消息、且无 `requestId` 混入 `MessageCodes.ts`/`MessageContainer.ts`）。
9. **82 个纯无状态写命令用 `legacyRpcCommand`，查询类 `@deprecated reqXxx` 必须走 `Resource.load(key, true)`**：不要在 `Model`/`Provider` 中手写 82 份无状态透传包装；如 `UserPanel` 等直接调用 `reqUserGetPublicInfo(userId)` 期望强刷 Model，若只包 `void Networks_Manager.request(...).catch(() => {})` 会丢弃结果、UI 永不更新。
10. **先迁核心非旧 UI 调用方再迁旧壳，禁止 `toJson()` 读 `errorCode`，遵守 Windows PowerShell 5.1 与 Git 卫生**：先迁 M2 `MapPreviewActions`、M6 25 个 `Requesting*.ts` + `WarSessionController`、M7 `BwCursorView` + `WarSessionController` + `MapPreviewActions`，每次跑 `tests/internal-modules.test.mjs` 确保零反向依赖；收包走 $O(1)$ `getErrorCode()`，日志先判 `Logger.checkIsLogEnabled()` 并去 `+ 4`；PowerShell 5.1 用 `;` 不用 `&&`/`||`；`CommonProto.proto` edition `2024` 禁整文件读且 `reserved` 只用数字；禁手改生成文件（含 `src/networks/NetProtocolMap.ts`）；临时验证工程放仓库外并用后删除；未要求时勿 stage/commit。
