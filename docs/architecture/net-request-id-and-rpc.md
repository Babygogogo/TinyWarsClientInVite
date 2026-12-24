# TinyWars Kestrel WS 8B 帧头（`tw.v2`）与全链路 RPC 大扫除蓝图（M0–M9）

> **文档定位**：TinyWars 跨三仓实施 **Kestrel 原生 WebSocket 8B 帧头（`tw.v2`）、`NetEndpoints` / `NetHandlerRegistry` 入口收口、轻量 `RpcReplyTarget` + 正交 `INetService`、前端纯单 epoch `ReadResource` / IDB v9 裸存、守卫式 Push 管线与 Legacy Bridge** 的唯一权威规格与 M0–M9 里程碑蓝图。
> **背景与约束**：面向远期 **React + Tailwind** 非棋盘 UI 迁移（不做 URL 路由，Egret 保留战局棋盘与地图预览）；施工期间不并行开发新功能，优先一次性还清网络/读模型/IDB 历史债。**M0**（Kestrel WS，沿用旧协议）可独立上线；**M1（M1a+M1b）** 在短维护窗口内前后端协同切换 `tw.v2`；**M2–M8** 按域清理并可独立上线（**M2** 为样板评审停靠点）；**M9** 清理全部过渡层并校验全部 **280** 条 WS RPC 100% 覆盖。静态大资源 HTTP/CDN 卸载不在本文范围，如未来实测带宽成瓶颈再另立文档。
> **涉及仓库（同级于 `d:\Project\TinyWars\`）**：`TinyWarsExternals`（`CommonProto.proto`、`ProtoGenerator`、`ErrorCodeGenerator`）、`TinyWarsGameServerCs`（.NET 10 + Orleans 9.1.2 单进程 co-hosted Silo + 永久 xUnit 工程 `Twgs.Tests`）、`TinyWarsClientInVite`（Vite 8 + TypeScript 6 ESM）。

---

## 1. 核心架构不变量

1. **纯 Kestrel WS（`tw.v2`）与短窗口协同切流**：全量业务运行于 Kestrel 原生 WS。M0 沿用旧协议独立上线；M1 在短维护窗口内前后端协同切 `Sec-WebSocket-Protocol: tw.v2`，未携带 `"tw.v2"` 的老连接无子协议 accept 后发单帧预编码旧 v1 `MsgCommonServerDisconnect`（`ServerDisconnect0001`）提示刷新并关连，不维护 v1/v2 双编解码器（客户端发 `tw.v2` 后不可单边把服务端回退至 M0）。
2. **8 字节无压缩帧头与单一不可变 `NetPacket`**：所有 `tw.v2` 帧统一为 `[uint32 requestId][uint16 msgCode][uint8 flags][uint8 reserved][protobuf]`，`MessageContainer` 仅作 `msgCode` 注册表，`flags` Bits `2..7` 恒为 `0`，`< 8` 字节一律丢弃。全链路仅用不可变 `NetPacket(ushort MsgCode, ReadOnlyMemory<byte> Payload)`；12 个缓存 Grain（18 处缓存）仅存单份规范 `MsgXxx.S` 原始字节。
3. **后端薄封装：静态入口收口 + 轻量 `RpcReplyTarget` + 正交 `INetService`**：`NetHandlerRegistry` + `NetEndpoints.Generated.cs` 统一收口 280 个 `Nmh` 的限流、鉴权、游客拦截、反序列化与异常兜底。简单读/写 Grain 返回领域值或 `NetPacket`，由 `*Handlers.cs` 通过泛型 `RpcContext<TS>.reply(...)` 编译期强类型回包；多播/复杂 Grain（房间、AT、`GrainMpwWar` + 34 个战局执行器）直接传 3 字段 `[Immutable]` `RpcReplyTarget`，调 `INetService.reply` / `replyAndSyncOtherTabs` / `push`（`reply` 内校验 `packet.MsgCode == target.ExpectedMsgCode`，Step 6 兜底 `0002`）。不引入返回值发包指令 DSL 或额外 Orleans Protobuf 序列化依赖。
4. **简洁可靠的传输与停服生命周期**：M0 迁至 Kestrel 原生 `WebSocket`，按 `ServerConfigurationManager → UseOrleans → NetService/WarValidator` 顺序注册，排空留在 `StoppingAsync`；使用普通 `lock` 保护停服门控、`PeriodicTimer`（仅未登录连接 `60s` 空闲踢除，已登录交 RFC 6455 Ping/Pong）、`BoundedChannel(512)` + 固定 `15s` 写超时 + 统一 `ArrayPool` + 两态关闭、UTC [Timer.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Helpers/Timer.cs) 与永久 `Twgs.Tests`。
5. **前端纯净传输层、单飞心跳与超时丢弃**：`Networks_Manager` 对 `LegacyEventSink` 和业务消息名零依赖，仅保留 `MsgCommonServerDisconnect` 禁重连拦截（因该帧恒带非零 `ServerDisconnect0001`，`AppCore` 直接经 `Networks_Manager.onPush` 订阅弹窗）与 `onAnyPush` 钩子。分层超时 `15s`/`30s`/`60s`，超时统一删除并零解码丢弃迟到回包；`TimerModel` 使用无漂移时钟 + `15s` 周期 / `12s` 超时单飞心跳；`MpwModel` 在 `catch` 按错误矩阵解锁 `ActionPlanner`。
6. **纯单 epoch `ReadResource` + IDB v9 `{ raw: true }` 裸存 + 守卫式 Push 管线**：不引入 TanStack Query；重写 ~200–250 行零依赖单 epoch `ReadResource.ts`（M2–M8 `git mv` 保留 `LegacyReadResource.ts`），删除 [CachedDataAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/auxiliaryTypes/CachedDataAccessor.ts) 与 7 处空 Barrier。保持 IDB 版本 `9`（防 `onblocked` 白屏），删 `Store1`/`Store2` `_cache`，全 19 表 `{ raw: true }` 惰性裸存兼容旧 Gzip。`Networks_Rpc` 通过 `_migratedPushMsgSet`（M1b–M8）与 `errorCode === 0` 守卫驱动三阶段 Push 管线；5 个核心模块通过显式领域回调/命令脱离 `Notifications_Dispatcher` `Msg*` 监听，~79 个纯透传命令直调 `Networks_Rpc.call`。

---

## 2. 跨端通信架构图

```mermaid
flowchart LR
    subgraph Client["TinyWarsClientInVite (TS 6 + Vite 8)"]
        direction TB
        ReactOrApp["React / AppCore\n(async/await + ESLint;\ndirect call for pass-through)"]
        LegacyPanel["Legacy Egret Panels\n(0 edits across 123 files)"]
        LegacyBridge["LegacyCommandBridge + 25 Thin Facades\n(internalLegacy.ts; 7 overrides;\nowns 3 Msg*Failed)"]
        Model["Domain *Model / *Provider\n(sync apply + onPushEffect;\nexplicit lifecycle callbacks)"]
        Rpc["Networks_Rpc\n(_migratedPushMsgSet M1b-M8;\nerrorCode==0 guard; 3-phase Push)"]
        EventSink["Networks_LegacyEventSink\n(internal.ts; try/catch isolated)"]
        RpcRes["Networks_RpcReadResource\n(defineDomainReadResource;\nWS version diff + <=100 chunks)"]
        ReadRes["Pure ReadResource.ts (79)\n(0-dep single epoch; git mv Legacy M2-M8;\nIDB v9 raw:true, no _cache)"]
        Retry["Networks_Retry\n(0000/0001/0004; limiter=16;\nexp backoff)"]
        NM["Networks_Manager + NetProtocolMap\n+ WebsocketConnection (tw.v2 8B frame;\n15/30/60s discard; Disconnect->no reconnect;\nDEV Inspector)"]
        ReactOrApp --> Model
        ReactOrApp -->|"pass-through"| Rpc
        LegacyPanel -->|"reqXxx() unchanged"| LegacyBridge
        LegacyBridge -->|"legacyModelCommand / load"| Model
        LegacyBridge -->|"pass-through"| Rpc
        LegacyBridge -.->|"registers sink"| EventSink
        Model --> Rpc
        Model --> RpcRes
        Model -.->|"Disconnect / RlwLevelClearValidated"| NM
        Rpc --> EventSink
        Rpc -->|"request(onResponseCommit)"| NM
        RpcRes --> EventSink
        RpcRes --> ReadRes
        RpcRes --> Retry
        Model --> Retry
        Retry -->|"WS RPC"| NM
    end

    subgraph Server["TinyWarsGameServerCs (.NET 10 + Orleans 9 + Kestrel + Twgs.Tests)"]
        direction TB
        WS["NetService.HandleWebSocketAsync\n(tw.v2 only; non-tw.v2 -> v1 Disconnect;\n6-step guard; lock gate)"]
        Registry["NetEndpoints.Generated.cs\n+ NetHandlerRegistry\n(O(1) array; NmhPublics fallback M1a-M8;\nM9: 280 WS RPCs)"]
        Grains["~20 *Handlers.cs + 37 Grains\n(Pattern A: RpcContext<TS>.reply;\nPattern B: RpcReplyTarget + INetService)"]
        NetSvc["INetService\n(reply / replyAndSyncOtherTabs /\npush / pushAsync; single NetPacket)"]
        Pump["NetClientConnection\n(native WS; BoundedChannel(512);\nfixed 15s timeout; ArrayPool;\n2-state close)"]
        Cache[("12 Grains / 18 Caches\nSingle canonical MsgXxx.S raw\nReadOnlyMemory<byte>")]
        WS --> Registry --> Grains
        Grains -->|"Pattern A"| NetSvc
        Grains -.->|"Pattern B (in Turn)"| NetSvc
        NetSvc --> Pump
        WS -->|"SystemError / 0002 fallback"| Pump
        Cache --> Grains
    end

    NM <-->|"WS 8B frame (tw.v2)\n[4B reqId][2B msgCode][1B flags][1B rsv][C/S]"| WS
    Pump -->|"Response / SystemError: reqId + flags\nPush: reqId=0 + FrameKind.Push"| NM
