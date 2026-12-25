# TouchSocket 迁移至 Kestrel 原生 WebSocket 设计与实施文档

> **文档用途**：供后续新会话直接按单开工，完整记录已对齐的需求决策、现状代码审计、目标架构设计、缺陷修复、技术债清理、分阶段实施步骤、关键陷阱与验收方案。  
> **对齐状态**：已于 2026-12-25 完成需求对齐并确认线上网络拓扑为 **拓扑 1A**。  
> **实施进度**：Phase 1（`TinyWarsGameServerCs` 提交 `b1c5a100`）、Phase 2（`TinyWarsGameServerCs` 提交 `563f3b26`）、Phase 3（`TinyWarsClientInVite` 提交 `e49434cc`）与 **Phase 4**（`TinyWarsGameServerCs` 提交 `b4afc9d6`）均已完成并通过编译及回归测试验证（34/34 服务端 xUnit 测试、客户端 `tsc --noEmit` 与 28/28 客户端回归测试全部通过）。

---

## 1. 背景、目标与约束（Goals & Non-Goals）

### 1.1 目标
1. 将服务端 `TinyWarsGameServerCs/Twgs.MainServer` 从 `TouchSocket` (`3.0.26`) / `TouchSocket.Http` (`3.0.26`) 整体迁移至 .NET 10 原生 ASP.NET Core **Kestrel WebSocket**（项目本身已使用 `Microsoft.NET.Sdk.Web` 和 `net10.0`）。
2. 修复迁移过程中审计确认的 **Blocker 级缺陷与现存 Bug**（共 10 项，涵盖分片丢包、发送队列丢失唤醒、无界堆积 OOM、停机广播竞态、并发限流竞争、异常静默吞没、时钟漂移、聊天清理漏触发、客户端心跳死代码及 Cloudflare 下真实 IP 失真）。
3. 清理直接相关的**历史技术债**：死文件、Fleck/SignalR 注释残留、无用接口/重载、双份配置解析、过期脚本与废弃配置项，以及客户端少量遗留代码。
4. 在服务端引入首个轻量自动化集成测试项目 `Twgs.MainServer.Tests`，通过真实 Kestrel 回环端口验证传输层核心契约。

### 1.2 核心约束与非目标（Non-Goals）
- 除非会导致线上 Bug、数据不一致、严重性能瓶颈或未来难以扩展的**致命缺陷（Blocker）**，否则**不增加新功能**。
- **完全忽略既有文档** `docs/architecture/net-request-id-and-rpc.md`：不引入 RequestId / RPC 关联协议改造，不修改 `CommonProto.proto` 或任何现有线协议语义。
- 不新增 `/healthz` 等健康检查端点。
- 不新增 HTTP `Origin` 头校验拦截。
- 不改动 `appsettings.json` 中现有 `.pfx` 证书配置字段与格式（零运维改动）。
- 不改动 `LoginCollision`（顶号）现有业务语义：仅发送 `MsgUserLogout(Reason = LoginCollision)` 并从 `UserConnectionMap` 移除映射，不强制断开底层 TCP/WS 连接。
- 不修改根 `README.md`，不手改任何生成产物（`src/proto/schema/`、`Twgs.Common/src/proto/accessors/`、`ServerErrorCode.cs`、`ClientErrorCode.cs`、`*.bin` 等）。
- 仅在用户显式要求时执行 git stage/commit。

---

## 2. 现状审计：耦合面、现存 Bug 与技术债清单

### 2.1 TouchSocket 耦合面（仅 3 处）
1. `../TinyWarsGameServerCs/Twgs.MainServer/Twgs.MainServer.csproj`（第 20-21 行）：引用 `TouchSocket` `3.0.26`、`TouchSocket.Http` `3.0.26`。
2. `../TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetService.cs`：使用 `HttpService`、`TouchSocketConfig` 及 `WebSocketHandshakedPlugin` / `WebSocketReceivedPlugin` / `WebSocketClosedPlugin`。
3. `../TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetClientConnection.cs`：持有 `IHttpService`，通过 `_httpService.TryGetClient(connectionId, ...)` 发送和关闭。

> 全库检索确认 `Twgs.Common`、`Twgs.Grains.Common`、`Twgs.Grains.Interfaces` 对 TouchSocket **零引用**。

### 2.2 已确认的 10 项现存 Bug / 隐患

| # | 级别 | 位置 | 问题描述与影响 |
|---|------|------|----------------|
| 1 | **Blocker** | `Twgs.MainServer/src/Net/NetService.cs:717-730` | 收到 `WSDataType.Cont` 或 `!FIN` 的 `WSDataType.Binary` 分片帧时直接 `return`，**静默丢弃多帧二进制消息**（大地图/回放/存档等一旦被分片即丢包）。 |
| 2 | **Blocker** | `Twgs.MainServer/src/Net/NetClientConnection.cs:115-116, 157-186` | 发送队列 `_waitingMsgQueue` 为无界 `ConcurrentQueue<byte[]>`（慢消费者可导致 OOM）；`checkAndSend()` 在**锁外**重置 `_isSendingMsg = false`，与并发 `Enqueue` 竞态存在**丢失唤醒**导致消息永久卡死；发送与关闭异常被静默吞掉。 |
| 3 | **Blocker** | `Twgs.MainServer/src/Net/NetService.cs:459-475, 788-794` | 停机 `OnStopping()` 广播 `MsgCommonServerDisconnect` 刚入队就立即 `CloseAllConnections()` 并停服，客户端大概率收不到停服通知；断连清理中的 `IGrainUser.updateOnLogout(...)` 为 fire-and-forget，在停机时容易尚未落库即随 Orleans Silo 停止而丢失。 |
| 4 | **Blocker** | `Twgs.MainServer/src/Net/NetClientConnection.cs:113-114, 132-148` | 并发 handler 下 `checkAndUpdateLimiter` **无锁**读写/修改 `double[]`（存在数据竞争和限流计数损坏）；`_lastActivityTimestamp` 无 `Volatile` 或原子读写。 |
| 5 | **High** | `Twgs.MainServer/src/Net/NetService.cs:754` | `_ = NmhPublics.handle(...)` 为无异常捕获的 fire-and-forget，**静默吞掉未处理异常**，且无单连接并发上限（瞬时大包/慢 RPC 可触发任务风暴）。 |
| 6 | **High** | `Twgs.MainServer/src/Program.cs:37-82` | 手写 `Console.CancelKeyPress` + `ManualResetEvent` 控制退出，在 Linux / PM2 发送 `SIGTERM` 或宿主异常退出时无法走完标准优雅停机链路。 |
| 7 | **High** | `Twgs.Common/src/Helpers/Timer.cs:10-36` | `getCurrentTimestamp()` 靠 `System.Threading.Timer` 每 1000ms 执行 `++_currentTimestamp`，受 GC/线程池抖动影响会**长期漂移**；`getServerRunTime()` 使用非单调 `DateTime.Now`（NTP 回拨/夏令时跳变会影响限流器）；`TickListenerList` 无线程安全、无注销方法、回调无 `try/catch`。 |
| 8 | **Medium** | `Twgs.MainServer/src/Net/NetService.cs:457, 654-656` | 每日聊天过期清理 `IGrainChatManager.deleteExpiredMessages()` 硬耦合在网络层 `OnTimerTick` 中，依赖 `currentTimestamp % 86400 == 0` 精确命中（调度跳秒即整天漏触发），且 fire-and-forget 吞异常。 |
| 9 | **Medium** | `TinyWarsClientInVite/src/timer/TimerModel.ts:142-152` | `heartbeat()` 从未将 `_isHeartbeatAnswered` 置为 `false`，导致客户端心跳超时检测与自动重连为**死代码**；且触发 `Networks_Manager.init()` 重连后缺少 `return;`，会继续向新连接/未就绪连接发出心跳包。 |
| 10 | **High** | `Twgs.MainServer/src/Net/NetService.cs:688` + `NmhUserRegister.cs:66` + `NmhUserSilentLogin.cs:52` + `GrainUser.cs:686, 760` | 线上拓扑为 Cloudflare 橙色云代理（拓扑 1A），`httpSessionClient.IP` 实际取得的是 **Cloudflare 边缘节点 IP**，会导致同节点不同玩家误触 `netMessageHandler/user/Utils.cs` 每小时 1 次 IP 注册限流，且登录日志记录的并非玩家真实 IP。 |

