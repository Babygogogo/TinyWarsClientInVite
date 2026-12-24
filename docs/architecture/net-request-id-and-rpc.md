# TinyWars WebSocket 8 字节帧头与全链路 RPC 改造规格与里程碑蓝图

> **文档定位**：TinyWars 跨三仓实施 **8 字节对齐二进制帧头 + 后端 Kestrel/正交 `INetService`/`NetHandlerRegistry` + 前端 `Networks_Rpc`/独立 `ReadResource`/Legacy Bridge** 的唯一权威规格与里程碑蓝图（**M0–M9**，含 M1a/M1b 切片）。
> **背景与约束**：远期将接入 **React + Tailwind** 渲染非棋盘 UI（不做 URL 路由），Egret 仅保留战局棋盘与地图预览；施工期间不并行开发其他功能、不中途上线，完工后统一上线。每里程碑独立可编译、可测、可运行；新会话结合根目录 `AGENTS.md` 与 `.agents/skills/`（`tinywars-proto-config-pipeline`、`tinywars-local-dev`）即可按章执行。
> **涉及仓库（同级于 `d:\Project\TinyWars\`）**：`TinyWarsExternals`（`CommonProto.proto`、`ProtoGenerator`、`ErrorCodeGenerator`）、`TinyWarsGameServerCs`（.NET 10 + Orleans 9.1.2 单进程 co-hosted Silo）、`TinyWarsClientInVite`（Vite 8 + TypeScript 6 ESM）。

---

## 1. 核心架构不变量（Non-Negotiable Invariants）

1. **8 字节对齐帧头与纯注册表 Schema**：所有 WS 二进制帧统一为 `[uint32 requestId (4B LE)][uint16 msgCode (2B LE)][uint8 flags (1B)][uint8 reserved (1B)][raw C / S protobuf]`；`MessageContainer` 仅作 `msgCode` 字段号注册表（不动结构、不包 `oneof`），彻底退出线缆与服务端运行时（见 3.1–3.2）。
2. **`ProtoGenerator` 纯 Schema + 启动期 `NetHandlerRegistry`**：`ProtoGenerator` 只生成纯 Schema（跳过前端 293 个死外壳与服务端 `MessageContainerAccessor.cs`，输出 `NetProtocolMap.ts` 与 `NetPacket.Generated.cs`）；服务端零新 `.csproj`、零 Roslyn 生成器，改由 `NetHandlerRegistry.cs` 启动期反射扫描 `Nmh*` 方法与 `[AllowAnonymous]`/`[RateLimit]` 特性，构建单一 `O(1)` `IHandlerInvoker?[maxMsgCode + 1]` 数组（热路径零反射、零装箱）（见 3.2、4.3）。
3. **统一 `RpcContext`/`ReplyReceipt` 边界与 Orleans 序列化安全**：280 个 `Nmh` 统一 `Task<ReplyReceipt<MsgXxx.Types.S>>` 边界签名；`NetPacket` 为零分配 `readonly record struct`，`NetPacket<TResponse>` 为不可空 `sealed class`，`ReplyReceipt<TResponse>` 复用静态单例 `Sent`/`NotSent`（0 分配）。Grain 接口严禁返回裸未标注 Protobuf DTO，只允许 `NetPacket<TRes>`、`byte[]` 或 `Orleans.Immutable<T>`；`RpcReplyTarget<TRes>` 严格收束到真正需要 turn 内先回包再 Push 的 Grain（见 4.1–4.2）。
4. **入口 10 步守卫与规范化双桶限流**：入站反序列化前依次执行停服静默丢弃、帧长守卫、前置合并 `0003`/`0005`（`requestId = 0` 拒收重复 ID，防误杀与白耗 CPU）、`FrameFlags` 校验、单次查表原子双桶限流（强制 `maxBurst >= 1`、`LimiterState` 值类型 + C# 13 `Lock`）、鉴权与 `[OneWay]` 15s 节流活跃更新（见 4.3、4.5）。
5. **Kestrel 原生 WS 与 Blob 外置分流**：M0 仅将 TouchSocket 迁至 Kestrel 原生 `WebSocket`（`ListenAnyIP(port)`、`KeepAliveInterval = 20s`/`KeepAliveTimeout = 15s`、严格单队列 FIFO `BoundedChannel`、`IHostedLifecycleService.StoppingAsync` + `_activeConnectionTasks` 有界收敛）；公开大 Blob（地图、录像）移出 M0，于 M2/M6 优先走静态文件/对象存储 + CDN，若由 Kestrel 托管必须补齐限流、压缩、多源 CORS、版本强校验与录像缓存防击穿（见 4.3–4.4）。
6. **前端传输层纯净与错误/取消严格分离**：`Networks_Manager` 对 `LegacyEventSink` 零依赖；严格区分 `system_error`（顶层 `retryAfterMs`）与 `business_error`（强类型 `MsgXxx.S`）；`request`/`call` 以条件类型严格区分 `EmptyRequestMsgName` 与 `NonEmptyRequestMsgName`；`AbortSignal` 仅用于只读查询；`Networks_Retry` 遇 `retryAfterMs > maxAutoRetryWaitMs`（默认 `10_000 ms`）立即 fail-fast（见 5.1）。
7. **独立纯净 `ReadResource` 与微批聚合**：旧 `{ accessor }` 实现隔离至 `LegacyReadResource.ts`（M9 删除）；纯净 `ReadResource.ts` 支持 `loadOrThrow`、纯读 `getSnapshot` 的可选 LRU、`coalesce`/`restart`、断线/取消回滚与 `afterCommit`；`Networks_RpcReadResource` 将 `backgroundRequestLimiter` 置于 `createBatchLoader`（`queueMicrotask`、`<= 100`、空洞写 `null`、引用计数 abort）之下（见 5.3）。
8. **同步提交优先的单一因果队列 + 依赖倒置 Legacy Bridge**：领域 `apply` 原则上纯同步写内存（IDB 异步 write-behind）；`Networks_Rpc` 以单一共享尾链 `_commitTail` 统筹 `call()` 与 `onPushCommit()`（空队列且同步时零微任务直通）；全部领域命令留在 `src/internal.ts`（大域拆 `Commands.ts`）；`LegacyCommandBridge.ts` 经 `internalLegacy.ts` 重导出并内置 7 项 `LEGACY_EVENT_NAME_OVERRIDES`，保 123 个旧面板零改动（见 5.4–5.6）。

---

## 2. 跨端通信架构图

```mermaid
flowchart LR
    subgraph Client["TinyWarsClientInVite (TS 6 + Vite 8)"]
        direction TB
        ReactOrApp["React / AppCore\n(async/await + try/catch;\nscoped ESLint no-floating-promises;\nunified domain API)"]
        LegacyPanel["Legacy Egret Panels\n(0 edits across 123 files)"]
        LegacyBridge["LegacyCommandBridge + 25 Thin Facades\n(internalLegacy.ts namespaces;\ninjects LegacyEventSink;\nLEGACY_EVENT_NAME_OVERRIDES x7;\nowns 5 business_error Msg*Failed)"]
        Model["Domain *Model / *Provider + *Commands.ts\n(NO Notifications_Dispatcher Msg* import;\nNO direct LegacyEventSink import;\nsync in-memory applyMsgXxx)"]
        Rpc["Networks_Rpc\n(strict Empty/NonEmpty payload;\nshared _commitTail for call & push;\nsync fast-path, zero-leak drain)"]
        EventSink["Networks_LegacyEventSink\n(internal.ts; typed single onCommitted)"]
        RpcRes["Networks_RpcReadResource\n(createBatchLoader above limiter;\n5-panel MsgUserGetPublicInfo emit;\ncreateMemory / createLayered)"]
        ReadRes["Standalone ReadResource.ts (79)\n(isolated from LegacyReadResource.ts;\nlocal?; loadOrThrow; LRU pure getSnapshot;\ncoalesce/restart; abort rollback)"]
        Retry["Networks_Retry\n(0000/0001/0005; fail-fast if\nretryAfterMs > maxAutoRetryWaitMs;\nper-attempt limiter)"]
        NM["Networks_Manager + NetProtocolMap\n+ WebsocketConnection\n(pure transport; NO LegacyEventSink dep;\n8B LE header + FrameFlags;\nsystem_error vs business_error)"]
        ReactOrApp --> Model
        LegacyPanel -->|"reqXxx() unchanged"| LegacyBridge
        LegacyBridge -->|"legacyModelCommand(p, failedEvent?)\n/ load(key, true)"| Model
        LegacyBridge -.->|"registers sink"| EventSink
        Model --> Rpc
        Model --> RpcRes
        Rpc --> EventSink
        Rpc -->|"request / onPush"| NM
        RpcRes --> EventSink
        RpcRes --> ReadRes
        RpcRes --> Retry
        Model --> Retry
        Retry -->|"request(msgName, payload, opts)"| NM
    end

    subgraph BlobOffload["Public Blob Offload (M2 Maps / M6 Replays)"]
        direction TB
        CDN["Preferred: Static Files / Object Storage + CDN\n(or guarded Kestrel HTTP: RateLimiter +\nResponseCompression + checkHasMap + v-check +\nReplay bounded cache & single-flight)"]
    end

    subgraph Server["TinyWarsGameServerCs (.NET 10 + Orleans 9 + Kestrel)"]
        direction TB
        Health["Kestrel HTTP\n(M0: GET /health only)"]
        WS["NetService.HandleWebSocketAsync\n(1. Stopping -> drop  2. len < 8\n3. Parse 8B LE  4. Dup 0003 & MaxInFlight 0005\n5. Flags & reqId==0  6. LimiterState atomic\n7. Policy auth & OneWay 15s  8. Parse C\n9. Commit in-flight  10. Dispatch & guard)"]
        Registry["NetHandlerRegistry (startup reflection)\nSingle O(1) IHandlerInvoker?[maxMsgCode + 1]\n(HandlerInvoker of TC, TS + Policy + Parser;\n[AllowAnonymous] / [RateLimit])"]
        Grains["280 Uniform Nmh (RpcContext -> ReplyReceipt)\nRead Grains: NetPacket of TRes / byte[] / Immutable of T\nTurn-internal Push Grains: RpcReplyTarget ->\nreply / replyAndPushOtherTabs before push\n+ 34 War Executors; 0 MessageContainer"]
        Reply["INetService.reply / replyAndPushOtherTabs\n(Response before Push;\nReplyReceipt.Sent / NotSent singletons)"]
        Push["INetService Push-only\n(push / pushBroadcast / pushAsync;\nexcludeConnectionId; reqId=0 + Push)"]
        Pump["NetClientConnection\n(native WebSocket; _closeState 4-state;\n4KB fast path + using PooledBufferWriter;\nLimiterState struct + Lock; _receiveCts;\nstrict FIFO BoundedChannel: <=64KB / >64KB)"]
        Cache[("13 Grains / 20 S-Payload\nNetPacket of TRes Caches\n(s.toNetPacket; 0-alloc toUntyped)")]
        WS --> Registry --> Grains
        Grains -->|"Read / Login Nmh -> ctx.reply"| Reply
        Grains -->|"Turn-internal write Grain -> reply first"| Reply --> Pump
        Grains -->|"subsequent push / other tabs"| Push --> Pump
        WS -->|"SystemError / guard fallback"| Pump
        Cache --> Grains
        Cache --> Push
    end

    ReadRes -.->|"M2 Maps / M6 Replays HTTP GET"| CDN
    NM <-->|"WebSocket binary frame\n[4B requestId][2B msgCode][1B flags][1B reserved][C / S protobuf]"| WS
    Pump -->|"Response / SystemError: reqId + flags\nPush: reqId=0 + FrameKind.Push"| NM
    Health ~~~ WS
