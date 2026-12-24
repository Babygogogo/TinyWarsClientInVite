# TinyWars WebSocket 8 字节帧头（`requestId` + `msgCode` + `flags`）与全链路 RPC 改造规格与里程碑蓝图

> **文档定位**：本文档为 TinyWars 跨三仓实施 **8 字节对齐二进制帧头 + 全链路异步 RPC + `ProtoGenerator` 代码生成 + 入口原子双桶限流 + Kestrel 原生 WebSocket + 统一 `ReadResource` + 纯净领域层 / `internalLegacy.ts` 兼容隔离** 的唯一权威规格与里程碑蓝图（**M1–M9**）。任意新会话结合根目录 `AGENTS.md` 与 `.agents/skills/`（`tinywars-proto-config-pipeline`、`tinywars-local-dev`）即可按里程碑独立施工与验收。
>
> **远期背景**：仓库计划接入 **React + Tailwind** 渲染非棋盘 UI（不做 URL 路由），Egret 仅保留战局棋盘与地图预览渲染。施工期间不并行开发其他功能、不中途上线，完工后统一上线；要求架构纯净、改动面最小、领域层零污染，且每个里程碑独立可编译、可测、可运行。
>
> **涉及仓库（同级于 `d:\Project\TinyWars\`）**：
> - `TinyWarsExternals`：`CommonProto.proto`、`ProtoGenerator`、`ErrorCodeGenerator`
> - `TinyWarsGameServerCs`：.NET 10 + Microsoft Orleans 9.1.2 单进程 co-hosted Silo 服务端（`Microsoft.NET.Sdk.Web`）
> - `TinyWarsClientInVite`：Vite 8 + TypeScript 6 ESM 客户端

---

## 1. 核心架构不变量（Non-Negotiable Invariants）

1. **8 字节对齐传输帧头与 Schema 解耦**：全仓 WebSocket 二进制帧统一为 `[uint32 requestId (4B LE)][uint16 msgCode (2B LE)][uint8 flags (1B)][uint8 reserved (1B)][raw C / S protobuf bytes]`。`MessageContainer` 退出线缆，仅保留在 `.proto` 中作为 `msgCode` 注册表并使用 `oneof payload`；`FrameFlags` 显式区分 `Push / Request / Response / SystemError` 并预留压缩位（详见 3.1–3.2）。
2. **`ProtoGenerator` 三产物代码生成 + 跳过前端 293 个死外壳**：前端跳过生成 `MessageContainer.ts` 与 292 个外层 `Msg*.ts`，生成扁平 `src/networks/NetProtocolMap.ts`（直接 `c.encode()` / `S.decode(body)`）；服务端生成 `Twgs.Common/src/Proto/NetPacket.Generated.cs`（`O(1)` `switch (msg.PayloadCase)` 版 `FromContainer` + 292 个强类型 `s.toNetPacket()`）与 `Twgs.MainServer/src/netMessageHandler/NmhPublics.Generated.cs`（280 路 `O(1)` `switch` 编译期强校验 + `Dispatch<TRes>` 双签名演进）（详见 3.2）。
3. **后端 `Orleans.Runtime.RequestContext` 零领域侵入**：使用 `[Immutable, GenerateSerializer] RpcReplyContext` 跨 Grain 传播，严格只校验 `ExpectedMsgCode`（无 `MsgCommonError` 隐式放行），`connection.tryConsumePendingReply` 为唯一正确性防线；全仓 280 个 `Nmh`、226 个 `IGrain*` 方法、34 个战局操作执行器与 814 处 `createNetPacket()` 调用签名零改动，辅以 `FireAndForget` / `RegisterSafeGrainTimer` 防止上下文意外泄漏（详见 4.1、4.4）。
4. **入口原子双桶限流 + 权威 `retryAfterMs`**：将 280 处每消息限流收口到 `NetService` 入站反序列化**之前**，同一 `_limiterLock` 内原子校验全局桶 `NrlAll` 与 `perMsgLimiter(msgCode)`，拒收时返回携带权威 `retryAfterMs` 的 `MsgCommonError`（`FrameKind.SystemError`），M1–M8 过渡期通过 `RpcReplyContext` 防双扣且零改 280 个 `Nmh`（详见 4.3、4.5）。
5. **Kestrel 原生 `WebSocket` + `BoundedChannel` 发送泵 + `RunAsync()` 逆序停机**：移除外部 WebSocket 封装，采用 `Microsoft.NET.Sdk.Web` 内置 Kestrel 原生 `WebSocket`、单线程 `ArrayBufferWriter<byte>` 分片接收循环、按 `64 KB` 分层的单消费者 `BoundedChannel` 发送泵与四态原子 `_closeState`，`Program.cs` 以 `await s_silo.RunAsync()` 原生处理 `SIGINT`/`SIGTERM` 并保证先排空断连再停 Orleans Silo（详见 4.3–4.4）。
6. **前端 RPC / Push 正交双通道 + 静态 Promise 防护**：`Networks_Manager.request()` 按 8 字节头分流，迟到包零解码丢弃，解码包 `try/catch`；Push 经强类型 `onPush(msgName, cb)` 与 RPC 复用纯 `applyMsg*`；`Networks_Retry` 以服务端权威 `retryAfterMs` 退避重试 `0000`/`0001`/`0005`（单次尝试级轻量并发闸门，不对 15s `timeout` 5 连重试）；ESLint `@typescript-eslint/no-floating-promises` 在编译/CI 期拦住漏处理 Promise，`AppCore` `unhandledrejection` 豁免 `NetworkRequestError` 作生产兜底（详见 5.1）。
7. **纯 `createReadResource` 单一内核 + `Networks_RpcReadResource` + 微批聚合**：合并 memory/layered 为统一内核（显式 `"coalesce" | "restart"`、`loadOrThrow`、可选 `maxEntries` LRU、`getCacheKey`、断线/取消不污染错误态、通用 `afterCommit`）；外置 `Networks_RpcReadResource` 封装并发闸门、重试、`legacyEvent` 与 `createBatchLoader` 微批聚合（治本高频 N+1 查询）；M9 退役 `CachedDataAccessor.ts`（详见 5.3）。
8. **纯净核心层与 `internalLegacy.ts` 严格隔离**：`src/internal.ts` 中的 `*Model` / `*Provider` 写命令**严禁**调用 `Notifications_Dispatcher.dispatch("Msg*")`（仅 `onPush` 保留广播）；旧 Egret 面板 123 个文件零改动，2 个零引用旧壳在 M2 删除，其余 25 个退化为 `internalLegacy.ts` 薄壳，统一经 `legacyModelCommand` / `legacyRpcCommand` 承接旧通知与约 79 个纯透传写命令（详见 5.4–5.5）。

---

## 2. 跨端通信架构图

```mermaid
flowchart LR
    subgraph Client["TinyWarsClientInVite (TS 6 + Vite 8)"]
        direction TB
        ReactOrApp["React / AppCore\n(async/await + try/catch;\nESLint no-floating-promises)"]
        LegacyPanel["Legacy Egret Panels\n(0 edits across 123 files)"]
        LegacyFacade["25 @deprecated Thin Facades\n(internalLegacy.ts:\nlegacyModelCommand / legacyRpcCommand)"]
        Model["Pure Domain *Model / *Provider\n(NO write dispatch; preprocess +\nrequest + shared applyMsgXxx + onPush)"]
        RpcRes["Networks_RpcReadResource\n(declarative createMemory/createLayered;\ncreateBatchLoader; legacyEvent afterCommit)"]
        ReadRes["Unified createReadResource (79)\n(local?; loadOrThrow; maxEntries LRU;\ncoalesce/restart; getCacheKey; abort rollback)"]
        Retry["Networks_Retry\n(0000/0001/0005 + retryAfterMs\n+ Toast suppress + per-attempt limiter)"]
        NM["Networks_Manager + NetProtocolMap\n+ WebsocketConnection\n(8B LE header + FrameFlags; onPush;\n0 MessageContainer / 292 Msg* files)"]
        ReactOrApp --> Model
        ReactOrApp -.->|"pure pass-through RPC"| NM
        LegacyPanel -->|"reqXxx() unchanged"| LegacyFacade
        LegacyFacade -->|"legacyModelCommand /\nload(key, true)"| Model
        LegacyFacade -.->|"~79 pure pass-through\nlegacyRpcCommand"| NM
        Model --> RpcRes
        RpcRes --> ReadRes
        RpcRes --> Retry
        Model --> Retry
        Retry -->|"request(msgName, c, opts)"| NM
        NM -->|"onPush (FrameKind.Push)"| Model
    end

    subgraph Server["TinyWarsGameServerCs (.NET 10 + Orleans 9 + Kestrel)"]
        direction TB
        WS["NetService.HandleWebSocketAsync\n(1. Stopping -> silent drop\n2. Single-thread ArrayBufferWriter + cap\n3. 8B LE header + FrameFlags check\n4. Atomic dual-bucket limiter + retryAfterMs\n5. reqId==0 reject M9: 0000\n6. tryCreateHandler + 0004\n7. dup->0003 / cap->0005)"]
        NMH["NmhPublics.Generated.cs\n(auto-generated 280-case O(1) switch;\ncompile-time 100% coverage;\nDispatch<TRes> dual-signature)"]
        Grains["Existing 280 Nmh / 37 Grains /\n34 War Executors\n(0 signature changes; 4 Suppress/push;\nFireAndForget / RegisterSafeGrainTimer)"]
        Send["INetService.send / broadcast / push\n(4-cond match: RequestContext +\nConnId + ExpectedMsgCode ONLY +\ntryConsume + Remove; hoist in broadcast)"]
        Pump["NetClientConnection\n(native WebSocket; _closeState 4-state;\n_pendingReplies O(1)+cap; _limiterLock;\nBoundedChannel: <=64KB Pool / >64KB 2-part)"]
        Cache[("13 Grains / 20 S-Payload\nNetPacket Caches\n(oneof PayloadCase / s.toNetPacket)")]
        WS --> NMH --> Grains --> Send --> Pump
        Cache --> Send
    end

    NM <-->|"WebSocket binary frame\n[4B requestId][2B msgCode][1B flags][1B reserved][C / S protobuf]"| WS
    Pump -->|"Response / SystemError: reqId + flags\nPush: reqId=0 + FrameKind.Push"| NM
