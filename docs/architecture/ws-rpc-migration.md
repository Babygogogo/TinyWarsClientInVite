# WebSocket RPC 全量落地设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录二进制帧头 WebSocket RPC 的线协议规范、握手校验、服务端 `INetService` 拆分与单次回复兜底、全量特例核查、客户端传输层与 28 个 Proxy/Gateway 改造、读模型单一写入归属、7 个 `BarrierAccessor` 删除方案、分阶段实施清单与自动化测试方案。  
> **前置假设**：[net-pre-rpc-fixes.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/net-pre-rpc-fixes.md)（Doc 1）全部 3 个 Phase 已完成并验收通过（客户端收包零 `toJson()`、异步回调异常隔离已到位、服务端 `.AsParallel()` 归零、3 个死消息已清理、`MessageContainer` 现为 290 条消息）。  
> **对齐状态**：已于 2026-12-25 完成三仓（`TinyWarsClientInVite`、`TinyWarsGameServerCs`、`TinyWarsExternals`）全量只读代码核查并对齐全部架构决策，可直接进入实施。  
> **实施进度**：Phase 1 已完成并验证通过（`TinyWarsExternals` 新增 `NetService_Dispatch_0000..0002`、`TinyWarsGameServerCs` 完成 4 字节帧头 / `"tw-rpc-v1"` 握手 / `INetService` 拆分与 `WebSocketRpcProtocolTests`）；Phase 2 已完成并验证通过（2026-12-26：服务端全解 0 警告 0 错误，280 个 `Nmh*.cs` / 全部 Grain 接口与实现 / 34 个战局执行器与 `Common.cs` / `RlwValidator` 全量切显式 `requestId` 与新 `INetService` API，移除 5 个 `[Obsolete] send(...)` 桥接重载，完成清单 E 全部 5 项特例修复并额外修复 `GrainReplayManager.cs:99` `MsgReplayGetSelfRating` -> `MsgReplaySetSelfRating` 错包 Bug，6 项静态归零检查全部 0 命中，Phase 1+2 xUnit 25/25 通过）；Phase 3 已完成并验证通过（2026-12-26：升级 `KestrelTestServer` / `TestDoubles` 及全部 6 个既有 Kestrel 测试类（34 用例），重构 `WebSocketRpcProtocolTests`（10 用例）并新增 `NetServiceRpcDispatchTests`（10 用例），服务端全解 0 警告 0 错误，`Twgs.MainServer.Tests` 63/63 全部通过）；Phase 4 已完成并验证通过（2026-12-26：客户端完成 `WebsocketConnection` `"tw-rpc-v1"` 子协议校验与 4 字节帧头收发、`Networks_Manager` `request` / `RpcResult` / `RpcError` / `unwrapRpc` / `addPushListeners` / `removePushListeners` 及移除 `MsgMpwCommonHandleBoot` 硬编码、`CachedDataAccessor` `fetchData` + Active Fetch Token 单一写入 + 仅 `0001` 在线重试、`TimerProxy` / `TimerModel` 9s 心跳 RPC 与 `_heartbeatGeneration`、`CommonProxy` / `CommonModel`、`GameConfigs_Gateway` / `GameConfigs_Provider`、`AppCore` 切 `addPushListeners`；保留 `@deprecated` 临时桥接供 Phase 5 分批删除）；Phase 5 已完成并验证通过（2026-12-26：`Networks_Manager.request` 支持直传预建 `C` 实例并新增 `mapRpcResult`；剩余全部 24 个网络 Proxy/Gateway 切 `async` + `Promise<RpcResult<...>>` 与零 `.toJson()` 请求构建、显式覆盖 `60_000ms`/`120_000ms` 超时与 `silentErrorToast`、按服务端实测补齐全部 98 条 Push 监听（含登录推送的 6 条 `Msg{Mmr,Mrr}Get*`）；20 个 Model/Provider 全量切 `fetchData` 单一写入、删除全部 7 个 `BarrierAccessor` 与 53 个 `updateOnFailed*`、修复 `RogueLike_Mains_Provider` 无变更重复写 IDB；彻底移除 Phase 4 全部 `@deprecated` 临时桥接：`Networks_Manager.{send,addListeners,removeListeners}`、`CachedDataAccessor.{reqData,updateOnRequestFailed}`、`ReadResource.updateOnRequestFailed`、`DomainReadModelRegistry.registerBarrierAccessor`；`npm run check` / `npm run build` / `npm run testEgretCircleRef` / 核心测试与跨仓 Push 校验全部通过）；Phase 6 自动化测试与静态/跨仓校验已完成并验证通过（2026-12-26：更新全部 14 个受影响的客户端测试文件及 2 个残留 stub 测试文件，并在 `tests/ws-rpc-manager.test.mjs` 新增 3 项静态归零 / 超时覆盖与 `silentErrorToast` / 98 条 Push 跨仓对齐回归护栏；`npm run check` 0 错误、`npm test` 686/686 全部通过、`npm run build` 与 `npm run testEgretCircleRef` 7/7 通过、服务端 `dotnet build` 0 警告 0 错误且 `Twgs.MainServer.Tests` 63/63 通过；待人工按第 6.3 节完成 6 项真实浏览器联调手测）。

---

## 1. 背景、目标与非目标（Goals & Non-Goals）