### 2.3 已确认的技术债清理清单

#### 服务端待删除死文件（5 个）
- `Twgs.MainServer/src/Net/NetHub.cs`
- `Twgs.MainServer/src/Net/NetServiceBAK.cs`
- `Twgs.MainServer/src/Net/NetClientConnectionBAK.cs`
- `Twgs.Common/src/Net/INetClientConnectionBAK.cs`
- `Twgs.Grains.Interfaces/src/Net/INetManager.cs`

#### 服务端死代码与注释清理
- `Twgs.MainServer/Twgs.MainServer.csproj`：移除 `TouchSocket`、`TouchSocket.Http` 包引用，以及注释掉的 `deniszykov.WebSocketListener`、`Fleck`、`WebsocketSharp`、`Twgs.Grains.MainServer`。
- `Twgs.MainServer/src/Program.cs`：清理注释掉的 `TestProtobuf()`、`TestExpressionParser()`、旧 `StoreManager`/`NetManager`/Orleans 注释与过时 TouchSocket 证书备注。
- `Twgs.MainServer/src/Net/NetService.cs` & `NetClientConnection.cs`：重写时彻底清理全部 Fleck/SignalR 大段注释及空方法 `InitFleckLog()`。
- `Twgs.Common/src/Net/NetPacket.cs`：清理注释掉的旧 4 字节长度前缀构造函数。
- `Twgs.Common/src/GameConfig/GcMisc.cs`：移除仅用于旧 `Timer.AddTickListener` 且无任何其他引用的 `GcMisc.TimerParams`（第 42-49 行）。

#### 接口与模型收口
- `Twgs.Common/src/Net/INetService.cs`：移除 0 调用或仅服务于 TouchSocket 插件的方法：
  - `getIsOnStoppingCalled()`
  - `getOrleansClusterClient()`
  - `getLogger()`
  - `addConnection(INetClientConnection connection)`
  - `removeConnection(ConnectionIdType connectionId)`
  - `AddToUserConnection(ConnectionIdType connectionId, int userId)`
  - `deleteFromUserConnection(int userId)`
  - `deleteFromUserConnection(ConnectionIdType connectionId)`（1 参重载）
  - **保留全部实际在用方法**：`getConnection`、`tryAddUserConnection`、`deleteFromUserConnection(ConnectionIdType, out uint?)`、`getUserConnectionIds`、`checkIsUserOnline`、`CheckIsUserConnection`、`getUserId`、`getOnlineUserIds`、`getOnlineUserCount`、全部 5 个 `send` 重载、`broadcast`、`getServerConfigurationManager`。
- `Twgs.Common/src/Net/UserConnectionMap.cs`：移除无调用的 `add(...)`、`removeByUserId(...)`、1 参 `removeByConnectionId(ConnectionIdType)`；保留 `tryAddAndEvictOldest`、2 参 `removeByConnectionId(ConnectionIdType, out uint?)` 及所有查询方法。
- **合并双份配置解析**：抽取单一公共解析方法（例如放在 `ServerConfigurationManager` 或 `ServerConfigurationDict` 上的静态辅助方法）统一处理 `ServerVersion` -> `ServerConfiguration`，消除 `Program.cs:116-128` 与 `ServerConfigurationManager.cs:24-38` 的重复 `switch`（保留现有 `ServerErrorCode` 错误码映射不改变报错语义）。

#### 配置与脚本清理
- `Twgs.MainServer/appsettings.json`：删除未挂载到 `ServerConfigurationDict` 的废弃节点 `LegacyWithSsl`、`LegacyWithoutSsl`、`TestWithSsl`、`TestWithoutSsl`（第 71-130 行）。
- `Twgs.MainServer/Properties/launchSettings.json`：将 `"launchBrowser": true` 改为 `false`。
- `Twgs.MainServer/publish.bat`：删除已过期的 `rmdir "bin/Release/net7.0/linux-x64" /S /Q` 行（当前目标框架为 `net10.0`）。

#### 客户端清理与修复（`TinyWarsClientInVite`）
- `src/networks/Manager.ts`：移除 `const USE_SIGNALR = false;` 及所有 SignalR 分支和注释代码。
- `src/networks/WebsocketConnection.ts:158`：接收日志中的 `rawBytes.byteLength + 4` 修正为 `rawBytes.byteLength`（当前 WS 帧无 4 字节长度前缀）。
- `src/timer/TimerModel.ts:142-152`：在 `heartbeat()` 中触发重连判断后补 `return;`，并在发出 `reqCommonHeartbeat` 前设置 `_isHeartbeatAnswered = false;`（详见第 6 节 Phase 3）。

---

## 3. 生产网络拓扑（拓扑 1A）、监听配置、TLS 与真实 IP 策略

### 3.1 已确认拓扑：拓扑 1A
```text
Browser Client
  wss://ws_legacy.tinywars.online:443  (ws_test / ws_dor / ws_trilogy 同理)
      │
      ▼  Cloudflare Proxied（橙色云）
Cloudflare Edge + Origin Rules（按子域名改写源站端口 -> 4001 / 4002 / 4003 / 4005）
      │
      ▼  TLS（Cloudflare Origin .pfx 证书）
VPS -> Kestrel（Twgs.MainServer，无 Nginx 反代）
```

> **上线运维安全前提**：拓扑 1A 下，VPS 的防火墙 / 安全组 **TCP `4001~4005` 必须仅放行 Cloudflare 官方 IP 段**，禁止公网绕过 Cloudflare 直连源站端口伪造 `CF-Connecting-IP` 请求头。