```

---

## 3. 传输帧头、Proto、代码生成与错误码规范

### 3.1 WebSocket 8 字节对齐二进制帧协议规范

所有 WebSocket 二进制帧（上行与下行）统一采用如下 8 字节小端对齐帧头：

| 字节偏移 | 长度 | 编码 | 含义 |
| :---: | :---: | :--- | :--- |
| `0..3` | 4 字节 | `uint32` LE | `requestId`：`0` = 服务端 Push（及 M1–M8 前端旧 `send()`）；`1..0xFFFFFFFF` = 客户端 RPC（全局单调自增，回绕跳过 `0`，**严禁重连/销毁时重置**） |
| `4..5` | 2 字节 | `uint16` LE | `msgCode`：`MessageContainer` 字段号（当前最大 `584`，上限 `65535`） |
| `6` | 1 字节 | `uint8` | `flags`（见下表） |
| `7` | 1 字节 | `uint8` | `reserved`：恒置 `0`（预留协议版本/扩展槽） |
| `8..N-1` | `N - 8` 字节 | 裸 Protobuf | 上行 = `MsgXxx.C`；下行 = `MsgXxx.S` 或 `MsgCommonError.S` |

`FrameFlags` 位定义（`byte`）：
- **Bits `0..1`（`FrameKind = flags & 0x03`）**：
  - `0 = Push`：服务端主动推送（`requestId == 0`），以及 M1–M8 过渡期前端旧 `send()`；
  - `1 = Request`：客户端上行 RPC 请求（`requestId > 0`）；
  - `2 = Response`：服务端下行业务响应（`requestId > 0`，载荷为对应 `msgCode` 的裸 `MsgXxx.S`）；
  - `3 = SystemError`：服务端系统级错误响应（`msgCode = 2` 即 `MsgCommonError`，载荷为裸 `MsgCommonError.S`，可带 `requestId > 0` 或 `0`）。
- **Bit `2`（`0x04 = Compressed`）**：预留传输层透明压缩位（当前恒置 `0`；收到置位时记 `Warning` 并拒收/丢弃，避免静默误解）。
- **Bits `3..7`**：恒置 `0`。

- **帧长守卫**：前后端收到长度 `< 8` 字节的二进制帧直接丢弃（记 Debug/Warn 日志，不抛异常）。
- **抓包调试**：先读前 8 字节解析 `requestId`、`msgCode`、`flags`，查 `MessageCodes.ts` 定位消息名，再跳过前 8 字节用 `CommonProto.NetMessage.MsgXxx.C` / `.S` 解码（`FrameKind.SystemError` 用 `MsgCommonError.S`）。

### 3.2 `CommonProto.proto` 与 `ProtoGenerator/index.ts` 改动（M1 执行）

文件：`../TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`（edition `2024`，**禁止整文件读取**，仅编辑目标行段；`reserved` 仅允许数字声明）。

> **M1 首步前置验证**：`CommonProto.proto` 当前全文 **0 处使用 `oneof`**。修改前须先用 `pbjs` 8（`--null-defaults`）+ `protoc` 对单个含 `edition = "2024"` + `oneof` 的样例验证生成代码与 C# 属性兼容性（确保 `(response.MsgXxx ??= new()).S ??= new()`、`!= null` 检查与 `pbjs` 导出的 `MessageContainer.fields` 均正常）；若发现工具链不兼容，立即暂停切换备选方案（不强行上线）。

`CommonProto.proto` 五处精准改动：
1. **`NetMessage.MessageContainer`（约 L4009）**：**不新增 `requestId` 字段**；将全部 292 个消息字段包进 `oneof payload { ... }`，全部 `reserved` 语句（`37`、`487`、`548`、`578`、`581`）留在 `oneof payload` **之外**。存量 805 处 `new MessageContainer()` 内存由 ~2.36 KB 降至 ~32 B，结构上禁止单容器误填两条消息。
2. **`NetMessage.MsgUserGetPublicInfoArray.S`（约 L4686–4689）**：新增字段 `repeated User.UserPublicInfo userPublicInfoArray = 3;`，消除全仓唯一“ACK + 异步推 N 单包”特例，支撑前端微批聚合。
3. **退役死协议 `MsgGmDeleteSpmAllScoreAndReplay`（L4302、L7739–7749）**：`MessageContainer` 中将 `487` 改为 `reserved 487;` 并删除对应 message 定义；同步清理后端 `NrlGmDeleteSpmAllScoreAndReplay` 及前端 `UserGameManagementPanel._btnDeleteAllSpmRank`（L74）与 `GmProxy` 对应项。
4. **`Map.NormalMapBriefData`（约 L860–875）**：新增无 `[default = false]` 的 `bool hasMrwFogRule = 12;` 与 `bool hasMrwNonFogRule = 13;`（利用 edition `2024` 显式存在性识别旧 IDB 缓存缺失，治本消除冷缓存排位筛选 `RawData` 拉取风暴）。
5. **`NetMessage.MsgCommonError.S`（约 L4409–4415）**：新增无默认值的 `uint32 retryAfterMs = 2;`（限流拒收时返回精确恢复毫秒数）。

扩展 `../TinyWarsExternals/utils/ProtoGenerator/index.ts`（紧邻 `generateFilesForNetMessageCodes()`；**须先 `tsc -p tsconfig.json` 重编 `index.js` 再跑 `publish.bat`**）：
1. **前端 `ViteClientSchemaGenerator` 跳过死外壳 + `generateFilesForNetProtocolMap()`**：
   - 跳过生成 `MessageContainer.ts` 与 292 个外层 `Msg*.ts`（约 1.9 MB，全仓 `src/` 仅 `Manager.ts` 与 `WebsocketConnection.ts` 引用），仅保留 `MsgXxx/C.ts`、`MsgXxx/S.ts` 并在生成前清理遗留外壳。
   - 生成扁平 `../../../TinyWarsClientInVite/src/networks/NetProtocolMap.ts`（导入 `../proto/schema/$runtime.ts` 与各 `C.ts`/`S.ts`，**零 `../internal.ts` 导入**，于 `src/internal.ts` 导出为 `Networks_NetProtocolMap`，位于 `Networks_Manager` 之前）：
     - `NetRequestMap`（剔除 10 个无 `C` 的纯推送消息）、`NetResponseMap`、`DecodedNetResponse`（`sData` 恒非空）；
     - `encodeRequestPayload(msgName, payload)` 返回 `{ msgCode, payload: cMessage.encode() }`，同时支持 `C` 实例（`instanceof ProtoSchemaBase`）与 `CJson`，零 `as any` 反射；
     - `decodeResponsePayload(msgCode, body)` 直接 `RESPONSE_CODEC_MAP[msgCode].decode(body)`。
2. **服务端 `generateFilesForServerNetPacket()`** -> `../../../TinyWarsGameServerCs/Twgs.Common/src/Proto/NetPacket.Generated.cs`：
   - 生成基于 `oneof payload` 的 `O(1)` `switch (msg.PayloadCase)` 版 `NetPacket.FromContainer(MessageContainer msg)` 与全部 292 个强类型扩展方法 `s.toNetPacket()`（详见 4.2）。
3. **服务端 `generateFilesForServerNmhDispatch()`** -> `../../../TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/NmhPublics.Generated.cs`：
   - 读取所有含 `c` 字段的消息，生成 280 路 `O(1)` `switch (msgCode)` 的 `public static partial class NmhPublics`（漏写任意 `Nmh*` handler 直接编译报错），兼容存量 `Task handle(...)` 与预留显式返回 `Task<MsgXxx.Types.S>` 的 `Dispatch<TRes>` 双签名演进（详见 4.5）。
4. **服务端 `generateFilesForServerLimiterMap()`**（或于 `NetRequestLimiter.cs` 编译期绑定 `MessageContainer.MsgXxxFieldNumber`）：
   - 生成 `O(1)` `NetRequestLimiter.tryGetLimiterByMsgCode(ushort msgCode)` 跳表（见 4.3），确保 `msgCode` 与限流桶在编译期 100% 绑定、零 ID 漂移。

> **生成校验**：`publish.bat` 中间步骤失败仍可能退出码 `0`，务必人工核对完整日志与全部生成文件 diff（确认无 `requestId` 混入 `MessageContainer` / `MessageCodes.ts`，且上述新增生成文件均列入 `AGENTS.md` 禁手改清单）。

### 3.3 `ErrorCodeGenerator` 新增错误码

在 `../TinyWarsExternals/utils/ErrorCodeGenerator/src/SrcServerErrorCode.ts` **末尾追加**，然后运行 `publish.bat`：
```ts
    NetService_OnWebSocketReceived_0000, // 客户端上行 requestId 为 0 / 缺失（M9 强校验拒收）
    NetService_OnWebSocketReceived_0001, // handler 执行期发生未捕获异常兜底
    NetService_OnWebSocketReceived_0002, // handler 正常结束但未发送带对应 requestId 的回包兜底
    NetService_OnWebSocketReceived_0003, // 同一连接存在并发重复的在途 requestId（以 requestId=0 / SystemError 拒收）
    NetService_OnWebSocketReceived_0004, // 未知 msgCode / 无 C 纯推送 / C 反序列化失败 / 超大帧 / 不支持的 FrameFlags
    NetService_OnWebSocketReceived_0005, // 单连接在途并发 RPC 数量达到上限（MaxPendingReplies）