### 1.1 目标
1. 在现有 Kestrel 原生 WebSocket（详见 [kestrel-native-ws-migration.md](file:///d:/Project/TinyWars/TinyWarsClientInVite/docs/architecture/kestrel-native-ws-migration.md)）之上引入极简 **4 字节 `uint32` 小端 `requestId` 帧头** 与 `"tw-rpc-v1"` 子协议握手，**不修改 `CommonProto.proto` 与 `MessageContainer`**，完整保留服务端预编码 `NetPacket` 缓存。
2. 服务端完成 `INetService` 的 **`reply` / `push` / 复合多端扇出** 严格拆分，显式传递 `requestId`，并建立单次回复防双发与 `dispatchMessageAsync` 兜底回包不变量。
3. 客户端完成传输层、27 个网络 `*Proxy.ts` / `*Gateway.ts`（280 个 `req*` 函数）、`CachedDataAccessor` / `ReadResource` 的 **100% RPC 化**，兼容 363 个待淘汰旧 Egret Panel（不改写旧 Panel），**推进完毕后零老机制残留**。
4. 顺带消除发送端 47 处 `proto.toJson() -> MessageContainer.fromJson() -> encode()` 双重拷贝，并修复审计发现的 5 项服务端 RPC 兼容性特例/现存 Bug。

### 1.2 长期背景与显式非目标（Non-Goals）
- **长期背景**：前端 UI 正逐步重构为 React + Tailwind（不做 URL 路由），Egret 仅保留用于战场棋盘与地图预览。
- **零第三方依赖**：客户端仅使用原生 `DataView` / `Uint8Array`；服务端仅使用 .NET 10 原生 `BinaryPrimitives` / `ArrayPool` / `Channel`。
- **命名不动**：保持现有客户端 **17 个 `*Proxy.ts` + 11 个 `*Gateway.ts`** 的文件路径与导出符号不变，不重命名。
- **明确不做**：
  - 写操作自动重试
  - 流式 RPC
  - 服务端反向 RPC
  - 请求批处理打包协议
  - 中间件插件系统
  - 客户端模拟服务端限流队列
  - 在 `CommonProto.proto` / `MessageContainer` 中添加 `requestId` 字段
  - 重写 363 个待淘汰旧 Egret Panel

---

## 2. 线协议、二进制帧格式与握手校验

### 2.1 二进制帧格式规范

每条 WebSocket Binary 完整消息（单帧或分片重组后）均遵循固定二进制布局：

```text
+---------------------------+---------------------------------------+
| uint32 LE requestId (4 B) | MessageContainer Protobuf Bytes (N B) |
+---------------------------+---------------------------------------+
  byte[0..4)                  byte[4..)
```

- `FrameHeaderBytes = 4`。
- **`requestId == 0`**：服务端主动推送（Server Push，仅 S -> C 合法）。
- **`requestId >= 1`**：RPC 请求与响应（客户端单连接从 `1` 递增至 `0xFFFFFFFF` 后回绕到 `1`，**跳过 `0`**）。
- **零 Proto 改动**：不因 `requestId` 修改 `CommonProto.proto` 或 `MessageContainer`（无需重跑 `ProtoGenerator`）；同时规避了 `ProtoGenerator/index.ts` 中 `generateFilesForNetMessageCodes()` 与 `getMessageData()` 会把非 `Msg*` 字段误生成进 `MessageCodes.ts` 和联合返回值的问题。
- **完整保留预编码 `NetPacket` 缓存（实测共 13 个 Grain，19 个缓存字段/字典）**：

| # | Grain 文件 | 缓存字段（行号） | 消息类型 |
|---|------------|------------------|----------|
| 1 | `Twgs.Grains.Common/src/AutoTourneys/GrainAutoTourney.cs` | `_encodedMsgAtGetTourneyInfo` (L41)<br>`_encodedMsgAtGetFullMapInfo` (L42)<br>`_encodedMsgAtGetFullBracketInfo` (L43) | `MsgAtGetTourneyInfo`<br>`MsgAtGetFullMapInfo`<br>`MsgAtGetFullBracketInfo` |
| 2 | `Twgs.Grains.Common/src/AutoTourneys/GrainAutoTourneyManager.cs` | `_encodedMsgAtGetPhaseInfo` (L34) | `MsgAtGetPhaseInfo` |
| 3 | `Twgs.Grains.Common/src/Campaigns/GrainCampaignLeaderboard.cs` | `_encodedMsgCampaignGetCampaignLeaderboard` (L23)<br>`_encodedMsgCampaignGetCampaignMapLeaderboardDict` (L24) | `MsgCampaignGetCampaignLeaderboard`<br>`MsgCampaignGetCampaignMapLeaderboard` |
| 4 | `Twgs.Grains.Common/src/Leaderboards/GrainLbMrwRank.cs` | `_encodedRankList` (L36) | `MsgCommonGetRankList` |
| 5 | `Twgs.Grains.Common/src/Leaderboards/GrainLbSpmOverall.cs` | `_encodedMsgDictForLbSpmOverallGetTopDataArray` (L22) | `MsgLbSpmOverallGetTopDataArray` |
| 6 | `Twgs.Grains.Common/src/NormalMaps/GrainNormalMap.cs` | `_encodedMsgNormalMapGetBriefData` (L42)<br>`_encodedMsgMapGetRawData` (L43) | `MsgNormalMapGetBriefData`<br>`MsgMapGetRawData` |
| 7 | `Twgs.Grains.Common/src/NormalMaps/GrainNormalMapManager.cs` | `_encodedMsgMapGetMapTag` (L37)<br>`_encodedMsgNormalMapGetAllEnabledBriefDataVersions` (L38) | `MsgMapGetMapTag`<br>`MsgNormalMapGetAllEnabledBriefDataVersions` |
| 8 | `Twgs.Grains.Common/src/Replays/GrainReplayManager.cs` | `_encodedMsgCommonGetCoStatistics` (L31)<br>`_encodedMsgReplayGetAllInfoVersions` (L32) | `MsgCommonGetCoStatistics`<br>`MsgReplayGetAllInfoVersions` |
| 9 | `Twgs.Grains.Common/src/RogueLike/GrainRlwLeaderboard.cs` | `_encodedMsgRlwGetLeaderboard` (L22) | `MsgRlwGetLeaderboard` |
| 10 | `Twgs.Grains.Common/src/Rooms/GrainCcrRoom.cs` | `_encodedMsgCcrGetRoomStaticInfo` (L47) | `MsgCcrGetRoomStaticInfo` |
| 11 | `Twgs.Grains.Common/src/Rooms/GrainMcrRoom.cs` | `_encodedMsgMcrGetRoomStaticInfo` (L46) | `MsgMcrGetRoomStaticInfo` |
| 12 | `Twgs.Grains.Common/src/Rooms/GrainMfrRoom.cs` | `_encodedMsgMfrGetRoomStaticInfo` (L50) | `MsgMfrGetRoomStaticInfo` |
| 13 | `Twgs.Grains.Common/src/Users/GrainUser.cs` | `_encodedMsgUserGetPublicInfo` (L64)<br>`_encodedMsgUserGetBriefInfo` (L65) | `MsgUserGetPublicInfo`<br>`MsgUserGetBriefInfo` |

### 2.2 握手子协议校验（`"tw-rpc-v1"`）
- **客户端**：`new globalThis.WebSocket(url, ["tw-rpc-v1"])`；在 `open` 事件中校验 `socket.protocol === "tw-rpc-v1"`，不匹配则直接报错并销毁连接触发关闭回调。
- **服务端**（`Twgs.MainServer/src/Net/NetService.cs:170`）：在调用 `AcceptWebSocketAsync` 之前校验：
  ```csharp
  public const string RpcSubProtocol = "tw-rpc-v1";

  if (!context.WebSockets.WebSocketRequestedProtocols.Contains(RpcSubProtocol, StringComparer.Ordinal)) {
      this._logger.LogWarning("[NetService] Rejecting WS upgrade without required subprotocol {Protocol}, remoteIp={Ip}", RpcSubProtocol, clientIp);
      context.Response.StatusCode = StatusCodes.Status426UpgradeRequired;
      return;
  }

  using var webSocket = await context.WebSockets.AcceptWebSocketAsync(RpcSubProtocol);
  ```
- **完整 HTTP 握手状态码契约**：

| 请求条件 | HTTP 状态码 | 说明 |
|----------|-------------|------|
| `!isReady` 或 `isStopping` | `503 Service Unavailable` | 启动门控 / 优雅停机拒收 |
| 路径不是 `"/"` | `404 Not Found` | 仅接受根路径 |
| `!context.WebSockets.IsWebSocketRequest` | `400 Bad Request` | 拒绝普通 HTTP 请求 |
| `WebSocketRequestedProtocols` 不含 `"tw-rpc-v1"` | `426 Upgrade Required` | 拒绝老客户端裸帧连接 |
| 满足以上全部条件 | `101 Switching Protocols` | 响应头回传 `Sec-WebSocket-Protocol: tw-rpc-v1` |

### 2.3 入站帧边界、非法帧处理与 `MaxMessageBytes` 计算
- **`MaxFrameBytes` 定义**：`NetServiceOptions.MaxMessageBytes`（默认 `4 * 1024 * 1024`）语义为 **Protobuf 负载最大字节数**；线上最大二进制帧字节数为 `MaxFrameBytes = checked(MaxMessageBytes + FrameHeaderBytes)`（`4_194_308` 字节）。单帧路径与分片累加路径（`result.Count > MaxFrameBytes - fragmentWriter.WrittenCount`）均以 `MaxFrameBytes` 为边界，超限以 `WebSocketCloseStatus.MessageTooBig` 断连。
- **入站非法帧处理策略表**：

| 条件 | 日志级别 | 服务端动作 | 说明 |
|------|----------|------------|------|
| 完整二进制帧长度 `< 4`（含 0 字节） | `Warning` | `closeWithStatusAsync(InvalidPayloadData, "Frame shorter than 4-byte RPC header")` + 退出读循环 | 无法解析帧头 |
| `requestId == 0u`（C -> S） | `Warning` | `closeWithStatusAsync(PolicyViolation, "Client requestId must be non-zero")` + 退出读循环 | `0` 保留给服务端推送 |
| 同一连接并发重复 `requestId`（已在 `_inFlightRequests` 中） | `Warning` | `closeWithStatusAsync(PolicyViolation, "Duplicate in-flight requestId")` + 退出读循环 | 防止响应串号 |
| `InvalidProtocolBufferException` | `Warning` | `closeWithStatusAsync(InvalidPayloadData, "Invalid protobuf payload")` + 退出读循环 | 直接断连优于回 `MsgCommonError`：避免损坏流持续污染连接，且客户端立即将全部挂起 RPC 结算为 `"disconnected"` 并重连 |
| 超出 `MaxFrameBytes` | `Warning` | `closeWithStatusAsync(MessageTooBig, "Message too big")` + 退出读循环 | 防内存滥用 |

### 2.4 服务端零拷贝拼帧发送（`Channel<OutboundFrame>` + `ArrayPool<byte>.Shared`）
- 新增帧值类型（放在 `Twgs.Common/src/Net/` 或 `Twgs.MainServer/src/Net/`）：
  ```csharp
  public readonly record struct OutboundFrame(uint RequestId, byte[] Payload);
  ```
- `NetClientConnection._sendChannel` 从 `Channel<byte[]>` 升级为 `Channel<OutboundFrame>`（容量 `256`、`SingleReader = true`、`SingleWriter = false`、`FullMode = BoundedChannelFullMode.Wait`），维持原有原子状态机（`StateOpen` / `StateDraining` / `StateClosing`）、慢消费者判定与优雅停机刷盘不变量。
- **`runSendLoopAsync` 拼帧发送**：
  ```csharp
  var totalLength = FrameHeaderBytes + frame.Payload.Length;
  var sendBuffer  = ArrayPool<byte>.Shared.Rent(totalLength);
  try {
      BinaryPrimitives.WriteUInt32LittleEndian(sendBuffer.AsSpan(0, FrameHeaderBytes), frame.RequestId);
      frame.Payload.CopyTo(sendBuffer, FrameHeaderBytes);
      await this._webSocket.SendAsync(sendBuffer.AsMemory(0, totalLength), WebSocketMessageType.Binary, endOfMessage: true, this._sendCts.Token);
  } finally {
      ArrayPool<byte>.Shared.Return(sendBuffer);
  }
  ```
  - **关键**：`SendAsync` 必须传入 `sendBuffer.AsMemory(0, totalLength)`，绝不能传整个租用数组（`ArrayPool.Rent` 返回长度通常大于请求长度）。
  - 广播与预编码 `NetPacket` 缓存复用给 N 个连接时，只需在 `Channel` 中投递 N 个值类型 `OutboundFrame(0u, cached.bytes)`，**零额外 `byte[]` 堆分配**。
- **优雅停机推送**：`drainAndCloseAsync` 将 `MsgCommonServerDisconnect` 封装为 `new OutboundFrame(0u, disconnectPacket.bytes)` 入队（恒走 `requestId = 0`）。

### 2.5 协议与生命周期时序图

```mermaid
sequenceDiagram
    participant C as "Client (Networks_Manager)"
    participant WS as "WebsocketConnection"
    participant S as "Kestrel NetService"
    participant H as "NmhPublics / Grain"

    C->>WS: connect(url, ["tw-rpc-v1"])
    WS->>S: HTTP Upgrade (Sec-WebSocket-Protocol: tw-rpc-v1)
    S-->>WS: 101 Switching Protocols (tw-rpc-v1)
    WS-->>C: open (校验 protocol === "tw-rpc-v1")

    par 并发乱序 RPC
        C->>WS: sendFrame(1, MsgA.C)
        WS->>S: [01 00 00 00][MsgA.C]
        S->>H: handle(..., requestId: 1)
    and
        C->>WS: sendFrame(2, MsgB.C)
        WS->>S: [02 00 00 00][MsgB.C]
        S->>H: handle(..., requestId: 2)
    end

    H-->>S: reply(connId, 2, MsgB.S)
    S-->>WS: [02 00 00 00][MsgB.S]
    WS-->>C: resolve pending[2] (不触发 Push 监听)

    H-->>S: reply(connId, 1, MsgA.S)
    S-->>WS: [01 00 00 00][MsgA.S]
    WS-->>C: resolve pending[1]

    Note over C,S: NrlAll 全局限流命中
    C->>WS: sendFrame(3, MsgC.C)
    S-->>WS: [03 00 00 00][MsgCommonError(0001)]
    WS-->>C: resolve pending[3] = { ok:false, serverError, 0001 }

    Note over C,S: 服务端未捕获异常 / 漏回包兜底
    C->>WS: sendFrame(4, MsgD.C)
    S->>H: handle(..., requestId: 4) -> throws / returns without reply
    S-->>WS: [04 00 00 00][MsgCommonError(Dispatch_0000/0002)]
    WS-->>C: resolve pending[4] = { ok:false, serverError }

    Note over C,S: 服务端主动推送与优雅停机
    H-->>S: push / broadcast (requestId = 0)
    S-->>WS: [00 00 00 00][PushMsg.S]
    WS-->>C: 仅派发给 addPushListeners
    S-->>WS: [00 00 00 00][MsgCommonServerDisconnect]
```

---

## 3. 服务端架构设计（显式 `requestId` + `INetService` 拆分 + 单次回复兜底）

### 3.1 `INetService` 与 `INetClientConnection` 新契约

彻底移除旧的 5 个无区分 `send(...)` 重载，严格拆分为 **RPC 回包**、**服务端推送**、**多端/群发复合辅助** 与 **双角色辅助** 四组 API：

```csharp
public interface INetClientConnection {
    string           getIpAddress();
    ConnectionIdType getConnectionId();
    uint             getLastActivityTimestamp();
    void             setLastActivityTimestamp(uint timestamp);
    bool             checkAndUpdateLimiter(NetRequestLimiter limiter);
    void             sendFrame(uint requestId, NetPacket netPacket); // 内部底层发送原语
    bool             tryMarkRequestReplied(uint requestId);
    void             close();
}

public interface INetService {
    // ... 原有连接与用户映射查询方法保持不变 ...

    // 1. RPC 单发回包（仅允许 requestId > 0；重复 reply 自动拦截并记 Error）
    void reply(in ConnectionIdType connectionId, uint requestId, NetPacket msg);

    // 2. 服务端推送（恒写 requestId = 0）
    void push(in ConnectionIdType connectionId, NetPacket msg);
    void push(int userId, NetPacket msg);
    void push(in IEnumerable<ConnectionIdType> connectionIdArray, NetPacket msg);
    void push(in IEnumerable<int> userIdArray, NetPacket msg);
    void broadcast(NetPacket msg, bool usersOnly);

    // 3. 多端（MaxConnectionsPerUser = 5）与群发复合辅助
    void replyAndPushToOtherUserConnections(in ConnectionIdType connectionId, uint requestId, int userId, NetPacket msg);
    void replyAndPushToOtherUsers(in ConnectionIdType connectionId, uint requestId, in IEnumerable<int> userIds, NetPacket msg);
    void replyAndBroadcastToOthers(in ConnectionIdType connectionId, uint requestId, NetPacket msg, bool usersOnly);

    // 4. 双角色辅助（供 19 个同时被 RPC 与内部推送调用的 Grain 方法使用）
    void replyOrPush(ConnectionIdType? connectionId, uint requestId, int fallbackUserId, NetPacket msg);

    IServerConfigurationManager getServerConfigurationManager();
}
```

- **`reply` 行为**：校验 `requestId > 0`（若 `== 0` 记 Error 并拒绝，防止误把推送当回包）；查询连接，调用 `connection.tryMarkRequestReplied(requestId)`，仅首次返回 `true` 时调用 `connection.sendFrame(requestId, msg)`；重复调用拦截并记录 Error（含 `connectionId`、`userId`、`requestId`）。
- **`replyAndPushToOtherUserConnections`**：向 `connectionId` 调 `reply(connectionId, requestId, msg)`，向 `getUserConnectionIds(userId)` 中所有 `cid != connectionId` 调 `push(cid, msg)`。
- **`replyAndPushToOtherUsers`**：先对 `connectionId` 调 `reply(...)`，再遍历去重后的 `userIds` 对所有 `cid != connectionId` 调 `push(cid, msg)`。
- **`replyAndBroadcastToOthers`**：先对 `connectionId` 调 `reply(...)`，再向全部（或 `usersOnly`）连接中 `cid != connectionId` 调 `push(cid, msg)`。
- **`replyOrPush`**：
  - `connectionId is not null && requestId > 0u` -> `reply(connectionId, requestId, msg)`
  - `connectionId is not null && requestId == 0u` -> `push(connectionId, msg)`
  - `connectionId is null` -> `push(fallbackUserId, msg)`

### 3.2 单次回复追踪与 `dispatchMessageAsync` 兜底不变量

1. **`NetClientConnection` 在途请求追踪**：
   - 使用 `private readonly Lock _inFlightLock = new();` + `private readonly Dictionary<uint, bool> _inFlightRequests = [];`（受 `MaxConcurrentHandlersPerConnection = 32` 约束，最多 32 个条目，零额外节点分配）。
   - `tryRegisterInFlightRequest(uint requestId)`：读循环在反序列化通过后、`dispatchMessageAsync` 启动前调用；若键已存在返回 `false`（触发 `PolicyViolation` 断连）。
   - `tryMarkRequestReplied(uint requestId)`：若键不存在返回 `false`（请求已超时结束或未知，拦截并记 Error）；若已为 `true` 返回 `false`（防重复回包）；否则置 `true` 返回 `true`。
   - `completeInFlightRequest(uint requestId)`：`dispatchMessageAsync` 的 `finally` 中 `Remove(requestId, out var wasReplied)`。
   - **时序细节**：必须先在读循环同步完成 `tryRegisterInFlightRequest(requestId)`，再启动异步 `dispatchMessageAsync`，确保同连接后续帧到达时字典里已登记当前 `requestId`。
2. **`NrlAll` 全局限流回包**（`NetService.cs:330–352`）：
   - 在 Protobuf 反序列化**之前**先读取前 4 字节 `requestId`；若 `requestId == 0u` 直接断连；若限流未通过，直接调用 `connection.sendFrame(requestId, createCommonErrorPacket(ServerErrorCode.Common_RequestTooFrequent_0001))` 返回（不进入 `_inFlightRequests` 与 `dispatchMessageAsync`）。
3. **`NmhPublics.handle(...)` 与 3 类兜底回包**：
   - 通过 `TinyWarsExternals/utils/ErrorCodeGenerator/src/SrcServerErrorCode.ts` + `publish.bat` 新增 3 个服务端错误码（严禁手改 `ServerErrorCode.cs` / `ServerErrorCode.ts`）：
     - `NetService_Dispatch_0000`：handler 抛出未捕获非 `TinyWarsException` 异常
     - `NetService_Dispatch_0001`：未知或空 `MessageContainer` / 畸形空 `C` 子消息
     - `NetService_Dispatch_0002`：handler 正常返回但未完成 `reply`（漏回包）
   - `NmhPublics.handle(netService, clusterClient, connectionId, requestId, container)` 返回类型改为 `Task?`（移除末尾 `?? Task.CompletedTask;`）。
   - `dispatchMessageAsync` 的 `try/catch/finally` 逻辑：
     ```csharp
     try {
         var task = NmhPublics.handle(this, this._clusterClient, connectionId, requestId, container);
         if (task is null) {
             this._logger.LogWarning("[NetService] Unknown or empty message container connectionId={ConnectionId}, requestId={RequestId}", connectionId, requestId);
             this.reply(connectionId, requestId, createCommonErrorPacket(ServerErrorCode.NetService_Dispatch_0001));
             return;
         }
         await task;
     } catch (TinyWarsException ex) {
         this._logger.LogError(ex, "[NetService] TinyWarsException in handler connectionId={ConnectionId}, userId={UserId}, requestId={RequestId}, errorCode={ErrorCode}", connectionId, this.getUserId(connectionId), requestId, ex.errorCode);
         var code = ex.errorCode != ServerErrorCode.NoError ? ex.errorCode : ServerErrorCode.NetService_Dispatch_0000;
         this.reply(connectionId, requestId, createCommonErrorPacket(code));
     } catch (Exception ex) {
         this._logger.LogError(ex, "[NetService] Unhandled exception in handler connectionId={ConnectionId}, userId={UserId}, requestId={RequestId}", connectionId, this.getUserId(connectionId), requestId);
         this.reply(connectionId, requestId, createCommonErrorPacket(ServerErrorCode.NetService_Dispatch_0000));
     } finally {
         var wasReplied = connection.completeInFlightRequest(requestId);
         if (!wasReplied && this.getConnection(connectionId) is not null) {
             this._logger.LogError("[NetService] Handler exited without replying connectionId={ConnectionId}, userId={UserId}, requestId={RequestId}", connectionId, this.getUserId(connectionId), requestId);
             connection.sendFrame(requestId, createCommonErrorPacket(ServerErrorCode.NetService_Dispatch_0002));
         }
         connection.releaseHandlerSlot();
     }
     ```
   - **安全核实**：经全库扫描，所有 `Nmh*` 中仅 5 处 `_ =`、所有 Grain 中仅 23 处 `_ = ... connectionId`，**全部**为后台推送/校验器/二次扇出，**零**主回包采用 fire-and-forget；因此 `finally` 漏回包兜底不会误杀正常请求（唯一例外 `GrainUser.exeUserLogin` / `exeUserSilentLogin` 在 `connection is null` 时早退，此时连接已关不会误发）。

### 3.3 全量服务端改造面与特例核查清单

**总量统计（全库核实）**：
- `Twgs.MainServer/src/netMessageHandler/`：**280** 个 `Nmh*.cs` handler（363 处调用点）。
- `Twgs.Grains.Interfaces` / `Twgs.Grains.Common`：**234** 个需要 `requestId` 的 Grain 方法（跨 **35** 个接口；仅 `IGrainChatManager` 与 `IGrainWebhookManager` 无 RPC 回包方法）：
  - **222** 个已带 `connectionId` 且由 `Nmh*` 直接调用；
  - **3** 个已带 `connectionId` 的二跳方法：`IGrainMpwManager.{createMcwAndBroadcast, createCcwAndBroadcast, createMfwAndBroadcast}`（由 `Grain{Mcr,Ccr,Mfr}Room.exeStartWar` 调用）；
  - **9** 个当前**缺 `connectionId`** 的方法（需同时补 `connectionId` 与 `requestId`，见清单 A）。
- `Twgs.Common` 战局执行管线：`Executor.cs` + `Common.cs` + **34** 个操作执行器（见清单 D）。

#### 清单 A：原先未向 Grain 传递 `connectionId` 的 9 个方法（需补 `connectionId` + `requestId`）

| # | 调用处（`Nmh*.cs`） | Grain 接口方法 | 原实现位置 |
|---|---------------------|----------------|------------|
| 1 | `chat/NmhChatAddMessage.cs:95` | `IGrainChatPublicChannel.exeChatAddMessage` | `GrainChatPublicChannel.cs:34`（L61 `broadcast`） |
| 2 | `chat/NmhChatAddMessage.cs:139` | `IGrainChatPrivate.exeChatAddMessage` | `GrainChatPrivate.cs:40`（L70–71 `send(userId)`） |
| 3 | `chat/NmhChatAddMessage.cs:171` | `IGrainChatMapReview.exeChatAddMessage` | `GrainChatMapReview.cs:35`（L64, L75 `send(userId)`） |
| 4 | `multiMatchRoom/NmhMmrSetMaxConcurrentCount.cs:49` | `IGrainMmrManager.exeMmrSetMaxConcurrentCount` | `GrainMmrManager.cs:160`（L223 `send(userId)`） |
| 5 | `multiMatchRoom/NmhMmrSetBannedNormalMapIdArray.cs:48` | `IGrainMmrManager.exeMmrSetBannedNormalMapIdArray` | `GrainMmrManager.cs:248`（L297 `send(userId)`） |
| 6 | `multiMatchRoom/NmhMmrSetBootTimerDaysRange.cs:48` | `IGrainMmrManager.exeMmrSetBootTimerDaysRange` | `GrainMmrManager.cs:324`（L373 `send(userId)`） |
| 7 | `multiRankRoom/NmhMrrSetMaxConcurrentCount.cs:65` | `IGrainMrrManager.exeMrrSetMaxConcurrentCount` | `GrainMrrManager.cs:164`（L243 `send(userId)`） |
| 8 | `multiRankRoom/NmhMrrSetBannedNormalMapIdArray.cs:48` | `IGrainMrrManager.exeMrrSetBannedNormalMapIdArray` | `GrainMrrManager.cs:268`（L319 `send(userId)`） |
| 9 | `multiRankRoom/NmhMrrSetBootTimerDaysRange.cs:48` | `IGrainMrrManager.exeMrrSetBootTimerDaysRange` | `GrainMrrManager.cs:346`（L397 `send(userId)`） |

#### 清单 B：原先用 `send(userId)` / `send(userIds)` / `broadcast` 当主回包的全部位置

**1) `Nmh*.cs`（11 个文件，13 处主回包）**：

