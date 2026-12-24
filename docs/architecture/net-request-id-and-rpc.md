# TinyWars Kestrel WS 8B 帧头（`tw.v2`）与全链路 RPC 改造规格与里程碑蓝图

> **文档定位**：TinyWars 跨三仓实施 **Kestrel 原生 WebSocket 8B 对齐瘦帧头（`tw.v2`）、编译期强类型 `NetEndpoints` / `RpcContext<TS>` 静态注册、Turn 锁内构造期编码 `RpcResult<TS>` + 单一出口 `emitRpcResult`、前端零依赖单 epoch `ReadResource` / IDB v9 裸存、守卫式 Push 管线与 Legacy Bridge** 的唯一权威规格与 M0–M9 主线（+ 可选 **M10** 静态大资源 HTTP/2 CDN 卸载）里程碑蓝图。
> **背景与约束**：远期将接入 **React + Tailwind** 渲染非棋盘 UI（不做 URL 路由），Egret 仅保留战局棋盘与地图预览；施工期间不并行开发其他功能。**M0**（Kestrel WS，沿用旧协议）可独立先行上线；**M1（M1a+M1b）** 在短维护窗口内前后端协同切换 `tw.v2`（老 v1 连接收到单帧旧格式 `MsgCommonServerDisconnect` 提示刷新后断开，不维护 Wire-Level v1 双路径解析器）；**M2–M8** 按域一次性重写（每个 Grain 全程只改 1 次，纯 WS `tw.v2` 运行）并独立上线；**M9** 统一退场过渡层并校验全部 **280** 条 WS RPC 100% 覆盖；**M10（独立可选）** 在不阻塞主线与 React UI 迁移的前提下，仅将 4 核心 + 1 可选大块静态资源卸载至 Kestrel HTTP/2 `/api/public/*`。每里程碑独立可编译、可测、可运行；新会话结合根目录 `AGENTS.md` 与 `.agents/skills/`（`tinywars-proto-config-pipeline`、`tinywars-local-dev`）按章执行。
> **涉及仓库（同级于 `d:\Project\TinyWars\`）**：`TinyWarsExternals`（`CommonProto.proto`、`ProtoGenerator`、`ErrorCodeGenerator`）、`TinyWarsGameServerCs`（.NET 10 + Orleans 9.1.2 单进程 co-hosted Silo + 永久 xUnit 工程 `Twgs.Tests`）、`TinyWarsClientInVite`（Vite 8 + TypeScript 6 ESM）。

---

## 1. 核心架构不变量（Non-Negotiable Invariants）

1. **主线纯 Kestrel WS（`tw.v2`）+ 可选 M10 静态资源卸载**：M0–M9 主线全量运行于 Kestrel 原生 WS（5 类榜单、`CoStatistics`、`enabled-versions`、`replays/versions`、`brief`/`info` 单条与批量、全部 11 个私有读、6 个强实时/动态接口均永久留守 WS；取消 `/api/private/*` 与 `httpAccessToken`）。M1 短窗口协同切流 `Sec-WebSocket-Protocol: tw.v2`，未协商出 `tw.v2` 的老连接直接发单帧旧格式 `MsgCommonServerDisconnect` 提示刷新并断开（不维护手写 Wire-Level v1 编解码器与 `isV2` 双路径）。仅大块静态不可变资源（3 类地图 Raw + `ReplayData` + 可选 `brief-snapshot`）拆为独立可选阶段 **M10** 卸载至 HTTP/2 `/api/public/*` (见 3.1、4.3、4.4.2)。
2. **8 字节瘦帧头、单份规范 `MsgXxx.S` 缓存与单一不可变 `NetPacket`**：所有 `tw.v2` WS 帧统一为 `[uint32 requestId][uint16 msgCode][uint8 flags][uint8 reserved][protobuf]`，`MessageContainer` 仅作 `msgCode` 注册表，`flags` Bits `2..7` 恒为 `0`（零自定义帧内压缩与前端主线程解压）。12 个缓存 Grain（18 处缓存）仅存单份原始 `MsgXxx.S` `ReadOnlyMemory<byte>` 供 WS `NetPacket` 直出（M10 若开放静态端点则通过 `[ReadOnly]` + `[Immutable]` 包装复用单份原始字节，防 Orleans 9 隐式深拷贝至 LOH）；全链路仅用不可变 `NetPacket`，取消 `PooledPacket` 与引用计数；如需私有大快照下行压缩仅用 Kestrel 原生 RFC 7692 `permessage-deflate` + 逐帧 `DisableCompression` (见 3.1–3.2、4.1、4.3–4.4、4.6)。
3. **100% Grain Turn 锁内构造期编码 `RpcResult<TS>` + 单一出口 Step 10 `emitRpcResult`**：彻底去除 Grain RPC 回包上的 `connectionId`、`RpcReplyTarget`、`INetService` 回包耦合及委托反射（仅保留会话生命周期与主动广播推送）。全部 Grain RPC 统一返回 `Task<RpcResult<TS>>`，构造瞬间即在 Turn 锁内同步编码为不可变 `NetPacket`（防跨线程泄漏与跨 Schema 错包）。**已砍掉 `RpcReplyGrainCallFilter`、`RequestContext`、`DispatchSeq` / `_pendingEmitDispatches` 与 `ctx.dispatchAsync`**：正常处理器统一由 **`NetService` Step 10** 这唯一出口调用 `INetService.emitRpcResult`（Login 早发走 `ctx.replyNow`，`MpwHandlers` 因果保序走 `ctx.emitNow`），严格保证 `reply → syncOtherTabs → pushes` 且发起连接断连不丢推；`GrainMpwWar.exeMpwExecuteWarOperation` 返回 `MpwExecuteWarOperationResult`，由 `MpwHandlers` 在 `emitNow` 后投递自动行动 (见 4.1–4.2、4.5)。
4. **`ProtoGenerator` 强类型 `NetEndpoints` + 泛型 `RpcContext<TS>` + M1a–M8 零二次重写**：服务端仅生成极简 `NetEndpoints.Generated.cs`，各域 `*Handlers.cs` 以 `Func<TC, RpcContext<TS>, Task<RpcResult<TS>>>` 静态注册，由 C# 编译期封死 `msgCode`/`TC`/`TS` 错配（Bug #5/#7）、漏返与错返；`FreezeAndValidate()` 做启动期与（M9 起）**280 条** WS RPC 100% 覆盖校验。M1a–M8 未迁移域仍经 `@deprecated send()`（`tw.v2` 帧头 `requestId = 0, FrameKind.Push`）走 `NmhPublics` fallback，保持 280 个旧 `Nmh*.cs` 零二次重写，M9 统一收口并清理全部过渡层 (见 3.2、4.3)。
5. **单原子停机门控、精确字节预算背压、固定写超时、UTC 时钟与永久 `Twgs.Tests`**：M0 迁至 Kestrel 原生 `WebSocket`，严格按 `ServerConfigurationManager → UseOrleans → NetService/WarValidator` 注册（排空留在 `StoppingAsync`），使用 `long _gateState` 单原子门控、`PeriodicTimer`（仅未登录连接 `60s` 空闲踢除，登录态交 RFC 6455 Ping/Pong）、`BoundedChannel(512)` + `_queuedBytes` 16 MB 双重背压、固定 `15s` WS 写超时与直读 UTC 的 `Timer.cs`；长期维护 `Twgs.Tests` (见 4.3–4.4)。
6. **前端纯净传输层、单飞心跳探活与写超时统一丢弃**：`Networks_Manager` 对 `LegacyEventSink` 与业务消息名零依赖，仅保留 `MsgCommonServerDisconnect` 传输级禁重连拦截（因该帧恒带非零 `ServerDisconnect0001`，`AppCore` 直接经 `Networks_Manager.onPush` 订阅弹窗，不入 `Networks_Rpc` 成功管线；其余非零 `errorCode` `FrameKind.Push` 仍由 `Networks_Manager` 触发 `onServerError` Toast）与 `onAnyPush` 钩子；分层超时 `15s`/`30s`/`60s`，超时统一删除并零解码丢弃迟到回包（无 `_lateWriteReqIds` 与写专属反向探活钩子），半开死链由 `TimerModel` 的 `10s`/`8s` 单飞心跳 + `hasSlowWriteInFlight()` 防护检测（无 `getSocketBufferedAmount()` 趋势检测）；`MpwModel` 在 `catch` 中按完整错误矩阵解锁 `ActionPlanner` (见 5.1、5.4)。
7. **不引入 TanStack Query：纯单 epoch `ReadResource` + 保持 IDB v9 全表 `{ raw: true }`**：坚持 ~200–250 行零依赖单 epoch `ReadResource.ts`（M2 `git mv` 旧版为 `LegacyReadResource.ts` 兼容 M3–M8），所有失效与写入共用单个 per-key `epoch` 与单一在途槽位（取消双 epoch 与独立 `force: "restart"` `AbortController`）。保持 IDB 版本 `9`（防 `onblocked` 白屏），彻底删除 `Store1`/`Store2` `_cache`，全部 19 表统一 `{ raw: true }` 惰性裸存并兼容读取旧 Gzip（零 CAS 原地升级代码、无 `{ rawOnly }` 选项），配合 `yieldToMainThread()` 分帧解码；M2 `StoreNormalMapBriefData` 借 `hasMrwFogRule != null` 自然覆写，M6 `StoreMpmFullReplayInfo` 借范围扫描 + WS `MsgReplayGetReplayInfoArray` 按 `<= 100` 分块同步 (见 5.3)。
8. **守卫式 Push 管线、`onCommitted` 核心解耦与全错误解封 Legacy Bridge**：`Networks_Rpc` 通过 `onAnyPush` 驱动管线（M1b–M8 受 `_migratedPushMsgSet` 门控，Phase 1/2 前必查 `getResponseErrorCode(data) === 0`，非零直接返回；**砍掉 `onPushError`**，唯一带失败语义的 `MsgRlwLevelClearValidated` 直订 `Networks_Manager.onPush`）；`src/internal.ts` 核心模块跨模块订阅（Response + Push）统一走 `Networks_Rpc.onCommitted`，彻底脱钩 `LegacyEventSink` / `Notifications_Dispatcher` `Msg*` 事件；`SyncApply` 与 ESLint 静态封死 `async apply`；`LegacyEventSink.emitCommitted` 隔离异常；~79 个纯透传命令不双包，`LegacyCommandBridge` 维护 7 项 `LEGACY_EVENT_NAME_OVERRIDES` 并在任意 `NetworkRequestError` 下派发 `failedEvent` (见 5.4–5.6)。

---

## 2. 跨端通信架构图

```mermaid
flowchart LR
    subgraph Client["TinyWarsClientInVite (TS 6 + Vite 8)"]
        direction TB
        ReactOrApp["React / AppCore\n(async/await + ESLint;\ndirect call for pass-through)"]
        LegacyPanel["Legacy Egret Panels\n(0 edits across 123 files)"]
        LegacyBridge["LegacyCommandBridge + 25 Thin Facades\n(internalLegacy.ts; 7 overrides;\nowns 3 Msg*Failed)"]
        Model["Domain *Model / *Provider + *Commands.ts\n(sync applyMsgXxx + onPushEffect)"]
        Rpc["Networks_Rpc\n(_migratedPushMsgSet M1b-M8;\nerrorCode==0 guard;\nonCommitted + 3-phase Push pipeline)"]
        EventSink["Networks_LegacyEventSink\n(internal.ts; try/catch isolated)"]
        RpcRes["Networks_RpcReadResource\n(defineDomainReadResource;\ncreateBatchLoader 0ms;\nWS version diff + <=100 chunks)"]
        ReadRes["Pure ReadResource.ts (79)\n(0-dep; single epoch; git mv Legacy M2-M8;\nbounded L1 LRU; write-behind;\nIDB v9 raw:true, no CAS/_cache)"]
        Retry["Networks_Retry\n(0000/0001/0005;\nlimiter = 16)"]
        HttpCli["HttpClient.ts (Optional M10)\n(/api/public/* 4+1 static GET;\nno auth/cookies; AbortSignal RST_STREAM)"]
        NM["Networks_Manager + NetProtocolMap\n+ WebsocketConnection (tw.v2)\n(8B frame; onAnyPush; 15/30/60s discard;\nDisconnect->no reconnect; hasSlowWriteInFlight;\nforceReconnect; DEV Inspector)"]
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
        RpcRes -.->|"M10 optional static"| HttpCli
        Model --> Retry
        Retry -->|"WS RPC"| NM
        Retry -.->|"M10 optional HTTP/2"| HttpCli
    end

    subgraph Server["TinyWarsGameServerCs (.NET 10 + Orleans 9 + Kestrel + Twgs.Tests)"]
        direction TB
        PublicHttp["Kestrel HTTP/2 /api/public/* (Optional M10)\n(4 core raw/replayData + 1 opt brief-snapshot;\nUnconditional ACAO:*; CF Cache Rule;\n404 no-store; LRU + single-flight)"]
        WS["NetService.HandleWebSocketAsync\n(tw.v2 only; non-tw.v2 -> v1 Disconnect;\n10-step guard; sole emitRpcResult in Step 10)"]
        Registry["NetEndpoints.Generated.cs\n+ NetHandlerRegistry\n(O(1) array; compile-time TC/TS;\nNmhPublics fallback M1a-M8;\nM9: 280 WS RPCs)"]
        Grains["~20 *Handlers.cs + 37 Grains\n(0 RpcReplyTarget in Grains;\nRpcResult(TS) encodes in Turn;\nMpwHandlers: emitNow + autoAction)"]
        Reply["INetService.emitRpcResult / push\n(no Filter / no DispatchSeq;\nreply skip != drop pushes;\nsingle immutable NetPacket)"]
        Pump["NetClientConnection\n(native WS; _closeState 4-state;\nChannel(512) + _queuedBytes 16MB;\nfixed 15s timeout; local rent >4KB;\noptional permessage-deflate)"]
        Cache[("12 Grains / 18 Caches\nSingle canonical MsgXxx.S raw\nReadOnlyMemory(byte)")]
        WS --> Registry --> Grains
        Grains -->|"direct Task return"| WS
        WS -->|"Step 10 emitRpcResult"| Reply
        Grains -.->|"Login replyNow / Mpw emitNow"| Reply
        Reply --> Pump
        WS -->|"SystemError / guard fallback"| Pump
        Cache --> Grains
        Cache -.->|"M10 optional [Immutable]"| PublicHttp
    end

    HttpCli <-.->|"Optional M10: HTTP/2 + protobuf\n(edge br/gzip; public / no auth)"| PublicHttp
    NM <-->|"WS 8B frame (tw.v2)\n[4B reqId][2B msgCode][1B flags][1B rsv][C/S]"| WS
    Pump -->|"Response / SystemError: reqId + flags\nPush: reqId=0 + FrameKind.Push"| NM
```

---

## 3. 传输帧头、Proto、代码生成与错误码规范

### 3.1 WebSocket 8 字节对齐无压缩二进制帧协议规范

所有 WebSocket 二进制帧（上行与下行）统一采用 8 字节小端对齐帧头：

| 字节偏移 | 长度 | 编码 | 含义 |
| :---: | :---: | :--- | :--- |
| `0..3` | 4 字节 | `uint32` LE | `requestId`：`0` = 服务端 Push（及 M1–M8 过渡期 `@deprecated send()` 的 `tw.v2` 帧）；`1..0xFFFFFFFF` = 客户端 RPC（全局单调自增，回绕跳过 `0`，严禁重连/销毁时重置） |
| `4..5` | 2 字节 | `uint16` LE | `msgCode`：`MessageContainer` 字段号（当前最大 `584`，上限 `65535`） |
| `6` | 1 字节 | `uint8` | `flags`（见下表） |
| `7` | 1 字节 | `uint8` | `reserved`：恒置 `0`（预留协议版本/扩展槽） |
| `8..N-1` | `N - 8` 字节 | 裸 Protobuf | 上行 = 裸 `MsgXxx.C`；下行 = 裸 `MsgXxx.S` 或 `MsgCommonError.S` |

`FrameFlags` 位定义（`byte`）：
- **Bits `0..1`（`FrameKind = flags & 0x03`）**：`0 = Push`（`requestId == 0`，及过渡期旧 `send()`）；`1 = Request`（`requestId > 0`）；`2 = Response`（`requestId > 0`）；`3 = SystemError`（`msgCode = 2` 即 `MsgCommonError`，可带 `requestId > 0` 或 `0`）。
- **Bits `2..7`**：**恒置 `0`**。服务端与客户端收到 `(flags & 0xFC) != 0` 的帧一律拒收（服务端回 `SystemError(requestId, 0004)`，客户端丢弃并记 Warn）。
- **协议协商切流（`Sec-WebSocket-Protocol: tw.v2`）与短窗口协同发布**：
  - M0 仅服务端迁至 Kestrel，沿用旧 v1 协议独立上线（零前端改动）。
  - **M1（M1a+M1b）在短维护窗口内前后端协同发布**：客户端沿用原 `serverUrl` 以 `new WebSocket(url, "tw.v2")` 发起握手；Kestrel 检测到 `"tw.v2"` 时调 `AcceptWebSocketAsync("tw.v2")`，所有获准进入业务管线的连接 100% 使用 8B 帧头。
  - 若旧浏览器标签页/旧缓存未携带 `"tw.v2"`：服务端无子协议 accept 后立即发送**一帧预编码的旧 v1 格式 `MsgCommonServerDisconnect`（`ErrorCode = ServerDisconnect0001`）**提示用户刷新并 `CloseOutputAsync`（~10 行），**彻底删除手写无分配 Wire-Level v1 入站/出站编解码器与 `isV2` 双路径分支**。
  - **回滚约束（RFC 6455）**：客户端发 `tw.v2` 后若服务端未回显该头，浏览器会直接断开握手——因此客户端已切 `tw.v2` 后不支持单边把服务端回退至 M0，需协同回退或向前修复。
- **取消自定义 WS 帧内压缩与缓冲池引用计数**：
  - 私有读均为 1:1 单播，无需 `PooledPacket` 或引用计数（`SpmSave` 库内本就为压缩字节），`> 4 KB` 帧仅在 `SendLoopAsync` 局部 `ArrayPool<byte>.Shared.Rent` + `try/finally Return`（见 4.3）。
  - 如实测私有大快照下行带宽成为瓶颈，则开启 Kestrel 原生 RFC 7692 `permessage-deflate`（`WebSocketAcceptContext { DangerousEnableCompression = true, DisableServerContextTakeover = true }`）并按帧设置 `WebSocketMessageFlags.DisableCompression`：**对 `< 4 KB` 小帧与含敏感凭据帧（`MsgUserLogin`、`MsgUserSilentLogin`、`MsgUserRegister`、`MsgUserSetPassword`、`MsgUserResetPasswordWithEmail`、`MsgUserCompleteAccount`）强制禁用压缩（防 CRIME/BREACH 且零 CPU 开销），仅对 `>= 4 KB` 非敏感快照开启压缩**。
  - 大块公开静态资源（3 类地图 Raw + `ReplayData` + 可选 `brief-snapshot`）留待独立可选阶段 **M10** 卸载至 HTTP/2 `/api/public/*`（见 4.4.2）。
- **帧长守卫**：所有获准进入管线的 `tw.v2` 连接（及客户端）收到 `< 8` 字节二进制帧一律丢弃（无旧 v1 短帧双分支）。

### 3.2 `CommonProto.proto` 与 `ProtoGenerator/index.ts` 改动（M1a）

文件：`../TinyWarsExternals/utils/ProtoGenerator/protoSrc/CommonProto.proto`（edition `2024`，**禁整文件读**；`reserved` 仅允许数字）。保持 `NetMessage.MessageContainer` 原样仅作 `msgCode` 注册表，共 **4 处精准改动**：
1. **`NetMessage.MsgUserGetPublicInfoArray.S`（约 L4686–4689）**：新增 `repeated User.UserPublicInfo userPublicInfoArray = 3;`。
2. **退役死协议 `MsgGmDeleteSpmAllScoreAndReplay`（L4302、L7739–7749）**：`487` 改为 `reserved 487;` 并删除 message 定义；前端同步删除 `UserGameManagementPanel._btnDeleteAllSpmRank`（L74）、`GmProxy` 与 `Mapping.ts` 对应项（后端 `NetRequestLimiter.cs` 死项随 M1a 清理该条，整文件于 M9 删）。
3. **`Map.NormalMapBriefData`（约 L860–875）**：新增无 `[default = false]` 的 `bool hasMrwFogRule = 12;` 与 `bool hasMrwNonFogRule = 13;`（借 edition `2024` 显式存在性识别旧 IDB 缓存，消除冷缓存排位筛选 `RawData` 风暴）。
4. **`NetMessage.MsgCommonError.S`（约 L4409–4415）**：新增无默认值的 `uint32 retryAfterMs = 2;`。

> **协议保持说明（M9 不退役任何活跃 WS 协议）**：5 个榜单、`CoStatistics`、`enabled-versions`、`replays/versions`、`brief`/`info` 单条与批量全部永久留守 WS；即便后续实施可选 **M10** 卸载 4+1 个大块静态资源，WS 对应协议仍保留作为单一权威与降级回退，因此 M9 仅校验并收口全部 **280 条**活跃 WS RPC，无需删减 `CommonProto.proto`。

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

**推进策略**：按第 6 章执行——`M0`（Kestrel WS + `Twgs.Tests`，沿用旧协议独立上线）→ `M1a`/`M1b`（短窗口协同切流 `tw.v2`、`NetEndpoints`/`RpcContext<TS>`/`RpcResult<TS>`、`NmhPublics` fallback 与前端 RPC 底座；无 Filter、无 `DispatchSeq`、无 Wire-Level v1 编解码器）→ `M2–M8`（每域一次性重写为终态 Grain + `*Handlers.cs`，每个 Grain 只改 1 次，主线纯 WS）→ `M9`（切 `StrictRequireRequestId = true`，全部 **280 条** WS RPC 100% 覆盖并清理过渡层）→ *可选 `M10`*（独立按需开放 4 核心 + 1 可选 `/api/public/*` 静态大资源 HTTP/2 CDN 端点）。

### 4.1 单一不可变 `NetPacket`、构造期编码 `RpcResult<TS>`、`RpcContext<TS>` 与单一出口 `emitRpcResult`

1. **`Twgs.Common/src/Net/NetPacket.cs`**：
   ```csharp
   using System.Collections.Immutable;
   using Google.Protobuf;
   using Orleans;
   using Orleans.Concurrency;

   namespace Twgs.Common.Net;

   /// <summary>
   /// 唯一不可变原始 Protobuf 载荷包（RPC 回包、Push、广播、12 个缓存 Grain 共享复用）。
   /// 单一规范格式（MsgXxx.Types.S 原始字节，无自定义帧内压缩标记），供 WS 写出（可选 M10 HTTP/2 可复用）。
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

   /// <summary>非泛型显式 RPC 回包目标（仅驻留 MainServer Handler / Step 10 调用栈，绝不进入 RequestContext 或 Grain 边界）。</summary>
   public readonly record struct RpcReplyTarget(
       string ConnectionId,
       uint   RequestId,
       ushort ExpectedMsgCode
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

   /// <summary>供 Step 10 与 ctx.emitNow 共享 emitRpcResult 统一有序发包的非泛型接口（零委托、携带不可变 NetPacket 供校验 MsgCode 防跨 Schema 错包）。</summary>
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
   /// 既封死跨线程可变引用泄漏，也供 emitRpcResult 校验 MsgCode 防跨 Schema 错包。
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

       /// <summary>③ 多标签页同步写、多人/严格序写与需发纠偏推送的错误响应（如 GrainAutoTourney.exeAtRegister）：Turn 内编码后由 emitRpcResult 保证 reply → syncOtherTabs → pushes 严格有序；无后续推送的错误响应直接调 Ok(err)。</summary>
       public static RpcResult<TS> WithPushes<TS>(
           TS                              response,
           int?                            syncOtherTabsUserId = null,
           ImmutableArray<PushInstruction> pushes              = default
       ) where TS : class, IMessage<TS>
           => new(new NetPacket(NetMsgCodeOf<TS>.Value, response.ToByteArray()), syncOtherTabsUserId, pushes);
   }
   ```
   - **构造期编码与 `Immutable<T>` 边界**：`RpcResult.Ok` / `WithPushes` 在 Grain `return` 时（Turn 锁内）完成单次 `ToByteArray()`（零额外开销），带来 3 项收益：
     - ① 封死调用方（另一 Grain、可选 HTTP 端点、单测）误读活可变 Protobuf 引用（如 [GrainRlwUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/RogueLike/GrainRlwUser.cs#L91-L103) 直挂 `this._rlwWorldSave`、[GrainNormalMap.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/NormalMaps/GrainNormalMap.cs#L770-L778) 直挂内部子字段）；
     - ② Grain 内部组合复用（如 [GrainAutoTourney.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/AutoTourneys/GrainAutoTourney.cs#L718-L768) 调 `exeAtGetRegistrationInfo`、[GrainUser.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Users/GrainUser.cs#L1081-L1083) 调 `exeUserGetPublicInfo`）可直接把 `res.Packet` 拼入 `PushInstruction`；
     - ③ 引入官方 `Microsoft.Orleans.Serialization.Protobuf 9.1.2`（`builder.Services.AddSerializer(sb => sb.AddProtobufSerializer())`）后仅需服务大入参 `Immutable<TC>`（如 `WoContainer`、`MsgMcrCreateRoom.Types.C`、`SpmSave`/`MeMapData`/`RlwSave`），不牵连出参 `MsgXxx.Types.S`。
   - **显式单一出口（不引入 `RpcReplyGrainCallFilter` / `RequestContext` / `DispatchSeq`）**：借助 `requestId` 匹配回包后，绝大多数 RPC 不依赖跨请求的微秒级到达顺序；全站唯一需要严格因果保序的 `GrainMpwWar.exeMpwExecuteWarOperation` 改为由 `MpwHandlers` 调 `ctx.emitNow(...)` 后再投递 `checkAndHandleAutoActionRecursively()`（见 4.2），彻底免除全 Silo `IIncomingGrainCallFilter`、隐式 `RequestContext` 传递、嵌套泄漏风险与双发原子认领。

2. **`Twgs.MainServer/src/Net/RpcContext.cs`（泛型 `RpcContext<TS>`，真编译期锁死 `TS`）**：
   - 封装 `INetService`、`IClusterClient`、`RpcReplyTarget Target`、`ConnectionId`、`RequestId`、可空 `int? RequesterUserId`。
   - 常规处理器直接 `return await grain.exeXxx(...);`（由 `NetService` Step 10 统一调用 `emitRpcResult`）；仅以下 2 个极少数早发编排方法返回 `RpcResult<TS>.AlreadyReplied`：
     ```csharp
     public sealed class RpcContext<TS> where TS : class, IMessage<TS> {
         public INetService    NetService      { get; }
         public IClusterClient ClusterClient   { get; }
         public RpcReplyTarget Target          { get; }
         public string         ConnectionId    => this.Target.ConnectionId;
         public uint           RequestId       => this.Target.RequestId;
         public int?           RequesterUserId { get; }

         /// <summary>
         /// 仅供“必须先回包、再发起多条异步初始化推送”的编排（如 MsgUserLogin / MsgUserSilentLogin）使用：
         /// 立即发出响应并返回 RpcResult&lt;TS&gt;.AlreadyReplied，避免 Step 10 重复发送。
         /// </summary>
         public RpcResult<TS> replyNow(TS response) {
             _ = this.NetService.replyNow(this.Target, new NetPacket(this.Target.ExpectedMsgCode, response.ToByteArray()));
             return RpcResult<TS>.AlreadyReplied;
         }

         /// <summary>
         /// 仅供“必须先完成 reply + pushes 入队、再触发下一条 Grain 消息”的编排（如 MpwHandlers.HandleExecuteWarOperation）使用：
         /// 立即同步调用 emitRpcResult 并返回 RpcResult&lt;TS&gt;.AlreadyReplied，避免 Step 10 重复发送。
         /// </summary>
         public RpcResult<TS> emitNow(RpcResult<TS> result) {
             _ = this.NetService.emitRpcResult(this.Target, result);
             return RpcResult<TS>.AlreadyReplied;
         }
     }
     ```
   - **登录编排**：`UserHandlers` 直接 `await grain.exeUserLogin(...)` 拿回结果对象（含 `UserSelfInfo`），先 `var ret = ctx.replyNow(s);`，再发 9 条登录初始化推送（仅非 `isAutoRelogin` 发全量初始化推送），最后 `return ret;`。

3. **正交 `INetService`（M1a 引入，过渡期保留旧 `send(...)`，M9 删除）**：
   - **Push-only**（恒发 `requestId = 0, FrameKind.Push`）：`push(in ConnectionIdType, NetPacket)`、`push(int userId, NetPacket, excludeConnectionId?)`、`push(in IEnumerable<int>, NetPacket, excludeConnectionId?)`、`pushBroadcast(NetPacket, bool usersOnly, excludeConnectionId?)` 及泛型 **`pushAsync<TS>(..., Task<RpcResult<TS>>, ILogger)`**（`UserHandlers` 登录 9 推可直接包裹已迁移纯返回 Grain 调用，M3/M5 随 `Mail`/`Broadcast`/`Mrr`/`Mmr` 迁移接入；`MmGetReviewingMaps` 已于 M2 下沉至 `MmHandlers` 直查 `StoreForMapEditorData`，不再经 `GrainNormalMapManager(0)`；保留 `Task<NetPacket>` 重载供过渡期/未迁移场景）。
   - **显式有序 Reply 与唯一发包入口**：
     - `bool emitRpcResult(in RpcReplyTarget target, IRpcEmitResult emit)`（正常处理器仅在 Step 10 调用，战局操作由 `MpwHandlers` 调 `ctx.emitNow` 并返回 `AlreadyReplied`）：
       1. 先校验 `!emit.IsAlreadyReplied` 且 `emit.Packet.MsgCode == target.ExpectedMsgCode`；
       2. 尽最大努力向发起连接执行 `reply(target, emit.Packet)`（`target.RequestId > 0` 且连接仍存活时 `tryMarkReplied` 并以 `FrameKind.Response` 入队；`target.RequestId == 0` 过渡期 `@deprecated send()` 直接以 `FrameKind.Push` 入队）——**若发起连接已断开导致 `reply` 跳过，绝不中断后续推送**（避免玩家在 DB 落库期间断线导致对手棋盘/房间/其他标签页永久失步）；
       3. 无条件继续执行 `if (emit.SyncOtherTabsUserId is int uid) push(uid, emit.Packet, excludeConnectionId: target.ConnectionId)` → 遍历 `emit.Pushes` 按 `PushTargetKind` 分派（`RequesterConnection` 仅在连接仍存活时调 `push(target.ConnectionId, p.Packet)`；`User`/`Users`/`BroadcastAll`/`BroadcastUsersOnly` 按 `p.ExcludeRequesterConnection` 排除 `target.ConnectionId`）。
     - `bool replyNow(in RpcReplyTarget target, NetPacket packet)`（仅早发编排如 Login 使用）：直接调用 `reply(target, packet)`。
     - `bool reply(in RpcReplyTarget target, NetPacket packet)`：先做 `O(1)` 校验 `packet.MsgCode == target.ExpectedMsgCode`；`target.RequestId > 0` 时原子调 `connection.tryMarkReplied(target.RequestId)` 后以 `FrameKind.Response` 入队 `_sendChannel`（已回包或已关连静默返 `false`）；`target.RequestId == 0`（M1–M8 旧 `send()` 过渡路径）跳过 `tryMarkReplied(0)` 并以 `FrameKind.Push` 入队 `_sendChannel`（M9 删除 `requestId == 0` 过渡分支）。

### 4.2 终态统一 `Task<RpcResult<TS>>` Grain 契约与 34 个战局执行器

全部 280 个处理器与 37 个 Grain 终态彻底脱钩 `connectionId`、`RpcReplyTarget` 与 `INetService` **RPC 回包耦合**（`GrainUser` 仅保留 `tryAddUserConnection`/`kickConnections` 等会话生命周期方法；**服务端主动广播/定时/后台推送**如 `GrainNormalMapManager` 版本/标签广播、`GrainReplayManager` 版本广播、`GrainCampaign`/`GrainRlwCampaign` 时间戳广播、`GrainMpwWar` 后台自动行动与终局广播继续使用 `INetService.push` / `pushBroadcast`）。全部 Grain RPC 统一返回单一泛型 **`Task<RpcResult<TS>>`**（构造期已编码为不可变 `NetPacket`），按 3 种工厂方法区分场景：

- **① 非缓存读、单目标命令及无后续推送的错误响应（~75%）**：返回 `RpcResult.Ok(s)`，由 Step 10 零重编码 `reply`。
- **② 12 个缓存 Grain（18 处缓存）**：仅存单份规范 `MsgXxx.S` 原始字节（供 WS `NetPacket` 直出，可选 M10 静态端点可复用），返回 `RpcResult.FromPreEncoded<TS>(rawBytes)`。
- **③ 多标签页同步写、多人/严格序写与需发纠偏推送的错误响应（~20%，~55 个，含原 `[SyncOtherTabs]`、房间、聊天、`GrainAutoTourney`、`GrainMpwWar`）**：返回 `RpcResult.WithPushes(s, syncOtherTabsUserId, pushes)`，由 `emitRpcResult` 原子完成 `reply → syncOtherTabs → pushes`（无后续推送的错误分支直接返回 `RpcResult.Ok(err)`；需附带纠偏推送的错误分支如 `GrainAutoTourney.exeAtRegister` 的 `0002`/`0004`/`0005` 仍通过 `WithPushes` 保留 `PushInstruction.ToRequesterConnection(...)`；`GrainAutoTourney.exeAtDeleteUser`、`GrainCampaign.exeCmCreateCampaignMap` 与 `GrainRlwCampaign.exeRmCreateLevel` 同样使用 `PushInstruction.ToRequesterConnection(...)`）。
  - **原 `[SyncOtherTabs]`（~25 个）**：如 `NmhUserSetNickname` 下沉为 `GrainUser.exeUserSetNickname(string nickname)`（失败直接返回 `RpcResult.Ok(err)`，成功返回 `RpcResult.WithPushes(s, syncOtherTabsUserId: this._userId)`）。
- **M4 房间开局广播解耦（`GrainMpwManager`）**：`GrainMpwManager.create{Mcw,Ccw,Mfw}AndBroadcast` 去掉 `connectionId` 参数并返回 `MsgMpwCommonBroadcastGameStart` 推送载荷，由 `Grain{Mcr,Ccr,Mfr}Room.exeStartWar` 统一返回 `RpcResult.WithPushes(Msg*StartWar.S, pushes: [PushInstruction.ToUsers(..., broadcastGameStart)])`，解耦 M4/M6 并保证 `StartWar` 回包严格先于开局广播。

**34 个战局操作执行器（`Common.postProcessMpwWarOperation`，M6）**：
- `MessageCreator` 返回 `MsgMpwExecuteWarOperation.Types.S`；删除 `Executor.sendResponseForError`（错误直接返回带 `WarId` 的失败 `RpcResult.Ok<MsgMpwExecuteWarOperation.Types.S>(errWithWarId)`，顺带修复 Bug #4）。
- 定义返回封装：
  ```csharp
  [Immutable]
  [GenerateSerializer]
  public readonly record struct MpwExecuteWarOperationResult(
      [property: Id(0)] RpcResult<MsgMpwExecuteWarOperation.Types.S> RpcResult,
      [property: Id(1)] bool                                         ShouldTriggerAutoAction
  );
  ```
- `GrainMpwWar.exeMpwExecuteWarOperation(int requesterUserId, Immutable<WoContainer> actionContainer)` 返回 `Task<MpwExecuteWarOperationResult>`（彻底去掉 `string connectionId`！）；**Grain 内落库后不再自行调用 `checkAndHandleAutoActionRecursively()`**。
- `postProcessMpwWarOperation` 不再落库前直调 `netService.push`，返回 `(HalfwayActions, RequesterReply, PlayerPushes)`（`PlayerPushes` 使用 `ExcludeRequesterConnection: true` 排除发起连接，迷雾视角 `requesterReply` 即使离线也生成）。
- **非 RPC 自动行动须在落库后自行推送**：`GrainMpwWar._checkAndHandleAutoAction()`（[GrainMpwWar.cs](file:///d:/Project/TinyWars/TinyWarsGameServerCs/Twgs.Grains.Common/src/Wars/GrainMpwWar.cs#L1171-L1182)，覆盖 Bot、回合切换、Boot、战局事件等后台自动行动）同样走 `postProcessMpwWarOperation`；改为纯返回后，**必须在 `_checkAndStoreOperationData` + `_updateBriefInfoAndStoreWarData` 落库完成之后自行遍历 `PlayerPushes` 调用 `this._netService.push(...)`**（同时修复旧代码落库前推送的隐患），防止后台自动行动停止向玩家推送。
- **Handler 显式保序（零 Filter、零委托回调）**：`MpwHandlers` 收到 `opRes` 后先同步完成 `emitNow` 入队，再投递后续自动行动：
  ```csharp
  var opRes = await warGrain.exeMpwExecuteWarOperation(ctx.RequesterUserId!.Value, new Immutable<WoContainer>(c.ActionContainer));
  var ret   = ctx.emitNow(opRes.RpcResult);
  if (opRes.ShouldTriggerAutoAction) {
      _ = warGrain.checkAndHandleAutoActionRecursively();
  }
  return ret;
  ```
  严格保证 4 步因果顺序：1. Grain 内 MySQL 落库并返回 `MpwExecuteWarOperationResult` → 2. `MpwHandlers` 调 `ctx.emitNow` 同步将 Op N `reply` 与全部 `pushes` 写入 `_sendChannel` → 3. 投递 `checkAndHandleAutoActionRecursively()` 到 Grain 邮箱 → 4. Op N+1 才开始执行。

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
   - `FreezeAndValidate(bool requireFullCoverage)` 生成不可变 `HandlerEntry?[]`（以 `ushort msgCode` 为索引，`O(1)` 零分配查表）；**M9 传 `true`** 强制校验 `NetEndpoints.AllRequestMsgCodes`（全部 **`280`** 条活跃 WS RPC）100% 覆盖（M1a–M8 另由 `Twgs.Tests` 单测断言 `migratedCodes ∪ fallbackCodes == AllRequestMsgCodes`）。
   - **默认策略**（`0` 为全局桶 `(50, 25)`；默认 `allowAnonymous = false`、`forbidGuest = false`、`rateLimit = RateLimitTier.Default`）：
     - `allowAnonymous: true`（8 个）：`MsgCommonHeartbeat`、`MsgCommonLatestConfigVersion`、`MsgUserLogin`、`MsgUserLogout`、`MsgUserRegister`、`MsgUserRequestPasswordVerificationCode`、`MsgUserResetPasswordWithEmail`、`MsgUserSilentLogin`；
     - `RateLimitTier`：`Default = (2, 1)`、`HighFreqRead = (20, 10)`、`BatchRead = (20, 10)`、`SlowWrite = (1, 1/4)`、`Cooldown30s = (1, 1/30)`、`Cooldown200s = (1, 1/200)`，保留自定义 `RateLimitRule(maxBurst, recoveryPerSec)`；**`MsgCommonHeartbeat` 须显式配 `new RateLimitRule(maxBurst: 3, recoveryPerSec: 1)`**（退役历史 `1/5, 1` 的 `burst = 1`，防止定时/`visible`/`online` 单飞探活叠加触发 `0000`）。
   - **M1a–M8 零二次重写过渡机制**：
     - **M1a 不改动 280 个旧 `Nmh*.cs` 文件**！仅对 `NmhPublics.cs`（346 行）做一次性简单替换：把 `handle(..., MessageContainer msg)` 改为 **`tryParseFallback(ushort msgCode, ReadOnlySpan<byte> cSpan, out Func<Task>? runFallback)`**，内用 `switch (msgCode)` 在 `RunReceiveLoopAsync` 同步路径内完成 `MsgXxx.Types.C.Parser.ParseFrom(cSpan)` 并封装可执行委托（严禁将 `ReadOnlySpan<byte>` 传入 `async` 边界或引用复用接收缓冲）。
     - Step 6 查 `NetHandlerRegistry.TryGet(msgCode)` 未命中时，先查全局桶（`0001`）再同步调 `NmhPublics.tryParseFallback(...)`（失败回 `0004`），将生成的委托交给 Step 10 托管执行（~10 行代码，保持旧 `NetRequestLimiter` 与旧行为零变化）。
     - **M2–M8** 每迁一个域，**直接把该域 `Nmh*.cs` 一次性重写为终态纯返回 `*Handlers.cs`** 并调用 `reg.Map(...)`，当场删除该域旧 `Nmh*.cs`、`NmhPublics.cs` 对应 `case` 及 `NetRequestLimiter.cs` 中该域条目；**M9** 随 `StrictRequireRequestId = true` 删除空壳 `NmhPublics.cs` 与 `NetRequestLimiter.cs`。

2. **`NetClientConnection`（`Twgs.MainServer/src/Net/NetClientConnection.cs`，原生 `WebSocket`）**：
   - 直持 `WebSocket`、`connectionId`（`Guid.NewGuid().ToString("N")`）、`ipAddress`（`RemoteIpAddress?.ToString() ?? ""`）。
   - **纯 `tw.v2` 8B 帧头（零 Wire-Level v1 双路径）**：`NetService.HandleWebSocketAsync` 在握手阶段检测 `Sec-WebSocket-Protocol: tw.v2`——未携带 `"tw.v2"` 的老连接无子协议 accept 后立即发送单帧预编码旧 v1 `MsgCommonServerDisconnect`（`ErrorCode = ServerDisconnect0001`）并 `CloseOutputAsync` 提示刷新（~10 行）；**彻底删除 `isV2` 字段、~30 行 `CodedInputStream` Wire-Level v1 入站/出站编解码器、`span.Length < 2` 双帧长守卫与 16B 头预留**。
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
     - **零跨线程 `IMessage`、零引用计数写出**：发送泵出队项仅含 `(uint RequestId, byte Flags, NetPacket Packet)`——`frameLen <= 4096` 时复用发送泵私有 `byte[4096]` scratch buffer 写 8B 小端帧头 + `Payload` 单次 `SendAsync`；`frameLen > 4096`（如 `GrainMfrRoom` 静态信息与私有大快照）仅在单读者 `SendLoopAsync` 局部 `ArrayPool<byte>.Shared.Rent(frameLen)` → 拼头写出 → `finally Return`（零 LOH、零跨线程引用计数），并扣减精确 `_queuedBytes`。若实测启用 Kestrel 原生 `permessage-deflate`，须对 `< 4 KB` 与敏感认证帧传 `WebSocketMessageFlags.DisableCompression`。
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
   - `app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(20), KeepAliveTimeout = TimeSpan.FromSeconds(15) });`（**须置于 `app.UseResponseCompression()` 之前**）；`app.MapGet("/health", () => Results.Ok("ok"));`；WS 请求交 `netService.HandleWebSocketAsync(context)`（M1a 起未带 `tw.v2` 子协议的老连接发单帧旧 v1 `MsgCommonServerDisconnect` 后断开，见 3.1、4.3）。
   - **永久后端测试工程 `Twgs.Tests`（M0 创建并加入 `TinyWarsGameServerCs.sln`）**：长期承载 Kestrel 传输、`tw.v2` 握手与旧连接断开提示、门控与背压、限流、`NetHandlerRegistry`、真实单进程 Orleans Silo、7 处 Bug 回归及可选 M10 HTTP/2 静态端点测试（各里程碑验收范围见 6.2）。

2. **主线写序契约（M2–M8）与独立可选阶段 M10（Kestrel HTTP/2 `/api/public/*` 静态大资源卸载）**：
   - **主线（M0–M9）纯 WS 运行，不强绑 HTTP/2 CDN**：5 个榜单（`mrw-rank`/`spm-overall`/Campaign/Rlw）、`CoStatistics`、`enabled-versions`、`replays/versions`、`brief`/`info` 单条与批量全部永久留守 WS；**取消** Replay `info-bucket`、跨语言 FNV-1a `bucketHash`、弱 `ETag`（`XxHash64`）+ `IfNoneMatch`、跨通道版本对账缓冲与 18 个端点双协议维护。
   - **主线“先持久化再更新缓存/广播”写序契约（M2/M6/M7/M8 必做）**：
     - **`NormalMap`（M2）**：`GrainNormalMapManager.OnActivateAsync` 启动时顺手执行一次 `StoreForMapExtraData.getAllDataDict()` 构建唯一权威 `_encodedBriefDataDict`（~500 KB），`WarMapSearchInfo` 增 4B `mapModifiedTime`（~3.2 KB）。`MmGetReviewingMaps`（含地图审核员登录推送）移出 `GrainNormalMapManager(0)`，改由 `MmHandlers` / 共享 `StoreForMapEditorData` 辅助方法直查 MySQL（零 Grain 状态读写，消除单例 Turn 锁竞争）。`GrainNormalMap` 删除重复的 `_encodedMapBriefData`、`_encodedMsgNormalMapGetBriefData`、`exeMapGetBriefData` 与 `_encodedMsgMapGetRawData`（仅留 `_encodedMapRawData` 供开局创战），其**全部**写操作（`_persistMapExtraData()`、`_persistMapRawData()`）与 `GrainNormalMapManager.exeMmReviewMap` 均须 `await` 落库/原子写盘后再 `await updateOnWarMapSearchInfoChanged(...)` 传入最新编码字节（消除 fire-and-forget 与 `Task.WhenAll` 竞态）；`updateOnWarMapSearchInfoChanged` 严格按 **更新 `_mapSearchInfoDict`（含 `mapModifiedTime`）/ `_encodedBriefDataDict` → `await StoreForNormalMapBriefData.setDataVersion(...)` → 广播** 执行。
     - **`Campaign` / `RlwCampaign`（M7/M8）**：`_persistMapAndBroadcastTimestamp` 改为严格单调 `modifiedTime`（`next = now > prev ? now : prev + 1`）+ `await` 临时文件原子 `File.Move(tmp, dst, overwrite: true)` + 更新内存编码 `ReadOnlyMemory<byte>` 缓存 → 最后广播时间戳。
     - **`Replay`（M6）**：`GrainReplayManager` **全部 3 处写路径**（`addReplay`、`exeReplaySetSelfRating`、`exeGmUpdateReplayInfo`）均须先 `await` MySQL 落库，再调 **`updateOnReplayInfoVersionChanged(replayId, replayInfo.getInfoVersion())`**（显式传 `infoVersion`，修复窗口外历史录像广播 `InfoVersion = 0` 的 Bug），同步维护窗口内 `_encodedReplayInfoDict`（供 WS `MsgReplayGetReplayInfo`/`Array` 零重编码直出）。
   - **不设 `/api/private/*` + `httpAccessToken`**：11 个私有读全为 `no-store` 1:1 单播（零 CDN 收益），其中 `exeMpwCommonContinueWar` 与 `exeMmGetReviewingMaps` 带写副作用且需独立 `forbidGuest`/`checkIsMapCommittee` 校验；跨域 `Authorization: Bearer` preflight 缓存键含完整 URL + query string（2 RTT）。私有大快照留守 Kestrel WS，按需启用原生 `permessage-deflate`（见 3.1）。
   - **独立可选阶段 M10 精简端点清单（4 核心 + 1 可选，不阻塞 M0–M9 与 React UI 迁移）**：
     | 类型 | 方法与路径 | 返回 Protobuf | 存在性守卫、数据源与缓存策略 |
     | :---: | :--- | :--- | :--- |
     | 核心 | `GET /api/public/normal-maps/{mapId}/raw?v={modifiedTime}` | `MapRawData`（本地文件） | 先经 `IGrainNormalMapManager(0).tryGetMapModifiedTime(mapId)` 校验（0 激活 / 0 SQL）；前接 **`(mapId, modifiedTime)` 复合键**有界 LRU + single-flight，**读盘后复查 `tryGetMapModifiedTime(mapId) == expected`（中途变更则不写 LRU 并回 `no-store`）**；`v == current` 发 `public, max-age=31536000, immutable`，否则 `no-store` |
     | 核心 | `GET /api/public/campaigns/{campaignId}/maps/{mapId}/raw?v={ts}` | `MapRawData`（本地文件） | 先验 `checkHasCampaign` + `_checkHasMap`（未启用草稿 `no-store`）；`GrainCampaign` 缓存字节 + 严格单调 `modifiedTime` + 标准 `?v=` |
     | 核心 | `GET /api/public/roguelike/{campaignId}/maps/{mapId}/raw?v={ts}` | `MapRawData`（本地文件） | 先验 `checkHasCampaign` + `_checkHasLevel`（未启用草稿 `no-store`）；`GrainRlwCampaign` 缓存字节 + 严格单调 `modifiedTime` + 标准 `?v=` |
     | 核心 | `GET /api/public/replays/{replayId}/data` | `SerialWar`（MySQL Blob） | 先验 `1 <= replayId < nextReplayId`；write-once → `immutable`；重型 MySQL 回源限流档 + LRU/single-flight |
     | 可选 | `GET /api/public/normal-maps/brief-snapshot` | `MsgNormalMapGetBriefDataArray.S` | 仅含 `isEnabled` 地图；`GrainNormalMapManager` 懒缓存预编码 `_encodedBriefSnapshot`（`updateOnWarMapSearchInfoChanged` 标脏）；`public, max-age=300, s-maxage=300` |
   - **M10 专属中间件与缓存红线（M0–M9 均不需配置）**：① **Cloudflare Cache Rule**（`URI Path starts with /api/public/` → `Eligible for cache` + 遵循源站 `Cache-Control`）；② **无条件 CORS 响应头中间件先于 `UseRateLimiter()`**（对 `/api/public/*` 无论是否带 `Origin` 一律输出 `Access-Control-Allow-Origin: *` 与 `Access-Control-Expose-Headers: Retry-After`，零 `Vary: Origin`，覆盖 `200`/`404`/`429`，防无 `Origin` 请求污染 Cloudflare 缓存）；③ `AddResponseCompression`（Brotli/Gzip，`EnableForHttps = true`）显式追加 `"application/x-protobuf"`（`UseWebSockets()` 置前）；④ `ForwardedHeadersOptions` 限定可信 **`KnownIPNetworks`** 写入 `RemoteIpAddress` + 双档 `AddRateLimiter`；⑤ 全部 `404` / 错误响应强制 `Cache-Control: no-store`；⑥ 供 HTTP/2 调用的 Grain 只读方法必标 `[ReadOnly]` 并以 `[Immutable]` 包装（如 `Immutable<ReadOnlyMemory<byte>>`）防 Orleans 9 深拷贝至 LOH。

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
   - **`HandleWebSocketAsync` 双检与 `tw.v2` 切流**：入口处若 `IsStopping` 直接返回 `503`；若 `RequestedSubProtocols` 不含 `"tw.v2"`（M1a 起），无子协议 accept 后发送预编码旧 v1 `MsgCommonServerDisconnect`（`ErrorCode = ServerDisconnect0001`）并 `CloseOutputAsync` 提示刷新后返回（~10 行）；将已协商 `tw.v2` 连接登记进 `_allConnections` 与 `_activeConnectionTasks` 后**必须再次检查 `IsStopping`**——若已置位则立即关闭并退出，彻底封死停服窗口内新连入连接漏收通知或拖垮 10s 停机时限的竞态。

### 4.5 入站 10 步统一守卫与静态注册派发（M1a 全量启用）

接收循环对每条完整二进制帧在无中间 `await` 同步路径内执行步骤 1–9：
1. **单原子停服门控**：`if (!TryEnterHandlerGate()) return;`（步骤 2–9 任意早退均调 `ReleaseHandlerGate()`）。
2. **统一帧长守卫**：`if (span.Length < 8) return;`（所有进入管线的连接均为 `tw.v2`）。
3. **解析 8B LE 帧头**：读取 `(requestId, msgCode, flags, reserved)` 与 `cSpan = span[8..]`（见 3.1）。
4. **前置在途检查（`0003`/`0005`）**：`requestId > 0` 时调 `tryCheckInFlightForReceive`；重复 ID 记 `Warning` 并强制以 `requestId = 0` 回 `SystemError(0003)`，超并发回 `SystemError(requestId, 0005)`。
5. **严格 `FrameFlags` 矩阵与 `requestId == 0` 校验**：
   - 恒拒收（回 `SystemError(requestId, 0004)`）：任何非零高位（**`flags & 0xFC != 0`**）、上行 `FrameKind.Response (2)` / `FrameKind.SystemError (3)`，以及 `FrameKind.Request (1)` 配 `requestId == 0`；
   - `FrameKind.Push (0)` 配 `requestId == 0`：**仅在 `!StrictRequireRequestId`（M1–M8 过渡期前端未迁移域 `@deprecated send()`）放行**；当 `StrictRequireRequestId == true`（M9）时，一切 `requestId == 0` 均回 `SystemError(0, 0000)`。
6. **`O(1)` 查表 `NetHandlerRegistry.TryGet(msgCode)`**：
   - **未命中（M1a–M8 未迁移旧域 fallback）**：检查全局桶（`0001`，拒收发 `FrameKind.SystemError` `msgCode = 2` `MsgCommonError.S` 附 `retryAfterMs`）后，在 `RunReceiveLoopAsync` 同步路径内调 `NmhPublics.tryParseFallback(msgCode, cSpan, out var runFallback)`（`try/catch (InvalidProtocolBufferException)` 失败回 `0004`；禁将 `ReadOnlySpan<byte>` 传入 `async Task handleWithGuardAsync` 或引用复用接收缓冲），再将 `runFallback` 委托转入步骤 9/10 托管执行（保留原 `Nmh*.cs` 与 `NetRequestLimiter` 行为）；M9 移除 fallback，未命中一律回 `0004`。
   - **已命中（已迁移域）**：执行单调时钟双桶限流（超限回 `FrameKind.SystemError`，`msgCode = 2` `MsgCommonError.S`，单消息 `0000` / 全局 `0001`，附 `retryAfterMs`）。
7. **鉴权 + `forbidGuest` + `[OneWay]` 15s 节流活跃更新**（已迁移域）：未登录回 `FrameKind.SystemError(requestId, Common_UserNotLoggedIn_0000)`；游客拦截回 `FrameKind.SystemError(requestId, UserGuestPrivilege_0000)`；间隔 `>= 15s` 调 `[OneWay] IGrainUser.setLastActivityTimestamp(nowSec)`。
8. **强类型 `endpoint.Parser.ParseFrom(cSpan)` 同步解析 `C` 载荷**：失败（`InvalidProtocolBufferException`）回 `0004`。
9. **登记在途槽位**：`requestId > 0` 时调 `tryEnterInFlightRequest(requestId)` 双检兜底。
10. **托管执行 `handleWithGuardAsync`（接管门控计数所有权，唯一常规发包出口）**：
    - `finally` 内执行 `leaveInFlightRequest(requestId)` 与 `ReleaseHandlerGate()`；
    - 已迁移域调用 `var result = await entry.DispatchAsync(parsedC, ctx);`（`Func<TC, RpcContext<TS>, Task<RpcResult<TS>>>`）：若 `!result.IsAlreadyReplied`（未调用 `ctx.replyNow` / `ctx.emitNow`），由本步统一调用 **`netService.emitRpcResult(target, result)`**（无 Filter、无 `DispatchSeq` 仲裁）；
    - 结束后检查 **`if (requestId > 0 && !hasReplied(requestId))`**，仅在异常空返或 `MsgCode != ExpectedMsgCode` 拦截且连接仍为 `Open` 态时兜底回 `0002`（**`requestId == 0` 必须跳过**，防止 M1a–M8 期间 `@deprecated send()` 命中已迁移 Handler 时多发一条 `0002`；非 `Open` 连接静默跳过不刷 `Error` 日志）；
    - `catch (Exception)` 连接仍为 `Open` 时回 `0001`。

### 4.6 7 处既有后端 Bug、摘要标志位与 18 处单份原始缓存

1. **7 处既有后端 Bug**：
   1. **Bug #1（M2）· 批量真并发、冷启动保护与 N+1 SQL**：原 `NmhUserGetPublicInfoArray` / `NmhNormalMapGetBriefDataArray` 的 `foreach (id in ids.AsParallel()) { await ... }` 实为串行且 `checkHasUser` 最多 100 次 N+1 查询。改为：单次 SQL `WHERE UserId IN (...)` + `Task.WhenAll(...)`（`MsgUserGetPublicInfoArray` 留守 WS，限 `<= 100` 并直接填入新增字段 3 `userPublicInfoArray`；`IGrainUser` 收敛 `_invalidatePublicInfoCache()` 统一清 14 处缓存失效点，同时暴露 `getPublicInfoRawBytes()` 供 WS 共享单份规范 `MsgUserGetPublicInfo.S` 字节、`getPublicInfo()` 返 `Task<Immutable<UserPublicInfo>>` 供批量组装）；`NormalMapHandlers` 直接读取 **`GrainNormalMapManager` 内存 `_encodedBriefDataDict`**，零激活重型 `GrainNormalMap`。
   2. **Bug #2（M3）· `GrainChatMapReview.exeChatAddMessage`（L64–L79）**：改为返回 `RpcResult<...>`，Step 10 `emitRpcResult` 先 `reply` 发起者，广播设 `ExcludeRequesterConnection: true`。
   3. **Bug #3（M3）· `NmhGmUpdateReplayInfo`（L53–L64）**：置 `isGenerating = true` 后立即返 ACK，后台循环 `try/finally` 重置标记。
   4. **Bug #6（M4）· `Grain{Mcr,Ccr,Mfr}Room.exeGetRoomPlayerInfo` 失效房间双包冲突**：固定回单包成功响应 `ErrorCode = 0, RoomId = roomId, RoomPlayerInfo = null`（[McrRoomInfoPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/multiCustomRoom/view/McrRoomInfoPanel.ts#L375-L384) 依赖此包自动关窗）。
   5. **Bug #5（M5）· `NmhAtSetBootTimer.cs:64`**：误写 `MsgAtSetName` 改为 `MsgAtSetBootTimer.Types.S`（`RpcContext<TS>` + `NetEndpoint<TC, TS>` 泛型编译期根除）。
   6. **Bug #4（M6）· `GrainMpwWar.exeMpwExecuteWarOperation` + `Executor.executeAndRespond`**：返回带 `WarId = war.getWarId()` 的失败 `RpcResult.Ok<MsgMpwExecuteWarOperation.Types.S>(errWithWarId)`，消除重复错误包。
   7. **Bug #7（M6）· `GrainReplayManager.cs:109-115`**：`_sendResponseForErrorInExeReplaySetSelfRating` 误写 `MsgReplayGetSelfRating` 改为 `MsgReplaySetSelfRating.Types.S`（`RpcContext<TS>` 编译期根除）。
   - *摘要标志位（M2）*：`Twgs.Common/src/ProtoHelpers/PhMapNormalMapBriefData.cs` `create()` 遍历 `templateWarRuleArray` 显式写 `hasMrwFogRule` 与 `hasMrwNonFogRule`。
2. **保留的 12 个 Grain / 18 处单份规范 `MsgXxx.S` 原始 Protobuf 缓存**（统一仅保存**单份不可变 `ReadOnlyMemory<byte>`**，零双格式压缩缓存、零 `MsgXxx.S` + 裸领域结构双缓存，全部供 WS `NetPacket` 直出；可选 M10 静态端点若复用缓存则须标 `[ReadOnly]` 并以 `[Immutable]` 包装返回）：
   - `GrainCampaignLeaderboard` (2)：`_encodedMsgCampaignGetCampaignLeaderboard`、`_encodedMsgCampaignGetCampaignMapLeaderboardDict`
   - `GrainLbMrwRank` (1)：`_encodedRankList`
   - `GrainLbSpmOverall` (1 dict)：`_encodedMsgDictForLbSpmOverallGetTopDataArray`
   - `GrainNormalMapManager` (2)：`_encodedMsgNormalMapGetAllEnabledBriefDataVersions`、`_encodedMsgMapGetMapTag`（另持全量摘要/`mapModifiedTime` 内存字典，见 4.4.2）
   - `GrainReplayManager` (2)：`_encodedMsgCommonGetCoStatistics`、`_encodedMsgReplayGetAllInfoVersions`（另持窗口内 `_encodedReplayInfoDict`，见 4.4.2）
   - `GrainRlwLeaderboard` (1)：`_encodedMsgRlwGetLeaderboard`
   - `GrainAutoTourney` (3)：`_encodedMsgAtGetTourneyInfo`、`_encodedMsgAtGetFullMapInfo`、`_encodedMsgAtGetFullBracketInfo`
   - `GrainAutoTourneyManager` (1)：`_encodedMsgAtGetPhaseInfo`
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
2. **`src/networks/HttpClient.ts`（独立可选 M10 新增，M0–M9 不创建、不依赖）**：
   - 仅服务 M10 的 4 核心 + 1 可选 `/api/public/*` 静态大资源端点（Base URL 优先同源 `/api/public/*`，否则从 `serverUrl` 派生 `https://`/`http://`；原生 `fetch(url, { signal, method: "GET" })`，无认证/无 Cookie，零 `OPTIONS` 预检，`AbortSignal` 发 `RST_STREAM`）。
   - 非 `2xx` 统一映射为兼容 `Networks_Retry` 的错误对象（`429` 解析 `Retry-After` 头为 `retryAfterMs`，依赖 M10 服务端置于 `UseRateLimiter()` 之前的无条件 `Access-Control-Allow-Origin: *` + `Access-Control-Expose-Headers: Retry-After` 中间件；`5xx`/网络故障可重试；非 `429` 的 `4xx` fail-fast）；`AbortError` 原样上抛供 `ReadResource` 识别取消。
3. **`src/networks/Manager.ts`**（零 `LegacyEventSink`、零业务消息名硬编码、移除 `MessageContainer` 与 `MsgMpwCommonHandleBoot` 导入）：
   - 通用零分配 `getResponseErrorCode(sData)`（消除每包 `sData.toJson()`）；`NetworkRequestErrorKind = "system_error" | "business_error" | "not_connected" | "disconnected" | "timeout" | "aborted"`（`system_error` 带顶层 `errorCode` 与 `retryAfterMs?: number`，`business_error` 带强类型 `MsgXxx.S`）。
   - `request(...)` 使用基于 `EmptyRequestMsgName` / `NonEmptyRequestMsgName` 的严格双重载；分层超时（读 `15_000 ms` / 写 `30_000 ms` / 大包上传写 `60_000 ms`，如 `SpmSave*`、`MeSubmitNormalMap`、`RlwSaveWar`）；`AbortSignal` 仅用于只读查询（写命令严禁透传 UI `signal`）。
   - **保留 `MsgCommonServerDisconnect` 传输级停服控制帧拦截**：与 `MsgCommonError` 同级，收到 `MsgCommonServerDisconnect` 立即调 `setCanAutoReconnect(false)` 并清理重连定时器，防止停服维护期间全站重连风暴；因服务端该帧恒带非零 `ErrorCode = ServerDisconnect0001`，**`AppCore` 直接经 `Networks_Manager.onPush("MsgCommonServerDisconnect", ...)` 订阅弹窗，绝不经过 `Networks_Rpc` 的 `errorCode === 0` 业务管线**。
   - **写超时统一丢弃与 HoL 状态暴露（无 `_lateWriteReqIds`、`getSocketBufferedAmount()` 及写专属探活钩子）**：单进程 Orleans + 本地 MySQL 正常写耗时 `< 100 ms`；为杜绝超时解锁 UI 后迟到回包触发僵尸回调劫持，读与写请求撑满超时（`15s`/`30s`/`60s`）均直接从 `_pendingRequests` 删除、reject `NetworkRequestError(kind: "timeout")` 并零解码丢弃迟到回包。半开死链统一由 `TimerModel` 单飞心跳检出（见 5.1(5)）；`Networks_Manager` 仅暴露 `hasSlowWriteInFlight()`（存在 `timeoutMs > 30_000` 大包上传写如 `SpmSave*`/`MeSubmitNormalMap`/`RlwSaveWar` 在途）供 HoL 防护。`MpwModel` 的 `catch` 解锁矩阵见 5.4。
   - **重入安全顺序**：`dispatchDecoded` 收到 `FrameKind.Response` 且 `errorCode == 0` 时**先从 `_pendingRequests` 删除 `requestId`**，再在 **`try/catch` 内**同步执行 `onResponseCommit(data)`：正常完成调 `resolve(data)`，若 `onResponseCommit` 同步抛异常则调 `reject(error)`（杜绝 `await Networks_Rpc.call(...)` 永久挂起且防止异常逃逸至 `WebsocketConnection`）。
   - `onPush<K>(msgName, cb)` 仅订阅 `FrameKind.Push`（返回退订函数）；**新增 `onAnyPush(cb: (msgName, sData) => void): () => void`** 供 `Networks_Rpc` 驱动守卫式 Push 管线；断线/销毁立即 reject 全部在途为 `"disconnected"` 并清空（业务层仅对 `kind === "timeout"` 触发对账，断线场景统一交由重连自动登录后的 [AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L345-L353) `SyncWar(ReconnectionRequest)` 处理，天然无冲突）。
   - **Toast 策略**：移除 `0001` 与 `MsgMpwCommonHandleBoot` 全局豁免——仅显式 `suppressErrorToast: true` 时静音（后台读模型、`requestWithRetry` 非末次重试、M6 `HandleBoot` 显式传入）；**`FrameKind.Push`（除弹窗处理的 `MsgCommonServerDisconnect` 外）若带非零 `errorCode`（如 M8 `MsgRlwLevelClearValidated` 验算失败），仍触发 `_feedbackHandler?.onServerError?.(errorCode)` Toast**；**M1–M8 过渡期内，对 `requestId === 0` 的限流 `SystemError`（`0000`/`0001`）暂静音**（M9 随 `send()` 同删）；`not_connected` 弹 A0014；`timeout`/`aborted`/`disconnected` 不弹。
   - **显式 `forceReconnect()`** 遵守 `checkCanAutoReconnect()`；DEV 分支内置 ~40 行环形缓冲区 `window.__TW_NET_INSPECTOR__`（最近 200 条 WS 帧）。
   - M1a–M8 保留 `@deprecated send()`（`requestId = 0, FrameKind.Push`），M9 删除 `send()` 与 `getMessageName()`。
4. **`src/networks/Retry.ts`（`Networks_Retry`，WS 与可选 M10 HTTP/2 唯一重试层）**：
   - `createConcurrencyLimiter(maxConcurrent)` + `backgroundRequestLimiter`（默认 `16`），包裹单次 WS `request()`（及 M10 启用时的 HTTP `fetch()`）尝试（微批场景下置于 `createBatchLoader` 之下）。
   - 导出 `shouldRetryNetworkError(error, failureCount)`（重试 `0000`/`0001`/`0005` 及 M10 启用时的 HTTP `429`/`5xx`/瞬时网络错，默认上限 `5`，不对 15s `timeout` 重试，`retryAfterMs > maxAutoRetryWaitMs` 默认 `10_000 ms` 立即 fail-fast）与 `computeRetryDelayMs(failureCount, error)`（`retryAfterMs <= 10_000` 取 `max(100, retryAfterMs) * (0.9..1.1)`，否则指数退避 `1_000..8_000 ms` + 抖动），以及 `withRetry` / `requestWithRetry`（非末次自动 `suppressErrorToast: true`）。
5. **`src/timer/TimerModel.ts`（M2）**：
   - 无漂移时钟：`_serverTimeOffsetMs = serverTimestamp * 1000 - Date.now()`，`getServerTimestamp()` 按 `Math.floor((Date.now() + _serverTimeOffsetMs) / 1000)` 实时求值。
   - **单飞心跳探活**（`10s` 周期 + Visibility-aware + `window` `"online"` 统一合并，**心跳 RPC 超时放宽至 `8s`（`8_000 ms`）**，前台死链均值 ~`13s` / 最坏 ~`18s` 检出，**零 `Networks_Manager → TimerModel` 反向探活钩子、无 `getSocketBufferedAmount()` 下降趋势检测**）：同时只允许 1 个在途心跳请求；`hidden` 暂停应用定时心跳（靠服务端 RFC 6455 Ping/Pong 保活）；**当 `Networks_Manager.hasSlowWriteInFlight()` 为 `true`（存在 `timeoutMs > 30_000` 大包上传在途）时跳过本轮短探活（防单 TCP HoL 阻塞误掐健康上传）**；`visible` 前台超时、切回 `visible` / `"online"` 探活超时均**仅在 `error.kind === "timeout"` 时调 `forceReconnect()`**（限流 `0000` 绝不触发断线重连）。
6. **渐进 ESLint 与 `AppCore.ts`**：`eslint.config.ts` 对核心/已迁目录启用 `projectService: true` + `@typescript-eslint/no-floating-promises` + `@typescript-eslint/no-misused-promises`（M1b：`src/networks/**`、`src/appSessions/AppCore.ts`；M2–M8 扩围；M9 覆盖全部非 legacy 核心模块）；[AppCore.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/appSessions/AppCore.ts#L413-L440) `unhandledrejection` 豁免 `NetworkRequestError`（DEV `console.error` / PROD `Logger.warn`），私聊上报静默 `.catch(() => {})`。

### 5.2 必须保留 Push 监听的消息分类清单

| 类别 | 消息列表 |
| :--- | :--- |
| **10 个纯推送（无 `C`）** | `MsgCommonError`、`MsgCommonServerDisconnect`（恒带非零 `ServerDisconnect0001`，由 `AppCore` 直订 `Networks_Manager.onPush` 而不进 `Networks_Rpc`）、`MsgMpwCommonBroadcastGameStart`、`MsgMrrDeleteRoomByServer`、`MsgMmrDeleteRoomByServer`、`MsgAtrDeleteRoomByServer`、`MsgMailGetAllMailArray`、`MsgMailGetMail`、`MsgCampaignGetScore`、`MsgRlwLevelClearValidated`（注：此条在 M8 同 `MsgCommonServerDisconnect` 一样直订 `Networks_Manager.onPush`，统一处理 `errorCode === 0` 与失败分支 `MsgRlwLevelClearValidatedFailed`，见 [Gateway.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/rogueLike/mains/Gateway.ts#L412-L419)） |
| **登录附带推送（9 推）** | `MsgMailGetAllMailArray`、`MsgMrrGetMaxConcurrentCount`、`MsgMrrGetBannedNormalMapIdArray`、`MsgMrrGetBootTimerDaysRange`、`MsgMmrGetMaxConcurrentCount`、`MsgMmrGetBannedNormalMapIdArray`、`MsgMmrGetBootTimerDaysRange`、`MsgBroadcastGetAllMessageIdArray`、`MsgMmGetReviewingMaps` |
| **多端/多标签页状态同步** | `MsgUserCompleteAccount`、`MsgUserSetNickname`、`MsgUserSetDiscordInfo`、`MsgUserSetSettings`、`MsgUserSetRelation`、`MsgUserSetAvatarId`、`MsgUserSetMapEditorAutoSaveTime`、`MsgUserSetCoBgmSettings`、`MsgUserSetSceneBgmSettings`、`MsgUserSetShowMedalIdArray`、`MsgUserModifyFavoriteReplayIdArray`、`MsgUserRequestEmailVerificationCode`、`MsgUserVerifyEmail`、`MsgUserSetMapRating`、`MsgUserGetPublicInfo`、`MsgUserGetBriefInfo`、`MsgGmSetUserPrivilege`、`MsgUserLogout`、`MsgMailDeleteMail`、`MsgMailSetIsNew`、`MsgReplaySetSelfRating`、`MsgCampaignValidateWar`、`MsgAtRegister`、`Msg{Mrr,Mmr}SetMaxConcurrentCount`、`Msg{Mrr,Mmr}SetBannedNormalMapIdArray`、`Msg{Mrr,Mmr}SetBootTimerDaysRange` |
| **聊天/广播/公共目录/管理** | `MsgChatAddMessage`、`MsgChatDeleteMessage`、`MsgChatUpdateReadProgress`、`MsgBroadcastGetAllMessageIdArray`、`MsgMapGetMapTag`、`MsgNormalMapGetBriefDataVersion`、`MsgReplayGetInfoVersion`、`MsgCmGetDesigningCampaignIdArray`、`MsgRmGetDesigningCampaignIdArray`、`MsgAtGetPhaseInfo`、`MsgAtGetTourneyInfo`、`MsgAtGetGlobalSettings`、`MsgAtGetFullBracketInfo`、`MsgAtGetFullMapInfo`、`MsgAtGetUserArray`、`MsgAtGetRegistrationInfo` |
| **房间与战局/时间戳同步** | `Msg{Mcr,Mfr,Ccr}GetJoinedRoomIdArray`、`Msg{Mcr,Mfr,Ccr}GetRoomStaticInfo`、`Msg{Mcr,Mfr,Ccr}GetRoomPlayerInfo`、`Msg{Mcr,Mfr,Ccr}ExitRoom`、`Msg{Mcr,Mfr,Ccr}DeleteRoom`、`Msg{Mrr,Mmr,Atr}GetJoinedRoomIdArray`、`Msg{Mrr,Mmr,Atr}GetRoomPublicInfo`、`Msg{Mrr,Mmr,Atr}SetBannedCoIdArray`、`Msg{Mrr,Mmr,Atr}SetSelfSettings` 及 6 类房间其余状态/玩家变更与删除通知；`MsgMpwExecuteWarOperation`、`MsgMpwCommonMarkGrid`、`MsgMpwCommonSetGridMarkList`、`MsgMpwCommonSetHiddenGridMarkTypeIdList`、`MsgMpwCommonGetWarTimestamp`、`MsgMpwWatchGetIncomingInfo`、`MsgMpwWatchGetOutgoingInfo`、`MsgMeGetMapDataTimestamp`、`MsgCampaignGetMapTimestamp`、`MsgRlwGetMapTimestamp` |

> **非 Push 核查**：`MsgMmReviewMap`、`MsgNormalMapGetAllEnabledBriefDataVersions`、`MsgReplayGetAllInfoVersions`、`MsgCampaignGetAllMapTimestampArray`、`MsgRlwGetAllMapTimestampArray` 均为纯 1:1 回复。

### 5.3 纯零依赖单 epoch `ReadResource`、领域自动注册与保持 IDB v9 全表 `{ raw: true }` 惰性裸存（M2 起，不引入 TanStack Query）

> **选型说明（显式不引入 `@tanstack/query-core`）**：TinyWars 存在 70+ 条实时同步 Push（TanStack Query 的 `setQueryData` 不阻断在途 `fetchQuery`，官方解法需异步 `await cancelQueries()`）、按 store 拆分的版本化大 Blob IndexedDB 与 `hydrate` 中间态、容量 LRU 上限以及大量非 React 命令式 `load`/`getSnapshot` 调用。坚持 ~200–250 行零依赖单 epoch `ReadResource.ts`（未来 React 仅需 ~15 行 `useReadResource` 封装 `useSyncExternalStore`）。

1. **纯零依赖重写 `src/auxiliaryTypes/ReadResource.ts`（~200–250 行）** + **M2–M8 `git mv` 保留 `src/auxiliaryTypes/LegacyReadResource.ts`**（M9 删除）：
   - **为何 `git mv` 保留 `LegacyReadResource.ts`（零新增过渡代码）**：实码统计现有 `ReadResource.ts`（1,075 行）的 `createMemoryReadResource` / `createLayeredReadResource` 在 M3–M8 未迁域仍有 **72 处调用**（依赖 `setDataAndPersist`、`updateOnRequestFailed`、`getCachedAccessor`、`hydrateStaleLocal`、`returnNullOnMissingVersion` 及 `CachedDataAccessor` 内部重试/定时重发）与 4 个测试文件。M2 直接将旧文件 **`git mv` 为 `LegacyReadResource.ts`**（在 `ReadResource.ts` 暂以 `@deprecated` 重导出旧工厂），避免编写易出错的 150–200 行双状态机桥接层（与后端零改 280 个 `Nmh*.cs` 同策略），M9 一键删除。
   - **纯模块零全局副作用**：`ReadResource.ts` **本身绝不导入或写入 `DomainReadModelRegistry`**，保证单测可随意创建临时资源而不撞 `duplicate entry id` 或污染全局状态。
   - 保留完整契约：`getSnapshot`（冻结引用稳定快照）、`subscribe`/`subscribeAll`、`load(key, boolean | { force: "coalesce" | "restart" })`、`loadOrThrow`、`ensureLoaded`、`invalidate`/`invalidateAll`、`setData`、`updateIfPresent`/`updateOrInvalidate`（同步不可变并 bump `revision`）、`abortPending`、`clearMemory`、`hasKey`。
   - **单一 per-key `epoch` 与单一在途槽位（取消双 epoch 与独立 `force: "restart"` `AbortController`）**：主线全量运行于单一 WS 通道，不存在无版本 HTTP TTL 接口与实时 WS Push 互踩的竞态。`invalidate`、`clearMemory`、`setData`、`updateIfPresent`、`updateOrInvalidate` 及 `load(key, { force: "restart" })` 统一递增该 key 的单调 `epoch`，中止/淘汰旧在途任务并丢弃任何 `epoch` 不匹配的迟到完成（其中 `setData` / `update*` 可直接用最新写入值 resolve 被替换的等待者）。
   - **注入 `hydrate` 回调**：`fetcher(key, { signal, hydrate })` 允许过期本地命中时发布 `{ status: "ready", data: staleLocalData, isStale: true, isFetching: true }`。
   - **其余核心**：single-flight `Map`、每 key `AbortController`、`staleTime` TTL（默认 `Infinity`）、断线/取消不污染 `status: "error"`、可选 `maxEntries` LRU（仅在 `load`/`setData` 更新热度，严禁在 `getSnapshot` 重排）。
2. **上层领域自动注册工厂 `defineDomainReadResource`**：
   - 主线 M2–M9 接收 `id: string` 与 `scope: "public" | "user"`，内部创建纯 `ReadResource` 并自动登记至 `DomainReadModelRegistry`，消除 83 处分散手工注册与漏注风险，同时保持底层 `ReadResource.ts` 纯粹无副作用。
   - *可选 M10 扩展*：若后续开启 `/api/public/*` 静态大资源 HTTP 通道，再新增可选字段 `transport?: "ws" | "http-public"`（默认 `"ws"`），使 `handleNetworkDisconnected()` 与 `handleUserLogout()` 仅中止 `"ws"` 资源而不打断 HTTP 下载。
3. **正交 L2 持久化原语与保持 IDB v9 全 19 表 `{ raw: true }` 惰性裸存（删 `Store1`/`Store2` `_cache`）**：
   - **批量与范围原语（[IndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L67-L115)）**：`Store1` 新增 `setMany(entries)`（单 `readwrite` 事务批量 `put`）与 `getAllDataDict(range?: IDBKeyRange)`（逐条 `decode` 包 `try/catch` 防单条损坏挂起；**无需 `{ rawOnly }` 选项**）；`Store2.getAllDataDictForKey1(key1)` 改为复合主键 B-Tree 范围扫描 `IDBKeyRange.bound([key1, -Infinity], [key1, Infinity])`（消除无参 `getAll()` 全表扫盘）。
   - **保持 IDB 版本 `9`（禁用升版本号）**：19 个 Store 名称与 `keyPath` 未变，现状 [IndexedDbAccessor.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/IndexedDbAccessor.ts#L32-L61) 未处理 `onversionchange`/`onblocked`；升版本号会导致老标签页阻塞新标签页白屏。保持 `getNewDatabaseVersion() === 9`，顺手补齐 `database.onversionchange = () => database.close()`。
   - **彻底删除 `Store1`/`Store2` 的 `_cache` 与 `_hasCalledGetAllData`**：全部 19 张表均 100% 位于 `ReadResource` 之后；删除后 `ReadResource` 成为唯一受控 L1 缓存，同时根除登出后 `Store2._cache` 残留与漏禁 Store（`StoreSpmWarSaveSlotFullData`、`StoreMfrRoomStaticInfo`、`StoreMpmFullReplayInfo`）。
   - **统一 `{ key, value, raw: true }` 惰性裸存（零 CAS 原地升级代码）**：新写入存未压缩 Protobuf `Uint8Array`（消除冷启动 800 次主线程 `pako.deflate`；[Storage.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/localData/Storage.ts#L412-L426) 的 `StoreSpmWarSaveSlotFullData` 去掉外层重复 `Helpers_Gzip.compress`）；读取时 `raw === true` 直解，否则兼容旧 v9 Gzip（`StoreSpmWarSaveSlotFullData` 旧分支兼容双重 Gzip）。热读使用零依赖 **`yieldToMainThread(budgetMs = 12)`**（优先 `globalThis.scheduler?.yield?.()`，回退 `setTimeout(0)`）分帧解码——**禁用 `Timer_TimerModel.checkAndCallLater()`**（底层 `requestAnimationFrame` 在 `hidden` 标签页会挂起，且 `src/internal.ts` L418→L551 违反 barrel 序）。不编写单键/批量 CAS 原地升级代码：M2 `StoreNormalMapBriefData` 的 `isLocalFresh` 加判 **`&& (localData.getHasMrwFogRule() != null)`** 自然走 WS 分块覆写为 `{ raw: true }`；其余 18 表（含 `StoreMpmFullReplayInfo`）在按需读取或版本变更重写时自然渐进转换。
   - **`KeyedWriteBehindQueue`（~30 行）**：per-`cacheKey` 最多 1 个在途 `writeLocal` + 1 个 `pendingLatest` 合并槽位；`user` 域（如 [MeModel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/mapEditors/models/MeModel.ts#L45-L54)）同步写入期捕获 `userId`。
   - **`createVersionedIdbFetcher`（~70 行）**：串联 `getVersion → readLocal → isLocalFresh → ctx.hydrate(staleLocal) → 远端拉取 → KeyedWriteBehindQueue.enqueue`。
4. **外置 `src/networks/RpcReadResource.ts`**（零 `Notifications_Dispatcher` 导入，走 `LegacyEventSink`）：
   - 统一组合 `defineDomainReadResource` + `createVersionedIdbFetcher` + `Networks_Retry.withRetry`/`requestWithRetry`（只重试一次）+ `suppressErrorToast: true` + 可选 `legacyEventMsgName`。
   - **`NormalMapBriefDataResource`（M2，纯 WS，~800 条）**：请求 WS `MsgNormalMapGetAllEnabledBriefDataVersions` → `StoreNormalMapBriefData.getAllDataDict()` + `yieldToMainThread(12)` 分帧解码 → 按 `(local.getDataVersion() ?? 0) !== targetVer || local.getHasMrwFogRule() == null` 算出 `neededIds` → 按 **`<= 100` 分块**经 `backgroundRequestLimiter` 发 WS `MsgNormalMapGetBriefDataArray` → `Store1.setMany` 裸存 `{ raw: true }`（同步消灭空 Barrier `_briefDataArrayAccessor` 与激活 800 个 `GrainNormalMap` 的开销）。*若后续实施可选 M10 开放 `brief-snapshot`，冷缺口 `> 100` 可改拉 HTTP `brief-snapshot`。*
   - **`ReplayInfoResource`（M6，纯 WS，最高 10,000 条）**：请求 WS `MsgReplayGetAllInfoVersions` 拿 `[minActiveId, maxActiveId]` → `StoreMpmFullReplayInfo` 调 **`getAllDataDict(IDBKeyRange.bound(minActiveId, maxActiveId))` + `yieldToMainThread(12)`**（保留窗口外历史收藏录像，旧 Gzip 惰性兼容读取）→ 按 `(local.getInfoVersion() ?? 0) !== targetVer` 算出 `neededIds` → 按 **`<= 100` 分块**经 `backgroundRequestLimiter` 发 WS `MsgReplayGetReplayInfoArray` → `Store1.setMany` 裸存 `{ raw: true }`（同步消灭空 Barrier `_replayInfoArrayAccessor`）。
   - **微批 `createBatchLoader`（~60 行，默认 `batchWindowMs = 0` 走 `queueMicrotask`）**：收编 `UserPublicInfoResource`（M2，WS `MsgUserGetPublicInfoArray`）；`backgroundRequestLimiter` 置于其下；`maxBatchSize <= 100`、超 100 分块独立 settle、空洞写 `null`、引用计数 `AbortController`；**[AtSetInitialBracketsPanel.ts](file:///d:/Project/TinyWars/TinyWarsClientInVite/src/autoTourneys/mains/views/AtSetInitialBracketsPanel.ts#L265) 所在的 `Users_Proxy.reqUserGetPublicInfoArray` 亦须改经该分块器**，防 `> 100` 人撞上后端校验。
   - `UserPublicInfoResource` 的 `afterCommit` 拆包补派 `"MsgUserGetPublicInfo"` 兼容 5 个旧面板（`UserPanel`、`UserProfileSettingsPanel`、`UserSettingsPanel`、`UserMpwStatisticsPanel`、`UserWarHistoryPanel`）。
5. **7 处空 Barrier 拆除与 manifest 派生断言**：M2 拆 `NormalMapModel._briefDataArrayAccessor`；M6 拆 `RwModel._replayInfoArrayAccessor`；M7 拆 `SpmModel._dataArrayAccessor`、`MeModel._dataArrayAccessor`、`Campaigns_Mains_Provider._campaignMapRawDataArrayAccessor`；M8 拆 `RogueLike_Mains_Provider._levelMapRawDataArrayAccessor`、`_userSaveFullDataBarrierAccessor`。终态 `entries = 83`、`public = 58`、`user = 25`、`ReadResource = 79`、`Barrier = 0`。

### 5.4 纯净核心层、守卫式 Push `Networks_Rpc`、超时对账与 Legacy Bridge

- **严格同步提交 + 单点 `registerCommitter` + `onCommitted` 核心解耦 + 守卫式 Push 管线**：
  - 40+ 个增量补丁（含 `NormalMapModel` 7 个 `updateOnMsgMm*`、`Mmr`/`Mrr`/`Atr` 9、`AutoTourneys` 2、`Campaigns` 11 `Cm*`、`RogueLike` 13+ `Rm*`/`Rlw*`、`MeModel`、`SpmModel`）改为同步 `updateIfPresent` 并在 `init()` 单点调 `registerCommitter`（同时写入 `_migratedPushMsgSet`）。
  - **5 个核心模块脱离 `LegacyEventSink` / `Notifications_Dispatcher` `Msg*` 订阅（经 `Networks_Rpc.onCommitted`）**：`LegacyEventSink` 仅由 `LegacyUiShell` 安装，未来 React-First 壳或无 sink 单测不会调用 `installLegacyEventSink()`；因此 `src/internal.ts` 中 5 个订阅成功 `Msg*` 事件的核心模块必须分里程碑迁离 `Notifications_Dispatcher`：
    - M2：`AppCore.ts`（`MsgUserLogin`、`MsgUserSilentLogin`、`MsgUserLogout`、`MsgCommonLatestConfigVersion` → `Networks_Rpc.onCommitted`）与 `Users_Model.ts`（`MsgUserLogout` → 直接走 `registerCommitter`）；
    - M6：`MpwModel.ts`（`MsgMpwWatchGetIncomingInfo`、`MsgMpwWatchGetOutgoingInfo` → `Networks_Rpc.onCommitted`）；
    - M7：`SpmModel.ts`（`MsgSpmValidateSrw` → `Networks_Rpc.onCommitted` 或直调命令）；
    - M8：`RogueLike_Mains_Provider.ts`（`MsgRlwSubmitLevelClear` → `Networks_Rpc.onCommitted`；`MsgRlwLevelClearValidated` 直订 `Networks_Manager.onPush` 统一处理成功与失败分支）。
  - **过渡期防双派发（`_migratedPushMsgSet`）**：M1b–M8 期间未迁移域仍走旧 `send()`（`reqId = 0`）并经 `Networks_Manager.addListeners` 接收 `FrameKind.Push`；`_ensurePushPipeline()` 遇到 `!_migratedPushMsgSet.has(msgName)` 直接 `return`，绝不提前且双次派发旧域事件（M9 删除 `_migratedPushMsgSet` 门控）。
  - **非零 `errorCode` 推送守卫（已砍掉 `onPushError`）**：在 Phase 1/2 之前统一读取 `getResponseErrorCode(data)`；非零时直接 `return`，绝不误发成功事件。全站唯一带业务失败语义的纯推送 `MsgRlwLevelClearValidated` 在 M8 与 `MsgCommonServerDisconnect` 一样直订 `Networks_Manager.onPush`（非零时派发 `MsgRlwLevelClearValidatedFailed`）。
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
        // 非零 errorCode 的纯推送（如 MsgRlwLevelClearValidated）绝不走成功管线；失败语义由业务直订 Networks_Manager.onPush 处理。
        if (Networks_NetProtocolMap.getResponseErrorCode(data) !== 0) {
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
        if ((!_responseCommitters.has(msgName)) && (!_committedListeners.has(msgName)) && (!_pushEffects.has(msgName))) {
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

export function clearCommittersForTest(): void {
    _migratedPushMsgSet.clear();
    _responseCommitters.clear();
    _committedListeners.clear();
    _pushEffects.clear();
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
| **保留（纯推送）** | `MsgRlwLevelClearValidatedFailed` | M8 | 无 `C` 的后台验算推送，直接经 `Networks_Manager.onPush("MsgRlwLevelClearValidated", ...)` 统一处理成功与失败派发 |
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

## 6. 里程碑拆分与执行计划（M0–M9 主线 + 可选 M10）

### 6.1 里程碑总览

| 里程碑 | 主题 | 核心交付范围（细节见 3–5 章） | 后端 `Nmh` | 前端 `send` | `ReadResource`（升级 / 删 Barrier） | 旧壳（删 / 迁） |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: |
| **M0** | Kestrel WS 传输现代化（**可独立上线**）+ `Twgs.Tests` | Kestrel `Http1AndHttp2`、严格注册序、单原子门控、`_queuedBytes` 16 MB、固定 `15s` 写超时、`PeriodicTimer`、UTC `Timer.cs`、建 `Twgs.Tests` | 0 | 0 | 0 | 0 |
| **M1a** | `tw.v2` 8B 帧头、`NetEndpoints`、`RpcResult<TS>` 与单一出口 | 4 处 Proto + `0000–0005` + `NetEndpoints.Generated.cs` + `NetHandlerRegistry` + 非 `tw.v2` 发单帧旧 v1 断开提示 + `NmhPublics` fallback + `RpcContext<TS>`（`replyNow`/`emitNow`）+ 前端 `WebsocketConnection`/`Manager`（无 Filter/`DispatchSeq`/Wire v1/`HttpClient`） | 0 | 0 | 0 | 0 |
| **M1b** | 前端同步 RPC 底座、守卫式 Push 与 ESLint | `Retry`、`LegacyEventSink`、`Rpc`（`_migratedPushMsgSet` / `onCommitted`，无 `onPushError`）、`LegacyCommandBridge`、作用域 ESLint（*M1 短窗口协同发布*） | 0 | 0 | 0 | 0 |
| **M2 ⭐** | 纯单 epoch `ReadResource` + IDB v9 `{ raw: true }` + 样板域【评审停靠点；可独立上线】 | `Misc`/`User`/`NormalMap`/`Mm` 终态 `*Handlers.cs`（纯 WS；`MmGetReviewingMaps` 直查库）+ Bug #1 + `git mv LegacyReadResource.ts` + IDB v9 删 `_cache`/惰性裸存（无 CAS/`rawOnly`）+ `TimerModel` `10s`/`8s` 心跳 | 53 | 54 | 12 / 删 1 | 2 / 3 |
| **M3** | `Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GM`【可独立上线】 | 6 域 `*Handlers.cs`（纯 WS；5 榜单永久留守 WS）+ `GrainChat*` + Bug #2/#3 | 28 | 26 | 5 / 0 | 0 / 6 |
| **M4** | `Mcr` + `Mfr` + `Ccr`【可独立上线】 | 3 域房间 `RpcResult.WithPushes` + 改造 `GrainMpwManager.create{Mcw,Ccw,Mfw}AndBroadcast` + Bug #6 | 45 | 45 | 12 / 0 | 0 / 3 |
| **M5** | `Mrr` + `Mmr` + `At` + `Atr`【可独立上线】 | 4 域 `*Handlers.cs` + `GrainAutoTourney` + Bug #5 | 42 | 42 | 13 / 0 | 0 / 4 |
| **M6** | `Mpw` + `Ww` + `Replay`【可独立上线】 | `Immutable<WoContainer>` + 34 Executors + `MpwExecuteWarOperationResult` + `MpwHandlers.emitNow` + 自动行动落库后推送 + Bug #4/#7 + WS `ReplayInfoResource` 分块（无 `info-bucket`/FNV-1a）+ `MpwModel` 错误解锁矩阵 | 30 | 30 | 15 / 删 1 | 0 / 3 |
| **M7** | `Spm` + `Me` + `Campaign` + `Cm`【可独立上线】 | 4 域 `*Handlers.cs` + 大入参 `Immutable<T>`（纯 WS） | 44 | 44 | 14 / 删 3 | 0 / 4 |
| **M8** | `RogueLike` + `Rm`【可独立上线】 | 2 域 `*Handlers.cs`（纯 WS）+ `MsgRlwLevelClearValidated` 直订 `Networks_Manager.onPush` | 38 | 38 | 8 / 删 2 | 0 / 2 |
| **M9** | 最终收口与全量验收 | `StrictRequireRequestId = true`、`FreezeAndValidate(true)` 校验 **280 条**活跃 WS RPC 100% 覆盖、清理全部过渡层 | 0 | 0 | 0 | 0 |
| **合计** | **主线 M0–M9** | **纯 Kestrel WS `tw.v2` 全量闭环（每 Grain 只改 1 次）** | **280** | **279 + 删 1 = 280** | **79 + 删 7 = 原 86** | **2 + 25 = 27** |
| *M10* | *独立可选：静态大资源 HTTP/2 CDN 卸载* | *不阻塞 M0–M9 与 React UI 迁移：仅开放 4 核心（3 类地图 Raw + `ReplayData`）+ 1 可选（`brief-snapshot`）、`HttpClient.ts`、`transport` 隔离、CF Cache Rule 与无条件 CORS 中间件* | *—* | *—* | *—* | *—* |

### 6.2 逐里程碑施工卡片

#### M0 · Kestrel WS 传输现代化与永久 `Twgs.Tests`（沿用旧协议，零前端改动）
- **改动**：落地 4.3（发送泵/背压/固定 `15s` 写超时/四态 `_closeState`）与 4.4.1、4.4.3（Kestrel `ListenAnyIP` + `Http1AndHttp2`、`Program.cs` 注册序与 `StoppingAsync`、`UseWebSockets` 先于压缩、`/health`、`long _gateState`、`PeriodicTimer` 仅踢未登录连接、UTC `Timer.cs`）；新建 `Twgs.Tests` 加入 `TinyWarsGameServerCs.sln`。
- **验收**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet`；`dotnet test Twgs.Tests --verbosity quiet`（覆盖分片重组与异常归还、`BoundedChannel(512)`/`_queuedBytes` 16 MB 仅在 `_closeState == Open` 触发 `abort()` 且 `GracefulDraining` 时 `TryWrite == false` 不触发 `abort()` 不吞 `MsgCommonServerDisconnect`、固定 `15s` 写超时、未登录 `60s` 踢除而登录态不误踢、`ServerConfigurationManager` 先于 Silo 启动与 `StoppingAsync` 存活、先置 `StoppingFlag` 返 `503`/双检防 TOCTOU/排空后播 `MsgCommonServerDisconnect`、空载零等待停机、并发 `closeGracefully()`、`PeriodicTimer` 取消、UTC 对齐、`updateOnLogout`、`/health == 200`）。旧客户端零改动连入验收。*建议先独立部署验证 TLS、反代与 PM2 10s 停机。*

#### M1a · `tw.v2` 8B 帧头、`NetEndpoints`、`RpcResult<TS>` 与单一出口
- **改动**：
  - `TinyWarsExternals`：落地 3.2（4 处 Proto + `ProtoGenerator` 重编跑 `publish.bat`，保留 `MessageContainerAccessor.cs` 与过渡 `createNetPacket(this MessageContainer)`）与 3.3（错误码 `0000–0005`）；
  - 后端：落地 4.1、4.3、4.4.3、4.5（单一 `NetPacket`、简化 `RpcReplyTarget`、`RpcResult<TS>`、`RpcContext<TS>` 含 `replyNow`/`emitNow`、`AddProtobufSerializer()`、`NetHandlerRegistry` 含心跳 `maxBurst: 3`、`tw.v2` 协商与非 `tw.v2` 单帧旧 v1 `MsgCommonServerDisconnect` 断开提示、统一 `span.Length < 8` 的 10 步管线与 Step 10 唯一常规发包出口）；**280 个旧 `Nmh*.cs`、`MessageContainerAccessor.cs` 与既有 `createNetPacket()` 调用点零改动**，仅将 `NmhPublics.cs`（346 行）改为同步 `tryParseFallback(msgCode, cSpan, out runFallback)`（在 `RunReceiveLoopAsync` 同步解析后移交 Step 10），并删 487 死项在 `NetRequestLimiter.cs` 中的条目；
  - 前端：删 487 死项，落地 5.1(1、3)（`Logger.checkIsLogEnabled()`、`WebsocketConnection.ts`、`Manager.ts` 与 `@deprecated send`）。
- **验收**：核查两份 `publish.bat` 日志与 diff；`dotnet build` + `dotnet test Twgs.Tests`（验证非 `tw.v2` 握手收单帧旧 v1 断开提示后关连、`tw.v2` 短于 8B 帧丢弃、`NmhPublics` 同步 `cSpan` 解析在坏包回 `0004` 且不跨 `async` 持有接收缓冲、`reqId == 0` 不多发 `0002`、断连不丢推、错误纠偏 `WithPushes` 保留推送与 `PushTargetKind.RequesterConnection` 仅推发起连接、`SystemError` 回包、`NetHandlerRegistry` 校验、`MsgCommonHeartbeat` `maxBurst: 3`、`migrated ∪ fallback == AllRequestMsgCodes`、`MsgCode` 错配拦截与局部租借归还）；客户端 `npm run check`、适配 3 个引用 `MessageContainer.ts` 的测试（`infra-batch1`、`network-lang-store`、`notifications-dispatcher` L705）并完成 `tw.v2` 冒烟。

#### M1b · 前端同步 RPC 底座、守卫式 Push 与作用域 ESLint
- **改动**：落地 `Retry.ts`、`LegacyEventSink.ts`、`Rpc.ts`（含 `_migratedPushMsgSet`、`onCommitted`、`SyncApply<K, R>`；无 `onPushError`）、`LegacyCommandBridge.ts`（`LegacyUiShell` 注入 sink）及 5.1(6) `AppCore.ts`（`MsgCommonServerDisconnect` 直订 `Networks_Manager.onPush`）与 `eslint.config.ts`（首期覆盖 `src/networks/**`、`src/appSessions/AppCore.ts`）；更新 `src/internal.ts` 与 `AGENTS.md` 禁手改清单。*至此 M1 在短维护窗口内前后端协同发布（客户端已发 `tw.v2` 后不可单边回退服务端至 M0）。*
- **验收**：`npm run check` + ESLint + 单测覆盖 `_migratedPushMsgSet` 防双派发、非零 `errorCode` 推送被 `Networks_Rpc` 直接忽略且不发成功事件、`onCommitted` 在 `LegacyEventSink == null` 时仍于 `Response` 与 `Push` 同步触发且 `try/catch` 隔离、`MsgCommonServerDisconnect` 禁重连且经 `Networks_Manager.onPush` 触发弹窗、非零 `FrameKind.Push`（非 `Disconnect`）仍触发 `onServerError` Toast、写超时丢弃、`registerCommitter`、三阶段 Push 顺序、先删 pending 再 `onResponseCommit`（抛错 `reject`）、`LegacyEventSink` 抛错隔离、TS 拒绝 `async apply`、`maxAutoRetryWaitMs`、`reqId === 0` 静音、`forceReconnect()`、DEV 环形缓冲、7 项 `LEGACY_EVENT_NAME_OVERRIDES`、`legacyModelCommand` 全错误解锁，及 `internal-modules`、`app-core-bootstrap`。

#### M2 · ⭐ 纯单 epoch `ReadResource`、IDB v9 `{ raw: true }` 与样板域（`Misc`/`User`/`NormalMap`/`Mm`）【评审停靠点；可独立上线】
- **后端**：`Misc`/`User`/`NormalMap`/`Mm` 53 个旧 `Nmh*.cs` 一次性重写为终态 `*Handlers.cs` 并删旧 `Nmh*.cs`/`NmhPublics` 分支/`NetRequestLimiter` 条目；`MmGetReviewingMaps` 直接下沉至 `MmHandlers`（不占用 `GrainNormalMapManager(0)` 锁）；Login `ctx.replyNow` + `pushAsync<TS>` 9 推、`_invalidatePublicInfoCache()`、`getPublicInfoRawBytes()`/`getPublicInfo()`、`PhMapNormalMapBriefData` 标志位、Bug #1（`MsgUserGetPublicInfoArray` 留守 WS，`<= 100` 单次 SQL 填字段 3）；按 4.4.2 落地 `GrainNormalMapManager`/`GrainNormalMap` 写序契约（删除 `GrainNormalMap` 重复缓存，先持久化/原子写盘再更新 `_encodedBriefDataDict` 与广播）。
- **前端**：落地 5.3（`git mv` `LegacyReadResource.ts`、纯单 epoch `ReadResource.ts`、`defineDomainReadResource`、IDB v9 删 `_cache`/范围扫描/`getAllDataDict(range)`/`yieldToMainThread()`（零 CAS 升级、无 `rawOnly`）、`KeyedWriteBehindQueue`、`createVersionedIdbFetcher`、`RpcReadResource.ts`、WS 版 `NormalMapBriefDataResource` 按 `<= 100` 分块、`UserPublicInfoResource` 含 `Users_Proxy` 分块兼容 `AtSetInitialBracketsPanel`）；将 `AppCore.ts`（`MsgUserLogin`/`MsgUserSilentLogin`/`MsgUserLogout`/`MsgCommonLatestConfigVersion`）迁至 `Networks_Rpc.onCommitted`、`Users_Model.ts`（`MsgUserLogout`）迁至 `registerCommitter` 并移除对应 `Notifications_Dispatcher` `Msg*` 监听；删 `TimerProxy.ts`、`gameConfigs/Gateway.ts`，3 旧壳入 `internalLegacy.ts`；单点 `registerCommitter`；落地 5.1(5) `TimerModel.ts`（`10s` 周期 / `8s` 超时 + `hasSlowWriteInFlight()`，无 `getSocketBufferedAmount()`）；按 5.6 删 7 死 `Msg*Failed`（保留 `MsgUserSetDiscordInfoFailed`）；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（Login 9 推、`syncOtherTabs`、Bug #1、`MmGetReviewingMaps` 绕过 `GrainNormalMapManager(0)`、NormalMap 零激活与先落盘再广播写序）；`npm run check` + ESLint + `read-resource`/`auth-user-store`/`domain-read-models-m3`/`app-core-bootstrap`（验证无 `installLegacyEventSink()` 时 `app-core-bootstrap` 仍正常流转、单 epoch 覆盖/中止语义、自动重登仅 `business_error` 踢登录、活连 `timeout`/`system_error` 调 `forceReconnect()`、无 `rAF` 可完成、`getAllDataDict` 单条损坏不挂起、`hasMrwFogRule == null` 自动触发 WS `<= 100` 分块覆写 `{ raw: true }`）+ 联调（IDB v9 零 `onblocked`、删 `_cache` 无残留、`10s`/`8s` 心跳、时钟零漂移）。**停下待用户验收/独立上线后推进 M3–M8**。

#### M3 · `Chat` + `Broadcast` + `ChangeLog` + `Mail` + `Leaderboard` + `GM`【可独立上线】
- **改动**：6 域 28 个后端处理器一次性重写为终态 `*Handlers.cs`（5 个榜单永久留守 WS）、`GrainChat*`、Bug #2/#3；前端迁 6 域、5 `ReadResource`、6 旧壳入 `internalLegacy.ts`（`MsgGmSetUserPrivilege` 迁 `Users_Model.init()`）；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（含 Bug #2 顺序与 Bug #3 ACK 立即返回）；`npm run check` + ESLint + `internal-modules`、`chat-store`、`mail-store`、`broadcast-changelog-store`、`domain-read-models-*` + 冒烟。

#### M4 · `Mcr` + `Mfr` + `Ccr`【可独立上线】
- **改动**：3 域 45 个房间处理器一次性重写为 `RpcResult.WithPushes` `*Handlers.cs`；按 4.2 改造 `GrainMpwManager.create{Mcw,Ccw,Mfw}AndBroadcast` 解耦 M4/M6；修 Bug #6；前端迁 3 域、12 `ReadResource`、3 旧壳入 `internalLegacy.ts`，删 3 死 `MsgMcr*Failed`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（房间 `emitRpcResult` 顺序、`Msg*StartWar` 严格先于 `MsgMpwCommonBroadcastGameStart` 与 Bug #6）；`npm run check` + ESLint + `internal-modules`、`domain-read-models-*` + 冒烟。

#### M5 · `Mrr` + `Mmr` + `At` + `Atr`【可独立上线】
- **改动**：4 域 42 个处理器一次性重写为终态 `*Handlers.cs`、`GrainAutoTourney.exeAtSet*` 返回 `RpcResult.WithPushes`、修 Bug #5；前端迁 4 域、13 `ReadResource`、4 旧壳入 `internalLegacy.ts`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（`emitRpcResult` 顺序、`exeAtSet*` 顺序与 Bug #5）；`npm run check` + ESLint + `internal-modules`、`domain-read-models-*` + 冒烟。

#### M6 · `Mpw` + `Ww` + `Replay`【可独立上线】
- **改动**：`GrainMpwWar` + 34 Executors + `Mpw`/`Ww`/`Replay` 30 个处理器按 4.2 一次性重写为终态 `*Handlers.cs`（返回 `MpwExecuteWarOperationResult`，`MpwHandlers` 调 `ctx.emitNow` 后再投递 `checkAndHandleAutoActionRecursively()`；`_checkAndHandleAutoAction` 落库后自行推 `PlayerPushes`）；修 Bug #4 与 Bug #7；`GrainReplayManager` 按 4.4.2 严格写序与 `_encodedReplayInfoDict`；前端迁 3 域与 15 `ReadResource`（按 5.3 WS 版 `ReplayInfoResource` 范围扫描 + `<= 100` 分块、拆 `_replayInfoArrayAccessor`；将 `MpwModel.ts` 的 `MsgMpwWatchGet{Incoming,Outgoing}Info` 迁至 `Networks_Rpc.onCommitted`；按 5.4 落地 `MpwModel` 错误解锁矩阵与实例/状态守卫；`HandleBoot` 显式传 `suppressErrorToast: true`；`updateOnMsgMpwCommonBroadcastGameStart` 走 `onPushEffect`；先迁 25 个 `Requesting*.ts`、`WarSessionController.ts`、`Users_Model`）；3 旧壳入 `internalLegacy.ts`，删 3 死 `MsgMpw*Failed`；Barrier `6→5`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（入参零 `Clone()`、迷雾视角、`ExcludeRequesterConnection`、`emitNow` → 自动行动 4 步严格因果顺序、后台自动行动落库后推送、Replay 活跃窗口 0 SQL / 3 处写序与显式 `infoVersion`、Bug #4/#7）；`npm run check` + ESLint + `internal-modules`、`active-war-store`、`war-session-controller`、`domain-read-models-*` + `ReplayInfoResource` 分块与 `MpwModel` 解锁矩阵联调。

#### M7 · `Spm` + `Me` + `Campaign` + `Cm`【可独立上线】
- **改动**：4 域 44 个处理器一次性重写为终态 `*Handlers.cs`（大入参 `Immutable<T>`；`Campaign` 严格单调 `modifiedTime` + 原子写盘后广播）；前端迁 4 域、14 `ReadResource`（大包写 `timeoutMs: 60_000`、`MeModel`/`SpmModel` 同步捕获 `userId`，将 `SpmModel.ts` 的 `MsgSpmValidateSrw` 迁离 `Notifications_Dispatcher`），拆 3 Barrier（`5→2`）；先迁 `BwCursorView.ts`、`WarSessionController.ts`、`MapPreviewActions.ts`，4 旧壳入 `internalLegacy.ts`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（同秒连改 `modifiedTime` 严格递增且先原子写盘后广播）；`npm run check` + ESLint + `internal-modules`、`single-player-dual-wars`、`domain-read-models-*`。

#### M8 · `RogueLike` + `Rm`【可独立上线】
- **改动**：2 域 38 个处理器一次性重写为终态 `*Handlers.cs`（`RlwSave` 入参 `Immutable<T>`；`RlwCampaign` 严格单调 `modifiedTime` + 原子写盘后广播）；前端迁 2 域、8 `ReadResource`（同步捕获 `userId`、`MsgRlwSubmitLevelClear` 迁至 `Networks_Rpc.onCommitted`、`MsgRlwLevelClearValidated` 直订 `Networks_Manager.onPush` 统一处理成功与 `MsgRlwLevelClearValidatedFailed` 失败分支），拆 2 Barrier（`2→0`）；迁 `SpwTopPanel.ts:326`、`SpwWarMenuPanel.ts:175`、`AutoWarOpManager.ts:175` 失败恢复链；2 旧壳入 `internalLegacy.ts`，删 4 死 `MsgRlw*Failed`；扩围 ESLint。
- **验收**：`dotnet build` + `dotnet test Twgs.Tests`（同秒连改 `modifiedTime` 严格递增且先原子写盘后广播）；`npm run check` + ESLint + `internal-modules`、`roguelike-*`、`domain-read-models-*`。

#### M9 · 最终收口与全量验收
- **改动**：切 `StrictRequireRequestId = true`；`NetHandlerRegistry.FreezeAndValidate(true)` 强制校验全部 **280 条**活跃 WS RPC 100% 覆盖（不退役任何活跃 WS 协议）；删空壳 `NmhPublics.cs`、`NetRequestLimiter.cs`、`MessageContainerAccessor.cs`、过渡期 `createNetPacket(this MessageContainer)`、fallback 与旧 `INetService.send(...)`（同时在 `ProtoGenerator` 中停止生成 `MessageContainerAccessor.cs` 并重跑 `publish.bat`）；客户端删 `Networks_Manager.send()`/`getMessageName()`、`reqId === 0` 静音、`_migratedPushMsgSet`、`LegacyReadResource.ts`、`CachedDataAccessor.ts`、`ReadResource.ts` 旧工厂重导出、`DomainReadModelRegistry.registerBarrierAccessor`；合并 `cached-data-accessor.test.mjs` 入 `read-resource.test.mjs` 并删旧文件；更新测试与 `AGENTS.md`/`.agents/skills/`。
- **全量门禁**：`dotnet build TinyWarsGameServerCs.sln --no-restore --verbosity quiet` + `dotnet test Twgs.Tests --verbosity quiet`（280 条 WS RPC 100% 覆盖、零 Legacy）；前端 `npm run check`、`npx eslint`（非 legacy 全覆盖）、`npm run build`、全量 `npm test`（终态 `83/58/25/79/0`、`Msg*Failed` 仅余 4 个、且 `src/internal.ts` 核心非 legacy 模块对 `Notifications_Dispatcher` `Msg*` 事件监听数为 `0`）。

#### M10（独立可选）· 静态大资源 HTTP/2 `/api/public/*` CDN 卸载（不阻塞 M0–M9 与 React UI 迁移）
- **触发条件**：仅当 VPS 下行带宽或冷启动地图/录像文件加载成为实测瓶颈时按需启动。
- **改动**：按 4.4.2 开放 **4 核心 + 1 可选**静态端点（3 类地图 Raw + `ReplayData` + 可选 `normal-maps/brief-snapshot`），配置 Cloudflare Cache Rule、无条件 `ACAO: *` + `Expose-Headers: Retry-After` 中间件（先于 `UseRateLimiter()`）、`AddResponseCompression`（`application/x-protobuf`）、`ForwardedHeaders`（`KnownIPNetworks`）、双档限流、`[ReadOnly]` + `[Immutable]` 包装、`404 no-store`、`(mapId, modifiedTime)` 复合键 LRU + 读盘后复查 + single-flight；前端新增 `src/networks/HttpClient.ts` 并在 `defineDomainReadResource` / `DomainReadModelRegistry` 增加可选 `transport?: "ws" | "http-public"`（断线/登出不中止 `"http-public"`）。
- **验收**：`dotnet test Twgs.Tests`（验证无 `Origin` 请求仍返 `ACAO: *`、零 `Vary: Origin`、`404 no-store`、非法 ID 不激活 Grain、复合键 LRU 防在途回写旧数据投毒）；浏览器 DevTools 验证 `h2`/`h3`、零 `OPTIONS`、`CF-Cache-Status: HIT`、阿里云压缩及 WS 闪断不中止 HTTP 下载。

---

## 7. 进度跟踪、启动模板与关键红线速查

### 7.1 里程碑进度跟踪表

| 里程碑 | 状态 | 备注 / 提交记录 |
| :---: | :---: | :--- |
| M0 · Kestrel WS 传输现代化 + `Twgs.Tests` | `[ ]` | 可独立上线 |
| M1a · `tw.v2` 8B 帧头 + `NetEndpoints` + 单一出口 | `[ ]` | 与 M1b 短窗口协同发布 |
| M1b · 前端同步 RPC 底座、守卫式 Push 与 ESLint | `[ ]` | 与 M1a 短窗口协同发布 |
| M2 ⭐ · 纯单 epoch `ReadResource` + IDB v9 `{ raw: true }` + 样板域 | `[ ]` | 评审停靠点；可独立上线 |
| M3 · `Chat`/`Broadcast`/`ChangeLog`/`Mail`/`Lb`/`GM` | `[ ]` | 可独立上线 |
| M4 · `Mcr`/`Mfr`/`Ccr` | `[ ]` | 可独立上线；含 `GrainMpwManager` 解耦 |
| M5 · `Mrr`/`Mmr`/`At`/`Atr` | `[ ]` | 可独立上线 |
| M6 · `Mpw`/`Ww`/`Rw` | `[ ]` | 可独立上线 |
| M7 · `Spm`/`Me`/`Campaign`/`Cm` | `[ ]` | 可独立上线 |
| M8 · `RogueLike`/`Rm` | `[ ]` | 可独立上线 |
| M9 · 最终收口与全量验收 | `[ ]` | 280 条 WS RPC 100% 覆盖 |
| *M10（可选）· 静态大资源 HTTP/2 CDN 卸载* | `[ ]` | *独立可选；4 核心 + 1 可选端点* |

### 7.2 新会话启动提示词模板

> 请阅读 `docs/architecture/net-request-id-and-rpc.md` 并结合根目录 `AGENTS.md` 及 `.agents/skills/`，严格按照规格执行里程碑 **M0**（只做本里程碑范围，完成后运行本里程碑验证命令并更新文档进度表）。

### 7.3 关键红线速查

- **Kestrel 与部署顺序**：`Program.cs` 严格按 `ServerConfigurationManager → UseOrleans → NetService/WarValidator` 注册，排空必留在 `StoppingAsync`（先置 `StoppingFlag`，登记后双检防 TOCTOU）；`UseWebSockets()` 必先于 `UseResponseCompression()`（见 4.4.1、4.4.3）。
- **WS `tw.v2` 切流与背压**：M1 短窗口前后端协同切 `tw.v2`，未携带 `"tw.v2"` 的老连接发送单帧旧 v1 `MsgCommonServerDisconnect` 提示刷新后断开（零 Wire-Level v1 编解码器）；所有进入管线的连接统一 `span.Length < 8`；`NmhPublics` fallback 必在 `RunReceiveLoopAsync` 同步路径解析 `cSpan` 后再入 `async`；客户端发 `tw.v2` 后不可单边回退服务端至 M0；`flags` Bits `2..7` 恒为 `0`；仅未登录连接做 `60s` 空闲踢除，发送泵双受 `BoundedChannel(512)` 与 `_queuedBytes` 16 MB 约束且 `TryWrite == false` 必先判 `_closeState == Open` 才 `abort()`（防 `GracefulDraining` 吞停服广播）（见 3.1、4.3–4.5）。
- **Orleans Grain 与单一出口**：禁将 `RpcReplyTarget`/`connectionId`/`Action` 委托或活可变 `IMessage` 塞入 Grain 签名、`RequestContext` 或 `RpcResult<TS>`；正常处理器统一由 Step 10 调用 `emitRpcResult`（Login 走 `ctx.replyNow`，`MpwHandlers` 先 `ctx.emitNow` 再投递 `checkAndHandleAutoActionRecursively()`），`GrainMpwWar._checkAndHandleAutoAction` 须在落库完成后推送 `PlayerPushes`；断连不丢推；过渡期 Step 10 必守卫 `if (requestId > 0 && !hasReplied(requestId))`（见 4.1–4.2、4.5）。
- **前端网络与错误恢复**：M1b–M8 必保留 `_migratedPushMsgSet` 门控与 `errorCode === 0` 守卫（非零推送直接返回）；`src/internal.ts` 核心模块禁依赖 `LegacyEventSink` 或 `Notifications_Dispatcher` `Msg*` 事件（统一走 `registerCommitter` / `onCommitted` / `onPushEffect`）；`MsgCommonServerDisconnect`（恒带非零 `ServerDisconnect0001`）与 `MsgRlwLevelClearValidated`（含 `MsgRlwLevelClearValidatedFailed`）直订 `Networks_Manager.onPush`；保留 `MsgCommonServerDisconnect` 禁重连拦截与其余非零 `FrameKind.Push` 的 `onServerError` Toast；禁迟到写回包僵尸提交与写专属反向探活钩子；`TimerModel` 心跳 `10s`/`8s` 仅靠 `hasSlowWriteInFlight()` 防 HoL；`MpwModel` 解锁与 `AppCore` 自动重登必严守各自错误矩阵及实例/状态守卫；`dispatchDecoded` 先删 pending 再 `try/catch` 提交；`SyncApply` 禁 `async`（见 5.1、5.4、5.6）。
- **前端 `ReadResource` 与 IDB v9**：禁引 TanStack Query；`ReadResource.ts` 保持零全局副作用与单 epoch；**严禁升 IDB 版本号（保持 `9` 防 `onblocked` 白屏）**，删 `_cache`，`Store1.getAllDataDict` 逐条 `decode` 包 `try/catch` 且禁用依赖 `rAF` 的 `Timer_TimerModel.checkAndCallLater()`，全 19 表仅保留 `{ raw: true }` 惰性兼容读（零 CAS 升级代码）（见 5.3）。
- **可选 M10 HTTP/2 静态资源红线（M0–M9 不适用）**：仅 4 核心 + 1 可选端点；必配 Cloudflare Cache Rule 与先于 `UseRateLimiter()` 的无条件 `ACAO: *` + `Expose-Headers: Retry-After` 中间件（零 `Vary: Origin`）；`UseForwardedHeaders` 必限可信 `KnownIPNetworks`；HTTP Grain 只读方法必标 `[ReadOnly]` + `[Immutable]` 包装；`NormalMapRaw` LRU 必用 `(mapId, modifiedTime)` 复合键并读盘后复查版本；全部 `404`/错误强制 `no-store`；地图 Raw 写盘强制严格单调 `modifiedTime` + 原子 `File.Move`（见 4.4.2）。
- **生成与环境规则**：改 `ProtoGenerator/index.ts` 先重编 `index.js` 再跑 `publish.bat` 并核 diff；`CommonProto.proto` 禁整读、`reserved` 仅数字；禁手改生成产物；PowerShell 5.1 用 `;` 不用 `&&`/`||`；临时迁移脚本放仓库外用后删除；后端回归测试统一进 `Twgs.Tests`；未要求勿 stage/commit。