### 3.2 Kestrel 监听与 TLS 证书配置
- 保留 `appsettings.json` 现有 `ServerUrl`、`SslCertificatePath`、`SslCertificatePassword` 字段不变（零运维改动）。
- 从 `ServerUrl` 显式解析端口号（例如通过 `Uri` 或末尾 `:` 后整数解析并校验 `1..65535`），**严禁将 `wss://` URL 直接传给 `UseUrls`**（ASP.NET Core 不接受 `ws://`/`wss://` scheme）。
- 在 `builder.WebHost.ConfigureKestrel(...)` 中配置：
  - `options.AddServerHeader = false;`
  - 调用 `options.ListenAnyIP(port, listenOptions => { ... })`（显式配置监听端口后会自动替代默认 `5000` 端口）。
  - 若 `SslCertificatePath` 非空（封装于 `NetEndpointExtensions.loadServerCertificate(configuredPath, password)`）：
    - 相对路径经 `NetEndpointExtensions.resolveCertificatePath` 优先按 `AppContext.BaseDirectory` 解析，不存在时回退 `Environment.CurrentDirectory`（兼容开发期工作目录与发布目录）。
    - 调用 `X509CertificateLoader.LoadPkcs12FromFile(certPath, password, keyStorageFlags)`，其中按操作系统选择 `keyStorageFlags`：
      `OperatingSystem.IsWindows() ? X509KeyStorageFlags.DefaultKeySet : X509KeyStorageFlags.EphemeralKeySet`（Windows 上 Schannel 拒绝 `EphemeralKeySet` 服务端 TLS 握手，且 `MachineKeySet | PersistKeySet` 在无 MachineKeys 写权限时会报误导性的 `ERROR_INVALID_PASSWORD`；Linux/OpenSSL 支持纯内存 `EphemeralKeySet` 无落盘）。
    - 调用 `listenOptions.UseHttps(httpsOptions => { httpsOptions.ServerCertificate = cert; httpsOptions.SslProtocols = SslProtocols.Tls12 | SslProtocols.Tls13; })`。

### 3.3 HTTP 路径与状态码契约

| 请求条件 | HTTP 状态码 | 说明 |
|----------|-------------|------|
| 服务端未就绪（`!IsReady`）或停机中（`IsStopping`） | `503 Service Unavailable` | 启动门控与停机拒收（所有路径均适用） |
| 路径不是 `"/"` | `404 Not Found` | 客户端均连接根路径；不提供 `/healthz` |
| 路径为 `"/"`，但 `!context.WebSockets.IsWebSocketRequest` | `400 Bad Request` | 拒绝普通 HTTP 请求 |
| 路径为 `"/"` 且为 WebSocket 升级请求 | `101 Switching Protocols` | 交由 `NetService.handleWebSocketRequestAsync(context)` 接管 |

### 3.4 真实 IP（`getIpAddress()`）提取规则
抽取纯函数（如 `NetClientConnection.resolveClientIp(HttpContext context, bool isDevelop)`）便于单元测试：
1. 定义 `normalizeIp(IPAddress? ip)`：若 `ip is null` 返回 `string.Empty`；若 `ip.IsIPv4MappedToIPv6` 则调用 `ip.MapToIPv4()` 还原标准 IPv4 字符串，否则 `ip.ToString()`。
2. 当 `isDevelop == true`：直接返回 `normalizeIp(context.Connection.RemoteIpAddress)`（忽略客户端可伪造的代理头）。
3. 当 `isDevelop == false`（拓扑 1A）：
   - 读取 `context.Request.Headers["CF-Connecting-IP"]`；
   - 取首个非空白值（如有多值逗号分隔，取首段并 `.Trim()`），使用 `IPAddress.TryParse(candidate, out var cfIp)` 严格校验；
   - 校验通过返回 `normalizeIp(cfIp)`；
   - 缺失或非法时回退 `normalizeIp(context.Connection.RemoteIpAddress)`。

---

## 4. 宿主模型、启动就绪门控与优雅停机时序

### 4.1 `Program.cs` 宿主结构
- 迁移为 `var builder = WebApplication.CreateBuilder(args);` + `builder.Host.UseOrleans(...)` + `var app = builder.Build();` + `await app.RunAsync();`。
- 移除手写 `Console.CancelKeyPress`、`ManualResetEvent`、`s_syncLock`、`s_siloStopping`（`WebApplication.RunAsync()` 原生处理 Windows `Ctrl+C` 与 Linux `SIGTERM`）。
- 配置 `HostOptions.ShutdownTimeout = TimeSpan.FromSeconds(8)`，适配 PM2 环境变量 `PM2_KILL_TIMEOUT=10000`（预留 2s 给进程与 NLog 收尾）。
- 日志保持 NLog：`builder.Logging.ClearProviders(); builder.Logging.SetMinimumLevel(LogLevel.Information); builder.Logging.AddNLog();`（现有 `nlog.config` 已配置 `<logger name="Microsoft.*" maxlevel="Info" final="true" />`，不会产生 ASP.NET Core Info 日志刷屏）。
- 外层保留 `try / catch (TinyWarsException) / catch (Exception) / finally { LogManager.Shutdown(); }`。

### 4.2 `IHostedService` 注册顺序与启动/停机时序
经 .NET 10 实测验证，`WebApplicationBuilder.Build()` 会将 `GenericWebHostService`（Kestrel）**追加在 `IHostedService` 列表末尾**。因此实际注册与启动顺序为：
1. `ServerConfigurationManager`（初始化 `GcManager`、`StoreManager`、`MapHelpers`、`EmailManager`、`DataCompatibilities`）
2. `SiloHostedService`（由 `builder.Host.UseOrleans(...)` 注册）
3. `NetService`（在 `UseOrleans` 之后通过 `builder.Host.ConfigureServices(...)` 注册；实现 **`IHostedLifecycleService`**，在 `StoppingAsync` 阶段执行幂等 `shutdownAsync`，保证先于 `GenericWebHostService.StopAsync` 与 `SiloHostedService.StopAsync` 完成广播、刷盘与 `updateOnLogout`；`StopAsync` 调用同一 `shutdownAsync` 以兼容直接调用）
4. `WarValidatorHostedService`
5. `ChatCleanupHostedService`（新增，负责每日聊天过期清理）
6. `GenericWebHostService`（由 `WebApplicationBuilder.Build()` 自动追加在末尾，待所有前置服务启动完成后开始监听端口；`_isReady` 仍作为防御性门控）

