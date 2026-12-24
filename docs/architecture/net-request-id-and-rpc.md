# TinyWars 混合传输（Kestrel HTTP/2 + 瘦 WebSocket 8B 帧头）与全链路 RPC 改造规格与里程碑蓝图

> **文档定位**：TinyWars 跨三仓实施 **Kestrel HTTP/2 公开可缓存通道（`/api/public/*`）+ 8B 对齐瘦 WebSocket 帧头（`tw.v2`）混合传输、编译期强类型 `NetEndpoints` / `RpcContext<TS>` 静态注册、Turn 锁内有序 `RpcReplyGrainCallFilter`、前端零依赖 `ReadResource` / IDB v9 裸存、守卫式三阶段 Push 管线与 Legacy Bridge** 的唯一权威规格与 M0–M9 里程碑蓝图。
> **背景与约束**：远期将接入 **React + Tailwind** 渲染非棋盘 UI（不做 URL 路由），Egret 仅保留战局棋盘与地图预览；施工期间不并行开发其他功能。**M0**（Kestrel WS）可独立先行上线；**M1（M1a+M1b）** 支持服务端先发、客户端后发及客户端独立回滚；**M2–M8** 按域一次性重写（每个 Grain 全程只改 1 次）并独立上线；**M9** 统一退场过渡层。每里程碑独立可编译、可测、可运行；新会话结合根目录 `AGENTS.md` 与 `.agents/skills/`（`tinywars-proto-config-pipeline`、`tinywars-local-dev`）按章执行。
> **涉及仓库（同级于 `d:\Project\TinyWars\`）**：`TinyWarsExternals`（`CommonProto.proto`、`ProtoGenerator`、`ErrorCodeGenerator`）、`TinyWarsGameServerCs`（.NET 10 + Orleans 9.1.2 单进程 co-hosted Silo + 永久 xUnit 工程 `Twgs.Tests`）、`TinyWarsClientInVite`（Vite 8 + TypeScript 6 ESM）。

---

## 1. 核心架构不变量（Non-Negotiable Invariants）

1. **混合传输分层（`/api/public/*` + Kestrel WS `tw.v2`）**：仅将带版本戳/不可变的公开大载荷与无推送纯榜单迁至 HTTP/2 `/api/public/*`（M1a 装好中间件底座，M2–M8 分域开放）；6 个强实时 Push / 无版本戳 / 组合查询接口与 11 个私有读留守 Kestrel WS，取消 `/api/private/*` 与 `httpAccessToken`。M1a 借 `Sec-WebSocket-Protocol: tw.v2` 切至 8B 帧头，并在 `NetClientConnection` 边界保留 ~30 行 Wire-Level v1 适配兼容 M1a–M8 过渡期（支持服务端先发与客户端独立回滚）(见 3.1、4.3、4.4.2)。
2. **8 字节瘦帧头、单份规范 `MsgXxx.S` 缓存与单一不可变 `NetPacket`**：所有 `tw.v2` WS 帧统一为 `[uint32 requestId][uint16 msgCode][uint8 flags][uint8 reserved][protobuf]`，`MessageContainer` 仅作 `msgCode` 注册表，`flags` Bits `2..7` 恒为 `0`（零自定义帧内压缩与前端主线程解压）。12 个缓存 Grain（18 处缓存）仅存单份原始 `MsgXxx.S` `ReadOnlyMemory<byte>` 供 HTTP/2 与 WS 共享复用（所有供 HTTP/2 调用的 Grain 只读方法必以 `[Immutable]` 包装类型如 `PublicHttpPayload` / `Immutable<ReadOnlyMemory<byte>>` 返回并标注 `[ReadOnly]`，防 Orleans 9 隐式深拷贝至 LOH）；全链路仅用不可变 `NetPacket`，取消 `PooledPacket` 与引用计数；如需私有大快照下行压缩仅用 Kestrel 原生 RFC 7692 `permessage-deflate` + 逐帧 `DisableCompression` (见 3.1–3.2、4.1、4.3–4.4、4.6)。
3. **100% Grain Turn 锁内构造期编码 `RpcResult<TS>` + 有序 `RpcReplyGrainCallFilter`**：彻底去除 Grain RPC 回包上的 `connectionId`、`RpcReplyTarget`、`INetService` 回包耦合及委托反射（仅保留会话生命周期与主动广播推送）。全部 Grain RPC 统一返回 `Task<RpcResult<TS>>`，构造瞬间即在 Turn 锁内同步编码为不可变 `NetPacket`（防跨线程泄漏与跨 Schema 错包）。Filter 与 Step 10 共享 `INetService.emitRpcResult`，通过全请求统一的 `DispatchSeq` 原子认领唯一发包权且与发起连接存活解耦，严格保证 `reply → syncOtherTabs → pushes` 且断连不丢推 (见 4.1–4.2、4.5)。
4. **`ProtoGenerator` 强类型 `NetEndpoints` + 泛型 `RpcContext<TS>` + M1a–M8 零二次重写**：服务端仅生成极简 `NetEndpoints.Generated.cs`，各域 `*Handlers.cs` 以 `Func<TC, RpcContext<TS>, Task<RpcResult<TS>>>` 静态注册，由 C# 编译期封死 `msgCode`/`TC`/`TS` 错配（Bug #5/#7）、漏返与错返；`FreezeAndValidate()` 做启动期与（M9 起）100% 覆盖校验。M1a–M8 未迁移域与 18 个 HTTP 已覆盖只读 WS 请求端暂走 `NmhPublics` fallback，保持 280 个旧 `Nmh*.cs` 零二次重写，M9 统一收口剩余 262 条 WS RPC (见 3.2、4.3)。
5. **单原子停机门控、精确字节预算背压、固定写超时、UTC 时钟与永久 `Twgs.Tests`**：M0 迁至 Kestrel 原生 `WebSocket`，严格按 `ServerConfigurationManager → UseOrleans → NetService/WarValidator` 注册（排空留在 `StoppingAsync`），使用 `long _gateState` 单原子门控、`PeriodicTimer`（仅未登录连接 `60s` 空闲踢除，登录态交 RFC 6455 Ping/Pong）、`BoundedChannel(512)` + `_queuedBytes` 16 MB 双重背压、固定 `15s` WS 写超时与直读 UTC 的 `Timer.cs`；长期维护 `Twgs.Tests` (见 4.3–4.4)。
6. **前端纯净传输层、单飞心跳探活与写超时统一丢弃**：`Networks_Manager` 对 `LegacyEventSink` 与业务消息名零依赖，仅保留 `MsgCommonServerDisconnect` 传输级禁重连拦截（因该帧恒带非零 `ServerDisconnect0001`，`AppCore` 直接经 `Networks_Manager.onPush` 订阅弹窗，不入 `Networks_Rpc` 成功管线；其余非零 `errorCode` `FrameKind.Push` 仍由 `Networks_Manager` 触发 `onServerError` Toast）与 `onAnyPush` 钩子；分层超时 `15s`/`30s`/`60s`，超时统一删除并零解码丢弃迟到回包（无 `_lateWriteReqIds` 与写专属反向探活钩子），半开死链由 `TimerModel` 的 `10s`/`4s` 单飞心跳 + HoL 防护检测；`MpwModel` 在 `catch` 中按完整错误矩阵解锁 `ActionPlanner` (见 5.1、5.4)。
7. **不引入 TanStack Query：纯 `ReadResource` + `transport` 隔离 + 保持 IDB v9 全表 `{ raw: true }`**：坚持 ~250 行零依赖 `ReadResource.ts`（M2 `git mv` 旧版为 `LegacyReadResource.ts` 兼容 M3–M8），上层 `defineDomainReadResource` 按 `transport: "ws" | "http-public"` 隔离断线/登出中止，双 epoch（`invalidateEpoch` / `writeEpoch`）既支持失效摘除全部在途，又保证 Push 写入不吞掉显式 `force: "restart"`。保持 IDB 版本 `9`（防 `onblocked` 白屏），彻底删除 `Store1`/`Store2` `_cache`，全部 19 表统一 `{ raw: true }` 惰性裸存并兼容读取旧 Gzip（零 CAS 原地升级代码），配合 `yieldToMainThread()` 分帧解码；M2 `StoreNormalMapBriefData` 借 `hasMrwFogRule != null` 首日自然全量覆写，M6 `StoreMpmFullReplayInfo` 借 `getAllDataDict(range, { rawOnly: true })` 零解压跳过活跃窗口旧 Gzip 并一次性走 CDN `info-bucket` 重同步 (见 5.3)。
8. **守卫式三阶段 Push 管线、`onCommitted` 核心解耦与全错误解封 Legacy Bridge**：`Networks_Rpc` 通过 `onAnyPush` 驱动三阶段管线（M1b–M8 受 `_migratedPushMsgSet` 门控，Phase 1/2 前必查 `getResponseErrorCode(data) === 0`，失败走 `onPushError`）；`src/internal.ts` 核心模块跨模块订阅（Response + Push）统一走 `Networks_Rpc.onCommitted`，彻底脱钩 `LegacyEventSink` / `Notifications_Dispatcher` `Msg*` 事件；`SyncApply` 与 ESLint 静态封死 `async apply`；`LegacyEventSink.emitCommitted` 隔离异常；~79 个纯透传命令不双包，`LegacyCommandBridge` 维护 7 项 `LEGACY_EVENT_NAME_OVERRIDES` 并在任意 `NetworkRequestError` 下派发 `failedEvent` (见 5.4–5.6)。

---

## 2. 跨端通信架构图

```mermaid
flowchart LR
    subgraph Client["TinyWarsClientInVite (TS 6 + Vite 8)"]
        direction TB
        ReactOrApp["React / AppCore\n(async/await + ESLint;\ndirect call for pass-through)"]
        LegacyPanel["Legacy Egret Panels\n(0 edits across 123 files)"]
        LegacyBridge["LegacyCommandBridge + 25 Thin Facades\n(internalLegacy.ts; 7 overrides;\nowns 3 Msg*Failed)"]
        Model["Domain *Model / *Provider + *Commands.ts\n(sync applyMsgXxx + invalidateEpoch/writeEpoch;\ndecoupled onPushEffect)"]
        Rpc["Networks_Rpc\n(_migratedPushMsgSet M1b-M8;\nerrorCode==0 + onPushError;\nonCommitted + 3-phase Push pipeline)"]
        EventSink["Networks_LegacyEventSink\n(internal.ts; try/catch isolated)"]
        RpcRes["Networks_RpcReadResource\n(defineDomainReadResource + transport;\ncreateBatchLoader 0ms;\nsnapshot / versions + info-bucket)"]
        ReadRes["Pure ReadResource.ts (79)\n(0-dep; git mv Legacy M2-M8;\nbounded L1 LRU; write-behind;\nIDB v9 raw:true (no CAS/_cache))"]
        Retry["Networks_Retry\n(0000/0001/0005/429;\nlimiter = 16)"]
        HttpCli["HttpClient.ts (M1a+)\n(/api/public/* GET only;\nno auth/cookies; AbortSignal RST_STREAM)"]
        NM["Networks_Manager + NetProtocolMap\n+ WebsocketConnection (tw.v2)\n(8B frame; onAnyPush; 15/30/60s discard;\nDisconnect->no reconnect; HoL state;\nforceReconnect; DEV Inspector)"]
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
        PublicHttp["Kestrel HTTP/2 /api/public/* (M2-M8)\n(Unconditional ACAO:* + Retry-After; 2-tier 429;\nCF Cache Rule; weak ETag; bounds guards;\nbrief-snapshot / info-bucket(?v=hash) / raw LRU;\n4 Leaderboards; CoStatistics)"]
        WS["NetService.HandleWebSocketAsync\n(tw.v2 negotiate; wire v1 M1a-M8;\n10-step guard & DispatchSeq)"]
        Registry["NetEndpoints.Generated.cs\n+ NetHandlerRegistry\n(O(1) array; compile-time TC/TS;\nNmhPublics fallback M1a-M8;\nM9: 262 WS RPCs)"]
        Filter["RpcReplyGrainCallFilter\n(100% Grain RPCs via dispatchAsync;\nRemove RequestContext before Invoke;\nMsgCode check -> emitRpcResult)"]
        Grains["~20 *Handlers.cs + 37 Grains\n(0 RpcReplyTarget in Grains;\nRpcResult(TS) encodes in Turn;\n34 War Executors M6)"]
        Reply["INetService.emitRpcResult / push\n(DispatchSeq TryRemove claim;\nreply skip != drop pushes;\nsingle immutable NetPacket)"]
        Pump["NetClientConnection\n(native WS; _closeState 4-state;\nChannel(512) + _queuedBytes 16MB;\nfixed 15s timeout; local rent >4KB;\noptional permessage-deflate)"]
        Cache[("12 Grains / 18 Caches\nSingle canonical MsgXxx.S raw\nReadOnlyMemory(byte) / [Immutable] zero-copy")]
        WS --> Registry --> Grains
        Grains -.->|"in-turn emit via Filter (100%)"| Filter
        Filter --> Reply
        Reply --> Pump
        WS -->|"SystemError / guard fallback"| Pump
        Cache --> Grains
        Cache --> PublicHttp
        PublicHttp -->|"snapshot/bucket / single SQL / Grain"| Grains
    end

    HttpCli <-->|"HTTP/2 + application/x-protobuf\n(edge br/gzip; public / no auth)"| PublicHttp
    NM <-->|"WS 8B frame (tw.v2)\n[4B reqId][2B msgCode][1B flags][1B rsv][C/S]"| WS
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
- **协议协商切流（`Sec-WebSocket-Protocol: tw.v2`）与回滚约束**：
  - M1a 客户端沿用原 `serverUrl` 以 `new WebSocket(url, "tw.v2")` 发起握手；Kestrel 检测到 `"tw.v2"` 时调 `AcceptWebSocketAsync("tw.v2")` 并置 `isV2 = true`，走 8B 帧头管线。
  - M1a–M8 期间未携带 `"tw.v2"` 的老客户端（`isV2 = false`）由 `NetClientConnection` 边界 ~30 行 Wire-Level v1 适配无分配解包/封装并汇入同一条 10 步管线（详见 4.3；因 `Utils.cs` 中 `MessageContainer.createNetPacket()` 已重定向为解包裸 `MsgXxx.S`，不能走旧 `NmhPublics` v1 包装帧路径）。切稳后改为发送旧格式 `MsgCommonServerDisconnect` 提示刷新并优雅关连，M9 删除适配。
  - **回滚约束（RFC 6455）**：客户端发 `tw.v2` 后若服务端未回显该头，浏览器会直接断开握手——因此支持**服务端先发、客户端后发及随时回滚客户端**，不支持客户端已发 `tw.v2` 时单边把服务端回退至 M0。
- **取消自定义 WS 帧内压缩与缓冲池引用计数**：
  - 公开可缓存域卸载至 HTTP/2 `/api/public/*`（离主线程 `br`/`gzip` + `AbortSignal` `RST_STREAM`），其余实时/组合接口与 11 个私有读留守 Kestrel WS（详述见 4.4.2）。
  - 私有读均为 1:1 单播，无需 `PooledPacket` 或引用计数（`SpmSave` 库内本就为压缩字节），`> 4 KB` 帧仅在 `SendLoopAsync` 局部 `ArrayPool<byte>.Shared.Rent` + `try/finally Return`（见 4.3）。
  - 若实测私有大快照下行带宽成为瓶颈，则开启 Kestrel 原生 RFC 7692 `permessage-deflate`（`WebSocketAcceptContext { DangerousEnableCompression = true, DisableServerContextTakeover = true }`）并按帧设置 `WebSocketMessageFlags.DisableCompression`：**对 `< 4 KB` 小帧与含敏感凭据帧（`MsgUserLogin`、`MsgUserSilentLogin`、`MsgUserRegister`、`MsgUserSetPassword`、`MsgUserResetPasswordWithEmail`、`MsgUserCompleteAccount`）强制禁用压缩（防 CRIME/BREACH 且零 CPU 开销），仅对 `>= 4 KB` 非敏感快照开启压缩**。
- **帧长守卫**：`isV2 == true`（及客户端）收到 `< 8` 字节二进制帧丢弃；M1a–M8 `isV2 == false` 的旧 v1 帧（空/默认 `C` 仅 4–5 字节）须先判 `isV2` 再按 **`span.Length < 2`** 放行给 Wire-Level v1 解包器（详见 4.3）。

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
   - 生成 `s.toNetPacket()` 与 **M1a–M8 过渡期 `MessageContainer.createNetPacket()` 重定向实现**（保留 `Twgs.Common/src/proto/Utils.cs` 既有扩展方法名并标 `[Obsolete]`，内部提取 `(msgCode, innerS.ToByteArray())` 构造 `NetPacket`，使既有调用点零改动编译通过，M9 随 `MessageContainerAccessor.cs` 一并删除）。
   - **不生成** `TypedPacket<TS>`、`toTypedPacket()`、`NetResponseMeta<TS>`、`[ModuleInitializer]` 或 `NetProtocolMeta`（编译期类型安全由 `NetEndpoint<TC, TS>` + `RpcContext<TS>` 保证）。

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

**推进策略**：按第 6 章执行——`M0`（Kestrel WS + `Twgs.Tests`，独立上线）→ `M1a`/`M1b`（`tw.v2` 切流、Wire-Level v1 适配、`NetEndpoints`/`RpcContext<TS>`/`RpcResult<TS>`、`NmhPublics` fallback、HTTP/2 `/api/public/*` 底座与前端 RPC 底座）→ `M2–M8`（每域一次性重写为终态 Grain + `*Handlers.cs` 并同步开放该域 `/api/public/*`，每个 Grain 只改 1 次）→ `M9`（退役 18 个 HTTP 已覆盖纯只读 WS 请求端，剩 262 条 WS RPC 100% 覆盖并清理过渡层）。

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

   /// <summary>纯领域推送目标类型（Grain 不持有 connectionId）。</summary>
   public enum PushTargetKind : byte {
       RequesterConnection,
       User,
       Users,
       BroadcastAll,
       BroadcastUsersOnly,
   }

   /// <summary>纯领域推送指令：以 PushTargetKind 消除互斥字段，RequesterConnection 仅推发起连接，其余按 ExcludeRequesterConnection 排除发起连接。</summary>
   [Immutable]
   [GenerateSerializer]
   public readonly record struct PushInstruction(
       [property: Id(0)] PushTargetKind      TargetKind,
       [property: Id(1)] NetPacket           Packet,
       [property: Id(2)] int?                TargetUserId               = null,
       [property: Id(3)] ImmutableArray<int> TargetUserIds              = default,
       [property: Id(4)] bool                ExcludeRequesterConnection = false
   ) {
       public static PushInstruction ToRequesterConnection(NetPacket packet)
           => new(PushTargetKind.RequesterConnection, packet);
       public static PushInstruction ToUser(int userId, NetPacket packet, bool excludeRequesterConnection = false)
           => new(PushTargetKind.User, packet, TargetUserId: userId, ExcludeRequesterConnection: excludeRequesterConnection);
       public static PushInstruction ToUsers(ImmutableArray<int> userIds, NetPacket packet, bool excludeRequesterConnection = false)
           => new(PushTargetKind.Users, packet, TargetUserIds: userIds, ExcludeRequesterConnection: excludeRequesterConnection);
       public static PushInstruction ToAll(NetPacket packet, bool excludeRequesterConnection = false)
           => new(PushTargetKind.BroadcastAll, packet, ExcludeRequesterConnection: excludeRequesterConnection);
       public static PushInstruction ToAllUsers(NetPacket packet, bool excludeRequesterConnection = false)
           => new(PushTargetKind.BroadcastUsersOnly, packet, ExcludeRequesterConnection: excludeRequesterConnection);
   }

   /// <summary>供 RpcReplyGrainCallFilter 与 Step 10 共享 emitRpcResult 统一有序发包的非泛型接口（零委托、携带不可变 NetPacket 供校验 MsgCode 防跨 Schema 错包）。</summary>
   public interface IRpcEmitResult {
       NetPacket                       Packet              { get; }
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
       public static RpcResult<TS> AlreadyReplied { get; } = new(default, isAlreadyReplied: true);

       [Id(0)] public NetPacket                        Packet              { get; init; }
       [Id(1)] public int?                             SyncOtherTabsUserId { get; init; }
       [Id(2)] public ImmutableArray<PushInstruction>  Pushes              { get; init; }
       [Id(3)] public bool                             IsAlreadyReplied    { get; init; }

       [SerializationConstructor]
       public RpcResult(
           NetPacket                       packet,
           int?                            syncOtherTabsUserId = null,
           ImmutableArray<PushInstruction> pushes              = default,
           bool                            isAlreadyReplied    = false
       ) {
           this.Packet              = packet;
           this.SyncOtherTabsUserId = syncOtherTabsUserId;
           this.Pushes              = pushes;
           this.IsAlreadyReplied    = isAlreadyReplied;
       }
   }

   /// <summary>RpcResult&lt;TS&gt; 工厂方法（覆盖全部 3 类 Grain 用法；MsgCode 由 ProtoGenerator 生成的 NetMsgCodeOf&lt;TS&gt; 零反射注入）。</summary>
   public static class RpcResult {
       /// <summary>① 非缓存读、单目标命令及无后续推送的错误响应（~75%）：Grain Turn 内同步编码为不可变 NetPacket，零跨线程对象共享。</summary>
       public static RpcResult<TS> Ok<TS>(TS response) where TS : class, IMessage<TS>
           => new(new NetPacket(NetMsgCodeOf<TS>.Value, response.ToByteArray()));

       /// <summary>② 12 个缓存 Grain：直传已缓存的规范 MsgXxx.S 原始字节（或已有 NetPacket），零重编码。</summary>
       public static RpcResult<TS> FromPreEncoded<TS>(ReadOnlyMemory<byte> rawPayload) where TS : class, IMessage<TS>
           => new(new NetPacket(NetMsgCodeOf<TS>.Value, rawPayload));

       public static RpcResult<TS> FromPreEncoded<TS>(NetPacket packet) where TS : class, IMessage<TS>
           => new(packet);

       /// <summary>③ 多标签页同步写、多人/严格序写与需发纠偏推送的错误响应（如 GrainAutoTourney.exeAtRegister）：Turn 内编码后由 Filter 保证 reply → syncOtherTabs → pushes 严格有序；无后续推送的错误响应直接调 Ok(err)。</summary>
       public static RpcResult<TS> WithPushes<TS>(
           TS                              response,
           int?                            syncOtherTabsUserId = null,
           ImmutableArray<PushInstruction> pushes              = default
       ) where TS : class, IMessage<TS>
           => new(new NetPacket(NetMsgCodeOf<TS>.Value, response.ToByteArray()), syncOtherTabsUserId, pushes);
   }
   ```
   - **构造期编码与 `Immutable<T>` 边界**：`RpcResult.Ok` / `WithPushes` 在 Grain `return` 时（Turn 锁内）完成单次 `ToByteArray()`（零额外开销），带来 3 项收益：
     - ① 封死非 Filter 调用方（HTTP 端点、另一 Grain、单测）误读活可变 Protobuf 引用（如 [GrainRlwUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/RogueLike/GrainRlwUser.cs#L91-L103) 直挂 `this._rlwWorldSave`、[GrainNormalMap.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/NormalMaps/GrainNormalMap.cs#L770-L778) 直挂内部子字段）；
     - ② Grain 内部组合复用（如 [GrainAutoTourney.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/AutoTourneys/GrainAutoTourney.cs#L718-L768) 调 `exeAtGetRegistrationInfo`、[GrainUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L1081-L1083) 调 `exeUserGetPublicInfo`）可直接把 `res.Packet` 拼入 `PushInstruction`；
     - ③ 引入官方 `Microsoft.Orleans.Serialization.Protobuf 9.1.2`（`builder.Services.AddSerializer(sb => sb.AddProtobufSerializer())`）后仅需服务大入参 `Immutable<TC>`（如 `WoContainer`、`MsgMcrCreateRoom.Types.C`、`SpmSave`/`MeMapData`/`RlwSave`），不牵连出参 `MsgXxx.Types.S`。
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
     > **关键约束**：`context.Invoke()` 抛异常时 Filter 直接冒泡（不发包，由 Handler 兜底回 `0001`）。`ctx.dispatchAsync(() => grain.exeXxx(...))` **仅允许包裹单次目标 Grain 调用**（前置校验与早退先于 `dispatchAsync` 直接 `return RpcResult.Ok(err)`）；即使 lambda 内早退，Step 10 仍经共享 `emitRpcResult` 补发一次，消除 `0002` 漏回包；若误调返回 `RpcResult<TOther>` 的辅助 Grain，`MsgCode == ExpectedMsgCode` 校验拦截跨 Schema 错包。单测直调 Grain（`target == null`）时 Filter 完全透明。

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
   - **Push-only**（恒发 `requestId = 0, FrameKind.Push`）：`push(in ConnectionIdType, NetPacket)`、`push(int userId, NetPacket, excludeConnectionId?)`、`push(in IEnumerable<int>, NetPacket, excludeConnectionId?)`、`pushBroadcast(NetPacket, bool usersOnly, excludeConnectionId?)` 及泛型 **`pushAsync<TS>(..., Task<RpcResult<TS>>, ILogger)`**（`UserHandlers` 登录 9 推可直接包裹已迁移纯返回 Grain 调用，M3/M5 随 `Mail`/`Broadcast`/`Mrr`/`Mmr` 迁移接入（`MmGetReviewingMaps` 已于 M2 下沉至 `MmHandlers` 直查 `StoreForMapEditorData`，不再经 `GrainNormalMapManager(0)`）；保留 `Task<NetPacket>` 重载供过渡期/未迁移场景）。
   - **显式有序 Reply 与共享发包入口**：
     - `bool emitRpcResult(in RpcReplyTarget target, IRpcEmitResult emit)`（Filter 与 Step 10 共用，**将唯一发包权认领与发起连接存活彻底解耦**）：
       1. 先校验 `!emit.IsAlreadyReplied` 且 `emit.Packet.MsgCode == target.ExpectedMsgCode`；
       2. 通过 **`_pendingEmitDispatches.TryRemove(target.DispatchSeq, out _)`** 原子认领本次派发的唯一发包权（若为 `false` 直接返回 `false`，数学上保证 Filter 与 Step 10 绝不双发/双推）；
       3. 尽最大努力向发起连接执行 `reply(target, emit.Packet)`（`target.RequestId > 0` 且连接仍存活时 `tryMarkReplied` 并以 `FrameKind.Response` 入队；`target.RequestId == 0` 过渡期直接以 `FrameKind.Push` 入队）——**若发起连接已断开导致 `reply` 跳过，绝不中断后续推送**（避免玩家在 DB 落库期间断线导致对手棋盘/房间/其他标签页永久失步）；
       4. 无条件继续执行 `if (emit.SyncOtherTabsUserId is int uid) push(uid, emit.Packet, excludeConnectionId: target.ConnectionId)` → 遍历 `emit.Pushes` 按 `PushTargetKind` 分派（`RequesterConnection` 仅在连接仍存活时调 `push(target.ConnectionId, p.Packet)`；`User`/`Users`/`BroadcastAll`/`BroadcastUsersOnly` 按 `p.ExcludeRequesterConnection` 排除 `target.ConnectionId`）。
     - `bool replyNow(in RpcReplyTarget target, NetPacket packet)`（仅早发编排如 Login 使用）：先原子认领 `_pendingEmitDispatches.TryRemove(target.DispatchSeq, out _)`，再调用 `reply(target, packet)`。
     - `bool reply(in RpcReplyTarget target, NetPacket packet)`：先做 `O(1)` 校验 `packet.MsgCode == target.ExpectedMsgCode`；`target.RequestId > 0` 时原子调 `connection.tryMarkReplied(target.RequestId)` 后以 `FrameKind.Response` 入队 `_sendChannel`（已回包或已关连静默返 `false`）；`target.RequestId == 0`（M1–M8 旧 `send()` 与 v1 客户端过渡路径）跳过 `tryMarkReplied(0)` 并以 `FrameKind.Push` 入队 `_sendChannel`（`DispatchSeq` 认领已统一覆盖全部请求，M9 仅删 `requestId == 0` 过渡分支而保留 `DispatchSeq`）。

### 4.2 终态统一 `Task<RpcResult<TS>>` Grain 契约与 34 个战局执行器

全部 280 个处理器与 37 个 Grain 终态彻底脱钩 `connectionId`、`RpcReplyTarget` 与 `INetService` **RPC 回包耦合**（`GrainUser` 仅保留 `tryAddUserConnection`/`kickConnections` 等会话生命周期方法；**服务端主动广播/定时/后台推送**如 `GrainNormalMapManager` 版本/标签广播、`GrainReplayManager` 版本广播、`GrainCampaign`/`GrainRlwCampaign` 时间戳广播、`GrainMpwWar` 后台自动行动与终局广播继续使用 `INetService.push` / `pushBroadcast`）。全部 Grain RPC 统一返回单一泛型 **`Task<RpcResult<TS>>`**（构造期已编码为不可变 `NetPacket`），按 3 种工厂方法区分场景：

- **① 非缓存读、单目标命令及无后续推送的错误响应（~75%）**：返回 `RpcResult.Ok(s)`，由 Filter 在 Turn 锁内零重编码 `reply`（消除 `burst=2` 乱序）。
- **② 12 个缓存 Grain（18 处缓存）**：仅存单份规范 `MsgXxx.S` 原始字节（供 HTTP/2 直出与 WS 共享），返回 `RpcResult.FromPreEncoded<TS>(rawBytes)`。
- **③ 多标签页同步写、多人/严格序写与需发纠偏推送的错误响应（~20%，~55 个，含原 `[SyncOtherTabs]`、房间、聊天、`GrainAutoTourney`、`GrainMpwWar`）**：返回 `RpcResult.WithPushes(s, syncOtherTabsUserId, pushes)`，由 Filter 原子完成 `reply → syncOtherTabs → pushes`（无后续推送的错误分支直接返回 `RpcResult.Ok(err)`；需附带纠偏推送的错误分支如 `GrainAutoTourney.exeAtRegister` 的 `0002`/`0004`/`0005` 仍通过 `WithPushes` 保留 `PushInstruction.ToRequesterConnection(...)`；`GrainAutoTourney.exeAtDeleteUser`、`GrainCampaign.exeCmCreateCampaignMap` 与 `GrainRlwCampaign.exeRmCreateLevel` 同样使用 `PushInstruction.ToRequesterConnection(...)`）。
  - **原 `[SyncOtherTabs]`（~25 个）**：如 `NmhUserSetNickname` 下沉为 `GrainUser.exeUserSetNickname(string nickname)`（失败直接返回 `RpcResult.Ok(err)`，成功返回 `RpcResult.WithPushes(s, syncOtherTabsUserId: this._userId)`），杜绝同端连点与跨标签页乱序。
- **M4 房间开局广播解耦（`GrainMpwManager`）**：`GrainMpwManager.create{Mcw,Ccw,Mfw}AndBroadcast` 去掉 `connectionId` 参数并返回 `MsgMpwCommonBroadcastGameStart` 推送载荷，由 `Grain{Mcr,Ccr,Mfr}Room.exeStartWar` 统一返回 `RpcResult.WithPushes(Msg*StartWar.S, pushes: [PushInstruction.ToUsers(..., broadcastGameStart)])`，解耦 M4/M6 并保证 `StartWar` 回包严格先于开局广播。

**34 个战局操作执行器（`Common.postProcessMpwWarOperation`，M6）**：
- `MessageCreator` 返回 `MsgMpwExecuteWarOperation.Types.S`；删除 `Executor.sendResponseForError`（错误直接返回带 `WarId` 的失败 `RpcResult.Ok<MsgMpwExecuteWarOperation.Types.S>(errWithWarId)`，顺带修复 Bug #4）。
- `GrainMpwWar.exeMpwExecuteWarOperation(int requesterUserId, Immutable<WoContainer> actionContainer)` 返回 `Task<RpcResult<MsgMpwExecuteWarOperation.Types.S>>`（彻底去掉 `string connectionId`！）。
- `postProcessMpwWarOperation` 不再落库前直调 `netService.push`，返回 `(HalfwayActions, RequesterReply, PlayerPushes)`（`PlayerPushes` 使用 `ExcludeRequesterConnection: true` 排除发起连接，迷雾视角 `requesterReply` 即使离线也生成）。
- **非 RPC 自动行动须在落库后自行推送**：`GrainMpwWar._checkAndHandleAutoAction()`（[GrainMpwWar.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Wars/GrainMpwWar.cs#L1171-L1182)，覆盖 Bot、回合切换、Boot、战局事件等后台自动行动）同样走 `postProcessMpwWarOperation`；改为纯返回后，**必须在 `_checkAndStoreOperationData` + `_updateBriefInfoAndStoreWarData` 落库完成之后自行遍历 `PlayerPushes` 调用 `this._netService.push(...)`**（同时修复旧代码落库前推送的隐患），防止后台自动行动停止向玩家推送。
- **无需委托回调**：因为 `GrainMpwWar` 非 `[Reentrant]`，且 Filter 在 `await context.Invoke()` **之前**已移除 `RequestContext`，只需在 `exeMpwExecuteWarOperation` 的 `return RpcResult.WithPushes(...)` **之前**调用：
  ```csharp
  _ = this.AsReference<IGrainMpwWar>().checkAndHandleAutoActionRecursively();
  return RpcResult.WithPushes(requesterReply, pushes: playerPushes);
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
     - **M1a 不改动 280 个旧 `Nmh*.cs` 文件**！仅对 `NmhPublics.cs`（346 行）做一次性简单替换：把 `handle(..., MessageContainer msg)` 改为 **`tryParseFallback(ushort msgCode, ReadOnlySpan<byte> cSpan, out Func<Task>? runFallback)`**，内用 `switch (msgCode)` 在 `RunReceiveLoopAsync` 同步路径内完成 `MsgXxx.Types.C.Parser.ParseFrom(cSpan)` 并封装可执行委托（严禁将 `ReadOnlySpan<byte>` 传入 `async` 边界或引用复用接收缓冲）。
     - Step 6 查 `NetHandlerRegistry.TryGet(msgCode)` 未命中时，先查全局桶（`0001`）再同步调 `NmhPublics.tryParseFallback(...)`（失败回 `0004`），将生成的委托交给 Step 10 托管执行（~10 行代码，保持旧 `NetRequestLimiter` 与旧行为零变化）。
     - **M2–M8** 每迁一个域，**直接把该域 `Nmh*.cs` 一次性重写为终态纯返回 `*Handlers.cs`** 并调用 `reg.Map(...)`，当场删除该域旧 `Nmh*.cs`、`NmhPublics.cs` 对应 `case` 及 `NetRequestLimiter.cs` 中该域条目；**已完全迁至 HTTP/2 `/api/public/*` 的 18 个纯只读 WS 请求端**在 M2–M8 暂留 `NmhPublics` fallback 兼容 v1 客户端（不重复重写进 `*Handlers.cs`；M2 中 `NmhNormalMapGetBriefData*` 改调 `GrainNormalMapManager`，`NmhMapGetRawData` 因 `GrainNormalMap` 删除 `_encodedMsgMapGetRawData` 而直接复用共享 `NormalMapRaw` LRU / `getEncodedMapRawData()`）；**M9** 退役这 18 个 WS 入口并删除空壳 `NmhPublics.cs` 与 `NetRequestLimiter.cs`。

2. **`NetClientConnection`（`Twgs.MainServer/src/Net/NetClientConnection.cs`，原生 `WebSocket`）**：
   - 直持 `WebSocket`、`bool isV2`（Handshake 是否协商出 `tw.v2`）、`connectionId`（`Guid.NewGuid().ToString("N")`）、`ipAddress`（`RemoteIpAddress?.ToString() ?? ""`）。
   - **M1a–M8 传输边界 ~30 行 Wire-Level v1 编解码适配（仅 `isV2 == false`，M9 删除）**：实查 `CommonProto.proto` 全部 292 个 `MsgXxx` **100% 满足 `C c = 1; S s = 2;`（0 例外）**；适配无分配、零 `MessageContainer` 对象，使老客户端（常驻页、CDN 旧缓存、APK `window.TW_APK_INJECT`）在已迁移/未迁移域及广播下均零故障运行：
     - **v1 入站（~15 行）**：`CodedInputStream` 读外层字段号得 `msgCode = tag >> 3`、再读内层 field `1` 切片得 `cSpan`（空/默认 `C` 帧仅 4–5B，须按 `span.Length < 2` 放行；**缺失 field `1` 直接丢弃不派发**），以 `(requestId: 0, msgCode, FrameKind.Push, cSpan)` 汇入同一条 10 步统一管线；
     - **v1 出站（~15 行）**：`SendLoopAsync` 写出 `packet.Payload` 前拼 Protobuf Wire 头（`(msgCode << 3) | 2` + varint 长度 + `0x12` + varint 长度；**最大 12 字节，对 `> 2 MB` 载荷如 `SpmSave`/`ContinueWar`，写缓冲按 16 字节预留防越界**）。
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
     - **双重背压契约**：除了 `BoundedChannel` 条数上限 `512`（`SingleReader = true, SingleWriter = false`）外，用 **`long _queuedBytes`** 经 `Interlocked.Add` / 扣减实时追踪单连接在途**精确**总字节数（`8 + packet.Payload.Length`，上限 **`MaxQueuedBytes = 16 * 1024 * 1024`**）；入队前先累加，若 `_closeState != Open`（例如 `closeGracefully()` 调用 `TryComplete()` 进入 `GracefulDraining` 后后台 Grain 定时器推送或慢 Handler 尝试入队）则立即回滚 `_queuedBytes` 并静默返回 `false`（**绝不调 `abort()`，防 TCP `RST` 吞掉正在排空的 `MsgCommonServerDisconnect`**）；仅在 **`_closeState == Open`** 且 `_queuedBytes > MaxQueuedBytes` 或 `TryWrite == false` 时，才回滚 `_queuedBytes` 并 `abort()` 踢掉慢/僵尸连接，彻底杜绝 512 条大包打爆 VPS 内存。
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
   - `app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(20), KeepAliveTimeout = TimeSpan.FromSeconds(15) });`（**须置于 `app.UseResponseCompression()` 之前**）；`app.MapGet("/health", () => Results.Ok("ok"));`；WS 请求交 `netService.HandleWebSocketAsync(context)`（`tw.v2` 协商与 Wire-Level v1 适配见 3.1、4.3）。
   - **永久后端测试工程 `Twgs.Tests`（M0 创建并加入 `TinyWarsGameServerCs.sln`）**：长期承载 Kestrel 传输、HTTP/2 `/api/public/*`、`tw.v2` / Wire-Level v1 适配、门控与背压、限流、`NetHandlerRegistry`、真实单进程 Orleans Silo 及 7 处 Bug 回归测试（各里程碑验收范围见 6.2）。

2. **M1a 底座 + M2–M8 分域开放（Kestrel HTTP/2 `/api/public/*` 公开只读/大包通道）**：
   - **分域开放原因（不单设 M0b）**：M1a 去掉 `MessageContainer` 前无法实现单份原始缓存零重编码；故 M1a 仅装通用中间件底座，端点随 M2–M8 垂直切片同步上线（每个 Grain 全程只改 1 次）。
   - **不设 `/api/private/*` + `httpAccessToken`**：11 个私有读（`MmGetReviewingMaps`、`ContinueWar`、`WatchContinueWar`、`SyncWar`、`HalfwayReplay`、`SpmSave`、`SpmSaveArray`、`SpmGetReplayData`、`MeMapData`、`MeMapDataArray`、`RlwSave`）全为 `no-store` 1:1 单播（零 CDN 收益），其中 `exeMpwCommonContinueWar`（触发 `checkAndHandleAutoActionRecursively()`）与 `exeMmGetReviewingMaps`（调用 `StoreForMapEditorData.autoReject()`）带写副作用，且 [NmhRlwGetUserSaveFullData.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.MainServer/src/netMessageHandler/rogueLike/NmhRlwGetUserSaveFullData.cs#L36-L40) 等需独立 `forbidGuest`/`checkIsMapCommittee` 校验；`MmGetReviewingMaps` 留守 WS 并直接下沉至 `MmHandlers`（直查 `StoreForMapEditorData`，不占用单例 `GrainNormalMapManager(0)` Turn 锁）；跨域 `Authorization: Bearer` 的 CORS preflight 缓存键含完整 URL + query string，会导致 `.SetPreflightMaxAge(24h)` 对 `/sync?executedActionsCount={n}` 等路径失效（2 RTT）。私有大快照留守 Kestrel WS，按需启用原生 `permessage-deflate`（见 3.1）。
   - **6 个留守 WS 的公开接口**：① `AutoTourney` 4 接口（`phase`/`info`/`maps`/`bracket`）与 `MapTag`：无 `?v=` 版本戳且强依赖实时 WS 推送（TTL CDN 会返回旧值甚至覆盖先到的 WS 推送）；② `users/public-info-batch?ids=...`：动态 20–100 ID 组合 CDN 命中率 ~0% 且资料修改易陈旧，走已补字段 3 的 WS `MsgUserGetPublicInfoArray` 单次 SQL 修复 Bug #1。
   - **通用中间件与缓存策略（Cloudflare `tinywars.online` + 阿里云 `tiny-wars.com` 双域必配）**：
     - **Cloudflare Cache Rule（M2 上线前置必配）**：配置 `URI Path starts with /api/public/` → `Eligible for cache` + 遵循源站 `Cache-Control`（否则无扩展名 API 100% 返回 `CF-Cache-Status: DYNAMIC`），M2 验收核验 `CF-Cache-Status: HIT`。
     - **无条件 CORS 响应头中间件先于 `UseRateLimiter()`（弃用条件式 `UseCors()`）**：现状 [Constants.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/gameVersions/Constants.ts#L15-L23) 前后端不同源（`classic.tinywars.online` vs `ws_legacy.tinywars.online`）。ASP.NET Core `CorsMiddleware` 在入站请求**缺少 `Origin` 请求头**时（如 `curl`、爬虫、监控探针、直接访问 URL）**不输出 `Access-Control-Allow-Origin`**；因 Cloudflare Free/Pro 不按 `Origin` 分桶缓存，该无头响应一旦被缓存（`?v=` `immutable` 最长 1 年）会导致所有跨源浏览器命中 `CF-Cache-Status: HIT` 后 CORS 失败。公开端点无认证/无 Cookie，**须在 `app.UseRateLimiter()` 之前挂载 ~5 行无条件响应头中间件**，对 `/api/public/*` 无论请求是否携带 `Origin` 一律写入 **`Access-Control-Allow-Origin: *`** 与 **`Access-Control-Expose-Headers: Retry-After`**（零 `Vary: Origin`，完整覆盖 `200`/`304`/`404`/`429`）。纯 `GET` 无自定义头（JS 不手写 `If-None-Match`）零 `OPTIONS` 预检；仍推荐 Cloudflare Origin Rules / Nginx 同源反代共享 H2 连接。
     - **源站压缩**：`AddResponseCompression`（Brotli/Gzip，`EnableForHttps = true`）**显式追加 `"application/x-protobuf"` 至 `MimeTypes`**（防阿里云 `tiny-wars.com` 与回源未命中明文传输；`app.UseWebSockets()` 置前）；边缘命中优先用 Cloudflare Brotli/Gzip。
     - **真实 IP 解析与双档限流**：配置 `ForwardedHeadersOptions` 限定可信 **`KnownIPNetworks`**（`System.Net.IPNetwork`，.NET 10 非弃用 API；填入 Cloudflare IPv4/IPv6 CIDR 与/或本机 Nginx 回环；Cloudflare 直连时设 `ForwardedForHeaderName = "CF-Connecting-IP"`，经 Nginx 反代时覆写 `X-Forwarded-For` 且 `ForwardLimit = 1`）统一写入 **`HttpContext.Connection.RemoteIpAddress`**（供 `AddRateLimiter` 与 WS `lastLoginIp` 共用，防伪造头绕过限流）。`AddRateLimiter` 对 `/api/public/*` 分 2 档：① **轻量内存/CDN 档**（宽裕突发，如 `PermitLimit >= 60`，防 M6 冷启动并发 10 桶自限 `429`）；② **重型 MySQL 回源档**（较紧突发，保护 `/replays/{id}/data` 与窗口外回源）。
     - **版本、弱 `ETag`、`404` 与单调 `modifiedTime` 规则**：① 带 `?v=` 必校验 `v == currentVersion` 才发 `Cache-Control: public, max-age=31536000, immutable`，不匹配或缺失发 `no-store`；② 所有 `404` 与错误响应强制 `Cache-Control: no-store`（防 Cloudflare 3 分钟负缓存污染新建 ID）；③ 3 处本地文件地图 Raw 写盘强制严格单调 **`nextModifiedTime = now > prev ? now : prev + 1`** + 临时文件原子 `File.Move(tmp, dst, overwrite: true)`（防同秒连改或 NTP 回拨撞死 1 年 `immutable` 缓存）；④ `enabled-versions` 与 `replays/versions` 统一发 **`Cache-Control: public, no-cache` + 内容哈希弱 `ETag`（`W/"<XxHash64>"`）**，服务端必用 **`context.Request.GetTypedHeaders().IfNoneMatch`** 做 RFC 9110 弱比较（`EntityTagHeaderValue.Compare(..., useStrongComparison: false)`，支持 `W/`、`*` 与多值，禁手写 `==` 与重启归零整数），`304 Not Modified` 回显 `ETag` 与 `Cache-Control`。
     - **统一数据格式、Orleans 9 零拷贝与回源保护**：Grain 缓存端点 HTTP 与 WS 共享同一份规范 `MsgXxx.S` 字节；**所有供 `/api/public/*` 调用的 Grain 只读方法必须标注 `[ReadOnly]` 并以 `[Immutable] [GenerateSerializer]` 包装类型返回**（如 `PublicHttpPayload(ReadOnlyMemory<byte> Body, string? WeakETag, uint? Version)` 或 `Immutable<ReadOnlyMemory<byte>>`），避免 Orleans 9 内置 `ReadOnlyMemoryOfByteCopier` 对 100–500 KB 缓存块执行 `ToArray()` 深拷贝至 LOH；文件/Blob 端点（`ReplayData`、`NormalMap`/Campaign/Rlw Raw）直出裸字节。`StoreForReplay.getReplayData` 与 `normal-maps/{mapId}/raw` 共享有界 LRU + single-flight 工具防热点或遍历穿透。
   - **端点清单（`/api/public/*`，全部非法/不存在/越界一律 `404 no-store`；`?v=` 与弱 `ETag` 遵循上方通用规则）**：
     | 里程碑 | 方法与路径 | 返回 Protobuf | 存在性守卫、数据源与缓存策略 |
     | :---: | :--- | :--- | :--- |
     | M2 | `GET /api/public/normal-maps/brief-snapshot` | `MsgNormalMapGetBriefDataArray.S` | 仅含 `isEnabled` 地图（对齐 `enabled-versions`）；`GrainNormalMapManager` 懒缓存预编码 `_encodedBriefSnapshot`（零激活 `GrainNormalMap`）；`public, max-age=300, s-maxage=300` |
     | M2 | `GET /api/public/normal-maps/brief-batch?ids=...` | `MsgNormalMapGetBriefDataArray.S` | `<= 100` 排序 IDs；读 `GrainNormalMapManager` 内存字典（零激活）；强制 `Cache-Control: no-store` |
     | M2 | `GET /api/public/normal-maps/{mapId}/brief?v={dataVersion}` | `MsgNormalMapGetBriefData.S` | 读 `GrainNormalMapManager` 内存字典；标准 `?v=` `immutable`/`no-store` |
     | M2 | `GET /api/public/normal-maps/{mapId}/raw?v={modifiedTime}` | `MapRawData`（本地文件） | 先经 `IGrainNormalMapManager(0).tryGetMapModifiedTime(mapId)` 校验（0 激活 / 0 SQL / 0 反序列化）；前接以 **`(mapId, modifiedTime)` 复合键**索引的有界 LRU + single-flight，**读盘完成后复查 `tryGetMapModifiedTime(mapId) == expectedModifiedTime`（若中途变更则不写 LRU 并回 `Cache-Control: no-store`）**；严格单调 `modifiedTime` + 标准 `?v=` |
     | M2 | `GET /api/public/normal-maps/enabled-versions` | `MsgNormalMapGetAllEnabledBriefDataVersions.S` | 强制 `public, no-cache` + 内容哈希弱 `ETag`（禁用 `max-age=10`） |
     | M3 | `GET /api/public/lb/mrw-rank` | `MsgCommonGetRankList.S` | `max-age=30`（`GrainLbMrwRank` 规范字节，含 2P 雾/非雾榜，无参） |
     | M3 | `GET /api/public/lb/spm-overall?configVersion={v}` | `MsgLbSpmOverallGetTopDataArray.S` | 先经 `GcManager` 校验 `configVersion` 合法性（防词典无界 OOM）；`max-age=30` |
     | M3 | `GET /api/public/campaigns/{campaignId}/leaderboard` | `MsgCampaignGetCampaignLeaderboard.S` | 先验 `checkIsCampaignEnabled(campaignId)`；`max-age=30` |
     | M3 | `GET /api/public/campaigns/{campaignId}/maps/{mapId}/leaderboard` | `MsgCampaignGetCampaignMapLeaderboard.S` | 先验 `checkIsCampaignEnabled` + 有效 `mapId`（防污染 `_mapLeaderboardDict`）；`max-age=30` |
     | M3 | `GET /api/public/roguelike/{campaignId}/leaderboard` | `MsgRlwGetLeaderboard.S` | 先验 `checkIsCampaignEnabled(campaignId)`（Grain 主键 `rlwCampaignId`）；`max-age=30` |
     | M6 | `GET /api/public/replays/info-bucket/{bucketId}`（封口桶带 `?v={bucketHash}`） | `MsgReplayGetReplayInfoArray.S` | 每 1,000 条一桶 `floor(replayId / 1000)`（滑动窗口 10,000 条，跨 10–11 桶），懒缓存 `_encodedInfoBucketDict`；严格仅服务与 `_replayInfoDict` 有交集的桶（越界 `404 no-store`，绝不查 MySQL 补历史表）；对封口中间桶 **`minBucket < bucketId && bucketId < maxBucket - 1`**，端/服对桶内按 `replayId` 升序排列的 `(replayId, infoVersion)` 计算同一份 ~6 行 32 位 FNV-1a 内容哈希 `bucketHash`（零 Proto 改动），校验 `v == currentBucketHash` 命中则发 **`Cache-Control: public, max-age=31536000, immutable`**（不匹配/缺失发 `no-store`，兼得 1 年永久缓存与评分/`exeGmUpdateReplayInfo` 0 秒即时失效）；边缘 3 桶（最老部分桶 `minBucket` 与最新 2 桶 `maxBucket - 1`、`maxBucket`）维持无版本戳短 TTL（`public, max-age=300, s-maxage=300`） |
     | M6 | `GET /api/public/replays/info-batch?ids=...` | `MsgReplayGetReplayInfoArray.S` | `<= 100` 排序 IDs；优先读 `GrainReplayManager` 内存编码字节（窗口内 0 SQL；`1 <= replayId < nextReplayId` 窗口外回源 `StoreForReplay`）；强制 `Cache-Control: no-store` |
     | M6 | `GET /api/public/replays/{replayId}/info?v={dataVersion}` | `MsgReplayGetReplayInfo.S` | 先验 `1 <= replayId < nextReplayId`；优先内存编码字节（窗口外回源 `StoreForReplay`）；标准 `?v=` |
     | M6 | `GET /api/public/replays/{replayId}/data` | `SerialWar`（MySQL Blob） | 先验 `1 <= replayId < nextReplayId`；write-once → `immutable`；重型 MySQL 回源限流档 + LRU/single-flight |
     | M6 | `GET /api/public/replays/versions` | `MsgReplayGetAllInfoVersions.S` | 强制 `public, no-cache` + 内容哈希弱 `ETag`（禁用 `max-age=10`）；返回活跃区间 `[minActiveId, maxActiveId]` |
     | M6 | `GET /api/public/co-statistics` | `MsgCommonGetCoStatistics.S` | `max-age=60`（规范 `MsgXxx.S` 直出） |
     | M7 | `GET /api/public/campaigns/{campaignId}/maps/{mapId}/raw?v={ts}` | `MapRawData`（本地文件） | 先验 `checkHasCampaign` + `_checkHasMap`（未启用草稿 `no-store`）；`GrainCampaign` 缓存编码字节 + 严格单调 `modifiedTime` + 标准 `?v=` |
     | M8 | `GET /api/public/roguelike/{campaignId}/maps/{mapId}/raw?v={ts}` | `MapRawData`（本地文件） | 先验 `checkHasCampaign` + `_checkHasLevel`（未启用草稿 `no-store`）；`GrainRlwCampaign` 缓存编码字节 + 严格单调 `modifiedTime` + 标准 `?v=` |
   - **“先持久化再更新缓存/广播”写序契约**：
     - **`NormalMap`**：`GrainNormalMapManager.OnActivateAsync` 启动时顺手执行一次 `StoreForMapExtraData.getAllDataDict()` 构建唯一权威 `_encodedBriefDataDict`（~500 KB），`WarMapSearchInfo` 增 4B `mapModifiedTime`（~3.2 KB）。`MmGetReviewingMaps`（含地图审核员登录推送）移出 `GrainNormalMapManager(0)`，改由 `MmHandlers` / 共享 `StoreForMapEditorData` 辅助方法直查 MySQL（零 Grain 状态读写，消除阻塞全站 `/api/public/normal-maps/*` 的单例 Turn 锁竞争）。`GrainNormalMap` 删除重复的 `_encodedMapBriefData`、`_encodedMsgNormalMapGetBriefData`、`exeMapGetBriefData` 与 `_encodedMsgMapGetRawData`（仅留 `_encodedMapRawData` 供开局创战），其**全部**写操作（`_persistMapExtraData()`、`_persistMapRawData()`）与 `GrainNormalMapManager.exeMmReviewMap` 均须 `await` 落库/原子写盘后再 `await updateOnWarMapSearchInfoChanged(...)` 传入最新编码字节（消除 fire-and-forget 与 `Task.WhenAll` 竞态）；`updateOnWarMapSearchInfoChanged` 严格按 **更新 `_mapSearchInfoDict`（含 `mapModifiedTime`）/ `_encodedBriefDataDict` + 标脏 `_encodedBriefSnapshot` → `await StoreForNormalMapBriefData.setDataVersion(...)` → 广播** 执行（`NormalMapRaw` LRU 以 `(mapId, modifiedTime)` 为复合键并读盘后复查版本，彻底消除在途回写旧数据污染 1 年 `immutable` 缓存与 Grain→HTTP LRU 跨层失效耦合）。
     - **`Campaign` / `RlwCampaign`**：`_persistMapAndBroadcastTimestamp` 改为严格单调 `modifiedTime` + `await` 原子写盘 + 更新内存编码 `ReadOnlyMemory<byte>` 缓存 → 最后广播时间戳。
     - **`Replay`**：`GrainReplayManager` **全部 3 处写路径**（`addReplay`、`exeReplaySetSelfRating`、`exeGmUpdateReplayInfo`）均须先 `await` MySQL 落库，再调 **`updateOnReplayInfoVersionChanged(replayId, replayInfo.getInfoVersion())`**（显式传 `infoVersion`，修复窗口外历史录像广播 `InfoVersion = 0` 的 Bug）；在 `updateOnReplayInfoVersionChanged` 与 `addReplay` 淘汰 `replayId - CacheCapacity` 时立即标脏受影响分桶。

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
2. **按连接协议的帧长守卫**：`isV2 ? span.Length < 8 : span.Length < 2` 丢弃（见 3.1）。
3. **解析 8B LE 帧头 / v1 边界解包**：`isV2 == true` 读帧头与 `cSpan = span[8..]`；`isV2 == false` 经边界适配解包并以 `(0, msgCode, FrameKind.Push, cSpan)` 汇入本管线（见 4.3）。
4. **前置在途检查（`0003`/`0005`）**：`requestId > 0` 时调 `tryCheckInFlightForReceive`；重复 ID 记 `Warning` 并强制以 `requestId = 0` 回 `SystemError(0003)`，超并发回 `SystemError(requestId, 0005)`。
5. **严格 `FrameFlags` 矩阵与 `requestId == 0` 校验**：
   - 恒拒收（回 `SystemError(requestId, 0004)`）：任何非零高位（**`flags & 0xFC != 0`**）、上行 `FrameKind.Response (2)` / `FrameKind.SystemError (3)`，以及 `FrameKind.Request (1)` 配 `requestId == 0`；
   - `FrameKind.Push (0)` 配 `requestId == 0`：**仅在 `!StrictRequireRequestId`（M1–M8 过渡期）放行**；当 `StrictRequireRequestId == true`（M9）时，一切 `requestId == 0` 均回 `SystemError(0, 0000)`。
6. **`O(1)` 查表 `NetHandlerRegistry.TryGet(msgCode)`**：
   - **未命中（M1a–M8 未迁移旧域 fallback）**：检查全局桶（`0001`，拒收发 `FrameKind.SystemError` `msgCode = 2` `MsgCommonError.S` 附 `retryAfterMs`）后，在 `RunReceiveLoopAsync` 同步路径内调 `NmhPublics.tryParseFallback(msgCode, cSpan, out var runFallback)`（`try/catch (InvalidProtocolBufferException)` 失败回 `0004`；禁将 `ReadOnlySpan<byte>` 传入 `async Task handleWithGuardAsync` 或引用复用接收缓冲），再将 `runFallback` 委托转入步骤 9/10 托管执行（保留原 `Nmh*.cs` 与 `NetRequestLimiter` 行为）；M9 移除 fallback，未命中一律回 `0004`。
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
   1. **Bug #1（M2）· 批量真并发、冷启动保护与 N+1 SQL**：原 `NmhUserGetPublicInfoArray` / `NmhNormalMapGetBriefDataArray` 的 `foreach (id in ids.AsParallel()) { await ... }` 实为串行且 `checkHasUser` 最多 100 次 N+1 查询。改为：单次 SQL `WHERE UserId IN (...)` + `Task.WhenAll(...)`（`MsgUserGetPublicInfoArray` **留守 WS**：`ctx.RequestId > 0` 限 `<= 100` 并直接填入新增字段 3 `userPublicInfoArray`；**M2–M8 过渡期若 `ctx.RequestId == 0`（兼容未刷新 v1/M1b 老客户端如 `AtSetInitialBracketsPanel`），保留原 `< 1000` 上限并扇出逐条 `MsgUserGetPublicInfo` 推送（~5 行，M9 随 `reqId == 0` 分支同删）**；`IGrainUser` 收敛 `_invalidatePublicInfoCache()` 统一清 14 处缓存失效点，同时暴露 `getPublicInfoRawBytes()` 供 WS 共享单份规范 `MsgUserGetPublicInfo.S` 字节、`getPublicInfo()` 返 `Task<Immutable<UserPublicInfo>>` 供批量组装）；`NormalMapHandlers` 与 `/api/public/normal-maps/brief-batch` 直接读取 **`GrainNormalMapManager` 内存 `_encodedBriefDataDict`**，零激活重型 `GrainNormalMap`。
   2. **Bug #2（M3）· `GrainChatMapReview.exeChatAddMessage`（L64–L79）**：改为返回 `RpcResult<...>`，Filter 先 `reply` 发起者，广播设 `ExcludeRequesterConnection: true`。
   3. **Bug #3（M3）· `NmhGmUpdateReplayInfo`（L53–L64）**：置 `isGenerating = true` 后立即返 ACK，后台循环 `try/finally` 重置标记。
   4. **Bug #6（M4）· `Grain{Mcr,Ccr,Mfr}Room.exeGetRoomPlayerInfo` 失效房间双包冲突**：固定回单包成功响应 `ErrorCode = 0, RoomId = roomId, RoomPlayerInfo = null`（[McrRoomInfoPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiCustomRoom/view/McrRoomInfoPanel.ts#L375-L384) 依赖此包自动关窗）。
   5. **Bug #5（M5）· `NmhAtSetBootTimer.cs:64`**：误写 `MsgAtSetName` 改为 `MsgAtSetBootTimer.Types.S`（`RpcContext<TS>` + `NetEndpoint<TC, TS>` 泛型编译期根除）。
   6. **Bug #4（M6）· `GrainMpwWar.exeMpwExecuteWarOperation` + `Executor.executeAndRespond`**：返回带 `WarId = war.getWarId()` 的失败 `RpcResult.Ok<MsgMpwExecuteWarOperation.Types.S>(errWithWarId)`，消除重复错误包。
   7. **Bug #7（M6）· `GrainReplayManager.cs:109-115`**：`_sendResponseForErrorInExeReplaySetSelfRating` 误写 `MsgReplayGetSelfRating` 改为 `MsgReplaySetSelfRating.Types.S`（`RpcContext<TS>` 编译期根除）。
   - *摘要标志位（M2）*：`Twgs.Common/src/ProtoHelpers/PhMapNormalMapBriefData.cs` `create()` 遍历 `templateWarRuleArray` 显式写 `hasMrwFogRule` 与 `hasMrwNonFogRule`。
2. **保留的 12 个 Grain / 18 处单份规范 `MsgXxx.S` 原始 Protobuf 缓存**（统一仅保存**单份不可变 `ReadOnlyMemory<byte>`**，零双格式压缩缓存、零 `MsgXxx.S` + 裸领域结构双缓存，供 HTTP/2 调用的 Grain 只读方法统一以 `[Immutable]` 包装 + `[ReadOnly]` 返回实现 Orleans 9 零拷贝；其中 6 个公开域共 8 处直供 `/api/public/*`，7 个 Grain 共 10 处供 WS `NetPacket` 直出，`GrainNormalMapManager` 横跨两组各占 1 处）：
   - *公开 HTTP/2 域（6 个 Grain / 8 处缓存 → `/api/public/*`）*：
     - `GrainCampaignLeaderboard` (2)：`_encodedMsgCampaignGetCampaignLeaderboard`、`_encodedMsgCampaignGetCampaignMapLeaderboardDict`
     - `GrainLbMrwRank` (1)：`_encodedRankList`
     - `GrainLbSpmOverall` (1 dict)：`_encodedMsgDictForLbSpmOverallGetTopDataArray`
     - `GrainNormalMapManager` (1 of 2)：`_encodedMsgNormalMapGetAllEnabledBriefDataVersions`（另持全量摘要/`mapModifiedTime`/懒快照缓存，见 4.4.2）
     - `GrainReplayManager` (2)：`_encodedMsgCommonGetCoStatistics`、`_encodedMsgReplayGetAllInfoVersions`（另持窗口内编码 `ReplayInfo` 与懒分桶缓存，见 4.4.2）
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
   - 非 `2xx` 统一映射为兼容 `Networks_Retry` 的错误对象（`429` 解析 `Retry-After` 秒数头为 `retryAfterMs`——**依赖服务端置于 `UseRateLimiter()` 之前的 `/api/public/*` 无条件 `Access-Control-Allow-Origin: *` + `Access-Control-Expose-Headers: Retry-After` 响应头中间件**；`5xx` / 网络故障标为可重试；非 `429` 的 `4xx` fail-fast）；`AbortError` 原样上抛供 `ReadResource` 识别取消。
3. **`src/networks/Manager.ts`**（零 `LegacyEventSink`、零业务消息名硬编码、移除 `MessageContainer` 与 `MsgMpwCommonHandleBoot` 导入）：
   - 通用零分配 `getResponseErrorCode(sData)`（消除每包 `sData.toJson()`）；`NetworkRequestErrorKind = "system_error" | "business_error" | "not_connected" | "disconnected" | "timeout" | "aborted"`（`system_error` 带顶层 `errorCode` 与 `retryAfterMs?: number`，`business_error` 带强类型 `MsgXxx.S`）。
   - `request(...)` 使用基于 `EmptyRequestMsgName` / `NonEmptyRequestMsgName` 的严格双重载；分层超时（读 `15_000 ms` / 写 `30_000 ms` / 大包上传写 `60_000 ms`，如 `SpmSave*`、`MeSubmitNormalMap`、`RlwSaveWar`）；`AbortSignal` 仅用于只读查询（写命令严禁透传 UI `signal`）。
   - **保留 `MsgCommonServerDisconnect` 传输级停服控制帧拦截**：与 `MsgCommonError` 同级，收到 `MsgCommonServerDisconnect` 立即调 `setCanAutoReconnect(false)` 并清理重连定时器，防止停服维护期间全站重连风暴；因服务端该帧恒带非零 `ErrorCode = ServerDisconnect0001`，**`AppCore` 直接经 `Networks_Manager.onPush("MsgCommonServerDisconnect", ...)` 订阅弹窗，绝不经过 `Networks_Rpc` 的 `errorCode === 0` 业务管线**。
   - **写超时统一丢弃与 HoL 状态暴露（无 `_lateWriteReqIds` 及写专属 `8–10s` 探活/反向钩子）**：单进程 Orleans + 本地 MySQL 正常写耗时 `< 100 ms`；为杜绝超时解锁 UI 后迟到回包触发僵尸回调劫持，读与写请求撑满超时（`15s`/`30s`/`60s`）均直接从 `_pendingRequests` 删除、reject `NetworkRequestError(kind: "timeout")` 并零解码丢弃迟到回包。半开死链统一由 `TimerModel` 单飞心跳检出（见 5.1(5)）；`Networks_Manager` 仅暴露 `hasSlowWriteInFlight()`（存在 `timeoutMs > 30_000` 大包上传写如 `SpmSave*`/`MeSubmitNormalMap`/`RlwSaveWar` 在途）与 `getSocketBufferedAmount()` 供 HoL 防护。`MpwModel` 的 `catch` 解锁矩阵见 5.4。
   - **重入安全顺序**：`dispatchDecoded` 收到 `FrameKind.Response` 且 `errorCode == 0` 时**先从 `_pendingRequests` 删除 `requestId`**，再在 **`try/catch` 内**同步执行 `onResponseCommit(data)`：正常完成调 `resolve(data)`，若 `onResponseCommit` 同步抛异常则调 `reject(error)`（杜绝 `await Networks_Rpc.call(...)` 永久挂起且防止异常逃逸至 `WebsocketConnection`）。
   - `onPush<K>(msgName, cb)` 仅订阅 `FrameKind.Push`（返回退订函数）；**新增 `onAnyPush(cb: (msgName, sData) => void): () => void`** 供 `Networks_Rpc` 驱动守卫式三阶段 Push 管线；断线/销毁立即 reject 全部在途为 `"disconnected"` 并清空（业务层仅对 `kind === "timeout"` 触发对账，断线场景统一交由重连自动登录后的 [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L345-L353) `SyncWar(ReconnectionRequest)` 处理，天然无冲突）。
   - **Toast 策略**：移除 `0001` 与 `MsgMpwCommonHandleBoot` 全局豁免——仅显式 `suppressErrorToast: true` 时静音（后台读模型、`requestWithRetry` 非末次重试、M6 `HandleBoot` 显式传入）；**`FrameKind.Push`（除弹窗处理的 `MsgCommonServerDisconnect` 外）若带非零 `errorCode`（如 M8 `MsgRlwLevelClearValidated` 验算失败），仍触发 `_feedbackHandler?.onServerError?.(errorCode)` Toast**；**M1–M8 过渡期内，对 `requestId === 0` 的限流 `SystemError`（`0000`/`0001`）暂静音**（M9 随 `send()` 同删）；`not_connected` 弹 A0014；`timeout`/`aborted`/`disconnected` 不弹。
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
| **10 个纯推送（无 `C`）** | `MsgCommonError`、`MsgCommonServerDisconnect`（恒带非零 `ServerDisconnect0001`，由 `AppCore` 直订 `Networks_Manager.onPush` 而不进 `Networks_Rpc`）、`MsgMpwCommonBroadcastGameStart`、`MsgMrrDeleteRoomByServer`、`MsgMmrDeleteRoomByServer`、`MsgAtrDeleteRoomByServer`、`MsgMailGetAllMailArray`、`MsgMailGetMail`、`MsgCampaignGetScore`、`MsgRlwLevelClearValidated`（注：此条带非零 `errorCode` 时须走 `onPushError` 派发 `MsgRlwLevelClearValidatedFailed`，见 [Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/rogueLike/mains/Gateway.ts#L412-L419)） |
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
   - **细化双 epoch（`invalidateEpoch` / `writeEpoch`）与在途任务语义**：
     - `invalidate` / `clearMemory`：递增 per-key 单调 `invalidateEpoch`，无条件从 `_inFlightMap` 摘除**全部**在途任务（含 `force: "restart"`）并 `abort()`，丢弃任何 `invalidateEpoch` 不匹配的迟到完成，后续调用方干净重新发起请求。
     - `setData` / `updateIfPresent` / `updateOrInvalidate`：递增 per-key 单调 `writeEpoch`，从 `_inFlightMap` 摘除普通/`coalesce` 在途任务并 `abort()`（可直接用最新 Push 数据 resolve 被替换的普通/`coalesce` 等待者，阻断其搭上注定被丢弃的过期班车）；**但对显式 `load(key, { force: "restart" })` 的权威拉取保留独立 `AbortController` 而不中止，只要 `invalidateEpoch` 未变更即正常提交结果**（带版本资源再叠加 `isVersionAtLeast` 单调版本守卫；注：已将 `AutoTourney` 4 接口、`MapTag` 与 `users/public-info-batch` 留守 WS，不存在无版本号 TTL HTTP 接口与实时 WS Push 互踩的竞态）。
   - **注入 `hydrate` 回调**：`fetcher(key, { signal, hydrate })` 允许过期本地命中时发布 `{ status: "ready", data: staleLocalData, isStale: true, isFetching: true }`。
   - **其余核心**：single-flight `Map`、每 key `AbortController`、`staleTime` TTL（默认 `Infinity`）、断线/取消不污染 `status: "error"`、可选 `maxEntries` LRU（仅在 `load`/`setData` 更新热度，严禁在 `getSnapshot` 重排）。
2. **按 `transport` 隔离的上层领域自动注册工厂 `defineDomainReadResource`**：
   - 强制接收 `id: string`、`scope: "public" | "user"` 与 **`transport: "ws" | "http-public"`**，内部创建纯 `ReadResource` 并自动登记至 `DomainReadModelRegistry`，消除 83 处分散手工注册与漏注风险，同时保持底层 `ReadResource.ts` 纯粹无副作用。
   - **断线/登出通道隔离**：实码 [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L334-L336) 在 WS 闪断时调 `handleNetworkDisconnected()`，必须按 `transport` 精准中止——`handleNetworkDisconnected()` 与 `handleUserLogout()` **仅中止 `"ws"` 资源，永不因 WS 闪断/登出中止 `"http-public"` 的 Cloudflare CDN / HTTP 下载**（`scope: "user"` 的 `clearMemory()` 仍按 `scope` 正常执行）。
3. **正交 L2 持久化原语与保持 IDB v9 全 19 表 `{ raw: true }` 惰性裸存（删 `Store1`/`Store2` `_cache`）**：
   - **批量与范围原语（[IndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L67-L115)）**：`Store1` 新增 `setMany(entries)`（单 `readwrite` 事务批量 `put`）与 `getAllDataDict(range?: IDBKeyRange, options?: { rawOnly?: boolean })`（逐条 `decode` 包 `try/catch` 防单条损坏挂起；`rawOnly: true` 时遇到 `raw !== true` 的旧记录直接 0 ms 跳过不做 `pako.inflate`）；`Store2.getAllDataDictForKey1(key1)` 改为复合主键 B-Tree 范围扫描 `IDBKeyRange.bound([key1, -Infinity], [key1, Infinity])`（消除无参 `getAll()` 全表扫盘）。
   - **保持 IDB 版本 `9`（禁用升版本号）**：19 个 Store 名称与 `keyPath` 未变，现状 [IndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L32-L61) 未处理 `onversionchange`/`onblocked`；升版本号会导致老标签页阻塞新标签页白屏。保持 `getNewDatabaseVersion() === 9`，顺手补齐 `database.onversionchange = () => database.close()`。
   - **彻底删除 `Store1`/`Store2` 的 `_cache` 与 `_hasCalledGetAllData`**：全部 19 张表均 100% 位于 `ReadResource` 之后；删除后 `ReadResource` 成为唯一受控 L1 缓存，同时根除登出后 `Store2._cache` 残留与漏禁 Store（`StoreSpmWarSaveSlotFullData`、`StoreMfrRoomStaticInfo`、`StoreMpmFullReplayInfo`）。
   - **统一 `{ key, value, raw: true }` 惰性裸存（零 CAS 原地升级代码）**：新写入存未压缩 Protobuf `Uint8Array`（消除冷启动 800 次主线程 `pako.deflate`；[Storage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts#L412-L426) 的 `StoreSpmWarSaveSlotFullData` 去掉外层重复 `Helpers_Gzip.compress`）；读取时 `raw === true` 直解，否则兼容旧 v9 Gzip（`StoreSpmWarSaveSlotFullData` 旧分支兼容双重 Gzip）。热读使用零依赖 **`yieldToMainThread(budgetMs = 12)`**（优先 `globalThis.scheduler?.yield?.()`，回退 `setTimeout(0)`）分帧解码——**禁用 `Timer_TimerModel.checkAndCallLater()`**（底层 `requestAnimationFrame` 在 `hidden` 标签页会挂起，且 `src/internal.ts` L418→L551 违反 barrel 序）。不编写单键/批量 CAS 原地升级代码：M2 `StoreNormalMapBriefData` 的 `isLocalFresh` 加判 **`&& (localData.getHasMrwFogRule() != null)`** 首日自然走 `brief-snapshot` + `setMany` 全量覆写为 `{ raw: true }`；M6 `StoreMpmFullReplayInfo` 同步活跃窗口时传 `{ rawOnly: true }` 零解压跳过旧 Gzip 并一次性走 CDN `info-bucket` 刷新（~400–800 KB Brotli，不删窗口外历史收藏录像）；其余 17 表按单键按需读取自然渐进转换。
   - **`KeyedWriteBehindQueue`（~30 行）**：per-`cacheKey` 最多 1 个在途 `writeLocal` + 1 个 `pendingLatest` 合并槽位；`user` 域（如 [MeModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/models/MeModel.ts#L45-L54)）同步写入期捕获 `userId`。
   - **`createVersionedIdbFetcher`（~70 行）**：串联 `getVersion → readLocal → isLocalFresh → ctx.hydrate(staleLocal) → 远端拉取 → KeyedWriteBehindQueue.enqueue`。
4. **外置 `src/networks/RpcReadResource.ts`**（零 `Notifications_Dispatcher` 导入，走 `LegacyEventSink`）：
   - 统一组合 `defineDomainReadResource` + `createVersionedIdbFetcher` + `Networks_Retry.withRetry`/`requestWithRetry`（只重试一次）+ `suppressErrorToast: true` + 可选 `legacyEventMsgName`。
   - **跨通道单调版本与 delta 合并**：定义共享 `uint32` wrap-safe 比较 **`isVersionAtLeast(actual, target) := ((actual - target) >>> 0) < 0x80000000`**。HTTP 全量同步写 `BriefDataVersionResource`/`InfoVersionResource` 时仅在 `isVersionAtLeast(next, cur)` 时单调推进，绝不用旧 HTTP 响应覆盖已收到的 WS Push；`NormalMapBriefDataResource` 与 `ReplayInfoResource` 的 **`isLocalFresh`** 一律使用 **`isVersionAtLeast(localVer, targetVer)`**（严禁严格 `===`，防快照/桶携带更新版本 `v + 1` 时反复判定 stale 回源）；同时暂存同步在途期间收到的 WS Push 增量（`MsgNormalMapGetBriefDataVersion`、`MsgReplayGetInfoVersion`），提交 ID 集合前合并回放。
   - **`NormalMapBriefDataResource`（M2，~800 条）**：`Store1.getAllDataCount() < 100` 作冷启动抢跑（并行拉 `enabled-versions` + `brief-snapshot`）；`count >= 100` 时并行拉 `enabled-versions` + `yieldToMainThread()` 分帧读 IDB，diff 后若 `neededIds.size > 100`（含回归玩家与首日 `hasMrwFogRule == null`）仍回退 `brief-snapshot`，否则按 **`<= 100` 分块**发排序 `brief-batch?ids=...`。收到 `brief-snapshot` 后必与实时 `enabled-versions` 二次对账（跳过本地已满足 `isVersionAtLeast` 且 `hasMrwFogRule != null` 条目；**接受并提交/`setMany` 一切满足 `isVersionAtLeast(actual, target)` 的条目，若 `actual` 更新则单调推进 `BriefDataVersionResource` 至 `actual`**；仅将确实落后的缺口 **`deltaIds` 按 `<= 100` 分块经 `backgroundRequestLimiter` 请求 `brief-batch?ids=...`**，防批量改图后撞服务端 `404`）（服务端缓存策略见 4.4.2）。
   - **`ReplayInfoResource`（M6，最高 10,000 条）**：取消 `getAllDataCount()` 冷热启发式（防老玩家历史收藏录像误判热客户端触发百次回源）。统一先拉实时 `GET /api/public/replays/versions` 拿 `[minActiveId, maxActiveId]` → `StoreMpmFullReplayInfo` 调 **`getAllDataDict(IDBKeyRange.bound(minActiveId, maxActiveId), { rawOnly: true })` + `yieldToMainThread()` 分帧解码**（0 ms 跳过旧 Gzip，首次打开一次性借 CDN `info-bucket` 刷新并以 `setMany` 裸存为 `{ raw: true }`）→ 按桶缺口 `> 50` 拉桶：封口中间桶（`minBucket < bucketId && bucketId < maxBucket - 1`）按 `versions` 内排序 `(replayId, infoVersion)` 计算共享 32 位 FNV-1a 哈希请求 **`info-bucket/{bucketId}?v={bucketHash}`**（`immutable`），边缘 3 桶（`minBucket`、`maxBucket - 1`、`maxBucket`）请求无版本戳 `info-bucket/{bucketId}`（`max-age=300`）（最老桶滑出窗口返 `404` 时优雅降级忽略或回退 `info-batch?ids=...`，不 fail-fast 整表；每桶收到即与实时 `versions` 二次对账，跳过本地已满足 `isVersionAtLeast` 项，**接受并提交/`setMany` 一切满足 `isVersionAtLeast(actual, target)` 的条目并单调推进 `InfoVersionResource` 至 `actual`**，仅将确实落后的差量 **`deltaIds` 按 `<= 100` 分块经 `backgroundRequestLimiter` 并入 `info-batch?ids=...`**）（服务端分桶策略见 4.4.2）。
   - 同步消灭空 Barrier `_briefDataArrayAccessor` / `_replayInfoArrayAccessor` 与激活 800 个 `GrainNormalMap` 的开销。
   - **微批 `createBatchLoader`（~60 行，默认 `batchWindowMs = 0` 走 `queueMicrotask`）**：收编 `UserPublicInfoResource`（M2，留守 WS 走 `MsgUserGetPublicInfoArray`）；`backgroundRequestLimiter` 置于其下；`maxBatchSize <= 100`、超 100 分块独立 settle、空洞写 `null`、引用计数 `AbortController`；**[AtSetInitialBracketsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/autoTourneys/mains/views/AtSetInitialBracketsPanel.ts#L265) 所在的 `Users_Proxy.reqUserGetPublicInfoArray` 亦须改经该分块器**，防 `> 100` 人撞上后端校验。
   - `UserPublicInfoResource` 的 `afterCommit` 拆包补派 `"MsgUserGetPublicInfo"` 兼容 5 个旧面板（`UserPanel`、`UserProfileSettingsPanel`、`UserSettingsPanel`、`UserMpwStatisticsPanel`、`UserWarHistoryPanel`）。
5. **7 处空 Barrier 拆除与 manifest 派生断言**：M2 拆 `NormalMapModel._briefDataArrayAccessor`；M6 拆 `RwModel._replayInfoArrayAccessor`；M7 拆 `SpmModel._dataArrayAccessor`、`MeModel._dataArrayAccessor`、`Campaigns_Mains_Provider._campaignMapRawDataArrayAccessor`；M8 拆 `RogueLike_Mains_Provider._levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`。终态 `entries = 83`、`public = 58`、`user = 25`、`ReadResource = 79`、`Barrier = 0`。

### 5.4 纯净核心层、守卫式三阶段 Push `Networks_Rpc`、超时对账与 Legacy Bridge

- **严格同步提交 + 单点 `registerCommitter` + `onCommitted` 核心解耦 + 守卫式三阶段 Push 管线**：
  - 40+ 个增量补丁（含 `NormalMapModel` 7 个 `updateOnMsgMm*`、`Mmr`/`Mrr`/`Atr` 9、`AutoTourneys` 2、`Campaigns` 11 `Cm*`、`RogueLike` 13+ `Rm*`/`Rlw*`、`MeModel`、`SpmModel`）改为同步 `updateIfPresent` 并在 `init()` 单点调 `registerCommitter`（同时写入 `_migratedPushMsgSet`）。
  - **5 个核心模块脱离 `LegacyEventSink` / `Notifications_Dispatcher` `Msg*` 订阅（经 `Networks_Rpc.onCommitted`）**：`LegacyEventSink` 仅由 `LegacyUiShell` 安装，未来 React-First 壳或无 sink 单测不会调用 `installLegacyEventSink()`；因此 `src/internal.ts` 中 5 个订阅成功 `Msg*` 事件的核心模块必须分里程碑迁离 `Notifications_Dispatcher`：
    - M2：`AppCore.ts`（`MsgUserLogin`、`MsgUserSilentLogin`、`MsgUserLogout`、`MsgCommonLatestConfigVersion` → `Networks_Rpc.onCommitted`）与 `Users_Model.ts`（`MsgUserLogout` → 直接走 `registerCommitter`）；
    - M6：`MpwModel.ts`（`MsgMpwWatchGetIncomingInfo`、`MsgMpwWatchGetOutgoingInfo` → `Networks_Rpc.onCommitted`）；
    - M7：`SpmModel.ts`（`MsgSpmValidateSrw` → `Networks_Rpc.onCommitted` 或直调命令）；
    - M8：`RogueLike_Mains_Provider.ts`（`MsgRlwSubmitLevelClear`、`MsgRlwLevelClearValidated` → `Networks_Rpc.onCommitted` / `onPushEffect`，失败纯推送配合 `onPushError`）。
  - **过渡期防双派发（`_migratedPushMsgSet`）**：M1b–M8 期间未迁移域仍走旧 `send()`（`reqId = 0`）并经 `Networks_Manager.addListeners` 接收 `FrameKind.Push`；`_ensurePushPipeline()` 遇到 `!_migratedPushMsgSet.has(msgName)` 直接 `return`，绝不提前且双次派发旧域事件（M9 删除 `_migratedPushMsgSet` 门控）。
  - **纯推送错误分支保护（`errorCode === 0` + `onPushError`）**：在 Phase 1/2 之前统一读取 `getResponseErrorCode(data)`；仅 `errorCode === 0` 才运行 Phase 1 committer → `_emitCoreCommitted` → Phase 2 `LegacyEventSink.emitCommitted` → Phase 3 `onPushEffect`；非零错误码（如 `MsgRlwLevelClearValidated` 验算失败，见 [Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/rogueLike/mains/Gateway.ts#L412-L419)）**仅路由到 `onPushError`**，绝不误发成功事件（`MsgCommonServerDisconnect` 恒带非零 `ServerDisconnect0001`，已按传输控制帧由 `AppCore` 直订 `Networks_Manager.onPush`，不进入本管线）。
  - **写超时对账与 `MpwModel` 错误解锁矩阵**（超时丢弃与心跳探活规则见 5.1）：`MpwModel` 在发送 `MsgMpwExecuteWarOperation` 的统一封装 `catch` 中解锁 `ActionPlanner` 回 `Idle`：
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
const _committedListeners = new Map<MsgName, Set<(data: unknown) => void>>();
const _pushEffects        = new Map<MsgName, Set<(data: unknown) => Promise<void> | void>>();
const _pushErrorHandlers  = new Map<MsgName, Set<(data: unknown) => Promise<void> | void>>();
let _unsubAnyPush: (() => void) | null = null;

function _emitCoreCommitted(msgName: MsgName, data: unknown): void {
    const listeners = _committedListeners.get(msgName);
    if (listeners == null) {
        return;
    }
    for (const listener of Array.from(listeners)) {
        try {
            listener(data);
        } catch (error) {
            Logger.warn(`[Networks_Rpc] onCommitted listener failed for ${msgName}:`, error);
        }
    }
}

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
        // Phase 1.5: 核心非 UI 跨模块同步订阅（与 LegacyEventSink 解耦）
        _emitCoreCommitted(msgName, data);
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
        if ((!_responseCommitters.has(msgName)) && (!_committedListeners.has(msgName)) && (!_pushEffects.has(msgName)) && (!_pushErrorHandlers.has(msgName))) {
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
    _emitCoreCommitted(msgName, data);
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

/** 供核心非 UI 模块（src/internal.ts）在 Response 与 Push 成功提交后同步响应，零依赖 LegacyEventSink。 */
export function onCommitted<K extends MsgName>(
    msgName  : K,
    listener : (data: Networks_NetProtocolMap.NetResponseMap[K]) => void,
): () => void {
    _ensurePushPipeline();
    _migratedPushMsgSet.add(msgName);
    let set = _committedListeners.get(msgName);
    if (set == null) {
        set = new Set();
        _committedListeners.set(msgName, set);
    }
    const wrapped = (data: unknown): void =>
        listener(data as Networks_NetProtocolMap.NetResponseMap[K]);
    set.add(wrapped);
    return () => {
        set?.delete(wrapped);
        if (set?.size === 0) {
            _committedListeners.delete(msgName);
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
    _committedListeners.clear();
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

| 里程碑 | 主题 | 核心交付范围（细节见 3–5 章） | 前端 `send` | `ReadResource`（升级 / 删 Barrier） | 旧壳（删 / 迁） |
| :---: | :--- | :--- | :---: | :---: | :---: |
| **M0** | Kestrel WS 传输现代化（**可独立上线**）+ `Twgs.Tests` | Kestrel `Http1AndHttp2`、严格注册序、单原子门控、`_queuedBytes` 16 MB、固定 `15s` 写超时、`PeriodicTimer`、UTC `Timer.cs`、建 `Twgs.Tests` | 0 | 0 | 0 |
| **M1a** | `tw.v2` 8B 帧头、Wire v1 适配、`NetEndpoints`/`RpcResult<TS>` 与 HTTP/2 底座 | 4 处 Proto + `0000–0005` + `NetEndpoints.Generated.cs` + `NetHandlerRegistry` + Wire v1 适配 + `NmhPublics` fallback + `RpcReplyGrainCallFilter` + HTTP/2 `/api/public/*` 通用中间件 + 前端 `WebsocketConnection`/`Manager`/`HttpClient` | 0 | 0 | 0 |
| **M1b** | 前端同步 RPC 底座、守卫式 Push 与 ESLint | `Retry`、`LegacyEventSink`、`Rpc`（`_migratedPushMsgSet` / `onCommitted` / `onPushError`）、`transport` 隔离、`LegacyCommandBridge`、作用域 ESLint | 0 | 0 | 0 |
| **M2 ⭐** | 纯 `ReadResource` + IDB v9 `{ raw: true }` + HTTP 首域 + 样板域【评审停靠点；可独立上线】 | `Misc`/`Users`/`NormalMap`/`Mm` 终态 `*Handlers.cs`（`MmGetReviewingMaps` 直查库）+ 开放 `/api/public/normal-maps/*`（4 条 WS 暂留 fallback）+ Bug #1 + `git mv LegacyReadResource.ts` + IDB v9 删 `_cache`/惰性裸存（无 CAS）+ `TimerModel` 心跳 + CF Cache Rule | 54 | 12 / 删 1 | 2 / 3 |
| **M3** | `Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GM`【可独立上线】 | 6 域 `*Handlers.cs` + `GrainChat*` + Bug #2/#3 + 开放 4 类榜单（5 端点，WS 暂留 fallback） | 26 | 5 / 0 | 0 / 6 |
| **M4** | `Mcr` + `Mfr` + `Ccr`【可独立上线】 | 3 域房间 `RpcResult.WithPushes` + 改造 `GrainMpwManager.create{Mcw,Ccw,Mfw}AndBroadcast` + Bug #6 | 45 | 12 / 0 | 0 / 3 |
| **M5** | `Mrr` + `Mmr` + `At` + `Atr`【可独立上线】 | 4 域 `*Handlers.cs` + `GrainAutoTourney` + Bug #5（4 锦标赛读留守 WS） | 42 | 13 / 0 | 0 / 4 |
| **M6** | `Mpw` + `Ww` + `Replay`【可独立上线】 | `Immutable<WoContainer>` + 34 Executors + 自动行动推送 + Bug #4/#7 + 开放 `Replay`/`CoStatistics`（5 条 WS 暂留 fallback）+ `MpwModel` 错误解锁矩阵 | 30 | 15 / 删 1 | 0 / 3 |
| **M7** | `Spm` + `Me` + `Campaign` + `Cm`【可独立上线】 | 4 域 `*Handlers.cs` + 大入参 `Immutable<T>` + 开放 Campaign 地图 Raw（2 条 WS 暂留 fallback） | 44 | 14 / 删 3 | 0 / 4 |
| **M8** | `RogueLike` + `Rm`【可独立上线】 | 2 域 `*Handlers.cs` + 开放 RogueLike 地图 Raw（2 条 WS 暂留 fallback）+ `onPushError` | 38 | 8 / 删 2 | 0 / 2 |
| **M9** | 最终收口与全量验收 | `StrictRequireRequestId = true`、退役 18 条 HTTP 已覆盖只读 WS 请求端、`FreezeAndValidate(true)` 覆盖 262 条 WS RPC、清理全部过渡层（保留 `DispatchSeq`） | 0 | 0 | 0 |
| **合计** | **全仓覆盖** | **底座 + M2–M8 按域一次性写成终态（每 Grain 只改 1 次）+ M9 收口** | **279 + 删 1 = 280** | **79 + 删 7 = 原 86** | **2 + 25 = 27** |

### 6.2 逐里程碑施工卡片

#### M0 · Kestrel WS 传输现代化与永久 `Twgs.Tests`（沿用旧协议，零前端改动）
- **改动**：落地 4.3（发送泵/背压/固定 `15s` 写超时/四态 `_closeState`）与 4.4.1、4.4.3（Kestrel `ListenAnyIP` + `Http1AndHttp2`、`Program.cs` 注册序与 `StoppingAsync`、`UseWebSockets` 先于压缩、`/health`、`long _gateState`、`PeriodicTimer` 仅踢未登录连接、UTC `Timer.cs`）；新建 `Twgs.Tests` 加入 `TinyWarsGameServerCs.sln`。
- **验收**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`；`dotnet test Twgs.Tests --verbosity quiet`（覆盖分片重组与异常归还、`BoundedChannel(512)`/`_queuedBytes` 16 MB 仅在 `_closeState == Open` 触发 `abort()` 且 `GracefulDraining` 时 `TryWrite == false` 不触发 `abort()` 不吞 `MsgCommonServerDisconnect`、固定 `15s` 写超时、未登录 `60s` 踢除而登录态不误踢、`ServerConfigurationManager` 先于 Silo 启动与 `StoppingAsync` 存活、先置 `StoppingFlag` 返 `503`/双检防 TOCTOU/排空后播 `MsgCommonServerDisconnect`、空载零等待停机、并发 `closeGracefully()`、`PeriodicTimer` 取消、UTC 对齐、`updateOnLogout`、`/health == 200`）。旧客户端零改动连入验收。*建议先独立部署验证 TLS、反代与 PM2 10s 停机。*

#### M1a · `tw.v2` 8B 帧头、Wire v1 适配、`NetEndpoints`、`RpcResult<TS>` 与 HTTP/2 底座
- **改动**：
  - `TinyWarsExternals`：落地 3.2（4 处 Proto + `ProtoGenerator` 重编跑 `publish.bat`，保留 `MessageContainerAccessor.cs` 与过渡 `createNetPacket(this MessageContainer)`）与 3.3（错误码 `0000–0005`）；
  - 后端：落地 4.1、4.3、4.4.2 通用中间件底座（含置于 `UseRateLimiter()` 之前的无条件 `/api/public/*` `ACAO: *` + `Expose-Headers: Retry-After` 中间件与 `[Immutable]` `PublicHttpPayload` 零拷贝包装）、4.5（单一 `NetPacket`、`RpcResult<TS>`、`DispatchSeq`、`RpcReplyGrainCallFilter`、`RpcContext<TS>`、`AddProtobufSerializer()`、`NetHandlerRegistry` 含心跳 `maxBurst: 3`、`tw.v2` 协商与 Wire-Level v1 适配、10 步管线）；**280 个旧 `Nmh*.cs`、`MessageContainerAccessor.cs` 与既有 `createNetPacket()` 调用点零改动**，仅将 `NmhPublics.cs`（346 行）改为同步 `tryParseFallback(msgCode, cSpan, out runFallback)`（在 `RunReceiveLoopAsync` 同步解析后移交 Step 10），并删 487 死项在 `NetRequestLimiter.cs` 中的条目；
  - 前端：删 487 死项，落地 5.1(1–3)（`Logger.checkIsLogEnabled()`、`HttpClient.ts`、`WebsocketConnection.ts`、`Manager.ts` 与 `@deprecated send`）。
- **验收**：核查两份 `publish.bat` 日志与 diff；`dotnet build` + `dotnet test Twgs.Tests`（验证 Wire v1 适配在 4–5B 短帧、`> 2 MB` 大包、缺 field `1` 入站及广播下零故障、`NmhPublics` 同步 `cSpan` 解析在坏包回 `0004` 且不跨 `async` 持有接收缓冲、`DispatchSeq` 去重且 `reqId == 0` 不多发 `0002`、断连不丢推、错误纠偏 `WithPushes` 保留推送与 `PushTargetKind.RequesterConnection` 仅推发起连接、`SystemError` 回包、`NetHandlerRegistry` 校验、`MsgCommonHeartbeat` `maxBurst: 3`、`migrated ∪ fallback == AllRequestMsgCodes`、Filter `MsgCode` 校验、真实单进程 Silo 往返/保序/`RequestContext.Remove`/异常不发包与局部租借归还）；客户端 `npm run check`、`HttpClient` 单测、适配 3 个引用 `MessageContainer.ts` 的测试（`infra-batch1`、`network-lang-store`、`notifications-dispatcher` L705）并完成 `tw.v2` 冒烟。

#### M1b · 前端同步 RPC 底座、守卫式三阶段 Push 管线、`transport` 隔离与作用域 ESLint
- **改动**：落地 `Retry.ts`、`LegacyEventSink.ts`、`Rpc.ts`（含 `_migratedPushMsgSet`、`onCommitted`、`onPushError`、`SyncApply<K, R>`）、`DomainReadModelRegistry`（按 `transport` 隔离中止）、`LegacyCommandBridge.ts`（`LegacyUiShell` 注入 sink）及 5.1(6) `AppCore.ts`（`MsgCommonServerDisconnect` 直订 `Networks_Manager.onPush`）与 `eslint.config.ts`（首期覆盖 `src/networks/**`、`src/appSessions/AppCore.ts`）；更新 `src/internal.ts` 与 `AGENTS.md` 禁手改清单。*至此 M1 可按后端先发、前端后发（回滚仅限客户端先回滚）独立上线。*
- **验收**：`npm run check` + ESLint + 单测覆盖 `_migratedPushMsgSet` 防双派发、失败纯推送进 `onPushError`、`onCommitted` 在 `LegacyEventSink == null` 时仍于 `Response` 与 `Push` 同步触发且 `try/catch` 隔离、`MsgCommonServerDisconnect` 禁重连且经 `Networks_Manager.onPush` 触发弹窗不被 `Networks_Rpc` 吞掉、非零 `FrameKind.Push`（非 `Disconnect`）仍触发 `onServerError` Toast、写超时丢弃、`transport: "http-public"` 不被断线/登出中止、`registerCommitter`、三阶段 Push 顺序、先删 pending 再 `onResponseCommit`（抛错 `reject`）、`LegacyEventSink` 抛错隔离、TS 拒绝 `async apply`、`maxAutoRetryWaitMs`、`reqId === 0` 静音、`forceReconnect()`、DEV 环形缓冲、7 项 `LEGACY_EVENT_NAME_OVERRIDES`、`legacyModelCommand` 全错误解锁，及 `internal-modules`、`app-core-bootstrap`。

#### M2 · ⭐ 纯 `ReadResource`、IDB v9 `{ raw: true }`、`HttpClient` 首域与样板域（`Misc`/`Users`/`NormalMap`/`Mm`）【评审停靠点；可独立上线】
- **前置配置**：在 Cloudflare 配置 **Cache Rule：`URI Path starts with /api/public/` → `Eligible for cache` + 遵循源站 `Cache-Control`**。
- **后端**：`Misc`/`User`/`NormalMap`/`Mm` 一次性重写为终态 `*Handlers.cs` 并删旧 `Nmh*.cs`/`NmhPublics` 分支/`NetRequestLimiter` 条目（4 个已迁 HTTP 的 NormalMap 纯只读 WS 入口暂留 fallback 至 M9，`NmhNormalMapGetBriefData*` 改调 `GrainNormalMapManager`，`NmhMapGetRawData` 复用共享 `NormalMapRaw` LRU / `getEncodedMapRawData()`）；`MmGetReviewingMaps` 直接下沉至 `MmHandlers`（不占用 `GrainNormalMapManager(0)` 锁）；Login `ctx.replyNow` + `pushAsync<TS>` 9 推、`_invalidatePublicInfoCache()`、`getPublicInfoRawBytes()`/`getPublicInfo()`、`PhMapNormalMapBriefData` 标志位、Bug #1（`MsgUserGetPublicInfoArray` 保留 `ctx.RequestId == 0` `< 1000` 旧推送扇出兼容至 M9）；按 4.4.2 落地 `GrainNormalMapManager`/`GrainNormalMap` 写序契约，HTTP Grain 只读方法返回 `[Immutable]` 包装 + `[ReadOnly]`，并同步开放 5 个 `/api/public/normal-maps/*` 端点（`MapTag`、`MsgUserGetPublicInfoArray`、`MmGetReviewingMaps` 留守 WS）。
- **前端**：落地 5.3（`git mv` `LegacyReadResource.ts`、纯 `ReadResource.ts`、`defineDomainReadResource`、IDB v9 删 `_cache`/范围扫描/`getAllDataDict(range, { rawOnly })`/`yieldToMainThread()`（零 CAS 升级代码）、`KeyedWriteBehindQueue`、`createVersionedIdbFetcher`、`RpcReadResource.ts`、`NormalMapBriefDataResource`（`brief-batch` 残差 `> 100` 分块）、`UserPublicInfoResource` 含 `Users_Proxy` 分块兼容 `AtSetInitialBracketsPanel`）；将 `AppCore.ts`（`MsgUserLogin`/`MsgUserSilentLogin`/`MsgUserLogout`/`MsgCommonLatestConfigVersion`）迁至 `Networks_Rpc.onCommitted`、`Users_Model.ts`（`MsgUserLogout`）迁至 `registerCommitter` 并移除对应 `Notifications_Dispatcher` `Msg*` 监听；删 `TimerProxy.ts`、`gameConfigs/Gateway.ts`，3 旧壳入 `internalLegacy.ts`；单点 `registerCommitter`；落地 5.1(5) `TimerModel.ts`；按 5.6 删 7 死 `Msg*Failed`（保留 `MsgUserSetDiscordInfoFailed`）；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（Login 9 推、`syncOtherTabs`、Bug #1 及 `MsgUserGetPublicInfoArray` `reqId == 0` 旧推送扇出、`MmGetReviewingMaps` 绕过 `GrainNormalMapManager(0)`、NormalMap 零激活/写序/单调 `modifiedTime`/`(mapId, modifiedTime)` 复合键 `NormalMapRaw` LRU 防在途回写旧数据投毒、`brief-snapshot` 仅 `isEnabled`、`brief-batch` `no-store`、`enabled-versions` 弱 `ETag` `304`、无条件 CORS 中间件先于 `UseRateLimiter` + **无 `Origin` 请求仍返 `Access-Control-Allow-Origin: *`** + `Retry-After` 暴露 + 零 `Vary: Origin` + 双档限流 + 伪造 IP 防护、`404 no-store`、`application/x-protobuf` 压缩）；`npm run check` + ESLint + `read-resource`/`auth-user-store`/`domain-read-models-m3`/`app-core-bootstrap`（验证无 `installLegacyEventSink()` 时 `app-core-bootstrap` 仍正常流转、`setData` 不吞掉 `force: "restart"` 而 `invalidate`/`clearMemory` 会中止丢弃、自动重登仅 `business_error` 踢登录、活连 `timeout`/`system_error` 调 `forceReconnect()`、无 `rAF` 可完成、`getAllDataDict` 单条损坏不挂起且 `rawOnly: true` 零解压跳过旧记录、跨通道合并与 `brief-snapshot` 含 `v + 1 > versions[id]` 时接纳并单调推进版本不入 `deltaIds` 及 `brief-batch > 100` 分块）+ 全链路联调（确认边缘 `h2`/`h3`、零 `OPTIONS`、`CF-Cache-Status: HIT`、阿里云压缩、IDB v9 零 `onblocked`、删 `_cache` 无残留、`10s`/`4s` 心跳与 HoL 防护、时钟零漂移）。**停下待用户验收/独立上线后推进 M3–M8**。

#### M3 · `Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GM`【可独立上线】
- **改动**：6 域后端一次性重写为终态 `*Handlers.cs`（5 个榜单 WS 入口暂留 fallback 至 M9）、`GrainChat*`、Bug #2/#3；按 4.4.2 开放 5 个榜单 `/api/public/*` 端点；前端迁 6 域、5 `ReadResource`、6 旧壳入 `internalLegacy.ts`（`MsgGmSetUserPrivilege` 迁 `Users_Model.init()`）；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（验证非法 `configVersion`/`campaignId`/`mapId` 返 `404 no-store` 且不激活无效 Grain/不污染词典）；`npm run check` + ESLint + `internal-modules`、`chat-store`、`mail-store`、`broadcast-changelog-store`、`domain-read-models-*` + 冒烟。

#### M4 · `Mcr` + `Mfr` + `Ccr`【可独立上线】
- **改动**：3 域房间后端一次性重写为 `RpcResult.WithPushes` `*Handlers.cs`；按 4.2 改造 `GrainMpwManager.create{Mcw,Ccw,Mfw}AndBroadcast` 解耦 M4/M6；修 Bug #6；前端迁 3 域、12 `ReadResource`、3 旧壳入 `internalLegacy.ts`，删 3 死 `MsgMcr*Failed`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（房间 Filter 顺序、`Msg*StartWar` 严格先于 `MsgMpwCommonBroadcastGameStart` 与 Bug #6）；`npm run check` + ESLint + `internal-modules`、`domain-read-models-*` + 冒烟。

#### M5 · `Mrr` + `Mmr` + `At` + `Atr`【可独立上线】
- **改动**：4 域后端一次性重写为终态 `*Handlers.cs`、`GrainAutoTourney.exeAtSet*` 返回 `RpcResult.WithPushes`、修 Bug #5（4 锦标赛读留守 WS）；前端迁 4 域、13 `ReadResource`、4 旧壳入 `internalLegacy.ts`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（Filter 顺序、`exeAtSet*` 顺序与 Bug #5）；`npm run check` + ESLint + `internal-modules`、`domain-read-models-*` + 冒烟。

#### M6 · `Mpw` + `Ww` + `Replay`【可独立上线】
- **改动**：`GrainMpwWar` + 34 Executors 按 4.2 一次性重写为终态 `*Handlers.cs`（5 个 Replay/CoStatistics WS 入口暂留 fallback 至 M9；`_checkAndHandleAutoAction` 落库后自行推 `PlayerPushes`）；修 Bug #4 与 Bug #7；按 4.4.2 开放 6 个 `/api/public/replays/*` 与 `co-statistics` 端点（4 个私有读留守 WS）；前端迁 3 域与 15 `ReadResource`（按 5.3 迁 `ReplayInfoResource`、拆 `_replayInfoArrayAccessor`；将 `MpwModel.ts` 的 `MsgMpwWatchGet{Incoming,Outgoing}Info` 迁至 `Networks_Rpc.onCommitted`；按 5.4 落地 `MpwModel` 错误解锁矩阵与实例/状态守卫；`HandleBoot` 显式传 `suppressErrorToast: true`；`updateOnMsgMpwCommonBroadcastGameStart` 走 `onPushEffect`；先迁 25 个 `Requesting*.ts`、`WarSessionController.ts`、`Users_Model`）；3 旧壳入 `internalLegacy.ts`，删 3 死 `MsgMpw*Failed`；Barrier `6→5`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（入参零 `Clone()`、迷雾视角、`ExcludeRequesterConnection`、Op N/N+1 顺序无 `RequestContext` 泄漏、自动行动推送、Replay 活跃窗口 0 SQL / 3 处写序与 `infoVersion` / 淘汰标脏 / 分桶越界 `404 no-store` / 封口中间桶 `?v={bucketHash}` `immutable`（配 C#/TS 共享 FNV-1a 黄金向量单测）与边缘 3 桶无版本戳 `max-age=300` / `1 <= replayId < nextReplayId` / `info-batch no-store` / `versions` 弱 `ETag` `304` / single-flight、Bug #4/#7）；`npm run check` + ESLint + `internal-modules`、`active-war-store`、`war-session-controller`、`domain-read-models-*` + `versions`/范围读 `{ rawOnly: true }` 一次性 CDN 重同步/分桶 `404` 降级/二次对账（含 `info-bucket` 含 `v + 1 > versions[id]` 时接纳并单调推进版本不入 `deltaIds`）/`info-batch > 100` 分块/跨通道合并与 `MpwModel` 解锁矩阵联调。

#### M7 · `Spm` + `Me` + `Campaign` + `Cm`【可独立上线】
- **改动**：4 域后端一次性重写为终态 `*Handlers.cs`（2 个 Campaign Raw WS 入口暂留 fallback 至 M9；大入参 `Immutable<T>`）；按 4.4.2 开放 Campaign 地图 Raw 端点（`SpmSave*`/`SpmGetReplayData`/`MeMapData*` 留守 WS）；前端迁 4 域、14 `ReadResource`（大包写 `timeoutMs: 60_000`、`MeModel`/`SpmModel` 同步捕获 `userId`，将 `SpmModel.ts` 的 `MsgSpmValidateSrw` 迁离 `Notifications_Dispatcher`），拆 3 Barrier（`5→2`）；先迁 `BwCursorView.ts`、`WarSessionController.ts`、`MapPreviewActions.ts`，4 旧壳入 `internalLegacy.ts`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（不存在 ID `404 no-store` 不激活 Grain、同秒连改 `modifiedTime` 严格递增且先原子写盘后广播）；`npm run check` + ESLint + `internal-modules`、`single-player-dual-wars`、`domain-read-models-*`。

#### M8 · `RogueLike` + `Rm`【可独立上线】
- **改动**：2 域后端一次性重写为终态 `*Handlers.cs`（2 个 RogueLike Raw WS 入口暂留 fallback 至 M9；`RlwSave` 入参 `Immutable<T>`）；按 4.4.2 开放 RogueLike 地图 Raw 端点（`RlwSave` 留守 WS）；前端迁 2 域、8 `ReadResource`（同步捕获 `userId`、`MsgRlwSubmitLevelClear`/`MsgRlwLevelClearValidated` 迁至 `Networks_Rpc.onCommitted`/`onPushEffect` 并脱离 `Notifications_Dispatcher`，`MsgRlwLevelClearValidated` 失败纯推送走 `onPushError`），拆 2 Barrier（`2→0`）；迁 `SpwTopPanel.ts:326`、`SpwWarMenuPanel.ts:175`、`AutoWarOpManager.ts:175` 失败恢复链；2 旧壳入 `internalLegacy.ts`，删 4 死 `MsgRlw*Failed`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（不存在 ID `404 no-store` 不激活 Grain、同秒连改 `modifiedTime` 严格递增且先原子写盘后广播）；`npm run check` + ESLint + `internal-modules`、`roguelike-*`、`domain-read-models-*`。

#### M9 · 最终收口与全量验收
- **改动**：切 `StrictRequireRequestId = true`，按 3.2 退役 18 个 HTTP 已覆盖纯只读 WS 请求端（删 18 个旧 `Nmh*.cs`、旧 `exe*` Grain 方法与 `Notifications_Mapping`/旧 proxy 残余，重跑 `ProtoGenerator/publish.bat`）；`NetHandlerRegistry.FreezeAndValidate(true)` 强制校验剩余 **262 条 WS RPC** 100% 覆盖；删 `NetClientConnection` Wire-Level v1 适配、空壳 `NmhPublics.cs`、`NetRequestLimiter.cs`、`MessageContainerAccessor.cs`、过渡期 `createNetPacket(this MessageContainer)`、fallback 与旧 `INetService.send(...)`（**保留 `DispatchSeq` 与 `_pendingEmitDispatches`**）；客户端删 `Networks_Manager.send()`/`getMessageName()`、`reqId === 0` 静音、`_migratedPushMsgSet`、`LegacyReadResource.ts`、`CachedDataAccessor.ts`、`ReadResource.ts` 旧工厂重导出、`DomainReadModelRegistry.registerBarrierAccessor`；合并 `cached-data-accessor.test.mjs` 入 `read-resource.test.mjs` 并删旧文件；更新测试与 `AGENTS.md`/`.agents/skills/`。
- **全量门禁**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet` + `dotnet test Twgs.Tests --verbosity quiet`（262 条 WS RPC 100% 覆盖、零 Legacy）；前端 `npm run check`、`npx eslint`（非 legacy 全覆盖）、`npm run build`、全量 `npm test`（终态 `83/58/25/79/0`、`Msg*Failed` 仅余 4 个、且 `src/internal.ts` 核心非 legacy 模块对 `Notifications_Dispatcher` `Msg*` 事件监听数为 `0`）。

---

## 7. 进度跟踪、启动模板与关键红线速查

### 7.1 里程碑进度跟踪表

| 里程碑 | 状态 | 备注 / 提交记录 |
| :---: | :---: | :--- |
| M0 · Kestrel WS 传输现代化 + `Twgs.Tests` | `[ ]` | 可独立上线 |
| M1a · `tw.v2` 8B 帧头 + Wire v1 适配 + `NetEndpoints` / HTTP/2 底座 | `[ ]` | 服务端先发 |
| M1b · 前端同步 RPC 底座、守卫式 Push、`transport` 隔离与 ESLint | `[ ]` | 客户端后发 |
| M2 ⭐ · 纯 `ReadResource` + IDB v9 `{ raw: true }` + HTTP 首域 + 样板域 | `[ ]` | CF Cache Rule 前置；评审停靠点 |
| M3 · `Chat`/`Broadcast`/`ChangeLog`/`Mail`/`Lb`/`GM` | `[ ]` | 可独立上线 |
| M4 · `Mcr`/`Mfr`/`Ccr` | `[ ]` | 可独立上线；含 `GrainMpwManager` 解耦 |
| M5 · `Mrr`/`Mmr`/`At`/`Atr` | `[ ]` | 可独立上线 |
| M6 · `Mpw`/`Ww`/`Rw` | `[ ]` | 可独立上线 |
| M7 · `Spm`/`Me`/`Campaign`/`Cm` | `[ ]` | 可独立上线 |
| M8 · `RogueLike`/`Rm` | `[ ]` | 可独立上线 |
| M9 · 最终收口与全量验收 | `[ ]` | 退役 18 条只读 WS；262 条 100% 覆盖 |

### 7.2 新会话启动提示词模板

> 请阅读 `docs/architecture/net-request-id-and-rpc.md` 并结合根目录 `AGENTS.md` 及 `.agents/skills/`，严格按照规格执行里程碑 **M0**（只做本里程碑范围，完成后运行本里程碑验证命令并更新文档进度表）。

### 7.3 关键红线速查

- **Kestrel 与部署顺序**：`Program.cs` 严格按 `ServerConfigurationManager → UseOrleans → NetService/WarValidator` 注册，排空必留在 `StoppingAsync`（先置 `StoppingFlag`，登记后双检防 TOCTOU）；`UseWebSockets()` 必先于 `UseResponseCompression()`（显式追加 `"application/x-protobuf"`），`/api/public/*` 无条件 CORS 响应头中间件必先于 `UseRateLimiter()`；M2 上线前必配 Cloudflare Cache Rule（见 4.4.1–4.4.3）。
- **HTTP/2 缓存投毒与安全**：公开端点禁依赖条件式 `UseCors()`，必用无条件响应头中间件恒定输出 `Access-Control-Allow-Origin: *` 与 `Access-Control-Expose-Headers: Retry-After`（零 `Vary: Origin`，防无 `Origin` 请求污染 Cloudflare 缓存）；`UseForwardedHeaders` 必限可信 `KnownIPNetworks` 写 `RemoteIpAddress`，禁直信 `CF-Connecting-IP`；HTTP Grain 只读方法必标 `[ReadOnly]` 并以 `[Immutable]` 包装返回零拷贝；`NormalMapRaw` LRU 必用 `(mapId, modifiedTime)` 复合键且读盘后复查版本防 1 年 `immutable` 投毒；全部 `404`/错误/`*-batch` 强制 `no-store`；版本化 `ETag` 必用内容哈希弱 `ETag` + `GetTypedHeaders().IfNoneMatch` 弱比较；Replay 封口中间桶必带 `?v={bucketHash}` 走 `immutable`（C#/TS 共享 FNV-1a 黄金向量），`brief-batch`/`info-batch` 残差必按 `<= 100` 分块；地图 Raw 写盘强制严格单调 `modifiedTime` + 原子 `File.Move` 且先落盘再广播（见 4.4.2、5.3）。
- **WS `tw.v2` 与 Wire v1 回滚**：先判 `isV2` 再做帧长守卫（`isV2 ? len<8 : len<2`，防丢 4–5B 短 v1 帧）；入站缺 field `1` 丢弃、出站预留 16B 头；`NmhPublics` fallback 必在 `RunReceiveLoopAsync` 同步路径解析 `cSpan` 后再入 `async`；客户端发 `tw.v2` 后不可单边回退服务端至 M0；`flags` Bits `2..7` 恒为 `0`；仅未登录连接做 `60s` 空闲踢除，发送泵双受 `BoundedChannel(512)` 与 `_queuedBytes` 16 MB 约束且 `TryWrite == false` 必先判 `_closeState == Open` 才 `abort()`（防 `GracefulDraining` 吞停服广播）（见 3.1、4.3–4.5）。
- **Orleans Grain 与 Filter**：禁将 `RpcReplyTarget`/`connectionId`/`Action` 委托或活可变 `IMessage` 塞入 Grain 签名或 `RpcResult<TS>`；`RpcReplyGrainCallFilter` 在 `context.Invoke()` 前必移除 `RequestContext` 并校验 `MsgCode`；唯一发包权靠 `DispatchSeq` 认领，断连不丢推（M9 保留 `DispatchSeq`）；过渡期 Step 10 必守卫 `if (requestId > 0 && !hasReplied(requestId))`（见 4.1–4.2、4.5）。
- **前端网络与错误恢复**：M1b–M8 必保留 `_migratedPushMsgSet` 门控与 `errorCode === 0` 守卫（失败纯推送走 `onPushError`）；`src/internal.ts` 核心模块禁依赖 `LegacyEventSink` 或 `Notifications_Dispatcher` `Msg*` 事件（统一走 `registerCommitter` / `onCommitted` / `onPushEffect` / `onPushError`）；`MsgCommonServerDisconnect`（恒带非零 `ServerDisconnect0001`）须由 `AppCore` 直订 `Networks_Manager.onPush` 并保留禁重连拦截，其余非零 `FrameKind.Push` 保留 `onServerError` Toast；禁迟到写回包僵尸提交与写专属反向探活钩子；`MpwModel` 解锁与 `AppCore` 自动重登必严守各自错误矩阵及实例/状态守卫；`dispatchDecoded` 先删 pending 再 `try/catch` 提交；`SyncApply` 禁 `async`（见 5.1、5.4、5.6）。
- **前端 `ReadResource` 与 IDB v9**：禁引 TanStack Query；`ReadResource.ts` 保持零全局副作用；断线/登出绝不中止 `"http-public"`；**严禁升 IDB 版本号（保持 `9` 防 `onblocked` 白屏）**，删 `_cache`，`Store1.getAllDataDict` 逐条 `decode` 包 `try/catch` 且禁用依赖 `rAF` 的 `Timer_TimerModel.checkAndCallLater()`，全 19 表仅保留 `{ raw: true }` 惰性兼容读（零 CAS 升级代码，M6 `StoreMpmFullReplayInfo` 传 `{ rawOnly: true }` 一次性走 CDN `info-bucket` 重同步）；HTTP+WS 写版本、`isLocalFresh` 与快照/桶对账必按 wrap-safe `isVersionAtLeast`（`((actual - target) >>> 0) < 0x80000000`）单调推进并回放 delta，禁用严格 `===`（见 5.3）。
- **生成与环境规则**：改 `ProtoGenerator/index.ts` 先重编 `index.js` 再跑 `publish.bat` 并核 diff；`CommonProto.proto` 禁整读、`reserved` 仅数字；禁手改生成产物；PowerShell 5.1 用 `;` 不用 `&&`/`||`；临时迁移脚本放仓库外用后删除；后端回归测试统一进 `Twgs.Tests`；未要求勿 stage/commit。