```

---

## 3. 传输帧头、Proto、代码生成与错误码规范

### 3.1 WebSocket 8 字节对齐无压缩二进制帧协议

所有 WebSocket 二进制帧（上行与下行）统一采用 8 字节小端对齐帧头：

| 字节偏移 | 长度 | 编码 | 含义 |
| :---: | :---: | :--- | :--- |
| `0..3` | 4 字节 | `uint32` LE | `requestId`：`0` = 服务端 Push（及 M1–M8 过渡期 `@deprecated send()`）；`1..0xFFFFFFFF` = 客户端 RPC（全局单调自增，回绕跳过 `0`，严禁重连/销毁时重置） |
| `4..5` | 2 字节 | `uint16` LE | `msgCode`：`MessageContainer` 字段号（当前最大 `584`，上限 `65535`） |
| `6` | 1 字节 | `uint8` | `flags`（见下表） |
| `7` | 1 字节 | `uint8` | `reserved`：恒置 `0` |
| `8..N-1` | `N - 8` 字节 | 裸 Protobuf | 上行 = 裸 `MsgXxx.C`；下行 = 裸 `MsgXxx.S` 或 `MsgCommonError.S` |

- **`FrameFlags`（`byte`）**：
  - Bits `0..1`（`FrameKind = flags & 0x03`）：`0 = Push`、`1 = Request`、`2 = Response`、`3 = SystemError`（`msgCode = 2` 即 `MsgCommonError`）。
  - Bits `2..7`：恒置 `0`。收到 `(flags & 0xFC) != 0` 的帧一律拒收（服务端回 `SystemError(requestId, 0003)`，客户端丢弃并 Warn）。
- **协议协商切流（`Sec-WebSocket-Protocol: tw.v2`）**：
  - M0 仅服务端迁至 Kestrel，沿用旧 v1 协议独立上线（零前端改动）。
  - M1（M1a+M1b）在短维护窗口内前后端协同发布：客户端沿用原 `serverUrl` 调 `new WebSocket(url, "tw.v2")`；Kestrel 检测到 `"tw.v2"` 时调 `AcceptWebSocketAsync("tw.v2")`。
  - 未携带 `"tw.v2"` 的老标签页/旧缓存：服务端无子协议 accept 后立即发送**一帧预编码旧 v1 `MsgCommonServerDisconnect`（`ServerDisconnect0001`）**提示刷新并 `CloseOutputAsync`（~10 行），不维护 v1/v2 双解析器。
  - **回滚约束**：客户端发 `tw.v2` 后若服务端未回显该头，浏览器会直接断开握手，故不支持单边把服务端回退至 M0，需协同回退或向前修复。
- **帧长守卫与无自定义压缩**：进入业务管线的连接（及客户端）收到 `< 8` 字节帧一律丢弃；不引入自定义帧内压缩或 `PooledPacket` 引用计数（`SpmSave` 库内已压缩）。

### 3.2 `CommonProto.proto` 与 `ProtoGenerator/index.ts`（M1a）

文件：`../TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`（edition `2024`，**禁整文件读**；`reserved` 仅允许数字）。保持 `NetMessage.MessageContainer` 仅作 `msgCode` 注册表，共 **3 处精准改动**：

1. **`NetMessage.MsgUserGetPublicInfoArray.S`（约 L4686–4689）**：新增 `repeated User.UserPublicInfo userPublicInfoArray = 3;`。
2. **退役死协议 `MsgGmDeleteSpmAllScoreAndReplay`（L4302、L7739–7749）**：`487` 改为 `reserved 487;` 并删除 message 定义；前端同步删除 `UserGameManagementPanel._btnDeleteAllSpmRank`（L74）、`GmProxy` 与 `Mapping.ts` 对应项（后端 `NetRequestLimiter.cs` 死项 M1a 清理，整文件 M9 删）。
3. **`Map.NormalMapBriefData`（约 L860–875）**：新增无 `[default = false]` 的 `bool hasMrwFogRule = 12;` 与 `bool hasMrwNonFogRule = 13;`（借 edition `2024` 显式存在性识别旧 IDB 缓存）。

扩展 `../TinyWarsExternals/utils/ProtoGenerator/index.ts`（**须先 `tsc -p tsconfig.json` 重编 `index.js` 再跑 `publish.bat`**）：
1. **前端跳过死外壳并生成 `NetProtocolMap.ts`**：跳过并清理 `MessageContainer.ts` 与 292 个外层 `Msg*.ts`（约 **1.95 MB**），仅保留 `MsgXxx/C.ts`、`MsgXxx/S.ts`；生成扁平 `src/networks/NetProtocolMap.ts`（零 `../internal.ts` 导入，在 `src/internal.ts` 导出为 `Networks_NetProtocolMap`，置于 `Networks_Manager` 之前），包含 `NetRequestMap`（剔除 10 个无 `C` 纯推送）、`NetResponseMap`、`DecodedNetResponse`、`EmptyRequestMsgName` / `NonEmptyRequestMsgName` / `EMPTY_REQUEST_MSG_SET` / `isEmptyRequestMsg`、`encodeRequestPayload`、`decodeResponsePayload(msgCode, body)` 与零分配 `getResponseErrorCode(sData)`（`(sData as { getErrorCode?: () => number | null | undefined }).getErrorCode?.() ?? 0`）。
2. **服务端 M1a–M8 保留 `MessageContainerAccessor.cs`**（实码 150 处活跃调用），M9 停止生成并删除。
3. **服务端生成 `Twgs.Common/src/Proto/NetEndpoints.Generated.cs`**：生成 `public enum NetMsgCode : ushort`、`public readonly record struct NetEndpoint<TC, TS>(ushort MsgCode, MessageParser<TC> Parser) where TC : IMessage<TC> where TS : IMessage<TS>;`、`public static class NetEndpoints`（每条带 `C` 请求 1 行静态字段）、`AllRequestMsgCodes`（**280** 条活跃 WS RPC，供启动期/单测校验覆盖）、各 `MsgXxx.Types.S` 的 `toNetPacket()` 扩展方法，以及 M1a–M8 `[Obsolete]` 过渡 `MessageContainer.createNetPacket()`（M9 随 `MessageContainerAccessor.cs` 一并删除）。

> **生成校验**：`publish.bat` 中间步骤失败仍可能返回退出码 `0`，务必核查完整日志与 diff，并将新增生成产物列入 `AGENTS.md` 禁手改清单。

### 3.3 `ErrorCodeGenerator` 新增错误码（M1a）

在 `../TinyWarsExternals/utils/ErrorCodeGenerator/src/SrcServerErrorCode.ts` **末尾追加** 5 个错误码后跑 `publish.bat`：
```ts
    NetService_OnWebSocketReceived_0000, // 客户端上行 requestId 为 0 / 缺失（M9 强校验拒收）
    NetService_OnWebSocketReceived_0001, // handler 执行期发生未捕获异常兜底
    NetService_OnWebSocketReceived_0002, // 防御性兜底：handler 漏回包或 MsgCode 与请求不匹配
    NetService_OnWebSocketReceived_0003, // 未知 msgCode / 无 C 纯推送 / C 反序列化失败 / 超大帧 / 非法 FrameFlags（含非零高位）/ 重复在途 requestId
    NetService_OnWebSocketReceived_0004, // 单连接在途并发 RPC 数量达到上限（MaxInFlightRequests）
```

---

## 4. 后端架构与实现规范（`TinyWarsGameServerCs`）

**现状基准**：全仓共 **280 个 `Nmh*.cs`**（59 纯 `Nmh` + 221 透传 `connectionId`）、37 个 Grain 类文件、`Twgs.Grains.Interfaces` 对 `CommonProto` **0 代码引用**（235 处 `connectionId` 引用、0 个 `[Reentrant]` Grain）、约 167 处有效 `checkIsGuestUserId`。

### 4.1 精简发包模型：`NetPacket`、`RpcReplyTarget`、正交 `INetService` 与 `RpcContext<TS>`

```csharp
// Twgs.Common/src/Net/NetPacket.cs
[Immutable]
[GenerateSerializer]
public readonly record struct NetPacket(
    [property: Id(0)] ushort               MsgCode,
    [property: Id(1)] ReadOnlyMemory<byte> Payload
) {
    public bool isEmpty => this.MsgCode == 0;
}