```

---

## 3. 传输帧头、Proto、代码生成与错误码规范

### 3.1 WebSocket 8 字节对齐二进制帧协议规范

所有 WebSocket 二进制帧（上行与下行）统一采用 8 字节小端对齐帧头：

| 字节偏移 | 长度 | 编码 | 含义 |
| :---: | :---: | :--- | :--- |
| `0..3` | 4 字节 | `uint32` LE | `requestId`：`0` = 服务端 Push（及 M1a-1–M8 旧 `send()`）；`1..0xFFFFFFFF` = 客户端 RPC（全局单调自增，回绕跳过 `0`，严禁重连/销毁时重置） |
| `4..5` | 2 字节 | `uint16` LE | `msgCode`：`MessageContainer` 字段号（当前最大 `584`，上限 `65535`） |
| `6` | 1 字节 | `uint8` | `flags`（见下表） |
| `7` | 1 字节 | `uint8` | `reserved`：恒置 `0`（预留协议版本/扩展槽） |
| `8..N-1` | `N - 8` 字节 | 裸 Protobuf | 上行 = `MsgXxx.C`；下行 = `MsgXxx.S` 或 `MsgCommonError.S` |

`FrameFlags` 位定义（`byte`）：
- **Bits `0..1`（`FrameKind = flags & 0x03`）**：`0 = Push`（`requestId == 0`，及过渡期旧 `send()`）；`1 = Request`（`requestId > 0`）；`2 = Response`（`requestId > 0`，载荷为对应裸 `MsgXxx.S`）；`3 = SystemError`（`msgCode = 2` 即 `MsgCommonError`，载荷为裸 `MsgCommonError.S`，可带 `requestId > 0` 或 `0`）。
- **Bit `2`（`0x04 = Compressed`）**：预留压缩位（当前恒置 `0`；收到置位时记 `Warning` 并丢弃）。
- **Bits `3..7`**：恒置 `0`。
- **帧长守卫**：前后端收到长度 `< 8` 字节的二进制帧直接丢弃（记 Debug/Warn，不抛异常）。

### 3.2 `CommonProto.proto` 与 `ProtoGenerator/index.ts` 改动（M1a-1）

文件：`../TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`（edition `2024`，**禁整文件读**；`reserved` 仅允许数字）。

**保持 `NetMessage.MessageContainer` 原样不动**（不新增 `requestId`，不改为 `oneof`），仅作 `msgCode` 字段号注册表。`CommonProto.proto` 仅 **4 处精准改动**：
1. **`NetMessage.MsgUserGetPublicInfoArray.S`（约 L4686–4689）**：新增 `repeated User.UserPublicInfo userPublicInfoArray = 3;`，消除“ACK + 异步推 N 单包”特例。
2. **退役死协议 `MsgGmDeleteSpmAllScoreAndReplay`（L4302、L7739–7749）**：`MessageContainer` 中 `487` 改为 `reserved 487;` 并删除对应 message 定义；同步清理后端 `NrlGmDeleteSpmAllScoreAndReplay`（M1b-1 删 `NetRequestLimiter.cs` 时退役）及前端 `UserGameManagementPanel._btnDeleteAllSpmRank`（L74）、`GmProxy` 与 `Mapping.ts` 对应项。
3. **`Map.NormalMapBriefData`（约 L860–875）**：新增无 `[default = false]` 的 `bool hasMrwFogRule = 12;` 与 `bool hasMrwNonFogRule = 13;`（借 edition `2024` 显式存在性识别旧 IDB 缓存，消除冷缓存排位筛选 `RawData` 拉取风暴）。
4. **`NetMessage.MsgCommonError.S`（约 L4409–4415）**：新增无默认值的 `uint32 retryAfterMs = 2;`（限流拒收时返回精确恢复毫秒数）。

扩展 `../TinyWarsExternals/utils/ProtoGenerator/index.ts`（紧邻 `generateFilesForNetMessageCodes()`；**须先 `tsc -p tsconfig.json` 重编 `index.js` 再跑 `publish.bat`**）：
1. **前端 `ViteClientSchemaGenerator` 跳过死外壳 + `generateFilesForNetProtocolMap()`**：
   - 跳过并清理 `MessageContainer.ts` 与 292 个外层 `Msg*.ts`（约 1.9 MB），仅保留 `MsgXxx/C.ts`、`MsgXxx/S.ts`。
   - 生成扁平 `../../../TinyWarsClientInVite/src/networks/NetProtocolMap.ts`（仅导入 `../proto/schema/$runtime.ts` 与各 `C.ts`/`S.ts`，零 `../internal.ts` 导入；于 `src/internal.ts` 导出为 `Networks_NetProtocolMap`，位于 `Networks_Manager` 之前）：
     - `NetRequestMap`（剔除 10 个无 `C` 纯推送）、`NetResponseMap`、`DecodedNetResponse`（`sData` 恒非空）；
     - **严格区分空请求与有参请求**：导出 `EmptyRequestMsgName`（`C` 无字段的联合类型）与 `NonEmptyRequestMsgName = Exclude<keyof NetRequestMap, EmptyRequestMsgName>`，供 `Manager.request` 与 `Networks_Rpc.call` 做严格双重载/条件类型约束——**严禁把 `payload` 设为无条件可选**，确保有参 RPC 漏传 `payload` 时在编译期报错；
     - `encodeRequestPayload` 同时支持 `C` 实例（`instanceof ProtoSchemaBase`）与 `CJson`，返回 `{ msgCode, payload }`；`decodeResponsePayload(msgCode, body)` 直接 `RESPONSE_CODEC_MAP[msgCode].decode(body)`。
2. **服务端跳过并清理 `MessageContainerAccessor.cs`**（删除 3,788 行死代码）。
3. **服务端 `generateFilesForServerNetPacket()`** -> `../../../TinyWarsGameServerCs/Twgs.Common/src/Proto/NetPacket.Generated.cs`：仅生成 292 个强类型扩展方法 `s.toNetPacket()`，返回 `NetPacket<MsgXxx.Types.S>`（无任何鉴权/限流硬编码，不生成服务端派发或策略代码）。

> **生成校验**：`publish.bat` 中间步骤失败仍可能返回退出码 `0`，务必核查完整日志与生成 diff（确认无 `requestId` 混入 `MessageContainer`/`MessageCodes.ts`、293 个前端外壳与 `MessageContainerAccessor.cs` 已清理、`NetPacket.Generated.cs` 保持纯 Schema，并将新增生成文件列入 `AGENTS.md` 禁手改清单）。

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

## 4. 后端架构与实现规范（`TinyWarsGameServerCs`，M0–M1b-3 域切片闭环）

全仓 280 个 `Nmh`、37 个 Grain 类文件（235 处 `connectionId` 接口引用，0 个 `[Reentrant]` Grain，0 处 `CommonProto` 跨 Grain 接口类型）与 34 个战局执行器在 **M1b-1 → M1b-2 → M1b-3** 内完成改造（每文件只改一轮）；**M9 后端仅需切 1 行 `StrictRequireRequestId = true`**。

### 4.1 `NetPacket`、`ReplyReceipt` 静态单例、`RpcContext` 与正交 `INetService`

1. **`Twgs.Common/src/Net/NetPacket.cs`**（`Twgs.Common.csproj` 已引用 `Microsoft.Orleans.Sdk 9.1.2`，零新增 NuGet 依赖）：
   ```csharp
   using Google.Protobuf;
   using Orleans;

   namespace Twgs.Common.Net;

   /// <summary>无类型传输包值类型（Push 与发送泵队列；toUntyped() 零堆分配）。</summary>
   [Immutable]
   [GenerateSerializer]
   public readonly record struct NetPacket(
       [property: Id(0)] ushort               MsgCode,
       [property: Id(1)] ReadOnlyMemory<byte> Payload
   ) {
       public bool isEmpty => this.MsgCode == 0;
   }

   /// <summary>不可空幽灵类型 RPC 响应包：编译期拦截空包与错配 msgCode。</summary>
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

   /// <summary>显式 RPC 回包目标（携带强类型消息号，使 ctx.reply(s) 无需到处 toNetPacket()）。</summary>
   [Immutable]
   [GenerateSerializer]
   public readonly record struct RpcReplyTarget<TResponse>(
       [property: Id(0)] string ConnectionId,
       [property: Id(1)] uint   RequestId,
       [property: Id(2)] ushort MsgCode
   ) where TResponse : class, IMessage<TResponse>;

   /// <summary>零分配有序回包回执：复用静态单例 Sent / NotSent，仅受控路径（MainServer 及测试程序集）可构造。</summary>
   [Immutable]
   [GenerateSerializer]
   public sealed class ReplyReceipt<TResponse> where TResponse : class, IMessage<TResponse> {
       public static readonly ReplyReceipt<TResponse> Sent    = new(true);
       public static readonly ReplyReceipt<TResponse> NotSent = new(false);

       [Id(0)] public readonly bool isSent;

       private ReplyReceipt(bool isSent) => this.isSent = isSent;

       internal static ReplyReceipt<TResponse> fromSent(bool isSent) => isSent ? Sent : NotSent;
   }
   ```
   - `Twgs.Common.csproj` 配置 `InternalsVisibleTo("Twgs.MainServer")` 与测试程序集（如 `Twgs.Tests`），**不向 `Twgs.Grains.*` 开放**；外部测试工程也可直接 mock `INetService` 返回 `ReplyReceipt<T>.fromSent(...)`。
   - **Orleans 9 序列化铁律**：当前全仓 `Twgs.Grains.Interfaces` **0 处**引用 `CommonProto`，且无 `Orleans.Serialization.Protobuf` / `[GenerateSerializer]` / `Immutable<T>`。跨 Grain 接口**严禁返回裸未标注的 Protobuf DTO**（否则运行期抛 `CodecNotFoundException`），一律只允许返回 `NetPacket<TRes>`、`byte[]` 或 `Orleans.Immutable<T>`（值类型 tuple/primitive 除外）。M1a-1 须用真实 Orleans Silo 集成测试验证泛型 `NetPacket<MsgXxx.Types.S>`、`RpcReplyTarget<TRes>` 与 `ReplyReceipt<TRes>` 的代码生成与零深拷贝传递。
2. **`Twgs.MainServer/src/Net/RpcContext.cs`**：封装 `INetService`、`IClusterClient`、`RpcReplyTarget<TResponse>` 与可空 `int? RequesterUserId`，提供 `getRequiredUserId()`、`reply(TResponse s)`、`reply(NetPacket<TResponse> pkt)`、`replyAndPushOtherTabs(int userId, TResponse / NetPacket<TResponse>)`。
3. **`Twgs.Common/src/Proto/NetPacket.Generated.cs`**：`ProtoGenerator` 生成 292 个 `s.toNetPacket()` 返回 `NetPacket<MsgXxx.Types.S>`；M1a-1 用仓库外一次性 Roslyn 语法改写脚本将全仓 ~813 处 `createNetPacket()`（94% 为模板代码）改为 `responseData.toNetPacket()`（暂留泛型 `send<T>` 过渡重载，M1b-3 删除），并删除 `Twgs.Common/src/Proto/Utils.cs` 中的 `createNetPacket()` 与 `MessageContainerAccessor.cs`。
4. **正交 `INetService`（M1b-1）**：
   - **Push-only 通道**（恒发 `requestId = 0, FrameKind.Push`）：`push(in ConnectionIdType, NetPacket)`、`push(int userId, NetPacket, excludeConnectionId?)`、`push(in IEnumerable<int>, NetPacket, excludeConnectionId?)`、`pushBroadcast(NetPacket, bool usersOnly, excludeConnectionId?)`，外加 `pushAsync(..., Task<NetPacket>, ILogger)` 扩展方法用于少数跨 Grain / 自触发旁路推送。
   - **显式有序 Reply 通道**：`reply(in RpcReplyTarget<TResponse>, NetPacket<TResponse> | TResponse)` 与 `replyAndPushOtherTabs(in RpcReplyTarget<TResponse>, int userId, NetPacket<TResponse> | TResponse)`，内部原子调用 `connection.tryMarkReplied(target.RequestId)` 后立即入队 `_sendChannel`，连接已关静默返回 `ReplyReceipt<TResponse>.NotSent`（否则 `.Sent`）；`replyAndPushOtherTabs` 严格先 `reply` 再 `push(..., excludeConnectionId: target.ConnectionId)`。

### 4.2 统一 `Nmh` 契约、收窄 `RpcReplyTarget` 与 34 个战局执行器（M1b-1–M1b-3）

全部 280 个 `Nmh` 统一单一边界签名 `Task<ReplyReceipt<MsgXxx.Types.S>> handle(this MsgXxx.Types.C msg, RpcContext<MsgXxx.Types.S> ctx)`，按三类收口：
- **模式 A（纯 `Nmh` 拼装响应 / 入口校验早退）**：直接 `return ctx.reply(responseData);`。
- **模式 B（纯读 Grain & 无 turn 内抢跑风险的写 Grain：彻底剥离 `INetService` 与 `connectionId`）**：
  - 纯读 Grain（如 `IGrainUser.getPublicInfoPacket()`、`IGrainNormalMap.getBriefDataPacket()`）直接返回 `NetPacket<TRes>`、`byte[]` 或 `Orleans.Immutable<T>`，复用至单查、批量聚合与可选 HTTP 端点；`Nmh` 一行 `return ctx.reply(pkt);`。
  - **收窄 `RpcReplyTarget` 渗透面**：如 `GrainUser.exeUserLogin` / `exeUserSilentLogin` **无需**传入 `RpcReplyTarget`——Grain 返回登录结果（含 `UserSelfInfo` 字节/`SilentToken`/是否为 `isAutoRelogin`/是否 `isMapCommittee` 及错误码），由 `NmhUserLogin` / `NmhUserSilentLogin` **先** `var receipt = ctx.reply(...)` **再**触发 9 条登录初始化推送（无同 Grain 并发 turn 抢跑风险）。
- **模式 C（真正需要 turn 内 Response-before-Push 的写 Grain）**：严格收束至房间写操作及其校验失败分支（`sendRoomPlayerInfo` / 开战广播）、聊天 + `MsgChatUpdateReadProgress`、`GrainAutoTourney.exeAtSet*` 与 `GrainMpwWar.exeMpwExecuteWarOperation` / `ContinueWar` 等。接口将 `string connectionId` 替换为 `RpcReplyTarget<TRes> target` 并返回 `Task<ReplyReceipt<TRes>>`，在持久化/校验后**先** `reply()` / `replyAndPushOtherTabs()` **再**触发后续 Push 或自动行动，杜绝释放 Orleans turn 时抢跑。

**34 个战局操作执行器（`Common.postProcessMpwWarOperation`，M1b-3）**：
- `MessageCreator` 返回类型改为 `NetMessage.Types.MsgMpwExecuteWarOperation.Types.S`；删除 `Executor.sendResponseForError`（错误直接返带 `WarId` 的错误 `NetPacket<...>`，顺带修复 Bug #4）。
- `postProcessMpwWarOperation` 不再落库前直调 `netService.push`，新增 `int? requesterUserId, string? excludeConnectionId` 并返回 `(HalfwayActions, RequesterReply, PlayerPushes)`；即使发起者离线也生成对应迷雾视角 `requesterReply`，同时追加 `(userId, excludeConnectionId, untyped)` 供推其余标签页。
- `GrainMpwWar.exeMpwExecuteWarOperation` 严格按 5 步执行：1. MySQL 落库 → 2. `var receipt = this._netService.reply(target, requesterReply);`（Op N 先入队） → 3. 遍历 `playerPushes` 推送其余标签页与玩家 → 4. `_ = this.AsReference<IGrainMpwWar>().checkAndHandleAutoActionRecursively();`（`requesterUserId: null`，Op N+1 绝不抢跑） → 5. `return receipt;`。

### 4.3 `NetHandlerRegistry`（启动期反射）与 Kestrel `NetClientConnection`

1. **`Twgs.MainServer/src/Net/NetHandlerRegistry.cs`（替代 Roslyn 生成器与 644 行 `NetRequestLimiter.cs`）**：
   - 工程内**不新增** `.csproj` / Roslyn 依赖。原 `NetRequestLimiter.cs` 含 283 条手工编号（其中 236 条为默认 `(2, 1)`），直接诱发了 `62/63` 颠倒与 `122/487` 死项。
   - **就近特性标注**（以 `ushort msgCode` 为限流桶键，`0` 固定为全局桶 `(50, 25)`；默认 `RequiresAuth = true`、`RateLimit = (2, 1)`）：
     - **`[AllowAnonymous]`**：仅标注 8 个免登录例外——`MsgCommonHeartbeat`、`MsgCommonLatestConfigVersion`、`MsgUserLogin`、`MsgUserLogout`、`MsgUserRegister`、`MsgUserRequestPasswordVerificationCode`、`MsgUserResetPasswordWithEmail`、`MsgUserSilentLogin`；
     - **`[RateLimit(maxBurst, recoveryPerSec)]`**：仅标注 ~50 个非默认项，**强制校验 `maxBurst >= 1`**（退役数学上与 `1` 等价的历史怪写法 `1/5`、`1/100`）；M1b-1 放宽 **`MsgUserGetPublicInfoArray` 为 `(20, 10)`**（单批上限收缩至 `<= 100`），并同步放宽 **`MsgNormalMapGetBriefDataArray`、`MsgReplayGetReplayInfoArray`**（原为 `1/100, 1/200` 即 200s 1 次）以匹配 M2/M6 冷缓存分块拉取。
   - **约 80 行启动期构建逻辑**：
     1. 遍历 `CommonProto.NetMessage.Types.MessageContainer.Descriptor.Fields.InFieldNumberOrder()` 读取完整 `msgCode ↔ MsgXxx ↔ C/S` 元数据；
     2. 扫描 `Nmh*` 静态 `handle` 方法与类特性，用 `Delegate.CreateDelegate` 绑定为 `HandlerInvoker<TC, TS> : IHandlerInvoker`（内含强类型委托、`MessageParser<TC>`、`NetHandlerPolicy`），写入**同一张**定长数组 `IHandlerInvoker?[maxMsgCode + 1]`（当前最大 `584`）；
     3. M1b-1–M1b-2 过渡期对尚未迁移的旧 `Task` 方法自动绑定约 15 行的 `LegacyHandlerInvoker<TC>`，M1b-3 删除；
     4. 启动期 fail-fast 校验 + 1 秒单测断言：所有含 `C` 字段的消息 100% 匹配唯一合法 handler、签名准确、无重复、`maxBurst >= 1`。
     5. 运行时热路径：仅**单次** `O(1)` 数组查表（合并原策略查表 + 280 路 `switch`），**零反射、零装箱**。

2. **`NetClientConnection`（`Twgs.MainServer/src/Net/NetClientConnection.cs`，原生 `WebSocket`）**：
   - 构造直持 `WebSocket`、`connectionId`（`Guid.NewGuid().ToString("N")`）、`ipAddress`（`context.Connection.RemoteIpAddress?.ToString() ?? string.Empty`）。
   - **零堆分配原子双桶限流（`LimiterState` 值类型 + C# 13 `Lock`，`maxBurst >= 1`）**：
     ```csharp
     private readonly record struct LimiterState(double Score, double LastTimeMs);

     private readonly Lock                             _limiterLock = new();
     private readonly Dictionary<ushort, LimiterState> _limiterDict = new();

     private static (bool Allowed, double NewScore, uint RetryAfterMs) _evaluateBucket(
         RateLimitRule rule, // 保证 rule.maxBurst >= 1d
         bool          hasState,
         LimiterState  state,
         double        currentTime
     ) {
         var newScore = !hasState
             ? 1d
             : Math.Max(0d, state.Score - (currentTime - state.LastTimeMs) * rule.scoreRecoveryPerMs) + 1d;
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
             var now   = Timer.getServerRunTime().TotalMilliseconds;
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
     （M1b-3 删除旧 1 参数 `checkAndUpdateLimiter` 过渡重载。）
   - **在途请求表 `_inFlightRequestIds`**：`ConcurrentDictionary<uint, byte>`（`0 = Pending, 1 = Replied`）+ `Interlocked _inFlightCount` + `MaxInFlightRequests = 64`（或 `128`），提供 `tryCheckInFlightForReceive`（前置判重 `0003` 与超并发 `0005`）、`tryEnterInFlightRequest`、`tryMarkReplied`、`leaveInFlightRequest`、`clearInFlightRequests`。
   - **活跃时间节流槽**：`private long _lastReportedUserActivitySec;`（`Interlocked.CompareExchange` 保证间隔 `>= 15s` 才触发 `[OneWay]` `IGrainUser.setLastActivityTimestamp`）。
   - **单线程分片接收循环 `RunReceiveLoopAsync`**：绑定专用 `_receiveCts.Token`；每连接常驻 `byte[4096]` 单帧快路径（`EndOfMessage == true` 零拷贝传 `AsSpan(0, result.Count)`）；仅分片或 `> 4 KB` 时使用带 `using` 的自定义 **~40 行 `PooledBufferWriter : IDisposable`**（封装 `ArrayPool<byte>.Shared` 并在 `Dispose` 确定性归还；或 `Microsoft.IO.RecyclableMemoryStream`；上限 `16 MB`）；停服态静默丢业务帧，非 `Binary` 直接关连。
   - **严格 FIFO `BoundedChannel` 单消费者发送泵 + 四态原子 `_closeState`**：
     - 容量 `512`（或 `1024`），`SingleReader = true, SingleWriter = false`；**严禁按包体积拆优先级队列或插队重排**（保护 `Snapshot-before-Delta` 因果序）。
     - `send()` 先检查 `Volatile.Read(ref _closeState) == CloseStateOpen`（否则静默丢弃，防排空态误 `abort()`）；`TryWrite` 失败仅在仍为 `Open` 态时调 `abort()`。
     - `Payload.Length <= 65_536` 租 `ArrayPool<byte>.Shared` 合并写 8B 头 + 载荷后归还；`> 65_536` 复用固定 `byte[8]` + 两次 `SendAsync`（真零拷贝、零 LOH）。
     - 四态 `Open(0) / GracefulDraining(1) / Aborted(2) / TransportClosed(3)` + `_closeInvoked` 单次守卫：`closeGracefully()` CAS 至 `GracefulDraining`、`TryComplete()` + `clearInFlightRequests()`，等泵排空（`1–2s` 超时则 `abort()`）并在 `finally` 唯一调用 `CloseOutputAsync`，随后执行 **`_receiveCts.CancelAfter(TimeSpan.FromMilliseconds(500))`**（留 500ms 正常 `1000` Close 握手窗口，避免立刻 `Cancel()` 触发 TCP `RST` 吞掉维护广播）；`abort()` 立即取消发送 CTS 与 `_receiveCts` 并 `Abort()`；`onTransportClosed()` 切至 `TransportClosed` 不再调 `CloseOutputAsync`。

### 4.4 `Program.cs` 现代托管、`IHostedLifecycleService` 停机闭环与 Blob 外置设计

1. **M0 范围（纯传输现代化，零 HTTP Blob）**：
   - `Twgs.MainServer.csproj` 移除 `TouchSocket`、`TouchSocket.Http`。
   - `Program.cs` 切为 `WebApplication.CreateBuilder(args)` + `builder.Host.UseOrleans(...)` + `HostOptions.ShutdownTimeout = TimeSpan.FromSeconds(10)`（对齐 `PM2_KILL_TIMEOUT`）+ `await app.RunAsync()`：
     - **`appsettings.json` 含 `"ServerUrl": "wss://0.0.0.0:4001"`**，Kestrel `UseUrls` 不接受 `wss://` scheme；必须沿用既有端口解析并用 **`kestrel.ListenAnyIP(port, listenOptions => ...)`**，在配置了证书路径时挂载 `X509CertificateLoader.LoadPkcs12FromFile`。
     - 若生产前置 Cloudflare/反代，按需评估 `UseForwardedHeaders`（仅信任已知代理网段）。
     - `app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(20), KeepAliveTimeout = TimeSpan.FromSeconds(15) });`；`app.MapGet("/health", () => Results.Ok("ok"));`；拦截 `context.WebSockets.IsWebSocketRequest` 转交 `netService.HandleWebSocketAsync(context)`。
2. **`NetService` 实现 `IHostedLifecycleService`（消除停机竞态）**：
   - 在 `NetService` 内用 **`ConcurrentDictionary<string, Task> _activeConnectionTasks`** 登记每条 `HandleWebSocketAsync` 完整生命周期任务，各连接在其自身 **`finally`** 块内执行 `await IGrainUser.updateOnLogout(...)` 并注销任务。
   - `StoppingAsync(CancellationToken ct)`（早于 Kestrel 与 Orleans 停机）：`_isStopping = true` → 退订 tick listener → `pushBroadcast(MsgCommonServerDisconnect, usersOnly: false)` → 对所有连接调 `closeGracefully()` → **`Task.WhenAll(_activeConnectionTasks.Values).WaitAsync(TimeSpan.FromSeconds(4), ct)`**（超时/取消补调 `AbortRemainingConnections()`），无快照竞态且有界收敛在线时长落库。
3. **传输层保活**：Kestrel 原生 RFC 6455 Ping/Pong（`20s`/`15s`）负责死连接检测（兼容浏览器后台标签页 JS 定时器节流）；**移除**原 20s 仅认上行 Binary 帧的激进踢人逻辑；`OnTimerTick()` 首行判 `_isStopping`，保留每日 `deleteExpiredMessages` 及可选宽松空闲兜底（如 `>= 300s`）。
4. **公开大 Blob 卸载规范（移出 M0，归 M2 地图 / M6 录像或独立外围轨道）**：
   - **首选方案**：**静态文件 / 对象存储（如 R2/OSS）+ Nginx/CDN**（普通地图已落盘文件，录像生成后完全不可变），彻底把未鉴权大 Blob 流量挡在单进程 Orleans/MySQL 之外。
   - **若仍由 Kestrel 提供 HTTP 端点**（`GET /api/maps/{mapId:int}/raw?v={version}`、`GET /api/replays/{replayId:int}`），必须全部补齐以下 6 项守卫：
     1. `AddRateLimiter`（按 IP/并发限流——`StoreForReplay.getReplayData` 当前**无内存缓存**直接查 MySQL `MEDIUMBLOB` 且连接池仅 `60`）；
     2. `AddResponseCompression`（Brotli/Gzip，未压缩 protobuf 可缩 5–10 倍）；
     3. 多源 CORS（覆盖 `tinywars.online`、`tiny-wars.com`、本地 `localhost` 与 `TW_APK_INJECT`，不带 credentials）；
     4. 地图端点必须先调 `IGrainNormalMapManager.checkHasMap(mapId)`（防枚举激活不存在 Grain 抛异常），且**强校验 `v == currentModifiedTime`** 后才允许返回 `Cache-Control: public, max-age=31536000, immutable`（不匹配返回 `no-store` 或 `404`/`307`，严禁缓存投毒）；
     5. 录像端点必须加 bounded 缓存 + single-flight 防击穿（严禁无鉴权直打 MySQL）；
     6. Cloudflare 默认不缓存无静态后缀的 `/api/*`，需显式配置 Cache Rule。
   - 私密/可变大包（`SpmSave`、`MeMapData`、`MpwContinueWar`）继续走鉴权 WS。

### 4.5 入站 10 步守卫与 `NetHandlerRegistry` 派发（M1b-1–M1b-3）

`NetService.HandleWebSocketAsync` 接收每条完整消息的严格顺序（M1b-1–M1b-2 过渡期由 `LegacyHandlerInvoker<TC>` 分流未迁 handler）：
1. **停服静默丢弃**：`if (_isStopping) return;`。
2. **帧长守卫**：`span.Length < 8` 直接丢弃。
3. **解析 8B LE 帧头**：读 `requestId`、`msgCode`、`flags`、`reserved`，切片 `cSpan = span[8..]`。
4. **合并前置在途检查（`0003`/`0005`）**：若 `requestId > 0`，调用 `connection.tryCheckInFlightForReceive(requestId)`——`DuplicateRequestId` 记 `Warning` 并**强制以 `requestId = 0` 回 `SystemError(0003)`**；`TooManyInFlight` 回 `SystemError(requestId, 0005)`（不白耗限流/解码 CPU，且不误杀合法在途请求）。
5. **`FrameFlags` 与 `requestId == 0` 校验**：含 `Compressed` 位或非法 `FrameKind` 回 `SystemError(requestId, 0004)`；`StrictRequireRequestId == true`（M9）且 `requestId == 0` 回 `SystemError(0, 0000)`。
6. **单次 `O(1)` 查表 + 零分配原子双桶限流**：`NetHandlerRegistry.tryGetInvoker(msgCode, out var invoker)`；未命中（未知/纯推送）回 `SystemError(requestId, 0004)`；限流拒收时回 `SystemError(requestId, rejectedCode, retryAfterMs)`。
7. **鉴权 + `[OneWay]` 15s 节流活跃更新**：`invoker.Policy.RequiresAuth` 为真时取 `requesterUserId = getUserId(connectionId)`（未登录回 `Common_UserNotLoggedIn_0000`）；已登录且 `tryClaimActivityReport(nowSec, 15)` 为真时调用标有 **`[OneWay]`** 的 `IGrainUser.setLastActivityTimestamp(nowSec)`（实码仅写内存字段，消除 272 处 `await IGrainUser` 排队）。
8. **同步解析 `C` 载荷**：调用 `invoker.tryParse(cSpan, ...)`（`Parser.ParseFrom(cSpan)`，不跨 `await` 捕获 `ReadOnlySpan<byte>`）；抛 `InvalidProtocolBufferException` 回 `SystemError(requestId, 0004)`。
9. **登记在途槽位**（`requestId > 0`）：`connection.tryEnterInFlightRequest(requestId)` 并发双检兜底（`0003` 用 `requestId = 0`，`0005` 用原 `requestId`）。
10. **统一托管执行 `handleWithGuardAsync`**：已迁 `Nmh` 返回 `ReplyReceipt<TRes>`，未发送且非断线兜底回 `SystemError(requestId, 0002)`；`catch (Exception)` 回 `SystemError(requestId, 0001)`；`finally` 调 `leaveInFlightRequest(requestId)`。

> 因鉴权与限流已由入口统一校验，272 个 `Nmh` 迁入时同步删除各自重复的 `getUserId` / `checkAndUpdateLimiter` / `await updateLastActivityTimestamp()` 样板代码（需鉴权 handler 内直接 `ctx.getRequiredUserId()`；`[AllowAnonymous]` handler 中 `RequesterUserId` 允许为 `null`）。

### 4.6 6 处既有后端 Bug 修复、批量真并发、摘要标志位与 20 处预编码缓存

1. **6 处既有后端 Bug（Bug #1–#3、#5 在 M1b-1，Bug #6 在 M1b-2，Bug #4 在 M1b-3）**：
   1. **`NmhUserGetPublicInfoArray` 直返数组 + 消除 `AsParallel()` 假并发与 N+1 SQL**：现有 `NmhUserGetPublicInfoArray` 与 `NmhNormalMapGetBriefDataArray` 的 `foreach (var id in ids.AsParallel()) { await ... }` 实为完全串行，且 `StoreForUser.checkHasUser` 最多产生 100 次 N+1 查询；改为**单次 SQL `WHERE UserId IN (...)` + `Task.WhenAll(...)` 真并发**，单批上限 `<= 100`。`IGrainUser` 收敛 `_invalidatePublicInfoCache()` 统一清理 14 处缓存失效点并提供无 `connectionId` 纯读 `getPublicInfoPacket()`。
   2. **`GrainChatMapReview.exeChatAddMessage`（L64–L79）**：返回发起者 `NetPacket<...>`，广播循环用 `excludeConnectionId` 排除发起者连接。
   3. **`NmhGmUpdateReplayInfo`（L53–L64）**：置 `isGenerating = true` 后立即回单次 ACK，后台循环 `try/finally` 重置标记。
   4. **`GrainMpwWar.exeMpwExecuteWarOperation` + `Executor.executeAndRespond`（M1b-3）**：返回带 `WarId = war.getWarId()` 的错误 `NetPacket<...>`，消除重复错误包。
   5. **`NmhAtSetBootTimer.cs:64`**：将误写的 `MsgAtSetName` 改为 `MsgAtSetBootTimer.Types.S`（终态由 `NetPacket<TRes>` 编译期拦截）。
   6. **`Grain{Mcr,Ccr,Mfr}Room.exeGetRoomPlayerInfo` 失效房间双包冲突**：固定回**单包成功响应 `ErrorCode = 0, RoomId = roomId, RoomPlayerInfo = null`**（[McrRoomInfoPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiCustomRoom/view/McrRoomInfoPanel.ts#L375-L384) 等依赖此成功包自动关窗）。
   - *摘要标志位*：`Twgs.Common/src/ProtoHelpers/PhMapNormalMapBriefData.cs` `create()` 遍历 `templateWarRuleArray` 显式写入 `hasMrwFogRule` 与 `hasMrwNonFogRule`（`true`/`false`）。
2. **保留的 13 个 Grain / 20 处预编码 `NetPacket<MsgXxx.Types.S>?` 缓存**（零重编码、零深拷贝）：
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

1. **`src/Logger.ts` & `src/networks/WebsocketConnection.ts`**：`Logger` 新增 `checkIsLogEnabled(): boolean`。发送分配 `8 + payload.byteLength` 小端写头；接收校验 `byteLength >= 8`、拒收置位 `Compressed`、`requestId !== 0 && !shouldDecodeRequestId(requestId)` 时零解码丢弃、`try/catch` 包裹 `decodeResponsePayload`、仅在 `checkIsLogEnabled()` 时调 `toJson()`。
2. **`src/networks/Manager.ts`**（移除 `MessageContainer` 与 `MsgMpwCommonHandleBoot`，**零 `LegacyEventSink` 依赖**）：
   - `NetworkRequestErrorKind = "system_error" | "business_error" | "not_connected" | "disconnected" | "timeout" | "aborted"`：`system_error` 携带顶层 `errorCode` 与 `retryAfterMs?: number`（绝不作业务 `response` 传给旧 `Msg*Failed`）；`business_error` 携带强类型 `MsgXxx.S`。
   - `request(...)` 使用基于 `EmptyRequestMsgName` / `NonEmptyRequestMsgName` 的严格双重载（默认超时 `15_000 ms`，支持 `suppressErrorToast` 与 `signal`）。**`AbortSignal` 只读铁律**：写命令（Mutation）严禁透传 UI `signal`，防卸载丢弃已提交回包与 `applyMsg*`；领域写命令末尾接收可选 `options?: RequestOptions` 供 React 传 `suppressErrorToast: true`。
   - `onPush<K>(msgName, cb)` 仅订阅 `FrameKind.Push`（返回退订函数）；`dispatchDecoded` 按 `frameKind` 严格分流（`Response`/`SystemError` 命中 `_pendingRequests` 后绝不转发 Push）；断线/销毁立即 reject 全部在途为 `"disconnected"`。
   - Toast 策略：`system_error`/`business_error` 自动弹（豁免 `MsgMpwCommonHandleBoot`、`Common_RequestTooFrequent_0001` 及重试非末次）；`not_connected` 弹 A0014；`timeout`/`aborted`/`disconnected` 不弹。
   - M1a-1–M8 保留 `@deprecated send()`（`requestId = 0, FrameKind.Push`），M9 删除 `send()` 与 `getMessageName()`。
3. **`src/networks/Retry.ts`（`Networks_Retry`）**：
   - `createConcurrencyLimiter(maxConcurrent)` + `backgroundRequestLimiter`（默认 `16`），仅包裹单次 `Networks_Manager.request()` 尝试（`withRetry` 在外层，睡眠释放槽位；微批场景下**置于 `createBatchLoader` 之下**）。
   - `withRetry`（默认 `maxRetryCount = 5`、`baseDelayMs = 1_000`、`max = 8_000`）与 `requestWithRetry`（非末次自动 `suppressErrorToast: true`）；重试 `0000`/`0001`/`0005`（不对 15s `timeout` 默认重试）。
   - **长冷却 fail-fast**：新增 **`maxAutoRetryWaitMs`（默认 `10_000 ms`）**。若 `error.retryAfterMs != null && error.retryAfterMs > maxAutoRetryWaitMs`（如 200s 冷却桶），**立即停止自动重试并 fail-fast 抛出**，绝不裁剪至 10s 空转 5 次浪费全局桶；仅当 `error.retryAfterMs <= maxAutoRetryWaitMs` 时按 `max(100, retryAfterMs) * (0.9..1.1)` 退避，无 `retryAfterMs` 时指数退避 + 抖动。
4. **Visibility-Aware 心跳（`src/timer/TimerModel.ts`，M2）**：
   - 切为单连接 `AbortController` + 串行 `abortableSleep` RTT 时钟同步循环，并监听 `document.visibilitychange`：
     - `visibilityState === "hidden"` 时暂停应用层心跳（依赖浏览器原生 RFC 6455 Pong 保活，避免后台节流误判重连）；
     - `visibilityState === "visible"` 时正常运行心跳 RPC 循环，**前台超时主动触发重连**（防 Wi-Fi 黑洞/半开 TCP 静默挂死）；
     - 从后台切回 `"visible"` 时立即发一次短超时（如 `5_000 ms`）心跳 RPC：成功立即校时，超时立即重连。
5. **渐进 ESLint 与 `AppCore.ts` 兜底**：`eslint.config.ts` 对核心/已迁移目录启用 `projectService: true` + `@typescript-eslint/no-floating-promises`（M1a-2：`src/networks/**`、`src/appSessions/AppCore.ts`；M2–M8 扩围；M9 覆盖全部非 legacy 核心模块）；[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L413-L440) `unhandledrejection` 豁免 `NetworkRequestError`（DEV `console.error` / PROD `Logger.warn`），私聊上报静默 `.catch(() => {})`。

### 5.2 必须保留 Push 监听的消息分类清单

| 类别 | 消息列表 |
| :--- | :--- |
| **10 个纯推送（无 `C`）** | `MsgCommonError`、`MsgCommonServerDisconnect`、`MsgMpwCommonBroadcastGameStart`、`MsgMrrDeleteRoomByServer`、`MsgMmrDeleteRoomByServer`、`MsgAtrDeleteRoomByServer`、`MsgMailGetAllMailArray`、`MsgMailGetMail`、`MsgCampaignGetScore`、`MsgRlwLevelClearValidated` |
| **登录附带推送（9 推）** | `MsgMailGetAllMailArray`、`MsgMrrGetMaxConcurrentCount`、`MsgMrrGetBannedNormalMapIdArray`、`MsgMrrGetBootTimerDaysRange`、`MsgMmrGetMaxConcurrentCount`、`MsgMmrGetBannedNormalMapIdArray`、`MsgMmrGetBootTimerDaysRange`、`MsgBroadcastGetAllMessageIdArray`、`MsgMmGetReviewingMaps` |
| **多端/多标签页状态同步** | `MsgUserCompleteAccount`、`MsgUserSetNickname`、`MsgUserSetDiscordInfo`、`MsgUserSetSettings`、`MsgUserSetRelation`、`MsgUserSetAvatarId`、`MsgUserSetMapEditorAutoSaveTime`、`MsgUserSetCoBgmSettings`、`MsgUserSetSceneBgmSettings`、`MsgUserSetShowMedalIdArray`、`MsgUserModifyFavoriteReplayIdArray`、`MsgUserRequestEmailVerificationCode`、`MsgUserVerifyEmail`、`MsgUserSetMapRating`、`MsgUserGetPublicInfo`、`MsgUserGetBriefInfo`、`MsgGmSetUserPrivilege`、`MsgUserLogout`、`MsgMailDeleteMail`、`MsgMailSetIsNew`、`MsgReplaySetSelfRating`、`MsgCampaignValidateWar`、`MsgAtRegister`、`Msg{Mrr,Mmr}SetMaxConcurrentCount`、`Msg{Mrr,Mmr}SetBannedNormalMapIdArray`、`Msg{Mrr,Mmr}SetBootTimerDaysRange` |
| **聊天/广播/公共目录/管理** | `MsgChatAddMessage`、`MsgChatDeleteMessage`、`MsgChatUpdateReadProgress`、`MsgBroadcastGetAllMessageIdArray`、`MsgMapGetMapTag`、`MsgNormalMapGetBriefDataVersion`、`MsgReplayGetInfoVersion`、`MsgCmGetDesigningCampaignIdArray`、`MsgRmGetDesigningCampaignIdArray`、`MsgAtGetPhaseInfo`、`MsgAtGetTourneyInfo`、`MsgAtGetGlobalSettings`、`MsgAtGetFullBracketInfo`、`MsgAtGetFullMapInfo`、`MsgAtGetUserArray`、`MsgAtGetRegistrationInfo` |
| **房间与战局/时间戳同步** | `Msg{Mcr,Mfr,Ccr}GetJoinedRoomIdArray`、`Msg{Mcr,Mfr,Ccr}GetRoomStaticInfo`、`Msg{Mcr,Mfr,Ccr}GetRoomPlayerInfo`、`Msg{Mcr,Mfr,Ccr}ExitRoom`、`Msg{Mcr,Mfr,Ccr}DeleteRoom`、`Msg{Mrr,Mmr,Atr}GetJoinedRoomIdArray`、`Msg{Mrr,Mmr,Atr}GetRoomPublicInfo`、`Msg{Mrr,Mmr,Atr}SetBannedCoIdArray`、`Msg{Mrr,Mmr,Atr}SetSelfSettings` 及 6 类房间其余状态/玩家变更与删除通知；`MsgMpwExecuteWarOperation`、`MsgMpwCommonMarkGrid`、`MsgMpwCommonSetGridMarkList`、`MsgMpwCommonSetHiddenGridMarkTypeIdList`、`MsgMpwCommonGetWarTimestamp`、`MsgMpwWatchGetIncomingInfo`、`MsgMpwWatchGetOutgoingInfo`、`MsgMeGetMapDataTimestamp`、`MsgCampaignGetMapTimestamp`、`MsgRlwGetMapTimestamp` |

> **非 Push 核查**：`MsgMmReviewMap`、`MsgNormalMapGetAllEnabledBriefDataVersions`、`MsgReplayGetAllInfoVersions`、`MsgCampaignGetAllMapTimestampArray`、`MsgRlwGetAllMapTimestampArray` 均为纯 1:1 回复，无需 Push 监听。

### 5.3 独立纯净 `ReadResource`、`Networks_RpcReadResource` 与微批聚合（M2 起）

1. **隔离旧工厂并新建 `src/auxiliaryTypes/ReadResource.ts`**（零网络/错误码/通知依赖）：
   - 将既有 `{ accessor }` 实现原样移至 `src/auxiliaryTypes/LegacyReadResource.ts`（M9 删除）。
   - 纯净内核 `createReadResource`（接收可选 `local?`、`maxEntries?`）统一提供快照表、代际 + `_clearEpoch` ABA 防护、每 key 唯一 `AbortController`、强类型 `KeyType` 直传与 `normalizeData → 写入/notify → afterCommit → local?.writeLocal` 提交链；`createMemoryReadResource` / `createLayeredReadResource` 为薄包装。
   - 关键接口：`getCacheKey`、`load(key, boolean | { force: "coalesce" | "restart" })`（失败返回 `null`）、**`loadOrThrow`**（失败直接抛错，区分“不存在 `null`”与“请求失败”）、可选 **`maxEntries` LRU**（仅在 `load`/`setData` 更新热度，**严禁在 `getSnapshot` 重排 `Map`**）、断线/取消回滚不污染 `status: "error"`、`ctx.afterCommit(fn)`。
2. **外置 `src/networks/RpcReadResource.ts`**（零 `Notifications_Dispatcher` 导入，走 `LegacyEventSink`）：
   - `createMemory`/`createLayered` 封装 `backgroundRequestLimiter` + `requestWithRetry(..., { signal, suppressErrorToast: true })` + 可选 `legacyEventMsgName`。
   - **微批聚合 `createBatchLoader`**：`queueMicrotask`（0ms）合并同微任务并发单条 `load(id)`；**`backgroundRequestLimiter` 置于 `createBatchLoader` 之下**（仅限制批量 RPC）；`maxBatchSize <= 100`；空洞 ID 显式写 `null`；引用计数 `AbortController`（单 key abort 不取消整批）。
   - **统一微批调用面**：`Users_Model.UserPublicInfoResource` 接入 `createBatchLoader` 后，原批量查用户处（如 `AtSetInitialBracketsPanel`）直接 `Promise.all(ids.map(id => Users_Model.getUserPublicInfo(id)))`，命中缓存直返、缺失项自动合并单批；拆包 `afterCommit` 为每个命中 `userId` 补派 `"MsgUserGetPublicInfo"` 兼容 5 个旧面板（`UserPanel`、`UserProfileSettingsPanel`、`UserSettingsPanel`、`UserMpwStatisticsPanel`、`UserWarHistoryPanel`）。
   - **冷缓存大批量接口（M2/M6）**：配合 M1b-1 放宽后的 `MsgNormalMapGetBriefDataArray` / `MsgReplayGetReplayInfoArray` 限流，前端在 `NormalMapModel`（M2）与 `RwModel`（M6）拆掉 Barrier 后按 `<= 100` 分块请求（或显式提高 `timeoutMs`）。
3. **7 处空 Barrier 拆除与计数演进**（`tests/domain-read-models-lifecycle.test.mjs`）：
   - **M2**：`NormalMapModel._briefDataArrayAccessor`；**M6**：`RwModel._replayInfoArrayAccessor`；**M7**：`SpmModel._dataArrayAccessor`、`MeModel._dataArrayAccessor`、`Campaigns_Mains_Provider._campaignMapRawDataArrayAccessor`；**M8**：`RogueLike_Mains_Provider._levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`。
   - 计数演进：`BARRIER_MANIFEST` `7 → M2:6 → M6:5 → M7:2 → M8/M9:0`；`entries.length` `90 → 89 → 88 → 85 → 83`；`publicCount` `62 → 61 → 60 → 59 → 58`；`userCount` `28 → M7:26 → M8/M9:25`；`CachedDataAccessor` `86 → 85 → 84 → 81 → 79 → M9` 退役后验 `ReadResource = 79`。

### 5.4 纯净核心层、`Networks_Rpc`（共享 `_commitTail`）、`Commands.ts` 拆分与 Legacy Bridge

- **同步提交规范**：绝大多数既有 `async updateOnMsg*` 仅因 `setDataAndPersist` 绑了 IDB 写入才返回 `Promise`；新版 `ReadResource` 已拆开同步内存写入与异步 `writeLocal`。领域 `apply` **原则上必须是纯同步内存更新**（如 `NormalMapModel.updateOnMsgMmSetMapName` 改为只更新已命中内存快照或 `invalidate`，不再 `await getRawData()` 触发网络）。
- **大域拆分 `Commands.ts`**：全部领域命令（含 SHA-1/Gzip/`innerWar` 预处理及 ~79 个无状态透传命令）仍留在 `src/internal.ts` 经 `Networks_Rpc.call` 发出；对 `Users`、`NormalMap`、`Mpw` 等大域，将 RPC 薄函数拆入 `Commands.ts`（或 `Actions.ts`）与只读 `Model.ts` 分离，避免千行上帝文件。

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
    _sink?.onCommitted(msgName, sData);
}

// ── 2. 单一因果提交尾链 src/networks/Rpc.ts（src/internal.ts）──
// call() 与 onPushCommit() 共享单一 _commitTail：空队列且 apply 同步时零微任务直通，排空置 null 零泄漏。
let _commitTail: Promise<void> | null = null;

function _isPromiseLike(value: unknown): value is PromiseLike<void> {
    return (value != null) && (typeof (value as PromiseLike<void>).then === "function");
}

function _commitOrdered<K extends keyof Networks_NetProtocolMap.NetResponseMap>(
    msgName : K,
    data    : Networks_NetProtocolMap.NetResponseMap[K],
    apply?  : (d: Networks_NetProtocolMap.NetResponseMap[K]) => void | Promise<void>,
    swallow = false,
): void | Promise<void> {
    const runNow = (): void | Promise<void> => {
        try {
            const result = apply?.(data);
            if (_isPromiseLike(result)) {
                return Promise.resolve(result).then(() => {
                    Networks_LegacyEventSink.emitCommitted(msgName, data);
                });
            }
            Networks_LegacyEventSink.emitCommitted(msgName, data);
            return undefined;
        } catch (error) {
            if (swallow) {
                Logger.warn(`[Networks_Rpc] commit failed for ${msgName}:`, error);
                return undefined;
            }
            throw error;
        }
    };

    if (_commitTail == null) {
        const res = runNow();
        if (res != null) {
            const tracked = res.catch((error: unknown) => {
                if (swallow) {
                    Logger.warn(`[Networks_Rpc] async commit failed for ${msgName}:`, error);
                }
            }).finally(() => {
                if (_commitTail === tracked) {
                    _commitTail = null;
                }
            });
            _commitTail = tracked;
            return res;
        }
        return undefined;
    }

    const prev = _commitTail;
    const task = prev.then(() => runNow());
    const tracked = task.catch((error: unknown) => {
        if (swallow) {
            Logger.warn(`[Networks_Rpc] queued commit failed for ${msgName}:`, error);
        }
    }).finally(() => {
        if (_commitTail === tracked) {
            _commitTail = null;
        }
    });
    _commitTail = tracked;
    return swallow ? undefined : task;
}

export async function call<K extends Networks_NetProtocolMap.EmptyRequestMsgName>(
    msgName : K,
    apply?  : (data: Networks_NetProtocolMap.NetResponseMap[K]) => void | Promise<void>,
    options?: Networks_Manager.RequestOptions,
): Promise<Networks_NetProtocolMap.NetResponseMap[K]>;
export async function call<K extends Networks_NetProtocolMap.NonEmptyRequestMsgName>(
    msgName : K,
    payload : Networks_NetProtocolMap.NetRequestMap[K],
    apply?  : (data: Networks_NetProtocolMap.NetResponseMap[K]) => void | Promise<void>,
    options?: Networks_Manager.RequestOptions,
): Promise<Networks_NetProtocolMap.NetResponseMap[K]>;
export async function call(
    msgName : keyof Networks_NetProtocolMap.NetRequestMap,
    arg2?   : unknown,
    arg3?   : unknown,
    arg4?   : unknown,
): Promise<Networks_NetProtocolMap.NetResponseMap[keyof Networks_NetProtocolMap.NetRequestMap]> {
    const isEmpty = typeof arg2 === "function" || arg2 === undefined;
    const payload = isEmpty ? undefined : arg2;
    const apply   = (isEmpty ? arg2 : arg3) as ((d: unknown) => void | Promise<void>) | undefined;
    const options = (isEmpty ? arg3 : arg4) as Networks_Manager.RequestOptions | undefined;
    const data    = await Networks_Manager.request(msgName as never, payload as never, options);
    const pending = _commitOrdered(msgName, data as never, apply as never, false);
    if (pending != null) {
        await pending;
    }
    return data as never;
}

export function onPushCommit<K extends keyof Networks_NetProtocolMap.NetResponseMap>(
    msgName : K,
    apply?  : (data: Networks_NetProtocolMap.NetResponseMap[K]) => void | Promise<void>,
): () => void {
    return Networks_Manager.onPush(msgName, (data) => {
        void _commitOrdered(msgName, data, apply, true);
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
> 注：若需在无 `apply` 时为 `EmptyRequestMsgName` 传 `options`，可在实现时保留 `(msgName, apply?, options?)` 或改为显式对象重载。`installLegacyEventSink()` 在 `LegacyUiShell` 启动时调用，确保如 [LobbyTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lobby/view/LobbyTopPanel.ts#L34-L44) 等在屏旧面板在 `AppCore`/React 直调核心命令时仍正常刷新；未来退场 Egret 时零核心 `*Model`/`*Commands` 文件改动。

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

## 6. 里程碑拆分与执行计划（M0–M9）

### 6.1 里程碑总览

| 里程碑 | 主题 | 后端改动 | 前端 `send` | `ReadResource`（升级 / 删 Barrier） | 旧壳（删 / 迁） |
| :---: | :--- | :--- | :---: | :---: | :---: |
| **M0** | 服务端传输现代化（沿用旧协议，无 HTTP Blob） | TouchSocket → Kestrel WS + `ListenAnyIP` + `/health` + `_activeConnectionTasks` 停机闭环 | 0 | 0 | 0 |
| **M1a-1** | 协议/纯 Schema + `NetPacket` + `NetHandlerRegistry` 骨架 + 8B 帧头切流 | 4 处 Proto + `NetPacket` 静态单例 + Orleans 序列化验证 + 813 处 `toNetPacket()` + 8B 头 | 0 | 0 | 0 |
| **M1a-2** | 前端 RPC 底座、`_commitTail` 桥接层与作用域 ESLint | 无 | 0 | 0 | 0 |
| **M1b-1** | 后端底座 + 6 Bug + 核心域（`Misc`/`User`/`NormalMap`/`Mm`） | 正交 `INetService` + `NetHandlerRegistry` 接管策略 + 10 步入口 + 读写分离（`Login` 走 `Nmh` 9 推） | 0 | 0 | 0 |
| **M1b-2** | 后端房间/锦标赛/基础域 | `Chat`/`Broadcast`/`ChangeLog`/`Mail`/`Lb`/`GM`/`Mcr`/`Mfr`/`Ccr`/`Mrr`/`Mmr`/`At`/`Atr` | 0 | 0 | 0 |
| **M1b-3** | 后端战局/单人/战役/RLW + 终态收口 | `Mpw` + 34 Executors 有序回包 + `Ww`/`Replay`/`Spm`/`Me`/`Campaign`/`Cm`/`Rlw`/`Rm` + 删旧过渡重载 | 0 | 0 | 0 |
| **M2 ⭐** | 独立 `ReadResource` + 微批 + 地图 Blob 卸载 + 样板域（`Users`/`NormalMap`/`Misc`）【评审停靠点】 | 无（或可选外置/守卫 HTTP 地图） | 54 | 12 / 删 1 | 2 / 3 |
| **M3** | 基础域：`Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GM` | 无 | 26 | 5 / 0 | 0 / 6 |
| **M4** | 房间域：`Mcr` + `Mfr` + `Ccr` | 无 | 45 | 12 / 0 | 0 / 3 |
| **M5** | 排位/匹配/锦标赛域：`Mrr` + `Mmr` + `At` + `Atr` | 无 | 42 | 13 / 0 | 0 / 4 |
| **M6** | 战局/观战/录像域：`Mpw` + `Ww` + `Replay`（+ 录像 Blob 卸载） | 无（或可选外置/守卫 HTTP 录像） | 30 | 15 / 删 1 | 0 / 3 |
| **M7** | 单人/编辑/战役域：`Spm` + `Me` + `Campaign` + `Cm` | 无 | 44 | 14 / 删 3 | 0 / 4 |
| **M8** | RogueLike 域：`RogueLike` + `Rm` | 无 | 38 | 8 / 删 2 | 0 / 2 |
| **M9** | 最终收口：开 `StrictRequireRequestId`、删 `send()`、退役 `LegacyReadResource` + `CachedDataAccessor` | 仅 1 行开关 | 0 | 0 | 0 |
| **合计** | **全仓覆盖** | **M0–M1b-3 闭环 + M9 开关** | **279 + 删 1 = 280** | **79 + 删 7 = 原 86** | **2 + 25 = 27** |

### 6.2 逐里程碑施工卡片

#### M0 · 纯服务端传输现代化（沿用旧协议，零 HTTP Blob / 零前端改动）
- `Twgs.MainServer.csproj` 移除 `TouchSocket`、`TouchSocket.Http`；`Program.cs` 切为 `WebApplication.CreateBuilder(args)` + `builder.Host.UseOrleans(...)` + **`kestrel.ListenAnyIP(port, ...)`**（解析 `wss://0.0.0.0:4001` 端口并条件挂载 PFX，评估反代 `UseForwardedHeaders`）+ `ShutdownTimeout = 10s` + `UseWebSockets(20s / 15s)` + `GET /health` + WS 中间件 + `await app.RunAsync()`。
- `NetClientConnection.cs` & `NetService.cs`：实现 `IHostedLifecycleService`（`_activeConnectionTasks` 追踪全连接任务，`finally` 内 `await updateOnLogout`；`StoppingAsync` 广播维护通知 → `closeGracefully()` → `WaitAsync(4s, ct)`）；移除激进 20s 业务帧踢人；`byte[4096]` 快路径 + `using PooledBufferWriter`（~40 行，`ArrayPool<byte>.Shared`，上限 `16 MB`）；严格 FIFO `BoundedChannel`（`<= 64KB` / `> 64KB`）+ 四态 `_closeState` + `CloseOutputAsync` 后 `_receiveCts.CancelAfter(500ms)`。
- **验收**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`；旧客户端零改动连入验证登录/战局/心跳；临时外部 .NET 单测验证分片重组、超限保护、`PooledBufferWriter` 异常归还、FIFO 与分层发送、排空态不误 `abort()`、`StoppingAsync` 收敛（含不回 Close 帧的挂起连接与 `updateOnLogout`）、`GET /health == 200`。

#### M1a-1 · 协议/纯 Schema + `NetPacket` + `NetHandlerRegistry` 骨架 + 8B 帧头切流
- `TinyWarsExternals`：完成 3.2 的 4 处 `CommonProto.proto` 改动与 `ProtoGenerator/index.ts` 扩展（生成含 `EmptyRequestMsgName` / `NonEmptyRequestMsgName` 的 `NetProtocolMap.ts` 与纯 Schema `NetPacket.Generated.cs`，清理 293 个前端外壳与 `MessageContainerAccessor.cs`），重编 `index.js` 跑 `publish.bat`；完成 3.3 错误码 `0000–0005` 跑 `publish.bat`。
- `TinyWarsGameServerCs`：升级 `readonly record struct NetPacket`、不可空 `sealed class NetPacket<TResponse>`、`RpcReplyTarget<TResponse>`、零分配静态单例 `ReplyReceipt<TResponse>.Sent / NotSent` 与 `RpcContext<TResponse>`（`InternalsVisibleTo` 仅开放 `Twgs.MainServer` 与测试工程）；新建 `NetHandlerRegistry.cs` 骨架（M1a-1 先绑定存量 `Task` 签名）；用仓库外一次性 Roslyn 改写脚本消除全仓 ~813 处 `createNetPacket()` 并删 `MessageContainerAccessor.cs`；切换 8B LE 收发头（过渡期兼容 `requestId == 0`）。
- `TinyWarsClientInVite`：清理 `UserGameManagementPanel._btnDeleteAllSpmRank`、`GmProxy` 487 项与 `Mapping.ts`；实现 `Logger.checkIsLogEnabled()`、`WebsocketConnection.ts`（8B 头 + `try/catch` 解码）、纯净 `Manager.ts`（8B 头 + `Empty`/`NonEmpty` 双重载 + `system_error`/`business_error` 分离 + `@deprecated send` + 零 `LegacyEventSink`）。
- **验收**：核查两份 `publish.bat` 全量日志与生成 diff；`dotnet build` 通过且零 `createNetPacket()` 残留；**运行真实 Orleans Silo 集成测试验证 `NetPacket<MsgXxx.Types.S>`、`RpcReplyTarget<TRes>`、`ReplyReceipt<TRes>` 序列化代码生成无误**；客户端 `npm run check`、适配 3 个引用 `MessageContainer.ts` 的测试（`infra-batch1`、`network-lang-store`、`notifications-dispatcher` L705），并完成 8B 帧头直连冒烟联调。

#### M1a-2 · 前端 RPC 底座、`_commitTail` 桥接层与作用域 ESLint
- 实现 `Retry.ts`（单次尝试级 `backgroundRequestLimiter = 16` + `maxAutoRetryWaitMs = 10_000` fail-fast）、强类型单钩子 `LegacyEventSink.ts`、`Rpc.ts`（严格 `Empty`/`NonEmpty` 双重载 + **共享 `_commitTail` 同步快路径/异步串行队列**）、`LegacyCommandBridge.ts`（`internalLegacy.ts` 重导出，含 7 项 `LEGACY_EVENT_NAME_OVERRIDES` 与 `legacyModelCommand`，`LegacyUiShell` 注入 sink）。
- 更新 `AppCore.ts`（`unhandledrejection` 豁免 `NetworkRequestError` + 私聊上报静默）；配置 `eslint.config.ts` `projectService` 覆盖 `src/networks/**` 与 `src/appSessions/AppCore.ts`；更新 `src/internal.ts` 与 `AGENTS.md` 禁手改清单。
- **验收**：`npm run check` + 作用域 ESLint；单测覆盖 `_commitTail` 同步直通与跨消息（`call` + `onPushCommit`）顺序保证、排空无泄漏、`maxAutoRetryWaitMs` fail-fast、`LEGACY_EVENT_NAME_OVERRIDES` 7 项、`system_error` 不误派 `Msg*Failed`，以及 `internal-modules`、`app-core-bootstrap`。

#### M1b-1 · 后端底座 + 6 Bug + 核心域（`Misc` + `User` + `NormalMap`/`Mm`）
- 启用正交 `INetService`（`push*` / `reply` / `replyAndPushOtherTabs`）、零分配 `Dictionary<ushort, LimiterState>` + C# 13 `Lock`（`maxBurst >= 1`）、`tryCheckInFlightForReceive` / `tryMarkReplied`、15s 活跃节流槽。
- 在 `Nmh*` 类标注 `[AllowAnonymous]`（8 处）与 `[RateLimit(maxBurst >= 1, recoveryPerSec)]`（~50 处，放宽 **`MsgUserGetPublicInfoArray` 为 `(20, 10)` 且单批 `<= 100`**，同步放宽 **`MsgNormalMapGetBriefDataArray`、`MsgReplayGetReplayInfoArray`**），启用 `NetHandlerRegistry` 接管策略与派发，**删除 644 行 `NetRequestLimiter.cs`**，激活 4.5 完整 10 步入站管道。
- 迁移 `Misc`、`User`（纯读 `getPublicInfoPacket()` 返 `NetPacket<TRes>` + `_invalidatePublicInfoCache()`；`GrainUser.exeUserLogin` / `exeUserSilentLogin` 返回结果由 `NmhUserLogin` 先 `ctx.reply` 再发 9 推，不扩散 `RpcReplyTarget`）、`NormalMap`/`Mm`（纯读 `getBriefDataPacket()` / `getRawDataPacket()`）与 `PhMapNormalMapBriefData` 标志位；完成 Bug #1（单次 SQL `IN (...)` + `Task.WhenAll`）、#2、#3、#5。
- **验收**：`dotnet build`；外部 .NET 单测验证 `NetHandlerRegistry` 100% 覆盖与 `maxBurst >= 1`、`[AllowAnonymous]` 可空 `RequesterUserId`、零分配双桶不白扣全局桶、步骤 4 前置 `0003`（`requestId = 0`）/`0005`、`[OneWay]` 15s 节流、`NmhUserLogin` Response-before-9-pushes、`NmhUserGetPublicInfoArray` 真并发与单次 SQL。

#### M1b-2 · 后端房间/锦标赛/基础域
- 迁移 `Chat`、`Broadcast`、`ChangeLog`、`Mail`、`Leaderboard`、`GM`（含 `exeChatAddMessage` 先 `reply` 再推 `MsgChatUpdateReadProgress`）；`Mcr`/`Mfr`/`Ccr`（全部房间写操作及校验失败分支先 `reply` 再 `sendRoomPlayerInfo`/开战广播；修复 Bug #6 失效房间单包 `ErrorCode = 0, RoomPlayerInfo = null`）；`Mrr`/`Mmr`/`At`/`Atr`（`exeAtSet*` 先 `reply` 再广播）。
- **验收**：`dotnet build`；外部 .NET 单测验证房间写操作/失败分支、`exeStartWar`、`exeChatAddMessage`、`exeAtSet*` Response-before-Push 顺序及 Bug #6。

#### M1b-3 · 后端战局/单人/战役/RLW + 终态收口
- 迁移 `Mpw` + `Common.postProcessMpwWarOperation`（34 Executors 落库后先 `reply` Op N → 推其余标签页/玩家 → `checkAndHandleAutoActionRecursively()`；修复 Bug #4）；迁移 `Ww`、`Replay`、`Spm`、`Me`、`Campaign`、`Cm`、`RogueLike`、`Rm`；**彻底删除** `LegacyHandlerInvoker<TC>`、过渡 `send<T>` 重载与旧 1 参数 `checkAndUpdateLimiter`。
- **验收**：`dotnet build`；外部 .NET 单测覆盖迷雾视角与 `excludeConnectionId`、Op N 先于 Op N+1、Bug #4 补 `WarId`、全仓 280 个 `Nmh` 统一 `ReplyReceipt<TRes>` 签名与启动校验全绿。

#### M2 · ⭐ 独立 `ReadResource` + 微批 + 地图 Blob 卸载 + 样板域（`Users`/`NormalMap`/`Misc`）【评审停靠点】
- 隔离旧实现至 `LegacyReadResource.ts`，新建纯净 `ReadResource.ts`（`loadOrThrow`、`coalesce`/`restart`、纯读 `getSnapshot` 的 `maxEntries` LRU、断线/取消回滚、`afterCommit`）；实现 `Networks_RpcReadResource` 与 `createBatchLoader`（`queueMicrotask`、limiter 在批之下、`<= 100`、空洞写 `null`、引用计数 abort）。
- 删 `TimerProxy.ts`、`gameConfigs/Gateway.ts`；迁 `AppCore.ts`、`MapPreviewActions.ts`，将 `Users_Proxy`、`NormalMapProxy`、`CommonProxy` 入 `internalLegacy.ts`；大域命令拆 `Commands.ts` 留 `src/internal.ts` 并全走 `Networks_Rpc.call`（`apply` 纯同步写内存，`updateOnMsgMmSetMapName` 改只更新已缓存快照或 `invalidate`）。
- 12 处 `ReadResource` 接入 `RpcReadResource`；`UserPublicInfoResource` 接 `createBatchLoader`（`afterCommit` 补派 `"MsgUserGetPublicInfo"` 兼容 5 旧面板）；`AtSetInitialBracketsPanel` 等直接 `Promise.all(ids.map(id => Users_Model.getUserPublicInfo(id)))`；`NormalMapModel.MapRawDataResource` 按 4.4 接入外置静态/CDN（或带全套 6 项守卫的 Kestrel HTTP）；拆 `_briefDataArrayAccessor`，冷缓存批量按 `<= 100` 分块或扩超时；校验 `(hasMrwFogRule != null) && (hasMrwNonFogRule != null)` 回填老 IDB，消除 `RawData` 风暴。
- `TimerModel.ts` 改 **Visibility-aware 心跳**（后台暂停、前台超时重连、切回前台立即 5s 短超时探活）；`AppCore.ts` 登录/静默登录/重连改 `async`/`await`；删 5 个死 `Msg*Failed`，留 3 个；扩围 ESLint `no-floating-promises`。
- 更新 `domain-read-models-lifecycle`（Barrier `7→6`、`90→89`、`62→61`、`86→85`）、`auth-user-store`、`domain-read-models-m3`、`app-core-bootstrap`、`read-resource` 测试。
- **验证与停靠**：`npm run check` + ESLint + 上述测试 + 联调（登录 9 推、双开、前台半开断线重连、后台切回立即探活、同帧 30 次单查合单批且 5 旧面板刷新、空洞 `null`、地图 Blob 缓存命中与版本不匹配防投毒、0 `RawData` 风暴）；**停下待用户验收后推进 M3–M8**。

#### M3 · 纯前端基础域：`Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GM`
- 迁移 6 域与 5 个 `ReadResource`（Push 迁各 `init()`，`MsgGmSetUserPrivilege` 迁 `Users_Model.init()`）；6 旧壳入 `internalLegacy.ts`；扩围 ESLint；更新 `broadcast-changelog-store`、`domain-read-models-m5` 测试。
- 验证：`npm run check` + `internal-modules` + `chat-store` + `mail-store` + `broadcast-changelog-store` + `domain-read-models-*`。

#### M4 · 纯前端房间域：`Mcr` + `Mfr` + `Ccr`
- 迁移 3 域与 12 个 `ReadResource`，抽取同步 `applyMsg*`；3 旧壳入 `internalLegacy.ts`；删 3 个死 `MsgMcr*Failed`；扩围 ESLint；更新 `domain-read-models-m4`。
- 验证：`npm run check` + `internal-modules` + `domain-read-models-*`。

#### M5 · 纯前端排位/匹配/锦标赛域：`Mrr` + `Mmr` + `At` + `Atr`
- 迁移 4 域与 13 个 `ReadResource`；4 旧壳入 `internalLegacy.ts`；扩围 ESLint；更新 `domain-read-models-m4`。
- 验证：`npm run check` + `internal-modules` + `domain-read-models-*`。

#### M6 · 纯前端战局/观战/录像域：`Mpw` + `Ww` + `Replay`
- 迁移 3 域与 15 个 `ReadResource`（`Mpw` 大域拆 `Commands.ts`，`executeWarOperation` 直传 `WoContainer` 且禁传 `AbortSignal`）；`RwModel.ReplayDataResource` 按 4.4 接入外置静态/CDN（或带限流/压缩/bounded 缓存/single-flight 的 Kestrel HTTP）；拆 `RwModel._replayInfoArrayAccessor`，冷缓存按 `<= 100` 分块或扩超时；验证 `MpwProxy` 3 项 + `WwProxy` 2 项映射；先迁 25 个 `Requesting*.ts`、`WarSessionController.ts`（及 `Users_Model` 对 `WwProxy` 引用）再迁 3 旧壳；删 3 个死 `MsgMpw*Failed`；扩围 ESLint。
- 更新 `domain-read-models-m3`、`domain-read-models-lifecycle`（Barrier `6→5`、`89→88`、`61→60`、`85→84`）。
- 验证：`npm run check` + `internal-modules` + `active-war-store` + `war-session-controller` + `domain-read-models-*`。

#### M7 · 纯前端单人/编辑/战役域：`Spm` + `Me` + `Campaign` + `Cm`
- 迁移 4 域与 14 个 `ReadResource`（大包 `timeoutMs: 30_000–60_000` 并直传 `C` 实例，Gzip/`innerWar` 留 `internal.ts`）；拆 3 个 Barrier（`_dataArrayAccessor` x2、`_campaignMapRawDataArrayAccessor`）；验证 `SpmProxy` 2 项映射；先迁 `BwCursorView.ts`、`WarSessionController.ts`、`MapPreviewActions.ts` 再迁 4 旧壳；保留 `MsgCampaignCreateWarFailed`；扩围 ESLint。
- 更新 `domain-read-models-m5`、`domain-read-models-lifecycle`（Barrier `5→2`、`88→85`、`60→59`、`28→26`、`84→81`）。
- 验证：`npm run check` + `internal-modules` + `single-player-dual-wars` + `domain-read-models-*`。

#### M8 · 纯前端 RogueLike 域：`RogueLike` + `Rm`
- 迁移 2 域与 8 个 `ReadResource`（保持两阶段过关与 Gzip `saveWar`）；拆 2 个 Barrier（`_levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`）；迁移 `SpwTopPanel.ts:326`、`SpwWarMenuPanel.ts:175`、`AutoWarOpManager.ts:175` 失败恢复链；2 旧壳入 `internalLegacy.ts`；删 4 个死 `MsgRlw*Failed`，留 `MsgRlwStartLevelFailed` 与纯推送 `MsgRlwLevelClearValidatedFailed`；扩围 ESLint。
- 更新 `roguelike-m6-regression`、`single-player-dual-wars`、`domain-read-models-lifecycle`（Barrier `2→0`、`85→83`、`59→58`、`26→25`、`81→79`）。
- 验证：`npm run check` + `internal-modules` + `roguelike-*` + `domain-read-models-*`。

#### M9 · 最终收口与全量验收
- **服务端**：仅将 `StrictRequireRequestId` 切为 `true`（1 行改动）。
- **客户端**：删 `Networks_Manager.send()`/`getMessageName()`、`LegacyReadResource.ts`、`CachedDataAccessor.ts`、`DomainReadModelRegistry.registerBarrierAccessor`；确认 `internal.ts` 零网络 `*Proxy`/`*Gateway`、零 `Notifications_Dispatcher` `Msg*` 写通知、`Networks_Manager` 零 `LegacyEventSink`、`Msg*Failed` 仅余 6 个；`no-floating-promises` 覆盖全部非 legacy 核心模块；`cached-data-accessor.test.mjs` 并入 `read-resource.test.mjs` 后删除；更新 `domain-read-model-registry`、`domain-read-models-lifecycle`（83/58/25/79/0）、`app-core-bootstrap`、`infra-batch1`、`board-view-transform-storage` 测试。
- **全量门禁**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet` + 全量外部 .NET 单测；客户端 `npm run check`、`npx eslint`、`npm run build`、全量 `node --experimental-vm-modules --test tests/*.test.mjs`；更新进度表、`AGENTS.md` 及相关 `.agents/skills/`。

---

## 7. 跨会话施工指南、进度跟踪与避坑清单

### 7.1 里程碑进度跟踪表

| 里程碑 | 状态 | 备注 / 提交记录 |
| :---: | :---: | :--- |
| M0 · 服务端传输现代化（Kestrel WS + `ListenAnyIP` + `_activeConnectionTasks`） | `[ ]` | 旧客户端零改动直连；不含 HTTP Blob |
| M1a-1 · 协议/纯 Schema + `NetPacket` 单例 + `NetHandlerRegistry` 骨架 + 8B 头 | `[ ]` | 含 Orleans 序列化 Silo 集成验证 |
| M1a-2 · 前端 RPC 底座、`_commitTail` 桥接层与作用域 ESLint | `[ ]` | `Empty`/`NonEmpty` 重载 + 7 项映射 |
| M1b-1 · 后端底座 + 6 Bug + 核心域（`Misc`/`User`/`NormalMap`/`Mm`） | `[ ]` | 删 `NetRequestLimiter.cs`；`Login` 走 `Nmh` 9 推 |
| M1b-2 · 后端房间/锦标赛/基础域 | `[ ]` | 含房间写操作及错误分支顺序 + Bug #6 |
| M1b-3 · 后端战局/单人/战役/RLW + 终态收口 | `[ ]` | 34 Executors 先落库再 `reply` + Bug #4 |
| M2 ⭐ · 独立 `ReadResource` + 微批 + 地图 Blob 卸载 + 样板域（`Users`/`NormalMap`/`Misc`） | `[ ]` | 完成后停靠待用户验收 |
| M3 · 纯前端基础域（`Chat`/`Broadcast`/`ChangeLog`/`Mail`/`Lb`/`GM`） | `[ ]` | — |
| M4 · 纯前端房间域（`Mcr`/`Mfr`/`Ccr`） | `[ ]` | — |
| M5 · 纯前端排位/匹配/锦标赛域（`Mrr`/`Mmr`/`At`/`Atr`） | `[ ]` | — |
| M6 · 纯前端战局/观战/录像域（`Mpw`/`Ww`/`Rw` + 录像 Blob 卸载） | `[ ]` | 含 `MpwProxy`/`WwProxy` 5 项映射 |
| M7 · 纯前端单人/编辑/战役域（`Spm`/`Me`/`Campaign`/`Cm`） | `[ ]` | 含 `SpmProxy` 2 项映射 |
| M8 · 纯前端 RogueLike 域（`RogueLike`/`Rm`） | `[ ]` | — |
| M9 · 最终收口与全量验收 | `[ ]` | 退役 `LegacyReadResource.ts` 与 `CachedDataAccessor.ts` |

### 7.2 新会话启动提示词模板

> 请阅读 `docs/architecture/net-request-id-and-rpc.md` 并结合根目录 `AGENTS.md` 及 `.agents/skills/`，严格按照规格执行里程碑 **M0**（只做本里程碑范围，完成后运行本里程碑验证命令并更新文档进度表）。

### 7.3 关键避坑清单

1. **Kestrel 绑端口与停机时序**：`ServerUrl` 含 `wss://`，须解析端口并用 `ListenAnyIP`；停机务必走 `IHostedLifecycleService.StoppingAsync` + `_activeConnectionTasks`，且 `CloseOutputAsync` 后用 `_receiveCts.CancelAfter(500ms)` 防 `RST` 吞维护广播。
2. **Orleans 9 序列化边界**：全仓无 `Orleans.Serialization.Protobuf`，Grain 接口严禁返裸未标注 Protobuf DTO（仅 `NetPacket<TRes>`、`byte[]` 或 `Orleans.Immutable<T>`），M1a-1 用真实 Silo 验证泛型包生成。
3. **WS 因果序与 Blob 安全**：严禁拆 WS 发送优先级队列；公开 Blob（地图/录像）移出 M0，首选静态/CDN，若走 Kestrel 必须齐备限流、压缩、多源 CORS、`checkHasMap` + 版本强校验（防投毒）与录像 bounded 缓存 + single-flight（防打满 60 连接池），Cloudflare `/api/*` 需配 Cache Rule。
4. **限流规范与重试防空转**：`[RateLimit]` 强制 `maxBurst >= 1`（退役 `1/5`、`1/100`）；前端遇 `retryAfterMs > maxAutoRetryWaitMs`（10s）必须 fail-fast，严禁裁剪空转 5 次；M1b-1 须同步放宽 `MsgNormalMapGetBriefDataArray`、`MsgReplayGetReplayInfoArray` 匹配冷缓存分块。
5. **前后台心跳分离**：服务端只靠 RFC 6455 Ping/Pong（`20s`/`15s`）；客户端切后台暂停应用心跳、前台保持超时重连、切回前台立即 5s 短超时探活。
6. **`_commitTail` 与同步 `apply`**：领域 `apply` 原则上纯同步写内存（IDB 写后置异步）；`call()` 与 `onPushCommit()` 必须共用 `_commitTail` 避免跨消息乱序（如 `ContinueWar → ExecuteWarOperation`），且 `Empty`/`NonEmpty` 重载严禁弱化为 `payload?`。
7. **微批与并发陷阱**：服务端禁 `foreach (id in ids.AsParallel()) { await ... }`（假并发），用单次 SQL `IN (...)` + `Task.WhenAll`；前端 `backgroundRequestLimiter` 必放 `createBatchLoader` 之下，`ReadResource.getSnapshot` 严禁重排 LRU。
8. **联调与工具规范**：M1b-1–M8 期间未迁旧域触发 `0000` 限流时旧 `CachedDataAccessor` 不自动重试（不中途上线，无妨）；改 `ProtoGenerator/index.ts` 先重编 `index.js` 再跑 `publish.bat` 并核 diff；PowerShell 5.1 用 `;` 不用 `&&`/`||`；`CommonProto.proto` 禁整读、`reserved` 仅数字；禁手改生成产物；临时脚本/测试放仓库外并用后删除；未要求时勿 stage/commit。