| # | 文件与行号 | 原写法 | 目标写法 |
|---|------------|--------|----------|
| 1 | `chat/NmhChatDeleteMessage.cs:47, 57` | `broadcast(response, true)` | `replyAndBroadcastToOthers(connectionId, requestId, response, true)` |
| 2 | `chat/NmhChatUpdateReadProgress.cs:120` | `send(requesterUserId, ...)` | `replyAndPushToOtherUserConnections(connectionId, requestId, requesterUserId, ...)` |
| 3 | `gameMaster/NmhGmSetUserPrivilege.cs:121, 123, 124` | 自改：`send(requesterUserId)`；改他人：`send(conn)` + `send(target)` | 自改：`replyAndPushToOtherUserConnections(conn, reqId, requesterUserId, ...)`；改他人：`reply(conn, reqId, ...)` + `push(targetUserId, ...)` |
| 4 | `user/NmhUserSetAvatarId.cs:46` | `send(requesterUserId, ...)` | `replyAndPushToOtherUserConnections(...)` |
| 5 | `user/NmhUserSetCoBgmSettings.cs:67` | `send(requesterUserId, ...)` | `replyAndPushToOtherUserConnections(...)` |
| 6 | `user/NmhUserSetDiscordInfo.cs:57` | `send(requesterUserId, ...)` | `replyAndPushToOtherUserConnections(...)` |
| 7 | `user/NmhUserSetMapEditorAutoSaveTime.cs:52` | `send(requesterUserId, ...)` | `replyAndPushToOtherUserConnections(...)` |
| 8 | `user/NmhUserSetMapRating.cs:75` | `send(requesterUserId, ...)`（L62 同值分支已是 `send(conn)`） | L75：`replyAndPushToOtherUserConnections(...)`；L62：`reply(...)` |
| 9 | `user/NmhUserSetNickname.cs:46` | `send(requesterUserId, ...)`（L49 失败分支已是 `send(conn)`） | L46：`replyAndPushToOtherUserConnections(...)`；L49：`reply(...)` |
| 10 | `user/NmhUserSetSceneBgmSettings.cs:50` | `send(requesterUserId, ...)` | `replyAndPushToOtherUserConnections(...)` |
| 11 | `user/NmhUserSetSettings.cs:64` | `send(requesterUserId, ...)` | `replyAndPushToOtherUserConnections(...)` |

> 注：`mapEditor/NmhMeSubmitNormalMap.cs:186` 的 `send(requesterUserId, MsgMeGetMapDataTimestamp)` 为二次同步推送（主回包已在 L136/L169 发给 `connectionId`），改为 `push(requesterUserId, ...)`。

**2) `Twgs.Grains.Common` 与 `Twgs.Common`（21 个文件，42 处主回包）**：