```mermaid
sequenceDiagram
    participant PM2 as "OS / PM2"
    participant Cfg as "ServerConfigurationManager"
    participant Orleans as "SiloHostedService (Orleans)"
    participant Net as "NetService (IHostedLifecycleService)"
    participant Bg as "WarValidator / ChatCleanup"
    participant Kestrel as "GenericWebHostService (Kestrel)"

    Note over Cfg,Kestrel: 启动顺序（正序）
    Cfg->>Cfg: Init GcManager / StoreManager / MapHelpers / DataCompatibilities
    Orleans->>Orleans: 启动 Orleans Silo
    Net->>Net: StartAsync: 启动 1s PeriodicTimer, 置 IsReady=true
    Bg->>Bg: StartAsync: 启动后台校验与每日清理任务
    Kestrel->>Kestrel: StartAsync: 监听端口 (放行 WS 连接)

    Note over Cfg,Kestrel: 优雅停机阶段 1（IHostedLifecycleService.StoppingAsync，反向，早于所有 StopAsync）
    PM2->>Net: SIGTERM / Ctrl+C -> StoppingAsync() (Kestrel 与 Orleans 均仍存活)
    Net->>Net: 置 IsStopping=true (新请求返回 503), 停止 PeriodicTimer
    Net->>Net: 广播 MsgCommonServerDisconnect(ServerDisconnect0001)
    Net->>Net: 关闭发送 Channel, 有界刷盘 + 发送 WS Close (2s 预算)
    Net->>Net: 超时未退出连接执行 Abort
    Net->>Net: 有界等待活跃连接 finally 完成 updateOnLogout (总预算 5s)
    Net-->>PM2: StoppingAsync 完成

    Note over Cfg,Kestrel: 优雅停机阶段 2（IHostedService.StopAsync，反向，ShutdownTimeout=8s）
    PM2->>Kestrel: StopAsync() (活跃 WS 已清空, 秒停)
    Kestrel-->>PM2: 已停止
    PM2->>Bg: StopAsync()
    Bg-->>PM2: 已停止
    PM2->>Net: StopAsync() (幂等复用 shutdownAsync, 立即返回)
    PM2->>Orleans: SiloHostedService.StopAsync() (updateOnLogout 已完成)
    Orleans-->>PM2: 已停止
    PM2->>Cfg: StopAsync() -> 进程退出, LogManager.Shutdown()
```

---

## 5. 传输层核心设计

### 5.1 常量与标识
- `ConnectionId`：`Guid.NewGuid().ToString("N")`（32 位十六进制字符串，不依赖 Kestrel 底层 `ConnectionContext.ConnectionId`）。
- `WebSocketOptions`：`KeepAliveInterval = Timeout.InfiniteTimeSpan`（禁用协议层 Ping，以 **10s 应用层心跳 + 20s 服务端空闲扫描**为单一保活真源）。
- 建议默认参数（可做成 `NetService` 可选构造参数/Options 便于测试注入短超时，**无需暴露到 `appsettings.json`**）：
  - 空闲断连阈值：`KeepAliveTimeoutSeconds = 20`
  - 空闲扫描周期：`IdleScanInterval = TimeSpan.FromSeconds(1)`
  - 读缓冲大小：`ReceiveBufferBytes = 16 * 1024`（16 KB，`ArrayPool<byte>.Shared` 租用）
  - 单消息最大字节数：`MaxMessageBytes = 4 * 1024 * 1024`（4 MB）
  - 分片重组缓冲收缩阈值：`RetainedWriterThresholdBytes = 64 * 1024`（64 KB）
  - 单连接发送队列容量：`SendChannelCapacity = 256`
  - 单连接入站并发处理上限：`MaxConcurrentHandlersPerConnection = 32`
  - 停机刷盘关闭超时：`ShutdownDrainTimeout = TimeSpan.FromSeconds(2)`
  - 停机等待全部连接清理（含 `updateOnLogout`）总超时：`ShutdownWaitConnectionsTimeout = TimeSpan.FromSeconds(5)`

### 5.2 入站接收、分片重组与并发派发
1. **接收循环**：
   - 使用 `ArrayPool<byte>.Shared.Rent(16 * 1024)` 租用读缓冲（在 `finally` 归还）。
   - 调用 `webSocket.ReceiveAsync(rentedBuffer.AsMemory(), connection.receiveCancellationToken)`。
   - 帧类型分支：
     - `WebSocketMessageType.Close`：若连接仍可发 CloseOutput，调用 `CloseOutputAsync(NormalClosure, ...)` 并退出读循环。
     - `WebSocketMessageType.Text`：记 Warning，调用 `closeWithStatusAsync(WebSocketCloseStatus.InvalidMessageType, "Binary only")` 并退出。
     - `WebSocketMessageType.Binary`：
       - **快路径**：`result.EndOfMessage && !hasBufferedFragments` -> 若 `result.Count > MaxMessageBytes`，以 `MessageTooBig` 断开；否则直接以 `rentedBuffer.AsSpan(0, result.Count)` 零拷贝反序列化 `MessageContainer`。
       - **分片路径**：写入 `ArrayBufferWriter<byte>`；每次追加前检查 `writer.WrittenCount + result.Count > MaxMessageBytes`（防整数溢出可写 `result.Count > MaxMessageBytes - writer.WrittenCount`），超限记 Warning 并以 `WebSocketCloseStatus.MessageTooBig` 断开；直至 `result.EndOfMessage == true` 时解析 `writer.WrittenSpan`。解析后若 `writer.Capacity > RetainedWriterThresholdBytes` 则重建/释放大缓冲，防止单个大消息导致连接长期占用数 MB 内存；否则 `writer.Clear()` 复用。
2. **收到完整有效二进制消息后的处理**：
   - 更新活跃时间戳：`connection.setLastActivityTimestamp(Timer.getCurrentTimestamp())`（内部 `Volatile.Write` / `Interlocked`）。
   - 校验全局限流 `connection.checkAndUpdateLimiter(NetRequestLimiter.getLimiterForAll())`；不通过则发送 `MsgCommonError(ErrorCode = Common_RequestTooFrequent_0001)` 并 `continue`。
   - 反序列化 `MessageContainer.Parser.ParseFrom(payloadSpan)`；失败（`InvalidProtocolBufferException`）记 Warning 并忽略（不崩进程，保持容错，避免单包异常打崩连接循环）；若为 `null` 则忽略。
3. **有界并发派发与异常隔离**：
   - 读循环先 `await handlerSemaphore.WaitAsync(receiveCt)`（`SemaphoreSlim(32, 32)`），自然形成单连接入站背压；
   - 派发异步任务执行 `await NmhPublics.handle(netService, clusterClient, connectionId, container)`；
   - 外层统一 `try/catch (Exception ex)` 记录 Error 日志（含 `connectionId`、`userId`），在 `finally` 中 `handlerSemaphore.Release()`。
   - **重要**：连接断开时，读循环退出后应妥善等待在途 handler 完成或允许其安全结束（不在仍有活跃并发时提前 `Dispose` `SemaphoreSlim`，否则会抛 `ObjectDisposedException`；推荐仅在确定无在途引用或让 GC 回收无原生句柄的 `SemaphoreSlim`，避免使用 `AvailableWaitHandle`）。