```

---

## 4. 后端架构与实现规范（`TinyWarsGameServerCs`，M1 一次性闭环）

全仓 280 个 `Nmh`、226 个 `IGrain*` 方法、34 个战局操作执行器与 814 处 `createNetPacket()` 调用签名零修改；后端在 M1 一次性闭环（M9 仅切 `StrictRequireRequestId = true` 并清理 280 处冗余限流调用）。

### 4.1 `RpcReplyContext`、`Suppress()` 与防泄漏扩展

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
- **强制使用 `Orleans.Runtime.RequestContext`**（严禁裸 `AsyncLocal`）。`_sendToConnection` 内执行的 `RequestContext.Remove` 仅清除当前执行流，不会反向清除上层 `await` 恢复后的调用栈，因此 **`connection.tryConsumePendingReply(ctx.RequestId)` 是唯一正确性防线**，`Remove` 仅为减负优化。
- **防泄漏扩展（`Twgs.Grains.Common`）**：全仓实测存在 **13 处 `RegisterGrainTimer`**（其中 `GrainAutoTourney._addTimerForCheckAndEndCurrentPhase` 在业务链路按需注册）及 **176 处 `_ = ...`**。新增统一扩展方法，禁止只靠人工记忆维护隔离点：
  - `grain.RegisterSafeGrainTimer(...)`：回调外层自动包裹 `using (RpcReplyContext.Suppress())`（防止业务请求内注册的定时器继承当次 `RpcReplyContext`）；
  - `task.FireAndForget(ILogger logger, ...)`：启动异步任务前自动 `using (RpcReplyContext.Suppress())` 并统一记录未捕获异常。

### 4.2 裸 `S` `NetPacket` 与生成版 `FromContainer` / `toNetPacket()`

修改 `Twgs.Common/src/Net/NetPacket.cs` 并生成 `Twgs.Common/src/Proto/NetPacket.Generated.cs`：
```csharp
public readonly partial struct NetPacket {
    public readonly ushort               msgCode;
    public readonly ReadOnlyMemory<byte> payload; // 裸 MsgXxx.S 字节

    public NetPacket(ushort msgCode, ReadOnlyMemory<byte> payload) {
        this.msgCode = msgCode;
        this.payload = payload;
    }

    public NetPacket(MessageContainer msg) =>
        this = FromContainer(msg);
}
```
`NetPacket.Generated.cs`（`ProtoGenerator` 自动生成）：
```csharp
public readonly partial struct NetPacket {
    public static NetPacket FromContainer(MessageContainer msg) => msg.PayloadCase switch {
        MessageContainer.PayloadOneofCase.MsgCommonHeartbeat =>
            EncodeOrThrow(MessageContainer.MsgCommonHeartbeatFieldNumber, msg.MsgCommonHeartbeat?.S, "MsgCommonHeartbeat"),
        // ... 其余 291 条含 s 字段的消息 ...
        _ => throw new InvalidOperationException($"MessageContainer has no populated S message (PayloadCase={msg.PayloadCase})."),
    };

    private static NetPacket EncodeOrThrow<T>(ushort msgCode, T? s, string name) where T : class, Google.Protobuf.IMessage<T> =>
        s is null
            ? throw new InvalidOperationException($"{name}.S is null.")
            : new(msgCode, s.encode());
}

namespace Twgs.Common.Proto {
    public static class NetPacketResponseExtensions {
        public static NetPacket toNetPacket(this CommonProto.NetMessage.Types.MsgCommonHeartbeat.Types.S s) =>
            new(MessageContainer.MsgCommonHeartbeatFieldNumber, s.encode());
        // ... 全部 292 个含 s 字段的强类型扩展方法 ...
    }
}
```
- **Release 安全**：`S is null` 或空容器时直接抛出 **`InvalidOperationException`**（立刻被 `handleWithGuardAsync` `catch` 记录 `Error` 并回 `0001`），绝不在 Release 下静默发出 `msgCode = 0` 坏包让客户端死等 15s 超时。
- **性能与安全**：`switch (msg.PayloadCase)` 跳表直达 `s.encode()`，零外壳编码、零死前缀；新代码与缓存构造点优先使用 `s.toNetPacket()`，编译期 100% 杜绝 `msgCode` 与 `S` 错配。

### 4.3 `NetRequestLimiter` 双桶原子校验与 Kestrel 原生 `NetClientConnection`

1. **`Twgs.Common/src/Net/NetRequestLimiter.cs` 修正与映射**：
   - 删除 2 个死限流项：`NrlGmDeleteSpmAllScoreAndReplay`（487）、`NrlReplayGetReplayIdArray`（122，全仓无对应消息）；
   - 修正 2 个颠倒 ID：`NrlMeGetMapData` `62 -> 63`、`NrlMeGetMapDataArray` `63 -> 62`；
   - 提供由 `MessageContainer.MsgXxxFieldNumber` 编译期绑定的 `O(1)` `tryGetLimiterByMsgCode(ushort msgCode)`（建议由 `ProtoGenerator` 自动生成）；
   - 审视并适度放宽服务端已做预编码内存缓存的只读查询限流桶。
2. **`NetClientConnection`（`Twgs.MainServer/src/Net/NetClientConnection.cs`，基于原生 `System.Net.WebSockets.WebSocket`）**：
   - 构造直持 `WebSocket`、`connectionId`（`Guid.NewGuid().ToString("N")`）、`ipAddress`（`context.Connection.RemoteIpAddress?.ToString() ?? string.Empty`）。
   - **原子双桶限流（`_limiterLock` 修复 `double[2]` 并发竞态 + 修正 `retryAfterMs` 公式）**：
     ```csharp
     private static (bool Allowed, double NewScore, uint RetryAfterMs) _evaluateBucket(
         NetRequestLimiter limiter,
         double[]?         scoreAndTime,
         double            currentTime
     ) {
         var newScore = scoreAndTime is null
             ? 1d
             : Math.Max(0d, scoreAndTime[0] - (currentTime - scoreAndTime[1]) * limiter.scoreRecoveryPerMs) + 1d;
         if ((newScore == 1d) || (newScore <= limiter.maxScore)) {
             return (true, newScore, 0u);
         }
         // 当 maxScore < 1（如 1/5、1/100）时，下一次允许条件是 newScore <= 1，故 targetScore = Max(1, maxScore)
         var targetScore  = Math.Max(1d, limiter.maxScore);
         var retryAfterMs = (uint)Math.Ceiling((newScore - targetScore) / limiter.scoreRecoveryPerMs);
         return (false, newScore, retryAfterMs);
     }

     public bool checkAndUpdateLimiters(
         NetRequestLimiter  globalLimiter,
         NetRequestLimiter? perMsgLimiter,
         out ServerErrorCode rejectedCode,
         out uint            retryAfterMs
     ) {
         lock (this._limiterLock) {
             var now = Timer.getServerRunTime().TotalMilliseconds;
             var gState = this._limiterDict.GetValueOrDefault(globalLimiter.type);
             var gEval  = _evaluateBucket(globalLimiter, gState, now);
             if (!gEval.Allowed) {
                 rejectedCode = ServerErrorCode.Common_RequestTooFrequent_0001;
                 retryAfterMs = gEval.RetryAfterMs;
                 return false;
             }

             double mNewScore = 0d;
             if (perMsgLimiter is not null) {
                 var mState = this._limiterDict.GetValueOrDefault(perMsgLimiter.type);
                 var mEval  = _evaluateBucket(perMsgLimiter, mState, now);
                 if (!mEval.Allowed) {
                     rejectedCode = ServerErrorCode.Common_RequestTooFrequent_0000;
                     retryAfterMs = mEval.RetryAfterMs;
                     return false; // 绝不白扣全局 NrlAll 额度
                 }
                 mNewScore = mEval.NewScore;
             }

             // 两桶全部通过后再原子 commit
             this._limiterDict[globalLimiter.type] = [gEval.NewScore, now];
             if (perMsgLimiter is not null) {
                 this._limiterDict[perMsgLimiter.type] = [mNewScore, now];
             }
             rejectedCode = default;
             retryAfterMs = 0u;
             return true;
         }
     }
     ```
     - **M1–M8 兼容防双扣**：旧 1 参数 `checkAndUpdateLimiter(NetRequestLimiter limiter)` 顶部加 `if (RpcReplyContext.getCurrent() is { RequestId: > 0 }) { return true; }`（入口已扣过）；`requestId == 0` 仍正常走旧 1 参数桶校验。M9 清理 280 个 `Nmh` 后删除旧重载。
   - **连接级在途回包表 `_pendingReplies`（`O(1)` 断线清理 + 在途上限）**：
     - `ConcurrentDictionary<uint, ushort> _pendingReplies` + `Interlocked` `_pendingReplyCount` + `MaxPendingReplies = 64`（或 `128`）；
     - 暴露 `tryRegisterPendingReply(uint requestId, ushort expectedMsgCode)`（返回 `Success / DuplicateRequestId / TooManyInFlight`）、`tryConsumePendingReply(uint requestId)`、`clearPendingReplies()`。
   - **单线程分片接收循环 `RunReceiveLoopAsync`**：
     - 使用 `ArrayBufferWriter<byte>` + `MaxInboundMessageBytes = 16 * 1024 * 1024` 在单连接循环内原生重组分片（零跨线程竞态）；超限回 `SystemError(0004)` 或 `abort()`；
     - 停服中（`_IsOnStoppingCalled == true`）仅静默丢弃业务帧而不提前关连接；
     - 非 `Binary`（如 `Text`）直接关闭；收到 `Close` 或连接断开时退出循环并调 `onTransportClosed()`。
   - **`BoundedChannel` 单消费者发送泵 + 四态原子 `_closeState`**：
     - 通道类型 `BoundedChannel<(uint RequestId, byte Flags, NetPacket Packet)>`，容量 `512`（或 `1024`），`SingleReader = true, SingleWriter = false`；
     - **`send()` 背压防误杀**：
       ```csharp
       if (Volatile.Read(ref this._closeState) != CloseStateOpen) {
           return; // 已进入排空/关闭态，静默丢弃，绝不误调 abort() 掐断维护通知
       }
       if (!this._sendChannel.Writer.TryWrite((requestId, flags, netPacket))) {
           if (Volatile.Read(ref this._closeState) == CloseStateOpen) {
               this._logger.LogWarning("Send channel full on {ConnectionId}; aborting slow client.", this._connectionId);
               this.abort();
           }
       }
       ```
     - **分层零浪费发送**：
       - `payload.Length <= 65_536`：租用 `ArrayPool<byte>.Shared.Rent(8 + payload.Length)` 写 8B LE 头 + `payload.Span`，单次 `await _webSocket.SendAsync(buffer.AsMemory(0, totalLen), WebSocketMessageType.Binary, endOfMessage: true, ct)`（归还池，零 GC、零 LOH、单系统调用）；
       - `payload.Length > 65_536`：复用固定 `byte[8]` 写头，连续 `await _webSocket.SendAsync(header, Binary, false, ct)` + `await _webSocket.SendAsync(payload, Binary, true, ct)`（Kestrel 原生真零拷贝、零 LOH）。
     - **四态原子状态机**：`Open = 0 / GracefulDraining = 1 / Aborted = 2 / TransportClosed = 3`，配合 `_closeInvoked`（`Interlocked.Exchange`）确保 `CloseOutputAsync` / `Abort` 严格单次调用：
       - `Task closeGracefully()`：CAS `Open -> GracefulDraining`，`TryComplete()` + `clearPendingReplies()`，返回带 `1–2s` 超时的 `_pumpTask`，泵排空后在 `finally` 中唯一调用 `CloseOutputAsync`；
       - `void abort()`：非 `TransportClosed` 时切至 `Aborted`，`TryComplete()` + `clearPendingReplies()` + 取消发送 CTS + 单次 `WebSocket.Abort()`；
       - `void onTransportClosed()`（接收循环退出时调用）：切至 `TransportClosed`，`clearPendingReplies()` + `TryComplete()` + 取消发送 CTS，**不再调用 `CloseOutputAsync`**。

### 4.4 `Program.cs`、`INetService` / `NetService` 停机顺序与匹配规则

1. **`Twgs.MainServer/Twgs.MainServer.csproj`**：移除 `TouchSocket` 与 `TouchSocket.Http` 包引用。
2. **`Twgs.MainServer/src/Program.cs`**：删除手写 `ManualResetEvent` / 锁 / `Console.CancelKeyPress` 退出逻辑，改为 **`await s_silo.RunAsync();`** + `HostOptions.ShutdownTimeout = TimeSpan.FromSeconds(10)`（原生支持 `SIGINT` 与 `SIGTERM`，对齐 `PM2_KILL_TIMEOUT`）。主机注册顺序严格如下（启动正向，停机严格逆序）：
   1. `ConfigureServices`：注册 `ServerConfigurationManager`（`IHostedService`）、`WarValidatorHostedService`、`NetService` 单例（`AddSingleton<NetService>` + `AddSingleton<INetService>`）；
   2. `.UseOrleans(...)`（`SiloHostedService`）；
   3. `.ConfigureWebHostDefaults(...)`：Kestrel 监听 `ServerConfiguration.ServerUrl` 端口 + 可选 `X509CertificateLoader` PFX HTTPS + `UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(25) })` + 中间件处理 `GET /health` 返回 `200` 及 `context.WebSockets.IsWebSocketRequest`（任意路径）转交 `netService.HandleWebSocketAsync(context)`；
   4. `.ConfigureServices(s => s.AddHostedService(sp => sp.GetRequiredService<NetService>()))`：确保停机时 **`NetService.StopAsync()` 第一个执行** → 广播维护通知并排空 WS → Kestrel 关闭 → Orleans Silo 最后停机。
3. **`NetService` 关键参数与 `StopAsync`**：
   - **`_KeepAliveSecs = 30`**（配合前端心跳 RTT 扣减，避免海外链路抖动或后台标签页漂移被误杀）；
   - `OnTimerTick()` 首行加 `if (this._IsOnStoppingCalled) { return; }`；
   - `StopAsync(CancellationToken)`：`this._IsOnStoppingCalled = true` → 退订 tick listener → `broadcast(MsgCommonServerDisconnect)` → `Task.WhenAll(CloseAllConnectionsGracefully()).WaitAsync(TimeSpan.FromSeconds(2), ct)`（超时/取消后补调 `AbortRemainingConnections()`）。
   - `OnStopping()` 仅置 `this._IsOnStoppingCalled = true;`。
4. **匹配打标与显式 `push`**：
   - 保留全部现有 `send` / `broadcast` 签名；新增显式无视 `RequestContext` 的 `push(...)` 与 `pushBroadcast(...)` 重载（恒发 `requestId = 0`, `FrameKind.Push`）。
   - `_sendToConnection(connectionId, msg)` 4 条件原子匹配（全部满足才发 `requestId = ctx.RequestId`, `FrameKind.Response`，否则 `requestId = 0`, `FrameKind.Push`）：
     1. `RpcReplyContext.getCurrent() is { RequestId: > 0 } ctx`；
     2. `ctx.ConnectionId == connectionId`；
     3. `msg.msgCode == ctx.ExpectedMsgCode`（**严禁对 `MsgCommonError` 隐式放行**）；
     4. `connection.tryConsumePendingReply(ctx.RequestId)` 返回 `true`（随即 `RequestContext.Remove(RpcReplyContext.Key)` 减负优化）。
   - **`broadcast` / 批量 `send` 循环外提**：在 `foreach` 外读取一次 `var ctx = RpcReplyContext.getCurrent();`，命中并发送 `ctx.RequestId` 后立即置局部 `ctx = null` 并 `RequestContext.Remove`，避免全服广播重复查 N 次 `AsyncLocal`。

### 4.5 入站守卫与生成版 `NmhPublics.Generated.cs`

`NetService.HandleWebSocketAsync` 接收循环处理每条完整消息的严格顺序：
1. 停服期间（`_IsOnStoppingCalled`）静默 `return`（不提前断连）；
2. 帧长 `< 8` 直接 `return`；小端读取 `requestId`、`msgCode`、`flags`、`reserved`，切片 `cSpan = span[8..]`；
3. 校验 `flags`：若包含未支持的 `Compressed` 位或 `FrameKind` 非法（`M9` 要求 `FrameKind == Request`），回 `SystemError(0004)` 并 `return`；
4. **前置 `requestId > 0` 强校验**（`StrictRequireRequestId == true`，M9 开启）：若 `requestId == 0`，回 `SystemError(0, 0000)` 并 `return`；
5. **原子双桶限流（反序列化之前）**：
   - 若 `requestId > 0`：调用 `connection.checkAndUpdateLimiters(NetRequestLimiter.getLimiterForAll(), NetRequestLimiter.tryGetLimiterByMsgCode(msgCode), out var rejectedCode, out var retryAfterMs)`；拒收时回 **`FrameKind.SystemError` + `MsgCommonError(rejectedCode, retryAfterMs)`（携带 `requestId`）**并 `return`；
   - 若 `requestId == 0`（M1–M8 过渡期）：仅传 `perMsgLimiter: null` 校验全局桶 `NrlAll`（拒收同样回带 `retryAfterMs` 的 `SystemError`），单消息限流落入旧 `Nmh` 返回带业务 key 的 `MsgXxx.S`。
6. **同步调用 `NmhPublics.tryCreateHandler(msgCode, cSpan)`**：直接 `Parser.ParseFrom(cSpan)`（不跨 `await` 捕获 `ReadOnlySpan<byte>`）。未知 `msgCode`/纯推送返回 `null` 或抛 `InvalidProtocolBufferException` 时，在登记 `_pendingReplies` 之前打 `Warning` 并回 `SystemError(requestId, 0004)`；
7. **并发重复 `requestId` 与在途上限守卫**：`connection.tryRegisterPendingReply(requestId, msgCode)`——
   - `DuplicateRequestId`：打 `Warning`，**以 `requestId = 0` 回 `SystemError(0003)`**（严禁回显原 `requestId` 误杀合法在途请求，严禁删已有槽位）；
   - `TooManyInFlight`：打 `Warning`，回 `SystemError(requestId, 0005)`。
8. **异步托管执行 `handleWithGuardAsync`**：在 async 方法内 `RequestContext.Set(...)`（`finally` 中 `Remove`）；`catch` 记 `Error` 并在 `tryConsumePendingReply` 成功后回 `SystemError(requestId, 0001)`；`finally` 若仍未销账记 `Error` 并回 `SystemError(requestId, 0002)`。

`NmhPublics.Generated.cs` 双签名模板（`ProtoGenerator` 自动生成）：
```csharp
public static partial class NmhPublics {
    public static Func<INetService, IClusterClient, string, uint, Task>? tryCreateHandler(
        ushort             msgCode,
        ReadOnlySpan<byte> cBytes
    ) => msgCode switch {
        MessageContainer.MsgAtCreateTourneyFieldNumber =>
            Parse(MessageContainer.MsgAtCreateTourneyFieldNumber, NetMessage.Types.MsgAtCreateTourney.Types.C.Parser, cBytes, static (c, ns, cc, id) => c.handle(ns, cc, id)),
        // ... 全部 280 条分支 ...
        _ => null,
    };