/// <summary>轻量显式回包目标（替代复杂 Grain 原有的 string connectionId 参数）。</summary>
[Immutable]
[GenerateSerializer]
public readonly record struct RpcReplyTarget(
    [property: Id(0)] string ConnectionId,
    [property: Id(1)] uint   RequestId,
    [property: Id(2)] ushort ExpectedMsgCode
);
```

- **`RpcContext<TS>`（`Twgs.MainServer/src/Net/RpcContext.cs`，仅驻留 MainServer）**：封装 `NetService`、`ClusterClient`、`Target`、`ConnectionId`、`RequestId`、`int? RequesterUserId`，提供编译期强类型回包方法：`reply(TS response)`、`replyPreEncoded(ReadOnlyMemory<byte> rawPayload)` / `replyPreEncoded(NetPacket packet)`、`replyAndSyncOtherTabs(int userId, TS response)`。
- **正交 `INetService`（M1a 引入，M1a–M8 保留旧 `send(...)`，M9 删除）**：
  - `bool reply(in RpcReplyTarget target, NetPacket packet)`：先校验 `packet.MsgCode == target.ExpectedMsgCode`（错配记 Error 返 `false`，由 Step 6 兜底 `0002`）；`target.RequestId > 0` 时原子调 `connection.tryMarkReplied(target.RequestId)` 并以 `FrameKind.Response` 入队；`target.RequestId == 0`（M1–M8 过渡期旧 `send()`）跳过标记直接以 `FrameKind.Push` 入队（M9 删过渡分支）。
  - `bool replyAndSyncOtherTabs(in RpcReplyTarget target, int userId, NetPacket packet)`：先调 `reply(target, packet)`，再**无条件**调 `push(userId, packet, excludeConnectionId: target.ConnectionId)`（发起连接已断开绝不阻断其他标签页同步）。
  - Push-only（恒 `requestId = 0, FrameKind.Push`）：`push(in ConnectionIdType, NetPacket)`、`push(int userId, NetPacket, excludeConnectionId?)`、`push(in IEnumerable<int>, NetPacket, excludeConnectionId?)`、`pushBroadcast(NetPacket, bool usersOnly, excludeConnectionId?)`、`pushAsync(in ConnectionIdType, Task<NetPacket>, ILogger)`。

**两类 Grain 约定（零 DSL、零逃生舱）**：
- **模式 A · 简单读/写与 12 个缓存 Grain（~75%）**：Grain 返回纯领域值（如 `Task<bool>`）或缓存 `Task<NetPacket>` / `Task<ReadOnlyMemory<byte>>`，由 `*Handlers.cs` 通过 `ctx.reply(...)` / `ctx.replyPreEncoded(...)` / `ctx.replyAndSyncOtherTabs(...)` 编译期强类型回包。Login 由 `UserHandlers` `await` 登录结果后先 `ctx.reply(s)`，仅非 `isAutoRelogin` 时再用 `pushAsync` 发 9 条初始化推送（`MmGetReviewingMaps` 下沉至共享 MySQL 查询辅助方法，不再占用 `GrainNormalMapManager(0)`）。
- **模式 B · 多播/复杂 Grain（房间、自动锦标赛、`GrainMpwWar` + 34 个战局执行器）**：将原有 `string connectionId` 参数直接替换为 `in RpcReplyTarget target`（保持原有入参如 `byte[] encodedActionContainer`），在 Grain Turn 锁内序列化后调 `this._netService.reply(target, s.toNetPacket())` + `this._netService.push(..., excludeConnectionId: target.ConnectionId)`。
  - **`GrainMpwWar` + 34 个战局执行器（M6）**：保留 34 个执行器既有内部结构与 `byte[]` 入参；仅修正顺序与错误回包：① 去掉执行期过早推送，严格按 **落库（`_checkAndStoreOperationData` + `_updateBriefInfoAndStoreWarData`） → `reply(target, ...)` 与 `push(..., excludeConnectionId: target.ConnectionId)` → 投递 `_ = this.AsReference<IGrainMpwWar>().checkAndHandleAutoActionRecursively()`** 执行；② `_checkAndHandleAutoAction`（[GrainMpwWar.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Wars/GrainMpwWar.cs#L1171-L1182)）同样在落库完成后自行向玩家推送；③ 执行出错统一用 `reply(target, errWithWarId.toNetPacket())` 回单包（修 Bug #4）。
  - **M4 房间开局顺序（`GrainMpwManager`）**：`create{Mcw,Ccw,Mfw}AndBroadcast` 改为返回开局广播载荷，由 `Grain{Mcr,Ccr,Mfr}Room.exeStartWar` 先 `reply(target, Msg*StartWar.S)` 再 `push` 开局广播（解耦 M4/M6）。

### 4.2 `NetHandlerRegistry`、`NmhPublics` 过渡 fallback 与 6 步入站守卫

- **`NetHandlerRegistry`（零反射）**：
  - `Map<TC, TS>(NetEndpoint<TC, TS> endpoint, Func<TC, RpcContext<TS>, Task> handler, bool allowAnonymous = false, bool forbidGuest = false, RateLimitRule? rateLimit = null)` 启动校验：重复 `MsgCode`、`allowAnonymous && forbidGuest`、`maxBurst < 1` 均抛异常。
  - `FreezeAndValidate(bool requireFullCoverage)` 生成不可变 `HandlerEntry?[]`（`O(1)` 查表）。**M9 传 `true`** 校验全部 **280 条** `AllRequestMsgCodes` 100% 覆盖；M1a–M8 由单测断言 `migrated ∪ fallback == AllRequestMsgCodes`。
  - 默认策略（全局桶 `(50, 25)`；默认 `allowAnonymous = false`、`forbidGuest = false`、`RateLimitTier.Default = (2, 1)`）：
    - `allowAnonymous: true`（8 个）：`MsgCommonHeartbeat`、`MsgCommonLatestConfigVersion`、`MsgUserLogin`、`MsgUserLogout`、`MsgUserRegister`、`MsgUserRequestPasswordVerificationCode`、`MsgUserResetPasswordWithEmail`、`MsgUserSilentLogin`；
    - 档位：`Default (2, 1)`、`HighFreqRead (20, 10)`、`BatchRead (20, 10)`、`SlowWrite (1, 1/4)`、`Cooldown30s (1, 1/30)`、`Cooldown200s (1, 1/200)`；**`MsgCommonHeartbeat` 显式配 `new RateLimitRule(3, 1)`**（退役历史 `burst = 1`，避免切前台/重连探活误触 `0000`）。
- **M1a–M8 过渡机制**：**280 个旧 `Nmh*.cs` 零改动**；仅将 `NmhPublics.cs`（346 行）改为 `tryParseFallback(ushort msgCode, ReadOnlySpan<byte> cSpan, out Func<Task>? runFallback)`，在 `RunReceiveLoopAsync` 同步路径内解析 `C` 后移交步骤 6（严禁将 `ReadOnlySpan<byte>` 传入 `async` 或引用复用缓冲）。M2–M8 每迁完一域即删对应旧 `Nmh*.cs`、`NmhPublics` `case` 与 `NetRequestLimiter` 条目，M9 删空壳文件。
- **6 步入站守卫**（步骤 1–5 同步执行，无中间 `await`）：
  1. **停服门控**：`if (!TryEnterHandlerGate()) return;`（步骤 2–5 任意早退均调 `ReleaseHandlerGate()`）。
  2. **帧长与帧头校验**：`span.Length < 8` 丢弃；解 8B LE 头 `(requestId, msgCode, flags, reserved)` 与 `cSpan = span[8..]`。非零高位（`flags & 0xFC != 0`）、上行 `Response`/`SystemError`、`Request` 配 `requestId == 0` 一律回 `SystemError(requestId, 0003)`；`Push` 配 `requestId == 0` 仅在 `!StrictRequireRequestId`（M1–M8）放行，M9 切 `true` 后回 `SystemError(0, 0000)`。
  3. **`O(1)` 查表与单调时钟限流**（`Environment.TickCount64` 替代墙钟防 NTP 回拨）：未命中时查全局桶（超限回 `SystemError` `msgCode = 2`、`Common_RequestTooFrequent_0001`）并同步调 `NmhPublics.tryParseFallback`（解析失败回 `0003`）；已命中时依次查全局桶（`0001`）与单消息桶（`0000`）。
  4. **鉴权、活跃节流与 `C` 解析**（已迁移域）：未登录回 `Common_UserNotLoggedIn_0000`；游客拦截回 `UserGuestPrivilege_0000`；`Interlocked.CompareExchange` 节流 `>= 15s` 调 `[OneWay] IGrainUser.setLastActivityTimestamp(nowSec)`；`endpoint.Parser.ParseFrom(cSpan)` 失败回 `0003`。
  5. **并发上限与在途登记**：`requestId > 0` 时校验 `MaxInFlightRequests = 64`（超限回 `0004`），并向 `_inFlightRequests`（`ConcurrentDictionary<uint, byte>`）调 `TryAdd(requestId, 0)`（重复 ID 记 Warn 并以 `requestId = 0` 回 `0003`）。
  6. **托管执行 `handleWithGuardAsync`**：`finally` 内移除 `_inFlightRequests` 槽位并 `ReleaseHandlerGate()`；正常结束后仅当 **`requestId > 0`** 且该槽位仍为 `0`（未回包）且连接仍处于 `Open` 态时兜底回 `0002`（**`requestId == 0` 跳过**，防过渡期 `@deprecated send()` 多发 `0002`）；`catch (Exception)` 连接仍 `Open` 时兜底回 `0001`。

### 4.3 Kestrel WS、`NetClientConnection`、`Program.cs` 与永久 `Twgs.Tests`（M0）

- **`Program.cs` 现代托管**：移除 `TouchSocket`、`TouchSocket.Http`；切为 `WebApplication.CreateBuilder(args)` + `ShutdownTimeout = 10s`（对齐 `PM2_KILL_TIMEOUT`）+ `await app.RunAsync()`。严格按以下顺序注册：
  1. `ServerConfigurationManager`（**必须在 `UseOrleans` 之前**）；
  2. `builder.Host.UseOrleans(...)`；
  3. `NetService`（实现 `IHostedLifecycleService`，排空逻辑必须留在 **`StoppingAsync`**）与 `WarValidatorHostedService`；
  4. Kestrel（由 `WebApplicationBuilder.Build()` 自动追加在最后）。
  - 解析 `appsettings.json` 的 `ServerUrl` 端口并用 `kestrel.ListenAnyIP(port, o => { o.Protocols = HttpProtocols.Http1AndHttp2; ... })`（有证书时用 `X509CertificateLoader.LoadPkcs12FromFile`）；`app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(20), KeepAliveTimeout = TimeSpan.FromSeconds(15) })`；`app.MapGet("/health", () => Results.Ok("ok"))`。
- **修复 UTC 时钟**：[Timer.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Common/src/Helpers/Timer.cs) 的 `getCurrentTimestamp()` 改为直读 `(uint)DateTimeOffset.UtcNow.ToUnixTimeSeconds()`，移除回调内 `++_currentTimestamp`。
- **`NetClientConnection`（修复旧 [NetClientConnection.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/Net/NetClientConnection.cs) 发送泵竞态）**：
  - 接收循环：常驻 `byte[4096]` 单帧快路径；分片或 `> 4 KB` 用 `ArrayPool<byte>.Shared`（上限 `16 MB`）；非 `Binary` 帧直接关连。
  - 发送泵：严格 FIFO `BoundedChannel(512)`（`SingleReader = true`；`Open` 态队列满时 Warn 并关闭慢连接）+ 固定 **`15s`** `ws.SendAsync` 超时 + 统一 `ArrayPool<byte>.Shared.Rent(8 + packet.Payload.Length)` 拼头拷贝写出并在 `finally` 归还（零 LOH、零跨线程引用计数）。
  - 两态关闭（`Open` / `Closing`）：`closeGracefully()` 原子切换为 `Closing`、`TryComplete()` 并等待泵排空（`1–2s` 超时则 `Abort()`），`finally` 唯一调 `CloseOutputAsync` 后延迟 `500ms` 取消接收 CTS（防 TCP `RST` 吞停服广播）。
- **`NetService` 停服门控与定时器**：
  - 普通 `lock (_gateLock)` 保护 `(_isStopping, _inFlightCount)` + `TaskCompletionSource _drainedTcs`（空载立即完成，无内存序心智负担）。
  - `HandleWebSocketAsync` 入口查 `_isStopping` 返 `503`；登记 `_allConnections` 与 `_activeConnectionTasks` 后**双检 `_isStopping`** 防 TOCTOU 竞态。
  - `.NET PeriodicTimer` 替代静态 `Timer.AddTickListener`（每日 `deleteExpiredMessages` + **仅对未登录连接执行 `60s` 空闲踢除**；已登录连接完全交 RFC 6455 Ping/Pong 保活）。
  - `StoppingAsync`：取消 `_timerCts` → 置 `_isStopping` → `DrainHandlersAsync(3s)` → 广播 `MsgCommonServerDisconnect` → `Task.WhenAll` 并发扇出 `closeGracefully()` → 等待 `_activeConnectionTasks`（`4s` 超时补 `Abort`），总耗时 `< 10s`。
- **永久测试工程 `Twgs.Tests`**：M0 新建并加入 `TinyWarsGameServerCs.sln`，持续覆盖 Kestrel 传输、`tw.v2` 握手与旧连接断开提示、背压/门控、限流、`NetHandlerRegistry`、真实单进程 Orleans Silo 与 7 处 Bug 回归。

### 4.4 7 处既有后端 Bug、缓存写序契约与 18 处单份原始缓存

1. **7 处既有后端 Bug**：
   - **Bug #1（M2）· 批量真并发与 N+1 SQL**：原 `NmhUserGetPublicInfoArray` / `NmhNormalMapGetBriefDataArray` 实为串行且最多 100 次 N+1 查询。改为单次 SQL `WHERE UserId IN (...)` + `Task.WhenAll(...)`（`MsgUserGetPublicInfoArray` 限 `<= 100` 填入新增字段 3；`IGrainUser` 收敛 `_invalidatePublicInfoCache()` 并提供 `getPublicInfoRawBytes()`/`getPublicInfo()`）；`NormalMapHandlers` 直读 `GrainNormalMapManager` 内存 `_encodedBriefDataDict`，零激活 `GrainNormalMap`。
   - **Bug #2（M3）· `GrainChatMapReview.exeChatAddMessage`**：先 `reply(target, ...)` 发起者，广播传 `excludeConnectionId: target.ConnectionId`。
   - **Bug #3（M3）· `NmhGmUpdateReplayInfo`**：置 `isGenerating = true` 后立即回 ACK，后台任务 `try/finally` 重置。
   - **Bug #4（M6）· `GrainMpwWar.exeMpwExecuteWarOperation`**：错误统一回带 `WarId` 的单包失败响应，消除重复错误包。
   - **Bug #5（M5）· `NmhAtSetBootTimer.cs:64`**：误写 `MsgAtSetName` 改为 `MsgAtSetBootTimer.Types.S`（`RpcContext<TS>` 编译期根除）。
   - **Bug #6（M4）· `Grain{Mcr,Ccr,Mfr}Room.exeGetRoomPlayerInfo`**：失效房间固定回单包成功响应 `ErrorCode = 0, RoomId = roomId, RoomPlayerInfo = null`（[McrRoomInfoPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiCustomRoom/view/McrRoomInfoPanel.ts#L375-L384) 依赖其自动关窗）。
   - **Bug #7（M6）· `GrainReplayManager.cs:109-115`**：`_sendResponseForErrorInExeReplaySetSelfRating` 误写 `MsgReplayGetSelfRating` 改为 `MsgReplaySetSelfRating.Types.S`。
   - *摘要标志位（M2）*：`Twgs.Common/src/ProtoHelpers/PhMapNormalMapBriefData.cs` `create()` 遍历 `templateWarRuleArray` 显式写 `hasMrwFogRule` 与 `hasMrwNonFogRule`。
2. **“先持久化再更新缓存/广播”写序契约**：
   - **`NormalMap`（M2）**：`GrainNormalMapManager.OnActivateAsync` 构建唯一权威 `_encodedBriefDataDict`（~500 KB），`WarMapSearchInfo` 增 4B `mapModifiedTime`；`MmGetReviewingMaps` 移出 `GrainNormalMapManager(0)` 直查 `StoreForMapEditorData`；删除 `GrainNormalMap` 重复的 `_encodedMapBriefData`、`_encodedMsgNormalMapGetBriefData`、`exeMapGetBriefData` 与 `_encodedMsgMapGetRawData`（仅留 `_encodedMapRawData` 供创战）；全部写操作均先 `await` 落库/原子写盘，再更新 `_mapSearchInfoDict` / `_encodedBriefDataDict` → `StoreForNormalMapBriefData.setDataVersion` → 广播。
   - **`Replay`（M6）**：`GrainReplayManager` 全部 3 处写路径（`addReplay`、`exeReplaySetSelfRating`、`exeGmUpdateReplayInfo`）先 `await` MySQL 落库，再调 `updateOnReplayInfoVersionChanged(replayId, replayInfo.getInfoVersion())`（显式传 `infoVersion`），并维护窗口内 `_encodedReplayInfoDict`。
   - **`Campaign` / `RlwCampaign`（M7/M8）**：严格单调 `modifiedTime`（`next = now > prev ? now : prev + 1`）+ 临时文件原子 `File.Move(tmp, dst, overwrite: true)` + 更新内存编码缓存 → 最后广播时间戳。
3. **保留的 12 个 Grain / 18 处单份规范 `MsgXxx.S` 原始字节缓存（`ReadOnlyMemory<byte>`）**：
   `GrainCampaignLeaderboard` (2)、`GrainLbMrwRank` (1)、`GrainLbSpmOverall` (1 dict)、`GrainNormalMapManager` (2)、`GrainReplayManager` (2)、`GrainRlwLeaderboard` (1)、`GrainAutoTourney` (3)、`GrainAutoTourneyManager` (1)、`GrainUser` (2)、`GrainCcrRoom` (1)、`GrainMcrRoom` (1)、`GrainMfrRoom` (1)。

---

## 5. 前端网络、重试、读模型与分层架构规范（`TinyWarsClientInVite`）

### 5.1 `Logger`、`WebsocketConnection`、`Manager`、`Retry`、`TimerModel` 与 ESLint

1. **`src/Logger.ts` & `src/networks/WebsocketConnection.ts`**：`Logger` 增 `checkIsLogEnabled()`（仅开启时调 `toJson()`）。M1a 起使用 `new WebSocket(url, "tw.v2")`；发送写 8B 小端帧头；接收校验 `byteLength >= 8` 与 `(flags & 0xFC) === 0`，若 `requestId !== 0 && !hasPendingRequest(requestId)` 则**零解码丢弃**，否则 `decodeResponsePayload(msgCode, body)`。
2. **`src/networks/Manager.ts`**（零 `LegacyEventSink` 与业务消息名硬编码；移除 `MessageContainer` 与 `MsgMpwCommonHandleBoot` 导入）：
   - 使用 `getResponseErrorCode(sData)`；`NetworkRequestErrorKind = "system_error" | "business_error" | "not_connected" | "disconnected" | "timeout" | "aborted"`（`business_error` 带强类型 `MsgXxx.S`）。
   - `request(...)` 基于 `EmptyRequestMsgName` / `NonEmptyRequestMsgName` 双重载；分层超时（读 `15_000 ms` / 写 `30_000 ms` / 大包上传写 `60_000 ms`）；`AbortSignal` 仅用于只读查询；读写超时均直接删除 pending 并零解码丢弃迟到回包。
   - **保留 `MsgCommonServerDisconnect` 传输级拦截**：收到后立即调 `setCanAutoReconnect(false)` 并清重连定时器；因该帧恒带非零 `ServerDisconnect0001`，`AppCore` 直接经 `Networks_Manager.onPush("MsgCommonServerDisconnect", ...)` 订阅弹窗。
   - **重入安全顺序**：`dispatchDecoded` 收到 `FrameKind.Response` 且 `errorCode == 0` 时**先从 `_pendingRequests` 删除 `requestId`**，再在 `try/catch` 内同步执行 `onResponseCommit(data)`（成功 `resolve`，抛错 `reject`）。
   - `onPush<K>(msgName, cb)` 仅订阅 `FrameKind.Push`（返回退订函数）；新增 `onAnyPush(cb)` 供 `Networks_Rpc` 驱动 Push 管线；断线/销毁立即 reject 全部在途为 `"disconnected"`（重连对账统一交自动登录后的 [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L345-L353) `SyncWar(ReconnectionRequest)`）。
   - **Toast 策略**：移除 `0001` 与 `MsgMpwCommonHandleBoot` 全局豁免——仅显式 `suppressErrorToast: true` 时静音（后台读模型、非末次重试、M6 `HandleBoot`）；非零 `errorCode` `FrameKind.Push`（除 `MsgCommonServerDisconnect` 外）仍触发 `onServerError` Toast；M1–M8 期间对 `requestId === 0` 的限流 `SystemError`（`0000`/`0001`）暂静音（M9 随 `send()` 同删）；`not_connected` 弹 A0014；`timeout`/`aborted`/`disconnected` 不弹。
   - 显式 `forceReconnect()` 遵守 `checkCanAutoReconnect()`；DEV 内置 ~40 行环形缓冲 `window.__TW_NET_INSPECTOR__`（最近 200 条帧）；M1a–M8 保留 `@deprecated send()`（`requestId = 0, FrameKind.Push`），M9 删 `send()` 与 `getMessageName()`。
3. **`src/networks/Retry.ts`（`Networks_Retry`）**：`createConcurrencyLimiter(16)`（`backgroundRequestLimiter`）；`shouldRetryNetworkError` 仅重试 `Common_RequestTooFrequent_0000`/`0001` 与 `NetService_OnWebSocketReceived_0004`（默认上限 `5` 次，不对 `timeout` 重试）；简单指数退避 `1_000..8_000 ms` + 随机抖动；导出 `withRetry` / `requestWithRetry`（非末次自动 `suppressErrorToast: true`）。
4. **`src/timer/TimerModel.ts`（M2）**：无漂移时钟 `_serverTimeOffsetMs = serverTimestamp * 1000 - Date.now()`；单飞心跳（`15s` 周期、`12s` 超时 + `visible`/`online` 探活合并，`hidden` 暂停应用定时心跳靠服务端 RFC 6455 Ping/Pong；仅 `error.kind === "timeout"` 时调 `forceReconnect()`）。
5. **渐进 ESLint 与 `AppCore.ts`**：`eslint.config.ts` 对核心/已迁目录启用 `projectService: true`、`@typescript-eslint/no-floating-promises`、`@typescript-eslint/no-misused-promises`（M1b：`src/networks/**`、`src/appSessions/AppCore.ts`；M2–M8 扩围；M9 覆盖全部非 legacy 核心模块）；[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L413-L440) `unhandledrejection` 豁免 `NetworkRequestError`。

### 5.2 必须保留 Push 监听的消息分类清单

| 类别 | 消息列表 |
| :--- | :--- |
| **10 个纯推送（无 `C`）** | `MsgCommonError`、`MsgCommonServerDisconnect`（`AppCore` 直订 `Networks_Manager.onPush`）、`MsgMpwCommonBroadcastGameStart`、`MsgMrrDeleteRoomByServer`、`MsgMmrDeleteRoomByServer`、`MsgAtrDeleteRoomByServer`、`MsgMailGetAllMailArray`、`MsgMailGetMail`、`MsgCampaignGetScore`、`MsgRlwLevelClearValidated`（M8 直订 `Networks_Manager.onPush` 统一处理成功与 `MsgRlwLevelClearValidatedFailed`，见 [Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/rogueLike/mains/Gateway.ts#L412-L419)） |
| **登录附带推送（9 推）** | `MsgMailGetAllMailArray`、`MsgMrrGetMaxConcurrentCount`、`MsgMrrGetBannedNormalMapIdArray`、`MsgMrrGetBootTimerDaysRange`、`MsgMmrGetMaxConcurrentCount`、`MsgMmrGetBannedNormalMapIdArray`、`MsgMmrGetBootTimerDaysRange`、`MsgBroadcastGetAllMessageIdArray`、`MsgMmGetReviewingMaps` |
| **多端/多标签页状态同步** | `MsgUserCompleteAccount`、`MsgUserSetNickname`、`MsgUserSetDiscordInfo`、`MsgUserSetSettings`、`MsgUserSetRelation`、`MsgUserSetAvatarId`、`MsgUserSetMapEditorAutoSaveTime`、`MsgUserSetCoBgmSettings`、`MsgUserSetSceneBgmSettings`、`MsgUserSetShowMedalIdArray`、`MsgUserModifyFavoriteReplayIdArray`、`MsgUserRequestEmailVerificationCode`、`MsgUserVerifyEmail`、`MsgUserSetMapRating`、`MsgUserGetPublicInfo`、`MsgUserGetBriefInfo`、`MsgGmSetUserPrivilege`、`MsgUserLogout`、`MsgMailDeleteMail`、`MsgMailSetIsNew`、`MsgReplaySetSelfRating`、`MsgCampaignValidateWar`、`MsgAtRegister`、`Msg{Mrr,Mmr}SetMaxConcurrentCount`、`Msg{Mrr,Mmr}SetBannedNormalMapIdArray`、`Msg{Mrr,Mmr}SetBootTimerDaysRange` |
| **聊天/广播/公共目录/管理** | `MsgChatAddMessage`、`MsgChatDeleteMessage`、`MsgChatUpdateReadProgress`、`MsgBroadcastGetAllMessageIdArray`、`MsgMapGetMapTag`、`MsgNormalMapGetBriefDataVersion`、`MsgReplayGetInfoVersion`、`MsgCmGetDesigningCampaignIdArray`、`MsgRmGetDesigningCampaignIdArray`、`MsgAtGetPhaseInfo`、`MsgAtGetTourneyInfo`、`MsgAtGetGlobalSettings`、`MsgAtGetFullBracketInfo`、`MsgAtGetFullMapInfo`、`MsgAtGetUserArray`、`MsgAtGetRegistrationInfo` |
| **房间与战局/时间戳同步** | `Msg{Mcr,Mfr,Ccr}GetJoinedRoomIdArray`、`Msg{Mcr,Mfr,Ccr}GetRoomStaticInfo`、`Msg{Mcr,Mfr,Ccr}GetRoomPlayerInfo`、`Msg{Mcr,Mfr,Ccr}ExitRoom`、`Msg{Mcr,Mfr,Ccr}DeleteRoom`、`Msg{Mrr,Mmr,Atr}GetJoinedRoomIdArray`、`Msg{Mrr,Mmr,Atr}GetRoomPublicInfo`、`Msg{Mrr,Mmr,Atr}SetBannedCoIdArray`、`Msg{Mrr,Mmr,Atr}SetSelfSettings` 及 6 类房间其余状态/玩家变更与删除通知；`MsgMpwExecuteWarOperation`、`MsgMpwCommonMarkGrid`、`MsgMpwCommonSetGridMarkList`、`MsgMpwCommonSetHiddenGridMarkTypeIdList`、`MsgMpwCommonGetWarTimestamp`、`MsgMpwWatchGetIncomingInfo`、`MsgMpwWatchGetOutgoingInfo`、`MsgMeGetMapDataTimestamp`、`MsgCampaignGetMapTimestamp`、`MsgRlwGetMapTimestamp` |

> **非 Push 核查**：`MsgMmReviewMap`、`MsgNormalMapGetAllEnabledBriefDataVersions`、`MsgReplayGetAllInfoVersions`、`MsgCampaignGetAllMapTimestampArray`、`MsgRlwGetAllMapTimestampArray` 均为纯 1:1 回复。

### 5.3 纯单 epoch `ReadResource` 与保持 IDB v9 `{ raw: true }` 惰性裸存（M2 起）

- **不引入 TanStack Query**：重写零依赖 [ReadResource.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/auxiliaryTypes/ReadResource.ts)（1,075 行 → ~200–250 行；零全局副作用，不导入 `DomainReadModelRegistry`）。保留 `getSnapshot`、`subscribe`/`subscribeAll`、`load`/`loadOrThrow`/`ensureLoaded`、`invalidate`/`invalidateAll`、`setData`/`updateIfPresent`/`updateOrInvalidate`、`abortPending`、`clearMemory`、`hasKey`、single-flight、`AbortController`、`hydrate` 回调、`staleTime`（默认 `Infinity`）与可选 `maxEntries` LRU；所有失效与写入共用单个 per-key `epoch`。
- **M2–M8 `git mv` 保留 `LegacyReadResource.ts`**（兼容未迁域 72 处旧调用与 4 个测试），M9 与 [CachedDataAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/auxiliaryTypes/CachedDataAccessor.ts) 一并删除。
- **`defineDomainReadResource(id, scope, options)`**：自动登记至 `DomainReadModelRegistry`，消除 83 处分散手工注册。
- **IDB v9 清理（[IndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L32-L115)、[Storage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts#L412-L426)）**：
  - **保持版本号 `9`**（防 `onblocked` 白屏），补 `database.onversionchange = () => database.close()`；
  - **删除 `Store1`/`Store2` 的 `_cache` 与 `_hasCalledGetAllData`**，由 `ReadResource` 作为唯一 L1 缓存；
  - `Store1` 增 `setMany(entries)` 与 `getAllDataDict(range?: IDBKeyRange)`（逐条 `decode` 包 `try/catch`）；`Store2.getAllDataDictForKey1` 改复合主键范围扫描 `IDBKeyRange.bound([key1, -Infinity], [key1, Infinity])`；
  - 全 19 表统一 `{ key, value, raw: true }` 惰性裸存，读取兼容旧 Gzip（`StoreSpmWarSaveSlotFullData` 去掉外层重复 Gzip，旧分支兼容双重 Gzip）；热读用 ~5 行 `yieldToMainThread(budgetMs = 12)`（`globalThis.scheduler?.yield?.()` 回退 `setTimeout(0)`，**禁用依赖 `rAF` 的 `Timer_TimerModel.checkAndCallLater()`**）；
  - `createVersionedIdbFetcher`：串联 `getVersion → readLocal → isLocalFresh → ctx.hydrate(staleLocal) → 远端拉取 → 同步捕获 userId 后 void writeLocal(...).catch(warn)`（利用 IDB 单 store 事务天然串行）。
- **`src/networks/RpcReadResource.ts`**：
  - `NormalMapBriefDataResource`（M2，~800 条）：WS 版本表 → `getAllDataDict()` + `yieldToMainThread(12)` → 按 `dataVersion !== targetVer || local.getHasMrwFogRule() == null` 算出缺口 → 按 `<= 100` 分块走 `backgroundRequestLimiter` → `Store1.setMany` 裸存（拆 `_briefDataArrayAccessor`）。
  - `ReplayInfoResource`（M6，最高 10,000 条）：WS 版本表 `[minActiveId, maxActiveId]` → `getAllDataDict(IDBKeyRange.bound(minActiveId, maxActiveId))` + `yieldToMainThread(12)` → 按 `<= 100` 分块拉取并裸存（拆 `_replayInfoArrayAccessor`）。
  - `UserPublicInfoResource`（M2）：在 `Users_Model` 内写一个 ~25 行专用 `queueMicrotask` + `<= 100` 分块函数，同时覆盖 `Users_Proxy.reqUserGetPublicInfoArray`（[AtSetInitialBracketsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/autoTourneys/mains/views/AtSetInitialBracketsPanel.ts#L265)），`afterCommit` 拆包补派 `"MsgUserGetPublicInfo"` 兼容 5 个旧面板。
- **7 处空 Barrier 拆除**：M2 拆 `NormalMapModel._briefDataArrayAccessor`；M6 拆 `RwModel._replayInfoArrayAccessor`；M7 拆 `SpmModel._dataArrayAccessor`、`MeModel._dataArrayAccessor`、`Campaigns_Mains_Provider._campaignMapRawDataArrayAccessor`；M8 拆 `RogueLike_Mains_Provider._levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`。终态：`entries = 83`、`public = 58`、`user = 25`、`ReadResource = 79`、`Barrier = 0`。

### 5.4 `Networks_Rpc`、5 个核心模块解耦、`MpwModel` 解锁矩阵与 `LegacyCommandBridge`

- 40+ 个增量补丁改为同步 `updateIfPresent` 并在 `init()` 单点 `registerCommitter`；~79 个纯透传命令不双包，直调 `Networks_Rpc.call`。
- **5 个核心模块脱离 `Notifications_Dispatcher` `Msg*` 监听（无需额外事件总线）**：
  - M2：`Users_Model.ts` 通过 `registerCommitter("MsgUserLogout", ...)` 处理登出，并向 `AppCore` 暴露显式生命周期回调（如 `setSessionLifecycleHandlers({ onLoggedIn, onLoggedOut })`）；`GameConfigs_Provider` 同理回调通知配置版本更新；`AppCore.ts` 移除 4 条 `Msg*` 通知监听。
  - M6：`WwModel.ts` 的 `MsgMpwWatchGet{Incoming,Outgoing}Info` committer 直接调用 `MultiPlayerWar_Model_MpwModel.updateOnWatch{Incoming,Outgoing}Info(data)`，移除 `MpwModel.ts` 对应通知监听。
  - M7：`SpmModel.ts` 在 `validateSrw` 命令/committer 中直接弹出 `MsgSpmValidateSrw` Toast，移除通知监听。
  - M8：`RogueLike_Mains_Provider.ts` 在 `submitLevelClear` 命令中置 `_isAwaitingValidation = true` 并 `openBlock`；`MsgRlwLevelClearValidated` 直订 `Networks_Manager.onPush` 统一处理成功与 `MsgRlwLevelClearValidatedFailed`。
- **`MpwModel` 错误解锁矩阵（M6）**：发送 `MsgMpwExecuteWarOperation` 的统一 `catch` 执行前必先校验 **`getWar() === war && war.getIsRunning() && !war.getIsEnded()`** 且 `ActionPlanner` 处于 `Requesting*` 态：`business_error` / `system_error` / `not_connected` → 立即重置回 `Idle`；`timeout` → 触发 `SyncWar(ReconnectionRequest)`（活连下自身也失败则仍重置回 `Idle`）；`SyncWar` 返回 `Synchronized` 或 `NoError` 且 `executedActionsCount === localExecuted + localCached`（[MpwModel.ts:1387](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiPlayerWar/model/MpwModel.ts#L1387)）→ 重置回 `Idle`；`disconnected` → 静默交由重连自动登录统一处理。

```ts
// ── 1. src/networks/LegacyEventSink.ts（src/internal.ts）──
export interface LegacyEventSink {
    readonly dispatch : <K extends keyof Networks_NetProtocolMap.NetResponseMap>(
        msgName : K,
        sData   : Networks_NetProtocolMap.NetResponseMap[K],
    ) => void;
}
let _sink: LegacyEventSink | null = null;
export function setLegacyEventSink(sink: LegacyEventSink | null): void { _sink = sink; }
export function emit<K extends keyof Networks_NetProtocolMap.NetResponseMap>(
    msgName : K,
    sData   : Networks_NetProtocolMap.NetResponseMap[K],
): void {
    try {
        _sink?.dispatch(msgName, sData);
    } catch (error) {
        Logger.warn(`[LegacyEventSink] dispatch failed for ${msgName}:`, error);
    }
}

// ── 2. src/networks/Rpc.ts（src/internal.ts；async apply 由 ESLint no-misused-promises 拦截）──
type MsgName = keyof Networks_NetProtocolMap.NetResponseMap;

export interface RpcCallOptions<K extends MsgName>
    extends Omit<Networks_Manager.RequestOptions, "onResponseCommit"> {
    readonly apply? : (data: Networks_NetProtocolMap.NetResponseMap[K]) => void;
}

const _migratedPushMsgSet = new Set<MsgName>(); // M1b–M8 过渡门控，M9 删除
const _responseCommitters = new Map<MsgName, (data: unknown) => void>();
const _pushEffects        = new Map<MsgName, Set<(data: unknown) => Promise<void> | void>>();
let _unsubAnyPush: (() => void) | null = null;

function _ensurePushPipeline(): void {
    if (_unsubAnyPush != null) {
        return;
    }
    _unsubAnyPush = Networks_Manager.onAnyPush((msgName, data) => {
        if ((!_migratedPushMsgSet.has(msgName)) || (Networks_NetProtocolMap.getResponseErrorCode(data) !== 0)) {
            return;
        }
        // Phase 1: 同步领域提交 -> Phase 2: LegacyEventSink -> Phase 3: 异步副作用
        const committer = _responseCommitters.get(msgName);
        if (committer != null) {
            try { committer(data); } catch (e) { Logger.warn(`[Networks_Rpc] push commit failed for ${msgName}:`, e); }
        }
        Networks_LegacyEventSink.emit(msgName, data as never);
        const effects = _pushEffects.get(msgName);
        if (effects != null) {
            for (const effect of Array.from(effects)) {
                try {
                    void Promise.resolve(effect(data)).catch((e: unknown) => Logger.warn(`[Networks_Rpc] push effect failed for ${msgName}:`, e));
                } catch (e) {
                    Logger.warn(`[Networks_Rpc] push effect threw for ${msgName}:`, e);
                }
            }
        }
    });
}

// ── 3. src/networks/LegacyCommandBridge.ts（src/internalLegacy.ts；保 LobbyTopPanel 等在屏面板）──
const LEGACY_EVENT_NAME_OVERRIDES: Partial<Record<MsgName, keyof Notifications_Mapping.Mapping>> = {
    MsgMpwCommonMarkGrid                    : "MsgMpwCommonMarkTile",
    MsgMpwCommonSetHiddenGridMarkTypeIdList : "MsgMpwCommonSetPlayerIndexesForShowMarkedGrid",
    MsgMpwCommonGetHalfwayReplayData        : "MsgMpwGetHalfwayReplayData",
    MsgSpmGetWarSaveSlotFullData            : "MsgSpmGetWarSaveFullData",
    MsgSpmGetWarSaveSlotFullDataArray       : "MsgSpmGetWarSaveFullDataArray",
    MsgMpwWatchGetOngoingWarIdArray         : "MsgMpwWatchGetOngoingWarInfos",
    MsgMpwWatchGetWatchedWarIdArray         : "MsgMpwWatchGetWatchedWarInfos",
};

export function installLegacyEventSink(): () => void {
    Networks_LegacyEventSink.setLegacyEventSink({
        dispatch : (msgName, sData) => {
            const eventName = LEGACY_EVENT_NAME_OVERRIDES[msgName] ?? (msgName as keyof Notifications_Mapping.Mapping);
            Notifications_Dispatcher.dispatch(eventName, { msg : sData } as never);
        },
    });
    return () => Networks_LegacyEventSink.setLegacyEventSink(null);
}

export function legacyModelCommand(promise: Promise<unknown>, failedEvent?: keyof Notifications_Mapping.Mapping): void {
    void promise.catch((error: unknown) => {
        if ((failedEvent != null) && (error instanceof Networks_Manager.NetworkRequestError)) {
            Notifications_Dispatcher.dispatch(failedEvent, {
                msg : error.kind === "business_error" ? error.response : undefined,
            } as never);
        }
    });
}
```

> `Networks_Rpc` 同理导出 `initPushPipeline()`、`registerPushRoute(msgName)`、`registerCommitter(msgName, apply)`（重复注册抛错）、`onPushEffect(msgName, effect)`、`clearCommittersForTest()` 与双重载 `call(...)`（内部按 `registered?.(data); apply?.(data); Networks_LegacyEventSink.emit(msgName, data);` 同步提交）。`installLegacyEventSink()` 在 `LegacyUiShell` 启动时调用，保 [LobbyTopPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/lobby/view/LobbyTopPanel.ts#L34-L44) 等在屏旧面板正常刷新。

### 5.5 27 个既有网络 `*Proxy.ts` / `*Gateway.ts` 退场处置清单

> 非网络本地网关 `src/singlePlayerWars/LocalGateway.ts` 留在 `src/internal.ts`；其余 27 个旧壳：2 个 M2 删除，25 个迁入 `src/internalLegacy.ts` 退化为 `@deprecated` 薄壳。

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
| M3 | `src/gm/model/GmProxy.ts` | `Gm_Model_GmProxy` | 迁 legacy | `AppCore.ts`（`MsgGmSetUserPrivilege` 迁 `Users_Model.init()`） |
| M4 | `src/multiCustomRoom/model/McrProxy.ts` | `MultiCustomRoom_Model_McrProxy` | 迁 legacy | `AppCore.ts`、`McrModel.ts` |
| M4 | `src/multiFreeRoom/model/MfrProxy.ts` | `MultiFreeRoom_Model_MfrProxy` | 迁 legacy | `AppCore.ts`、`MfrModel.ts` |
| M4 | `src/coopCustomRoom/model/CcrProxy.ts` | `CoopCustomRoom_Model_CcrProxy` | 迁 legacy | `AppCore.ts`、`CcrModel.ts` |
| M5 | `src/multiRankRoom/model/MrrProxy.ts` | `MultiRankRoom_Model_MrrProxy` | 迁 legacy | `AppCore.ts`、`MrrModel.ts` |
| M5 | `src/multiMatchRoom/model/MmrProxy.ts` | `MultiMatchRoom_Model_MmrProxy` | 迁 legacy | `AppCore.ts`、`MmrModel.ts` |
| M5 | `src/autoTourneys/mains/Gateway.ts` | `AutoTourneys_Mains_Gateway` | 迁 legacy | `AppCore.ts`、`AutoTourneys_Mains_Provider.ts` |
| M5 | `src/autoTourneys/rooms/Gateway.ts` | `AutoTourneys_Rooms_Gateway` | 迁 legacy | `AppCore.ts`、`AutoTourneys_Rooms_Provider.ts` |
| M6 | `src/multiPlayerWar/model/MpwProxy.ts` | `MultiPlayerWar_Model_MpwProxy` | 迁 legacy | `AppCore.ts`、25 个 `Requesting*.ts`、`WarSessionController.ts`、`MpwModel.ts` |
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
| **保留（旧面板）** | `MsgCampaignCreateWarFailed` | M7 | `CampaignCreateQuickSettingsPanel.ts`（关闭 `CommonBlockPanel`） |
| **保留（旧面板）** | `MsgRlwStartLevelFailed` | M8 | `RlwCampPanel.ts`（已判空 `data?.msg.getErrorCode()`） |
| **保留（纯推送）** | `MsgRlwLevelClearValidatedFailed` | M8 | 无 `C` 后台验算推送，直订 `Networks_Manager.onPush("MsgRlwLevelClearValidated", ...)` 处理 |
| **删除** | `MsgUserRequestEmailVerificationCodeFailed` | M2 | `UserSetEmailPanel.ts:85` 空回调 |
| **删除** | `MsgUserRequestPasswordVerificationCodeFailed` | M2 | `UserSetPasswordWithEmailPanel.ts:88` 空回调 |
| **删除** | `MsgUserLoginFailed`、`MsgUserSilentLoginFailed` | M2 | `AppCore` 自动重登走 `requestWithRetry` + `try/catch`：`business_error`（非 `ExeUserLogin_DoExecute_0004` / `ExeUserSilentLogin_0000`）调 `_resetToLogin()`；活连未登录时 `timeout`/`system_error` 调 `forceReconnect()`；`disconnected`/`not_connected` 静默等下次重连 |
| **删除** | `MsgUserSetNicknameFailed`、`MsgUserSetAvatarIdFailed`、`MsgUserSetMapEditorAutoSaveTimeFailed` | M2 | 无人监听 |
| **删除** | `MsgMcrCreateRoomFailed` | M4 | 无人监听 |
| **删除** | `MsgMcrGetRoomStaticInfoFailed`、`MsgMcrGetRoomPlayerInfoFailed` | M4 | 改由 `ReadResource` Promise reject |
| **删除** | `MsgMpwCommonContinueWarFailed`、`MsgMpwGetHalfwayReplayDataFailed`、`MsgMpwCommonGetUnitStatisticsFailed` | M6 | 无人监听 / Promise reject |
| **删除** | `MsgRlwStartRunFailed`、`MsgRlwConfirmLevelClearFailed` | M8 | 无人监听 |
| **删除** | `MsgRlwSaveWarFailed` | M8 | `SpwTopPanel.ts:326` / `SpwWarMenuPanel.ts:175` 迁 `Provider` 保留恢复逻辑 |
| **删除** | `MsgRlwSubmitLevelClearFailed` | M8 | `AutoWarOpManager.ts:175` 迁 `Provider` 保留恢复逻辑 |

> 删除每条 `Msg*Failed` 时同步移除 `src/notifications/Mapping.ts` 对应项。

---

## 6. 里程碑拆分与执行计划（M0–M9）

### 6.1 里程碑总览

| 里程碑 | 主题 | 核心交付 | 后端 `Nmh` | 前端 `send` | `ReadResource`（升级 / 删 Barrier） | 旧壳（删 / 迁） |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: |
| **M0** | Kestrel WS + `Twgs.Tests` | 沿用旧协议独立上线；`lock` 门控、两态关闭、`ArrayPool`、`PeriodicTimer`、UTC `Timer.cs` | 0 | 0 | 0 | 0 |
| **M1a** | `tw.v2` 8B 帧头与服务端入口 | 3 处 Proto + `0000–0004` + `NetEndpoints` + `NetHandlerRegistry` + `RpcReplyTarget` + 6 步守卫 + `NmhPublics` fallback + 前端传输层 | 0 | 0 | 0 | 0 |
| **M1b** | 前端同步 RPC 与 ESLint | `Retry`、`LegacyEventSink`、`Rpc`、`LegacyCommandBridge`、作用域 ESLint（*短窗口协同发布*） | 0 | 0 | 0 | 0 |
| **M2 ⭐** | 纯 `ReadResource` + IDB v9 + 样板域 | `Misc`/`User`/`NormalMap`/`Mm`（评审停靠点；`MmGetReviewingMaps` 直查库、Bug #1、写序、心跳 `15s`/`12s`） | 53 | 54 | 12 / 删 1 | 2 / 3 |
| **M3** | 社交/榜单/管理域 | `Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GM`（Bug #2/#3） | 28 | 26 | 5 / 0 | 0 / 6 |
| **M4** | 自定义/协作房间域 | `Mcr` + `Mfr` + `Ccr`（`GrainMpwManager` 开局广播解耦、Bug #6） | 45 | 45 | 12 / 0 | 0 / 3 |
| **M5** | 排位/匹配/锦标赛域 | `Mrr` + `Mmr` + `At` + `Atr`（Bug #5） | 42 | 42 | 13 / 0 | 0 / 4 |
| **M6** | 对战/观战/录像域 | `Mpw` + `Ww` + `Replay`（34 Executors 落库先于回包推送与自动行动、Bug #4/#7、`ReplayInfoResource` 分块、`MpwModel` 解锁矩阵） | 30 | 30 | 15 / 删 1 | 0 / 3 |
| **M7** | 单人/编辑器/战役域 | `Spm` + `Me` + `Campaign` + `Cm`（大包写 `60s`、原子写盘单调 `modifiedTime`） | 44 | 44 | 14 / 删 3 | 0 / 4 |
| **M8** | RogueLike 域 | `RogueLike` + `Rm`（`MsgRlwLevelClearValidated` 直订 `onPush`、原子写盘单调 `modifiedTime`） | 38 | 38 | 8 / 删 2 | 0 / 2 |
| **M9** | 最终收口与全量验收 | `StrictRequireRequestId = true`、280 条 100% 覆盖、删全部过渡层 | 0 | 0 | 0 | 0 |
| **合计** | **主线 M0–M9** | **纯 Kestrel WS `tw.v2` 大扫除闭环** | **280** | **279 + 删 1 = 280** | **79 + 删 7 = 原 86** | **2 + 25 = 27** |

### 6.2 施工与验收卡片

#### M0 · Kestrel WS 传输现代化与永久 `Twgs.Tests`（零前端改动）
- **改动**：落地 4.3（移除 TouchSocket、Kestrel `ListenAnyIP` + `Http1AndHttp2`、严格注册序与 `StoppingAsync`、`UseWebSockets(20s/15s)`、`/health`、普通 `lock` 停服门控、`BoundedChannel(512)` + 固定 `15s` 写超时 + `ArrayPool` + 两态关闭、`PeriodicTimer` 仅踢未登录连接、UTC `Timer.cs`）；建 `Twgs.Tests` 加入 `.sln`。
- **验收**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet` + `dotnet test Twgs.Tests --verbosity quiet`（覆盖分片重组与异常归还、队列背压、两态关闭不吞停服广播、未登录 `60s` 踢除而登录态不误踢、先置停服返 `503` + 双检防 TOCTOU、空载零等待停机、UTC 对齐、`updateOnLogout`、`/health == 200`）；旧客户端零改动连入验收，可独立上线。

#### M1a · `tw.v2` 8B 帧头、`NetEndpoints`、`RpcReplyTarget` 与 6 步守卫
- **改动**：`TinyWarsExternals` 落地 3.2（3 处 Proto + `ProtoGenerator` 重编跑 `publish.bat`，保留 `MessageContainerAccessor.cs` 与过渡 `createNetPacket`）与 3.3（`0000–0004`）；后端落地 4.1–4.2（`NetPacket`、`RpcReplyTarget`、正交 `INetService`、`RpcContext<TS>`、`NetHandlerRegistry` 含心跳 `(3, 1)`、非 `tw.v2` 发单帧旧 v1 断开提示、6 步守卫；**280 个旧 `Nmh*.cs` 零改动**，`NmhPublics.cs` 改为同步 `tryParseFallback`，删 `NetRequestLimiter` 487 项）；前端删 487 项并落地 5.1(1、2)。
- **验收**：核查 `publish.bat` 日志与 diff；`dotnet build` + `dotnet test Twgs.Tests`（非 `tw.v2` 收单帧断开提示、`< 8B` 丢弃、`NmhPublics` 同步解析坏包回 `0003`、`reqId == 0` 跳过 `0002`、断连不丢他端推、重复 ID 回 `0003`、`MsgCode` 错配兜底 `0002`、心跳 `(3, 1)`、`migrated ∪ fallback == AllRequestMsgCodes`）；前端 `npm run check`、适配 3 个引用 `MessageContainer.ts` 的测试（`infra-batch1`、`network-lang-store`、`notifications-dispatcher` L705）并冒烟。

#### M1b · 前端同步 RPC 底座、守卫式 Push 与作用域 ESLint
- **改动**：落地 `Retry.ts`、`LegacyEventSink.ts`、`Rpc.ts`（`_migratedPushMsgSet`、`errorCode === 0` 守卫、三阶段 Push）、`LegacyCommandBridge.ts`、`AppCore.ts`（`MsgCommonServerDisconnect` 直订 `Networks_Manager.onPush`）、`eslint.config.ts`（首期 `src/networks/**`、`src/appSessions/AppCore.ts`）；更新 `src/internal.ts` 与 `AGENTS.md` 禁手改清单。*短维护窗口内协同发布 M1a+M1b。*
- **验收**：`npm run check` + ESLint + 单测（`_migratedPushMsgSet` 防双派发、非零 `errorCode` 推送被 `Networks_Rpc` 忽略、`Disconnect` 禁重连与弹窗、非零非 `Disconnect` 推送 Toast、超时丢弃、先删 pending 再 `try/catch` 提交、`LegacyEventSink` 异常隔离、7 项 overrides、`legacyModelCommand` 全错误解锁、`internal-modules`、`app-core-bootstrap`）。

#### M2 ⭐ · 纯单 epoch `ReadResource`、IDB v9 `{ raw: true }` 与样板域【评审停靠点】
- **改动**：后端 53 个 `Misc`/`User`/`NormalMap`/`Mm` `Nmh` 迁终态 `*Handlers.cs`（`MmGetReviewingMaps` 直查库、Login 9 推、`_invalidatePublicInfoCache()`、`PhMapNormalMapBriefData` 标志位、Bug #1、`NormalMap` 删重复缓存并严格先落盘再广播）。前端落地 5.3（`git mv LegacyReadResource.ts`、纯单 epoch `ReadResource.ts`、`defineDomainReadResource`、IDB v9 删 `_cache`/范围扫描/`getAllDataDict(range)`/`yieldToMainThread()`、`RpcReadResource.ts`、`NormalMapBriefDataResource` WS `<= 100` 分块、`Users_Model` 25 行专用分块兼容 `AtSetInitialBracketsPanel`）；`AppCore` 与 `Users_Model` 迁离 `Notifications_Dispatcher` `Msg*` 监听；删 2 旧壳、3 旧壳入 `internalLegacy.ts`、拆 `_briefDataArrayAccessor`、删 7 死 `Msg*Failed`；落地 `TimerModel`（`15s`/`12s`）；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（Login 9 推、`replyAndSyncOtherTabs`、Bug #1、NormalMap 零激活与先落盘再广播）；`npm run check` + ESLint + `read-resource`/`auth-user-store`/`domain-read-models-m3`/`app-core-bootstrap` + 联调（IDB v9 零 `onblocked`、无 `_cache` 残留、`hasMrwFogRule == null` 自然覆写 `{ raw: true }`、时钟零漂移）。**停下评审并可独立上线后推进 M3–M8。**

#### M3–M8 · 按域大扫除（以 M2 实码为模板，每里程碑可独立上线）
- **M3（`Chat`/`Broadcast`/`ChangeLog`/`Mail`/`Leaderboard`/`GM`）**：28 Nmh、5 `ReadResource`、6 旧壳；修 Bug #2（先回后推）与 Bug #3（ACK 立即返回）；`MsgGmSetUserPrivilege` 迁 `Users_Model.init()`。验 `dotnet build`/`Twgs.Tests` + `npm run check`/ESLint/`chat-store`/`mail-store`/`broadcast-changelog-store`/`domain-read-models-*`。
- **M4（`Mcr`/`Mfr`/`Ccr`）**：45 Nmh、12 `ReadResource`、3 旧壳、删 3 死 `MsgMcr*Failed`；模式 B 替换 `RpcReplyTarget`；`GrainMpwManager.create{Mcw,Ccw,Mfw}AndBroadcast` 改为返回载荷保证 `Msg*StartWar` 先于开局广播；修 Bug #6。验 `Twgs.Tests`（回包顺序与 Bug #6）+ 前端检查与相关测试。
- **M5（`Mrr`/`Mmr`/`At`/`Atr`）**：42 Nmh、13 `ReadResource`、4 旧壳；模式 B 替换 `RpcReplyTarget`；修 Bug #5。验 `Twgs.Tests`（含 `exeAtSet*` 与 Bug #5）+ 前端检查与相关测试。
- **M6（`Mpw`/`Ww`/`Replay`）**：30 Nmh、15 `ReadResource`（拆 `_replayInfoArrayAccessor`）、3 旧壳、删 3 死 `MsgMpw*Failed`；`GrainMpwWar` + 34 Executors 按 4.1 修正“落库 → `reply`/`push` → 自动行动”顺序与 `_checkAndHandleAutoAction` 落库后推送，修 Bug #4/#7；`GrainReplayManager` 3 处写序与 `_encodedReplayInfoDict`；前端 `ReplayInfoResource` 范围扫描 + WS `<= 100` 分块、`WwModel` 直调 `MpwModel`、`MpwModel` 解锁矩阵、`HandleBoot` 传 `suppressErrorToast: true`、迁 25 个 `Requesting*.ts`。验 `Twgs.Tests` + `active-war-store`/`war-session-controller`/`domain-read-models-*`。
- **M7（`Spm`/`Me`/`Campaign`/`Cm`）**：44 Nmh、14 `ReadResource`（拆 3 Barrier）、4 旧壳；`Campaign` 单调 `modifiedTime` + 原子写盘后广播；前端大包写 `60_000 ms`、`MeModel`/`SpmModel` 同步捕获 `userId`、`SpmModel` 移除 `MsgSpmValidateSrw` 通知监听。验 `Twgs.Tests`（同秒单调与写序）+ `single-player-dual-wars`/`domain-read-models-*`。
- **M8（`RogueLike`/`Rm`）**：38 Nmh、8 `ReadResource`（拆 2 Barrier）、2 旧壳、删 4 死 `MsgRlw*Failed`；`RlwCampaign` 单调 `modifiedTime` + 原子写盘后广播；前端 `MsgRlwLevelClearValidated` 直订 `Networks_Manager.onPush`、迁 `SpwTopPanel`/`SpwWarMenuPanel`/`AutoWarOpManager` 失败恢复链。验 `Twgs.Tests` + `roguelike-*`/`domain-read-models-*`。

#### M9 · 最终收口与全量验收
- **改动**：切 `StrictRequireRequestId = true`；`FreezeAndValidate(true)` 校验 **280 条** WS RPC 100% 覆盖；删 `NmhPublics.cs`、`NetRequestLimiter.cs`、`MessageContainerAccessor.cs`（同步修改 `ProtoGenerator` 并重跑 `publish.bat`）、过渡 `createNetPacket`、旧 `INetService.send(...)`、前端 `send()`/`getMessageName()`/`reqId === 0` 静音/`_migratedPushMsgSet`/`LegacyReadResource.ts`/`CachedDataAccessor.ts`/`registerBarrierAccessor`；合并 `cached-data-accessor.test.mjs` 入 `read-resource.test.mjs` 并删旧文件；更新 `AGENTS.md`/`.agents/skills/`。
- **全量门禁**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet` + `dotnet test Twgs.Tests --verbosity quiet`；前端 `npm run check`、`npx eslint`（非 legacy 全覆盖）、`npm run build`、全量 `npm test`（终态 `83/58/25/79/0`、`Msg*Failed` 仅余 4 个、`src/internal.ts` 核心模块对 `Notifications_Dispatcher` `Msg*` 监听数为 `0`）。

---

## 7. 进度跟踪、启动模板与关键红线速查

### 7.1 里程碑进度跟踪表

| 里程碑 | 状态 | 备注 / 提交记录 |
| :---: | :---: | :--- |
| M0 · Kestrel WS + `Twgs.Tests` | `[ ]` | 可独立上线 |
| M1a · `tw.v2` 8B 帧头 + `NetEndpoints` + 6 步守卫 | `[ ]` | 与 M1b 短窗口协同发布 |
| M1b · 前端同步 RPC 底座、守卫式 Push 与 ESLint | `[ ]` | 与 M1a 短窗口协同发布 |
| M2 ⭐ · 纯单 epoch `ReadResource` + IDB v9 `{ raw: true }` + 样板域 | `[ ]` | 评审停靠点；可独立上线 |
| M3 · `Chat`/`Broadcast`/`ChangeLog`/`Mail`/`Lb`/`GM` | `[ ]` | 可独立上线 |
| M4 · `Mcr`/`Mfr`/`Ccr` | `[ ]` | 可独立上线；含 `GrainMpwManager` 解耦 |
| M5 · `Mrr`/`Mmr`/`At`/`Atr` | `[ ]` | 可独立上线 |
| M6 · `Mpw`/`Ww`/`Replay` | `[ ]` | 可独立上线 |
| M7 · `Spm`/`Me`/`Campaign`/`Cm` | `[ ]` | 可独立上线 |
| M8 · `RogueLike`/`Rm` | `[ ]` | 可独立上线 |
| M9 · 最终收口与全量验收 | `[ ]` | 280 条 WS RPC 100% 覆盖 |

### 7.2 新会话启动提示词模板

> 请阅读 `docs/architecture/net-request-id-and-rpc.md` 并结合根目录 `AGENTS.md` 及 `.agents/skills/`，严格按照规格执行里程碑 **M0**（只做本里程碑范围，完成后运行本里程碑验证命令并更新文档进度表）。

### 7.3 关键红线速查

1. **Kestrel 与停服**：`Program.cs` 严格按 `ServerConfigurationManager → UseOrleans → NetService/WarValidator` 注册，排空必留 `StoppingAsync`（先置 `_isStopping`，登记后双检防 TOCTOU）；仅未登录连接做 `60s` 空闲踢除，`closeGracefully()` 两态关闭排空后再关连，不吞维护广播。
2. **`tw.v2` 切流与 6 步守卫**：M1 短窗口协同切 `tw.v2`（老连接收单帧旧 v1 断开提示，不可单边回退服务端至 M0）；`< 8B` 丢弃、`flags` Bits `2..7` 恒 `0`；`NmhPublics` 必在同步接收路径解析 `cSpan`；过渡期 `0002` 兜底必守卫 `requestId > 0`。
3. **后端写序与 `GrainMpwWar`**：简单域走 `RpcContext<TS>.reply`，复杂多播域用 3 字段 `RpcReplyTarget` + `INetService.reply`/`push`；`GrainMpwWar` 必按 **落库 → `reply`/`push` → `checkAndHandleAutoActionRecursively()`** 顺序执行，`_checkAndHandleAutoAction` 须落库后推送；`NormalMap`/`Replay`/`Campaign`/`RlwCampaign` 一律先持久化/原子写盘再更新缓存与广播。
4. **前端守卫式 Push 与错误恢复**：M1b–M8 保留 `_migratedPushMsgSet` 与 `errorCode === 0` 守卫；`MsgCommonServerDisconnect`（含禁重连）与 `MsgRlwLevelClearValidated` 直订 `Networks_Manager.onPush`；`dispatchDecoded` 先删 pending 再 `try/catch` 提交；`MpwModel` 解锁与 `AppCore` 自动重登严守错误矩阵与实例/状态守卫。
5. **IDB v9 与生成/环境规则**：禁引 TanStack Query；**严禁升 IDB 版本号（保持 `9` 防 `onblocked`）**，删 `_cache`，`getAllDataDict` 逐条 `try/catch` 且禁用依赖 `rAF` 的 `checkAndCallLater()`；改 `ProtoGenerator/index.ts` 先重编 `index.js` 再跑 `publish.bat` 并核 diff；`CommonProto.proto` 禁整读、`reserved` 仅数字；禁手改生成产物；PowerShell 5.1 用 `;` 不用 `&&`/`||`；未要求勿 stage/commit。