### 5.3 出站有界发送通道（`Channel<byte[]>`）与生命周期状态机
每连接状态使用 `Interlocked` 原子字段管理：
- `StateOpen = 0`
- `StateDraining = 1`（停机优雅刷盘中：不再接收新业务写入，发送泵把已入队消息刷完并发送 `CloseOutputAsync(NormalClosure)`）
- `StateClosing = 2`（立即关闭：取消收发 CTS、完成 Channel、尽力发送指定 CloseStatus 或 Abort）

设计要点：
1. **单消费者发送泵**：
   - `Channel.CreateBounded<byte[]>(new BoundedChannelOptions(256) { SingleReader = true, SingleWriter = false, FullMode = BoundedChannelFullMode.Wait })`（因为生产者只调 `TryWrite`，不会异步等待阻塞业务线程）。
   - `runSendLoopAsync` 持续 `await _sendChannel.Reader.WaitToReadAsync(_sendCts.Token)` + `TryRead`，逐条 `await _webSocket.SendAsync(msg, WebSocketMessageType.Binary, endOfMessage: true, _sendCts.Token)`，保证同一连接上发送严格保序且同一时刻仅有一个 `SendAsync` 调用（满足 `System.Net.WebSockets.WebSocket` 线程安全要求）。
2. **`send(NetPacket netPacket)`**：
   - 若 `_state != StateOpen` 直接返回（避免在关闭/刷盘时误判为慢消费者或打无意义错误日志）。
   - 调用 `_sendChannel.Writer.TryWrite(netPacket.bytes)`：若返回 `false`，**必须再次校验 `Volatile.Read(ref _state) != StateOpen`**（防止与停机完成 Channel 并发竞态时误判为慢消费者）；仅当仍为 `StateOpen` 时判定为**慢消费者**，记录 Warning（含 `connectionId`、`userId`）并立即调用 `close()` 断开连接防 OOM。
3. **异常与退出**：
   - `SendAsync` 抛出 `WebSocketException` / `OperationCanceledException` / `Exception` 时：非正常取消则记录 Debug/Warning，随后统一触发 `close()`（取消 `_receiveCts` 使读循环退出进入 `finally` 清理）。
4. **单发送者不变量与关闭方法**：
   - **仅 `runSendLoopAsync` 允许调用 `_webSocket.SendAsync` 与 `_webSocket.CloseOutputAsync`**（严禁读循环并发调用 `CloseOutputAsync`）。
   - 立即断连 `close()`：幂等推进 `_state` 至 `StateClosing`，调用 `_sendChannel.Writer.TryComplete()`，取消 `_receiveCts` 与 `_sendCts`，并安全调用 `_webSocket.Abort()`（防止半开/卡死连接长期悬挂）。
   - 协议错误断连 `closeWithStatusAsync(status, desc)`（对端 Close / Text / 超 4 MB）：记录待发送的 `CloseStatus`/`Description` 并将 `_state` 由 `StateOpen` 原子切为 `StateClosing`、完成 Channel，**不立即调用 `Abort()`**，由 `runSendLoopAsync` 发送 `CloseOutputAsync`（仅在握手超时时回退 `close()`），确保客户端稳定收到准确的 `CloseStatus`（不被 TCP RST 吞掉）。
5. **停机优雅断连 `drainAndCloseAsync(TimeSpan timeout)`**：
   - 通过 `Interlocked.CompareExchange(ref _state, StateDraining, StateOpen)` 原子进入刷盘态（若此前已 `StateClosing` 直接返回）。
   - 停机路径提供专用方法 `tryEnqueueShutdownDisconnect(byte[] msg)`：在 `StateOpen` 尚未切为 `StateDraining` 前入队 `MsgCommonServerDisconnect`，再切为 `StateDraining` 并 `Writer.TryComplete()`。
   - **避免丢失停服通知**：发送泵读完所有剩余消息（含 `MsgCommonServerDisconnect`）后，若 `_state == StateDraining` 且 WebSocket 仍处于 `Open`/`CloseReceived`，用剩余超时执行 `CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "Server shutting down", cts.Token)`，然后取消 `_receiveCts`。
   - 若超时仍未结束，强制 `close()`（Abort）。

### 5.4 单连接限流器与时间戳线程安全
- `_lastActivityTimestamp` 改用 `Volatile.Read(ref _lastActivityTimestamp)` 与 `Volatile.Write(ref _lastActivityTimestamp, timestamp)`（或 `uint` 通过 `Interlocked` / `long` 读写，注意 `Volatile.Read(ref uint)` 在 C#/.NET 原生支持）。
- `checkAndUpdateLimiter(NetRequestLimiter limiter)` 改用 `private readonly Lock _limiterLock = new();` + `Dictionary<int, (double Score, double LastRequestTimeMs)>`（值元组原地覆盖字典条目，消除并发竞态与每次数组分配）。
- 保留现有令牌桶/泄漏桶评分公式不变：
  `newScore = Math.Max(0, entry.Score - (currentTime - entry.LastRequestTimeMs) * limiter.scoreRecoveryPerMs) + 1;`

### 5.5 断连清理顺序不变量（Critical Invariant）
`handleWebSocketAsync` 的 `finally` 块必须严格按以下顺序执行：
1. 调用 `removeConnection(connectionId)`（从 `_allConnections` 移除）。
2. 调用 `deleteFromUserConnection(connectionId, out var endedSessionStartTimestamp)`。
   > **为什么顺序不能反**：`tryAddUserConnection` 依赖“先加入映射 -> 再二次检查 `getConnection(connectionId)` 是否仍存在 -> 不存在则回滚移除”的竞态防线（见 `NetService.cs:510-529`）。只有先 `removeConnection` 再 `deleteFromUserConnection`，才能杜绝登录与断连并发时把已断连接永远残留为“在线”幽灵用户。
3. 若移除返回了 `{ } userId` 且 `endedSessionStartTimestamp is { } startTimestamp`：
   - **必须 `await`** `this._clusterClient.GetGrain<IGrainUser>(userId).updateOnLogout(startTimestamp, Timer.getCurrentTimestamp())`，包裹 `try/catch` 记录错误日志。
   - **停机路径**下该 `await` 会被 `NetService.StopAsync` 跟踪等待（与 `_activeConnectionTasks` 集合配合，受 5s 总预算保护），确保在 Orleans Silo 停止前尽可能完成在线时长落库。
4. 归还读缓冲、释放发送泵 Task、从 `_activeConnections` 移除追踪。

### 5.6 空闲扫描、`Timer.cs` 修复与每日聊天清理拆分
- **`NetService` 空闲连接扫描**：
  - 使用可取消的 `PeriodicTimer(TimeSpan.FromSeconds(1))` 运行在 `NetService` 的后台任务中（每次 tick 包裹 `try/catch` 记录错误，避免单次异常杀掉扫描循环）。
  - **防 `uint` 无符号下溢**：比较条件必须写作：
    `var last = connection.getLastActivityTimestamp();`
    `if (currentTimestamp > last && currentTimestamp - last > keepAliveTimeoutSeconds) { connection.close(); }`