| # | 文件 | 行号与方法 | 目标 API |
|---|------|------------|----------|
| 1 | `Twgs.Common/src/warOperations/executors/Executor.cs` | L180 `sendResponseForError` | `replyOrPush(connectionId, requestId, userId, ...)` |
| 2 | `Twgs.Common/src/warOperations/executors/utils/Common.cs` | L78, L100 `postProcessMpwWarOperation` | 见清单 D（`replyAndPushToOtherUserConnections` / `push`） |
| 3 | `AutoTourneys/GrainAutoTourney.cs` | L766 `exeAtRegister` | `replyAndPushToOtherUserConnections` |
| 4 | `Chat/GrainChatMapReview.cs` | L64, L75 `exeChatAddMessage` | `replyAndPushToOtherUsers`（发起者可能是 `toTarget` 或 MapCommittee 成员，去重后按 `connectionId` 精确回包） |
| 5 | `Chat/GrainChatPrivate.cs` | L70, L71 `exeChatAddMessage` | `replyAndPushToOtherUsers` |
| 6 | `Chat/GrainChatPublicChannel.cs` | L61 `exeChatAddMessage` | `replyAndBroadcastToOthers(..., true)` |
| 7 | `Mails/GrainMailManager.cs` | L288 `exeMailDeleteMail`, L312 `exeMailSetIsNew` | `replyAndPushToOtherUserConnections` |
| 8 | `Replays/GrainReplayManager.cs` | L125 `exeReplaySetSelfRating` | `replyAndPushToOtherUserConnections` |
| 9 | `Rooms/GrainAtrRoom.cs` | L208 `exeAtrSetBannedCoIdArray`, L284 `exeAtrSetSelfSettings` | `replyAndPushToOtherUsers` |
| 10 | `Rooms/GrainCcrRoom.cs` | L162 `exeChatAddMessage`, L293 `exeDeleteRoom` | `replyAndPushToOtherUsers` |
| 11 | `Rooms/GrainCcrRoom.cs` | L349 `exeExitRoom` | `replyAndPushToOtherUserConnections` |
| 12 | `Rooms/GrainMcrRoom.cs` | L161 `exeChatAddMessage`, L292 `exeDeleteRoom` | `replyAndPushToOtherUsers` |
| 13 | `Rooms/GrainMcrRoom.cs` | L348 `exeExitRoom` | `replyAndPushToOtherUserConnections` |
| 14 | `Rooms/GrainMfrRoom.cs` | L165 `exeChatAddMessage`, L296 `exeDeleteRoom` | `replyAndPushToOtherUsers` |
| 15 | `Rooms/GrainMfrRoom.cs` | L352 `exeExitRoom` | `replyAndPushToOtherUserConnections` |
| 16 | `Rooms/GrainMmrManager.cs` | L223, L297, L373（3 个 `exeMmrSet*`） | `replyAndPushToOtherUserConnections` |
| 17 | `Rooms/GrainMmrRoom.cs` | L202, L278 | `replyAndPushToOtherUsers` |
| 18 | `Rooms/GrainMrrManager.cs` | L243, L319, L397（3 个 `exeMrrSet*`） | `replyAndPushToOtherUserConnections` |
| 19 | `Rooms/GrainMrrRoom.cs` | L202, L278 | `replyAndPushToOtherUsers` |
| 20 | `Users/GrainUser.cs` | L824, L886, L963, L1097, L1127, L1163, L1246 | `replyAndPushToOtherUserConnections` |
| 21 | `Wars/GrainMpwWar.cs` | L281 `exeChatAddMessageToWarAndTeam` | `replyAndPushToOtherUsers` |
| 22 | `Wars/GrainMpwWar.cs` | L353, L651, L690, L745 | `replyAndPushToOtherUserConnections` |

*(注：上表 `GrainCcrRoom`/`GrainMcrRoom`/`GrainMfrRoom`/`GrainMpwWar` 按逻辑拆分显示共 22 行，对应 21 个文件；其余 `GrainUser.cs:194` `MsgUserLogout` 与 `GrainMpwManager.cs:135,160,190,217,245,270` `MsgMpwCommonBroadcastGameStart` 均为纯推送，直接改 `push`。）*

#### 清单 C：19 个双角色公共 Grain 方法、7 个私有辅助方法与登录 9 条后台推送

**1) 19 个公共双角色方法（全部改用 `replyOrPush`；内部触发与登录推送恒传 `requestId = 0u`）**：
- `IGrainAutoTourney`（5）：`exeAtGetRegistrationInfo`、`exeAtGetTourneyInfo`、`exeAtGetFullBracketInfo`、`exeAtGetFullMapInfo`、`exeAtGetUserArray`
- `IGrainAutoTourneyManager`（2）：`exeAtGetGlobalSettings`、`exeAtGetPhaseInfo`
- `IGrainBroadcastManager`（1）：`exeGetAllMessageIdArray`（登录推送 `GrainUser.cs:702, 776`）
- `IGrainCampaign`（1）：`exeCampaignGetMapTimestamp`（`GrainCampaign.cs:216` 二次推送传 `0u`）
- `IGrainMmrManager`（3）：`exeMmrGetMaxConcurrentCount`、`exeMmrGetBannedNormalMapIdArray`、`exeMmrGetBootTimerDaysRange`（登录推送 `GrainUser.cs:699-701, 773-775`）
- `IGrainMrrManager`（3）：`exeMrrGetMaxConcurrentCount`、`exeMrrGetBannedNormalMapIdArray`、`exeMrrGetBootTimerDaysRange`（登录推送 `GrainUser.cs:696-698, 770-772`）
- `IGrainNormalMapManager`（1）：`exeMmGetReviewingMaps`（登录推送 `GrainUser.cs:704, 778` 与 `NmhMmAddIgnoredReviewingMap.cs:58` 均传 `0u`）
- `IGrainRlwCampaign`（1）：`exeRlwGetMapTimestamp`（`GrainRlwCampaign.cs:272` 二次推送传 `0u`）
- `IGrainUser`（2）：`exeUserGetPublicInfo`（`NmhUserGetPublicInfoArray.cs:50`、`NmhGmSetUserPrivilege.cs:126`、`GrainUser.cs:1082` 均传 `0u`）、`exeUserGetBriefInfo`（`GrainUser.cs:1083` 传 `0u`）

**2) 7 个私有双角色辅助方法（仅传 `uint requestId = 0u` 区分 RPC 回复与内部推送）**：
- `GrainCampaignManager._exeCmGetDesigningCampaignIdArray` (L85)
- `GrainRlwCampaignManager._exeRmGetDesigningCampaignIdArray` (L90)
- `Grain{Ccr,Mcr,Mfr}Room.sendRoomPlayerInfo(string connectionId)`（L957 / L956 / L1003）
- `GrainMpwWar.sendWatchOutgoingInfo` (L1587) & `sendWatchIncomingInfo` (L1619)