    // 存量 Task handler -> 走 RequestContext 零修改；未来新接口 Task<TRes> -> 由 Dispatch<TRes> 显式销账回包
    private static async Task Dispatch<TRes>(ushort msgCode, uint requestId, Task<TRes> task, INetService netService, string connectionId)
        where TRes : class, IMessage<TRes> {
        var reply = await task;
        if ((reply is null) || (netService.getConnection(connectionId) is not { } conn)) {
            return;
        }
        if (requestId == 0) {
            conn.send(0u, FrameFlags.Push, new NetPacket(msgCode, reply.encode()));
        } else if (conn.tryConsumePendingReply(requestId)) {
            conn.send(requestId, FrameFlags.Response, new NetPacket(msgCode, reply.encode()));
        }
    }
}
```
> **后续演进红利**：全仓 273/280 个 `Nmh` 还在重复做 `getUserId` 鉴权（仅 7 个公开接口例外：`NmhCommonHeartbeat`、`NmhCommonLatestConfigVersion`、`NmhUserLogin`、`NmhUserRegister`、`NmhUserRequestPasswordVerificationCode`、`NmhUserResetPasswordWithEmail`、`NmhUserSilentLogin`）。M9 后可按同一模式收口到 `NmhPublics.Generated.cs`，新接口（`Dispatch<TRes>`）只需编写核心业务并返回 `Task<MsgXxx.Types.S>`。

### 4.6 后端精准改动清单（4 处隔离 + 6 处既有 Bug + 20 处缓存保留）

1. **4 处同消息重入隔离点（M1）**：
   - `Twgs.Grains.Common/src/Wars/GrainMpwWar.cs`：`checkAndHandleAutoActionRecursively()`（L1157）加 `using (RpcReplyContext.Suppress())`。
   - `Twgs.Grains.Common/src/Rooms/GrainMcrRoom.cs`（L977）、`GrainCcrRoom.cs`（L978）、`GrainMfrRoom.cs`：`_deleteRoom()` 内发送 `Msg*GetRoomStaticInfo` 改为 `this._netService.push(...)`。
   - *已核查排除*：`GrainAtrRoom._deleteRoom`、`GrainMmrRoom._deleteRoom`、`GrainMrrRoom._deleteRoom` 均不发包。
2. **6 处既有后端 Bug 修复（M1）**：
   1. **`NmhUserGetPublicInfoArray` 直返数组**：`IGrainUser` 新增 `Task<byte[]?> getEncodedUserPublicInfo()`（抽 `_generateUserPublicInfo()` 或在全部 14 处 `_encodedMsgUserGetPublicInfo = null` 同步置空），并发拉取填入 `UserPublicInfoArray` 单次返回。
   2. **`GrainChatMapReview.exeChatAddMessage`（L64–L79）**：评图委员发言时将给发起者的 `send` 提到同步路径，异步广播循环排除 `requesterUserId`（防必发 `0002`）。
   3. **`NmhGmUpdateReplayInfo`（L53–L64）**：置 `isGenerating = true` 后立即回单次 ACK，后台任务执行循环并用 `try/finally` 重置标记。
   4. **`GrainMpwWar.exeMpwExecuteWarOperation`（L843–L853）+ `Executor.sendResponseForError`（L168–L181）**：移除重复错误包发送，并补设 `responseData.WarId = war.getWarId()`。
   5. **`NmhAtSetBootTimer.cs:64`**：将误写的 `response.MsgAtSetName` 改为 `response.MsgAtSetBootTimer`。
   6. **`Grain{Mcr,Ccr,Mfr}Room.exeGetRoomPlayerInfo` 失效房间双包冲突**：固定改为**单包成功响应 `ErrorCode = 0, RoomId = roomId, RoomPlayerInfo = null`**（[McrRoomInfoPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiCustomRoom/view/McrRoomInfoPanel.ts#L375-L384) 及 `Ccr`/`Mfr` 依赖此成功消息自动关窗，严禁改发非 0 `ErrorCode`）。
   - *同步填充摘要标志位*：`Twgs.Common/src/ProtoHelpers/PhMapNormalMapBriefData.cs` `create()` 遍历 `templateWarRuleArray` 显式写入 `hasMrwFogRule` 与 `hasMrwNonFogRule`（`true` 或 `false`，不为未设置）。
3. **保留的 13 个 Grain / 20 处预编码 `NetPacket` 缓存（零改动原样保留，自动升级为裸 `S` 缓存）**：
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

### 5.1 `Logger`、`WebsocketConnection`、`Retry`、`Manager` 与静态 Promise 防护

1. **`src/Logger.ts` & `src/networks/WebsocketConnection.ts`**（移除 `MessageContainer` 导入）：
   - `Logger` 新增 `checkIsLogEnabled(): boolean`。
   - `sendFrame(requestId, msgCode, flags, payload)` 分配 `new Uint8Array(8 + payload.byteLength)`，小端写 `requestId`（0）、`msgCode`（4）、`flags`（6）、`reserved = 0`（7），拷贝 `payload` 到 offset `8` 发送。
   - 收包校验 `byteLength >= 8`，读 `requestId`、`msgCode`、`flags`；检查 `flags` 不含未支持的 `Compressed` 位（否则 `Logger.warn` 丢弃）；`requestId !== 0 && shouldDecodeRequestId && !shouldDecodeRequestId(requestId)` 时**零解码丢弃**；用 **`try/catch` 包裹 `Networks_NetProtocolMap.decodeResponsePayload(msgCode, rawBytes.subarray(8))`**（防畸形帧打到 `window.onerror`）；仅在 `Logger.checkIsLogEnabled()` 时调 `decoded.sData.toJson()`（移除旧 `rawBytes.byteLength + 4`）。
2. **`src/networks/Retry.ts`（`Networks_Retry`，导出于 `Networks_Manager` 之后）**：
   - `createConcurrencyLimiter(maxConcurrent)` + `backgroundRequestLimiter`（默认 `16`）；**`limiter` 仅包裹单次 `Networks_Manager.request()` 尝试**（`withRetry` 在外层），退避睡眠期间立即释放槽位防队头阻塞；心跳与交互写命令绕过。
   - `abortableSleep(delayMs, signal)`、`withRetry`（默认 `maxRetryCount = 5`、`baseDelayMs = 1_000`、`max = 8_000`）、`requestWithRetry`（非末次尝试自动传 `suppressErrorToast: true`）。
   - `defaultShouldRetry` 重试 `Common_RequestTooFrequent_0000`、`Common_RequestTooFrequent_0001` 与 `NetService_OnWebSocketReceived_0005`（**不对 15s `timeout` 默认 5 连重试**）。
   - `defaultGetRetryDelayMs` 优先采纳 `error.response.getRetryAfterMs()`（裁剪至 `[100, 10_000] ms` 加 `±10%` 抖动），否则指数退避 + 抖动。
3. **`src/networks/Manager.ts`**（移除 `MessageContainer` 与 `MsgMpwCommonHandleBoot` 导入）：
   - `NetworkRequestError`（`kind: "server_error" | "not_connected" | "disconnected" | "timeout" | "aborted"`、`msgName`、`requestId`、`errorCode?`、`response?`）。
   - `request<K>(msgName, payload, options?)`（默认超时 `15_000 ms`，支持 `AbortSignal` 与 `suppressErrorToast`）：调用 `encodeRequestPayload` 以 `FrameKind.Request` 发帧。
   - `onPush<K>(msgName, callback)`：仅订阅 `FrameKind.Push`（返回退订函数）。
   - `dispatchDecoded(decoded, requestId, frameKind)`：
     - `frameKind === Response | SystemError`（或 `requestId !== 0`）：取出并删除 `_pendingRequests.get(requestId)`，未命中直接丢弃；`frameKind === SystemError`、`decoded.msgName !== entry.msgName` 或 `_getResponseErrorCode(decoded.sData)`（调用 `getErrorCode()`，禁 `toJson()`）非 `0` 时按 Toast 策略提示并 `reject(NetworkRequestError("server_error", ...))`，否则 `resolve(decoded.sData)`，**绝不转发 Push**。
     - `frameKind === Push`（`requestId === 0`）：分发给 `onPush` / `addListeners`。
   - Toast 策略：`server_error` 自动弹（`MsgMpwCommonHandleBoot` 与 `Common_RequestTooFrequent_0001` 豁免；`0000`/`0005` 重试非末次自动抑制）；`not_connected` 弹 A0014；`timeout`/`aborted`/`disconnected` 不弹。
   - 断线/销毁连接立即 fail-fast reject 全部 `_pendingRequests` 为 `"disconnected"`。
   - M1–M8 保留 `@deprecated send(containerJson: LegacySendContainerJson)`（基于 `NetRequestMap` 推导，以 `requestId = 0, FrameKind.Push` 发帧），M9 删除 `send()` 与 `getMessageName()`。
4. **静态 Promise 防护与 `AppCore.ts` 兜底**：
   - **`eslint.config.ts`**：为 `src/**/*.ts`（排除 `src/proto/schema/**`）启用带类型检查的 `@typescript-eslint/no-floating-promises`，在编译/CI 期拦截漏 `.catch()` 导致的 UI 卡死。
   - **[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L413-L440) `unhandledrejection`**：遇到 `NetworkRequestError` 时绝不调 `_showErrorText()`（不弹崩溃窗、不私聊管理员）；开发态（`import.meta.env?.DEV`）输出醒目 `console.error`，生产态记 `Logger.warn`；`_showErrorText()` 私聊上报传 `{ suppressErrorToast: true }` 且静默 `.catch(() => {})`（无网络跳过）。

### 5.2 必须保留 Push 监听的消息分类清单

| 类别 | 消息列表 |
| :--- | :--- |
| **10 个纯推送（无 `C`）** | `MsgCommonError`、`MsgCommonServerDisconnect`、`MsgMpwCommonBroadcastGameStart`、`MsgMrrDeleteRoomByServer`、`MsgMmrDeleteRoomByServer`、`MsgAtrDeleteRoomByServer`、`MsgMailGetAllMailArray`、`MsgMailGetMail`、`MsgCampaignGetScore`、`MsgRlwLevelClearValidated` |
| **登录附带推送（`GrainUser`）** | `MsgMailGetAllMailArray`、`MsgMrrGetMaxConcurrentCount`、`MsgMrrGetBannedNormalMapIdArray`、`MsgMrrGetBootTimerDaysRange`、`MsgMmrGetMaxConcurrentCount`、`MsgMmrGetBannedNormalMapIdArray`、`MsgMmrGetBootTimerDaysRange`、`MsgBroadcastGetAllMessageIdArray`、`MsgMmGetReviewingMaps` |
| **多端/多标签页状态同步** | `MsgUserCompleteAccount`、`MsgUserSetNickname`、`MsgUserSetDiscordInfo`、`MsgUserSetSettings`、`MsgUserSetRelation`、`MsgUserSetAvatarId`、`MsgUserSetMapEditorAutoSaveTime`、`MsgUserSetCoBgmSettings`、`MsgUserSetSceneBgmSettings`、`MsgUserSetShowMedalIdArray`、`MsgUserModifyFavoriteReplayIdArray`、`MsgUserRequestEmailVerificationCode`、`MsgUserVerifyEmail`、`MsgUserSetMapRating`、`MsgUserGetPublicInfo`、`MsgUserGetBriefInfo`、`MsgGmSetUserPrivilege`、`MsgUserLogout`、`MsgMailDeleteMail`、`MsgMailSetIsNew`、`MsgReplaySetSelfRating`、`MsgCampaignValidateWar`、`MsgAtRegister`、`Msg{Mrr,Mmr}SetMaxConcurrentCount`、`Msg{Mrr,Mmr}SetBannedNormalMapIdArray`、`Msg{Mrr,Mmr}SetBootTimerDaysRange` |
| **聊天/广播/公共目录/管理** | `MsgChatAddMessage`、`MsgChatDeleteMessage`、`MsgChatUpdateReadProgress`、`MsgBroadcastGetAllMessageIdArray`、`MsgMapGetMapTag`、`MsgNormalMapGetBriefDataVersion`、`MsgReplayGetInfoVersion`、`MsgCmGetDesigningCampaignIdArray`、`MsgRmGetDesigningCampaignIdArray`、`MsgAtGetPhaseInfo`、`MsgAtGetTourneyInfo`、`MsgAtGetGlobalSettings`、`MsgAtGetFullBracketInfo`、`MsgAtGetFullMapInfo`、`MsgAtGetUserArray`、`MsgAtGetRegistrationInfo` |
| **房间与战局/时间戳同步** | `Msg{Mcr,Mfr,Ccr}GetJoinedRoomIdArray`、`Msg{Mcr,Mfr,Ccr}GetRoomStaticInfo`、`Msg{Mcr,Mfr,Ccr}GetRoomPlayerInfo`、`Msg{Mcr,Mfr,Ccr}ExitRoom`、`Msg{Mcr,Mfr,Ccr}DeleteRoom`、`Msg{Mrr,Mmr,Atr}GetJoinedRoomIdArray`、`Msg{Mrr,Mmr,Atr}GetRoomPublicInfo`、`Msg{Mrr,Mmr,Atr}SetBannedCoIdArray`、`Msg{Mrr,Mmr,Atr}SetSelfSettings` 及 6 类房间其余状态/玩家变更与删除通知；`MsgMpwExecuteWarOperation`、`MsgMpwCommonMarkGrid`、`MsgMpwCommonSetGridMarkList`、`MsgMpwCommonSetHiddenGridMarkTypeIdList`、`MsgMpwCommonGetWarTimestamp`、`MsgMpwWatchGetIncomingInfo`、`MsgMpwWatchGetOutgoingInfo`、`MsgMeGetMapDataTimestamp`、`MsgCampaignGetMapTimestamp`、`MsgRlwGetMapTimestamp` |

> **非 Push 核查说明**：以下 5 条消息服务端均为纯 1:1 回复，无需 Push 监听：`MsgMmReviewMap`、`MsgNormalMapGetAllEnabledBriefDataVersions`、`MsgReplayGetAllInfoVersions`、`MsgCampaignGetAllMapTimestampArray`、`MsgRlwGetAllMapTimestampArray`。凡兼具 RPC 与 Push 的消息，一律在 `*Model` / `*Provider` 抽取共享纯函数 `applyMsgXxx(data)`。

### 5.3 统一 `createReadResource`、`Networks_RpcReadResource` 与微批聚合

1. **统一内核 `src/auxiliaryTypes/ReadResource.ts`**（零 `Networks_Manager` / `Utils_ServerErrorCode` / `Notifications_Dispatcher` 依赖；M1–M8 暂保留互斥旧 `{ accessor }` 分支，M9 删除并退役 `CachedDataAccessor.ts`）：
   - 单一内核 `createReadResource`（接收可选 `local?: LayeredLocalOptions`、`maxEntries?: number`）；`createMemoryReadResource` / `createLayeredReadResource` 退化为薄包装。
   - 统一不变量：唯一快照表、代际 + `_clearEpoch` ABA 防护（覆盖 HTTP `GameConfigResource`）、每 key 唯一 `AbortController`、强类型 `KeyType` 直传（消除 `_parseCampaignMapKey`/`_parseLevelMapKey` 与 `_keyByCacheKey`）、`normalizeData -> 快照写入 + hub.notify -> afterCommit FIFO 队列 -> local?.writeLocal` 单一提交链。
   - **对外接口增强**：
     - `readonly getCacheKey: (key: KeyType) => CacheKey`：适配 React `useSyncExternalStore` 复合对象 key 稳定性；
     - `readonly load: (key, forceOrOptions?: boolean | { readonly force?: "coalesce" | "restart" }) => Promise<Undefinable<DataType>>`：失败/取消返回 `null`（兼容旧代码）；`true`/`"coalesce"` 跳过新鲜缓存但复用同阶段在途请求，`"restart"` 立即 abort 旧请求并重发；
     - **`readonly loadOrThrow: (key, forceOrOptions?) => Promise<Undefinable<DataType>>`**：底层与 `load` 共享同一管线，但在网络/超时/限流失败时直接抛出原错误，让调用方与未来 React 能区分「业务不存在 `null`」与「请求失败」；
     - **可选 `maxEntries?: number`（`Map` LRU 驱逐）**：仅驱逐无活跃订阅者且非 in-flight 条目，防止 `"public"` 大体量资源（如 `RawDataResource`、录像数据）在 React SPA 长会话下内存无限增长；
     - **断线/取消回滚**：捕获 `NetworkRequestError` 且 `kind === "disconnected" | "aborted"`（或 `signal.aborted`）时，统一回滚（保留旧 `ready` 数据或回退 `idle`），**绝不污染快照为 `status: "error"`**。
   - `ctx.afterCommit(fn)`：仅在校验 `_isPipelineCurrent` 通过并写入快照后同步执行；被中止/登出/Push 覆盖时自动丢弃。
2. **外置声明式 `src/networks/RpcReadResource.ts`**（`Networks_RpcReadResource`，位于 `Notifications_Dispatcher` 与 `Networks_Retry` 之后）：
   - `createMemory` / `createLayered` 统一封装：单次尝试级 `backgroundRequestLimiter` + `requestWithRetry(..., { signal, suppressErrorToast: true })` + 可选 `@deprecated legacyEvent`（通过 `afterCommit` 派发，满足 143 处旧 Egret `Msg*Get*` 监听与 31 个读取完整 `Msg*.S` 的回调）。
   - **微批聚合 `createBatchLoader`（DataLoader 模式）**：针对高频 N+1 查询，收集同一 microtask / `0–16ms` 窗口内并发的单条 `load(id)`，聚合成 1 次服务端 `*Array` RPC 并按 key 拆包分发（同时写入单条快照与各自 Promise，错误按项/整批透传）。**M2 优先接入 `Users_Model.UserPublicInfoResource`（绑定 M1 直返数组的 `MsgUserGetPublicInfoArray`）**，后续按需复用到 `NormalMapBriefData`、`ReplayInfo` 等具备 `*Array` 接口的资源。
3. **7 处空 Barrier 拆除与生命周期计数演进**（`tests/domain-read-models-lifecycle.test.mjs`）：
   - **M2** 拆 `NormalMapModel._briefDataArrayAccessor`；**M6** 拆 `RwModel._replayInfoArrayAccessor`；**M7** 拆 `SpmModel._dataArrayAccessor`、`MeModel._dataArrayAccessor`、`Campaigns_Mains_Provider._campaignMapRawDataArrayAccessor`；**M8** 拆 `RogueLike_Mains_Provider._levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`。
   - 计数演进：`BARRIER_MANIFEST` `7 -> M2:6 -> M6:5 -> M7:2 -> M8/M9:0`；`entries.length` `90 -> 89 -> 88 -> 85 -> 83`；`publicCount` `62 -> 61 -> 60 -> 59 -> 58`；`userCount` `28 -> M7:26 -> M8/M9:25`；`CachedDataAccessor` `86 -> 85 -> 84 -> 81 -> 79 -> M9` 退役后验 `ReadResource` = `79`。

### 5.4 纯净核心层与 `internalLegacy.ts` 薄壳隔离（123 个旧面板零改动）

严格单向依赖：**`React / Egret -> *Model / *Provider`（或无状态纯透传直调）`-> Networks_Manager.request` / `Networks_Retry`**。核心层 `*Model` / `*Provider` **严禁**在写命令里调用 `Notifications_Dispatcher.dispatch("Msg*")`（仅 `init()` 的 `onPush` 保留广播）；旧 Egret 写通知统一收口在 `internalLegacy.ts` 的两个 helper 中：

```ts
// ── 1. 核心层 src/users/Model.ts（src/internal.ts）：零旧 Egret 写通知！──
export async function login(
    account: string, rawPassword: string, isAutoRelogin: boolean, options?: Networks_Manager.RequestOptions,
): Promise<Networks_NetProtocolMap.NetResponseMap["MsgUserLogin"]> {
    const data = await Networks_Manager.request("MsgUserLogin", {
        account, password : Helpers_Sha1Generator.b64_sha1(rawPassword), isAutoRelogin,
    }, options);
    applyMsgUserLogin(data);
    return data; // 不调 Notifications_Dispatcher.dispatch！
}

// 含客户端预处理（SHA-1 / Gzip / innerWar 序列化）的命令即使无状态变更也 MUST 留在 internal.ts！
export async function register(
    account: string, rawPassword: string, nickname: string, options?: Networks_Manager.RequestOptions,
): Promise<Networks_NetProtocolMap.NetResponseMap["MsgUserRegister"]> {
    return Networks_Manager.request("MsgUserRegister", {
        account, password : Helpers_Sha1Generator.b64_sha1(rawPassword), nickname,
    }, options);
}

// ── 2. 旧 Egret 通用 bridge（internalLegacy.ts）：退场 Egret 时随薄壳整批删除 ──
function _dispatchLegacyFailed(error: unknown, onFailedType?: keyof Notifications_Mapping.Mapping): void {
    if ((onFailedType != null) && (error instanceof Networks_Manager.NetworkRequestError) && (error.kind === "server_error") && (error.response != null)) {
        Notifications_Dispatcher.dispatch(onFailedType, { msg : error.response } as never);
    }
}

export function legacyModelCommand<T>(
    promise       : Promise<T>,
    onSuccessType?: keyof Notifications_Mapping.Mapping,
    onFailedType? : keyof Notifications_Mapping.Mapping,
): void {
    void promise.then(
        (res) => {
            if (onSuccessType != null) {
                Notifications_Dispatcher.dispatch(onSuccessType, { msg : res } as never);
            }
        },
        (error) => _dispatchLegacyFailed(error, onFailedType),
    );
}

export function legacyRpcCommand<K extends keyof Networks_NetProtocolMap.NetRequestMap>(
    msgName       : K,
    payload       : Networks_NetProtocolMap.NetRequestMap[K],
    onSuccessType?: keyof Notifications_Mapping.Mapping,
    onFailedType? : keyof Notifications_Mapping.Mapping,
): void {
    legacyModelCommand(Networks_Manager.request(msgName, payload), onSuccessType, onFailedType);
}

// ── 3. @deprecated 薄壳 src/users/Proxy.ts（迁入 src/internalLegacy.ts；123 个旧面板零改动）──
export function reqLogin(account: string, rawPassword: string, isAutoRelogin: boolean): void {
    legacyModelCommand(Users_Model.login(account, rawPassword, isAutoRelogin), "MsgUserLogin");
}
export function reqUserRegister(account: string, rawPassword: string, nickname: string): void {
    legacyModelCommand(Users_Model.register(account, rawPassword, nickname), "MsgUserRegister");
}
export function reqSetDiscordInfo(discordInfo: UserDiscordInfoJson): void {
    legacyModelCommand(Users_Model.setDiscordInfo(discordInfo), "MsgUserSetDiscordInfo", "MsgUserSetDiscordInfoFailed");
}
// 查询类 MUST 调 Resource.load(key, true) 写回 Model（严禁直接 request(...).catch() 丢弃结果！）
export function reqUserGetPublicInfo(userId: number): void {
    void Users_Model.UserPublicInfoResource.load(userId, true);
}
// ~79 个“零状态变更 + 零预处理”纯 1:1 透传写命令直接调 legacyRpcCommand（未来 React 直调 Networks_Manager.request）
export function reqUserGetUsersByNickname(nickname: string, isFollowing: boolean | null): void {
    legacyRpcCommand("MsgUserGetUsersByNickname", { nickname, isFollowing }, "MsgUserGetUsersByNickname");
}
```
> 含 SHA-1 密码哈希的 3 个命令（`register`/`setPassword`/`resetPasswordWithEmail`）、`Helpers_Gzip` 压缩命令及 `innerWar/outerWar` 序列化命令必须留在 `src/internal.ts`；其余约 **79** 个纯透传写命令用 `legacyRpcCommand`。

### 5.5 27 个既有网络 `*Proxy.ts` / `*Gateway.ts` 退场处置清单

> 非网络本地单人网关 `src/singlePlayerWars/LocalGateway.ts` 继续留在 `src/internal.ts`。其余 27 个网络旧壳：2 个零旧 UI 调用在 M2 直接删除，25 个迁入 `src/internalLegacy.ts` 退化为 `@deprecated` 薄壳（`tests/internal-modules.test.mjs` 静态禁止核心/React 引用）。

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
| **保留（旧面板）** | `MsgUserSetDiscordInfoFailed` | M2 | `UserSetDiscordInfoPanel.ts` |
| **保留（旧面板）** | `MsgUserRequestEmailVerificationCodeFailed` | M2 | `UserSetEmailPanel.ts` |
| **保留（旧面板）** | `MsgUserRequestPasswordVerificationCodeFailed` | M2 | `UserSetPasswordWithEmailPanel.ts` |
| **保留（旧面板）** | `MsgCampaignCreateWarFailed` | M7 | `CampaignCreateQuickSettingsPanel.ts` |
| **保留（旧面板）** | `MsgRlwStartLevelFailed` | M8 | `RlwCampPanel.ts` |
| **保留（纯推送）** | `MsgRlwLevelClearValidatedFailed` | M8 | 无 `C` 的后台验算推送，`RogueLike_Mains_Provider` 监听 |
| **删除** | `MsgUserLoginFailed`、`MsgUserSilentLoginFailed` | M2 | 改由 `AppCore` `try/catch` |
| **删除** | `MsgUserSetNicknameFailed`、`MsgUserSetAvatarIdFailed`、`MsgUserSetMapEditorAutoSaveTimeFailed` | M2 | 无人监听 |
| **删除** | `MsgMcrCreateRoomFailed` | M4 | 无人监听 |
| **删除** | `MsgMcrGetRoomStaticInfoFailed`、`MsgMcrGetRoomPlayerInfoFailed` | M4 | 改由 `ReadResource` Promise reject |
| **删除** | `MsgMpwCommonContinueWarFailed`、`MsgMpwGetHalfwayReplayDataFailed`、`MsgMpwCommonGetUnitStatisticsFailed` | M6 | 无人监听 / Promise reject |
| **删除** | `MsgRlwStartRunFailed`、`MsgRlwConfirmLevelClearFailed` | M8 | 无人监听 |
| **删除** | `MsgRlwSaveWarFailed` | M8 | `SpwTopPanel.ts:326` / `SpwWarMenuPanel.ts:175` 迁 `Provider` 并保留 `clearPendingSaveWarPayload()` 与 `A1036` 弹窗恢复 |
| **删除** | `MsgRlwSubmitLevelClearFailed` | M8 | `AutoWarOpManager.ts:175` 迁 `Provider` 并保留 `closeBlock()` / `_isAwaitingValidation = false` 与 `A1036` 弹窗恢复 |

> 删除每条 `Msg*Failed` 时同步移除 `src/notifications/Mapping.ts` 中对应类型映射。

---

## 6. 里程碑拆分与执行计划（M1–M9）

### 6.1 里程碑总览

| 里程碑 | 主题 | 后端改动 | 前端 `send` | `ReadResource`（升级 / 删 Barrier） | 旧壳（删 / 迁） |
| :---: | :--- | :--- | :---: | :---: | :---: |
| **M1** | 协议 8B 帧头 + Proto/生成三产物 + 全后端闭环（Kestrel + 入口双桶限流）+ 前端核心底座 | 一次性闭环（仅留 M9 开关） | 0 | 0 | 0 |
| **M2 ⭐** | 样板域：`Users`（含微批）+ `NormalMap`/`Mm` + `Misc`（串行 RTT 心跳）**【评审停靠点】** | 无 | 54 | 12 / 删 1 | 2 / 3 |
| **M3** | 基础域：`Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GM` | 无 | 26 | 5 / 0 | 0 / 6 |
| **M4** | 房间域：`Mcr` + `Mfr` + `Ccr` | 无 | 45 | 12 / 0 | 0 / 3 |
| **M5** | 排位/匹配/锦标赛域：`Mrr` + `Mmr` + `At` + `Atr` | 无 | 42 | 13 / 0 | 0 / 4 |
| **M6** | 战局/观战/录像域：`Mpw` + `Ww` + `Replay` | 无 | 30 | 15 / 删 1 | 0 / 3 |
| **M7** | 单人/编辑/战役域：`Spm` + `Me` + `Campaign` + `Cm` | 无 | 44 | 14 / 删 3 | 0 / 4 |
| **M8** | RogueLike 域：`RogueLike` + `Rm` | 无 | 38 | 8 / 删 2 | 0 / 2 |
| **M9** | 最终收口：开 `StrictRequireRequestId`、清 280 处旧限流、删 `send()`、退役 `CachedDataAccessor` | 1 开关 + 删冗余限流 | 0 | 0 | 0 |
| **合计** | **全仓覆盖** | **M1 闭环 + M9 收口** | **279 + 删 1 = 280** | **79 + 删 7 = 原 86** | **2 + 25 = 27** |

### 6.2 逐里程碑施工卡片

#### M1 · 全后端闭环 + Proto/代码生成 + 错误码 + 前端核心底座
- **范围（按第 3–5 节实施，不迁具体业务域）**：
  - `TinyWarsExternals`：先执行 3.2 的 `oneof` 前置验证；完成 `CommonProto.proto` 五处改动、`ProtoGenerator/index.ts`（跳过死外壳 + `NetProtocolMap.ts` + `NetPacket.Generated.cs` + `NmhPublics.Generated.cs` + 限流映射表）、重编 `index.js` 并跑 `publish.bat`；完成 3.3 错误码 `0000–0005` 并跑 `publish.bat`。
  - `TinyWarsGameServerCs`：移除 `Twgs.MainServer.csproj` 的外部 WebSocket 包；完成 `RpcReplyContext.cs`、`FireAndForget` / `RegisterSafeGrainTimer`（4.1）、`NetPacket.cs`（4.2）、`NetRequestLimiter.cs`（4.3，删 487/122、修 62/63、加映射表、放宽缓存桶）、Kestrel 原生 `NetClientConnection.cs`（4.3，原子双桶 + 修正 `retryAfterMs` + 1 参数防双扣 + `BoundedChannel` 分层发送 + 四态关闭）、`Program.cs` 与 `NetService.cs`（4.4–4.5，`_KeepAliveSecs = 30`、`RunAsync()`、逆序停机、入口守卫、`StrictRequireRequestId = false`）；完成 4.6 的 4 处隔离、6 处 Bug 修复及 `PhMapNormalMapBriefData` 标志位填充。
  - `TinyWarsClientInVite`：清理 `UserGameManagementPanel._btnDeleteAllSpmRank` 与 `GmProxy` 487 项及 `Mapping.ts`；实现 `Logger.checkIsLogEnabled()`、`WebsocketConnection.ts`（8B 头 + `try/catch` 解码）、`Retry.ts`、`Manager.ts`（8B 头 + `onPush` + `@deprecated send`）、`AppCore.ts`（`unhandledrejection` 豁免与 dev 报错）、`eslint.config.ts`（`no-floating-promises`）、`ReadResource.ts`（统一内核 + `loadOrThrow` + `maxEntries` + `afterCommit` + 断线回滚，暂留旧 `{ accessor }` 分支）、`RpcReadResource.ts`（含 `createBatchLoader`）、`internalLegacy.ts`（`legacyModelCommand` / `legacyRpcCommand`）；更新 `src/internal.ts` 导出顺序与 `AGENTS.md` 禁手改清单。
- **验收**：
  - 人工核查两份 `publish.bat` 全量日志与生成文件 diff（确认前端 293 死外壳已清理）。
  - 服务端 `dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet` 通过；临时外部 .NET 单测覆盖：`FromContainer` 空/`S == null` 抛 `InvalidOperationException`、原子双桶不白扣 `NrlAll`、`maxScore < 1` `retryAfterMs` 计算、`checkAndUpdateLimiter` `requestId > 0` 防双扣、Kestrel 原生接收分片重组与超限、`<=64KB`/`>64KB` 分层发送与停服排空态 `send()` 不误 `abort()`、逆序停机与 `GET /health`、重复 `requestId` 回 `requestId = 0` `SystemError(0003)`、未知/畸形包前置 `0004`、`RequestContext` 跨 Grain 与 `broadcast` 外提、4 处隔离、`exeGetRoomPlayerInfo` 失效房间单包 `ErrorCode = 0, RoomPlayerInfo = null`。
  - 客户端 `npm run check`、`npx eslint src`（验证 `no-floating-promises` 生效）；适配全部 3 个直接加载 `MessageContainer.ts` 的测试文件（`tests/infra-batch1.test.mjs`、`tests/network-lang-store.test.mjs`、**`tests/notifications-dispatcher.test.mjs` L705**），跑通 `tests/notifications-dispatcher.test.mjs`、`tests/cached-data-accessor.test.mjs`、`tests/read-resource.test.mjs`、`tests/app-core-bootstrap.test.mjs`。

#### M2 · ⭐ 样板评审停靠点（纯前端）：`Users` + `NormalMap`/`Mm` + `Misc`
- 删除 `TimerProxy.ts`、`gameConfigs/Gateway.ts`；先迁 `AppCore.ts`、`MapPreviewActions.ts`，再将 `Users_Proxy`、`NormalMapProxy`、`CommonProxy` 迁入 `internalLegacy.ts`（`legacyModelCommand` / `legacyRpcCommand`；3 个 SHA-1 密码命令留 `Users_Model`）。
- 12 处 `ReadResource` 接入 `Networks_RpcReadResource`（HTTP `GameConfigResource` 直走 `createLayeredReadResource`）；**`Users_Model.UserPublicInfoResource` 接入 `createBatchLoader`（绑定 `MsgUserGetPublicInfoArray`）**；`AtSetInitialBracketsPanel.ts` 适配直返数组。
- `NormalMapModel` 拆 `_briefDataArrayAccessor`；`isLocalFresh` 与 `updateOnMsgNormalMapGetAllEnabledBriefDataVersions` 校验 `(getHasMrwFogRule() != null) && (getHasMrwNonFogRule() != null)` 回填老 IDB，`getNormalMapIdArrayForRankedMatch` 优先读摘要标志位（0 次 `RawData` 拉取）。
- `TimerModel.ts` 删除旧 `_isHeartbeatAnswered` / `setInterval`，改单连接 `AbortController` + 串行 `abortableSleep` 循环，记录 RTT 并按 `Math.max(1_000, HEARTBEAT_INTERVAL_MS - rttMs)` 等待；`catch` **仅**在 `!signal.aborted && error.kind === "timeout"` 且 `checkCanAutoReconnect()` 时调 `Networks_Manager.init()`。
- `AppCore.ts` 登录/静默登录/重连改 `async`/`await`（`silentLogin` 保留 5 错误码清 token 后 rethrow）；删除 5 个死 `Msg*Failed`，保留 3 个。
- 更新 `tests/domain-read-models-lifecycle.test.mjs`（注入 mock 连接，Barrier `7->6`、entries `90->89`、public `62->61`、accessors `86->85`）、`tests/auth-user-store.test.mjs`、`tests/domain-read-models-m3.test.mjs`、`tests/app-core-bootstrap.test.mjs`。
- **验证与停靠**：`npm run check` + 上述测试 + 联调（登录 9 推、双开同步、心跳超时重连、微批聚合合并单包、0 `RawData` 风暴）；**停下待用户验收样板后推进 M3–M8**。

#### M3 · 纯前端基础域：`Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GM`
- 迁移 6 域与 5 个 `ReadResource`，Push 迁各 `init()`（`MsgGmSetUserPrivilege` 迁 `Users_Model.init()`）；6 旧壳迁入 `internalLegacy.ts`。
- 更新 `tests/broadcast-changelog-store.test.mjs`、`tests/domain-read-models-m5.test.mjs`；验证 `npm run check` + `internal-modules` + `chat-store` + `mail-store` + `broadcast-changelog-store` + `domain-read-models-*`。

#### M4 · 纯前端房间域：`Mcr` + `Mfr` + `Ccr`
- 迁移 3 域与 12 个 `ReadResource`，抽取共享 `applyMsg*`，3 旧壳迁入 `internalLegacy.ts`；删 3 个死 `MsgMcr*Failed`；更新 `tests/domain-read-models-m4.test.mjs`。
- 验证 `npm run check` + `internal-modules` + `domain-read-models-*`。

#### M5 · 纯前端排位/匹配/锦标赛域：`Mrr` + `Mmr` + `At` + `Atr`
- 迁移 4 域与 13 个 `ReadResource`，4 旧壳迁入 `internalLegacy.ts`；更新 `tests/domain-read-models-m4.test.mjs`。
- 验证 `npm run check` + `internal-modules` + `domain-read-models-*`。

#### M6 · 纯前端战局/观战/录像域：`Mpw` + `Ww` + `Replay`
- 迁移 3 域与 15 个 `ReadResource`（`executeWarOperation` 直传 `WoContainer` 实例），拆 `RwModel._replayInfoArrayAccessor`；先迁 25 个 `Requesting*.ts`、`WarSessionController.ts`（及 `Users_Model` 对 `WwProxy` 的引用），再迁 3 旧壳入 `internalLegacy.ts`；删 3 个死 `MsgMpw*Failed`。
- 更新 `tests/domain-read-models-m3.test.mjs`、`tests/domain-read-models-lifecycle.test.mjs`（Barrier `6->5`、entries `89->88`、public `61->60`、accessors `85->84`）。
- 验证 `npm run check` + `internal-modules` + `active-war-store` + `war-session-controller` + `domain-read-models-*`。

#### M7 · 纯前端单人/编辑/战役域：`Spm` + `Me` + `Campaign` + `Cm`
- 迁移 4 域与 14 个 `ReadResource`（大包 `timeoutMs: 30_000–60_000` 并直传 `C` 实例；Gzip / `innerWar` 序列化留在 `internal.ts`），拆 3 个 Barrier（`_dataArrayAccessor` x2、`_campaignMapRawDataArrayAccessor`）；先迁 `BwCursorView.ts`、`WarSessionController.ts`、`MapPreviewActions.ts`，再迁 4 旧壳入 `internalLegacy.ts`；保留 `MsgCampaignCreateWarFailed`。
- 更新 `tests/domain-read-models-m5.test.mjs`、`tests/domain-read-models-lifecycle.test.mjs`（Barrier `5->2`、entries `88->85`、public `60->59`、user `28->26`、accessors `84->81`）。
- 验证 `npm run check` + `internal-modules` + `single-player-dual-wars` + `domain-read-models-*`。

#### M8 · 纯前端 RogueLike 域：`RogueLike` + `Rm`
- 迁移 2 域与 8 个 `ReadResource`（保持两阶段过关语义，Gzip `saveWar` 留 `internal.ts`），拆 2 个 Barrier（`_levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`）；迁移 `SpwTopPanel.ts:326`、`SpwWarMenuPanel.ts:175`、`AutoWarOpManager.ts:175` 失败恢复链；2 旧壳迁入 `internalLegacy.ts`；删 4 个死 `MsgRlw*Failed`，保留 `MsgRlwStartLevelFailed` 与纯推送 `MsgRlwLevelClearValidatedFailed`。
- 更新 `tests/roguelike-m6-regression.test.mjs`、`tests/single-player-dual-wars.test.mjs`、`tests/domain-read-models-lifecycle.test.mjs`（Barrier `2->0`、entries `85->83`、public `59->58`、user `26->25`、accessors `81->79`）。
- 验证 `npm run check` + `internal-modules` + `roguelike-*` + `domain-read-models-*`。

#### M9 · 最终收口与全量验收
1. **服务端**：`StrictRequireRequestId = true`（解包前拒收 `requestId == 0` 回 `0000`）；批量清理 280 个 `Nmh*.cs` 中冗余 `checkAndUpdateLimiter` 样板并删除旧 1 参数重载（可选：同步评估将 273 处 `getUserId` 鉴权收口到 `NmhPublics.Generated.cs`）。
2. **客户端**：删 `Networks_Manager.send()` 与 `getMessageName()`；删 `ReadResource.ts` 旧 `{ accessor }` 分支与 `updateOnRequestFailed`；删 `src/auxiliaryTypes/CachedDataAccessor.ts` 及其 `internal.ts` 导出；删 `DomainReadModelRegistry.registerBarrierAccessor`；确认 `internal.ts` 零网络 `*Proxy`/`*Gateway` 且 `Msg*Failed` 仅余 6 个；将 `cached-data-accessor.test.mjs` 并入 `read-resource.test.mjs` 后删除；更新 `domain-read-model-registry`、`domain-read-models-lifecycle`（83/58/25/79/0）、`app-core-bootstrap`、`infra-batch1`、`board-view-transform-storage` 测试。
3. **全量门禁**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet` + 全量外部 .NET 单测；客户端 `npm run check`、`npx eslint src`、`npm run build`（核验包体积瘦身）、全量 `node --experimental-vm-modules --test tests/*.test.mjs`；更新进度表、`AGENTS.md` 与按需更新 `.agents/skills/`。

---

## 7. 跨会话施工指南、进度跟踪与避坑清单

### 7.1 里程碑进度跟踪表

| 里程碑 | 状态 | 备注 / 提交记录 |
| :---: | :---: | :--- |
| M1 · 协议 8B 帧头 + 生成三产物 + 全后端闭环 + 前端底座 | `[ ]` | 首步先验证 `edition "2024"` + `oneof` |
| M2 ⭐ · 纯前端样板域（`Users` + `NormalMap` + `Misc`） | `[ ]` | 完成后停靠待用户验收 |
| M3 · 纯前端基础域（`Chat`/`Broadcast`/`ChangeLog`/`Mail`/`Lb`/`GM`） | `[ ]` | — |
| M4 · 纯前端房间域（`Mcr`/`Mfr`/`Ccr`） | `[ ]` | — |
| M5 · 纯前端排位/匹配/锦标赛域（`Mrr`/`Mmr`/`At`/`Atr`） | `[ ]` | — |
| M6 · 纯前端战局/观战/录像域（`Mpw`/`Ww`/`Rw`） | `[ ]` | — |
| M7 · 纯前端单人/编辑/战役域（`Spm`/`Me`/`Campaign`/`Cm`） | `[ ]` | — |
| M8 · 纯前端 RogueLike 域（`RogueLike`/`Rm`） | `[ ]` | — |
| M9 · 最终收口与全量验收 | `[ ]` | — |

### 7.2 新会话启动提示词模板

> 请阅读 `docs/architecture/net-request-id-and-rpc.md` 并结合根目录 `AGENTS.md` 及 `.agents/skills/`，严格按照规格执行里程碑 **M1**（只做本里程碑范围，完成后运行本里程碑验证命令并更新文档进度表）。

### 7.3 关键避坑清单

1. **先验 `oneof` 再铺开**：`CommonProto.proto` 当前 0 处 `oneof`，M1 第一步须单独验证 `pbjs` 8 `--null-defaults` + `protoc` 对 `edition = "2024"` + `oneof` 的生成兼容性；修改 `ProtoGenerator/index.ts` 后必须先重编 `index.js` 再跑 `publish.bat` 并人工核对 diff。
2. **原子双桶限流与 `retryAfterMs` 公式**：在同一 `_limiterLock` 内两桶都通过才扣分（防止单接口拒收白扣 `NrlAll`）；`maxScore < 1` 时 `targetScore = Math.Max(1d, limiter.maxScore)`；M1–M8 旧 1 参数重载必须因 `RpcReplyContext.RequestId > 0` 短路防双扣。
3. **`FromContainer` 严禁静默发坏包**：缺 `S` 或空容器必须抛 `InvalidOperationException`；重复 `requestId` 必须以 `requestId = 0` 回 `SystemError(0003)`，严禁回显冲突 `requestId` 误杀合法请求。
4. **停服排空态禁误调 `abort()`**：`NetClientConnection.send()` 遇 `TryWrite == false` 时，须先判断 `_closeState == CloseStateOpen` 才视为满队列背压；`Program.cs` 中 `NetService` HostedService 必须注册在 `.UseOrleans(...)` 与 Kestrel 之后，保证停机时最先排空。
5. **`RequestContext` 防腐化**：`_sendToConnection` 的 `Remove` 不会反向清除上层 `await` 栈，`tryConsumePendingReply` 是唯一正确性防线；业务链路按需注册的 timer 与异步旁路统一用 `RegisterSafeGrainTimer` / `FireAndForget`。
6. **`exeGetRoomPlayerInfo` 失效房间必回单包成功**：必须回 `ErrorCode = 0, RoomPlayerInfo = null`，否则旧房间面板无法自动关窗。
7. **核心层绝不碰 `Notifications_Dispatcher` 写通知**：写命令通知全部收口到 `internalLegacy.ts` 的 `legacyModelCommand` / `legacyRpcCommand`；查询类 `reqXxx` 必走 `Resource.load(key, true)`；SHA-1 / Gzip / `innerWar` 预处理命令必留 `internal.ts`。
8. **仓库与工具规范**：PowerShell 5.1 用 `;` 不用 `&&`/`||`；`CommonProto.proto` 禁整文件读且 `reserved` 只用数字；禁手改生成产物；临时验证工程放仓库外并用后删除；未要求时勿 stage/commit。