- **`Twgs.Common/src/Helpers/Timer.cs` 重构**：
  - `getCurrentTimestamp()` 改为 `(uint)DateTimeOffset.UtcNow.ToUnixTimeSeconds()`（零锁、零漂移）。
  - `getServerRunTime()` 改为 `Stopwatch.GetElapsedTime(StartTimestamp)`（其中 `private static readonly long StartTimestamp = Stopwatch.GetTimestamp();`，单调时钟免疫 NTP 回拨/夏令时）。
  - **保留** `utcToTimestamp(DateTime dateTime)` 的原始减法逻辑 `(uint)(dateTime - Timer.DateTimeUtc1970).TotalSeconds`，避免对 `DateTimeKind.Unspecified` 实参抛出异常或行为偏移。
  - 删除 `SystemTimer`、`TickListenerList`、`AddTickListener`、`OnTimerTick`、`TickListener`。
- **新增 `Twgs.MainServer/src/Helpers/ChatCleanupHostedService.cs`**（继承 `BackgroundService`）：
  - 启动时记录 `_lastCleanupUtcDate = DateOnly.FromDateTime(DateTime.UtcNow)`（保持与原行为一致，避免每次重启进程立即触发一次全表清理；或者若当天重启后需补跑可由新会话按需确认——默认记录当前 UTC 日期，次日 UTC 0 点后首次 tick 触发，与原逻辑最贴近且零额外启动压力）。
  - 使用 `PeriodicTimer(TimeSpan.FromMinutes(1))` 检查 `var today = DateOnly.FromDateTime(DateTime.UtcNow);`：
    - 当 `today > _lastCleanupUtcDate` 时执行 `await _clusterClient.GetGrain<IGrainChatManager>(0).deleteExpiredMessages()`；
    - 成功后再更新 `_lastCleanupUtcDate = today;`；
    - 异常捕获并 `LogError`（下一分钟会自动重试，绝不因跳秒整天漏清理）。

---

## 6. 分阶段实施清单（可直接按序执行）

### Phase 1：公共层修复与死代码清理（`Twgs.Common` / `Twgs.Grains.Interfaces`）（已完成）
- **删除**：
  - `Twgs.Common/src/Net/INetClientConnectionBAK.cs`
  - `Twgs.Grains.Interfaces/src/Net/INetManager.cs`
- **修改**：
  - `Twgs.Common/src/Helpers/Timer.cs`：改用 `DateTimeOffset.UtcNow` + `Stopwatch.GetElapsedTime`，移除 `SystemTimer`/`AddTickListener`/`TickListenerList`。
  - `Twgs.Common/src/GameConfig/GcMisc.cs`：移除无引用的 `TimerParams`。
  - `Twgs.Common/src/Net/NetPacket.cs`：清理注释掉的旧 4 字节头构造。
  - `Twgs.Common/src/Net/INetService.cs`：按第 2.3 节移除 8 个无用/插件专用方法。
  - `Twgs.Common/src/Net/UserConnectionMap.cs`：移除未使用的 `add`、`removeByUserId`、1 参 `removeByConnectionId`。
  - `Twgs.Common/src/ServerConfigurations/ServerConfigurationManager.cs`（或 `ServerConfigurationDict.cs`）：抽取单一 `resolveConfiguration(IConfiguration)` 方法供 `Program.cs` 与 `ServerConfigurationManager` 复用。
- **Phase 1 注意**：`INetClientConnection` 可保持精简接口（确认 `checkAndUpdateLimiter`、`getIpAddress`、`getConnectionId`、`getLastActivityTimestamp`、`setLastActivityTimestamp`、`send`、`close` 均为在用方法）。

### Phase 2：Kestrel 原生 WS 传输层与宿主重构（`Twgs.MainServer`）（已完成）
- **删除**：
  - `Twgs.MainServer/src/Net/NetHub.cs`
  - `Twgs.MainServer/src/Net/NetServiceBAK.cs`
  - `Twgs.MainServer/src/Net/NetClientConnectionBAK.cs`
- **新增**：
  - `Twgs.MainServer/src/Helpers/ChatCleanupHostedService.cs`
  - `Twgs.MainServer/src/Net/NetServiceOptions.cs`
  - `Twgs.MainServer/src/Net/NetEndpointExtensions.cs`（含 `mapWebSocketEndpoint`、`parseListenPort`、`resolveCertificatePath`、`loadServerCertificate`）
- **重写/修改**：
  - `Twgs.MainServer/Twgs.MainServer.csproj`：删除 `TouchSocket`、`TouchSocket.Http` 及注释掉的旧包/旧项目引用。
  - `Twgs.MainServer/src/Net/NetClientConnection.cs`：按第 3.4 与第 5 节实现（`WebSocket`、`Channel<byte[]>` 有界 256 单泵、原子状态机、`SemaphoreSlim(32)`、`Lock` 限流、`Volatile` 时间戳、`resolveClientIp`、优雅刷盘与立即 Abort）。
  - `Twgs.MainServer/src/Net/NetService.cs`：按第 3.3、4.2、5 节实现（实现 `IHostedLifecycleService`，在 `StoppingAsync` 执行幂等 `shutdownAsync`；暴露 `handleWebSocketRequestAsync(HttpContext)`、`_isReady`/`_isStopping` 门控、分片重组 + 4 MB 上限 + 64 KB 释放阈值、`PeriodicTimer` 1s 空闲扫描、停服广播与有界刷盘+等待 `updateOnLogout`、可测试配置参数 `NetServiceOptions`）。
  - `Twgs.MainServer/src/Program.cs`：改为 `WebApplication.CreateBuilder` + 显式解析端口与 `NetEndpointExtensions.loadServerCertificate` + `.UseOrleans` + `app.mapWebSocketEndpoint(...)` + `HostOptions.ShutdownTimeout = 8s` + 在 `UseOrleans` 后通过 `builder.Host.ConfigureServices` 注册服务（第 4.2 节）+ `await app.RunAsync()`；清理所有旧注释。
  - `Twgs.MainServer/appsettings.json`：删除 `LegacyWithSsl`、`LegacyWithoutSsl`、`TestWithSsl`、`TestWithoutSsl`。
  - `Twgs.MainServer/Properties/launchSettings.json`：`"launchBrowser": false`。
  - `Twgs.MainServer/publish.bat`：删除过期 `rmdir "bin/Release/net7.0/linux-x64" /S /Q`。