**3) 登录后台推送（已核实精确为 9 条，均在 `!isAutoRelogin` 时触发，`requestId = 0u`）**：
- 入口：`NmhUserLogin` -> `GrainUser.exeUserLogin` (L695–L705) 与 `NmhUserSilentLogin` -> `GrainUser.exeUserSilentLogin` (L769–L779)。*(注：无 `NmhUserLoginAsGuest`；`NmhUserRegister` 不自动登录，零后台推送；顶号淘汰连接 `evictedConnectionIds` 推送 `MsgUserLogout` 走 `push`。）*
- 8 条无条件推送：`MsgMailGetAllMailArray`、`MsgMrrGetMaxConcurrentCount`、`MsgMrrGetBannedNormalMapIdArray`、`MsgMrrGetBootTimerDaysRange`、`MsgMmrGetMaxConcurrentCount`、`MsgMmrGetBannedNormalMapIdArray`、`MsgMmrGetBootTimerDaysRange`、`MsgBroadcastGetAllMessageIdArray`。
- 1 条条件推送（仅 `getIsMapCommittee() is true`）：`MsgMmGetReviewingMaps`。

#### 清单 D：战局执行管线与 `WarOpReplyContext` 设计
- 链路：`NmhMpwExecuteWarOperation.cs:59` -> `GrainMpwWar.exeMpwExecuteWarOperation` (L828–L859) -> `reviseAndExecute` (L1187–L1211) -> `Executor.executeAndRespond` (L78–L167) -> **34** 个操作执行器（8 `Player*` + 7 `System*` + 19 `Unit*`，共 **38** 处调用 `Common.postProcessMpwWarOperation`；执行器内部**零**直接 `netService.send`）-> `Common.postProcessMpwWarOperation` (L50–L131)。
- **轻量上下文结构**：
  ```csharp
  public readonly record struct WarOpReplyContext(
      string RequesterConnectionId,
      int    RequesterUserId,
      uint   RequestId
  );
  ```
- **最小改动策略**：将 34 个执行器的 `INetService` 参数改为透传 `WarOpDispatchContext(INetService NetService, WarOpReplyContext? ReplyContext)`（或在 `Executor.cs` 统一执行 `Common.postProcessMpwWarOperation`）。
- **迷雾缓存与按队伍分包安全逻辑**（`Common.cs:68–105`）：
  - 因为 `requestId` 在 4B 帧头不在 Protobuf 中，`TeamsAndMessage` 缓存的 `NetPacket` **无需修改、零额外编码、完美兼容 2v2/观战命中缓存场景**！
  - 遍历 `(userId, teamIndexes)` 时：
    - 若 `replyContext is { } ctx && userId == ctx.RequesterUserId`：调用 `netService.replyAndPushToOtherUserConnections(ctx.RequesterConnectionId, ctx.RequestId, userId, encodedMessage)`；
    - 否则（其他玩家与观战者）：调用 `netService.push(userId, encodedMessage)`。
- **自动推演与副作用**：`_checkAndHandleAutoAction()` (L1175) 传 `replyContext: null`，保证 AI/系统/投降/踢人/结束战局等所有连锁操作以及 `broadcastMpwCommonGetWarTimestamp`、`IGrainMailManager` 通知全部恒走 `requestId = 0`。

#### 清单 E：审计发现的 5 个必修服务端 RPC 兼容性特例 / 现存 Bug

| # | 位置 | 问题描述 | 必改方案 |
|---|------|----------|----------|
| 1 | `NmhAtSetBootTimer.cs:64` | **现存 Bug**：`sendResponseForError` 误填 `response.MsgAtSetName` 而非 `response.MsgAtSetBootTimer`，会导致客户端 RPC 类型校验报 `protocolError`。 | 修正为 `(response.MsgAtSetBootTimer ??= new()).S ??= new()`。 |
| 2 | `GrainMpwWar.cs:843-852` + `Executor.cs:86-149` | **现存重复回包 Bug**：`Executor.executeAndRespond` 返回 `null` 前已发一次真实错误回包，`GrainMpwWar.cs:850` 又发第二次 `..._0003`，会被单次回复防线拦截或误报。 | 移除 `GrainMpwWar.cs:850` 的重复错误发送（确保 `Executor` 所有 `return null` 分支均已回包，并由 `dispatchMessageAsync` 兜底）。 |
| 3 | `NmhGmUpdateReplayInfo.cs:51-64` | **0..N 流式回包 + 缺 `try/finally`**：无更新时发 0 包，多更新时发 N 包，抛异常会永久锁死 `isGenerating = true`。（`NmhGmGenerateReplayStatistics.cs:67,74` 同缺 `try/finally`。） | 加 `try/finally` 释放标志位；循环结束后统一发**单次** `reply(connectionId, requestId, response)`（填入最后更新的 `replayId` 或 `0`）。 |
| 4 | `NmhMeSubmitNormalMap.cs:157` | **全库唯一跨 `Nmh` 调用**：内部合成 `MsgChatAddMessage.C` 调 `.handle(...)`，若复用 `requestId` 会撞号并被拦截。 | 必须显式传 `requestId: 0u` 走纯推送语义（或直接调用 `IGrainChatMapReview.exeChatAddMessage(..., connectionId: null, requestId: 0u)`）。 |
| 5 | `NmhUserGetPublicInfoArray.cs:45-52` | 主回包 `MsgUserGetPublicInfoArray.S` 后扇出最多 999 个 `MsgUserGetPublicInfo.S`。 | 主回包走 `reply(connectionId, requestId, ...)`；L50 扇出调用恒传 `requestId: 0u` 走 `push`。 |

---

## 4. 客户端架构设计（传输层 + 28 个 Proxy/Gateway + 读模型全量切 RPC）

### 4.1 彻底删除的老机制清单（零残留）
- `Networks_Manager.send(...)`、旧 `addListeners(...)` / `removeListeners(...)`、`MsgListener` 旧类型
- `CommonProxy._onMsgCommonError` 空桩（`src/common/model/CommonProxy.ts:18–20`）
- `src/networks/Manager.ts:115–116` 硬编码 `instanceof MsgMpwCommonHandleBoot`
- 全部 **7 个 `BarrierAccessor`**（见第 4.5 节）及 `AppSessions_DomainReadModelRegistry.registerBarrierAccessor`（`src/appSessions/DomainReadModelRegistry.ts:67–92`）
- 全部 **53 个 `updateOnFailed*`**（51 个 `updateOnFailedMsg*` + 2 个 `updateOnFailedMpwWatch*`）及 1 处注释调用（`src/campaigns/mains/Gateway.ts:159`），分布于 **19 个文件**（核计 `1+1+6+2+2+2+2+2+2+1+6+1+3+4+7+2+3+3+3 = 53`）：
  - `src/autoTourneys/rooms/Provider.ts` (1)、`src/broadcasts/Provider.ts` (1)、`src/campaigns/mains/Provider.ts` (6)、`src/campaigns/managements/Provider.ts` (2)、`src/coopCustomRoom/model/CcrModel.ts` (2)、`src/leaderboard/model/LeaderboardModel.ts` (2)、`src/mapEditors/models/MeModel.ts` (2)、`src/multiCustomRoom/model/McrModel.ts` (2)、`src/multiFreeRoom/model/MfrModel.ts` (2)、`src/multiMatchRoom/model/MmrModel.ts` (1)、`src/multiPlayerWar/model/MpwModel.ts` (6)、`src/multiRankRoom/model/MrrModel.ts` (1)、`src/normalMap/model/NormalMapModel.ts` (3)、`src/replayWar/model/RwModel.ts` (4)、`src/rogueLike/mains/Provider.ts` (7)、`src/rogueLike/managements/Provider.ts` (2)、`src/singlePlayerMode/model/SpmModel.ts` (3)、`src/users/Model.ts` (3)、`src/watchWar/model/WwModel.ts` (3，含 `updateOnFailedMpwWatchGetIncomingInfo` 与 `updateOnFailedMpwWatchGetOutgoingInfo`)。
- 发送端 **47 处 `.toJson()` + `MessageContainer.fromJson()`** 双重拷贝（改用 `new MessageContainer()` + `createIfNotExistsMsgXxx().createIfNotExistsC()` 直建）。

### 4.2 `WebsocketConnection` 与 `Networks_Manager` 新 API

#### `WebsocketConnection`（`src/networks/WebsocketConnection.ts`）
- 握手：`new globalThis.WebSocket(url, ["tw-rpc-v1"])`；`_onWebSocketConnectionOpened()` 校验 `this._socket?.protocol === "tw-rpc-v1"`，不匹配则记 Error 并走 `_onWebSocketConnectionError()`。
- 发包：`sendFrame(requestId: number, payload: Uint8Array): void`：用 `new Uint8Array(4 + payload.byteLength)` + `new DataView(frame.buffer).setUint32(0, requestId, true)` 写入 4B 小端头并 `frame.set(payload, 4)` 发送。
- 收包：`callbackOnConnectionData: (connection, requestId: number, container: MessageContainer) => void`：
  - 若 `rawBytes.byteLength < 4`，记 Warn 并销毁连接触发关闭回调（重连）。
  - `const requestId = new DataView(rawBytes.buffer, rawBytes.byteOffset, 4).getUint32(0, true);`
  - `const container = MessageContainer.decode(rawBytes.subarray(4));`
  - 日志继续受 `Logger.isLogEnabled()` 保护（收发双端在生产环境均为零 `toJson()`）。

#### `Networks_Manager`（`src/networks/Manager.ts`）核心类型与 API

```ts
export type RpcFailureReason =
    | "serverError"
    | "notConnected"
    | "disconnected"
    | "timeout"
    | "protocolError";

export type RpcResult<T> =
    | { readonly ok: true; readonly data: T }
    | { readonly ok: false; readonly reason: "serverError"; readonly errorCode: Utils_ServerErrorCode.ServerErrorCode; readonly data?: T }
    | { readonly ok: false; readonly reason: Exclude<RpcFailureReason, "serverError">; readonly errorCode?: undefined; readonly data?: undefined };

export type RpcRequestOptions = {
    readonly timeoutMs?        : number;   // 默认 15_000
    readonly silentErrorToast? : boolean;  // 默认 false
};

export type RequestMapping = {
    [M in NonNullable<ReturnType<MessageContainer["getMessageData"]>> as
        M extends { getC(): unknown } ? ReturnType<M["getSchemaName"]> : never
    ]: NonNullable<ReturnType<Extract<M, { getC(): unknown }>["getC"]>>;
};

export function request<K extends keyof RequestMapping>(
    msgName  : K,
    buildC   : (c: RequestMapping[K]) => void,
    options? : RpcRequestOptions,
): Promise<RpcResult<ResponseMapping[K]>>;

export function unwrapRpc<T>(result: RpcResult<T>): T; // 可选辅助：失败时 throw RpcError
export function isConnected(): boolean;
export function addPushListeners(listeners: MsgListener[], thisObject?: unknown): () => void;
export function removePushListeners(listeners: MsgListener[], thisObject?: unknown): void;
```

- **永不 reject 契约**：业务错误、限流、未连接、断连、超时、协议错误一律 `resolve` 为 `{ ok: false, ... }`，彻底杜绝 363 个旧 Egret Panel 裸调时触发 `AppCore.ts` 的 `unhandledrejection` 弹窗和私聊管理员。
- **直建零拷贝编码**：`request(msgName, buildC, options)` 内部执行：
  ```ts
  const container = new MessageContainer();
  const c = (container as Record<string, () => { createIfNotExistsC(): unknown }>)[`createIfNotExists${msgName}`]().createIfNotExistsC();
  buildC(c as RequestMapping[K]);
  const encoded = container.encode();
  ```
  *(或更强类型安全地用一张轻量的 `MessageContainerBuilderMap` 映射表，避免字符串拼接下标访问；无论哪种方式都完全绕开 `toJson()` 与 `MessageContainer.fromJson()`！)*
- **`requestId` 分配**：每次新建连接时从 `1` 开始，递增函数：`const id = _nextRequestId; _nextRequestId = id === 0xFFFFFFFF ? 1 : id + 1; return id;`（永不产出 `0`）。
- **在途请求与断连结算不变量**：
  - 未连接调用：触发 `_feedbackHandler?.onSendWhileDisconnected?.()`，立即 `resolve({ ok: false, reason: "notConnected" })`。
  - 超时（默认 `15_000ms`）：从 `_pendingRpcMap` 删除条目，立即 `resolve({ ok: false, reason: "timeout" })`；若迟到响应随后抵达，记 Debug/Warn 忽略，绝不派发给 Push 监听器。
  - 断连 / `resetConnection` / `destroyConnection`：**先**快照并清空 `_pendingRpcMap`、清除全部计时器，**再**逐一 `resolve({ ok: false, reason: "disconnected" })`（防回调同步重入）。
  - 收到 `requestId > 0`：仅路由给 `_pendingRpcMap.get(requestId)`：
    - 校验 `msgName === entry.expectedMsgName` 或 `msgName === "MsgCommonError"`（不匹配则 `resolve({ ok: false, reason: "protocolError" })`）；
    - 使用 Doc 1 的 `getResponseErrorCode(sData)`：若 `errorCode > 0`，当 `!entry.silentErrorToast && errorCode !== Common_RequestTooFrequent_0001` 时调用 `_feedbackHandler?.onServerError?.(errorCode)`，然后 `resolve({ ok: false, reason: "serverError", errorCode, data: msgName === entry.expectedMsgName ? sData : undefined })`；
    - 否则（无错误码）`resolve({ ok: true, data: sData })`。
  - 收到 `requestId === 0`：仅路由给 `pushDispatcher.dispatchWithContainer(container)`（保持 Doc 1 的同步/异步异常隔离与 `MsgCommonServerDisconnect` 关闭自动重连逻辑）。
- **`silentErrorToast` 替换硬编码**：`MpwProxy.reqMpwCommonHandleBoot` 显式传 `{ silentErrorToast: true }`，删除 `Manager.ts:115–116` 中的 `instanceof MsgMpwCommonHandleBoot`。

#### 超时时间显式覆盖清单（覆盖默认 `15_000ms`）

| 超时值 | 函数清单 | 原因 |
|--------|----------|------|
| `9_000ms` | `TimerProxy.reqCommonHeartbeat` | 小于 10s 心跳周期，确保超时先于下一拍 tick |
| `60_000ms` | `Users_Proxy.reqUserRequestEmailVerificationCode`、`reqUserRequestPasswordVerificationCode` | 服务端同步等待 Gmail SMTP（`SmtpTimeoutMs = 15_000ms`），叠加网络 RTT 必超 15s |
| `60_000ms` | 批量数组同步：`NormalMapProxy.reqNormalMapGetBriefDataArray`、`reqNormalMapGetAllEnabledBriefDataVersions`；`RwProxy.reqReplayGetReplayInfoArray`、`reqReplayGetAllInfoVersions`；`SpmProxy.reqSpmGetWarSaveSlotFullDataArray`；`Campaigns_Mains_Gateway.reqCampaignGetMapRawDataArray`；`RogueLike_Mains_Gateway.reqRlwGetMapRawDataArray`；`MeProxy.reqMeGetMapDataArray`；`Chat_Gateway.reqGetAllMessages`；`Users_Proxy.reqUserGetPublicInfoArray` | 无分片全量下载/7 路 Grain 扇出/最多 999 用户扇出，冷缓存易大包慢响应 |
| `60_000ms` | 大型战局/回放/地图上传下载与校验：`Campaigns_Mains_Gateway.reqCampaignValidateWar`、`reqCampaignSaveWar`、`reqCampaignGetMapRawData`；`SpmProxy.reqSpmValidateSrw`、`reqSpmSave{Scw,Sfw,Srw}`、`reqSpmCreateSfw`、`reqSpmGetReplayData`、`reqSpmGetWarSaveSlotFullData`；`RogueLike_Mains_Gateway.reqRlwSubmitLevelClear`、`reqRlwSaveWar`、`reqRlwGetUserSaveFullData`、`reqRlwGetMapRawData`；`RwProxy.reqReplayGetData`；`MfrProxy.reqCreateRoom`；`MpwProxy.reqMpwCommonGetHalfwayReplayData`、`reqMpwCommonContinueWar`、`reqMpwCommonSyncWar`；`WwProxy.reqWatchContinueWar`；`MeProxy.reqMeSubmitNormalMap`、`reqMeGetMapData`；`NormalMapProxy.reqMmReviewMap`、`reqGetMapRawData`；`Campaigns_Managements_Gateway.reqCmSetCampaignMapRawData`；`RogueLike_Managements_Gateway.reqRmSetLevelMapRawData`；`CommonProxy.reqCommonGetCoStatistics` | 涉及大二进制传输、gzip 编解码、冷 Grain 激活、全量地图合法性校验或全库统计 |
| `120_000ms` | `GmProxy.reqGmUpdateReplayInfo` *(注：客户端 `GmProxy` 无 `reqGmGenerateReplayStatistics`)* | GM 全量回放重算扫描 |

### 4.3 全量服务端推送消息清单（`addPushListeners` 注册核查，共 **98** 条活跃 Push）

> 经全库逐调用点审计并与服务端 `TinyWarsGameServerCs` 交叉核实，服务端可能以 `requestId = 0` 下发的全部活跃 Push 消息共 **98** 条（**9** 条纯 Push [不含仅由 `NrlAll` 全局限流与 `dispatchMessageAsync` 兜底以 `requestId > 0` 返回的 `MsgCommonError`] + **89** 条既可作 RPC 回包又可能被服务端推送/多端同步的双路径消息），分布于 **22** 个客户端文件。*(较早期盘点补齐 `GrainUser.cs:696-701,770-775` 登录推送的 6 条 `Msg{Mmr,Mrr}Get{MaxConcurrentCount,BannedNormalMapIdArray,BootTimerDaysRange}`。)* Doc 1 清理后原有 **282** 条全局监听：扣除 `MsgCommonError`（1 条，转入 RPC 错误结果）与下表 **98** 条 Push 监听后，其余 **183** 条纯请求-响应消息全部移除全局监听！

| 注册归属文件 | 必须保留的 `requestId === 0` Push 消息 | 数量 |
|--------------|----------------------------------------|-----:|
| `src/appSessions/AppCore.ts` | `MsgCommonServerDisconnect` | 1 |
| `src/autoTourneys/mains/Gateway.ts` | `MsgAtGetGlobalSettings`、`MsgAtGetPhaseInfo`、`MsgAtGetTourneyInfo`、`MsgAtGetFullBracketInfo`、`MsgAtGetFullMapInfo`、`MsgAtGetRegistrationInfo`、`MsgAtGetUserArray`、`MsgAtRegister` | 8 |
| `src/autoTourneys/rooms/Gateway.ts` | `MsgAtrDeleteRoomByServer`（纯 Push）、`MsgAtrGetJoinedRoomIdArray`、`MsgAtrGetRoomPublicInfo`、`MsgAtrSetBannedCoIdArray`、`MsgAtrSetSelfSettings` | 5 |
| `src/broadcasts/Gateway.ts` | `MsgBroadcastGetAllMessageIdArray`（登录+广播） | 1 |
| `src/campaigns/mains/Gateway.ts` | `MsgCampaignGetScore`（纯 Push）、`MsgCampaignGetMapTimestamp`、`MsgCampaignValidateWar` | 3 |
| `src/campaigns/managements/Gateway.ts` | `MsgCmGetDesigningCampaignIdArray` | 1 |
| `src/chat/Gateway.ts` | `MsgChatAddMessage`、`MsgChatDeleteMessage`、`MsgChatUpdateReadProgress` | 3 |
| `src/coopCustomRoom/model/CcrProxy.ts` | `MsgCcrDeleteRoom`、`MsgCcrExitRoom`、`MsgCcrGetJoinedRoomIdArray`、`MsgCcrGetRoomPlayerInfo`、`MsgCcrGetRoomStaticInfo` | 5 |
| `src/gm/model/GmProxy.ts` | `MsgGmSetUserPrivilege` | 1 |
| `src/mail/model/MailProxy.ts` | `MsgMailGetAllMailArray`（纯 Push+登录）、`MsgMailGetMail`（纯 Push）、`MsgMailDeleteMail`、`MsgMailSetIsNew` | 4 |
| `src/mapEditors/models/MeProxy.ts` | `MsgMeGetMapDataTimestamp` | 1 |
| `src/multiCustomRoom/model/McrProxy.ts` | `MsgMcrDeleteRoom`、`MsgMcrExitRoom`、`MsgMcrGetJoinedRoomIdArray`、`MsgMcrGetRoomPlayerInfo`、`MsgMcrGetRoomStaticInfo` | 5 |
| `src/multiFreeRoom/model/MfrProxy.ts` | `MsgMfrDeleteRoom`、`MsgMfrExitRoom`、`MsgMfrGetJoinedRoomIdArray`、`MsgMfrGetRoomPlayerInfo`、`MsgMfrGetRoomStaticInfo` | 5 |
| `src/multiMatchRoom/model/MmrProxy.ts` | `MsgMmrDeleteRoomByServer`（纯 Push）、`MsgMmrGetJoinedRoomIdArray`、`MsgMmrGetRoomPublicInfo`、`MsgMmrSetBannedCoIdArray`、`MsgMmrSetSelfSettings`、`MsgMmrGetMaxConcurrentCount`（登录）、`MsgMmrGetBannedNormalMapIdArray`（登录）、`MsgMmrGetBootTimerDaysRange`（登录）、`MsgMmrSetMaxConcurrentCount`、`MsgMmrSetBannedNormalMapIdArray`、`MsgMmrSetBootTimerDaysRange` | 11 |
| `src/multiPlayerWar/model/MpwProxy.ts` | `MsgMpwCommonBroadcastGameStart`（纯 Push）、`MsgMpwCommonGetWarTimestamp`、`MsgMpwCommonMarkGrid`、`MsgMpwCommonSetHiddenGridMarkTypeIdList`、`MsgMpwCommonSetGridMarkList`、`MsgMpwExecuteWarOperation` | 6 |
| `src/multiRankRoom/model/MrrProxy.ts` | `MsgMrrDeleteRoomByServer`（纯 Push）、`MsgMrrGetJoinedRoomIdArray`、`MsgMrrGetRoomPublicInfo`、`MsgMrrSetBannedCoIdArray`、`MsgMrrSetSelfSettings`、`MsgMrrGetMaxConcurrentCount`（登录）、`MsgMrrGetBannedNormalMapIdArray`（登录）、`MsgMrrGetBootTimerDaysRange`（登录）、`MsgMrrSetMaxConcurrentCount`、`MsgMrrSetBannedNormalMapIdArray`、`MsgMrrSetBootTimerDaysRange` | 11 |
| `src/normalMap/model/NormalMapProxy.ts` | `MsgNormalMapGetBriefDataVersion`、`MsgMapGetMapTag`、`MsgMmGetReviewingMaps`（登录+审图） | 3 |
| `src/replayWar/model/RwProxy.ts` | `MsgReplayGetInfoVersion`、`MsgReplaySetSelfRating` | 2 |
| `src/rogueLike/mains/Gateway.ts` | `MsgRlwLevelClearValidated`（纯 Push）、`MsgRlwGetMapTimestamp` | 2 |
| `src/rogueLike/managements/Gateway.ts` | `MsgRmGetDesigningCampaignIdArray` | 1 |
| `src/users/Proxy.ts` | `MsgUserLogout`、`MsgUserGetPublicInfo`（含 `Array` 二次扇出）、`MsgUserGetBriefInfo`、`MsgUserCompleteAccount`、`MsgUserSetRelation`、`MsgUserRequestEmailVerificationCode`、`MsgUserSetShowMedalIdArray`、`MsgUserModifyFavoriteReplayIdArray`、`MsgUserVerifyEmail`、`MsgUserSetAvatarId`、`MsgUserSetCoBgmSettings`、`MsgUserSetDiscordInfo`、`MsgUserSetMapEditorAutoSaveTime`、`MsgUserSetMapRating`、`MsgUserSetNickname`、`MsgUserSetSceneBgmSettings`、`MsgUserSetSettings` | 17 |
| `src/watchWar/model/WwProxy.ts` | `MsgMpwWatchGetIncomingInfo`、`MsgMpwWatchGetOutgoingInfo` | 2 |

> *核对注记*：上表 22 个文件共 **98** 条唯一 `Msg*`（`1+8+5+1+3+1+3+5+1+4+1+5+5+11+6+11+3+2+2+1+17+2 = 98`，跨行零重复），覆盖全部 9 条纯 Push（不含 `MsgCommonError`）、全部 9 条登录初始化推送（含 `MsgMailGetAllMailArray` 及 `Msg{Mmr,Mrr}Get*`）、全部多端同用户同步推送、全部房间/战局/聊天/广播/地图/锦标赛/战役/观战扇出推送，以及 `MsgUserGetPublicInfoArray` 扇出的 `MsgUserGetPublicInfo` 与 `MsgUserGetBriefInfo`。实施时建议在测试中用脚本交叉核对服务端所有 `push` / `broadcast` / `replyAnd*` / `replyOrPush` 调用的消息名与客户端 `addPushListeners` 注册表 100% 匹配，杜绝漏注册。

**双路径复用规范**：上述既可通过 RPC 请求返回、又可能以 `requestId === 0` 推送到达的消息，统一在 Proxy/Gateway 内部提取 `async function _applyMsgXxx(data: ResponseMapping["MsgXxx"]): Promise<void>`（按序更新 Model/Provider/Store/IndexedDB 再 `Notifications_Dispatcher.dispatch`），RPC 成功路径与 Push 回调共用同一个 `_applyMsgXxx`，避免双份逻辑分叉。

### 4.4 28 个 Proxy/Gateway 过渡边界与心跳状态机

- **统一 `req*` 模板**（27 个网络 Proxy/Gateway 共 280 个函数全部升级为 `async` 返回 `Promise<RpcResult<...>>`；`src/singlePlayerWars/LocalGateway.ts` 27 个离线函数保持不变）：
  ```ts
  export async function reqMpwCommonGetWarSettings(warId: number): Promise<Networks_Manager.RpcResult<Networks_Manager.ResponseMapping["MsgMpwCommonGetWarSettings"]>> {
      const res = await Networks_Manager.request("MsgMpwCommonGetWarSettings", c => {
          c.setWarId(warId);
      });
      if (res.ok) {
          await MultiPlayerWar_Model_MpwModel.updateOnMsgMpwCommonGetWarSettings(res.data);
          Notifications_Dispatcher.dispatch("MsgMpwCommonGetWarSettings", { msg: res.data });
      }
      return res;
  }
  ```
- **特殊错误分支保留**：如 `src/users/Proxy.ts:88–106` 的 `reqUserSilentLogin` 在 `!res.ok && res.reason === "serverError"` 且匹配 5 个特定错误码时清除本地 silent token；`AppCore._onMsgUserLogin` 自动重连恢复逻辑（`reqMpwCommonSyncWar`、`recoverOnReconnect`）保持不变。
- **心跳 `TimerProxy` / `TimerModel` 切 RPC 后的状态机**：
  - `TimerProxy.reqCommonHeartbeat(counter)` 移除全局监听，改用 `Networks_Manager.request("MsgCommonHeartbeat", c => c.setCounter(counter), { timeoutMs: 9_000 })`。
  - `TimerModel` 引入 `_heartbeatGeneration`（每次 `_onNotifyNetworkConnected` / `_onNotifyNetworkDisconnected` 自增），防止旧连接迟到的 heartbeat 结果污染新连接：
    ```mermaid
    stateDiagram-v2
        [*] --> Connected: NetworkConnected (gen++, counter=0)
        Connected --> WaitingReply: send reqCommonHeartbeat(counter, timeout=9s)
        WaitingReply --> Connected: res.ok && gen match && counter match (counter++, sync time)
        WaitingReply --> TimeoutCheck: 10s interval tick && !_isHeartbeatAnswered
        WaitingReply --> Disconnected: NetworkDisconnected (gen++, clearInterval)
        TimeoutCheck --> Reconnecting: canAutoReconnect == true (toast A0008, Networks_Manager.init)
        TimeoutCheck --> Stopped: canAutoReconnect == false (toast A0013)
        Reconnecting --> Connected: socket open
    ```

### 4.5 `CachedDataAccessor`、`ReadResource` 单一写入归属与 7 个 `BarrierAccessor` 彻底删除

#### A. `CachedDataAccessor` 重构（`src/auxiliaryTypes/CachedDataAccessor.ts`）
- 配置项从 `reqData: (key: KeyType) => void` 改为：
  ```ts
  fetchData: (key: KeyType) => Promise<Networks_Manager.RpcResult<AuxiliaryTypes_AuxiliaryTypes.Undefinable<DataType>>>;
  ```
- 删除 `updateOnRequestFailed(...)` 与 `getData` 中 10s 盲目重发逻辑（L122–L126）。
- **重试策略收紧**：**仅**当满足以下全部条件时执行退避重试（默认 `maxRetryCount = 5`、`retryDelayMs = 1000`）：
  1. `res.ok === false`
  2. `res.reason === "serverError" && res.errorCode === Utils_ServerErrorCode.ServerErrorCode.Common_RequestTooFrequent_0001`
  3. `Networks_Manager.isConnected()`
  4. 当前 `fetchToken` 仍未被 `setData` / `abortPending` 取消且未超过 `maxRetryCount`
  - 其余一切失败（业务错误、`notConnected`、`disconnected`、`timeout`、`protocolError` 或 `fetchData` 抛出的本地异常）**立即**转入 `status: "error"` 并 resolve `null`，绝不空转。
- **非 WS 资产特例**（`src/gameConfigs/Provider.ts:21–49`）：`_gameConfigController` 的 `fetchData(version)` 执行 `Helpers_AssetLoader.fetchBinary(...)`，成功返回 `{ ok: true, data: ... }`，失败直接抛出由 `CachedDataAccessor` 捕获转入 `"error"`（顺手删除冗余的 `_gameConfigReqGenMap` / `_nextGameConfigReqGen`）。

#### B. 单一写入归属不变量（Active Fetch Token 防二次写内存与 IDB）
审计确认 `Store1/Store2.setData`（`src/localData/IndexedDbAccessor.ts:185–212, 383–411`）**无相等性去重**（每次必做 Protobuf 编码 + Gzip 压缩 + IDB `"readwrite"` 事务），且 `LayeredReadResource._applySetData` 必设 `_forceNextAccessorNotify = true` 强制递增 `revision` 并通知订阅者。

为保证 **Proxy/Gateway 单一写入** 且 **绝不双写内存或 IndexedDB**：
1. `CachedDataAccessor` 为每次在途 `fetchData(key)` 分配单调递增 `token` 存入 `_activeFetchTokenDict.set(key, token)`。
2. 当 `Proxy/Gateway.req*` 内部按序执行 `await Model.updateOnMsg*` -> `controller.setData` / `setDataAndPersist` 时（**仅写 1 次内存 + 1 次 IDB**），`accessor.setData(key, data)` 会消费并删除 `_activeFetchTokenDict.get(key)`、更新快照并 resolve `getData` 调用方。
3. 随后 `fetchData(key)` 返回 `Promise<RpcResult<...>>`：
   - 若 `_activeFetchTokenDict.get(key) !== token`（已被 `setData` 或 `abortPending` 消费）：**直接 no-op 返回**（零二次 `setData`、零二次 `revision` 递增、零二次 IDB 写入！）。
   - 若 `token` 仍有效且 `res.ok === true`（纯拉取器如 `GameConfigs_Provider` 或单元测试未调 `setData`）：消费 `token` 并调用一次 `this.setData(key, res.data)`。
   - 若 `token` 仍有效且 `res.ok === false`：按第 A 条判断是否仅对 `0001` 重试，否则消费 `token` 并转入 `status: "error"`。
4. **其他防双写要点**：
   - `LayeredReadResource` 的批量本地水合与非持久化补丁必须继续保留 `{ persist: false }`；
   - 修复 `src/rogueLike/mains/Provider.ts:791` 在 `needWorldSave === false && needWarSave === false` 时仍无条件调用 `persistUserSave`（重复写 IDB）的问题。

#### C. 7 个 `BarrierAccessor` 逐一删除与替代方案

同步删除 `src/appSessions/DomainReadModelRegistry.ts:67–92` 的 `registerBarrierAccessor(...)`。

| # | 文件与行号 | 删除对象 | 替代写法（统一要点：空数组跳过空请求；子请求失败向父 `fetchData` 返回该失败 `RpcResult`，绝不吞错挂起） |
|---|------------|----------|--------------------------------------------------------------------------------------------------------------|
| 1 | `src/normalMap/model/NormalMapModel.ts:56,107,201-219` | `_briefDataArrayAccessor` | `updateOnMsgNormalMapGetAllEnabledBriefDataVersions`：若 `neededNormalMapIdSet.size > 0`，`const arrRes = await NormalMapProxy.reqNormalMapGetBriefDataArray([...neededNormalMapIdSet]); if (!arrRes.ok) return arrRes;`；随后提交 `_enabledNormalMapIdSetController.setData(...)` 并返回 `res`。 |
| 2 | `src/replayWar/model/RwModel.ts:47,89,167-185` | `_replayInfoArrayAccessor` | 同上：`if (neededReplayIdSet.size > 0)` 后 `await RwProxy.reqReplayGetReplayInfoArray(...)`，失败即返回 `arrRes`，成功再提交 `_replayIdSetController`。 |
| 3 | `src/singlePlayerMode/model/SpmModel.ts:53,83,162-198` | `_dataArrayAccessor` | 同上：`await SpmProxy.reqSpmGetWarSaveSlotFullDataArray(...)`，失败即返回 `arrRes`，前后保留 `selfUserId` 守卫（Doc 1 已修复 `SpmProxy` 漏 `await`）。 |
| 4 | `src/mapEditors/models/MeModel.ts:36,66,128-163` | `_dataArrayAccessor` | 同上：`await MeProxy.reqMeGetMapDataArray(...)`，失败即返回 `arrRes`，保留 `selfUserId` 守卫。 |
| 5 | `src/campaigns/mains/Provider.ts:87,137,230-254` | `_campaignMapRawDataArrayAccessor` | 同上：`await Campaigns_Mains_Gateway.reqCampaignGetMapRawDataArray(campaignId, [...needed])`，失败即返回 `arrRes`（替代原 L159 被注释掉的失败回调）。 |
| 6 | `src/rogueLike/mains/Provider.ts:99,167,463-489` | `_levelMapRawDataArrayAccessor` | 同上：已存在 `neededLevelIds.length > 0` 判断，改为 `await RogueLike_Mains_Gateway.reqRlwGetMapRawDataArray(...)`，失败即返回 `arrRes`。 |
| 7 | `src/rogueLike/mains/Provider.ts:136,184,386-387,780-814` | `_userSaveFullDataBarrierAccessor` | `if (needWorldSave \|\| needWarSave)` 时 `await RogueLike_Mains_Gateway.reqRlwGetUserSaveFullData(needWorldSave, needWarSave)`，失败即返回该 `RpcResult`（修复原 no-op `reqData` 重试挂死 Bug）；且 `needWorldSave === false && needWarSave === false` 时仅用内存水合（不再重复写 IDB）。 |

> *重要防双写提示*：在以上 7 个流程中，因为 `req*Array(...)` / `reqRlwGetUserSaveFullData(...)` 内部已 `await` 写入了子项缓存与 IndexedDB，父函数只需 `if (!arrRes.ok) return arrRes;`，**严禁**再遍历 `arrRes.data` 二次调用 `setBriefData` / `setDataAndPersist`。

---

## 5. 分阶段实施清单（每 Phase 可独立编译验证）

> **发布策略提示**：因为线协议由裸 Protobuf 升级为 `"tw-rpc-v1"` 子协议 + 4 字节帧头，前后端需**同步联调与同步发布**（旧前端无法通过 `426` 校验，上线公告提示刷新浏览器获取新前端资源）。

### Phase 1：错误码生成 + 服务端传输层与 `INetService` 核心
- **涉及仓库**：`TinyWarsExternals` -> `TinyWarsGameServerCs`
- **改动清单**：
  1. 编辑 `TinyWarsExternals/utils/ErrorCodeGenerator/src/SrcServerErrorCode.ts` 新增 `NetService_Dispatch_0000`、`0001`、`0002`，运行 `ErrorCodeGenerator/publish.bat`（三仓生成产物同步更新）。
  2. 新增 `OutboundFrame` 值类型；升级 `INetClientConnection`、`INetService`（Phase 1–2 期间可暂时保留 `[Obsolete]` 的旧 `send` 转发实现以便分批编译，在 Phase 2 末尾彻底删除）。
  3. 升级 `NetClientConnection.cs`（`Channel<OutboundFrame>`、`ArrayPool` 拼帧、`tryRegisterInFlightRequest` / `tryMarkRequestReplied` / `completeInFlightRequest`）。
  4. 升级 `NetService.cs`（`"tw-rpc-v1"` 校验与 `426`、`MaxFrameBytes`、`<4B`/`requestId==0`/重复 `requestId`/`InvalidProtocolBufferException` 断连、`NrlAll` 带 `requestId` 回包、`dispatchMessageAsync` 3 类兜底、优雅停机帧 `RequestId = 0u`）。
- **验证命令**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`

### Phase 2：服务端 Grain + 战局执行器 + 280 个 `Nmh*.cs` 全量迁移与 5 项特例修复
- **涉及仓库**：`TinyWarsGameServerCs`
- **推荐分批顺序**（每批结束即可 `dotnet build` 通过）：
  1. **批次 2A（基础/用户/聊天/邮件/广播/日志）**：`NmhPublics.cs`（签名加 `uint requestId` 返回 `Task?`）、`misc/`、`user/`、`chat/`（含清单 A 的 3 个 `IGrainChat*` 补 `connectionId`）、`mail/`、`broadcast/`、`changeLog/`、`leaderboard/`、`gameMaster/`（含修复 `NmhGmUpdateReplayInfo` 单包 + `try/finally` 与 `NmhGmGenerateReplayStatistics` `try/finally`）、`GrainUser`（含登录 9 推送恒传 `0u`）。
  2. **批次 2B（地图/战役/回放/单人/RogueLike）**：`mapEditor/`（含修复 `NmhMeSubmitNormalMap.cs:157` 传 `0u`）、`mapManagement/`、`normalMap/`、`campaign/`、`campaignManagement/`、`replay/`、`singlePlayerMode/`、`rogueLike/`、`rlwManagement/` 及对应 Grain。
  3. **批次 2C（房间与锦标赛）**：`autoTourney/`（含修复 `NmhAtSetBootTimer.cs:64` 错包 Bug）、`autoTourneyRoom/`、`coopCustomRoom/`、`multiCustomRoom/`、`multiFreeRoom/`、`multiMatchRoom/`、`multiRankRoom/`（含清单 A 的 6 个 `IGrain{Mmr,Mrr}Manager` 补 `connectionId`）。
  4. **批次 2D（战局与 34 执行器）**：`multiPlayerWar/`、`WarOpReplyContext` / `WarOpDispatchContext`、`Executor.cs`、`Common.cs`、`34` 个操作执行器、`GrainMpwWar.cs`（含修复 L850 重复回包 Bug）、`GrainMpwManager.cs`（3 个二跳 `create*AndBroadcast`）。
  5. **收尾**：彻底删除 `INetService` 上全部 `[Obsolete]` 旧 `send` 重载，全库 `Select-String` 确认无旧 `send(` 调用残留。
- **验证命令**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`（要求 0 错误 0 新增警告）。

### Phase 3：服务端 `Twgs.MainServer.Tests` 升级与新增 RPC 集成测试
- **涉及仓库**：`TinyWarsGameServerCs`
- **改动清单**：升级 `KestrelTestServer.cs` 与全部 6 个既有测试类（34 个用例），新增 RPC 专项测试类（覆盖第 6.1 节全部 12 项契约）。
- **验证命令**：`dotnet test TinyWarsGameServerCs.sln --no-build --verbosity minimal`

### Phase 4：客户端传输层、心跳与读模型基础设施重构
- **涉及仓库**：`TinyWarsClientInVite`
- **改动清单**：`WebsocketConnection.ts`、`Manager.ts`（`request`、`RpcResult`、`unwrapRpc`、`addPushListeners`、删 `send`/旧 `addListeners`/硬编码 `MsgMpwCommonHandleBoot`）、`CachedDataAccessor.ts`（`fetchData` + Active Fetch Token + 仅 `0001` 重试）、`ReadResource.ts`、`DomainReadModelRegistry.ts`（删 `registerBarrierAccessor`）、`TimerProxy.ts` / `TimerModel.ts`（`_heartbeatGeneration`）、`CommonProxy.ts`（删 `_onMsgCommonError`）、`AppCore.ts`（`MsgCommonServerDisconnect` 切 `addPushListeners`）、`GameConfigs_Provider`（适配 `fetchData`）。
- *(Phase 4–5 建议同分支连贯推进以保证最终 `tsc --noEmit` 0 错误；若需分提交，可按域分批切换。)*

### Phase 5：27 个网络 Proxy/Gateway + 19 个 Model/Provider 全量切 RPC
- **涉及仓库**：`TinyWarsClientInVite`
- **执行内容**：
  - 280 个 `req*` 函数全部升级为 `async` 返回 `Promise<RpcResult<...>>`；
  - 去除全部 47 处发送端 `.toJson()` + `fromJson()` 双重拷贝；
  - 按第 4.2 节表设置 `9_000ms` / `60_000ms` / `120_000ms` 超时覆盖，`reqMpwCommonHandleBoot` 传 `{ silentErrorToast: true }`；
  - 按第 4.3 节注册全量 Push 监听（`addPushListeners`），移除所有纯 RPC 消息的全局监听；
  - 删除全部 7 个 `BarrierAccessor` 与 53 个 `updateOnFailed*`；修复 `RogueLike_Mains_Provider.ts:791` 无变更重复写 IDB；
  - 核查所有 `Notifications_Dispatcher` 通知仍按「先更新 Model/IDB、后派发通知」顺序执行以兼容 363 个旧 Egret Panel。
- **验证命令**：`npm run check`（要求 0 错误）。

### Phase 6：客户端测试更新、静态归零检查与端到端联调
- **涉及仓库**：`TinyWarsClientInVite`（+ 双端联调）
- **验证命令**：见第 6.2 与 6.3 节。

---

## 6. 自动化测试与联调验收方案

### 6.1 服务端 `Twgs.MainServer.Tests` 测试设计
- **基础设施升级（`KestrelTestServer.cs`）**：`ConnectWebSocketAsync` 默认添加 `ws.Options.AddSubProtocol("tw-rpc-v1")`（可选关闭以测 `426`）；新增 `SendRpcFrameAsync(ws, uint requestId, MessageContainer msg)` 与 `ReceiveRpcFrameAsync(ws)` 返回 `(uint RequestId, MessageContainer? Container, ReceivedWsMessage Raw)`。
- **升级现有 6 个测试类（34 个用例全部适配 4B 帧头与 `"tw-rpc-v1"`）**：`ClientIpResolutionTests`、`GracefulShutdownTests`（验证停服 `MsgCommonServerDisconnect` 恒为 `RequestId == 0`）、`LimiterAndIdleTimeoutTests`、`NetEndpointAndStartupTests`、`OutboundChannelAndBackpressureTests`、`WebSocketFramingAndLimitsTests`。
- **新增测试类**（`WebSocketRpcProtocolTests.cs` & `NetServiceRpcDispatchTests.cs`，至少 12 个新增 xUnit 用例）：
  1. 缺失或错误 `Sec-WebSocket-Protocol` 返回 `426 Upgrade Required`；携带 `"tw-rpc-v1"` 升级 `101` 且 `ws.SubProtocol == "tw-rpc-v1"`。
  2. 入站 `< 4B`（0 / 1 / 3 字节）二进制帧关闭 `InvalidPayloadData` 且连接归零无泄漏。
  3. 入站 `requestId == 0` 二进制帧关闭 `PolicyViolation` 且无泄漏。
  4. 同连接并发重复 `requestId` 关闭 `PolicyViolation`。
  5. 入站损坏 Protobuf 字节流关闭 `InvalidPayloadData`。
  6. `MaxFrameBytes`（`MaxMessageBytes + 4`）边界放行，`MaxFrameBytes + 1` 关闭 `MessageTooBig`。
  7. 单连接并发多请求乱序完成，`requestId` 精确原样回传（覆盖 `uint.MaxValue` 边界）。
  8. 同一预编码 `NetPacket` 复用于多个不同 `requestId` 与推送（`0`），断言原始 `byte[]` 未被篡改且内容完全一致。
  9. `NrlAll` 全局限流触发时，返回携带原 `requestId` 的 `MsgCommonError(Common_RequestTooFrequent_0001)`。
  10. 处理器抛出 `TinyWarsException`（透传原 `errorCode`）、普通 `Exception`（回 `NetService_Dispatch_0000`）、未知/空 `MessageContainer`（回 `NetService_Dispatch_0001`）、或未调用 `reply` 正常退出（回 `NetService_Dispatch_0002`），均精确回传原 `requestId`。
  11. 同一 `(connectionId, requestId)` 连续调用两次 `reply` 时，第二次被拦截并记 Error，客户端仅收到 1 帧。
  12. 多连接同一用户调用 `replyAndPushToOtherUserConnections`（发起连接得 `requestId`，其余连接得 `0`，无双发、无串号）；`replyAndPushToOtherUsers` 与 `replyAndBroadcastToOthers` 精确分流。

### 6.2 客户端自动化测试（`TinyWarsClientInVite/tests/`）
- **新增 `tests/ws-rpc-manager.test.mjs`**：
  - `"tw-rpc-v1"` 子协议握手与不匹配断连；
  - 4B 小端 `requestId` 编解码与 `0xFFFFFFFF -> 1` 回绕跳过 `0`；
  - RPC 响应与 Push (`0`) 严格隔离（`requestId > 0` 绝不触发 `addPushListeners`；迟到响应忽略）；
  - 未连接 / 断连 / 超时 / `MsgCommonError` / 类型不匹配均 resolve 为对应 `RpcResult` 且**永不 reject**、不触发 `unhandledrejection`；
  - `silentErrorToast: true` 静音语义与 `Common_RequestTooFrequent_0001` 静音语义；
  - `unwrapRpc` 成功返值、失败抛错；
  - `CachedDataAccessor` 仅对 `Common_RequestTooFrequent_0001` 且连接存活时退避重试，断连 / `abortPending` 立即中止；
  - Active Fetch Token 单一写入验证（Proxy 内部已调 `setData` 时不二次触发 `setData`、不二次递增 `revision`、不二次写 IndexedDB）。
- **需同步更新的既有测试文件**：`tests/timer-heartbeat.test.mjs`、`tests/infra-batch1.test.mjs`、`tests/network-lang-store.test.mjs`、`tests/notifications-dispatcher.test.mjs`、`tests/cached-data-accessor.test.mjs`、`tests/read-resource.test.mjs`、`tests/domain-read-model-registry.test.mjs`、`tests/domain-read-models-lifecycle.test.mjs`、`tests/domain-read-models-m3.test.mjs`、`tests/domain-read-models-m4.test.mjs`、`tests/domain-read-models-m5.test.mjs`、`tests/roguelike-m4-sync.test.mjs`、`tests/app-core-bootstrap.test.mjs`。
- **必跑验证命令**：
  ```powershell
  npm run check
  node --experimental-vm-modules --test tests/internal-modules.test.mjs tests/ws-rpc-manager.test.mjs tests/timer-heartbeat.test.mjs tests/infra-batch1.test.mjs tests/network-lang-store.test.mjs tests/notifications-dispatcher.test.mjs tests/cached-data-accessor.test.mjs tests/read-resource.test.mjs tests/domain-read-model-registry.test.mjs tests/domain-read-models-lifecycle.test.mjs tests/domain-read-models-m3.test.mjs tests/domain-read-models-m4.test.mjs tests/domain-read-models-m5.test.mjs tests/roguelike-m4-sync.test.mjs tests/app-core-bootstrap.test.mjs
  ```

### 6.3 静态归零检查与端到端联调要点
1. **静态归零检查**：
   - 客户端 `src/`：零 `Networks_Manager.send(`、零 `addListeners(`、零 `removeListeners(`、零 `registerBarrierAccessor`、零 `updateOnFailed`、零 `instanceof MsgMpwCommonHandleBoot`、Proxy/Gateway `request` 调用处零 `.toJson()`。
   - 服务端全库：零旧 `INetService.send(` 重载与调用、`Select-String` 交叉比对服务端全部 `push`/`broadcast`/`replyAnd*`/`replyOrPush` 消息类型均已在客户端 `addPushListeners` 注册。
2. **本地联调手测 6 项要点**：
   1. 登录并校验 9 条初始化推送正常抵达（邮件、MRR/MMR 限额与禁图、公告、审图红点）。
   2. 同一账号开 2 个浏览器标签页修改昵称/设置/已读进度：操作页走 RPC 更新，另一页通过 `requestId = 0` Push 同步刷新且无串号/报错。
   3. 双人迷雾战局执行操作（含 2v2/观战）并触发自动回合：己方与观战方视角无泄漏，自动推演走 `requestId = 0`。
   4. 清空 IndexedDB 冷启动进入地图列表/回放列表/单人存档/战役/RogueLike：验证 7 条原 Barrier 流程正常加载且 IDB 无重复写入。
   5. 断网/弱网模拟心跳超时与 RPC 超时：验证 `TimerModel` 正确重连、在途请求干净返回 `"disconnected"`/`"timeout"`、无崩溃弹窗与私聊管理员。
   6. `Ctrl+C` 优雅停机：浏览器稳定收到 `requestId = 0` 的 `MsgCommonServerDisconnect` 提示且不重连。

---

## 7. 关键实现陷阱与不变量汇总（Pitfalls & Invariants）

1. **`ArrayPool<byte>.Shared.Rent` 必须切片发送**：`Rent(totalLen)` 返回数组往往大于 `totalLen`，`SendAsync` 必须传 `sendBuffer.AsMemory(0, totalLen)`，否则尾部垃圾字节会破坏 Protobuf 反序列化。
2. **先注册 `_inFlightRequests` 再启动异步派发**：必须留在读循环线程内同步注册，否则同连接紧跟的重复 `requestId` 帧会逃过检测。
3. **修复 `NmhAtSetBootTimer.cs:64` 错包 Bug**：否则该接口错误分支会返回 `MsgAtSetName` 触发客户端 `protocolError`。
4. **修复 `GrainMpwWar.cs:850` 双错误回包 Bug**：否则 `Executor` 与 `GrainMpwWar` 会连发两份错误回包。
5. **`NmhMeSubmitNormalMap.cs:157` 跨 `Nmh` 调用严禁复用 `requestId`**：必须传 `0u` 走纯推送语义。
6. **`NmhGmUpdateReplayInfo.cs` 与 `NmhGmGenerateReplayStatistics.cs` 必加 `try/finally`**：防止异常永久锁死静态 `isGenerating`，且前者改为循环结束单次 `reply`。
7. **防 `Push` 漏注册回归**：双端切 RPC 后只有注册在 `addPushListeners` 的消息才能接收 `requestId === 0` 帧；第 4.3 节权威表（含 `MsgUserGetPublicInfoArray` 扇出的 `MsgUserGetPublicInfo` 与 9 条登录推送）必须在测试中与服务端静态扫描交叉校验。
8. **Active Fetch Token 杜绝双写缓存与双写 IndexedDB**：`Store1/Store2.setData` 不去重且 `_applySetData` 必递增 `revision`，务必保持 Proxy 为唯一写入者，`CachedDataAccessor` 仅在 token 未被消费时补写。
9. **`LayeredReadResource.setData` 默认 `persist: true`**：任何纯内存水合/非持久化更新必须显式传 `{ persist: false }`；顺手消除 `RogueLike_Mains_Provider.ts:791` 无变更写 IDB。
10. **`GameConfigs_Provider._gameConfigController` 是非 WS HTTP 资产加载**：迁移到 `fetchData` 后直接返回 `{ ok: true, data }` 或抛异常交由 `CachedDataAccessor` 收敛为 `"error"`。
11. **`TimerModel._heartbeatGeneration` 防旧连接串扰**：心跳 RPC 设为 `9_000ms`（`< 10_000ms`），断连/重连时递增代数丢弃迟到结果。
12. **永不手改生成产物**：新增 3 个兜底 `ServerErrorCode` 必须通过 `TinyWarsExternals/utils/ErrorCodeGenerator/publish.bat` 生成。
13. **前后端同步上线**：服务端对缺失 `"tw-rpc-v1"` 的旧客户端直接返回 `426 Upgrade Required`，发布时需双端同步切换并提醒用户刷新页面。