### Phase 3：客户端清理与心跳 Bug 修复（`TinyWarsClientInVite`）（已完成）
- `src/networks/Manager.ts`：删除 `USE_SIGNALR` 及全部 SignalR 注释分支；同时修复 `resetConnection()` 在销毁已打开连接（`wasOpened === true`）时未派发 `NetworkDisconnected` 的半开重连缺陷（先将 `NetworkStore` 更新为 `reconnecting` 再派发 `NetworkDisconnected`，确保 `Users_Model` 重置登录态以便 `AppCore` 重连后自动重新登录，并让 `DomainReadModelRegistry` 中止旧的在途请求）。
- `src/networks/WebsocketConnection.ts`：日志 `rawBytes.byteLength + 4` 改为 `rawBytes.byteLength`。
- `src/timer/TimerModel.ts`：修复 `heartbeat()`：
  ```ts
  function heartbeat(): void {
      if (!_isHeartbeatAnswered) {
          _clearHeartbeatInterval();
          if (!Networks_Manager.checkCanAutoReconnect()) {
              UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0013));
          } else {
              UiBridges_AppUiBridge.showToast(Lang_Utils.getText(Lang_TextType.TextType.A0008));
              Networks_Manager.init();
          }
          return;
      }

      _isHeartbeatAnswered = false;
      Timer_TimerProxy.reqCommonHeartbeat(_heartbeatCounter);
  }
  ```
  > 已复核：超时进入 `!_isHeartbeatAnswered` 时先调用 `_clearHeartbeatInterval()` 停止 10s 定时轮询（避免 `!checkCanAutoReconnect()` 时重复弹 `A0013` 或在重连退避期继续触发 tick），随后直接 `return;` 不再发包；重连成功后 `_onNotifyNetworkConnected()` 会重新注册 10s 定时器、置 `_isHeartbeatAnswered = true`、重置 `_heartbeatCounter = 0` 并立即调用 `heartbeat()`。
- 新增回归测试：`tests/timer-heartbeat.test.mjs`（覆盖正常回包与错误 counter 忽略、半开超时触发重连与 `NetworkDisconnected`/登录态清理/重连重置 counter=0、禁用自动重连时弹 `A0013` 并停表不发包、`WebsocketConnection` 日志长度无 `+4` 偏移及 `Manager.ts` 无 SignalR 残留）。

### Phase 4：服务端 xUnit 集成测试项目与全量验收（已完成）
- 最小测试可观测性调整：`Twgs.MainServer.csproj` 增加 `<InternalsVisibleTo Include="Twgs.MainServer.Tests" />`；`NetService.cs` 增加 `internal ConnectionIdType[] getAllConnectionIds()`（未改动 `INetService` 与传输层行为）。
- 新建 `../TinyWarsGameServerCs/Twgs.MainServer.Tests/Twgs.MainServer.Tests.csproj`（`net10.0`，引用 `Microsoft.AspNetCore.App`、`Microsoft.NET.Test.Sdk` `17.14.1`、`xunit` `2.9.3`、`xunit.runner.visualstudio` `2.8.2`、`CommonProto.dll` 及 `Twgs.MainServer`），并已加入 `TinyWarsGameServerCs.sln`。
- 测试基础设施：`TestInfrastructure/TestDoubles.cs`（`StubServerConfigurationManager`、`StubClusterClient`、`StubGrainUserProxy`、`RecordingHostedService`）与 `TestInfrastructure/KestrelTestServer.cs`（基于真实 Kestrel `IPAddress.Loopback:0` 回环端口与 `NetEndpointExtensions.mapWebSocketEndpoint`）。
- 覆盖全部 **10 项核心场景**（共 34 个 xUnit 用例，均已通过）：
  1. **启动门控**（`NetEndpointAndStartupTests`）：`IsReady == false` 时 `"/"` HTTP 与 WS 升级均返回 `503`；`StartAsync` 置就绪后正常 `101` 升级并完成断连清理。
  2. **路由与非 WS 拒收**（`NetEndpointAndStartupTests`）：普通 HTTP `GET /` 返回 `400` 且不含 `Server` 头；`/other`、`/healthz` 返回 `404`；非根路径 WS 升级返回 `404`；另覆盖 `parseListenPort` 边界用例。
  3. **`CF-Connecting-IP` 解析**（`ClientIpResolutionTests`）：含纯单元测试与真实 Kestrel 集成测试，验证 `isDevelop = false` 下优先读取有效 `CF-Connecting-IP` 并标准化 IPv4-mapped IPv6（`::ffff:1.2.3.4` -> `1.2.3.4`）、缺失/非法头回退 `RemoteIpAddress`，以及 `isDevelop = true` 时忽略 `CF-Connecting-IP`。
  4. **多帧分片二进制消息重组**（`WebSocketFramingAndLimitsTests`）：4 帧分片心跳重组回包；> 64 KB（100 KB）6 帧大分片重组并验证缓冲收缩/重置后同连接后续分片心跳仍正常。
  5. **超 4 MB 消息拒收**（`WebSocketFramingAndLimitsTests`）：分片累计 `4 MB + 1` 字节与单帧 `4 MB + 1` 字节均返回 `WebSocketCloseStatus.MessageTooBig` 且无连接泄漏。
  6. **Text 帧拒收**（`WebSocketFramingAndLimitsTests`）：文本帧返回 `WebSocketCloseStatus.InvalidMessageType` 且无连接泄漏。
  7. **出站 `Channel<byte[]>` 并发保序**（`OutboundChannelAndBackpressureTests`）：3 波次 × 4 线程 × 40 条并发有序写入，验证客户端严格保序、无丢失唤醒、无重复。
  8. **慢消费者背压断连**（`OutboundChannelAndBackpressureTests`）：客户端停止读取后服务端连续发送 64 KB 包填满队列并触发断连，验证 `_allConnections`、`UserConnectionMap` 归零且触发 `updateOnLogout`。
  9. **限流并发安全与空闲超时**（`LimiterAndIdleTimeoutTests`）：16 线程 × 20 次并发调用 `checkAndUpdateLimiter` 无异常且精确放行 20 次、恢复逻辑正常；短超时（`KeepAliveTimeoutSeconds = 1`、扫描 `100ms`）下空闲连接被踢、持续发有效二进制包的活跃连接保持存活并正常响应心跳。
  10. **优雅停机**（`GracefulShutdownTests`）：覆盖完整 `WebApplication.StopAsync()`（验证停机期间新连接返回 `503`、收到 `MsgCommonServerDisconnect(ServerDisconnect0001)` 与 `NormalClosure`、且 `updateOnLogout` 在 `mockSilo:stop` 前完成）、直接调用 `NetService.StopAsync()` 幂等性与停机后 `503`，以及非配合客户端超时强制 `Abort` 后仍完成 `updateOnLogout`。
- 全量验证结果（2026-12-25）：
  - 服务端：`dotnet build TinyWarsGameServerCs.sln --no-restore --disable-build-servers -m:1 --verbosity minimal`（0 警告，0 错误）；`dotnet test TinyWarsGameServerCs.sln --no-build --disable-build-servers -m:1 --verbosity minimal`（**34 通过 / 0 失败 / 0 跳过**，耗时 4s）。
  - 客户端：`npm run check`（0 错误）；`node --experimental-vm-modules --test tests/internal-modules.test.mjs tests/network-lang-store.test.mjs tests/notifications-dispatcher.test.mjs tests/infra-batch1.test.mjs tests/timer-heartbeat.test.mjs`（**28 通过 / 0 失败 / 0 跳过**，耗时 27.3s）。

> 注：如果 `Twgs.MainServer` 内部类/构造需要被测试访问，可采用 `public sealed class NetServiceOptions` + 将路由映射逻辑提取为 `NetEndpointExtensions.mapWebSocketEndpoint(this WebApplication app, NetService netService)` 供 `Program.cs` 和测试宿主共用，避免在测试里复制一份中间件。

---

## 7. 验证命令与上线前核查清单

### 7.1 自动化验证命令
**服务端（`d:\Project\TinyWars\TinyWarsGameServerCs`）**：
```powershell
dotnet build TinyWarsGameServerCs.sln --verbosity quiet
dotnet test TinyWarsGameServerCs.sln
```
> 留意区分预先存在的 NuGet 警告与新增编译/测试错误；若沙箱外需要 restore `xunit` 包，按环境授权执行 `dotnet restore` 后再跑 `--no-restore` 构建与测试。

**客户端（`d:\Project\TinyWars\TinyWarsClientInVite`）**：
```powershell
npm run check
node --experimental-vm-modules --test tests/internal-modules.test.mjs tests/network-lang-store.test.mjs tests/notifications-dispatcher.test.mjs tests/infra-batch1.test.mjs
```
（外加 Phase 3 新增的心跳测试文件。）

### 7.2 本地前后端联调手测要点
1. 启动 `Twgs.MainServer`（`DevelopmentA`），确认控制台监听 `0.0.0.0:4000`（不再出现默认 `5000` 端口）。
2. 用 `curl` 探针确认：`GET http://127.0.0.1:4000/` 返回 `400`，`GET http://127.0.0.1:4000/foo` 返回 `404`。
3. 浏览器客户端连接后完成：登录 -> 心跳同步服务端时间（观察日志无 `+4` 误差且正常接收 `MsgCommonHeartbeat`）-> 大地图/回放读取 -> 正常退出。
4. 按 `Ctrl+C` 停止服务端，验证浏览器弹出停服提示（`MsgCommonServerDisconnect`）且服务端日志无异常栈、`updateOnLogout` 已在 Orleans 停止前完成、进程 2-3 秒内干净退出。

### 7.3 生产发布前核查清单（拓扑 1A）
1. **防火墙核查**：确认 VPS 防火墙 / 云安全组仅允许 Cloudflare IP 段访问 TCP `4001/4002/4003/4005`（防止公网直连伪造 `CF-Connecting-IP`）。
2. **证书核查**：确认发布产物目录下 `Resource/Certificate/cloudflare_2_tinywars.online.pfx` 正常拷贝且未过期（Linux 部署环境验证 `X509CertificateLoader.LoadPkcs12FromFile` 权限与密码）。
3. **PM2 核查**：确认 `PM2_KILL_TIMEOUT=10000` 大于宿主 `ShutdownTimeout=8s`；发布后执行一次优雅重启观察日志：`NetService` 先刷盘 -> `SiloHostedService` 停止 -> Kestrel 退出 -> NLog 正常落盘。
4. **线上抽查**：发布后抽查一次用户登录记录与新注册限流，确认记录的 IP 已由 Cloudflare 边缘节点 IP 变为真实玩家 IP。

---

## 8. 关键实现陷阱与不变量汇总（Pitfalls & Invariants）

1. **禁止把 `wss://` 传给 `UseUrls`**：Kestrel 只认 `http://` / `https://`；应显式解析端口并使用 `ListenAnyIP(port)` + `UseHttps(...)`。
2. **`uint` 时间戳相减防下溢**：空闲判定必须先判断 `currentTimestamp > lastActivity`，否则并发瞬间 `lastActivity > currentTimestamp` 会导致 `uint` 回绕触发误踢。
3. **.NET 10 `WebApplicationBuilder` 将 `GenericWebHostService` 追加在末尾**：虽然启动时 Kestrel 会等前置服务就绪，但仍保留 `_isReady` 防御性门控（在未就绪或停机时返回 `503`）。
4. **`NetService` 必须在 `UseOrleans(...)` 之后通过 `builder.Host.ConfigureServices(...)` 注册并实现 `IHostedLifecycleService`**：因 `GenericWebHostService` 排在列表末尾，仅靠 `StopAsync` 会导致 Kestrel 先等待长连接直至超时才轮到 `NetService.StopAsync`。在 `StoppingAsync` 中执行幂等 `shutdownAsync` 可保证停机广播、刷盘和 `updateOnLogout` 在 Kestrel 与 Orleans Silo **仍存活**时完成。
5. **断连清理顺序不可颠倒**：必须先 `removeConnection(connectionId)`，再 `deleteFromUserConnection(connectionId, out ...)`，才能维持与 `tryAddUserConnection` 二次检查的竞态防线。
6. **大消息后及时释放 `ArrayBufferWriter`**：单消息上限 4 MB，若连接偶发收到大包后一直保留 4 MB 容量，千级连接会造成内存膨胀；解析完若 `Capacity > 64 KB` 即丢弃重建。
7. **相对 `.pfx` 证书路径解析**：优先按 `AppContext.BaseDirectory` 解析并回退 `Environment.CurrentDirectory`，避免从不同 cwd 启动进程时找不到证书。
8. **`Timer.utcToTimestamp(DateTime)` 兼容 `Unspecified`**：保留原减法实现，不要盲目替换为 `new DateTimeOffset(dateTime).ToUnixTimeSeconds()`（在非 UTC 时区机器上会对 `Unspecified` 施加本地时区偏移导致结果变化）。
9. **保持 `LoginCollision` 现有业务语义**：被顶号的连接只收 `MsgUserLogout(Reason = LoginCollision)` 并移出 `UserConnectionMap`，不要在服务端强关其 TCP/WS 连接。
10. **不要提前 `Dispose` 并发在途仍在使用的 `SemaphoreSlim`**：否则连接断开瞬间正在收尾的 handler `Release()` 会抛 `ObjectDisposedException`。
11. **Windows Schannel 与 Linux `.pfx` `X509KeyStorageFlags` 差异**：Windows 上 `MachineKeySet | PersistKeySet` 在无 MachineKeys 写权限时会报误导性的 `ERROR_INVALID_PASSWORD`（`指定的网络密码不正确。`），而 `EphemeralKeySet` 虽可加载但会被 Windows Schannel 在 `wss://` 服务端 TLS 握手阶段中断；因此通过 `NetEndpointExtensions.loadServerCertificate` 在 Windows 使用 `DefaultKeySet`、在非 Windows（Linux/OpenSSL）使用 `EphemeralKeySet`（纯内存不落盘）。
12. **`WebSocket` 单发送者不变量**：严禁在读循环与发送泵之间并发调用 `CloseOutputAsync` / `SendAsync`；统一经 `runSendLoopAsync` 发送关闭帧，并在等待关闭握手超时前不要过早 `Abort()`，避免 TCP RST 吞掉 `MessageTooBig` / `InvalidMessageType` 等 `CloseStatus`。
